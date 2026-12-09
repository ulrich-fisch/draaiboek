// Draaiboek: a small signature pad (finger, pen or mouse). Used by the public signing page and for countersigning.
// SigPad.create() → { el, clear(), isEmpty(), toDataURL() } ; toDataURL gives a trimmed PNG, at most 600 × 200.
(function () {
  function create(opts = {}) {
    const wrap = document.createElement('div'); wrap.className = 'sigpad';
    const c = document.createElement('canvas'); wrap.appendChild(c);
    const line = document.createElement('div'); line.className = 'sigpad-line'; wrap.appendChild(line);
    const g = c.getContext('2d');
    let drawing = false, empty = true, last = null;
    const size = () => {
      const r = wrap.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      const img = empty ? null : c.toDataURL();
      c.width = Math.max(300, r.width) * dpr; c.height = (opts.height || 170) * dpr;
      c.style.width = '100%'; c.style.height = (opts.height || 170) + 'px';
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#111';
      if (img) { const i = new Image(); i.onload = () => g.drawImage(i, 0, 0, c.width / dpr, c.height / dpr); i.src = img; }
    };
    const pos = (e) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    c.addEventListener('pointerdown', (e) => { drawing = true; last = pos(e); c.setPointerCapture(e.pointerId); g.beginPath(); g.arc(last.x, last.y, 1.1, 0, Math.PI * 2); g.fillStyle = '#111'; g.fill(); empty = false; e.preventDefault(); });
    c.addEventListener('pointermove', (e) => { if (!drawing) return; const p = pos(e); g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(p.x, p.y); g.stroke(); last = p; empty = false; if (opts.onChange) opts.onChange(); });
    const stop = () => { drawing = false; if (opts.onChange) opts.onChange(); };
    c.addEventListener('pointerup', stop); c.addEventListener('pointercancel', stop);
    c.style.touchAction = 'none';
    requestAnimationFrame(size); window.addEventListener('resize', () => { if (wrap.isConnected) size(); });
    return {
      el: wrap,
      clear() { g.clearRect(0, 0, c.width, c.height); empty = true; if (opts.onChange) opts.onChange(); },
      isEmpty: () => empty,
      // Crop to the ink, scale down, white background → small PNG data URL
      toDataURL() {
        const w = c.width, hgt = c.height, data = g.getImageData(0, 0, w, hgt).data;
        let x0 = w, y0 = hgt, x1 = 0, y1 = 0;
        for (let y = 0; y < hgt; y += 2) for (let x = 0; x < w; x += 2) if (data[(y * w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (x1 <= x0) return '';
        const pad = 10; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w, x1 + pad); y1 = Math.min(hgt, y1 + pad);
        const k = Math.min(1, 600 / (x1 - x0), 200 / (y1 - y0));
        const o = document.createElement('canvas'); o.width = Math.round((x1 - x0) * k); o.height = Math.round((y1 - y0) * k);
        const og = o.getContext('2d'); og.fillStyle = '#fff'; og.fillRect(0, 0, o.width, o.height);
        og.drawImage(c, x0, y0, x1 - x0, y1 - y0, 0, 0, o.width, o.height);
        return o.toDataURL('image/png');
      },
    };
  }
  window.SigPad = { create };
})();
