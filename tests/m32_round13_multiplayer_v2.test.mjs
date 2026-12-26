import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_MESSAGE_BYTES,
  createMemoryChannelHub,
  createBroadcastTransport,
} from '../src/multiplayer/broadcast_transport.js';

import {
  MAX_INPUT_BUFFER_MS,
  INVALID_TAP_HAPTIC_THROTTLE_MS,
  createInputBuffer,
  queueInput,
  queueHeavyInput,
  stepInputBuffer,
  stepHeavyInputBuffer,
  hasBufferedInput,
  hasBufferedHeavyInput,
  shouldEmitInvalidTapHaptic,
} from '../src/world/feel/input_buffer.js';

import {
  CLAIMED_HITSTOP_MAX_MS,
  FLIPPED_HITSTOP_MAX_MS,
  HITSTOP_COOLDOWN_MS,
  CHIMNEY_SQUASH_REBOUND_MS,
  ALREADY_CLAIMED_YIELD_MS,
  HITSTOP_TIERS,
  createHitstopState,
  triggerAuthoritativeHitstop,
} from '../src/world/feel/hitstop_tiers.js';

import * as townGrammar from '../src/world/generator/town_rhythm_grammar.js';

import {
  VOICE_PRIORITY,
  DEFAULT_CHANNEL_VOLUME_CAP,
  DEFAULT_OVERTONE_VOLUME_CAP,
  DEFAULT_OVERTONE_COOLDOWN_MS,
  clampChannelGain,
  createOvertoneThrottle,
  createVoiceGuard,
} from '../src/audio/core/voice_guard.js';

import {
  PHASE,
  MAX_LANDMARKS,
  CLAIM_DEDUP_MAX_SIZE,
  MIN_TICK_INTERVAL_MS,
  DROP_COOLDOWN_MS,
  HEAVY_COOLDOWN_MS,
  DISCONNECT_TIMEOUT_MS,
  createRoofFlagRoom,
} from '../src/multiplayer/roof_flag_room.js';

import {
  MIN_OPENING_VISIBILITY,
  DISCONNECTED_FLAG_MAX_OPACITY,
  WARM_WINDOW_MAX_PER_HOUSE,
  WARM_WINDOW_MAX_ALPHA,
  PENDING_RTT_NEUTRAL_MS,
  resolveChimneyFlagState,
  computeBrassFlagGeometry,
  drawHouseSingleWarmWindow,
} from '../src/render/buildings/roof_chimney_painter.js';

import {
  BELLTOWER_FLIP_ANIM_MAX_MS,
  BELLTOWER_LOCAL_BOUNCE_MAX_PX,
  createBelltowerFlipFeedback,
  triggerBelltowerFlipFeedback,
  stepBelltowerFlipFeedback,
} from '../src/world/belltower.js';

import {
  MAX_AURORA_RIBBONS,
  SKY_TEMP_STOPS,
  resolveSkyTemperatureBand,
  isAuroraStopped,
  computeAuroraSafeBand,
} from '../src/render/sky.js';

import {
  MULTIPLAYER_TAG_PRIORITY,
  selectMultiplayerHighlightTags,
  formatBelltowerFlipBadge,
  buildMultiplayerPostcardData,
  computePostcardSafeLayout,
  renderMultiplayerPostcardToCanvas,
} from '../src/render/postcard.js';

function createMockCtx() {
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {},
    restore() {},
    setTransform() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    roundRect() {},
    fill() {},
    stroke() {},
    fillText() {},
    measureText(text) {
      return { width: String(text).length * 10 };
    },
    drawImage() {},
  };
}

