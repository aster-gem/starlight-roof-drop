/**
 * src/audio.js — Full procedural Web Audio multi-stem synth (zero external assets)
 *
 * r6-3 Wave 2A (`R6-W2-AUDIO`) integration:
 *   - Integrates `score_book.js` (6-phrase / 96-step 5-part storybook score + `foldMusicalHz`
 *     + 8-step ascending `FEVER_PENTATONIC_HZ`)
 *   - Integrates `stem_mixer.js` (7+1 independent buses: bass, pad, melody, counter, perc,
 *     ambience, sfx + single-authority procedural cozy cabin ConvolverNode reverbSendBus
 *     + per-stem sidechain ducking + mute/solo probe controls)
 *   - Integrates `bgm_state_machine.js` (bar-aligned dynamic layers for TITLE, PLAYING waves,
 *     FEVER, POLAR_SQUALL, SILVER_STARFALL, CHIMNEY_RUSH, PAUSED 620Hz warm blanket,
 *     DAWN_FINISH ritardando, and GAME_OVER ending chord)
 *   - Fixes all r6-1-sfx / r6-1-bgm defects: pitch folding via `foldMusicalHz`, `noiseBurstAt`
 *     lowpass guard & Q clamp [0.5, 4.0], `toneAt` gain init + `audioStopFn` + 15ms linear
 *     fade-to-zero, 4-step `DIAL_CLICK`, `GOLDEN_WISH` harp harmonics, `RATCHET_TICK` wood
 *     ratchet + `forgeWarn`, `LID_SHATTERED` ice crystal micro-layer, `POLAR_SQUALL` wind
 *     capped at 0.11 / Q<=2.1, `COMBO_BREAK` (`prevCombo >= 3`), and `SETTLEMENT` deduping.
 *   - Preserves 100% backward compatibility with `getMusicboxStepInfo`, `voice_guard`,
 *     `bar_quantizer`, `reverb_dry_trim`, and all existing tests.
 */

import {
  createVoiceGuard,
  MAX_ACTIVE_VOICES,
  MAX_FUNDAMENTAL_HZ,
  SAFE_LOWPASS_CUTOFF_HZ,
  SAFE_GAIN_PEAK_CAP,
  MIN_FADE_OUT_SEC,
  VOICE_PRIORITY,
  clampFundamentalHz,
  clampLowpassCutoffHz,
  clampSafeGainPeak,
  shouldDropOvertone,
  applyLowpassGuard,
} from './audio/core/voice_guard.js';
import {
  createBarQuantizer,
  DEFAULT_MAX_SEGMENTS,
} from './audio/core/bar_quantizer.js';
import {
  createReverbDryTrimController,
} from './audio/core/reverb_dry_trim.js';
import {
  TOTAL_STEPS,
  FEVER_PENTATONIC_HZ,
  LEGACY_VERSE_A,
  foldMusicalHz,
  getOrchestrationStep,
} from './audio/stems/score_book.js';
import {
  createStemMixer,
  STEM_IDS,
} from './audio/stems/stem_mixer.js';
import {
  createBgmStateMachine,
  PAUSED_LOWPASS_HZ,
  PAUSED_GAIN_SCALE,
  GAME_OVER_CHORD_HZ,
} from './audio/stems/bgm_state_machine.js';

const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
const DIAL_CLICK_HZ = [293.66, 329.63, 392.0, 440.0];

// Warm decelerating harp-like Christmas Eve dawn resolution cadence (Cmaj9 -> Fmaj7 -> G9sus4 -> Cmaj7)
const DAWN_CADENCE_HZ = [
  523.25, 659.25, 783.99, 987.77,
  349.23, 523.25, 659.25, 880.00,
  392.00, 587.33, 783.99, 880.00,
  523.25, 659.25, 783.99, 1046.50,
];
const DAWN_BASS_HZ = [
  130.81, null, null, null,
  174.61, null, null, null,
  196.00, null, null, null,
  130.81, null, null, null,
];
const DAWN_TOTAL_SEC = 3 * 92; // 276s

// Chime & SFX high-frequency soft ceilings (strictly <= SAFE_LOWPASS_CUTOFF_HZ)
const CHIME_SAFE_MAX_HZ = 2800;
const IMPACT_LOWPASS_HZ = 2200;
const RATCHET_COOLDOWN_MS = 70;
const SETTLEMENT_DEDUPE_MS = 180;
const MASTER_NOMINAL_GAIN = 0.29;
const BACKGROUND_FADE_SEC = 0.06;

export const SUPPORTED_AUDIO_EVENT_TYPES = Object.freeze([
  'GIFT_DROPPED',
  'FORGE_READY',
  'GIFT_SCORED',
  'PERFECT_DROP',
  'GOLDEN_WISH',
  'LID_SHATTERED',
  'LID_BLOCKED',
  'LANTERN_RUNG',
  'BELL_RUNG',
  'BELL_SHATTER_RING',
  'ORNAMENT_SHATTER',
  'ROOF_THUD',
  'GIFT_MISSED',
  'WIND_TELEGRAPH',
  'FEVER_START',
  'LIFE_RESTORED',
  'LIFE_LOST',
  'STAR_BRIDGE',
  'ECHO_CATCH',
  'EMOTE',
  'EMOTE_DUET',
  'WISH_STAR_CAUGHT',
  'REMATCH_TICK',
  'AURORA_NOVA',
  'DAWN_START',
  'WEATHER_START',
  'DAWN_COMPLETE',
  'POND_SKIM',
  'GAME_OVER',
  'CHARGE_SLAM',
  'BANK_SHOT',
  'POND_SKIP',
  'ICE_BOUNCE',
  'ICE_SHATTER',
  'FIREWORK_WARN',
  'FIREWORK_DEFUSED',
  'BLESSING_PICKED',
  'SNOWBALL_SHATTER',
  'SNOWBALL_EXTINGUISH',
  'UPDRAFT_BURST',
  'PACT_SIGNED',
  'SLINGSHOT_TWANG',
  'BULLET_CAM',
  'PUZZLE_REWIND',
  'PUZZLE_CLEAR',
  'GRAZE',
  'DIAL_CLICK',
  'BELLTOWER_SHIELD_BREAK',
  'BELLTOWER_CHIME',
  'BELLTOWER_VICTORY',
  'AURORA_NOVA_END',
  // R2-SFX-02 / R2-SFX-06 / R2-SFX-08 additions
  'RATCHET_TICK',
  'COMBO_BREAK',
  'PAUSE',
  'PAUSED',
  'RESUME',
  'RESUMED',
  'SETTLEMENT',
  'ROUND_SUMMARY',
]);

/**
 * Replace raw harsh oscillator waveforms (`sawtooth`/`square`) with warm equivalents.
 */
function softenWaveform(type) {
  if (type === 'sawtooth' || type === 'square') return 'triangle';
  return type || 'sine';
}

function clampQ(q, fallback = 1.0) {
  const val = Number.isFinite(q) ? q : fallback;
  return Math.max(0.5, Math.min(4.0, val));
}

function safeMusicalPitch(freqHz, maxHz = SAFE_LOWPASS_CUTOFF_HZ, minHz = 40) {
  const folded = foldMusicalHz(freqHz, maxHz);
  if (folded === null) return Math.max(minHz, Math.min(maxHz, 440));
  return Math.max(minHz, folded);
}

/**
 * Pure musicbox sequencer step evaluator (safe for Node unit tests & browser).
 * Preserves 100% backward compatibility with `tests/audio.test.mjs` and `tests/weather.test.mjs`.
 */
