import { spawnSkyFirework, updateSkyFireworks } from './hazards.js';
import { startBlessingDraft, applyBlessing, pickBlessingByIndex, stepBlessingDraft, hasBlessing, BLESSINGS, MISCHIEF_PACTS, applyMischiefPact } from './blessings.js';
import { MAPS, MAP_ORDER, DEFAULT_MAP_ID, getMapSpec, applyMapRules } from './maps.js';
import { startBelltowerBoss, hitBelltower, stepBelltowerBoss, isPendulumInWindow, checkPendulumGraze } from './belltower.js';
import { startExpressMode, resolveExpressOrder, stepExpressMode, getExpressMultiplier } from './express_mode.js';
import { AIM_DEADZONE, computeSlingshotLaunch, predictSlingshotArc, triggerBulletCam, stepBulletCam } from './slingshot.js';
import { PUZZLE_LEVELS, computePuzzleStars, loadPuzzleLevel, rewindPuzzleLevel, consumePuzzleAmmo, checkPuzzleStatus } from './puzzle.js';
import { spawnCrownChimney, handleCrownHit, stepCrownChimney, triggerRelaySaveBell, ringRelaySaveBell, stepRelaySaveBell, applyMischiefSquall } from './coop_events.js';
/**
 * src/world/index.js — Pure simulation entry point & re-exports
 * Zero DOM, Canvas, Audio, or Math.random.
 */

import {
  CONSTANTS,
  clamp,
  computeScrollSpeed,
  stepScarf,
} from '../core.js';
import {
  ensureWorldAhead,
  spawnLanternIfRoom,
  getRoofTopYAt,
  getMinChimneyGap,
  validateGeneratorFairness,
} from './generator.js';
import { spawnWishStar, updateWishStar } from './wish_star.js';
import {
  predictDropImpact,
  predictCameraArcPoints,
  updateGiftsAndCollisions,
  updateDebris,
  spawnEchoGift,
  updateEchoGifts,
  loseLife,
} from './physics.js';
import {
  updateWindAndWaves,
  updateInputAndForge,
  chargeStarBridge,
  triggerAuroraNova,
  enterEndlessMode,
  rollWeatherEvent,
} from './waves.js';

function pushEvent(state, type, payload = null) {
  state.events.push(payload ? { type, ...payload } : { type });
}

function handleChimneyMiss(state, chimney) {
  if (state.mode !== 'PLAYING') return;
  if (chimney.type === 'CLOSED_LID' || chimney.lidBroken) return;
  if (chimney.type === 'GOLDEN_WISH') {
    state.combo = 0;
    pushEvent(state, 'GIFT_MISSED', { x: chimney.cx, y: chimney.topY, isGolden: true });
    return;
  }
  state.combo = 0;
  state.consecutiveMisses += 1;
  pushEvent(state, 'GIFT_MISSED', { x: chimney.cx, y: chimney.topY, isGolden: false });
  if (state.consecutiveMisses >= CONSTANTS.MAX_CONSECUTIVE_MISSES) {
    state.consecutiveMisses = 0;
    loseLife(state, chimney.cx, chimney.topY, 'MISS_STREAK');
  }
}

function pruneBehind(state) {
  const cullX = state.camX - 320;
  let w = 0;
  for (let i = 0; i < state.houses.length; i++) {
    if (state.houses[i].x + state.houses[i].w >= cullX) {
      state.houses[w++] = state.houses[i];
    }
  }
  state.houses.length = w;

  w = 0;
  for (let i = 0; i < state.chimneys.length; i++) {
    const c = state.chimneys[i];
    if (!c.resolved && !c.missed && c.cx + c.outerW * 0.5 < state.camX - 24) {
      c.missed = true;
      handleChimneyMiss(state, c);
    }
    if (c.cx + c.outerW >= cullX) {
      state.chimneys[w++] = c;
    }
  }
  state.chimneys.length = w;

  if (Array.isArray(state.lanterns)) {
    w = 0;
    for (let i = 0; i < state.lanterns.length; i++) {
      // Missing a lantern or bell NEVER breaks combo or costs a life
      if (state.lanterns[i].x >= cullX - 80) {
        state.lanterns[w++] = state.lanterns[i];
      }
    }
    state.lanterns.length = w;
  }
}

