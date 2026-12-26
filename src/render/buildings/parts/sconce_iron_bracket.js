/**
 * HB-15: Wrought-Iron Wall Sconce Bracket & Open Lantern Frame Skeleton
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 * Draws ONLY the forged-iron mounting backplate, curved scrollwork arm,
 * suspension loop, hexagonal/square lantern hood cap, open wireframe cage ribs,
 * and bottom tapered cone pendant finial (with rivets and cool metallic ridges).
 * Strictly excludes any glass pane fill, wick, flame, or light halo.
 * Zero canvas blur filter usage (pure layered geometry, gradients, and crisp strokes).
 */

const DEFAULT_PALETTE = {
  // Deep forged iron base tones calibrated to read cleanly against #0D182E night sky
  ironDeep: '#121824',
  ironDark: '#1C2536',
  ironMid: '#2D3A52',
  ironLit: '#465878',
  ironHighlight: '#7E97BA',
  ironRidge: '#B2C8E4',
  ironSpecular: '#DCE9F8',
  // Outline & recessed seam tones
  outline: '#080C14',
  backRib: '#192131',
  backRibLit: '#32415C',
  groove: '#0E131E',
  // Rivets & collar fasteners
  rivetBase: '#212B3E',
  rivetMid: '#4C6082',
  rivetLit: '#A9C2E2',
  rivetSpec: '#E8F2FC',
  // Subtle metallic bevel accents
  bevelDark: '#0F1521',
  bevelCool: '#6B85AA',
  contactTint: 'rgba(6, 10, 18, 0.55)',
};

/**
 * Deterministic Mulberry32 PRNG.
 * @param {number} seed
 * @returns {() => number}
 */
function createRng(seed) {
  let a = (seed >>> 0) || 1501;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Clamp a numeric value to [min, max].
 */
function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Evaluate a cubic Bezier curve at parameter t in [0, 1].
 */
function cubicPt(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}


/**
 * Draw a forged domed iron rivet with dark base collar and cool specular glint.
 */
function drawRivet(ctx, x, y, r, pal, minDetailLw) {
  const rad = Math.max(1.2, r);
  // Subtle dark seat outline
  ctx.beginPath();
  ctx.arc(x, y, rad + 0.5, 0, Math.PI * 2);
  ctx.fillStyle = pal.outline;
  ctx.fill();

  // Domed radial body
  const grad = ctx.createRadialGradient(
    x - rad * 0.35,
    y - rad * 0.35,
    rad * 0.1,
    x,
    y,
    rad
  );
  grad.addColorStop(0, pal.rivetLit);
  grad.addColorStop(0.45, pal.rivetMid);
  grad.addColorStop(1, pal.rivetBase);

  ctx.beginPath();
  ctx.arc(x, y, rad, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.lineWidth = Math.max(1.0, minDetailLw);
  ctx.strokeStyle = pal.outline;
  ctx.stroke();

  // Crisp cool specular dot (skip only if rivet is tiny)
  if (rad >= 1.8) {
    ctx.beginPath();
    ctx.arc(x - rad * 0.3, y - rad * 0.3, Math.max(0.6, rad * 0.28), 0, Math.PI * 2);
    ctx.fillStyle = pal.rivetSpec;
    ctx.fill();
  }
}

/**
 * Draw a forged ribbon bar along a cubic Bezier path with dark outline,
 * metallic iron core, and crisp cool upper bevel highlight ridge.
 */
function strokeForgedCurve(ctx, p0, p1, p2, p3, width, pal, minMainLw, minDetailLw, ridgeOffsetY = -1) {
  const outerW = Math.max(minMainLw + 2.0, width + minMainLw * 1.45);
  const coreW = Math.max(minMainLw, width);
  const ridgeW = Math.max(1.0, Math.min(minDetailLw * 1.15, width * 0.34));

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. Dark forged outer silhouette outline
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
  ctx.lineWidth = outerW;
  ctx.strokeStyle = pal.outline;
  ctx.stroke();

  // 2. Iron mid body
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
  ctx.lineWidth = coreW;
  ctx.strokeStyle = pal.ironMid;
  ctx.stroke();

  // 3. Lower-right deep edge tone for rounded bar depth
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y - ridgeOffsetY * 0.85);
  ctx.bezierCurveTo(
    p1.x,
    p1.y - ridgeOffsetY * 0.85,
    p2.x,
    p2.y - ridgeOffsetY * 0.85,
    p3.x,
    p3.y - ridgeOffsetY * 0.85
  );
  ctx.lineWidth = Math.max(1.0, width * 0.36);
  ctx.strokeStyle = pal.ironDark;
  ctx.stroke();

  // 4. Cool bright metallic light-facing ridge
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y + ridgeOffsetY * 0.85);
  ctx.bezierCurveTo(
    p1.x,
    p1.y + ridgeOffsetY * 0.85,
    p2.x,
    p2.y + ridgeOffsetY * 0.85,
    p3.x,
    p3.y + ridgeOffsetY * 0.85
  );
  ctx.lineWidth = ridgeW;
  ctx.strokeStyle = pal.ironRidge;
  ctx.stroke();
}

