/**
 * src/main.js — Composition root for Starlight Roof Drop (M2 Greybox Vertical Slice)
 * Connects core.js, world.js, render.js, and audio.js with DPR-aware dynamic camera,
 * crisp desktop + portrait mobile controls, and minimal SVG HUD.
 */

import {
  CONSTANTS,
  clamp,
  createInitialState,
  resetRunState,
  transitionMode,
  createLoop,
  WEATHER_META,
  getTodayUtcKey,
  getDailySeed,
  LIVERY_ORDER,
  LIVERIES,
  sanitizeLiveryId,
  computeLiveryUnlocks,
  loadLiveryData,
  saveLiveryData,
  EMOTE_COOLDOWN_MS,
  EMOTE_DUET_WINDOW_MS,
  checkEmoteDuet,
  canEmitEmote,
  sanitizeEmoteId,
  activateAuroraNova,
  stepAuroraNovaState,
} from './core.js';
import {
  stepSimulation,
  predictDropImpact,
  ensureWorldAhead,
  predictCameraArcPoints,
  spawnLanternIfRoom,
  chargeStarBridge,
  triggerAuroraNova,
  enterEndlessMode,
  rollWeatherEvent,
  spawnEchoGift,
  spawnWishStar,
  spawnSkyFirework,
  startBlessingDraft,
  pickBlessingByIndex,
  stepBlessingDraft,
} from './world/index.js';
import {
  createFxController,
  renderFrame,
} from './render/index.js';
import { getFrozenPondX, checkPondSkim, createPondSkimSparkles } from './render/village.js';
import { shouldShowRematchSkySpark } from './render/fx.js';
import {
  buildPostcardData,
  renderPostcardToCanvas,
} from './render/postcard.js';
import {
  createAudioSynth,
} from './audio.js';
import {
  createHaptics,
} from './haptics.js';
import {
  createRematchController,
} from './net/rematch.js';
import {
  loadPbGhost,
  savePbGhost,
  createPbGhostRecorder,
  samplePbGhost,
} from './pb_ghost.js';
import {
  createRoomClient,
  normalizeRoomCode,
  hashRoomCode,
} from './net/room.js';

const BEST_SCORE_KEY = 'starlight_roof_drop_best_v2';
const DAILY_HISTORY_KEY = 'starlight_roof_drop_daily_v1';

function loadDailyHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(DAILY_HISTORY_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function saveDailyScore(dateKey, score) {
  if (!dateKey || !Number.isFinite(score) || score <= 0) return;
  try {
    const hist = loadDailyHistory();
    const prev = Number(hist[dateKey]) || 0;
    if (score > prev) hist[dateKey] = Math.floor(score);
    const keys = Object.keys(hist).sort().slice(-5);
    const pruned = {};
    for (const k of keys) pruned[k] = hist[k];
    localStorage.setItem(DAILY_HISTORY_KEY, JSON.stringify(pruned));
  } catch {
    // Ignore storage errors in sandboxed iframes
  }
}

function loadBestScore() {
  try {
    const v = Number(localStorage.getItem(BEST_SCORE_KEY));
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(v) {
  try {
    localStorage.setItem(BEST_SCORE_KEY, String(Math.floor(v)));
  } catch {
    // Ignore storage errors in sandboxed iframes
  }
}

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const touchDock = document.getElementById('touch-dock');
const steerRail = document.getElementById('steer-rail');
const steerKnob = document.getElementById('steer-knob');
const dropBtn = document.getElementById('drop-btn');
const dropRing = document.getElementById('drop-ring');

const hudEl = document.getElementById('hud');
const titleOverlay = document.getElementById('title-overlay');
const pauseOverlay = document.getElementById('pause-overlay');
const gameoverOverlay = document.getElementById('gameover-overlay');
const btnStart = document.getElementById('btn-start');
const btnResume = document.getElementById('btn-resume');
const btnRestart = document.getElementById('btn-restart');
const btnMute = document.getElementById('btn-mute');
const btnPause = document.getElementById('btn-pause');
const iconMuteOn = document.getElementById('icon-mute-on');
const iconMuteOff = document.getElementById('icon-mute-off');

const hudScore = document.getElementById('hud-score');
const hudCombo = document.getElementById('hud-combo');
const hudLives = document.getElementById('hud-lives');
const hudSparks = document.getElementById('hud-sparks');
const hudMisses = document.getElementById('hud-misses');
const hudWindArrow = document.getElementById('hud-wind-arrow');
const hudWindBars = document.getElementById('hud-wind-bars');
const hudFeverBar = document.getElementById('hud-fever-bar');
const goScore = document.getElementById('go-score');
const goBest = document.getElementById('go-best');
const goPerfects = document.getElementById('go-perfects');
const goLids = document.getElementById('go-lids');
const btnDaily = document.getElementById('btn-daily');
const dailyPillLabel = document.getElementById('daily-pill-label');
const dailyStrip = document.getElementById('daily-strip');
const hudDailyPill = document.getElementById('hud-daily-pill');
const postcardPreview = document.getElementById('postcard-preview');
const btnPostcardSave = document.getElementById('btn-postcard-save');
const roomWidget = document.getElementById('room-widget');
const roomChip = document.getElementById('room-chip');
const roomChipCode = document.getElementById('room-chip-code');
const roomPopover = document.getElementById('room-popover');
const roomInput = document.getElementById('room-input');
const roomRand = document.getElementById('room-rand');
const roomJoin = document.getElementById('room-join');
const roomCopy = document.getElementById('room-copy');
const hudVersus = document.getElementById('hud-versus');
const vsSelfScore = document.getElementById('vs-self-score');
const vsPeerScore = document.getElementById('vs-peer-score');
const vsSelfCrown = hudVersus.querySelector('.vs-self .vs-crown');
const vsPeerCrown = hudVersus.querySelector('.vs-peer .vs-crown');
const bridgeTrack = document.getElementById('bridge-track');
const hudBridgeBar = document.getElementById('hud-bridge-bar');
const roomCoopToggle = document.getElementById('room-coop-toggle');
const goHeading = document.getElementById('go-heading');
const btnEndless = document.getElementById('btn-endless');
const hudWeatherBadge = document.getElementById('hud-weather-badge');
const hudWeatherIcon = document.getElementById('hud-weather-icon');
const hudWeatherLabel = document.getElementById('hud-weather-label');
const hudWeatherBar = document.getElementById('hud-weather-bar');

const viewport = {
  cssW: 1280,
  cssH: 720,
  dpr: 1,
  viewW: 1280,
  viewH: 720,
  scale: 1,
  worldTopY: 0,
  worldBottomY: 720,
  mode: 'desktop',
};

const urlParams = new URLSearchParams(window.location.search);
let activeRoomCode = normalizeRoomCode(urlParams.get('room') || '');
const activeRelayUrl = (urlParams.get('relay') || '').trim();
const roomSeed = activeRoomCode ? hashRoomCode(activeRoomCode) : 20261225;
let coopMode = urlParams.get('coop') === '1' || urlParams.get('coop') === 'true';

const state = createInitialState(roomSeed, 'desktop', 1280);
state.bestScore = loadBestScore();
const liveryData = loadLiveryData();
let pondSkim = { lastSec: -999, timer: 0, hitX: 0, sparkles: [] };
state.selectedLivery = liveryData.selected;
const liveryStripTitle = document.getElementById('livery-strip-title');
const liveryStripGo = document.getElementById('livery-strip-go');
const fx = createFxController(9001);
const audio = createAudioSynth();
const haptics = createHaptics({ isMuted: () => audio.isMuted() });
let pbGhostData = loadPbGhost();
const pbRecorder = createPbGhostRecorder();
const emoteBar = document.getElementById('emote-bar');
let lastLocalEmoteAt = -Infinity;
let lastRemoteEmoteAt = -Infinity;
const rematchCtrl = createRematchController({
  onTick: (count) => {
    audio.handleEvents([{ type: 'REMATCH_TICK', count }], state);
    syncRematchButton();
  },
  onRestart: () => {
    startRun();
  },
});

function syncRematchButton() {
  if (!btnRestart) return;
  const st = rematchCtrl.getStatus();
  btnRestart.textContent = st.label;
  btnRestart.classList.toggle('rematch-pulse', st.peerReady && !st.selfReady);
  state.rematchSkySpark = shouldShowRematchSkySpark({
    inCoopRoom: Boolean(activeRoomCode && coopMode),
    peerReady: st.peerReady,
    selfReady: st.selfReady,
    active: st.active,
  });
}

// Accessibility: respect prefers-reduced-motion safely
try {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    fx.setReducedMotion(Boolean(mq.matches));
    const onMq = (ev) => fx.setReducedMotion(Boolean(ev.matches));
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onMq);
  }
} catch {}

function emitLocalEmote(rawId) {
  const emoteId = sanitizeEmoteId(rawId);
  if (!emoteId || !canEmitEmote(state.mode)) return false;
  const now = performance.now();
  if (now - lastLocalEmoteAt < EMOTE_COOLDOWN_MS) return false;
  lastLocalEmoteAt = now;
  fx.spawnEmote(state.sleigh.screenX, state.sleigh.y, emoteId, false);
  if (checkEmoteDuet(lastRemoteEmoteAt, now, EMOTE_DUET_WINDOW_MS)) {
    lastRemoteEmoteAt = -Infinity;
    audio.handleEvents([{ type: 'EMOTE_DUET', emote: emoteId }], state);
    if (typeof fx.triggerEmoteDuetFlourish === 'function') {
      fx.triggerEmoteDuetFlourish(state.sleigh.screenX, state.sleigh.y);
    }
    state.sleigh.tuckPulse = Math.max(state.sleigh.tuckPulse || 0, 0.48);
  } else {
    audio.handleEvents([{ type: 'EMOTE', emote: emoteId }], state);
  }
  haptics.vibrate(10);
  if (activeRoomCode && roomClient) {
    roomClient.sendEvent('EMOTE', state.sleigh.screenX, state.sleigh.y, 0, { emote: emoteId });
  }
  return true;
}

if (emoteBar) {
  emoteBar.querySelectorAll('.emote-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.unlock();
      emitLocalEmote(btn.dataset.emote);
    });
  });
}

