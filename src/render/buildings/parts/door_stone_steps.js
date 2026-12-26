/**
 * HB-32: 门前双层青石台阶与踏面薄雪（Door Stone Steps）
 * 零构建纯 ES 模块，仅使用 Canvas 2D 标准路径、渐变与描边 API。
 * 严格限定单一零件职责：仅绘制门前 2 级厚重青石台阶（倒角棱边、石缝暗槽、
 * 立面投影、边缘零星薄雪与底部 AO 压暗），不含门板或雨棚。
 * 严禁任何模糊阴影属性与小于 1.0px 的噪点。
 */

const DEFAULT_PALETTE = {
  // 青石踏面（月光微照的冷蓝灰岩）
  treadBack: '#46546c',
  treadMid: '#596985',
  treadFront: '#6f819f',

  // 青石立面（受光较弱的厚重切面）
  riserTop: '#2e384b',
  riserMid: '#3a465d',
  riserBottom: '#252d3e',

  // 倒角棱边高光与暗部
  bevelHighlight: '#c6d8f0',
  bevelFaceTop: '#7a8eab',
  bevelFaceBottom: '#4e5d77',
  bevelUnderDark: 'rgba(10, 15, 28, 0.72)',

  // 石缝暗槽与咬合高光
  jointDark: '#121826',
  jointDeep: 'rgba(8, 12, 22, 0.92)',
  jointEdgeLight: 'rgba(176, 198, 228, 0.24)',
  chiselLight: 'rgba(182, 204, 234, 0.14)',

  // 石块色调微变
  stoneCoolTint: 'rgba(58, 76, 108, 0.24)',
  stoneWarmTint: 'rgba(116, 128, 148, 0.14)',

  // 立面投影与台阶接触暗带
  castDeep: 'rgba(7, 11, 22, 0.78)',
  castMid: 'rgba(10, 16, 30, 0.42)',
  castZero: 'rgba(10, 16, 30, 0)',

  // 边缘零星薄雪（冷蓝阴影面 -> 奶白月光顶边）
  snowBase: '#dce8f6',
  snowShade: '#98b0cf',
  snowHighlight: '#f4f8ff',
  snowRim: 'rgba(246, 250, 255, 0.85)',
  snowContact: 'rgba(14, 22, 38, 0.46)',

  // 底部 AO 压暗与主轮廓线
  aoDeep: 'rgba(5, 8, 17, 0.9)',
  aoMid: 'rgba(8, 13, 25, 0.42)',
  aoZero: 'rgba(8, 13, 25, 0)',
  outline: '#101725',
  outlineSoft: 'rgba(16, 23, 37, 0.8)',
};

function createRng(seed) {
  let s = (Number(seed) >>> 0) || 3207;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * 追踪四角或上沿倒角的梯形/矩形石阶轮廓路径。
 */
function traceChamferedRect(ctx, x, y, w, h, topBevel = 2, botBevel = 1) {
  const tb = clamp(topBevel, 0, Math.min(w, h) * 0.28);
  const bb = clamp(botBevel, 0, Math.min(w, h) * 0.22);
  ctx.beginPath();
  ctx.moveTo(x + tb, y);
  ctx.lineTo(x + w - tb, y);
  ctx.lineTo(x + w, y + tb);
  ctx.lineTo(x + w, y + h - bb);
  ctx.lineTo(x + w - bb, y + h);
  ctx.lineTo(x + bb, y + h);
  ctx.lineTo(x, y + h - bb);
  ctx.lineTo(x, y + tb);
  ctx.closePath();
}

/**
 * 追踪略带透视收窄的踏面多边形（后窄前宽，呈现厚重青石板景深）。
 */
function traceTreadPolygon(ctx, backX, backW, backY, frontX, frontW, frontY, chamfer = 2.0) {
  const c = clamp(chamfer, 0, Math.min(backW, frontW) * 0.12);
  ctx.beginPath();
  ctx.moveTo(backX + c, backY);
  ctx.lineTo(backX + backW - c, backY);
  ctx.lineTo(frontX + frontW, frontY - c * 0.65);
  ctx.lineTo(frontX + frontW - c * 0.4, frontY);
  ctx.lineTo(frontX + c * 0.4, frontY);
  ctx.lineTo(frontX, frontY - c * 0.65);
  ctx.closePath();
}

/**
 * 生成确定性石块分割比例（保证相邻块宽度自然错落）。
 */
function buildBlockSplits(count, rng) {
  const weights = [];
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const w = 0.78 + rng() * 0.44;
    weights.push(w);
    sum += w;
  }
  const splits = [0];
  let acc = 0;
  for (let i = 0; i < count; i++) {
    acc += weights[i] / sum;
    splits.push(i === count - 1 ? 1 : acc);
  }
  return splits;
}

