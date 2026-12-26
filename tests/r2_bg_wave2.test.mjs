import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import {
  BLOOM_CACHE_MAX_SIZE,
  getCachedSkyBackdrop,
  getFeverGlowCanvas,
  getSunriseBloomCanvas,
  resetSkyPaletteCaches,
  resolveSkyStopColors,
} from '../src/render/sky/sky_palette_cache.js';

import {
  AURORA_ALPHA_CAPS,
  AURORA_SLICE_COUNT,
  AURORA_SLICE_H,
  AURORA_TOTAL_TEMPLATE_PIXELS,
  drawAuroraRibbons,
  getAuroraSliceTemplates,
  resetAuroraTemplates,
} from '../src/render/sky/aurora_ribbons.js';

import { applyAmberScrollDimmer } from '../src/render/sky/amber_scroll_dimmer.js';

import {
  MAX_AURORA_RIBBONS,
  SKY_CACHE_STEPS,
  SKY_TEMP_STOPS,
  computeAuroraSafeBand,
  computeDawnWarmth,
  drawSkyAndBackdrop,
  isAuroraStopped,
  resolveSkyTemperatureBand,
} from '../src/render/sky.js';

function createMockCtx() {
  const ops = [];
  const gradCalls = [];
  const ctx = {
    ops,
    gradCalls,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    save() { ops.push({ op: 'save' }); },
    restore() { ops.push({ op: 'restore' }); },
    beginPath() { ops.push({ op: 'beginPath' }); },
    closePath() { ops.push({ op: 'closePath' }); },
    moveTo(x, y) { ops.push({ op: 'moveTo', x, y }); },
    lineTo(x, y) { ops.push({ op: 'lineTo', x, y }); },
    quadraticCurveTo(cpx, cpy, x, y) { ops.push({ op: 'quadraticCurveTo', cpx, cpy, x, y }); },
    arc(x, y, r) { ops.push({ op: 'arc', x, y, r }); },
    fill() { ops.push({ op: 'fill' }); },
    stroke() { ops.push({ op: 'stroke' }); },
    fillRect(x, y, w, h) { ops.push({ op: 'fillRect', x, y, w, h }); },
    drawImage(...args) { ops.push({ op: 'drawImage', args, alpha: ctx.globalAlpha }); },
    createLinearGradient(x0, y0, x1, y1) {
      gradCalls.push({ type: 'linear', x0, y0, x1, y1 });
      const stops = [];
      return { addColorStop(t, c) { stops.push([t, c]); }, stops };
    },
    createRadialGradient(x0, y0, r0, x1, y1, r1) {
      gradCalls.push({ type: 'radial', x0, y0, r0, x1, y1, r1 });
      const stops = [];
      return { addColorStop(t, c) { stops.push([t, c]); }, stops };
    },
  };
  return ctx;
}

function createMockCanvasFactory() {
  const created = [];
  const fn = (w, h) => {
    const ctx = createMockCtx();
    const canvas = { width: w, height: h, ctx, getContext: () => ctx };
    created.push(canvas);
    return canvas;
  };
  return { fn, created };
}

test('R2-BG-01: sky_palette_cache enforces <=512x512 blooms and caches backdrop cleanly', () => {
  resetSkyPaletteCaches();
  const factory = createMockCanvasFactory();
  const vp = { viewW: 1280, worldTopY: 0, worldBottomY: 720 };
  const temp1 = { band: 'MIDNIGHT', bucket: 0, dawnP: 0 };
  const flags = { isStarfall: false, isSquall: false, isRush: false, isDawn: false, fever: false };

  const c1 = getCachedSkyBackdrop(vp, temp1, flags, factory.fn);
  const c2 = getCachedSkyBackdrop(vp, temp1, flags, factory.fn);
  assert.equal(c1, c2, 'sky backdrop must hit cache for identical key');
  assert.equal(factory.created.length, 1);

  // Changing bucket triggers single rebake
  const temp2 = { band: 'DAWN', bucket: 10, dawnP: 10 / SKY_CACHE_STEPS };
  getCachedSkyBackdrop(vp, temp2, flags, factory.fn);
  assert.equal(c1.ctx.gradCalls.length, 2, 'backdrop gradient rebaked only when key changes');

  // Blooms strictly <= 512x512 and cached
  const s1 = getSunriseBloomCanvas(factory.fn);
  const s2 = getSunriseBloomCanvas(factory.fn);
  assert.equal(s1, s2);
  assert.ok(s1.width <= BLOOM_CACHE_MAX_SIZE && s1.height <= BLOOM_CACHE_MAX_SIZE);

  const f1 = getFeverGlowCanvas(factory.fn);
  const f2 = getFeverGlowCanvas(factory.fn);
  assert.equal(f1, f2);
  assert.ok(f1.width <= BLOOM_CACHE_MAX_SIZE && f1.height <= BLOOM_CACHE_MAX_SIZE);

  const stops = resolveSkyStopColors(0, flags);
  assert.equal(stops.length, 4);
  resetSkyPaletteCaches();
});

