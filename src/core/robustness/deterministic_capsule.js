/**
 * M31-1D-05: Deterministic Time Capsule (Local Single-Player Only)
 * Pure ES module (no DOM, no Canvas, no networking / multiplayer reconciliation).
 *
 * Records a Mulberry32 seed, per-frame input sequence, and canonical state hashes
 * so single-player bugs can be replayed deterministically and divergences pinpointed.
 */

export const CAPSULE_VERSION = 1;

/**
 * Deterministic Mulberry32 PRNG.
 * @param {number} seed
 * @returns {() => number}
 */
export function mulberry32(seed) {
  if (!Number.isFinite(seed)) {
    throw new RangeError(`[deterministic_capsule] seed must be finite, got: ${seed}`);
  }
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canonicalize(value, path = '$') {
  if (value === null) return 'null';
  const type = typeof value;
  if (type === 'number') {
    if (!Number.isFinite(value)) {
      throw new RangeError(`[deterministic_capsule] non-finite state value (${String(value)}) at ${path}`);
    }
    return Object.is(value, -0) ? '0' : String(value);
  }
  if (type === 'boolean') return value ? 'true' : 'false';
  if (type === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    const parts = new Array(value.length);
    for (let i = 0; i < value.length; i++) {
      parts[i] = canonicalize(value[i], `${path}[${i}]`);
    }
    return `[${parts.join(',')}]`;
  }
  if (type === 'object') {
    const keys = Object.keys(value).sort();
    const parts = new Array(keys.length);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      parts[i] = `${JSON.stringify(k)}:${canonicalize(value[k], `${path}.${k}`)}`;
    }
    return `{${parts.join(',')}}`;
  }
  throw new TypeError(`[deterministic_capsule] unsupported type "${type}" at ${path}`);
}

/**
 * Compute deterministic 32-bit FNV-1a hex fingerprint of a state object.
 * @param {object} state
 * @returns {string} 8-char lowercase hex hash.
 */
export function computeStateHash(state) {
  const serialized = canonicalize(state);
  let hash = 0x811c9dc5;
  for (let i = 0; i < serialized.length; i++) {
    hash ^= serialized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Create a new local deterministic recording capsule.
 * @param {object} options
 * @param {number} options.seed
 * @param {object} [options.meta]
 */
export function createDeterministicCapsule({ seed, meta = {} } = {}) {
  if (!Number.isFinite(seed)) {
    throw new RangeError(`[deterministic_capsule] seed must be finite, got: ${seed}`);
  }
  return {
    version: CAPSULE_VERSION,
    seed: seed >>> 0,
    meta: meta && typeof meta === 'object' ? JSON.parse(JSON.stringify(meta)) : {},
    frames: [],
  };
}

/**
 * Append one frame's input and post-step state hash.
 * @param {object} capsule
 * @param {any} input
 * @param {object} state
 * @returns {string} Computed hash for the recorded frame.
 */
export function recordCapsuleFrame(capsule, input, state) {
  if (!capsule || capsule.version !== CAPSULE_VERSION || !Array.isArray(capsule.frames)) {
    throw new Error('[deterministic_capsule] invalid capsule or unsupported version');
  }
  const hash = computeStateHash(state);
  const frameIndex = capsule.frames.length;
  capsule.frames.push({
    frame: frameIndex,
    input: input === undefined ? null : JSON.parse(JSON.stringify(input)),
    hash,
  });
  return hash;
}

/**
 * Replay a capsule through a pure step function and verify every frame hash.
 * @param {object} capsule
 * @param {(state: any, input: any, rng: () => number, frame: number) => any} stepFn
 * @param {any} initialState Will be JSON-cloned before replay to stay pure.
 */
export function replayAndVerify(capsule, stepFn, initialState) {
  if (!capsule || capsule.version !== CAPSULE_VERSION || !Array.isArray(capsule.frames)) {
    throw new Error('[deterministic_capsule] invalid capsule or unsupported version');
  }
  if (typeof stepFn !== 'function') {
    throw new TypeError('[deterministic_capsule] stepFn must be a function');
  }

  const rng = mulberry32(capsule.seed);
  let state = JSON.parse(JSON.stringify(initialState));
  let finalHash = computeStateHash(state);

  for (let i = 0; i < capsule.frames.length; i++) {
    const entry = capsule.frames[i];
    if (!entry || entry.frame !== i || typeof entry.hash !== 'string') {
      throw new Error(`[deterministic_capsule] malformed frame record at index ${i}`);
    }
    state = stepFn(state, entry.input, rng, i);
    const actualHash = computeStateHash(state);
    if (actualHash !== entry.hash) {
      return {
        ok: false,
        frameCount: capsule.frames.length,
        mismatchFrame: i,
        expectedHash: entry.hash,
        actualHash,
        finalHash: actualHash,
      };
    }
    finalHash = actualHash;
  }

  return {
    ok: true,
    frameCount: capsule.frames.length,
    mismatchFrame: -1,
    expectedHash: finalHash,
    actualHash: finalHash,
    finalHash,
  };
}

export function serializeCapsule(capsule) {
  if (!capsule || capsule.version !== CAPSULE_VERSION || !Array.isArray(capsule.frames)) {
    throw new Error('[deterministic_capsule] invalid capsule or unsupported version');
  }
  return JSON.stringify(capsule);
}

export function deserializeCapsule(json) {
  if (typeof json !== 'string') {
    throw new TypeError('[deterministic_capsule] deserializeCapsule expects a JSON string');
  }
  const parsed = JSON.parse(json);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('[deterministic_capsule] capsule payload must be a JSON object');
  }
  if (parsed.version !== CAPSULE_VERSION) {
    throw new Error(`[deterministic_capsule] unsupported capsule version: ${String(parsed.version)} (expected ${CAPSULE_VERSION})`);
  }
  if (!Number.isFinite(parsed.seed)) {
    throw new Error(`[deterministic_capsule] invalid seed in capsule: ${String(parsed.seed)}`);
  }
  if (!Array.isArray(parsed.frames)) {
    throw new Error('[deterministic_capsule] capsule.frames must be an array');
  }
  for (let i = 0; i < parsed.frames.length; i++) {
    const f = parsed.frames[i];
    if (!f || f.frame !== i || typeof f.hash !== 'string') {
      throw new Error(`[deterministic_capsule] malformed frame entry at index ${i}`);
    }
  }
  return parsed;
}