describe('R13-T01: broadcast_transport hardened contract', () => {
  it('enforces <= 2048B payload cap and rejects circular/BigInt safely', () => {
    assert.equal(MAX_MESSAGE_BYTES, 2048);
    const hub = createMemoryChannelHub();
    const received = [];
    const a = createBroadcastTransport({ channelName: 'r13-cap', peerId: 'a', useMemoryHub: true, hub });
    const b = createBroadcastTransport({ channelName: 'r13-cap', peerId: 'b', useMemoryHub: true, hub });
    b.subscribe((payload) => received.push(payload));

    assert.equal(a.send({ ok: true, msg: 'hello' }), true);
    assert.equal(received.length, 1);

    assert.equal(a.send({ blob: 'x'.repeat(2100) }), false);
    assert.equal(received.length, 1);

    const circular = {};
    circular.self = circular;
    assert.equal(a.send(circular), false);

    assert.equal(a.send({ n: 42n }), false);
    assert.equal(received.length, 1);

    a.close();
    b.close();
  });

  it('isolates listener exceptions and omits fake WS status APIs', () => {
    const hub = createMemoryChannelHub();
    const a = createBroadcastTransport({ channelName: 'r13-iso', peerId: 'a', useMemoryHub: true, hub });
    const b = createBroadcastTransport({ channelName: 'r13-iso', peerId: 'b', useMemoryHub: true, hub });

    assert.equal(typeof a.getStatus, 'undefined');
    assert.equal(typeof a.onStatusChange, 'undefined');

    let secondCalled = 0;
    b.subscribe(() => { throw new Error('boom'); });
    b.subscribe(() => { secondCalled += 1; });

    assert.equal(a.send({ ping: 1 }), true);
    assert.equal(secondCalled, 1);

    a.close();
    b.close();
  });

  it('close() is idempotent and clears native BroadcastChannel handlers', () => {
    const origBC = globalThis.BroadcastChannel;
    let lastInstance = null;
    let closeCalls = 0;
    globalThis.BroadcastChannel = class FakeBC {
      constructor(name) {
        this.name = name;
        this.onmessage = null;
        this.onmessageerror = null;
        lastInstance = this;
      }
      postMessage() {}
      close() { closeCalls += 1; }
    };

    try {
      const peer = createBroadcastTransport({ channelName: 'r13-native', peerId: 'p1', useMemoryHub: false });
      assert.ok(lastInstance);
      assert.equal(typeof lastInstance.onmessage, 'function');
      assert.equal(typeof lastInstance.onmessageerror, 'function');

      peer.close();
      peer.close(); // idempotent
      assert.equal(lastInstance.onmessage, null);
      assert.equal(lastInstance.onmessageerror, null);
      assert.equal(closeCalls, 1);
      assert.equal(peer.send({ after: 'close' }), false);
    } finally {
      globalThis.BroadcastChannel = origBC;
    }
  });

  it('supports asyncDispatch: true on memory hub without re-entrant delivery', async () => {
    const hub = createMemoryChannelHub({ asyncDispatch: true });
    const a = createBroadcastTransport({ channelName: 'r13-async', peerId: 'a', useMemoryHub: true, hub });
    const b = createBroadcastTransport({ channelName: 'r13-async', peerId: 'b', useMemoryHub: true, hub });
    const got = [];
    b.subscribe((p) => got.push(p.seq));

    assert.equal(a.send({ seq: 1 }), true);
    assert.equal(got.length, 0, 'asyncDispatch should defer to microtask');
    await Promise.resolve();
    assert.deepEqual(got, [1]);

    a.close();
    b.close();
  });
});

