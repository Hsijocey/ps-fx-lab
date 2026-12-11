/* PS 2021 图层样式 / 滤镜 复刻引擎（与 Photoshop 2021 逐像素对拍过，见 ps-fx/CLAUDE.md）
 * 浏览器里是全局 PSFX，node 里 module.exports。
 * 图像：{w, h, d: Float32Array(w*h*4)}，RGBA 直通 alpha，0..1。
 */
(function (root) {
'use strict';
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const rad = a => a * Math.PI / 180;

/* ---------- 通道工具 ---------- */
function plane(w, h, v) { const p = new Float32Array(w * h); if (v) p.fill(v); return p; }
function padPlane(p, w, h, P, val) {
  const W = w + 2 * P, H = h + 2 * P, o = plane(W, H, val);
  for (let y = 0; y < h; y++) o.set(p.subarray(y * w, y * w + w), (y + P) * W + P);
  return o;
}
function cropPlane(p, W, P, w, h) {
  const o = plane(w, h);
  for (let y = 0; y < h; y++) o.set(p.subarray((y + P) * W + P, (y + P) * W + P + w), y * w);
  return o;
}
// 一维盒式模糊：窗口 [x-lo, x+hi]，越界取 pv
function box1(p, W, H, wd, horiz, shift, pv) {
  if (wd <= 1) return p;
  const lo = ((wd - 1) >> 1) + shift, hi = wd - 1 - lo, o = plane(W, H);
  const n = horiz ? W : H, m = horiz ? H : W;
  const st = horiz ? 1 : W, ln = horiz ? W : 1;
  for (let j = 0; j < m; j++) {
    const base = j * ln;
    let s = 0;
    for (let k = -lo; k <= hi; k++) s += (k >= 0 && k < n) ? p[base + k * st] : pv;
    for (let i = 0; i < n; i++) {
      o[base + i * st] = s / wd;
      const add = i + hi + 1, rem = i - lo;
      s += (add < n ? p[base + add * st] : pv) - (rem >= 0 ? p[base + rem * st] : pv);
    }
  }
  return o;
}
// PS 图层样式的模糊：每轴两遍宽 w=max(2,S) 的盒式（偶数宽第二遍右移 1）
function tentBlur(p, W, H, S, pv) {
  if (S <= 0) return p;
  const w = Math.max(2, S | 0);
  p = box1(p, W, H, w, false, 0, pv); p = box1(p, W, H, w, false, w % 2 === 0 ? 1 : 0, pv);
  p = box1(p, W, H, w, true, 0, pv); p = box1(p, W, H, w, true, w % 2 === 0 ? 1 : 0, pv);
  return p;
}
// 扩展：out(p) = max_q [a(q)>0]·clamp(a(q)+d-|p-q|)
function dilate(p, W, H, d) {
  if (d <= 0) return p;
  const R = Math.floor(d) + 2, o = Float32Array.from(p), offs = [];
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const r = Math.hypot(dx, dy); if (r < d + 1 && (dx || dy)) offs.push([dx, dy, d - r]);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let m = o[y * W + x];
    for (const [dx, dy, k] of offs) {
      const qx = x - dx, qy = y - dy;
      if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
      const q = p[qy * W + qx]; if (q > 0) { const v = q + k; if (v > m) m = v > 1 ? 1 : v; }
    }
    o[y * W + x] = m;
  }
  return o;
}
// 扩展/阻塞 + 大小 → 遮罩（在 P 宽的外扩画布上）
function spreadBlurPadded(p, W, H, size, spread, pv) {
  const d = Math.floor(size * spread / 100 + 0.5), wb = size - d;
  if (d > 0) p = dilate(p, W, H, d);
  return wb > 0 ? tentBlur(p, W, H, wb, pv) : p;
}
function shiftPlane(p, W, H, dx, dy, pv) {
  if (!dx && !dy) return p;
  const o = plane(W, H, pv);
  for (let y = 0; y < H; y++) { const sy = y - dy; if (sy < 0 || sy >= H) continue;
    for (let x = 0; x < W; x++) { const sx = x - dx; if (sx >= 0 && sx < W) o[y * W + x] = p[sy * W + sx]; } }
  return o;
}
function ioff(angle, dist) {
  const a = rad(angle);
  return [Math.floor(-dist * Math.cos(a) + 0.5 + 1e-4), Math.floor(dist * Math.sin(a) + 0.5 + 1e-4)];
}

/* ---------- 混合模式（b 底色, s 源色）---------- */
const UNCLIPPED = { linearLight: 1, linearDodge: 1, linearBurn: 1 };
function blend(mode, b, s) {
  switch (mode) {
    case 'Nrml': return s;
    case 'Mltp': return b * s;
    case 'Scrn': return 1 - (1 - b) * (1 - s);
    case 'Ovrl': return b < 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s);
    case 'HrdL': return s < 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s);
    case 'SftL': {
      const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
      return s <= 0.5 ? b - (1 - 2 * s) * b * (1 - b) : b + (2 * s - 1) * (d - b);
    }
    case 'linearLight': return b + 2 * s - 1;
    case 'linearDodge': return b + s;
    case 'linearBurn': return b + s - 1;
    case 'CDdg': return s >= 1 ? 1 : clamp01(b / (1 - s));
    case 'CBrn': return s <= 0 ? (b >= 1 ? 1 : 0) : clamp01(1 - (1 - b) / s);
    case 'Drkn': return Math.min(b, s);
    case 'Lghn': return Math.max(b, s);
    case 'Dfrn': return Math.abs(b - s);
  }
  return s;
}
// 在图层颜色上叠一层内部效果：c = clip(c(1-w) + blend·w)
function mixInto(c, n, mode, col, wgt) {
  for (let i = 0; i < n; i++) {
    const w = wgt[i]; if (w <= 0) continue;
    for (let k = 0; k < 3; k++) {
      const b = c[i * 3 + k], s = col ? col[k] : 0;
      c[i * 3 + k] = clamp01(b * (1 - w) + blend(mode, b, s) * w);
    }
  }
}
function mixIntoMap(c, n, mode, colMap, wgt) {
  for (let i = 0; i < n; i++) {
    const w = wgt[i]; if (w <= 0) continue;
    for (let k = 0; k < 3; k++) {
      const b = c[i * 3 + k];
      c[i * 3 + k] = clamp01(b * (1 - w) + blend(mode, b, colMap[i * 3 + k]) * w);
    }
  }
}
// 合成：src（rgb 常量或逐像素，alpha 逐像素）叠到 dst 上
function over(dst, n, srgbConst, srgbMap, sa, mode) {
  const unc = UNCLIPPED[mode];
  for (let i = 0; i < n; i++) {
    const a = sa[i]; if (a <= 0) continue;
    const da = dst.a[i], oa = a + da * (1 - a);
    for (let k = 0; k < 3; k++) {
      const s = srgbMap ? srgbMap[i * 3 + k] : srgbConst[k], b = dst.c[i * 3 + k];
      let mixed = (1 - da) * s + da * blend(mode, b, s);
      if (!unc) mixed = clamp01(mixed);
      dst.c[i * 3 + k] = clamp01((a * mixed + (1 - a) * da * b) / oa);
    }
    dst.a[i] = oa;
  }
}

