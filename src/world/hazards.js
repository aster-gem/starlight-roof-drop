/**
 * src/world/hazards.js — M24 dynamic risk-reward hazards:
 *   1. ICE_SEALED chimneys (crystal cap; ordinary taps bounce, CHARGE_DROP/BANK/NOVA shatter)
 *   2. SKY_FIREWORK rockets (>= 0.9s fuse telegraph; dodge or stomp-defuse for half-screen crack + 20% Nova)
 * Pure headless module (zero DOM, Canvas, Audio, or Math.random).
 */

import { CONSTANTS, addNovaCharge } from '../core.js';
import { getMapSpec } from './maps.js';

export const FIREWORK_WARN_SEC = 1.0;        // >= 0.9s readable fuse spark telegraph
export const FIREWORK_STARTLE_SEC = 0.6;     // Brief startle jitter on sleigh hit (no life lost)
export const FIREWORK_NOVA_REWARD = 20;      // +20% Nova charge on counter-kill defuse
export const ICE_SHATTER_SCORE = 120;
export const ICE_MAX_CONSECUTIVE = 2;        // Never allow 3+ consecutive ICE_SEALED

/**
 * Determine whether the next spawned chimney may be ICE_SEALED.
 */
export function shouldSpawnIceSealed(state, wave, isOpening = false) {
  if (isOpening) return false;
  if (!state || (state.elapsedSec || 0) < 12) return false;
  if (state.weatherEvent && state.weatherEvent.id === 'CHIMNEY_RUSH') return false;
  if (state.nextGiftType === 'STAR_ORNAMENT' || state.starPending) return false;
  if ((state.iceStreak || 0) >= ICE_MAX_CONSECUTIVE) return false;
  const chance = wave && wave.id === 'FESTIVAL_RUSH' ? 0.18 : (wave && wave.id === 'GUSTY_RIDGE' ? 0.14 : 0.08);
  const r = state.rng ? state.rng.next() : 0.5;
  return r < chance;
}

/**
 * Crack 1 adjacent closed/sealed chimney lid within radiusPx when shattering ICE_SEALED.
 */
export function crackAdjacentLid(state, srcChimney, radiusPx = 360) {
  if (!state || !srcChimney || !Array.isArray(state.chimneys)) return null;
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < state.chimneys.length; i++) {
    const c = state.chimneys[i];
    if (!c || c.id === srcChimney.id || c.resolved) continue;
    if ((c.type !== 'CLOSED_LID' && c.type !== 'ICE_SEALED') || c.lidBroken) continue;
    const dx = Math.abs(c.cx - srcChimney.cx);
    if (dx <= radiusPx && dx < bestDist) {
      bestDist = dx;
      best = c;
    }
  }
  if (!best) return null;
  best.lidBroken = true;
  best.type = 'STANDARD';
  best.baseScore = 100;
  best.rimForgiveness = 6;
  best.glowTimer = 0.7;
  best.bounceTimer = 0.3;
  return best;
}

/**
 * Spawn a SKY_FIREWORK inside the visible playfield (never zero-frame edge ambush).
 */
export function spawnSkyFirework(state, opts = null) {
  if (!state) return null;
  if (!Array.isArray(state.skyFireworks)) state.skyFireworks = [];
  const mapSpec = getMapSpec(state.mapId);
  const isSquall = Boolean(state.weatherEvent && state.weatherEvent.id === 'POLAR_SQUALL' && !state.weatherEvent.permanent);
  const cap = isSquall ? 1 : (mapSpec.fireworkCap || 2);
  if (state.skyFireworks.length >= cap) return null;

  const vw = state.viewW || 1280;
  const cx = state.camX || 0;
  // Spawn strictly inside comfortable visible horizontal bounds (never edge ambush)
  const relX = opts && Number.isFinite(opts.screenX)
    ? opts.screenX
    : (state.rng ? state.rng.range(vw * 0.30, vw * 0.78) : vw * 0.56);
  const startY = opts && Number.isFinite(opts.y) ? opts.y : (CONSTANTS.CHIMNEY_MIN_Y + 60);
  const warnSec = opts && Number.isFinite(opts.warnTimer)
    ? Math.max(0.9, opts.warnTimer)
    : FIREWORK_WARN_SEC;

  const fw = {
    id: (state.nextId = (state.nextId || 1) + 1),
    x: cx + relX,
    y: startY,
    vx: opts && Number.isFinite(opts.vx) ? opts.vx : (state.scrollSpeed || 140) - (state.rng ? state.rng.range(60, 120) : 90),
    vy: -310,
    warnTimer: warnSec,
    maxWarn: warnSec,
    launched: false,
    alive: true,
    radius: 18,
  };
  state.skyFireworks.push(fw);
  if (Array.isArray(state.events)) {
    state.events.push({ type: 'FIREWORK_WARN', id: fw.id, x: fw.x, y: fw.y, warnSec });
  }
  return fw;
}

