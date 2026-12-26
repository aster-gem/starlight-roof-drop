#!/usr/bin/env node
/**
 * scripts/audio_offline_probe.mjs
 *
 * Pure Node.js 48kHz offline per-stem DSP probe for 《星芒雪夜》 (`R6-W3-PROBE`).
 * - Zero external dependencies.
 * - Drives the real `createAudioSynth()` from `src/audio.js` with an in-memory
 *   48kHz stereo `OfflinePCMContext` supporting:
 *     OscillatorNode, AudioBufferSourceNode, AudioBuffer, GainNode,
 *     BiquadFilterNode (RBJ exact biquad), StereoPannerNode,
 *     ConvolverNode (exact FFT overlap-add convolution),
 *     DynamicsCompressorNode, WaveShaperNode, and AudioParam automation
 *     (setValueAtTime, linearRampToValueAtTime, exponentialRampToValueAtTime,
 *      setTargetAtTime, cancelScheduledValues).
 * - Runs 4 scenarios:
 *     S1_PER_STEM: Per-stem solo renders (bass, pad, melody, counter, perc, ambience, sfx)
 *     S2_EVENTS: Key SFX event isolation + PERFECT_DROP vs GIFT_SCORED RMS delta
 *     S3_FEVER_RAMP: Fever combo 1..8 pitch monotonicity & distinctness (< 1760Hz)
 *     S4_MIX_AND_GATE: Full mix stress test, mute/background leak gate, reverb wet tail check
 * - Outputs structured JSON and exits non-zero if any hard threshold fails.
 */

import { createAudioSynth } from '../src/audio.js';

const SAMPLE_RATE = 48000;
const BLOCK_SIZE = 128; // Web Audio standard render quantum

// ---------------------------------------------------------------------------
// Fast Radix-2 Cooley-Tukey FFT (for exact OLA ConvolverNode & DSP analysis)
// ---------------------------------------------------------------------------
function nextPow2(n) {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

function fftInPlace(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (sign * 2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * curRe - im[i + j + half] * curIm;
        const vIm = re[i + j + half] * curIm + im[i + j + half] * curRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nRe;
      }
    }
  }
  if (inverse) {
    const inv = 1 / n;
    for (let i = 0; i < n; i++) {
      re[i] *= inv;
      im[i] *= inv;
    }
  }
}

// ---------------------------------------------------------------------------
// Offline AudioParam with faithful automation scheduling
// ---------------------------------------------------------------------------
class OfflineAudioParam {
  constructor(defaultValue = 0) {
    this._value = defaultValue;
    this._events = []; // { type, time, value, timeConstant }
    this._lastDirectSetTime = -Infinity;
  }

  get value() {
    return this._value;
  }

  set value(v) {
    if (Number.isFinite(v)) {
      this._value = v;
    }
  }

  _sortEvents() {
    if (this._events.length > 1) {
      this._events.sort((a, b) => a.time - b.time);
    }
  }

  setValueAtTime(value, startTime) {
    if (!Number.isFinite(value) || !Number.isFinite(startTime)) return this;
    this._events.push({ type: 'set', time: startTime, value });
    this._sortEvents();
    return this;
  }

  linearRampToValueAtTime(value, endTime) {
    if (!Number.isFinite(value) || !Number.isFinite(endTime)) return this;
    this._events.push({ type: 'linear', time: endTime, value });
    this._sortEvents();
    return this;
  }

  exponentialRampToValueAtTime(value, endTime) {
    if (!Number.isFinite(value) || !Number.isFinite(endTime)) return this;
    const safeVal = value === 0 ? 1e-6 : value;
    this._events.push({ type: 'exp', time: endTime, value: safeVal });
    this._sortEvents();
    return this;
  }

  setTargetAtTime(target, startTime, timeConstant) {
    if (!Number.isFinite(target) || !Number.isFinite(startTime)) return this;
    const tc = Math.max(1e-5, Number.isFinite(timeConstant) ? timeConstant : 0.01);
    this._events.push({ type: 'target', time: startTime, value: target, timeConstant: tc });
    this._sortEvents();
    return this;
  }

  cancelScheduledValues(cancelTime) {
    if (!Number.isFinite(cancelTime)) return this;
    this._events = this._events.filter((ev) => ev.time < cancelTime);
    return this;
  }

  getValueAtTime(t) {
    const events = this._events;
    if (events.length === 0) return this._value;

    let v = this._value;
    let lastT = 0;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.time <= t) {
        if (ev.type === 'target') {
          const nextTime = i + 1 < events.length ? Math.min(t, events[i + 1].time) : t;
          const dt = Math.max(0, nextTime - ev.time);
          v = ev.value + (v - ev.value) * Math.exp(-dt / ev.timeConstant);
          lastT = nextTime;
        } else {
          v = ev.value;
          lastT = ev.time;
        }
      } else {
        // Future event — check if it's a ramp from lastT to ev.time
        if (ev.type === 'linear') {
          const span = ev.time - lastT;
          if (span > 0 && t > lastT) {
            const frac = (t - lastT) / span;
            return v + (ev.value - v) * frac;
          }
          return v;
        }
        if (ev.type === 'exp') {
          const span = ev.time - lastT;
          if (span > 0 && t > lastT && v > 0 && ev.value > 0) {
            const frac = (t - lastT) / span;
            return v * Math.pow(ev.value / v, frac);
          }
          if (span > 0 && t > lastT) {
            const frac = (t - lastT) / span;
            return v + (ev.value - v) * frac;
          }
          return v;
        }
        return v;
      }
    }
    return v;
  }
}

// ---------------------------------------------------------------------------
// Offline AudioBuffer
// ---------------------------------------------------------------------------
class OfflineAudioBuffer {
  constructor(numberOfChannels, length, sampleRate) {
    this.numberOfChannels = Math.max(1, numberOfChannels | 0);
    this.length = Math.max(1, length | 0);
    this.sampleRate = sampleRate || SAMPLE_RATE;
    this.duration = this.length / this.sampleRate;
    this._channels = [];
    for (let c = 0; c < this.numberOfChannels; c++) {
      this._channels.push(new Float32Array(this.length));
    }
  }

  getChannelData(ch) {
    return this._channels[Math.min(this._channels.length - 1, Math.max(0, ch | 0))];
  }
}

// ---------------------------------------------------------------------------
// Base Node Graph
// ---------------------------------------------------------------------------
let nextNodeId = 1;

class OfflineAudioNode {
  constructor(ctx) {
    this.ctx = ctx;
    this._id = nextNodeId++;
    this._inputs = new Set();
    this._outputs = new Set();
    this._renderedToken = -1;
    this._bufL = new Float32Array(BLOCK_SIZE);
    this._bufR = new Float32Array(BLOCK_SIZE);
    this._active = true;
    ctx._registerNode(this);
  }

