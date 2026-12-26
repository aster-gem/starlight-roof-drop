/**
 * src/render/sky/aurora_ribbons.js — R2-BG-04
 * Vertical draped Aurora Borealis curtains (replaces horizontal white-tape bands).
 * Strictly enforces r2-2 quantitative budgets:
 *   - max 2 aurora curtains
 *   - <= 4 pre-baked vertical curtain slice templates, height <= 160px, total pixels <= 0.25M px
 *   - normal single ribbon alpha <= 0.36, fever <= 0.48, combined peak <= 0.56
 *   - pre-allocated Float32Array buffers (zero per-frame pts.push or object literals)
 *   - zero shadowBlur, clean cutoff at DAWN_FINISH
 */

import { clamp } from '../../core.js';

export const AURORA_SLICE_COUNT = 4; // <= 4 templates
export const AURORA_SLICE_W = 64;
export const AURORA_SLICE_H = 144;   // <= 160px
export const AURORA_TOTAL_TEMPLATE_PIXELS = AURORA_SLICE_COUNT * AURORA_SLICE_W * AURORA_SLICE_H; // 36,864 <= 250,000

export const AURORA_ALPHA_CAPS = Object.freeze({
  normalRibbon: 0.36,
  feverRibbon: 0.48,
  combinedPeak: 0.56,
});

export const AURORA_SLICE_PALETTES = Object.freeze([
  // 0: Calm emerald-teal drape
  Object.freeze([
    [0.0, 'rgba(92, 230, 192, 0)'],
    [0.18, 'rgba(92, 230, 192, 0.48)'],
    [0.44, 'rgba(104, 198, 224, 0.34)'],
    [0.74, 'rgba(123, 140, 224, 0.14)'],
    [1.0, 'rgba(11, 16, 38, 0)'],
  ]),
  // 1: Soft violet-mint secondary drape
  Object.freeze([
    [0.0, 'rgba(123, 140, 224, 0)'],
    [0.20, 'rgba(123, 140, 224, 0.42)'],
    [0.48, 'rgba(107, 207, 196, 0.28)'],
    [0.78, 'rgba(84, 162, 190, 0.10)'],
    [1.0, 'rgba(11, 16, 38, 0)'],
  ]),
  // 2: Fever warm-gold fringed mint curtain
  Object.freeze([
    [0.0, 'rgba(255, 228, 152, 0)'],
    [0.16, 'rgba(255, 228, 152, 0.46)'],
    [0.42, 'rgba(92, 230, 192, 0.38)'],
    [0.74, 'rgba(123, 140, 224, 0.14)'],
    [1.0, 'rgba(11, 16, 38, 0)'],
  ]),
  // 3: Starfall cool silver-ice curtain
  Object.freeze([
    [0.0, 'rgba(206, 224, 246, 0)'],
    [0.18, 'rgba(206, 224, 246, 0.38)'],
    [0.46, 'rgba(148, 198, 232, 0.26)'],
    [0.76, 'rgba(123, 140, 224, 0.10)'],
    [1.0, 'rgba(11, 16, 38, 0)'],
  ]),
]);

const MAX_RIBBON_COLS = 48;
// Pre-allocated Float32Arrays for zero per-frame allocation
const colYBuffer = new Float32Array(MAX_RIBBON_COLS);
const colScaleBuffer = new Float32Array(MAX_RIBBON_COLS);

let sliceTemplates = null;

function defaultCreateCanvas(w, h) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function resetAuroraTemplates() {
  sliceTemplates = null;
}

/**
 * Bake vertical draped silk-like aurora slice templates with feathered horizontal edges
 * and vertical ray striations (no harsh solid horizontal tape).
 */
export function getAuroraSliceTemplates(createCanvasFn = defaultCreateCanvas) {
  if (sliceTemplates) return sliceTemplates;
  const built = [];
  for (let s = 0; s < AURORA_SLICE_COUNT; s++) {
    const c = createCanvasFn(AURORA_SLICE_W, AURORA_SLICE_H);
    if (!c || typeof c.getContext !== 'function') return null;
    const actx = c.getContext('2d');
    if (!actx || typeof actx.createLinearGradient !== 'function') return null;

    const grad = actx.createLinearGradient(0, AURORA_SLICE_H, 0, 0);
    const stops = AURORA_SLICE_PALETTES[s];
    for (let i = 0; i < stops.length; i++) grad.addColorStop(stops[i][0], stops[i][1]);

    // Soft vertical ray columns inside the slice (stronger on the draped edge)
    const rayCount = 7;
    for (let r = 0; r < rayCount; r++) {
      const rx = ((r + 0.5) / rayCount) * AURORA_SLICE_W;
      const rw = 10 + (r % 3) * 4;
      const edgeFade = Math.sin(((r + 0.5) / rayCount) * Math.PI);
      actx.save();
      actx.globalAlpha = 0.28 + 0.62 * edgeFade;
      actx.fillStyle = grad;
      actx.fillRect(rx - rw * 0.5, 0, rw, AURORA_SLICE_H);
      actx.restore();
    }
    built.push(c);
  }
  sliceTemplates = built;
  return sliceTemplates;
}

