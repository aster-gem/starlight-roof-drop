/**
 * src/render/motion/gift_arc_motion.js — R2-MOT-03
 * Pure motion module for gift rotation damping, bucketed tapered trails,
 * and unified restrained landing preview arcs with portrait HUD safe clamping.
 *
 * Hard constraints:
 * - Zero ctx.shadowBlur
 * - Zero per-frame gradient or rgba string allocation in trail hot path
 * - Zero per-frame object GC (reusable `out` buffers)
 * - Preview arcs strictly respect `hudSafeTopY` so portrait HUD is never crossed
 */

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

export const GIFT_ARC_CONSTANTS = Object.freeze({
  TRAIL_BUCKETS: 4,
  HUD_SAFE_TOP_PORTRAIT_PX: 92,
  HUD_SAFE_TOP_LANDSCAPE_PX: 68,
  PREVIEW_LINE_ALPHA: 0.34,
  RING_ALPHA: 0.42,
  MAX_PREVIEW_POINTS: 16,
});

// Pre-baked static stroke style buckets (eliminates per-segment rgba template strings)
const NORMAL_TRAIL_STYLES = Object.freeze([
  'rgba(255, 169, 71, 0.08)',
  'rgba(255, 169, 71, 0.20)',
  'rgba(255, 169, 71, 0.36)',
  'rgba(255, 169, 71, 0.54)',
]);

const BANK_TRAIL_STYLES = Object.freeze([
  'rgba(255, 230, 167, 0.09)',
  'rgba(255, 230, 167, 0.22)',
  'rgba(255, 230, 167, 0.39)',
  'rgba(255, 230, 167, 0.56)',
]);

const PREVIEW_DASH_PATTERN = [5, 5];
const PREVIEW_STROKE_NORMAL = 'rgba(255, 230, 167, 0.34)';
const PREVIEW_STROKE_CANDY = 'rgba(255, 152, 168, 0.36)';
const PREVIEW_STROKE_CHUTE = 'rgba(138, 234, 210, 0.36)';

// Pre-allocated float buffer for unified preview arc samples (x, y pairs)
const _previewBuffer = new Float32Array(GIFT_ARC_CONSTANTS.MAX_PREVIEW_POINTS * 2);

export function createGiftPoseOut() {
  return {
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    swayX: 0,
  };
}

/**
 * Compute per-gift falling pose & rotation damping without allocating.
 */
export function computeGiftPose(gift, timeSec, reducedMotion = false, out = createGiftPoseOut()) {
  if (!gift) {
    out.rotation = 0;
    out.scaleX = 1;
    out.scaleY = 1;
    out.swayX = 0;
    return out;
  }
  const type = gift.type || 'STANDARD_RED';
  const baseRot = Number.isFinite(gift.rot) ? gift.rot : 0;
  const t = Number.isFinite(timeSec) ? timeSec : 0;
  const rm = reducedMotion ? 0.35 : 1;

  if (type === 'PARACHUTE') {
    const sway = Math.sin(t * 4.2 + (gift.x || 0) * 0.03);
    out.rotation = sway * 0.16 * rm;
    out.swayX = sway * 1.8 * rm;
    out.scaleX = 1 + Math.abs(sway) * 0.03 * rm;
    out.scaleY = 1 - Math.abs(sway) * 0.02 * rm;
  } else if (type === 'HEAVY_GOLD') {
    out.rotation = clamp(baseRot * 0.45, -0.35, 0.35);
    out.swayX = 0;
    out.scaleX = 1;
    out.scaleY = 1;
  } else if (type === 'CANDY_BOUNCE') {
    out.rotation = baseRot * 1.15;
    out.swayX = 0;
    out.scaleX = 1;
    out.scaleY = 1;
  } else if (type === 'SNOWBALL') {
    out.rotation = 0;
    out.swayX = 0;
    out.scaleX = 1;
    out.scaleY = 1;
  } else {
    out.rotation = baseRot * 0.85;
    out.swayX = 0;
    out.scaleX = 1;
    out.scaleY = 1;
  }
  return out;
}

/**
 * Draw gift trail grouped into 4 static alpha/width buckets.
 * Reduces ctx.strokeStyle changes and eliminates per-segment string GC.
 */
