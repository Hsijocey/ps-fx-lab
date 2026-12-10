/* 界面：参数面板 → worker 里跑 engine.js → 画到 canvas */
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
// 默认值 = 截图里的斜面参数 + 112 个 PSD 里最常见的设置
function defaults() {
  return {
    v: 1, zoom: 'fit', bgMode: 'none', bgColor: '#c8beaa', pad: 0,
    px: { sizes: [60, 55, 50, 45, 40], custom: '', shape: 'sq', trim: true, margin: 0 },
    inp: { size: 'orig', trim: true, shape: 'sq' },
    sel: { pts: [], closed: false, invert: false, feather: 0 },
    global: { angle: 104, alt: 32 },
    filterOrder: ['lighting', 'surface', 'motion'],
    lighting: { on: false, x: 0.307, y: -0.049, zf: 0.538, tx: 0.459, ty: 0.223, color: '#ffffff', intensity: 0.68, focus: 2.28,
      exposure: 15, gloss: 58, metallic: 100, ambience: 64, ambColor: '#ffffff', texture: 'r', height: 10, whiteHigh: true },
    surface: { on: false, radius: 5, threshold: 15 },
    motion: { on: false, angle: 0, dist: 10 },
    bevel: { on: true, tech: 'SfBL', depth: 126, dir: 'up', size: 0, soften: 0, angle: 104, alt: 32, useGlobal: true,
      hlMode: 'linearLight', hlColor: '#ffffff', hlOpacity: 61, shMode: 'Mltp', shColor: '#000000', shOpacity: 45 },
    innerShadow: { on: true, mode: 'Mltp', color: '#000000', opacity: 35, angle: -58, useGlobal: false, dist: 3, choke: 0, size: 7 },
    gradOverlay: { on: true, mode: 'Mltp', opacity: 26, angle: 101, scale: 93, align: true, reverse: false, smooth: 100,
      colorStops: GRAD_PRESETS.bt.colorStops.map(s => ({ ...s })), alphaStops: GRAD_PRESETS.bt.alphaStops.map(s => ({ ...s })) },
    outerGlow: { on: true, mode: 'Mltp', color: '#000000', opacity: 92, spread: 0, size: 7, range: 50 },
    dropShadow: { on: true, mode: 'Mltp', color: '#000000', opacity: 58, angle: 120, useGlobal: false, dist: 1, spread: 35, size: 1, knockout: true },
  };
}
let S = defaults();
try { const s = JSON.parse(localStorage.getItem('psfx_v1')); if (s && s.v === 1) S = Object.assign(defaults(), s); } catch (e) { }
const EFFECT_KEYS = ['lighting', 'surface', 'motion', 'bevel', 'innerShadow', 'gradOverlay', 'outerGlow', 'dropShadow'];
function fixSel() { for (const k of EFFECT_KEYS) if (S[k].sel === undefined) S[k].sel = true; }
fixSel();
const save = () => { try { localStorage.setItem('psfx_v1', JSON.stringify(S)); } catch (e) { } };