describe('R13-T02: input_buffer <= 80ms + live coords + isolated heavy slot', () => {
  it('clamps buffer window to <= 80ms and consumes caller live coordinates', () => {
    assert.equal(MAX_INPUT_BUFFER_MS, 80);
    const buf = createInputBuffer({ preBufferSec: 0.5, releaseGraceSec: 0.5, heavyBufferSec: 0.5 });
    assert.ok(buf.preBufferSec <= 0.08);
    assert.ok(buf.releaseGraceSec <= 0.08);
    assert.ok(buf.heavyBufferSec <= 0.08);

    assert.equal(queueInput(buf, 'press'), true);
    assert.equal(hasBufferedInput(buf), true);

    // Still on cooldown -> not consumed
    const wait = stepInputBuffer(buf, 0.03, 0.05, { x: 100, y: 20 });
    assert.equal(wait.consumed, false);

    // Cooldown clears -> fires with LIVE coordinates
    const fired = stepInputBuffer(buf, 0.02, 0, { x: 260, y: 44 });
    assert.equal(fired.consumed, true);
    assert.deepEqual(fired.coords, { x: 260, y: 44 });

    // Expires cleanly past 80ms
    queueInput(buf, 'press');
    const exp = stepInputBuffer(buf, 0.09, 0.2, { x: 1, y: 2 });
    assert.equal(exp.consumed, false);
    assert.equal(exp.expired, true);
  });

  it('isolates heavy-slam slot from normal tap and throttles invalid-tap haptics >= 250ms', () => {
    const buf = createInputBuffer();
    assert.equal(queueHeavyInput(buf, { explicitHeavyButton: false }), false);
    assert.equal(hasBufferedHeavyInput(buf), false);

    assert.equal(queueHeavyInput(buf, { explicitHeavyButton: true }), true);
    assert.equal(hasBufferedHeavyInput(buf), true);
    assert.equal(hasBufferedInput(buf), false);

    const h = stepHeavyInputBuffer(buf, 0.02, 0, { x: 195, y: 50 });
    assert.equal(h.consumed, true);
    assert.deepEqual(h.coords, { x: 195, y: 50 });

    assert.ok(INVALID_TAP_HAPTIC_THROTTLE_MS >= 250);
    assert.equal(shouldEmitInvalidTapHaptic(buf, 1000), true);
    assert.equal(shouldEmitInvalidTapHaptic(buf, 1100), false);
    assert.equal(shouldEmitInvalidTapHaptic(buf, 1250), true);
  });
});

describe('R13-T03: two-tier authoritative hitstop contract', () => {
  it('locks CLAIMED <= 35ms, FLIPPED <= 40ms local-only, requires confirmed: true, cooldown >= 400ms', () => {
    assert.ok(CLAIMED_HITSTOP_MAX_MS <= 35);
    assert.ok(FLIPPED_HITSTOP_MAX_MS <= 40);
    assert.ok(HITSTOP_COOLDOWN_MS >= 400);
    assert.ok(CHIMNEY_SQUASH_REBOUND_MS <= 90);
    assert.ok(ALREADY_CLAIMED_YIELD_MS <= 80);

    assert.ok(HITSTOP_TIERS.CLAIMED.durationMs <= 35);
    assert.ok(HITSTOP_TIERS.FLIPPED.durationMs <= 40);
    assert.ok(HITSTOP_TIERS.FLIPPED.durationMs > HITSTOP_TIERS.CLAIMED.durationMs);
    assert.equal(HITSTOP_TIERS.FLIPPED.scope, 'local');

    const hs = createHitstopState();
    // Unconfirmed predictive trigger strictly blocked
    const denied = triggerAuthoritativeHitstop(hs, 'CLAIMED', { confirmed: false, nowMs: 1000 });
    assert.equal(denied.triggered, false);
    assert.equal(denied.reason, 'unconfirmed');

    // Confirmed CLAIMED triggers
    const c1 = triggerAuthoritativeHitstop(hs, 'CLAIMED', { confirmed: true, nowMs: 1000 });
    assert.equal(c1.triggered, true);
    assert.equal(c1.scope, 'local');
    assert.equal(c1.allowInputSampling, true);

    // Rapid second hit inside 400ms cooldown does not stack
    const c2 = triggerAuthoritativeHitstop(hs, 'FLIPPED', { confirmed: true, nowMs: 1200 });
    assert.equal(c2.triggered, false);
    assert.equal(c2.reason, 'cooldown');

    // After 400ms cooldown, FLIPPED triggers cleanly
    const c3 = triggerAuthoritativeHitstop(hs, 'FLIPPED', { confirmed: true, nowMs: 1450 });
    assert.equal(c3.triggered, true);
    assert.equal(c3.tier, 'FLIPPED');
  });
});

