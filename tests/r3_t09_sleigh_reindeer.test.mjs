import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { createInitialState, resetRunState } from '../src/core.js';
import { drawAsterSleigh, drawGhostSleigh } from '../src/render/sleigh.js';

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

function makeMockCtx() {
  const ops = [];
  const state = {
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowBlur: 0,
  };
  const noop = (name) => (...args) => { ops.push([name, ...args]); };
  const fakeGrad = { addColorStop() {} };
  return {
    ops,
    state,
    get globalCompositeOperation() { return state.globalCompositeOperation; },
    set globalCompositeOperation(v) {
      ops.push(['composite', v]);
      state.globalCompositeOperation = v;
    },
    get shadowBlur() { return state.shadowBlur; },
    set shadowBlur(v) {
      ops.push(['shadowBlur', v]);
      state.shadowBlur = v;
    },
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(v) { state.globalAlpha = v; },
    get fillStyle() { return state.fillStyle; },
    set fillStyle(v) { state.fillStyle = v; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(v) { state.strokeStyle = v; },
    set lineWidth(v) { state.lineWidth = v; },
    set lineCap(v) { state.lineCap = v; },
    set lineJoin(v) { state.lineJoin = v; },
    set font(v) { state.font = v; },
    set textAlign(v) { state.textAlign = v; },
    set textBaseline(v) { state.textBaseline = v; },
    save: noop('save'),
    restore: noop('restore'),
    translate: noop('translate'),
    rotate: noop('rotate'),
    scale: noop('scale'),
    beginPath: noop('beginPath'),
    closePath: noop('closePath'),
    moveTo: noop('moveTo'),
    lineTo: noop('lineTo'),
    quadraticCurveTo: noop('quadraticCurveTo'),
    bezierCurveTo: noop('bezierCurveTo'),
    arc: noop('arc'),
    ellipse: noop('ellipse'),
    roundRect: noop('roundRect'),
    fillRect: noop('fillRect'),
    strokeRect: noop('strokeRect'),
    fill: noop('fill'),
    stroke: noop('stroke'),
    fillText: noop('fillText'),
    drawImage: noop('drawImage'),
    clip: noop('clip'),
    setLineDash: noop('setLineDash'),
    measureText: (txt) => ({ width: String(txt).length * 7 }),
    createLinearGradient: () => { ops.push(['createLinearGradient']); return fakeGrad; },
    createRadialGradient: () => { ops.push(['createRadialGradient']); return fakeGrad; },
  };
}

test('R3-T09: sleigh.js obeys zero shadowBlur, zero soft-light, zero lighter, and preserves KITTY anchors', () => {
  const code = stripComments(fs.readFileSync(path.resolve('src/render/sleigh.js'), 'utf8'));
  assert.equal(/shadowBlur/.test(code), false, 'shadowBlur forbidden in sleigh.js');
  assert.equal(/'soft-light'/.test(code), false, 'soft-light forbidden in sleigh.js');
  assert.equal(/'lighter'/.test(code), false, 'lighter forbidden in sleigh.js');
  assert.ok(code.includes('x: -25, y: -28, w: 40, h: 40'), 'KITTY_BUST_RECT preserved');
  assert.ok(code.includes('alpha: 0.12'), 'KITTY_WARM_RIM alpha preserved <= 0.14');
});

test('R3-T09: Fever reindeer uses cached WeakMap gradient, champagne gold contour, source-over glow orbs, and exact anchor', () => {
  const code = stripComments(fs.readFileSync(path.resolve('src/render/sleigh.js'), 'utf8'));
  assert.ok(code.includes('_reindeerGradCache = new WeakMap()'), 'gradient must be cached via WeakMap');
  assert.ok(code.includes('#4A3568') && code.includes('#2E3F6E'), 'plum-indigo -> twilight-blue stops present');
  assert.ok(code.includes('#EBD29B'), 'champagne-gold contour present');
  assert.ok(code.includes('const rx = sx + 96;') && code.includes('const ry = sy - 8 + bobY;'), 'reindeer anchor exact');
  assert.ok(code.includes('drawReindeerGlowOrb'), 'glow sprite helper used');
});

test('R3-T09 (migrated R4-T05): drawGhostSleigh uses smooth Bezier hull, reuses single kitty slot at low cool alpha, zero forbidden blends', () => {
  const src = fs.readFileSync(path.resolve('src/render/sleigh.js'), 'utf8');
  const start = src.indexOf('export function drawGhostSleigh');
  const end = src.indexOf('export function drawCameraGuideStub', start);
  const body = src.slice(start, end);
  assert.ok(body.includes('bezierCurveTo'), 'ghost hull uses smooth Bezier curves');
  assert.ok(body.includes('quadraticCurveTo'), 'ghost hull uses quadratic curves');
  assert.equal(/getKittyBustCache\(\)\.draw/.test(body), true, 'ghost reuses single shared bust cache');
  assert.equal(/createKittyBustCache/.test(body), false, 'zero new cache slot allocated');
  assert.match(body, /ghostAlphaBase\s*\*\s*0\.44/, 'forced low translucent alpha <= 0.44');
  assert.equal(/globalCompositeOperation\s*=\s*'(?:lighter|screen|soft-light)'/.test(body), false, 'forbidden blend modes absent');
  assert.match(body, /if\s*\(!bustDrawn\)/, 'preserves !bustDrawn fallback');
});

test('R3-T09: runtime smoke for drawAsterSleigh (Fever) and drawGhostSleigh with zero bad composites or per-frame gradient churn', () => {
  const s = createInitialState(20261226, 'desktop', 1280);
  resetRunState(s, 20261226);
  s.mode = 'PLAYING';
  s.feverActive = true;
  const ctx = makeMockCtx();
  const fx = { getForgeBloom: () => 0, isReducedMotion: () => false };

  // First frame with Fever creates reindeer gradient once (cached in WeakMap)
  drawAsterSleigh(ctx, s, 1, fx);
  const gradsFever1 = ctx.ops.filter((o) => o[0] === 'createLinearGradient').length;
  // Second frame with Fever reuses cached reindeer gradient (same count as non-Fever frame)
  drawAsterSleigh(ctx, s, 1, fx);
  const gradsFever2 = ctx.ops.filter((o) => o[0] === 'createLinearGradient').length;
  s.feverActive = false;
  drawAsterSleigh(ctx, s, 1, fx);
  const gradsNormal = ctx.ops.filter((o) => o[0] === 'createLinearGradient').length;
  assert.equal(gradsFever2 - gradsFever1, gradsNormal - gradsFever2, 'Fever reindeer adds zero per-frame createLinearGradient calls after warmup');

  drawGhostSleigh(ctx, { screenX: 900, y: 120, alpha: 0.9, vx: 40, score: 1200, fever: false }, 1.2, true, 1280);
  const badComposites = ctx.ops.filter((o) => o[0] === 'composite' && (o[1] === 'soft-light' || o[1] === 'lighter'));
  assert.equal(badComposites.length, 0);
  const shadowSets = ctx.ops.filter((o) => o[0] === 'shadowBlur' && o[1] > 0);
  assert.equal(shadowSets.length, 0);
});