/* ---------- 面板定义 ---------- */
const R = (k, label, min, max, step = 1, unit = '') => ({ t: 'range', k, label, min, max, step, unit });
const SEL = (k, label, opts) => ({ t: 'select', k, label, opts });
const COL = (k, label) => ({ t: 'color', k, label });
const CHK = (k, label) => ({ t: 'check', k, label });
const G = label => ({ t: 'grp', label });
const ANG = (label = '角度') => ({ t: 'angle', label });
const ALT = () => ({ t: 'alt', label: '高度' });
const SECTIONS = [
  { key: 'lighting', title: '光照效果', tag: '滤镜', filter: true, fields: [
    G('聚光灯（在预览图上拖 ● 灯 和 ◎ 照射点）'), { t: 'light' },
    COL('color', '颜色'), R('intensity', '强度', 0, 4, 0.01, '×'), R('focus', '聚光', 0.5, 20, 0.01),
    G('属性'), R('exposure', '曝光度', -100, 100), R('gloss', '光泽', -100, 100), R('metallic', '金属质感', -100, 100),
    R('ambience', '环境', -100, 100), COL('ambColor', '环境色'),
    G('纹理（高度图）'), SEL('texture', '纹理', [['none', '无'], ['r', '红'], ['g', '绿'], ['b', '蓝'], ['a', '透明度']]),
    R('height', '高度', 0, 100), CHK('whiteHigh', '白色部分凸起'),
  ], note: '强度、聚光是 PS 文件里存的内部数值（强度 0.68 / 聚光 2.28 是你的 PSD 里最常见的）。灯高 z 以图片像素计。' },
  { key: 'surface', title: '表面模糊', tag: '滤镜', filter: true, fields: [R('radius', '半径', 1, 100, 1, 'px'), R('threshold', '阈值', 2, 255, 1, '色阶')] },
  { key: 'motion', title: '动感模糊', tag: '滤镜', filter: true, fields: [R('angle', '角度', -90, 90, 1, '°'), R('dist', '距离', 1, 300, 1, 'px')] },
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
  { key: 'global', title: '全局光', tag: '', always: true, fields: [R('angle', '角度', -180, 180, 1, '°'), R('alt', '高度', 0, 90, 1, '°')] },
  { key: 'canvas', title: '画布', tag: '', always: true, fields: [{ t: 'canvas' }] },
];
const openSet = new Set(JSON.parse(localStorage.getItem('psfx_open') || '["bevel"]'));

/* ---------- 生成控件 ---------- */
const ctl = $('#ctl');
function el(tag, attrs, ...kids) { const e = document.createElement(tag); for (const k in attrs || {}) { if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e[k] = attrs[k]; else e.setAttribute(k, attrs[k]); } for (const c of kids) if (c != null) e.append(c); return e; }
function rangeRow(label, get, set, min, max, step, unit) {
  const rg = el('input', { type: 'range', min, max, step }), nb = el('input', { type: 'number', min, max, step, inputmode: 'decimal' });
  rg.value = nb.value = get();
  rg.oninput = () => { nb.value = rg.value; set(+rg.value); };
  nb.onchange = () => { const v = +nb.value; if (!isFinite(v)) return; rg.value = v; set(v); };
  const r = el('div', { class: 'row' }, el('label', null, label + (unit ? `` : '')), rg, nb);
  r._sync = () => { rg.value = nb.value = get(); };
  return r;
}
function buildSection(sec) {
  const st = sec.key === 'global' ? S.global : sec.key === 'canvas' ? S : S[sec.key];
  const box = el('div', { class: 'sec' + (openSet.has(sec.key) ? ' open' : ''), 'data-k': sec.key });
  const hd = el('div', { class: 'hd' });
  if (!sec.always) {
    const sw = el('label', { class: 'sw' }, el('input', { type: 'checkbox' }), el('span'));
    sw.firstChild.checked = !!st.on;
    sw.onclick = e => e.stopPropagation();
    sw.firstChild.onchange = () => { st.on = sw.firstChild.checked; changed(); };
    hd.append(sw);
  }
  hd.append(el('span', { class: 't' }, sec.title));
  if (sec.tag) hd.append(el('span', { class: 'tag' }, sec.tag));
  if (sec.filter) {
    const up = el('button', { title: '上移' }, '↑'), dn = el('button', { title: '下移' }, '↓');
    const mv = d => e => { e.stopPropagation(); const o = S.filterOrder, i = o.indexOf(sec.key), j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; buildAll(); changed(); };
    up.onclick = mv(-1); dn.onclick = mv(1);
    hd.append(el('span', { class: 'ord' }, up, dn));
  }
  hd.append(el('span', { class: 'ar' }, '▶'));
  hd.onclick = () => { box.classList.toggle('open'); if (box.classList.contains('open')) openSet.add(sec.key); else openSet.delete(sec.key); localStorage.setItem('psfx_open', JSON.stringify([...openSet])); drawOverlay(); };
  const bd = el('div', { class: 'bd' });
  const fields = sec.always ? sec.fields : [CHK('sel', '仅在选区内（画了套索选区才生效）'), ...sec.fields];
  for (const f of fields) bd.append(buildField(f, st, sec));
  if (sec.note) bd.append(el('p', { class: 'note' }, sec.note));
  box.append(hd, bd);
  return box;
}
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
  if (f.t === 'light') return buildLight(st);
  if (f.t === 'grad') return buildGrad(st);
  if (f.t === 'canvas') return buildCanvas();
  return el('div');
}
function syncAngles() { document.querySelectorAll('.angrow').forEach(r => r._sync && r._sync()); }

