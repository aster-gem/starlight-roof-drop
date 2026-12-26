/**
 * HB-17: House Body Assembly (纯装配器)
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 * Orchestrates all 35 atomic house-body leaf parts (HB-01..HB-36 except HB-17)
 * in strict bottom-to-top occlusion/nesting order, with full save()/restore()
 * isolation around every part call and strictly zero ctx.shadowBlur usage.
 *
 * Exports:
 *   - HOUSE_BODY_LAYER_ORDER
 *   - drawHouseBody(ctx, house, opts = {})
 */

import { drawWallPlankCladding } from './parts/wall_plank_cladding.js';
import { drawWallStuccoBase } from './parts/wall_stucco_base.js';
import { drawWallStoneCourses } from './parts/wall_stone_courses.js';
import { drawCornerTimberPosts } from './parts/corner_timber_posts.js';
import { drawGableTrussBeams } from './parts/gable_truss_beams.js';
import { drawStonePlinthBase } from './parts/stone_plinth_base.js';
import { drawBaseSnowDrift } from './parts/base_snow_drift.js';
import { drawWindowGlowPane } from './parts/window_glow_pane.js';
import { drawWindowOuterFrame } from './parts/window_outer_frame.js';
import { drawWindowShutters } from './parts/window_shutters.js';
import { drawDoorPorchCanopy } from './parts/door_porch_canopy.js';
import { drawDoorWoodPanel } from './parts/door_wood_panel.js';
import { drawDoorBrassKnocker } from './parts/door_brass_knocker.js';
import { drawEaveCorbels } from './parts/eave_corbels.js';
import { drawSconceIronBracket } from './parts/sconce_iron_bracket.js';
import { drawWreathPineRing } from './parts/wreath_pine_ring.js';
import { drawFloorBeltBeam } from './parts/floor_belt_beam.js';
import { drawStuccoPeelPatch } from './parts/stucco_peel_patch.js';
import { drawWindowCurtainDrapes } from './parts/window_curtain_drapes.js';
import { drawWindowMullionGrid } from './parts/window_mullion_grid.js';
import { drawWindowSillSnow } from './parts/window_sill_snow.js';
import { drawWindowCastShadow } from './parts/window_cast_shadow.js';
import { drawDoorPorchSnowCap } from './parts/door_porch_snow_cap.js';
import { drawDoorPorchStruts } from './parts/door_porch_struts.js';
import { drawDoorLockEscutcheon } from './parts/door_lock_escutcheon.js';
import { drawEaveWallShadow } from './parts/eave_wall_shadow.js';
import { drawSconceGlassCore } from './parts/sconce_glass_core.js';
import { drawSconceGlowHalo } from './parts/sconce_glow_halo.js';
import { drawWreathCrimsonBow } from './parts/wreath_crimson_bow.js';
import { drawWreathBerryClusters } from './parts/wreath_berry_clusters.js';
import { drawDoorStoneSteps } from './parts/door_stone_steps.js';
import { drawWallDownspoutPipe } from './parts/wall_downspout_pipe.js';
import { drawWindowFrostCorners } from './parts/window_frost_corners.js';
import { drawHouseNumberPlaque } from './parts/house_number_plaque.js';
import { drawPorchEaveIcicles } from './parts/porch_eave_icicles.js';

/**
 * Authoritative bottom-to-top rendering order for all 35 atomic leaf parts
 * (HB-01..HB-36 excluding HB-17).
 */
