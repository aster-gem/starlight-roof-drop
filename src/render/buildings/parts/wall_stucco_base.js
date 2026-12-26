/**
 * HB-02: Warm-gray / muted-beige stucco wall base panel.
 * Zero-build pure ES module. Strictly NO canvas blur effects.
 * Sole subject: stucco wall base panel only (no peeling patches, pillars, doors, or windows).
 */

const NIGHT_SKY_HEX = '#0D182E';

const TONE_PALETTES = {
  warm_beige: {
    base: '#7F7467',
    litWarm: '#9B8E7C',
    midWarm: '#867A6B',
    shadeCool: '#5E606B',
    eaveCool: '#4E5361',
    groundShade: '#524D49',
    planeWarm: 'rgba(182, 166, 142, 0.16)',
    planeCool: 'rgba(78, 86, 104, 0.15)',
    planeMid: 'rgba(142, 130, 114, 0.11)',
    trowelArcLight: 'rgba(196, 182, 158, 0.12)',
    trowelArcDark: 'rgba(66, 62, 68, 0.11)',
    edgeHighlight: 'rgba(202, 187, 164, 0.44)',
    edgeShadow: 'rgba(46, 48, 58, 0.52)',
    border: '#3C3E4A',
  },
  warm_gray: {
    base: '#76716B',
    litWarm: '#90887D',
    midWarm: '#7C766F',
    shadeCool: '#585D68',
    eaveCool: '#4A505E',
    groundShade: '#4B4947',
    planeWarm: 'rgba(170, 160, 144, 0.16)',
    planeCool: 'rgba(74, 82, 100, 0.16)',
    planeMid: 'rgba(132, 126, 118, 0.11)',
    trowelArcLight: 'rgba(184, 174, 158, 0.12)',
    trowelArcDark: 'rgba(62, 62, 70, 0.11)',
    edgeHighlight: 'rgba(192, 182, 166, 0.42)',
    edgeShadow: 'rgba(42, 46, 56, 0.52)',
    border: '#373A46',
  },
  muted_sand: {
    base: '#877965',
    litWarm: '#A3927B',
    midWarm: '#8D7E69',
    shadeCool: '#626168',
    eaveCool: '#53545E',
    groundShade: '#575048',
    planeWarm: 'rgba(192, 174, 144, 0.17)',
    planeCool: 'rgba(82, 84, 98, 0.14)',
    planeMid: 'rgba(148, 134, 112, 0.11)',
    trowelArcLight: 'rgba(204, 186, 156, 0.13)',
    trowelArcDark: 'rgba(70, 62, 60, 0.11)',
    edgeHighlight: 'rgba(210, 192, 162, 0.46)',
    edgeShadow: 'rgba(48, 46, 54, 0.52)',
    border: '#3F3C44',
  },
};

function createRng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function resolvePalette(tone) {
  if (tone && typeof tone === 'object') {
    const base = tone.base ?? TONE_PALETTES.warm_beige.base;
    return {
      ...TONE_PALETTES.warm_beige,
      ...tone,
      base,
    };
  }
  return TONE_PALETTES[tone] ?? TONE_PALETTES.warm_beige;
}

function buildClipPath(ctx, x, y, w, h, roofSlopeFn) {
  ctx.beginPath();
  if (typeof roofSlopeFn === 'function') {
    const sampleStep = Math.max(2, Math.min(8, w / 24));
    const clampY = (val) => Math.max(y, Math.min(y + h, Number.isFinite(val) ? val : y));

    ctx.moveTo(x, y + h);
    ctx.lineTo(x, clampY(roofSlopeFn(x)));
    for (let px = x + sampleStep; px < x + w; px += sampleStep) {
      ctx.lineTo(px, clampY(roofSlopeFn(px)));
    }
    ctx.lineTo(x + w, clampY(roofSlopeFn(x + w)));
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  } else {
    ctx.rect(x, y, w, h);
  }
}

/**
 * Draw a warm-gray / muted-beige stucco wall base panel with broad warm-to-cool
 * directional lighting gradients, soft broad plaster tonal washes, and crisp
 * structural edge framing. No peeling patches, pillars, doors, or windows.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number, groundY?: number }} bounds
 * @param {{
 *   tone?: 'warm_beige' | 'warm_gray' | 'muted_sand' | object,
 *   roofSlopeFn?: (x: number) => number,
 *   seed?: number,
 *   isMobile?: boolean,
 *   device?: 'desktop' | 'mobile',
 *   lightSide?: 'left' | 'right',
 *   strokeWidth?: number,
 *   borderWidth?: number,
 *   showBorder?: boolean,
 * }} [opts]
 */
