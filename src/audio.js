/**
 * src/audio.js — Full procedural Web Audio synth (zero external assets)
 *
 * Wave 2 (`r2-3d`) integration:
 *   - Wires `voice_guard.js` (MAX_ACTIVE_VOICES=18, >=15ms fade-out, <=3200Hz lowpass,
 *     <=1760Hz fundamental cap, <=0.28 single-channel peak gain cap)
 *   - Wires `bar_quantizer.js` (64-segment bounded tempo timeline anchored to AudioContext.currentTime)
 *   - Wires `reverb_dry_trim.js` (scene-density wet/dry balance & decay ceiling)
 *   - Suppresses ALL harsh peaks (4180Hz / 4435Hz / 4400Hz / 5274Hz / 7048Hz)
 *   - Covers all 50 legacy SimEvent types (incl. r2-2's 9 flagged events & softened LIFE_LOST)
 *     plus `RATCHET_TICK`, `COMBO_BREAK`, `PAUSE`/`RESUME`/`SETTLEMENT` UI cues
 *   - Exposes `dispose()`, `setPaused()`, `suspendForBackground()`, `resumeFromBackground()`,
 *     and `getDiagnostics()` for clean Wave 3 `main.js` lifecycle wiring.
 */

import {
  createVoiceGuard,
  MAX_ACTIVE_VOICES,
  MAX_FUNDAMENTAL_HZ,
  SAFE_LOWPASS_CUTOFF_HZ,
  SAFE_GAIN_PEAK_CAP,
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

const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

// Delicate 16-step winter lullaby melody (Hz, null = rest)
const MELODY_HZ = [
  523.25, null, 659.25, null, 783.99, null, 987.77, null,
  880.00, null, 783.99, 659.25, 587.33, null, 523.25, null,
];

// Gentle harmonic counter-melody layered during FESTIVAL_RUSH & STARLIGHT_FEVER
const COUNTER_HZ = [
  null, 783.99, null, 1046.50, null, 987.77, null, 1174.66,
  null, 1046.50, null, 880.00, null, 783.99, 659.25, null,
];

// Warm bass root movement (C3 -> G2 -> A2 -> F2 -> G2)
const BASS_HZ = [
  130.81, null, null, null, 196.00, null, null, null,
  110.00, null, null, null, 174.61, null, 196.00, null,
];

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
const MASTER_NOMINAL_GAIN = 0.34;
const BACKGROUND_FADE_SEC = 0.06;

export const SUPPORTED_AUDIO_EVENT_TYPES = Object.freeze([
  'GIFT_DROPPED',
  'FORGE_READY',
  'GIFT_SCORED',
  'PERFECT_DROP',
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

/**
 * Pure musicbox sequencer step evaluator (safe for Node unit tests & browser).
 */
export function getMusicboxStepInfo(step, waveId = 'QUIET_VILLAGE', feverActive = false, elapsedSec = 0, options = null) {
  const s = ((step | 0) % 16 + 16) % 16;
  const isGusty = waveId === 'GUSTY_RIDGE';
  const isFestival = waveId === 'FESTIVAL_RUSH';
  const isQuiet = waveId === 'QUIET_VILLAGE' || waveId === 'DAWN_BREATHER' || (!isGusty && !isFestival);

  const octave = feverActive ? 2 : 1;
  const rawMelody = MELODY_HZ[s];
  // Quiet village plays a slightly sparser single-bell lullaby
  const playMelody = rawMelody !== null && (!isQuiet || s % 4 === 0 || s === 10 || s === 12);
  const melodyHz = playMelody ? rawMelody * octave : null;

  const bassHz = (!isQuiet || feverActive) ? BASS_HZ[s] : null;
  const counterHz = (isFestival || feverActive) && COUNTER_HZ[s] !== null
    ? COUNTER_HZ[s] * (feverActive ? 2 : 1)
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
      counterHz: s >= 12 ? clampLowpassCutoffHz(DAWN_CADENCE_HZ[s] * 1.5, CHIME_SAFE_MAX_HZ) : null,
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
  let master = null;
  let masterLowpass = null;
  let compressor = null;
  let dryBus = null;
  let wetBus = null;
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
  let lastAmbienceTime = 0;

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

  // Musicbox lookahead sequencer state
  let seqStep = 0;
  let nextNoteTime = 0;
  let seqRunning = false;

  function createNoiseBuffer(audioCtx) {
    const length = audioCtx.sampleRate * 2;
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    // Soft pink-ish filtered noise for cozy winter wind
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

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.14;

      // Unified safety lowpass bus (hard-clamps <= 3200Hz across every SFX/BGM node)
      masterLowpass = ctx.createBiquadFilter();
      applyLowpassGuard(masterLowpass, SAFE_LOWPASS_CUTOFF_HZ, {
        maxCutoffHz: SAFE_LOWPASS_CUTOFF_HZ,
        atTimeSec: ctx.currentTime,
      });

      // Dry/wet trim buses driven by `reverb_dry_trim.js`
      dryBus = ctx.createGain();
      wetBus = ctx.createGain();
      const initialTrim = reverbTrim.getParams();
      dryBus.gain.value = initialTrim.dryGain;
      wetBus.gain.value = initialTrim.wetGain;

      master = ctx.createGain();
      master.gain.value = muted ? 0 : MASTER_NOMINAL_GAIN;

      dryBus.connect(masterLowpass);
      wetBus.connect(masterLowpass);
      compressor.connect(dryBus);
      compressor.connect(wetBus);
      masterLowpass.connect(master);
      master.connect(ctx.destination);

      barQuantizer.reset({ bpm: stepSecToBpm(0.295), startTime: ctx.currentTime });
      noiseBuffer = createNoiseBuffer(ctx);
      startWindBed();
      return ctx;
    } catch {
      return null;
    }
  }

  function startWindBed() {
    if (windStarted || !ctx || !compressor || !noiseBuffer) return;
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
      windGain.connect(compressor);
      windSource.start();
      windStarted = true;
    } catch {
      // Fail gracefully on restricted environments
    }
  }

  function updateReverbBus(sceneDensity, dt) {
    const params = reverbTrim.update(sceneDensity, dt);
    if (!ctx || !dryBus || !wetBus) return params;
    try {
      dryBus.gain.setTargetAtTime(params.dryGain, ctx.currentTime, 0.08);
      wetBus.gain.setTargetAtTime(params.wetGain, ctx.currentTime, 0.08);
    } catch {
      // Ignore on restricted environments
    }
    return params;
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
      maxHz = SAFE_LOWPASS_CUTOFF_HZ,
    } = {}
  ) {
    if (muted || !ctx || !compressor || ctx.state !== 'running') return;
    const safeFreq = clampLowpassCutoffHz(freq, maxHz);
    const safeEndFreq = endFreq !== null ? Math.max(40, clampLowpassCutoffHz(endFreq, maxHz)) : null;
    const safeGain = clampSafeGainPeak(gainPeak, SAFE_GAIN_PEAK_CAP);
    const safeType = softenWaveform(type);
    const safeDuration = Math.max(0.02, Number.isFinite(duration) ? duration : 0.12);

    try {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      const stopAt = startTime + safeDuration + 0.03;

      const acquired = voiceGuard.acquire({
        channel,
        priority,
        nowSec: ctx.currentTime,
        startedAt: startTime,
        gainNode: g,
        filterNode: filter,
        filterCutoffHz: maxHz,
        sourceNode: osc,
        stopFn: () => {
          try { osc.disconnect(); filter.disconnect(); g.disconnect(); } catch {}
        },
      });
      if (!acquired.accepted) {
        try { osc.disconnect(); filter.disconnect(); g.disconnect(); } catch {}
        return;
      }

      osc.type = safeType;
      osc.frequency.setValueAtTime(safeFreq, startTime);
      if (safeEndFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(safeEndFreq, startTime + safeDuration);
      }

      g.gain.setValueAtTime(0.0001, startTime);
      g.gain.linearRampToValueAtTime(safeGain, startTime + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDuration);

      osc.onended = () => {
        voiceGuard.release(acquired.voice.id, ctx ? ctx.currentTime : startTime);
        try { osc.disconnect(); filter.disconnect(); g.disconnect(); } catch {}
      };

      osc.connect(filter);
      filter.connect(g);
      g.connect(compressor);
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
      maxHz = SAFE_LOWPASS_CUTOFF_HZ,
    } = {}
  ) {
    if (muted || !ctx || !compressor || !noiseBuffer || ctx.state !== 'running') return;
    const safeFreq = clampLowpassCutoffHz(freq, maxHz);
    const safeGain = clampSafeGainPeak(gainPeak, SAFE_GAIN_PEAK_CAP);
    const safeDuration = Math.max(0.02, Number.isFinite(duration) ? duration : 0.08);

    try {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(safeFreq, startTime);
      filter.Q.value = Math.max(0.5, Number.isFinite(Q) ? Q : 1.0);

      const g = ctx.createGain();
      const stopAt = startTime + safeDuration + 0.03;

      const acquired = voiceGuard.acquire({
        channel,
        priority,
        nowSec: ctx.currentTime,
        startedAt: startTime,
        gainNode: g,
        sourceNode: src,
        stopFn: () => {
          try { src.disconnect(); filter.disconnect(); g.disconnect(); } catch {}
        },
      });
      if (!acquired.accepted) {
        try { src.disconnect(); filter.disconnect(); g.disconnect(); } catch {}
        return;
      }

      g.gain.setValueAtTime(0.0001, startTime);
      g.gain.linearRampToValueAtTime(safeGain, startTime + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDuration);

      src.onended = () => {
        voiceGuard.release(acquired.voice.id, ctx ? ctx.currentTime : startTime);
        try { src.disconnect(); filter.disconnect(); g.disconnect(); } catch {}
      };

      src.connect(filter);
      filter.connect(g);
      g.connect(compressor);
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

  function scheduleMusicboxBell(freq, startTime, gainPeak, shimmer) {
    // Clamp fundamental & suppress any 3rd harmonic > 3200Hz (kills 5926Hz / 7048Hz Fever peaks)
    const safeFreq = clampLowpassCutoffHz(freq, CHIME_SAFE_MAX_HZ);
    const safeGain = Math.min(0.08, clampSafeGainPeak(gainPeak, SAFE_GAIN_PEAK_CAP));
    toneAt(safeFreq, startTime, shimmer ? 0.56 : 0.44, 'sine', safeGain, null, {
      priority: VOICE_PRIORITY.AMBIENT_BELL,
      channel: 'overtone',
      maxHz: CHIME_SAFE_MAX_HZ,
    });
    const thirdHarmonic = safeFreq * 3.0;
    if (!shouldDropOvertone(thirdHarmonic, SAFE_LOWPASS_CUTOFF_HZ)) {
      toneAt(thirdHarmonic, startTime, 0.14, 'sine', safeGain * 0.18, null, {
        priority: VOICE_PRIORITY.OVERTONE_BED,
        channel: 'overtone',
        maxHz: SAFE_LOWPASS_CUTOFF_HZ,
      });
    }
    if (shimmer) {
      toneAt(clampLowpassCutoffHz(safeFreq * 1.0035, CHIME_SAFE_MAX_HZ), startTime + 0.008, 0.50, 'sine', safeGain * 0.42, null, {
        priority: VOICE_PRIORITY.OVERTONE_BED,
        channel: 'overtone',
        maxHz: CHIME_SAFE_MAX_HZ,
      });
      toneAt(safeFreq * 0.5, startTime, 0.36, 'triangle', safeGain * 0.25, null, {
        priority: VOICE_PRIORITY.OVERTONE_BED,
        channel: 'overtone',
        maxHz: CHIME_SAFE_MAX_HZ,
      });
    }
  }

  function stepMusicbox(state) {
    if (!ctx || muted || paused || suspendedForBg || ctx.state !== 'running' || !state || state.mode !== 'PLAYING') {
      seqRunning = false;
      return;
    }

    const now = ctx.currentTime;
    const baseInfo = getMusicboxStepInfo(seqStep, state.waveId, state.feverActive, state.elapsedSec, {
      endlessMode: state.endlessMode,
      weatherId: state.weatherEvent ? state.weatherEvent.id : null,
    });

    // Keep bar quantizer synced to current tempo (bounded segment history)
    const targetBpm = stepSecToBpm(baseInfo.stepSec);
    if (Math.abs(barQuantizer.getState().bpm - targetBpm) > 0.25) {
      barQuantizer.setBpm(targetBpm, now);
    }

    if (!seqRunning || nextNoteTime < now - 0.15) {
      seqRunning = true;
      nextNoteTime = Math.max(now + 0.02, barQuantizer.getNextBeatTime(now));
    }

    const scheduleHorizon = now + 0.10;
    while (nextNoteTime < scheduleHorizon) {
      const info = getMusicboxStepInfo(seqStep, state.waveId, state.feverActive, state.elapsedSec, {
        endlessMode: state.endlessMode,
        weatherId: state.weatherEvent ? state.weatherEvent.id : null,
      });
      if (info.melodyHz !== null) {
        scheduleMusicboxBell(info.melodyHz, nextNoteTime, info.shimmer ? 0.046 : 0.052, info.shimmer);
      }
      if (info.counterHz !== null) {
        scheduleMusicboxBell(info.counterHz, nextNoteTime + 0.012, info.shimmer ? 0.030 : 0.026, false);
      }
      if (info.bassHz !== null) {
        toneAt(info.bassHz, nextNoteTime, 0.48, 'triangle', info.shimmer ? 0.048 : 0.038, null, {
          priority: VOICE_PRIORITY.OVERTONE_BED,
          channel: 'overtone',
          maxHz: CHIME_SAFE_MAX_HZ,
        });
      }
      if (info.hasSleighBell) {
        // Sleigh bell capped <= 3200Hz (previously 5400Hz / 4600Hz)
        noiseBurstAt(nextNoteTime, 0.055, info.shimmer ? 3200 : 2800, 2.8, info.shimmer ? 0.026 : 0.019, {
          priority: VOICE_PRIORITY.OVERTONE_BED,
          channel: 'overtone',
          maxHz: SAFE_LOWPASS_CUTOFF_HZ,
        });
      }
      nextNoteTime += info.stepSec;
      seqStep = (seqStep + 1) % 16;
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
      tone(523.25, 0.16, 'triangle', 0.12, null, 0, { priority: VOICE_PRIORITY.FLIP_CUE });
      tone(659.25, 0.18, 'sine', 0.11, null, 0.06, { priority: VOICE_PRIORITY.FLIP_CUE });
      tone(783.99, 0.24, 'sine', 0.12, null, 0.12, { priority: VOICE_PRIORITY.FLIP_CUE });
    }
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
      if (master && ctx) {
        master.gain.setTargetAtTime(muted ? 0 : MASTER_NOMINAL_GAIN, ctx.currentTime, 0.02);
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
        if (windGain && ctx) {
          windGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
        }
        playUiCue('PAUSE');
      } else {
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
        if (master) {
          master.gain.cancelScheduledValues(ctx.currentTime);
          master.gain.setValueAtTime(muted ? 0 : MASTER_NOMINAL_GAIN, ctx.currentTime);
          master.gain.linearRampToValueAtTime(0, ctx.currentTime + fadeSec);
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
          if (master && !muted) {
            master.gain.cancelScheduledValues(ctx.currentTime);
            master.gain.setValueAtTime(0, ctx.currentTime);
            master.gain.linearRampToValueAtTime(MASTER_NOMINAL_GAIN, ctx.currentTime + fadeSec);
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
        if (compressor) compressor.disconnect();
        if (dryBus) dryBus.disconnect();
        if (wetBus) wetBus.disconnect();
        if (masterLowpass) masterLowpass.disconnect();
        if (master) master.disconnect();
        if (ctx && typeof ctx.close === 'function' && ctx.state !== 'closed') {
          ctx.close().catch(() => {});
        }
      } catch {
        // Ignore cleanup errors
      }
      windSource = null;
      windFilter = null;
      windGain = null;
      compressor = null;
      dryBus = null;
      wetBus = null;
      masterLowpass = null;
      master = null;
      noiseBuffer = null;
      windStarted = false;
      ctx = null;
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
      };
    },

    updateAmbience(state) {
      if (!ctx || !windFilter || !windGain || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const dt = lastAmbienceTime > 0 ? Math.max(0, Math.min(0.25, now - lastAmbienceTime)) : 0.016;
      lastAmbienceTime = now;

      const active = Boolean(state && state.mode === 'PLAYING' && !paused && !suspendedForBg);
      const density = active
        ? Math.min(1, (voiceGuard.getStats().active / MAX_ACTIVE_VOICES) + (state.feverActive ? 0.35 : 0))
        : 0;
      updateReverbBus(density, dt);

      const windMag = active
        ? Math.min(1, Math.abs(state.windAccel || 0) / 145)
        : 0;
      const telegraphBoost = (active && state.windTelegraphTimer > 0) ? 0.35 : 0;
      const wId = active && state.weatherEvent ? state.weatherEvent.id : null;
      let level = (muted || !active) ? 0.0001 : (0.018 + (windMag + telegraphBoost) * 0.11);
      let targetFreq = 220 + (windMag + telegraphBoost) * 680;
      let targetQ = 1.6;
      if (active && !muted && wId === 'POLAR_SQUALL') {
        level = Math.min(0.18, level * 1.38 + 0.025);
        targetFreq = Math.min(980, 380 + windMag * 560);
        targetQ = 2.8;
      } else if (active && !muted && wId === 'SILVER_STARFALL') {
        level = 0.014;
        targetFreq = 1100;
        targetQ = 0.7;
      }
      try {
        windFilter.Q.setTargetAtTime(targetQ, now, 0.16);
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
            const nowMs = ctx ? ctx.currentTime * 1000 : Date.now();
            if (nowMs - lastRatchetMs < RATCHET_COOLDOWN_MS) break;
            lastRatchetMs = nowMs;
            const p = Math.max(0, Math.min(1, Number.isFinite(ev.progress) ? ev.progress : (ev.level || 0)));
            tone(420 + p * 340, 0.045, 'triangle', 0.09, 520 + p * 360, 0, {
              priority: VOICE_PRIORITY.CLAIM_CUE,
              maxHz: 1800,
            });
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
          case 'ROUND_SUMMARY':
            playUiCue('SETTLEMENT');
            break;

          case 'COMBO_BREAK':
            tone(493.88, 0.16, 'sine', 0.10, 392.0, 0, { priority: VOICE_PRIORITY.CLAIM_CUE });
            tone(349.23, 0.22, 'triangle', 0.08, 293.66, 0.07, { priority: VOICE_PRIORITY.CLAIM_CUE });
            break;

          case 'GIFT_DROPPED':
            if (ev.giftType === 'HEAVY_GOLD') {
              tone(240, 0.16, 'triangle', 0.26, 105);
              noiseBurst(0.14, 480, 1.2, 0.14);
            } else {
              noiseBurst(0.09, 980, 1.6, 0.10);
              tone(420, 0.08, 'sine', 0.12, 230);
            }
            break;

          case 'FORGE_READY':
            // Warm brass harmonic ding
            tone(587.33, 0.20, 'triangle', 0.24, 594);
            tone(1174.66, 0.24, 'sine', 0.16, null, 0.018);
            break;

          case 'GIFT_SCORED': {
            const idx = Math.min(PENTATONIC_HZ.length - 1, Math.max(0, (ev.combo || 1) - 1));
            // Clamped fundamental <= 1760Hz (kills Fever 5274Hz screaming peak)
            const base = clampFundamentalHz(PENTATONIC_HZ[idx] * octave, MAX_FUNDAMENTAL_HZ);
            tone(base, 0.24, 'sine', 0.22, null, 0, { maxHz: CHIME_SAFE_MAX_HZ });
            if (state.feverActive) {
              tone(clampLowpassCutoffHz(base * 1.498, CHIME_SAFE_MAX_HZ), 0.26, 'triangle', 0.12, null, 0.028, {
                maxHz: CHIME_SAFE_MAX_HZ,
              });
            }
            break;
          }

          case 'PERFECT_DROP': {
            const idx = Math.min(PENTATONIC_HZ.length - 1, Math.max(0, (ev.combo || 1) - 1));
            const base = clampFundamentalHz(PENTATONIC_HZ[idx] * octave, MAX_FUNDAMENTAL_HZ);
            tone(base, 0.26, 'sine', 0.25, null, 0, { priority: VOICE_PRIORITY.FLIP_CUE, maxHz: CHIME_SAFE_MAX_HZ });
            tone(clampLowpassCutoffHz(base * 1.498, CHIME_SAFE_MAX_HZ), 0.30, 'triangle', 0.17, null, 0.04, {
              priority: VOICE_PRIORITY.CLAIM_CUE,
              maxHz: CHIME_SAFE_MAX_HZ,
            });
            const oct = base * 2.0;
            if (!shouldDropOvertone(oct, SAFE_LOWPASS_CUTOFF_HZ)) {
              tone(oct, 0.28, 'sine', 0.12, null, 0.085, {
                priority: VOICE_PRIORITY.AMBIENT_BELL,
                maxHz: CHIME_SAFE_MAX_HZ,
              });
            }
            break;
          }

          case 'LID_SHATTERED':
            // Softened low-passed anvil hit + warm snowburst chime (no raw sawtooth)
            tone(190, 0.18, 'triangle', 0.24, 62, 0, { maxHz: IMPACT_LOWPASS_HZ });
            noiseBurst(0.22, 1650, 0.9, 0.20, 0, { maxHz: IMPACT_LOWPASS_HZ });
            tone(clampLowpassCutoffHz(880 * octave, CHIME_SAFE_MAX_HZ), 0.26, 'triangle', 0.18, clampLowpassCutoffHz(1320 * octave, CHIME_SAFE_MAX_HZ), 0.045, {
              maxHz: CHIME_SAFE_MAX_HZ,
            });
            break;

          case 'LID_BLOCKED':
            // Softened iron clank (no raw square buzzer)
            tone(162, 0.22, 'triangle', 0.18, 118, 0, { maxHz: 1800 });
            tone(241, 0.16, 'triangle', 0.14, 175, 0.01, { maxHz: 1800 });
            break;

          case 'LANTERN_RUNG': {
            const info = getMusicboxStepInfo(seqStep, state.waveId, state.feverActive);
            const root = clampFundamentalHz(info.melodyHz || (523.25 * octave), MAX_FUNDAMENTAL_HZ);
            const fifth = clampLowpassCutoffHz(root * 1.498, CHIME_SAFE_MAX_HZ);
            tone(fifth, 0.34, 'sine', 0.19, null, 0, { maxHz: CHIME_SAFE_MAX_HZ });
            if (!shouldDropOvertone(fifth * 2.0, SAFE_LOWPASS_CUTOFF_HZ)) {
              tone(fifth * 2.0, 0.22, 'sine', 0.08, null, 0.015, { maxHz: CHIME_SAFE_MAX_HZ });
            }
            break;
          }

          case 'BELL_RUNG': {
            const info = getMusicboxStepInfo(seqStep, state.waveId, state.feverActive);
            const root = clampFundamentalHz(info.melodyHz || (523.25 * octave), MAX_FUNDAMENTAL_HZ);
            // Clamped <= 2800Hz (kills Fever 4435Hz peak)
            const ninth = clampLowpassCutoffHz(root * 2.245, CHIME_SAFE_MAX_HZ);
            tone(clampLowpassCutoffHz(root * 1.498, CHIME_SAFE_MAX_HZ), 0.36, 'triangle', 0.18, null, 0, { maxHz: CHIME_SAFE_MAX_HZ });
            tone(ninth, 0.38, 'sine', 0.14, null, 0.025, { maxHz: CHIME_SAFE_MAX_HZ });
            break;
          }

          case 'BELL_SHATTER_RING': {
            const info = getMusicboxStepInfo(seqStep, state.waveId, state.feverActive);
            const root = clampFundamentalHz(info.melodyHz || (523.25 * octave), MAX_FUNDAMENTAL_HZ);
            tone(clampLowpassCutoffHz(root * 1.498, CHIME_SAFE_MAX_HZ), 0.42, 'triangle', 0.22, null, 0, { maxHz: CHIME_SAFE_MAX_HZ });
            tone(clampLowpassCutoffHz(root * 2.245, CHIME_SAFE_MAX_HZ), 0.48, 'sine', 0.16, null, 0.02, { maxHz: CHIME_SAFE_MAX_HZ });
            noiseBurst(0.18, 2200, 1.1, 0.16, 0, { maxHz: CHIME_SAFE_MAX_HZ });
            break;
          }

          case 'ORNAMENT_SHATTER':
            // Warm crystal micro-pings pulled down from 4180Hz -> <= 2640Hz
            tone(1660, 0.10, 'sine', 0.11, 1420, 0, { maxHz: CHIME_SAFE_MAX_HZ });
            tone(2210, 0.11, 'sine', 0.09, 1860, 0.038, { maxHz: CHIME_SAFE_MAX_HZ });
            tone(2640, 0.12, 'sine', 0.07, 2120, 0.078, { maxHz: CHIME_SAFE_MAX_HZ });
            break;

          case 'ROOF_THUD':
            // Cozy muffled snow thud
            tone(128, 0.11, 'sine', 0.18, 64, 0, { maxHz: 900 });
            noiseBurst(0.08, 320, 0.8, 0.11, 0, { maxHz: 900 });
            break;

          case 'GIFT_MISSED':
            if (ev.isGolden) {
              // Wistful descending chime for missed GOLDEN_WISH
              tone(783.99, 0.22, 'sine', 0.14, 659.25);
              tone(587.33, 0.28, 'sine', 0.11, 493.88, 0.11);
            }
            break;

          case 'WIND_TELEGRAPH':
            noiseBurst(0.45, 520, 1.8, 0.15);
            break;

          case 'FEVER_START':
            // Staggered warm chime chord (>=55ms spacing)
            tone(523.25, 0.30, 'triangle', 0.20, null, 0, { priority: VOICE_PRIORITY.FLIP_CUE });
            tone(659.25, 0.30, 'triangle', 0.20, null, 0.065, { priority: VOICE_PRIORITY.CLAIM_CUE });
            tone(783.99, 0.34, 'triangle', 0.20, null, 0.13, { priority: VOICE_PRIORITY.CLAIM_CUE });
            tone(1046.5, 0.48, 'sine', 0.24, null, 0.20, { priority: VOICE_PRIORITY.FLIP_CUE });
            tone(1318.51, 0.52, 'sine', 0.16, null, 0.27, { priority: VOICE_PRIORITY.AMBIENT_BELL });
            break;

          case 'LIFE_RESTORED':
            tone(659.25, 0.20, 'sine', 0.18);
            tone(880.0, 0.24, 'sine', 0.18, null, 0.07);
            tone(1046.5, 0.32, 'triangle', 0.22, null, 0.14);
            break;

          case 'LIFE_LOST':
            // Softened low-passed warm descent (replaces harsh raw sawtooth)
            tone(220, 0.28, 'triangle', 0.16, 110, 0, { maxHz: 1400 });
            tone(164.81, 0.32, 'sine', 0.11, 98, 0.04, { maxHz: 1200 });
            break;

          case 'STAR_BRIDGE':
            tone(659.25, 0.24, 'sine', 0.16);
            tone(987.77, 0.30, 'triangle', 0.14, null, 0.035);
            tone(1318.51, 0.36, 'sine', 0.12, null, 0.07);
            break;

          case 'ECHO_CATCH':
            tone(587.33, 0.26, 'triangle', 0.20);
            tone(880.00, 0.30, 'sine', 0.18, null, 0.035);
            tone(1174.66, 0.36, 'sine', 0.16, null, 0.075);
            tone(1479.98, 0.44, 'triangle', 0.14, null, 0.12);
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
            // Noise softened from 4200Hz -> 2600Hz
            tone(659.25, 0.30, 'triangle', 0.18);
            tone(880.00, 0.34, 'sine', 0.17, null, 0.055);
            tone(1174.66, 0.38, 'sine', 0.16, null, 0.11);
            tone(1318.51, 0.42, 'sine', 0.15, null, 0.165);
            tone(1760.00, 0.56, 'sine', 0.14, null, 0.22);
            noiseBurst(0.22, 2600, 1.8, 0.07, 0.08, { maxHz: CHIME_SAFE_MAX_HZ });
            break;

          case 'REMATCH_TICK':
            tone(ev.count === 1 ? 1046.50 : 783.99, 0.24, 'sine', 0.14);
            break;

          case 'AURORA_NOVA':
            // Noise softened from 3600Hz -> 2600Hz, staggered >=55ms
            tone(523.25, 0.65, 'triangle', 0.18, null, 0, { priority: VOICE_PRIORITY.FLIP_CUE });
            tone(659.25, 0.68, 'triangle', 0.16, null, 0.055, { priority: VOICE_PRIORITY.CLAIM_CUE });
            tone(783.99, 0.72, 'triangle', 0.16, null, 0.11, { priority: VOICE_PRIORITY.CLAIM_CUE });
            tone(1046.50, 0.85, 'sine', 0.20, null, 0.165, { priority: VOICE_PRIORITY.FLIP_CUE });
            tone(1318.51, 0.90, 'sine', 0.16, null, 0.22, { priority: VOICE_PRIORITY.AMBIENT_BELL });
            noiseBurst(0.28, 2600, 1.4, 0.09, 0.04, { maxHz: CHIME_SAFE_MAX_HZ });
            break;

          case 'DAWN_START':
            tone(261.63, 1.1, 'triangle', 0.16);
            tone(392.00, 1.1, 'triangle', 0.14, null, 0.08);
            tone(523.25, 1.2, 'sine', 0.16, null, 0.16);
            tone(659.25, 1.3, 'sine', 0.14, null, 0.24);
            break;

          case 'WEATHER_START':
            if (ev.id === 'SILVER_STARFALL') {
              tone(880.0, 0.32, 'sine', 0.14);
              tone(1318.51, 0.42, 'sine', 0.13, null, 0.06);
              tone(1760.0, 0.48, 'sine', 0.10, null, 0.13);
            } else if (ev.id === 'POLAR_SQUALL') {
              noiseBurst(0.55, 620, 2.6, 0.16);
              tone(293.66, 0.30, 'triangle', 0.15, 220);
            } else {
              tone(659.25, 0.24, 'triangle', 0.16);
              tone(987.77, 0.32, 'sine', 0.14, null, 0.07);
            }
            break;

          case 'DAWN_COMPLETE':
            // Noise softened from 4400Hz -> 2800Hz (<= 3200Hz)
            tone(130.81, 1.9, 'triangle', 0.16);
            tone(261.63, 1.7, 'triangle', 0.18, null, 0.06);
            tone(329.63, 1.6, 'triangle', 0.16, null, 0.13);
            tone(392.00, 1.6, 'triangle', 0.16, null, 0.20);
            tone(493.88, 1.6, 'sine', 0.14, null, 0.27);
            tone(523.25, 1.8, 'sine', 0.22, null, 0.34);
            tone(659.25, 1.8, 'sine', 0.18, null, 0.41);
            tone(783.99, 1.9, 'sine', 0.16, null, 0.48);
            tone(1046.50, 2.1, 'sine', 0.20, null, 0.56);
            noiseBurst(0.36, 2800, 2.2, 0.08, 0.16, { maxHz: CHIME_SAFE_MAX_HZ });
            break;

          case 'POND_SKIM':
            tone(1174.66, 0.42, 'sine', 0.11);
            tone(1760.00, 0.56, 'sine', 0.06, null, 0.06);
            break;

          case 'GAME_OVER':
            tone(392.0, 0.42, 'triangle', 0.18);
            tone(329.63, 0.48, 'triangle', 0.16, null, 0.10);
            tone(261.63, 0.62, 'sine', 0.20, null, 0.22);
            break;

          case 'CHARGE_SLAM':
            tone(110, 0.22, 'triangle', 0.24, 48);
            noiseBurst(0.14, 420, 1.4, 0.14);
            break;
          case 'BANK_SHOT':
            tone(660, 0.18, 'triangle', 0.18, 990);
            tone(880, 0.22, 'sine', 0.16, 1320, 0.05);
            break;
          case 'POND_SKIP':
            tone(920, 0.14, 'sine', 0.14, 1280);
            break;
          case 'ICE_BOUNCE':
            tone(1180, 0.12, 'triangle', 0.14, 780);
            break;
          case 'ICE_SHATTER':
            noiseBurst(0.16, 2800, 1.2, 0.18, 0, { maxHz: SAFE_LOWPASS_CUTOFF_HZ });
            tone(1320, 0.20, 'sine', 0.18, 1760);
            tone(880, 0.18, 'triangle', 0.14, 520, 0.03);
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
            noiseBurst(0.08, 1900, 2.0, 0.14);
            tone(1174.6, 0.16, 'sine', 0.16, null, 0.06);
            tone(110.0, 0.24, 'triangle', 0.22, 55, 0.12);
            break;
          case 'SNOWBALL_EXTINGUISH':
            noiseBurst(0.22, 900, 1.2, 0.16);
            break;
          case 'UPDRAFT_BURST':
            noiseBurst(0.18, 600, 0.9, 0.18);
            tone(329.6, 0.24, 'sine', 0.18, 659.3);
            break;
          case 'PACT_SIGNED':
            // Softened triangle (no raw sawtooth)
            tone(196.0, 0.45, 'triangle', 0.14, 146.8, 0, { maxHz: 1400 });
            tone(293.7, 0.50, 'triangle', 0.16, null, 0.08, { maxHz: 1800 });
            break;
          case 'SLINGSHOT_TWANG':
            tone(220 + (ev.power || 0.5) * 260, 0.16, 'triangle', 0.16, 440);
            break;
          case 'BULLET_CAM':
            noiseBurst(0.14, 480, 0.8, 0.14);
            break;
          case 'PUZZLE_REWIND':
            tone(880, 0.10, 'sine', 0.14, 330);
            break;
          case 'PUZZLE_CLEAR':
            tone(523.3, 0.24, 'sine', 0.18);
            tone(659.3, 0.24, 'sine', 0.18, null, 0.08);
            tone(784.0, 0.36, 'triangle', 0.22, null, 0.16);
            break;
          case 'GRAZE':
            tone(1318.5, 0.14, 'sine', 0.14, 1760);
            tone(1975.5, 0.18, 'triangle', 0.10, null, 0.03, { maxHz: CHIME_SAFE_MAX_HZ });
            break;
          case 'DIAL_CLICK':
            tone(320, 0.045, 'triangle', 0.10, 180);
            break;
          case 'BELLTOWER_SHIELD_BREAK':
            noiseBurst(0.12, 1800, 1.8, 0.12);
            tone(659.3, 0.22, 'triangle', 0.18, 987.8);
            break;
          case 'BELLTOWER_CHIME': {
            const idx = Math.max(1, Math.min(3, ev.chimeIndex || 1));
            const baseF = [220, 277.2, 329.6][idx - 1];
            tone(baseF, 1.4, 'sine', 0.26);
            tone(baseF * 2.0, 0.9, 'triangle', 0.16, null, 0.01);
            tone(baseF * 3.01, 0.6, 'sine', 0.10, null, 0.02);
            break;
          }
          case 'BELLTOWER_VICTORY':
            tone(261.6, 1.6, 'sine', 0.24);
            tone(329.6, 1.5, 'sine', 0.20, null, 0.08);
            tone(392.0, 1.6, 'sine', 0.20, null, 0.16);
            tone(523.3, 1.8, 'triangle', 0.22, null, 0.26);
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