function selectLivery(id) {
  const clean = sanitizeLiveryId(id);
  if (!liveryData.unlocked.includes(clean)) return;
  liveryData.selected = clean;
  state.selectedLivery = clean;
  saveLiveryData(liveryData);
  if (roomClient && typeof roomClient.setLivery === 'function') {
    roomClient.setLivery(clean);
  }
  renderLiveryStrips();
}

function renderLiveryStrips() {
  const targets = [liveryStripTitle, liveryStripGo];
  for (const el of targets) {
    if (!el) continue;
    el.innerHTML = '';
    for (const id of LIVERY_ORDER) {
      const meta = LIVERIES[id];
      const unlocked = liveryData.unlocked.includes(id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'livery-dot' + (state.selectedLivery === id ? ' active' : '') + (unlocked ? '' : ' locked');
      btn.style.setProperty('--dot-color', meta.dot);
      btn.disabled = !unlocked;
      btn.setAttribute('aria-label', id);
      btn.setAttribute('aria-pressed', state.selectedLivery === id ? 'true' : 'false');
      if (unlocked) {
        btn.addEventListener('click', () => selectLivery(id));
      }
      el.appendChild(btn);
    }
  }
}

function makeClient(code) {
  return createRoomClient({
    roomCode: code,
    relayUrl: activeRelayUrl,
    color: '#5CE6C0',
    livery: state.selectedLivery,
    onRemoteEvent(pkt) {
      fx.triggerGhostEvent(pkt);
      if (!coopMode || !pkt) return;
      if (pkt.eventType === 'REMATCH_READY') {
        if (state.mode === 'GAME_OVER') {
          rematchCtrl.onPeerReady();
          syncRematchButton();
        }
        return;
      }
      if (pkt.eventType === 'EMOTE' && pkt.emote && typeof fx.spawnEmote === 'function') {
        const ghosts = roomClient.getGhosts();
        const partner = ghosts.find((g) => g.id === pkt.id) || ghosts[0];
        const ex = partner ? partner.screenX : (pkt.x || state.viewW * 0.65);
        const ey = partner ? partner.y : (pkt.y || CONSTANTS.SLEIGH_Y);
        fx.spawnEmote(ex, ey, pkt.emote, true);
        audio.handleEvents([{ type: 'EMOTE', emote: pkt.emote }], state);
        lastRemoteEmoteAt = performance.now();
        state.sleigh.tuckPulse = Math.max(state.sleigh.tuckPulse || 0, 0.36);
        if (typeof fx.triggerEmoteShimmer === 'function') {
          fx.triggerEmoteShimmer(state.sleigh.screenX, state.sleigh.y, pkt.emote);
        }
        return;
      }
      if (pkt.eventType === 'GIFT_DROPPED' && typeof fx.spawnGhostGift === 'function') {
        fx.spawnGhostGift(pkt.x, pkt.y, pkt.giftType || 'STANDARD_RED', 0);
      } else if (pkt.eventType === 'ECHO_BOUNCE') {
        spawnEchoGift(state, pkt);
      } else if (
        pkt.eventType === 'PERFECT_DROP' ||
        pkt.eventType === 'BELL_RUNG' ||
        pkt.eventType === 'BELL_SHATTER_RING' ||
        pkt.eventType === 'LANTERN_RUNG'
      ) {
        const ghosts = roomClient.getGhosts();
        const partner = ghosts.find((g) => g.id === pkt.id) || ghosts[0];
        const px = partner ? partner.screenX : (pkt.x || state.viewW * 0.65);
        const py = partner ? partner.y : (pkt.y || CONSTANTS.SLEIGH_Y);
        if (typeof fx.spawnStarBridge === 'function') {
          fx.spawnStarBridge(state.sleigh.screenX, state.sleigh.y, px, py, 1.15, partner ? partner.id : null);
        }
        audio.handleEvents([{ type: 'STAR_BRIDGE' }], state);
        const res = chargeStarBridge(state, 1);
        if (res.novaTriggered) {
          audio.handleEvents([{ type: 'AURORA_NOVA' }], state);
          fx.stepFx([{ type: 'AURORA_NOVA' }], state, 0.016);
        }
      } else if (pkt.eventType === 'AURORA_NOVA') {
        triggerAuroraNova(state);
        audio.handleEvents([{ type: 'AURORA_NOVA' }], state);
        fx.stepFx([{ type: 'AURORA_NOVA' }], state, 0.016);
      }
    },
  });
}

let roomClient = makeClient(activeRoomCode);
let dailyMode = false;
let lastPartnerScore = null;

function renderDailyStrip() {
  if (!dailyStrip) return;
  const hist = loadDailyHistory();
  const today = getTodayUtcKey();
  const entries = Object.keys(hist).sort().slice(-5);
  dailyStrip.innerHTML = '';
  if (!dailyMode && entries.length === 0) {
    dailyStrip.classList.add('hidden');
    return;
  }
  const showKeys = entries.includes(today) ? entries : [...entries.slice(-4), today];
  for (const k of showKeys) {
    const chip = document.createElement('span');
    chip.className = 'daily-chip' + (k === today ? ' today' : '');
    const mmdd = `${k.slice(4, 6)}/${k.slice(6, 8)}`;
    const val = Number(hist[k]) || 0;
    chip.textContent = val > 0 ? `${mmdd} · ${val}` : `${mmdd} · —`;
    dailyStrip.appendChild(chip);
  }
  dailyStrip.classList.remove('hidden');
}

function setDailyMode(on) {
  dailyMode = Boolean(on);
  if (btnDaily) {
    btnDaily.classList.toggle('active', dailyMode);
    btnDaily.setAttribute('aria-pressed', dailyMode ? 'true' : 'false');
  }
  const today = getTodayUtcKey();
  if (dailyPillLabel) {
    dailyPillLabel.textContent = dailyMode ? `DAILY ${today.slice(4)}` : 'DAILY';
  }
  if (hudDailyPill) {
    hudDailyPill.textContent = `DAILY ${today}`;
    hudDailyPill.classList.toggle('hidden', !dailyMode);
  }
  renderDailyStrip();
}

function updatePostcardPreview() {
  if (!postcardPreview) return;
  const today = getTodayUtcKey();
  const ghosts = activeRoomCode ? roomClient.getGhosts() : [];
  let partnerScore = lastPartnerScore;
  if (ghosts && ghosts.length > 0) {
    partnerScore = Math.max(...ghosts.map((g) => g.score || 0));
  }
  const data = buildPostcardData(state, {
    isDaily: dailyMode && !activeRoomCode,
    dailyDate: today,
    roomCode: activeRoomCode,
    partnerScore,
    unlockedLiveries: liveryData ? liveryData.unlocked : [],
    wishStarCaught: Boolean(state.stats && state.stats.wishStarsCaught > 0),
  });
  renderPostcardToCanvas(postcardPreview, data, 2);
}

function randomRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function buildShareUrl(code) {
  const u = new URL(window.location.href);
  if (code) u.searchParams.set('room', code);
  else u.searchParams.delete('room');
  if (coopMode) u.searchParams.set('coop', '1');
  else u.searchParams.delete('coop');
  return u.toString();
}

function setCoopMode(on) {
  coopMode = Boolean(on);
  if (roomCoopToggle) {
    roomCoopToggle.classList.toggle('active', coopMode);
    roomCoopToggle.setAttribute('aria-pressed', coopMode ? 'true' : 'false');
  }
  try {
    window.history.replaceState(null, '', buildShareUrl(activeRoomCode));
  } catch {}
  updateHud();
}

function applyRoomCode(rawCode) {
  const nextCode = normalizeRoomCode(rawCode).slice(0, 4);
  if (roomClient) roomClient.close();
  activeRoomCode = nextCode;
  roomClient = makeClient(activeRoomCode);
  if (activeRoomCode) {
    roomClient.start();
    roomChipCode.textContent = activeRoomCode;
    roomInput.value = activeRoomCode;
    resetRunState(state, roomClient.seed);
    ensureWorldAhead(state);
  } else {
    roomChipCode.textContent = '';
    roomInput.value = '';
  }
  try {
    window.history.replaceState(null, '', buildShareUrl(activeRoomCode));
  } catch {}
}

if (activeRoomCode) {
  roomClient.start();
  roomChipCode.textContent = activeRoomCode;
  roomInput.value = activeRoomCode;
}
setCoopMode(coopMode);
if (roomCoopToggle) {
  roomCoopToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    setCoopMode(!coopMode);
  });
}

