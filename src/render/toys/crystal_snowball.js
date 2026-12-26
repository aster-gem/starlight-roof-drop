/**
 * M30-T04: Crystal Snowball (三层雪晶滚雪球)
 * Standalone zero-build pure ES module.
 * Pure layered alpha compositing only (no blur-filter APIs used).
 */

const TAU = Math.PI * 2;
const LIGHT_DIR_X = -0.70710678;
const LIGHT_DIR_Y = -0.70710678;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Deterministic 32-bit hash in [0, 1). */
function hash01(seed) {
  let n = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Smooth angular distance cosine alignment against the top-left light source. */
function lightAlignment(angle) {
  const nx = Math.cos(angle);
  const ny = Math.sin(angle);
  return clamp(nx * LIGHT_DIR_X + ny * LIGHT_DIR_Y, 0, 1);
}

/**
 * Compute deterministic thrown snow crumb particle states from rollDist.
 * Returned coordinates are relative to the snowball center (x, y).
 *
 * @param {number} r Snowball radius.
 * @param {object} [opts]
 * @returns {Array<{dx:number, dy:number, size:number, alpha:number, life:number, stretch:number, angle:number}>}
 */
export function getSnowballCrumbParams(r, opts = {}) {
  const {
    rollDist = 0,
    vx = 1,
    t = 0,
    crumbCount = 8,
    crumbSpread = 1,
    crumbSize = 1,
    crumbSeed = 47,
    crumbArc = 1,
  } = opts;

  const count = Math.max(0, Math.floor(crumbCount));
  if (count === 0 || !(r > 0)) return [];

  // Travel direction sign: crumbs fly opposite to horizontal motion, upward and back.
  const travelSign = vx >= 0 ? 1 : -1;
  const backSign = -travelSign;
  const absRoll = Math.abs(rollDist);
  const cycleLen = Math.max(r * 1.15, 18);
  const speedScale = clamp(Math.abs(vx) / 140, 0.35, 1.35);

  const crumbs = [];
  for (let i = 0; i < count; i++) {
    const slotOffset = (i / count) * cycleLen;
    const rawPos = absRoll + slotOffset;
    const cycleIdx = Math.floor(rawPos / cycleLen);
    const life = (rawPos % cycleLen) / cycleLen; // 0 = spawn, 1 = faded

    const s0 = cycleIdx * 131 + i * 37 + crumbSeed * 17;
    const rSpeed = 0.68 + hash01(s0 + 1) * 0.64;
    const rLift = 0.65 + hash01(s0 + 2) * 0.7;
    const rSize = 0.55 + hash01(s0 + 3) * 0.9;
    const rWobble = (hash01(s0 + 4) - 0.5) * 0.22;

    // Emit from the rear-bottom contact rim and arc upward-backward.
    const spawnAngle = backSign > 0 ? 0.85 + rWobble : Math.PI - 0.85 + rWobble;
    const startX = Math.cos(spawnAngle) * r * 0.82;
    const startY = Math.sin(spawnAngle) * r * 0.88;

    const driftX = backSign * r * (0.42 + 1.15 * speedScale) * rSpeed * crumbSpread * life;
    const liftY = -r * (0.98 * rLift * crumbArc * life - 0.52 * life * life);
    const microBob = Math.sin(t * 7.5 + i * 1.9) * r * 0.015 * life;

    const alpha = Math.sin(Math.PI * clamp(life, 0, 1)) * 0.88 * (1 - life * 0.35);
    if (alpha <= 0.03) continue;

    crumbs.push({
      dx: startX + driftX,
      dy: startY + liftY + microBob,
      size: Math.max(0.8, r * (0.055 + 0.065 * rSize) * crumbSize * (1 - life * 0.45)),
      alpha,
      life,
      stretch: 1 + 0.35 * (1 - life),
      angle: Math.atan2(-rLift * crumbArc + life, backSign * rSpeed * crumbSpread),
    });
  }
  return crumbs;
}

/** Layer 1: Outer ice mist halo with pure transparent concentric layering. */
function drawOuterIceMistHalo(ctx, r, rotOuter, pulse) {
  // Soft radial mist envelope (pure alpha layering).
  const haloR = r * (1.42 + pulse * 0.04);
  const mistGrad = ctx.createRadialGradient(0, 0, r * 0.82, 0, 0, haloR);
  mistGrad.addColorStop(0.0, 'rgba(214, 243, 255, 0.36)');
  mistGrad.addColorStop(0.38, 'rgba(196, 232, 248, 0.22)');
  mistGrad.addColorStop(0.72, 'rgba(184, 217, 230, 0.09)');
  mistGrad.addColorStop(1.0, 'rgba(184, 217, 230, 0.0)');

  ctx.fillStyle = mistGrad;
  ctx.beginPath();
  ctx.arc(0, 0, haloR, 0, TAU);
  ctx.fill();

  // Concentric translucent mist rings + drifting wisp arcs rotating independently.
  ctx.save();
  ctx.rotate(rotOuter);

  const ringRadii = [1.08, 1.18, 1.29];
  const ringAlphas = [0.30, 0.18, 0.10];
  for (let i = 0; i < ringRadii.length; i++) {
    ctx.strokeStyle = `rgba(225, 246, 255, ${ringAlphas[i]})`;
    ctx.lineWidth = r * (0.055 - i * 0.012);
    ctx.beginPath();
    ctx.arc(0, 0, r * ringRadii[i], 0, TAU);
    ctx.stroke();
  }

  // Three asymmetric ice-mist wisp arcs so outer layer rotation is clearly legible.
  const arcCount = 3;
  for (let i = 0; i < arcCount; i++) {
    const baseA = (i * TAU) / arcCount;
    const span = 0.72 + (i % 2) * 0.22;
    const arcR = r * (1.13 + (i % 2) * 0.1);
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.34 - i * 0.05})`;
    ctx.lineWidth = r * 0.052;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, arcR, baseA, baseA + span);
    ctx.stroke();
  }

  // Faint outer frost motes anchored to the halo plane.
  const moteCount = 6;
  for (let i = 0; i < moteCount; i++) {
    const a = (i * TAU) / moteCount + 0.35;
    const dist = r * (1.14 + (i % 3) * 0.09);
    const mx = Math.cos(a) * dist;
    const my = Math.sin(a) * dist;
    ctx.fillStyle = `rgba(240, 251, 255, ${0.46 + (i % 2) * 0.22})`;
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(0.8, r * (0.032 + (i % 2) * 0.016)), 0, TAU);
    ctx.fill();
  }

  ctx.restore();
}

/** Build a smooth closed tapered ribbon polygon along a parametric spiral curve. */
function traceTaperedSpiralRibbon(ctx, rStart, rEnd, armAngle, twist, maxHalfWidth, steps, radialScale = 1, angleOffset = 0) {
  const left = [];
  const right = [];
  for (let s = 0; s <= steps; s++) {
    const u = s / steps;
    const rad = (rStart + (rEnd - rStart) * u) * radialScale;
    const theta = armAngle + angleOffset + u * twist;
    const cx = Math.cos(theta) * rad;
    const cy = Math.sin(theta) * rad;

    // Smooth tangent approximation via small delta.
    const dr = (rEnd - rStart) * radialScale;
    const tx = dr * Math.cos(theta) - rad * twist * Math.sin(theta);
    const ty = dr * Math.sin(theta) + rad * twist * Math.cos(theta);
    const tLen = Math.hypot(tx, ty) || 1;
    const nx = -ty / tLen;
    const ny = tx / tLen;

    const hw = maxHalfWidth * Math.sin(Math.PI * u);
    left.push([cx + nx * hw, cy + ny * hw]);
    right.push([cx - nx * hw, cy - ny * hw]);
  }

  ctx.beginPath();
  ctx.moveTo(left[0][0], left[0][1]);
  for (let i = 1; i < left.length; i++) {
    ctx.lineTo(left[i][0], left[i][1]);
  }
  for (let i = right.length - 1; i >= 0; i--) {
    ctx.lineTo(right[i][0], right[i][1]);
  }
  ctx.closePath();
}

/** Layer 2: Middle continuous spiral snow-grain texture (no segmented breaks or flicker). */
function drawSpiralSnowTexture(ctx, r, rotMid) {
  ctx.save();
  ctx.rotate(rotMid);

  const armCount = 3;
  const steps = 36;
  const rStart = r * 0.22;
  const rEnd = r * 0.96;
  const twist = Math.PI * 1.55;

  for (let arm = 0; arm < armCount; arm++) {
    const armAngle = (arm * TAU) / armCount;

    // Recessed ice-blue trough ribbon (seamless single polygon, zero cap overlap).
    traceTaperedSpiralRibbon(ctx, rStart, rEnd, armAngle, twist, r * 0.056, steps, 1.0, 0.0);
    ctx.fillStyle = 'rgba(104, 166, 200, 0.44)';
    ctx.fill();

    // Raised bright snow ridge ribbon slightly shifted inside the trough.
    traceTaperedSpiralRibbon(ctx, rStart, rEnd, armAngle, twist, r * 0.032, steps, 0.93, -0.04);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
    ctx.fill();

    // Deterministic snow-grain stipples nestled between spiral ridges.
    const grainCount = 4;
    for (let g = 0; g < grainCount; g++) {
      const u = 0.30 + (g / grainCount) * 0.56;
      const theta = armAngle + u * twist + 0.58;
      const gr = r * (0.34 + u * 0.52);
      const gx = Math.cos(theta) * gr;
      const gy = Math.sin(theta) * gr;
      ctx.fillStyle = g % 2 === 0 ? 'rgba(116, 178, 210, 0.46)' : 'rgba(255, 255, 255, 0.80)';
      ctx.beginPath();
      ctx.arc(gx, gy, Math.max(0.7, r * (0.025 + (g % 2) * 0.012)), 0, TAU);
      ctx.fill();
    }
  }

  ctx.restore();
}

/** Layer 3: Inner six-pointed snow crystal star burst rotating independently. */
function drawInnerCrystalStar(ctx, r, rotInner) {
  ctx.save();
  ctx.rotate(rotInner);

  const outerLen = r * 0.44;
  const innerLen = r * 0.17;
  const barbPos = outerLen * 0.60;
  const barbLen = outerLen * 0.30;

  // Soft icy backing disk so the star burst reads sharply over the middle spiral.
  const coreBack = ctx.createRadialGradient(0, 0, 0, 0, 0, outerLen * 0.95);
  coreBack.addColorStop(0.0, 'rgba(235, 250, 255, 0.94)');
  coreBack.addColorStop(0.45, 'rgba(190, 229, 246, 0.48)');
  coreBack.addColorStop(1.0, 'rgba(184, 217, 230, 0.0)');
  ctx.fillStyle = coreBack;
  ctx.beginPath();
  ctx.arc(0, 0, outerLen * 0.95, 0, TAU);
  ctx.fill();

  // Faceted 6-point star body.
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6;
    const aNext = a + TAU / 12;
    const aPrev = a - TAU / 12;

    const tipX = Math.cos(a) * outerLen;
    const tipY = Math.sin(a) * outerLen;
    const leftX = Math.cos(aPrev) * innerLen;
    const leftY = Math.sin(aPrev) * innerLen;
    const rightX = Math.cos(aNext) * innerLen;
    const rightY = Math.sin(aNext) * innerLen;

    // Left bright bevel facet.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(leftX, leftY);
    ctx.lineTo(tipX, tipY);
    ctx.closePath();
    ctx.fill();

    // Right cool ice facet.
    ctx.fillStyle = 'rgba(128, 190, 218, 0.84)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(rightX, rightY);
    ctx.closePath();
    ctx.fill();

    // Side chevron crystal barbs for unmistakable snowflake identity.
    const bx = Math.cos(a) * barbPos;
    const by = Math.sin(a) * barbPos;
    ctx.strokeStyle = 'rgba(104, 168, 202, 0.78)';
    ctx.lineWidth = Math.max(0.8, r * 0.036);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx + Math.cos(a - 0.95) * barbLen, by + Math.sin(a - 0.95) * barbLen);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx + Math.cos(a + 0.95) * barbLen, by + Math.sin(a + 0.95) * barbLen);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.lineWidth = Math.max(0.5, r * 0.018);
    ctx.beginPath();
    ctx.moveTo(bx + Math.cos(a - 0.95) * barbLen * 0.9, by + Math.sin(a - 0.95) * barbLen * 0.9);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx + Math.cos(a + 0.95) * barbLen * 0.9, by + Math.sin(a + 0.95) * barbLen * 0.9);
    ctx.stroke();
  }

  // Hexagonal inner crystal core gem.
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6 + TAU / 12;
    const hx = Math.cos(a) * (r * 0.13);
    const hy = Math.sin(a) * (r * 0.13);
    if (i === 0) ctx.moveTo(hx, hy);
    else ctx.lineTo(hx, hy);
  }
  ctx.closePath();
  ctx.fillStyle = '#E8F9FF';
  ctx.fill();
  ctx.strokeStyle = 'rgba(98, 162, 196, 0.68)';
  ctx.lineWidth = Math.max(0.7, r * 0.024);
  ctx.stroke();

  // Pinpoint center glint.
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(0.8, r * 0.055), 0, TAU);
  ctx.fill();

  ctx.restore();
}

/** Bottom-right crescent ice-blue shadow (#B8D9E6), clipped inside the snowball disk. */
function drawCrescentShadow(ctx, r) {
  ctx.save();
  // Create a crescent region using even-odd winding rule.
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.02, 0, TAU, false);
  ctx.arc(-r * 0.30, -r * 0.32, r * 0.98, 0, TAU, true);
  ctx.fillStyle = '#B8D9E6';
  ctx.fill('evenodd');

  // Subtle deeper rim accent along the extreme bottom-right edge for crisp volume.
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.01, 0, TAU, false);
  ctx.arc(-r * 0.16, -r * 0.18, r * 0.98, 0, TAU, true);
  ctx.fillStyle = 'rgba(138, 184, 206, 0.36)';
  ctx.fill('evenodd');

  ctx.restore();
}

/** Top-left irregular fluffy snow cap contour sitting along the illuminated rim. */
function drawFluffySnowCap(ctx, r) {
  ctx.save();

  const traceCap = (dy) => {
    ctx.beginPath();
    ctx.moveTo(-r * 0.89, -r * 0.34 + dy);
    ctx.bezierCurveTo(-r * 0.98, -r * 0.60 + dy, -r * 0.84, -r * 0.86 + dy, -r * 0.60, -r * 0.88 + dy);
    ctx.bezierCurveTo(-r * 0.49, -r * 1.03 + dy, -r * 0.24, -r * 1.06 + dy, -r * 0.08, -r * 0.96 + dy);
    ctx.bezierCurveTo(r * 0.09, -r * 1.05 + dy, r * 0.33, -r * 0.99 + dy, r * 0.44, -r * 0.82 + dy);
    ctx.bezierCurveTo(r * 0.56, -r * 0.77 + dy, r * 0.60, -r * 0.64 + dy, r * 0.49, -r * 0.57 + dy);
    ctx.quadraticCurveTo(r * 0.26, -r * 0.66 + dy, r * 0.08, -r * 0.54 + dy);
    ctx.quadraticCurveTo(-r * 0.12, -r * 0.44 + dy, -r * 0.29, -r * 0.52 + dy);
    ctx.quadraticCurveTo(-r * 0.49, -r * 0.38 + dy, -r * 0.67, -r * 0.42 + dy);
    ctx.quadraticCurveTo(-r * 0.81, -r * 0.24 + dy, -r * 0.89, -r * 0.34 + dy);
    ctx.closePath();
  };

  // Subtle translucent contact shadow underneath the snow cap.
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.clip();
  traceCap(r * 0.06);
  ctx.fillStyle = 'rgba(136, 182, 206, 0.32)';
  ctx.fill();
  ctx.restore();

  traceCap(0);
  const capGrad = ctx.createLinearGradient(-r * 0.7, -r * 1.0, r * 0.3, -r * 0.3);
  capGrad.addColorStop(0.0, '#FFFFFF');
  capGrad.addColorStop(0.65, '#F4FBFE');
  capGrad.addColorStop(1.0, '#DDF0F8');
  ctx.fillStyle = capGrad;
  ctx.fill();

  // Delicate icy-blue underside crease along the fluffy puffs.
  ctx.strokeStyle = 'rgba(122, 174, 200, 0.48)';
  ctx.lineWidth = Math.max(0.7, r * 0.032);
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();
}

/** Two embedded diamond-shaped ice crystal refraction shards that glint facing the light. */
function drawEmbeddedDiamondShards(ctx, r, rotMid, t) {
  const shards = [
    { baseAngle: -0.95, dist: 0.56, len: 0.21, wid: 0.12, tilt: 0.35 },
    { baseAngle: 2.15, dist: 0.58, len: 0.19, wid: 0.11, tilt: -0.45 },
  ];

  for (let i = 0; i < shards.length; i++) {
    const sh = shards[i];
    const worldAngle = rotMid + sh.baseAngle;
    const sx = Math.cos(worldAngle) * r * sh.dist;
    const sy = Math.sin(worldAngle) * r * sh.dist;
    const faceAngle = worldAngle + sh.tilt;

    // Glint peaks cleanly when shard face aligns with top-left light source.
    const align = lightAlignment(faceAngle);
    const shimmer = 0.85 + 0.15 * Math.sin(t * 5.2 + i * 2.1);
    const glint = Math.pow(align, 1.8) * shimmer;

    const L = r * sh.len;
    const W = r * sh.wid;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(faceAngle);

    // Top-left bright facet.
    ctx.fillStyle = glint > 0.35 ? '#FFFFFF' : '#E2F6FF';
    ctx.beginPath();
    ctx.moveTo(0, -L);
    ctx.lineTo(W, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    // Top-right mid-ice facet.
    ctx.fillStyle = '#B8E5F8';
    ctx.beginPath();
    ctx.moveTo(0, -L);
    ctx.lineTo(-W, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    // Bottom-left cool refraction facet.
    ctx.fillStyle = '#7CC0DD';
    ctx.beginPath();
    ctx.moveTo(0, L);
    ctx.lineTo(W, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    // Bottom-right deep crystal facet.
    ctx.fillStyle = '#5CA4C8';
    ctx.beginPath();
    ctx.moveTo(0, L);
    ctx.lineTo(-W, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    // Fine facet edge.
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.55 + glint * 0.45).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.6, r * 0.022);
    ctx.beginPath();
    ctx.moveTo(0, -L);
    ctx.lineTo(W, 0);
    ctx.lineTo(0, L);
    ctx.lineTo(-W, 0);
    ctx.closePath();
    ctx.stroke();

    // Crisp tapered 4-point diamond specular flare when facing the light source.
    if (glint > 0.14) {
      const starR = r * (0.11 + glint * 0.16);
      const waist = starR * 0.22;
      ctx.save();
      ctx.globalAlpha = clamp(glint * 1.15, 0, 1);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(0, -starR);
      ctx.lineTo(waist, -waist);
      ctx.lineTo(starR, 0);
      ctx.lineTo(waist, waist);
      ctx.lineTo(0, starR);
      ctx.lineTo(-waist, waist);
      ctx.lineTo(-starR, 0);
      ctx.lineTo(-waist, -waist);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(210, 245, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(0.8, r * (0.03 + glint * 0.03)), 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }
}

/** Draw deterministic thrown snow crumbs behind and above the rolling snowball. */
function drawSnowCrumbs(ctx, r, opts) {
  if (opts.showCrumbs === false) return;
  const crumbs = getSnowballCrumbParams(r, opts);
  for (let i = 0; i < crumbs.length; i++) {
    const c = crumbs[i];
    ctx.save();
    ctx.translate(c.dx, c.dy);
    ctx.rotate(c.angle);
    ctx.globalAlpha = c.alpha;

    // Slight cool ice base rim + bright fluffy snow dot.
    ctx.fillStyle = '#B8D9E6';
    ctx.beginPath();
    ctx.ellipse(c.size * 0.16, c.size * 0.18, c.size * c.stretch, c.size * 0.86, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(0, 0, c.size * c.stretch * 0.92, c.size * 0.82, 0, 0, TAU);
    ctx.fill();

    ctx.restore();
  }
}

/**
 * Draw the three-layer crystal snowball (pure ES module function).
 *
 * @param {CanvasRenderingContext2D} ctx Canvas 2D rendering context.
 * @param {number} x Center X coordinate.
 * @param {number} y Center Y coordinate.
 * @param {number} r Snowball radius (> 0).
 * @param {object} [opts]
 * @param {number} [opts.rot=0] Base roll angle in radians.
 * @param {number} [opts.rollDist=0] Cumulative roll distance driving crumb particles.
 * @param {number} [opts.vx=0] Horizontal velocity (sets spray direction).
 * @param {number} [opts.t=0] Elapsed time in seconds for gentle shimmer/drift.
 * @param {number} [opts.crumbCount=8] Optional crumb particle count.
 * @param {number} [opts.crumbSpread=1] Optional crumb horizontal spread multiplier.
 * @param {number} [opts.crumbSize=1] Optional crumb size multiplier.
 * @param {number} [opts.crumbArc=1] Optional crumb upward arc multiplier.
 * @param {number} [opts.crumbSeed=47] Optional deterministic crumb seed.
 * @param {boolean} [opts.showCrumbs=true] Toggle trailing snow crumb rendering.
 */
export function drawCrystalSnowball(ctx, x, y, r, opts = {}) {
  if (!ctx || !(r > 0)) return;

  const {
    rot = 0,
    t = 0,
  } = opts;

  // Three independent rotation angles for distinct concentric parallax.
  const rotOuter = rot * 0.42 + t * 0.28;
  const rotMid = rot;
  const rotInner = -rot * 0.68 + t * 0.36;
  const pulse = Math.sin(t * 2.6 + rot * 0.5);

  ctx.save();
  ctx.translate(x, y);

  // Layer 1 (outermost): pure transparent ice mist halo.
  drawOuterIceMistHalo(ctx, r, rotOuter, pulse);

  // Trailing/upward-back thrown snow crumbs driven by rollDist.
  drawSnowCrumbs(ctx, r, opts);

  // Core spherical snowball body (clipped for internal layers).
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.clip();

  const bodyGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.34, r * 0.08, 0, 0, r * 1.05);
  bodyGrad.addColorStop(0.0, '#FFFFFF');
  bodyGrad.addColorStop(0.58, '#F2FAFD');
  bodyGrad.addColorStop(1.0, '#D7ECF4');
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(-r - 1, -r - 1, r * 2 + 2, r * 2 + 2);

  // Bottom-right crescent ice-blue shadow (#B8D9E6) underneath spiral so texture stays visible.
  drawCrescentShadow(ctx, r);

  // Layer 2 (middle): continuous tapered spiral snow-grain ribbon texture.
  drawSpiralSnowTexture(ctx, r, rotMid);

  // Layer 3 (inner core): six-pointed snow crystal star burst.
  drawInnerCrystalStar(ctx, r, rotInner);

  // Two embedded diamond ice crystal refraction shards (glinting facing light).
  drawEmbeddedDiamondShards(ctx, r, rotMid, t);

  ctx.restore();

  // Crisp subtle snowball silhouette stroke so edges stay legible on any backdrop.
  ctx.strokeStyle = 'rgba(104, 150, 176, 0.50)';
  ctx.lineWidth = Math.max(1, r * 0.042);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.stroke();

  // Top-left irregular fluffy snow cap contour overlapping the rim slightly.
  drawFluffySnowCap(ctx, r);

  ctx.restore();
}
