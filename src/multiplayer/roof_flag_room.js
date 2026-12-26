/**
 * Starlight Roof Drop — Multiplayer v2 Minimal Prototype (Logic Layer)
 *
 * Implements the backend-less authoritative state machine for:
 *   - "Roof Flag Turf Claim" (normal chimneys first-come-first-served; landmark belltowers flippable with heavy drop)
 *   - "Shared Beat Rush" (unified room clock, 20~25s cadence 5s aurora rush window, dawn finish card)
 *   - Local logic contract guards (combo <= 3.0x, solo <= 4.0x, crown <= 5.5x, drop/heavy cooldowns, packet drop guards)
 *   - Graceful disconnect degradation (flags stay after disconnect; PB Ghost fallback when room empties)
 *
 * Note: Client-side / BroadcastChannel guards enforce local protocol contracts only;
 * real anti-cheat authority belongs on a future backend server.
 *
 * Pure ES module with zero DOM/canvas dependencies.
 */

export const PROTOCOL_VERSION = 2;

export const DROP_COOLDOWN_MS = 420;
export const HEAVY_COOLDOWN_MS = 2000;
export const DISCONNECT_TIMEOUT_MS = 3000;

export const AURORA_INTERVAL_MIN_MS = 20000;
export const AURORA_INTERVAL_MAX_MS = 25000;
export const AURORA_INTERVAL_DEFAULT_MS = 22000;
export const AURORA_DURATION_MS = 5000;
export const DEFAULT_ROUND_DURATION_MS = 75000;

export const MAX_COMBO_MULT = 3.0;
export const MAX_SOLO_MULT = 4.0;
export const MAX_CROWN_MULT = 5.5;
export const DEFAULT_MAX_SCORE_DELTA = 1200;
export const MAX_LANDMARKS = 1;
export const CLAIM_DEDUP_MAX_SIZE = 256;
export const MIN_TICK_INTERVAL_MS = 40;

export const MSG = Object.freeze({
  STATE_TICK: 'STATE_TICK',
  CLAIM_REQ: 'CLAIM_REQ',
  CLAIM_ACK: 'CLAIM_ACK',
  PHASE_SYNC: 'PHASE_SYNC',
  FINISH_CARD: 'FINISH_CARD',
  PULSE_EVENT: 'PULSE_EVENT',
});

export const PHASE = Object.freeze({
  NORMAL: 'NORMAL',
  AURORA_RUSH: 'AURORA_RUSH',
  DAWN_FINISH: 'DAWN_FINISH',
});

/**
 * Computes combo multiplier according to RULES.md:
 * 1 + min(2, floor(combo / 4) * 0.5), capped at 3.0x.
 */
export function computeComboMult(combo = 0) {
  const safe = Number.isFinite(combo) && combo > 0 ? combo : 0;
  return Math.min(MAX_COMBO_MULT, 1 + Math.min(2, Math.floor(safe / 4) * 0.5));
}

/**
 * Clamps a total multiplier to the hard ceiling for the player's state.
 */
export function clampMultiplier(mult, crownActive = false) {
  const cap = crownActive ? MAX_CROWN_MULT : MAX_SOLO_MULT;
  if (!Number.isFinite(mult) || mult < 1) return 1;
  return Math.min(cap, mult);
}

/**
 * Validates multiplier bounds strictly for local contract checks.
 */
export function validateMultiplier({ totalMult = 1, comboMult = 1, crownActive = false } = {}) {
  if (!Number.isFinite(totalMult) || !Number.isFinite(comboMult)) {
    return { ok: false, reason: 'NON_FINITE_MULTIPLIER' };
  }
  if (totalMult < 0 || comboMult < 0) {
    return { ok: false, reason: 'NEGATIVE_MULTIPLIER' };
  }
  if (comboMult > MAX_COMBO_MULT + 1e-9) {
    return { ok: false, reason: 'COMBO_MULT_CAP_EXCEEDED' };
  }
  const cap = crownActive ? MAX_CROWN_MULT : MAX_SOLO_MULT;
  if (totalMult > cap + 1e-9) {
    return { ok: false, reason: 'TOTAL_MULT_CAP_EXCEEDED' };
  }
  return { ok: true, reason: 'OK' };
}

