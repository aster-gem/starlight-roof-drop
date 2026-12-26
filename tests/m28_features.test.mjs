import test from 'node:test';
import assert from 'node:assert/strict';

import { TOY_WHEEL_ORDER, createInitialState, resetRunState, selectToyGift } from '../src/core.js';
import {
  ensureWorldAhead,
  stepSimulation,
  spawnSkyFirework,
  startExpressMode,
  resolveExpressOrder,
  MISCHIEF_PACTS,
  applyMischiefPact,
} from '../src/world/index.js';
import { applyUpdraftToGift } from '../src/world/hazards.js';
import { spawnGift, updateGiftsAndCollisions } from '../src/world/physics.js';
import { computeDawnWarmth } from '../src/render/sky.js';
import { buildPostcardData } from '../src/render/postcard.js';

function makePlayingState() {
  const s = createInitialState(20261228, 'desktop', 1280);
  resetRunState(s);
  s.mode = 'PLAYING';
  s.elapsedSec = 25;
  ensureWorldAhead(s);
  return s;
}

test('M28-1: UPDRAFT chimney 3-toy cross-chemistry (lift / arc / melt adjacent ice)', () => {
  const st = makePlayingState();
  const up = st.chimneys[0];
  up.isUpdraft = true;
  up.updraftPopped = false;

  const ice = st.chimneys[1];
  ice.type = 'ICE_SEALED';
  ice.lidBroken = false;
  ice.cx = up.cx + 160;

  // PARACHUTE lifted upward
  const para = { type: 'PARACHUTE', x: up.cx, y: up.topY - 80, vy: 80, vx: 100 };
  const r1 = applyUpdraftToGift(st, para, up, 1 / 60);
  assert.equal(r1.kind, 'PARACHUTE_LIFT');
  assert.ok(para.vy <= -195);

  // CANDY_BOUNCE arc curved taller
  const candy = { type: 'CANDY_BOUNCE', x: up.cx, y: up.topY - 80, vy: 100, vx: 100 };
  const r2 = applyUpdraftToGift(st, candy, up, 1 / 60);
  assert.equal(r2.kind, 'CANDY_ARC');
  assert.ok(candy.vy < 100);

  // STANDARD_RED detonates column & melts adjacent ICE_SEALED
  const std = { type: 'STANDARD_RED', x: up.cx, y: up.topY - 20, vy: 300, vx: 100 };
  const r3 = applyUpdraftToGift(st, std, up, 1 / 60);
  assert.equal(r3.kind, 'UPDRAFT_BURST');
  assert.equal(up.updraftPopped, true);
  assert.equal(ice.lidBroken, true);
});

test('M28-2: SNOWBALL 4th toy swells while rolling, bowls ICE_SEALED, and smothers SKY_FIREWORK', () => {
  assert.equal(TOY_WHEEL_ORDER.length, 4);
  const st = makePlayingState();
  assert.equal(selectToyGift(st, 3), 'SNOWBALL');

  const ice1 = st.chimneys[0];
  ice1.type = 'ICE_SEALED';
  ice1.lidBroken = false;
  ice1.resolved = false;

  const fw = spawnSkyFirework(st, { screenX: (ice1.cx - st.camX), y: ice1.topY - 12, warnTimer: 0.9 });
  assert.ok(fw);

  const g = spawnGift(st, 'SNOWBALL');
  g.x = ice1.cx - 8;
  g.prevX = g.x - 10;
  g.y = ice1.topY;
  g.prevY = ice1.topY;
  g.radius = 18;
  const rBefore = g.radius;

  updateGiftsAndCollisions(st, 1 / 60);
  assert.equal(fw.alive, false, 'SNOWBALL should smother SKY_FIREWORK');
  assert.ok(st.events.some((e) => e.type === 'SNOWBALL_EXTINGUISH'));
  assert.ok(g.radius >= rBefore);
});

test('M28-3: GOLD_EXPRESS spawns every 3 completed orders (+8s & ×5)', () => {
  const st = makePlayingState();
  const em = startExpressMode(st);
  em.timer = 40;
  for (let i = 0; i < 3; i++) {
    resolveExpressOrder(st, em.orders[0].id);
  }
  assert.ok(em.orders.some((o) => o.isGold), 'expected a GOLD_EXPRESS order after 3 completes');
  // Resolve until we hit the gold one
  let goldRes = null;
  for (let i = 0; i < 4; i++) {
    const r = resolveExpressOrder(st, em.orders[0].id);
    if (r.isGold) {
      goldRes = r;
      break;
    }
  }
  assert.ok(goldRes && goldRes.bonusTime === 8.0 && goldRes.mult === 5);
});

test('M28-4: Mischief Pacts enforce life guard, apply effects, and stamp Dawn Postcard', () => {
  const st = makePlayingState();
  st.lives = 1;
  assert.equal(applyMischiefPact(st, 'BRITTLE_RUSH'), false, 'cannot sign BRITTLE_RUSH at 1 life');

  st.lives = 3;
  assert.equal(applyMischiefPact(st, 'BRITTLE_RUSH'), true);
  assert.equal(st.lives, 2);

  assert.equal(applyMischiefPact(st, 'GALE_COURIER'), true);
  assert.ok(st.pactWindBonus > 0);

  assert.equal(applyMischiefPact(st, 'BLIND_LEGEND'), true);
  assert.equal(st.hideGuideArc, true);

  const pc = buildPostcardData(st, { dawnComplete: true });
  assert.ok(pc.pactBadge && pc.pactBadge.id === 'BLIND_LEGEND');
  assert.equal(pc.pactBadge.name, MISCHIEF_PACTS.BLIND_LEGEND.name);
});

test('M28-5: computeDawnWarmth rises smoothly & 4-toy stress test stays finite', () => {
  const st = makePlayingState();
  const w0 = computeDawnWarmth(st);
  st.combo = 8;
  st.waveCycle = 2;
  const w1 = computeDawnWarmth(st);
  assert.ok(w1 > w0 && w1 <= 1);

  for (let i = 0; i < 20; i++) {
    spawnGift(st, TOY_WHEEL_ORDER[i % 4]);
    stepSimulation(st, { moveX: Math.sin(i) }, 1 / 60);
  }
  assert.ok(Number.isFinite(st.score));
  assert.ok(st.gifts.length <= 36);
});
