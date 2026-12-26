/**
 * HB-16: Christmas Wreath Pine Ring Base (Pine-Needle Ring Only)
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 * Renders only: thick staggered dark-green / deep-pine needle ring clusters,
 * cool moonlight and warm bounce-lit needle tips, and inner-ring cast shadow.
 * Strictly no red ribbon bow, no holly berries, no ornaments, and no blur filters.
 */

const WREATH_PALETTES = {
  classic: {
    castShadow: '#050a16',
    coreDark: '#081a13',
    innerShadow: '#030b08',
    outlineDark: '#0a1c14',
    stemDark: '#162b1f',
    pineBack: '#0f3123',
    pineBackAlt: '#143c2b',
    pineMid: '#1b5038',
    pineMidAlt: '#246344',
    pineFront: '#2b734e',
    pineFrontAlt: '#358258',
    coolRim: '#4d9284',
    coolTip: '#7cc0b5',
    coolHighlight: '#b2e1da',
    warmRim: '#5a8a3d',
    warmTip: '#89b34d',
    warmHighlight: '#c4cb66',
  },
  spruce: {
    castShadow: '#050a16',
    coreDark: '#07171a',
    innerShadow: '#030b0e',
    outlineDark: '#091b1f',
    stemDark: '#142a28',
    pineBack: '#0e2e30',
    pineBackAlt: '#133a3a',
    pineMid: '#1b524d',
    pineMidAlt: '#23645b',
    pineFront: '#2a7768',
    pineFrontAlt: '#358875',
    coolRim: '#5196a0',
    coolTip: '#82c2cb',
    coolHighlight: '#bae4ea',
    warmRim: '#598d4b',
    warmTip: '#88b158',
    warmHighlight: '#c1c66c',
  },
  frost: {
    castShadow: '#050a16',
    coreDark: '#091b17',
    innerShadow: '#040e0c',
    outlineDark: '#0b1e19',
    stemDark: '#193028',
    pineBack: '#12362c',
    pineBackAlt: '#184437',
    pineMid: '#215947',
    pineMidAlt: '#2b6b56',
    pineFront: '#347d63',
    pineFrontAlt: '#408c70',
    coolRim: '#62a59a',
    coolTip: '#90cec5',
    coolHighlight: '#c8ebe6',
    warmRim: '#659446',
    warmTip: '#95bc5c',
    warmHighlight: '#ccd272',
  },
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function hashSeed(input) {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return (Math.imul(Math.floor(input) ^ 0x9e3779b9, 0x85ebca6b) >>> 0) || 1;
  }
  const str = String(input ?? 'hb16-wreath-pine-ring');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function createRng(seed) {
  let state = hashSeed(seed);
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randRange(rng, min, max) {
  return min + rng() * (max - min);
}

function normalizeAngle(a) {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function angularAlignment(angle, target) {
  return Math.cos(normalizeAngle(angle - target));
}

function drawPoly(ctx, pts) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
}

/**
 * Trace an organic scalloped ring (outer CW, inner CCW) for even-odd fill.
 */
function traceOrganicRing(ctx, cx, cy, outerPts, innerPts) {
  ctx.beginPath();
  for (let i = 0; i < outerPts.length; i++) {
    const p = outerPts[i];
    if (i === 0) ctx.moveTo(cx + p.x, cy + p.y);
    else ctx.lineTo(cx + p.x, cy + p.y);
  }
  ctx.closePath();

  for (let i = innerPts.length - 1; i >= 0; i--) {
    const p = innerPts[i];
    if (i === innerPts.length - 1) ctx.moveTo(cx + p.x, cy + p.y);
    else ctx.lineTo(cx + p.x, cy + p.y);
  }
  ctx.closePath();
}

/**
 * Build a lush, chunky, multi-frond pine bough fan polygon in local space.
 * Base sits at (0, 0); fronds fan toward +X with deep organic notches between clumps.
 */
function buildBoughPolygon(length, halfWidth, lobes, rng, flareBias) {
  const pts = [];
  pts.push({ x: -length * 0.06, y: -halfWidth * 0.28 });

  const totalLobes = Math.max(5, Math.round(lobes));
  for (let i = 0; i < totalLobes; i++) {
    const u = i / (totalLobes - 1); // 0..1 across width
    const side = u * 2 - 1; // -1..+1
    const env = Math.sin(u * Math.PI); // tallest in center
    const bias = flareBias * side * halfWidth * 0.1;

    const tipLen = length * (0.68 + 0.36 * env + randRange(rng, -0.07, 0.09));
    const tipSpread = side * halfWidth * (0.95 + 0.22 * env) + bias;
    const tipAng = side * 0.56;
    const tx = Math.cos(tipAng) * tipLen;
    const ty = tipSpread + Math.sin(tipAng) * length * 0.06;
    pts.push({ x: tx, y: ty });

    if (i < totalLobes - 1) {
      const midU = (i + 0.5) / (totalLobes - 1);
      const midSide = midU * 2 - 1;
      const midEnv = Math.sin(midU * Math.PI);
      const notchLen = length * (0.36 + 0.2 * midEnv + randRange(rng, -0.05, 0.05));
      const notchSpread = midSide * halfWidth * (0.72 + 0.16 * midEnv) + flareBias * midSide * halfWidth * 0.08;
      pts.push({ x: notchLen, y: notchSpread });
    }
  }

  pts.push({ x: -length * 0.06, y: halfWidth * 0.28 });
  return pts;
}

/**
 * Draw a single tapered pine-bough cluster with integrated shadow heel,
 * clipped cool/warm tip sheen, dark outer ink contour, central woody rib,
 * and integrated tapered highlight wedges right along the outer needle tips.
 */
function drawPineBough(ctx, bough, palette, strokeW, veinW, stemW) {
  const {
    cx,
    cy,
    angle,
    length,
    halfWidth,
    poly,
    fillColor,
    shadeColor,
    rimColor,
    tipColor,
    hiColor,
    tipStrength,
    layer,
  } = bough;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // Soft stepped cast shadow lip beneath this cluster (gives lush 3D shingle depth)
  ctx.save();
  ctx.translate(length * 0.05, halfWidth * 0.18);
  drawPoly(ctx, poly);
  ctx.fillStyle = palette.coreDark;
  ctx.globalAlpha = layer === 0 ? 0.42 : layer === 1 ? 0.48 : 0.55;
  ctx.fill();
  ctx.restore();

  // Main pine body fill
  drawPoly(ctx, poly);
  ctx.fillStyle = fillColor;
  ctx.fill();

  // Integrated interior shading & lit tip sheen clipped cleanly inside the bough
  ctx.save();
  drawPoly(ctx, poly);
  ctx.clip();

  // Occluded heel shadow where the preceding bough overlaps
  ctx.beginPath();
  ctx.ellipse(length * 0.14, halfWidth * 0.1, length * 0.5, halfWidth * 1.05, 0.06, 0, Math.PI * 2);
  ctx.fillStyle = shadeColor;
  ctx.globalAlpha = 0.46;
  ctx.fill();

  // Mid-to-tip cool or warm rim band inside the clipped frond silhouette
  if (tipStrength > 0.14) {
    ctx.beginPath();
    ctx.ellipse(length * 0.88, -halfWidth * 0.08, length * 0.46, halfWidth * 1.12, -0.05, 0, Math.PI * 2);
    ctx.fillStyle = rimColor;
    ctx.globalAlpha = clamp(tipStrength * 0.58, 0.12, 0.58);
    ctx.fill();

    // Brightest edge kiss near the very tips of the bough
    if (tipStrength > 0.36) {
      ctx.beginPath();
      ctx.ellipse(length * 0.98, -halfWidth * 0.1, length * 0.28, halfWidth * 0.92, -0.04, 0, Math.PI * 2);
      ctx.fillStyle = tipColor;
      ctx.globalAlpha = clamp((tipStrength - 0.2) * 0.72, 0.14, 0.62);
      ctx.fill();
    }

    // Crisp micro highlight glint on hero outer tips (kept strictly inside bough clip)
    if (layer === 2 && tipStrength > 0.55) {
      ctx.beginPath();
      ctx.ellipse(length * 1.0, -halfWidth * 0.08, length * 0.15, halfWidth * 0.66, 0, 0, Math.PI * 2);
      ctx.fillStyle = hiColor;
      ctx.globalAlpha = clamp((tipStrength - 0.45) * 0.72, 0.16, 0.48);
      ctx.fill();
    }
  }

  // Integrated internal needle ribs fanning from center stem toward each lobe tip
  ctx.lineCap = 'round';
  ctx.lineWidth = veinW;
  const tipCount = Math.floor((poly.length - 2) / 2) + 1;
  for (let i = 0; i < tipCount; i++) {
    const idx = 1 + i * 2;
    if (idx >= poly.length - 1) continue;
    const tp = poly[idx];
    const startX = length * 0.18 + (i % 2) * length * 0.08;
    const startY = (tp.y * 0.08);
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(tp.x * 0.92, tp.y * 0.92);
    if (tipStrength > 0.42 && i >= 1 && i <= tipCount - 2) {
      ctx.strokeStyle = layer === 2 ? tipColor : rimColor;
      ctx.globalAlpha = clamp(0.32 + tipStrength * 0.42, 0.28, 0.72);
    } else {
      ctx.strokeStyle = shadeColor;
      ctx.globalAlpha = 0.45;
    }
    ctx.stroke();
  }

  // Center woody stem rib (subtle depth spine)
  ctx.beginPath();
  ctx.moveTo(length * 0.02, 0);
  ctx.quadraticCurveTo(length * 0.34, halfWidth * 0.03, length * 0.62, 0);
  ctx.lineWidth = stemW;
  ctx.strokeStyle = palette.stemDark;
  ctx.globalAlpha = 0.72;
  ctx.stroke();

  ctx.restore();

  // Crisp outer ink contour hugging the scalloped pine bough
  drawPoly(ctx, poly);
  ctx.lineWidth = strokeW;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = palette.outlineDark;
  ctx.globalAlpha = layer === 0 ? 0.85 : 0.94;
  ctx.stroke();

  ctx.restore();
}

/**
 * Draw HB-16 Christmas Wreath Pine Ring Base.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x?: number, y?: number, r?: number}} anchor
 * @param {object} [opts]
 * @param {number|string} [opts.seed='hb16-wreath-pine-ring']
 * @param {string} [opts.palette='classic'] - 'classic' | 'spruce' | 'frost'
 * @param {boolean} [opts.isMobile=false] - Uses >=1.25px main line floor when true, >=1.5px desktop
 * @param {boolean} [opts.mobile=false] - Alias for isMobile
 * @param {number} [opts.lineWidth] - Override primary contour line width (clamped to floor)
 * @param {number} [opts.density=1] - Bough density multiplier (0.75 .. 1.4)
 * @param {number} [opts.lightAngle] - Cool key light direction in radians (default upper-left)
 */
export function drawWreathPineRing(ctx, anchor = {}, opts = {}) {
  const cx = Number.isFinite(anchor.x) ? anchor.x : 0;
  const cy = Number.isFinite(anchor.y) ? anchor.y : 0;
  const r = Number.isFinite(anchor.r) && anchor.r > 4 ? anchor.r : 64;

  const isMobile = Boolean(opts.isMobile || opts.mobile);
  const minMainLW = isMobile ? 1.25 : 1.5;
  const requestedLW = Number.isFinite(opts.lineWidth) ? opts.lineWidth : (isMobile ? 1.35 : 1.65);
  const mainLW = Math.max(minMainLW, requestedLW);
  const veinLW = Math.max(1.0, mainLW * 0.68);
  const stemLW = Math.max(1.1, mainLW * 0.78);

  const palette = WREATH_PALETTES[opts.palette] || WREATH_PALETTES.classic;
  const rng = createRng(opts.seed ?? 'hb16-wreath-pine-ring');
  const density = clamp(Number.isFinite(opts.density) ? opts.density : 1, 0.75, 1.4);

  // Cool moonlight from upper-left; warm porch bounce from lower-right
  const coolLightAngle = Number.isFinite(opts.lightAngle) ? opts.lightAngle : -Math.PI * 0.68;
  const warmLightAngle = normalizeAngle(coolLightAngle + Math.PI);

  // Core ring proportions derived from anchor.r (nominal outer radius)
  const midR = r * 0.71;
  const bandHalf = r * 0.23;
  const innerHoleR = midR - bandHalf; // ~0.48r
  const outerBaseR = midR + bandHalf; // ~0.94r

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // ---------------------------------------------------------------------------
  // Layer 0: Soft stepped cast shadow onto door surface (no blur filters)
  // ---------------------------------------------------------------------------
  const shadowSteps = [
    { dx: r * 0.055, dy: r * 0.1, grow: r * 0.09, alpha: 0.22 },
    { dx: r * 0.038, dy: r * 0.072, grow: r * 0.05, alpha: 0.28 },
    { dx: r * 0.022, dy: r * 0.045, grow: r * 0.02, alpha: 0.36 },
  ];
  for (let s = 0; s < shadowSteps.length; s++) {
    const st = shadowSteps[s];
    ctx.beginPath();
    ctx.arc(cx + st.dx, cy + st.dy, outerBaseR + st.grow, 0, Math.PI * 2, false);
    ctx.arc(cx + st.dx * 0.65, cy + st.dy * 0.65, Math.max(4, innerHoleR - st.grow * 0.25), 0, Math.PI * 2, true);
    ctx.fillStyle = palette.castShadow;
    ctx.globalAlpha = st.alpha;
    ctx.fill('evenodd');
  }
  ctx.globalAlpha = 1;

  // ---------------------------------------------------------------------------
  // Layer 1: Organic deep pine core ring silhouette (no gap holes between boughs)
  // ---------------------------------------------------------------------------
  const ringSegs = 48;
  const outerPts = [];
  const innerPts = [];
  const p1 = randRange(rng, 0, Math.PI * 2);
  const p2 = randRange(rng, 0, Math.PI * 2);
  const p3 = randRange(rng, 0, Math.PI * 2);

  for (let i = 0; i < ringSegs; i++) {
    const a = (i / ringSegs) * Math.PI * 2;
    const wobOut =
      Math.sin(a * 5 + p1) * r * 0.028 +
      Math.cos(a * 9 + p2) * r * 0.018 +
      randRange(rng, -r * 0.01, r * 0.012);
    const wobIn =
      Math.sin(a * 6 + p2) * r * 0.02 +
      Math.cos(a * 11 + p3) * r * 0.014 +
      randRange(rng, -r * 0.008, r * 0.008);
    outerPts.push({ x: Math.cos(a) * (outerBaseR + wobOut), y: Math.sin(a) * (outerBaseR + wobOut) });
    innerPts.push({ x: Math.cos(a) * Math.max(r * 0.3, innerHoleR + wobIn), y: Math.sin(a) * Math.max(r * 0.3, innerHoleR + wobIn) });
  }

  traceOrganicRing(ctx, cx, cy, outerPts, innerPts);
  ctx.fillStyle = palette.coreDark;
  ctx.fill('evenodd');

  // ---------------------------------------------------------------------------
  // Layer 2: Inner-ring cast shadow / bore cavity occlusion
  // ---------------------------------------------------------------------------
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, innerHoleR + r * 0.16, 0, Math.PI * 2, false);
  ctx.arc(cx, cy, Math.max(2, innerHoleR - r * 0.04), 0, Math.PI * 2, true);
  ctx.clip('evenodd');

  ctx.beginPath();
  ctx.arc(cx - r * 0.035, cy - r * 0.035, innerHoleR + r * 0.075, 0, Math.PI * 2);
  ctx.lineWidth = Math.max(mainLW * 2.4, r * 0.12);
  ctx.strokeStyle = palette.innerShadow;
  ctx.globalAlpha = 0.78;
  ctx.stroke();
  ctx.restore();

  // Inner bore edge drop shadow inside hole
  ctx.beginPath();
  ctx.arc(cx + r * 0.014, cy + r * 0.018, Math.max(4, innerHoleR - r * 0.012), 0, Math.PI * 2);
  ctx.lineWidth = Math.max(mainLW * 1.4, r * 0.052);
  ctx.strokeStyle = palette.castShadow;
  ctx.globalAlpha = 0.56;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // ---------------------------------------------------------------------------
  // Layer 3, 4, 5: Lush overlapping pine bough clusters (back -> mid -> front)
  // ---------------------------------------------------------------------------
  const layerSpecs = [
    {
      layer: 0,
      count: Math.round(16 * density),
      phase: 0,
      radiusScale: 0.99,
      lengthRange: [0.54, 0.64],
      widthRange: [0.27, 0.34],
      flareOut: 0.38,
      fills: [palette.pineBack, palette.pineBackAlt],
      shade: palette.coreDark,
      lobes: 7,
      strokeMult: 0.98,
    },
    {
      layer: 1,
      count: Math.round(18 * density),
      phase: 0.5,
      radiusScale: 0.98,
      lengthRange: [0.46, 0.56],
      widthRange: [0.24, 0.3],
      flareOut: 0.1,
      fills: [palette.pineMid, palette.pineMidAlt],
      shade: palette.pineBack,
      lobes: 7,
      strokeMult: 0.94,
    },
    {
      layer: 2,
      count: Math.round(15 * density),
      phase: 0.25,
      radiusScale: 0.96,
      lengthRange: [0.38, 0.46],
      widthRange: [0.19, 0.24],
      flareOut: -0.14,
      fills: [palette.pineFront, palette.pineFrontAlt],
      shade: palette.pineMid,
      lobes: 6,
      strokeMult: 0.92,
    },
  ];

  for (let l = 0; l < layerSpecs.length; l++) {
    const spec = layerSpecs[l];
    const step = (Math.PI * 2) / spec.count;

    for (let i = 0; i < spec.count; i++) {
      const baseTheta = (i + spec.phase) * step + randRange(rng, -step * 0.12, step * 0.12);
      const radJitter = randRange(rng, -r * 0.036, r * 0.036);
      const boughR = midR * spec.radiusScale + radJitter;
      const bx = cx + Math.cos(baseTheta) * boughR;
      const by = cy + Math.sin(baseTheta) * boughR;

      // Clockwise shingle sweep with outward flare for outer boughs
      const tangentAngle = baseTheta + Math.PI / 2;
      const radialTilt = spec.flareOut + randRange(rng, -0.2, 0.22);
      const angle = tangentAngle - radialTilt;

      const length = r * randRange(rng, spec.lengthRange[0], spec.lengthRange[1]);
      const halfWidth = r * randRange(rng, spec.widthRange[0], spec.widthRange[1]);
      const poly = buildBoughPolygon(length, halfWidth, spec.lobes, rng, spec.layer === 0 ? 0.5 : -0.2);

      const coolAlign = clamp((angularAlignment(baseTheta, coolLightAngle) + 0.22) / 1.22, 0, 1);
      const warmAlign = clamp((angularAlignment(baseTheta, warmLightAngle) + 0.22) / 1.22, 0, 1);
      const isCoolDominant = coolAlign >= warmAlign;
      const rawStrength = Math.max(coolAlign, warmAlign);
      const tipStrength = rawStrength * (spec.layer === 2 ? 1.0 : spec.layer === 1 ? 0.78 : 0.45);

      const fillColor = spec.fills[(i + Math.floor(rng() * spec.fills.length)) % spec.fills.length];
      const boughStrokeW = Math.max(minMainLW * spec.strokeMult, mainLW * spec.strokeMult);

      drawPineBough(
        ctx,
        {
          cx: bx,
          cy: by,
          angle,
          length,
          halfWidth,
          poly,
          fillColor,
          shadeColor: spec.shade,
          rimColor: isCoolDominant ? palette.coolRim : palette.warmRim,
          tipColor: isCoolDominant ? palette.coolTip : palette.warmTip,
          hiColor: isCoolDominant ? palette.coolHighlight : palette.warmHighlight,
          tipStrength,
          layer: spec.layer,
        },
        palette,
        boughStrokeW,
        veinLW,
        stemLW,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Layer 6: Subtle inner bore rim occlusion stroke to cleanly seat the center
  // ---------------------------------------------------------------------------
  ctx.beginPath();
  for (let i = 0; i < innerPts.length; i++) {
    const p = innerPts[i];
    if (i === 0) ctx.moveTo(cx + p.x, cy + p.y);
    else ctx.lineTo(cx + p.x, cy + p.y);
  }
  ctx.closePath();
  ctx.lineWidth = mainLW;
  ctx.strokeStyle = palette.outlineDark;
  ctx.globalAlpha = 0.72;
  ctx.stroke();

  ctx.restore();

  return {
    part: 'wreath_pine_ring',
    id: 'HB-16',
    bounds: {
      x: cx - r * 1.15,
      y: cy - r * 1.15,
      width: r * 2.3,
      height: r * 2.3,
    },
    innerRadius: innerHoleR,
    outerRadius: outerBaseR,
    lineWidth: mainLW,
    isMobile,
  };
}