/* ---------- 渐变 ---------- */
function gradEval(t, stops, smooth, dim) {
  // stops: [{l, v:[...dim]}] 已按 l 排序；Catmull-Rom（端点重复）与线性按 smooth 混合
  const n = stops.length, out = new Array(dim);
  if (t <= stops[0].l) return stops[0].v.slice();
  if (t >= stops[n - 1].l) return stops[n - 1].v.slice();
  let i = 0; while (i < n - 2 && t > stops[i + 1].l) i++;
  const l0 = stops[i].l, l1 = stops[i + 1].l, u = (t - l0) / Math.max(l1 - l0, 1e-9);
  const p0 = stops[i].v, p1 = stops[i + 1].v, pm = stops[Math.max(i - 1, 0)].v, pp = stops[Math.min(i + 2, n - 1)].v;
  const u2 = u * u, u3 = u2 * u;
  for (let k = 0; k < dim; k++) {
    const m0 = 0.5 * (p1[k] - pm[k]), m1 = 0.5 * (pp[k] - p0[k]);
    const cr = (2 * u3 - 3 * u2 + 1) * p0[k] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1[k] + (u3 - u2) * m1;
    const lin = p0[k] * (1 - u) + p1[k] * u;
    out[k] = clamp01(lin + smooth * (cr - lin));
  }
  return out;
}
function gradT(w, h, bbox, angle, scale) {
  const [x0, y0, x1, y1] = bbox, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const a = rad(angle), dx = Math.cos(a), dy = -Math.sin(a), hw = (x1 - x0) / 2, hh = (y1 - y0) / 2;
  const s = Math.min(Math.abs(dx) > 1e-9 ? hw / Math.abs(dx) : 1e18, Math.abs(dy) > 1e-9 ? hh / Math.abs(dy) : 1e18);
  const ex = Math.floor(cx + s * dx + 1e-6), ey = Math.floor(cy + s * dy + 1e-6);
  const sx = Math.floor(cx - s * dx + 1e-6), sy = Math.floor(cy - s * dy + 1e-6);
  const mx = (sx + ex) / 2, my = (sy + ey) / 2;
  const hx = Math.trunc((ex - sx) / 2 * scale / 100), hy = Math.trunc((ey - sy) / 2 * scale / 100);
  const px0 = mx - hx, py0 = my - hy, vx = 2 * hx, vy = 2 * hy, vv = Math.max(vx * vx + vy * vy, 1e-9);
  const t = plane(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t[y * w + x] = ((x - px0) * vx + (y - py0) * vy) / vv;
  return t;
}

/* ---------- 精确欧氏距离变换（Felzenszwalb） ---------- */
function edt(mask, W, H) {
  const INF = 1e20, f = new Float64Array(Math.max(W, H)), d = new Float64Array(W * H);
  const dt1 = (n) => {
    const v = new Int32Array(n), z = new Float64Array(n + 1), o = new Float64Array(n); let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; o[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
    return o;
  };
  for (let i = 0; i < W * H; i++) d[i] = mask[i] ? INF : 0;
  for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) f[y] = d[y * W + x]; const o = dt1(H); for (let y = 0; y < H; y++) d[y * W + x] = o[y]; }
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) f[x] = d[y * W + x]; const o = dt1(W); for (let x = 0; x < W; x++) d[y * W + x] = Math.sqrt(o[x]); }
  return d;
}

