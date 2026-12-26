/**
 * HB-05 · 山墙人字/交叉木梁骨架 (Gable Truss Beams)
 *
 * 唯一目标物：山墙人字/交叉木梁骨架（严格不包含檐下托架、墙体、窗户或屋瓦）。
 * 零构建纯 ES 模块，Canvas 2D 原生路径绘制，零模糊滤镜。
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ cx: number, leftX: number, rightX: number, eaveY: number, peakY: number }} gable
 * @param {object} [opts]
 * @param {number} [opts.beamWidth] 主梁宽度（默认 >= 3.5px）
 * @param {number} [opts.strutWidth] 交叉副撑宽度（默认 >= 3.5px）
 * @param {number} [opts.overhang] 主椽端头向檐外斜切出头（不含托架）
 * @param {number} [opts.lightSign=-1] 受光侧方向：-1 为左上光，1 为右上光
 * @param {boolean} [opts.showPegs=true] 是否绘制榫卯木销钉
 * @param {object} [opts.palette] 可选色板覆写
 */

const DEFAULT_PALETTE = {
  woodLight: '#9E6D44',
  woodMid: '#734A2C',
  woodDark: '#472B19',
  outline: '#221209',
  rimHighlight: '#E7BE90',
  rimCool: '#BDD0EA',
  endCut: '#8D5E39',
  endCutShadow: '#3A2112',
  overlapShadow: 'rgba(14, 7, 4, 0.48)',
  overlapDeep: 'rgba(9, 4, 2, 0.64)',
  grain: 'rgba(34, 16, 7, 0.28)',
  pegDark: '#26140A',
  pegHighlight: '#D2A171',
};

const MIN_BEAM_WIDTH = 3.5;

function vecNorm(x, y) {
  const len = Math.hypot(x, y) || 1;
  return { x: x / len, y: y / len, len };
}

function tracePoly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

/**
 * 构建带端头斜切的木梁四边形顶点：
 * - startBevel / endBevel: 沿切线方向按法线偏移的斜切量（px）
 */
function buildBeveledBeamQuad(x1, y1, x2, y2, width, startBevel = 0, endBevel = 0) {
  const d = vecNorm(x2 - x1, y2 - y1);
  const nx = -d.y;
  const ny = d.x;
  const hw = width * 0.5;

  const p0 = {
    x: x1 + nx * hw + d.x * startBevel,
    y: y1 + ny * hw + d.y * startBevel,
  };
  const p1 = {
    x: x2 + nx * hw + d.x * endBevel,
    y: y2 + ny * hw + d.y * endBevel,
  };
  const p2 = {
    x: x2 - nx * hw - d.x * endBevel,
    y: y2 - ny * hw - d.y * endBevel,
  };
  const p3 = {
    x: x1 - nx * hw - d.x * startBevel,
    y: y1 - ny * hw - d.y * startBevel,
  };

  return { pts: [p0, p1, p2, p3], dir: d, norm: { x: nx, y: ny }, hw };
}

/**
 * 计算两线段所在直线的交点，用于精确生成屋脊对接与交叉节点暗影。
 */
function lineIntersect(x1, y1, x2, y2, x3, y3, x4, y4) {
  const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(den) < 1e-4) return null;
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den;
  return {
    x: x1 + t * (x2 - x1),
    y: y1 + t * (y2 - y1),
  };
}

/**
 * 构建主椽梁多边形：
 * - 顶部在 x = cx 处做精准的铅垂斜切对接（plumb ridge miter）
 * - 底部在檐外做干净利落的端头斜切（angled eave tail cut）
 */