export function getMusicboxStepInfo(step, waveId = 'QUIET_VILLAGE', feverActive = false, elapsedSec = 0, options = null) {
  const s = ((step | 0) % 16 + 16) % 16;
  const isGusty = waveId === 'GUSTY_RIDGE';
  const isFestival = waveId === 'FESTIVAL_RUSH';
  const isQuiet = waveId === 'QUIET_VILLAGE' || waveId === 'DAWN_BREATHER' || (!isGusty && !isFestival);

  const octave = feverActive ? 2 : 1;
  const rawMelody = LEGACY_VERSE_A.melodyHz[s];
  // Quiet village plays a slightly sparser single-bell lullaby
  const playMelody = rawMelody !== null && (!isQuiet || s % 4 === 0 || s === 10 || s === 12);
  const melodyHz = playMelody ? rawMelody * octave : null;

  const bassHz = (!isQuiet || feverActive) ? LEGACY_VERSE_A.bassHz[s] : null;
  const counterHz = (isFestival || feverActive) && LEGACY_VERSE_A.counterHz[s] !== null
    ? LEGACY_VERSE_A.counterHz[s] * (feverActive ? 2 : 1)
    : null;

  const hasSleighBell = feverActive
    ? (s % 2 === 0)
    : (isFestival ? (s % 2 === 1) : (isGusty && s % 4 === 2));

  const endless = Boolean(options && options.endlessMode);
  const weatherId = options && options.weatherId ? options.weatherId : null;
  const inDawnCadence = !endless && Number.isFinite(elapsedSec) && elapsedSec >= DAWN_TOTAL_SEC - 10 && elapsedSec < DAWN_TOTAL_SEC + 1;
  if (inDawnCadence) {
    const p = Math.max(0, Math.min(1, (elapsedSec - (DAWN_TOTAL_SEC - 10)) / 10));
    const cadenceStepSec = 0.31 + p * 0.25; // Smoothly decelerate 0.31s -> 0.56s
    return {
      step: s,
      melodyHz: DAWN_CADENCE_HZ[s],
      bassHz: DAWN_BASS_HZ[s],
      counterHz: s >= 12 ? foldMusicalHz(DAWN_CADENCE_HZ[s] * 1.5, CHIME_SAFE_MAX_HZ) : null,
      hasSleighBell: s === 0 || s === 12,
      octave: 1,
      stepSec: cadenceStepSec,
      shimmer: true,
      cadence: true,
      cadenceProgress: p,
    };
  }

  return {
    step: s,
    melodyHz,
    bassHz,
    counterHz,
    hasSleighBell,
    octave,
    stepSec: feverActive ? 0.245 : (isFestival ? 0.265 : (weatherId === 'SILVER_STARFALL' ? 0.325 : 0.295)),
    shimmer: Boolean(feverActive || weatherId === 'SILVER_STARFALL'),
    cadence: false,
    cadenceProgress: 0,
  };
}

function stepSecToBpm(stepSec) {
  const safeStep = Number.isFinite(stepSec) && stepSec > 0.05 ? stepSec : 0.295;
  // 4 sixteenth-note steps per beat -> beatSec = stepSec * 4
  return 60 / (safeStep * 4);
}

