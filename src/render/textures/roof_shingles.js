/**
 * src/render/textures/roof_shingles.js — Seamless scalloped roof shingle baker
 * REF-TEX-05: Zero-build pure ES module, zero ctx.shadowBlur.
 *
 * Exports:
 *   createRoofShingleTile(variant = 'slate')
 *     variant: 'slate' (deep cool grey-blue slate) | 'terracotta' (warm kiln clay)
 *
 * Returns a cached 256×256 4-way seamless tileable Canvas (HTMLCanvasElement or
 * OffscreenCanvas) ready for ctx.createPattern(tile, 'repeat'), or null when no
 * canvas backend exists (e.g. bare Node.js without DOM).
 */

const TILE_SIZE = 256;
const COLS = 8;
const ROWS = 8;
const CELL_W = TILE_SIZE / COLS; // 32
const CELL_H = TILE_SIZE / ROWS; // 32
const TAB_DROP = 11; // Overlap depth of each shingle tab over the row below

const PALETTES = {
  slate: {
    seed: 0x51a7e5,
    baseColors: [
      [58, 72, 90],
      [48, 60, 76],
      [66, 82, 102],
      [44, 54, 69],
      [74, 90, 112],
      [52, 64, 80],
      [61, 75, 94],
    ],
    topHighlight: 'rgba(206, 228, 248, 0.34)',
    rimHighlight: 'rgba(196, 222, 246, 0.42)',
    frostKiss: 'rgba(226, 242, 252, 0.32)',
    warmBounce: 'rgba(244, 214, 174, 0.14)',
    shadowHard: 'rgba(8, 12, 20, 0.68)',
    shadowSoft: 'rgba(10, 16, 26, 0.36)',
    sideGroove: 'rgba(12, 18, 28, 0.44)',
    edgeStroke: 'rgba(14, 20, 30, 0.62)',
    fleckLight: [176, 198, 220],
    fleckDark: [22, 29, 40],
    underFill: '#1e2632',
    grainAmount: 7,
    hueShift: 7,
    mottleLight: 'rgba(168, 194, 222, 0.11)',
    mottleDark: 'rgba(14, 20, 30, 0.18)',
  },
  terracotta: {
    seed: 0x7e4c07,
    baseColors: [
      [162, 78, 57],
      [142, 64, 48],
      [178, 92, 68],
      [130, 56, 41],
      [186, 102, 74],
      [152, 70, 52],
      [170, 85, 62],
    ],
    topHighlight: 'rgba(255, 228, 194, 0.38)',
    rimHighlight: 'rgba(255, 212, 166, 0.46)',
    frostKiss: 'rgba(255, 240, 220, 0.30)',
    warmBounce: 'rgba(255, 196, 132, 0.16)',
    shadowHard: 'rgba(32, 11, 9, 0.68)',
    shadowSoft: 'rgba(40, 15, 12, 0.36)',
    sideGroove: 'rgba(46, 17, 13, 0.44)',
    edgeStroke: 'rgba(52, 20, 15, 0.60)',
    fleckLight: [236, 184, 144],
    fleckDark: [68, 24, 18],
    underFill: '#4a1f18',
    grainAmount: 8,
    hueShift: 10,
    mottleLight: 'rgba(250, 198, 152, 0.12)',
    mottleDark: 'rgba(60, 20, 15, 0.18)',
  },
};

const tileCache = new Map();

function createCanvas(size) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(size, size);
  }
  return null;
}

