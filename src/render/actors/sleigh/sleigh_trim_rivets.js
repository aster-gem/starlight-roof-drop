/**
 * src/render/actors/sleigh/sleigh_trim_rivets.js
 * Atomic sub-part REF-SUB-SL-04:
 * Sleigh metal edge trim, front/rear corner guards, and brass dome rivets.
 *
 * Unified local coordinate system:
 *   - Origin (0, 0): bottom center of the sleigh hull
 *   - Length: x in [-36, +36]
 *   - Height: y in [-20, 0]
 *
 * Pure zero-build ES module. Strictly NO ctx.shadowBlur.
 * All canvas state mutations are isolated with ctx.save()/ctx.restore().
 */

const DEFAULT_TRIM_PALETTE = Object.freeze({
  outlineDark: '#2A1F3D',
  metalDark: '#4B2E12',
  metalMid: '#8F6024',
  metalLight: '#C9963B',
  metalHighlight: '#F7E19C',
  brassShadow: '#3D2E54',
  brassDeep: '#6B4214',
  brassMid: '#C78E2E',
  brassBright: '#F0C75E',
  brassSpec: '#FFF8D6',
  steelSeam: 'rgba(42, 26, 48, 0.34)',
  rimGlint: 'rgba(255, 248, 214, 0.85)',
  contactShadow: 'rgba(42, 26, 48, 0.34)',
  crescentDark: 'rgba(42, 26, 48, 0.46)',
});

/**
 * Brass dome rivet coordinates in the unified sleigh local coordinate system
 * (origin (0, 0) at hull bottom center, x in [-36, +36], y in [-20, 0]).
 * 11 rivets total (>= 7 required):
 *   - 3 on rear stern corner guard & lower rear band
 *   - 3 along midship upper/lower trim rails
 *   - 5 along front waist & prow corner guard
 */
export const SLEIGH_RIVET_POINTS = Object.freeze([
  // Rear stern corner guard (3)
  Object.freeze({ x: -32.2, y: -14.8, r: 1.45, part: 'rear_guard' }),
  Object.freeze({ x: -30.5, y: -8.6, r: 1.4, part: 'rear_guard' }),
  Object.freeze({ x: -26.8, y: -2.4, r: 1.45, part: 'rear_guard' }),

  // Midship lower keel / rub-rail trim (3)
  Object.freeze({ x: -15.5, y: -1.6, r: 1.35, part: 'lower_trim' }),
  Object.freeze({ x: 0.0, y: -1.4, r: 1.4, part: 'lower_trim' }),
  Object.freeze({ x: 15.5, y: -1.6, r: 1.35, part: 'lower_trim' }),

  // Midship upper gunwale trim (2)
  Object.freeze({ x: -14.0, y: -9.4, r: 1.3, part: 'upper_trim' }),
  Object.freeze({ x: 8.5, y: -9.2, r: 1.3, part: 'upper_trim' }),

  // Front prow corner guard (3)
  Object.freeze({ x: 26.8, y: -2.4, r: 1.45, part: 'front_guard' }),
  Object.freeze({ x: 30.8, y: -9.0, r: 1.45, part: 'front_guard' }),
  Object.freeze({ x: 32.8, y: -15.2, r: 1.5, part: 'front_guard' }),
]);

const _trimGradCache = new WeakMap();