  connect(dest) {
    if (!dest || typeof dest !== 'object') return dest;
    this._outputs.add(dest);
    if (dest._inputs) dest._inputs.add(this);
    return dest;
  }

  disconnect(dest) {
    if (dest && dest._inputs) {
      this._outputs.delete(dest);
      dest._inputs.delete(this);
      return;
    }
    for (const o of this._outputs) {
      if (o._inputs) o._inputs.delete(this);
    }
    this._outputs.clear();
  }

  _clearBuf() {
    this._bufL.fill(0);
    this._bufR.fill(0);
  }

  _sumInputs(startTime, blockLen, token) {
    this._clearBuf();
    for (const src of this._inputs) {
      src._ensureRendered(startTime, blockLen, token);
      const sL = src._bufL;
      const sR = src._bufR;
      for (let i = 0; i < blockLen; i++) {
        this._bufL[i] += sL[i];
        this._bufR[i] += sR[i];
      }
    }
  }

  _ensureRendered(startTime, blockLen, token) {
    if (this._renderedToken === token) return;
    this._renderedToken = token;
    this._process(startTime, blockLen, token);
  }

  _process() {
    this._clearBuf();
  }
}

class OfflineDestinationNode extends OfflineAudioNode {
  constructor(ctx) {
    super(ctx);
  }

  _process(startTime, blockLen, token) {
    this._sumInputs(startTime, blockLen, token);
  }
}

class OfflineGainNode extends OfflineAudioNode {
  constructor(ctx) {
    super(ctx);
    this.gain = new OfflineAudioParam(1.0);
  }

  _process(startTime, blockLen, token) {
    this._sumInputs(startTime, blockLen, token);
    const sr = this.ctx.sampleRate;
    const invSr = 1 / sr;
    const L = this._bufL;
    const R = this._bufR;
    for (let i = 0; i < blockLen; i++) {
      const g = this.gain.getValueAtTime(startTime + i * invSr);
      L[i] *= g;
      R[i] *= g;
    }
  }
}

class OfflineOscillatorNode extends OfflineAudioNode {
  constructor(ctx) {
    super(ctx);
    this.type = 'sine';
    this.frequency = new OfflineAudioParam(440);
    this.detune = new OfflineAudioParam(0);
    this._startTime = null;
    this._stopTime = Infinity;
    this._phase = 0;
    this._endedFired = false;
    this.onended = null;
  }

  start(when = 0) {
    this._startTime = Math.max(0, Number.isFinite(when) ? when : 0);
  }

  stop(when = 0) {
    this._stopTime = Math.max(0, Number.isFinite(when) ? when : 0);
  }

  _process(startTime, blockLen) {
    this._clearBuf();
    if (this._startTime === null || this._endedFired) return;
    const sr = this.ctx.sampleRate;
    const invSr = 1 / sr;
    const blockEnd = startTime + blockLen * invSr;
    if (blockEnd <= this._startTime) return;

    const L = this._bufL;
    const R = this._bufR;
    const TWO_PI = Math.PI * 2;

    for (let i = 0; i < blockLen; i++) {
      const t = startTime + i * invSr;
      if (t < this._startTime) continue;
      if (t >= this._stopTime) {
        if (!this._endedFired) {
          this._endedFired = true;
          this.ctx._queueEnded(this);
        }
        break;
      }
      const f = this.frequency.getValueAtTime(t);
      const d = this.detune.getValueAtTime(t);
      const effFreq = d !== 0 ? f * Math.pow(2, d / 1200) : f;
      const p = this._phase;
      let s = 0;
      switch (this.type) {
        case 'triangle': {
          const u = p / TWO_PI;
          s = u < 0.5 ? (u * 4 - 1) : (3 - u * 4);
          break;
        }
        case 'square':
          s = p < Math.PI ? 1 : -1;
          break;
        case 'sawtooth':
          s = (p / Math.PI) - 1;
          break;
        case 'sine':
        default:
          s = Math.sin(p);
          break;
      }
      L[i] = s;
      R[i] = s;
      this._phase = (p + TWO_PI * Math.max(0, effFreq) * invSr) % TWO_PI;
    }
  }
}

class OfflineBufferSourceNode extends OfflineAudioNode {
  constructor(ctx) {
    super(ctx);
    this.buffer = null;
    this.loop = false;
    this.playbackRate = new OfflineAudioParam(1.0);
    this._startTime = null;
    this._stopTime = Infinity;
    this._pos = 0;
    this._endedFired = false;
    this.onended = null;
  }

  start(when = 0) {
    this._startTime = Math.max(0, Number.isFinite(when) ? when : 0);
  }

  stop(when = 0) {
    this._stopTime = Math.max(0, Number.isFinite(when) ? when : 0);
  }

  _process(startTime, blockLen) {
    this._clearBuf();
    if (!this.buffer || this._startTime === null || this._endedFired) return;
    const sr = this.ctx.sampleRate;
    const invSr = 1 / sr;
    const blockEnd = startTime + blockLen * invSr;
    if (blockEnd <= this._startTime) return;

    const len = this.buffer.length;
    const ch0 = this.buffer.getChannelData(0);
    const ch1 = this.buffer.numberOfChannels > 1 ? this.buffer.getChannelData(1) : ch0;
    const rateRatio = this.buffer.sampleRate / sr;
    const L = this._bufL;
    const R = this._bufR;

    for (let i = 0; i < blockLen; i++) {
      const t = startTime + i * invSr;
      if (t < this._startTime) continue;
      if (t >= this._stopTime) {
        if (!this._endedFired) {
          this._endedFired = true;
          this.ctx._queueEnded(this);
        }
        break;
      }
      if (this._pos >= len) {
        if (this.loop) {
          this._pos %= len;
        } else {
          if (!this._endedFired) {
            this._endedFired = true;
            this.ctx._queueEnded(this);
          }
          break;
        }
      }
      const idx = Math.floor(this._pos);
      const frac = this._pos - idx;
      const idx2 = idx + 1 < len ? idx + 1 : (this.loop ? 0 : idx);
      L[i] = ch0[idx] + (ch0[idx2] - ch0[idx]) * frac;
      R[i] = ch1[idx] + (ch1[idx2] - ch1[idx]) * frac;
      this._pos += this.playbackRate.getValueAtTime(t) * rateRatio;
    }
  }
}

class OfflineBiquadFilterNode extends OfflineAudioNode {
  constructor(ctx) {
    super(ctx);
    this.type = 'lowpass';
    this.frequency = new OfflineAudioParam(350);
    this.Q = new OfflineAudioParam(1);
    this.gain = new OfflineAudioParam(0);
    // DF2T state for stereo
    this._z1L = 0; this._z2L = 0;
    this._z1R = 0; this._z2R = 0;
    this._lastType = null;
    this._lastFreq = -1;
    this._lastQ = -1;
    this._b0 = 1; this._b1 = 0; this._b2 = 0;
    this._a1 = 0; this._a2 = 0;
  }

