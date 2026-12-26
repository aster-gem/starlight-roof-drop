import { shouldSpawnIceSealed } from './hazards.js';
import { getMapSpec } from './maps.js';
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
  const isChimneyRush = Boolean(state.weatherEvent && state.weatherEvent.id === 'CHIMNEY_RUSH');
  let closedChance = isChimneyRush ? 0 : wave.closedLidChance;
  if (state.lastChimneyType === 'CLOSED_LID') closedChance = 0;
  if (state.nextGiftType === 'STAR_ORNAMENT' || state.starPending) closedChance = 0;

  if (r < closedChance) return 'CLOSED_LID';
  if (shouldSpawnIceSealed(state, wave, isOpening)) return 'ICE_SEALED';
  if (r < closedChance + wave.goldenWishChance) return 'GOLDEN_WISH';
  if (r < closedChance + wave.goldenWishChance + wave.wideChance) return 'WIDE';
  return 'STANDARD';
}

export function spawnNextChimney(state, forceExpress = false) {
  const { wave } = getWaveAtTime(state.elapsedSec);
  const isOpening = state.spawnedCount < 2;
  const express = forceExpress || state.expressRemaining > 0;
  if (state.expressRemaining > 0 && !forceExpress) state.expressRemaining -= 1;

  const isChimneyRush = Boolean(state.weatherEvent && state.weatherEvent.id === 'CHIMNEY_RUSH');
  const minGap = getMinChimneyGap(state.scrollSpeed);
  let gap = express
    ? Math.max(175, state.scrollSpeed * 0.64)
    : (isChimneyRush
      ? Math.max(175, state.scrollSpeed * 0.68)
      : state.rng.range(minGap, minGap + 150));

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

  // Alternate diverse Nordic silhouettes weighted by active map rules (M25)
  const mapSpec = getMapSpec(state.mapId);
  const prevHouse = state.houses.length > 0 ? state.houses[state.houses.length - 1] : null;
  let style;
  if (state.rng.next() < (mapSpec.chaletWeight || 0.35)) {
    style = 'chalet';
  } else {
    style = HOUSE_STYLES[state.rng.int(0, HOUSE_STYLES.length - 1)];
  }
  if (prevHouse && style === prevHouse.style && mapSpec.chaletWeight < 0.55) {
    style = HOUSE_STYLES[(HOUSE_STYLES.indexOf(style) + 1) % HOUSE_STYLES.length];
  }

  // Distinct silhouette footprints per style
  let houseW;
  let chimneyOffset;
  if (style === 'chalet') {
    houseW = Math.max(spec.outerW + 100, state.rng.range(184, 218));
    chimneyOffset = state.rng.range(houseW * 0.14, houseW * 0.28) * (state.rng.next() < 0.5 ? -1 : 1);
  } else if (style === 'cottage') {
    houseW = Math.max(spec.outerW + 154, state.rng.range(248, 304));
    chimneyOffset = state.rng.range(-houseW * 0.24, houseW * 0.24);
  } else if (style === 'bellhouse') {
    houseW = Math.max(spec.outerW + 148, state.rng.range(232, 268));
    // Place chimney cleanly off-center so the tall steeple rises unobstructed beside it
    const side = state.rng.next() < 0.5 ? -1 : 1;
    chimneyOffset = side * state.rng.range(houseW * 0.22, houseW * 0.30);
  } else {
    // dormer manor
    houseW = Math.max(spec.outerW + 136, state.rng.range(228, 272));
    chimneyOffset = state.rng.range(houseW * 0.18, houseW * 0.28) * (state.rng.next() < 0.5 ? -1 : 1);
  }

  let houseX = baseX - houseW * 0.5 - chimneyOffset;

  // Enforce comfortable eave breathing room (pine silhouettes peek between homes!)
  const minEaveGap = express ? 14 : 34;
  let adjustedBaseX = baseX;
  if (prevHouse) {
    const prevRight = prevHouse.x + prevHouse.w + 16; // include deep chalet overhang
    const curLeft = houseX - 16;
    if (curLeft < prevRight + minEaveGap) {
      const shift = (prevRight + minEaveGap) - curLeft;
      houseX += shift;
      adjustedBaseX += shift;
    }
  }

  const eaveY = style === 'cottage'
    ? clamp(topY + state.rng.range(78, 108), 532, 602)
    : (style === 'chalet'
      ? clamp(topY + state.rng.range(92, 122), 546, 608)
      : clamp(topY + state.rng.range(76, 108), 524, 598));

  // Unmistakably distinct ridge heights & pitches:
  // chalet: steep ~52-60° A-frame | bellhouse: +40-65px taller steeple spire | cottage: low broad | dormer: medium manor
  let roofRise;
  let towerRise = 0;
  if (style === 'chalet') {
    const halfW = houseW * 0.5;
    roofRise = Math.round(halfW * state.rng.range(1.28, 1.56)); // tan(52°)=1.28, tan(57.3°)=1.56
  } else if (style === 'bellhouse') {
    roofRise = state.rng.range(48, 60);
    towerRise = state.rng.range(44, 66); // Rises clearly 40-65 px taller above its roof ridge!
  } else if (style === 'cottage') {
    roofRise = state.rng.range(24, 34);
  } else {
    roofRise = state.rng.range(48, 60);
  }

  // Main gable peak (keep chimney visible cleanly above roofline for chalet/others)
  const peakY = style === 'bellhouse'
    ? Math.max(topY + 22, eaveY - roofRise)
    : (style === 'chalet'
      ? Math.max(366, eaveY - roofRise)
      : Math.max(topY + 24, eaveY - roofRise));

  // Bellhouse steeple tower rises strictly opposite the chimney so it never obscures the flue
  const chimneyRelX = adjustedBaseX - houseX;
  const towerSide = chimneyRelX < houseW * 0.5 ? 1 : -1;
  const towerX = style === 'bellhouse'
    ? clamp(houseX + houseW * 0.5 + towerSide * houseW * 0.29, houseX + 30, houseX + houseW - 30)
    : houseX + houseW * 0.5;
  const spirePeakY = style === 'bellhouse' ? Math.max(330, peakY - towerRise) : peakY;

  // Warm frosted mullion windows arranged symmetrically inside siding
  const windows = [];
  const winCols = style === 'chalet' ? 2 : (houseW > 260 ? 4 : 3);
  const sidePad = style === 'chalet' ? 38 : 32;
  const innerSpan = Math.max(40, houseW - sidePad * 2);
  for (let i = 0; i < winCols; i++) {
    const wx = houseX + sidePad + (winCols === 1 ? innerSpan * 0.5 : i * (innerSpan / (winCols - 1))) - 9;
    windows.push({
      x: wx,
      y: eaveY + (style === 'cottage' ? 14 : 18),
      w: style === 'cottage' ? 20 : 18,
      h: style === 'bellhouse' ? 24 : 20,
      lit: state.rng.next() < 0.88,
      arch: style === 'bellhouse' || style === 'cottage',
      shutters: style === 'cottage',
    });
  }

  // Attic gable window
  const atticLit = state.rng.next() < 0.92;
  const hasFairyLights = state.rng.next() < 0.78;
  const icicleCount = Math.floor(houseW / 32);
  const icicles = [];
  for (let i = 0; i < icicleCount; i++) {
    icicles.push({
      x: houseX + 12 + i * ((houseW - 24) / Math.max(1, icicleCount - 1)),
      len: state.rng.range(6, style === 'chalet' ? 17 : 13),
    });
  }

  // Cottage crooked lantern post side
  const lanternSide = state.rng.next() < 0.5 ? -1 : 1;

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
    chimneyRelX,
    towerX,
    towerW: style === 'bellhouse' ? 36 : 0,
    towerRise,
    spirePeakY,
    lanternSide,
    seed: state.rng.getState(),
  };
  state.houses.push(house);

  // Anchor chimney base cleanly INSIDE the roof silhouette (behind snow ridge)
  const chimney = {
    id: getNextId(state),
    type,
    cx: adjustedBaseX,
    topY,
    baseY: eaveY + 8, // Hidden cleanly behind roof/eave since chimneys draw BEFORE roofs!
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
    hiddenGold: Boolean(mapSpec.hiddenGoldReveal && type === 'STANDARD' && state.rng.next() < 0.45),
    goldRevealed: false,
  };
  if (house.style === 'chalet') {
    const peakX = house.x + house.w * 0.5;
    if (chimney.topY > house.peakY - 14 && Math.abs(chimney.cx - peakX) < chimney.outerW * 0.55) {
      chimney.topY = house.peakY - 14;
    }
  }
  state.chimneys.push(chimney);

  state.lastChimneyX = adjustedBaseX;
  state.lastChimneyType = type;
  if (type === 'ICE_SEALED') state.iceStreak = (state.iceStreak || 0) + 1;
  else state.iceStreak = 0;
  state.spawnedCount += 1;
  return chimney;
}

