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
  TOY_WHEEL_ORDER,
  selectToyGift,
  cycleToyGift,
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
  startBelltowerBoss,
  hitBelltower,
  startExpressMode,
  loadPuzzleLevel,
  rewindPuzzleLevel,
  predictSlingshotArc,
  MAPS,
  MAP_ORDER,
  DEFAULT_MAP_ID,
  getMapSpec,
  applyMapRules,
  spawnCrownChimney,
  handleCrownHit,
  triggerRelaySaveBell,
  ringRelaySaveBell,
  pickBlessingByIndex,
  stepBlessingDraft,
} from './world/index.js';
import {
  createFxController,
  renderFrame,
} from './render/index.js';
import { getFrozenPondX, checkPondSkim, createPondSkimSparkles } from './render/village.js';
import * as sleighRender from './render/sleigh.js';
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
import {
  createRatchetChargeState,
  resetRatchetCharge,
  stepRatchetCharge,
} from './world/feel/ratchet_charge.js';
import {
  createInputBuffer,
  clearBuffer,
  queueInput,
  queueHeavyInput,
  stepInputBuffer,
} from './world/feel/input_buffer.js';
import {
  readSafeAreaInsetBottom,
  filterTouchPoint,
  applyMicroDeadzone,
} from './input/mobile_blind_zone.js';
import {
  createKittyQuipTracker,
  resetKittyQuipTracker,
  tryTriggerKittyQuip,
  stepKittyQuip,
} from './world/kitty_quip.js';
import {
  createDailyErrandForRun,
  isDailyErrandIntroVisible,
  evaluateDailyErrand,
  consumeDailyErrandRemark,
} from './world/daily_errand.js';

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
let _lastDropRingOffset = '';
let _lastDropRingStroke = '';
let _lastHudComboKey = '';
let _lastHudComboTier = 0;
let _lastGameOverMode = false;
// R5-T07: updateHud() dirty-cache keys (0.5% quantized bars, scaleX transform)
let _lastHudScoreText = '';
let _lastHudLives = -1;
let _lastHudSparks = -1;
let _lastHudMissKey = '';
let _lastWindArrowKey = '';
let _lastWindBarsKey = '';
let _lastWindTelegraphActive = false;
let _lastWindDir = 0;
let _lastFeverBarScale = '';
let _lastFeverActive = null;
let _lastVersusVisible = null;
let _lastVsSelfScore = '';
let _lastVsPeerScore = '';
let _lastVsSelfLeads = null;
let _lastVsPeerLeads = null;
let _lastBridgeVisible = null;
let _lastBridgeBarScale = '';
let _lastDailyPillKey = '';
let _lastWeatherVisible = null;
let _lastWeatherId = '';
let _lastWeatherBarScale = '';
const _quantizeBarScale = (ratio) => (Math.round(clamp(ratio, 0, 1) * 200) / 200).toFixed(3);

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
const toyDial = document.getElementById('toy-dial');
const btnEmoteToggle = document.getElementById('btn-emote-toggle');
let emoteDrawerOpen = false;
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

