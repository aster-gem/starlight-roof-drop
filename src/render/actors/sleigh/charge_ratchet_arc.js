/**
 * src/render/actors/sleigh/charge_ratchet_arc.js — M31-1A-02 / R14-T04
 * Sleigh ratchet charge arc, sweet-spot ticks, overcharge furnace warning ring,
 * and cooldown recovery arc.
 * Designed to mount under sleigh_hull.js outer ring so gifts/pendants stay unoccluded.
 * Reuses glow_atlas.js soft glow sprites only; zero independent burst particles.
 * Zero shadow blur.
 */
import { CONSTANTS, PALETTE } from '../../../core.js';
import { drawGlowSprite } from '../../textures/glow_atlas.js';

export const CHARGE_RATCHET_ARC_META = Object.freeze({
  layer: 'under_sleigh_hull_outer_ring',
  usesGlowAtlasOnly: true,
  spawnsBurstParticles: false,
  desktopMinLineWidth: 1.5,
  mobileMinLineWidth: 1.25,
  maxTuckPulse: 0.18,
});

function clamp01(value) {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function clampTuckPulse(value) {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(value, CHARGE_RATCHET_ARC_META.maxTuckPulse);
}

/**
 * Draw the sleigh charge ratchet arc, sweet-spot tick marks, and overcharge warning ring.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} params
 * @param {number} params.x - Sleigh center X
 * @param {number} params.y - Sleigh center Y
 * @param {number} [params.radius=44] - Outer ring radius around sleigh hull
 * @param {number} [params.progress=0] - Normalized charge progress [0, 1]
 * @param {number} [params.sweetStart] - Normalized start of sweet-spot window (explicitly injected; defaults to CONSTANTS ratio)
 * @param {number} [params.sweetEnd=1.0] - Normalized end of sweet-spot window
 * @param {boolean} [params.sweetSpot=false] - True while inside active sweet spot
 * @param {boolean} [params.overcharged=false] - True when holdSec > FORGE_WARN_START
 * @param {boolean} [params.forgeWarn=false] - Alias for overcharged warning state
 * @param {number} [params.warnProgress=0] - Normalized overcharge warning progress [0, 1]
 * @param {number} [params.tuckPulse=0] - Visual pulse scale capped at <= 0.18
 * @param {number} [params.heavyCooldown=0] - Remaining heavy cooldown in seconds
 * @param {number} [params.heavyCooldownMax] - Max heavy cooldown in seconds (explicitly injected; defaults to CONSTANTS.HEAVY_COOLDOWN)
 * @param {boolean} [params.isMobile=false] - Use mobile line width floor >= 1.25px
 * @param {number} [params.alpha=1] - Overall opacity [0, 1]
 * @param {number} [params.timeSec=0] - Optional time phase for tight overcharge tremor
 */
export function drawChargeRatchetArc(ctx, params = {}) {
  if (!ctx) return false;

  const defaultSweetStart = CONSTANTS.FORGE_MIN_HOLD / CONSTANTS.FORGE_FULL_HOLD;
  const defaultCooldownMax = CONSTANTS.HEAVY_COOLDOWN;

  const {
    x = 0,
    y = 0,
    radius = 44,
    progress = 0,
    sweetStart = defaultSweetStart,
    sweetEnd = 1.0,
    sweetSpot = false,
    overcharged = false,
    forgeWarn = false,
    warnProgress = 0,
    tuckPulse = 0,
    heavyCooldown = 0,
    heavyCooldownMax = defaultCooldownMax,
    isMobile = false,
    alpha = 1,
    timeSec = 0,
  } = params;

  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(radius) || radius <= 0) {
    return false;
  }

  const safeCooldown = Number.isFinite(heavyCooldown) && heavyCooldown > 0 ? heavyCooldown : 0;
  const safeCooldownMax = Number.isFinite(heavyCooldownMax) && heavyCooldownMax > 0
    ? heavyCooldownMax
    : defaultCooldownMax;
  const safeProgress = clamp01(progress);
  const safeAlpha = clamp01(alpha);
  const safeWarn = clamp01(warnProgress);
  const safeTuck = clampTuckPulse(tuckPulse);
  const isOvercharged = Boolean(overcharged || forgeWarn);

  const isCooling = safeCooldown > 0;
  if (!isCooling && safeProgress <= 0.001 && !isOvercharged) {
    return false;
  }

  // Enforce desktop >= 1.5px and mobile >= 1.25px stroke floor; never sub-pixel.
  const mainWidth = isMobile ? 1.6 : 2.2;
  const trackWidth = isMobile ? 1.35 : 1.7;
  const tickWidth = isMobile ? 1.3 : 1.6;
  const warnWidth = isMobile ? 1.45 : 2.0;

  // Semicircular outer arc hugging the lower-rear ring of sleigh hull.
  const startAngle = Math.PI * 0.78;
  const totalSweep = Math.PI * 1.44;

  const sStart = clamp01(sweetStart);
  const sEnd = Math.max(sStart, clamp01(sweetEnd));

  // Pure visual pulse / tight overcharge tremor (never modifies RELEASE_Y or physics).
  const visualRadius = radius * (1 + safeTuck * 0.25);
  const tremorAmp = isOvercharged ? 0.6 + safeWarn * 1.2 : 0;
  const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
  const drawX = x + (tremorAmp > 0 ? Math.sin(safeTime * 48) * tremorAmp : 0);
  const drawY = y + (tremorAmp > 0 ? Math.cos(safeTime * 53) * tremorAmp * 0.7 : 0);

  ctx.save();
  try {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = safeAlpha;

    // 1. Subtle recessed base track
    ctx.beginPath();
    ctx.arc(drawX, drawY, visualRadius, startAngle, startAngle + totalSweep, false);
    ctx.strokeStyle = isCooling
      ? 'rgba(130, 148, 174, 0.28)'
      : 'rgba(26, 45, 74, 0.55)';
    ctx.lineWidth = trackWidth;
    ctx.stroke();

    if (isCooling) {
      // 2a. Low-saturation cooldown recovery arc (clearly distinct from usable charge)
      const recoverRatio = clamp01(1 - safeCooldown / safeCooldownMax);
      const endAngle = startAngle + totalSweep * recoverRatio;

      ctx.beginPath();
      ctx.arc(drawX, drawY, visualRadius, startAngle, endAngle, false);
      ctx.strokeStyle = 'rgba(148, 168, 194, 0.62)';
      ctx.lineWidth = mainWidth;
      ctx.stroke();

      // Subtle cool notch at the sweet-spot gate so player sees recovery progress toward it
      const gateAngle = startAngle + totalSweep * sStart;
      const innerR = visualRadius - 3.5;
      const outerR = visualRadius + 3.5;
      ctx.beginPath();
      ctx.moveTo(drawX + Math.cos(gateAngle) * innerR, drawY + Math.sin(gateAngle) * innerR);
      ctx.lineTo(drawX + Math.cos(gateAngle) * outerR, drawY + Math.sin(gateAngle) * outerR);
      ctx.strokeStyle = 'rgba(166, 184, 208, 0.5)';
      ctx.lineWidth = tickWidth;
      ctx.stroke();
    } else {
      // 2b. Usable charge segmented ratchet arc
      const segments = 3;
      const segGap = 0.045;
      for (let i = 0; i < segments; i += 1) {
        const segMin = i / segments;
        const segMax = (i + 1) / segments;
        if (safeProgress <= segMin) break;

        const segFill = Math.min(safeProgress, segMax);
        const a0 = startAngle + totalSweep * (segMin + (i === 0 ? 0 : segGap * 0.5));
        const a1 = startAngle + totalSweep * (segFill - (segFill < segMax ? 0 : segGap * 0.5));
        if (a1 <= a0) continue;

        ctx.beginPath();
        ctx.arc(drawX, drawY, visualRadius, a0, a1, false);
        ctx.strokeStyle = isOvercharged
          ? PALETTE.closedLidRim
          : sweetSpot
            ? 'rgba(255, 230, 167, 0.96)'
            : i === 2
              ? 'rgba(255, 185, 86, 0.92)'
              : 'rgba(124, 207, 196, 0.88)';
        ctx.lineWidth = mainWidth;
        ctx.stroke();
      }

      // 2c. Overcharge furnace warning outer ring (pure stroke, PALETTE.closedLidRim)
      if (isOvercharged) {
        ctx.beginPath();
        ctx.arc(drawX, drawY, visualRadius + 4.5, startAngle, startAngle + totalSweep, false);
        ctx.strokeStyle = PALETTE.closedLidRim;
        ctx.lineWidth = warnWidth;
        ctx.stroke();
      }

      // 3. Sweet-spot tick marks (start & full gate)
      const ticks = [sStart, sEnd];
      for (let i = 0; i < ticks.length; i += 1) {
        const angle = startAngle + totalSweep * ticks[i];
        const innerR = visualRadius - 4.5;
        const outerR = visualRadius + 4.5;
        ctx.beginPath();
        ctx.moveTo(drawX + Math.cos(angle) * innerR, drawY + Math.sin(angle) * innerR);
        ctx.lineTo(drawX + Math.cos(angle) * outerR, drawY + Math.sin(angle) * outerR);
        ctx.strokeStyle = isOvercharged
          ? PALETTE.closedLidRim
          : sweetSpot
            ? 'rgba(255, 243, 196, 0.98)'
            : 'rgba(255, 214, 128, 0.82)';
        ctx.lineWidth = tickWidth;
        ctx.stroke();
      }

      // 4. Soft glow sprite reused from glow_atlas.js at active tip (no burst particles)
      const tipAngle = startAngle + totalSweep * safeProgress;
      const tipX = drawX + Math.cos(tipAngle) * visualRadius;
      const tipY = drawY + Math.sin(tipAngle) * visualRadius;
      drawGlowSprite(
        ctx,
        sweetSpot || isOvercharged ? 'warm_gold' : 'ice_cyan',
        tipX,
        tipY,
        isOvercharged ? 20 : sweetSpot ? 18 : 12,
        (isOvercharged ? 0.56 : sweetSpot ? 0.52 : 0.28) * safeAlpha
      );
    }

    return true;
  } finally {
    ctx.restore();
  }
}