/**
 * 绘制单个不规则但边缘圆润的零星薄雪斑块（高光沿上缘受光面）。
 */
function drawSnowPatch(ctx, pts, palette, rimWidth) {
  if (!pts || pts.length < 4) return;

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].y < minY) minY = pts[i].y;
    if (pts[i].y > maxY) maxY = pts[i].y;
  }

  // 底层贴石接触暗线（轻微下偏 1px）
  ctx.save();
  ctx.beginPath();
  const sLast = pts[pts.length - 1];
  ctx.moveTo((sLast.x + pts[0].x) * 0.5, (sLast.y + pts[0].y) * 0.5 + 1.0);
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    ctx.quadraticCurveTo(p1.x, p1.y + 1.0, (p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5 + 1.0);
  }
  ctx.closePath();
  ctx.fillStyle = palette.snowContact;
  ctx.fill();
  ctx.restore();

  // 薄雪主体渐变（上缘受光奶白 -> 下缘冷蓝阴影）
  ctx.beginPath();
  ctx.moveTo((sLast.x + pts[0].x) * 0.5, (sLast.y + pts[0].y) * 0.5);
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    ctx.quadraticCurveTo(p1.x, p1.y, (p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5);
  }
  ctx.closePath();

  const snowGrad = ctx.createLinearGradient(0, minY, 0, Math.max(minY + 1, maxY));
  snowGrad.addColorStop(0, palette.snowHighlight);
  snowGrad.addColorStop(0.58, palette.snowBase);
  snowGrad.addColorStop(1, palette.snowShade);
  ctx.fillStyle = snowGrad;
  ctx.fill();

  // 上缘受光雪沿（pts 从 π 顺时针绕行，前半段即负 sin 的上沿）
  const startIdx = Math.floor(pts.length * 0.08);
  const endIdx = Math.ceil(pts.length * 0.52);
  ctx.lineWidth = rimWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = palette.snowRim;
  ctx.beginPath();
  const p0 = pts[startIdx];
  const p1 = pts[startIdx + 1];
  ctx.moveTo((p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5);
  for (let i = startIdx + 1; i < endIdx; i++) {
    const curr = pts[i];
    const next = pts[(i + 1) % pts.length];
    ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
  }
  ctx.stroke();
}

/**
 * 在踏面左右边缘生成零星薄雪多边形（从 π 起绕行，前半段为上沿）。
 */
function buildEdgeSnowPolygon(cx, cy, rx, ry, rng, skewLeft = false) {
  const count = 8;
  const pts = [];
  for (let i = 0; i < count; i++) {
    const a = Math.PI + (i / count) * Math.PI * 2;
    const wobble = 0.8 + rng() * 0.3;
    const skew = skewLeft ? -Math.sin(a) * rx * 0.07 : Math.sin(a) * rx * 0.07;
    pts.push({
      x: cx + Math.cos(a) * rx * wobble + skew,
      y: cy + Math.sin(a) * ry * wobble,
    });
  }
  return pts;
}

/**
 * 绘制单级厚重青石台阶（踏面 + 倒角挑檐唇边 + 立面石块与石缝暗槽 + 零星薄雪）。
 */