function getTrimGradients(ctx, pal) {
  if (typeof ctx.createLinearGradient !== 'function' || typeof ctx.createRadialGradient !== 'function') {
    return null;
  }
  let byPal = _trimGradCache.get(ctx);
  if (!byPal) {
    byPal = new Map();
    _trimGradCache.set(ctx, byPal);
  }
  const key = `${pal.metalHighlight}|${pal.metalLight}|${pal.metalMid}|${pal.metalDark}|${pal.brassSpec}|${pal.brassBright}|${pal.brassMid}|${pal.brassDeep}`;
  let entry = byPal.get(key);
  if (entry) return entry;

  const upper = ctx.createLinearGradient(0, -18.5, 0, -8.5);
  upper.addColorStop(0, pal.metalHighlight);
  upper.addColorStop(0.45, pal.metalLight);
  upper.addColorStop(1, pal.metalDark);

  const gunwaleRim = ctx.createLinearGradient(-34.2, -18.0, 34.4, -18.2);
  gunwaleRim.addColorStop(0, '#B9C8F5');
  gunwaleRim.addColorStop(0.55, pal.metalHighlight);
  gunwaleRim.addColorStop(1, '#F7E1A8');

  const lower = ctx.createLinearGradient(0, -3.6, 0, 0);
  lower.addColorStop(0, pal.metalLight);
  lower.addColorStop(0.5, pal.metalMid);
  lower.addColorStop(1, pal.metalDark);

  const rearPlate = ctx.createLinearGradient(-35.5, -18.5, -24.5, -1.0);
  rearPlate.addColorStop(0, pal.metalHighlight);
  rearPlate.addColorStop(0.28, pal.metalLight);
  rearPlate.addColorStop(0.72, pal.metalMid);
  rearPlate.addColorStop(1, pal.metalDark);

  const frontPlate = ctx.createLinearGradient(35.8, -19.0, 24.5, -0.8);
  frontPlate.addColorStop(0, pal.metalHighlight);
  frontPlate.addColorStop(0.3, pal.metalLight);
  frontPlate.addColorStop(0.75, pal.metalMid);
  frontPlate.addColorStop(1, pal.metalDark);

  const rivetDome = ctx.createRadialGradient(-0.3, -0.32, 0.08, 0.1, 0.12, 1.05);
  rivetDome.addColorStop(0, pal.brassSpec);
  rivetDome.addColorStop(0.28, pal.brassBright);
  rivetDome.addColorStop(0.68, pal.brassMid);
  rivetDome.addColorStop(1, pal.brassDeep);

  entry = { upper, gunwaleRim, lower, rearPlate, frontPlate, rivetDome };
  byPal.set(key, entry);
  return entry;
}

function resolvePalette(opts) {
  const livery = opts && opts.livery && typeof opts.livery === 'object' ? opts.livery : null;
  const custom = opts && opts.palette && typeof opts.palette === 'object' ? opts.palette : null;
  return {
    outlineDark: (custom && custom.outlineDark) || DEFAULT_TRIM_PALETTE.outlineDark,
    metalDark: (custom && custom.metalDark) || (livery && livery.brassBase) || DEFAULT_TRIM_PALETTE.metalDark,
    metalMid: (custom && custom.metalMid) || (livery && livery.trimColor) || DEFAULT_TRIM_PALETTE.metalMid,
    metalLight: (custom && custom.metalLight) || (livery && livery.brassMid) || DEFAULT_TRIM_PALETTE.metalLight,
    metalHighlight: (custom && custom.metalHighlight) || (livery && livery.trimHighlight) || DEFAULT_TRIM_PALETTE.metalHighlight,
    brassShadow: (custom && custom.brassShadow) || DEFAULT_TRIM_PALETTE.brassShadow,
    brassDeep: (custom && custom.brassDeep) || DEFAULT_TRIM_PALETTE.brassDeep,
    brassMid: (custom && custom.brassMid) || (livery && livery.brassMid) || DEFAULT_TRIM_PALETTE.brassMid,
    brassBright: (custom && custom.brassBright) || (livery && livery.brassHighlight) || DEFAULT_TRIM_PALETTE.brassBright,
    brassSpec: (custom && custom.brassSpec) || DEFAULT_TRIM_PALETTE.brassSpec,
    steelSeam: (custom && custom.steelSeam) || DEFAULT_TRIM_PALETTE.steelSeam,
    rimGlint: (custom && custom.rimGlint) || DEFAULT_TRIM_PALETTE.rimGlint,
    contactShadow: (custom && custom.contactShadow) || DEFAULT_TRIM_PALETTE.contactShadow,
    crescentDark: (custom && custom.crescentDark) || DEFAULT_TRIM_PALETTE.crescentDark,
  };
}