/** Deterministic integer hash (0..1) keyed on wrapped tile coordinates. */
function hash2d(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

function clampByte(n) {
  return n < 0 ? 0 : n > 255 ? 255 : n | 0;
}

function rgbStr(r, g, b, a = 1) {
  if (a >= 1) return `rgb(${clampByte(r)}, ${clampByte(g)}, ${clampByte(b)})`;
  return `rgba(${clampByte(r)}, ${clampByte(g)}, ${clampByte(b)}, ${a.toFixed(3)})`;
}

/** Trace a fish-scale / scalloped shingle silhouette. */
function traceShinglePath(ctx, left, topY, w, bodyH, drop, curveBias) {
  const right = left + w;
  const cx = left + w * 0.5;
  const lipY = topY + bodyH;
  const bottomY = lipY + drop;

  ctx.beginPath();
  ctx.moveTo(left, topY);
  ctx.lineTo(right, topY);
  ctx.lineTo(right, lipY - 1);
  ctx.bezierCurveTo(
    right - w * 0.03,
    bottomY - drop * (0.14 - curveBias),
    cx + w * 0.30,
    bottomY,
    cx,
    bottomY
  );
  ctx.bezierCurveTo(
    cx - w * 0.30,
    bottomY,
    left + w * 0.03,
    bottomY - drop * (0.14 + curveBias),
    left,
    lipY - 1
  );
  ctx.closePath();
}

/** Trace just the curved lower lip arch from right to left (for rim bevel strokes). */
function traceLipArch(ctx, left, topY, w, bodyH, drop, curveBias, insetY = 0) {
  const right = left + w;
  const cx = left + w * 0.5;
  const lipY = topY + bodyH - 1 + insetY;
  const bottomY = topY + bodyH + drop + insetY;

  ctx.beginPath();
  ctx.moveTo(right - 1.2, lipY);
  ctx.bezierCurveTo(
    right - w * 0.03,
    bottomY - drop * (0.14 - curveBias),
    cx + w * 0.30,
    bottomY,
    cx,
    bottomY
  );
  ctx.bezierCurveTo(
    cx - w * 0.30,
    bottomY,
    left + w * 0.03,
    bottomY - drop * (0.14 + curveBias),
    left + 1.2,
    lipY
  );
}

function drawSingleShingle(ctx, drawX, drawY, rWrap, cWrap, palette) {
  const s = palette.seed;
  const hColor = hash2d(cWrap, rWrap, s + 11);
  const hShade = hash2d(cWrap, rWrap, s + 29);
  const hDrop = hash2d(cWrap, rWrap, s + 47);
  const hBias = hash2d(cWrap, rWrap, s + 61);
  const hFrost = hash2d(cWrap, rWrap, s + 83);

  const baseIdx = Math.floor(hColor * palette.baseColors.length) % palette.baseColors.length;
  const [br0, bg0, bb0] = palette.baseColors[baseIdx];
  const jitter = (hShade - 0.5) * 2 * palette.hueShift;
  const br = clampByte(br0 + jitter);
  const bg = clampByte(bg0 + jitter * 0.92);
  const bb = clampByte(bb0 + jitter * 0.85);

  const overlapDrop = TAB_DROP + (hDrop - 0.5) * 2.0;
  const curveBias = (hBias - 0.5) * 0.1;
  const padX = 0.25; // tiny bleed prevents hairline gaps between neighboring columns
  const left = drawX - padX;
  const width = CELL_W + padX * 2;
  const topY = drawY;

  // 1) Under-cast overhang shadow onto the lower course (zero ctx.shadowBlur!)
  ctx.save();
  traceShinglePath(ctx, left, topY + 4.2, width, CELL_H - 0.6, overlapDrop + 0.6, curveBias);
  ctx.fillStyle = palette.shadowSoft;
  ctx.fill();

  // Tight recessed contact seam shadow directly under the scalloped edge
  traceShinglePath(ctx, left, topY + 1.9, width, CELL_H - 0.2, overlapDrop + 0.1, curveBias);
  ctx.fillStyle = palette.shadowHard;
  ctx.fill();
  ctx.restore();

  // 2) Shingle body clipped so grain, mottling, and highlights stay inside contour
  ctx.save();
  traceShinglePath(ctx, left, topY, width, CELL_H, overlapDrop, curveBias);
  ctx.clip();

  // Directional top-to-bottom lighting gradient (rich midtone belly, deeper recess under upper overlap)
  const vGrad = ctx.createLinearGradient(0, topY, 0, topY + CELL_H + overlapDrop);
  vGrad.addColorStop(0.0, rgbStr(br - 18, bg - 18, bb - 16));
  vGrad.addColorStop(0.28, rgbStr(br - 6, bg - 6, bb - 4));
  vGrad.addColorStop(0.62, rgbStr(br + 10, bg + 10, bb + 11));
  vGrad.addColorStop(0.88, rgbStr(br + 16, bg + 16, bb + 18));
  vGrad.addColorStop(1.0, rgbStr(br - 4, bg - 4, bb - 2));
  ctx.fillStyle = vGrad;
  ctx.fillRect(left - 1, topY - 1, width + 2, CELL_H + overlapDrop + 3);

  // Cylindrical left-to-right volume shading
  const hGrad = ctx.createLinearGradient(left, 0, left + width, 0);
  hGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.16)');
  hGrad.addColorStop(0.24, 'rgba(255, 255, 255, 0.04)');
  hGrad.addColorStop(0.50, 'rgba(255, 255, 255, 0.08)');
  hGrad.addColorStop(0.76, 'rgba(255, 255, 255, 0.03)');
  hGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.18)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(left - 1, topY - 1, width + 2, CELL_H + overlapDrop + 3);

  // Subtle top shoulder micro-highlight catching directional light just below upper overlap
  ctx.fillStyle = palette.topHighlight;
  ctx.fillRect(left + 1, topY + TAB_DROP + 2.4, width - 2, 1.15);
  ctx.fillStyle = palette.warmBounce;
  ctx.fillRect(left + 1, topY + TAB_DROP + 3.6, width - 2, 2.0);

  // Organic mineral / kiln-firing mottling blotches
  for (let m = 0; m < 3; m++) {
    const mx = left + hash2d(cWrap * 7 + m, rWrap * 5 + m, s + 101) * width;
    const my = topY + (0.28 + hash2d(cWrap * 5 + m, rWrap * 11 + m, s + 131) * 0.65) * (CELL_H + overlapDrop);
    const mr = 5 + hash2d(cWrap + m * 3, rWrap + m * 7, s + 157) * 8;
    const mGrad = ctx.createRadialGradient(mx, my, 0, mx, my, mr);
    const isLight = m % 2 === 0;
    mGrad.addColorStop(0, isLight ? palette.mottleLight : palette.mottleDark);
    mGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = mGrad;
    ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
  }

  // Fine vertical cleavage / clay striations
  ctx.lineWidth = 0.85;
  for (let st = 0; st < 4; st++) {
    const sx = left + 3 + hash2d(cWrap * 13 + st, rWrap * 3 + st, s + 191) * (width - 6);
    const sy0 = topY + TAB_DROP + hash2d(cWrap + st, rWrap * 7, s + 211) * (CELL_H * 0.35);
    const slen = 8 + hash2d(cWrap * 3, rWrap + st * 5, s + 223) * 16;
    const lightLine = hash2d(cWrap * 2 + st, rWrap * 2, s + 241) > 0.45;
    ctx.strokeStyle = lightLine
      ? rgbStr(palette.fleckLight[0], palette.fleckLight[1], palette.fleckLight[2], 0.16)
      : rgbStr(palette.fleckDark[0], palette.fleckDark[1], palette.fleckDark[2], 0.24);
    ctx.beginPath();
    ctx.moveTo(sx, sy0);
    ctx.lineTo(sx + (hash2d(cWrap + st, rWrap, s + 257) - 0.5) * 1.4, sy0 + slen);
    ctx.stroke();
  }

  // Fine granular surface speckles
  for (let p = 0; p < 14; p++) {
    const px = left + hash2d(cWrap * 17 + p, rWrap * 19 + p, s + 271) * width;
    const py = topY + hash2d(cWrap * 23 + p, rWrap * 13 + p, s + 283) * (CELL_H + overlapDrop);
    const pr = 0.65 + hash2d(cWrap + p, rWrap + p * 2, s + 293) * 0.9;
    const isLightFleck = hash2d(cWrap * 5 + p, rWrap * 7, s + 307) > 0.48;
    ctx.fillStyle = isLightFleck
      ? rgbStr(palette.fleckLight[0], palette.fleckLight[1], palette.fleckLight[2], 0.24)
      : rgbStr(palette.fleckDark[0], palette.fleckDark[1], palette.fleckDark[2], 0.28);
    ctx.fillRect(px, py, pr, pr);
  }

  // Crisp vertical side groove shadows separating neighboring shingles
  ctx.fillStyle = palette.sideGroove;
  ctx.fillRect(left, topY, 1.25, CELL_H + 2);
  ctx.fillRect(left + width - 1.25, topY, 1.25, CELL_H + 2);

  // 3) Curved bottom lip micro-bevel highlight (catches night warm-gold & ice-cyan light cleanly)
  traceLipArch(ctx, left, topY, width, CELL_H, overlapDrop, curveBias, -1.7);
  ctx.strokeStyle = hFrost > 0.60 ? palette.frostKiss : palette.rimHighlight;
  ctx.lineWidth = 1.65;
  ctx.stroke();

  ctx.restore();

  // 4) Crisp gouache ink contour along the lower arch for strong readability at any zoom
  ctx.save();
  traceLipArch(ctx, left, topY, width, CELL_H, overlapDrop, curveBias, 0);
  ctx.strokeStyle = palette.edgeStroke;
  ctx.lineWidth = 0.95;
  ctx.stroke();
  ctx.restore();
}