/**
 * Draw a tight spiral scroll volute tip (forged iron curl).
 */
function drawScrollVolute(ctx, cx, cy, startR, turns, startAngle, dir, barW, pal, minMainLw, minDetailLw) {
  const steps = 20;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = startAngle + dir * t * Math.PI * 2 * turns;
    const r = startR * (1 - 0.68 * t);
    pts.push({ x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r });
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outline pass
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.lineWidth = Math.max(minMainLw + 1.8, barW + minMainLw * 1.35);
  ctx.strokeStyle = pal.outline;
  ctx.stroke();

  // Iron body pass
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.lineWidth = Math.max(minMainLw, barW);
  ctx.strokeStyle = pal.ironMid;
  ctx.stroke();

  // Cool highlight ridge on outer first half of curl
  const half = Math.ceil(pts.length * 0.72);
  ctx.beginPath();
  ctx.moveTo(pts[0].x - 0.4, pts[0].y - 0.55);
  for (let i = 1; i < half; i++) ctx.lineTo(pts[i].x - 0.4, pts[i].y - 0.55);
  ctx.lineWidth = Math.max(1.0, minDetailLw * 0.95);
  ctx.strokeStyle = pal.ironHighlight;
  ctx.stroke();

  // Forged center eye bead
  drawRivet(ctx, cx, cy, Math.max(1.3, barW * 0.44), pal, minDetailLw);
}

/**
 * Build polygon helper for faceted lantern parts.
 */
function fillStrokedPoly(ctx, pts, fill, stroke, lineWidth) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke && lineWidth > 0) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

/**
 * Draw a crisp highlight edge segment.
 */
function strokeEdge(ctx, x1, y1, x2, y2, color, width) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.0, width);
  ctx.lineCap = 'round';
  ctx.stroke();
}

/**
 * Draw HB-15 wrought-iron wall sconce bracket & open lantern frame skeleton.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x?: number, y?: number, size?: number }} anchor
 * @param {{
 *   seed?: number,
 *   isMobile?: boolean,
 *   mobile?: boolean,
 *   variant?: 'hex' | 'square',
 *   side?: 1 | -1,
 *   scale?: number,
 *   lineWidth?: number,
 *   palette?: Partial<typeof DEFAULT_PALETTE>
 * }} [opts]
 * @returns {{
 *   variant: 'hex' | 'square',
 *   side: 1 | -1,
 *   seed: number,
 *   mainLineWidth: number,
 *   bounds: { x: number, y: number, w: number, h: number },
 *   lanternCenter: { x: number, y: number }
 * }}
 */
