/**
 * HB-13: Door Brass Knocker (Lion-Head / Ring Brass Knocker Only)
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 * Renders only: rounded brass backplate, rivets, lion-head/boss collar,
 * hanging brass ring, and bottom-edge cast contact shadow.
 * Strictly no door panel, no keyhole escutcheon plate, and no blurred shadow filters.
 */

const BRASS_PALETTES = {
  antique: {
    rimDark: '#1d140c',
    deepBronze: '#382510',
    shadowCool: '#3c5064',
    shadowCoolSoft: '#59738c',
    midBrass: '#a8782c',
    warmBrass: '#d8a642',
    brightGold: '#f5d276',
    specCream: '#fff4cf',
    patinaDark: '#2a332b',
    castShadow: '#060a14',
  },
  warm: {
    rimDark: '#21140b',
    deepBronze: '#422811',
    shadowCool: '#3f5368',
    shadowCoolSoft: '#607a94',
    midBrass: '#b8822e',
    warmBrass: '#e2ae45',
    brightGold: '#fad87c',
    specCream: '#fff6d6',
    patinaDark: '#2f2e22',
    castShadow: '#060a14',
  },
  aged: {
    rimDark: '#18130d',
    deepBronze: '#2f2213',
    shadowCool: '#354c5e',
    shadowCoolSoft: '#527085',
    midBrass: '#916c2f',
    warmBrass: '#bf9344',
    brightGold: '#e3c16f',
    specCream: '#f7ecc4',
    patinaDark: '#23332d',
    castShadow: '#050912',
  },
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function hashSeed(input) {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return (Math.imul(Math.floor(input) ^ 0x9e3779b9, 0x85ebca6b) >>> 0) || 1;
  }
  const str = String(input ?? 'hb13-knocker');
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

function drawRoundedPolygon(ctx, points) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.closePath();
}

