/**
 * src/render/actors/sleigh/sleigh_runners.js — Atomic sleigh runners sub-part (REF-SUB-SL-01)
 *
 * Unified local coordinate system:
 *  - Origin (0, 0): hull underside midpoint
 *  - Hull length span: x ∈ [-36, +36]
 *  - Hull bottom strut mount plane: y = 0
 *  - Runner ice contact plane: y = +10
 *
 * Zero-build pure ES module. Strictly NO ctx.shadowBlur usage.
 * Strict ctx.save()/restore() state isolation.
 */

const STEEL_PALETTE = {
  // Backlit dark steel underside edge
  farDarkEdge: '#3D2E54',
  nearDarkEdge: '#2A1F3D',
  // Forged steel body
  farBodyLow: '#33465E',
  farBodyMid: '#526B87',
  farBodyHigh: '#7591B0',
  nearBodyLow: '#3F5670',
  nearBodyMid: '#86A3C4',
  nearBodyHigh: '#C3DAF2',
  // Top bevel & cold-steel specular
  farSpecular: 'rgba(205, 228, 250, 0.50)',
  nearSpecular: '#EFF7FF',
  // Ice-surface cool white reflection
  iceGlowCore: 'rgba(230, 245, 255, 0.85)',
  iceGlowSoft: 'rgba(165, 212, 248, 0.30)',
  iceGlowZero: 'rgba(165, 212, 248, 0.0)',
};

const _runnersGradCache = new WeakMap();

function getRunnerGradients(ctx) {
  let entry = _runnersGradCache.get(ctx);
  if (entry) return entry;

  const farSteel = ctx.createLinearGradient(0, -7, 0, 10);
  farSteel.addColorStop(0.0, STEEL_PALETTE.farBodyHigh);
  farSteel.addColorStop(0.45, STEEL_PALETTE.farBodyMid);
  farSteel.addColorStop(1.0, STEEL_PALETTE.farBodyLow);

  const nearSteel = ctx.createLinearGradient(0, -7, 0, 10);
  nearSteel.addColorStop(0.0, STEEL_PALETTE.nearBodyHigh);
  nearSteel.addColorStop(0.42, STEEL_PALETTE.nearBodyMid);
  nearSteel.addColorStop(1.0, STEEL_PALETTE.nearBodyLow);

  const spec = ctx.createLinearGradient(-31.2, 7.1, 33.1, -5.5);
  spec.addColorStop(0, '#B9C8F5');
  spec.addColorStop(0.55, STEEL_PALETTE.nearSpecular);
  spec.addColorStop(1, '#F7E1A8');

  const bounce = ctx.createLinearGradient(-28, 10, 32, 10);
  bounce.addColorStop(0.0, STEEL_PALETTE.iceGlowZero);
  bounce.addColorStop(0.18, STEEL_PALETTE.iceGlowSoft);
  bounce.addColorStop(0.72, STEEL_PALETTE.iceGlowSoft);
  bounce.addColorStop(1.0, STEEL_PALETTE.iceGlowZero);

  const arc = ctx.createLinearGradient(-24, 9.8, 31.4, 5.4);
  arc.addColorStop(0.0, 'rgba(218, 240, 255, 0.0)');
  arc.addColorStop(0.2, 'rgba(232, 246, 255, 0.8)');
  arc.addColorStop(0.75, 'rgba(245, 251, 255, 0.95)');
  arc.addColorStop(1.0, 'rgba(200, 232, 255, 0.0)');

  entry = { farSteel, nearSteel, spec, bounce, arc };
  _runnersGradCache.set(ctx, entry);
  return entry;
}

const FAR_OFFSET = { x: -3.2, y: -1.5 };
const NEAR_OFFSET = { x: 0, y: 0 };

/**
 * Local strut anchor positions along the runner spine (y=0 is hull underside, y=+10 is ice).
 * Each anchor maps directly onto the upper edge of the forged runner bed.
 */
const BASE_STRUT_ANCHORS = [
  { x: -20, y: 8.2, role: 'rear' },
  { x: 0, y: 8.2, role: 'mid' },
  { x: 18, y: 8.0, role: 'front' },
];

/**
 * Compute exported strut landing anchors in unified local space (origin at hull bottom midpoint).
 */
function buildStrutAnchors() {
  const anchors = [];
  for (const base of BASE_STRUT_ANCHORS) {
    anchors.push({
      x: Number((base.x + FAR_OFFSET.x).toFixed(2)),
      y: Number((base.y + FAR_OFFSET.y).toFixed(2)),
      topY: 0,
      layer: 'far',
      role: base.role,
    });
  }
  for (const base of BASE_STRUT_ANCHORS) {
    anchors.push({
      x: Number((base.x + NEAR_OFFSET.x).toFixed(2)),
      y: Number((base.y + NEAR_OFFSET.y).toFixed(2)),
      topY: 0,
      layer: 'near',
      role: base.role,
    });
  }
  return anchors;
}

