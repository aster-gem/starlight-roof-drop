/**
 * src/world/blessings.js — M24 lightweight roguelite blessing draft (3-pick wax-seal cards).
 * 5 combinable blessings, keyboard 1/2/3 + mobile tap + 6s auto-pick first card.
 * Pure headless module (zero DOM, Canvas, Audio, or Math.random).
 */

export const BLESSING_DRAFT_DURATION = 6.0;

export const BLESSINGS = {
  TWIN_BOUNCE: {
    id: 'TWIN_BOUNCE',
    glyph: '✦',
    name: '双子折射',
    tag: '折射 ×2',
    accent: '#FFE6A7',
  },
  ICE_HAMMER: {
    id: 'ICE_HAMMER',
    glyph: '⚒',
    name: '破冰重锤',
    tag: '蓄力 -35%',
    accent: '#FFA947',
  },
  AURORA_BATTERY: {
    id: 'AURORA_BATTERY',
    glyph: '⚡',
    name: '极光蓄电',
    tag: '充能 +50%',
    accent: '#6BCFC4',
  },
  EMBER_SHIELD: {
    id: 'EMBER_SHIELD',
    glyph: '♥',
    name: '余温护盾',
    tag: '免断连击 ×1',
    accent: '#C93B4B',
  },
  STAR_MAGNET: {
    id: 'STAR_MAGNET',
    glyph: '◎',
    name: '磁力星芒',
    tag: '磁吸扩大',
    accent: '#7B8CE0',
  },
};

export const BLESSING_ORDER = [
  'TWIN_BOUNCE',
  'ICE_HAMMER',
  'AURORA_BATTERY',
  'EMBER_SHIELD',
  'STAR_MAGNET',
];

export function rollBlessingChoices(rng, ownedIds = [], count = 3) {
  const owned = new Set(Array.isArray(ownedIds) ? ownedIds : []);
  const unowned = BLESSING_ORDER.filter((id) => !owned.has(id));
  const pool = unowned.length >= count ? [...unowned] : [...BLESSING_ORDER];
  const out = [];
  while (out.length < count && pool.length > 0) {
    const idx = rng ? Math.floor(rng.next() * pool.length) : 0;
    const pick = pool.splice(Math.max(0, Math.min(pool.length - 1, idx)), 1)[0];
    out.push(BLESSINGS[pick]);
  }
  return out;
}

export function startBlessingDraft(state) {
  if (!state) return null;
  const choices = rollBlessingChoices(state.rng, state.blessings || [], 3);
  state.blessingDraft = {
    active: true,
    choices,
    timer: BLESSING_DRAFT_DURATION,
    duration: BLESSING_DRAFT_DURATION,
  };
  return state.blessingDraft;
}

export function applyBlessing(state, blessingId) {
  if (!state || !Object.prototype.hasOwnProperty.call(BLESSINGS, blessingId)) return false;
  if (!Array.isArray(state.blessings)) state.blessings = [];
  if (!state.blessings.includes(blessingId)) {
    state.blessings.push(blessingId);
  }
  if (blessingId === 'EMBER_SHIELD') {
    state.blessingShield = Math.max(state.blessingShield || 0, 1);
  }
  state.blessingDraft = null;
  if (Array.isArray(state.events)) {
    state.events.push({ type: 'BLESSING_PICKED', id: blessingId });
  }
  return true;
}

export function pickBlessingByIndex(state, index = 0) {
  if (!state || !state.blessingDraft || !state.blessingDraft.active) return false;
  const list = state.blessingDraft.choices || [];
  const chosen = list[Math.max(0, Math.min(list.length - 1, index))];
  if (!chosen) return false;
  return applyBlessing(state, chosen.id);
}

/**
 * Step the 6s blessing draft countdown; auto-picks the first card on timeout.
 */
export function stepBlessingDraft(state, dt) {
  if (!state || !state.blessingDraft || !state.blessingDraft.active) return false;
  state.blessingDraft.timer = Math.max(0, state.blessingDraft.timer - Math.max(0, dt));
  if (state.blessingDraft.timer <= 0) {
    return pickBlessingByIndex(state, 0);
  }
  return false;
}

export function hasBlessing(state, id) {
  return Boolean(state && Array.isArray(state.blessings) && state.blessings.includes(id));
}

export const MISCHIEF_PACTS = {
  GALE_COURIER: {
    id: 'GALE_COURIER',
    isPact: true,
    glyph: '☈',
    name: '狂风邮差',
    tag: '风+2 · 特技×2',
    accent: '#8E2433',
  },
  BRITTLE_RUSH: {
    id: 'BRITTLE_RUSH',
    isPact: true,
    glyph: '☠',
    name: '脆冰狂飙',
    tag: '命-1 · 雪球×2',
    accent: '#7A1C2A',
  },
  BLIND_LEGEND: {
    id: 'BLIND_LEGEND',
    isPact: true,
    glyph: '◉',
    name: '盲投传说',
    tag: '无虚线 · 延Fever',
    accent: '#5E1A32',
  },
};

export function applyMischiefPact(state, pactId) {
  if (!state || !Object.prototype.hasOwnProperty.call(MISCHIEF_PACTS, pactId)) return false;
  if (pactId === 'BRITTLE_RUSH') {
    if ((state.lives || 0) <= 1) return false; // cannot pick at 1 life!
    state.lives -= 1;
  }
  state.activePact = pactId;
  if (pactId === 'GALE_COURIER') {
    state.pactWindBonus = 95;
  } else if (pactId === 'BLIND_LEGEND') {
    state.hideGuideArc = true;
  }
  if (Array.isArray(state.events)) {
    state.events.push({ type: 'PACT_SIGNED', id: pactId, name: MISCHIEF_PACTS[pactId].name });
  }
  return true;
}
