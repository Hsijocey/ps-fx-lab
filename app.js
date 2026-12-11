/* 界面：照 PS 的机制
   - 文档 = 若干图层（像素）。打开图片 = 一个图层，不带任何效果。
   - 滤镜（光照效果 / 表面模糊 / 动感模糊）直接改当前图层的像素；开关只是预览，按「应用」才写进去；
     有选区时只改选区内；可以反复按，每次叠一层（= PS 的 Ctrl+F 再次应用）。
   - 图层样式跟着图层走（不改像素）；想只给一部分加：选区 → 拷贝到新图层 → 给新图层加；
     「栅格化图层样式」把效果烤进像素，之后可以再加一次。
   - 撤销 / 重做；向下合并；移动工具。
   计算在 worker 里跑 engine.js 的 compose。 */
(function () {
'use strict';
const $ = s => document.querySelector(s);
const MODES = [['Nrml', '正常'], ['Mltp', '正片叠底'], ['Scrn', '滤色'], ['Ovrl', '叠加'], ['SftL', '柔光'], ['HrdL', '强光'], ['linearLight', '线性光'],
  ['CDdg', '颜色减淡'], ['linearDodge', '线性减淡(添加)'], ['CBrn', '颜色加深'], ['linearBurn', '线性加深'], ['Drkn', '变暗'], ['Lghn', '变亮'], ['Dfrn', '差值']];
const GRAD_PRESETS = {
  bt: { name: '黑 → 透明（PSD 里最常用）', colorStops: [{ l: 0, c: '#000000' }, { l: 100, c: '#ffffff' }], alphaStops: [{ l: 0, o: 100 }, { l: 100, o: 0 }] },
  bw: { name: '黑 → 白', colorStops: [{ l: 0, c: '#000000' }, { l: 100, c: '#ffffff' }], alphaStops: [{ l: 0, o: 100 }, { l: 100, o: 100 }] },
  wt: { name: '白 → 透明', colorStops: [{ l: 0, c: '#ffffff' }, { l: 100, c: '#ffffff' }], alphaStops: [{ l: 0, o: 100 }, { l: 100, o: 0 }] },
  metal: { name: '金属条纹', colorStops: [{ l: 0, c: '#333333' }, { l: 32, c: '#dedbdb' }, { l: 63, c: '#333333' }, { l: 80, c: '#eeeeee' }, { l: 100, c: '#7e7c7c' }], alphaStops: [{ l: 0, o: 100 }, { l: 100, o: 100 }] },
};
const FX_KEYS = ['bevel', 'innerShadow', 'gradOverlay', 'outerGlow', 'dropShadow'];
const FLT_KEYS = ['lighting', 'surface', 'motion'];
const deep = o => JSON.parse(JSON.stringify(o));
// 图层样式的参数 = 截图里的斜面 + 112 个 PSD 里最常见的设置；新图层一律「不开」
function fxDefaults() {
  return {
    bevel: { on: false, tech: 'SfBL', depth: 126, dir: 'up', size: 0, soften: 0, angle: 104, alt: 32, useGlobal: true,
      hlMode: 'linearLight', hlColor: '#ffffff', hlOpacity: 61, shMode: 'Mltp', shColor: '#000000', shOpacity: 45 },
    innerShadow: { on: false, mode: 'Mltp', color: '#000000', opacity: 35, angle: -58, useGlobal: false, dist: 3, choke: 0, size: 7 },
    gradOverlay: { on: false, mode: 'Mltp', opacity: 26, angle: 101, scale: 93, align: true, reverse: false, smooth: 100,
      colorStops: GRAD_PRESETS.bt.colorStops.map(s => ({ ...s })), alphaStops: GRAD_PRESETS.bt.alphaStops.map(s => ({ ...s })) },
    outerGlow: { on: false, mode: 'Mltp', color: '#000000', opacity: 92, spread: 0, size: 7, range: 50 },
    dropShadow: { on: false, mode: 'Mltp', color: '#000000', opacity: 58, angle: 120, useGlobal: false, dist: 1, spread: 35, size: 1, knockout: true },
    ipv: { on: false, pct: 100 },   // IPV 质感台效果（最底层，默认不开）
  };
}
const ipvOf = fx => fx.ipv || (fx.ipv = { on: false, pct: 100 });
// 光照效果：数值全部是 PS 2021 界面上的数（强度/聚光/曝光度/光泽/金属质感/环境/高度 都是 -100..100）。
// 灯的位置按画布归一化：x/W、y/H（y 向下）、z/H；聚光灯另存照射点 tx,ty；无限光存方向 dx,dy,dz（y 向下，dz<0 = 朝画面）。
// 默认 = 112 个 PSD 里最常见的那盏灯（强度 17、聚光 33.6，曝光 15、光泽 58、金属 100、环境 64、纹理 红、高度 1）
function leDefaults() {
  return { prev: false, preset: '', cur: 0,
    lights: [{ type: 'spot', name: '聚光灯 1', on: true, color: '#ffffff', intensity: 17, hotspot: 33.6, x: 0.307, y: -0.049, z: 0.538, tx: 0.459, ty: 0.223 }],
    colorize: '#ffffff', exposure: 15, gloss: 58, metallic: 100, ambience: 64, texture: 'r', height: 1 };
}
function leMigrate(o) {   // 旧版（一盏聚光、内部数值）→ 新格式
  const n = leDefaults(); if (!o || typeof o !== 'object') return n;
  if (Array.isArray(o.lights) && o.focus === undefined && o.zf === undefined) {
    // 旧控件能把聚光灯拖到光轴偏离竖直 ≥ 45°（PS 不可能出现，光锥越过地平线）：一次性拉回 40°（PS「默认」预设是 37.8°）
    for (const L of o.lights) if (L.type === 'spot') {
      const dx = L.tx - L.x, dy = L.ty - L.y, r = Math.hypot(dx, dy), z = Math.max(1e-4, L.z);
      if (r > 0 && Math.atan2(r, z) > 44 * Math.PI / 180) { const t = z * Math.tan(40 * Math.PI / 180); L.tx = L.x + dx / r * t; L.ty = L.y + dy / r * t; }
    }
    return Object.assign(n, o);
  }
  const L = n.lights[0];
  if (o.x !== undefined) Object.assign(L, { x: o.x, y: o.y, z: o.zf, tx: o.tx, ty: o.ty });
  if (o.color) L.color = o.color;
  if (o.intensity !== undefined) L.intensity = o.intensity / 0.04;
  if (o.focus !== undefined && typeof PSFX !== 'undefined') L.hotspot = PSFX.afpwToHotspot(o.focus);
  for (const k of ['exposure', 'gloss', 'metallic', 'ambience', 'texture']) if (o[k] !== undefined) n[k] = o[k];
  if (o.ambColor) n.colorize = o.ambColor;
  if (o.height !== undefined) n.height = o.height / 10 * (o.whiteHigh === false ? -1 : 1);
  return n;
}
function defaults() {
  return {
    v: 2, zoom: 'fit', bgMode: 'black', bgColor: '#c8beaa', pad: 0,
    px: { sizes: [60, 55, 50, 45, 40], custom: '', shape: 'sq', trim: true, margin: 0 },
    inp: { size: 'orig', trim: true, shape: 'sq' },
    sel: { pts: [], closed: false, invert: false, feather: 0 },
    global: { angle: 104, alt: 32 },
    flt: {
      lighting: leDefaults(),
      surface: { prev: false, radius: 5, threshold: 15 },
      motion: { prev: false, angle: 0, dist: 10 },
    },
    fxp: fxDefaults(),   // 每个图层样式「上次调的参数」，新图层沿用（但不开）
  };
}
let S = defaults();
try {
  const s = JSON.parse(localStorage.getItem('psfx_v1'));
  if (s && s.v === 2) S = Object.assign(defaults(), s);
  else if (s && s.v === 1) {   // 旧版：只沿用参数，效果一律不开
    for (const k of ['zoom', 'bgMode', 'bgColor', 'px', 'inp', 'global']) if (s[k] !== undefined) S[k] = s[k];
    for (const k of FX_KEYS) if (s[k]) { const { on, sel, ...r } = s[k]; Object.assign(S.fxp[k], r, { on: false }); }
    for (const k of FLT_KEYS) if (s[k]) { const { on, sel, ...r } = s[k]; Object.assign(S.flt[k], r); }
  }
} catch (e) { }
// 预览默认改成黑底（导出仍是透明）：以前存的「透明」（棋盘格）一次性换成黑底
if (S.bgv !== 2) { if (S.bgMode === 'none') S.bgMode = 'black'; S.bgv = 2; }
if (!['black', 'none', 'color'].includes(S.bgMode)) S.bgMode = 'black';
S.fxp = Object.assign(fxDefaults(), S.fxp || {}); S.fxp.ipv.on = false;
S.flt = Object.assign(defaults().flt, S.flt || {});
S.flt.lighting = leMigrate(S.flt.lighting);
for (const k of FLT_KEYS) S.flt[k].prev = false;
S.pad = S.pad | 0;
const save = () => { try { localStorage.setItem('psfx_v1', JSON.stringify(S)); } catch (e) { } };

/* ---------- 文档：图层 + 历史 ---------- */
const D = { w: 0, h: 0, layers: [], cur: 0, hist: [], fut: [] };
let verSeq = 0, idSeq = 0, nameSeq = 0, styleClip = null, lastFilter = null;
const curL = () => D.layers[D.cur];
const anyStyle = fx => FX_KEYS.some(k => fx[k].on);
const anyOn = fx => anyStyle(fx) || !!(fx.ipv && fx.ipv.on);
function newFx() { const f = deep(S.fxp); for (const k of FX_KEYS) f[k].on = false; ipvOf(f).on = false; return f; }
function mkLayer(name, u8, fx) { return { id: ++idSeq, name: name || '图层 ' + (++nameSeq), u8, ver: ++verSeq, fx: fx || newFx(), visible: true }; }
function setPx(L, u8) { L.u8 = u8; L.ver = ++verSeq; }
function snap(label) { return { label, pad: S.pad, cur: D.cur, w: D.w, h: D.h, layers: D.layers.map(l => ({ ...l, fx: deep(l.fx) })) }; }
function pushHist(label, key) {
  const top = D.hist[D.hist.length - 1], now = Date.now();
  if (key && top && top.key === key && now - top.t < 1500) { top.t = now; return; }
  const s = snap(label); s.key = key; s.t = now;
  D.hist.push(s); if (D.hist.length > 40) D.hist.shift(); D.fut = []; syncHist();
}
function restore(s) { S.pad = s.pad; D.w = s.w; D.h = s.h; D.cur = s.cur; D.layers = s.layers.map(l => ({ ...l, fx: deep(l.fx) })); }
function undo() { if (!D.hist.length) return; const s = D.hist.pop(); D.fut.push(snap(s.label)); restore(s); toast('撤销：' + s.label); afterDocChange(); }
function redo() { if (!D.fut.length) return; const s = D.fut.pop(); D.hist.push(snap(s.label)); restore(s); toast('重做：' + s.label); afterDocChange(); }
function syncHist() {
  $('#undo').disabled = !D.hist.length; $('#redo').disabled = !D.fut.length;
  $('#undo').title = D.hist.length ? '撤销：' + D.hist[D.hist.length - 1].label + '（Ctrl+Z）' : '没有可撤销的';
}
function afterDocChange() { syncHist(); buildAll(); syncLbar(); changed(true); }
$('#undo').onclick = undo; $('#redo').onclick = redo;

/* ---------- 面板定义 ---------- */
const R = (k, label, min, max, step = 1, unit = '') => ({ t: 'range', k, label, min, max, step, unit });
const SEL = (k, label, opts) => ({ t: 'select', k, label, opts });
const COL = (k, label) => ({ t: 'color', k, label });
const CHK = (k, label) => ({ t: 'check', k, label });
const G = label => ({ t: 'grp', label });
const ANG = (label = '角度') => ({ t: 'angle', label });
const ALT = () => ({ t: 'alt', label: '高度' });
const SECTIONS = [
  { key: 'lighting', title: '光照效果', filter: true, fields: [{ t: 'le' }],
    note: '和 PS 2021 的「滤镜 › 渲染 › 光照效果」一样：预设、三种光源（聚光灯/点光/无限光，最多 16 盏）、属性面板的数值和范围都照 PS。' +
      '打开预览后在图上拖（同 PS）：聚光灯 — 外圈 = 光照到的范围（45° 光锥），圈内拖 = 移动，长轴两端的点 = 旋转 + 拉长缩短，短轴两端的点 = 旋转 + 变胖变瘦，内圈的边 = 聚光，中心外的环 = 强度；' +
      '点光 — 中心 = 位置，外圈方块 = 灯高；无限光 — 拖杆头 = 光的方向（越靠中心越接近正上方）。点别的灯的中心可以切换当前光源。' },
  { key: 'surface', title: '表面模糊', filter: true, fields: [R('radius', '半径', 1, 100, 1, 'px'), R('threshold', '阈值', 2, 255, 1, '色阶')] },
  { key: 'motion', title: '动感模糊', filter: true, fields: [R('angle', '角度', -90, 90, 1, '°'), R('dist', '距离', 1, 300, 1, 'px')] },
  { key: 'bevel', title: '斜面和浮雕', tag: '图层样式', fields: [
    G('结构'), SEL('style', '样式', [['InrB', '内斜面']]), SEL('tech', '方法', [['SfBL', '平滑'], ['PrBL', '雕刻清晰']]),
    R('depth', '深度', 1, 1000, 1, '%'), SEL('dir', '方向', [['up', '上'], ['down', '下']]), R('size', '大小', 0, 100, 1, 'px'), R('soften', '软化', 0, 16, 1, 'px'),
    G('阴影'), ANG(), ALT(), CHK('useGlobal', '使用全局光'),
    SEL('hlMode', '高光模式', MODES), COL('hlColor', '高光颜色'), R('hlOpacity', '不透明度', 0, 100, 1, '%'),
    SEL('shMode', '阴影模式', MODES), COL('shColor', '阴影颜色'), R('shOpacity', '不透明度', 0, 100, 1, '%'),
  ], note: '光泽等高线固定为“线性”。软化、雕刻清晰(大小≥1) 是近似，其余与 PS 2021 逐像素一致。' },
  { key: 'innerShadow', title: '内阴影', tag: '图层样式', fields: [
    SEL('mode', '混合模式', MODES), COL('color', '颜色'), R('opacity', '不透明度', 0, 100, 1, '%'),
    ANG(), CHK('useGlobal', '使用全局光'), R('dist', '距离', 0, 100, 1, 'px'), R('choke', '阻塞', 0, 100, 1, '%'), R('size', '大小', 0, 100, 1, 'px')] },
  { key: 'gradOverlay', title: '渐变叠加', tag: '图层样式', fields: [
    SEL('mode', '混合模式', MODES), R('opacity', '不透明度', 0, 100, 1, '%'), { t: 'grad' }, CHK('reverse', '反向'),
    SEL('gtype', '样式', [['lin', '线性']]), CHK('align', '与图层对齐'), R('angle', '角度', -180, 180, 1, '°'), R('scale', '缩放', 10, 150, 1, '%'),
    R('smooth', '平滑度', 0, 100, 1, '%')] },
  { key: 'outerGlow', title: '外发光', tag: '图层样式', fields: [
    SEL('mode', '混合模式', MODES), R('opacity', '不透明度', 0, 100, 1, '%'), COL('color', '颜色'),
    SEL('tech', '方法', [['SfBL', '柔和']]), R('spread', '扩展', 0, 100, 1, '%'), R('size', '大小', 0, 100, 1, 'px'), R('range', '范围', 1, 100, 1, '%')] },
  { key: 'dropShadow', title: '投影', tag: '图层样式', fields: [
    SEL('mode', '混合模式', MODES), COL('color', '颜色'), R('opacity', '不透明度', 0, 100, 1, '%'),
    ANG(), CHK('useGlobal', '使用全局光'), R('dist', '距离', 0, 100, 1, 'px'), R('spread', '扩展', 0, 100, 1, '%'), R('size', '大小', 0, 100, 1, 'px'),
    CHK('knockout', '图层挖空投影')] },
  { key: 'ipv', title: 'IPV 质感台效果', tag: '最底层', fields: [R('pct', '应用', 0, 100, 1, '%')],
    note: '一键套用「美工工作台 › IPV 质感台」默认参数出的成品（工人明暗流程 + 边缘细浮雕，出灰度），直接用的是质感台的同一份代码。' +
      '作用在当前图层的最底层：先处理图层像素，按「应用 %」和原图混合，图层样式再叠在它上面。不改像素，跟图层走；「栅格化图层样式」会把它一起烤进去。' +
      '和质感台的区别只有尺寸：这里保持图层原尺寸，内容最长边超过 298px 时先缩小算明暗、再按原尺寸放回（边缘细浮雕在原尺寸上做）。' },
  { key: 'global', title: '全局光', tag: '', always: true, fields: [R('angle', '角度', -180, 180, 1, '°'), R('alt', '高度', 0, 90, 1, '°')] },
  { key: 'canvas', title: '画布 / 导入', tag: '', always: true, fields: [{ t: 'canvas' }] },
];
const openSet = new Set(JSON.parse(localStorage.getItem('psfx_open') || '[]'));

/* ---------- 生成控件 ---------- */
const ctl = $('#ctl');
function el(tag, attrs, ...kids) { const e = document.createElement(tag); for (const k in attrs || {}) { if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e[k] = attrs[k]; else e.setAttribute(k, attrs[k]); } for (const c of kids) if (c != null) e.append(c); return e; }
function rangeRow(label, get, set, min, max, step, unit, fmt) {
  const rg = el('input', { type: 'range', min, max, step }), nb = el('input', { type: 'number', min, max, step, inputmode: 'decimal' });
  const show = () => { const v = get(); rg.value = v; nb.value = fmt ? fmt(v) : v; };
  show();
  rg.oninput = () => { nb.value = rg.value; set(+rg.value); };
  nb.onchange = () => { const v = +nb.value; if (!isFinite(v)) return; rg.value = v; set(v); };
  const r = el('div', { class: 'row' }, el('label', null, label), rg, nb);
  r._sync = () => { if (document.activeElement !== nb) show(); };
  return r;
}
function secState(sec) {
  if (sec.key === 'global') return S.global;
  if (sec.key === 'canvas') return S;
  if (sec.filter) return S.flt[sec.key];
  if (sec.key === 'ipv') return ipvOf(curL().fx);
  return curL().fx[sec.key];
}
function buildSection(sec) {
  const st = secState(sec);
  const box = el('div', { class: 'sec' + (openSet.has(sec.key) ? ' open' : ''), 'data-k': sec.key });
  const hd = el('div', { class: 'hd' });
  if (!sec.always) {
    const sw = el('label', { class: 'sw' }, el('input', { type: 'checkbox' }), el('span'));
    sw.firstChild.checked = sec.filter ? !!st.prev : !!st.on;
    sw.onclick = e => e.stopPropagation();
    sw.firstChild.onchange = () => {
      const v = sw.firstChild.checked;
      if (sec.filter) {   // 滤镜：开关 = 预览（同 PS 滤镜对话框里的预览），一次只预览一个
        for (const f of FLT_KEYS) S.flt[f].prev = false; st.prev = v; syncSwitches();
        if (v) { box.classList.add('open'); openSet.add(sec.key); }
      } else { pushHist((v ? '添加' : '关闭') + sec.title); st.on = v; refreshLayers(); }
      changed();
    };
    hd.append(sw);
  }
  hd.append(el('span', { class: 't' }, sec.title));
  hd.append(el('span', { class: 'tag' }, sec.filter ? '预览' : sec.tag || ''));
  hd.append(el('span', { class: 'ar' }, '▶'));
  hd.onclick = () => { box.classList.toggle('open'); if (box.classList.contains('open')) openSet.add(sec.key); else openSet.delete(sec.key); localStorage.setItem('psfx_open', JSON.stringify([...openSet])); drawOverlay(); };
  const bd = el('div', { class: 'bd' });
  for (const f of sec.fields) bd.append(buildField(f, st, sec));
  if (sec.filter) bd.append(filterActions(sec));
  if (sec.note) bd.append(el('p', { class: 'note' }, sec.note));
  box.append(hd, bd);
  return box;
}
function syncSwitches() {
  for (const k of FLT_KEYS) { const c = document.querySelector(`.sec[data-k="${k}"] .sw input`); if (c) c.checked = S.flt[k].prev; }
}
function filterActions(sec) {
  const hasSel = !!selMask();
  const ap = el('button', { class: 'pri', onclick: () => applyFilterOp(sec.key) }, hasSel ? '应用到选区' : '应用到整个图层');
  ap.dataset.apply = sec.key;
  return el('div', null, el('div', { class: 'fact' }, ap),
    el('p', { class: 'note' }, '开关只是预览；按「应用」才改当前图层的像素。可以连按，每按一次再叠一次（= PS 的 Ctrl+F）。有选区时只改选区内。'));
}
function syncApplyLabels() { const t = selMask() ? '应用到选区' : '应用到整个图层'; document.querySelectorAll('[data-apply]').forEach(b => b.textContent = t); }
function buildField(f, st, sec) {
  if (f.t === 'grp') return el('div', { class: 'grp' }, f.label);
  if (f.t === 'range') return rangeRow(f.label, () => st[f.k], v => { st[f.k] = v; changed(); }, f.min, f.max, f.step, f.unit);
  if (f.t === 'angle' || f.t === 'alt') {
    const key = f.t === 'angle' ? 'angle' : 'alt';
    const tgt = () => st.useGlobal ? S.global : st;
    const r = rangeRow(f.label + (st.useGlobal ? '（全局）' : ''), () => tgt()[key], v => { tgt()[key] = v; changed(); syncAngles(); },
      f.t === 'angle' ? -180 : 0, f.t === 'angle' ? 180 : 90, 1, '°');
    r.classList.add('angrow'); return r;
  }
  if (f.t === 'select') {
    const s = el('select'); for (const [v, n] of f.opts) s.append(el('option', { value: v }, n));
    s.value = st[f.k] ?? f.opts[0][0]; s.onchange = () => { st[f.k] = s.value; changed(); };
    return el('div', { class: 'row' }, el('label', null, f.label), s);
  }
  if (f.t === 'color') {
    const c = el('input', { type: 'color' }); c.value = st[f.k]; c.oninput = () => { st[f.k] = c.value; changed(); };
    return el('div', { class: 'row' }, el('label', null, f.label), el('div', { class: 'cc' }, c));
  }
  if (f.t === 'check') {
    const c = el('input', { type: 'checkbox' }); c.checked = !!st[f.k];
    c.onchange = () => { st[f.k] = c.checked; if (f.k === 'useGlobal') buildAll(); changed(); };
    return el('div', { class: 'row' }, el('label', null, ''), el('div', { class: 'cc' }, c, el('span', null, f.label)));
  }
  if (f.t === 'le') return buildLE(st);
  if (f.t === 'grad') return buildGrad(st);
  if (f.t === 'canvas') return buildCanvas();
  return el('div');
}
function syncAngles() { document.querySelectorAll('.angrow').forEach(r => r._sync && r._sync()); }

/* ---------- 光照效果面板（照 PS：预设 / 光照 + 光源列表 / 属性） ---------- */
const LE_TYPES = [['spot', '聚光灯'], ['point', '点光'], ['infinite', '无限光']];
const LE_ICON = { spot: '◭', point: '●', infinite: '✺' };
const nrm3 = v => { const l = Math.hypot(...v) || 1; return v.map(c => c / l); };
function leNewLight(type, st) {
  const nm = LE_TYPES.find(t => t[0] === type)[1];
  const n = 1 + Math.max(0, ...st.lights.filter(l => l.name.startsWith(nm + ' ')).map(l => +l.name.slice(nm.length + 1) || 0));
  const L = { type, name: nm + ' ' + n, on: true, color: '#ffffff', intensity: 25, hotspot: type === 'spot' ? 43.7 : 0 };
  if (type === 'spot') Object.assign(L, { x: 0.22, y: 0.22, z: 0.45, tx: 0.5, ty: 0.5 });
  else if (type === 'point') Object.assign(L, { x: 0.5, y: 0.5, z: 0.25 });
  else { const d = nrm3([0.5, 0.5, -0.7]); Object.assign(L, { dx: d[0], dy: d[1], dz: d[2] }); }
  return L;
}
function leSetType(L, type) {   // 换类型时尽量保持灯的位置/方向
  if (type === L.type) return;
  const [W, H] = curDims();
  if (L.type === 'infinite') {   // 无限光 → 放到画面中心上方，沿原方向往回退
    const d = [L.dx * W, L.dy * H, L.dz * H].map(v => v); const dn = nrm3(d), k = 0.45 * H / Math.max(0.2, -dn[2]);
    Object.assign(L, { x: 0.5 - dn[0] * k / W, y: 0.5 - dn[1] * k / H, z: 0.45, tx: 0.5, ty: 0.5 });
  } else if (type === 'infinite') {
    const d = L.type === 'spot' ? nrm3([(L.tx - L.x) * W, (L.ty - L.y) * H, -L.z * H]) : [0, 0, -1];
    Object.assign(L, { dx: d[0], dy: d[1], dz: d[2] });
  } else if (type === 'spot' && L.tx === undefined) Object.assign(L, { tx: L.x + 0.15, ty: L.y + 0.15 });
  if (type === 'spot' && !L.hotspot) L.hotspot = 43.7;
  L.type = type;
  const nm = LE_TYPES.find(t => t[0] === type)[1]; L.name = nm + L.name.replace(/^\S+/, '');
}
function leApplyPreset(i, st) {
  const p = LE_PRESETS[i];
  Object.assign(st, { preset: p.name, cur: 0, lights: deep(p.lights), colorize: p.colorize, exposure: p.exposure, gloss: p.gloss,
    metallic: p.metallic, ambience: p.ambience, texture: p.texture, height: p.height });
}
const colRow = (label, get, set) => {
  const c = el('input', { type: 'color' }); c.value = get(); c.oninput = () => set(c.value);
  return el('div', { class: 'row' }, el('label', null, label), el('div', { class: 'cc' }, c));
};
let leRender = null, leRows = [];
function buildLE(st) {
  const box = el('div', { class: 'le' });
  const edited = () => { st.preset = ''; const s = box.querySelector('select'); if (s) s.value = ''; changed(); };
  const render = () => {
    box.innerHTML = ''; leRows = [];
    st.cur = st.lights.length ? Math.max(0, Math.min(st.cur | 0, st.lights.length - 1)) : 0;
    const L = st.lights[st.cur];
    // 预设（PS 自带 17 个）
    const ps = el('select'); ps.append(el('option', { value: '' }, '自定'));
    LE_PRESETS.forEach((p, i) => ps.append(el('option', { value: i }, p.name)));
    const pi = LE_PRESETS.findIndex(p => p.name === st.preset); ps.value = pi >= 0 ? String(pi) : '';
    ps.onchange = () => { if (ps.value === '') { st.preset = ''; return; } leApplyPreset(+ps.value, st); render(); changed(); };
    box.append(el('div', { class: 'row' }, el('label', null, '预设'), ps));
    // 光照：新建三种灯 / 重置当前
    const add = (t, lbl) => el('button', { onclick: () => {
      if (st.lights.length >= 16) return toast('最多 16 盏灯（同 PS）');
      st.lights.push(leNewLight(t, st)); st.cur = st.lights.length - 1; edited(); render();
    } }, lbl);
    box.append(el('div', { class: 'row' }, el('label', null, '光照'), el('div', { class: 'cc wrapb' }, add('spot', '+ 聚光灯'), add('point', '+ 点光'), add('infinite', '+ 无限光'),
      el('button', { title: '把当前光源恢复成新建时的样子', onclick: () => { if (!L) return; const nl = leNewLight(L.type, st); nl.name = L.name; st.lights[st.cur] = nl; edited(); render(); } }, '重置'))));
    // 光源列表（同 PS「光源」面板）
    box.append(el('div', { class: 'grp' }, '光源'));
    const list = el('div', { class: 'lelist' });
    st.lights.forEach((l, i) => {
      const eye = el('input', { type: 'checkbox', title: '显示/隐藏这盏灯' }); eye.checked = l.on !== false;
      eye.onclick = e => e.stopPropagation(); eye.onchange = () => { l.on = eye.checked; edited(); };
      list.append(el('div', { class: 'lerow' + (i === st.cur ? ' cur' : ''), onclick: () => { st.cur = i; render(); drawOverlay(); } },
        eye, el('span', { class: 'leic' }, LE_ICON[l.type]), el('span', null, l.name)));
    });
    box.append(list);
    if (L) box.append(el('div', { class: 'lbtns' }, el('button', { onclick: () => { st.lights.splice(st.cur, 1); edited(); render(); } }, '删除当前光源')));
    else box.append(el('p', { class: 'note' }, '没有光源，只剩「环境」光。点上面的「+」新建。'));
    // 属性（同 PS 属性面板，顺序一样）
    box.append(el('div', { class: 'grp' }, '属性' + (L ? ' · ' + L.name : '')));
    if (L) {
      const ts = el('select'); for (const [v, n] of LE_TYPES) ts.append(el('option', { value: v }, n)); ts.value = L.type;
      ts.onchange = () => { leSetType(L, ts.value); edited(); render(); };
      box.append(el('div', { class: 'row' }, el('label', null, '光源类型'), ts));
      box.append(colRow('颜色', () => L.color, v => { L.color = v; edited(); }));
      const ir = rangeRow('强度', () => L.intensity, v => { L.intensity = v; edited(); }, -100, 100, 1, '', Math.trunc);
      const hs = rangeRow('聚光', () => L.hotspot, v => { L.hotspot = v; edited(); }, -100, 100, 1, '', Math.round);
      if (L.type !== 'spot') { hs.classList.add('dis'); hs.querySelectorAll('input').forEach(i => i.disabled = true); }
      box.append(ir, hs); leRows.push(ir);
    }
    box.append(colRow('着色', () => st.colorize, v => { st.colorize = v; edited(); }));
    for (const [k, n] of [['exposure', '曝光度'], ['gloss', '光泽'], ['metallic', '金属质感'], ['ambience', '环境']])
      box.append(rangeRow(n, () => st[k], v => { st[k] = v; edited(); }, -100, 100, 1, '', Math.trunc));
    const tx = el('select'); for (const [v, n] of [['none', '无'], ['r', '红'], ['g', '绿'], ['b', '蓝'], ['a', '透明度']]) tx.append(el('option', { value: v }, n));
    tx.value = st.texture;
    const hr = rangeRow('高度', () => st.height, v => { st.height = v; edited(); }, -100, 100, 1, '', Math.trunc);
    const syncH = () => { const off = st.texture === 'none'; hr.classList.toggle('dis', off); hr.querySelectorAll('input').forEach(i => i.disabled = off); };
    tx.onchange = () => { st.texture = tx.value; syncH(); edited(); };
    box.append(el('div', { class: 'row' }, el('label', null, '纹理'), tx), hr); syncH();
    if (L) box.append(...lePosRows(L, edited));
  };
  render(); leRender = render;
  return box;
}
// 位置数字（PS 只能在画面上拖；手机上拖不准时用这些微调）
function lePosRows(L, edited) {
  const [W, H] = curDims(), out = [el('div', { class: 'grp' }, '位置（PS 里只能在画面上拖，这里可以输数字微调）')];
  const px = (label, k, D, lo, hi) => { const r = rangeRow(label, () => Math.round(L[k] * D), v => { L[k] = v / D; edited(); }, lo, hi, 1, 'px'); leRows.push(r); return r; };
  if (L.type === 'infinite') {
    const ang = () => { const az = Math.atan2(L.dy, -L.dx) * 180 / Math.PI, el_ = Math.asin(Math.max(-1, Math.min(1, -L.dz))) * 180 / Math.PI; return [az, el_]; };
    const setAng = (az, e) => { const a = az * Math.PI / 180, b = e * Math.PI / 180; L.dx = -Math.cos(b) * Math.cos(a); L.dy = Math.cos(b) * Math.sin(a); L.dz = -Math.sin(b); edited(); };
    const r1 = rangeRow('方向角', () => Math.round(ang()[0]), v => setAng(v, ang()[1]), -180, 180, 1, '°');
    const r2 = rangeRow('仰角', () => Math.round(ang()[1]), v => setAng(ang()[0], v), 1, 90, 1, '°');
    leRows.push(r1, r2); out.push(r1, r2);
  } else {
    out.push(px('灯 x', 'x', W, -W, 2 * W), px('灯 y', 'y', H, -H, 2 * H), px('灯高', 'z', H, 1, 3 * Math.max(W, H)));
    if (L.type === 'spot') out.push(px('照射点 x', 'tx', W, -W, 2 * W), px('照射点 y', 'ty', H, -H, 2 * H));
  }
  return out;
}

function buildGrad(st) {
  const box = el('div');
  const bar = el('div', { class: 'gbar' }, el('i'));
  const pre = el('select'); pre.append(el('option', { value: '' }, '预设…'));
  for (const k in GRAD_PRESETS) pre.append(el('option', { value: k }, GRAD_PRESETS[k].name));
  pre.onchange = () => { const p = GRAD_PRESETS[pre.value]; if (!p) return; st.colorStops = p.colorStops.map(s => ({ ...s })); st.alphaStops = p.alphaStops.map(s => ({ ...s })); buildAll(); changed(); };
  const list = el('div');
  const paint = () => {
    const cs = [...st.colorStops].sort((a, b) => a.l - b.l), as = [...st.alphaStops].sort((a, b) => a.l - b.l);
    const sm = st.smooth / 100, cs2 = cs.map(s => ({ l: s.l / 100, v: hex(s.c) })), as2 = as.map(s => ({ l: s.l / 100, v: [s.o / 100] }));
    const parts = [];
    for (let i = 0; i <= 40; i++) { const t = i / 40, c = PSFX.gradEval(t, cs2, sm, 3), a = PSFX.gradEval(t, as2, sm, 1)[0];
      parts.push(`rgba(${c.map(v => Math.round(v * 255)).join(',')},${a.toFixed(3)}) ${(t * 100).toFixed(1)}%`); }
    bar.firstChild.style.background = `linear-gradient(90deg,${parts.join(',')})`;
  };
  const rebuild = () => {
    list.innerHTML = '';
    list.append(el('div', { class: 'grp' }, '色标（位置 % · 颜色）'));
    st.colorStops.forEach((s, i) => {
      const p = el('input', { type: 'range', min: 0, max: 100, step: 1 }), n = el('input', { type: 'number', min: 0, max: 100 }), c = el('input', { type: 'color' }), d = el('button', null, '✕');
      p.value = n.value = s.l; c.value = s.c;
      p.oninput = () => { s.l = +p.value; n.value = p.value; paint(); changed(); }; n.onchange = () => { s.l = +n.value; p.value = n.value; paint(); changed(); };
      c.oninput = () => { s.c = c.value; paint(); changed(); };
      d.onclick = () => { if (st.colorStops.length > 2) { st.colorStops.splice(i, 1); rebuild(); changed(); } };
      list.append(el('div', { class: 'stop' }, p, n, c, d));
    });
    list.append(el('button', { onclick: () => { st.colorStops.push({ l: 50, c: '#808080' }); rebuild(); changed(); } }, '+ 色标'));
    list.append(el('div', { class: 'grp' }, '不透明度色标（位置 % · 不透明度 %）'));
    st.alphaStops.forEach((s, i) => {
      const p = el('input', { type: 'range', min: 0, max: 100, step: 1 }), n = el('input', { type: 'number', min: 0, max: 100 }), o = el('input', { type: 'number', min: 0, max: 100 }), d = el('button', null, '✕');
      p.value = n.value = s.l; o.value = s.o;
      p.oninput = () => { s.l = +p.value; n.value = p.value; paint(); changed(); }; n.onchange = () => { s.l = +n.value; p.value = n.value; paint(); changed(); };
      o.onchange = () => { s.o = Math.max(0, Math.min(100, +o.value)); paint(); changed(); };
      d.onclick = () => { if (st.alphaStops.length > 2) { st.alphaStops.splice(i, 1); rebuild(); changed(); } };
      list.append(el('div', { class: 'stop' }, p, n, o, d));
    });
    list.append(el('button', { onclick: () => { st.alphaStops.push({ l: 50, o: 100 }); rebuild(); changed(); } }, '+ 不透明度色标'));
    paint();
  };
  rebuild(); gradPaint = paint;
  box.append(el('div', { class: 'row' }, el('label', null, '渐变'), pre), bar, list);
  return box;
}
let gradPaint = null;

function buildCanvas() {
  const box = el('div');
  box.append(el('div', { class: 'grp' }, '画布'));
  box.append(rangeRow('扩边', () => S.pad, v => setPad(Math.max(0, Math.min(64, Math.round(v)))), 0, 64, 1, 'px'));
  box.append(el('p', { class: 'note' }, '= PS 的「画布大小」四边各加 N 像素。效果会被裁在画布内；图标贴边时先加一点扩边，投影/外发光就不会被切掉。'));
  box.append(el('div', { class: 'grp' }, '导入尺寸（预览栏「尺寸」选 60/55/50/45/40/自定义时）'));
  const tr = el('input', { type: 'checkbox' }); tr.checked = S.inp.trim; tr.onchange = () => { S.inp.trim = tr.checked; save(); if (S.inp.size !== 'orig') reimport(); };
  box.append(el('div', { class: 'row' }, el('label', null, ''), el('div', { class: 'cc' }, tr, el('span', null, '先裁掉透明边'))));
  const sp = el('select'); [['sq', '正方形 N×N（居中）'], ['long', '保持比例（长边 = N）']].forEach(([v, n]) => sp.append(el('option', { value: v }, n)));
  sp.value = S.inp.shape; sp.onchange = () => { S.inp.shape = sp.value; save(); if (S.inp.size !== 'orig') reimport(); };
  box.append(el('div', { class: 'row' }, el('label', null, '形状'), sp));
  box.append(el('p', { class: 'note' }, '导入时先用面积平均无损缩小，再在这个尺寸上做（跟在 PS 里直接做小图标一样）。换尺寸 = 重新打开图片，之前的图层和修改会清掉。'));
  box.append(el('div', { class: 'row' }, el('label', null, ''), el('div', { class: 'cc' },
    el('button', { onclick: () => { if (confirm('所有参数恢复默认，并重新打开图片？')) { const keep = { zoom: S.zoom, px: S.px, inp: S.inp }; S = Object.assign(defaults(), keep); save(); buildInSize(); deriveSrc(); } } }, '全部恢复默认'))));
  return box;
}

/* ---------- 图层面板 ---------- */
function thumb(L) {
  const c = el('canvas'), T = 40; c.width = T; c.height = T;
  if (!D.w) return c;
  const t = document.createElement('canvas'); t.width = D.w; t.height = D.h; t.getContext('2d').putImageData(new ImageData(L.u8, D.w, D.h), 0, 0);
  const k = Math.min(T / D.w, T / D.h), g = c.getContext('2d'); g.imageSmoothingEnabled = true;
  g.drawImage(t, (T - D.w * k) / 2, (T - D.h * k) / 2, D.w * k, D.h * k);
  return c;
}
function buildLayers() {
  const box = el('div', { id: 'layers' });
  box.append(el('h3', null, '图层', el('small', null, '点一行 = 选为当前图层；滤镜和图层样式都作用在当前图层')));
  const list = el('div', { class: 'llist' });
  for (let i = D.layers.length - 1; i >= 0; i--) {
    const L = D.layers[i];
    const eye = el('input', { type: 'checkbox', title: '显示 / 隐藏' }); eye.checked = L.visible;
    eye.onclick = e => e.stopPropagation(); eye.onchange = () => { L.visible = eye.checked; changed(); };
    const n = FX_KEYS.filter(k => L.fx[k].on).length + (L.fx.ipv && L.fx.ipv.on ? 1 : 0);
    const row = el('div', { class: 'lrow' + (i === D.cur ? ' cur' : '') }, eye, thumb(L), el('span', { class: 'ln' }, L.name), n ? el('span', { class: 'fx' }, 'fx ' + n) : null);
    row.onclick = () => { if (D.cur === i) return; D.cur = i; buildAll(); changed(); };
    list.append(row);
  }
  const L = curL(), B = (t, f, dis, title) => { const b = el('button', { onclick: f, title: title || '' }, t); b.disabled = !!dis; return b; };
  box.append(list, el('div', { class: 'lbtns' },
    B('复制图层', () => opCopy(true), false, 'Ctrl+J（没选区时）'),
    B('删除图层', opDeleteLayer, D.layers.length < 2),
    B('上移', () => opMoveLayer(1), D.cur >= D.layers.length - 1),
    B('下移', () => opMoveLayer(-1), D.cur <= 0),
    B('向下合并', opMergeDown, D.cur <= 0, 'Ctrl+E'),
    B('栅格化图层样式', opRasterize, !anyOn(L.fx), '把图层样式烤进像素，之后可以再加一次'),
    B('拷贝图层样式', () => { styleClip = deep(L.fx); buildAll(); toast('已拷贝图层样式'); }, !anyOn(L.fx)),
    B('粘贴图层样式', () => { pushHist('粘贴图层样式'); L.fx = deep(styleClip); buildAll(); changed(); }, !styleClip),
    B('清除图层样式', () => { pushHist('清除图层样式'); for (const k of FX_KEYS) L.fx[k].on = false; ipvOf(L.fx).on = false; buildAll(); changed(); }, !anyOn(L.fx))));
  return box;
}
function refreshLayers() { const o = $('#layers'); if (o) o.replaceWith(buildLayers()); }

function buildAll() {
  ctl.innerHTML = '';
  if (!D.layers.length) return;
  ctl.append(buildLayers());
  ctl.append(el('p', { class: 'gnote' }, el('b', null, '滤镜'), ' — 直接改当前图层「' + curL().name + '」的像素（同 PS 的滤镜菜单）。'));
  for (const k of FLT_KEYS) ctl.append(buildSection(SECTIONS.find(s => s.key === k)));
  ctl.append(el('p', { class: 'gnote' }, el('b', null, '图层样式'), ' — 挂在当前图层「' + curL().name + '」上，不改像素，跟着图层形状走。只想给一部分加：先「套索」选区 →「拷贝到新图层」→ 给新图层加。叠加计算顺序同 PS：投影 / 外发光在下，渐变叠加 → 内阴影 → 斜面在上。'));
  for (const k of FX_KEYS) ctl.append(buildSection(SECTIONS.find(s => s.key === k)));
  for (const k of ['global', 'canvas']) ctl.append(buildSection(SECTIONS.find(s => s.key === k)));
  ctl.append(buildSection(SECTIONS.find(s => s.key === 'ipv')));   // 用户要求放在最底下
}

/* ---------- 图像 / 导入 ---------- */
let src = null, orig = null; // {w,h,u8}
const cv = $('#cv'), cx = cv.getContext('2d');
let lastOut = null;
function curDims() { return D.w ? [D.w, D.h] : src ? [src.w + 2 * S.pad, src.h + 2 * S.pad] : [160, 160]; }
function sampleImage() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#7d848c'; g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#b8bec4'; g.beginPath(); g.arc(64, 64, 44, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#b3261e'; g.beginPath();
  for (let i = 0; i < 10; i++) { const r = i % 2 ? 15 : 36, a = -Math.PI / 2 + i * Math.PI / 5; g[i ? 'lineTo' : 'moveTo'](64 + r * Math.cos(a), 64 + r * Math.sin(a)); }
  g.closePath(); g.fill();
  return c;
}
function setSource(canvasOrImg) {
  let w = canvasOrImg.naturalWidth || canvasOrImg.width, h = canvasOrImg.naturalHeight || canvasOrImg.height;
  const MAX = 1600, k = Math.min(1, MAX / Math.max(w, h));
  if (k < 1) { w = Math.round(w * k); h = Math.round(h * k); }
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.drawImage(canvasOrImg, 0, 0, w, h);
  orig = { w, h, u8: g.getImageData(0, 0, w, h).data };
  deriveSrc();
  if (k < 1) toast(`图片较大，已缩到 ${w}×${h}`);
}
// 打开 = 新文档：一个图层，不带任何效果
function deriveSrc() {
  if (!orig) return;
  const N = +S.inp.size;
  src = S.inp.size === 'orig' || !(N >= 4) ? orig : fitTo(orig, N, S.inp.trim, S.inp.shape, 0);
  $('#insz').title = `原图 ${orig.w}×${orig.h}`;
  const p = S.pad | 0;
  D.w = src.w + 2 * p; D.h = src.h + 2 * p;
  D.layers = []; nameSeq = 0;
  D.layers.push(mkLayer(null, reframe(new Uint8ClampedArray(src.u8), src.w, src.h, p)));
  D.cur = 0; D.hist = []; D.fut = [];
  S.sel.pts = []; S.sel.closed = false; moveOff = [0, 0];
  for (const k of FLT_KEYS) S.flt[k].prev = false;
  syncHist(); syncLbar(); setTool(null); buildAll(); changed(true);
}
function reimport() { if (D.hist.length && !confirm('换导入尺寸 = 重新打开图片，当前的图层和修改会清掉。继续？')) { buildInSize(); return false; } deriveSrc(); return true; }
function buildInSize() {
  const s = $('#insz'); s.innerHTML = '';
  const opts = [['orig', '原图'], ...[60, 55, 50, 45, 40].map(n => [String(n), n + ' px'])];
  if (S.inp.size !== 'orig' && !opts.some(o => o[0] === String(S.inp.size))) opts.push([String(S.inp.size), S.inp.size + ' px']);
  opts.push(['c', '自定义…']);
  for (const [v, n] of opts) s.append(el('option', { value: v }, n));
  s.value = String(S.inp.size);
}
$('#insz').onchange = e => {
  let v = e.target.value;
  if (v === 'c') { const n = parseInt(prompt('导入尺寸（像素，4–2048）', '64'), 10); if (!(n >= 4 && n <= 2048)) { buildInSize(); return; } v = String(n); }
  const old = S.inp.size; S.inp.size = v;
  if (!reimport()) { S.inp.size = old; buildInSize(); return; }
  save(); buildInSize();
};
$('#file').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const url = URL.createObjectURL(f), im = new Image();
  im.onload = () => { setSource(im); URL.revokeObjectURL(url); };
  im.src = url; e.target.value = '';
};
// 四边各加 d（d<0 = 裁掉）
function reframe(u8, w, h, d) {
  if (!d) return u8;
  const W = w + 2 * d, H = h + 2 * d, o = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) { const sy = y - d; if (sy < 0 || sy >= h) continue;
    const x0 = Math.max(0, d), x1 = Math.min(W, w + d);
    o.set(u8.subarray((sy * w + x0 - d) * 4, (sy * w + x1 - d) * 4), (y * W + x0) * 4); }
  return o;
}
function setPad(v) {
  const d = v - S.pad; if (!d || !D.layers.length) return;
  pushHist('画布扩边', 'pad');
  for (const L of D.layers) setPx(L, reframe(L.u8, D.w, D.h, d));
  D.w += 2 * d; D.h += 2 * d; S.pad = v; save();
  refreshLayers(); changed();   // 不 buildAll：正在拖的滑块不能被换掉
}