function buildRafterPoly(cx, peakY, eaveX, eaveY, width, overhang, side) {
  // side: -1 left, +1 right
  const dir = vecNorm(eaveX - cx, eaveY - peakY);
  // 向外法线（指向天空上方/山墙外侧）
  const outN = side < 0
    ? { x: dir.y, y: -dir.x }
    : { x: -dir.y, y: dir.x };
  const hw = width * 0.5;

  // 外缘线经过 (cx, peakY) + outN * hw，内缘线经过 (cx, peakY) - outN * hw
  const ox = cx + outN.x * hw;
  const oy = peakY + outN.y * hw;
  const ix = cx - outN.x * hw;
  const iy = peakY - outN.y * hw;

  // 与中轴竖线 x = cx 求交，得到完美铅垂拼接顶口
  const apexOuter = lineIntersect(ox, oy, ox + dir.x * 10, oy + dir.y * 10, cx, peakY - 20, cx, peakY + 40);
  const apexInner = lineIntersect(ix, iy, ix + dir.x * 10, iy + dir.y * 10, cx, peakY - 20, cx, peakY + 40);

  // 下端出挑斜切（外缘略长于内缘，形成干净的传统木构斜切端头）
  const outerLen = Math.hypot(eaveX - cx, eaveY - peakY) + overhang + width * 0.28;
  const innerLen = Math.hypot(eaveX - cx, eaveY - peakY) + overhang - width * 0.42;

  const endOuter = {
    x: ox + dir.x * outerLen,
    y: oy + dir.y * outerLen,
  };
  const endInner = {
    x: ix + dir.x * innerLen,
    y: iy + dir.y * innerLen,
  };

  // pts 顺序: [apexOuter, endOuter, endInner, apexInner]
  return {
    pts: [apexOuter, endOuter, endInner, apexInner],
    dir,
    norm: outN,
    hw,
    litEdgeIdx: [0, 1],
    shadeEdgeIdx: [3, 2],
    endCapIdx: [1, 2],
    startCapIdx: [0, 3],
  };
}

/**
 * 在下层梁上裁剪绘制上层梁压合产生的纯矢量暗影。
 */
