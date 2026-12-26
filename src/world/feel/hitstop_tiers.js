/**
 * src/world/feel/hitstop_tiers.js — M31-1A-04 / R13-T03 / R14-T06
 * Tiered hitstop scheduler (light / medium / heavy / bell_shatter / shatter)
 * + Round 13/14 authoritative two-tier micro-hitstop contract:
 *   - CLAIMED (normal chimney, authoritative confirm only): <= 35ms (28ms)
 *   - FLIPPED (belltower local-only impact): <= 40ms (40ms, scope: 'local')
 *   - BELL_SHATTER: 35ms (0.035s)
 *   - SHATTER: capped to <= 45ms (HITSTOP_MAX_CAP = 0.045s)
 *   - Minimum cooldown between hitstops: >= 400ms (non-stacking)
 *   - Local landing squash-rebound (zero freeze): <= 90ms
 *   - ALREADY_CLAIMED yield feedback: <= 80ms
 *
 * Multiplayer fairness invariant (R14-T06):
 *   - NEVER freezes authoritative physics clock (`pauseMotion: false` in multiplayer)
 *   - Local visual interpolation/micro-rebound only (`pauseVisualOnly`)
 *   - NEVER modifies dt, NEVER shakes opponent screen, NEVER freezes input sampling
 */
import { CONSTANTS } from '../../core.js';

export const CLAIMED_HITSTOP_MAX_MS = 35;
export const FLIPPED_HITSTOP_MAX_MS = 40;
export const HITSTOP_COOLDOWN_MS = 400;
export const CHIMNEY_SQUASH_REBOUND_MS = 90;
export const ALREADY_CLAIMED_YIELD_MS = 80;
export const HITSTOP_MAX_CAP = 0.045;
export const HIGH_COMBO_SCALE_CAP = 1.12;

export const HITSTOP_DURATIONS = Object.freeze({
  light: 0.022,
  medium: CONSTANTS.HITSTOP_BANK_SHOT, // 0.032s
  heavy: Math.min(CONSTANTS.HITSTOP_CHARGE_SLAM, HITSTOP_MAX_CAP), // 0.045s
  bell_shatter: 0.035, // 35ms (R14-T06)
  shatter: Math.min(CONSTANTS.HITSTOP_SHATTER, HITSTOP_MAX_CAP), // capped from 0.060s -> 0.045s
  claimed: 0.028, // 28ms <= 35ms
  flipped: 0.04, // 40ms <= 40ms (local belltower impact)
});

export const HITSTOP_TIERS = Object.freeze({
  CLAIMED: Object.freeze({
    id: 'CLAIMED',
    durationMs: 28,
    maxDurationMs: CLAIMED_HITSTOP_MAX_MS,
    durationSec: 0.028,
    scope: 'local',
    requiresAuthorityConfirm: true,
    cooldownMs: HITSTOP_COOLDOWN_MS,
  }),
  FLIPPED: Object.freeze({
    id: 'FLIPPED',
    durationMs: 40,
    maxDurationMs: FLIPPED_HITSTOP_MAX_MS,
    durationSec: 0.04,
    scope: 'local',
    requiresAuthorityConfirm: true,
    cooldownMs: HITSTOP_COOLDOWN_MS,
  }),
  BELL_SHATTER: Object.freeze({
    id: 'BELL_SHATTER',
    durationMs: 35,
    maxDurationMs: 35,
    durationSec: HITSTOP_DURATIONS.bell_shatter,
    scope: 'local',
    requiresAuthorityConfirm: false,
    cooldownMs: 0,
  }),
  SHATTER: Object.freeze({
    id: 'SHATTER',
    durationMs: Math.round(HITSTOP_DURATIONS.shatter * 1000),
    maxDurationMs: Math.round(HITSTOP_MAX_CAP * 1000),
    durationSec: HITSTOP_DURATIONS.shatter,
    scope: 'local',
    requiresAuthorityConfirm: false,
    cooldownMs: 0,
  }),
});

export function createHitstopState(options = {}) {
  return {
    remaining: 0,
    tier: null,
    active: false,
    scope: 'local',
    multiplayer: Boolean(options.multiplayer),
    lastTriggeredAtMs: -Infinity,
  };
}

export function resetHitstop(state) {
  if (!state || typeof state !== 'object') return;
  state.remaining = 0;
  state.tier = null;
  state.active = false;
  state.scope = 'local';
  state.lastTriggeredAtMs = -Infinity;
}

/**
 * Pure helper for physics.js to route all hitstop updates through HITSTOP_DURATIONS
 * and HITSTOP_MAX_CAP (0.045s) without silently dropping any tier.
 */
export function applyPhysicsHitstop(state, tier = 'light') {
  if (!state || typeof state !== 'object') return 0;
  const rawDur = Object.prototype.hasOwnProperty.call(HITSTOP_DURATIONS, tier)
    ? HITSTOP_DURATIONS[tier]
    : 0;
  const clampedDur = Number.isFinite(rawDur) && rawDur > 0
    ? Math.min(rawDur, HITSTOP_MAX_CAP)
    : 0;
  const prev = Number.isFinite(state.hitstopTimer) && state.hitstopTimer > 0
    ? state.hitstopTimer
    : 0;
  state.hitstopTimer = Math.min(Math.max(prev, clampedDur), HITSTOP_MAX_CAP);
  return state.hitstopTimer;
}

/**
 * Visual-only high-combo scale (combo >= 5, capped <= 1.12x).
 * Locked to 1.0x when reducedMotion is enabled. Never alters collision or velocity.
 */
