/**
 * 《星芒雪夜》R6-W1-MIXER — 7+1 分轨混音台 + 单一权威木屋暖混响 + 分轨 Ducking
 *
 * 拓扑（单一权威契约）：
 *   7 条独立分轨总线（musicBassBus / musicPadBus / musicMelodyBus / musicCounterBus /
 *   musicPercBus / ambienceBus / sfxBus）+ reverbSendBus：
 *     inputGain -> [HP] -> LP(<=3200Hz) -> StereoPanner(或安全直通) -> duckGain
 *               -> outputGain(baseGain * mute/solo)
 *                  -> dryBus(dryGain)
 *                  -> reverbSend(spec.reverbSend) -> reverbSendBus
 *
 *   reverbSendBus -> 双槽位 ConvolverNode（程序化木屋脉冲，节流 <= 1次/2秒）
 *                 -> wetLowpass(<=2600Hz) -> wetBus(wetGain)
 *
 *   dryBus + wetBus -> masterLowpass(<=3200Hz) -> DynamicsCompressorNode
 *                   -> softClipper(可选) -> masterGain -> destination
 *
 * 硬边界：
 *   - 不修改 src/audio/core/*、src/audio.js、src/main.js
 *   - 复用 reverb_dry_trim.js（wet ∈ [0.14, 0.36], dry ∈ [0.64, 0.86], wet+dry=1, decay ∈ [0.72, 1.65]）
 *   - 复用 voice_guard.js 低通红线（<= 3200Hz）与软限幅保护
 *   - 兼容缺失 createStereoPanner / createConvolver / createDynamicsCompressor / createWaveShaper 的精简/mock 环境
 */

import {
  REVERB_DRY_TRIM_DEFAULTS,
  clampReverbTrim,
  createReverbDryTrimController,
} from '../core/reverb_dry_trim.js';
import {
  SAFE_LOWPASS_CUTOFF_HZ,
  SAFE_GAIN_PEAK_CAP,
  MIN_FADE_OUT_SEC,
  clampLowpassCutoffHz,
  applyLowpassGuard,
} from '../core/voice_guard.js';

export const STEM_IDS = Object.freeze([
  'bass',
  'pad',
  'melody',
  'counter',
  'perc',
  'ambience',
  'sfx',
]);

export const STEM_SPECS = Object.freeze({
  bass: Object.freeze({
    id: 'bass',
    busName: 'musicBassBus',
    hpHz: 55,
    lpHz: 320,
    pan: 0.0,
    reverbSend: 0.08,
    defaultGain: 0.62,
    duckMedium: 1.0,
    duckHeavy: 1.0,
  }),
  pad: Object.freeze({
    id: 'pad',
    busName: 'musicPadBus',
    hpHz: 160,
    lpHz: 920,
    pan: 0.0,
    reverbSend: 0.42,
    defaultGain: 0.46,
    duckMedium: 0.72,
    duckHeavy: 0.58,
  }),
  melody: Object.freeze({
    id: 'melody',
    busName: 'musicMelodyBus',
    hpHz: 260,
    lpHz: 2800,
    pan: -0.12,
    reverbSend: 0.28,
    defaultGain: 0.7,
    duckMedium: 0.76,
    duckHeavy: 0.63,
  }),
  counter: Object.freeze({
    id: 'counter',
    busName: 'musicCounterBus',
    hpHz: 300,
    lpHz: 2000,
    pan: 0.26,
    reverbSend: 0.34,
    defaultGain: 0.68,
    duckMedium: 0.7,
    duckHeavy: 0.55,
  }),
  perc: Object.freeze({
    id: 'perc',
    busName: 'musicPercBus',
    hpHz: 650,
    lpHz: 3150,
    pan: 0.1,
    reverbSend: 0.22,
    defaultGain: 0.96,
    duckMedium: 1.0,
    duckHeavy: 1.0,
  }),
  ambience: Object.freeze({
    id: 'ambience',
    busName: 'ambienceBus',
    hpHz: null,
    lpHz: 2200,
    pan: 0.0,
    reverbSend: 0.22,
    defaultGain: 0.5,
    duckMedium: 1.0,
    duckHeavy: 0.72,
  }),
  sfx: Object.freeze({
    id: 'sfx',
    busName: 'sfxBus',
    hpHz: null,
    lpHz: SAFE_LOWPASS_CUTOFF_HZ,
    pan: 0.0,
    reverbSend: 0.2,
    defaultGain: 0.78,
    duckMedium: 1.0,
    duckHeavy: 1.0,
  }),
});