/**
 * Trace the upper gunwale trim centerline from rear backrest tip (-34, -18.5)
 * dipping through the seat waist and rising to the front prow tip (+34.5, -18.8).
 */
function traceUpperGunwale(ctx) {
  ctx.beginPath();
  ctx.moveTo(-34.2, -18.0);
  ctx.bezierCurveTo(-29.0, -17.0, -23.5, -10.8, -16.5, -9.4);
  ctx.lineTo(10.5, -9.2);
  ctx.bezierCurveTo(18.5, -9.2, 23.0, -13.8, 28.5, -16.8);
  ctx.quadraticCurveTo(32.0, -18.4, 34.4, -18.2);
}

/**
 * Trace the lower keel/rub-rail trim band hugging y = 0 at hull bottom center.
 */
function traceLowerKeelTrim(ctx) {
  ctx.beginPath();
  ctx.moveTo(-29.2, -3.2);
  ctx.bezierCurveTo(-24.0, -0.9, -15.0, -0.35, 0.0, -0.35);
  ctx.bezierCurveTo(15.0, -0.35, 24.0, -0.9, 29.2, -3.2);
}

/**
 * Draw continuous metal trim bands along the upper gunwale and lower keel rail.
 */
function drawMetalTrimBands(ctx, pal, grads) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // --- Upper gunwale metal band ---
  // Dark outer backing / bevel border
  traceUpperGunwale(ctx);
  ctx.strokeStyle = pal.outlineDark;
  ctx.lineWidth = 3.8;
  ctx.stroke();

  // Primary metallic brass band
  traceUpperGunwale(ctx);
  ctx.strokeStyle = grads ? grads.upper : pal.metalLight;
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Inner recessed groove shadow line
  ctx.save();
  ctx.translate(0, 0.85);
  traceUpperGunwale(ctx);
  ctx.strokeStyle = pal.steelSeam;
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.restore();

  // Crisp top specular ridge highlight
  ctx.save();
  ctx.translate(0, -0.75);
  traceUpperGunwale(ctx);
  ctx.strokeStyle = grads ? grads.gunwaleRim : pal.metalHighlight;
  ctx.lineWidth = 0.95;
  ctx.stroke();
  ctx.restore();

  // --- Lower keel / rub-rail metal band ---
  traceLowerKeelTrim(ctx);
  ctx.strokeStyle = pal.outlineDark;
  ctx.lineWidth = 3.6;
  ctx.stroke();

  traceLowerKeelTrim(ctx);
  ctx.strokeStyle = grads ? grads.lower : pal.metalMid;
  ctx.lineWidth = 2.7;
  ctx.stroke();

  // Top catchlight on lower rail
  ctx.save();
  ctx.translate(0, -0.7);
  traceLowerKeelTrim(ctx);
  ctx.strokeStyle = pal.metalHighlight;
  ctx.lineWidth = 0.75;
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/**
 * Draw sculpted rear stern metal corner guard wrapping x in [-35.5, -24.5], y in [-18.8, -0.8].
 */
function drawRearCornerGuard(ctx, pal, grads) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Outer forged plate silhouette
  ctx.beginPath();
  ctx.moveTo(-34.6, -18.6);
  ctx.quadraticCurveTo(-36.0, -14.0, -34.2, -8.2);
  ctx.bezierCurveTo(-32.8, -3.8, -29.8, -1.0, -24.5, -0.6);
  ctx.lineTo(-24.2, -4.4);
  ctx.bezierCurveTo(-27.8, -4.8, -29.2, -6.8, -29.8, -10.5);
  ctx.quadraticCurveTo(-30.5, -14.4, -29.6, -16.8);
  ctx.lineTo(-34.6, -18.6);
  ctx.closePath();

  ctx.fillStyle = grads ? grads.rearPlate : pal.metalMid;
  ctx.fill();
  ctx.strokeStyle = pal.outlineDark;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Inner chamfered bevel highlight along outer curve
  ctx.beginPath();
  ctx.moveTo(-33.8, -17.3);
  ctx.quadraticCurveTo(-34.9, -13.4, -33.2, -8.3);
  ctx.bezierCurveTo(-31.8, -4.5, -29.2, -2.0, -25.2, -1.6);
  ctx.strokeStyle = pal.rimGlint;
  ctx.lineWidth = 0.85;
  ctx.stroke();

  // Subtle recessed inner seam line
  ctx.beginPath();
  ctx.moveTo(-30.6, -15.8);
  ctx.quadraticCurveTo(-31.4, -12.6, -30.5, -9.2);
  ctx.bezierCurveTo(-29.7, -6.2, -28.0, -4.6, -24.9, -4.0);
  ctx.strokeStyle = pal.steelSeam;
  ctx.lineWidth = 0.65;
  ctx.stroke();

  ctx.restore();
}

