/**
 * src/render/sky.js — Twilight sky, TRUE transparent crescent moon (offscreen destination-out),
 * smooth multi-curtain Aurora Borealis, periodic shooting stars, mountain ridges, and layered snowy pines.
 */

import { CONSTANTS, PALETTE, clamp, lerp } from '../core.js';
import { drawGlow } from './textures.js';

function lerpHexColor(hexA, hexB, t) {
  const k = clamp(t, 0, 1);
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, k));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, k));
  const bl = Math.round(lerp(a & 255, b & 255, k));
  return `rgb(${r}, ${g}, ${bl})`;
}

let moonCanvas = null;

function getMoonCanvas() {
  if (moonCanvas) return moonCanvas;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const mctx = c.getContext('2d');
  // Lit disc
  mctx.fillStyle = '#FFF4CC';
  mctx.beginPath();
  mctx.arc(48, 48, 26, 0, Math.PI * 2);
  mctx.fill();
  // True transparent cutout so aurora & stars shine right through!
  mctx.globalCompositeOperation = 'destination-out';
  mctx.beginPath();
  mctx.arc(59, 41, 22, 0, Math.PI * 2);
  mctx.fill();
  mctx.globalCompositeOperation = 'source-over';
  moonCanvas = c;
  return moonCanvas;
}

