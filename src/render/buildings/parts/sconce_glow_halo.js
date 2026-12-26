/**
 * HB-29: Wall Sconce Soft Expanding Warm Halo (Luminous Cast Layer Only)
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 *
 * Strictly reuses `drawGlowSprite(ctx, 'warm_gold' | 'amber', x, y, r, alpha)`
 * from `../../textures/glow_atlas.js`. No custom radial gradients, no bracket,
 * no lantern cage, no flame/wick, and zero Canvas shadow-blur usage.
 */

import { drawGlowSprite } from '../../textures/glow_atlas.js';

const HALO_TINTS = Object.freeze({
  warm: Object.freeze({
    amberScale: 1.0,
    goldScale: 1.0,
  }),
  amber: Object.freeze({
    amberScale: 1.18,
    goldScale: 0.72,
  }),
  gold: Object.freeze({
    amberScale: 0.78,
    goldScale: 1.16,
  }),
});

function clamp(value, min, max, fallback) {
  if (!Number.isFinite(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Deterministic PRNG (mulberry32) so each sconce halo stays repeatable per seed.
 */
function createSeededRandom(seed) {
  let state = (Number.isFinite(seed) ? Math.floor(seed) : 2901) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Draw the soft, decaying warm light halo cast around a wall sconce.
 *
 * @param {CanvasRenderingContext2D | object} ctx Target 2D drawing context.
 * @param {{ x: number, y: number, r: number }} anchor Sconce center and base halo radius.
 * @param {object} [opts] Optional configuration.
 * @param {number} [opts.seed=2901] Deterministic seed for subtle organic lobe asymmetry.
 * @param {number} [opts.intensity=1] Overall halo opacity multiplier in [0, 2].
 * @param {number} [opts.spread=1] Radius spread multiplier in [0.5, 2].
 * @param {'warm'|'amber'|'gold'} [opts.tint='warm'] Warm/amber color balance preset.
 * @param {number} [opts.flicker=0] Optional subtle breathing modulation in [-1, 1].
 * @param {object} [opts.atlas] Optional pre-baked glow atlas forwarded to drawGlowSprite.
 * @param {string} [opts.compositeOperation] Optional composite op forwarded to drawGlowSprite.
 * @returns {number} Number of glow sprite draw calls issued.
 */
export function drawSconceGlowHalo(ctx, anchor, opts = {}) {
  if (!ctx || !anchor) return 0;

  const { x, y, r } = anchor;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r <= 0) {
    return 0;
  }

  const intensity = clamp(opts.intensity, 0, 2, 1);
  if (intensity <= 0.001) return 0;

  const spread = clamp(opts.spread, 0.5, 2, 1);
  const flicker = clamp(opts.flicker, -1, 1, 0);
  const tint = HALO_TINTS[opts.tint] || HALO_TINTS.warm;
  const rand = createSeededRandom(opts.seed);

  // Subtle deterministic organic variation without breaking radial smoothness.
  const driftX = (rand() - 0.5) * 0.08;
  const driftY = (rand() - 0.5) * 0.06;
  const lobeBias = (rand() - 0.5) * 0.07;
  const radiusScale = spread * (0.96 + rand() * 0.08) * (1 + flicker * 0.045);
  const alphaPulse = intensity * (1 + flicker * 0.08);
  const shimmerAngle = rand() * Math.PI * 2;
  const shimmerDist = 0.07 + rand() * 0.05;

  const spriteOpts = {};
  if (opts.atlas) spriteOpts.atlas = opts.atlas;
  if (typeof opts.compositeOperation === 'string') {
    spriteOpts.compositeOperation = opts.compositeOperation;
  }
  const hasSpriteOpts = Object.keys(spriteOpts).length > 0;

  // Ordered back-to-front: wide atmospheric amber wash -> soft wall-wash lobes -> warm gold halo.
  const layers = [
    {
      kind: 'amber',
      dx: driftX * 0.9,
      dy: 0.1 + driftY,
      radiusMul: 1.55,
      alpha: 0.22 * tint.amberScale,
    },
    {
      kind: 'amber',
      dx: -0.18 + lobeBias,
      dy: 0.08 + driftY * 0.5,
      radiusMul: 1.18,
      alpha: 0.12 * tint.amberScale,
    },
    {
      kind: 'amber',
      dx: 0.18 + lobeBias,
      dy: 0.09 - driftY * 0.5,
      radiusMul: 1.14,
      alpha: 0.11 * tint.amberScale,
    },
    {
      kind: 'amber',
      dx: driftX * 0.5,
      dy: 0.28,
      radiusMul: 0.96,
      alpha: 0.14 * tint.amberScale,
    },
    {
      kind: 'warm_gold',
      dx: driftX * 0.35,
      dy: 0.02 + driftY * 0.3,
      radiusMul: 1.05,
      alpha: 0.28 * tint.goldScale,
    },
    {
      kind: 'warm_gold',
      dx: Math.cos(shimmerAngle) * shimmerDist,
      dy: Math.sin(shimmerAngle) * shimmerDist - 0.03,
      radiusMul: 0.78,
      alpha: 0.12 * tint.goldScale,
    },
    {
      kind: 'warm_gold',
      dx: 0,
      dy: 0.01,
      radiusMul: 0.62,
      alpha: 0.26 * tint.goldScale,
    },
  ];

  const hasSaveRestore = typeof ctx.save === 'function' && typeof ctx.restore === 'function';
  let drawn = 0;

  if (hasSaveRestore) ctx.save();
  try {
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      const alpha = clamp(layer.alpha * alphaPulse, 0, 1, 0);
      if (alpha <= 0.001) continue;

      const lx = x + layer.dx * r;
      const ly = y + layer.dy * r;
      const lr = r * radiusScale * layer.radiusMul;

      const ok = hasSpriteOpts
        ? drawGlowSprite(ctx, layer.kind, lx, ly, lr, alpha, spriteOpts)
        : drawGlowSprite(ctx, layer.kind, lx, ly, lr, alpha);

      if (ok) drawn += 1;
    }
  } finally {
    if (hasSaveRestore) ctx.restore();
  }

  return drawn;
}
