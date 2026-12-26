/**
 * src/render/sky.js — R2-BG-07 unified sky & backdrop assembler.
 * Layer order:
 *   1. Quantized 3-band twilight sky (sky_palette_cache.js)
 *   2. Cached sunrise bloom & fever aurora glow (<= 512×512 sprites)
 *   3. 3-layer HUD/moon-safe starfield (starfield_layer.js)
 *   4. Vertical draped Aurora Borealis curtains (aurora_ribbons.js, stopped cleanly on DAWN_FINISH)
 *   5. Shooting stars (fx.drawShootingStars)
 *   6. Cool-night far-background amber scroll dimmer (amber_scroll_dimmer.js, WeakMap-cached)
 *   7. Single-drawImage 256×256 transparent crescent moon (moon_cache.js)
 *   8. Dual-layer asymmetric mountain ridges & valley mist (mountain_layers.js)
 *   9. 2-layer offscreen-atlas snowy pines (pine_layers.js)
 *
 * Strictly zero shadowBlur, zero per-frame gradient allocation, zero dead halo code.
 */

import { CONSTANTS, clamp, lerp } from '../core.js';
import { DAWN_FINISH_RITARDANDO_STEPS } from '../audio/stems/bgm_state_machine.js';
import {
  getCachedSkyBackdrop,
  getFeverGlowCanvas,
  getSunriseBloomCanvas,
  resolveSkyStopColors,
} from './sky/sky_palette_cache.js';
import { drawStarfieldLayer } from './sky/starfield_layer.js';
import { drawAuroraRibbons } from './sky/aurora_ribbons.js';
import { applyAmberScrollDimmer } from './sky/amber_scroll_dimmer.js';
import { computeMoonAnchor, drawMoonSprite } from './sky/moon_cache.js';
import { drawMountainLayers } from './sky/mountain_layers.js';
import { drawPineLayers } from './sky/pine_layers.js';

export const MAX_AURORA_RIBBONS = 2;
export const SKY_TEMP_STOPS = Object.freeze(['MIDNIGHT', 'AURORA', 'DAWN']);
export const SKY_CACHE_STEPS = 16;

const MAX_GRAD_CACHE_ENTRIES = 64;
const ctxGradCaches = new WeakMap();

const DAWN_BLOOM_PEAK_SEC = DAWN_FINISH_RITARDANDO_STEPS[DAWN_FINISH_RITARDANDO_STEPS.length - 1]; // 0.66s
const DAWN_RITARDANDO_TOTAL_SEC = DAWN_FINISH_RITARDANDO_STEPS.reduce((sum, s) => sum + s, 0);
const dawnFinishStartTimes = new WeakMap();

function resolveDawnBloomPulse(state, t, auroraStopped, reducedMotion) {
  if (!auroraStopped || reducedMotion) return 0;
  let elapsed = null;
  if (Number.isFinite(state.dawnFinishElapsedSec)) {
    elapsed = Math.max(0, state.dawnFinishElapsedSec);
  } else if (Number.isFinite(state.dawnCompleteElapsedSec)) {
    elapsed = Math.max(0, state.dawnCompleteElapsedSec);
  } else if (state && typeof state === 'object' && Number.isFinite(t)) {
    let startT = dawnFinishStartTimes.get(state);
    if (!Number.isFinite(startT) || t < startT) {
      startT = t;
      dawnFinishStartTimes.set(state, startT);
    }
    elapsed = Math.max(0, t - startT);
  }
  if (!Number.isFinite(elapsed)) return 0;
  // R8-W1-07 1C-1: peak anchored at t + 0.66s, decaying smoothly over DAWN_FINISH_RITARDANDO_STEPS
  if (elapsed <= DAWN_BLOOM_PEAK_SEC) {
    return Math.sin((elapsed / DAWN_BLOOM_PEAK_SEC) * Math.PI * 0.5);
  }
  const decaySpan = Math.max(0.01, DAWN_RITARDANDO_TOTAL_SEC - DAWN_BLOOM_PEAK_SEC);
  const decay = clamp(1 - (elapsed - DAWN_BLOOM_PEAK_SEC) / decaySpan, 0, 1);
  return decay * decay;
}

function getCachedLinearGradient(ctx, key, x0, y0, x1, y1, stops) {
  if (!ctx || typeof ctx.createLinearGradient !== 'function') return null;
  if (typeof ctx === 'object') {
    let map = ctxGradCaches.get(ctx);
    if (!map) {
      map = new Map();
      ctxGradCaches.set(ctx, map);
    }
    const hit = map.get(key);
    if (hit) return hit;
    if (map.size >= MAX_GRAD_CACHE_ENTRIES) {
      const oldest = map.keys().next().value;
      map.delete(oldest);
    }
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    map.set(key, g);
    return g;
  }
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
  return g;
}

/**
 * R13-T10: Quantize sky temperature into 3 bands (MIDNIGHT / AURORA / DAWN)
 * with low-frequency cache bucket for offscreen reuse.
 */