function drawSingleStep(ctx, cfg, palette, rng, mainLw, detailLw, isUpper) {
  const {
    backX,
    backW,
    backY,
    frontX,
    frontW,
    frontY,
    lipH,
    riserH,
    lipOverhang,
    blocks,
    snowAmount,
  } = cfg;

  const riserX = frontX + lipOverhang;
  const riserW = frontW - lipOverhang * 2;
  const riserTopY = frontY + lipH;
  const riserBotY = riserTopY + riserH;
  const bevelSize = clamp(Math.min(frontW, lipH + riserH) * 0.032, 1.5, 4.0);
  const splits = buildBlockSplits(blocks, rng);

  // 1) 立面本体（Riser）
  traceChamferedRect(ctx, riserX, riserTopY - 1, riserW, riserH + 1, 0, bevelSize * 0.55);
  const riserGrad = ctx.createLinearGradient(0, riserTopY, 0, riserBotY);
  riserGrad.addColorStop(0, palette.riserTop);
  riserGrad.addColorStop(0.42, palette.riserMid);
  riserGrad.addColorStop(1, palette.riserBottom);
  ctx.fillStyle = riserGrad;
  ctx.fill();

  // 立面单块石头明暗微差与倒角切面
  ctx.save();
  traceChamferedRect(ctx, riserX, riserTopY - 1, riserW, riserH + 1, 0, bevelSize * 0.55);
  ctx.clip();

  for (let i = 0; i < blocks; i++) {
    const bx1 = riserX + splits[i] * riserW;
    const bx2 = riserX + splits[i + 1] * riserW;
    const tone = rng();
    ctx.fillStyle = tone > 0.52 ? palette.stoneWarmTint : palette.stoneCoolTint;
    ctx.fillRect(bx1, riserTopY, bx2 - bx1, riserH);

    // 柔和凿痕短棱（严格 >= 1.25px 线宽，非碎点噪点）
    if (bx2 - bx1 > 22) {
      const cy = riserTopY + riserH * (0.48 + rng() * 0.3);
      const cw = (bx2 - bx1) * (0.22 + rng() * 0.22);
      const cx = bx1 + (bx2 - bx1 - cw) * (0.28 + rng() * 0.44);
      ctx.strokeStyle = palette.chiselLight;
      ctx.lineWidth = detailLw;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + cw, cy + (rng() - 0.5) * 1.0);
      ctx.stroke();
    }
  }

  // 挑檐下沿投向立面的压暗投影带
  const underLipH = clamp(riserH * 0.44, 4, 14);
  const underLipGrad = ctx.createLinearGradient(0, riserTopY, 0, riserTopY + underLipH);
  underLipGrad.addColorStop(0, palette.castDeep);
  underLipGrad.addColorStop(0.55, palette.castMid);
  underLipGrad.addColorStop(1, palette.castZero);
  ctx.fillStyle = underLipGrad;
  ctx.fillRect(riserX, riserTopY, riserW, underLipH);

  // 立面垂直石缝暗槽（含左暗右微亮立体边缘）
  for (let i = 1; i < blocks; i++) {
    const jx = Math.round(riserX + splits[i] * riserW) + 0.5;
    const wobble = (rng() - 0.5) * 1.6;
    ctx.strokeStyle = palette.jointDeep;
    ctx.lineWidth = Math.max(detailLw, 1.5);
    ctx.beginPath();
    ctx.moveTo(jx, riserTopY);
    ctx.lineTo(jx + wobble, riserBotY);
    ctx.stroke();

    ctx.strokeStyle = palette.jointEdgeLight;
    ctx.lineWidth = detailLw;
    ctx.beginPath();
    ctx.moveTo(jx + 1.4, riserTopY + 1.5);
    ctx.lineTo(jx + wobble + 1.4, riserBotY - 1.5);
    ctx.stroke();
  }
  ctx.restore();

  // 立面外轮廓
  traceChamferedRect(ctx, riserX, riserTopY - 1, riserW, riserH + 1, 0, bevelSize * 0.55);
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = mainLw;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 2) 踏面本体（Tread）
  traceTreadPolygon(ctx, backX, backW, backY, frontX, frontW, frontY, bevelSize);
  const treadGrad = ctx.createLinearGradient(0, backY, 0, frontY);
  treadGrad.addColorStop(0, palette.treadBack);
  treadGrad.addColorStop(0.55, palette.treadMid);
  treadGrad.addColorStop(1, palette.treadFront);
  ctx.fillStyle = treadGrad;
  ctx.fill();

  ctx.save();
  traceTreadPolygon(ctx, backX, backW, backY, frontX, frontW, frontY, bevelSize);
  ctx.clip();

  // 踏面每块青石板微弱色差
  const treadSplits = buildBlockSplits(blocks, rng);
  for (let i = 0; i < blocks; i++) {
    const t1 = treadSplits[i];
    const t2 = treadSplits[i + 1];
    ctx.beginPath();
    ctx.moveTo(backX + t1 * backW, backY);
    ctx.lineTo(backX + t2 * backW, backY);
    ctx.lineTo(frontX + t2 * frontW, frontY);
    ctx.lineTo(frontX + t1 * frontW, frontY);
    ctx.closePath();
    ctx.fillStyle = rng() > 0.5 ? palette.stoneWarmTint : palette.stoneCoolTint;
    ctx.fill();
  }

  // 踏面透视石缝暗槽（从后沿斜向收拢至前沿）
  for (let i = 1; i < blocks; i++) {
    const t = treadSplits[i];
    const jxBack = backX + t * backW;
    const jxFront = frontX + t * frontW;

    ctx.strokeStyle = palette.jointDark;
    ctx.lineWidth = Math.max(detailLw, 1.5);
    ctx.beginPath();
    ctx.moveTo(jxBack, backY);
    ctx.lineTo(jxFront, frontY);
    ctx.stroke();

    ctx.strokeStyle = palette.jointEdgeLight;
    ctx.lineWidth = detailLw;
    ctx.beginPath();
    ctx.moveTo(jxBack + 1.4, backY + 0.5);
    ctx.lineTo(jxFront + 1.4, frontY - 0.5);
    ctx.stroke();
  }

  // 后沿投影（上级踏面接受门槛/墙脚暗带；下级踏面接受上级立面投影）
  const treadDepth = Math.max(4, frontY - backY);
  const castBandH = isUpper ? treadDepth * 0.42 : treadDepth * 0.52;
  const castGrad = ctx.createLinearGradient(0, backY, 0, backY + castBandH);
  castGrad.addColorStop(0, palette.castDeep);
  castGrad.addColorStop(0.55, palette.castMid);
  castGrad.addColorStop(1, palette.castZero);
  ctx.fillStyle = castGrad;
  ctx.fillRect(frontX - 2, backY, frontW + 4, castBandH);

  // 边缘零星薄雪（避开中央踏步通道，自然分布在两侧外缘与前角）
  if (snowAmount > 0.05) {
    const sScale = clamp(snowAmount, 0.35, 1.35);
    const leftRx = frontW * (0.08 + rng() * 0.03) * sScale;
    const leftRy = treadDepth * (0.2 + rng() * 0.07) * sScale;
    const leftPts = buildEdgeSnowPolygon(
      backX + leftRx * 0.58 + frontW * 0.01,
      backY + leftRy * 0.92 + treadDepth * 0.14,
      leftRx,
      leftRy,
      rng,
      true,
    );
    drawSnowPatch(ctx, leftPts, palette, Math.max(detailLw, 1.25));

    const rightRx = frontW * (0.075 + rng() * 0.03) * sScale;
    const rightRy = treadDepth * (0.19 + rng() * 0.06) * sScale;
    const rightPts = buildEdgeSnowPolygon(
      backX + backW - rightRx * 0.56 - frontW * 0.01,
      backY + rightRy * 0.9 + treadDepth * 0.14,
      rightRx,
      rightRy,
      rng,
      false,
    );
    drawSnowPatch(ctx, rightPts, palette, Math.max(detailLw, 1.25));

    // 前角零星小雪团（克制点缀）
    const cornerRx = frontW * (0.048 + rng() * 0.018) * sScale;
    const cornerRy = treadDepth * (0.12 + rng() * 0.04) * sScale;
    const cornerPts = buildEdgeSnowPolygon(
      frontX + cornerRx * 0.95 + frontW * 0.025,
      frontY - cornerRy * 0.95 - 1.5,
      cornerRx,
      cornerRy,
      rng,
      true,
    );
    drawSnowPatch(ctx, cornerPts, palette, Math.max(detailLw, 1.25));
  }

  ctx.restore();

  // 踏面外轮廓描边
  traceTreadPolygon(ctx, backX, backW, backY, frontX, frontW, frontY, bevelSize);
  ctx.strokeStyle = palette.outlineSoft;
  ctx.lineWidth = mainLw;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 3) 倒角前唇（Beveled Front Lip）
  traceChamferedRect(ctx, frontX, frontY - 0.5, frontW, lipH + 0.5, bevelSize * 0.45, bevelSize * 0.55);
  const lipGrad = ctx.createLinearGradient(0, frontY, 0, frontY + lipH);
  lipGrad.addColorStop(0, palette.bevelFaceTop);
  lipGrad.addColorStop(0.55, palette.bevelFaceBottom);
  lipGrad.addColorStop(1, palette.riserTop);
  ctx.fillStyle = lipGrad;
  ctx.fill();

  // 前唇石缝暗槽对齐
  ctx.save();
  traceChamferedRect(ctx, frontX, frontY - 0.5, frontW, lipH + 0.5, bevelSize * 0.45, bevelSize * 0.55);
  ctx.clip();
  for (let i = 1; i < blocks; i++) {
    const jx = Math.round(frontX + treadSplits[i] * frontW) + 0.5;
    ctx.strokeStyle = palette.jointDark;
    ctx.lineWidth = Math.max(detailLw, 1.35);
    ctx.beginPath();
    ctx.moveTo(jx, frontY);
    ctx.lineTo(jx, frontY + lipH);
    ctx.stroke();
  }
  ctx.restore();

  traceChamferedRect(ctx, frontX, frontY - 0.5, frontW, lipH + 0.5, bevelSize * 0.45, bevelSize * 0.55);
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = mainLw;
  ctx.stroke();

  // 倒角上棱月光高光线（让厚重台阶边缘锐利可读）
  ctx.strokeStyle = palette.bevelHighlight;
  ctx.lineWidth = Math.max(detailLw, 1.25);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(frontX + bevelSize * 0.65, frontY + 0.5);
  ctx.lineTo(frontX + frontW - bevelSize * 0.65, frontY + 0.5);
  ctx.stroke();

  // 倒角下棱暗压线
  ctx.strokeStyle = palette.bevelUnderDark;
  ctx.lineWidth = Math.max(detailLw, 1.25);
  ctx.beginPath();
  ctx.moveTo(frontX + bevelSize * 0.5, frontY + lipH);
  ctx.lineTo(frontX + frontW - bevelSize * 0.5, frontY + lipH);
  ctx.stroke();

  return {
    frontX,
    frontW,
    frontY,
    riserX,
    riserW,
    riserBotY,
  };
}