export const DUCK_PROFILES = Object.freeze({
  medium: Object.freeze({
    attackSec: 0.018,
    releaseSec: 0.22,
    targets: Object.freeze({
      bass: 1.0,
      pad: 0.72,
      melody: 0.76,
      counter: 0.7,
      perc: 1.0,
      ambience: 1.0,
      sfx: 1.0,
    }),
  }),
  heavy: Object.freeze({
    attackSec: 0.025,
    releaseSec: 0.42,
    targets: Object.freeze({
      bass: 1.0,
      pad: 0.58,
      melody: 0.63,
      counter: 0.55,
      perc: 1.0,
      ambience: 0.72,
      sfx: 1.0,
    }),
  }),
});

export const REVERB_IR_LOWPASS_HZ = 2400;
export const WET_LOWPASS_HZ = 2600;
export const IR_SWAP_THRESHOLD_SEC = 0.25;
export const IR_SWAP_COOLDOWN_SEC = 2.0;
export const IR_CROSSFADE_SEC = 0.12;

export const MASTER_COMPRESSOR_DEFAULTS = Object.freeze({
  threshold: -14,
  knee: 20,
  ratio: 3.2,
  attack: 0.008,
  release: 0.18,
});

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function getNow(audioCtx) {
  const t = audioCtx?.currentTime;
  return Number.isFinite(t) ? t : 0;
}

function setParamImmediate(param, value, nowSec = 0) {
  if (!param) return;
  if (typeof param.cancelScheduledValues === 'function') {
    param.cancelScheduledValues(nowSec);
  }
  if (typeof param.setValueAtTime === 'function') {
    param.setValueAtTime(value, nowSec);
  }
  if ('value' in param) {
    param.value = value;
  }
}

function rampParam(param, targetValue, nowSec, durationSec = 0.015) {
  if (!param) return;
  const safeDur = Math.max(0.001, Number.isFinite(durationSec) ? durationSec : 0.015);
  const current = Number.isFinite(param.value) ? param.value : targetValue;
  if (typeof param.cancelScheduledValues === 'function') {
    param.cancelScheduledValues(nowSec);
  }
  if (typeof param.setValueAtTime === 'function') {
    param.setValueAtTime(current, nowSec);
  }
  if (typeof param.linearRampToValueAtTime === 'function') {
    param.linearRampToValueAtTime(targetValue, nowSec + safeDur);
  } else if (typeof param.setValueAtTime === 'function') {
    param.setValueAtTime(targetValue, nowSec + safeDur);
  }
  if ('value' in param) {
    param.value = targetValue;
  }
}

function safeConnect(from, to) {
  if (from && to && typeof from.connect === 'function') {
    from.connect(to);
  }
}

function safeDisconnect(node) {
  if (node && typeof node.disconnect === 'function') {
    try {
      node.disconnect();
    } catch {
      // Already disconnected or mock node
    }
  }
}

function createMulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 构建温和的 tanh 软削波保护曲线（用于母带限幅后兜底防止偶发瞬态削波）。
 */
function createSoftClipCurve(samples = 1024, drive = 1.15) {
  const curve = new Float32Array(samples);
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(drive * x) / norm;
  }
  return curve;
}

/**
 * 创建程序化双声道木屋暖混响脉冲响应（Pure in-memory, <10ms, 零外部资源）。
 * - 确定性粉噪（Paul Kellet 滤波）+ 指数衰减
 * - 早期木屋反射点：18ms / 37ms / 62ms（左右轻微错开增加自然宽度）
 * - 级联双极低通 <= 2400Hz，保证温润不刺耳
 */