test('R2-BG-04: aurora_ribbons respects r2-2 template, pixel, and alpha budgets', () => {
  assert.ok(AURORA_SLICE_COUNT <= 4);
  assert.ok(AURORA_SLICE_H <= 160);
  assert.ok(AURORA_TOTAL_TEMPLATE_PIXELS <= 250_000);
  assert.ok(AURORA_ALPHA_CAPS.normalRibbon <= 0.36);
  assert.ok(AURORA_ALPHA_CAPS.feverRibbon <= 0.48);
  assert.ok(AURORA_ALPHA_CAPS.combinedPeak <= 0.56);

  resetAuroraTemplates();
  const factory = createMockCanvasFactory();
  const t1 = getAuroraSliceTemplates(factory.fn);
  const t2 = getAuroraSliceTemplates(factory.fn);
  assert.equal(t1, t2, 'aurora templates must be cached');
  assert.equal(t1.length, AURORA_SLICE_COUNT);

  const ctx = createMockCtx();
  const safeBand = computeAuroraSafeBand({ viewW: 1280, worldTopY: 0, mode: 'landscape' });

  // Normal state
  const resNorm = drawAuroraRibbons(ctx, {
    viewW: 1280, safeBand, timeSec: 1.2, fever: false, createCanvasFn: factory.fn,
  });
  assert.equal(resNorm.drawn, MAX_AURORA_RIBBONS);
  assert.ok(resNorm.peakAlpha <= AURORA_ALPHA_CAPS.combinedPeak);

  // Every drawImage alpha must stay under fever/normal cap
  for (const op of ctx.ops.filter((o) => o.op === 'drawImage')) {
    assert.ok(op.alpha <= AURORA_ALPHA_CAPS.normalRibbon + 1e-6);
  }

  // DAWN_FINISH stops cleanly with zero draws
  const ctxStopped = createMockCtx();
  const resStop = drawAuroraRibbons(ctxStopped, {
    viewW: 1280, safeBand, timeSec: 3.4, fever: true, auroraStopped: true, createCanvasFn: factory.fn,
  });
  assert.equal(resStop.drawn, 0);
  assert.equal(ctxStopped.ops.filter((o) => o.op === 'drawImage').length, 0);
  resetAuroraTemplates();
});

test('R2-BG-07: amber_scroll_dimmer caches WeakMap gradient and sky.js preserves all exports', () => {
  const ctx = createMockCtx();
  applyAmberScrollDimmer(ctx, 1280, 648, { coolTintAlpha: 0.2 });
  assert.equal(ctx.gradCalls.length, 1);
  // Repeated call with same dimensions reuses cached gradient
  applyAmberScrollDimmer(ctx, 1280, 648, { coolTintAlpha: 0.2 });
  assert.equal(ctx.gradCalls.length, 1, 'amber dimmer gradient must be cached in WeakMap');

  // Verify required sky.js exports
  assert.deepEqual(SKY_TEMP_STOPS, ['MIDNIGHT', 'AURORA', 'DAWN']);
  assert.equal(typeof resolveSkyTemperatureBand, 'function');
  assert.equal(typeof isAuroraStopped, 'function');
  assert.equal(typeof computeAuroraSafeBand, 'function');
  assert.equal(typeof computeDawnWarmth, 'function');
  assert.equal(typeof drawSkyAndBackdrop, 'function');

  // Smoke run drawSkyAndBackdrop in headless Node across MIDNIGHT, FEVER, DAWN_FINISH
  const fxStub = {
    getAuroraFlash: () => 0.1,
    isReducedMotion: () => false,
    drawShootingStars: () => {},
  };
  const vp = { viewW: 390, worldTopY: 0, worldBottomY: 844, mode: 'portrait', groundY: 648 };
  for (const state of [
    { mode: 'PLAYING', elapsedSec: 2, dawnProgress: 0, feverActive: false, combo: 0 },
    { mode: 'PLAYING', elapsedSec: 5, dawnProgress: 0.2, feverActive: true, combo: 6 },
    { mode: 'DAWN_FINISH', elapsedSec: 12, dawnProgress: 1, dawnComplete: true, feverActive: true, combo: 8 },
  ]) {
    const rctx = createMockCtx();
    drawSkyAndBackdrop(rctx, state, vp, 120, fxStub);
    assert.ok(rctx.ops.length > 0);
  }
});

test('R2-BG-07: all 7 sky modules are wired into sky.js with zero shadowBlur and zero dead halo', () => {
  const skySrc = fs.readFileSync(new URL('../src/render/sky.js', import.meta.url), 'utf8');
  for (const mod of [
    'sky_palette_cache.js',
    'starfield_layer.js',
    'aurora_ribbons.js',
    'amber_scroll_dimmer.js',
    'moon_cache.js',
    'mountain_layers.js',
    'pine_layers.js',
  ]) {
    assert.ok(skySrc.includes(mod), `sky.js must import ${mod}`);
  }
  assert.equal(/\bconst\s+halo\b/.test(skySrc), false, 'dead halo variable must not return');

  const files = [
    'src/render/sky.js',
    'src/render/sky/sky_palette_cache.js',
    'src/render/sky/aurora_ribbons.js',
    'src/render/sky/amber_scroll_dimmer.js',
    'src/render/sky/starfield_layer.js',
    'src/render/sky/moon_cache.js',
    'src/render/sky/mountain_layers.js',
    'src/render/sky/pine_layers.js',
  ];
  for (const rel of files) {
    const src = fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
    const codeLines = src.split('\n').filter((line) => !/^\s*(\/\/|\*)/.test(line));
    assert.equal(codeLines.some((l) => l.includes('shadowBlur')), false, `${rel} must have zero shadowBlur`);
  }
  const auroraSrc = fs.readFileSync(new URL('../src/render/sky/aurora_ribbons.js', import.meta.url), 'utf8');
  const auroraCode = auroraSrc.split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)); assert.equal(auroraCode.some((l) => l.includes('pts.push')), false, 'aurora_ribbons must not push per-frame pts arrays');
});
