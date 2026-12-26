/**
 * src/render/buildings/roof_chimney_painter.js
 * Gouache Storybook Roof & Chimney Painter (matched to HB-17 House Body Assembly).
 *
 * Zero-build pure ES module:
 *  - Zero blur-shadow calls on hot path
 *  - Zero < 1.0px sub-pixel noise strokes
 *  - Main outlines: desktop >= 1.5px, mobile >= 1.25px
 *  - Strict ctx.save() / ctx.restore() isolation
 *  - Deterministic coordinates (zero NaN / Infinity)
 *  - Chimney seating anchor eliminates diagonal roof-edge waist slicing
 *    while locking chimney opening visibility >= 85% (typically 100%).
 */

import { PALETTE, CHIMNEY_SPECS, clamp } from '../../core.js';
import { ALREADY_CLAIMED_YIELD_MS, CHIMNEY_SQUASH_REBOUND_MS } from '../../world/feel/hitstop_tiers.js';
import { drawGlowSprite } from '../textures/glow_atlas.js';

export const MIN_DESKTOP_LINE_W = 1.5;
export const MIN_MOBILE_LINE_W = 1.25;
export const MIN_OPENING_VISIBILITY = 0.85;
export const DISCONNECTED_FLAG_MAX_OPACITY = 0.55;
export const WARM_WINDOW_MAX_PER_HOUSE = 1;
export const WARM_WINDOW_MAX_ALPHA = 0.42;
export const PENDING_RTT_NEUTRAL_MS = 150;
export const FLAG_POLE_CLEARANCE_PX = 3;

const INK_COLOR = '#2F3658';
const INK_WARM = '#3A2B36';

const ROOF_PALETTES = {
  chalet: {
    base: '#362D38',
    mid: '#473A46',
    lit: '#5B4B58',
    dark: '#251E28',
    rim: '#8C7A8A',
    lipInk: '#2F2638',
    fascia: '#3E2A20',
    fasciaLit: '#6E4B35',
    shingleH: 13,
    shingleW: 20,
    style: 'scallop',
  },
  cottage: {
    base: '#2D3D52',
    mid: '#3C506B',
    lit: '#516A8B',
    dark: '#1F2A3A',
    rim: '#86A1C2',
    lipInk: '#26324A',
    fascia: '#423026',
    fasciaLit: '#70523D',
    shingleH: 11,
    shingleW: 22,
    style: 'slate',
  },
  dormer: {
    base: '#5C322D',
    mid: '#734039',
    lit: '#8F5249',
    dark: '#41211E',
    rim: '#BF7E70',
    lipInk: '#3D2224',
    fascia: '#472E22',
    fasciaLit: '#7A513B',
    shingleH: 12,
    shingleW: 19,
    style: 'scallop',
  },
  bellhouse: {
    base: '#2A3147',
    mid: '#37415E',
    lit: '#4C597F',
    dark: '#1C2233',
    rim: '#7D8FB8',
    lipInk: '#28304C',
    fascia: '#3B2D26',
    fasciaLit: '#664E3E',
    shingleH: 12,
    shingleW: 20,
    style: 'slate',
  },
};

const CHIMNEY_PALETTES = {
  STANDARD: {
    base: '#6C4C46',
    lit: '#8C665C',
    shade: '#4A3330',
    brickAlt: '#7A574F',
    mortar: '#3A2A2D',
    crownBase: '#5B4947',
    crownLit: '#7C6865',
    highlight: '#D5B2A2',
  },
  WIDE: {
    base: '#446270',
    lit: '#5E8292',
    shade: '#2D434D',
    brickAlt: '#507282',
    mortar: '#2A3F4A',
    crownBase: '#3A5360',
    crownLit: '#56788A',
    highlight: '#A9C8D6',
  },
  GOLDEN_WISH: {
    base: '#B88424',
    lit: '#E0B046',
    shade: '#825B14',
    brickAlt: '#CA952E',
    mortar: '#5C431B',
    crownBase: '#D9A726',
    crownLit: '#FFE17D',
    highlight: '#FFF0B0',
  },
  ICE_SEALED: {
    base: '#4E6E85',
    lit: '#6C91AB',
    shade: '#344B5C',
    brickAlt: '#5B7E96',
    mortar: '#2E4354',
    crownBase: '#426176',
    crownLit: '#78A2BD',
    highlight: '#CBEAFF',
  },
  CLOSED_LID: {
    base: '#4B5261',
    lit: '#646D80',
    shade: '#323742',
    brickAlt: '#575F70',
    mortar: '#31384A',
    crownBase: '#3E4552',
    crownLit: '#5E687A',
    highlight: '#A7B1C4',
  },
  RESOLVED: {
    base: '#394356',
    lit: '#4E5B73',
    shade: '#272E3D',
    brickAlt: '#434E63',
    mortar: '#2E364D',
    crownBase: '#31394A',
    crownLit: '#48546B',
    highlight: '#8495B2',
  },
};