/* ---------- 渲染 ---------- */
const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
function fltCfg(k) {
  const [W, H] = curDims(), L = S.flt.lighting;
  if (k === 'lighting') { leFix(L, W, H); return PSFX.leConfig(L, W, H); }   // 界面值 → 引擎参数（engine.js）
  if (k === 'surface') return { type: 'surface', radius: S.flt.surface.radius, threshold: S.flt.surface.threshold };
  return { type: 'motion', angle: S.flt.motion.angle, dist: S.flt.motion.dist };
}
function styleCfg(f) {
  const c = o => Object.assign({}, o, { color: o.color && hex(o.color) });
  return {
    dropShadow: c(f.dropShadow), outerGlow: c(f.outerGlow), innerShadow: c(f.innerShadow),
    gradOverlay: Object.assign({}, f.gradOverlay, { colorStops: f.gradOverlay.colorStops.map(s => ({ l: s.l / 100, c: hex(s.c) })), alphaStops: f.gradOverlay.alphaStops.map(s => ({ l: s.l / 100, o: s.o })) }),
    bevel: Object.assign({}, f.bevel, { hlColor: hex(f.bevel.hlColor), shColor: hex(f.bevel.shColor) }),
  };
}
const previewKey = () => FLT_KEYS.find(k => S.flt[k].prev) || null;
let moveOff = [0, 0];
function buildCfg() {
  const pk = previewKey(), pv = pk ? fltCfg(pk) : null;
  return {
    w: D.w, h: D.h, bg: S.bgMode === 'color' ? hex(S.bgColor) : null, global: S.global, selMask: pk ? selMask() : null,
    layers: D.layers.map((L, i) => ({ id: L.id, ver: L.ver, visible: L.visible, fx: styleCfg(L.fx), ipv: L.fx.ipv && L.fx.ipv.on ? { on: true, pct: L.fx.ipv.pct } : null,
      dx: i === D.cur ? moveOff[0] : 0, dy: i === D.cur ? moveOff[1] : 0, preview: i === D.cur ? pv : null })),
  };
}
let worker = null, reqId = 0, busy = false, pending = false;
const wver = new Map();   // worker 里缓存的各图层版本
try { worker = new Worker('worker.js?v=9'); worker.onmessage = onResult; worker.onerror = () => { worker = null; busy = false; run(); }; } catch (e) { worker = null; }
const lcache = new Map();
function localCompose(cfg) {
  for (const L of cfg.layers) {
    const dl = D.layers.find(x => x.id === L.id); let c = lcache.get(L.id);
    if (!c || c.ver !== L.ver) { c = { ver: L.ver, img: PSFX.fromRGBA8(D.w, D.h, dl.u8) }; lcache.set(L.id, c); }
    L.img = c.img;
  }
  return PSFX.compose(cfg);
}
let t0 = 0;
function run() {
  if (!D.layers.length) return;
  if (busy) { pending = true; return; }
  busy = true; pending = false; t0 = performance.now();
  const cfg = buildCfg(), id = ++reqId;
  $('#stat').textContent = '计算中…';
  if (worker) {
    const tr = [];
    for (const L of cfg.layers) if (wver.get(L.id) !== L.ver) { const dl = D.layers.find(x => x.id === L.id), b = dl.u8.slice().buffer; L.buf = b; tr.push(b); wver.set(L.id, L.ver); }
    for (const k of [...wver.keys()]) if (!cfg.layers.some(L => L.id === k)) wver.delete(k);
    worker.postMessage({ id, w: D.w, h: D.h, cfg }, tr);
  } else setTimeout(() => {
    try { const out = localCompose(cfg); const u8 = PSFX.toRGBA8(out); onResult({ data: { id, w: out.w, h: out.h, buf: u8.buffer, ms: performance.now() - t0 } }); }
    catch (err) { onResult({ data: { id, error: String(err) } }); }
  }, 0);
}
function onResult(e) {
  const m = e.data; busy = false;
  if (m.resync) { wver.clear(); pending = true; }
  else if (m.error) { $('#stat').textContent = '出错：' + m.error.split('\n')[0]; console.error(m.error); }
  else {
    lastOut = { w: m.w, h: m.h, u8: new Uint8ClampedArray(m.buf) };
    if (!holding) paintImage(lastOut);
    $('#stat').textContent = `${m.w}×${m.h} · ${D.layers.length} 层 · ${Math.round(m.ms)} ms`;
  }
  if (pending) run();
}
function paintImage(o) {
  if (cv.width !== o.w || cv.height !== o.h) { cv.width = o.w; cv.height = o.h; layoutZoom(); }
  cx.putImageData(new ImageData(o.u8, o.w, o.h), 0, 0);
}
let deb = null;
function changed(now) {
  const L = curL();   // 当前图层的样式参数记作「上次用的」，新图层沿用
  if (L) for (const k of FX_KEYS) { const { on, ...r } = L.fx[k]; S.fxp[k] = Object.assign(deep(r), { on: false }); }
  if (L && L.fx.ipv) S.fxp.ipv = { on: false, pct: L.fx.ipv.pct };
  save(); if (gradPaint) gradPaint();
  clearTimeout(deb); deb = setTimeout(run, now ? 0 : 60);
  drawOverlay();
}

