/**
 * src/world/generator/town_rhythm_grammar.js — M31-1C-01 / R13-T04
 * Three-town rhythm grammar generator: signature segments + breather valleys
 * calibrated dynamically by current scrollSpeed (`valleyWidthPx = valleySec * scrollSpeed`).
 * Pure deterministic headless ES module (zero DOM, Canvas, Audio, or Math.random).
 *
 * Round 13 constraints (R13-T04):
 * - Standard roof height is locked (no staggered heights, ridge bridges, or twin chimneys).
 * - Every generated town layout contains STRICTLY 1 landmark belltower (`belltowerCount = 1`).
 * - Seed only tunes which segment hosts the unique belltower and normal chimney cadence.
 * - Adjacent chimney safe spacing preserves opening visibility >= 0.85.
 * - Zero poetic three-part segment names or random place-name pools.
 */

import { createRng } from '../../core.js';
import { DEFAULT_MAP_ID, getMapSpec } from '../maps.js';

export const LANDMARK_BELLTOWER_COUNT = 1;
export const STANDARD_ROOF_HEIGHT_LOCKED = true;
export const MIN_CHIMNEY_OPENING_VISIBILITY = 0.85;

export const TOWN_RHYTHM_GRAMMARS = Object.freeze({
  CEDAR_TOWN: Object.freeze({
    id: 'CEDAR_TOWN',
    label: '雪杉古镇',
    breatherEvery: 2,
    valleySecRange: Object.freeze([1.65, 2.15]),
    signaturePatterns: Object.freeze([
      Object.freeze({ kind: 'CHALET_DUO', durationSec: 2.6, intensity: 2, hearthChance: 0.25 }),
      Object.freeze({ kind: 'HEARTH_RUN', durationSec: 2.4, intensity: 2, hearthChance: 0.45 }),
      Object.freeze({ kind: 'COURTYARD_ARC', durationSec: 2.8, intensity: 1, hearthChance: 0.15 }),
    ]),
  }),
  LIGHTHOUSE_BAY: Object.freeze({
    id: 'LIGHTHOUSE_BAY',
    label: '极地灯塔湾',
    breatherEvery: 1,
    valleySecRange: Object.freeze([2.05, 2.65]),
    signaturePatterns: Object.freeze([
      Object.freeze({ kind: 'SQUALL_POND_SKIP', durationSec: 3.1, intensity: 3, hearthChance: 0.2 }),
      Object.freeze({ kind: 'BEACON_REVEAL', durationSec: 2.9, intensity: 2, hearthChance: 0.35 }),
      Object.freeze({ kind: 'HARBOR_SLALOM', durationSec: 2.7, intensity: 3, hearthChance: 0.3 }),
    ]),
  }),
  ALPINE_VALLEY: Object.freeze({
    id: 'ALPINE_VALLEY',
    label: '阿尔卑斯云谷',
    breatherEvery: 3,
    valleySecRange: Object.freeze([1.35, 1.8]),
    signaturePatterns: Object.freeze([
      Object.freeze({ kind: 'STEEP_BANK_CHAIN', durationSec: 2.3, intensity: 3, hearthChance: 0.4 }),
      Object.freeze({ kind: 'RIDGE_DOUBLE_CHALET', durationSec: 2.5, intensity: 3, hearthChance: 0.5 }),
      Object.freeze({ kind: 'FIREWORK_CREST', durationSec: 2.2, intensity: 2, hearthChance: 0.3 }),
    ]),
  }),
});

/**
 * Calibrate a breather valley width in pixels strictly from its duration (seconds)
 * and the current dynamic scrollSpeed (px/s).
 */
export function computeValleyWidthPx(valleySec, scrollSpeed) {
  if (!Number.isFinite(valleySec) || valleySec <= 0) {
    throw new RangeError(`computeValleyWidthPx: invalid valleySec=${valleySec}`);
  }
  if (!Number.isFinite(scrollSpeed) || scrollSpeed <= 0) {
    throw new RangeError(`computeValleyWidthPx: invalid scrollSpeed=${scrollSpeed}`);
  }
  return valleySec * scrollSpeed;
}

/**
 * Retrieve the frozen rhythm grammar specification for a town mapId.
 */
export function getTownRhythmGrammar(mapId = DEFAULT_MAP_ID) {
  const spec = getMapSpec(mapId);
  return TOWN_RHYTHM_GRAMMARS[spec.id] || TOWN_RHYTHM_GRAMMARS[DEFAULT_MAP_ID];
}

/**
 * Generate a deterministic town rhythm layout plan with strictly 1 landmark belltower
 * and locked standard roof height constraints.
 */
