/**
 * src/render/index.js — Render pipeline composer
 * Layers: Sky/Aurora/Moon -> Pines -> Chimneys -> Houses -> Snowbank
 *         -> Camera-space guide stub -> Gifts/Debris -> Ghost Sleighs -> Sleigh/Scarf/Trail -> FX/Snow -> Fever vignette
 */

import { PALETTE, GIFT_SPECS, lerp } from '../core.js';
import { createFxController } from './fx.js';
import { drawSkyAndBackdrop, computeDawnWarmth } from './sky.js';
import { drawVillage, drawVillageLandmark, drawFrozenPond, drawSnowbank, drawLanterns, drawForegroundPineTips } from './village.js';
import { drawAsterSleigh, drawGhostSleigh, drawCameraGuideStub } from './sleigh.js';
import { drawGlow, drawPaperOverlay } from './textures.js';
import { drawHeavyGoldBox } from './toys/heavy_gold_box.js';
import { drawCandyCane } from './toys/candy_cane.js';
import { drawScallopChute } from './toys/scallop_chute.js';
import { drawCrystalSnowball } from './toys/crystal_snowball.js';

function drawGiftsAndDebris(ctx, state, camX, alpha) {
  for (let i = 0; i < state.gifts.length; i++) {
    const g = state.gifts[i];
    if (Array.isArray(g.trail) && g.trail.length >= 2) {
      ctx.save();
      ctx.lineCap = 'round';
      const headW = g.chargeDrop ? 3.4 : 2.8;
      const tailW = 0.6;
      const len = g.trail.length;
      const rgb = g.bankShot ? '255, 230, 167' : '255, 169, 71';
      for (let ti = 1; ti < len; ti++) {
        const frac = ti / (len - 1);
        const alphaSeg = frac * frac * 0.55;
        ctx.strokeStyle = `rgba(${rgb}, ${alphaSeg.toFixed(3)})`;
        ctx.lineWidth = tailW + (headW - tailW) * frac;
        ctx.beginPath();
        ctx.moveTo(g.trail[ti - 1].x - camX, g.trail[ti - 1].y);
        ctx.lineTo(g.trail[ti].x - camX, g.trail[ti].y);
        ctx.stroke();
      }
      ctx.restore();
    }
    const gx = lerp(g.prevX, g.x, alpha) - camX;
    const gy = lerp(g.prevY, g.y, alpha);
    const spec = GIFT_SPECS[g.type] || GIFT_SPECS.STANDARD_RED;
    const s = g.radius * 1.48;
    const tNow = (state.elapsedSec || 0) + (state.titleTime || 0);

    ctx.save();
    ctx.translate(gx, gy);
    if (g.type !== 'SNOWBALL' && g.type !== 'PARACHUTE') {
      ctx.rotate(g.rot);
    }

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
    } else if (g.type === 'HEAVY_GOLD') {
      drawHeavyGoldBox(ctx, 0, 0, g.radius || 15, {
        vx: g.vx || 0,
        vy: g.vy || 0,
        t: tNow,
        glowFn: drawGlow,
      });
    } else if (g.type === 'CANDY_BOUNCE') {
      drawGlow(ctx, 'crimson', 0, 0, (g.radius || 14) * 1.9, 0.55);
      drawCandyCane(ctx, 0, 0, g.radius || 14, {
        angle: 0,
        bounceFlash: g.bounceFlash || 0,
        t: tNow,
      });
    } else if (g.type === 'SNOWBALL') {
      const sr = g.radius || 15;
      drawGlow(ctx, 'ice', 0, 0, sr * 2.0, 0.55);
      drawCrystalSnowball(ctx, 0, 0, sr, {
        rot: g.rot || tNow * 6.5,
        t: tNow,
        showCrumbs: Boolean(g.rolling),
      });
    } else {
      if (g.type === 'PARACHUTE') {
        const windVal = (state.wind && Number.isFinite(state.wind.current)) ? state.wind.current : 0;
        const sleighY = (state.sleigh && Number.isFinite(state.sleigh.y)) ? state.sleigh.y : (g.y - 120);
        const dropDist = Math.max(0, g.y - sleighY);
        const deployT = Math.min(1, dropDist / 84);
        const chuteR = 11.5 + 4.5 * deployT;
        const attachY = -g.radius + 4 + (1 - deployT) * 2;
        drawGlow(ctx, 'ice', 0, -10, (g.radius || 13) * 1.75, 0.48);
        drawScallopChute(ctx, 0, attachY, chuteR, {
          swayAngle: (g.rot || 0) * 0.45,
          windX: windVal,
          vy: g.vy || 0,
          t: tNow,
        });
      } else {
        drawGlow(ctx, 'crimson', 0, 0, g.radius * 1.4, 0.25);
      }
      ctx.fillStyle = spec.color;
      ctx.beginPath();
      ctx.roundRect(-s * 0.5, -s * 0.5, s, s, 4);
      ctx.fill();
      ctx.fillStyle = spec.ribbon;
      ctx.fillRect(-s * 0.5, -2.5, s, 5);
      ctx.fillRect(-2.5, -s * 0.5, 5, s);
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

// R5-T06: Full-screen gradient caches keyed by (ctx, dims) — zero new offscreen canvases
const fullscreenGradCache = new WeakMap();

function getContextGradStore(ctx) {
  let store = fullscreenGradCache.get(ctx);
  if (!store) {
    store = {};
    fullscreenGradCache.set(ctx, store);
  }
  return store;
}

function getDawnGradient(ctx, viewH) {
  const store = getContextGradStore(ctx);
  const key = Math.round(viewH);
  if (store.dawn && store.dawnKey === key) return store.dawn;
  const rg = ctx.createLinearGradient(0, viewH * 0.35, 0, viewH * 0.85);
  rg.addColorStop(0, 'rgba(232, 155, 150, 0)');
  rg.addColorStop(0.65, 'rgba(232, 155, 150, 0.28)');
  rg.addColorStop(1, 'rgba(255, 209, 169, 0.36)');
  store.dawn = rg;
  store.dawnKey = key;
  return rg;
}

function getBellhouseGradients(ctx, bx, by, viewW, viewH) {
  const store = getContextGradStore(ctx);
  const key = `${Math.round(bx)}:${Math.round(by)}:${Math.round(viewW)}x${Math.round(viewH)}`;
  if (store.bell && store.bellKey === key) return store.bell;
  const vig = ctx.createRadialGradient(bx, by + 110, 90, bx, by + 110, Math.max(viewW, viewH) * 0.72);
  vig.addColorStop(0, 'rgba(13, 24, 46, 0)');
  vig.addColorStop(1, 'rgba(7, 12, 26, 0.42)');
  const beam = ctx.createLinearGradient(bx, 0, bx, by + 320);
  beam.addColorStop(0, 'rgba(255, 234, 178, 0.14)');
  beam.addColorStop(0.65, 'rgba(255, 230, 167, 0.06)');
  beam.addColorStop(1, 'rgba(255, 230, 167, 0)');
  store.bell = { vig, beam };
  store.bellKey = key;
  return store.bell;
}

function getFeverVignetteGradient(ctx, viewW, spanH) {
  const store = getContextGradStore(ctx);
  const key = `${Math.round(viewW)}x${Math.round(spanH)}`;
  if (store.fever && store.feverKey === key) return store.fever;
  const vig = ctx.createRadialGradient(viewW * 0.5, 360, viewW * 0.25, viewW * 0.5, 360, Math.max(viewW, spanH) * 0.72);
  vig.addColorStop(0, 'rgba(92, 230, 192, 0)');
  vig.addColorStop(1, 'rgba(255, 224, 102, 1)');
  store.fever = vig;
  store.feverKey = key;
  return vig;
}

// R7-W1-05: Local-origin UPDRAFT thermal column gradient cache keyed by ctx
const updraftGradCache = new WeakMap();

function getUpdraftGradient(ctx) {
  let ug = updraftGradCache.get(ctx);
  if (ug) return ug;
  ug = ctx.createLinearGradient(0, 0, 0, -260);
  ug.addColorStop(0, 'rgba(255, 224, 150, 0.36)');
  ug.addColorStop(0.6, 'rgba(255, 244, 214, 0.16)');
  ug.addColorStop(1, 'rgba(255, 244, 214, 0)');
  updraftGradCache.set(ctx, ug);
  return ug;
}

// R8-W1-09: Pre-allocated dash patterns for 3-state aiming reticle (zero per-frame alloc)
const LID_RETICLE_DASH = [2.5, 2.5];
const EMPTY_RETICLE_DASH = [];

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
  if (state.mode === 'PLAYING' && cameraArc && cameraArc.length >= 2 && cameraArc.hitKind) {
    const endPt = cameraArc[cameraArc.length - 1];
    const isCharging = Boolean(state.inputState && state.inputState.holding);
    const isChimneyHit = cameraArc.hitKind === 'CHIMNEY';
    const isBlockedLid = Boolean(prediction && prediction.hitType === 'CLOSED_LID' && prediction.giftType !== 'HEAVY_GOLD');
    const isPerfect = Boolean(prediction && prediction.isPerfectZone && isChimneyHit && !isBlockedLid);
    const reticleR = isCharging ? 4.5 : 3.5;
    const ringColor = isBlockedLid ? '#FFB46B' : (isChimneyHit ? '#6BCFC4' : '#F3EDE2');
    const coreColor = isPerfect ? '#FFE6A7' : ringColor;
    const coreR = isPerfect ? 2.1 : 1.6;
    ctx.save();
    ctx.globalAlpha = 0.85;
    // R5-T06 / R8-W1-09: Deep indigo backing ring + 3-state outer ring (normal / perfect / blocked lid dashed) + solid anchor core
    ctx.strokeStyle = 'rgba(18, 24, 40, 0.72)';
    ctx.lineWidth = isCharging ? 3.8 : 3.2;
    ctx.beginPath();
    ctx.arc(endPt.x, endPt.y, reticleR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = isCharging ? 1.8 : 1.4;
    if (isBlockedLid) ctx.setLineDash(LID_RETICLE_DASH);
    ctx.beginPath();
    ctx.arc(endPt.x, endPt.y, reticleR, 0, Math.PI * 2);
    ctx.stroke();
    if (isBlockedLid) ctx.setLineDash(EMPTY_RETICLE_DASH);
    ctx.fillStyle = coreColor;
    ctx.beginPath();
    ctx.arc(endPt.x, endPt.y, coreR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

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

  // M28 Dawn Rose-Gold Sky Arc glaze (#E89B96 / #FFD1A9) driven by computeDawnWarmth(state)
  const dawnWarmth = computeDawnWarmth(state);
  if (dawnWarmth > 0.04) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, dawnWarmth);
    ctx.fillStyle = getDawnGradient(ctx, viewport.viewH);
    ctx.fillRect(0, viewport.viewH * 0.35, viewport.viewW, viewport.viewH * 0.55);
    ctx.restore();
  }

  // M28 Distant shimmering Reindeer-Sleigh echo silhouette across upper aurora
  if (state.reindeerEchoTimer > 0) {
    const ef = Math.min(1, state.reindeerEchoTimer / 2.5);
    const rx = viewport.viewW * (1.08 - (1 - ef) * 0.92);
    const ry = 132 + Math.sin((state.elapsedSec || 0) * 3.2) * 8;
    ctx.save();
    ctx.globalAlpha = 0.72 * Math.min(1, ef * 2);
    ctx.strokeStyle = '#FFE6A7';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.moveTo(rx + 28, ry + 4);
    ctx.lineTo(rx + 128, ry + 14);
    ctx.stroke();
    ctx.setLineDash([]);
    drawGlow(ctx, 'amber', rx, ry, 28, 0.48);
    ctx.fillStyle = '#FFE6A7';
    ctx.beginPath();
    ctx.ellipse(rx, ry + 4, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(rx - 22, ry - 1, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFE6A7';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(rx - 12, ry + 2);
    ctx.lineTo(rx - 20, ry);
    ctx.stroke();
    ctx.restore();
  }

  // M28 UPDRAFT chimney rising spiral amber-white thermal column
  if (Array.isArray(state.chimneys)) {
    for (let ui = 0; ui < state.chimneys.length; ui++) {
      const ch = state.chimneys[ui];
      if (!ch || !ch.isUpdraft || ch.updraftPopped) continue;
      const ux = ch.cx - camX;
      if (ux < -80 || ux > viewport.viewW + 80) continue;
      const tU = (state.elapsedSec || 0) * 3.8;
      ctx.save();
      ctx.translate(ux, ch.topY);
      ctx.fillStyle = getUpdraftGradient(ctx);
      const sw1 = Math.sin(tU * 1.1) * 9;
      const sw2 = Math.cos(tU * 0.9) * 11;
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.bezierCurveTo(-42 + sw1, -90, -26 + sw2, -180, -36 - sw1, -260);
      ctx.lineTo(36 - sw1, -260);
      ctx.bezierCurveTo(26 + sw2, -180, 42 + sw1, -90, 30, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 236, 178, 0.72)';
      ctx.lineWidth = 2;
      for (let ri = 0; ri < 3; ri++) {
        const yOff = ((tU * 42 + ri * 85) % 245);
        const ry = -yOff;
        const w = 18 + Math.sin(tU + ri) * 8;
        ctx.globalAlpha = 1 - yOff / 245;
        ctx.beginPath();
        ctx.ellipse(0, ry, w, 5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // M25 LIGHTHOUSE_BAY: Hidden golden chimney reveal shimmer + Shared Crown Chimney beacon
  if (Array.isArray(state.chimneys)) {
    for (let ci = 0; ci < state.chimneys.length; ci++) {
      const ch = state.chimneys[ci];
      if (!ch || ch.resolved) continue;
      const chx = ch.cx - camX;
      if (chx < -120 || chx > viewport.viewW + 120) continue;
      if (ch.hiddenGold && !ch.goldRevealed && state.mapId === 'LIGHTHOUSE_BAY') {
        const beamX = ((state.elapsedSec || 0) * 190) % (viewport.viewW + 240) - 120;
        if (Math.abs(chx - beamX) < 120) {
          ch.goldRevealed = true;
          ch.type = 'GOLDEN_WISH';
          ch.baseScore = 250;
          ch.glowTimer = 1.2;
        }
      }
      if (ch.isCrown) {
        const pulse = 0.65 + 0.35 * Math.sin((state.elapsedSec || 0) * 6.5);
        drawGlow(ctx, 'amber', chx, ch.topY - 12, 46 + pulse * 14, 0.72);
        ctx.save();
        ctx.fillStyle = '#FFE6A7';
        ctx.strokeStyle = '#C93B4B';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(chx - 16, ch.topY - 14);
        ctx.lineTo(chx - 18, ch.topY - 30);
        ctx.lineTo(chx - 7, ch.topY - 22);
        ctx.lineTo(chx, ch.topY - 34);
        ctx.lineTo(chx + 7, ch.topY - 22);
        ctx.lineTo(chx + 18, ch.topY - 30);
        ctx.lineTo(chx + 16, ch.topY - 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // 2s co-op double-hit countdown ring when first hit landed
        if (state.crownEvent && !state.crownEvent.resolved && state.crownEvent.firstBy) {
          const cf = Math.max(0, Math.min(1, state.crownEvent.windowTimer / 2.0));
          ctx.strokeStyle = '#6BCFC4';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(chx, ch.topY - 22, 26, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * cf);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  // M25 Relay Save Star Bell (3s sky rescue bell for partner)
  if (state.relayBell && state.relayBell.active) {
    const rb = state.relayBell;
    const rx = rb.x - camX;
    const ry = rb.y;
    const rf = Math.max(0, Math.min(1, rb.timer / (rb.duration || 3.0)));
    drawGlow(ctx, 'amber', rx, ry, 52, 0.78);
    ctx.save();
    ctx.strokeStyle = '#FFE6A7';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(rx, ry, 34, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * rf);
    ctx.stroke();
    ctx.fillStyle = '#FFA947';
    ctx.strokeStyle = '#FFF3C4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(rx, ry - 4, 14, Math.PI, 0, false);
    ctx.lineTo(rx + 18, ry + 12);
    ctx.lineTo(rx - 18, ry + 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFF3C4';
    ctx.beginPath();
    ctx.arc(rx, ry + 14, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // M25 Full-screen Star-Bridge light arc (on Relay Save or Double-Star Combo)
  if (state.starBridgeArcTimer > 0) {
    const af = Math.min(1, state.starBridgeArcTimer / 2.2);
    ctx.save();
    ctx.globalAlpha = af * 0.72;
    ctx.strokeStyle = '#FFE6A7';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, viewport.viewH * 0.68);
    ctx.quadraticCurveTo(viewport.viewW * 0.5, viewport.viewH * 0.12, viewport.viewW, viewport.viewH * 0.68);
    ctx.stroke();
    ctx.strokeStyle = '#6BCFC4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, viewport.viewH * 0.70);
    ctx.quadraticCurveTo(viewport.viewW * 0.5, viewport.viewH * 0.16, viewport.viewW, viewport.viewH * 0.70);
    ctx.stroke();
    ctx.restore();
  }

  // M25 Versus Mischief Squall frost veil
  if (state.mischiefSquallTimer > 0) {
    const mf = Math.min(1, state.mischiefSquallTimer / 4.0);
    ctx.save();
    ctx.fillStyle = `rgba(182, 224, 240, ${(0.14 * mf).toFixed(3)})`;
    ctx.fillRect(0, 0, viewport.viewW, viewport.viewH);
    ctx.restore();
  }

  // M26 Village 4-beat chain reaction: warm smoke burp + tumbling snow clumps off eaves + snap-lit amber window burst
  if (Array.isArray(state.houses)) {
    for (let hi = 0; hi < state.houses.length; hi++) {
      const h = state.houses[hi];
      if (!h || !(h.hearthPopTimer > 0)) continue;
      const hx = h.x - camX;
      if (hx + h.w < -80 || hx > viewport.viewW + 80) continue;
      const frac = 1 - Math.max(0, Math.min(1, h.hearthPopTimer / 1.15));
      // Beat 1: warm golden chimney puff burp
      if (frac < 0.65) {
        const pf = frac / 0.65;
        drawGlow(ctx, 'amber', hx + h.w * 0.5, h.peakY - 12 - pf * 34, 24 + pf * 20, (1 - pf) * 0.52);
      }
      // Beat 2: tumbling eave snow clumps
      if (frac > 0.10 && frac < 0.75) {
        const sf = (frac - 0.10) / 0.65;
        ctx.save();
        ctx.fillStyle = '#F3EDE2';
        ctx.globalAlpha = 1 - sf;
        for (let si = 0; si < 4; si++) {
          const sx = hx + 20 + (h.w - 40) * (si / 3);
          const sy = h.eaveY + 6 + sf * 38 + (si % 2) * 8;
          ctx.beginPath();
          ctx.arc(sx, sy, 3.8 - sf * 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      // Beat 3: snap-lit warm window halo
      if (frac > 0.22 && frac < 0.90 && Array.isArray(h.windows)) {
        const wf = Math.sin(((frac - 0.22) / 0.68) * Math.PI);
        for (let wi = 0; wi < h.windows.length; wi++) {
          const w = h.windows[wi];
          drawGlow(ctx, 'amber', w.x - camX + w.w * 0.5, w.y + w.h * 0.5, 22, 0.38 * wf);
        }
      }
    }
  }

  // M27 Cinematic "Midnight Belltower" Finale Boss (zero shadowBlur)
  if (state.belltower && state.belltower.active) {
    const bt = state.belltower;
    const bx = bt.worldX - camX;
    const by = bt.topY;
    const tSec = state.elapsedSec || 0;
    const tf = Math.max(0, Math.min(1, bt.timer / (bt.duration || 25.0)));
    const zPush = state.camZoomTimer > 0 ? 1 + 0.04 * (state.camZoomTimer / 0.28) : 1;

    // Breathing midnight-blue vignette + pale-gold overhead spotlight shaft
    ctx.save();
    const { vig, beam } = getBellhouseGradients(ctx, bx, by, viewport.viewW, viewport.viewH);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, viewport.viewW, viewport.viewH);
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(bx - 42, 0);
    ctx.lineTo(bx + 42, 0);
    ctx.lineTo(bx + 150, viewport.viewH);
    ctx.lineTo(bx - 150, viewport.viewH);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(bx, by + 140);
    ctx.scale(zPush, zPush);
    ctx.translate(-bx, -(by + 140));

    // Slowly rotating antique dark-gold gears flanking tower face
    for (let gi = -1; gi <= 1; gi += 2) {
      const gx = bx + gi * 56;
      const gy = by + 148;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(tSec * 0.55 * gi);
      ctx.fillStyle = '#5E4B28';
      ctx.strokeStyle = '#D4A962';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (let ti = 0; ti < 8; ti++) {
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-3, -25, 6, 7);
      }
      ctx.fillStyle = '#1E2538';
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Gothic stone tower masonry body & stepped buttresses
    ctx.fillStyle = '#20263A';
    ctx.strokeStyle = '#D4A962';
    ctx.lineWidth = 2;
    ctx.fillRect(bx - 58, by + 36, 116, 344);
    ctx.strokeRect(bx - 58, by + 36, 116, 344);
    ctx.fillStyle = '#181E2F';
    ctx.fillRect(bx - 68, by + 190, 12, 190);
    ctx.fillRect(bx + 56, by + 190, 12, 190);
    // Faint horizontal stone courses
    ctx.strokeStyle = 'rgba(212, 169, 98, 0.14)';
    ctx.lineWidth = 1;
    for (let sy = by + 150; sy < by + 360; sy += 26) {
      ctx.beginPath();
      ctx.moveTo(bx - 56, sy);
      ctx.lineTo(bx + 56, sy);
      ctx.stroke();
    }

    // Steep copper spire + thick snow-draped roof cap + finial cross
    ctx.fillStyle = '#2A404F';
    ctx.strokeStyle = '#FFE6A7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx - 72, by + 38);
    ctx.lineTo(bx, by - 64);
    ctx.lineTo(bx + 72, by + 38);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Thick snow cap edges
    ctx.strokeStyle = '#F3EDE2';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx - 72, by + 38);
    ctx.lineTo(bx, by - 62);
    ctx.lineTo(bx + 72, by + 38);
    ctx.stroke();
    // Finial cross
    ctx.strokeStyle = '#FFE6A7';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(bx, by - 64);
    ctx.lineTo(bx, by - 88);
    ctx.moveTo(bx - 8, by - 78);
    ctx.lineTo(bx + 8, by - 78);
    ctx.stroke();

    // Gothic louvered arch belfry windows
    for (let wi = -1; wi <= 1; wi += 2) {
      const wx = bx + wi * 30;
      const wy = by + 188;
      ctx.fillStyle = '#FFA947';
      ctx.beginPath();
      ctx.arc(wx, wy, 9, Math.PI, 0, false);
      ctx.lineTo(wx + 9, wy + 24);
      ctx.lineTo(wx - 9, wy + 24);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1E2538';
      ctx.lineWidth = 1.6;
      for (let li = 4; li <= 20; li += 6) {
        ctx.beginPath();
        ctx.moveTo(wx - 9, wy + li);
        ctx.lineTo(wx + 9, wy + li);
        ctx.stroke();
      }
    }

    // Glowing clock face with 12 crisp dial ticks & 25s crimson countdown ring
    drawGlow(ctx, 'amber', bx, by + 95, 76 + (bt.ringFlash || 0) * 35, 0.58 + (bt.ringFlash || 0) * 0.4);
    ctx.fillStyle = '#FFF3C4';
    ctx.beginPath();
    ctx.arc(bx, by + 95, 38, 0, Math.PI * 2);
    ctx.fill();
    // 12 hour ticks
    ctx.strokeStyle = '#3B2814';
    for (let hi = 0; hi < 12; hi++) {
      const ang = (hi / 12) * Math.PI * 2 - Math.PI * 0.5;
      const r0 = hi % 3 === 0 ? 27 : 31;
      const r1 = 35;
      ctx.lineWidth = hi % 3 === 0 ? 2.4 : 1.2;
      ctx.beginPath();
      ctx.moveTo(bx + Math.cos(ang) * r0, by + 95 + Math.sin(ang) * r0);
      ctx.lineTo(bx + Math.cos(ang) * r1, by + 95 + Math.sin(ang) * r1);
      ctx.stroke();
    }
    ctx.strokeStyle = '#C93B4B';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.arc(bx, by + 95, 45, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * tf);
    ctx.stroke();
    // Clock hands
    ctx.strokeStyle = '#1E2538';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(bx, by + 95);
    ctx.lineTo(bx, by + 70);
    ctx.moveTo(bx, by + 95);
    ctx.lineTo(bx + 17, by + 95);
    ctx.stroke();

    if (bt.phase === 'SHIELD') {
      for (let si = 0; si < bt.shieldsLeft; si++) {
        const sx = bx + (si === 0 ? -48 : 48);
        const sy = by + 115;
        drawGlow(ctx, 'ice', sx, sy, 34, 0.78);
        ctx.fillStyle = 'rgba(130, 214, 224, 0.88)';
        ctx.strokeStyle = '#EAFBFF';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 28);
        ctx.lineTo(sx + 20, sy);
        ctx.lineTo(sx, sy + 28);
        ctx.lineTo(sx - 20, sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (bt.phase === 'PENDULUM') {
      const inBeat = Math.abs(bt.pendulumAngle || 0) <= 0.30;
      ctx.strokeStyle = inBeat ? '#FFE6A7' : 'rgba(107, 207, 196, 0.75)';
      ctx.lineWidth = inBeat ? 4.5 : 2.2;
      ctx.beginPath();
      ctx.arc(bx, by + 242, 24, 0, Math.PI * 2);
      ctx.stroke();

      const px = bx + Math.sin(bt.pendulumAngle || 0) * 76;
      const py = by + 145 + Math.cos(bt.pendulumAngle || 0) * 95;
      ctx.strokeStyle = '#FFE6A7';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(bx, by + 145);
      ctx.lineTo(px, py);
      ctx.stroke();
      drawGlow(ctx, 'amber', px, py, 26, 0.88);
      ctx.fillStyle = '#FFA947';
      ctx.beginPath();
      ctx.arc(px, py, 14, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3 chime progress medallions at tower base
    for (let ci = 0; ci < (bt.chimesNeeded || 3); ci++) {
      const mx = bx - 28 + ci * 28;
      const my = by + 292;
      ctx.fillStyle = ci < (bt.chimesRung || 0) ? '#FFE6A7' : 'rgba(255, 255, 255, 0.16)';
      ctx.strokeStyle = '#FFE6A7';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(mx, my, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    if (bt.ringFlash > 0.05) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 238, 178, ${(bt.ringFlash * 0.28).toFixed(3)})`;
      ctx.fillRect(0, 0, viewport.viewW, viewport.viewH);
      ctx.restore();
    }
  }

  // M27 Zero-blind-cost live payload preview & trajectory morph directly under sleigh
  if (state.mode === 'PLAYING' && state.sleigh) {
    const px = state.sleigh.screenX;
    const py = state.sleigh.y + 24;
    const nt = state.nextGiftType || 'STANDARD_RED';
    ctx.save();
    if (nt === 'CANDY_BOUNCE') {
      // Striped candy-cane hook + curving bounce trajectory stub
      ctx.strokeStyle = '#FFF5DC';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px + 2, py + 14);
      ctx.lineTo(px + 2, py);
      ctx.arc(px - 4, py, 6, 0, Math.PI, true);
      ctx.stroke();
      ctx.strokeStyle = '#C93B4B';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
    } else if (nt === 'PARACHUTE') {
      // Open mint-gold mini canopy + wind-shifted drift line
      ctx.fillStyle = '#6BCFC4';
      ctx.strokeStyle = '#FFE6A7';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(px, py - 2, 14, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // M26 GRAZE cyan-gold electric arc around sleigh
  if (state.grazeFlashTimer > 0 && state.sleigh) {
    const gf = Math.min(1, state.grazeFlashTimer / 0.35);
    const gx = state.sleigh.screenX;
    const gy = state.sleigh.y;
    drawGlow(ctx, 'ice', gx, gy, 54, 0.72 * gf);
    ctx.save();
    ctx.strokeStyle = `rgba(107, 207, 196, ${(0.95 * gf).toFixed(3)})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(gx, gy, 34 + (1 - gf) * 14, -0.8, 1.4);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 230, 167, ${(0.9 * gf).toFixed(3)})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(gx, gy, 28 + (1 - gf) * 10, 2.1, 4.1);
    ctx.stroke();
    ctx.restore();
  }

  // M29 Slingshot Aim Throw: taut amber-gold bowstring + diamond impact cursor
  if (state.slingshotAim && state.slingshotAim.active && state.sleigh) {
    const aim = state.slingshotAim;
    const sx = state.sleigh.screenX;
    const sy = state.sleigh.y + 10;
    const px = sx - (aim.pullDx || 0) * -0.55;
    const py = sy - (aim.pullDy || 0) * -0.55;
    const toyColor = (GIFT_SPECS[state.nextGiftType] && GIFT_SPECS[state.nextGiftType].color) || '#FFE6A7';

    ctx.save();
    // Taut amber-gold bowstring
    drawGlow(ctx, 'amber', sx, sy, 34, 0.55);
    ctx.strokeStyle = '#FFE6A7';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(sx - 16, sy - 6);
    ctx.lineTo(px, py);
    ctx.lineTo(sx + 16, sy - 6);
    ctx.stroke();
    // Dotted launch parabola
    if (Array.isArray(aim.points) && aim.points.length > 1) {
      ctx.strokeStyle = toyColor;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 7]);
      ctx.beginPath();
      ctx.moveTo(aim.points[0].x, aim.points[0].y);
      for (let ai = 1; ai < aim.points.length; ai++) {
        ctx.lineTo(aim.points[ai].x, aim.points[ai].y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Diamond impact cursor matching active toy color
    const ix = Number.isFinite(aim.impactX) ? aim.impactX : sx + 120;
    const iy = Number.isFinite(aim.impactY) ? aim.impactY : 470;
    drawGlow(ctx, 'amber', ix, iy, 28, 0.65);
    ctx.fillStyle = toyColor;
    ctx.strokeStyle = '#FFF5DC';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ix, iy - 12);
    ctx.lineTo(ix + 12, iy);
    ctx.lineTo(ix, iy + 12);
    ctx.lineTo(ix - 12, iy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // M29 0.15s Puzzle rewind light-ribbon flash
  if (state.puzzle && state.puzzle.rewindFlash > 0) {
    const rf = Math.min(1, state.puzzle.rewindFlash / 0.15);
    ctx.save();
    ctx.fillStyle = `rgba(255, 240, 195, ${(rf * 0.25).toFixed(3)})`;
    ctx.fillRect(0, 0, viewport.viewW, viewport.viewH);
    ctx.restore();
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
    ctx.globalAlpha = Math.min(1, 0.16 + fx.getFeverPulse() * 0.12);
    ctx.fillStyle = getFeverVignetteGradient(ctx, viewW, worldBottomY - worldTopY);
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
