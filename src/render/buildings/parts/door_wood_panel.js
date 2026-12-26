/**
 * HB-12: Arch / Rect Wood Door Panel (Pure Door Slab Body Only)
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 * Strictly no hardware (no knocker, no handle, no lock, no hinges, no threshold).
 */

const TONE_PRESETS = {
  oak: {
    base: '#8c5a34',
    lit: '#b37a4c',
    mid: '#7e4f2c',
    deep: '#4a2b17',
    groove: '#22120a',
    shadow: '#160b06',
    rim: '#e0ab76',
    grain: '#5c361d',
    plankDelta: [0.06, -0.05, 0.03, -0.07, 0.04],
  },
  walnut: {
    base: '#6f472d',
    lit: '#946240',
    mid: '#623d25',
    deep: '#382013',
    groove: '#180c07',
    shadow: '#100704',
    rim: '#c79367',
    grain: '#452817',
    plankDelta: [0.05, -0.06, 0.04, -0.05, 0.02],
  },
  chestnut: {
    base: '#7d442b',
    lit: '#a55f3f',
    mid: '#6e3a23',
    deep: '#3e1e12',
    groove: '#1c0c07',
    shadow: '#120704',
    rim: '#d9936d',
    grain: '#4f2616',
    plankDelta: [-0.04, 0.06, -0.05, 0.04, -0.03],
  },
  pine: {
    base: '#9f6e3f',
    lit: '#c48f58',
    mid: '#8e5f34',
    deep: '#57361a',
    groove: '#29170b',
    shadow: '#1a0e06',
    rim: '#ecc08b',
    grain: '#6e4522',
    plankDelta: [0.04, -0.06, 0.05, -0.04, 0.03],
  },
  cedar: {
    base: '#8a4c35',
    lit: '#b2684c',
    mid: '#7a412c',
    deep: '#472318',
    groove: '#210e09',
    shadow: '#140805',
    rim: '#e0997b',
    grain: '#592c1e',
    plankDelta: [0.05, -0.04, 0.06, -0.06, 0.02],
  },
  dark: {
    base: '#5a3a26',
    lit: '#7e5438',
    mid: '#4f311f',
    deep: '#2b190f',
    groove: '#120905',
    shadow: '#0a0503',
    rim: '#b5845d',
    grain: '#362013',
    plankDelta: [0.05, -0.05, 0.03, -0.06, 0.04],
  },
  warm: {
    base: '#945b33',
    lit: '#bd7d4a',
    mid: '#824d29',
    deep: '#4e2c15',
    groove: '#241209',
    shadow: '#160a05',
    rim: '#e8b074',
    grain: '#61381c',
    plankDelta: [0.06, -0.04, 0.03, -0.06, 0.04],
  },
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function parseHex(hex) {
  const clean = String(hex || '').trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function toHex({ r, g, b }) {
  const c = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function shiftColor(hex, amt) {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  if (amt >= 0) {
    return toHex({
      r: rgb.r + (255 - rgb.r) * amt,
      g: rgb.g + (240 - rgb.g) * amt,
      b: rgb.b + (220 - rgb.b) * amt,
    });
  }
  const f = 1 + amt;
  return toHex({
    r: rgb.r * f,
    g: rgb.g * f * 0.96,
    b: rgb.b * f * 0.92,
  });
}

function rgba(hex, alpha) {
  const rgb = parseHex(hex);
  if (!rgb) return `rgba(0,0,0,${alpha})`;
  return `rgba(${rgb.r},${rgb.g},${rgb.b},${clamp(alpha, 0, 1)})`;
}

function resolvePalette(tone) {
  if (tone && typeof tone === 'object') {
    const base = tone.base || TONE_PRESETS.oak.base;
    return {
      base,
      lit: tone.lit || shiftColor(base, 0.24),
      mid: tone.mid || shiftColor(base, -0.09),
      deep: tone.deep || shiftColor(base, -0.44),
      groove: tone.groove || shiftColor(base, -0.74),
      shadow: tone.shadow || shiftColor(base, -0.84),
      rim: tone.rim || shiftColor(base, 0.44),
      grain: tone.grain || shiftColor(base, -0.3),
      plankDelta: tone.plankDelta || TONE_PRESETS.oak.plankDelta,
    };
  }
  if (typeof tone === 'string') {
    const key = tone.trim().toLowerCase();
    if (TONE_PRESETS[key]) return TONE_PRESETS[key];
    if (parseHex(key)) {
      const base = key.startsWith('#') ? key : `#${key}`;
      return {
        base,
        lit: shiftColor(base, 0.25),
        mid: shiftColor(base, -0.08),
        deep: shiftColor(base, -0.44),
        groove: shiftColor(base, -0.74),
        shadow: shiftColor(base, -0.84),
        rim: shiftColor(base, 0.44),
        grain: shiftColor(base, -0.32),
        plankDelta: TONE_PRESETS.oak.plankDelta,
      };
    }
  }
  return TONE_PRESETS.oak;
}

/**
 * Deterministic pseudo-random helper so wood grain never flickers across frames.
 */
function seeded(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Traces the outer or inset contour of the door slab.
 */
function traceDoorPath(ctx, x, y, w, h, shape, inset = 0) {
  const ix = x + inset;
  const iy = y + inset;
  const iw = Math.max(0.5, w - inset * 2);
  const ih = Math.max(0.5, h - inset * 2);

  ctx.beginPath();
  if (shape === 'arch') {
    const archR = Math.min(iw * 0.5, ih * 0.46);
    const cx = ix + iw * 0.5;
    const cy = iy + archR;
    ctx.moveTo(ix, iy + ih);
    ctx.lineTo(ix, cy);
    ctx.arc(cx, cy, archR, Math.PI, 0, false);
    ctx.lineTo(ix + iw, iy + ih);
    ctx.closePath();
  } else {
    const r = Math.min(2.2, iw * 0.04, ih * 0.03);
    ctx.moveTo(ix, iy + ih);
    ctx.lineTo(ix, iy + r);
    ctx.quadraticCurveTo(ix, iy, ix + r, iy);
    ctx.lineTo(ix + iw - r, iy);
    ctx.quadraticCurveTo(ix + iw, iy, ix + iw, iy + r);
    ctx.lineTo(ix + iw, iy + ih);
    ctx.closePath();
  }
}

/**
 * Draws the standalone arch or rectangular wooden door slab body.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x: number, y: number, w: number, h: number}} rect
 * @param {{shape?: 'arch'|'rect', tone?: string|object, plankCount?: number, seed?: number}} [opts]
 */
export function drawDoorWoodPanel(ctx, rect, opts = {}) {
  if (!ctx || !rect) return;
  const x = Number(rect.x);
  const y = Number(rect.y);
  const w = Number(rect.w);
  const h = Number(rect.h);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w <= 2 || h <= 2) return;

  const shape = opts.shape === 'rect' ? 'rect' : 'arch';
  const palette = resolvePalette(opts.tone);
  const seed = Number.isFinite(opts.seed) ? opts.seed : 12;

  const plankCount =
    Number.isInteger(opts.plankCount) && opts.plankCount >= 2
      ? opts.plankCount
      : clamp(Math.round(w / 16), 3, 5);

  const grooveW = clamp(w * 0.032, 1.6, 2.6);
  const recessDepth = clamp(Math.min(w, h) * 0.1, 3.2, 6.5);
  const bevelW = clamp(Math.min(w, h) * 0.03, 1.1, 2.2);

  ctx.save();

  // 1. Deep outer recess channel separating the door from surrounding wall / night sky
  traceDoorPath(ctx, x, y, w, h, shape, 0);
  ctx.fillStyle = palette.shadow;
  ctx.fill();

  // 2. Thick solid outer door slab frame with directional bevel gradient
  const slabInset = clamp(w * 0.025, 1.2, 2.2);
  traceDoorPath(ctx, x, y, w, h, shape, slabInset);
  const outerGrad = ctx.createLinearGradient(x, y, x + w, y + h);
  outerGrad.addColorStop(0, palette.lit);
  outerGrad.addColorStop(0.28, palette.base);
  outerGrad.addColorStop(0.75, palette.mid);
  outerGrad.addColorStop(1, palette.deep);
  ctx.fillStyle = outerGrad;
  ctx.fill();

  // 3. Recessed inner plank field (deep inset frame shadow cavity)
  const panelInset = slabInset + recessDepth;
  const innerX = x + panelInset;
  const innerY = y + panelInset;
  const innerW = Math.max(2, w - panelInset * 2);
  const innerH = Math.max(2, h - panelInset * 2);

  // Dark bevel ledge right outside the inner plank cavity
  traceDoorPath(ctx, x, y, w, h, shape, panelInset - bevelW * 0.8);
  ctx.fillStyle = rgba(palette.shadow, 0.72);
  ctx.fill();

  // Clip strictly to the inner plank cavity for planks, grain, seams, and interior recess shadows
  ctx.save();
  traceDoorPath(ctx, x, y, w, h, shape, panelInset);
  ctx.clip();

  // Base vertical gradient for solid wood body
  const baseGrad = ctx.createLinearGradient(innerX, innerY, innerX + innerW * 0.15, innerY + innerH);
  baseGrad.addColorStop(0, shiftColor(palette.base, 0.08));
  baseGrad.addColorStop(0.45, palette.base);
  baseGrad.addColorStop(1, palette.deep);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(innerX - 1, innerY - 1, innerW + 2, innerH + 2);

  // Individual vertical planks with slight natural color variation + deterministic wood grain
  const plankW = innerW / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const px = innerX + i * plankW;
    const delta = palette.plankDelta[(i + Math.abs(Math.floor(seed))) % palette.plankDelta.length] || 0;
    const pTop = shiftColor(palette.lit, delta * 0.85 - 0.12);
    const pMid = shiftColor(palette.base, delta);
    const pBot = shiftColor(palette.deep, delta * 0.5);

    const pGrad = ctx.createLinearGradient(px, innerY, px + plankW, innerY + innerH);
    pGrad.addColorStop(0, pTop);
    pGrad.addColorStop(0.32, pMid);
    pGrad.addColorStop(1, pBot);
    ctx.fillStyle = pGrad;
    ctx.fillRect(px, innerY - 1, plankW + 0.6, innerH + 2);

    // Subtle crown highlight along the plank center to feel thick and hand-planed
    const crownGrad = ctx.createLinearGradient(px, innerY, px + plankW, innerY);
    crownGrad.addColorStop(0, rgba(palette.shadow, 0.24));
    crownGrad.addColorStop(0.28, rgba(palette.rim, 0.16));
    crownGrad.addColorStop(0.62, rgba(palette.lit, 0.05));
    crownGrad.addColorStop(1, rgba(palette.shadow, 0.3));
    ctx.fillStyle = crownGrad;
    ctx.fillRect(px, innerY - 1, plankW + 0.4, innerH + 2);

    // Deterministic vertical wood grain lines
    ctx.strokeStyle = rgba(palette.grain, 0.36);
    ctx.lineWidth = Math.max(1.0, grooveW * 0.38);
    const grainLines = 3;
    for (let g = 0; g < grainLines; g++) {
      const r1 = seeded(seed + i * 17 + g * 31);
      const r2 = seeded(seed + i * 29 + g * 43);
      const gx = px + (0.18 + (g / Math.max(1, grainLines)) * 0.64 + (r1 - 0.5) * 0.1) * plankW;
      const sway = (r2 - 0.5) * Math.min(4.5, plankW * 0.25);

      ctx.beginPath();
      ctx.moveTo(gx, innerY - 2);
      ctx.bezierCurveTo(
        gx + sway,
        innerY + innerH * 0.32,
        gx - sway * 0.85,
        innerY + innerH * 0.68,
        gx + sway * 0.35,
        innerY + innerH + 2
      );
      ctx.stroke();
    }
  }

  // Deep vertical plank seam grooves (>= 1.5px guaranteed) + sunlit bevel edge
  for (let i = 1; i < plankCount; i++) {
    const sx = innerX + i * plankW;

    // Soft dark trough halo on both sides for recessed depth
    ctx.fillStyle = rgba(palette.shadow, 0.42);
    ctx.fillRect(sx - grooveW * 0.95, innerY - 2, grooveW * 1.9, innerH + 4);

    // Core dark vertical seam groove (>= 1.5px)
    ctx.fillStyle = palette.groove;
    ctx.fillRect(sx - grooveW * 0.5, innerY - 2, grooveW, innerH + 4);

    // Crisp lit right bevel catching upper-left moonlight
    ctx.fillStyle = rgba(palette.rim, 0.48);
    ctx.fillRect(sx + grooveW * 0.5, innerY - 2, Math.max(0.9, grooveW * 0.45), innerH + 4);

    // Thin dark left chamfer edge
    ctx.fillStyle = rgba(palette.shadow, 0.7);
    ctx.fillRect(sx - grooveW * 0.5 - 0.8, innerY - 2, 0.8, innerH + 4);
  }

  // Deep recessed top/left cast shadow inside the inner frame cavity (凹框暗影)
  const topShadowGrad = ctx.createLinearGradient(innerX, innerY, innerX, innerY + recessDepth * 2.1);
  topShadowGrad.addColorStop(0, rgba(palette.shadow, 0.78));
  topShadowGrad.addColorStop(0.45, rgba(palette.shadow, 0.3));
  topShadowGrad.addColorStop(1, rgba(palette.shadow, 0));
  ctx.fillStyle = topShadowGrad;
  ctx.fillRect(innerX - 2, innerY - 2, innerW + 4, recessDepth * 2.4);

  const leftShadowGrad = ctx.createLinearGradient(innerX, innerY, innerX + recessDepth * 1.6, innerY);
  leftShadowGrad.addColorStop(0, rgba(palette.shadow, 0.62));
  leftShadowGrad.addColorStop(0.5, rgba(palette.shadow, 0.2));
  leftShadowGrad.addColorStop(1, rgba(palette.shadow, 0));
  ctx.fillStyle = leftShadowGrad;
  ctx.fillRect(innerX - 2, innerY - 2, recessDepth * 1.8, innerH + 4);

  // Subtle recessed inner contour stroke simulating overhanging frame thickness
  traceDoorPath(ctx, x, y, w, h, shape, panelInset + 1.2);
  ctx.strokeStyle = rgba(palette.shadow, 0.65);
  ctx.lineWidth = Math.max(2.0, recessDepth * 0.65);
  ctx.stroke();

  // Inner bottom bounce shadow
  const botShadowGrad = ctx.createLinearGradient(innerX, innerY + innerH - recessDepth * 1.4, innerX, innerY + innerH);
  botShadowGrad.addColorStop(0, rgba(palette.shadow, 0));
  botShadowGrad.addColorStop(1, rgba(palette.shadow, 0.48));
  ctx.fillStyle = botShadowGrad;
  ctx.fillRect(innerX - 2, innerY + innerH - recessDepth * 1.4, innerW + 4, recessDepth * 1.6);

  ctx.restore(); // end inner panel clip

  // 4. Crisp recessed inner frame edge rim (catch-light on lower-right lip + dark groove top-left)
  traceDoorPath(ctx, x, y, w, h, shape, panelInset);
  ctx.strokeStyle = rgba(palette.shadow, 0.88);
  ctx.lineWidth = Math.max(1.2, bevelW * 0.9);
  ctx.stroke();

  // Crisp upper-left outer sunlit/moonlit slab bevel edge (清晰受光棱边，渐变收尾避免硬断口)
  ctx.save();
  traceDoorPath(ctx, x, y, w, h, shape, slabInset + 0.6);
  ctx.clip();
  const rimGrad = ctx.createLinearGradient(x, y, x + w * 0.92, y + h * 0.85);
  rimGrad.addColorStop(0, rgba(palette.rim, 0.9));
  rimGrad.addColorStop(0.5, rgba(palette.rim, 0.55));
  rimGrad.addColorStop(0.85, rgba(palette.rim, 0.08));
  rimGrad.addColorStop(1, rgba(palette.rim, 0));
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = Math.max(1.4, bevelW * 1.05);
  traceDoorPath(ctx, x, y, w, h, shape, slabInset + 0.8);
  ctx.stroke();
  ctx.restore();

  // Subtle dark lower-right outer bevel grounding edge
  ctx.save();
  traceDoorPath(ctx, x, y, w, h, shape, slabInset + 0.2);
  ctx.strokeStyle = rgba(palette.shadow, 0.55);
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();

  // 5. Outer contour crisp hairline separation against night sky / wood wall
  traceDoorPath(ctx, x, y, w, h, shape, 0.5);
  ctx.strokeStyle = rgba(palette.shadow, 0.92);
  ctx.lineWidth = 1.0;
  ctx.stroke();

  ctx.restore();
}