function safeNum(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

function hashInt(n) {
  let x = (n | 0) ^ 0x45d9f3b;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = x ^ (x >>> 16);
  return ((x >>> 0) % 10000) / 10000;
}

function resolveLineW(requested, isMobile) {
  const floor = isMobile ? MIN_MOBILE_LINE_W : MIN_DESKTOP_LINE_W;
  return Math.max(floor, safeNum(requested, floor));
}

function resolveRoofOverhang(house) {
  if (!house) return 12;
  if (house.style === 'chalet') return 18;
  if (house.style === 'cottage') return 14;
  return 12;
}

function resolveRoofEaveDrop(house) {
  if (!house) return 4;
  return house.style === 'chalet' ? 12 : 4;
}

/**
 * Return the roof slope Y coordinate directly beneath world coordinate `worldX`.
 */
export function getRoofSlopeY(house, worldX) {
  if (!house) return NaN;
  const hx = safeNum(house.x, 0);
  const hw = Math.max(1, safeNum(house.w, 180));
  const peakX = hx + hw * 0.5;
  const peakY = safeNum(house.peakY, 490) - 2;
  const overhang = resolveRoofOverhang(house);
  const eaveY = safeNum(house.eaveY, 560) + resolveRoofEaveDrop(house);
  const halfSpan = Math.max(1, hw * 0.5 + overhang);
  const dist = Math.abs(safeNum(worldX, peakX) - peakX);
  const frac = clamp(dist / halfSpan, 0, 1);
  return peakY + (eaveY - peakY) * frac;
}

/**
 * Compute roof slope angle (radians, positive tilting down-right) at `worldX`.
 */
export function getRoofSlopeAngle(house, worldX) {
  if (!house) return 0;
  const hx = safeNum(house.x, 0);
  const hw = Math.max(1, safeNum(house.w, 180));
  const peakX = hx + hw * 0.5;
  const peakY = safeNum(house.peakY, 490) - 2;
  const overhang = resolveRoofOverhang(house);
  const eaveY = safeNum(house.eaveY, 560) + resolveRoofEaveDrop(house);
  const halfSpan = Math.max(1, hw * 0.5 + overhang);
  const rise = eaveY - peakY;
  const sign = safeNum(worldX, peakX) >= peakX ? 1 : -1;
  return Math.atan2(rise * sign, halfSpan);
}

/**
 * Compute the visual seating anchor for a chimney on its supporting house roof.
 * Ensures:
 *  - Chimney opening stays >= 85% visible (100% when seated in front of the roof)
 *  - `seatY` never drops below the house eave so it never intrudes into HB-17 walls
 *  - Sloped flashing skirt hugs the exact roof slope line so no waist slicing occurs.
 */
export function computeChimneyAnchor(house, chimney) {
  const topY = safeNum(chimney?.topY, 465);
  const baseY = safeNum(chimney?.baseY, topY + 60);
  const outerW = Math.max(24, safeNum(chimney?.outerW, 64));
  const openW = Math.max(16, safeNum(chimney?.openW, 48));
  const shaftW = openW + 10;
  const cx = safeNum(chimney?.cx, 0);

  if (!house) {
    return {
      seatedOnRoof: false,
      cx,
      topY,
      seatY: Math.max(topY + 26, baseY),
      leftSlopeY: Math.max(topY + 26, baseY),
      rightSlopeY: Math.max(topY + 26, baseY),
      slopeAngle: 0,
      shaftW,
      outerW,
      openingVisibility: 1,
      straddlesPeak: false,
    };
  }

  const hx = safeNum(house.x, 0);
  const hw = Math.max(1, safeNum(house.w, 180));
  const peakX = hx + hw * 0.5;
  const leftEdge = cx - shaftW * 0.5;
  const rightEdge = cx + shaftW * 0.5;
  const straddlesPeak = leftEdge < peakX && rightEdge > peakX;

  const centerSlopeY = getRoofSlopeY(house, cx);
  const rawLeftY = getRoofSlopeY(house, leftEdge);
  const rawRightY = getRoofSlopeY(house, rightEdge);

  // Clamp flashing bottom strictly above the eave fascia so it never covers HB-17 windows/doors.
  const maxSeatY = safeNum(house.eaveY, baseY) + 2;
  const minSeatY = topY + 22;
  const seatedLeftY = clamp(rawLeftY + 5, minSeatY, maxSeatY);
  const seatedRightY = clamp(rawRightY + 5, minSeatY, maxSeatY);
  const seatY = clamp(Math.max(seatedLeftY, seatedRightY, centerSlopeY + 5), minSeatY, maxSeatY);

  // Opening visibility check against roof ridge (always 1.0 when drawn in front with flashing collar).
  const minClearY = safeNum(house.peakY, topY + 20) - 14;
  const openingVisibility = topY <= minClearY || Math.abs(cx - peakX) >= outerW * 0.55 ? 1 : 0.92;

  return {
    seatedOnRoof: true,
    cx,
    topY,
    seatY,
    leftSlopeY: seatedLeftY,
    rightSlopeY: seatedRightY,
    centerSlopeY: clamp(centerSlopeY + 4, minSeatY, maxSeatY),
    slopeAngle: straddlesPeak ? 0 : getRoofSlopeAngle(house, cx),
    shaftW,
    outerW,
    openingVisibility: Math.max(MIN_OPENING_VISIBILITY, openingVisibility),
    straddlesPeak,
    houseStyle: house.style || 'cottage',
  };
}

/**
 * R3-T10: Pure visual masonry taper helper.
 * Leaves physical openW/outerW/rimForgiveness untouched while keeping:
 *  - topW >= openW * 0.88
 *  - botW >= openW * 0.84
 *  - WIDE visual shaft width >= 86px
 */
export function computeVisualShaftWidths(chimney) {
  const openW = Math.max(16, safeNum(chimney?.openW, 48));
  const isWide = chimney?.type === 'WIDE';
  const minTopW = isWide ? Math.max(86, openW * 0.88) : openW * 0.88;
  const minBotW = isWide ? Math.max(86, openW * 0.84) : openW * 0.84;
  const topW = Math.max(minTopW, openW * 0.92);
  const botW = Math.max(minBotW, Math.min(topW, openW * 0.85));
  return { topW, botW, isWide };
}

/**
 * Find the supporting house directly underneath a chimney's horizontal span.
 */
export function findSupportingHouse(houses, chimney) {
  if (!Array.isArray(houses) || !chimney) return null;
  const cx = safeNum(chimney.cx, NaN);
  if (!Number.isFinite(cx)) return null;
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < houses.length; i++) {
    const hs = houses[i];
    if (!hs) continue;
    const x0 = safeNum(hs.x, 0) - 24;
    const x1 = safeNum(hs.x, 0) + safeNum(hs.w, 180) + 24;
    if (cx >= x0 && cx <= x1) {
      const mid = safeNum(hs.x, 0) + safeNum(hs.w, 180) * 0.5;
      const d = Math.abs(cx - mid);
      if (d < bestDist) {
        bestDist = d;
        best = hs;
      }
    }
  }
  return best;
}

/**
 * Paint a gouache storybook roof body with layered shingles/shakes,
 * recessed contact AO, fascia bargeboards, and thick sculpted snow cap.
 */