if (btnEmoteToggle) {
  btnEmoteToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    emoteDrawerOpen = !emoteDrawerOpen;
    btnEmoteToggle.setAttribute('aria-expanded', emoteDrawerOpen ? 'true' : 'false');
    btnEmoteToggle.classList.toggle('open', emoteDrawerOpen);
    syncOverlays();
  });
}
if (emoteBar) {
  emoteBar.querySelectorAll('.emote-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.unlock();
      emitLocalEmote(btn.dataset.emote);
      if (viewport.mode === 'portrait' && emoteDrawerOpen && btn.id !== 'btn-nova') {
        emoteDrawerOpen = false;
        if (btnEmoteToggle) {
          btnEmoteToggle.setAttribute('aria-expanded', 'false');
          btnEmoteToggle.classList.remove('open');
        }
        syncOverlays();
      }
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
    mapId: state.mapId || selectedMapId,
    blessings: state.blessings || [],
    dawnBellringer: Boolean(state.dawnBellringer),
    activePact: state.activePact || null,
    puzzleMaster: Boolean(state.puzzleMaster),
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

const ratchetState = createRatchetChargeState();
const inputBuffer = createInputBuffer({ preBufferSec: CONSTANTS.INPUT_BUFFER_SEC });
const kittyQuipTracker = createKittyQuipTracker();
let activeDailyErrand = null;
let dailyErrandRemark = null;
let perfectStreak = 0;

let _cachedSafeAreaBottom = 0;

function readCurrentSafeAreaBottom() {
  return readSafeAreaInsetBottom();
}

function getHudBusyFlags() {
  const weatherBadgeActive = Boolean(hudWeatherBadge && !hudWeatherBadge.classList.contains('hidden'));
  const versusActive = Boolean(hudVersus && !hudVersus.classList.contains('hidden'));
  const puzzleHudActive = Boolean(puzzleHudEl && !puzzleHudEl.classList.contains('hidden'));
  return {
    weatherBadgeActive,
    versusActive,
    puzzleHudActive,
    isMultiplayer: Boolean(activeRoomCode),
  };
}

const keys = new Set();
let keyDropHeld = false;
let pointerDropHeld = false;
let railPointerId = null;
let railStartX = 0;
let railMoveX = 0;

function computeViewport() {
  _cachedSafeAreaBottom = readCurrentSafeAreaBottom();
  const cssW = Math.max(320, window.innerWidth || 1280);
  const cssH = Math.max(320, window.innerHeight || 720);
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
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
    touchDock.style.height = `${Math.round(dockCssH)}px`;
    touchDock.classList.toggle('active', state.mode === 'PLAYING');
  } else {
    touchDock.classList.remove('active');
    touchDock.style.height = '';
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
  const isPlaying = state.mode === 'PLAYING';
  const isPortraitMode = viewport.mode === 'portrait';
  if (!isPlaying && emoteDrawerOpen) {
    emoteDrawerOpen = false;
    if (btnEmoteToggle) {
      btnEmoteToggle.setAttribute('aria-expanded', 'false');
      btnEmoteToggle.classList.remove('open');
    }
  }
  if (touchDock) touchDock.classList.toggle('active', isPortraitMode && isPlaying);
  if (toyDial) toyDial.classList.toggle('hidden', !isPlaying);
  if (btnEmoteToggle) btnEmoteToggle.classList.toggle('hidden', !(isPortraitMode && isPlaying));
  if (emoteBar) emoteBar.classList.toggle('hidden', !isPlaying || (isPortraitMode && !emoteDrawerOpen));
  const _pHud = document.getElementById('puzzle-hud');
  if (_pHud) {
    const showPuzzle = state.mode === 'PLAYING' && Boolean(state.puzzle && state.puzzle.active);
    _pHud.classList.toggle('hidden', !showPuzzle);
  }
  const _eConv = document.getElementById('express-conveyor');
  if (_eConv) {
    const showExpress = state.mode === 'PLAYING' && Boolean(state.expressMode && state.expressMode.active);
    _eConv.classList.toggle('hidden', !showExpress);
  }
  document.querySelectorAll('#toy-dial .toy-btn').forEach((b, i) => {
    const activeToy = state.selectedToy || state.nextGiftType;
    const byType = TOY_WHEEL_ORDER.indexOf(activeToy);
    const idx = byType >= 0 ? byType : (Number.isFinite(state.toyWheelIndex) ? state.toyWheelIndex : 0);
    b.classList.toggle('active', i === idx);
  });
  pauseOverlay.classList.toggle('hidden', state.mode !== 'PAUSED');
  gameoverOverlay.classList.toggle('hidden', state.mode !== 'GAME_OVER');
  roomWidget.classList.toggle('hidden', state.mode !== 'TITLE');
  if (state.mode !== 'TITLE') roomPopover.classList.add('hidden');
  if (hudDailyPill) {
    const showDaily = dailyMode && activeRoomCode === '' && state.mode !== 'TITLE';
    const showEndless = Boolean(state.endlessMode) && state.mode !== 'TITLE';
    hudDailyPill.classList.toggle('hidden', !showDaily && !showEndless);
    hudDailyPill.classList.toggle('endless', showEndless);
    _lastDailyPillKey = '';
    if (showEndless) {
      hudDailyPill.textContent = showDaily ? `DAILY ${getTodayUtcKey()} · ∞` : '∞';
    } else if (showDaily) {
      hudDailyPill.textContent = `DAILY ${getTodayUtcKey()}`;
    }
  }
  if (state.mode === 'GAME_OVER') {
    const isDawnComplete = Boolean(state.dawnComplete);
    if (goHeading) {
      const baseHeading = isDawnComplete ? 'DAWN COMPLETE' : 'NIGHT COMPLETE';
      goHeading.textContent = dailyErrandRemark ? `${baseHeading} · ${dailyErrandRemark}` : baseHeading;
      goHeading.classList.toggle('dawn-complete', isDawnComplete);
    }
    if (btnEndless) {
      btnEndless.classList.toggle('hidden', !isDawnComplete);
    }
    goScore.textContent = String(state.score);
    goBest.textContent = String(state.bestScore);
    goPerfects.textContent = String(state.perfectCount);
    goLids.textContent = String(state.lidsShattered);
    if (!_lastGameOverMode) {
      if (goScore && goScore.classList) {
        goScore.classList.remove('settle-pop');
        void goScore.offsetWidth;
        goScore.classList.add('settle-pop');
      }
      if (goBest && goBest.classList) {
        goBest.classList.remove('settle-pop');
        if (state.score >= state.bestScore && state.score > 0) {
          void goBest.offsetWidth;
          goBest.classList.add('settle-pop');
        }
      }
    }
    _lastGameOverMode = true;
    updatePostcardPreview();
  } else if (_lastGameOverMode) {
    _lastGameOverMode = false;
    if (goScore && goScore.classList) goScore.classList.remove('settle-pop');
    if (goBest && goBest.classList) goBest.classList.remove('settle-pop');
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
  keyDropHeld = false;
  pointerDropHeld = false;
  input.dropPressed = false;
  input.dropReleased = false;
  input.heavyInstant = false;
  railPointerId = null;
  railMoveX = 0;
  if (dropBtn && dropBtn.classList) dropBtn.classList.remove('pressed');
  if (steerKnob && steerKnob.style) steerKnob.style.transform = 'translateX(0px)';
  _lastWindTelegraphActive = false;
  _lastWindDir = 0;
  if (hudWindArrow && hudWindArrow.classList) hudWindArrow.classList.remove('wind-pulse');
  resetRatchetCharge(ratchetState);
  clearBuffer(inputBuffer);
  resetKittyQuipTracker(kittyQuipTracker);
  perfectStreak = 0;
  dailyErrandRemark = null;
  activeDailyErrand = createDailyErrandForRun({
    mode: 'classic',
    mapId: state.mapId || selectedMapId,
    isMultiplayer: Boolean(activeRoomCode),
    expressActive: Boolean(expressModeSelected || (state.expressMode && state.expressMode.active)),
    puzzleActive: Boolean(state.puzzle && state.puzzle.active),
    coopActive: Boolean(coopMode && activeRoomCode),
    versusActive: Boolean(activeRoomCode && !coopMode),
    startedAtMs: (state.elapsedSec || 0) * 1000,
    seed,
  });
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
    audio.setPaused(true);
    syncOverlays();
  } else if (state.mode === 'PAUSED') {
    transitionMode(state, 'PLAYING');
    audio.setPaused(false);
    audio.resumeFromBackground();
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
  const scoreStr = String(state.score);
  if (scoreStr !== _lastHudScoreText) {
    hudScore.textContent = scoreStr;
    _lastHudScoreText = scoreStr;
  }

  const mult = 1 + Math.min(4, Math.floor(state.combo / 3));
  const comboTier = state.feverActive ? (100 + mult) : (mult > 1 ? mult : 0);
  const comboKey = state.feverActive ? `F:${mult}` : (mult > 1 ? `M:${mult}` : 'H');
  if (comboKey !== _lastHudComboKey) {
    const shouldPop = comboTier > _lastHudComboTier && comboTier > 0;
    if (state.feverActive) {
      hudCombo.textContent = `✦ ×${(mult * 1.5).toFixed(1)}`;
      hudCombo.classList.add('fever');
      hudCombo.classList.remove('hidden');
    } else if (mult > 1) {
      hudCombo.textContent = `×${mult}`;
      hudCombo.classList.remove('fever');
      hudCombo.classList.remove('hidden');
    } else {
      hudCombo.classList.remove('fever', 'combo-pop');
      hudCombo.classList.add('hidden');
    }
    if (shouldPop && hudCombo.classList) {
      hudCombo.classList.remove('combo-pop');
      void hudCombo.offsetWidth;
      hudCombo.classList.add('combo-pop');
    }
    _lastHudComboKey = comboKey;
    _lastHudComboTier = comboTier;
  }

  // Lives (star lanterns) — dirty cached
  if (state.lives !== _lastHudLives) {
    const lifeEls = hudLives.children;
    for (let i = 0; i < lifeEls.length; i++) {
      lifeEls[i].classList.toggle('lost', i >= state.lives);
    }
    _lastHudLives = state.lives;
  }

  // Spark pips (golden wish progress) — dirty cached
  if (state.sparks !== _lastHudSparks) {
    const sparkEls = hudSparks.children;
    for (let i = 0; i < sparkEls.length; i++) {
      sparkEls[i].classList.toggle('lit', i < state.sparks);
    }
    _lastHudSparks = state.sparks;
  }

  // Miss pips (pulsing amber/coral warning at 2/3 misses) — dirty cached
  const nearMissLimit = state.consecutiveMisses >= 2;
  const missKey = `${state.consecutiveMisses}:${nearMissLimit ? 1 : 0}`;
  if (missKey !== _lastHudMissKey) {
    const missEls = hudMisses.children;
    for (let i = 0; i < missEls.length; i++) {
      missEls[i].classList.toggle('warn', i < state.consecutiveMisses);
      missEls[i].classList.toggle('pulse-warn', nearMissLimit && i < state.consecutiveMisses);
    }
    _lastHudMissKey = missKey;
  }

  // Wind arrow & intensity bars — dirty cached
  const isWindTelegraph = state.windTelegraphTimer > 0;
  const windVal = isWindTelegraph ? state.windTarget : state.windAccel;
  const absWind = Math.abs(windVal);
  const windDirSign = absWind < 8 ? 0 : (windVal > 0 ? 1 : -1);
  const telegraphEdge = isWindTelegraph && !_lastWindTelegraphActive;
  const windDirFlipped = windDirSign !== 0 && _lastWindDir !== 0 && windDirSign !== _lastWindDir;
  if ((telegraphEdge || windDirFlipped) && hudWindArrow && hudWindArrow.classList) {
    hudWindArrow.classList.remove('wind-pulse');
    void hudWindArrow.offsetWidth;
    hudWindArrow.classList.add('wind-pulse');
  }
  _lastWindTelegraphActive = isWindTelegraph;
  if (windDirSign !== 0) _lastWindDir = windDirSign;
  const arrowOpacity = absWind < 8 ? '0.35' : (isWindTelegraph ? '1' : '0.88');
  const arrowTransform = (absWind < 8 || windVal > 0) ? 'rotate(0deg)' : 'rotate(180deg)';
  const windArrowKey = `${arrowOpacity}:${arrowTransform}`;
  if (windArrowKey !== _lastWindArrowKey) {
    hudWindArrow.style.opacity = arrowOpacity;
    hudWindArrow.style.transform = arrowTransform;
    _lastWindArrowKey = windArrowKey;
  }
  const activeBars = absWind < 12 ? 0 : (absWind < 55 ? 1 : (absWind < 105 ? 2 : 3));
  const windBarsKey = `${activeBars}:${isWindTelegraph ? 1 : 0}`;
  if (windBarsKey !== _lastWindBarsKey) {
    const bars = hudWindBars.children;
    for (let i = 0; i < bars.length; i++) {
      bars[i].classList.toggle('on', i < activeBars);
      bars[i].classList.toggle('telegraph', isWindTelegraph && i < activeBars);
    }
    _lastWindBarsKey = windBarsKey;
  }

  // Fever progress bar — 0.5% quantized scaleX + dirty cached
  const feverRatio = state.feverActive
    ? state.feverTimer / CONSTANTS.FEVER_DURATION
    : state.feverPips / CONSTANTS.FEVER_PIPS_NEEDED;
  const feverScaleStr = _quantizeBarScale(feverRatio);
  if (feverScaleStr !== _lastFeverBarScale) {
    hudFeverBar.classList.add('scale-x');
    hudFeverBar.style.setProperty('--bar-scale', feverScaleStr);
    _lastFeverBarScale = feverScaleStr;
  }
  const feverActiveFlag = Boolean(state.feverActive);
  if (feverActiveFlag !== _lastFeverActive) {
    hudFeverBar.classList.toggle('active', feverActiveFlag);
    _lastFeverActive = feverActiveFlag;
  }

  // Compact live versus badge when another player ghost is present — dirty cached
  const ghosts = roomClient.getGhosts();
  const versusVisible = ghosts.length > 0 && state.mode === 'PLAYING';
  if (versusVisible) {
    let topGhost = ghosts[0];
    for (let i = 1; i < ghosts.length; i++) {
      if (ghosts[i].score > topGhost.score) topGhost = ghosts[i];
    }
    lastPartnerScore = topGhost.score;
    if (_lastVersusVisible !== true) {
      hudVersus.classList.remove('hidden');
      _lastVersusVisible = true;
    }
    if (scoreStr !== _lastVsSelfScore) {
      vsSelfScore.textContent = scoreStr;
      _lastVsSelfScore = scoreStr;
    }
    const peerScoreStr = String(topGhost.score);
    if (peerScoreStr !== _lastVsPeerScore) {
      vsPeerScore.textContent = peerScoreStr;
      _lastVsPeerScore = peerScoreStr;
    }
    const selfLeads = state.score > topGhost.score;
    const peerLeads = topGhost.score > state.score;
    if (selfLeads !== _lastVsSelfLeads) {
      vsSelfCrown.classList.toggle('hidden', !selfLeads);
      _lastVsSelfLeads = selfLeads;
    }
    if (peerLeads !== _lastVsPeerLeads) {
      vsPeerCrown.classList.toggle('hidden', !peerLeads);
      _lastVsPeerLeads = peerLeads;
    }
    if (bridgeTrack && hudBridgeBar) {
      const bridgeVisible = Boolean(coopMode);
      if (bridgeVisible !== _lastBridgeVisible) {
        bridgeTrack.classList.toggle('hidden', !bridgeVisible);
        _lastBridgeVisible = bridgeVisible;
      }
      const bridgeScaleStr = _quantizeBarScale((state.bridgeCharge || 0) / CONSTANTS.BRIDGE_CHARGE_MAX);
      if (bridgeScaleStr !== _lastBridgeBarScale) {
        hudBridgeBar.classList.add('scale-x');
        hudBridgeBar.style.setProperty('--bar-scale', bridgeScaleStr);
        _lastBridgeBarScale = bridgeScaleStr;
      }
    }
  } else {
    if (_lastVersusVisible !== false) {
      hudVersus.classList.add('hidden');
      _lastVersusVisible = false;
    }
    if (bridgeTrack && _lastBridgeVisible !== false) {
      bridgeTrack.classList.add('hidden');
      _lastBridgeVisible = false;
    }
  }

  // M12 Dynamic Micro-Weather badge + Endless ∞ pill — dirty cached
  if (hudDailyPill && state.mode !== 'TITLE') {
    const showDaily = dailyMode && activeRoomCode === '';
    const showEndless = Boolean(state.endlessMode);
    const dailyText = showEndless
      ? (showDaily ? `DAILY ${getTodayUtcKey()} · ∞` : '∞')
      : (showDaily ? `DAILY ${getTodayUtcKey()}` : '');
    const dailyKey = `${showDaily ? 1 : 0}:${showEndless ? 1 : 0}:${dailyText}`;
    if (dailyKey !== _lastDailyPillKey) {
      hudDailyPill.classList.toggle('hidden', !showDaily && !showEndless);
      hudDailyPill.classList.toggle('endless', showEndless);
      if (dailyText) hudDailyPill.textContent = dailyText;
      _lastDailyPillKey = dailyKey;
    }
  }
  if (hudWeatherBadge) {
    const we = state.weatherEvent;
    const active = Boolean(we && we.timer > 0 && state.mode === 'PLAYING');
    if (active !== _lastWeatherVisible) {
      hudWeatherBadge.classList.toggle('hidden', !active);
      _lastWeatherVisible = active;
    }
    if (active) {
      const weId = we.id || 'SILVER_STARFALL';
      if (weId !== _lastWeatherId) {
        const meta = WEATHER_META[weId] || WEATHER_META.SILVER_STARFALL;
        hudWeatherBadge.classList.toggle('starfall', weId === 'SILVER_STARFALL');
        hudWeatherBadge.classList.toggle('rush', weId === 'CHIMNEY_RUSH');
        hudWeatherBadge.classList.toggle('squall', weId === 'POLAR_SQUALL');
        if (hudWeatherIcon) hudWeatherIcon.textContent = meta.icon;
        if (hudWeatherLabel) hudWeatherLabel.textContent = meta.label;
        _lastWeatherId = weId;
      }
      if (hudWeatherBar) {
        const weatherScaleStr = _quantizeBarScale(we.timer / Math.max(0.01, we.duration));
        if (weatherScaleStr !== _lastWeatherBarScale) {
          hudWeatherBar.classList.add('scale-x');
          hudWeatherBar.style.setProperty('--bar-scale', weatherScaleStr);
          _lastWeatherBarScale = weatherScaleStr;
        }
      }
    }
  }

  // Mobile drop button radial forge charge arc (R4-T06: aligned to FORGE_FULL_HOLD + 3-stage ramp + dirty cache)
  if (dropRing) {
    const ins = state.inputState;
    const holdTime = ins.holding ? (ins.holdTime || 0) : 0;
    const pct = ins.holding ? clamp(holdTime / CONSTANTS.FORGE_FULL_HOLD, 0, 1) : 0;
    const circ = 226;
    const offsetStr = (circ * (1 - pct)).toFixed(2);
    const strokeColor = ins.forgeWarn
      ? '#FF6B6B'
      : (ins.forgeReady || holdTime >= CONSTANTS.FORGE_MIN_HOLD)
        ? '#FFE066'
        : '#7CCFC4';
    if (offsetStr !== _lastDropRingOffset) {
      dropRing.style.strokeDashoffset = offsetStr;
      _lastDropRingOffset = offsetStr;
    }
    if (strokeColor !== _lastDropRingStroke) {
      dropRing.style.stroke = strokeColor;
      _lastDropRingStroke = strokeColor;
      if (dropBtn && dropBtn.classList) {
        dropBtn.classList.remove('ring-ready', 'ring-warn');
        if (strokeColor === '#FF6B6B') {
          void dropBtn.offsetWidth;
          dropBtn.classList.add('ring-warn');
        } else if (strokeColor === '#FFE066') {
          void dropBtn.offsetWidth;
          dropBtn.classList.add('ring-ready');
        }
      }
    }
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
        queueInput(inputBuffer, 'press');
        input.dropPressed = true;
      }
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      e.preventDefault();
      audio.unlock();
      queueHeavyInput(inputBuffer, { explicitHeavyButton: true });
      input.heavyInstant = true; // Zero-latency instant HEAVY_GOLD!
    }
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space' || e.code === 'KeyS' || e.code === 'ArrowDown') {
    if (keyDropHeld) {
      keyDropHeld = false;
      queueInput(inputBuffer, 'release');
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
    queueHeavyInput(inputBuffer, { explicitHeavyButton: true });
    input.heavyInstant = true;
    return;
  }
  if (e.button === 0) {
    pointerDropHeld = true;
    queueInput(inputBuffer, 'press');
    input.dropPressed = true;
  }
});

window.addEventListener('pointerup', (e) => {
  if (pointerDropHeld && e.button === 0) {
    pointerDropHeld = false;
    queueInput(inputBuffer, 'release');
    input.dropReleased = true;
  }
});

// Mobile touch steering rail (horizontal drag, 6 px deadzone)
steerRail.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const safeCheck = filterTouchPoint(
    { x: e.clientX, y: e.clientY },
    { isTouch: e.pointerType === 'touch', viewportHeight: viewport.cssH, safeAreaBottom: _cachedSafeAreaBottom },
  );
  if (!safeCheck.allowed) return;
  audio.unlock();
  railPointerId = e.pointerId;
  railStartX = e.clientX;
  steerRail.setPointerCapture(e.pointerId);
});

