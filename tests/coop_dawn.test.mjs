import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONSTANTS,
  createInitialState,
  resetRunState,
} from '../src/core.js';
import {
  stepSimulation,
  chargeStarBridge,
  triggerAuroraNova,
  enterEndlessMode,
  ensureWorldAhead,
} from '../src/world/index.js';
import { sanitizeRemotePacket } from '../src/net/room.js';
import { buildPostcardData } from '../src/render/postcard.js';

test('M11 1. bridgeCharge increments cleanly, clamps at 5, emits AURORA_NOVA, and resets to 0', () => {
  const state = createInitialState(12345, 'desktop', 1280);
  state.mode = 'PLAYING';
  assert.equal(state.bridgeCharge, 0);

  for (let i = 1; i <= 4; i++) {
    const res = chargeStarBridge(state, 1);
    assert.equal(res.novaTriggered, false);
    assert.equal(state.bridgeCharge, i);
  }

  // 5th charge (or overflow charge) clamps at 5, emits AURORA_NOVA, resets to 0
  state.events.length = 0;
  const finalRes = chargeStarBridge(state, 3);
  assert.equal(finalRes.novaTriggered, true);
  assert.equal(state.bridgeCharge, 0);
  assert.ok(state.events.some((e) => e.type === 'AURORA_NOVA'));
  assert.equal(state.auroraNovaTimer, CONSTANTS.AURORA_NOVA_DURATION);
});

test('M11 2. AURORA_NOVA opens active CLOSED_LID chimneys without losing a life and reverts after 4.0 s', () => {
  const state = createInitialState(4242, 'desktop', 1280);
  state.mode = 'PLAYING';
  state.camX = 0;
  state.lives = 2;

  const lidChimney = {
    id: 99,
    type: 'CLOSED_LID',
    cx: 480,
    topY: 460,
    baseY: 648,
    openW: 72,
    outerW: 88,
    rimForgiveness: 0,
    baseScore: 0,
    resolved: false,
    missed: false,
    lidBroken: false,
    glowTimer: 0,
    bounceTimer: 0,
    urgencyPhase: 0,
  };
  state.chimneys.push(lidChimney);

  const opened = triggerAuroraNova(state);
  assert.equal(opened, 1);
  assert.equal(state.lives, 2); // Never loses a life!
  assert.equal(lidChimney.type, 'GOLDEN_WISH');
  assert.equal(lidChimney.lidBroken, true);
  assert.equal(lidChimney.auroraOpened, true);
  assert.equal(lidChimney.auroraTimer, CONSTANTS.AURORA_NOVA_DURATION);

  // Advance just past 4.0 s so unresolved chimney reverts cleanly to CLOSED_LID
  const dt = CONSTANTS.FIXED_DT;
  const steps = Math.ceil((CONSTANTS.AURORA_NOVA_DURATION + 0.1) / dt);
  for (let i = 0; i < steps; i++) {
    stepSimulation(state, { moveX: 0 }, dt);
    // Keep camera pinned so chimney stays ahead and unresolved
    state.camX = 0;
    lidChimney.cx = 480;
  }
  assert.equal(lidChimney.type, 'CLOSED_LID');
  assert.equal(lidChimney.lidBroken, false);
  assert.equal(lidChimney.auroraOpened, false);
  assert.equal(state.lives, 2);
});

test('M11 3. room.js accepts co-op event packets and sanitizes giftType on GIFT_DROPPED', () => {
  const dropPkt = sanitizeRemotePacket({
    type: 'event',
    seed: 20261225,
    id: 'peer-1',
    eventType: 'GIFT_DROPPED',
    x: 320,
    y: 120,
    giftType: 'HEAVY_GOLD',
  }, 'self-1');
  assert.ok(dropPkt);
  assert.equal(dropPkt.giftType, 'HEAVY_GOLD');

  const badGiftPkt = sanitizeRemotePacket({
    type: 'event',
    seed: 20261225,
    id: 'peer-1',
    eventType: 'GIFT_DROPPED',
    x: 320,
    y: 120,
    giftType: 'EXPLOSIVE_BANANA',
  }, 'self-1');
  assert.ok(badGiftPkt);
  assert.equal(badGiftPkt.giftType, undefined);

  for (const evt of ['LANTERN_RUNG', 'BELL_RUNG', 'BELL_SHATTER_RING', 'AURORA_NOVA']) {
    const p = sanitizeRemotePacket({
      type: 'event',
      seed: 20261225,
      id: 'peer-1',
      eventType: evt,
      x: 400,
      y: 140,
      points: 60,
    }, 'self-1');
    assert.ok(p, `${evt} should be allowed`);
    assert.equal(p.eventType, evt);
  }
});

