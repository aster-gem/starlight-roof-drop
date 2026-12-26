/**
 * src/input/mobile_blind_zone.js — M31-1A-05 / R14-T05
 * Mobile blind-operation micro deadzone and system gesture-bar avoidance.
 * Pure functions with zero DOM global side effects (readSafeAreaInsetBottom reads
 * env(safe-area-inset-bottom) only when explicitly called in a browser context).
 */

export const DEFAULT_SAFE_AREA_BOTTOM = 0; // R14-T05: never hard-eat 34px without real inset
export const DEFAULT_MICRO_DEADZONE_PX = 6; // Drag-only jitter filter (CSS px), never blocks tap/click

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Read real CSS env(safe-area-inset-bottom) when available; returns 0 otherwise.
 * Accepts an explicit numeric value or CSS px string (e.g. '34px') for headless callers/tests.
 */
export function readSafeAreaInsetBottom(envValue) {
  if (Number.isFinite(envValue)) {
    return Math.max(0, envValue);
  }
  if (typeof envValue === 'string') {
    const parsed = Number.parseFloat(envValue);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }
  if (typeof globalThis !== 'undefined' && globalThis.document && typeof globalThis.getComputedStyle === 'function') {
    try {
      const root = globalThis.document.documentElement;
      if (root) {
        const raw = globalThis.getComputedStyle(root).getPropertyValue('--safe-area-inset-bottom')
          || globalThis.getComputedStyle(root).getPropertyValue('padding-bottom');
        const parsed = Number.parseFloat(raw);
        if (Number.isFinite(parsed)) return Math.max(0, parsed);
      }
    } catch {
      return 0;
    }
  }
  return 0;
}

/**
 * Compute effective bottom gesture-bar exclusion height.
 * Defaults to 0 when omitted so no-gesture-bar devices & desktop touch emulators are never clipped.
 */
export function resolveSafeAreaBottom(safeAreaBottom, fallback = DEFAULT_SAFE_AREA_BOTTOM) {
  if (safeAreaBottom === undefined || safeAreaBottom === null) {
    return Math.max(0, finiteOr(fallback, DEFAULT_SAFE_AREA_BOTTOM));
  }
  const safe = finiteOr(safeAreaBottom, fallback);
  return Math.max(0, safe);
}

/**
 * Check whether a touch point falls inside the system bottom gesture bar zone.
 * Desktop (isTouch = false) or safeAreaBottom <= 0 passes through immediately.
 */
export function isInSystemGestureBar(y, viewportHeight, options = {}) {
  const isTouch = options.isTouch !== false;
  if (!isTouch) return false;

  if (!Number.isFinite(y) || !Number.isFinite(viewportHeight) || viewportHeight <= 0) {
    return false;
  }

  const safeBottom = resolveSafeAreaBottom(options.safeAreaBottom, DEFAULT_SAFE_AREA_BOTTOM);
  if (safeBottom <= 0) return false;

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
 * R14-T05: scoped strictly to drag jitter smoothing — never blocks fast tap/click start events.
 * Desktop (isTouch = false) passes through raw deltas with zero overhead.
 */
export function applyMicroDeadzone(dx, dy, options = {}) {
  const safeDx = finiteOr(dx, 0);
  const safeDy = finiteOr(dy, 0);
  const isTouch = options.isTouch !== false;
  const isTapOrClick = options.isTap === true
    || options.eventType === 'tap'
    || options.eventType === 'click'
    || options.isDrag === false;

  if (!isTouch || isTapOrClick) {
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