function drawFourPointStar(ctx, x, y, r, alpha, color) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * 0.22, -r * 0.22, r, 0);
  ctx.quadraticCurveTo(r * 0.22, r * 0.22, 0, r);
  ctx.quadraticCurveTo(-r * 0.22, r * 0.22, -r, 0);
  ctx.quadraticCurveTo(-r * 0.22, -r * 0.22, 0, -r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawAuroraCurtain(ctx, viewW, baseY, amp, freq, speed, t, height, cTop, cMid, alpha) {
  const step = 48;
  const pts = [];
  for (let x = -step; x <= viewW + step * 2; x += step) {
    const wave = Math.sin(x * freq + t * speed) * amp + Math.cos(x * freq * 1.9 - t * speed * 0.7) * (amp * 0.45);
    pts.push({ x, y: baseY + wave });
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  const grad = ctx.createLinearGradient(0, baseY - height * 0.75, 0, baseY + height * 0.75);
  grad.addColorStop(0, 'rgba(92, 230, 192, 0)');
  grad.addColorStop(0.28, cTop);
  grad.addColorStop(0.62, cMid);
  grad.addColorStop(1, 'rgba(11, 16, 38, 0)');
  ctx.fillStyle = grad;

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y + height * 0.65);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) * 0.5;
    const my = (pts[i].y + pts[i + 1].y) * 0.5 + height * 0.55;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y + height * 0.55, mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y - height * 0.6);
  for (let i = pts.length - 2; i >= 1; i--) {
    const mx = (pts[i].x + pts[i - 1].x) * 0.5;
    const my = (pts[i].y + pts[i - 1].y) * 0.5 - height * 0.55;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y - height * 0.55, mx, my);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawMountainRidge(ctx, scrollX, viewW, baseY, amp, freq, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-40, CONSTANTS.GROUND_Y + 20);
  for (let x = -40; x <= viewW + 60; x += 48) {
    const wx = x + scrollX;
    const h = Math.abs(Math.sin(wx * freq) * amp) + Math.abs(Math.cos(wx * freq * 2.15) * amp * 0.42);
    ctx.lineTo(x, baseY - h);
  }
  ctx.lineTo(viewW + 60, CONSTANTS.GROUND_Y + 20);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPineLayer(ctx, scrollX, viewW, baseY, spacing, height, color, snowCapColor, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const offset = -((scrollX % spacing) + spacing) % spacing;
  for (let x = offset - spacing; x < viewW + spacing * 2; x += spacing) {
    const idx = Math.floor((x + scrollX) / spacing);
    const hVar = height * (0.76 + 0.34 * Math.abs(Math.sin(idx * 1.7)));
    const wVar = spacing * 0.46;
    const topY = baseY - hVar;

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, topY);
    ctx.lineTo(x - wVar * 0.65, topY + hVar * 0.48);
    ctx.lineTo(x - wVar * 0.38, topY + hVar * 0.44);
    ctx.lineTo(x - wVar, baseY + 28);
    ctx.lineTo(x + wVar, baseY + 28);
    ctx.lineTo(x + wVar * 0.38, topY + hVar * 0.44);
    ctx.lineTo(x + wVar * 0.65, topY + hVar * 0.48);
    ctx.closePath();
    ctx.fill();

    if (snowCapColor) {
      ctx.fillStyle = snowCapColor;
      ctx.beginPath();
      ctx.moveTo(x, topY);
      ctx.lineTo(x - wVar * 0.34, topY + hVar * 0.22);
      ctx.lineTo(x, topY + hVar * 0.16);
      ctx.lineTo(x + wVar * 0.34, topY + hVar * 0.22);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawSkyAndBackdrop(ctx, state, viewport, camX, fx) {
  const { viewW, worldTopY, worldBottomY } = viewport;
  const isDawn = state.waveId === 'DAWN_BREATHER';
  const dawnP = clamp(state.dawnProgress || 0, 0, 1);
  const fever = state.feverActive;
  const weatherId = state.weatherEvent ? state.weatherEvent.id : null;
  const isStarfall = weatherId === 'SILVER_STARFALL';
  const isSquall = weatherId === 'POLAR_SQUALL';
  const isRush = weatherId === 'CHIMNEY_RUSH';
  const t = state.mode === 'TITLE' ? state.titleTime : state.elapsedSec;

  // Deep twilight sky smoothly blending into golden-rose Nordic sunrise at dawnP -> 1
  const grad = ctx.createLinearGradient(0, worldTopY, 0, CONSTANTS.SNOWBANK_Y);
  grad.addColorStop(0, lerpHexColor(isStarfall ? '#0A1326' : (isSquall ? '#0C172B' : '#0D182E'), '#2A2542', dawnP));
  grad.addColorStop(0.42, lerpHexColor(fever ? '#16304A' : (isSquall ? '#152A44' : '#1A2D4A'), '#5E4259', dawnP));
  grad.addColorStop(0.78, lerpHexColor(fever ? '#283F52' : (isRush ? '#38324A' : '#35374E'), '#C67B65', dawnP));
  grad.addColorStop(1, lerpHexColor(isDawn ? '#524052' : '#4A3F52', '#F0C78E', dawnP));
  ctx.fillStyle = grad;
  ctx.fillRect(-40, worldTopY - 20, viewW + 80, (worldBottomY - worldTopY) + 40);

  // Golden-rose sunrise solar bloom rising behind the distant ridges
  if (dawnP > 0.01) {
    ctx.save();
    ctx.globalAlpha = clamp(dawnP * 0.92, 0, 0.95);
    const sunX = viewW * 0.56;
    const sunY = lerp(CONSTANTS.SNOWBANK_Y + 40, CONSTANTS.GROUND_Y - 120, dawnP);
    const sg = ctx.createRadialGradient(sunX, sunY, 18, sunX, sunY, viewW * 0.52);
    sg.addColorStop(0, 'rgba(255, 245, 200, 0.88)');
    sg.addColorStop(0.28, 'rgba(255, 198, 128, 0.52)');
    sg.addColorStop(0.62, 'rgba(229, 126, 138, 0.22)');
    sg.addColorStop(1, 'rgba(229, 126, 138, 0)');
    ctx.fillStyle = sg;
    ctx.fillRect(-40, worldTopY - 20, viewW + 80, (worldBottomY - worldTopY) + 40);
    ctx.restore();
  }

  // Soft Fever radial sky glow
  const auroraBoost = fx.getAuroraFlash();
  if (fever || auroraBoost > 0.05) {
    ctx.save();
    ctx.globalAlpha = clamp((fever ? 0.30 : 0) + auroraBoost * 0.26, 0, 0.58);
    const fg = ctx.createRadialGradient(viewW * 0.5, 90, 40, viewW * 0.5, 180, viewW * 0.65);
    fg.addColorStop(0, '#FFE066');
    fg.addColorStop(0.45, '#5CE6C0');
    fg.addColorStop(1, 'rgba(92,230,192,0)');
    ctx.fillStyle = fg;
    ctx.fillRect(-40, worldTopY - 20, viewW + 80, CONSTANTS.SNOWBANK_Y - worldTopY + 40);
    ctx.restore();
  }

  // Twinkling 4-point & dot stars
  const starSpanY = Math.max(240, 320 - worldTopY * 0.55);
  for (let i = 0; i < 48; i++) {
    const sx = (i * 197.3 + (i % 7) * 23) % viewW;
    const sy = worldTopY + 24 + ((i * 89.1) % starSpanY);
    const nightFactor = 1 - dawnP * 0.55;
    const tw = (0.28 + 0.68 * (0.5 + 0.5 * Math.sin(t * (1.1 + (i % 5) * 0.35) + i * 2.3))) * nightFactor * (isStarfall ? 1.18 : 1.0);
    if (i % 6 === 0) {
      drawFourPointStar(ctx, sx, sy, i % 12 === 0 ? 5.2 : 3.6, tw, i % 12 === 0 ? PALETTE.starGold : PALETTE.snow);
    } else {
      ctx.save();
      ctx.globalAlpha = tw * 0.85;
      ctx.fillStyle = i % 9 === 0 ? '#FFE8A3' : PALETTE.snow;
      ctx.beginPath();
      ctx.arc(sx, sy, i % 5 === 0 ? 1.8 : 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Multi-curtain smooth Aurora Borealis (drawn BEFORE transparent crescent moon so aurora peeks through unlit half!)
  const aY = Math.min(118, worldTopY + (viewport.mode === 'portrait' ? 230 : 112));
  drawAuroraCurtain(
    ctx, viewW, aY, isSquall ? 42 : 30, 0.0040, isSquall ? 0.72 : 0.36, t, (fever || isSquall) ? 168 : 124,
    fever ? 'rgba(107,207,196,0.42)' : (isSquall ? 'rgba(107,207,196,0.36)' : (isStarfall ? 'rgba(206,218,238,0.26)' : 'rgba(107,207,196,0.22)')),
    fever ? 'rgba(255,230,167,0.24)' : (isSquall ? 'rgba(123,140,224,0.26)' : (isStarfall ? 'rgba(255,230,167,0.16)' : 'rgba(123,140,224,0.15)')),
    clamp(((fever || isSquall) ? 0.78 : 0.58) + auroraBoost * 0.20, 0, 0.92)
  );
  drawAuroraCurtain(
    ctx, viewW, aY + 36, 22, 0.0058, -0.26, t + 2.4, fever ? 132 : 90,
    fever ? 'rgba(255,230,167,0.32)' : 'rgba(123,140,224,0.20)',
    fever ? 'rgba(107,207,196,0.22)' : 'rgba(107,207,196,0.11)',
    clamp((fever ? 0.68 : 0.48) + auroraBoost * 0.16, 0, 0.84)
  );

  // Graceful periodic wish-bearing shooting stars streaking across the aurora sky
  if (fx && typeof fx.drawShootingStars === 'function') {
    fx.drawShootingStars(ctx);
  }

  // Soft winter mist layers separating sky, ridges, and foreground village
  ctx.save();
  const mistBands = [
    { y: CONSTANTS.GROUND_Y - 210, h: 120, color: 'rgba(123, 140, 224, 0.055)' },
    { y: CONSTANTS.GROUND_Y - 125, h: 110, color: 'rgba(243, 237, 226, 0.065)' },
    { y: CONSTANTS.GROUND_Y - 58, h: 85, color: 'rgba(74, 63, 82, 0.12)' },
  ];
  for (let i = 0; i < mistBands.length; i++) {
    const mb = mistBands[i];
    const mg = ctx.createLinearGradient(0, mb.y, 0, mb.y + mb.h);
    mg.addColorStop(0, 'rgba(243, 237, 226, 0)');
    mg.addColorStop(0.55, mb.color);
    mg.addColorStop(1, 'rgba(243, 237, 226, 0)');
    ctx.fillStyle = mg;
    ctx.fillRect(-40, mb.y, viewW + 80, mb.h);
  }
  ctx.restore();

  // TRUE transparent crescent moon with warm ice halo
  const moonX = viewW * 0.80;
  const moonY = worldTopY + Math.max(88, Math.min(130, -worldTopY * 0.25 + 95));
  ctx.save();
  const halo = ctx.createRadialGradient(moonX, moonY, 12, moonX, moonY, 82);
  halo.addColorStop(0, 'rgba(255, 240, 195, 0.34)');
  halo.addColorStop(0.5, 'rgba(127, 200, 248, 0.14)');
  halo.addColorStop(1, 'rgba(127, 200, 248, 0)');
  drawGlow(ctx, 'amber', moonX, moonY, 86, 0.42);
  drawGlow(ctx, 'ice', moonX, moonY, 112, 0.18);

  const mc = getMoonCanvas();
  if (mc) {
    ctx.drawImage(mc, moonX - 48, moonY - 48);
  }
  ctx.restore();

  // Distant twilight mountain ridges
  drawMountainRidge(ctx, camX * 0.05, viewW, 610, 72, 0.0045, '#13223F', 0.85);
  drawMountainRidge(ctx, camX * 0.10, viewW, 624, 48, 0.0072, '#162C46', 0.92);

  // Multi-layer snowy pines (peek cleanly between spaced cottages!)
  drawPineLayer(ctx, camX * 0.16, viewW, 622, 66, 76, '#102B35', 'rgba(220,236,248,0.22)', 0.92);
  drawPineLayer(ctx, camX * 0.30, viewW, 638, 52, 62, '#15383E', 'rgba(232,244,252,0.32)', 0.98);
}

/**
 * M28 pure helper: compute horizon warmth (0..1) rising smoothly with combo & waveCycle
 * from Prussian deep blue into twilight indigo -> Dawn Rose-Gold (#E89B96) / Warm Apricot (#FFD1A9).
 */
export function computeDawnWarmth(state) {
  if (!state) return 0;
  if (Number.isFinite(state.dawnWarmthOverride)) {
    return Math.max(0, Math.min(1, state.dawnWarmthOverride));
  }
  const comboBoost = Math.min(0.65, (state.combo || 0) * 0.08);
  const cycleBoost = Math.min(0.35, (state.waveCycle || 0) * 0.14);
  const dawnBoost = state.dawnProgress ? state.dawnProgress * 0.55 : 0;
  return Math.max(0, Math.min(1, comboBoost + cycleBoost + dawnBoost));
}