export function countVisibleLanterns(state) {
  if (!Array.isArray(state.lanterns)) return 0;
  const left = state.camX - 40;
  const right = state.camX + state.viewW + 180;
  let n = 0;
  for (let i = 0; i < state.lanterns.length; i++) {
    const l = state.lanterns[i];
    if (!l.hit && l.x >= left && l.x <= right) n++;
  }
  return n;
}

export function spawnLanternIfRoom(state, forceType = null, overrideX = null, overrideY = null) {
  if (!Array.isArray(state.lanterns)) state.lanterns = [];
  if (overrideX === null && countVisibleLanterns(state) >= (CONSTANTS.LANTERN_MAX_VISIBLE || 2)) {
    return null;
  }

  const { wave } = getWaveAtTime(state.elapsedSec);
  const spawnX = overrideX !== null
    ? overrideX
    : state.camX + state.viewW + state.rng.range(90, 220);

  // Enforce generous horizontal spacing between aerial targets
  if (overrideX === null) {
    for (let i = 0; i < state.lanterns.length; i++) {
      if (Math.abs(state.lanterns[i].x - spawnX) < 340) return null;
    }
    // Never spawn directly above a CLOSED_LID during early calm wave
    if (wave.id === 'QUIET_VILLAGE') {
      for (let i = 0; i < state.chimneys.length; i++) {
        const c = state.chimneys[i];
        if (c.type === 'CLOSED_LID' && !c.lidBroken && Math.abs(c.cx - spawnX) < 120) {
          return null;
        }
      }
    }
  }

  const isChimneyRush = Boolean(state.weatherEvent && state.weatherEvent.id === 'CHIMNEY_RUSH');
  const kind = forceType || (isChimneyRush
    ? (state.rng.next() < 0.78 ? 'WISHING_BELL' : 'STARLIGHT_LANTERN')
    : (state.rng.next() < 0.56 ? 'STARLIGHT_LANTERN' : 'WISHING_BELL'));
  const baseY = overrideY !== null
    ? clamp(overrideY, CONSTANTS.LANTERN_MIN_Y, CONSTANTS.LANTERN_MAX_Y)
    : state.rng.range(CONSTANTS.LANTERN_MIN_Y + 12, CONSTANTS.LANTERN_MAX_Y - 12);

  const lantern = {
    id: getNextId(state),
    type: kind,
    x: spawnX,
    baseY,
    y: baseY,
    radius: kind === 'WISHING_BELL' ? 22 : 20,
    phase: state.rng.range(0, Math.PI * 2),
    swayAngle: 0,
    ringTimer: 0,
    hit: false,
    shattered: false,
  };
  state.lanterns.push(lantern);
  return lantern;
}

export function ensureWorldAhead(state) {
  const spawnHorizon = state.camX + state.viewW + 580;
  while (state.lastChimneyX < spawnHorizon || state.chimneys.length < 4) {
    spawnNextChimney(state);
  }
  if (state.mode === 'PLAYING' && countVisibleLanterns(state) < (CONSTANTS.LANTERN_MAX_VISIBLE || 2)) {
    const isChimneyRush = Boolean(state.weatherEvent && state.weatherEvent.id === 'CHIMNEY_RUSH');
    if (state.rng.next() < (isChimneyRush ? 0.16 : 0.08)) {
      spawnLanternIfRoom(state);
    }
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