export function stepSimulation(state, input, dt) {
  state.events.length = 0;
  const safeDt = clamp(Number.isFinite(dt) ? dt : CONSTANTS.FIXED_DT, 0, CONSTANTS.MAX_FRAME_DT);
  if (safeDt <= 0) return state.events;

  if (state.mode === 'PAUSED' || state.mode === 'GAME_OVER') {
    return state.events;
  }

  if (state.hitstopTimer > 0) {
    state.hitstopTimer = Math.max(0, state.hitstopTimer - safeDt);
    return state.events;
  }

  state.sleigh.tuckPulse = Math.max(0, state.sleigh.tuckPulse - safeDt * 6.5);
  state.sleigh.recoilPulse = Math.max(0, state.sleigh.recoilPulse - safeDt * 5.0);

  if (state.auroraNovaTimer > 0) {
    state.auroraNovaTimer = Math.max(0, state.auroraNovaTimer - safeDt);
  }

  for (let i = 0; i < state.chimneys.length; i++) {
    const c = state.chimneys[i];
    if (c.glowTimer > 0) c.glowTimer = Math.max(0, c.glowTimer - safeDt);
    if (c.bounceTimer > 0) c.bounceTimer = Math.max(0, c.bounceTimer - safeDt);
    if (c.goldenChainTimer > 0) c.goldenChainTimer = Math.max(0, c.goldenChainTimer - safeDt);
    if (c.auroraOpened && !c.resolved) {
      if (c.auroraTimer > 0) {
        c.auroraTimer = Math.max(0, c.auroraTimer - safeDt);
      }
      if (c.auroraTimer <= 0) {
        let giftOverhead = false;
        const guardHalf = c.openW * 0.5 + 20;
        for (let gi = 0; gi < state.gifts.length; gi++) {
          const g = state.gifts[gi];
          if (g.alive && g.y <= c.topY + 10 && Math.abs(g.x - c.cx) <= guardHalf) {
            giftOverhead = true;
            break;
          }
        }
        if (!giftOverhead) {
          c.auroraOpened = false;
          c.type = 'CLOSED_LID';
          c.lidBroken = false;
          c.baseScore = 0;
          c.rimForgiveness = 0;
        }
      }
    }
    c.urgencyPhase += safeDt * 4.2;
  }

  if (Array.isArray(state.lanterns)) {
    for (let i = 0; i < state.lanterns.length; i++) {
      const l = state.lanterns[i];
      l.phase += safeDt * (l.type === 'WISHING_BELL' ? 2.4 : 1.7);
      const bob = Math.sin(l.phase) * (l.type === 'WISHING_BELL' ? 4 : 7);
      l.y = clamp(l.baseY + bob, CONSTANTS.LANTERN_MIN_Y, CONSTANTS.LANTERN_MAX_Y);
      const windSway = l.type === 'WISHING_BELL' ? clamp(state.windAccel / 240, -0.35, 0.35) : clamp(state.windAccel / 480, -0.16, 0.16);
      l.swayAngle = windSway + Math.sin(l.phase * 1.3) * (l.ringTimer > 0 ? 0.28 : 0.08);
      if (l.ringTimer > 0) l.ringTimer = Math.max(0, l.ringTimer - safeDt);
    }
  }

  state.prevCamX = state.camX;
  state.sleigh.prevScreenX = state.sleigh.screenX;
  state.sleigh.prevY = state.sleigh.y;

  if (state.mode === 'TITLE') {
    state.titleTime += safeDt;
    state.scrollSpeed = 115;
    state.camX += state.scrollSpeed * safeDt;
    // M25: Lower desktop title sleigh cruise cleanly below 「星芒雪夜」 and frame right over village
    const homeX = state.viewportMode === 'portrait'
      ? CONSTANTS.SLEIGH_HOME_PORTRAIT
      : Math.max(CONSTANTS.SLEIGH_HOME_DESKTOP, (Number.isFinite(state.viewW) && state.viewW > 0 ? state.viewW : 1280) * 0.66);
    state.sleigh.screenX = homeX + Math.sin(state.titleTime * 0.65) * 38;
    state.sleigh.worldX = state.camX + state.sleigh.screenX;
    const titleBaseY = state.viewportMode === 'portrait' ? 285 : 228;
    state.sleigh.y = titleBaseY + Math.sin(state.titleTime * Math.PI * 2 * CONSTANTS.SLEIGH_BOB_HZ) * CONSTANTS.SLEIGH_BOB_AMP;
    state.sleigh.vx = Math.cos(state.titleTime * 0.65) * 24;
    state.sleigh.tilt = clamp(state.sleigh.vx * 0.0014, -0.15, 0.15);
    ensureWorldAhead(state);
    pruneBehind(state);
    stepScarf(state.scarf, state.sleigh.screenX - 10, state.sleigh.y + 4, 18, state.sleigh.vx, safeDt, state.scrollSpeed);
    return state.events;
  }

  state.elapsedSec += safeDt;
  state.scrollSpeed = computeScrollSpeed(state.elapsedSec, state.viewportMode) * (getMapSpec(state.mapId).scrollSpeedMult || 1);
  state.camX += state.scrollSpeed * safeDt;

  const moveX = clamp(input && Number.isFinite(input.moveX) ? input.moveX : 0, -1, 1);
  if (Math.abs(moveX) > 0.01) {
    state.sleigh.vx += moveX * CONSTANTS.SLEIGH_ACCEL * safeDt;
  } else {
    state.sleigh.vx *= Math.exp(-CONSTANTS.SLEIGH_DRAG * safeDt);
    if (Math.abs(state.sleigh.vx) < 2) state.sleigh.vx = 0;
  }
  state.sleigh.vx = clamp(state.sleigh.vx, -CONSTANTS.SLEIGH_MAX_VX, CONSTANTS.SLEIGH_MAX_VX);

  const minX = CONSTANTS.SLEIGH_MIN_X;
  const maxX = Math.max(minX + 120, state.viewW - CONSTANTS.SLEIGH_RIGHT_MARGIN);
  state.sleigh.screenX = clamp(state.sleigh.screenX + state.sleigh.vx * safeDt, minX, maxX);
  if ((state.sleigh.screenX === minX && state.sleigh.vx < 0) || (state.sleigh.screenX === maxX && state.sleigh.vx > 0)) {
    state.sleigh.vx = 0;
  }

  state.sleigh.worldX = state.camX + state.sleigh.screenX;
  state.sleigh.y = CONSTANTS.SLEIGH_Y + Math.sin(state.elapsedSec * Math.PI * 2 * CONSTANTS.SLEIGH_BOB_HZ) * CONSTANTS.SLEIGH_BOB_AMP;
  state.sleigh.tilt = clamp(state.sleigh.vx / CONSTANTS.SLEIGH_MAX_VX * 0.18 + state.sleigh.tuckPulse * 0.08, -0.22, 0.25);

  updateWindAndWaves(state, safeDt);
  ensureWorldAhead(state);
  updateInputAndForge(state, input, safeDt);
  updateGiftsAndCollisions(state, safeDt);
  updateDebris(state, safeDt);
  updateEchoGifts(state, safeDt, (amt) => chargeStarBridge(state, amt));
  if (state.diveIntroTimer > 0) state.diveIntroTimer = Math.max(0, state.diveIntroTimer - safeDt);
  updateWishStar(state, safeDt);
  updateSkyFireworks(state, safeDt);
  stepCrownChimney(state, safeDt);
  stepRelaySaveBell(state, safeDt);
  if (state.grazeFlashTimer > 0) state.grazeFlashTimer = Math.max(0, state.grazeFlashTimer - safeDt);
  if (Array.isArray(state.houses)) {
    for (let hi = 0; hi < state.houses.length; hi++) {
      if (state.houses[hi] && state.houses[hi].hearthPopTimer > 0) {
        state.houses[hi].hearthPopTimer = Math.max(0, state.houses[hi].hearthPopTimer - safeDt);
      }
    }
  }
  if ((state.waveCycle || 0) >= 2 && !state.belltower && !state.dawnBellringer && !state.dawnComplete) {
    startBelltowerBoss(state);
  }
  if (state.camZoomTimer > 0) state.camZoomTimer = Math.max(0, state.camZoomTimer - safeDt);
  if (state.reindeerEchoTimer > 0) state.reindeerEchoTimer = Math.max(0, state.reindeerEchoTimer - safeDt);
  stepBelltowerBoss(state, safeDt);
  stepBulletCam(state, safeDt);
  stepExpressMode(state, safeDt);
  if (state.puzzle && state.puzzle.rewindFlash > 0) state.puzzle.rewindFlash = Math.max(0, state.puzzle.rewindFlash - safeDt);
  pruneBehind(state);

  stepScarf(
    state.scarf,
    state.sleigh.screenX - 10,
    state.sleigh.y + 4,
    state.windAccel,
    state.sleigh.vx,
    safeDt,
    state.scrollSpeed,
    Boolean(state.weatherEvent && state.weatherEvent.id === 'POLAR_SQUALL')
  );

  return state.events;
}

