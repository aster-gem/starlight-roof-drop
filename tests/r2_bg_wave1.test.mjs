import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import {
  FAR_STARS,
  MID_STARS,
  NEAR_STARS,
  STAR_LAYER_COUNTS,
  STAR_STRIDE,
  TOTAL_STARS,
  computeStarSafeBand,
  drawStarfieldLayer,
  isInsideExclusionCircle,
} from '../src/render/sky/starfield_layer.js';

import {
  MOON_SPRITE_SIZE,
  computeMoonAnchor,
  drawMoonSprite,
  getMoonSpriteCanvas,
  resetMoonSpriteCache,
} from '../src/render/sky/moon_cache.js';

import {
  FAR_RIDGE_HEIGHTS,
  MOUNTAIN_LAYER_CONFIG,
  NEAR_RIDGE_HEIGHTS,
  RIDGE_PERIOD_W,
  RIDGE_SAMPLES,
  drawMountainLayers,
  sampleRidgeHeight,
} from '../src/render/sky/mountain_layers.js';

import {
  PINE_ATLAS_H,
  PINE_ATLAS_W,
  PINE_CELL_H,
  PINE_CELL_W,
  PINE_VARIANT_COUNT,
  drawPineLayers,
  getPineAtlasCanvas,
  resetPineAtlasCache,
} from '../src/render/sky/pine_layers.js';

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
    arc(x, y, r) { ops.push({ op: 'arc', x, y, r, alpha: ctx.globalAlpha, fillStyle: ctx.fillStyle, gco: ctx.globalCompositeOperation }); },
    fill() { ops.push({ op: 'fill', alpha: ctx.globalAlpha, fillStyle: ctx.fillStyle }); },
    stroke() { ops.push({ op: 'stroke', alpha: ctx.globalAlpha, strokeStyle: ctx.strokeStyle }); },
    fillRect(x, y, w, h) { ops.push({ op: 'fillRect', x, y, w, h }); },
    drawImage(...args) { ops.push({ op: 'drawImage', args }); },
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

test('R2-BG-02: starfield Float32Arrays are precomputed, layered, and HUD/moon safe', () => {
  assert.ok(FAR_STARS instanceof Float32Array);
  assert.ok(MID_STARS instanceof Float32Array);
  assert.ok(NEAR_STARS instanceof Float32Array);
  assert.equal(FAR_STARS.length, STAR_LAYER_COUNTS.far * STAR_STRIDE);
  assert.equal(MID_STARS.length, STAR_LAYER_COUNTS.mid * STAR_STRIDE);
  assert.equal(NEAR_STARS.length, STAR_LAYER_COUNTS.near * STAR_STRIDE);
  assert.equal(TOTAL_STARS, 56);

  const viewport = { viewW: 390, worldTopY: 0, mode: 'portrait' };
  const band = computeStarSafeBand(viewport);
  const moonAnchor = computeMoonAnchor(viewport);

  const ctx = createMockCtx();
  drawStarfieldLayer(ctx, { viewport, timeSec: 1.5, moonAnchor, reducedMotion: false });

  const arcs = ctx.ops.filter((o) => o.op === 'arc');
  for (const a of arcs) {
    assert.ok(a.y >= band.topY - 0.01, `star y=${a.y} intruded top HUD band=${band.topY}`);
    assert.equal(
      isInsideExclusionCircle(a.x, a.y, moonAnchor.x, moonAnchor.y, moonAnchor.clearRadius),
      false,
      'star intruded moon exclusion zone'
    );
  }

  // reducedMotion produces identical twinkle alpha across times
  const ctxR1 = createMockCtx();
  const ctxR2 = createMockCtx();
  drawStarfieldLayer(ctxR1, { viewport, timeSec: 0.2, reducedMotion: true });
  drawStarfieldLayer(ctxR2, { viewport, timeSec: 9.7, reducedMotion: true });
  const fills1 = ctxR1.ops.filter((o) => o.op === 'fill').map((o) => o.alpha);
  const fills2 = ctxR2.ops.filter((o) => o.op === 'fill').map((o) => o.alpha);
  assert.deepEqual(fills1, fills2);

  // SILVER_STARFALL boosts only the near 4-point hero stars (last 8 fills)
  const ctxNorm = createMockCtx();
  const ctxStar = createMockCtx();
  drawStarfieldLayer(ctxNorm, { viewport, timeSec: 2.0, isStarfall: false, reducedMotion: true });
  drawStarfieldLayer(ctxStar, { viewport, timeSec: 2.0, isStarfall: true, reducedMotion: true });
  const nFills = ctxNorm.ops.filter((o) => o.op === 'fill').map((o) => o.alpha);
  const sFills = ctxStar.ops.filter((o) => o.op === 'fill').map((o) => o.alpha);
  for (let i = 0; i < STAR_LAYER_COUNTS.far + STAR_LAYER_COUNTS.mid; i++) {
    assert.equal(nFills[i], sFills[i], 'far/mid stars must not brighten during SILVER_STARFALL');
  }
  const nearStart = STAR_LAYER_COUNTS.far + STAR_LAYER_COUNTS.mid;
  for (let i = nearStart; i < nFills.length; i++) {
    assert.ok(sFills[i] > nFills[i], 'near hero stars should brighten during SILVER_STARFALL');
  }
});

