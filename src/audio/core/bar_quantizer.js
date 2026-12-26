/**
 * Bar/Beat Quantizer — zero-build pure ES module.
 *
 * Maintains a continuous, monotonically non-decreasing musical beat timeline
 * mapped onto `AudioContext.currentTime` (seconds), supporting dynamic BPM
 * transitions via phase-anchor recalculation with zero division-by-zero risk.
 *
 * R2-BGM-01: Enforces a hard upper bound on the `segments` history array
 * (`maxSegments`, default 64) to prevent unbounded memory growth in endless play.
 */

const DEFAULT_BPM = 120;
const DEFAULT_BEATS_PER_BAR = 4;
export const DEFAULT_MAX_SEGMENTS = 64;
export const MIN_MAX_SEGMENTS = 2;
const EPS = 1e-9;

function sanitizePositiveFinite(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

function sanitizeFinite(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : fallback;
}

function sanitizeMaxSegments(value) {
  const num = typeof value === 'number' && Number.isFinite(value)
    ? Math.floor(value)
    : DEFAULT_MAX_SEGMENTS;
  return Math.max(MIN_MAX_SEGMENTS, num);
}

/**
 * Create a bar/beat quantizer instance.
 *
 * @param {object} [options]
 * @param {number} [options.bpm=120] Initial tempo in beats per minute (> 0).
 * @param {number} [options.beatsPerBar=4] Beats per musical bar (> 0).
 * @param {number} [options.startTime=0] Reference `AudioContext.currentTime` at beat 0.
 * @param {number} [options.maxSegments=64] Maximum retained tempo history segments (>= 2).
 */
export function createBarQuantizer({
  bpm = DEFAULT_BPM,
  beatsPerBar = DEFAULT_BEATS_PER_BAR,
  startTime = 0,
  maxSegments = DEFAULT_MAX_SEGMENTS,
} = {}) {
  const safeBeatsPerBar = sanitizePositiveFinite(beatsPerBar, DEFAULT_BEATS_PER_BAR);
  const safeMaxSegments = sanitizeMaxSegments(maxSegments);

  let safeStartTime = sanitizeFinite(startTime, 0);
  let currentBpm = sanitizePositiveFinite(bpm, DEFAULT_BPM);
  let anchorTime = safeStartTime;
  let anchorBeat = 0;
  let trimmedSegmentCount = 0;

  // Ordered, non-overlapping tempo segments capped at `safeMaxSegments`.
  const segments = [
    { startTime: safeStartTime, startBeat: 0, bpm: currentBpm },
  ];

  function trimSegmentsIfNeeded() {
    if (segments.length <= safeMaxSegments) return;
    const overflow = segments.length - safeMaxSegments;
    segments.splice(0, overflow);
    trimmedSegmentCount += overflow;
  }

  function findSegmentByTime(timeSec) {
    if (timeSec >= anchorTime) {
      return segments[segments.length - 1];
    }
    let lo = 0;
    let hi = segments.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (segments[mid].startTime <= timeSec) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return segments[lo];
  }

  function findSegmentByBeat(beat) {
    if (beat >= anchorBeat) {
      return segments[segments.length - 1];
    }
    let lo = 0;
    let hi = segments.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (segments[mid].startBeat <= beat) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return segments[lo];
  }

  function timeToBeat(timeSec) {
    const seg = findSegmentByTime(timeSec);
    return seg.startBeat + ((timeSec - seg.startTime) * seg.bpm) / 60;
  }

  function beatToTime(beat) {
    const seg = findSegmentByBeat(beat);
    return seg.startTime + ((beat - seg.startBeat) * 60) / seg.bpm;
  }

  function getNextBeatTime(nowSec) {
    const t = sanitizeFinite(nowSec, anchorTime);
    if (t <= safeStartTime + EPS) {
      return safeStartTime;
    }
    const beat = timeToBeat(t);
    const nextBeat = Math.ceil(beat - EPS);
    const nextTime = beatToTime(nextBeat);
    return Math.max(t, nextTime);
  }

  function getNextBarTime(nowSec) {
    const t = sanitizeFinite(nowSec, anchorTime);
    if (t <= safeStartTime + EPS) {
      return safeStartTime;
    }
    const beat = timeToBeat(t);
    const nextBarIndex = Math.ceil(beat / safeBeatsPerBar - EPS);
    const nextBarBeat = nextBarIndex * safeBeatsPerBar;
    const nextTime = beatToTime(nextBarBeat);
    return Math.max(t, nextTime);
  }

  function getBarIndex(nowSec) {
    const t = sanitizeFinite(nowSec, anchorTime);
    if (t < safeStartTime) {
      return 0;
    }
    const beat = timeToBeat(t);
    return Math.max(0, Math.floor((beat + EPS) / safeBeatsPerBar));
  }

  function setBpm(newBpm, atTimeSec = anchorTime) {
    if (typeof newBpm !== 'number' || !Number.isFinite(newBpm) || newBpm <= 0) {
      return getState();
    }

    const requestedTime = sanitizeFinite(atTimeSec, anchorTime);
    const effectiveTime = Math.max(anchorTime, requestedTime);
    const beatAtSwitch = anchorBeat + ((effectiveTime - anchorTime) * currentBpm) / 60;

    anchorTime = effectiveTime;
    anchorBeat = beatAtSwitch;
    currentBpm = newBpm;

    const last = segments[segments.length - 1];
    if (Math.abs(last.startTime - effectiveTime) <= EPS) {
      last.bpm = newBpm;
    } else {
      segments.push({
        startTime: effectiveTime,
        startBeat: beatAtSwitch,
        bpm: newBpm,
      });
      trimSegmentsIfNeeded();
    }

    return getState();
  }

  function reset({ bpm: nextBpm = currentBpm, startTime: nextStartTime = safeStartTime } = {}) {
    safeStartTime = sanitizeFinite(nextStartTime, safeStartTime);
    currentBpm = sanitizePositiveFinite(nextBpm, currentBpm);
    anchorTime = safeStartTime;
    anchorBeat = 0;
    segments.length = 0;
    segments.push({
      startTime: safeStartTime,
      startBeat: 0,
      bpm: currentBpm,
    });
    return getState();
  }

  function getState() {
    const secondsPerBeat = 60 / currentBpm;
    return {
      bpm: currentBpm,
      beatsPerBar: safeBeatsPerBar,
      startTime: safeStartTime,
      anchorTime,
      anchorBeat,
      secondsPerBeat,
      secondsPerBar: secondsPerBeat * safeBeatsPerBar,
      segmentCount: segments.length,
      maxSegments: safeMaxSegments,
      trimmedSegmentCount,
    };
  }

  return {
    getNextBarTime,
    getNextBeatTime,
    setBpm,
    getBarIndex,
    reset,
    getState,
  };
}
