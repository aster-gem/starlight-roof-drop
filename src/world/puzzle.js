/**
 * src/world/puzzle.js — M29 "Puzzle Drop (圣诞夜残局解谜)" mode.
 * 6 deterministic hand-crafted holiday puzzles reusing the exact same world/physics state.
 * Supports 0.15s light-ribbon instant rewind, 1-3 star rating, and localStorage persistence.
 * Pure headless module (zero DOM, Canvas, Audio, or Math.random).
 */

import { CONSTANTS, CHIMNEY_SPECS, TOY_WHEEL_ORDER, selectToyGift } from '../core.js';

export const PUZZLE_REWIND_SEC = 0.15;

export const PUZZLE_LEVELS = [
  {
    id: 1,
    name: '拐杖绕焰',
    gifts: ['CANDY_BOUNCE', 'CANDY_BOUNCE'],
    chimneys: [
      { dx: 420, topY: 468, type: 'GOLDEN_WISH', isTarget: true },
    ],
    fireworks: [
      { dx: 300, y: 310 },
    ],
    hint: '↺ 斜甩绕礼花',
  },
  {
    id: 2,
    name: '伞越双焰',
    gifts: ['PARACHUTE', 'PARACHUTE'],
    chimneys: [
      { dx: 260, topY: 492, type: 'STANDARD', isUpdraft: true, isTarget: false },
      { dx: 540, topY: 446, type: 'GOLDEN_WISH', isTarget: true },
    ],
    fireworks: [
      { dx: 360, y: 290 },
      { dx: 430, y: 360 },
    ],
    hint: '☂ 借热流越墙',
  },
  {
    id: 3,
    name: '雪球连破',
    gifts: ['SNOWBALL', 'SNOWBALL'],
    chimneys: [
      { dx: 340, topY: 472, type: 'ICE_SEALED', isTarget: true },
      { dx: 490, topY: 480, type: 'ICE_SEALED', isTarget: true },
      { dx: 640, topY: 488, type: 'ICE_SEALED', isTarget: true },
    ],
    fireworks: [],
    hint: '❄ 低角滚雪球',
  },
  {
    id: 4,
    name: '重锤爆热',
    gifts: ['STANDARD_RED', 'CANDY_BOUNCE'],
    chimneys: [
      { dx: 340, topY: 475, type: 'STANDARD', isUpdraft: true, isTarget: true },
      { dx: 490, topY: 470, type: 'ICE_SEALED', isTarget: true },
    ],
    fireworks: [],
    hint: '◆ 爆热流融冰',
  },
  {
    id: 5,
    name: '折跃滑翔',
    gifts: ['CANDY_BOUNCE', 'PARACHUTE', 'STANDARD_RED'],
    chimneys: [
      { dx: 320, topY: 478, type: 'STANDARD', isTarget: true },
      { dx: 560, topY: 430, type: 'GOLDEN_WISH', isTarget: true },
    ],
    fireworks: [
      { dx: 440, y: 300 },
    ],
    hint: '↺+☂ 双段配合',
  },
  {
    id: 6,
    name: '三礼终章',
    gifts: ['SNOWBALL', 'CANDY_BOUNCE', 'PARACHUTE'],
    chimneys: [
      { dx: 290, topY: 480, type: 'ICE_SEALED', isTarget: true },
      { dx: 450, topY: 465, type: 'STANDARD', isUpdraft: true, isTarget: true },
      { dx: 630, topY: 435, type: 'GOLDEN_WISH', isTarget: true },
    ],
    fireworks: [
      { dx: 520, y: 295 },
    ],
    hint: '❄→↺→☂ 收官',
  },
];

export function computePuzzleStars(giftsRemaining = 0) {
  if (giftsRemaining >= 2) return 3;
  if (giftsRemaining === 1) return 2;
  return 1;
}

