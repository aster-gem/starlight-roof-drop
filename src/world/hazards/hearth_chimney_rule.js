/**
 * src/world/hazards/hearth_chimney_rule.js — M31-1C-02
 * Hearth (active warm-fire) chimney rule module.
 * Pure headless ES module. Does NOT alter BAL-01 score multiplier caps.
 * Enforces dynamic time-based safe spacing >= 2.0s across all scroll speeds.
 */

export const HEARTH_CHIMNEY_KIND = 'HEARTH';
export const HEARTH_MIN_INTERVAL_SEC = 2.0;
export const HEARTH_DEFAULT_MIN_PX = 240;

/**
 * Compute the minimum safe pixel spacing between two consecutive hearth chimneys.
 * Always guarantees at least HEARTH_MIN_INTERVAL_SEC (2.0s) of reaction time at scrollSpeed.
 *
 * @param {number} scrollSpeed - Dynamic scroll speed in px/s (must be > 0).
 * @param {number} [minPx=HEARTH_DEFAULT_MIN_PX] - Optional absolute pixel floor.
 * @returns {number} safe distance in pixels.
 */
export function computeHearthSafeDistPx(scrollSpeed, minPx = HEARTH_DEFAULT_MIN_PX) {
  if (!Number.isFinite(scrollSpeed) || scrollSpeed <= 0) {
    throw new RangeError(`computeHearthSafeDistPx: scrollSpeed must be positive finite, got ${scrollSpeed}`);
  }
  const floorPx = Number.isFinite(minPx) && minPx > 0 ? minPx : 0;
  return Math.max(floorPx, scrollSpeed * HEARTH_MIN_INTERVAL_SEC);
}

/**
 * Check whether a chimney entry represents an active hearth chimney.
 */
export function isHearthChimney(chimney) {
  if (!chimney || typeof chimney !== 'object') return false;
  if (chimney.isHearth === true) return true;
  if (typeof chimney.kind === 'string' && chimney.kind.toUpperCase() === HEARTH_CHIMNEY_KIND) return true;
  if (typeof chimney.type === 'string' && chimney.type.toUpperCase() === HEARTH_CHIMNEY_KIND) return true;
  return false;
}

/**
 * Decide whether a new hearth chimney may be placed at `candidateX` given the
 * previous hearth position `prevHearthX` and the current dynamic `scrollSpeed`.
 *
 * @returns {{ allowed: boolean, safeDistPx: number, gapPx: number, gapSec: number }}
 */
export function evaluateHearthSpacing(prevHearthX, candidateX, scrollSpeed, minPx = HEARTH_DEFAULT_MIN_PX) {
  const safeDistPx = computeHearthSafeDistPx(scrollSpeed, minPx);
  if (!Number.isFinite(prevHearthX)) {
    return {
      allowed: true,
      safeDistPx,
      gapPx: Infinity,
      gapSec: Infinity,
    };
  }
  if (!Number.isFinite(candidateX)) {
    throw new RangeError(`evaluateHearthSpacing: candidateX must be finite, got ${candidateX}`);
  }
  const gapPx = Math.abs(candidateX - prevHearthX);
  const gapSec = gapPx / scrollSpeed;
  return {
    allowed: gapPx + 1e-9 >= safeDistPx && gapSec + 1e-9 >= HEARTH_MIN_INTERVAL_SEC,
    safeDistPx,
    gapPx,
    gapSec,
  };
}