test('M11 4. 3-cycle dawn transition triggers DAWN_COMPLETE deterministically, supports endless, and resets cleanly', () => {
  const state = createInitialState(777, 'desktop', 1280);
  state.mode = 'PLAYING';
  state.score = 3200;
  state.lives = 3;
  ensureWorldAhead(state);

  // Jump right before cycle 3 boundary
  state.elapsedSec = CONSTANTS.CYCLE_DURATION * CONSTANTS.DAWN_CYCLES_REQUIRED - 0.05;
  let sawDawnStart = false;
  let sawDawnComplete = false;
  const dt = CONSTANTS.FIXED_DT;

  for (let i = 0; i < Math.ceil((CONSTANTS.DAWN_TRANSITION_SEC + 0.5) / dt); i++) {
    // Keep lives full so normal misses don't end run prematurely
    state.lives = 3;
    state.consecutiveMisses = 0;
    const events = stepSimulation(state, { moveX: 0 }, dt);
    if (events.some((e) => e.type === 'DAWN_START')) sawDawnStart = true;
    if (events.some((e) => e.type === 'DAWN_COMPLETE')) {
      sawDawnComplete = true;
      break;
    }
  }

  assert.equal(sawDawnStart, true);
  assert.equal(sawDawnComplete, true);
  assert.equal(state.dawnTriggered, true);
  assert.equal(state.dawnComplete, true);
  assert.equal(state.dawnProgress, 1);
  assert.equal(state.mode, 'GAME_OVER');

  const card = buildPostcardData(state);
  assert.equal(card.dawnComplete, true);

  // Endless mode resumes cleanly without resetting score
  enterEndlessMode(state);
  assert.equal(state.endlessMode, true);
  assert.equal(state.dawnComplete, false);
  assert.equal(state.mode, 'PLAYING');
  assert.equal(state.score, 3200);

  // resetRunState clears all M11 fields cleanly
  resetRunState(state, 999);
  assert.equal(state.bridgeCharge, 0);
  assert.equal(state.auroraNovaTimer, 0);
  assert.equal(state.dawnTriggered, false);
  assert.equal(state.dawnActive, false);
  assert.equal(state.dawnProgress, 0);
  assert.equal(state.dawnComplete, false);
  assert.equal(state.endlessMode, false);
});

test('M11 5. AURORA_NOVA-opened chimney delays reverting to CLOSED_LID while a falling gift is directly overhead', () => {
  const state = createInitialState(5555, 'desktop', 1280);
  state.mode = 'PLAYING';
  state.camX = 0;

  const lidChimney = {
    id: 101,
    type: 'CLOSED_LID',
    cx: 500,
    topY: 460,
    baseY: 648,
    openW: 72,
    outerW: 88,
    rimForgiveness: 0,
    baseScore: 0,
    resolved: false,
    missed: false,
    lidBroken: false,
    glowTimer: 0,
    bounceTimer: 0,
    urgencyPhase: 0,
  };
  state.chimneys.push(lidChimney);
  triggerAuroraNova(state);
  assert.equal(lidChimney.type, 'GOLDEN_WISH');

  // Set timer right at expiry boundary and place an alive falling gift overhead
  lidChimney.auroraTimer = 0.005;
  const overheadGift = {
    id: 202,
    type: 'STANDARD_RED',
    x: 510,
    y: 300,
    prevX: 510,
    prevY: 290,
    vx: state.scrollSpeed,
    vy: 120,
    radius: 14,
    rot: 0,
    vRot: 0,
    alive: true,
    bounced: false,
  };
  state.gifts.push(overheadGift);

  stepSimulation(state, { moveX: 0 }, CONSTANTS.FIXED_DT);
  // Must stay open (GOLDEN_WISH) while gift is directly overhead!
  assert.equal(lidChimney.auroraTimer, 0);
  assert.equal(lidChimney.type, 'GOLDEN_WISH');
  assert.equal(lidChimney.auroraOpened, true);

  // Move gift horizontally clear of guard zone and step again -> snaps back to CLOSED_LID cleanly
  overheadGift.x = 700;
  overheadGift.prevX = 700;
  state.camX = 0;
  lidChimney.cx = 500;
  stepSimulation(state, { moveX: 0 }, CONSTANTS.FIXED_DT);
  assert.equal(lidChimney.type, 'CLOSED_LID');
  assert.equal(lidChimney.lidBroken, false);
  assert.equal(lidChimney.auroraOpened, false);
});