  _updateCoeffs(freq, q) {
    const sr = this.ctx.sampleRate;
    const safeFreq = Math.max(10, Math.min(sr * 0.45, Number.isFinite(freq) ? freq : 350));
    const safeQ = Math.max(0.001, Math.min(100, Number.isFinite(q) ? q : 0.707));
    if (
      this._lastType === this.type &&
      Math.abs(safeFreq - this._lastFreq) < 0.5 &&
      Math.abs(safeQ - this._lastQ) < 0.002
    ) {
      return;
    }
    this._lastType = this.type;
    this._lastFreq = safeFreq;
    this._lastQ = safeQ;

    const w0 = (2 * Math.PI * safeFreq) / sr;
    const cosw0 = Math.cos(w0);
    const sinw0 = Math.sin(w0);
    const alpha = sinw0 / (2 * safeQ);
    let b0 = 1; let b1 = 0; let b2 = 0;
    let a0 = 1; let a1 = 0; let a2 = 0;

    switch (this.type) {
      case 'highpass':
        b0 = (1 + cosw0) / 2;
        b1 = -(1 + cosw0);
        b2 = (1 + cosw0) / 2;
        a0 = 1 + alpha;
        a1 = -2 * cosw0;
        a2 = 1 - alpha;
        break;
      case 'bandpass':
        b0 = alpha;
        b1 = 0;
        b2 = -alpha;
        a0 = 1 + alpha;
        a1 = -2 * cosw0;
        a2 = 1 - alpha;
        break;
      case 'lowpass':
      default:
        b0 = (1 - cosw0) / 2;
        b1 = 1 - cosw0;
        b2 = (1 - cosw0) / 2;
        a0 = 1 + alpha;
        a1 = -2 * cosw0;
        a2 = 1 - alpha;
        break;
    }
    const invA0 = 1 / a0;
    this._b0 = b0 * invA0;
    this._b1 = b1 * invA0;
    this._b2 = b2 * invA0;
    this._a1 = a1 * invA0;
    this._a2 = a2 * invA0;
  }

  _process(startTime, blockLen, token) {
    this._sumInputs(startTime, blockLen, token);
    const midTime = startTime + (blockLen * 0.5) / this.ctx.sampleRate;
    this._updateCoeffs(
      this.frequency.getValueAtTime(midTime),
      this.Q.getValueAtTime(midTime)
    );
    const b0 = this._b0; const b1 = this._b1; const b2 = this._b2;
    const a1 = this._a1; const a2 = this._a2;
    let z1L = this._z1L; let z2L = this._z2L;
    let z1R = this._z1R; let z2R = this._z2R;
    const L = this._bufL;
    const R = this._bufR;

    for (let i = 0; i < blockLen; i++) {
      const xL = L[i];
      const yL = b0 * xL + z1L;
      z1L = b1 * xL - a1 * yL + z2L;
      z2L = b2 * xL - a2 * yL;
      L[i] = yL;

      const xR = R[i];
      const yR = b0 * xR + z1R;
      z1R = b1 * xR - a1 * yR + z2R;
      z2R = b2 * xR - a2 * yR;
      R[i] = yR;
    }
    this._z1L = z1L; this._z2L = z2L;
    this._z1R = z1R; this._z2R = z2R;
  }
}

class OfflineStereoPannerNode extends OfflineAudioNode {
  constructor(ctx) {
    super(ctx);
    this.pan = new OfflineAudioParam(0);
  }

  _process(startTime, blockLen, token) {
    this._sumInputs(startTime, blockLen, token);
    const midTime = startTime + (blockLen * 0.5) / this.ctx.sampleRate;
    const p = Math.max(-1, Math.min(1, this.pan.getValueAtTime(midTime)));
    const angle = ((p + 1) * Math.PI) * 0.25;
    const gL = Math.cos(angle);
    const gR = Math.sin(angle);
    const L = this._bufL;
    const R = this._bufR;
    for (let i = 0; i < blockLen; i++) {
      const mono = (L[i] + R[i]) * 0.5;
      L[i] = mono * gL * Math.SQRT2;
      R[i] = mono * gR * Math.SQRT2;
    }
  }
}

// Uniform Partitioned FFT Overlap-Add ConvolverNode (exact linear convolution!)
class OfflineConvolverNode extends OfflineAudioNode {
  constructor(ctx) {
    super(ctx);
    this._buffer = null;
    this.normalize = false;
    this._partSize = 2048;
    this._fftSize = 4096;
    this._irPartsL = [];
    this._irPartsR = [];
    this._fdlReL = [];
    this._fdlImL = [];
    this._fdlReR = [];
    this._fdlImR = [];
    this._inBufL = new Float32Array(this._partSize);
    this._inBufR = new Float32Array(this._partSize);
    this._outRingL = new Float32Array(this._fftSize);
    this._outRingR = new Float32Array(this._fftSize);
    this._partPos = 0;
    this._fdlIdx = 0;
    this._fftRe = new Float32Array(this._fftSize);
    this._fftIm = new Float32Array(this._fftSize);
    this._accRe = new Float32Array(this._fftSize);
    this._accIm = new Float32Array(this._fftSize);
    this._hasEnergy = false;
    this.wetOutputEnergy = 0;
  }

  get buffer() {
    return this._buffer;
  }

  set buffer(buf) {
    this._buffer = buf;
    this._irPartsL = [];
    this._irPartsR = [];
    this._fdlReL = [];
    this._fdlImL = [];
    this._fdlReR = [];
    this._fdlImR = [];
    this._inBufL.fill(0);
    this._inBufR.fill(0);
    this._outRingL.fill(0);
    this._outRingR.fill(0);
    this._partPos = 0;
    this._fdlIdx = 0;
    if (!buf || buf.length === 0) return;

    const ch0 = buf.getChannelData(0);
    const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : ch0;
    const numParts = Math.ceil(buf.length / this._partSize);
    // Cap tail length to avoid unnecessary zero partitions
    const maxParts = Math.min(numParts, 40);
    for (let p = 0; p < maxParts; p++) {
      const offset = p * this._partSize;
      const reL = new Float32Array(this._fftSize);
      const imL = new Float32Array(this._fftSize);
      const reR = new Float32Array(this._fftSize);
      const imR = new Float32Array(this._fftSize);
      const end = Math.min(buf.length, offset + this._partSize);
      for (let i = offset; i < end; i++) {
        reL[i - offset] = ch0[i];
        reR[i - offset] = ch1[i];
      }
      fftInPlace(reL, imL, false);
      fftInPlace(reR, imR, false);
      this._irPartsL.push({ re: reL, im: imL });
      this._irPartsR.push({ re: reR, im: imR });
      this._fdlReL.push(new Float32Array(this._fftSize));
      this._fdlImL.push(new Float32Array(this._fftSize));
      this._fdlReR.push(new Float32Array(this._fftSize));
      this._fdlImR.push(new Float32Array(this._fftSize));
    }
  }

