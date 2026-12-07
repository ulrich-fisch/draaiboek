// Draaiboek: script breakdown. Tag cast, props, wardrobe, locations ... per scene, straight from the script text.
// Data (doc kind 'breakdown'): { scenes: { <sceneId>: { synopsis, tags: { <category>: [names] } } } }
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h, CATEGORIES, COLOR } = Production;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function mount(pane, { projectId, project }) {
    pane.innerHTML = `
      <div class="pm">
        <div class="se-toolbar">
          <div class="seg"><button data-tab="scenes" class="on" data-i18n="bd_scenes"></button><button data-tab="elements" data-i18n="bd_elements"></button></div>
          <button class="btn ghost bd-print" data-i18n="print"></button>
          <div class="se-status"></div>
        </div>
        <div class="pm-body"></div>
        <div class="tag-menu" hidden></div>
      </div>`;
    I18N.apply(pane);
    const body = pane.querySelector('.pm-body'), menu = pane.querySelector('.tag-menu');
    const saver = Production.docSaver(projectId, 'breakdown', pane.querySelector('.se-status'), () => draw());
    let scenes = [], cur = 0, tab = 'scenes';

    const entry = (id) => {
      const d = saver.data.scenes;
      if (!d[id]) d[id] = { synopsis: '', tags: {} };
      if (!d[id].tags) d[id].tags = {};
      return d[id];
    };
    const tagsOf = (sc) => {
      const e = saver.data.scenes[sc.id] || { tags: {} };
      const out = {};
      CATEGORIES.forEach(([c]) => { out[c] = [...((e.tags || {})[c] || [])]; });
      return out;
    };
    function addTag(sc, cat, name) {
      name = String(name).replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!name) return;
      if (cat === 'cast') name = name.toUpperCase();
      const e = entry(sc.id);
      const list = e.tags[cat] || (e.tags[cat] = []);
      if (cat === 'cast' && sc.chars.includes(name)) return;
      if (!list.some((x) => x.toLowerCase() === name.toLowerCase())) list.push(name);
      saver.changed(); draw();
    }
    function removeTag(sc, cat, name) {
      const e = entry(sc.id);
      e.tags[cat] = (e.tags[cat] || []).filter((x) => x !== name);
      saver.changed(); draw();
    }

    // ---------- Drawing ----------
    function draw() {
      menu.hidden = true;
      pane.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
      body.innerHTML = '';
      if (!scenes.length) {
        const box = h('div', 'soon');
        box.append(h('h1', '', t('mod_breakdown')), h('p', '', t('bd_no_script')));
        const a = h('a', 'btn', t('go_to_script')); a.href = `#/p/${projectId}/script`; box.appendChild(a);
        body.appendChild(box); return;
      }
      if (tab === 'elements') return drawElements();
      body.className = 'pm-body bd';
      body.append(sceneList(), sceneText(scenes[cur]), sheet(scenes[cur]));
    }

    function sceneList() {
      const side = h('aside', 'se-side');
      const list = h('div', 'se-list');
      scenes.forEach((sc, i) => {
        const b = h('button', 'se-item' + (i === cur ? ' on' : ''));
        const tags = tagsOf(sc);
        const n = Object.values(tags).reduce((a, l) => a + l.length, 0) + sc.chars.length;
        b.append(h('span', 'num', sc.num), h('span', 'txt', sc.heading || '—'));
        const meta = h('span', 'sc-meta', [Production.pagesLabel(sc.eighths), Production.dayNight(sc.time), n ? '● ' + n : ''].filter(Boolean).join(' · '));
        b.appendChild(meta);
        b.onclick = () => { cur = i; draw(); };
        list.appendChild(b);
      });
      side.appendChild(list);
      return side;
    }

    function sceneText(sc) {
      const wrap = h('div', 'bd-script');
      const paper = h('div', 'mini-paper');
      const tags = tagsOf(sc);
      const terms = [];
      sc.chars.forEach((n) => terms.push([n, COLOR.cast]));
      CATEGORIES.forEach(([c, col]) => tags[c].forEach((n) => terms.push([n, col])));
      terms.sort((a, b) => b[0].length - a[0].length);
      const colorOf = Object.fromEntries(terms.map(([n, col]) => [n.toLowerCase(), col]));
      const re = terms.length ? new RegExp('(?<![\\p{L}\\p{N}])(' + terms.map(([n]) => reEsc(n)).join('|') + ')(?![\\p{L}\\p{N}])', 'giu') : null;
      const mark = (text) => {
        if (!re) return esc(text);
        let out = '', last = 0;
        text.replace(re, (m, _g, off) => { out += esc(text.slice(last, off)) + `<mark style="--c:${colorOf[m.toLowerCase()] || '#999'}">${esc(m)}</mark>`; last = off + m.length; return m; });
        return out + esc(text.slice(last));
      };
      const head = h('div', 'el el-scene'); head.innerHTML = mark(sc.heading); paper.appendChild(head);
      sc.els.forEach((el) => { if (!el.x.trim()) return; const d = h('div', 'el el-' + el.t); d.innerHTML = mark(el.x); paper.appendChild(d); });
      wrap.append(h('p', 'muted small hint', t('bd_tag_hint')), paper);
      paper.addEventListener('mouseup', () => setTimeout(() => offerTag(sc, paper), 10));
      paper.addEventListener('touchend', () => setTimeout(() => offerTag(sc, paper), 300));
      return wrap;
    }

    function offerTag(sc, paper) {
      if (window.App && App.readOnly) return;
      const s = getSelection();
      const text = s.toString().replace(/\s+/g, ' ').trim();
      if (!text || text.length > 80 || !s.rangeCount || !paper.contains(s.anchorNode)) { menu.hidden = true; return; }
      const rect = s.getRangeAt(0).getBoundingClientRect(), pr = pane.querySelector('.pm').getBoundingClientRect();
      menu.innerHTML = '';
      menu.appendChild(h('div', 'tm-head', `${t('bd_tag_as')} “${text}”`));
      CATEGORIES.forEach(([c, col]) => {
        const b = h('button');
        b.append(h('span', 'dot'), document.createTextNode(t('cat_' + c)));
        b.firstChild.style.background = col;
        b.onmousedown = (e) => { e.preventDefault(); s.removeAllRanges(); addTag(sc, c, text); };
        menu.appendChild(b);
      });
      menu.hidden = false;
      const top = rect.bottom - pr.top + 6, left = Math.min(rect.left - pr.left, pr.width - 230);
      menu.style.top = Math.min(top, pr.height - 20) + 'px';
      menu.style.left = Math.max(8, left) + 'px';
    }

    function sheet(sc) {
      const box = h('div', 'bd-sheet');
      const e = saver.data.scenes[sc.id] || { synopsis: '' };
      const meta = h('div', 'bd-meta');
      [[t('bd_scene'), sc.num], [t('bd_ie'), sc.ie || '—'], [t('bd_dn'), sc.time || '—'], [t('bd_len'), Production.pagesLabel(sc.eighths)]].forEach(([k, v]) => {
        const c = h('div'); c.append(h('span', '', k), h('b', '', v)); meta.appendChild(c);
      });
      box.append(h('h3', '', sc.place || sc.heading), meta);
      const syn = h('textarea', 'bd-syn'); syn.rows = 2; syn.placeholder = t('synopsis_ph'); syn.value = e.synopsis || '';
      syn.oninput = () => { entry(sc.id).synopsis = syn.value.slice(0, 500); saver.changed(); };
      const l = h('label', 'bd-label', t('synopsis')); box.append(l, syn);
      const tags = tagsOf(sc);
      const grid = h('div', 'bd-cats');
      CATEGORIES.forEach(([c, col]) => {
        const cell = h('div', 'bd-cat');
        cell.style.setProperty('--c', col);
        cell.appendChild(h('div', 'bd-cat-name', t('cat_' + c)));
        const chips = h('div', 'chips');
        if (c === 'cast') sc.chars.forEach((n) => { const ch = h('span', 'chip auto', n); ch.title = t('bd_from_script'); chips.appendChild(ch); });
        tags[c].forEach((n) => {
          const ch = h('span', 'chip', n);
          const x = h('button', '', '×'); x.title = t('remove'); x.onclick = () => removeTag(sc, c, n);
          ch.appendChild(x); chips.appendChild(ch);
        });
        const inp = h('input', 'chip-input'); inp.placeholder = t('bd_add_ph'); inp.setAttribute('aria-label', t('cat_' + c));
        inp.onkeydown = (ev) => { if (ev.key === 'Enter' && inp.value.trim()) { const v = inp.value; addTag(sc, c, v); setTimeout(() => { const again = body.querySelector(`.bd-cat[data-c="${c}"] .chip-input`); if (again) again.focus(); }, 0); } };
        cell.dataset.c = c;
        chips.appendChild(inp);
        cell.appendChild(chips); grid.appendChild(cell);
      });
      box.appendChild(grid);
      return box;
    }

    // All elements across the script, per category, with the scenes they appear in
    function collect() {
      const out = {};
      CATEGORIES.forEach(([c]) => { out[c] = new Map(); });
      scenes.forEach((sc, i) => {
        const tags = tagsOf(sc);
        const add = (c, n) => { const k = n.toLowerCase(); if (!out[c].has(k)) out[c].set(k, { name: n, scenes: [] }); const it = out[c].get(k); if (!it.scenes.includes(i)) it.scenes.push(i); };
        sc.chars.forEach((n) => add('cast', n));
        CATEGORIES.forEach(([c]) => tags[c].forEach((n) => add(c, n)));
      });
      return out;
    }
    function drawElements() {
      body.className = 'pm-body bd-all';
      const all = collect();
      let any = false;
      CATEGORIES.forEach(([c, col]) => {
        const items = [...all[c].values()].sort((a, b) => b.scenes.length - a.scenes.length || a.name.localeCompare(b.name));
        if (!items.length) return;
        any = true;
        const sec = h('section', 'bd-group'); sec.style.setProperty('--c', col);
        sec.appendChild(h('h3', '', `${t('cat_' + c)} (${items.length})`));
        items.forEach((it) => {
          const row = h('div', 'bd-row');
          row.appendChild(h('span', 'bd-name', it.name));
          const sc = h('span', 'bd-scn');
          it.scenes.forEach((i) => { const a = h('button', 'link', String(scenes[i].num)); a.onclick = () => { cur = i; tab = 'scenes'; draw(); }; sc.appendChild(a); });
          row.appendChild(sc);
          sec.appendChild(row);
        });
        body.appendChild(sec);
      });
      if (!any) body.appendChild(h('p', 'muted pad', t('bd_none')));
    }

    // ---------- Print all breakdown sheets ----------
    function print() {
      const root = h('div');
      scenes.forEach((sc) => {
        const tags = tagsOf(sc), e = saver.data.scenes[sc.id] || {};
        const pg = h('section', 'bdp');
        const head = h('div', 'bdp-head');
        head.append(h('div', 'bdp-title', `${t('bd_sheet_title')} · ${project.title}`), h('div', 'bdp-num', `${t('bd_scene')} ${sc.num}`));
        pg.appendChild(head);
        const meta = h('div', 'bdp-meta');
        [[t('bd_set'), sc.place || sc.heading], [t('bd_ie'), sc.ie], [t('bd_dn'), sc.time], [t('bd_len'), Production.pagesLabel(sc.eighths)]].forEach(([k, v]) => { const d = h('div'); d.append(h('span', '', k), h('b', '', v || '—')); meta.appendChild(d); });
        pg.appendChild(meta);
        if (e.synopsis) pg.appendChild(h('p', 'bdp-syn', e.synopsis));
        const grid = h('div', 'bdp-grid');
        CATEGORIES.forEach(([c, col]) => {
          const items = c === 'cast' ? [...sc.chars, ...tags.cast] : tags[c];
          const cell = h('div', 'bdp-cell'); cell.style.setProperty('--c', col);
          cell.appendChild(h('div', 'bdp-cat', t('cat_' + c)));
          items.forEach((n) => cell.appendChild(h('div', '', n)));
          grid.appendChild(cell);
        });
        pg.appendChild(grid);
        root.appendChild(pg);
      });
      Production.printNode(root, '@page { size: A4; margin: 14mm; }', `${project.title} - ${t('mod_breakdown')}`);
    }
    pane.querySelector('.bd-print').onclick = print;
    pane.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => { tab = b.dataset.tab; draw(); }; });
    const hideMenu = (e) => { if (!e.target.closest('.tag-menu') && !e.target.closest('.mini-paper')) menu.hidden = true; };
    document.addEventListener('mousedown', hideMenu);

    (async () => {
      body.appendChild(h('p', 'muted pad', t('loading')));
      try {
        [scenes] = await Promise.all([Production.loadScenes(projectId), saver.load(() => ({ scenes: {} }))]);
        if (!saver.data.scenes || typeof saver.data.scenes !== 'object') saver.data.scenes = {};
      } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error pad', t('err_network'))); return; }
      draw();
    })();

    return {
      relabel() { I18N.apply(pane); if (saver.data) draw(); },
      flush: () => saver.flush(),
      destroy() { saver.flush(); document.removeEventListener('mousedown', hideMenu); },
    };
  }
  window.Breakdown = { mount };
})();
