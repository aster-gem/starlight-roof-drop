/**
 * src/render/village.js — Cozy Nordic houses (4 silhouettes), brick-course chimneys
 * drawn STRICTLY BEHIND pitched snow-capped roofs, fairy lights, icicles,
 * and diegetic catch-window lock bracket glow.
 */

import { CONSTANTS, PALETTE, CHIMNEY_SPECS, clamp } from '../core.js';

function drawSingleChimney(ctx, c, camX, state, prediction) {
  const cx = c.cx - camX;
  if (cx + c.outerW < -100 || cx - c.outerW > state.viewW + 100) return;

  const isChargingHeavy = state.inputState.holding && (state.inputState.forgeReady || state.inputState.holdTime >= CONSTANTS.FORGE_MIN_HOLD);
  const isTargeted = prediction && prediction.hitChimneyId === c.id && !c.resolved;
  const isPerfectAim = prediction && prediction.isPerfectZone;

  const spec = CHIMNEY_SPECS[c.type];
  const bounceY = c.bounceTimer > 0 ? Math.sin(c.bounceTimer * 35) * 4 : 0;
  const topY = c.topY + bounceY;
  const shaftW = c.openW + 10;
  const shaftH = Math.max(24, c.baseY - topY);

  // Brick shaft (drawn behind roof!)
  ctx.fillStyle = c.resolved ? '#2E3A4F' : spec.color;
  ctx.fillRect(cx - shaftW * 0.5, topY + 10, shaftW, shaftH);

  // Side shading + subtle brick courses
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(cx + shaftW * 0.22, topY + 10, shaftW * 0.28, shaftH);
  ctx.strokeStyle = 'rgba(238,244,250,0.09)';
  ctx.lineWidth = 1;
  for (let by = topY + 20; by < topY + shaftH - 4; by += 11) {
    ctx.beginPath();
    ctx.moveTo(cx - shaftW * 0.5 + 3, by);
    ctx.lineTo(cx + shaftW * 0.5 - 3, by);
    ctx.stroke();
  }

  // Distinct rim silhouettes per chimney type (zero text needed!)
  if (c.type === 'GOLDEN_WISH') {
    ctx.fillStyle = '#D9A726';
    ctx.fillRect(cx - c.outerW * 0.5, topY, c.outerW, 13);
    ctx.fillStyle = PALETTE.starGold;
    ctx.fillRect(cx - c.outerW * 0.5 - 4, topY + 3, c.outerW + 8, 5);
    // Warm golden halo + shrinking urgency ring
    if (!c.resolved) {
      const pulse = 0.5 + 0.5 * Math.sin(c.urgencyPhase);
      ctx.save();
      ctx.strokeStyle = PALETTE.starGold;
      ctx.globalAlpha = 0.35 + pulse * 0.5;
      ctx.lineWidth = 2.5;
      const rr = c.openW * (0.48 + (1 - pulse) * 0.30);
      ctx.beginPath();
      ctx.ellipse(cx, topY + 1, rr, 9 + (1 - pulse) * 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  } else if (c.type === 'WIDE') {
    ctx.fillStyle = '#2B4E5C';
    ctx.fillRect(cx - c.outerW * 0.5, topY, c.outerW, 13);
    ctx.fillStyle = PALETTE.snow;
    ctx.beginPath();
    ctx.roundRect(cx - c.outerW * 0.5 - 2, topY - 2, c.outerW + 4, 6, 3);
    ctx.fill();
  } else if (c.type === 'CLOSED_LID' && !c.lidBroken) {
    ctx.fillStyle = PALETTE.closedLidIron;
    ctx.fillRect(cx - c.outerW * 0.5, topY + 4, c.outerW, 11);
    ctx.fillStyle = '#5A677C';
    ctx.beginPath();
    ctx.moveTo(cx - c.outerW * 0.5 - 3, topY + 5);
    ctx.lineTo(cx - c.outerW * 0.32, topY - 9);
    ctx.lineTo(cx + c.outerW * 0.32, topY - 9);
    ctx.lineTo(cx + c.outerW * 0.5 + 3, topY + 5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = isChargingHeavy ? PALETTE.starGold : PALETTE.closedLidRim;
    ctx.lineWidth = isChargingHeavy ? 3.5 : 2.2;
    ctx.strokeRect(cx - c.outerW * 0.5, topY - 4, c.outerW, 10);
    if (isChargingHeavy) {
      ctx.strokeStyle = '#FFF3B0';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx - 10, topY - 8);
      ctx.lineTo(cx - 2, topY + 1);
      ctx.lineTo(cx + 9, topY - 5);
      ctx.stroke();
    }
  } else {
    // STANDARD (or shattered CLOSED_LID)
    ctx.fillStyle = '#5B6D8C';
    ctx.fillRect(cx - c.outerW * 0.5, topY, c.outerW, 12);
    ctx.fillStyle = PALETTE.snow;
    ctx.beginPath();
    ctx.roundRect(cx - c.outerW * 0.5 - 1, topY - 2, c.outerW + 2, 5, 2.5);
    ctx.fill();
  }

  // Dark flue interior
  if (!(c.type === 'CLOSED_LID' && !c.lidBroken)) {
    ctx.fillStyle = '#0B1020';
    ctx.fillRect(cx - c.openW * 0.44, topY + 2, c.openW * 0.88, 6);
  }

  // Score flash glow
  if (c.glowTimer > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(c.glowTimer / 0.65, 0, 1) * 0.65;
    ctx.fillStyle = c.type === 'GOLDEN_WISH' ? PALETTE.starGold : PALETTE.auroraMint;
    ctx.fillRect(cx - c.outerW * 0.5 - 4, topY - 6, c.outerW + 8, 18);
    ctx.restore();
  }

  // Diegetic catch-window lock bracket + pulsing rim highlight (drawn cleanly on top of chimney rim)
  if (isTargeted) {
    const glowColor = c.type === 'CLOSED_LID' && !c.lidBroken
      ? (isChargingHeavy ? PALETTE.starGold : PALETTE.closedLidRim)
      : (isPerfectAim ? PALETTE.starGold : PALETTE.auroraMint);
    const halfW = c.openW * 0.5 + c.rimForgiveness + 4;
    ctx.save();
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 18;
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = isPerfectAim ? 4.2 : 3.2;
    ctx.beginPath();
    ctx.roundRect(cx - halfW, topY - 5, halfW * 2, 16, 6);
    ctx.stroke();

    // Subtle crisp corner lock chevrons above rim
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx - halfW - 6, topY + 4);
    ctx.lineTo(cx - halfW - 6, topY - 11);
    ctx.lineTo(cx - halfW + 5, topY - 11);
    ctx.moveTo(cx + halfW + 6, topY + 4);
    ctx.lineTo(cx + halfW + 6, topY - 11);
    ctx.lineTo(cx + halfW - 5, topY - 11);
    ctx.stroke();
    ctx.restore();
  }
}


function drawChimneyLockOverlay(ctx, c, camX, state, prediction) {
  const cx = c.cx - camX;
  const bounceY = c.bounceTimer > 0 ? Math.sin(c.bounceTimer * 35) * 4 : 0;
  const topY = c.topY + bounceY;
  const isChargingHeavy = state.inputState.holding && (state.inputState.forgeReady || state.inputState.holdTime >= CONSTANTS.FORGE_MIN_HOLD);
  const isPerfectAim = prediction && prediction.isPerfectZone;
  const glowColor = c.type === 'CLOSED_LID' && !c.lidBroken
    ? (isChargingHeavy ? PALETTE.starGold : PALETTE.closedLidRim)
    : (isPerfectAim ? PALETTE.starGold : PALETTE.auroraMint);
  const halfW = c.openW * 0.5 + c.rimForgiveness + 4;
  ctx.save();
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 18;
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = isPerfectAim ? 4.2 : 3.2;
  ctx.beginPath();
  ctx.roundRect(cx - halfW, topY - 5, halfW * 2, 16, 6);
  ctx.stroke();

  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx - halfW - 6, topY + 4);
  ctx.lineTo(cx - halfW - 6, topY - 11);
  ctx.lineTo(cx - halfW + 5, topY - 11);
  ctx.moveTo(cx + halfW + 6, topY + 4);
  ctx.lineTo(cx + halfW + 6, topY - 11);
  ctx.lineTo(cx + halfW - 5, topY - 11);
  ctx.stroke();
  ctx.restore();
}

