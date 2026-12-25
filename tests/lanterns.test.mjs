/**
 * tests/lanterns.test.mjs — Unit tests for M9 Upper-Sky Starlight Lanterns & Wishing Bells
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONSTANTS,
  createInitialState,
  resetRunState,
} from '../src/core.js';
import {
  stepSimulation,
  spawnLanternIfRoom,
} from '../src/world/index.js';
import { spawnGift } from '../src/world/physics.js';

function makePlayingState(seed = 20261225) {
  const s = createInitialState(seed, 'desktop', 1280);
  resetRunState(s, seed);
  s.mode = 'PLAYING';
  s.windAccel = 0;
  s.windTarget = 0;
  s.sleigh.vx = 0;
  s.chimneys = [];
  s.houses = [];
  s.lanterns = [];
  return s;
}

test('Sky-lane invariant: spawned lanterns always satisfy 210 <= y <= 325 and visible cap <= 2', () => {
  const s = makePlayingState(424242);
  // Keep stepping simulation and checking every spawned lantern stays strictly in lane & capped
  for (let i = 0; i < 600; i++) {
    stepSimulation(s, { moveX: 0 }, CONSTANTS.FIXED_DT);
    for (const l of s.lanterns) {
      assert.ok(
        l.y >= CONSTANTS.LANTERN_MIN_Y && l.y <= CONSTANTS.LANTERN_MAX_Y,
        `Lantern y=${l.y} out of [${CONSTANTS.LANTERN_MIN_Y}, ${CONSTANTS.LANTERN_MAX_Y}]`,
      );
      assert.equal(CONSTANTS.LANTERN_MIN_Y, 210);
      assert.equal(CONSTANTS.LANTERN_MAX_Y, 325);
    }
    const left = s.camX - 40;
    const right = s.camX + s.viewW + 180;
    const visibleUnhit = s.lanterns.filter((l) => !l.hit && l.x >= left && l.x <= right);
    assert.ok(
      visibleUnhit.length <= 2,
      `Expected <= 2 visible lanterns, saw ${visibleUnhit.length}`,
    );
  }
});

test('STARLIGHT_LANTERN awards +60 pts, +1 Fever pip, and dampens vxRel', () => {
  const s = makePlayingState(101);
  // Prevent natural world spawning during this isolated collision test
  s.lastChimneyX = s.camX + 4000;
  s.chimneys = [{
    id: 9001, type: 'WIDE', cx: s.camX + 4000, topY: 460, baseY: 560,
    openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100,
    resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0,
  }, {
    id: 9002, type: 'WIDE', cx: s.camX + 4300, topY: 460, baseY: 560,
    openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100,
    resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0,
  }, {
    id: 9003, type: 'WIDE', cx: s.camX + 4600, topY: 460, baseY: 560,
    openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100,
    resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0,
  }, {
    id: 9004, type: 'WIDE', cx: s.camX + 4900, topY: 460, baseY: 560,
    openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100,
    resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0,
  }];

  const l = spawnLanternIfRoom(s, 'STARLIGHT_LANTERN', s.sleigh.worldX + 20, 225);
  assert.ok(l, 'Expected lantern to spawn');
  const g = spawnGift(s, 'STANDARD_RED');
  g.x = l.x;
  g.y = l.y - 10;
  g.prevX = g.x;
  g.prevY = g.y - 5;
  const initialVxRel = 200;
  g.vx = s.scrollSpeed + initialVxRel;

  const scoreBefore = s.score;
  const pipsBefore = s.feverPips;
  const events = stepSimulation(s, { moveX: 0 }, CONSTANTS.FIXED_DT);

  assert.equal(l.hit, true);
  assert.equal(s.score, scoreBefore + 60);
  assert.equal(s.feverPips, pipsBefore + 1);
  assert.ok(events.some((e) => e.type === 'LANTERN_RUNG'), 'Expected LANTERN_RUNG event');
  const vxRelAfter = g.vx - s.scrollSpeed;
  assert.ok(
    Math.abs(vxRelAfter) < initialVxRel * 0.6,
    `Expected vxRel dampened (< ${initialVxRel * 0.6}), got ${vxRelAfter}`,
  );
});

test('WISHING_BELL nudges STANDARD_RED toward nearest open chimney below', () => {
  const s = makePlayingState(202);
  s.lastChimneyX = s.camX + 4000;
  const targetChimneyX = s.sleigh.worldX + 120;
  s.chimneys = [
    {
      id: 8001, type: 'STANDARD', cx: targetChimneyX, topY: 460, baseY: 560,
      openW: 54, outerW: 70, rimForgiveness: 12, baseScore: 100,
      resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0,
    },
    { id: 8002, type: 'WIDE', cx: s.camX + 4100, topY: 460, baseY: 560, openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100, resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0 },
    { id: 8003, type: 'WIDE', cx: s.camX + 4400, topY: 460, baseY: 560, openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100, resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0 },
    { id: 8004, type: 'WIDE', cx: s.camX + 4700, topY: 460, baseY: 560, openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100, resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0 },
  ];

  const l = spawnLanternIfRoom(s, 'WISHING_BELL', s.sleigh.worldX + 20, 240);
  const g = spawnGift(s, 'STANDARD_RED');
  g.x = l.x;
  g.y = l.y - 6;
  g.prevX = g.x;
  g.prevY = g.y - 4;
  g.vx = s.scrollSpeed;

  const events = stepSimulation(s, { moveX: 0 }, CONSTANTS.FIXED_DT);
  const ev = events.find((e) => e.type === 'BELL_RUNG');
  assert.ok(ev, 'Expected BELL_RUNG event');
  assert.equal(ev.nudged, true);
  assert.equal(s.score, 60);
  assert.ok(g.vx > s.scrollSpeed + 20, `Expected positive nudge toward chimney right, got vx=${g.vx} vs scroll=${s.scrollSpeed}`);
});

test('WISHING_BELL hit by HEAVY_GOLD shatters with +120 pts, 35ms hitstop, and straight pierce', () => {
  const s = makePlayingState(303);
  s.lastChimneyX = s.camX + 4000;
  s.chimneys = [
    { id: 7001, type: 'WIDE', cx: s.camX + 4000, topY: 460, baseY: 560, openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100, resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0 },
    { id: 7002, type: 'WIDE', cx: s.camX + 4300, topY: 460, baseY: 560, openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100, resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0 },
    { id: 7003, type: 'WIDE', cx: s.camX + 4600, topY: 460, baseY: 560, openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100, resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0 },
    { id: 7004, type: 'WIDE', cx: s.camX + 4900, topY: 460, baseY: 560, openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100, resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0 },
  ];

  const l = spawnLanternIfRoom(s, 'WISHING_BELL', s.sleigh.worldX + 20, 240);
  const g = spawnGift(s, 'HEAVY_GOLD');
  g.x = l.x;
  g.y = l.y - 4;
  g.prevX = g.x;
  g.prevY = g.y - 4;
  g.vx = s.scrollSpeed + 140;

  const events = stepSimulation(s, { moveX: 0 }, CONSTANTS.FIXED_DT);
  assert.ok(events.some((e) => e.type === 'BELL_SHATTER_RING'), 'Expected BELL_SHATTER_RING event');
  assert.equal(l.shattered, true);
  assert.equal(s.score, 120);
  assert.equal(s.hitstopTimer, 0.035);
  assert.equal(g.vx, s.scrollSpeed, 'HEAVY_GOLD should pierce straight down un-deflected');
});

test('Missing a lantern or bell never breaks combo or costs a life', () => {
  const s = makePlayingState(404);
  s.combo = 5;
  s.lives = 3;
  s.lastChimneyX = s.camX + 4000;
  s.chimneys = [
    { id: 6001, type: 'WIDE', cx: s.camX + 4000, topY: 460, baseY: 560, openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100, resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0 },
    { id: 6002, type: 'WIDE', cx: s.camX + 4300, topY: 460, baseY: 560, openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100, resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0 },
    { id: 6003, type: 'WIDE', cx: s.camX + 4600, topY: 460, baseY: 560, openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100, resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0 },
    { id: 6004, type: 'WIDE', cx: s.camX + 4900, topY: 460, baseY: 560, openW: 80, outerW: 96, rimForgiveness: 16, baseScore: 100, resolved: false, missed: false, lidBroken: false, glowTimer: 0, bounceTimer: 0, urgencyPhase: 0 },
  ];

  // Spawn behind cullX so pruning removes it as "missed"
  spawnLanternIfRoom(s, 'STARLIGHT_LANTERN', s.camX - 500, 250);
  spawnLanternIfRoom(s, 'WISHING_BELL', s.camX - 600, 280);
  stepSimulation(s, { moveX: 0 }, CONSTANTS.FIXED_DT);

  assert.equal(s.combo, 5);
  assert.equal(s.lives, 3);
  assert.equal(s.lanterns.length, 0);
});

test('Lantern spawning is strictly deterministic for a fixed seed', () => {
  const run = () => {
    const s = makePlayingState(987654);
    const seen = [];
    for (let i = 0; i < 360; i++) {
      stepSimulation(s, { moveX: 0 }, CONSTANTS.FIXED_DT);
      for (const l of s.lanterns) {
        if (!seen.some((item) => item.id === l.id)) {
          seen.push({ id: l.id, type: l.type, x: Math.round(l.x * 100), baseY: Math.round(l.baseY * 100) });
        }
      }
    }
    return seen;
  };
  assert.deepEqual(run(), run());
});