roomChip.addEventListener('click', () => {
  const willOpen = roomPopover.classList.contains('hidden');
  roomPopover.classList.toggle('hidden', !willOpen);
  if (willOpen) {
    if (!roomInput.value) roomInput.value = activeRoomCode || randomRoomCode();
    roomInput.focus();
    roomInput.select();
  }
});
roomRand.addEventListener('click', () => {
  roomInput.value = randomRoomCode();
  roomInput.focus();
});
roomJoin.addEventListener('click', () => {
  applyRoomCode(roomInput.value || randomRoomCode());
  roomPopover.classList.add('hidden');
});
roomInput.addEventListener('keydown', (e) => {
  if (e.code === 'Enter') {
    e.preventDefault();
    applyRoomCode(roomInput.value || randomRoomCode());
    roomPopover.classList.add('hidden');
  } else if (e.code === 'Escape') {
    roomPopover.classList.add('hidden');
  }
  e.stopPropagation();
});
roomCopy.addEventListener('click', () => {
  const code = normalizeRoomCode(roomInput.value || activeRoomCode).slice(0, 4);
  if (code && code !== activeRoomCode) applyRoomCode(code);
  const url = buildShareUrl(activeRoomCode || code);
  try { navigator.clipboard?.writeText(url); } catch {}
  roomCopy.classList.add('copied');
  setTimeout(() => roomCopy.classList.remove('copied'), 900);
});

const input = {
  moveX: 0,
  dropHeld: false,
  dropPressed: false,
  dropReleased: false,
  heavyInstant: false,
};

const keys = new Set();
let keyDropHeld = false;
let pointerDropHeld = false;
let railPointerId = null;
let railStartX = 0;
let railMoveX = 0;

function computeViewport() {
  const cssW = Math.max(320, window.innerWidth || 1280);
  const cssH = Math.max(320, window.innerHeight || 720);
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  const aspect = cssW / cssH;
  const isPortrait = aspect < 1.15;

  const viewW = Math.max(CONSTANTS.MIN_VIEW_W, CONSTANTS.VH * aspect);
  const scale = cssW / viewW;
  const viewH = cssH / scale;

  // On portrait mobile, anchor gameplay y = 720 directly above the bottom 26% touch dock!
  const dockCssH = isPortrait ? cssH * CONSTANTS.PORTRAIT_DOCK_FRACTION : 0;
  const dockWorldH = dockCssH / scale;
  const worldTopY = isPortrait ? (CONSTANTS.SNOWBANK_Y - (viewH - dockWorldH)) : 0;
  const worldBottomY = worldTopY + viewH;

  viewport.cssW = cssW;
  viewport.cssH = cssH;
  viewport.dpr = dpr;
  viewport.viewW = viewW;
  viewport.viewH = viewH;
  viewport.scale = scale;
  viewport.worldTopY = worldTopY;
  viewport.worldBottomY = worldBottomY;
  viewport.mode = isPortrait ? 'portrait' : 'desktop';

  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;

  if (isPortrait) {
    touchDock.classList.add('active');
    touchDock.style.height = `${Math.round(dockCssH)}px`;
  } else {
    touchDock.classList.remove('active');
  }

  state.viewportMode = viewport.mode;
  state.viewW = viewport.viewW;
  const maxX = Math.max(CONSTANTS.SLEIGH_MIN_X + 120, state.viewW - CONSTANTS.SLEIGH_RIGHT_MARGIN);
  state.sleigh.screenX = clamp(state.sleigh.screenX, CONSTANTS.SLEIGH_MIN_X, maxX);
  state.sleigh.worldX = state.camX + state.sleigh.screenX;
}

