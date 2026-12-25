/**
 * src/world/generator.js — Cozy Nordic village generator & fairness validator
 * Pure headless module (zero DOM, Canvas, Audio, or Math.random).
 */

import {
  CONSTANTS,
  CHIMNEY_SPECS,
  clamp,
  lerp,
  computeScrollSpeed,
  getWaveAtTime,
  createInitialState,
  resetRunState,
} from '../core.js';

const HOUSE_STYLES = ['chalet', 'cottage', 'bellhouse', 'dormer'];

export function getNextId(state) {
  return state.nextId++;
}

export function getMinChimneyGap(scrollSpeed) {
  return Math.max(175, scrollSpeed * 0.72);
}

export function getRoofTopYAt(state, worldX) {
  for (let i = 0; i < state.houses.length; i++) {
    const h = state.houses[i];
    if (worldX >= h.x && worldX <= h.x + h.w) {
      const peakX = h.x + h.w * 0.5;
      const halfW = h.w * 0.5;
      const t = Math.abs(worldX - peakX) / halfW;
      return lerp(h.peakY, h.eaveY, clamp(t, 0, 1));
    }
  }
  return CONSTANTS.GROUND_Y;
}

export function hasUpcomingClosedLid(state, lookAheadPx = 420) {
  const fromX = state.sleigh.worldX - 40;
  const toX = state.sleigh.worldX + lookAheadPx;
  for (let i = 0; i < state.chimneys.length; i++) {
    const c = state.chimneys[i];
    if (c.type === 'CLOSED_LID' && !c.lidBroken && !c.resolved && c.cx >= fromX && c.cx <= toX) {
      return true;
    }
  }
  return false;
}

function pickChimneyType(state, wave, isOpening, express) {
  if (express) {
    return state.rng.next() < 0.55 ? 'GOLDEN_WISH' : 'WIDE';
  }
  if (isOpening) {
    return state.spawnedCount === 0 ? 'WIDE' : 'STANDARD';
  }

  const r = state.rng.next();
  let closedChance = wave.closedLidChance;
  if (state.lastChimneyType === 'CLOSED_LID') closedChance = 0;
  if (state.nextGiftType === 'STAR_ORNAMENT' || state.starPending) closedChance = 0;

  if (r < closedChance) return 'CLOSED_LID';
  if (r < closedChance + wave.goldenWishChance) return 'GOLDEN_WISH';
  if (r < closedChance + wave.goldenWishChance + wave.wideChance) return 'WIDE';
  return 'STANDARD';
}

