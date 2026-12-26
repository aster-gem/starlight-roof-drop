/**
 * src/world/waves.js — 4-phase Night-Delivery Waves, wind telegraphs,
 * Starlight Fever timer, and crisp input/forge timing state machine.
 */

import {
  CONSTANTS,
  CHIMNEY_SPECS,
  clamp,
  lerp,
  getWaveAtTime,
} from '../core.js';
import { spawnGift } from './physics.js';

function pushEvent(state, type, payload = null) {
  state.events.push(payload ? { type, ...payload } : { type });
}

export function triggerAuroraNova(state) {
  state.auroraNovaTimer = CONSTANTS.AURORA_NOVA_DURATION;
  let openedCount = 0;
  const minX = state.camX - 100;
  const maxX = state.camX + (state.viewW || 1280) + 160;
  for (let i = 0; i < state.chimneys.length; i++) {
    const c = state.chimneys[i];
    if (c.resolved) continue;
    if (c.type === 'CLOSED_LID' && !c.lidBroken && c.cx >= minX && c.cx <= maxX) {
      c.type = 'GOLDEN_WISH';
      c.lidBroken = true;
      c.auroraOpened = true;
      c.auroraTimer = CONSTANTS.AURORA_NOVA_DURATION;
      c.baseScore = CHIMNEY_SPECS.GOLDEN_WISH.baseScore;
      c.rimForgiveness = 6;
      c.glowTimer = 1.0;
      c.bounceTimer = 0.35;
      openedCount += 1;
    }
  }
  pushEvent(state, 'AURORA_NOVA', {
    x: state.sleigh.worldX,
    y: state.sleigh.y,
    openedCount,
    duration: CONSTANTS.AURORA_NOVA_DURATION,
  });
  return openedCount;
}

export function chargeStarBridge(state, amount = 1) {
  const add = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  if (add <= 0) return { bridgeCharge: state.bridgeCharge, novaTriggered: false };
  const maxCharge = CONSTANTS.BRIDGE_CHARGE_MAX;
  const next = Math.min(maxCharge, (state.bridgeCharge || 0) + add);
  if (next >= maxCharge) {
    state.bridgeCharge = 0;
    const openedCount = triggerAuroraNova(state);
    return { bridgeCharge: 0, novaTriggered: true, openedCount };
  }
  state.bridgeCharge = next;
  return { bridgeCharge: next, novaTriggered: false, openedCount: 0 };
}

export function enterEndlessMode(state) {
  state.endlessMode = true;
  state.dawnComplete = false;
  state.dawnActive = false;
  state.mode = 'PLAYING';
  return state.mode;
}

export function updateWindAndWaves(state, dt) {
  const { wave, cycle } = getWaveAtTime(state.elapsedSec);
  state.waveId = wave.id;
  state.waveCycle = cycle;

  // 3-Cycle "Christmas Eve Dawn" Grand Finale progression
  if (!state.endlessMode && !state.dawnComplete && cycle >= CONSTANTS.DAWN_CYCLES_REQUIRED) {
    if (!state.dawnTriggered) {
      state.dawnTriggered = true;
      state.dawnActive = true;
      state.dawnProgress = 0;
      pushEvent(state, 'DAWN_START', { cycle });
    }
    if (state.dawnActive) {
      state.dawnProgress = clamp(state.dawnProgress + dt / CONSTANTS.DAWN_TRANSITION_SEC, 0, 1);
      state.windTarget = 0;
      state.windTelegraphTimer = 0;
      state.windAccel = lerp(state.windAccel, 0, clamp(dt * 3.0, 0, 1));
      if (state.dawnProgress >= 1) {
        state.dawnActive = false;
        state.dawnComplete = true;
        state.mode = 'GAME_OVER';
        if (state.score > state.bestScore) state.bestScore = state.score;
        pushEvent(state, 'DAWN_COMPLETE', { score: state.score, bestScore: state.bestScore, cycle });
      }
      return;
    }
  }

  if (state.feverActive) {
    state.feverTimer -= dt;
    state.windTarget = 0;
    state.windTelegraphTimer = 0;
    state.windAccel = lerp(state.windAccel, 0, clamp(dt * 3.5, 0, 1));
    if (state.feverTimer <= 0) {
      state.feverActive = false;
      state.feverTimer = 0;
      pushEvent(state, 'FEVER_END');
    }
    return;
  }

  const cycleScale = Math.min(1.25, 1 + cycle * 0.08);
  const maxW = wave.maxWind * cycleScale;

  if (maxW <= 0) {
    state.windTarget = 0;
    state.windTelegraphTimer = 0;
    state.windAccel = lerp(state.windAccel, 0, clamp(dt * 3.0, 0, 1));
    state.windDir = 0;
    return;
  }

  if (state.windTelegraphTimer > 0) {
    state.windTelegraphTimer -= dt;
    if (state.windTelegraphTimer <= 0) state.windTelegraphTimer = 0;
    return;
  }

  state.windNextChangeTimer -= dt;
  if (state.windNextChangeTimer <= 0) {
    const sign = state.rng.next() < 0.5 ? -1 : 1;
    const strength = state.rng.range(0.45, 1.0) * maxW;
    state.windTarget = sign * strength;
    state.windDir = sign;
    state.windTelegraphTimer = CONSTANTS.WIND_TELEGRAPH_SEC;
    state.windNextChangeTimer = state.rng.range(6.5, 10.5);
    pushEvent(state, 'WIND_TELEGRAPH', { target: state.windTarget, dir: sign });
  }

  state.windAccel = lerp(state.windAccel, state.windTarget, clamp(dt * 1.9, 0, 1));
}

