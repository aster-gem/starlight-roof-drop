/**
 * Bar-Aligned Dynamic Music State Machine — zero-build pure ES module.
 *
 * R6-W1-FSM: Resolves per-stem layer configs across all game states
 * (TITLE, QUIET_VILLAGE, GUSTY_RIDGE, FESTIVAL_RUSH, Fever, POLAR_SQUALL,
 * SILVER_STARFALL, CHIMNEY_RUSH, PAUSED, DAWN_FINISH, GAME_OVER) and schedules
 * transitions on bar boundaries (or half-bar for Fever) via `bar_quantizer.js`
 * with strict segment cap (<= 64) and zero mid-beat hard cuts.
 */

import {
  createBarQuantizer,
  DEFAULT_MAX_SEGMENTS,
} from '../core/bar_quantizer.js';

export const STEM_KEYS = Object.freeze(['bass', 'pad', 'melody', 'counter', 'perc']);

export const LAYER_IDS = Object.freeze([
  'TITLE',
  'QUIET_VILLAGE',
  'GUSTY_RIDGE',
  'FESTIVAL_RUSH',
  'FEVER',
  'POLAR_SQUALL',
  'SILVER_STARFALL',
  'CHIMNEY_RUSH',
  'PAUSED',
  'DAWN_FINISH',
  'GAME_OVER',
]);

export const TITLE_STEP_SEC = 0.36;
export const TITLE_LOWPASS_HZ = 1900;
export const PAUSED_LOWPASS_HZ = 620;
export const PAUSED_GAIN_SCALE = 0.38;
export const MAX_MUSIC_LOWPASS_HZ = 3200;

export const GAME_OVER_CHORD_HZ = Object.freeze([220.0, 261.63, 329.63, 392.0]);
export const DAWN_FINISH_RITARDANDO_STEPS = Object.freeze([
  0.34,
  0.38,
  0.43,
  0.49,
  0.57,
  0.66,
]);

const BOUNDARY_EPS = 1e-6;
const BPM_CHANGE_EPS = 0.01;
const DEFAULT_STEP_SEC = 0.295;
const STEPS_PER_BEAT = 2; // 8th-note steps in 4/4 -> 8 steps per bar

/**
 * Convert music-box step duration (seconds per 8th-note step) to BPM.
 * @param {number} stepSec
 * @returns {number}
 */
export function stepSecToBpm(stepSec) {
  const safe = typeof stepSec === 'number' && Number.isFinite(stepSec) && stepSec > 0
    ? stepSec
    : DEFAULT_STEP_SEC;
  return 60 / (safe * STEPS_PER_BEAT);
}

function freezeWeights(weights) {
  return Object.freeze({
    bass: weights.bass,
    pad: weights.pad,
    melody: weights.melody,
    counter: weights.counter,
    perc: weights.perc,
  });
}

function computeEnabledStems(weights) {
  return Object.freeze(STEM_KEYS.filter((key) => weights[key] > 0));
}

function buildLayer(config) {
  const stemWeights = freezeWeights(config.stemWeights);
  const lowpassHz = Math.min(MAX_MUSIC_LOWPASS_HZ, config.lowpassHz);
  return Object.freeze({
    layerId: config.layerId,
    mode: config.mode,
    waveId: config.waveId ?? null,
    weatherId: config.weatherId ?? null,
    feverActive: Boolean(config.feverActive),
    stepSec: config.stepSec,
    bpm: stepSecToBpm(config.stepSec),
    lowpassHz,
    gainScale: config.gainScale,
    tonality: config.tonality,
    quantize: config.quantize,
    resetSeqStep: Boolean(config.resetSeqStep),
    ritardando: Boolean(config.ritardando),
    octaveShift: config.octaveShift ?? 0,
    shimmer: Boolean(config.shimmer),
    accent: config.accent,
    phraseHint: config.phraseHint,
    endingChordHz: config.endingChordHz ?? null,
    stemWeights,
    enabledStems: computeEnabledStems(stemWeights),
  });
}

function extractWeatherId(state) {
  if (!state || typeof state !== 'object') return null;
  if (typeof state.weatherId === 'string' && state.weatherId.length > 0) {
    return state.weatherId;
  }
  if (state.weatherEvent && typeof state.weatherEvent.id === 'string' && state.weatherEvent.id.length > 0) {
    return state.weatherEvent.id;
  }
  return null;
}

