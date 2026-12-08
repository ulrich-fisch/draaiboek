// Draaiboek: shared helpers for the planning modules (breakdown, shot list, storyboard ...).
(function () {
  const t = (k, v) => I18N.t(k, v);
  const h = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const newId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

  // Breakdown categories, in the order of a standard breakdown sheet, with their tag colours
  const CATEGORIES = [
    ['cast', '#ef4444'], ['extras', '#22c55e'], ['stunts', '#f97316'], ['props', '#a855f7'], ['wardrobe', '#0ea5e9'],
    ['makeup', '#ec4899'], ['vehicles', '#eab308'], ['animals', '#84cc16'], ['setdressing', '#14b8a6'], ['sfx', '#f59e0b'],
    ['vfx', '#6366f1'], ['sound', '#a16207'], ['music', '#06b6d4'], ['equipment', '#64748b'], ['notes', '#94a3b8'],
  ];
  const COLOR = Object.fromEntries(CATEGORIES);

  // Loads the script and returns its scenes. Old scripts without scene ids get them (and are saved).
  async function loadScenes(projectId) {
    const r = await Store.loadDoc(projectId, 'script');
    const doc = r.data && Array.isArray(r.data.elements) ? r.data : { elements: [] };
    let changed = false;
    const seen = new Set();
    doc.elements.forEach((el) => {
      if (el.t !== 'scene') return;
      if (!el.id || seen.has(el.id)) { el.id = newId(); changed = true; }
      seen.add(el.id);
    });
    if (changed) { try { await Store.saveDoc(projectId, 'script', doc, r.version || 0); } catch (e) { /* the editor will add ids next time */ } }
    const list = Fountain.scenes(doc);
    list.revision = doc.revision && Array.isArray(doc.revision.base) ? doc.revision : null; // the script's current revision (base = line fingerprints when it started)
    return list;
  }

  // Loads one module document and saves it a moment after each change.
  function docSaver(projectId, kind, statusEl, onConflict) {
    const s = { data: null, version: 0, dirty: false, saving: false, timer: null };
    const show = (key, cls) => { if (statusEl) { statusEl.textContent = t(key); statusEl.className = 'se-status ' + (cls || ''); } };
    const loadFn = projectId == null ? () => Store.loadUserDoc(kind) : () => Store.loadDoc(projectId, kind);
    const saveFn = projectId == null ? (d, v) => Store.saveUserDoc(kind, d, v) : (d, v) => Store.saveDoc(projectId, kind, d, v);
    s.load = async (blank) => {
      const r = await loadFn();
      s.data = Object.assign(blank(), r.data || {});
      s.version = r.version || 0;
      show(Store.mode === 'local' ? 'saved_local' : 'saved', 'ok');
      return s.data;
    };
    s.changed = () => { if (window.App && App.readOnly) return; s.dirty = true; show('unsaved', 'warn'); clearTimeout(s.timer); s.timer = setTimeout(s.save, 900); };
    s.save = async () => {
      if (s.saving) { clearTimeout(s.timer); s.timer = setTimeout(s.save, 600); return; }
      if (!s.dirty) return;
      s.saving = true; s.dirty = false; show('saving');
      try {
        const r = await saveFn(s.data, s.version);
        s.version = r.version;
        if (!s.dirty) show(Store.mode === 'local' ? 'saved_local' : 'saved', 'ok');
      } catch (e) {
        if (e.code === 'conflict' && e.data) { s.data = e.data.data; s.version = e.data.version; show('reloaded', 'warn'); if (onConflict) onConflict(s.data); }
        else { s.dirty = true; show('save_failed', 'bad'); clearTimeout(s.timer); s.timer = setTimeout(s.save, 5000); }
      } finally { s.saving = false; }
    };
    s.flush = async () => { clearTimeout(s.timer); while (s.saving) await new Promise((r) => setTimeout(r, 50)); if (s.dirty) await s.save(); };
    return s;
  }

  // Print any element on its own (for PDFs). css is extra print-only CSS.
  function printNode(node, css, title) {
    const root = h('div', 'print-root print-generic');
    root.appendChild(node);
    const style = h('style', '', css || '');
    document.head.appendChild(style);
    document.body.appendChild(root);
    document.body.classList.add('printing');
    const prev = document.title; if (title) document.title = title;
    const done = () => { document.body.classList.remove('printing'); root.remove(); style.remove(); document.title = prev; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => { window.print(); setTimeout(done, 500); }, 60);
  }

  // Shrinks a photo in the browser before upload (keeps uploads small and fast)
  async function shrinkImage(file, maxSide, quality) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
  }

  const sceneLabel = (sc) => `${sc.num}. ${sc.heading || '—'}`;
  const pagesLabel = (eighths) => Fountain.fmtPages(eighths / 8);
  // Day/night badge from the time part of a heading (works for English and Afrikaans)
  function dayNight(time) {
    const x = (time || '').toUpperCase();
    if (/NIGHT|NAG|AAND|EVENING/.test(x)) return 'N';
    if (/DUSK|DAWN|SKEMER|DAGBREEK|SUNSET|SUNRISE|SONSONDERGANG|SONSOPKOMS/.test(x)) return 'D/N';
    if (x) return 'D';
    return '';
  }

  function toast(msg) {
    const d = h('div', 'toast', msg);
    document.body.appendChild(d);
    setTimeout(() => d.classList.add('out'), 3500);
    setTimeout(() => d.remove(), 4000);
  }

  // Everything the schedule and call sheets need from the script + breakdown:
  // scenes, synopsis per scene, cast per scene (speaking + tagged), and cast ID numbers (1 = in the most scenes)
  async function loadPlanContext(projectId) {
    const [scenes, bd] = await Promise.all([loadScenes(projectId), Store.loadDoc(projectId, 'breakdown').catch(() => ({ data: null }))]);
    const bdScenes = (bd.data && bd.data.scenes) || {};
    const byId = Object.fromEntries(scenes.map((sc) => [sc.id, sc]));
    const castOf = (sc) => {
      const tagged = (((bdScenes[sc.id] || {}).tags || {}).cast || []).map((n) => n.toUpperCase());
      return [...new Set([...sc.chars, ...tagged])];
    };
    const count = {};
    scenes.forEach((sc) => castOf(sc).forEach((n) => { count[n] = (count[n] || 0) + 1; }));
    const castList = Object.keys(count).sort((a, b) => count[b] - count[a] || a.localeCompare(b)).map((name, i) => ({ id: i + 1, name, scenes: count[name] }));
    const idOf = Object.fromEntries(castList.map((c) => [c.name, c.id]));
    return {
      scenes, byId, castList,
      castOf,
      castIds: (sc) => castOf(sc).map((n) => idOf[n]).sort((a, b) => a - b),
      synopsis: (sc) => ((bdScenes[sc.id] || {}).synopsis || ''),
      tagsOf: (sc) => ((bdScenes[sc.id] || {}).tags || {}),
    };
  }
  // Strip colours used on every stripboard: INT day white, EXT day yellow, INT night blue, EXT night green
  function stripClass(sc) {
    const ext = /^(EXT|BUITE|EST|E\/I|EXT\.?\/INT|BUITE\.?\/BINNE)/.test(sc.ie || '');
    const dn = dayNight(sc.time);
    if (dn === 'D/N') return 'strip-dusk';
    return (ext ? 'strip-ext' : 'strip-int') + (dn === 'N' ? '-night' : '-day');
  }
  const addDays = (iso, n) => { if (!iso) return ''; const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const fmtDay = (iso) => { if (!iso) return ''; try { return new Date(iso + 'T12:00:00').toLocaleDateString(I18N.lang === 'af' ? 'af-ZA' : 'en-ZA', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return iso; } };

  const money = (n) => { const v = Math.round(Number(n) || 0); return (v < 0 ? '-R ' : 'R ') + Math.abs(v).toLocaleString('en-ZA').replace(/[,\u00a0]/g, ' '); };
  const errText = (e) => { const k = 'err_' + ((e && e.code) || 'generic'); const x = t(k); return x === k ? t('err_generic') : x; };

  // Fingerprint of one script line, the same one the script editor uses for revision marks
  const fnv = (str) => { let x = 0x811c9dc5; for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 0x01000193); } return (x >>> 0).toString(36); };
  const elHash = (el) => fnv(el.t + '|' + el.x);
  const REV_HEX = ['#ffffff', '#bfdbfe', '#fbcfe8', '#fef08a', '#bbf7d0', '#fcd34d', '#f5deb3', '#fdba74', '#fca5a5'];
  window.Production = { elHash, REV_HEX, toast, money, errText, loadPlanContext, stripClass, addDays, fmtDay, CATEGORIES, COLOR, newId, loadScenes, docSaver, printNode, shrinkImage, sceneLabel, pagesLabel, dayNight, h };
})();
