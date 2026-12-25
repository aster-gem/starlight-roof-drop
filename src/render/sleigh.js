/**
 * src/render/sleigh.js — Backlit Aster cat-ear sleigh-rider silhouette,
 * glowing 4-point star prow lantern with soft light cone, tapered fluttering ribbon scarf,
 * brass forge charge ring, and HONEST camera-space dotted guide stub.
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

    // Taper from wider near neck (5.2 px) to lively narrow tail (1.4 px)
    const frac = i / (nodes.length - 1);
    const halfW = lerp(5.2, 1.4, frac) * (feverActive ? 1.15 : 1.0);
    upper.push({ x: p.x + nx * halfW, y: p.y + ny * halfW });
    lower.push({ x: p.x - nx * halfW, y: p.y - ny * halfW });
  }

  ctx.save();
  // Soft backlit halo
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
  // Cute split swallowtail tip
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

/**
 * Crisp, subtle camera-space dotted guide stub directly beneath the sleigh.
 * Matches the ACTUAL visual drop trajectory of real falling gifts on screen!
 */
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

  // Live tapered fluttering Verlet scarf
  drawTaperedScarf(ctx, state.scarf, state.feverActive);

  ctx.save();
  ctx.translate(sx, sy + tuck * 5 - recoil * 4);
  ctx.rotate(state.sleigh.tilt);
  const sc = 1.08; // Slightly bolder for crisp portrait mobile readability
  ctx.scale(sc * (1 + tuck * 0.08 - recoil * 0.04), sc * (1 - tuck * 0.10 + recoil * 0.05));

  // Soft warm prow lantern light cone ahead of sleigh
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

  // Brass forge charge ring + 1.1–1.5 s pulsing warning ring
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

  // Forge bloom ring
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

  // Ornate curved brass sleigh runner + struts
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

  // Sleigh hull silhouette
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

  // Aster cat-ear rider backlit silhouette (unmistakable ears even at 0.5x!)
  ctx.fillStyle = '#12192B';
  ctx.strokeStyle = state.feverActive ? PALETTE.starGold : '#C6DBF2';
  ctx.lineWidth = 1.4;
  // Torso/hood
  ctx.beginPath();
  ctx.ellipse(-5, 0, 8, 9, -0.1, 0, Math.PI * 2);
  ctx.fill();
  // Head
  ctx.beginPath();
  ctx.arc(-4, -10, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Crisp prominent cat ears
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

  // Warm scarf pin glint at neck
  ctx.fillStyle = PALETTE.starGold;
  ctx.beginPath();
  ctx.arc(-9, -2, 2.3, 0, Math.PI * 2);
  ctx.fill();

  // Luminous 4-point Aster star prow lantern (#FFE066)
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

  // Equipped gift badge peeking beneath belly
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