/**
 * Overlay mathematically seamless tileable cold-press mineral grain so the
 * finished 256×256 pattern shows zero smooth digital bands across all 4 seams.
 */
function applySeamlessGrain(ctx, palette) {
  const img = ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE);
  const d = img.data;
  const amp = palette.grainAmount;
  const seed = palette.seed + 997;

  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const idx = (y * TILE_SIZE + x) * 4;
      const n = (hash2d(x, y, seed) - 0.5) * 2 * amp;
      d[idx] = clampByte(d[idx] + n);
      d[idx + 1] = clampByte(d[idx + 1] + n * 0.96);
      d[idx + 2] = clampByte(d[idx + 2] + n * 0.92);
    }
  }
  ctx.putImageData(img, 0, 0);
}

function bakeRoofShingleTile(key) {
  const palette = PALETTES[key] || PALETTES.slate;
  const canvas = createCanvas(TILE_SIZE);
  if (!canvas) return null;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Deep under-course backing so no pixel is ever transparent
  ctx.fillStyle = palette.underFill;
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);

  // Draw bottom-to-top so upper courses overlap lower courses and cast shadows downward.
  // Extra rows (-1 and ROWS) guarantee seamless vertical wrapping across y = 0 / y = 256.
  for (let r = ROWS; r >= -1; r--) {
    const rWrap = ((r % ROWS) + ROWS) % ROWS;
    const isStaggered = (rWrap & 1) === 1;
    const rowOffset = isStaggered ? CELL_W * 0.5 : 0;
    const y = r * CELL_H;

    // Wrapped extra columns (-1..COLS) guarantee seamless horizontal wrapping across x = 0 / x = 256.
    for (let c = -1; c <= COLS; c++) {
      const cWrap = ((c % COLS) + COLS) % COLS;
      const x = c * CELL_W + rowOffset;

      if (x + CELL_W < -2 || x > TILE_SIZE + 2) continue;

      drawSingleShingle(ctx, x, y, rWrap, cWrap, palette);
    }
  }

  applySeamlessGrain(ctx, palette);
  return canvas;
}

/**
 * Create (or return cached) 256×256 4-way seamless roof shingle texture tile.
 *
 * @param {'slate' | 'terracotta'} [variant='slate']
 * @returns {HTMLCanvasElement | OffscreenCanvas | null}
 */
export function createRoofShingleTile(variant = 'slate') {
  const key = variant === 'terracotta' ? 'terracotta' : 'slate';
  if (tileCache.has(key)) {
    return tileCache.get(key);
  }
  const tile = bakeRoofShingleTile(key);
  if (tile) {
    tileCache.set(key, tile);
  }
  return tile;
}
