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
} from './core.js';
import {
  stepSimulation,
  predictDropImpact,
  ensureWorldAhead,
  predictCameraArcPoints,
} from './world/index.js';
import {
  createFxController,
  renderFrame,
} from './render/index.js';
import {
  createAudioSynth,
} from './audio.js';

const BEST_SCORE_KEY = 'starlight_roof_drop_best_v2';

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

const state = createInitialState(20261225, 'desktop', 1280);
state.bestScore = loadBestScore();
const fx = createFxController(9001);
const audio = createAudioSynth();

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
  pauseOverlay.classList.toggle('hidden', state.mode !== 'PAUSED');
  gameoverOverlay.classList.toggle('hidden', state.mode !== 'GAME_OVER');
  if (state.mode === 'GAME_OVER') {
    goScore.textContent = String(state.score);
    goBest.textContent = String(state.bestScore);
    goPerfects.textContent = String(state.perfectCount);
    goLids.textContent = String(state.lidsShattered);
  }
}

function startRun() {
  audio.unlock();
  resetRunState(state, (Date.now() ^ 0x5A5A5A) >>> 0);
  state.mode = 'PLAYING';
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
btnRestart.addEventListener('click', startRun);
btnMute.addEventListener('click', toggleMute);
btnPause.addEventListener('click', togglePause);

window.addEventListener('resize', computeViewport);

computeViewport();
ensureWorldAhead(state);
syncOverlays();
updateHud();

const loop = createLoop({
  fixedDt: CONSTANTS.FIXED_DT,
  maxFrameDt: CONSTANTS.MAX_FRAME_DT,
  step(dt) {
    input.moveX = readMoveInput();
    input.dropHeld = keyDropHeld || pointerDropHeld;

    const events = stepSimulation(state, input, dt);
    input.dropPressed = false;
    input.dropReleased = false;
    input.heavyInstant = false;

    if (events.length > 0) {
      audio.handleEvents(events, state);
      fx.stepFx(events, state, dt);
      for (let i = 0; i < events.length; i++) {
        if (events[i].type === 'GAME_OVER') {
          saveBestScore(state.bestScore);
          syncOverlays();
        }
      }
    } else {
      fx.stepFx(null, state, dt);
    }

    audio.updateAmbience(state);
    updateHud();
  },
  render(alpha) {
    const prediction = state.mode === 'PLAYING' ? predictDropImpact(state) : null;
    const cameraArc = state.mode === 'PLAYING' ? predictCameraArcPoints(state) : null;
    renderFrame(ctx, state, fx, viewport, alpha, prediction, cameraArc);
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
};
