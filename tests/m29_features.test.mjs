import test from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState, resetRunState } from '../src/core.js';
import {
  AIM_DEADZONE,
  computeSlingshotLaunch,
  predictSlingshotArc,
  triggerBulletCam,
  stepBulletCam,
  PUZZLE_LEVELS,
  computePuzzleStars,
  loadPuzzleLevel,
  rewindPuzzleLevel,
  consumePuzzleAmmo,
  checkPuzzleStatus,
} from '../src/world/index.js';
import { buildPostcardData } from '../src/render/postcard.js';

function makeState() {
  const s = createInitialState(20261229, 'desktop', 1280);
  resetRunState(s);
  s.mode = 'PLAYING';
  return s;
}

test('M29-1: Slingshot Aim Throw deadzone, clamped launch vector & trajectory prediction', () => {
  const tap = computeSlingshotLaunch(6, 8);
  assert.equal(tap.isTap, true);
  assert.equal(tap.active, false);

  const shot = computeSlingshotLaunch(-90, 50);
  assert.equal(shot.isTap, false);
  assert.equal(shot.active, true);
  assert.ok(shot.vx > 0 && shot.vy < 0); // launched forward-upward opposite pull

  const maxShot = computeSlingshotLaunch(-999, 999);
  assert.ok(Math.abs(maxShot.vx) <= 520 && Math.abs(maxShot.vy) <= 460);

  const st = makeState();
  const pred = predictSlingshotArc(st, 'CANDY_BOUNCE', shot.vx, shot.vy, 40);
  assert.ok(pred.points.length > 5);
  assert.ok(Number.isFinite(pred.impactX) && Number.isFinite(pred.impactY));
  assert.ok(AIM_DEADZONE === 18);
});

test('M29-2: Trick-Shot Bullet Cam runs 0.16s at 0.35x slow-motion and recovers cleanly', () => {
  const st = makeState();
  triggerBulletCam(st);
  assert.equal(st.bulletCamTimer, 0.16);
  assert.equal(stepBulletCam(st, 0.05), 0.35);
  assert.equal(stepBulletCam(st, 0.20), 1.0);
  assert.equal(st.bulletCamTimer, 0);
});

test('M29-3: All 6 Puzzle Drop levels load deterministically, award 1-3 stars & postcard seal', () => {
  assert.equal(PUZZLE_LEVELS.length, 6);
  const st = makeState();
  for (let i = 0; i < PUZZLE_LEVELS.length; i++) {
    const p = loadPuzzleLevel(st, i);
    assert.ok(p && p.levelId === i + 1);
    assert.ok(p.ammo.length >= 2);
    assert.ok(p.targetsRemaining >= 1);
  }
  assert.equal(computePuzzleStars(2), 3);
  assert.equal(computePuzzleStars(1), 2);
  assert.equal(computePuzzleStars(0), 1);

  loadPuzzleLevel(st, 0);
  consumePuzzleAmmo(st);
  st.chimneys.forEach((c) => { if (c.isPuzzleTarget) c.resolved = true; });
  assert.equal(checkPuzzleStatus(st), 'CLEARED');
  assert.equal(st.puzzle.stars, 2);
  assert.equal(st.puzzleMaster, true);

  const pc = buildPostcardData(st, { dawnComplete: true });
  assert.equal(pc.puzzleMaster, true);
});

test('M29-4: Rewind stress test — 20 consecutive instant rewinds with zero leaks', () => {
  const st = makeState();
  loadPuzzleLevel(st, 5);
  const baseTargets = st.puzzle.targetsRemaining;
  const baseAmmo = st.puzzle.ammo.length;

  for (let r = 0; r < 20; r++) {
    consumePuzzleAmmo(st);
    const rew = rewindPuzzleLevel(st);
    assert.equal(rew.ammo.length, baseAmmo);
    assert.equal(rew.targetsRemaining, baseTargets);
    assert.equal(st.gifts.length, 0);
    assert.equal(rew.rewindFlash, 0.15);
  }
});