function drawJointContactShadow(ctx, targetPts, shadowPts, color, offsetX, offsetY) {
  ctx.save();
  tracePoly(ctx, targetPts);
  ctx.clip();
  const shifted = shadowPts.map((p) => ({ x: p.x + offsetX, y: p.y + offsetY }));
  tracePoly(ctx, shifted);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/**
 * 按多边形规格绘制一根带渐变、顺纹、斜切端头截面、清晰受光棱和锐利轮廓的木梁。
 */
function drawBeamFromPoly(ctx, polySpec, pal, lightSign, opts = {}) {
  const { pts, dir, norm, hw } = polySpec;
  const {
    isSecondary = false,
    rimScale = 1,
    showStartCap = false,
    showEndCap = false,
    forceOutLit = false,
    mainLw = 1.5,
  } = opts;

  const lx = lightSign < 0 ? -0.55 : 0.55;
  const ly = -0.83;
  const dotN = norm.x * lx + norm.y * ly;
  const useFirstSide = forceOutLit ? true : dotN >= 0;
  const litEdge = useFirstSide ? [pts[0], pts[1]] : [pts[3], pts[2]];
  const shadeEdge = useFirstSide ? [pts[3], pts[2]] : [pts[0], pts[1]];
  const litSignN = useFirstSide ? 1 : -1;

  const mx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25;
  const my = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) * 0.25;
  const w = hw * 2;

  const grad = ctx.createLinearGradient(
    mx + norm.x * hw * litSignN,
    my + norm.y * hw * litSignN,
    mx - norm.x * hw * litSignN,
    my - norm.y * hw * litSignN,
  );
  if (isSecondary) {
    grad.addColorStop(0, pal.woodMid);
    grad.addColorStop(0.55, pal.woodDark);
    grad.addColorStop(1, pal.endCutShadow);
  } else {
    grad.addColorStop(0, pal.woodLight);
    grad.addColorStop(0.46, pal.woodMid);
    grad.addColorStop(1, pal.woodDark);
  }

  ctx.save();
  tracePoly(ctx, pts);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  ctx.clip();

  // 背光侧压暗棱带
  ctx.beginPath();
  ctx.moveTo(shadeEdge[0].x, shadeEdge[0].y);
  ctx.lineTo(shadeEdge[1].x, shadeEdge[1].y);
  ctx.strokeStyle = 'rgba(18, 9, 4, 0.54)';
  ctx.lineWidth = Math.max(1.2, w * 0.34);
  ctx.stroke();

  // 顺木纹细线
  ctx.strokeStyle = pal.grain;
  ctx.lineWidth = 1.0;
  for (const frac of [-0.18, 0.16]) {
    ctx.beginPath();
    ctx.moveTo(mx + norm.x * hw * frac - dir.x * 160, my + norm.y * hw * frac - dir.y * 160);
    ctx.lineTo(mx + norm.x * hw * frac + dir.x * 160, my + norm.y * hw * frac + dir.y * 160);
    ctx.stroke();
  }

  // 斜切端头截面
  const capDepth = Math.min(2.8, Math.max(1.4, w * 0.34));
  if (showStartCap) {
    const capPts = [
      pts[0],
      pts[3],
      { x: pts[3].x + dir.x * capDepth, y: pts[3].y + dir.y * capDepth },
      { x: pts[0].x + dir.x * capDepth, y: pts[0].y + dir.y * capDepth },
    ];
    tracePoly(ctx, capPts);
    ctx.fillStyle = useFirstSide ? pal.endCut : pal.endCutShadow;
    ctx.fill();
  }
  if (showEndCap) {
    const capPts = [
      pts[1],
      pts[2],
      { x: pts[2].x - dir.x * capDepth, y: pts[2].y - dir.y * capDepth },
      { x: pts[1].x - dir.x * capDepth, y: pts[1].y - dir.y * capDepth },
    ];
    tracePoly(ctx, capPts);
    ctx.fillStyle = useFirstSide ? pal.endCut : pal.endCutShadow;
    ctx.fill();
  }

  // 清晰受光棱（内切高光带）
  const rimInset = Math.max(0.55, w * 0.16);
  ctx.beginPath();
  ctx.moveTo(
    litEdge[0].x - norm.x * litSignN * rimInset,
    litEdge[0].y - norm.y * litSignN * rimInset,
  );
  ctx.lineTo(
    litEdge[1].x - norm.x * litSignN * rimInset,
    litEdge[1].y - norm.y * litSignN * rimInset,
  );
  ctx.strokeStyle = isSecondary ? pal.rimCool : pal.rimHighlight;
  ctx.globalAlpha = isSecondary ? 0.66 * rimScale : 0.94 * rimScale;
  ctx.lineWidth = Math.max(1.0, Math.min(1.85, w * 0.24)) * rimScale;
  ctx.lineCap = 'butt';
  ctx.stroke();

  ctx.restore();

  // 锐利深色轮廓，保证夜空与手机小屏下交叉边界清晰
  tracePoly(ctx, pts);
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = Math.max(mainLw, Math.min(1.85, w * 0.22));
  ctx.lineJoin = 'miter';
  ctx.stroke();

  // 朝光外棱锐线
  ctx.beginPath();
  ctx.moveTo(litEdge[0].x, litEdge[0].y);
  ctx.lineTo(litEdge[1].x, litEdge[1].y);
  ctx.strokeStyle = pal.rimHighlight;
  ctx.globalAlpha = isSecondary ? 0.36 : 0.62;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  ctx.restore();
}

/**
 * 绘制节点榫卯木销钉。
 */
function drawPeg(ctx, x, y, r, pal, lightSign) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = pal.pegDark;
  ctx.fill();
  ctx.lineWidth = 1.0;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x + lightSign * r * 0.28, y - r * 0.28, Math.max(0.45, r * 0.38), 0, Math.PI * 2);
  ctx.fillStyle = pal.pegHighlight;
  ctx.fill();
  ctx.restore();
}

/**
 * 导出主函数：绘制山墙人字/交叉木梁骨架。
 */