  _processPartition() {
    const N = this._fftSize;
    const P = this._partSize;
    const numParts = this._irPartsL.length;
    if (numParts === 0) return;

    const fdlIdx = this._fdlIdx;

    // FFT of input block L
    const xReL = this._fdlReL[fdlIdx];
    const xImL = this._fdlImL[fdlIdx];
    xReL.fill(0);
    xImL.fill(0);
    xReL.set(this._inBufL, 0);
    fftInPlace(xReL, xImL, false);

    // FFT of input block R
    const xReR = this._fdlReR[fdlIdx];
    const xImR = this._fdlImR[fdlIdx];
    xReR.fill(0);
    xImR.fill(0);
    xReR.set(this._inBufR, 0);
    fftInPlace(xReR, xImR, false);

    // Accumulate spectral products for L
    const accRe = this._accRe;
    const accIm = this._accIm;
    accRe.fill(0);
    accIm.fill(0);
    for (let k = 0; k < numParts; k++) {
      const slot = (fdlIdx - k + numParts) % numParts;
      const aRe = this._fdlReL[slot];
      const aIm = this._fdlImL[slot];
      const bRe = this._irPartsL[k].re;
      const bIm = this._irPartsL[k].im;
      for (let i = 0; i < N; i++) {
        accRe[i] += aRe[i] * bRe[i] - aIm[i] * bIm[i];
        accIm[i] += aRe[i] * bIm[i] + aIm[i] * bRe[i];
      }
    }
    fftInPlace(accRe, accIm, true);
    for (let i = 0; i < N; i++) {
      this._outRingL[i] += accRe[i];
    }

    // Accumulate spectral products for R
    accRe.fill(0);
    accIm.fill(0);
    for (let k = 0; k < numParts; k++) {
      const slot = (fdlIdx - k + numParts) % numParts;
      const aRe = this._fdlReR[slot];
      const aIm = this._fdlImR[slot];
      const bRe = this._irPartsR[k].re;
      const bIm = this._irPartsR[k].im;
      for (let i = 0; i < N; i++) {
        accRe[i] += aRe[i] * bRe[i] - aIm[i] * bIm[i];
        accIm[i] += aRe[i] * bIm[i] + aIm[i] * bRe[i];
      }
    }
    fftInPlace(accRe, accIm, true);
    for (let i = 0; i < N; i++) {
      this._outRingR[i] += accRe[i];
    }

    this._fdlIdx = (fdlIdx + 1) % numParts;
    this._inBufL.fill(0);
    this._inBufR.fill(0);
  }

  _process(startTime, blockLen, token) {
    this._sumInputs(startTime, blockLen, token);
    if (this._irPartsL.length === 0) {
      this._clearBuf();
      return;
    }

    const L = this._bufL;
    const R = this._bufR;
    const P = this._partSize;

    // Fast path: skip FFT completely while input and tail are silent
    let blockPeak = 0;
    for (let i = 0; i < blockLen; i++) {
      const a = Math.abs(L[i]) + Math.abs(R[i]);
      if (a > blockPeak) blockPeak = a;
    }
    if (!this._hasEnergy && blockPeak === 0) {
      this._clearBuf();
      return;
    }
    if (blockPeak > 1e-7) this._hasEnergy = true;

    for (let i = 0; i < blockLen; i++) {
      this._inBufL[this._partPos] = L[i];
      this._inBufR[this._partPos] = R[i];
      const outL = this._outRingL[this._partPos];
      const outR = this._outRingR[this._partPos];
      L[i] = outL;
      R[i] = outR;
      this.wetOutputEnergy += outL * outL + outR * outR;
      this._partPos++;
      if (this._partPos >= P) {
        // Shift overlap buffer left by P
        this._outRingL.copyWithin(0, P);
        this._outRingL.fill(0, P);
        this._outRingR.copyWithin(0, P);
        this._outRingR.fill(0, P);
        this._processPartition();
        this._partPos = 0;
      }
    }
  }
}

class OfflineDynamicsCompressorNode extends OfflineAudioNode {
  constructor(ctx) {
    super(ctx);
    this.threshold = new OfflineAudioParam(-24);
    this.knee = new OfflineAudioParam(30);
    this.ratio = new OfflineAudioParam(12);
    this.attack = new OfflineAudioParam(0.003);
    this.release = new OfflineAudioParam(0.25);
    this._env = 0;
  }

  _process(startTime, blockLen, token) {
    this._sumInputs(startTime, blockLen, token);
    const sr = this.ctx.sampleRate;
    const thrDb = this.threshold.getValueAtTime(startTime);
    const kneeDb = Math.max(0, this.knee.getValueAtTime(startTime));
    const ratio = Math.max(1, this.ratio.getValueAtTime(startTime));
    const att = Math.max(0.0005, this.attack.getValueAtTime(startTime));
    const rel = Math.max(0.005, this.release.getValueAtTime(startTime));
    const attCoef = Math.exp(-1 / (sr * att));
    const relCoef = Math.exp(-1 / (sr * rel));
    const halfKnee = kneeDb * 0.5;
    const L = this._bufL;
    const R = this._bufR;
    let env = this._env;

    for (let i = 0; i < blockLen; i++) {
      const peak = Math.max(Math.abs(L[i]), Math.abs(R[i]));
      if (peak > env) {
        env = attCoef * env + (1 - attCoef) * peak;
      } else {
        env = relCoef * env + (1 - relCoef) * peak;
      }
      if (env > 1e-6) {
        const db = 20 * Math.log10(env);
        let gainDb = 0;
        if (db <= thrDb - halfKnee) {
          gainDb = 0;
        } else if (db >= thrDb + halfKnee) {
          gainDb = (thrDb + (db - thrDb) / ratio) - db;
        } else {
          const x = db - thrDb + halfKnee;
          gainDb = ((1 / ratio - 1) * x * x) / (2 * kneeDb);
        }
        const g = Math.pow(10, gainDb / 20);
        L[i] *= g;
        R[i] *= g;
      }
    }
    this._env = env;
  }
}

class OfflineWaveShaperNode extends OfflineAudioNode {
  constructor(ctx) {
    super(ctx);
    this.curve = null;
    this.oversample = 'none';
  }

  _shape(x) {
    const c = this.curve;
    if (!c || c.length < 2) return x;
    const n = c.length - 1;
    const clamped = Math.max(-1, Math.min(1, x));
    const pos = ((clamped + 1) * 0.5) * n;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const idx2 = idx < n ? idx + 1 : n;
    return c[idx] + (c[idx2] - c[idx]) * frac;
  }

  _process(startTime, blockLen, token) {
    this._sumInputs(startTime, blockLen, token);
    if (!this.curve) return;
    const L = this._bufL;
    const R = this._bufR;
    for (let i = 0; i < blockLen; i++) {
      L[i] = this._shape(L[i]);
      R[i] = this._shape(R[i]);
    }
  }
}