export function loadPuzzleLevel(state, levelIndex = 0) {
  if (!state) return null;
  const idx = Math.max(0, Math.min(PUZZLE_LEVELS.length - 1, Math.floor(levelIndex)));
  const def = PUZZLE_LEVELS[idx];
  const baseX = state.camX || 0;

  state.mode = 'PLAYING';
  state.gifts = [];
  state.debris = [];
  state.skyFireworks = (def.fireworks || []).map((f, fi) => ({
    id: 8000 + fi,
    x: baseX + f.dx,
    y: f.y,
    vx: 0,
    vy: 0,
    warnTimer: 99,
    maxWarn: 99,
    launched: false,
    alive: true,
    radius: 18,
  }));
  state.chimneys = (def.chimneys || []).map((c, ci) => {
    const spec = CHIMNEY_SPECS[c.type] || CHIMNEY_SPECS.STANDARD;
    return {
      id: 7000 + ci,
      type: c.type,
      cx: baseX + c.dx,
      topY: c.topY,
      baseY: CONSTANTS.GROUND_Y,
      openW: spec.openW,
      outerW: spec.outerW,
      rimForgiveness: spec.rimForgiveness,
      baseScore: spec.baseScore,
      resolved: false,
      missed: false,
      lidBroken: false,
      glowTimer: 0.4,
      bounceTimer: 0,
      urgencyPhase: 0,
      isUpdraft: Boolean(c.isUpdraft),
      updraftPopped: false,
      isPuzzleTarget: Boolean(c.isTarget),
    };
  });
  const puzzleStyles = ['chalet', 'dormer', 'cottage'];
  state.houses = state.chimneys.map((ch, hi) => {
    const houseW = 176;
    const houseX = ch.cx - houseW * 0.5;
    const style = puzzleStyles[(idx + hi) % puzzleStyles.length];
    const tone = (idx + hi) % 3;
    const eaveY = Math.min(CONSTANTS.GROUND_Y - 78, ch.topY + (style === 'chalet' ? 96 : 86));
    const peakY = style === 'cottage' ? Math.max(ch.topY + 26, eaveY - 46) : Math.max(ch.topY + 18, eaveY - 68);
    // Anchor chimney shaft cleanly behind pitched roof ridge
    ch.baseY = eaveY + 8;

    const windows = [];
    const winCols = style === 'chalet' ? 2 : 3;
    const sidePad = style === 'chalet' ? 36 : 28;
    const innerSpan = Math.max(40, houseW - sidePad * 2);
    for (let wi = 0; wi < winCols; wi++) {
      const wx = houseX + sidePad + (winCols === 1 ? innerSpan * 0.5 : wi * (innerSpan / (winCols - 1))) - 9;
      windows.push({
        x: wx,
        y: eaveY + (style === 'cottage' ? 16 : 20),
        w: style === 'cottage' ? 20 : 18,
        h: 22,
        lit: true,
        arch: style === 'cottage',
        shutters: style === 'cottage',
      });
    }

    const icicleCount = Math.floor(houseW / 32);
    const icicles = [];
    for (let ii = 0; ii < icicleCount; ii++) {
      icicles.push({
        x: houseX + 12 + ii * ((houseW - 24) / Math.max(1, icicleCount - 1)),
        len: 7 + ((idx * 3 + hi * 5 + ii * 4) % 9),
      });
    }

    return {
      id: 7500 + hi,
      x: houseX,
      w: houseW,
      peakY,
      eaveY,
      baseY: CONSTANTS.GROUND_Y,
      style,
      tone,
      windows,
      atticLit: true,
      hasFairyLights: true,
      icicles,
      chimneyRelX: ch.cx - houseX,
      towerX: houseX + houseW * 0.5,
      towerRise: 0,
      spirePeakY: peakY,
      lanternSide: hi % 2 === 0 ? -1 : 1,
    };
  });

  state.puzzle = {
    active: true,
    levelIndex: idx,
    levelId: def.id,
    name: def.name,
    hint: def.hint,
    ammo: [...def.gifts],
    ammoTotal: def.gifts.length,
    targetsRemaining: state.chimneys.filter((c) => c.isPuzzleTarget).length,
    status: 'PLAYING', // 'PLAYING' | 'CLEARED' | 'FAILED'
    stars: 0,
    rewindFlash: 0,
  };
  if (def.gifts.length > 0) {
    syncPuzzleToy(state, def.gifts[0]);
  }
  return state.puzzle;
}

export function rewindPuzzleLevel(state) {
  if (!state || !state.puzzle) return null;
  const idx = state.puzzle.levelIndex || 0;
  const p = loadPuzzleLevel(state, idx);
  if (p) p.rewindFlash = PUZZLE_REWIND_SEC;
  if (Array.isArray(state.events)) {
    state.events.push({ type: 'PUZZLE_REWIND', levelId: p ? p.levelId : idx + 1 });
  }
  return p;
}

function syncPuzzleToy(state, giftType) {
  if (!state || !giftType) return;
  const wheelIdx = TOY_WHEEL_ORDER.indexOf(giftType);
  if (wheelIdx >= 0) {
    state.nextGiftType = giftType; // clear STAR_ORNAMENT so selectToyGift updates both
    selectToyGift(state, wheelIdx);
  } else {
    state.nextGiftType = giftType;
    state.selectedToy = giftType;
  }
}

export function consumePuzzleAmmo(state) {
  const p = state && state.puzzle;
  if (!p || !p.active || p.ammo.length === 0) return null;
  const used = p.ammo.shift();
  if (p.ammo.length > 0) {
    syncPuzzleToy(state, p.ammo[0]);
  }
  return used;
}

export function checkPuzzleStatus(state) {
  const p = state && state.puzzle;
  if (!p || !p.active || p.status !== 'PLAYING') return p ? p.status : 'INACTIVE';
  const remainingTargets = (state.chimneys || []).filter((c) => c && c.isPuzzleTarget && !c.resolved && !c.lidBroken).length;
  p.targetsRemaining = remainingTargets;

  if (remainingTargets <= 0) {
    p.status = 'CLEARED';
    p.stars = computePuzzleStars(p.ammo.length);
    state.puzzleMaster = true;
    if (Array.isArray(state.events)) {
      state.events.push({ type: 'PUZZLE_CLEAR', levelId: p.levelId, stars: p.stars });
    }
    return 'CLEARED';
  }
  if (p.ammo.length === 0 && (state.gifts || []).filter((g) => g && g.alive).length === 0) {
    p.status = 'FAILED';
    return 'FAILED';
  }
  return 'PLAYING';
}
