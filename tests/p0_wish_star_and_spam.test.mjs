import test from 'node:test';
import assert from 'node:assert/strict';

import { CONSTANTS, createInitialState, resetRunState } from '../src/core.js';
import { stepSimulation, spawnWishStar } from '../src/world/index.js';
import { spawnGift } from '../src/world/physics.js';
import { createFxController } from '../src/render/fx.js';

test('P0-1: gift hitting WISH_STAR runs 120 frames with zero freeze, zero NaN, and valid reward', () => {
  const state = createInitialState(20261225, 'desktop', 1280);
  resetRunState(state, 20261225);
  state.mode = 'PLAYING';
  state.elapsedSec = 5.0;
  state.lives = 3;
  state.score = 100;
  const fx = createFxController(42);

  // Place a wish star directly beneath the sleigh
  state.wishStarWaveKey = '0:QUIET_VILLAGE';
  const ws = spawnWishStar(state, { screenX: state.sleigh.screenX, y: 205, vx: 0 });
  assert.ok(ws, 'Wish star should spawn');

  // Drop a gift right onto the wish star path
  spawnGift(state, 'STANDARD_RED');

  let caughtEventSeen = false;
  for (let frame = 0; frame < 120; frame++) {
    const events = stepSimulation(state, { moveX: 0, dropHeld: false }, CONSTANTS.FIXED_DT);
    if (events.some((e) => e.type === 'WISH_STAR_CAUGHT')) caughtEventSeen = true;
    // Previously threw ReferenceError: burst is not defined inside fx.stepFx!
    assert.doesNotThrow(() => fx.stepFx(events, state, CONSTANTS.FIXED_DT));
    assert.ok(Number.isFinite(state.score), 'score must stay finite');
    assert.ok(Number.isFinite(state.sleigh.y), 'sleigh.y must stay finite');
    assert.ok(Number.isFinite(state.camX), 'camX must stay finite');
  }

  assert.equal(caughtEventSeen, true, 'Wish star collision should emit WISH_STAR_CAUGHT');
  assert.equal(state.wishStar, null, 'Caught wish star must be cleared');
  assert.ok(state.score >= 350, `Expected bonus score >= 350 when full lives, got ${state.score}`);
  assert.equal(state.nextGiftType, 'STAR_ORNAMENT', 'Reward must grant STAR_ORNAMENT');
  assert.equal(state.hitstopTimer, 0, 'hitstopTimer must return to 0');
});

test('P0-2: ECHO_CATCH in fx.stepFx does not throw ReferenceError', () => {
  const state = createInitialState(20261225, 'desktop', 1280);
  state.mode = 'PLAYING';
  const fx = createFxController(7);
  assert.doesNotThrow(() => {
    fx.stepFx([{ type: 'ECHO_CATCH', screenX: 400, y: 220, points: 150 }], state, CONSTANTS.FIXED_DT);
  });
});

test('P0-3: rapid spam stress test (200 drops, 600 frames) stays bounded and fast', () => {
  const state = createInitialState(1337, 'desktop', 1280);
  resetRunState(state, 1337);
  state.mode = 'PLAYING';
  const fx = createFxController(99);

  const t0 = performance.now();
  let maxGifts = 0;
  let maxDebris = 0;
  for (let i = 0; i < 600; i++) {
    if (i < 200) spawnGift(state, i % 3 === 0 ? 'HEAVY_GOLD' : 'STANDARD_RED');
    const events = stepSimulation(state, { moveX: Math.sin(i * 0.05), dropHeld: false }, CONSTANTS.FIXED_DT);
    fx.stepFx(events, state, CONSTANTS.FIXED_DT);
    if (state.gifts.length > maxGifts) maxGifts = state.gifts.length;
    if (state.debris.length > maxDebris) maxDebris = state.debris.length;
    if (state.mode === 'GAME_OVER') state.mode = 'PLAYING';
  }
  const elapsedMs = performance.now() - t0;

  assert.ok(maxGifts <= 36, `state.gifts exceeded cap: ${maxGifts}`);
  assert.ok(maxDebris <= 32, `state.debris exceeded cap: ${maxDebris}`);
  assert.ok(elapsedMs < 2000, `600 spam frames took too long: ${elapsedMs.toFixed(1)}ms`);
  assert.ok(Number.isFinite(state.score), 'score must stay finite under spam');
});
