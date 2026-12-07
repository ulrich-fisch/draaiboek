// Draaiboek: shot list and storyboard. Both are views of the same data (doc kind 'shots'):
// { shots: [{ id, scene, size, angle, move, lens, desc, mins, done, image }], aspect }
// The storyboard is simply the shot list drawn as frames, so a shot added in one shows up in the other.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const SIZES = ['EWS', 'WS', 'MWS', 'MS', 'MCU', 'CU', 'ECU', 'OTS', '2S', 'POV', 'INS'];
  const ANGLES = ['eye', 'high', 'low', 'over', 'dutch', 'ground'];
  const MOVES = ['static', 'pan', 'tilt', 'dolly', 'track', 'crane', 'hand', 'gimbal', 'zoom', 'drone'];
  const ASPECTS = ['16:9', '1.85:1', '2.39:1', '4:3', '1:1', '9:16'];
  const letters = (i) => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const blank = () => ({ shots: [], aspect: '16:9' });

  // ---------- Automatic framing sketch (no drawing skills needed) ----------
  const FIG = '<circle cx="0" cy="10" r="8.5"/><path d="M-4 17 L4 17 L4 20 L13 22 Q17 23 17 28 L16 60 L11 60 L10 100 L2 100 L0 64 L-2 100 L-10 100 L-11 60 L-16 60 L-17 28 Q-17 23 -13 22 L-4 20 Z"/>';
  const fig = (cx, top, k, fill) => `<g transform="translate(${cx} ${top}) scale(${k})" fill="${fill || '#64748b'}">${FIG}</g>`;
  function sketch(size) {
    const bg = '<rect width="160" height="90" fill="#e2e8f0"/>';
    const horizon = (y) => `<rect y="${y}" width="160" height="${90 - y}" fill="#cbd5e1"/>`;
    let g;
    switch (size) {
      case 'EWS': g = horizon(66) + '<path d="M0 66 L30 48 L52 60 L80 40 L112 58 L135 46 L160 60 L160 66 Z" fill="#cbd5e1" opacity=".7"/>' + fig(96, 56, 0.12); break;
      case 'WS': g = horizon(70) + fig(80, 12, 0.7); break;
      case 'MWS': g = horizon(78) + fig(80, 8, 1.15); break;
      case 'MS': g = fig(80, 8, 1.7); break;
      case 'MCU': g = fig(80, 8, 2.6); break;
      case 'CU': g = fig(80, 6, 4.2); break;
      case 'ECU': g = fig(80, -45, 9) + '<g fill="#e2e8f0"><ellipse cx="62" cy="44" rx="6" ry="3"/><ellipse cx="98" cy="44" rx="6" ry="3"/></g>'; break;
      case '2S': g = fig(52, 10, 1.6) + fig(108, 12, 1.55, '#7b8aa0'); break;
      case 'OTS': g = fig(112, 12, 2.4, '#7b8aa0') + fig(28, 40, 5, '#334155'); break;
      case 'POV': g = horizon(55) + fig(100, 30, 0.45) + '<rect width="160" height="90" fill="none" stroke="#0f172a" stroke-opacity=".35" stroke-width="26" rx="40"/>'; break;
      case 'INS': g = '<rect x="40" y="30" width="80" height="40" rx="4" fill="#94a3b8"/><rect x="50" y="40" width="40" height="4" rx="2" fill="#e2e8f0"/><rect x="50" y="50" width="56" height="4" rx="2" fill="#e2e8f0"/>'; break;
      default: g = '<g fill="none" stroke="#94a3b8" stroke-width="1.5"><path d="M10 20 V10 H24 M136 10 H150 V20 M150 70 V80 H136 M24 80 H10 V70"/><path d="M75 45 H85 M80 40 V50"/></g>';
    }
    return `<svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${bg}${g}</svg>`;
  }

  function shared(pane, projectId, kindLabel, extraTools) {
    pane.innerHTML = `
      <div class="pm">
        <div class="se-toolbar">
          <select class="sh-filter" aria-label="Scene"></select>
          ${extraTools || ''}
          <button class="btn ghost sh-print" data-i18n="print"></button>
          <span class="sh-total muted small"></span>
          <div class="se-status"></div>
        </div>
        <div class="pm-body sh-body"></div>
      </div>`;
    I18N.apply(pane);
    return { body: pane.querySelector('.sh-body'), filter: pane.querySelector('.sh-filter'), total: pane.querySelector('.sh-total'), status: pane.querySelector('.se-status') };
  }

  function makeModel(projectId, statusEl, redraw) {
    const saver = Production.docSaver(projectId, 'shots', statusEl, () => redraw());
    const m = { saver, scenes: [], filter: 'all' };
    m.shots = () => saver.data.shots;
    m.groups = () => {
      const ids = new Set(m.scenes.map((s) => s.id));
      const g = m.scenes.map((sc) => ({ sc, shots: m.shots().filter((x) => x.scene === sc.id) }));
      const orphans = m.shots().filter((x) => !ids.has(x.scene));
      if (orphans.length) g.push({ sc: null, shots: orphans });
      return m.filter === 'all' ? g : g.filter((x) => (x.sc ? x.sc.id : '__orphan') === m.filter);
    };
    m.num = (sc, i) => (sc ? sc.num : '?') + letters(i);
    m.add = (sc) => {
      const s = { id: Production.newId(), scene: sc.id, size: '', angle: '', move: '', lens: '', desc: '', mins: '', done: false, image: '' };
      const arr = m.shots();
      let at = -1; arr.forEach((x, i) => { if (x.scene === sc.id) at = i; });
      if (at < 0) {
        const order = m.scenes.findIndex((x) => x.id === sc.id);
        at = arr.length - 1;
        for (let i = 0; i < arr.length; i++) { const o = m.scenes.findIndex((x) => x.id === arr[i].scene); if (o > order) { at = i - 1; break; } }
      }
      arr.splice(at + 1, 0, s);
      saver.changed();
      return s;
    };
    m.move = (shot, dir) => {
      const arr = m.shots(), i = arr.indexOf(shot);
      let j = i + dir;
      while (j >= 0 && j < arr.length && arr[j].scene !== shot.scene) j += dir;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      saver.changed();
    };
    m.remove = (shot, label, done) => {
      const go = () => { Store.deleteImage(projectId, shot.image); saver.data.shots = m.shots().filter((x) => x !== shot); saver.changed(); done(); };
      if (shot.desc || shot.image) App.dialog(t('remove'), h('p', '', t('confirm_remove_shot', { n: label })), t('remove'), go, true); else go();
    };
    m.totals = () => {
      const all = m.shots().filter((x) => m.scenes.some((s) => s.id === x.scene));
      return t('sh_total', { n: all.length, m: all.reduce((a, x) => a + (Number(x.mins) || 0), 0) });
    };
    m.fillFilter = (sel) => {
      sel.innerHTML = '';
      const o = h('option', '', t('sh_all')); o.value = 'all'; sel.appendChild(o);
      m.scenes.forEach((sc) => { const x = h('option', '', Production.sceneLabel(sc).slice(0, 60)); x.value = sc.id; sel.appendChild(x); });
      if (m.shots().some((x) => !m.scenes.some((s) => s.id === x.scene))) { const x = h('option', '', t('sh_orphans')); x.value = '__orphan'; sel.appendChild(x); }
      sel.value = [...sel.options].some((x) => x.value === m.filter) ? m.filter : 'all';
      m.filter = sel.value;
    };
    m.load = async () => {
      [m.scenes] = await Promise.all([Production.loadScenes(projectId), saver.load(blank)]);
      if (!Array.isArray(saver.data.shots)) saver.data.shots = [];
    };
    return m;
  }

  const select = (opts, value, labelKey) => {
    const s = h('select');
    s.appendChild(h('option', '', '—')).value = '';
    opts.forEach((o) => { const x = h('option', '', t(labelKey + o)); x.value = o; s.appendChild(x); });
    s.value = value || '';
    return s;
  };
  const sceneHeader = (sc, cls) => {
    const d = h('div', cls);
    if (sc) d.append(h('b', '', sc.num + '.'), h('span', '', sc.heading || '—'), h('span', 'muted', Production.pagesLabel(sc.eighths)));
    else d.append(h('span', '', t('sh_orphans')));
    return d;
  };
  const noScenes = (body, projectId, mod) => {
    const box = h('div', 'soon');
    box.append(h('h1', '', t('mod_' + mod)), h('p', '', t('bd_no_script')));
    const a = h('a', 'btn', t('go_to_script')); a.href = `#/p/${projectId}/script`; box.appendChild(a);
    body.appendChild(box);
  };

  // ======================= SHOT LIST =======================
  function mountShotList(pane, { projectId, project }) {
    const ui = shared(pane, projectId);
    const m = makeModel(projectId, ui.status, () => draw());

    function draw(focusId) {
      ui.body.innerHTML = '';
      if (!m.scenes.length && !m.shots().length) return noScenes(ui.body, projectId, 'shots');
      m.fillFilter(ui.filter);
      ui.total.textContent = m.totals();
      let focusEl = null;
      const table = h('div', 'sl');
      const head = h('div', 'sl-row sl-head');
      ['col_num', 'col_size', 'col_angle', 'col_move', 'col_lens', 'col_desc', 'col_time', 'col_done', ''].forEach((k) => head.appendChild(h('div', '', k ? t(k) : '')));
      table.appendChild(head);
      m.groups().forEach(({ sc, shots }) => {
        table.appendChild(sceneHeader(sc, 'sl-scene'));
        shots.forEach((s, i) => {
          const row = h('div', 'sl-row' + (s.done ? ' done' : ''));
          const label = m.num(sc, i);
          row.appendChild(h('div', 'sl-num', label));
          const size = select(SIZES, s.size, 'size_'); size.onchange = () => { s.size = size.value; m.saver.changed(); };
          const ang = select(ANGLES, s.angle, 'ang_'); ang.onchange = () => { s.angle = ang.value; m.saver.changed(); };
          const mv = select(MOVES, s.move, 'mv_'); mv.onchange = () => { s.move = mv.value; m.saver.changed(); };
          const lens = h('input'); lens.value = s.lens || ''; lens.placeholder = 'mm'; lens.maxLength = 20; lens.oninput = () => { s.lens = lens.value; m.saver.changed(); };
          const desc = h('textarea'); desc.rows = 1; desc.value = s.desc || ''; desc.placeholder = t('sh_desc_ph'); desc.maxLength = 1000;
          const grow = () => { desc.style.height = 'auto'; desc.style.height = desc.scrollHeight + 'px'; };
          desc.oninput = () => { s.desc = desc.value; m.saver.changed(); grow(); };
          const mins = h('input'); mins.type = 'number'; mins.min = 0; mins.max = 999; mins.value = s.mins || ''; mins.oninput = () => { s.mins = mins.value; m.saver.changed(); ui.total.textContent = m.totals(); };
          const done = h('input'); done.type = 'checkbox'; done.checked = !!s.done; done.onchange = () => { s.done = done.checked; row.classList.toggle('done', s.done); m.saver.changed(); };
          [size, ang, mv, lens, desc, mins].forEach((el, k) => { const c = h('div'); c.dataset.l = t(['col_size', 'col_angle', 'col_move', 'col_lens', 'col_desc', 'col_time'][k]); c.appendChild(el); row.appendChild(c); });
          const dc = h('div', 'sl-done'); dc.appendChild(done); row.appendChild(dc);
          const act = h('div', 'sl-act');
          const up = h('button', 'icon', '↑'); up.title = t('move_up'); up.onclick = () => { m.move(s, -1); draw(); };
          const dn = h('button', 'icon', '↓'); dn.title = t('move_down'); dn.onclick = () => { m.move(s, 1); draw(); };
          const del = h('button', 'icon', '✕'); del.title = t('remove'); del.onclick = () => m.remove(s, label, () => draw());
          act.append(up, dn, del); row.appendChild(act);
          table.appendChild(row);
          requestAnimationFrame(grow);
          if (focusId === s.id) focusEl = desc;
        });
        if (sc) { const add = h('button', 'btn ghost small sl-add', '+ ' + t('sh_add')); add.onclick = () => { const s = m.add(sc); draw(s.id); }; table.appendChild(add); }
      });
      ui.body.appendChild(table);
      if (focusEl) { focusEl.focus(); focusEl.scrollIntoView({ block: 'center' }); }
    }

    function print() {
      const root = h('div', 'slp');
      root.appendChild(h('h1', '', `${project.title} · ${t('mod_shots')}`));
      const tbl = h('table');
      const tr = h('tr'); ['col_num', 'col_size', 'col_angle', 'col_move', 'col_lens', 'col_desc', 'col_time', 'col_done'].forEach((k) => tr.appendChild(h('th', '', t(k)))); tbl.appendChild(tr);
      m.groups().forEach(({ sc, shots }) => {
        const r = h('tr', 'grp'); const td = h('td', '', sc ? `${sc.num}. ${sc.heading}` : t('sh_orphans')); td.colSpan = 8; r.appendChild(td); tbl.appendChild(r);
        shots.forEach((s, i) => {
          const row = h('tr');
          [m.num(sc, i), s.size, s.angle ? t('ang_' + s.angle) : '', s.move ? t('mv_' + s.move) : '', s.lens, s.desc, s.mins, s.done ? '✓' : '☐'].forEach((v) => row.appendChild(h('td', '', v || '')));
          tbl.appendChild(row);
        });
      });
      root.appendChild(tbl);
      root.appendChild(h('p', '', m.totals()));
      Production.printNode(root, '@page { size: A4 landscape; margin: 12mm; }', `${project.title} - ${t('mod_shots')}`);
    }
    pane.querySelector('.sh-print').onclick = print;
    ui.filter.onchange = () => { m.filter = ui.filter.value; draw(); };

    (async () => {
      ui.body.appendChild(h('p', 'muted pad', t('loading')));
      try { await m.load(); } catch (e) { ui.body.innerHTML = ''; ui.body.appendChild(h('p', 'error pad', t('err_network'))); return; }
      draw();
    })();
    return { relabel() { I18N.apply(pane); if (m.saver.data) draw(); }, flush: () => m.saver.flush(), destroy() { m.saver.flush(); } };
  }

  // ======================= STORYBOARD =======================
  function mountStoryboard(pane, { projectId, project }) {
    const aspectSel = `<label class="inline small muted"><span data-i18n="sb_aspect"></span> <select class="sb-aspect">${ASPECTS.map((a) => `<option>${a}</option>`).join('')}</select></label>`;
    const ui = shared(pane, projectId, 'storyboard', aspectSel);
    const m = makeModel(projectId, ui.status, () => draw());
    const aspect = pane.querySelector('.sb-aspect');
    let focused = null; // shot whose frame has focus (for paste)

    async function setImage(s, file) {
      if (!file || !/^image\//.test(file.type)) { Production.toast(t('err_bad_image')); return; }
      const frame = ui.body.querySelector(`[data-shot="${s.id}"] .sb-frame`);
      if (frame) frame.classList.add('busy');
      try {
        const local = Store.mode === 'local';
        const blob = await Production.shrinkImage(file, local ? 640 : 1600, local ? 0.72 : 0.82);
        const name = await Store.uploadImage(projectId, blob);
        Store.deleteImage(projectId, s.image);
        s.image = name; m.saver.changed();
      } catch (e) {
        const k = 'err_' + (e.code || 'generic'); Production.toast(t(k) === k ? t('err_generic') : t(k));
      }
      draw();
    }

    function draw() {
      ui.body.innerHTML = '';
      if (!m.scenes.length && !m.shots().length) return noScenes(ui.body, projectId, 'storyboard');
      m.fillFilter(ui.filter);
      ui.total.textContent = m.totals();
      aspect.value = m.saver.data.aspect || '16:9';
      const ar = (m.saver.data.aspect || '16:9').replace(':', '/');
      ui.body.appendChild(h('p', 'muted small pad', t('sb_hint')));
      m.groups().forEach(({ sc, shots }) => {
        const sec = h('section', 'sb-scene');
        sec.appendChild(sceneHeader(sc, 'sl-scene'));
        const grid = h('div', 'sb-grid');
        shots.forEach((s, i) => {
          const label = m.num(sc, i);
          const card = h('div', 'sb-card'); card.dataset.shot = s.id;
          const frame = h('div', 'sb-frame'); frame.style.aspectRatio = ar; frame.tabIndex = 0;
          if (s.image) { const img = h('img'); img.src = Store.imageUrl(projectId, s.image); img.alt = label; frame.appendChild(img); }
          else { frame.innerHTML = sketch(s.size); frame.appendChild(h('span', 'sb-drop', t('sb_drop'))); }
          frame.onfocus = () => { focused = s; };
          frame.onblur = () => { if (focused === s) focused = null; };
          frame.ondragover = (e) => { e.preventDefault(); frame.classList.add('over'); };
          frame.ondragleave = () => frame.classList.remove('over');
          frame.ondrop = (e) => { e.preventDefault(); frame.classList.remove('over'); setImage(s, e.dataTransfer.files[0]); };
          card.appendChild(frame);
          const cap = h('div', 'sb-cap');
          cap.append(h('b', '', label));
          const size = select(SIZES, s.size, 'size_'); size.className = 'sb-size';
          size.onchange = () => { s.size = size.value; m.saver.changed(); draw(); };
          const mv = select(MOVES, s.move, 'mv_'); mv.className = 'sb-size';
          mv.onchange = () => { s.move = mv.value; m.saver.changed(); };
          cap.append(size, mv);
          card.appendChild(cap);
          const desc = h('textarea', 'sb-desc'); desc.rows = 2; desc.value = s.desc || ''; desc.placeholder = t('sh_desc_ph'); desc.maxLength = 1000;
          desc.oninput = () => { s.desc = desc.value; m.saver.changed(); };
          card.appendChild(desc);
          const act = h('div', 'sb-act');
          const file = h('input'); file.type = 'file'; file.accept = 'image/*'; file.hidden = true;
          file.onchange = () => setImage(s, file.files[0]);
          const up = h('button', 'btn ghost small', s.image ? t('sb_replace') : t('sb_upload')); up.onclick = () => file.click();
          act.append(file, up);
          if (s.image) { const rm = h('button', 'btn ghost small', t('sb_remove_img')); rm.onclick = () => { Store.deleteImage(projectId, s.image); s.image = ''; m.saver.changed(); draw(); }; act.appendChild(rm); }
          const left = h('button', 'icon', '←'); left.title = t('move_up'); left.onclick = () => { m.move(s, -1); draw(); };
          const right = h('button', 'icon', '→'); right.title = t('move_down'); right.onclick = () => { m.move(s, 1); draw(); };
          const del = h('button', 'icon', '✕'); del.title = t('remove'); del.onclick = () => m.remove(s, label, () => draw());
          const sp = h('span', 'grow');
          act.append(sp, left, right, del);
          card.appendChild(act);
          grid.appendChild(card);
        });
        if (sc) {
          const add = h('button', 'sb-new'); add.style.aspectRatio = ar;
          add.append(h('span', '', '+'), h('small', '', t('sb_add')));
          add.onclick = () => { m.add(sc); draw(); };
          grid.appendChild(add);
        }
        sec.appendChild(grid);
        ui.body.appendChild(sec);
      });
    }

    const onPaste = (e) => {
      if (!focused) return;
      const item = [...(e.clipboardData || {}).items || []].find((x) => x.type.startsWith('image/'));
      if (item) { e.preventDefault(); setImage(focused, item.getAsFile()); }
    };
    document.addEventListener('paste', onPaste);

    function print() {
      const root = h('div', 'sbp');
      root.appendChild(h('h1', '', `${project.title} · ${t('mod_storyboard')}`));
      const ar = (m.saver.data.aspect || '16:9').replace(':', '/');
      m.groups().forEach(({ sc, shots }) => {
        if (!shots.length) return;
        root.appendChild(h('h2', '', sc ? `${sc.num}. ${sc.heading}` : t('sh_orphans')));
        const grid = h('div', 'sbp-grid');
        shots.forEach((s, i) => {
          const c = h('div', 'sbp-card');
          const f = h('div', 'sbp-frame'); f.style.aspectRatio = ar;
          if (s.image) { const img = h('img'); img.src = Store.imageUrl(projectId, s.image); f.appendChild(img); } else f.innerHTML = sketch(s.size);
          c.appendChild(f);
          c.appendChild(h('div', 'sbp-cap', [m.num(sc, i), s.size, s.move ? t('mv_' + s.move) : ''].filter(Boolean).join(' · ')));
          if (s.desc) c.appendChild(h('div', 'sbp-desc', s.desc));
          grid.appendChild(c);
        });
        root.appendChild(grid);
      });
      Production.printNode(root, '@page { size: A4 landscape; margin: 10mm; }', `${project.title} - ${t('mod_storyboard')}`);
    }
    pane.querySelector('.sh-print').onclick = print;
    ui.filter.onchange = () => { m.filter = ui.filter.value; draw(); };
    aspect.onchange = () => { m.saver.data.aspect = aspect.value; m.saver.changed(); draw(); };

    (async () => {
      ui.body.appendChild(h('p', 'muted pad', t('loading')));
      try { await m.load(); } catch (e) { ui.body.innerHTML = ''; ui.body.appendChild(h('p', 'error pad', t('err_network'))); return; }
      draw();
    })();
    return { relabel() { I18N.apply(pane); if (m.saver.data) draw(); }, flush: () => m.saver.flush(), destroy() { m.saver.flush(); document.removeEventListener('paste', onPaste); } };
  }

  window.ShotList = { mount: mountShotList };
  window.Storyboard = { mount: mountStoryboard, sketch };
})();
