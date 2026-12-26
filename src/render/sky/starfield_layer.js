/**
 * src/render/sky/starfield_layer.js — R2-BG-02
 * 3-layer precomputed starfield (far micro-dots / mid crisp dots / near 4-point hero stars)
 * stored in flat Float32Array buffers for zero per-frame allocation and zero GC.
 * Avoids top HUD safe zone and moon halo region; supports reducedMotion & SILVER_STARFALL.
 */

import { PALETTE, clamp } from '../../core.js';

export const STAR_LAYER_COUNTS = Object.freeze({
  far: 30,
  mid: 18,
  near: 8,
});

export const STAR_STRIDE = 6; // [u, v, radius, phase, speed, colorIdx]
export const TOTAL_STARS = STAR_LAYER_COUNTS.far + STAR_LAYER_COUNTS.mid + STAR_LAYER_COUNTS.near;

const STAR_COLORS = Object.freeze([
  PALETTE.snow,      // 0: soft ivory-white
  PALETTE.starGold,  // 1: warm starlight gold
  '#CFE2FF',         // 2: cool ice blue-white
  '#FFE8A3',         // 3: pale amber glint
]);

/** Deterministic Halton sequence helper for organic non-grid placement. */
function halton(index, base) {
  let result = 0;
  let f = 1 / base;
  let i = index;
  while (i > 0) {
    result += f * (i % base);
    i = Math.floor(i / base);
    f /= base;
  }
  return result;
}

/** Build a flat Float32Array for a single star layer. */
function buildLayerBuffer(count, seedOffset, rMin, rMax, speedMin, speedMax, colorPattern) {
  const buf = new Float32Array(count * STAR_STRIDE);
  for (let i = 0; i < count; i++) {
    const idx = i + 1 + seedOffset;
    // Slight jitter around Halton coordinates so rows never line up
    const u = (halton(idx, 2) + ((idx * 0.137) % 1) * 0.06) % 1;
    const v = clamp(halton(idx, 3) * 0.94 + 0.03, 0.02, 0.98);
    const tR = halton(idx, 5);
    const tS = halton(idx, 7);
    const base = i * STAR_STRIDE;
    buf[base] = u;
    buf[base + 1] = v;
    buf[base + 2] = rMin + (rMax - rMin) * tR;
    buf[base + 3] = (idx * 2.399963) % (Math.PI * 2); // golden-angle phase
    buf[base + 4] = speedMin + (speedMax - speedMin) * tS;
    buf[base + 5] = colorPattern[i % colorPattern.length];
  }
  return buf;
}

export const FAR_STARS = buildLayerBuffer(
  STAR_LAYER_COUNTS.far,
  0,
  0.7,
  1.15,
  0.55,
  0.95,
  [0, 2, 0, 0, 2]
);

export const MID_STARS = buildLayerBuffer(
  STAR_LAYER_COUNTS.mid,
  41,
  1.25,
  1.95,
  0.95,
  1.55,
  [0, 0, 3, 2, 0]
);

export const NEAR_STARS = buildLayerBuffer(
  STAR_LAYER_COUNTS.near,
  79,
  3.2,
  5.4,
  1.15,
  1.75,
  [1, 0, 1, 3]
);

/**
 * Pure check for whether a star falls inside a circular exclusion zone (e.g., moon cutout/halo).
 */
export function isInsideExclusionCircle(x, y, cx, cy, clearRadius) {
  if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(clearRadius) || clearRadius <= 0) {
    return false;
  }
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy < clearRadius * clearRadius;
}

/**
 * Compute HUD-safe vertical band for star placement.
 */
export function computeStarSafeBand(viewport) {
  const vp = viewport || {};
  const worldTopY = Number.isFinite(vp.worldTopY) ? vp.worldTopY : 0;
  const isPortrait = vp.mode === 'portrait';
  const topY = worldTopY + (isPortrait ? 88 : 56);
  const spanY = Math.max(180, (isPortrait ? 290 : 250) - Math.min(0, worldTopY) * 0.25);
  return { topY, bottomY: topY + spanY, spanY };
}

function drawFourPointStarPath(ctx, x, y, r) {
  const c = r * 0.22;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + c, y - c, x + r, y);
  ctx.quadraticCurveTo(x + c, y + c, x, y + r);
  ctx.quadraticCurveTo(x - c, y + c, x - r, y);
  ctx.quadraticCurveTo(x - c, y - c, x, y - r);
  ctx.closePath();
  ctx.fill();
}

