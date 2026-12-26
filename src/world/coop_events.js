/**
 * src/world/coop_events.js — M25 True 2-player Co-op & Versus interactions:
 *   1. Shared Crown Chimney (2s double-hit window -> "双星合击" shared ×3 mult;
 *      in versus mode, first claimant triggers a 4s prank mischief squall on peer)
 *   2. Relay Save Star Bell (3s sky rescue bell when partner is about to lose a life;
 *      ringing saves partner and lights up a full-screen Star-Bridge arc)
 * Pure headless module (zero DOM, Canvas, Audio, or Math.random).
 */

import { CONSTANTS, addNovaCharge } from '../core.js';

export const CROWN_COOP_WINDOW_SEC = 2.0;
export const CROWN_SHARED_MULT = 3;
export const CROWN_SHARED_MULT_SEC = 6.0;
export const MISCHIEF_SQUALL_SEC = 4.0;
export const RELAY_BELL_WINDOW_SEC = 3.0;
export const RELAY_SAVE_SCORE = 180;
export const STAR_BRIDGE_ARC_SEC = 2.2;

/**
 * Mark an upcoming unresolved chimney as the Shared Crown Chimney.
 */
export function spawnCrownChimney(state, opts = null) {
  if (!state || !Array.isArray(state.chimneys) || state.chimneys.length === 0) return null;
  let target = null;
  if (opts && opts.chimneyId != null) {
    target = state.chimneys.find((c) => c && c.id === opts.chimneyId && !c.resolved) || null;
  }
  if (!target) {
    const minX = (state.camX || 0) + 180;
    const maxX = (state.camX || 0) + (state.viewW || 1280) + 260;
    target = state.chimneys.find((c) => c && !c.resolved && c.cx >= minX && c.cx <= maxX)
      || state.chimneys.find((c) => c && !c.resolved)
      || null;
  }
  if (!target) return null;

  target.isCrown = true;
  target.lidBroken = true;
  if (target.type === 'CLOSED_LID' || target.type === 'ICE_SEALED') {
    target.type = 'GOLDEN_WISH';
    target.baseScore = 250;
  }
  target.glowTimer = 1.6;
  state.crownEvent = {
    chimneyId: target.id,
    windowTimer: CROWN_COOP_WINDOW_SEC,
    firstBy: null, // 'self' | 'peer'
    resolved: false,
  };
  if (Array.isArray(state.events)) {
    state.events.push({ type: 'CROWN_SPAWN', chimneyId: target.id, x: target.cx, y: target.topY });
  }
  return target;
}

/**
 * Register a hit on the Shared Crown Chimney by 'self' or 'peer'.
 * - Co-op: both players within 2s window -> "双星合击" shared ×3 multiplier!
 * - Versus: first hit sends a prank mischief squall to the opponent!
 */
export function handleCrownHit(state, by = 'self', { coopMode = true, isVersus = false } = {}) {
  if (!state || !state.crownEvent || state.crownEvent.resolved) {
    return { triggered: false, kind: 'NONE' };
  }
  const ev = state.crownEvent;

  // Versus mode: first claimant immediately fires a prank squall at the rival
  if (isVersus) {
    ev.resolved = true;
    ev.firstBy = by;
    state.score = (state.score || 0) + (by === 'self' ? 220 : 0);
    if (by === 'peer') {
      applyMischiefSquall(state, MISCHIEF_SQUALL_SEC);
    }
    if (Array.isArray(state.events)) {
      state.events.push({ type: 'CROWN_VERSUS_CLAIM', by, prankSent: by === 'self', prankReceived: by === 'peer' });
    }
    return { triggered: true, kind: 'VERSUS_PRANK', by };
  }

  // Co-op mode: first hit starts the 2s double-star window; second distinct player triggers ×3!
  if (!ev.firstBy) {
    ev.firstBy = by;
    ev.windowTimer = CROWN_COOP_WINDOW_SEC;
    if (Array.isArray(state.events)) {
      state.events.push({ type: 'CROWN_FIRST_HIT', by, windowSec: CROWN_COOP_WINDOW_SEC });
    }
    return { triggered: false, kind: 'WAITING_PARTNER', by };
  }

  if (coopMode && ev.firstBy !== by && ev.windowTimer > 0) {
    ev.resolved = true;
    state.crownSharedMultTimer = CROWN_SHARED_MULT_SEC;
    state.starBridgeArcTimer = Math.max(state.starBridgeArcTimer || 0, STAR_BRIDGE_ARC_SEC);
    state.score = (state.score || 0) + 300;
    if (state.score > (state.bestScore || 0)) state.bestScore = state.score;
    addNovaCharge(state, 25);
    if (Array.isArray(state.events)) {
      state.events.push({ type: 'DOUBLE_STAR_COMBO', mult: CROWN_SHARED_MULT, duration: CROWN_SHARED_MULT_SEC });
    }
    return { triggered: true, kind: 'DOUBLE_STAR_COMBO', mult: CROWN_SHARED_MULT };
  }

  return { triggered: false, kind: 'SAME_PLAYER' };
}

