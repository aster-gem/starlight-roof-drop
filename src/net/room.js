/**
 * src/net/room.js — Non-invasive deterministic multiplayer ghost layer
 * Transport-agnostic: BroadcastChannel('starlight-room:<ROOM>') out-of-the-box,
 * plus optional pluggable WebSocket relay (?relay=wss://...) using the same JSON schema.
 *
 * Zero coupling to src/world/ physics! Safe to import in both browser and Node.
 */

export const MAX_PACKET_BYTES = 1024;
export const DEFAULT_STALE_MS = 2500;
export const DEFAULT_FADE_START_MS = 1500;
export const DEFAULT_SEND_HZ = 20;

const ALLOWED_TYPES = new Set(['hello', 'state', 'event']);
const ALLOWED_EVENTS = new Set([
  'GIFT_DROPPED',
  'GIFT_SCORED',
  'PERFECT_DROP',
  'LID_SHATTERED',
  'LID_BLOCKED',
  'FEVER_START',
  'LIFE_LOST',
  'LIFE_RESTORED',
  'LANTERN_RUNG',
  'BELL_RUNG',
  'BELL_SHATTER_RING',
  'AURORA_NOVA',
  'ECHO_BOUNCE',
  'ECHO_CATCH',
  'EMOTE',
  'REMATCH_READY',
]);
const ALLOWED_GIFT_TYPES = new Set(['STANDARD_RED', 'HEAVY_GOLD', 'STAR_ORNAMENT']);
const ALLOWED_LIVERIES = new Set(['CLASSIC', 'STARLIGHT_GOLD', 'FROST_MINT_REINDEER', 'VELVET_BERRY']);
const ALLOWED_EMOTES = new Set(['SPARK', 'HEART', 'NOTE']);
const EMOTE_COOLDOWN_MS = 450;

function cleanLivery(v) {
  return (typeof v === 'string' && ALLOWED_LIVERIES.has(v)) ? v : 'CLASSIC';
}

function clampNum(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function isFiniteNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function cleanStr(v, maxLen, fallback = '') {
  if (typeof v !== 'string') return fallback;
  const trimmed = v.trim();
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function cleanColor(v) {
  if (typeof v !== 'string') return '#5CE6C0';
  const s = v.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(s)) return s;
  return '#5CE6C0';
}

/**
 * Normalize a room code from URL query or user input.
 * Returns '' if empty/invalid.
 */
export function normalizeRoomCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12);
}

/**
 * Deterministic 32-bit FNV-1a hash of roomCode -> non-zero unsigned Mulberry32 seed.
 */
export function hashRoomCode(roomCode) {
  const norm = normalizeRoomCode(roomCode);
  if (!norm) return 20261225;
  let h = 0x811c9dc5;
  for (let i = 0; i < norm.length; i++) {
    h ^= norm.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // One avalanche mix pass for crisp seed spread across short codes (e.g. XMAS vs XMAT)
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) || 1;
}

/**
 * Parse a raw JSON string or object packet and sanitize every field.
 * Returns null if malformed, oversized, self-originated, or containing NaN/Infinity.
 */
