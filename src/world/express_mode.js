/**
 * src/world/express_mode.js — M27 "Express Mail Rush (午夜急单)" 90-second high-tempo mode.
 * Displays a 3-order conveyor of stamped delivery orders (☂ 慢落 / ↺ 折射 / ◆ 破冰).
 * Completing the front order grants escalating Express Combo (×2 -> ×3 -> ×5) + +4s time bonus!
 * Pure headless module (zero DOM, Canvas, Audio, or Math.random).
 */

export const EXPRESS_DURATION_SEC = 90.0;
export const EXPRESS_TIME_BONUS_SEC = 4.0;

export const EXPRESS_ORDER_DEFS = {
  PARACHUTE: { id: 'PARACHUTE', glyph: '☂', label: '慢落', accent: '#6BCFC4' },
  CANDY_BOUNCE: { id: 'CANDY_BOUNCE', glyph: '↺', label: '折射', accent: '#C93B4B' },
  STANDARD_RED: { id: 'STANDARD_RED', glyph: '◆', label: '破冰', accent: '#FFA947' },
};

export const EXPRESS_ORDER_POOL = ['PARACHUTE', 'CANDY_BOUNCE', 'STANDARD_RED'];

function pickNextOrder(rng, prevId = null) {
  const pool = prevId ? EXPRESS_ORDER_POOL.filter((id) => id !== prevId) : EXPRESS_ORDER_POOL;
  const idx = rng ? Math.floor(rng.next() * pool.length) : 0;
  const id = pool[Math.max(0, Math.min(pool.length - 1, idx))];
  return { ...EXPRESS_ORDER_DEFS[id] };
}

export function startExpressMode(state) {
  if (!state) return null;
  const orders = [];
  let prev = null;
  for (let i = 0; i < 3; i++) {
    const o = pickNextOrder(state.rng, prev);
    orders.push(o);
    prev = o.id;
  }
  state.expressMode = {
    active: true,
    timer: EXPRESS_DURATION_SEC,
    duration: EXPRESS_DURATION_SEC,
    streak: 0,
    mult: 1,
    completed: 0,
    orders,
  };
  if (Array.isArray(state.events)) {
    state.events.push({ type: 'EXPRESS_START', duration: EXPRESS_DURATION_SEC });
  }
  return state.expressMode;
}

export function getExpressMultiplier(streak = 0) {
  if (streak >= 5) return 5;
  if (streak >= 3) return 3;
  if (streak >= 1) return 2;
  return 1;
}

/**
 * Check if a delivered/scored gift matches the front Express Mail order.
 * Returns { matched, mult, bonusTime, bonusScore }.
 */
export function resolveExpressOrder(state, giftType) {
  const em = state && state.expressMode;
  if (!em || !em.active || !Array.isArray(em.orders) || em.orders.length === 0) {
    return { matched: false, mult: 1, bonusTime: 0, bonusScore: 0 };
  }
  const front = em.orders[0];
  const normalized = giftType === 'HEAVY_GOLD' ? 'STANDARD_RED' : giftType;
  if (front.id !== normalized) {
    return { matched: false, mult: em.mult || 1, bonusTime: 0, bonusScore: 0 };
  }
  em.streak += 1;
  em.completed += 1;
  em.mult = getExpressMultiplier(em.streak);
  const wasGold = Boolean(front.isGold);
  const timeBonus = wasGold ? 8.0 : EXPRESS_TIME_BONUS_SEC;
  if (wasGold) em.mult = 5;
  em.timer = Math.min(120, em.timer + timeBonus);
  em.orders.shift();
  const lastId = em.orders.length > 0 ? em.orders[em.orders.length - 1].id : null;
  const nextOrd = pickNextOrder(state.rng, lastId);
  if (em.completed % 3 === 0) {
    nextOrd.isGold = true;
    nextOrd.label = '金' + nextOrd.label;
    nextOrd.accent = '#FFE6A7';
  }
  em.orders.push(nextOrd);

  const bonusScore = (wasGold ? 250 : 100) * em.mult;
  state.score = (state.score || 0) + bonusScore;
  if (state.score > (state.bestScore || 0)) state.bestScore = state.score;
  if (Array.isArray(state.events)) {
    state.events.push({
      type: 'EXPRESS_ORDER_DONE',
      orderId: front.id,
      streak: em.streak,
      mult: em.mult,
      bonusTime: timeBonus,
      isGold: wasGold,
      bonusScore,
    });
  }
  return { matched: true, mult: em.mult, bonusTime: timeBonus, bonusScore, isGold: wasGold };
}

export function stepExpressMode(state, dt) {
  const em = state && state.expressMode;
  if (!em || !em.active) return;
  em.timer = Math.max(0, em.timer - Math.max(0, dt));
  if (em.timer <= 0) {
    em.active = false;
    state.mode = 'GAME_OVER';
    if (Array.isArray(state.events)) {
      state.events.push({ type: 'EXPRESS_COMPLETE', completed: em.completed, score: state.score });
    }
  }
}
