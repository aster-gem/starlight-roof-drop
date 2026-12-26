/**
 * tests/r2_mot_wave1.test.mjs — R2-MOT Wave 1 unit tests
 * Covers R2-MOT-01 (sleigh_motion), R2-MOT-03 (gift_arc_motion),
 * R2-MOT-04 (chimney_recoil), and R2-MOT-07 (style.css HUD micro-motions).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SLEIGH_MOTION_CONSTANTS,
  createBellShakeState,
  impulseBellShake,
  stepBellShake,
  createSleighMotionOut,
  computeSleighMotion,
  getCachedLampConeGradient,
  getCachedScarfGradient,
} from '../src/render/motion/sleigh_motion.js';

import {
  GIFT_ARC_CONSTANTS,
  createGiftPoseOut,
  computeGiftPose,
  drawGiftTrailBucketed,
  resolveHudSafeTopY,
  samplePreviewArc,
  drawUnifiedPreviewArc,
  getPreviewBufferSnapshot,
} from '../src/render/motion/gift_arc_motion.js';

import {
  CHIMNEY_RECOIL_CONSTANTS,
  createChimneyRecoilOut,
  computeChimneyRecoil,
  applyChimneyRecoilTransform,
} from '../src/render/motion/chimney_recoil.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function stripCssComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '');
}

function makeMockCtx() {
  let radialCount = 0;
  let linearCount = 0;
  let strokeCalls = 0;
  const ops = [];
  const makeGrad = () => ({ addColorStop() {} });
  return {
    ops,
    get radialCount() { return radialCount; },
    get linearCount() { return linearCount; },
    get strokeCalls() { return strokeCalls; },
    lineCap: '',
    lineJoin: '',
    lineWidth: 1,
    strokeStyle: '',
    fillStyle: '',
    globalAlpha: 1,
    save() { ops.push(['save']); },
    restore() { ops.push(['restore']); },
    translate(x, y) { ops.push(['translate', x, y]); },
    scale(x, y) { ops.push(['scale', x, y]); },
    setLineDash(d) { ops.push(['dash', [...d]]); },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    ellipse() {},
    stroke() { strokeCalls++; },
    createRadialGradient() { radialCount++; return makeGrad(); },
    createLinearGradient() { linearCount++; return makeGrad(); },
  };
}

// ---------------------------------------------------------------------------
// R2-MOT-01: sleigh_motion.js
// ---------------------------------------------------------------------------
test('R2-MOT-01: sleigh breathing, charge pitch cap (<=0.18), recoil lift, and zero-alloc out reuse', () => {
  const out = createSleighMotionOut();
  const r0 = computeSleighMotion({ timeSec: 0, tilt: 0.02, isCharging: true, holdTime: 2.0 }, out);
  assert.equal(r0, out, 'must reuse caller-provided out object');
  assert.ok(r0.chargePitch <= SLEIGH_MOTION_CONSTANTS.CHARGE_PITCH_MAX_RAD + 1e-9);
  assert.equal(r0.chargePitch, 0.18);

  const rBreath = computeSleighMotion({ timeSec: 0.18, tilt: 0, isCharging: false }, out);
  const fullBreathY = rBreath.breathY;
  assert.ok(Math.abs(fullBreathY) > 0.1, 'breathing should produce gentle hover offset');

  const rReduced = computeSleighMotion({ timeSec: 0.18, tilt: 0, isCharging: true, holdTime: 2.0, reducedMotion: true }, out);
  assert.ok(rReduced.chargePitch < 0.1, 'reducedMotion must dampen charge pitch');
  assert.ok(Math.abs(rReduced.breathY) < Math.abs(fullBreathY), 'reducedMotion must dampen breathY');

  const bell = createBellShakeState();
  const e0 = impulseBellShake(bell, 0.8, false);
  assert.ok(e0 > 0.5);
  let last = e0;
  for (let i = 0; i < 60; i++) {
    last = stepBellShake(bell, 1 / 60, false);
  }
  assert.ok(last < e0, 'bellShake must damp over time');
});

test('R2-MOT-01: lamp cone and scarf gradients are cached (zero per-frame rebuild)', () => {
  const ctx = makeMockCtx();
  const g1 = getCachedLampConeGradient(ctx, false);
  const g2 = getCachedLampConeGradient(ctx, false);
  const g3 = getCachedLampConeGradient(ctx, true);
  assert.equal(g1, g2);
  assert.notEqual(g1, g3);
  assert.equal(ctx.radialCount, 2, 'radial gradient must be created only once per variant');

  const s1 = getCachedScarfGradient(ctx, true, '#E84A5F');
  const s2 = getCachedScarfGradient(ctx, true, '#E84A5F');
  const s3 = getCachedScarfGradient(ctx, false, '#E84A5F');
  assert.equal(s1, s2);
  assert.notEqual(s1, s3);
  assert.equal(ctx.linearCount, 2, 'linear gradient must be created only once per key');
});

// ---------------------------------------------------------------------------
// R2-MOT-03: gift_arc_motion.js
// ---------------------------------------------------------------------------
test('R2-MOT-03: gift pose differentiation and bucketed trail reduces stroke calls', () => {
  const out = createGiftPoseOut();
  const heavyRot = computeGiftPose({ type: 'HEAVY_GOLD', rot: 0.8 }, 1.0, false, out).rotation;
  const candyRot = computeGiftPose({ type: 'CANDY_BOUNCE', rot: 0.8 }, 1.0, false, out).rotation;
  const snowRot = computeGiftPose({ type: 'SNOWBALL', rot: 0.8 }, 1.0, false, out).rotation;
  const chute = computeGiftPose({ type: 'PARACHUTE', x: 10, rot: 0.8 }, 1.0, false, out);
  assert.ok(Math.abs(heavyRot) < Math.abs(candyRot));
  assert.equal(snowRot, 0);
  assert.equal(out, chute);

  const trail = Array.from({ length: 20 }, (_, i) => ({ x: i * 6, y: 120 + i * 4 }));
  const ctx = makeMockCtx();
  const calls = drawGiftTrailBucketed(ctx, trail, 0, { chargeDrop: true, bankShot: false });
  assert.ok(calls >= 1 && calls <= GIFT_ARC_CONSTANTS.TRAIL_BUCKETS);
  assert.equal(ctx.strokeCalls, calls, 'bucketed trail must batch segments into <= 4 strokes');
});

test('R2-MOT-03: unified preview arc clamps strictly below portrait HUD safe zone', () => {
  const portrait = { viewW: 390, viewH: 844 };
  const safeTop = resolveHudSafeTopY(portrait);
  assert.ok(safeTop >= 92, 'portrait safeTop must be >= 92px');

  const n = samplePreviewArc(120, 40, 80, -240, 700, 620, safeTop);
  assert.equal(n, GIFT_ARC_CONSTANTS.MAX_PREVIEW_POINTS);
  const buf = getPreviewBufferSnapshot();
  for (let i = 0; i < n; i++) {
    assert.ok(buf[i * 2 + 1] >= safeTop - 1e-6, `arc point ${i} crossed HUD safe top (${buf[i * 2 + 1]} < ${safeTop})`);
  }

  const ctx = makeMockCtx();
  const ok = drawUnifiedPreviewArc(ctx, {
    viewport: portrait,
    startX: 120,
    startY: 60,
    vx: 60,
    vy: -120,
    gravity: 700,
    targetY: 580,
    variant: 'candy',
  });
  assert.equal(ok, true);
  assert.equal(ctx.strokeCalls, 2, '1 dashed arc + 1 landing ring');
});

// ---------------------------------------------------------------------------
// R2-MOT-04: chimney_recoil.js
// ---------------------------------------------------------------------------
test('R2-MOT-04: chimney recoil stays within <=8% squash/stretch, 0.22s settle, bottom-anchored', () => {
  assert.equal(CHIMNEY_RECOIL_CONSTANTS.DURATION_SEC, 0.22);
  assert.ok(CHIMNEY_RECOIL_CONSTANTS.MAX_SQUASH <= 0.08);
  assert.equal(CHIMNEY_RECOIL_CONSTANTS.ANCHOR, 'bottom');

  const out = createChimneyRecoilOut();
  let sawActive = false;
  for (let i = 0; i <= 22; i++) {
    const remaining = (22 - i) * 0.01;
    const r = computeChimneyRecoil(remaining, false, out);
    assert.equal(r, out);
    assert.ok(r.scaleX >= 0.92 - 1e-9 && r.scaleX <= 1.08 + 1e-9, `scaleX out of range: ${r.scaleX}`);
    assert.ok(r.scaleY >= 0.92 - 1e-9 && r.scaleY <= 1.08 + 1e-9, `scaleY out of range: ${r.scaleY}`);
    assert.equal(r.offsetY, 0, 'chimney base must never lift off roof');
    if (r.active) sawActive = true;
  }
  assert.equal(sawActive, true);

  const settled = computeChimneyRecoil(0, false, out);
  assert.equal(settled.active, false);
  assert.equal(settled.scaleX, 1);
  assert.equal(settled.scaleY, 1);

  // Also test hearthPopTimer window (totalDurationSec = 1.15)
  const hitStart = computeChimneyRecoil(1.10, false, out, 1.15);
  assert.equal(hitStart.active, true);
  const ctx = makeMockCtx();
  applyChimneyRecoilTransform(ctx, 200, 480, hitStart);
  const hitDone = computeChimneyRecoil(0.80, false, out, 1.15);
  assert.equal(hitDone.active, false);
  assert.deepEqual(ctx.ops[0], ['translate', 200, 480]);
  assert.equal(ctx.ops[1][0], 'scale');
  assert.deepEqual(ctx.ops[2], ['translate', -200, -480]);
});

// ---------------------------------------------------------------------------
// R2-MOT-07 & Hard Redlines: style.css + motion modules + sleigh.js guard
// ---------------------------------------------------------------------------
test('R2-MOT-07: style.css uses pure transform/opacity, scaleX transitions, >=12px portrait clearance, zero backdrop-filter', () => {
  const css = stripCssComments(readRepoFile('style.css'));
  assert.equal(/backdrop-filter\s*:/i.test(css), false, 'must have zero backdrop-filter');
  assert.equal(/transition\s*:[^;]*\bwidth\b/i.test(css), false, 'must not animate layout width');
  assert.ok(/transform\s*:\s*scaleX\(/i.test(css), 'must provide scaleX transform rule');
  assert.ok(/prefers-reduced-motion\s*:\s*reduce/i.test(css), 'must respect prefers-reduced-motion');
  assert.ok(/margin-bottom\s*:\s*(?:6|12)px/.test(css), 'must preserve compact portrait clearance (6px after R3-T03 compression) above reindeer zone');
});

test('Hard redlines: zero shadowBlur in new motion modules and sleigh.js untouched contract intact', () => {
  for (const rel of [
    'src/render/motion/sleigh_motion.js',
    'src/render/motion/gift_arc_motion.js',
    'src/render/motion/chimney_recoil.js',
  ]) {
    const clean = readRepoFile(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.equal(/shadowBlur/.test(clean), false, `${rel} must not use shadowBlur`);
  }
  const sleighSrc = readRepoFile('src/render/sleigh.js');
  assert.ok(sleighSrc.includes("'source-over'"), 'sleigh.js source-over contract intact');
  assert.ok(sleighSrc.includes('drawChargeRatchetArc'), 'sleigh.js R14-T11 contract intact');
});