steerRail.addEventListener('pointermove', (e) => {
  if (e.pointerId !== railPointerId) return;
  const dz = applyMicroDeadzone(e.clientX - railStartX, 0, {
    isTouch: e.pointerType === 'touch',
    isDrag: true,
  });
  railMoveX = dz.active ? clamp(dz.dx / 62, -1, 1) : 0;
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
  const safeCheck = filterTouchPoint(
    { x: e.clientX, y: e.clientY },
    { isTouch: e.pointerType === 'touch', viewportHeight: viewport.cssH, safeAreaBottom: _cachedSafeAreaBottom },
  );
  if (!safeCheck.allowed) return;
  // Micro deadzone never blocks fast tap/click start
  applyMicroDeadzone(0, 0, { isTouch: e.pointerType === 'touch', eventType: 'tap' });
  audio.unlock();
  if (state.mode !== 'PLAYING') return;
  pointerDropHeld = true;
  queueInput(inputBuffer, 'press');
  input.dropPressed = true;
  dropBtn.classList.add('pressed');
  dropBtn.setPointerCapture(e.pointerId);
});

function releaseDropBtn(e) {
  if (pointerDropHeld) {
    pointerDropHeld = false;
    queueInput(inputBuffer, 'release');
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
window.addEventListener('orientationchange', computeViewport);
if (hudWindArrow && hudWindArrow.addEventListener) {
  hudWindArrow.addEventListener('animationend', () => {
    if (hudWindArrow.classList) hudWindArrow.classList.remove('wind-pulse');
  });
}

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
  if (btnEmoteToggle) {
    btnEmoteToggle.classList.toggle('active', active);
    btnEmoteToggle.classList.toggle('ready', !active && pct >= 100);
  }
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
    const ratchetStep = stepRatchetCharge(
      ratchetState,
      keyDropHeld || pointerDropHeld,
      simDt,
      state.inputState ? state.inputState.heavyCooldown : 0,
    );
    if (state.inputState) {
      state.inputState.forgeWarn = Boolean(ratchetStep.forgeWarn);
      state.inputState.ratchetTick = Boolean(ratchetStep.ratchetTick);
      state.inputState.tuckPulse = ratchetStep.tuckPulse;
      if (state.inputState.ratchetTick && state.mode === 'PLAYING') {
        audio.handleEvents?.([{
          type: 'RATCHET_TICK',
          progress: ratchetStep.chargeProgress || ratchetStep.progress || 0,
          forgeWarn: Boolean(ratchetStep.forgeWarn),
          overcharged: Boolean(ratchetStep.overcharged),
        }], state);
        if (!ratchetState.cooldownBlockedHold) {
          haptics.vibrate(ratchetStep.overcharged || ratchetStep.forgeWarn ? [8, 18, 8] : 10);
        }
      }
    }
    const bufferedEdge = stepInputBuffer(
      inputBuffer,
      simDt,
      state.inputState ? state.inputState.cooldown : 0,
      { x: state.sleigh.screenX, y: state.sleigh.y },
    );
    if (bufferedEdge.consumed && bufferedEdge.kind === 'press' && !input.dropPressed) {
      input.dropPressed = true;
    }
    const prevMode = state.mode;
    const prevCombo = Number.isFinite(state.combo) ? state.combo : 0;
    const events = stepSimulation(state, input, simDt);
    if (
      prevMode === 'PLAYING'
      && prevCombo >= 3
      && (state.combo || 0) === 0
      && !events.some((e) => e && e.type === 'COMBO_BREAK')
    ) {
      audio.handleEvents?.([{ type: 'COMBO_BREAK', prevCombo }], state);
    }
    stepKittyQuip(kittyQuipTracker, (state.elapsedSec || 0) * 1000);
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
        const quipNowMs = (state.elapsedSec || 0) * 1000;
        if (ev.type === 'PERFECT_DROP') {
          perfectStreak += 1;
          if (perfectStreak >= 3) {
            tryTriggerKittyQuip(kittyQuipTracker, 'PERFECT_STREAK', quipNowMs, getHudBusyFlags());
          }
        } else if (ev.type === 'LIFE_LOST' || ev.type === 'MISS') {
          perfectStreak = 0;
        } else if (ev.type === 'BELL_FIRST_CAPTURE' || ev.type === 'FINAL_LEAD_FLIP') {
          tryTriggerKittyQuip(kittyQuipTracker, ev.type, quipNowMs, getHudBusyFlags());
        } else if (ev.type === 'DAWN_COMPLETE') {
          tryTriggerKittyQuip(kittyQuipTracker, 'DAWN_CLEAR', quipNowMs, getHudBusyFlags());
        }
        if (activeDailyErrand && !activeDailyErrand.consumed) {
          evaluateDailyErrand(activeDailyErrand, {
            bankShots: state.stats?.bankShots || 0,
            maxCombo: state.stats?.maxCombo || state.combo || 0,
            pondSkips: state.stats?.pondSkips || 0,
            perfectDrops: state.perfectCount || 0,
            bellsRung: state.stats?.bellsRung || 0,
          });
        }
        if (ev.type === 'GAME_OVER' || ev.type === 'DAWN_COMPLETE') {
          if (ev.type === 'GAME_OVER') {
            audio.handleEvents?.([{ type: 'SETTLEMENT' }], state);
          }
          if (activeDailyErrand) {
            dailyErrandRemark = consumeDailyErrandRemark(activeDailyErrand, {
              bankShots: state.stats?.bankShots || 0,
              maxCombo: state.stats?.maxCombo || state.combo || 0,
              pondSkips: state.stats?.pondSkips || 0,
              perfectDrops: state.perfectCount || 0,
              bellsRung: state.stats?.bellsRung || 0,
            });
          }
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

    audio.updateAmbience?.(state);
    audio.syncMusicState?.(state);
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
    const renderNowMs = (state.elapsedSec || 0) * 1000;
    if (state.mode === 'PLAYING' && isDailyErrandIntroVisible(activeDailyErrand, renderNowMs)) {
      const rem = Math.max(0, activeDailyErrand.expiresAtMs - renderNowMs);
      const fade = rem < 450 ? rem / 450 : 1;
      const tx = (viewport.cssW || 1280) * 0.5;
      const ty = 78;
      ctx.save();
      ctx.globalAlpha = fade * 0.92;
      ctx.font = '600 15px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(20, 28, 48, 0.55)';
      ctx.fillText(activeDailyErrand.goalText, tx + 1, ty + 1);
      ctx.fillStyle = '#FFF3D1';
      ctx.fillText(activeDailyErrand.goalText, tx, ty);
      ctx.restore();
    }
    const hudFlags = getHudBusyFlags();
    if (
      state.mode === 'PLAYING'
      && kittyQuipTracker.active
      && !hudFlags.weatherBadgeActive
      && !hudFlags.versusActive
      && !hudFlags.puzzleHudActive
    ) {
      const q = kittyQuipTracker.active;
      const rem = Math.max(0, q.expiresAtMs - renderNowMs);
      const fade = rem < 300 ? rem / 300 : 1;
      const sx = clamp((state.sleigh.screenX || 260) * (viewport.scale || 1), 64, (viewport.cssW || 1280) - 64);
      const sy = Math.max(46, ((state.sleigh.y || 112) - (viewport.worldTopY || 0) - 34) * (viewport.scale || 1));
      ctx.save();
      ctx.globalAlpha = fade * 0.95;
      ctx.font = '600 13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(20, 28, 48, 0.65)';
      ctx.fillText(q.text, sx + 1, sy + 1);
      ctx.fillStyle = '#FFE8A3';
      ctx.fillText(q.text, sx, sy);
      ctx.restore();
    }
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
    audio.updateAmbience?.(state);
    audio.syncMusicState?.(state);
    updateHud();
  },
  setWindForTest: (w) => { state.windAccel = w; state.windTarget = w; state.windDir = Math.sign(w); },
  predictNow: () => predictDropImpact(state),
  getRoomStatus: () => roomClient.getStatus(),
  getAssetTelemetry: () => {
    try {
      if (typeof sleighRender.getKittyAssetTelemetry === 'function') {
        const snap = sleighRender.getKittyAssetTelemetry();
        if (snap && typeof snap === 'object') return Object.freeze({ ...snap });
      }
      if (typeof sleighRender.getKittyBustCache === 'function') {
        const cache = sleighRender.getKittyBustCache();
        if (cache && typeof cache.getTelemetry === 'function') {
          const snap = cache.getTelemetry();
          if (snap && typeof snap === 'object') return Object.freeze({ ...snap });
        }
      }
    } catch {
      // Safe read-only fallback when telemetry backend is unavailable
    }
    return Object.freeze({
      assetId: 'santa_kitty_bust',
      level: 'L1',
      reason: 'telemetry_unavailable',
      source: 'fallback',
      status: 'unavailable',
      attempts: 0,
      fallbackRate: 1,
      baked: false,
      cacheBackend: 'none',
      ready: false,
    });
  },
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
    audio.handleEvents?.([{ type: 'WEATHER_START', id }], state);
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

/* M25 Postcard Map Selector & Test Hooks */
let selectedMapId = DEFAULT_MAP_ID;
const mapSelectorEl = document.getElementById('map-selector');

function renderMapSelector() {
  if (!mapSelectorEl || !Array.isArray(MAP_ORDER)) return;
  mapSelectorEl.innerHTML = '';
  MAP_ORDER.forEach((id) => {
    const spec = getMapSpec(id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'map-card' + (selectedMapId === id ? ' active' : '');
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', selectedMapId === id ? 'true' : 'false');
    btn.innerHTML = `<span class="map-card-head"><span class="map-stamp-dot" style="background:${spec.accent}">${spec.stampChar}</span><span class="map-card-name">${spec.name}</span></span><span class="map-card-tag">${spec.tag}</span>`;
    btn.addEventListener('click', () => {
      selectedMapId = id;
      applyMapRules(state, id);
      renderMapSelector();
    });
    mapSelectorEl.appendChild(btn);
  });
}
renderMapSelector();

if (typeof window !== 'undefined') {
  window.__STARLIGHT_M25__ = {
    selectMap(id) {
      selectedMapId = id;
      applyMapRules(state, id);
      renderMapSelector();
      return state.mapId;
    },
    startPlaying() {
      applyMapRules(state, selectedMapId);
      const startBtn = document.getElementById('btn-start');
      if (startBtn) startBtn.click();
      applyMapRules(state, selectedMapId);
      return state.mode;
    },
    spawnCrown() {
      return spawnCrownChimney(state);
    },
    hitCrown(by = 'self', opts = { coopMode: true, isVersus: false }) {
      return handleCrownHit(state, by, opts);
    },
    triggerRelayBell() {
      return triggerRelaySaveBell(state);
    },
    ringRelayBell() {
      return ringRelaySaveBell(state);
    },
    showPostcardWith({ mapId = 'LIGHTHOUSE_BAY', blessings = ['TWIN_BOUNCE', 'ICE_HAMMER', 'AURORA_BATTERY'], score = 2480 } = {}) {
      selectedMapId = mapId;
      state.mapId = mapId;
      state.blessings = [...blessings];
      state.score = score;
      state.bestScore = Math.max(state.bestScore || 0, score);
      state.dawnComplete = true;
      state.mode = 'GAME_OVER';
      if (typeof titleOverlay !== 'undefined' && titleOverlay) titleOverlay.classList.add('hidden');
      if (typeof gameoverOverlay !== 'undefined' && gameoverOverlay) gameoverOverlay.classList.remove('hidden');
      if (typeof refreshPostcardPreview === 'function') refreshPostcardPreview();
      else if (typeof updatePostcardPreview === 'function') updatePostcardPreview();
      return buildPostcardData(state, { mapId, blessings, dawnComplete: true });
    },
    getStateSummary() {
      return {
        mode: state.mode,
        mapId: state.mapId,
        weather: state.weatherEvent ? state.weatherEvent.id : null,
        crownSharedMultTimer: state.crownSharedMultTimer || 0,
        starBridgeArcTimer: state.starBridgeArcTimer || 0,
      };
    },
  };
}

/* M26 Toy Gift Dial & Belltower Boss Hooks */
const toyBtns = Array.from(document.querySelectorAll('#toy-dial .toy-btn'));
function syncToyDialUI() {
  const activeToy = state.selectedToy || state.nextGiftType;
  const byType = TOY_WHEEL_ORDER.indexOf(activeToy);
  const idx = byType >= 0 ? byType : (Number.isFinite(state.toyWheelIndex) ? state.toyWheelIndex : 0);
  state.toyWheelIndex = idx;
  toyBtns.forEach((b, i) => {
    const active = i === idx;
    b.classList.toggle('active', active);
    b.setAttribute('aria-checked', String(active));
  });
}
toyBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const prevIdx = Number.isFinite(state.toyWheelIndex) ? state.toyWheelIndex : 0;
    const idx = Number(btn.getAttribute('data-toy') || 0);
    selectToyGift(state, idx);
    syncToyDialUI();
    if (state.toyWheelIndex !== prevIdx) haptics.vibrate(8);
    if (state.toyWheelIndex !== prevIdx) {
      audio.handleEvents?.([{ type: 'DIAL_CLICK', index: state.toyWheelIndex }], state);
    }
  });
});
window.addEventListener('keydown', (e) => {
  if (state.mode !== 'PLAYING') return;
  if (state.blessingDraft && state.blessingDraft.active) return; // never conflict with blessing draft!
  if (e.key === 'Shift' || e.key === 'Tab') {
    if (e.key === 'Tab') e.preventDefault();
    const prevIdx = Number.isFinite(state.toyWheelIndex) ? state.toyWheelIndex : 0;
    cycleToyGift(state, 1);
    syncToyDialUI();
    if (state.toyWheelIndex !== prevIdx) haptics.vibrate(8);
    if (state.toyWheelIndex !== prevIdx) {
      audio.handleEvents?.([{ type: 'DIAL_CLICK', index: state.toyWheelIndex }], state);
    }
  } else if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
    const prevIdx = Number.isFinite(state.toyWheelIndex) ? state.toyWheelIndex : 0;
    selectToyGift(state, Number(e.key) - 1);
    syncToyDialUI();
    if (state.toyWheelIndex !== prevIdx) haptics.vibrate(8);
    if (state.toyWheelIndex !== prevIdx) {
      audio.handleEvents?.([{ type: 'DIAL_CLICK', index: state.toyWheelIndex }], state);
    }
  }
});
syncToyDialUI();