class OfflinePCMContext {
  constructor(sampleRate = SAMPLE_RATE) {
    this.sampleRate = sampleRate;
    this.currentTime = 0;
    this.state = 'running';
    this._nodes = [];
    this._endedQueue = [];
    this._renderToken = 0;
    this.destination = new OfflineDestinationNode(this);
  }

  _registerNode(node) {
    this._nodes.push(node);
  }

  _queueEnded(node) {
    this._endedQueue.push(node);
  }

  resume() {
    this.state = 'running';
    return Promise.resolve();
  }

  suspend() {
    this.state = 'suspended';
    return Promise.resolve();
  }

  close() {
    this.state = 'closed';
    return Promise.resolve();
  }

  createBuffer(channels, length, sr) {
    return new OfflineAudioBuffer(channels, length, sr || this.sampleRate);
  }

  createGain() {
    return new OfflineGainNode(this);
  }

  createOscillator() {
    return new OfflineOscillatorNode(this);
  }

  createBufferSource() {
    return new OfflineBufferSourceNode(this);
  }

  createBiquadFilter() {
    return new OfflineBiquadFilterNode(this);
  }

  createStereoPanner() {
    return new OfflineStereoPannerNode(this);
  }

  createConvolver() {
    return new OfflineConvolverNode(this);
  }

  createDynamicsCompressor() {
    return new OfflineDynamicsCompressorNode(this);
  }

  createWaveShaper() {
    return new OfflineWaveShaperNode(this);
  }

  render(durationSec, onTick = null) {
    const totalSamples = Math.max(BLOCK_SIZE, Math.round(durationSec * this.sampleRate));
    const outL = new Float32Array(totalSamples);
    const outR = new Float32Array(totalSamples);
    let offset = 0;
    let tickAccum = 0;
    const tickInterval = Math.round(this.sampleRate * 0.02); // 50Hz simulation tick

    while (offset < totalSamples) {
      if (onTick && tickAccum <= 0) {
        onTick(this.currentTime);
        tickAccum = tickInterval;
      }
      const blockLen = Math.min(BLOCK_SIZE, totalSamples - offset);
      this._renderToken++;
      if (this.state === 'running') {
        this.destination._ensureRendered(this.currentTime, blockLen, this._renderToken);
        outL.set(this.destination._bufL.subarray(0, blockLen), offset);
        outR.set(this.destination._bufR.subarray(0, blockLen), offset);
      } else {
        // Suspended/closed context emits zero PCM
        this.destination._clearBuf();
      }

      this.currentTime += blockLen / this.sampleRate;
      offset += blockLen;
      tickAccum -= blockLen;

      if (this._endedQueue.length > 0) {
        const ended = this._endedQueue.splice(0, this._endedQueue.length);
        for (let i = 0; i < ended.length; i++) {
          const n = ended[i];
          if (typeof n.onended === 'function') {
            try { n.onended(); } catch {}
          }
        }
      }
    }
    return { left: outL, right: outR, sampleRate: this.sampleRate, durationSec: totalSamples / this.sampleRate };
  }
}

// ---------------------------------------------------------------------------
// DSP Analysis Helpers
// ---------------------------------------------------------------------------
function toDb(linear) {
  return 20 * Math.log10(Math.max(1e-10, linear));
}

function round4(v) {
  return Number.isFinite(v) ? Math.round(v * 10000) / 10000 : 0;
}

function round2(v) {
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
}

function analyzePCM(pcm) {
  const L = pcm.left;
  const R = pcm.right;
  const n = L.length;
  let peak = 0;
  let sumSq = 0;
  let clippedSamples = 0;
  let boundaryDeltaMax = 0;
  let prevL = 0;
  let prevR = 0;

  for (let i = 0; i < n; i++) {
    const l = L[i];
    const r = R[i];
    const aL = Math.abs(l);
    const aR = Math.abs(r);
    if (aL > peak) peak = aL;
    if (aR > peak) peak = aR;
    if (aL > 1.0 || aR > 1.0) clippedSamples++;
    sumSq += (l * l + r * r) * 0.5;
    if (i > 0) {
      const dL = Math.abs(l - prevL);
      const dR = Math.abs(r - prevR);
      if (dL > boundaryDeltaMax) boundaryDeltaMax = dL;
      if (dR > boundaryDeltaMax) boundaryDeltaMax = dR;
    }
    prevL = l;
    prevR = r;
  }

  const rms = Math.sqrt(sumSq / Math.max(1, n));

  // Windowed FFT for spectral metrics (>3500Hz energy ratio, dominant Hz, centroid)
  const mono = new Float32Array(n);
  for (let i = 0; i < n; i++) mono[i] = (L[i] + R[i]) * 0.5;

  const fftLen = 8192;
  const hop = 4096;
  const re = new Float32Array(fftLen);
  const im = new Float32Array(fftLen);
  const win = new Float32Array(fftLen);
  for (let i = 0; i < fftLen; i++) {
    win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftLen - 1)));
  }

  const magAcc = new Float64Array(fftLen / 2);
  let frames = 0;
  for (let start = 0; start + fftLen <= n; start += hop) {
    for (let i = 0; i < fftLen; i++) {
      re[i] = mono[start + i] * win[i];
      im[i] = 0;
    }
    fftInPlace(re, im, false);
    for (let k = 0; k < fftLen / 2; k++) {
      magAcc[k] += re[k] * re[k] + im[k] * im[k];
    }
    frames++;
  }
  if (frames === 0 && n > 0) {
    const len = Math.min(fftLen, n);
    re.fill(0); im.fill(0);
    for (let i = 0; i < len; i++) {
      re[i] = mono[i] * (0.5 * (1 - Math.cos((2 * Math.PI * i) / Math.max(1, len - 1))));
    }
    fftInPlace(re, im, false);
    for (let k = 0; k < fftLen / 2; k++) {
      magAcc[k] += re[k] * re[k] + im[k] * im[k];
    }
    frames = 1;
  }

  const binHz = pcm.sampleRate / fftLen;
  let totalEnergy = 0;
  let highEnergy = 0;
  let centroidNum = 0;
  let maxBin = 1;
  let maxEnergy = 0;

  for (let k = 1; k < fftLen / 2; k++) {
    const f = k * binHz;
    const e = magAcc[k];
    totalEnergy += e;
    centroidNum += f * e;
    if (f > 3500) highEnergy += e;
    if (f >= 50 && f <= 2600 && e > maxEnergy) {
      maxEnergy = e;
      maxBin = k;
    }
  }

  // Quadratic interpolation around maxBin for accurate pitch readout
  let interpBin = maxBin;
  if (maxBin > 1 && maxBin < fftLen / 2 - 1) {
    const alpha = Math.log(Math.max(1e-20, magAcc[maxBin - 1]));
    const beta = Math.log(Math.max(1e-20, magAcc[maxBin]));
    const gamma = Math.log(Math.max(1e-20, magAcc[maxBin + 1]));
    const denom = alpha - 2 * beta + gamma;
    if (Math.abs(denom) > 1e-12) {
      interpBin = maxBin + (0.5 * (alpha - gamma)) / denom;
    }
  }

  const highFreqEnergyRatio = totalEnergy > 1e-20 ? highEnergy / totalEnergy : 0;
  const spectralCentroidHz = totalEnergy > 1e-20 ? centroidNum / totalEnergy : 0;
  const dominantHz = maxEnergy > 1e-20 ? interpBin * binHz : 0;

  return {
    samples: n,
    durationSec: round2(n / pcm.sampleRate),
    peak: round4(peak),
    peakDb: round2(toDb(peak)),
    rms: round4(rms),
    rmsDb: round2(toDb(rms)),
    clippedSamples,
    highFreqEnergyRatio: round4(highFreqEnergyRatio),
    boundaryDeltaMax: round4(boundaryDeltaMax),
    isSilent: rms <= 1e-6,
    nonEmpty: rms > 0,
    dominantHz: round2(dominantHz),
    spectralCentroidHz: round2(spectralCentroidHz),
  };
}

