// Draaiboek: expenses & profit (home tab #/money).
// Data (user doc 'expenses'): { expenses: [{ id, date, desc, supplier, category, amount (incl. VAT), vat (bool: amount includes 15% VAT),
//   target 'p:id'|'j:id'|'', paidBy ('' = company, else a person's name), reimbursed, receipt (user file), receiptName, notes }] }
// Profit per project: invoiced (excl. VAT) minus costs = expenses (excl. VAT) + crew & gear booked in the planner (confirmed, with a rate)
// + consumables used (Gear). Budget and quotes are shown alongside for comparison.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const CATS = ['crew', 'gear', 'transport', 'travel', 'catering', 'locations', 'art', 'wardrobe', 'post', 'office', 'marketing', 'other'];
  const ICON = { crew: '👥', gear: '🎥', transport: '🚐', travel: '✈', catering: '🍽', locations: '📍', art: '🎨', wardrobe: '👗', post: '🎞', office: '🗂', marketing: '📣', other: '📦' };
  const VAT = 15;
  const parse = (s) => new Date(s + 'T12:00:00');
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const loc = () => (I18N.lang === 'af' ? 'af-ZA' : 'en-ZA');
  const fmtDay = (s) => (s ? parse(s).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  const r2 = (n) => Math.round(n * 100) / 100;
  const rand = (n) => (window.Books ? Books.rand(n) : 'R ' + r2(n));
  const vatOf = (e) => (e.vat ? r2(num(e.amount) * VAT / (100 + VAT)) : 0);
  const exVat = (e) => r2(num(e.amount) - vatOf(e));

  function mount(pane) {
    pane.innerHTML = '';
    const root = h('div', 'dash ex');
    pane.appendChild(root);
    const today = iso(new Date());
    const state = { tab: 'expenses', month: today.slice(0, 7), cat: '', target: '', q: '' };
    try { const v = localStorage.getItem('draaiboek_ex_tab'); if (['expenses', 'profit', 'owed'].includes(v)) state.tab = v; } catch (e) { /* storage off */ }
    const status = h('span', 'se-status');
    const saver = Production.docSaver(null, 'expenses', status, () => draw());
    const list = () => saver.data.expenses || (saver.data.expenses = []);
    const changed = (redraw = true) => { saver.changed(); if (redraw) draw(); };
    let projects = [], plan = {}, books = {}, people = [];
    const projectOf = (id) => projects.find((p) => String(p.id) === String(id));
    const tgLabel = (tg) => { tg = String(tg || ''); if (tg.startsWith('p:')) return (projectOf(tg.slice(2)) || {}).title || '?'; if (tg.startsWith('j:')) return ((plan.jobs || []).find((j) => j.id === tg.slice(2)) || {}).name || '?'; return ''; };
    function targetSelect(value, none) {
      const s = h('select'); const o0 = h('option', '', none || t('ex_overhead')); o0.value = ''; s.appendChild(o0);
      if (projects.length) { const g = h('optgroup'); g.label = t('pl_dr_projects'); projects.forEach((p) => { const o = h('option', '', p.title); o.value = 'p:' + p.id; g.appendChild(o); }); s.appendChild(g); }
      if ((plan.jobs || []).length) { const g = h('optgroup'); g.label = t('pl_jobs'); plan.jobs.forEach((j) => { const o = h('option', '', j.name); o.value = 'j:' + j.id; g.appendChild(o); }); s.appendChild(g); }
      s.value = value || ''; if (s.selectedIndex < 0) s.value = ''; return s;
    }

    function head() {
      const hd = h('div', 'dash-head');
      const ht = h('div'); ht.append(h('h1', '', t('ex_title')), h('p', 'muted small gr-sub', t('ex_sub')));
      const acts = h('div', 'dash-actions');
      const xl = h('button', 'btn ghost small', '⇩ ' + t('gear_excel')); xl.onclick = exportExcel;
      const snap = h('button', 'btn ghost', '📷 ' + t('ex_snap')); snap.onclick = () => edit(null, true);
      const add = h('button', 'btn', '+ ' + t('ex_add')); add.onclick = () => edit();
      acts.append(status, xl, snap, add); hd.append(ht, acts); root.appendChild(hd);
      const month = today.slice(0, 7);
      const m = list().filter((e) => String(e.date).startsWith(month));
      const owed = list().filter((e) => e.paidBy && !e.reimbursed);
      const missing = list().filter((e) => !e.receipt && String(e.date) >= addDays(today, -90)).length;
      const stats = h('div', 'ov-stats gr-stats');
      const tile = (icon, big, label, cls, tab) => { const b = h('button', 'ov-stat' + (cls ? ' ' + cls : '')); b.type = 'button'; b.append(h('span', 'ov-si', icon), h('b', '', big), h('span', '', label)); b.onclick = () => { setTab(tab); }; return b; };
      stats.append(tile('💸', rand(m.reduce((a, e) => a + num(e.amount), 0)), t('ex_spent_month'), '', 'expenses'),
        tile('🧾', rand(m.reduce((a, e) => a + vatOf(e), 0)), t('ex_vat_month'), '', 'expenses'),
        tile('↩', rand(owed.reduce((a, e) => a + num(e.amount), 0)), t('ex_to_reimburse'), owed.length ? 'warn' : '', 'owed'),
        tile('📎', String(missing), t('ex_missing_receipts'), missing ? 'warn' : '', 'expenses'));
      root.appendChild(stats);
      const tabs = h('div', 'gr-views');
      [['expenses', 'ex_tab_expenses'], ['profit', 'ex_tab_profit'], ['owed', 'ex_tab_owed']].forEach(([v, k]) => { const b = h('button', 'gr-view' + (state.tab === v ? ' on' : ''), t(k)); b.type = 'button'; b.dataset.v = v; b.onclick = () => setTab(v); tabs.appendChild(b); });
      root.appendChild(tabs);
    }
    function setTab(v) { state.tab = v; try { localStorage.setItem('draaiboek_ex_tab', v); } catch (e) { /* storage off */ } draw(); }

    // ---------- Expenses list ----------
    function drawExpenses() {
      if (!list().length) {
        const e = h('div', 'empty gr-empty'); e.append(h('div', 'clap', '🧾'), h('h2', '', t('ex_empty_title')), h('p', 'muted', t('ex_empty_body')));
        const row = h('div', 'rq-actions'); const b1 = h('button', 'btn', '📷 ' + t('ex_snap')); b1.onclick = () => edit(null, true); const b2 = h('button', 'btn ghost', '+ ' + t('ex_add')); b2.onclick = () => edit(); row.append(b1, b2); e.appendChild(row);
        root.appendChild(e); return;
      }
      const f = h('div', 'gr-filters');
      const months = [...new Set(list().map((e) => String(e.date).slice(0, 7)))].sort().reverse();
      if (!months.includes(state.month)) months.unshift(state.month);
      const ms = h('select', 'gr-cond'); const all = h('option', '', t('ex_all_months')); all.value = ''; ms.appendChild(all);
      months.forEach((m) => { const o = h('option', '', parse(m + '-01').toLocaleDateString(loc(), { month: 'long', year: 'numeric' })); o.value = m; ms.appendChild(o); });
      ms.value = state.month; ms.onchange = () => { state.month = ms.value; draw(); };
      const ts = targetSelect(state.target, t('ct_all_projects')); ts.classList.add('gr-cond');
      const ov = h('option', '', t('ex_overhead')); ov.value = '-'; ts.insertBefore(ov, ts.children[1]); ts.value = state.target;
      ts.onchange = () => { state.target = ts.value; draw(); };
      const q = h('input', 'gr-q'); q.type = 'search'; q.placeholder = t('ex_search'); q.value = state.q; q.oninput = () => { state.q = q.value; rows(); };
      const chips = h('div', 'gr-chips');
      const inMonth = list().filter((e) => !state.month || String(e.date).startsWith(state.month));
      const c = (k) => inMonth.filter((e) => !k || e.category === k).length;
      [['', t('gear_all')], ...CATS.filter((k) => c(k)).map((k) => [k, ICON[k] + ' ' + t('exc_' + k)])].forEach(([k, label]) => { const b = h('button', 'gr-chip' + (state.cat === k ? ' on' : '')); b.type = 'button'; b.append(label + ' ', h('small', '', String(c(k)))); b.onclick = () => { state.cat = k; draw(); }; chips.appendChild(b); });
      f.append(q, ms, ts, chips); root.appendChild(f);
      const box = h('div', 'gr-list'); root.appendChild(box);
      const rows = () => {
        box.innerHTML = '';
        const term = state.q.trim().toLowerCase();
        const items = list().filter((e) => (!state.month || String(e.date).startsWith(state.month)) && (!state.cat || e.category === state.cat) && (!state.target || (state.target === '-' ? !e.target : e.target === state.target))
          && (!term || [e.desc, e.supplier, e.notes, e.paidBy, tgLabel(e.target)].join(' ').toLowerCase().includes(term))).sort((a, b) => String(b.date).localeCompare(String(a.date)));
        if (!items.length) { box.appendChild(h('p', 'muted', t('gear_none_match'))); return; }
        const table = h('table', 'gr-t');
        table.innerHTML = `<thead><tr><th>${t('bk_date')}</th><th>${t('ex_what')}</th><th>${t('ex_category')}</th><th>${t('ex_for')}</th><th class="n">${t('ex_amount')}</th><th class="n">${t('ex_vat')}</th><th></th></tr></thead>`;
        const tb = h('tbody'); table.appendChild(tb);
        items.forEach((e) => {
          const tr = h('tr', 'gr-row');
          const w = h('td', 'gr-name'); w.append(h('b', '', e.desc || '—')); const sub = [e.supplier, e.paidBy ? (e.reimbursed ? '✓ ' : '↩ ') + t('ex_paid_by_short', { n: e.paidBy }) : ''].filter(Boolean).join(' · '); if (sub) w.append(h('small', '', sub));
          const tools = h('td', 'gr-tools');
          if (e.receipt) { const v = h('button', 'icon', '📎'); v.type = 'button'; v.title = e.receiptName || t('ex_receipt'); v.onclick = (ev) => { ev.stopPropagation(); if (window.Company) Company.openFile(e.receipt); }; tools.appendChild(v); }
          else tools.appendChild(h('span', 'ex-norec', '⚠')).title = t('ex_no_receipt');
          tr.append(h('td', 'ab-nowrap', fmtDay(e.date)), w, h('td', '', ICON[e.category] + ' ' + t('exc_' + e.category)), h('td', '', tgLabel(e.target) || h('span', 'muted', t('ex_overhead')).textContent), h('td', 'n', rand(e.amount)), h('td', 'n muted', e.vat ? rand(vatOf(e)) : '–'), tools);
          tr.onclick = () => edit(e);
          tb.appendChild(tr);
        });
        const tot = items.reduce((a, e) => a + num(e.amount), 0), tv = items.reduce((a, e) => a + vatOf(e), 0);
        const tf = h('tr', 'ex-total'); const l = h('td', '', t('bk_total')); l.colSpan = 4; tf.append(l, h('td', 'n', rand(tot)), h('td', 'n', rand(tv)), h('td'));
        tb.appendChild(tf);
        box.appendChild(table);
      };
      rows();
    }

    // ---------- Add / edit (with receipt photo) ----------
    function edit(e, snapFirst) {
      const isNew = !e;
      const x = e ? { ...e } : { id: Production.newId(), date: today, desc: '', supplier: '', category: 'other', amount: '', vat: true, target: state.target && state.target !== '-' ? state.target : '', paidBy: '', reimbursed: false, receipt: '', receiptName: '', notes: '' };
      let uploaded = '';
      const f = h('div', 'form gr-edit');
      const lab = (k, el) => { const l = h('label'); l.append(h('span', '', t(k)), el); return l; };
      const grid = (...els) => { const g = h('div', 'gr-grid'); g.append(...els); return g; };
      const rec = h('div', 'ex-rec');
      const drawRec = () => {
        rec.innerHTML = '';
        if (x.receipt) {
          const url = Store.userFileUrl(x.receipt);
          if (/\.pdf$/i.test(x.receipt) || url.startsWith('data:application/pdf')) rec.appendChild(h('div', 'ex-pdf', '📄 ' + (x.receiptName || 'PDF')));
          else { const img = h('img'); img.src = url; img.alt = ''; rec.appendChild(img); }
          const v = h('button', 'btn ghost small', '👁 ' + t('co_view')); v.type = 'button'; v.onclick = () => Company.openFile(x.receipt);
          const rm = h('button', 'btn ghost small', t('remove')); rm.type = 'button'; rm.onclick = () => { x.receipt = ''; x.receiptName = ''; drawRec(); };
          rec.append(v, rm);
        }
        const up = h('button', 'btn ghost small', '📷 ' + t(x.receipt ? 'ex_replace_receipt' : 'ex_add_receipt')); up.type = 'button'; up.onclick = pick;
        rec.appendChild(up);
      };
      const pick = () => {
        const fi = h('input'); fi.type = 'file'; fi.accept = 'image/*,application/pdf'; fi.setAttribute('capture', 'environment');
        fi.onchange = async () => {
          const file = fi.files && fi.files[0]; if (!file) return;
          try {
            Production.toast(t('co_uploading'));
            const blob = file.type === 'application/pdf' ? file : await Production.shrinkImage(file, 1800, 0.82);
            const name = await Store.uploadUserFile(blob);
            if (uploaded) Store.deleteUserFile(uploaded);
            uploaded = name; x.receipt = name; x.receiptName = file.name.slice(0, 120); drawRec();
            if (!desc.value) desc.focus();
          } catch (err) { Production.toast(err.code === 'bad_file' ? t('err_bad_file') : Production.errText(err)); }
        };
        fi.click();
      };
      drawRec();
      const desc = h('input'); desc.maxLength = 120; desc.value = x.desc; desc.placeholder = t('ex_desc_ph');
      const sup = h('input'); sup.maxLength = 80; sup.value = x.supplier; sup.placeholder = t('ex_supplier_ph');
      const sl = h('datalist'); sl.id = 'ex-sup'; [...new Set(list().map((y) => y.supplier).filter(Boolean))].forEach((s) => { const o = h('option'); o.value = s; sl.appendChild(o); }); sup.setAttribute('list', 'ex-sup');
      const date = h('input'); date.type = 'date'; date.value = x.date;
      const amt = h('input'); amt.type = 'number'; amt.min = 0; amt.step = 'any'; amt.value = x.amount; amt.placeholder = '0.00';
      const vat = h('input'); vat.type = 'checkbox'; vat.checked = !!x.vat;
      const vl = h('label', 'chk'); vl.append(vat, h('span', '', t('ex_incl_vat')));
      const vatShow = h('small', 'muted');
      const syncVat = () => { vatShow.textContent = vat.checked && num(amt.value) ? t('ex_vat_is', { v: rand(num(amt.value) * VAT / (100 + VAT)) }) : ''; };
      amt.oninput = syncVat; vat.onchange = syncVat; syncVat();
      const cat = h('select'); CATS.forEach((k) => { const o = h('option', '', ICON[k] + ' ' + t('exc_' + k)); o.value = k; cat.appendChild(o); }); cat.value = x.category;
      const tg = targetSelect(x.target);
      const pbSel = h('select');
      [['', t('ex_company_paid')], ['__p', t('ex_person_paid')]].forEach(([v, l]) => { const o = h('option', '', l); o.value = v; pbSel.appendChild(o); });
      pbSel.value = x.paidBy ? '__p' : '';
      const pb = h('input'); pb.maxLength = 60; pb.value = x.paidBy; pb.placeholder = t('ab_name_ph'); pb.setAttribute('list', 'ex-people');
      const pl = h('datalist'); pl.id = 'ex-people'; [...new Set([...(plan.team || []).map((m) => m.name), ...people.filter((p) => p.type === 'crew').map((p) => p.name), ...list().map((y) => y.paidBy)].filter(Boolean))].forEach((n) => { const o = h('option'); o.value = n; pl.appendChild(o); });
      const rb = h('input'); rb.type = 'checkbox'; rb.checked = !!x.reimbursed; const rl = h('label', 'chk'); rl.append(rb, h('span', '', t('ex_reimbursed')));
      const pbWrap = h('div', 'gr-grid'); pbWrap.append(lab('ex_who_paid', pb), rl);
      const syncPb = () => { pbWrap.hidden = pbSel.value !== '__p'; }; pbSel.onchange = syncPb; syncPb();
      const notes = h('input'); notes.maxLength = 300; notes.value = x.notes; notes.placeholder = t('ex_notes_ph');
      f.append(rec, grid(lab('ex_what', desc), lab('ex_supplier', sup), sl), grid(lab('bk_date', date), lab('ex_amount_incl', amt), lab('ex_category', cat)), h('div', 'ex-vatrow'), grid(lab('ex_for', tg), lab('ex_paid', pbSel)), pbWrap, pl, lab('ab_notes', notes));
      f.querySelector('.ex-vatrow').append(vl, vatShow);
      let saved = false;
      const close = App.dialog(t(isNew ? 'ex_add' : 'ex_edit'), f, t('save'), () => {
        if (!desc.value.trim() && !sup.value.trim()) { desc.focus(); throw Object.assign(new Error('x'), { code: 'ex_need_desc' }); }
        if (!(num(amt.value) > 0)) { amt.focus(); throw Object.assign(new Error('x'), { code: 'ex_amount' }); }
        Object.assign(x, { desc: desc.value.trim(), supplier: sup.value.trim(), date: date.value || today, amount: r2(num(amt.value)), vat: vat.checked, category: cat.value, target: tg.value, paidBy: pbSel.value === '__p' ? pb.value.trim() : '', reimbursed: pbSel.value === '__p' && rb.checked, notes: notes.value.trim() });
        if (e && e.receipt && e.receipt !== x.receipt) Store.deleteUserFile(e.receipt);
        const i = list().findIndex((y) => y.id === x.id); if (i >= 0) list()[i] = x; else list().push(x);
        saved = true; changed();
      });
      const obs = new MutationObserver(() => { if (!close.el.isConnected) { obs.disconnect(); if (!saved && uploaded) Store.deleteUserFile(uploaded); } });
      obs.observe(document.body, { childList: true, subtree: true });
      if (!isNew) {
        const del = h('button', 'btn ghost danger-text', t('delete')); del.type = 'button';
        del.onclick = () => { saved = true; close(); App.dialog(t('delete'), h('p', '', t('ex_delete_q', { n: e.desc || e.supplier })), t('delete'), () => { if (e.receipt) Store.deleteUserFile(e.receipt); saver.data.expenses = list().filter((y) => y.id !== e.id); changed(); }, true); };
        close.el.querySelector('.modal-actions').prepend(del);
      }
      close.el.classList.add('wide');
      if (snapFirst) setTimeout(pick, 60); else setTimeout(() => desc.focus(), 30);
    }

    // ---------- To reimburse ----------
    function drawOwed() {
      const owed = list().filter((e) => e.paidBy && !e.reimbursed);
      if (!owed.length) { const e = h('div', 'empty gr-empty'); e.append(h('div', 'clap', '✓'), h('h2', '', t('ex_owed_none')), h('p', 'muted', t('ex_owed_body'))); root.appendChild(e); return; }
      const by = new Map(); owed.forEach((e) => { if (!by.has(e.paidBy)) by.set(e.paidBy, []); by.get(e.paidBy).push(e); });
      const grid = h('div', 'go-grid');
      [...by.entries()].sort((a, b) => a[0].localeCompare(b[0])).forEach(([who, items]) => {
        const card = h('section', 'ov-card go-card');
        const hd = h('div', 'ov-card-head'); const nm = h('h2'); nm.append(h('span', 'go-av', who.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()), who);
        const total = items.reduce((a, e) => a + num(e.amount), 0);
        const pay = h('button', 'btn small', t('ex_mark_paid', { v: rand(total) })); pay.onclick = () => { items.forEach((e) => { e.reimbursed = true; e.reimbursedAt = today; }); changed(); Production.toast(t('ex_paid_back', { n: who })); };
        hd.append(nm, pay); card.appendChild(hd);
        items.sort((a, b) => String(a.date).localeCompare(String(b.date))).forEach((e) => { const r = h('div', 'go-row'); const tx = h('span', 'go-t'); tx.append(h('b', '', e.desc || e.supplier), h('small', '', [fmtDay(e.date), tgLabel(e.target)].filter(Boolean).join(' · '))); r.append(tx, h('span', 'go-due', rand(e.amount))); r.onclick = () => edit(e); card.appendChild(r); });
        grid.appendChild(card);
      });
      root.appendChild(grid);
    }

    // ---------- Profit per project ----------
    const holiday = (s) => { try { return window.Planner && Planner.holidays ? !!Planner.holidays(Number(s.slice(0, 4)))[s] : false; } catch (e) { return false; } };
    const workdays = (a, b) => { let n = 0; for (let x = a; x <= (b || a) && n < 400; x = addDays(x, 1)) { const g = parse(x).getDay(); if (g !== 0 && g !== 6 && !holiday(x)) n++; } return n; };
    const alldays = (a, b) => Math.max(1, Math.round((parse(b || a) - parse(a)) / 86400000) + 1);
    function crewCost(tg) {
      let crew = 0, gear = 0;
      (plan.bookings || []).filter((b) => b.status === 'confirmed' && (b.project ? 'p:' + b.project : b.job ? 'j:' + b.job : '') === tg).forEach((b) => {
        if (b.gear) { const g = (plan.gear || []).find((x) => x.id === b.gear) || {}; gear += num(g.rate) * Math.max(1, num(b.units) || 1) * alldays(b.start, b.end); return; }
        const m = (plan.team || []).find((x) => String(x.name || '').toLowerCase() === String(b.person || '').toLowerCase()) || people.find((p) => p.name.toLowerCase() === String(b.person || '').toLowerCase()) || {};
        const days = workdays(b.start, b.end);
        crew += m.unit === 'hour' ? num(m.rate) * days * (num(b.hours) || num(m.capacity) || 8) : num(m.rate) * days;
      });
      return { crew: r2(crew), gear: r2(gear) };
    }
    const consumablesCost = (tg) => (plan.stockLog || []).filter((l) => l.change < 0 && l.target === tg).reduce((a, l) => { const g = (plan.gear || []).find((x) => x.id === l.gear) || {}; return a + num(g.cost) * -l.change; }, 0);
    const budgets = {};
    async function loadBudget(pid) {
      if (pid in budgets) return budgets[pid];
      budgets[pid] = null;
      try { const r = await Store.loadDoc(pid, 'budget'); const b = r && r.data; if (b && b.sections) { const lt = (l) => num(l.qty || (l.unit === 'flat' ? 1 : 0)) * num(l.rate); const sub = b.sections.reduce((a, s) => a + (s.lines || []).reduce((x, l) => x + lt(l), 0), 0); budgets[pid] = r2(sub * (1 + num(b.contingency) / 100)); } } catch (e) { /* no budget access */ }
      return budgets[pid];
    }
    function upsell(icon, title, body) {
      const e = h('div', 'empty gr-empty'); e.append(h('div', 'clap', icon), h('h2', '', title), h('p', 'muted', body));
      if (!(App.user && App.user.ws)) { const b = h('button', 'btn', t('pn_see_plans')); b.onclick = () => App.plansDialog('', 'studio'); e.appendChild(b); }
      root.appendChild(e);
    }
    function drawProfit() {
      if (!App.hasStudio()) { upsell('📈', t('pn_studio_feature', { f: t('ex_tab_profit') }), t('ex_profit_upsell')); return; }
      const calc = window.Books ? Books.calc : () => ({ net: 0, total: 0, paid: 0 });
      const tgs = new Set();
      (books.invoices || []).forEach((d) => d.target && tgs.add(d.target));
      (books.quotes || []).forEach((d) => d.target && tgs.add(d.target));
      list().forEach((e) => e.target && tgs.add(e.target));
      (plan.bookings || []).filter((b) => b.status === 'confirmed').forEach((b) => { const tg = b.project ? 'p:' + b.project : b.job ? 'j:' + b.job : ''; if (tg) tgs.add(tg); });
      projects.forEach((p) => tgs.add('p:' + p.id));
      const rows = [...tgs].filter((tg) => tgLabel(tg) !== '?').map((tg) => {
        const inv = (books.invoices || []).filter((d) => d.target === tg && d.status !== 'draft' && d.status !== 'cancelled');
        const invoiced = inv.reduce((a, d) => a + calc(d).net, 0), received = inv.reduce((a, d) => a + Math.min(calc(d).paid, calc(d).total) * (calc(d).total ? calc(d).net / calc(d).total : 1), 0);
        const quoted = (books.quotes || []).filter((d) => d.target === tg && ['accepted', 'sent'].includes(d.status)).reduce((a, d) => a + calc(d).net, 0);
        const exp = list().filter((e) => e.target === tg).reduce((a, e) => a + exVat(e), 0);
        const cc = crewCost(tg), cons = consumablesCost(tg);
        const costs = r2(exp + cc.crew + cc.gear + cons);
        return { tg, invoiced: r2(invoiced), received: r2(received), quoted: r2(quoted), exp: r2(exp), crew: cc.crew, gear: cc.gear, cons: r2(cons), costs, profit: r2(invoiced - costs) };
      }).filter((r) => r.invoiced || r.costs || r.quoted).sort((a, b) => b.invoiced - a.invoiced || b.costs - a.costs);
      root.appendChild(h('p', 'muted small', t('ex_profit_hint')));
      const overhead = list().filter((e) => !e.target);
      if (!rows.length) { const e = h('div', 'empty gr-empty'); e.append(h('div', 'clap', '📈'), h('h2', '', t('ex_profit_none')), h('p', 'muted', t('ex_profit_none_body'))); root.appendChild(e); return; }
      const table = h('table', 'gr-t ex-profit');
      table.innerHTML = `<thead><tr><th>${t('bk_project')}</th><th class="n">${t('ex_budget')}</th><th class="n">${t('ex_quoted')}</th><th class="n">${t('ex_invoiced')}</th><th class="n">${t('ex_costs')}</th><th class="n">${t('ex_profit')}</th><th class="n">${t('ex_margin')}</th></tr></thead>`;
      const tb = h('tbody'); table.appendChild(tb);
      let T = { invoiced: 0, costs: 0, profit: 0, quoted: 0 };
      rows.forEach((r) => {
        const tr = h('tr', 'gr-row');
        const bud = h('td', 'n muted', '…');
        if (r.tg.startsWith('p:')) loadBudget(r.tg.slice(2)).then((v) => { bud.textContent = v ? rand(v).replace(/\.\d\d$/, '') : '–'; }); else bud.textContent = '–';
        const margin = r.invoiced ? Math.round(r.profit / r.invoiced * 100) : null;
        const nm = h('td', 'gr-name'); nm.append(h('b', '', (r.tg.startsWith('p:') ? '🎬 ' : '◆ ') + tgLabel(r.tg)));
        const cost = h('td', 'n'); cost.append(rand(r.costs)); cost.title = `${t('ex_c_expenses')}: ${rand(r.exp)}\n${t('ex_c_crew')}: ${rand(r.crew)}\n${t('ex_c_gear')}: ${rand(r.gear)}\n${t('ex_c_cons')}: ${rand(r.cons)}`;
        tr.append(nm, bud, h('td', 'n', r.quoted ? rand(r.quoted) : '–'), h('td', 'n', r.invoiced ? rand(r.invoiced) : '–'), cost, h('td', 'n ' + (r.profit < 0 ? 'bk-late' : 'ex-pos'), rand(r.profit)), h('td', 'n ' + (margin != null && margin < 0 ? 'bk-late' : ''), margin == null ? '–' : margin + '%'));
        // Breakdown under the row (click to open)
        const det = h('tr', 'ex-det'); det.hidden = true; const dt = h('td'); dt.colSpan = 7;
        dt.append(h('span', '', `${t('ex_c_expenses')}: ${rand(r.exp)}`), h('span', '', `${t('ex_c_crew')}: ${rand(r.crew)}`), h('span', '', `${t('ex_c_gear')}: ${rand(r.gear)}`), h('span', '', `${t('ex_c_cons')}: ${rand(r.cons)}`), h('span', '', `${t('ex_received')}: ${rand(r.received)}`));
        det.appendChild(dt);
        tr.onclick = () => { det.hidden = !det.hidden; };
        tb.append(tr, det);
        T.invoiced += r.invoiced; T.costs += r.costs; T.profit += r.profit; T.quoted += r.quoted;
      });
      const oh = overhead.reduce((a, e) => a + exVat(e), 0);
      const ohr = h('tr', 'ex-oh'); const l = h('td', '', '🗂 ' + t('ex_overhead')); ohr.append(l, h('td'), h('td'), h('td'), h('td', 'n', rand(oh)), h('td', 'n bk-late', rand(-oh)), h('td'));
      if (oh) tb.appendChild(ohr);
      const tf = h('tr', 'ex-total'); tf.append(h('td', '', t('ex_all_total')), h('td'), h('td', 'n', rand(T.quoted)), h('td', 'n', rand(T.invoiced)), h('td', 'n', rand(T.costs + oh)), h('td', 'n ' + (T.profit - oh < 0 ? 'bk-late' : 'ex-pos'), rand(T.profit - oh)), h('td', 'n', T.invoiced ? Math.round((T.profit - oh) / T.invoiced * 100) + '%' : '–'));
      tb.appendChild(tf);
      root.appendChild(table);
    }

    function exportExcel() {
      const items = list().filter((e) => !state.month || String(e.date).startsWith(state.month)).sort((a, b) => String(a.date).localeCompare(String(b.date)));
      if (!items.length) return Production.toast(t('ex_empty_title'));
      Xlsx.download(`draaiboek-expenses${state.month ? '-' + state.month : ''}.xlsx`, [{ name: t('ex_title'), rows: [[t('bk_date'), t('ex_what'), t('ex_supplier'), t('ex_category'), t('ex_for'), t('ex_amount_incl'), t('ex_vat'), t('ex_excl'), t('ex_who_paid'), t('ex_reimbursed'), t('ex_receipt'), t('ab_notes')],
        ...items.map((e) => [e.date, e.desc, e.supplier || '', t('exc_' + e.category), tgLabel(e.target) || t('ex_overhead'), num(e.amount), vatOf(e), exVat(e), e.paidBy || t('ex_company_paid'), e.paidBy ? (e.reimbursed ? '✓' : '') : '', e.receipt ? '✓' : '', e.notes || ''])], widths: [12, 30, 22, 14, 24, 14, 12, 14, 18, 10, 8, 30], money: [5, 6, 7] }]);
    }

    function draw() { root.innerHTML = ''; head(); ({ expenses: drawExpenses, profit: drawProfit, owed: drawOwed })[state.tab](); }
    (async () => {
      try {
        const doc = (k) => Store.loadUserDoc(k).then((r) => r.data || {}).catch(() => ({}));
        const [pj, pl, bk, pe] = await Promise.all([Store.projects().catch(() => []), doc('planner'), doc('books'), doc('people'), saver.load(() => ({ expenses: [] }))]);
        projects = pj; plan = pl; books = bk; people = pe.people || [];
      } catch (e) { root.innerHTML = ''; root.appendChild(h('p', 'error', Production.errText(e))); return; }
      if (!pane.isConnected) return;
      draw();
    })();
    return { relabel() { if (saver.data) draw(); }, flush: () => saver.flush(), destroy() { saver.flush(); } };
  }

  window.Expenses = { mount };
})();
