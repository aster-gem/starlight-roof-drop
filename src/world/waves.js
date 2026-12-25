/**
 * src/world/waves.js — 4-phase Night-Delivery Waves, wind telegraphs,
 * Starlight Fever timer, and crisp input/forge timing state machine.
 */

import {
  CONSTANTS,
  clamp,
  lerp,
  getWaveAtTime,
} from '../core.js';
import { spawnGift } from './physics.js';

function pushEvent(state, type, payload = null) {
  state.events.push(payload ? { type, ...payload } : { type });
}

export function updateWindAndWaves(state, dt) {
  const { wave, cycle } = getWaveAtTime(state.elapsedSec);
  state.waveId = wave.id;
  state.waveCycle = cycle;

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