function measureWindowRms(pcm, startSec, endSec) {
  const s = Math.max(0, Math.floor(startSec * pcm.sampleRate));
  const e = Math.min(pcm.left.length, Math.floor(endSec * pcm.sampleRate));
  if (e <= s) return 0;
  let sumSq = 0;
  for (let i = s; i < e; i++) {
    sumSq += (pcm.left[i] * pcm.left[i] + pcm.right[i] * pcm.right[i]) * 0.5;
  }
  return Math.sqrt(sumSq / (e - s));
}

// ---------------------------------------------------------------------------
// Harness to spawn isolated synth + OfflinePCMContext pair
// ---------------------------------------------------------------------------
function createProbeRig() {
  let capturedCtx = null;
  const OrigWindow = globalThis.window;
  globalThis.window = {
    AudioContext: class extends OfflinePCMContext {
      constructor() {
        super(SAMPLE_RATE);
        capturedCtx = this;
      }
    },
  };
  const synth = createAudioSynth();
  synth.unlock();
  const ctx = capturedCtx;
  return {
    synth,
    ctx,
    cleanup() {
      synth.dispose();
      globalThis.window = OrigWindow;
    },
  };
}

// ---------------------------------------------------------------------------
// Scenario 1: Per-Stem Solo Sampling (bass, pad, melody, counter, perc, ambience, sfx)
// ---------------------------------------------------------------------------
function runS1PerStem() {
  const MUSIC_STEMS = ['bass', 'pad', 'melody', 'counter', 'perc'];
  const ALL_STEMS = [...MUSIC_STEMS, 'ambience', 'sfx'];
  const results = {};
  const renderSec = 8.0; // Covers multi-bar active orchestration where all 5 stems breathe

  for (const stemId of ALL_STEMS) {
    const rig = createProbeRig();
    const { synth, ctx } = rig;
    synth.setStemSolo(stemId);

    const state = {
      mode: 'PLAYING',
      waveId: 'FESTIVAL_RUSH',
      feverActive: false,
      windAccel: stemId === 'ambience' ? 110 : 30,
      windTelegraphTimer: 0,
    };

    let sfxFired = false;
    const pcm = ctx.render(renderSec, (t) => {
      synth.updateAmbience(state);
      if (stemId === 'sfx' && !sfxFired && t >= 0.25) {
        sfxFired = true;
        synth.handleEvents([
          { type: 'GIFT_SCORED', combo: 3 },
          { type: 'PERFECT_DROP', combo: 4, chimneyType: 'GOLDEN_WISH' },
          { type: 'DIAL_CLICK', index: 2 },
          { type: 'RATCHET_TICK', progress: 0.7, forgeWarn: true },
          { type: 'LID_SHATTERED' },
        ], state);
      }
    });

    const stats = analyzePCM(pcm);
    results[stemId] = stats;
    rig.cleanup();
  }

  const musicNonEmptyCount = MUSIC_STEMS.filter((id) => results[id].nonEmpty).length;
  return {
    stems: results,
    musicNonEmptyCount,
    musicTotal: MUSIC_STEMS.length,
    stemsNonEmpty: `${musicNonEmptyCount}/${MUSIC_STEMS.length}`,
  };
}

// ---------------------------------------------------------------------------
// Scenario 2: Core SFX Single-Shot Isolation
// ---------------------------------------------------------------------------
function runS2Events() {
  const specs = [
    { name: 'DIAL_CLICK_0', events: [{ type: 'DIAL_CLICK', index: 0 }], dur: 0.35 },
    { name: 'DIAL_CLICK_1', events: [{ type: 'DIAL_CLICK', index: 1 }], dur: 0.35 },
    { name: 'DIAL_CLICK_2', events: [{ type: 'DIAL_CLICK', index: 2 }], dur: 0.35 },
    { name: 'DIAL_CLICK_3', events: [{ type: 'DIAL_CLICK', index: 3 }], dur: 0.35 },
    { name: 'GOLDEN_WISH', events: [{ type: 'GOLDEN_WISH', combo: 3 }], dur: 0.9 },
    { name: 'GIFT_SCORED', events: [{ type: 'GIFT_SCORED', combo: 3 }], dur: 0.6 },
    { name: 'PERFECT_DROP', events: [{ type: 'PERFECT_DROP', combo: 3 }], dur: 0.7 },
    { name: 'LID_SHATTERED', events: [{ type: 'LID_SHATTERED' }], dur: 0.7 },
    { name: 'RATCHET_TICK_WARN', events: [{ type: 'RATCHET_TICK', progress: 0.85, forgeWarn: true }], dur: 0.45 },
    { name: 'COMBO_BREAK', events: [{ type: 'COMBO_BREAK', prevCombo: 5 }], dur: 0.6 },
    { name: 'SETTLEMENT', events: [{ type: 'SETTLEMENT' }], dur: 0.75 },
  ];

  const events = {};
  for (const sp of specs) {
    const rig = createProbeRig();
    const { synth, ctx } = rig;
    // Solo SFX bus so ambient wind/BGM don't contaminate single-shot measurements
    synth.setStemSolo('sfx');
    let fired = false;
    const pcm = ctx.render(sp.dur, (t) => {
      if (!fired && t >= 0.02) {
        fired = true;
        synth.handleEvents(sp.events, { mode: 'PLAYING', waveId: 'FESTIVAL_RUSH', feverActive: false });
      }
    });
    events[sp.name] = analyzePCM(pcm);
    rig.cleanup();
  }

  const scoredRms = events.GIFT_SCORED.rms;
  const perfectRms = events.PERFECT_DROP.rms;
  const perfectVsScoredRmsDeltaDb = round2(20 * Math.log10(Math.max(1e-8, perfectRms) / Math.max(1e-8, scoredRms)));

  return {
    events,
    perfectVsScoredRmsDeltaDb,
  };
}