/* ---------- 斜面和浮雕（内斜面） ---------- */
function bevelMaps(alpha, w, h, o) {
  const size = o.size | 0, P = size + 4 + (o.soften | 0) * 2, W = w + 2 * P, H = h + 2 * P;
  const a = padPlane(alpha, w, h, P, 0);
  let hgt, k;
  if (o.tech === 'PrBL') {          // 雕刻清晰
    if (size <= 0) { hgt = a.map(v => 0.5 * v); k = 1; }
    else {
      const m = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) m[i] = a[i] >= 0.5;
      const d = edt(m, W, H), M = size + 1, c = size / 2 / M; hgt = plane(W, H);
      for (let i = 0; i < W * H; i++) { const di = d[i] <= 1 ? a[i] : d[i]; hgt[i] = c * Math.min(di, M); }
      k = o.depth / 100;
    }
  } else {                          // 平滑
    if (size <= 0) { hgt = a; k = 1; }       // size 0：深度不起作用（与 PS 对过）
    else { const S = Math.max(2, size); hgt = tentBlur(a, W, H, S, 0); k = S * o.depth / 100; }
  }
  if (o.dir === 'down') k = -k;
  let gx = plane(W, H), gy = plane(W, H);
  const dxp = plane(W, H), dyp = plane(W, H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x; dxp[i] = (hgt[i + 1] - hgt[i - 1]) / 2; dyp[i] = (hgt[i + W] - hgt[i - W]) / 2;
  }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {     // Prewitt（横纵各平均 3 行）
    const i = y * W + x;
    gx[i] = (dxp[i - W] + dxp[i] + dxp[i + W]) / 3 * k; gy[i] = (dyp[i - 1] + dyp[i] + dyp[i + 1]) / 3 * k;
  }
  if (o.soften > 0) { gx = tentBlur(gx, W, H, o.soften | 0, 0); gy = tentBlur(gy, W, H, o.soften | 0, 0); }   // 软化：近似
  const A = rad(o.angle), E = rad(o.alt), L0 = Math.cos(E) * Math.cos(A), L1 = -Math.cos(E) * Math.sin(A), sE = Math.sin(E);
  const hl = plane(w, h), sh = plane(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y + P) * W + x + P, X = gx[i], Y = gy[i];
    const nl = (-X * L0 - Y * L1 + sE) / Math.sqrt(1 + X * X + Y * Y);
    hl[y * w + x] = clamp01((nl - sE) / Math.max(1 - sE, 1e-9));
    sh[y * w + x] = clamp01((sE - nl) / Math.max(sE, 1e-9));
  }
  return { hl, sh };
}