export function getHighComboVisualScale(combo, { reducedMotion = false } = {}) {
  if (reducedMotion === true || !Number.isFinite(combo) || combo < 5) {
    return 1.0;
  }
  const extra = Math.min(HIGH_COMBO_SCALE_CAP - 1.0, (combo - 4) * 0.02);
  return Math.min(HIGH_COMBO_SCALE_CAP, 1.0 + extra);
}

/**
 * Trigger a hitstop tier using upgrade-only (Math.max) semantics.
 * Never accumulates duration across rapid combo hits.
 * In multiplayer mode, never freezes authoritative physics clock (`pauseMotion: false`).
 */
export function triggerHitstop(state, tier = 'light', options = {}) {
  const isMultiplayer = Boolean(options.multiplayer || state?.multiplayer);
  if (!state || typeof state !== 'object') {
    return {
      active: false,
      remaining: 0,
      tier: null,
      scope: 'local',
      pauseMotion: false,
      pauseVisualOnly: false,
      allowInputSampling: true,
    };
  }

  const dur = Object.prototype.hasOwnProperty.call(HITSTOP_DURATIONS, tier)
    ? HITSTOP_DURATIONS[tier]
    : 0;
  const clampedDur = Number.isFinite(dur) && dur > 0 ? Math.min(dur, HITSTOP_MAX_CAP) : 0;

  if (clampedDur > state.remaining) {
    state.remaining = clampedDur;
    state.tier = tier;
  } else {
    state.remaining = Math.min(Math.max(0, state.remaining), HITSTOP_MAX_CAP);
  }
  state.active = state.remaining > 0;
  state.scope = 'local';

  return {
    active: state.active,
    remaining: state.remaining,
    tier: state.tier,
    scope: state.scope,
    pauseMotion: isMultiplayer ? false : state.active,
    pauseVisualOnly: state.active,
    allowInputSampling: true,
  };
}

/**
 * Trigger Round 13/14 authoritative two-tier micro-hitstop ('CLAIMED' or 'FLIPPED').
 * Enforces:
 *   1. Authoritative confirmation required (zero predictive hitstop).
 *   2. Non-stacking cooldown >= 400ms.
 *   3. Local-only scope (never shakes defender screen, never freezes physics clock or input).
 */
export function triggerAuthoritativeHitstop(state, kind, { confirmed = false, nowMs = 0 } = {}) {
  const spec = kind === 'FLIPPED' ? HITSTOP_TIERS.FLIPPED : kind === 'CLAIMED' ? HITSTOP_TIERS.CLAIMED : null;
  if (!state || typeof state !== 'object' || !spec || confirmed !== true || !Number.isFinite(nowMs)) {
    return {
      triggered: false,
      reason: !spec ? 'unknown_tier' : confirmed !== true ? 'unconfirmed' : 'invalid_args',
      active: Boolean(state?.active),
      remaining: Number.isFinite(state?.remaining) ? state.remaining : 0,
      tier: state?.tier ?? null,
      scope: 'local',
      pauseMotion: false,
      pauseVisualOnly: Boolean(state?.active),
      allowInputSampling: true,
    };
  }

  if (nowMs - state.lastTriggeredAtMs < HITSTOP_COOLDOWN_MS) {
    return {
      triggered: false,
      reason: 'cooldown',
      active: state.active,
      remaining: state.remaining,
      tier: state.tier,
      scope: 'local',
      pauseMotion: false,
      pauseVisualOnly: state.active,
      allowInputSampling: true,
    };
  }

  const nextSec = Math.min(spec.durationSec, spec.maxDurationMs / 1000, HITSTOP_MAX_CAP);
  // Upgrade-only (Math.max), never stacks
  state.remaining = Math.max(state.remaining, nextSec);
  state.tier = spec.id;
  state.scope = spec.scope;
  state.active = state.remaining > 0;
  state.lastTriggeredAtMs = nowMs;

  return {
    triggered: true,
    reason: 'ok',
    active: state.active,
    remaining: state.remaining,
    tier: state.tier,
    scope: spec.scope,
    durationMs: spec.durationMs,
    pauseMotion: false,
    pauseVisualOnly: state.active,
    allowInputSampling: true,
  };
}

/**
 * Advance hitstop remaining duration.
 * Invalid dt (<= 0 or non-finite) is safely skipped without corrupting state.
 * In multiplayer mode, never freezes authoritative physics clock (`pauseMotion: false`).
 */
export function stepHitstop(state, dt, options = {}) {
  const isMultiplayer = Boolean(options.multiplayer || state?.multiplayer);
  if (!state || typeof state !== 'object') {
    return {
      active: false,
      remaining: 0,
      tier: null,
      scope: 'local',
      pauseMotion: false,
      pauseVisualOnly: false,
      allowInputSampling: true,
    };
  }

  if (!Number.isFinite(state.remaining) || state.remaining < 0) {
    state.remaining = 0;
  }
  if (state.remaining > HITSTOP_MAX_CAP) {
    state.remaining = HITSTOP_MAX_CAP;
  }

  if (Number.isFinite(dt) && dt > 0 && state.remaining > 0) {
    state.remaining = Math.max(0, state.remaining - dt);
    if (state.remaining === 0) {
      state.tier = null;
    }
  }

  state.active = state.remaining > 0;
  return {
    active: state.active,
    remaining: state.remaining,
    tier: state.tier,
    scope: 'local',
    pauseMotion: isMultiplayer ? false : state.active,
    pauseVisualOnly: state.active,
    allowInputSampling: true,
  };
}