export function drawGiftTrailBucketed(ctx, trail, camX = 0, options = null) {
  if (!ctx || !Array.isArray(trail) || trail.length < 2) return 0;
  const isCharge = Boolean(options && options.chargeDrop);
  const isBank = Boolean(options && options.bankShot);
  const styles = isBank ? BANK_TRAIL_STYLES : NORMAL_TRAIL_STYLES;
  const headW = isCharge ? 3.4 : 2.8;
  const tailW = 0.6;
  const len = trail.length;
  const segCount = len - 1;
  const buckets = GIFT_ARC_CONSTANTS.TRAIL_BUCKETS;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  let strokeCalls = 0;
  for (let b = 0; b < buckets; b++) {
    const startIdx = Math.floor((b * segCount) / buckets);
    const endIdx = Math.floor(((b + 1) * segCount) / buckets);
    if (endIdx <= startIdx) continue;
    const frac = (b + 0.5) / buckets;
    ctx.strokeStyle = styles[b];
    ctx.lineWidth = tailW + (headW - tailW) * frac;
    ctx.beginPath();
    for (let ti = startIdx; ti < endIdx; ti++) {
      const p0 = trail[ti];
      const p1 = trail[ti + 1];
      if (!p0 || !p1) continue;
      ctx.moveTo(p0.x - camX, p0.y);
      ctx.lineTo(p1.x - camX, p1.y);
    }
    ctx.stroke();
    strokeCalls++;
  }
  ctx.restore();
  return strokeCalls;
}

/**
 * Compute HUD-safe top Y clamp for preview arcs.
 */
export function resolveHudSafeTopY(viewport) {
  if (!viewport) return GIFT_ARC_CONSTANTS.HUD_SAFE_TOP_PORTRAIT_PX;
  const isPortrait = viewport.viewH > viewport.viewW;
  const fallback = isPortrait
    ? GIFT_ARC_CONSTANTS.HUD_SAFE_TOP_PORTRAIT_PX
    : GIFT_ARC_CONSTANTS.HUD_SAFE_TOP_LANDSCAPE_PX;
  return Number.isFinite(viewport.hudSafeTopY) ? Math.max(fallback, viewport.hudSafeTopY) : fallback;
}

/**
 * Sample a parabolic landing preview into the reusable Float32Array buffer,
 * clamping every Y strictly >= hudSafeTopY so arcs never cross into the HUD.
 * Returns number of sampled points.
 */
export function samplePreviewArc(startX, startY, vx, vy, gravity, targetY, hudSafeTopY) {
  const maxPts = GIFT_ARC_CONSTANTS.MAX_PREVIEW_POINTS;
  const safeTop = Number.isFinite(hudSafeTopY) ? hudSafeTopY : GIFT_ARC_CONSTANTS.HUD_SAFE_TOP_PORTRAIT_PX;
  const g = Math.max(1, gravity || 900);
  const dy = Math.max(8, (targetY || startY + 120) - startY);
  const disc = Math.max(0, vy * vy + 2 * g * dy);
  const totalT = Math.min(2.4, Math.max(0.12, (-vy + Math.sqrt(disc)) / g));

  for (let i = 0; i < maxPts; i++) {
    const f = i / (maxPts - 1);
    const t = f * totalT;
    const x = startX + vx * t;
    const y = Math.max(safeTop, startY + vy * t + 0.5 * g * t * t);
    _previewBuffer[i * 2] = x;
    _previewBuffer[i * 2 + 1] = y;
  }
  return maxPts;
}

/**
 * Draw unified restrained dashed landing preview arc + landing target ring.
 */
export function drawUnifiedPreviewArc(ctx, params) {
  if (!ctx || !params) return false;
  const safeTop = resolveHudSafeTopY(params.viewport);
  const count = samplePreviewArc(
    params.startX,
    params.startY,
    params.vx || 0,
    params.vy || 0,
    params.gravity || 900,
    params.targetY,
    safeTop
  );
  if (count < 2) return false;

  const variant = params.variant || 'normal';
  const stroke = variant === 'candy'
    ? PREVIEW_STROKE_CANDY
    : variant === 'parachute'
      ? PREVIEW_STROKE_CHUTE
      : PREVIEW_STROKE_NORMAL;

  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.setLineDash(PREVIEW_DASH_PATTERN);
  ctx.beginPath();
  ctx.moveTo(_previewBuffer[0], _previewBuffer[1]);
  for (let i = 1; i < count; i++) {
    ctx.lineTo(_previewBuffer[i * 2], _previewBuffer[i * 2 + 1]);
  }
  ctx.stroke();

  // Subtle landing target ellipse ring at the final point
  const lx = _previewBuffer[(count - 1) * 2];
  const ly = _previewBuffer[(count - 1) * 2 + 1];
  ctx.setLineDash([]);
  ctx.globalAlpha = GIFT_ARC_CONSTANTS.RING_ALPHA;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(lx, ly, 10, 3.6, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  return true;
}

export function getPreviewBufferSnapshot() {
  return _previewBuffer;
}
