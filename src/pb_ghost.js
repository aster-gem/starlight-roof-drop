/**
 * src/pb_ghost.js — Lightweight quantized Personal Best local ghost recorder & player.
 * Pure ES module with safe localStorage fallback (zero coupling to src/world/ or live room net).
 */

export const PB_GHOST_STORAGE_KEY = 'starlight_roof_drop_pb_ghost_v1';
export const PB_SAMPLE_INTERVAL_SEC = 1 / 6; // 6 Hz
export const PB_MAX_SAMPLES = 1200; // ~200 s capped

function safeStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function quantizeSample(tSec, screenX, y, score) {
  return [
    Math.max(0, Math.round(tSec * 1000)),
    Math.round(screenX),
    Math.round(y),
    Math.max(0, Math.round(score)),
  ];
}

export function sanitizePbGhostData(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const score = Number.isFinite(raw.score) ? Math.max(0, Math.floor(raw.score)) : 0;
  const livery = typeof raw.livery === 'string' ? raw.livery : 'CLASSIC';
  const samples = [];
  if (Array.isArray(raw.samples)) {
    const cap = Math.min(raw.samples.length, PB_MAX_SAMPLES);
    for (let i = 0; i < cap; i++) {
      const s = raw.samples[i];
      if (!Array.isArray(s) || s.length < 4) continue;
      const tMs = s[0];
      const sx = s[1];
      const y = s[2];
      const sc = s[3];
      if (!Number.isFinite(tMs) || !Number.isFinite(sx) || !Number.isFinite(y) || !Number.isFinite(sc)) continue;
      samples.push([Math.max(0, Math.round(tMs)), Math.round(sx), Math.round(y), Math.max(0, Math.round(sc))]);
    }
  }
  if (samples.length < 2) return null;
  return { score, livery, samples };
}

export function loadPbGhost(storageKey = PB_GHOST_STORAGE_KEY, store = safeStorage()) {
  if (!store) return null;
  try {
    const text = store.getItem(storageKey);
    if (!text) return null;
    return sanitizePbGhostData(JSON.parse(text));
  } catch {
    return null;
  }
}

export function savePbGhost(data, storageKey = PB_GHOST_STORAGE_KEY, store = safeStorage()) {
  const clean = sanitizePbGhostData(data);
  if (!clean || !store) return false;
  try {
    store.setItem(storageKey, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export function createPbGhostRecorder() {
  let samples = [];
  let accumSec = 0;

  return {
    reset() {
      samples = [];
      accumSec = 0;
    },
    record(tSec, screenX, y, score, dt, force = false) {
      if (!Number.isFinite(tSec) || !Number.isFinite(screenX) || !Number.isFinite(y) || !Number.isFinite(score)) return false;
      if (samples.length >= PB_MAX_SAMPLES) return false;
      accumSec += Number.isFinite(dt) ? Math.max(0, dt) : 0;
      if (!force && samples.length > 0 && accumSec < PB_SAMPLE_INTERVAL_SEC) return false;
      accumSec = 0;
      samples.push(quantizeSample(tSec, screenX, y, score));
      return true;
    },
    finalize(finalScore, livery = 'CLASSIC') {
      const score = Number.isFinite(finalScore) ? Math.max(0, Math.floor(finalScore)) : 0;
      return sanitizePbGhostData({ score, livery, samples });
    },
    getSampleCount() {
      return samples.length;
    },
  };
}

/**
 * Sample a saved PB ghost at elapsedSec with linear interpolation.
 * Returns null if no data or past the end of the recording.
 */
export function samplePbGhost(pbData, elapsedSec) {
  if (!pbData || !Array.isArray(pbData.samples) || pbData.samples.length < 2) return null;
  const tMs = elapsedSec * 1000;
  const arr = pbData.samples;
  const first = arr[0];
  const last = arr[arr.length - 1];
  if (tMs < first[0] || tMs > last[0] + 600) return null;

  const clampedT = Math.min(tMs, last[0]);
  let lo = 0;
  let hi = arr.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid][0] <= clampedT) lo = mid;
    else hi = mid;
  }
  const a = arr[lo];
  const b = arr[hi];
  const span = Math.max(1, b[0] - a[0]);
  const f = Math.max(0, Math.min(1, (clampedT - a[0]) / span));
  const sx = a[1] + (b[1] - a[1]) * f;
  const y = a[2] + (b[2] - a[2]) * f;
  const sc = Math.round(a[3] + (b[3] - a[3]) * f);
  const vx = (b[1] - a[1]) / (span / 1000);
  const fadeOut = tMs > last[0] ? Math.max(0, 1 - (tMs - last[0]) / 600) : 1;

  return {
    id: '__pb_ghost__',
    name: 'PB',
    color: '#B8E4FF',
    livery: pbData.livery || 'CLASSIC',
    screenX: sx,
    y,
    vx,
    vy: 0,
    scarfAngle: 0,
    score: sc,
    combo: 0,
    fever: false,
    alpha: 0.72 * fadeOut,
    isPB: true,
  };
}
