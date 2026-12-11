// IPV 质感台的几个文件要按这个顺序（image-processing 加载时就要 TNOIPV6）
importScripts('ipv/ipv-compositor.js?v=9', 'ipv/image-processing.js?v=9', 'ipv/inner-bevel.js?v=9', 'ipv/recipe.js?v=9', 'ipv/ipv_fx.js?v=9', 'engine.js?v=9');
// 图层像素按 id + ver 缓存在 worker 里，只有改过的图层才重新传
const cache = new Map();
self.onmessage = e => {
  const { id, w, h, cfg } = e.data;
  try {
    const t0 = performance.now();
    const alive = new Set(cfg.layers.map(L => L.id));
    for (const k of [...cache.keys()]) if (!alive.has(k)) cache.delete(k);
    for (const L of cfg.layers) {
      if (L.buf) { cache.set(L.id, { ver: L.ver, img: PSFX.fromRGBA8(w, h, new Uint8ClampedArray(L.buf)) }); delete L.buf; }
      const c = cache.get(L.id);
      if (!c || c.ver !== L.ver || c.img.w !== w || c.img.h !== h) throw { resync: true };
      L.img = c.img;
    }
    const out = PSFX.compose(cfg);
    const u8 = PSFX.toRGBA8(out);
    self.postMessage({ id, w: out.w, h: out.h, buf: u8.buffer, ms: performance.now() - t0 }, [u8.buffer]);
  } catch (err) {
    if (err && err.resync) { cache.clear(); self.postMessage({ id, resync: true }); }
    else self.postMessage({ id, error: String((err && err.stack) || err) });
  }
};
