import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MSG,
  PHASE,
  DROP_COOLDOWN_MS,
  HEAVY_COOLDOWN_MS,
  DISCONNECT_TIMEOUT_MS,
  AURORA_INTERVAL_MIN_MS,
  AURORA_INTERVAL_MAX_MS,
  AURORA_DURATION_MS,
  MAX_COMBO_MULT,
  MAX_SOLO_MULT,
  MAX_CROWN_MULT,
  computeComboMult,
  clampMultiplier,
  validateMultiplier,
  deriveAuroraWave,
  createRoofFlagRoom,
} from '../src/multiplayer/roof_flag_room.js';

import {
  createMemoryChannelHub,
  createBroadcastTransport,
} from '../src/multiplayer/broadcast_transport.js';

test('normal chimney is first-come-first-served and rejects rapid claim spam', () => {
  const room = createRoofFlagRoom({ roomSeed: 'seed-101', startTs: 1000 });
  room.joinPlayer({ id: 'pA', color: '#e65c4f', ts: 1000 });
  room.joinPlayer({ id: 'pB', color: '#4f9be6', ts: 1000 });

  const first = room.handleClaimReq({ id: 'pA', chimneyId: 'ch_1', color: '#e65c4f' }, 1500);
  assert.equal(first.accepted, true);
  assert.equal(first.reason, 'CLAIMED');
  assert.equal(first.ack.type, MSG.CLAIM_ACK);
  assert.equal(first.ack.ownerId, 'pA');

  // Rapid second claim by pA within DROP_COOLDOWN_MS must be rejected
  const spam = room.handleClaimReq({ id: 'pA', chimneyId: 'ch_2' }, 1500 + DROP_COOLDOWN_MS - 10);
  assert.equal(spam.accepted, false);
  assert.equal(spam.reason, 'DROP_COOLDOWN');

  // pB hitting the same normal chimney cannot steal ownership
  const stolen = room.handleClaimReq({ id: 'pB', chimneyId: 'ch_1', isHeavy: true }, 2000);
  assert.equal(stolen.accepted, false);
  assert.equal(stolen.reason, 'ALREADY_CLAIMED');

  const snap = room.getSnapshot();
  assert.equal(snap.claims.ch_1.ownerId, 'pA');
  assert.equal(snap.players.pA.flags, 1);
  assert.equal(snap.players.pB.flags, 0);
});

test('landmark belltower supports heavy flip respecting HEAVY_COOLDOWN_MS', () => {
  const room = createRoofFlagRoom({
    roomSeed: 'seed-bell',
    startTs: 0,
    landmarks: ['bell_tower_1'],
  });
  room.joinPlayer({ id: 'pA', color: '#f2c14e', ts: 0 });
  room.joinPlayer({ id: 'pB', color: '#58b3a8', ts: 0 });

  const claimA = room.handleClaimReq({ id: 'pA', chimneyId: 'bell_tower_1', isHeavy: false }, 1000);
  assert.equal(claimA.accepted, true);
  assert.equal(claimA.ack.isLandmark, true);

  // Non-heavy hit by pB cannot flip landmark
  const lightFlip = room.handleClaimReq({ id: 'pB', chimneyId: 'bell_tower_1', isHeavy: false }, 2000);
  assert.equal(lightFlip.accepted, false);
  assert.equal(lightFlip.reason, 'LANDMARK_REQUIRES_HEAVY');

  // Heavy flip by pB succeeds
  const heavyFlipB = room.handleClaimReq({ id: 'pB', chimneyId: 'bell_tower_1', isHeavy: true }, 2500);
  assert.equal(heavyFlipB.accepted, true);
  assert.equal(heavyFlipB.reason, 'FLIPPED');
  assert.equal(heavyFlipB.ack.ownerId, 'pB');
  assert.equal(heavyFlipB.ack.flippedCount, 1);

  // pB tries another heavy flip before cooldown expires
  room.registerLandmark('bell_tower_2');
  const earlyHeavy = room.handleClaimReq(
    { id: 'pB', chimneyId: 'bell_tower_2', isHeavy: true },
    2500 + HEAVY_COOLDOWN_MS - 100
  );
  assert.equal(earlyHeavy.accepted, false);
  assert.equal(earlyHeavy.reason, 'HEAVY_COOLDOWN');

  // pB heavy claim after cooldown expires succeeds
  const okHeavy = room.handleClaimReq(
    { id: 'pB', chimneyId: 'bell_tower_2', isHeavy: true },
    2500 + HEAVY_COOLDOWN_MS + 10
  );
  assert.equal(okHeavy.accepted, true);
});

