/**
 * HB-35: House Number Plaque (Rounded Enamel / Wood Plaque with Brass Trim)
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 * Renders only: cast contact edge shadow, rounded brass-trimmed enamel or wood
 * base plate, four corner mounting rivets, crisp house number digits, and subtle
 * vitreous specular highlights.
 * Strictly no door panel, no wall surface, and no blurred shadow filters.
 */

const DEFAULT_NUMBERS = ['42', '18', '7B', '24', '35', '12', '9', '64'];

const PLAQUE_PALETTES = {
  cobalt: {
    mode: 'enamel',
    plateTop: '#244b82',
    plateMid: '#183766',
    plateBot: '#0f2547',
    pinstripe: '#f3ebd8',
    digitFill: '#fbf5e6',
    digitShade: '#081326',
    digitRim: '#fffdf7',
    glossAlpha: 0.2,
    chipColor: '#2a221d',
  },
  burgundy: {
    mode: 'enamel',
    plateTop: '#6f2431',
    plateMid: '#521824',
    plateBot: '#380f18',
    pinstripe: '#f1e4c9',
    digitFill: '#faf1df',
    digitShade: '#1c070b',
    digitRim: '#fff9ed',
    glossAlpha: 0.18,
    chipColor: '#261e1a',
  },
  forest: {
    mode: 'enamel',
    plateTop: '#235340',
    plateMid: '#173c2e',
    plateBot: '#0e281e',
    pinstripe: '#ede6d1',
    digitFill: '#f8f2e2',
    digitShade: '#071711',
    digitRim: '#fffcf2',
    glossAlpha: 0.18,
    chipColor: '#24201c',
  },
  wood: {
    mode: 'wood',
    plateTop: '#7a4d2c',
    plateMid: '#5c381f',
    plateBot: '#3f2514',
    pinstripe: '#c99b44',
    digitFill: '#f6d57f',
    digitShade: '#211208',
    digitRim: '#fff2c4',
    grainDark: '#361f10',
    grainLight: '#91603a',
    glossAlpha: 0.08,
    chipColor: '#2e1b0f',
  },
};