export function applyMischiefSquall(state, duration = MISCHIEF_SQUALL_SEC) {
  if (!state) return;
  state.mischiefSquallTimer = Math.max(state.mischiefSquallTimer || 0, duration);
  const dir = state.rng && state.rng.next() < 0.5 ? -1 : 1;
  state.windDir = dir;
  state.windTarget = dir * 168;
  state.windTelegraphTimer = 0;
  if (Array.isArray(state.events)) {
    state.events.push({ type: 'MISCHIEF_SQUALL', duration, dir });
  }
}

export function stepCrownChimney(state, dt) {
  if (!state) return;
  if (state.crownSharedMultTimer > 0) {
    state.crownSharedMultTimer = Math.max(0, state.crownSharedMultTimer - dt);
  }
  if (state.mischiefSquallTimer > 0) {
    state.mischiefSquallTimer = Math.max(0, state.mischiefSquallTimer - dt);
  }
  if (state.starBridgeArcTimer > 0) {
    state.starBridgeArcTimer = Math.max(0, state.starBridgeArcTimer - dt);
  }
  const ev = state.crownEvent;
  if (ev && !ev.resolved && ev.firstBy) {
    ev.windowTimer = Math.max(0, ev.windowTimer - dt);
    if (ev.windowTimer <= 0) {
      ev.resolved = true;
      if (Array.isArray(state.events)) {
        state.events.push({ type: 'CROWN_WINDOW_EXPIRED' });
      }
    }
  }
}

/**
 * Spawn a 3s Rescue Star Bell in our sky when partner is about to lose a life.
 */
export function triggerRelaySaveBell(state, opts = null) {
  if (!state) return null;
  const vw = state.viewW || 1280;
  const cx = state.camX || 0;
  const worldX = opts && Number.isFinite(opts.x) ? opts.x : cx + vw * 0.55;
  const y = opts && Number.isFinite(opts.y) ? opts.y : 250;
  state.relayBell = {
    active: true,
    x: worldX,
    y,
    radius: 32,
    timer: RELAY_BELL_WINDOW_SEC,
    duration: RELAY_BELL_WINDOW_SEC,
    saved: false,
  };
  if (Array.isArray(state.events)) {
    state.events.push({ type: 'RELAY_BELL_APPEAR', x: worldX, y, duration: RELAY_BELL_WINDOW_SEC });
  }
  return state.relayBell;
}

/**
 * Ring the Relay Save Star Bell -> saves teammate + triggers full-screen Star-Bridge light arc!
 */
export function ringRelaySaveBell(state) {
  if (!state || !state.relayBell || !state.relayBell.active) return false;
  const rb = state.relayBell;
  rb.active = false;
  rb.saved = true;
  state.starBridgeArcTimer = STAR_BRIDGE_ARC_SEC;
  state.score = (state.score || 0) + RELAY_SAVE_SCORE;
  if (state.score > (state.bestScore || 0)) state.bestScore = state.score;
  addNovaCharge(state, 20);
  if (Array.isArray(state.events)) {
    state.events.push({
      type: 'RELAY_SAVE_TRIGGERED',
      x: rb.x,
      y: rb.y,
      score: RELAY_SAVE_SCORE,
      arcDuration: STAR_BRIDGE_ARC_SEC,
    });
  }
  return true;
}

export function stepRelaySaveBell(state, dt) {
  if (!state || !state.relayBell || !state.relayBell.active) return false;
  const rb = state.relayBell;
  rb.timer = Math.max(0, rb.timer - dt);
  // Check falling gift hit
  if (Array.isArray(state.gifts)) {
    for (let i = 0; i < state.gifts.length; i++) {
      const g = state.gifts[i];
      if (!g || !g.alive) continue;
      if (Math.hypot(g.x - rb.x, g.y - rb.y) <= rb.radius + (g.radius || 12) + 10) {
        return ringRelaySaveBell(state);
      }
    }
  }
  if (rb.timer <= 0) {
    rb.active = false;
    if (Array.isArray(state.events)) {
      state.events.push({ type: 'RELAY_BELL_EXPIRED' });
    }
  }
  return false;
}
