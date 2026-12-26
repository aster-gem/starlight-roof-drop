/**
 * M31-1D-01: Zero-Allocation Object Pool Core
 * Pure ES module (no DOM, no Canvas, no circuit breaker / lifecycle coupling).
 *
 * Pre-allocates fixed slots up front and provides O(1) handle-based acquire/release
 * with zero heap allocations on the hot path.
 */

const VALID_OVERFLOW_POLICIES = new Set(['null', 'evictOldestNonCore']);

function assertPositiveInt(value, name) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`[zero_alloc_pool] ${name} must be a positive integer, got: ${value}`);
  }
}

export class ZeroAllocPool {
  /**
   * @param {object} options
   * @param {number} options.capacity Fixed slot count (> 0).
   * @param {(index: number) => any} options.createSlot Factory invoked strictly during init.
   * @param {(slot: any, index: number) => void} [options.resetSlot] Optional reset hook called on release/reset.
   * @param {'null'|'evictOldestNonCore'} [options.overflowPolicy='null'] Overflow strategy when full.
   * @param {(info: { capacity: number, overflowCount: number, policy: string }) => void} [options.onOverflow]
   */
  constructor({
    capacity,
    createSlot,
    resetSlot = null,
    overflowPolicy = 'null',
    onOverflow = null,
  } = {}) {
    assertPositiveInt(capacity, 'capacity');
    if (typeof createSlot !== 'function') {
      throw new TypeError('[zero_alloc_pool] createSlot must be a function');
    }
    if (resetSlot !== null && typeof resetSlot !== 'function') {
      throw new TypeError('[zero_alloc_pool] resetSlot must be a function or null');
    }
    if (!VALID_OVERFLOW_POLICIES.has(overflowPolicy)) {
      throw new RangeError(`[zero_alloc_pool] unsupported overflowPolicy: ${overflowPolicy}`);
    }
    if (onOverflow !== null && typeof onOverflow !== 'function') {
      throw new TypeError('[zero_alloc_pool] onOverflow must be a function or null');
    }

    this._capacity = capacity;
    this._resetSlot = resetSlot;
    this._overflowPolicy = overflowPolicy;
    this._onOverflow = onOverflow;

    // Pre-allocated slot array and metadata typed arrays (zero hot-path allocations).
    this._slots = new Array(capacity);
    this._freeStack = new Int32Array(capacity);
    this._inUse = new Uint8Array(capacity);
    this._isCore = new Uint8Array(capacity);
    this._acquireSeq = new Float64Array(capacity);

    // Pre-allocated WeakMap built solely during init for O(1) slot->index release lookup.
    this._slotToIndex = new WeakMap();

    for (let i = 0; i < capacity; i++) {
      const slot = createSlot(i);
      this._slots[i] = slot;
      if (slot !== null && (typeof slot === 'object' || typeof slot === 'function')) {
        this._slotToIndex.set(slot, i);
      }
      // Push in descending order so index 0 is popped first.
      this._freeStack[i] = capacity - 1 - i;
    }

    this._freeTop = capacity;
    this._activeCount = 0;
    this._highWaterMark = 0;
    this._overflowCount = 0;
    this._totalAcquired = 0;
    this._totalReleased = 0;
    this._seq = 0;

    // Pre-allocated reusable event payload to avoid hot-path allocations.
    this._overflowPayload = {
      capacity,
      overflowCount: 0,
      policy: overflowPolicy,
    };
  }

  get capacity() {
    return this._capacity;
  }

  get activeCount() {
    return this._activeCount;
  }

  get freeCount() {
    return this._freeTop;
  }

  get highWaterMark() {
    return this._highWaterMark;
  }

  get overflowCount() {
    return this._overflowCount;
  }

  get totalAcquired() {
    return this._totalAcquired;
  }

  get totalReleased() {
    return this._totalReleased;
  }