export {
  ensureWorldAhead,
  spawnLanternIfRoom,
  getRoofTopYAt,
  getMinChimneyGap,
  validateGeneratorFairness,
  predictDropImpact,
  predictCameraArcPoints,
  chargeStarBridge,
  triggerAuroraNova,
  enterEndlessMode,
  rollWeatherEvent,
  spawnEchoGift,
  updateEchoGifts,
  spawnWishStar,
  updateWishStar,
  spawnSkyFirework,
  updateSkyFireworks,
  startBlessingDraft,
  applyBlessing,
  pickBlessingByIndex,
  stepBlessingDraft,
  hasBlessing,
  BLESSINGS,
};

export { MAPS, MAP_ORDER, DEFAULT_MAP_ID, getMapSpec, applyMapRules, spawnCrownChimney, handleCrownHit, stepCrownChimney, triggerRelaySaveBell, ringRelaySaveBell, stepRelaySaveBell, applyMischiefSquall };

export { startBelltowerBoss, hitBelltower, stepBelltowerBoss, isPendulumInWindow };

export { checkPendulumGraze, startExpressMode, resolveExpressOrder, stepExpressMode, getExpressMultiplier };

export { MISCHIEF_PACTS, applyMischiefPact };

export { AIM_DEADZONE, computeSlingshotLaunch, predictSlingshotArc, triggerBulletCam, stepBulletCam, PUZZLE_LEVELS, computePuzzleStars, loadPuzzleLevel, rewindPuzzleLevel, consumePuzzleAmmo, checkPuzzleStatus };