/**
 * Step SKY_FIREWORK hazards: fuse countdown -> diagonal launch -> gift defuse OR sleigh startle.
 */
export function updateSkyFireworks(state, dt) {
  if (!state) return;
  if (!Array.isArray(state.skyFireworks)) state.skyFireworks = [];
  if (state.startleTimer > 0) state.startleTimer = Math.max(0, state.startleTimer - dt);
  if (state.mode !== 'PLAYING') return;

  // Periodic fair spawn after opening calm period
  state.fireworkCooldown = (state.fireworkCooldown ?? 14.0) - dt;
  const isSquall = Boolean(state.weatherEvent && state.weatherEvent.id === 'POLAR_SQUALL');
  const fwMult = getMapSpec(state.mapId).fireworkCadenceMult || 1.0;
  if (state.fireworkCooldown <= 0 && (state.elapsedSec || 0) >= (fwMult < 0.8 ? 10 : 16)) {
    const baseCd = isSquall ? 16.0 : (state.rng ? state.rng.range(11.0, 17.0) : 14.0);
    state.fireworkCooldown = baseCd * fwMult;
    spawnSkyFirework(state);
  }

  let w = 0;
  for (let i = 0; i < state.skyFireworks.length; i++) {
    const fw = state.skyFireworks[i];
    if (!fw || !fw.alive) continue;

    // 1. Check falling gift stomp/defuse on EITHER fuse OR launched rocket!
    let defused = false;
    if (Array.isArray(state.gifts)) {
      for (let gi = 0; gi < state.gifts.length; gi++) {
        const g = state.gifts[gi];
        if (!g || !g.alive) continue;
        if (Math.hypot(g.x - fw.x, g.y - fw.y) <= fw.radius + (g.radius || 12) + 14) {
          defused = true;
          g.alive = false;
          break;
        }
      }
    }

    if (defused) {
      fw.alive = false;
      const novaMult = Array.isArray(state.blessings) && state.blessings.includes('AURORA_BATTERY') ? 1.5 : 1.0;
      addNovaCharge(state, Math.round(FIREWORK_NOVA_REWARD * novaMult));
      // Counter-kill cracks lids across half the visible screen!
      const halfSpan = (state.viewW || 1280) * 0.5;
      let cracked = 0;
      if (Array.isArray(state.chimneys)) {
        for (let ci = 0; ci < state.chimneys.length; ci++) {
          const ch = state.chimneys[ci];
          if (!ch || ch.resolved || ch.lidBroken) continue;
          if ((ch.type === 'CLOSED_LID' || ch.type === 'ICE_SEALED') && Math.abs(ch.cx - fw.x) <= halfSpan) {
            ch.lidBroken = true;
            ch.type = 'STANDARD';
            ch.baseScore = 100;
            ch.rimForgiveness = 6;
            ch.glowTimer = 0.85;
            cracked += 1;
          }
        }
      }
      state.score = (state.score || 0) + 150;
      if (state.score > (state.bestScore || 0)) state.bestScore = state.score;
      state.hitstopTimer = Math.max(state.hitstopTimer || 0, 0.04);
      if (Array.isArray(state.events)) {
        state.events.push({ type: 'FIREWORK_DEFUSED', x: fw.x, y: fw.y, points: 150, cracked });
      }
      continue;
    }

    // 2. Fuse countdown -> launch
    if (!fw.launched) {
      fw.warnTimer -= dt;
      fw.x += (state.scrollSpeed || 140) * 0.2 * dt; // stay anchored gently over its roof during telegraph
      if (fw.warnTimer <= 0) {
        fw.launched = true;
      }
    } else {
      fw.x += fw.vx * dt;
      fw.y += fw.vy * dt;
      // Check sleigh graze collision (no life lost; breaks combo unless EMBER_SHIELD + 0.6s startle)
      const sx = state.sleigh.worldX;
      const sy = state.sleigh.y;
      const distToSleigh = Math.hypot(fw.x - sx, fw.y - sy);
      // M26 GRAZE micro-verb: near miss charges Nova + 30ms micro hitstop + startled scarf whip
      if (!fw.grazed && distToSleigh > 34 && distToSleigh <= 78) {
        fw.grazed = true;
        state.grazeFlashTimer = 0.35;
        state.startleTimer = Math.max(state.startleTimer || 0, 0.28);
        addNovaCharge(state, 15);
        state.score = (state.score || 0) + 45;
        if (state.score > (state.bestScore || 0)) state.bestScore = state.score;
        state.hitstopTimer = Math.max(state.hitstopTimer || 0, 0.030);
        if (Array.isArray(state.events)) {
          state.events.push({ type: 'GRAZE', x: (fw.x + sx) * 0.5, y: (fw.y + sy) * 0.5, novaGain: 15 });
        }
      }
      if (distToSleigh <= 34) {
        fw.alive = false;
        state.startleTimer = FIREWORK_STARTLE_SEC;
        let shielded = false;
        if ((state.blessingShield || 0) > 0) {
          state.blessingShield -= 1;
          shielded = true;
        } else {
          state.combo = 0;
        }
        if (Array.isArray(state.events)) {
          state.events.push({ type: 'FIREWORK_STARTLE', x: fw.x, y: fw.y, shielded });
        }
        continue;
      }
    }

    if (fw.y < -90 || fw.x < (state.camX || 0) - 240) {
      fw.alive = false;
      continue;
    }
    state.skyFireworks[w++] = fw;
  }
  state.skyFireworks.length = w;
}

