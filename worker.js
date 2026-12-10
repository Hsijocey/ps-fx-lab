importScripts('engine.js?v=2');
self.onmessage = e => {
  const { id, w, h, buf, cfg } = e.data;
  try {
    const t0 = performance.now();
    const out = PSFX.render(PSFX.fromRGBA8(w, h, new Uint8ClampedArray(buf)), cfg);
    const u8 = PSFX.toRGBA8(out);
    self.postMessage({ id, w: out.w, h: out.h, buf: u8.buffer, ms: performance.now() - t0 }, [u8.buffer]);
  } catch (err) {
    self.postMessage({ id, error: String(err && err.stack || err) });
  }
};
