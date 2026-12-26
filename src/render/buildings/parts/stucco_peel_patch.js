/**
 * src/render/buildings/parts/stucco_peel_patch.js
 * Atomic part HB-19: Peeling stucco patch with exposed underlying masonry &
 * curled-edge overhang drop shadow ONLY.
 *
 * Strictly scoped to:
 *   - Irregular chipped/peeling stucco gap rim (torn plaster edge + lip thickness)
 *   - Exposed staggered stone/brick courses with mortar joints (>= 1.5px)
 *   - Layered overhang drop shadow inside cavity & under curled flaps (>= 1.5px)
 *
 * Explicitly excludes:
 *   - Surrounding full wall field, plinths, windows, doors, roof trim, snow
 *   - Sub-pixel mold dots or micro-specks (strictly no marks < 1.0px)
 *   - Canvas blur filters
 *
 * Zero-build pure ES module.
 * Strict ctx.save() / ctx.restore() isolation.
 */

const PALETTES = {
  warm_ochre: {
    rimLight: '#EFE2CB',
    rimMid: '#CDB89A',
    rimShade: '#7A6855',
    flapTop: '#E4D5BC',
    flapFold: '#B49D80',
    mortar: '#261B18',
    mortarDeep: '#181110',
    bricks: [
      { base: '#A2644B', light: '#C88568', dark: '#6E3F2D' },
      { base: '#8F5946', light: '#B57760', dark: '#5E3629' },
      { base: '#B07456', light: '#D49876', dark: '#784A34' },
      { base: '#8E7363', light: '#B59684', dark: '#5E493E' },
    ],
    bevelLight: '#E8C6A2',
    bevelDark: '#3E241C',
    overhangCore: 'rgba(10, 12, 22, 0.62)',
    overhangSoft: 'rgba(10, 12, 22, 0.30)',
    flapShadow: 'rgba(12, 10, 18, 0.50)',
  },
  limestone_cool: {
    rimLight: '#E2E6EC',
    rimMid: '#B5C0CF',
    rimShade: '#5C6778',
    flapTop: '#D4DCE6',
    flapFold: '#98A5B8',
    mortar: '#1E2430',
    mortarDeep: '#121620',
    bricks: [
      { base: '#7B8494', light: '#A0AAB9', dark: '#505765' },
      { base: '#6D7A8C', light: '#92A0B4', dark: '#465060' },
      { base: '#8A817C', light: '#B0A59F', dark: '#5B534F' },
      { base: '#747C88', light: '#99A2AF', dark: '#4B525C' },
    ],
    bevelLight: '#CFD8E6',
    bevelDark: '#2C3442',
    overhangCore: 'rgba(8, 12, 24, 0.64)',
    overhangSoft: 'rgba(8, 12, 24, 0.32)',
    flapShadow: 'rgba(8, 10, 20, 0.52)',
  },
  terracotta_aged: {
    rimLight: '#F2DAC2',
    rimMid: '#CBA484',
    rimShade: '#795742',
    flapTop: '#E7C8AD',
    flapFold: '#B48B6E',
    mortar: '#241513',
    mortarDeep: '#160C0B',
    bricks: [
      { base: '#9F4F3C', light: '#C66D56', dark: '#6B3022' },
      { base: '#B26246', light: '#D68364', dark: '#783D29' },
      { base: '#8B4639', light: '#B06253', dark: '#5A2920' },
      { base: '#96624B', light: '#BA8167', dark: '#623D2D' },
    ],
    bevelLight: '#ECC1A0',
    bevelDark: '#3A1C16',
    overhangCore: 'rgba(12, 9, 18, 0.64)',
    overhangSoft: 'rgba(12, 9, 18, 0.30)',
    flapShadow: 'rgba(12, 9, 18, 0.52)',
  },
};