/* ---------- 图层样式总装 ---------- */
// 顺序（与 PS 对过）：投影 → 外发光 → [图层：渐变叠加 → 内阴影 → 斜面(暗调→高光)]
function layerStyle(img, fx, bg) {
  const { w, h, d } = img, n = w * h, alpha = plane(w, h), c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { alpha[i] = d[i * 4 + 3]; c[i * 3] = d[i * 4]; c[i * 3 + 1] = d[i * 4 + 1]; c[i * 3 + 2] = d[i * 4 + 2]; }
  const dst = { c: new Float32Array(n * 3), a: plane(w, h) };
  // bg：null = 透明；[r,g,b] = 纯色底；{w,h,d} = 下面已合成好的图层（效果的混合模式作用在它上面，同 PS）
  if (bg && bg.d) for (let i = 0; i < n; i++) { dst.c[i * 3] = bg.d[i * 4]; dst.c[i * 3 + 1] = bg.d[i * 4 + 1]; dst.c[i * 3 + 2] = bg.d[i * 4 + 2]; dst.a[i] = bg.d[i * 4 + 3]; }
  else if (bg) for (let i = 0; i < n; i++) { dst.c[i * 3] = bg[0]; dst.c[i * 3 + 1] = bg[1]; dst.c[i * 3 + 2] = bg[2]; dst.a[i] = 1; }
  const gl = fx.global || { angle: 120, alt: 30 };
  const ang = e => e.useGlobal ? gl.angle : e.angle;

  const ds = fx.dropShadow;
  if (ds && ds.on) {
    const [dx, dy] = ioff(ang(ds), ds.dist), P = (ds.size | 0) + Math.abs(dx) + Math.abs(dy) + 6, W = w + 2 * P, H = h + 2 * P;
    let m = spreadBlurPadded(padPlane(alpha, w, h, P, 0), W, H, ds.size | 0, ds.spread, 0);
    m = cropPlane(shiftPlane(m, W, H, dx, dy, 0), W, P, w, h);
    for (let i = 0; i < n; i++) m[i] *= ds.opacity / 100 * (ds.knockout && alpha[i] >= 1 ? 0 : 1);
    over(dst, n, ds.color, null, m, ds.mode);
  }
  const og = fx.outerGlow;
  if (og && og.on) {
    const P = (og.size | 0) + 6, W = w + 2 * P, H = h + 2 * P, r = Math.max(og.range, 1) / 100;
    let m = cropPlane(spreadBlurPadded(padPlane(alpha, w, h, P, 0), W, H, og.size | 0, og.spread, 0), W, P, w, h);
    for (let i = 0; i < n; i++) m[i] = alpha[i] >= 1 ? 0 : clamp01(m[i] / r) * og.opacity / 100;
    over(dst, n, og.color, null, m, og.mode);
  }
  const go = fx.gradOverlay;
  if (go && go.on) {
    let bb = [0, 0, w, h];
    if (go.align) {
      let x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] >= 0.5) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 >= 0) bb = [x0, y0, x1 + 1, y1 + 1];
    }
    const t = gradT(w, h, bb, go.angle, go.scale), sm = go.smooth / 100;
    const cs = go.colorStops.map(s => ({ l: s.l, v: s.c.slice() })).sort((a, b) => a.l - b.l);
    const as = go.alphaStops.map(s => ({ l: s.l, v: [s.o / 100] })).sort((a, b) => a.l - b.l);
    const col = new Float32Array(n * 3), wg = plane(w, h);
    for (let i = 0; i < n; i++) {
      let tt = clamp01(t[i]); if (go.reverse) tt = 1 - tt;
      const g = gradEval(tt, cs, sm, 3); col[i * 3] = g[0]; col[i * 3 + 1] = g[1]; col[i * 3 + 2] = g[2];
      wg[i] = gradEval(tt, as, sm, 1)[0] * go.opacity / 100;
    }
    mixIntoMap(c, n, go.mode, col, wg);
  }
  const is = fx.innerShadow;
  if (is && is.on) {
    const [dx, dy] = ioff(ang(is), is.dist), P = (is.size | 0) + Math.abs(dx) + Math.abs(dy) + 6, W = w + 2 * P, H = h + 2 * P;
    const inv = padPlane(alpha.map(v => 1 - v), w, h, P, 1);
    let m = spreadBlurPadded(inv, W, H, is.size | 0, is.choke, 1);
    m = cropPlane(shiftPlane(m, W, H, dx, dy, 1), W, P, w, h);
    for (let i = 0; i < n; i++) m[i] *= is.opacity / 100;
    mixInto(c, n, is.mode, is.color, m);
  }
  const bv = fx.bevel;
  if (bv && bv.on) {
    const { hl, sh } = bevelMaps(alpha, w, h, { size: bv.size, depth: bv.depth, dir: bv.dir, tech: bv.tech, soften: bv.soften,
      angle: ang(bv), alt: bv.useGlobal ? gl.alt : bv.alt });
    for (let i = 0; i < n; i++) { sh[i] *= bv.shOpacity / 100; hl[i] *= bv.hlOpacity / 100; }
    mixInto(c, n, bv.shMode, bv.shColor, sh);
    mixInto(c, n, bv.hlMode, bv.hlColor, hl);
  }
  over(dst, n, null, c, alpha, 'Nrml');
  const out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { out[i * 4] = dst.c[i * 3]; out[i * 4 + 1] = dst.c[i * 3 + 1]; out[i * 4 + 2] = dst.c[i * 3 + 2]; out[i * 4 + 3] = dst.a[i]; }
  return { w, h, d: out };
}

/* ---------- 滤镜（在 0..255 上算，每步后按 8 位取整，同 PS 8 位文档） ---------- */
function to255(img) { const o = new Float32Array(img.d.length); for (let i = 0; i < o.length; i++) o[i] = img.d[i] * 255; return o; }
function from255(w, h, a) { const d = new Float32Array(a.length); for (let i = 0; i < a.length; i++) d[i] = Math.round(Math.min(255, Math.max(0, a[i]))) / 255; return { w, h, d }; }