export function drawGableTrussBeams(ctx, gable, opts = {}) {
  if (!ctx || !gable) return;
  const cx = Number(gable.cx);
  const leftX = Number(gable.leftX);
  const rightX = Number(gable.rightX);
  const eaveY = Number(gable.eaveY);
  const peakY = Number(gable.peakY);
  if (!Number.isFinite(cx) || !Number.isFinite(leftX) || !Number.isFinite(rightX) || !Number.isFinite(eaveY) || !Number.isFinite(peakY)) return;
  const span = rightX - leftX;
  const height = eaveY - peakY;
  if (!(span > 4 && height > 4)) return;

  const isMobile = Boolean(opts.isMobile || opts.mobile || opts.device === 'mobile');
  const mainLw = isMobile ? 1.25 : 1.5;
  const pal = { ...DEFAULT_PALETTE, ...(opts.palette || {}) };
  const lightSign = opts.lightSign === 1 ? 1 : -1;
  const showPegs = opts.showPegs !== false;

  // 强制梁宽硬指标 >= 3.5px
  const mainW = Math.max(MIN_BEAM_WIDTH, opts.beamWidth ?? Math.min(7.8, Math.max(4.8, span * 0.056)));
  const strutW = Math.max(MIN_BEAM_WIDTH, opts.strutWidth ?? Math.min(5.8, Math.max(3.6, mainW * 0.78)));
  const overhang = opts.overhang ?? Math.max(4.0, mainW * 1.02);

  const shadowOx = -lightSign * Math.max(1.1, mainW * 0.25);
  const shadowOy = Math.max(1.2, mainW * 0.28);

  // 1) 主人字椽梁几何（顶部铅垂对接，底部斜切出头，严禁檐下托架）
  const lRafterPoly = buildRafterPoly(cx, peakY, leftX, eaveY, mainW, overhang, -1);
  const rRafterPoly = buildRafterPoly(cx, peakY, rightX, eaveY, mainW, overhang, 1);

  // 2) 下弦水平横梁（Tie beam，精准收在左右主椽梁内边界内，无多余外凸尖角）
  const tieY = eaveY - mainW * 0.14;
  const tieLeftInner = lineIntersect(
    lRafterPoly.pts[3].x, lRafterPoly.pts[3].y,
    lRafterPoly.pts[2].x, lRafterPoly.pts[2].y,
    leftX - 20, tieY, rightX + 20, tieY,
  );
  const tieRightInner = lineIntersect(
    rRafterPoly.pts[3].x, rRafterPoly.pts[3].y,
    rRafterPoly.pts[2].x, rRafterPoly.pts[2].y,
    leftX - 20, tieY, rightX + 20, tieY,
  );
  const tieSpanPad = mainW * 0.26;
  const tieBeamPoly = buildBeveledBeamQuad(
    (tieLeftInner ? tieLeftInner.x : leftX) - tieSpanPad,
    tieY,
    (tieRightInner ? tieRightInner.x : rightX) + tieSpanPad,
    tieY,
    Math.max(MIN_BEAM_WIDTH, mainW * 0.96),
    0,
    0,
  );

  // 3) 上部腰梁（Collar beam）—— 位于山墙高度 56%（自峰向下），精准嵌入主椽内侧
  const collarT = 0.56;
  const collarY = peakY + height * collarT;
  const collarLeft = cx - (span * 0.5) * collarT;
  const collarRight = cx + (span * 0.5) * collarT;
  const collarHalfW = (span * 0.5) * collarT;
  const collarPoly = buildBeveledBeamQuad(
    collarLeft + mainW * 0.05,
    collarY,
    collarRight - mainW * 0.05,
    collarY,
    Math.max(MIN_BEAM_WIDTH, strutW * 1.06),
    0,
    0,
  );

  // 4) 中央立柱（King post）
  const kingPoly = buildBeveledBeamQuad(
    cx,
    peakY + mainW * 0.45,
    cx,
    tieY + strutW * 0.08,
    Math.max(MIN_BEAM_WIDTH, strutW * 1.04),
    0,
    0,
  );

  // 5) 对称交叉斜撑（X-brace / Scissor diagonals）
  const braceInsetX = span * 0.29;
  const diagAPoly = buildBeveledBeamQuad(
    cx - braceInsetX,
    tieY + strutW * 0.02,
    cx + collarHalfW * 0.60,
    collarY - strutW * 0.06,
    strutW,
    strutW * 0.22,
    strutW * 0.22,
  );
  const diagBPoly = buildBeveledBeamQuad(
    cx + braceInsetX,
    tieY + strutW * 0.02,
    cx - collarHalfW * 0.60,
    collarY - strutW * 0.06,
    strutW,
    strutW * 0.22,
    strutW * 0.22,
  );

  // 6) 上部三角小人字撑
  const upperLPoly = buildBeveledBeamQuad(
    cx,
    collarY - strutW * 0.1,
    cx - (span * 0.5) * 0.34,
    peakY + height * 0.34,
    strutW,
    strutW * 0.2,
    strutW * 0.2,
  );
  const upperRPoly = buildBeveledBeamQuad(
    cx,
    collarY - strutW * 0.1,
    cx + (span * 0.5) * 0.34,
    peakY + height * 0.34,
    strutW,
    strutW * 0.2,
    strutW * 0.2,
  );

  // 7) 外侧斜撑（左右下弦内角向腰梁两端）
  const outerLPoly = buildBeveledBeamQuad(
    cx - span * 0.365,
    tieY + strutW * 0.02,
    cx - collarHalfW * 0.88,
    collarY + strutW * 0.06,
    strutW,
    strutW * 0.18,
    strutW * 0.18,
  );
  const outerRPoly = buildBeveledBeamQuad(
    cx + span * 0.365,
    tieY + strutW * 0.02,
    cx + collarHalfW * 0.88,
    collarY + strutW * 0.06,
    strutW,
    strutW * 0.18,
    strutW * 0.18,
  );

  ctx.save();

  // ---- 层级 1：底层后梁（下弦横梁 + 中柱 + 上部小人字撑 + 外侧斜撑）----
  drawBeamFromPoly(ctx, tieBeamPoly, pal, lightSign, { isSecondary: true, rimScale: 0.92, mainLw });
  drawBeamFromPoly(ctx, kingPoly, pal, lightSign, { isSecondary: true, rimScale: 0.9, mainLw });
  drawBeamFromPoly(ctx, upperLPoly, pal, lightSign, { isSecondary: true, rimScale: 0.88, mainLw });
  drawBeamFromPoly(ctx, upperRPoly, pal, lightSign, { isSecondary: true, rimScale: 0.88, mainLw });
  drawBeamFromPoly(ctx, outerLPoly, pal, lightSign, { isSecondary: true, rimScale: 0.88, mainLw });
  drawBeamFromPoly(ctx, outerRPoly, pal, lightSign, { isSecondary: true, rimScale: 0.88, mainLw });

  // ---- 层级 2：交叉斜撑 A（后斜撑）压在中柱与下弦梁上 ----
  drawJointContactShadow(ctx, kingPoly.pts, diagAPoly.pts, pal.overlapShadow, shadowOx, shadowOy);
  drawJointContactShadow(ctx, tieBeamPoly.pts, diagAPoly.pts, pal.overlapShadow, shadowOx * 0.8, shadowOy * 0.9);
  drawBeamFromPoly(ctx, diagAPoly, pal, lightSign, {
    isSecondary: true,
    rimScale: 0.96,
    showStartCap: false,
    showEndCap: false,
    mainLw,
  });

  // ---- 层级 3：交叉斜撑 B（前斜撑）压在 A、中柱与下弦梁上 ----
  drawJointContactShadow(ctx, diagAPoly.pts, diagBPoly.pts, pal.overlapDeep, shadowOx, shadowOy);
  drawJointContactShadow(ctx, kingPoly.pts, diagBPoly.pts, pal.overlapDeep, shadowOx, shadowOy);
  drawJointContactShadow(ctx, tieBeamPoly.pts, diagBPoly.pts, pal.overlapShadow, shadowOx * 0.8, shadowOy * 0.9);
  drawBeamFromPoly(ctx, diagBPoly, pal, lightSign, {
    isSecondary: false,
    rimScale: 1.02,
    showStartCap: false,
    showEndCap: false,
    mainLw,
  });

  // ---- 层级 4：腰梁（Collar beam）压在交叉撑与中柱上 ----
  for (const target of [kingPoly, upperLPoly, upperRPoly, diagAPoly, diagBPoly, outerLPoly, outerRPoly]) {
    drawJointContactShadow(ctx, target.pts, collarPoly.pts, pal.overlapDeep, shadowOx * 0.5, shadowOy * 1.15);
  }
  drawBeamFromPoly(ctx, collarPoly, pal, lightSign, { isSecondary: false, rimScale: 0.98, mainLw });

  // ---- 层级 5：人字主椽梁（最前层，顶部铅垂斜切对接，下端斜切出头）----
  for (const target of [tieBeamPoly, collarPoly, upperLPoly, upperRPoly, outerLPoly, outerRPoly]) {
    drawJointContactShadow(ctx, target.pts, lRafterPoly.pts, pal.overlapDeep, shadowOx, shadowOy);
    drawJointContactShadow(ctx, target.pts, rRafterPoly.pts, pal.overlapDeep, shadowOx, shadowOy);
  }

  // 右主椽与左主椽按受光顺序叠合
  if (lightSign < 0) {
    drawBeamFromPoly(ctx, rRafterPoly, pal, lightSign, {
      isSecondary: false,
      showEndCap: true,
      rimScale: 0.92,
      forceOutLit: true,
      mainLw,
    });
    drawBeamFromPoly(ctx, lRafterPoly, pal, lightSign, {
      isSecondary: false,
      showEndCap: true,
      rimScale: 1.12,
      forceOutLit: true,
      mainLw,
    });
  } else {
    drawBeamFromPoly(ctx, lRafterPoly, pal, lightSign, {
      isSecondary: false,
      showEndCap: true,
      rimScale: 0.92,
      forceOutLit: true,
      mainLw,
    });
    drawBeamFromPoly(ctx, rRafterPoly, pal, lightSign, {
      isSecondary: false,
      showEndCap: true,
      rimScale: 1.12,
      forceOutLit: true,
      mainLw,
    });
  }

  // ---- 层级 6：节点榫卯木销钉（强化交叉关系读图）----
  if (showPegs) {
    const pegR = Math.max(0.95, Math.min(1.5, mainW * 0.21));
    // 屋脊对接销钉（居中于铅垂拼接线下方一点）
    drawPeg(ctx, cx, peakY + mainW * 0.24, pegR * 1.05, pal, lightSign);
    // 腰梁与中柱交点
    drawPeg(ctx, cx, collarY, pegR, pal, lightSign);
    // 腰梁与左右主椽交点
    drawPeg(ctx, collarLeft, collarY, pegR * 0.95, pal, lightSign);
    drawPeg(ctx, collarRight, collarY, pegR * 0.95, pal, lightSign);
    // 中央交叉斜撑 X 交点
    const crossPt = lineIntersect(
      cx - braceInsetX, tieY,
      cx + collarHalfW * 0.60, collarY,
      cx + braceInsetX, tieY,
      cx - collarHalfW * 0.60, collarY,
    );
    if (crossPt) {
      drawPeg(ctx, crossPt.x, crossPt.y, pegR, pal, lightSign);
    }
    // 下弦梁与左右主椽交点
    drawPeg(ctx, leftX + mainW * 0.14, tieY, pegR * 0.95, pal, lightSign);
    drawPeg(ctx, rightX - mainW * 0.14, tieY, pegR * 0.95, pal, lightSign);
  }

  ctx.restore();
}