export function drawSconceIronBracket(ctx, anchor = {}, opts = {}) {
  const ax = Number.isFinite(anchor.x) ? anchor.x : 0;
  const ay = Number.isFinite(anchor.y) ? anchor.y : 0;
  const rawSize = Number.isFinite(anchor.size) ? anchor.size : 100;
  const scaleMul = Number.isFinite(opts.scale) && opts.scale > 0 ? opts.scale : 1;
  const S = Math.max(24, rawSize * scaleMul);

  const seed = Number.isFinite(opts.seed) ? Math.floor(opts.seed) : 1501;
  const rng = createRng(seed);

  const isMobile = Boolean(opts.isMobile || opts.mobile);
  const minMainLw = isMobile ? 1.25 : 1.5;
  const minDetailLw = 1.0; // Strictly prohibit < 1.0px noise strokes

  const mainLw = Number.isFinite(opts.lineWidth)
    ? Math.max(minMainLw, opts.lineWidth)
    : Math.max(minMainLw, clamp(S * 0.017, minMainLw, 3.0));
  const detailLw = Math.max(minDetailLw, mainLw * 0.68);

  const pal = opts.palette ? { ...DEFAULT_PALETTE, ...opts.palette } : DEFAULT_PALETTE;
  const side = opts.side === -1 ? -1 : 1;
  const variant =
    opts.variant === 'square' || opts.variant === 'hex'
      ? opts.variant
      : rng() < 0.38
        ? 'square'
        : 'hex';

  // Subtle deterministic forge variations
  const armDropJitter = (rng() - 0.5) * 0.025 * S;
  const scrollScale = 0.94 + rng() * 0.14;
  const finialRatio = 0.96 + rng() * 0.10;

  // Normalized structural anchors in local un-flipped coords (backplate on left, lantern on right)
  const plateX = -0.34 * S;
  const plateW = 0.125 * S;
  const plateTop = -0.35 * S;
  const plateBot = 0.25 * S;
  const plateMidY = (plateTop + plateBot) * 0.5;

  const lanternX = 0.14 * S;
  const armStartY = -0.225 * S;
  const armTipX = lanternX;
  const armTipY = -0.295 * S + armDropJitter * 0.35;

  const roofApexY = -0.185 * S;
  const roofEaveY = -0.065 * S;
  const roofHalfW = (variant === 'hex' ? 0.195 : 0.18) * S;

  const cageTopY = -0.045 * S;
  const cageBotY = 0.205 * S;
  const cageTopHalfW = roofHalfW * 0.78;
  const cageBotHalfW = roofHalfW * 0.56;

  const basinBotY = 0.285 * S;
  const basinBotHalfW = roofHalfW * 0.22;
  const pendantTipY = (0.435 * finialRatio) * S;

  ctx.save();
  try {
    ctx.translate(ax, ay);
    if (side === -1) {
      ctx.scale(-1, 1);
    }

    // -----------------------------------------------------------------------
    // 1. WALL MOUNTING BACKPLATE (forged escutcheon shield)
    // -----------------------------------------------------------------------
    const pL = plateX - plateW * 0.5;
    const pR = plateX + plateW * 0.5;
    const pPeak = plateTop - 0.055 * S;
    const pFoot = plateBot + 0.055 * S;

    const backplatePath = () => {
      ctx.beginPath();
      ctx.moveTo(plateX, pPeak);
      ctx.quadraticCurveTo(pR + 0.015 * S, plateTop + 0.015 * S, pR, plateTop + 0.08 * S);
      // Slight sculpted waist near middle
      ctx.lineTo(pR - 0.008 * S, plateMidY - 0.06 * S);
      ctx.quadraticCurveTo(pR + 0.016 * S, plateMidY, pR - 0.008 * S, plateMidY + 0.06 * S);
      ctx.lineTo(pR, plateBot - 0.08 * S);
      ctx.quadraticCurveTo(pR + 0.015 * S, plateBot - 0.015 * S, plateX, pFoot);
      ctx.quadraticCurveTo(pL - 0.015 * S, plateBot - 0.015 * S, pL, plateBot - 0.08 * S);
      ctx.lineTo(pL + 0.008 * S, plateMidY + 0.06 * S);
      ctx.quadraticCurveTo(pL - 0.016 * S, plateMidY, pL + 0.008 * S, plateMidY - 0.06 * S);
      ctx.lineTo(pL, plateTop + 0.08 * S);
      ctx.quadraticCurveTo(pL - 0.015 * S, plateTop + 0.015 * S, plateX, pPeak);
      ctx.closePath();
    };

    // Main metallic gradient (left-lit cool iron -> right dark edge)
    const plateGrad = ctx.createLinearGradient(pL, plateTop, pR, plateBot);
    plateGrad.addColorStop(0, pal.ironLit);
    plateGrad.addColorStop(0.28, pal.ironMid);
    plateGrad.addColorStop(0.75, pal.ironDark);
    plateGrad.addColorStop(1, pal.ironDeep);

    backplatePath();
    ctx.fillStyle = plateGrad;
    ctx.fill();
    ctx.lineWidth = mainLw * 1.1;
    ctx.strokeStyle = pal.outline;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Inner recessed bevel frame on backplate
    const inPad = Math.max(2.5, plateW * 0.2);
    ctx.beginPath();
    ctx.moveTo(plateX, pPeak + inPad * 1.25);
    ctx.lineTo(pR - inPad, plateTop + 0.085 * S);
    ctx.lineTo(pR - inPad, plateBot - 0.085 * S);
    ctx.lineTo(plateX, pFoot - inPad * 1.25);
    ctx.lineTo(pL + inPad, plateBot - 0.085 * S);
    ctx.lineTo(pL + inPad, plateTop + 0.085 * S);
    ctx.closePath();
    ctx.fillStyle = pal.ironDark;
    ctx.fill();
    ctx.lineWidth = Math.max(1.0, detailLw * 0.9);
    ctx.strokeStyle = pal.groove;
    ctx.stroke();

    // Cool bright left-facing bevel edge ridge on backplate
    ctx.beginPath();
    ctx.moveTo(plateX - 0.5, pPeak + 1.5);
    ctx.quadraticCurveTo(pL - 0.008 * S, plateTop + 0.02 * S, pL + 1.0, plateTop + 0.085 * S);
    ctx.lineTo(pL + 0.012 * S, plateMidY - 0.055 * S);
    ctx.lineTo(pL + 1.0, plateBot - 0.085 * S);
    ctx.strokeStyle = pal.ironRidge;
    ctx.lineWidth = Math.max(1.0, detailLw * 0.95);
    ctx.lineCap = 'round';
    ctx.stroke();

    // Vertical center ridge accent inside plate
    strokeEdge(ctx, plateX - 0.008 * S, plateTop + 0.095 * S, plateX - 0.008 * S, plateBot - 0.095 * S, pal.bevelCool, detailLw * 0.85);

    // Mounting forged collar lugs where main arm & brace attach
    const lugW = 0.052 * S;
    const drawLug = (ly, lh) => {
      const lx = pR - 0.018 * S;
      const g = ctx.createLinearGradient(lx, ly - lh * 0.5, lx, ly + lh * 0.5);
      g.addColorStop(0, pal.ironHighlight);
      g.addColorStop(0.35, pal.ironMid);
      g.addColorStop(1, pal.ironDeep);
      ctx.beginPath();
      ctx.roundRect(lx, ly - lh * 0.5, lugW, lh, Math.max(1.5, lh * 0.18));
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = Math.max(1.0, mainLw * 0.9);
      ctx.strokeStyle = pal.outline;
      ctx.stroke();
    };
    drawLug(armStartY, 0.068 * S);
    drawLug(plateBot - 0.135 * S, 0.058 * S);

    // Rivets on backplate (top, bottom, and optional subtle mid-flank)
    const rivetR = clamp(S * 0.021, 1.8, 5.2);
    drawRivet(ctx, plateX, plateTop + 0.032 * S, rivetR, pal, detailLw);
    drawRivet(ctx, plateX, plateBot - 0.032 * S, rivetR, pal, detailLw);
    drawRivet(ctx, plateX, plateMidY - 0.02 * S, rivetR * 0.82, pal, detailLw);

    // -----------------------------------------------------------------------
    // 2. CURVED SCROLLWORK BRACKET ARM
    // -----------------------------------------------------------------------
    const barW = Math.max(minMainLw * 1.45, 0.034 * S);
    const subBarW = Math.max(minMainLw * 1.15, 0.024 * S);

    // Main upper arm control points (shared so brace & volutes weld flush)
    const armP0 = { x: pR + 0.018 * S, y: armStartY };
    const armP1 = { x: -0.11 * S, y: armStartY - 0.155 * S };
    const armP2 = { x: 0.02 * S, y: armTipY - 0.095 * S };
    const armP3 = { x: armTipX, y: armTipY };
    const joinPt = cubicPt(armP0, armP1, armP2, armP3, 0.56);
    const upperScrollAnchor = cubicPt(armP0, armP1, armP2, armP3, 0.30);

    // 2a. Lower sweeping S-scroll support brace welding directly into main arch
    strokeForgedCurve(
      ctx,
      { x: pR + 0.012 * S, y: plateBot - 0.135 * S },
      { x: -0.07 * S, y: plateBot - 0.16 * S },
      { x: -0.055 * S, y: armStartY + 0.02 * S },
      { x: joinPt.x, y: joinPt.y + 0.004 * S },
      subBarW,
      pal,
      minMainLw,
      detailLw,
      -0.8
    );

    // Decorative inner lower scroll curl hugging backplate & brace
    drawScrollVolute(
      ctx,
      -0.145 * S,
      plateBot - 0.215 * S,
      0.062 * S * scrollScale,
      1.15,
      Math.PI * 0.72,
      -1,
      subBarW * 0.82,
      pal,
      minMainLw,
      detailLw
    );

    // 2b. Main upper sweeping arm from backplate socket to lantern hanging point
    strokeForgedCurve(
      ctx,
      armP0,
      armP1,
      armP2,
      armP3,
      barW,
      pal,
      minMainLw,
      detailLw,
      -1.05
    );

    // Upper inner counter-scroll volute anchored flush beneath the main arch
    const upperR = 0.056 * S * scrollScale;
    drawScrollVolute(
      ctx,
      upperScrollAnchor.x + 0.008 * S,
      upperScrollAnchor.y + upperR * 1.02,
      upperR,
      1.18,
      -Math.PI * 0.55,
      1,
      subBarW * 0.8,
      pal,
      minMainLw,
      detailLw
    );

    // Forged collar band clasping the exact arch-to-brace junction
    const claspX = joinPt.x;
    const claspY = joinPt.y;
    ctx.save();
    ctx.translate(claspX, claspY);
    ctx.rotate(0.08);
    ctx.beginPath();
    ctx.roundRect(-0.026 * S, -0.024 * S, 0.052 * S, 0.048 * S, 2.5);
    ctx.fillStyle = pal.ironMid;
    ctx.fill();
    ctx.lineWidth = Math.max(1.0, detailLw);
    ctx.strokeStyle = pal.outline;
    ctx.stroke();
    strokeEdge(ctx, -0.02 * S, -0.017 * S, 0.02 * S, -0.017 * S, pal.ironRidge, detailLw * 0.85);
    drawRivet(ctx, 0, 0, rivetR * 0.62, pal, detailLw);
    ctx.restore();

    // Small decorative tip curl protruding slightly past the hanging hook
    drawScrollVolute(
      ctx,
      armTipX + 0.045 * S,
      armTipY + 0.018 * S,
      0.036 * S * scrollScale,
      0.95,
      Math.PI * 1.15,
      1,
      subBarW * 0.72,
      pal,
      minMainLw,
      detailLw
    );

    // -----------------------------------------------------------------------
    // 3. SUSPENSION EYELET, HANGING RING & FINIAL HOOK
    // -----------------------------------------------------------------------
    // Arm eyelet boss
    const eyeY = armTipY + 0.012 * S;
    drawRivet(ctx, armTipX, eyeY, clamp(S * 0.022, 2.0, 5.2), pal, detailLw);

    // Interlocking suspension bail ring
    const ringR = 0.03 * S;
    const ringCY = eyeY + 0.034 * S;
    ctx.beginPath();
    ctx.arc(armTipX, ringCY, ringR, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(minMainLw + 1.6, 0.024 * S);
    ctx.strokeStyle = pal.outline;
    ctx.stroke();
    ctx.lineWidth = Math.max(minMainLw, 0.012 * S);
    ctx.strokeStyle = pal.ironMid;
    ctx.stroke();
    // Cool highlight arc on left top quadrant of bail ring
    ctx.beginPath();
    ctx.arc(armTipX, ringCY, ringR - 0.5, Math.PI * 0.88, Math.PI * 1.58);
    ctx.lineWidth = Math.max(1.0, detailLw * 0.85);
    ctx.strokeStyle = pal.ironRidge;
    ctx.stroke();

    // -----------------------------------------------------------------------
    // 4. OPEN LANTERN CAGE — BACK RIBS (drawn behind roof overhang & front ribs)
    // -----------------------------------------------------------------------
    const getRingXs = (hw) => {
      if (variant === 'square') {
        // 4-corner orthographic-3/4 silhouette: outer left, back-left, back-right, outer right
        return {
          outerL: lanternX - hw,
          frontL: lanternX - hw * 0.42,
          frontR: lanternX + hw * 0.42,
          outerR: lanternX + hw,
          backL: lanternX - hw * 0.52,
          backR: lanternX + hw * 0.52,
        };
      }
      // Hexagonal 6-rib lantern cage
      return {
        outerL: lanternX - hw,
        frontL: lanternX - hw * 0.46,
        frontR: lanternX + hw * 0.46,
        outerR: lanternX + hw,
        backL: lanternX - hw * 0.50,
        backR: lanternX + hw * 0.50,
      };
    };

    const topXs = getRingXs(cageTopHalfW);
    const botXs = getRingXs(cageBotHalfW);
    const ribW = Math.max(minMainLw * 1.15, 0.024 * S);
    const backRibW = Math.max(minMainLw, ribW * 0.78);

    // Subtle interior back crossbar ring (open skeleton — sky visible through!)
    ctx.beginPath();
    ctx.moveTo(topXs.outerL, cageTopY + 0.015 * S);
    ctx.lineTo(topXs.outerR, cageTopY + 0.015 * S);
    ctx.moveTo(botXs.outerL, cageBotY - 0.012 * S);
    ctx.lineTo(botXs.outerR, cageBotY - 0.012 * S);
    ctx.lineWidth = Math.max(1.0, backRibW * 0.9);
    ctx.strokeStyle = pal.backRib;
    ctx.stroke();

    // Recessed back corner ribs
    const drawRib = (x1, y1, x2, y2, w, baseCol, ridgeCol, isBack) => {
      ctx.lineCap = 'round';
      // Outline
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineWidth = Math.max(minMainLw + 1.4, w + minMainLw * 1.1);
      ctx.strokeStyle = pal.outline;
      ctx.stroke();

      // Core iron
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineWidth = Math.max(minMainLw, w);
      ctx.strokeStyle = baseCol;
      ctx.stroke();

      // Cool specular edge on front/outer ribs
      if (!isBack) {
        strokeEdge(ctx, x1 - Math.max(0.8, w * 0.28), y1 + 1, x2 - Math.max(0.8, w * 0.28), y2 - 1, ridgeCol, Math.max(1.0, detailLw * 0.85));
      } else {
        strokeEdge(ctx, x1 - 0.5, y1 + 1, x2 - 0.5, y2 - 1, pal.backRibLit, 1.0);
      }
    };

    if (variant === 'hex') {
      drawRib(topXs.backL, cageTopY, botXs.backL, cageBotY, backRibW, pal.backRib, pal.backRibLit, true);
      drawRib(topXs.backR, cageTopY, botXs.backR, cageBotY, backRibW, pal.backRib, pal.backRibLit, true);
    }

    // -----------------------------------------------------------------------
    // 5. LANTERN ROOF / VENT CAP (Hexagonal or Square Tiered Hood)
    // -----------------------------------------------------------------------
    const ventHalfW = roofHalfW * 0.34;
    const ventTopY = roofApexY - 0.03 * S;
    const ventBotY = roofApexY + 0.012 * S;

    // Top finial acorn knob below the bail ring
    ctx.beginPath();
    ctx.moveTo(lanternX, ringCY + ringR * 0.55);
    ctx.lineTo(lanternX + 0.032 * S, ventTopY - 0.008 * S);
    ctx.lineTo(lanternX, ventTopY + 0.016 * S);
    ctx.lineTo(lanternX - 0.032 * S, ventTopY - 0.008 * S);
    ctx.closePath();
    const finGrad = ctx.createLinearGradient(lanternX - 0.03 * S, ventTopY, lanternX + 0.03 * S, ventTopY);
    finGrad.addColorStop(0, pal.ironHighlight);
    finGrad.addColorStop(0.5, pal.ironMid);
    finGrad.addColorStop(1, pal.ironDeep);
    ctx.fillStyle = finGrad;
    ctx.fill();
    ctx.lineWidth = Math.max(1.0, detailLw);
    ctx.strokeStyle = pal.outline;
    ctx.stroke();

    // Upper chimney vent tier
    const ventGrad = ctx.createLinearGradient(lanternX - ventHalfW, ventTopY, lanternX + ventHalfW, ventBotY);
    ventGrad.addColorStop(0, pal.ironLit);
    ventGrad.addColorStop(0.45, pal.ironMid);
    ventGrad.addColorStop(1, pal.ironDeep);
    fillStrokedPoly(
      ctx,
      [
        { x: lanternX - ventHalfW * 0.85, y: ventTopY },
        { x: lanternX + ventHalfW * 0.85, y: ventTopY },
        { x: lanternX + ventHalfW, y: ventBotY },
        { x: lanternX - ventHalfW, y: ventBotY },
      ],
      ventGrad,
      pal.outline,
      Math.max(1.0, mainLw * 0.95)
    );
    // Vent louver slots
    const slotCount = 3;
    for (let i = 0; i < slotCount; i++) {
      const sx = lanternX + ((i - 1) * ventHalfW * 0.48);
      strokeEdge(ctx, sx, ventTopY + 0.01 * S, sx, ventBotY - 0.008 * S, pal.outline, Math.max(1.0, detailLw * 1.1));
    }

    // Main sloped roof facets (3 visible front planes for hex, 3-plane 3/4 view for square)
    const roofTopL = lanternX - ventHalfW * 1.05;
    const roofTopMidL = lanternX - ventHalfW * (variant === 'hex' ? 0.38 : 0.32);
    const roofTopMidR = lanternX + ventHalfW * (variant === 'hex' ? 0.38 : 0.32);
    const roofTopR = lanternX + ventHalfW * 1.05;

    const eaveL = lanternX - roofHalfW;
    const eaveMidL = lanternX - roofHalfW * (variant === 'hex' ? 0.46 : 0.38);
    const eaveMidR = lanternX + roofHalfW * (variant === 'hex' ? 0.46 : 0.38);
    const eaveR = lanternX + roofHalfW;

    // Left facet (cool moonlit face)
    fillStrokedPoly(
      ctx,
      [
        { x: roofTopL, y: ventBotY },
        { x: roofTopMidL, y: ventBotY },
        { x: eaveMidL, y: roofEaveY },
        { x: eaveL, y: roofEaveY },
      ],
      pal.ironLit,
      pal.outline,
      mainLw
    );
    // Center facet (mid slate iron)
    fillStrokedPoly(
      ctx,
      [
        { x: roofTopMidL, y: ventBotY },
        { x: roofTopMidR, y: ventBotY },
        { x: eaveMidR, y: roofEaveY },
        { x: eaveMidL, y: roofEaveY },
      ],
      pal.ironMid,
      pal.outline,
      mainLw
    );
    // Right facet (deep shadow iron)
    fillStrokedPoly(
      ctx,
      [
        { x: roofTopMidR, y: ventBotY },
        { x: roofTopR, y: ventBotY },
        { x: eaveR, y: roofEaveY },
        { x: eaveMidR, y: roofEaveY },
      ],
      pal.ironDark,
      pal.outline,
      mainLw
    );

    // Crisp cool metallic light-facing roof ridges
    strokeEdge(ctx, roofTopL + 1, ventBotY + 1, eaveL + 2, roofEaveY - 1, pal.ironSpecular, detailLw * 1.05);
    strokeEdge(ctx, roofTopMidL, ventBotY + 1, eaveMidL, roofEaveY - 1, pal.ironRidge, detailLw * 0.95);
    strokeEdge(ctx, roofTopMidR, ventBotY + 1, eaveMidR, roofEaveY - 1, pal.bevelCool, detailLw * 0.85);

    // Flared eave cornice rim band
    const eaveH = Math.max(4.0, 0.032 * S);
    const eaveGrad = ctx.createLinearGradient(eaveL, roofEaveY, eaveR, roofEaveY);
    eaveGrad.addColorStop(0, pal.ironHighlight);
    eaveGrad.addColorStop(0.32, pal.ironMid);
    eaveGrad.addColorStop(0.75, pal.ironDark);
    eaveGrad.addColorStop(1, pal.ironDeep);

    ctx.beginPath();
    ctx.roundRect(eaveL - 0.012 * S, roofEaveY - 1, (roofHalfW + 0.012 * S) * 2, eaveH, 2.0);
    ctx.fillStyle = eaveGrad;
    ctx.fill();
    ctx.lineWidth = mainLw;
    ctx.strokeStyle = pal.outline;
    ctx.stroke();

    // Cool top bevel highlight on eave cornice
    strokeEdge(
      ctx,
      eaveL - 0.004 * S,
      roofEaveY + 1.0,
      eaveR + 0.004 * S,
      roofEaveY + 1.0,
      pal.ironRidge,
      detailLw
    );

    // Small corner eave rivets centered cleanly inside the cornice band
    const smRivet = clamp(S * 0.011, 1.25, 2.7);
    drawRivet(ctx, eaveL + 0.018 * S, roofEaveY + eaveH * 0.42, smRivet, pal, detailLw);
    drawRivet(ctx, eaveMidL, roofEaveY + eaveH * 0.42, smRivet, pal, detailLw);
    drawRivet(ctx, eaveMidR, roofEaveY + eaveH * 0.42, smRivet, pal, detailLw);
    drawRivet(ctx, eaveR - 0.018 * S, roofEaveY + eaveH * 0.42, smRivet, pal, detailLw);

    // -----------------------------------------------------------------------
    // 6. OPEN LANTERN CAGE — FRONT & OUTER FORGED RIBS (transparent center!)
    // -----------------------------------------------------------------------
    // Top and bottom waist collar bands
    const drawCageRing = (halfW, y, h) => {
      const rx = lanternX - halfW;
      const rw = halfW * 2;
      const rg = ctx.createLinearGradient(rx, y, rx + rw, y);
      rg.addColorStop(0, pal.ironLit);
      rg.addColorStop(0.35, pal.ironMid);
      rg.addColorStop(0.8, pal.ironDark);
      rg.addColorStop(1, pal.ironDeep);
      ctx.beginPath();
      ctx.roundRect(rx - 0.01 * S, y - h * 0.5, rw + 0.02 * S, h, 2.0);
      ctx.fillStyle = rg;
      ctx.fill();
      ctx.lineWidth = mainLw;
      ctx.strokeStyle = pal.outline;
      ctx.stroke();
      strokeEdge(ctx, rx, y - h * 0.25, rx + rw * 0.78, y - h * 0.25, pal.ironRidge, Math.max(1.0, detailLw * 0.85));
    };

    const ringH = Math.max(3.5, 0.024 * S);
    drawCageRing(cageTopHalfW, cageTopY + ringH * 0.4, ringH);

    // Outer and front forged vertical/tapered mullions
    drawRib(topXs.outerL, cageTopY, botXs.outerL, cageBotY, ribW, pal.ironLit, pal.ironSpecular, false);
    drawRib(topXs.frontL, cageTopY, botXs.frontL, cageBotY, ribW, pal.ironMid, pal.ironRidge, false);
    drawRib(topXs.frontR, cageTopY, botXs.frontR, cageBotY, ribW, pal.ironDark, pal.bevelCool, false);
    drawRib(topXs.outerR, cageTopY, botXs.outerR, cageBotY, ribW, pal.ironDeep, pal.ironHighlight, false);

    // Decorative corner cross-stud rivets at cage top & bottom intersections
    drawRivet(ctx, topXs.outerL, cageTopY + ringH * 0.4, smRivet * 0.92, pal, detailLw);
    drawRivet(ctx, topXs.frontL, cageTopY + ringH * 0.4, smRivet * 0.92, pal, detailLw);
    drawRivet(ctx, topXs.frontR, cageTopY + ringH * 0.4, smRivet * 0.92, pal, detailLw);
    drawRivet(ctx, topXs.outerR, cageTopY + ringH * 0.4, smRivet * 0.92, pal, detailLw);

    // Bottom cage collar rim
    drawCageRing(cageBotHalfW, cageBotY, ringH * 1.05);

    drawRivet(ctx, botXs.outerL, cageBotY, smRivet * 0.88, pal, detailLw);
    drawRivet(ctx, botXs.frontL, cageBotY, smRivet * 0.88, pal, detailLw);
    drawRivet(ctx, botXs.frontR, cageBotY, smRivet * 0.88, pal, detailLw);
    drawRivet(ctx, botXs.outerR, cageBotY, smRivet * 0.88, pal, detailLw);

    // -----------------------------------------------------------------------
    // 7. BOTTOM TAPERED BASIN & POINTED CONE FINIAL PENDANT
    // -----------------------------------------------------------------------
    const bTopY = cageBotY + ringH * 0.45;
    const bTopL = lanternX - cageBotHalfW;
    const bTopML = lanternX - cageBotHalfW * 0.46;
    const bTopMR = lanternX + cageBotHalfW * 0.46;
    const bTopR = lanternX + cageBotHalfW;

    const bBotL = lanternX - basinBotHalfW;
    const bBotML = lanternX - basinBotHalfW * 0.42;
    const bBotMR = lanternX + basinBotHalfW * 0.42;
    const bBotR = lanternX + basinBotHalfW;

    // Tapered basin facets (left lit, center mid, right dark)
    fillStrokedPoly(
      ctx,
      [
        { x: bTopL, y: bTopY },
        { x: bTopML, y: bTopY },
        { x: bBotML, y: basinBotY },
        { x: bBotL, y: basinBotY },
      ],
      pal.ironLit,
      pal.outline,
      mainLw
    );
    fillStrokedPoly(
      ctx,
      [
        { x: bTopML, y: bTopY },
        { x: bTopMR, y: bTopY },
        { x: bBotMR, y: basinBotY },
        { x: bBotML, y: basinBotY },
      ],
      pal.ironMid,
      pal.outline,
      mainLw
    );
    fillStrokedPoly(
      ctx,
      [
        { x: bTopMR, y: bTopY },
        { x: bTopR, y: bTopY },
        { x: bBotR, y: basinBotY },
        { x: bBotMR, y: basinBotY },
      ],
      pal.ironDark,
      pal.outline,
      mainLw
    );

    // Metallic bevel ridges down the basin ribs
    strokeEdge(ctx, bTopL + 1.2, bTopY + 1, bBotL + 0.8, basinBotY - 1, pal.ironRidge, detailLw * 0.9);
    strokeEdge(ctx, bTopML, bTopY + 1, bBotML, basinBotY - 1, pal.ironHighlight, detailLw * 0.85);

    // Small stepped pendant collar ring
    const colW = basinBotHalfW * 2.15;
    const colH = Math.max(3.5, 0.025 * S);
    ctx.beginPath();
    ctx.roundRect(lanternX - colW * 0.5, basinBotY - 1, colW, colH, colH * 0.45);
    ctx.fillStyle = pal.ironMid;
    ctx.fill();
    ctx.lineWidth = Math.max(1.0, detailLw);
    ctx.strokeStyle = pal.outline;
    ctx.stroke();
    strokeEdge(ctx, lanternX - colW * 0.36, basinBotY + 0.8, lanternX + colW * 0.16, basinBotY + 0.8, pal.ironRidge, 1.0);

    // Decorative forged bead sphere under collar
    const beadR = Math.max(2.2, 0.024 * S);
    const beadY = basinBotY + colH + beadR * 0.45;
    drawRivet(ctx, lanternX, beadY, beadR, pal, detailLw);

    // Pointed iron cone drop finial
    const coneTopY = beadY + beadR * 0.55;
    const coneHalfW = Math.max(2.6, 0.026 * S);

    // Left lit half of cone
    fillStrokedPoly(
      ctx,
      [
        { x: lanternX - coneHalfW, y: coneTopY },
        { x: lanternX, y: coneTopY },
        { x: lanternX, y: pendantTipY },
      ],
      pal.ironLit,
      pal.outline,
      mainLw
    );
    // Right shadow half of cone
    fillStrokedPoly(
      ctx,
      [
        { x: lanternX, y: coneTopY },
        { x: lanternX + coneHalfW, y: coneTopY },
        { x: lanternX, y: pendantTipY },
      ],
      pal.ironDeep,
      pal.outline,
      mainLw
    );

    // Crisp bright vertical bevel highlight down the left edge of cone tip
    strokeEdge(
      ctx,
      lanternX - coneHalfW * 0.58,
      coneTopY + 1.5,
      lanternX - 0.5,
      pendantTipY - 2.0,
      pal.ironSpecular,
      Math.max(1.0, detailLw * 0.9)
    );
  } finally {
    ctx.restore();
  }

  return {
    variant,
    side,
    seed,
    mainLineWidth: mainLw,
    bounds: {
      x: ax - 0.44 * S,
      y: ay - 0.44 * S,
      w: 0.88 * S,
      h: 0.90 * S,
    },
    lanternCenter: {
      x: ax + side * lanternX,
      y: ay + (cageTopY + cageBotY) * 0.5,
    },
  };
}

export default drawSconceIronBracket;