test('R2-BG-03: moon_cache bakes single 256x256 destination-out sprite and draws in 1 drawImage', () => {
  resetMoonSpriteCache();
  const factory = createMockCanvasFactory();
  const sprite1 = getMoonSpriteCanvas(factory.fn);
  const sprite2 = getMoonSpriteCanvas(factory.fn);
  assert.equal(sprite1, sprite2, 'moon sprite must be cached');
  assert.equal(factory.created.length, 1);
  assert.equal(sprite1.width, MOON_SPRITE_SIZE);
  assert.equal(sprite1.height, MOON_SPRITE_SIZE);

  // Verify true transparent cutout via destination-out
  const cutoutArc = sprite1.ctx.ops.find((o) => o.op === 'arc' && o.gco === 'destination-out');
  assert.ok(cutoutArc, 'moon sprite must punch transparent crescent with destination-out');
  // Verify multi-stop radial gradients (no banding)
  const radGrads = sprite1.ctx.gradCalls.filter((g) => g.type === 'radial');
  assert.ok(radGrads.length >= 2, 'moon sprite should include outer ice + inner amber halos');

  // Hot path: strictly 1 drawImage per frame
  const ctx = createMockCtx();
  const vpPortrait = { viewW: 390, worldTopY: 0, mode: 'portrait' };
  const pAnchor = drawMoonSprite(ctx, vpPortrait, { createCanvasFn: factory.fn });
  const drawImages = ctx.ops.filter((o) => o.op === 'drawImage');
  assert.equal(drawImages.length, 1);

  // Safe anchor clears top-right HUD buttons in portrait (390x844) and landscape (1280x720)
  assert.ok(pAnchor.x <= 390 - pAnchor.safeRightMargin);
  assert.ok(pAnchor.y >= pAnchor.safeTopY);

  const lAnchor = computeMoonAnchor({ viewW: 1280, worldTopY: 0, mode: 'landscape' });
  assert.ok(lAnchor.x <= 1280 - lAnchor.safeRightMargin);
  assert.ok(lAnchor.y >= lAnchor.safeTopY);
  resetMoonSpriteCache();
});