/* ---------- 破坏性操作（主线程，同 PS：都进历史记录） ---------- */
const F = L => PSFX.fromRGBA8(D.w, D.h, L.u8), U = img => PSFX.toRGBA8(img);
const fxFull = L => Object.assign(styleCfg(L.fx), { global: S.global });
// 图层的完整外观（IPV 最底层 → 图层样式），bg = 下面已合成的结果（向下合并用）
function bakeLayer(L, bg) {
  const im = PSFX.ipvLayer(F(L), L.fx.ipv);
  return anyStyle(L.fx) || bg ? PSFX.layerStyle(im, fxFull(L), bg) : im;
}
const TITLES = Object.fromEntries(SECTIONS.map(s => [s.key, s.title]));
function busyOp(msg, fn) { toast(msg); setTimeout(() => { try { fn(); } catch (err) { console.error(err); toast('出错：' + err); } }, 20); }
function applyFilterOp(k) {
  const L = curL(); if (!L) return;
  if (!L.visible) { toast('当前图层是隐藏的，先打开它'); return; }
  busyOp('正在应用' + TITLES[k] + '…', () => {
    const m = selMask(), img = F(L), nx = PSFX.applyFilter(img, fltCfg(k));
    pushHist(TITLES[k] + (m ? '（选区）' : ''));
    setPx(L, U(m ? PSFX.mixSel(img, nx, m, true) : nx));
    lastFilter = k; for (const f of FLT_KEYS) S.flt[f].prev = false;
    buildAll(); changed(true); toast('已应用' + TITLES[k]);
  });
}
function alphaMul(u8, m, inv) {
  const o = new Uint8ClampedArray(u8);
  for (let i = 0; i < m.length; i++) o[i * 4 + 3] = Math.round(u8[i * 4 + 3] * (inv ? 1 - m[i] : m[i]));
  return o;
}
// 拷贝到新图层（Ctrl+J）：有选区 = 只拷选区内的像素（不带样式）；没选区 = 复制整个图层（带样式）
function opCopy(wholeLayer) {
  const L = curL(), m = wholeLayer ? null : selMask();
  if (!wholeLayer && !m) { toast('先用套索画一个选区'); return; }
  pushHist(m ? '通过拷贝的图层' : '复制图层');
  const N = m ? mkLayer(null, alphaMul(L.u8, m)) : mkLayer(L.name + ' 拷贝', L.u8, deep(L.fx));
  D.layers.splice(D.cur + 1, 0, N); D.cur++;
  if (m) { S.sel.pts = []; S.sel.closed = false; syncLbar(); setTool(null); }
  buildAll(); changed(true); toast(m ? '已把选区拷贝到新图层「' + N.name + '」，现在可以给它加图层样式 / 滤镜' : '已复制图层');
}
function opCut() {
  const L = curL(), m = selMask(); if (!m) { toast('先用套索画一个选区'); return; }
  pushHist('通过剪切的图层');
  const N = mkLayer(null, alphaMul(L.u8, m)); setPx(L, alphaMul(L.u8, m, true));
  D.layers.splice(D.cur + 1, 0, N); D.cur++;
  S.sel.pts = []; S.sel.closed = false; syncLbar(); setTool(null);
  buildAll(); changed(true); toast('已剪切到新图层「' + N.name + '」');
}
function opDelSel() {
  const L = curL(), m = selMask(); if (!m) { toast('先用套索画一个选区'); return; }
  pushHist('删除选区内容'); setPx(L, alphaMul(L.u8, m, true)); refreshLayers(); changed(true);
}
function opDeleteLayer() {
  if (D.layers.length < 2) return;
  pushHist('删除图层'); D.layers.splice(D.cur, 1); D.cur = Math.min(D.cur, D.layers.length - 1); buildAll(); changed(true);
}
function opMoveLayer(d) {
  const j = D.cur + d; if (j < 0 || j >= D.layers.length) return;
  pushHist(d > 0 ? '图层上移' : '图层下移'); [D.layers[D.cur], D.layers[j]] = [D.layers[j], D.layers[D.cur]]; D.cur = j; buildAll(); changed(true);
}
function opRasterize() {
  const L = curL(); if (!anyOn(L.fx)) return;
  busyOp('正在栅格化…', () => {
    pushHist('栅格化图层样式');
    setPx(L, U(bakeLayer(L, null))); for (const k of FX_KEYS) L.fx[k].on = false; ipvOf(L.fx).on = false;
    buildAll(); changed(true); toast('图层样式已烤进像素，可以再加一次');
  });
}
// 向下合并（Ctrl+E）：两层的样式都烤进去，上层的效果混合模式作用在下层上
function opMergeDown() {
  if (D.cur <= 0) return;
  busyOp('正在合并…', () => {
    const L = curL(), B = D.layers[D.cur - 1];
    let b = null;
    if (B.visible) b = bakeLayer(B, null);
    let out = b;
    if (L.visible) out = bakeLayer(L, b);
    pushHist('向下合并');
    setPx(B, out ? U(out) : new Uint8ClampedArray(D.w * D.h * 4)); B.fx = newFx(); B.visible = true;
    D.layers.splice(D.cur, 1); D.cur--;
    buildAll(); changed(true);
  });
}
function shiftU8(u8, w, h, dx, dy) {
  const o = new Uint8ClampedArray(u8.length);
  for (let y = 0; y < h; y++) { const sy = y - dy; if (sy < 0 || sy >= h) continue;
    const x0 = Math.max(0, dx), x1 = Math.min(w, w + dx); if (x1 <= x0) continue;
    o.set(u8.subarray((sy * w + x0 - dx) * 4, (sy * w + x1 - dx) * 4), (y * w + x0) * 4); }
  return o;
}
$('#opCopy').onclick = () => opCopy(false);
$('#opCut').onclick = opCut;
$('#opDel').onclick = opDelSel;