/**
 * Draw sculpted front prow metal corner guard wrapping x in [24.2, 35.8], y in [-19.2, -0.6].
 */
function drawFrontCornerGuard(ctx, pal, grads) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Outer forged prow cap silhouette with graceful upturned nose
  ctx.beginPath();
  ctx.moveTo(34.9, -19.0);
  ctx.quadraticCurveTo(36.1, -14.2, 34.6, -8.4);
  ctx.bezierCurveTo(33.2, -3.6, 29.8, -0.9, 24.4, -0.6);
  ctx.lineTo(24.0, -4.5);
  ctx.bezierCurveTo(27.8, -4.9, 29.5, -7.2, 30.2, -10.8);
  ctx.quadraticCurveTo(30.9, -14.6, 29.8, -17.0);
  ctx.lineTo(34.9, -19.0);
  ctx.closePath();

  ctx.fillStyle = grads ? grads.frontPlate : pal.metalMid;
  ctx.fill();
  ctx.strokeStyle = pal.outlineDark;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Ornate nose ridge highlight along the curved prow
  ctx.beginPath();
  ctx.moveTo(34.1, -17.7);
  ctx.quadraticCurveTo(35.0, -13.6, 33.6, -8.4);
  ctx.bezierCurveTo(32.2, -4.4, 29.2, -1.9, 25.1, -1.6);
  ctx.strokeStyle = pal.rimGlint;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // R8-W2-02 (1B-3): Warm amber rim reflection along upper outer prow arc (zero new gradients, zero shadowBlur)
  ctx.beginPath();
  ctx.moveTo(34.7, -18.7);
  ctx.quadraticCurveTo(35.8, -14.2, 34.5, -9.2);
  ctx.strokeStyle = 'rgba(255, 218, 138, 0.52)';
  ctx.lineWidth = 0.85;
  ctx.stroke();

  // Recessed stepped flange seam
  ctx.beginPath();
  ctx.moveTo(30.8, -16.1);
  ctx.quadraticCurveTo(31.7, -12.8, 30.8, -9.4);
  ctx.bezierCurveTo(29.9, -6.3, 28.1, -4.6, 24.8, -4.0);
  ctx.strokeStyle = pal.steelSeam;
  ctx.lineWidth = 0.65;
  ctx.stroke();

  // Prow finial cap bead
  ctx.beginPath();
  ctx.arc(34.5, -18.5, 1.35, 0, Math.PI * 2);
  ctx.fillStyle = pal.brassMid;
  ctx.fill();
  ctx.strokeStyle = pal.outlineDark;
  ctx.lineWidth = 0.7;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(34.1, -18.9, 0.48, 0, Math.PI * 2);
  ctx.fillStyle = pal.brassSpec;
  ctx.fill();

  ctx.restore();
}

/**
 * Draw a single 3D brass dome rivet with:
 *   1. Tight recessed contact shadow (zero shadowBlur)
 *   2. Dark bronze outer flange
 *   3. Radial-gradient convex brass dome
 *   4. Explicit lower-right dark crescent shadow (暗月牙)
 *   5. Crisp upper-left specular highlight dot (高光点)
 */
