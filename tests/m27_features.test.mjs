import test from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState, resetRunState, selectToyGift } from '../src/core.js';
import {
  ensureWorldAhead,
  startBelltowerBoss,
  checkPendulumGraze,
  startExpressMode,
  resolveExpressOrder,
  stepExpressMode,
  getExpressMultiplier,
} from '../src/world/index.js';

function makePlayingState() {
  const s = createInitialState(20261227, 'desktop', 1280);
  resetRunState(s);
  s.mode = 'PLAYING';
  s.elapsedSec = 20;
  ensureWorldAhead(s);
  return s;
}

test('M27-1: Switching toy gift dial updates live nextGiftType preview state cleanly', () => {
  const st = makePlayingState();
  assert.equal(selectToyGift(st, 0), 'STANDARD_RED');
  assert.equal(st.nextGiftType, 'STANDARD_RED');
  assert.equal(selectToyGift(st, 1), 'CANDY_BOUNCE');
  assert.equal(st.nextGiftType, 'CANDY_BOUNCE');
  assert.equal(selectToyGift(st, 2), 'PARACHUTE');
  assert.equal(st.nextGiftType, 'PARACHUTE');
});

test('M27-2: Belltower pendulum GRAZE grants +25 Nova charge and 30ms hitstop', () => {
  const st = makePlayingState();
  const bt = startBelltowerBoss(st);
  bt.shieldsLeft = 0;
  bt.phase = 'PENDULUM';
  bt.pendulumAngle = 0.0;
  bt.grazeCooldown = 0;

  const px = bt.worldX;
  const py = bt.topY + 135 + 95;
  const novaBefore = st.novaCharge || 0;
  const grazed = checkPendulumGraze(st, px + 40, py);
  assert.equal(grazed, true);
  assert.ok((st.novaCharge || 0) >= novaBefore + 25);
  assert.ok(st.hitstopTimer >= 0.029);
  assert.ok(st.events.some((e) => e.type === 'PENDULUM_GRAZE'));

  // Cooldown prevents spam
  assert.equal(checkPendulumGraze(st, px + 40, py), false);
});

test('M27-3: Express Mail Rush 3-order conveyor escalates ×2/×3/×5 and adds +4s bonus', () => {
  const st = makePlayingState();
  const em = startExpressMode(st);
  assert.equal(em.duration, 90.0);
  assert.equal(em.orders.length, 3);
  assert.equal(getExpressMultiplier(0), 1);
  assert.equal(getExpressMultiplier(1), 2);
  assert.equal(getExpressMultiplier(3), 3);
  assert.equal(getExpressMultiplier(5), 5);

  // Wrong order does not advance conveyor
  const wrongId = em.orders[0].id === 'PARACHUTE' ? 'CANDY_BOUNCE' : 'PARACHUTE';
  assert.equal(resolveExpressOrder(st, wrongId).matched, false);

  // Complete 5 front orders in a row
  em.timer = 50.0;
  for (let i = 1; i <= 5; i++) {
    const frontId = em.orders[0].id;
    const beforeT = em.timer;
    const res = resolveExpressOrder(st, frontId);
    assert.equal(res.matched, true);
    assert.equal(res.bonusTime, 4.0);
    assert.equal(em.timer, beforeT + 4.0);
    assert.equal(em.orders.length, 3);
  }
  assert.equal(em.mult, 5);
  assert.equal(em.completed, 5);

  // Timeout finishes run cleanly
  stepExpressMode(st, 200.0);
  assert.equal(em.active, false);
  assert.equal(st.mode, 'GAME_OVER');
});