/* ---------- 预览：缩放、原图、背景、灯的把手 ---------- */
const view = $('#view'), wrap = $('#wrap');
function layoutZoom() {
  const [w, h] = [cv.width, cv.height];
  let k;
  if (S.zoom === 'fit') { k = Math.min((view.clientWidth - 16) / w, (view.clientHeight - 16) / h); k = k >= 1 ? Math.floor(k) : k; }
  else k = +S.zoom;
  wrap.style.width = (w * k) + 'px'; wrap.style.height = (h * k) + 'px';
  cv.style.width = (w * k) + 'px'; cv.style.height = (h * k) + 'px';
  drawOverlay();
}
$('#zoom').value = S.zoom; $('#zoom').onchange = e => { S.zoom = e.target.value; save(); layoutZoom(); };
window.addEventListener('resize', layoutZoom);
$('#bgm').value = S.bgMode; $('#bgc').value = S.bgColor;
// 黑底 = 只是预览底色（画布透明处透出黑色），导出不带；纯色图层 = 真的合成进去，导出也带
const applyBg = () => { view.classList.toggle('chk', S.bgMode === 'none'); view.style.background = S.bgMode === 'black' ? '#000' : S.bgMode === 'none' ? '' : '#111214'; $('#bgc').style.display = S.bgMode === 'color' ? '' : 'none'; };
$('#bgm').onchange = e => { S.bgMode = e.target.value; applyBg(); changed(); };
$('#bgc').oninput = e => { S.bgColor = e.target.value; changed(); };
applyBg();
let holding = false;
const showOrig = on => {
  holding = on;
  if (on && src) { const p = S.pad | 0; paintImage({ w: src.w + 2 * p, h: src.h + 2 * p, u8: reframe(src.u8, src.w, src.h, p) }); }
  else if (lastOut) paintImage(lastOut);
};
const ob = $('#orig');
ob.onpointerdown = e => { e.preventDefault(); showOrig(true); };
['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => ob.addEventListener(ev, () => holding && showOrig(false)));
ob.oncontextmenu = e => e.preventDefault();

const ov = $('#ov'), NS = 'http://www.w3.org/2000/svg';
function drawOverlay() {
  ov.innerHTML = '';
  drawSelection();
  const sec = document.querySelector('.sec[data-k="lighting"]');
  if (!S.flt.lighting.prev || !sec || !sec.classList.contains('open') || !cv.width) return;
  drawLE();
  for (const r of leRows) r._sync && r._sync();
}
// 画面上的光源控件（同 PS：聚光灯 = 光照范围椭圆，点光 = 圆，无限光 = 球 + 方向杆）。坐标：图像像素，y 向下
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/* 聚光灯控件 = PS 2021 的样子和手感（2026-12-11 在 PS 里逐个拖、量截图得出，`le_widget.py` / `le_hotfit.py`）：
   - 外圈 = 45° 半角光锥和画面的交线，一定是椭圆：灯高 h、光轴偏离竖直 φ →
     半长轴 A = h/cos2φ（沿光照方向）、半短轴 B = h/√cos2φ、中心在灯投影点前方 h·tan2φ（灯就在外圈靠灯那一端里面一点）。
     反过来 cos2φ = (B/A)²、h = B²/A，所以 φ 永远 < 45°、外圈不会开口（旧版允许拖到 ≥45°，光锥越过地平线，外圈被截成折线、光也拖成一大片）。
   - 内圈 = 同一盏灯、同一根轴、半角 β = 22.5°·(1 + 聚光/100) 的光锥交线（聚光 -100 = 一个点，100 = 和外圈重合；量了 5 个值误差 ≤ 0.5px）。
   - 中心钉在外圈中心，外面一圈强度环：从 12 点起画 强度/100 × 180°，正 = 顺时针，负 = 逆时针。
   - 拖：圈内 = 移动；长轴两端 = 旋转 + 改长短（中心不动）；短轴两端 = 旋转 + 改胖瘦；内圈边 = 聚光；强度环 = 强度。
   - 没选中的灯只在灯的位置画一个黄色小图标（同 PS）。 */
const SPOT_CMIN = 0.01;   // cos2φ 下限（φ ≤ 44.7°），外圈最长 = 100 × 灯高
const SPOT_PHIMAX = Math.acos(SPOT_CMIN) / 2;
function spotDir(L, W, H) {
  const dx = (L.tx - L.x) * W, dy = (L.ty - L.y) * H, r = Math.hypot(dx, dy);
  if (r > 1e-9) return [dx / r, dy / r, r];
  const a = L.rot ?? Math.PI / 2; return [Math.cos(a), Math.sin(a), 0];   // 正对下方时光轴没有方向，用记下的朝向
}
function spotGeom(L, W, H) {
  const h = Math.max(1e-6, L.z * H), [ux, uy, r] = spotDir(L, W, H), phi = Math.min(SPOT_PHIMAX, Math.atan2(r, h));
  const c = Math.cos(2 * phi), uc = h * Math.tan(2 * phi), P = [L.x * W, L.y * H];
  return { h, phi, dir: [ux, uy], P, C: [P[0] + ux * uc, P[1] + uy * uc], A: h / c, B: h / Math.sqrt(c) };
}
// 由外圈（中心 C、光照方向 dir、半长轴 A、半短轴 B）反推灯；B 不能超过 A（= 圆 = 正对下方）
function spotSet(L, W, H, C, dir, A, B) {
  B = Math.max(0.5, B); A = Math.max(B, A);
  const c = Math.max(SPOT_CMIN, Math.min(1, (B / A) ** 2)), h = B * Math.sqrt(c), phi = Math.acos(c) / 2, uc = h * Math.tan(2 * phi), t = h * Math.tan(phi);
  const P = [C[0] - dir[0] * uc, C[1] - dir[1] * uc];
  L.x = P[0] / W; L.y = P[1] / H; L.z = h / H; L.tx = (P[0] + dir[0] * t) / W; L.ty = (P[1] + dir[1] * t) / H;
  L.rot = Math.atan2(dir[1], dir[0]);
}
// 半角 β 的光锥和画面的交线：沿 dir 的半轴 a、横向半轴 b、中心
function spotCone(g, beta) {
  const { h, phi, dir, P } = g, u1 = h * Math.tan(phi - beta), u2 = h * Math.tan(phi + beta), um = (u1 + u2) / 2;
  const K = Math.cos(beta) ** 2 - Math.sin(phi) ** 2, R = h * h * (Math.sin(2 * phi) ** 2 / (4 * K) + Math.cos(phi) ** 2 - Math.cos(beta) ** 2);
  return { C: [P[0] + dir[0] * um, P[1] + dir[1] * um], a: (u2 - u1) / 2, b: Math.sqrt(Math.max(0, R)) / Math.cos(beta) };
}
const spotBeta = hs => Math.PI / 8 * (1 + Math.max(-100, Math.min(100, hs)) / 100);
// 数字框 / 旧存档里光轴偏得超过上限的聚光灯：照射点往灯下方拉回（灯不动）
function leFix(st, W, H) {
  for (const L of st.lights) {
    if (L.type !== 'spot') continue;
    const h = Math.max(1e-6, L.z * H), [ux, uy, r] = spotDir(L, W, H);
    if (Math.atan2(r, h) <= SPOT_PHIMAX + 1e-9) continue;
    const t = h * Math.tan(SPOT_PHIMAX); L.tx = L.x + ux * t / W; L.ty = L.y + uy * t / H;
  }
}
function drawLE() {
  const st = S.flt.lighting, [W, H] = curDims(), [kx, ky] = svgK();
  const sv = (x, y) => [x * kx, y * ky];
  const mk = (t, a, par) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); (par || ov).append(e); return e; };
  const order = st.lights.map((_, i) => i).filter(i => i !== st.cur).concat(st.lights.length ? [st.cur] : []);
  for (const i of order) {
    const L = st.lights[i], cur = i === st.cur, col = cur ? '#ffd54a' : 'rgba(255,255,255,.7)';
    const g = mk('g', { opacity: L.on === false ? 0.4 : 1 });
    const ring = (x, y, r, extra) => mk('circle', Object.assign({ cx: x, cy: y, r, fill: 'rgba(0,0,0,.25)', stroke: col, 'stroke-width': 3, class: 'h' }, extra), g);
    const sq = (x, y) => mk('rect', { x: x - 7, y: y - 7, width: 14, height: 14, fill: col, stroke: '#000', 'stroke-width': 1.5, class: 'h' }, g);
    if (L.type === 'spot') {
      const G = spotGeom(L, W, H), [ux, uy] = G.dir, pv = [-uy, ux];
      const moveStart = () => ({ x: L.x, y: L.y, tx: L.tx, ty: L.ty });
      const moveBy = (p, p0, s) => { const dx = (p[0] - p0[0]) / W, dy = (p[1] - p0[1]) / H; L.x = s.x + dx; L.y = s.y + dy; L.tx = s.tx + dx; L.ty = s.ty + dy; };
      if (!cur) {   // 没选中：灯的位置上一个小图标（点一下选中，拖 = 移动）
        const [px, py] = sv(...G.P), ang = Math.atan2(uy * ky, ux * kx) * 180 / Math.PI;
        const ic = mk('g', { transform: `translate(${px},${py}) rotate(${ang})`, class: 'h' }, g);
        mk('circle', { r: 13, fill: 'rgba(0,0,0,0)' }, ic);
        mk('path', { d: 'M-5,0 L9,-6 L9,6 Z', fill: 'none', stroke: '#ffd54a', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }, ic);
        mk('circle', { r: 2.2, cx: -5, fill: '#ffd54a' }, ic);
        leDrag(ic, i, moveStart, moveBy);
        continue;
      }
      // 椭圆（沿 dir 半轴 a、横向半轴 b）用两段 SVG 椭圆弧画，任意细长都是光滑的（画布显示是等比缩放，kx = ky）
      const ell = (C, a, b) => {
        const p1 = sv(C[0] + ux * a, C[1] + uy * a).map(v => v.toFixed(2)), p2 = sv(C[0] - ux * a, C[1] - uy * a).map(v => v.toFixed(2));
        const rx = Math.max(0.01, a * kx).toFixed(2), ry = Math.max(0.01, b * kx).toFixed(2), rot = (Math.atan2(uy, ux) * 180 / Math.PI).toFixed(3);
        return `M${p1} A${rx},${ry} ${rot} 1 1 ${p2} A${rx},${ry} ${rot} 1 1 ${p1}Z`; };
      const outer = ell(G.C, G.A, G.B), inC = spotCone(G, spotBeta(L.hotspot)), inner = ell(inC.C, inC.a, inC.b);
      // 圈内 = 移动（透明填充接住指针）
      const area = mk('path', { d: outer, fill: 'rgba(0,0,0,0)', stroke: 'none', class: 'h' }, g);
      leDrag(area, i, moveStart, moveBy);
      for (const [w, c] of [[4, 'rgba(0,0,0,.45)'], [1.4, 'rgba(255,255,255,.95)']]) mk('path', { d: outer, fill: 'none', stroke: c, 'stroke-width': w }, g);
      // 内圈（聚光）：边上 ±7px 可以拖
      if (inC.a > 0.5) for (const [w, c] of [[3.5, 'rgba(0,0,0,.45)'], [1.3, 'rgba(255,255,255,.95)']]) mk('path', { d: inner, fill: 'none', stroke: c, 'stroke-width': w }, g);
      const ih = mk('path', { d: inC.a > 0.5 ? inner : outer, fill: 'none', stroke: 'rgba(0,0,0,0)', 'stroke-width': 14, class: 'h', style: 'pointer-events:stroke' }, g);
      if (inC.a <= 0.5) ih.remove();
      else leDrag(ih, i, null, p => {   // 内圈过鼠标：β = 光轴和「灯 → 鼠标点」的夹角
        const a = [ux * Math.sin(G.phi), uy * Math.sin(G.phi), -Math.cos(G.phi)], r = nrm3([p[0] - G.P[0], p[1] - G.P[1], -G.h]);
        const beta = Math.acos(Math.max(-1, Math.min(1, a[0] * r[0] + a[1] * r[1] + a[2] * r[2])));
        L.hotspot = Math.round(Math.max(-100, Math.min(100, (beta / (Math.PI / 8) - 1) * 100)) * 10) / 10; });
      // 四个把手：长轴两端（旋转 + 长短）、短轴两端（旋转 + 胖瘦），中心不动
      const handle = (q, fn) => {
        const [hx, hy] = sv(...q), hg = mk('g', { class: 'h' }, g);
        mk('circle', { cx: hx, cy: hy, r: 13, fill: 'rgba(0,0,0,0)' }, hg);
        mk('circle', { cx: hx, cy: hy, r: 4.5, fill: '#fff', stroke: 'rgba(0,0,0,.55)', 'stroke-width': 1.5 }, hg);
        leDrag(hg, i, () => ({ C: G.C.slice(), A: G.A, B: G.B }), fn);
      };
      for (const sgn of [1, -1]) {
        handle([G.C[0] + sgn * ux * G.A, G.C[1] + sgn * uy * G.A], (p, p0, s) => {
          const v = [p[0] - s.C[0], p[1] - s.C[1]], len = Math.hypot(...v); if (len < 1) return;
          spotSet(L, W, H, s.C, [sgn * v[0] / len, sgn * v[1] / len], len, s.B); });
        handle([G.C[0] + sgn * pv[0] * G.B, G.C[1] + sgn * pv[1] * G.B], (p, p0, s) => {
          const v = [p[0] - s.C[0], p[1] - s.C[1]], len = Math.hypot(...v); if (len < 1) return;
          const q = [sgn * v[0] / len, sgn * v[1] / len];   // 新的横向 → 光照方向 = (q.y, -q.x)
          spotSet(L, W, H, s.C, [q[1], -q[0]], s.A, Math.min(len, s.A)); });
      }
      // 中心钉 + 强度环
      const [cx, cy] = sv(...G.C), RR = 15, I = Math.max(-100, Math.min(100, L.intensity)), sw = I / 100 * Math.PI;
      mk('circle', { cx, cy, r: RR, fill: 'none', stroke: 'rgba(0,0,0,.5)', 'stroke-width': 6 }, g);
      if (Math.abs(sw) > 1e-3) {
        const ex = cx + RR * Math.sin(sw), ey = cy - RR * Math.cos(sw);
        mk('path', { d: `M${cx},${cy - RR} A${RR},${RR} 0 ${Math.abs(sw) > Math.PI ? 1 : 0} ${sw > 0 ? 1 : 0} ${ex.toFixed(2)},${ey.toFixed(2)}`, fill: 'none', stroke: 'rgba(255,255,255,.85)', 'stroke-width': 4 }, g);
      }
      const ringH = mk('circle', { cx, cy, r: RR, fill: 'none', stroke: 'rgba(0,0,0,0)', 'stroke-width': 12, class: 'h', style: 'pointer-events:stroke' }, g);
      leDrag(ringH, i, () => ({ last: I }), (p, p0, s) => {   // 从 12 点起顺时针 = 正（最多 180° = 100），逆时针 = 负
        const [qx, qy] = sv(...p); let v = Math.atan2(qx - cx, -(qy - cy)) / Math.PI * 100;
        if (Math.abs(v - s.last) > 100) v = s.last > 0 ? 100 : -100;   // 拖过 6 点钟不跳到另一头
        s.last = v; L.intensity = Math.round(v * 10) / 10; });
      const pin = mk('g', { class: 'h' }, g);
      mk('circle', { cx, cy, r: 9, fill: 'rgba(0,0,0,.35)' }, pin);
      mk('circle', { cx, cy, r: 5.5, fill: 'none', stroke: '#fff', 'stroke-width': 1.8 }, pin);
      mk('circle', { cx, cy, r: 1.8, fill: '#fff' }, pin);
      leDrag(pin, i, moveStart, moveBy);
    } else if (L.type === 'point') {
      const [cx, cy] = sv(L.x * W, L.y * H), R = L.z * H * kx;
      mk('circle', { cx, cy, r: R, fill: 'none', stroke: col, 'stroke-width': cur ? 2 : 1.5, 'stroke-dasharray': cur ? '' : '6 5' }, g);
      const c = ring(cx, cy, 11);
      leDrag(c, i, null, p => { L.x = p[0] / W; L.y = p[1] / H; });
      if (cur) { const h = sq(cx + R, cy); leDrag(h, i, null, p => { L.z = Math.max(1, Math.hypot(p[0] - L.x * W, p[1] - L.y * H)) / H; }); }
    } else {   // 无限光：放在画面中间，杆头 = 光从哪边来（投影到画面），在圆心 = 正上方
      const C = [W / 2, H / 2], R = 0.22 * Math.min(W, H), [cx, cy] = sv(...C), Rk = R * kx;
      const hx = C[0] - L.dx * R, hy = C[1] - L.dy * R, [px, py] = sv(hx, hy);
      if (cur) mk('circle', { cx, cy, r: Rk, fill: 'rgba(0,0,0,.15)', stroke: col, 'stroke-width': 1.5 }, g);
      mk('line', { x1: cx, y1: cy, x2: px, y2: py, stroke: col, 'stroke-width': 2.5 }, g);
      mk('circle', { cx, cy, r: 4, fill: col }, g);
      const h = ring(px, py, 10, { fill: cur ? col : 'rgba(0,0,0,.25)' });
      leDrag(h, i, null, p => {
        let qx = (p[0] - C[0]) / R, qy = (p[1] - C[1]) / R; const m = Math.hypot(qx, qy);
        if (m > 0.995) { qx *= 0.995 / m; qy *= 0.995 / m; }
        L.dx = -qx; L.dy = -qy; L.dz = -Math.sqrt(Math.max(0, 1 - qx * qx - qy * qy)); });
    }
  }
}
function leDrag(node, i, start, move) {
  node.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    const st = S.flt.lighting; if (st.cur !== i) { st.cur = i; if (leRender) leRender(); }
    const s = start ? start() : null, [W, H] = curDims();
    const toImg = ev => { const r = cv.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * W, (ev.clientY - r.top) / r.height * H]; };
    const p0 = toImg(e); let moved = false;
    // 监听挂在 window 上：拖的过程中 drawOverlay 会重画控件，挂在节点上的话节点一被替换就断了
    const mv = ev => { moved = true; move(toImg(ev), p0, s); st.preset = ''; changed(); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (moved && leRender) leRender(); drawOverlay(); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    drawOverlay();
  });
}