// 动感模糊：端点取整 → 双三次(a=-0.75)错切 → 横向 n 点平均 → 反错切
function keys(x) { const a = -0.75; x = Math.abs(x); return x <= 1 ? (a + 2) * x * x * x - (a + 3) * x * x + 1 : x < 2 ? a * x * x * x - 5 * a * x * x + 8 * a * x - 4 * a : 0; }
function motionPlane(p, W, H, offs, n, P) {
  // p: W×H 平面（已转置为“横向为主”）；返回 W×H
  const BH = H + 2 * P, big = new Float32Array(W * BH);
  for (let y = 0; y < BH; y++) { const sy = Math.min(H - 1, Math.max(0, y - P)); big.set(p.subarray(sy * W, sy * W + W), y * W); }
  const shear = (src, sgn) => {
    const o = new Float32Array(W * BH);
    for (let x = 0; x < W; x++) {
      const of = sgn * offs[x], i0 = Math.floor(of), f = of - i0, k0 = keys(-1 - f), k1 = keys(-f), k2 = keys(1 - f), k3 = keys(2 - f);
      for (let y = 0; y < BH; y++) {
        const yy = y + i0, c = (j) => src[Math.min(BH - 1, Math.max(0, yy + j)) * W + x];
        let v = k0 * c(-1) + k1 * c(0) + k2 * c(1) + k3 * c(2);
        o[y * W + x] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
    return o;
  };
  const J = shear(big, 1), acc = new Float32Array(W * BH), j0 = -Math.floor(n / 2);
  for (let y = 0; y < BH; y++) for (let x = 0; x < W; x++) {
    let s = 0; for (let j = j0; j < j0 + n; j++) s += J[y * W + Math.min(W - 1, Math.max(0, x - j))];
    acc[y * W + x] = s / n;
  }
  const O = shear(acc, -1), out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) out.set(O.subarray((y + P) * W, (y + P) * W + W), y * W);
  return out;
}
function motionBlur(img, angle, dist) {
  const { w, h } = img, a = rad(angle);
  const rx = Math.trunc(dist * Math.cos(a) + 0.5), ry = Math.trunc(dist * Math.sin(a) + 0.5);
  if (!rx && !ry) return img;
  let tr, s, n;
  if (Math.abs(rx) >= Math.abs(ry)) { tr = false; s = rx ? -ry / rx : 0; n = Math.abs(rx) + 1; }
  else { tr = true; s = -rx / ry; n = Math.abs(ry) + 1; }
  const W = tr ? h : w, H = tr ? w : h, offs = new Float32Array(W);
  let mo = 0; for (let x = 0; x < W; x++) { offs[x] = (x + 0.5) * s; mo = Math.max(mo, Math.abs(offs[x])); }
  const P = Math.ceil(mo) + 4, src = to255(img), N = w * h, out = new Float32Array(N * 4);
  const opaque = img.d.every((v, i) => i % 4 !== 3 || v >= 1);
  for (let ch = 0; ch < 4; ch++) {
    if (opaque && ch === 3) { for (let i = 0; i < N; i++) out[i * 4 + 3] = 255; continue; }
    const p = new Float32Array(W * H);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; let v = src[i * 4 + ch]; if (!opaque && ch < 3) v *= src[i * 4 + 3] / 255;
      p[tr ? x * W + y : y * W + x] = v;
    }
    const q = motionPlane(p, W, H, offs, n, P);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[(y * w + x) * 4 + ch] = q[tr ? x * W + y : y * W + x];
  }
  if (!opaque) for (let i = 0; i < N; i++) { const A = out[i * 4 + 3]; for (let k = 0; k < 3; k++) out[i * 4 + k] = A > 0 ? out[i * 4 + k] * 255 / A : 0; }
  return from255(w, h, out);
}

// 表面模糊：(2r+1)² 方窗，边缘复制，权重 max(0, 1-|q-p|/(2.5T))，每通道独立
function surfaceBlur(img, r, T) {
  const { w, h } = img, src = to255(img), out = new Float32Array(src.length), k = 1 / (2.5 * T);
  const opaque = img.d.every((v, i) => i % 4 !== 3 || v >= 1);
  for (let ch = 0; ch < 4; ch++) {
    if (opaque && ch === 3) { for (let i = 0; i < w * h; i++) out[i * 4 + 3] = 255; continue; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = src[(y * w + x) * 4 + ch]; let sw = 0, sv = 0;
      for (let dy = -r; dy <= r; dy++) {
        const yy = Math.min(h - 1, Math.max(0, y + dy)) * w;
        for (let dx = -r; dx <= r; dx++) {
          const q = src[(yy + Math.min(w - 1, Math.max(0, x + dx))) * 4 + ch], wt = 1 - Math.abs(q - p) * k;
          if (wt > 0) { sw += wt; sv += wt * q; }
        }
      }
      out[(y * w + x) * 4 + ch] = sv / sw;
    }
  }
  return from255(w, h, out);
}

// 光照效果（聚光灯；纹理通道 → 高度 → 法线）
// 聚光衰减 att = (1 - s^q)^k，s = sinθ/sin(锥半角 45°)，方向单位化。afpw → (q, k) 逐个用 PS 拟合（le_fitq6.py，
// 聚光 -100..100 全范围 max ≤2，残差就是 8 位量化）。afpw = 1（聚光 0）时正好 1 - s² = cos2θ。
// 单参数 1 - s^q 在聚光高时锥边偏亮，预设「柔化点光」「五处上射光」这类强灯会差到 10 级，所以加了 k。
const PW_TAB = [[0.25, 0.4442, 0.9754], [0.3125, 0.5663, 0.979], [0.390625, 0.7213, 0.9822], [0.5, 0.9424, 0.986], [0.7, 1.3574, 0.9922], [1, 1.9985, 1.0005],
  [1.3, 2.6554, 1.0076], [1.608321, 3.3468, 1.0154], [2.282167, 4.8856, 1.0285], [3.0315, 6.6354, 1.0405], [4.76152, 10.7358, 1.0586], [6.214, 14.223, 1.0686],
  [8.68864, 20.208, 1.0809], [12.277318, 28.8996, 1.0894], [16.413086, 38.9395, 1.0952]];
