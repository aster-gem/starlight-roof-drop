/**
 * src/world/slingshot.js — M29 Slingshot / Aim Throw & Trick-Shot Bullet Cam.
 *   - Short tap (< AIM_DEADZONE) stays 100% zero-latency vertical drop.
 *   - Drag back/down computes a clamped 2D launch vector (vx, vy).
 *   - Predicts exact arc points + first diamond impact cursor using core stepGiftPhysics.
 * Pure headless module (zero DOM, Canvas, Audio, or Math.random).
 */

import { CONSTANTS, GIFT_SPECS, stepGiftPhysics } from '../core.js';

export const AIM_DEADZONE = 18;
export const MAX_PULL_PX = 140;
export const MAX_LAUNCH_SPEED = 620;
export const BULLET_CAM_SEC = 0.16;
export const BULLET_CAM_TIME_SCALE = 0.35;
export const BULLET_CAM_ZOOM = 1.06;

/**
 * Compute launch vector from pointer drag offset (pullDx = curX - startX, pullDy = curY - startY).
 * Opposite direction launches the gift forward/upward like a slingshot.
 */
export function computeSlingshotLaunch(pullDx = 0, pullDy = 0) {
  const dx = Number.isFinite(pullDx) ? pullDx : 0;
  const dy = Number.isFinite(pullDy) ? pullDy : 0;
  const dist = Math.hypot(dx, dy);
  if (dist < AIM_DEADZONE) {
    return { active: false, isTap: true, power: 0, vx: 0, vy: CONSTANTS.VY0 };
  }
  const clampedDist = Math.min(MAX_PULL_PX, dist);
  const power = (clampedDist - AIM_DEADZONE) / (MAX_PULL_PX - AIM_DEADZONE);
  const scale = (power * MAX_LAUNCH_SPEED) / dist;
  // Launch opposite to pull direction, clamped safely so gifts never tunnel or fly off-top
  const rawVx = -dx * scale;
  const rawVy = -dy * scale;
  const vx = Math.max(-440, Math.min(520, rawVx));
  const vy = Math.max(-420, Math.min(460, rawVy));
  return { active: true, isTap: false, power, vx, vy, pullDist: clampedDist };
}

/**
 * Predict camera-relative slingshot trajectory points & first impact diamond cursor.
 */
export function predictSlingshotArc(state, giftType = 'STANDARD_RED', vx = 0, vy = 25, maxSteps = 55) {
  const spec = GIFT_SPECS[giftType] || GIFT_SPECS.STANDARD_RED;
  const startX = state && state.sleigh ? state.sleigh.screenX : 260;
  const startY = state && state.sleigh ? state.sleigh.y + 14 : CONSTANTS.RELEASE_Y;
  const body = {
    x: startX,
    y: startY,
    vx: vx,
    vy: vy,
  };
  const dt = CONSTANTS.FIXED_DT;
  const wind = state ? (state.windAccel || 0) : 0;
  const points = [{ x: startX, y: startY }];
  let impactX = startX;
  let impactY = CONSTANTS.GROUND_Y;

  for (let i = 1; i <= maxSteps; i++) {
    stepGiftPhysics(body, spec, 0, wind, dt);
    points.push({ x: body.x, y: body.y });
    impactX = body.x;
    impactY = body.y;
    if (body.y >= CONSTANTS.GROUND_Y - 120) break;
  }
  return { points, impactX, impactY };
}

/**
 * Trigger a crisp 0.16s Trick-Shot Bullet Cam micro slow-motion + 1.06x push-in zoom.
 */
export function triggerBulletCam(state, duration = BULLET_CAM_SEC) {
  if (!state) return;
  state.bulletCamTimer = Math.max(state.bulletCamTimer || 0, duration);
  if (Array.isArray(state.events)) {
    state.events.push({ type: 'BULLET_CAM', duration });
  }
}

export function stepBulletCam(state, dt) {
  if (!state || !(state.bulletCamTimer > 0)) return 1.0;
  state.bulletCamTimer = Math.max(0, state.bulletCamTimer - Math.max(0, dt));
  return state.bulletCamTimer > 0 ? BULLET_CAM_TIME_SCALE : 1.0;
}
