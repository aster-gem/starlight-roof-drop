/**
 * src/world/maps.js — M25 Three rule-distinct Christmas town maps.
 * Each map changes real physics, weather, landmark cadence, and scoring rules.
 * Pure headless module (zero DOM, Canvas, Audio, or Math.random).
 */

export const DEFAULT_MAP_ID = 'CEDAR_TOWN';

export const MAPS = {
  CEDAR_TOWN: {
    id: 'CEDAR_TOWN',
    name: '雪杉古镇',
    tag: '均衡 · 尖顶弹射屋多',
    postmark: '雪杉邮局',
    stampChar: '杉',
    accent: '#C93B4B',
    ink: '#3C2327',
    glyph: '🌲',
    chaletWeight: 0.44,
    permanentSquall: false,
    pondSkipMax: 2,
    pondSkipScoreMult: 1,
    lighthouseEvery: 5,
    hiddenGoldReveal: false,
    bankShotMaxBounces: 1,
    bankShotScoreMult: 1,
    fireworkCadenceMult: 1.0,
    fireworkCap: 2,
    scrollSpeedMult: 1.0,
    scoreMult: 1.0,
    skyTint: null,
  },
  LIGHTHOUSE_BAY: {
    id: 'LIGHTHOUSE_BAY',
    name: '极地灯塔湾',
    tag: '强风常驻 · 双倍打水漂',
    postmark: '灯塔湾局',
    stampChar: '灯',
    accent: '#6BCFC4',
    ink: '#173A3D',
    glyph: '🗼',
    chaletWeight: 0.28,
    permanentSquall: true,
    pondSkipMax: 4,
    pondSkipScoreMult: 2,
    lighthouseEvery: 2,
    hiddenGoldReveal: true,
    bankShotMaxBounces: 1,
    bankShotScoreMult: 1,
    fireworkCadenceMult: 1.25,
    fireworkCap: 1,
    scrollSpeedMult: 1.04,
    scoreMult: 1.1,
    skyTint: '#0F2537',
  },
  ALPINE_VALLEY: {
    id: 'ALPINE_VALLEY',
    name: '阿尔卑斯云谷',
    tag: '陡顶连弹 · 礼花高回报',
    postmark: '云谷驿站',
    stampChar: '峰',
    accent: '#FFA947',
    ink: '#452A11',
    glyph: '⛰',
    chaletWeight: 0.62,
    permanentSquall: false,
    pondSkipMax: 2,
    pondSkipScoreMult: 1,
    lighthouseEvery: 6,
    hiddenGoldReveal: false,
    bankShotMaxBounces: 2,
    bankShotScoreMult: 2,
    fireworkCadenceMult: 0.62,
    fireworkCap: 3,
    scrollSpeedMult: 1.18,
    scoreMult: 1.25,
    skyTint: '#161D3A',
  },
};

export const MAP_ORDER = ['CEDAR_TOWN', 'LIGHTHOUSE_BAY', 'ALPINE_VALLEY'];

export function getMapSpec(mapId) {
  if (mapId && Object.prototype.hasOwnProperty.call(MAPS, mapId)) {
    return MAPS[mapId];
  }
  return MAPS[DEFAULT_MAP_ID];
}

/**
 * Apply selected map rules onto simulation state cleanly (idempotent).
 */
export function applyMapRules(state, mapId = DEFAULT_MAP_ID) {
  const spec = getMapSpec(mapId);
  if (!state) return spec;
  state.mapId = spec.id;
  if (spec.permanentSquall) {
    state.weatherEvent = {
      id: 'POLAR_SQUALL',
      timer: 9999,
      duration: 9999,
      permanent: true,
    };
    state.lastWeatherId = 'POLAR_SQUALL';
    if (!state.windDir) state.windDir = 1;
    state.windTarget = state.windDir * 135;
  } else if (state.weatherEvent && state.weatherEvent.permanent) {
    state.weatherEvent = null;
    state.windTarget = 0;
  }
  if (Array.isArray(state.events)) {
    state.events.push({ type: 'MAP_SELECTED', mapId: spec.id, name: spec.name });
  }
  return spec;
}