function spotQK(pw) {   // 在 ln(afpw) 上线性插值 q/afpw 和 k（两者都很平滑）
  const T = PW_TAB, x = Math.log(Math.max(1e-3, pw)); let i = 1;
  while (i < T.length - 1 && pw > T[i][0]) i++;
  const a = T[i - 1], b = T[i], f = (x - Math.log(a[0])) / (Math.log(b[0]) - Math.log(a[0]));
  const r = a[1] / a[0] + f * (b[1] / b[0] - a[1] / a[0]), k = a[2] + f * (b[2] - a[2]);
  return [r * pw, Math.max(0.5, k)];
}
// PS 界面数值 ↔ 描述符：强度 mult = 0.04 × 界面值（-100..100）；高度 BmpA = 10 × 界面值（-100..100）；
// 聚光 afpw = (1 + 0.75 s)^(3 + 2 s)，s = 界面值/100（-100..100）。PS 里 23 个界面值实测全对上：
// -100→0.25、-50→0.390625、0→1、50→1.375⁴=3.57446、100→1.75⁵=16.41309 …
function hotspotToAfpw(u) { const s = Math.max(-1, Math.min(1, u / 100)); return Math.pow(1 + 0.75 * s, 3 + 2 * s); }
function afpwToHotspot(p) {   // 反查（显示用，PS 截断成整数）
  let lo = -100, hi = 100; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (hotspotToAfpw(m) < p) lo = m; else hi = m; } return (lo + hi) / 2;
}
// 灯：{ type:'spot'|'point'|'infinite', on, x, y, z（图像坐标：y 向下，z 朝观察者），dx, dy, dz（方向，同样 y 向下），color[0..1], mult, afpw, cone }
// 旧格式（x,y,z,tx,ty,intensity,focus）也认
function lighting(img, o) {
  const { w, h, d } = img, out = new Float32Array(d.length);
  // 纹理通道 → 法线（中心差分、四周环绕，k = BmpA × 0.4（17 个预设对过：0.392 时强灯下凹凸边缘差 10 级，0.4 全部 ≤3）；BmpA = 界面「高度」× 10，可为负）
  const chIdx = { r: 0, g: 1, b: 2, a: 3 }[o.texture], kb = 0.4 * (o.height || 0) * (o.whiteHigh === false ? -1 : 1);
  const camZ = h / 2 / Math.tan(rad(15)), cam = [w / 2, h / 2, o.camZ || camZ];
  const amb = (o.ambience / 100), ac = o.ambColor || [1, 1, 1], gl = o.gloss, mt = (o.metallic + 100) / 200, ex = 1 + o.exposure / 100;
  const lights = o.lights.filter(L => L.on !== false).map(L => {
    const type = L.type || 'spot', mult = L.mult !== undefined ? L.mult : L.intensity, afpw = L.afpw !== undefined ? L.afpw : L.focus;
    const pos = [L.x || 0, h - (L.y || 0), L.z || 0];
    let dv = L.dx !== undefined ? [L.dx, -L.dy, L.dz] : [L.tx - L.x, -(L.ty - L.y), -L.z];
    const dl = Math.hypot(...dv) || 1; dv = dv.map(v => v / dl);
    const C = rad((L.cone || 90) / 2);
    const [q, k] = spotQK(afpw);
    return { type, pos, dv, col: L.color, I: mult * ex, q, k, sinC: Math.sin(C), cosC: Math.cos(C) };
  });
  const SPC = o.specC || 2 / 15, SPN = o.specN || 2;   // 高光 = (光泽+100)/200 · 2/15 · I · sp · (N·H)²（光泽 1400 的预设「交叉光」验证过指数就是 2）
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let N0 = 0, N1 = 0, N2 = 1;
    if (chIdx !== undefined && kb) {
      const L = d[(y * w + (x - 1 + w) % w) * 4 + chIdx], R = d[(y * w + (x + 1) % w) * 4 + chIdx];
      const U = d[(((y - 1 + h) % h) * w + x) * 4 + chIdx], D = d[(((y + 1) % h) * w + x) * 4 + chIdx];
      const gx = (R - L) / 2, gy = (D - U) / 2; N0 = -kb * gx; N1 = kb * gy; const nn = Math.hypot(N0, N1, 1); N0 /= nn; N1 /= nn; N2 = 1 / nn;
    }
    const Px = x + 0.5, Py = h - (y + 0.5);   // 像素中心（实测：换成角点误差大几十倍）
    let Vx = cam[0] - Px, Vy = cam[1] - Py, Vz = cam[2]; const vl = Math.hypot(Vx, Vy, Vz); Vx /= vl; Vy /= vl; Vz /= vl;
    const obj = [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]], acc = [obj[0] * ac[0] * amb, obj[1] * ac[1] * amb, obj[2] * ac[2] * amb];
    for (const L of lights) {
      let vx, vy, vz, sp = 1;
      if (L.type === 'infinite') { vx = L.dv[0]; vy = L.dv[1]; vz = L.dv[2]; }
      else {
        vx = Px - L.pos[0]; vy = Py - L.pos[1]; vz = -L.pos[2]; const dl = Math.hypot(vx, vy, vz); vx /= dl; vy /= dl; vz /= dl;
        if (L.type === 'spot') {   // 点光没有距离衰减（实测），聚光灯只多一个锥形衰减
          const cth = Math.max(-1, Math.min(1, vx * L.dv[0] + vy * L.dv[1] + vz * L.dv[2]));   // 方向单位化（矩阵里那个 0.99845 长度不参与）
          if (cth <= L.cosC) continue;
          const sn = Math.sqrt(Math.max(0, 1 - cth * cth)) / L.sinC; if (sn >= 1) continue;
          sp = Math.pow(1 - Math.pow(sn, L.q), L.k);
        }
      }
      const cosI = Math.max(0, -(vx * N0 + vy * N1 + vz * N2));
      let hx = -vx + Vx, hy = -vy + Vy, hz = -vz + Vz; const hl = Math.hypot(hx, hy, hz); hx /= hl; hy /= hl; hz /= hl;
      const nh = Math.max(0, Math.min(1, hx * N0 + hy * N1 + hz * N2));
      const spec = (gl + 100) / 200 * SPC * L.I * sp * Math.pow(nh, SPN);   // 背光面（cosI≤0）也有高光：实测关掉会差几十级
      for (let k = 0; k < 3; k++) {
        acc[k] += obj[k] * L.col[k] * L.I * cosI * sp + (L.col[k] * (1 - mt) + obj[k] * L.col[k] * mt) * spec;
      }
    }
    out[i * 4] = acc[0] * 255; out[i * 4 + 1] = acc[1] * 255; out[i * 4 + 2] = acc[2] * 255; out[i * 4 + 3] = d[i * 4 + 3] * 255;
  }
  return from255(w, h, out);
}

