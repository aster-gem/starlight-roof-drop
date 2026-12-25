import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONSTANTS,
  GIFT_SPECS,
  createInitialState,
  resetRunState,
  stepGiftPhysics,
  createScarf,
  stepScarf,
} from '../src/core.js';

import {
  stepSimulation,
  predictDropImpact,
  validateGeneratorFairness,
} from '../src/world/index.js';

const NO_INPUT = { moveX: 0, dropHeld: false, dropPressed: false, dropReleased: false, heavyInstant: false };

function predictXAtY(state, giftType, targetY) {
  const spec = GIFT_SPECS[giftType];
  const body = {
    x: state.sleigh.worldX,
    y: CONSTANTS.RELEASE_Y,
    vx: state.scrollSpeed + state.sleigh.vx * CONSTANTS.K_INHERIT,
    vy: CONSTANTS.VY0,
  };
  for (let step = 0; step < 120; step++) {
    const px = body.x;
    const py = body.y;
    stepGiftPhysics(body, spec, state.scrollSpeed, state.windAccel, CONSTANTS.FIXED_DT);
    if (py <= targetY && body.y >= targetY) {
      const frac = (targetY - py) / (body.y - py);
      return px + (body.x - px) * frac;
    }
  }
  return body.x;
}

test('1. Determinism with fixed seed', () => {
  function runSim(seed) {
    const s = createInitialState(seed, 'desktop', 1280);
    resetRunState(s, seed);
    s.mode = 'PLAYING';
    for (let i = 0; i < 600; i++) {
      const input = {
        moveX: Math.sin(i * 0.05) * 0.6,
        dropHeld: i % 90 < 10,
        dropPressed: i % 90 === 0,
        dropReleased: i % 90 === 10,
        heavyInstant: i === 250,
      };
      stepSimulation(s, input, CONSTANTS.FIXED_DT);
    }
    return {
      score: s.score,
      camX: s.camX,
      sleighX: s.sleigh.screenX,
      chimneyCount: s.chimneys.length,
      firstChimneyX: s.chimneys[0]?.cx ?? -1,
      windAccel: s.windAccel,
    };
  }

  const a = runSim(424242);
  const b = runSim(424242);
  assert.deepEqual(a, b);
});

test('2. Exact predictDropImpact accuracy (<= 2 px error across heights, winds, speeds)', () => {
  const heights = [390, 460, 520];
  const winds = [0, 85, -85, 145, -145];
  const speeds = [140, 260, 320];
  const giftTypes = ['STANDARD_RED', 'HEAVY_GOLD', 'STAR_ORNAMENT'];

  for (const topY of heights) {
    for (const wind of winds) {
      for (const speed of speeds) {
        for (const giftType of giftTypes) {
          const s = createInitialState(1001, 'desktop', 1280);
          resetRunState(s, 1001);
          s.mode = 'PLAYING';
          s.scrollSpeed = speed;
          s.windAccel = wind;
          s.sleigh.vx = 0;
          s.sleigh.worldX = 260;

          const simCrossX = predictXAtY(s, giftType, topY);

          s.houses.length = 0;
          s.chimneys = [{
            id: 99,
            type: 'STANDARD',
            cx: simCrossX,
            topY,
            baseY: topY + 80,
            openW: 72,
            outerW: 88,
            rimForgiveness: 6,
            baseScore: 100,
            resolved: false,
            missed: false,
            lidBroken: false,
            glowTimer: 0,
            bounceTimer: 0,
            urgencyPhase: 0,
          }];

          const pred = predictDropImpact(s, giftType);
          assert.equal(pred.hitChimneyId, 99, `Expected hit for ${giftType} y=${topY} wind=${wind} spd=${speed}`);
          const err = Math.abs(pred.impactWorldX - simCrossX);
          assert.ok(err <= 2.0, `Prediction error ${err.toFixed(3)} px > 2 px for ${giftType} y=${topY} wind=${wind} spd=${speed}`);
        }
      }
    }
  }
});

test('3. Verlet scarf stability across pause/resume & huge frame spikes', () => {
  const scarf = createScarf(260, 112);

  const spikes = [0.05, 5.0, 999, NaN, -1, 0, 0.016, 1.5];
  for (let i = 0; i < 120; i++) {
    const dt = spikes[i % spikes.length];
    stepScarf(scarf, 260 + Math.sin(i * 0.2) * 18, 112, (i % 2 === 0 ? 180 : -180), 380, dt, 320);
    for (const n of scarf.nodes) {
      assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), 'Scarf node became NaN/Inf');
    }
  }

  stepScarf(scarf, 950, 112, 0, 0, CONSTANTS.FIXED_DT, 140);
  for (const n of scarf.nodes) {
    assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), 'Scarf broke after anchor teleport');
  }
  assert.equal(scarf.nodes[0].x, 950);
  assert.equal(scarf.nodes[0].y, 112);
});

