/**
 * tests/weather.test.mjs — M12 unit tests for:
 *  - Deterministic micro-weather rolling (SILVER_STARFALL / CHIMNEY_RUSH / POLAR_SQUALL)
 *  - Weather timer expiry & clean resetRunState()
 *  - POLAR_SQUALL HEAVY_GOLD +50 wind-breaker bonus
 *  - SILVER_STARFALL calmer wind & frequent STAR_ORNAMENT drops
 *  - CHIMNEY_RUSH Wishing Bell golden chain bonus (+40)
 *  - Musical Dawn Resolution Cadence deceleration in final 10s before 276s
 *  - Endless mode dawnProgress breathing smoothly back down into twilight
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONSTANTS,
  WEATHER_EVENTS,
  createInitialState,
  resetRunState,
} from '../src/core.js';
import {
  stepSimulation,
  rollWeatherEvent,
  enterEndlessMode,
  spawnLanternIfRoom,
} from '../src/world/index.js';
import { spawnGift, updateGiftsAndCollisions } from '../src/world/physics.js';
import { getMusicboxStepInfo } from '../src/audio.js';

function makePlayingState(seed = 20261226) {
  const s = createInitialState(seed, 'desktop', 1280);
  resetRunState(s, seed);
  s.mode = 'PLAYING';
  return s;
}

test('M12 1. Deterministic weather rolling & automatic trigger at waveCycle >= 1', () => {
  const a = makePlayingState(424242);
  const b = makePlayingState(424242);

  // Trigger cycle 1 transition
  a.elapsedSec = CONSTANTS.CYCLE_DURATION + 0.01;
  b.elapsedSec = CONSTANTS.CYCLE_DURATION + 0.01;
  stepSimulation(a, { moveX: 0 }, CONSTANTS.FIXED_DT);
  stepSimulation(b, { moveX: 0 }, CONSTANTS.FIXED_DT);

  assert.ok(a.weatherEvent, 'weatherEvent should trigger at waveCycle >= 1');
  assert.ok(WEATHER_EVENTS.includes(a.weatherEvent.id));
  assert.equal(a.weatherEvent.id, b.weatherEvent.id, 'must be deterministic for same seed');
  assert.equal(a.weatherEvent.duration, CONSTANTS.WEATHER_DURATION);
  assert.ok(a.weatherEvent.timer <= CONSTANTS.WEATHER_DURATION && a.weatherEvent.timer > 29.8);
});

test('M12 2. Weather timer expires cleanly with WEATHER_END and resets in resetRunState()', () => {
  const s = makePlayingState(777);
  rollWeatherEvent(s, 'SILVER_STARFALL');
  assert.equal(s.weatherEvent.id, 'SILVER_STARFALL');
  s.weatherEvent.timer = 0.02;

  const events = stepSimulation(s, { moveX: 0 }, 0.03);
  assert.equal(s.weatherEvent, null, 'weatherEvent should expire to null');
  assert.ok(events.some((e) => e.type === 'WEATHER_END' && e.id === 'SILVER_STARFALL'));

  rollWeatherEvent(s, 'POLAR_SQUALL');
  assert.ok(s.weatherEvent);
  resetRunState(s, 778);
  assert.equal(s.weatherEvent, null, 'resetRunState must clear weatherEvent');
  assert.equal(s.lastWeatherCycle, 0);
  assert.equal(s.endlessTime, 0);
  assert.equal(s.bellChainTimer, 0);
});

test('M12 3. POLAR_SQUALL grants HEAVY_GOLD +50 wind-breaker bonus on score and lid shatter', () => {
  const s = makePlayingState(101);
  rollWeatherEvent(s, 'POLAR_SQUALL');
  s.chimneys = [
    {
      id: 901,
      type: 'STANDARD',
      cx: 300,
      topY: 420,
      baseY: 560,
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
    },
  ];
  s.gifts = [
    {
      id: 902,
      type: 'HEAVY_GOLD',
      x: 300,
      y: 416,
      prevX: 300,
      prevY: 410,
      vx: s.scrollSpeed,
      vy: 420,
      radius: 16,
      rot: 0,
      vRot: 0,
      alive: true,
    },
  ];
  s.events.length = 0;
  updateGiftsAndCollisions(s, CONSTANTS.FIXED_DT);
  const scored = s.events.find((e) => e.type === 'PERFECT_DROP' || e.type === 'GIFT_SCORED');
  assert.ok(scored, 'HEAVY_GOLD should score');
  assert.equal(scored.windBreakerBonus, CONSTANTS.POLAR_SQUALL_BONUS);
  // 100 * 1.4 (HEAVY_GOLD) * 1.5 (PERFECT) = 210, + 50 wind-breaker = 260
  assert.equal(scored.points, 260);
});

test('M12 4. SILVER_STARFALL grants STAR_ORNAMENT every 3rd drop and calms wind', () => {
  const s = makePlayingState(202);
  rollWeatherEvent(s, 'SILVER_STARFALL');
  s.chimneys = [];
  s.dropCount = 2;
  spawnGift(s, 'STANDARD_RED');
  assert.equal(s.dropCount, 3);
  assert.equal(s.nextGiftType, 'STAR_ORNAMENT');

  s.windAccel = 120;
  s.windTarget = 120;
  stepSimulation(s, { moveX: 0 }, 0.05);
  assert.ok(s.windAccel < 120, 'SILVER_STARFALL should calm wind down');
  assert.equal(s.windTarget, 0);
});

test('M12 5. CHIMNEY_RUSH Wishing Bell boosts nearby open chimneys with +40 chain bonus', () => {
  const s = makePlayingState(303);
  rollWeatherEvent(s, 'CHIMNEY_RUSH');
  s.chimneys = [
    {
      id: 801,
      type: 'STANDARD',
      cx: 360,
      topY: 450,
      baseY: 580,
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
    },
  ];
  const bell = spawnLanternIfRoom(s, 'WISHING_BELL', s.camX + 300, 260);
  s.gifts = [
    {
      id: 802,
      type: 'STANDARD_RED',
      x: bell.x,
      y: bell.y,
      prevX: bell.x,
      prevY: bell.y - 6,
      vx: s.scrollSpeed,
      vy: 180,
      radius: 14,
      rot: 0,
      vRot: 0,
      alive: true,
    },
  ];
  s.events.length = 0;
  updateGiftsAndCollisions(s, CONSTANTS.FIXED_DT);
  assert.ok(s.chimneys[0].goldenChainTimer > 0, 'nearby open chimney should receive golden chain timer');
  assert.ok(s.bellChainTimer > 0);
});

test('M12 6. Musical Dawn Resolution Cadence decelerates smoothly before 276s', () => {
  const early = getMusicboxStepInfo(0, 'DAWN_BREATHER', false, 200, { endlessMode: false });
  const cadStart = getMusicboxStepInfo(0, 'DAWN_BREATHER', false, 266, { endlessMode: false });
  const cadEnd = getMusicboxStepInfo(15, 'DAWN_BREATHER', false, 275.8, { endlessMode: false });
  const endless = getMusicboxStepInfo(0, 'DAWN_BREATHER', false, 275.5, { endlessMode: true });

  assert.equal(early.cadence, false);
  assert.equal(cadStart.cadence, true);
  assert.equal(cadEnd.cadence, true);
  assert.ok(cadEnd.stepSec > cadStart.stepSec, 'cadence should decelerate toward dawn');
  assert.equal(endless.cadence, false, 'endless mode should not trigger dawn resolution cadence');
});

test('M12 7. Endless mode oscillates dawnProgress cleanly back down into twilight', () => {
  const s = makePlayingState(909);
  s.dawnProgress = 1;
  s.dawnComplete = true;
  enterEndlessMode(s);

  assert.equal(s.endlessMode, true);
  assert.equal(s.mode, 'PLAYING');
  assert.ok(s.weatherEvent, 'entering Endless should roll a micro-weather setpiece');

  // Advance 30s (half of 60s ENDLESS_NIGHT_CYCLE_SEC) with invincible test lives so run stays active
  const steps = Math.round(30 / 0.05);
  for (let i = 0; i < steps; i++) {
    s.lives = 3;
    s.consecutiveMisses = 0;
    stepSimulation(s, { moveX: 0 }, 0.05);
  }
  assert.ok(s.dawnProgress < 0.08, `expected midnight twilight (<0.08), got ${s.dawnProgress}`);
  assert.ok(Number.isFinite(s.dawnProgress));
});
