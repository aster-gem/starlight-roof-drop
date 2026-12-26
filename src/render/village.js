/**
 * src/render/village.js — Cozy Nordic houses (4 unmistakably distinct silhouettes),
 * brick-course chimneys drawn STRICTLY BEHIND pitched snow-capped roofs,
 * dynamic warm amber interior hearth flash on gift score,
 * fairy lights, icicles, crooked lantern posts, and diegetic catch-window lock glow.
 */

import { CONSTANTS, PALETTE, CHIMNEY_SPECS, clamp } from '../core.js';
import { drawHouseBody } from './buildings/house_body_assembly.js';
import { drawGouacheRoof, drawGouacheChimney, findSupportingHouse } from './buildings/roof_chimney_painter.js';
import { drawGlowSprite } from './textures/glow_atlas.js';

// ---------------------------------------------------------------------------
// PERF-T01: Offscreen Canvas LRU caches (DPR capped <= 1.5, Node-safe fallback)
// ---------------------------------------------------------------------------
export const VILLAGE_CACHE_MAX_DPR = 1.5;
const HOUSE_BODY_CACHE_CAP = 48;
const ROOF_CACHE_CAP = 48;
const CHIMNEY_CACHE_CAP = 64;
const MB_BYTES = 1024 * 1024;
export const HOUSE_BODY_CACHE_MAX_BYTES = 10 * MB_BYTES;
export const ROOF_CACHE_MAX_BYTES = 10 * MB_BYTES;
export const CHIMNEY_CACHE_MAX_BYTES = 6 * MB_BYTES;
export const VILLAGE_CACHE_TOTAL_MAX_BYTES =
  HOUSE_BODY_CACHE_MAX_BYTES + ROOF_CACHE_MAX_BYTES + CHIMNEY_CACHE_MAX_BYTES;
export const MAX_OFFSCREEN_BAKES_PER_FRAME = 1;

function estimateSurfaceBytes(entry) {
  if (!entry || typeof entry !== 'object') return 0;
  const c = entry.canvas;
  const w = Number.isFinite(c?.width) ? c.width : (Number.isFinite(entry.pxW) ? entry.pxW : 0);
  const h = Number.isFinite(c?.height) ? c.height : (Number.isFinite(entry.pxH) ? entry.pxH : 0);
  if (w > 0 && h > 0) return Math.ceil(w) * Math.ceil(h) * 4;
  return 0;
}

function releaseOffscreenSurface(entry) {
  const c = entry && entry.canvas;
  if (!c) return;
  try {
    c.width = 0;
    c.height = 0;
  } catch {
    // Ignore read-only surface mocks
  }
}

export function resolveVillageCacheDpr(rawDpr = null) {
  const srcDpr = (Number.isFinite(rawDpr) && rawDpr > 0)
    ? rawDpr
    : (typeof globalThis !== 'undefined' && Number.isFinite(globalThis.devicePixelRatio) && globalThis.devicePixelRatio > 0
      ? globalThis.devicePixelRatio
      : 1);
  const capped = Math.min(VILLAGE_CACHE_MAX_DPR, Math.max(1, srcDpr));
  return Math.round(capped * 4) / 4; // Discrete buckets: 1, 1.25, 1.5
}

export function createOffscreenLruCache(maxEntriesOrOpts = 48) {
  const isOpts = maxEntriesOrOpts && typeof maxEntriesOrOpts === 'object';
  const rawMaxEntries = isOpts ? maxEntriesOrOpts.maxEntries : maxEntriesOrOpts;
  const cap = Math.max(1, Math.floor(Number.isFinite(rawMaxEntries) ? rawMaxEntries : 48));
  const maxBytes = (isOpts && Number.isFinite(maxEntriesOrOpts.maxBytes) && maxEntriesOrOpts.maxBytes > 0)
    ? Math.floor(maxEntriesOrOpts.maxBytes)
    : Infinity;
  const getBytes = (isOpts && typeof maxEntriesOrOpts.getBytes === 'function')
    ? maxEntriesOrOpts.getBytes
    : estimateSurfaceBytes;
  const onEvict = (isOpts && typeof maxEntriesOrOpts.onEvict === 'function')
    ? maxEntriesOrOpts.onEvict
    : null;

  const map = new Map();
  let totalBytes = 0;
  let hits = 0;
  let misses = 0;
  let evictions = 0;

  function safeBytes(val) {
    const b = Number(getBytes(val));
    return Number.isFinite(b) && b > 0 ? Math.ceil(b) : 0;
  }

  function evictOldest() {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) return false;
    const oldRec = map.get(oldestKey);
    map.delete(oldestKey);
    totalBytes = Math.max(0, totalBytes - oldRec.bytes);
    evictions++;
    if (onEvict) onEvict(oldRec.val, oldestKey);
    return true;
  }

  return {
    get(key) {
      if (!map.has(key)) {
        misses++;
        return null;
      }
      hits++;
      const rec = map.get(key);
      map.delete(key);
      map.set(key, rec);
      return rec.val;
    },
    set(key, val) {
      const nextBytes = safeBytes(val);
      if (map.has(key)) {
        const prevRec = map.get(key);
        map.delete(key);
        totalBytes = Math.max(0, totalBytes - prevRec.bytes);
        if (onEvict && prevRec.val !== val) onEvict(prevRec.val, key);
      }
      if (Number.isFinite(maxBytes) && nextBytes > maxBytes) {
        if (onEvict) onEvict(val, key);
        return val;
      }
      while (map.size > 0 && (map.size >= cap || (Number.isFinite(maxBytes) && totalBytes + nextBytes > maxBytes))) {
        if (!evictOldest()) break;
      }
      map.set(key, { val, bytes: nextBytes });
      totalBytes += nextBytes;
      return val;
    },
    clear() {
      if (onEvict) {
        for (const [k, rec] of map.entries()) {
          onEvict(rec.val, k);
        }
      }
      map.clear();
      totalBytes = 0;
      hits = 0;
      misses = 0;
      evictions = 0;
    },
    stats() {
      return {
        size: map.size,
        maxEntries: cap,
        bytes: totalBytes,
        maxBytes: Number.isFinite(maxBytes) ? maxBytes : null,
        hits,
        misses,
        evictions,
      };
    },
  };
}

const houseBodyCache = createOffscreenLruCache({
  maxEntries: HOUSE_BODY_CACHE_CAP,
  maxBytes: HOUSE_BODY_CACHE_MAX_BYTES,
  getBytes: estimateSurfaceBytes,
  onEvict: releaseOffscreenSurface,
});
const roofCache = createOffscreenLruCache({
  maxEntries: ROOF_CACHE_CAP,
  maxBytes: ROOF_CACHE_MAX_BYTES,
  getBytes: estimateSurfaceBytes,
  onEvict: releaseOffscreenSurface,
});
const chimneyCache = createOffscreenLruCache({
  maxEntries: CHIMNEY_CACHE_CAP,
  maxBytes: CHIMNEY_CACHE_MAX_BYTES,
  getBytes: estimateSurfaceBytes,
  onEvict: releaseOffscreenSurface,
});

let cachedSnowbankGrads = null;
let cachedSnowbankGradKey = '';

// R7-W1-04: Per-context WeakMap cache for fixed local-origin gradients (zero per-frame allocations)
const ctxGradCache = new WeakMap();

function getCachedCtxGrad(ctx, key, factory) {
  if (!ctx || typeof ctx !== 'object') return null;
  let bucket = ctxGradCache.get(ctx);
  if (!bucket) {
    bucket = new Map();
    ctxGradCache.set(ctx, bucket);
  }
  if (bucket.has(key)) return bucket.get(key);
  const grad = factory(ctx);
  bucket.set(key, grad);
  return grad;
}

function getSnowbankGradients(ctx, viewW, worldBottomY) {
  const bandH = Math.max(80, worldBottomY - CONSTANTS.GROUND_Y + 40);
  const gY = CONSTANTS.GROUND_Y;
  const sY = CONSTANTS.SNOWBANK_Y;
  const key = `${Math.round(viewW)}x${Math.round(worldBottomY)}`;
  if (cachedSnowbankGrads && cachedSnowbankGradKey === key && cachedSnowbankGrads.ctx === ctx) {
    return cachedSnowbankGrads;
  }
  const sg = ctx.createLinearGradient(0, gY, 0, sY + 40);
  sg.addColorStop(0, PALETTE.snow);
  sg.addColorStop(0.58, '#E4ECF6');
  sg.addColorStop(1, '#CFDDEC');

  const driftGradA = ctx.createLinearGradient(0, gY + 4, 0, sY + 12);
  driftGradA.addColorStop(0, 'rgba(255, 255, 255, 0.52)');
  driftGradA.addColorStop(1, 'rgba(182, 202, 224, 0.24)');

  const driftGradB = ctx.createLinearGradient(0, gY + 18, 0, gY + bandH);
  driftGradB.addColorStop(0, 'rgba(186, 205, 226, 0.22)');
  driftGradB.addColorStop(0.45, 'rgba(166, 189, 214, 0.14)');
  driftGradB.addColorStop(1, 'rgba(148, 174, 204, 0.28)');

  cachedSnowbankGrads = { ctx, sg, driftGradA, driftGradB };
  cachedSnowbankGradKey = key;
  return cachedSnowbankGrads;
}

export function clearVillageCaches() {
  houseBodyCache.clear();
  roofCache.clear();
  chimneyCache.clear();
  cachedSnowbankGrads = null;
  cachedSnowbankGradKey = '';
}

export function getVillageCacheStats() {
  return {
    houseBody: houseBodyCache.stats(),
    roof: roofCache.stats(),
    chimney: chimneyCache.stats(),
  };
}

function createOffscreenSurface(cssW, cssH, dpr) {
  const w = Math.max(1, Math.ceil(cssW));
  const h = Math.max(1, Math.ceil(cssH));
  const pxW = Math.max(1, Math.ceil(w * dpr));
  const pxH = Math.max(1, Math.ceil(h * dpr));
  let canvas = null;
  if (typeof OffscreenCanvas === 'function') {
    try {
      canvas = new OffscreenCanvas(pxW, pxH);
    } catch {
      canvas = null;
    }
  }
  if (!canvas && typeof document !== 'undefined' && typeof document.createElement === 'function') {
    try {
      canvas = document.createElement('canvas');
      canvas.width = pxW;
      canvas.height = pxH;
    } catch {
      canvas = null;
    }
  }
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  const offCtx = canvas.getContext('2d');
  if (!offCtx) return null;
  if (typeof offCtx.setTransform === 'function') {
    offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  } else if (typeof offCtx.scale === 'function') {
    offCtx.scale(dpr, dpr);
  }
  return { canvas, ctx: offCtx, cssW: w, cssH: h, pxW, pxH };
}

function quantizeSnowTier(val) {
  const n = Number.isFinite(val) ? val : 0;
  return Math.round(n * 4);
}

export const FACADE_ARCHETYPES = Object.freeze([
  Object.freeze({ code: 'a0', wallStyle: 'stucco', doorSide: 'left', showWreath: true, showDownspout: true, showBeltBeam: true, shutters: false }),
  Object.freeze({ code: 'a1', wallStyle: 'plank', doorSide: 'center', showWreath: false, showDownspout: true, showBeltBeam: true, shutters: true }),
  Object.freeze({ code: 'a2', wallStyle: 'stone', doorSide: 'right', showWreath: true, showDownspout: false, showBeltBeam: false, shutters: true }),
  Object.freeze({ code: 'a3', wallStyle: 'mixed', doorSide: 'left', showWreath: true, showDownspout: true, showBeltBeam: false, shutters: false }),
]);

function hashFacadeSeed(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.abs(Math.floor(raw));
  }
  const str = String(raw ?? '');
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash * 31) + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