function drawDrapedCurtain(ctx, template, viewW, baseY, maxH, amp, freq, speed, t, alpha) {
  if (!template) return;
  const colW = Math.max(36, Math.ceil(viewW / 20));
  const count = Math.min(MAX_RIBBON_COLS, Math.ceil((viewW + colW * 2) / colW));
  const drawStartX = -colW;

  // Populate pre-allocated buffers (zero GC)
  for (let i = 0; i < count; i++) {
    const x = drawStartX + i * colW;
    const wave = Math.sin(x * freq + t * speed) * amp
      + Math.cos(x * freq * 1.85 - t * speed * 0.65) * (amp * 0.42);
    colYBuffer[i] = baseY + wave;
    // Staggered vertical curtain height gives billowing silk crest variation
    colScaleBuffer[i] = 0.52 + 0.48 * (0.5 + 0.5 * Math.sin(x * freq * 1.45 - t * speed * 0.4 + 1.1));
  }

  ctx.save();
  for (let i = 0; i < count; i++) {
    const x = drawStartX + i * colW;
    const h = Math.min(maxH, maxH * colScaleBuffer[i]);
    const dy = colYBuffer[i] - h * 0.55;
    const shimmer = 0.72 + 0.28 * Math.sin(i * 0.9 + t * speed * 1.2);
    ctx.globalAlpha = clamp(alpha * shimmer, 0, AURORA_ALPHA_CAPS.feverRibbon);
    ctx.drawImage(
      template,
      0, 0, AURORA_SLICE_W, AURORA_SLICE_H,
      x - 10, dy, colW + 20, h
    );
  }
  ctx.restore();
}

/**
 * Draw up to 2 vertical draped aurora curtains inside safeBand.
 * Stops cleanly with zero tail when auroraStopped === true.
 */
export function drawAuroraRibbons(ctx, options) {
  if (!ctx || !options) return { drawn: 0, peakAlpha: 0 };
  const {
    viewW = 1280,
    safeBand,
    timeSec = 0,
    fever = false,
    isSquall = false,
    isStarfall = false,
    auroraBoost = 0,
    reducedMotion = false,
    auroraStopped = false,
    createCanvasFn = defaultCreateCanvas,
  } = options;

  if (auroraStopped) return { drawn: 0, peakAlpha: 0 };
  const templates = getAuroraSliceTemplates(createCanvasFn);
  if (!templates) return { drawn: 0, peakAlpha: 0 };

  const band = safeBand || { topY: 56, bottomY: 240, maxHeight: 184 };
  const t = reducedMotion ? 0 : timeSec;

  const ribbonCap = fever ? AURORA_ALPHA_CAPS.feverRibbon : AURORA_ALPHA_CAPS.normalRibbon;
  const rawA1 = ((fever || isSquall) ? 0.34 : 0.26) + auroraBoost * 0.12;
  const rawA2 = (fever ? 0.28 : 0.20) + auroraBoost * 0.08;
  const a1 = clamp(rawA1, 0, ribbonCap);
  let a2 = clamp(rawA2, 0, ribbonCap);
  if (a1 + a2 > AURORA_ALPHA_CAPS.combinedPeak) {
    a2 = Math.max(0, AURORA_ALPHA_CAPS.combinedPeak - a1);
  }

  const primaryIdx = fever ? 2 : (isStarfall ? 3 : 0);
  const secondaryIdx = fever ? 0 : 1;

  const aY = band.topY + band.maxHeight * 0.42;
  const h1 = Math.min(AURORA_SLICE_H, band.maxHeight * 0.92);
  const h2 = Math.min(AURORA_SLICE_H, band.maxHeight * 0.72);

  drawDrapedCurtain(
    ctx, templates[primaryIdx], viewW, aY, h1,
    Math.min(isSquall ? 22 : 16, band.maxHeight * 0.14),
    0.0042, isSquall ? 0.68 : 0.34, t, a1
  );
  drawDrapedCurtain(
    ctx, templates[secondaryIdx], viewW, Math.min(band.bottomY - h2 * 0.25, aY + 22), h2,
    Math.min(13, band.maxHeight * 0.10),
    0.0061, -0.24, t + 2.3, a2
  );

  return { drawn: 2, peakAlpha: Math.min(AURORA_ALPHA_CAPS.combinedPeak, a1 + a2) };
}
