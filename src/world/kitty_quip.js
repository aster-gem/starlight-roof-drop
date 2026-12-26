/**
 * src/world/kitty_quip.js — R14-T07 「老猫短句小情绪」主角辨识度台词包纯模块
 *
 * Pure headless module:
 *   - Zero DOM, Canvas, Audio, localStorage, or Math.random coupling.
 *   - Hard caps: max 2 quips/run, <= 6 chars/line, display <= 1.5s, cooldown >= 12s.
 *   - Silent yield: if weatherBadgeActive || versusActive || puzzleHudActive is true,
 *     drop immediately and return null (never queue or replay later).
 *   - Multiplayer runs only allow belltower capture/lead-flip highlight nodes.
 */

export const KITTY_QUIP_MAX_PER_RUN = 2;
export const KITTY_QUIP_MAX_CHARS = 6;
export const KITTY_QUIP_DISPLAY_MS = 1500;
export const KITTY_QUIP_DISPLAY_SEC = 1.5;
export const KITTY_QUIP_COOLDOWN_MS = 12000;
export const KITTY_QUIP_COOLDOWN_SEC = 12;

export const MULTIPLAYER_ALLOWED_EVENTS = Object.freeze(new Set([
  'BELL_FIRST_CAPTURE',
  'FINAL_LEAD_FLIP',
]));

export const KITTY_QUIP_LINES = Object.freeze({
  BELL_FIRST_CAPTURE: Object.freeze(['首夺钟楼！', '先占钟声！']),
  FINAL_LEAD_FLIP: Object.freeze(['压哨反超！', '终局翻盘！']),
  PERFECT_STREAK: Object.freeze(['手感正暖喵', '稳稳落烟囱']),
  CLOSE_CALL: Object.freeze(['险些歪掉！', '胡须吓一跳']),
  DAWN_CLEAR: Object.freeze(['天亮收工喵', '这局真漂亮']),
});

/**
 * Create a fresh per-run quip tracker (ephemeral, zero persistence).
 */
export function createKittyQuipTracker() {
  return {
    usedCount: 0,
    lastTriggeredAtMs: -Infinity,
    active: null,
  };
}

/**
 * Reset an existing tracker in place for a new run.
 */
export function resetKittyQuipTracker(tracker) {
  if (!tracker) return createKittyQuipTracker();
  tracker.usedCount = 0;
  tracker.lastTriggeredAtMs = -Infinity;
  tracker.active = null;
  return tracker;
}

/**
 * Check whether existing HUD badges/modes own priority and force silent yield.
 */
export function shouldYieldKittyQuip(flags) {
  if (!flags) return false;
  return Boolean(flags.weatherBadgeActive || flags.versusActive || flags.puzzleHudActive);
}

/**
 * Attempt to trigger a short kitty quip for the given event.
 * Returns a descriptor object when displayed, or null when dropped/capped/cooling down.
 */
export function tryTriggerKittyQuip(tracker, eventType, nowMs, opts = null) {
  if (!tracker || typeof eventType !== 'string') return null;
  if (!Number.isFinite(nowMs)) return null;

  // Priority yield: drop silently, do not queue or consume quota/cooldown.
  if (shouldYieldKittyQuip(opts)) return null;

  // Multiplayer keeps only belltower first capture / final lead flip highlights.
  if (opts && opts.isMultiplayer && !MULTIPLAYER_ALLOWED_EVENTS.has(eventType)) {
    return null;
  }

  // Hard cap: max 2 triggers per run.
  if (tracker.usedCount >= KITTY_QUIP_MAX_PER_RUN) return null;

  // Hard cooldown: at least 12s between consecutive triggers.
  if (tracker.lastTriggeredAtMs !== -Infinity && (nowMs - tracker.lastTriggeredAtMs) < KITTY_QUIP_COOLDOWN_MS) {
    return null;
  }

  const lines = Object.prototype.hasOwnProperty.call(KITTY_QUIP_LINES, eventType)
    ? KITTY_QUIP_LINES[eventType]
    : null;
  if (!lines || lines.length === 0) return null;

  const rawIdx = opts && Number.isInteger(opts.lineIndex) ? opts.lineIndex : tracker.usedCount;
  const idx = ((rawIdx % lines.length) + lines.length) % lines.length;
  const text = lines[idx];
  if (typeof text !== 'string' || text.length === 0 || text.length > KITTY_QUIP_MAX_CHARS) {
    return null;
  }

  const entry = {
    eventType,
    text,
    startedAtMs: nowMs,
    expiresAtMs: nowMs + KITTY_QUIP_DISPLAY_MS,
    durationMs: KITTY_QUIP_DISPLAY_MS,
  };
  tracker.usedCount += 1;
  tracker.lastTriggeredAtMs = nowMs;
  tracker.active = entry;
  return { ...entry };
}

/**
 * Advance/clear the currently visible quip once its <= 1.5s display window elapses.
 */
export function stepKittyQuip(tracker, nowMs) {
  if (!tracker || !tracker.active) return null;
  if (!Number.isFinite(nowMs) || nowMs >= tracker.active.expiresAtMs) {
    tracker.active = null;
    return null;
  }
  return { ...tracker.active };
}
