/**
 * 5-lobe scallop parachute (pure ES module, zero-build, no shadow blur).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x - Payload hanging ring X coordinate
 * @param {number} y - Payload hanging ring Y coordinate
 * @param {number} r - Canopy half-width radius
 * @param {{ swayAngle?: number, windX?: number, vy?: number, t?: number }} [opts]
 */
export function drawScallopChute(ctx, x, y, r, opts = {}) {
  if (!ctx || !Number.isFinite(r) || r <= 0) return;

  const {
    swayAngle = 0,
    windX = 0,
    vy = 0,
    t = 0,
  } = opts;

  const LOBE_COUNT = 5;
  const LINE_COUNT = LOBE_COUNT + 1; // 6 tension shroud lines

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  // Subtle breathing/billow modulation from time and vertical speed.
  const breath = Math.sin(t * 2.4) * 0.015;
  const speedTension = clamp(Math.abs(vy) / 140, 0, 1);
  const canopyHalfW = r * (1 + breath + speedTension * 0.03);
  const domeHeight = r * (0.70 - breath * 0.4 + speedTension * 0.04);
  const rimBaseY = -r * 1.06;
  const apexY = rimBaseY - domeHeight;

  // Compute the 6 symmetric anchor points along the scalloped bottom rim.
  const anchors = [];
  for (let i = 0; i < LINE_COUNT; i++) {
    const u = (i / LOBE_COUNT) * 2 - 1; // -1, -0.6, -0.2, 0.2, 0.6, 1
    const ax = u * canopyHalfW;
    // Slight dome perspective curve on the rim line.
    const ay = rimBaseY + (1 - u * u) * (-r * 0.04);
    anchors.push({ x: ax, y: ay, u });
  }

  // Wind-driven horizontal deflection for shroud line Bezier curves.
  const windNorm = clamp(windX / 100, -1, 1);
  const windBend = windNorm * r * 0.16 * (1 - speedTension * 0.35);
  const flutter = Math.sin(t * 3.1) * r * 0.012 * (1 - speedTension * 0.5);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(swayAngle);

  // --- 1. Six tension shroud lines converging strictly to (0, 0) ---
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(0.9, r * 0.032);
  ctx.strokeStyle = 'rgba(255, 230, 167, 0.88)';
  for (let i = 0; i < LINE_COUNT; i++) {
    const a = anchors[i];
    // Slight radial bowing + wind deflection; outer lines bow marginally more.
    const outerBias = a.u * r * 0.025 * (1 - speedTension * 0.5);
    const cpx = a.x * 0.48 + windBend + flutter + outerBias;
    const cpy = a.y * 0.46;

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(cpx, cpy, 0, 0);
    ctx.stroke();
  }

  // --- 2. Hanging ring at the exact convergence point (0, 0) ---
  const ringR = Math.max(2.0, r * 0.075);
  ctx.beginPath();
  ctx.arc(0, 0, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = '#D9A726';
  ctx.lineWidth = Math.max(1.2, r * 0.045);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, ringR * 0.55, 0, Math.PI * 2);
  ctx.fillStyle = '#FFE6A7';
  ctx.fill();

  // --- 3. Five alternating scallop canopy lobes ---
  // Compute symmetric curved rib control points rising from each anchor to apex.
  const ribControl = (a) => {
    const bulgeX = a.u * canopyHalfW * 0.92;
    const bulgeY = apexY + domeHeight * 0.16 + (1 - Math.abs(a.u)) * (-r * 0.05);
    return { x: bulgeX, y: bulgeY };
  };

  const scallopLift = r * 0.115;

  for (let i = 0; i < LOBE_COUNT; i++) {
    const left = anchors[i];
    const right = anchors[i + 1];
    const lc = ribControl(left);
    const rc = ribControl(right);

    const midX = (left.x + right.x) * 0.5;
    const midY = (left.y + right.y) * 0.5 - scallopLift;

    const isWarmWhite = i % 2 === 0; // 0, 2, 4 -> #EBF4F0; 1, 3 -> #6BCFC4
    const baseColor = isWarmWhite ? '#EBF4F0' : '#6BCFC4';

    ctx.beginPath();
    ctx.moveTo(0, apexY);
    ctx.quadraticCurveTo(lc.x, lc.y, left.x, left.y);
    ctx.quadraticCurveTo(midX, midY, right.x, right.y);
    ctx.quadraticCurveTo(rc.x, rc.y, 0, apexY);
    ctx.closePath();

    ctx.fillStyle = baseColor;
    ctx.fill();

    // Subtle vertical dome sheen (no blur, strictly crisp flat-shaded highlight).
    const grad = ctx.createLinearGradient(0, apexY, 0, rimBaseY);
    if (isWarmWhite) {
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
      grad.addColorStop(0.65, 'rgba(235, 244, 240, 0.0)');
      grad.addColorStop(1, 'rgba(130, 168, 164, 0.16)');
    } else {
      grad.addColorStop(0, 'rgba(235, 252, 249, 0.28)');
      grad.addColorStop(0.65, 'rgba(107, 207, 196, 0.0)');
      grad.addColorStop(1, 'rgba(42, 118, 112, 0.20)');
    }
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // --- 4. Fine gold trim (#FFE6A7) along seam ribs and scalloped bottom rim ---
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#FFE6A7';

  // Inner seam ribs & outer silhouette edges
  ctx.lineWidth = Math.max(0.8, r * 0.028);
  for (let i = 0; i < LINE_COUNT; i++) {
    const a = anchors[i];
    const c = ribControl(a);
    ctx.beginPath();
    ctx.moveTo(0, apexY);
    ctx.quadraticCurveTo(c.x, c.y, a.x, a.y);
    ctx.stroke();
  }

  // Bottom scalloped edge trim (slightly bolder fine gold line)
  ctx.lineWidth = Math.max(1.1, r * 0.042);
  ctx.beginPath();
  ctx.moveTo(anchors[0].x, anchors[0].y);
  for (let i = 0; i < LOBE_COUNT; i++) {
    const left = anchors[i];
    const right = anchors[i + 1];
    const midX = (left.x + right.x) * 0.5;
    const midY = (left.y + right.y) * 0.5 - scallopLift;
    ctx.quadraticCurveTo(midX, midY, right.x, right.y);
  }
  ctx.stroke();

  // Small brass grommet dots at each of the 6 rim anchor points
  const grommetR = Math.max(1.0, r * 0.036);
  ctx.fillStyle = '#D9A726';
  for (let i = 0; i < LINE_COUNT; i++) {
    ctx.beginPath();
    ctx.arc(anchors[i].x, anchors[i].y, grommetR, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- 5. Top vent copper ball micro-ring (r = 1.8px, #D9A726) ---
  ctx.beginPath();
  ctx.arc(0, apexY, 1.8, 0, Math.PI * 2);
  ctx.fillStyle = '#D9A726';
  ctx.fill();
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = '#FFE6A7';
  ctx.stroke();

  // Crisp tiny specular highlight on the copper ball
  ctx.beginPath();
  ctx.arc(-0.55, apexY - 0.55, 0.55, 0, Math.PI * 2);
  ctx.fillStyle = '#FFF6D8';
  ctx.fill();

  ctx.restore();
}