const STYLE_ARCHETYPE_OFFSET = {
  cottage: 0,
  chalet: 1,
  bellhouse: 2,
  dormer: 3,
};

export function resolveHouseFacadeArchetype(h) {
  const styleOffset = STYLE_ARCHETYPE_OFFSET[h?.style] ?? 0;
  const seedBase = (h?.id !== undefined && h?.id !== null && h?.id !== '') ? h.id : (h?.tone ?? 0);
  const idx = (hashFacadeSeed(seedBase) + styleOffset) % FACADE_ARCHETYPES.length;
  const preset = FACADE_ARCHETYPES[idx];
  return {
    ...preset,
    wallStyle: h?.wallStyle || preset.wallStyle,
  };
}

export function buildHouseBodyCacheKey(h, opts = {}) {
  const id = h?.id ?? Math.round(h?.x || 0);
  const w = Math.round(h?.w || 0);
  const wallH = Math.round(opts.wallH || 0);
  const wallStyle = opts.wallStyle || 'plank';
  const roofStyle = h?.style || 'cottage';
  const snowTier = quantizeSnowTier(opts.snowAmount ?? 0.72);
  const feverTier = opts.fever ? 1 : 0;
  const mobileTier = opts.isMobile ? 1 : 0;
  const dprTier = resolveVillageCacheDpr(opts.dpr);
  const num = h?.houseNumber ?? '';
  const archCode = opts.archetypeCode || resolveHouseFacadeArchetype(h).code;
  const winSig = Array.isArray(h?.windows)
    ? h.windows.map((win) => (win.lit ? '1' : '0')).join('')
    : '';
  return `hb|${id}|${w}x${wallH}|${wallStyle}|${roofStyle}|${archCode}|s${snowTier}|f${feverTier}|m${mobileTier}|d${dprTier}|${num}|${winSig}`;
}

export function buildRoofCacheKey(h, opts = {}) {
  const id = h?.id ?? Math.round(h?.x || 0);
  const w = Math.round(h?.w || 0);
  const rise = Math.round((h?.eaveY || 0) - (h?.peakY || 0));
  const roofStyle = h?.style || 'cottage';
  const snowTier = quantizeSnowTier(opts.snowcapBonus ?? 0);
  const bevelTier = quantizeSnowTier(opts.bevelOffset ?? 0);
  const mobileTier = opts.isMobile ? 1 : 0;
  const dprTier = resolveVillageCacheDpr(opts.dpr);
  return `rf|${id}|${w}x${rise}|${roofStyle}|s${snowTier}|b${bevelTier}|m${mobileTier}|d${dprTier}`;
}

export function buildChimneyCacheKey(ch, anchorHouse, opts = {}) {
  const id = ch?.id ?? Math.round(ch?.cx || 0);
  const type = ch?.type || 'STANDARD';
  const openW = Math.round(ch?.openW || 0);
  const outerW = Math.round(ch?.outerW || 64);
  const height = Math.round((ch?.baseY || 0) - (ch?.topY || 0));
  const resolved = ch?.resolved ? 1 : 0;
  const lidBroken = ch?.lidBroken ? 1 : 0;
  const roofStyle = anchorHouse?.style || 'none';
  const roofOffset = anchorHouse ? Math.round((ch?.cx || 0) - (anchorHouse?.x || 0)) : 0;
  const snowTier = quantizeSnowTier(opts.snowcapBonus ?? 0);
  const feverTier = opts.fever ? 1 : 0;
  const mobileTier = opts.isMobile ? 1 : 0;
  const dprTier = resolveVillageCacheDpr(opts.dpr);
  return `ch|${id}|${type}|${openW}x${outerW}x${height}|r${resolved}|l${lidBroken}|${roofStyle}@${roofOffset}|s${snowTier}|f${feverTier}|m${mobileTier}|d${dprTier}`;
}

/**
 * Pure helper computing gradual winter snow accumulation & icicle depth
 * as waveCycle rises during long or Endless runs.
 */
/**
 * Shared horizontal screen coordinate for the rare village landmark
 * (coastal lighthouse on even cycles, frozen pond on odd cycles).
 */
export function getFrozenPondX(viewW, camX) {
  const vw = Number.isFinite(viewW) && viewW > 0 ? viewW : 1280;
  const cx = Number.isFinite(camX) ? camX : 0;
  const span = Math.max(980, vw + 420);
  return vw + 180 - (((cx * 0.42) + 260) % span);
}

/**
 * Pure M19 helper: suppress foreground corner pine tip whenever the odd-cycle
 * frozen pond overlaps its horizontal zone so desktop framing stays spotless.
 */
export function shouldSkipCornerPine(pineX, pondX, isPondVisible = false, minGap = 176) {
  if (!isPondVisible) return false;
  if (!Number.isFinite(pineX) || !Number.isFinite(pondX)) return false;
  return Math.abs(pineX - pondX) < minGap;
}

/**
 * Pure M19 helper: detect when a falling gift or Aster's headlamp sweeps over
 * the odd-cycle frozen pond, gated by cooldownSec so audio never spams.
 */
export function checkPondSkim({
  pondX = -999,
  pondHalfW = 132,
  sleighScreenX = -999,
  gifts = [],
  camX = 0,
  nowSec = 0,
  lastSkimSec = -999,
  cooldownSec = 2.6,
  isPondVisible = false,
  groundY = CONSTANTS.GROUND_Y,
} = {}) {
  if (!isPondVisible) return { triggered: false, hitX: pondX, source: null };
  if (!Number.isFinite(nowSec) || nowSec - lastSkimSec < cooldownSec) {
    return { triggered: false, hitX: pondX, source: null };
  }
  if (Array.isArray(gifts)) {
    for (let i = 0; i < gifts.length; i++) {
      const g = gifts[i];
      if (!g || g.resolved) continue;
      const gx = g.x - camX;
      if (Math.abs(gx - pondX) <= pondHalfW && g.y >= groundY - 120) {
        return { triggered: true, hitX: gx, source: 'gift' };
      }
    }
  }
  const beamCenterX = sleighScreenX + 58;
  if (Number.isFinite(sleighScreenX) && Math.abs(beamCenterX - pondX) <= pondHalfW * 0.85) {
    return { triggered: true, hitX: beamCenterX, source: 'headlamp' };
  }
  return { triggered: false, hitX: pondX, source: null };
}

/**
 * Pure M20 helper: spawn 3 tiny upward-drifting ice-star sparkles when a dropped
 * gift (not just the headlamp sweep) triggers a frozen pond skim.
 */
export function createPondSkimSparkles(source, hitX, groundY = CONSTANTS.GROUND_Y) {
  if (source !== 'gift' || !Number.isFinite(hitX)) return [];
  const baseY = groundY + 18;
  return [
    { x: hitX - 10, y: baseY, vx: -12, vy: -34, size: 3.0, life: 1.05, maxLife: 1.05 },
    { x: hitX + 2, y: baseY - 3, vx: 4, vy: -44, size: 3.8, life: 1.15, maxLife: 1.15 },
    { x: hitX + 14, y: baseY + 1, vx: 14, vy: -30, size: 2.8, life: 0.95, maxLife: 0.95 },
  ];
}

/**
 * Pure M21 helper: cozy musicbox beat-synced radial hearth glow pulse
 * active during CHIMNEY_RUSH or STARLIGHT_FEVER (damped under reduced motion).
 */
export function computeHearthBeatPulse(timeSec = 0, active = false, reduced = false) {
  if (!active || !Number.isFinite(timeSec)) return 0;
  if (reduced) return 0.32;
  // ~125 BPM warm musicbox pulse (2.083 Hz)
  const phase = timeSec * Math.PI * 2 * 1.04;
  const beat = Math.pow(0.5 + 0.5 * Math.sin(phase), 1.6);
  return Number((0.22 + beat * 0.78).toFixed(3));
}

export function computeWinterDepth(waveCycle = 0) {
  const c = Number.isFinite(waveCycle) ? Math.max(0, waveCycle) : 0;
  const t = clamp(c / 6, 0, 1);
  return {
    snowcapBonus: Number((t * 5.2).toFixed(3)),
    bevelOffset: Number((t * 3.0).toFixed(3)),
    icicleScale: Number((1 + t * 0.65).toFixed(3)),
    extraIcicles: Math.min(3, Math.floor(c * 0.75)),
    glintAmp: Number((0.25 + t * 0.55).toFixed(3)),
  };
}

/**
 * BAL-02: Pure helper guaranteeing chimney openings stay >= 85% clear of chalet ridges.
 */
export function ensureChimneyClearance(house, chimney) {
  if (!house || !chimney) return false;
  if (house.style !== 'chalet') return true;
  const peakX = house.x + house.w * 0.5;
  const outerW = chimney.outerW || 88;
  const minClearY = house.peakY - 14;
  const horizClear = Math.abs(chimney.cx - peakX) >= outerW * 0.55;
  if (chimney.topY > minClearY && !horizClear) {
    chimney.topY = minClearY;
    return false;
  }
  return true;
}