export function updateInputAndForge(state, input, dt) {
  const ins = state.inputState;
  const dropHeld = Boolean(input && input.dropHeld);
  const dropPressed = Boolean((input && input.dropPressed) || (dropHeld && !ins.prevDropHeld));
  const dropReleased = Boolean((input && input.dropReleased) || (!dropHeld && ins.prevDropHeld));
  const heavyInstant = Boolean(input && input.heavyInstant);

  if (ins.cooldown > 0) ins.cooldown = Math.max(0, ins.cooldown - dt);
  if (ins.bufferTimer > 0) ins.bufferTimer = Math.max(0, ins.bufferTimer - dt);

  if (dropPressed) {
    state.sleigh.tuckPulse = 1.0;
    ins.holding = true;
    ins.holdTime = 0;
    ins.forgeReady = false;
    ins.forgeWarn = false;
    ins.autoFiredThisHold = false;
  }

  if (heavyInstant) {
    state.sleigh.tuckPulse = 1.0;
    if (ins.cooldown <= 0) {
      spawnGift(state, 'HEAVY_GOLD');
      ins.cooldown = CONSTANTS.DROP_COOLDOWN;
      ins.holding = false;
      ins.holdTime = 0;
      ins.forgeReady = false;
      ins.forgeWarn = false;
      ins.autoFiredThisHold = true;
      ins.bufferTimer = 0;
    } else {
      ins.bufferTimer = CONSTANTS.INPUT_BUFFER_SEC;
      ins.bufferHeavy = true;
    }
    ins.prevDropHeld = dropHeld;
    return;
  }

  if (ins.holding && !ins.autoFiredThisHold) {
    ins.holdTime += dt;
    if (!ins.forgeReady && ins.holdTime >= CONSTANTS.FORGE_MIN_HOLD) {
      ins.forgeReady = true;
      pushEvent(state, 'FORGE_READY', { x: state.sleigh.worldX, y: state.sleigh.y });
    }
    if (ins.holdTime >= CONSTANTS.FORGE_WARN_START) {
      ins.forgeWarn = true;
    }
    if (ins.holdTime >= CONSTANTS.FORGE_MAX_HOLD) {
      ins.autoFiredThisHold = true;
      ins.holding = false;
      ins.forgeReady = false;
      ins.forgeWarn = false;
      ins.holdTime = 0;
      if (ins.cooldown <= 0) {
        spawnGift(state, 'HEAVY_GOLD');
        ins.cooldown = CONSTANTS.DROP_COOLDOWN;
      } else {
        ins.bufferTimer = CONSTANTS.INPUT_BUFFER_SEC;
        ins.bufferHeavy = true;
      }
    }
  }

  if (dropReleased) {
    if (!ins.autoFiredThisHold) {
      const fireHeavy = ins.forgeReady || ins.holdTime >= CONSTANTS.FORGE_MIN_HOLD;
      const fireType = fireHeavy ? 'HEAVY_GOLD' : state.nextGiftType;
      if (ins.cooldown <= 0) {
        spawnGift(state, fireType);
        ins.cooldown = CONSTANTS.DROP_COOLDOWN;
      } else {
        ins.bufferTimer = CONSTANTS.INPUT_BUFFER_SEC;
        ins.bufferHeavy = fireHeavy;
      }
    }
    ins.holding = false;
    ins.holdTime = 0;
    ins.forgeReady = false;
    ins.forgeWarn = false;
    ins.autoFiredThisHold = false;
  }

  if (ins.bufferTimer > 0 && ins.cooldown <= 0) {
    const fireType = ins.bufferHeavy ? 'HEAVY_GOLD' : state.nextGiftType;
    spawnGift(state, fireType);
    ins.cooldown = CONSTANTS.DROP_COOLDOWN;
    ins.bufferTimer = 0;
    ins.bufferHeavy = false;
  }

  ins.prevDropHeld = dropHeld;
}
