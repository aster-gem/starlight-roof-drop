/**
 * M30-T02: Standalone J-shaped Candy Cane Renderer
 * Zero-build pure ES module. Zero drop-shadow blur.
 */

const STRIPE_ANGLE_RAD = (35 * Math.PI) / 180;
const TAN_STRIPE = Math.tan(STRIPE_ANGLE_RAD);

const PALETTE = {
  cream: '#FFF5DC',
  red: '#C93B4B',
  redEdge: '#A92D3C',
  outline: '#6B222B',
  highlight: 'rgba(255, 255, 255, 0.72)',
  innerRim: 'rgba(255, 255, 255, 0.35)',
  shade: 'rgba(107, 34, 43, 0.14)',
  bow: '#3C8D6E',
  bowDark: '#265E49',
  bowLight: '#58B490',
  crumbWhite: '#FFFFFF',
  crumbCream: '#FFF5DC',
  crumbPink: '#F7D4DC',
};

/**
 * Traces the centerline path of the rounded J-shaped candy cane.
 * Orientation: hook arches over the top, straight stem runs down on the right.
 */
function traceCenterline(ctx, hookR, arcY, stemBottomY, tipBottomY) {
  ctx.beginPath();
  ctx.moveTo(hookR, stemBottomY);
  ctx.lineTo(hookR, arcY);
  ctx.arc(0, arcY, hookR, 0, Math.PI, true);
  ctx.lineTo(-hookR, tipBottomY);
}

/**
 * Traces the exact closed outer boundary of the candy cane tube so ctx.clip()
 * matches a round-capped stroke with zero self-intersection.
 */
function traceClosedOutline(ctx, hookR, tubeR, arcY, stemBottomY, tipBottomY) {
  const innerR = Math.max(0.5, hookR - tubeR);
  const outerR = hookR + tubeR;

  ctx.beginPath();
  // Bottom cap of the straight stem (right side -> left side)
  ctx.arc(hookR, stemBottomY, tubeR, 0, Math.PI, false);
  // Inner (left) edge of straight stem going up
  ctx.lineTo(hookR - tubeR, arcY);
  // Inner semicircle of the top hook
  ctx.arc(0, arcY, innerR, 0, Math.PI, true);
  // Inner (right) edge of the short hook tip going down
  ctx.lineTo(-hookR + tubeR, tipBottomY);
  // Rounded cap of the hook tip (right side -> left side)
  ctx.arc(-hookR, tipBottomY, tubeR, 0, Math.PI, false);
  // Outer (left) edge of the short hook tip going up
  ctx.lineTo(-hookR - tubeR, arcY);
  // Outer semicircle of the top hook
  ctx.arc(0, arcY, outerR, Math.PI, 0, false);
  // Outer (right) edge of the straight stem going down
  ctx.lineTo(hookR + tubeR, stemBottomY);
  ctx.closePath();
}

/**
 * Evaluates position (px, py) and unit outward normal (nx, ny) at arc-length s
 * along the J candy cane centerline.
 * s = 0 starts at the stem bottom and increases up the stem, around the hook,
 * and down the tip.
 */
function sampleCenterline(s, hookR, arcY, stemBottomY, tipBottomY) {
  const stemLen = stemBottomY - arcY;
  const arcLen = Math.PI * hookR;
  const tipLen = tipBottomY - arcY;

  if (s <= stemLen) {
    // Straight right stem going up; tangent = (0, -1), outward normal = (1, 0)
    return {
      px: hookR,
      py: stemBottomY - s,
      nx: 1,
      ny: 0,
    };
  }
  if (s <= stemLen + arcLen) {
    // Top semicircular hook, theta goes 0 -> PI (counter-clockwise)
    const theta = (s - stemLen) / hookR;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    return {
      px: hookR * cosT,
      py: arcY - hookR * sinT,
      nx: cosT,
      ny: -sinT,
    };
  }
  // Short left tip going down; tangent = (0, 1), outward normal = (-1, 0)
  const localS = Math.min(tipLen, s - stemLen - arcLen);
  return {
    px: -hookR,
    py: arcY + localS,
    nx: -1,
    ny: 0,
  };
}

/**
 * Clamps arc-length s while extrapolating linearly past the ends so stripes
 * cover the rounded caps completely without pinching.
 */