// ---------------------------------------------------------------------------
// Scenario 3: Fever 8-Step Combo Pitch Monotonicity (< 1760Hz)
// ---------------------------------------------------------------------------
function runS3FeverRamp() {
  const steps = [];
  for (let combo = 1; combo <= 8; combo++) {
    const rig = createProbeRig();
    const { synth, ctx } = rig;
    synth.setStemSolo('sfx');
    let fired = false;
    const pcm = ctx.render(0.42, (t) => {
      if (!fired && t >= 0.02) {
        fired = true;
        synth.handleEvents([{ type: 'GIFT_SCORED', combo }], {
          mode: 'PLAYING',
          waveId: 'FESTIVAL_RUSH',
          feverActive: true,
        });
      }
    });
    const stats = analyzePCM(pcm);
    steps.push({
      combo,
      dominantHz: stats.dominantHz,
      peak: stats.peak,
      rms: stats.rms,
    });
    rig.cleanup();
  }

  let strictlyAscending = true;
  let allBelow1760 = true;
  const pitchSet = new Set();
  for (let i = 0; i < steps.length; i++) {
    if (steps[i].dominantHz >= 1760 || steps[i].dominantHz <= 0) allBelow1760 = false;
    // Bucket to nearest 5Hz for distinctness count
    pitchSet.add(Math.round(steps[i].dominantHz / 5) * 5);
    if (i > 0 && steps[i].dominantHz <= steps[i - 1].dominantHz) {
      strictlyAscending = false;
    }
  }

  return {
    steps,
    strictlyAscending,
    allBelow1760,
    distinctPitches: pitchSet.size,
  };
}

// ---------------------------------------------------------------------------
// Scenario 4: Full Mix Stress + Mute/Background Gate + Reverb Wet Tail Check
// ---------------------------------------------------------------------------
function runS4MixAndGate() {
  // 4A. Stress mix: POLAR_SQUALL + 5-stem FESTIVAL_RUSH + AURORA_NOVA + LID_SHATTERED
  const mixRig = createProbeRig();
  const mixState = {
    mode: 'PLAYING',
    waveId: 'FESTIVAL_RUSH',
    weatherId: 'POLAR_SQUALL',
    weatherEvent: { id: 'POLAR_SQUALL' },
    feverActive: true,
    windAccel: 130,
    windTelegraphTimer: 0.4,
  };

  let firedAurora = false;
  let firedShatter = false;
  let firedPerfect = false;
  const mixPcm = mixRig.ctx.render(3.2, (t) => {
    mixRig.synth.updateAmbience(mixState);
    if (!firedAurora && t >= 0.6) {
      firedAurora = true;
      mixRig.synth.handleEvents([{ type: 'AURORA_NOVA' }], mixState);
    }
    if (!firedShatter && t >= 1.2) {
      firedShatter = true;
      mixRig.synth.handleEvents([{ type: 'LID_SHATTERED' }], mixState);
    }
    if (!firedPerfect && t >= 1.8) {
      firedPerfect = true;
      mixRig.synth.handleEvents([{ type: 'PERFECT_DROP', combo: 6, chimneyType: 'GOLDEN_WISH' }], mixState);
    }
  });
  const mixStats = analyzePCM(mixPcm);
  const peakActiveVoices = mixRig.synth.getDiagnostics().voiceGuard.peakActive;
  mixRig.cleanup();

  // 4B. Measure BGM-only vs SFX-only RMS delta (same duration, active gameplay)
  const bgmRig = createProbeRig();
  bgmRig.synth.setStemMute('sfx', true);
  const bgmPcm = bgmRig.ctx.render(3.2, () => {
    bgmRig.synth.updateAmbience(mixState);
  });
  const bgmStats = analyzePCM(bgmPcm);
  bgmRig.cleanup();

  const sfxRig = createProbeRig();
  sfxRig.synth.setStemSolo('sfx');
  let s1 = false; let s2 = false; let s3 = false;
  const sfxPcm = sfxRig.ctx.render(3.2, (t) => {
    if (!s1 && t >= 0.6) { s1 = true; sfxRig.synth.handleEvents([{ type: 'AURORA_NOVA' }], mixState); }
    if (!s2 && t >= 1.2) { s2 = true; sfxRig.synth.handleEvents([{ type: 'LID_SHATTERED' }], mixState); }
    if (!s3 && t >= 1.8) { s3 = true; sfxRig.synth.handleEvents([{ type: 'PERFECT_DROP', combo: 6 }], mixState); }
  });
  const sfxStats = analyzePCM(sfxPcm);
  sfxRig.cleanup();

  const bgmVsSfxDeltaDb = round2(20 * Math.log10(Math.max(1e-8, sfxStats.rms) / Math.max(1e-8, bgmStats.rms)));

  // 4C. Mute & Background Suspend Gate Leak Test
  const gateRig = createProbeRig();
  // Warm up briefly so wind/BGM are live
  gateRig.ctx.render(0.5, () => gateRig.synth.updateAmbience(mixState));
  gateRig.synth.setMuted(true);
  // Let masterGain ramp down (20ms) then measure steady-state silence
  gateRig.ctx.render(0.08, () => gateRig.synth.updateAmbience(mixState));
  const mutedPcm = gateRig.ctx.render(0.4, () => gateRig.synth.updateAmbience(mixState));
  const mutedLeakPeak = analyzePCM(mutedPcm).peak;

  // Test pause + suspendForBackground
  gateRig.synth.setMuted(false);
  gateRig.synth.setPaused(true);
  gateRig.synth.suspendForBackground(60);
  gateRig.ctx.render(0.12, () => gateRig.synth.updateAmbience(mixState));
  const bgPcm = gateRig.ctx.render(0.4, () => gateRig.synth.updateAmbience(mixState));
  const bgLeakPeak = analyzePCM(bgPcm).peak;
  gateRig.cleanup();

  const muteLeakPeak = round4(Math.max(mutedLeakPeak, bgLeakPeak));

  // 4D. Reverb Wet IR Energy & Natural Decay Verification
  const revRig = createProbeRig();
  const mixer = revRig.synth.getStemMixer();
  // Mute dryBus temporarily so we inspect pure wet ConvolverNode output
  mixer.dryBus.gain.cancelScheduledValues(0);
  mixer.dryBus.gain.setValueAtTime(0, 0);
  mixer.dryBus.gain.value = 0;
  revRig.synth.setStemSolo('sfx');

  let revFired = false;
  const wetPcm = revRig.ctx.render(1.5, (t) => {
    if (!revFired && t >= 0.02) {
      revFired = true;
      revRig.synth.handleEvents([{ type: 'PERFECT_DROP', combo: 2 }], { mode: 'PLAYING' });
    }
  });
  const wetStats = analyzePCM(wetPcm);
  const earlyTailRms = measureWindowRms(wetPcm, 0.05, 0.30);
  const lateTailRms = measureWindowRms(wetPcm, 0.55, 1.05);
  const slot0Energy = mixer.convolverSlots?.[0]?.convolver?.wetOutputEnergy || 0;
  revRig.cleanup();

  return {
    mix: mixStats,
    bgmOnly: { peak: bgmStats.peak, rms: bgmStats.rms, rmsDb: bgmStats.rmsDb },
    sfxOnly: { peak: sfxStats.peak, rms: sfxStats.rms, rmsDb: sfxStats.rmsDb },
    bgmVsSfxDeltaDb,
    peakActiveVoices,
    muteGate: {
      mutedLeakPeak,
      bgLeakPeak,
      muteLeakPeak,
    },
    reverbWet: {
      wetPeak: wetStats.peak,
      wetRms: wetStats.rms,
      earlyTailRms: round4(earlyTailRms),
      lateTailRms: round4(lateTailRms),
      convolverEnergy: round4(slot0Energy),
      naturalDecay: earlyTailRms > 0 && lateTailRms > 0 && lateTailRms < earlyTailRms,
    },
  };
}