if (typeof window !== 'undefined') {
  window.__STARLIGHT_M26__ = {
    selectToy(idx) {
      const t = selectToyGift(state, idx);
      syncToyDialUI();
      return t;
    },
    startBelltower(phase = 'SHIELD') {
      const bt = startBelltowerBoss(state);
      if (bt && phase === 'PENDULUM') {
        bt.shieldsLeft = 0;
        bt.phase = 'PENDULUM';
        bt.pendulumAngle = 0.08;
        bt.chimesRung = 1;
      }
      return state.belltower;
    },
    triggerHousePop() {
      if (Array.isArray(state.houses)) {
        state.houses.forEach((h) => { if (h) h.hearthPopTimer = 0.88; });
      }
      state.grazeFlashTimer = 0.30;
    },
    showBellringerPostcard() {
      state.mapId = 'ALPINE_VALLEY';
      state.blessings = ['TWIN_BOUNCE', 'ICE_HAMMER', 'AURORA_BATTERY'];
      state.score = 4680;
      state.bestScore = Math.max(state.bestScore || 0, 4680);
      state.dawnComplete = true;
      state.dawnBellringer = true;
      state.mode = 'GAME_OVER';
      if (typeof titleOverlay !== 'undefined' && titleOverlay) titleOverlay.classList.add('hidden');
      if (typeof gameoverOverlay !== 'undefined' && gameoverOverlay) gameoverOverlay.classList.remove('hidden');
      if (typeof refreshPostcardPreview === 'function') refreshPostcardPreview();
      else if (typeof updatePostcardPreview === 'function') updatePostcardPreview();
      return { dawnBellringer: state.dawnBellringer, score: state.score };
    },
  };
}