function syncOverlays() {
  hudEl.classList.toggle('hidden', state.mode === 'TITLE');
  titleOverlay.classList.toggle('hidden', state.mode !== 'TITLE');
  if (emoteBar) emoteBar.classList.toggle('hidden', state.mode !== 'PLAYING');
  pauseOverlay.classList.toggle('hidden', state.mode !== 'PAUSED');
  gameoverOverlay.classList.toggle('hidden', state.mode !== 'GAME_OVER');
  roomWidget.classList.toggle('hidden', state.mode !== 'TITLE');
  if (state.mode !== 'TITLE') roomPopover.classList.add('hidden');
  if (hudDailyPill) {
    const showDaily = dailyMode && activeRoomCode === '' && state.mode !== 'TITLE';
    const showEndless = Boolean(state.endlessMode) && state.mode !== 'TITLE';
    hudDailyPill.classList.toggle('hidden', !showDaily && !showEndless);
    hudDailyPill.classList.toggle('endless', showEndless);
    if (showEndless) {
      hudDailyPill.textContent = showDaily ? `DAILY ${getTodayUtcKey()} · ∞` : '∞';
    } else if (showDaily) {
      hudDailyPill.textContent = `DAILY ${getTodayUtcKey()}`;
    }
  }
  if (state.mode === 'GAME_OVER') {
    const isDawnComplete = Boolean(state.dawnComplete);
    if (goHeading) {
      goHeading.textContent = isDawnComplete ? 'DAWN COMPLETE' : 'NIGHT COMPLETE';
      goHeading.classList.toggle('dawn-complete', isDawnComplete);
    }
    if (btnEndless) {
      btnEndless.classList.toggle('hidden', !isDawnComplete);
    }
    goScore.textContent = String(state.score);
    goBest.textContent = String(state.bestScore);
    goPerfects.textContent = String(state.perfectCount);
    goLids.textContent = String(state.lidsShattered);
    updatePostcardPreview();
  }
}

function startRun() {
  audio.unlock();
  lastPartnerScore = null;
  const seed = activeRoomCode
    ? roomClient.seed
    : (dailyMode ? getDailySeed(getTodayUtcKey()) : ((Date.now() ^ 0x5A5A5A) >>> 0));
  resetRunState(state, seed);
  state.mode = 'PLAYING';
  rematchCtrl.reset();
  pondSkim = { lastSec: -999, timer: 0, hitX: 0, sparkles: [] };
  state.pondSkim = pondSkim;
  syncRematchButton();
  pbRecorder.reset();
  fx.reset();
  ensureWorldAhead(state);
  syncOverlays();
  updateHud();
}

function togglePause() {
  if (state.mode === 'PLAYING') {
    transitionMode(state, 'PAUSED');
    syncOverlays();
  } else if (state.mode === 'PAUSED') {
    transitionMode(state, 'PLAYING');
    syncOverlays();
  }
}

function toggleMute() {
  audio.unlock();
  const next = !audio.isMuted();
  audio.setMuted(next);
  iconMuteOn.classList.toggle('hidden', next);
  iconMuteOff.classList.toggle('hidden', !next);
}

function updateHud() {
  hudScore.textContent = String(state.score);

  const mult = 1 + Math.min(4, Math.floor(state.combo / 3));
  if (state.feverActive) {
    hudCombo.textContent = `✦ ×${(mult * 1.5).toFixed(1)}`;
    hudCombo.classList.add('fever');
    hudCombo.classList.remove('hidden');
  } else if (mult > 1) {
    hudCombo.textContent = `×${mult}`;
    hudCombo.classList.remove('fever');
    hudCombo.classList.remove('hidden');
  } else {
    hudCombo.classList.add('hidden');
  }

  // Lives (star lanterns)
  const lifeEls = hudLives.children;
  for (let i = 0; i < lifeEls.length; i++) {
    lifeEls[i].classList.toggle('lost', i >= state.lives);
  }

  // Spark pips (golden wish progress)
  const sparkEls = hudSparks.children;
  for (let i = 0; i < sparkEls.length; i++) {
    sparkEls[i].classList.toggle('lit', i < state.sparks);
  }

  // Miss pips (pulsing amber/coral warning at 2/3 misses)
  const missEls = hudMisses.children;
  const nearMissLimit = state.consecutiveMisses >= 2;
  for (let i = 0; i < missEls.length; i++) {
    missEls[i].classList.toggle('warn', i < state.consecutiveMisses);
    missEls[i].classList.toggle('pulse-warn', nearMissLimit && i < state.consecutiveMisses);
  }

  // Wind arrow & intensity bars
  const windVal = state.windTelegraphTimer > 0 ? state.windTarget : state.windAccel;
  const absWind = Math.abs(windVal);
  if (absWind < 8) {
    hudWindArrow.style.opacity = '0.35';
    hudWindArrow.style.transform = 'rotate(0deg)';
  } else {
    hudWindArrow.style.opacity = state.windTelegraphTimer > 0 ? '1' : '0.88';
    hudWindArrow.style.transform = windVal > 0 ? 'rotate(0deg)' : 'rotate(180deg)';
  }
  const bars = hudWindBars.children;
  const activeBars = absWind < 12 ? 0 : (absWind < 55 ? 1 : (absWind < 105 ? 2 : 3));
  for (let i = 0; i < bars.length; i++) {
    bars[i].classList.toggle('on', i < activeBars);
    bars[i].classList.toggle('telegraph', state.windTelegraphTimer > 0 && i < activeBars);
  }

  // Fever progress bar
  const feverPct = state.feverActive
    ? clamp(state.feverTimer / CONSTANTS.FEVER_DURATION, 0, 1) * 100
    : clamp(state.feverPips / CONSTANTS.FEVER_PIPS_NEEDED, 0, 1) * 100;
  hudFeverBar.style.width = `${feverPct}%`;
  hudFeverBar.classList.toggle('active', state.feverActive);

  // Compact live versus badge when another player ghost is present
  const ghosts = roomClient.getGhosts();
  if (ghosts.length > 0 && state.mode === 'PLAYING') {
    let topGhost = ghosts[0];
    for (let i = 1; i < ghosts.length; i++) {
      if (ghosts[i].score > topGhost.score) topGhost = ghosts[i];
    }
    lastPartnerScore = topGhost.score;
    hudVersus.classList.remove('hidden');
    vsSelfScore.textContent = String(state.score);
    vsPeerScore.textContent = String(topGhost.score);
    const selfLeads = state.score > topGhost.score;
    const peerLeads = topGhost.score > state.score;
    vsSelfCrown.classList.toggle('hidden', !selfLeads);
    vsPeerCrown.classList.toggle('hidden', !peerLeads);
    if (bridgeTrack && hudBridgeBar) {
      bridgeTrack.classList.toggle('hidden', !coopMode);
      const pct = clamp((state.bridgeCharge || 0) / CONSTANTS.BRIDGE_CHARGE_MAX, 0, 1) * 100;
      hudBridgeBar.style.width = `${pct}%`;
    }
  } else {
    hudVersus.classList.add('hidden');
    if (bridgeTrack) bridgeTrack.classList.add('hidden');
  }

  // M12 Dynamic Micro-Weather badge + Endless ∞ pill
  if (hudDailyPill && state.mode !== 'TITLE') {
    const showDaily = dailyMode && activeRoomCode === '';
    const showEndless = Boolean(state.endlessMode);
    hudDailyPill.classList.toggle('hidden', !showDaily && !showEndless);
    hudDailyPill.classList.toggle('endless', showEndless);
    if (showEndless) {
      hudDailyPill.textContent = showDaily ? `DAILY ${getTodayUtcKey()} · ∞` : '∞';
    } else if (showDaily) {
      hudDailyPill.textContent = `DAILY ${getTodayUtcKey()}`;
    }
  }
  if (hudWeatherBadge) {
    const we = state.weatherEvent;
    const active = Boolean(we && we.timer > 0 && state.mode === 'PLAYING');
    hudWeatherBadge.classList.toggle('hidden', !active);
    if (active) {
      const meta = WEATHER_META[we.id] || WEATHER_META.SILVER_STARFALL;
      hudWeatherBadge.classList.toggle('starfall', we.id === 'SILVER_STARFALL');
      hudWeatherBadge.classList.toggle('rush', we.id === 'CHIMNEY_RUSH');
      hudWeatherBadge.classList.toggle('squall', we.id === 'POLAR_SQUALL');
      if (hudWeatherIcon) hudWeatherIcon.textContent = meta.icon;
      if (hudWeatherLabel) hudWeatherLabel.textContent = meta.label;
      if (hudWeatherBar) {
        const pct = clamp(we.timer / Math.max(0.01, we.duration), 0, 1) * 100;
        hudWeatherBar.style.width = `${pct}%`;
      }
    }
  }

  // Mobile drop button radial forge charge arc
  if (dropRing) {
    const ins = state.inputState;
    const pct = ins.holding ? clamp(ins.holdTime / CONSTANTS.FORGE_MIN_HOLD, 0, 1) : 0;
    const circ = 226;
    dropRing.style.strokeDashoffset = String(circ * (1 - pct));
    dropRing.style.stroke = ins.forgeWarn ? '#FF7A7A' : '#FFE066';
  }
}

