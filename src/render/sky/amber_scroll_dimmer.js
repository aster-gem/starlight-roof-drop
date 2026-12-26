/**
 * M31-1B-06 / R2-BG-07: Far-background amber scroll dimmer layer.
 *
 * Design guarantees:
 *   - Scoped strictly to the far-background amber scroll band.
 *   - NEVER dims foreground sleigh, gift trail, or chimney rims.
 *   - Explicit configuration object (no scattered magic numbers).
 *   - Zero ctx.shadowBlur; strictly wrapped in ctx.save() / ctx.restore().
 *   - WeakMap-cached linear gradient (zero per-frame gradient allocation).
 */

export const DEFAULT_AMBER_DIMMER_CONFIG = Object.freeze({
  dimFactor: 0.58,
  minLuminanceFactor: 0.32,
  maxLuminanceFactor: 0.85,
  coolTintAlpha: 0.28,
  coolTintColor: '#0e1b33',
  bandTopRatio: 0.16,
  bandBottomRatio: 0.72,
  edgeFeatherRatio: 0.18,
});

const MAX_DIMMER_GRAD_CACHE = 16;
const dimmerGradCaches = new WeakMap();

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function getCachedDimmerGradient(ctx, topY, bottomY, feather, tintColor) {
  if (!ctx || typeof ctx.createLinearGradient !== 'function') return null;
  const key = `${Math.round(topY)}|${Math.round(bottomY)}|${Math.round(feather * 100)}|${tintColor}`;
  let map = dimmerGradCaches.get(ctx);
  if (!map) {
    map = new Map();
    dimmerGradCaches.set(ctx, map);
  }
  const hit = map.get(key);
  if (hit) return hit;
  if (map.size >= MAX_DIMMER_GRAD_CACHE) {
    const oldest = map.keys().next().value;
    map.delete(oldest);
  }
  const grad = ctx.createLinearGradient(0, topY, 0, bottomY);
  grad.addColorStop(0, 'rgba(14, 27, 51, 0)');
  grad.addColorStop(feather, tintColor);
  grad.addColorStop(1 - feather, tintColor);
  grad.addColorStop(1, 'rgba(14, 27, 51, 0)');
  map.set(key, grad);
  return grad;
}

/**
 * Resolve explicit dimmer metrics with readable luminance floor guarantees.
 */
export function computeAmberDimmerMetrics(config = {}) {
  const cfg = { ...DEFAULT_AMBER_DIMMER_CONFIG, ...config };
  const minLum = clamp(cfg.minLuminanceFactor, 0.05, 0.9);
  const maxLum = clamp(cfg.maxLuminanceFactor, minLum, 1.0);
  const effectiveLuminanceFactor = clamp(cfg.dimFactor, minLum, maxLum);
  const overlayDarkenAlpha = clamp(1 - effectiveLuminanceFactor, 0, 1 - minLum);
  const coolTintAlpha = clamp(cfg.coolTintAlpha, 0, 0.65);

  const bandTopRatio = clamp(cfg.bandTopRatio, 0, 0.95);
  const bandBottomRatio = clamp(cfg.bandBottomRatio, bandTopRatio + 0.05, 1.0);
  const edgeFeatherRatio = clamp(cfg.edgeFeatherRatio, 0.02, 0.45);

  return {
    effectiveLuminanceFactor,
    overlayDarkenAlpha,
    coolTintAlpha,
    coolTintColor: typeof cfg.coolTintColor === 'string'
      ? cfg.coolTintColor
      : DEFAULT_AMBER_DIMMER_CONFIG.coolTintColor,
    bandTopRatio,
    bandBottomRatio,
    edgeFeatherRatio,
    affectsForeground: false,
  };
}

/**
 * Paint a subtle cool-night attenuation band solely over the far amber scroll.
 */
export function applyAmberScrollDimmer(ctx, width, height, config = {}) {
  if (!ctx || !Number.isFinite(width) || !Number.isFinite(height)) return null;
  if (width <= 0 || height <= 0) return null;

  const metrics = computeAmberDimmerMetrics(config);
  const topY = height * metrics.bandTopRatio;
  const bottomY = height * metrics.bandBottomRatio;
  const bandHeight = bottomY - topY;
  if (bandHeight <= 0) return metrics;

  ctx.save();
  try {
    const grad = getCachedDimmerGradient(
      ctx,
      topY,
      bottomY,
      metrics.edgeFeatherRatio,
      metrics.coolTintColor
    );

    ctx.globalAlpha = Math.max(metrics.coolTintAlpha, metrics.overlayDarkenAlpha * 0.65);
    ctx.fillStyle = grad || metrics.coolTintColor;
    ctx.fillRect(0, topY, width, bandHeight);
  } finally {
    ctx.restore();
  }

  return metrics;
}
