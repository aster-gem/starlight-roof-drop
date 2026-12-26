/**
 * src/render/sky.js — Twilight sky, TRUE transparent crescent moon (offscreen destination-out),
 * smooth multi-curtain Aurora Borealis, periodic shooting stars, mountain ridges, and layered snowy pines.
 */

import { CONSTANTS, PALETTE, clamp, lerp } from '../core.js';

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

/**
 * Pure M22 helper: compute AURORA_NOVA northern lights sweeping curtain wave
 * progress and luminous alpha envelope (damped smoothly under reduced motion).
 */
export function computeAuroraWaveProgress(timerSec = 0, durationSec = 2.6, reduced = false) {
  if (!Number.isFinite(timerSec) || !Number.isFinite(durationSec) || timerSec <= 0 || durationSec <= 0) {
    return { active: false, progress: 0, alpha: 0 };
  }
  const progress = clamp(1 - timerSec / durationSec, 0, 1);
  const env = Math.sin(progress * Math.PI);
  const alpha = Number((env * (reduced ? 0.42 : 0.90)).toFixed(3));
  return { active: true, progress: Number(progress.toFixed(3)), alpha };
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
  grad.addColorStop(0, lerpHexColor(isStarfall ? '#050819' : (isSquall ? '#071124' : '#070C1E'), '#2A234E', dawnP));
  grad.addColorStop(0.35, lerpHexColor(fever ? '#0E2440' : (isSquall ? '#0F2746' : (isStarfall ? '#10183A' : '#0E1734')), '#6E3E66', dawnP));
  grad.addColorStop(0.72, lerpHexColor(fever ? '#1B445E' : (isRush ? '#2B2B52' : (isSquall ? '#183C5C' : '#1C2E56')), '#DF8368', dawnP));
  grad.addColorStop(1, lerpHexColor(isDawn ? '#463352' : (isRush ? '#4B3952' : '#263961'), '#FFD28A', dawnP));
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
    ctx, viewW, aY, isSquall ? 46 : 34, 0.0042, isSquall ? 0.85 : 0.42, t, (fever || isSquall) ? 185 : 130,
    fever ? 'rgba(92,230,192,0.58)' : (isSquall ? 'rgba(92,230,192,0.52)' : (isStarfall ? 'rgba(220,232,255,0.36)' : 'rgba(92,230,192,0.28)')),
    fever ? 'rgba(255,224,102,0.34)' : (isSquall ? 'rgba(127,200,248,0.36)' : (isStarfall ? 'rgba(255,236,179,0.22)' : 'rgba(127,200,248,0.16)')),
    clamp(((fever || isSquall) ? 0.92 : 0.65) + auroraBoost * 0.25, 0, 1)
  );
  drawAuroraCurtain(
    ctx, viewW, aY + 34, 24, 0.0061, -0.31, t + 2.4, fever ? 145 : 95,
    fever ? 'rgba(255,224,102,0.48)' : 'rgba(127,200,248,0.24)',
    fever ? 'rgba(92,230,192,0.28)' : 'rgba(92,230,192,0.14)',
    clamp((fever ? 0.85 : 0.55) + auroraBoost * 0.2, 0, 1)
  );

  // M22: Sweeping luminous mint-gold AURORA_NOVA northern lights curtain ripple
  const reducedSky = Boolean(fx && typeof fx.isReducedMotion === 'function' && fx.isReducedMotion());
  const aw = computeAuroraWaveProgress(state.auroraWaveTimer || 0, 2.6, reducedSky);
  if (aw.active && aw.alpha > 0.01) {
    const waveX = aw.progress * (viewW + 380) - 190;
    const bandW = reducedSky ? 180 : 280;
    ctx.save();
    ctx.globalAlpha = aw.alpha;

    // Soft radially feathered mint-gold luminous aurora wash (zero hard edges!)
    const wg = ctx.createRadialGradient(waveX, aY + 24, 18, waveX, aY + 44, bandW * 1.18);
    wg.addColorStop(0, 'rgba(255, 238, 156, 0.62)');
    wg.addColorStop(0.36, 'rgba(92, 230, 192, 0.42)');
    wg.addColorStop(0.72, 'rgba(127, 200, 248, 0.16)');
    wg.addColorStop(1, 'rgba(127, 200, 248, 0)');
    ctx.fillStyle = wg;
    ctx.fillRect(waveX - bandW * 1.3, worldTopY - 20, bandW * 2.6, Math.max(420, (aY + 260) - worldTopY));

    // Soft glowing ribbon crest arching across the full twilight sky
    const rg = ctx.createLinearGradient(0, aY + 20, viewW, aY + 20);
    rg.addColorStop(0, 'rgba(92, 230, 192, 0)');
    rg.addColorStop(clamp(aw.progress - 0.16, 0, 1), 'rgba(92, 230, 192, 0.52)');
    rg.addColorStop(clamp(aw.progress, 0, 1), 'rgba(255, 244, 186, 0.92)');
    rg.addColorStop(clamp(aw.progress + 0.18, 0, 1), 'rgba(92, 230, 192, 0.42)');
    rg.addColorStop(1, 'rgba(92, 230, 192, 0)');
    ctx.strokeStyle = rg;
    ctx.lineWidth = reducedSky ? 2.5 : 4.2;
    ctx.beginPath();
    for (let x = 0; x <= viewW; x += 36) {
      const y = aY + 42 + Math.sin(x * 0.008 - aw.progress * 6) * 26;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Graceful periodic wish-bearing shooting stars streaking across the aurora sky
  if (fx && typeof fx.drawShootingStars === 'function') {
    fx.drawShootingStars(ctx);
  }

  // TRUE transparent crescent moon with warm ice halo
  const moonX = viewW * 0.80;
  const moonY = worldTopY + Math.max(88, Math.min(130, -worldTopY * 0.25 + 95));
  ctx.save();
  const halo = ctx.createRadialGradient(moonX, moonY, 12, moonX, moonY, 82);
  halo.addColorStop(0, 'rgba(255, 240, 195, 0.34)');
  halo.addColorStop(0.5, 'rgba(127, 200, 248, 0.14)');
  halo.addColorStop(1, 'rgba(127, 200, 248, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 82, 0, Math.PI * 2);
  ctx.fill();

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
