/**
 * src/core.js — Leaf module (zero DOM, Canvas, Audio, or Math.random)
 * Constants, palette, specs, seeded RNG, FSM, fixed-timestep loop,
 * shared gift physics step, and pure 8-node Verlet scarf solver.
 */

export const CONSTANTS = {
  VH: 720,
  MIN_VIEW_W: 720,
  FIXED_DT: 1 / 60,
  MAX_FRAME_DT: 0.05,
  MAX_BACKLOG_STEPS: 3,

  // Sleigh kinematics & release frame
  SLEIGH_Y: 112,
  SLEIGH_BOB_AMP: 5,
  SLEIGH_BOB_HZ: 0.55,
  RELEASE_Y: 140,
  SLEIGH_ACCEL: 2000,
  SLEIGH_MAX_VX: 380,
  SLEIGH_DRAG: 6.8,
  SLEIGH_HOME_DESKTOP: 260,
  SLEIGH_HOME_PORTRAIT: 120,
  SLEIGH_MIN_X: 100,
  SLEIGH_RIGHT_MARGIN: 220,

  // Gift physics
  K_INHERIT: 0.25,
  VY0: 25,
  AIR_DRAG: 0.12,

  // Input timing (BAL-06 charge threshold & cooldown balance)
  DROP_COOLDOWN: 0.42,
  HEAVY_COOLDOWN: 2.0,
  FORGE_MIN_HOLD: 0.62,
  FORGE_FULL_HOLD: 0.78,
  FORGE_WARN_START: 1.2,
  FORGE_MAX_HOLD: 1.6,
  INPUT_BUFFER_SEC: 0.08, // Round 14: intentionally tightened from 0.10s to 0.08s (80ms)

  // Gameplay rules
  MAX_LIVES: 3,
  MAX_CONSECUTIVE_MISSES: 3,
  SPARKS_PER_LIFE: 3,
  FEVER_PIPS_NEEDED: 5,
  FEVER_DURATION: 8.0,
  FEVER_SCORE_MULT: 1.5,
  HITSTOP_SHATTER: 0.060,
  HITSTOP_BELL_SHATTER: 0.035,
  HITSTOP_CHARGE_SLAM: 0.045,
  HITSTOP_BANK_SHOT: 0.032,
  CHARGE_DROP_VY0: 320,
  BANK_SHOT_BONUS: 80,
  BANK_SHOT_FLAT_BONUS: 40,
  BANK_SHOT_MAX_DX: 160,
  POND_SKIP_BONUS: 45,
  POND_SKIP_MAX: 2,
  NOVA_CHARGE_MAX: 100,
  NOVA_DURATION: 6.0,
  NOVA_ANTICIPATION: 0.25,
  NOVA_TIME_SCALE: 0.65,
  NOVA_ANTICIPATION_SCALE: 0.28,
  NOVA_MAGNET_RANGE: 175,
  LANTERN_MIN_Y: 210,
  LANTERN_MAX_Y: 325,
  LANTERN_MAX_VISIBLE: 2,
  WIND_TELEGRAPH_SEC: 2.0,
  CYCLE_DURATION: 92,
  BRIDGE_CHARGE_MAX: 5,
  AURORA_NOVA_DURATION: 4.0,
  DAWN_CYCLES_REQUIRED: 3,
  DAWN_TRANSITION_SEC: 3.5,
  DAWN_CADENCE_LEAD_SEC: 10.0,
  ENDLESS_NIGHT_CYCLE_SEC: 60.0,
  WEATHER_DURATION: 30.0,
  POLAR_SQUALL_BONUS: 50,
  CHIMNEY_CHAIN_BONUS: 40,
  CHIMNEY_CHAIN_DURATION: 4.5,
  ECHO_CATCH_RADIUS: 48,
  ECHO_CATCH_SCORE: 150,
  ECHO_GIFT_LIFE: 3.6,

  // Chimney heights & world ground
  CHIMNEY_MIN_Y: 390,
  CHIMNEY_MAX_Y: 520,
  GROUND_Y: 648,
  SNOWBANK_Y: 720,

  // Scroll progression caps
  DESKTOP_SCROLL_BASE: 140,
  DESKTOP_SCROLL_SPAN: 180,
  DESKTOP_SCROLL_CAP: 320,
  PORTRAIT_SCROLL_BASE: 130,
  PORTRAIT_SCROLL_SPAN: 130,
  PORTRAIT_SCROLL_CAP: 260,
  SCROLL_TAU: 90,

  // Portrait touch dock fraction
  PORTRAIT_DOCK_FRACTION: 0.17,

  // Verlet scarf
  SCARF_NODES: 8,
  SCARF_SEG_LEN: 7,
  SCARF_ITERS: 4,
};