export function createCozyCabinImpulse(audioCtx, decaySec = 1.35) {
  if (!audioCtx || typeof audioCtx.createBuffer !== 'function') {
    return null;
  }

  const safeDecay = clamp(
    Number.isFinite(decaySec) ? decaySec : 1.35,
    REVERB_DRY_TRIM_DEFAULTS.minDecaySec,
    REVERB_DRY_TRIM_DEFAULTS.maxDecaySec
  );
  const sampleRate =
    Number.isFinite(audioCtx.sampleRate) && audioCtx.sampleRate > 0
      ? audioCtx.sampleRate
      : 48000;
  const length = Math.max(128, Math.floor(sampleRate * safeDecay));
  const buffer = audioCtx.createBuffer(2, length, sampleRate);

  const cutoffHz = Math.min(2200, REVERB_IR_LOWPASS_HZ);
  const alpha = 1 - Math.exp((-2 * Math.PI * cutoffHz) / sampleRate);
  const tau = safeDecay / 4.2;

  // 早期反射点（秒）：18ms / 37ms / 62ms
  const earlyReflections = [
    [
      { sec: 0.018, amp: 0.34 },
      { sec: 0.037, amp: 0.24 },
      { sec: 0.062, amp: 0.16 },
    ],
    [
      { sec: 0.0195, amp: 0.32 },
      { sec: 0.039, amp: 0.22 },
      { sec: 0.0645, amp: 0.15 },
    ],
  ];

  const seeds = [0x51a7f011, 0x9e3779b9];
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    const rng = createMulberry32(seeds[ch]);

    // Paul Kellet 粉噪滤波器状态
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    // 级联双极低通状态
    let lp1 = 0;
    let lp2 = 0;

    // 注入指数衰减粉噪尾部
    for (let i = 0; i < length; i++) {
      const white = rng() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.095;
      b6 = white * 0.115926;

      const t = i / sampleRate;
      // 前 8ms 柔和淡入，避免脉冲头硬阶跃
      const fadeIn = t < 0.008 ? t / 0.008 : 1;
      const env = fadeIn * Math.exp(-t / tau);
      const raw = pink * env;

      // 双极低通滤波（<= 2400Hz）
      lp1 += alpha * (raw - lp1);
      lp2 += alpha * (lp1 - lp2);
      data[i] = lp2;
    }

    // 叠加木屋早期反射点
    for (const ref of earlyReflections[ch]) {
      const idx = Math.floor(ref.sec * sampleRate);
      if (idx >= 0 && idx < length) {
        data[idx] += ref.amp;
      }
      // 柔和的相邻抽头模拟木板漫反射
      if (idx + 1 < length) {
        data[idx + 1] += ref.amp * 0.45;
      }
    }

    // 末尾 15ms 线性淡出归零，杜绝截断爆音
    const fadeSamples = Math.min(length, Math.max(1, Math.floor(sampleRate * MIN_FADE_OUT_SEC)));
    for (let i = 0; i < fadeSamples; i++) {
      const idx = length - 1 - i;
      const v = data[idx] * (i / fadeSamples);
      data[idx] = v === 0 ? 0 : v;
    }

    // 温和峰值归一化
    let peak = 0;
    for (let i = 0; i < length; i++) {
      const abs = Math.abs(data[i]);
      if (abs > peak) peak = abs;
    }
    if (peak > 1e-6) {
      const scale = 0.65 / peak;
      for (let i = 0; i < length; i++) {
        data[i] *= scale;
      }
    }
  }

  return buffer;
}

/**
 * 创建 7+1 独立分轨混音台（含单一权威木屋 ConvolverNode 混响 + 分轨 Ducking + 母带限幅）。
 *
 * @param {AudioContext} audioCtx - Web Audio 上下文或兼容 mock
 * @param {object} [reverbTrimController] - createReverbDryTrimController() 实例（缺省自动创建）
 * @param {object} [opts] - { destination, masterGain, masterLowpassHz, softClip }
 */