function traceScallopedBackplate(ctx, cx, cy, radius, lobes, depth) {
  const steps = Math.max(48, lobes * 8);
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const wave = Math.cos(a * lobes);
    const r = radius + wave * depth;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawCastShadows(ctx, cx, cy, plateR, ringCx, ringCy, ringR, ringThick, pal, tilt) {
  // Bottom-edge ambient shadow under the rounded brass backplate
  const layers = [
    { ox: plateR * 0.06, oy: plateR * 0.24, rx: plateR * 1.08, ry: plateR * 1.04, a: 0.24 },
    { ox: plateR * 0.04, oy: plateR * 0.15, rx: plateR * 1.02, ry: plateR * 1.0, a: 0.34 },
    { ox: plateR * 0.02, oy: plateR * 0.08, rx: plateR * 0.99, ry: plateR * 0.97, a: 0.28 },
  ];
  for (const l of layers) {
    ctx.save();
    ctx.translate(cx + l.ox, cy + l.oy);
    ctx.beginPath();
    ctx.ellipse(0, 0, l.rx, l.ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(pal.castShadow, l.a);
    ctx.fill();
    ctx.restore();
  }

  // Ring drop shadow resting beneath the hanging ring
  const ringShadowLayers = [
    { ox: ringR * 0.08 + Math.sin(tilt) * ringR * 0.2, oy: ringR * 0.25, w: ringThick * 1.55, a: 0.26 },
    { ox: ringR * 0.05 + Math.sin(tilt) * ringR * 0.12, oy: ringR * 0.14, w: ringThick * 1.18, a: 0.38 },
  ];
  ctx.save();
  ctx.lineCap = 'round';
  for (const l of ringShadowLayers) {
    ctx.beginPath();
    ctx.arc(ringCx + l.ox, ringCy + l.oy, ringR, -Math.PI * 0.38, Math.PI * 1.38);
    ctx.strokeStyle = hexToRgba(pal.castShadow, l.a);
    ctx.lineWidth = Math.max(1.2, l.w);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBackplate(ctx, cx, cy, plateR, lobes, pal, mainLw, accentLw) {
  const depth = plateR * 0.032;

  // Outer scalloped silhouette with warm-to-cool diagonal metallic fill
  traceScallopedBackplate(ctx, cx, cy, plateR, lobes, depth);
  const outerGrad = ctx.createLinearGradient(
    cx - plateR * 0.85,
    cy - plateR * 0.85,
    cx + plateR * 0.85,
    cy + plateR * 0.9
  );
  outerGrad.addColorStop(0.0, pal.specCream);
  outerGrad.addColorStop(0.22, pal.brightGold);
  outerGrad.addColorStop(0.50, pal.midBrass);
  outerGrad.addColorStop(0.78, pal.shadowCool);
  outerGrad.addColorStop(1.0, pal.deepBronze);
  ctx.fillStyle = outerGrad;
  ctx.fill();

  ctx.strokeStyle = pal.rimDark;
  ctx.lineWidth = mainLw;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Inner cool night-sky bounce bevel on bottom-right rim
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, plateR * 0.93, Math.PI * 0.04, Math.PI * 0.72);
  ctx.strokeStyle = hexToRgba(pal.shadowCoolSoft, 0.78);
  ctx.lineWidth = Math.max(accentLw, plateR * 0.075);
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();

  // Crisp warm specular crescent along top-left bevel
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, plateR * 0.92, Math.PI * 0.92, Math.PI * 1.56);
  ctx.strokeStyle = hexToRgba(pal.specCream, 0.86);
  ctx.lineWidth = Math.max(accentLw, plateR * 0.07);
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();

  // Stepped recessed brass plate body
  const midR = plateR * 0.81;
  ctx.beginPath();
  ctx.arc(cx, cy, midR, 0, Math.PI * 2);
  const midGrad = ctx.createRadialGradient(
    cx - midR * 0.34,
    cy - midR * 0.36,
    midR * 0.08,
    cx,
    cy,
    midR * 1.05
  );
  midGrad.addColorStop(0.0, pal.warmBrass);
  midGrad.addColorStop(0.45, pal.midBrass);
  midGrad.addColorStop(0.76, pal.deepBronze);
  midGrad.addColorStop(1.0, pal.shadowCool);
  ctx.fillStyle = midGrad;
  ctx.fill();

  ctx.strokeStyle = hexToRgba(pal.rimDark, 0.92);
  ctx.lineWidth = Math.max(accentLw, mainLw * 0.78);
  ctx.stroke();

  // Raised concentric brass ring ridge
  const ridgeR = plateR * 0.65;
  ctx.beginPath();
  ctx.arc(cx, cy, ridgeR, 0, Math.PI * 2);
  ctx.strokeStyle = pal.deepBronze;
  ctx.lineWidth = Math.max(accentLw, plateR * 0.065);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, ridgeR, Math.PI * 0.95, Math.PI * 1.58);
  ctx.strokeStyle = hexToRgba(pal.brightGold, 0.82);
  ctx.lineWidth = Math.max(accentLw, plateR * 0.036);
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, ridgeR, Math.PI * 0.08, Math.PI * 0.62);
  ctx.strokeStyle = hexToRgba(pal.shadowCoolSoft, 0.65);
  ctx.lineWidth = Math.max(accentLw, plateR * 0.036);
  ctx.lineCap = 'round';
  ctx.stroke();

  // Subtle recessed patina halo around the central boss
  const coreR = plateR * 0.56;
  ctx.beginPath();
  ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
  const coreGrad = ctx.createRadialGradient(
    cx - coreR * 0.25,
    cy - coreR * 0.28,
    coreR * 0.05,
    cx,
    cy,
    coreR
  );
  coreGrad.addColorStop(0.0, pal.warmBrass);
  coreGrad.addColorStop(0.55, pal.midBrass);
  coreGrad.addColorStop(0.86, pal.patinaDark);
  coreGrad.addColorStop(1.0, pal.deepBronze);
  ctx.fillStyle = coreGrad;
  ctx.fill();
}

