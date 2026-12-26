/**
 * M31-1D-03: Single-Source Lifecycle Ledger
 * Pure ES module (no DOM, no Canvas, no pool / breaker coupling).
 *
 * Centralizes cleanup hooks for RAF loops, timers, event listeners, and audio nodes.
 * - Re-registering the same key disposes the old resource first (no duplicate loops on restart).
 * - disposeAll() runs strictly in reverse registration (LIFO) order.
 * - Individual disposal errors are recorded and never block subsequent disposals.
 */

export class LifecycleLedger {
  /**
   * @param {object} [options]
   * @param {(entry: { key: string, error: unknown }) => void} [options.onError=null]
   */
  constructor({ onError = null } = {}) {
    if (onError !== null && typeof onError !== 'function') {
      throw new TypeError('[lifecycle_ledger] onError must be a function or null');
    }
    this._entries = new Map();
    this._errors = [];
    this._onError = onError;
    this._seq = 0;
  }

  /**
   * Register or replace a resource disposer under a unique string key.
   * @param {string} key
   * @param {() => void} disposeFn
   * @param {any} [meta]
   * @returns {() => boolean} Convenience unregister/dispose handle.
   */
  register(key, disposeFn, meta = undefined) {
    if (typeof key !== 'string' || key.length === 0) {
      throw new TypeError('[lifecycle_ledger] key must be a non-empty string');
    }
    if (typeof disposeFn !== 'function') {
      throw new TypeError(`[lifecycle_ledger] disposeFn for "${key}" must be a function`);
    }

    if (this._entries.has(key)) {
      // Dispose previous resource before attaching replacement to avoid leaks/duplicates.
      this.dispose(key);
    }

    this._seq += 1;
    this._entries.set(key, {
      key,
      disposeFn,
      meta,
      seq: this._seq,
    });

    return () => this.dispose(key);
  }

  /**
   * Dispose and remove a single registered key.
   * @param {string} key
   * @returns {boolean} True if key was active and disposed.
   */
  dispose(key) {
    const entry = this._entries.get(key);
    if (!entry) {
      return false;
    }
    this._entries.delete(key);
    this._runDisposer(entry);
    return true;
  }

  /**
   * Dispose all active resources strictly in reverse registration order (LIFO).
   * Continues through individual errors and records each in getErrors().
   * @returns {number} Number of resources disposed.
   */
  disposeAll() {
    if (this._entries.size === 0) {
      return 0;
    }
    const ordered = Array.from(this._entries.values()).sort((a, b) => b.seq - a.seq);
    this._entries.clear();
    for (let i = 0; i < ordered.length; i++) {
      this._runDisposer(ordered[i]);
    }
    return ordered.length;
  }

  has(key) {
    return this._entries.has(key);
  }

  keys() {
    return Array.from(this._entries.keys());
  }

  activeCount() {
    return this._entries.size;
  }

  getErrors() {
    return this._errors.slice();
  }

  clearErrors() {
    this._errors.length = 0;
  }

  _runDisposer(entry) {
    try {
      entry.disposeFn();
    } catch (error) {
      const record = { key: entry.key, error };
      this._errors.push(record);
      if (this._onError !== null) {
        this._onError(record);
      }
    }
  }
}

export function createLifecycleLedger(options) {
  return new LifecycleLedger(options);
}
