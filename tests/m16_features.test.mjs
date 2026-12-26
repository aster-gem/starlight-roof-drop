import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONSTANTS,
  canEmitEmote,
  createInitialState,
  resetRunState,
} from '../src/core.js';
import {
  WISH_STAR_Y_MIN,
  WISH_STAR_Y_MAX,
  WISH_STAR_BONUS_SCORE,
  spawnWishStar,
  updateWishStar,
} from '../src/world/wish_star.js';

test('M16 1. Wish Star spawns inside sky band y in [175, 240] and arcs cleanly once per wave', () => {
  const state = createInitialState(2026, 'desktop', 1280);
  state.mode = 'PLAYING';
  state.elapsedSec = 2.6;

  updateWishStar(state, 0.016);
  assert.ok(state.wishStar, 'Wish Star should spawn once per wave after 2.5s');
  assert.ok(state.wishStar.y >= WISH_STAR_Y_MIN && state.wishStar.y <= WISH_STAR_Y_MAX);
  const x0 = state.wishStar.screenX;
  const key = state.wishStarWaveKey;

  updateWishStar(state, 0.5);
  assert.ok(state.wishStar.screenX !== x0, 'Wish Star should move along its arc');
  assert.ok(state.wishStar.trail.length > 0, 'Wish Star should accumulate tail trail');

  // After clearing without changing waveKey, it must not respawn in the same wave
  state.wishStar = null;
  updateWishStar(state, 0.016);
  assert.equal(state.wishStar, null);
  assert.equal(state.wishStarWaveKey, key);

  // resetRunState clears wishStar cleanly
  resetRunState(state, 2026);
  assert.equal(state.wishStar, null);
  assert.equal(state.wishStarWaveKey, '');
});

test('M16 2. Clipping Wish Star with a dropped gift grants +1 life (or +250 bonus when full) and STAR_ORNAMENT', () => {
  const state = createInitialState(2026, 'desktop', 1280);
  state.mode = 'PLAYING';
  state.camX = 0;
  state.lives = 2; // below max
  state.score = 100;
  state.nextGiftType = 'STANDARD_RED';

  spawnWishStar(state, { screenX: 500, y: 205, vx: 0 });
  state.gifts.push({ x: 512, y: 210, radius: 10, alive: true });
  state.events.length = 0;

  updateWishStar(state, 0.016);
  assert.equal(state.wishStar, null, 'Caught Wish Star should clear');
  assert.equal(state.lives, 3, 'Should grant +1 life when below max');
  assert.equal(state.nextGiftType, 'STAR_ORNAMENT', 'Should grant instant STAR_ORNAMENT');
  const ev1 = state.events.find((e) => e.type === 'WISH_STAR_CAUGHT');
  assert.ok(ev1);
  assert.equal(ev1.lifeGranted, true);
  assert.equal(ev1.bonusPoints, 0);

  // When already at MAX_LIVES, grant bonus score instead
  state.lives = CONSTANTS.MAX_LIVES || 3;
  state.score = 500;
  state.nextGiftType = 'STANDARD_RED';
  spawnWishStar(state, { screenX: 600, y: 200, vx: 0 });
  state.echoGifts.push({ screenX: 610, y: 204 });
  state.events.length = 0;

  updateWishStar(state, 0.016);
  assert.equal(state.score, 500 + WISH_STAR_BONUS_SCORE);
  assert.equal(state.nextGiftType, 'STAR_ORNAMENT');
  const ev2 = state.events.find((e) => e.type === 'WISH_STAR_CAUGHT');
  assert.ok(ev2);
  assert.equal(ev2.lifeGranted, false);
  assert.equal(ev2.bonusPoints, WISH_STAR_BONUS_SCORE);
});

test('M16 3. canEmitEmote strictly blocks emotes outside PLAYING mode', () => {
  assert.equal(canEmitEmote('PLAYING'), true);
  assert.equal(canEmitEmote('TITLE'), false);
  assert.equal(canEmitEmote('PAUSED'), false);
  assert.equal(canEmitEmote('GAME_OVER'), false);
});