describe('R13-T04: locked standard roof & strictly 1 landmark belltower', () => {
  it('always emits strictly 1 landmark belltower across maps/seeds and no place-name pools', () => {
    assert.equal(townGrammar.LANDMARK_BELLTOWER_COUNT, 1);
    assert.equal(townGrammar.STANDARD_ROOF_HEIGHT_LOCKED, true);
    assert.ok(townGrammar.MIN_CHIMNEY_OPENING_VISIBILITY >= 0.85);
    assert.equal(townGrammar.PLACE_NAME_POOL, undefined);
    assert.equal(townGrammar.SEGMENT_NAMES, undefined);

    for (const mapId of ['CEDAR_TOWN', 'LIGHTHOUSE_BAY', 'ALPINE_VALLEY']) {
      for (const seed of [101, 20261225, 999991]) {
        const plan = townGrammar.generateTownLayoutPlan({ mapId, seed, scrollSpeed: 220, segmentCount: 8 });
        assert.equal(plan.standardRoofHeightLocked, true);
        assert.equal(plan.roofHeightMode, 'standard');
        assert.equal(plan.belltowerCount, 1);
        const btSegments = plan.segments.filter((s) => s.hasLandmarkBelltower);
        assert.equal(btSegments.length, 1);
        assert.ok(plan.minOpeningVisibility >= 0.85);
        for (const seg of plan.segments) {
          assert.equal(seg.roofHeightMode, 'standard');
          assert.ok(seg.minOpeningVisibility >= 0.85);
        }
      }
    }
  });
});

describe('R13-T05: audio single-channel cap & overtone cooldown throttle', () => {
  it('enforces gain cap, priority order, and throttles rapid overtones without blocking flip cues', () => {
    assert.ok(VOICE_PRIORITY.FLIP_CUE > VOICE_PRIORITY.CLAIM_CUE);
    assert.ok(VOICE_PRIORITY.CLAIM_CUE > VOICE_PRIORITY.OVERTONE_BED);
    assert.ok(DEFAULT_CHANNEL_VOLUME_CAP > 0 && DEFAULT_CHANNEL_VOLUME_CAP <= 1);
    assert.ok(DEFAULT_OVERTONE_VOLUME_CAP > 0 && DEFAULT_OVERTONE_VOLUME_CAP < DEFAULT_CHANNEL_VOLUME_CAP);
    assert.ok(DEFAULT_OVERTONE_COOLDOWN_MS >= 100);

    assert.equal(clampChannelGain(2.5, 0.8), 0.8);
    assert.equal(clampChannelGain(-1, 0.8), 0);

    const throttle = createOvertoneThrottle({ cooldownMs: 180, volumeCap: 0.25 });
    const t1 = throttle.tryTrigger(1000, 0.9);
    assert.equal(t1.allowed, true);
    assert.equal(t1.gain, 0.25);
    assert.equal(throttle.tryTrigger(1050, 0.9).allowed, false);
    assert.equal(throttle.tryTrigger(1180, 0.9).allowed, true);

    const guard = createVoiceGuard({ maxVoices: 4, overtoneCooldownMs: 180, overtoneVolumeCap: 0.25 });
    const ovGain = { gain: { value: 0.9 } };
    assert.equal(guard.acquire({ id: 'ov1', channel: 'overtone', nowMs: 1000, gainNode: ovGain }).accepted, true);
    assert.equal(ovGain.gain.value, 0.25);
    assert.equal(guard.acquire({ id: 'ov2', channel: 'overtone', nowMs: 1050 }).accepted, false);
    assert.equal(guard.acquire({ id: 'flip1', priority: VOICE_PRIORITY.FLIP_CUE, nowMs: 1055 }).accepted, true);
    assert.equal(guard.getStats().totalThrottled, 1);
  });
});

