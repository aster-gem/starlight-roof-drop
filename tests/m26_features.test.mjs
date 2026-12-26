import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GIFT_SPECS,
  TOY_WHEEL_ORDER,
  createInitialState,
  resetRunState,
  selectToyGift,
  cycleToyGift,
} from '../src/core.js';
import {
  ensureWorldAhead,
  stepSimulation,
  spawnSkyFirework,
  updateSkyFireworks,
  startBelltowerBoss,
  hitBelltower,
  stepBelltowerBoss,
} from '../src/world/index.js';
import { spawnGift } from '../src/world/physics.js';
import { spawnWishStar } from '../src/world/wish_star.js';
import { buildPostcardData } from '../src/render/postcard.js';

function makePlayingState() {
  const s = createInitialState(20261226, 'desktop', 1280);
  resetRunState(s);
  s.mode = 'PLAYING';
  s.elapsedSec = 20;
  ensureWorldAhead(s);
  return s;
}

test('M26-1: 3-state toy gift wheel cycles cleanly and has distinct physics specs', () => {
  assert.deepEqual(TOY_WHEEL_ORDER, ['STANDARD_RED', 'CANDY_BOUNCE', 'PARACHUTE', 'SNOWBALL']);
  assert.ok(GIFT_SPECS.PARACHUTE.gravity < GIFT_SPECS.STANDARD_RED.gravity * 0.4);
  assert.ok(GIFT_SPECS.PARACHUTE.windSens >= GIFT_SPECS.STANDARD_RED.windSens * 2);
  assert.equal(GIFT_SPECS.CANDY_BOUNCE.maxBounces, 2);

  const st = makePlayingState();
  assert.equal(selectToyGift(st, 0), 'STANDARD_RED');
  assert.equal(cycleToyGift(st, 1), 'CANDY_BOUNCE');
  assert.equal(cycleToyGift(st, 1), 'PARACHUTE');
  assert.equal(cycleToyGift(st, 1), 'SNOWBALL');
  assert.equal(cycleToyGift(st, 1), 'STANDARD_RED');
});

test('M26-2: GRAZE micro-verb charges Nova + 30ms micro hitstop without losing a life', () => {
  const st = makePlayingState();
  const livesBefore = st.lives;
  const novaBefore = st.novaCharge || 0;
  const fw = spawnSkyFirework(st, { screenX: st.sleigh.screenX + 55, y: st.sleigh.y, warnTimer: 0.9, vx: 0 });
  assert.ok(fw);
  fw.launched = true;
  fw.vy = 0;

  updateSkyFireworks(st, 1 / 60);
  assert.equal(st.lives, livesBefore);
  assert.ok((st.novaCharge || 0) >= novaBefore + 15);
  assert.ok(st.hitstopTimer >= 0.029);
  assert.ok(st.events.some((e) => e.type === 'GRAZE'));
});

test('M26-3: 25s Midnight Belltower Boss: break 2 shields, ring 3 chimes, earn Bellringer seal', () => {
  const st = makePlayingState();
  const bt = startBelltowerBoss(st);
  assert.ok(bt && bt.active && bt.phase === 'SHIELD');
  assert.equal(bt.duration, 25.0);
  assert.equal(bt.shieldsLeft, 2);

  // Ordinary tap bounces off ice shield
  const bounce = hitBelltower(st, 'STANDARD_RED');
  assert.equal(bounce.hit, false);
  assert.equal(bounce.kind, 'BOUNCED_OFF_SHIELD');

  // Heavy / candy breaks both shields -> Phase 2 PENDULUM
  assert.equal(hitBelltower(st, 'HEAVY_GOLD').kind, 'SHIELD_BREAK');
  st.belltower.hitCooldown = 0;
  assert.equal(hitBelltower(st, 'CANDY_BOUNCE').kind, 'SHIELD_BREAK');
  assert.equal(st.belltower.phase, 'PENDULUM');

  // Ring 3 chimes on beat -> VICTORY + dawnBellringer postcard seal!
  st.belltower.hitCooldown = 0;
  st.belltower.pendulumAngle = 0.05;
  assert.equal(hitBelltower(st, 'STANDARD_RED').kind, 'CHIME');
  st.belltower.hitCooldown = 0;
  assert.equal(hitBelltower(st, 'STANDARD_RED').kind, 'CHIME');
  st.belltower.hitCooldown = 0;
  const vic = hitBelltower(st, 'STANDARD_RED');
  assert.equal(vic.kind, 'VICTORY');
  assert.equal(st.dawnBellringer, true);

  const pc = buildPostcardData(st, { dawnComplete: true });
  assert.equal(pc.dawnBellringer, true);

  // Step boss safely after victory
  stepBelltowerBoss(st, 1 / 60);
  assert.equal(st.belltower.active, false);
});

test('M26-4: Stress test — mix 20 gifts across all 3 toys + Wish Star + 180 frames zero crash/NaN', () => {
  const st = makePlayingState();
  spawnWishStar(st);
  for (let i = 0; i < 20; i++) {
    const t = TOY_WHEEL_ORDER[i % TOY_WHEEL_ORDER.length];
    spawnGift(st, t, { chargeDrop: i % 4 === 0 });
    stepSimulation(st, { moveX: (i % 3) - 1 }, 1 / 60);
  }
  for (let f = 0; f < 180; f++) {
    stepSimulation(st, { moveX: Math.sin(f * 0.1) }, 1 / 60);
    assert.ok(Number.isFinite(st.score));
    assert.ok(Number.isFinite(st.sleigh.screenX));
    assert.ok(Number.isFinite(st.sleigh.y));
    assert.ok(st.gifts.length <= 36);
  }
});
