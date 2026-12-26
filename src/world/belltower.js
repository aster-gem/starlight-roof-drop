/**
 * src/world/belltower.js — M26 25-second "Midnight Belltower" Finale Boss Fight.
 *   Phase 1 (SHIELD): 2 ice-crystal guard shields block the main clapper.
 *                     Break with HEAVY_GOLD / CHARGE_DROP / CANDY_BOUNCE bank shots.
 *   Phase 2 (PENDULUM): Golden pendulum swings past the lit center ring.
 *                       Ring all 3 midnight chimes on beat!
 *   Victory: Full-screen dawn burst, town-wide fireworks, "黎明敲钟人" gold postcard seal.
 * Pure headless module (zero DOM, Canvas, Audio, or Math.random).
 */

import { addNovaCharge } from '../core.js';

export const BELLTOWER_DURATION_SEC = 25.0;
export const BELLTOWER_CHIMES_NEEDED = 3;
export const BELLTOWER_PENDULUM_HIT_WINDOW = 0.30; // radians from center (0)

export function startBelltowerBoss(state) {
  if (!state) return null;
  const cx = (state.camX || 0) + (state.viewW || 1280) * 0.56;
  state.belltower = {
    active: true,
    phase: 'SHIELD', // 'SHIELD' | 'PENDULUM' | 'VICTORY' | 'FAILED'
    timer: BELLTOWER_DURATION_SEC,
    duration: BELLTOWER_DURATION_SEC,
    shieldsLeft: 2,
    maxShields: 2,
    chimesRung: 0,
    chimesNeeded: BELLTOWER_CHIMES_NEEDED,
    pendulumPhase: 0,
    pendulumAngle: 0,
    worldX: cx,
    topY: 280,
    ringFlash: 0,
    hitCooldown: 0,
  };
  if (Array.isArray(state.events)) {
    state.events.push({ type: 'BELLTOWER_START', phase: 'SHIELD', duration: BELLTOWER_DURATION_SEC });
  }
  return state.belltower;
}

export function isPendulumInWindow(bt) {
  if (!bt || bt.phase !== 'PENDULUM') return false;
  return Math.abs(bt.pendulumAngle || 0) <= BELLTOWER_PENDULUM_HIT_WINDOW;
}

/**
 * Attempt a direct hit on the Belltower (shield shatter in Phase 1, chime ring in Phase 2).
 */
export function hitBelltower(state, giftType = 'HEAVY_GOLD', opts = null) {
  const bt = state && state.belltower;
  if (!bt || !bt.active) return { hit: false, kind: 'INACTIVE' };
  if (bt.hitCooldown > 0) return { hit: false, kind: 'COOLDOWN' };

  const forceHit = Boolean(opts && opts.forceTiming);
  if (bt.phase === 'SHIELD') {
    const canBreak = giftType === 'HEAVY_GOLD'
      || giftType === 'CANDY_BOUNCE'
      || Boolean(opts && (opts.chargeDrop || opts.bankShot || forceHit));
    if (!canBreak) {
      return { hit: false, kind: 'BOUNCED_OFF_SHIELD' };
    }
    bt.shieldsLeft = Math.max(0, bt.shieldsLeft - 1);
    bt.hitCooldown = 0.18;
    bt.ringFlash = 0.55;
    state.score = (state.score || 0) + 180;
    if (state.score > (state.bestScore || 0)) state.bestScore = state.score;
    state.hitstopTimer = Math.max(state.hitstopTimer || 0, 0.045);
    if (Array.isArray(state.events)) {
      state.events.push({ type: 'BELLTOWER_SHIELD_BREAK', shieldsLeft: bt.shieldsLeft, x: bt.worldX, y: bt.topY + 90 });
    }
    if (bt.shieldsLeft <= 0) {
      bt.phase = 'PENDULUM';
      bt.pendulumPhase = 0;
      bt.pendulumAngle = 0;
      if (Array.isArray(state.events)) {
        state.events.push({ type: 'BELLTOWER_PHASE2', x: bt.worldX, y: bt.topY });
      }
    }
    return { hit: true, kind: 'SHIELD_BREAK', shieldsLeft: bt.shieldsLeft };
  }

  if (bt.phase === 'PENDULUM') {
    if (!forceHit && !isPendulumInWindow(bt)) {
      return { hit: false, kind: 'OFF_BEAT' };
    }
    bt.chimesRung += 1;
    bt.hitCooldown = 0.25;
    bt.ringFlash = 1.0;
    state.score = (state.score || 0) + 320 * bt.chimesRung;
    if (state.score > (state.bestScore || 0)) state.bestScore = state.score;
    addNovaCharge(state, 30);
    state.hitstopTimer = Math.max(state.hitstopTimer || 0, 0.055);
    state.camZoomTimer = 0.28; // M27: 1.04x cinematic push-in zoom
    if (Array.isArray(state.houses)) {
      for (let hi = 0; hi < state.houses.length; hi++) {
        if (state.houses[hi]) state.houses[hi].hearthPopTimer = 0.95;
      }
    }
    if (Array.isArray(state.events)) {
      state.events.push({
        type: 'BELLTOWER_CHIME',
        chimeIndex: bt.chimesRung,
        chimesNeeded: bt.chimesNeeded,
        x: bt.worldX,
        y: bt.topY,
      });
    }
    if (bt.chimesRung >= bt.chimesNeeded) {
      bt.phase = 'VICTORY';
      bt.active = false;
      state.dawnBellringer = true;
      state.dawnProgress = Math.max(state.dawnProgress || 0, 0.92);
      state.starBridgeArcTimer = Math.max(state.starBridgeArcTimer || 0, 2.8);
      if (Array.isArray(state.events)) {
        state.events.push({ type: 'BELLTOWER_VICTORY', score: state.score, x: bt.worldX, y: bt.topY });
      }
      return { hit: true, kind: 'VICTORY', chimesRung: bt.chimesRung };
    }
    return { hit: true, kind: 'CHIME', chimesRung: bt.chimesRung };
  }

  return { hit: false, kind: 'DONE' };
}

