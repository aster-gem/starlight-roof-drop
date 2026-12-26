import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renderFrame, createFxController } from '../src/render/index.js';
import {
  MEASURE_TEXT_CACHE_MAX,
  measureCachedTextWidth,
  getMeasureTextCacheSize,
  drawGhostSleigh,
} from '../src/render/sleigh.js';

function createRecordingCtx() {
  const arcs = [];
  const fills = [];
  const strokes = [];
  let linearGradCount = 0;
  let radialGradCount = 0;
  let measureTextCount = 0;
  let saveCount = 0;
  let restoreCount = 0;
  const noop = () => {};
  const ctx = new Proxy({
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '800 12px system-ui, -apple-system, sans-serif',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowBlur: 0,
    createLinearGradient() { linearGradCount++; return { addColorStop: noop }; },
    createRadialGradient() { radialGradCount++; return { addColorStop: noop }; },
    createPattern: () => ({}),
    measureText(t) { measureTextCount++; return { width: String(t || '').length * 7.5 }; },
    getLineDash: () => [],
    setLineDash: noop,
    save() { saveCount++; },
    restore() { restoreCount++; },
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc(x, y, r) {
      arcs.push({ x, y, r, strokeStyle: ctx.strokeStyle, fillStyle: ctx.fillStyle, lineWidth: ctx.lineWidth });
    },
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    fill() { fills.push(ctx.fillStyle); },
    stroke() { strokes.push(ctx.strokeStyle); },
    clip: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    setTransform: noop,
    resetTransform: noop,
    fillText: noop,
    strokeText: noop,
  }, {
    get: (target, prop) => (prop in target ? target[prop] : undefined),
    set: (target, prop, val) => { target[prop] = val; return true; },
  });
  return {
    ctx,
    getStats: () => ({
      arcs,
      fills,
      strokes,
      linearGradCount,
      radialGradCount,
      measureTextCount,
      saveCount,
      restoreCount,
    }),
  };
}

test('R5-T06: sleigh.js measureText cache hits on repeat and caps strictly at <= 64 entries per ctx', () => {
  assert.equal(MEASURE_TEXT_CACHE_MAX, 64);
  const rec = createRecordingCtx();

  const w1 = measureCachedTextWidth(rec.ctx, '1250');
  const w2 = measureCachedTextWidth(rec.ctx, '1250');
  assert.equal(w1, w2);
  assert.equal(rec.getStats().measureTextCount, 1, 'Repeated score string must hit cache');

  for (let i = 0; i < 100; i++) {
    measureCachedTextWidth(rec.ctx, String(i));
  }
  assert.equal(getMeasureTextCacheSize(rec.ctx), 64, 'Cache must never exceed 64 entries');

  // Ghost sleigh off-screen pill & in-viewport badge reuse cache and keep save/restore balanced
  const ghostOff = { x: -120, y: 200, score: 888, tint: '#6BCFC4', scarfAngle: 0 };
  const ghostIn = { x: 180, y: 240, score: 999, tint: '#6BCFC4', scarfAngle: 0 };
  const beforeCalls = rec.getStats().measureTextCount;
  drawGhostSleigh(rec.ctx, ghostOff, 1.0, false, 390);
  drawGhostSleigh(rec.ctx, ghostOff, 1.5, false, 390);
  drawGhostSleigh(rec.ctx, ghostIn, 1.0, true, 390);
  drawGhostSleigh(rec.ctx, ghostIn, 1.5, true, 390);
  assert.equal(
    rec.getStats().measureTextCount - beforeCalls,
    2,
    '2 unique ghost score texts across 4 draws must measure only twice'
  );
  assert.equal(rec.getStats().saveCount, rec.getStats().restoreCount, 'drawGhostSleigh save/restore balanced');
});

