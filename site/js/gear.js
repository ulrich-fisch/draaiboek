// Draaiboek: gear & stock (home tab #/gear).
// Everything lives in the user's planner doc (the same list the crew planner books from):
//   gear[]       items     { id, name, kind, qty, rate, value, serial, location, condition: ok|check|repair|out, source: own|hired, supplier, notes }
//                consumables { id, type: 'consumable', name, kind, stock, min, unit, cost, location, supplier, notes }
//   bookings[]   planner bookings; gear ones carry { gear, units, project|job, start, end, status } (kits add { kit, batch })
//   checkouts[]  { id, gear, units, person, target: 'p:<id>'|'j:<id>'|'', out, due, back|null, note, kit?, batch? }
//   stockLog[]   { id, gear, date, change (negative = used), target, note }
//   kits[]       { id, name, notes, items: [{ gear, units }] }
// Tabs: Stock · Who has what · Availability · Consumables · Kits.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h, money } = Production;
  const KINDS = ['camera', 'lens', 'lighting', 'grip', 'sound', 'vehicle', 'room', 'other'];
  const ICON = { camera: '🎥', lens: '◎', lighting: '💡', grip: '🔧', sound: '🎙', vehicle: '🚐', room: '🚪', other: '📦' };
  const CONDITIONS = ['ok', 'check', 'repair', 'out'];
  const VIEWS = ['stock', 'out', 'avail', 'cons', 'kits'];
  // Consumable ideas for an empty list: [i18n key, kind, unit key]
  const CONS_IDEAS = [['gi_gaffer', 'grip', 'gu_rolls'], ['gi_aa', 'sound', 'gu_each'], ['gi_drive', 'camera', 'gu_each'], ['gi_gels', 'lighting', 'gu_sheets'], ['gi_ties', 'grip', 'gu_packs'], ['gi_wrap', 'lighting', 'gu_rolls']];
  const parse = (s) => new Date(s + 'T12:00:00');
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const dayDiff = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
  const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0; };
  const qtyOf = (g) => Math.max(1, Math.round(Number(g.qty) || 1));
  const loc = () => (I18N.lang === 'af' ? 'af-ZA' : 'en-ZA');
  const fmtDay = (s) => parse(s).toLocaleDateString(loc(), { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtNum = (n) => (Math.round(n * 100) / 100).toLocaleString(loc());
  const isCons = (g) => g.type === 'consumable';
  // Guess the type from the name (used when pasting a list)
  const guessKind = (name) => {
    const n = name.toLowerCase();
    if (/lens|prime|zoom|\d+\s?mm\b|lense/.test(n)) return 'lens';
    if (/camera|kamera|fx3|fx6|fx9|a7|bmpcc|ursa|komodo|red |alexa|gh[56]|c70|c300|body|drone|gimbal|drive|card/.test(n)) return 'camera';
    if (/light|lig|led|aputure|godox|nanlite|tube|fresnel|panel|softbox|hmi|gel|wrap/.test(n)) return 'lighting';
    if (/mic|sound|klank|audio|zoom f|recorder|boom|lav|sennheiser|rode|deity|wireless|batter/.test(n)) return 'sound';
    if (/stand|c-stand|grip|dolly|slider|rig|clamp|flag|sandbag|track|jib|tape|tie/.test(n)) return 'grip';
    if (/van|bakkie|truck|car|bus|kombi|trailer|voertuig/.test(n)) return 'vehicle';
    if (/suite|room|studio|ateljee|kamer/.test(n)) return 'room';
    return 'other';
  };

  function mount(pane) {
    pane.innerHTML = '';
    const root = h('div', 'dash gr');
    pane.appendChild(root);
    const today = iso(new Date());
    const state = { q: '', kind: '', cond: '', view: 'stock', outBy: 'person', span: 14, from: today };
    try { const v = localStorage.getItem('draaiboek_gear_view'); if (VIEWS.includes(v)) state.view = v; } catch (e) { /* storage off */ }

    // ---------- Header ----------
    const head = h('div', 'dash-head');
    const ht = h('div'); const h1 = h('h1', '', t('gear_title')); const sub = h('p', 'muted small gr-sub', t('gear_sub')); ht.append(h1, sub);
    const acts = h('div', 'dash-actions');
    const status = h('span', 'se-status');
    const paste = h('button', 'btn ghost small'); const xl = h('button', 'btn ghost small'); const pr = h('button', 'btn ghost small');
    const co = h('button', 'btn ghost'); const add = h('button', 'btn');
    acts.append(status, paste, xl, pr, co, add);
    head.append(ht, acts);
    const stats = h('div', 'ov-stats gr-stats');
    const tabs = h('div', 'gr-views');
    const filters = h('div', 'gr-filters');
    const body = h('div', 'gr-list');
    root.append(head, stats, tabs, filters, body);
    body.appendChild(h('p', 'muted', t('loading')));
    const labels = () => {
      h1.textContent = t('gear_title'); sub.textContent = t('gear_sub');
      paste.textContent = '⎘ ' + t('gear_paste'); xl.textContent = '⇩ ' + t('gear_excel'); pr.textContent = '⎙ ' + t('gear_print');
      co.textContent = '↗ ' + t('go_checkout'); add.textContent = '+ ' + t(state.view === 'cons' ? 'cs_add' : state.view === 'kits' ? 'kt_add' : 'pl_gear_add');
    };
    labels();

    const saver = Production.docSaver(null, 'planner', status, () => draw());
    const P = () => saver.data;
    const gear = () => P().gear || (P().gear = []);
    const items = () => gear().filter((g) => !isCons(g));
    const cons = () => gear().filter(isCons);
    const checkouts = () => P().checkouts || (P().checkouts = []);
    const stockLog = () => P().stockLog || (P().stockLog = []);
    const kits = () => P().kits || (P().kits = []);
    const gearOf = (id) => gear().find((g) => g.id === id);
    const changed = () => { saver.changed(); draw(); };
    let projects = [], auto = [];

    // ---------- Projects, jobs and people ----------
    const projectOf = (id) => projects.find((p) => String(p.id) === String(id));
    const jobOf = (id) => (P().jobs || []).find((j) => j.id === id);
    const tgLabel = (tg) => { tg = String(tg || ''); if (tg.startsWith('p:')) return (projectOf(tg.slice(2)) || {}).title || t('gw_unknown'); if (tg.startsWith('j:')) return (jobOf(tg.slice(2)) || {}).name || t('gw_unknown'); return ''; };
    const tgOfBooking = (b) => (b.project ? 'p:' + b.project : b.job ? 'j:' + b.job : '');
    const people = () => [...new Set([...(P().team || []).map((m) => m.name), ...checkouts().map((c) => c.person)].filter(Boolean))].sort((a, b) => a.localeCompare(b));
    function targetSelect(value, allowNone = true) {
      const s = h('select');
      if (allowNone) { const o = h('option', '', t('pl_no_project')); o.value = ''; s.appendChild(o); }
      if (projects.length) { const g = h('optgroup'); g.label = t('pl_dr_projects'); projects.forEach((p) => { const o = h('option', '', p.title); o.value = 'p:' + p.id; g.appendChild(o); }); s.appendChild(g); }
      if ((P().jobs || []).length) { const g = h('optgroup'); g.label = t('pl_jobs'); P().jobs.forEach((j) => { const o = h('option', '', j.name); o.value = 'j:' + j.id; g.appendChild(o); }); s.appendChild(g); }
      s.value = value || ''; if (s.selectedIndex < 0) s.value = '';
      return s;
    }

    // ---------- Where an item is: bookings (planner + automatic from breakdowns) and check-outs ----------
    function buildAuto() {
      auto = [];
      const byName = new Map(items().filter((g) => g.name).map((g) => [g.name.trim().toLowerCase(), g.id]));
      if (!byName.size) return;
      projects.forEach((p) => {
        const bd = ((p.docs || {}).breakdown || {}).scenes || {};
        (((p.docs || {}).schedule || {}).days || []).filter((d) => d.date).forEach((d) => {
          const found = new Set();
          (d.items || []).forEach((i) => { if (i.k !== 's') return; const tags = (bd[i.id] || {}).tags || {}; [...(tags.equipment || []), ...(tags.vehicles || [])].forEach((n) => { const id = byName.get(String(n).trim().toLowerCase()); if (id) found.add(id); }); });
          found.forEach((id) => auto.push({ gear: id, start: d.date, end: d.date, units: 1, tg: 'p:' + p.id, key: 'p:' + p.id, label: p.title, status: 'confirmed', auto: true }));
        });
      });
    }
    const bookingsOf = (gid) => [
      ...(P().bookings || []).filter((b) => b.gear === gid && b.status !== 'declined').map((b) => { const tg = tgOfBooking(b); return { id: b.id, start: b.start, end: b.end || b.start, units: Math.max(1, Math.round(Number(b.units) || 1)), tg, key: tg || 'b:' + b.id, label: tgLabel(tg) || b.note || t('pl_no_project'), status: b.status, kit: b.kit }; }),
      ...auto.filter((a) => a.gear === gid),
    ].sort((a, b) => a.start.localeCompare(b.start));
    const openOuts = (gid) => checkouts().filter((c) => c.gear === gid && !c.back);
    const outEnd = (c) => (c.due && c.due > today ? c.due : today); // an overdue item is still out today
    const isLate = (c) => !c.back && c.due && c.due < today;
    // Units in use on a day. Planner bookings, automatic breakdown bookings and check-outs for the same project are
    // usually the same gear, so per project the largest of the three counts.
    function usedOn(g, day) {
      const per = new Map();
      const bump = (key, k, n) => { const x = per.get(key) || { b: 0, a: 0, o: 0 }; x[k] += n; per.set(key, x); };
      bookingsOf(g.id).forEach((b) => { if (b.start <= day && b.end >= day) bump(b.key, b.auto ? 'a' : 'b', b.units); });
      openOuts(g.id).forEach((c) => { if (c.out <= day && outEnd(c) >= day) bump(c.target || 'c:' + c.id, 'o', Math.max(1, Number(c.units) || 1)); });
      let n = 0; per.forEach((x) => { n += Math.max(x.b, Math.min(x.a, 1), x.o); });
      return n;
    }
    const freeOn = (g, day) => (g.condition === 'out' ? 0 : qtyOf(g) - usedOn(g, day));
    function usesOn(g, day) {
      const out = [];
      openOuts(g.id).filter((c) => c.out <= day && outEnd(c) >= day).forEach((c) => out.push(`↗ ${c.person}${c.units > 1 ? ' ×' + c.units : ''}${c.target ? ' · ' + tgLabel(c.target) : ''}`));
      bookingsOf(g.id).filter((b) => b.start <= day && b.end >= day).forEach((b) => out.push(`▤ ${b.label}${b.units > 1 ? ' ×' + b.units : ''}${b.auto ? ' (' + t('gear_auto') + ')' : b.status !== 'confirmed' ? ' (' + t('st_' + b.status) + ')' : ''}`));
      return out;
    }
    const kitParts = (k) => ((k && k.items) || []).map((x) => ({ g: gearOf(x.gear), units: Math.max(1, Math.round(Number(x.units) || 1)) })).filter((x) => x.g && !isCons(x.g));
    const kitFree = (k, day) => { const parts = kitParts(k); if (!parts.length) return 0; return Math.max(0, Math.min(...parts.map((x) => Math.floor(Math.max(0, freeOn(x.g, day)) / x.units)))); };
    const lateBy = (n) => t(n === 1 ? 'go_late_by1' : 'go_late_by', { n });
    const isLow = (g) => isCons(g) && num(g.min) > 0 && (Number(g.stock) || 0) <= num(g.min);
    const isEmpty = (g) => isCons(g) && (Number(g.stock) || 0) <= 0;

    // ---------- Numbers at a glance ----------
    function drawStats() {
      stats.innerHTML = '';
      const units = items().reduce((a, g) => a + qtyOf(g), 0);
      const value = items().reduce((a, g) => a + num(g.value) * qtyOf(g), 0) + cons().reduce((a, g) => a + num(g.cost) * Math.max(0, Number(g.stock) || 0), 0);
      const open = checkouts().filter((c) => !c.back && gearOf(c.gear));
      const out = open.reduce((a, c) => a + Math.max(1, Number(c.units) || 1), 0);
      const late = open.filter(isLate).length;
      const low = cons().filter(isLow).length;
      const attention = items().filter((g) => g.condition && g.condition !== 'ok').length;
      const tile = (icon, n, label, cls, view) => { const d = h('button', 'ov-stat' + (cls ? ' ' + cls : '')); d.type = 'button'; d.append(h('span', 'ov-si', icon), h('b', '', String(n)), h('span', '', label)); d.onclick = () => setView(view); return d; };
      stats.append(
        tile('📦', units, t(units === 1 ? 'gear_units1' : 'gear_units'), '', 'stock'),
        tile('💰', value ? money(value) : '–', t('gear_value_total'), '', 'stock'),
        tile('↗', out, late ? t('go_out_late', { n: late }) : t('go_out_now_l'), late ? 'warn' : '', 'out'),
        tile('🧻', low, t(low === 1 ? 'cs_low_n1' : 'cs_low_n'), low ? 'warn' : '', 'cons'),
        tile('🔧', attention, t('gear_attention'), attention ? 'warn' : '', 'stock'));
    }
    function drawTabs() {
      tabs.innerHTML = '';
      const open = checkouts().filter((c) => !c.back && gearOf(c.gear));
      const low = cons().filter(isLow).length;
      const badge = { out: open.length ? [open.length, open.some(isLate)] : null, cons: low ? [low, true] : null, kits: kits().length ? [kits().length, false] : null };
      VIEWS.forEach((v) => {
        const b = h('button', 'gr-view' + (state.view === v ? ' on' : '')); b.type = 'button'; b.dataset.v = v;
        b.append(t('gv_' + v)); if (badge[v]) b.append(h('span', 'gr-vb' + (badge[v][1] ? ' warn' : ''), String(badge[v][0])));
        b.onclick = () => setView(v); tabs.appendChild(b);
      });
    }
    function setView(v) { state.view = v; state.kind = ''; try { localStorage.setItem('draaiboek_gear_view', v); } catch (e) { /* storage off */ } labels(); draw(); }

    // ---------- Filters (stock, availability, consumables) ----------
    function drawFilters() {
      filters.innerHTML = '';
      filters.hidden = !['stock', 'avail', 'cons'].includes(state.view) || !(state.view === 'cons' ? cons() : items()).length;
      if (filters.hidden) return;
      const pool = state.view === 'cons' ? cons() : items();
      const q = h('input', 'gr-q'); q.type = 'search'; q.placeholder = t('gear_search'); q.value = state.q;
      q.oninput = () => { state.q = q.value; drawBody(); };
      const chips = h('div', 'gr-chips');
      const count = (k) => pool.filter((g) => !k || g.kind === k).length;
      const chip = (k, label) => { const b = h('button', 'gr-chip' + (state.kind === k ? ' on' : '')); b.type = 'button'; b.append(label + ' ', h('small', '', String(count(k)))); b.onclick = () => { state.kind = k; drawFilters(); drawBody(); }; return b; };
      chips.appendChild(chip('', t('gear_all')));
      KINDS.filter((k) => count(k)).forEach((k) => chips.appendChild(chip(k, ICON[k] + ' ' + t('gk_' + k))));
      filters.append(q, chips);
      if (state.view === 'stock') {
        const cs = h('select', 'gr-cond');
        [['', 'gear_any_cond'], ...CONDITIONS.map((c) => [c, 'gc_' + c])].forEach(([v, k]) => { const o = h('option', '', t(k)); o.value = v; cs.appendChild(o); });
        cs.value = state.cond; cs.onchange = () => { state.cond = cs.value; drawBody(); };
        filters.appendChild(cs);
      }
    }
    const filtered = (list) => {
      const term = state.q.trim().toLowerCase();
      return list.filter((g) => (!state.kind || g.kind === state.kind) && (state.view !== 'stock' || !state.cond || (g.condition || 'ok') === state.cond)
        && (!term || [g.name, g.serial, g.location, g.supplier, g.notes, t('gk_' + g.kind)].join(' ').toLowerCase().includes(term)));
    };
    const byKind = (list) => KINDS.map((k) => [k, list.filter((g) => (KINDS.includes(g.kind) ? g.kind : 'other') === k).sort((a, b) => a.name.localeCompare(b.name))]).filter(([, l]) => l.length);
    const iconBtn = (txt, title, fn, cls) => { const b = h('button', 'icon' + (cls ? ' ' + cls : ''), txt); b.type = 'button'; b.title = title; b.onclick = (e) => { e.stopPropagation(); fn(); }; return b; };
    const emptyBox = (icon, title, text, buttons) => {
      const e = h('div', 'empty gr-empty'); e.append(h('div', 'clap', icon), h('h2', '', title), h('p', 'muted', text));
      const row = h('div', 'rq-actions'); buttons.forEach(([label, fn, ghost]) => { const b = h('button', 'btn' + (ghost ? ' ghost' : ''), label); b.type = 'button'; b.onclick = fn; row.appendChild(b); }); e.appendChild(row);
      return e;
    };
    const pickSelect = (opts) => {
      const pick = h('select');
      if (kits().length) { const g = h('optgroup'); g.label = t('gv_kits'); kits().forEach((k) => { const o = h('option', '', '🧰 ' + k.name); o.value = 'k:' + k.id; g.appendChild(o); }); pick.appendChild(g); }
      byKind(items()).forEach(([kind, rows]) => { const g = h('optgroup'); g.label = t('gk_' + kind); rows.forEach((x) => { const o = h('option', '', `${x.name}${qtyOf(x) > 1 ? ' (×' + qtyOf(x) + ')' : ''}`); o.value = 'g:' + x.id; g.appendChild(o); }); pick.appendChild(g); });
      pick.value = opts.kit ? 'k:' + opts.kit : 'g:' + (opts.gear || items()[0].id);
      return pick;
    };

    // ---------- Stock ----------
    function availability(g) {
      const box = h('span', 'gr-av');
      const q = qtyOf(g), free = freeOn(g, today);
      if (g.condition === 'out') box.append(h('span', 'gr-pill bad', t('gc_out')));
      else if (free >= q) box.append(h('span', 'gr-pill ok', t('gear_free')));
      else if (free > 0) box.append(h('span', 'gr-pill some', t('gear_n_free', { n: free, of: q })));
      else box.append(h('span', 'gr-pill bad', free < 0 ? t('gear_clash') : t(q > 1 ? 'gear_all_out' : 'gear_out')));
      openOuts(g.id).forEach((c) => box.append(h('small', isLate(c) ? 'late' : '', `↗ ${c.person}${c.units > 1 ? ' ×' + c.units : ''}${c.due ? ' · ' + (isLate(c) ? lateBy(dayDiff(c.due, today)) : t('go_due', { d: fmtDay(c.due) })) : ''}`)));
      const nx = bookingsOf(g.id).find((u) => u.start > today);
      if (nx) box.append(h('small', '', t('gear_next', { d: fmtDay(nx.start), w: nx.label })));
      return box;
    }
    function drawStock() {
      if (!items().length) {
        body.appendChild(emptyBox('🎥', t('gear_empty_title'), t('gear_empty_body'), [['+ ' + t('pl_gear_add'), () => edit()], ['⎘ ' + t('gear_paste'), pasteDialog, true]]));
        return;
      }
      const list = filtered(items());
      if (!list.length) { body.appendChild(h('p', 'muted', t('gear_none_match'))); return; }
      const table = h('table', 'gr-t');
      table.innerHTML = `<thead><tr><th>${t('pl_gear_name')}</th><th class="n">${t('pl_gear_qty')}</th><th class="n">${t('gear_rate')}</th><th class="n">${t('gear_value')}</th><th>${t('gear_location')}</th><th>${t('gear_condition')}</th><th>${t('gear_availability')}</th><th></th></tr></thead>`;
      const tb = h('tbody'); table.appendChild(tb);
      byKind(list).forEach(([k, rows]) => {
        const gh = h('tr', 'gr-group'); const td = h('td'); td.colSpan = 8; td.append(ICON[k] + ' ' + t('gk_' + k) + ' ', h('small', '', String(rows.length))); gh.appendChild(td); tb.appendChild(gh);
        rows.forEach((g) => {
          const tr = h('tr', 'gr-row' + (g.condition === 'out' ? ' dead' : ''));
          const name = h('td', 'gr-name'); name.append(h('b', '', g.name));
          const s2 = [g.serial ? t('gear_serial_short', { s: g.serial }) : '', g.source === 'hired' ? '↺ ' + (g.supplier || t('gear_hired')) : ''].filter(Boolean).join(' · ');
          if (s2) name.append(h('small', '', s2));
          const cond = h('td'); cond.append(h('span', 'gr-cond-pill c-' + (g.condition || 'ok'), t('gc_' + (g.condition || 'ok'))));
          const av = h('td'); av.appendChild(availability(g));
          const tools = h('td', 'gr-tools');
          tools.append(iconBtn('↗', t('go_checkout'), () => checkoutDialog({ gear: g.id })), iconBtn('▤', t('gb_book'), () => bookDialog({ gear: g.id })), iconBtn('✎', t('gear_edit'), () => edit(g)));
          tr.append(name, h('td', 'n', String(qtyOf(g))), h('td', 'n', num(g.rate) ? money(num(g.rate)) : '–'), h('td', 'n', num(g.value) ? money(num(g.value)) : '–'), h('td', 'gr-loc', g.location || ''), cond, av, tools);
          tr.onclick = () => edit(g);
          tb.appendChild(tr);
        });
      });
      body.appendChild(table);
    }

    // ---------- Who has what (by crew member / by project) ----------
    function outRow(c, withPerson) {
      const g = gearOf(c.gear);
      const row = h('div', 'go-row' + (isLate(c) ? ' late' : ''));
      const tx = h('span', 'go-t');
      tx.append(h('b', '', `${ICON[g.kind] || ''} ${g.name}${c.units > 1 ? ' ×' + c.units : ''}`),
        h('small', '', [withPerson ? c.person : tgLabel(c.target), t('go_since', { d: fmtDay(c.out) }), c.note].filter(Boolean).join(' · ')));
      const due = h('span', 'go-due' + (isLate(c) ? ' late' : c.due === today ? ' today' : ''), isLate(c) ? lateBy(dayDiff(c.due, today)) : c.due === today ? t('go_due_today') : c.due ? t('go_due', { d: fmtDay(c.due) }) : '');
      const back = h('button', 'btn ghost small', '↙ ' + t('go_checkin')); back.type = 'button'; back.onclick = () => checkinDialog([c]);
      row.append(tx, due, back);
      return row;
    }
    function drawOut() {
      const sw = h('div', 'gr-seg');
      [['person', 'go_by_person'], ['project', 'go_by_project']].forEach(([v, k]) => { const b = h('button', state.outBy === v ? 'on' : '', t(k)); b.type = 'button'; b.dataset.v = v; b.onclick = () => { state.outBy = v; drawBody(); }; sw.appendChild(b); });
      body.appendChild(sw);
      const open = checkouts().filter((c) => !c.back && gearOf(c.gear)).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
      if (state.outBy === 'person') {
        if (!open.length) body.appendChild(emptyBox('🏠', t('go_none_title'), t('go_none_body'), items().length ? [['↗ ' + t('go_checkout'), () => checkoutDialog({})]] : [['+ ' + t('pl_gear_add'), () => edit()]]));
        else {
          const grid = h('div', 'go-grid');
          const by = new Map(); open.forEach((c) => { if (!by.has(c.person)) by.set(c.person, []); by.get(c.person).push(c); });
          [...by.entries()].sort((a, b) => b[1].some(isLate) - a[1].some(isLate) || a[0].localeCompare(b[0])).forEach(([person, list]) => {
            const card = h('section', 'ov-card go-card');
            const hd = h('div', 'ov-card-head'); const nm = h('h2'); nm.append(h('span', 'go-av', person.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()), person);
            const late = list.filter(isLate).length;
            if (late) nm.append(h('span', 'gr-pill bad', t('go_n_late', { n: late })));
            const all = h('button', 'btn ghost small', t('go_checkin_all')); all.type = 'button'; all.onclick = () => checkinDialog(list);
            hd.append(nm, list.length > 1 ? all : h('span')); card.appendChild(hd);
            list.forEach((c) => card.appendChild(outRow(c, false)));
            grid.appendChild(card);
          });
          body.appendChild(grid);
        }
        const done = checkouts().filter((c) => c.back && gearOf(c.gear)).sort((a, b) => b.back.localeCompare(a.back)).slice(0, 12);
        if (done.length) {
          const box = h('section', 'ov-card go-hist'); box.appendChild(h('div', 'ov-card-head')).appendChild(h('h2', '', t('go_returned')));
          done.forEach((c) => { const g = gearOf(c.gear); box.appendChild(h('div', 'go-hrow', `${fmtDay(c.back)} · ${g.name}${c.units > 1 ? ' ×' + c.units : ''} · ${c.person}${c.target ? ' · ' + tgLabel(c.target) : ''}${c.due && c.back > c.due ? ' · ' + t(dayDiff(c.due, c.back) === 1 ? 'go_was_late1' : 'go_was_late', { n: dayDiff(c.due, c.back) }) : ''}`)); });
          body.appendChild(box);
        }
        return;
      }
      // By project / job: what is out, what is booked, what was used
      const keys = new Set();
      open.forEach((c) => keys.add(c.target || ''));
      items().forEach((g) => bookingsOf(g.id).filter((b) => b.end >= today && b.tg).forEach((b) => keys.add(b.tg)));
      stockLog().filter((l) => l.change < 0 && l.target && gearOf(l.gear)).forEach((l) => keys.add(l.target));
      const list = [...keys].sort((a, b) => (a === '') - (b === '') || tgLabel(a).localeCompare(tgLabel(b)));
      if (!list.length) { body.appendChild(emptyBox('📋', t('go_proj_none_title'), t('go_proj_none_body'), items().length ? [['▤ ' + t('gb_book'), () => bookDialog({})], ['↗ ' + t('go_checkout'), () => checkoutDialog({}), true]] : [['+ ' + t('pl_gear_add'), () => edit()]])); return; }
      const grid = h('div', 'go-grid');
      list.forEach((tg) => {
        const card = h('section', 'ov-card go-card');
        const hd = h('div', 'ov-card-head'); hd.appendChild(h('h2', '', tg ? (tg.startsWith('p:') ? '🎬 ' : '◆ ') + tgLabel(tg) : t('go_no_project')));
        if (tg.startsWith('p:')) { const a = h('a', 'small', t('go_open_project') + ' →'); a.href = `#/p/${tg.slice(2)}/schedule`; hd.appendChild(a); }
        card.appendChild(hd);
        const outs = open.filter((c) => (c.target || '') === tg);
        if (outs.length) { card.appendChild(h('div', 'go-sec', t('go_out_now'))); outs.forEach((c) => card.appendChild(outRow(c, true))); }
        if (tg) {
          const bk = [];
          items().forEach((g) => bookingsOf(g.id).filter((b) => b.tg === tg && b.end >= today).forEach((b) => bk.push({ g, b })));
          if (bk.length) {
            card.appendChild(h('div', 'go-sec', t('go_booked')));
            bk.sort((x, y) => x.b.start.localeCompare(y.b.start)).slice(0, 12).forEach(({ g, b }) => card.appendChild(h('div', 'go-brow', `${ICON[g.kind] || ''} ${g.name}${b.units > 1 ? ' ×' + b.units : ''} · ${fmtDay(b.start)}${b.end !== b.start ? ' → ' + fmtDay(b.end) : ''}${b.auto ? ' · ' + t('gear_auto') : b.status !== 'confirmed' ? ' · ' + t('st_' + b.status) : ''}`)));
            if (bk.length > 12) card.appendChild(h('p', 'muted small', t('ov_more', { n: bk.length - 12 })));
          }
          const used = new Map();
          stockLog().filter((l) => l.change < 0 && l.target === tg && gearOf(l.gear)).forEach((l) => used.set(l.gear, (used.get(l.gear) || 0) - l.change));
          if (used.size) {
            card.appendChild(h('div', 'go-sec', t('go_used')));
            let total = 0;
            used.forEach((n, gid) => { const g = gearOf(gid); const c = num(g.cost) * n; total += c; card.appendChild(h('div', 'go-brow', `${g.name} · ${fmtNum(n)} ${g.unit || ''}${c ? ' · ' + money(c) : ''}`)); });
            const foot = h('div', 'go-foot'); foot.appendChild(h('b', '', t('go_used_total', { v: money(total) })));
            if (tg.startsWith('p:') && total) { const b = h('button', 'btn ghost small', '＋ ' + t('go_to_budget')); b.type = 'button'; b.onclick = () => toBudget(tg.slice(2), used, b); foot.appendChild(b); }
            card.appendChild(foot);
          }
        }
        grid.appendChild(card);
      });
      body.appendChild(grid);
    }
    // Write the consumables a project used into its budget (section "Expendables"; one line per item, updated on repeat)
    async function toBudget(pid, used, btn) {
      btn.disabled = true;
      try {
        const r = await Store.loadDoc(pid, 'budget');
        const bud = (r && r.data) || Budget.template();
        if (!Array.isArray(bud.sections)) bud.sections = [];
        let sec = bud.sections.find((s) => s.key === 'expendables');
        if (!sec) { sec = { id: Production.newId(), key: 'expendables', name: t('sec_expendables'), group: 'btl', lines: [] }; bud.sections.push(sec); }
        used.forEach((n, gid) => {
          const g = gearOf(gid);
          let line = sec.lines.find((l) => l.consumable === gid);
          if (!line) { line = { id: Production.newId(), consumable: gid, actual: '' }; sec.lines.push(line); }
          Object.assign(line, { desc: g.name + (g.unit ? ` (${g.unit})` : ''), qty: Math.round(n * 100) / 100, unit: 'item', rate: num(g.cost) || '', actual: Math.round(num(g.cost) * n * 100) / 100 });
        });
        await Store.saveDoc(pid, 'budget', bud, (r && r.version) || 0);
        Production.toast(t('go_budget_done'));
      } catch (e) { Production.toast(Production.errText(e)); }
      btn.disabled = false;
    }

    // ---------- Availability strip ----------
    function drawAvail() {
      if (!items().length) { body.appendChild(emptyBox('📅', t('gear_empty_title'), t('gear_empty_body'), [['+ ' + t('pl_gear_add'), () => edit()]])); return; }
      const bar = h('div', 'ga-bar');
      const prev = h('button', 'btn ghost small', '‹'); const next = h('button', 'btn ghost small', '›'); const now = h('button', 'btn ghost small', t('ov_today'));
      prev.onclick = () => { state.from = addDays(state.from, -state.span); drawBody(); };
      next.onclick = () => { state.from = addDays(state.from, state.span); drawBody(); };
      now.onclick = () => { state.from = today; drawBody(); };
      const seg = h('div', 'gr-seg');
      [14, 28].forEach((n) => { const b = h('button', state.span === n ? 'on' : '', t('ga_days', { n })); b.type = 'button'; b.onclick = () => { state.span = n; drawBody(); }; seg.appendChild(b); });
      const legend = h('div', 'ga-legend'); [['full', 'ga_l_free'], ['part', 'ga_l_part'], ['none', 'ga_l_none'], ['clash', 'ga_l_clash']].forEach(([c, k]) => legend.append(h('i', 'ga-c ' + c), h('span', '', t(k))));
      bar.append(prev, now, next, h('b', '', `${fmtDay(state.from)} – ${fmtDay(addDays(state.from, state.span - 1))}`), seg, legend);
      body.appendChild(bar);
      const days = Array.from({ length: state.span }, (_, i) => addDays(state.from, i));
      const hol = (s) => { try { return window.Planner && Planner.holidays ? Planner.holidays(Number(s.slice(0, 4)))[s] : null; } catch (e) { return null; } };
      const wrap = h('div', 'ga-wrap'); const table = h('table', 'ga-t');
      const hr = h('tr'); hr.appendChild(h('th', 'ga-name', ''));
      days.forEach((d) => { const dt = parse(d); const th = h('th', 'ga-d' + ([0, 6].includes(dt.getDay()) || hol(d) ? ' we' : '') + (d === today ? ' now' : '')); th.append(h('small', '', dt.toLocaleDateString(loc(), { weekday: 'narrow' })), String(dt.getDate())); if (hol(d)) th.title = t('hol_' + hol(d)); hr.appendChild(th); });
      const thead = h('thead'); thead.appendChild(hr); table.appendChild(thead);
      const tb = h('tbody'); table.appendChild(tb);
      const cell = (free, total, dead, tip, onClick) => {
        const td = h('td', 'ga-c ' + (dead ? 'dead' : free < 0 ? 'clash' : free === 0 ? 'none' : free < total ? 'part' : 'full'), dead ? '–' : String(free));
        td.title = tip; if (onClick) td.onclick = onClick; return td;
      };
      if (kits().length && !state.q && !state.kind) {
        const gh = h('tr', 'gr-group'); const td = h('td'); td.colSpan = days.length + 1; td.textContent = '🧰 ' + t('gv_kits'); gh.appendChild(td); tb.appendChild(gh);
        kits().forEach((k) => {
          const tr = h('tr', 'ga-kit'); const nm = h('td', 'ga-name'); nm.append(h('b', '', k.name), h('small', '', t('kt_n_items', { n: kitParts(k).length }))); tr.appendChild(nm);
          days.forEach((d) => { const f = kitFree(k, d); const short = kitParts(k).filter((x) => freeOn(x.g, d) < x.units).map((x) => x.g.name); tr.appendChild(cell(f, Math.max(1, f), false, `${k.name} · ${fmtDay(d)}\n${t('ga_kits_free', { n: f })}${short.length ? '\n' + t('ga_short') + ' ' + short.join(', ') : ''}`, () => bookDialog({ kit: k.id, date: d }))); });
          tb.appendChild(tr);
        });
      }
      byKind(filtered(items())).forEach(([k, rows]) => {
        const gh = h('tr', 'gr-group'); const td = h('td'); td.colSpan = days.length + 1; td.textContent = ICON[k] + ' ' + t('gk_' + k); gh.appendChild(td); tb.appendChild(gh);
        rows.forEach((g) => {
          const tr = h('tr'); const nm = h('td', 'ga-name'); nm.append(h('b', '', g.name), h('small', '', '×' + qtyOf(g))); nm.onclick = () => edit(g); tr.appendChild(nm);
          days.forEach((d) => { const f = freeOn(g, d); const uses = usesOn(g, d); tr.appendChild(cell(f, qtyOf(g), g.condition === 'out', `${g.name} · ${fmtDay(d)}\n${g.condition === 'out' ? t('gc_out') : t('gear_n_free', { n: f, of: qtyOf(g) })}${uses.length ? '\n' + uses.join('\n') : ''}`, () => bookDialog({ gear: g.id, date: d }))); });
          tb.appendChild(tr);
        });
      });
      wrap.appendChild(table); body.appendChild(wrap);
      body.appendChild(h('p', 'muted small', t('ga_hint')));
    }

    // ---------- Consumables ----------
    function drawCons() {
      if (!cons().length) {
        const e = emptyBox('🧻', t('cs_empty_title'), t('cs_empty_body'), [['+ ' + t('cs_add'), () => edit(null, true)], ['⎘ ' + t('gear_paste'), pasteDialog, true]]);
        const ideas = h('div', 'gr-chips gc-ideas'); ideas.appendChild(h('span', 'muted small', t('cs_ideas')));
        CONS_IDEAS.forEach(([k, kind, u]) => { const b = h('button', 'gr-chip', '+ ' + t(k)); b.type = 'button'; b.onclick = () => edit(null, true, { name: t(k), kind, unit: t(u) }); ideas.appendChild(b); });
        e.appendChild(ideas); body.appendChild(e); return;
      }
      const list = filtered(cons());
      if (!list.length) { body.appendChild(h('p', 'muted', t('gear_none_match'))); return; }
      const table = h('table', 'gr-t');
      table.innerHTML = `<thead><tr><th>${t('pl_gear_name')}</th><th class="n">${t('cs_on_hand')}</th><th class="n">${t('cs_min')}</th><th>${t('cs_level')}</th><th class="n">${t('cs_cost')}</th><th class="n">${t('gear_value')}</th><th>${t('gear_location')}</th><th></th></tr></thead>`;
      const tb = h('tbody'); table.appendChild(tb);
      list.sort((a, b) => isLow(b) - isLow(a) || a.name.localeCompare(b.name)).forEach((g) => {
        const tr = h('tr', 'gr-row');
        const name = h('td', 'gr-name'); name.append(h('b', '', `${ICON[g.kind] || ''} ${g.name}`)); if (g.supplier) name.append(h('small', '', g.supplier));
        const stock = Number(g.stock) || 0;
        const lvl = h('td'); lvl.append(h('span', 'gr-pill ' + (isEmpty(g) ? 'bad' : isLow(g) ? 'some' : 'ok'), t(isEmpty(g) ? 'cs_none_left' : isLow(g) ? 'cs_low' : 'cs_ok_level')));
        if (num(g.min)) { const bar = h('span', 'gc-bar' + (isLow(g) ? ' low' : '')); const fill = h('i'); fill.style.width = Math.max(0, Math.min(100, stock / (num(g.min) * 2) * 100)) + '%'; bar.appendChild(fill); lvl.appendChild(bar); }
        const tools = h('td', 'gr-tools');
        tools.append(iconBtn('−', t('cs_use'), () => moveDialog(g, -1), 'gc-btn'), iconBtn('+', t('cs_restock'), () => moveDialog(g, 1), 'gc-btn'), iconBtn('✎', t('cs_edit'), () => edit(g)));
        tr.append(name, h('td', 'n gc-stock', `${fmtNum(stock)} ${g.unit || ''}`), h('td', 'n', num(g.min) ? fmtNum(num(g.min)) : '–'), lvl, h('td', 'n', num(g.cost) ? money(num(g.cost)) : '–'), h('td', 'n', num(g.cost) && stock > 0 ? money(num(g.cost) * stock) : '–'), h('td', 'gr-loc', g.location || ''), tools);
        tr.onclick = () => edit(g);
        tb.appendChild(tr);
      });
      body.appendChild(table);
      const recent = stockLog().filter((l) => gearOf(l.gear)).slice(-20).reverse();
      if (recent.length) {
        const box = h('section', 'ov-card go-hist'); box.appendChild(h('div', 'ov-card-head')).appendChild(h('h2', '', t('cs_activity')));
        recent.forEach((l) => { const g = gearOf(l.gear); box.appendChild(h('div', 'go-hrow' + (l.change < 0 ? ' used' : ' in'), `${fmtDay(l.date)} · ${g.name} · ${l.change > 0 ? '+' : '−'}${fmtNum(Math.abs(l.change))} ${g.unit || ''}${l.target ? ' · ' + tgLabel(l.target) : ''}${l.note ? ' · ' + l.note : ''}`)); });
        body.appendChild(box);
      }
    }
    function moveDialog(g, dir) {
      const f = h('div', 'form');
      const row = h('div', 'gr-grid');
      const al = h('label'); const amt = h('input'); amt.type = 'number'; amt.min = 0; amt.step = 'any'; amt.value = 1; al.append(h('span', '', t(dir < 0 ? 'cs_amount_used' : 'cs_amount_in') + (g.unit ? ` (${g.unit})` : '')), amt);
      const dl = h('label'); const date = h('input'); date.type = 'date'; date.value = today; dl.append(h('span', '', t('cs_date')), date);
      row.append(al, dl); f.appendChild(row);
      let tsel = null, cost = null;
      if (dir < 0) { const l = h('label'); tsel = targetSelect(''); l.append(h('span', '', t('cs_for')), tsel); f.appendChild(l); }
      else { const l = h('label'); cost = h('input'); cost.type = 'number'; cost.min = 0; cost.step = 'any'; cost.value = num(g.cost) || ''; l.append(h('span', '', t('cs_cost_each')), cost); f.appendChild(l); }
      const nl = h('label'); const note = h('input'); note.maxLength = 120; note.placeholder = t(dir < 0 ? 'cs_note_used_ph' : 'cs_note_in_ph'); nl.append(h('span', '', t('gear_notes')), note); f.appendChild(nl);
      f.appendChild(h('p', 'muted small', t('cs_now', { n: fmtNum(Number(g.stock) || 0), u: g.unit || '' })));
      App.dialog(t(dir < 0 ? 'cs_use_t' : 'cs_restock_t', { t: g.name }), f, t('save'), () => {
        const n = num(amt.value); if (!n) { amt.focus(); throw Object.assign(new Error('amount'), { code: 'gear_amount' }); }
        g.stock = Math.round(((Number(g.stock) || 0) + dir * n) * 100) / 100;
        if (cost && num(cost.value)) g.cost = num(cost.value);
        stockLog().push({ id: Production.newId(), gear: g.id, date: date.value || today, change: dir * n, target: tsel ? tsel.value : '', note: note.value.trim() });
        if (stockLog().length > 2000) P().stockLog = stockLog().slice(-2000);
        changed();
        if (dir < 0 && isLow(g)) Production.toast(t(isEmpty(g) ? 'cs_toast_out' : 'cs_toast_low', { t: g.name }));
      });
      setTimeout(() => { amt.focus(); amt.select(); }, 30);
    }

    // ---------- Kits ----------
    function drawKits() {
      if (!kits().length) { body.appendChild(emptyBox('🧰', t('kt_empty_title'), t('kt_empty_body'), items().length ? [['+ ' + t('kt_add'), () => kitDialog()]] : [['+ ' + t('pl_gear_add'), () => edit()]])); return; }
      const grid = h('div', 'go-grid');
      kits().forEach((k) => {
        const card = h('section', 'ov-card gk-card');
        const hd = h('div', 'ov-card-head'); hd.appendChild(h('h2', '', '🧰 ' + k.name)); hd.appendChild(iconBtn('✎', t('kt_edit'), () => kitDialog(k))); card.appendChild(hd);
        const free = kitFree(k, today);
        card.appendChild(h('span', 'gr-pill ' + (free ? 'ok' : 'bad'), free ? t('kt_ready', { n: free }) : t('kt_not_ready')));
        const ul = h('div', 'gk-items');
        kitParts(k).forEach(({ g, units }) => { const f = freeOn(g, today); const r = h('div', 'gk-item' + (f < units ? ' short' : '')); r.append(h('span', '', `${ICON[g.kind] || ''} ${g.name}${units > 1 ? ' ×' + units : ''}`), h('small', '', f < units ? t('kt_short_n', { n: Math.max(0, f), of: units }) : '✓')); ul.appendChild(r); });
        if (!kitParts(k).length) ul.appendChild(h('p', 'muted small', t('kt_no_items')));
        card.appendChild(ul);
        if (k.notes) card.appendChild(h('p', 'muted small', k.notes));
        const row = h('div', 'rq-actions');
        const b1 = h('button', 'btn small', '↗ ' + t('kt_checkout')); b1.type = 'button'; b1.onclick = () => checkoutDialog({ kit: k.id });
        const b2 = h('button', 'btn ghost small', '▤ ' + t('kt_book')); b2.type = 'button'; b2.onclick = () => bookDialog({ kit: k.id });
        row.append(b1, b2); card.appendChild(row);
        grid.appendChild(card);
      });
      body.appendChild(grid);
    }
    function kitDialog(k) {
      if (!items().length) { Production.toast(t('gear_empty_title')); return edit(); }
      const isNew = !k;
      const x = k ? { ...k, items: (k.items || []).map((i) => ({ ...i })) } : { id: Production.newId(), name: '', notes: '', items: [] };
      const f = h('div', 'form');
      const nl = h('label'); const name = h('input'); name.maxLength = 60; name.placeholder = t('kt_name_ph'); name.value = x.name; nl.append(h('span', '', t('kt_name')), name); f.appendChild(nl);
      f.appendChild(h('b', 'small', t('kt_pick')));
      const list = h('div', 'gk-pick');
      byKind(items()).forEach(([kind, rows]) => {
        list.appendChild(h('div', 'gk-pick-h', ICON[kind] + ' ' + t('gk_' + kind)));
        rows.forEach((g) => {
          const cur = x.items.find((i) => i.gear === g.id);
          const r = h('label', 'gk-pick-r'); const cb = h('input'); cb.type = 'checkbox'; cb.checked = !!cur;
          const u = h('input', 'gk-u'); u.type = 'number'; u.min = 1; u.max = qtyOf(g); u.value = cur ? cur.units : 1; u.disabled = !cur;
          cb.onchange = () => { u.disabled = !cb.checked; };
          r.append(cb, h('span', '', g.name), h('small', 'muted', '/ ' + qtyOf(g)), u); r.dataset.g = g.id;
          list.appendChild(r);
        });
      });
      f.appendChild(list);
      const notesL = h('label'); const notes = h('input'); notes.maxLength = 200; notes.placeholder = t('kt_notes_ph'); notes.value = x.notes || ''; notesL.append(h('span', '', t('gear_notes')), notes); f.appendChild(notesL);
      const close = App.dialog(t(isNew ? 'kt_new' : 'kt_edit'), f, t('save'), () => {
        if (!name.value.trim()) { name.focus(); throw Object.assign(new Error('name'), { code: 'gear_name' }); }
        x.name = name.value.trim(); x.notes = notes.value.trim();
        x.items = [...list.querySelectorAll('.gk-pick-r')].filter((r) => r.querySelector('input[type=checkbox]').checked).map((r) => ({ gear: r.dataset.g, units: Math.max(1, Math.round(Number(r.querySelector('.gk-u').value) || 1)) }));
        const i = kits().findIndex((y) => y.id === x.id); if (i >= 0) kits()[i] = x; else kits().push(x);
        changed();
      });
      if (!isNew) {
        const del = h('button', 'btn ghost danger-text', t('delete')); del.type = 'button';
        del.onclick = () => { P().kits = kits().filter((y) => y.id !== k.id); close(); changed(); Production.toast(t('kt_deleted', { t: k.name })); };
        close.el.querySelector('.modal-actions').prepend(del);
      }
      close.el.classList.add('wide');
      setTimeout(() => name.focus(), 30);
    }

    // ---------- Check out / check in ----------
    // opts: { gear } or { kit } or {} (choose)
    function checkoutDialog(opts) {
      if (!items().length) { Production.toast(t('gear_empty_title')); return edit(); }
      const f = h('div', 'form');
      const pick = pickSelect(opts);
      const pl = h('label'); pl.append(h('span', '', t('go_what')), pick); f.appendChild(pl);
      const ul = h('label'); const units = h('input'); units.type = 'number'; units.min = 1; units.value = 1; ul.append(h('span', '', t('pl_gear_units')), units);
      const who = h('label'); const person = h('input'); person.maxLength = 60; person.placeholder = t('go_who_ph'); person.setAttribute('list', 'go-people');
      const dlist = h('datalist'); dlist.id = 'go-people'; people().forEach((n) => { const o = h('option'); o.value = n; dlist.appendChild(o); });
      who.append(h('span', '', t('go_who')), person, dlist);
      const row1 = h('div', 'gr-grid'); row1.append(who, ul); f.appendChild(row1);
      const tl = h('label'); const tsel = targetSelect(''); tl.append(h('span', '', t('cs_for')), tsel); f.appendChild(tl);
      const row2 = h('div', 'gr-grid');
      const ol = h('label'); const out = h('input'); out.type = 'date'; out.value = today; ol.append(h('span', '', t('go_out_date')), out);
      const dl = h('label'); const due = h('input'); due.type = 'date'; due.value = addDays(today, 1); dl.append(h('span', '', t('go_due_date')), due);
      row2.append(ol, dl); f.appendChild(row2);
      const nl = h('label'); const note = h('input'); note.maxLength = 120; note.placeholder = t('go_note_ph'); nl.append(h('span', '', t('gear_notes')), note); f.appendChild(nl);
      const info = h('div', 'go-info'); f.appendChild(info);
      let touched = false; tsel.addEventListener('change', () => { touched = true; });
      const sync = () => {
        info.innerHTML = '';
        const v = pick.value, day = out.value || today;
        if (v.startsWith('k:')) {
          ul.hidden = true;
          const k = kits().find((y) => y.id === v.slice(2));
          kitParts(k).forEach(({ g, units: u }) => { const fr = freeOn(g, day); info.appendChild(h('div', 'gk-item' + (fr < u ? ' short' : ''), `${g.name}${u > 1 ? ' ×' + u : ''} — ${fr < u ? t('kt_short_n', { n: Math.max(0, fr), of: u }) : '✓'}`)); });
        } else {
          const g = gearOf(v.slice(2)); ul.hidden = qtyOf(g) < 2; units.max = qtyOf(g);
          const fr = freeOn(g, day);
          if (g.condition && g.condition !== 'ok') info.appendChild(h('p', 'warn-text small', '⚠ ' + t('gc_' + g.condition)));
          info.appendChild(h('p', 'small ' + (fr < (Number(units.value) || 1) ? 'warn-text' : 'muted'), fr < (Number(units.value) || 1) ? '⚠ ' + t('go_not_free', { n: Math.max(0, fr) }) : t('gear_n_free', { n: fr, of: qtyOf(g) })));
          // Suggest the project it is booked for that day
          if (!touched) { const b = bookingsOf(g.id).find((x) => x.start <= day && x.end >= day && x.tg); tsel.value = b ? b.tg : ''; }
        }
      };
      pick.onchange = sync; units.oninput = sync; out.onchange = () => { if (due.value < out.value) due.value = out.value; sync(); };
      sync();
      App.dialog(t('go_checkout'), f, '↗ ' + t('go_checkout'), () => {
        if (!person.value.trim()) { person.focus(); throw Object.assign(new Error('who'), { code: 'gear_who' }); }
        const base = { person: person.value.trim().slice(0, 60), target: tsel.value, out: out.value || today, due: due.value && due.value >= (out.value || today) ? due.value : '', back: null, note: note.value.trim() };
        const v = pick.value;
        if (v.startsWith('k:')) {
          const k = kits().find((y) => y.id === v.slice(2)); const batch = Production.newId();
          kitParts(k).forEach(({ g, units: u }) => checkouts().push({ id: Production.newId(), gear: g.id, units: u, kit: k.id, batch, ...base }));
        } else {
          const g = gearOf(v.slice(2));
          checkouts().push({ id: Production.newId(), gear: g.id, units: Math.max(1, Math.min(qtyOf(g), Math.round(Number(units.value) || 1))), ...base });
        }
        changed();
        Production.toast(t('go_done', { n: base.person }));
      });
      setTimeout(() => person.focus(), 30);
    }
    function checkinDialog(list) {
      const f = h('div', 'form');
      f.appendChild(h('p', '', list.length === 1 ? t('go_checkin_q', { t: (gearOf(list[0].gear) || {}).name, n: list[0].person }) : t('go_checkin_many', { n: list.length, p: list[0].person })));
      const row = h('div', 'gr-grid');
      const dl = h('label'); const back = h('input'); back.type = 'date'; back.value = today; dl.append(h('span', '', t('go_back_date')), back);
      const cl = h('label'); const cond = h('select'); [['', 'go_cond_same'], ...CONDITIONS.map((c) => [c, 'gc_' + c])].forEach(([v, k]) => { const o = h('option', '', t(k)); o.value = v; cond.appendChild(o); }); cl.append(h('span', '', t('go_cond_back')), cond);
      row.append(dl, cl); f.appendChild(row);
      const nl = h('label'); const note = h('input'); note.maxLength = 160; note.placeholder = t('go_back_note_ph'); nl.append(h('span', '', t('gear_notes')), note); f.appendChild(nl);
      App.dialog(t('go_checkin'), f, '↙ ' + t('go_checkin'), () => {
        list.forEach((c) => {
          c.back = back.value || today;
          if (note.value.trim()) c.note = [c.note, note.value.trim()].filter(Boolean).join(' · ');
          const g = gearOf(c.gear);
          if (g && cond.value) { g.condition = cond.value; if (note.value.trim() && cond.value !== 'ok') g.notes = [g.notes, `${c.back}: ${note.value.trim()}`].filter(Boolean).join('\n'); }
        });
        changed();
        Production.toast(t(list.length === 1 ? 'go_back_done1' : 'go_back_done', { n: list.length }));
      });
    }

    // ---------- Book (writes planner bookings) ----------
    function bookDialog(opts) {
      if (!items().length) { Production.toast(t('gear_empty_title')); return edit(); }
      const f = h('div', 'form');
      const pick = pickSelect(opts);
      const pl = h('label'); pl.append(h('span', '', t('go_what')), pick); f.appendChild(pl);
      const tl = h('label'); const tsel = targetSelect(''); tl.append(h('span', '', t('pl_project_job')), tsel); f.appendChild(tl);
      const row = h('div', 'gr-grid');
      const sl = h('label'); const stat = h('select'); ['pencil', 'pencil2', 'confirmed'].forEach((k) => { const o = h('option', '', t('st_' + k)); o.value = k; stat.appendChild(o); }); stat.value = 'confirmed'; sl.append(h('span', '', t('pl_status')), stat);
      const ul = h('label'); const units = h('input'); units.type = 'number'; units.min = 1; units.value = 1; ul.append(h('span', '', t('pl_gear_units')), units);
      row.append(sl, ul); f.appendChild(row);
      const row2 = h('div', 'gr-grid');
      const a = h('label'); const sd = h('input'); sd.type = 'date'; sd.value = opts.date || today; a.append(h('span', '', t('pl_start')), sd);
      const b = h('label'); const ed = h('input'); ed.type = 'date'; ed.value = opts.date || today; b.append(h('span', '', t('pl_end')), ed);
      row2.append(a, b); f.appendChild(row2);
      const nl = h('label'); const note = h('input'); note.maxLength = 120; nl.append(h('span', '', t('pl_gear_note')), note); f.appendChild(nl);
      const info = h('div', 'go-info'); f.appendChild(info);
      const sync = () => {
        info.innerHTML = '';
        const v = pick.value, days = []; for (let d = sd.value; d && d <= (ed.value || sd.value) && days.length < 60; d = addDays(d, 1)) days.push(d);
        if (!days.length) return;
        const parts = v.startsWith('k:') ? kitParts(kits().find((y) => y.id === v.slice(2))) : [{ g: gearOf(v.slice(2)), units: Number(units.value) || 1 }];
        ul.hidden = v.startsWith('k:') || !parts[0] || qtyOf(parts[0].g) < 2;
        parts.forEach(({ g, units: u }) => { const worst = Math.min(...days.map((d) => freeOn(g, d))); if (worst < u) info.appendChild(h('p', 'warn-text small', '⚠ ' + t('gb_clash', { t: g.name, n: Math.max(0, worst) }))); });
        if (!info.childNodes.length) info.appendChild(h('p', 'muted small', '✓ ' + t('gb_ok')));
      };
      pick.onchange = sync; units.oninput = sync; sd.onchange = () => { if (ed.value < sd.value) ed.value = sd.value; sync(); }; ed.onchange = sync;
      sync();
      App.dialog(t('gb_book'), f, t('save'), () => {
        const tg = tsel.value, v = pick.value, start = sd.value || today, end = ed.value && ed.value >= start ? ed.value : start;
        const base = { person: '', kind: 'gear', project: tg.startsWith('p:') ? tg.slice(2) : '', job: tg.startsWith('j:') ? tg.slice(2) : '', status: stat.value, statusAt: new Date().toISOString(), start, end, note: note.value.trim() };
        if (!P().bookings) P().bookings = [];
        if (v.startsWith('k:')) { const k = kits().find((y) => y.id === v.slice(2)); const batch = Production.newId(); kitParts(k).forEach(({ g, units: u }) => P().bookings.push({ id: Production.newId(), gear: g.id, units: u, kit: k.id, batch, ...base, note: base.note || k.name })); }
        else { const g = gearOf(v.slice(2)); P().bookings.push({ id: Production.newId(), gear: g.id, units: Math.max(1, Math.min(qtyOf(g), Math.round(Number(units.value) || 1))), ...base }); }
        changed();
        Production.toast(t('gb_done'));
      });
    }

    // ---------- Add / edit (items and consumables) ----------
    function edit(g, consumable, preset) {
      const isNew = !g;
      const asCons = g ? isCons(g) : !!consumable;
      const x = g ? { ...g } : asCons
        ? { id: Production.newId(), type: 'consumable', name: '', kind: 'grip', stock: '', min: '', unit: '', cost: '', location: '', supplier: '', notes: '', ...(preset || {}) }
        : { id: Production.newId(), name: '', kind: state.kind || 'camera', qty: 1, rate: '', value: '', serial: '', location: '', condition: 'ok', source: 'own', supplier: '', notes: '' };
      const f = h('div', 'form gr-edit');
      const field = (key, label, type, ph) => { const l = h('label'); const i = h(type === 'area' ? 'textarea' : 'input'); if (type && type !== 'area') i.type = type; if (type === 'number') { i.min = 0; i.step = 'any'; } if (type === 'area') i.rows = 3; i.placeholder = ph || ''; i.value = x[key] == null ? '' : x[key]; i.oninput = () => { x[key] = i.value; }; l.append(h('span', '', label), i); return l; };
      const sel = (key, label, opts) => { const l = h('label'); const s = h('select'); opts.forEach(([v, txt]) => { const o = h('option', '', txt); o.value = v; s.appendChild(o); }); s.value = x[key]; s.onchange = () => { x[key] = s.value; sync(); }; l.append(h('span', '', label), s); return l; };
      const grid = (...els) => { const d = h('div', 'gr-grid'); d.append(...els); return d; };
      const nameF = field('name', t('pl_gear_name'), null, asCons ? t('gi_gaffer') : 'Sony FX3'); nameF.querySelector('input').maxLength = 80;
      const kindF = sel('kind', t('pl_gear_kind'), KINDS.map((k) => [k, ICON[k] + ' ' + t('gk_' + k)]));
      const locF = field('location', t('gear_location'), null, t('gear_location_ph'));
      const notesF = field('notes', t('gear_notes'), 'area', t('gear_notes_ph'));
      let supF = null; const sync = () => { if (supF && !asCons) supF.hidden = x.source !== 'hired'; };
      if (asCons) {
        supF = field('supplier', t('cs_supplier'), null, t('gear_supplier_ph'));
        f.append(grid(nameF, kindF), grid(field('stock', t('cs_on_hand'), 'number', '0'), field('unit', t('cs_unit'), null, t('cs_unit_ph')), field('min', t('cs_min_full'), 'number', '0')), grid(field('cost', t('cs_cost_each'), 'number', '0'), locF, supF), notesF);
        f.appendChild(h('p', 'muted small', t('cs_hint')));
      } else {
        const qtyF = field('qty', t('pl_gear_qty'), 'number', '1'); qtyF.querySelector('input').min = 1; qtyF.querySelector('input').step = 1;
        supF = field('supplier', t('gear_supplier'), null, t('gear_supplier_ph'));
        f.append(grid(nameF, kindF), grid(qtyF, field('rate', t('pl_gear_rate'), 'number', '0'), field('value', t('gear_value_each'), 'number', '0')), grid(field('serial', t('gear_serial'), null, 'SN 123456'), locF),
          grid(sel('condition', t('gear_condition'), CONDITIONS.map((c) => [c, t('gc_' + c)])), sel('source', t('gear_source'), [['own', t('gear_own')], ['hired', t('gear_hired')]]), supF), notesF);
        f.appendChild(h('p', 'muted small', t('gear_name_hint')));
      }
      sync();
      let close = null;
      if (!isNew && !asCons) {
        const box = h('div', 'gr-coming');
        const outs = openOuts(g.id);
        if (outs.length) { box.appendChild(h('b', 'small', t('go_out_now'))); outs.forEach((c) => box.appendChild(h('div', 'gr-crow' + (isLate(c) ? ' late' : ''), `↗ ${c.person}${c.units > 1 ? ' ×' + c.units : ''}${c.target ? ' · ' + tgLabel(c.target) : ''}${c.due ? ' · ' + (isLate(c) ? lateBy(dayDiff(c.due, today)) : t('go_due', { d: fmtDay(c.due) })) : ''}`))); }
        const coming = bookingsOf(g.id).filter((u) => u.end >= today).slice(0, 6);
        box.appendChild(h('b', 'small', t('gear_coming')));
        if (!coming.length) box.appendChild(h('p', 'muted small', t('gear_coming_none')));
        coming.forEach((u) => box.appendChild(h('div', 'gr-crow', `${fmtDay(u.start)}${u.end !== u.start ? ' → ' + fmtDay(u.end) : ''} · ${u.label}${u.units > 1 ? ' · ×' + u.units : ''}${u.auto ? ' · ' + t('gear_auto') : u.status && u.status !== 'confirmed' ? ' · ' + t('st_' + u.status) : ''}`)));
        const hist = checkouts().filter((c) => c.gear === g.id && c.back).sort((a, b) => b.back.localeCompare(a.back)).slice(0, 8);
        if (hist.length) { box.appendChild(h('b', 'small', t('go_history'))); hist.forEach((c) => box.appendChild(h('div', 'gr-crow muted', `${fmtDay(c.out)} → ${fmtDay(c.back)} · ${c.person}${c.target ? ' · ' + tgLabel(c.target) : ''}${c.note ? ' · ' + c.note : ''}`))); }
        const btns = h('div', 'rq-actions');
        const b1 = h('button', 'btn ghost small', '↗ ' + t('go_checkout')); b1.type = 'button'; b1.onclick = () => { close(); checkoutDialog({ gear: g.id }); };
        const b2 = h('button', 'btn ghost small', '▤ ' + t('gb_book')); b2.type = 'button'; b2.onclick = () => { close(); bookDialog({ gear: g.id }); };
        btns.append(b1, b2); box.appendChild(btns); f.appendChild(box);
      }
      close = App.dialog(isNew ? t(asCons ? 'cs_new' : 'gear_new') : t(asCons ? 'cs_edit' : 'gear_edit'), f, t('save'), () => {
        if (!String(x.name || '').trim()) { nameF.querySelector('input').focus(); throw Object.assign(new Error('name'), { code: 'gear_name' }); }
        const common = { name: String(x.name).trim().slice(0, 80), kind: KINDS.includes(x.kind) ? x.kind : 'other', location: String(x.location || '').trim().slice(0, 80), supplier: String(x.supplier || '').trim().slice(0, 80), notes: String(x.notes || '').slice(0, 1000) };
        const clean = asCons
          ? { ...x, ...common, type: 'consumable', stock: Math.round((Number(String(x.stock).replace(',', '.')) || 0) * 100) / 100, min: num(x.min) || '', unit: String(x.unit || '').trim().slice(0, 20), cost: num(x.cost) || '' }
          : { ...x, ...common, qty: qtyOf(x), rate: num(x.rate) || '', value: num(x.value) || '', serial: String(x.serial || '').trim().slice(0, 60), condition: CONDITIONS.includes(x.condition) ? x.condition : 'ok', source: x.source === 'hired' ? 'hired' : 'own', supplier: x.source === 'hired' ? common.supplier : '' };
        const list = gear(); const i = list.findIndex((y) => y.id === clean.id);
        if (i >= 0) list[i] = clean; else list.push(clean);
        changed();
      });
      if (!isNew) {
        const del = h('button', 'btn ghost danger-text', t('delete')); del.type = 'button';
        del.onclick = () => {
          const n = (P().bookings || []).filter((b) => b.gear === g.id).length;
          close();
          App.dialog(t('delete'), h('p', '', t(n ? 'gear_delete_bookings' : 'gear_delete_confirm', { t: g.name, n })), t('delete'), () => {
            P().gear = gear().filter((y) => y.id !== g.id);
            P().bookings = (P().bookings || []).filter((b) => b.gear !== g.id);
            P().checkouts = checkouts().filter((c) => c.gear !== g.id);
            P().stockLog = stockLog().filter((l) => l.gear !== g.id);
            kits().forEach((k) => { k.items = (k.items || []).filter((i) => i.gear !== g.id); });
            changed();
          }, true);
        };
        close.el.querySelector('.modal-actions').prepend(del);
      }
      close.el.classList.add('wide');
      setTimeout(() => nameF.querySelector('input').focus(), 30);
    }

    // ---------- Paste a list (items, or consumables on that tab) ----------
    function pasteDialog() {
      const asCons = state.view === 'cons';
      const f = h('div', 'form');
      f.appendChild(h('p', 'muted small', t(asCons ? 'cs_paste_hint' : 'gear_paste_hint')));
      const ta = h('textarea', 'gr-paste'); ta.rows = 9; ta.placeholder = asCons ? 'Gaffer tape\t12\t4\t95\nAA batteries\t40\t20\t12' : 'Sony FX3\t2\t1500\t45000\nAputure 600d\t1\t900\nRode NTG5\t2';
      const prev = h('p', 'muted small');
      f.append(ta, prev);
      const parseList = () => ta.value.split(/\r?\n/).map((line) => line.split(/\t|;|,(?=\s*\d|\s*$)/).map((c) => c.trim())).filter((c) => c[0] && !/^(item|naam|name)$/i.test(c[0]))
        .map(([name, a, b, c, d]) => (asCons
          ? { id: Production.newId(), type: 'consumable', name: name.slice(0, 80), kind: guessKind(name), stock: Math.round((Number(String(a || '').replace(',', '.')) || 0) * 100) / 100, min: num(b) || '', unit: '', cost: num(c) || '', location: '', supplier: '', notes: '' }
          : { id: Production.newId(), name: name.slice(0, 80), kind: guessKind(name), qty: Math.max(1, Math.round(num(a) || 1)), rate: num(b) || '', value: num(c) || '', serial: (d || '').slice(0, 60), location: '', condition: 'ok', source: 'own', supplier: '', notes: '' }));
      ta.oninput = () => { const n = parseList().length; prev.textContent = n ? t(n === 1 ? 'gear_paste_found1' : 'gear_paste_found', { n }) : ''; };
      const close = App.dialog(t('gear_paste'), f, t('gear_paste_add'), () => {
        const list = parseList(); if (!list.length) return;
        const have = new Set(gear().map((g) => g.name.trim().toLowerCase()));
        let added = 0;
        list.forEach((it) => { if (!have.has(it.name.toLowerCase())) { gear().push(it); have.add(it.name.toLowerCase()); added++; } }); // skip what is already listed
        changed();
        Production.toast(t(added === 1 ? 'gear_paste_n1' : 'gear_paste_n', { n: added }) + (list.length > added ? ' · ' + t('gear_paste_skip', { n: list.length - added }) : ''));
      });
      close.el.classList.add('wide');
      setTimeout(() => ta.focus(), 30);
    }

    // ---------- Excel and print ----------
    function exportExcel() {
      if (!gear().length) return Production.toast(t('gear_empty_title'));
      const sorted = (list) => byKind(list).flatMap(([, rows]) => rows);
      const sheets = [{ name: t('gv_stock'), rows: [[t('pl_gear_name'), t('pl_gear_kind'), t('pl_gear_qty'), t('gear_rate'), t('gear_value_each'), t('gear_serial'), t('gear_location'), t('gear_condition'), t('gear_source'), t('gear_supplier'), t('gear_notes')],
        ...sorted(items()).map((g) => [g.name, t('gk_' + g.kind), qtyOf(g), num(g.rate) || '', num(g.value) || '', g.serial || '', g.location || '', t('gc_' + (g.condition || 'ok')), t(g.source === 'hired' ? 'gear_hired' : 'gear_own'), g.supplier || '', g.notes || ''])],
      widths: [30, 14, 8, 14, 14, 18, 20, 16, 10, 20, 40], money: [3, 4] }];
      const known = checkouts().filter((c) => gearOf(c.gear));
      if (known.length) sheets.push({ name: t('go_sheet'), rows: [[t('pl_gear_name'), t('pl_gear_units'), t('go_who'), t('cs_for'), t('go_out_date'), t('go_due_date'), t('go_back_date'), t('gear_notes')],
        ...[...known.filter((c) => !c.back), ...known.filter((c) => c.back)].map((c) => [gearOf(c.gear).name, c.units || 1, c.person, tgLabel(c.target), c.out, c.due || '', c.back || (isLate(c) ? lateBy(dayDiff(c.due, today)) : ''), c.note || ''])], widths: [30, 8, 20, 26, 12, 12, 14, 40] });
      if (cons().length) sheets.push({ name: t('gv_cons'), rows: [[t('pl_gear_name'), t('cs_on_hand'), t('cs_unit'), t('cs_min'), t('cs_cost'), t('gear_value'), t('gear_location'), t('cs_supplier')],
        ...sorted(cons()).map((g) => [g.name, Number(g.stock) || 0, g.unit || '', num(g.min) || '', num(g.cost) || '', num(g.cost) * Math.max(0, Number(g.stock) || 0) || '', g.location || '', g.supplier || ''])], widths: [30, 10, 10, 10, 12, 14, 20, 24], money: [4, 5] });
      const logs = stockLog().filter((l) => gearOf(l.gear));
      if (logs.length) sheets.push({ name: t('cs_activity'), rows: [[t('cs_date'), t('pl_gear_name'), t('cs_change'), t('cs_for'), t('gear_notes')], ...logs.map((l) => [l.date, gearOf(l.gear).name, l.change, tgLabel(l.target), l.note || ''])], widths: [12, 30, 10, 26, 40] });
      if (kits().length) sheets.push({ name: t('gv_kits'), rows: [[t('kt_name'), t('pl_gear_name'), t('pl_gear_units')], ...kits().flatMap((k) => kitParts(k).map((x, i) => [i ? '' : k.name, x.g.name, x.units]))], widths: [24, 30, 8] });
      Xlsx.download('draaiboek-gear.xlsx', sheets);
    }
    function printView() {
      const view = body.cloneNode(true);
      view.querySelectorAll('button, .gr-seg, .ga-bar, .gr-tools, .rq-actions, input, select').forEach((e) => e.remove());
      const box = h('div'); box.append(h('h1', '', `${t('gear_title')} · ${t('gv_' + state.view)}`), h('p', '', new Date().toLocaleDateString(loc(), { day: 'numeric', month: 'long', year: 'numeric' })), view);
      Production.printNode(box, '.print-generic{font:11px Inter,Arial,sans-serif}.print-generic table{width:100%;border-collapse:collapse}.print-generic th,.print-generic td{border-bottom:1px solid #ccc;padding:3px 5px;text-align:left}.print-generic h1{font:700 18px Inter,Arial,sans-serif;margin:0}.print-generic h2{font-size:13px;margin:10px 0 4px}.print-generic small{display:block;color:#666}.print-generic .ga-c{text-align:center}.print-generic .clash,.print-generic .none{background:#fde2e2}.print-generic .part{background:#fff3cd}', t('gear_title'));
    }

    // ---------- Draw ----------
    function drawBody() {
      body.innerHTML = '';
      ({ stock: drawStock, out: drawOut, avail: drawAvail, cons: drawCons, kits: drawKits })[state.view]();
    }
    function draw() { buildAuto(); drawStats(); drawTabs(); drawFilters(); drawBody(); }

    add.onclick = () => (state.view === 'cons' ? edit(null, true) : state.view === 'kits' ? kitDialog() : edit());
    co.onclick = () => checkoutDialog({});
    paste.onclick = pasteDialog;
    xl.onclick = exportExcel;
    pr.onclick = printView;

    (async () => {
      try {
        const [pj] = await Promise.all([Store.planner().catch(() => []), saver.load(() => ({ bookings: [], jobs: [], team: [], gear: [], deadlines: [], paid: {}, zoom: 'days', view: 'people', snapshot: null }))]);
        projects = pj || [];
      } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error', Production.errText(e))); return; }
      if (!pane.isConnected) return;
      draw();
    })();

    return {
      relabel() { labels(); if (saver.data) draw(); },
      flush: () => saver.flush(),
      destroy() { saver.flush(); },
    };
  }

  window.Gear = { mount, KINDS, ICON };
})();