/* ---------- 总流程：滤镜（按顺序）→ 图层样式 ---------- */
// 选区：m = 0..1（同画布大小）。按预乘 alpha 在 a（选区外）和 b（选区内）之间插值；q8 = 结果按 8 位取整
function mixSel(a, b, m, q8) {
  const n = a.w * a.h, d = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const t = m[i], j = i * 4, aa = a.d[j + 3] * (1 - t), ba = b.d[j + 3] * t, A = aa + ba;
    for (let k = 0; k < 3; k++) d[j + k] = A > 0 ? (a.d[j + k] * aa + b.d[j + k] * ba) / A : 0;
    d[j + 3] = A;
    if (q8) for (let k = 0; k < 4; k++) d[j + k] = Math.round(d[j + k] * 255) / 255;
  }
  return { w: a.w, h: a.h, d };
}
const FX_KEYS = ['dropShadow', 'outerGlow', 'gradOverlay', 'innerShadow', 'bevel'];
function applyFilter(img, f) {
  if (f.type === 'lighting') return lighting(img, f);
  if (f.type === 'surface') return surfaceBlur(img, Math.max(1, f.radius | 0), Math.max(2, f.threshold | 0));
  if (f.type === 'motion') return motionBlur(img, f.angle, f.dist);
  return img;
}
function shiftImg(img, dx, dy) {
  const { w, h } = img, d = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) { const sy = y - dy; if (sy < 0 || sy >= h) continue;
    for (let x = 0; x < w; x++) { const sx = x - dx; if (sx < 0 || sx >= w) continue; const i = (y * w + x) * 4, j = (sy * w + sx) * 4; d[i] = img.d[j]; d[i + 1] = img.d[j + 1]; d[i + 2] = img.d[j + 2]; d[i + 3] = img.d[j + 3]; } }
  return { w, h, d };
}
/* 多图层合成（同 PS）：从下往上，每层带自己的图层样式叠到下面已合成的结果上。
   cfg = { w, h, bg:[r,g,b]|null, global:{angle,alt}, selMask, layers:[{img, fx, visible, dx, dy, preview:滤镜|null}] }
   preview = 正在预览的滤镜（只作用于该层；有 selMask 时只在选区内） */
/* IPV 质感台效果（ipv/ipv_fx.js，要先加载）：在图层像素上、图层样式之下，按 pct% 和原像素混合。
   满强度的结果按图层像素对象缓存（worker 和主线程都按图层版本复用同一个对象），拖「应用 %」只重新混合。 */