function sampleCenterlineExtended(s, hookR, arcY, stemBottomY, tipBottomY) {
  const totalLen = (stemBottomY - arcY) + Math.PI * hookR + (tipBottomY - arcY);
  if (s < 0) {
    return { px: hookR, py: stemBottomY - s, nx: 1, ny: 0 };
  }
  if (s > totalLen) {
    const over = s - totalLen;
    return { px: -hookR, py: tipBottomY + over, nx: -1, ny: 0 };
  }
  return sampleCenterline(s, hookR, arcY, stemBottomY, tipBottomY);
}

/**
 * Draws equidistant 35° red-and-white spiral stripes inside the active clip.
 * Each stripe wraps smoothly along the centerline's local frame (s, normal)
 * so the bend stays continuous and crisp with zero aliasing seams.
 */
function drawSpiralStripes(ctx, hookR, tubeR, arcY, stemBottomY, tipBottomY) {
  const stemLen = stemBottomY - arcY;
  const arcLen = Math.PI * hookR;
  const tipLen = tipBottomY - arcY;
  const totalLen = stemLen + arcLen + tipLen;

  const pitch = tubeR * 1.48;
  const redHalfW = pitch * 0.24;
  const slantOffset = tubeR * TAN_STRIPE;
  const reach = tubeR * 1.18;
  const step = Math.max(0.015 * tubeR, 0.4);
  const startS = -tubeR * 1.6;
  const endS = totalLen + tubeR * 1.6;

  // Centerline-following 35° ribbon bands
  ctx.fillStyle = PALETTE.red;

  for (let c = startS; c <= endS; c += pitch) {
    const s0 = c - redHalfW;
    const s1 = c + redHalfW;

    // Sample outer edge (u = +reach, shifted by +slantOffset along s)
    // and inner edge (u = -reach, shifted by -slantOffset along s)
    // using a continuous smooth polyline across the tube cross-section.
    const samples = 10;
    ctx.beginPath();

    // Forward pass: trailing edge of stripe from inner to outer
    for (let i = 0; i <= samples; i++) {
      const f = i / samples; // 0 (inner) -> 1 (outer)
      const u = -reach + f * 2 * reach;
      const sOff = (u / tubeR) * slantOffset;
      const pt = sampleCenterlineExtended(s0 + sOff, hookR, arcY, stemBottomY, tipBottomY);
      const vx = pt.px + pt.nx * u;
      const vy = pt.py + pt.ny * u;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }

    // Return pass: leading edge of stripe from outer back to inner
    for (let i = samples; i >= 0; i--) {
      const f = i / samples; // 1 (outer) -> 0 (inner)
      const u = -reach + f * 2 * reach;
      const sOff = (u / tubeR) * slantOffset;
      const pt = sampleCenterlineExtended(s1 + sOff, hookR, arcY, stemBottomY, tipBottomY);
      const vx = pt.px + pt.nx * u;
      const vy = pt.py + pt.ny * u;
      ctx.lineTo(vx, vy);
    }

    ctx.closePath();
    ctx.fill();

    // Subtle crisp lower-edge pinstripe to separate red from cream on low-contrast displays
    ctx.strokeStyle = PALETTE.redEdge;
    ctx.lineWidth = Math.max(0.6, tubeR * 0.035);
    ctx.lineJoin = 'round';
    ctx.stroke();

    void step;
  }
}

/**
 * Draws a mini holly-green bow (#3C8D6E) mounted on the upper stem neck.
 */
