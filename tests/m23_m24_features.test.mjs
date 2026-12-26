import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONSTANTS,
  createInitialState,
  resetRunState,
  addNovaCharge,
  activateAuroraNova,
  stepAuroraNovaState,
} from '../src/core.js';
import { computeRoofBankShot, tryPondSkip, spawnGift, updateGiftsAndCollisions } from '../src/world/physics.js';
import { shouldSpawnIceSealed, crackAdjacentLid, spawnSkyFirework, updateSkyFireworks } from '../src/world/hazards.js';
import { BLESSING_ORDER, rollBlessingChoices, startBlessingDraft, applyBlessing, pickBlessingByIndex, stepBlessingDraft } from '../src/world/blessings.js';
import { createFxController } from '../src/render/fx.js';

test('M23-1: CHARGE_DROP uses fast dive VY0 while tap drop preserves zero-latency VY0', () => {
  const s = createInitialState(101, 'desktop', 1280);
  resetRunState(s, 101);
  s.mode = 'PLAYING';
  const tap = spawnGift(s, 'STANDARD_RED');
  assert.equal(tap.vy, CONSTANTS.VY0);
  assert.equal(tap.chargeDrop, false);
  const slam = spawnGift(s, 'HEAVY_GOLD', { chargeDrop: true });
  assert.equal(slam.vy, CONSTANTS.CHARGE_DROP_VY0);
  assert.equal(slam.chargeDrop, true);
});

test('M23-2: BANK SHOT detects roof style (chalet vs cottage) and respects tightened maxDx', () => {
  const s = createInitialState(202, 'desktop', 1280);
  resetRunState(s, 202);
  s.houses = [{ id: 1, x: 200, w: 200, style: 'chalet' }];
  s.chimneys = [{ id: 10, type: 'STANDARD', cx: 360, topY: 420, resolved: false, lidBroken: false }];
  const b1 = computeRoofBankShot({ x: 280, type: 'STANDARD_RED', bounced: false }, 460, s);
  assert.ok(b1 && b1.roofStyle === 'chalet');
  const far = computeRoofBankShot({ x: 100, type: 'STANDARD_RED', bounced: false }, 460, s);
  assert.equal(far, null);
});

test('M23-3: POND SKIP rebounds up to POND_SKIP_MAX on odd waveCycle', () => {
  const s = createInitialState(303, 'desktop', 1280);
  resetRunState(s, 303);
  s.waveCycle = 1;
  s.camX = 0;
  const span = Math.max(980, s.viewW + 420);
  const pondX = s.viewW + 180 - (260 % span);
  const g = { x: pondX, y: CONSTANTS.GROUND_Y, radius: 14, type: 'STANDARD_RED', vx: 140, skipCount: 0 };
  const r1 = tryPondSkip(g, s);
  assert.ok(r1 && r1.skipCount === 1);
  g.skipCount = 2;
  assert.equal(tryPondSkip(g, s), null);
});

test('M23-4: 6s AURORA_NOVA curve runs ANTICIPATION -> ACTIVE -> FINALE with burst bonus', () => {
  const s = createInitialState(404, 'desktop', 1280);
  resetRunState(s, 404);
  addNovaCharge(s, 100);
  assert.equal(activateAuroraNova(s), true);
  assert.equal(s.novaState.phase, 'ANTICIPATION');
  stepAuroraNovaState(s, 0.1); stepAuroraNovaState(s, 0.1); const mid = stepAuroraNovaState(s, 0.1);
  assert.equal(mid.phase, 'ACTIVE');
  assert.equal(mid.timeScale, CONSTANTS.NOVA_TIME_SCALE);
  let ended = null;
  for (let i = 0; i < 65; i++) {
    const r = stepAuroraNovaState(s, 0.1);
    if (r.ended) { ended = r; break; }
  }
  assert.ok(ended && ended.burstBonus >= 250);
  assert.equal(s.novaState.phase, 'IDLE');
});

