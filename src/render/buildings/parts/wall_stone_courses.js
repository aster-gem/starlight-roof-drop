/**
 * src/render/buildings/parts/wall_stone_courses.js
 * Atomic part HB-03: Staggered coursed stone masonry wall body only.
 *
 * Strictly scoped to the masonry wall field:
 *   - NO base plinth / foundation skirt
 *   - NO doors, windows, sills, or roof/eave trim
 *
 * Zero-build pure ES module.
 * Strict ctx.save()/restore() isolation.
 * Hard floors:
 *   - Visible stone block height >= 7px
 *   - Recessed dark mortar joint width >= 1.5px
 *   - Top-left lit chamfer bevel on every stone
 *   - No sub-pixel micro-noise (macro painterly facets only)
 *   - High luminance/warmth separation against deep navy night sky #0D182E
 */

const PALETTES = {
  warm_limestone: {
    mortar: '#262328',
    mortarDeep: '#1A181D',
    base: '#8A8076',
    light: '#B3A798',
    dark: '#5E5650',
    bevelLight: '#E2D6C3',
    bevelShade: '#3E3834',
    accentWarm: '#9E856B',
    accentCool: '#6F7784',
    crack: '#3A3431',
  },
  honey_sandstone: {
    mortar: '#2E231D',
    mortarDeep: '#1F1713',
    base: '#9C7F60',
    light: '#C6A680',
    dark: '#6D553E',
    bevelLight: '#F0D8B3',
    bevelShade: '#4A3828',
    accentWarm: '#B3865B',
    accentCool: '#847463',
    crack: '#433122',
  },
  slate_moon: {
    mortar: '#1F2836',
    mortarDeep: '#151C27',
    base: '#687991',
    light: '#8FA3BD',
    dark: '#465469',
    bevelLight: '#CBD9EC',
    bevelShade: '#2F3B4D',
    accentWarm: '#7C7F91',
    accentCool: '#586F8A',
    crack: '#2B3544',
  },
  granite_warm: {
    mortar: '#232227',
    mortarDeep: '#17161B',
    base: '#7D787B',
    light: '#A6A0A1',
    dark: '#545055',
    bevelLight: '#D8D1CE',
    bevelShade: '#39363B',
    accentWarm: '#91807A',
    accentCool: '#697282',
    crack: '#322F33',
  },
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function parseHex(hex) {
  if (typeof hex !== 'string') return [138, 128, 118];
  const s = hex.trim().replace(/^#/, '');
  if (s.length === 3) {
    return [
      parseInt(s[0] + s[0], 16),
      parseInt(s[1] + s[1], 16),
      parseInt(s[2] + s[2], 16),
    ];
  }
  if (s.length === 6) {
    return [
      parseInt(s.slice(0, 2), 16),
      parseInt(s.slice(2, 4), 16),
      parseInt(s.slice(4, 6), 16),
    ];
  }
  return [138, 128, 118];
}

function mixRgb(a, b, t) {
  const k = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function rgba(rgb, alpha = 1) {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function createRng(seed) {
  let state = (seed >>> 0) || 103;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function resolvePalette(opts) {
  const key =
    typeof opts.variant === 'string' && PALETTES[opts.variant]
      ? opts.variant
      : typeof opts.palette === 'string' && PALETTES[opts.palette]
        ? opts.palette
        : 'warm_limestone';
  const base = PALETTES[key];
  const custom = opts.palette && typeof opts.palette === 'object' ? opts.palette : {};
  return {
    mortar: parseHex(custom.mortar || base.mortar),
    mortarDeep: parseHex(custom.mortarDeep || base.mortarDeep),
    base: parseHex(custom.base || base.base),
    light: parseHex(custom.light || base.light),
    dark: parseHex(custom.dark || base.dark),
    bevelLight: parseHex(custom.bevelLight || base.bevelLight),
    bevelShade: parseHex(custom.bevelShade || base.bevelShade),
    accentWarm: parseHex(custom.accentWarm || base.accentWarm),
    accentCool: parseHex(custom.accentCool || base.accentCool),
    crack: parseHex(custom.crack || base.crack),
  };
}

/**
 * Trace a hand-dressed stone polygon with chamfered corners.
 * Returns the 8 vertices in clockwise order starting at top-left-horizontal.
 */
function buildStoneVertices(x, y, w, h, cutTL, cutTR, cutBR, cutBL, jitter) {
  return [
    [x + cutTL, y + jitter.t0],
    [x + w - cutTR, y + jitter.t1],
    [x + w + jitter.r0, y + cutTR],
    [x + w + jitter.r1, y + h - cutBR],
    [x + w - cutBR, y + h + jitter.b0],
    [x + cutBL, y + h + jitter.b1],
    [x + jitter.l0, y + h - cutBL],
    [x + jitter.l1, y + cutTL],
  ];
}

function tracePoly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
}

/**
 * Deterministic layout generator shared by Canvas renderer and structural tests.
 */
export function buildStoneCoursesLayout(bounds, opts = {}) {
  const x0 = Number.isFinite(bounds?.x) ? bounds.x : 0;
  const y0 = Number.isFinite(bounds?.y) ? bounds.y : 0;
  const width = Number.isFinite(bounds?.w)
    ? bounds.w
    : Number.isFinite(bounds?.width)
      ? bounds.width
      : 0;
  const height = Number.isFinite(bounds?.h)
    ? bounds.h
    : Number.isFinite(bounds?.height)
      ? bounds.height
      : 0;

  const mortarWidth = Math.max(1.5, Number.isFinite(opts.mortarWidth) ? opts.mortarWidth : 2.0);
  const baseCourseH = Math.max(7, Number.isFinite(opts.courseHeight) ? opts.courseHeight : 11);
  const rng = createRng(Number.isFinite(opts.seed) ? opts.seed : 103);

  const courses = [];
  if (width <= 0 || height <= 0) {
    return { mortarWidth, baseCourseH, courses };
  }

  let curY = y0 + mortarWidth * 0.5;
  let rowIndex = 0;
  let prevJoints = [];

  while (curY < y0 + height - 0.5) {
    // Allow subtle hand-dressed height rhythm while keeping visible stone height >= 7px
    const rowJitter = (rng() - 0.5) * Math.min(2.0, baseCourseH * 0.16);
    const stoneH = Math.max(7, baseCourseH + rowJitter);
    const nextJoints = [];
    const stones = [];

    const minW = Math.max(14, stoneH * 1.35);
    const maxW = Math.max(minW + 8, stoneH * 2.45);
    const avgW = (minW + maxW) * 0.5;

    // Stagger odd rows roughly half a stone width relative to even rows
    const stagger = rowIndex % 2 === 1 ? -(avgW * (0.42 + rng() * 0.16)) : -(rng() * avgW * 0.18);
    let curX = x0 + stagger;

    while (curX < x0 + width) {
      let stoneW = minW + rng() * (maxW - minW);
      let candidateJoint = curX + stoneW + mortarWidth * 0.5;

      // Strictly stagger vertical joints away from the previous course (true 错缝)
      const minJointGap = mortarWidth * 2.2 + 2.5;
      for (let attempt = 0; attempt < 4; attempt++) {
        let conflict = null;
        for (let j = 0; j < prevJoints.length; j++) {
          const pj = prevJoints[j];
          if (Math.abs(candidateJoint - pj) < minJointGap) {
            conflict = pj;
            break;
          }
        }
        if (conflict === null) break;
        const delta = candidateJoint >= conflict
          ? (conflict + minJointGap) - candidateJoint
          : (conflict - minJointGap) - candidateJoint;
        const nextW = stoneW + delta;
        if (nextW >= minW * 0.82 && nextW <= maxW * 1.25) {
          stoneW = nextW;
        } else {
          stoneW = clamp(
            candidateJoint >= conflict ? conflict + minJointGap - curX - mortarWidth * 0.5 : conflict - minJointGap - curX - mortarWidth * 0.5,
            minW * 0.78,
            maxW * 1.32,
          );
          if (Math.abs(curX + stoneW + mortarWidth * 0.5 - conflict) < minJointGap) {
            stoneW = conflict + minJointGap + 0.5 - curX - mortarWidth * 0.5;
          }
        }
        candidateJoint = curX + stoneW + mortarWidth * 0.5;
      }

      if (curX + stoneW > x0 && curX < x0 + width) {
        const cutBase = clamp(Math.min(stoneH, stoneW) * 0.13, 1.1, 2.2);
        const shadeShift = (rng() - 0.5) * 0.42;
        const tintRoll = rng();
        const tintKind = tintRoll < 0.28 ? 'warm' : tintRoll > 0.72 ? 'cool' : 'neutral';
        const tintAmount = tintKind === 'neutral' ? 0 : 0.14 + rng() * 0.18;

        stones.push({
          row: rowIndex,
          x: curX,
          y: curY,
          w: stoneW,
          h: stoneH,
          cuts: {
            tl: cutBase * (0.85 + rng() * 0.35),
            tr: cutBase * (0.85 + rng() * 0.35),
            br: cutBase * (0.85 + rng() * 0.35),
            bl: cutBase * (0.85 + rng() * 0.35),
          },
          jitter: {
            t0: (rng() - 0.5) * 0.5,
            t1: (rng() - 0.5) * 0.5,
            r0: (rng() - 0.5) * 0.5,
            r1: (rng() - 0.5) * 0.5,
            b0: (rng() - 0.5) * 0.5,
            b1: (rng() - 0.5) * 0.5,
            l0: (rng() - 0.5) * 0.5,
            l1: (rng() - 0.5) * 0.5,
          },
          shadeShift,
          tintKind,
          tintAmount,
          hasFacet: rng() < 0.42,
          facetRatio: 0.28 + rng() * 0.34,
          facetSide: rng() < 0.5 ? 0 : 1,
          hasChip: rng() < 0.16 && stoneW >= 18,
          chipX: 0.25 + rng() * 0.5,
          chipLen: 2.2 + rng() * 2.6,
        });
      }

      nextJoints.push(candidateJoint);
      curX += stoneW + mortarWidth;
    }

    courses.push({
      row: rowIndex,
      y: curY,
      h: stoneH,
      stones,
    });

    prevJoints = nextJoints;
    curY += stoneH + mortarWidth;
    rowIndex += 1;
  }

  return { mortarWidth, baseCourseH, courses };
}

/**
 * Draw staggered coursed stone masonry strictly inside `bounds`.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} bounds
 * @param {object} [opts]
 */
export function drawWallStoneCourses(ctx, bounds, opts = {}) {
  const x = Number.isFinite(bounds?.x) ? bounds.x : 0;
  const y = Number.isFinite(bounds?.y) ? bounds.y : 0;
  const w = Number.isFinite(bounds?.w)
    ? bounds.w
    : Number.isFinite(bounds?.width)
      ? bounds.width
      : 0;
  const h = Number.isFinite(bounds?.h)
    ? bounds.h
    : Number.isFinite(bounds?.height)
      ? bounds.height
      : 0;

  if (!ctx || w <= 0 || h <= 0) return;

  const pal = resolvePalette(opts);
  const isMobile = Boolean(opts.isMobile || opts.mobile || opts.device === 'mobile');
  const mainLw = isMobile ? 1.25 : 1.5;
  const doClip = opts.clip !== false;
  const bevelW = clamp(Number.isFinite(opts.bevelWidth) ? opts.bevelWidth : 1.75, 1.1, 2.8);
  const layout = buildStoneCoursesLayout({ x, y, w, h }, opts);

  ctx.save();
  try {
    if (doClip) {
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
    }

    // 1. Deep recessed dark mortar bed across the entire wall field
    const mortarGrad = ctx.createLinearGradient(x, y, x + w * 0.45, y + h);
    mortarGrad.addColorStop(0, rgba(mixRgb(pal.mortar, pal.base, 0.14), 1));
    mortarGrad.addColorStop(0.55, rgba(pal.mortar, 1));
    mortarGrad.addColorStop(1, rgba(pal.mortarDeep, 1));
    ctx.fillStyle = mortarGrad;
    ctx.fillRect(x, y, w, h);

    // 2. Render each staggered stone course
    for (let c = 0; c < layout.courses.length; c++) {
      const course = layout.courses[c];
      for (let s = 0; s < course.stones.length; s++) {
        const st = course.stones[s];
        const pts = buildStoneVertices(
          st.x,
          st.y,
          st.w,
          st.h,
          st.cuts.tl,
          st.cuts.tr,
          st.cuts.br,
          st.cuts.bl,
          st.jitter,
        );

        // Compute per-stone base tones with warm/cool variation (clear separation from #0D182E)
        let midTone = pal.base;
        if (st.tintKind === 'warm') {
          midTone = mixRgb(midTone, pal.accentWarm, st.tintAmount);
        } else if (st.tintKind === 'cool') {
          midTone = mixRgb(midTone, pal.accentCool, st.tintAmount);
        }
        if (st.shadeShift >= 0) {
          midTone = mixRgb(midTone, pal.light, st.shadeShift);
        } else {
          midTone = mixRgb(midTone, pal.dark, -st.shadeShift);
        }

        const faceTL = mixRgb(midTone, pal.light, 0.36);
        const faceBR = mixRgb(midTone, pal.dark, 0.34);
        const hiBevel = mixRgb(midTone, pal.bevelLight, 0.68);
        const loBevel = mixRgb(midTone, pal.bevelShade, 0.62);

        // Base stone polygon fill with top-left to bottom-right directional gradient
        tracePoly(ctx, pts);
        const faceGrad = ctx.createLinearGradient(st.x, st.y, st.x + st.w, st.y + st.h);
        faceGrad.addColorStop(0, rgba(faceTL, 1));
        faceGrad.addColorStop(0.5, rgba(midTone, 1));
        faceGrad.addColorStop(1, rgba(faceBR, 1));
        ctx.fillStyle = faceGrad;
        ctx.fill();

        // Clip inside individual stone for clean bevel chamfers and macro facet plane
        ctx.save();
        try {
          tracePoly(ctx, pts);
          ctx.clip();

          // Optional macro mineral facet plane (broad shape, zero micro-noise)
          if (st.hasFacet) {
            const fx = st.x + st.w * (st.facetSide === 0 ? 0.0 : st.facetRatio);
            const fw = st.w * (st.facetSide === 0 ? st.facetRatio : 1.0 - st.facetRatio);
            ctx.beginPath();
            ctx.moveTo(fx, st.y);
            ctx.lineTo(fx + fw, st.y);
            ctx.lineTo(fx + fw * 0.78, st.y + st.h);
            ctx.lineTo(fx + fw * 0.14, st.y + st.h);
            ctx.closePath();
            ctx.fillStyle = st.facetSide === 0
              ? rgba(pal.bevelLight, 0.14)
              : rgba(pal.bevelShade, 0.14);
            ctx.fill();
          }

          // Bottom-right shadow bevel / undercut grounding stone into dark mortar
          ctx.beginPath();
          ctx.moveTo(st.x + st.w, st.y);
          ctx.lineTo(st.x + st.w, st.y + st.h);
          ctx.lineTo(st.x, st.y + st.h);
          ctx.lineTo(st.x + bevelW * 0.8, st.y + st.h - bevelW);
          ctx.lineTo(st.x + st.w - bevelW, st.y + st.h - bevelW);
          ctx.lineTo(st.x + st.w - bevelW, st.y + bevelW * 0.8);
          ctx.closePath();
          ctx.fillStyle = rgba(loBevel, 0.88);
          ctx.fill();

          // Top-left lit chamfer bevel catching upper-left key light
          ctx.beginPath();
          ctx.moveTo(st.x, st.y + st.h);
          ctx.lineTo(st.x, st.y);
          ctx.lineTo(st.x + st.w, st.y);
          ctx.lineTo(st.x + st.w - bevelW * 0.85, st.y + bevelW);
          ctx.lineTo(st.x + bevelW, st.y + bevelW);
          ctx.lineTo(st.x + bevelW, st.y + st.h - bevelW * 0.85);
          ctx.closePath();
          ctx.fillStyle = rgba(hiBevel, 0.92);
          ctx.fill();

          // Crisp corner catchlight tick right on the top-left chamfer
          ctx.beginPath();
          ctx.moveTo(pts[7][0] + 0.3, pts[7][1] + 0.8);
          ctx.lineTo(pts[0][0] + 0.8, pts[0][1] + 0.3);
          ctx.lineTo(st.x + Math.min(st.w * 0.45, 7.5), st.y + 0.8);
          ctx.strokeStyle = rgba(pal.bevelLight, 0.9);
          ctx.lineWidth = mainLw;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();

          // Occasional chunky dressed-edge notch / hairline fracture (>= 1.0px, no fuzz)
          if (st.hasChip) {
            const cx = st.x + st.w * st.chipX;
            ctx.beginPath();
            ctx.moveTo(cx, st.y + 0.4);
            ctx.lineTo(cx + 1.1, st.y + st.chipLen * 0.55);
            ctx.lineTo(cx - 0.6, st.y + st.chipLen);
            ctx.strokeStyle = rgba(pal.crack, 0.52);
            ctx.lineWidth = mainLw;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.stroke();
          }
        } finally {
          ctx.restore();
        }
      }
    }

    // 3. Subtle broad wall-level directional lighting wash (top-left lit -> bottom-right anchored)
    const wash = ctx.createLinearGradient(x, y, x + w, y + h);
    wash.addColorStop(0, rgba(pal.bevelLight, 0.11));
    wash.addColorStop(0.5, rgba(pal.base, 0.0));
    wash.addColorStop(1, rgba(pal.mortarDeep, 0.18));
    ctx.fillStyle = wash;
    ctx.fillRect(x, y, w, h);
  } finally {
    ctx.restore();
  }
}

export default drawWallStoneCourses;