function extractFeverActive(state) {
  if (!state || typeof state !== 'object') return false;
  return Boolean(state.feverActive || state.isFever || state.fever);
}

function normalizeWaveId(waveId) {
  if (waveId === 'GUSTY_RIDGE' || waveId === 'FESTIVAL_RUSH' || waveId === 'QUIET_VILLAGE' || waveId === 'DAWN_BREATHER') {
    return waveId;
  }
  return 'QUIET_VILLAGE';
}

function resolveBaseWaveConfig(waveId) {
  if (waveId === 'FESTIVAL_RUSH') {
    return {
      layerId: 'FESTIVAL_RUSH',
      stepSec: 0.265,
      lowpassHz: 2950,
      gainScale: 1.0,
      tonality: 'major',
      accent: 'festival',
      phraseHint: 'CHORUS_C',
      stemWeights: { bass: 0.88, pad: 0.82, melody: 1.0, counter: 0.78, perc: 0.85 },
    };
  }
  if (waveId === 'GUSTY_RIDGE') {
    return {
      layerId: 'GUSTY_RIDGE',
      stepSec: 0.285,
      lowpassHz: 2650,
      gainScale: 0.96,
      tonality: 'major',
      accent: 'breeze',
      phraseHint: 'VERSE_A_PRIME',
      stemWeights: { bass: 0.70, pad: 0.75, melody: 0.92, counter: 0.30, perc: 0.58 },
    };
  }
  return {
    layerId: 'QUIET_VILLAGE',
    stepSec: 0.295,
    lowpassHz: 2400,
    gainScale: 0.90,
    tonality: 'major',
    accent: 'calm',
    phraseHint: 'VERSE_A',
    stemWeights: { bass: 0.35, pad: 0.78, melody: 0.90, counter: 0.0, perc: 0.15 },
  };
}

/**
 * Pure function resolving the target multi-stem music layer from game state.
 * Covers TITLE, QUIET_VILLAGE, GUSTY_RIDGE, FESTIVAL_RUSH, FEVER, POLAR_SQUALL,
 * SILVER_STARFALL, CHIMNEY_RUSH, PAUSED, DAWN_FINISH, and GAME_OVER.
 *
 * @param {object} [state]
 * @returns {Readonly<object>}
 */