export function generateTownLayoutPlan(options = {}) {
  const {
    mapId = DEFAULT_MAP_ID,
    seed = 20261225,
    scrollSpeed,
    segmentCount = 8,
  } = options;

  const sequence = generateTownRhythmSequence({ mapId, seed, scrollSpeed, segmentCount });
  const belltowerSegmentIndex = sequence.findIndex((seg) => seg.hasLandmarkBelltower);

  return {
    mapId: getTownRhythmGrammar(mapId).id,
    seed,
    roofHeightMode: 'standard',
    standardRoofHeightLocked: STANDARD_ROOF_HEIGHT_LOCKED,
    belltowerCount: LANDMARK_BELLTOWER_COUNT,
    belltowerSegmentIndex,
    minOpeningVisibility: MIN_CHIMNEY_OPENING_VISIBILITY,
    segments: sequence,
  };
}

/**
 * Generate a deterministic sequence of signature segments and dynamic-speed-calibrated
 * breather valleys for one town run.
 * Guarantees exactly 1 signature segment (or index 0 when count === 1) hosts the unique
 * landmark belltower while keeping standard roof heights unchanged.
 *
 * @param {object} options
 * @param {string} [options.mapId='CEDAR_TOWN']
 * @param {number} [options.seed=20261225]
 * @param {number} options.scrollSpeed - Dynamic scroll speed in px/s (must be > 0).
 * @param {number} [options.segmentCount=8] - Number of rhythm nodes to emit.
 * @returns {Array<object>}
 */
export function generateTownRhythmSequence(options = {}) {
  const {
    mapId = DEFAULT_MAP_ID,
    seed = 20261225,
    scrollSpeed,
    segmentCount = 8,
  } = options;

  if (!Number.isFinite(scrollSpeed) || scrollSpeed <= 0) {
    throw new RangeError(`generateTownRhythmSequence: scrollSpeed must be positive finite, got ${scrollSpeed}`);
  }
  const count = Math.max(0, Math.floor(Number.isFinite(segmentCount) ? segmentCount : 0));
  const grammar = getTownRhythmGrammar(mapId);
  const rng = createRng(seed);
  const belltowerRng = createRng((Math.floor(seed) ^ 0x51a7b3) >>> 0);
  const [minValleySec, maxValleySec] = grammar.valleySecRange;

  const sequence = [];
  let cursorX = 0;
  let signaturesSinceBreather = 0;
  let lastPatternIdx = -1;

  for (let i = 0; i < count; i++) {
    const needBreather =
      signaturesSinceBreather >= grammar.breatherEvery &&
      i > 0;

    if (needBreather) {
      const valleySec = rng.range(minValleySec, maxValleySec);
      const widthPx = computeValleyWidthPx(valleySec, scrollSpeed);
      sequence.push({
        index: i,
        role: 'BREATHER_VALLEY',
        mapId: grammar.id,
        pattern: 'VALLEY_BREATHER',
        startX: cursorX,
        durationSec: valleySec,
        widthPx,
        scrollSpeed,
        intensity: 0,
        hearthChance: 0,
        roofHeightMode: 'standard',
        minOpeningVisibility: MIN_CHIMNEY_OPENING_VISIBILITY,
        hasLandmarkBelltower: false,
      });
      cursorX += widthPx;
      signaturesSinceBreather = 0;
      continue;
    }

    // Pick a signature pattern avoiding immediate consecutive duplicate when possible.
    const patterns = grammar.signaturePatterns;
    let pIdx = Math.floor(rng.next() * patterns.length);
    if (patterns.length > 1 && pIdx === lastPatternIdx) {
      pIdx = (pIdx + 1) % patterns.length;
    }
    lastPatternIdx = pIdx;

    const tpl = patterns[pIdx];
    const durationSec = tpl.durationSec;
    const widthPx = durationSec * scrollSpeed;

    sequence.push({
      index: i,
      role: 'SIGNATURE',
      mapId: grammar.id,
      pattern: tpl.kind,
      startX: cursorX,
      durationSec,
      widthPx,
      scrollSpeed,
      intensity: tpl.intensity,
      hearthChance: tpl.hearthChance,
      roofHeightMode: 'standard',
      minOpeningVisibility: MIN_CHIMNEY_OPENING_VISIBILITY,
      hasLandmarkBelltower: false,
    });
    cursorX += widthPx;
    signaturesSinceBreather += 1;
  }

  // Lock strictly 1 landmark belltower on a deterministic segment chosen from seed.
  if (sequence.length > 0) {
    const candidates = [];
    for (let i = 0; i < sequence.length; i++) {
      if (sequence[i].role === 'SIGNATURE') candidates.push(i);
    }
    const pool = candidates.length > 0 ? candidates : [0];
    const chosenIdx = pool[Math.floor(belltowerRng.next() * pool.length)];
    sequence[chosenIdx].hasLandmarkBelltower = true;
  }

  return sequence;
}