function createRng(seed) {
  let a = (seed >>> 0) || 0x484219;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function normalizeBounds(bounds) {
  if (!bounds || typeof bounds !== 'object') {
    return { x: 0, y: 0, w: 64, h: 40 };
  }
  const x = Number.isFinite(bounds.x) ? bounds.x : 0;
  const y = Number.isFinite(bounds.y) ? bounds.y : 0;
  const rawW = Number.isFinite(bounds.w) ? bounds.w : bounds.width;
  const rawH = Number.isFinite(bounds.h) ? bounds.h : bounds.height;
  return {
    x,
    y,
    w: Math.max(6, Number.isFinite(rawW) ? rawW : 64),
    h: Math.max(6, Number.isFinite(rawH) ? rawH : 40),
  };
}

function tracePoly(ctx, pts) {
  if (!pts.length) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

function buildPeelContour(cx, cy, rx, ry, rng, vertexCount) {
  const safeRx = Math.max(3, rx);
  const safeRy = Math.max(3, ry);
  const count = clamp(vertexCount, 10, 20);
  const phaseA = rng() * Math.PI * 2;
  const phaseB = rng() * Math.PI * 2;
  const phaseC = rng() * Math.PI * 2;
  const pts = [];

  for (let i = 0; i < count; i++) {
    const theta = (i / count) * Math.PI * 2;
    const harmonic =
      0.13 * Math.sin(theta * 2 + phaseA) +
      0.09 * Math.sin(theta * 3 + phaseB) +
      0.06 * Math.cos(theta * 5 + phaseC);
    const chip = (rng() - 0.5) * 0.18;
    const scale = clamp(0.84 + harmonic + chip, 0.62, 1.06);

    const dx = Math.cos(theta) * safeRx * scale;
    const dy = Math.sin(theta) * safeRy * scale;
    const dist = Math.hypot(dx, dy);
    const minFactor = dist < 3 ? 3 / Math.max(dist, 0.001) : 1;

    pts.push({
      x: cx + dx * minFactor,
      y: cy + dy * minFactor,
    });
  }
  return pts;
}

function getBBox(pts) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

function drawExposedMasonry(ctx, bbox, palette, rng, opts) {
  const minDim = Math.min(bbox.w, bbox.h);
  const mortarW = Math.max(1.5, Number.isFinite(opts.mortarWidth) ? opts.mortarWidth : 1.7);
  const targetCourseH = Number.isFinite(opts.courseHeight)
    ? Math.max(4.5, opts.courseHeight)
    : clamp(minDim * 0.28, 5.5, 13);
  const rows = Math.max(2, Math.ceil((bbox.h + mortarW * 2) / (targetCourseH + mortarW)));
  const courseH = (bbox.h + mortarW * 2) / rows;
  const startY = bbox.minY - mortarW;

  // Deep recessed mortar bed gradient
  const bedGrad = ctx.createLinearGradient(bbox.minX, bbox.minY, bbox.maxX, bbox.maxY);
  bedGrad.addColorStop(0, palette.mortarDeep);
  bedGrad.addColorStop(1, palette.mortar);
  ctx.fillStyle = bedGrad;
  ctx.fillRect(bbox.minX - 2, bbox.minY - 2, bbox.w + 4, bbox.h + 4);

  const brickWBase = Number.isFinite(opts.brickWidth)
    ? Math.max(8, opts.brickWidth)
    : clamp(courseH * (1.85 + rng() * 0.35), 11, 28);

  for (let r = 0; r < rows; r++) {
    const rowY = startY + r * courseH + mortarW * 0.5;
    const bh = Math.max(3, courseH - mortarW);
    const stagger = (r % 2 === 1 ? 0.48 : 0.08) + (rng() - 0.5) * 0.14;
    let curX = bbox.minX - brickWBase * (0.4 + stagger);

    while (curX < bbox.maxX + mortarW) {
      const bw = Math.max(7, brickWBase * (0.82 + rng() * 0.36) - mortarW);
      const bx = curX + mortarW * 0.5;
      curX += bw + mortarW;

      if (bx + bw < bbox.minX - 2 || bx > bbox.maxX + 2) continue;

      const swatch = palette.bricks[Math.floor(rng() * palette.bricks.length)];
      const grad = ctx.createLinearGradient(bx, rowY, bx + bw, rowY + bh);
      grad.addColorStop(0, swatch.light);
      grad.addColorStop(0.5, swatch.base);
      grad.addColorStop(1, swatch.dark);

      // Slight chamfered brick face polygon
      const ch = clamp(Math.min(bw, bh) * 0.14, 1.0, 2.2);
      ctx.beginPath();
      ctx.moveTo(bx + ch, rowY);
      ctx.lineTo(bx + bw - ch, rowY);
      ctx.lineTo(bx + bw, rowY + ch);
      ctx.lineTo(bx + bw, rowY + bh - ch);
      ctx.lineTo(bx + bw - ch, rowY + bh);
      ctx.lineTo(bx + ch, rowY + bh);
      ctx.lineTo(bx, rowY + bh - ch);
      ctx.lineTo(bx, rowY + ch);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // Top-left lit chamfer bevel (>= 1.0px)
      ctx.beginPath();
      ctx.moveTo(bx + 0.6, rowY + bh - ch);
      ctx.lineTo(bx + 0.6, rowY + ch);
      ctx.lineTo(bx + ch, rowY + 0.6);
      ctx.lineTo(bx + bw - ch, rowY + 0.6);
      ctx.strokeStyle = palette.bevelLight;
      ctx.globalAlpha = 0.48;
      ctx.lineWidth = Math.max(1.0, clamp(ch * 0.85, 1.0, 1.6));
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Bottom-right shade chamfer bevel (>= 1.0px)
      ctx.beginPath();
      ctx.moveTo(bx + bw - 0.6, rowY + ch);
      ctx.lineTo(bx + bw - 0.6, rowY + bh - ch);
      ctx.lineTo(bx + bw - ch, rowY + bh - 0.6);
      ctx.lineTo(bx + ch, rowY + bh - 0.6);
      ctx.strokeStyle = palette.bevelDark;
      ctx.globalAlpha = 0.58;
      ctx.lineWidth = Math.max(1.0, clamp(ch * 0.9, 1.0, 1.7));
      ctx.stroke();

      // Occasional macro planar facet for painterly depth (strictly >= 3px)
      if (bw >= 12 && bh >= 5 && rng() < 0.45) {
        const fx = bx + bw * (0.2 + rng() * 0.35);
        const fy = rowY + bh * 0.16;
        const fw = Math.max(3.2, bw * (0.25 + rng() * 0.22));
        const fh = Math.max(2.2, bh * (0.42 + rng() * 0.24));
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + fw, fy + fh * 0.2);
        ctx.lineTo(fx + fw * 0.72, fy + fh);
        ctx.lineTo(fx - fw * 0.15, fy + fh * 0.68);
        ctx.closePath();
        ctx.fillStyle = rng() < 0.5 ? palette.bevelLight : palette.bevelDark;
        ctx.globalAlpha = 0.16;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
}

function drawCurledFlaps(ctx, pts, cx, cy, palette, rng, shadowDepth) {
  const n = pts.length;
  const flapCount = Math.min(2, Math.max(1, n >= 12 ? 2 : 1));
  const used = new Set();

  // Prefer edges on top-left and lower-right for believable peeling rhythm
  const candidates = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const mx = (a.x + b.x) * 0.5 - cx;
    const my = (a.y + b.y) * 0.5 - cy;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len >= 6.5) {
      candidates.push({ i, a, b, mx, my, len });
    }
  }
  if (!candidates.length) return;

  candidates.sort((p, q) => q.len - p.len);

  let placed = 0;
  for (const cand of candidates) {
    if (placed >= flapCount) break;
    if (used.has(cand.i) || used.has((cand.i + 1) % n) || used.has((cand.i - 1 + n) % n)) {
      continue;
    }

    const { a, b, mx, my, len } = cand;
    const outLen = Math.hypot(mx, my) || 1;
    const nx = mx / outLen;
    const ny = my / outLen;
    const curlReach = Math.max(2.6, Math.min(len * 0.36, 7.5 + rng() * 2.5));

    // Slightly tapered curled stucco chip folding outward
    const tx = (b.x - a.x) / len;
    const ty = (b.y - a.y) / len;
    const tipA = {
      x: a.x + tx * len * 0.14 + nx * curlReach,
      y: a.y + ty * len * 0.14 + ny * curlReach,
    };
    const tipB = {
      x: b.x - tx * len * 0.18 + nx * (curlReach * (0.72 + rng() * 0.25)),
      y: b.y - ty * len * 0.18 + ny * (curlReach * (0.72 + rng() * 0.25)),
    };

    const sOffX = Math.max(1.5, shadowDepth * 0.85);
    const sOffY = Math.max(1.5, shadowDepth * 0.95);

    // Flap cast shadow (>= 1.5px offset)
    ctx.beginPath();
    ctx.moveTo(a.x + sOffX, a.y + sOffY);
    ctx.lineTo(b.x + sOffX, b.y + sOffY);
    ctx.lineTo(tipB.x + sOffX, tipB.y + sOffY);
    ctx.lineTo(tipA.x + sOffX, tipA.y + sOffY);
    ctx.closePath();
    ctx.fillStyle = palette.flapShadow;
    ctx.fill();

    // Curled plaster body
    const flapGrad = ctx.createLinearGradient(a.x, a.y, tipB.x, tipB.y);
    flapGrad.addColorStop(0, palette.flapFold);
    flapGrad.addColorStop(0.55, palette.flapTop);
    flapGrad.addColorStop(1, palette.rimLight);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(tipB.x, tipB.y);
    ctx.lineTo(tipA.x, tipA.y);
    ctx.closePath();
    ctx.fillStyle = flapGrad;
    ctx.fill();

    // Crisp curled rim highlight
    ctx.beginPath();
    ctx.moveTo(tipA.x, tipA.y);
    ctx.lineTo(tipB.x, tipB.y);
    ctx.strokeStyle = palette.rimLight;
    ctx.lineWidth = Math.max(1.1, clamp(shadowDepth * 0.45, 1.1, 1.8));
    ctx.lineCap = 'round';
    ctx.stroke();

    used.add(cand.i);
    placed++;
  }
}

function drawSinglePatch(ctx, cx, cy, rx, ry, palette, rng, opts) {
  const safeRx = Math.max(3, rx);
  const safeRy = Math.max(3, ry);
  const minR = Math.min(safeRx, safeRy);
  const shadowDepth = Math.max(
    1.5,
    Number.isFinite(opts.shadowDepth)
      ? opts.shadowDepth
      : clamp(minR * 0.16, 2.0, 5.2),
  );
  const rimWidth = Math.max(1.5, Number.isFinite(opts.rimWidth) ? opts.rimWidth : clamp(minR * 0.1, 1.6, 3.0));
  const vertexCount = clamp(Math.round(10 + minR * 0.16), 11, 18);

  const pts = buildPeelContour(cx, cy, safeRx, safeRy, rng, vertexCount);
  const bbox = getBBox(pts);

  // 1. Subtle outer contact shade under the broken stucco edge (bottom-right)
  ctx.save();
  tracePoly(ctx, pts);
  ctx.strokeStyle = palette.overhangSoft;
  ctx.lineWidth = Math.max(1.6, shadowDepth * 0.9);
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();

  // 2. Clipped cavity: exposed masonry + overhang cast shadow (>= 1.5px)
  ctx.save();
  tracePoly(ctx, pts);
  ctx.clip();

  drawExposedMasonry(ctx, bbox, palette, rng, opts);

  // Soft wider overhang shadow band (down-right from top-left stucco overhang)
  const softOffX = Math.max(1.5, shadowDepth * 1.15);
  const softOffY = Math.max(1.5, shadowDepth * 1.35);
  ctx.beginPath();
  ctx.rect(bbox.minX - 10, bbox.minY - 10, bbox.w + 20, bbox.h + 20);
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    if (i === pts.length - 1) {
      ctx.moveTo(p.x + softOffX, p.y + softOffY);
    } else {
      ctx.lineTo(p.x + softOffX, p.y + softOffY);
    }
  }
  ctx.closePath();
  ctx.fillStyle = palette.overhangSoft;
  ctx.fill('evenodd');

  // Crisp core overhang cast shadow (>= 1.5px) right inside the peeling lip
  const coreOffX = Math.max(1.5, shadowDepth * 0.68);
  const coreOffY = Math.max(1.5, shadowDepth * 0.82);
  ctx.beginPath();
  ctx.rect(bbox.minX - 10, bbox.minY - 10, bbox.w + 20, bbox.h + 20);
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    if (i === pts.length - 1) {
      ctx.moveTo(p.x + coreOffX, p.y + coreOffY);
    } else {
      ctx.lineTo(p.x + coreOffX, p.y + coreOffY);
    }
  }
  ctx.closePath();
  ctx.fillStyle = palette.overhangCore;
  ctx.fill('evenodd');

  // Subtle top-left inner wall bevel shadow stroke
  tracePoly(ctx, pts);
  ctx.strokeStyle = palette.overhangCore;
  ctx.lineWidth = Math.max(1.5, rimWidth * 1.15);
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();

  // 3. Torn plaster rim thickness (directional light: bottom-right cut catches key light)
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const mx = (a.x + b.x) * 0.5 - cx;
    const my = (a.y + b.y) * 0.5 - cy;
    const lightScore = (mx * 0.7 + my * 0.7) / Math.max(Math.hypot(mx, my), 1);

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    if (lightScore > 0.18) {
      ctx.strokeStyle = palette.rimLight;
      ctx.lineWidth = Math.max(1.5, rimWidth);
    } else if (lightScore > -0.22) {
      ctx.strokeStyle = palette.rimMid;
      ctx.lineWidth = Math.max(1.5, rimWidth * 0.9);
    } else {
      ctx.strokeStyle = palette.rimShade;
      ctx.lineWidth = Math.max(1.5, rimWidth * 0.85);
    }
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // 4. Optional curled stucco lip flaps (enabled by default on patches >= 8px radius)
  if (opts.curledFlaps !== false && minR >= 8) {
    drawCurledFlaps(ctx, pts, cx, cy, palette, rng, shadowDepth);
  }
}

