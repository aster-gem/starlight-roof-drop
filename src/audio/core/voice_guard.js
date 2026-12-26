/**
 * 音频声部守卫（纯 ES 模块，零构建依赖）
 * - 硬上限默认 MAX_ACTIVE_VOICES = 18
 * - 淘汰策略：最低 priority 优先；同优先级取最早 startedAt
 * - 回收策略：严禁直接硬 stop()，强制 >= 15ms 淡出后延时 stop
 * - R13-T05：单通道音量上限 + 泛音冷却节流，确保抢旗/翻旗提示音优先级高于背景泛音织体
 */

export const MAX_ACTIVE_VOICES = 18;
export const MIN_FADE_OUT_SEC = 0.015;
export const DEFAULT_CHANNEL_VOLUME_CAP = 0.85;
export const DEFAULT_OVERTONE_VOLUME_CAP = 0.28;
export const DEFAULT_OVERTONE_COOLDOWN_MS = 180;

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
} = {}) {
  const safeMaxVoices = Math.max(1, Math.floor(toFiniteNumber(maxVoices, MAX_ACTIVE_VOICES)));
  const safeFadeOutSec = Math.max(MIN_FADE_OUT_SEC, toFiniteNumber(fadeOutSec, MIN_FADE_OUT_SEC));
  const safeChannelVolumeCap = clamp01(channelVolumeCap, DEFAULT_CHANNEL_VOLUME_CAP);
  const safeOvertoneCooldownMs = Math.max(0, toFiniteNumber(overtoneCooldownMs, DEFAULT_OVERTONE_COOLDOWN_MS));
  const safeOvertoneVolumeCap = clamp01(overtoneVolumeCap, DEFAULT_OVERTONE_VOLUME_CAP);
  const fadeOutDelayMs = Math.ceil(safeFadeOutSec * 1000);

  /** @type {Map<string, { id: string, priority: number, startedAt: number, gainNode: any, stopFn: Function | null, released: boolean }>} */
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
  const hardStopCount = 0;
  let lastOvertoneAtMs = -Infinity;

  function scheduleDelayedStop(stopFn, stopAt) {
    if (typeof stopFn !== 'function') return;
    const timer = setTimeout(() => {
      try {
        stopFn(stopAt);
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
      const currentValue = toFiniteNumber(gainParam.value, 1);
      gainParam.cancelScheduledValues(now);
      gainParam.setValueAtTime(currentValue, now);
      gainParam.linearRampToValueAtTime(0, stopAt);
      fadeOutCount += 1;
    }

    scheduleDelayedStop(entry.stopFn, stopAt);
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

  function acquire(voice = {}) {
    const id = voice.id != null ? String(voice.id) : `voice_${++seq}`;
    const isOvertone = voice.channel === 'overtone';
    const defaultPriority = isOvertone ? VOICE_PRIORITY.OVERTONE_BED : 0;
    const priority = toFiniteNumber(voice.priority, defaultPriority);
    const now = resolveNowSec(voice.nowSec ?? voice.startedAt, voice.gainNode);
    const startedAt = toFiniteNumber(voice.startedAt, now);
    const gainNode = voice.gainNode ?? null;
    const stopFn = typeof voice.stopFn === 'function' ? voice.stopFn : null;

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
      if (gainNode?.gain && typeof gainNode.gain.value === 'number') {
        gainNode.gain.value = clampChannelGain(gainNode.gain.value, safeOvertoneVolumeCap);
      }
    } else if (gainNode?.gain && typeof gainNode.gain.value === 'number') {
      gainNode.gain.value = clampChannelGain(gainNode.gain.value, safeChannelVolumeCap);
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
      totalAcquired,
      totalEvicted,
      totalReleased,
      totalRejected,
      totalThrottled,
      fadeOutCount,
      delayedStopCount,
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