/* M27 Express Mail Rush Toggle & Conveyor Sync */
let expressModeSelected = false;
const btnExpressMode = document.getElementById('btn-express-mode');
const expressModeLabel = document.getElementById('express-mode-label');
const expressConveyorEl = document.getElementById('express-conveyor');
const expressOrdersEl = document.getElementById('express-orders');
const expressTimerEl = document.getElementById('express-timer');
const expressMultEl = document.getElementById('express-mult');

function renderExpressConveyor() {
  if (!expressConveyorEl || !expressOrdersEl) return;
  const em = state.expressMode;
  if (state.mode !== 'PLAYING' || !em || !em.active) {
    expressConveyorEl.classList.add('hidden');
    return;
  }
  expressConveyorEl.classList.remove('hidden');
  if (expressTimerEl) expressTimerEl.textContent = `${Math.ceil(em.timer)}s`;
  if (expressMultEl) expressMultEl.textContent = `×${em.mult || 1}`;
  expressOrdersEl.innerHTML = '';
  (em.orders || []).forEach((o, i) => {
    const sp = document.createElement('span');
    sp.className = 'express-stamp' + (i === 0 ? ' front' : '');
    sp.innerHTML = `<span>${o.glyph}</span><span>${o.label}</span>`;
    expressOrdersEl.appendChild(sp);
  });
}