function buildLight(st) {
  const box = el('div');
  const dims = () => curDims();
  const pxRow = (label, k, axis) => rangeRow(label, () => Math.round(st[k] * dims()[axis]),
    v => { st[k] = v / dims()[axis]; changed(); drawOverlay(); }, -2 * 1000, 3 * 1000, 1, 'px');
  const rows = [pxRow('灯 x', 'x', 0), pxRow('灯 y', 'y', 1), pxRow('灯高 z', 'zf', 1), pxRow('照射点 x', 'tx', 0), pxRow('照射点 y', 'ty', 1)];
  const [W0, H0] = dims();
  rows.forEach((r, i) => { const [rg, nb] = r.querySelectorAll('input'), D = i === 0 || i === 3 ? W0 : H0; rg.min = nb.min = -D; rg.max = nb.max = 2 * D; });
  box.append(...rows);
  box._rows = rows; lightRows = rows;
  return box;
}
let lightRows = [];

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
  box.append(el('div', { class: 'grp' }, '导入尺寸（预览栏「尺寸」选 60/55/50/45/40/自定义时）'));
  const tr = el('input', { type: 'checkbox' }); tr.checked = S.inp.trim; tr.onchange = () => { S.inp.trim = tr.checked; save(); deriveSrc(); };
  box.append(el('div', { class: 'row' }, el('label', null, ''), el('div', { class: 'cc' }, tr, el('span', null, '先裁掉透明边'))));
  const sp = el('select'); [['sq', '正方形 N×N（居中）'], ['long', '保持比例（长边 = N）']].forEach(([v, n]) => sp.append(el('option', { value: v }, n)));
  sp.value = S.inp.shape; sp.onchange = () => { S.inp.shape = sp.value; save(); deriveSrc(); };
  box.append(el('div', { class: 'row' }, el('label', null, '形状'), sp));
  box.append(el('p', { class: 'note' }, '导入时先用面积平均无损缩小，再在这个尺寸上算滤镜和图层样式（像素参数按缩小后的图算，跟在 PS 里直接做小图标一样）。原图保留，随时可切回。'));
  box.append(el('div', { class: 'grp' }, '画布'));
  box.append(rangeRow('扩边', () => S.pad, v => { S.pad = Math.max(0, Math.round(v)); changed(); drawOverlay(); }, 0, 64, 1, 'px'));
  box.append(el('p', { class: 'note' }, 'PS 会把效果裁在画布内；图标贴边时加一点扩边，投影/外发光就不会被切掉。'));
  box.append(el('div', { class: 'row' }, el('label', null, ''), el('div', { class: 'cc' },
    el('button', { onclick: () => { if (confirm('所有参数恢复默认？')) { const keep = { zoom: S.zoom }; S = Object.assign(defaults(), keep); fixSel(); buildInSize(); deriveSrc(); } } }, '全部恢复默认'))));
  return box;
}
function buildAll() {
  ctl.innerHTML = '';
  const order = [...S.filterOrder, 'bevel', 'innerShadow', 'gradOverlay', 'outerGlow', 'dropShadow', 'global', 'canvas'];
  ctl.append(el('p', { class: 'note', style: 'margin:4px 4px 0' }, '计算顺序：滤镜（按下面顺序，可调）→ 图层样式（同 PS：投影 / 外发光在下，渐变叠加 → 内阴影 → 斜面在上）。'));
  for (const k of order) ctl.append(buildSection(SECTIONS.find(s => s.key === k)));
}