export const PALETTE = {
  skyZenith: '#0D182E',
  skyMid: '#1A2D4A',
  skyHorizon: '#4A3F52',
  dawnBlush: '#4A3F52',
  auroraMint: '#6BCFC4',
  auroraCyan: '#7B8CE0',
  auroraGold: '#FFE6A7',
  farPines: '#162F38',
  midSpruce: '#203F44',
  snow: '#F3EDE2',
  snowShadow: '#C2C7D1',
  houseTimber: '#2A2D3C',
  houseRoof: '#1E2638',
  amberWindow: '#FFA947',
  starGold: '#FFE6A7',
  berryCrimson: '#C93B4B',
  closedLidIron: '#4A5264',
  closedLidRim: '#D8757E',
  standardBrick: '#5B5E73',
  wideBrick: '#435C66',
  goldenBrick: '#C69942',
  sleighDark: '#1A2033',
  scarfCrimson: '#C93B4B',
  scarfGold: '#FFE6A7',
  inkMuted: 'rgba(243, 237, 226, 0.74)',
};

export const GIFT_SPECS = {
  STANDARD_RED: {
    type: 'STANDARD_RED',
    radius: 14,
    gravity: 820,
    windSens: 1.0,
    scoreMult: 1.0,
    color: '#D94452',
    ribbon: '#FFE066',
  },
  HEAVY_GOLD: {
    type: 'HEAVY_GOLD',
    radius: 16,
    gravity: 1350,
    windSens: 0.22,
    scoreMult: 1.4,
    color: '#F2B830',
    ribbon: '#FFF3C4',
  },
  CANDY_BOUNCE: {
    type: 'CANDY_BOUNCE',
    radius: 13,
    gravity: 780,
    windSens: 0.9,
    scoreMult: 1.25,
    maxBounces: 2,
    color: '#C93B4B',
    ribbon: '#FFF5DC',
  },
  PARACHUTE: {
    type: 'PARACHUTE',
    radius: 14,
    gravity: 275, // ~1/3 normal gravity
    windSens: 2.15, // double wind drift
    scoreMult: 1.2,
    color: '#6BCFC4',
    ribbon: '#FFE6A7',
  },
  SNOWBALL: {
    type: 'SNOWBALL',
    radius: 15,
    gravity: 860,
    windSens: 0.45,
    scoreMult: 1.35,
    maxRadius: 34,
    color: '#F3EDE2',
    ribbon: '#9CE3EE',
  },
  STAR_ORNAMENT: {
    type: 'STAR_ORNAMENT',
    radius: 12,
    gravity: 580,
    windSens: 1.55,
    scoreMult: 2.0,
    color: '#7FC8F8',
    ribbon: '#FFE066',
  },
};

export const TOY_WHEEL_ORDER = ['STANDARD_RED', 'CANDY_BOUNCE', 'PARACHUTE', 'SNOWBALL'];
export const TOY_WHEEL_META = {
  STANDARD_RED: { id: 'STANDARD_RED', glyph: '◆', label: '重锤', color: '#FFA947' },
  CANDY_BOUNCE: { id: 'CANDY_BOUNCE', glyph: '↺', label: '拐杖糖', color: '#C93B4B' },
  PARACHUTE: { id: 'PARACHUTE', glyph: '☂', label: '降落伞', color: '#6BCFC4' },
  SNOWBALL: { id: 'SNOWBALL', glyph: '❄', label: '雪球', color: '#F3EDE2' },
};

export function selectToyGift(state, index = 0) {
  if (!state) return 'STANDARD_RED';
  const safe = ((Math.floor(index) % TOY_WHEEL_ORDER.length) + TOY_WHEEL_ORDER.length) % TOY_WHEEL_ORDER.length;
  const next = TOY_WHEEL_ORDER[safe];
  state.toyWheelIndex = safe;
  state.selectedToy = next;
  if (state.nextGiftType !== 'STAR_ORNAMENT') {
    state.nextGiftType = next;
  }
  return next;
}

export function cycleToyGift(state, dir = 1) {
  const cur = Number.isFinite(state && state.toyWheelIndex) ? state.toyWheelIndex : 0;
  return selectToyGift(state, cur + dir);
}