export function resolveMusicLayer(state = {}) {
  const safeState = state && typeof state === 'object' ? state : {};
  const rawMode = typeof safeState.mode === 'string' ? safeState.mode : 'TITLE';
  const waveId = normalizeWaveId(safeState.waveId);
  const weatherId = extractWeatherId(safeState);
  const feverActive = extractFeverActive(safeState);

  // PAUSED: warm muffled blanket (620Hz lowpass + 0.38 gain), never hard-cut.
  if (rawMode === 'PAUSED' || safeState.paused === true) {
    return buildLayer({
      layerId: 'PAUSED',
      mode: 'PAUSED',
      waveId,
      weatherId,
      feverActive,
      stepSec: 0.34,
      lowpassHz: PAUSED_LOWPASS_HZ,
      gainScale: PAUSED_GAIN_SCALE,
      tonality: weatherId === 'POLAR_SQUALL' ? 'dorian_minor' : 'major',
      quantize: 'immediate',
      accent: 'muffled',
      phraseHint: 'INTRO',
      stemWeights: { bass: 0.45, pad: 0.85, melody: 0.55, counter: 0.20, perc: 0.10 },
    });
  }

  // GAME_OVER: soft 4-note ending chord lingering into warm cabin reverb.
  if (rawMode === 'GAME_OVER') {
    return buildLayer({
      layerId: 'GAME_OVER',
      mode: 'GAME_OVER',
      waveId,
      weatherId,
      feverActive: false,
      stepSec: 0.42,
      lowpassHz: 1450,
      gainScale: 0.48,
      tonality: 'soft_minor',
      quantize: 'immediate',
      accent: 'ending',
      phraseHint: 'DAWN_CODA',
      endingChordHz: GAME_OVER_CHORD_HZ,
      stemWeights: { bass: 0.40, pad: 0.90, melody: 0.65, counter: 0.0, perc: 0.0 },
    });
  }

  // DAWN_FINISH: align to bar start (seqStep = 0), then ritardando settle.
  if (rawMode === 'DAWN_FINISH' || rawMode === 'DAWN_COMPLETE') {
    return buildLayer({
      layerId: 'DAWN_FINISH',
      mode: 'DAWN_FINISH',
      waveId,
      weatherId,
      feverActive: false,
      stepSec: DAWN_FINISH_RITARDANDO_STEPS[0],
      lowpassHz: 2150,
      gainScale: 0.72,
      tonality: 'coda_resolve',
      quantize: 'bar_start_align',
      resetSeqStep: true,
      ritardando: true,
      accent: 'dawn',
      phraseHint: 'DAWN_CODA',
      stemWeights: { bass: 0.50, pad: 0.92, melody: 0.82, counter: 0.35, perc: 0.12 },
    });
  }

  // TITLE: calm, sparse overture (0.36s/step, 1900Hz lowpass).
  if (rawMode === 'TITLE') {
    return buildLayer({
      layerId: 'TITLE',
      mode: 'TITLE',
      waveId: 'QUIET_VILLAGE',
      weatherId: null,
      feverActive: false,
      stepSec: TITLE_STEP_SEC,
      lowpassHz: TITLE_LOWPASS_HZ,
      gainScale: 0.58,
      tonality: 'major',
      quantize: 'immediate',
      accent: 'calm',
      phraseHint: 'INTRO',
      stemWeights: { bass: 0.25, pad: 0.65, melody: 0.55, counter: 0.0, perc: 0.0 },
    });
  }

  // Gameplay: Fever takes priority with half-bar quick lift.
  if (feverActive) {
    return buildLayer({
      layerId: 'FEVER',
      mode: 'PLAYING',
      waveId,
      weatherId,
      feverActive: true,
      stepSec: 0.245,
      lowpassHz: 3150,
      gainScale: 1.0,
      tonality: weatherId === 'POLAR_SQUALL' ? 'dorian_minor' : 'major',
      quantize: 'half_bar',
      octaveShift: 1,
      shimmer: true,
      accent: 'fever',
      phraseHint: 'CHORUS_C',
      stemWeights: { bass: 0.95, pad: 0.88, melody: 1.0, counter: 0.92, perc: 0.98 },
    });
  }

  // Weather event layers (bar-aligned).
  if (weatherId === 'POLAR_SQUALL') {
    return buildLayer({
      layerId: 'POLAR_SQUALL',
      mode: 'PLAYING',
      waveId,
      weatherId,
      feverActive: false,
      stepSec: 0.275,
      lowpassHz: 2150,
      gainScale: 0.94,
      tonality: 'dorian_minor',
      quantize: 'bar',
      accent: 'squall',
      phraseHint: 'BRIDGE_B',
      stemWeights: { bass: 0.82, pad: 0.68, melody: 0.84, counter: 0.52, perc: 0.76 },
    });
  }

  if (weatherId === 'SILVER_STARFALL') {
    return buildLayer({
      layerId: 'SILVER_STARFALL',
      mode: 'PLAYING',
      waveId,
      weatherId,
      feverActive: false,
      stepSec: 0.325,
      lowpassHz: 3000,
      gainScale: 0.94,
      tonality: 'lydian_shimmer',
      quantize: 'bar',
      shimmer: true,
      accent: 'starfall',
      phraseHint: 'VERSE_A_PRIME',
      stemWeights: { bass: 0.45, pad: 0.95, melody: 0.88, counter: 0.85, perc: 0.42 },
    });
  }

  if (weatherId === 'CHIMNEY_RUSH') {
    return buildLayer({
      layerId: 'CHIMNEY_RUSH',
      mode: 'PLAYING',
      waveId,
      weatherId,
      feverActive: false,
      stepSec: 0.255,
      lowpassHz: 3050,
      gainScale: 1.0,
      tonality: 'major',
      quantize: 'bar',
      accent: 'rush',
      phraseHint: 'CHORUS_C',
      stemWeights: { bass: 0.92, pad: 0.70, melody: 0.98, counter: 0.72, perc: 0.96 },
    });
  }

  // Standard wave progression layers (bar-aligned).
  const base = resolveBaseWaveConfig(waveId);
  return buildLayer({
    layerId: base.layerId,
    mode: 'PLAYING',
    waveId,
    weatherId: null,
    feverActive: false,
    stepSec: base.stepSec,
    lowpassHz: base.lowpassHz,
    gainScale: base.gainScale,
    tonality: base.tonality,
    quantize: 'bar',
    accent: base.accent,
    phraseHint: base.phraseHint,
    stemWeights: base.stemWeights,
  });
}

function layersEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.layerId === b.layerId &&
    a.mode === b.mode &&
    a.waveId === b.waveId &&
    a.weatherId === b.weatherId &&
    a.feverActive === b.feverActive &&
    a.stepSec === b.stepSec &&
    a.lowpassHz === b.lowpassHz &&
    a.gainScale === b.gainScale
  );
}

function sanitizeTime(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function computeCommitTime(quantizer, nowSec, quantizeMode) {
  const nextBar = quantizer.getNextBarTime(nowSec);
  if (quantizeMode === 'half_bar') {
    const qState = quantizer.getState();
    const halfBarSec = (qState && qState.secondsPerBar ? qState.secondsPerBar : 2.36) * 0.5;
    const candidateHalf = nextBar - halfBarSec;
    if (candidateHalf > nowSec + BOUNDARY_EPS) {
      return candidateHalf;
    }
  }
  return nextBar;
}

function cloneTransition(transition) {
  if (!transition) return null;
  return {
    targetLayer: transition.targetLayer,
    requestedAt: transition.requestedAt,
    commitTime: transition.commitTime,
    quantize: transition.quantize,
    resetSeqStep: transition.resetSeqStep,
    reason: transition.reason,
  };
}

/**
 * Create a bar-aligned dynamic BGM state machine reusing `bar_quantizer.js`.
 *
 * @param {object} [barQuantizer] Instance from `createBarQuantizer()`.
 * @param {object} [options]
 * @param {object} [options.initialState] Initial game state (defaults to TITLE).
 */
export function createBgmStateMachine(barQuantizer = null, options = {}) {
  const quantizer = barQuantizer && typeof barQuantizer.getNextBarTime === 'function'
    ? barQuantizer
    : createBarQuantizer({
        bpm: stepSecToBpm(TITLE_STEP_SEC),
        beatsPerBar: 4,
        startTime: 0,
        maxSegments: DEFAULT_MAX_SEGMENTS,
      });

  let currentLayer = resolveMusicLayer(options.initialState ?? { mode: 'TITLE' });
  let pendingTransition = null;
  let lastCommitTime = 0;
  let commitCount = 0;
  let coalescedCount = 0;

  function applyBpmAtBoundary(targetLayer, commitTime) {
    // Keep underlying bar clock steady during PAUSED/GAME_OVER so resuming
    // stays phase-aligned without adding unnecessary tempo segments.
    if (targetLayer.mode === 'PAUSED' || targetLayer.mode === 'GAME_OVER') {
      return;
    }
    const qState = quantizer.getState();
    const currentBpm = qState && Number.isFinite(qState.bpm) ? qState.bpm : 0;
    if (Math.abs(targetLayer.bpm - currentBpm) > BPM_CHANGE_EPS) {
      quantizer.setBpm(targetLayer.bpm, commitTime);
    }
  }

  function commitLayer(targetLayer, commitTime, reason) {
    const prevLayer = currentLayer;
    applyBpmAtBoundary(targetLayer, commitTime);
    currentLayer = targetLayer;
    lastCommitTime = commitTime;
    commitCount += 1;
    pendingTransition = null;
    return {
      committed: true,
      layer: currentLayer,
      prevLayer,
      commitTime,
      reason,
      resetSeqStep: targetLayer.resetSeqStep,
      barIndex: quantizer.getBarIndex(commitTime),
    };
  }

  /**
   * Request a transition toward the resolved layer for `gameState`.
   * Gameplay wave/weather changes wait for the next bar boundary.
   * Fever lifts respond within at most half a bar.
   * Rapid requests before a boundary coalesce cleanly without extra segments.
   *
   * @param {object} gameState
   * @param {number} [nowSec=0]
   */
  function requestState(gameState, nowSec = 0) {
    const t = sanitizeTime(nowSec, lastCommitTime);
    const targetLayer = resolveMusicLayer(gameState);

    if (layersEqual(targetLayer, currentLayer)) {
      // If a pending transition was queued earlier and the user reverted back,
      // cancel it so we never commit a stale state at the next bar.
      if (pendingTransition) {
        pendingTransition = null;
        coalescedCount += 1;
      }
      return {
        changed: false,
        committed: false,
        pending: null,
        layer: currentLayer,
      };
    }

    if (targetLayer.quantize === 'immediate') {
      const info = commitLayer(targetLayer, t, `${targetLayer.layerId}:immediate`);
      return {
        changed: true,
        committed: true,
        pending: null,
        layer: info.layer,
        commitTime: info.commitTime,
        resetSeqStep: info.resetSeqStep,
      };
    }

    const desiredCommitTime = computeCommitTime(quantizer, t, targetLayer.quantize);

    // If a future transition is already scheduled for this bar or earlier (e.g.
    // a half-bar Fever lift superseding a bar-aligned weather change), coalesce
    // onto it; if the previous pending boundary already passed without tick(),
    // advance cleanly to `desiredCommitTime` so commitTime is never in the past.
    if (pendingTransition && pendingTransition.commitTime > t + BOUNDARY_EPS) {
      const nextCommitTime = targetLayer.quantize === 'half_bar'
        ? Math.min(pendingTransition.commitTime, desiredCommitTime)
        : pendingTransition.commitTime;
      pendingTransition = {
        targetLayer,
        requestedAt: t,
        commitTime: nextCommitTime,
        quantize: targetLayer.quantize,
        resetSeqStep: targetLayer.resetSeqStep,
        reason: `${currentLayer.layerId}->${targetLayer.layerId}`,
      };
      coalescedCount += 1;
      return {
        changed: true,
        committed: false,
        pending: cloneTransition(pendingTransition),
        layer: currentLayer,
      };
    }

    pendingTransition = {
      targetLayer,
      requestedAt: t,
      commitTime: desiredCommitTime,
      quantize: targetLayer.quantize,
      resetSeqStep: targetLayer.resetSeqStep,
      reason: `${currentLayer.layerId}->${targetLayer.layerId}`,
    };

    return {
      changed: true,
      committed: false,
      pending: cloneTransition(pendingTransition),
      layer: currentLayer,
    };
  }

  /**
   * Advance the state machine clock and commit any queued transition once its
   * bar (or half-bar) boundary is reached.
   *
   * @param {number} [nowSec=0]
   */
  function tick(nowSec = 0) {
    const t = sanitizeTime(nowSec, lastCommitTime);
    if (pendingTransition && t + BOUNDARY_EPS >= pendingTransition.commitTime) {
      const { targetLayer, commitTime, reason } = pendingTransition;
      return commitLayer(targetLayer, commitTime, reason);
    }
    return {
      committed: false,
      layer: currentLayer,
      prevLayer: null,
      commitTime: null,
      reason: null,
      resetSeqStep: false,
      pending: cloneTransition(pendingTransition),
      barIndex: quantizer.getBarIndex(t),
    };
  }

  function getLayer() {
    return currentLayer;
  }

  function getPendingTransition() {
    return cloneTransition(pendingTransition);
  }

  function getDawnRitardandoStepSec(stepOffset = 0) {
    const idx = Math.max(0, Math.floor(stepOffset));
    if (idx >= DAWN_FINISH_RITARDANDO_STEPS.length) {
      return DAWN_FINISH_RITARDANDO_STEPS[DAWN_FINISH_RITARDANDO_STEPS.length - 1];
    }
    return DAWN_FINISH_RITARDANDO_STEPS[idx];
  }

  function reset(initialState = { mode: 'TITLE' }, nowSec = 0) {
    const t = sanitizeTime(nowSec, 0);
    currentLayer = resolveMusicLayer(initialState);
    pendingTransition = null;
    lastCommitTime = t;
    if (typeof quantizer.reset === 'function') {
      quantizer.reset({ bpm: currentLayer.bpm, startTime: t });
    }
    return getSnapshot();
  }

  function getSnapshot() {
    return {
      currentLayer,
      pendingTransition: cloneTransition(pendingTransition),
      commitCount,
      coalescedCount,
      barState: quantizer.getState(),
    };
  }

  function getBarQuantizer() {
    return quantizer;
  }

  return {
    requestState,
    tick,
    getLayer,
    getCurrentLayer: getLayer,
    getPendingTransition,
    getDawnRitardandoStepSec,
    reset,
    getSnapshot,
    getBarQuantizer,
  };
}