/* ---------- 图像 ---------- */
let src = null; // {w,h,u8}
const cv = $('#cv'), cx = cv.getContext('2d');
let lastOut = null;
function curDims() { const p = S.pad | 0; return src ? [src.w + 2 * p, src.h + 2 * p] : [160, 160]; }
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
  if (k < 1) toast(`图片较大，已缩到 ${w}×${h}`);
  deriveSrc();
}
/* 导入尺寸：原图，或无损缩到 60/55/50/45/40/自定义 后再算效果 */
let orig = null;
function deriveSrc() {
  if (!orig) return;
  const N = +S.inp.size;
  src = S.inp.size === 'orig' || !(N >= 4) ? orig : fitTo(orig, N, S.inp.trim, S.inp.shape, 0);
  $('#insz').title = `原图 ${orig.w}×${orig.h}`;
  buildAll(); changed(true);
}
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
  S.inp.size = v; save(); buildInSize(); deriveSrc();
};
$('#file').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const url = URL.createObjectURL(f), im = new Image();
  im.onload = () => { setSource(im); URL.revokeObjectURL(url); };
  im.src = url; e.target.value = '';
};

/* ---------- 渲染 ---------- */
const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
function buildCfg() {
  const [W, H] = curDims(), L = S.lighting;
  const filters = S.filterOrder.map(k => {
    if (k === 'lighting') return { type: 'lighting', on: L.on, sel: L.sel, lights: [{ on: true, x: L.x * W, y: L.y * H, z: L.zf * H, tx: L.tx * W, ty: L.ty * H, color: hex(L.color), intensity: L.intensity, focus: L.focus, cone: 90 }],
      exposure: L.exposure, gloss: L.gloss, metallic: L.metallic, ambience: L.ambience, ambColor: hex(L.ambColor), texture: L.texture, height: L.height, whiteHigh: L.whiteHigh };
    if (k === 'surface') return { type: 'surface', on: S.surface.on, sel: S.surface.sel, radius: S.surface.radius, threshold: S.surface.threshold };
    return { type: 'motion', on: S.motion.on, sel: S.motion.sel, angle: S.motion.angle, dist: S.motion.dist };
  });
  const c = o => Object.assign({}, o, { color: o.color && hex(o.color) });
  const fx = {
    global: S.global,
    dropShadow: c(S.dropShadow), outerGlow: c(S.outerGlow), innerShadow: c(S.innerShadow),
    gradOverlay: Object.assign({}, S.gradOverlay, { colorStops: S.gradOverlay.colorStops.map(s => ({ l: s.l / 100, c: hex(s.c) })), alphaStops: S.gradOverlay.alphaStops.map(s => ({ l: s.l / 100, o: s.o })) }),
    bevel: Object.assign({}, S.bevel, { hlColor: hex(S.bevel.hlColor), shColor: hex(S.bevel.shColor) }),
  };
  return { pad: S.pad | 0, filters, fx, bg: S.bgMode === 'color' ? hex(S.bgColor) : null, selMask: selMask() };
}
let worker = null, reqId = 0, busy = false, pending = false;
try { worker = new Worker('worker.js?v=5'); worker.onmessage = onResult; worker.onerror = () => { worker = null; }; } catch (e) { worker = null; }
let t0 = 0;
function run() {
  if (!src) return;
  if (busy) { pending = true; return; }
  busy = true; pending = false; t0 = performance.now();
  const cfg = buildCfg(), id = ++reqId;
  $('#stat').textContent = '计算中…';
  if (worker) { const buf = src.u8.slice().buffer; worker.postMessage({ id, w: src.w, h: src.h, buf, cfg }, [buf]); }
  else setTimeout(() => {
    try { const out = PSFX.render(PSFX.fromRGBA8(src.w, src.h, src.u8), cfg); const u8 = PSFX.toRGBA8(out); onResult({ data: { id, w: out.w, h: out.h, buf: u8.buffer, ms: performance.now() - t0 } }); }
    catch (err) { onResult({ data: { id, error: String(err) } }); }
  }, 0);
}
function onResult(e) {
  const m = e.data; busy = false;
  if (m.error) { $('#stat').textContent = '出错：' + m.error.split('\n')[0]; console.error(m.error); }
  else {
    lastOut = { w: m.w, h: m.h, u8: new Uint8ClampedArray(m.buf) };
    if (!holding) paintImage(lastOut);
    $('#stat').textContent = `${m.w}×${m.h} · ${Math.round(m.ms)} ms`;
  }
  if (pending) run();
}
function paintImage(o) {
  if (cv.width !== o.w || cv.height !== o.h) { cv.width = o.w; cv.height = o.h; layoutZoom(); }
  cx.putImageData(new ImageData(o.u8, o.w, o.h), 0, 0);
}
let deb = null;
function changed(now) {
  save(); if (gradPaint) gradPaint();
  clearTimeout(deb); deb = setTimeout(run, now ? 0 : 60);
  drawOverlay();
}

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
const applyBg = () => { view.classList.toggle('chk', S.bgMode === 'none'); view.style.background = S.bgMode === 'none' ? '' : '#111214'; $('#bgc').style.display = S.bgMode === 'color' ? '' : 'none'; };
$('#bgm').onchange = e => { S.bgMode = e.target.value; applyBg(); changed(); };
$('#bgc').oninput = e => { S.bgColor = e.target.value; changed(); };
applyBg();
let holding = false;
const showOrig = on => {
  holding = on;
  if (on && src) { const p = S.pad | 0, W = src.w + 2 * p, H = src.h + 2 * p, u = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < src.h; y++) u.set(src.u8.subarray(y * src.w * 4, (y + 1) * src.w * 4), ((y + p) * W + p) * 4);
    paintImage({ w: W, h: H, u8: u }); }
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
  if (!S.lighting.on || !sec || !sec.classList.contains('open') || !cv.width) return;
  const [W, H] = curDims(), sw = parseFloat(cv.style.width) || W, sh = parseFloat(cv.style.height) || H, kx = sw / W, ky = sh / H, L = S.lighting;
  const P = (fx, fy) => [fx * W * kx, fy * H * ky];
  const [lx, ly] = P(L.x, L.y), [tx, ty] = P(L.tx, L.ty);
  const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); ov.append(e); return e; };
  mk('line', { x1: lx, y1: ly, x2: tx, y2: ty, stroke: '#ffd54a', 'stroke-width': 2, 'stroke-dasharray': '5 4' });
  const t = mk('circle', { cx: tx, cy: ty, r: 11, fill: 'rgba(0,0,0,.25)', stroke: '#ffd54a', 'stroke-width': 3, class: 'h' });
  const l = mk('circle', { cx: lx, cy: ly, r: 11, fill: '#ffd54a', stroke: '#000', 'stroke-width': 2, class: 'h' });
  drag(l, 'x', 'y'); drag(t, 'tx', 'ty');
  for (const r of lightRows) r._sync && r._sync();
}
function drag(node, kx, ky) {
  node.addEventListener('pointerdown', e => {
    e.preventDefault(); node.setPointerCapture(e.pointerId);
    const mv = ev => { const r = cv.getBoundingClientRect(); S.lighting[kx] = (ev.clientX - r.left) / r.width; S.lighting[ky] = (ev.clientY - r.top) / r.height; changed(); };
    const up = () => { node.removeEventListener('pointermove', mv); node.removeEventListener('pointerup', up); node.removeEventListener('pointercancel', up); drawOverlay(); };
    node.addEventListener('pointermove', mv); node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up);
  });
}