/**
 * M28 Updraft Chimney thermal column cross-chemistry across all 3 core toys:
 *   - PARACHUTE: forcefully lifted upward for a second glide
 *   - CANDY_BOUNCE: taller curved arc
 *   - STANDARD_RED / HEAVY_GOLD: detonates column & melts 1 adjacent ICE_SEALED chimney
 */
export function applyUpdraftToGift(state, gift, chimney, dt = 1 / 60) {
  if (!state || !gift || !chimney || !chimney.isUpdraft) return { hit: false, kind: 'NONE' };
  const inX = Math.abs(gift.x - chimney.cx) <= 44;
  const inY = gift.y <= chimney.topY + 18 && gift.y >= chimney.topY - 290;
  if (!inX || !inY) return { hit: false, kind: 'NONE' };

  if (gift.type === 'PARACHUTE') {
    gift.vy = Math.min(gift.vy, -195);
    gift.vx += 24 * dt;
    gift.updraftBoosted = true;
    return { hit: true, kind: 'PARACHUTE_LIFT' };
  }
  if (gift.type === 'CANDY_BOUNCE') {
    gift.vy -= 520 * dt;
    gift.vx += 52 * dt;
    gift.updraftBoosted = true;
    return { hit: true, kind: 'CANDY_ARC' };
  }
  if ((gift.type === 'STANDARD_RED' || gift.type === 'HEAVY_GOLD') && !chimney.updraftPopped && gift.y >= chimney.topY - 72) {
    chimney.updraftPopped = true;
    const melted = crackAdjacentLid(state, chimney, 420);
    if (Array.isArray(state.events)) {
      state.events.push({ type: 'UPDRAFT_BURST', x: chimney.cx, y: chimney.topY, melted: Boolean(melted) });
    }
    return { hit: true, kind: 'UPDRAFT_BURST', melted: Boolean(melted) };
  }
  return { hit: false, kind: 'NONE' };
}
