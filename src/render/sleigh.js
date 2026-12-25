/**
 * src/render/sleigh.js — Backlit Aster cat-ear sleigh-rider silhouette,
 * glowing 4-point star prow lantern with soft light cone, tapered fluttering ribbon scarf,
 * brass forge charge ring, HONEST camera-space dotted guide stub,
 * and translucent mint/cyan partner Ghost Sleigh with compact score badge.
 */

import { CONSTANTS, PALETTE, GIFT_SPECS, clamp, lerp } from '../core.js';

function drawTaperedScarf(ctx, scarf, feverActive) {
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
  ctx.shadowColor = feverActive ? PALETTE.starGold : PALETTE.scarfCrimson;
  ctx.shadowBlur = feverActive ? 16 : 9;
  const g = ctx.createLinearGradient(nodes[0].x, nodes[0].y, nodes[nodes.length - 1].x, nodes[nodes.length - 1].y);
  if (feverActive) {
    g.addColorStop(0, '#FFE066');
    g.addColorStop(1, '#5CE6C0');
  } else {
    g.addColorStop(0, '#E84A5F');
    g.addColorStop(0.7, '#F26B7A');
    g.addColorStop(1, '#FFE066');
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
 * Luminous translucent mint/cyan-tinted partner Ghost Sleigh
 * with subtle mini scarf trail and compact floating score badge.
 */
export function drawGhostSleigh(ctx, ghost, timeSec = 0, isLeading = false, viewW = 1280) {
  if (!ghost || ghost.alpha <= 0.02) return;
  const sx = ghost.screenX;
  const sy = ghost.y;
  const tint = ghost.color || PALETTE.auroraMint;
  const tilt = clamp((ghost.vx || 0) / 1400, -0.18, 0.18);
  const alpha = clamp(ghost.alpha, 0, 1);

  // Cross-viewport edge chevron indicator when partner ghost is off-screen
  if (sx < 18 || sx > viewW - 18) {
    const onRight = sx > viewW - 18;
    const ey = clamp(sy, 152, 500);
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
    ctx.shadowColor = isLeading ? PALETTE.starGold : tint;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.roundRect(px, ey - pillH * 0.5, pillW, pillH, 999);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.fillStyle = tint;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let cx = px + 8;
    if (!onRight) {
      ctx.fillText('◀', cx, ey + 0.5);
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
      ctx.fillStyle = tint;
      ctx.fillText('▶', cx, ey + 0.5);
    }
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.globalAlpha = alpha * 0.58;

  // Mini fluttering translucent scarf trail
  drawGhostMiniScarf(ctx, sx, sy, ghost.scarfAngle || 0, timeSec, tint, ghost.fever);

  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(tilt);
  ctx.scale(1.02, 1.02);

  // Soft ethereal cyan/mint aura
  ctx.shadowColor = ghost.fever ? PALETTE.starGold : tint;
  ctx.shadowBlur = ghost.fever ? 22 : 16;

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
  ctx.fillStyle = ghost.fever ? 'rgba(255, 224, 102, 0.24)' : 'rgba(92, 230, 192, 0.22)';
  ctx.strokeStyle = tint;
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

  // Compact floating score badge — flip BELOW sleigh when y < 155 to avoid top-center #hud-versus
  const badgeY = sy < 155 ? sy + 34 : sy - 46;
  const scoreText = String(ghost.score ?? 0);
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

  drawTaperedScarf(ctx, state.scarf, state.feverActive);

  ctx.save();
  ctx.translate(sx, sy + tuck * 5 - recoil * 4);
  ctx.rotate(state.sleigh.tilt);
  const sc = 1.08;
  ctx.scale(sc * (1 + tuck * 0.08 - recoil * 0.04), sc * (1 - tuck * 0.10 + recoil * 0.05));

  ctx.save();
  const cone = ctx.createRadialGradient(28, -3, 2, 72, 2, 86);
  cone.addColorStop(0, 'rgba(255, 224, 102, 0.34)');
  cone.addColorStop(0.55, 'rgba(255, 214, 120, 0.09)');
  cone.addColorStop(1, 'rgba(255, 214, 120, 0)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(26, -5);
  ctx.lineTo(118, -32);
  ctx.lineTo(118, 34);
  ctx.lineTo(26, 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const ins = state.inputState;
  if (ins.holding) {
    const pct = clamp(ins.holdTime / CONSTANTS.FORGE_MIN_HOLD, 0, 1);
    const warn = ins.forgeWarn;
    const warnPct = warn
      ? clamp((ins.holdTime - CONSTANTS.FORGE_WARN_START) / (CONSTANTS.FORGE_MAX_HOLD - CONSTANTS.FORGE_WARN_START), 0, 1)
      : 0;
    const ringR = lerp(35, 25, pct) + (warn ? Math.sin(ins.holdTime * 36) * 2.5 : 0);

    ctx.save();
    ctx.strokeStyle = warn ? PALETTE.closedLidRim : PALETTE.starGold;
    ctx.globalAlpha = warn ? 0.94 : (0.5 + pct * 0.45);
    ctx.lineWidth = warn ? 4 : 3;
    ctx.beginPath();
    ctx.arc(0, 5, ringR, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * (warn ? (1 - warnPct) : pct));
    ctx.stroke();
    ctx.restore();
  }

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

  ctx.strokeStyle = PALETTE.starGold;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-28, 17);
  ctx.lineTo(18, 17);
  ctx.bezierCurveTo(29, 17, 32, 9, 27, 3);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-14, 17);
  ctx.lineTo(-14, 11);
  ctx.moveTo(11, 17);
  ctx.lineTo(11, 11);
  ctx.stroke();

  ctx.fillStyle = PALETTE.sleighDark;
  ctx.strokeStyle = state.feverActive ? PALETTE.starGold : '#9DBBE0';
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

  ctx.save();
  ctx.translate(28, -4);
  ctx.shadowColor = PALETTE.starGold;
  ctx.shadowBlur = 16;
  ctx.fillStyle = PALETTE.starGold;
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.quadraticCurveTo(2.1, -2.1, 9, 0);
  ctx.quadraticCurveTo(2.1, 2.1, 0, 9);
  ctx.quadraticCurveTo(-2.1, 2.1, -9, 0);
  ctx.quadraticCurveTo(-2.1, -2.1, 0, -9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const heldType = ins.forgeReady ? 'HEAVY_GOLD' : state.nextGiftType;
  const gSpec = GIFT_SPECS[heldType] || GIFT_SPECS.STANDARD_RED;
  ctx.fillStyle = gSpec.color;
  ctx.beginPath();
  ctx.roundRect(-7, 19, 14, 10, 2);
  ctx.fill();
  ctx.fillStyle = gSpec.ribbon;
  ctx.fillRect(-1.5, 19, 3, 10);

  ctx.restore();
}
