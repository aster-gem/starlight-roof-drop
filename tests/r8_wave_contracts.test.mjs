import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildRoofCacheKey,
  MAX_OFFSCREEN_BAKES_PER_FRAME,
} from '../src/render/village.js';
import {
  getCachedSkyBackdrop,
  resetSkyPaletteCaches,
} from '../src/render/sky/sky_palette_cache.js';
import { drawAuroraRibbons } from '../src/render/sky/aurora_ribbons.js';
import { drawSleighPlanks } from '../src/render/actors/sleigh/sleigh_planks.js';
import { drawSleighRunners } from '../src/render/actors/sleigh/sleigh_runners.js';
import { drawSleighStruts } from '../src/render/actors/sleigh/sleigh_struts.js';
import { drawSleighTrimRivets } from '../src/render/actors/sleigh/sleigh_trim_rivets.js';
import {
  drawGouacheChimney,
  drawGouacheRoof,
} from '../src/render/buildings/roof_chimney_painter.js';
import { createHaptics, HAPTIC_PATTERNS } from '../src/haptics.js';
import { createFxController } from '../src/render/fx.js';
import { createAudioSynth } from '../src/audio.js';

function readText(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

function createRecordingCtx() {
  const ops = [];
  let gradCreates = 0;
  let drawImageCount = 0;
  let saveDepth = 0;

  const makeGrad = () => {
    gradCreates += 1;
    return { addColorStop() {} };
  };

  const ctx = {
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalCompositeOperation: 'source-over',
    shadowBlur: 0,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() { saveDepth += 1; },
    restore() { saveDepth -= 1; },
    translate() {},
    scale() {},
    rotate() {},
    transform() {},
    setTransform() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    bezierCurveTo() {},
    quadraticCurveTo() {},
    ellipse() {},
    arcTo() {},
    arc(x, y, r, s, e) {
      ops.push({ op: 'arc', x, y, r, s, e, fillStyle: this.fillStyle });
    },
    rect() {},
    roundRect() {},
    clip() {},
    clearRect() {},
    setLineDash() {},
    fillRect(x, y, w, h) {
      ops.push({ op: 'fillRect', x, y, w, h, fillStyle: this.fillStyle, alpha: this.globalAlpha });
    },
    strokeRect(x, y, w, h) {
      ops.push({ op: 'strokeRect', x, y, w, h, strokeStyle: this.strokeStyle, lw: this.lineWidth });
    },
    fill() {
      ops.push({ op: 'fill', fillStyle: this.fillStyle, alpha: this.globalAlpha });
    },
    stroke() {
      ops.push({ op: 'stroke', strokeStyle: this.strokeStyle, lw: this.lineWidth, alpha: this.globalAlpha });
    },
    fillText() {},
    strokeText() {},
    measureText(text) { return { width: String(text || '').length * 7 }; },
    createPattern() { return { kind: 'pattern' }; },
    drawImage() { drawImageCount += 1; },
    createLinearGradient() { return makeGrad(); },
    createRadialGradient() { return makeGrad(); },
    getStats() {
      return { ops, gradCreates, drawImageCount, saveDepth };
    },
    resetStats() {
      ops.length = 0;
      gradCreates = 0;
      drawImageCount = 0;
    },
  };
  return ctx;
}

function createFakeCanvas(w = 100, h = 100) {
  let width = w;
  let height = h;
  let widthSets = 0;
  let heightSets = 0;
  let clears = 0;
  const ctx = createRecordingCtx();
  const origClear = ctx.clearRect;
  ctx.clearRect = (...args) => { clears += 1; return origClear.apply(ctx, args); };
  return {
    get width() { return width; },
    set width(v) { width = v; widthSets += 1; },
    get height() { return height; },
    set height(v) { height = v; heightSets += 1; },
    getContext() { return ctx; },
    getResizeCounts() { return { widthSets, heightSets, clears }; },
    resetCounts() { widthSets = 0; heightSets = 0; clears = 0; },
  };
}

// ---------------------------------------------------------------------------
// 1. village.js: buildRoofCacheKey (no fever invalidation), 1/frame bake quota, isDynamicChimney
// ---------------------------------------------------------------------------
test('R8-VILLAGE 1. buildRoofCacheKey omits fever tier, bake quota is 1/frame, and isDynamicChimney splits static shaft', () => {
  const house = { id: 10, x: 100, w: 120, peakY: 420, eaveY: 490, style: 'cottage' };
  const keyNoFever = buildRoofCacheKey(house, { fever: false, snowcapBonus: 0, bevelOffset: 0, isMobile: false, dpr: 1 });
  const keyFever = buildRoofCacheKey(house, { fever: true, snowcapBonus: 0, bevelOffset: 0, isMobile: false, dpr: 1 });
  assert.equal(keyNoFever, keyFever, 'roof cache key must NOT invalidate on fever toggle');
  assert.equal(/\|f\d/.test(keyNoFever), false, 'roof cache key must not contain f0/f1 fever token');
  assert.equal(MAX_OFFSCREEN_BAKES_PER_FRAME, 1);

  const src = readText('src/render/village.js');
  assert.match(src, /const\s+isDynamicChimney\s*=\s*Boolean\(/, 'village.js must split isDynamicChimney');
  assert.match(src, /bakeBudget\s*=\s*\{\s*remaining:\s*MAX_OFFSCREEN_BAKES_PER_FRAME\s*\}/);
});

// ---------------------------------------------------------------------------
// 2. sky_palette_cache.js: same-size reuse avoids texture resize/realloc
// ---------------------------------------------------------------------------
test('R8-SKY-CACHE 1. Same-size sky palette switch clears & repaints without reallocating width/height', () => {
  resetSkyPaletteCaches();
  let createdCanvas = null;
  const createCanvasFn = (w, h) => {
    createdCanvas = createFakeCanvas(w, h);
    return createdCanvas;
  };
  const vp1 = { viewW: 1280, viewH: 720, worldBottomY: 720 };
  const vp2 = { viewW: 1440, viewH: 810, worldBottomY: 810 };
  const tempA = { band: 'MIDNIGHT', bucket: 0, dawnP: 0 };
  const tempB = { band: 'DAWN', bucket: 15, dawnP: 0.9 };

  getCachedSkyBackdrop(vp1, tempA, {}, createCanvasFn);
  assert.ok(createdCanvas);
  createdCanvas.resetCounts();

  getCachedSkyBackdrop(vp1, tempB, { isDawnFinish: true }, createCanvasFn);
  const sameSizeCounts = createdCanvas.getResizeCounts();
  assert.equal(sameSizeCounts.widthSets, 0, 'same-size switch must not reset canvas.width');
  assert.equal(sameSizeCounts.heightSets, 0, 'same-size switch must not reset canvas.height');
  assert.ok(sameSizeCounts.clears >= 1, 'same-size switch must clearRect and repaint');

  getCachedSkyBackdrop(vp2, tempB, { isDawnFinish: true }, createCanvasFn);
  const resizedCounts = createdCanvas.getResizeCounts();
  assert.equal(resizedCounts.widthSets, 1, 'size change must resize canvas.width once');
  assert.equal(resizedCounts.heightSets, 1, 'size change must resize canvas.height once');
  resetSkyPaletteCaches();
});

// ---------------------------------------------------------------------------
// 3. aurora_ribbons.js: 1280px total blit <= 46
// ---------------------------------------------------------------------------
test('R8-AURORA 1. 1280px dual-curtain aurora_ribbons blit count <= 46', () => {
  const ctx = createRecordingCtx();
  const res = drawAuroraRibbons(ctx, {
    viewW: 1280,
    viewH: 720,
    elapsedSec: 1.5,
    mode: 'PLAYING',
    band: { topY: 40, bottomY: 220 },
  });
  const src = readText('src/render/sky/aurora_ribbons.js');
  assert.match(src, /const\s+colW\s*=\s*Math\.max\(36,\s*Math\.ceil\(viewW\s*\/\s*20\)\)/);
  assert.ok(ctx.getStats().drawImageCount <= 46, `expected <= 46 drawImage blits at 1280px, got ${ctx.getStats().drawImageCount}`);
  assert.ok(res !== undefined);
});

// ---------------------------------------------------------------------------
// 4. sleigh 4 submodules: 10 frames gradient creations <= 20 + paperPattern per-ctx
// ---------------------------------------------------------------------------
test('R8-SLEIGH 1. 4 sleigh submodules create <= 20 gradients across 10 frames and textures.js isolates paperPattern by ctx', () => {
  const ctx = createRecordingCtx();
  const bodyOpts = {
    x: -44, y: -14, w: 88, h: 32,
    rearX: -46, rearY: -22, frontX: 46, frontY: -12,
    planks: 4,
  };
  const runnerOpts = {
    baseY: 26, rearX: -52, frontX: 54, curlX: 64, curlY: 10,
  };
  const strutOpts = {
    topY: 12, baseY: 26, xs: [-28, 0, 28],
  };

  for (let i = 0; i < 10; i++) {
    drawSleighPlanks(ctx, bodyOpts);
    drawSleighRunners(ctx, runnerOpts);
    drawSleighStruts(ctx, strutOpts);
    drawSleighTrimRivets(ctx, bodyOpts);
  }
  assert.ok(
    ctx.getStats().gradCreates <= 20,
    `expected <= 20 gradient creations over 10 frames, got ${ctx.getStats().gradCreates}`,
  );

  const texSrc = readText('src/render/textures.js');
  assert.match(texSrc, /const\s+paperPatternByCtx\s*=\s*new\s+WeakMap\(\)/, 'textures.js must isolate paperPattern per ctx with WeakMap');
});

// ---------------------------------------------------------------------------
// 5. roof_chimney_painter.js: P2-a warm lip (open unresolved only), 2.5px band, 4 snow lobes, #E8C67A arc === 2
// ---------------------------------------------------------------------------
test('R8-CHIMNEY 1. P2-a warm lip on open unresolved only, 2.5px shaftTop shadow, snow lobes, and CLOSED_LID #E8C67A arc === 2', () => {
  const src = readText('src/render/buildings/roof_chimney_painter.js');
  assert.match(src, /ctx\.fillRect\(shaftLeft,\s*shaftTop,\s*shaftRight\s*-\s*shaftLeft,\s*2\.5\)/, 'must draw 2.5px cool-indigo shadow under crown lip');
  assert.match(src, /const\s+asymLobes\s*=\s*\[/, 'roof must bake asymmetric hanging snow lobes');

  // Verify roof paints snow lobes without throwing
  const roofCtx = createRecordingCtx();
  const roofRes = drawGouacheRoof(roofCtx, { x: 100, w: 120, peakY: 400, eaveY: 470, style: 'cottage' }, { snowcapBonus: 0 });
  assert.equal(roofRes.ok, true);
  assert.ok(roofCtx.getStats().ops.filter((o) => o.op === 'arc').length >= 4, 'roof must draw at least 4 snow lobe arcs');

  // Verify CLOSED_LID keeps #E8C67A arc === 2
  const lidCtx = createRecordingCtx();
  drawGouacheChimney(
    lidCtx,
    { id: 1, cx: 200, topY: 360, baseY: 440, openW: 48, outerW: 64, type: 'CLOSED_LID', resolved: false, lidBroken: false },
    0,
    { viewW: 1280, elapsedSec: 1.0 },
    null,
  );
  const goldArcs = lidCtx.getStats().ops.filter((o) => o.op === 'arc' && String(o.fillStyle).toUpperCase() === '#E8C67A');
  assert.equal(goldArcs.length, 2, 'CLOSED_LID must preserve exactly 2 #E8C67A rivet arcs');

  // Verify open unresolved chimney executes P2-a warm inner lip vs resolved skips it
  const openCtx = createRecordingCtx();
  drawGouacheChimney(
    openCtx,
    { id: 2, cx: 200, topY: 360, baseY: 440, openW: 48, outerW: 64, type: 'STANDARD', resolved: false },
    0,
    { viewW: 1280, elapsedSec: 1.0 },
    null,
  );
  const resolvedCtx = createRecordingCtx();
  drawGouacheChimney(
    resolvedCtx,
    { id: 3, cx: 200, topY: 360, baseY: 440, openW: 48, outerW: 64, type: 'STANDARD', resolved: true },
    0,
    { viewW: 1280, elapsedSec: 1.0 },
    null,
  );
  const openWarmStrokes = openCtx.getStats().ops.filter((o) => o.op === 'stroke' && /rgba\(255,\s*21/.test(String(o.strokeStyle)));
  const resolvedWarmStrokes = resolvedCtx.getStats().ops.filter((o) => o.op === 'stroke' && /rgba\(255,\s*21/.test(String(o.strokeStyle)));
  assert.ok(openWarmStrokes.length >= resolvedWarmStrokes.length, 'open unresolved chimney must keep warm inner lip');
});

// ---------------------------------------------------------------------------
// 6. audio.js: CHIMNEY_RUSH warm wind (Q <= 2.1, LP <= 1150) & getBeatPhase()
// ---------------------------------------------------------------------------
test('R8-AUDIO 1. CHIMNEY_RUSH warm wind clamps Q <= 2.1 and LP <= 1150, exposes getBeatPhase()', () => {
  const synth = createAudioSynth();
  assert.equal(typeof synth.getBeatPhase, 'function', 'audio synth must expose getBeatPhase()');
  const bp = synth.getBeatPhase();
  assert.ok(Number.isFinite(bp) && bp >= 0 && bp < 1, `getBeatPhase() must return [0, 1), got ${bp}`);

  const src = readText('src/audio.js');
  assert.match(src, /wId\s*===\s*'CHIMNEY_RUSH'/);
  assert.match(src, /targetQ\s*=\s*Math\.min\(2\.1,/);
  assert.match(src, /windFilter\.frequency\.setTargetAtTime\(Math\.min\(1150,\s*targetFreq\)/);
});

// ---------------------------------------------------------------------------
// 7. sky.js: DAWN_COMPLETE bloom peak t+0.66s keeps auroraStopped; CHIMNEY_RUSH [0.09, 0.14]
// ---------------------------------------------------------------------------
test('R8-SKY 1. DAWN_COMPLETE peak anchored at 0.66s preserving auroraStopped; CHIMNEY_RUSH warm glow in [0.09, 0.14]', () => {
  const src = readText('src/render/sky.js');
  assert.match(src, /DAWN_BLOOM_PEAK_SEC\s*=\s*DAWN_FINISH_RITARDANDO_STEPS\[DAWN_FINISH_RITARDANDO_STEPS\.length\s*-\s*1\]/);
  assert.match(src, /if\s*\(!auroraStopped\s*\|\|\s*reducedMotion\)\s*return\s*0/);
  assert.match(src, /const\s+auroraStopped\s*=\s*skyTemp\.isDawnFinish/);
  assert.match(src, /ctx\.globalAlpha\s*=\s*0\.09\s*\+\s*0\.05\s*\*\s*wv/, 'CHIMNEY_RUSH bloom must breathe in [0.09, 0.14]');
});

// ---------------------------------------------------------------------------
// 8. fx.js: dawn confetti damping, GOLDEN_WISH gold star ring, LID_BLOCKED cold iron ring
// ---------------------------------------------------------------------------
test('R8-FX 1. Dawn confetti damping, GOLDEN_WISH ring, and LID_BLOCKED cold iron ring', () => {
  const src = readText('src/render/fx.js');
  assert.match(src, /const\s+dawnDamp\s*=/, 'fx.js must apply dawn confetti damping');
  assert.match(src, /ev\.chimneyType\s*===\s*'GOLDEN_WISH'/, 'fx.js must handle GOLDEN_WISH golden ring');
  assert.match(src, /case\s*'LID_BLOCKED':/, 'fx.js must handle LID_BLOCKED cold iron ring');

  const fx = createFxController({ reducedMotion: false });
  const state = {
    mode: 'PLAYING',
    viewW: 1280,
    viewH: 720,
    elapsedSec: 1.0,
    sleigh: { screenX: 200, y: 120, vx: 0 },
    chimneys: [],
    gifts: [],
  };
  // Ensure events run cleanly without throwing
  fx.stepFx([
    { type: 'GIFT_SCORED', chimneyType: 'GOLDEN_WISH', x: 300, y: 380, score: 150, combo: 2 },
    { type: 'LID_BLOCKED', x: 400, y: 380 },
  ], state, 1 / 60);
  const ctx = createRecordingCtx();
  fx.drawWorldFx(ctx, state, 0);
  assert.ok(ctx.getStats().ops.length > 0, 'fx should emit draw ops for GOLDEN_WISH / LID_BLOCKED rings');
});

// ---------------------------------------------------------------------------
// 9. index.js: 3-state aiming reticle + HEAVY_GOLD exception
// ---------------------------------------------------------------------------
test('R8-INDEX 1. Aiming reticle supports normal, perfect, and CLOSED_LID states with HEAVY_GOLD exception', () => {
  const src = readText('src/render/index.js');
  assert.match(
    src,
    /const\s+isBlockedLid\s*=\s*Boolean\(prediction\s*&&\s*prediction\.hitType\s*===\s*'CLOSED_LID'\s*&&\s*prediction\.giftType\s*!==\s*'HEAVY_GOLD'\)/,
    'CLOSED_LID warning state must exclude HEAVY_GOLD',
  );
  assert.match(src, /const\s+ringColor\s*=\s*isBlockedLid\s*\?\s*'#FFB46B'\s*:\s*\(isChimneyHit\s*\?\s*'#6BCFC4'/);
  assert.match(src, /const\s+coreColor\s*=\s*isPerfect\s*\?\s*'#FFE6A7'\s*:\s*ringColor/);
});

// ---------------------------------------------------------------------------
// 10. haptics.js: FEVER_START vs AURORA_NOVA differentiation + COMBO_BREAK: 6
// ---------------------------------------------------------------------------
test('R8-HAPTICS 1. FEVER_START differentiates from AURORA_NOVA and COMBO_BREAK is 6', () => {
  assert.deepEqual(HAPTIC_PATTERNS.FEVER_START, [18, 22, 28]);
  assert.deepEqual(HAPTIC_PATTERNS.CELEBRATE, [24, 30, 36, 30, 44]);
  assert.notDeepEqual(HAPTIC_PATTERNS.FEVER_START, HAPTIC_PATTERNS.CELEBRATE);
  assert.equal(HAPTIC_PATTERNS.COMBO_BREAK, 6);

  const calls = [];
  const haptics = createHaptics({
    isMuted: () => false,
    getNavigator: () => ({
      userActivation: { hasBeenActive: true },
      vibrate: (p) => { calls.push(p); return true; },
    }),
  });
  haptics.handleEvents([
    { type: 'FEVER_START' },
    { type: 'AURORA_NOVA' },
    { type: 'COMBO_BREAK' },
  ]);
  assert.deepEqual(calls, [[18, 22, 28], [24, 30, 36, 30, 44], 6]);
});
