/**
 * M31-1B-05: Merged 5-layer burst FX renderer (pool-driven, breaker-aware).
 *
 * Layer order (low -> high):
 *   1. base_halo      (底晕)
 *   2. flame_petals   (主焰瓣)
 *   3. gold_sparks    (烫金碎星)
 *   4. smoke_ring     (羽化烟圈)
 *   5. trail_embers   (尾迹余烬)
 *
 * Hard constraints (Veto Officer B revision):
 *   - ZERO `new Array` / ZERO object literal allocation in the render hot path.
 *   - Strictly consumes externally pre-allocated pool handles (M31-1D-01).
 *   - Strictly obeys circuit breaker `maxLayer` (M31-1D-02) to shed outer layers.
 *   - Reuses glow_atlas.js soft glow sprites; ZERO ctx.shadowBlur.
 *   - Wrapped in ctx.save() / ctx.restore().
 */

import { drawGlowSprite } from '../textures/glow_atlas.js';

export const BURST_LAYER_NAMES = Object.freeze([
  'base_halo',
  'flame_petals',
  'gold_sparks',
  'smoke_ring',
  'trail_embers',
]);

export const MAX_BURST_LAYERS = 5;

const TAU = Math.PI * 2;
const SMOKE_ALPHA_CAP = 0.16;

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function clampMaxLayer(maxLayer) {
  if (!Number.isFinite(maxLayer)) return MAX_BURST_LAYERS;
  const n = Math.floor(maxLayer);
  if (n <= 0) return 0;
  if (n >= MAX_BURST_LAYERS) return MAX_BURST_LAYERS;
  return n;
}

function drawBaseHalo(ctx, x, y, radius, life, alphaScale) {
  const glowR = radius * (1.25 + (1 - life) * 0.45);
  const alpha = clamp01(life * 0.68 * alphaScale);
  if (alpha <= 0.004 || glowR <= 0.5) return;
  drawGlowSprite(ctx, 'amber', x, y, glowR, alpha);
}

function drawFlamePetals(ctx, x, y, radius, life, alphaScale, phase) {
  const petalCount = 6;
  const spread = radius * (0.45 + (1 - life) * 0.55);
  const petalR = radius * (0.38 * life + 0.12);
  const alpha = clamp01(life * 0.82 * alphaScale);
  if (alpha <= 0.004 || petalR <= 0.5) return;

  for (let i = 0; i < petalCount; i += 1) {
    const angle = phase + (i * TAU) / petalCount;
    const px = x + Math.cos(angle) * spread;
    const py = y + Math.sin(angle) * spread;
    drawGlowSprite(ctx, 'warm_gold', px, py, petalR, alpha);
  }
}

function drawGoldSparks(ctx, x, y, radius, life, alphaScale, phase) {
  const sparkCount = 8;
  const dist = radius * (0.65 + (1 - life) * 1.15);
  const sparkR = Math.max(1.5, radius * 0.12 * life);
  const alpha = clamp01(life * 0.9 * alphaScale);
  if (alpha <= 0.004) return;

  ctx.fillStyle = '#ffebb0';
  ctx.globalAlpha = alpha;
  for (let i = 0; i < sparkCount; i += 1) {
    const angle = phase * 1.3 + (i * TAU) / sparkCount;
    const sx = x + Math.cos(angle) * dist;
    const sy = y + Math.sin(angle) * dist;
    ctx.beginPath();
    ctx.arc(sx, sy, sparkR, 0, TAU);
    ctx.fill();
  }
}

function drawSmokeRing(ctx, x, y, radius, life, alphaScale) {
  const puffCount = 6;
  const ringDist = radius * (0.85 + (1 - life) * 0.75);
  const puffR = radius * (0.32 + (1 - life) * 0.28);
  const alpha = Math.min(SMOKE_ALPHA_CAP, clamp01(life * SMOKE_ALPHA_CAP * alphaScale));
  if (alpha <= 0.004 || puffR <= 0.5) return;

  for (let i = 0; i < puffCount; i += 1) {
    const angle = (i * TAU) / puffCount;
    const sx = x + Math.cos(angle) * ringDist;
    const sy = y + Math.sin(angle) * ringDist;
    drawGlowSprite(ctx, 'moon_white', sx, sy, puffR, alpha);
  }
}

function drawTrailEmbers(ctx, x, y, radius, life, alphaScale, phase) {
  const emberCount = 4;
  const dist = radius * (0.9 + (1 - life) * 1.45);
  const emberR = Math.max(1.0, radius * 0.08 * life);
  const alpha = clamp01(life * 0.7 * alphaScale);
  if (alpha <= 0.004) return;

  ctx.fillStyle = '#f5a642';
  ctx.globalAlpha = alpha;
  for (let i = 0; i < emberCount; i += 1) {
    const angle = phase * 0.7 + (i * TAU) / emberCount + 0.4;
    const ex = x + Math.cos(angle) * dist;
    const ey = y + Math.sin(angle) * dist + (1 - life) * radius * 0.35;
    ctx.beginPath();
    ctx.arc(ex, ey, emberR, 0, TAU);
    ctx.fill();
  }
}

/**
 * Render up to `count` externally pooled burst handles across layers 1..`maxLayer`.
 * Each handle is expected to expose numeric fields: `{ active, x, y, radius, life, phase, alpha }`.
 * Performs zero heap allocations.
 *
 * Returns the number of layer passes executed.
 */
export function renderBurstFiveLayer(
  ctx,
  handles,
  count = 0,
  maxLayer = MAX_BURST_LAYERS,
  alphaMultiplier = 1.0
) {
  if (!ctx || !handles) return 0;
  const effectiveMaxLayer = clampMaxLayer(maxLayer);
  const limit = Math.min(
    handles.length | 0,
    Number.isFinite(count) && count > 0 ? count | 0 : handles.length | 0
  );
  if (effectiveMaxLayer <= 0 || limit <= 0) return 0;

  const baseScale = Number.isFinite(alphaMultiplier) ? clamp01(alphaMultiplier) : 1.0;
  let renderedPasses = 0;

  ctx.save();
  try {
    for (let layer = 1; layer <= effectiveMaxLayer; layer += 1) {
      let layerTouched = false;
      for (let i = 0; i < limit; i += 1) {
        const h = handles[i];
        if (!h || !h.active) continue;
        const life = clamp01(h.life);
        if (life <= 0) continue;
        const x = Number.isFinite(h.x) ? h.x : 0;
        const y = Number.isFinite(h.y) ? h.y : 0;
        const radius = Number.isFinite(h.radius) && h.radius > 0 ? h.radius : 18;
        const phase = Number.isFinite(h.phase) ? h.phase : 0;
        const hAlpha = Number.isFinite(h.alpha) ? clamp01(h.alpha) : 1.0;
        const finalAlphaScale = baseScale * hAlpha;

        if (layer === 1) {
          drawBaseHalo(ctx, x, y, radius, life, finalAlphaScale);
        } else if (layer === 2) {
          drawFlamePetals(ctx, x, y, radius, life, finalAlphaScale, phase);
        } else if (layer === 3) {
          drawGoldSparks(ctx, x, y, radius, life, finalAlphaScale, phase);
        } else if (layer === 4) {
          drawSmokeRing(ctx, x, y, radius, life, finalAlphaScale);
        } else if (layer === 5) {
          drawTrailEmbers(ctx, x, y, radius, life, finalAlphaScale, phase);
        }
        layerTouched = true;
      }
      if (layerTouched) {
        renderedPasses += 1;
      }
    }
  } finally {
    ctx.restore();
  }

  return renderedPasses;
}