export function spawnNextChimney(state, forceExpress = false) {
  const { wave } = getWaveAtTime(state.elapsedSec);
  const isOpening = state.spawnedCount < 2;
  const express = forceExpress || state.expressRemaining > 0;
  if (state.expressRemaining > 0 && !forceExpress) state.expressRemaining -= 1;

  const minGap = getMinChimneyGap(state.scrollSpeed);
  let gap = express
    ? Math.max(175, state.scrollSpeed * 0.64)
    : state.rng.range(minGap, minGap + 150);

  const type = pickChimneyType(state, wave, isOpening, express);
  if (state.lastChimneyType === 'CLOSED_LID' && type === 'GOLDEN_WISH') {
    gap = Math.max(gap, 180);
  }
  if (type === 'CLOSED_LID' && state.lastChimneyType === 'GOLDEN_WISH') {
    gap = Math.max(gap, 180);
  }

  const spec = CHIMNEY_SPECS[type];
  const baseX = state.spawnedCount === 0
    ? state.sleigh.worldX + Math.max(250, state.viewW * 0.34)
    : state.lastChimneyX + gap;

  const topY = isOpening
    ? state.rng.range(435, 472)
    : state.rng.range(CONSTANTS.CHIMNEY_MIN_Y, CONSTANTS.CHIMNEY_MAX_Y);

  // Alternate diverse Nordic silhouettes so neighboring cottages always contrast visually
  const prevHouse = state.houses.length > 0 ? state.houses[state.houses.length - 1] : null;
  let style = HOUSE_STYLES[state.rng.int(0, HOUSE_STYLES.length - 1)];
  if (prevHouse && style === prevHouse.style) {
    style = HOUSE_STYLES[(HOUSE_STYLES.indexOf(style) + 1) % HOUSE_STYLES.length];
  }
  const houseW = Math.max(spec.outerW + 126, state.rng.range(206, 286));
  const chimneyOffset = state.rng.range(-houseW * 0.20, houseW * 0.20);
  let houseX = baseX - houseW * 0.5 - chimneyOffset;

  // Enforce comfortable eave breathing room (pine silhouettes peek between homes!)
  const minEaveGap = express ? 10 : 28;
  let adjustedBaseX = baseX;
  if (prevHouse) {
    const prevRight = prevHouse.x + prevHouse.w + 12; // include roof overhang
    const curLeft = houseX - 12;
    if (curLeft < prevRight + minEaveGap) {
      const shift = (prevRight + minEaveGap) - curLeft;
      houseX += shift;
      adjustedBaseX += shift;
    }
  }
  const eaveY = clamp(topY + state.rng.range(72, 108), 510, 598);
  const roofRise = style === 'chalet'
    ? state.rng.range(64, 88)
    : (style === 'bellhouse' ? state.rng.range(54, 74) : state.rng.range(42, 60));
  const peakY = Math.max(topY + 26, eaveY - roofRise);

  // Warm frosted mullion windows arranged symmetrically inside siding
  const windows = [];
  const winCols = houseW > 255 ? 4 : 3;
  const innerSpan = houseW - 62;
  for (let i = 0; i < winCols; i++) {
    const wx = houseX + 31 + (winCols === 1 ? innerSpan * 0.5 : i * (innerSpan / (winCols - 1))) - 9;
    windows.push({
      x: wx,
      y: eaveY + 18,
      w: 18,
      h: style === 'bellhouse' ? 24 : 20,
      lit: state.rng.next() < 0.85,
      arch: style === 'bellhouse' || style === 'cottage',
    });
  }

  // Attic gable window
  const atticLit = state.rng.next() < 0.9;
  const hasFairyLights = state.rng.next() < 0.78;
  const icicleCount = Math.floor(houseW / 32);
  const icicles = [];
  for (let i = 0; i < icicleCount; i++) {
    icicles.push({
      x: houseX + 12 + i * ((houseW - 24) / Math.max(1, icicleCount - 1)),
      len: state.rng.range(6, 15),
    });
  }

  const house = {
    id: getNextId(state),
    x: houseX,
    w: houseW,
    peakY,
    eaveY,
    baseY: CONSTANTS.GROUND_Y,
    style,
    tone: state.rng.int(0, 2),
    windows,
    atticLit,
    hasFairyLights,
    icicles,
    seed: state.rng.getState(),
  };
  state.houses.push(house);

  // Anchor chimney base cleanly INSIDE the roof silhouette (behind snow ridge)
  const chimney = {
    id: getNextId(state),
    type,
    cx: adjustedBaseX,
    topY,
    baseY: eaveY + 6, // Hidden cleanly behind roof/eave since chimneys draw BEFORE roofs!
    openW: spec.openW,
    outerW: spec.outerW,
    rimForgiveness: spec.rimForgiveness,
    baseScore: spec.baseScore,
    resolved: false,
    missed: false,
    lidBroken: false,
    glowTimer: 0,
    bounceTimer: 0,
    urgencyPhase: state.rng.range(0, Math.PI * 2),
    express,
  };
  state.chimneys.push(chimney);

  state.lastChimneyX = adjustedBaseX;
  state.lastChimneyType = type;
  state.spawnedCount += 1;
  return chimney;
}

export function ensureWorldAhead(state) {
  const spawnHorizon = state.camX + state.viewW + 580;
  while (state.lastChimneyX < spawnHorizon || state.chimneys.length < 4) {
    spawnNextChimney(state);
  }
}

export function validateGeneratorFairness(seed = 20261225, count = 1000) {
  const s = createInitialState(seed, 'desktop', 1280);
  resetRunState(s, seed);
  s.mode = 'PLAYING';
  s.elapsedSec = 50;
  s.scrollSpeed = computeScrollSpeed(s.elapsedSec, 'desktop');

  let backToBackClosed = 0;
  let tightClosedGolden = 0;
  let minGapSeen = Infinity;
  let prev = null;

  for (let i = 0; i < count; i++) {
    const c = spawnNextChimney(s);
    if (prev) {
      const gap = c.cx - prev.cx;
      if (gap < minGapSeen) minGapSeen = gap;
      if (prev.type === 'CLOSED_LID' && c.type === 'CLOSED_LID') backToBackClosed++;
      if ((prev.type === 'CLOSED_LID' && c.type === 'GOLDEN_WISH') || (prev.type === 'GOLDEN_WISH' && c.type === 'CLOSED_LID')) {
        if (gap < 170) tightClosedGolden++;
      }
    }
    prev = c;
    if (s.chimneys.length > 20) s.chimneys.shift();
    if (s.houses.length > 20) s.houses.shift();
  }

  return {
    count,
    backToBackClosed,
    tightClosedGolden,
    minGapSeen,
    pass: backToBackClosed === 0 && tightClosedGolden === 0 && minGapSeen >= 165,
  };
}