export function resolveSkyTemperatureBand(state) {
  const st = state || {};
  const dawnP = clamp(Number.isFinite(st.dawnProgress) ? st.dawnProgress : 0, 0, 1);
  const isDawnFinish = isAuroraStopped(st);
  const band = (isDawnFinish || dawnP >= 0.55 || st.waveId === 'DAWN_BREATHER')
    ? 'DAWN'
    : (st.feverActive || st.phase === 'AURORA_RUSH' || (st.weatherEvent && st.weatherEvent.id === 'POLAR_SQUALL'))
      ? 'AURORA'
      : 'MIDNIGHT';
  const bucket = Math.round(dawnP * SKY_CACHE_STEPS);
  return { band, bucket, dawnP: isDawnFinish ? 1 : bucket / SKY_CACHE_STEPS, isDawnFinish };
}

/**
 * R13-T10: Clean dawn cutoff — aurora & flowing gold lines stop cleanly with zero tail.
 */
export function isAuroraStopped(state) {
  if (!state) return false;
  return state.phase === 'DAWN_FINISH'
    || state.mode === 'DAWN_FINISH'
    || Boolean(state.dawnComplete)
    || (Number.isFinite(state.dawnProgress) && state.dawnProgress >= 1);
}

/**
 * R13-T10: Lock aurora ribbons strictly below top bar and above highest roof peak.
 */
export function computeAuroraSafeBand(viewport) {
  const vp = viewport || {};
  const worldTopY = Number.isFinite(vp.worldTopY) ? vp.worldTopY : 0;
  const topBarClearY = worldTopY + (vp.mode === 'portrait' ? 88 : 56);
  const roofSafeLimitY = Number.isFinite(vp.roofPeakY) ? vp.roofPeakY - 40 : 340;
  const bottomY = Math.max(topBarClearY + 32, Math.min(240, roofSafeLimitY));
  return {
    topY: topBarClearY,
    bottomY,
    maxHeight: Math.max(24, bottomY - topBarClearY),
    ribbonCount: MAX_AURORA_RIBBONS,
  };
}

