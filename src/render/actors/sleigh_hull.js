/**
 * src/render/actors/sleigh_hull.js — Atomic sleigh hull component (REF-GEO-01)
 *
 * Zero-build pure ES module. Strictly NO ctx.shadowBlur usage.
 * Features:
 *  - Dual curved runners (far & near) with cold-steel specular arcs & curled prow tips
 *  - Forged support struts with collar mounts
 *  - Planked wooden sleigh hull body clipped with seam grooves & grain highlights
 *  - Continuous metallic protective edging (gunwale rim, chine guard, prow fender)
 *  - 7 brass rivets along the hull perimeter, each with recessed ring & specular highlight dot
 *  - Independent prow dome bell driven by bellShake (swing displacement, clapper, glint & sound arcs)
 *  - Strict ctx.save()/restore() state isolation
 */

const DEFAULT_LIVERY = {
  sleighBody: '#4E261C',
  sleighBodyLight: '#723A28',
  sleighBodyDark: '#342038',
  trimColor: '#D4B06A',
  trimHighlight: '#F7E7B8',
  runnerColor: '#8CA6C4',
  runnerDark: '#3D2E54',
  runnerHighlight: '#E3F0FF',
  brassBase: '#B07D2B',
  brassMid: '#E3B34C',
  brassHighlight: '#FFF2C2',
};

function resolveLivery(livery) {
  if (!livery || typeof livery !== 'object') {
    return { ...DEFAULT_LIVERY };
  }
  return {
    sleighBody: livery.sleighBody || DEFAULT_LIVERY.sleighBody,
    sleighBodyLight: livery.sleighBodyLight || DEFAULT_LIVERY.sleighBodyLight,
    sleighBodyDark: livery.sleighBodyDark || DEFAULT_LIVERY.sleighBodyDark,
    trimColor: livery.trimColor || DEFAULT_LIVERY.trimColor,
    trimHighlight: livery.trimHighlight || DEFAULT_LIVERY.trimHighlight,
    runnerColor: livery.runnerColor || DEFAULT_LIVERY.runnerColor,
    runnerDark: livery.runnerDark || DEFAULT_LIVERY.runnerDark,
    runnerHighlight: livery.runnerHighlight || DEFAULT_LIVERY.runnerHighlight,
    brassBase: livery.brassBase || DEFAULT_LIVERY.brassBase,
    brassMid: livery.brassMid || DEFAULT_LIVERY.brassMid,
    brassHighlight: livery.brassHighlight || DEFAULT_LIVERY.brassHighlight,
  };
}

/**
 * Trace the main sleigh hull silhouette path (clockwise from rear backrest top).
 */
function traceHullPath(ctx) {
  ctx.beginPath();
  ctx.moveTo(-26, -6);
  ctx.bezierCurveTo(-22, -4, -19, 1.5, -16, 4);
  ctx.lineTo(10, 4);
  ctx.bezierCurveTo(14.5, 4, 15.5, -0.5, 19.5, -2.5);
  ctx.lineTo(27.5, -3);
  ctx.bezierCurveTo(26.5, 4.5, 23.5, 10, 19.5, 12);
  ctx.lineTo(-22, 12);
  ctx.bezierCurveTo(-26.5, 10.5, -28.5, 2.5, -26, -6);
  ctx.closePath();
}

/**
 * Draw a single curved runner with curled prow tip, optional rear upturn, and cold-steel highlight arc.
 */