/**
 * Trace the full runner centerline from upturned rear heel, across the flat ice contact bed,
 * sweeping upward into the classic curled prow scroll tip.
 *
 * In near-runner coordinates (offset 0, 0), the bottom edge of a ~2.6px stroke sits right at y = +10.
 */
function traceRunnerSpine(ctx) {
  ctx.beginPath();
  // Rear upturned heel
  ctx.moveTo(-34.6, 5.8);
  ctx.bezierCurveTo(-33.4, 8.2, -30.2, 8.7, -25.4, 8.7);
  // Flat ice-contact bed
  ctx.lineTo(17.2, 8.7);
  // Forward sweep rising past hull underside (y = 0) into prow curve
  ctx.bezierCurveTo(28.2, 8.7, 34.4, 3.2, 34.4, -2.6);
  // Curled prow scroll coil
  ctx.bezierCurveTo(34.4, -6.2, 30.8, -7.8, 28.1, -6.0);
  ctx.bezierCurveTo(26.1, -4.6, 26.2, -1.9, 28.0, -1.3);
  ctx.bezierCurveTo(29.4, -0.9, 30.5, -2.0, 30.1, -3.3);
}

/**
 * Trace the backlit dark-steel underside blade hugging the lower silhouette of the runner.
 */
function traceUndersideEdge(ctx) {
  ctx.beginPath();
  ctx.moveTo(-34.2, 7.1);
  ctx.bezierCurveTo(-32.8, 9.5, -29.8, 10.0, -25.0, 10.0);
  ctx.lineTo(17.5, 10.0);
  ctx.bezierCurveTo(29.2, 10.0, 35.6, 4.1, 35.6, -2.3);
  ctx.bezierCurveTo(35.6, -4.6, 34.6, -6.4, 33.1, -7.1);
}

/**
 * Trace the upper cold-steel specular bevel highlight arc along the runner bed and curl.
 */
function traceSpecularArc(ctx) {
  ctx.beginPath();
  ctx.moveTo(-31.2, 7.1);
  ctx.bezierCurveTo(-29.4, 7.8, -27.2, 7.9, -24.5, 7.9);
  ctx.lineTo(16.8, 7.9);
  ctx.bezierCurveTo(27.0, 7.9, 32.9, 2.8, 33.1, -2.5);
  ctx.bezierCurveTo(33.2, -5.0, 31.2, -6.4, 29.2, -5.5);
}

/**
 * Trace a crisp secondary glint arc along the ice-facing bottom bevel of the runner.
 */
function traceIceReflectionArc(ctx) {
  ctx.beginPath();
  ctx.moveTo(-24.0, 9.8);
  ctx.lineTo(17.0, 9.8);
  ctx.bezierCurveTo(23.5, 9.8, 28.4, 8.2, 31.4, 5.4);
}

/**
 * Draw subtle forged mounting pads at each strut anchor on the runner upper spine.
 */