export function drawSkyAndBackdrop(ctx, state, viewport, camX, fx) {
  const { viewW, worldTopY, worldBottomY } = viewport;
  const isDawn = state.waveId === 'DAWN_BREATHER';
  const dawnP = clamp(state.dawnProgress || 0, 0, 1);
  const fever = Boolean(state.feverActive);
  const weatherId = state.weatherEvent ? state.weatherEvent.id : null;
  const isStarfall = weatherId === 'SILVER_STARFALL';
  const isSquall = weatherId === 'POLAR_SQUALL';
  const isRush = weatherId === 'CHIMNEY_RUSH';
  const t = state.mode === 'TITLE' ? state.titleTime : state.elapsedSec;
  const reducedMotion = Boolean(fx && typeof fx.isReducedMotion === 'function' && fx.isReducedMotion());
  const flags = { isStarfall, isSquall, isRush, isDawn, fever };

  // 1. Offscreen-cached 3-band twilight sky gradient (R2-BG-01)
  const skyTemp = resolveSkyTemperatureBand(state);
  const cachedSky = getCachedSkyBackdrop(viewport, skyTemp, flags);
  if (cachedSky && typeof ctx.drawImage === 'function') {
    ctx.drawImage(cachedSky, -40, worldTopY - 20);
  } else {
    const grad = getCachedLinearGradient(
      ctx,
      `sky|${skyTemp.band}|${skyTemp.bucket}|${Math.round(worldTopY)}|${isStarfall ? 1 : 0}|${isSquall ? 1 : 0}|${isRush ? 1 : 0}|${fever ? 1 : 0}`,
      0,
      worldTopY,
      0,
      CONSTANTS.SNOWBANK_Y,
      resolveSkyStopColors(skyTemp.dawnP, flags)
    );
    ctx.fillStyle = grad || '#091326';
    ctx.fillRect(-40, worldTopY - 20, viewW + 80, (worldBottomY - worldTopY) + 40);
  }

  // 2a. Cached sunrise bloom (<= 512×512 sprite, 1 drawImage)
  const auroraStopped = skyTemp.isDawnFinish;
  if (!auroraStopped && state && typeof state === 'object' && dawnFinishStartTimes.has(state)) {
    dawnFinishStartTimes.delete(state);
  }
  if (dawnP > 0.01) {
    const bloom = getSunriseBloomCanvas();
    if (bloom && typeof ctx.drawImage === 'function') {
      const dawnPulse = resolveDawnBloomPulse(state, t, auroraStopped, reducedMotion);
      const sunX = viewW * 0.56;
      const sunY = lerp(CONSTANTS.SNOWBANK_Y + 40, CONSTANTS.GROUND_Y - 120, dawnP);
      const r = viewW * (0.52 + dawnPulse * 0.04);
      ctx.save();
      ctx.globalAlpha = clamp(dawnP * 0.88 + dawnPulse * 0.08, 0, 0.90);
      ctx.drawImage(bloom, sunX - r, sunY - r, r * 2, r * 2);
      ctx.restore();
    }
  } else if (isRush && !auroraStopped) {
    // R8-W1-07 1C-2: CHIMNEY_RUSH warm bloom [0.09, 0.14]
    const bloom = getSunriseBloomCanvas();
    if (bloom && typeof ctx.drawImage === 'function') {
      const bp = Number.isFinite(state.beatPhase) ? state.beatPhase : (t || 0) * 1.04;
      const wv = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(bp * Math.PI * 2);
      const r = viewW * 0.48;
      ctx.save();
      ctx.globalAlpha = 0.09 + 0.05 * wv;
      ctx.drawImage(bloom, viewW * 0.54 - r, CONSTANTS.SNOWBANK_Y + 36 - r, r * 2, r * 2);
      ctx.restore();
    }
  }

  // 2b. Cached Fever radial sky glow (cleanly stopped at DAWN_FINISH)
  const auroraBoost = auroraStopped ? 0 : (fx && typeof fx.getAuroraFlash === 'function' ? fx.getAuroraFlash() : 0);
  if (!auroraStopped && (fever || auroraBoost > 0.05)) {
    const fGlow = getFeverGlowCanvas();
    if (fGlow && typeof ctx.drawImage === 'function') {
      const r = Math.max(220, viewW * 0.56);
      ctx.save();
      ctx.globalAlpha = clamp((fever ? 0.24 : 0) + auroraBoost * 0.22, 0, 0.44);
      ctx.drawImage(fGlow, viewW * 0.5 - r, 140 - r, r * 2, r * 2);
      ctx.restore();
    }
  }

  // Pre-compute moon anchor once so stars cleanly avoid the moon cutout & halo
  const moonAnchor = computeMoonAnchor(viewport);

  // 3. 3-layer zero-GC starfield avoiding HUD safe zone & moon region (R2-BG-02)
  drawStarfieldLayer(ctx, {
    viewport,
    timeSec: t,
    dawnProgress: dawnP,
    isStarfall,
    reducedMotion,
    moonAnchor,
    camX,
  });

  // 4. Vertical draped Aurora Borealis curtains (R2-BG-04, <= 2 curtains, clean DAWN_FINISH cutoff)
  const safeBand = computeAuroraSafeBand(viewport);
  drawAuroraRibbons(ctx, {
    viewW,
    safeBand,
    timeSec: t,
    fever,
    isSquall,
    isStarfall,
    auroraBoost,
    reducedMotion,
    auroraStopped,
  });

  // 5. Graceful periodic wish-bearing shooting stars streaking across the aurora sky
  if (fx && typeof fx.drawShootingStars === 'function') {
    fx.drawShootingStars(ctx);
  }

  // 6. Subtle cool-night far-background amber scroll dimmer (keeps foreground sleigh & chimneys crisp)
  const warmth = computeDawnWarmth(state);
  const starfallCoolFloor = isStarfall && !auroraStopped;
  if (warmth > 0.08 || dawnP > 0.05 || starfallCoolFloor) {
    const coolMin = starfallCoolFloor ? 0.12 : 0.08;
    applyAmberScrollDimmer(ctx, viewW, CONSTANTS.GROUND_Y, {
      coolTintAlpha: clamp(0.08 + Math.max(warmth, dawnP) * 0.16, coolMin, 0.24),
    });
  }

  // 7. Single-drawImage 256×256 transparent crescent moon (R2-BG-03)
  drawMoonSprite(ctx, viewport, { anchor: moonAnchor, dawnProgress: dawnP });

  // 8. Dual-layer asymmetric alpine ridges with valley mist (R2-BG-05)
  drawMountainLayers(ctx, camX, viewport);

  // 9. Multi-layer snowy pines from cached 3-variant offscreen atlas (R2-BG-06)
  drawPineLayers(ctx, camX, viewport);
}

/**
 * M28 pure helper: compute horizon warmth (0..1) rising smoothly with combo & waveCycle
 * from Prussian deep blue into twilight indigo -> Dawn Rose-Gold (#E89B96) / Warm Apricot (#FFD1A9).
 */
export function computeDawnWarmth(state) {
  if (!state) return 0;
  if (Number.isFinite(state.dawnWarmthOverride)) {
    return Math.max(0, Math.min(1, state.dawnWarmthOverride));
  }
  const comboBoost = Math.min(0.65, (state.combo || 0) * 0.08);
  const cycleBoost = Math.min(0.35, (state.waveCycle || 0) * 0.14);
  const dawnBoost = state.dawnProgress ? state.dawnProgress * 0.55 : 0;
  return Math.max(0, Math.min(1, comboBoost + cycleBoost + dawnBoost));
}