function readMoveInput() {
  let kx = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) kx -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) kx += 1;
  return clamp(kx + railMoveX, -1, 1);
}

// Keyboard bindings
window.addEventListener('keydown', (e) => {
  if (e.target === roomInput) return;
  if (e.repeat) {
    if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'KeyA', 'KeyD', 'KeyS'].includes(e.code)) {
      e.preventDefault();
    }
    return;
  }

  if (e.code === 'KeyM') {
    toggleMute();
    return;
  }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    togglePause();
    return;
  }

  if (state.mode === 'TITLE' && (e.code === 'Space' || e.code === 'Enter')) {
    e.preventDefault();
    startRun();
    return;
  }
  if (state.mode === 'GAME_OVER' && (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyR')) {
    e.preventDefault();
    startRun();
    return;
  }

  keys.add(e.code);

  if (state.mode === 'PLAYING') {
    if (e.code === 'Digit1' && canEmitEmote(state.mode)) { emitLocalEmote('SPARK'); return; }
    if (e.code === 'Digit2' && canEmitEmote(state.mode)) { emitLocalEmote('HEART'); return; }
    if (e.code === 'Digit3' && canEmitEmote(state.mode)) { emitLocalEmote('NOTE'); return; }
    if (e.code === 'Space' || e.code === 'KeyS' || e.code === 'ArrowDown') {
      e.preventDefault();
      audio.unlock();
      if (!keyDropHeld) {
        keyDropHeld = true;
        input.dropPressed = true;
      }
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      e.preventDefault();
      audio.unlock();
      input.heavyInstant = true; // Zero-latency instant HEAVY_GOLD!
    }
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space' || e.code === 'KeyS' || e.code === 'ArrowDown') {
    if (keyDropHeld) {
      keyDropHeld = false;
      input.dropReleased = true;
    }
  }
});

// Desktop canvas mouse controls (Left = tap/hold, Right = instant HEAVY_GOLD)
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (state.mode !== 'PLAYING' || viewport.mode === 'portrait') return;
  audio.unlock();
  if (e.button === 2) {
    input.heavyInstant = true;
    return;
  }
  if (e.button === 0) {
    pointerDropHeld = true;
    input.dropPressed = true;
  }
});

window.addEventListener('pointerup', (e) => {
  if (pointerDropHeld && e.button === 0) {
    pointerDropHeld = false;
    input.dropReleased = true;
  }
});

// Mobile touch steering rail (horizontal drag, 6 px deadzone)
steerRail.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  railPointerId = e.pointerId;
  railStartX = e.clientX;
  steerRail.setPointerCapture(e.pointerId);
});

steerRail.addEventListener('pointermove', (e) => {
  if (e.pointerId !== railPointerId) return;
  const dx = e.clientX - railStartX;
  if (Math.abs(dx) < 6) {
    railMoveX = 0;
  } else {
    railMoveX = clamp((dx - Math.sign(dx) * 6) / 62, -1, 1);
  }
  steerKnob.style.transform = `translateX(${Math.round(railMoveX * 42)}px)`;
});

function releaseRail(e) {
  if (e.pointerId !== railPointerId) return;
  railPointerId = null;
  railMoveX = 0;
  steerKnob.style.transform = 'translateX(0px)';
}
steerRail.addEventListener('pointerup', releaseRail);
steerRail.addEventListener('pointercancel', releaseRail);

// Mobile Drop/Hold button
dropBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  if (state.mode !== 'PLAYING') return;
  pointerDropHeld = true;
  input.dropPressed = true;
  dropBtn.classList.add('pressed');
  dropBtn.setPointerCapture(e.pointerId);
});

function releaseDropBtn(e) {
  if (pointerDropHeld) {
    pointerDropHeld = false;
    input.dropReleased = true;
  }
  dropBtn.classList.remove('pressed');
  if (e && e.pointerId !== undefined && dropBtn.hasPointerCapture(e.pointerId)) {
    try { dropBtn.releasePointerCapture(e.pointerId); } catch {}
  }
}
dropBtn.addEventListener('pointerup', releaseDropBtn);
dropBtn.addEventListener('pointercancel', releaseDropBtn);