test('M24-1: ICE_SEALED bounces ordinary tap, shatters on CHARGE_DROP, and cracks 1 adjacent lid', () => {
  const s = createInitialState(505, 'desktop', 1280);
  resetRunState(s, 505);
  s.mode = 'PLAYING';
  const ice = { id: 1, type: 'ICE_SEALED', cx: 300, topY: 420, openW: 72, outerW: 88, rimForgiveness: 0, baseScore: 0, resolved: false, lidBroken: false };
  const adj = { id: 2, type: 'CLOSED_LID', cx: 480, topY: 420, openW: 72, outerW: 88, rimForgiveness: 0, baseScore: 0, resolved: false, lidBroken: false };
  s.chimneys = [ice, adj];

  // Ordinary tap bounces off (no life lost, combo reset)
  s.combo = 5;
  s.gifts = [{ id: 10, type: 'STANDARD_RED', x: 300, y: 418, prevX: 300, prevY: 400, vx: 0, vy: 320, radius: 14, rot: 0, vRot: 0, alive: true, bounced: false, chargeDrop: false }];
  updateGiftsAndCollisions(s, CONSTANTS.FIXED_DT);
  assert.equal(s.lives, 3);
  assert.equal(s.combo, 0);
  assert.equal(ice.lidBroken, false);
  assert.ok(s.events.some((e) => e.type === 'ICE_BOUNCE'));

  // CHARGE_DROP shatters ice + cracks adjacent lid
  s.events.length = 0;
  s.gifts = [{ id: 11, type: 'HEAVY_GOLD', x: 300, y: 418, prevX: 300, prevY: 400, vx: 0, vy: 450, radius: 16, rot: 0, vRot: 0, alive: true, bounced: false, chargeDrop: true }];
  updateGiftsAndCollisions(s, CONSTANTS.FIXED_DT);
  assert.equal(ice.lidBroken, true);
  assert.equal(adj.lidBroken, true);
  assert.ok(s.events.some((e) => e.type === 'ICE_SHATTER'));
  assert.equal(shouldSpawnIceSealed({ ...s, elapsedSec: 30, iceStreak: 2 }, { id: 'FESTIVAL_RUSH' }, false), false);
});

test('M24-2: SKY_FIREWORK enforces >=0.9s warn, caps at 1 in POLAR_SQUALL, and defuses for +20% Nova', () => {
  const s = createInitialState(606, 'desktop', 1280);
  resetRunState(s, 606);
  s.mode = 'PLAYING';
  s.elapsedSec = 20;
  s.weatherEvent = { id: 'POLAR_SQUALL', timer: 20, duration: 30 };
  const fw1 = spawnSkyFirework(s, { screenX: 400, y: 400, warnTimer: 0.4 });
  assert.ok(fw1 && fw1.warnTimer >= 0.9);
  assert.equal(spawnSkyFirework(s, { screenX: 600, y: 400 }), null);

  // Gift defuses firework and grants +20% Nova charge
  s.gifts = [{ id: 99, type: 'STANDARD_RED', x: fw1.x, y: fw1.y, radius: 14, alive: true }];
  updateSkyFireworks(s, CONSTANTS.FIXED_DT);
  assert.equal(s.skyFireworks.length, 0);
  assert.ok(s.novaCharge >= 20);
  assert.ok(s.events.some((e) => e.type === 'FIREWORK_DEFUSED'));
});

test('M24-3: 5 blessings, 3-pick draft, and 6s auto-pick first card', () => {
  assert.ok(BLESSING_ORDER.length >= 5);
  const s = createInitialState(707, 'desktop', 1280);
  resetRunState(s, 707);
  const draft = startBlessingDraft(s);
  assert.equal(draft.choices.length, 3);
  const firstId = draft.choices[0].id;
  stepBlessingDraft(s, 6.1);
  assert.equal(s.blessingDraft, null);
  assert.ok(s.blessings.includes(firstId));

  // Verify EMBER_SHIELD grants 1 combo-save shield
  applyBlessing(s, 'EMBER_SHIELD');
  assert.equal(s.blessingShield, 1);

  // Verify fx controller handles all new M23/M24 events without error
  const fx = createFxController(88);
  assert.doesNotThrow(() => {
    fx.stepFx([
      { type: 'WEATHER_START', id: 'CHIMNEY_RUSH' },
      { type: 'AURORA_NOVA' },
      { type: 'ICE_SHATTER', x: 300, y: 400, points: 120 },
      { type: 'FIREWORK_DEFUSED', x: 500, y: 380, points: 150 },
      { type: 'BANK_SHOT', x: 400, y: 400, points: 80 },
    ], s, 0.016);
  });
});