// ---------------------------------------------------------------------------
// Main Runner & Hard Threshold Evaluation
// ---------------------------------------------------------------------------
function main() {
  const s1 = runS1PerStem();
  const s2 = runS2Events();
  const s3 = runS3FeverRamp();
  const s4 = runS4MixAndGate();

  // Compute global worst-case metrics across all scenarios
  const allStats = [
    ...Object.values(s1.stems),
    ...Object.values(s2.events),
    s4.mix,
  ];
  const globalPeak = round4(Math.max(...allStats.map((x) => x.peak)));
  const clippedSamples = allStats.reduce((acc, x) => acc + x.clippedSamples, 0);
  const maxHighFreqRatio = round4(Math.max(...allStats.map((x) => x.highFreqEnergyRatio)));
  const maxBoundaryDelta = round4(Math.max(...allStats.map((x) => x.boundaryDeltaMax)));

  // Relative loudness checks against melody stem RMS dB (R6-FIX-2B)
  const melodyRms = Math.max(1e-10, s1.stems.melody?.rms || 0);
  const relDb = (stemId) => {
    const r = Math.max(1e-10, s1.stems[stemId]?.rms || 0);
    return round2(20 * Math.log10(r / melodyRms));
  };
  const stemRelativeToMelodyDb = {
    bass: relDb('bass'),
    pad: relDb('pad'),
    melody: 0,
    counter: relDb('counter'),
    perc: relDb('perc'),
  };
  const inRange = (val, min, max) => Number.isFinite(val) && val >= min && val <= max;

  const checks = {
    stemsNonEmpty: {
      value: s1.stemsNonEmpty,
      target: '5/5',
      pass: s1.musicNonEmptyCount === 5,
    },
    globalPeak: {
      value: globalPeak,
      target: '<= 0.92',
      pass: globalPeak <= 0.92,
    },
    clippedSamples: {
      value: clippedSamples,
      target: '=== 0',
      pass: clippedSamples === 0,
    },
    highFreqEnergyRatio: {
      value: maxHighFreqRatio,
      target: '<= 0.03',
      pass: maxHighFreqRatio <= 0.03,
    },
    boundaryDeltaMax: {
      value: maxBoundaryDelta,
      target: '<= 0.02',
      pass: maxBoundaryDelta <= 0.02,
    },
    muteLeakPeak: {
      value: s4.muteGate.muteLeakPeak,
      target: '<= 1e-4',
      pass: s4.muteGate.muteLeakPeak <= 1e-4,
    },
    bgmVsSfxDeltaDb: {
      value: s4.bgmVsSfxDeltaDb,
      target: '[4.0, 7.0] dB',
      pass: s4.bgmVsSfxDeltaDb >= 4.0 && s4.bgmVsSfxDeltaDb <= 7.0,
    },
    feverComboDistinctPitches: {
      value: s3.distinctPitches,
      target: '=== 8 (strictly ascending, < 1760Hz)',
      pass: s3.distinctPitches === 8 && s3.strictlyAscending && s3.allBelow1760,
    },
    perfectVsScoredRmsDeltaDb: {
      value: s2.perfectVsScoredRmsDeltaDb,
      target: '>= 2.0 dB',
      pass: s2.perfectVsScoredRmsDeltaDb >= 2.0,
    },
    peakActiveVoices: {
      value: s4.peakActiveVoices,
      target: '<= 18',
      pass: s4.peakActiveVoices <= 18,
    },
    reverbWetActive: {
      value: {
        wetRms: s4.reverbWet.wetRms,
        naturalDecay: s4.reverbWet.naturalDecay,
      },
      target: 'wetRms > 0 && naturalDecay === true',
      pass: s4.reverbWet.wetRms > 0 && s4.reverbWet.naturalDecay,
    },
    bassRelativeToMelodyDb: {
      value: stemRelativeToMelodyDb.bass,
      target: '[-8, +6] dB',
      pass: s1.stems.melody?.nonEmpty === true && s1.stems.bass?.nonEmpty === true && inRange(stemRelativeToMelodyDb.bass, -8, 6),
    },
    padRelativeToMelodyDb: {
      value: stemRelativeToMelodyDb.pad,
      target: '[-8, +6] dB',
      pass: s1.stems.melody?.nonEmpty === true && s1.stems.pad?.nonEmpty === true && inRange(stemRelativeToMelodyDb.pad, -8, 6),
    },
    counterRelativeToMelodyDb: {
      value: stemRelativeToMelodyDb.counter,
      target: '[-10, -1] dB',
      pass: s1.stems.melody?.nonEmpty === true && s1.stems.counter?.nonEmpty === true && inRange(stemRelativeToMelodyDb.counter, -10, -1),
    },
    percRelativeToMelodyDb: {
      value: stemRelativeToMelodyDb.perc,
      target: '[-18, -3] dB',
      pass: s1.stems.melody?.nonEmpty === true && s1.stems.perc?.nonEmpty === true && inRange(stemRelativeToMelodyDb.perc, -18, -3),
    },
  };

  const allPassed = Object.values(checks).every((c) => c.pass);
  const report = {
    probe: 'R6-W3-PROBE',
    sampleRate: SAMPLE_RATE,
    allPassed,
    checks,
    stemRelativeToMelodyDb,
    S1_PER_STEM: s1,
    S2_EVENTS: s2,
    S3_FEVER_RAMP: s3,
    S4_MIX_AND_GATE: s4,
  };

  console.log(JSON.stringify(report, null, 2));
  if (!allPassed) {
    process.exitCode = 1;
  }
}

main();
