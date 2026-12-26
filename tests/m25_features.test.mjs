import test from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState, resetRunState } from '../src/core.js';
import {
  MAPS,
  MAP_ORDER,
  getMapSpec,
  applyMapRules,
  stepSimulation,
  spawnCrownChimney,
  handleCrownHit,
  stepCrownChimney,
  triggerRelaySaveBell,
  ringRelaySaveBell,
  stepRelaySaveBell,
  applyMischiefSquall,
  ensureWorldAhead,
} from '../src/world/index.js';
import { tryPondSkip, getScoreMultiplier } from '../src/world/physics.js';
import { buildPostcardData } from '../src/render/postcard.js';

function makePlayingState(mapId = 'CEDAR_TOWN') {
  const s = createInitialState(20261225, 'desktop', 1280);
  resetRunState(s);
  s.mode = 'PLAYING';
  s.elapsedSec = 25;
  ensureWorldAhead(s);
  applyMapRules(s, mapId);
  return s;
}

test('M25-1: 3 Christmas town maps have distinct real gameplay rules', () => {
  assert.deepEqual(MAP_ORDER, ['CEDAR_TOWN', 'LIGHTHOUSE_BAY', 'ALPINE_VALLEY']);
  const cedar = getMapSpec('CEDAR_TOWN');
  const bay = getMapSpec('LIGHTHOUSE_BAY');
  const alpine = getMapSpec('ALPINE_VALLEY');

  assert.equal(bay.permanentSquall, true);
  assert.equal(bay.pondSkipMax, 4);
  assert.equal(bay.pondSkipScoreMult, 2);
  assert.equal(bay.hiddenGoldReveal, true);
  assert.ok(bay.lighthouseEvery < cedar.lighthouseEvery);

  assert.ok(alpine.chaletWeight > cedar.chaletWeight);
  assert.equal(alpine.bankShotScoreMult, 2);
  assert.equal(alpine.bankShotMaxBounces, 2);
  assert.ok(alpine.fireworkCadenceMult < cedar.fireworkCadenceMult);
  assert.ok(alpine.fireworkCap > cedar.fireworkCap);
  assert.ok(alpine.scrollSpeedMult > cedar.scrollSpeedMult);
  assert.ok(alpine.scoreMult > cedar.scoreMult);

  // Applying LIGHTHOUSE_BAY activates permanent POLAR_SQUALL
  const st = makePlayingState('LIGHTHOUSE_BAY');
  assert.equal(st.weatherEvent?.id, 'POLAR_SQUALL');
  assert.equal(st.weatherEvent?.permanent, true);

  // Pond skip gives double bonus on LIGHTHOUSE_BAY
  const vw = st.viewW || 1280;
  const cx = st.camX || 0;
  const span = Math.max(980, vw + 420);
  const pondX = vw + 180 - (((cx * 0.42) + 260) % span);
  const skip = tryPondSkip({ type: 'STANDARD_RED', x: cx + pondX, y: 646, vx: 140, radius: 14, skipCount: 0 }, st);
  assert.ok(skip, 'expected pond skip on LIGHTHOUSE_BAY');
  assert.equal(skip.points, 90); // 45 * 1 * 2
});

test('M25-2: Shared Crown Chimney triggers Double-Star ×3 in co-op and mischief squall in versus', () => {
  const coop = makePlayingState('CEDAR_TOWN');
  const ch = spawnCrownChimney(coop);
  assert.ok(ch && ch.isCrown);

  const first = handleCrownHit(coop, 'self', { coopMode: true, isVersus: false });
  assert.equal(first.kind, 'WAITING_PARTNER');

  // Within 2s window partner hits -> ×3 shared multiplier!
  stepCrownChimney(coop, 0.8);
  const second = handleCrownHit(coop, 'peer', { coopMode: true, isVersus: false });
  assert.equal(second.triggered, true);
  assert.equal(second.kind, 'DOUBLE_STAR_COMBO');
  assert.equal(coop.crownSharedMultTimer > 0, true);
  assert.ok(getScoreMultiplier(coop) >= 3);

  // Versus mode: peer hits first -> triggers prank mischief squall on us
  const vs = makePlayingState('CEDAR_TOWN');
  spawnCrownChimney(vs);
  const vsRes = handleCrownHit(vs, 'peer', { coopMode: false, isVersus: true });
  assert.equal(vsRes.triggered, true);
  assert.equal(vsRes.kind, 'VERSUS_PRANK');
  assert.ok(vs.mischiefSquallTimer > 0);
  assert.ok(vs.events.some((e) => e.type === 'MISCHIEF_SQUALL'));

  applyMischiefSquall(vs, 2.0);
  assert.ok(vs.mischiefSquallTimer >= 2.0);
});

test('M25-3: Relay Save Star Bell rescues partner within 3s and lights Star-Bridge arc', () => {
  const st = makePlayingState('CEDAR_TOWN');
  const rb = triggerRelaySaveBell(st);
  assert.ok(rb && rb.active);
  assert.equal(rb.duration, 3.0);

  const scoreBefore = st.score;
  const saved = ringRelaySaveBell(st);
  assert.equal(saved, true);
  assert.equal(st.relayBell.active, false);
  assert.ok(st.starBridgeArcTimer > 0);
  assert.ok(st.score > scoreBefore);
  assert.ok(st.events.some((e) => e.type === 'RELAY_SAVE_TRIGGERED'));

  // Expiry after 3s without ringing
  triggerRelaySaveBell(st);
  stepRelaySaveBell(st, 3.2);
  assert.equal(st.relayBell.active, false);
  assert.ok(st.events.some((e) => e.type === 'RELAY_BELL_EXPIRED'));
});

test('M25-4: Dawn Postcard includes Town Postmark stamp and up to 3 wax-seal blessing badges', () => {
  const st = makePlayingState('ALPINE_VALLEY');
  st.score = 3200;
  st.blessings = ['TWIN_BOUNCE', 'ICE_HAMMER', 'AURORA_BATTERY', 'EMBER_SHIELD'];
  const data = buildPostcardData(st, { dawnComplete: true });

  assert.equal(data.mapId, 'ALPINE_VALLEY');
  assert.equal(data.mapPostmark, MAPS.ALPINE_VALLEY.postmark);
  assert.equal(data.mapStampChar, MAPS.ALPINE_VALLEY.stampChar);
  assert.equal(data.blessingBadges.length, 3);
  assert.deepEqual(
    data.blessingBadges.map((b) => b.id),
    ['TWIN_BOUNCE', 'ICE_HAMMER', 'AURORA_BATTERY']
  );
});

test('M25-5: Desktop title sleigh cruises cleanly below 「星芒雪夜」 title zone', () => {
  const st = createInitialState(20261225, 'desktop', 1280);
  stepSimulation(st, {}, 1 / 60);
  assert.ok(st.sleigh.y >= 210, `expected sleigh.y >= 210 on title, got ${st.sleigh.y}`);
  assert.ok(st.sleigh.screenX >= st.viewW * 0.55, `expected sleigh on right side, got ${st.sleigh.screenX}`);
});
