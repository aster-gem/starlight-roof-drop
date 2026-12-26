/**
 * src/input/mobile_blind_zone.js — M31-1A-05
 * Mobile blind-operation micro deadzone and system gesture-bar avoidance.
 * Pure functions with zero DOM global side effects.
 */

export const DEFAULT_SAFE_AREA_BOTTOM = 34; // iOS / Android home gesture bar fallback (CSS px)
export const DEFAULT_MICRO_DEADZONE_PX = 6; // Physical-scaled micro jitter filter (CSS px)

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Compute effective bottom gesture-bar exclusion height.
 */
export function resolveSafeAreaBottom(safeAreaBottom, fallback = DEFAULT_SAFE_AREA_BOTTOM) {
  const safe = finiteOr(safeAreaBottom, fallback);
  return Math.max(0, safe);
}

/**
 * Check whether a touch point falls inside the system bottom gesture bar zone.
 * Desktop (isTouch = false) passes through immediately with zero exclusion.
 */
export function isInSystemGestureBar(y, viewportHeight, options = {}) {
  const isTouch = options.isTouch !== false;
  if (!isTouch) return false;

  if (!Number.isFinite(y) || !Number.isFinite(viewportHeight) || viewportHeight <= 0) {
    return false;
  }

  const safeBottom = resolveSafeAreaBottom(options.safeAreaBottom, DEFAULT_SAFE_AREA_BOTTOM);
  const thresholdY = viewportHeight - safeBottom;
  return y >= thresholdY;
}

/**
 * Filter a touch start/tap point against the system bottom gesture bar.
 */
export function filterTouchPoint(point = {}, options = {}) {
  const isTouch = options.isTouch !== false;
  const x = finiteOr(point.x, 0);
  const y = finiteOr(point.y, 0);

  if (!isTouch) {
    return { allowed: true, reason: 'desktop_passthrough', x, y };
  }

  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    return { allowed: false, reason: 'invalid_coords', x: 0, y: 0 };
  }

  const viewportHeight = finiteOr(options.viewportHeight, 844);
  if (isInSystemGestureBar(y, viewportHeight, options)) {
    return { allowed: false, reason: 'system_gesture_bar', x, y };
  }

  return { allowed: true, reason: 'safe_zone', x, y };
}

/**
 * Filter drag delta through a micro deadzone scaled for mobile touch jitter.
 * Desktop (isTouch = false) passes through raw deltas with zero overhead.
 */
export function applyMicroDeadzone(dx, dy, options = {}) {
  const safeDx = finiteOr(dx, 0);
  const safeDy = finiteOr(dy, 0);
  const isTouch = options.isTouch !== false;

  if (!isTouch) {
    return { dx: safeDx, dy: safeDy, active: true, magnitude: Math.hypot(safeDx, safeDy) };
  }

  const deadzonePx = Math.max(0, finiteOr(options.deadzonePx, DEFAULT_MICRO_DEADZONE_PX));
  const dpr = Math.max(1, finiteOr(options.dpr, 1));
  const scaledDeadzone = options.usePhysicalPx ? deadzonePx / dpr : deadzonePx;
  const dist = Math.hypot(safeDx, safeDy);

  if (dist <= scaledDeadzone) {
    return { dx: 0, dy: 0, active: false, magnitude: 0 };
  }

  // Smoothly subtract deadzone so exiting micro-deadzone has no sudden jump.
  const outMag = dist - scaledDeadzone;
  const scale = outMag / dist;
  return {
    dx: safeDx * scale,
    dy: safeDy * scale,
    active: true,
    magnitude: outMag,
  };
}