if (btnExpressMode) {
  btnExpressMode.addEventListener('click', () => {
    expressModeSelected = !expressModeSelected;
    btnExpressMode.setAttribute('aria-pressed', expressModeSelected ? 'true' : 'false');
    if (expressModeLabel) expressModeLabel.textContent = expressModeSelected ? '急单' : '经典';
  });
}

setInterval(renderExpressConveyor, 120);

if (typeof window !== 'undefined') {
  window.__STARLIGHT_M27__ = {
    startExpress() {
      expressModeSelected = true;
      startExpressMode(state);
      selectToyGift(state, 2); // PARACHUTE live preview!
      syncToyDialUI();
      renderExpressConveyor();
      return state.expressMode;
    },
    zoomHit() {
      state.camZoomTimer = 0.28;
      if (state.belltower) state.belltower.ringFlash = 0.35;
    },
  };
}

if (typeof window !== 'undefined') {
  window.__STARLIGHT_M28__ = {
    spawnUpdraftWithParachute() {
      selectToyGift(state, 2);
      syncToyDialUI();
      if (Array.isArray(state.chimneys) && state.chimneys[0]) {
        const ch = state.chimneys.find((c) => c && !c.resolved && c.cx > state.camX + 120) || state.chimneys[0];
        ch.isUpdraft = true;
        ch.updraftPopped = false;
      }
      state.gifts.push({
        id: 9991,
        type: 'PARACHUTE',
        x: state.camX + 340,
        y: 260,
        prevX: state.camX + 340,
        prevY: 256,
        vx: state.scrollSpeed,
        vy: -80,
        radius: 14,
        alive: true,
        rot: 0,
      });
    },
    spawnRollingSnowball() {
      selectToyGift(state, 3);
      syncToyDialUI();
      state.gifts.push({
        id: 9992,
        type: 'SNOWBALL',
        x: state.camX + 520,
        y: 470,
        prevX: state.camX + 510,
        prevY: 470,
        vx: state.scrollSpeed + 220,
        vy: 0,
        radius: 28,
        rolling: true,
        alive: true,
        rot: 0,
      });
    },
    setRoseGoldDawnAndReindeer() {
      state.dawnWarmthOverride = 0.92;
      state.reindeerEchoTimer = 2.1;
      state.combo = 7;
    },
    showPactPostcard() {
      state.activePact = 'GALE_COURIER';
      state.dawnBellringer = true;
      state.dawnComplete = true;
      state.mapId = 'LIGHTHOUSE_BAY';
      state.blessings = ['TWIN_BOUNCE', 'ICE_HAMMER', 'AURORA_BATTERY'];
      state.score = 6120;
      state.bestScore = Math.max(state.bestScore || 0, 6120);
      state.mode = 'GAME_OVER';
      syncOverlays();
      renderPuzzleHud();
      if (typeof refreshPostcardPreview === 'function') refreshPostcardPreview();
      else if (typeof updatePostcardPreview === 'function') updatePostcardPreview();
    },
  };
}

