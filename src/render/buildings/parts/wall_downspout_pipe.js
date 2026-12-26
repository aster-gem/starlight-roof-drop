/**
 * HB-33: Corner Vertical Cast-Iron / Verdigris Downspout Pipe, Brackets & Elbow Spout
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 *
 * Draws ONLY:
 *  - Wall-contact stepped shadow behind the pipe assembly
 *  - Top flared rainwater collector hopper / funnel with beaded rim & hollow throat
 *  - Vertical cast-iron / oxidized verdigris pipe barrel with cool-warm cylindrical shading
 *  - Slip-joint collar seams between pipe sections
 *  - Evenly spaced forged metal wrap-around brackets/straps with ear flanges & domed rivets
 *  - Bottom curved elbow outflow spout with flared lip collar & recessed dark bore
 *
 * Strictly excludes any wall surface, masonry, timber post, roof eaves, or snow pile.
 * Zero canvas blur filter usage; all outlines >= 1.5px desktop / >= 1.25px mobile,
 * and zero sub-1.0px detail strokes.
 */

const DEFAULT_PALETTE = {
  // Primary ink outline readable against #0D182E deep blue night sky
  outline: '#070B14',
  // Stepped wall-contact shadow tints (no blur filter)
  shadowOuter: 'rgba(5, 8, 16, 0.24)',
  shadowMid: 'rgba(5, 8, 16, 0.36)',
  shadowCore: 'rgba(4, 6, 12, 0.52)',
  // Cast-iron cylindrical body with cool moonlight (left) and warm amber bounce (right)
  ironEdgeDark: '#0C121D',
  ironDeep: '#151E2D',
  ironMid: '#243344',
  ironCoolDark: '#36506B',
  ironCoolLit: '#6E91B5',
  ironCoolSpec: '#BBD6F0',
  ironCoolPeak: '#E4F1FC',
  ironWarmMid: '#5E4B3B',
  ironWarmLit: '#9D7855',
  ironWarmPeak: '#CAA174',
  // Subtle verdigris / copper-green oxidation patina accents
  verdigrisDark: 'rgba(34, 72, 68, 0.52)',
  verdigrisMid: 'rgba(62, 118, 108, 0.44)',
  verdigrisLit: 'rgba(116, 176, 160, 0.38)',
  // Metal bracket straps (slightly brighter forged slate-steel for figure-ground separation)
  strapDark: '#121925',
  strapMid: '#2A384D',
  strapCool: '#7D9EC2',
  strapSpec: '#CFE2F5',
  strapWarm: '#A37E5A',
  // Rivets & fasteners
  rivetDark: '#171F2E',
  rivetMid: '#4A5F7D',
  rivetLit: '#AEC8E5',
  rivetSpec: '#EDF5FC',
  // Recessed interior cavity of hopper and bottom elbow spout
  cavityDeep: '#05080F',
  cavityMid: '#121B29',
  // Groove / molding seam shadow
  seamDark: 'rgba(8, 12, 20, 0.72)',
  seamLight: 'rgba(176, 206, 234, 0.34)',
};

const VERDIGRIS_OVERRIDE = {
  ironMid: '#243F40',
  ironCoolDark: '#346361',
  ironCoolLit: '#62A39A',
  ironCoolSpec: '#A9DAD1',
  ironCoolPeak: '#DCF4EE',
  verdigrisDark: 'rgba(28, 78, 72, 0.62)',
  verdigrisMid: 'rgba(58, 134, 120, 0.54)',
  verdigrisLit: 'rgba(128, 198, 180, 0.44)',
};

/**
 * Deterministic Mulberry32 PRNG.
 * @param {number} seed
 * @returns {() => number}
 */
