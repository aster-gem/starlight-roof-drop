/**
 * relay/worker.js — Standalone Cloudflare Worker + Durable Object WebSocket Relay
 *
 * REFERENCE ONLY — Do NOT deploy until explicitly requested.
 * Forwards identical JSON packets (`hello`, `state`, `event`) between clients sharing ?room=XXXX.
 * Uses Durable Object WebSocket hibernation API, per-socket rate limiting (<= 35 msg/sec),
 * and configurable ALLOWED_ORIGINS hygiene check.
 */

const MAX_PACKET_BYTES = 1024;
const MAX_CLIENTS_PER_ROOM = 8;
const MAX_MSG_PER_SEC = 35;
const ALLOWED_TYPES = new Set(['hello', 'state', 'event']);

const DEFAULT_ALLOWED_ORIGINS = [
  'https://aster-gem.github.io',
  'http://localhost',
  'http://127.0.0.1',
];

function normalizeRoomCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12);
}

function isOriginAllowed(origin, env) {
  // Empty Origin (non-browser/CLI) or dev mode when ALLOWED_ORIGINS is explicitly '*'
  if (!origin) return true;
  const raw = env && typeof env.ALLOWED_ORIGINS === 'string' ? env.ALLOWED_ORIGINS.trim() : '';
  if (raw === '*') return true;

  const list = raw
    ? raw.split(',').map((s) => s.trim()).filter(Boolean)
    : DEFAULT_ALLOWED_ORIGINS;

  return list.some((allowed) => origin === allowed || origin.startsWith(`${allowed}:`));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true, service: 'starlight-relay' }), {
        headers: { 'content-type': 'application/json' },
      });
    }

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket Upgrade', { status: 426 });
    }

    const origin = request.headers.get('Origin') || '';
    if (!isOriginAllowed(origin, env)) {
      return new Response('Origin not allowed', { status: 403 });
    }

    const room = normalizeRoomCode(url.searchParams.get('room') || '');
    if (!room) {
      return new Response('Missing or invalid ?room=CODE', { status: 400 });
    }

    const id = env.ROOM_RELAY.idFromName(room);
    const stub = env.ROOM_RELAY.get(id);
    return stub.fetch(request);
  },
};

export class RoomRelay {
  constructor(state) {
    this.state = state;
    this.rateWindows = new WeakMap(); // ws -> { tokens, lastMs }
  }

  allowMessage(ws) {
    const now = Date.now();
    let bucket = this.rateWindows.get(ws);
    if (!bucket) {
      bucket = { tokens: MAX_MSG_PER_SEC, lastMs: now };
      this.rateWindows.set(ws, bucket);
    }
    const elapsedSec = Math.max(0, (now - bucket.lastMs) / 1000);
    bucket.lastMs = now;
    bucket.tokens = Math.min(MAX_MSG_PER_SEC, bucket.tokens + elapsedSec * MAX_MSG_PER_SEC);
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
    return true;
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket Upgrade', { status: 426 });
    }

    const existing = this.state.getWebSockets();
    if (existing.length >= MAX_CLIENTS_PER_ROOM) {
      return new Response('Room full', { status: 429 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server);

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    if (!this.allowMessage(ws)) return; // Silent drop over 35 msg/sec
    if (typeof message !== 'string' || message.length > MAX_PACKET_BYTES) return;

    let parsed;
    try {
      parsed = JSON.parse(message);
    } catch {
      return;
    }
    if (!parsed || typeof parsed !== 'object' || !ALLOWED_TYPES.has(parsed.type)) return;
    if (typeof parsed.id !== 'string' || parsed.id.length === 0 || parsed.id.length > 48) return;

    const sockets = this.state.getWebSockets();
    for (const peer of sockets) {
      if (peer === ws) continue;
      try {
        peer.send(message);
      } catch {
        try { peer.close(1011, 'Send failed'); } catch {}
      }
    }
  }

  async webSocketClose(ws) {
    this.rateWindows.delete(ws);
    try { ws.close(1000, 'Closed'); } catch {}
  }

  async webSocketError(ws) {
    this.rateWindows.delete(ws);
    try { ws.close(1011, 'Error'); } catch {}
  }
}