/* M29 Puzzle Drop HUD & Slingshot Hooks */
const btnPuzzleMode = document.getElementById('btn-puzzle-mode');
const puzzleHudEl = document.getElementById('puzzle-hud');
const puzzleLevelEl = document.getElementById('puzzle-level');
const puzzleNameEl = document.getElementById('puzzle-name');
const puzzleAmmoEl = document.getElementById('puzzle-ammo');
const btnPuzzleRewind = document.getElementById('btn-puzzle-rewind');
const PUZZLE_GLYPHS = { STANDARD_RED: '◆', CANDY_BOUNCE: '↺', PARACHUTE: '☂', SNOWBALL: '❄' };

function renderPuzzleHud() {
  if (!puzzleHudEl) return;
  const p = state.puzzle;
  if (state.mode !== 'PLAYING' || !p || !p.active) {
    puzzleHudEl.classList.add('hidden');
    return;
  }
  puzzleHudEl.classList.remove('hidden');
  if (puzzleLevelEl) puzzleLevelEl.textContent = `${p.levelId}/6`;
  if (puzzleNameEl) puzzleNameEl.textContent = p.name;
  if (puzzleAmmoEl) puzzleAmmoEl.textContent = (p.ammo || []).map((t) => PUZZLE_GLYPHS[t] || '◆').join(' ');
  syncToyDialUI();
}

