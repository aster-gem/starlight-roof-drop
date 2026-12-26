/**
 * src/render/index.js — Render pipeline composer
 * Layers: Sky/Aurora/Moon -> Pines -> Chimneys -> Houses -> Snowbank
 *         -> Camera-space guide stub -> Gifts/Debris -> Ghost Sleighs -> Sleigh/Scarf/Trail -> FX/Snow -> Fever vignette
 */

import { PALETTE, GIFT_SPECS, lerp } from '../core.js';
import { createFxController } from './fx.js';
import { drawSkyAndBackdrop } from './sky.js';
import { drawVillage, drawVillageLandmark, drawFrozenPond, drawSnowbank, drawLanterns, drawForegroundPineTips } from './village.js';
import { drawAsterSleigh, drawGhostSleigh, drawCameraGuideStub } from './sleigh.js';
import { drawGlow, drawPaperOverlay } from './textures.js';

function drawGiftsAndDebris(ctx, state, camX, alpha) {
  for (let i = 0; i < state.gifts.length; i++) {
    const g = state.gifts[i];
    if (Array.isArray(g.trail) && g.trail.length >= 2) {
      ctx.save();
      ctx.strokeStyle = g.bankShot ? 'rgba(255, 230, 167, 0.78)' : 'rgba(255, 169, 71, 0.62)';
      ctx.lineWidth = g.chargeDrop ? 4.4 : 3.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(g.trail[0].x - camX, g.trail[0].y);
      for (let ti = 1; ti < g.trail.length; ti++) ctx.lineTo(g.trail[ti].x - camX, g.trail[ti].y);
      ctx.stroke();
      ctx.restore();
    }
    const gx = lerp(g.prevX, g.x, alpha) - camX;
    const gy = lerp(g.prevY, g.y, alpha);
    const spec = GIFT_SPECS[g.type] || GIFT_SPECS.STANDARD_RED;
    const s = g.radius * 1.48;

    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(g.rot);

    if (g.type === 'STAR_ORNAMENT') {
      drawGlow(ctx, 'ice', 0, 0, g.radius * 2.1, 0.72);
      ctx.fillStyle = spec.color;
      ctx.beginPath();
      ctx.arc(0, 0, g.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spec.ribbon;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(2, -2);
      ctx.lineTo(8, 0);
      ctx.lineTo(2, 2);
      ctx.lineTo(0, 8);
      ctx.lineTo(-2, 2);
      ctx.lineTo(-8, 0);
      ctx.lineTo(-2, -2);
      ctx.closePath();
      ctx.fill();
    } else {
      if (g.type === 'HEAVY_GOLD') drawGlow(ctx, 'amber', 0, 0, g.radius * 2.2, 0.75);
      else drawGlow(ctx, 'crimson', 0, 0, g.radius * 1.4, 0.25);
      ctx.fillStyle = spec.color;
      ctx.beginPath();
      ctx.roundRect(-s * 0.5, -s * 0.5, s, s, 4);
      ctx.fill();
      ctx.fillStyle = spec.ribbon;
      ctx.fillRect(-s * 0.5, -2.5, s, 5);
      ctx.fillRect(-2.5, -s * 0.5, 5, s);
      if (g.type === 'HEAVY_GOLD') {
        ctx.strokeStyle = '#FFF3B0';
        ctx.lineWidth = 2;
        ctx.strokeRect(-s * 0.5, -s * 0.5, s, s);
      }
    }
    ctx.restore();
  }

  for (let i = 0; i < state.debris.length; i++) {
    const d = state.debris[i];
    const dx = lerp(d.prevX, d.x, alpha) - camX;
    const dy = lerp(d.prevY, d.y, alpha);
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(d.rot);
    ctx.globalAlpha = Math.max(0, Math.min(1, d.life / 1.4));
    ctx.fillStyle = PALETTE.closedLidIron;
    ctx.strokeStyle = PALETTE.starGold;
    ctx.lineWidth = 2;
    ctx.fillRect(-d.w * 0.5, -d.h * 0.5, d.w, d.h);
    ctx.strokeRect(-d.w * 0.5, -d.h * 0.5, d.w, d.h);
    ctx.restore();
  }
}

export function renderFrame(ctx, state, fx, viewport, alpha = 1, prediction = null, cameraArc = null, ghosts = null) {
  const { dpr, scale, worldTopY, worldBottomY, viewW, cssW, cssH } = viewport;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  const shake = fx.getShakeOffset();
  ctx.scale(scale, scale);
  ctx.translate(shake.x, -worldTopY + shake.y);

  const camX = lerp(state.prevCamX, state.camX, alpha);

  drawSkyAndBackdrop(ctx, state, viewport, camX, fx);
  fx.drawSmoke(ctx, camX);
  drawVillageLandmark(ctx, state, camX, viewport, fx);
  drawVillage(ctx, state, camX, prediction, fx);
  drawSnowbank(ctx, viewport);
  drawFrozenPond(ctx, state, camX, viewport, fx);
  drawLanterns(ctx, state, camX, state.elapsedSec + state.titleTime, cameraArc);
  drawCameraGuideStub(ctx, state, cameraArc);

  // M23 Diegetic Cues: BANK SHOT golden dashed arc & CHARGE_DROP slam ellipse
  if (prediction && state.mode === 'PLAYING') {
    if (prediction.bankPreview) {
      const bp = prediction.bankPreview;
      const bx0 = bp.bounceX - camX;
      const by0 = bp.bounceY;
      const bx1 = bp.targetX - camX;
      const by1 = bp.targetY;
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = 'rgba(255, 230, 167, 0.86)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(bx0, by0);
      ctx.quadraticCurveTo((bx0 + bx1) * 0.5, Math.min(by0, by1) - 64, bx1, by1);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#FFE6A7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx0, by0, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (prediction.slamZone) {
      const sx0 = prediction.impactWorldX - camX;
      const sy0 = prediction.impactY;
      const sp = 0.5 + 0.5 * Math.sin((state.elapsedSec || 0) * 14);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 200, 112, ${(0.55 + sp * 0.4).toFixed(3)})`;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(sx0, sy0, 22 + sp * 10, 7 + sp * 3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // M24 SKY_FIREWORK telegraph fuse sparks & launching rocket
  if (Array.isArray(state.skyFireworks) && state.skyFireworks.length > 0) {
    for (let fi = 0; fi < state.skyFireworks.length; fi++) {
      const fw = state.skyFireworks[fi];
      if (!fw || !fw.alive) continue;
      const fx0 = fw.x - camX;
      const fy0 = fw.y;
      if (!fw.launched) {
        const pulse = 0.55 + 0.45 * Math.sin((state.elapsedSec || 0) * 26);
        drawGlow(ctx, 'crimson', fx0, fy0, 26 + pulse * 10, 0.72);
        drawGlow(ctx, 'amber', fx0, fy0 - 6, 16 + pulse * 8, 0.85);
        // Diegetic circular fuse countdown arc
        const frac = Math.max(0, Math.min(1, fw.warnTimer / (fw.maxWarn || 1.0)));
        ctx.save();
        ctx.strokeStyle = '#FFE6A7';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(fx0, fy0, 18, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * frac);
        ctx.stroke();
        ctx.fillStyle = '#C93B4B';
        ctx.beginPath();
        ctx.moveTo(fx0, fy0 - 12);
        ctx.lineTo(fx0 - 7, fy0 + 6);
        ctx.lineTo(fx0 + 7, fy0 + 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        drawGlow(ctx, 'crimson', fx0, fy0, 28, 0.7);
        drawGlow(ctx, 'amber', fx0 + 6, fy0 + 18, 20, 0.65);
        ctx.save();
        ctx.translate(fx0, fy0);
        ctx.rotate(-0.22);
        ctx.fillStyle = '#C93B4B';
        ctx.fillRect(-5, -14, 10, 20);
        ctx.fillStyle = '#FFE6A7';
        ctx.beginPath();
        ctx.moveTo(0, -24);
        ctx.lineTo(-7, -12);
        ctx.lineTo(7, -12);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }
  if (typeof fx.drawGhostGifts === 'function') fx.drawGhostGifts(ctx);
  if (typeof fx.drawEchoGifts === 'function') fx.drawEchoGifts(ctx, state);
  if (typeof fx.drawWishStar === 'function') fx.drawWishStar(ctx, state);
  drawGiftsAndDebris(ctx, state, camX, alpha);
  fx.drawTrail(ctx);
  fx.drawFeverRings(ctx);

  // Remote partner Ghost Sleighs (drawn behind local Aster sleigh for foreground clarity)
  if (ghosts && ghosts.length > 0) {
    let topGhostScore = -1;
    for (let i = 0; i < ghosts.length; i++) {
      if (ghosts[i].score > topGhostScore) topGhostScore = ghosts[i].score;
    }
    const timeSec = state.elapsedSec + state.titleTime;
    for (let i = 0; i < ghosts.length; i++) {
      const g = ghosts[i];
      const ghostLeading = g.score > state.score && g.score >= topGhostScore;
      drawGhostSleigh(ctx, g, timeSec, ghostLeading, viewW);
    }
  }

  if (typeof fx.drawStarBridges === 'function') fx.drawStarBridges(ctx, state, ghosts);
  if (typeof fx.drawRematchSkySpark === 'function') fx.drawRematchSkySpark(ctx, state);
  // P3 1.1s smooth dive-into-village transition offset + M24 startle jitter
  const diveT = state.diveIntroTimer > 0 ? Math.min(1, state.diveIntroTimer / 1.1) : 0;
  const startleDx = state.startleTimer > 0 ? Math.sin(state.startleTimer * 52) * 5 : 0;
  if (diveT > 0 || startleDx !== 0) {
    ctx.save();
    ctx.translate(startleDx, -diveT * diveT * 96);
    drawAsterSleigh(ctx, state, alpha, fx);
    ctx.restore();
  } else {
    drawAsterSleigh(ctx, state, alpha, fx);
  }
  if (state.mode === 'PLAYING' && (state.novaCharge || 0) >= 100 && (!state.novaState || state.novaState.phase === 'IDLE')) {
    const np = 0.5 + 0.5 * Math.sin((state.elapsedSec || 0) * 6.0);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 230, 167, ${(0.42 + np * 0.44).toFixed(3)})`;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.arc(state.sleigh.screenX, state.sleigh.y, 40 + np * 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  if (typeof fx.drawEmotes === 'function') fx.drawEmotes(ctx);
  fx.drawWorldFx(ctx, camX);
  drawForegroundPineTips(ctx, state, camX, viewport);
  fx.drawSnowAndConfetti(ctx, state);

  // Full-screen 4.5% tileable cold-press watercolor paper grain (Gouache Storybook finish)
  drawPaperOverlay(ctx, -40, worldTopY - 20, viewW + 80, (worldBottomY - worldTopY) + 40, 0.045);

  // Fever soft radiant vignette glow
  if (state.feverActive) {
    ctx.save();
    const vig = ctx.createRadialGradient(viewW * 0.5, 360, viewW * 0.25, viewW * 0.5, 360, Math.max(viewW, worldBottomY - worldTopY) * 0.72);
    vig.addColorStop(0, 'rgba(92, 230, 192, 0)');
    vig.addColorStop(1, `rgba(255, 224, 102, ${(0.16 + fx.getFeverPulse() * 0.12).toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(-40, worldTopY - 20, viewW + 80, (worldBottomY - worldTopY) + 40);
    ctx.restore();
  }

  // Impact flash on LID_SHATTERED
  if (fx.getHitFlash() > 0) {
    ctx.save();
    ctx.globalAlpha = fx.getHitFlash() * 0.22;
    ctx.fillStyle = PALETTE.starGold;
    ctx.fillRect(-40, worldTopY - 20, viewW + 80, (worldBottomY - worldTopY) + 40);
    ctx.restore();
  }

  ctx.restore();
}

export { createFxController };
