/**
 * src/render/motion/chimney_recoil.js — R2-MOT-04
 * Pure motion module for chimney impact squash-and-stretch recoil.
 *
 * Hard constraints:
 * - Max width/height compression/stretch strictly <= 8% (0.08)
 * - Soft damped settle duration: 0.22s
 * - Anchor locked to chimney bottom edge (base never lifts off roof)
 * - Zero offscreen allocation, zero shadowBlur, zero per-frame GC
 */

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

export const CHIMNEY_RECOIL_CONSTANTS = Object.freeze({
  DURATION_SEC: 0.22,
  MAX_SQUASH: 0.08, // <= 8% width/height deformation
  REDUCED_MOTION_SCALE: 0.3,
  ANCHOR: 'bottom',
});

export function createChimneyRecoilOut() {
  return {
    active: false,
    progress: 1,
    scaleX: 1,
    scaleY: 1,
    offsetY: 0,
    anchor: CHIMNEY_RECOIL_CONSTANTS.ANCHOR,
  };
}

/**
 * Compute damped elastic squash & stretch for a chimney hit timer (seconds remaining).
 * Supports both raw remaining timer (0..DURATION_SEC) and longer house hearthPopTimer
 * by clamping activation to the initial 0.22s window when `totalDurationSec` is passed.
 */
export function computeChimneyRecoil(timerSec, reducedMotion = false, out = createChimneyRecoilOut(), totalDurationSec = null) {
  const remaining = Number.isFinite(timerSec) ? timerSec : 0;
  const dur = CHIMNEY_RECOIL_CONSTANTS.DURATION_SEC;

  let elapsed = 0;
  if (Number.isFinite(totalDurationSec) && totalDurationSec > dur) {
    elapsed = totalDurationSec - remaining;
  } else {
    elapsed = dur - remaining;
  }

  if (remaining <= 0 || elapsed < 0 || elapsed >= dur) {
    out.active = false;
    out.progress = 1;
    out.scaleX = 1;
    out.scaleY = 1;
    out.offsetY = 0;
    out.anchor = CHIMNEY_RECOIL_CONSTANTS.ANCHOR;
    return out;
  }

  const p = clamp(elapsed / dur, 0, 1);
  // Damped single-bounce curve: fast squash -> gentle overshoot stretch -> rest
  const envelope = Math.pow(1 - p, 1.85);
  const wave = Math.sin(p * Math.PI * 2.15);
  const rmScale = reducedMotion ? CHIMNEY_RECOIL_CONSTANTS.REDUCED_MOTION_SCALE : 1;
  const amp = CHIMNEY_RECOIL_CONSTANTS.MAX_SQUASH * envelope * wave * rmScale;

  // Volume-preserving squash & stretch strictly bounded within [1 - 0.08, 1 + 0.08]
  out.active = true;
  out.progress = p;
  out.scaleX = clamp(1 + amp, 1 - CHIMNEY_RECOIL_CONSTANTS.MAX_SQUASH, 1 + CHIMNEY_RECOIL_CONSTANTS.MAX_SQUASH);
  out.scaleY = clamp(1 - amp, 1 - CHIMNEY_RECOIL_CONSTANTS.MAX_SQUASH, 1 + CHIMNEY_RECOIL_CONSTANTS.MAX_SQUASH);
  out.offsetY = 0;
  out.anchor = CHIMNEY_RECOIL_CONSTANTS.ANCHOR;
  return out;
}

/**
 * Apply bottom-anchored scale transform so the chimney base never lifts off the roof.
 */
export function applyChimneyRecoilTransform(ctx, centerX, bottomY, recoil) {
  if (!ctx || !recoil || !recoil.active) return false;
  ctx.translate(centerX, bottomY);
  ctx.scale(recoil.scaleX, recoil.scaleY);
  ctx.translate(-centerX, -bottomY);
  return true;
}