const ipvCache = new WeakMap();
function ipvFull(img, cacheable) {
  const IPV = root.PSFX_IPV || (typeof globalThis !== 'undefined' && globalThis.PSFX_IPV);
  if (!IPV) throw new Error('IPV 质感台模块没加载（ipv/*.js）');
  if (cacheable && ipvCache.has(img)) return ipvCache.get(img);
  const full = IPV.run(img);
  if (cacheable) ipvCache.set(img, full);
  return full;
}
function ipvMix(img, full, pct) {
  const t = Math.max(0, Math.min(100, pct)) / 100;
  if (!full || t <= 0) return img;
  if (t >= 1) return full;
  const d = new Float32Array(img.d.length), a = img.d, b = full.d;
  for (let i = 0; i < d.length; i++) d[i] = a[i] + (b[i] - a[i]) * t;   // 透明度两边一样，直接按 RGBA 线性混合
  return { w: img.w, h: img.h, d };
}
function ipvLayer(img, ipv) { return ipv && ipv.on && ipv.pct > 0 ? ipvMix(img, ipvFull(img, false), ipv.pct) : img; }
function compose(cfg) {
  let acc = null;
  if (cfg.bg) { const d = new Float32Array(cfg.w * cfg.h * 4); for (let i = 0; i < cfg.w * cfg.h; i++) { d[i * 4] = cfg.bg[0]; d[i * 4 + 1] = cfg.bg[1]; d[i * 4 + 2] = cfg.bg[2]; d[i * 4 + 3] = 1; } acc = { w: cfg.w, h: cfg.h, d }; }
  for (const L of cfg.layers) {
    if (!L.visible) continue;
    let im = L.img;
    const ipvOn = L.ipv && L.ipv.on && L.ipv.pct > 0;
    if (L.preview) {
      if (L.dx || L.dy) im = shiftImg(im, L.dx | 0, L.dy | 0);
      const nx = applyFilter(im, L.preview); im = cfg.selMask ? mixSel(im, nx, cfg.selMask, true) : nx;
      if (ipvOn) im = ipvMix(im, ipvFull(im, false), L.ipv.pct);
    } else {
      // 没在预览滤镜：IPV 结果跟着图层像素缓存，先算再平移（效果只看内容外框，平移不影响）
      if (ipvOn) im = ipvMix(im, ipvFull(im, true), L.ipv.pct);
      if (L.dx || L.dy) im = shiftImg(im, L.dx | 0, L.dy | 0);
    }
    const fx = Object.assign({}, L.fx || {}, { global: cfg.global });
    const anyFx = FX_KEYS.some(k => fx[k] && fx[k].on);
    acc = anyFx || acc ? layerStyle(im, fx, acc) : im;
  }
  return acc || { w: cfg.w, h: cfg.h, d: new Float32Array(cfg.w * cfg.h * 4) };
}
function render(img, cfg) {
  let cur = img;
  if (cfg.pad > 0) cur = padImage(cur, cfg.pad | 0);
  const m = cfg.selMask && cfg.selMask.length === cur.w * cur.h ? cfg.selMask : null;
  for (const f of cfg.filters || []) {
    if (!f.on) continue;
    let nx;
    if (f.type === 'lighting') nx = lighting(cur, f);
    else if (f.type === 'surface') nx = surfaceBlur(cur, Math.max(1, f.radius | 0), Math.max(2, f.threshold | 0));
    else if (f.type === 'motion') nx = motionBlur(cur, f.angle, f.dist);
    else continue;
    cur = m && f.sel ? mixSel(cur, nx, m, true) : nx;
  }
  const fx = cfg.fx || {};
  const anyFx = FX_KEYS.some(k => fx[k] && fx[k].on);
  if (!anyFx && !cfg.bg) return cur;
  const selKeys = m ? FX_KEYS.filter(k => fx[k] && fx[k].on && fx[k].sel) : [];
  const all = layerStyle(cur, fx, cfg.bg);
  if (!selKeys.length) return all;
  // 选区外 = 去掉「仅在选区内」的那些效果；选区内 = 全部效果
  const fxOut = Object.assign({}, fx); for (const k of selKeys) fxOut[k] = Object.assign({}, fx[k], { on: false });
  const outside = FX_KEYS.some(k => fxOut[k] && fxOut[k].on) || cfg.bg ? layerStyle(cur, fxOut, cfg.bg) : cur;
  return mixSel(outside, all, m, false);
}
function padImage(img, P) {
  const W = img.w + 2 * P, H = img.h + 2 * P, d = new Float32Array(W * H * 4);
  for (let y = 0; y < img.h; y++) d.set(img.d.subarray(y * img.w * 4, (y + 1) * img.w * 4), ((y + P) * W + P) * 4);
  return { w: W, h: H, d };
}
function fromRGBA8(w, h, u8) { const d = new Float32Array(w * h * 4); for (let i = 0; i < d.length; i++) d[i] = u8[i] / 255; return { w, h, d }; }
function toRGBA8(img) { const u = new Uint8ClampedArray(img.d.length); for (let i = 0; i < u.length; i++) u[i] = Math.round(img.d[i] * 255); return u; }

// 光照效果「界面值」（app.js 的 S.flt.lighting、le_presets.js 的预设，全是 PS 界面上的数）→ lighting() 的参数。
// 灯位置按画布归一化：x/W、y/H（y 向下）、z/H；聚光灯另有照射点 tx,ty；无限光存方向 dx,dy,dz（y 向下，dz<0 朝画面）。
// mult = 0.04×强度，afpw = (1+0.75s)^(3+2s)，BmpA = 10×高度
function leConfig(st, W, H) {
  const hx = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);
  const lights = st.lights.map(l => {
    const o = { type: l.type, on: l.on !== false, color: hx(l.color), mult: 0.04 * l.intensity, afpw: hotspotToAfpw(l.hotspot || 0), cone: 90 };
    if (l.type === 'infinite') Object.assign(o, { dx: l.dx, dy: l.dy, dz: l.dz });
    else Object.assign(o, { x: l.x * W, y: l.y * H, z: l.z * H },
      l.type === 'spot' ? { dx: (l.tx - l.x) * W, dy: (l.ty - l.y) * H, dz: -l.z * H } : { dx: 0, dy: 0, dz: -1 });
    return o;
  });
  return { type: 'lighting', lights, exposure: st.exposure, gloss: st.gloss, metallic: st.metallic, ambience: st.ambience,
    ambColor: hx(st.colorize), texture: st.texture, height: st.height * 10 };
}
const api = { render, compose, ipvLayer, ipvFull, ipvMix, applyFilter,shiftImg, mixSel, layerStyle, motionBlur, surfaceBlur, lighting, hotspotToAfpw, afpwToHotspot, leConfig, bevelMaps, fromRGBA8, toRGBA8, padImage, ioff, gradEval };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PSFX = api;
})(typeof self !== 'undefined' ? self : this);