/**
 * Computes the deterministic phase & aurora wave state from elapsed room time.
 */
export function deriveAuroraWave(
  elapsedMs,
  {
    intervalMs = AURORA_INTERVAL_DEFAULT_MS,
    durationMs = AURORA_DURATION_MS,
    roundDurationMs = DEFAULT_ROUND_DURATION_MS,
  } = {}
) {
  const clampedInterval = Math.min(
    AURORA_INTERVAL_MAX_MS,
    Math.max(AURORA_INTERVAL_MIN_MS, Number.isFinite(intervalMs) ? intervalMs : AURORA_INTERVAL_DEFAULT_MS)
  );
  const safeDuration = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : AURORA_DURATION_MS;
  const safeElapsed = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;

  if (Number.isFinite(roundDurationMs) && roundDurationMs > 0 && safeElapsed >= roundDurationMs) {
    return {
      phase: PHASE.DAWN_FINISH,
      inAurora: false,
      waveIndex: Math.floor(safeElapsed / clampedInterval),
      phaseStartOffsetMs: roundDurationMs,
      remainingMs: 0,
      intervalMs: clampedInterval,
      durationMs: safeDuration,
    };
  }

  // Aurora rush fires at 1*interval, 2*interval, ... each lasting durationMs (5s)
  const waveIndex = Math.floor(safeElapsed / clampedInterval);
  if (waveIndex >= 1) {
    const waveStartOffsetMs = waveIndex * clampedInterval;
    const withinWave = safeElapsed - waveStartOffsetMs;
    if (withinWave >= 0 && withinWave < safeDuration) {
      return {
        phase: PHASE.AURORA_RUSH,
        inAurora: true,
        waveIndex,
        phaseStartOffsetMs: waveStartOffsetMs,
        remainingMs: Math.max(0, safeDuration - withinWave),
        intervalMs: clampedInterval,
        durationMs: safeDuration,
      };
    }
  }

  const nextWaveStartMs = (waveIndex + 1) * clampedInterval;
  return {
    phase: PHASE.NORMAL,
    inAurora: false,
    waveIndex,
    phaseStartOffsetMs: waveIndex >= 1 ? waveIndex * clampedInterval + safeDuration : 0,
    remainingMs: Math.max(0, nextWaveStartMs - safeElapsed),
    intervalMs: clampedInterval,
    durationMs: safeDuration,
  };
}

function isValidId(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 64;
}

/**
 * Creates a backend-less room controller that acts either as single-threaded
 * room authority (host tab / unit test) or as a mirrored client replica.
 */
