// Draaiboek: address book (home tab #/people). One list of everyone the company works with.
// Data (user doc 'people'): { people: [{ id, name, type: crew|cast|client|supplier|other, company, role, skills, email, phone,
//   rate, unit: day|hour|flat, vat, address, notes, fav }] }
// Clients here are the ones quotes and invoices are made out to. People can be pushed into a project's Cast & crew
// (doc 'contacts') or the crew planner team (planner doc team[]); "Import" pulls them the other way.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h, money } = Production;
  const TYPES = ['crew', 'cast', 'client', 'supplier', 'other'];
  const ICON = { crew: '🎬', cast: '🎭', client: '💼', supplier: '🏪', other: '👤' };
  const UNITS = ['day', 'hour', 'flat'];
  const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0; };
  const norm = (s) => String(s || '').trim().toLowerCase();
  const initials = (n) => String(n || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  // South African numbers → international form for WhatsApp links (0821234567 → 27821234567)
  const waNumber = (p) => { let d = String(p || '').replace(/[^\d+]/g, ''); if (d.startsWith('+')) d = d.slice(1); else if (d.startsWith('0')) d = '27' + d.slice(1); return d.length >= 9 ? d : ''; };
  // Which contacts kind a person becomes in a project's Cast & crew, and back
  const toContactKind = { crew: 'crew', cast: 'cast', supplier: 'suppliers', client: 'suppliers', other: 'crew' };
  const fromContactKind = { crew: 'crew', cast: 'cast', extras: 'cast', suppliers: 'supplier', locations: 'other' };

  function mount(pane) {
    pane.innerHTML = '';
    const root = h('div', 'dash ab');
    pane.appendChild(root);
    const state = { q: '', type: '', sort: 'name' };
    const head = h('div', 'dash-head');
    const ht = h('div'); const h1 = h('h1'); const sub = h('p', 'muted small gr-sub'); ht.append(h1, sub);
    const acts = h('div', 'dash-actions');
    const status = h('span', 'se-status');
    const imp = h('button', 'btn ghost small'); const xl = h('button', 'btn ghost small'); const add = h('button', 'btn');
    acts.append(status, imp, xl, add); head.append(ht, acts);
    const filters = h('div', 'gr-filters');
    const body = h('div', 'gr-list');
    root.append(head, filters, body);
    body.appendChild(h('p', 'muted', t('loading')));
    const labels = () => { h1.textContent = t('home_addressbook'); sub.textContent = t('ab_sub'); imp.textContent = '⇣ ' + t('ab_import'); xl.textContent = '⇩ ' + t('gear_excel'); add.textContent = '+ ' + t('ab_add'); };
    labels();

    const saver = Production.docSaver(null, 'people', status, () => draw());
    const list = () => saver.data.people || (saver.data.people = []);
    let projects = [], plan = null, books = null;
    const changed = () => { saver.changed(); draw(); };

    // Where a person shows up elsewhere: project Cast & crew lists, planner bookings, invoices
    const matchContact = (p, c) => (p.email && c.email && norm(p.email) === norm(c.email)) || norm(p.name) === norm(c.name);
    const projectsOf = (p) => projects.filter((pr) => (((pr.docs || {}).contacts || {}).people || []).some((c) => matchContact(p, c)));
    const bookingsOf = (p) => ((plan && plan.bookings) || []).filter((b) => !b.gear && norm(b.person) === norm(p.name) && b.status !== 'declined');
    const billedTo = (p) => { if (!books) return 0; return (books.invoices || []).filter((d) => d.client === p.id && d.status !== 'cancelled' && d.status !== 'draft').reduce((a, d) => a + (Number(d.totalCache) || 0), 0); };

    function drawFilters() {
      filters.innerHTML = '';
      const q = h('input', 'gr-q'); q.type = 'search'; q.placeholder = t('ab_search'); q.value = state.q;
      q.oninput = () => { state.q = q.value; drawBody(); };
      const chips = h('div', 'gr-chips');
      const count = (k) => list().filter((p) => !k || p.type === k).length;
      const chip = (k, label) => { const b = h('button', 'gr-chip' + (state.type === k ? ' on' : '')); b.type = 'button'; b.append(label + ' ', h('small', '', String(count(k)))); b.onclick = () => { state.type = k; drawFilters(); drawBody(); }; return b; };
      chips.appendChild(chip('', t('gear_all')));
      TYPES.forEach((k) => chips.appendChild(chip(k, ICON[k] + ' ' + t('abt_' + k))));
      const sort = h('select', 'gr-cond');
      [['name', 'ab_sort_name'], ['type', 'ab_sort_type'], ['fav', 'ab_sort_fav']].forEach(([v, k]) => { const o = h('option', '', t(k)); o.value = v; sort.appendChild(o); });
      sort.value = state.sort; sort.onchange = () => { state.sort = sort.value; drawBody(); };
      filters.append(q, chips, sort);
      filters.hidden = !list().length;
    }
    const linkBtn = (txt, title, href) => { const a = h('a', 'icon', txt); a.href = href; a.title = title; a.target = href.startsWith('http') ? '_blank' : ''; a.rel = 'noopener'; a.onclick = (e) => e.stopPropagation(); return a; };
    function drawBody() {
      body.innerHTML = '';
      if (!list().length) {
        const e = h('div', 'empty gr-empty'); e.append(h('div', 'clap', '☎'), h('h2', '', t('ab_empty_title')), h('p', 'muted', t('ab_empty_body')));
        const row = h('div', 'rq-actions');
        const b1 = h('button', 'btn', '+ ' + t('ab_add')); b1.onclick = () => edit();
        const b2 = h('button', 'btn ghost', '⇣ ' + t('ab_import')); b2.onclick = importDialog;
        row.append(b1, b2); e.appendChild(row); body.appendChild(e); return;
      }
      const term = norm(state.q);
      const rows = list().filter((p) => (!state.type || p.type === state.type) && (!term || norm([p.name, p.company, p.role, p.skills, p.email, p.phone, p.notes, t('abt_' + p.type)].join(' ')).includes(term)));
      rows.sort(state.sort === 'type' ? (a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || a.name.localeCompare(b.name) : state.sort === 'fav' ? (a, b) => (!!b.fav - !!a.fav) || a.name.localeCompare(b.name) : (a, b) => a.name.localeCompare(b.name));
      if (!rows.length) { body.appendChild(h('p', 'muted', t('ab_none_match'))); return; }
      const table = h('table', 'gr-t ab-t');
      table.innerHTML = `<thead><tr><th>${t('ab_name')}</th><th>${t('ab_type')}</th><th>${t('ab_role')}</th><th>${t('ab_phone')}</th><th>${t('ab_email')}</th><th class="n">${t('ab_rate')}</th><th></th></tr></thead>`;
      const tb = h('tbody'); table.appendChild(tb);
      rows.forEach((p) => {
        const tr = h('tr', 'gr-row');
        const nm = h('td', 'ab-name');
        const av = h('span', 'go-av ab-av t-' + p.type, initials(p.name));
        const tx = h('span'); tx.append(h('b', '', (p.fav ? '★ ' : '') + p.name)); if (p.company && p.company !== p.name) tx.append(h('small', '', p.company));
        nm.append(av, tx);
        const role = h('td', 'ab-role'); role.append(p.role || ''); if (p.skills) { const sk = h('div', 'ab-skills'); String(p.skills).split(',').map((s) => s.trim()).filter(Boolean).slice(0, 4).forEach((s) => sk.appendChild(h('span', '', s))); role.appendChild(sk); }
        const tools = h('td', 'gr-tools');
        if (p.phone) tools.append(linkBtn('📞', t('ab_call'), 'tel:' + String(p.phone).replace(/\s/g, '')));
        if (waNumber(p.phone)) tools.append(linkBtn('💬', 'WhatsApp', 'https://wa.me/' + waNumber(p.phone)));
        if (p.email) tools.append(linkBtn('✉', t('ab_mail'), 'mailto:' + p.email));
        const ed = h('button', 'icon', '✎'); ed.type = 'button'; ed.title = t('ab_edit'); ed.onclick = (e) => { e.stopPropagation(); edit(p); }; tools.append(ed);
        tr.append(nm, h('td', '', ICON[p.type] + ' ' + t('abt_' + p.type)), role, h('td', 'ab-nowrap', p.phone || ''), h('td', 'ab-mail', p.email || ''), h('td', 'n', num(p.rate) ? money(num(p.rate)) + (p.unit && p.unit !== 'flat' ? ' / ' + t('unit_' + p.unit) : '') : ''), tools);
        tr.onclick = () => edit(p);
        tb.appendChild(tr);
      });
      body.appendChild(table);
    }
    function draw() { drawFilters(); drawBody(); }

    // ---------- Add / edit ----------
    function edit(p, preset) {
      const isNew = !p;
      const x = p ? { ...p } : { id: Production.newId(), name: '', type: state.type || 'crew', company: '', role: '', skills: '', email: '', phone: '', rate: '', unit: 'day', vat: '', address: '', notes: '', fav: false, ...(preset || {}) };
      const f = h('div', 'form gr-edit');
      const field = (key, label, type, ph) => { const l = h('label'); const i = h(type === 'area' ? 'textarea' : 'input'); if (type && type !== 'area') i.type = type; if (type === 'area') i.rows = 2; i.placeholder = ph || ''; i.value = x[key] == null ? '' : x[key]; i.oninput = () => { x[key] = i.value; }; l.append(h('span', '', label), i); return l; };
      const grid = (...els) => { const d = h('div', 'gr-grid'); d.append(...els); return d; };
      const typeL = h('label'); const ts = h('select'); TYPES.forEach((k) => { const o = h('option', '', ICON[k] + ' ' + t('abt_' + k)); o.value = k; ts.appendChild(o); }); ts.value = x.type; typeL.append(h('span', '', t('ab_type')), ts);
      const nameF = field('name', t('ab_name'), null, t('ab_name_ph')); nameF.querySelector('input').maxLength = 80;
      const unitL = h('label'); const us = h('select'); UNITS.forEach((k) => { const o = h('option', '', t('unit_' + k)); o.value = k; us.appendChild(o); }); us.value = x.unit || 'day'; us.onchange = () => { x.unit = us.value; }; unitL.append(h('span', '', t('ab_per')), us);
      const favL = h('label', 'chk'); const fav = h('input'); fav.type = 'checkbox'; fav.checked = !!x.fav; fav.onchange = () => { x.fav = fav.checked; }; favL.append(fav, h('span', '', t('ab_fav')));
      const billing = h('div'); billing.append(grid(field('vat', t('ab_vat'), null, '4xxxxxxxxx'), field('address', t('ab_address'), 'area', t('ab_address_ph'))));
      f.append(grid(nameF, typeL), grid(field('company', t('ab_company'), null, t('ab_company_ph')), field('role', t('ab_role'), null, t('ab_role_ph'))),
        field('skills', t('ab_skills'), null, t('ab_skills_ph')), grid(field('phone', t('ab_phone'), 'tel', '082 123 4567'), field('email', t('ab_email'), 'email', 'naam@voorbeeld.co.za')),
        grid(field('rate', t('ab_rate'), 'number', '0'), unitL), billing, field('notes', t('ab_notes'), 'area', t('ab_notes_ph')), favL);
      const sync = () => { x.type = ts.value; billing.hidden = !['client', 'supplier'].includes(x.type); };
      ts.onchange = sync; sync();
      let close = null;
      if (!isNew) {
        const box = h('div', 'gr-coming');
        const pj = projectsOf(p), bk = bookingsOf(p), billed = billedTo(p);
        box.appendChild(h('b', 'small', t('ab_history')));
        if (!pj.length && !bk.length && !billed) box.appendChild(h('p', 'muted small', t('ab_history_none')));
        pj.forEach((pr) => { const a = h('a', 'gr-crow', '🎬 ' + pr.title); a.href = `#/p/${pr.id}/contacts`; a.onclick = () => close(); box.appendChild(a); });
        if (bk.length) box.appendChild(h('div', 'gr-crow', t('ab_bookings', { n: bk.length })));
        if (billed) box.appendChild(h('div', 'gr-crow', t('ab_billed', { v: money(billed) })));
        const row = h('div', 'rq-actions');
        if (projects.some((pr) => pr.role === 'owner' || pr.role === 'editor' || !pr.role)) { const b1 = h('button', 'btn ghost small', '＋ ' + t('ab_to_project')); b1.type = 'button'; b1.onclick = () => { close(); toProject(p); }; row.appendChild(b1); }
        if (['crew', 'cast', 'other'].includes(p.type)) { const b2 = h('button', 'btn ghost small', '＋ ' + t('ab_to_planner')); b2.type = 'button'; b2.onclick = () => { close(); toPlanner(p); }; row.appendChild(b2); }
        if (p.type === 'client') { const b3 = h('a', 'btn ghost small', '🧾 ' + t('ab_new_quote')); b3.href = '#/invoices'; b3.onclick = () => { try { sessionStorage.setItem('draaiboek_new_quote', p.id); } catch (e) { /* storage off */ } close(); }; row.appendChild(b3); }
        box.appendChild(row); f.appendChild(box);
      }
      close = App.dialog(isNew ? t('ab_new') : t('ab_edit'), f, t('save'), () => {
        if (!String(x.name || '').trim()) { nameF.querySelector('input').focus(); throw Object.assign(new Error('name'), { code: 'gear_name' }); }
        const clean = { ...x, name: String(x.name).trim().slice(0, 80), type: TYPES.includes(x.type) ? x.type : 'other', company: String(x.company || '').trim().slice(0, 100), role: String(x.role || '').trim().slice(0, 80),
          skills: String(x.skills || '').trim().slice(0, 200), email: String(x.email || '').trim().slice(0, 120), phone: String(x.phone || '').trim().slice(0, 40), rate: num(x.rate) || '', unit: UNITS.includes(x.unit) ? x.unit : 'day',
          vat: String(x.vat || '').trim().slice(0, 30), address: String(x.address || '').slice(0, 300), notes: String(x.notes || '').slice(0, 2000), fav: !!x.fav };
        const i = list().findIndex((y) => y.id === clean.id); if (i >= 0) list()[i] = clean; else list().push(clean);
        changed();
      });
      if (!isNew) {
        const del = h('button', 'btn ghost danger-text', t('delete')); del.type = 'button';
        del.onclick = () => { close(); App.dialog(t('delete'), h('p', '', t('ab_delete_q', { n: p.name })), t('delete'), () => { saver.data.people = list().filter((y) => y.id !== p.id); changed(); }, true); };
        close.el.querySelector('.modal-actions').prepend(del);
      }
      close.el.classList.add('wide');
      setTimeout(() => nameF.querySelector('input').focus(), 30);
    }

    // ---------- Push a person into a project's Cast & crew, or the planner team ----------
    function toProject(p) {
      const editable = projects.filter((pr) => !pr.role || pr.role === 'owner' || pr.role === 'editor');
      const f = h('div', 'form');
      const l = h('label'); const s = h('select'); editable.forEach((pr) => { const o = h('option', '', pr.title); o.value = pr.id; s.appendChild(o); }); l.append(h('span', '', t('ab_which_project')), s); f.appendChild(l);
      f.appendChild(h('p', 'muted small', t('ab_to_project_hint')));
      App.dialog(t('ab_to_project'), f, t('ab_add_btn'), async () => {
        const pid = s.value;
        const r = await Store.loadDoc(pid, 'contacts');
        const doc = (r && r.data) || { people: [] }; if (!Array.isArray(doc.people)) doc.people = [];
        if (doc.people.some((c) => matchContact(p, c))) { Production.toast(t('ab_already_there')); return; }
        doc.people.push({ id: Production.newId(), kind: toContactKind[p.type] || 'crew', name: p.name, role: p.role || '', character: '', email: p.email || '', phone: p.phone || '', rate: p.rate || '', per: p.unit === 'flat' ? 'flat' : 'day', notes: p.notes || '' });
        await Store.saveDoc(pid, 'contacts', doc, (r && r.version) || 0);
        const pr = projects.find((x) => String(x.id) === String(pid)); if (pr) { pr.docs = pr.docs || {}; pr.docs.contacts = doc; }
        Production.toast(t('ab_added_project', { n: p.name, t: (pr || {}).title || '' }));
      });
    }
    async function toPlanner(p) {
      try {
        const r = await Store.loadUserDoc('planner');
        const doc = (r && r.data) || { bookings: [], jobs: [], team: [], gear: [], deadlines: [], paid: {} };
        if (!Array.isArray(doc.team)) doc.team = [];
        if (doc.team.some((m) => norm(m.name) === norm(p.name))) { Production.toast(t('ab_already_team')); return; }
        doc.team.push({ id: Production.newId(), name: p.name, role: p.role || '', email: p.email || '', phone: p.phone || '', capacity: '', rate: p.rate || '', unit: p.unit === 'hour' ? 'hour' : 'day', share: false, tags: p.skills || '' });
        await Store.saveUserDoc('planner', doc, (r && r.version) || 0);
        plan = doc;
        Production.toast(t('ab_added_team', { n: p.name }));
      } catch (e) { Production.toast(Production.errText(e)); }
    }

    // ---------- Import from the planner team and every project's Cast & crew ----------
    function importDialog() {
      const found = [];
      const known = (c) => list().some((p) => matchContact(p, c)) || found.some((p) => matchContact(p, c));
      ((plan && plan.team) || []).forEach((m) => { if (m.name && !known(m)) found.push({ id: Production.newId(), name: m.name, type: 'crew', company: '', role: m.role || '', skills: Array.isArray(m.tags) ? m.tags.join(', ') : m.tags || '', email: m.email || '', phone: m.phone || '', rate: m.rate || '', unit: m.unit === 'hour' ? 'hour' : 'day', vat: '', address: '', notes: '', fav: false, src: t('nav_bookings') }); });
      projects.forEach((pr) => (((pr.docs || {}).contacts || {}).people || []).forEach((c) => { if (c.name && !known(c)) found.push({ id: Production.newId(), name: c.name, type: fromContactKind[c.kind] || 'other', company: '', role: c.role || c.character || '', skills: '', email: c.email || '', phone: c.phone || '', rate: c.rate || '', unit: c.per === 'flat' ? 'flat' : 'day', vat: '', address: '', notes: c.notes || '', fav: false, src: pr.title }); }));
      const f = h('div', 'form');
      if (!found.length) { f.appendChild(h('p', '', t('ab_import_none'))); App.dialog(t('ab_import'), f, t('ab_got_it'), () => {}); return; }
      f.appendChild(h('p', 'muted small', t('ab_import_hint', { n: found.length })));
      const box = h('div', 'gk-pick');
      found.forEach((p, i) => { const r = h('label', 'gk-pick-r'); const cb = h('input'); cb.type = 'checkbox'; cb.checked = true; cb.dataset.i = i; r.append(cb, h('span', '', `${ICON[p.type]} ${p.name}${p.role ? ' · ' + p.role : ''}`), h('small', 'muted', p.src)); box.appendChild(r); });
      f.appendChild(box);
      App.dialog(t('ab_import'), f, t('ab_import_btn'), () => {
        const pick = [...box.querySelectorAll('input:checked')].map((cb) => found[Number(cb.dataset.i)]);
        pick.forEach((p) => { delete p.src; list().push(p); });
        changed();
        Production.toast(t('ab_imported', { n: pick.length }));
      }).el.classList.add('wide');
    }

    function exportExcel() {
      if (!list().length) return Production.toast(t('ab_empty_title'));
      const rows = [[t('ab_name'), t('ab_type'), t('ab_company'), t('ab_role'), t('ab_skills'), t('ab_phone'), t('ab_email'), t('ab_rate'), t('ab_per'), t('ab_vat'), t('ab_address'), t('ab_notes')],
        ...list().slice().sort((a, b) => a.name.localeCompare(b.name)).map((p) => [p.name, t('abt_' + p.type), p.company || '', p.role || '', p.skills || '', p.phone || '', p.email || '', num(p.rate) || '', t('unit_' + (p.unit || 'day')), p.vat || '', p.address || '', p.notes || ''])];
      Xlsx.download('draaiboek-address-book.xlsx', [{ name: t('home_addressbook'), rows, widths: [24, 12, 22, 20, 30, 16, 28, 12, 8, 16, 30, 40], money: [7] }]);
    }

    imp.onclick = importDialog; xl.onclick = exportExcel; add.onclick = () => edit();

    (async () => {
      try {
        const [pj, pl, bk] = await Promise.all([
          Store.planner().catch(() => []),
          Store.loadUserDoc('planner').then((r) => r.data).catch(() => null),
          Store.loadUserDoc('books').then((r) => r.data).catch(() => null),
          saver.load(() => ({ people: [] })),
        ]);
        projects = pj || []; plan = pl; books = bk;
      } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error', Production.errText(e))); return; }
      if (!pane.isConnected) return;
      draw();
    })();

    return { relabel() { labels(); if (saver.data) draw(); }, flush: () => saver.flush(), destroy() { saver.flush(); } };
  }

  window.People = { mount, TYPES, ICON };
})();