function drawAnchorPads(ctx, isFar) {
  ctx.save();
  for (const base of BASE_STRUT_ANCHORS) {
    ctx.beginPath();
    ctx.roundRect(base.x - 2.4, base.y - 0.85, 4.8, 1.7, 0.7);
    ctx.fillStyle = isFar ? '#3D2E54' : '#53456E';
    ctx.fill();

    // Small cold-steel rivet dot on top face
    ctx.beginPath();
    ctx.arc(base.x, base.y, 0.45, 0, Math.PI * 2);
    ctx.fillStyle = isFar ? 'rgba(180, 206, 232, 0.55)' : '#E7F3FF';
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw one curved cold-steel runner (either far recessed layer or near foreground layer).
 */
function drawSingleRunner(ctx, offsetX, offsetY, isFar, t) {
  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1) Backlit dark steel outer base silhouette (gives solid mass and edge separation)
  traceRunnerSpine(ctx);
  ctx.strokeStyle = isFar ? STEEL_PALETTE.farDarkEdge : STEEL_PALETTE.nearDarkEdge;
  ctx.lineWidth = isFar ? 2.4 : 2.9;
  ctx.stroke();

  // 2) Dedicated backlit dark-steel underside razor blade (touches y = +10 for near runner)
  traceUndersideEdge(ctx);
  ctx.strokeStyle = isFar ? '#3D2E54' : '#2A1F3D';
  ctx.lineWidth = isFar ? 0.95 : 1.15;
  ctx.stroke();

  const runnerGrads = typeof ctx.createLinearGradient === 'function'
    ? getRunnerGradients(ctx)
    : null;

  // 3) Forged cold-steel core with cached vertical cool-metal gradient
  traceRunnerSpine(ctx);
  ctx.strokeStyle = runnerGrads
    ? (isFar ? runnerGrads.farSteel : runnerGrads.nearSteel)
    : (isFar ? STEEL_PALETTE.farBodyMid : STEEL_PALETTE.nearBodyMid);
  ctx.lineWidth = isFar ? 1.55 : 2.1;
  ctx.stroke();

  // 4) Cold-steel specular bevel highlight along upper edge & curled prow tip
  traceSpecularArc(ctx);
  if (isFar) {
    ctx.strokeStyle = STEEL_PALETTE.farSpecular;
    ctx.lineWidth = 0.6;
  } else {
    ctx.strokeStyle = runnerGrads ? runnerGrads.spec : STEEL_PALETTE.nearSpecular;
    ctx.lineWidth = 0.9;
  }
  ctx.stroke();

  // 5) Subtle animated cold-steel glint pulse traveling along near runner curl (zero per-frame gradient)
  if (!isFar && typeof ctx.setLineDash === 'function') {
    const phase = ((Number.isFinite(t) ? t : 0) * 0.55) % 1;
    const normPhase = phase < 0 ? phase + 1 : phase;
    const dashOffset = -(normPhase * 92 - 14);
    ctx.save();
    ctx.lineDashOffset = dashOffset;
    ctx.setLineDash([14, 140]);
    traceSpecularArc(ctx);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)';
    ctx.lineWidth = 1.9;
    ctx.stroke();
    ctx.setLineDash([7, 147]);
    ctx.lineDashOffset = dashOffset - 3.5;
    traceSpecularArc(ctx);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 0.95;
    ctx.stroke();
    ctx.restore();
  }

  // 6) Forged scroll finial bead at prow tip & small heel cap
  ctx.fillStyle = isFar ? '#7FA0C2' : STEEL_PALETTE.nearSpecular;
  ctx.beginPath();
  ctx.arc(29.9, -3.1, isFar ? 0.8 : 1.05, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = isFar ? '#5A7593' : STEEL_PALETTE.nearBodyHigh;
  ctx.beginPath();
  ctx.arc(-34.6, 5.8, isFar ? 0.65 : 0.85, 0, Math.PI * 2);
  ctx.fill();

  // 7) Subtle forged mounting pads where struts land
  drawAnchorPads(ctx, isFar);

  ctx.restore();
}

/**
 * Draw cool-white ice-surface reflection arc directly along the y = +10 contact line.
 * Pure gradient strokes — zero shadowBlur.
 */
function drawIceReflection(ctx, t) {
  ctx.save();
  ctx.lineCap = 'round';

  const runnerGrads = typeof ctx.createLinearGradient === 'function'
    ? getRunnerGradients(ctx)
    : null;

  // Soft wide cool bounce strip on ice directly under the near runner bed
  ctx.beginPath();
  ctx.moveTo(-27.5, 10.25);
  ctx.lineTo(20.5, 10.25);
  ctx.strokeStyle = runnerGrads ? runnerGrads.bounce : STEEL_PALETTE.iceGlowSoft;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Sharp ice-surface cool-white specular arc climbing slightly up the front bevel
  const shimmer = 0.72 + 0.18 * Math.sin((Number.isFinite(t) ? t : 0) * 2.4);
  ctx.save();
  ctx.globalAlpha *= shimmer;
  traceIceReflectionArc(ctx);
  ctx.strokeStyle = runnerGrads ? runnerGrads.arc : 'rgba(238, 248, 255, 0.85)';
  ctx.lineWidth = 0.78;
  ctx.stroke();
  ctx.restore();

  // R8-W2-02 (1B-3): Short warm-gold afterglow stroke at upturned front scroll tip (zero new gradients, zero shadowBlur)
  ctx.beginPath();
  ctx.moveTo(29.8, 6.7);
  ctx.quadraticCurveTo(33.4, 3.6, 34.2, -1.6);
  ctx.strokeStyle = 'rgba(255, 212, 132, 0.28)';
  ctx.lineWidth = 0.95;
  ctx.stroke();

  ctx.restore();
}

/**
 * Render dual curved cold-steel sleigh runners into a Canvas2D context.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} [opts]
 * @param {number} [opts.x=0] - World X position of hull bottom midpoint
 * @param {number} [opts.y=0] - World Y position of hull bottom midpoint
 * @param {number} [opts.scale=1] - Uniform scale factor
 * @param {number} [opts.tilt=0] - Rotation angle in radians
 * @param {number} [opts.t=0] - Time parameter (seconds) for subtle steel glint shimmer
 * @returns {Array<{x:number, y:number, topY:number, layer:'far'|'near', role:'rear'|'mid'|'front'}>}
 */
export function drawSleighRunners(ctx, opts = {}) {
  const {
    x = 0,
    y = 0,
    scale = 1,
    tilt = 0,
    t = 0,
  } = opts || {};

  const strutAnchors = buildStrutAnchors();

  ctx.save();
  ctx.translate(x, y);
  if (tilt) {
    ctx.rotate(tilt);
  }
  if (scale !== 1) {
    ctx.scale(scale, scale);
  }

  // Far runner first for depth layering
  drawSingleRunner(ctx, FAR_OFFSET.x, FAR_OFFSET.y, true, t);

  // Near runner foreground
  drawSingleRunner(ctx, NEAR_OFFSET.x, NEAR_OFFSET.y, false, t);

  // Cool-white ice-surface reflection arc along y = +10
  drawIceReflection(ctx, t);

  ctx.restore();

  return strutAnchors;
}