function drawSingleChimney(ctx, c, camX, state, prediction, fx = null) {
  const cx = c.cx - camX;
  if (cx + c.outerW < -100 || cx - c.outerW > state.viewW + 100) return;

  ctx.save();

  const isChargingHeavy = state.inputState.holding && (state.inputState.forgeReady || state.inputState.holdTime >= CONSTANTS.FORGE_MIN_HOLD);
  const isTargeted = prediction && prediction.hitChimneyId === c.id && !c.resolved;
  const isPerfectAim = prediction && prediction.isPerfectZone;

  const spec = CHIMNEY_SPECS[c.type];
  const bounceY = c.bounceTimer > 0 ? Math.sin(c.bounceTimer * 35) * 4 : 0;
  const topY = c.topY + bounceY;
  const shaftW = c.openW + 10;
  const shaftH = Math.max(24, c.baseY - topY);

  // Brick shaft (drawn behind roof!)
  ctx.fillStyle = c.resolved ? '#2E3A4F' : spec.color;
  ctx.fillRect(cx - shaftW * 0.5, topY + 10, shaftW, shaftH);

  // Side shading + subtle brick courses
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(cx + shaftW * 0.22, topY + 10, shaftW * 0.28, shaftH);
  ctx.strokeStyle = 'rgba(238,244,250,0.09)';
  ctx.lineWidth = 1;
  for (let by = topY + 20; by < topY + shaftH - 4; by += 11) {
    ctx.beginPath();
    ctx.moveTo(cx - shaftW * 0.5 + 3, by);
    ctx.lineTo(cx + shaftW * 0.5 - 3, by);
    ctx.stroke();
  }

  // Distinct rim silhouettes per chimney type (zero text needed!)
  if (c.type === 'GOLDEN_WISH') {
    ctx.fillStyle = '#D9A726';
    ctx.fillRect(cx - c.outerW * 0.5, topY, c.outerW, 13);
    ctx.fillStyle = PALETTE.starGold;
    ctx.fillRect(cx - c.outerW * 0.5 - 4, topY + 3, c.outerW + 8, 5);
    if (!c.resolved) {
      const isClosingSoon = Boolean(c.auroraOpened && c.auroraTimer > 0 && c.auroraTimer <= 1.0);
      if (isClosingSoon) {
        const blink = Math.sin(c.urgencyPhase * 5.2) > 0;
        const rimWarn = blink ? PALETTE.closedLidRim : PALETTE.starGold;
        const frac = clamp(c.auroraTimer, 0, 1);
        ctx.fillStyle = rimWarn;
        ctx.fillRect(cx - c.outerW * 0.5 - 4, topY + 3, c.outerW + 8, 5);
        ctx.save();
        ctx.strokeStyle = rimWarn;
        
        /* gouache: replaced shadowBlur with soft glow sprite */
        ctx.globalAlpha = 0.88;
        ctx.lineWidth = 2.8;
        const rr = c.openW * (0.34 + frac * 0.42);
        const ry = 5 + frac * 8;
        ctx.beginPath();
        ctx.ellipse(cx, topY + 1, rr, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else {
        const pulse = 0.5 + 0.5 * Math.sin(c.urgencyPhase);
        ctx.save();
        ctx.strokeStyle = PALETTE.starGold;
        ctx.globalAlpha = 0.35 + pulse * 0.5;
        ctx.lineWidth = 2.5;
        const rr = c.openW * (0.48 + (1 - pulse) * 0.30);
        ctx.beginPath();
        ctx.ellipse(cx, topY + 1, rr, 9 + (1 - pulse) * 5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  } else if (c.type === 'WIDE') {
    ctx.fillStyle = '#2B4E5C';
    ctx.fillRect(cx - c.outerW * 0.5, topY, c.outerW, 13);
    ctx.fillStyle = PALETTE.snow;
    ctx.beginPath();
    ctx.roundRect(cx - c.outerW * 0.5 - 2, topY - 2, c.outerW + 4, 6, 3);
    ctx.fill();
  } else if (c.type === 'ICE_SEALED' && !c.lidBroken) {
    // Distinct translucent ice-crystal pointed cap (mistake-proof vs iron CLOSED_LID)
    ctx.save();
    ctx.fillStyle = '#3C5E73';
    ctx.fillRect(cx - c.outerW * 0.5, topY + 4, c.outerW, 11);
    ctx.translate(cx, topY);
    const iceGrad = getCachedCtxGrad(ctx, 'ice_sealed', (gCtx) => {
      const g = gCtx.createLinearGradient(0, -22, 0, 6);
      g.addColorStop(0, 'rgba(218, 248, 255, 0.94)');
      g.addColorStop(0.55, 'rgba(130, 214, 224, 0.80)');
      g.addColorStop(1, 'rgba(92, 166, 188, 0.88)');
      return g;
    });
    ctx.fillStyle = iceGrad;
    ctx.beginPath();
    ctx.moveTo(-c.outerW * 0.5 - 3, 6);
    ctx.lineTo(-c.outerW * 0.24, -12);
    ctx.lineTo(0, -24);
    ctx.lineTo(c.outerW * 0.24, -10);
    ctx.lineTo(c.outerW * 0.5 + 3, 6);
    ctx.closePath();
    ctx.fill();
    // Crisp sunlit ice facet highlight
    ctx.strokeStyle = isChargingHeavy ? PALETTE.starGold : '#EAFBFF';
    ctx.lineWidth = isChargingHeavy ? 2.6 : 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(-4, 4);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  } else if (c.type === 'CLOSED_LID' && !c.lidBroken) {
    ctx.fillStyle = PALETTE.closedLidIron;
    ctx.fillRect(cx - c.outerW * 0.5, topY + 4, c.outerW, 11);
    ctx.fillStyle = '#5A677C';
    ctx.beginPath();
    ctx.moveTo(cx - c.outerW * 0.5 - 3, topY + 5);
    ctx.lineTo(cx - c.outerW * 0.32, topY - 9);
    ctx.lineTo(cx + c.outerW * 0.32, topY - 9);
    ctx.lineTo(cx + c.outerW * 0.5 + 3, topY + 5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = isChargingHeavy ? PALETTE.starGold : PALETTE.closedLidRim;
    ctx.lineWidth = isChargingHeavy ? 3.5 : 2.2;
    ctx.strokeRect(cx - c.outerW * 0.5, topY - 4, c.outerW, 10);
    if (isChargingHeavy) {
      ctx.strokeStyle = '#FFF3B0';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx - 10, topY - 8);
      ctx.lineTo(cx - 2, topY + 1);
      ctx.lineTo(cx + 9, topY - 5);
      ctx.stroke();
    }
  } else {
    const puff = c.glowTimer > 0 ? Math.sin(clamp(c.glowTimer / 0.65, 0, 1) * Math.PI) * 2.5 : 0;
    ctx.fillStyle = '#5B6D8C';
    ctx.fillRect(cx - c.outerW * 0.5, topY, c.outerW, 12);
    ctx.fillStyle = PALETTE.snow;
    ctx.beginPath();
    ctx.roundRect(cx - c.outerW * 0.5 - 1 - puff * 0.5, topY - 2 - puff * 0.4, c.outerW + 2 + puff, 5 + puff * 0.6, 2.5);
    ctx.fill();
  }

  // Dark flue interior
  if (!(c.type === 'CLOSED_LID' && !c.lidBroken)) {
    ctx.fillStyle = '#0B1020';
    ctx.fillRect(cx - c.openW * 0.44, topY + 2, c.openW * 0.88, 6);
  }

  // M21: Cozy musicbox beat-synced hearth glow pulse during CHIMNEY_RUSH or Fever
  const hearthActive = Boolean(!c.resolved && (state.feverActive || (state.weatherEvent && state.weatherEvent.id === 'CHIMNEY_RUSH')));
  if (hearthActive && !(c.type === 'CLOSED_LID' && !c.lidBroken)) {
    const reduced = Boolean(fx && typeof fx.isReducedMotion === 'function' && fx.isReducedMotion());
    const tBeat = (state.elapsedSec || 0) + (state.titleTime || 0) + c.cx * 0.002;
    const hPulse = computeHearthBeatPulse(tBeat, true, reduced);
    if (hPulse > 0) {
      const hr = c.outerW * (0.72 + hPulse * 0.34);
      drawGlowSprite(ctx, 'warm_gold', cx, topY + 2, hr, 0.40 * hPulse, { compositeOperation: 'source-over' });
    }
  }

  // Persistent pulsing golden rim glow while CHIMNEY_RUSH goldenChainTimer is active
  if (c.goldenChainTimer > 0 && !c.resolved) {
    const tPulse = 0.55 + 0.45 * Math.sin((state.elapsedSec || 0) * 7.5 + c.cx * 0.03);
    const chNorm = clamp(c.goldenChainTimer / 4.5, 0.25, 1);
    ctx.save();
    const rChain = c.outerW * 0.92 + tPulse * 4;
    drawGlowSprite(ctx, 'warm_gold', cx, topY + 2, rChain, 0.52 * chNorm * (0.75 + 0.25 * tPulse), { compositeOperation: 'source-over' });

    
    /* gouache: replaced shadowBlur with soft glow sprite */
    ctx.strokeStyle = `rgba(255, 232, 130, ${(0.68 + 0.28 * tPulse).toFixed(3)})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(cx - c.outerW * 0.5 - 3, topY - 3, c.outerW + 6, 11, 3);
    ctx.stroke();
    ctx.restore();
  }

  // Dynamic warm amber interior hearth flash + rising flue glow when gift scores!
  if (c.glowTimer > 0) {
    const gNorm = clamp(c.glowTimer / 0.65, 0, 1);
    ctx.save();
    // Smooth circular radial amber hearth bloom fading cleanly to alpha = 0 at rim
    const rOuter = c.outerW * 0.95;
    drawGlowSprite(ctx, 'amber', cx, topY + 2, rOuter, gNorm * 0.88, { compositeOperation: 'source-over' });

    // Warm interior hearth lip inside flue opening
    if (!(c.type === 'CLOSED_LID' && !c.lidBroken)) {
      ctx.globalAlpha = gNorm * 0.95;
      ctx.fillStyle = c.type === 'GOLDEN_WISH' ? '#FFE57F' : '#FFB85C';
      ctx.fillRect(cx - c.openW * 0.42, topY + 2, c.openW * 0.84, 5);
    }

    // Crisp rim accent glow
    ctx.globalAlpha = gNorm * 0.55;
    ctx.fillStyle = c.type === 'GOLDEN_WISH' ? PALETTE.starGold : PALETTE.amberWindow;
    ctx.fillRect(cx - c.outerW * 0.5 - 3, topY - 4, c.outerW + 6, 14);
    ctx.restore();
  }

  if (isTargeted) {
    const glowColor = c.type === 'CLOSED_LID' && !c.lidBroken
      ? (isChargingHeavy ? PALETTE.starGold : PALETTE.closedLidRim)
      : (isPerfectAim ? PALETTE.starGold : PALETTE.auroraMint);
    const halfW = c.openW * 0.5 + c.rimForgiveness + 4;
    ctx.save();
    
    /* gouache: replaced shadowBlur with soft glow sprite */
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = isPerfectAim ? 4.2 : 3.2;
    ctx.beginPath();
    ctx.roundRect(cx - halfW, topY - 5, halfW * 2, 16, 6);
    ctx.stroke();

    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx - halfW - 6, topY + 4);
    ctx.lineTo(cx - halfW - 6, topY - 11);
    ctx.lineTo(cx - halfW + 5, topY - 11);
    ctx.moveTo(cx + halfW + 6, topY + 4);
    ctx.lineTo(cx + halfW + 6, topY - 11);
    ctx.lineTo(cx + halfW - 5, topY - 11);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawChimneyLockOverlay(ctx, c, camX, state, prediction) {
  // M27: Hide chimney lock-on ring if occluded behind the Midnight Belltower Boss
  if (state && state.belltower && state.belltower.active) {
    if (Math.abs(c.cx - state.belltower.worldX) < 136) return;
  }
  const cx = c.cx - camX;
  const bounceY = c.bounceTimer > 0 ? Math.sin(c.bounceTimer * 35) * 4 : 0;
  const topY = c.topY + bounceY;
  const isChargingHeavy = state.inputState.holding && (state.inputState.forgeReady || state.inputState.holdTime >= CONSTANTS.FORGE_MIN_HOLD);
  const isPerfectAim = prediction && prediction.isPerfectZone;
  const glowColor = c.type === 'CLOSED_LID' && !c.lidBroken
    ? (isChargingHeavy ? PALETTE.starGold : PALETTE.closedLidRim)
    : (isPerfectAim ? PALETTE.starGold : PALETTE.auroraMint);
  const halfW = c.openW * 0.5 + c.rimForgiveness + 4;
  ctx.save();
  
  /* gouache: replaced shadowBlur with soft glow sprite */
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = isPerfectAim ? 4.2 : 3.2;
  ctx.beginPath();
  ctx.roundRect(cx - halfW, topY - 5, halfW * 2, 16, 6);
  ctx.stroke();

  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx - halfW - 6, topY + 4);
  ctx.lineTo(cx - halfW - 6, topY - 11);
  ctx.lineTo(cx - halfW + 5, topY - 11);
  ctx.moveTo(cx + halfW + 6, topY + 4);
  ctx.lineTo(cx + halfW + 6, topY - 11);
  ctx.lineTo(cx + halfW - 5, topY - 11);
  ctx.stroke();
  ctx.restore();
}

function drawWindow(ctx, x, y, w, h, lit, fever, arch, shutters = false) {
  // Optional warm timber cottage shutters
  if (shutters) {
    const sw = 6;
    ctx.fillStyle = lit || fever ? '#5B3A32' : '#2E2942';
    ctx.fillRect(x - sw - 2, y + 1, sw, h - 1);
    ctx.fillRect(x + w + 2, y + 1, sw, h - 1);
    ctx.strokeStyle = lit || fever ? 'rgba(255, 198, 122, 0.35)' : 'rgba(238,244,250,0.12)';
    ctx.lineWidth = 1;
    for (let sy = y + 5; sy < y + h - 2; sy += 5) {
      ctx.beginPath();
      ctx.moveTo(x - sw - 1, sy);
      ctx.lineTo(x - 3, sy);
      ctx.moveTo(x + w + 3, sy);
      ctx.lineTo(x + w + sw + 1, sy);
      ctx.stroke();
    }
  }

  ctx.save();
  const glowing = lit || fever;
  if (glowing) {
    
    /* gouache: replaced shadowBlur with soft glow sprite */
  }
  ctx.fillStyle = glowing ? (fever ? '#FFE57F' : '#FFB85C') : '#34415A';
  ctx.beginPath();
  if (arch) {
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + w * 0.45);
    ctx.arc(x + w * 0.5, y + w * 0.45, w * 0.5, Math.PI, 0);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  } else {
    ctx.roundRect(x, y, w, h, 2);
  }
  ctx.fill();
  ctx.restore();

  // Mullion crossbars
  ctx.strokeStyle = '#3A324C';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.5, y + 1);
  ctx.lineTo(x + w * 0.5, y + h);
  ctx.moveTo(x + 1, y + h * 0.54);
  ctx.lineTo(x + w - 1, y + h * 0.54);
  ctx.stroke();

  // Cozy snow sill
  ctx.fillStyle = PALETTE.snow;
  ctx.fillRect(x - 2, y + h - 1, w + 4, 3);
}

function drawRoundWindow(ctx, cx, cy, r, lit, fever) {
  ctx.save();
  const glowing = lit || fever;
  if (glowing) {
    
    /* gouache: replaced shadowBlur with soft glow sprite */
  }
  ctx.fillStyle = glowing ? (fever ? '#FFE57F' : '#FFC06B') : '#34415A';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Timber frame & cross mullions
  ctx.strokeStyle = '#3A324C';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.moveTo(cx - r, cy);
  ctx.lineTo(cx + r, cy);
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx, cy + r);
  ctx.stroke();

  // Rim snow highlight at bottom arc
  ctx.strokeStyle = PALETTE.snow;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, r + 1.5, Math.PI * 0.22, Math.PI * 0.78);
  ctx.stroke();
}

function drawLanternPost(ctx, px, groundY, leanDir, fever) {
  const topX = px + leanDir * 6;
  const topY = groundY - 46;
  const hookX = topX + leanDir * 10;
  const hookY = topY + 2;

  ctx.save();
  // Crooked iron/timber post
  ctx.strokeStyle = '#3A324C';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px, groundY + 2);
  ctx.quadraticCurveTo(px - leanDir * 2, groundY - 24, topX, topY);
  ctx.lineTo(hookX, hookY);
  ctx.stroke();

  // Warm ambient glow halo
  const lanternX = hookX;
  const lanternY = hookY + 7;
  ctx.save();
  ctx.translate(lanternX, lanternY);
  const glowKey = fever ? 'lantern_post_fever' : 'lantern_post_norm';
  const glow = getCachedCtxGrad(ctx, glowKey, (gCtx) => {
    const g = gCtx.createRadialGradient(0, 0, 2, 0, 0, 28);
    g.addColorStop(0, fever ? 'rgba(255, 232, 125, 0.72)' : 'rgba(255, 196, 102, 0.56)');
    g.addColorStop(1, 'rgba(255, 184, 92, 0)');
    return g;
  });
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Tiny hanging lantern glass + cap
  ctx.fillStyle = fever ? '#FFE57F' : '#FFC466';
  ctx.beginPath();
  ctx.roundRect(lanternX - 3.5, lanternY - 4, 7, 9, 1.5);
  ctx.fill();
  ctx.fillStyle = '#3A324C';
  ctx.fillRect(lanternX - 5, lanternY - 6, 10, 2.5);
  ctx.restore();
}

function drawBellhouseSteeple(ctx, h, camX, fever) {
  const tx = (h.towerX ?? (h.x + h.w * 0.5)) - camX;
  const tw = Number.isFinite(h.towerW) && h.towerW > 0 ? h.towerW : 36; // Tall narrow Nordic tower silhouette
  const halfTw = tw * 0.5;
  const baseY = h.peakY + 24;
  const eaveY = h.peakY - Math.round((h.towerRise || 52) * 0.36);
  const spireTipY = h.spirePeakY ?? (h.peakY - 54);

  // Narrow tower shaft
  ctx.fillStyle = '#25304A';
  ctx.fillRect(tx - halfTw, eaveY, tw, Math.max(12, baseY - eaveY));

  // Subtle vertical corner trim
  ctx.strokeStyle = 'rgba(238, 244, 250, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(tx - halfTw + 1, eaveY, tw - 2, Math.max(12, baseY - eaveY));

  // Belfry arched opening
  const belfryW = Math.round(tw * 0.45);
  const belfryH = 22;
  const belfryY = eaveY + 6;
  ctx.save();
  ctx.fillStyle = fever ? 'rgba(255, 229, 127, 0.25)' : '#23203A';
  ctx.beginPath();
  ctx.moveTo(tx - belfryW * 0.5, belfryY + belfryH);
  ctx.lineTo(tx - belfryW * 0.5, belfryY + belfryW * 0.45);
  ctx.arc(tx, belfryY + belfryW * 0.45, belfryW * 0.5, Math.PI, 0);
  ctx.lineTo(tx + belfryW * 0.5, belfryY + belfryH);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Tiny brass belfry bell silhouette
  ctx.save();
  ctx.fillStyle = PALETTE.starGold;
  
  /* gouache: replaced shadowBlur with soft glow sprite */
  ctx.beginPath();
  ctx.moveTo(tx - 5.5, belfryY + belfryH - 5);
  ctx.quadraticCurveTo(tx - 4.5, belfryY + 6, tx, belfryY + 6);
  ctx.quadraticCurveTo(tx + 4.5, belfryY + 6, tx + 5.5, belfryY + belfryH - 5);
  ctx.lineTo(tx + 7, belfryY + belfryH - 3);
  ctx.lineTo(tx - 7, belfryY + belfryH - 3);
  ctx.closePath();
  ctx.fill();
  // Clapper dot
  ctx.fillStyle = '#FFEAB0';
  ctx.beginPath();
  ctx.arc(tx, belfryY + belfryH - 2, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Steep narrow spire roof rising high above ridge
  ctx.fillStyle = '#25233F';
  ctx.beginPath();
  ctx.moveTo(tx - halfTw - 6, eaveY + 3);
  ctx.lineTo(tx, spireTipY);
  ctx.lineTo(tx + halfTw + 6, eaveY + 3);
  ctx.closePath();
  ctx.fill();

  // Plush snow cap on steeple
  ctx.strokeStyle = PALETTE.snow;
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(tx - halfTw - 6, eaveY + 2);
  ctx.lineTo(tx, spireTipY);
  ctx.lineTo(tx + halfTw + 6, eaveY + 2);
  ctx.stroke();

  // Warm tiny spire window
  const spireWinY = (spireTipY + eaveY) * 0.5 + 4;
  if (eaveY - spireTipY > 22) {
    drawWindow(ctx, tx - 4.5, spireWinY - 4, 9, 12, true, fever, true, false);
  }

  // Delicate brass finial star tip
  ctx.save();
  ctx.strokeStyle = PALETTE.starGold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(tx, spireTipY - 2);
  ctx.lineTo(tx, spireTipY - 12);
  ctx.moveTo(tx - 4.5, spireTipY - 8);
  ctx.lineTo(tx + 4.5, spireTipY - 8);
  ctx.stroke();
  ctx.restore();
}

export function resolveRoofStarFinial(h, prevHadFinial = false) {
  if (!h || prevHadFinial) return { draw: false, size: 0 };
  if (h.style === 'bellhouse') return { draw: false, size: 0 };
  const seedBase = (h.id !== undefined && h.id !== null && h.id !== '')
    ? h.id
    : Math.round(h.x || 0);
  let hash = hashFacadeSeed(seedBase) | 0;
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  hash = (hash ^ (hash >>> 16)) >>> 0;
  // Markov-adjusted threshold (~0.48 -> ~32.4% steady-state non-consecutive density)
  if ((hash % 100) >= 48) return { draw: false, size: 0 };
  const size = Number((4.5 + (((hash >>> 4) % 11) * 0.1)).toFixed(1));
  return { draw: true, size };
}

function drawRoofStarFinial(ctx, peakX, peakY, size = 5.0, stemH = 9.5) {
  const tipY = peakY - size - 9.5;
  const starY = stemH === 9.5 ? tipY : (peakY - size - stemH);
  const waist = size * 0.24;
  ctx.save();
  ctx.fillStyle = PALETTE.starGold;
  ctx.strokeStyle = '#2F3658';
  ctx.lineWidth = 1.1;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(peakX - 0.9, peakY - 1);
  ctx.lineTo(peakX + 0.9, peakY - 1);
  ctx.lineTo(peakX + 0.9, starY + size * 0.55);
  ctx.lineTo(peakX - 0.9, starY + size * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(peakX, starY - size);
  ctx.quadraticCurveTo(peakX + waist, starY - waist, peakX + size, starY);
  ctx.quadraticCurveTo(peakX + waist, starY + waist, peakX, starY + size);
  ctx.quadraticCurveTo(peakX - waist, starY + waist, peakX - size, starY);
  ctx.quadraticCurveTo(peakX - waist, starY - waist, peakX, starY - size);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // R5-T01: Warm cream core highlight (#FFF6D6, distinct from fairy-light #FFF7DC)
  ctx.fillStyle = '#FFF6D6';
  ctx.beginPath();
  ctx.arc(peakX, starY, 1.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSingleHouse(ctx, h, camX, state, fx = null, prevHadFinial = false, houseChimney = null, bakeBudget = null) {
  const hx = h.x - camX;
  if (hx + h.w < -100 || hx > state.viewW + 100) return resolveRoofStarFinial(h, prevHadFinial).draw;

  ctx.save();
  const tones = ['#232C44', '#2A344D', '#21293E'];
  const fever = state.feverActive;
  const peakX = hx + h.w * 0.5;
  const overhang = h.style === 'chalet' ? 18 : (h.style === 'cottage' ? 14 : 12);

  // Bellhouse tall steeple tower drawn behind main eave rim but above main ridge
  if (h.style === 'bellhouse') {
    drawBellhouseSteeple(ctx, h, camX, fever);
  }

  // Main timber siding (kept as safe fallback behind HB-17 assembly)
  const toneIdx = Number.isFinite(h.tone) ? Math.abs(Math.floor(h.tone)) : 0;
  const wallH = h.baseY - h.eaveY + 12;
  ctx.fillStyle = tones[toneIdx % tones.length];
  ctx.fillRect(hx, h.eaveY, h.w, wallH);

  // HB-17: 35-part atomic House Body Assembly with 4 deterministic facade archetypes
  const facadeArch = resolveHouseFacadeArchetype(h);
  const mappedWallStyle = facadeArch.wallStyle;
  const screenWindows = Array.isArray(h.windows)
    ? h.windows.map((w) => ({
      ...w,
      x: w.x - camX,
      shutters: w.shutters !== undefined ? w.shutters : facadeArch.shutters,
    }))
    : undefined;
  const isMobileView = Boolean(state.isMobile || (state.viewW && state.viewW < 640));
  const snowAmount = Math.min(1, 0.72 + (state.waveCycle || 0) * 0.08);
  const cacheDpr = resolveVillageCacheDpr(state.dpr);
  const bodyKey = buildHouseBodyCacheKey(h, {
    wallStyle: mappedWallStyle,
    archetypeCode: facadeArch.code,
    wallH,
    fever,
    isMobile: isMobileView,
    snowAmount,
    dpr: cacheDpr,
  });
  let bodyRendered = false;
  const cachedBody = houseBodyCache.get(bodyKey);
  if (cachedBody && typeof ctx.drawImage === 'function') {
    ctx.drawImage(cachedBody.canvas, hx - cachedBody.padX, h.eaveY - cachedBody.padTop, cachedBody.cssW, cachedBody.cssH);
    bodyRendered = true;
  } else {
    const padX = 28;
    const padTop = 20;
    const padBottom = 24;
    const localWindows = Array.isArray(h.windows)
      ? h.windows.map((w) => ({
        ...w,
        x: (w.x - h.x) + padX,
        y: (w.y - h.eaveY) + padTop,
        shutters: w.shutters !== undefined ? w.shutters : facadeArch.shutters,
      }))
      : undefined;
    const canBakeBody = !bakeBudget || bakeBudget.remaining > 0;
    const surface = canBakeBody && typeof ctx.drawImage === 'function'
      ? createOffscreenSurface(h.w + padX * 2, wallH + padTop + padBottom, cacheDpr)
      : null;
    if (surface) {
      if (bakeBudget) bakeBudget.remaining--;
      try {
        const res = drawHouseBody(surface.ctx, {
          x: padX,
          y: padTop,
          w: h.w,
          h: wallH,
          seed: h.id ?? (Math.round(h.x) * 31 + toneIdx),
          wallStyle: mappedWallStyle,
          doorSide: facadeArch.doorSide,
          showWreath: facadeArch.showWreath,
          showDownspout: facadeArch.showDownspout,
          showBeltBeam: facadeArch.showBeltBeam,
          showPeelPatches: false,
          houseNumber: h.houseNumber,
          windows: localWindows,
        }, {
          fever,
          isMobile: isMobileView,
          snowAmount,
        });
        if (res && Array.isArray(res.partsCalled) && res.partsCalled.length > 0) {
          const entry = { canvas: surface.canvas, padX, padTop, cssW: surface.cssW, cssH: surface.cssH };
          houseBodyCache.set(bodyKey, entry);
          ctx.drawImage(entry.canvas, hx - padX, h.eaveY - padTop, entry.cssW, entry.cssH);
          bodyRendered = true;
        }
      } catch {
        bodyRendered = false;
      }
    }
    if (!bodyRendered) {
      ctx.save();
      try {
        const res = drawHouseBody(ctx, {
          x: hx,
          y: h.eaveY,
          w: h.w,
          h: wallH,
          seed: h.id ?? (Math.round(h.x) * 31 + toneIdx),
          wallStyle: mappedWallStyle,
          doorSide: facadeArch.doorSide,
          showWreath: facadeArch.showWreath,
          showDownspout: facadeArch.showDownspout,
          showBeltBeam: facadeArch.showBeltBeam,
          showPeelPatches: false,
          houseNumber: h.houseNumber,
          windows: screenWindows,
        }, {
          fever,
          isMobile: isMobileView,
          snowAmount,
        });
        bodyRendered = Boolean(res && Array.isArray(res.partsCalled) && res.partsCalled.length > 0);
      } catch {
        bodyRendered = false;
      } finally {
        ctx.restore();
      }
    }
  }

  if (!bodyRendered) {
    // Subtle vertical Nordic board texture fallback
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    for (let bx = hx + 14; bx < hx + h.w - 6; bx += 16) {
      ctx.beginPath();
      ctx.moveTo(bx, h.eaveY + 4);
      ctx.lineTo(bx, h.baseY);
      ctx.stroke();
    }
  }

  // M31: Compute winter depth before roof painting so snow cap & shingles match HB-17
  const wd = computeWinterDepth(state.waveCycle || 0);
  const roofKey = buildRoofCacheKey(h, {
    isMobile: isMobileView,
    snowcapBonus: wd.snowcapBonus,
    bevelOffset: wd.bevelOffset,
    dpr: cacheDpr,
  });
  let roofPainted = false;
  const cachedRoof = roofCache.get(roofKey);
  if (cachedRoof && typeof ctx.drawImage === 'function') {
    ctx.drawImage(cachedRoof.canvas, hx - cachedRoof.padX, h.peakY - cachedRoof.padTop, cachedRoof.cssW, cachedRoof.cssH);
    roofPainted = true;
  } else {
    const rPadX = Math.max(36, overhang + 18);
    const rPadTop = 28;
    const rPadBottom = 32;
    const roofRise = Math.max(12, h.eaveY - h.peakY);
    const canBakeRoof = !bakeBudget || bakeBudget.remaining > 0;
    const surface = canBakeRoof && typeof ctx.drawImage === 'function'
      ? createOffscreenSurface(h.w + rPadX * 2, roofRise + rPadTop + rPadBottom, cacheDpr)
      : null;
    if (surface) {
      if (bakeBudget) bakeBudget.remaining--;
      try {
        const localHouse = {
          ...h,
          x: rPadX,
          peakY: rPadTop,
          eaveY: rPadTop + roofRise,
          baseY: rPadTop + (h.baseY - h.peakY),
        };
        const rr = drawGouacheRoof(surface.ctx, localHouse, 0, {
          isMobile: isMobileView,
          snowcapBonus: wd.snowcapBonus,
          bevelOffset: wd.bevelOffset,
        });
        if (rr && rr.ok) {
          const entry = { canvas: surface.canvas, padX: rPadX, padTop: rPadTop, cssW: surface.cssW, cssH: surface.cssH };
          roofCache.set(roofKey, entry);
          ctx.drawImage(entry.canvas, hx - rPadX, h.peakY - rPadTop, entry.cssW, entry.cssH);
          roofPainted = true;
        }
      } catch {
        roofPainted = false;
      }
    }
    if (!roofPainted) {
      ctx.save();
      try {
        const rr = drawGouacheRoof(ctx, h, camX, {
          isMobile: isMobileView,
          snowcapBonus: wd.snowcapBonus,
          bevelOffset: wd.bevelOffset,
        });
        roofPainted = Boolean(rr && rr.ok);
      } catch {
        roofPainted = false;
      } finally {
        ctx.restore();
      }
    }
  }
  if (!roofPainted) {
    ctx.fillStyle = h.style === 'chalet' ? '#161D31' : '#182034';
    ctx.beginPath();
    ctx.moveTo(hx - overhang, h.eaveY + (h.style === 'chalet' ? 12 : 4));
    ctx.lineTo(peakX, h.peakY - 2);
    ctx.lineTo(hx + h.w + overhang, h.eaveY + (h.style === 'chalet' ? 12 : 4));
    ctx.closePath();
    ctx.fill();
  }

  // R4-T04 / R7-W1-04: Sparse non-consecutive brass concave 4-point star finial (shifts to clear slope if chimney blocks ridge)
  const finial = resolveRoofStarFinial(h, prevHadFinial);
  if (finial.draw) {
    const chScreenX = houseChimney ? ((houseChimney.cx || 0) - camX) : NaN;
    const blocked = Boolean(
      houseChimney && Math.abs(chScreenX - peakX) < (houseChimney.outerW || 64) * 0.5 + finial.size + 6
    );
    if (blocked) {
      const side = chScreenX >= peakX ? -1 : 1;
      const fxPos = peakX + side * (h.w * 0.28);
      const fyPos = h.peakY + (h.eaveY - h.peakY) * 0.28;
      drawRoofStarFinial(ctx, fxPos, fyPos, finial.size, 6);
    } else {
      drawRoofStarFinial(ctx, peakX, h.peakY, finial.size);
    }
  }

  // M18/M31: Gradual winter depth timing (snow cap drawn inside drawGouacheRoof when active)
  const reduced = Boolean(fx && typeof fx.isReducedMotion === 'function' && fx.isReducedMotion());
  const tNow = (state.elapsedSec || 0) + (state.titleTime || 0);
  const atticBreathAlpha = (h.atticLit && !reduced)
    ? (0.07 * (1 + Math.sin(2 * Math.PI * 0.28 * tNow + h.x * 0.017)))
    : 0;

  // Style-specific roof & attic silhouettes
  if (h.style === 'chalet') {
    // Alpine dark timber A-frame cross collar beam
    const beamY = h.peakY + (h.eaveY - h.peakY) * 0.62;
    const beamFrac = (beamY - h.peakY) / Math.max(1, h.eaveY - h.peakY);
    const beamHalfW = (h.w * 0.5) * beamFrac;
    ctx.strokeStyle = 'rgba(238, 244, 250, 0.14)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(peakX - beamHalfW, beamY);
    ctx.lineTo(peakX + beamHalfW, beamY);
    ctx.stroke();

    // Cozy round frosted attic window centered in steep A-frame
    const ay = h.peakY + (h.eaveY - h.peakY) * 0.44;
    drawRoundWindow(ctx, peakX, ay, 11, h.atticLit, fever);
    if (atticBreathAlpha > 0.001) {
      ctx.save();
      ctx.globalAlpha = atticBreathAlpha;
      ctx.fillStyle = '#FFE082';
      ctx.beginPath();
      ctx.arc(peakX, ay, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (h.style === 'dormer') {
    // Crisp protruding dormer box + twin frosted windows + pitched snow rooflet
    const dw = 64;
    const dh = 30;
    const dx = peakX - dw * 0.5;
    const dy = (h.peakY + h.eaveY) * 0.5 - 10;
    ctx.fillStyle = '#2B3654';
    ctx.fillRect(dx, dy, dw, dh);
    // Dark cornice overhang shadow
    ctx.fillStyle = '#151D30';
    ctx.beginPath();
    ctx.moveTo(dx - 8, dy + 3);
    ctx.lineTo(peakX, dy - 16);
    ctx.lineTo(dx + dw + 8, dy + 3);
    ctx.closePath();
    ctx.fill();
    // Crisp snow cap on dormer rooflet
    ctx.strokeStyle = PALETTE.snow;
    ctx.lineWidth = 4.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(dx - 8, dy + 2);
    ctx.lineTo(peakX, dy - 16);
    ctx.lineTo(dx + dw + 8, dy + 2);
    ctx.stroke();
    // Twin frosted mullion windows
    drawWindow(ctx, peakX - 22, dy + 8, 17, 16, h.atticLit, fever, false, false);
    drawWindow(ctx, peakX + 5, dy + 8, 17, 16, h.atticLit, fever, false, false);
    if (atticBreathAlpha > 0.001) {
      ctx.save();
      ctx.globalAlpha = atticBreathAlpha;
      ctx.fillStyle = '#FFE082';
      ctx.fillRect(peakX - 24, dy + 6, 21, 20);
      ctx.fillRect(peakX + 3, dy + 6, 21, 20);
      ctx.restore();
    }
  } else if (h.style === 'bellhouse') {
    // Keep main gable clean so the tall belfry spire steals the silhouette
    const ay = h.peakY + (h.eaveY - h.peakY) * 0.44;
    drawWindow(ctx, peakX - 8, ay, 16, 16, h.atticLit, fever, true, false);
    if (atticBreathAlpha > 0.001) {
      ctx.save();
      ctx.globalAlpha = atticBreathAlpha;
      ctx.fillStyle = '#FFE082';
      ctx.fillRect(peakX - 10, ay - 2, 20, 20);
      ctx.restore();
    }
  } else {
    // Low cozy cottage gable (tiny attic slit so roof feels low & wide)
    const ay = h.peakY + (h.eaveY - h.peakY) * 0.45;
    drawWindow(ctx, peakX - 10, ay, 20, 12, h.atticLit, fever, true, false);
    if (atticBreathAlpha > 0.001) {
      ctx.save();
      ctx.globalAlpha = atticBreathAlpha;
      ctx.fillStyle = '#FFE082';
      ctx.fillRect(peakX - 12, ay - 2, 24, 16);
      ctx.restore();
    }
  }
  if (!roofPainted) {
    const baseCap = h.style === 'chalet' ? 10 : (h.style === 'cottage' ? 8.5 : 7.5);
    ctx.strokeStyle = PALETTE.snow;
    ctx.lineWidth = baseCap + wd.snowcapBonus;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(hx - overhang, h.eaveY + (h.style === 'chalet' ? 10 : 2));
    ctx.lineTo(peakX, h.peakY - 2);
    ctx.lineTo(hx + h.w + overhang, h.eaveY + (h.style === 'chalet' ? 10 : 2));
    ctx.stroke();

    ctx.strokeStyle = 'rgba(140, 172, 204, 0.58)';
    ctx.lineWidth = 2.6 + wd.snowcapBonus * 0.16;
    ctx.beginPath();
    ctx.moveTo(hx - overhang + 2, h.eaveY + (h.style === 'chalet' ? 16 : 7) + wd.bevelOffset);
    ctx.lineTo(peakX, h.peakY + 4 + wd.bevelOffset * 0.6);
    ctx.lineTo(hx + h.w + overhang - 2, h.eaveY + (h.style === 'chalet' ? 16 : 7) + wd.bevelOffset);
    ctx.stroke();
  }

  // Eave icicles (existing + cycle-accumulated crystalline tips)
  const icicleY = h.eaveY + (h.style === 'chalet' ? 13 : 4) + wd.bevelOffset * 0.5;
  ctx.strokeStyle = 'rgba(216, 240, 255, 0.80)';
  ctx.lineWidth = 2;
  const icicles = Array.isArray(h.icicles) ? h.icicles : [];
  for (let i = 0; i < icicles.length; i++) {
    const ic = icicles[i];
    const ix = ic.x - camX;
    const len = ic.len * wd.icicleScale;
    ctx.beginPath();
    ctx.moveTo(ix, icicleY);
    ctx.lineTo(ix, icicleY + len);
    ctx.stroke();
  }
  if (wd.extraIcicles > 0) {
    for (let e = 0; e < wd.extraIcicles; e++) {
      const frac = (e + 1) / (wd.extraIcicles + 1);
      const ix = hx - overhang * 0.35 + (h.w + overhang * 0.7) * frac;
      const len = 7 + ((e * 5 + h.tone * 3) % 7) * (0.75 + wd.icicleScale * 0.25);
      ctx.fillStyle = 'rgba(214, 240, 255, 0.84)';
      ctx.beginPath();
      ctx.moveTo(ix - 2.2, icicleY - 1);
      ctx.lineTo(ix + 2.2, icicleY - 1);
      ctx.lineTo(ix, icicleY + len);
      ctx.closePath();
      ctx.fill();

      const glint = reduced
        ? 0.42
        : (0.22 + wd.glintAmp * (0.5 + 0.5 * Math.sin(tNow * 3.1 + e * 2.1 + h.x * 0.05)));
      ctx.fillStyle = `rgba(255, 252, 232, ${Math.min(0.95, glint).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(ix, icicleY + len * 0.78, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Warm fairy-light bulbs draped across eaves
  if (h.hasFairyLights || fever) {
    const bulbCount = Math.max(5, Math.floor(h.w / 32));
    ctx.save();
    ctx.strokeStyle = 'rgba(238,244,250,0.22)';
    ctx.lineWidth = 1;
    const ly = h.eaveY + (h.style === 'chalet' ? 14 : 6);
    ctx.beginPath();
    ctx.moveTo(hx - 4, ly);
    ctx.quadraticCurveTo(peakX, ly + 8, hx + h.w + 4, ly);
    ctx.stroke();

    for (let i = 0; i < bulbCount; i++) {
      const f = (i + 0.5) / bulbCount;
      const bx = hx - 4 + (h.w + 8) * f;
      const sag = Math.sin(f * Math.PI) * 5;
      const by = ly + sag;
      ctx.fillStyle = fever
        ? (i % 2 === 0 ? PALETTE.auroraMint : PALETTE.starGold)
        : (i % 3 === 0 ? '#FF8E8E' : '#FFE082');
      ctx.beginPath();
      ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
      ctx.fill();
      // R4-T04 / R5-T01: r=1.0px warm-white highlight core with gentle 0.82..1.0 twinkle
      const coreAlpha = reduced
        ? 1.0
        : (0.82 + 0.18 * (0.5 + 0.5 * Math.sin(tNow * 1.45 + i * 1.37 + h.x * 0.03)));
      ctx.globalAlpha = coreAlpha;
      ctx.fillStyle = '#FFF7DC';
      ctx.beginPath();
      ctx.arc(bx - 0.35, by - 0.35, 1.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  // Warm frosted mullion windows (fallback when HB-17 did not render)
  if (!bodyRendered) {
    const windows = Array.isArray(h.windows) ? h.windows : [];
    for (let j = 0; j < windows.length; j++) {
      const w = windows[j];
      drawWindow(ctx, w.x - camX, w.y, w.w, w.h, w.lit, fever, w.arch, Boolean(w.shutters));
    }
  }

  // Charming crooked lantern post planted beside cozy cottages
  if (h.style === 'cottage') {
    const side = h.lanternSide || 1;
    const px = side > 0 ? hx + h.w + 18 : hx - 18;
    drawLanternPost(ctx, px, h.baseY, side, fever);
  }
  ctx.restore();
  return finial.draw;
}

export function drawVillage(ctx, state, camX, prediction, fx = null) {
  // BAL-02: Enforce chalet ridge clearance before drawing chimneys/houses
  const houses = Array.isArray(state.houses) ? state.houses : [];
  for (let i = 0; i < state.chimneys.length; i++) {
    const ch = state.chimneys[i];
    for (let hi = 0; hi < houses.length; hi++) {
      const hs = houses[hi];
      if (ch.cx >= hs.x - 24 && ch.cx <= hs.x + hs.w + 24) {
        ensureChimneyClearance(hs, ch);
      }
    }
  }
  // 1. Cozy Nordic houses (HB-17 walls + gouache shingled roofs)
  const chimneyByHouse = new Map();
  const chimneysList = Array.isArray(state.chimneys) ? state.chimneys : [];
  for (let i = 0; i < chimneysList.length; i++) {
    const ch = chimneysList[i];
    const anchorHouse = findSupportingHouse(houses, ch);
    if (anchorHouse && !chimneyByHouse.has(anchorHouse)) {
      chimneyByHouse.set(anchorHouse, ch);
    }
  }
  const bakeBudget = { remaining: MAX_OFFSCREEN_BAKES_PER_FRAME };
  let prevHadFinial = false;
  for (let i = 0; i < houses.length; i++) {
    const h = houses[i];
    let houseChimney = chimneyByHouse.get(h) || null;
    if (!houseChimney) {
      for (let ci = 0; ci < chimneysList.length; ci++) {
        const ch = chimneysList[ci];
        if (ch.cx >= h.x - 24 && ch.cx <= h.x + h.w + 24) {
          houseChimney = ch;
          break;
        }
      }
    }
    prevHadFinial = drawSingleHouse(ctx, h, camX, state, fx, prevHadFinial, houseChimney, bakeBudget);
  }

  // 2. Gouache brick-course chimneys seated cleanly ON the roof slope with flashing collar & snow saddle
  const chMobile = Boolean(state.isMobile || (state.viewW && state.viewW < 640));
  const chDpr = resolveVillageCacheDpr(state.dpr);
  const chWd = computeWinterDepth(state.waveCycle || 0);
  for (let i = 0; i < state.chimneys.length; i++) {
    const ch = state.chimneys[i];
    const anchorHouse = findSupportingHouse(houses, ch);
    const chScreenX = (ch.cx || 0) - camX;
    const chOuterW = Math.max(24, ch.outerW || 64);
    if (chScreenX + chOuterW < -100 || chScreenX - chOuterW > (state.viewW || 1280) + 100) {
      continue;
    }
    // R8-W1-01: Split isDynamicChimney — only bounce/glow deform or flash the shaft;
    // targeting/charging/crown/updraft reuse the static brick shaft in chimneyCache.
    const isDynamicChimney = Boolean(
      (ch.bounceTimer && ch.bounceTimer > 0)
        || (ch.glowTimer && ch.glowTimer > 0)
    );
    let chimneyPainted = false;
    let chimneyFromCache = false;
    if (!isDynamicChimney && typeof ctx.drawImage === 'function') {
      const chKey = buildChimneyCacheKey(ch, anchorHouse, {
        isMobile: chMobile,
        fever: state.feverActive,
        snowcapBonus: chWd.snowcapBonus,
        dpr: chDpr,
      });
      const cachedCh = chimneyCache.get(chKey);
      if (cachedCh) {
        ctx.drawImage(cachedCh.canvas, chScreenX - cachedCh.anchorX, ch.topY - cachedCh.anchorY, cachedCh.cssW, cachedCh.cssH);
        chimneyPainted = true;
        chimneyFromCache = true;
      } else {
        const anchorX = Math.max(54, Math.ceil(chOuterW * 0.85));
        const anchorY = 44;
        const chSpanH = Math.max(96, Math.ceil(((anchorHouse?.eaveY ?? ch.baseY) - ch.topY) + 48));
        const surface = bakeBudget.remaining > 0
          ? createOffscreenSurface(anchorX * 2, anchorY + chSpanH, chDpr)
          : null;
        if (surface) {
          bakeBudget.remaining--;
          try {
            // R8-4-DEF-04: Bake only static chimney geometry into the bounded offscreen cache;
            // render wide-radius Fever / CHIMNEY_RUSH / goldenChain radial glows unclipped on ctx.
            const localCh = {
              ...ch,
              cx: anchorX,
              topY: anchorY,
              baseY: anchorY + (ch.baseY - ch.topY),
              goldenChainTimer: 0,
            };
            const localAnchor = anchorHouse
              ? {
                ...anchorHouse,
                x: (anchorHouse.x - ch.cx) + anchorX,
                eaveY: (anchorHouse.eaveY - ch.topY) + anchorY,
                peakY: (anchorHouse.peakY - ch.topY) + anchorY,
                baseY: (anchorHouse.baseY - ch.topY) + anchorY,
              }
              : null;
            const localState = {
              ...state,
              viewW: surface.cssW,
              inputState: null,
              feverActive: false,
              weatherEvent: null,
            };
            const cr = drawGouacheChimney(surface.ctx, localCh, 0, localState, null, fx, localAnchor);
            if (cr && cr.ok && !cr.skipped) {
              const entry = { canvas: surface.canvas, anchorX, anchorY, cssW: surface.cssW, cssH: surface.cssH };
              chimneyCache.set(chKey, entry);
              ctx.drawImage(entry.canvas, chScreenX - anchorX, ch.topY - anchorY, entry.cssW, entry.cssH);
              chimneyPainted = true;
              chimneyFromCache = true;
            }
          } catch {
            chimneyPainted = false;
          }
        }
      }
    }
    if (chimneyFromCache) {
      // Unclipped live hearth / Fever & golden-chain radial glows via glow_atlas (zero VRAM/gradient)
      const isClosedUnbroken = ch.type === 'CLOSED_LID' && !ch.lidBroken;
      const hearthActive = Boolean(!ch.resolved && !isClosedUnbroken && (state.feverActive || state.weatherEvent?.id === 'CHIMNEY_RUSH'));
      if (hearthActive) {
        const reduced = Boolean(fx && typeof fx.isReducedMotion === 'function' && fx.isReducedMotion());
        const rawBeatPhase = Number.isFinite(state?.beatPhase) ? state.beatPhase : null;
        const cxVal = Number.isFinite(ch.cx) ? ch.cx : 0;
        const tBeat = (Number.isFinite(state?.elapsedSec) ? state.elapsedSec : 0)
          + (Number.isFinite(state?.titleTime) ? state.titleTime : 0)
          + cxVal * 0.002;
        const phaseRad = rawBeatPhase !== null
          ? (rawBeatPhase * Math.PI * 2 + cxVal * 0.002 * Math.PI * 2)
          : (tBeat * Math.PI * 2 * 1.04);
        const hPulse = reduced ? 0.32 : (0.22 + Math.pow(0.5 + 0.5 * Math.sin(phaseRad), 1.6) * 0.78);
        if (hPulse > 0) {
          const hr = chOuterW * (0.72 + hPulse * 0.34);
          drawGlowSprite(ctx, 'amber', chScreenX, ch.topY + 2, hr, 0.40 * hPulse, { compositeOperation: 'source-over' });
        }
      }
      if (Number.isFinite(ch.goldenChainTimer) && ch.goldenChainTimer > 0 && !ch.resolved) {
        const elapsed = Number.isFinite(state?.elapsedSec) ? state.elapsedSec : 0;
        const cxVal = Number.isFinite(ch.cx) ? ch.cx : 0;
        const tPulse = 0.55 + 0.45 * Math.sin(elapsed * 7.5 + cxVal * 0.03);
        const chNorm = clamp(ch.goldenChainTimer / 4.5, 0.25, 1);
        const rChain = chOuterW * 0.92 + tPulse * 4;
        drawGlowSprite(ctx, 'warm_gold', chScreenX, ch.topY + 2, rChain, 0.52 * chNorm * (0.75 + 0.25 * tPulse), { compositeOperation: 'source-over' });
        ctx.save();
        ctx.strokeStyle = `rgba(255, 232, 130, ${(0.68 + 0.28 * tPulse).toFixed(3)})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(chScreenX - chOuterW * 0.5 - 3, ch.topY - 3, chOuterW + 6, 11, 3);
        ctx.stroke();
        ctx.restore();
      }
    }
    if (!chimneyPainted) {
      ctx.save();
      try {
        const cr = drawGouacheChimney(ctx, ch, camX, state, prediction, fx, anchorHouse);
        chimneyPainted = Boolean(cr && cr.ok);
      } catch {
        chimneyPainted = false;
      } finally {
        ctx.restore();
      }
    }
    if (!chimneyPainted) {
      drawSingleChimney(ctx, ch, camX, state, prediction, fx);
    }
  }

  // 3. Draw ONLY the glowing rim + lock bracket overlay on top of roofline (NEVER re-draw the shaft!)
  if (prediction && prediction.hitChimneyId !== null) {
    const target = state.chimneys.find((c) => c.id === prediction.hitChimneyId && !c.resolved);
    if (target) {
      drawChimneyLockOverlay(ctx, target, camX, state, prediction);
    }
  }
}

export function drawSnowbank(ctx, viewport) {
  const { viewW, worldBottomY } = viewport;
  const bandH = Math.max(80, worldBottomY - CONSTANTS.GROUND_Y + 40);
  const gY = CONSTANTS.GROUND_Y;
  const sY = CONSTANTS.SNOWBANK_Y;

  ctx.fillStyle = '#C9DAEB';
  ctx.fillRect(-40, gY - 6, viewW + 80, 26);

  const { sg, driftGradA, driftGradB } = getSnowbankGradients(ctx, viewW, worldBottomY);
  ctx.fillStyle = sg;
  ctx.fillRect(-40, gY, viewW + 80, bandH);

  // R7-W1-04: 6px cool-indigo contact shadow band at house-ground seam (zero VRAM/gradient)
  ctx.fillStyle = 'rgba(24, 34, 58, 0.14)';
  ctx.fillRect(-40, gY - 2, viewW + 80, 6);

  // Soft layered snowdrift swells for subtle foreground relief (zero shadowBlur)
  ctx.fillStyle = driftGradA;
  ctx.beginPath();
  ctx.moveTo(-40, sY + 18);
  ctx.lineTo(-40, gY + 16);
  const stepA = Math.max(180, viewW / 5);
  for (let dx = -40; dx <= viewW + stepA; dx += stepA) {
    ctx.quadraticCurveTo(dx + stepA * 0.5, gY + 4, dx + stepA, gY + 18);
  }
  ctx.lineTo(viewW + 80, sY + 18);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = driftGradB;
  ctx.beginPath();
  ctx.moveTo(-40, gY + bandH);
  ctx.lineTo(-40, gY + 34);
  const stepB = Math.max(210, viewW / 4);
  for (let dx = -40; dx <= viewW + stepB; dx += stepB) {
    ctx.quadraticCurveTo(dx + stepB * 0.5, gY + 18, dx + stepB, gY + 36);
  }
  ctx.lineTo(viewW + 80, gY + bandH);
  ctx.closePath();
  ctx.fill();

  // Gentle sunlit drift highlight crease
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-40, gY + 16);
  for (let dx = -40; dx <= viewW + stepA; dx += stepA) {
    ctx.quadraticCurveTo(dx + stepA * 0.5, gY + 4, dx + stepA, gY + 18);
  }
  ctx.stroke();

  // R7-W1-04: Cool blue backlight crease +1.5px below white highlight ridge
  ctx.strokeStyle = 'rgba(155, 182, 212, 0.32)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-40, gY + 17.5);
  for (let dx = -40; dx <= viewW + stepA; dx += stepA) {
    ctx.quadraticCurveTo(dx + stepA * 0.5, gY + 5.5, dx + stepA, gY + 19.5);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(155, 178, 206, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-40, sY);
  ctx.lineTo(viewW + 40, sY);
  ctx.stroke();
}

export function drawLanterns(ctx, state, camX, timeSec = 0, cameraArc = null) {
  if (!Array.isArray(state.lanterns) || state.lanterns.length === 0) return;

  for (let i = 0; i < state.lanterns.length; i++) {
    const l = state.lanterns[i];
    if (l.shattered && l.ringTimer <= 0) continue;
    const sx = l.x - camX;
    if (sx < -80 || sx > state.viewW + 80) continue;
    const sy = l.y;
    const pulse = 0.85 + 0.15 * Math.sin(timeSec * 3.8 + l.phase);
    const ringBoost = l.ringTimer > 0 ? (l.ringTimer / 0.72) : 0;

    // Check if the sleigh's camera-space drop stub crosses this aerial target's horizontal catch window
    let aligned = false;
    if (!l.hit && state.mode === 'PLAYING' && Array.isArray(cameraArc) && cameraArc.length >= 2) {
      let arcXAtY = cameraArc[0].x;
      for (let ai = 1; ai < cameraArc.length; ai++) {
        if (cameraArc[ai].y >= sy) {
          arcXAtY = cameraArc[ai].x;
          break;
        }
        arcXAtY = cameraArc[ai].x;
      }
      if (Math.abs(arcXAtY - sx) <= (l.radius || 20) + 18) {
        aligned = true;
      }
    }

    // Rung bell damped scale bounce (1.0 -> 1.24 -> 1.0)
    let scalePop = 1.0;
    if (l.ringTimer > 0) {
      const p = clamp(l.ringTimer / 0.72, 0, 1);
      scalePop = 1.0 + Math.sin(p * Math.PI) * 0.24;
    }

    ctx.save();
    ctx.translate(sx, sy);

    // M10 alignment shimmer highlight ring when drop stub crosses catch window
    if (aligned) {
      const sp = 0.72 + 0.28 * Math.sin(timeSec * 8.0 + l.phase);
      ctx.save();
      ctx.strokeStyle = l.type === 'WISHING_BELL' ? '#FFF3B0' : '#FFD089';
      ctx.globalAlpha = sp * 0.92;
      ctx.lineWidth = 2.4;
      
      /* gouache: replaced shadowBlur with soft glow sprite */
      ctx.beginPath();
      ctx.arc(0, 0, (l.radius || 20) + 9 + (1 - sp) * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.rotate(l.swayAngle || 0);
    ctx.scale(scalePop, scalePop);

    // Faint vertical tether cord ascending softly into upper twilight
    const cordGrad = getCachedCtxGrad(ctx, 'lantern_cord', (gCtx) => {
      const g = gCtx.createLinearGradient(0, -18, 0, -56);
      g.addColorStop(0, 'rgba(18, 25, 43, 0.78)');
      g.addColorStop(1, 'rgba(18, 25, 43, 0)');
      return g;
    });
    ctx.strokeStyle = cordGrad;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(0, -56);
    ctx.stroke();

    if (l.type === 'STARLIGHT_LANTERN') {
      // Soft peach-amber radial halo via glow_atlas (source-over)
      const hr = (46 + ringBoost * 24) * pulse;
      drawGlowSprite(ctx, 'amber', 0, 0, hr, Math.min(1, 0.56 + ringBoost * 0.34), { compositeOperation: 'source-over' });

      // Fade slightly if already rung
      ctx.globalAlpha = l.hit ? Math.max(0.35, 0.35 + ringBoost * 0.65) : 1;

      // Vertical paper lantern body
      ctx.fillStyle = '#FFD089';
      ctx.strokeStyle = '#5B3A29';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner warm pulsing flame core via glow_atlas (source-over)
      drawGlowSprite(ctx, 'warm_gold', 0, 1, 11, 0.96, { compositeOperation: 'source-over' });

      // Horizontal paper ribs
      ctx.strokeStyle = 'rgba(91, 58, 41, 0.38)';
      ctx.lineWidth = 1;
      for (const ry of [-6, 0, 6]) {
        const rw = ry === 0 ? 11.5 : 9.8;
        ctx.beginPath();
        ctx.moveTo(-rw, ry);
        ctx.quadraticCurveTo(0, ry + 2.2, rw, ry);
        ctx.stroke();
      }

      // Top/bottom dark timber caps + hanging tassel
      ctx.fillStyle = '#1B2438';
      ctx.fillRect(-7, -18, 14, 3.5);
      ctx.fillRect(-6, 14.5, 12, 3);
      ctx.strokeStyle = '#E84A5F';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 17.5);
      ctx.lineTo(0, 26);
      ctx.stroke();
    } else {
      // WISHING_BELL — bright silver-gold halo via glow_atlas (source-over)
      const hr = (48 + ringBoost * 32) * pulse;
      drawGlowSprite(ctx, 'warm_gold', 0, 0, hr, Math.min(1, 0.62 + ringBoost * 0.32), { compositeOperation: 'source-over' });

      if (!l.shattered) {
        ctx.globalAlpha = l.hit ? Math.max(0.4, 0.4 + ringBoost * 0.6) : 1;

        // Bell hanging crown loop
        ctx.strokeStyle = '#FFF3B0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -16, 3.5, 0, Math.PI * 2);
        ctx.stroke();

        // Classic silver-gold flared bell silhouette
        const bellGrad = getCachedCtxGrad(ctx, 'wishing_bell', (gCtx) => {
          const g = gCtx.createLinearGradient(-14, -12, 14, 14);
          g.addColorStop(0, '#FFFFFF');
          g.addColorStop(0.45, '#FFF3B0');
          g.addColorStop(1, '#D4A843');
          return g;
        });
        ctx.fillStyle = bellGrad;
        ctx.strokeStyle = '#2A334A';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.bezierCurveTo(10, -13, 10, 4, 16, 11);
        ctx.lineTo(-16, 11);
        ctx.bezierCurveTo(-10, 4, -10, -13, 0, -13);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Rim lip highlight & clapper dot
        ctx.fillStyle = '#FFE066';
        ctx.beginPath();
        ctx.roundRect(-16.5, 9, 33, 4, 2);
        ctx.fill();
        ctx.fillStyle = '#1B2438';
        ctx.beginPath();
        ctx.arc(0, 15.5, 3.4, 0, Math.PI * 2);
        ctx.fill();

        // Crisp subtle vertical shine glint
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-4, -7);
        ctx.quadraticCurveTo(-6, 1, -8, 6);
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}

/**
 * Subtle dark-spruce foreground corner silhouettes gliding at 1.25x scroll speed
 * strictly inside the extreme bottom-left/right corners during calm waves.
 */
export function drawForegroundPineTips(ctx, state, camX, viewport) {
  // Intentionally disabled: bottom-corner dark pine triangles protruded below toy-dial on 1280x720.
  void ctx; void state; void camX; void viewport;
}

/**
 * M16: Rare cozy village landmark (1 per wave cycle, behind cottages).
 * Even cycles: coastal Nordic lighthouse with gentle sweeping beam.
 * Odd cycles: glowing frozen pond mirroring stars & warm lantern glow.
 */
export function drawVillageLandmark(ctx, state, camX, viewport, fx = null) {
  const viewW = viewport.viewW || state.viewW || 1280;
  const groundY = CONSTANTS.GROUND_Y;
  const reduced = Boolean(fx && typeof fx.isReducedMotion === 'function' && fx.isReducedMotion());
  const t = (state.elapsedSec || 0) + (state.titleTime || 0);
  const cycle = state.waveCycle || 0;
  const lx = getFrozenPondX(viewW, camX);

  if (lx < -220 || lx > viewW + 220) return;

  ctx.save();
  if (cycle % 2 === 0) {
    const baseY = groundY - 4;
    const h = 112;
    const topY = baseY - h;

    const beamSweep = reduced ? 0.14 : (Math.sin(t * 0.9) * 0.48);
    ctx.save();
    ctx.translate(lx, topY + 12);
    ctx.rotate(beamSweep);
    const beamPeak = reduced ? 0.14 : 0.24;
    // Right mist beam (warm golden core fading seamlessly to 0)
    const bgR = getCachedCtxGrad(ctx, `lh_beam_r_${beamPeak}`, (gCtx) => {
      const g = gCtx.createLinearGradient(0, 0, 240, 0);
      g.addColorStop(0, `rgba(255, 232, 148, ${beamPeak})`);
      g.addColorStop(0.42, `rgba(255, 232, 148, ${(beamPeak * 0.42).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 232, 148, 0)');
      return g;
    });
    ctx.fillStyle = bgR;
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.lineTo(240, -52);
    ctx.lineTo(240, 52);
    ctx.lineTo(0, 4);
    ctx.closePath();
    ctx.fill();

    // Left mist counter-beam
    const bgL = getCachedCtxGrad(ctx, `lh_beam_l_${beamPeak}`, (gCtx) => {
      const g = gCtx.createLinearGradient(0, 0, -210, 0);
      g.addColorStop(0, `rgba(255, 232, 148, ${beamPeak})`);
      g.addColorStop(0.42, `rgba(255, 232, 148, ${(beamPeak * 0.42).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 232, 148, 0)');
      return g;
    });
    ctx.fillStyle = bgL;
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.lineTo(-210, -44);
    ctx.lineTo(-210, 44);
    ctx.lineTo(0, 4);
    ctx.closePath();
    ctx.fill();

    // Soft diffused lantern halo feathering beam origin into winter mist
    drawGlowSprite(ctx, 'warm_gold', 0, 0, 64, beamPeak * 0.95, { compositeOperation: 'source-over' });
    ctx.restore();

    ctx.fillStyle = '#E8EEF5';
    ctx.beginPath();
    ctx.moveTo(lx - 18, baseY);
    ctx.lineTo(lx - 10, topY + 20);
    ctx.lineTo(lx + 10, topY + 20);
    ctx.lineTo(lx + 18, baseY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#C94252';
    ctx.fillRect(lx - 15, topY + 54, 30, 18);
    ctx.fillRect(lx - 17, topY + 84, 34, 16);

    ctx.fillStyle = '#1B253A';
    ctx.fillRect(lx - 12, topY + 14, 24, 6);
    drawGlowSprite(ctx, 'warm_gold', lx, topY + 8, 22, 0.96, { compositeOperation: 'source-over' });
    ctx.fillStyle = '#FFE57F';
    ctx.fillRect(lx - 7, topY + 4, 14, 10);

    ctx.fillStyle = '#24304A';
    ctx.beginPath();
    ctx.moveTo(lx - 11, topY + 4);
    ctx.lineTo(lx, topY - 10);
    ctx.lineTo(lx + 11, topY + 4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * M18: Odd-cycle frozen pond landmark drawn ON TOP of the snowbank so its
 * shimmering ice-blue ripples, pale crescent moon / star reflections, and
 * passing sleigh-lantern glint are clearly visible in the foreground.
 */
export function drawFrozenPond(ctx, state, camX, viewport, fx = null) {
  const cycle = state.waveCycle || 0;
  if (cycle % 2 === 0) return;

  const viewW = viewport.viewW || state.viewW || 1280;
  const groundY = CONSTANTS.GROUND_Y;
  const reduced = Boolean(fx && typeof fx.isReducedMotion === 'function' && fx.isReducedMotion());
  const t = (state.elapsedSec || 0) + (state.titleTime || 0);
  const lx = getFrozenPondX(viewW, camX);

  if (lx < -220 || lx > viewW + 220) return;

  ctx.save();
  // M18: Upgraded odd-cycle frozen pond landmark — ice-blue ripples,
  // pale crescent moon / star reflections, and passing sleigh-lantern glint.
  const py = groundY + 26;
  const pw = 132;
  const ph = 22;

  // Soft frosted shoreline snowbank rim around pond
  ctx.fillStyle = 'rgba(182, 212, 238, 0.55)';
  ctx.beginPath();
  ctx.ellipse(lx, py, pw + 8, ph + 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Deep Nordic ice mirror gradient (cached at local origin)
  ctx.save();
  ctx.translate(lx, py);
  const pg = getCachedCtxGrad(ctx, 'pond_mirror', (gCtx) => {
    const g = gCtx.createRadialGradient(-10, -4, 10, 0, 0, pw * 0.96);
    g.addColorStop(0, 'rgba(156, 224, 252, 0.92)');
    g.addColorStop(0.52, 'rgba(72, 146, 210, 0.88)');
    g.addColorStop(1, 'rgba(26, 58, 108, 0.82)');
    return g;
  });
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.ellipse(0, 0, pw, ph, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Clip all surface reflections cleanly inside the pond ellipse
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(lx, py, pw - 1, ph - 1, 0, 0, Math.PI * 2);
  ctx.clip();

  // Pale crescent moon reflection
  const moonX = lx - 52;
  const moonY = py - 1;
  drawGlowSprite(ctx, 'moon_white', moonX, moonY, 24, 0.52, { compositeOperation: 'source-over' });

  ctx.fillStyle = 'rgba(245, 250, 255, 0.86)';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(74, 144, 206, 0.92)';
  ctx.beginPath();
  ctx.arc(moonX + 3.2, moonY - 1.2, 6.2, 0, Math.PI * 2);
  ctx.fill();

  // Shimmering ice-blue horizontal ripple bands
  const drift = reduced ? 0 : Math.sin(t * 1.45) * 6;
  const rippleAlpha = reduced ? 0.30 : (0.24 + 0.16 * Math.sin(t * 2.2));
  ctx.strokeStyle = `rgba(222, 246, 255, ${rippleAlpha.toFixed(3)})`;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  const ripples = [
    [-72 + drift, -6, 38],
    [-16 - drift * 0.7, 3, 54],
    [36 + drift * 0.5, -4, 46],
    [-6 + drift * 0.4, 10, 40],
  ];
  for (let ri = 0; ri < ripples.length; ri++) {
    const [rx, ry, rw] = ripples[ri];
    ctx.beginPath();
    ctx.moveTo(lx + rx, py + ry);
    ctx.lineTo(lx + rx + rw, py + ry);
    ctx.stroke();
  }

  // Soft passing sleigh-lantern golden glint across the ice
  const sleighX = (state.sleigh && Number.isFinite(state.sleigh.screenX)) ? state.sleigh.screenX : lx;
  const glintX = clamp(sleighX, lx - pw + 18, lx + pw - 18);
  const prox = Math.max(0.24, 1 - Math.abs(sleighX - lx) / (pw * 1.8));
  const lanternAlpha = reduced ? (0.34 * prox) : ((0.36 + 0.20 * Math.sin(t * 3.0)) * prox);
  ctx.save();
  ctx.translate(glintX, py + 2);
  ctx.scale(1, 13 / 46);
  drawGlowSprite(ctx, 'amber', 0, 0, 46, lanternAlpha, { compositeOperation: 'source-over' });
  ctx.restore();

  // M19: Interactive "Skim the Pond" crescent-gold ripple glint
  if (state.pondSkim && state.pondSkim.timer > 0) {
    const pFrac = 1 - clamp(state.pondSkim.timer / 1.15, 0, 1);
    const rx = clamp(state.pondSkim.hitX, lx - pw + 24, lx + pw - 24);
    const rAlpha = (1 - pFrac) * (reduced ? 0.45 : 0.85);
    const rRad = 12 + pFrac * (reduced ? 34 : 58);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 232, 148, ${rAlpha.toFixed(3)})`;
    ctx.lineWidth = reduced ? 1.6 : (2.6 - pFrac * 1.4);
    ctx.beginPath();
    ctx.ellipse(rx, py + 1, rRad, Math.max(4, rRad * 0.24), 0, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 246, 200, ${(rAlpha * 0.65).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(rx, py + 2, rRad * 0.62, Math.max(3, rRad * 0.15), 0, Math.PI * 0.12, Math.PI * 0.88);
    ctx.stroke();
    ctx.restore();
  }

  // Twinkling reflected stars
  const stars = [
    [-20, -7, 2.1, 0.0],
    [14, -9, 1.7, 1.4],
    [28, 4, 2.4, 2.7],
    [58, -3, 1.9, 4.1],
    [80, 5, 1.6, 5.2],
    [-86, 6, 1.5, 3.3],
  ];
  for (let si = 0; si < stars.length; si++) {
    const [sx, sy, sr, ph] = stars[si];
    const sAlpha = reduced ? 0.62 : (0.42 + 0.44 * (0.5 + 0.5 * Math.sin(t * 2.9 + ph)));
    ctx.fillStyle = `rgba(255, 248, 212, ${sAlpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(lx + sx, py + sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Crisp specular ice shoreline rim
  ctx.strokeStyle = 'rgba(232, 248, 255, 0.85)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.ellipse(lx, py, pw, ph, 0, 0, Math.PI * 2);
  ctx.stroke();

  // M20: Tiny upward-drifting ice-star sparkles from gift pond skims
  const skimSparkles = state.pondSkim && Array.isArray(state.pondSkim.sparkles) ? state.pondSkim.sparkles : null;
  if (skimSparkles && skimSparkles.length > 0) {
    for (let i = 0; i < skimSparkles.length; i++) {
      const sp = skimSparkles[i];
      if (!sp || sp.life <= 0) continue;
      const a = clamp(sp.life / sp.maxLife, 0, 1);
      const sr = sp.size * (0.65 + 0.35 * a);
      ctx.save();
      ctx.globalAlpha = a * (reduced ? 0.65 : 0.95);
      ctx.fillStyle = i === 1 ? '#FFF6CC' : '#DCE8FF';
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - sr);
      ctx.lineTo(sp.x + sr * 0.32, sp.y - sr * 0.32);
      ctx.lineTo(sp.x + sr, sp.y);
      ctx.lineTo(sp.x + sr * 0.32, sp.y + sr * 0.32);
      ctx.lineTo(sp.x, sp.y + sr);
      ctx.lineTo(sp.x - sr * 0.32, sp.y + sr * 0.32);
      ctx.lineTo(sp.x - sr, sp.y);
      ctx.lineTo(sp.x - sr * 0.32, sp.y - sr * 0.32);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
}
