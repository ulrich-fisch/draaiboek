// Draaiboek: company (home tab #/company). Company details (used on quotes and invoices) and the documents clients keep asking for,
// with expiry warnings. Data (user doc 'company'):
//   { profile: { name, trading, reg, vat, address, email, phone, website, logo, bank: { bank, holder, account, branch, type } },
//     docs: [{ id, type, name, number, issued, expires, file, fileName, size, notes }] }
// Files go to /api/me/files (private to this account); in local mode they are data URLs inside the document.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  // Documents South African production companies are usually asked for. [type, needs expiry?]
  const TYPES = [['tax', true], ['bbbee', true], ['coida', true], ['csd', true], ['cipc', false], ['vat', false], ['uif', false], ['liability', true], ['equipment', true], ['bank', true], ['other', false]];
  const ICON = { tax: '🧾', bbbee: '📊', coida: '🦺', csd: '🏛', cipc: '🏢', vat: '💳', uif: '👥', liability: '🛡', equipment: '🎥', bank: '🏦', other: '📄' };
  const SOON = 30; // days before expiry that count as "expires soon"
  const parse = (s) => new Date(s + 'T12:00:00');
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const loc = () => (I18N.lang === 'af' ? 'af-ZA' : 'en-ZA');
  const fmtDate = (s) => (s ? parse(s).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const daysTo = (s, today) => Math.round((parse(s) - parse(today)) / 86400000);
  const statusOf = (d, today) => (!d.expires ? 'noexp' : d.expires < today ? 'expired' : daysTo(d.expires, today) <= SOON ? 'soon' : 'valid');
  const fmtSize = (n) => (!n ? '' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');

  // Open a stored file in a new tab (data URLs are turned into blobs first, browsers block opening them directly)
  function openFile(name) {
    const url = Store.userFileUrl(name);
    if (!url.startsWith('data:')) { window.open(url, '_blank', 'noopener'); return; }
    const [meta, b64] = url.split(','); const bin = atob(b64); const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    window.open(URL.createObjectURL(new Blob([bytes], { type: meta.slice(5).split(';')[0] })), '_blank', 'noopener');
  }
  // Ask for a file, upload it, return { file, fileName, size } (or null)
  function pickFile(accept) {
    return new Promise((resolve) => {
      const inp = h('input'); inp.type = 'file'; inp.accept = accept || 'application/pdf,image/jpeg,image/png,image/webp';
      inp.onchange = async () => {
        const fl = inp.files && inp.files[0]; if (!fl) return resolve(null);
        if (fl.size > 10e6) { Production.toast(t('err_too_large_file')); return resolve(null); }
        try { Production.toast(t('co_uploading')); const name = await Store.uploadUserFile(fl); resolve({ file: name, fileName: fl.name.slice(0, 120), size: fl.size }); }
        catch (e) { Production.toast(e.code === 'bad_file' ? t('err_bad_file') : Production.errText(e)); resolve(null); }
      };
      inp.click();
    });
  }

  function mount(pane) {
    pane.innerHTML = '';
    const root = h('div', 'dash co');
    pane.appendChild(root);
    const today = iso(new Date());
    const head = h('div', 'dash-head');
    const ht = h('div'); const h1 = h('h1'); const sub = h('p', 'muted small gr-sub'); ht.append(h1, sub);
    const acts = h('div', 'dash-actions'); const status = h('span', 'se-status'); const add = h('button', 'btn');
    acts.append(status, add); head.append(ht, acts);
    const stats = h('div', 'ov-stats gr-stats');
    const cols = h('div', 'co-cols');
    root.append(head, stats, cols);
    cols.appendChild(h('p', 'muted', t('loading')));
    const labels = () => { h1.textContent = t('co_title'); sub.textContent = t('co_sub'); add.textContent = '+ ' + t('co_add_doc'); add.hidden = !App.hasStudio(); };
    labels();
    const saver = Production.docSaver(null, 'company', status, () => draw());
    const C = () => saver.data;
    const prof = () => C().profile || (C().profile = {});
    const docs = () => C().docs || (C().docs = []);
    const changed = () => { saver.changed(); draw(); };

    function drawStats() {
      stats.innerHTML = '';
      const st = docs().map((d) => statusOf(d, today));
      const missing = TYPES.filter(([k, exp]) => exp && k !== 'other' && !docs().some((d) => d.type === k)).length;
      const tile = (icon, n, label, cls) => { const d = h('div', 'ov-stat' + (cls ? ' ' + cls : '')); d.append(h('span', 'ov-si', icon), h('b', '', String(n)), h('span', '', label)); return d; };
      stats.append(tile('✓', st.filter((s) => s === 'valid' || s === 'noexp').length, t('co_st_valid')), tile('⏳', st.filter((s) => s === 'soon').length, t('co_st_soon'), st.includes('soon') ? 'warn' : ''),
        tile('⚠', st.filter((s) => s === 'expired').length, t('co_st_expired'), st.includes('expired') ? 'warn' : ''), tile('＋', missing, t('co_st_missing')));
    }
    function drawProfile(box) {
      const p = prof();
      const card = h('section', 'ov-card co-profile');
      const hd = h('div', 'ov-card-head'); hd.appendChild(h('h2', '', t('co_details')));
      const eb = h('button', 'btn ghost small', '✎ ' + t('co_edit')); eb.type = 'button'; eb.onclick = editProfile; hd.appendChild(eb); card.appendChild(hd);
      const top = h('div', 'co-top');
      const logo = h('button', 'co-logo'); logo.type = 'button'; logo.title = t('co_logo_hint');
      if (p.logo) { const img = h('img'); img.src = Store.userFileUrl(p.logo); img.alt = ''; logo.appendChild(img); } else logo.append(h('span', '', '＋'), h('small', '', t('co_logo')));
      logo.onclick = async () => { const r = await pickFile('image/jpeg,image/png,image/webp'); if (!r) return; if (p.logo) Store.deleteUserFile(p.logo); p.logo = r.file; changed(); };
      const id = h('div');
      id.append(h('b', 'co-name', p.name || t('co_no_name')));
      if (p.trading) id.append(h('div', 'muted small', t('co_trading_as', { n: p.trading })));
      [[p.reg, 'co_reg'], [p.vat, 'co_vat']].forEach(([v, k]) => { if (v) id.append(h('div', 'small', `${t(k)}: ${v}`)); });
      top.append(logo, id); card.appendChild(top);
      const lines = [p.address, [p.phone, p.email].filter(Boolean).join(' · '), p.website].filter(Boolean);
      lines.forEach((l) => card.appendChild(h('div', 'small co-line', l)));
      const b = p.bank || {};
      if (b.bank || b.account) { card.appendChild(h('div', 'go-sec', t('co_bank'))); card.appendChild(h('div', 'small co-line', [b.bank, b.holder, b.account ? t('co_acc_short', { n: b.account }) : '', b.branch ? t('co_branch_short', { n: b.branch }) : ''].filter(Boolean).join(' · '))); }
      if (!p.name) card.appendChild(h('p', 'muted small', t('co_details_hint')));
      box.appendChild(card);
    }
    function drawDocs(box) {
      const card = h('section', 'ov-card co-docs');
      const hd = h('div', 'ov-card-head'); hd.appendChild(h('h2', '', t('co_docs'))); card.appendChild(hd);
      if (!App.hasStudio()) { // company documents come with Studio
        card.appendChild(h('p', 'muted small', t('co_docs_upsell')));
        if (!(App.user && App.user.ws)) { const b = h('button', 'btn small', t('pn_see_plans')); b.type = 'button'; b.onclick = () => App.plansDialog('', 'studio'); card.appendChild(b); }
        box.appendChild(card); return;
      }
      const order = { expired: 0, soon: 1, valid: 2, noexp: 3 };
      const list = docs().slice().sort((a, b) => order[statusOf(a, today)] - order[statusOf(b, today)] || (a.expires || '9').localeCompare(b.expires || '9'));
      if (!list.length) card.appendChild(h('p', 'muted small', t('co_docs_none')));
      list.forEach((d) => {
        const st = statusOf(d, today);
        const row = h('div', 'co-doc st-' + st);
        const ic = h('span', 'ov-ti', ICON[d.type] || '📄');
        const tx = h('span', 'go-t'); tx.append(h('b', '', d.name || t('cot_' + d.type)), h('small', '', [d.number ? '#' + d.number : '', d.issued ? t('co_issued', { d: fmtDate(d.issued) }) : '', d.fileName ? '📎 ' + d.fileName + (d.size ? ' (' + fmtSize(d.size) + ')' : '') : t('co_no_file')].filter(Boolean).join(' · ')));
        const pill = h('span', 'gr-pill ' + (st === 'expired' ? 'bad' : st === 'soon' ? 'some' : 'ok'),
          st === 'expired' ? t('co_expired_on', { d: fmtDate(d.expires) }) : st === 'soon' ? t('co_expires_in', { n: daysTo(d.expires, today) }) : st === 'valid' ? t('co_valid_until', { d: fmtDate(d.expires) }) : t('co_no_expiry'));
        const tools = h('span', 'gr-tools');
        if (d.file) { const v = h('button', 'icon', '👁'); v.type = 'button'; v.title = t('co_view'); v.onclick = () => openFile(d.file); tools.appendChild(v); }
        const up = h('button', 'icon', '⇪'); up.type = 'button'; up.title = d.file ? t('co_replace') : t('co_upload');
        up.onclick = async () => { const r = await pickFile(); if (!r) return; if (d.file) Store.deleteUserFile(d.file); Object.assign(d, r); changed(); Production.toast(t('co_uploaded')); };
        const ed = h('button', 'icon', '✎'); ed.type = 'button'; ed.title = t('co_edit_doc'); ed.onclick = () => editDoc(d);
        tools.append(up, ed);
        row.append(ic, tx, pill, tools);
        card.appendChild(row);
      });
      // Usual documents that are not uploaded yet
      const missing = TYPES.filter(([k]) => k !== 'other' && !docs().some((d) => d.type === k));
      if (missing.length) {
        const m = h('div', 'co-missing'); m.appendChild(h('div', 'go-sec', t('co_usual')));
        const chips = h('div', 'gr-chips');
        missing.forEach(([k]) => { const b = h('button', 'gr-chip', `+ ${ICON[k]} ${t('cot_' + k)}`); b.type = 'button'; b.onclick = () => editDoc(null, k); chips.appendChild(b); });
        m.appendChild(chips); card.appendChild(m);
      }
      box.appendChild(card);
    }
    function draw() {
      drawStats();
      cols.innerHTML = '';
      const left = h('div', 'ov-col'), right = h('div', 'ov-col');
      drawDocs(left); drawProfile(right);
      if (Store.mode === 'server' && !Store.workspace) drawTeam(right);
      const tip = h('section', 'ov-card ov-tip'); tip.append(h('div', 'ov-tip-k', '💡 ' + t('ov_tip')), h('p', '', t('co_tip'))); right.appendChild(tip);
      cols.append(left, right);
    }

    // ---------- Team logins: people who work in this company's workspace with their own login ----------
    let team = null;
    const loadTeam = async () => { try { team = await Store.team(); } catch (e) { team = { members: [], allowed: false, error: e }; } if (pane.isConnected && saver.data) draw(); };
    const ROLES = ['producer', 'coordinator', 'bookkeeper'];
    function drawTeam(box) {
      const card = h('section', 'ov-card co-team');
      const hd = h('div', 'ov-card-head'); hd.appendChild(h('h2', '', t('tm_title'))); card.appendChild(hd);
      card.appendChild(h('p', 'muted small', t('tm_sub')));
      box.appendChild(card);
      if (!team) { card.appendChild(h('p', 'muted', t('loading'))); return; }
      const toPlans = (e) => { if (e) e.preventDefault(); App.plansDialog('', 'studio'); };
      if (!team.allowed) {
        const n = h('p', 'note'); n.append(t('tm_need_studio') + ' ');
        const up = h('a', '', t('pn_see_plans')); up.href = '#'; up.onclick = toPlans; n.appendChild(up);
        card.appendChild(n);
      } else {
        const used = Math.min((team.members || []).length, team.max);
        const n = h('p', 'muted small tm-usage'); n.append(t('tm_usage', { n: used, max: team.max }) + ' ');
        if (team.plan === 'studio' || team.plan === 'trial') { const up = h('a', '', t('tm_more_logins')); up.href = '#'; up.onclick = toPlans; n.appendChild(up); }
        card.appendChild(n);
      }
      (team.members || []).forEach((m) => {
        const row = h('div', 'tm-row');
        const who = h('span', 'tm-who'); who.append(h('b', '', m.name || m.email), h('small', '', (m.name ? m.email + ' · ' : '') + t(m.waiting ? 'tm_waiting' : m.joined ? 'tm_joined' : 'tm_invited')));
        if (m.waiting) row.classList.add('waiting');
        const sel = h('select', 'tm-role'); ROLES.forEach((r) => { const o = h('option', '', t('tr_' + r)); o.value = r; sel.appendChild(o); }); sel.value = m.role;
        sel.disabled = !team.allowed;
        sel.onchange = async () => { try { await Store.addTeamMember(m.email, sel.value, ''); Production.toast(t('tm_role_set', { n: m.name || m.email, r: t('tr_' + sel.value) })); loadTeam(); } catch (e) { Production.toast(Production.errText(e)); } };
        const rm = h('button', 'icon', '✕'); rm.type = 'button'; rm.title = t('remove');
        rm.onclick = () => App.dialog(t('tm_remove'), h('p', '', t('tm_remove_q', { n: m.name || m.email })), t('remove'), async () => { await Store.removeTeamMember(m.email); loadTeam(); }, true);
        row.append(who, sel, rm); card.appendChild(row);
      });
      if (!(team.members || []).length && team.allowed) card.appendChild(h('p', 'muted small', t('tm_none')));
      if (team.allowed) {
        const b = h('button', 'btn small', '+ ' + t('tm_add')); b.type = 'button'; b.onclick = (team.members || []).length >= team.max ? () => App.plansDialog(t('tm_full', { n: team.max }), 'studio') : addMember;
        const roles = h('button', 'btn ghost small', t('tm_what_roles')); roles.type = 'button'; roles.onclick = rolesDialog;
        const row = h('div', 'rq-actions'); row.append(b, roles); card.appendChild(row);
      }
    }
    function rolesTable() {
      const tb = h('table', 'gr-t tm-roles');
      const kinds = [['projects', 'my_projects'], ['planner', 'tm_k_planner'], ['contracts', 'home_contracts'], ['locations', 'home_locations'], ['people', 'home_addressbook'], ['pipeline', 'home_pipeline'], ['books', 'bk_title'], ['expenses', 'ex_title'], ['company', 'co_title']];
      const RD = { producer: { projects: 'w', planner: 'w', contracts: 'w', locations: 'w', people: 'w', pipeline: 'w', books: 'w', expenses: 'w', company: 'w' },
        coordinator: { projects: 'w', planner: 'w', contracts: 'w', locations: 'w', people: 'w', company: 'r' },
        bookkeeper: { projects: 'r', planner: 'r', people: 'w', pipeline: 'r', books: 'w', expenses: 'w', company: 'w' } };
      tb.innerHTML = `<thead><tr><th></th>${ROLES.map((r) => `<th>${t('tr_' + r)}</th>`).join('')}</tr></thead>`;
      const body = h('tbody'); tb.appendChild(body);
      kinds.forEach(([k, label]) => { const tr = h('tr'); tr.appendChild(h('td', '', t(label))); ROLES.forEach((r) => { const v = RD[r][k]; tr.appendChild(h('td', 'tm-' + (v || 'no'), v === 'w' ? '✓ ' + t('tm_can_change') : v === 'r' ? '👁 ' + t('tm_can_look') : '–')); }); body.appendChild(tr); });
      return tb;
    }
    function rolesDialog() { const f = h('div'); f.append(rolesTable(), h('p', 'muted small', t('tm_roles_note'))); const c = App.dialog(t('tm_what_roles'), f, t('tm_got_it'), () => {}); c.el.classList.add('wide'); }
    function addMember() {
      const f = h('div', 'form');
      const lab = (k, el) => { const l = h('label'); l.append(h('span', '', t(k)), el); return l; };
      const em = h('input'); em.type = 'email'; em.placeholder = 'name@example.com'; em.maxLength = 200;
      const nm = h('input'); nm.maxLength = 80; nm.placeholder = t('ab_name_ph');
      const rl = h('select'); ROLES.forEach((r) => { const o = h('option', '', t('tr_' + r) + ' · ' + t('trd_' + r)); o.value = r; rl.appendChild(o); }); rl.value = 'coordinator';
      f.append(lab('email', em), lab('name', nm), lab('tm_role', rl), h('p', 'muted small', t('tm_add_hint')));
      App.dialog(t('tm_add'), f, t('tm_add_btn'), async () => {
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em.value.trim())) { em.focus(); throw Object.assign(new Error('x'), { code: 'bad_email' }); }
        const r = await Store.addTeamMember(em.value.trim(), rl.value, nm.value.trim());
        Production.toast(r && r.emailed ? t('tm_added_mailed', { n: em.value.trim() }) : t('tm_added', { n: em.value.trim() }));
        loadTeam();
      });
      setTimeout(() => em.focus(), 30);
    }

    function editProfile() {
      const x = JSON.parse(JSON.stringify(prof())); x.bank = x.bank || {};
      const f = h('div', 'form gr-edit');
      const field = (obj, key, label, type, ph) => { const l = h('label'); const i = h(type === 'area' ? 'textarea' : 'input'); if (type && type !== 'area') i.type = type; if (type === 'area') i.rows = 3; i.placeholder = ph || ''; i.value = obj[key] || ''; i.maxLength = type === 'area' ? 300 : 120; i.oninput = () => { obj[key] = i.value; }; l.append(h('span', '', label), i); return l; };
      const grid = (...els) => { const d = h('div', 'gr-grid'); d.append(...els); return d; };
      const nameF = field(x, 'name', t('co_name'), null, 'Fischbowl Productions (Pty) Ltd');
      f.append(grid(nameF, field(x, 'trading', t('co_trading'), null, 'Fischbowl')), grid(field(x, 'reg', t('co_reg'), null, '2024/123456/07'), field(x, 'vat', t('co_vat'), null, '4xxxxxxxxx')),
        field(x, 'address', t('co_address'), 'area', t('ab_address_ph')), grid(field(x, 'phone', t('ab_phone'), 'tel'), field(x, 'email', t('ab_email'), 'email'), field(x, 'website', t('co_website'), null, 'fischbowlpro.com')),
        h('div', 'go-sec', t('co_bank')), grid(field(x.bank, 'bank', t('co_bank_name'), null, 'FNB'), field(x.bank, 'holder', t('co_holder'))), grid(field(x.bank, 'account', t('co_account')), field(x.bank, 'branch', t('co_branch'), null, '250655'), field(x.bank, 'type', t('co_acc_type'), null, t('co_acc_type_ph'))),
        h('p', 'muted small', t('co_bank_hint')));
      App.dialog(t('co_details'), f, t('save'), () => { C().profile = { ...prof(), ...x, bank: x.bank }; changed(); }).el.classList.add('wide');
      setTimeout(() => nameF.querySelector('input').focus(), 30);
    }
    function editDoc(d, presetType) {
      const isNew = !d;
      const x = d ? { ...d } : { id: Production.newId(), type: presetType || 'tax', name: '', number: '', issued: '', expires: '', file: '', fileName: '', size: 0, notes: '' };
      const f = h('div', 'form gr-edit');
      const grid = (...els) => { const g = h('div', 'gr-grid'); g.append(...els); return g; };
      const lab = (label, el) => { const l = h('label'); l.append(h('span', '', label), el); return l; };
      const ts = h('select'); TYPES.forEach(([k]) => { const o = h('option', '', `${ICON[k]} ${t('cot_' + k)}`); o.value = k; ts.appendChild(o); }); ts.value = x.type;
      const name = h('input'); name.maxLength = 100; name.placeholder = t('co_doc_name_ph'); name.value = x.name;
      const numI = h('input'); numI.maxLength = 60; numI.placeholder = t('co_number_ph'); numI.value = x.number;
      const issued = h('input'); issued.type = 'date'; issued.value = x.issued;
      const exp = h('input'); exp.type = 'date'; exp.value = x.expires;
      const notes = h('textarea'); notes.rows = 2; notes.maxLength = 500; notes.value = x.notes || '';
      const fileRow = h('div', 'co-file');
      const drawFile = () => {
        fileRow.innerHTML = '';
        if (x.file) { const v = h('button', 'btn ghost small', '👁 ' + (x.fileName || t('co_view'))); v.type = 'button'; v.onclick = () => openFile(x.file); fileRow.appendChild(v); }
        const up = h('button', 'btn ghost small', '⇪ ' + (x.file ? t('co_replace') : t('co_upload'))); up.type = 'button';
        up.onclick = async () => { const r = await pickFile(); if (!r) return; if (x.file && x.file !== (d || {}).file) Store.deleteUserFile(x.file); Object.assign(x, r); drawFile(); };
        fileRow.append(up, h('small', 'muted', t('co_file_hint')));
      };
      drawFile();
      const hint = h('p', 'muted small');
      const sync = () => { const need = (TYPES.find(([k]) => k === ts.value) || [])[1]; hint.textContent = t('coh_' + ts.value); exp.parentElement && (exp.parentElement.querySelector('span').textContent = t(need ? 'co_expires' : 'co_expires_opt')); };
      ts.onchange = sync;
      f.append(grid(lab(t('co_doc_type'), ts), lab(t('co_doc_name'), name)), grid(lab(t('co_number'), numI), lab(t('co_issued_l'), issued), lab(t('co_expires'), exp)), hint, fileRow, lab(t('ab_notes'), notes));
      sync();
      const close = App.dialog(isNew ? t('co_add_doc') : t('co_edit_doc'), f, t('save'), () => {
        Object.assign(x, { type: ts.value, name: name.value.trim(), number: numI.value.trim(), issued: issued.value, expires: exp.value, notes: notes.value.trim() });
        const i = docs().findIndex((y) => y.id === x.id); if (i >= 0) docs()[i] = x; else docs().push(x);
        if (d && d.file && d.file !== x.file) Store.deleteUserFile(d.file);
        changed();
      });
      if (!isNew) {
        const del = h('button', 'btn ghost danger-text', t('delete')); del.type = 'button';
        del.onclick = () => { close(); App.dialog(t('delete'), h('p', '', t('co_delete_q', { n: d.name || t('cot_' + d.type) })), t('delete'), () => { if (d.file) Store.deleteUserFile(d.file); C().docs = docs().filter((y) => y.id !== d.id); changed(); }, true); };
        close.el.querySelector('.modal-actions').prepend(del);
      }
      close.el.classList.add('wide');
    }
    add.onclick = () => editDoc();

    (async () => {
      try { await saver.load(() => ({ profile: {}, docs: [] })); } catch (e) { cols.innerHTML = ''; cols.appendChild(h('p', 'error', Production.errText(e))); return; }
      if (!pane.isConnected) return;
      draw();
      if (Store.mode === 'server' && !Store.workspace) loadTeam();
    })();
    return { relabel() { labels(); if (saver.data) draw(); }, flush: () => saver.flush(), destroy() { saver.flush(); } };
  }

  window.Company = { mount, statusOf, TYPES, openFile };
})();
