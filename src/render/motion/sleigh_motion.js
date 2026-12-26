/**
 * src/render/motion/sleigh_motion.js — R2-MOT-01
 * Pure motion module for sleigh hover breathing, charge nose-down pitch,
 * release recoil overshoot, damped bellShake driver, and cached gradient params.
 *
 * Hard constraints:
 * - Zero ctx.shadowBlur
 * - Zero per-frame gradient or object allocation (supports reusable `out` buffer)
 * - Respects `reducedMotion` scaling
 */

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

export const SLEIGH_MOTION_CONSTANTS = Object.freeze({
  BASE_SCALE: 1.08,
  BREATH_FREQ_HZ: 1.35,
  BREATH_AMP_PX: 3.2,
  BREATH_PITCH_RAD: 0.022,
  CHARGE_PITCH_MAX_RAD: 0.18, // ~10.3 deg nose-down
  CHARGE_PITCH_RATE: 0.45,
  TUCK_DROP_PX: 5.0,
  RECOIL_LIFT_PX: 6.0,
  STARTLE_FREQ: 65,
  STARTLE_AMP_PX: 2.5,
  REDUCED_MOTION_SCALE: 0.3,
  BELL_STIFFNESS: 48.0,
  BELL_DAMPING: 6.2,
  BELL_MAX_AMPLITUDE: 1.0,
});

// Pre-allocated gradient stop configurations (immutable, zero per-frame alloc)
export const LAMP_CONE_STOPS_NORMAL = Object.freeze([
  Object.freeze({ offset: 0, color: 'rgba(255, 224, 102, 0.34)' }),
  Object.freeze({ offset: 0.55, color: 'rgba(255, 214, 120, 0.09)' }),
  Object.freeze({ offset: 1, color: 'rgba(255, 214, 120, 0)' }),
]);

export const LAMP_CONE_STOPS_HIGH_COMBO = Object.freeze([
  Object.freeze({ offset: 0, color: 'rgba(255, 248, 210, 0.56)' }),
  Object.freeze({ offset: 0.55, color: 'rgba(255, 214, 120, 0.09)' }),
  Object.freeze({ offset: 1, color: 'rgba(255, 214, 120, 0)' }),
]);

export const SCARF_GRADIENT_STOPS_FEVER = Object.freeze([
  Object.freeze({ offset: 0, color: '#FFE066' }),
  Object.freeze({ offset: 0.5, color: '#5CE6C0' }),
  Object.freeze({ offset: 1, color: 'rgba(92, 230, 192, 0.25)' }),
]);

/**
 * WeakMap cache for CanvasGradient objects keyed by ctx -> slot map.
 * Avoids rebuilding createRadialGradient / createLinearGradient every frame.
 */
const _lampConeCache = new WeakMap();
const _scarfGradCache = new WeakMap();

export function getCachedLampConeGradient(ctx, isHighCombo) {
  if (!ctx || typeof ctx.createRadialGradient !== 'function') return null;
  let slots = _lampConeCache.get(ctx);
  if (!slots) {
    slots = { normal: null, high: null };
    _lampConeCache.set(ctx, slots);
  }
  const key = isHighCombo ? 'high' : 'normal';
  if (!slots[key]) {
    const grad = ctx.createRadialGradient(28, -3, 2, 72, 2, 86);
    const stops = isHighCombo ? LAMP_CONE_STOPS_HIGH_COMBO : LAMP_CONE_STOPS_NORMAL;
    for (let i = 0; i < stops.length; i++) {
      grad.addColorStop(stops[i].offset, stops[i].color);
    }
    slots[key] = grad;
  }
  return slots[key];
}

export function getCachedScarfGradient(ctx, feverActive, colorHex) {
  if (!ctx || typeof ctx.createLinearGradient !== 'function') return null;
  let map = _scarfGradCache.get(ctx);
  if (!map) {
    map = new Map();
    _scarfGradCache.set(ctx, map);
  }
  const key = feverActive ? 'fever' : String(colorHex || '#E84A5F');
  let grad = map.get(key);
  if (!grad) {
    grad = ctx.createLinearGradient(-44, 0, 8, 0);
    if (feverActive) {
      for (let i = 0; i < SCARF_GRADIENT_STOPS_FEVER.length; i++) {
        grad.addColorStop(SCARF_GRADIENT_STOPS_FEVER[i].offset, SCARF_GRADIENT_STOPS_FEVER[i].color);
      }
    } else {
      grad.addColorStop(0, key);
      grad.addColorStop(1, 'rgba(255, 240, 224, 0.28)');
    }
    // Keep cache strictly bounded (max 12 livery entries)
    if (map.size >= 12 && !map.has(key)) {
      const oldest = map.keys().next().value;
      map.delete(oldest);
    }
    map.set(key, grad);
  }
  return grad;
}

/**
 * Create a mutable bell-shake spring state object (allocate once per sleigh).
 */
export function createBellShakeState() {
  return {
    angle: 0,
    velocity: 0,
    energy: 0,
    ringPhase: 0,
  };
}

/**
 * Trigger a damped impulse on the prow bell (drop, bell chime, or fever burst).
 */