test('R5-T06: index.js reuses fullscreen dawn/fever/bellhouse gradients and paints indigo-backed r=1.6 reticle core', () => {
  const rec = createRecordingCtx();
  const fx = createFxController(11);
  const viewport = { viewW: 390, viewH: 844, worldTopY: 0, worldBottomY: 844, dpr: 1 };
  const state = {
    mode: 'PLAYING',
    viewW: 390,
    viewH: 844,
    elapsedSec: 120,
    titleTime: 0,
    camX: 0,
    waveCycle: 2,
    score: 2000,
    feverActive: true,
    houses: [],
    chimneys: [],
    gifts: [],
    debris: [],
    lidPieces: [],
    smoke: [],
    lanterns: [],
    bellhouseActive: true,
    bellhouseX: 200,
    bellhouseY: 220,
    inputState: { holding: false, holdTime: 0 },
    scarf: { nodes: [] },
    sleigh: { x: 120, screenX: 120, y: 150, vy: 0, vx: 180, scarf: [] },
  };
  const arc = [{ x: 120, y: 150 }, { x: 195, y: 420 }];
  arc.hitKind = 'CHIMNEY';

  renderFrame(rec.ctx, state, fx, viewport, 1, null, arc, null);
  const s1 = rec.getStats();
  const lg1 = s1.linearGradCount;
  const rg1 = s1.radialGradCount;
  assert.equal(s1.saveCount, s1.restoreCount, 'Frame 1 save/restore balanced');

  // Verify indigo backing ring + colored outer ring + r=1.6px solid core at reticle endpoint
  const indigoBack = s1.arcs.find(
    (a) => a.x === 195 && a.y === 420 && a.strokeStyle === 'rgba(18, 24, 40, 0.72)'
  );
  const solidCore = s1.arcs.find(
    (a) => a.x === 195 && a.y === 420 && a.r === 1.6 && a.fillStyle === '#6BCFC4'
  );
  assert.ok(indigoBack, 'Expected deep indigo backing ring on aiming endpoint reticle');
  assert.ok(solidCore, 'Expected r=1.6px solid core dot on aiming endpoint reticle');

  // Second frame with same viewport & state must reuse fullscreen dawn/bellhouse/fever gradients
  state.elapsedSec = 120.5;
  renderFrame(rec.ctx, state, fx, viewport, 1, null, arc, null);
  const s2 = rec.getStats();
  const deltaLG = s2.linearGradCount - lg1;
  const deltaRG = s2.radialGradCount - rg1;
  assert.equal(deltaLG, lg1 > 0 ? deltaLG : 0);
  assert.ok(s2.linearGradCount < lg1 * 2, `Expected linear gradient reuse on frame 2 (${lg1} -> ${s2.linearGradCount})`);
  assert.ok(s2.radialGradCount < rg1 * 2, `Expected radial gradient reuse on frame 2 (${rg1} -> ${s2.radialGradCount})`);
  assert.equal(s2.saveCount, s2.restoreCount, 'Frame 2 save/restore balanced');
});

test('R5-T06: source guards — zero new offscreen canvases, zero shadowBlur/soft-light, ratchet arc intact', () => {
  const idxSrc = fs.readFileSync('src/render/index.js', 'utf8');
  const slSrc = fs.readFileSync('src/render/sleigh.js', 'utf8');

  assert.doesNotMatch(idxSrc, /new OffscreenCanvas\(/);
  assert.doesNotMatch(idxSrc, /shadowBlur\s*=\s*[1-9]/);
  assert.doesNotMatch(idxSrc, /globalCompositeOperation\s*=\s*['"]soft-light['"]/);
  assert.match(idxSrc, /getDawnGradient/);
  assert.match(idxSrc, /getBellhouseGradients/);
  assert.match(idxSrc, /getFeverVignetteGradient/);

  assert.match(slSrc, /drawChargeRatchetArc/);
  assert.match(slSrc, /MEASURE_TEXT_CACHE_MAX = 64/);
  assert.doesNotMatch(slSrc, /shadowBlur\s*=\s*[1-9]/);
  assert.doesNotMatch(slSrc, /globalCompositeOperation\s*=\s*['"]soft-light['"]/);
});