function drawBrassDomeRivet(ctx, x, y, r, pal, grads) {
  ctx.save();

  // 1. Contact shadow beneath lower-right edge of the dome
  ctx.beginPath();
  ctx.arc(x + r * 0.22, y + r * 0.28, r * 1.05, 0, Math.PI * 2);
  ctx.fillStyle = pal.contactShadow;
  ctx.fill();

  // 2. Dark bronze seating ring / outline
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = pal.brassShadow;
  ctx.fill();

  // 3. Convex radial-gradient brass dome (shared unit gradient scaled to r)
  const domeR = r * 0.84;
  ctx.beginPath();
  ctx.arc(x, y, domeR, 0, Math.PI * 2);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r || 1, r || 1);
  ctx.fillStyle = grads ? grads.rivetDome : pal.brassMid;
  ctx.fill();
  ctx.restore();

  // 4. Lower-right dark crescent shadow (暗月牙) for crisp spherical volume
  ctx.beginPath();
  ctx.arc(x, y, domeR * 0.86, Math.PI * 0.08, Math.PI * 0.88);
  ctx.strokeStyle = pal.crescentDark;
  ctx.lineWidth = Math.max(0.32, r * 0.24);
  ctx.lineCap = 'round';
  ctx.stroke();

  // 5. Crisp upper-left specular highlight dot (高光点)
  ctx.beginPath();
  ctx.arc(x - r * 0.32, y - r * 0.33, Math.max(0.28, r * 0.27), 0, Math.PI * 2);
  ctx.fillStyle = pal.brassSpec;
  ctx.fill();

  // Subtle secondary top-left micro-glint arc
  ctx.beginPath();
  ctx.arc(x, y, domeR * 0.84, Math.PI * 1.08, Math.PI * 1.38);
  ctx.strokeStyle = pal.rimGlint;
  ctx.lineWidth = Math.max(0.18, r * 0.12);
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.restore();
}

/**
 * Draw sleigh metal edge trim, front/rear corner guards, and brass dome rivets.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} [opts]
 * @param {number} [opts.x=0] - Translation X in caller space
 * @param {number} [opts.y=0] - Translation Y in caller space
 * @param {number} [opts.scale=1] - Uniform scale factor
 * @param {number} [opts.rotation=0] - Rotation in radians
 * @param {number} [opts.alpha=1] - Opacity multiplier
 * @param {object} [opts.palette] - Optional color overrides
 * @param {object} [opts.livery] - Optional sleigh livery color object
 * @param {boolean} [opts.showTrim=true] - Render upper/lower metal trim bands
 * @param {boolean} [opts.showCornerGuards=true] - Render front & rear corner guards
 * @param {boolean} [opts.showRivets=true] - Render brass dome rivets
 */
export function drawSleighTrimRivets(ctx, opts = {}) {
  if (!ctx) return;

  const pal = resolvePalette(opts);
  const grads = getTrimGradients(ctx, pal);
  const ox = Number.isFinite(opts.x) ? opts.x : 0;
  const oy = Number.isFinite(opts.y) ? opts.y : 0;
  const scale = Number.isFinite(opts.scale) ? opts.scale : 1;
  const rotation = Number.isFinite(opts.rotation) ? opts.rotation : 0;
  const alpha = Number.isFinite(opts.alpha) ? opts.alpha : 1;
  const showTrim = opts.showTrim !== false;
  const showCornerGuards = opts.showCornerGuards !== false;
  const showRivets = opts.showRivets !== false;

  ctx.save();
  if (ox !== 0 || oy !== 0) ctx.translate(ox, oy);
  if (rotation !== 0) ctx.rotate(rotation);
  if (scale !== 1) ctx.scale(scale, scale);
  if (alpha !== 1) ctx.globalAlpha *= alpha;

  if (showTrim) {
    drawMetalTrimBands(ctx, pal, grads);
  }
  if (showCornerGuards) {
    drawRearCornerGuard(ctx, pal, grads);
    drawFrontCornerGuard(ctx, pal, grads);
  }
  if (showRivets) {
    for (let i = 0; i < SLEIGH_RIVET_POINTS.length; i++) {
      const pt = SLEIGH_RIVET_POINTS[i];
      drawBrassDomeRivet(ctx, pt.x, pt.y, pt.r, pal, grads);
    }
  }

  ctx.restore();
}