if (btnPuzzleMode) {
  btnPuzzleMode.addEventListener('click', () => {
    loadPuzzleLevel(state, 0);
    syncOverlays();
    renderPuzzleHud();
    syncToyDialUI();
  });
}
if (btnPuzzleRewind) {
  btnPuzzleRewind.addEventListener('click', () => {
    rewindPuzzleLevel(state);
    syncOverlays();
    renderPuzzleHud();
    syncToyDialUI();
  });
}

if (typeof window !== 'undefined') {
  window.__STARLIGHT_M29__ = {
    showSlingshotAim() {
      selectToyGift(state, 1); // CANDY_BOUNCE
      syncToyDialUI();
      const pred = predictSlingshotArc(state, 'CANDY_BOUNCE', 270, -140, 48);
      state.slingshotAim = {
        active: true,
        pullDx: -72,
        pullDy: 46,
        points: pred.points,
        impactX: pred.impactX,
        impactY: pred.impactY,
      };
    },
    startPuzzle(idx = 0) {
      loadPuzzleLevel(state, idx);
      syncOverlays();
      renderPuzzleHud();
      syncToyDialUI();
      return state.puzzle;
    },
    showCollectorPostcard() {
      state.activePact = 'GALE_COURIER';
      state.dawnBellringer = true;
      state.puzzleMaster = true;
      state.dawnComplete = true;
      state.mapId = 'ALPINE_VALLEY';
      state.blessings = ['TWIN_BOUNCE', 'ICE_HAMMER', 'AURORA_BATTERY'];
      state.score = 7420;
      state.bestScore = Math.max(state.bestScore || 0, 7420);
      state.mode = 'GAME_OVER';
      syncOverlays();
      renderPuzzleHud();
      if (typeof refreshPostcardPreview === 'function') refreshPostcardPreview();
      else if (typeof updatePostcardPreview === 'function') updatePostcardPreview();
    },
  };
}

// Wave 3 (R2-BGM-06): AudioContext background/focus/pagehide lifecycle wiring
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      audio.suspendForBackground();
    } else if (state.mode !== 'PAUSED') {
      audio.resumeFromBackground();
    }
  });
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('blur', () => {
    audio.suspendForBackground();
  });
  window.addEventListener('focus', () => {
    if (state.mode !== 'PAUSED' && (typeof document === 'undefined' || !document.hidden)) {
      audio.resumeFromBackground();
    }
  });
  window.addEventListener('pagehide', () => {
    audio.suspendForBackground();
    audio.dispose();
  });
}