export function createStemMixer(audioCtx, reverbTrimController = null, opts = {}) {
  if (!audioCtx || typeof audioCtx.createGain !== 'function') {
    throw new TypeError('createStemMixer requires an AudioContext-like object with createGain()');
  }

  const trimController =
    reverbTrimController &&
    typeof reverbTrimController.getParams === 'function' &&
    typeof reverbTrimController.update === 'function'
      ? reverbTrimController
      : createReverbDryTrimController();

  const createdNodes = [];
  const trackNode = (node) => {
    if (node) createdNodes.push(node);
    return node;
  };

  const makeGain = (initialValue = 1.0) => {
    const node = trackNode(audioCtx.createGain());
    setParamImmediate(node.gain, initialValue, getNow(audioCtx));
    return node;
  };

  const makeFilter = (type, freqHz, q = 0.707) => {
    if (typeof audioCtx.createBiquadFilter !== 'function') return null;
    const node = trackNode(audioCtx.createBiquadFilter());
    node.type = type;
    if (node.frequency) setParamImmediate(node.frequency, freqHz, getNow(audioCtx));
    if (node.Q) setParamImmediate(node.Q, q, getNow(audioCtx));
    return node;
  };

  const hasStereoPanner = typeof audioCtx.createStereoPanner === 'function';
  const hasConvolver = typeof audioCtx.createConvolver === 'function';
  const hasCompressor = typeof audioCtx.createDynamicsCompressor === 'function';
  const hasWaveShaper =
    opts.softClip !== false && typeof audioCtx.createWaveShaper === 'function';

  // ---- 母带输出链 ----
  const destination = opts.destination ?? audioCtx.destination ?? null;
  const masterGainValue = Number.isFinite(opts.masterGain) ? clamp(opts.masterGain, 0, 1) : 1.0;
  let currentMasterLowpassHz = clampLowpassCutoffHz(
    opts.masterLowpassHz ?? SAFE_LOWPASS_CUTOFF_HZ,
    SAFE_LOWPASS_CUTOFF_HZ
  );

  const dryBus = makeGain(REVERB_DRY_TRIM_DEFAULTS.minDryGain);
  const wetBus = makeGain(REVERB_DRY_TRIM_DEFAULTS.maxWetGain);
  const reverbSendBus = makeGain(1.0);

  const masterLowpass = makeFilter('lowpass', currentMasterLowpassHz, 0.707);
  if (masterLowpass) {
    applyLowpassGuard(masterLowpass, currentMasterLowpassHz, {
      maxCutoffHz: SAFE_LOWPASS_CUTOFF_HZ,
      atTimeSec: getNow(audioCtx),
    });
  }

  let compressor = null;
  if (hasCompressor) {
    compressor = trackNode(audioCtx.createDynamicsCompressor());
    const now = getNow(audioCtx);
    setParamImmediate(compressor.threshold, MASTER_COMPRESSOR_DEFAULTS.threshold, now);
    setParamImmediate(compressor.knee, MASTER_COMPRESSOR_DEFAULTS.knee, now);
    setParamImmediate(compressor.ratio, MASTER_COMPRESSOR_DEFAULTS.ratio, now);
    setParamImmediate(compressor.attack, MASTER_COMPRESSOR_DEFAULTS.attack, now);
    setParamImmediate(compressor.release, MASTER_COMPRESSOR_DEFAULTS.release, now);
  }

  let softClipper = null;
  if (hasWaveShaper) {
    softClipper = trackNode(audioCtx.createWaveShaper());
    softClipper.curve = createSoftClipCurve(1024, 1.15);
    softClipper.oversample = '2x';
  }

  const masterGain = makeGain(masterGainValue);

  // 连接母带主链: [dryBus, wetBus] -> masterLowpass -> compressor -> softClipper -> masterGain -> destination
  const masterEntry = masterLowpass ?? compressor ?? softClipper ?? masterGain;
  safeConnect(dryBus, masterEntry);
  safeConnect(wetBus, masterEntry);

  let tail = masterEntry;
  if (masterLowpass && compressor) {
    safeConnect(tail, compressor);
    tail = compressor;
  }
  if (softClipper && tail !== softClipper) {
    safeConnect(tail, softClipper);
    tail = softClipper;
  }
  if (tail !== masterGain) {
    safeConnect(tail, masterGain);
  }
  if (destination) {
    safeConnect(masterGain, destination);
  }

  // ---- 单一权威双槽位木屋混响 ----
  const initialTrim = clampReverbTrim(trimController.getParams());
  let currentTrim = { ...initialTrim };
  let activeDecaySec = initialTrim.decaySec;
  let activeSlot = 0; // 0 = slotA, 1 = slotB
  let lastSwapSec = -Infinity;

  setParamImmediate(dryBus.gain, initialTrim.dryGain, getNow(audioCtx));
  setParamImmediate(wetBus.gain, initialTrim.wetGain, getNow(audioCtx));

  let wetLowpass = null;
  const convolverSlots = [];

  if (hasConvolver) {
    wetLowpass = makeFilter('lowpass', WET_LOWPASS_HZ, 0.707);
    if (wetLowpass) {
      applyLowpassGuard(wetLowpass, WET_LOWPASS_HZ, {
        maxCutoffHz: SAFE_LOWPASS_CUTOFF_HZ,
        atTimeSec: getNow(audioCtx),
      });
    }

    const initialIr = createCozyCabinImpulse(audioCtx, activeDecaySec);
    for (let i = 0; i < 2; i++) {
      const convolver = trackNode(audioCtx.createConvolver());
      convolver.normalize = false;
      if (initialIr && i === 0) {
        convolver.buffer = initialIr;
      }
      const slotGain = makeGain(i === 0 ? 1.0 : 0.0);
      safeConnect(reverbSendBus, convolver);
      safeConnect(convolver, slotGain);
      safeConnect(slotGain, wetLowpass ?? wetBus);
      convolverSlots.push({ convolver, slotGain });
    }
    if (wetLowpass) {
      safeConnect(wetLowpass, wetBus);
    }
  } else {
    // Headless / 缺失 ConvolverNode 环境：安全直通干声，不抛错
    // reverbSendBus 仍存在供各轨连接，但不引入失真或异常
  }

  // ---- 7 条独立分轨总线 ----
  const stems = Object.create(null);
  const buses = Object.create(null);
  let soloStemId = null;

  for (const id of STEM_IDS) {
    const spec = STEM_SPECS[id];
    const inputGain = makeGain(1.0);
    const hpFilter = spec.hpHz != null ? makeFilter('highpass', spec.hpHz, 0.707) : null;
    const lpFilter = spec.lpHz != null ? makeFilter('lowpass', Math.min(spec.lpHz, SAFE_LOWPASS_CUTOFF_HZ), 0.707) : null;
    if (lpFilter) {
      applyLowpassGuard(lpFilter, Math.min(spec.lpHz, SAFE_LOWPASS_CUTOFF_HZ), {
        maxCutoffHz: SAFE_LOWPASS_CUTOFF_HZ,
        atTimeSec: getNow(audioCtx),
      });
    }

    let panner = null;
    if (hasStereoPanner) {
      panner = trackNode(audioCtx.createStereoPanner());
      if (panner.pan) {
        setParamImmediate(panner.pan, clamp(spec.pan, -1, 1), getNow(audioCtx));
      }
    }

    const duckGain = makeGain(1.0);
    const outputGain = makeGain(spec.defaultGain);
    const reverbSendGain = makeGain(spec.reverbSend);

    // 串联轨道节点: inputGain -> [hp] -> [lp] -> [panner] -> duckGain -> outputGain
    let chain = inputGain;
    if (hpFilter) {
      safeConnect(chain, hpFilter);
      chain = hpFilter;
    }
    if (lpFilter) {
      safeConnect(chain, lpFilter);
      chain = lpFilter;
    }
    if (panner) {
      safeConnect(chain, panner);
      chain = panner;
    }
    safeConnect(chain, duckGain);
    safeConnect(duckGain, outputGain);

    // 分流干声与混响发送
    safeConnect(outputGain, dryBus);
    safeConnect(outputGain, reverbSendGain);
    safeConnect(reverbSendGain, reverbSendBus);

    const stemEntry = {
      id,
      spec,
      inputGain,
      hpFilter,
      lpFilter,
      panner,
      duckGain,
      outputGain,
      reverbSendGain,
      muted: false,
      baseGain: spec.defaultGain,
      duckFactor: 1.0,
      effectiveGain: spec.defaultGain,
    };

    stems[id] = stemEntry;
    buses[spec.busName] = inputGain;
  }

  function applyStemMuteSolo(stemEntry, nowSec) {
    const isAudible = soloStemId ? soloStemId === stemEntry.id : !stemEntry.muted;
    const targetGain = isAudible ? stemEntry.baseGain : 0.0;
    stemEntry.effectiveGain = targetGain;
    // Mute/Solo 切换需要快速可靠响应（供离线探针逐轨隔离采样）
    setParamImmediate(stemEntry.outputGain.gain, targetGain, nowSec);
  }

  function setStemMute(stemId, muted) {
    const stem = stems[stemId];
    if (!stem) return false;
    stem.muted = Boolean(muted);
    applyStemMuteSolo(stem, getNow(audioCtx));
    return true;
  }

  function setStemSolo(stemId) {
    if (stemId !== null && stemId !== undefined && !stems[stemId]) {
      return false;
    }
    soloStemId = stemId ?? null;
    const now = getNow(audioCtx);
    for (const id of STEM_IDS) {
      applyStemMuteSolo(stems[id], now);
    }
    return true;
  }

  function triggerDuck(level = 'medium') {
    const profile = DUCK_PROFILES[level] ?? DUCK_PROFILES.medium;
    const now = getNow(audioCtx);
    const attackEnd = now + profile.attackSec;
    const releaseEnd = attackEnd + profile.releaseSec;

    for (const id of STEM_IDS) {
      const target = profile.targets[id] ?? 1.0;
      const stem = stems[id];
      const param = stem.duckGain.gain;

      // bass / perc / sfx 恒为 1.0，不写入任何压低包络
      if (target >= 1.0) {
        stem.duckFactor = 1.0;
        setParamImmediate(param, 1.0, now);
        continue;
      }

      stem.duckFactor = target;
      const current = Number.isFinite(param.value) ? param.value : 1.0;
      if (typeof param.cancelScheduledValues === 'function') {
        param.cancelScheduledValues(now);
      }
      if (typeof param.setValueAtTime === 'function') {
        param.setValueAtTime(current, now);
      }
      if (typeof param.linearRampToValueAtTime === 'function') {
        param.linearRampToValueAtTime(target, attackEnd);
        param.linearRampToValueAtTime(1.0, releaseEnd);
      } else if (typeof param.setValueAtTime === 'function') {
        param.setValueAtTime(target, attackEnd);
        param.setValueAtTime(1.0, releaseEnd);
      }
      if ('value' in param) {
        param.value = target;
      }
    }

    return {
      level: DUCK_PROFILES[level] ? level : 'medium',
      attackSec: profile.attackSec,
      releaseSec: profile.releaseSec,
      attackEndSec: attackEnd,
      releaseEndSec: releaseEnd,
      targets: { ...profile.targets },
    };
  }

  function updateReverbTrim(sceneDensity = 0, dt = 0) {
    const rawParams = trimController.update(sceneDensity, dt);
    const next = clampReverbTrim(rawParams);
    const now = getNow(audioCtx);

    currentTrim = { ...next };
    rampParam(dryBus.gain, next.dryGain, now, 0.04);
    rampParam(wetBus.gain, next.wetGain, now, 0.04);

    // 双槽位节流交叉切换 ConvolverNode（变化 > 0.25s 且 <= 1次/2秒）
    if (
      hasConvolver &&
      convolverSlots.length === 2 &&
      Math.abs(next.decaySec - activeDecaySec) > IR_SWAP_THRESHOLD_SEC &&
      now - lastSwapSec >= IR_SWAP_COOLDOWN_SEC
    ) {
      const nextSlot = activeSlot === 0 ? 1 : 0;
      const newIr = createCozyCabinImpulse(audioCtx, next.decaySec);
      if (newIr) {
        convolverSlots[nextSlot].convolver.buffer = newIr;
        rampParam(convolverSlots[activeSlot].slotGain.gain, 0.0, now, IR_CROSSFADE_SEC);
        rampParam(convolverSlots[nextSlot].slotGain.gain, 1.0, now, IR_CROSSFADE_SEC);
        activeSlot = nextSlot;
        activeDecaySec = next.decaySec;
        lastSwapSec = now;
      }
    }

    return { ...currentTrim };
  }

  function setMasterLowpassHz(hz) {
    const clampedHz = clampLowpassCutoffHz(hz, SAFE_LOWPASS_CUTOFF_HZ);
    currentMasterLowpassHz = clampedHz;
    if (masterLowpass) {
      applyLowpassGuard(masterLowpass, clampedHz, {
        maxCutoffHz: SAFE_LOWPASS_CUTOFF_HZ,
        atTimeSec: getNow(audioCtx),
      });
    }
    return clampedHz;
  }

  function setMasterGain(gain, rampSec = MIN_FADE_OUT_SEC) {
    const safeGain = clamp(Number.isFinite(gain) ? gain : 0, 0, 1);
    rampParam(masterGain.gain, safeGain, getNow(audioCtx), rampSec);
    return safeGain;
  }

  function getStemInput(stemId) {
    return stems[stemId]?.inputGain ?? null;
  }

  function getStemStates() {
    const stemStates = {};
    for (const id of STEM_IDS) {
      const s = stems[id];
      stemStates[id] = {
        id: s.id,
        busName: s.spec.busName,
        muted: s.muted,
        solo: soloStemId === s.id,
        audible: soloStemId ? soloStemId === s.id : !s.muted,
        baseGain: s.baseGain,
        effectiveGain: s.effectiveGain,
        duckFactor: s.duckFactor,
        pan: s.spec.pan,
        reverbSend: s.spec.reverbSend,
        hpHz: s.spec.hpHz,
        lpHz: s.spec.lpHz,
      };
    }

    return {
      stems: stemStates,
      soloStem: soloStemId,
      wetGain: currentTrim.wetGain,
      dryGain: currentTrim.dryGain,
      sum: currentTrim.wetGain + currentTrim.dryGain,
      decaySec: currentTrim.decaySec,
      activeDecaySec,
      masterLowpassHz: currentMasterLowpassHz,
      sfxGainCap: SAFE_GAIN_PEAK_CAP,
      hasConvolver,
      hasStereoPanner,
      hasCompressor,
      hasWaveShaper,
    };
  }

  function dispose() {
    for (const node of createdNodes) {
      safeDisconnect(node);
    }
    createdNodes.length = 0;
  }

  return {
    STEM_IDS,
    // 7+1 总线直达引用
    musicBassBus: buses.musicBassBus,
    musicPadBus: buses.musicPadBus,
    musicMelodyBus: buses.musicMelodyBus,
    musicCounterBus: buses.musicCounterBus,
    musicPercBus: buses.musicPercBus,
    ambienceBus: buses.ambienceBus,
    sfxBus: buses.sfxBus,
    reverbSendBus,
    // 内部主链只读引用（供探针/单测校验）
    dryBus,
    wetBus,
    wetLowpass,
    masterLowpass,
    compressor,
    softClipper,
    masterGain,
    convolverSlots,
    buses,
    // 核心接口
    getStemInput,
    getStemStates,
    setStemMute,
    setStemSolo,
    triggerDuck,
    updateReverbTrim,
    setMasterLowpassHz,
    setMasterGain,
    dispose,
  };
}
