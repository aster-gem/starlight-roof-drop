/**
 * src/render/sleigh.js — Backlit Aster cat-ear sleigh-rider silhouette,
 * glowing 4-point star prow lantern with soft light cone, tapered fluttering ribbon scarf,
 * Fever lit-antler leaping reindeer guide with golden rein ribbon,
 * brass forge charge ring, HONEST camera-space dotted guide stub,
 * and translucent mint/cyan partner Ghost Sleigh with breathing aligned edge chevron.
 */

import { CONSTANTS, PALETTE, GIFT_SPECS, LIVERIES, sanitizeLiveryId, clamp, lerp } from '../core.js';
import { drawHeavyGoldBox } from './toys/heavy_gold_box.js';
import { drawCandyCane } from './toys/candy_cane.js';
import { drawScallopChute } from './toys/scallop_chute.js';
import { drawCrystalSnowball } from './toys/crystal_snowball.js';
import { createKittyBustCache } from './actors/sleigh/kitty_bust_cache.js';
import { drawChargeRatchetArc } from './actors/sleigh/charge_ratchet_arc.js';
import { getGlowSprites } from './textures.js';
import { drawSleighHull } from './actors/sleigh_hull.js';
import {
  createBellShakeState,
  impulseBellShake,
  stepBellShake,
  createSleighMotionOut,
  computeSleighMotion,
  getCachedLampConeGradient,
} from './motion/sleigh_motion.js';

// R2-MOT-01 / R2-MOT-02: reusable zero-GC motion state & damped bell shake spring
const _sleighBellState = createBellShakeState();
const _sleighMotionOut = createSleighMotionOut();
let _prevSleighTime = 0;
let _prevFeverActive = false;

// R14-T11: Single static 128x128 offscreen bust cache (1 drawImage per frame, zero shadowBlur).
// Hard coordinates inside sleigh local space: anchor x=-5, width/height=40px (38-42px),
// right edge = 15 <= 16 (>= 3px clearance from prow star left tip x=19), top = -28 >= -28.
const KITTY_BUST_RECT = Object.freeze({ x: -25, y: -28, w: 40, h: 40 });
const KITTY_WARM_RIM = Object.freeze({ x: 11, y: -2, r: 12, alpha: 0.12 });

let sharedKittyBustCache = null;

function getKittyBustCache() {
  if (!sharedKittyBustCache) {
    const dpr = typeof globalThis.devicePixelRatio === 'number' ? globalThis.devicePixelRatio : 1;
    sharedKittyBustCache = createKittyBustCache({ dpr });
    sharedKittyBustCache.warm();
  }
  return sharedKittyBustCache;
}

/**
 * Pure M20 helper: gate & compute icy #DCE8FF scarf tail frost-sparkle intensity
 * during deep-winter odd wave cycles (damped under prefers-reduced-motion).
 */
export function getScarfFrostSparkle(waveCycle = 0, timeSec = 0, reduced = false) {
  const c = Number.isFinite(waveCycle) ? Math.floor(Math.max(0, waveCycle)) : 0;
  if (c % 2 === 0) return { active: false, alpha: 0, driftX: 0, driftY: 0 };
  const t = Number.isFinite(timeSec) ? timeSec : 0;
  if (reduced) {
    return { active: true, alpha: 0.36, driftX: -6, driftY: -2 };
  }
  const wave = 0.5 + 0.5 * Math.sin(t * 5.2);
  return {
    active: wave > 0.32,
    alpha: wave > 0.32 ? Number(((wave - 0.32) / 0.68 * 0.78).toFixed(3)) : 0,
    driftX: -5 - ((t * 18) % 14),
    driftY: Math.sin(t * 3.8) * 3.5,
  };
}