function drawSingleRunner(ctx, palette, offsetX, offsetY, isFar) {
  ctx.save();
  ctx.translate(offsetX, offsetY);

  // Dark steel underside / outer base blade
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-29.5, 14.5);
  ctx.bezierCurveTo(-28.5, 17, -25.5, 17.5, -21, 17.5);
  ctx.lineTo(16.5, 17.5);
  ctx.bezierCurveTo(26.5, 17.5, 31.5, 12, 30.5, 5.2);
  ctx.bezierCurveTo(29.8, 1.0, 25.5, -0.2, 23.5, 2.4);
  ctx.bezierCurveTo(22.4, 3.8, 23.2, 5.6, 24.8, 5.4);
  ctx.strokeStyle = isFar ? '#3D2E54' : palette.runnerDark;
  ctx.lineWidth = isFar ? 2.8 : 3.4;
  ctx.stroke();

  // Mid cold-steel forged core
  ctx.beginPath();
  ctx.moveTo(-29, 14.2);
  ctx.bezierCurveTo(-28, 16.5, -25.2, 17, -20.8, 17);
  ctx.lineTo(16.5, 17);
  ctx.bezierCurveTo(25.8, 17, 30.5, 11.7, 29.7, 5.3);
  ctx.bezierCurveTo(29.1, 1.6, 25.7, 0.7, 24.1, 2.7);
  ctx.bezierCurveTo(23.4, 3.6, 23.9, 4.9, 24.9, 4.9);
  ctx.strokeStyle = isFar ? '#536A84' : palette.runnerColor;
  ctx.lineWidth = isFar ? 1.8 : 2.3;
  ctx.stroke();

  // Cold-steel specular reflection arc along the outer curve & curl
  ctx.beginPath();
  ctx.moveTo(-20, 16.4);
  ctx.lineTo(15.5, 16.4);
  ctx.bezierCurveTo(24.5, 16.4, 29.2, 11.4, 28.8, 5.7);
  ctx.bezierCurveTo(28.5, 3.2, 26.8, 2.0, 25.2, 2.5);
  if (isFar) {
    ctx.strokeStyle = 'rgba(200, 214, 248, 0.48)';
    ctx.lineWidth = 0.75;
  } else {
    const runnerRimGrad = ctx.createLinearGradient(-20, 16.4, 28.8, 2.5);
    runnerRimGrad.addColorStop(0, '#B9C8F5');
    runnerRimGrad.addColorStop(0.55, palette.runnerHighlight);
    runnerRimGrad.addColorStop(1, '#F7E1A8');
    ctx.strokeStyle = runnerRimGrad;
    ctx.lineWidth = 1.05;
  }
  ctx.stroke();

  // Small scroll finial dot on curled prow tip
  ctx.fillStyle = isFar ? '#7E98B5' : palette.runnerHighlight;
  ctx.beginPath();
  ctx.arc(24.8, 4.7, isFar ? 0.85 : 1.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Draw forged support struts bridging runners to hull underside.
 */
function drawStruts(ctx, palette, offsetX, offsetY, isFar) {
  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.lineCap = 'round';
  const strokeMain = isFar ? '#3D2E54' : palette.runnerDark;
  const strokeEdge = isFar ? '#756898' : palette.runnerColor;

  // Rear diagonal strut
  ctx.beginPath();
  ctx.moveTo(-15.5, 17);
  ctx.lineTo(-13.5, 10.5);
  ctx.strokeStyle = strokeMain;
  ctx.lineWidth = isFar ? 2.4 : 2.9;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-15.1, 16.8);
  ctx.lineTo(-13.2, 10.6);
  ctx.strokeStyle = strokeEdge;
  ctx.lineWidth = isFar ? 0.9 : 1.2;
  ctx.stroke();

  // Front curved strut
  ctx.beginPath();
  ctx.moveTo(10.5, 17);
  ctx.quadraticCurveTo(13, 13.8, 12.2, 10.5);
  ctx.strokeStyle = strokeMain;
  ctx.lineWidth = isFar ? 2.4 : 2.9;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(10.9, 16.8);
  ctx.quadraticCurveTo(13.2, 13.8, 12.5, 10.6);
  ctx.strokeStyle = strokeEdge;
  ctx.lineWidth = isFar ? 0.9 : 1.2;
  ctx.stroke();

  if (!isFar) {
    // Brass foot collars where struts grip the runner
    ctx.fillStyle = palette.brassMid;
    ctx.strokeStyle = '#2A1F3D';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.arc(-15.5, 16.9, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(10.5, 16.9, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draw planked wooden side panel clipped to the hull silhouette.
 */
function drawPlankedBody(ctx, palette) {
  ctx.save();
  traceHullPath(ctx);
  ctx.clip();

  // Vertical painted wood gradient
  const bodyGrad = ctx.createLinearGradient(0, -6, 0, 12);
  bodyGrad.addColorStop(0, palette.sleighBodyLight);
  bodyGrad.addColorStop(0.45, palette.sleighBody);
  bodyGrad.addColorStop(1, palette.sleighBodyDark);
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(-30, -8, 60, 22);

  // Subtle alternating horizontal plank strips for crafted timber look
  const plankBands = [
    { y0: -5.5, y1: -1.0, tint: 'rgba(255, 228, 190, 0.08)' },
    { y0: -1.0, y1: 3.4, tint: 'rgba(42, 26, 48, 0.12)' },
    { y0: 3.4, y1: 7.7, tint: 'rgba(255, 220, 175, 0.07)' },
    { y0: 7.7, y1: 12.2, tint: 'rgba(42, 26, 48, 0.18)' },
  ];
  for (let i = 0; i < plankBands.length; i++) {
    const b = plankBands[i];
    ctx.fillStyle = b.tint;
    ctx.beginPath();
    ctx.moveTo(-29, b.y0 - 0.6);
    ctx.quadraticCurveTo(0, b.y0 + 1.0, 29, b.y0 - 0.8);
    ctx.lineTo(29, b.y1 - 0.8);
    ctx.quadraticCurveTo(0, b.y1 + 1.0, -29, b.y1 - 0.6);
    ctx.closePath();
    ctx.fill();
  }

  // Plank seam grooves + crisp upper bevel highlight lines
  const seams = [-1.0, 3.4, 7.7];
  ctx.lineCap = 'round';
  for (let i = 0; i < seams.length; i++) {
    const sy = seams[i];
    ctx.beginPath();
    ctx.moveTo(-28, sy - 0.5);
    ctx.quadraticCurveTo(0, sy + 1.1, 28, sy - 0.7);
    ctx.strokeStyle = 'rgba(42, 26, 48, 0.34)';
    ctx.lineWidth = 0.85;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-28, sy + 0.35);
    ctx.quadraticCurveTo(0, sy + 1.95, 28, sy + 0.15);
    ctx.strokeStyle = 'rgba(255, 224, 178, 0.18)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }

  // Subtle butt-joint vertical plank seams (staggered)
  ctx.strokeStyle = 'rgba(42, 26, 48, 0.34)';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.moveTo(-6, 3.8);
  ctx.lineTo(-6, 8.2);
  ctx.moveTo(8, 7.9);
  ctx.lineTo(8, 12.1);
  ctx.moveTo(-17, -1.2);
  ctx.lineTo(-17, 3.5);
  ctx.stroke();

  // Soft interior curved highlight along upper hull crest
  ctx.beginPath();
  ctx.moveTo(-25, -4);
  ctx.quadraticCurveTo(-18, 2.5, -14, 5.2);
  ctx.lineTo(9.5, 5.2);
  ctx.quadraticCurveTo(16, 4.8, 21.5, -1.2);
  ctx.strokeStyle = 'rgba(255, 232, 185, 0.16)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.restore();
}

/**
 * Draw continuous metallic protective edging around gunwale, prow fender, and chine guard.
 */
function drawMetalTrim(ctx, palette) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Full perimeter protective metallic rim
  traceHullPath(ctx);
  ctx.strokeStyle = '#2A1F3D';
  ctx.lineWidth = 2.1;
  ctx.stroke();

  traceHullPath(ctx);
  ctx.strokeStyle = palette.trimColor;
  ctx.lineWidth = 1.65;
  ctx.stroke();

  // Lower reinforced chine guard band
  ctx.beginPath();
  ctx.moveTo(-21.5, 11.4);
  ctx.lineTo(19, 11.4);
  ctx.bezierCurveTo(22.8, 9.6, 25.6, 4.8, 26.8, -1.8);
  ctx.strokeStyle = palette.trimHighlight;
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Upper gunwale crest highlight
  ctx.beginPath();
  ctx.moveTo(-25.6, -5.6);
  ctx.bezierCurveTo(-21.8, -3.5, -18.8, 1.4, -15.8, 3.9);
  ctx.lineTo(10, 3.9);
  ctx.bezierCurveTo(14.3, 3.9, 15.5, -0.4, 19.6, -2.5);
  ctx.lineTo(27.2, -3.0);
  const gunwaleRimGrad = ctx.createLinearGradient(-25.6, -5.6, 27.2, -3.0);
  gunwaleRimGrad.addColorStop(0, '#B9C8F5');
  gunwaleRimGrad.addColorStop(0.55, '#E7DCFA');
  gunwaleRimGrad.addColorStop(1, '#F7E1A8');
  ctx.strokeStyle = gunwaleRimGrad;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Corner fender bracket plate at prow lip
  ctx.fillStyle = palette.brassMid;
  ctx.strokeStyle = '#2A1F3D';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(20.5, -2.8);
  ctx.lineTo(27.8, -3.3);
  ctx.lineTo(26.6, 1.0);
  ctx.lineTo(20.2, 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

/**
 * Perimeter brass rivet coordinates (7 rivets >= 5 required).
 */
const HULL_RIVETS = [
  { x: -24.2, y: -1.8, r: 1.25 }, // rear backrest upper strap
  { x: -23.0, y: 6.5, r: 1.25 },  // rear chine curve
  { x: -16.8, y: 10.6, r: 1.3 },  // lower rear guard
  { x: -5.5, y: 10.8, r: 1.3 },   // lower mid guard
  { x: 6.5, y: 10.8, r: 1.3 },    // lower front-mid guard
  { x: 18.2, y: 10.4, r: 1.3 },   // lower prow guard
  { x: 23.6, y: -0.9, r: 1.3 },   // prow fender bracket
];

/**
 * Draw brass rivets with dark recessed socket, warm dome gradient, and crisp specular dot.
 */
function drawBrassRivets(ctx, palette) {
  ctx.save();
  for (let i = 0; i < HULL_RIVETS.length; i++) {
    const rv = HULL_RIVETS[i];

    // Dark recessed collar ring
    ctx.fillStyle = '#3D2E54';
    ctx.beginPath();
    ctx.arc(rv.x, rv.y, rv.r + 0.38, 0, Math.PI * 2);
    ctx.fill();

    // Brass dome body
    const g = ctx.createRadialGradient(
      rv.x - rv.r * 0.35,
      rv.y - rv.r * 0.35,
      rv.r * 0.1,
      rv.x,
      rv.y,
      rv.r
    );
    g.addColorStop(0, palette.brassHighlight);
    g.addColorStop(0.55, palette.brassMid);
    g.addColorStop(1, palette.brassBase);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(rv.x, rv.y, rv.r, 0, Math.PI * 2);
    ctx.fill();

    // Crisp upper-left specular glint dot
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(rv.x - rv.r * 0.34, rv.y - rv.r * 0.34, Math.max(0.38, rv.r * 0.3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw independent prow dome bell driven by bellShake (displacement, swing, clapper, glint & sound arcs).
 */
function drawProwBell(ctx, palette, bellShake, t) {
  const shake = Math.max(0, Math.min(2, Number.isFinite(bellShake) ? bellShake : 0));
  const time = Number.isFinite(t) ? t : 0;

  // Compute physical swing & micro-displacement from bellShake
  const osc = Math.sin(time * 42 + 0.4);
  const osc2 = Math.cos(time * 63);
  const swingAngle = shake > 0 ? osc * 0.38 * shake : 0;
  const dispX = shake > 0 ? osc * 1.35 * shake : 0;
  const dispY = shake > 0 ? -Math.abs(osc2) * 0.85 * shake : 0;
  const glintFlash = shake > 0 ? (0.45 + 0.55 * Math.max(0, Math.sin(time * 54 + 0.8))) * Math.min(1, shake) : 0;

  ctx.save();
  // Mounting post on prow fender
  ctx.strokeStyle = '#2A1F3D';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(24.0, -2.5);
  ctx.quadraticCurveTo(25.5, -7.8, 23.8, -10.5);
  ctx.stroke();

  ctx.strokeStyle = palette.brassMid;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(24.0, -2.5);
  ctx.quadraticCurveTo(25.5, -7.8, 23.8, -10.5);
  ctx.stroke();

  // Bell pivot mount with swing displacement
  ctx.translate(23.8 + dispX, -10.1 + dispY);
  ctx.rotate(swingAngle);

  // Brass top ring / cap
  ctx.fillStyle = palette.brassBase;
  ctx.strokeStyle = '#2A1F3D';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.arc(0, 0, 1.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Clapper peeking below bell lip (counter-swings slightly)
  const clapperX = shake > 0 ? -Math.sin(time * 42) * 1.35 * shake : 0;
  ctx.fillStyle = '#4A2E0D';
  ctx.beginPath();
  ctx.arc(clapperX, 5.8, 1.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette.brassHighlight;
  ctx.beginPath();
  ctx.arc(clapperX - 0.3, 5.5, 0.38, 0, Math.PI * 2);
  ctx.fill();

  // Dome body path
  ctx.beginPath();
  ctx.moveTo(-3.9, 5.0);
  ctx.bezierCurveTo(-3.4, 2.2, -2.6, 0.2, 0, 0.1);
  ctx.bezierCurveTo(2.6, 0.2, 3.4, 2.2, 3.9, 5.0);
  ctx.quadraticCurveTo(0, 6.0, -3.9, 5.0);
  ctx.closePath();

  const domeGrad = ctx.createLinearGradient(-3.6, 0.5, 3.8, 5.2);
  domeGrad.addColorStop(0, palette.brassHighlight);
  domeGrad.addColorStop(0.32, palette.brassMid);
  domeGrad.addColorStop(0.75, palette.brassBase);
  domeGrad.addColorStop(1, '#7A5117');
  ctx.fillStyle = domeGrad;
  ctx.fill();

  ctx.strokeStyle = '#2A1F3D';
  ctx.lineWidth = 0.85;
  ctx.stroke();

  // Bell lip rim highlight
  ctx.beginPath();
  ctx.moveTo(-3.5, 4.7);
  ctx.quadraticCurveTo(0, 5.5, 3.5, 4.7);
  ctx.strokeStyle = palette.brassHighlight;
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Primary dome specular reflection dot
  ctx.fillStyle = shake > 0 ? '#FFFFFF' : 'rgba(255, 252, 232, 0.92)';
  ctx.beginPath();
  ctx.ellipse(-1.4, 2.2, 0.82 + glintFlash * 0.28, 1.3 + glintFlash * 0.25, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // Crisp compact 4-point specular glint star on upper-left crest when shaking
  if (shake > 0.05) {
    const gr = 1.65 + glintFlash * 1.45;
    ctx.save();
    ctx.translate(-2.2, 1.1);
    ctx.globalAlpha = 0.65 + glintFlash * 0.35;
    ctx.fillStyle = '#FFFCE0';
    ctx.beginPath();
    ctx.moveTo(0, -gr);
    ctx.lineTo(gr * 0.22, -gr * 0.22);
    ctx.lineTo(gr, 0);
    ctx.lineTo(gr * 0.22, gr * 0.22);
    ctx.lineTo(0, gr);
    ctx.lineTo(-gr * 0.22, gr * 0.22);
    ctx.lineTo(-gr, 0);
    ctx.lineTo(-gr * 0.22, -gr * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();

  // Crisp concentric chime ripple arcs when bellShake > 0 (no shadowBlur)
  if (shake > 0.08) {
    ctx.save();
    ctx.translate(23.8 + dispX, -7.5 + dispY);
    const waveAlpha = Math.min(0.9, 0.35 + shake * 0.55);
    ctx.strokeStyle = `rgba(255, 240, 170, ${waveAlpha.toFixed(3)})`;
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.1;

    ctx.beginPath();
    ctx.arc(0, 0, 6.2 + shake * 1.4, -0.75, 0.55);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 8.8 + shake * 2.0, -0.55, 0.35);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 6.2 + shake * 1.4, Math.PI - 0.55, Math.PI + 0.75);
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draw the atomic sleigh hull with dual curved runners, planked wood side panel,
 * metallic edging, 7 brass rivets with specular dots, and animated prow dome bell.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} [opts]
 * @param {number} [opts.x=0]
 * @param {number} [opts.y=0]
 * @param {number} [opts.scale=1]
 * @param {number} [opts.tilt=0]
 * @param {number} [opts.bellShake=0]
 * @param {object|null} [opts.livery=null]
 * @param {number} [opts.t=0]
 */
export function drawSleighHull(ctx, opts = {}) {
  const {
    x = 0,
    y = 0,
    scale = 1,
    tilt = 0,
    bellShake = 0,
    livery = null,
    t = 0,
  } = opts || {};

  const palette = resolveLivery(livery);

  ctx.save();
  ctx.translate(x, y);
  if (tilt !== 0) ctx.rotate(tilt);
  if (scale !== 1) ctx.scale(scale, scale);

  // Layer 1: Far-side runner & struts (subtle offset for genuine dual-runner depth)
  drawStruts(ctx, palette, 2.2, -3.4, true);
  drawSingleRunner(ctx, palette, 2.2, -3.4, true);

  // Layer 2: Near-side forged struts & curved cold-steel runner
  drawStruts(ctx, palette, 0, 0, false);
  drawSingleRunner(ctx, palette, 0, 0, false);

  // Layer 3: Planked wooden hull body
  drawPlankedBody(ctx, palette);

  // Layer 4: Continuous metallic protective edging
  drawMetalTrim(ctx, palette);

  // Layer 5: 7 brass rivets along hull perimeter with specular highlight dots
  drawBrassRivets(ctx, palette);

  // Layer 6: Independent prow dome bell
  drawProwBell(ctx, palette, bellShake, t);

  ctx.restore();
}
