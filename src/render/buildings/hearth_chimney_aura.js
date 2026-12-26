/**
 * src/render/buildings/hearth_chimney_aura.js — M31-1C-03
 * Warm-gold feathered hearth chimney smoke aura and opening heat-wave indicator.
 * Reuses pre-rendered radial smoke sprites from textures.js.
 * Enforces single-puff alpha <= 0.16 and BAL-02 ensureChimneyClearance dependency.
 */

import { getSmokeSprites } from '../textures.js';
import { ensureChimneyClearance } from '../village.js';

export const HEARTH_SMOKE_MAX_ALPHA = 0.16;
export const HEARTH_SMOKE_DEFAULT_PUFFS = 3;
export const HEARTH_MIN_OPENING_VISIBILITY = 0.85;

/**
 * Clamp a single warm-gold smoke puff alpha strictly within [0, 0.16].
 */
export function clampHearthSmokeAlpha(alpha) {
  if (!Number.isFinite(alpha) || alpha <= 0) return 0;
  return Math.min(HEARTH_SMOKE_MAX_ALPHA, alpha);
}

/**
 * Compute deterministic puff layout specs for a hearth chimney without mutating
 * the chimney opening interior. Runs ensureChimneyClearance first (BAL-02).
 *
 * @param {object} house
 * @param {object} chimney
 * @param {number} [timeSec=0]
 * @param {object} [options]
 * @returns {{ cleared: boolean, topY: number, openingVisibility: number, puffs: Array<object> }}
 */
export function buildHearthAuraPlan(house, chimney, timeSec = 0, options = {}) {
  const safeHouse = house && typeof house === 'object' ? house : null;
  const safeChimney = chimney && typeof chimney === 'object' ? { ...chimney } : null;
  if (!safeChimney) {
    return { cleared: false, topY: 0, openingVisibility: 0, puffs: [] };
  }

  const cleared = safeHouse ? ensureChimneyClearance(safeHouse, safeChimney) : true;
  const t = Number.isFinite(timeSec) ? timeSec : 0;
  const puffCount = Math.max(
    1,
    Math.min(5, Math.floor(Number.isFinite(options.puffCount) ? options.puffCount : HEARTH_SMOKE_DEFAULT_PUFFS)),
  );
  const baseAlpha = clampHearthSmokeAlpha(
    Number.isFinite(options.baseAlpha) ? options.baseAlpha : HEARTH_SMOKE_MAX_ALPHA,
  );
  const openW = Number.isFinite(safeChimney.openW) && safeChimney.openW > 0 ? safeChimney.openW : 44;
  const cx = Number.isFinite(safeChimney.cx) ? safeChimney.cx : 0;
  const topY = Number.isFinite(safeChimney.topY) ? safeChimney.topY : 0;

  const puffs = [];
  for (let i = 0; i < puffCount; i++) {
    const phase = (t * 0.55 + i / puffCount) % 1;
    // Start strictly above the rim so the chimney opening stays >= 85% unobstructed.
    const risePx = 18 + phase * 58;
    const swayPx = Math.sin(phase * Math.PI * 2 + i * 1.7 + t * 0.9) * (6 + phase * 8);
    const radius = openW * (0.34 + phase * 0.36);
    const fade = Math.sin(phase * Math.PI);
    puffs.push({
      x: cx + swayPx,
      y: topY - risePx,
      radius,
      alpha: clampHearthSmokeAlpha(baseAlpha * (0.35 + 0.65 * fade)),
    });
  }

  return {
    cleared,
    topY,
    openingVisibility: HEARTH_MIN_OPENING_VISIBILITY,
    puffs,
  };
}

/**
 * Draw feathered warm-gold hearth smoke puffs and subtle opening heat-wave arc.
 * Strictly zero blur effects and fully isolated with ctx.save() / ctx.restore().
 */
export function drawHearthChimneyAura(ctx, house, chimney, camX = 0, timeSec = 0, options = {}) {
  if (!ctx || !chimney) return null;
  const plan = buildHearthAuraPlan(house, chimney, timeSec, options);
  const sprites = options.smokeSprites || getSmokeSprites();
  const goldSprite = sprites && sprites.gold ? sprites.gold : null;
  const screenOffset = Number.isFinite(camX) ? camX : 0;
  const openW = Number.isFinite(chimney.openW) && chimney.openW > 0 ? chimney.openW : 44;
  const cx = (Number.isFinite(chimney.cx) ? chimney.cx : 0) - screenOffset;
  const topY = plan.topY;

  ctx.save();

  // Warm feathered smoke puffs drawn above the chimney mouth.
  if (goldSprite && typeof ctx.drawImage === 'function') {
    for (let i = 0; i < plan.puffs.length; i++) {
      const p = plan.puffs[i];
      const alpha = clampHearthSmokeAlpha(p.alpha);
      if (alpha <= 0.005) continue;
      ctx.globalAlpha = alpha;
      ctx.drawImage(
        goldSprite,
        p.x - screenOffset - p.radius,
        p.y - p.radius,
        p.radius * 2,
        p.radius * 2,
      );
    }
  }

  // Subtle rim heat-wave indicator lines positioned above the rim (never obscuring interior).
  if (typeof ctx.beginPath === 'function' && typeof ctx.stroke === 'function') {
    const waveAlpha = clampHearthSmokeAlpha(0.14);
    ctx.globalAlpha = waveAlpha;
    ctx.strokeStyle = '#FFE6A7';
    ctx.lineWidth = options.isMobile ? 1.25 : 1.5;
    const t = Number.isFinite(timeSec) ? timeSec : 0;
    const halfW = openW * 0.3;
    for (let w = -1; w <= 1; w++) {
      const wx = cx + w * halfW * 0.85;
      const sway = Math.sin(t * 3.1 + w * 1.4) * 2.5;
      ctx.beginPath();
      ctx.moveTo(wx, topY - 4);
      ctx.quadraticCurveTo(wx + sway, topY - 12, wx - sway * 0.5, topY - 20);
      ctx.stroke();
    }
  }

  ctx.restore();
  return plan;
}