  /**
   * Acquire a slot handle (integer index >= 0) or -1 if full under 'null' policy.
   * @param {boolean} [isCore=false] Core slots are protected from eviction.
   * @returns {number}
   */
  acquireHandle(isCore = false) {
    let idx = -1;

    if (this._freeTop > 0) {
      this._freeTop -= 1;
      idx = this._freeStack[this._freeTop];
    } else {
      this._overflowCount += 1;
      if (this._onOverflow !== null) {
        this._overflowPayload.overflowCount = this._overflowCount;
        this._onOverflow(this._overflowPayload);
      }

      if (this._overflowPolicy === 'evictOldestNonCore') {
        idx = this._findOldestNonCore();
        if (idx === -1) {
          return -1;
        }
        if (this._resetSlot !== null) {
          this._resetSlot(this._slots[idx], idx);
        }
        this._activeCount -= 1;
        this._totalReleased += 1;
      } else {
        return -1;
      }
    }

    this._inUse[idx] = 1;
    this._isCore[idx] = isCore ? 1 : 0;
    this._seq += 1;
    this._acquireSeq[idx] = this._seq;
    this._activeCount += 1;
    this._totalAcquired += 1;
    if (this._activeCount > this._highWaterMark) {
      this._highWaterMark = this._activeCount;
    }
    return idx;
  }

  /**
   * Acquire a pre-allocated slot object or null when full under 'null' policy.
   * @param {boolean} [isCore=false]
   * @returns {any|null}
   */
  acquire(isCore = false) {
    const idx = this.acquireHandle(isCore);
    return idx === -1 ? null : this._slots[idx];
  }

  /**
   * Read slot by integer handle with bounds validation.
   * @param {number} handle
   * @returns {any}
   */
  getSlot(handle) {
    if (!Number.isInteger(handle) || handle < 0 || handle >= this._capacity) {
      throw new RangeError(`[zero_alloc_pool] invalid handle: ${handle}`);
    }
    return this._slots[handle];
  }

  /**
   * Release by integer handle in O(1). Idempotent on already-free handles.
   * @param {number} handle
   * @returns {boolean} True if slot transitioned from active to free.
   */
  releaseHandle(handle) {
    if (!Number.isInteger(handle) || handle < 0 || handle >= this._capacity) {
      throw new RangeError(`[zero_alloc_pool] invalid handle: ${handle}`);
    }
    if (this._inUse[handle] === 0) {
      return false;
    }
    this._inUse[handle] = 0;
    this._isCore[handle] = 0;
    this._acquireSeq[handle] = 0;
    if (this._resetSlot !== null) {
      this._resetSlot(this._slots[handle], handle);
    }
    this._freeStack[this._freeTop] = handle;
    this._freeTop += 1;
    this._activeCount -= 1;
    this._totalReleased += 1;
    return true;
  }

  /**
   * Release by slot object reference in O(1).
   * @param {any} slot
   * @returns {boolean}
   */
  release(slot) {
    if (slot === null || (typeof slot !== 'object' && typeof slot !== 'function')) {
      throw new TypeError('[zero_alloc_pool] release(slot) requires a pooled object; use releaseHandle(index) for primitives');
    }
    const idx = this._slotToIndex.get(slot);
    if (idx === undefined) {
      throw new Error('[zero_alloc_pool] attempted to release an unknown slot not owned by this pool');
    }
    return this.releaseHandle(idx);
  }

  /**
   * O(N) zero-allocation reset for game restarts.
   * @param {boolean} [resetStats=false]
   */
  reset(resetStats = false) {
    for (let i = 0; i < this._capacity; i++) {
      this._inUse[i] = 0;
      this._isCore[i] = 0;
      this._acquireSeq[i] = 0;
      this._freeStack[i] = this._capacity - 1 - i;
      if (this._resetSlot !== null) {
        this._resetSlot(this._slots[i], i);
      }
    }
    this._freeTop = this._capacity;
    this._activeCount = 0;
    if (resetStats) {
      this._highWaterMark = 0;
      this._overflowCount = 0;
      this._totalAcquired = 0;
      this._totalReleased = 0;
      this._seq = 0;
    }
  }

  _findOldestNonCore() {
    let bestIdx = -1;
    let bestSeq = Infinity;
    for (let i = 0; i < this._capacity; i++) {
      if (this._inUse[i] === 1 && this._isCore[i] === 0) {
        const s = this._acquireSeq[i];
        if (s < bestSeq) {
          bestSeq = s;
          bestIdx = i;
        }
      }
    }
    return bestIdx;
  }
}

export function createZeroAllocPool(options) {
  return new ZeroAllocPool(options);
}