function createRng(seed) {
  let a = (seed >>> 0) || 3301;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Rounded rectangle path helper compatible with standard Canvas 2D and PyCairo mocks.
 */
function traceRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Build a horizontal cylindrical cool-warm linear gradient.
 */
function makeCylinderGradient(ctx, xLeft, xRight, yMid, pal, isStrap = false) {
  const grad = ctx.createLinearGradient(xLeft, yMid, xRight, yMid);
  if (isStrap) {
    grad.addColorStop(0.0, pal.ironEdgeDark);
    grad.addColorStop(0.11, pal.strapMid);
    grad.addColorStop(0.24, pal.strapCool);
    grad.addColorStop(0.32, pal.strapSpec);
    grad.addColorStop(0.46, pal.strapMid);
    grad.addColorStop(0.68, pal.strapDark);
    grad.addColorStop(0.84, pal.strapWarm);
    grad.addColorStop(0.94, pal.strapDark);
    grad.addColorStop(1.0, pal.ironEdgeDark);
    return grad;
  }
  grad.addColorStop(0.0, pal.ironEdgeDark);
  grad.addColorStop(0.09, pal.ironCoolDark);
  grad.addColorStop(0.22, pal.ironCoolLit);
  grad.addColorStop(0.29, pal.ironCoolSpec);
  grad.addColorStop(0.38, pal.ironCoolDark);
  grad.addColorStop(0.55, pal.ironMid);
  grad.addColorStop(0.71, pal.ironDeep);
  grad.addColorStop(0.83, pal.ironWarmLit);
  grad.addColorStop(0.90, pal.ironWarmPeak);
  grad.addColorStop(0.96, pal.ironDeep);
  grad.addColorStop(1.0, pal.ironEdgeDark);
  return grad;
}

/**
 * Draw a domed forged iron rivet with dark seat ring and cool specular dot.
 */
function drawRivet(ctx, cx, cy, r, pal, detailLw) {
  const rad = Math.max(1.5, r);
  const lw = Math.max(1.0, detailLw);

  // Dark seat halo
  ctx.beginPath();
  ctx.arc(cx, cy, rad + 0.5, 0, Math.PI * 2);
  ctx.fillStyle = pal.outline;
  ctx.fill();

  // Domed radial body
  const g = ctx.createRadialGradient(
    cx - rad * 0.32,
    cy - rad * 0.32,
    Math.max(0.2, rad * 0.1),
    cx,
    cy,
    rad
  );
  g.addColorStop(0.0, pal.rivetSpec);
  g.addColorStop(0.32, pal.rivetLit);
  g.addColorStop(0.68, pal.rivetMid);
  g.addColorStop(1.0, pal.rivetDark);

  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();

  ctx.lineWidth = lw;
  ctx.strokeStyle = pal.outline;
  ctx.stroke();

  // Crisp highlight dot
  if (rad >= 2.1) {
    ctx.beginPath();
    ctx.arc(cx - rad * 0.28, cy - rad * 0.28, Math.max(0.75, rad * 0.24), 0, Math.PI * 2);
    ctx.fillStyle = pal.rivetSpec;
    ctx.fill();
  }
}

/**
 * Draw deterministic subtle verdigris patina blotches clipped to a barrel rect.
 */
function drawVerdigrisPatina(ctx, xLeft, yTop, w, h, rng, pal) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(xLeft + 1, yTop, Math.max(1, w - 2), h);
  ctx.clip();

  const count = Math.max(4, Math.floor(h / 26));
  for (let i = 0; i < count; i++) {
    const px = xLeft + w * (0.14 + rng() * 0.72);
    const py = yTop + h * (0.04 + rng() * 0.92);
    const rx = Math.max(2.0, w * (0.14 + rng() * 0.24));
    const ry = Math.max(3.5, rx * (1.2 + rng() * 1.4));
    const g = ctx.createRadialGradient(px, py, Math.max(0.5, rx * 0.15), px, py, ry);
    const tone = i % 3 === 0 ? pal.verdigrisLit : i % 2 === 0 ? pal.verdigrisMid : pal.verdigrisDark;
    g.addColorStop(0.0, tone);
    g.addColorStop(1.0, 'rgba(34, 72, 68, 0)');
    ctx.beginPath();
    ctx.ellipse(px, py, rx, ry, (rng() - 0.5) * 0.35, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draw stepped wall-contact shadow silhouette behind the downspout assembly.
 */
function drawContactShadows(ctx, geom, pal) {
  const {
    cx,
    w,
    hw,
    hopperTopY,
    hopperBotY,
    hopperTopW,
    hopperMidW,
    hopperNeckW,
    shaftTopY,
    shaftBotY,
    elbowDir,
    elbowStartY,
    elbowOutX,
    elbowMidY,
    mouthW,
    mouthH,
    strapYs,
    strapH,
    earW,
  } = geom;

  const layers = [
    { dx: Math.max(4.5, w * 0.42), dy: Math.max(3.0, w * 0.24), pad: 2.2, color: pal.shadowOuter },
    { dx: Math.max(3.0, w * 0.26), dy: Math.max(1.8, w * 0.14), pad: 1.0, color: pal.shadowMid },
    { dx: Math.max(1.6, w * 0.13), dy: Math.max(0.9, w * 0.06), pad: 0.0, color: pal.shadowCore },
  ];

  for (const l of layers) {
    ctx.fillStyle = l.color;

    // 1. Vertical barrel shadow strip
    traceRoundedRect(
      ctx,
      cx - hw + l.dx - l.pad * 0.5,
      shaftTopY + l.dy * 0.5,
      w + l.pad,
      Math.max(4, shaftBotY - shaftTopY + 4),
      2
    );
    ctx.fill();

    // 2. Top hopper flared shadow polygon
    ctx.beginPath();
    ctx.moveTo(cx - hopperTopW * 0.5 + l.dx - l.pad, hopperTopY + l.dy);
    ctx.lineTo(cx + hopperTopW * 0.5 + l.dx + l.pad, hopperTopY + l.dy);
    ctx.lineTo(cx + hopperMidW * 0.5 + l.dx + l.pad * 0.7, lerp(hopperTopY, hopperBotY, 0.52) + l.dy);
    ctx.lineTo(cx + hopperNeckW * 0.5 + l.dx + l.pad * 0.5, hopperBotY + l.dy);
    ctx.lineTo(cx - hopperNeckW * 0.5 + l.dx - l.pad * 0.5, hopperBotY + l.dy);
    ctx.lineTo(cx - hopperMidW * 0.5 + l.dx - l.pad * 0.7, lerp(hopperTopY, hopperBotY, 0.52) + l.dy);
    ctx.closePath();
    ctx.fill();

    // 3. Strap bracket shadows
    for (const sy of strapYs) {
      traceRoundedRect(
        ctx,
        cx - hw - earW + l.dx - l.pad * 0.6,
        sy - strapH * 0.5 + l.dy,
        w + earW * 2 + l.pad * 1.2,
        strapH + l.pad * 0.6,
        2
      );
      ctx.fill();
    }

    // 4. Bottom elbow shadow sweep
    const d = elbowDir;
    const outerStartX = cx - d * hw;
    const innerStartX = cx + d * hw;
    const ctrlOuterX = cx - d * hw;
    const ctrlOuterY = elbowMidY + mouthH * 0.45;
    const ctrlInnerX = cx + d * hw;
    const ctrlInnerY = elbowMidY - mouthH * 0.15;
    const endX = elbowOutX + d * (mouthW * 0.25);

    ctx.beginPath();
    ctx.moveTo(innerStartX + l.dx, elbowStartY + l.dy);
    ctx.quadraticCurveTo(ctrlInnerX + l.dx, ctrlInnerY + l.dy, endX + l.dx, elbowMidY - mouthH * 0.46 + l.dy);
    ctx.lineTo(endX + l.dx, elbowMidY + mouthH * 0.48 + l.dy);
    ctx.quadraticCurveTo(ctrlOuterX + l.dx, ctrlOuterY + l.dy, outerStartX + l.dx, elbowStartY + l.dy);
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * Draw the vertical cast-iron pipe barrel with cylindrical cool-warm gradient,
 * vertical seam, verdigris patina, and slip-joint collars.
 */
function drawPipeBarrel(ctx, geom, rng, pal, mainLw, detailLw) {
  const { cx, w, hw, shaftTopY, shaftBotY, jointYs } = geom;
  const h = Math.max(8, shaftBotY - shaftTopY);
  const xLeft = cx - hw;

  // Base cylindrical fill
  ctx.beginPath();
  ctx.rect(xLeft, shaftTopY, w, h);
  ctx.fillStyle = makeCylinderGradient(ctx, xLeft, xLeft + w, shaftTopY + h * 0.5, pal, false);
  ctx.fill();

  // Oxidized verdigris patina patches clipped to barrel
  drawVerdigrisPatina(ctx, xLeft, shaftTopY, w, h, rng, pal);

  // Crisp cool moonlit specular stripe (left ~26%)
  const coolX = xLeft + w * 0.24;
  const coolW = Math.max(1.4, w * 0.13);
  const coolGrad = ctx.createLinearGradient(coolX, 0, coolX + coolW, 0);
  coolGrad.addColorStop(0.0, 'rgba(220, 238, 255, 0)');
  coolGrad.addColorStop(0.45, 'rgba(220, 238, 255, 0.52)');
  coolGrad.addColorStop(1.0, 'rgba(220, 238, 255, 0)');
  ctx.fillStyle = coolGrad;
  ctx.fillRect(coolX, shaftTopY + 1, coolW, Math.max(1, h - 2));

  // Crisp warm amber bounce stripe (right ~85%)
  const warmX = xLeft + w * 0.78;
  const warmW = Math.max(1.4, w * 0.14);
  const warmGrad = ctx.createLinearGradient(warmX, 0, warmX + warmW, 0);
  warmGrad.addColorStop(0.0, 'rgba(218, 174, 120, 0)');
  warmGrad.addColorStop(0.55, 'rgba(218, 174, 120, 0.42)');
  warmGrad.addColorStop(1.0, 'rgba(218, 174, 120, 0)');
  ctx.fillStyle = warmGrad;
  ctx.fillRect(warmX, shaftTopY + 1, warmW, Math.max(1, h - 2));

  // Cast-iron longitudinal molding seam (slightly off-center right)
  const seamX = xLeft + w * 0.62;
  ctx.beginPath();
  ctx.moveTo(seamX, shaftTopY + 2);
  ctx.lineTo(seamX, shaftBotY - 2);
  ctx.lineWidth = Math.max(1.0, detailLw * 0.9);
  ctx.strokeStyle = pal.seamDark;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(seamX + 1.1, shaftTopY + 2);
  ctx.lineTo(seamX + 1.1, shaftBotY - 2);
  ctx.lineWidth = 1.0;
  ctx.strokeStyle = pal.seamLight;
  ctx.stroke();

  // Primary vertical barrel ink outlines
  ctx.beginPath();
  ctx.moveTo(xLeft, shaftTopY);
  ctx.lineTo(xLeft, shaftBotY);
  ctx.moveTo(xLeft + w, shaftTopY);
  ctx.lineTo(xLeft + w, shaftBotY);
  ctx.lineWidth = mainLw;
  ctx.lineCap = 'butt';
  ctx.strokeStyle = pal.outline;
  ctx.stroke();

  // Slip-joint bell collars between pipe sections
  for (const jy of jointYs) {
    const colW = w + Math.max(4.0, w * 0.28);
    const colH = Math.max(5.5, w * 0.42);
    const colX = cx - colW * 0.5;
    const colY = jy - colH * 0.5;

    // Under-collar shadow band on lower pipe
    ctx.fillStyle = 'rgba(6, 10, 18, 0.42)';
    ctx.fillRect(xLeft + mainLw * 0.4, jy + colH * 0.5, Math.max(1, w - mainLw * 0.8), 3.0);

    traceRoundedRect(ctx, colX, colY, colW, colH, 2.0);
    ctx.fillStyle = makeCylinderGradient(ctx, colX, colX + colW, jy, pal, false);
    ctx.fill();
    ctx.lineWidth = mainLw;
    ctx.strokeStyle = pal.outline;
    ctx.stroke();

    // Top cool bead rim highlight
    ctx.beginPath();
    ctx.moveTo(colX + 2.0, colY + 1.5);
    ctx.lineTo(colX + colW * 0.55, colY + 1.5);
    ctx.lineWidth = Math.max(1.0, detailLw);
    ctx.strokeStyle = pal.ironCoolSpec;
    ctx.stroke();
  }
}

/**
 * Draw the flared cast-iron top rainwater hopper / funnel assembly.
 */
function drawTopHopper(ctx, geom, rng, pal, mainLw, detailLw) {
  const {
    cx,
    w,
    hopperTopY,
    hopperBotY,
    hopperTopW,
    hopperMidW,
    hopperNeckW,
  } = geom;

  const h = hopperBotY - hopperTopY;
  const rimH = Math.max(5.5, h * 0.20);
  const apronY = hopperTopY + rimH;
  const bellyY = hopperTopY + h * 0.54;
  const neckY = hopperBotY - Math.max(5.0, h * 0.19);
  const neckH = hopperBotY - neckY;

  // Main flared basin polygon
  ctx.beginPath();
  ctx.moveTo(cx - hopperTopW * 0.48, apronY);
  ctx.lineTo(cx + hopperTopW * 0.48, apronY);
  ctx.lineTo(cx + hopperMidW * 0.5, bellyY);
  ctx.lineTo(cx + hopperNeckW * 0.5, neckY);
  ctx.lineTo(cx - hopperNeckW * 0.5, neckY);
  ctx.lineTo(cx - hopperMidW * 0.5, bellyY);
  ctx.closePath();

  ctx.fillStyle = makeCylinderGradient(ctx, cx - hopperTopW * 0.5, cx + hopperTopW * 0.5, bellyY, pal, false);
  ctx.fill();

  // Clip patina + beveled facets inside hopper basin
  ctx.save();
  ctx.clip();

  // Subtle horizontal step sheen across shoulder transition
  const sheenGrad = ctx.createLinearGradient(0, apronY, 0, neckY);
  sheenGrad.addColorStop(0.0, 'rgba(6, 10, 18, 0.45)');
  sheenGrad.addColorStop(0.16, 'rgba(180, 212, 240, 0.16)');
  sheenGrad.addColorStop(0.55, 'rgba(20, 32, 46, 0.08)');
  sheenGrad.addColorStop(1.0, 'rgba(6, 10, 18, 0.34)');
  ctx.fillStyle = sheenGrad;
  ctx.fillRect(cx - hopperTopW * 0.6, apronY, hopperTopW * 1.2, neckY - apronY);

  // Verdigris oxidation near bottom corners of funnel
  const patCount = 3;
  for (let i = 0; i < patCount; i++) {
    const px = cx + (rng() - 0.5) * hopperMidW * 0.72;
    const py = lerp(apronY, neckY, 0.45 + rng() * 0.45);
    const pr = Math.max(3.0, hopperMidW * 0.16);
    const pg = ctx.createRadialGradient(px, py, 0.5, px, py, pr);
    pg.addColorStop(0, i === 0 ? pal.verdigrisLit : pal.verdigrisMid);
    pg.addColorStop(1, 'rgba(34, 72, 68, 0)');
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fillStyle = pg;
    ctx.fill();
  }

  // Subtle vertical molding ribs on the front apron
  const ribOffsets = [-0.26, 0.0, 0.26];
  for (const ro of ribOffsets) {
    const rxTop = cx + hopperTopW * ro;
    const rxBot = cx + hopperNeckW * ro * 1.05;
    ctx.beginPath();
    ctx.moveTo(rxTop, apronY + 1);
    ctx.lineTo(rxBot, neckY - 1);
    ctx.lineWidth = Math.max(1.0, detailLw);
    ctx.strokeStyle = pal.seamDark;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(rxTop - 1.2, apronY + 1);
    ctx.lineTo(rxBot - 1.2, neckY - 1);
    ctx.lineWidth = 1.0;
    ctx.strokeStyle = ro < 0.1 ? pal.seamLight : 'rgba(202, 161, 116, 0.28)';
    ctx.stroke();
  }

  ctx.restore();

  // Outer basin ink outline
  ctx.beginPath();
  ctx.moveTo(cx - hopperTopW * 0.48, apronY);
  ctx.lineTo(cx + hopperTopW * 0.48, apronY);
  ctx.lineTo(cx + hopperMidW * 0.5, bellyY);
  ctx.lineTo(cx + hopperNeckW * 0.5, neckY);
  ctx.lineTo(cx - hopperNeckW * 0.5, neckY);
  ctx.lineTo(cx - hopperMidW * 0.5, bellyY);
  ctx.closePath();
  ctx.lineWidth = mainLw;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = pal.outline;
  ctx.stroke();

  // Lower hopper neck collar sliding over pipe barrel
  const neckW = hopperNeckW + Math.max(3.5, w * 0.22);
  traceRoundedRect(ctx, cx - neckW * 0.5, neckY, neckW, neckH, 2.0);
  ctx.fillStyle = makeCylinderGradient(ctx, cx - neckW * 0.5, cx + neckW * 0.5, neckY + neckH * 0.5, pal, true);
  ctx.fill();
  ctx.lineWidth = mainLw;
  ctx.strokeStyle = pal.outline;
  ctx.stroke();

  // Top dark hollow recessed throat opening inside rim
  const lipW = hopperTopW + Math.max(4.0, w * 0.24);
  const lipX = cx - lipW * 0.5;
  traceRoundedRect(ctx, lipX, hopperTopY, lipW, rimH, 2.5);
  ctx.fillStyle = makeCylinderGradient(ctx, lipX, lipX + lipW, hopperTopY + rimH * 0.5, pal, true);
  ctx.fill();

  // Dark inner basin mouth strip right along the top edge for depth
  ctx.fillStyle = pal.cavityDeep;
  ctx.fillRect(lipX + 3.0, hopperTopY + 1.2, Math.max(2, lipW - 6.0), Math.max(1.8, rimH * 0.34));

  // Crisp cool highlight ridge along front top rim
  ctx.beginPath();
  ctx.moveTo(lipX + 2.5, hopperTopY + rimH * 0.58);
  ctx.lineTo(lipX + lipW * 0.62, hopperTopY + rimH * 0.58);
  ctx.lineWidth = Math.max(1.1, detailLw);
  ctx.strokeStyle = pal.ironCoolPeak;
  ctx.stroke();

  // Warm right-edge rim catchlight
  ctx.beginPath();
  ctx.moveTo(lipX + lipW * 0.72, hopperTopY + rimH * 0.58);
  ctx.lineTo(lipX + lipW - 2.5, hopperTopY + rimH * 0.58);
  ctx.lineWidth = Math.max(1.0, detailLw);
  ctx.strokeStyle = pal.ironWarmPeak;
  ctx.stroke();

  traceRoundedRect(ctx, lipX, hopperTopY, lipW, rimH, 2.5);
  ctx.lineWidth = mainLw;
  ctx.strokeStyle = pal.outline;
  ctx.stroke();

  // Decorative cast-iron corner rivets on the hopper apron
  const rivetR = clamp(w * 0.11, 1.8, 3.2);
  const rivetY = lerp(apronY, bellyY, 0.48);
  drawRivet(ctx, cx - hopperMidW * 0.34, rivetY, rivetR, pal, detailLw);
  drawRivet(ctx, cx + hopperMidW * 0.34, rivetY, rivetR, pal, detailLw);
}

/**
 * Draw a single forged wrap-around metal bracket strap with mounting ears & domed rivets.
 */
function drawPipeBracket(ctx, geom, sy, pal, mainLw, detailLw) {
  const { cx, w, hw, strapH, earW, earH } = geom;
  const bandW = w + Math.max(4.0, w * 0.24);
  const bandX = cx - bandW * 0.5;
  const bandY = sy - strapH * 0.5;
  const earY = sy - earH * 0.5;
  const rivetR = clamp(w * 0.115, 1.8, 3.4);

  // Subtle drop shadow directly underneath strap onto pipe barrel
  ctx.fillStyle = 'rgba(5, 8, 16, 0.52)';
  ctx.fillRect(cx - hw + 1, bandY + strapH, Math.max(1, w - 2), Math.max(2.5, strapH * 0.38));

  // Left & right mounting ear flanges
  const leftEarX = cx - hw - earW;
  const rightEarX = cx + hw;

  // Left ear (cool lit side)
  traceRoundedRect(ctx, leftEarX, earY, earW + 2.5, earH, 1.8);
  const leftEarGrad = ctx.createLinearGradient(leftEarX, earY, leftEarX, earY + earH);
  leftEarGrad.addColorStop(0.0, pal.strapCool);
  leftEarGrad.addColorStop(0.45, pal.strapMid);
  leftEarGrad.addColorStop(1.0, pal.strapDark);
  ctx.fillStyle = leftEarGrad;
  ctx.fill();
  ctx.lineWidth = mainLw;
  ctx.strokeStyle = pal.outline;
  ctx.stroke();

  // Right ear (warm bounce side)
  traceRoundedRect(ctx, rightEarX - 2.5, earY, earW + 2.5, earH, 1.8);
  const rightEarGrad = ctx.createLinearGradient(rightEarX, earY, rightEarX, earY + earH);
  rightEarGrad.addColorStop(0.0, pal.strapWarm);
  rightEarGrad.addColorStop(0.5, pal.strapDark);
  rightEarGrad.addColorStop(1.0, pal.ironEdgeDark);
  ctx.fillStyle = rightEarGrad;
  ctx.fill();
  ctx.lineWidth = mainLw;
  ctx.strokeStyle = pal.outline;
  ctx.stroke();

  // Wrap-around curved metal strap band
  traceRoundedRect(ctx, bandX, bandY, bandW, strapH, 2.2);
  ctx.fillStyle = makeCylinderGradient(ctx, bandX, bandX + bandW, sy, pal, true);
  ctx.fill();

  // Top cool ridge bevel on the strap
  ctx.beginPath();
  ctx.moveTo(bandX + 2.2, bandY + 1.6);
  ctx.lineTo(bandX + bandW * 0.62, bandY + 1.6);
  ctx.lineWidth = Math.max(1.0, detailLw);
  ctx.strokeStyle = pal.strapSpec;
  ctx.stroke();

  // Subtle bottom shadow bevel on the strap
  ctx.beginPath();
  ctx.moveTo(bandX + 2.2, bandY + strapH - 1.5);
  ctx.lineTo(bandX + bandW - 2.2, bandY + strapH - 1.5);
  ctx.lineWidth = Math.max(1.0, detailLw);
  ctx.strokeStyle = 'rgba(6, 10, 18, 0.68)';
  ctx.stroke();

  traceRoundedRect(ctx, bandX, bandY, bandW, strapH, 2.2);
  ctx.lineWidth = mainLw;
  ctx.strokeStyle = pal.outline;
  ctx.stroke();

  // Domed rivets on mounting ears
  drawRivet(ctx, leftEarX + earW * 0.48, sy, rivetR, pal, detailLw);
  drawRivet(ctx, rightEarX + earW * 0.52, sy, rivetR, pal, detailLw);
}

/**
 * Draw the bottom curved cast-iron elbow outflow spout with flared collar & dark recessed bore.
 */
function drawBottomElbowSpout(ctx, geom, pal, mainLw, detailLw) {
  const {
    cx,
    w,
    hw,
    elbowDir,
    elbowStartY,
    elbowOutX,
    elbowMidY,
    mouthW,
    mouthH,
  } = geom;

  const d = elbowDir;
  const outerStartX = cx - d * hw;
  const innerStartX = cx + d * hw;

  // Quadratic control points forming a solid quarter-turn cast-iron elbow
  const ctrlOuterX = cx - d * hw;
  const ctrlOuterY = elbowMidY + mouthH * 0.50;
  const ctrlInnerX = cx + d * hw;
  const ctrlInnerY = elbowMidY - mouthH * 0.32;

  const endTopY = elbowMidY - mouthH * 0.48;
  const endBotY = elbowMidY + mouthH * 0.48;

  // 1. Elbow tubular body fill
  ctx.beginPath();
  ctx.moveTo(innerStartX, elbowStartY);
  ctx.quadraticCurveTo(ctrlInnerX, ctrlInnerY, elbowOutX, endTopY);
  ctx.lineTo(elbowOutX, endBotY);
  ctx.quadraticCurveTo(ctrlOuterX, ctrlOuterY, outerStartX, elbowStartY);
  ctx.closePath();

  // Diagonal cylindrical shading (cool upper shoulder, warm lower belly)
  const elbowGrad = ctx.createLinearGradient(
    cx - d * hw * 0.4,
    elbowStartY,
    elbowOutX - d * 2,
    endBotY
  );
  elbowGrad.addColorStop(0.0, pal.ironCoolDark);
  elbowGrad.addColorStop(0.24, pal.ironCoolLit);
  elbowGrad.addColorStop(0.36, pal.ironCoolSpec);
  elbowGrad.addColorStop(0.58, pal.ironMid);
  elbowGrad.addColorStop(0.76, pal.ironDeep);
  elbowGrad.addColorStop(0.89, pal.ironWarmLit);
  elbowGrad.addColorStop(0.96, pal.ironWarmPeak);
  elbowGrad.addColorStop(1.0, pal.ironEdgeDark);

  ctx.fillStyle = elbowGrad;
  ctx.fill();

  // Clipped bend highlights & molded cast-iron elbow ribs
  ctx.save();
  ctx.clip();

  // Crisp cool shoulder specular arc along outer bend
  ctx.beginPath();
  ctx.moveTo(outerStartX + d * (w * 0.22), elbowStartY + 1);
  ctx.quadraticCurveTo(
    ctrlOuterX + d * (w * 0.28),
    ctrlOuterY - mouthH * 0.24,
    elbowOutX,
    elbowMidY - mouthH * 0.08
  );
  ctx.lineWidth = Math.max(1.8, w * 0.16);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(218, 236, 255, 0.48)';
  ctx.stroke();

  // Warm ground-bounce under-curve highlight
  ctx.beginPath();
  ctx.moveTo(outerStartX + d * (w * 0.06), elbowStartY + mouthH * 0.4);
  ctx.quadraticCurveTo(
    ctrlOuterX + d * (w * 0.12),
    ctrlOuterY - mouthH * 0.06,
    elbowOutX,
    elbowMidY + mouthH * 0.36
  );
  ctx.lineWidth = Math.max(1.5, w * 0.12);
  ctx.strokeStyle = 'rgba(208, 166, 114, 0.46)';
  ctx.stroke();

  // Molded radial joint creases along the bend for 3D solidity
  const ribTs = [0.32, 0.64];
  for (const t of ribTs) {
    const u = 1 - t;
    const ox = u * u * outerStartX + 2 * u * t * ctrlOuterX + t * t * elbowOutX;
    const oy = u * u * elbowStartY + 2 * u * t * ctrlOuterY + t * t * endBotY;
    const ix = u * u * innerStartX + 2 * u * t * ctrlInnerX + t * t * elbowOutX;
    const iy = u * u * elbowStartY + 2 * u * t * ctrlInnerY + t * t * endTopY;

    ctx.beginPath();
    ctx.moveTo(ix, iy);
    ctx.lineTo(ox, oy);
    ctx.lineWidth = Math.max(1.0, detailLw);
    ctx.strokeStyle = pal.seamDark;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(ix + d * 1.1, iy + 0.8);
    ctx.lineTo(ox + d * 1.1, oy + 0.8);
    ctx.lineWidth = 1.0;
    ctx.strokeStyle = pal.seamLight;
    ctx.stroke();
  }

  ctx.restore();

  // Primary elbow ink outline
  ctx.beginPath();
  ctx.moveTo(innerStartX, elbowStartY);
  ctx.quadraticCurveTo(ctrlInnerX, ctrlInnerY, elbowOutX, endTopY);
  ctx.lineTo(elbowOutX, endBotY);
  ctx.quadraticCurveTo(ctrlOuterX, ctrlOuterY, outerStartX, elbowStartY);
  ctx.closePath();
  ctx.lineWidth = mainLw;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = pal.outline;
  ctx.stroke();

  // 2. Upper elbow socket collar connecting smoothly to vertical barrel
  const socW = w + Math.max(4.5, w * 0.30);
  const socH = Math.max(6.0, w * 0.44);
  traceRoundedRect(ctx, cx - socW * 0.5, elbowStartY - socH * 0.55, socW, socH, 2.0);
  ctx.fillStyle = makeCylinderGradient(ctx, cx - socW * 0.5, cx + socW * 0.5, elbowStartY, pal, true);
  ctx.fill();
  ctx.lineWidth = mainLw;
  ctx.strokeStyle = pal.outline;
  ctx.stroke();

  // Top highlight ridge on socket collar
  ctx.beginPath();
  ctx.moveTo(cx - socW * 0.46, elbowStartY - socH * 0.55 + 1.5);
  ctx.lineTo(cx + socW * 0.14, elbowStartY - socH * 0.55 + 1.5);
  ctx.lineWidth = Math.max(1.0, detailLw);
  ctx.strokeStyle = pal.strapSpec;
  ctx.stroke();

  // 3. Flared outflow lip ring & dark recessed bore opening
  const lipRX = Math.max(3.8, mouthW * 0.56);
  const lipRY = Math.max(6.5, mouthH * 0.58);
  const lipX = elbowOutX;
  const lipY = elbowMidY;

  const lipGrad = ctx.createLinearGradient(lipX, lipY - lipRY, lipX, lipY + lipRY);
  lipGrad.addColorStop(0.0, pal.ironCoolPeak);
  lipGrad.addColorStop(0.26, pal.ironCoolLit);
  lipGrad.addColorStop(0.55, pal.ironMid);
  lipGrad.addColorStop(0.84, pal.ironWarmLit);
  lipGrad.addColorStop(1.0, pal.ironEdgeDark);

  ctx.beginPath();
  ctx.ellipse(lipX, lipY, lipRX, lipRY, 0, 0, Math.PI * 2);
  ctx.fillStyle = lipGrad;
  ctx.fill();
  ctx.lineWidth = mainLw;
  ctx.strokeStyle = pal.outline;
  ctx.stroke();

  // Dark inner bore cavity showing hollow spout opening
  const boreRX = Math.max(2.0, lipRX * 0.62);
  const boreRY = Math.max(4.0, lipRY * 0.72);
  const boreX = lipX + d * (lipRX * 0.14);
  const boreGrad = ctx.createRadialGradient(boreX - d * boreRX * 0.2, lipY - boreRY * 0.15, 0.5, boreX, lipY, boreRY);
  boreGrad.addColorStop(0.0, pal.cavityMid);
  boreGrad.addColorStop(0.55, pal.cavityDeep);
  boreGrad.addColorStop(1.0, '#020408');

  ctx.beginPath();
  ctx.ellipse(boreX, lipY, boreRX, boreRY, 0, 0, Math.PI * 2);
  ctx.fillStyle = boreGrad;
  ctx.fill();
  ctx.lineWidth = Math.max(1.0, detailLw);
  ctx.strokeStyle = pal.ironEdgeDark;
  ctx.stroke();
}

/**
 * Compute evenly spaced bracket Y positions along the vertical barrel.
 */
function computeStrapYs(shaftTopY, shaftBotY, strapH, requestedCount) {
  const usableTop = shaftTopY + Math.max(14, strapH * 1.6);
  const usableBot = shaftBotY - Math.max(14, strapH * 1.6);
  const span = usableBot - usableTop;
  if (span <= 8) {
    return [(shaftTopY + shaftBotY) * 0.5];
  }
  const autoCount = clamp(Math.round(span / 48) + 1, 2, 6);
  const count = Number.isFinite(requestedCount) ? clamp(Math.round(requestedCount), 2, 8) : autoCount;
  const ys = [];
  for (let i = 0; i < count; i++) {
    ys.push(lerp(usableTop, usableBot, count === 1 ? 0.5 : i / (count - 1)));
  }
  return ys;
}

/**
 * Draw a corner vertical cast-iron / verdigris downspout pipe assembly.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, topY: number, bottomY: number, width: number }} pipeSpec
 * @param {object} [opts]
 * @param {number} [opts.seed=3301] Deterministic PRNG seed
 * @param {boolean} [opts.isMobile=false] Use mobile >= 1.25px main outline floor
 * @param {number} [opts.elbowDir=1] Elbow outflow direction (1 = right, -1 = left)
 * @param {string} [opts.material='castIron'] 'castIron' | 'verdigris'
 * @param {number} [opts.strapCount] Optional override for number of metal brackets
 * @param {object} [opts.palette] Optional color overrides
 */
export function drawWallDownspoutPipe(ctx, pipeSpec, opts = {}) {
  if (!ctx || !pipeSpec) return;

  const x = Number(pipeSpec.x);
  const topY = Number(pipeSpec.topY);
  const bottomY = Number(pipeSpec.bottomY);
  const width = Number(pipeSpec.width);
  if (!Number.isFinite(x) || !Number.isFinite(topY) || !Number.isFinite(bottomY) || !Number.isFinite(width) || bottomY <= topY || width <= 0) return;

  const totalH = Math.max(48, bottomY - topY);
  const w = Math.max(8, width);
  const hw = w * 0.5;
  const isMobile = Boolean(opts.isMobile);
  const mainLw = isMobile ? Math.max(1.25, opts.lineWidth ?? 1.35) : Math.max(1.5, opts.lineWidth ?? 1.75);
  const detailLw = Math.max(1.0, mainLw * 0.68);
  const elbowDir = opts.elbowDir === -1 ? -1 : 1;

  const basePal = opts.material === 'verdigris'
    ? { ...DEFAULT_PALETTE, ...VERDIGRIS_OVERRIDE }
    : { ...DEFAULT_PALETTE };
  const pal = opts.palette ? { ...basePal, ...opts.palette } : basePal;
  const rng = createRng(opts.seed ?? 3301);

  // Derived vertical & horizontal proportions
  const hopperH = clamp(w * 1.85, 22, Math.min(46, totalH * 0.28));
  const hopperTopY = topY;
  const hopperBotY = topY + hopperH;
  const hopperTopW = w * 2.25;
  const hopperMidW = w * 1.85;
  const hopperNeckW = w * 1.18;

  const elbowH = clamp(w * 1.65, 20, Math.min(42, totalH * 0.26));
  const elbowStartY = bottomY - elbowH;
  const elbowMidY = bottomY - w * 0.56;
  const elbowOutX = x + elbowDir * clamp(w * 1.48, 18, 42);
  const mouthW = w * 0.62;
  const mouthH = w * 1.06;

  const shaftTopY = hopperBotY - 2;
  const shaftBotY = elbowStartY + 2;

  const strapH = clamp(w * 0.48, 7.0, 12.0);
  const earW = clamp(w * 0.52, 7.5, 13.5);
  const earH = clamp(strapH * 1.12, 8.0, 14.0);
  const strapYs = computeStrapYs(shaftTopY, shaftBotY, strapH, opts.strapCount);

  // Optional slip-joint bell collar(s) placed cleanly away from bracket straps
  const jointYs = [];
  const shaftSpan = shaftBotY - shaftTopY;
  if (shaftSpan > 85) {
    const midY = (shaftTopY + shaftBotY) * 0.5;
    const tooClose = strapYs.some((sy) => Math.abs(sy - midY) < strapH * 1.6);
    if (!tooClose) jointYs.push(midY);
    else if (shaftSpan > 110) jointYs.push(lerp(strapYs[0], strapYs[1] ?? shaftBotY, 0.5));
  }

  const geom = {
    cx: x,
    w,
    hw,
    hopperTopY,
    hopperBotY,
    hopperTopW,
    hopperMidW,
    hopperNeckW,
    shaftTopY,
    shaftBotY,
    elbowDir,
    elbowStartY,
    elbowOutX,
    elbowMidY,
    mouthW,
    mouthH,
    strapYs,
    strapH,
    earW,
    earH,
    jointYs,
  };

  ctx.save();
  try {
    // Pass 1: Stepped wall-contact shadow silhouette (no blur filter)
    drawContactShadows(ctx, geom, pal);

    // Pass 2: Vertical cast-iron / verdigris pipe barrel & slip-joint collars
    drawPipeBarrel(ctx, geom, rng, pal, mainLw, detailLw);

    // Pass 3: Bottom curved elbow outflow spout & dark recessed bore
    drawBottomElbowSpout(ctx, geom, pal, mainLw, detailLw);

    // Pass 4: Top flared rainwater collector hopper / funnel
    drawTopHopper(ctx, geom, rng, pal, mainLw, detailLw);

    // Pass 5: Evenly spaced forged metal wrap-around brackets with domed rivets
    for (const sy of strapYs) {
      drawPipeBracket(ctx, geom, sy, pal, mainLw, detailLw);
    }
  } finally {
    ctx.restore();
  }
}

export default drawWallDownspoutPipe;