export function createRoofFlagRoom(options = {}) {
  const {
    roomSeed: initialRoomSeed = 'starlight-m31',
    roundId: initialRoundId = 1,
    clockFn: providedClockFn,
    auroraIntervalMs = AURORA_INTERVAL_DEFAULT_MS,
    auroraDurationMs = AURORA_DURATION_MS,
    roundDurationMs = DEFAULT_ROUND_DURATION_MS,
    maxScoreDelta = DEFAULT_MAX_SCORE_DELTA,
    landmarks = [],
  } = options;

  const hasCustomClock = typeof providedClockFn === 'function';
  const clockFn = hasCustomClock ? providedClockFn : () => Date.now();

  function readClock() {
    const v = Number(clockFn());
    return Number.isFinite(v) ? v : Date.now();
  }

  const hasExplicitStartTs = Number.isFinite(options.startTs);
  let roomSeed = typeof initialRoomSeed === 'string' && initialRoomSeed.trim().length > 0
    ? initialRoomSeed
    : 'starlight-m31';
  let roundId = Number.isInteger(initialRoundId) && initialRoundId >= 0 ? initialRoundId : 1;
  // R13-T06: default startTs MUST align with clockFn() at creation time (never 0)
  let roomStartTs = hasExplicitStartTs ? options.startTs : readClock();

  function resolveAuthTs(explicitNowTs) {
    if (Number.isFinite(explicitNowTs)) {
      return explicitNowTs;
    }
    return hasCustomClock || !hasExplicitStartTs ? readClock() : roomStartTs;
  }

  const clampedAuroraIntervalMs = Math.min(
    AURORA_INTERVAL_MAX_MS,
    Math.max(AURORA_INTERVAL_MIN_MS, Number.isFinite(auroraIntervalMs) ? auroraIntervalMs : AURORA_INTERVAL_DEFAULT_MS)
  );

  // R13-T07: hard-lock maxLandmarks = 1 (single authoritative belltower per room)
  const landmarkSet = new Set();
  if (Array.isArray(landmarks)) {
    for (const id of landmarks) {
      if (!isValidId(id)) continue;
      if (!landmarkSet.has(id) && landmarkSet.size >= MAX_LANDMARKS) {
        throw new RangeError(`MAX_LANDMARKS_EXCEEDED: limit is ${MAX_LANDMARKS}`);
      }
      landmarkSet.add(id);
    }
  }
  const players = new Map();
  const claims = new Map();
  const claimDedup = new Map();
  const lastAckSeqByChimney = new Map();

  function setClaimDedup(key, result) {
    if (claimDedup.size >= CLAIM_DEDUP_MAX_SIZE) {
      const oldestKey = claimDedup.keys().next().value;
      claimDedup.delete(oldestKey);
    }
    claimDedup.set(key, {
      accepted: result.accepted,
      reason: result.reason,
      ack: result.ack ? { ...result.ack } : null,
    });
  }

  let phase = PHASE.NORMAL;
  let phaseStartTs = roomStartTs;
  let currentWaveIndex = 0;
  let ackSeq = 0;
  let crownLeaderId = null;
  let droppedPackets = 0;
  const droppedByReason = {};

  function recordDrop(reason) {
    droppedPackets += 1;
    droppedByReason[reason] = (droppedByReason[reason] || 0) + 1;
    return { accepted: false, reason };
  }

  function recomputeFlagsAndCrown() {
    for (const p of players.values()) {
      p.flags = 0;
    }
    for (const c of claims.values()) {
      const owner = players.get(c.ownerId);
      if (owner) owner.flags += 1;
    }

    let leader = null;
    for (const p of players.values()) {
      if (!leader) {
        leader = p;
        continue;
      }
      if (p.flags > leader.flags || (p.flags === leader.flags && p.score > leader.score)) {
        leader = p;
      }
    }

    crownLeaderId = leader && (leader.flags > 0 || leader.score > 0) ? leader.id : null;
    for (const p of players.values()) {
      p.crownActive = p.id === crownLeaderId;
    }
  }

  function ensurePlayer(id, meta = {}, authTs = roomStartTs) {
    let p = players.get(id);
    if (!p) {
      const safeTs = Number.isFinite(authTs) ? authTs : roomStartTs;
      p = {
        id,
        livery: typeof meta.livery === 'string' ? meta.livery : 'brass-classic',
        color: typeof meta.color === 'string' ? meta.color : '#f2c14e',
        score: 0,
        combo: 0,
        flags: 0,
        crownActive: false,
        lastSeq: -1,
        lastTickT: -Infinity,
        lastTickAuthTs: -Infinity,
        lastSeenTs: safeTs,
        lastClaimTs: -Infinity,
        lastHeavyClaimTs: -Infinity,
        alive: true,
        disconnected: false,
      };
      players.set(id, p);
    }
    return p;
  }

  function joinPlayer({ id, livery, color } = {}, explicitNowTs) {
    if (!isValidId(id)) {
      return { ok: false, reason: 'INVALID_PLAYER_ID' };
    }
    // R13-T06: always use authoritative clock; ignore client-supplied ts
    const authTs = resolveAuthTs(explicitNowTs);
    const p = ensurePlayer(id, { livery, color }, authTs);
    if (typeof livery === 'string') p.livery = livery;
    if (typeof color === 'string') p.color = color;
    p.lastSeenTs = Math.max(p.lastSeenTs, authTs);
    p.alive = true;
    p.disconnected = false;
    recomputeFlagsAndCrown();
    return { ok: true, player: { ...p } };
  }

  function registerLandmark(chimneyId) {
    if (!isValidId(chimneyId)) {
      return { ok: false, reason: 'INVALID_CHIMNEY_ID' };
    }
    if (landmarkSet.has(chimneyId)) {
      return { ok: true, reason: 'ALREADY_REGISTERED' };
    }
    if (landmarkSet.size >= MAX_LANDMARKS) {
      return { ok: false, reason: 'MAX_LANDMARKS_EXCEEDED' };
    }
    landmarkSet.add(chimneyId);
    return { ok: true, reason: 'OK' };
  }

  /**
   * Authoritative single-threaded arbitration for CLAIM_REQ.
   * Normal chimneys: first-come-first-served (cannot be flipped).
   * Landmark chimneys: flippable only with heavy drop (isHeavy: true) & HEAVY_COOLDOWN_MS elapsed.
   */
  function handleClaimReq(req, explicitNowTs) {
    if (!req || typeof req !== 'object') {
      return { ...recordDrop('MALFORMED_CLAIM'), ack: null };
    }
    // R13-T07: never trust client req.isLandmark for privilege escalation
    const { id, chimneyId, reqId, isHeavy = false, color, livery } = req;
    if (!isValidId(id)) {
      return { ...recordDrop('INVALID_PLAYER_ID'), ack: null };
    }
    if (!isValidId(chimneyId)) {
      return { ...recordDrop('INVALID_CHIMNEY_ID'), ack: null };
    }

    // R13-T07: native Map FIFO idempotency (cap 256), only when reqId is a non-empty string
    const hasValidReqId = typeof reqId === 'string' && reqId.trim().length > 0;
    const dedupKey = hasValidReqId ? `${id}:${reqId}` : null;
    if (dedupKey && claimDedup.has(dedupKey)) {
      const cached = claimDedup.get(dedupKey);
      return {
        accepted: cached.accepted,
        reason: cached.reason,
        ack: cached.ack ? { ...cached.ack } : null,
        duplicate: true,
      };
    }

    function finishClaim(result) {
      if (dedupKey) setClaimDedup(dedupKey, result);
      return result;
    }

    // R13-T06: reject trusting client req.ts; always use authoritative clock
    const nowTs = resolveAuthTs(explicitNowTs);
    if (!Number.isFinite(nowTs) || nowTs < roomStartTs) {
      return finishClaim({ ...recordDrop('INVALID_TIMESTAMP'), ack: null });
    }
    if (
      phase === PHASE.DAWN_FINISH
      || (Number.isFinite(roundDurationMs) && roundDurationMs > 0 && nowTs - roomStartTs >= roundDurationMs)
    ) {
      if (phase !== PHASE.DAWN_FINISH) {
        phase = PHASE.DAWN_FINISH;
        phaseStartTs = roomStartTs + roundDurationMs;
      }
      return finishClaim({ ...recordDrop('ROUND_FINISHED'), ack: null });
    }

    const player = ensurePlayer(id, { color, livery }, nowTs);
    if (typeof color === 'string') player.color = color;
    player.lastSeenTs = Math.max(player.lastSeenTs, nowTs);
    player.alive = true;
    player.disconnected = false;

    const existing = claims.get(chimneyId);
    // R13-T07: authoritative landmark whitelist check only
    const chimneyIsLandmark = landmarkSet.has(chimneyId);

    // Cooldown guard
    if (nowTs - player.lastClaimTs < DROP_COOLDOWN_MS) {
      return finishClaim({ ...recordDrop('DROP_COOLDOWN'), ack: null });
    }

    if (!existing) {
      if (isHeavy && nowTs - player.lastHeavyClaimTs < HEAVY_COOLDOWN_MS) {
        return finishClaim({ ...recordDrop('HEAVY_COOLDOWN'), ack: null });
      }
      const record = {
        chimneyId,
        ownerId: player.id,
        color: player.color,
        flippedCount: 0,
        ts: nowTs,
        isLandmark: chimneyIsLandmark,
      };
      claims.set(chimneyId, record);
      player.lastClaimTs = nowTs;
      if (isHeavy) player.lastHeavyClaimTs = nowTs;
      recomputeFlagsAndCrown();

      ackSeq += 1;
      const ack = {
        type: MSG.CLAIM_ACK,
        v: PROTOCOL_VERSION,
        roundId,
        ackSeq,
        ...record,
        crownLeaderId,
        action: 'CLAIMED',
      };
      return finishClaim({ accepted: true, reason: 'CLAIMED', ack });
    }

    // Existing owner logic
    if (!chimneyIsLandmark) {
      return finishClaim({ ...recordDrop('ALREADY_CLAIMED'), ack: null });
    }

    if (existing.ownerId === player.id) {
      return finishClaim({ ...recordDrop('ALREADY_OWNED'), ack: null });
    }

    if (!isHeavy) {
      return finishClaim({ ...recordDrop('LANDMARK_REQUIRES_HEAVY'), ack: null });
    }

    if (nowTs - player.lastHeavyClaimTs < HEAVY_COOLDOWN_MS) {
      return finishClaim({ ...recordDrop('HEAVY_COOLDOWN'), ack: null });
    }

    const updated = {
      chimneyId,
      ownerId: player.id,
      color: player.color,
      flippedCount: existing.flippedCount + 1,
      ts: nowTs,
      isLandmark: true,
    };
    claims.set(chimneyId, updated);
    player.lastClaimTs = nowTs;
    player.lastHeavyClaimTs = nowTs;
    recomputeFlagsAndCrown();

    ackSeq += 1;
    const ack = {
      type: MSG.CLAIM_ACK,
      v: PROTOCOL_VERSION,
      roundId,
      ackSeq,
      ...updated,
      crownLeaderId,
      action: 'FLIPPED',
    };
    return finishClaim({ accepted: true, reason: 'FLIPPED', ack });
  }

  /**
   * Local logic contract guard for STATE_TICK packets (~4~6 Hz).
   * Drops out-of-order seq, time-reversal t, abnormal score jumps, and multiplier over-caps.
   */
  function handleStateTick(tick, explicitNowTs) {
    if (!tick || typeof tick !== 'object') {
      return recordDrop('MALFORMED_TICK');
    }
    const {
      id,
      seq,
      t,
      score,
      combo = 0,
      comboMult = computeComboMult(combo),
      totalMult = 1,
      color,
      livery,
    } = tick;

    if (!isValidId(id)) return recordDrop('INVALID_PLAYER_ID');
    if (!Number.isInteger(seq) || seq < 0) return recordDrop('INVALID_SEQ');
    if (!Number.isFinite(t) || t < 0) return recordDrop('INVALID_TICK_TIME');
    if (!Number.isFinite(score) || score < 0) return recordDrop('INVALID_SCORE');
    if (!Number.isFinite(combo) || combo < 0) return recordDrop('INVALID_COMBO');

    // R13-T06: reject trusting client tick.t as authoritative room time
    const authNowTs = resolveAuthTs(explicitNowTs);
    const player = ensurePlayer(id, { color, livery }, authNowTs);

    if (seq <= player.lastSeq) {
      return recordDrop('OUT_OF_ORDER_SEQ');
    }
    if (t < player.lastTickT) {
      return recordDrop('TIME_REVERSAL');
    }
    if (score < player.score) {
      return recordDrop('SCORE_REVERSAL');
    }
    const deltaScore = score - player.score;
    if (deltaScore > maxScoreDelta) {
      return recordDrop('SCORE_JUMP_EXCEEDED');
    }

    // R13-T07: lightweight minimum interval guard (local logic contract guard, no sliding window; does not affect CLAIM_REQ)
    if (authNowTs - player.lastTickAuthTs < MIN_TICK_INTERVAL_MS) {
      return recordDrop('TICK_RATE_LIMITED');
    }

    // R13-T07: fix 5.5x crown cap loophole — trust ONLY authoritative player.crownActive === true
    const effectiveCrown = Boolean(player.crownActive === true);
    const multCheck = validateMultiplier({ totalMult, comboMult, crownActive: effectiveCrown });
    if (!multCheck.ok) {
      return recordDrop(multCheck.reason);
    }

    player.lastSeq = seq;
    player.lastTickT = t;
    player.lastTickAuthTs = authNowTs;
    player.lastSeenTs = Math.max(player.lastSeenTs, authNowTs);
    player.score = score;
    player.combo = combo;
    player.alive = true;
    player.disconnected = false;
    recomputeFlagsAndCrown();

    return { accepted: true, reason: 'OK', player: { ...player } };
  }

  /**
   * Advances / evaluates the unified room clock and emits PHASE_SYNC on change.
   */
  function syncPhase(explicitNowTs) {
    const safeNow = resolveAuthTs(explicitNowTs);
    const elapsedMs = Math.max(0, safeNow - roomStartTs);
    const wave = deriveAuroraWave(elapsedMs, {
      intervalMs: clampedAuroraIntervalMs,
      durationMs: auroraDurationMs,
      roundDurationMs,
    });

    const changed = wave.phase !== phase || wave.waveIndex !== currentWaveIndex;
    phase = wave.phase;
    phaseStartTs = roomStartTs + wave.phaseStartOffsetMs;
    currentWaveIndex = wave.waveIndex;

    const msg = {
      type: MSG.PHASE_SYNC,
      v: PROTOCOL_VERSION,
      roundId,
      roomSeed,
      phase,
      phaseStartTs,
      waveIndex: currentWaveIndex,
      inAurora: wave.inAurora,
      remainingMs: wave.remainingMs,
      auroraIntervalMs: clampedAuroraIntervalMs,
      auroraDurationMs,
      serverTs: safeNow,
    };

    return { changed, msg };
  }

  /**
   * Marks timed-out players as disconnected while preserving ALL claimed flags.
   */
  function sweepDisconnects(explicitNowTs) {
    const safeNow = resolveAuthTs(explicitNowTs);
    const newlyDisconnected = [];
    for (const p of players.values()) {
      if (p.alive && safeNow - p.lastSeenTs >= DISCONNECT_TIMEOUT_MS) {
        p.alive = false;
        p.disconnected = true;
        newlyDisconnected.push(p.id);
      }
    }
    return {
      newlyDisconnected,
      aliveCount: countAlivePlayers(),
      fallbackToPbGhost: shouldFallbackToPbGhost(),
    };
  }

  function countAlivePlayers() {
    let n = 0;
    for (const p of players.values()) {
      if (p.alive) n += 1;
    }
    return n;
  }

  function shouldFallbackToPbGhost() {
    return players.size > 0 && countAlivePlayers() === 0;
  }

  /**
   * Applies an authoritative CLAIM_ACK from the host / room into local replica state.
   */
  function applyRemoteAck(ack) {
    if (!ack || ack.type !== MSG.CLAIM_ACK || !isValidId(ack.chimneyId) || !isValidId(ack.ownerId)) {
      return { applied: false, reason: 'INVALID_ACK' };
    }
    if (ack.v !== undefined && ack.v !== PROTOCOL_VERSION) {
      return { applied: false, reason: 'PROTOCOL_VERSION_MISMATCH' };
    }
    if (ack.roundId !== undefined && ack.roundId !== roundId) {
      return { applied: false, reason: 'ROUND_MISMATCH' };
    }
    if (Number.isInteger(ack.ackSeq)) {
      const prevAckSeq = lastAckSeqByChimney.get(ack.chimneyId) ?? 0;
      if (ack.ackSeq <= prevAckSeq) {
        return { applied: false, reason: 'STALE_ACK_SEQ' };
      }
      lastAckSeqByChimney.set(ack.chimneyId, ack.ackSeq);
    }
    ensurePlayer(ack.ownerId, { color: ack.color }, Number.isFinite(ack.ts) ? ack.ts : roomStartTs);
    claims.set(ack.chimneyId, {
      chimneyId: ack.chimneyId,
      ownerId: ack.ownerId,
      color: ack.color,
      flippedCount: Number.isFinite(ack.flippedCount) ? ack.flippedCount : 0,
      ts: Number.isFinite(ack.ts) ? ack.ts : roomStartTs,
      isLandmark: Boolean(ack.isLandmark),
    });
    if (ack.isLandmark) landmarkSet.add(ack.chimneyId);
    recomputeFlagsAndCrown();
    return { applied: true, reason: 'OK' };
  }

  /**
   * Applies an authoritative PHASE_SYNC message into local replica state
   * with strict monotonic guards and cross-round isolation.
   */
  function applyRemotePhase(msg) {
    if (!msg || msg.type !== MSG.PHASE_SYNC || !Object.values(PHASE).includes(msg.phase)) {
      return { applied: false, reason: 'INVALID_PHASE' };
    }
    if (msg.v !== undefined && msg.v !== PROTOCOL_VERSION) {
      return { applied: false, reason: 'PROTOCOL_VERSION_MISMATCH' };
    }
    if (msg.roundId !== undefined && msg.roundId !== roundId) {
      return { applied: false, reason: 'ROUND_MISMATCH' };
    }
    // DAWN_FINISH is irreversible within the same round
    if (phase === PHASE.DAWN_FINISH) {
      return { applied: false, reason: 'ROUND_ALREADY_FINISHED' };
    }
    const nextWaveIndex = Number.isInteger(msg.waveIndex) ? msg.waveIndex : currentWaveIndex;
    const nextPhaseStartTs = Number.isFinite(msg.phaseStartTs) ? msg.phaseStartTs : phaseStartTs;

    if (nextWaveIndex < currentWaveIndex) {
      return { applied: false, reason: 'PHASE_REGRESSION_WAVE' };
    }
    if (nextPhaseStartTs < phaseStartTs) {
      return { applied: false, reason: 'PHASE_REGRESSION_TS' };
    }
    // Prevent bogus same-wave same-timestamp AURORA_RUSH -> NORMAL rollback;
    // legitimate AURORA_RUSH -> NORMAL at wave end has nextPhaseStartTs > phaseStartTs.
    if (
      nextWaveIndex === currentWaveIndex
      && nextPhaseStartTs === phaseStartTs
      && phase === PHASE.AURORA_RUSH
      && msg.phase === PHASE.NORMAL
    ) {
      return { applied: false, reason: 'PHASE_REGRESSION' };
    }

    phase = msg.phase;
    phaseStartTs = nextPhaseStartTs;
    currentWaveIndex = nextWaveIndex;
    return { applied: true, reason: 'OK' };
  }

  /**
   * Resets all round state cleanly and increments roundId to prevent cross-round bleed.
   */
  function resetRound(nextOptions = {}) {
    claims.clear();
    players.clear();
    claimDedup.clear();
    lastAckSeqByChimney.clear();
    droppedPackets = 0;
    for (const key of Object.keys(droppedByReason)) {
      delete droppedByReason[key];
    }
    crownLeaderId = null;
    phase = PHASE.NORMAL;
    currentWaveIndex = 0;
    ackSeq = 0;
    roundId += 1;

    if (typeof nextOptions.roomSeed === 'string' && nextOptions.roomSeed.trim().length > 0) {
      roomSeed = nextOptions.roomSeed;
    }
    roomStartTs = Number.isFinite(nextOptions.startTs)
      ? nextOptions.startTs
      : (hasCustomClock || !hasExplicitStartTs ? readClock() : roomStartTs);
    phaseStartTs = roomStartTs;

    if (Array.isArray(nextOptions.landmarks)) {
      const nextLandmarks = new Set();
      for (const id of nextOptions.landmarks) {
        if (!isValidId(id)) continue;
        if (!nextLandmarks.has(id) && nextLandmarks.size >= MAX_LANDMARKS) {
          throw new RangeError(`MAX_LANDMARKS_EXCEEDED: limit is ${MAX_LANDMARKS}`);
        }
        nextLandmarks.add(id);
      }
      landmarkSet.clear();
      for (const id of nextLandmarks) landmarkSet.add(id);
    }

    return {
      roundId,
      roomSeed,
      startTs: roomStartTs,
      landmarks: [...landmarkSet],
    };
  }

  function computeBelltowerFlipCount() {
    let belltowerFlipCount = 0;
    for (const c of claims.values()) {
      if (c.isLandmark || landmarkSet.has(c.chimneyId)) {
        const count = Number.isFinite(c.flippedCount) ? c.flippedCount : 0;
        if (count > belltowerFlipCount) belltowerFlipCount = count;
      }
    }
    return belltowerFlipCount;
  }

  /**
   * Builds the dawn FINISH_CARD summary snapshot (retains disconnected players and their flags).
   */
  function buildFinishCard(explicitNowTs) {
    const finishedAtTs = Number.isFinite(explicitNowTs) ? explicitNowTs : roomStartTs + roundDurationMs;
    recomputeFlagsAndCrown();
    const roster = [...players.values()]
      .map((p) => ({
        id: p.id,
        livery: p.livery,
        color: p.color,
        score: p.score,
        flags: p.flags,
        crownActive: p.crownActive,
        alive: p.alive,
        disconnected: p.disconnected,
      }))
      .sort((a, b) => b.flags - a.flags || b.score - a.score || a.id.localeCompare(b.id));

    return {
      type: MSG.FINISH_CARD,
      v: PROTOCOL_VERSION,
      roundId,
      roomSeed,
      finishedAtTs,
      totalClaims: claims.size,
      belltowerFlipCount: computeBelltowerFlipCount(),
      mvpId: roster.length > 0 ? roster[0].id : null,
      players: roster,
    };
  }

  function getSnapshot() {
    const claimsObj = {};
    for (const [k, v] of claims.entries()) {
      claimsObj[k] = { ...v };
    }
    const playersObj = {};
    for (const [k, v] of players.entries()) {
      playersObj[k] = { ...v };
    }
    return {
      v: PROTOCOL_VERSION,
      roundId,
      roomSeed,
      startTs: roomStartTs,
      phase,
      phaseStartTs,
      waveIndex: currentWaveIndex,
      ackSeq,
      auroraIntervalMs: clampedAuroraIntervalMs,
      auroraDurationMs,
      crownLeaderId,
      landmarks: [...landmarkSet],
      claims: claimsObj,
      players: playersObj,
      droppedPackets,
      droppedByReason: { ...droppedByReason },
    };
  }

  return {
    joinPlayer,
    registerLandmark,
    handleClaimReq,
    handleStateTick,
    syncPhase,
    sweepDisconnects,
    shouldFallbackToPbGhost,
    applyRemoteAck,
    applyRemotePhase,
    resetRound,
    buildFinishCard,
    getSnapshot,
  };
}