describe('R13-T06 & R13-T07: roof_flag_room authority clock, phase monotonicity, anti-cheat & reset', () => {
  it('defaults startTs to clockFn() (never 0) and ignores client-supplied timestamps', () => {
    let now = 5_000_000;
    const room = createRoofFlagRoom({ clockFn: () => now, landmarks: ['tower-1'] });
    const snap = room.getSnapshot();
    assert.equal(snap.startTs, 5_000_000);
    assert.equal(snap.phase, PHASE.NORMAL);

    // Client attempts to spoof ts back to 0 or way into future
    const joined = room.joinPlayer({ id: 'p1', ts: 123 });
    assert.equal(joined.player.lastSeenTs, 5_000_000);

    const claim = room.handleClaimReq({ id: 'p1', chimneyId: 'c1', reqId: 'r1', ts: 9_999_999 });
    assert.equal(claim.accepted, true);
    assert.equal(claim.ack.ts, 5_000_000);

    now += DISCONNECT_TIMEOUT_MS + 10;
    const sweep = room.sweepDisconnects();
    assert.deepEqual(sweep.newlyDisconnected, ['p1']);
  });

  it('allows same-wave AURORA_RUSH -> NORMAL transition at 27s while blocking bogus rollback and DAWN_FINISH exit', () => {
    let now = 10_000;
    const replica = createRoofFlagRoom({ clockFn: () => now });

    // Enter wave 1 AURORA_RUSH at 22s
    assert.equal(replica.applyRemotePhase({
      type: 'PHASE_SYNC',
      v: 2,
      roundId: 1,
      phase: PHASE.AURORA_RUSH,
      phaseStartTs: 32_000,
      waveIndex: 1,
    }).applied, true);

    // Bogus rollback: same waveIndex AND same phaseStartTs
    assert.equal(replica.applyRemotePhase({
      type: 'PHASE_SYNC',
      v: 2,
      roundId: 1,
      phase: PHASE.NORMAL,
      phaseStartTs: 32_000,
      waveIndex: 1,
    }).applied, false);

    // Legitimate end of wave 1 at 27s: same waveIndex, STRICTLY greater phaseStartTs
    assert.equal(replica.applyRemotePhase({
      type: 'PHASE_SYNC',
      v: 2,
      roundId: 1,
      phase: PHASE.NORMAL,
      phaseStartTs: 37_000,
      waveIndex: 1,
    }).applied, true);
    assert.equal(replica.getSnapshot().phase, PHASE.NORMAL);

    // DAWN_FINISH is irreversible within the same round
    assert.equal(replica.applyRemotePhase({
      type: 'PHASE_SYNC',
      v: 2,
      roundId: 1,
      phase: PHASE.DAWN_FINISH,
      phaseStartTs: 85_000,
      waveIndex: 3,
    }).applied, true);
    assert.equal(replica.applyRemotePhase({
      type: 'PHASE_SYNC',
      v: 2,
      roundId: 1,
      phase: PHASE.NORMAL,
      phaseStartTs: 90_000,
      waveIndex: 4,
    }).applied, false);
  });

  it('closes effectiveCrown 5.5x loophole, blocks req.isLandmark spoofing, and enforces MAX_LANDMARKS = 1', () => {
    assert.equal(MAX_LANDMARKS, 1);
    assert.throws(
      () => createRoofFlagRoom({ landmarks: ['bt-1', 'bt-2'] }),
      RangeError,
    );

    let now = 1000;
    const room = createRoofFlagRoom({ clockFn: () => now, landmarks: ['bt-1'] });
    assert.equal(room.registerLandmark('bt-2').ok, false);
    assert.equal(room.registerLandmark('bt-2').reason, 'MAX_LANDMARKS_EXCEEDED');

    room.joinPlayer({ id: 'solo' });
    // Even as the sole player with 0 flags, claiming 5.5x must be rejected
    const cheat = room.handleStateTick({ id: 'solo', seq: 1, t: 0.2, score: 100, comboMult: 1, totalMult: 5.5 });
    assert.equal(cheat.accepted, false);
    assert.equal(cheat.reason, 'TOTAL_MULT_CAP_EXCEEDED');

    // Rate limit on STATE_TICK does not affect CLAIM_REQ
    now += MIN_TICK_INTERVAL_MS;
    assert.equal(room.handleStateTick({ id: 'solo', seq: 2, t: 0.4, score: 100, totalMult: 2 }).accepted, true);
    now += 5;
    assert.equal(room.handleStateTick({ id: 'solo', seq: 3, t: 0.5, score: 120, totalMult: 2 }).reason, 'TICK_RATE_LIMITED');

    // Client spoofing req.isLandmark: true on normal chimney cannot flip it
    const p1Claim = room.handleClaimReq({ id: 'solo', chimneyId: 'norm-1', reqId: 'n1' });
    assert.equal(p1Claim.accepted, true);
    now += HEAVY_COOLDOWN_MS + 10;
    room.joinPlayer({ id: 'attacker' });
    const spoofFlip = room.handleClaimReq({
      id: 'attacker',
      chimneyId: 'norm-1',
      reqId: 'n2',
      isHeavy: true,
      isLandmark: true,
    });
    assert.equal(spoofFlip.accepted, false);
    assert.equal(spoofFlip.reason, 'ALREADY_CLAIMED');
  });

  it('tracks belltowerFlipCount, monotonic ackSeq, FIFO-256 dedup, non-colliding missing reqId, and full resetRound', () => {
    let now = 0;
    const host = createRoofFlagRoom({ clockFn: () => now, landmarks: ['bell'] });
    const replica = createRoofFlagRoom({ clockFn: () => now, landmarks: ['bell'] });

    // Missing/empty reqId never collides as `${id}:undefined`
    const c1 = host.handleClaimReq({ id: 'p1', chimneyId: 'c1' });
    now += DROP_COOLDOWN_MS + 5;
    const c2 = host.handleClaimReq({ id: 'p1', chimneyId: 'c2' });
    assert.equal(c1.accepted, true);
    assert.equal(c2.accepted, true);
    assert.notEqual(c2.duplicate, true);
    assert.ok(c2.ack.ackSeq > c1.ack.ackSeq);

    // Flip the unique belltower twice
    now += HEAVY_COOLDOWN_MS + 5;
    const f0 = host.handleClaimReq({ id: 'p1', chimneyId: 'bell', reqId: 'b0', isHeavy: true });
    assert.equal(f0.reason, 'CLAIMED');
    assert.equal(replica.applyRemoteAck(f0.ack).applied, true);

    now += HEAVY_COOLDOWN_MS + 5;
    const f1 = host.handleClaimReq({ id: 'p2', chimneyId: 'bell', reqId: 'b1', isHeavy: true });
    assert.equal(f1.reason, 'FLIPPED');
    assert.equal(replica.applyRemoteAck(f1.ack).applied, true);

    now += HEAVY_COOLDOWN_MS + 5;
    const f2 = host.handleClaimReq({ id: 'p1', chimneyId: 'bell', reqId: 'b2', isHeavy: true });
    assert.equal(f2.reason, 'FLIPPED');
    assert.equal(host.buildFinishCard().belltowerFlipCount, 2);

    // Fill Map FIFO past 256 -> oldest evicted
    assert.equal(CLAIM_DEDUP_MAX_SIZE, 256);
    for (let i = 0; i < 260; i++) {
      now += DROP_COOLDOWN_MS + 1;
      host.handleClaimReq({ id: 'p3', chimneyId: `fifo-${i}`, reqId: `rk-${i}` });
    }
    now += DROP_COOLDOWN_MS + 1;
    // rk-0 was evicted so re-sending it is NOT flagged duplicate
    const replayedOld = host.handleClaimReq({ id: 'p3', chimneyId: 'fifo-new', reqId: 'rk-0' });
    assert.notEqual(replayedOld.duplicate, true);

    // resetRound clears everything including lastAckSeqByChimney
    const resetHost = host.resetRound({ landmarks: ['bell'] });
    const resetReplica = replica.resetRound({ landmarks: ['bell'] });
    assert.equal(resetHost.roundId, 2);
    assert.equal(resetReplica.roundId, 2);
    const snap = host.getSnapshot();
    assert.equal(snap.ackSeq, 0);
    assert.equal(snap.phase, PHASE.NORMAL);
    assert.equal(snap.waveIndex, 0);
    assert.equal(snap.crownLeaderId, null);
    assert.equal(snap.droppedPackets, 0);
    assert.equal(Object.keys(snap.claims).length, 0);
    assert.equal(Object.keys(snap.players).length, 0);

    // First claim of round 2 gets ackSeq = 1 and MUST be accepted by replica (not swallowed by round 1 seq)
    const r2Claim = host.handleClaimReq({ id: 'p1', chimneyId: 'bell', reqId: 'b0', isHeavy: true });
    assert.equal(r2Claim.accepted, true);
    assert.equal(r2Claim.ack.ackSeq, 1);
    assert.equal(replica.applyRemoteAck(r2Claim.ack).applied, true);
  });
});

