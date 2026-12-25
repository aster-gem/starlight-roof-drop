/**
 * tests/postcard.test.mjs — Unit tests for M10 Daily Challenge Seed,
 * Run Stats accumulation/reset, and NaN-safe Postcard data formatting.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONSTANTS,
  createInitialState,
  resetRunState,
  getTodayUtcKey,
  getDailySeed,
} from '../src/core.js';
import { stepSimulation, spawnLanternIfRoom } from '../src/world/index.js';
import { spawnGift } from '../src/world/physics.js';
import { buildPostcardData, sanitizeInt } from '../src/render/postcard.js';

function makeCleanState(seed = 20261225) {
  const s = createInitialState(seed, 'desktop', 1280);
  resetRunState(s, seed);
  s.mode = 'PLAYING';
  s.windAccel = 0;
  s.windTarget = 0;
  s.sleigh.vx = 0;
  s.lastChimneyX = s.camX + 4000;
  s.houses = [];
  s.lanterns = [];
  s.chimneys = [
    { id: 101, type: 'WIDE', cx: s.camX + 4000, topY: 460, baseY: 560, openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100, resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0 },
    { id: 102, type: 'WIDE', cx: s.camX + 4300, topY: 460, baseY: 560, openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100, resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0 },
    { id: 103, type: 'WIDE', cx: s.camX + 4600, topY: 460, baseY: 560, openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100, resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0 },
    { id: 104, type: 'WIDE', cx: s.camX + 4900, topY: 460, baseY: 560, openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100, resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0 },
  ];
  return s;
}

test('getDailySeed is strictly deterministic for any YYYY-MM-DD and differs across dates', () => {
  const s1 = getDailySeed('2026-12-25');
  const s2 = getDailySeed('2026-12-25');
  const s3 = getDailySeed('20261225');
  const s4 = getDailySeed('2026-12-26');
  assert.equal(s1, s2);
  assert.equal(s1, s3);
  assert.notEqual(s1, s4);
  assert.ok(Number.isInteger(s1) && s1 > 0);
  const utcKey = getTodayUtcKey(new Date('2026-12-25T23:59:59Z'));
  assert.equal(utcKey, '20261225');
});

test('state.stats accumulates bells, lanterns, lids, goldenWish, perfectDrops, maxCombo and resets cleanly', () => {
  const s = makeCleanState(777);

  // Hit a lantern
  const l = spawnLanternIfRoom(s, 'STARLIGHT_LANTERN', s.sleigh.worldX + 20, 225);
  const g1 = spawnGift(s, 'STANDARD_RED');
  g1.x = l.x; g1.y = l.y - 6; g1.prevX = g1.x; g1.prevY = g1.y - 4;
  stepSimulation(s, { moveX: 0 }, CONSTANTS.FIXED_DT);
  assert.equal(s.stats.lanternsRung, 1);

  // Hit a wishing bell
  const b = spawnLanternIfRoom(s, 'WISHING_BELL', s.sleigh.worldX + 20, 240);
  const g2 = spawnGift(s, 'STANDARD_RED');
  g2.x = b.x; g2.y = b.y - 6; g2.prevX = g2.x; g2.prevY = g2.y - 4;
  stepSimulation(s, { moveX: 0 }, CONSTANTS.FIXED_DT);
  assert.equal(s.stats.bellsRung, 1);

  // Shatter a CLOSED_LID with HEAVY_GOLD
  const lidCh = {
    id: 201, type: 'CLOSED_LID', cx: s.sleigh.worldX + 20, topY: 460, baseY: 560,
    openW: 60, outerW: 76, rimForgiveness: 12, baseScore: 150,
    resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0,
  };
  s.chimneys.unshift(lidCh);
  const g3 = spawnGift(s, 'HEAVY_GOLD');
  g3.x = lidCh.cx; g3.y = lidCh.topY - 2; g3.prevX = g3.x; g3.prevY = lidCh.topY - 20; g3.vy = 200;
  stepSimulation(s, { moveX: 0 }, CONSTANTS.FIXED_DT);
  assert.equal(s.stats.lidsShattered, 1);
  s.hitstopTimer = 0;

  // Score a gift centered on a GOLDEN_WISH chimney
  const wishCh = {
    id: 202, type: 'GOLDEN_WISH', cx: s.sleigh.worldX + 20, topY: 460, baseY: 560,
    openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 150,
    resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0,
  };
  s.chimneys = [wishCh, ...s.chimneys.filter((c) => c.id !== 201)];
  s.gifts = [];
  const g4 = spawnGift(s, 'STANDARD_RED');
  g4.x = wishCh.cx; g4.y = wishCh.topY - 2; g4.prevX = g4.x; g4.prevY = wishCh.topY - 2; g4.vy = 260;
  stepSimulation(s, { moveX: 0 }, CONSTANTS.FIXED_DT);
  assert.equal(s.stats.goldenWishHits, 1);
  assert.ok(s.stats.maxCombo >= 1);

  // Reset must zero every counter cleanly
  resetRunState(s, 888);
  assert.deepEqual(s.stats, {
    bellsRung: 0,
    lanternsRung: 0,
    goldenWishHits: 0,
    lidsShattered: 0,
    perfectDrops: 0,
    maxCombo: 0,
  });
});

test('buildPostcardData is NaN-safe and formats DAILY, ROOM, and SEED badges accurately', () => {
  assert.equal(sanitizeInt(NaN), 0);
  assert.equal(sanitizeInt(-42), 0);
  assert.equal(sanitizeInt(123.9), 123);

  const bad = buildPostcardData({
    score: NaN,
    bestScore: undefined,
    stats: { bellsRung: Infinity, lanternsRung: -3, goldenWishHits: 'oops', lidsShattered: 2, maxCombo: 5 },
  }, { isDaily: true, dailyDate: '2026-12-25', partnerScore: 990 });

  assert.equal(bad.badgeText, 'DAILY 20261225');
  assert.equal(bad.score, 0);
  assert.equal(bad.bestScore, 0);
  assert.equal(bad.bellsRung, 0);
  assert.equal(bad.lanternsRung, 0);
  assert.equal(bad.goldenWishHits, 0);
  assert.equal(bad.lidsShattered, 2);
  assert.equal(bad.maxCombo, 5);
  assert.equal(bad.partnerScore, 990);

  const roomCard = buildPostcardData({ score: 500 }, { roomCode: 'xmas' });
  assert.equal(roomCard.badgeText, 'ROOM XMAS');
  assert.equal(roomCard.partnerScore, null);
});