export function drawWallStuccoBase(ctx, bounds, opts = {}) {
  if (!ctx || !bounds) return;
  const x = Number(bounds.x);
  const y = Number(bounds.y);
  const w = Number(bounds.w);
  const h = Number(bounds.h);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) return;
  if (w <= 0 || h <= 0) return;

  const groundY = Number.isFinite(Number(bounds.groundY)) ? Number(bounds.groundY) : y + h;
  const isMobile = opts.isMobile === true || opts.device === 'mobile';
  const minLineWidth = isMobile ? 1.25 : 1.5;
  const structuralLW = Math.max(minLineWidth, Number(opts.strokeWidth) || minLineWidth);
  const borderLW = Math.max(minLineWidth, Number(opts.borderWidth) || (isMobile ? 1.5 : 1.75));
  const lightRight = opts.lightSide === 'right';
  const palette = resolvePalette(opts.tone);
  const rng = createRng(opts.seed ?? 202602);
  const showBorder = opts.showBorder !== false;

  ctx.save();
  try {
    buildClipPath(ctx, x, y, w, h, opts.roofSlopeFn);
    ctx.clip();

    // 1. Solid opaque base fill guarantees zero night-sky leaks.
    ctx.fillStyle = palette.base;
    ctx.fillRect(x, y, w, h);

    // 2. Primary broad-mass warm-to-cool directional light gradient.
    const gx0 = lightRight ? x + w * 0.94 : x + w * 0.06;
    const gx1 = lightRight ? x + w * 0.06 : x + w * 0.94;
    const gy0 = y + h * 0.06;
    const gy1 = Math.min(y + h, groundY);
    const mainGrad = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
    mainGrad.addColorStop(0.0, palette.litWarm);
    mainGrad.addColorStop(0.48, palette.midWarm);
    mainGrad.addColorStop(1.0, palette.shadeCool);
    ctx.fillStyle = mainGrad;
    ctx.fillRect(x, y, w, h);

    // 3. Soft broad radial tonal washes (warm lit mass + cool shade mass) for natural plaster volume.
    if (typeof ctx.createRadialGradient === 'function') {
      const washSeeds = [
        {
          cx: lightRight ? x + w * 0.78 : x + w * 0.22,
          cy: y + h * 0.28,
          r: Math.max(w, h) * 0.72,
          inner: palette.planeWarm,
          outer: 'rgba(182, 166, 142, 0)',
        },
        {
          cx: lightRight ? x + w * 0.20 : x + w * 0.80,
          cy: y + h * 0.74,
          r: Math.max(w, h) * 0.68,
          inner: palette.planeCool,
          outer: 'rgba(78, 86, 104, 0)',
        },
      ];
      const extraCount = 3;
      for (let i = 0; i < extraCount; i++) {
        washSeeds.push({
          cx: x + w * (0.18 + rng() * 0.64),
          cy: y + h * (0.20 + rng() * 0.60),
          r: Math.max(w, h) * (0.36 + rng() * 0.28),
          inner: i % 2 === 0 ? palette.planeWarm : palette.planeMid,
          outer: 'rgba(142, 130, 114, 0)',
        });
      }
      for (const wash of washSeeds) {
        const rg = ctx.createRadialGradient(
          wash.cx,
          wash.cy,
          Math.max(4, wash.r * 0.05),
          wash.cx,
          wash.cy,
          wash.r
        );
        rg.addColorStop(0.0, wash.inner);
        rg.addColorStop(1.0, wash.outer);
        ctx.fillStyle = rg;
        ctx.fillRect(x, y, w, h);
      }
    }

    // 3b. Subtle full-width plastered masonry courses so stucco walls never read as a flat slab.
    const courseH = Math.max(9, Math.min(13, h / 8));
    const mortarW = Math.max(minLineWidth, 1.25);
    const brickMinW = Math.max(18, Math.min(28, w / 9));
    let rowIdx = 0;
    for (let cy = y; cy < y + h; cy += courseH) {
      const ch = Math.min(courseH, y + h - cy);
      let bx = x - (rowIdx % 2 === 1 ? brickMinW * 0.5 : 0);
      while (bx < x + w) {
        const bw = brickMinW * (0.85 + rng() * 0.35);
        const shade = rng();
        if (shade > 0.55) {
          ctx.fillStyle = palette.trowelArcLight;
          ctx.fillRect(bx, cy, bw, ch);
        } else if (shade < 0.30) {
          ctx.fillStyle = palette.trowelArcDark;
          ctx.fillRect(bx, cy, bw, ch);
        }
        ctx.strokeStyle = 'rgba(52, 50, 56, 0.22)';
        ctx.lineWidth = mortarW * 0.75;
        ctx.beginPath();
        ctx.moveTo(bx, cy);
        ctx.lineTo(bx, cy + ch);
        ctx.stroke();
        bx += bw;
      }
      ctx.strokeStyle = 'rgba(52, 50, 56, 0.24)';
      ctx.lineWidth = mortarW * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, cy);
      ctx.lineTo(x + w, cy);
      ctx.stroke();
      rowIdx++;
    }

    // 4. Subtle broad directional trowel sweeps (soft painterly stucco feel, strictly >= minLineWidth).
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const sweepCount = Math.max(4, Math.min(8, Math.round(h / 15)));
    for (let i = 0; i < sweepCount; i++) {
      const sy = y + ((i + 0.55) / (sweepCount + 0.2)) * h + (rng() - 0.5) * Math.min(6, h * 0.06);
      const span = Math.max(w * 0.30, w * (0.34 + rng() * 0.34));
      const sx0 = x + rng() * Math.max(1, w - span * 0.78) - span * 0.12;
      const sx1 = sx0 + span;
      const tilt = (lightRight ? 1 : -1) * (1.2 + rng() * 2.8);
      const arch = (rng() < 0.5 ? -1 : 1) * (1.0 + rng() * 2.6);

      ctx.lineWidth = Math.max(minLineWidth, structuralLW * (1.15 + rng() * 0.55));
      ctx.strokeStyle = i % 2 === 0 ? palette.trowelArcLight : palette.trowelArcDark;
      ctx.beginPath();
      ctx.moveTo(sx0, sy);
      ctx.quadraticCurveTo((sx0 + sx1) * 0.5, sy + arch + tilt * 0.5, sx1, sy + tilt);
      ctx.stroke();
    }

    // 5. Top cool ambient eave shade band (broad block, softly blended).
    const eaveH = Math.max(10, Math.min(h * 0.28, 30));
    const eaveGrad = ctx.createLinearGradient(x, y, x, y + eaveH);
    eaveGrad.addColorStop(0.0, palette.eaveCool);
    eaveGrad.addColorStop(0.38, 'rgba(78, 83, 97, 0.30)');
    eaveGrad.addColorStop(1.0, 'rgba(78, 83, 97, 0)');
    ctx.fillStyle = eaveGrad;
    ctx.fillRect(x, y, w, eaveH);

    // 6. Grounded bottom ambient occlusion band anchored to groundY.
    const bottomEdgeY = Math.min(y + h, groundY);
    const baseBandH = Math.max(8, Math.min(h * 0.24, 26));
    const baseGrad = ctx.createLinearGradient(x, bottomEdgeY - baseBandH, x, bottomEdgeY);
    baseGrad.addColorStop(0.0, 'rgba(82, 77, 73, 0)');
    baseGrad.addColorStop(0.62, 'rgba(82, 77, 73, 0.24)');
    baseGrad.addColorStop(1.0, palette.groundShade);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(x, bottomEdgeY - baseBandH, w, baseBandH);

    // 7. Crisp vertical & top edge bevel highlight / shadow (strictly >= minLineWidth).
    const inset = structuralLW * 0.5 + 0.25;
    ctx.lineWidth = structuralLW;

    const litX = lightRight ? x + w - inset : x + inset;
    const shadeX = lightRight ? x + inset : x + w - inset;

    ctx.strokeStyle = palette.edgeHighlight;
    ctx.beginPath();
    ctx.moveTo(litX, y + inset);
    ctx.lineTo(litX, y + h - inset);
    ctx.stroke();

    ctx.strokeStyle = palette.edgeShadow;
    ctx.beginPath();
    ctx.moveTo(shadeX, y + inset);
    ctx.lineTo(shadeX, y + h - inset);
    ctx.stroke();

    ctx.strokeStyle = palette.edgeHighlight;
    ctx.beginPath();
    ctx.moveTo(x + inset, y + inset);
    ctx.lineTo(x + w - inset, y + inset);
    ctx.stroke();

    // 8. Clean perimeter contour for figure-ground separation against #0D182E night sky.
    if (showBorder) {
      ctx.lineWidth = borderLW;
      ctx.strokeStyle = palette.border;
      buildClipPath(ctx, x, y, w, h, opts.roofSlopeFn);
      ctx.stroke();
    }
  } finally {
    ctx.restore();
  }
}

export const STUCCO_NIGHT_SKY_REF = NIGHT_SKY_HEX;
export const STUCCO_TONE_PALETTES = TONE_PALETTES;
export default drawWallStuccoBase;
