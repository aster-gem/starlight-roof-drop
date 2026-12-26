/**
 * src/world/feel/ratchet_charge.js — M31-1A-01 / R14-T04
 * Pure ratchet charge tier, sweet-spot, overcharge warning & tuckPulse state machine.
 * Zero DOM, Canvas, Audio, or reverse dependency on render/ or audio/.
 */
import { CONSTANTS } from '../../core.js';

export const RATCHET_SHORT_TAP_MAX = 0.4;
export const TUCK_PULSE_MAX = 0.18;

function finiteNonNeg(value, fallback = 0) {
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function clampTuckPulse(value) {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(value, TUCK_PULSE_MAX);
}

/**
 * Pure evaluation of a hold duration against CONSTANTS thresholds.
 * Enforces BAL-06a (short tap < 0.4s -> tier 0, allowHeavy = false),
 * BAL-06c (heavyCooldown > 0 downgrades heavy/sweet-spot to normal),
 * R14-T04 overcharge furnace warning (holdSec > FORGE_WARN_START),
 * and capped visual tuckPulse (<= 0.18, never alters RELEASE_Y).
 */
export function evaluateRatchetCharge(holdSec, heavyCooldown = 0, options = {}) {
  const safeHold = finiteNonNeg(holdSec, 0);
  const safeCooldown = finiteNonNeg(heavyCooldown, 0);
  const minHold = Number.isFinite(options.minHold) && options.minHold > 0
    ? options.minHold
    : CONSTANTS.FORGE_MIN_HOLD;
  const fullHold = Number.isFinite(options.fullHold) && options.fullHold > 0
    ? options.fullHold
    : CONSTANTS.FORGE_FULL_HOLD;
  const warnStart = Number.isFinite(options.warnStart)
    ? options.warnStart
    : CONSTANTS.FORGE_WARN_START;
  const maxHold = Number.isFinite(options.maxHold)
    ? options.maxHold
    : CONSTANTS.FORGE_MAX_HOLD;

  // BAL-06a: short press strictly below 0.4s never triggers charge/heavy.
  if (safeHold < RATCHET_SHORT_TAP_MAX) {
    return {
      holdSec: safeHold,
      tier: 0,
      rawTier: 0,
      progress: Math.min(1, safeHold / minHold),
      sweetSpot: false,
      rawSweetSpot: false,
      overcharged: false,
      forgeWarn: false,
      warnProgress: 0,
      tuckPulse: 0,
      allowHeavy: false,
      downgradedByCooldown: false,
    };
  }

  let rawTier = 0;
  if (safeHold >= fullHold) {
    rawTier = 2;
  } else if (safeHold >= minHold) {
    rawTier = 1;
  } else {
    rawTier = 0;
  }

  const inSweetSpot = safeHold >= minHold && safeHold <= fullHold;
  const overcharged = safeHold > warnStart;
  const warnSpan = Math.max(0.001, maxHold - warnStart);
  const warnProgress = overcharged ? Math.min(1, (safeHold - warnStart) / warnSpan) : 0;
  const coolingDown = safeCooldown > 0;
  const wouldAllowHeavy = rawTier >= 1;
  const allowHeavy = wouldAllowHeavy && !coolingDown;
  const downgradedByCooldown = wouldAllowHeavy && coolingDown;
  const effectiveTier = downgradedByCooldown ? 0 : rawTier;
  const progress = Math.min(1, safeHold / fullHold);
  const tuckPulse = coolingDown
    ? 0
    : clampTuckPulse(progress * 0.14 + (inSweetSpot ? 0.04 : 0) + (overcharged ? warnProgress * 0.04 : 0));

  return {
    holdSec: Math.min(safeHold, Math.max(maxHold, fullHold)),
    tier: effectiveTier,
    rawTier,
    progress,
    sweetSpot: inSweetSpot && !coolingDown,
    rawSweetSpot: inSweetSpot,
    overcharged,
    forgeWarn: overcharged,
    warnProgress,
    tuckPulse,
    allowHeavy,
    downgradedByCooldown,
  };
}

/**
 * Stateful ratchet charge tracker emitting one-shot `ratchetTick` edge flags.
 */
export function createRatchetChargeState() {
  return {
    holding: false,
    holdSec: 0,
    tier: 0,
    rawTier: 0,
    sweetSpot: false,
    overcharged: false,
    forgeWarn: false,
    warnProgress: 0,
    tuckPulse: 0,
    allowHeavy: false,
    downgradedByCooldown: false,
    lastRatchetTier: 0,
    cooldownBlockedHold: false,
  };
}

export function resetRatchetCharge(state) {
  if (!state || typeof state !== 'object') return;
  state.holding = false;
  state.holdSec = 0;
  state.tier = 0;
  state.rawTier = 0;
  state.sweetSpot = false;
  state.overcharged = false;
  state.forgeWarn = false;
  state.warnProgress = 0;
  state.tuckPulse = 0;
  state.allowHeavy = false;
  state.downgradedByCooldown = false;
  state.lastRatchetTier = 0;
  state.cooldownBlockedHold = false;
}

/**
 * Advance ratchet charge by fixed dt.
 * Invalid dt (<= 0 or non-finite) leaves state untouched and returns ratchetTick: false.
 * R14-T04: If player holds continuously while heavyCooldown > 0, reaching cooldown === 0
 * does NOT emit a delayed ratchetTick until the player releases and starts a fresh hold.
 */
export function stepRatchetCharge(state, holding, dt, heavyCooldown = 0, options = {}) {
  if (!state || typeof state !== 'object') {
    return {
      holdSec: 0,
      tier: 0,
      sweetSpot: false,
      overcharged: false,
      forgeWarn: false,
      warnProgress: 0,
      tuckPulse: 0,
      allowHeavy: false,
      downgradedByCooldown: false,
      ratchetTick: false,
      ratchetDirection: 0,
      released: false,
    };
  }

  if (!Number.isFinite(dt) || dt <= 0) {
    return {
      holdSec: state.holdSec,
      tier: state.tier,
      sweetSpot: state.sweetSpot,
      overcharged: Boolean(state.overcharged),
      forgeWarn: Boolean(state.forgeWarn),
      warnProgress: Number.isFinite(state.warnProgress) ? state.warnProgress : 0,
      tuckPulse: clampTuckPulse(state.tuckPulse),
      allowHeavy: state.allowHeavy,
      downgradedByCooldown: state.downgradedByCooldown,
      ratchetTick: false,
      ratchetDirection: 0,
      released: false,
    };
  }

  const safeCooldown = finiteNonNeg(heavyCooldown, 0);
  const isHolding = Boolean(holding);
  const wasHolding = state.holding;

  if (!isHolding) {
    const releaseEval = wasHolding
      ? evaluateRatchetCharge(state.holdSec, safeCooldown, options)
      : evaluateRatchetCharge(0, safeCooldown, options);
    resetRatchetCharge(state);
    return {
      ...releaseEval,
      ratchetTick: false,
      ratchetDirection: 0,
      released: wasHolding,
    };
  }

  if (!wasHolding) {
    state.cooldownBlockedHold = safeCooldown > 0;
  } else if (safeCooldown > 0) {
    state.cooldownBlockedHold = true;
  }

  state.holding = true;
  state.holdSec += dt;
  const evaluated = evaluateRatchetCharge(state.holdSec, safeCooldown, options);

  let ratchetTick = false;
  let ratchetDirection = 0;
  if (state.cooldownBlockedHold) {
    // Suppress delayed ratchetTick when cooldown expires mid-hold.
    state.lastRatchetTier = evaluated.tier;
  } else if (evaluated.tier !== state.lastRatchetTier) {
    ratchetTick = true;
    ratchetDirection = evaluated.tier > state.lastRatchetTier ? 1 : -1;
    state.lastRatchetTier = evaluated.tier;
  }

  state.tier = evaluated.tier;
  state.rawTier = evaluated.rawTier;
  state.sweetSpot = evaluated.sweetSpot;
  state.overcharged = evaluated.overcharged;
  state.forgeWarn = evaluated.forgeWarn;
  state.warnProgress = evaluated.warnProgress;
  state.tuckPulse = evaluated.tuckPulse;
  state.allowHeavy = evaluated.allowHeavy;
  state.downgradedByCooldown = evaluated.downgradedByCooldown;

  return {
    ...evaluated,
    ratchetTick,
    ratchetDirection,
    released: false,
  };
}
