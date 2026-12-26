/**
 * HB-08: Window Warm Glow Glass Pane (Pure Luminous Backing Only)
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 *
 * Strictly reuses `drawGlowSprite(ctx, 'warm_gold' | 'amber', ...)` from
 * `../../textures/glow_atlas.js`. No custom gradients, no flat yellow blocks,
 * no window frame/mullions, and zero Canvas shadow-blur usage.
 */

import { drawGlowSprite } from '../../textures/glow_atlas.js';

const PANE_TONES = Object.freeze({
  warm: Object.freeze({
    backing: '#2d190e',
    bevel: 'rgba(14, 8, 4, 0.56)',
    sheen: 'rgba(232, 240, 255, 0.085)',
    sheenThin: 'rgba(255, 248, 228, 0.055)',
    amberScale: 1.0,
    goldScale: 1.0,
  }),
  amber: Object.freeze({
    backing: '#2c150a',
    bevel: 'rgba(14, 7, 3, 0.60)',
    sheen: 'rgba(236, 238, 252, 0.075)',
    sheenThin: 'rgba(255, 234, 194, 0.048)',
    amberScale: 1.12,
    goldScale: 0.72,
  }),
  hearth: Object.freeze({
    backing: '#301409',
    bevel: 'rgba(12, 6, 3, 0.62)',
    sheen: 'rgba(228, 236, 250, 0.070)',
    sheenThin: 'rgba(255, 220, 168, 0.045)',
    amberScale: 1.16,
    goldScale: 0.80,
  }),
  candle: Object.freeze({
    backing: '#25150c',
    bevel: 'rgba(11, 6, 4, 0.62)',
    sheen: 'rgba(226, 236, 255, 0.080)',
    sheenThin: 'rgba(255, 244, 212, 0.052)',
    amberScale: 0.86,
    goldScale: 1.02,
  }),
});

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function clampRange(value, min, max, fallback) {
  if (!Number.isFinite(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Deterministic 32-bit hash helper (mulberry32 step) for repeatable per-window variation.
 */
function createSeededRandom(seed) {
  let state = (Number.isFinite(seed) ? Math.floor(seed) : 1337) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Trace the clipped window pane opening path.
 * Supports 'rect' (default), 'rounded', and 'arch' shapes.
 */
function tracePaneOpening(ctx, x, y, w, h, shape, radius) {
  const maxR = Math.min(w, h) * 0.5;
  ctx.beginPath();

  if (shape === 'arch' && h > w * 0.45) {
    const archR = w * 0.5;
    const springY = y + Math.min(archR, h * 0.52);
    const botR = clampRange(radius, 0, Math.min(w * 0.25, h - (springY - y)), 0);

    ctx.moveTo(x, springY);
    ctx.quadraticCurveTo(x, y, x + archR, y);
    ctx.quadraticCurveTo(x + w, y, x + w, springY);
    if (botR > 0.25) {
      ctx.lineTo(x + w, y + h - botR);
      ctx.quadraticCurveTo(x + w, y + h, x + w - botR, y + h);
      ctx.lineTo(x + botR, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - botR);
    } else {
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
    }
    ctx.closePath();
    return;
  }

  const r = shape === 'rounded'
    ? clampRange(radius, 0, maxR, Math.min(w, h) * 0.14)
    : clampRange(radius, 0, maxR * 0.35, 0);

  if (r > 0.25) {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    return;
  }

  ctx.rect(x, y, w, h);
}

/**
 * Draw subtle cold night-glass specular streaks clipped inside the pane.
 */
function drawGlassSheen(ctx, x, y, w, h, tone, alphaMul) {
  if (alphaMul <= 0.01) return;
  const minDim = Math.min(w, h);
  const thickW = Math.max(0.9, minDim * 0.13);
  const thinW = Math.max(0.5, minDim * 0.05);

  ctx.lineCap = 'butt';
  ctx.strokeStyle = tone.sheen;
  ctx.lineWidth = thickW;
  ctx.globalAlpha = alphaMul;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.04, y + h * 0.44);
  ctx.lineTo(x + w * 0.56, y - h * 0.08);
  ctx.stroke();

  ctx.strokeStyle = tone.sheenThin;
  ctx.lineWidth = thinW;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.26, y + h * 0.52);
  ctx.lineTo(x + w * 0.72, y - h * 0.04);
  ctx.stroke();
}

/**
 * Draw a recessed inner bevel stroke hugging the window opening perimeter.
 */
function drawRecessedBevel(ctx, x, y, w, h, shape, radius, tone) {
  const minDim = Math.min(w, h);
  tracePaneOpening(ctx, x, y, w, h, shape, radius);
  ctx.strokeStyle = tone.bevel;
  ctx.lineWidth = Math.max(1.0, minDim * 0.08);
  ctx.globalAlpha = 1;
  ctx.stroke();
}

/**
 * Draw a warm luminous window glass pane inside a clipped opening.
 * Reuses `drawGlowSprite` from `../../textures/glow_atlas.js` with `'amber'`
 * and `'warm_gold'` sprites to produce natural layered warmth without custom
 * gradients or shadow blur.
 *
 * @param {CanvasRenderingContext2D | object} ctx
 * @param {{ x: number, y: number, w: number, h: number }} anchor Window opening bounds
 * @param {object} [opts]
 * @param {'rect'|'rounded'|'arch'} [opts.shape='rect'] Opening silhouette
 * @param {number} [opts.radius] Optional corner radius in CSS pixels
 * @param {'warm'|'amber'|'hearth'|'candle'} [opts.tone='warm'] Color mood preset
 * @param {number} [opts.intensity=1] Overall glow strength in [0.15, 1.35]
 * @param {number} [opts.seed=42] Deterministic seed for lamp offset variation
 * @param {number} [opts.glowX] Normalized focal X in [0.15, 0.85]
 * @param {number} [opts.glowY] Normalized focal Y in [0.15, 0.85]
 * @param {boolean} [opts.sheen=true] Draw subtle diagonal glass specular sheen
 * @param {number} [opts.sheenAlpha=1] Sheen opacity multiplier in [0, 1]
 * @param {boolean} [opts.depth=true] Draw recessed inner bevel
 * @param {object} [opts.atlas] Optional pre-built glow atlas instance
 * @returns {boolean} True if rendered successfully
 */
export function drawWindowGlowPane(ctx, anchor, opts = {}) {
  if (!ctx || !anchor) return false;
  const { x, y, w, h } = anchor;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) {
    return false;
  }
  if (w <= 0.5 || h <= 0.5) return false;

  const shape = opts.shape === 'arch' || opts.shape === 'rounded' ? opts.shape : 'rect';
  const toneKey = typeof opts.tone === 'string' && PANE_TONES[opts.tone] ? opts.tone : 'warm';
  const tone = PANE_TONES[toneKey];
  const intensity = clampRange(opts.intensity, 0.15, 1.35, 1.0);
  const rand = createSeededRandom(opts.seed);

  const focalNormX = clampRange(opts.glowX, 0.15, 0.85, 0.5 + (rand() - 0.5) * 0.14);
  const focalNormY = clampRange(opts.glowY, 0.15, 0.85, 0.58 + (rand() - 0.5) * 0.10);
  const focalX = x + w * focalNormX;
  const focalY = y + h * focalNormY;
  const centerX = x + w * 0.5;
  const centerY = y + h * 0.5;

  const maxDim = Math.max(w, h);
  const minDim = Math.min(w, h);
  const diag = Math.hypot(w, h);
  const defaultRadius = shape === 'rounded' ? minDim * 0.14 : 0;
  const radius = Number.isFinite(opts.radius) ? opts.radius : defaultRadius;
  const showSheen = opts.sheen !== false;
  const sheenAlpha = clamp01(Number.isFinite(opts.sheenAlpha) ? opts.sheenAlpha : 1);
  const showDepth = opts.depth !== false;
  const spriteOpts = opts.atlas ? { atlas: opts.atlas } : undefined;

  const amberMul = intensity * tone.amberScale;
  const goldMul = intensity * tone.goldScale;

  const hasSaveRestore = typeof ctx.save === 'function' && typeof ctx.restore === 'function';
  if (hasSaveRestore) ctx.save();

  try {
    // 1. Clip strictly to the window pane opening
    tracePaneOpening(ctx, x, y, w, h, shape, radius);
    if (typeof ctx.clip === 'function') {
      ctx.clip();
    }

    // 2. Dark warm-umber recessed interior backing (never flat yellow)
    ctx.fillStyle = tone.backing;
    ctx.fillRect(x, y, w, h);

    // 3. Layered luminous warmth exclusively via glow_atlas.js sprites
    // Balanced additive alphas prevent blown-out white cores while preserving rich golden bloom.
    const callSprite = (kind, sx, sy, sr, sa) => {
      const clampedAlpha = clamp01(sa);
      if (spriteOpts) {
        drawGlowSprite(ctx, kind, sx, sy, sr, clampedAlpha, spriteOpts);
      } else {
        drawGlowSprite(ctx, kind, sx, sy, sr, clampedAlpha);
      }
    };

    // Broad ambient amber interior wash spanning the recessed room
    callSprite('amber', centerX, centerY + h * 0.04, diag * 1.15, 0.58 * amberMul);

    // Lower warm hearth/sill bounce
    callSprite(
      'amber',
      focalX + (rand() - 0.5) * w * 0.08,
      y + h * 0.78,
      maxDim * 0.85,
      0.34 * amberMul
    );

    // Asymmetric side room bounce for painterly variation
    const bounceSide = rand() < 0.5 ? -1 : 1;
    callSprite(
      'amber',
      centerX + bounceSide * w * 0.26,
      centerY - h * 0.08,
      maxDim * 0.68,
      0.20 * amberMul
    );

    // Primary warm_gold interior lamp bloom
    callSprite('warm_gold', focalX, focalY, Math.max(minDim * 0.90, diag * 0.60), 0.52 * goldMul);

    // Gentle warm_gold focal core highlight
    callSprite('warm_gold', focalX, focalY - h * 0.02, Math.max(minDim * 0.42, diag * 0.28), 0.34 * goldMul);

    // 4. Optional subtle diagonal glass sheen & recessed inner bevel
    if (showSheen) {
      drawGlassSheen(ctx, x, y, w, h, tone, sheenAlpha);
    }
    if (showDepth) {
      drawRecessedBevel(ctx, x, y, w, h, shape, radius, tone);
    }

    return true;
  } finally {
    if (hasSaveRestore) ctx.restore();
  }
}
