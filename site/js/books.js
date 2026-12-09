// Draaiboek: quotes and invoices (home tab #/invoices).
// Data (user doc 'books'):
//   { settings: { vatOn, vat, terms, valid, qPrefix, iPrefix, qNext, iNext, notesQ, notesI },
//     quotes: [doc], invoices: [doc] }
//   doc = { id, no, client (address book id), target 'p:id'|'j:id'|'', title, date, due (invoice) | valid (quote),
//           lines: [{ id, head?: true, desc, qty, unit, rate }], discount (%), vat (bool), vatRate, notes,
//           status: draft|sent|accepted|declined (quote) / draft|sent|paid|cancelled (invoice), payments: [{ id, date, amount, note }],
//           invoiceId (quote → invoice), fromQuote (invoice ← quote no), totalCache }
// Clients come from the address book (user doc 'people', type client); company details and logo from user doc 'company'.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const UNITS = ['day', 'hour', 'week', 'item', 'flat', 'km'];
  const parse = (s) => new Date(s + 'T12:00:00');
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const loc = () => (I18N.lang === 'af' ? 'af-ZA' : 'en-ZA');
  const fmtDate = (s) => (s ? parse(s).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  const r2 = (n) => Math.round(n * 100) / 100;
  // R 12 345.50 (invoices need cents; the rest of the app rounds to rands)
  const rand = (n) => { const v = r2(Number(n) || 0); const [a, b] = Math.abs(v).toFixed(2).split('.'); return (v < 0 ? '-R ' : 'R ') + a.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + '.' + b; };
  const DEFAULTS = { vatOn: true, vat: 15, terms: 30, valid: 30, qPrefix: 'Q-', iPrefix: 'INV-', qNext: 1, iNext: 1, notesQ: '', notesI: '' };

  // Totals of one quote or invoice
  function calc(d) {
    const sub = (d.lines || []).filter((l) => !l.head).reduce((a, l) => a + num(l.qty === '' || l.qty == null ? 1 : l.qty) * num(l.rate), 0);
    const disc = sub * Math.min(100, Math.max(0, num(d.discount))) / 100;
    const net = sub - disc;
    const vat = d.vat ? net * (num(d.vatRate) || 15) / 100 : 0;
    const total = r2(net + vat);
    const paid = r2((d.payments || []).reduce((a, p) => a + num(p.amount), 0));
    return { sub: r2(sub), disc: r2(disc), net: r2(net), vat: r2(vat), total, paid, balance: r2(total - paid) };
  }
  // What a document's status pill says (adds overdue / part-paid / expired / invoiced)
  function shown(d, kind, today) {
    const c = calc(d);
    if (kind === 'i') {
      if (d.status === 'sent' && c.balance <= 0 && c.total > 0) return 'paid';
      if (d.status === 'sent' && d.due && d.due < today) return 'overdue';
      if (d.status === 'sent' && c.paid > 0) return 'part';
      return d.status || 'draft';
    }
    if (d.status === 'accepted' && d.invoiceId) return 'invoiced';
    if (d.status === 'sent' && d.valid && d.valid < today) return 'expired';
    return d.status || 'draft';
  }
  const PILL = { draft: '', sent: 'info', accepted: 'ok', declined: 'bad', expired: 'some', invoiced: 'ok', paid: 'ok', overdue: 'bad', part: 'some', cancelled: '' };

  function mount(pane) {
    pane.innerHTML = '';
    const root = h('div', 'dash bk');
    pane.appendChild(root);
    const today = iso(new Date());
    const state = { tab: 'i', filter: '', q: '', open: null };
    try { if (localStorage.getItem('draaiboek_bk_tab') === 'q') state.tab = 'q'; } catch (e) { /* storage off */ }
    const status = h('span', 'se-status');
    const saver = Production.docSaver(null, 'books', status, () => draw());
    const peopleSaver = Production.docSaver(null, 'people', h('span'), () => draw());
    const B = () => saver.data;
    const S = () => (B().settings = { ...DEFAULTS, ...(B().settings || {}) });
    const quotes = () => B().quotes || (B().quotes = []);
    const invoices = () => B().invoices || (B().invoices = []);
    const listOf = (k) => (k === 'q' ? quotes() : invoices());
    const people = () => peopleSaver.data.people || (peopleSaver.data.people = []);
    const personOf = (id) => people().find((p) => p.id === id);
    let company = {}, projects = [], plan = null;
    const projectOf = (id) => projects.find((p) => String(p.id) === String(id));
    const tgLabel = (tg) => { tg = String(tg || ''); if (tg.startsWith('p:')) return (projectOf(tg.slice(2)) || {}).title || ''; if (tg.startsWith('j:')) return (((plan && plan.jobs) || []).find((j) => j.id === tg.slice(2)) || {}).name || ''; return ''; };
    const clientName = (d) => { const p = personOf(d.client); return p ? p.company || p.name : t('bk_no_client'); };
    const changed = (redraw = true) => { [...quotes(), ...invoices()].forEach((d) => { d.totalCache = calc(d).total; }); saver.changed(); if (redraw) draw(); };
    const nextNo = (k) => { const s = S(); const n = k === 'q' ? s.qNext : s.iNext; return (k === 'q' ? s.qPrefix : s.iPrefix) + String(n).padStart(4, '0'); };
    const bumpNo = (k) => { const s = S(); if (k === 'q') s.qNext = (Number(s.qNext) || 1) + 1; else s.iNext = (Number(s.iNext) || 1) + 1; };

    function newDoc(k, preset) {
      const s = S();
      const d = { id: Production.newId(), no: nextNo(k), client: '', target: '', title: '', date: today, lines: [{ id: Production.newId(), desc: '', qty: 1, unit: 'day', rate: '' }], discount: '', vat: !!s.vatOn, vatRate: num(s.vat) || 15, notes: k === 'q' ? s.notesQ : s.notesI, status: 'draft', payments: [], ...(preset || {}) };
      if (k === 'q') d.valid = addDays(today, num(s.valid) || 30); else d.due = addDays(today, num(s.terms) || 30);
      bumpNo(k); listOf(k).push(d); changed(false);
      openDoc(k, d.id);
      return d;
    }
    function openDoc(k, id) { state.tab = k; state.open = id; draw(); pane.scrollTop = 0; }

    // ---------- List ----------
    function drawList() {
      root.innerHTML = '';
      const head = h('div', 'dash-head');
      const ht = h('div'); ht.append(h('h1', '', t('bk_title')), h('p', 'muted small gr-sub', t('bk_sub')));
      const acts = h('div', 'dash-actions');
      const set = h('button', 'btn ghost small', '⚙ ' + t('bk_settings')); set.onclick = settingsDialog;
      const nq = h('button', 'btn ghost', '+ ' + t('bk_new_q')); nq.onclick = () => newDoc('q');
      const ni = h('button', 'btn', '+ ' + t('bk_new_i')); ni.onclick = () => newDoc('i');
      acts.append(status, set, nq, ni); head.append(ht, acts); root.appendChild(head);
      if (!company.name) { const n = h('p', 'note'); n.append(t('bk_need_company') + ' '); const a = h('a', '', t('bk_need_company_link')); a.href = '#/company'; n.appendChild(a); root.appendChild(n); }
      // Numbers at a glance
      const month = today.slice(0, 7);
      const sentI = invoices().filter((d) => d.status === 'sent');
      const owed = sentI.reduce((a, d) => a + Math.max(0, calc(d).balance), 0);
      const overdue = sentI.filter((d) => shown(d, 'i', today) === 'overdue');
      const paidMonth = invoices().filter((d) => d.status !== 'cancelled').flatMap((d) => d.payments || []).filter((p) => String(p.date || '').startsWith(month)).reduce((a, p) => a + num(p.amount), 0);
      const openQ = quotes().filter((d) => shown(d, 'q', today) === 'sent');
      const stats = h('div', 'ov-stats gr-stats');
      const tile = (icon, n, label, cls, fn) => { const b = h('button', 'ov-stat' + (cls ? ' ' + cls : '')); b.type = 'button'; b.append(h('span', 'ov-si', icon), h('b', '', n), h('span', '', label)); b.onclick = fn; return b; };
      stats.append(tile('💰', rand(owed), t('bk_owed'), '', () => { state.tab = 'i'; state.filter = 'sent'; draw(); }),
        tile('⚠', rand(overdue.reduce((a, d) => a + calc(d).balance, 0)), t(overdue.length === 1 ? 'bk_overdue_n1' : 'bk_overdue_n', { n: overdue.length }), overdue.length ? 'warn' : '', () => { state.tab = 'i'; state.filter = 'overdue'; draw(); }),
        tile('✓', rand(paidMonth), t('bk_paid_month'), '', () => { state.tab = 'i'; state.filter = 'paid'; draw(); }),
        tile('📝', rand(openQ.reduce((a, d) => a + calc(d).total, 0)), t(openQ.length === 1 ? 'bk_open_q1' : 'bk_open_q', { n: openQ.length }), '', () => { state.tab = 'q'; state.filter = 'sent'; draw(); }));
      root.appendChild(stats);
      const tabs = h('div', 'gr-views');
      [['i', 'bk_invoices', invoices().length], ['q', 'bk_quotes', quotes().length]].forEach(([k, key, n]) => { const b = h('button', 'gr-view' + (state.tab === k ? ' on' : '')); b.type = 'button'; b.dataset.v = k; b.append(t(key)); if (n) b.append(h('span', 'gr-vb', String(n))); b.onclick = () => { state.tab = k; state.filter = ''; try { localStorage.setItem('draaiboek_bk_tab', k); } catch (e) { /* storage off */ } draw(); }; tabs.appendChild(b); });
      root.appendChild(tabs);
      const list = listOf(state.tab);
      const body = h('div', 'gr-list');
      if (!list.length) {
        const e = h('div', 'empty gr-empty'); e.append(h('div', 'clap', state.tab === 'q' ? '📝' : '🧾'), h('h2', '', t(state.tab === 'q' ? 'bk_empty_q' : 'bk_empty_i')), h('p', 'muted', t('bk_empty_body')));
        const b = h('button', 'btn', '+ ' + t(state.tab === 'q' ? 'bk_new_q' : 'bk_new_i')); b.onclick = () => newDoc(state.tab); const row = h('div', 'rq-actions'); row.appendChild(b); e.appendChild(row);
        body.appendChild(e); root.appendChild(body); return;
      }
      const filters = h('div', 'gr-filters');
      const q = h('input', 'gr-q'); q.type = 'search'; q.placeholder = t('bk_search'); q.value = state.q; q.oninput = () => { state.q = q.value; drawRows(); };
      const chips = h('div', 'gr-chips');
      const sts = state.tab === 'q' ? ['draft', 'sent', 'accepted', 'invoiced', 'declined', 'expired'] : ['draft', 'sent', 'overdue', 'part', 'paid', 'cancelled'];
      const count = (s) => list.filter((d) => !s || (s === 'sent' && state.tab === 'i' ? d.status === 'sent' && !['paid'].includes(shown(d, 'i', today)) : shown(d, state.tab, today) === s)).length;
      const chip = (s, label) => { const b = h('button', 'gr-chip' + (state.filter === s ? ' on' : '')); b.type = 'button'; b.append(label + ' ', h('small', '', String(count(s)))); b.onclick = () => { state.filter = s; drawList(); }; return b; };
      chips.appendChild(chip('', t('gear_all')));
      sts.filter((s) => count(s)).forEach((s) => chips.appendChild(chip(s, t('bks_' + s))));
      filters.append(q, chips); root.appendChild(filters);
      root.appendChild(body);
      const drawRows = () => {
        body.innerHTML = '';
        const term = state.q.trim().toLowerCase();
        const rows = list.filter((d) => (!state.filter || (state.filter === 'sent' && state.tab === 'i' ? d.status === 'sent' && shown(d, 'i', today) !== 'paid' : shown(d, state.tab, today) === state.filter))
          && (!term || [d.no, clientName(d), d.title, tgLabel(d.target)].join(' ').toLowerCase().includes(term)))
          .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.no || '').localeCompare(a.no || ''));
        if (!rows.length) { body.appendChild(h('p', 'muted', t('gear_none_match'))); return; }
        const table = h('table', 'gr-t bk-t');
        table.innerHTML = `<thead><tr><th>${t('bk_no')}</th><th>${t('bk_client')}</th><th>${t('bk_ref')}</th><th>${t('bk_date')}</th><th>${t(state.tab === 'q' ? 'bk_valid' : 'bk_due')}</th><th class="n">${t('bk_total')}</th><th>${t('bk_status')}</th><th></th></tr></thead>`;
        const tb = h('tbody'); table.appendChild(tb);
        rows.forEach((d) => {
          const c = calc(d), st = shown(d, state.tab, today);
          const tr = h('tr', 'gr-row');
          const ref = h('td'); ref.append(d.title || ''); if (d.target && tgLabel(d.target) !== d.title) ref.append(h('small', 'bk-sub', tgLabel(d.target)));
          const pill = h('td'); pill.append(h('span', 'gr-pill ' + PILL[st], t('bks_' + st))); if (state.tab === 'i' && c.paid > 0 && c.balance > 0) pill.append(h('small', 'bk-sub', t('bk_left', { v: rand(c.balance) })));
          const tools = h('td', 'gr-tools');
          const pv = h('button', 'icon', '⎙'); pv.type = 'button'; pv.title = t('bk_pdf'); pv.onclick = (e) => { e.stopPropagation(); printDoc(state.tab, d); };
          const dup = h('button', 'icon', '⧉'); dup.type = 'button'; dup.title = t('bk_duplicate'); dup.onclick = (e) => { e.stopPropagation(); duplicate(state.tab, d); };
          tools.append(pv, dup);
          tr.append(h('td', 'bk-no', d.no), h('td', '', clientName(d)), ref, h('td', 'ab-nowrap', fmtDate(d.date)), h('td', 'ab-nowrap' + (st === 'overdue' || st === 'expired' ? ' bk-late' : ''), fmtDate(state.tab === 'q' ? d.valid : d.due)), h('td', 'n', rand(c.total)), pill, tools);
          tr.onclick = () => openDoc(state.tab, d.id);
          tb.appendChild(tr);
        });
        body.appendChild(table);
      };
      drawRows();
    }

    // ---------- Editor ----------
    function drawEditor(k, d) {
      root.innerHTML = '';
      const isQ = k === 'q';
      const ro = d.status !== 'draft' && !isQ && (d.status === 'paid' || d.status === 'cancelled');
      const st = () => shown(d, k, today);
      // Top bar
      const bar = h('div', 'bk-bar');
      const back = h('button', 'btn ghost small', '← ' + t(isQ ? 'bk_quotes' : 'bk_invoices')); back.onclick = () => { state.open = null; draw(); };
      const title = h('h1', '', `${t(isQ ? 'bk_quote' : 'bk_invoice')} ${d.no}`);
      const pill = h('span', 'gr-pill ' + PILL[st()], t('bks_' + st()));
      const acts = h('div', 'dash-actions');
      const btn = (label, fn, cls) => { const b = h('button', 'btn small ' + (cls || 'ghost'), label); b.type = 'button'; b.onclick = fn; acts.appendChild(b); return b; };
      acts.appendChild(status);
      btn('⎙ ' + t('bk_pdf'), () => printDoc(k, d));
      btn('✉ ' + t('bk_email'), () => emailDoc(k, d));
      if (d.status === 'draft') btn('➤ ' + t('bk_mark_sent'), () => { d.status = 'sent'; d.sentAt = today; changed(); Production.toast(t('bk_sent_done')); }, '');
      if (isQ && ['sent', 'draft'].includes(d.status)) { btn('✓ ' + t('bk_accept'), () => { d.status = 'accepted'; changed(); }); btn('✕ ' + t('bk_decline'), () => { d.status = 'declined'; changed(); }); }
      if (isQ && d.status === 'accepted' && !d.invoiceId) btn('🧾 ' + t('bk_to_invoice'), () => toInvoice(d), '');
      if (isQ && d.invoiceId) btn('🧾 ' + t('bk_open_invoice'), () => openDoc('i', d.invoiceId));
      if (!isQ && ['sent'].includes(d.status) && calc(d).balance > 0) btn('＋ ' + t('bk_payment'), () => paymentDialog(d), '');
      const more = h('details', 'bk-more'); const sum = h('summary', 'btn ghost small', '⋯'); more.appendChild(sum);
      const menu = h('div', 'menu bk-menu');
      const mi = (label, fn) => { const b = h('button', '', label); b.type = 'button'; b.onclick = () => { more.open = false; fn(); }; menu.appendChild(b); };
      mi('⧉ ' + t('bk_duplicate'), () => duplicate(k, d));
      if (d.status !== 'draft') mi('↺ ' + t('bk_back_draft'), () => { d.status = 'draft'; changed(); });
      if (!isQ && d.status !== 'cancelled') mi('⊘ ' + t('bk_cancel_inv'), () => App.dialog(t('bk_cancel_inv'), h('p', '', t('bk_cancel_q', { n: d.no })), t('bk_cancel_inv'), () => { d.status = 'cancelled'; changed(); }, true));
      mi('🗑 ' + t('delete'), () => App.dialog(t('delete'), h('p', '', t('bk_delete_q', { n: d.no })), t('delete'), () => { if (isQ) B().quotes = quotes().filter((x) => x.id !== d.id); else B().invoices = invoices().filter((x) => x.id !== d.id); state.open = null; changed(); }, true));
      more.appendChild(menu); acts.appendChild(more);
      const tl = h('div', 'bk-title'); tl.append(back, title, pill);
      bar.append(tl, acts); root.appendChild(bar);
      if (d.fromQuote) root.appendChild(h('p', 'muted small', t('bk_from_quote', { n: d.fromQuote })));
      if (ro) root.appendChild(h('p', 'note', t(d.status === 'paid' ? 'bk_ro_paid' : 'bk_ro_cancelled')));

      const cols = h('div', 'bk-cols'); root.appendChild(cols);
      const main = h('div', 'ov-col'), side = h('div', 'ov-col');
      cols.append(main, side);

      // Client + details
      const card = h('section', 'ov-card');
      const g = h('div', 'gr-grid bk-grid');
      const lab = (label, el) => { const l = h('label'); l.append(h('span', '', label), el); return l; };
      const cs = h('select');
      const fillClients = () => {
        cs.innerHTML = '';
        const none = h('option', '', t('bk_pick_client')); none.value = ''; cs.appendChild(none);
        const clients = people().filter((p) => p.type === 'client').sort((a, b) => (a.company || a.name).localeCompare(b.company || b.name));
        const others = people().filter((p) => p.type !== 'client').sort((a, b) => a.name.localeCompare(b.name));
        [[t('abt_client'), clients], [t('bk_others'), others]].forEach(([label, arr]) => { if (!arr.length) return; const og = h('optgroup'); og.label = label; arr.forEach((p) => { const o = h('option', '', p.company ? `${p.company} (${p.name})` : p.name); o.value = p.id; og.appendChild(o); }); cs.appendChild(og); });
        const nw = h('option', '', '＋ ' + t('bk_new_client')); nw.value = '__new'; cs.appendChild(nw);
        cs.value = d.client || '';
      };
      fillClients();
      const cinfo = h('div', 'bk-cinfo');
      const drawCinfo = () => { cinfo.innerHTML = ''; const p = personOf(d.client); if (!p) return; [p.company && p.name !== p.company ? p.name : '', p.email, p.vat ? t('co_vat') + ': ' + p.vat : '', p.address].filter(Boolean).forEach((x) => cinfo.appendChild(h('div', 'small muted', x))); if (p.type === 'client' && !p.address) cinfo.appendChild(h('div', 'small warn-text', t('bk_client_no_addr'))); };
      cs.onchange = () => {
        if (cs.value === '__new') { cs.value = d.client || ''; newClient((p) => { d.client = p.id; fillClients(); drawCinfo(); changed(false); }); return; }
        d.client = cs.value; drawCinfo(); changed(false);
      };
      drawCinfo();
      const ts = h('select');
      const none = h('option', '', t('pl_no_project')); none.value = ''; ts.appendChild(none);
      if (projects.length) { const og = h('optgroup'); og.label = t('pl_dr_projects'); projects.forEach((p) => { const o = h('option', '', p.title); o.value = 'p:' + p.id; og.appendChild(o); }); ts.appendChild(og); }
      if (plan && (plan.jobs || []).length) { const og = h('optgroup'); og.label = t('pl_jobs'); plan.jobs.forEach((j) => { const o = h('option', '', j.name); o.value = 'j:' + j.id; og.appendChild(o); }); ts.appendChild(og); }
      ts.value = d.target || ''; ts.onchange = () => { d.target = ts.value; if (!d.title) { d.title = tgLabel(d.target); refI.value = d.title; } changed(false); };
      const refI = h('input'); refI.maxLength = 120; refI.placeholder = t('bk_ref_ph'); refI.value = d.title || ''; refI.oninput = () => { d.title = refI.value; changed(false); };
      const noI = h('input'); noI.maxLength = 30; noI.value = d.no; noI.oninput = () => { d.no = noI.value.trim(); title.textContent = `${t(isQ ? 'bk_quote' : 'bk_invoice')} ${d.no}`; changed(false); };
      const dateI = h('input'); dateI.type = 'date'; dateI.value = d.date; dateI.onchange = () => { d.date = dateI.value; changed(false); };
      const dueI = h('input'); dueI.type = 'date'; dueI.value = isQ ? d.valid : d.due; dueI.onchange = () => { if (isQ) d.valid = dueI.value; else d.due = dueI.value; changed(false); };
      const cl = lab(t('bk_client'), cs); cl.appendChild(cinfo);
      g.append(cl, lab(t('bk_project'), ts), lab(t('bk_ref'), refI), lab(t('bk_no'), noI), lab(t('bk_date'), dateI), lab(t(isQ ? 'bk_valid' : 'bk_due'), dueI));
      card.appendChild(g); main.appendChild(card);

      // Lines
      const lc = h('section', 'ov-card');
      const lh = h('div', 'ov-card-head'); lh.appendChild(h('h2', '', t('bk_lines')));
      const fill = h('button', 'btn ghost small', '⇣ ' + t('bk_fill')); fill.type = 'button'; fill.onclick = () => fillDialog(d);
      lh.appendChild(fill); lc.appendChild(lh);
      const table = h('table', 'bk-lines');
      table.innerHTML = `<thead><tr><th>${t('bk_desc')}</th><th class="n">${t('bk_qty')}</th><th>${t('bk_unit')}</th><th class="n">${t('bk_rate')}</th><th class="n">${t('bk_amount')}</th><th></th></tr></thead>`;
      const tb = h('tbody'); table.appendChild(tb);
      const totals = h('div', 'bk-totals');
      const recalc = () => {
        tb.querySelectorAll('tr[data-id]').forEach((tr) => { const l = d.lines.find((x) => x.id === tr.dataset.id); const a = tr.querySelector('.bk-amt'); if (l && a && !l.head) a.textContent = rand(num(l.qty === '' ? 1 : l.qty) * num(l.rate)); });
        drawTotals();
      };
      const drawLines = () => {
        tb.innerHTML = '';
        d.lines.forEach((l, i) => {
          const tr = h('tr', l.head ? 'bk-head' : ''); tr.dataset.id = l.id;
          const inp = (key, type, cls, ph) => { const x = h('input', cls || ''); if (type) x.type = type; if (type === 'number') { x.step = 'any'; x.min = 0; } x.placeholder = ph || ''; x.value = l[key] == null ? '' : l[key]; x.disabled = ro; x.oninput = () => { l[key] = type === 'number' ? x.value : x.value; changed(false); recalc(); }; return x; };
          const move = (dir) => { const j = i + dir; if (j < 0 || j >= d.lines.length) return; [d.lines[i], d.lines[j]] = [d.lines[j], d.lines[i]]; changed(false); drawLines(); recalc(); };
          const tools = h('td', 'gr-tools');
          if (!ro) { [['↑', () => move(-1)], ['↓', () => move(1)], ['✕', () => { d.lines.splice(i, 1); changed(false); drawLines(); recalc(); }]].forEach(([s, fn]) => { const b = h('button', 'icon', s); b.type = 'button'; b.onclick = fn; tools.appendChild(b); }); }
          if (l.head) { const td = h('td'); td.colSpan = 5; td.appendChild(inp('desc', null, 'bk-hin', t('bk_heading_ph'))); tr.append(td, tools); }
          else {
            const us = h('select'); UNITS.forEach((u) => { const o = h('option', '', t('unit_' + u)); o.value = u; us.appendChild(o); }); us.value = UNITS.includes(l.unit) ? l.unit : 'item'; us.disabled = ro; us.onchange = () => { l.unit = us.value; changed(false); };
            const c1 = h('td'); c1.appendChild(inp('desc', null, 'bk-din', t('bk_desc_ph')));
            const c2 = h('td', 'n'); c2.appendChild(inp('qty', 'number', 'bk-nin'));
            const c3 = h('td'); c3.appendChild(us);
            const c4 = h('td', 'n'); c4.appendChild(inp('rate', 'number', 'bk-rin', '0.00'));
            tr.append(c1, c2, c3, c4, h('td', 'n bk-amt', ''), tools);
          }
          tb.appendChild(tr);
        });
      };
      drawLines();
      lc.appendChild(table);
      if (!ro) {
        const row = h('div', 'rq-actions');
        const al = h('button', 'btn ghost small', '+ ' + t('bk_add_line')); al.type = 'button'; al.onclick = () => { d.lines.push({ id: Production.newId(), desc: '', qty: 1, unit: 'day', rate: '' }); changed(false); drawLines(); recalc(); const ins = tb.querySelectorAll('.bk-din'); if (ins.length) ins[ins.length - 1].focus(); };
        const ah = h('button', 'btn ghost small', '+ ' + t('bk_add_head')); ah.type = 'button'; ah.onclick = () => { d.lines.push({ id: Production.newId(), head: true, desc: '' }); changed(false); drawLines(); recalc(); const ins = tb.querySelectorAll('.bk-hin'); if (ins.length) ins[ins.length - 1].focus(); };
        row.append(al, ah); lc.appendChild(row);
      }
      main.appendChild(lc);
      // Notes
      const nc = h('section', 'ov-card');
      const notes = h('textarea'); notes.rows = 4; notes.maxLength = 2000; notes.placeholder = t('bk_notes_ph'); notes.value = d.notes || ''; notes.disabled = ro; notes.oninput = () => { d.notes = notes.value; changed(false); };
      nc.append(h('div', 'ov-card-head'), notes); nc.firstChild.appendChild(h('h2', '', t('bk_notes'))); main.appendChild(nc);

      // Totals + payments (side)
      const tc = h('section', 'ov-card'); tc.appendChild(totals); side.appendChild(tc);
      const drawTotals = () => {
        const c = calc(d);
        totals.innerHTML = '';
        const row = (label, v, cls) => { const r = h('div', 'bk-trow ' + (cls || '')); r.append(h('span', '', label), h('b', '', v)); totals.appendChild(r); };
        row(t('bk_subtotal'), rand(c.sub));
        const dl = h('label', 'bk-trow bk-disc'); const di = h('input'); di.type = 'number'; di.min = 0; di.max = 100; di.step = 'any'; di.placeholder = '0'; di.value = d.discount || ''; di.disabled = ro;
        di.onchange = () => { d.discount = di.value; changed(false); drawTotals(); };
        dl.append(h('span', '', t('bk_discount')), di, h('b', '', c.disc ? '−' + rand(c.disc) : '')); totals.appendChild(dl);
        const vl = h('label', 'bk-trow bk-vat'); const vc = h('input'); vc.type = 'checkbox'; vc.checked = !!d.vat; vc.disabled = ro;
        vc.onchange = () => { d.vat = vc.checked; if (!d.vatRate) d.vatRate = num(S().vat) || 15; changed(false); drawTotals(); };
        const vs = h('span'); vs.append(vc, ' ' + t('bk_vat', { n: num(d.vatRate) || 15 })); vl.append(vs, h('b', '', c.vat ? rand(c.vat) : '–')); totals.appendChild(vl);
        row(t('bk_total'), rand(c.total), 'big');
        if (!isQ && c.paid) { row(t('bk_paid'), '−' + rand(c.paid)); row(t('bk_balance'), rand(c.balance), 'big' + (c.balance > 0 && st() === 'overdue' ? ' late' : '')); }
        d.totalCache = c.total;
      };
      recalc(); // fills the line amounts and the totals
      if (!isQ && (d.payments || []).length) {
        const pc = h('section', 'ov-card'); pc.appendChild(h('div', 'ov-card-head')).appendChild(h('h2', '', t('bk_payments')));
        d.payments.forEach((p) => {
          const r = h('div', 'go-row'); const tx = h('span', 'go-t'); tx.append(h('b', '', rand(p.amount)), h('small', '', [fmtDate(p.date), p.note].filter(Boolean).join(' · ')));
          const x = h('button', 'icon', '✕'); x.type = 'button'; x.title = t('delete'); x.onclick = () => { d.payments = d.payments.filter((y) => y !== p); if (d.status === 'paid') d.status = 'sent'; changed(); };
          r.append(tx, x); pc.appendChild(r);
        });
        side.appendChild(pc);
      }
      const help = h('section', 'ov-card ov-tip'); help.append(h('div', 'ov-tip-k', '💡 ' + t('ov_tip')), h('p', '', t(isQ ? 'bk_tip_q' : 'bk_tip_i'))); side.appendChild(help);
    }

    // ---------- Dialogs ----------
    function newClient(done) {
      const f = h('div', 'form gr-edit');
      const x = { name: '', company: '', email: '', vat: '', address: '' };
      const field = (key, label, type, ph) => { const l = h('label'); const i = h(type === 'area' ? 'textarea' : 'input'); if (type && type !== 'area') i.type = type; if (type === 'area') i.rows = 2; i.placeholder = ph || ''; i.oninput = () => { x[key] = i.value; }; l.append(h('span', '', label), i); return l; };
      const grid = (...els) => { const g = h('div', 'gr-grid'); g.append(...els); return g; };
      const nm = field('name', t('bk_contact_name'), null, t('ab_name_ph'));
      f.append(grid(field('company', t('ab_company'), null, t('ab_company_ph')), nm), grid(field('email', t('ab_email'), 'email'), field('vat', t('ab_vat'))), field('address', t('ab_address'), 'area', t('ab_address_ph')), h('p', 'muted small', t('bk_new_client_hint')));
      App.dialog(t('bk_new_client'), f, t('save'), () => {
        if (!x.name.trim() && !x.company.trim()) { nm.querySelector('input').focus(); throw Object.assign(new Error('name'), { code: 'gear_name' }); }
        const p = { id: Production.newId(), type: 'client', name: (x.name || x.company).trim().slice(0, 80), company: x.company.trim().slice(0, 100), role: '', skills: '', email: x.email.trim(), phone: '', rate: '', unit: 'day', vat: x.vat.trim(), address: x.address.slice(0, 300), notes: '', fav: false };
        people().push(p); peopleSaver.changed(); done(p);
      }).el.classList.add('wide');
      setTimeout(() => f.querySelector('input').focus(), 30);
    }
    function paymentDialog(d) {
      const c = calc(d);
      const f = h('div', 'form');
      const g = h('div', 'gr-grid');
      const al = h('label'); const amt = h('input'); amt.type = 'number'; amt.step = 'any'; amt.min = 0; amt.value = c.balance; al.append(h('span', '', t('bk_pay_amount')), amt);
      const dl = h('label'); const date = h('input'); date.type = 'date'; date.value = today; dl.append(h('span', '', t('bk_pay_date')), date);
      g.append(al, dl); f.appendChild(g);
      const nl = h('label'); const note = h('input'); note.maxLength = 120; note.placeholder = t('bk_pay_note_ph'); nl.append(h('span', '', t('ab_notes')), note); f.appendChild(nl);
      f.appendChild(h('p', 'muted small', t('bk_pay_left', { v: rand(c.balance) })));
      App.dialog(t('bk_payment'), f, t('save'), () => {
        const n = r2(num(amt.value)); if (!(n > 0)) { amt.focus(); throw Object.assign(new Error('amount'), { code: 'gear_amount' }); }
        (d.payments = d.payments || []).push({ id: Production.newId(), date: date.value || today, amount: n, note: note.value.trim() });
        if (calc(d).balance <= 0) { d.status = 'paid'; Production.toast(t('bk_paid_done', { n: d.no })); }
        changed();
      });
      setTimeout(() => { amt.focus(); amt.select(); }, 30);
    }
    function toInvoice(q) {
      const inv = newDoc('i', { client: q.client, target: q.target, title: q.title, lines: q.lines.map((l) => ({ ...l, id: Production.newId() })), discount: q.discount, vat: q.vat, vatRate: q.vatRate, fromQuote: q.no });
      q.invoiceId = inv.id; q.status = 'accepted'; changed();
      Production.toast(t('bk_converted', { n: inv.no }));
    }
    function duplicate(k, d) {
      const copy = newDoc(k, { client: d.client, target: d.target, title: d.title, lines: d.lines.map((l) => ({ ...l, id: Production.newId() })), discount: d.discount, vat: d.vat, vatRate: d.vatRate, notes: d.notes });
      Production.toast(t('bk_duplicated', { n: copy.no }));
    }
    function settingsDialog() {
      const s = { ...S() };
      const f = h('div', 'form gr-edit');
      const grid = (...els) => { const g = h('div', 'gr-grid'); g.append(...els); return g; };
      const field = (key, label, type, ph) => { const l = h('label'); const i = h(type === 'area' ? 'textarea' : 'input'); if (type && type !== 'area') i.type = type; if (type === 'area') i.rows = 3; i.placeholder = ph || ''; i.value = s[key] == null ? '' : s[key]; i.oninput = () => { s[key] = i.value; }; l.append(h('span', '', label), i); return l; };
      const vl = h('label', 'chk'); const vc = h('input'); vc.type = 'checkbox'; vc.checked = !!s.vatOn; vc.onchange = () => { s.vatOn = vc.checked; }; vl.append(vc, h('span', '', t('bk_s_vat_on')));
      f.append(vl, grid(field('vat', t('bk_s_vat'), 'number', '15'), field('terms', t('bk_s_terms'), 'number', '30'), field('valid', t('bk_s_valid'), 'number', '30')),
        grid(field('iPrefix', t('bk_s_iprefix'), null, 'INV-'), field('iNext', t('bk_s_inext'), 'number', '1'), field('qPrefix', t('bk_s_qprefix'), null, 'Q-'), field('qNext', t('bk_s_qnext'), 'number', '1')),
        field('notesI', t('bk_s_notes_i'), 'area', t('bk_s_notes_i_ph')), field('notesQ', t('bk_s_notes_q'), 'area', t('bk_s_notes_q_ph')));
      const a = h('a', 'small', t('bk_s_company') + ' →'); a.href = '#/company'; f.appendChild(a);
      const close = App.dialog(t('bk_settings'), f, t('save'), () => {
        B().settings = { ...s, vat: num(s.vat) || 15, terms: Math.max(0, Math.round(num(s.terms))), valid: Math.max(0, Math.round(num(s.valid))), qNext: Math.max(1, Math.round(num(s.qNext)) || 1), iNext: Math.max(1, Math.round(num(s.iNext)) || 1), qPrefix: String(s.qPrefix || '').slice(0, 10), iPrefix: String(s.iPrefix || '').slice(0, 10) };
        changed();
      });
      a.onclick = () => close();
      close.el.classList.add('wide');
    }
    // Fill lines from the project budget, or from crew and gear booked in the planner
    function fillDialog(d) {
      if (!d.target) { Production.toast(t('bk_fill_need')); return; }
      const f = h('div', 'form');
      f.appendChild(h('p', 'muted small', t('bk_fill_hint', { t: tgLabel(d.target) })));
      const opts = [];
      if (d.target.startsWith('p:')) opts.push(['budget', 'bk_fill_budget']);
      opts.push(['bookings', 'bk_fill_bookings']);
      const sel = h('div', 'bk-fillopts');
      opts.forEach(([v, k], i) => { const l = h('label', 'chk'); const r = h('input'); r.type = 'radio'; r.name = 'bkfill'; r.value = v; r.checked = i === 0; l.append(r, h('span', '', t(k))); sel.appendChild(l); });
      f.appendChild(sel);
      const rl = h('label', 'chk'); const rep = h('input'); rep.type = 'checkbox'; rl.append(rep, h('span', '', t('bk_fill_replace'))); f.appendChild(rl);
      App.dialog(t('bk_fill'), f, t('bk_fill_go'), async () => {
        const how = sel.querySelector('input:checked').value;
        let lines = [];
        if (how === 'budget') {
          const r = await Store.loadDoc(d.target.slice(2), 'budget');
          const bud = (r && r.data) || {};
          (bud.sections || []).filter((s) => (s.lines || []).some((l) => num(l.rate))).forEach((s) => {
            lines.push({ id: Production.newId(), head: true, desc: s.name || '' });
            s.lines.filter((l) => num(l.rate)).forEach((l) => lines.push({ id: Production.newId(), desc: l.desc || '', qty: l.qty || (l.unit === 'flat' ? 1 : ''), unit: UNITS.includes(l.unit) ? l.unit : 'item', rate: num(l.rate) }));
          });
        } else lines = fromBookings(d.target);
        if (!lines.length) { Production.toast(t('bk_fill_nothing')); return; }
        const blank = d.lines.every((l) => !String(l.desc || '').trim() && !num(l.rate));
        d.lines = rep.checked || blank ? lines : [...d.lines, ...lines];
        changed();
        Production.toast(t('bk_fill_done', { n: lines.filter((l) => !l.head).length }));
      });
    }
    function fromBookings(tg) {
      const hol = (s) => { try { return window.Planner && Planner.holidays ? !!Planner.holidays(Number(s.slice(0, 4)))[s] : false; } catch (e) { return false; } };
      const workdays = (a, b) => { let n = 0; for (let x = a; x <= (b || a) && n < 400; x = addDays(x, 1)) { const g = parse(x).getDay(); if (g !== 0 && g !== 6 && !hol(x)) n++; } return n; };
      const alldays = (a, b) => Math.max(1, Math.round((parse(b || a) - parse(a)) / 86400000) + 1);
      const match = (b) => (tg.startsWith('p:') ? String(b.project) === tg.slice(2) : b.job === tg.slice(2));
      const bk = ((plan && plan.bookings) || []).filter((b) => match(b) && b.status !== 'declined');
      const crew = new Map(), gear = new Map();
      bk.forEach((b) => {
        if (b.gear) { const g = ((plan.gear || []).find((x) => x.id === b.gear)) || {}; const key = b.gear; const cur = gear.get(key) || { name: g.name || '?', rate: num(g.rate), qty: 0 }; cur.qty += alldays(b.start, b.end) * Math.max(1, num(b.units) || 1); gear.set(key, cur); return; }
        const m = ((plan.team || []).find((x) => (x.name || '').toLowerCase() === String(b.person || '').toLowerCase())) || people().find((p) => p.name.toLowerCase() === String(b.person || '').toLowerCase()) || {};
        const unit = m.unit === 'hour' ? 'hour' : 'day';
        const days = workdays(b.start, b.end);
        const cur = crew.get(b.person) || { name: b.person, role: m.role || '', rate: num(m.rate), unit, qty: 0 };
        cur.qty += unit === 'hour' ? days * (num(b.hours) || 8) : days; crew.set(b.person, cur);
      });
      const out = [];
      if (crew.size) { out.push({ id: Production.newId(), head: true, desc: t('bk_crew') }); crew.forEach((c) => out.push({ id: Production.newId(), desc: c.role ? `${c.role} (${c.name})` : c.name, qty: c.qty, unit: c.unit, rate: c.rate || '' })); }
      if (gear.size) { out.push({ id: Production.newId(), head: true, desc: t('bk_gear') }); gear.forEach((g) => out.push({ id: Production.newId(), desc: g.name, qty: g.qty, unit: 'day', rate: g.rate || '' })); }
      return out;
    }

    // ---------- PDF (print) and email ----------
    function printDoc(k, d) {
      const isQ = k === 'q', c = calc(d), p = company || {}, cl = personOf(d.client) || {};
      const box = h('div', 'inv');
      const top = h('div', 'inv-top');
      const me = h('div', 'inv-me');
      if (p.logo) { const img = h('img', 'inv-logo'); img.src = Store.userFileUrl(p.logo); img.alt = ''; me.appendChild(img); }
      me.append(h('b', 'inv-co', p.name || ''));
      [p.trading ? t('co_trading_as', { n: p.trading }) : '', p.reg ? t('co_reg') + ': ' + p.reg : '', p.vat ? t('co_vat') + ': ' + p.vat : '', p.address, [p.phone, p.email].filter(Boolean).join(' · '), p.website].filter(Boolean).forEach((x) => me.appendChild(h('div', '', x)));
      const meta = h('div', 'inv-meta');
      meta.append(h('h1', '', isQ ? t('bk_pdf_quote') : d.vat && p.vat ? t('bk_pdf_tax_invoice') : t('bk_pdf_invoice')));
      [[t('bk_no'), d.no], [t('bk_date'), fmtDate(d.date)], [t(isQ ? 'bk_valid' : 'bk_due'), fmtDate(isQ ? d.valid : d.due)], [t('bk_ref'), d.title]].filter(([, v]) => v).forEach(([a, b]) => { const r = h('div', 'inv-mrow'); r.append(h('span', '', a), h('b', '', b)); meta.appendChild(r); });
      top.append(me, meta); box.appendChild(top);
      const to = h('div', 'inv-to'); to.append(h('small', '', t(isQ ? 'bk_pdf_for' : 'bk_pdf_to')), h('b', '', cl.company || cl.name || ''));
      [cl.company && cl.name !== cl.company ? t('bk_pdf_attn', { n: cl.name }) : '', cl.address, cl.vat ? t('co_vat') + ': ' + cl.vat : '', cl.email].filter(Boolean).forEach((x) => to.appendChild(h('div', '', x)));
      box.appendChild(to);
      const tbl = h('table', 'inv-lines');
      tbl.innerHTML = `<thead><tr><th>${t('bk_desc')}</th><th class="n">${t('bk_qty')}</th><th class="n">${t('bk_rate')}</th><th class="n">${t('bk_amount')}</th></tr></thead>`;
      const tb = h('tbody'); tbl.appendChild(tb);
      d.lines.forEach((l) => {
        const tr = h('tr', l.head ? 'inv-h' : '');
        if (l.head) { const td = h('td', '', l.desc || ''); td.colSpan = 4; tr.appendChild(td); }
        else if (String(l.desc || '').trim() || num(l.rate)) { const q = l.qty === '' || l.qty == null ? 1 : num(l.qty); tr.append(h('td', '', l.desc || ''), h('td', 'n', `${q} ${t('unit_' + (l.unit || 'item'))}`), h('td', 'n', rand(l.rate)), h('td', 'n', rand(q * num(l.rate)))); }
        if (tr.childNodes.length) tb.appendChild(tr);
      });
      box.appendChild(tbl);
      const tt = h('div', 'inv-totals');
      const row = (a, b, cls) => { const r = h('div', 'inv-trow ' + (cls || '')); r.append(h('span', '', a), h('b', '', b)); tt.appendChild(r); };
      row(t('bk_subtotal'), rand(c.sub));
      if (c.disc) row(t('bk_discount_n', { n: num(d.discount) }), '−' + rand(c.disc));
      if (d.vat) row(t('bk_vat', { n: num(d.vatRate) || 15 }), rand(c.vat));
      row(t('bk_total'), rand(c.total), 'big');
      if (!isQ && c.paid) { row(t('bk_paid'), '−' + rand(c.paid)); row(t('bk_balance'), rand(c.balance), 'big'); }
      box.appendChild(tt);
      const b = p.bank || {};
      if (!isQ && (b.bank || b.account)) {
        const bank = h('div', 'inv-bank'); bank.appendChild(h('b', '', t('co_bank')));
        [[t('co_bank_name'), b.bank], [t('co_holder'), b.holder], [t('co_account'), b.account], [t('co_branch'), b.branch], [t('co_acc_type'), b.type], [t('bk_pdf_ref'), d.no]].filter(([, v]) => v).forEach(([x, y]) => bank.appendChild(h('div', '', `${x}: ${y}`)));
        box.appendChild(bank);
      }
      if (d.notes) box.appendChild(h('div', 'inv-notes', d.notes));
      Production.printNode(box, INV_CSS, `${d.no} ${cl.company || cl.name || ''}`.trim());
    }
    function emailDoc(k, d) {
      const cl = personOf(d.client) || {}, c = calc(d), p = company || {};
      if (!cl.email) { Production.toast(t('bk_no_email')); return; }
      const subject = t(k === 'q' ? 'bk_mail_subj_q' : 'bk_mail_subj_i', { n: d.no, c: p.name || '' });
      const bodyTxt = t(k === 'q' ? 'bk_mail_body_q' : 'bk_mail_body_i', { name: (cl.name || '').split(' ')[0], n: d.no, v: rand(k === 'q' ? c.total : c.balance), d: fmtDate(k === 'q' ? d.valid : d.due), me: p.name || '' });
      window.location.href = `mailto:${encodeURIComponent(cl.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyTxt)}`;
      Production.toast(t('bk_mail_attach'));
    }

    function draw() {
      if (state.open) {
        const d = listOf(state.tab).find((x) => x.id === state.open);
        if (d) return drawEditor(state.tab, d);
        state.open = null;
      }
      drawList();
    }

    (async () => {
      try {
        const [co, pj, pl] = await Promise.all([
          Store.loadUserDoc('company').then((r) => (r.data && r.data.profile) || {}).catch(() => ({})),
          Store.planner().catch(() => []),
          Store.loadUserDoc('planner').then((r) => r.data).catch(() => null),
          saver.load(() => ({ settings: { ...DEFAULTS }, quotes: [], invoices: [] })),
          peopleSaver.load(() => ({ people: [] })),
        ]);
        company = co; projects = pj || []; plan = pl;
      } catch (e) { root.innerHTML = ''; root.appendChild(h('p', 'error', Production.errText(e))); return; }
      if (!pane.isConnected) return;
      // "New quote" from a client in the address book
      let pre = null; try { pre = sessionStorage.getItem('draaiboek_new_quote'); sessionStorage.removeItem('draaiboek_new_quote'); } catch (e) { /* storage off */ }
      if (pre && pre.startsWith('{')) { try { const o = JSON.parse(pre); if (personOf(o.client)) { newDoc('q', { client: o.client, title: o.title || '', deal: o.deal || '' }); return; } } catch (e) { /* ignore */ } }
      if (pre && personOf(pre)) { newDoc('q', { client: pre }); return; }
      draw();
    })();

    return { relabel() { if (saver.data) draw(); }, flush: () => Promise.all([saver.flush(), peopleSaver.flush()]), destroy() { saver.flush(); peopleSaver.flush(); } };
  }

  const INV_CSS = `.print-generic .inv{font:11px/1.45 Inter,Arial,sans-serif;color:#1d2433;max-width:180mm;margin:0 auto}
.inv-top{display:flex;justify-content:space-between;gap:20px;border-bottom:2px solid #1d2433;padding-bottom:12px;margin-bottom:14px}
.inv-logo{max-height:60px;max-width:180px;display:block;margin-bottom:8px}.inv-co{font-size:14px;display:block;margin-bottom:2px}
.inv-meta{text-align:right}.inv-meta h1{font:800 22px Inter,Arial,sans-serif;letter-spacing:.06em;margin:0 0 8px}.inv-mrow{display:flex;justify-content:flex-end;gap:12px}.inv-mrow span{color:#666}
.inv-to{margin-bottom:14px}.inv-to small{display:block;text-transform:uppercase;letter-spacing:.08em;color:#666;font-size:9px}.inv-to b{font-size:13px}
.inv-lines{width:100%;border-collapse:collapse;margin-bottom:10px}.inv-lines th{text-align:left;border-bottom:1px solid #1d2433;padding:5px 4px;font-size:10px;text-transform:uppercase;letter-spacing:.05em}
.inv-lines td{padding:5px 4px;border-bottom:1px solid #e3e6ec}.inv-lines .n{text-align:right;white-space:nowrap}.inv-h td{font-weight:700;background:#f4f5f9}
.inv-totals{margin-left:auto;width:75mm}.inv-trow{display:flex;justify-content:space-between;padding:3px 0}.inv-trow.big{border-top:1px solid #1d2433;font-size:13px;margin-top:3px;padding-top:6px}
.inv-bank{margin-top:16px;padding:10px;border:1px solid #dde2ea;border-radius:6px;width:90mm}.inv-bank b{display:block;margin-bottom:3px}
.inv-notes{margin-top:14px;white-space:pre-wrap;color:#444}.inv-me div,.inv-to div{white-space:pre-line}`;

  window.Books = { mount, calc, shown, rand };
})();
