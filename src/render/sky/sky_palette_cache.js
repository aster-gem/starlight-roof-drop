/**
 * src/render/sky/sky_palette_cache.js — R2-BG-01
 * Quantized 3-band twilight sky palette + offscreen-cached canvases for:
 *   - sky gradient backdrop (crisp deep indigo -> translucent horizon, no muddy grey-purple band)
 *   - sunrise radial bloom (<= 512×512)
 *   - fever radial glow (<= 512×512)
 * Zero shadowBlur, zero per-frame gradient allocation.
 */

import { CONSTANTS, clamp, lerp } from '../../core.js';

export const BLOOM_CACHE_MAX_SIZE = 512;

export const SKY_PALETTES = Object.freeze({
  MIDNIGHT: Object.freeze({
    zenith: '#091326',
    upper: '#112543',
    mid: '#1C3456',
    horizon: '#2A4160',
  }),
  STARFALL: Object.freeze({
    zenith: '#070F22',
    upper: '#0E203D',
    mid: '#1A3052',
    horizon: '#263C5A',
  }),
  SQUALL: Object.freeze({
    zenith: '#091428',
    upper: '#112842',
    mid: '#1B3652',
    horizon: '#29425B',
  }),
  AURORA: Object.freeze({
    zenith: '#081529',
    upper: '#102D49',
    mid: '#1D4258',
    horizon: '#2D4C60',
  }),
  RUSH: Object.freeze({
    zenith: '#0A152B',
    upper: '#152A4A',
    mid: '#233A5A',
    horizon: '#334662',
  }),
  DAWN: Object.freeze({
    zenith: '#262444',
    upper: '#55415E',
    mid: '#BE7C6C',
    horizon: '#F0C78E',
  }),
});

function lerpHexColor(hexA, hexB, t) {
  const k = clamp(t, 0, 1);
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, k));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, k));
  const bl = Math.round(lerp(a & 255, b & 255, k));
  return `rgb(${r}, ${g}, ${bl})`;
}

/** Resolve the 4 vertical gradient stop colors for the current mood and dawn progress. */
export function resolveSkyStopColors(dawnP, flags) {
  const p = clamp(Number.isFinite(dawnP) ? dawnP : 0, 0, 1);
  const f = flags || {};
  const base = f.fever
    ? SKY_PALETTES.AURORA
    : f.isStarfall
      ? SKY_PALETTES.STARFALL
      : f.isSquall
        ? SKY_PALETTES.SQUALL
        : f.isRush
          ? SKY_PALETTES.RUSH
          : SKY_PALETTES.MIDNIGHT;
  const dawn = SKY_PALETTES.DAWN;
  return [
    [0.0, lerpHexColor(base.zenith, dawn.zenith, p)],
    [0.42, lerpHexColor(base.upper, dawn.upper, p)],
    [0.78, lerpHexColor(base.mid, dawn.mid, p)],
    [1.0, lerpHexColor(base.horizon, dawn.horizon, p)],
  ];
}

let skyCacheCanvas = null;
let skyCacheKey = '';
let sunriseBloomCanvas = null;
let feverGlowCanvas = null;

function defaultCreateCanvas(w, h) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function resetSkyPaletteCaches() {
  skyCacheCanvas = null;
  skyCacheKey = '';
  sunriseBloomCanvas = null;
  feverGlowCanvas = null;
}

export function getCachedSkyBackdrop(viewport, skyTemp, flags, createCanvasFn = defaultCreateCanvas) {
  const w = Math.max(1, Math.round((viewport.viewW || 1280) + 80));
  const h = Math.max(1, Math.round(((viewport.worldBottomY ?? 720) - (viewport.worldTopY ?? 0)) + 40));
  const f = flags || {};
  const key = `${w}x${h}|${skyTemp.band}|${skyTemp.bucket}|${f.isStarfall ? 1 : 0}|${f.isSquall ? 1 : 0}|${f.isRush ? 1 : 0}|${f.isDawn ? 1 : 0}|${f.fever ? 1 : 0}`;
  if (skyCacheCanvas && skyCacheKey === key) return skyCacheCanvas;

  if (!skyCacheCanvas) skyCacheCanvas = createCanvasFn(w, h);
  if (!skyCacheCanvas) return null;
  const sizeChanged = skyCacheCanvas.width !== w || skyCacheCanvas.height !== h;
  if (sizeChanged) {
    skyCacheCanvas.width = w;
    skyCacheCanvas.height = h;
  }
  const sctx = skyCacheCanvas.getContext('2d');
  if (!sctx) return null;
  if (!sizeChanged && typeof sctx.clearRect === 'function') {
    sctx.clearRect(0, 0, w, h);
  }

  const grad = sctx.createLinearGradient(0, 20, 0, CONSTANTS.SNOWBANK_Y - (viewport.worldTopY ?? 0) + 20);
  const stops = resolveSkyStopColors(skyTemp.dawnP, f);
  for (let i = 0; i < stops.length; i++) {
    grad.addColorStop(stops[i][0], stops[i][1]);
  }
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, w, h);

  skyCacheKey = key;
  return skyCacheCanvas;
}

/** Pre-baked <= 512×512 sunrise radial bloom sprite (drawn scaled via 1 drawImage). */
export function getSunriseBloomCanvas(createCanvasFn = defaultCreateCanvas) {
  if (sunriseBloomCanvas) return sunriseBloomCanvas;
  const size = BLOOM_CACHE_MAX_SIZE;
  const c = createCanvasFn(size, size);
  if (!c || typeof c.getContext !== 'function') return null;
  const gctx = c.getContext('2d');
  if (!gctx || typeof gctx.createRadialGradient !== 'function') return null;

  const half = size * 0.5;
  const sg = gctx.createRadialGradient(half, half, 12, half, half, half - 4);
  sg.addColorStop(0.0, 'rgba(255, 245, 200, 0.85)');
  sg.addColorStop(0.28, 'rgba(255, 198, 128, 0.48)');
  sg.addColorStop(0.62, 'rgba(229, 126, 138, 0.18)');
  sg.addColorStop(1.0, 'rgba(229, 126, 138, 0)');
  gctx.fillStyle = sg;
  gctx.fillRect(0, 0, size, size);

  sunriseBloomCanvas = c;
  return sunriseBloomCanvas;
}

/** Pre-baked <= 512×512 fever aurora radial glow sprite (drawn scaled via 1 drawImage). */
export function getFeverGlowCanvas(createCanvasFn = defaultCreateCanvas) {
  if (feverGlowCanvas) return feverGlowCanvas;
  const size = BLOOM_CACHE_MAX_SIZE;
  const c = createCanvasFn(size, size);
  if (!c || typeof c.getContext !== 'function') return null;
  const gctx = c.getContext('2d');
  if (!gctx || typeof gctx.createRadialGradient !== 'function') return null;

  const half = size * 0.5;
  const fg = gctx.createRadialGradient(half, half, 16, half, half, half - 4);
  fg.addColorStop(0.0, 'rgba(255, 224, 102, 0.72)');
  fg.addColorStop(0.42, 'rgba(92, 230, 192, 0.36)');
  fg.addColorStop(1.0, 'rgba(92, 230, 192, 0)');
  gctx.fillStyle = fg;
  gctx.fillRect(0, 0, size, size);

  feverGlowCanvas = c;
  return feverGlowCanvas;
}