// UI buttons
btnStart.addEventListener('click', startRun);
btnResume.addEventListener('click', togglePause);
btnRestart.addEventListener('click', () => {
  const inCoop = Boolean(activeRoomCode && coopMode);
  const hasLivePeer = inCoop && roomClient.getGhosts().length > 0;
  const res = rematchCtrl.requestLocalRestart({ inCoopRoom: inCoop, hasLivePeer });
  if (inCoop && (res.mode === 'WAITING_PEER' || res.mode === 'COUNTDOWN')) {
    roomClient.sendEvent('REMATCH_READY', state.sleigh.screenX, state.sleigh.y, 0);
  }
  syncRematchButton();
});
if (btnEndless) {
  btnEndless.addEventListener('click', () => {
    audio.unlock();
    enterEndlessMode(state);
    syncOverlays();
    updateHud();
  });
}
btnMute.addEventListener('click', toggleMute);
btnPause.addEventListener('click', togglePause);
if (btnDaily) {
  btnDaily.addEventListener('click', () => {
    audio.unlock();
    setDailyMode(!dailyMode);
  });
}
if (btnPostcardSave) {
  btnPostcardSave.addEventListener('click', () => {
    if (!postcardPreview) return;
    try {
      const url = postcardPreview.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = 'starlight-postcard.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {}
  });
}

window.addEventListener('resize', computeViewport);

computeViewport();
ensureWorldAhead(state);
renderDailyStrip();
renderLiveryStrips();
syncOverlays();
updateHud();


const btnNova = document.getElementById('btn-nova');
const novaFillEl = document.getElementById('nova-fill');
const blessingOverlay = document.getElementById('blessing-overlay');
const blessingCardsEl = document.getElementById('blessing-cards');
const blessingTimerBar = document.getElementById('blessing-timer-bar');
let renderedDraftRef = null;

function syncNovaButton() {
  if (!btnNova) return;
  const pct = Math.max(0, Math.min(100, Math.round(state.novaCharge || 0)));
  if (novaFillEl) novaFillEl.style.height = `${pct}%`;
  const active = Boolean(state.novaState && state.novaState.phase !== 'IDLE');
  btnNova.classList.toggle('active', active);
  btnNova.classList.toggle('ready', !active && pct >= 100);
}

function tryActivateNova() {
  if (state.mode !== 'PLAYING') return false;
  if (activateAuroraNova(state)) {
    audio.handleEvents([{ type: 'AURORA_NOVA' }], state);
    fx.stepFx([{ type: 'AURORA_NOVA' }], state, 0.016);
    syncNovaButton();
    return true;
  }
  return false;
}

if (btnNova) {
  btnNova.addEventListener('click', (e) => {
    e.stopPropagation();
    tryActivateNova();
  });
}

function syncBlessingOverlay(dt) {
  if (!blessingOverlay || !blessingCardsEl) return;
  const draft = state.blessingDraft;
  if (!draft || !draft.active || state.mode !== 'PLAYING') {
    blessingOverlay.classList.add('hidden');
    renderedDraftRef = null;
    return;
  }
  blessingOverlay.classList.remove('hidden');
  if (renderedDraftRef !== draft) {
    renderedDraftRef = draft;
    blessingCardsEl.innerHTML = '';
    draft.choices.forEach((b, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'blessing-card';
      btn.innerHTML = `<span class="blessing-key">${idx + 1}</span><span class="blessing-glyph" style="border-color:${b.accent}">${b.glyph}</span><span class="blessing-name">${b.name}</span><span class="blessing-tag">${b.tag}</span>`;
      btn.addEventListener('click', () => {
        if (pickBlessingByIndex(state, idx)) {
          audio.handleEvents([{ type: 'BLESSING_PICKED', id: b.id }], state);
          syncBlessingOverlay(0);
        }
      });
      blessingCardsEl.appendChild(btn);
    });
  }
  if (dt > 0) {
    const picked = stepBlessingDraft(state, dt);
    if (picked) {
      audio.handleEvents([{ type: 'BLESSING_PICKED' }], state);
      blessingOverlay.classList.add('hidden');
      renderedDraftRef = null;
      return;
    }
  }
  if (blessingTimerBar) {
    const frac = Math.max(0, Math.min(1, draft.timer / (draft.duration || 6)));
    blessingTimerBar.style.transform = `scaleX(${frac.toFixed(3)})`;
  }
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyE' || e.code === 'KeyQ') {
    tryActivateNova();
    return;
  }
  if (state.blessingDraft && state.blessingDraft.active) {
    if (e.code === 'Digit1') { pickBlessingByIndex(state, 0); audio.handleEvents([{ type: 'BLESSING_PICKED' }], state); syncBlessingOverlay(0); return; }
    if (e.code === 'Digit2') { pickBlessingByIndex(state, 1); audio.handleEvents([{ type: 'BLESSING_PICKED' }], state); syncBlessingOverlay(0); return; }
    if (e.code === 'Digit3') { pickBlessingByIndex(state, 2); audio.handleEvents([{ type: 'BLESSING_PICKED' }], state); syncBlessingOverlay(0); return; }
  }
  if (state.diveIntroTimer > 0 && (e.code === 'Space' || e.code === 'Enter')) {
    state.diveIntroTimer = 0;
  }
});

// Expose lightweight deterministic visual verification hooks
window.__STARLIGHT_TEST__ = window.__STARLIGHT_TEST__ || {};
Object.assign(window.__STARLIGHT_TEST__, {
  getState: () => state,
  triggerChargeSlamForTest() {
    state.diveIntroTimer = 0;
    const ev = { type: 'CHARGE_SLAM', x: state.sleigh.worldX, y: CONSTANTS.GROUND_Y - 130, points: 240 };
    fx.stepFx([ev], state, 0.016);
  },
  triggerIceAndFireworkForTest() {
    state.diveIntroTimer = 0;
    if (state.chimneys && state.chimneys.length > 0) {
      const c = state.chimneys.find((x) => x.cx > state.camX + 120 && x.cx < state.camX + state.viewW - 120) || state.chimneys[0];
      c.type = 'ICE_SEALED';
      c.lidBroken = false;
      c.resolved = false;
      fx.stepFx([{ type: 'ICE_SHATTER', x: c.cx, y: c.topY, points: 120 }], state, 0.016);
    }
    spawnSkyFirework(state, { screenX: (state.viewW || 1280) * 0.62, y: 420, warnTimer: 1.0 });
  },
  triggerBlessingDraftForTest() {
    state.diveIntroTimer = 0;
    startBlessingDraft(state);
    syncBlessingOverlay(0);
  },
  triggerNovaActiveForTest() {
    state.diveIntroTimer = 0;
    state.novaCharge = 100;
    tryActivateNova();
    stepAuroraNovaState(state, 0.3);
    syncNovaButton();
  },
});