/* ---------- 工具：套索（点一下加一个点，按住拖 = 自由线，点回起点或「闭合」结束）/ 移动 ----------
   选区点存成相对导入图（src）的 0..1 坐标 + 扩边偏移 */
let tool = null;
const svgK = () => { const [W, H] = curDims(); return [(parseFloat(cv.style.width) || W) / W, (parseFloat(cv.style.height) || H) / H]; };
const toSvg = ([fx, fy]) => { const p = S.pad | 0, [kx, ky] = svgK(); return [(fx * src.w + p) * kx, (fy * src.h + p) * ky]; };
function drawSelection() {
  const sel = S.sel; if (!src || !sel.pts.length) return;
  const pts = sel.pts.map(toSvg), d = 'M' + pts.map(p => p.join(',')).join('L') + (sel.closed ? 'Z' : '');
  const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); ov.append(e); return e; };
  if (sel.closed && sel.invert) mk('rect', { x: 0, y: 0, width: '100%', height: '100%', fill: 'none', stroke: '#fff', 'stroke-width': 1, 'stroke-dasharray': '4 4', class: 'ants' });
  mk('path', { d, fill: 'none', stroke: '#fff', 'stroke-width': 1.5 });
  mk('path', { d, fill: 'none', stroke: '#000', 'stroke-width': 1.5, 'stroke-dasharray': '4 4', class: 'ants' });
  if (tool === 'lasso' && !sel.closed)
    pts.forEach((p, i) => mk('circle', { cx: p[0], cy: p[1], r: i ? 3 : 7, fill: i ? '#fff' : 'rgba(255,213,74,.9)', stroke: '#000', 'stroke-width': 1 }));
}
const hasSel = () => S.sel.closed && S.sel.pts.length >= 3;
function setTool(t) {
  tool = t;
  view.classList.toggle('lasso', t === 'lasso'); view.classList.toggle('move', t === 'move');
  $('#lasso').classList.toggle('pri', t === 'lasso'); $('#move').classList.toggle('pri', t === 'move');
  $('#lbar').hidden = t !== 'lasso' && !hasSel(); $('#stage').classList.toggle('hasbar', !$('#lbar').hidden);
  syncLbar(); drawOverlay();
}
function syncLbar() {
  $('#linv').checked = S.sel.invert; $('#lfe').value = S.sel.feather;
  $('#lclose').disabled = S.sel.closed || S.sel.pts.length < 3; $('#lundo').disabled = !S.sel.pts.length || S.sel.closed;
  $('#lclear').disabled = !S.sel.pts.length;
  $('#selops').style.display = hasSel() ? 'flex' : 'none';
  $('#lhint').textContent = tool === 'lasso' ? (S.sel.closed ? '已闭合；再点图会重新画' : S.sel.pts.length ? `已 ${S.sel.pts.length} 个点 · 点黄色起点或「闭合」结束` : '在图上点一下加点，按住拖动画自由线')
    : '';
  syncApplyLabels();
}
function closeSel() { if (S.sel.pts.length < 3) return; S.sel.closed = true; save(); setTool(null); changed(true); }
function clearSel() { S.sel.pts = []; S.sel.closed = false; save(); setTool(tool === 'lasso' ? 'lasso' : null); changed(true); }
$('#lasso').onclick = () => setTool(tool === 'lasso' ? null : 'lasso');
$('#move').onclick = () => setTool(tool === 'move' ? null : 'move');
$('#lundo').onclick = () => { S.sel.pts.pop(); save(); syncLbar(); drawOverlay(); };
$('#lclose').onclick = closeSel;
$('#lclear').onclick = clearSel;
$('#linv').onchange = e => { S.sel.invert = e.target.checked; save(); syncLbar(); changed(); };
$('#lfe').onchange = e => { S.sel.feather = Math.max(0, Math.min(50, +e.target.value || 0)); save(); changed(); };
(function toolInput() {
  let down = false, last = null, start = null;
  const toImg = e => { const r = cv.getBoundingClientRect(), [W, H] = curDims(), p = S.pad | 0;
    return [((e.clientX - r.left) / r.width * W - p) / src.w, ((e.clientY - r.top) / r.height * H - p) / src.h]; };
  view.addEventListener('pointerdown', e => {
    if (!tool || !src || e.button > 0) return;
    e.preventDefault(); view.setPointerCapture(e.pointerId);
    if (tool === 'move') { down = true; start = [e.clientX, e.clientY]; return; }
    if (S.sel.closed) { S.sel.pts = []; S.sel.closed = false; changed(true); }
    const pts = S.sel.pts;
    if (pts.length >= 3) { const a = toSvg(pts[0]), r = cv.getBoundingClientRect();
      if (Math.hypot(e.clientX - r.left - a[0], e.clientY - r.top - a[1]) < 16) { closeSel(); return; } }
    pts.push(toImg(e)); down = true; last = [e.clientX, e.clientY]; syncLbar(); drawOverlay();
  });
  view.addEventListener('pointermove', e => {
    if (!down) return;
    if (tool === 'move') {
      const r = cv.getBoundingClientRect(), k = D.w / r.width;
      const off = [Math.round((e.clientX - start[0]) * k), Math.round((e.clientY - start[1]) * k)];
      if (off[0] !== moveOff[0] || off[1] !== moveOff[1]) { moveOff = off; changed(); }
      return;
    }
    if (Math.hypot(e.clientX - last[0], e.clientY - last[1]) < 4) return;
    S.sel.pts.push(toImg(e)); last = [e.clientX, e.clientY]; syncLbar(); drawOverlay();
  });
  const up = () => {
    if (!down) return; down = false;
    if (tool === 'move') {
      if (moveOff[0] || moveOff[1]) { const L = curL(); pushHist('移动'); setPx(L, shiftU8(L.u8, D.w, D.h, moveOff[0], moveOff[1])); moveOff = [0, 0]; refreshLayers(); changed(true); }
      return;
    }
    save();
  };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
})();
// 选区遮罩：画布（含扩边）大小的 0..1；羽化 = 3 次盒式模糊（≈ 高斯 σ = 羽化/2）
function selMask() {
  const sel = S.sel; if (!src || !hasSel() || !D.w) return null;
  const W = D.w, H = D.h, p = S.pad | 0, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.beginPath();
  sel.pts.forEach(([fx, fy], i) => g[i ? 'lineTo' : 'moveTo'](fx * src.w + p, fy * src.h + p)); g.closePath(); g.fill();
  const u = g.getImageData(0, 0, W, H).data, m = new Float32Array(W * H);
  for (let i = 0; i < m.length; i++) m[i] = u[i * 4 + 3] / 255;
  const f = +sel.feather || 0;
  if (f > 0) { const r = Math.max(1, Math.round(Math.sqrt(3 * (f / 2) ** 2 + 0.25) - 0.5)); for (let k = 0; k < 3; k++) { boxBlur(m, W, H, r, true); boxBlur(m, W, H, r, false); } }
  if (sel.invert) for (let i = 0; i < m.length; i++) m[i] = 1 - m[i];
  return m;
}
function boxBlur(m, W, H, r, horiz) {
  const n = horiz ? W : H, lines = horiz ? H : W, buf = new Float32Array(n), d = 2 * r + 1;
  for (let l = 0; l < lines; l++) {
    const at = i => horiz ? l * W + i : i * W + l;
    for (let i = 0; i < n; i++) buf[i] = m[at(i)];
    let s = 0; for (let i = -r; i <= r; i++) s += buf[Math.min(n - 1, Math.max(0, i))];
    for (let i = 0; i < n; i++) { m[at(i)] = s / d; s += buf[Math.min(n - 1, i + r + 1)] - buf[Math.max(0, i - r)]; }
  }
}