export const HOUSE_BODY_LAYER_ORDER = Object.freeze([
  // 1. 底面墙体与肌理层 (Wall base & texture)
  Object.freeze({ layer: 'wall_base_and_texture', id: 'HB-02', name: 'wall_stucco_base', fn: 'drawWallStuccoBase' }),
  Object.freeze({ layer: 'wall_base_and_texture', id: 'HB-01', name: 'wall_plank_cladding', fn: 'drawWallPlankCladding' }),
  Object.freeze({ layer: 'wall_base_and_texture', id: 'HB-03', name: 'wall_stone_courses', fn: 'drawWallStoneCourses' }),
  Object.freeze({ layer: 'wall_base_and_texture', id: 'HB-19', name: 'stucco_peel_patch', fn: 'drawStuccoPeelPatch' }),
  Object.freeze({ layer: 'wall_base_and_texture', id: 'HB-06', name: 'stone_plinth_base', fn: 'drawStonePlinthBase' }),
  Object.freeze({ layer: 'wall_base_and_texture', id: 'HB-07', name: 'base_snow_drift', fn: 'drawBaseSnowDrift' }),
  Object.freeze({ layer: 'wall_base_and_texture', id: 'HB-04', name: 'corner_timber_posts', fn: 'drawCornerTimberPosts' }),
  Object.freeze({ layer: 'wall_base_and_texture', id: 'HB-18', name: 'floor_belt_beam', fn: 'drawFloorBeltBeam' }),
  Object.freeze({ layer: 'wall_base_and_texture', id: 'HB-05', name: 'gable_truss_beams', fn: 'drawGableTrussBeams' }),

  // 2. 门窗洞底与阴影层 (Opening recess & shadow)
  Object.freeze({ layer: 'opening_recess_and_shadow', id: 'HB-23', name: 'window_cast_shadow', fn: 'drawWindowCastShadow' }),
  Object.freeze({ layer: 'opening_recess_and_shadow', id: 'HB-08', name: 'window_glow_pane', fn: 'drawWindowGlowPane' }),
  Object.freeze({ layer: 'opening_recess_and_shadow', id: 'HB-20', name: 'window_curtain_drapes', fn: 'drawWindowCurtainDrapes' }),
  Object.freeze({ layer: 'opening_recess_and_shadow', id: 'HB-34', name: 'window_frost_corners', fn: 'drawWindowFrostCorners' }),

  // 3. 门窗结构层 (Opening structure)
  Object.freeze({ layer: 'opening_structure', id: 'HB-09', name: 'window_outer_frame', fn: 'drawWindowOuterFrame' }),
  Object.freeze({ layer: 'opening_structure', id: 'HB-21', name: 'window_mullion_grid', fn: 'drawWindowMullionGrid' }),
  Object.freeze({ layer: 'opening_structure', id: 'HB-10', name: 'window_shutters', fn: 'drawWindowShutters' }),
  Object.freeze({ layer: 'opening_structure', id: 'HB-22', name: 'window_sill_snow', fn: 'drawWindowSillSnow' }),

  // 4. 门廊与五金层 (Door, porch & hardware)
  Object.freeze({ layer: 'door_porch_and_hardware', id: 'HB-12', name: 'door_wood_panel', fn: 'drawDoorWoodPanel' }),
  Object.freeze({ layer: 'door_porch_and_hardware', id: 'HB-32', name: 'door_stone_steps', fn: 'drawDoorStoneSteps' }),
  Object.freeze({ layer: 'door_porch_and_hardware', id: 'HB-13', name: 'door_brass_knocker', fn: 'drawDoorBrassKnocker' }),
  Object.freeze({ layer: 'door_porch_and_hardware', id: 'HB-26', name: 'door_lock_escutcheon', fn: 'drawDoorLockEscutcheon' }),
  Object.freeze({ layer: 'door_porch_and_hardware', id: 'HB-35', name: 'house_number_plaque', fn: 'drawHouseNumberPlaque' }),
  Object.freeze({ layer: 'door_porch_and_hardware', id: 'HB-25', name: 'door_porch_struts', fn: 'drawDoorPorchStruts' }),
  Object.freeze({ layer: 'door_porch_and_hardware', id: 'HB-11', name: 'door_porch_canopy', fn: 'drawDoorPorchCanopy' }),
  Object.freeze({ layer: 'door_porch_and_hardware', id: 'HB-24', name: 'door_porch_snow_cap', fn: 'drawDoorPorchSnowCap' }),
  Object.freeze({ layer: 'door_porch_and_hardware', id: 'HB-36', name: 'porch_eave_icicles', fn: 'drawPorchEaveIcicles' }),

  // 5. 装饰与檐下层 (Decor & eave)
  Object.freeze({ layer: 'decor_and_eave', id: 'HB-16', name: 'wreath_pine_ring', fn: 'drawWreathPineRing' }),
  Object.freeze({ layer: 'decor_and_eave', id: 'HB-31', name: 'wreath_berry_clusters', fn: 'drawWreathBerryClusters' }),
  Object.freeze({ layer: 'decor_and_eave', id: 'HB-30', name: 'wreath_crimson_bow', fn: 'drawWreathCrimsonBow' }),
  Object.freeze({ layer: 'decor_and_eave', id: 'HB-33', name: 'wall_downspout_pipe', fn: 'drawWallDownspoutPipe' }),
  Object.freeze({ layer: 'decor_and_eave', id: 'HB-27', name: 'eave_wall_shadow', fn: 'drawEaveWallShadow' }),
  Object.freeze({ layer: 'decor_and_eave', id: 'HB-14', name: 'eave_corbels', fn: 'drawEaveCorbels' }),
  Object.freeze({ layer: 'decor_and_eave', id: 'HB-29', name: 'sconce_glow_halo', fn: 'drawSconceGlowHalo' }),
  Object.freeze({ layer: 'decor_and_eave', id: 'HB-28', name: 'sconce_glass_core', fn: 'drawSconceGlassCore' }),
  Object.freeze({ layer: 'decor_and_eave', id: 'HB-15', name: 'sconce_iron_bracket', fn: 'drawSconceIronBracket' }),
]);

