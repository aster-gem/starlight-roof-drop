/**
 * src/world/feel/input_buffer.js — M31-1A-03 / R13-T02 / R14-T05
 * Pure input buffer with hard 80ms cap and live release coordinates (ZERO fake coyote time).
 * - Normal drop keeps only the latest 1 tap within <= 80ms.
 * - Single-slot guard: an incoming 'release' NEVER overwrites an active unconsumed 'press'.
 * - Release reads caller-supplied live coordinates (never cached enqueue coords).
 * - Heavy slam uses a completely isolated buffer slot (<= 80ms, explicit heavy button only).
 * - Invalid rapid taps outside buffer stay silent; optional haptic throttle >= 250ms.
 * - Strictly preserves DROP_COOLDOWN (BAL-06b) — zero velocity bonus, zero gravity tweaks.
 */
import { CONSTANTS } from '../../core.js';

export const MAX_INPUT_BUFFER_MS = 80;
export const MAX_INPUT_BUFFER_SEC = MAX_INPUT_BUFFER_MS / 1000;
export const INVALID_TAP_HAPTIC_THROTTLE_MS = 250;

export const DEFAULT_PRE_BUFFER_SEC = Math.min(CONSTANTS.INPUT_BUFFER_SEC, MAX_INPUT_BUFFER_SEC);
export const DEFAULT_RELEASE_GRACE_SEC = MAX_INPUT_BUFFER_SEC;
export const DEFAULT_HEAVY_BUFFER_SEC = MAX_INPUT_BUFFER_SEC;

