// Draaiboek: clients pipeline (home tab #/pipeline). Follow every job from first call to won or lost.
// Data (user doc 'pipeline'): { deals: [{ id, title, client (address book id), stage, value, prob, expected, follow, next, source, notes,
//   target ('p:id' when won), lost, log: [{ at, text }], created, updated }] }
// Quotes link back through books quotes with { deal: id }. Clients view adds what each client was invoiced (books doc).
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const STAGES = ['lead', 'pitched', 'quoted', 'negotiating', 'won', 'lost'];
  const PROB = { lead: 10, pitched: 25, quoted: 50, negotiating: 75, won: 100, lost: 0 };
  const COLORS = { lead: '#64748b', pitched: '#38bdf8', quoted: '#6366f1', negotiating: '#f59e0b', won: '#10b981', lost: '#ef4444' };
  const SOURCES = ['referral', 'repeat', 'website', 'social', 'tender', 'network', 'other'];
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parse = (s) => new Date(s + 'T12:00:00');
  const loc = () => (I18N.lang === 'af' ? 'af-ZA' : 'en-ZA');
  const fmtDay = (s) => (s ? parse(s).toLocaleDateString(loc(), { day: 'numeric', month: 'short' }) : '');
  const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0; };
  const rands = (n) => 'R ' + Math.round(n || 0).toLocaleString('en-ZA').replace(/[, ]/g, ' ');
  const probOf = (d) => (d.prob === '' || d.prob == null ? PROB[d.stage] : Math.max(0, Math.min(100, num(d.prob))));

  function mount(pane) {
    pane.innerHTML = '';
    const root = h('div', 'dash pp');
    pane.appendChild(root);
    const today = iso(new Date());
    const state = { view: 'board', q: '' };
    try { if (localStorage.getItem('draaiboek_pp_view') === 'clients') state.view = 'clients'; } catch (e) { /* storage off */ }
    const status = h('span', 'se-status');
    const saver = Production.docSaver(null, 'pipeline', status, () => draw());
    const peopleSaver = Production.docSaver(null, 'people', h('span'), () => draw());
    const deals = () => saver.data.deals || (saver.data.deals = []);
    const people = () => peopleSaver.data.people || (peopleSaver.data.people = []);
    const personOf = (id) => people().find((p) => p.id === id);
    const clientName = (d) => { const p = personOf(d.client); return p ? p.company || p.name : ''; };
    let books = {}, projects = [];
    const changed = (redraw = true) => { saver.changed(); if (redraw) draw(); };
    const quotesOf = (d) => (books.quotes || []).filter((q) => q.deal === d.id);

    function head() {
      const hd = h('div', 'dash-head');
      const ht = h('div'); ht.append(h('h1', '', t('home_pipeline')), h('p', 'muted small gr-sub', t('pp_sub')));
      const acts = h('div', 'dash-actions'); const nb = h('button', 'btn', '+ ' + t('pp_new')); nb.onclick = () => edit(null, 'lead');
      acts.append(status, nb); hd.append(ht, acts); root.appendChild(hd);
      const open = deals().filter((d) => !['won', 'lost'].includes(d.stage));
      const year = today.slice(0, 4);
      const won = deals().filter((d) => d.stage === 'won' && String(d.closed || d.updated_d || '').startsWith(year));
      const closed = deals().filter((d) => ['won', 'lost'].includes(d.stage) && String(d.closed || '').startsWith(year));
      const stats = h('div', 'ov-stats gr-stats');
      const tile = (icon, n, label, cls) => { const x = h('div', 'ov-stat' + (cls ? ' ' + cls : '')); x.append(h('span', 'ov-si', icon), h('b', '', n), h('span', '', label)); return x; };
      const follow = open.filter((d) => d.follow && d.follow <= today).length;
      stats.append(tile('◎', rands(open.reduce((a, d) => a + num(d.value), 0)), t('pp_open', { n: open.length })),
        tile('⚖', rands(open.reduce((a, d) => a + num(d.value) * probOf(d) / 100, 0)), t('pp_weighted')),
        tile('🏆', rands(won.reduce((a, d) => a + num(d.value), 0)), t('pp_won_year', { y: year })),
        tile('%', closed.length ? Math.round(closed.filter((d) => d.stage === 'won').length / closed.length * 100) + '%' : '–', t('pp_winrate')),
        tile('☎', String(follow), t('pp_follow_due'), follow ? 'warn' : ''));
      root.appendChild(stats);
      const tabs = h('div', 'gr-views');
      [['board', 'pp_board'], ['clients', 'pp_clients']].forEach(([v, k]) => { const b = h('button', 'gr-view' + (state.view === v ? ' on' : '')); b.type = 'button'; b.dataset.v = v; b.textContent = t(k); b.onclick = () => { state.view = v; try { localStorage.setItem('draaiboek_pp_view', v); } catch (e) { /* storage off */ } draw(); }; tabs.appendChild(b); });
      root.appendChild(tabs);
    }

    // ---------- Board ----------
    function drawBoard() {
      if (!deals().length) {
        const e = h('div', 'empty gr-empty'); e.append(h('div', 'clap', '◎'), h('h2', '', t('pp_empty_title')), h('p', 'muted', t('pp_empty_body')));
        const row = h('div', 'rq-actions'); const b = h('button', 'btn', '+ ' + t('pp_new')); b.onclick = () => edit(null, 'lead'); row.appendChild(b); e.appendChild(row);
        root.appendChild(e); return;
      }
      const q = h('input', 'gr-q pp-q'); q.type = 'search'; q.placeholder = t('pp_search'); q.value = state.q; q.oninput = () => { state.q = q.value; drawCols(); };
      root.appendChild(q);
      const board = h('div', 'pp-board'); root.appendChild(board);
      const drawCols = () => {
        board.innerHTML = '';
        const term = state.q.trim().toLowerCase();
        STAGES.forEach((st) => {
          const items = deals().filter((d) => d.stage === st && (!term || [d.title, clientName(d), d.next, d.notes].join(' ').toLowerCase().includes(term)))
            .sort((a, b) => (a.follow || a.expected || '9').localeCompare(b.follow || b.expected || '9'));
          const col = h('div', 'pp-col'); col.dataset.st = st; col.style.setProperty('--cc', COLORS[st]);
          const hd = h('div', 'pp-colhead'); hd.append(h('b', '', t('pps_' + st)), h('small', '', `${items.length} · ${rands(items.reduce((a, d) => a + num(d.value), 0))}`));
          col.appendChild(hd);
          const list = h('div', 'pp-cards');
          items.forEach((d) => {
            const card = h('div', 'pp-card'); card.draggable = true; card.dataset.id = d.id;
            card.append(h('b', '', d.title || t('pp_untitled')));
            if (clientName(d)) card.append(h('small', 'pp-client', clientName(d)));
            const meta = h('div', 'pp-meta');
            if (num(d.value)) meta.append(h('span', 'pp-val', rands(d.value)));
            if (!['won', 'lost'].includes(st)) meta.append(h('span', 'muted', probOf(d) + '%'));
            if (d.follow && !['won', 'lost'].includes(st)) meta.append(h('span', 'pp-follow' + (d.follow < today ? ' late' : d.follow === today ? ' today' : ''), '☎ ' + (d.follow === today ? t('ov_today') : fmtDay(d.follow))));
            else if (d.expected && !['won', 'lost'].includes(st)) meta.append(h('span', 'muted', '⚑ ' + fmtDay(d.expected)));
            if (quotesOf(d).length) meta.append(h('span', 'muted', '🧾 ' + quotesOf(d).map((x) => x.no).join(', ')));
            card.appendChild(meta);
            if (d.next && !['won', 'lost'].includes(st)) card.append(h('div', 'pp-next', '→ ' + d.next));
            if (st === 'lost' && d.lost) card.append(h('div', 'pp-next muted', d.lost));
            card.onclick = () => edit(d);
            card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', d.id); card.classList.add('drag'); });
            card.addEventListener('dragend', () => card.classList.remove('drag'));
            list.appendChild(card);
          });
          const add = h('button', 'pp-add', '+ ' + t('pp_add_here')); add.type = 'button'; add.onclick = () => edit(null, st);
          col.append(list, add);
          col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('over'); });
          col.addEventListener('dragleave', () => col.classList.remove('over'));
          col.addEventListener('drop', (e) => { e.preventDefault(); col.classList.remove('over'); const d = deals().find((x) => x.id === e.dataTransfer.getData('text/plain')); if (d && d.stage !== st) moveTo(d, st); });
          board.appendChild(col);
        });
      };
      drawCols();
    }
    function moveTo(d, st) {
      const from = d.stage;
      d.stage = st; d.prob = ''; d.updated = Date.now();
      if (['won', 'lost'].includes(st)) d.closed = today; else d.closed = '';
      (d.log = d.log || []).push({ at: Date.now(), text: t('pp_log_moved', { a: t('pps_' + from), b: t('pps_' + st) }) });
      changed();
      if (st === 'won') wonDialog(d);
      if (st === 'lost') lostDialog(d);
    }
    function wonDialog(d) {
      if (d.target) { Production.toast(t('pp_won_toast')); return; }
      const f = h('div', 'form'); f.append(h('p', '', t('pp_won_q', { n: d.title })));
      App.dialog('🏆 ' + t('pp_won_t'), f, t('pp_make_project'), async () => {
        try {
          const p = await Store.createProject({ title: d.title || clientName(d) || t('pp_untitled'), kind: 'commercial' }).catch(() => Store.createProject({ title: d.title || clientName(d) || t('pp_untitled') }));
          d.target = 'p:' + p.id; changed();
          Production.toast(t('pp_project_made', { n: p.title }));
        } catch (e) { Production.toast(Production.errText(e)); }
      });
    }
    function lostDialog(d) {
      const f = h('div', 'form'); const l = h('label'); const i = h('input'); i.maxLength = 160; i.placeholder = t('pp_lost_ph'); l.append(h('span', '', t('pp_lost_why')), i); f.appendChild(l);
      App.dialog(t('pp_lost_t'), f, t('save'), () => { d.lost = i.value.trim(); changed(); });
      setTimeout(() => i.focus(), 30);
    }

    // ---------- Clients ----------
    function drawClients() {
      const rows = new Map();
      people().filter((p) => p.type === 'client').forEach((p) => rows.set(p.id, { p, open: 0, won: 0, invoiced: 0, owed: 0, last: 0, count: 0 }));
      deals().forEach((d) => { if (!d.client) return; const p = personOf(d.client); if (!p) return; const r = rows.get(d.client) || { p, open: 0, won: 0, invoiced: 0, owed: 0, last: 0, count: 0 }; rows.set(d.client, r); r.count++; if (d.stage === 'won') r.won += num(d.value); else if (d.stage !== 'lost') r.open += num(d.value); r.last = Math.max(r.last, d.updated || d.created || 0); });
      (books.invoices || []).filter((i) => i.status !== 'draft' && i.status !== 'cancelled' && i.client).forEach((i) => { const p = personOf(i.client); if (!p) return; const r = rows.get(i.client) || { p, open: 0, won: 0, invoiced: 0, owed: 0, last: 0, count: 0 }; rows.set(i.client, r); const c = window.Books ? Books.calc(i) : { total: i.totalCache || 0, balance: 0 }; r.invoiced += c.total; if (i.status === 'sent') r.owed += Math.max(0, c.balance); });
      const list = [...rows.values()].sort((a, b) => b.invoiced + b.won - (a.invoiced + a.won) || a.p.name.localeCompare(b.p.name));
      if (!list.length) { const e = h('div', 'empty gr-empty'); e.append(h('div', 'clap', '💼'), h('h2', '', t('pp_no_clients')), h('p', 'muted', t('pp_no_clients_body'))); const a = h('a', 'btn', '☎ ' + t('home_addressbook')); a.href = '#/people'; const row = h('div', 'rq-actions'); row.appendChild(a); e.appendChild(row); root.appendChild(e); return; }
      const table = h('table', 'gr-t');
      table.innerHTML = `<thead><tr><th>${t('bk_client')}</th><th class="n">${t('pp_c_deals')}</th><th class="n">${t('pp_c_open')}</th><th class="n">${t('pp_c_won')}</th><th class="n">${t('pp_c_invoiced')}</th><th class="n">${t('pp_c_owed')}</th><th></th></tr></thead>`;
      const tb = h('tbody'); table.appendChild(tb);
      list.forEach((r) => {
        const tr = h('tr', 'gr-row');
        const nm = h('td', 'gr-name'); nm.append(h('b', '', r.p.company || r.p.name)); if (r.p.company && r.p.name !== r.p.company) nm.append(h('small', '', r.p.name));
        const tools = h('td', 'gr-tools'); const nb = h('button', 'icon', '＋'); nb.type = 'button'; nb.title = t('pp_new'); nb.onclick = (e) => { e.stopPropagation(); edit(null, 'lead', { client: r.p.id }); }; tools.appendChild(nb);
        tr.append(nm, h('td', 'n', String(r.count)), h('td', 'n', r.open ? rands(r.open) : '–'), h('td', 'n', r.won ? rands(r.won) : '–'), h('td', 'n', r.invoiced ? rands(r.invoiced) : '–'), h('td', 'n' + (r.owed ? ' bk-late' : ''), r.owed ? rands(r.owed) : '–'), tools);
        tr.onclick = () => { state.view = 'board'; state.q = r.p.company || r.p.name; draw(); };
        tb.appendChild(tr);
      });
      root.appendChild(table);
    }

    // ---------- Add / edit a deal ----------
    function edit(d, stage, preset) {
      const isNew = !d;
      const x = d ? { ...d, log: [...(d.log || [])] } : { id: Production.newId(), title: '', client: '', stage: stage || 'lead', value: '', prob: '', expected: '', follow: '', next: '', source: '', notes: '', target: '', lost: '', log: [], created: Date.now(), ...(preset || {}) };
      const f = h('div', 'form gr-edit');
      const grid = (...els) => { const g = h('div', 'gr-grid'); g.append(...els); return g; };
      const lab = (label, el) => { const l = h('label'); l.append(h('span', '', label), el); return l; };
      const inp = (key, type, ph, max) => { const i = h('input'); if (type) i.type = type; if (type === 'number') { i.min = 0; i.step = 'any'; } i.placeholder = ph || ''; if (max) i.maxLength = max; i.value = x[key] == null ? '' : x[key]; i.oninput = () => { x[key] = i.value; }; return i; };
      const title = inp('title', null, t('pp_title_ph'), 120);
      const cs = h('select');
      const fillClients = () => {
        cs.innerHTML = ''; const o0 = h('option', '', t('bk_pick_client')); o0.value = ''; cs.appendChild(o0);
        people().filter((p) => p.type === 'client').sort((a, b) => (a.company || a.name).localeCompare(b.company || b.name)).forEach((p) => { const o = h('option', '', p.company ? `${p.company} (${p.name})` : p.name); o.value = p.id; cs.appendChild(o); });
        const nw = h('option', '', '＋ ' + t('bk_new_client')); nw.value = '__new'; cs.appendChild(nw); cs.value = x.client || '';
      };
      fillClients();
      cs.onchange = () => {
        if (cs.value !== '__new') { x.client = cs.value; return; }
        cs.value = x.client || '';
        const nf = h('div', 'form'); const a = h('input'); a.placeholder = t('ab_company_ph'); const b = h('input'); b.placeholder = t('bk_contact_name'); const c = h('input'); c.type = 'email'; c.placeholder = t('ab_email');
        nf.append(lab(t('ab_company'), a), lab(t('bk_contact_name'), b), lab(t('ab_email'), c));
        App.dialog(t('bk_new_client'), nf, t('save'), () => {
          if (!a.value.trim() && !b.value.trim()) throw Object.assign(new Error('name'), { code: 'gear_name' });
          const p = { id: Production.newId(), type: 'client', name: (b.value || a.value).trim(), company: a.value.trim(), role: '', skills: '', email: c.value.trim(), phone: '', rate: '', unit: 'day', vat: '', address: '', notes: '', fav: false };
          people().push(p); peopleSaver.changed(); x.client = p.id; fillClients();
        });
      };
      const ss = h('select'); STAGES.forEach((s) => { const o = h('option', '', t('pps_' + s)); o.value = s; ss.appendChild(o); }); ss.value = x.stage;
      const prob = inp('prob', 'number', String(PROB[x.stage])); prob.max = 100;
      ss.onchange = () => { x.stage = ss.value; prob.placeholder = String(PROB[x.stage]); };
      const src = h('select'); const s0 = h('option', '', '–'); s0.value = ''; src.appendChild(s0); SOURCES.forEach((s) => { const o = h('option', '', t('ppsrc_' + s)); o.value = s; src.appendChild(o); }); src.value = x.source || ''; src.onchange = () => { x.source = src.value; };
      const notes = h('textarea'); notes.rows = 3; notes.maxLength = 2000; notes.placeholder = t('pp_notes_ph'); notes.value = x.notes || ''; notes.oninput = () => { x.notes = notes.value; };
      f.append(grid(lab(t('pp_title'), title), lab(t('bk_client'), cs)), grid(lab(t('pp_stage'), ss), lab(t('pp_value'), inp('value', 'number', '0')), lab(t('pp_prob'), prob)),
        grid(lab(t('pp_expected'), inp('expected', 'date')), lab(t('pp_follow'), inp('follow', 'date')), lab(t('pp_source'), src)), lab(t('pp_next'), inp('next', null, t('pp_next_ph'), 160)), lab(t('ab_notes'), notes));
      // Activity log
      const logBox = h('div', 'gr-coming');
      const drawLog = () => {
        logBox.innerHTML = ''; logBox.appendChild(h('b', 'small', t('pp_log')));
        const row = h('div', 'pp-logadd'); const li = h('input'); li.maxLength = 200; li.placeholder = t('pp_log_ph');
        const lb = h('button', 'btn ghost small', '+'); lb.type = 'button'; lb.onclick = () => { if (!li.value.trim()) return; x.log.push({ at: Date.now(), text: li.value.trim() }); drawLog(); };
        li.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); lb.click(); } };
        row.append(li, lb); logBox.appendChild(row);
        x.log.slice().reverse().slice(0, 12).forEach((l) => logBox.appendChild(h('div', 'gr-crow muted', `${new Date(l.at).toLocaleDateString(loc(), { day: 'numeric', month: 'short' })} · ${l.text}`)));
      };
      drawLog(); f.appendChild(logBox);
      let close = null;
      if (!isNew) {
        const row = h('div', 'rq-actions');
        const qb = h('button', 'btn ghost small', '🧾 ' + t('pp_make_quote')); qb.type = 'button';
        qb.onclick = () => { if (!x.client) { Production.toast(t('pp_need_client')); return; } try { sessionStorage.setItem('draaiboek_new_quote', JSON.stringify({ client: x.client, title: x.title, deal: x.id })); } catch (e) { /* storage off */ } close(); save(); location.hash = '#/invoices'; };
        row.appendChild(qb);
        quotesOf(d).forEach((q) => { const a = h('a', 'btn ghost small', '🧾 ' + q.no); a.href = '#/invoices'; row.appendChild(a); });
        if (x.target) { const a = h('a', 'btn ghost small', '🎬 ' + t('go_open_project')); a.href = `#/p/${x.target.slice(2)}/script`; row.appendChild(a); }
        f.appendChild(row);
      }
      const save = () => {
        const prev = d ? d.stage : null;
        const clean = { ...x, title: String(x.title || '').trim(), value: num(x.value) || '', prob: x.prob === '' ? '' : Math.max(0, Math.min(100, num(x.prob))), updated: Date.now() };
        if (prev !== clean.stage) { clean.closed = ['won', 'lost'].includes(clean.stage) ? today : ''; if (prev) clean.log.push({ at: Date.now(), text: t('pp_log_moved', { a: t('pps_' + prev), b: t('pps_' + clean.stage) }) }); else clean.log.push({ at: Date.now(), text: t('pp_log_created') }); }
        const i = deals().findIndex((y) => y.id === clean.id); if (i >= 0) deals()[i] = clean; else deals().push(clean);
        changed();
        if (prev !== clean.stage && clean.stage === 'won') wonDialog(clean);
        return clean;
      };
      close = App.dialog(isNew ? t('pp_new') : t('pp_edit'), f, t('save'), () => {
        if (!String(x.title || '').trim() && !x.client) { title.focus(); throw Object.assign(new Error('name'), { code: 'gear_name' }); }
        save();
      });
      if (!isNew) {
        const del = h('button', 'btn ghost danger-text', t('delete')); del.type = 'button';
        del.onclick = () => { close(); App.dialog(t('delete'), h('p', '', t('pp_delete_q', { n: d.title || clientName(d) })), t('delete'), () => { saver.data.deals = deals().filter((y) => y.id !== d.id); changed(); }, true); };
        close.el.querySelector('.modal-actions').prepend(del);
      }
      close.el.classList.add('wide');
      setTimeout(() => title.focus(), 30);
    }

    function draw() { root.innerHTML = ''; head(); if (state.view === 'clients') drawClients(); else drawBoard(); }

    (async () => {
      try {
        const [bk, pj] = await Promise.all([Store.loadUserDoc('books').then((r) => r.data || {}).catch(() => ({})), Store.projects().catch(() => []), saver.load(() => ({ deals: [] })), peopleSaver.load(() => ({ people: [] }))]);
        books = bk; projects = pj;
      } catch (e) { root.innerHTML = ''; root.appendChild(h('p', 'error', Production.errText(e))); return; }
      if (!pane.isConnected) return;
      draw();
    })();
    return { relabel() { if (saver.data) draw(); }, flush: () => Promise.all([saver.flush(), peopleSaver.flush()]), destroy() { saver.flush(); peopleSaver.flush(); } };
  }

  window.Pipeline = { mount, STAGES, probOf };
})();
