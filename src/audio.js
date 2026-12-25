/**
 * src/audio.js — Full procedural Web Audio synth (zero external assets)
 * Signal chain: Sources -> DynamicsCompressorNode -> master GainNode -> destination
 * Features:
 *   - C-major pentatonic winter chimes (C5–E6), +12 semitones + shimmering fifth in Fever
 *   - Continuous bandpass-filtered noise wind bed (220–900 Hz) modulated by |windAccel|
 *   - Tactile SFX for every SimEvent[]
 */

const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

export function createAudioSynth() {
  let ctx = null;
  let master = null;
  let compressor = null;
  let windFilter = null;
  let windGain = null;
  let noiseBuffer = null;
  let windStarted = false;
  let muted = false;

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

  function tone(freq, duration, type = 'sine', gainPeak = 0.22, endFreq = null, delay = 0) {
    if (muted || !ctx || !compressor || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
      }
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(g);
      g.connect(compressor);
      osc.start(now);
      osc.stop(now + duration + 0.025);
    } catch {
      // Ignore audio scheduling errors in headless mode
    }
  }

  function noiseBurst(duration, freq, Q, gainPeak, delay = 0) {
    if (muted || !ctx || !compressor || !noiseBuffer || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq, now);
      filter.Q.value = Q;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(g);
      g.connect(compressor);
      src.start(now);
      src.stop(now + duration + 0.03);
    } catch {
      // Ignore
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
      const level = muted ? 0.0001 : (0.018 + (windMag + telegraphBoost) * 0.11);
      const targetFreq = 220 + (windMag + telegraphBoost) * 680;
      try {
        windFilter.frequency.setTargetAtTime(Math.min(900, targetFreq), ctx.currentTime, 0.12);
        windGain.gain.setTargetAtTime(level, ctx.currentTime, 0.12);
      } catch {
        // Ignore
      }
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

          case 'GAME_OVER':
            // Gentle closing chord
            tone(392.0, 0.42, 'triangle', 0.18);
            tone(329.63, 0.48, 'triangle', 0.16, null, 0.10);
            tone(261.63, 0.62, 'sine', 0.20, null, 0.22);
            break;

          default:
            break;
        }
      }
    },
  };
}