function drawTaperedScarf(ctx, scarf, feverActive, livery = null, frost = null) {
  const nodes = scarf.nodes;
  if (!nodes || nodes.length < 2) return;

  const upper = [];
  const lower = [];

  for (let i = 0; i < nodes.length; i++) {
    const p = nodes[i];
    const prev = nodes[Math.max(0, i - 1)];
    const next = nodes[Math.min(nodes.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;

    const frac = i / (nodes.length - 1);
    const halfW = lerp(5.2, 1.4, frac) * (feverActive ? 1.15 : 1.0);
    upper.push({ x: p.x + nx * halfW, y: p.y + ny * halfW });
    lower.push({ x: p.x - nx * halfW, y: p.y - ny * halfW });
  }

  ctx.save();
  const scarfStart = livery ? livery.scarfStart : '#E84A5F';
  const scarfMid = livery ? livery.scarfMid : '#F26B7A';
  const scarfEnd = livery ? livery.scarfEnd : '#FFE066';
  
  /* gouache: replaced shadowBlur with soft glow sprite */
  const g = ctx.createLinearGradient(nodes[0].x, nodes[0].y, nodes[nodes.length - 1].x, nodes[nodes.length - 1].y);
  if (feverActive) {
    g.addColorStop(0, '#FFE066');
    g.addColorStop(1, '#5CE6C0');
  } else {
    g.addColorStop(0, scarfStart);
    g.addColorStop(0.7, scarfMid);
    g.addColorStop(1, scarfEnd);
  }
  ctx.fillStyle = g;

  ctx.beginPath();
  ctx.moveTo(upper[0].x, upper[0].y);
  for (let i = 1; i < upper.length; i++) ctx.lineTo(upper[i].x, upper[i].y);
  const tail = nodes[nodes.length - 1];
  const prevTail = nodes[nodes.length - 2];
  const tailDirX = (tail.x - prevTail.x) / (Math.hypot(tail.x - prevTail.x, tail.y - prevTail.y) || 1);
  const tailDirY = (tail.y - prevTail.y) / (Math.hypot(tail.x - prevTail.x, tail.y - prevTail.y) || 1);
  ctx.lineTo(tail.x + tailDirX * 6, tail.y + tailDirY * 6 - 3);
  ctx.lineTo(tail.x - tailDirX * 1.5, tail.y - tailDirY * 1.5);
  ctx.lineTo(tail.x + tailDirX * 6, tail.y + tailDirY * 6 + 3);
  for (let i = lower.length - 1; i >= 0; i--) ctx.lineTo(lower[i].x, lower[i].y);
  ctx.closePath();
  ctx.fill();

  // M20: Faint icy #DCE8FF frost-sparkle off the scarf tail tip in odd wave cycles
  if (frost && frost.active && frost.alpha > 0) {
    const fx0 = tail.x + frost.driftX;
    const fy0 = tail.y + frost.driftY;
    ctx.globalAlpha = frost.alpha;
    ctx.fillStyle = '#DCE8FF';
    
    /* gouache: replaced shadowBlur with soft glow sprite */
    const r = 3.2;
    ctx.beginPath();
    ctx.moveTo(fx0, fy0 - r);
    ctx.lineTo(fx0 + r * 0.35, fy0 - r * 0.35);
    ctx.lineTo(fx0 + r, fy0);
    ctx.lineTo(fx0 + r * 0.35, fy0 + r * 0.35);
    ctx.lineTo(fx0, fy0 + r);
    ctx.lineTo(fx0 - r * 0.35, fy0 + r * 0.35);
    ctx.lineTo(fx0 - r, fy0);
    ctx.lineTo(fx0 - r * 0.35, fy0 - r * 0.35);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.arc(fx0 - 7, fy0 + 2.5, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawGhostMiniScarf(ctx, sx, sy, scarfAngle, timeSec, color, fever) {
  ctx.save();
  ctx.translate(sx - 10, sy + 2);
  ctx.rotate(clamp(scarfAngle * 0.45, -0.35, 0.35));
  const wave1 = Math.sin(timeSec * 8.5) * 4.5;
  const wave2 = Math.sin(timeSec * 8.5 - 1.6) * 7.5;
  ctx.fillStyle = fever ? '#FFE066' : color;
  ctx.beginPath();
  ctx.moveTo(0, -4);
  ctx.quadraticCurveTo(-18, -3 + wave1, -38, -2 + wave2);
  ctx.lineTo(-43, -4.5 + wave2);
  ctx.lineTo(-37, 0.5 + wave2);
  ctx.lineTo(-43, 4.5 + wave2);
  ctx.quadraticCurveTo(-18, 3 + wave1, 0, 3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCrownIcon(ctx, cx, cy, size, color) {
  const hw = size * 0.65;
  const h = size * 0.6;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy + h * 0.5);
  ctx.lineTo(cx - hw, cy - h * 0.35);
  ctx.lineTo(cx - hw * 0.42, cy + h * 0.05);
  ctx.lineTo(cx, cy - h * 0.55);
  ctx.lineTo(cx + hw * 0.42, cy + h * 0.05);
  ctx.lineTo(cx + hw, cy - h * 0.35);
  ctx.lineTo(cx + hw, cy + h * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Sleek leaping lit-antler reindeer guide gliding ahead of Aster's sleigh during STARLIGHT_FEVER,
 * connected by a delicate golden glowing rein/sparkle ribbon.
 */
function drawFeverReindeerGuide(ctx, sx, sy, timeSec, antlerOrbColor = null) {
  const gallop = timeSec * 6.2;
  const bobY = Math.sin(gallop) * 5.5;
  const tilt = Math.cos(gallop) * 0.12 - 0.06;
  const rx = sx + 96;
  const ry = sy - 8 + bobY;

  // Delicate golden glowing rein / sparkle ribbon from sleigh prow to reindeer collar
  const prowX = sx + 30;
  const prowY = sy - 4;
  const collarX = rx - 8;
  const collarY = ry + 1;
  const ctrlX = (prowX + collarX) * 0.5;
  const ctrlY = Math.max(prowY, collarY) + 12 + Math.sin(gallop - 0.6) * 3;

  ctx.save();
  
  /* gouache: replaced shadowBlur with soft glow sprite */
  ctx.strokeStyle = 'rgba(255, 224, 102, 0.78)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(prowX, prowY);
  ctx.quadraticCurveTo(ctrlX, ctrlY, collarX, collarY);
  ctx.stroke();

  // Traveling tiny golden sparkles along rein ribbon
  for (let i = 0; i < 3; i++) {
    const u = ((timeSec * 0.9 + i / 3) % 1);
    const inv = 1 - u;
    const spx = inv * inv * prowX + 2 * inv * u * ctrlX + u * u * collarX;
    const spy = inv * inv * prowY + 2 * inv * u * ctrlY + u * u * collarY;
    ctx.fillStyle = i % 2 === 0 ? '#FFF3B0' : PALETTE.auroraMint;
    ctx.beginPath();
    ctx.arc(spx, spy, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Reindeer twilight silhouette + warm gold rim + lit antlers
  ctx.save();
  ctx.translate(rx, ry);
  ctx.rotate(tilt);

  const legSwing = Math.sin(gallop) * 0.48;
  ctx.strokeStyle = PALETTE.starGold;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Rear leaping leg (dark twilight silhouette core + crisp gold outer rim)
  ctx.save();
  ctx.translate(-13, 5);
  ctx.rotate(-0.42 - legSwing * 0.65);
  ctx.fillStyle = '#12192B';
  ctx.strokeStyle = PALETTE.starGold;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-4, -2);
  ctx.lineTo(3, -1);
  ctx.lineTo(-5, 10);
  ctx.lineTo(-11, 18);
  ctx.lineTo(-15, 17);
  ctx.lineTo(-10, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Front leaping leg (dark twilight silhouette core + crisp gold outer rim)
  ctx.save();
  ctx.translate(10, 4);
  ctx.rotate(0.42 + legSwing * 0.7);
  ctx.fillStyle = '#12192B';
  ctx.strokeStyle = PALETTE.starGold;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-3, -2);
  ctx.lineTo(4, -1);
  ctx.lineTo(11, 8);
  ctx.lineTo(16, 16);
  ctx.lineTo(12, 17);
  ctx.lineTo(7, 9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Sleek torso silhouette
  ctx.fillStyle = '#12192B';
  ctx.strokeStyle = PALETTE.starGold;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(-2, 2, 16, 7.5, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Graceful neck & head
  ctx.beginPath();
  ctx.moveTo(8, -2);
  ctx.quadraticCurveTo(16, -12, 21, -13);
  ctx.lineTo(28, -9);
  ctx.lineTo(22, -4);
  ctx.quadraticCurveTo(16, 2, 10, 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Perky ear + fluffy tail
  ctx.beginPath();
  ctx.moveTo(-17, -1);
  ctx.lineTo(-22, -5);
  ctx.lineTo(-16, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(19, -12);
  ctx.lineTo(16, -19);
  ctx.lineTo(21, -14);
  ctx.closePath();
  ctx.fill();

  // Glowing starlight nose beacon
  ctx.save();
  
  /* gouache: replaced shadowBlur with soft glow sprite */
  ctx.fillStyle = '#FFE066';
  ctx.beginPath();
  ctx.arc(28, -9, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Golden collar bell charm
  ctx.fillStyle = PALETTE.auroraMint;
  ctx.beginPath();
  ctx.arc(10, 3, 2.6, 0, Math.PI * 2);
  ctx.fill();

  // Lit branched antlers with glowing light orbs!
  ctx.save();
  
  /* gouache: replaced shadowBlur with soft glow sprite */
  ctx.strokeStyle = '#FFE066';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  // Main beam
  ctx.moveTo(20, -13);
  ctx.quadraticCurveTo(16, -24, 9, -31);
  ctx.moveTo(16, -21);
  ctx.lineTo(22, -26);
  ctx.moveTo(13, -26);
  ctx.lineTo(15, -33);
  // Secondary branch
  ctx.moveTo(22, -13);
  ctx.quadraticCurveTo(25, -21, 30, -25);
  ctx.stroke();

  // Warm fairy-light tips on antlers (frost-mint keepsake override when equipped)
  const tips = antlerOrbColor
    ? [
        [9, -31, antlerOrbColor],
        [15, -33, '#C4FFF0'],
        [22, -26, antlerOrbColor],
        [30, -25, '#89FFE0'],
      ]
    : [
        [9, -31, PALETTE.starGold],
        [15, -33, PALETTE.auroraMint],
        [22, -26, '#FFF3B0'],
        [30, -25, PALETTE.starGold],
      ];
  for (let i = 0; i < tips.length; i++) {
    ctx.fillStyle = tips[i][2];
    ctx.beginPath();
    ctx.arc(tips[i][0], tips[i][1], 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.restore();
}

/**
 * Luminous translucent mint/cyan-tinted partner Ghost Sleigh
 * with subtle mini scarf trail and compact floating score badge.
 */
export function drawGhostSleigh(ctx, ghost, timeSec = 0, isLeading = false, viewW = 1280) {
  if (!ghost || ghost.alpha <= 0.02) return;
  const sx = ghost.screenX;
  const sy = ghost.y;
  const ghostLiv = LIVERIES[sanitizeLiveryId(ghost.livery)];
  const tint = ghost.color || PALETTE.auroraMint;
  const scarfTint = (ghostLiv && ghostLiv.id !== 'CLASSIC') ? ghostLiv.scarfStart : tint;
  const trimTint = (ghostLiv && ghostLiv.id !== 'CLASSIC') ? ghostLiv.trimColor : tint;
  const tilt = clamp((ghost.vx || 0) / 1400, -0.18, 0.18);
  const alpha = clamp(ghost.alpha, 0, 1);

  // Cross-viewport edge chevron indicator aligned vertically to partner's live y in [90, 560]
  if (sx < 18 || sx > viewW - 18) {
    const onRight = sx > viewW - 18;
    const ey = clamp(sy, 90, 560);
    const arrowPulse = 0.68 + 0.32 * Math.sin(timeSec * 4.2);
    const arrowNudge = Math.sin(timeSec * 4.2) * 1.6 * (onRight ? 1 : -1);
    const scoreText = String(ghost.score ?? 0);
    ctx.save();
    ctx.font = '800 12px system-ui, -apple-system, sans-serif';
    const textW = ctx.measureText(scoreText).width;
    const crownOffset = isLeading ? 13 : 0;
    const pillW = textW + 28 + crownOffset;
    const pillH = 22;
    const px = onRight ? (viewW - 10 - pillW) : 10;

    ctx.globalAlpha = alpha * 0.92;
    ctx.fillStyle = 'rgba(11, 16, 38, 0.78)';
    ctx.strokeStyle = isLeading ? PALETTE.starGold : tint;
    ctx.lineWidth = 1.6;
    
    /* gouache: replaced shadowBlur with soft glow sprite */
    ctx.beginPath();
    ctx.roundRect(px, ey - pillH * 0.5, pillW, pillH, 999);
    ctx.fill();
    ctx.stroke();
    /* gouache: replaced shadowBlur with soft glow sprite */

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let cx = px + 8;
    if (!onRight) {
      ctx.save();
      ctx.globalAlpha = alpha * arrowPulse;
      ctx.fillStyle = tint;
      ctx.fillText('◀', cx + arrowNudge, ey + 0.5);
      ctx.restore();
      cx += 13;
    }
    if (isLeading) {
      drawCrownIcon(ctx, cx + 5, ey, 9.5, PALETTE.starGold);
      cx += 13;
    }
    ctx.fillStyle = '#EEF4FA';
    ctx.fillText(scoreText, cx, ey + 0.5);
    cx += textW + 4;
    if (onRight) {
      ctx.save();
      ctx.globalAlpha = alpha * arrowPulse;
      ctx.fillStyle = tint;
      ctx.fillText('▶', cx + arrowNudge, ey + 0.5);
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.globalAlpha = alpha * 0.58;

  // Mini fluttering translucent scarf trail
  drawGhostMiniScarf(ctx, sx, sy, ghost.scarfAngle || 0, timeSec, scarfTint, ghost.fever);

  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(tilt);
  ctx.scale(1.02, 1.02);

  // Soft ethereal cyan/mint aura
  
  /* gouache: replaced shadowBlur with soft glow sprite */

  // Curved runner
  ctx.strokeStyle = tint;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-28, 17);
  ctx.lineTo(18, 17);
  ctx.bezierCurveTo(29, 17, 32, 9, 27, 3);
  ctx.stroke();

  // Translucent sleigh hull
  ctx.fillStyle = ghost.fever
    ? 'rgba(255, 224, 102, 0.24)'
    : (ghostLiv && ghostLiv.id === 'VELVET_BERRY' ? 'rgba(138, 36, 70, 0.36)' : 'rgba(92, 230, 192, 0.22)');
  ctx.strokeStyle = trimTint;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-23, 12);
  ctx.lineTo(20, 12);
  ctx.lineTo(27, -3);
  ctx.lineTo(16, -2);
  ctx.lineTo(12, 4);
  ctx.lineTo(-16, 4);
  ctx.lineTo(-26, -6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cat-ear rider ghost silhouette
  ctx.beginPath();
  ctx.ellipse(-5, 0, 8, 9, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(-4, -10, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Ears
  ctx.beginPath();
  ctx.moveTo(-11, -15);
  ctx.lineTo(-14, -27);
  ctx.lineTo(-4, -18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(2, -15);
  ctx.lineTo(6, -27);
  ctx.lineTo(-1, -18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Luminous ghost star prow lantern
  ctx.translate(28, -4);
  ctx.fillStyle = ghost.fever ? PALETTE.starGold : PALETTE.auroraCyan;
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.quadraticCurveTo(1.8, -1.8, 8, 0);
  ctx.quadraticCurveTo(1.8, 1.8, 0, 8);
  ctx.quadraticCurveTo(-1.8, 1.8, -8, 0);
  ctx.quadraticCurveTo(-1.8, -1.8, 0, -8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Suppress redundant floating score pill when near top-center #hud-versus (which already shows both scores)
  if (!ghost.isPB && sy < 190 && Math.abs(sx - viewW * 0.5) < 140) {
    ctx.restore();
    return;
  }

  // Compact floating score badge — flip BELOW sleigh when y < 155 to avoid top-edge HUD
  const badgeY = sy < 155 ? sy + 34 : sy - 46;
  const scoreText = ghost.isPB ? `PB ${ghost.score ?? 0}` : String(ghost.score ?? 0);
  ctx.font = '800 12px system-ui, -apple-system, sans-serif';
  const textW = ctx.measureText(scoreText).width;
  const padX = 8;
  const crownOffset = isLeading ? 13 : 0;
  const pillW = textW + padX * 2 + crownOffset + 10;
  const pillH = 20;

  ctx.globalAlpha = alpha * 0.86;
  ctx.fillStyle = 'rgba(11, 16, 38, 0.72)';
  ctx.strokeStyle = isLeading ? PALETTE.starGold : tint;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(sx - pillW * 0.5, badgeY - pillH * 0.5, pillW, pillH, 999);
  ctx.fill();
  ctx.stroke();

  let cursorX = sx - pillW * 0.5 + padX;
  if (isLeading) {
    drawCrownIcon(ctx, cursorX + 5, badgeY, 10, PALETTE.starGold);
    cursorX += 13;
  }

  // Partner color dot
  ctx.fillStyle = tint;
  ctx.beginPath();
  ctx.arc(cursorX + 3, badgeY, 3, 0, Math.PI * 2);
  ctx.fill();
  cursorX += 10;

  // Score number
  ctx.fillStyle = '#EEF4FA';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(scoreText, cursorX, badgeY + 0.5);

  ctx.restore();
}

export function drawCameraGuideStub(ctx, state, cameraArc) {
  if (state.mode !== 'PLAYING' || !cameraArc || cameraArc.length < 2) return;

  const isHeavy = state.inputState.holding && (state.inputState.forgeReady || state.inputState.holdTime >= CONSTANTS.FORGE_MIN_HOLD);
  const isStar = !isHeavy && state.nextGiftType === 'STAR_ORNAMENT';
  const color = isHeavy ? PALETTE.starGold : (isStar ? PALETTE.auroraCyan : PALETTE.snow);

  ctx.save();
  for (let i = 2; i < cameraArc.length; i += 2) {
    const p = cameraArc[i];
    const progress = i / cameraArc.length;
    const alpha = (1 - progress) * (isHeavy ? 0.68 : 0.48);
    ctx.globalAlpha = clamp(alpha, 0.05, 0.72);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, lerp(isHeavy ? 3.2 : 2.6, 1.5, progress), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawAsterSleigh(ctx, state, alpha, fx) {
  const sx = lerp(state.sleigh.prevScreenX, state.sleigh.screenX, alpha);
  const sy = lerp(state.sleigh.prevY, state.sleigh.y, alpha);
  const tuck = state.sleigh.tuckPulse;
  const recoil = state.sleigh.recoilPulse;

  const livery = LIVERIES[sanitizeLiveryId(state.selectedLivery)];
  if (state.feverActive) {
    drawFeverReindeerGuide(ctx, sx, sy, state.elapsedSec + state.titleTime, livery.antlerOrbs);
  }

  const reducedMotion = Boolean(fx && typeof fx.isReducedMotion === 'function' && fx.isReducedMotion());
  const frostSparkle = getScarfFrostSparkle(state.waveCycle || 0, (state.elapsedSec || 0) + (state.titleTime || 0), reducedMotion);
  drawTaperedScarf(ctx, state.scarf, state.feverActive, livery, frostSparkle);

  // R2-MOT-01 / R2-MOT-02: breathing hover, charge nose-down ~10°, recoil spring pop, damped bellShake
  const tMotion = (state.elapsedSec || 0) + (state.titleTime || 0);
  const motionDt = _prevSleighTime > 0 ? clamp(tMotion - _prevSleighTime, 0, 0.05) : (1 / 60);
  _prevSleighTime = tMotion;
  if (recoil > 0.55 || (state.feverActive && !_prevFeverActive)) {
    impulseBellShake(_sleighBellState, state.feverActive ? 0.9 : 0.65, reducedMotion);
  }
  _prevFeverActive = Boolean(state.feverActive);
  stepBellShake(_sleighBellState, motionDt, reducedMotion);

  const isCharging = Boolean(state.inputState && state.inputState.holding);
  const motion = computeSleighMotion({
    timeSec: tMotion,
    tilt: state.sleigh.tilt,
    tuckPulse: tuck,
    recoilPulse: recoil,
    isCharging,
    holdTime: (state.inputState && state.inputState.holdTime) || 0,
    startleTimer: state.startleTimer || 0,
    reducedMotion,
    bellState: _sleighBellState,
  }, _sleighMotionOut);

  ctx.save();
  ctx.translate(sx + motion.offsetX, sy + motion.offsetY);
  ctx.rotate(motion.pitch);
  ctx.scale(motion.scaleX, motion.scaleY);

  ctx.save();
  const cone = getCachedLampConeGradient(ctx, (state.combo || 0) >= 5);
  if (cone) ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(26, -5);
  ctx.lineTo(118, -32);
  ctx.lineTo(118, 34);
  ctx.lineTo(26, 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const ins = state.inputState;
  const tNow = (state.elapsedSec || 0) + (state.titleTime || 0);
  const chargeProgress = ins.holding ? clamp((ins.holdTime || 0) / CONSTANTS.FORGE_FULL_HOLD, 0, 1) : 0;
  const warnActive = Boolean(ins.holding && ins.forgeWarn);
  const warnProgress = warnActive
    ? clamp(((ins.holdTime || 0) - CONSTANTS.FORGE_WARN_START) / Math.max(0.01, CONSTANTS.FORGE_MAX_HOLD - CONSTANTS.FORGE_WARN_START), 0, 1)
    : 0;
  // R14-T11: Mount ratchet charge arc under sleigh hull outer ring with explicit CONSTANTS thresholds.
  drawChargeRatchetArc(ctx, {
    x: 0,
    y: 5,
    radius: 34,
    progress: chargeProgress,
    sweetStart: CONSTANTS.FORGE_MIN_HOLD / CONSTANTS.FORGE_FULL_HOLD,
    sweetEnd: 1.0,
    sweetSpot: Boolean(ins.holding && ins.forgeReady),
    overcharged: warnActive,
    forgeWarn: warnActive,
    warnProgress,
    tuckPulse: tuck,
    heavyCooldown: ins.heavyCooldown || 0,
    heavyCooldownMax: CONSTANTS.HEAVY_COOLDOWN,
    timeSec: tNow,
  });

  if (fx.getForgeBloom() > 0) {
    ctx.save();
    ctx.globalAlpha = fx.getForgeBloom() * 0.65;
    ctx.strokeStyle = PALETTE.starGold;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 5, 26 + (1 - fx.getForgeBloom()) * 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // R14-T11: Draw single static 128x128 bust cache before hull so bottom nests cleanly at y=4 rim.
  const bustDrawn = getKittyBustCache().draw(
    ctx,
    KITTY_BUST_RECT.x,
    KITTY_BUST_RECT.y,
    KITTY_BUST_RECT.w,
    KITTY_BUST_RECT.h
  );
  if (bustDrawn) {
    // PERF-T02 r1-1 (ex R14-1B-02): Reuse existing getGlowSprites().amber with 'source-over' (avoid soft-light readback & keep R14-T11 green).
    const amberSprite = getGlowSprites()?.amber;
    if (amberSprite) {
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = KITTY_WARM_RIM.alpha;
      ctx.drawImage(
        amberSprite,
        KITTY_WARM_RIM.x - KITTY_WARM_RIM.r,
        KITTY_WARM_RIM.y - KITTY_WARM_RIM.r,
        KITTY_WARM_RIM.r * 2,
        KITTY_WARM_RIM.r * 2
      );
      ctx.restore();
    }
  }

  // R2-MOT-02: Mount sleigh_hull (dual runners, forged struts, rivets & independent prow dome bell).
  // Bell pivot x=23.8 (left lip ~19.9) leaves >= 4.9px clearance from KITTY_BUST_RECT right edge (x=15 <= 16).
  drawSleighHull(ctx, {
    x: 0,
    y: 0,
    scale: 1,
    tilt: 0,
    bellShake: motion.bellShake,
    livery,
    t: tNow,
  });

  if (!bustDrawn) {
    // L1 procedural silhouette fallback when offscreen bust SVG is not yet loaded.
    ctx.fillStyle = '#12192B';
    ctx.strokeStyle = state.feverActive ? PALETTE.starGold : '#C6DBF2';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(-5, 0, 8, 9, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-4, -10, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-11, -15);
    ctx.lineTo(-14, -27);
    ctx.lineTo(-4, -18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(2, -15);
    ctx.lineTo(6, -27);
    ctx.lineTo(-1, -18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.starGold;
    ctx.beginPath();
    ctx.arc(-9, -2, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(28, -4);
  
  /* gouache: replaced shadowBlur with soft glow sprite */
  ctx.fillStyle = PALETTE.starGold;
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.quadraticCurveTo(2.1, -2.1, 9, 0);
  ctx.quadraticCurveTo(2.1, 2.1, 0, 9);
  ctx.quadraticCurveTo(-2.1, 2.1, -9, 0);
  ctx.quadraticCurveTo(-2.1, -2.1, 0, -9);
  ctx.closePath();
  ctx.fill();
  if (livery.prowSparkle) {
    const sp = 0.55 + 0.45 * Math.sin((state.elapsedSec + state.titleTime) * 7.2);
    ctx.strokeStyle = `rgba(255, 250, 210, ${sp.toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-12, -12);
    ctx.lineTo(12, 12);
    ctx.moveTo(12, -12);
    ctx.lineTo(-12, 12);
    ctx.stroke();
  }
  ctx.restore();

  const heldType = ins.forgeReady ? 'HEAVY_GOLD' : (state.selectedToy || state.nextGiftType);
  if (heldType === 'HEAVY_GOLD') {
    drawHeavyGoldBox(ctx, 0, 24, 9.5, { t: tNow });
  } else if (heldType === 'CANDY_BOUNCE') {
    drawCandyCane(ctx, 0, 24, 10, { angle: 0.25, t: tNow });
  } else if (heldType === 'SNOWBALL') {
    drawCrystalSnowball(ctx, 0, 24, 8.5, { rot: tNow * 1.8, t: tNow, showCrumbs: false });
  } else if (heldType === 'PARACHUTE') {
    const gSpec = GIFT_SPECS.PARACHUTE || GIFT_SPECS.STANDARD_RED;
    drawScallopChute(ctx, 0, 24.5, 7.2, { t: tNow });
    ctx.fillStyle = gSpec.color;
    ctx.beginPath();
    ctx.roundRect(-5.2, 24.5, 10.4, 7, 2);
    ctx.fill();
    ctx.fillStyle = gSpec.ribbon;
    ctx.fillRect(-1.1, 24.5, 2.2, 7);
  } else {
    const gSpec = GIFT_SPECS[heldType] || GIFT_SPECS.STANDARD_RED;
    ctx.fillStyle = gSpec.color;
    ctx.beginPath();
    ctx.roundRect(-7, 19, 14, 10, 2);
    ctx.fill();
    ctx.fillStyle = gSpec.ribbon;
    ctx.fillRect(-1.5, 19, 3, 10);
  }

  ctx.restore();
}