export function createAudioSynth() {
  let ctx = null;
  let stemMixer = null;
  let windSource = null;
  let windFilter = null;
  let windGain = null;
  let noiseBuffer = null;
  let windStarted = false;
  let muted = false;
  let paused = false;
  let suspendedForBg = false;
  let suspendInFlight = false;
  let resumeInFlight = false;
  let lastRatchetMs = -Infinity;
  let lastDawnCompleteMs = -Infinity;
  let lastSettlementMs = -Infinity;
  let lastAmbienceTime = 0;
  let goldenWishDensityBoostTimer = 0;
  let lastAppliedLayerId = null;
  let dawnStepCounter = 0;
  let gameOverChordPlayed = false;

  // Core Wave 1/2 safety & musicality modules (zero orphan dead code)
  const voiceGuard = createVoiceGuard({
    maxVoices: MAX_ACTIVE_VOICES,
    lowpassCutoffHz: SAFE_LOWPASS_CUTOFF_HZ,
    maxFundamentalHz: MAX_FUNDAMENTAL_HZ,
    safeGainPeakCap: SAFE_GAIN_PEAK_CAP,
  });
  const barQuantizer = createBarQuantizer({
    bpm: stepSecToBpm(0.295),
    beatsPerBar: 4,
    startTime: 0,
    maxSegments: DEFAULT_MAX_SEGMENTS,
  });
  const reverbTrim = createReverbDryTrimController();
  const bgmFsm = createBgmStateMachine(barQuantizer, {
    initialState: { mode: 'TITLE' },
  });

  // 96-step multi-stem sequencer state
  let seqStep = 0;
  let nextNoteTime = 0;
  let seqRunning = false;

  function createNoiseBuffer(audioCtx) {
    const length = audioCtx.sampleRate * 2;
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    // Soft pink-ish filtered noise for cozy winter wind & brush perc
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.06) * 2.2));
    }
    return buffer;
  }

  function getBusForStem(stemId = 'sfx') {
    if (!stemMixer) return null;
    return stemMixer.getStemInput(stemId) || stemMixer.sfxBus || stemMixer.masterGain || null;
  }

  function getCurrentMasterTargetGain(layerGainScale = 1.0) {
    if (muted || suspendedForBg) return 0;
    const scale = paused ? PAUSED_GAIN_SCALE : (Number.isFinite(layerGainScale) ? layerGainScale : 1.0);
    return Math.max(0, Math.min(1, MASTER_NOMINAL_GAIN * scale));
  }

  function triggerDuckSafe(level = 'medium') {
    if (!stemMixer || typeof stemMixer.triggerDuck !== 'function') return null;
    try {
      return stemMixer.triggerDuck(level);
    } catch {
      return null;
    }
  }

  function getEventTimeMs() {
    return ctx ? ctx.currentTime * 1000 : Date.now();
  }

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
      stemMixer = createStemMixer(ctx, reverbTrim, {
        destination: ctx.destination,
        masterGain: muted ? 0 : MASTER_NOMINAL_GAIN,
        masterLowpassHz: SAFE_LOWPASS_CUTOFF_HZ,
      });

      barQuantizer.reset({ bpm: stepSecToBpm(0.295), startTime: ctx.currentTime });
      bgmFsm.reset({ mode: 'TITLE' }, ctx.currentTime);
      lastAppliedLayerId = 'TITLE';
      dawnStepCounter = 0;
      gameOverChordPlayed = false;

      noiseBuffer = createNoiseBuffer(ctx);
      startWindBed();
      return ctx;
    } catch {
      return null;
    }
  }

  function startWindBed() {
    const ambienceInput = getBusForStem('ambience');
    if (windStarted || !ctx || !ambienceInput || !noiseBuffer) return;
    try {
      windSource = ctx.createBufferSource();
      windSource.buffer = noiseBuffer;
      windSource.loop = true;

      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 260;
      windFilter.Q.value = 1.6;

      windGain = ctx.createGain();
      windGain.gain.value = 0.0001;

      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(ambienceInput);
      windSource.start();
      windStarted = true;
    } catch {
      // Fail gracefully on restricted environments
    }
  }

  function updateReverbBus(sceneDensity, dt) {
    if (stemMixer && typeof stemMixer.updateReverbTrim === 'function') {
      try {
        return stemMixer.updateReverbTrim(sceneDensity, dt);
      } catch {
        // Ignore on restricted environments
      }
    }
    return reverbTrim.update(sceneDensity, dt);
  }

  function toneAt(
    freq,
    startTime,
    duration,
    type = 'sine',
    gainPeak = 0.22,
    endFreq = null,
    {
      priority = VOICE_PRIORITY.CLAIM_CUE,
      channel = 'sfx',
      stem = 'sfx',
      maxHz = SAFE_LOWPASS_CUTOFF_HZ,
    } = {}
  ) {
    const targetBus = getBusForStem(stem);
    if (muted || !ctx || !targetBus || ctx.state !== 'running') return;

    const safeFilterCutoff = clampLowpassCutoffHz(maxHz, SAFE_LOWPASS_CUTOFF_HZ);
    const safeFreq = safeMusicalPitch(freq, safeFilterCutoff, 40);
    const safeEndFreq = endFreq !== null ? safeMusicalPitch(endFreq, safeFilterCutoff, 40) : null;
    const safeGain = clampSafeGainPeak(gainPeak, SAFE_GAIN_PEAK_CAP);
    const safeType = softenWaveform(type);
    const safeDuration = Math.max(0.025, Number.isFinite(duration) ? duration : 0.12);
    const attackSec = Math.min(0.012, Math.max(0.008, safeDuration * 0.22));
    const releaseSec = Math.max(MIN_FADE_OUT_SEC, 0.020);
    const endTime = startTime + safeDuration;
    const fadeStart = Math.max(startTime + attackSec, endTime - releaseSec);
    const stopAt = endTime + 0.01;

    try {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();

      // Initialize gain cleanly before acquiring voice slot so steals never click
      g.gain.setValueAtTime(0.0001, startTime);

      const acquired = voiceGuard.acquire({
        channel,
        priority,
        nowSec: ctx.currentTime,
        startedAt: startTime,
        gainNode: g,
        filterNode: filter,
        filterCutoffHz: safeFilterCutoff,
        sourceNode: osc,
        audioStopFn: (t) => {
          try { osc.stop(t); } catch {}
        },
        stopFn: () => {
          try { osc.disconnect(); filter.disconnect(); g.disconnect(); } catch {}
        },
      });
      if (!acquired.accepted) {
        try { osc.disconnect(); filter.disconnect(); g.disconnect(); } catch {}
        return;
      }

      applyLowpassGuard(filter, safeFilterCutoff, {
        maxCutoffHz: SAFE_LOWPASS_CUTOFF_HZ,
        atTimeSec: startTime,
      });

      osc.type = safeType;
      osc.frequency.setValueAtTime(safeFreq, startTime);
      if (safeEndFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(safeEndFreq, endTime);
      }

      g.gain.linearRampToValueAtTime(safeGain, startTime + attackSec);
      if (fadeStart > startTime + attackSec + 0.002) {
        g.gain.exponentialRampToValueAtTime(Math.max(0.0005, safeGain * 0.22), fadeStart);
      }
      g.gain.linearRampToValueAtTime(0, endTime);

      osc.onended = () => {
        voiceGuard.release(acquired.voice.id, ctx ? ctx.currentTime : startTime);
        try { osc.disconnect(); filter.disconnect(); g.disconnect(); } catch {}
      };

      osc.connect(filter);
      filter.connect(g);
      g.connect(targetBus);
      osc.start(startTime);
      osc.stop(stopAt);
    } catch {
      // Ignore Web Audio failures gracefully
    }
  }

  function tone(freq, duration, type = 'sine', gainPeak = 0.22, endFreq = null, delay = 0, opts = undefined) {
    if (!ctx) return;
    toneAt(freq, ctx.currentTime + delay, duration, type, gainPeak, endFreq, opts);
  }

  function noiseBurstAt(
    startTime,
    duration,
    freq,
    Q,
    gainPeak,
    {
      priority = VOICE_PRIORITY.AMBIENT_BELL,
      channel = 'sfx',
      stem = 'sfx',
      maxHz = SAFE_LOWPASS_CUTOFF_HZ,
    } = {}
  ) {
    const targetBus = getBusForStem(stem);
    if (muted || !ctx || !targetBus || !noiseBuffer || ctx.state !== 'running') return;

    const safeFilterCutoff = clampLowpassCutoffHz(maxHz, SAFE_LOWPASS_CUTOFF_HZ);
    const safeFreq = clampLowpassCutoffHz(freq, safeFilterCutoff);
    const safeQ = clampQ(Q, 1.0);
    const safeGain = clampSafeGainPeak(gainPeak, SAFE_GAIN_PEAK_CAP);
    const safeDuration = Math.max(0.025, Number.isFinite(duration) ? duration : 0.08);
    const attackSec = Math.min(0.010, Math.max(0.008, safeDuration * 0.22));
    const releaseSec = Math.max(MIN_FADE_OUT_SEC, 0.018);
    const endTime = startTime + safeDuration;
    const fadeStart = Math.max(startTime + attackSec, endTime - releaseSec);
    const stopAt = endTime + 0.01;

    try {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(safeFreq, startTime);
      filter.Q.value = safeQ;

      const lpGuard = ctx.createBiquadFilter();
      applyLowpassGuard(lpGuard, safeFilterCutoff, {
        maxCutoffHz: SAFE_LOWPASS_CUTOFF_HZ,
        atTimeSec: startTime,
      });

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, startTime);

      const acquired = voiceGuard.acquire({
        channel,
        priority,
        nowSec: ctx.currentTime,
        startedAt: startTime,
        gainNode: g,
        filterNode: lpGuard,
        filterCutoffHz: safeFilterCutoff,
        sourceNode: src,
        audioStopFn: (t) => {
          try { src.stop(t); } catch {}
        },
        stopFn: () => {
          try { src.disconnect(); filter.disconnect(); lpGuard.disconnect(); g.disconnect(); } catch {}
        },
      });
      if (!acquired.accepted) {
        try { src.disconnect(); filter.disconnect(); lpGuard.disconnect(); g.disconnect(); } catch {}
        return;
      }

      g.gain.linearRampToValueAtTime(safeGain, startTime + attackSec);
      if (fadeStart > startTime + attackSec + 0.002) {
        g.gain.exponentialRampToValueAtTime(Math.max(0.0005, safeGain * 0.2), fadeStart);
      }
      g.gain.linearRampToValueAtTime(0, endTime);

      src.onended = () => {
        voiceGuard.release(acquired.voice.id, ctx ? ctx.currentTime : startTime);
        try { src.disconnect(); filter.disconnect(); lpGuard.disconnect(); g.disconnect(); } catch {}
      };

      src.connect(filter);
      filter.connect(lpGuard);
      lpGuard.connect(g);
      g.connect(targetBus);
      src.start(startTime);
      src.stop(stopAt);
    } catch {
      // Ignore Web Audio failures gracefully
    }
  }

  function noiseBurst(duration, freq, Q, gainPeak, delay = 0, opts = undefined) {
    if (!ctx) return;
    noiseBurstAt(ctx.currentTime + delay, duration, freq, Q, gainPeak, opts);
  }

  function scheduleGoldenWishHarp(rootHz, startTime, gainScale = 1.0) {
    const base = safeMusicalPitch(rootHz, MAX_FUNDAMENTAL_HZ, 110);
    const fifth = safeMusicalPitch(base * 1.498, MAX_FUNDAMENTAL_HZ, 110);
    const oct = safeMusicalPitch(base * 2.0, MAX_FUNDAMENTAL_HZ, 110);
    const g0 = Math.min(0.12, clampSafeGainPeak(0.105 * gainScale, SAFE_GAIN_PEAK_CAP));
    const g1 = Math.min(0.11, clampSafeGainPeak(0.090 * gainScale, SAFE_GAIN_PEAK_CAP));
    const g2 = Math.min(0.095, clampSafeGainPeak(0.080 * gainScale, SAFE_GAIN_PEAK_CAP));
    toneAt(base, startTime, 0.36, 'sine', g0, null, {
      priority: VOICE_PRIORITY.FLIP_CUE,
      maxHz: CHIME_SAFE_MAX_HZ,
    });
    toneAt(fifth, startTime + 0.055, 0.38, 'sine', g1, null, {
      priority: VOICE_PRIORITY.CLAIM_CUE,
      maxHz: CHIME_SAFE_MAX_HZ,
    });
    toneAt(oct, startTime + 0.11, 0.44, 'sine', g2, null, {
      priority: VOICE_PRIORITY.AMBIENT_BELL,
      maxHz: CHIME_SAFE_MAX_HZ,
    });
  }

  function scheduleMusicboxBell(freq, startTime, gainPeak, shimmer, stem = 'melody') {
    const safeFreq = safeMusicalPitch(freq, MAX_FUNDAMENTAL_HZ, 80);
    const safeGain = Math.min(0.13, clampSafeGainPeak(gainPeak, SAFE_GAIN_PEAK_CAP));
    const stemChannel = `bgm_${stem}`;
    toneAt(safeFreq, startTime, shimmer ? 0.56 : 0.44, 'sine', safeGain, null, {
      priority: VOICE_PRIORITY.AMBIENT_BELL,
      channel: stemChannel,
      stem,
      maxHz: CHIME_SAFE_MAX_HZ,
    });
    const thirdHarmonic = safeFreq * 3.0;
    if (!shouldDropOvertone(thirdHarmonic, SAFE_LOWPASS_CUTOFF_HZ)) {
      toneAt(thirdHarmonic, startTime, 0.14, 'sine', safeGain * 0.18, null, {
        priority: VOICE_PRIORITY.OVERTONE_BED,
        channel: stemChannel,
        stem,
        maxHz: SAFE_LOWPASS_CUTOFF_HZ,
      });
    }
    if (shimmer) {
      toneAt(safeMusicalPitch(safeFreq * 1.0035, CHIME_SAFE_MAX_HZ, 80), startTime + 0.008, 0.48, 'sine', safeGain * 0.42, null, {
        priority: VOICE_PRIORITY.OVERTONE_BED,
        channel: stemChannel,
        stem,
        maxHz: CHIME_SAFE_MAX_HZ,
      });
      toneAt(safeMusicalPitch(safeFreq * 0.5, CHIME_SAFE_MAX_HZ, 80), startTime, 0.34, 'triangle', safeGain * 0.24, null, {
        priority: VOICE_PRIORITY.OVERTONE_BED,
        channel: stemChannel,
        stem,
        maxHz: CHIME_SAFE_MAX_HZ,
      });
    }
  }

  function scheduleEndingChord(startTime) {
    const chord = GAME_OVER_CHORD_HZ;
    for (let i = 0; i < chord.length; i++) {
      const endingStem = i === 0 ? 'bass' : 'pad';
      toneAt(chord[i], startTime + i * 0.065, 1.35, i === 0 ? 'triangle' : 'sine', i === 0 ? 0.075 : 0.055, null, {
        priority: VOICE_PRIORITY.AMBIENT_BELL,
        channel: `bgm_${endingStem}`,
        stem: endingStem,
        maxHz: 1450,
      });
    }
  }

  function buildEnabledStemMap(layer) {
    const map = {};
    const weights = layer && layer.stemWeights ? layer.stemWeights : null;
    for (const id of ['bass', 'pad', 'melody', 'counter', 'perc']) {
      map[id] = weights ? (weights[id] || 0) > 0 : true;
    }
    return map;
  }

  function scheduleStemStep(stepData, stepTime, layer) {
    if (!stepData || !layer) return;
    const weights = layer.stemWeights || {};
    const swingTime = stepTime + (stepData.swingOffsetSec || 0);

    // 1. BASS stem (80-280Hz cello/plucked foundation)
    if (stepData.bass && (weights.bass || 0) > 0) {
      const bassGain = Math.min(0.18, 0.130 * stepData.bass.velocity * (weights.bass || 1));
      toneAt(stepData.bass.hz, stepTime, Math.min(0.95, stepData.bass.durSec), 'triangle', bassGain, null, {
        priority: VOICE_PRIORITY.OVERTONE_BED,
        channel: 'bgm_bass',
        stem: 'bass',
        maxHz: 320,
      });
    }

    // 2. PAD stem (warm sustained chords: maj7 / add9 / m7 / sus4->3)
    if (stepData.pad && (weights.pad || 0) > 0) {
      const notes = Array.isArray(stepData.pad.notesHz) ? stepData.pad.notesHz : [];
      const padLimit = Math.min(3, notes.length);
      const padGain = Math.min(0.075, 0.056 * stepData.pad.velocity * (weights.pad || 1));
      const padLp = Math.min(920, stepData.pad.lowpassHz || 860);
      const padDur = Math.min(1.6, Math.max(0.28, stepData.pad.durSec));
      for (let i = 0; i < padLimit; i++) {
        toneAt(notes[i], stepTime + i * 0.012, padDur, i === 0 ? 'triangle' : 'sine', padGain, null, {
          priority: VOICE_PRIORITY.OVERTONE_BED,
          channel: 'bgm_pad',
          stem: 'pad',
          maxHz: padLp,
        });
      }
    }

    // 3. LEAD MELODY stem (crystal music-box / xylophone with swing + accent)
    if (stepData.melody && (weights.melody || 0) > 0) {
      const melGain = Math.min(0.12, 0.092 * stepData.melody.velocity * (weights.melody || 1));
      scheduleMusicboxBell(stepData.melody.hz, swingTime, melGain, Boolean(layer.shimmer), 'melody');
    }

    // 4. COUNTER-MELODY stem (celesta / soft-woodwind polyphonic answer)
    if (stepData.counter && (weights.counter || 0) > 0) {
      const ctrGain = Math.min(0.16, 0.145 * Math.max(0.55, stepData.counter.velocity) * (weights.counter || 1));
      const ctrDur = Math.min(0.56, stepData.counter.durSec);
      toneAt(stepData.counter.hz, swingTime + 0.014, ctrDur, 'triangle', ctrGain, null, {
        priority: VOICE_PRIORITY.AMBIENT_BELL,
        channel: 'bgm_counter',
        stem: 'counter',
        maxHz: 2200,
      });
    }

    // 5. PERCUSSION & BELLS stem (sleighBell, brush, shaker, triangle)
    if (stepData.perc && (weights.perc || 0) > 0) {
      const pv = stepData.perc.velocity * (weights.perc || 1);
      if (stepData.perc.sleighBell) {
        noiseBurstAt(swingTime, 0.10, layer.shimmer ? 2750 : 2450, 1.05, Math.min(0.27, 0.25 * pv), {
          priority: VOICE_PRIORITY.AMBIENT_BELL,
          channel: 'bgm_perc',
          stem: 'perc',
          maxHz: 3150,
        });
        toneAt(layer.shimmer ? 1760 : 1567.98, swingTime, 0.20, 'triangle', Math.min(0.17, 0.145 * pv), null, {
          priority: VOICE_PRIORITY.AMBIENT_BELL,
          channel: 'bgm_perc',
          stem: 'perc',
          maxHz: 3150,
        });
      }
      if (stepData.perc.brush) {
        noiseBurstAt(stepTime, 0.13, 1120, 0.85, Math.min(0.26, 0.24 * pv), {
          priority: VOICE_PRIORITY.AMBIENT_BELL,
          channel: 'bgm_perc',
          stem: 'perc',
          maxHz: 2800,
        });
      }
      if (stepData.perc.shaker) {
        noiseBurstAt(swingTime + 0.008, 0.09, 2150, 0.95, Math.min(0.24, 0.21 * pv), {
          priority: VOICE_PRIORITY.AMBIENT_BELL,
          channel: 'bgm_perc',
          stem: 'perc',
          maxHz: 3100,
        });
      }
      if (stepData.perc.triangle) {
        toneAt(1567.98, stepTime, 0.42, 'triangle', Math.min(0.22, 0.195 * pv), null, {
          priority: VOICE_PRIORITY.AMBIENT_BELL,
          channel: 'bgm_perc',
          stem: 'perc',
          maxHz: 3150,
        });
      }
    }
  }

  function applyLayerMix(layer, nowSec) {
    if (!stemMixer || !layer) return;
    const targetCutoff = paused ? PAUSED_LOWPASS_HZ : layer.lowpassHz;
    stemMixer.setMasterLowpassHz(targetCutoff);
    stemMixer.setMasterGain(getCurrentMasterTargetGain(layer.gainScale), 0.04);
    if (layer.layerId !== lastAppliedLayerId) {
      lastAppliedLayerId = layer.layerId;
      if (layer.layerId === 'GAME_OVER' && !gameOverChordPlayed) {
        gameOverChordPlayed = true;
        scheduleEndingChord(nowSec + 0.02);
      } else if (layer.layerId !== 'GAME_OVER') {
        gameOverChordPlayed = false;
      }
      if (layer.layerId === 'DAWN_FINISH') {
        dawnStepCounter = 0;
      }
    }
  }

  function stepMusicbox(state) {
    if (!ctx || muted || suspendedForBg || ctx.state !== 'running' || !state) {
      seqRunning = false;
      return;
    }

    const now = ctx.currentTime;
    const fsmState = {
      mode: paused ? 'PAUSED' : (state.mode || 'TITLE'),
      waveId: state.waveId,
      weatherEvent: state.weatherEvent,
      weatherId: state.weatherId || (state.weatherEvent ? state.weatherEvent.id : null),
      feverActive: Boolean(state.feverActive),
      paused,
    };

    bgmFsm.requestState(fsmState, now);
    const tickRes = bgmFsm.tick(now);
    const layer = tickRes.layer || bgmFsm.getLayer();
    if (tickRes.committed && tickRes.resetSeqStep) {
      seqStep = 0;
      dawnStepCounter = 0;
    }
    applyLayerMix(layer, now);

    // Keep sequencing quiet during PAUSED (620Hz warm blanket holds silence cleanly) or GAME_OVER
    if (paused || layer.mode === 'PAUSED' || layer.mode === 'GAME_OVER') {
      seqRunning = false;
      return;
    }

    const enabledStems = buildEnabledStemMap(layer);
    const layerConfig = {
      waveId: layer.waveId || state.waveId || 'QUIET_VILLAGE',
      weatherId: layer.weatherId || (state.weatherEvent ? state.weatherEvent.id : null),
      feverActive: Boolean(layer.feverActive),
      minorColor: layer.tonality === 'dorian_minor',
      stepSec: layer.mode === 'DAWN_FINISH'
        ? bgmFsm.getDawnRitardandoStepSec(dawnStepCounter)
        : layer.stepSec,
      maxFundamentalHz: MAX_FUNDAMENTAL_HZ,
      enabledStems,
    };

    if (!seqRunning || nextNoteTime < now - 0.15) {
      seqRunning = true;
      nextNoteTime = Math.max(now + 0.02, barQuantizer.getNextBeatTime(now));
    }

    const scheduleHorizon = now + 0.10;
    let safetySteps = 0;
    while (nextNoteTime < scheduleHorizon && safetySteps < 6) {
      const stepData = getOrchestrationStep(seqStep, layerConfig);
      scheduleStemStep(stepData, nextNoteTime, layer);

      const stepDur = layer.mode === 'DAWN_FINISH'
        ? bgmFsm.getDawnRitardandoStepSec(dawnStepCounter++)
        : stepData.stepSec;
      nextNoteTime += Math.max(0.08, stepDur);
      seqStep = (seqStep + 1) % TOTAL_STEPS;
      safetySteps++;
    }
  }

  function playUiCue(kind) {
    if (!ctx || muted || ctx.state !== 'running') return;
    if (kind === 'PAUSE') {
      tone(587.33, 0.11, 'triangle', 0.11, 440.0, 0, { priority: VOICE_PRIORITY.FLIP_CUE });
      tone(440.0, 0.14, 'sine', 0.09, null, 0.055, { priority: VOICE_PRIORITY.FLIP_CUE });
    } else if (kind === 'RESUME') {
      tone(440.0, 0.10, 'triangle', 0.11, 587.33, 0, { priority: VOICE_PRIORITY.FLIP_CUE });
      tone(659.25, 0.14, 'sine', 0.10, null, 0.05, { priority: VOICE_PRIORITY.FLIP_CUE });
    } else if (kind === 'SETTLEMENT') {
      tone(523.25, 0.16, 'triangle', 0.11, null, 0, { priority: VOICE_PRIORITY.FLIP_CUE });
      tone(659.25, 0.18, 'sine', 0.10, null, 0.07, { priority: VOICE_PRIORITY.FLIP_CUE });
      tone(783.99, 0.24, 'sine', 0.11, null, 0.14, { priority: VOICE_PRIORITY.FLIP_CUE });
    }
  }

  function getComboPitch(combo, feverActive) {
    const idxRaw = (Number.isFinite(combo) ? combo : 1) - 1;
    if (feverActive) {
      const idx = Math.min(FEVER_PENTATONIC_HZ.length - 1, Math.max(0, idxRaw));
      return clampFundamentalHz(FEVER_PENTATONIC_HZ[idx], MAX_FUNDAMENTAL_HZ);
    }
    const idx = Math.min(PENTATONIC_HZ.length - 1, Math.max(0, idxRaw));
    return clampFundamentalHz(PENTATONIC_HZ[idx], MAX_FUNDAMENTAL_HZ);
  }

  return {
    unlock() {
      const c = ensureContext();
      if (c && c.state === 'suspended' && !suspendedForBg) {
        c.resume().catch(() => {});
      }
    },

    setMuted(next) {
      muted = Boolean(next);
      if (stemMixer && ctx) {
        stemMixer.setMasterGain(getCurrentMasterTargetGain(bgmFsm.getLayer().gainScale), 0.02);
      }
      if (muted) {
        seqRunning = false;
      }
    },

    isMuted() {
      return muted;
    },

    setPaused(next) {
      const nextPaused = Boolean(next);
      if (nextPaused === paused) return;
      paused = nextPaused;
      if (paused) {
        seqRunning = false;
        if (ctx) {
          bgmFsm.requestState({ mode: 'PAUSED', paused: true }, ctx.currentTime);
          bgmFsm.tick(ctx.currentTime);
          if (stemMixer) {
            stemMixer.setMasterLowpassHz(PAUSED_LOWPASS_HZ);
            stemMixer.setMasterGain(getCurrentMasterTargetGain(PAUSED_GAIN_SCALE), 0.04);
          }
          if (windGain) {
            windGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
          }
        }
        playUiCue('PAUSE');
      } else {
        if (ctx) {
          bgmFsm.requestState({ mode: 'PLAYING', paused: false }, ctx.currentTime);
          const layer = bgmFsm.tick(ctx.currentTime).layer || bgmFsm.getLayer();
          if (stemMixer) {
            stemMixer.setMasterLowpassHz(layer.lowpassHz);
            stemMixer.setMasterGain(getCurrentMasterTargetGain(layer.gainScale), 0.04);
          }
        }
        playUiCue('RESUME');
      }
    },

    isPaused() {
      return paused;
    },

    suspendForBackground(fadeMs = 60) {
      suspendedForBg = true;
      seqRunning = false;
      if (!ctx || suspendInFlight) return Promise.resolve(false);
      const fadeSec = Math.max(BACKGROUND_FADE_SEC, (Number.isFinite(fadeMs) ? fadeMs : 60) / 1000);
      try {
        if (stemMixer && stemMixer.masterGain) {
          stemMixer.masterGain.gain.cancelScheduledValues(ctx.currentTime);
          stemMixer.masterGain.gain.setValueAtTime(
            muted ? 0 : getCurrentMasterTargetGain(bgmFsm.getLayer().gainScale),
            ctx.currentTime
          );
          stemMixer.masterGain.gain.linearRampToValueAtTime(0, ctx.currentTime + fadeSec);
        }
        if (windGain) {
          windGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.02);
        }
      } catch {
        // Ignore
      }
      if (ctx.state === 'suspended' || typeof ctx.suspend !== 'function') {
        return Promise.resolve(true);
      }
      suspendInFlight = true;
      return Promise.resolve(ctx.suspend())
        .then(() => true)
        .catch(() => false)
        .finally(() => {
          suspendInFlight = false;
        });
    },

    resumeFromBackground(fadeMs = 60) {
      suspendedForBg = false;
      if (!ctx || resumeInFlight) return Promise.resolve(false);
      const fadeSec = Math.max(BACKGROUND_FADE_SEC, (Number.isFinite(fadeMs) ? fadeMs : 60) / 1000);
      const fadeIn = () => {
        try {
          if (stemMixer && stemMixer.masterGain && !muted) {
            const target = getCurrentMasterTargetGain(bgmFsm.getLayer().gainScale);
            stemMixer.masterGain.gain.cancelScheduledValues(ctx.currentTime);
            stemMixer.masterGain.gain.setValueAtTime(0, ctx.currentTime);
            stemMixer.masterGain.gain.linearRampToValueAtTime(target, ctx.currentTime + fadeSec);
          }
        } catch {
          // Ignore
        }
      };
      if (ctx.state !== 'suspended' || typeof ctx.resume !== 'function') {
        fadeIn();
        return Promise.resolve(true);
      }
      resumeInFlight = true;
      return Promise.resolve(ctx.resume())
        .then(() => {
          fadeIn();
          return true;
        })
        .catch(() => false)
        .finally(() => {
          resumeInFlight = false;
        });
    },

    dispose() {
      seqRunning = false;
      paused = false;
      suspendedForBg = false;
      const nowSec = ctx ? ctx.currentTime : 0;
      voiceGuard.releaseAll(nowSec);
      try {
        if (windSource) {
          windSource.stop(nowSec + 0.02);
          windSource.disconnect();
        }
        if (windFilter) windFilter.disconnect();
        if (windGain) windGain.disconnect();
        if (stemMixer && typeof stemMixer.dispose === 'function') {
          stemMixer.dispose();
        }
        if (ctx && typeof ctx.close === 'function' && ctx.state !== 'closed') {
          ctx.close().catch(() => {});
        }
      } catch {
        // Ignore cleanup errors
      }
      windSource = null;
      windFilter = null;
      windGain = null;
      stemMixer = null;
      noiseBuffer = null;
      windStarted = false;
      lastAppliedLayerId = null;
      gameOverChordPlayed = false;
      ctx = null;
    },

    // Debug / offline DSP probe APIs (zero runtime overhead)
    getStemMixer() {
      return stemMixer;
    },

    setStemMute(stemId, nextMuted) {
      return stemMixer ? stemMixer.setStemMute(stemId, nextMuted) : false;
    },

    setStemSolo(stemId) {
      return stemMixer ? stemMixer.setStemSolo(stemId) : false;
    },

    getStemStates() {
      return stemMixer ? stemMixer.getStemStates() : { stems: {}, stemIds: STEM_IDS };
    },

    getMixerSnapshot() {
      return {
        stemStates: stemMixer ? stemMixer.getStemStates() : null,
        bgmState: bgmFsm.getSnapshot(),
      };
    },

    getBeatPhase() {
      if (!ctx || muted || suspendedForBg || paused) return 0;
      const bq = barQuantizer.getState();
      const bpm = bq && Number.isFinite(bq.bpm) && bq.bpm > 0 ? bq.bpm : stepSecToBpm(0.295);
      const startTime = bq && Number.isFinite(bq.startTime) ? bq.startTime : 0;
      const beatSec = 60 / bpm;
      const elapsed = Math.max(0, ctx.currentTime - startTime);
      const phase = (elapsed % beatSec) / beatSec;
      return Number.isFinite(phase) ? phase : 0;
    },

    getDiagnostics() {
      return {
        muted,
        paused,
        suspendedForBg,
        lowpassCutoffHz: SAFE_LOWPASS_CUTOFF_HZ,
        maxFundamentalHz: MAX_FUNDAMENTAL_HZ,
        safeGainPeakCap: SAFE_GAIN_PEAK_CAP,
        voiceGuard: voiceGuard.getStats(),
        barQuantizer: barQuantizer.getState(),
        reverbTrim: reverbTrim.getParams(),
        musicLayer: bgmFsm.getLayer(),
        stemStates: stemMixer ? stemMixer.getStemStates() : null,
      };
    },

    updateAmbience(state) {
      if (!ctx || !windFilter || !windGain || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const dt = lastAmbienceTime > 0 ? Math.max(0, Math.min(0.25, now - lastAmbienceTime)) : 0.016;
      lastAmbienceTime = now;

      const active = Boolean(state && state.mode === 'PLAYING' && !paused && !suspendedForBg);
      if (goldenWishDensityBoostTimer > 0) {
        goldenWishDensityBoostTimer = Math.max(0, goldenWishDensityBoostTimer - dt);
      }
      const goldenWishBoost = active && goldenWishDensityBoostTimer > 0
        ? 0.28 * (goldenWishDensityBoostTimer / 0.9)
        : 0;
      const density = active
        ? Math.min(1, (voiceGuard.getStats().active / MAX_ACTIVE_VOICES) + (state.feverActive ? 0.35 : 0) + goldenWishBoost)
        : 0;
      updateReverbBus(density, dt);

      const windMag = active
        ? Math.min(1, Math.abs(state.windAccel || 0) / 145)
        : 0;
      const telegraphBoost = (active && state.windTelegraphTimer > 0) ? 0.35 : 0;
      const wId = active && (state.weatherId || (state.weatherEvent ? state.weatherEvent.id : null));
      let level = (muted || !active) ? 0.0001 : (0.016 + (windMag + telegraphBoost) * 0.09);
      let targetFreq = 220 + (windMag + telegraphBoost) * 640;
      let targetQ = 1.6;
      if (active && !muted && wId === 'POLAR_SQUALL') {
        // Capped at <= 0.11 / Q <= 2.1 so polar squall never buries foreground SFX
        level = Math.min(0.11, level * 1.15 + 0.015);
        targetFreq = Math.min(920, 360 + windMag * 500);
        targetQ = 2.1;
      } else if (active && !muted && wId === 'SILVER_STARFALL') {
        level = 0.014;
        targetFreq = 1080;
        targetQ = 0.7;
      } else if (active && !muted && wId === 'CHIMNEY_RUSH') {
        // Gentle warm-hearth wind modulation synced to beatPhase (Q <= 2.1, LP <= 1150Hz)
        const bq = barQuantizer.getState();
        const bpm = bq && Number.isFinite(bq.bpm) && bq.bpm > 0 ? bq.bpm : stepSecToBpm(0.295);
        const startTime = bq && Number.isFinite(bq.startTime) ? bq.startTime : 0;
        const bPhase = (Math.max(0, now - startTime) * bpm / 60) % 1;
        const warmPulse = 0.5 + 0.5 * Math.sin(bPhase * Math.PI * 2);
        level = Math.min(0.068, 0.022 + warmPulse * 0.016 + windMag * 0.028);
        targetFreq = Math.min(1080, 520 + warmPulse * 240 + windMag * 180);
        targetQ = Math.min(2.1, 1.45 + warmPulse * 0.35);
      }
      try {
        windFilter.Q.setTargetAtTime(clampQ(targetQ, 1.6), now, 0.16);
        windFilter.frequency.setTargetAtTime(Math.min(1150, targetFreq), now, 0.12);
        windGain.gain.setTargetAtTime(level, now, 0.12);
      } catch {
        // Ignore
      }
      stepMusicbox(state);
    },

    handleEvents(events, state = {}) {
      if (!events || events.length === 0 || muted) return;
      const octave = state.feverActive ? 2 : 1;

      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        switch (ev.type) {
          case 'RATCHET_TICK': {
            const nowMs = getEventTimeMs();
            if (nowMs - lastRatchetMs < RATCHET_COOLDOWN_MS) break;
            lastRatchetMs = nowMs;
            const p = Math.max(0, Math.min(1, Number.isFinite(ev.progress) ? ev.progress : (ev.level || 0)));
            // Wood tooth bandpass click + 1 low wood-body resonance oscillator
            noiseBurst(0.038, 1100 + p * 600, 3.0, 0.075, 0, {
              priority: VOICE_PRIORITY.CLAIM_CUE,
              maxHz: 2400,
            });
            tone(165 + p * 95, 0.048, 'triangle', 0.085, 110 + p * 55, 0, {
              priority: VOICE_PRIORITY.CLAIM_CUE,
              maxHz: 1400,
            });
            if (ev.forgeWarn || ev.overcharged) {
              tone(659.25, 0.09, 'sine', 0.09, null, 0.015, {
                priority: VOICE_PRIORITY.CLAIM_CUE,
                maxHz: CHIME_SAFE_MAX_HZ,
              });
              tone(880.0, 0.11, 'sine', 0.09, null, 0.048, {
                priority: VOICE_PRIORITY.CLAIM_CUE,
                maxHz: CHIME_SAFE_MAX_HZ,
              });
            }
            break;
          }

          case 'PAUSE':
          case 'PAUSED':
            playUiCue('PAUSE');
            break;

          case 'RESUME':
          case 'RESUMED':
            playUiCue('RESUME');
            break;

          case 'SETTLEMENT':
          case 'ROUND_SUMMARY': {
            const nowMs = getEventTimeMs();
            // Dedupe same-frame overlap with DAWN_COMPLETE or duplicate SETTLEMENT calls
            if (nowMs - lastDawnCompleteMs < SETTLEMENT_DEDUPE_MS || nowMs - lastSettlementMs < SETTLEMENT_DEDUPE_MS) {
              break;
            }
            lastSettlementMs = nowMs;
            playUiCue('SETTLEMENT');
            break;
          }

          case 'COMBO_BREAK':
            // Guard against spurious ticks when combo was already tiny (< 3)
            if (ev.prevCombo !== undefined && ev.prevCombo < 3) break;
            tone(493.88, 0.16, 'sine', 0.10, 392.0, 0, { priority: VOICE_PRIORITY.CLAIM_CUE });
            tone(349.23, 0.22, 'triangle', 0.08, 293.66, 0.07, { priority: VOICE_PRIORITY.CLAIM_CUE });
            break;

          case 'GIFT_DROPPED':
            if (ev.giftType === 'HEAVY_GOLD') {
              tone(240, 0.16, 'triangle', 0.24, 105);
              noiseBurst(0.14, 480, 1.2, 0.12);
            } else {
              noiseBurst(0.09, 980, 1.6, 0.095);
              tone(420, 0.08, 'sine', 0.11, 230);
            }
            break;

          case 'FORGE_READY':
            triggerDuckSafe('medium');
            // Warm brass harmonic ding
            tone(587.33, 0.20, 'triangle', 0.22, 594);
            tone(1174.66, 0.24, 'sine', 0.15, null, 0.018);
            break;

          case 'GOLDEN_WISH':
            triggerDuckSafe('medium');
            goldenWishDensityBoostTimer = 0.9;
            if (ctx) {
              scheduleGoldenWishHarp(getComboPitch(ev.combo || 1, state.feverActive), ctx.currentTime, 1.0);
            }
            break;

          case 'GIFT_SCORED': {
            const base = getComboPitch(ev.combo || 1, state.feverActive);
            // Light single bell (distinctly softer & simpler than PERFECT_DROP)
            tone(base, 0.21, 'sine', 0.105, null, 0, { maxHz: CHIME_SAFE_MAX_HZ });
            if (ev.chimneyType === 'GOLDEN_WISH' && ctx) {
              scheduleGoldenWishHarp(base, ctx.currentTime + 0.015, 0.72);
            }
            break;
          }

          case 'PERFECT_DROP': {
            const base = getComboPitch(ev.combo || 1, state.feverActive);
            triggerDuckSafe('medium');
            // Main bell + +38ms warm fifth + 2400Hz soft snow sand
            tone(base, 0.29, 'sine', 0.170, null, 0, { priority: VOICE_PRIORITY.FLIP_CUE, maxHz: CHIME_SAFE_MAX_HZ });
            tone(safeMusicalPitch(base * 1.498, CHIME_SAFE_MAX_HZ, 110), 0.35, 'sine', 0.160, null, 0.042, {
              priority: VOICE_PRIORITY.CLAIM_CUE,
              maxHz: CHIME_SAFE_MAX_HZ,
            });
            noiseBurst(0.095, 2100, 1.6, 0.036, 0.016, {
              priority: VOICE_PRIORITY.AMBIENT_BELL,
              maxHz: CHIME_SAFE_MAX_HZ,
            });
            if (ev.chimneyType === 'GOLDEN_WISH' && ctx) {
              scheduleGoldenWishHarp(base, ctx.currentTime + 0.095, 0.42);
            }
            break;
          }

          case 'LID_SHATTERED':
            triggerDuckSafe('medium');
            // Softened low-passed anvil hit + warm snowburst chime + ice crystal micro-shatter
            tone(190, 0.18, 'triangle', 0.23, 62, 0, { maxHz: IMPACT_LOWPASS_HZ });
            noiseBurst(0.22, 1500, 0.9, 0.15, 0, { maxHz: IMPACT_LOWPASS_HZ });
            tone(safeMusicalPitch(880 * octave, CHIME_SAFE_MAX_HZ), 0.24, 'triangle', 0.16, safeMusicalPitch(1320 * octave, CHIME_SAFE_MAX_HZ), 0.045, {
              maxHz: CHIME_SAFE_MAX_HZ,
            });
            // Crystalline ice micro-layer (<= 0.09, LP <= 2800Hz)
            tone(1960, 0.08, 'sine', 0.055, 1680, 0.018, { maxHz: CHIME_SAFE_MAX_HZ });
            tone(2480, 0.08, 'sine', 0.045, 2120, 0.042, { maxHz: CHIME_SAFE_MAX_HZ });
            break;

          case 'LID_BLOCKED':
            // Softened iron clank (no raw square buzzer)
            tone(162, 0.22, 'triangle', 0.18, 118, 0, { maxHz: 1800 });
            tone(241, 0.16, 'triangle', 0.14, 175, 0.01, { maxHz: 1800 });
            break;

          case 'LANTERN_RUNG': {
            const info = getMusicboxStepInfo(seqStep, state.waveId, state.feverActive);
            const root = safeMusicalPitch(info.melodyHz || (523.25 * octave), MAX_FUNDAMENTAL_HZ);
            const fifth = safeMusicalPitch(root * 1.498, CHIME_SAFE_MAX_HZ);
            tone(fifth, 0.34, 'sine', 0.18, null, 0, { maxHz: CHIME_SAFE_MAX_HZ });
            if (!shouldDropOvertone(fifth * 2.0, SAFE_LOWPASS_CUTOFF_HZ)) {
              tone(fifth * 2.0, 0.22, 'sine', 0.08, null, 0.015, { maxHz: CHIME_SAFE_MAX_HZ });
            }
            break;
          }

          case 'BELL_RUNG': {
            const info = getMusicboxStepInfo(seqStep, state.waveId, state.feverActive);
            const root = safeMusicalPitch(info.melodyHz || (523.25 * octave), MAX_FUNDAMENTAL_HZ);
            const ninth = safeMusicalPitch(root * 2.245, CHIME_SAFE_MAX_HZ);
            tone(safeMusicalPitch(root * 1.498, CHIME_SAFE_MAX_HZ), 0.36, 'triangle', 0.17, null, 0, { maxHz: CHIME_SAFE_MAX_HZ });
            tone(ninth, 0.38, 'sine', 0.13, null, 0.025, { maxHz: CHIME_SAFE_MAX_HZ });
            break;
          }

          case 'BELL_SHATTER_RING': {
            triggerDuckSafe('medium');
            const info = getMusicboxStepInfo(seqStep, state.waveId, state.feverActive);
            const root = safeMusicalPitch(info.melodyHz || (523.25 * octave), MAX_FUNDAMENTAL_HZ);
            tone(safeMusicalPitch(root * 1.498, CHIME_SAFE_MAX_HZ), 0.42, 'triangle', 0.21, null, 0, { maxHz: CHIME_SAFE_MAX_HZ });
            tone(safeMusicalPitch(root * 2.245, CHIME_SAFE_MAX_HZ), 0.48, 'sine', 0.15, null, 0.02, { maxHz: CHIME_SAFE_MAX_HZ });
            noiseBurst(0.18, 2200, 1.1, 0.15, 0, { maxHz: CHIME_SAFE_MAX_HZ });
            break;
          }

          case 'ORNAMENT_SHATTER':
            // Warm crystal micro-pings pulled down <= 2640Hz
            tone(1660, 0.10, 'sine', 0.11, 1420, 0, { maxHz: CHIME_SAFE_MAX_HZ });
            tone(2210, 0.11, 'sine', 0.09, 1860, 0.038, { maxHz: CHIME_SAFE_MAX_HZ });
            tone(2640, 0.12, 'sine', 0.07, 2120, 0.078, { maxHz: CHIME_SAFE_MAX_HZ });
            break;

          case 'ROOF_THUD':
            tone(128, 0.11, 'sine', 0.18, 64, 0, { maxHz: 900 });
            noiseBurst(0.08, 320, 0.8, 0.11, 0, { maxHz: 900 });
            break;

          case 'GIFT_MISSED':
            if (ev.isGolden) {
              tone(783.99, 0.22, 'sine', 0.14, 659.25);
              tone(587.33, 0.28, 'sine', 0.11, 493.88, 0.11);
            }
            break;

          case 'WIND_TELEGRAPH':
            noiseBurst(0.45, 520, 1.8, 0.13);
            break;

          case 'FEVER_START':
            triggerDuckSafe('heavy');
            tone(523.25, 0.30, 'triangle', 0.19, null, 0, { priority: VOICE_PRIORITY.FLIP_CUE });
            tone(659.25, 0.30, 'triangle', 0.19, null, 0.065, { priority: VOICE_PRIORITY.CLAIM_CUE });
            tone(783.99, 0.34, 'triangle', 0.19, null, 0.13, { priority: VOICE_PRIORITY.CLAIM_CUE });
            tone(1046.5, 0.48, 'sine', 0.23, null, 0.20, { priority: VOICE_PRIORITY.FLIP_CUE });
            tone(1318.51, 0.52, 'sine', 0.15, null, 0.27, { priority: VOICE_PRIORITY.AMBIENT_BELL });
            break;

          case 'LIFE_RESTORED':
            tone(659.25, 0.20, 'sine', 0.18);
            tone(880.0, 0.24, 'sine', 0.18, null, 0.07);
            tone(1046.5, 0.32, 'triangle', 0.21, null, 0.14);
            break;

          case 'LIFE_LOST':
            tone(220, 0.28, 'triangle', 0.16, 110, 0, { maxHz: 1400 });
            tone(164.81, 0.32, 'sine', 0.11, 98, 0.04, { maxHz: 1200 });
            break;

          case 'STAR_BRIDGE':
            tone(659.25, 0.24, 'sine', 0.16);
            tone(987.77, 0.30, 'triangle', 0.14, null, 0.035);
            tone(1318.51, 0.36, 'sine', 0.12, null, 0.07);
            break;

          case 'ECHO_CATCH':
            tone(587.33, 0.26, 'triangle', 0.19);
            tone(880.00, 0.30, 'sine', 0.17, null, 0.035);
            tone(1174.66, 0.36, 'sine', 0.15, null, 0.075);
            tone(1479.98, 0.44, 'triangle', 0.13, null, 0.12);
            break;

          case 'EMOTE':
            if (ev.emote === 'HEART') {
              tone(659.25, 0.18, 'sine', 0.12);
              tone(880.00, 0.26, 'sine', 0.11, null, 0.06);
            } else if (ev.emote === 'NOTE') {
              tone(523.25, 0.15, 'triangle', 0.10);
              tone(659.25, 0.17, 'triangle', 0.10, null, 0.05);
              tone(783.99, 0.24, 'sine', 0.10, null, 0.10);
            } else {
              tone(1046.50, 0.18, 'sine', 0.11);
              tone(1318.51, 0.26, 'sine', 0.09, null, 0.05);
            }
            break;

          case 'EMOTE_DUET':
            tone(880.00, 0.28, 'triangle', 0.13);
            tone(1318.51, 0.36, 'sine', 0.12, null, 0.065);
            tone(1760.00, 0.42, 'sine', 0.08, null, 0.13);
            break;

          case 'WISH_STAR_CAUGHT':
            triggerDuckSafe('medium');
            tone(659.25, 0.30, 'triangle', 0.17);
            tone(880.00, 0.34, 'sine', 0.16, null, 0.055);
            tone(1174.66, 0.38, 'sine', 0.15, null, 0.11);
            tone(1318.51, 0.42, 'sine', 0.14, null, 0.165);
            tone(1760.00, 0.56, 'sine', 0.13, null, 0.22);
            noiseBurst(0.22, 2600, 1.8, 0.065, 0.08, { maxHz: CHIME_SAFE_MAX_HZ });
            break;

          case 'REMATCH_TICK':
            tone(ev.count === 1 ? 1046.50 : 783.99, 0.24, 'sine', 0.14);
            break;

          case 'AURORA_NOVA':
            triggerDuckSafe('heavy');
            tone(523.25, 0.65, 'triangle', 0.18, null, 0, { priority: VOICE_PRIORITY.FLIP_CUE });
            tone(659.25, 0.68, 'triangle', 0.16, null, 0.055, { priority: VOICE_PRIORITY.CLAIM_CUE });
            tone(783.99, 0.72, 'triangle', 0.16, null, 0.11, { priority: VOICE_PRIORITY.CLAIM_CUE });
            tone(1046.50, 0.85, 'sine', 0.20, null, 0.165, { priority: VOICE_PRIORITY.FLIP_CUE });
            tone(1318.51, 0.90, 'sine', 0.15, null, 0.22, { priority: VOICE_PRIORITY.AMBIENT_BELL });
            noiseBurst(0.28, 2600, 1.4, 0.08, 0.04, { maxHz: CHIME_SAFE_MAX_HZ });
            break;

          case 'DAWN_START':
            tone(261.63, 1.1, 'triangle', 0.15);
            tone(392.00, 1.1, 'triangle', 0.13, null, 0.08);
            tone(523.25, 1.2, 'sine', 0.15, null, 0.16);
            tone(659.25, 1.3, 'sine', 0.13, null, 0.24);
            break;

          case 'WEATHER_START':
            if (ctx) {
              bgmFsm.requestState({ ...state, weatherId: ev.id, mode: state.mode || 'PLAYING' }, ctx.currentTime);
            }
            if (ev.id === 'SILVER_STARFALL') {
              tone(880.0, 0.32, 'sine', 0.14);
              tone(1318.51, 0.42, 'sine', 0.13, null, 0.06);
              tone(1760.0, 0.48, 'sine', 0.10, null, 0.13);
            } else if (ev.id === 'POLAR_SQUALL') {
              noiseBurst(0.55, 620, 2.1, 0.11);
              tone(293.66, 0.30, 'triangle', 0.14, 220);
            } else {
              tone(659.25, 0.24, 'triangle', 0.15);
              tone(987.77, 0.32, 'sine', 0.13, null, 0.07);
            }
            break;

          case 'DAWN_COMPLETE': {
            lastDawnCompleteMs = getEventTimeMs();
            triggerDuckSafe('heavy');
            if (ctx) {
              bgmFsm.requestState({ ...state, mode: 'DAWN_FINISH' }, ctx.currentTime);
            }
            // Spaced warm Cmaj9 sunrise cadence (zero muddy pile-up)
            tone(130.81, 1.6, 'triangle', 0.14);
            tone(261.63, 1.4, 'triangle', 0.15, null, 0.08);
            tone(329.63, 1.3, 'sine', 0.13, null, 0.18);
            tone(392.00, 1.3, 'sine', 0.13, null, 0.28);
            tone(523.25, 1.5, 'sine', 0.18, null, 0.40);
            tone(659.25, 1.5, 'sine', 0.15, null, 0.52);
            tone(1046.50, 1.8, 'sine', 0.17, null, 0.66);
            noiseBurst(0.32, 2650, 2.0, 0.065, 0.20, { maxHz: CHIME_SAFE_MAX_HZ });
            break;
          }

          case 'POND_SKIM':
            tone(1174.66, 0.42, 'sine', 0.11);
            tone(1760.00, 0.56, 'sine', 0.06, null, 0.06);
            break;

          case 'GAME_OVER':
            triggerDuckSafe('heavy');
            gameOverChordPlayed = true;
            if (ctx) {
              bgmFsm.requestState({ ...state, mode: 'GAME_OVER' }, ctx.currentTime);
            }
            tone(392.0, 0.42, 'triangle', 0.16);
            tone(329.63, 0.48, 'triangle', 0.14, null, 0.10);
            tone(261.63, 0.62, 'sine', 0.18, null, 0.22);
            break;

          case 'CHARGE_SLAM':
            triggerDuckSafe('medium');
            tone(110, 0.22, 'triangle', 0.23, 48);
            noiseBurst(0.14, 420, 1.4, 0.13);
            break;
          case 'BANK_SHOT':
            tone(660, 0.18, 'triangle', 0.17, 990);
            tone(880, 0.22, 'sine', 0.15, 1320, 0.05);
            break;
          case 'POND_SKIP':
            tone(920, 0.14, 'sine', 0.14, 1280);
            break;
          case 'ICE_BOUNCE':
            tone(1180, 0.12, 'triangle', 0.14, 780);
            break;
          case 'ICE_SHATTER':
            triggerDuckSafe('medium');
            noiseBurst(0.16, 2600, 1.2, 0.16, 0, { maxHz: SAFE_LOWPASS_CUTOFF_HZ });
            tone(1320, 0.20, 'sine', 0.17, 1760);
            tone(880, 0.18, 'triangle', 0.13, 520, 0.03);
            break;
          case 'FIREWORK_WARN':
            noiseBurst(0.10, 2200, 2.2, 0.08, 0, { maxHz: SAFE_LOWPASS_CUTOFF_HZ });
            break;
          case 'FIREWORK_DEFUSED':
            tone(587.3, 0.18, 'triangle', 0.18, 1174.6);
            tone(880, 0.24, 'sine', 0.16, 1320, 0.05);
            break;
          case 'BLESSING_PICKED':
            tone(523.3, 0.18, 'sine', 0.16);
            tone(659.3, 0.20, 'sine', 0.16, null, 0.05);
            tone(784.0, 0.28, 'sine', 0.18, null, 0.10);
            break;
          case 'SNOWBALL_SHATTER':
            triggerDuckSafe('medium');
            noiseBurst(0.08, 1900, 2.0, 0.13);
            tone(1174.6, 0.16, 'sine', 0.16, null, 0.06);
            tone(110.0, 0.24, 'triangle', 0.20, 55, 0.12);
            break;
          case 'SNOWBALL_EXTINGUISH':
            noiseBurst(0.22, 900, 1.2, 0.15);
            break;
          case 'UPDRAFT_BURST':
            noiseBurst(0.18, 600, 0.9, 0.16);
            tone(329.6, 0.24, 'sine', 0.17, 659.3);
            break;
          case 'PACT_SIGNED':
            tone(196.0, 0.45, 'triangle', 0.14, 146.8, 0, { maxHz: 1400 });
            tone(293.7, 0.50, 'triangle', 0.16, null, 0.08, { maxHz: 1800 });
            break;
          case 'SLINGSHOT_TWANG':
            tone(220 + (ev.power || 0.5) * 260, 0.16, 'triangle', 0.16, 440);
            break;
          case 'BULLET_CAM':
            noiseBurst(0.14, 480, 0.8, 0.13);
            break;
          case 'PUZZLE_REWIND':
            tone(880, 0.10, 'sine', 0.14, 330);
            break;
          case 'PUZZLE_CLEAR':
            tone(523.3, 0.24, 'sine', 0.18);
            tone(659.3, 0.24, 'sine', 0.18, null, 0.08);
            tone(784.0, 0.36, 'triangle', 0.21, null, 0.16);
            break;
          case 'GRAZE':
            tone(1318.5, 0.14, 'sine', 0.14, 1760);
            tone(1975.5, 0.18, 'triangle', 0.10, null, 0.03, { maxHz: CHIME_SAFE_MAX_HZ });
            break;
          case 'DIAL_CLICK': {
            const rawIdx = Number.isFinite(ev.index) ? Math.floor(ev.index) : 0;
            const dIdx = ((rawIdx % DIAL_CLICK_HZ.length) + DIAL_CLICK_HZ.length) % DIAL_CLICK_HZ.length;
            const dialHz = DIAL_CLICK_HZ[dIdx];
            tone(dialHz, 0.042, 'triangle', 0.09, dialHz * 0.78, 0, {
              priority: VOICE_PRIORITY.FLIP_CUE,
              maxHz: 1800,
            });
            break;
          }
          case 'BELLTOWER_SHIELD_BREAK':
            noiseBurst(0.12, 1800, 1.8, 0.12);
            tone(659.3, 0.22, 'triangle', 0.18, 987.8);
            break;
          case 'BELLTOWER_CHIME': {
            const idx = Math.max(1, Math.min(3, ev.chimeIndex || 1));
            const baseF = [220, 277.2, 329.6][idx - 1];
            tone(baseF, 1.4, 'sine', 0.24);
            tone(baseF * 2.0, 0.9, 'triangle', 0.15, null, 0.01);
            tone(baseF * 3.01, 0.6, 'sine', 0.09, null, 0.02);
            break;
          }
          case 'BELLTOWER_VICTORY':
            triggerDuckSafe('heavy');
            tone(261.6, 1.6, 'sine', 0.22);
            tone(329.6, 1.5, 'sine', 0.18, null, 0.08);
            tone(392.0, 1.6, 'sine', 0.18, null, 0.16);
            tone(523.3, 1.8, 'triangle', 0.20, null, 0.26);
            break;
          case 'AURORA_NOVA_END':
            tone(523.3, 0.26, 'sine', 0.18);
            tone(659.3, 0.28, 'sine', 0.18, null, 0.06);
            tone(1046.5, 0.42, 'sine', 0.20, null, 0.12);
            break;
          default:
            break;
        }
      }
    },
  };
}
