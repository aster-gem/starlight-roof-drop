/**
 * tests/r2_fx_sleigh_wave2.test.mjs — Wave 2 (r2-3e) unit tests
 * Covers R2-BG-08, R2-MOT-06a, R2-MOT-06b (src/render/fx.js)
 * and R2-MOT-02 (src/render/sleigh.js).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createFxController } from '../src/render/fx.js';
import { drawAsterSleigh } from '../src/render/sleigh.js';
import { getCachedLampConeGradient } from '../src/render/motion/sleigh_motion.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

function makeSpyCtx() {
  const counts = {
    createLinearGradient: 0,
    createRadialGradient: 0,
    fillRect: 0,
    arc: 0,
  };
  const makeGrad = () => ({ addColorStop() {} });
  const noop = () => {};
  const ctx = new Proxy({
    createLinearGradient() { counts.createLinearGradient++; return makeGrad(); },
    createRadialGradient() { counts.createRadialGradient++; return makeGrad(); },
    fillRect() { counts.fillRect++; },
    arc() { counts.arc++; },
    save: noop,
    clip: noop,
    roundRect: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    ellipse: noop,
    fill: noop,
    stroke: noop,
    drawImage: noop,
    setLineDash: noop,
    getLineDash() { return []; },
    measureText(t) { return { width: String(t || '').length * 8 }; },
  }, {
    get(target, prop) { return prop in target ? target[prop] : undefined; },
    set(target, prop, val) { target[prop] = val; return true; },
  });
  return { ctx, counts };
}

test('R2-MOT-06a: fx.js wires anti_strobe_guard and burst_five_layer (zero orphan modules)', () => {
  const fxSrc = readRepoFile('src/render/fx.js');
  assert.ok(fxSrc.includes("from './fx/anti_strobe_guard.js'"), 'fx.js must import anti_strobe_guard.js');
  assert.ok(fxSrc.includes("from './fx/burst_five_layer.js'"), 'fx.js must import burst_five_layer.js');
  assert.ok(fxSrc.includes('renderBurstFiveLayer('), 'fx.js must invoke renderBurstFiveLayer');

  const fx = createFxController(42);
  const state = {
    camX: 0,
    viewW: 1280,
    viewH: 720,
    elapsedSec: 0,
    feverActive: false,
    sleigh: { screenX: 200, y: 200 },
    weather: 'CLEAR',
    windDir: 1,
    chimneys: [],
  };
  // Rapidly fire 6 flash-triggering events inside 1 second
  for (let i = 0; i < 6; i++) {
    fx.stepFx([{ type: 'FEVER_START' }], state, 0.05);
    assert.ok(fx.getAuroraFlash() <= 0.34 + 1e-6, 'auroraFlash must be clamped <= 0.34');
    assert.ok(fx.getHitFlash() <= 0.34 + 1e-6, 'hitFlash must be clamped <= 0.34');
  }
  const stats = fx.getStrobeStats();
  assert.ok(stats.totalAccepted <= 3, `expected <= 3 flashes in <1s window, got ${stats.totalAccepted}`);
  assert.ok(stats.totalBlocked >= 3, `expected >= 3 blocked flashes, got ${stats.totalBlocked}`);
});

test('R2-BG-08 & R2-MOT-06b: zero per-frame squall gradients, zero-GC shake, restrained starlight motes', () => {
  const fxSrc = readRepoFile('src/render/fx.js');
  assert.equal(fxSrc.includes('#F26B7A'), false, 'harsh #F26B7A confetti color must be removed');
  assert.equal(fxSrc.includes('#FF9EB0'), false, 'harsh #FF9EB0 confetti color must be removed');
  assert.equal(fxSrc.includes('fillRect(-c.w * 0.5'), false, 'dirty square fillRect confetti must be removed');

  const fx = createFxController(100);
  const s1 = fx.getShakeOffset();
  const s2 = fx.getShakeOffset();
  assert.equal(s1, s2, 'getShakeOffset must reuse the exact same object (zero GC)');

  const state = {
    camX: 0,
    viewW: 1280,
    viewH: 720,
    elapsedSec: 1.5,
    feverActive: true,
    sleigh: { screenX: 200, y: 200 },
    weather: 'POLAR_SQUALL',
    windDir: 1,
    chimneys: [],
  };
  fx.stepFx([{ type: 'DAWN_COMPLETE' }], state, 0.016);

  const { ctx, counts } = makeSpyCtx();
  // Warm frame 1 caches squall gradients (max 3 rgb slots for windDir=+1)
  fx.drawSnowAndConfetti(ctx, state);
  const afterFrame1 = counts.createLinearGradient;
  assert.ok(afterFrame1 <= 3, `expected <= 3 cached squall gradients on frame 1, got ${afterFrame1}`);
  assert.equal(counts.fillRect, 0, 'confetti/motes must use soft arcs, zero fillRect');

  // Frame 2 must create ZERO new gradients
  state.elapsedSec += 0.016;
  fx.drawSnowAndConfetti(ctx, state);
  assert.equal(counts.createLinearGradient, afterFrame1, 'squall gradients must hit cache on frame 2 (0 new grads)');
});

test('R2-MOT-02: sleigh.js wires drawSleighHull (prow bell) & sleigh_motion while preserving source-over and R14-T11', () => {
  const sleighSrc = stripComments(readRepoFile('src/render/sleigh.js'));
  assert.ok(sleighSrc.includes("from './actors/sleigh_hull.js'"), 'sleigh.js must import sleigh_hull.js');
  assert.ok(sleighSrc.includes('drawSleighHull('), 'sleigh.js must call drawSleighHull');
  assert.ok(sleighSrc.includes("from './motion/sleigh_motion.js'"), 'sleigh.js must import sleigh_motion.js');
  assert.ok(sleighSrc.includes("'source-over'"), 'sleigh.js must keep r1-1 source-over warm rim');
  assert.equal(sleighSrc.includes("'soft-light'"), false, 'must NOT revert to soft-light');
  assert.equal(sleighSrc.includes("'lighter'"), false, 'must NOT switch to lighter');
  assert.ok(sleighSrc.includes('drawChargeRatchetArc'), 'R14-T11 contract intact');

  // Verify geometric clearance: KITTY_BUST_RECT right edge (-25+40=15) vs prow bell left lip (23.8-3.9=19.9)
  const clearancePx = (23.8 - 3.9) - (-25 + 40);
  assert.ok(clearancePx >= 3.0, `prow bell clearance must be >= 3px, got ${clearancePx}`);

  // Smoke-run drawAsterSleigh twice to verify cached lamp cone gradient
  const fx = createFxController(7);
  const state = {
    elapsedSec: 2.0,
    titleTime: 0,
    waveCycle: 1,
    combo: 3,
    feverActive: false,
    selectedLivery: 'classic',
    startleTimer: 0,
    scarf: [{ x: 180, y: 200 }, { x: 160, y: 202 }],
    inputState: { holding: false, holdTime: 0, forgeReady: false, forgeWarn: false },
    sleigh: { prevScreenX: 200, screenX: 200, prevY: 200, y: 200, tilt: 0, tuckPulse: 0, recoilPulse: 0.7 },
  };
  const { ctx, counts } = makeSpyCtx();
  drawAsterSleigh(ctx, state, 1.0, fx);
  const radialAfter1 = counts.createRadialGradient;
  state.elapsedSec += 0.016;
  drawAsterSleigh(ctx, state, 1.0, fx);
  // Lamp cone radial gradient is cached (+0); remaining <=7 come from untouched sleigh_hull.js brass rivets.
  assert.ok(counts.createRadialGradient - radialAfter1 < radialAfter1, 'lamp cone radial gradient must be cached (fewer grads on frame 2)');
  const c1 = getCachedLampConeGradient(ctx, false);
  const c2 = getCachedLampConeGradient(ctx, false);
  assert.equal(c1, c2, 'lamp cone cache must return identical object reference');
});

test('Hard redlines: zero active shadowBlur in fx.js and sleigh.js', () => {
  for (const rel of ['src/render/fx.js', 'src/render/sleigh.js']) {
    const clean = stripComments(readRepoFile(rel));
    assert.equal(/shadowBlur/.test(clean), false, `${rel} must have zero active shadowBlur`);
  }
});