const BRASS_TRIM = {
  contour: '#1a120a',
  bronzeDeep: '#4a3114',
  brassMid: '#b58431',
  brassWarm: '#e0ad48',
  brassBright: '#f8d984',
  specCream: '#fff4cf',
  shadowCool: '#2e4154',
  castShadow: '#050a14',
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function hashSeed(input) {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return (Math.imul(Math.floor(input) ^ 0x9e3779b9, 0x85ebca6b) >>> 0) || 1;
  }
  const str = String(input ?? 'hb35-plaque');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function createRng(seed) {
  let state = hashSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgba(hex, alpha) {
  const clean = String(hex || '').replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function traceRoundedRect(ctx, x, y, w, h, r) {
  const rr = clamp(r, 0, Math.min(w, h) * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/**
 * Vector glyph polylines on a normalized [0..1] x [0..1] box (y=0 top, y=1 bottom).
 * Guarantees crisp rendering and 1:1 visual parity across browsers and headless renderers.
 */
const VECTOR_GLYPHS = {
  '0': {
    adv: 0.72,
    strokes: [
      [
        [0.36, 0.08], [0.56, 0.11], [0.64, 0.28], [0.65, 0.5],
        [0.64, 0.72], [0.56, 0.89], [0.36, 0.92], [0.16, 0.89],
        [0.08, 0.72], [0.07, 0.5], [0.08, 0.28], [0.16, 0.11],
        [0.36, 0.08],
      ],
    ],
  },
  '1': {
    adv: 0.46,
    strokes: [
      [[0.10, 0.24], [0.27, 0.10], [0.27, 0.91]],
      [[0.10, 0.91], [0.43, 0.91]],
    ],
  },
  '2': {
    adv: 0.70,
    strokes: [
      [
        [0.10, 0.27], [0.17, 0.13], [0.35, 0.08], [0.54, 0.13],
        [0.61, 0.27], [0.58, 0.44], [0.42, 0.60], [0.10, 0.91],
        [0.62, 0.91],
      ],
      [[0.62, 0.78], [0.62, 0.91]],
    ],
  },
  '3': {
    adv: 0.70,
    strokes: [
      [
        [0.12, 0.20], [0.24, 0.10], [0.46, 0.10], [0.58, 0.22],
        [0.58, 0.36], [0.44, 0.48], [0.27, 0.48],
      ],
      [
        [0.44, 0.48], [0.60, 0.59], [0.60, 0.77], [0.47, 0.91],
        [0.24, 0.91], [0.10, 0.79],
      ],
    ],
  },
  '4': {
    adv: 0.74,
    strokes: [
      [[0.49, 0.91], [0.49, 0.09], [0.08, 0.65], [0.66, 0.65]],
      [[0.36, 0.91], [0.61, 0.91]],
    ],
  },
  '5': {
    adv: 0.70,
    strokes: [
      [
        [0.58, 0.10], [0.16, 0.10], [0.13, 0.46], [0.28, 0.41],
        [0.48, 0.43], [0.60, 0.56], [0.60, 0.75], [0.48, 0.90],
        [0.25, 0.91], [0.11, 0.80],
      ],
    ],
  },
  '6': {
    adv: 0.72,
    strokes: [
      [
        [0.56, 0.16], [0.41, 0.08], [0.22, 0.14], [0.11, 0.34],
        [0.09, 0.63], [0.14, 0.83], [0.34, 0.92], [0.54, 0.86],
        [0.62, 0.70], [0.58, 0.52], [0.42, 0.44], [0.22, 0.47],
        [0.10, 0.58],
      ],
    ],
  },
  '7': {
    adv: 0.68,
    strokes: [
      [[0.10, 0.22], [0.10, 0.10], [0.60, 0.10], [0.29, 0.91]],
      [[0.26, 0.52], [0.50, 0.52]],
    ],
  },
  '8': {
    adv: 0.72,
    strokes: [
      [
        [0.36, 0.46], [0.18, 0.41], [0.12, 0.26], [0.18, 0.13],
        [0.36, 0.08], [0.54, 0.13], [0.60, 0.26], [0.54, 0.41],
        [0.36, 0.46],
      ],
      [
        [0.36, 0.46], [0.15, 0.55], [0.09, 0.72], [0.17, 0.87],
        [0.36, 0.92], [0.55, 0.87], [0.63, 0.72], [0.57, 0.55],
        [0.36, 0.46],
      ],
    ],
  },
  '9': {
    adv: 0.72,
    strokes: [
      [
        [0.16, 0.84], [0.31, 0.92], [0.50, 0.86], [0.61, 0.66],
        [0.63, 0.37], [0.58, 0.17], [0.38, 0.08], [0.18, 0.14],
        [0.10, 0.30], [0.14, 0.48], [0.30, 0.56], [0.50, 0.53],
        [0.62, 0.42],
      ],
    ],
  },
  A: {
    adv: 0.74,
    strokes: [
      [[0.10, 0.91], [0.37, 0.09], [0.64, 0.91]],
      [[0.20, 0.62], [0.54, 0.62]],
      [[0.04, 0.91], [0.20, 0.91]],
      [[0.54, 0.91], [0.70, 0.91]],
    ],
  },
  B: {
    adv: 0.70,
    strokes: [
      [[0.14, 0.09], [0.14, 0.91]],
      [
        [0.08, 0.09], [0.44, 0.09], [0.57, 0.17], [0.57, 0.38],
        [0.43, 0.47], [0.14, 0.47],
      ],
      [
        [0.43, 0.47], [0.60, 0.56], [0.60, 0.80], [0.45, 0.91],
        [0.08, 0.91],
      ],
    ],
  },
  C: {
    adv: 0.68,
    strokes: [
      [
        [0.60, 0.24], [0.50, 0.11], [0.32, 0.08], [0.16, 0.17],
        [0.09, 0.36], [0.09, 0.64], [0.16, 0.83], [0.32, 0.92],
        [0.50, 0.89], [0.60, 0.76],
      ],
    ],
  },
  '-': {
    adv: 0.48,
    strokes: [[[0.10, 0.52], [0.38, 0.52]]],
  },
};

function traceGlyphStrokes(ctx, glyph, ox, oy, scale) {
  ctx.beginPath();
  for (let s = 0; s < glyph.strokes.length; s++) {
    const pts = glyph.strokes[s];
    if (!pts || pts.length === 0) continue;
    ctx.moveTo(ox + pts[0][0] * scale, oy + pts[0][1] * scale);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(ox + pts[i][0] * scale, oy + pts[i][1] * scale);
    }
  }
}

function drawHouseNumberText(ctx, text, boxX, boxY, boxW, boxH, palette, isMobile) {
  const clean = String(text ?? '').trim().toUpperCase();
  if (!clean) return;

  const chars = clean.split('');
  const allVector = chars.every((ch) => Boolean(VECTOR_GLYPHS[ch]));
  const minDim = Math.min(boxW, boxH);
  const shadowOffsetX = Math.max(1.0, minDim * 0.024);
  const shadowOffsetY = Math.max(1.2, minDim * 0.032);
  const rimOffset = Math.max(0.5, minDim * 0.011);

  if (allVector) {
    const gap = 0.14;
    let totalUnits = 0;
    for (let i = 0; i < chars.length; i++) {
      totalUnits += VECTOR_GLYPHS[chars[i]].adv;
      if (i < chars.length - 1) totalUnits += gap;
    }

    const scaleByH = boxH * 0.84;
    const scaleByW = (boxW * 0.90) / Math.max(0.5, totalUnits);
    const scale = Math.min(scaleByH, scaleByW);

    const drawW = totalUnits * scale;
    const startX = boxX + (boxW - drawW) * 0.5;
    const startY = boxY + (boxH - scale) * 0.5;
    const strokeW = Math.max(
      isMobile ? 1.55 : 1.85,
      scale * 0.165
    );

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const pass = (dx, dy, color, width) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      let cursorX = startX;
      for (let i = 0; i < chars.length; i++) {
        const g = VECTOR_GLYPHS[chars[i]];
        traceGlyphStrokes(ctx, g, cursorX + dx, startY + dy, scale);
        ctx.stroke();
        cursorX += (g.adv + gap) * scale;
      }
    };

    // 1. Embossed drop shadow
    pass(shadowOffsetX, shadowOffsetY, hexToRgba(palette.digitShade, 0.72), strokeW + 0.6);
    // 2. Subtle dark perimeter for crisp enamel contrast
    pass(0, 0, hexToRgba(palette.digitShade, 0.38), strokeW + 1.1);
    // 3. Top-left porcelain bevel highlight
    pass(-rimOffset, -rimOffset, hexToRgba(palette.digitRim, 0.55), strokeW);
    // 4. Primary crisp enamel / brass digit fill stroke
    pass(0, 0, palette.digitFill, strokeW);
  } else {
    // Fallback for uncommon characters (e.g. lowercase or extra symbols)
    const fontSize = Math.max(10, Math.min(boxH * 0.76, (boxW * 0.88) / Math.max(1, clean.length * 0.62)));
    ctx.font = `700 ${fontSize.toFixed(1)}px Georgia, "Times New Roman", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cx = boxX + boxW * 0.5;
    const cy = boxY + boxH * 0.52;

    ctx.fillStyle = hexToRgba(palette.digitShade, 0.74);
    ctx.fillText(clean, cx + shadowOffsetX, cy + shadowOffsetY);
    ctx.fillStyle = palette.digitFill;
    ctx.fillText(clean, cx, cy);
  }
}

function drawRivet(ctx, cx, cy, r, lineW) {
  // 1. Seated contact shadow offset bottom-right
  ctx.beginPath();
  ctx.arc(cx + r * 0.30, cy + r * 0.34, r * 1.18, 0, Math.PI * 2);
  ctx.fillStyle = hexToRgba(BRASS_TRIM.castShadow, 0.55);
  ctx.fill();

  // 2. Dark seating collar
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  const grad = ctx.createRadialGradient(
    cx - r * 0.35, cy - r * 0.35, r * 0.1,
    cx, cy, r
  );
  grad.addColorStop(0, BRASS_TRIM.specCream);
  grad.addColorStop(0.32, BRASS_TRIM.brassBright);
  grad.addColorStop(0.72, BRASS_TRIM.brassMid);
  grad.addColorStop(1, BRASS_TRIM.bronzeDeep);
  ctx.fillStyle = grad;
  ctx.fill();

  // 3. Crisp rivet outline (>= 1.0px)
  ctx.strokeStyle = BRASS_TRIM.contour;
  ctx.lineWidth = Math.max(1.0, lineW * 0.68);
  ctx.stroke();

  // 4. Tiny screw slot (clean diagonal stroke >= 1.0px)
  const slot = r * 0.48;
  ctx.beginPath();
  ctx.moveTo(cx - slot, cy - slot * 0.35);
  ctx.lineTo(cx + slot, cy + slot * 0.35);
  ctx.strokeStyle = hexToRgba(BRASS_TRIM.bronzeDeep, 0.85);
  ctx.lineWidth = Math.max(1.0, r * 0.28);
  ctx.lineCap = 'round';
  ctx.stroke();

  // 5. Specular dot on top-left dome
  ctx.beginPath();
  ctx.arc(cx - r * 0.28, cy - r * 0.30, Math.max(1.0, r * 0.22), 0, Math.PI * 2);
  ctx.fillStyle = hexToRgba(BRASS_TRIM.specCream, 0.88);
  ctx.fill();
}

function drawWoodGrain(ctx, x, y, w, h, palette, rng) {
  ctx.save();
  ctx.lineCap = 'round';
  const rows = clamp(Math.floor(h / 9), 3, 8);
  for (let i = 0; i < rows; i++) {
    const baseY = y + ((i + 0.5) / rows) * h + (rng() - 0.5) * 2.2;
    const isLight = i % 2 === 1;
    ctx.strokeStyle = hexToRgba(isLight ? palette.grainLight : palette.grainDark, isLight ? 0.26 : 0.38);
    ctx.lineWidth = Math.max(1.0, 1.0 + rng() * 0.7);
    ctx.beginPath();
    ctx.moveTo(x - 2, baseY);
    const wave = (rng() - 0.5) * 4.5;
    ctx.quadraticCurveTo(x + w * 0.35, baseY + wave, x + w * 0.68, baseY - wave * 0.6);
    ctx.quadraticCurveTo(x + w * 0.85, baseY + wave * 0.3, x + w + 2, baseY);
    ctx.stroke();
  }
  ctx.restore();
}

function pickPalette(styleOption, rng) {
  const key = String(styleOption || '').toLowerCase();
  if (key === 'wood' || key === 'timber') return PLAQUE_PALETTES.wood;
  if (key === 'burgundy' || key === 'red' || key === 'crimson') return PLAQUE_PALETTES.burgundy;
  if (key === 'forest' || key === 'green') return PLAQUE_PALETTES.forest;
  if (key === 'cobalt' || key === 'blue' || key === 'enamel') return PLAQUE_PALETTES.cobalt;
  // Seeded default leans heavily toward classic European cobalt enamel
  const r = rng();
  if (r < 0.58) return PLAQUE_PALETTES.cobalt;
  if (r < 0.76) return PLAQUE_PALETTES.forest;
  if (r < 0.90) return PLAQUE_PALETTES.burgundy;
  return PLAQUE_PALETTES.wood;
}

/**
 * Draw an isolated house number plaque inside `anchor = { x, y, w, h }`.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} anchor
 * @param {{
 *   number?: string | number,
 *   seed?: string | number,
 *   style?: 'cobalt' | 'burgundy' | 'forest' | 'wood' | 'enamel',
 *   variant?: string,
 *   isMobile?: boolean,
 *   mobile?: boolean,
 *   profile?: 'desktop' | 'mobile',
 * }} [opts]
 */
export function drawHouseNumberPlaque(ctx, anchor, opts = {}) {
  if (!ctx || !anchor) return;
  const x = Number(anchor.x);
  const y = Number(anchor.y);
  const w = Number(anchor.w);
  const h = Number(anchor.h);
  if (!Number.isFinite(x) || !Number.isFinite(y) || w <= 2 || h <= 2) return;

  const isMobile = Boolean(opts.isMobile || opts.mobile || opts.profile === 'mobile');
  const rng = createRng(opts.seed ?? `hb35-${Math.round(x)}-${Math.round(y)}`);
  const palette = pickPalette(opts.style ?? opts.variant, rng);
  const numberText =
    opts.number !== undefined && opts.number !== null && String(opts.number).trim() !== ''
      ? String(opts.number)
      : DEFAULT_NUMBERS[Math.floor(rng() * DEFAULT_NUMBERS.length)];

  const minDim = Math.min(w, h);
  const primaryLineW = isMobile
    ? clamp(minDim * 0.030, 1.25, 2.3)
    : clamp(minDim * 0.034, 1.5, 2.8);
  const detailLineW = Math.max(1.0, primaryLineW * 0.68);
  const outerR = clamp(minDim * 0.22, 4, minDim * 0.42);
  const bezel = clamp(minDim * 0.095, 3.2, 8.5);

  ctx.save();
  try {
    // 1. Layered hard-edge cast contact shadow (bottom-right, zero blur filters)
    const shDX = clamp(minDim * 0.055, 2.0, 5.2);
    const shDY = clamp(minDim * 0.085, 3.0, 7.5);
    traceRoundedRect(ctx, x + shDX * 1.18, y + shDY * 1.24, w, h, outerR);
    ctx.fillStyle = hexToRgba(BRASS_TRIM.castShadow, 0.24);
    ctx.fill();

    traceRoundedRect(ctx, x + shDX * 0.68, y + shDY * 0.78, w, h, outerR);
    ctx.fillStyle = hexToRgba(BRASS_TRIM.castShadow, 0.48);
    ctx.fill();

    // 2. Outer beveled brass frame
    traceRoundedRect(ctx, x, y, w, h, outerR);
    const brassGrad = ctx.createLinearGradient(x, y, x + w, y + h);
    brassGrad.addColorStop(0.0, BRASS_TRIM.specCream);
    brassGrad.addColorStop(0.18, BRASS_TRIM.brassBright);
    brassGrad.addColorStop(0.48, BRASS_TRIM.brassWarm);
    brassGrad.addColorStop(0.80, BRASS_TRIM.brassMid);
    brassGrad.addColorStop(1.0, BRASS_TRIM.bronzeDeep);
    ctx.fillStyle = brassGrad;
    ctx.fill();

    // Crisp outer dark contour
    ctx.strokeStyle = BRASS_TRIM.contour;
    ctx.lineWidth = primaryLineW;
    ctx.stroke();

    // Top-left bevel catchlight inside brass rim
    traceRoundedRect(
      ctx,
      x + detailLineW * 0.85,
      y + detailLineW * 0.85,
      w - detailLineW * 1.7,
      h - detailLineW * 1.7,
      Math.max(2, outerR - detailLineW)
    );
    ctx.strokeStyle = hexToRgba(BRASS_TRIM.specCream, 0.42);
    ctx.lineWidth = Math.max(1.0, detailLineW * 0.9);
    ctx.stroke();

    // 3. Recessed enamel or wood base plate
    const px = x + bezel;
    const py = y + bezel;
    const pw = Math.max(2, w - bezel * 2);
    const ph = Math.max(2, h - bezel * 2);
    const innerR = Math.max(2, outerR - bezel * 0.78);

    traceRoundedRect(ctx, px, py, pw, ph, innerR);
    const plateGrad = ctx.createLinearGradient(px, py, px, py + ph);
    plateGrad.addColorStop(0.0, palette.plateTop);
    plateGrad.addColorStop(0.52, palette.plateMid);
    plateGrad.addColorStop(1.0, palette.plateBot);
    ctx.fillStyle = plateGrad;
    ctx.fill();

    // Clip interior details strictly inside the recessed plate
    ctx.save();
    traceRoundedRect(ctx, px, py, pw, ph, innerR);
    ctx.clip();

    if (palette.mode === 'wood') {
      drawWoodGrain(ctx, px, py, pw, ph, palette, rng);
    } else {
      // Diagonal vitreous enamel sheen band (top-left)
      const sheenGrad = ctx.createLinearGradient(px, py, px + pw * 0.55, py + ph * 0.75);
      sheenGrad.addColorStop(0.0, hexToRgba('#ffffff', palette.glossAlpha));
      sheenGrad.addColorStop(0.45, hexToRgba('#c7dcf7', palette.glossAlpha * 0.45));
      sheenGrad.addColorStop(0.46, hexToRgba('#ffffff', 0));
      sheenGrad.addColorStop(1.0, hexToRgba('#ffffff', 0));
      ctx.fillStyle = sheenGrad;
      ctx.fillRect(px, py, pw, ph);

      // Subtle cool bounce shadow band along lower-right inside bevel
      const bounceGrad = ctx.createLinearGradient(px, py + ph * 0.65, px, py + ph);
      bounceGrad.addColorStop(0, hexToRgba(BRASS_TRIM.shadowCool, 0));
      bounceGrad.addColorStop(1, hexToRgba(BRASS_TRIM.castShadow, 0.28));
      ctx.fillStyle = bounceGrad;
      ctx.fillRect(px, py + ph * 0.62, pw, ph * 0.38);
    }

    // Inner recessed bevel rim line (dark top-left inset)
    traceRoundedRect(ctx, px, py, pw, ph, innerR);
    ctx.strokeStyle = hexToRgba(BRASS_TRIM.castShadow, 0.52);
    ctx.lineWidth = Math.max(1.0, detailLineW * 1.15);
    ctx.stroke();

    // Decorative pinstripe border inside enamel / wood face
    const pinInset = clamp(Math.min(pw, ph) * 0.085, 2.5, 6.2);
    const pinR = Math.max(1.5, innerR - pinInset * 0.75);
    traceRoundedRect(
      ctx,
      px + pinInset,
      py + pinInset,
      Math.max(2, pw - pinInset * 2),
      Math.max(2, ph - pinInset * 2),
      pinR
    );
    ctx.strokeStyle = hexToRgba(palette.pinstripe, palette.mode === 'wood' ? 0.72 : 0.84);
    ctx.lineWidth = Math.max(1.0, isMobile ? 1.1 : 1.25);
    ctx.stroke();

    // Optional subtle weathered enamel corner chip (>= 1.0px)
    if (palette.mode === 'enamel' && rng() > 0.35) {
      const chipCorner = rng() > 0.5 ? 0 : 1;
      const chipX = chipCorner === 0 ? px + pw - 2.2 : px + 2.2;
      const chipY = py + ph - 2.2;
      ctx.beginPath();
      ctx.arc(chipX, chipY, clamp(minDim * 0.032, 1.3, 2.4), 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(palette.chipColor, 0.55);
      ctx.fill();
    }

    // 4. Crisp house number digits centered inside pinstripe box
    const rivetClearX = clamp(Math.min(pw, ph) * 0.19, 6.5, 16);
    const numBoxX = px + pinInset + rivetClearX * 0.55;
    const numBoxY = py + pinInset + 1.5;
    const numBoxW = Math.max(4, pw - (pinInset + rivetClearX * 0.55) * 2);
    const numBoxH = Math.max(4, ph - (pinInset + 1.5) * 2);
    drawHouseNumberText(ctx, numberText, numBoxX, numBoxY, numBoxW, numBoxH, palette, isMobile);

    ctx.restore();

    // 5. Four corner brass mounting rivets
    const rivetR = clamp(minDim * 0.056, 1.9, 4.4);
    const rivetOffX = Math.max(rivetR + 1.8, bezel * 1.48);
    const rivetOffY = Math.max(rivetR + 1.8, bezel * 1.48);
    const corners = [
      [x + rivetOffX, y + rivetOffY],
      [x + w - rivetOffX, y + rivetOffY],
      [x + rivetOffX, y + h - rivetOffY],
      [x + w - rivetOffX, y + h - rivetOffY],
    ];
    for (let i = 0; i < corners.length; i++) {
      drawRivet(ctx, corners[i][0], corners[i][1], rivetR, primaryLineW);
    }

    // 6. Crisp outer re-ink pass for clean night-sky silhouette
    traceRoundedRect(ctx, x, y, w, h, outerR);
    ctx.strokeStyle = hexToRgba(BRASS_TRIM.contour, 0.85);
    ctx.lineWidth = primaryLineW;
    ctx.stroke();
  } finally {
    ctx.restore();
  }
}