test('4. HEAVY_GOLD shatters CLOSED_LID (+120 base, hitstop, lid debris); STANDARD_RED loses 1 life', () => {
  const s = createInitialState(777, 'desktop', 1280);
  resetRunState(s, 777);
  s.mode = 'PLAYING';
  s.scrollSpeed = 140;
  s.windAccel = 0;
  s.windNextChangeTimer = 999;

  const targetX = predictXAtY(s, 'HEAVY_GOLD', 460);
  s.chimneys = [{
    id: 500,
    type: 'CLOSED_LID',
    cx: targetX,
    topY: 460,
    baseY: 540,
    openW: 72,
    outerW: 88,
    rimForgiveness: 0,
    baseScore: 0,
    resolved: false,
    missed: false,
    lidBroken: false,
    glowTimer: 0,
    bounceTimer: 0,
    urgencyPhase: 0,
  }];

  let sawShatter = false;
  let shatterPts = 0;
  for (let i = 0; i < 80; i++) {
    const events = stepSimulation(s, i === 0 ? { ...NO_INPUT, heavyInstant: true } : NO_INPUT, CONSTANTS.FIXED_DT);
    for (const ev of events) {
      if (ev.type === 'LID_SHATTERED') {
        sawShatter = true;
        shatterPts = ev.points;
      }
    }
    if (sawShatter) break;
  }
  assert.ok(sawShatter, 'Expected HEAVY_GOLD to shatter CLOSED_LID');
  assert.equal(shatterPts, 120, 'Expected +120 base shatter points');
  assert.equal(s.lives, CONSTANTS.MAX_LIVES, 'Shattering CLOSED_LID must not lose a life');
  assert.ok(s.hitstopTimer > 0, 'Expected hitstop timer to trigger on LID_SHATTERED');
  assert.ok(s.debris.length > 0, 'Expected flying lid debris to spawn');

  const s2 = createInitialState(778, 'desktop', 1280);
  resetRunState(s2, 778);
  s2.mode = 'PLAYING';
  s2.scrollSpeed = 140;
  s2.windAccel = 0;
  s2.windNextChangeTimer = 999;
  const targetX2 = predictXAtY(s2, 'STANDARD_RED', 460);
  s2.chimneys = [{
    id: 501,
    type: 'CLOSED_LID',
    cx: targetX2,
    topY: 460,
    baseY: 540,
    openW: 72,
    outerW: 88,
    rimForgiveness: 0,
    baseScore: 0,
    resolved: false,
    missed: false,
    lidBroken: false,
    glowTimer: 0,
    bounceTimer: 0,
    urgencyPhase: 0,
  }];

  let sawBlocked = false;
  for (let i = 0; i < 90; i++) {
    const events = stepSimulation(s2, i === 0 ? { ...NO_INPUT, dropPressed: true, dropReleased: true } : NO_INPUT, CONSTANTS.FIXED_DT);
    if (events.some((e) => e.type === 'LID_BLOCKED')) sawBlocked = true;
    if (sawBlocked) break;
  }
  assert.ok(sawBlocked, 'Expected STANDARD_RED to be blocked by CLOSED_LID');
  assert.equal(s2.lives, CONSTANTS.MAX_LIVES - 1, 'Non-heavy hit on CLOSED_LID must lose 1 life');
});

test('5. GOLDEN_WISH miss never loses a life (even after many misses)', () => {
  const s = createInitialState(888, 'desktop', 1280);
  resetRunState(s, 888);
  s.mode = 'PLAYING';
  s.consecutiveMisses = 2;
  s.scrollSpeed = 200;
  s.chimneys = [{
    id: 600,
    type: 'GOLDEN_WISH',
    cx: 100,
    topY: 440,
    baseY: 520,
    openW: 56,
    outerW: 72,
    rimForgiveness: 4,
    baseScore: 250,
    resolved: false,
    missed: false,
    lidBroken: false,
    glowTimer: 0,
    bounceTimer: 0,
    urgencyPhase: 0,
  }];
  s.camX = 200;
  stepSimulation(s, NO_INPUT, CONSTANTS.FIXED_DT);
  assert.equal(s.lives, CONSTANTS.MAX_LIVES, 'Missing GOLDEN_WISH must NEVER cost a life');
  assert.equal(s.consecutiveMisses, 2, 'Missing GOLDEN_WISH must not increment consecutiveMisses');
});