test('unified room clock syncs 20~25s cadence 5s aurora rush window and dawn finish', () => {
  const room = createRoofFlagRoom({
    roomSeed: 'seed-aurora',
    startTs: 0,
    auroraIntervalMs: 12000, // should clamp up to 20000ms
    auroraDurationMs: AURORA_DURATION_MS,
    roundDurationMs: 60000,
  });

  const start = room.syncPhase(0);
  assert.equal(start.msg.auroraIntervalMs, AURORA_INTERVAL_MIN_MS);
  assert.equal(start.msg.phase, PHASE.NORMAL);

  const beforeWave = room.syncPhase(AURORA_INTERVAL_MIN_MS - 1);
  assert.equal(beforeWave.msg.phase, PHASE.NORMAL);
  assert.equal(beforeWave.msg.inAurora, false);

  const enterWave = room.syncPhase(AURORA_INTERVAL_MIN_MS + 100);
  assert.equal(enterWave.changed, true);
  assert.equal(enterWave.msg.phase, PHASE.AURORA_RUSH);
  assert.equal(enterWave.msg.inAurora, true);
  assert.equal(enterWave.msg.waveIndex, 1);

  const endWave = room.syncPhase(AURORA_INTERVAL_MIN_MS + AURORA_DURATION_MS);
  assert.equal(endWave.changed, true);
  assert.equal(endWave.msg.phase, PHASE.NORMAL);

  const upperClamp = deriveAuroraWave(25000, { intervalMs: 99000 });
  assert.equal(upperClamp.intervalMs, AURORA_INTERVAL_MAX_MS);
  assert.equal(upperClamp.phase, PHASE.AURORA_RUSH);

  const finish = room.syncPhase(60000);
  assert.equal(finish.msg.phase, PHASE.DAWN_FINISH);
});

test('multiplier caps enforce combo <= 3.0x, solo <= 4.0x, crown <= 5.5x', () => {
  assert.equal(computeComboMult(0), 1);
  assert.equal(computeComboMult(8), 2);
  assert.equal(computeComboMult(100), MAX_COMBO_MULT);

  assert.equal(clampMultiplier(4.8, false), MAX_SOLO_MULT);
  assert.equal(clampMultiplier(6.2, true), MAX_CROWN_MULT);

  assert.equal(validateMultiplier({ totalMult: 4.0, comboMult: 3.0, crownActive: false }).ok, true);
  assert.equal(validateMultiplier({ totalMult: 4.1, comboMult: 3.0, crownActive: false }).ok, false);
  assert.equal(validateMultiplier({ totalMult: 5.5, comboMult: 3.0, crownActive: true }).ok, true);
  assert.equal(validateMultiplier({ totalMult: 5.6, comboMult: 3.0, crownActive: true }).ok, false);
  assert.equal(validateMultiplier({ totalMult: 3.0, comboMult: 3.5, crownActive: true }).ok, false);
});

test('anti-cheat guards drop out-of-order, time-reversal, score-jump, and over-cap packets', () => {
  const room = createRoofFlagRoom({ roomSeed: 'seed-guard', startTs: 0, maxScoreDelta: 500 });
  room.joinPlayer({ id: 'pA', ts: 0 });
  room.joinPlayer({ id: 'pB', ts: 0 });

  // Claim a chimney so pA holds crown leader status
  room.handleClaimReq({ id: 'pA', chimneyId: 'ch_crown' }, 500);

  const ok = room.handleStateTick({ id: 'pA', seq: 1, t: 1000, score: 200, combo: 4, comboMult: 1.5, totalMult: 4.0 }, 1000);
  assert.equal(ok.accepted, true);

  // Out-of-order sequence
  const ooo = room.handleStateTick({ id: 'pA', seq: 1, t: 1100, score: 250, combo: 4 }, 1100);
  assert.equal(ooo.accepted, false);
  assert.equal(ooo.reason, 'OUT_OF_ORDER_SEQ');

  // Time reversal
  const revTime = room.handleStateTick({ id: 'pA', seq: 2, t: 900, score: 250, combo: 4 }, 1200);
  assert.equal(revTime.accepted, false);
  assert.equal(revTime.reason, 'TIME_REVERSAL');

  // Score jump over limit
  const jump = room.handleStateTick({ id: 'pA', seq: 2, t: 1200, score: 900, combo: 4 }, 1200);
  assert.equal(jump.accepted, false);
  assert.equal(jump.reason, 'SCORE_JUMP_EXCEEDED');

  // Non-crown player pB cannot spoof crown multiplier > 4.0x
  const spoofCrown = room.handleStateTick(
    { id: 'pB', seq: 1, t: 1200, score: 100, combo: 4, comboMult: 1.5, totalMult: 5.0, crownActive: true },
    1200
  );
  assert.equal(spoofCrown.accepted, false);
  assert.equal(spoofCrown.reason, 'TOTAL_MULT_CAP_EXCEEDED');

  // Crowned player pA can use up to 5.5x
  const validCrown = room.handleStateTick(
    { id: 'pA', seq: 2, t: 1200, score: 350, combo: 8, comboMult: 2.0, totalMult: 5.5, crownActive: true },
    1200
  );
  assert.equal(validCrown.accepted, true);
  assert.equal(room.getSnapshot().droppedPackets, 4);
});