/**
 * Draws deterministic peeling stucco patch(es) revealing staggered stone/brick
 * blocks beneath a torn plaster rim with >= 1.5px overhang drop shadows.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x: number, y: number, w?: number, h?: number, width?: number, height?: number}} bounds
 * @param {object} [opts]
 * @param {number} [opts.seed=0x484219]
 * @param {'warm_ochre'|'limestone_cool'|'terracotta_aged'} [opts.palette='warm_ochre']
 * @param {number} [opts.count=1]
 * @param {number} [opts.mortarWidth=1.7]
 * @param {number} [opts.shadowDepth]
 * @param {number} [opts.rimWidth]
 * @param {number} [opts.courseHeight]
 * @param {number} [opts.brickWidth]
 * @param {boolean} [opts.curledFlaps=true]
 */
export function drawStuccoPeelPatch(ctx, bounds, opts = {}) {
  if (!ctx) return;

  const b = normalizeBounds(bounds);
  const rng = createRng(opts.seed !== undefined ? opts.seed : 0x484219);
  const palette =
    typeof opts.palette === 'string' && PALETTES[opts.palette]
      ? PALETTES[opts.palette]
      : PALETTES.warm_ochre;

  const count = clamp(Math.round(Number.isFinite(opts.count) ? opts.count : 1), 1, 5);

  ctx.save();
  try {
    if (count === 1) {
      const margin = clamp(Math.min(b.w, b.h) * 0.1, 2, 10);
      const rx = Math.max(3, (b.w - margin * 2) * 0.5);
      const ry = Math.max(3, (b.h - margin * 2) * 0.5);
      drawSinglePatch(ctx, b.x + b.w * 0.5, b.y + b.h * 0.5, rx, ry, palette, rng, opts);
    } else {
      for (let i = 0; i < count; i++) {
        const slotW = b.w / count;
        const cx = b.x + slotW * (i + 0.5) + (rng() - 0.5) * slotW * 0.18;
        const cy = b.y + b.h * (0.38 + rng() * 0.24);
        const rx = Math.max(3, Math.min(slotW * 0.42, b.w * 0.36) * (0.78 + rng() * 0.28));
        const ry = Math.max(3, b.h * (0.28 + rng() * 0.16));
        drawSinglePatch(ctx, cx, cy, rx, ry, palette, rng, opts);
      }
    }
  } finally {
    ctx.restore();
  }
}