/* ---------- 快捷键（电脑上，同 PS） ---------- */
document.addEventListener('keydown', e => {
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox' && e.target.type !== 'range') return;
  const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  const go = f => { e.preventDefault(); f(); };
  if (c && k === 'z') go(e.shiftKey ? redo : undo);
  else if (c && k === 'y') go(redo);
  else if (c && k === 'j') go(() => e.shiftKey ? opCut() : opCopy(!hasSel()));
  else if (c && k === 'e') go(opMergeDown);
  else if (c && k === 'f') go(() => lastFilter && applyFilterOp(lastFilter));
  else if (c && k === 'd') go(clearSel);
  else if (c && e.shiftKey && k === 'i') go(() => { S.sel.invert = !S.sel.invert; save(); syncLbar(); changed(); });
  else if ((k === 'delete' || k === 'backspace') && hasSel()) go(opDelSel);
  else if (k === 'enter' && tool === 'lasso') go(closeSel);
  else if (k === 'escape') go(() => setTool(null));
});

/* ---------- 导出 ---------- */
let blobUrl = null;
$('#exp').onclick = () => {
  if (!lastOut) return;
  const c = document.createElement('canvas'); c.width = lastOut.w; c.height = lastOut.h; c.getContext('2d').putImageData(new ImageData(lastOut.u8, lastOut.w, lastOut.h), 0, 0);
  c.toBlob(b => {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = URL.createObjectURL(b);
    $('#mimg').src = blobUrl; $('#mdl').href = blobUrl;
    const file = new File([b], 'ps-fx.png', { type: 'image/png' });
    const sh = $('#msh'); sh.hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
    sh.onclick = () => navigator.share({ files: [file] }).catch(() => { });
    $('#modal').classList.add('on'); runPx();
  }, 'image/png');
};
$('#mcl').onclick = () => $('#modal').classList.remove('on');

