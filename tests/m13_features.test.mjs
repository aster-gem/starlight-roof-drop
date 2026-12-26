import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONSTANTS,
  LIVERY_ORDER,
  sanitizeLiveryId,
  computeLiveryUnlocks,
  loadLiveryData,
  saveLiveryData,
  createInitialState,
  resetRunState,
} from '../src/core.js';
import {
  spawnEchoGift,
  updateEchoGifts,
  chargeStarBridge,
  stepSimulation,
  ensureWorldAhead,
} from '../src/world/index.js';
import { sanitizeRemotePacket } from '../src/net/room.js';

test('sanitizeRemotePacket allows ECHO_BOUNCE / ECHO_CATCH and sanitizes livery & bounds', () => {
  const bounce = sanitizeRemotePacket({
    type: 'event',
    seed: 20261225,
    id: 'peer1',
    eventType: 'ECHO_BOUNCE',
    x: 420,
    y: 520,
    screenX: 420,
    vx: 9999,
    vy: -9999,
    echoId: 'g-17',
    points: 0,
  });
  assert.ok(bounce, 'ECHO_BOUNCE should pass sanitization');
  assert.equal(bounce.eventType, 'ECHO_BOUNCE');
  assert.equal(bounce.screenX, 420);
  assert.ok(bounce.vx <= 1200, `vx should be clamped, got ${bounce.vx}`);
  assert.ok(bounce.vy >= -1200, `vy should be clamped, got ${bounce.vy}`);

  const badBounce = sanitizeRemotePacket({
    type: 'event',
    seed: 20261225,
    id: 'peer1',
    eventType: 'ECHO_BOUNCE',
    x: Number.NaN,
    y: 520,
  });
  assert.equal(badBounce, null, 'NaN coordinate should be rejected');

  const catchPkt = sanitizeRemotePacket({
    type: 'event',
    seed: 20261225,
    id: 'peer1',
    eventType: 'ECHO_CATCH',
    x: 310,
    y: 160,
    points: 150,
  });
  assert.ok(catchPkt);
  assert.equal(catchPkt.eventType, 'ECHO_CATCH');
  assert.equal(catchPkt.points, 150);

  const stateValid = sanitizeRemotePacket({
    type: 'state',
    seed: 20261225,
    id: 'peer1',
    screenX: 300,
    y: 150,
    vx: 0,
    vy: 0,
    scarfAngle: 0,
    score: 500,
    combo: 2,
    lives: 3,
    livery: 'VELVET_BERRY',
  });
  assert.ok(stateValid);
  assert.equal(stateValid.livery, 'VELVET_BERRY');

  const stateInvalid = sanitizeRemotePacket({
    type: 'state',
    seed: 20261225,
    id: 'peer1',
    screenX: 300,
    y: 150,
    vx: 0,
    vy: 0,
    scarfAngle: 0,
    score: 500,
    combo: 2,
    lives: 3,
    livery: 'HACKED_SKIN',
  });
  assert.ok(stateInvalid);
  assert.equal(stateInvalid.livery, 'CLASSIC');
});