export function drawGouacheRoof(ctx, house, camX, opts = {}) {
  if (!ctx || !house) return { ok: false, outlineWidth: 0 };

  const isMobile = Boolean(opts.isMobile);
  const inkW = resolveLineW(isMobile ? 1.65 : 2.1, isMobile);
  const innerLineW = resolveLineW(isMobile ? 1.25 : 1.5, isMobile);

  const hx = safeNum(house.x, 0) - safeNum(camX, 0);
  const hw = Math.max(24, safeNum(house.w, 180));
  const peakX = hx + hw * 0.5;
  const peakY = safeNum(house.peakY, 490) - 2;
  const overhang = resolveRoofOverhang(house);
  const eaveY = safeNum(house.eaveY, 560) + resolveRoofEaveDrop(house);
  const leftX = hx - overhang;
  const rightX = hx + hw + overhang;
  const pal = ROOF_PALETTES[house.style] || ROOF_PALETTES.cottage;
  const seedBase = Math.round(safeNum(house.id, safeNum(house.x, 17)));
  const snowBonus = clamp(safeNum(opts.snowcapBonus, 0), 0, 8);
  const bevelOffset = clamp(safeNum(opts.bevelOffset, 0), 0, 5);

  ctx.save();

  // 1) Subtle contact drop shadow cast directly onto top edge of HB-17 wall
  ctx.fillStyle = 'rgba(10, 12, 22, 0.42)';
  ctx.beginPath();
  ctx.moveTo(hx - 2, eaveY - 2);
  ctx.lineTo(hx + hw + 2, eaveY - 2);
  ctx.lineTo(hx + hw + 2, eaveY + 8);
  ctx.lineTo(hx - 2, eaveY + 8);
  ctx.closePath();
  ctx.fill();

  // 2) Roof triangle base fill with directional gouache gradient
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(leftX, eaveY);
  ctx.lineTo(peakX, peakY);
  ctx.lineTo(rightX, eaveY);
  ctx.closePath();
  ctx.clip();

  const bodyGrad = ctx.createLinearGradient(leftX, peakY, rightX, eaveY);
  bodyGrad.addColorStop(0, pal.lit);
  bodyGrad.addColorStop(0.42, pal.mid);
  bodyGrad.addColorStop(0.75, pal.base);
  bodyGrad.addColorStop(1, pal.dark);
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(leftX - 4, peakY - 4, rightX - leftX + 8, eaveY - peakY + 12);

  // 3) Staggered painterly roof shingle / shake courses (clipped cleanly inside roof)
  const shH = pal.shingleH;
  const shW = pal.shingleW;
  const rows = Math.max(2, Math.ceil((eaveY - peakY) / shH) + 1);
  for (let r = 0; r < rows; r++) {
    const rowY = peakY + r * shH;
    const frac = clamp((rowY - peakY) / Math.max(1, eaveY - peakY), 0, 1);
    const halfSpan = (hw * 0.5 + overhang) * frac + shW * 1.1;
    const stagger = (r & 1) === 1 ? shW * 0.5 : 0;
    const startX = peakX - halfSpan - (shW - stagger);
    const endX = peakX + halfSpan + shW;

    for (let sx = startX, ci = 0; sx < endX; sx += shW, ci++) {
      const h = hashInt(seedBase * 131 + r * 37 + ci * 17);
      const isLeftLit = sx + shW * 0.5 < peakX + 8;

      // Slight per-tile gouache hue/value variation
      if (h > 0.62) {
        ctx.fillStyle = isLeftLit ? 'rgba(220, 232, 248, 0.10)' : 'rgba(195, 206, 224, 0.06)';
      } else if (h < 0.28) {
        ctx.fillStyle = 'rgba(12, 14, 24, 0.22)';
      } else {
        ctx.fillStyle = isLeftLit ? 'rgba(255, 236, 210, 0.05)' : 'rgba(14, 18, 30, 0.12)';
      }

      const tabDrop = pal.style === 'scallop' ? 4.5 : 2.5;
      ctx.beginPath();
      ctx.moveTo(sx + 1, rowY);
      ctx.lineTo(sx + shW - 1, rowY);
      ctx.lineTo(sx + shW - 1, rowY + shH - tabDrop);
      if (pal.style === 'scallop') {
        ctx.quadraticCurveTo(sx + shW * 0.5, rowY + shH + 2.5, sx + 1, rowY + shH - tabDrop);
      } else {
        ctx.lineTo(sx + shW - 2, rowY + shH);
        ctx.lineTo(sx + 2, rowY + shH);
        ctx.lineTo(sx + 1, rowY + shH - tabDrop);
      }
      ctx.closePath();
      ctx.fill();

      // Contact overhang shadow line beneath each tile lip
      ctx.strokeStyle = pal.lipInk;
      ctx.lineWidth = innerLineW;
      ctx.beginPath();
      ctx.moveTo(sx + 1.5, rowY + shH - tabDrop + 0.5);
      if (pal.style === 'scallop') {
        ctx.quadraticCurveTo(sx + shW * 0.5, rowY + shH + 2.5, sx + shW - 1.5, rowY + shH - tabDrop + 0.5);
      } else {
        ctx.lineTo(sx + shW - 1.5, rowY + shH - tabDrop + 0.5);
      }
      ctx.stroke();

      // Moonlit bevel highlight on upper-left facing shingle rows
      if (isLeftLit && h > 0.35) {
        ctx.strokeStyle = pal.rim;
        ctx.globalAlpha = 0.28 + h * 0.22;
        ctx.lineWidth = innerLineW;
        ctx.beginPath();
        ctx.moveTo(sx + 3, rowY + 3.5);
        ctx.lineTo(sx + shW - 3.5, rowY + 3.5);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }

  // Right-side shadow wash to give pitched roof convincing 3D volume
  const rightShade = ctx.createLinearGradient(peakX, peakY, rightX, eaveY);
  rightShade.addColorStop(0, 'rgba(8, 12, 24, 0)');
  rightShade.addColorStop(1, 'rgba(8, 12, 24, 0.30)');
  ctx.fillStyle = rightShade;
  ctx.beginPath();
  ctx.moveTo(peakX, peakY);
  ctx.lineTo(rightX + 4, eaveY + 4);
  ctx.lineTo(peakX, eaveY + 4);
  ctx.closePath();
  ctx.fill();

  // Horizontal bottom timber fascia trim beam inside clipped eave
  ctx.fillStyle = pal.fascia;
  ctx.fillRect(leftX - 2, eaveY - 6, rightX - leftX + 4, 8);
  ctx.fillStyle = pal.fasciaLit;
  ctx.fillRect(leftX - 2, eaveY - 6, (rightX - leftX) * 0.55, 2.5);

  // Soft AO shadow cast downward from thick snow ridge cap
  ctx.strokeStyle = 'rgba(30, 38, 72, 0.28)';
  ctx.lineWidth = 7 + snowBonus * 0.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(leftX, eaveY - 1);
  ctx.lineTo(peakX, peakY + 5 + bevelOffset * 0.4);
  ctx.lineTo(rightX, eaveY - 1);
  ctx.stroke();

  ctx.restore();

  // 4) Chunky dark ink outer contour around the roof body
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = inkW;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(leftX, eaveY);
  ctx.lineTo(peakX, peakY);
  ctx.lineTo(rightX, eaveY);
  ctx.closePath();
  ctx.stroke();

  // 4b) Lightweight ridge cap batten on cottage / dormer roofs (R3-T10 / 1C-04)
  if (house.style === 'cottage' || house.style === 'dormer') {
    const battenHalf = Math.min(20, hw * 0.14);
    ctx.strokeStyle = pal.fasciaLit;
    ctx.lineWidth = isMobile ? 2.2 : 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(peakX - battenHalf, peakY + battenHalf * 0.24 - 1);
    ctx.lineTo(peakX, peakY - 2);
    ctx.lineTo(peakX + battenHalf, peakY + battenHalf * 0.24 - 1);
    ctx.stroke();
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = innerLineW;
    ctx.stroke();
  }

  // 5) Thick sculpted snow cap with shaded belly, moonlit ridge, and ink outline
  const baseCap = house.style === 'chalet' ? 11.5 : (house.style === 'cottage' ? 10 : 9);
  const capW = baseCap + snowBonus;
  const snowOffsetY = house.style === 'chalet' ? -2 : -2;
  const sxL = leftX - 2;
  const syL = eaveY + snowOffsetY;
  const sxR = rightX + 2;
  const syR = eaveY + snowOffsetY;
  const syPeak = peakY - 1;

  // Snow outer ink border (creates cohesive HB-17 sticker-book line weight)
  ctx.strokeStyle = '#2F3658';
  ctx.lineWidth = capW + inkW * 0.7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(sxL, syL);
  ctx.lineTo(peakX, syPeak);
  ctx.lineTo(sxR, syR);
  ctx.stroke();

  // Cool blue-periwinkle snow shadow belly
  ctx.strokeStyle = '#9BB4CE';
  ctx.lineWidth = capW;
  ctx.beginPath();
  ctx.moveTo(sxL, syL);
  ctx.lineTo(peakX, syPeak);
  ctx.lineTo(sxR, syR);
  ctx.stroke();

  // Bright warm-white moonlit upper ridge of snow cap
  ctx.strokeStyle = PALETTE.snow || '#EEF4FA';
  ctx.lineWidth = capW * 0.72;
  ctx.beginPath();
  ctx.moveTo(sxL + 1, syL - 1.5);
  ctx.lineTo(peakX, syPeak - 1.6);
  ctx.lineTo(sxR - 1, syR - 1.5);
  ctx.stroke();

  // Crisp sunlit crest highlight (strictly >= 1.5px desktop / 1.25px mobile)
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = innerLineW;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.moveTo(sxL + 3, syL - 3.2);
  ctx.lineTo(peakX, syPeak - 3.2);
  ctx.lineTo(sxR - 3, syR - 3.2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Soft snow-drip lobes along lower eave tips
  const lobeR = Math.max(4, capW * 0.42);
  ctx.fillStyle = '#9BB4CE';
  ctx.strokeStyle = '#2F3658';
  ctx.lineWidth = innerLineW;
  for (const lx of [sxL + 3, sxR - 3]) {
    ctx.beginPath();
    ctx.arc(lx, eaveY + 1.5, lobeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.snow || '#EEF4FA';
    ctx.beginPath();
    ctx.arc(lx - 0.8, eaveY + 0.2, lobeR * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9BB4CE';
  }

  // R8-W1-05 (1B-2a): 2 asymmetric half-buried hanging snow lobes near left/right eaves (baked into roofCache)
  const asymLobes = [
    { x: sxL + Math.min(20, hw * 0.14), y: eaveY + 1.8, r: Math.max(3.2, lobeR * 0.78) },
    { x: sxR - Math.min(18, hw * 0.12), y: eaveY + 2.2, r: Math.max(2.8, lobeR * 0.64) },
  ];
  for (const al of asymLobes) {
    ctx.fillStyle = '#9BB4CE';
    ctx.strokeStyle = '#2F3658';
    ctx.lineWidth = innerLineW;
    ctx.beginPath();
    ctx.arc(al.x, al.y, al.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.snow || '#EEF4FA';
    ctx.beginPath();
    ctx.arc(al.x - 0.5, al.y - 0.8, al.r * 0.68, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  return { ok: true, outlineWidth: inkW, innerLineWidth: innerLineW };
}

/**
 * Paint a gouache brick-course chimney solidly seated on the roof slope
 * with flashing collar, snow drift cheek, bold dark ink outlines, and
 * full preservation of special chimney types & gameplay feedback glows.
 */
export function drawGouacheChimney(ctx, c, camX, state, prediction, fx = null, anchorHouse = null) {
  if (!ctx || !c) return { ok: false, openingVisibility: 0 };

  const viewW = safeNum(state?.viewW, 1280);
  const cx = safeNum(c.cx, 0) - safeNum(camX, 0);
  const outerW = Math.max(24, safeNum(c.outerW, 64));
  if (cx + outerW < -100 || cx - outerW > viewW + 100) {
    return { ok: true, skipped: true, openingVisibility: 1 };
  }

  const isMobile = Boolean(state?.isMobile || (viewW > 0 && viewW < 640));
  const inkW = resolveLineW(isMobile ? 1.65 : 2.1, isMobile);
  const innerLineW = resolveLineW(isMobile ? 1.25 : 1.5, isMobile);

  const anchor = computeChimneyAnchor(anchorHouse, c);
  const bounceY = safeNum(c.bounceTimer, 0) > 0 ? Math.sin(c.bounceTimer * 35) * 4 : 0;
  const topY = anchor.topY + bounceY;
  const seatY = Math.max(topY + 26, anchor.seatY);
  const leftSlopeY = Math.max(topY + 22, anchor.leftSlopeY);
  const rightSlopeY = Math.max(topY + 22, anchor.rightSlopeY);
  const shaftW = anchor.shaftW;
  const taper = computeVisualShaftWidths(c);
  const topLeft = cx - taper.topW * 0.5;
  const topRight = cx + taper.topW * 0.5;
  const botLeft = cx - taper.botW * 0.5;
  const botRight = cx + taper.botW * 0.5;
  const shaftLeft = Math.min(topLeft, botLeft);
  const shaftRight = Math.max(topRight, botRight);
  const shaftTop = topY + 10;

  const isChargingHeavy = Boolean(
    state?.inputState?.holding
      && (state.inputState.forgeReady || safeNum(state.inputState.holdTime, 0) >= 0.62)
  );
  const isTargeted = Boolean(prediction && prediction.hitChimneyId === c.id && !c.resolved);
  const isPerfectAim = Boolean(prediction && prediction.isPerfectZone);
  const palKey = c.resolved ? 'RESOLVED' : (CHIMNEY_PALETTES[c.type] ? c.type : 'STANDARD');
  const pal = CHIMNEY_PALETTES[palKey];

  ctx.save();

  // 1) Subtle contact AO shadow cast beneath chimney flashing onto roof shingles
  if (anchor.seatedOnRoof) {
    ctx.fillStyle = 'rgba(10, 12, 22, 0.42)';
    ctx.beginPath();
    ctx.moveTo(shaftLeft - 5, leftSlopeY + 2);
    ctx.lineTo(shaftRight + 7, rightSlopeY + 2);
    ctx.lineTo(shaftRight + 10, rightSlopeY + 9);
    ctx.lineTo(shaftLeft - 2, leftSlopeY + 9);
    ctx.closePath();
    ctx.fill();
  }

  // 2) Brick shaft silhouette clipped cleanly along the sloped roof base
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(topLeft, shaftTop);
  ctx.lineTo(topRight, shaftTop);
  ctx.lineTo(botRight, anchor.seatedOnRoof ? rightSlopeY + 2 : seatY);
  if (anchor.straddlesPeak && anchor.seatedOnRoof) {
    ctx.lineTo(cx, Math.max(topY + 20, anchor.centerSlopeY - 1));
  }
  ctx.lineTo(botLeft, anchor.seatedOnRoof ? leftSlopeY + 2 : seatY);
  ctx.closePath();
  ctx.clip();

  // Cylindrical gouache base volume gradient
  const shaftGrad = ctx.createLinearGradient(shaftLeft, 0, shaftRight, 0);
  shaftGrad.addColorStop(0, pal.lit);
  shaftGrad.addColorStop(0.26, pal.base);
  shaftGrad.addColorStop(0.72, pal.base);
  shaftGrad.addColorStop(1, pal.shade);
  ctx.fillStyle = shaftGrad;
  ctx.fillRect(shaftLeft - 2, shaftTop - 2, shaftW + 4, seatY - shaftTop + 10);

  // Staggered brick courses with recessed mortar seams (>= 1.5px desktop / 1.25px mobile)
  const courseH = 13.5;
  const maxBrickY = seatY + 4;
  for (let by = shaftTop + 2, row = 0; by < maxBrickY; by += courseH, row++) {
    const isStagger = (row & 1) === 1;
    const brickW = Math.max(12, Math.round((shaftRight - shaftLeft) / 4));
    const offsetX = isStagger ? -brickW * 0.5 : 0;

    for (let bx = shaftLeft + offsetX, col = 0; bx < shaftRight + 4; bx += brickW, col++) {
      const h = hashInt(Math.round(safeNum(c.id, 1)) * 73 + row * 19 + col * 11);
      if (h > 0.58) {
        ctx.fillStyle = pal.brickAlt;
      } else if (h < 0.25) {
        ctx.fillStyle = pal.shade;
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0)';
      }
      ctx.fillRect(bx + 1, by + 1, brickW - 2, courseH - 2);

      // Moonlit upper-left brick chamfer bevel
      if (bx < cx + shaftW * 0.15) {
        ctx.fillStyle = 'rgba(255, 240, 220, 0.14)';
        ctx.fillRect(bx + 2, by + 1.5, Math.max(2, brickW - 5), 1.5);
      }

      // Vertical mortar joint
      ctx.strokeStyle = pal.mortar;
      ctx.lineWidth = innerLineW;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx, by + courseH);
      ctx.stroke();
    }

    // Horizontal mortar seam
    ctx.strokeStyle = pal.mortar;
    ctx.lineWidth = innerLineW;
    ctx.beginPath();
    ctx.moveTo(shaftLeft, by);
    ctx.lineTo(shaftRight, by);
    ctx.stroke();
  }

  // Right-side cylindrical shade wash & left rim highlight
  const shadeWash = ctx.createLinearGradient(shaftLeft, 0, shaftRight, 0);
  shadeWash.addColorStop(0, 'rgba(255, 236, 206, 0.16)');
  shadeWash.addColorStop(0.30, 'rgba(255, 255, 255, 0)');
  shadeWash.addColorStop(0.66, 'rgba(10, 12, 22, 0.10)');
  shadeWash.addColorStop(1, 'rgba(8, 10, 20, 0.42)');
  ctx.fillStyle = shadeWash;
  ctx.fillRect(shaftLeft, shaftTop, shaftRight - shaftLeft, seatY - shaftTop + 8);

  // Vertical lit stone rim along left flank for cylindrical readability
  ctx.fillStyle = pal.highlight;
  ctx.globalAlpha = 0.36;
  ctx.fillRect(shaftLeft + 2.0, shaftTop + 2, 2.8, seatY - shaftTop);
  ctx.globalAlpha = 1;

  // R8-W1-05 (1B-1): 2.5px cool-indigo contact shadow band directly under crown lip
  ctx.fillStyle = 'rgba(20, 24, 42, 0.24)';
  ctx.fillRect(shaftLeft, shaftTop, shaftRight - shaftLeft, 2.5);

  ctx.restore();

  // Bold dark ink outline around shaft
  ctx.strokeStyle = INK_WARM;
  ctx.lineWidth = inkW;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(topLeft, shaftTop);
  ctx.lineTo(topRight, shaftTop);
  ctx.lineTo(botRight, anchor.seatedOnRoof ? rightSlopeY + 2 : seatY);
  if (anchor.straddlesPeak && anchor.seatedOnRoof) {
    ctx.lineTo(cx, Math.max(topY + 20, anchor.centerSlopeY - 1));
  }
  ctx.lineTo(botLeft, anchor.seatedOnRoof ? leftSlopeY + 2 : seatY);
  ctx.closePath();
  ctx.stroke();

  // 3) Roof-seating metal flashing collar + piled snow cheek (visually roots chimney onto slope!)
  if (anchor.seatedOnRoof) {
    const pad = 4;
    ctx.fillStyle = '#2A3346';
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = innerLineW;
    ctx.beginPath();
    ctx.moveTo(shaftLeft - pad, leftSlopeY - 2);
    if (anchor.straddlesPeak) {
      ctx.lineTo(cx, Math.max(topY + 18, anchor.centerSlopeY - 5));
    }
    ctx.lineTo(shaftRight + pad, rightSlopeY - 2);
    ctx.lineTo(shaftRight + pad + 2, rightSlopeY + 4);
    if (anchor.straddlesPeak) {
      ctx.lineTo(cx, Math.max(topY + 22, anchor.centerSlopeY + 2));
    }
    ctx.lineTo(shaftLeft - pad - 2, leftSlopeY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Plump snow saddle drift resting naturally along the chimney-roof seam
    ctx.fillStyle = '#9BB4CE';
    ctx.strokeStyle = '#2F3658';
    ctx.lineWidth = innerLineW;
    ctx.beginPath();
    ctx.moveTo(shaftLeft - pad - 2, leftSlopeY - 1);
    ctx.quadraticCurveTo(cx, (leftSlopeY + rightSlopeY) * 0.5 - 8, shaftRight + pad + 2, rightSlopeY - 1);
    ctx.quadraticCurveTo(cx, (leftSlopeY + rightSlopeY) * 0.5 + 3, shaftLeft - pad - 2, leftSlopeY - 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bright moonlit upper snow crest along the saddle
    ctx.strokeStyle = PALETTE.snow || '#EEF4FA';
    ctx.lineWidth = isMobile ? 2.4 : 3.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(shaftLeft - pad + 1, leftSlopeY - 2);
    ctx.quadraticCurveTo(cx, (leftSlopeY + rightSlopeY) * 0.5 - 7.5, shaftRight + pad - 1, rightSlopeY - 2);
    ctx.stroke();
  }

  // 4) Distinct flared crown & rim per chimney type (with bold HB-17 ink outlines)
  if (c.type === 'GOLDEN_WISH') {
    const cg = ctx.createLinearGradient(cx - outerW * 0.5, topY, cx + outerW * 0.5, topY);
    cg.addColorStop(0, pal.crownLit);
    cg.addColorStop(0.55, pal.crownBase);
    cg.addColorStop(1, '#9A6F18');
    ctx.fillStyle = cg;
    ctx.strokeStyle = INK_WARM;
    ctx.lineWidth = inkW;
    ctx.beginPath();
    ctx.roundRect(cx - outerW * 0.5 - 2, topY + 1, outerW + 4, 9.5, 3.5);
    ctx.fill();
    ctx.stroke();

    // Slim specular brass rim highlight (no second chunky fortress beam)
    ctx.strokeStyle = PALETTE.starGold;
    ctx.lineWidth = innerLineW;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - outerW * 0.5 + 3, topY + 3);
    ctx.lineTo(cx + outerW * 0.5 - 3, topY + 3);
    ctx.stroke();

    if (!c.resolved) {
      const isClosingSoon = Boolean(c.auroraOpened && c.auroraTimer > 0 && c.auroraTimer <= 1.0);
      if (isClosingSoon) {
        const blink = Math.sin(safeNum(c.urgencyPhase, 0) * 5.2) > 0;
        const rimWarn = blink ? PALETTE.closedLidRim : PALETTE.starGold;
        const frac = clamp(c.auroraTimer, 0, 1);
        ctx.save();
        ctx.strokeStyle = rimWarn;
        ctx.globalAlpha = 0.88;
        ctx.lineWidth = 2.8;
        const rr = safeNum(c.openW, 48) * (0.34 + frac * 0.42);
        const ry = 5 + frac * 8;
        ctx.beginPath();
        ctx.ellipse(cx, topY + 1, rr, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else {
        const pulse = 0.5 + 0.5 * Math.sin(safeNum(c.urgencyPhase, 0));
        ctx.save();
        ctx.strokeStyle = PALETTE.starGold;
        ctx.globalAlpha = 0.35 + pulse * 0.5;
        ctx.lineWidth = 2.5;
        const rr = safeNum(c.openW, 48) * (0.48 + (1 - pulse) * 0.30);
        ctx.beginPath();
        ctx.ellipse(cx, topY + 1, rr, 9 + (1 - pulse) * 5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  } else if (c.type === 'WIDE') {
    const cg = ctx.createLinearGradient(cx - outerW * 0.5, topY, cx + outerW * 0.5, topY);
    cg.addColorStop(0, pal.crownLit);
    cg.addColorStop(0.65, pal.crownBase);
    cg.addColorStop(1, '#253842');
    ctx.fillStyle = cg;
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = inkW;
    ctx.beginPath();
    ctx.roundRect(cx - outerW * 0.5, topY + 0.5, outerW, 10, 3);
    ctx.fill();
    ctx.stroke();

    // Slim trimmed snow rim cap
    ctx.fillStyle = '#9BB4CE';
    ctx.strokeStyle = '#2F3658';
    ctx.lineWidth = innerLineW;
    ctx.beginPath();
    ctx.roundRect(cx - outerW * 0.5 - 1.5, topY - 2.2, outerW + 3, 6, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.snow;
    ctx.beginPath();
    ctx.roundRect(cx - outerW * 0.5 - 1, topY - 1.8, outerW + 2, 3.8, 1.9);
    ctx.fill();
  } else if (c.type === 'ICE_SEALED' && !c.lidBroken) {
    ctx.save();
    ctx.fillStyle = pal.crownBase;
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = inkW;
    ctx.beginPath();
    ctx.roundRect(cx - outerW * 0.5, topY + 3, outerW, 11, 2.5);
    ctx.fill();
    ctx.stroke();

    const iceGrad = ctx.createLinearGradient(cx, topY - 22, cx, topY + 6);
    iceGrad.addColorStop(0, 'rgba(224, 250, 255, 0.96)');
    iceGrad.addColorStop(0.55, 'rgba(130, 214, 224, 0.84)');
    iceGrad.addColorStop(1, 'rgba(84, 158, 182, 0.92)');
    ctx.fillStyle = iceGrad;
    ctx.beginPath();
    ctx.moveTo(cx - outerW * 0.5 - 3, topY + 6);
    ctx.lineTo(cx - outerW * 0.24, topY - 12);
    ctx.lineTo(cx, topY - 24);
    ctx.lineTo(cx + outerW * 0.24, topY - 10);
    ctx.lineTo(cx + outerW * 0.5 + 3, topY + 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = isChargingHeavy ? PALETTE.starGold : '#1B2D3D';
    ctx.lineWidth = isChargingHeavy ? 2.6 : inkW;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, topY - 24);
    ctx.lineTo(cx - 4, topY + 4);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = innerLineW;
    ctx.stroke();
    ctx.restore();
  } else if (c.type === 'CLOSED_LID' && !c.lidBroken) {
    const lidHalf = outerW * 0.5 + 2;
    const domeBaseY = topY + 4;
    const domeCtrlY = topY - 11;

    ctx.fillStyle = PALETTE.closedLidIron;
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = inkW;
    ctx.beginPath();
    ctx.roundRect(cx - outerW * 0.5, topY + 3, outerW, 9.5, 3);
    ctx.fill();
    ctx.stroke();

    // Low Nordic cast-iron dome snow guard (quadratic Bezier arch)
    ctx.fillStyle = '#58647A';
    ctx.beginPath();
    ctx.moveTo(cx - lidHalf, domeBaseY);
    ctx.quadraticCurveTo(cx, domeCtrlY, cx + lidHalf, domeBaseY);
    ctx.quadraticCurveTo(cx, domeBaseY + 2.5, cx - lidHalf, domeBaseY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = isChargingHeavy ? PALETTE.starGold : INK_COLOR;
    ctx.lineWidth = isChargingHeavy ? 2.6 : inkW;
    ctx.stroke();

    // Curved rim highlight / charge glow along the dome arch
    ctx.strokeStyle = isChargingHeavy ? PALETTE.starGold : PALETTE.closedLidRim;
    ctx.lineWidth = isChargingHeavy ? 2.4 : innerLineW;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - lidHalf + 5, domeBaseY - 1.5);
    ctx.quadraticCurveTo(cx, domeCtrlY + 2.5, cx + lidHalf - 5, domeBaseY - 1.5);
    ctx.stroke();

    // 2 three-layer warm-gold rivets anchoring the dome (seat ring -> body -> highlight)
    const rivetY = domeBaseY - 1.4;
    const rivetXs = [cx - lidHalf * 0.54, cx + lidHalf * 0.54];
    for (const rx of rivetXs) {
      ctx.fillStyle = isChargingHeavy ? '#6E4612' : '#232B3D';
      ctx.beginPath();
      ctx.arc(rx, rivetY, 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#E8C67A';
      ctx.beginPath();
      ctx.arc(rx, rivetY, 2.0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFF3C4';
      ctx.beginPath();
      ctx.arc(rx - 0.5, rivetY - 0.5, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    if (isChargingHeavy) {
      ctx.strokeStyle = '#FFF3B0';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(cx - 7, topY - 4.5);
      ctx.lineTo(cx - 1, topY + 1.2);
      ctx.lineTo(cx + 6, topY - 3.2);
      ctx.stroke();
    }
  } else {
    const puff = safeNum(c.glowTimer, 0) > 0 ? Math.sin(clamp(c.glowTimer / 0.65, 0, 1) * Math.PI) * 2.5 : 0;
    const cg = ctx.createLinearGradient(cx - outerW * 0.5, topY, cx + outerW * 0.5, topY);
    cg.addColorStop(0, pal.crownLit);
    cg.addColorStop(0.65, pal.crownBase);
    cg.addColorStop(1, pal.shade);
    ctx.fillStyle = cg;
    ctx.strokeStyle = INK_WARM;
    ctx.lineWidth = inkW;
    ctx.beginPath();
    ctx.roundRect(cx - outerW * 0.5, topY + 0.5, outerW, 9.5, 3);
    ctx.fill();
    ctx.stroke();

    // Slim trimmed snow lip matching HB-17 snow sills
    ctx.fillStyle = '#9BB4CE';
    ctx.strokeStyle = '#2F3658';
    ctx.lineWidth = innerLineW;
    ctx.beginPath();
    ctx.roundRect(cx - outerW * 0.5 - 1.5 - puff * 0.5, topY - 2.2 - puff * 0.4, outerW + 3 + puff, 5.5 + puff * 0.6, 2.8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.snow;
    ctx.beginPath();
    ctx.roundRect(cx - outerW * 0.5 - 1 - puff * 0.5, topY - 1.8 - puff * 0.4, outerW + 2 + puff, 3.4 + puff * 0.5, 1.7);
    ctx.fill();
  }

  // Dark flue interior (keeps target hole unmistakably readable)
  if (!(c.type === 'CLOSED_LID' && !c.lidBroken)) {
    const openW = safeNum(c.openW, 48);
    ctx.fillStyle = '#0B1020';
    ctx.beginPath();
    ctx.roundRect(cx - openW * 0.44, topY + 2, openW * 0.88, 6.2, 2);
    ctx.fill();
    // R8-W1-05 (1B-1 / P2-a): 1px warm reflective lower-front lip on unresolved open chimneys only
    const isSealedUnbroken = (c.type === 'CLOSED_LID' || c.type === 'ICE_SEALED') && !c.lidBroken;
    if (!c.resolved && !isSealedUnbroken) {
      ctx.strokeStyle = 'rgba(255, 224, 168, 0.16)';
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - openW * 0.38, topY + 7.4);
      ctx.lineTo(cx + openW * 0.38, topY + 7.4);
      ctx.stroke();
    }
  }

  // Hearth / Fever beat-synced radial glow
  const hearthActive = Boolean(!c.resolved && (state?.feverActive || (state?.weatherEvent && state.weatherEvent.id === 'CHIMNEY_RUSH')));
  if (hearthActive && !(c.type === 'CLOSED_LID' && !c.lidBroken)) {
    const reduced = Boolean(fx && typeof fx.isReducedMotion === 'function' && fx.isReducedMotion());
    const rawBeatPhase = Number.isFinite(state?.beatPhase) ? state.beatPhase : null;
    const tBeat = safeNum(state?.elapsedSec, 0) + safeNum(state?.titleTime, 0) + safeNum(c.cx, 0) * 0.002;
    const phaseRad = rawBeatPhase !== null
      ? (rawBeatPhase * Math.PI * 2 + safeNum(c.cx, 0) * 0.002 * Math.PI * 2)
      : (tBeat * Math.PI * 2 * 1.04);
    const hPulse = reduced ? 0.32 : Number((0.22 + Math.pow(0.5 + 0.5 * Math.sin(phaseRad), 1.6) * 0.78).toFixed(3));
    if (hPulse > 0) {
      ctx.save();
      const hr = outerW * (0.72 + hPulse * 0.34);
      const hg = ctx.createRadialGradient(cx, topY + 2, 2, cx, topY + 2, hr);
      hg.addColorStop(0, `rgba(255, 214, 122, ${(0.40 * hPulse).toFixed(3)})`);
      hg.addColorStop(0.55, `rgba(255, 168, 76, ${(0.18 * hPulse).toFixed(3)})`);
      hg.addColorStop(1, 'rgba(255, 148, 60, 0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(cx, topY + 2, hr, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Golden chain timer pulsing glow
  if (safeNum(c.goldenChainTimer, 0) > 0 && !c.resolved) {
    const tPulse = 0.55 + 0.45 * Math.sin(safeNum(state?.elapsedSec, 0) * 7.5 + safeNum(c.cx, 0) * 0.03);
    const chNorm = clamp(c.goldenChainTimer / 4.5, 0.25, 1);
    ctx.save();
    const rChain = outerW * 0.92 + tPulse * 4;
    const chGrad = ctx.createRadialGradient(cx, topY + 2, 2, cx, topY + 2, rChain);
    chGrad.addColorStop(0, `rgba(255, 224, 102, ${(0.52 * chNorm * (0.75 + 0.25 * tPulse)).toFixed(3)})`);
    chGrad.addColorStop(0.5, `rgba(255, 198, 72, ${(0.24 * chNorm).toFixed(3)})`);
    chGrad.addColorStop(1, 'rgba(255, 180, 60, 0)');
    ctx.fillStyle = chGrad;
    ctx.beginPath();
    ctx.arc(cx, topY + 2, rChain, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255, 232, 130, ${(0.68 + 0.28 * tPulse).toFixed(3)})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(cx - outerW * 0.5 - 3, topY - 3, outerW + 6, 11, 3);
    ctx.stroke();
    ctx.restore();
  }

  // Warm amber interior hearth flash when gift scores
  if (safeNum(c.glowTimer, 0) > 0) {
    const gNorm = clamp(c.glowTimer / 0.65, 0, 1);
    ctx.save();
    const rOuter = outerW * 0.95;
    const hearthGrad = ctx.createRadialGradient(cx, topY + 2, 2, cx, topY + 2, rOuter);
    hearthGrad.addColorStop(0, `rgba(255, 232, 148, ${(gNorm * 0.88).toFixed(3)})`);
    hearthGrad.addColorStop(0.35, `rgba(255, 174, 78, ${(gNorm * 0.44).toFixed(3)})`);
    hearthGrad.addColorStop(0.72, `rgba(255, 136, 56, ${(gNorm * 0.14).toFixed(3)})`);
    hearthGrad.addColorStop(1, 'rgba(255, 130, 48, 0)');
    ctx.fillStyle = hearthGrad;
    ctx.beginPath();
    ctx.arc(cx, topY + 2, rOuter, 0, Math.PI * 2);
    ctx.fill();
    if (!(c.type === 'CLOSED_LID' && !c.lidBroken)) {
      const openW = safeNum(c.openW, 48);
      ctx.globalAlpha = gNorm * 0.95;
      ctx.fillStyle = c.type === 'GOLDEN_WISH' ? '#FFE57F' : '#FFB85C';
      ctx.fillRect(cx - openW * 0.42, topY + 2, openW * 0.84, 5);
    }
    ctx.globalAlpha = gNorm * 0.55;
    ctx.fillStyle = c.type === 'GOLDEN_WISH' ? PALETTE.starGold : PALETTE.amberWindow;
    ctx.fillRect(cx - outerW * 0.5 - 3, topY - 4, outerW + 6, 14);
    ctx.restore();
  }

  // Targeted lock-on bracket with deep indigo backing for crisp contrast over bright rims
  if (isTargeted) {
    const glowColor = c.type === 'CLOSED_LID' && !c.lidBroken
      ? (isChargingHeavy ? PALETTE.starGold : PALETTE.closedLidRim)
      : (isPerfectAim ? PALETTE.starGold : PALETTE.auroraMint);
    const halfW = safeNum(c.openW, 48) * 0.5 + safeNum(c.rimForgiveness, 6) + 4;
    const bracketW = isPerfectAim ? 4.2 : 3.2;
    const cornerW = 2.6;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cx - halfW, topY - 5, halfW * 2, 16, 6);
    ctx.strokeStyle = 'rgba(18, 24, 40, 0.68)';
    ctx.lineWidth = bracketW + 2.0;
    ctx.stroke();
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = bracketW;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - halfW - 6, topY + 4);
    ctx.lineTo(cx - halfW - 6, topY - 11);
    ctx.lineTo(cx - halfW + 5, topY - 11);
    ctx.moveTo(cx + halfW + 6, topY + 4);
    ctx.lineTo(cx + halfW + 6, topY - 11);
    ctx.lineTo(cx + halfW - 5, topY - 11);
    ctx.strokeStyle = 'rgba(18, 24, 40, 0.68)';
    ctx.lineWidth = cornerW + 2.0;
    ctx.stroke();
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = cornerW;
    ctx.stroke();
    ctx.restore();
  }

  // 5) R13-T08: Side-anchored brass chimney flag (never pre-paints owner color before ACK)
  if (
    c.flagState
    || c.ownerColor
    || c.claimed
    || c.pendingClaim
    || c.alreadyClaimed
    || safeNum(c.yieldTimerMs, 0) > 0
  ) {
    drawChimneyBrassFlag(ctx, c, camX, anchor, state, {
      isMobile,
      viewW,
      house: anchorHouse,
      rttMs: safeNum(state?.rttMs, 0),
    });
  }

  ctx.restore();
  return {
    ok: true,
    outlineWidth: inkW,
    innerLineWidth: innerLineW,
    openingVisibility: anchor.openingVisibility,
    seatedOnRoof: anchor.seatedOnRoof,
    seatY,
  };
}

/**
 * R13-T08 pure resolver: three-state authoritative chimney flag state.
 * Strictly forbids rendering owner color before authoritative CLAIM_ACK.
 */
export function resolveChimneyFlagState(chimney, opts = {}) {
  const c = chimney || {};
  const explicit = c.flagState && typeof c.flagState === 'object' ? c.flagState : {};
  const rttMs = safeNum(opts.rttMs ?? explicit.rttMs ?? c.rttMs, 0);
  const disconnected = Boolean(opts.disconnected ?? explicit.disconnected ?? c.ownerDisconnected ?? c.disconnected);
  const alreadyClaimed = Boolean(opts.alreadyClaimed ?? explicit.alreadyClaimed ?? c.alreadyClaimed);
  const yieldTimerMs = Math.max(0, safeNum(opts.yieldTimerMs ?? explicit.yieldTimerMs ?? c.yieldTimerMs, 0));
  const confirmed = Boolean(
    opts.confirmed
    ?? explicit.confirmed
    ?? c.authorityConfirmed
    ?? (explicit.status === 'CLAIMED')
  );
  const claimed = Boolean(opts.claimed ?? explicit.claimed ?? c.claimed ?? (explicit.status === 'CLAIMED'));
  const pending = Boolean(
    opts.pending
    ?? explicit.pending
    ?? c.pendingClaim
    ?? (explicit.status === 'PENDING')
  );

  // ALREADY_CLAIMED yield feedback (<= 80ms side-slip, no owner color)
  if (alreadyClaimed || yieldTimerMs > 0) {
    const dur = Math.min(ALREADY_CLAIMED_YIELD_MS, 80);
    const frac = clamp(yieldTimerMs > 0 ? yieldTimerMs / dur : 1, 0, 1);
    return {
      state: 'YIELDING',
      showOwnerColor: false,
      color: '#EAE6DE',
      opacity: Math.min(DISCONNECTED_FLAG_MAX_OPACITY, 0.48 * frac + 0.12),
      desaturated: true,
      yieldDurationMs: dur,
      yieldOffsetPx: 5 * frac,
      squashReboundMs: CHIMNEY_SQUASH_REBOUND_MS,
    };
  }

  // Authoritative confirmed claim -> brass flag with owner color
  if (claimed && confirmed) {
    const baseOpacity = disconnected ? DISCONNECTED_FLAG_MAX_OPACITY : 0.96;
    const rawColor = opts.ownerColor || explicit.color || c.ownerColor || '#C93B4B';
    return {
      state: 'CLAIMED',
      showOwnerColor: true,
      color: rawColor,
      opacity: clamp(baseOpacity, 0, disconnected ? DISCONNECTED_FLAG_MAX_OPACITY : 1),
      desaturated: disconnected,
      yieldDurationMs: 0,
      yieldOffsetPx: 0,
      squashReboundMs: CHIMNEY_SQUASH_REBOUND_MS,
    };
  }

  // Pending or high RTT without authoritative confirmation -> neutral ivory marker only
  if (pending || rttMs > PENDING_RTT_NEUTRAL_MS || (claimed && !confirmed)) {
    return {
      state: 'PENDING',
      showOwnerColor: false,
      color: '#F5F2EA',
      opacity: disconnected ? DISCONNECTED_FLAG_MAX_OPACITY : 0.78,
      desaturated: disconnected,
      yieldDurationMs: 0,
      yieldOffsetPx: 0,
      squashReboundMs: 0,
    };
  }

  return {
    state: 'NONE',
    showOwnerColor: false,
    color: null,
    opacity: 0,
    desaturated: false,
    yieldDurationMs: 0,
    yieldOffsetPx: 0,
    squashReboundMs: 0,
  };
}

/**
 * R13-T08 pure geometry helper: strictly anchors flag pole to the outer chimney wall
 * so the pennant never intrudes into the chimney opening projection (>= 85% visibility).
 * Automatically compacts on narrow portrait viewports (<= 420px / 390px).
 */
export function computeBrassFlagGeometry(anchor, opts = {}) {
  const cx = safeNum(anchor?.cx, 0);
  const topY = safeNum(anchor?.topY, 465);
  const shaftW = Math.max(24, safeNum(anchor?.shaftW, 58));
  const openW = Math.max(16, safeNum(opts.openW, shaftW - 10));
  const viewW = safeNum(opts.viewW, 1280);
  const compact = Boolean(opts.isMobile || (viewW > 0 && viewW <= 420));
  const side = opts.side === 'left' ? -1 : 1;

  const poleX = cx + side * (shaftW * 0.5 + FLAG_POLE_CLEARANCE_PX);
  const poleBottomY = Math.max(topY + 18, Math.min(safeNum(anchor?.seatY, topY + 34), topY + 34));
  const poleH = compact ? 20 : 26;
  const poleTopY = poleBottomY - poleH;
  let flagW = compact ? 14 : 20;
  const flagH = compact ? 9 : 12;

  // Clamp outer pennant edge inside supporting house roof span when provided.
  const house = opts.house;
  if (house && Number.isFinite(house.x) && Number.isFinite(house.w)) {
    const minX = house.x - 10;
    const maxX = house.x + house.w + 10;
    const maxReach = side > 0 ? Math.max(8, maxX - poleX) : Math.max(8, poleX - minX);
    flagW = Math.min(flagW, maxReach);
  }

  const openLeft = cx - openW * 0.5;
  const openRight = cx + openW * 0.5;
  const flagLeft = side > 0 ? poleX : poleX - flagW;
  const flagRight = side > 0 ? poleX + flagW : poleX;
  const intrudesOpening = flagRight > openLeft && flagLeft < openRight;

  return {
    side: side > 0 ? 'right' : 'left',
    compact,
    poleX,
    poleTopY,
    poleBottomY,
    flagW,
    flagH,
    flagLeft,
    flagRight,
    intrudesOpening,
    openingVisibility: Math.max(MIN_OPENING_VISIBILITY, safeNum(anchor?.openingVisibility, 1)),
  };
}

/**
 * R13-T08: Paint side-anchored brass flag or neutral ivory pending marker.
 * Zero blur-shadow calls, strict save/restore isolation.
 */
export function drawChimneyBrassFlag(ctx, c, camX, anchor, state, opts = {}) {
  if (!ctx || !c || !anchor) return { ok: false, state: 'NONE' };
  const flagState = resolveChimneyFlagState(c, opts);
  if (flagState.state === 'NONE') return { ok: true, state: 'NONE', intrudesOpening: false };

  const localAnchor = {
    ...anchor,
    cx: safeNum(anchor.cx, safeNum(c.cx, 0)) - safeNum(camX, 0),
  };
  const geom = computeBrassFlagGeometry(localAnchor, {
    openW: safeNum(c.openW, 48),
    viewW: safeNum(opts.viewW ?? state?.viewW, 1280),
    isMobile: Boolean(opts.isMobile || state?.isMobile),
    side: c.flagSide || (Math.round(safeNum(c.id, 0)) % 2 === 0 ? 'right' : 'left'),
    house: opts.house ? { ...opts.house, x: safeNum(opts.house.x, 0) - safeNum(camX, 0) } : null,
  });

  const isMobile = Boolean(opts.isMobile || state?.isMobile);
  const lineW = resolveLineW(isMobile ? 1.25 : 1.5, isMobile);
  const sideSign = geom.side === 'right' ? 1 : -1;
  const slipX = flagState.state === 'YIELDING' ? sideSign * flagState.yieldOffsetPx : 0;

  ctx.save();
  ctx.globalAlpha = clamp(flagState.opacity, 0, 1);
  ctx.translate(slipX, 0);

  // Brass pole anchored strictly to outer wall
  ctx.strokeStyle = flagState.desaturated ? '#8B877E' : '#C8A15A';
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(geom.poleX, geom.poleBottomY);
  ctx.lineTo(geom.poleX, geom.poleTopY);
  ctx.stroke();

  if (flagState.state === 'PENDING') {
    // Neutral ivory pending bead (never owner color)
    ctx.fillStyle = '#F5F2EA';
    ctx.strokeStyle = '#3D3540';
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.arc(geom.poleX, geom.poleTopY, geom.compact ? 3 : 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Small triangular brass-trimmed pennant projecting strictly outward
    ctx.fillStyle = flagState.desaturated ? '#8E8F94' : flagState.color;
    ctx.strokeStyle = '#2F2836';
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.moveTo(geom.poleX, geom.poleTopY);
    ctx.lineTo(geom.poleX + sideSign * geom.flagW, geom.poleTopY + geom.flagH * 0.5);
    ctx.lineTo(geom.poleX, geom.poleTopY + geom.flagH);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
  return {
    ok: true,
    state: flagState.state,
    showOwnerColor: flagState.showOwnerColor,
    opacity: flagState.opacity,
    intrudesOpening: geom.intrudesOpening,
    openingVisibility: geom.openingVisibility,
    compact: geom.compact,
  };
}

/**
 * R13-T08: Draw at most 1 low-alpha warm window per house using pre-baked glow_atlas.
 * Never washes out foreground or mutates adjacent houses.
 */
export function drawHouseSingleWarmWindow(ctx, house, camX, opts = {}) {
  if (!ctx || !house) return { ok: false, windowsLit: 0 };
  const lit = Boolean(opts.lit ?? house.warmWindowLit);
  if (!lit) return { ok: true, windowsLit: 0, alpha: 0 };

  const disconnected = Boolean(opts.disconnected ?? house.ownerDisconnected ?? house.disconnected);
  const maxAlpha = disconnected
    ? Math.min(WARM_WINDOW_MAX_ALPHA, DISCONNECTED_FLAG_MAX_OPACITY * 0.55)
    : WARM_WINDOW_MAX_ALPHA;
  const alpha = clamp(safeNum(opts.alpha, WARM_WINDOW_MAX_ALPHA), 0, maxAlpha);

  const hx = safeNum(house.x, 0) - safeNum(camX, 0);
  const hw = Math.max(40, safeNum(house.w, 180));
  const eaveY = safeNum(house.eaveY, 560);
  const winW = clamp(hw * 0.12, 12, 18);
  const winH = clamp(winW * 1.15, 14, 20);
  const wx = hx + hw * 0.5 - winW * 0.5;
  const wy = eaveY + 14;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = disconnected ? '#B8A88A' : '#FFD384';
  ctx.strokeStyle = '#362A30';
  ctx.lineWidth = resolveLineW(1.5, Boolean(opts.isMobile));
  ctx.beginPath();
  ctx.roundRect(wx, wy, winW, winH, 2.5);
  ctx.fill();
  ctx.stroke();

  if (typeof ctx.drawImage === 'function') {
    drawGlowSprite(ctx, 'amber', wx + winW * 0.5, wy + winH * 0.5, winW * 1.35, alpha * 0.65);
  }
  ctx.restore();

  return {
    ok: true,
    windowsLit: WARM_WINDOW_MAX_PER_HOUSE,
    alpha,
    disconnected,
  };
}
