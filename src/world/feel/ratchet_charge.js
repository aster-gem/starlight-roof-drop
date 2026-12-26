/**
 * src/world/feel/ratchet_charge.js — M31-1A-01
 * Pure ratchet charge tier & sweet-spot state machine.
 * Zero DOM, Canvas, Audio, or reverse dependency on render/ or audio/.
 */
import { CONSTANTS } from '../../core.js';

export const RATCHET_SHORT_TAP_MAX = 0.4;

function finiteNonNeg(value, fallback = 0) {
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

/**
 * Pure evaluation of a hold duration against CONSTANTS thresholds.
 * Enforces BAL-06a (short tap < 0.4s -> tier 0, allowHeavy = false)
 * and BAL-06c (heavyCooldown > 0 downgrades heavy/sweet-spot to normal).
 */
export function evaluateRatchetCharge(holdSec, heavyCooldown = 0, options = {}) {
  const safeHold = finiteNonNeg(holdSec, 0);
  const safeCooldown = finiteNonNeg(heavyCooldown, 0);
  const minHold = CONSTANTS.FORGE_MIN_HOLD;
  const fullHold = CONSTANTS.FORGE_FULL_HOLD;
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
      progress: safeHold / minHold,
      sweetSpot: false,
      overcharged: false,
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
  const coolingDown = safeCooldown > 0;
  const wouldAllowHeavy = rawTier >= 1;
  const allowHeavy = wouldAllowHeavy && !coolingDown;
  const downgradedByCooldown = wouldAllowHeavy && coolingDown;
  const effectiveTier = downgradedByCooldown ? 0 : rawTier;

  return {
    holdSec: Math.min(safeHold, Math.max(maxHold, fullHold)),
    tier: effectiveTier,
    rawTier,
    progress: Math.min(1, safeHold / fullHold),
    sweetSpot: inSweetSpot && !coolingDown,
    rawSweetSpot: inSweetSpot,
    overcharged,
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
    allowHeavy: false,
    downgradedByCooldown: false,
    lastRatchetTier: 0,
  };
}

export function resetRatchetCharge(state) {
  if (!state || typeof state !== 'object') return;
  state.holding = false;
  state.holdSec = 0;
  state.tier = 0;
  state.rawTier = 0;
  state.sweetSpot = false;
  state.allowHeavy = false;
  state.downgradedByCooldown = false;
  state.lastRatchetTier = 0;
}

/**
 * Advance ratchet charge by fixed dt.
 * Invalid dt (<= 0 or non-finite) leaves state untouched and returns ratchetTick: false.
 */
export function stepRatchetCharge(state, holding, dt, heavyCooldown = 0) {
  if (!state || typeof state !== 'object') {
    return {
      holdSec: 0,
      tier: 0,
      sweetSpot: false,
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
      ? evaluateRatchetCharge(state.holdSec, safeCooldown)
      : evaluateRatchetCharge(0, safeCooldown);
    resetRatchetCharge(state);
    return {
      ...releaseEval,
      ratchetTick: false,
      ratchetDirection: 0,
      released: wasHolding,
    };
  }

  state.holding = true;
  state.holdSec += dt;
  const evaluated = evaluateRatchetCharge(state.holdSec, safeCooldown);

  let ratchetTick = false;
  let ratchetDirection = 0;
  if (evaluated.tier !== state.lastRatchetTier) {
    ratchetTick = true;
    ratchetDirection = evaluated.tier > state.lastRatchetTier ? 1 : -1;
    state.lastRatchetTier = evaluated.tier;
  }

  state.tier = evaluated.tier;
  state.rawTier = evaluated.rawTier;
  state.sweetSpot = evaluated.sweetSpot;
  state.allowHeavy = evaluated.allowHeavy;
  state.downgradedByCooldown = evaluated.downgradedByCooldown;

  return {
    ...evaluated,
    ratchetTick,
    ratchetDirection,
    released: false,
  };
}