describe('R13-T08..R13-T11: brass flags, belltower local flip, sky offscreen band, restrained postcard', () => {
  it('R13-T08: enforces 3-state brass flag, disconnected opacity <= 0.55, opening visibility >= 85%, 1 warm window', () => {
    assert.ok(MIN_OPENING_VISIBILITY >= 0.85);
    assert.ok(DISCONNECTED_FLAG_MAX_OPACITY <= 0.55);
    assert.equal(WARM_WINDOW_MAX_PER_HOUSE, 1);
    assert.ok(WARM_WINDOW_MAX_ALPHA <= 0.45);
    assert.equal(PENDING_RTT_NEUTRAL_MS, 150);

    const pending = resolveChimneyFlagState({ pendingClaim: true, ownerColor: '#C93B4B' });
    assert.equal(pending.state, 'PENDING');
    assert.equal(pending.showOwnerColor, false);

    const highRtt = resolveChimneyFlagState({ claimed: true, authorityConfirmed: false, rttMs: 220 });
    assert.equal(highRtt.state, 'PENDING');
    assert.equal(highRtt.showOwnerColor, false);

    const yielding = resolveChimneyFlagState({ alreadyClaimed: true, yieldTimerMs: 60 });
    assert.equal(yielding.state, 'YIELDING');
    assert.equal(yielding.showOwnerColor, false);
    assert.ok(yielding.yieldDurationMs <= 80);

    const offline = resolveChimneyFlagState({ claimed: true, authorityConfirmed: true, disconnected: true, ownerColor: '#C93B4B' });
    assert.equal(offline.state, 'CLAIMED');
    assert.ok(offline.opacity <= 0.55);
    assert.equal(offline.desaturated, true);

    const geom = computeBrassFlagGeometry({ cx: 200, topY: 460, shaftW: 58, seatY: 500, openingVisibility: 1 }, {
      openW: 48,
      viewW: 390,
      isMobile: true,
      side: 'right',
    });
    assert.equal(geom.intrudesOpening, false);
    assert.equal(geom.compact, true);
    assert.ok(geom.openingVisibility >= 0.85);

    const win = drawHouseSingleWarmWindow(createMockCtx(), { x: 100, w: 160, eaveY: 560, warmWindowLit: true }, 0, { lit: true });
    assert.equal(win.windowsLit, 1);
    assert.ok(win.alpha <= WARM_WINDOW_MAX_ALPHA);
  });

  it('R13-T09: keeps belltower flip <= 160ms, local bounce <= 4px, zero global screen shake', () => {
    assert.ok(BELLTOWER_FLIP_ANIM_MAX_MS <= 160);
    assert.ok(BELLTOWER_LOCAL_BOUNCE_MAX_PX <= 4);

    const bt = { flipFeedback: createBelltowerFlipFeedback() };
    assert.equal(triggerBelltowerFlipFeedback(bt, { confirmed: false }).triggered, false);

    const res = triggerBelltowerFlipFeedback(bt, { newOwnerId: 'p2', confirmed: true, nowMs: 2000 });
    assert.equal(res.triggered, true);
    assert.ok(res.durationMs <= 160);
    assert.equal(res.screenShake, 0);
    assert.equal(res.cameraDrop, 0);
    assert.equal(res.freezesGlobalClock, false);
    assert.equal(res.scope, 'local');

    const mid = stepBelltowerFlipFeedback(bt.flipFeedback, 0.08);
    assert.ok(Math.abs(mid.localOffsetY) <= 4);
    assert.equal(mid.screenShake, 0);
    assert.equal(mid.cameraDrop, 0);
  });

  it('R13-T10: locks sky temperature bands, aurora <= 2 ribbons, clean dawn stop', () => {
    assert.ok(MAX_AURORA_RIBBONS <= 2);
    assert.deepEqual(SKY_TEMP_STOPS, ['MIDNIGHT', 'AURORA', 'DAWN']);

    assert.equal(resolveSkyTemperatureBand({ phase: 'NORMAL', dawnProgress: 0 }).band, 'MIDNIGHT');
    assert.equal(resolveSkyTemperatureBand({ phase: 'AURORA_RUSH', dawnProgress: 0.2 }).band, 'AURORA');
    assert.equal(resolveSkyTemperatureBand({ phase: 'DAWN_FINISH', dawnProgress: 0.9 }).isDawnFinish, true);
    assert.equal(isAuroraStopped({ phase: 'DAWN_FINISH' }), true);

    const safe = computeAuroraSafeBand({ worldTopY: 0, mode: 'portrait', roofPeakY: 420 });
    assert.ok(safe.ribbonCount <= 2);
    assert.ok(safe.bottomY < 420);
  });

  it('R13-T11: renders restrained cream postcard, 1-2 deterministic tags, conditional 钟楼易主 N 次, 390x844 safe layout', () => {
    assert.deepEqual(MULTIPLAYER_TAG_PRIORITY, ['钟楼守擂', '占旗最多', '极光冲刺']);
    assert.equal(formatBelltowerFlipBadge(0), null);
    assert.equal(formatBelltowerFlipBadge(1), null);
    assert.equal(formatBelltowerFlipBadge(2), '钟楼易主 2 次');
    assert.equal(formatBelltowerFlipBadge(5), '钟楼易主 5 次');

    const tags = selectMultiplayerHighlightTags({
      belltowerOwnerId: 'a',
      players: [
        { id: 'a', flags: 4, score: 400, auroraFlags: 1 },
        { id: 'b', flags: 6, score: 600, auroraFlags: 3 },
      ],
    });
    assert.ok(tags.length >= 1 && tags.length <= 2);
    for (const t of tags) {
      assert.ok(t.label.length <= 4);
      assert.notEqual(t.label, '破晓收官');
      assert.notEqual(t.label, '最长连片');
      assert.notEqual(t.label, '连片街区');
    }
    assert.equal(tags[0].label, '钟楼守擂');
    assert.equal(tags[1].label, '占旗最多');

    const data = buildMultiplayerPostcardData({
      roomSeed: 1234,
      roundId: 2,
      belltowerFlipCount: 3,
      belltowerOwnerId: 'a',
      players: [
        { id: 'a', nickname: '小猫甲', color: '#C93B4B', flags: 5 },
        { id: 'b', nickname: '小猫乙', color: '#3E7CB1', flags: 3, disconnected: true },
      ],
    }, { roomCode: 'AB12' });
    assert.equal(data.borderLayers, 1);
    assert.equal(data.paperTexture, false);
    assert.equal(data.useBackdropBlur, false);
    assert.equal(data.flipBadgeText, '钟楼易主 3 次');
    assert.deepEqual(data.actions.map((a) => a.label), ['同镇复仇', '换条街', '返回']);

    const layout = computePostcardSafeLayout(390, 844);
    assert.ok(layout.gapBetweenCardAndBar > 0);
    assert.ok(layout.bottomBarRect.y >= layout.cardRect.y + layout.cardRect.h);

    const mockCanvas = { width: 0, height: 0, getContext: () => createMockCtx() };
    const rendered = renderMultiplayerPostcardToCanvas(mockCanvas, {
      roomSeed: 1234,
      belltowerFlipCount: 2,
      players: [{ id: 'a', nickname: '甲', color: '#C93B4B', flags: 4 }],
    }, { roomCode: 'XY99' });
    assert.equal(rendered.data.borderLayers, 1);
  });
});
