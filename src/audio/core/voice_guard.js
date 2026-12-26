/**
 * 音频声部守卫（纯 ES 模块，零构建依赖）
 * - 硬上限默认 MAX_ACTIVE_VOICES = 18
 * - 淘汰策略：最低 priority 优先；同优先级取最早 startedAt
 * - 回收策略：严禁直接硬 stop()，强制 >= 15ms 淡出后回收
 * - R13-T05：单通道音量上限 + 泛音冷却节流，确保抢旗/翻旗提示音优先级高于背景泛音织体
 * - R2-SFX-01：统一低通截止（<=3200Hz）与单通道增益上限（<=0.28）保护，
 *   修复 gainNode.gain.value 直写与调度曲线冲突；以 Web Audio stop(stopAt) 为主时钟，
 *   setTimeout 仅作 disconnect()/清理兜底。
 */

export const MAX_ACTIVE_VOICES = 18;
export const MIN_FADE_OUT_SEC = 0.015;
export const DEFAULT_CHANNEL_VOLUME_CAP = 0.85;
export const DEFAULT_OVERTONE_VOLUME_CAP = 0.28;
export const DEFAULT_OVERTONE_COOLDOWN_MS = 180;

// R2-SFX-01 统一高频柔化与限幅硬红线（彻底压住 4180Hz / 4435Hz / 7048Hz 刺耳峰）
export const MAX_FUNDAMENTAL_HZ = 1760;
export const SAFE_LOWPASS_CUTOFF_HZ = 3200;
export const MIN_LOWPASS_CUTOFF_HZ = 20;
export const SAFE_GAIN_PEAK_CAP = 0.28;

export const VOICE_PRIORITY = Object.freeze({
  OVERTONE_BED: 1,
  AMBIENT_BELL: 2,
  CLAIM_CUE: 8,
  FLIP_CUE: 10,
});