const loop = createLoop({
  fixedDt: CONSTANTS.FIXED_DT,
  maxFrameDt: CONSTANTS.MAX_FRAME_DT,
  step(dt) {
    input.moveX = readMoveInput();
    input.dropHeld = keyDropHeld || pointerDropHeld;

    const novaStep = stepAuroraNovaState(state, dt);
    if (novaStep.ended) {
      audio.handleEvents([{ type: 'AURORA_NOVA_END', burstBonus: novaStep.burstBonus }], state);
      fx.stepFx([{ type: 'AURORA_NOVA_END', burstBonus: novaStep.burstBonus }], state, dt);
    }
    syncNovaButton();
    syncBlessingOverlay(dt);
    const simDt = state.blessingDraft && state.blessingDraft.active ? 0 : dt * (novaStep.timeScale || 1.0);
    const events = stepSimulation(state, input, simDt);
    input.dropPressed = false;
    input.dropReleased = false;
    input.heavyInstant = false;

    if (state.mode === 'GAME_OVER') {
      rematchCtrl.tick(dt);
      syncRematchButton();
    }
    if (state.mode === 'PLAYING') {
      pbRecorder.record(state.elapsedSec, state.sleigh.screenX, state.sleigh.y, state.score, dt);
      if (pondSkim.timer > 0) {
        pondSkim.timer = Math.max(0, pondSkim.timer - dt);
      }
      if (Array.isArray(pondSkim.sparkles) && pondSkim.sparkles.length > 0) {
        let w = 0;
        for (let i = 0; i < pondSkim.sparkles.length; i++) {
          const sp = pondSkim.sparkles[i];
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.life -= dt;
          if (sp.life > 0) pondSkim.sparkles[w++] = sp;
        }
        pondSkim.sparkles.length = w;
      }
      const isPondVisible = (state.waveCycle || 0) % 2 !== 0;
      const pondX = getFrozenPondX(state.viewW, state.camX);
      const skim = checkPondSkim({
        pondX,
        pondHalfW: 132,
        sleighScreenX: state.sleigh.screenX,
        gifts: state.gifts,
        camX: state.camX,
        nowSec: state.elapsedSec,
        lastSkimSec: pondSkim.lastSec,
        isPondVisible,
      });
      if (skim.triggered) {
        pondSkim.lastSec = state.elapsedSec;
        pondSkim.timer = 1.15;
        pondSkim.hitX = skim.hitX;
        pondSkim.sparkles = createPondSkimSparkles(skim.source, skim.hitX);
        audio.handleEvents([{ type: 'POND_SKIM' }], state);
      }
      state.pondSkim = pondSkim;
    }
    if (events.length > 0) {
      audio.handleEvents(events, state);
      haptics.handleEvents(events);
      fx.stepFx(events, state, dt);
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev.type === 'GAME_OVER' || ev.type === 'DAWN_COMPLETE') {
          saveBestScore(state.bestScore);
          if (dailyMode && !activeRoomCode) {
            saveDailyScore(getTodayUtcKey(), state.score);
            renderDailyStrip();
          }
          const nextUnlocks = computeLiveryUnlocks(liveryData.unlocked, {
            dawnComplete: Boolean(state.dawnComplete),
            bellsRung: state.stats?.bellsRung || 0,
            lanternsRung: state.stats?.lanternsRung || 0,
            dailyCompleted: dailyMode && !activeRoomCode,
          });
          if (nextUnlocks.length !== liveryData.unlocked.length) {
            liveryData.unlocked = nextUnlocks;
            saveLiveryData(liveryData);
          }
          if (!activeRoomCode && (!pbGhostData || state.score >= pbGhostData.score)) {
            pbRecorder.record(state.elapsedSec, state.sleigh.screenX, state.sleigh.y, state.score, 0, true);
            const saved = pbRecorder.finalize(state.score, state.selectedLivery);
            if (saved && savePbGhost(saved)) pbGhostData = saved;
          }
          renderLiveryStrips();
          syncOverlays();
        }
        // Co-op Star-Bridge charge from local PERFECT_DROP / WISHING_BELL / LANTERN_RUNG
        if (
          coopMode &&
          activeRoomCode &&
          (ev.type === 'PERFECT_DROP' || ev.type === 'BELL_RUNG' || ev.type === 'BELL_SHATTER_RING' || ev.type === 'LANTERN_RUNG')
        ) {
          const ghosts = roomClient.getGhosts();
          if (ghosts.length > 0 && typeof fx.spawnStarBridge === 'function') {
            fx.spawnStarBridge(state.sleigh.screenX, state.sleigh.y, ghosts[0].screenX, ghosts[0].y, 1.15, ghosts[0].id);
          }
          audio.handleEvents([{ type: 'STAR_BRIDGE' }], state);
          const res = chargeStarBridge(state, 1);
          if (res.novaTriggered) {
            audio.handleEvents([{ type: 'AURORA_NOVA' }], state);
            fx.stepFx([{ type: 'AURORA_NOVA' }], state, dt);
            roomClient.sendEvent('AURORA_NOVA', state.sleigh.screenX, state.sleigh.y, 0);
          }
        }
        // Co-op Gift-Echo rebound bounce & catch broadcast
        if (ev.type === 'ROOF_THUD' && ev.giftType === 'STANDARD_RED' && coopMode && activeRoomCode) {
          roomClient.sendEvent('ECHO_BOUNCE', ev.screenX, ev.y, 0, {
            screenX: ev.screenX,
            vx: ev.vx,
            vy: ev.vy,
            echoId: ev.giftId,
          });
        }
        if (ev.type === 'ECHO_CATCH' && coopMode && activeRoomCode) {
          roomClient.sendEvent('ECHO_CATCH', ev.screenX, ev.y, ev.points || CONSTANTS.ECHO_CATCH_SCORE);
          if (ev.novaTriggered) {
            audio.handleEvents([{ type: 'AURORA_NOVA' }], state);
            fx.stepFx([{ type: 'AURORA_NOVA' }], state, dt);
            roomClient.sendEvent('AURORA_NOVA', state.sleigh.screenX, state.sleigh.y, 0);
          }
        }
      }
    } else {
      fx.stepFx(null, state, dt);
    }

    if (activeRoomCode) {
      roomClient.tick(dt);
      if (state.mode === 'PLAYING') {
        const scarfHead = state.scarf.nodes[0];
        const scarfTail = state.scarf.nodes[Math.min(3, state.scarf.nodes.length - 1)];
        const scarfAngle = scarfHead && scarfTail ? Math.atan2(scarfTail.y - scarfHead.y, scarfHead.x - scarfTail.x) : 0;
        roomClient.sendState({
          screenX: state.sleigh.screenX,
          y: state.sleigh.y,
          vx: state.sleigh.vx,
          vy: 0,
          scarfAngle,
          score: state.score,
          combo: state.combo,
          fever: state.feverActive,
          lives: state.lives,
          livery: state.selectedLivery,
        });
        for (let i = 0; i < events.length; i++) {
          const ev = events[i];
          if (
            ev.type === 'GIFT_DROPPED' ||
            ev.type === 'GIFT_SCORED' ||
            ev.type === 'PERFECT_DROP' ||
            ev.type === 'LID_SHATTERED' ||
            ev.type === 'LID_BLOCKED' ||
            ev.type === 'FEVER_START' ||
            ev.type === 'LIFE_LOST' ||
            ev.type === 'LANTERN_RUNG' ||
            ev.type === 'BELL_RUNG' ||
            ev.type === 'BELL_SHATTER_RING'
          ) {
            roomClient.sendEvent(
              ev.type,
              state.sleigh.screenX,
              state.sleigh.y,
              ev.points || 0,
              ev.type === 'GIFT_DROPPED' ? { giftType: ev.giftType } : null
            );
          }
        }
      }
    }

    audio.updateAmbience(state);
    updateHud();
  },
  render(alpha) {
    const prediction = state.mode === 'PLAYING' ? predictDropImpact(state) : null;
    const cameraArc = state.mode === 'PLAYING' ? predictCameraArcPoints(state) : null;
    const liveGhosts = activeRoomCode ? roomClient.getGhosts() : [];
    let ghostsToDraw = liveGhosts.length > 0 ? liveGhosts : null;
    if (!ghostsToDraw && state.mode === 'PLAYING' && !activeRoomCode && pbGhostData) {
      const pbSample = samplePbGhost(pbGhostData, state.elapsedSec);
      if (pbSample) ghostsToDraw = [pbSample];
    }
    renderFrame(ctx, state, fx, viewport, alpha, prediction, cameraArc, ghostsToDraw);
  },
});

loop.start();