test('disconnect preserves claimed flags and triggers PB Ghost fallback only when room empties', () => {
  const room = createRoofFlagRoom({ roomSeed: 'seed-dc', startTs: 0 });
  room.joinPlayer({ id: 'pA', livery: 'crimson', ts: 0 });
  room.joinPlayer({ id: 'pB', livery: 'azure', ts: 0 });

  room.handleClaimReq({ id: 'pA', chimneyId: 'ch_a' }, 500);
  room.handleClaimReq({ id: 'pB', chimneyId: 'ch_b' }, 1500);

  // pA drops out for >= 3000ms while pB stays active
  const sweep1 = room.sweepDisconnects(500 + DISCONNECT_TIMEOUT_MS + 100);
  assert.deepEqual(sweep1.newlyDisconnected, ['pA']);
  assert.equal(sweep1.aliveCount, 1);
  assert.equal(sweep1.fallbackToPbGhost, false);

  const snap = room.getSnapshot();
  assert.equal(snap.claims.ch_a.ownerId, 'pA');
  assert.equal(snap.players.pA.flags, 1);
  assert.equal(snap.players.pA.disconnected, true);

  const card = room.buildFinishCard(75000);
  assert.equal(card.totalClaims, 2);
  assert.equal(card.players.find((p) => p.id === 'pA')?.flags, 1);

  // Both gone -> seamless PB Ghost fallback
  const sweep2 = room.sweepDisconnects(1500 + DISCONNECT_TIMEOUT_MS + 100);
  assert.equal(sweep2.aliveCount, 0);
  assert.equal(sweep2.fallbackToPbGhost, true);
});

test('dual-peer memory transport loopback converges on identical belltower ownership', () => {
  const hub = createMemoryChannelHub();
  const hostRoom = createRoofFlagRoom({ roomSeed: 'seed-loop', startTs: 0, landmarks: ['bell_1'] });
  const peerARoom = createRoofFlagRoom({ roomSeed: 'seed-loop', startTs: 0, landmarks: ['bell_1'] });
  const peerBRoom = createRoofFlagRoom({ roomSeed: 'seed-loop', startTs: 0, landmarks: ['bell_1'] });

  const transportHost = createBroadcastTransport({
    channelName: 'loop-test',
    peerId: 'host',
    useMemoryHub: true,
    hub,
  });
  const transportA = createBroadcastTransport({
    channelName: 'loop-test',
    peerId: 'peerA',
    useMemoryHub: true,
    hub,
  });
  const transportB = createBroadcastTransport({
    channelName: 'loop-test',
    peerId: 'peerB',
    useMemoryHub: true,
    hub,
  });

  assert.equal(transportA.mode, 'memory-stub');

  transportHost.subscribe((msg) => {
    if (msg.type === MSG.CLAIM_REQ) {
      const res = hostRoom.handleClaimReq(msg, msg.ts);
      if (res.accepted && res.ack) {
        transportHost.send(res.ack);
      }
    }
  });

  for (const [t, r] of [[transportA, peerARoom], [transportB, peerBRoom]]) {
    t.subscribe((msg) => {
      if (msg.type === MSG.CLAIM_ACK) r.applyRemoteAck(msg);
      if (msg.type === MSG.PHASE_SYNC) r.applyRemotePhase(msg);
    });
  }

  // Both peers claim the same belltower; A arrives first at host
  transportA.send({ type: MSG.CLAIM_REQ, id: 'peerA', chimneyId: 'bell_1', color: '#e65c4f', ts: 500 });
  transportB.send({ type: MSG.CLAIM_REQ, id: 'peerB', chimneyId: 'bell_1', color: '#4f9be6', ts: 510 });

  // Host mirrors its own acks locally for assertion parity
  assert.equal(hostRoom.getSnapshot().claims.bell_1.ownerId, 'peerA');
  assert.equal(peerBRoom.getSnapshot().claims.bell_1.ownerId, 'peerA');
  // Since transportA didn't echo back to itself, apply host ack directly on A to confirm parity
  peerARoom.applyRemoteAck({ type: MSG.CLAIM_ACK, ...hostRoom.getSnapshot().claims.bell_1 });
  assert.equal(peerARoom.getSnapshot().claims.bell_1.ownerId, 'peerA');

  // Broadcast aurora phase sync from host
  const phaseRes = hostRoom.syncPhase(22000);
  transportHost.send(phaseRes.msg);
  assert.equal(peerARoom.getSnapshot().phase, PHASE.AURORA_RUSH);
  assert.equal(peerBRoom.getSnapshot().phase, PHASE.AURORA_RUSH);

  transportHost.close();
  transportA.close();
  transportB.close();
  assert.equal(hub.activeChannelCount(), 0);
});
