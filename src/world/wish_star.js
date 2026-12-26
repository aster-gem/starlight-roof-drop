/**
 * src/world/wish_star.js — Pure deterministic catchable "Wish Star" shooting star.
 * Zero DOM/Canvas/Audio/Math.random coupling; safe in headless Node.
 */

import { CONSTANTS, clamp } from '../core.js';

export const WISH_STAR_Y_MIN = 175;
export const WISH_STAR_Y_MAX = 240;
export const WISH_STAR_HIT_RADIUS = 38;
export const WISH_STAR_BONUS_SCORE = 250;

export function spawnWishStar(state, opts = null) {
  const viewW = state.viewW || 1280;
  const fromLeft = opts && typeof opts.fromLeft === 'boolean'
    ? opts.fromLeft
    : ((state.waveCycle || 0) % 2 === 0);
  const startY = opts && Number.isFinite(opts.y)
    ? clamp(opts.y, WISH_STAR_Y_MIN, WISH_STAR_Y_MAX)
    : (WISH_STAR_Y_MIN + ((state.rng ? state.rng.next() : 0.45) * (WISH_STAR_Y_MAX - WISH_STAR_Y_MIN)));
  const startX = opts && Number.isFinite(opts.screenX)
    ? opts.screenX
    : (fromLeft ? -36 : viewW + 36);
  const vx = opts && Number.isFinite(opts.vx)
    ? opts.vx
    : (fromLeft ? (viewW < 600 ? 115 : 165) : (viewW < 600 ? -115 : -165));

  const star = {
    screenX: startX,
    y: startY,
    baseY: startY,
    vx,
    phase: 0,
    life: 11.0,
    maxLife: 11.0,
    caught: false,
    trail: [],
  };
  state.wishStar = star;
  return star;
}

export function updateWishStar(state, dt) {
  if (!state || state.mode !== 'PLAYING') return;

  // Spawn once per wave once comfortably inside the wave
  const waveKey = `${state.waveCycle || 0}:${state.waveId || 'QUIET_VILLAGE'}`;
  if (!state.wishStar && state.wishStarWaveKey !== waveKey && (state.elapsedSec || 0) >= 2.5) {
    state.wishStarWaveKey = waveKey;
    spawnWishStar(state);
  }

  const ws = state.wishStar;
  if (!ws || ws.caught) return;

  const viewW = state.viewW || 1280;
  ws.phase += dt * 1.45;
  ws.screenX += ws.vx * dt;
  ws.y = clamp(ws.baseY + Math.sin(ws.phase) * 18, WISH_STAR_Y_MIN - 10, WISH_STAR_Y_MAX + 10);
  ws.life -= dt;

  ws.trail.unshift({ x: ws.screenX, y: ws.y });
  if (ws.trail.length > 18) ws.trail.length = 18;

  // Generous collision check against falling gifts AND bouncing echo gifts
  let hit = false;
  if (Array.isArray(state.gifts)) {
    for (let i = 0; i < state.gifts.length; i++) {
      const g = state.gifts[i];
      if (!g || !g.alive) continue;
      const gScreenX = g.x - (state.camX || 0);
      if (Math.hypot(gScreenX - ws.screenX, g.y - ws.y) <= WISH_STAR_HIT_RADIUS + (g.radius || 10)) {
        hit = true;
        break;
      }
    }
  }
  if (!hit && Array.isArray(state.echoGifts)) {
    for (let i = 0; i < state.echoGifts.length; i++) {
      const eg = state.echoGifts[i];
      if (!eg) continue;
      if (Math.hypot(eg.screenX - ws.screenX, eg.y - ws.y) <= WISH_STAR_HIT_RADIUS + 14) {
        hit = true;
        break;
      }
    }
  }

  if (hit) {
    ws.caught = true;
    const maxLives = CONSTANTS.MAX_LIVES || 3;
    const lifeGranted = (state.lives || 0) < maxLives;
    let bonusPoints = 0;
    if (lifeGranted) {
      state.lives += 1;
    } else {
      bonusPoints = WISH_STAR_BONUS_SCORE;
      state.score = (state.score || 0) + bonusPoints;
      if (state.score > (state.bestScore || 0)) state.bestScore = state.score;
    }
    // Instant STAR_ORNAMENT pickup reward!
    state.nextGiftType = 'STAR_ORNAMENT';

    if (Array.isArray(state.events)) {
      state.events.push({
        type: 'WISH_STAR_CAUGHT',
        screenX: ws.screenX,
        y: ws.y,
        lifeGranted,
        bonusPoints,
      });
    }
    state.wishStar = null;
    return;
  }

  if (ws.life <= 0 || ws.screenX < -120 || ws.screenX > viewW + 120) {
    state.wishStar = null;
  }
}