test('spawnEchoGift and updateEchoGifts handle catch radius, +150 pts, +1 bridge charge, and AURORA_NOVA at 5/5', () => {
  const state = createInitialState(1337, 'desktop', 1280);
  state.mode = 'PLAYING';
  state.sleigh.screenX = 400;
  state.sleigh.y = 148;
  state.bridgeCharge = 0;

  // Solo mode safety: empty echoGifts emits nothing
  state.events.length = 0;
  updateEchoGifts(state, 0.016, (amt) => chargeStarBridge(state, amt));
  assert.equal(state.events.length, 0);
  assert.equal(state.score, 0);

  // Far gift should not be caught
  state.events.length = 0;
  spawnEchoGift(state, { screenX: 400 + CONSTANTS.ECHO_CATCH_RADIUS + 40, y: 148, vx: 0, vy: 0, echoId: 'far-1' });
  updateEchoGifts(state, 0.016, (amt) => chargeStarBridge(state, amt));
  assert.equal(state.events.length, 0);
  assert.equal(state.echoGifts.length, 1);

  // Reset and test direct catch
  resetRunState(state, 1337);
  state.mode = 'PLAYING';
  state.sleigh.screenX = 400;
  state.sleigh.y = 148;
  state.bridgeCharge = 2;
  state.events.length = 0;

  spawnEchoGift(state, { screenX: 420, y: 156, vx: 0, vy: 0, echoId: 'near-1' });
  updateEchoGifts(state, 0.016, (amt) => chargeStarBridge(state, amt));
  const caughtEvents = state.events.filter((e) => e.type === 'ECHO_CATCH');
  assert.equal(caughtEvents.length, 1);
  assert.equal(caughtEvents[0].points, 150);
  assert.equal(caughtEvents[0].novaTriggered, false);
  assert.equal(state.score, 150);
  assert.equal(state.bridgeCharge, 3);
  assert.equal(state.echoGifts.length, 0);

  // Catch at 4/5 triggers AURORA_NOVA
  state.bridgeCharge = 4;
  state.events.length = 0;
  spawnEchoGift(state, { screenX: 405, y: 148, vx: 0, vy: 0, echoId: 'nova-1' });
  updateEchoGifts(state, 0.016, (amt) => chargeStarBridge(state, amt));
  const novaEvents = state.events.filter((e) => e.type === 'ECHO_CATCH');
  assert.equal(novaEvents.length, 1);
  assert.equal(novaEvents[0].novaTriggered, true);
  assert.equal(state.score, 300);
  assert.equal(state.bridgeCharge, 0);
});

test('keepsake livery unlocks and safe localStorage fallback', () => {
  assert.equal(sanitizeLiveryId('STARLIGHT_GOLD'), 'STARLIGHT_GOLD');
  assert.equal(sanitizeLiveryId('UNKNOWN'), 'CLASSIC');

  let unlocked = computeLiveryUnlocks([], {});
  assert.deepEqual(unlocked, ['CLASSIC']);

  unlocked = computeLiveryUnlocks(unlocked, { dawnComplete: true });
  assert.ok(unlocked.includes('STARLIGHT_GOLD'));
  assert.ok(!unlocked.includes('FROST_MINT_REINDEER'));
  assert.ok(!unlocked.includes('VELVET_BERRY'));

  unlocked = computeLiveryUnlocks(unlocked, { bellsRung: 4, lanternsRung: 6 });
  assert.ok(unlocked.includes('FROST_MINT_REINDEER'));

  unlocked = computeLiveryUnlocks(unlocked, { dailyCompleted: true });
  assert.deepEqual(new Set(unlocked), new Set(LIVERY_ORDER));

  // Safe fallback when global localStorage is undefined (headless Node)
  const loaded = loadLiveryData();
  assert.equal(loaded.selected, 'CLASSIC');
  assert.ok(loaded.unlocked.includes('CLASSIC'));
  assert.doesNotThrow(() => saveLiveryData(loaded));
});

test('simulation remains strictly deterministic after M13 additions', () => {
  function runShort(seed) {
    const st = createInitialState(seed, 'desktop', 1280);
    st.mode = 'PLAYING';
    ensureWorldAhead(st);
    const input = { moveX: 0.4, dropPressed: false, dropReleased: false, dropHeld: false, heavyInstant: false };
    for (let i = 0; i < 120; i++) {
      stepSimulation(st, input, CONSTANTS.FIXED_DT);
    }
    return {
      camX: st.camX,
      sx: st.sleigh.screenX,
      score: st.score,
      chimneys: st.chimneys.map((c) => `${c.cx}:${c.type}`).slice(0, 6),
    };
  }
  assert.deepEqual(runShort(20261225), runShort(20261225));
});