function toFiniteNumber(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp01(value, fallback) {
  const num = toFiniteNumber(value, fallback);
  return Math.max(0, Math.min(1, num));
}

function resolveNowSec(nowSec, gainNode) {
  if (typeof nowSec === 'number' && Number.isFinite(nowSec)) return nowSec;
  const ctxTime = gainNode?.context?.currentTime;
  if (typeof ctxTime === 'number' && Number.isFinite(ctxTime)) return ctxTime;
  return 0;
}

export function clampChannelGain(gain, cap = DEFAULT_CHANNEL_VOLUME_CAP) {
  const safeCap = clamp01(cap, DEFAULT_CHANNEL_VOLUME_CAP);
  return Math.min(clamp01(gain, 0), safeCap);
}

/**
 * 限制单声部峰值增益不超过安全上限（默认 0.28）。
 */
export function clampSafeGainPeak(gain, cap = SAFE_GAIN_PEAK_CAP) {
  const safeCap = clamp01(cap, SAFE_GAIN_PEAK_CAP);
  return Math.min(clamp01(gain, 0), safeCap);
}

/**
 * 限制基频不超过安全上限（默认 1760Hz）。
 */
export function clampFundamentalHz(freqHz, maxHz = MAX_FUNDAMENTAL_HZ) {
  const safeMax = Math.max(MIN_LOWPASS_CUTOFF_HZ, toFiniteNumber(maxHz, MAX_FUNDAMENTAL_HZ));
  const freq = toFiniteNumber(freqHz, 0);
  return Math.max(0, Math.min(freq, safeMax));
}

/**
 * 限制低通滤波器截止频率不超过安全上限（默认 3200Hz），压住 4180Hz/4435Hz/7048Hz 刺耳峰。
 */
export function clampLowpassCutoffHz(cutoffHz, maxHz = SAFE_LOWPASS_CUTOFF_HZ) {
  const safeMax = Math.max(MIN_LOWPASS_CUTOFF_HZ, Math.min(SAFE_LOWPASS_CUTOFF_HZ, toFiniteNumber(maxHz, SAFE_LOWPASS_CUTOFF_HZ)));
  const raw = toFiniteNumber(cutoffHz, safeMax);
  return Math.max(MIN_LOWPASS_CUTOFF_HZ, Math.min(raw, safeMax));
}

/**
 * 判断泛音/高频振荡器是否超过安全截止上限（超过时应丢弃或经低通衰减）。
 */
export function shouldDropOvertone(freqHz, maxHz = SAFE_LOWPASS_CUTOFF_HZ) {
  const freq = toFiniteNumber(freqHz, Infinity);
  const safeMax = clampLowpassCutoffHz(maxHz, SAFE_LOWPASS_CUTOFF_HZ);
  return !Number.isFinite(freq) || freq > safeMax;
}

/**
 * 安全设置 GainParam 上限：优先使用 setValueAtTime 避免直接写 .value 与调度曲线冲突。
 * 仅在当前值大于上限时触发，避免污染无须限幅的调度事件。
 */
function applyGainCapSafely(gainNode, cap, nowSec) {
  const gainParam = gainNode?.gain;
  if (!gainParam || typeof gainParam.value !== 'number' || !Number.isFinite(gainParam.value)) {
    return null;
  }
  const clamped = clampChannelGain(gainParam.value, cap);
  if (gainParam.value > clamped) {
    if (typeof gainParam.setValueAtTime === 'function') {
      gainParam.setValueAtTime(clamped, nowSec);
    } else {
      gainParam.value = clamped;
    }
  }
  return clamped;
}

/**
 * 为 BiquadFilterNode（或兼容 stub）应用统一低通保护。
 */
export function applyLowpassGuard(
  filterNode,
  requestedCutoffHz = SAFE_LOWPASS_CUTOFF_HZ,
  { maxCutoffHz = SAFE_LOWPASS_CUTOFF_HZ, atTimeSec } = {}
) {
  const clampedHz = clampLowpassCutoffHz(requestedCutoffHz, maxCutoffHz);
  if (!filterNode) return clampedHz;

  if ('type' in filterNode) {
    filterNode.type = 'lowpass';
  }
  const freqParam = filterNode.frequency;
  if (freqParam) {
    const now = resolveNowSec(atTimeSec, filterNode);
    if (typeof freqParam.setValueAtTime === 'function') {
      freqParam.setValueAtTime(clampedHz, now);
    } else if (typeof freqParam.value === 'number') {
      freqParam.value = clampedHz;
    }
  }
  return clampedHz;
}

/**
 * 泛音冷却节流器：高频连续触发时抑制冗余泛音，防止移动端小喇叭叠音爆音。
 */
export function createOvertoneThrottle({
  cooldownMs = DEFAULT_OVERTONE_COOLDOWN_MS,
  volumeCap = DEFAULT_OVERTONE_VOLUME_CAP,
} = {}) {
  const safeCooldownMs = Math.max(0, toFiniteNumber(cooldownMs, DEFAULT_OVERTONE_COOLDOWN_MS));
  const safeVolumeCap = clamp01(volumeCap, DEFAULT_OVERTONE_VOLUME_CAP);
  let lastTriggerAtMs = -Infinity;
  let suppressedCount = 0;
  let allowedCount = 0;

  return {
    tryTrigger(nowMs, requestedGain = safeVolumeCap) {
      if (!Number.isFinite(nowMs)) {
        suppressedCount += 1;
        return { allowed: false, gain: 0, reason: 'invalid_time' };
      }
      if (nowMs - lastTriggerAtMs < safeCooldownMs) {
        suppressedCount += 1;
        return { allowed: false, gain: 0, reason: 'cooldown' };
      }
      lastTriggerAtMs = nowMs;
      allowedCount += 1;
      return {
        allowed: true,
        gain: clampChannelGain(requestedGain, safeVolumeCap),
        reason: 'ok',
      };
    },
    reset() {
      lastTriggerAtMs = -Infinity;
    },
    getStats() {
      return {
        cooldownMs: safeCooldownMs,
        volumeCap: safeVolumeCap,
        allowedCount,
        suppressedCount,
      };
    },
  };
}

export function createVoiceGuard({
  maxVoices = MAX_ACTIVE_VOICES,
  fadeOutSec = MIN_FADE_OUT_SEC,
  channelVolumeCap = DEFAULT_CHANNEL_VOLUME_CAP,
  overtoneCooldownMs = DEFAULT_OVERTONE_COOLDOWN_MS,
  overtoneVolumeCap = DEFAULT_OVERTONE_VOLUME_CAP,
  lowpassCutoffHz = SAFE_LOWPASS_CUTOFF_HZ,
  maxFundamentalHz = MAX_FUNDAMENTAL_HZ,
  safeGainPeakCap = SAFE_GAIN_PEAK_CAP,
} = {}) {
  const safeMaxVoices = Math.max(1, Math.floor(toFiniteNumber(maxVoices, MAX_ACTIVE_VOICES)));
  const safeFadeOutSec = Math.max(MIN_FADE_OUT_SEC, toFiniteNumber(fadeOutSec, MIN_FADE_OUT_SEC));
  const safeChannelVolumeCap = clamp01(channelVolumeCap, DEFAULT_CHANNEL_VOLUME_CAP);
  const safeOvertoneCooldownMs = Math.max(0, toFiniteNumber(overtoneCooldownMs, DEFAULT_OVERTONE_COOLDOWN_MS));
  const safeOvertoneVolumeCap = clamp01(overtoneVolumeCap, DEFAULT_OVERTONE_VOLUME_CAP);
  const safeLowpassCutoffHz = clampLowpassCutoffHz(lowpassCutoffHz, SAFE_LOWPASS_CUTOFF_HZ);
  const safeMaxFundamentalHz = clampFundamentalHz(maxFundamentalHz, MAX_FUNDAMENTAL_HZ);
  const safeGainPeakLimit = clamp01(safeGainPeakCap, SAFE_GAIN_PEAK_CAP);
  const fadeOutDelayMs = Math.ceil(safeFadeOutSec * 1000);

  /**
   * @type {Map<string, {
   *   id: string,
   *   priority: number,
   *   startedAt: number,
   *   gainNode: any,
   *   gainCap: number,
   *   filterNode: any,
   *   sourceNode: any,
   *   audioStopFn: Function | null,
   *   stopFn: Function | null,
   *   released: boolean
   * }>}
   */
  const activePool = new Map();
  let seq = 0;

  let peakActive = 0;
  let totalAcquired = 0;
  let totalEvicted = 0;
  let totalReleased = 0;
  let totalRejected = 0;
  let totalThrottled = 0;
  let fadeOutCount = 0;
  let delayedStopCount = 0;
  let audioClockStopCount = 0;
  let lowpassGuardCount = 0;
  const hardStopCount = 0;
  let lastOvertoneAtMs = -Infinity;

  function scheduleCleanupStop(entry, stopAt) {
    const hasStopFn = typeof entry.stopFn === 'function';
    const hasDisconnect = typeof entry.sourceNode?.disconnect === 'function';
    if (!hasStopFn && !hasDisconnect) return;

    const timer = setTimeout(() => {
      try {
        if (hasStopFn) {
          entry.stopFn(stopAt);
        }
        if (hasDisconnect) {
          entry.sourceNode.disconnect();
        }
        delayedStopCount += 1;
      } catch {
        // 忽略重复停止或已释放节点的异常
      }
    }, fadeOutDelayMs);
    if (timer && typeof timer.unref === 'function') {
      timer.unref();
    }
  }

  function applyFadeOutAndStop(entry, nowSec) {
    if (!entry || entry.released) return false;
    entry.released = true;
    activePool.delete(entry.id);

    const now = resolveNowSec(nowSec, entry.gainNode);
    const stopAt = now + safeFadeOutSec;
    const gainParam = entry.gainNode?.gain;

    if (
      gainParam &&
      typeof gainParam.cancelScheduledValues === 'function' &&
      typeof gainParam.setValueAtTime === 'function' &&
      typeof gainParam.linearRampToValueAtTime === 'function'
    ) {
      const rawValue = toFiniteNumber(gainParam.value, 1);
      const currentValue = Math.min(rawValue, entry.gainCap ?? safeChannelVolumeCap);
      gainParam.cancelScheduledValues(now);
      gainParam.setValueAtTime(currentValue, now);
      gainParam.linearRampToValueAtTime(0, stopAt);
      fadeOutCount += 1;
    }

    // 优先使用 Web Audio 主时钟安排精确停音（osc.stop(stopAt)），setTimeout 仅作 disconnect()/清理兜底
    if (typeof entry.audioStopFn === 'function') {
      try {
        entry.audioStopFn(stopAt);
        audioClockStopCount += 1;
      } catch {
        // 忽略已停止节点
      }
    } else if (typeof entry.sourceNode?.stop === 'function') {
      try {
        entry.sourceNode.stop(stopAt);
        audioClockStopCount += 1;
      } catch {
        // 忽略已停止节点
      }
    }

    scheduleCleanupStop(entry, stopAt);
    return true;
  }

  function pickVictim() {
    let victim = null;
    for (const entry of activePool.values()) {
      if (entry.released) continue;
      if (
        !victim ||
        entry.priority < victim.priority ||
        (entry.priority === victim.priority && entry.startedAt < victim.startedAt)
      ) {
        victim = entry;
      }
    }
    return victim;
  }

  function resolveChannelCap(channel) {
    if (channel === 'overtone') return safeOvertoneVolumeCap;
    if (channel === 'sfx') return safeGainPeakLimit;
    return safeChannelVolumeCap;
  }

  function acquire(voice = {}) {
    const id = voice.id != null ? String(voice.id) : `voice_${++seq}`;
    const channel = voice.channel ?? null;
    const isOvertone = channel === 'overtone';
    const defaultPriority = isOvertone ? VOICE_PRIORITY.OVERTONE_BED : 0;
    const priority = toFiniteNumber(voice.priority, defaultPriority);
    const now = resolveNowSec(voice.nowSec ?? voice.startedAt, voice.gainNode);
    const startedAt = toFiniteNumber(voice.startedAt, now);
    const gainNode = voice.gainNode ?? null;
    const filterNode = voice.filterNode ?? null;
    const sourceNode = voice.sourceNode ?? null;
    const audioStopFn = typeof voice.audioStopFn === 'function' ? voice.audioStopFn : null;
    const stopFn = typeof voice.stopFn === 'function' ? voice.stopFn : null;
    const gainCap = resolveChannelCap(channel);

    // 泛音冷却节流与单通道音量上限保护（不干扰高优先级抢旗/翻旗提示音）
    if (isOvertone) {
      const nowMs = toFiniteNumber(voice.nowMs, now * 1000);
      if (nowMs - lastOvertoneAtMs < safeOvertoneCooldownMs) {
        totalThrottled += 1;
        return {
          accepted: false,
          reason: 'overtone_cooldown',
          evictedId: null,
          voice: null,
        };
      }
      lastOvertoneAtMs = nowMs;
    }

    // 使用调度安全的方式钳制增益上限，避免直接改写 gainNode.gain.value 冲突线性淡出
    applyGainCapSafely(gainNode, gainCap, now);

    // 统一低通保护（如传入 filterNode）
    if (filterNode) {
      applyLowpassGuard(filterNode, voice.filterCutoffHz ?? safeLowpassCutoffHz, {
        maxCutoffHz: safeLowpassCutoffHz,
        atTimeSec: now,
      });
      lowpassGuardCount += 1;
    }

    if (activePool.has(id)) {
      const existing = activePool.get(id);
      if (applyFadeOutAndStop(existing, now)) {
        totalReleased += 1;
      }
    }

    let evictedId = null;
    if (activePool.size >= safeMaxVoices) {
      const victim = pickVictim();
      if (victim && victim.priority > priority) {
        // 严禁低优先级新声部挤掉高优先级活跃声部
        const rejectedEntry = {
          id,
          priority,
          startedAt,
          gainNode,
          gainCap,
          filterNode,
          sourceNode,
          audioStopFn,
          stopFn,
          released: false,
        };
        applyFadeOutAndStop(rejectedEntry, now);
        totalRejected += 1;
        return {
          accepted: false,
          reason: 'lower_priority',
          evictedId: null,
          voice: null,
        };
      }

      if (victim) {
        evictedId = victim.id;
        if (applyFadeOutAndStop(victim, now)) {
          totalEvicted += 1;
        }
      }
    }

    const record = {
      id,
      priority,
      startedAt,
      gainNode,
      gainCap,
      filterNode,
      sourceNode,
      audioStopFn,
      stopFn,
      released: false,
    };

    activePool.set(id, record);
    totalAcquired += 1;
    if (activePool.size > peakActive) {
      peakActive = activePool.size;
    }

    return {
      accepted: true,
      evictedId,
      voice: record,
    };
  }

  function release(id, nowSec) {
    const key = String(id);
    const entry = activePool.get(key);
    if (!entry) return false;
    const didRelease = applyFadeOutAndStop(entry, nowSec);
    if (didRelease) {
      totalReleased += 1;
    }
    return didRelease;
  }

  function releaseAll(nowSec) {
    const entries = Array.from(activePool.values());
    let count = 0;
    for (const entry of entries) {
      if (applyFadeOutAndStop(entry, nowSec)) {
        count += 1;
        totalReleased += 1;
      }
    }
    return count;
  }

  function getStats() {
    return {
      active: activePool.size,
      peakActive,
      maxVoices: safeMaxVoices,
      fadeOutSec: safeFadeOutSec,
      channelVolumeCap: safeChannelVolumeCap,
      overtoneCooldownMs: safeOvertoneCooldownMs,
      overtoneVolumeCap: safeOvertoneVolumeCap,
      lowpassCutoffHz: safeLowpassCutoffHz,
      maxFundamentalHz: safeMaxFundamentalHz,
      safeGainPeakCap: safeGainPeakLimit,
      totalAcquired,
      totalEvicted,
      totalReleased,
      totalRejected,
      totalThrottled,
      fadeOutCount,
      delayedStopCount,
      audioClockStopCount,
      lowpassGuardCount,
      hardStopCount,
    };
  }

  return {
    acquire,
    release,
    releaseAll,
    getStats,
  };
}
