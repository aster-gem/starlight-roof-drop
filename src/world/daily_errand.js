/**
 * src/world/daily_errand.js — R14-T08 「今晚一局小差事」单人经典三图纯逻辑模块
 *
 * Pure headless module:
 *   - Strictly limited to single-player classic mode on the 3 classic maps:
 *     CEDAR_TOWN (雪杉古镇), LIGHTHOUSE_BAY (极地灯塔湾), ALPINE_VALLEY (阿尔卑斯云谷).
 *   - Express, Puzzle, and any Multiplayer (co-op / versus) mode return null.
 *   - Optional 1-line intro prompt (<= 10 chars), fades out after <= 2000ms.
 *   - On completion, settlement receives 1-line plain-text remark (<= 8 chars).
 *   - Zero persistence, zero streaks, zero score bonuses, burn-after-reading.
 */

export const CLASSIC_ERRAND_MAP_IDS = Object.freeze([
  'CEDAR_TOWN',
  'LIGHTHOUSE_BAY',
  'ALPINE_VALLEY',
]);

export const DAILY_ERRAND_MAX_GOAL_CHARS = 10;
export const DAILY_ERRAND_MAX_REMARK_CHARS = 8;
export const DAILY_ERRAND_DISPLAY_MS = 2000;
export const DAILY_ERRAND_DISPLAY_SEC = 2.0;

export const DAILY_ERRAND_DEFS = Object.freeze({
  CEDAR_TOWN: Object.freeze([
    Object.freeze({
      id: 'CEDAR_BOUNCE',
      mapId: 'CEDAR_TOWN',
      goal: '试试尖顶连弹一次',
      remark: '屋顶借力挺利落',
      metric: 'bankShots',
      target: 1,
    }),
    Object.freeze({
      id: 'CEDAR_COMBO',
      mapId: 'CEDAR_TOWN',
      goal: '连稳三座烟囱',
      remark: '雪杉镇送得稳',
      metric: 'maxCombo',
      target: 3,
    }),
  ]),
  LIGHTHOUSE_BAY: Object.freeze([
    Object.freeze({
      id: 'BAY_SKIP',
      mapId: 'LIGHTHOUSE_BAY',
      goal: '冰面打水漂一次',
      remark: '迎风滑得真漂亮',
      metric: 'pondSkips',
      target: 1,
    }),
    Object.freeze({
      id: 'BAY_PERFECT',
      mapId: 'LIGHTHOUSE_BAY',
      goal: '迎风稳落两座屋',
      remark: '灯塔下没吹偏',
      metric: 'perfectDrops',
      target: 2,
    }),
  ]),
  ALPINE_VALLEY: Object.freeze([
    Object.freeze({
      id: 'ALPINE_DOUBLE_BOUNCE',
      mapId: 'ALPINE_VALLEY',
      goal: '陡顶折射落袋一次',
      remark: '云谷一击顺手',
      metric: 'bankShots',
      target: 1,
    }),
    Object.freeze({
      id: 'ALPINE_BELL',
      mapId: 'ALPINE_VALLEY',
      goal: '顺路敲响一座铃',
      remark: '山谷铃声清脆',
      metric: 'bellsRung',
      target: 1,
    }),
  ]),
});

/**
 * Check whether the current run is eligible (single-player classic 3 maps only).
 */
export function isEligibleClassicSoloErrand(opts = null) {
  if (!opts || typeof opts !== 'object') return false;
  const mode = opts.mode === undefined ? 'classic' : opts.mode;
  if (mode !== 'classic') return false;
  if (opts.isMultiplayer || opts.expressActive || opts.puzzleActive || opts.coopActive || opts.versusActive) {
    return false;
  }
  if (typeof opts.players === 'number' && opts.players > 1) return false;
  const { mapId } = opts;
  return Boolean(mapId && Object.prototype.hasOwnProperty.call(DAILY_ERRAND_DEFS, mapId));
}

/**
 * Create one ephemeral optional errand for a single-player classic run.
 * Returns null for express, puzzle, multiplayer, or unknown maps.
 */
export function createDailyErrandForRun(opts = null) {
  if (!isEligibleClassicSoloErrand(opts)) return null;
  const pool = DAILY_ERRAND_DEFS[opts.mapId];
  if (!pool || pool.length === 0) return null;

  const rawSeed = Number.isInteger(opts.seed) ? opts.seed : 0;
  const idx = ((rawSeed % pool.length) + pool.length) % pool.length;
  const def = pool[idx];

  if (def.goal.length > DAILY_ERRAND_MAX_GOAL_CHARS) return null;
  if (def.remark.length > DAILY_ERRAND_MAX_REMARK_CHARS) return null;

  const shownAtMs = Number.isFinite(opts.startedAtMs) ? opts.startedAtMs : 0;
  return {
    id: def.id,
    mapId: def.mapId,
    goalText: def.goal,
    displayMs: DAILY_ERRAND_DISPLAY_MS,
    shownAtMs,
    expiresAtMs: shownAtMs + DAILY_ERRAND_DISPLAY_MS,
    metric: def.metric,
    target: def.target,
    completed: false,
    consumed: false,
  };
}

/**
 * Whether the opening intro flash should still be visible (<= 2000ms).
 */
export function isDailyErrandIntroVisible(errand, nowMs) {
  if (!errand || errand.consumed || !Number.isFinite(nowMs)) return false;
  return nowMs >= errand.shownAtMs && nowMs < errand.expiresAtMs;
}

/**
 * Evaluate progress against run stats without granting any score bonus.
 */
export function evaluateDailyErrand(errand, stats = null) {
  if (!errand || errand.consumed) return false;
  if (errand.completed) return true;
  if (!stats || typeof stats !== 'object') return false;
  const value = Number(stats[errand.metric]);
  if (Number.isFinite(value) && value >= errand.target) {
    errand.completed = true;
  }
  return Boolean(errand.completed);
}

/**
 * Consume the errand at settlement (burn-after-reading) and return a 1-line
 * plain-text remark (<= 8 chars) if completed, otherwise null.
 */
export function consumeDailyErrandRemark(errand, stats = null) {
  if (!errand || errand.consumed) return null;
  if (stats) {
    evaluateDailyErrand(errand, stats);
  }
  errand.consumed = true;
  if (!errand.completed) return null;

  const pool = DAILY_ERRAND_DEFS[errand.mapId];
  if (!pool) return null;
  const def = pool.find((item) => item.id === errand.id);
  if (!def || def.remark.length > DAILY_ERRAND_MAX_REMARK_CHARS) return null;
  return def.remark;
}
