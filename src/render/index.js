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

function drawGiftsAndDebris(ctx, state, camX, alpha) {
  for (let i = 0; i < state.gifts.length; i++) {
    const g = state.gifts[i];
    const gx = lerp(g.prevX, g.x, alpha) - camX;
    const gy = lerp(g.prevY, g.y, alpha);
    const spec = GIFT_SPECS[g.type] || GIFT_SPECS.STANDARD_RED;
    const s = g.radius * 1.48;

    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(g.rot);

    if (g.type === 'STAR_ORNAMENT') {
      ctx.shadowColor = PALETTE.auroraCyan;
      ctx.shadowBlur = 14;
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
      ctx.shadowColor = g.type === 'HEAVY_GOLD' ? PALETTE.starGold : 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = g.type === 'HEAVY_GOLD' ? 12 : 6;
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
  state.worldTopY = worldTopY;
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
  drawAsterSleigh(ctx, state, alpha, fx);
  if (typeof fx.drawEmotes === 'function') fx.drawEmotes(ctx);
  fx.drawWorldFx(ctx, camX);
  drawForegroundPineTips(ctx, state, camX, viewport);
  fx.drawSnowAndConfetti(ctx, state);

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
