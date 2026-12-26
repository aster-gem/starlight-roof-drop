/**
 * M31-1B-03: Fullscreen / local flash anti-strobe throttle guard.
 *
 * Pure state module:
 *   - Sliding 1.0s window enforces <= 3 flashes/sec (photosensitivity safe).
 *   - Enforces minimum cooldown interval between accepted flashes.
 *   - Clamps peak alpha and smoothly decays over time to avoid hard-cut strobing.
 *   - Zero DOM access and zero Canvas shadowBlur.
 */

export const DEFAULT_ANTI_STROBE_CONFIG = Object.freeze({
  windowSec: 1.0,
  maxFlashesPerWindow: 3,
  minIntervalSec: 0.22,
  maxAlpha: 0.34,
  decayRate: 4.8,
});

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function createAntiStrobeGuard(config = {}) {
  const cfg = {
    windowSec: Number.isFinite(config.windowSec) && config.windowSec > 0
      ? config.windowSec
      : DEFAULT_ANTI_STROBE_CONFIG.windowSec,
    maxFlashesPerWindow: Number.isFinite(config.maxFlashesPerWindow) && config.maxFlashesPerWindow >= 0
      ? Math.floor(config.maxFlashesPerWindow)
      : DEFAULT_ANTI_STROBE_CONFIG.maxFlashesPerWindow,
    minIntervalSec: Number.isFinite(config.minIntervalSec) && config.minIntervalSec >= 0
      ? config.minIntervalSec
      : DEFAULT_ANTI_STROBE_CONFIG.minIntervalSec,
    maxAlpha: Number.isFinite(config.maxAlpha) && config.maxAlpha >= 0
      ? clamp01(config.maxAlpha)
      : DEFAULT_ANTI_STROBE_CONFIG.maxAlpha,
    decayRate: Number.isFinite(config.decayRate) && config.decayRate > 0
      ? config.decayRate
      : DEFAULT_ANTI_STROBE_CONFIG.decayRate,
  };

  /** Fixed-order timestamps of accepted flashes inside the sliding window. */
  const acceptedTimes = [];
  let currentAlpha = 0;
  let lastAcceptedTime = -Infinity;
  let totalAccepted = 0;
  let totalBlocked = 0;

  function pruneWindow(nowSec) {
    const cutoff = nowSec - cfg.windowSec;
    while (acceptedTimes.length > 0 && acceptedTimes[0] <= cutoff) {
      acceptedTimes.shift();
    }
  }

  return {
    /**
     * Request a flash pulse at timestamp `nowSec` with desired opacity `requestedAlpha`.
     * Returns `{ allowed, alpha, reason, windowCount }`.
     */
    requestFlash(nowSec, requestedAlpha = cfg.maxAlpha) {
      if (!Number.isFinite(nowSec)) {
        totalBlocked += 1;
        return {
          allowed: false,
          alpha: currentAlpha,
          reason: 'invalid_time',
          windowCount: acceptedTimes.length,
        };
      }

      pruneWindow(nowSec);

      if (nowSec - lastAcceptedTime < cfg.minIntervalSec) {
        totalBlocked += 1;
        return {
          allowed: false,
          alpha: currentAlpha,
          reason: 'min_interval',
          windowCount: acceptedTimes.length,
        };
      }

      if (acceptedTimes.length >= cfg.maxFlashesPerWindow) {
        totalBlocked += 1;
        return {
          allowed: false,
          alpha: currentAlpha,
          reason: 'window_cap',
          windowCount: acceptedTimes.length,
        };
      }

      const clampedReq = Math.min(clamp01(requestedAlpha), cfg.maxAlpha);
      acceptedTimes.push(nowSec);
      lastAcceptedTime = nowSec;
      totalAccepted += 1;
      currentAlpha = Math.max(currentAlpha, clampedReq);

      return {
        allowed: true,
        alpha: currentAlpha,
        reason: 'accepted',
        windowCount: acceptedTimes.length,
      };
    },

    /**
     * Smoothly decay active flash alpha by `dt` seconds.
     */
    step(dt) {
      if (!Number.isFinite(dt) || dt <= 0) {
        return currentAlpha;
      }
      if (currentAlpha <= 0) {
        currentAlpha = 0;
        return 0;
      }
      currentAlpha *= Math.exp(-cfg.decayRate * dt);
      if (currentAlpha < 0.001) {
        currentAlpha = 0;
      }
      return currentAlpha;
    },

    getAlpha() {
      return currentAlpha;
    },

    getFlashCountInWindow(nowSec) {
      if (Number.isFinite(nowSec)) {
        pruneWindow(nowSec);
      }
      return acceptedTimes.length;
    },

    getStats() {
      return {
        totalAccepted,
        totalBlocked,
        windowCount: acceptedTimes.length,
        maxFlashesPerWindow: cfg.maxFlashesPerWindow,
        maxAlpha: cfg.maxAlpha,
      };
    },

    reset() {
      acceptedTimes.length = 0;
      currentAlpha = 0;
      lastAcceptedTime = -Infinity;
      totalAccepted = 0;
      totalBlocked = 0;
    },
  };
}