export function sanitizeRemotePacket(raw, selfId = null) {
  let pkt = raw;
  if (typeof raw === 'string') {
    if (raw.length > MAX_PACKET_BYTES) return null;
    try {
      pkt = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!pkt || typeof pkt !== 'object' || Array.isArray(pkt)) return null;

  const type = pkt.type;
  if (!ALLOWED_TYPES.has(type)) return null;

  const id = cleanStr(pkt.id, 48, '');
  if (!id || (selfId && id === selfId)) return null;

  const seed = pkt.seed;
  if (!isFiniteNum(seed) || seed < 0) return null;
  const cleanSeed = (seed >>> 0) || 1;

  const name = cleanStr(pkt.name, 16, id.slice(0, 6).toUpperCase());
  const color = cleanColor(pkt.color);
  const livery = cleanLivery(pkt.livery);

  if (type === 'hello') {
    return {
      type: 'hello',
      seed: cleanSeed,
      id,
      name,
      color,
      livery,
    };
  }

  if (type === 'state') {
    if (
      !isFiniteNum(pkt.screenX) ||
      !isFiniteNum(pkt.y) ||
      !isFiniteNum(pkt.vx) ||
      !isFiniteNum(pkt.vy) ||
      !isFiniteNum(pkt.scarfAngle) ||
      !isFiniteNum(pkt.score) ||
      !isFiniteNum(pkt.combo) ||
      !isFiniteNum(pkt.lives)
    ) {
      return null;
    }
    return {
      type: 'state',
      seed: cleanSeed,
      id,
      name,
      color,
      livery,
      screenX: clampNum(pkt.screenX, -100, 3200),
      y: clampNum(pkt.y, -200, 1200),
      vx: clampNum(pkt.vx, -1600, 1600),
      vy: clampNum(pkt.vy, -1600, 1600),
      scarfAngle: clampNum(pkt.scarfAngle, -Math.PI, Math.PI),
      score: Math.floor(clampNum(pkt.score, 0, 1e9)),
      combo: Math.floor(clampNum(pkt.combo, 0, 1e4)),
      fever: Boolean(pkt.fever),
      lives: Math.floor(clampNum(pkt.lives, 0, 5)),
    };
  }

  // event
  const eventType = cleanStr(pkt.eventType, 32, '');
  if (!ALLOWED_EVENTS.has(eventType)) return null;
  if (pkt.x !== undefined && !isFiniteNum(pkt.x)) return null;
  if (pkt.y !== undefined && !isFiniteNum(pkt.y)) return null;
  if (pkt.points !== undefined && !isFiniteNum(pkt.points)) return null;
  if (pkt.screenX !== undefined && !isFiniteNum(pkt.screenX)) return null;
  if (pkt.vx !== undefined && !isFiniteNum(pkt.vx)) return null;
  if (pkt.vy !== undefined && !isFiniteNum(pkt.vy)) return null;

  const giftType = ALLOWED_GIFT_TYPES.has(pkt.giftType) ? pkt.giftType : null;
  const emote = ALLOWED_EMOTES.has(pkt.emote) ? pkt.emote : null;
  const out = {
    type: 'event',
    seed: cleanSeed,
    id,
    name,
    color,
    eventType,
    x: isFiniteNum(pkt.x) ? clampNum(pkt.x, -400, 4000) : 0,
    y: isFiniteNum(pkt.y) ? clampNum(pkt.y, -400, 1600) : 0,
    points: isFiniteNum(pkt.points) ? Math.floor(clampNum(pkt.points, 0, 1e6)) : 0,
  };
  if (giftType) out.giftType = giftType;
  if (emote) out.emote = emote;
  if (isFiniteNum(pkt.screenX)) out.screenX = clampNum(pkt.screenX, -100, 3200);
  if (isFiniteNum(pkt.vx)) out.vx = clampNum(pkt.vx, -1200, 1200);
  if (isFiniteNum(pkt.vy)) out.vy = clampNum(pkt.vy, -1200, 1200);
  if (pkt.echoId !== undefined) {
    const cleanEcho = cleanStr(String(pkt.echoId), 32, '');
    if (cleanEcho) out.echoId = cleanEcho;
  }
  return out;
}

/**
 * Pure ghost state store with smooth exponential interpolation and stale expiry/fade.
 */
export function createGhostStore({
  staleMs = DEFAULT_STALE_MS,
  fadeStartMs = DEFAULT_FADE_START_MS,
  lerpRate = 12,
} = {}) {
  const entries = new Map();

  function upsertState(pkt, nowMs) {
    let entry = entries.get(pkt.id);
    if (!entry) {
      entry = {
        id: pkt.id,
        name: pkt.name,
        color: pkt.color,
        livery: cleanLivery(pkt.livery),
        seed: pkt.seed,
        screenX: pkt.screenX,
        y: pkt.y,
        vx: pkt.vx,
        vy: pkt.vy,
        scarfAngle: pkt.scarfAngle,
        targetX: pkt.screenX,
        targetY: pkt.y,
        targetVx: pkt.vx,
        targetVy: pkt.vy,
        targetScarfAngle: pkt.scarfAngle,
        score: pkt.score,
        combo: pkt.combo,
        fever: pkt.fever,
        lives: pkt.lives,
        lastSeenMs: nowMs,
        alpha: 1,
        ageMs: 0,
      };
      entries.set(pkt.id, entry);
      return entry;
    }

    entry.name = pkt.name;
    entry.color = pkt.color;
    entry.livery = cleanLivery(pkt.livery);
    entry.seed = pkt.seed;
    entry.targetX = pkt.screenX;
    entry.targetY = pkt.y;
    entry.targetVx = pkt.vx;
    entry.targetVy = pkt.vy;
    entry.targetScarfAngle = pkt.scarfAngle;
    entry.score = pkt.score;
    entry.combo = pkt.combo;
    entry.fever = pkt.fever;
    entry.lives = pkt.lives;
    entry.lastSeenMs = nowMs;
    return entry;
  }

  function touchHello(pkt, nowMs) {
    const existing = entries.get(pkt.id);
    if (existing) {
      existing.name = pkt.name;
      existing.color = pkt.color;
      if (pkt.livery) existing.livery = cleanLivery(pkt.livery);
      existing.lastSeenMs = nowMs;
    }
  }

  function tick(dtSec, nowMs) {
    const safeDt = clampNum(isFiniteNum(dtSec) ? dtSec : 0, 0, 0.1);
    const blend = 1 - Math.exp(-lerpRate * safeDt);
    const fadeSpan = Math.max(1, staleMs - fadeStartMs);

    for (const [id, entry] of entries) {
      const ageMs = Math.max(0, nowMs - entry.lastSeenMs);
      if (ageMs > staleMs) {
        entries.delete(id);
        continue;
      }
      entry.ageMs = ageMs;
      entry.alpha = ageMs <= fadeStartMs
        ? 1
        : clampNum(1 - (ageMs - fadeStartMs) / fadeSpan, 0, 1);

      entry.screenX += (entry.targetX - entry.screenX) * blend;
      entry.y += (entry.targetY - entry.y) * blend;
      entry.vx += (entry.targetVx - entry.vx) * blend;
      entry.vy += (entry.targetVy - entry.vy) * blend;
      entry.scarfAngle += (entry.targetScarfAngle - entry.scarfAngle) * blend;
    }
  }

  function getGhosts() {
    const out = [];
    for (const entry of entries.values()) {
      out.push({
        id: entry.id,
        name: entry.name,
        color: entry.color,
        livery: entry.livery || 'CLASSIC',
        seed: entry.seed,
        screenX: entry.screenX,
        y: entry.y,
        vx: entry.vx,
        vy: entry.vy,
        scarfAngle: entry.scarfAngle,
        score: entry.score,
        combo: entry.combo,
        fever: entry.fever,
        lives: entry.lives,
        alpha: entry.alpha,
        ageMs: entry.ageMs,
      });
    }
    return out;
  }

  return {
    upsertState,
    touchHello,
    tick,
    getGhosts,
    size() { return entries.size; },
    clear() { entries.clear(); },
  };
}

function makeClientId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 12);
  }
  return `p_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
}

function buildRelayWsUrl(relayUrl, roomCode) {
  try {
    const u = new URL(relayUrl);
    if (u.protocol !== 'ws:' && u.protocol !== 'wss:') return null;
    u.searchParams.set('room', roomCode);
    return u.toString();
  } catch {
    return null;
  }
}

/**
 * Create a room client supporting BroadcastChannel + optional WebSocket relay.
 */
export function createRoomClient({
  roomCode = '',
  relayUrl = '',
  id = makeClientId(),
  name = '',
  color = '#5CE6C0',
  livery = 'CLASSIC',
  sendHz = DEFAULT_SEND_HZ,
  staleMs = DEFAULT_STALE_MS,
  nowFn = () => Date.now(),
  onRemoteEvent = null,
  broadcastFactory = (channelName) => (typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(channelName) : null),
  wsFactory = (url) => (typeof WebSocket !== 'undefined' ? new WebSocket(url) : null),
} = {}) {
  const code = normalizeRoomCode(roomCode);
  const seed = hashRoomCode(code);
  const cleanId = cleanStr(id, 48, makeClientId());
  const cleanName = cleanStr(name, 16, cleanId.slice(0, 4).toUpperCase());
  const cleanClr = cleanColor(color);
  let currentLivery = cleanLivery(livery);
  const store = createGhostStore({ staleMs });

  const minSendIntervalMs = 1000 / Math.max(1, sendHz);
  let lastSendMs = -Infinity;
  let channel = null;
  let ws = null;
  let started = false;
  let wsConnected = false;

  function handleIncoming(raw) {
    const pkt = sanitizeRemotePacket(raw, cleanId);
    if (!pkt) return false;
    const now = nowFn();
    if (pkt.type === 'hello') {
      store.touchHello(pkt, now);
    } else if (pkt.type === 'state') {
      store.upsertState(pkt, now);
    } else if (pkt.type === 'event') {
      if (typeof onRemoteEvent === 'function') onRemoteEvent(pkt);
    }
    return true;
  }

  function emitPacket(pkt) {
    if (channel) {
      try { channel.postMessage(pkt); } catch {}
    }
    if (ws && wsConnected && ws.readyState === 1) {
      try { ws.send(JSON.stringify(pkt)); } catch {}
    }
  }

  function start() {
    if (!code || started) return;
    started = true;

    try {
      channel = broadcastFactory(`starlight-room:${code}`);
      if (channel) {
        channel.onmessage = (ev) => handleIncoming(ev.data);
      }
    } catch {
      channel = null;
    }

    if (relayUrl) {
      const targetUrl = buildRelayWsUrl(relayUrl, code);
      if (targetUrl) {
        try {
          ws = wsFactory(targetUrl);
          if (ws) {
            ws.onopen = () => {
              wsConnected = true;
              emitPacket({ type: 'hello', seed, id: cleanId, name: cleanName, color: cleanClr, livery: currentLivery });
            };
            ws.onmessage = (ev) => handleIncoming(ev.data);
            ws.onclose = () => { wsConnected = false; };
            ws.onerror = () => { wsConnected = false; };
          }
        } catch {
          ws = null;
          wsConnected = false;
        }
      }
    }

    emitPacket({ type: 'hello', seed, id: cleanId, name: cleanName, color: cleanClr, livery: currentLivery });
  }

  function sendState(snapshot, force = false) {
    if (!code || !started) return false;
    const now = nowFn();
    if (!force && now - lastSendMs < minSendIntervalMs) return false;
    lastSendMs = now;

    const pkt = {
      type: 'state',
      seed,
      id: cleanId,
      name: cleanName,
      color: cleanClr,
      livery: snapshot.livery ? cleanLivery(snapshot.livery) : currentLivery,
      screenX: Number(snapshot.screenX) || 0,
      y: Number(snapshot.y) || 0,
      vx: Number(snapshot.vx) || 0,
      vy: Number(snapshot.vy) || 0,
      scarfAngle: Number(snapshot.scarfAngle) || 0,
      score: Math.floor(Number(snapshot.score) || 0),
      combo: Math.floor(Number(snapshot.combo) || 0),
      fever: Boolean(snapshot.fever),
      lives: Math.floor(Number(snapshot.lives) || 0),
    };
    emitPacket(pkt);
    return true;
  }

  let lastEmoteAt = -Infinity;
  function sendEvent(eventType, x = 0, y = 0, points = 0, extra = null) {
    if (!code || !started || !ALLOWED_EVENTS.has(eventType)) return false;
    if (eventType === 'EMOTE') {
      const now = nowFn();
      if (now - lastEmoteAt < EMOTE_COOLDOWN_MS) return false;
      if (!extra || !ALLOWED_EMOTES.has(extra.emote)) return false;
      lastEmoteAt = now;
    }
    const pkt = {
      type: 'event',
      seed,
      id: cleanId,
      name: cleanName,
      color: cleanClr,
      eventType,
      x: Number(x) || 0,
      y: Number(y) || 0,
      points: Math.floor(Number(points) || 0),
    };
    if (extra && typeof extra === 'object') {
      if (ALLOWED_GIFT_TYPES.has(extra.giftType)) pkt.giftType = extra.giftType;
      if (ALLOWED_EMOTES.has(extra.emote)) pkt.emote = extra.emote;
      if (isFiniteNum(extra.screenX)) pkt.screenX = clampNum(extra.screenX, -100, 3200);
      if (isFiniteNum(extra.vx)) pkt.vx = clampNum(extra.vx, -1200, 1200);
      if (isFiniteNum(extra.vy)) pkt.vy = clampNum(extra.vy, -1200, 1200);
      if (extra.echoId !== undefined) {
        const cleanEcho = cleanStr(String(extra.echoId), 32, '');
        if (cleanEcho) pkt.echoId = cleanEcho;
      }
    }
    emitPacket(pkt);
    return true;
  }

  function tick(dtSec) {
    store.tick(dtSec, nowFn());
  }

  function close() {
    started = false;
    wsConnected = false;
    if (channel) {
      try { channel.close(); } catch {}
      channel = null;
    }
    if (ws) {
      try { ws.close(); } catch {}
      ws = null;
    }
    store.clear();
  }

  function getStatus() {
    return {
      active: Boolean(code),
      roomCode: code,
      seed,
      id: cleanId,
      name: cleanName,
      hasBroadcast: Boolean(channel),
      relayConnected: wsConnected,
      ghostCount: store.size(),
    };
  }

  return {
    roomCode: code,
    seed,
    id: cleanId,
    name: cleanName,
    start,
    tick,
    close,
    sendState,
    sendEvent,
    setLivery(next) { currentLivery = cleanLivery(next); },
    injectPacket: handleIncoming,
    getGhosts: () => store.getGhosts(),
    getStatus,
  };
}
