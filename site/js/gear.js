// Draaiboek: gear & stock list (home tab #/gear).
// It edits the SAME list the crew planner books from: planner doc .gear[]
//   { id, name, kind, qty, rate, value, serial, location, condition: ok|check|repair|out, source: own|hired, supplier, notes }
// The planner only needs id/name/kind/qty/rate; the other fields are stock details. Bookings stay in the planner
// (planner doc .bookings with gear id + units); this page shows who has an item today and when it is next out,
// including items booked automatically from a breakdown's Equipment / Vehicles tags on shoot days.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h, money } = Production;
  const KINDS = ['camera', 'lens', 'lighting', 'grip', 'sound', 'vehicle', 'room', 'other'];
  const ICON = { camera: '🎥', lens: '◎', lighting: '💡', grip: '🔧', sound: '🎙', vehicle: '🚐', room: '🚪', other: '📦' };
  const CONDITIONS = ['ok', 'check', 'repair', 'out'];
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0; };
  const qtyOf = (g) => Math.max(1, Math.round(Number(g.qty) || 1));
  const loc = () => (I18N.lang === 'af' ? 'af-ZA' : 'en-ZA');
  const fmtDay = (s) => new Date(s + 'T12:00:00').toLocaleDateString(loc(), { weekday: 'short', day: 'numeric', month: 'short' });
  // Guess the type from the name (used when pasting a list)
  const guessKind = (name) => {
    const n = name.toLowerCase();
    if (/lens|prime|zoom|\d+\s?mm\b|lense/.test(n)) return 'lens';
    if (/camera|kamera|fx3|fx6|fx9|a7|bmpcc|ursa|komodo|red |alexa|gh[56]|c70|c300|body|drone|gimbal/.test(n)) return 'camera';
    if (/light|lig|led|aputure|godox|nanlite|tube|fresnel|panel|softbox|hmi/.test(n)) return 'lighting';
    if (/mic|sound|klank|audio|zoom f|recorder|boom|lav|sennheiser|rode|deity|wireless/.test(n)) return 'sound';
    if (/stand|c-stand|grip|dolly|slider|rig|clamp|flag|sandbag|track|jib/.test(n)) return 'grip';
    if (/van|bakkie|truck|car|bus|kombi|trailer|voertuig/.test(n)) return 'vehicle';
    if (/suite|room|studio|ateljee|kamer/.test(n)) return 'room';
    return 'other';
  };

  function mount(pane) {
    pane.innerHTML = '';
    const root = h('div', 'dash gr');
    pane.appendChild(root);
    const head = h('div', 'dash-head');
    const ht = h('div'); ht.append(h('h1', '', t('gear_title')), h('p', 'muted small gr-sub', t('gear_sub')));
    const acts = h('div', 'dash-actions');
    const status = h('span', 'se-status');
    const paste = h('button', 'btn ghost small', '⎘ ' + t('gear_paste'));
    const xl = h('button', 'btn ghost small', '⇩ ' + t('gear_excel'));
    const pr = h('button', 'btn ghost small', '⎙ ' + t('gear_print'));
    const add = h('button', 'btn', '+ ' + t('pl_gear_add'));
    acts.append(status, paste, xl, pr, add);
    head.append(ht, acts);
    root.appendChild(head);
    const stats = h('div', 'ov-stats gr-stats');
    const filters = h('div', 'gr-filters');
    const listBox = h('div', 'gr-list');
    root.append(stats, filters, listBox);
    listBox.appendChild(h('p', 'muted', t('loading')));

    const saver = Production.docSaver(null, 'planner', status, () => draw());
    const P = () => saver.data;
    const gear = () => P().gear || (P().gear = []);
    let auto = []; // { gear, start, end, units, label } from project shoot days
    let projects = [];
    const state = { q: '', kind: '', cond: '' };
    const today = iso(new Date());

    // ---------- Bookings of an item (manual planner bookings + automatic ones from breakdowns) ----------
    const titleOfProject = (id) => (projects.find((p) => String(p.id) === String(id)) || {}).title || '';
    const jobName = (id) => ((P().jobs || []).find((j) => j.id === id) || {}).name || '';
    function usage(g) {
      const out = [];
      (P().bookings || []).filter((b) => b.gear === g.id && b.status !== 'declined').forEach((b) => {
        out.push({ start: b.start, end: b.end || b.start, units: Math.max(1, Math.round(Number(b.units) || 1)), label: b.project ? titleOfProject(b.project) : b.job ? jobName(b.job) : (b.note || t('pl_no_project')), status: b.status });
      });
      auto.filter((a) => a.gear === g.id).forEach((a) => out.push(a));
      return out.sort((a, b) => a.start.localeCompare(b.start));
    }
    const outToday = (g) => usage(g).filter((u) => u.start <= today && u.end >= today).reduce((a, u) => a + u.units, 0);
    const nextOut = (g) => usage(g).find((u) => u.start > today);
    function buildAuto() {
      auto = [];
      const byName = new Map(gear().filter((g) => g.name).map((g) => [g.name.trim().toLowerCase(), g.id]));
      if (!byName.size) return;
      projects.forEach((p) => {
        const bd = ((p.docs || {}).breakdown || {}).scenes || {};
        (((p.docs || {}).schedule || {}).days || []).filter((d) => d.date).forEach((d) => {
          const found = new Set();
          (d.items || []).forEach((i) => { if (i.k !== 's') return; const tags = (bd[i.id] || {}).tags || {}; [...(tags.equipment || []), ...(tags.vehicles || [])].forEach((n) => { const id = byName.get(String(n).trim().toLowerCase()); if (id) found.add(id); }); });
          found.forEach((id) => auto.push({ gear: id, start: d.date, end: d.date, units: 1, label: p.title, status: 'confirmed', auto: true }));
        });
      });
    }

    // ---------- Drawing ----------
    function drawStats() {
      stats.innerHTML = '';
      const list = gear();
      const units = list.reduce((a, g) => a + qtyOf(g), 0);
      const value = list.reduce((a, g) => a + num(g.value) * qtyOf(g), 0);
      const out = list.reduce((a, g) => a + Math.min(qtyOf(g), outToday(g)), 0);
      const attention = list.filter((g) => g.condition && g.condition !== 'ok').length;
      const tile = (icon, n, label, cls) => { const d = h('div', 'ov-stat' + (cls ? ' ' + cls : '')); d.append(h('span', 'ov-si', icon), h('b', '', String(n)), h('span', '', label)); return d; };
      stats.append(
        tile('📦', units, t(units === 1 ? 'gear_units1' : 'gear_units')),
        tile('💰', value ? money(value) : '–', t('gear_value_total')),
        tile('↗', out, t('gear_out_today')),
        tile('🔧', attention, t('gear_attention'), attention ? 'warn' : ''));
    }
    function drawFilters() {
      filters.innerHTML = '';
      const q = h('input', 'gr-q'); q.type = 'search'; q.placeholder = t('gear_search'); q.value = state.q;
      q.oninput = () => { state.q = q.value; drawList(); };
      const chips = h('div', 'gr-chips');
      const count = (k) => gear().filter((g) => !k || g.kind === k).length;
      const chip = (k, label) => { const b = h('button', 'gr-chip' + (state.kind === k ? ' on' : '')); b.type = 'button'; b.append(label + ' ', h('small', '', String(count(k)))); b.onclick = () => { state.kind = k; drawFilters(); drawList(); }; return b; };
      chips.appendChild(chip('', t('gear_all')));
      KINDS.filter((k) => count(k)).forEach((k) => chips.appendChild(chip(k, ICON[k] + ' ' + t('gk_' + k))));
      const cs = h('select', 'gr-cond');
      [['', 'gear_any_cond'], ...CONDITIONS.map((c) => [c, 'gc_' + c])].forEach(([v, k]) => { const o = h('option', '', t(k)); o.value = v; cs.appendChild(o); });
      cs.value = state.cond; cs.onchange = () => { state.cond = cs.value; drawList(); };
      filters.append(q, chips, cs);
      if (!gear().length) filters.hidden = true; else filters.hidden = false;
    }
    function availability(g) {
      const box = h('span', 'gr-av');
      const o = outToday(g), q = qtyOf(g);
      if (g.condition === 'out') box.append(h('span', 'gr-pill bad', t('gc_out')));
      else if (o >= q) box.append(h('span', 'gr-pill bad', t(q > 1 ? 'gear_all_out' : 'gear_out')));
      else if (o) box.append(h('span', 'gr-pill some', t('gear_some_out', { n: o, of: q })));
      else box.append(h('span', 'gr-pill ok', t('gear_free')));
      const nx = nextOut(g);
      if (nx) box.append(h('small', '', t('gear_next', { d: fmtDay(nx.start), w: nx.label })));
      return box;
    }
    function drawList() {
      listBox.innerHTML = '';
      const term = state.q.trim().toLowerCase();
      const list = gear().filter((g) => (!state.kind || g.kind === state.kind) && (!state.cond || (g.condition || 'ok') === state.cond)
        && (!term || [g.name, g.serial, g.location, g.supplier, g.notes, t('gk_' + g.kind)].join(' ').toLowerCase().includes(term)));
      if (!gear().length) {
        const empty = h('div', 'empty gr-empty');
        empty.append(h('div', 'clap', '🎥'), h('h2', '', t('gear_empty_title')), h('p', 'muted', t('gear_empty_body')));
        const row = h('div', 'rq-actions');
        const b1 = h('button', 'btn', '+ ' + t('pl_gear_add')); b1.onclick = () => edit();
        const b2 = h('button', 'btn ghost', '⎘ ' + t('gear_paste')); b2.onclick = pasteDialog;
        row.append(b1, b2); empty.appendChild(row);
        listBox.appendChild(empty);
        return;
      }
      if (!list.length) { listBox.appendChild(h('p', 'muted', t('gear_none_match'))); return; }
      const table = h('table', 'gr-t');
      table.innerHTML = `<thead><tr><th>${t('pl_gear_name')}</th><th class="n">${t('pl_gear_qty')}</th><th class="n">${t('gear_rate')}</th><th class="n">${t('gear_value')}</th><th>${t('gear_location')}</th><th>${t('gear_condition')}</th><th>${t('gear_availability')}</th><th></th></tr></thead>`;
      const tb = h('tbody'); table.appendChild(tb);
      KINDS.forEach((k) => {
        const rows = list.filter((g) => (KINDS.includes(g.kind) ? g.kind : 'other') === k).sort((a, b) => a.name.localeCompare(b.name));
        if (!rows.length) return;
        const gh = h('tr', 'gr-group'); const td = h('td'); td.colSpan = 8; td.append(ICON[k] + ' ' + t('gk_' + k) + ' ', h('small', '', String(rows.length))); gh.appendChild(td); tb.appendChild(gh);
        rows.forEach((g) => {
          const tr = h('tr', 'gr-row' + (g.condition === 'out' ? ' dead' : ''));
          const name = h('td', 'gr-name'); name.append(h('b', '', g.name));
          const sub = [g.serial ? t('gear_serial_short', { s: g.serial }) : '', g.source === 'hired' ? '↺ ' + (g.supplier || t('gear_hired')) : ''].filter(Boolean).join(' · ');
          if (sub) name.append(h('small', '', sub));
          const cond = h('td'); cond.append(h('span', 'gr-cond-pill c-' + (g.condition || 'ok'), t('gc_' + (g.condition || 'ok'))));
          const av = h('td'); av.appendChild(availability(g));
          const tools = h('td', 'gr-tools');
          const cal = h('a', 'icon', '▤'); cal.href = '#/planner'; cal.title = t('gear_book'); cal.onclick = (e) => e.stopPropagation();
          const ed = h('button', 'icon', '✎'); ed.title = t('gear_edit'); ed.onclick = (e) => { e.stopPropagation(); edit(g); };
          tools.append(cal, ed);
          tr.append(name, h('td', 'n', String(qtyOf(g))), h('td', 'n', num(g.rate) ? money(num(g.rate)) : '–'), h('td', 'n', num(g.value) ? money(num(g.value)) : '–'), h('td', 'gr-loc', g.location || ''), cond, av, tools);
          tr.onclick = () => edit(g);
          tb.appendChild(tr);
        });
      });
      listBox.appendChild(table);
    }
    function draw() { buildAuto(); drawStats(); drawFilters(); drawList(); }

    // ---------- Add / edit one item ----------
    function edit(g) {
      const isNew = !g;
      const x = g ? { ...g } : { id: Production.newId(), name: '', kind: state.kind || 'camera', qty: 1, rate: '', value: '', serial: '', location: '', condition: 'ok', source: 'own', supplier: '', notes: '' };
      const f = h('div', 'form gr-edit');
      const field = (key, label, type, ph, cls) => { const l = h('label', cls || ''); const i = h(type === 'area' ? 'textarea' : 'input'); if (type && type !== 'area') i.type = type; if (type === 'area') i.rows = 3; i.placeholder = ph || ''; i.value = x[key] == null ? '' : x[key]; i.oninput = () => { x[key] = i.value; }; l.append(h('span', '', label), i); return l; };
      const sel = (key, label, opts, cls) => { const l = h('label', cls || ''); const s = h('select'); opts.forEach(([v, txt]) => { const o = h('option', '', txt); o.value = v; s.appendChild(o); }); s.value = x[key]; s.onchange = () => { x[key] = s.value; sync(); }; l.append(h('span', '', label), s); return l; };
      const nameF = field('name', t('pl_gear_name'), null, 'Sony FX3');
      nameF.querySelector('input').maxLength = 80;
      const kindF = sel('kind', t('pl_gear_kind'), KINDS.map((k) => [k, ICON[k] + ' ' + t('gk_' + k)]));
      const qtyF = field('qty', t('pl_gear_qty'), 'number', '1'); qtyF.querySelector('input').min = 1;
      const rateF = field('rate', t('pl_gear_rate'), 'number', '0'); rateF.querySelector('input').min = 0;
      const valF = field('value', t('gear_value_each'), 'number', '0'); valF.querySelector('input').min = 0;
      const serF = field('serial', t('gear_serial'), null, 'SN 123456');
      const locF = field('location', t('gear_location'), null, t('gear_location_ph'));
      const condF = sel('condition', t('gear_condition'), CONDITIONS.map((c) => [c, t('gc_' + c)]));
      const srcF = sel('source', t('gear_source'), [['own', t('gear_own')], ['hired', t('gear_hired')]]);
      const supF = field('supplier', t('gear_supplier'), null, t('gear_supplier_ph'));
      const notesF = field('notes', t('gear_notes'), 'area', t('gear_notes_ph'));
      const grid = (...els) => { const d = h('div', 'gr-grid'); d.append(...els); return d; };
      f.append(grid(nameF, kindF), grid(qtyF, rateF, valF), grid(serF, locF), grid(condF, srcF, supF), notesF);
      const sync = () => { supF.hidden = x.source !== 'hired'; };
      sync();
      f.appendChild(h('p', 'muted small', t('gear_name_hint')));
      // Coming bookings
      if (!isNew) {
        const coming = usage(g).filter((u) => u.end >= today).slice(0, 6);
        const box = h('div', 'gr-coming'); box.appendChild(h('b', 'small', t('gear_coming')));
        if (!coming.length) box.appendChild(h('p', 'muted small', t('gear_coming_none')));
        coming.forEach((u) => box.appendChild(h('div', 'gr-crow', `${fmtDay(u.start)}${u.end !== u.start ? ' → ' + fmtDay(u.end) : ''} · ${u.label}${u.units > 1 ? ' · ×' + u.units : ''}${u.auto ? ' · ' + t('gear_auto') : u.status && u.status !== 'confirmed' ? ' · ' + t('st_' + u.status) : ''}`)));
        const bk = h('a', 'btn ghost small', '▤ ' + t('gear_book')); bk.href = '#/planner'; bk.onclick = () => close();
        box.appendChild(bk); f.appendChild(box);
      }
      const close = App.dialog(isNew ? t('gear_new') : t('gear_edit'), f, t('save'), () => {
        if (!String(x.name || '').trim()) { nameF.querySelector('input').focus(); throw Object.assign(new Error('name'), { code: 'gear_name' }); }
        const clean = { ...x, name: String(x.name).trim().slice(0, 80), kind: KINDS.includes(x.kind) ? x.kind : 'other', qty: qtyOf(x), rate: num(x.rate) || '', value: num(x.value) || '',
          serial: String(x.serial || '').trim().slice(0, 60), location: String(x.location || '').trim().slice(0, 80), condition: CONDITIONS.includes(x.condition) ? x.condition : 'ok',
          source: x.source === 'hired' ? 'hired' : 'own', supplier: x.source === 'hired' ? String(x.supplier || '').trim().slice(0, 80) : '', notes: String(x.notes || '').slice(0, 1000) };
        const list = gear(); const i = list.findIndex((y) => y.id === clean.id);
        if (i >= 0) list[i] = clean; else list.push(clean);
        saver.changed(); draw();
      });
      if (!isNew) {
        const del = h('button', 'btn ghost danger-text', t('delete')); del.type = 'button';
        del.onclick = () => {
          const n = (P().bookings || []).filter((b) => b.gear === g.id).length;
          close();
          App.dialog(t('delete'), h('p', '', t(n ? 'gear_delete_bookings' : 'gear_delete_confirm', { t: g.name, n })), t('delete'), () => {
            P().gear = gear().filter((y) => y.id !== g.id);
            P().bookings = (P().bookings || []).filter((b) => b.gear !== g.id);
            saver.changed(); draw();
          }, true);
        };
        close.el.querySelector('.modal-actions').prepend(del);
      }
      close.el.classList.add('wide');
      setTimeout(() => nameF.querySelector('input').focus(), 30);
    }

    // ---------- Paste a list (from Excel / Google Sheets / plain text) ----------
    function pasteDialog() {
      const f = h('div', 'form');
      f.appendChild(h('p', 'muted small', t('gear_paste_hint')));
      const ta = h('textarea', 'gr-paste'); ta.rows = 9; ta.placeholder = 'Sony FX3\t2\t1500\t45000\nAputure 600d\t1\t900\nRode NTG5\t2';
      const prev = h('p', 'muted small');
      f.append(ta, prev);
      const parse = () => ta.value.split(/\r?\n/).map((line) => line.split(/\t|;|,(?=\s*\d|\s*$)/).map((c) => c.trim())).filter((c) => c[0] && !/^(item|naam|name)$/i.test(c[0]))
        .map(([name, qty, rate, value, serial]) => ({ id: Production.newId(), name: name.slice(0, 80), kind: guessKind(name), qty: Math.max(1, Math.round(num(qty) || 1)), rate: num(rate) || '', value: num(value) || '', serial: (serial || '').slice(0, 60), location: '', condition: 'ok', source: 'own', supplier: '', notes: '' }));
      ta.oninput = () => { const n = parse().length; prev.textContent = n ? t(n === 1 ? 'gear_paste_found1' : 'gear_paste_found', { n }) : ''; };
      const close = App.dialog(t('gear_paste'), f, t('gear_paste_add'), () => {
        const items = parse(); if (!items.length) return;
        const have = new Set(gear().map((g) => g.name.trim().toLowerCase()));
        let added = 0;
        items.forEach((it) => { if (!have.has(it.name.toLowerCase())) { gear().push(it); have.add(it.name.toLowerCase()); added++; } }); // skip items already on the list
        saver.changed(); draw();
        Production.toast(t(added === 1 ? 'gear_paste_n1' : 'gear_paste_n', { n: added }) + (items.length > added ? ' · ' + t('gear_paste_skip', { n: items.length - added }) : ''));
      });
      close.el.classList.add('wide');
      setTimeout(() => ta.focus(), 30);
    }

    // ---------- Excel and print ----------
    const rowsForExport = () => {
      const rows = [[t('pl_gear_name'), t('pl_gear_kind'), t('pl_gear_qty'), t('gear_rate'), t('gear_value_each'), t('gear_serial'), t('gear_location'), t('gear_condition'), t('gear_source'), t('gear_supplier'), t('gear_notes')]];
      KINDS.forEach((k) => gear().filter((g) => (KINDS.includes(g.kind) ? g.kind : 'other') === k).sort((a, b) => a.name.localeCompare(b.name)).forEach((g) => rows.push([g.name, t('gk_' + k), qtyOf(g), num(g.rate) || '', num(g.value) || '', g.serial || '', g.location || '', t('gc_' + (g.condition || 'ok')), t(g.source === 'hired' ? 'gear_hired' : 'gear_own'), g.supplier || '', g.notes || ''])));
      return rows;
    };
    xl.onclick = () => { if (!gear().length) return Production.toast(t('gear_empty_title')); Xlsx.download('draaiboek-gear.xlsx', [{ name: t('gear_title'), rows: rowsForExport(), widths: [30, 14, 8, 14, 14, 18, 20, 16, 10, 20, 40], money: [3, 4] }]); };
    pr.onclick = () => {
      if (!gear().length) return Production.toast(t('gear_empty_title'));
      const box = h('div'); box.append(h('h1', '', t('gear_title')), h('p', '', new Date().toLocaleDateString(loc(), { day: 'numeric', month: 'long', year: 'numeric' })));
      const tb = h('table'); const rows = rowsForExport();
      rows.forEach((r, i) => { const tr = h('tr'); r.slice(0, 9).forEach((c, ci) => tr.appendChild(h(i ? 'td' : 'th', '', ci === 3 || ci === 4 ? (c ? money(c) : '') : String(c)))); tb.appendChild(tr); });
      box.appendChild(tb);
      Production.printNode(box, '.print-generic table{width:100%;border-collapse:collapse;font:11px Inter,Arial,sans-serif}.print-generic th,.print-generic td{border-bottom:1px solid #ccc;padding:4px 6px;text-align:left}.print-generic h1{font:700 20px Inter,Arial,sans-serif;margin:0}', t('gear_title'));
    };
    add.onclick = () => edit();
    paste.onclick = pasteDialog;

    (async () => {
      try {
        const [pj] = await Promise.all([Store.planner().catch(() => []), saver.load(() => ({ bookings: [], jobs: [], team: [], gear: [], deadlines: [], paid: {}, zoom: 'days', view: 'people', snapshot: null }))]);
        projects = pj || [];
      } catch (e) { listBox.innerHTML = ''; listBox.appendChild(h('p', 'error', Production.errText(e))); return; }
      if (!pane.isConnected) return;
      draw();
    })();

    return {
      relabel() {
        head.querySelector('h1').textContent = t('gear_title'); head.querySelector('.gr-sub').textContent = t('gear_sub');
        paste.textContent = '⎘ ' + t('gear_paste'); xl.textContent = '⇩ ' + t('gear_excel'); pr.textContent = '⎙ ' + t('gear_print'); add.textContent = '+ ' + t('pl_gear_add');
        if (saver.data) draw();
      },
      flush: () => saver.flush(),
      destroy() { saver.flush(); },
    };
  }

  window.Gear = { mount, KINDS, ICON };
})();