function drawWindow(ctx, x, y, w, h, lit, fever, arch) {
  ctx.save();
  const glowing = lit || fever;
  if (glowing) {
    ctx.shadowColor = fever ? PALETTE.starGold : PALETTE.amberWindow;
    ctx.shadowBlur = fever ? 14 : 9;
  }
  ctx.fillStyle = glowing ? (fever ? '#FFE57F' : '#FFB85C') : '#34415A';
  ctx.beginPath();
  if (arch) {
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + w * 0.45);
    ctx.arc(x + w * 0.5, y + w * 0.45, w * 0.5, Math.PI, 0);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  } else {
    ctx.roundRect(x, y, w, h, 2);
  }
  ctx.fill();
  ctx.restore();

  // Mullion crossbars
  ctx.strokeStyle = 'rgba(28, 36, 56, 0.72)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.5, y + 1);
  ctx.lineTo(x + w * 0.5, y + h);
  ctx.moveTo(x + 1, y + h * 0.54);
  ctx.lineTo(x + w - 1, y + h * 0.54);
  ctx.stroke();

  // Cozy snow sill
  ctx.fillStyle = PALETTE.snow;
  ctx.fillRect(x - 2, y + h - 1, w + 4, 3);
}

function drawSingleHouse(ctx, h, camX, state) {
  const hx = h.x - camX;
  if (hx + h.w < -80 || hx > state.viewW + 80) return;

  const tones = ['#232C44', '#2A344D', '#21293E'];
  const fever = state.feverActive;

  // Main timber siding
  ctx.fillStyle = tones[h.tone % tones.length];
  ctx.fillRect(hx, h.eaveY, h.w, h.baseY - h.eaveY + 12);

  // Subtle vertical Nordic board texture
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  for (let bx = hx + 14; bx < hx + h.w - 6; bx += 16) {
    ctx.beginPath();
    ctx.moveTo(bx, h.eaveY + 4);
    ctx.lineTo(bx, h.baseY);
    ctx.stroke();
  }

  // Pitched roof body (covers chimney base cleanly!)
  const peakX = hx + h.w * 0.5;
  ctx.fillStyle = '#182034';
  ctx.beginPath();
  ctx.moveTo(hx - 12, h.eaveY + 4);
  ctx.lineTo(peakX, h.peakY - 2);
  ctx.lineTo(hx + h.w + 12, h.eaveY + 4);
  ctx.closePath();
  ctx.fill();

  // Style accents (dormer / bellhouse trim)
  if (h.style === 'dormer') {
    const dw = 40;
    const dx = peakX - dw * 0.5;
    const dy = (h.peakY + h.eaveY) * 0.5 - 6;
    ctx.fillStyle = '#2B3552';
    ctx.fillRect(dx, dy, dw, 28);
    ctx.strokeStyle = PALETTE.snow;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(dx - 6, dy + 2);
    ctx.lineTo(peakX, dy - 12);
    ctx.lineTo(dx + dw + 6, dy + 2);
    ctx.stroke();
    drawWindow(ctx, peakX - 8, dy + 6, 16, 16, h.atticLit, fever, false);
  } else {
    // Cozy attic window inside gable
    drawWindow(ctx, peakX - 8, h.peakY + (h.eaveY - h.peakY) * 0.42, 16, 16, h.atticLit, fever, true);
  }

  // Thick plush snow cap along roof ridge
  ctx.strokeStyle = PALETTE.snow;
  ctx.lineWidth = 7.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(hx - 12, h.eaveY + 2);
  ctx.lineTo(peakX, h.peakY - 2);
  ctx.lineTo(hx + h.w + 12, h.eaveY + 2);
  ctx.stroke();

  // Soft snow-shadow bevel beneath roof snow cap
  ctx.strokeStyle = 'rgba(140, 172, 204, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(hx - 10, h.eaveY + 7);
  ctx.lineTo(peakX, h.peakY + 4);
  ctx.lineTo(hx + h.w + 10, h.eaveY + 7);
  ctx.stroke();

  // Eave icicles
  ctx.strokeStyle = 'rgba(210, 236, 255, 0.72)';
  ctx.lineWidth = 2;
  for (let i = 0; i < h.icicles.length; i++) {
    const ic = h.icicles[i];
    const ix = ic.x - camX;
    ctx.beginPath();
    ctx.moveTo(ix, h.eaveY + 4);
    ctx.lineTo(ix, h.eaveY + 4 + ic.len);
    ctx.stroke();
  }

  // Warm fairy-light bulbs draped across eaves
  if (h.hasFairyLights || fever) {
    const bulbCount = Math.max(5, Math.floor(h.w / 32));
    ctx.save();
    ctx.strokeStyle = 'rgba(238,244,250,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(hx - 4, h.eaveY + 6);
    ctx.quadraticCurveTo(peakX, h.eaveY + 14, hx + h.w + 4, h.eaveY + 6);
    ctx.stroke();

    for (let i = 0; i < bulbCount; i++) {
      const f = (i + 0.5) / bulbCount;
      const bx = hx - 4 + (h.w + 8) * f;
      const sag = Math.sin(f * Math.PI) * 5;
      const by = h.eaveY + 6 + sag;
      ctx.fillStyle = fever
        ? (i % 2 === 0 ? PALETTE.auroraMint : PALETTE.starGold)
        : (i % 3 === 0 ? '#FF8E8E' : '#FFE082');
      ctx.beginPath();
      ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Warm frosted mullion windows
  for (let j = 0; j < h.windows.length; j++) {
    const w = h.windows[j];
    drawWindow(ctx, w.x - camX, w.y, w.w, w.h, w.lit, fever, w.arch);
  }
}

export function drawVillage(ctx, state, camX, prediction) {
  // 1. Chimneys STRICTLY BEHIND pitched roofs!
  for (let i = 0; i < state.chimneys.length; i++) {
    drawSingleChimney(ctx, state.chimneys[i], camX, state, prediction);
  }

  // 2. Cozy Nordic houses drawn in front of chimney shafts (clean roofline anchor)
  for (let i = 0; i < state.houses.length; i++) {
    drawSingleHouse(ctx, state.houses[i], camX, state);
  }

  // 3. Draw ONLY the glowing rim + lock bracket overlay on top of roofline (NEVER re-draw the shaft!)
  if (prediction && prediction.hitChimneyId !== null) {
    const target = state.chimneys.find((c) => c.id === prediction.hitChimneyId && !c.resolved);
    if (target) {
      drawChimneyLockOverlay(ctx, target, camX, state, prediction);
    }
  }
}

export function drawSnowbank(ctx, viewport) {
  const { viewW, worldBottomY } = viewport;
  // Soft rolling snowbank edge
  ctx.fillStyle = '#C9DAEB';
  ctx.fillRect(-40, CONSTANTS.GROUND_Y - 6, viewW + 80, 26);

  const sg = ctx.createLinearGradient(0, CONSTANTS.GROUND_Y, 0, CONSTANTS.SNOWBANK_Y + 40);
  sg.addColorStop(0, PALETTE.snow);
  sg.addColorStop(1, '#D3E1F0');
  ctx.fillStyle = sg;
  ctx.fillRect(-40, CONSTANTS.GROUND_Y, viewW + 80, Math.max(80, worldBottomY - CONSTANTS.GROUND_Y + 40));

  // Crisp anchor line at y = 720
  ctx.strokeStyle = 'rgba(155, 178, 206, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-40, CONSTANTS.SNOWBANK_Y);
  ctx.lineTo(viewW + 40, CONSTANTS.SNOWBANK_Y);
  ctx.stroke();
}