export const CHIMNEY_SPECS = {
  STANDARD: {
    type: 'STANDARD',
    openW: 72,
    outerW: 88,
    rimForgiveness: 6,
    baseScore: 100,
    color: '#46546E',
    rimColor: '#B8CBE0',
  },
  WIDE: {
    type: 'WIDE',
    openW: 104,
    outerW: 120,
    rimForgiveness: 8,
    baseScore: 70,
    color: '#345360',
    rimColor: '#A8D8CE',
  },
  GOLDEN_WISH: {
    type: 'GOLDEN_WISH',
    openW: 56,
    outerW: 72,
    rimForgiveness: 4,
    baseScore: 250,
    color: '#9C741C',
    rimColor: '#FFE066',
  },
  CLOSED_LID: {
    type: 'CLOSED_LID',
    openW: 72,
    outerW: 88,
    rimForgiveness: 0,
    baseScore: 0,
    shatterScore: 120,
    color: '#3A4354',
    rimColor: '#FF7A7A',
  },
  ICE_SEALED: {
    type: 'ICE_SEALED',
    openW: 72,
    outerW: 88,
    rimForgiveness: 0,
    baseScore: 0,
    shatterScore: 120,
    color: '#3D5D73',
    rimColor: '#9CE3EE',
  },
};

export const WAVES = [
  {
    id: 'QUIET_VILLAGE',
    start: 0,
    end: 22,
    maxWind: 0,
    arcHintRatio: 1.0, // Full honest arc hint
    closedLidChance: 0,
    goldenWishChance: 0.08,
    wideChance: 0.40,
    starEveryN: 0,
  },
  {
    id: 'GUSTY_RIDGE',
    start: 22,
    end: 48,
    maxWind: 85,
    arcHintRatio: 0.44, // Shorter launch arc stub so aiming still takes skill
    closedLidChance: 0.22,
    goldenWishChance: 0.14,
    wideChance: 0.24,
    starEveryN: 0,
  },
  {
    id: 'FESTIVAL_RUSH',
    start: 48,
    end: 78,
    maxWind: 145,
    arcHintRatio: 0.36, // Shorter stub under stronger wind
    closedLidChance: 0.26,
    goldenWishChance: 0.16,
    wideChance: 0.18,
    starEveryN: 7,
  },
  {
    id: 'DAWN_BREATHER',
    start: 78,
    end: 92,
    maxWind: 40,
    arcHintRatio: 0.62,
    closedLidChance: 0.10,
    goldenWishChance: 0.26,
    wideChance: 0.34,
    starEveryN: 0,
  },
];

export const WEATHER_EVENTS = [
  'SILVER_STARFALL',
  'CHIMNEY_RUSH',
  'POLAR_SQUALL',
];

export const WEATHER_META = {
  SILVER_STARFALL: {
    id: 'SILVER_STARFALL',
    icon: '✦',
    label: '银色星雨',
    accent: '#DCE8FF',
  },
  CHIMNEY_RUSH: {
    id: 'CHIMNEY_RUSH',
    icon: '♪',
    label: '烟囱高峰',
    accent: '#FFE066',
  },
  POLAR_SQUALL: {
    id: 'POLAR_SQUALL',
    icon: '❄',
    label: '极地疾风',
    accent: '#7FC8F8',
  },
};

export const LIVERY_STORAGE_KEY = 'starlight_roof_drop_liveries_v1';

export const LIVERY_ORDER = [
  'CLASSIC',
  'STARLIGHT_GOLD',
  'FROST_MINT_REINDEER',
  'VELVET_BERRY',
];

export const LIVERIES = {
  CLASSIC: {
    id: 'CLASSIC',
    dot: '#E04F5F',
    scarfStart: '#E84A5F',
    scarfMid: '#F26B7A',
    scarfEnd: '#FFE066',
    sleighBody: '#161E33',
    sleighTrim: '#9DBBE0',
    runner: '#FFE066',
    prowGlow: '#FFE066',
    antlerOrb: null,
  },
  STARLIGHT_GOLD: {
    id: 'STARLIGHT_GOLD',
    dot: '#FFE066',
    scarfStart: '#FFF3B0',
    scarfMid: '#FFE066',
    scarfEnd: '#FFB830',
    sleighBody: '#1D243C',
    sleighTrim: '#FFE066',
    runner: '#FFF3B0',
    prowGlow: '#FFF7C2',
    antlerOrb: null,
  },
  FROST_MINT_REINDEER: {
    id: 'FROST_MINT_REINDEER',
    dot: '#5CE6C0',
    scarfStart: '#5CE6C0',
    scarfMid: '#9EF7DF',
    scarfEnd: '#EEF4FA',
    sleighBody: '#132638',
    sleighTrim: '#5CE6C0',
    runner: '#7FF5D6',
    prowGlow: '#A8FFF0',
    antlerOrb: '#5CE6C0',
  },
  VELVET_BERRY: {
    id: 'VELVET_BERRY',
    dot: '#A82644',
    scarfStart: '#C92F50',
    scarfMid: '#E6637D',
    scarfEnd: '#FFE066',
    sleighBody: '#5E1A2E',
    sleighTrim: '#E2B455',
    runner: '#F2C96B',
    prowGlow: '#FFE6A3',
    antlerOrb: null,
  },
};