export function impulseBellShake(bellState, strength = 0.65, reducedMotion = false) {
  if (!bellState) return 0;
  const scale = reducedMotion ? SLEIGH_MOTION_CONSTANTS.REDUCED_MOTION_SCALE : 1;
  const s = clamp(strength, 0, SLEIGH_MOTION_CONSTANTS.BELL_MAX_AMPLITUDE) * scale;
  bellState.velocity = clamp(bellState.velocity + s * 6.5, -10, 10);
  bellState.energy = clamp(Math.max(bellState.energy, s), 0, SLEIGH_MOTION_CONSTANTS.BELL_MAX_AMPLITUDE);
  return bellState.energy;
}

/**
 * Advance damped harmonic bell shake without allocating objects.
 * Returns normalized shake value in [0, 1] for drawProwBell / bellShake consumers.
 */
export function stepBellShake(bellState, dt, reducedMotion = false) {
  if (!bellState) return 0;
  const safeDt = clamp(dt || 0, 0, 0.05);
  if (safeDt <= 0) return bellState.energy;
  const { BELL_STIFFNESS, BELL_DAMPING, REDUCED_MOTION_SCALE } = SLEIGH_MOTION_CONSTANTS;
  const accel = -BELL_STIFFNESS * bellState.angle - BELL_DAMPING * bellState.velocity;
  bellState.velocity += accel * safeDt;
  bellState.angle += bellState.velocity * safeDt;
  bellState.energy = Math.max(0, bellState.energy - safeDt * 1.45);
  if (Math.abs(bellState.angle) < 0.001 && Math.abs(bellState.velocity) < 0.005) {
    bellState.angle = 0;
    bellState.velocity = 0;
  }
  const scale = reducedMotion ? REDUCED_MOTION_SCALE : 1;
  bellState.ringPhase = (bellState.ringPhase + safeDt * 8.0 * scale) % (Math.PI * 2);
  return clamp(Math.max(Math.abs(bellState.angle), bellState.energy) * scale, 0, 1);
}

/**
 * Compute reusable sleigh micro-motion transform into `out` (zero GC per frame).
 */
export function createSleighMotionOut() {
  return {
    offsetX: 0,
    offsetY: 0,
    pitch: 0,
    scaleX: SLEIGH_MOTION_CONSTANTS.BASE_SCALE,
    scaleY: SLEIGH_MOTION_CONSTANTS.BASE_SCALE,
    breathY: 0,
    chargePitch: 0,
    startleX: 0,
    bellShake: 0,
  };
}

export function computeSleighMotion(params, out = createSleighMotionOut()) {
  const p = params || {};
  const t = Number.isFinite(p.timeSec) ? p.timeSec : 0;
  const tilt = Number.isFinite(p.tilt) ? p.tilt : 0;
  const tuck = clamp(Number.isFinite(p.tuckPulse) ? p.tuckPulse : 0, 0, 1);
  const recoil = clamp(Number.isFinite(p.recoilPulse) ? p.recoilPulse : 0, 0, 1);
  const isCharging = Boolean(p.isCharging);
  const holdTime = Number.isFinite(p.holdTime) ? Math.max(0, p.holdTime) : 0;
  const startleTimer = Number.isFinite(p.startleTimer) ? Math.max(0, p.startleTimer) : 0;
  const reducedMotion = Boolean(p.reducedMotion);
  const rmScale = reducedMotion ? SLEIGH_MOTION_CONSTANTS.REDUCED_MOTION_SCALE : 1;

  const omega = t * SLEIGH_MOTION_CONSTANTS.BREATH_FREQ_HZ * Math.PI * 2;
  const breathY = Math.sin(omega) * SLEIGH_MOTION_CONSTANTS.BREATH_AMP_PX * rmScale;
  const breathPitch = Math.cos(omega) * SLEIGH_MOTION_CONSTANTS.BREATH_PITCH_RAD * rmScale;

  const rawChargePitch = isCharging
    ? Math.min(SLEIGH_MOTION_CONSTANTS.CHARGE_PITCH_MAX_RAD, holdTime * SLEIGH_MOTION_CONSTANTS.CHARGE_PITCH_RATE)
    : 0;
  const chargePitch = rawChargePitch * rmScale;

  const startleX = startleTimer > 0
    ? Math.sin(t * SLEIGH_MOTION_CONSTANTS.STARTLE_FREQ) * SLEIGH_MOTION_CONSTANTS.STARTLE_AMP_PX * rmScale
    : 0;

  const sc = SLEIGH_MOTION_CONSTANTS.BASE_SCALE;
  const scaleX = sc * (1 + (tuck * 0.08 - recoil * 0.04) * rmScale);
  const scaleY = sc * (1 + (-tuck * 0.10 + recoil * 0.05) * rmScale);

  const offsetY = breathY + (tuck * SLEIGH_MOTION_CONSTANTS.TUCK_DROP_PX - recoil * SLEIGH_MOTION_CONSTANTS.RECOIL_LIFT_PX) * rmScale;

  // Damped bell shake readout from optional bellState or pulse fallback
  let bellShake = 0;
  if (p.bellState) {
    bellShake = clamp(Math.max(Math.abs(p.bellState.angle || 0), p.bellState.energy || 0) * rmScale, 0, 1);
  } else {
    bellShake = clamp((recoil * 0.85 + tuck * 0.25) * rmScale, 0, 1);
  }

  out.offsetX = startleX;
  out.offsetY = offsetY;
  out.pitch = tilt + breathPitch + chargePitch;
  out.scaleX = scaleX;
  out.scaleY = scaleY;
  out.breathY = breathY;
  out.chargePitch = chargePitch;
  out.startleX = startleX;
  out.bellShake = bellShake;
  return out;
}
