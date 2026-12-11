/* 一键套用「IPV 质感台」（美工工作台 ipv/）的默认成品效果。直接调用它原样拷过来的代码（ipv_sync.js）：
   ① 工人明暗流程 TNOIPVWorker.process —— 质感台默认参数：风格强度 100%、浮雕与立体光 100%、柔笔提亮 100%、去碎纹 70%、
      亮度 0、保留原色 0（出灰度）、细浮雕/体积/柔笔/曲线都开、轮廓(useRim) 关（质感台在成品尺寸另做边缘细浮雕）、规格 60；
   ② 边缘细浮雕 TNOEdgeRelief —— 宽 1.3px、立体强度 140%、方向 120°、柔和 0、不透明度 100%。
   质感台默认的颜色查找 / 图案 / 光照 / 渐变 / 黑色外发光 / 锐化都是关的，所以成品 = ① + ②。
   和质感台的区别只有尺寸：质感台最后把素材缩到 60px 放进 100×100；这里保持图层原尺寸和位置。
   图层内容 ≤60px 时，结果和把同一张图导入质感台得到的成品逐像素相同（素材不会被放大或缩小）。
   process 一次最多 160000 像素：内容太大时先按面积缩到能处理的尺寸，算完把颜色按双线性放回原尺寸，透明度用原图的。 */
(function (root) {
  'use strict';
  const OPTS = { tones: null, strength: 1, relief: 1, light: 1, softness: 0.7, exposure: 0, contrast: 0, colorKeep: 0,
    sourceAware: false, sourceAwareStrength: 1, sharpenOn: false, useEmboss: true, useVolume: true, usePaint: true, useRim: false, useTone: true,
    shadow: false, targetSize: 60, stages: false };
  const EDGE = { on: true, strength: 1.4, width: 1.3, softness: 0, direction: 120, opacity: 1, highlight: 1, shadow: 1 };
  const padOf = n => Math.ceil(n / 56 * 9) + 2;   // 质感台 prepareSource 的留边
  const MAXN = 160000;
  let LIM = 1; while ((LIM + 1 + 2 * padOf(LIM + 1)) ** 2 <= MAXN) LIM++;   // 留边后不超过 process 上限的最大边长（298）

  function padded(im, p) {
    const out = { width: im.width + 2 * p, height: im.height + 2 * p, data: new Uint8ClampedArray((im.width + 2 * p) * (im.height + 2 * p) * 4) };
    for (let y = 0; y < im.height; y++) out.data.set(im.data.subarray(y * im.width * 4, (y + 1) * im.width * 4), ((y + p) * out.width + p) * 4);
    return out;
  }
  function crop(im, x0, y0, w, h) {
    const out = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    for (let y = 0; y < h; y++) out.data.set(im.data.subarray(((y + y0) * im.width + x0) * 4, ((y + y0) * im.width + x0 + w) * 4), y * w * 4);
    return out;
  }
  // 小图 → 大图：预乘双线性取颜色，透明度用原图（alpha8）
  function upColor(small, w, h, alpha8) {
    const out = new Uint8ClampedArray(w * h * 4), sw = small.width, sh = small.height, s = small.data;
    const at = (x, y, k) => { x = Math.max(0, Math.min(sw - 1, x)); y = Math.max(0, Math.min(sh - 1, y)); const j = (y * sw + x) * 4; return k < 3 ? s[j + k] * s[j + 3] : s[j + 3]; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const fx = (x + 0.5) * sw / w - 0.5, fy = (y + 0.5) * sh / h - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, v = [0, 0, 0, 0];
      for (let k = 0; k < 4; k++) v[k] = (at(x0, y0, k) * (1 - tx) + at(x0 + 1, y0, k) * tx) * (1 - ty) + (at(x0, y0 + 1, k) * (1 - tx) + at(x0 + 1, y0 + 1, k) * tx) * ty;
      const i = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) out[i + k] = v[3] > 1e-6 ? Math.round(v[k] / v[3]) : 0;
      out[i + 3] = alpha8[y * w + x];
    }
    return { width: w, height: h, data: out };
  }
  // img = engine 的浮点图 {w,h,d: RGBA 0..1}；返回同尺寸的成品（满强度），没有不透明内容时返回 null
  function run(img) {
    const W = root.TNOIPVWorker, ER = root.TNOEdgeRelief, R = root.TNOIPV_RECIPE;
    if (!W || !ER || !R) throw new Error('IPV 质感台模块没加载');
    const { w, h, d } = img, u8 = new Uint8ClampedArray(d.length);
    for (let i = 0; i < d.length; i++) u8[i] = Math.round(d[i] * 255);
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (u8[(y * w + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null;
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1, full = { width: w, height: h, data: u8 }, src = crop(full, x0, y0, cw, ch);
    const work = Math.max(cw, ch) > LIM ? W.resizeMaterial(src, LIM) : src;   // resizeMaterial 只缩不放，按面积积分
    const p = padOf(Math.max(work.width, work.height));
    let res = W.process(padded(work, p), OPTS, R).image;
    res = crop(res, p, p, work.width, work.height);
    if (work !== src) { const a8 = new Uint8ClampedArray(cw * ch); for (let i = 0; i < a8.length; i++) a8[i] = src.data[i * 4 + 3]; res = upColor(res, cw, ch, a8); }
    // 边缘细浮雕在成品尺寸上做；四周留 2px 透明，免得贴着画布边的内容被当成边缘
    const e = ER.apply(padded(res, 2), EDGE);
    res = crop(e, 2, 2, cw, ch);
    const out = new Float32Array(d);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const i = ((y + y0) * w + x + x0) * 4, j = (y * cw + x) * 4;
      for (let k = 0; k < 4; k++) out[i + k] = res.data[j + k] / 255;
    }
    return { w, h, d: out };
  }
  root.PSFX_IPV = { run, OPTS, EDGE, LIM };
})(typeof window !== 'undefined' ? window : globalThis);