function drawRivets(ctx, cx, cy, plateR, count, pal, accentLw, phaseOffset) {
  const orbitR = plateR * 0.82;
  const rivetR = Math.max(1.6, plateR * 0.072);

  for (let i = 0; i < count; i++) {
    const angle = phaseOffset + (i / count) * Math.PI * 2;
    const rx = cx + Math.cos(angle) * orbitR;
    const ry = cy + Math.sin(angle) * orbitR;

    // Slight cast shadow below each domed rivet
    ctx.beginPath();
    ctx.arc(rx + rivetR * 0.22, ry + rivetR * 0.28, rivetR * 1.05, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(pal.castShadow, 0.52);
    ctx.fill();

    // Metallic domed body
    const g = ctx.createRadialGradient(
      rx - rivetR * 0.35,
      ry - rivetR * 0.38,
      rivetR * 0.1,
      rx,
      ry,
      rivetR
    );
    g.addColorStop(0.0, pal.specCream);
    g.addColorStop(0.32, pal.brightGold);
    g.addColorStop(0.72, pal.midBrass);
    g.addColorStop(1.0, pal.shadowCool);

    ctx.beginPath();
    ctx.arc(rx, ry, rivetR, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();

    ctx.strokeStyle = pal.rimDark;
    ctx.lineWidth = Math.max(1.0, accentLw * 0.85);
    ctx.stroke();

    // Crisp specular pinpoint kept >= 1.0px visual radius
    if (rivetR >= 2.2) {
      ctx.beginPath();
      ctx.arc(rx - rivetR * 0.28, ry - rivetR * 0.3, Math.max(1.0, rivetR * 0.26), 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(pal.specCream, 0.92);
      ctx.fill();
    }
  }
}

function drawLionBoss(ctx, cx, cy, bossR, pal, mainLw, accentLw, isRingOnly) {
  // Grounding shadow under boss
  ctx.beginPath();
  ctx.arc(cx + bossR * 0.08, cy + bossR * 0.14, bossR * 1.04, 0, Math.PI * 2);
  ctx.fillStyle = hexToRgba(pal.castShadow, 0.48);
  ctx.fill();

  if (isRingOnly) {
    // Classic domed rosette boss
    const bg = ctx.createRadialGradient(
      cx - bossR * 0.32,
      cy - bossR * 0.35,
      bossR * 0.08,
      cx,
      cy,
      bossR
    );
    bg.addColorStop(0.0, pal.specCream);
    bg.addColorStop(0.26, pal.brightGold);
    bg.addColorStop(0.62, pal.midBrass);
    bg.addColorStop(0.88, pal.shadowCool);
    bg.addColorStop(1.0, pal.deepBronze);

    ctx.beginPath();
    ctx.arc(cx, cy, bossR, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = pal.rimDark;
    ctx.lineWidth = mainLw * 0.95;
    ctx.stroke();
  } else {
    // Sculpted lion mane rosette
    const maneTufts = 12;
    const steps = maneTufts * 6;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const tuft = Math.cos(a * maneTufts);
      const r = bossR * (0.97 + tuft * 0.12);
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    const maneGrad = ctx.createLinearGradient(
      cx - bossR,
      cy - bossR,
      cx + bossR,
      cy + bossR
    );
    maneGrad.addColorStop(0.0, pal.brightGold);
    maneGrad.addColorStop(0.45, pal.warmBrass);
    maneGrad.addColorStop(0.75, pal.midBrass);
    maneGrad.addColorStop(1.0, pal.shadowCool);
    ctx.fillStyle = maneGrad;
    ctx.fill();
    ctx.strokeStyle = pal.rimDark;
    ctx.lineWidth = Math.max(accentLw, mainLw * 0.9);
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Inner lion face dome
    const faceR = bossR * 0.72;
    const faceGrad = ctx.createRadialGradient(
      cx - faceR * 0.3,
      cy - faceR * 0.36,
      faceR * 0.08,
      cx,
      cy,
      faceR * 1.05
    );
    faceGrad.addColorStop(0.0, pal.specCream);
    faceGrad.addColorStop(0.32, pal.brightGold);
    faceGrad.addColorStop(0.68, pal.midBrass);
    faceGrad.addColorStop(1.0, pal.deepBronze);

    ctx.beginPath();
    ctx.ellipse(cx, cy - bossR * 0.02, faceR * 0.94, faceR, 0, 0, Math.PI * 2);
    ctx.fillStyle = faceGrad;
    ctx.fill();
    ctx.strokeStyle = hexToRgba(pal.rimDark, 0.85);
    ctx.lineWidth = Math.max(1.0, accentLw);
    ctx.stroke();

    // Ears
    for (const dir of [-1, 1]) {
      const ex = cx + dir * faceR * 0.68;
      const ey = cy - faceR * 0.66;
      ctx.beginPath();
      ctx.arc(ex, ey, faceR * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = dir < 0 ? pal.brightGold : pal.midBrass;
      ctx.fill();
      ctx.strokeStyle = pal.rimDark;
      ctx.lineWidth = Math.max(1.0, accentLw * 0.85);
      ctx.stroke();
    }

    // Brow ridges
    ctx.strokeStyle = pal.deepBronze;
    ctx.lineWidth = Math.max(1.1, bossR * 0.09);
    ctx.lineCap = 'round';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + dir * faceR * 0.14, cy - faceR * 0.18);
      ctx.quadraticCurveTo(
        cx + dir * faceR * 0.42,
        cy - faceR * 0.36,
        cx + dir * faceR * 0.62,
        cy - faceR * 0.14
      );
      ctx.stroke();
    }

    // Sculpted eye hollows with cool-metal highlight dots
    for (const dir of [-1, 1]) {
      const ex = cx + dir * faceR * 0.34;
      const ey = cy - faceR * 0.08;
      ctx.beginPath();
      ctx.ellipse(ex, ey, Math.max(1.1, faceR * 0.15), Math.max(1.0, faceR * 0.11), 0, 0, Math.PI * 2);
      ctx.fillStyle = pal.rimDark;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ex - faceR * 0.04, ey - faceR * 0.03, Math.max(1.0, faceR * 0.045), 0, Math.PI * 2);
      ctx.fillStyle = dir < 0 ? hexToRgba(pal.specCream, 0.78) : hexToRgba(pal.shadowCoolSoft, 0.75);
      ctx.fill();
    }

    // Broad triangular lion nose bridge
    drawRoundedPolygon(ctx, [
      { x: cx - faceR * 0.24, y: cy + faceR * 0.05 },
      { x: cx + faceR * 0.24, y: cy + faceR * 0.05 },
      { x: cx, y: cy + faceR * 0.34 },
    ]);
    ctx.fillStyle = pal.deepBronze;
    ctx.fill();
    ctx.strokeStyle = pal.rimDark;
    ctx.lineWidth = Math.max(1.0, accentLw * 0.7);
    ctx.stroke();

    // Warm nose highlight
    ctx.beginPath();
    ctx.moveTo(cx - faceR * 0.12, cy + faceR * 0.12);
    ctx.lineTo(cx + faceR * 0.06, cy + faceR * 0.12);
    ctx.strokeStyle = hexToRgba(pal.specCream, 0.76);
    ctx.lineWidth = Math.max(1.0, accentLw * 0.85);
    ctx.lineCap = 'round';
    ctx.stroke();

    // Muzzle cheeks clamping the top of the ring
    for (const dir of [-1, 1]) {
      const mx = cx + dir * faceR * 0.28;
      const my = cy + faceR * 0.42;
      ctx.beginPath();
      ctx.arc(mx, my, Math.max(1.6, faceR * 0.28), 0, Math.PI * 2);
      ctx.fillStyle = dir < 0 ? pal.brightGold : pal.midBrass;
      ctx.fill();
      ctx.strokeStyle = pal.rimDark;
      ctx.lineWidth = Math.max(1.0, accentLw * 0.85);
      ctx.stroke();
    }
  }

  // Lower jaw / ring collar clamp (compact brass barrel so lion muzzle reads clearly)
  const collarY = cy + bossR * 0.64;
  const collarW = bossR * 0.28;
  const collarH = bossR * 0.21;
  const collarGrad = ctx.createLinearGradient(cx - collarW, collarY - collarH, cx + collarW, collarY + collarH);
  collarGrad.addColorStop(0.0, pal.brightGold);
  collarGrad.addColorStop(0.5, pal.midBrass);
  collarGrad.addColorStop(1.0, pal.shadowCool);
  ctx.beginPath();
  ctx.ellipse(cx, collarY, collarW, collarH, 0, 0, Math.PI * 2);
  ctx.fillStyle = collarGrad;
  ctx.fill();
  ctx.strokeStyle = pal.rimDark;
  ctx.lineWidth = Math.max(1.0, accentLw * 0.85);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx - collarW * 0.18, collarY - collarH * 0.16, collarW * 0.4, Math.PI * 0.95, Math.PI * 1.65);
  ctx.strokeStyle = hexToRgba(pal.specCream, 0.82);
  ctx.lineWidth = Math.max(1.0, accentLw * 0.65);
  ctx.lineCap = 'round';
  ctx.stroke();
}

function drawHangingRing(ctx, cx, cy, ringR, thick, pal, mainLw, accentLw) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outer dark metallic outline
  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = pal.rimDark;
  ctx.lineWidth = thick + mainLw * 1.25;
  ctx.stroke();

  // Base brass torus body with diagonal warm-to-cool gradient
  const rg = ctx.createLinearGradient(
    cx - ringR,
    cy - ringR,
    cx + ringR,
    cy + ringR
  );
  rg.addColorStop(0.0, pal.specCream);
  rg.addColorStop(0.24, pal.brightGold);
  rg.addColorStop(0.50, pal.warmBrass);
  rg.addColorStop(0.75, pal.shadowCool);
  rg.addColorStop(1.0, pal.deepBronze);

  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = rg;
  ctx.lineWidth = thick;
  ctx.stroke();

  // Cool blue night-sky reflected rim on lower-right outer edge
  ctx.beginPath();
  ctx.arc(cx, cy, ringR + thick * 0.22, Math.PI * 0.04, Math.PI * 0.66);
  ctx.strokeStyle = hexToRgba(pal.shadowCoolSoft, 0.85);
  ctx.lineWidth = Math.max(accentLw, thick * 0.26);
  ctx.stroke();

  // Inner dark shadow groove inside bottom curve of ring
  ctx.beginPath();
  ctx.arc(cx, cy, ringR - thick * 0.24, Math.PI * 0.14, Math.PI * 0.86);
  ctx.strokeStyle = hexToRgba(pal.rimDark, 0.72);
  ctx.lineWidth = Math.max(accentLw, thick * 0.24);
  ctx.stroke();

  // Warm upper-left specular sweep
  ctx.beginPath();
  ctx.arc(cx, cy, ringR - thick * 0.12, Math.PI * 0.82, Math.PI * 1.48);
  ctx.strokeStyle = hexToRgba(pal.specCream, 0.9);
  ctx.lineWidth = Math.max(accentLw, thick * 0.28);
  ctx.stroke();

  // Lower-left secondary warm gleam at the bottom striker curve
  ctx.beginPath();
  ctx.arc(cx, cy, ringR + thick * 0.04, Math.PI * 0.56, Math.PI * 0.78);
  ctx.strokeStyle = hexToRgba(pal.brightGold, 0.82);
  ctx.lineWidth = Math.max(accentLw, thick * 0.22);
  ctx.stroke();

  // Subtle decorative collar bead at the bottom center of the ring
  const beadY = cy + ringR;
  const beadR = Math.max(2.0, thick * 0.68);
  const bg = ctx.createRadialGradient(
    cx - beadR * 0.3,
    beadY - beadR * 0.35,
    beadR * 0.1,
    cx,
    beadY,
    beadR
  );
  bg.addColorStop(0.0, pal.specCream);
  bg.addColorStop(0.32, pal.brightGold);
  bg.addColorStop(0.7, pal.midBrass);
  bg.addColorStop(1.0, pal.shadowCool);

  ctx.beginPath();
  ctx.arc(cx, beadY, beadR, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = pal.rimDark;
  ctx.lineWidth = Math.max(accentLw, mainLw * 0.85);
  ctx.stroke();

  ctx.restore();
}

export function drawDoorBrassKnocker(ctx, anchor, opts = {}) {
  if (!ctx || !anchor) return;

  const x = Number.isFinite(anchor.x) ? anchor.x : 0;
  const y = Number.isFinite(anchor.y) ? anchor.y : 0;
  const size = Math.max(18, Number.isFinite(anchor.size) ? anchor.size : 48);

  const rng = createRng(opts.seed ?? 'hb13-default');
  const isMobile = Boolean(opts.mobile || opts.isMobile || opts.compact);

  // Enforce line-width floor: desktop >= 1.5px, mobile >= 1.25px, secondary >= 1.0px
  const minMainLw = isMobile ? 1.25 : 1.5;
  const mainLw = Math.max(minMainLw, size * (isMobile ? 0.032 : 0.038));
  const accentLw = Math.max(1.0, mainLw * 0.72);

  // Select brass palette deterministically
  const paletteKeys = Object.keys(BRASS_PALETTES);
  const paletteKey = opts.palette && BRASS_PALETTES[opts.palette]
    ? opts.palette
    : paletteKeys[Math.floor(rng() * paletteKeys.length)];
  const pal = BRASS_PALETTES[paletteKey];

  // Style: lion-head boss by default, or clean domed ring boss
  const isRingOnly = opts.style === 'ring' || (opts.style !== 'lion' && rng() < 0.15);

  // Deterministic subtle geometry variations
  const lobes = 8 + Math.floor(rng() * 3) * 2; // 8, 10, or 12
  const rivetCount = 6 + Math.floor(rng() * 2) * 2; // 6 or 8
  const rivetPhase = rng() < 0.5 ? Math.PI / rivetCount : 0;
  const swingTilt = Number.isFinite(opts.tilt) ? opts.tilt : (rng() - 0.5) * 0.09;

  // Proportions derived from anchor.size (centered visually at anchor.x, anchor.y)
  const plateR = size * 0.36;
  const plateCy = y - size * 0.09;
  const bossR = plateR * 0.52;
  const ringR = size * 0.255;
  const ringThick = Math.max(isMobile ? 2.4 : 2.8, size * 0.088);
  const ringCx = x + Math.sin(swingTilt) * ringR * 0.18;
  const ringCy = plateCy + bossR * 0.52 + ringR * 0.78;

  ctx.save();
  try {
    // 1. Soft layered bottom-edge cast shadows (no filter blur)
    drawCastShadows(ctx, x, plateCy, plateR, ringCx, ringCy, ringR, ringThick, pal, swingTilt);

    // 2. Rounded scalloped brass backplate with warm-cool metallic bevel
    drawBackplate(ctx, x, plateCy, plateR, lobes, pal, mainLw, accentLw);

    // 3. Domed rim rivets
    drawRivets(ctx, x, plateCy, plateR, rivetCount, pal, accentLw, rivetPhase);

    // 4. Hanging brass ring (drawn behind the lion jaw clamp so it threads naturally)
    drawHangingRing(ctx, ringCx, ringCy, ringR, ringThick, pal, mainLw, accentLw);

    // 5. Central sculpted lion-head relief (or clean brass dome) gripping the ring collar
    drawLionBoss(ctx, x, plateCy - bossR * 0.02, bossR, pal, mainLw, accentLw, isRingOnly);
  } finally {
    ctx.restore();
  }
}

export default drawDoorBrassKnocker;