test('R2-BG-05: mountain_layers precomputes smooth periodic tables and caches gradients', () => {
  assert.ok(FAR_RIDGE_HEIGHTS instanceof Float32Array);
  assert.ok(NEAR_RIDGE_HEIGHTS instanceof Float32Array);
  assert.equal(FAR_RIDGE_HEIGHTS.length, RIDGE_SAMPLES);
  assert.equal(NEAR_RIDGE_HEIGHTS.length, RIDGE_SAMPLES);
  assert.ok(MOUNTAIN_LAYER_CONFIG.far.parallax > 0.05);
  assert.ok(MOUNTAIN_LAYER_CONFIG.near.parallax > MOUNTAIN_LAYER_CONFIG.far.parallax);

  for (let i = 0; i < RIDGE_SAMPLES; i++) {
    assert.ok(FAR_RIDGE_HEIGHTS[i] >= 0 && FAR_RIDGE_HEIGHTS[i] <= 1);
    assert.ok(NEAR_RIDGE_HEIGHTS[i] >= 0 && NEAR_RIDGE_HEIGHTS[i] <= 1);
  }
  assert.ok(
    Math.abs(sampleRidgeHeight(FAR_RIDGE_HEIGHTS, 123) - sampleRidgeHeight(FAR_RIDGE_HEIGHTS, 123 + RIDGE_PERIOD_W)) < 1e-6,
    'ridge sampling must wrap seamlessly'
  );

  const ctx = createMockCtx();
  const vp = { viewW: 1280, groundY: 648 };
  drawMountainLayers(ctx, 100, vp);
  const firstFrameGrads = ctx.gradCalls.length;
  assert.ok(firstFrameGrads > 0);
  assert.equal(ctx.ops.filter((o) => o.op === 'fill').length, 2, 'exactly 2 ridge body fill() calls');
  assert.equal(ctx.ops.filter((o) => o.op === 'stroke').length, 1, 'near ridge snow-crest rim stroke');

  // Second frame reuses WeakMap-cached gradients (0 new allocations)
  drawMountainLayers(ctx, 250, vp);
  assert.equal(ctx.gradCalls.length, firstFrameGrads, 'gradients must be reused across frames');
});

test('R2-BG-06: pine_layers bakes 3-variant atlas and blits strictly via drawImage', () => {
  resetPineAtlasCache();
  const factory = createMockCanvasFactory();
  const atlas1 = getPineAtlasCanvas(factory.fn);
  const atlas2 = getPineAtlasCanvas(factory.fn);
  assert.equal(atlas1, atlas2, 'pine atlas must be cached');
  assert.equal(factory.created.length, 1);
  assert.equal(atlas1.width, PINE_ATLAS_W);
  assert.equal(atlas1.height, PINE_ATLAS_H);
  assert.equal(PINE_ATLAS_W, PINE_CELL_W * PINE_VARIANT_COUNT);
  assert.equal(PINE_ATLAS_H, PINE_CELL_H * 2);

  const ctx = createMockCtx();
  drawPineLayers(ctx, 120, { viewW: 1280 }, { createCanvasFn: factory.fn });
  assert.equal(ctx.ops.filter((o) => o.op === 'beginPath').length, 0, 'zero beginPath in hot path');
  assert.equal(ctx.ops.filter((o) => o.op === 'fill').length, 0, 'zero fill in hot path');

  const blits = ctx.ops.filter((o) => o.op === 'drawImage');
  assert.ok(blits.length > 20, 'should blit far and near pine rows');
  const seenVariants = new Set(blits.map((b) => Math.round(b.args[1] / PINE_CELL_W)));
  assert.equal(seenVariants.size, PINE_VARIANT_COUNT, 'all 3 pine silhouette variants should appear');
  resetPineAtlasCache();
});

test('Hard red line: zero active shadowBlur across all 4 Wave 1 background modules', () => {
  const files = [
    'src/render/sky/starfield_layer.js',
    'src/render/sky/moon_cache.js',
    'src/render/sky/mountain_layers.js',
    'src/render/sky/pine_layers.js',
  ];
  for (const rel of files) {
    const src = fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
    const codeLines = src.split('\n').filter((line) => !/^\s*(\/\/|\*)/.test(line));
    const hasShadowBlur = codeLines.some((line) => line.includes('shadowBlur'));
    assert.equal(hasShadowBlur, false, `${rel} must not contain active shadowBlur`);
  }
});