/* ---------- 多边形套索选区：点一下加一个点，按住拖 = 自由线，点回起点或「闭合」结束 ----------
   点存成相对导入图（src）的 0..1 坐标，换导入尺寸 / 扩边后位置不变 */
let lassoOn = false;
const svgK = () => { const [W, H] = curDims(); return [(parseFloat(cv.style.width) || W) / W, (parseFloat(cv.style.height) || H) / H]; };
const toSvg = ([fx, fy]) => { const p = S.pad | 0, [kx, ky] = svgK(); return [(fx * src.w + p) * kx, (fy * src.h + p) * ky]; };
function drawSelection() {
  const sel = S.sel; if (!src || !sel.pts.length) return;
  const pts = sel.pts.map(toSvg), d = 'M' + pts.map(p => p.join(',')).join('L') + (sel.closed ? 'Z' : '');
  const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); ov.append(e); return e; };
  if (sel.closed && sel.invert) mk('rect', { x: 0, y: 0, width: '100%', height: '100%', fill: 'none', stroke: '#fff', 'stroke-width': 1, 'stroke-dasharray': '4 4', class: 'ants' });
  mk('path', { d, fill: 'none', stroke: '#fff', 'stroke-width': 1.5 });
  mk('path', { d, fill: 'none', stroke: '#000', 'stroke-width': 1.5, 'stroke-dasharray': '4 4', class: 'ants' });
  if (lassoOn && !sel.closed) {
    pts.forEach((p, i) => mk('circle', { cx: p[0], cy: p[1], r: i ? 3 : 7, fill: i ? '#fff' : 'rgba(255,213,74,.9)', stroke: '#000', 'stroke-width': 1 }));
  }
}
function setLasso(on) {
  lassoOn = on; view.classList.toggle('lasso', on); $('#lasso').classList.toggle('pri', on);
  $('#lbar').hidden = !on && !(S.sel.closed && S.sel.pts.length >= 3);
  drawOverlay();
}
function syncLbar() {
  $('#linv').checked = S.sel.invert; $('#lfe').value = S.sel.feather;
  $('#lclose').disabled = S.sel.closed || S.sel.pts.length < 3; $('#lundo').disabled = !S.sel.pts.length || S.sel.closed;
  $('#lhint').textContent = lassoOn ? (S.sel.closed ? '已闭合；再点图会重新画' : S.sel.pts.length ? `已 ${S.sel.pts.length} 个点 · 点黄色起点或「闭合」结束` : '在图上点一下加点，按住拖动画自由线') : (S.sel.closed ? '选区生效中' : '');
}
function closeSel() { if (S.sel.pts.length < 3) return; S.sel.closed = true; save(); setLasso(false); syncLbar(); changed(true); }
$('#lasso').onclick = () => { setLasso(!lassoOn); syncLbar(); };
$('#lundo').onclick = () => { S.sel.pts.pop(); save(); syncLbar(); drawOverlay(); };
$('#lclose').onclick = closeSel;
$('#lclear').onclick = () => { S.sel.pts = []; S.sel.closed = false; save(); syncLbar(); setLasso(lassoOn); changed(true); };
$('#linv').onchange = e => { S.sel.invert = e.target.checked; save(); syncLbar(); changed(); };
$('#lfe').onchange = e => { S.sel.feather = Math.max(0, Math.min(50, +e.target.value || 0)); save(); changed(); };
(function lassoInput() {
  let down = false, last = null;
  const toImg = e => { const r = cv.getBoundingClientRect(), [W, H] = curDims(), p = S.pad | 0;
    return [((e.clientX - r.left) / r.width * W - p) / src.w, ((e.clientY - r.top) / r.height * H - p) / src.h]; };
  view.addEventListener('pointerdown', e => {
    if (!lassoOn || !src || e.button > 0) return;
    e.preventDefault(); view.setPointerCapture(e.pointerId);
    if (S.sel.closed) { S.sel.pts = []; S.sel.closed = false; changed(true); }
    const pts = S.sel.pts;
    if (pts.length >= 3) { const a = toSvg(pts[0]), r = cv.getBoundingClientRect(), [kx] = svgK();
      if (Math.hypot(e.clientX - r.left - a[0], e.clientY - r.top - a[1]) < 16) { closeSel(); return; } }
    pts.push(toImg(e)); down = true; last = [e.clientX, e.clientY]; syncLbar(); drawOverlay();
  });
  view.addEventListener('pointermove', e => {
    if (!down) return;
    if (Math.hypot(e.clientX - last[0], e.clientY - last[1]) < 4) return;
    S.sel.pts.push(toImg(e)); last = [e.clientX, e.clientY]; syncLbar(); drawOverlay();
  });
  const up = () => { if (down) { down = false; save(); } };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
})();
// 选区遮罩：画布（含扩边）大小的 0..1；羽化 = 3 次盒式模糊（≈ 高斯 σ = 羽化/2）
function selMask() {
  const sel = S.sel; if (!src || !sel.closed || sel.pts.length < 3) return null;
  const [W, H] = curDims(), p = S.pad | 0, c = document.createElement('canvas'); c.width = W; c.height = H;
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
syncLbar(); setLasso(false);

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
buildAll();
setSource(sampleImage());
})();