test('6. 5 consecutive PERFECT drops trigger STARLIGHT_FEVER', () => {
  const s = createInitialState(999, 'desktop', 1280);
  resetRunState(s, 999);
  s.mode = 'PLAYING';
  s.windAccel = 0;
  s.windNextChangeTimer = 999;

  let feverStarted = false;
  for (let drop = 0; drop < 5; drop++) {
    const exactCenter = predictXAtY(s, 'STANDARD_RED', 450);
    s.chimneys = [{
      id: 700 + drop,
      type: 'STANDARD',
      cx: exactCenter,
      topY: 450,
      baseY: 530,
      openW: 72,
      outerW: 88,
      rimForgiveness: 6,
      baseScore: 100,
      resolved: false,
      missed: false,
      lidBroken: false,
      glowTimer: 0,
      bounceTimer: 0,
      urgencyPhase: 0,
    }];
    s.inputState.cooldown = 0;
    for (let step = 0; step < 80; step++) {
      const events = stepSimulation(s, step === 0 ? { ...NO_INPUT, dropPressed: true, dropReleased: true } : NO_INPUT, CONSTANTS.FIXED_DT);
      if (events.some((e) => e.type === 'FEVER_START')) feverStarted = true;
      if (s.chimneys[0]?.resolved) break;
    }
  }
  assert.equal(s.perfectCount, 5);
  assert.ok(feverStarted && s.feverActive, '5 consecutive PERFECT drops must trigger STARLIGHT_FEVER');
});

test('7. Crisp input timing: frame-0 tuck, 0.15s forge, 1.5s cap auto-fire HEAVY_GOLD', () => {
  const s = createInitialState(555, 'desktop', 1280);
  resetRunState(s, 555);
  s.mode = 'PLAYING';

  stepSimulation(s, { ...NO_INPUT, dropPressed: true, dropHeld: true }, CONSTANTS.FIXED_DT);
  assert.ok(s.sleigh.tuckPulse > 0.7, 'Expected instant frame-0 tuck pulse on press');

  let sawReady = false;
  let sawAutoFire = false;
  for (let i = 0; i < 120; i++) {
    const events = stepSimulation(s, { ...NO_INPUT, dropHeld: true }, CONSTANTS.FIXED_DT);
    for (const ev of events) {
      if (ev.type === 'FORGE_READY') sawReady = true;
      if (ev.type === 'GIFT_DROPPED' && ev.giftType === 'HEAVY_GOLD') sawAutoFire = true;
    }
    if (sawAutoFire) break;
  }
  assert.ok(sawReady, 'Expected FORGE_READY event at >= 0.15 s hold');
  assert.ok(sawAutoFire, 'Expected auto-fire HEAVY_GOLD at 1.5 s cap');
});

test('8. Generator fairness over 1000 chimneys in FESTIVAL_RUSH', () => {
  const report = validateGeneratorFairness(20261225, 1000);
  assert.equal(report.backToBackClosed, 0);
  assert.equal(report.tightClosedGolden, 0);
  assert.ok(report.minGapSeen >= 165, `minGapSeen ${report.minGapSeen} < 165`);
  assert.ok(report.pass);
});

test('9. 60 simulated seconds of autopilot gameplay: zero NaN, finite state', () => {
  const s = createInitialState(2026, 'desktop', 1280);
  resetRunState(s, 2026);
  s.mode = 'PLAYING';
  for (let i = 0; i < 60 * 60; i++) {
    if (s.mode === 'GAME_OVER') {
      resetRunState(s, 2026 + i);
      s.mode = 'PLAYING';
    }
    const moveX = Math.sin(i * 0.03) * 0.8;
    const drop = i % 48 === 0;
    const heavy = i % 150 === 0;
    stepSimulation(s, { moveX, dropHeld: false, dropPressed: drop, dropReleased: drop, heavyInstant: heavy }, CONSTANTS.FIXED_DT);

    assert.ok(Number.isFinite(s.camX) && Number.isFinite(s.score) && Number.isFinite(s.sleigh.screenX), `NaN at tick ${i}`);
    assert.ok(Number.isFinite(s.windAccel) && Number.isFinite(s.scrollSpeed), `Wind/scroll NaN at tick ${i}`);
    for (const n of s.scarf.nodes) {
      assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), `Scarf NaN at tick ${i}`);
    }
  }
});
