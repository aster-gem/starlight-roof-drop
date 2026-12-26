/**
 * src/audio.js — Full procedural Web Audio synth (zero external assets)
 * Signal chain: Sources -> DynamicsCompressorNode -> master GainNode -> destination
 * Features:
 *   - Adaptive Holiday Musicbox / celesta step sequencer evolving by waveId & Fever
 *   - C-major pentatonic winter chimes (C5–E6), +12 semitones + shimmering fifth in Fever
 *   - Continuous bandpass-filtered noise wind bed (220–900 Hz) modulated by |windAccel|
 *   - Tactile SFX for every SimEvent[]
 */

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
      counterHz: s >= 12 ? DAWN_CADENCE_HZ[s] * 1.5 : null,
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

export function createAudioSynth() {
  let ctx = null;
  let master = null;
  let compressor = null;
  let windFilter = null;
  let windGain = null;
  let noiseBuffer = null;
  let windStarted = false;
  let muted = false;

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

      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.34;
      compressor.connect(master);
      master.connect(ctx.destination);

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
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;

      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 260;
      windFilter.Q.value = 1.6;

      windGain = ctx.createGain();
      windGain.gain.value = 0.0001;

      src.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(compressor);
      src.start();
      windStarted = true;
    } catch {
      // Fail gracefully on restricted environments
    }
  }

  let activeVoices = 0;
  const MAX_ACTIVE_VOICES = 18;

  function toneAt(freq, startTime, duration, type = 'sine', gainPeak = 0.22, endFreq = null) {
    if (muted || !ctx || !compressor || ctx.state !== 'running') return;
    if (activeVoices >= MAX_ACTIVE_VOICES) return;
    try {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      activeVoices += 1;
      osc.onended = () => {
        activeVoices = Math.max(0, activeVoices - 1);
        try { osc.disconnect(); g.disconnect(); } catch {}
      };
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startTime + duration);
      }
      g.gain.setValueAtTime(0.0001, startTime);
      g.gain.linearRampToValueAtTime(gainPeak, startTime + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
      osc.connect(g);
      g.connect(compressor);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.03);
    } catch {
      activeVoices = Math.max(0, activeVoices - 1);
    }
  }

  function tone(freq, duration, type = 'sine', gainPeak = 0.22, endFreq = null, delay = 0) {
    if (!ctx) return;
    toneAt(freq, ctx.currentTime + delay, duration, type, gainPeak, endFreq);
  }

  function noiseBurstAt(startTime, duration, freq, Q, gainPeak) {
    if (muted || !ctx || !compressor || !noiseBuffer || ctx.state !== 'running') return;
    if (activeVoices >= MAX_ACTIVE_VOICES) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq, startTime);
      filter.Q.value = Q;

      const g = ctx.createGain();
      activeVoices += 1;
      src.onended = () => {
        activeVoices = Math.max(0, activeVoices - 1);
        try { src.disconnect(); filter.disconnect(); g.disconnect(); } catch {}
      };
      g.gain.setValueAtTime(0.0001, startTime);
      g.gain.linearRampToValueAtTime(gainPeak, startTime + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      src.connect(filter);
      filter.connect(g);
      g.connect(compressor);
      src.start(startTime);
      src.stop(startTime + duration + 0.03);
    } catch {
      activeVoices = Math.max(0, activeVoices - 1);
    }
  }

  function noiseBurst(duration, freq, Q, gainPeak, delay = 0) {
    if (!ctx) return;
    noiseBurstAt(ctx.currentTime + delay, duration, freq, Q, gainPeak);
  }

  function scheduleMusicboxBell(freq, startTime, gainPeak, shimmer) {
    // Delicate celesta tine: pure fundamental + faint glassy 3rd harmonic
    toneAt(freq, startTime, shimmer ? 0.56 : 0.44, 'sine', gainPeak);
    toneAt(freq * 3.0, startTime, 0.14, 'sine', gainPeak * 0.18);
    if (shimmer) {
      // Radiant octave-chorus detuned shimmer during STARLIGHT_FEVER
      toneAt(freq * 1.0035, startTime + 0.008, 0.50, 'sine', gainPeak * 0.42);
      toneAt(freq * 0.5, startTime, 0.36, 'triangle', gainPeak * 0.25);
    }
  }

  function stepMusicbox(state) {
    if (!ctx || muted || ctx.state !== 'running' || !state || state.mode !== 'PLAYING') {
      seqRunning = false;
      return;
    }

    const now = ctx.currentTime;
    if (!seqRunning || nextNoteTime < now - 0.15) {
      seqRunning = true;
      nextNoteTime = now + 0.04;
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
        toneAt(info.bassHz, nextNoteTime, 0.48, 'triangle', info.shimmer ? 0.048 : 0.038);
      }
      if (info.hasSleighBell) {
        noiseBurstAt(nextNoteTime, 0.055, info.shimmer ? 5400 : 4600, 3.2, info.shimmer ? 0.026 : 0.019);
      }
      nextNoteTime += info.stepSec;
      seqStep = (seqStep + 1) % 16;
    }
  }

  return {
    unlock() {
      const c = ensureContext();
      if (c && c.state === 'suspended') {
        c.resume().catch(() => {});
      }
    },

    setMuted(next) {
      muted = Boolean(next);
      if (master && ctx) {
        master.gain.setTargetAtTime(muted ? 0 : 0.34, ctx.currentTime, 0.02);
      }
    },

    isMuted() {
      return muted;
    },

    updateAmbience(state) {
      if (!ctx || !windFilter || !windGain || ctx.state !== 'running') return;
      const active = state.mode === 'PLAYING';
      const windMag = active
        ? Math.min(1, Math.abs(state.windAccel) / 145)
        : 0.05;
      const telegraphBoost = (active && state.windTelegraphTimer > 0) ? 0.35 : 0;
      const wId = active && state.weatherEvent ? state.weatherEvent.id : null;
      let level = muted ? 0.0001 : (0.018 + (windMag + telegraphBoost) * 0.11);
      let targetFreq = 220 + (windMag + telegraphBoost) * 680;
      let targetQ = 1.6;
      if (!muted && wId === 'POLAR_SQUALL') {
        level = Math.min(0.18, level * 1.38 + 0.025);
        targetFreq = Math.min(980, 380 + windMag * 560);
        targetQ = 2.8;
      } else if (!muted && wId === 'SILVER_STARFALL') {
        level = 0.014;
        targetFreq = 1100;
        targetQ = 0.7;
      }
      try {
        windFilter.Q.setTargetAtTime(targetQ, ctx.currentTime, 0.16);
        windFilter.frequency.setTargetAtTime(Math.min(1150, targetFreq), ctx.currentTime, 0.12);
        windGain.gain.setTargetAtTime(level, ctx.currentTime, 0.12);
      } catch {
        // Ignore
      }
      stepMusicbox(state);
    },

    handleEvents(events, state) {
      if (!events || events.length === 0 || muted) return;
      const octave = state.feverActive ? 2 : 1;

      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        switch (ev.type) {
          case 'GIFT_DROPPED':
            if (ev.giftType === 'HEAVY_GOLD') {
              tone(240, 0.16, 'triangle', 0.28, 105);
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
            const base = PENTATONIC_HZ[idx] * octave;
            tone(base, 0.24, 'sine', 0.22);
            if (state.feverActive) {
              tone(base * 1.498, 0.26, 'triangle', 0.12, null, 0.028);
            }
            break;
          }

          case 'PERFECT_DROP': {
            const idx = Math.min(PENTATONIC_HZ.length - 1, Math.max(0, (ev.combo || 1) - 1));
            const base = PENTATONIC_HZ[idx] * octave;
            tone(base, 0.26, 'sine', 0.25);
            tone(base * 1.498, 0.30, 'triangle', 0.17, null, 0.04);
            tone(base * 2.0, 0.28, 'sine', 0.12, null, 0.085);
            break;
          }

          case 'LID_SHATTERED':
            // Crunchy anvil hit + celebratory snowburst chime
            tone(190, 0.18, 'sawtooth', 0.26, 62);
            noiseBurst(0.22, 1650, 0.9, 0.24);
            tone(880 * octave, 0.26, 'triangle', 0.20, 1320 * octave, 0.045);
            break;

          case 'LID_BLOCKED':
            // Inharmonic iron clank
            tone(162, 0.22, 'square', 0.18, 118);
            tone(241, 0.16, 'triangle', 0.14, 175, 0.01);
            break;

          case 'LANTERN_RUNG': {
            const info = getMusicboxStepInfo(seqStep, state.waveId, state.feverActive);
            const root = info.melodyHz || (523.25 * (state.feverActive ? 2 : 1));
            const fifth = root * 1.498;
            tone(fifth, 0.34, 'sine', 0.19);
            tone(fifth * 2.0, 0.22, 'sine', 0.08, null, 0.015);
            break;
          }

          case 'BELL_RUNG': {
            const info = getMusicboxStepInfo(seqStep, state.waveId, state.feverActive);
            const root = info.melodyHz || (523.25 * (state.feverActive ? 2 : 1));
            const ninth = root * 2.245;
            tone(root * 1.498, 0.36, 'triangle', 0.18);
            tone(ninth, 0.38, 'sine', 0.14, null, 0.025);
            break;
          }

          case 'BELL_SHATTER_RING': {
            const info = getMusicboxStepInfo(seqStep, state.waveId, state.feverActive);
            const root = info.melodyHz || (523.25 * (state.feverActive ? 2 : 1));
            tone(root * 1.498, 0.42, 'triangle', 0.22);
            tone(root * 2.245, 0.48, 'sine', 0.18, null, 0.02);
            noiseBurst(0.18, 2200, 1.1, 0.16);
            break;
          }

          case 'ORNAMENT_SHATTER':
            // Staggered crystal micro-pings
            tone(2480, 0.10, 'sine', 0.11, 2100);
            tone(3320, 0.11, 'sine', 0.09, 2600, 0.038);
            tone(4180, 0.12, 'sine', 0.07, 3200, 0.078);
            break;

          case 'ROOF_THUD':
            // Muffled snow thud
            tone(128, 0.11, 'sine', 0.18, 64);
            noiseBurst(0.08, 320, 0.8, 0.11);
            break;

          case 'GIFT_MISSED':
            if (ev.isGolden) {
              // Wistful descending chime for missed GOLDEN_WISH
              tone(783.99, 0.22, 'sine', 0.14, 659.25);
              tone(587.33, 0.28, 'sine', 0.11, 493.88, 0.11);
            }
            break;

          case 'WIND_TELEGRAPH':
            // Rising airy swoosh
            noiseBurst(0.45, 520, 1.8, 0.15);
            break;

          case 'FEVER_START':
            // Festive ascending chime chord
            tone(523.25, 0.30, 'triangle', 0.22);
            tone(659.25, 0.30, 'triangle', 0.22, null, 0.07);
            tone(783.99, 0.34, 'triangle', 0.22, null, 0.14);
            tone(1046.5, 0.48, 'sine', 0.26, null, 0.22);
            tone(1318.51, 0.52, 'sine', 0.18, null, 0.28);
            break;

          case 'LIFE_RESTORED':
            tone(659.25, 0.20, 'sine', 0.18);
            tone(880.0, 0.24, 'sine', 0.18, null, 0.07);
            tone(1046.5, 0.32, 'triangle', 0.22, null, 0.14);
            break;

          case 'LIFE_LOST':
            tone(220, 0.28, 'sawtooth', 0.16, 98);
            break;

          case 'STAR_BRIDGE':
            // Sparkling mint-gold twin-bell arc ping
            tone(659.25, 0.24, 'sine', 0.16);
            tone(987.77, 0.30, 'triangle', 0.14, null, 0.035);
            tone(1318.51, 0.36, 'sine', 0.12, null, 0.07);
            break;

          case 'ECHO_CATCH':
            // Joyous cyan-gold harmonic rebound chime duet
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
            // Gentle harmonic two-note duet reply chime
            tone(880.00, 0.28, 'triangle', 0.13);
            tone(1318.51, 0.36, 'sine', 0.12, null, 0.065);
            tone(1760.00, 0.42, 'sine', 0.08, null, 0.13);
            break;

          case 'WISH_STAR_CAUGHT':
            // Shimmering ascending wish-star harp arpeggio
            tone(659.25, 0.30, 'triangle', 0.18);
            tone(880.00, 0.34, 'sine', 0.17, null, 0.05);
            tone(1174.66, 0.38, 'sine', 0.16, null, 0.10);
            tone(1318.51, 0.42, 'sine', 0.15, null, 0.15);
            tone(1760.00, 0.56, 'sine', 0.14, null, 0.21);
            noiseBurst(0.22, 4200, 1.8, 0.07, 0.08);
            break;

          case 'REMATCH_TICK':
            // Gentle bell countdown pulse (3 · 2 · 1)
            tone(ev.count === 1 ? 1046.50 : 783.99, 0.24, 'sine', 0.14);
            break;

          case 'AURORA_NOVA':
            // Lush octave bell-chorus chord
            tone(523.25, 0.65, 'triangle', 0.20);
            tone(659.25, 0.68, 'triangle', 0.18, null, 0.02);
            tone(783.99, 0.72, 'triangle', 0.18, null, 0.04);
            tone(1046.50, 0.85, 'sine', 0.24, null, 0.06);
            tone(1049.80, 0.82, 'sine', 0.12, null, 0.075);
            tone(1318.51, 0.90, 'sine', 0.18, null, 0.10);
            tone(1567.98, 0.95, 'sine', 0.14, null, 0.14);
            noiseBurst(0.28, 3600, 1.4, 0.10, 0.02);
            break;

          case 'DAWN_START':
            // Warm golden sunrise harmonic swell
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
            // Lush harp-arpeggiated Christmas Eve sunrise tonic chord (Cmaj9)
            tone(130.81, 1.9, 'triangle', 0.16);
            tone(261.63, 1.7, 'triangle', 0.18, null, 0.06);
            tone(329.63, 1.6, 'triangle', 0.16, null, 0.13);
            tone(392.00, 1.6, 'triangle', 0.16, null, 0.20);
            tone(493.88, 1.6, 'sine', 0.14, null, 0.27);
            tone(523.25, 1.8, 'sine', 0.22, null, 0.34);
            tone(659.25, 1.8, 'sine', 0.18, null, 0.41);
            tone(783.99, 1.9, 'sine', 0.16, null, 0.48);
            tone(1046.50, 2.1, 'sine', 0.20, null, 0.56);
            noiseBurst(0.36, 4400, 2.2, 0.08, 0.16);
            break;

          case 'POND_SKIM':
            // Gentle crystalline ice-mirror chime when gift/headlamp skims the frozen pond
            tone(1174.66, 0.42, 'sine', 0.11);
            tone(1760.00, 0.56, 'sine', 0.06, null, 0.06);
            break;

          case 'GAME_OVER':
            // Gentle closing chord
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
            noiseBurst(0.16, 3200, 1.2, 0.18);
            tone(1320, 0.20, 'sine', 0.18, 1760);
            tone(880, 0.18, 'triangle', 0.14, 520, 0.03);
            break;
          case 'FIREWORK_WARN':
            noiseBurst(0.10, 2400, 2.2, 0.08);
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
            tone(196.0, 0.45, 'sawtooth', 0.14, 146.8);
            tone(293.7, 0.50, 'triangle', 0.16, null, 0.08);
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
            tone(1975.5, 0.18, 'triangle', 0.10, null, 0.03);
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
            tone(baseF, 1.4, 'sine', 0.28);
            tone(baseF * 2.0, 0.9, 'triangle', 0.16, null, 0.01);
            tone(baseF * 3.01, 0.6, 'sine', 0.10, null, 0.02);
            break;
          }
          case 'BELLTOWER_VICTORY':
            tone(261.6, 1.6, 'sine', 0.26);
            tone(329.6, 1.5, 'sine', 0.22, null, 0.08);
            tone(392.0, 1.6, 'sine', 0.22, null, 0.16);
            tone(523.3, 1.8, 'triangle', 0.24, null, 0.26);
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