export function sanitizeLiveryId(id) {
  return (typeof id === 'string' && Object.prototype.hasOwnProperty.call(LIVERIES, id)) ? id : 'CLASSIC';
}

export function computeLiveryUnlocks(prevUnlocks = ['CLASSIC'], runCtx = {}) {
  const set = new Set(['CLASSIC']);
  if (Array.isArray(prevUnlocks)) {
    for (const u of prevUnlocks) {
      if (Object.prototype.hasOwnProperty.call(LIVERIES, u)) set.add(u);
    }
  }
  if (runCtx && runCtx.dawnComplete) {
    set.add('STARLIGHT_GOLD');
  }
  if (runCtx && ((Number(runCtx.bellsRung) || 0) + (Number(runCtx.lanternsRung) || 0)) >= 10) {
    set.add('FROST_MINT_REINDEER');
  }
  if (runCtx && runCtx.dailyCompleted) {
    set.add('VELVET_BERRY');
  }
  return LIVERY_ORDER.filter((id) => set.has(id));
}

export function loadLiveryData(storage = null) {
  const fallback = { selected: 'CLASSIC', unlocked: ['CLASSIC'] };
  const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!st || typeof st.getItem !== 'function') return fallback;
  try {
    const raw = JSON.parse(st.getItem(LIVERY_STORAGE_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return fallback;
    const unlocked = computeLiveryUnlocks(raw.unlocked, {});
    const sel = sanitizeLiveryId(raw.selected);
    return {
      selected: unlocked.includes(sel) ? sel : 'CLASSIC',
      unlocked,
    };
  } catch {
    return fallback;
  }
}

export function saveLiveryData(data, storage = null) {
  const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!st || typeof st.setItem !== 'function') return false;
  try {
    const unlocked = computeLiveryUnlocks(data && data.unlocked, {});
    const sel = sanitizeLiveryId(data && data.selected);
    st.setItem(LIVERY_STORAGE_KEY, JSON.stringify({
      selected: unlocked.includes(sel) ? sel : 'CLASSIC',
      unlocked,
    }));
    return true;
  } catch {
    return false;
  }
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Deterministic Mulberry32 PRNG (no Math.random anywhere).
 */
/**
 * Daily Challenge UTC date key (YYYYMMDD) & deterministic Mulberry32 seed.
 */
export function getTodayUtcKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

export function getDailySeed(dateInput = getTodayUtcKey()) {
  const clean = String(dateInput || '').replace(/[^0-9]/g, '').slice(0, 8) || '20261225';
  let h = 2166136261 >>> 0;
  const s = `DAILY:${clean}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h >>> 0) || 1;
}

export function createRunStats() {
  return {
    bellsRung: 0,
    lanternsRung: 0,
    goldenWishHits: 0,
    lidsShattered: 0,
    perfectDrops: 0,
    maxCombo: 0,
  };
}

export function createRng(seed = 20261225) {
  let s = (seed >>> 0) || 1;
  return {
    next() {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(min, max) {
      return min + (max - min) * this.next();
    },
    int(min, max) {
      return Math.floor(this.range(min, max + 1));
    },
    getState() {
      return s >>> 0;
    },
    setState(v) {
      s = (v >>> 0) || 1;
    },
  };
}

/**
 * Single authoritative gift physics integrator shared by world simulation
 * AND predictDropImpact() so trajectories match exactly.
 */
export function stepGiftPhysics(body, giftSpec, scrollSpeed, windAccel, dt) {
  let vxRel = body.vx - scrollSpeed;
  vxRel += windAccel * giftSpec.windSens * dt;
  vxRel *= Math.exp(-CONSTANTS.AIR_DRAG * dt);
  body.vx = scrollSpeed + vxRel;
  body.vy += giftSpec.gravity * dt;
  body.x += body.vx * dt;
  body.y += body.vy * dt;
}

export function computeScrollSpeed(elapsedSec, viewportMode) {
  const t = Math.max(0, elapsedSec);
  const k = 1 - Math.exp(-t / CONSTANTS.SCROLL_TAU);
  if (viewportMode === 'portrait') {
    return Math.min(
      CONSTANTS.PORTRAIT_SCROLL_CAP,
      CONSTANTS.PORTRAIT_SCROLL_BASE + CONSTANTS.PORTRAIT_SCROLL_SPAN * k
    );
  }
  return Math.min(
    CONSTANTS.DESKTOP_SCROLL_CAP,
    CONSTANTS.DESKTOP_SCROLL_BASE + CONSTANTS.DESKTOP_SCROLL_SPAN * k
  );
}

export function getWaveAtTime(elapsedSec) {
  const t = ((elapsedSec % CONSTANTS.CYCLE_DURATION) + CONSTANTS.CYCLE_DURATION) % CONSTANTS.CYCLE_DURATION;
  for (let i = 0; i < WAVES.length; i++) {
    if (t >= WAVES[i].start && t < WAVES[i].end) {
      return { wave: WAVES[i], cycle: Math.floor(elapsedSec / CONSTANTS.CYCLE_DURATION), localTime: t };
    }
  }
  return { wave: WAVES[0], cycle: Math.floor(elapsedSec / CONSTANTS.CYCLE_DURATION), localTime: t };
}

/**
 * Pure 8-node Verlet scarf solver.
 * Safe against pause/resume and huge frame spikes (clamped dt + NaN guard).
 */
export function createScarf(anchorX = 0, anchorY = 0) {
  const nodes = [];
  for (let i = 0; i < CONSTANTS.SCARF_NODES; i++) {
    const x = anchorX - i * CONSTANTS.SCARF_SEG_LEN;
    const y = anchorY;
    nodes.push({ x, y, prevX: x, prevY: y });
  }
  return { nodes, anchored: true, phase: 0 };
}

export function resetScarf(scarf, anchorX, anchorY) {
  for (let i = 0; i < scarf.nodes.length; i++) {
    const x = anchorX - i * CONSTANTS.SCARF_SEG_LEN;
    const y = anchorY;
    const n = scarf.nodes[i];
    n.x = x;
    n.y = y;
    n.prevX = x;
    n.prevY = y;
  }
}

export function stepScarf(scarf, anchorX, anchorY, windAccel, sleighVx, dt, scrollSpeed = 140, polarSquall = false) {
  if (!Number.isFinite(anchorX) || !Number.isFinite(anchorY)) return;
  const safeDt = clamp(Number.isFinite(dt) ? dt : CONSTANTS.FIXED_DT, 0, CONSTANTS.MAX_FRAME_DT);
  if (safeDt <= 0) return;

  // If anchor jumped wildly (e.g., restart / resize), re-anchor cleanly
  const head = scarf.nodes[0];
  const jumpDist = Math.hypot(anchorX - head.x, anchorY - head.y);
  if (!Number.isFinite(jumpDist) || jumpDist > 120) {
    resetScarf(scarf, anchorX, anchorY);
    return;
  }

  const squallBoost = polarSquall ? 1.55 : 1.0;
  scarf.phase += safeDt * (6.5 + Math.abs(windAccel) * 0.045) * squallBoost;

  const drag = 0.90;
  // Wind + backward slipstream from scrolling speed and sleigh horizontal velocity
  const squallPulse = polarSquall ? (Math.sin(scarf.phase * 0.55) * 260) : 0;
  const flowX = (-scrollSpeed * 0.95 - sleighVx * 1.15 + windAccel * 5.2 + squallPulse);
  const dt2 = safeDt * safeDt;

  head.x = anchorX;
  head.y = anchorY;
  head.prevX = anchorX;
  head.prevY = anchorY;

  for (let i = 1; i < scarf.nodes.length; i++) {
    const n = scarf.nodes[i];
    if (!Number.isFinite(n.x) || !Number.isFinite(n.y) || !Number.isFinite(n.prevX) || !Number.isFinite(n.prevY)) {
      resetScarf(scarf, anchorX, anchorY);
      return;
    }
    const vx = clamp((n.x - n.prevX) * drag, -18, 18);
    const vy = clamp((n.y - n.prevY) * drag, -18, 18);
    n.prevX = n.x;
    n.prevY = n.y;

    const flutter = Math.sin(scarf.phase - i * 0.72) * ((42 + Math.abs(windAccel) * 1.1) * (polarSquall ? 1.65 : 1.0));
    const ax = flowX * (0.8 + i * 0.08);
    const ay = 135 + flutter;

    n.x += vx + ax * dt2;
    n.y += vy + ay * dt2;
  }

  // Distance constraints
  const segLen = CONSTANTS.SCARF_SEG_LEN;
  for (let iter = 0; iter < CONSTANTS.SCARF_ITERS; iter++) {
    head.x = anchorX;
    head.y = anchorY;
    for (let i = 0; i < scarf.nodes.length - 1; i++) {
      const a = scarf.nodes[i];
      const b = scarf.nodes[i + 1];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const diff = (dist - segLen) / dist;
      if (i === 0) {
        b.x -= dx * diff;
        b.y -= dy * diff;
      } else {
        a.x += dx * diff * 0.45;
        a.y += dy * diff * 0.45;
        b.x -= dx * diff * 0.55;
        b.y -= dy * diff * 0.55;
      }
    }
  }
}

export function createInitialState(seed = 20261225, viewportMode = 'desktop', viewW = 1280) {
  const safeMode = viewportMode === 'portrait' ? 'portrait' : 'desktop';
  const homeX = safeMode === 'portrait' ? CONSTANTS.SLEIGH_HOME_PORTRAIT : CONSTANTS.SLEIGH_HOME_DESKTOP;

  const state = {
    mode: 'TITLE', // 'BOOT' | 'TITLE' | 'PLAYING' | 'PAUSED' | 'GAME_OVER'
    seed: (seed >>> 0) || 1,
    rng: createRng(seed),
    nextId: 1,
    viewportMode: safeMode,
    viewW,

    // Time & scroll
    elapsedSec: 0,
    titleTime: 0,
    camX: 0,
    prevCamX: 0,
    scrollSpeed: computeScrollSpeed(0, safeMode),
    hitstopTimer: 0,
    novaCharge: 0,
    novaState: { phase: 'IDLE', timer: 0, duration: 6.0, timeScale: 1.0, burstScore: 0 },
    skyFireworks: [],
    fireworkCooldown: 14.0,
    startleTimer: 0,
    diveIntroTimer: 0,
    blessings: [],
    blessingShield: 0,
    blessingDraft: null,
    iceStreak: 0,

    // Wave & wind
    waveId: 'QUIET_VILLAGE',
    waveCycle: 0,
    windAccel: 0,
    windTarget: 0,
    windTelegraphTimer: 0,
    windNextChangeTimer: 12,
    windDir: 0,
    feverActive: false,
    feverTimer: 0,
    feverPips: 0,
    expressRemaining: 0,

    // Co-op Star-Bridge & 3-cycle Dawn Finale (M11)
    bridgeCharge: 0,
    auroraNovaTimer: 0,
    dawnTriggered: false,
    dawnActive: false,
    dawnProgress: 0,
    dawnComplete: false,
    endlessMode: false,
    endlessTime: 0,

    // M12 Dynamic Holiday Micro-Weather Setpiece
    weatherEvent: null,
    lastWeatherCycle: 0,
    lastWeatherId: null,
    bellChainTimer: 0,

    // Player sleigh
    sleigh: {
      screenX: homeX,
      prevScreenX: homeX,
      worldX: homeX,
      y: CONSTANTS.SLEIGH_Y,
      prevY: CONSTANTS.SLEIGH_Y,
      vx: 0,
      tilt: 0,
      tuckPulse: 0, // Instant frame-0 press anticipation pulse (0..1)
      recoilPulse: 0, // Release recoil (0..1)
    },

    // Input / forge state
    inputState: {
      holding: false,
      holdTime: 0,
      forgeReady: false,
      forgeWarn: false,
      cooldown: 0,
      heavyCooldown: 0,
      bufferTimer: 0,
      bufferHeavy: false,
      autoFiredThisHold: false,
      prevDropHeld: false,
    },

    // Equipped next gift
    nextGiftType: 'STANDARD_RED',
    selectedToy: 'STANDARD_RED',
    toyWheelIndex: 0,
    starPending: false,
    dropCount: 0,

    // Score & lives
    score: 0,
    bestScore: 0,
    combo: 0,
    maxCombo: 0,
    lives: CONSTANTS.MAX_LIVES,
    sparks: 0,
    consecutiveMisses: 0,
    perfectCount: 0,
    lidsShattered: 0,
    stats: createRunStats(),

    // World entities
    houses: [],
    chimneys: [],
    gifts: [],
    debris: [],
    lanterns: [],
    echoGifts: [],
    wishStar: null,
    wishStarWaveKey: '',
    selectedLivery: 'CLASSIC',
    lastChimneyX: 0,
    lastChimneyType: 'STANDARD',
    spawnedCount: 0,

    // Reusable event list
    events: [],
    scarf: createScarf(homeX - 8, CONSTANTS.SLEIGH_Y + 4),
  };

  return state;
}

export function transitionMode(state, nextMode) {
  state.mode = nextMode;
  if (nextMode === 'PAUSED') {
    state.inputState.holding = false;
    state.inputState.holdTime = 0;
    state.inputState.forgeReady = false;
    state.inputState.forgeWarn = false;
    state.inputState.prevDropHeld = false;
  }
  return state.mode;
}

export function resetRunState(state, seed = null) {
  const nextSeed = seed !== null ? ((seed >>> 0) || 1) : ((state.seed + 1337) >>> 0);
  const homeX = state.viewportMode === 'portrait' ? CONSTANTS.SLEIGH_HOME_PORTRAIT : CONSTANTS.SLEIGH_HOME_DESKTOP;

  state.seed = nextSeed;
  state.rng = createRng(nextSeed);
  state.nextId = 1;
  state.elapsedSec = 0;
  state.camX = 0;
  state.prevCamX = 0;
  state.scrollSpeed = computeScrollSpeed(0, state.viewportMode);
  state.hitstopTimer = 0;
  state.novaCharge = 0;
  state.novaState = { phase: 'IDLE', timer: 0, duration: CONSTANTS.NOVA_DURATION, timeScale: 1.0, burstScore: 0 };
  if (Array.isArray(state.skyFireworks)) state.skyFireworks.length = 0; else state.skyFireworks = [];
  state.fireworkCooldown = 14.0;
  state.startleTimer = 0;
  state.diveIntroTimer = 1.1;
  state.blessings = [];
  state.blessingShield = 0;
  state.blessingDraft = null;
  state.iceStreak = 0;

  state.waveId = 'QUIET_VILLAGE';
  state.waveCycle = 0;
  state.windAccel = 0;
  state.windTarget = 0;
  state.windTelegraphTimer = 0;
  state.windNextChangeTimer = 10;
  state.windDir = 0;
  state.feverActive = false;
  state.feverTimer = 0;
  state.feverPips = 0;
  state.expressRemaining = 0;
  state.bridgeCharge = 0;
  state.auroraNovaTimer = 0;
  state.dawnTriggered = false;
  state.dawnActive = false;
  state.dawnProgress = 0;
  state.dawnComplete = false;
  state.endlessMode = false;
  state.endlessTime = 0;
  state.weatherEvent = null;
  state.lastWeatherCycle = 0;
  state.lastWeatherId = null;
  state.bellChainTimer = 0;

  state.sleigh.screenX = homeX;
  state.sleigh.prevScreenX = homeX;
  state.sleigh.worldX = homeX;
  state.sleigh.y = CONSTANTS.SLEIGH_Y;
  state.sleigh.prevY = CONSTANTS.SLEIGH_Y;
  state.sleigh.vx = 0;
  state.sleigh.tilt = 0;
  state.sleigh.tuckPulse = 0;
  state.sleigh.recoilPulse = 0;

  state.inputState.holding = false;
  state.inputState.holdTime = 0;
  state.inputState.forgeReady = false;
  state.inputState.forgeWarn = false;
  state.inputState.cooldown = 0;
  state.inputState.heavyCooldown = 0;
  state.inputState.bufferTimer = 0;
  state.inputState.bufferHeavy = false;
  state.inputState.autoFiredThisHold = false;
  state.inputState.prevDropHeld = false;

  state.nextGiftType = 'STANDARD_RED';
  state.selectedToy = 'STANDARD_RED';
  state.toyWheelIndex = 0;
  state.starPending = false;
  state.dropCount = 0;

  state.score = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.lives = CONSTANTS.MAX_LIVES;
  state.sparks = 0;
  state.consecutiveMisses = 0;
  state.perfectCount = 0;
  state.lidsShattered = 0;
  state.stats = createRunStats();

  state.houses.length = 0;
  state.chimneys.length = 0;
  state.gifts.length = 0;
  state.debris.length = 0;
  if (Array.isArray(state.lanterns)) state.lanterns.length = 0; else state.lanterns = [];
  if (Array.isArray(state.echoGifts)) state.echoGifts.length = 0; else state.echoGifts = [];
  state.wishStar = null;
  state.wishStarWaveKey = '';
  state.lastChimneyX = 0;
  state.lastChimneyType = 'STANDARD';
  state.spawnedCount = 0;
  state.events.length = 0;

  resetScarf(state.scarf, homeX - 8, CONSTANTS.SLEIGH_Y + 4);
  return state;
}

/**
 * Fixed-timestep loop with clamped accumulator and interpolation alpha.
 */
export function createLoop({ step, render, fixedDt = CONSTANTS.FIXED_DT, maxFrameDt = CONSTANTS.MAX_FRAME_DT }) {
  let rafId = null;
  let lastTime = 0;
  let accumulator = 0;
  let running = false;

  function tick(now) {
    if (!running) return;
    if (lastTime === 0) lastTime = now;
    const rawDt = Math.max(0, (now - lastTime) / 1000);
    lastTime = now;

    const frameDt = Math.min(rawDt, maxFrameDt);
    accumulator = Math.min(accumulator + frameDt, fixedDt * CONSTANTS.MAX_BACKLOG_STEPS);

    while (accumulator >= fixedDt) {
      try {
        step(fixedDt);
      } catch (err) {
        if (typeof console !== 'undefined' && console.error) console.error('Loop step error:', err);
        accumulator = 0;
        break;
      }
      accumulator -= fixedDt;
    }

    const alpha = clamp(accumulator / fixedDt, 0, 1);
    try {
      render(alpha);
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) console.error('Loop render error:', err);
    }
    rafId = requestAnimationFrame(tick);
  }

  return {
    start() {
      if (running) return;
      running = true;
      lastTime = 0;
      accumulator = 0;
      rafId = requestAnimationFrame(tick);
    },
    stop() {
      running = false;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTime = 0;
      accumulator = 0;
    },
    isRunning() {
      return running;
    },
  };
}

// M14: Quick Emote Signals
export const EMOTE_ORDER = ['SPARK', 'HEART', 'NOTE'];
export const EMOTE_COOLDOWN_MS = 450;
export const EMOTE_META = {
  SPARK: { id: 'SPARK', glyph: '✦', color: '#FFE066' },
  HEART: { id: 'HEART', glyph: '♥', color: '#FF8FA3' },
  NOTE:  { id: 'NOTE',  glyph: '♪', color: '#7FC8F8' },
};

export function sanitizeEmoteId(id) {
  return (typeof id === 'string' && Object.prototype.hasOwnProperty.call(EMOTE_META, id)) ? id : null;
}

// M15: Ambient Co-op Emote Duet window
export const EMOTE_DUET_WINDOW_MS = 3000;

export function checkEmoteDuet(lastRemoteEmoteAt, nowMs, windowMs = EMOTE_DUET_WINDOW_MS) {
  if (!Number.isFinite(lastRemoteEmoteAt) || !Number.isFinite(nowMs)) return false;
  const elapsed = nowMs - lastRemoteEmoteAt;
  return elapsed >= 0 && elapsed <= windowMs;
}

// M16: Strict emote state gating (only allowed during PLAYING)
export function canEmitEmote(mode) {
  return mode === 'PLAYING';
}

export function addNovaCharge(state, amount = 0) {
  if (!state || !Number.isFinite(amount) || amount <= 0) return 0;
  if (state.novaState && state.novaState.phase !== 'IDLE') return state.novaCharge || 0;
  const max = CONSTANTS.NOVA_CHARGE_MAX || 100;
  state.novaCharge = Math.min(max, (state.novaCharge || 0) + amount);
  return state.novaCharge;
}

export function activateAuroraNova(state) {
  if (!state) return false;
  const max = CONSTANTS.NOVA_CHARGE_MAX || 100;
  if ((state.novaCharge || 0) < max) return false;
  if (state.novaState && state.novaState.phase !== 'IDLE') return false;
  state.novaCharge = 0;
  state.novaState = {
    phase: 'ANTICIPATION',
    timer: CONSTANTS.NOVA_DURATION || 6.0,
    duration: CONSTANTS.NOVA_DURATION || 6.0,
    timeScale: CONSTANTS.NOVA_ANTICIPATION_SCALE || 0.28,
    burstScore: 0,
  };
  return true;
}

export function stepAuroraNovaState(state, rawDt) {
  if (!state || !state.novaState || state.novaState.phase === 'IDLE') {
    return { timeScale: 1.0, phase: 'IDLE', ended: false, burstBonus: 0 };
  }
  const ns = state.novaState;
  const dt = Number.isFinite(rawDt) ? Math.max(0, Math.min(rawDt, 0.1)) : 0;
  ns.timer = Math.max(0, ns.timer - dt);
  const elapsed = ns.duration - ns.timer;
  const antic = CONSTANTS.NOVA_ANTICIPATION || 0.25;

  if (ns.timer <= 0) {
    const burstBonus = Math.round((ns.burstScore || 0) + 250);
    state.score = (state.score || 0) + burstBonus;
    if (state.score > (state.bestScore || 0)) state.bestScore = state.score;
    state.novaState = { phase: 'IDLE', timer: 0, duration: ns.duration, timeScale: 1.0, burstScore: 0 };
    return { timeScale: 1.0, phase: 'FINALE', ended: true, burstBonus };
  }

  if (elapsed < antic) {
    ns.phase = 'ANTICIPATION';
    ns.timeScale = CONSTANTS.NOVA_ANTICIPATION_SCALE || 0.28;
  } else {
    ns.phase = 'ACTIVE';
    ns.timeScale = CONSTANTS.NOVA_TIME_SCALE || 0.65;
  }
  return { timeScale: ns.timeScale, phase: ns.phase, ended: false, burstBonus: 0 };
}