// Read-only telemetry handle for automated QA verification
window.__starlight = {
  getState: () => ({
    mode: state.mode,
    score: state.score,
    lives: state.lives,
    combo: state.combo,
    waveId: state.waveId,
    waveCycle: state.waveCycle,
    dawnProgress: state.dawnProgress,
    endlessMode: state.endlessMode,
    weatherEvent: state.weatherEvent ? { ...state.weatherEvent } : null,
    feverActive: state.feverActive,
    giftsInFlight: state.gifts.length,
    chimneys: state.chimneys.length,
    windAccel: state.windAccel,
    viewport: { ...viewport },
  }),
  startRun,
  triggerHeavyInstant: () => { input.heavyInstant = true; },
  triggerTapDrop: () => { input.dropPressed = true; input.dropReleased = true; },
  setFeverPreview: () => {
    state.feverActive = true;
    state.feverTimer = CONSTANTS.FEVER_DURATION;
    state.score = Math.max(state.score, 1250);
    state.combo = 6;
    audio.updateAmbience(state);
    updateHud();
  },
  setWindForTest: (w) => { state.windAccel = w; state.windTarget = w; state.windDir = Math.sign(w); },
  predictNow: () => predictDropImpact(state),
  getRoomStatus: () => roomClient.getStatus(),
  injectNetPacket: (pkt) => roomClient.injectPacket(pkt),
  getHousesSnapshot: () => state.houses.map((h) => ({
    style: h.style,
    x: Math.round(h.x),
    w: Math.round(h.w),
    peakY: Math.round(h.peakY),
    eaveY: Math.round(h.eaveY),
    spirePeakY: Math.round(h.spirePeakY ?? h.peakY),
  })),
  setHousesForShowcase: (houses, chimneys) => {
    state.houses.length = 0;
    state.chimneys.length = 0;
    houses.forEach((h) => state.houses.push(h));
    if (chimneys) chimneys.forEach((c) => state.chimneys.push(c));
    state.camX = 0;
    state.prevCamX = 0;
  },
  setScoreForTest: (sc) => { state.score = sc; updateHud(); },
  triggerShootingStar: (opts) => fx.triggerShootingStar(opts),
  triggerChimneyGlow: (idx = 0) => {
    const ch = state.chimneys[idx];
    if (ch) {
      ch.glowTimer = 0.62;
      fx.triggerSnowCapPuff(ch.cx, ch.topY, 9);
    }
  },
  spawnLanternForTest: (type, screenX, y) => {
    return spawnLanternIfRoom(state, type, state.camX + screenX, y);
  },
  triggerBellShockwaveForTest: (screenX, y) => {
    fx.stepFx([{ type: 'BELL_SHATTER_RING', x: state.camX + screenX, y, points: 120 }], state, 0.016);
  },
  getChimneysScreen: () => state.chimneys.map((c, i) => ({
    i,
    type: c.type,
    sx: Math.round(c.cx - state.camX),
    topY: Math.round(c.topY),
    resolved: c.resolved,
  })),
  getLanternsScreen: () => (state.lanterns || []).map((l) => ({
    id: l.id,
    type: l.type,
    sx: Math.round(l.x - state.camX),
    y: Math.round(l.y),
    hit: l.hit,
  })),
  setDailyMode,
  triggerGameOverPreview: (overrides = {}) => {
    if (overrides.daily !== undefined) setDailyMode(Boolean(overrides.daily));
    state.score = overrides.score ?? 2480;
    state.bestScore = Math.max(state.bestScore, overrides.bestScore ?? 2480);
    state.perfectCount = overrides.perfectDrops ?? 9;
    state.lidsShattered = overrides.lidsShattered ?? 4;
    state.stats = {
      bellsRung: overrides.bellsRung ?? 3,
      lanternsRung: overrides.lanternsRung ?? 5,
      goldenWishHits: overrides.goldenWishHits ?? 2,
      lidsShattered: overrides.lidsShattered ?? 4,
      perfectDrops: overrides.perfectDrops ?? 9,
      maxCombo: overrides.maxCombo ?? 11,
    };
    if (overrides.partnerScore !== undefined) lastPartnerScore = overrides.partnerScore;
    if (dailyMode && !activeRoomCode) {
      saveDailyScore(getTodayUtcKey(), state.score);
      renderDailyStrip();
    }
    state.mode = 'GAME_OVER';
    syncOverlays();
  },
  setSleighXForTest: (screenX) => {
    state.sleigh.screenX = screenX;
    state.sleigh.worldX = state.camX + screenX;
  },
  setCoopMode,
  setBridgeChargeForTest: (v) => { state.bridgeCharge = Math.max(0, Math.min(CONSTANTS.BRIDGE_CHARGE_MAX, v)); updateHud(); },
  spawnStarBridgeForTest: (x1, y1, x2, y2, life = 1.6) => {
    if (typeof fx.spawnStarBridge === 'function') fx.spawnStarBridge(x1, y1, x2, y2, life);
  },
  spawnGhostGiftForTest: (sx, sy, giftType = 'STANDARD_RED') => {
    if (typeof fx.spawnGhostGift === 'function') fx.spawnGhostGift(sx, sy, giftType, 0);
  },
  spawnEchoGiftForTest: (screenX, y, vx = 0, vy = -120) => {
    return spawnEchoGift(state, { screenX, y, vx, vy });
  },
  getEchoGifts: () => (state.echoGifts || []).map((g) => ({ ...g })),
  setGoldenChainForTest: (idx = 0, timer = 4.2) => {
    const ch = state.chimneys[idx];
    if (ch) ch.goldenChainTimer = timer;
  },
  setLiveryForTest: (id) => {
    const clean = sanitizeLiveryId(id);
    if (!liveryData.unlocked.includes(clean)) liveryData.unlocked.push(clean);
    selectLivery(clean);
  },
  unlockAllLiveriesForTest: () => {
    liveryData.unlocked = [...LIVERY_ORDER];
    saveLiveryData(liveryData);
    renderLiveryStrips();
  },
  emitEmoteForTest: (id) => {
    lastLocalEmoteAt = -Infinity;
    return emitLocalEmote(id);
  },
  setPbGhostForTest: (pb) => {
    pbGhostData = pb;
  },
  setElapsedForTest: (sec) => {
    state.elapsedSec = sec;
  },
  setReducedMotionForTest: (on) => {
    fx.setReducedMotion(Boolean(on));
    return fx.isReducedMotion();
  },
  spawnWishStarForTest: (opts = null) => {
    const ws = spawnWishStar(state, opts);
    if (ws) {
      const dir = ws.vx >= 0 ? -1 : 1;
      for (let i = 0; i < 14; i++) {
        ws.trail.push({ x: ws.screenX + dir * i * 9, y: ws.y + Math.sin(i * 0.45) * 3 });
      }
    }
    return ws;
  },
  setCycleForTest: (c) => { state.waveCycle = c; },
  triggerPondSkimForTest: (hitX = null, source = 'gift') => {
    const px = hitX !== null ? hitX : getFrozenPondX(state.viewW, state.camX);
    pondSkim.lastSec = state.elapsedSec;
    pondSkim.timer = 0.92;
    pondSkim.hitX = px;
    pondSkim.sparkles = createPondSkimSparkles(source, px);
    state.pondSkim = pondSkim;
    return { hitX: px, timer: pondSkim.timer, sparkleCount: pondSkim.sparkles.length };
  },
  triggerAuroraNovaForTest: () => {
    const opened = triggerAuroraNova(state);
    audio.handleEvents([{ type: 'AURORA_NOVA' }], state);
    fx.stepFx([{ type: 'AURORA_NOVA' }], state, 0.016);
    return opened;
  },
  triggerDawnFinalePreview: (overrides = {}) => {
    state.dawnTriggered = true;
    state.dawnActive = false;
    state.dawnProgress = 1;
    state.dawnComplete = true;
    state.waveCycle = CONSTANTS.DAWN_CYCLES_REQUIRED;
    state.score = overrides.score ?? 4820;
    state.bestScore = Math.max(state.bestScore, overrides.bestScore ?? 4820);
    state.perfectCount = overrides.perfectDrops ?? 18;
    state.lidsShattered = overrides.lidsShattered ?? 7;
    state.stats = {
      bellsRung: overrides.bellsRung ?? 6,
      lanternsRung: overrides.lanternsRung ?? 9,
      goldenWishHits: overrides.goldenWishHits ?? 4,
      lidsShattered: overrides.lidsShattered ?? 7,
      perfectDrops: overrides.perfectDrops ?? 18,
      maxCombo: overrides.maxCombo ?? 16,
    };
    state.mode = 'GAME_OVER';
    fx.stepFx([{ type: 'DAWN_COMPLETE' }], state, 0.016);
    syncOverlays();
  },
  setWeatherForTest: (id, timer = CONSTANTS.WEATHER_DURATION, spawnBanner = true) => {
    rollWeatherEvent(state, id);
    if (state.weatherEvent) {
      state.weatherEvent.timer = timer;
    }
    if (spawnBanner) {
      fx.stepFx([{ type: 'WEATHER_START', id }], state, 0.016);
    }
    if (id === 'POLAR_SQUALL') {
      state.windDir = 1;
      state.windAccel = 142;
      state.windTarget = 142;
    } else if (id === 'SILVER_STARFALL') {
      state.windDir = 0;
      state.windAccel = 0;
      state.windTarget = 0;
    }
    updateHud();
    return state.weatherEvent;
  },
  setEndlessForTest: (on = true, dawnProgress = 0.25) => {
    state.endlessMode = Boolean(on);
    state.dawnProgress = clamp(dawnProgress, 0, 1);
    syncOverlays();
    updateHud();
  },
};
