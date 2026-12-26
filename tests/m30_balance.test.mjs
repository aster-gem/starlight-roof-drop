import test from 'node:test';
import assert from 'node:assert/strict';
import { CONSTANTS, createInitialState } from '../src/core.js';
import { getScoreMultiplier } from '../src/world/physics.js';
import { ensureChimneyClearance } from '../src/render/village.js';

test('BAL-01: getScoreMultiplier caps solo <= 4.0x and crown co-op <= 5.5x', () => {
  const st = createInitialState(20261225, 'desktop', 1280);
  st.combo = 40;
  st.feverActive = true;
  st.mapId = 'ALPINE_VALLEY';
  st.crownSharedMultTimer = 0;
  const soloMult = getScoreMultiplier(st);
  assert.ok(soloMult <= 4.0, `Expected solo mult <= 4.0, got ${soloMult}`);
  assert.ok(soloMult > 1.0, `Expected solo mult > 1.0, got ${soloMult}`);

  st.crownSharedMultTimer = 3.0;
  const crownMult = getScoreMultiplier(st);
  assert.ok(crownMult <= 5.5, `Expected crown mult <= 5.5, got ${crownMult}`);
});

test('BAL-02: ensureChimneyClearance keeps chalet chimney opening >= 14px above peakY', () => {
  const chalet = { style: 'chalet', x: 200, w: 180, peakY: 420 };
  const blocked = { cx: 290, topY: 430, outerW: 88 };
  const wasClear = ensureChimneyClearance(chalet, blocked);
  assert.equal(wasClear, false);
  assert.ok(blocked.topY <= chalet.peakY - 14, `Expected topY <= ${chalet.peakY - 14}, got ${blocked.topY}`);

  const offset = { cx: 360, topY: 430, outerW: 88 };
  assert.equal(ensureChimneyClearance(chalet, offset), true);
  assert.equal(offset.topY, 430);
});

test('BAL-05: BANK_SHOT_MAX_DX tightened to [155, 165]', () => {
  assert.ok(
    CONSTANTS.BANK_SHOT_MAX_DX >= 155 && CONSTANTS.BANK_SHOT_MAX_DX <= 165,
    `Expected BANK_SHOT_MAX_DX in [155, 165], got ${CONSTANTS.BANK_SHOT_MAX_DX}`,
  );
});

import { stepSimulation } from '../src/world/index.js';
import { resetRunState } from '../src/core.js';

const NO_IN = { moveX: 0, dropHeld: false, dropPressed: false, dropReleased: false, heavyInstant: false };

test('BAL-06a: short tap (< 0.4s) never triggers CHARGE_DROP / HEAVY_GOLD', () => {
  const st = createInitialState(777, 'desktop', 1280);
  resetRunState(st, 777);
  st.mode = 'PLAYING';

  // Hold 0.35s then release
  stepSimulation(st, { ...NO_IN, dropPressed: true, dropHeld: true }, CONSTANTS.FIXED_DT);
  for (let i = 0; i < 20; i++) {
    stepSimulation(st, { ...NO_IN, dropHeld: true }, CONSTANTS.FIXED_DT);
  }
  const evs = stepSimulation(st, { ...NO_IN, dropReleased: true, dropHeld: false }, CONSTANTS.FIXED_DT);
  const dropped = evs.find((e) => e.type === 'GIFT_DROPPED');
  assert.ok(dropped, 'Expected normal gift drop on short tap release');
  assert.notEqual(dropped.giftType, 'HEAVY_GOLD', 'Short tap < 0.4s must not trigger HEAVY_GOLD');
  assert.equal(st.gifts[0].chargeDrop, false);
});

test('BAL-06b: rapid spam throws are blocked by DROP_COOLDOWN (>= 0.38s)', () => {
  const st = createInitialState(778, 'desktop', 1280);
  resetRunState(st, 778);
  st.mode = 'PLAYING';

  let count = 0;
  for (let i = 0; i < 12; i++) {
    const ev1 = stepSimulation(st, { ...NO_IN, dropPressed: true, dropHeld: true }, CONSTANTS.FIXED_DT);
    count += ev1.filter((e) => e.type === 'GIFT_DROPPED').length;
    const ev2 = stepSimulation(st, { ...NO_IN, dropReleased: true, dropHeld: false }, CONSTANTS.FIXED_DT);
    count += ev2.filter((e) => e.type === 'GIFT_DROPPED').length;
  }
  // 24 steps (~0.40s) with 0.42s cooldown should yield strictly 1 drop, not 12!
  assert.equal(count, 1, `Expected 1 drop in ~0.40s due to DROP_COOLDOWN, got ${count}`);
});

test('BAL-06c: back-to-back HEAVY_GOLD slams are gated by HEAVY_COOLDOWN, then recover', () => {
  const st = createInitialState(779, 'desktop', 1280);
  resetRunState(st, 779);
  st.mode = 'PLAYING';

  // 1st heavy slam succeeds immediately
  let evs = stepSimulation(st, { ...NO_IN, heavyInstant: true }, CONSTANTS.FIXED_DT);
  let d1 = evs.find((e) => e.type === 'GIFT_DROPPED');
  assert.equal(d1.giftType, 'HEAVY_GOLD');
  assert.ok(st.inputState.heavyCooldown >= 1.8, 'Expected HEAVY_COOLDOWN >= 1.8s');

  // Wait 0.5s (> DROP_COOLDOWN, < HEAVY_COOLDOWN) and try 2nd heavy slam -> downgraded to normal
  for (let i = 0; i < 32; i++) stepSimulation(st, NO_IN, CONSTANTS.FIXED_DT);
  evs = stepSimulation(st, { ...NO_IN, heavyInstant: true }, CONSTANTS.FIXED_DT);
  let d2 = evs.find((e) => e.type === 'GIFT_DROPPED');
  assert.ok(d2, 'Expected normal gift when heavy is on cooldown');
  assert.notEqual(d2.giftType, 'HEAVY_GOLD', '2nd slam inside HEAVY_COOLDOWN must be blocked');

  // Wait full cooldown (2.1s more) -> heavy slam available again!
  for (let i = 0; i < 130; i++) stepSimulation(st, NO_IN, CONSTANTS.FIXED_DT);
  evs = stepSimulation(st, { ...NO_IN, heavyInstant: true }, CONSTANTS.FIXED_DT);
  let d3 = evs.find((e) => e.type === 'GIFT_DROPPED');
  assert.equal(d3.giftType, 'HEAVY_GOLD', 'Heavy slam must recover after HEAVY_COOLDOWN');
});