/* ---------- 按像素导出：面积平均缩小（预乘 alpha），PNG 无损 ---------- */
const PX_PRESET = [60, 55, 50, 45, 40];
function areaResize(u8, w, h, bx, by, bw, bh, W2, H2) {
  // 把源图 [bx,by,bw,bh] 区域按精确覆盖面积平均到 W2×H2
  const out = new Uint8ClampedArray(W2 * H2 * 4), sx = bw / W2, sy = bh / H2;
  for (let Y = 0; Y < H2; Y++) {
    const y0 = by + Y * sy, y1 = y0 + sy;
    for (let X = 0; X < W2; X++) {
      const x0 = bx + X * sx, x1 = x0 + sx;
      let r = 0, g = 0, b = 0, a = 0, area = 0;
      for (let yy = Math.floor(y0); yy < Math.ceil(y1); yy++) {
        const wy = Math.min(y1, yy + 1) - Math.max(y0, yy); if (wy <= 0) continue;
        for (let xx = Math.floor(x0); xx < Math.ceil(x1); xx++) {
          const wx = Math.min(x1, xx + 1) - Math.max(x0, xx); if (wx <= 0) continue;
          const wgt = wx * wy; area += wgt;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const i = (yy * w + xx) * 4, al = u8[i + 3] / 255;
          r += u8[i] * al * wgt; g += u8[i + 1] * al * wgt; b += u8[i + 2] * al * wgt; a += al * wgt;
        }
      }
      const o = (Y * W2 + X) * 4;
      if (a > 0) { out[o] = Math.round(r / a); out[o + 1] = Math.round(g / a); out[o + 2] = Math.round(b / a); }
      out[o + 3] = Math.round(a / area * 255);
    }
  }
  return out;
}
function trimBox(o, thr) {
  let x0 = o.w, y0 = o.h, x1 = -1, y1 = -1;
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) if (o.u8[(y * o.w + x) * 4 + 3] > thr) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}
// 把图 o 无损缩到 N：可先裁透明边；sq = N×N 居中，long = 长边 N；margin 在 N 里面
function fitTo(o, N, trim, shape, margin) {
  const box = trim ? (trimBox(o, 10) || [0, 0, o.w, o.h]) : [0, 0, o.w, o.h];
  const m = Math.min(margin | 0, Math.floor((N - 1) / 2)), inner = N - 2 * m;
  const k = inner / Math.max(box[2], box[3]);
  const dw = Math.max(1, Math.round(box[2] * k)), dh = Math.max(1, Math.round(box[3] * k));
  // 目标按 dw×dh 取整后反推源区域，保证横竖比例一致、居中
  const sw = dw / k, sh = dh / k, sx = box[0] + (box[2] - sw) / 2, sy = box[1] + (box[3] - sh) / 2;
  const px = areaResize(o.u8, o.w, o.h, sx, sy, sw, sh, dw, dh);
  const CW = shape === 'sq' ? N : dw + 2 * m, CH = shape === 'sq' ? N : dh + 2 * m;
  const u8 = new Uint8ClampedArray(CW * CH * 4), ox = Math.floor((CW - dw) / 2), oy = Math.floor((CH - dh) / 2);
  for (let y = 0; y < dh; y++) u8.set(px.subarray(y * dw * 4, (y + 1) * dw * 4), ((y + oy) * CW + ox) * 4);
  return { w: CW, h: CH, u8 };
}
function pxSizes() {
  const extra = (S.px.custom || '').split(/[^0-9]+/).map(Number).filter(n => n >= 4 && n <= 2048);
  return [...new Set([...S.px.sizes, ...extra])].sort((a, b) => b - a);
}
function buildPxUI() {
  const box = $('#pxSizes'); box.innerHTML = '';
  for (const n of PX_PRESET) {
    const c = el('input', { type: 'checkbox' }); c.checked = S.px.sizes.includes(n);
    c.onchange = () => { S.px.sizes = PX_PRESET.filter(k => k === n ? c.checked : S.px.sizes.includes(k)); save(); };
    box.append(el('label', null, c, String(n)));
  }
  $('#pxCustom').value = S.px.custom; $('#pxCustom').oninput = e => { S.px.custom = e.target.value; save(); };
  $('#pxShape').value = S.px.shape; $('#pxShape').onchange = e => { S.px.shape = e.target.value; save(); };
  $('#pxTrim').checked = S.px.trim; $('#pxTrim').onchange = e => { S.px.trim = e.target.checked; save(); };
  $('#pxMargin').value = S.px.margin; $('#pxMargin').onchange = e => { S.px.margin = Math.max(0, Math.min(20, +e.target.value | 0)); save(); };
}
let pxUrls = [];
function runPx() {
  if (!lastOut) return;
  pxUrls.forEach(u => URL.revokeObjectURL(u)); pxUrls = [];
  const o = lastOut, out = $('#pxOut'); out.innerHTML = '';
  const links = [];
  for (const N of pxSizes()) {
    const f = fitTo(o, N, S.px.trim, S.px.shape, S.px.margin), CW = f.w, CH = f.h;
    const c = document.createElement('canvas'); c.width = CW; c.height = CH;
    c.getContext('2d').putImageData(new ImageData(f.u8, CW, CH), 0, 0);
    const fig = el('figure'), img = el('img'), a = el('a', { download: `ps-fx_${CW}x${CH}.png` }, '下载');
    img.style.width = CW * 2 + 'px'; img.style.height = CH * 2 + 'px'; img.style.imageRendering = 'pixelated';
    fig.append(img, el('span', null, `${CW}×${CH}`), a); out.append(fig);
    c.toBlob(b => { const u = URL.createObjectURL(b); pxUrls.push(u); img.src = u; a.href = u; }, 'image/png');
    links.push(a);
  }
  $('#pxAll').hidden = links.length < 2;
  $('#pxAll').onclick = () => links.forEach((a, i) => setTimeout(() => a.click(), i * 300));
}
$('#pxGo').onclick = runPx;
buildPxUI();
$('#modal').onclick = e => { if (e.target.id === 'modal') $('#modal').classList.remove('on'); };
function toast(t) { $('#stat').textContent = t; }

buildInSize();
syncHist();
setSource(sampleImage());
})();