/**
 * Draw all 3 star layers using precomputed Float32Arrays.
 * Zero shadowBlur, zero per-frame array/object allocation.
 */
export function drawStarfieldLayer(ctx, options) {
  if (!ctx || !options) return;
  const {
    viewport,
    timeSec = 0,
    dawnProgress = 0,
    isStarfall = false,
    reducedMotion = false,
    moonAnchor = null,
    camX = 0,
  } = options;

  const vp = viewport || {};
  const viewW = Math.max(1, Number.isFinite(vp.viewW) ? vp.viewW : 1280);
  const band = computeStarSafeBand(vp);
  const dawnP = clamp(Number.isFinite(dawnProgress) ? dawnProgress : 0, 0, 1);
  const nightFactor = 1 - dawnP * 0.55;
  // SILVER_STARFALL only boosts the hero near-star layer to prevent full-screen noise
  const farMul = nightFactor * 0.52;
  const midMul = nightFactor * 0.78;
  const nearMul = nightFactor * (isStarfall ? 1.22 : 1.0);

  const moonX = moonAnchor && Number.isFinite(moonAnchor.x) ? moonAnchor.x : NaN;
  const moonY = moonAnchor && Number.isFinite(moonAnchor.y) ? moonAnchor.y : NaN;
  const moonClearR = moonAnchor && Number.isFinite(moonAnchor.clearRadius) ? moonAnchor.clearRadius : 0;

  // Far layer — micro dots, subtle slow parallax & calm twinkle
  ctx.save();
  const farParallax = ((camX * 0.01) % viewW + viewW) % viewW;
  for (let i = 0; i < STAR_LAYER_COUNTS.far; i++) {
    const base = i * STAR_STRIDE;
    const x = (FAR_STARS[base] * viewW - farParallax + viewW) % viewW;
    const y = band.topY + FAR_STARS[base + 1] * band.spanY;
    if (isInsideExclusionCircle(x, y, moonX, moonY, moonClearR)) continue;
    const phase = FAR_STARS[base + 3];
    const tw = reducedMotion
      ? 0.62
      : 0.36 + 0.64 * (0.5 + 0.5 * Math.sin(timeSec * FAR_STARS[base + 4] + phase));
    ctx.globalAlpha = clamp(tw * farMul, 0.04, 0.58);
    ctx.fillStyle = STAR_COLORS[FAR_STARS[base + 5]];
    ctx.beginPath();
    ctx.arc(x, y, FAR_STARS[base + 2], 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Mid layer — crisp dots, medium parallax
  ctx.save();
  const midParallax = ((camX * 0.022) % viewW + viewW) % viewW;
  for (let i = 0; i < STAR_LAYER_COUNTS.mid; i++) {
    const base = i * STAR_STRIDE;
    const x = (MID_STARS[base] * viewW - midParallax + viewW) % viewW;
    const y = band.topY + MID_STARS[base + 1] * band.spanY * 0.9;
    if (isInsideExclusionCircle(x, y, moonX, moonY, moonClearR)) continue;
    const phase = MID_STARS[base + 3];
    const tw = reducedMotion
      ? 0.72
      : 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(timeSec * MID_STARS[base + 4] + phase));
    ctx.globalAlpha = clamp(tw * midMul, 0.06, 0.82);
    ctx.fillStyle = STAR_COLORS[MID_STARS[base + 5]];
    ctx.beginPath();
    ctx.arc(x, y, MID_STARS[base + 2], 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Near layer — 4-point hero stars, boosted gently during SILVER_STARFALL
  ctx.save();
  const nearParallax = ((camX * 0.036) % viewW + viewW) % viewW;
  for (let i = 0; i < STAR_LAYER_COUNTS.near; i++) {
    const base = i * STAR_STRIDE;
    const x = (NEAR_STARS[base] * viewW - nearParallax + viewW) % viewW;
    const y = band.topY + NEAR_STARS[base + 1] * band.spanY * 0.78;
    if (isInsideExclusionCircle(x, y, moonX, moonY, moonClearR + 10)) continue;
    const phase = NEAR_STARS[base + 3];
    const tw = reducedMotion
      ? 0.80
      : 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(timeSec * NEAR_STARS[base + 4] + phase));
    const rScale = isStarfall ? 1.12 : 1.0;
    ctx.globalAlpha = clamp(tw * nearMul, 0.10, 0.96);
    ctx.fillStyle = STAR_COLORS[NEAR_STARS[base + 5]];
    drawFourPointStarPath(ctx, x, y, NEAR_STARS[base + 2] * rScale);
  }
  ctx.restore();
}
