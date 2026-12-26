/**
 * src/render/sky/mountain_layers.js — R2-BG-05
 * Dual-layer asymmetric alpine snow ridges with valley mist depth.
 * Precomputed fixed-period Float32Array height tables, cached gradients (WeakMap),
 * zero shadowBlur, single fill() per ridge body, and grounded below GROUND_Y.
 */

import { CONSTANTS, clamp } from '../../core.js';

export const RIDGE_SAMPLES = 256;
export const RIDGE_PERIOD_W = 2048;

const MAX_GRAD_CACHE = 32;
const ctxGradCache = new WeakMap();

function getCachedLinearGradient(ctx, key, x0, y0, x1, y1, stops) {
  if (!ctx || typeof ctx.createLinearGradient !== 'function') return null;
  let map = ctxGradCache.get(ctx);
  if (!map) {
    map = new Map();
    ctxGradCache.set(ctx, map);
  }
  const hit = map.get(key);
  if (hit) return hit;
  if (map.size >= MAX_GRAD_CACHE) {
    const oldest = map.keys().next().value;
    map.delete(oldest);
  }
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
  map.set(key, g);
  return g;
}

/**
 * Build an asymmetric, non-sawtooth periodic ridge profile in [0, 1].
 * Uses phased harmonic ridges with gentle shoulder broadening.
 */
function buildRidgeTable(samples, seed, sharpness) {
  const table = new Float32Array(samples);
  const twoPi = Math.PI * 2;
  for (let i = 0; i < samples; i++) {
    const p = (i / samples) * twoPi;
    const h1 = 0.50 * (0.5 + 0.5 * Math.sin(p * 2 + seed));
    const h2 = 0.28 * (0.5 + 0.5 * Math.sin(p * 5 + seed * 1.7 + 0.6 * Math.sin(p * 2 + seed)));
    const h3 = 0.14 * (0.5 + 0.5 * Math.cos(p * 9 - seed * 0.9));
    const h4 = 0.08 * (0.5 + 0.5 * Math.sin(p * 14 + seed * 2.3));
    const raw = clamp(h1 + h2 + h3 + h4, 0, 1);
    // Smooth peak shaping without harsh periodic Math.abs(sin) sawtooth
    table[i] = Math.pow(raw, sharpness);
  }
  return table;
}

export const FAR_RIDGE_HEIGHTS = buildRidgeTable(RIDGE_SAMPLES, 0.7, 1.32);
export const NEAR_RIDGE_HEIGHTS = buildRidgeTable(RIDGE_SAMPLES, 2.9, 1.18);

export const MOUNTAIN_LAYER_CONFIG = Object.freeze({
  far: Object.freeze({
    parallax: 0.07,
    baseY: 616,
    amp: 92,
    topColor: '#132645',
    bottomColor: '#0E1930',
    alpha: 0.88,
    mistColor: 'rgba(138, 162, 224, 0.085)',
    mistHeight: 74,
  }),
  near: Object.freeze({
    parallax: 0.14,
    baseY: 632,
    amp: 64,
    topColor: '#162F4A',
    bottomColor: '#0D182B',
    alpha: 0.94,
    rimColor: 'rgba(218, 234, 250, 0.15)',
    mistColor: 'rgba(226, 232, 244, 0.065)',
    mistHeight: 58,
  }),
});

/**
 * Sample a periodic height table at world X coordinate with linear interpolation.
 */
export function sampleRidgeHeight(table, worldX) {
  const len = table.length;
  const wrapped = ((worldX % RIDGE_PERIOD_W) + RIDGE_PERIOD_W) % RIDGE_PERIOD_W;
  const fIdx = (wrapped / RIDGE_PERIOD_W) * len;
  const i0 = Math.floor(fIdx) % len;
  const i1 = (i0 + 1) % len;
  const t = fIdx - Math.floor(fIdx);
  return table[i0] * (1 - t) + table[i1] * t;
}

function drawSingleRidge(ctx, table, scrollX, viewW, cfg, groundBottomY, drawRim) {
  const step = 32;
  const gTop = Math.round(cfg.baseY - cfg.amp);
  const gBot = Math.round(groundBottomY);
  const grad = getCachedLinearGradient(
    ctx,
    `mtn2|${gTop}|${gBot}|${cfg.topColor}|${cfg.bottomColor}`,
    0, gTop, 0, gBot,
    [
      [0, cfg.topColor],
      [1, cfg.bottomColor],
    ]
  );

  ctx.save();
  ctx.globalAlpha = cfg.alpha;
  ctx.fillStyle = grad || cfg.topColor;
  ctx.beginPath();
  ctx.moveTo(-40, groundBottomY);
  for (let x = -40; x <= viewW + 64; x += step) {
    const h = sampleRidgeHeight(table, x + scrollX) * cfg.amp;
    ctx.lineTo(x, cfg.baseY - h);
  }
  ctx.lineTo(viewW + 64, groundBottomY);
  ctx.closePath();
  ctx.fill();

  if (drawRim && cfg.rimColor) {
    ctx.strokeStyle = cfg.rimColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let x = -40; x <= viewW + 64; x += step) {
      const h = sampleRidgeHeight(table, x + scrollX) * cfg.amp;
      const y = cfg.baseY - h + 0.8;
      if (x === -40) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawValleyMist(ctx, viewW, baseY, mistHeight, mistColor, keyTag) {
  const y0 = Math.round(baseY - mistHeight * 0.65);
  const y1 = Math.round(baseY + mistHeight * 0.35);
  const grad = getCachedLinearGradient(
    ctx,
    `mist2|${keyTag}|${y0}|${y1}|${mistColor}`,
    0, y0, 0, y1,
    [
      [0, 'rgba(226, 232, 244, 0)'],
      [0.52, mistColor],
      [1, 'rgba(15, 27, 48, 0)'],
    ]
  );
  ctx.save();
  ctx.fillStyle = grad || mistColor;
  ctx.fillRect(-40, y0, viewW + 80, y1 - y0);
  ctx.restore();
}

/**
 * Draw far ridge -> valley mist -> near ridge (with subtle snow-crest rim) -> base mist.
 * Strictly zero shadowBlur, zero per-frame gradient or object allocation.
 */
export function drawMountainLayers(ctx, camX, viewport) {
  if (!ctx) return;
  const vp = viewport || {};
  const viewW = Math.max(1, Number.isFinite(vp.viewW) ? vp.viewW : 1280);
  const groundBottomY = (Number.isFinite(vp.groundY) ? vp.groundY : CONSTANTS.GROUND_Y) + 28;
  const cx = Number.isFinite(camX) ? camX : 0;

  // Far mountain ridge + soft valley mist separating far and near ranges
  const farCfg = MOUNTAIN_LAYER_CONFIG.far;
  drawSingleRidge(ctx, FAR_RIDGE_HEIGHTS, cx * farCfg.parallax, viewW, farCfg, groundBottomY, false);
  drawValleyMist(ctx, viewW, farCfg.baseY - 6, farCfg.mistHeight, farCfg.mistColor, 'far');

  // Near mountain ridge with pale snow crest rim + base mist
  const nearCfg = MOUNTAIN_LAYER_CONFIG.near;
  drawSingleRidge(ctx, NEAR_RIDGE_HEIGHTS, cx * nearCfg.parallax, viewW, nearCfg, groundBottomY, true);
  drawValleyMist(ctx, viewW, nearCfg.baseY + 4, nearCfg.mistHeight, nearCfg.mistColor, 'near');
}