function finiteNonNeg(value, fallback = 0) {
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function clampBufferSec(value, fallback) {
  return Math.min(finiteNonNeg(value, fallback), MAX_INPUT_BUFFER_SEC);
}

export function createInputBuffer(options = {}) {
  const preBufferSec = clampBufferSec(options.preBufferSec, DEFAULT_PRE_BUFFER_SEC);
  const releaseGraceSec = clampBufferSec(options.releaseGraceSec, DEFAULT_RELEASE_GRACE_SEC);
  const heavyBufferSec = clampBufferSec(options.heavyBufferSec, DEFAULT_HEAVY_BUFFER_SEC);

  return {
    preBufferSec,
    releaseGraceSec,
    heavyBufferSec,
    // Normal drop slot (single slot; incoming 'release' never overwrites active 'press')
    pendingToken: false,
    pendingKind: null, // 'press' | 'release' | null
    pendingRemaining: 0,
    // Isolated heavy-slam slot (explicit heavy button only)
    heavyPendingToken: false,
    heavyPendingRemaining: 0,
    // Diagnostics & haptic throttle
    lastConsumedAt: -1,
    lastInvalidHapticMs: -Infinity,
    droppedExpired: 0,
    droppedHeavyExpired: 0,
  };
}

/**
 * Clear any residual buffered input (mode switch, restart, pause).
 */
export function clearBuffer(buffer) {
  if (!buffer || typeof buffer !== 'object') return;
  buffer.pendingToken = false;
  buffer.pendingKind = null;
  buffer.pendingRemaining = 0;
  buffer.heavyPendingToken = false;
  buffer.heavyPendingRemaining = 0;
}

/**
 * Queue a legal normal-drop input edge into the single-slot buffer (<= 80ms).
 * Never caches coordinates; release always reads caller's live coordinates.
 * R14-T05: an incoming 'release' must NOT overwrite an unconsumed active 'press'.
 */
export function queueInput(buffer, kind = 'press') {
  if (!buffer || typeof buffer !== 'object') return false;
  if (kind !== 'press' && kind !== 'release') return false;

  if (
    kind === 'release'
    && buffer.pendingToken
    && buffer.pendingKind === 'press'
    && buffer.pendingRemaining > 0
  ) {
    return false;
  }

  buffer.pendingToken = true;
  buffer.pendingKind = kind;
  buffer.pendingRemaining = Math.min(
    kind === 'release' ? buffer.releaseGraceSec : buffer.preBufferSec,
    MAX_INPUT_BUFFER_SEC,
  );
  return true;
}

/**
 * Queue an explicit heavy-button tap into the isolated heavy buffer slot (<= 80ms).
 * Rejects non-explicit calls so normal taps or long-presses never auto-fire heavy slam.
 */
export function queueHeavyInput(buffer, { explicitHeavyButton = false } = {}) {
  if (!buffer || typeof buffer !== 'object') return false;
  if (explicitHeavyButton !== true) return false;

  buffer.heavyPendingToken = true;
  buffer.heavyPendingRemaining = Math.min(
    finiteNonNeg(buffer.heavyBufferSec, DEFAULT_HEAVY_BUFFER_SEC),
    MAX_INPUT_BUFFER_SEC,
  );
  return true;
}

/**
 * Advance normal buffer timer and consume ONLY when cooldown <= 0.
 * Returns caller-supplied `liveCoords` on consume so firing uses real-time position.
 * Note (R14-T05): on consume, allocates and returns a new `{ x, y }` coords object
 * when `liveCoords` is provided (at most once per 0.42s DROP_COOLDOWN).
 */
export function stepInputBuffer(buffer, dt, cooldown = 0, liveCoords = null) {
  if (!buffer || typeof buffer !== 'object') {
    return { consumed: false, kind: null, expired: false, coords: null };
  }

  const safeCooldown = Number.isFinite(cooldown) ? cooldown : Infinity;
  if (Number.isFinite(dt) && dt > 0 && buffer.pendingToken) {
    buffer.pendingRemaining = Math.max(0, buffer.pendingRemaining - dt);
  }

  if (!buffer.pendingToken) {
    return { consumed: false, kind: null, expired: false, coords: null };
  }

  // Strictly refuse to fire while cooldown has not reached 0.
  if (safeCooldown <= 0) {
    const kind = buffer.pendingKind;
    buffer.pendingToken = false;
    buffer.pendingKind = null;
    buffer.pendingRemaining = 0;
    const coords = liveCoords && typeof liveCoords === 'object'
      ? { x: liveCoords.x, y: liveCoords.y }
      : null;
    return { consumed: true, kind, expired: false, coords };
  }

  // Token expired before cooldown finished -> discard cleanly (no fake coyote).
  if (buffer.pendingRemaining <= 0) {
    buffer.pendingToken = false;
    buffer.pendingKind = null;
    buffer.pendingRemaining = 0;
    buffer.droppedExpired += 1;
    return { consumed: false, kind: null, expired: true, coords: null };
  }

  return { consumed: false, kind: null, expired: false, coords: null };
}

/**
 * Advance isolated heavy-slam buffer timer and consume ONLY when heavyCooldown <= 0.
 */
export function stepHeavyInputBuffer(buffer, dt, heavyCooldown = 0, liveCoords = null) {
  if (!buffer || typeof buffer !== 'object') {
    return { consumed: false, expired: false, coords: null };
  }

  const safeCooldown = Number.isFinite(heavyCooldown) ? heavyCooldown : Infinity;
  if (Number.isFinite(dt) && dt > 0 && buffer.heavyPendingToken) {
    buffer.heavyPendingRemaining = Math.max(0, buffer.heavyPendingRemaining - dt);
  }

  if (!buffer.heavyPendingToken) {
    return { consumed: false, expired: false, coords: null };
  }

  if (safeCooldown <= 0) {
    buffer.heavyPendingToken = false;
    buffer.heavyPendingRemaining = 0;
    const coords = liveCoords && typeof liveCoords === 'object'
      ? { x: liveCoords.x, y: liveCoords.y }
      : null;
    return { consumed: true, expired: false, coords };
  }

  if (buffer.heavyPendingRemaining <= 0) {
    buffer.heavyPendingToken = false;
    buffer.heavyPendingRemaining = 0;
    buffer.droppedHeavyExpired += 1;
    return { consumed: false, expired: true, coords: null };
  }

  return { consumed: false, expired: false, coords: null };
}

/**
 * Gate optional haptic feedback for ignored invalid taps (>= 250ms throttle).
 * Callers should remain visually/audibly silent by default.
 */
export function shouldEmitInvalidTapHaptic(buffer, nowMs = 0) {
  if (!buffer || typeof buffer !== 'object' || !Number.isFinite(nowMs)) return false;
  if (nowMs - buffer.lastInvalidHapticMs < INVALID_TAP_HAPTIC_THROTTLE_MS) {
    return false;
  }
  buffer.lastInvalidHapticMs = nowMs;
  return true;
}

export function hasBufferedInput(buffer) {
  return Boolean(buffer && buffer.pendingToken && buffer.pendingRemaining > 0);
}

export function hasBufferedHeavyInput(buffer) {
  return Boolean(buffer && buffer.heavyPendingToken && buffer.heavyPendingRemaining > 0);
}