function hashSeed(input) {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return (Math.floor(Math.abs(input)) * 2654435761) >>> 0;
  }
  const str = String(input ?? 'starlight-hb17');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function createRng(seed) {
  let s = hashSeed(seed) || 1701;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, min, max) {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function withIso(ctx, fn) {
  ctx.save();
  try {
    return fn();
  } finally {
    ctx.restore();
  }
}

function finiteOr(val, fallback) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function buildDefaultWindows(bounds, door, rng, house) {
  if (Array.isArray(house.windows)) {
    return house.windows;
  }
  const { x, y, w, h } = bounds;
  const wins = [];
  const winW = clamp(w * 0.16, 26, 48);
  const winH = clamp(h * 0.23, 30, 56);
  const beltY = finiteOr(house.beltY, y + h * 0.44);

  // Upper floor pair
  const upperY = y + (beltY - y - winH) * 0.56;
  if (upperY >= y + 10 && beltY - y > winH + 14) {
    const uCount = w >= 210 ? 2 : 1;
    if (uCount === 2) {
      const gap = w * 0.28;
      wins.push({
        x: x + w * 0.5 - gap * 0.5 - winW * 0.5,
        y: upperY,
        w: winW,
        h: winH,
        cols: 2,
        rows: 2,
        curtainPalette: rng() < 0.5 ? 'crimson' : 'amber',
      });
      wins.push({
        x: x + w * 0.5 + gap * 0.5 - winW * 0.5,
        y: upperY,
        w: winW,
        h: winH,
        cols: 2,
        rows: 2,
        curtainPalette: rng() < 0.5 ? 'teal' : 'cream',
      });
    } else {
      wins.push({
        x: x + w * 0.5 - winW * 0.5,
        y: upperY,
        w: winW,
        h: winH,
        cols: 2,
        rows: 2,
        curtainPalette: 'crimson',
      });
    }
  }

  // Ground floor flanking window(s) opposite door
  const groundY = beltY + clamp(h * 0.10, 14, 24);
  const groundH = Math.min(winH * 1.04, Math.max(28, y + h - groundY - clamp(h * 0.19, 26, 40)));
  const doorLeft = door.x;
  const doorRight = door.x + door.w;
  const leftSpace = doorLeft - x;
  const rightSpace = (x + w) - doorRight;

  if (leftSpace >= winW + 22) {
    wins.push({
      x: x + leftSpace * 0.5 - winW * 0.5,
      y: groundY,
      w: winW * 0.96,
      h: groundH,
      cols: 2,
      rows: 2,
      curtainPalette: rng() < 0.5 ? 'plum' : 'amber',
    });
  }
  if (rightSpace >= winW + 22) {
    wins.push({
      x: doorRight + rightSpace * 0.5 - winW * 0.5,
      y: groundY,
      w: winW * 0.96,
      h: groundH,
      cols: 2,
      rows: 2,
      curtainPalette: rng() < 0.5 ? 'cream' : 'crimson',
    });
  }

  return wins;
}

/**
 * Assemble and draw a complete multi-part house body using all 35 atomic parts.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} house
 * @param {number} house.x - Wall left X
 * @param {number} house.y - Wall top (eave) Y
 * @param {number} house.w - Wall width
 * @param {number} house.h - Wall height (eave to footing)
 * @param {number|string} [house.seed=1701] - Deterministic PRNG seed
 * @param {'stucco'|'plank'|'stone'|'mixed'} [house.wallStyle='stucco'] - Primary facade style
 * @param {number} [house.gablePeakY] - Optional gable peak Y above house.y (enables HB-05 truss)
 * @param {number} [house.beltY] - Optional horizontal floor belt beam Y
 * @param {string|number} [house.houseNumber] - Optional plaque digits for HB-35
 * @param {object} [house.door] - Optional door rect override { x, y, w, h, shape, tone }
 * @param {Array<object>} [house.windows] - Optional window rect list
 * @param {object} [opts] - Runtime rendering options (isMobile, atlas, lightSide, snowAmount, etc.)
 * @returns {{ bounds: object, layerCount: number, partsCalled: string[] }}
 */
export function drawHouseBody(ctx, house, opts = {}) {
  if (!ctx || !house) {
    return { bounds: null, layerCount: HOUSE_BODY_LAYER_ORDER.length, partsCalled: [] };
  }

  const x = finiteOr(house.x, 0);
  const y = finiteOr(house.y, 0);
  const w = Math.max(0, finiteOr(house.w ?? house.width, 0));
  const h = Math.max(0, finiteOr(house.h ?? house.height, 0));
  if (w < 24 || h < 24) {
    return { bounds: { x, y, w, h }, layerCount: HOUSE_BODY_LAYER_ORDER.length, partsCalled: [] };
  }

  const seed = hashSeed(house.seed ?? opts.seed ?? 1701);
  const rng = createRng(seed);
  const isMobile = Boolean(opts.isMobile || opts.mobile || house.isMobile);
  const lightSide = opts.lightSide === 'right' || house.lightSide === 'right' ? 'right' : 'left';
  const lightSign = lightSide === 'right' ? 1 : -1;
  const snowAmount = clamp(finiteOr(opts.snowAmount ?? house.snowAmount, 0.8), 0, 1);
  const groundY = y + h;
  const bounds = { x, y, w, h, groundY };
  const partsCalled = [];
  const track = (id) => {
    partsCalled.push(id);
  };

  // Resolve style defaults deterministically
  const styleOptions = ['stucco', 'plank', 'stone', 'mixed'];
  const wallStyle = styleOptions.includes(house.wallStyle)
    ? house.wallStyle
    : styleOptions[seed % styleOptions.length];

  const plinthH = clamp(finiteOr(house.plinthHeight, h * 0.14), 18, 34);
  const plinthBounds = { x, y: groundY - plinthH, w, h: plinthH };
  const beltY = finiteOr(house.beltY, y + h * 0.44);
  const postWidth = clamp(w * 0.042, 6, 13);

  // Door geometry
  const defaultDoorW = clamp(w * 0.21, 34, 60);
  const defaultDoorH = clamp(h * 0.36, 56, 86);
  const doorOffsetX = house.doorSide === 'left'
    ? w * 0.28
    : house.doorSide === 'right'
      ? w * 0.72
      : w * 0.5;
  const door = {
    x: finiteOr(house.door?.x, x + doorOffsetX - defaultDoorW * 0.5),
    y: finiteOr(house.door?.y, groundY - defaultDoorH - Math.round(plinthH * 0.32)),
    w: Math.max(24, finiteOr(house.door?.w, defaultDoorW)),
    h: Math.max(36, finiteOr(house.door?.h, defaultDoorH)),
    shape: house.door?.shape ?? (rng() < 0.5 ? 'arch' : 'rect'),
    tone: house.door?.tone ?? (wallStyle === 'plank' ? 'walnut' : 'oak'),
  };

  const windows = buildDefaultWindows(bounds, door, rng, { ...house, beltY });

  // Porch canopy geometry anchored above door
  const canopyPadX = Math.max(12, door.w * 0.30);
  const canopyH = clamp(door.h * 0.28, 16, 26);
  const canopyRect = {
    x: door.x - canopyPadX,
    y: door.y - canopyH - 2,
    w: door.w + canopyPadX * 2,
    h: canopyH,
  };
  const porchStrutRect = {
    x: canopyRect.x + 2,
    y: canopyRect.y + canopyRect.h - 2,
    w: canopyRect.w - 4,
    h: clamp(door.h * 0.32, 22, 34),
  };

  // =========================================================================
  // 1. 底面墙体与肌理层 (Wall base & texture)
  // =========================================================================
  if (wallStyle === 'stucco') {
    withIso(ctx, () => {
      drawWallStuccoBase(ctx, bounds, {
        seed: seed + 2,
        tone: house.stuccoTone ?? 'warm_beige',
        lightSide,
        isMobile,
        roofSlopeFn: house.roofSlopeFn,
      });
    });
    track('HB-02');
  } else if (wallStyle === 'plank') {
    withIso(ctx, () => {
      drawWallPlankCladding(ctx, bounds, {
        seed: seed + 1,
        tone: house.plankTone ?? 'honey',
        roofSlopeFn: house.roofSlopeFn,
      });
    });
    track('HB-01');
  } else if (wallStyle === 'stone') {
    withIso(ctx, () => {
      drawWallStoneCourses(ctx, bounds, {
        seed: seed + 3,
        mortarWidth: 1.8,
        courseHeight: clamp(h * 0.065, 9, 14),
      });
    });
    track('HB-03');
  } else {
    // Mixed style: warm stucco base, plank cladding upper story, stone courses ground story
    withIso(ctx, () => {
      drawWallStuccoBase(ctx, bounds, {
        seed: seed + 2,
        tone: house.stuccoTone ?? 'warm_gray',
        lightSide,
        isMobile,
      });
    });
    track('HB-02');
    withIso(ctx, () => {
      drawWallPlankCladding(ctx, { x, y, w, h: Math.max(12, beltY - y) }, {
        seed: seed + 1,
        tone: house.plankTone ?? 'walnut',
      });
    });
    track('HB-01');
    withIso(ctx, () => {
      drawWallStoneCourses(ctx, { x, y: beltY, w, h: Math.max(12, groundY - beltY) }, {
        seed: seed + 3,
        mortarWidth: 1.7,
        courseHeight: clamp(h * 0.062, 9, 13),
      });
    });
    track('HB-03');
  }

  // HB-19: Stucco peel patches (on stucco or mixed walls)
  if ((wallStyle === 'stucco' || wallStyle === 'mixed') && house.showPeelPatches === true) {
    const patchW = clamp(w * 0.16, 26, 44);
    const patchH = clamp(h * 0.12, 18, 30);
    const patchBounds = {
      x: x + w * (wallStyle === 'mixed' ? 0.12 : 0.72) - patchW * 0.5,
      y: wallStyle === 'mixed' ? beltY + 12 : groundY - plinthH - patchH - 12,
      w: patchW,
      h: patchH,
    };
    withIso(ctx, () => {
      drawStuccoPeelPatch(ctx, patchBounds, {
        seed: seed + 19,
        palette: house.peelPalette ?? 'warm_ochre',
        count: 1,
      });
    });
    track('HB-19');
  }

  // HB-06: Protruding stone plinth base
  withIso(ctx, () => {
    drawStonePlinthBase(ctx, plinthBounds, {
      seed: seed + 6,
      overhang: clamp(w * 0.018, 3, 6),
      wallAlign: 'wall',
      courses: 2,
    });
  });
  track('HB-06');

  // HB-07: Irregular base snow drift along footing
  if (snowAmount > 0.05) {
    const driftH = clamp(plinthH * 0.58 * snowAmount, 8, 22);
    withIso(ctx, () => {
      drawBaseSnowDrift(ctx, {
        x: x - 8,
        y: groundY - driftH * 0.65,
        w: w + 16,
        h: driftH,
      }, {
        seed: seed + 7,
        lightSide,
      });
    });
    track('HB-07');
  }

  // HB-04: Left & right load-bearing corner timber posts
  withIso(ctx, () => {
    drawCornerTimberPosts(ctx, bounds, {
      seed: seed + 4,
      postWidth,
      capHeight: clamp(postWidth * 1.15, 7, 14),
      capOverhang: clamp(postWidth * 0.35, 2, 5),
      showPegs: true,
      showGrain: true,
    });
  });
  track('HB-04');

  // HB-18: Horizontal floor belt beam
  if (house.showBeltBeam !== false && h >= 90) {
    withIso(ctx, () => {
      drawFloorBeltBeam(ctx, bounds, {
        seed: seed + 18,
        splitY: beltY,
        thickness: clamp(h * 0.044, 6, 11),
        overhang: clamp(w * 0.016, 2.5, 5),
        showGrain: true,
        showJoinery: true,
        showEndBlocks: true,
      });
    });
    track('HB-18');
  }

  // HB-05: Gable truss beams (when gable peak is supplied above wall top)
  const gablePeakY = finiteOr(house.gablePeakY, NaN);
  if (Number.isFinite(gablePeakY) && gablePeakY < y - 16) {
    withIso(ctx, () => {
      drawGableTrussBeams(ctx, {
        cx: x + w * 0.5,
        leftX: x,
        rightX: x + w,
        eaveY: y,
        peakY: gablePeakY,
      }, {
        lightSign,
        showPegs: true,
        beamWidth: clamp(w * 0.032, 4.2, 7.5),
      });
    });
    track('HB-05');
  }

  // =========================================================================
  // 2. 门窗洞底与阴影层 (Opening recess & shadow)
  // 3. 门窗结构层 (Opening structure)
  // =========================================================================
  for (let i = 0; i < windows.length; i += 1) {
    const win = windows[i];
    const wSeed = seed + 100 + i * 31;
    const winRect = { x: win.x, y: win.y, w: win.w, h: win.h };
    const paneInset = clamp(Math.min(win.w, win.h) * 0.09, 2.5, 5);
    const paneRect = {
      x: win.x + paneInset,
      y: win.y + paneInset,
      w: Math.max(4, win.w - paneInset * 2),
      h: Math.max(4, win.h - paneInset * 2),
    };

    // HB-23: Oblique window cast shadow
    withIso(ctx, () => {
      drawWindowCastShadow(ctx, winRect, {
        lightSide,
        opacity: 0.92,
      });
    });
    track('HB-23');

    // HB-08: Warm interior glow glass pane
    withIso(ctx, () => {
      drawWindowGlowPane(ctx, paneRect, {
        seed: wSeed + 8,
        shape: win.shape ?? 'rect',
        tone: win.glowTone ?? 'warm',
        intensity: finiteOr(win.glowIntensity, 0.95),
        atlas: opts.atlas,
      });
    });
    track('HB-08');

    // HB-20: Semi-transparent curtain drapes
    if (win.showCurtains !== false) {
      withIso(ctx, () => {
        drawWindowCurtainDrapes(ctx, paneRect, {
          seed: wSeed + 20,
          style: win.curtainStyle ?? 'tied',
          palette: win.curtainPalette ?? 'crimson',
          shape: win.shape === 'arch' ? 'arch' : 'rect',
          openness: 0.56,
        });
      });
      track('HB-20');
    }

    // HB-34: Crystalline frost corners
    if (snowAmount > 0.15 && win.showFrost !== false) {
      withIso(ctx, () => {
        drawWindowFrostCorners(ctx, paneRect, {
          seed: wSeed + 34,
          opacity: 0.78 * snowAmount,
          density: 0.85,
          tint: 'ice',
        });
      });
      track('HB-34');
    }

    // HB-09: Recessed outer window frame
    withIso(ctx, () => {
      drawWindowOuterFrame(ctx, winRect, {
        seed: wSeed + 9,
        thickness: paneInset,
        tone: win.frameTone ?? 'timber',
        showPegs: true,
      });
    });
    track('HB-09');

    // HB-21: Internal cross / multi-pane mullions
    withIso(ctx, () => {
      drawWindowMullionGrid(ctx, paneRect, {
        cols: win.cols ?? 2,
        rows: win.rows ?? 2,
        tone: win.mullionTone ?? 'timber',
        warmBounce: true,
      });
    });
    track('HB-21');

    // HB-10: Symmetrical open louvered shutters
    if (win.showShutters !== false && house.showShutters !== false) {
      withIso(ctx, () => {
        drawWindowShutters(ctx, winRect, {
          seed: wSeed + 10,
          palette: win.shutterPalette ?? (wallStyle === 'plank' ? 'walnut' : 'pine'),
          shutterWidthRatio: 0.40,
          gapRatio: 0.032,
          isMobile,
        });
      });
      track('HB-10');
    }

    // HB-22: Window sill snow pillow & micro icicles
    if (snowAmount > 0.1 && win.showSillSnow !== false) {
      const sillRect = {
        x: win.x - 3,
        y: win.y + win.h,
        w: win.w + 6,
        h: clamp(win.h * 0.14 * snowAmount, 5, 8),
      };
      withIso(ctx, () => {
        drawWindowSillSnow(ctx, sillRect, {
          seed: wSeed + 22,
          isMobile,
          warmLight: 0.78,
        });
      });
      track('HB-22');
    }
  }

  // =========================================================================
  // 4. 门廊与五金层 (Door, porch & hardware)
  // =========================================================================
  // HB-12: Wooden door panel slab
  withIso(ctx, () => {
    drawDoorWoodPanel(ctx, door, {
      shape: door.shape,
      tone: door.tone,
      seed: seed + 12,
    });
  });
  track('HB-12');

  // HB-32: Two-tier bluestone door steps
  const stepW = door.w + Math.max(18, door.w * 0.46);
  const stepH = clamp(plinthH * 0.92, 22, 34);
  const stepRect = {
    x: door.x + door.w * 0.5 - stepW * 0.5,
    y: groundY - stepH * 0.45,
    w: stepW,
    h: stepH,
  };
  withIso(ctx, () => {
    drawDoorStoneSteps(ctx, stepRect, {
      seed: seed + 32,
      isMobile,
      snowAmount,
    });
  });
  track('HB-32');

  // HB-13: Door brass knocker
  withIso(ctx, () => {
    drawDoorBrassKnocker(ctx, {
      x: door.x + door.w * 0.5,
      y: door.y + door.h * 0.56,
      size: clamp(door.w * 0.34, 18, 28),
    }, {
      seed: seed + 13,
      mobile: isMobile,
    });
  });
  track('HB-13');

  // HB-26: Door lock escutcheon & keyhole
  withIso(ctx, () => {
    drawDoorLockEscutcheon(ctx, {
      x: door.x + door.w * 0.80,
      y: door.y + door.h * 0.58,
      size: clamp(door.w * 0.36, 16, 26),
    }, {
      seed: seed + 26,
      mobile: isMobile,
    });
  });
  track('HB-26');

  // HB-35: House number plaque above door or cleanly beside jamb
  const plaqueW = clamp(door.w * 0.48, 22, 32);
  const plaqueH = clamp(plaqueW * 0.58, 14, 19);
  const plaqueSide = door.x + door.w * 0.5 > x + w * 0.5 ? -1 : 1;
  const plaqueX = plaqueSide === 1
    ? door.x + door.w + 6
    : door.x - plaqueW - 6;
  withIso(ctx, () => {
    drawHouseNumberPlaque(ctx, {
      x: clamp(plaqueX, x + postWidth + 4, x + w - postWidth - plaqueW - 4),
      y: door.y + door.h * 0.62,
      w: plaqueW,
      h: plaqueH,
    }, {
      seed: seed + 35,
      number: house.houseNumber,
      style: house.plaqueStyle ?? (wallStyle === 'plank' ? 'burgundy' : 'cobalt'),
      isMobile,
    });
  });
  track('HB-35');

  // HB-25: Diagonal porch canopy support struts (beneath canopy)
  withIso(ctx, () => {
    drawDoorPorchStruts(ctx, porchStrutRect, {
      seed: seed + 25,
      mobile: isMobile,
    });
  });
  track('HB-25');

  // HB-11: Pitched wooden porch canopy body
  withIso(ctx, () => {
    drawDoorPorchCanopy(ctx, canopyRect, {
      seed: seed + 11,
      style: house.canopyStyle ?? 'shingle',
      tone: house.canopyTone ?? (wallStyle === 'plank' ? 'walnut' : 'cedar'),
      mobile: isMobile,
    });
  });
  track('HB-11');

  // HB-24: Thick rounded snow cap atop porch canopy
  if (snowAmount > 0.08) {
    withIso(ctx, () => {
      drawDoorPorchSnowCap(ctx, {
        x: canopyRect.x - 1,
        y: canopyRect.y + 1,
        w: canopyRect.w + 2,
        h: canopyRect.h * 0.72,
      }, {
        seed: seed + 24,
        isMobile,
        lightSide,
      });
    });
    track('HB-24');
  }

  // HB-36: Hanging translucent porch eave icicles
  if (snowAmount > 0.2) {
    withIso(ctx, () => {
      drawPorchEaveIcicles(ctx, {
        x: canopyRect.x + 2,
        y: canopyRect.y + canopyRect.h - 1,
        w: canopyRect.w - 4,
      }, {
        seed: seed + 36,
        isMobile,
        lightDir: lightSide,
        maxLength: clamp(door.h * 0.14 * snowAmount, 6, 12),
        minLength: 3,
      });
    });
    track('HB-36');
  }

  // =========================================================================
  // 5. 装饰与檐下层 (Decor & eave)
  // =========================================================================
  // Wreath trio on door: HB-16 -> HB-31 -> HB-30
  if (house.showWreath !== false) {
    const wx = door.x + door.w * 0.5;
    const wy = door.y + door.h * 0.30;
    const wr = clamp(door.w * 0.25, 10, 18);

    withIso(ctx, () => {
      drawWreathPineRing(ctx, { x: wx, y: wy, r: wr }, {
        seed: seed + 16,
        isMobile,
        palette: house.wreathPalette ?? 'classic',
      });
    });
    track('HB-16');

    withIso(ctx, () => {
      drawWreathBerryClusters(ctx, { x: wx, y: wy, r: wr }, {
        seed: seed + 31,
        isMobile,
        clusterCount: 4,
        avoidAngle: -Math.PI * 0.5,
      });
    });
    track('HB-31');

    withIso(ctx, () => {
      drawWreathCrimsonBow(ctx, {
        x: wx,
        y: wy - wr * 0.88,
        size: wr * 1.12,
      }, {
        seed: seed + 30,
        isMobile,
        palette: 'crimson',
      });
    });
    track('HB-30');
  }

  // HB-33: Corner vertical downspout pipe
  if (house.showDownspout !== false) {
    const pipeOnRight = house.downspoutSide ? house.downspoutSide === 'right' : lightSide === 'left';
    const pipeW = clamp(w * 0.036, 9, 14);
    const pipeX = pipeOnRight ? x + w - postWidth * 0.45 : x + postWidth * 0.45;
    withIso(ctx, () => {
      drawWallDownspoutPipe(ctx, {
        x: pipeX,
        topY: y + 2,
        bottomY: groundY - 2,
        width: pipeW,
      }, {
        seed: seed + 33,
        isMobile,
        elbowDir: pipeOnRight ? 1 : -1,
        material: house.downspoutMaterial ?? (wallStyle === 'stone' ? 'verdigris' : 'castIron'),
      });
    });
    track('HB-33');
  }

  // HB-27: Eave cast wall shadow band
  withIso(ctx, () => {
    drawEaveWallShadow(ctx, { x: x - 4, y, w: w + 8 }, {
      depth: clamp(h * 0.14, 16, 32),
      intensity: 1.0,
    });
  });
  track('HB-27');

  // HB-14: Carved wooden eave corbels
  withIso(ctx, () => {
    drawEaveCorbels(ctx, { x, y: y + 1, w }, {
      seed: seed + 14,
      corbelHeight: clamp(h * 0.085, 11, 20),
      corbelWidth: clamp(w * 0.032, 6, 11),
      mobile: isMobile,
    });
  });
  track('HB-14');

  // Sconce trio flanking door: HB-29 -> HB-28 -> HB-15
  if (house.showSconces !== false) {
    const sconceSize = clamp(door.h * 0.34, 24, 30);
    const sconceY = door.y + door.h * 0.32;
    const sconceConfigs = [
      { x: door.x - Math.max(4, sconceSize * 0.14), side: -1 },
      { x: door.x + door.w + Math.max(4, sconceSize * 0.14), side: 1 },
    ];
    for (let i = 0; i < sconceConfigs.length; i += 1) {
      const sc = sconceConfigs[i];
      if (sc.x < x + postWidth || sc.x > x + w - postWidth) continue;
      const lcX = sc.x + sc.side * 0.14 * sconceSize;
      const lcY = sconceY + 0.08 * sconceSize;

      withIso(ctx, () => {
        drawSconceGlowHalo(ctx, { x: lcX, y: lcY, r: sconceSize * 1.15 }, {
          seed: seed + 29 + i,
          intensity: 0.92,
          tint: 'warm',
          atlas: opts.atlas,
        });
      });
      track('HB-29');

      withIso(ctx, () => {
        drawSconceGlassCore(ctx, { x: lcX, y: lcY, size: sconceSize * 0.25 }, {
          seed: seed + 28 + i,
          tone: 'warm',
          intensity: 1.0,
          mobile: isMobile,
          atlas: opts.atlas,
        });
      });
      track('HB-28');

      withIso(ctx, () => {
        drawSconceIronBracket(ctx, { x: sc.x, y: sconceY, size: sconceSize }, {
          seed: seed + 15 + i,
          side: sc.side,
          isMobile,
        });
      });
      track('HB-15');
    }
  }

  return {
    bounds,
    layerCount: HOUSE_BODY_LAYER_ORDER.length,
    partsCalled,
    wallStyle,
    door,
    windows,
    canopyRect,
  };
}

export default drawHouseBody;