export function stepBelltowerBoss(state, dt) {
  const bt = state && state.belltower;
  if (!bt || !bt.active) return;

  if (bt.ringFlash > 0) bt.ringFlash = Math.max(0, bt.ringFlash - dt * 2.1);
  if (bt.hitCooldown > 0) bt.hitCooldown = Math.max(0, bt.hitCooldown - dt);
  if (bt.grazeCooldown > 0) bt.grazeCooldown = Math.max(0, bt.grazeCooldown - dt);

  // Keep tower anchored comfortably in the right-center horizon view
  bt.worldX = (state.camX || 0) + (state.viewW || 1280) * 0.56;
  bt.timer = Math.max(0, bt.timer - dt);

  if (bt.phase === 'PENDULUM') {
    bt.pendulumPhase += dt * 2.45;
    bt.pendulumAngle = Math.sin(bt.pendulumPhase) * 0.92;
  }

  // Check falling gifts hitting tower body / bell target zone
  if (Array.isArray(state.gifts) && bt.hitCooldown <= 0) {
    for (let i = 0; i < state.gifts.length; i++) {
      const g = state.gifts[i];
      if (!g || !g.alive) continue;
      const dist = Math.hypot(g.x - bt.worldX, g.y - (bt.topY + 95));
      if (dist <= 92) {
        const res = hitBelltower(state, g.type, { chargeDrop: g.chargeDrop, bankShot: g.bankShot });
        if (res.hit) {
          g.alive = false;
          break;
        }
      }
    }
  }

  if (bt.timer <= 0 && bt.active) {
    bt.active = false;
    bt.phase = 'FAILED';
    if (Array.isArray(state.events)) {
      state.events.push({ type: 'BELLTOWER_TIMEOUT' });
    }
  }
}

/**
 * M27 High-skill micro-verb: Graze near the swinging golden pendulum for +25% Nova & sparks!
 */
export function checkPendulumGraze(state, x, y) {
  const bt = state && state.belltower;
  if (!bt || !bt.active || bt.phase !== 'PENDULUM') return false;
  if ((bt.grazeCooldown || 0) > 0) return false;
  const px = bt.worldX + Math.sin(bt.pendulumAngle || 0) * 76;
  const py = bt.topY + 135 + Math.cos(bt.pendulumAngle || 0) * 95;
  const dist = Math.hypot(x - px, y - py);
  if (dist > 14 && dist <= 74) {
    bt.grazeCooldown = 0.9;
    state.grazeFlashTimer = 0.40;
    addNovaCharge(state, 25);
    state.score = (state.score || 0) + 80;
    if (state.score > (state.bestScore || 0)) state.bestScore = state.score;
    state.hitstopTimer = Math.max(state.hitstopTimer || 0, 0.030);
    if (Array.isArray(state.events)) {
      state.events.push({ type: 'PENDULUM_GRAZE', x: px, y: py, novaGain: 25 });
    }
    return true;
  }
  return false;
}