function drawHollyBow(ctx, bx, by, r, strokeW) {
  const s = r * 0.24;
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(0.18);

  const outlineW = Math.max(1.2, strokeW * 0.72);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Left & right drooping ribbon tails
  const drawTail = (dir) => {
    ctx.beginPath();
    ctx.moveTo(dir * s * 0.14, s * 0.1);
    ctx.quadraticCurveTo(dir * s * 0.56, s * 0.62, dir * s * 0.72, s * 1.15);
    ctx.lineTo(dir * s * 0.36, s * 0.98);
    ctx.lineTo(dir * s * 0.22, s * 1.2);
    ctx.quadraticCurveTo(dir * s * 0.18, s * 0.64, dir * s * 0.04, s * 0.16);
    ctx.closePath();
    ctx.fillStyle = PALETTE.bow;
    ctx.fill();
    ctx.strokeStyle = PALETTE.bowDark;
    ctx.lineWidth = outlineW;
    ctx.stroke();
  };

  drawTail(-1);
  drawTail(1);

  // Left & right ribbon loops
  const drawLoop = (dir) => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(
      dir * s * 0.55,
      -s * 0.85,
      dir * s * 1.38,
      -s * 0.55,
      dir * s * 1.12,
      s * 0.16
    );
    ctx.bezierCurveTo(
      dir * s * 0.92,
      s * 0.62,
      dir * s * 0.35,
      s * 0.34,
      0,
      s * 0.08
    );
    ctx.closePath();
    ctx.fillStyle = PALETTE.bow;
    ctx.fill();

    // Inner crease highlight
    ctx.beginPath();
    ctx.moveTo(dir * s * 0.28, -s * 0.1);
    ctx.quadraticCurveTo(dir * s * 0.72, -s * 0.32, dir * s * 0.84, -s * 0.04);
    ctx.strokeStyle = PALETTE.bowLight;
    ctx.lineWidth = Math.max(0.9, s * 0.12);
    ctx.stroke();

    // Crisp outer border
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(
      dir * s * 0.55,
      -s * 0.85,
      dir * s * 1.38,
      -s * 0.55,
      dir * s * 1.12,
      s * 0.16
    );
    ctx.bezierCurveTo(
      dir * s * 0.92,
      s * 0.62,
      dir * s * 0.35,
      s * 0.34,
      0,
      s * 0.08
    );
    ctx.closePath();
    ctx.strokeStyle = PALETTE.bowDark;
    ctx.lineWidth = outlineW;
    ctx.stroke();
  };

  drawLoop(-1);
  drawLoop(1);

  // Center knot
  ctx.beginPath();
  ctx.arc(0, s * 0.02, s * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.bow;
  ctx.fill();
  ctx.strokeStyle = PALETTE.bowDark;
  ctx.lineWidth = outlineW;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(-s * 0.08, -s * 0.06, s * 0.09, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.bowLight;
  ctx.fill();

  ctx.restore();
}

/**
 * Deterministic frosting crumbs bursting outward when bounceFlash > 0.
 */
function drawFrostingCrumbs(ctx, r, hookR, tubeR, arcY, stemBottomY, tipBottomY, flash, t) {
  const totalLen = (stemBottomY - arcY) + Math.PI * hookR + (tipBottomY - arcY);
  const count = 12;
  const alpha = Math.min(1, 0.35 + flash * 0.65);

  ctx.save();
  for (let i = 0; i < count; i++) {
    const seed = (i * 0.6180339887) % 1;
    const s = ((i + 0.35) / count) * totalLen;
    const pt = sampleCenterline(s, hookR, arcY, stemBottomY, tipBottomY);

    // Burst along the outer normal with gentle time drift
    const drift = 0.08 * Math.sin(t * 9 + i * 2.1);
    const dist = tubeR + r * (0.1 + flash * (0.28 + seed * 0.22) + drift * flash);
    const px = pt.px + pt.nx * dist;
    const py = pt.py + pt.ny * dist;

    const crumbR = r * (0.028 + seed * 0.032) * (0.55 + flash * 0.55);
    const color = i % 3 === 0 ? PALETTE.crumbWhite : i % 3 === 1 ? PALETTE.crumbCream : PALETTE.crumbPink;

    ctx.globalAlpha = alpha * (0.7 + seed * 0.3);
    ctx.fillStyle = color;

    if (i % 2 === 0) {
      // Crisp 4-point sugar crystal spark
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(t * 2.5 + i * 0.9);
      ctx.beginPath();
      ctx.moveTo(0, -crumbR * 1.45);
      ctx.lineTo(crumbR * 0.55, -crumbR * 0.55);
      ctx.lineTo(crumbR * 1.45, 0);
      ctx.lineTo(crumbR * 0.55, crumbR * 0.55);
      ctx.lineTo(0, crumbR * 1.45);
      ctx.lineTo(-crumbR * 0.55, crumbR * 0.55);
      ctx.lineTo(-crumbR * 1.45, 0);
      ctx.lineTo(-crumbR * 0.55, -crumbR * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      // Round frosting crumb
      ctx.beginPath();
      ctx.arc(px, py, crumbR, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Pure canvas renderer for a J-shaped candy cane toy.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x Center X coordinate
 * @param {number} y Center Y coordinate
 * @param {number} r Nominal radius / half-size
 * @param {{ angle?: number, bounceFlash?: number, t?: number }} [opts]
 */
export function drawCandyCane(ctx, x, y, r, opts = {}) {
  if (!ctx || !Number.isFinite(r) || r <= 0) return;

  const angle = Number.isFinite(opts?.angle) ? opts.angle : 0;
  const bounceFlash = Math.max(0, Math.min(1, Number.isFinite(opts?.bounceFlash) ? opts.bounceFlash : 0));
  const t = Number.isFinite(opts?.t) ? opts.t : 0;

  const hookR = r * 0.34;
  const tubeR = r * 0.22;
  const tubeW = tubeR * 2;
  const arcY = -r * 0.33;
  const stemBottomY = r * 0.67;
  const tipBottomY = -r * 0.11;
  const outlineExtra = Math.max(2, r * 0.09);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // 1. Rounded J-shaped candy cane silhouette (double-layer round-cap stroke)
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  traceCenterline(ctx, hookR, arcY, stemBottomY, tipBottomY);
  ctx.strokeStyle = PALETTE.outline;
  ctx.lineWidth = tubeW + outlineExtra;
  ctx.stroke();

  ctx.strokeStyle = PALETTE.cream;
  ctx.lineWidth = tubeW;
  ctx.stroke();

  // 2. save -> clip along the cane outline, then draw equidistant 35° spiral stripes
  ctx.save();
  traceClosedOutline(ctx, hookR, tubeR, arcY, stemBottomY, tipBottomY);
  ctx.clip();

  // Base cream fill guarantees clean round caps under stripes
  ctx.fillStyle = PALETTE.cream;
  ctx.fill();

  drawSpiralStripes(ctx, hookR, tubeR, arcY, stemBottomY, tipBottomY);

  // Subtle cylindrical shadow on the inner/bottom-right edge
  ctx.beginPath();
  ctx.moveTo(hookR - tubeR * 0.68, stemBottomY + tubeR * 0.5);
  ctx.lineTo(hookR - tubeR * 0.68, arcY);
  ctx.arc(0, arcY, Math.max(1, hookR - tubeR * 0.68), 0, Math.PI, true);
  ctx.lineTo(-hookR + tubeR * 0.68, tipBottomY + tubeR * 0.5);
  ctx.strokeStyle = PALETTE.shade;
  ctx.lineWidth = tubeR * 0.52;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Bounce flash inner crisp sheen (crisp flat overlay)
  if (bounceFlash > 0) {
    ctx.fillStyle = `rgba(255, 255, 255, ${(bounceFlash * 0.48).toFixed(3)})`;
    traceClosedOutline(ctx, hookR, tubeR, arcY, stemBottomY, tipBottomY);
    ctx.fill();
  }

  ctx.restore();

  // 3. Outer cylindrical hard-candy highlight arc + rounded end-cap glints
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = PALETTE.highlight;
  ctx.lineWidth = Math.max(1.5, tubeR * 0.34);

  const hlOffset = tubeR * 0.46;
  ctx.beginPath();
  ctx.moveTo(hookR + hlOffset, stemBottomY - tubeR * 0.18);
  ctx.lineTo(hookR + hlOffset, arcY);
  ctx.arc(0, arcY, hookR + hlOffset, 0, Math.PI, true);
  ctx.lineTo(-hookR - hlOffset, tipBottomY - tubeR * 0.18);
  ctx.stroke();

  // Small crisp glint dot near top-left of the curved hook
  ctx.fillStyle = PALETTE.highlight;
  ctx.beginPath();
  ctx.arc(-hookR * 0.72 - hlOffset * 0.55, arcY - hookR * 0.72 - hlOffset * 0.55, Math.max(1.1, tubeR * 0.16), 0, Math.PI * 2);
  ctx.fill();

  // Soft opposite rim highlight for rounded cylindrical end caps
  ctx.strokeStyle = PALETTE.innerRim;
  ctx.lineWidth = Math.max(1, tubeR * 0.16);
  ctx.beginPath();
  ctx.arc(hookR, stemBottomY, tubeR * 0.62, Math.PI * 0.18, Math.PI * 0.72, false);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-hookR, tipBottomY, tubeR * 0.62, Math.PI * 0.18, Math.PI * 0.72, false);
  ctx.stroke();
  ctx.restore();

  // 4. Mini holly-green bow (#3C8D6E) at the top neck of the cane
  drawHollyBow(ctx, hookR, arcY + r * 0.1, r, outlineExtra * 0.55);

  // 5. Frosting crumbs bursting along the outer side when bounceFlash > 0
  if (bounceFlash > 0) {
    drawFrostingCrumbs(ctx, r, hookR, tubeR, arcY, stemBottomY, tipBottomY, bounceFlash, t);
  }

  ctx.restore();
}

export default drawCandyCane;