/**
 * 绘制门前双层青石台阶与踏面薄雪。
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w?: number, h?: number, width?: number, height?: number }} anchor
 *   锚点矩形：以底边 `y + h` 为贴地基准，双层台阶完整落于 `[x, y, w, h]` 内。
 * @param {{
 *   seed?: number,
 *   isMobile?: boolean,
 *   snowAmount?: number,
 *   palette?: Partial<typeof DEFAULT_PALETTE>,
 * }} [opts]
 * @returns {{ x: number, y: number, w: number, h: number, steps: number }}
 */
export function drawDoorStoneSteps(ctx, anchor, opts = {}) {
  if (!ctx || !anchor) return null;
  const x = Number(anchor.x);
  const y = Number(anchor.y);
  const rawW = Number(anchor.w ?? anchor.width);
  const rawH = Number(anchor.h ?? anchor.height);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(rawW) || !Number.isFinite(rawH) || rawW <= 0 || rawH <= 0) return null;
  const w = Math.max(48, rawW);
  const h = Math.max(24, rawH);

  const isMobile = Boolean(opts.isMobile || opts.mobile || opts.device === 'mobile');
  const mainLw = isMobile ? 1.35 : 1.75;
  const detailLw = isMobile ? 1.25 : 1.5;
  const snowAmount = Number.isFinite(opts.snowAmount) ? opts.snowAmount : 1.0;

  const palette = opts.palette ? { ...DEFAULT_PALETTE, ...opts.palette } : DEFAULT_PALETTE;
  const rng = createRng(opts.seed ?? 3207);

  ctx.save();

  // 底部贴地 AO 压暗（宽于底级石阶并柔和消散，稳稳扎根地面）
  const groundY = y + h;
  const aoH = clamp(h * 0.16, 5, 14);
  const aoGrad = ctx.createLinearGradient(0, groundY - aoH * 0.55, 0, groundY + aoH * 0.55);
  aoGrad.addColorStop(0, palette.aoZero);
  aoGrad.addColorStop(0.48, palette.aoDeep);
  aoGrad.addColorStop(0.75, palette.aoMid);
  aoGrad.addColorStop(1, palette.aoZero);
  ctx.fillStyle = aoGrad;
  ctx.beginPath();
  ctx.ellipse(x + w * 0.5, groundY, w * 0.52, aoH * 0.58, 0, 0, Math.PI * 2);
  ctx.fill();

  // 规划双层台阶垂直与透视尺寸（严格控制在 anchor 内）
  const baseBottomY = groundY - aoH * 0.15;
  const usableH = Math.max(20, baseBottomY - y);
  const upperBlockH = usableH * 0.48;
  const lowerBlockH = usableH * 0.52;

  const lowerTreadDepth = lowerBlockH * 0.42;
  const lowerLipH = clamp(lowerBlockH * 0.16, 3.5, 9);
  const lowerRiserH = Math.max(5, lowerBlockH - lowerTreadDepth - lowerLipH);

  const upperTreadDepth = upperBlockH * 0.42;
  const upperLipH = clamp(upperBlockH * 0.16, 3.5, 9);
  const upperRiserH = Math.max(5, upperBlockH - upperTreadDepth - upperLipH);

  // 下级台阶尺寸（更宽，承接上级台阶）
  const lowerBackInset = w * 0.055;
  const lowerBackX = x + lowerBackInset;
  const lowerBackW = w - lowerBackInset * 2;
  const lowerFrontX = x + 1;
  const lowerFrontW = w - 2;
  const lowerBackY = y + upperBlockH - upperLipH * 0.15;
  const lowerFrontY = lowerBackY + lowerTreadDepth;
  const lowerLipOverhang = clamp(w * 0.018, 2.0, 5.0);

  // 上级台阶尺寸（水平内收，居于后上方）
  const upperInsetFront = w * 0.095;
  const upperInsetBack = w * 0.14;
  const upperBackX = x + upperInsetBack;
  const upperBackW = w - upperInsetBack * 2;
  const upperFrontX = x + upperInsetFront;
  const upperFrontW = w - upperInsetFront * 2;
  const upperBackY = y + 1;
  const upperFrontY = upperBackY + upperTreadDepth;
  const upperLipOverhang = clamp(w * 0.016, 1.8, 4.5);

  // 决定石块分段数（依宽度自适应）
  const lowerBlocks = clamp(Math.round(w / 46), 3, 5);
  const upperBlocks = clamp(Math.round(upperFrontW / 46), 2, 4);

  // 先绘下级台阶（后景与地面承托层）
  drawSingleStep(
    ctx,
    {
      backX: lowerBackX,
      backW: lowerBackW,
      backY: lowerBackY,
      frontX: lowerFrontX,
      frontW: lowerFrontW,
      frontY: lowerFrontY,
      lipH: lowerLipH,
      riserH: lowerRiserH,
      lipOverhang: lowerLipOverhang,
      blocks: lowerBlocks,
      snowAmount,
    },
    palette,
    rng,
    mainLw,
    detailLw,
    false,
  );

  // 下级踏面承接上级台阶的底部贴合 AO 压暗带
  const upperSeamY = upperFrontY + upperLipH + upperRiserH;
  const seamAoGrad = ctx.createLinearGradient(0, upperSeamY - 1, 0, upperSeamY + clamp(lowerTreadDepth * 0.42, 4, 12));
  seamAoGrad.addColorStop(0, palette.aoDeep);
  seamAoGrad.addColorStop(0.6, palette.aoMid);
  seamAoGrad.addColorStop(1, palette.aoZero);
  ctx.fillStyle = seamAoGrad;
  ctx.fillRect(
    upperFrontX + upperLipOverhang - 2,
    upperSeamY - 1,
    upperFrontW - upperLipOverhang * 2 + 4,
    clamp(lowerTreadDepth * 0.42, 4, 12),
  );

  // 再绘上级台阶（完整遮挡下级后沿）
  drawSingleStep(
    ctx,
    {
      backX: upperBackX,
      backW: upperBackW,
      backY: upperBackY,
      frontX: upperFrontX,
      frontW: upperFrontW,
      frontY: upperFrontY,
      lipH: upperLipH,
      riserH: upperRiserH,
      lipOverhang: upperLipOverhang,
      blocks: upperBlocks,
      snowAmount: snowAmount * 0.92,
    },
    palette,
    rng,
    mainLw,
    detailLw,
    true,
  );

  // 底层贴地 AO 锚定实线
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = mainLw;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(lowerFrontX + lowerLipOverhang + 2, lowerFrontY + lowerLipH + lowerRiserH + 0.25);
  ctx.lineTo(lowerFrontX + lowerFrontW - lowerLipOverhang - 2, lowerFrontY + lowerLipH + lowerRiserH + 0.25);
  ctx.stroke();

  ctx.restore();

  return { x, y, w, h, steps: 2 };
}
