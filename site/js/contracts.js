// Draaiboek: contracts & releases (home tab #/contracts).
// Data (user doc 'contracts'): { contracts: [c], templates: [{ id, name, lang, body }] }
//   c = { id, kind: crew|talent|location|extras|nda|my:<templateId>, lang, title, target 'p:id'|'j:id'|'', person (address book id), name, email, phone,
//         fields: { role, fee, dates, terms, location, address, purpose }, body, edited, status: draft|sent|signed|cancelled,
//         token, sentAt, viewedAt, signedAt, signedName, bodyHash, companySig: { name, image, at }, created }
// Sending creates a frozen copy on the server (/api/contracts/sign); the signer opens /sign.html?t=<token> on any phone.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const KINDS = ['crew', 'talent', 'location', 'extras', 'nda'];
  const ICON = { crew: '🎬', talent: '🎭', location: '📍', extras: '👥', nda: '🤐', my: '📄' };
  const FIELDS = ['role', 'fee', 'dates', 'terms', 'location', 'address', 'purpose'];
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const loc = () => (I18N.lang === 'af' ? 'af-ZA' : 'en-ZA');
  const fmtWhen = (ms) => (ms ? new Date(ms).toLocaleString(loc(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const fmtDay = (ms) => (ms ? new Date(ms).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const kindBase = (k) => (String(k || '').startsWith('my:') ? 'my' : k);
  const PILL = { draft: '', sent: 'info', signed: 'ok', cancelled: '' };

  function mount(pane) {
    pane.innerHTML = '';
    const root = h('div', 'dash ct');
    pane.appendChild(root);
    const state = { open: null, filter: '', target: '', q: '' };
    const status = h('span', 'se-status');
    const saver = Production.docSaver(null, 'contracts', status, () => draw());
    const D = () => saver.data;
    const list = () => D().contracts || (D().contracts = []);
    const mine = () => D().templates || (D().templates = []);
    let company = {}, people = [], projects = [], plan = null, locations = [], requests = [];
    const personOf = (id) => people.find((p) => p.id === id);
    const tgLabel = (tg) => { tg = String(tg || ''); if (tg.startsWith('p:')) return (projects.find((p) => String(p.id) === tg.slice(2)) || {}).title || ''; if (tg.startsWith('j:')) return (((plan && plan.jobs) || []).find((j) => j.id === tg.slice(2)) || {}).name || ''; return ''; };
    const changed = (redraw = true) => { saver.changed(); if (redraw) draw(); };
    const kindTitle = (c) => { if (kindBase(c.kind) === 'my') return (mine().find((x) => 'my:' + x.id === c.kind) || {}).name || t('ct_custom'); const tp = ContractTemplates[c.kind]; return tp ? tp[c.lang === 'af' ? 'af' : 'en'].title : ''; };

    // Fill a template with the contract's details (blank lines where something is missing)
    function build(c) {
      let body;
      if (kindBase(c.kind) === 'my') body = (mine().find((x) => 'my:' + x.id === c.kind) || {}).body || '';
      else body = ContractTemplates[c.kind][c.lang === 'af' ? 'af' : 'en'].body;
      const vals = { company: company.name || '________', company_reg: company.reg ? `(${t('co_reg')} ${company.reg})` : '', person: c.name || '________', project: tgLabel(c.target) || c.fields.project || '________', today: new Date().toLocaleDateString(c.lang === 'af' ? 'af-ZA' : 'en-ZA', { day: 'numeric', month: 'long', year: 'numeric' }) };
      FIELDS.forEach((k) => { vals[k] = String(c.fields[k] || '').trim() || (k === 'terms' ? '30' : '________'); });
      return body.replace(/\{([a-z_]+)\}/g, (m, k) => (k in vals ? vals[k] : m)).replace(/ \(\)/g, '').replace(/  +/g, ' ');
    }
    // Pull the latest signing status from the server
    async function sync() {
      try { requests = await Store.signRequests(); } catch (e) { return; }
      let dirty = false;
      list().forEach((c) => {
        if (!c.token) return;
        const r = requests.find((x) => x.token === c.token); if (!r) return;
        const st = r.status === 'pending' ? 'sent' : r.status;
        if (c.status !== st || (r.viewed_at && c.viewedAt !== r.viewed_at) || (r.signed_at && c.signedAt !== r.signed_at)) {
          Object.assign(c, { status: st, viewedAt: r.viewed_at || null, signedAt: r.signed_at || null, signedName: r.signed_name || '' });
          dirty = true;
        }
      });
      if (dirty) changed();
    }
    function newContract(kind) {
      const lang = I18N.lang === 'af' ? 'af' : 'en';
      const c = { id: Production.newId(), kind, lang, title: '', target: state.target || '', person: '', name: '', email: '', phone: '', fields: { terms: '30' }, body: '', edited: false, status: 'draft', created: Date.now() };
      c.title = kindTitle(c); c.body = build(c);
      list().push(c); changed(false);
      state.open = c.id; draw();
    }
    function pickTemplate() {
      const f = h('div', 'ct-picks');
      let close;
      const card = (kind, icon, title, sub) => { const b = h('button', 'ct-pick'); b.type = 'button'; b.append(h('span', 'ov-ti', icon), h('b', '', title), h('small', '', sub)); b.onclick = () => { close(); newContract(kind); }; f.appendChild(b); };
      KINDS.forEach((k) => card(k, ICON[k], ContractTemplates[k][I18N.lang === 'af' ? 'af' : 'en'].title, t('ctk_' + k)));
      mine().forEach((m) => card('my:' + m.id, ICON.my, m.name, t('ct_my_template')));
      f.appendChild(h('p', 'muted small ct-legal', t('ct_legal')));
      close = App.dialog(t('ctr_new'), f, t('cancel'), () => {});
      close.el.classList.add('wide');
      const ok = close.el.querySelector('.modal-actions .btn:not(.ghost)'); if (ok) ok.remove();
    }

    // ---------- List ----------
    function drawList() {
      root.innerHTML = '';
      const head = h('div', 'dash-head');
      const ht = h('div'); ht.append(h('h1', '', t('home_contracts')), h('p', 'muted small gr-sub', t('ct_sub')));
      const acts = h('div', 'dash-actions'); const nb = h('button', 'btn', '+ ' + t('ctr_new')); nb.onclick = pickTemplate;
      acts.append(status, nb); head.append(ht, acts); root.appendChild(head);
      const month = iso(new Date()).slice(0, 7);
      const sent = list().filter((c) => c.status === 'sent'), signedM = list().filter((c) => c.status === 'signed' && c.signedAt && iso(new Date(c.signedAt)).startsWith(month)), drafts = list().filter((c) => c.status === 'draft');
      const stats = h('div', 'ov-stats gr-stats');
      const tile = (icon, n, label, cls, f) => { const b = h('button', 'ov-stat' + (cls ? ' ' + cls : '')); b.type = 'button'; b.append(h('span', 'ov-si', icon), h('b', '', String(n)), h('span', '', label)); b.onclick = () => { state.filter = f; drawList(); }; return b; };
      stats.append(tile('⏳', sent.length, t('ct_waiting'), sent.length ? 'warn' : '', 'sent'), tile('✍', signedM.length, t('ct_signed_month'), '', 'signed'), tile('✎', drafts.length, t('ct_drafts'), '', 'draft'));
      root.appendChild(stats);
      if (!list().length) {
        const e = h('div', 'empty gr-empty'); e.append(h('div', 'clap', '✍'), h('h2', '', t('ct_empty_title')), h('p', 'muted', t('ct_empty_body')));
        const row = h('div', 'rq-actions'); const b = h('button', 'btn', '+ ' + t('ctr_new')); b.onclick = pickTemplate; row.appendChild(b); e.appendChild(row);
        e.appendChild(h('p', 'muted small ct-legal', t('ct_legal')));
        root.appendChild(e); return;
      }
      const filters = h('div', 'gr-filters');
      const q = h('input', 'gr-q'); q.type = 'search'; q.placeholder = t('ctr_search'); q.value = state.q; q.oninput = () => { state.q = q.value; rows(); };
      const chips = h('div', 'gr-chips');
      ['', 'draft', 'sent', 'signed', 'cancelled'].forEach((s) => { const n = list().filter((c) => !s || c.status === s).length; if (s && !n) return; const b = h('button', 'gr-chip' + (state.filter === s ? ' on' : '')); b.type = 'button'; b.append((s ? t('cts_' + s) : t('gear_all')) + ' ', h('small', '', String(n))); b.onclick = () => { state.filter = s; drawList(); }; chips.appendChild(b); });
      const ps = h('select', 'gr-cond'); const o0 = h('option', '', t('ct_all_projects')); o0.value = ''; ps.appendChild(o0);
      [...new Set(list().map((c) => c.target).filter(Boolean))].forEach((tg) => { const o = h('option', '', tgLabel(tg) || tg); o.value = tg; ps.appendChild(o); });
      ps.value = state.target; ps.onchange = () => { state.target = ps.value; rows(); };
      filters.append(q, chips, ps); root.appendChild(filters);
      const body = h('div', 'gr-list'); root.appendChild(body);
      const rows = () => {
        body.innerHTML = '';
        const term = state.q.trim().toLowerCase();
        const items = list().filter((c) => (!state.filter || c.status === state.filter) && (!state.target || c.target === state.target) && (!term || [c.title, c.name, tgLabel(c.target)].join(' ').toLowerCase().includes(term)))
          .sort((a, b) => (b.signedAt || b.sentAt || b.created || 0) - (a.signedAt || a.sentAt || a.created || 0));
        if (!items.length) { body.appendChild(h('p', 'muted', t('gear_none_match'))); return; }
        const table = h('table', 'gr-t');
        table.innerHTML = `<thead><tr><th>${t('ct_doc')}</th><th>${t('ct_with')}</th><th>${t('bk_project')}</th><th>${t('bk_status')}</th><th>${t('bk_date')}</th><th></th></tr></thead>`;
        const tb = h('tbody'); table.appendChild(tb);
        items.forEach((c) => {
          const tr = h('tr', 'gr-row');
          const nm = h('td', 'gr-name'); nm.append(h('b', '', `${ICON[kindBase(c.kind)] || '📄'} ${c.title || kindTitle(c)}`), h('small', '', c.lang === 'af' ? 'Afrikaans' : 'English'));
          const st = h('td'); st.append(h('span', 'gr-pill ' + PILL[c.status], t('cts_' + c.status))); if (c.status === 'sent') st.append(h('small', 'bk-sub', c.viewedAt ? t('ct_opened', { d: fmtDay(c.viewedAt) }) : t('ct_not_opened')));
          const tools = h('td', 'gr-tools'); const pr = h('button', 'icon', '⎙'); pr.type = 'button'; pr.title = t('bk_pdf'); pr.onclick = (e) => { e.stopPropagation(); printContract(c); }; tools.appendChild(pr);
          tr.append(nm, h('td', '', c.name || '–'), h('td', '', tgLabel(c.target)), st, h('td', 'ab-nowrap', fmtDay(c.signedAt || c.sentAt || c.created)), tools);
          tr.onclick = () => { state.open = c.id; draw(); };
          tb.appendChild(tr);
        });
        body.appendChild(table);
      };
      rows();
    }

    // ---------- Editor ----------
    function drawEditor(c) {
      root.innerHTML = '';
      const locked = c.status === 'signed';
      const bar = h('div', 'bk-bar');
      const back = h('button', 'btn ghost small', '← ' + t('home_contracts')); back.onclick = () => { state.open = null; draw(); };
      const tl = h('div', 'bk-title'); tl.append(back, h('h1', '', c.title || kindTitle(c)), h('span', 'gr-pill ' + PILL[c.status], t('cts_' + c.status)));
      const acts = h('div', 'dash-actions'); acts.appendChild(status);
      const btn = (label, fn, cls) => { const b = h('button', 'btn small ' + (cls === undefined ? 'ghost' : cls), label); b.type = 'button'; b.onclick = fn; acts.appendChild(b); return b; };
      btn('⎙ ' + t('bk_pdf'), () => printContract(c));
      if (!locked) btn('✍ ' + t(c.status === 'sent' ? 'ct_resend' : 'ct_send'), () => send(c), '');
      const more = h('details', 'bk-more'); more.appendChild(h('summary', 'btn ghost small', '⋯'));
      const menu = h('div', 'menu bk-menu');
      const mi = (label, fn) => { const b = h('button', '', label); b.type = 'button'; b.onclick = () => { more.open = false; fn(); }; menu.appendChild(b); };
      mi('⧉ ' + t('bk_duplicate'), () => { const x = { ...JSON.parse(JSON.stringify(c)), id: Production.newId(), status: 'draft', token: '', sentAt: null, viewedAt: null, signedAt: null, signedName: '', bodyHash: '', companySig: null, created: Date.now() }; list().push(x); state.open = x.id; changed(); });
      mi('☆ ' + t('ct_save_template'), () => saveTemplate(c));
      if (c.status === 'sent') mi('⊘ ' + t('ct_cancel_link'), async () => { try { await Store.cancelSigning(c.token); c.status = 'cancelled'; changed(); } catch (e) { Production.toast(Production.errText(e)); } });
      mi('🗑 ' + t('delete'), () => App.dialog(t('delete'), h('p', '', t(c.status === 'signed' ? 'ct_delete_signed' : 'ct_delete_q', { n: c.title })), t('delete'), async () => { if (c.status === 'sent' && c.token) { try { await Store.cancelSigning(c.token); } catch (e) { /* gone already */ } } D().contracts = list().filter((x) => x.id !== c.id); state.open = null; changed(); }, true));
      more.appendChild(menu); acts.appendChild(more);
      bar.append(tl, acts); root.appendChild(bar);
      if (locked) root.appendChild(h('p', 'note', t('ct_locked')));
      else if (c.status === 'sent') root.appendChild(h('p', 'note', t('ct_sent_note')));

      const cols = h('div', 'bk-cols ct-cols'); root.appendChild(cols);
      const main = h('div', 'ov-col'), side = h('div', 'ov-col'); cols.append(main, side);
      // Details
      const card = h('section', 'ov-card');
      const g = h('div', 'gr-grid bk-grid');
      const lab = (label, el) => { const l = h('label'); l.append(h('span', '', label), el); return l; };
      const rebuild = () => { if (!c.edited && !locked) { c.body = build(c); bodyTa.value = c.body; } changed(false); };
      const titleI = h('input'); titleI.maxLength = 120; titleI.value = c.title || ''; titleI.disabled = locked; titleI.oninput = () => { c.title = titleI.value; root.querySelector('.bk-title h1').textContent = c.title || kindTitle(c); changed(false); };
      const langS = h('select'); [['en', 'English'], ['af', 'Afrikaans']].forEach(([v, l]) => { const o = h('option', '', l); o.value = v; langS.appendChild(o); }); langS.value = c.lang; langS.disabled = locked || kindBase(c.kind) === 'my';
      langS.onchange = () => {
        const go = () => { const oldTitle = kindTitle(c); c.lang = langS.value; if (!c.title || c.title === oldTitle) { c.title = kindTitle(c); titleI.value = c.title; } c.edited = false; rebuild(); draw(); };
        if (c.edited) App.dialog(t('ct_lang_q_t'), h('p', '', t('ct_lang_q')), t('ct_lang_go'), go); else go();
      };
      const ts = h('select'); const n0 = h('option', '', t('pl_no_project')); n0.value = ''; ts.appendChild(n0);
      if (projects.length) { const og = h('optgroup'); og.label = t('pl_dr_projects'); projects.forEach((p) => { const o = h('option', '', p.title); o.value = 'p:' + p.id; og.appendChild(o); }); ts.appendChild(og); }
      if (plan && (plan.jobs || []).length) { const og = h('optgroup'); og.label = t('pl_jobs'); plan.jobs.forEach((j) => { const o = h('option', '', j.name); o.value = 'j:' + j.id; og.appendChild(o); }); ts.appendChild(og); }
      ts.value = c.target || ''; ts.disabled = locked; ts.onchange = () => { c.target = ts.value; rebuild(); };
      const ps = h('select'); const p0 = h('option', '', t('ct_pick_person')); p0.value = ''; ps.appendChild(p0);
      people.slice().sort((a, b) => a.name.localeCompare(b.name)).forEach((p) => { const o = h('option', '', p.name + (p.company && p.company !== p.name ? ` (${p.company})` : '')); o.value = p.id; ps.appendChild(o); });
      ps.value = c.person || ''; ps.disabled = locked;
      const nameI = h('input'); nameI.maxLength = 100; nameI.placeholder = t('ab_name_ph'); nameI.value = c.name || ''; nameI.disabled = locked;
      const emailI = h('input'); emailI.type = 'email'; emailI.value = c.email || ''; emailI.disabled = locked;
      const phoneI = h('input'); phoneI.type = 'tel'; phoneI.value = c.phone || ''; phoneI.disabled = locked;
      ps.onchange = () => {
        c.person = ps.value; const p = personOf(ps.value);
        if (p) { c.name = p.name; c.email = p.email || ''; c.phone = p.phone || ''; nameI.value = c.name; emailI.value = c.email; phoneI.value = c.phone; if (!c.fields.role && p.role) { c.fields.role = p.role; const ri = card.querySelector('[data-f=role]'); if (ri) ri.value = p.role; } }
        rebuild();
      };
      nameI.oninput = () => { c.name = nameI.value; rebuild(); };
      emailI.oninput = () => { c.email = emailI.value.trim(); changed(false); };
      phoneI.oninput = () => { c.phone = phoneI.value.trim(); changed(false); };
      g.append(lab(t('ct_title'), titleI), lab(t('ct_lang'), langS), lab(t('bk_project'), ts), lab(t('ct_person'), ps), lab(t('ct_signer'), nameI), lab(t('ab_email'), emailI), lab(t('ab_phone'), phoneI));
      // Template-specific details
      const need = kindBase(c.kind) === 'my' ? FIELDS.filter((k) => ((mine().find((x) => 'my:' + x.id === c.kind) || {}).body || '').includes('{' + k + '}')) : ContractTemplates[c.kind].fields;
      need.forEach((k) => {
        const i = h('input'); i.dataset.f = k; i.maxLength = k === 'address' ? 200 : 120; i.placeholder = t('ctf_' + k + '_ph'); i.value = c.fields[k] || ''; i.disabled = locked;
        if (k === 'location' && locations.length) { i.setAttribute('list', 'ct-locs'); const dl = h('datalist'); dl.id = 'ct-locs'; locations.forEach((l) => { const o = h('option'); o.value = l.name; dl.appendChild(o); }); g.appendChild(dl); }
        i.oninput = () => {
          c.fields[k] = i.value;
          if (k === 'location') { const l = locations.find((x) => x.name.toLowerCase() === i.value.trim().toLowerCase()); if (l && l.address) { c.fields.address = l.address; const ai = card.querySelector('[data-f=address]'); if (ai) ai.value = l.address; } }
          rebuild();
        };
        g.appendChild(lab(t('ctf_' + k), i));
      });
      card.appendChild(g); main.appendChild(card);
      // Text
      const tc = h('section', 'ov-card');
      const th = h('div', 'ov-card-head'); th.appendChild(h('h2', '', t('ct_text')));
      if (c.edited && !locked) { const rb = h('button', 'btn ghost small', '↺ ' + t('ct_rebuild')); rb.type = 'button'; rb.onclick = () => App.dialog(t('ct_rebuild'), h('p', '', t('ct_rebuild_q')), t('ct_rebuild'), () => { c.edited = false; c.body = build(c); draw(); }); th.appendChild(rb); }
      tc.appendChild(th);
      const bodyTa = h('textarea', 'ct-body'); bodyTa.value = c.body || ''; bodyTa.readOnly = locked; bodyTa.rows = 24;
      bodyTa.oninput = () => { c.body = bodyTa.value; if (!c.edited) { c.edited = true; } changed(false); };
      tc.appendChild(bodyTa);
      tc.appendChild(h('p', 'muted small', t(locked ? 'ct_locked_hint' : 'ct_text_hint')));
      main.appendChild(tc);

      // Signing (side)
      const sc = h('section', 'ov-card ct-sign');
      sc.appendChild(h('div', 'ov-card-head')).appendChild(h('h2', '', t('ct_signing')));
      if (c.status === 'draft' || c.status === 'cancelled') {
        sc.appendChild(h('p', 'muted small', t('ct_send_hint')));
        const sb = h('button', 'btn', '✍ ' + t('ct_send')); sb.type = 'button'; sb.onclick = () => send(c); sc.appendChild(sb);
      } else {
        const steps = h('div', 'ct-steps');
        const step = (ok, txt) => { const r = h('div', 'ct-step' + (ok ? ' ok' : '')); r.append(h('span', 'ov-tick', ok ? '✓' : ''), h('span', '', txt)); steps.appendChild(r); };
        step(true, t('ct_st_sent', { d: fmtWhen(c.sentAt) }));
        step(!!c.viewedAt, c.viewedAt ? t('ct_st_opened', { d: fmtWhen(c.viewedAt) }) : t('ct_st_not_opened'));
        step(c.status === 'signed', c.status === 'signed' ? t('ct_st_signed', { n: c.signedName, d: fmtWhen(c.signedAt) }) : t('ct_st_waiting'));
        sc.appendChild(steps);
        if (c.status === 'sent') sc.appendChild(shareBox(c));
        if (c.status === 'signed') {
          const sigBox = h('div', 'ct-sigimg'); sc.appendChild(sigBox);
          Store.signedCopy(c.token).then((r) => { if (!r) return; c.bodyHash = r.body_hash; const img = h('img'); img.src = r.signature; img.alt = ''; sigBox.append(img, h('small', 'muted', t('ct_audit', { ip: r.ip || '–', h: (r.body_hash || '').slice(0, 16) + '…' }))); }).catch(() => {});
        }
      }
      side.appendChild(sc);
      // Company countersignature
      const cc = h('section', 'ov-card');
      cc.appendChild(h('div', 'ov-card-head')).appendChild(h('h2', '', t('ct_countersign')));
      if (c.companySig && c.companySig.image) {
        const img = h('img', 'ct-csig'); img.src = c.companySig.image; img.alt = '';
        cc.append(img, h('div', 'small', `${c.companySig.name} · ${fmtDay(c.companySig.at)}`));
        if (!locked) { const rm = h('button', 'btn ghost small', t('ct_remove_sig')); rm.type = 'button'; rm.onclick = () => { c.companySig = null; changed(); }; cc.appendChild(rm); }
      } else {
        cc.appendChild(h('p', 'muted small', t('ct_countersign_hint')));
        const b = h('button', 'btn ghost small', '✍ ' + t('ct_countersign_btn')); b.type = 'button'; b.onclick = () => countersign(c); cc.appendChild(b);
      }
      side.appendChild(cc);
      side.appendChild(h('p', 'muted small ct-legal', t('ct_legal')));
    }
    function shareBox(c) {
      const link = `${location.origin}/sign.html?t=${c.token}`;
      const box = h('div', 'ct-share');
      const inp = h('input'); inp.readOnly = true; inp.value = link; inp.onclick = () => inp.select();
      const row = h('div', 'rq-actions');
      const cp = h('button', 'btn small', '⧉ ' + t('ct_copy')); cp.type = 'button';
      cp.onclick = async () => { try { await navigator.clipboard.writeText(link); Production.toast(t('ct_copied')); } catch (e) { inp.select(); document.execCommand('copy'); Production.toast(t('ct_copied')); } };
      const msg = t('ct_share_msg', { c: company.name || '', t: c.title, l: link });
      const wa = h('a', 'btn ghost small', '💬 WhatsApp'); wa.target = '_blank'; wa.rel = 'noopener';
      const num = String(c.phone || '').replace(/[^\d+]/g, '').replace(/^\+/, '').replace(/^0/, '27');
      wa.href = `https://wa.me/${num.length >= 9 ? num : ''}?text=${encodeURIComponent(msg)}`;
      const em = h('a', 'btn ghost small', '✉ ' + t('ab_email')); em.href = `mailto:${encodeURIComponent(c.email || '')}?subject=${encodeURIComponent(c.title)}&body=${encodeURIComponent(msg)}`;
      row.append(cp, wa, em);
      box.append(inp, row);
      return box;
    }
    async function send(c) {
      if (!String(c.name || '').trim()) { Production.toast(t('ct_need_name')); const i = root.querySelectorAll('.bk-grid input')[1]; if (i) i.focus(); return; }
      if (!company.name) { Production.toast(t('ct_need_company')); return; }
      if (/________/.test(c.body)) { App.dialog(t('ct_blanks_t'), h('p', '', t('ct_blanks')), t('ct_send_anyway'), () => doSend(c)); return; }
      doSend(c);
    }
    async function doSend(c) {
      try {
        const r = await Store.sendForSigning({ ref: c.id, title: c.title || kindTitle(c), body: c.body, name: c.name, email: c.email, company: company.name, lang: c.lang, send: !!c.email });
        Object.assign(c, { token: r.token, status: 'sent', sentAt: Date.now(), viewedAt: null, signedAt: null, signedName: '' });
        changed();
        Production.toast(r.emailed ? t('ct_sent_email', { e: c.email }) : t('ct_sent_link'));
      } catch (e) {
        if (e.code === 'sign_limit') { App.plansDialog(t('err_sign_limit'), 'studio'); return; }
        Production.toast(e.code === 'pro_required' ? t('ct_pro') : Production.errText(e));
      }
    }
    function countersign(c) {
      const f = h('div', 'form');
      const nl = h('label'); const nm = h('input'); nm.maxLength = 100; nm.value = (window.App && App.user && App.user.name) || ''; nl.append(h('span', '', t('ct_sign_as', { c: company.name || '' })), nm); f.appendChild(nl);
      const pad = SigPad.create({ height: 160 }); f.appendChild(pad.el);
      const clr = h('button', 'btn ghost small', t('ct_clear')); clr.type = 'button'; clr.onclick = () => pad.clear(); f.appendChild(clr);
      App.dialog(t('ct_countersign'), f, t('save'), () => {
        if (!nm.value.trim()) { nm.focus(); throw Object.assign(new Error('name'), { code: 'gear_name' }); }
        if (pad.isEmpty()) throw Object.assign(new Error('sig'), { code: 'ct_no_sig' });
        c.companySig = { name: nm.value.trim(), image: pad.toDataURL(), at: Date.now() };
        changed();
      }).el.classList.add('wide');
    }
    function saveTemplate(c) {
      const f = h('div', 'form'); const l = h('label'); const i = h('input'); i.maxLength = 60; i.value = (c.title || kindTitle(c)) + ' (' + t('ct_mine') + ')'; l.append(h('span', '', t('ct_template_name')), i); f.append(l, h('p', 'muted small', t('ct_template_hint')));
      App.dialog(t('ct_save_template'), f, t('save'), () => {
        // Put the placeholders back where the details were filled in, so the template works for the next person
        let body = c.body;
        const swaps = [[c.name, '{person}'], [company.name, '{company}'], [tgLabel(c.target), '{project}'], ...FIELDS.map((k) => [c.fields[k], '{' + k + '}'])].filter(([v]) => v && String(v).trim().length > 2).sort((a, b) => String(b[0]).length - String(a[0]).length);
        swaps.forEach(([v, ph]) => { body = body.split(String(v)).join(ph); });
        mine().push({ id: Production.newId(), name: i.value.trim() || t('ct_custom'), lang: c.lang, body });
        changed(false); Production.toast(t('ct_template_saved'));
      });
    }

    // ---------- PDF ----------
    async function printContract(c) {
      let signed = null;
      if (c.status === 'signed' && c.token) { try { signed = await Store.signedCopy(c.token); } catch (e) { /* print without it */ } }
      const box = h('div', 'ctp');
      const top = h('div', 'ctp-top');
      if (company.logo) { const img = h('img', 'ctp-logo'); img.src = Store.userFileUrl(company.logo); img.alt = ''; top.appendChild(img); }
      const who = h('div'); who.append(h('b', '', company.name || ''), h('div', '', [company.reg ? t('co_reg') + ' ' + company.reg : '', company.address].filter(Boolean).join(' · ')));
      top.appendChild(who); box.appendChild(top);
      box.appendChild(h('div', 'ctp-body', signed ? signed.body : c.body));
      const sigs = h('div', 'ctp-sigs');
      const sigCol = (label, name, img, when) => { const d = h('div', 'ctp-sig'); if (img) { const i = h('img'); i.src = img; i.alt = ''; d.appendChild(i); } else d.appendChild(h('div', 'ctp-line')); d.append(h('b', '', name || ''), h('small', '', label + (when ? ' · ' + fmtWhen(when) : ''))); return d; };
      sigs.append(sigCol(c.name ? t('ct_p_signer') : '', signed ? signed.signed_name : c.name, signed && signed.signature, signed && signed.signed_at),
        sigCol(t('ct_p_for', { c: company.name || '' }), c.companySig ? c.companySig.name : '', c.companySig && c.companySig.image, c.companySig && c.companySig.at));
      box.appendChild(sigs);
      if (signed) box.appendChild(h('div', 'ctp-audit', t('ct_p_audit', { n: signed.signed_name, d: fmtWhen(signed.signed_at), ip: signed.ip || '–', h: signed.body_hash || '', o: fmtWhen(signed.viewed_at) })));
      Production.printNode(box, CT_CSS, `${c.title || kindTitle(c)} ${c.name || ''}`.trim());
    }

    function draw() {
      if (state.open) { const c = list().find((x) => x.id === state.open); if (c) return drawEditor(c); state.open = null; }
      drawList();
    }

    (async () => {
      try {
        const doc = (k) => Store.loadUserDoc(k).then((r) => r.data || {}).catch(() => ({}));
        const [co, pe, pj, pl, lo] = await Promise.all([doc('company'), doc('people'), Store.planner().catch(() => []), doc('planner'), doc('locations'), saver.load(() => ({ contracts: [], templates: [] }))]);
        company = co.profile || {}; people = pe.people || []; projects = pj || []; plan = pl; locations = lo.locations || [];
      } catch (e) { root.innerHTML = ''; root.appendChild(h('p', 'error', Production.errText(e))); return; }
      if (!pane.isConnected) return;
      draw();
      sync();
    })();
    const timer = setInterval(() => { if (!pane.isConnected) { clearInterval(timer); return; } if (!document.hidden && list().some((c) => c.status === 'sent')) sync(); }, 60000);

    return { relabel() { if (saver.data) draw(); }, flush: () => saver.flush(), destroy() { clearInterval(timer); saver.flush(); } };
  }

  const CT_CSS = `.print-generic .ctp{font:11.5px/1.55 Inter,Arial,sans-serif;color:#1d2433;max-width:175mm;margin:0 auto}
.ctp-top{display:flex;gap:14px;align-items:center;border-bottom:2px solid #1d2433;padding-bottom:10px;margin-bottom:16px}.ctp-logo{max-height:52px;max-width:160px}.ctp-top b{font-size:14px}
.ctp-body{white-space:pre-wrap}.ctp-sigs{display:grid;grid-template-columns:1fr 1fr;gap:30px;margin-top:30px;page-break-inside:avoid}
.ctp-sig img{max-height:70px;max-width:220px;display:block}.ctp-line{height:60px;border-bottom:1px solid #1d2433;margin-bottom:4px}.ctp-sig b{display:block}.ctp-sig small{color:#666}
.ctp-audit{margin-top:22px;padding:8px 10px;border:1px solid #dde2ea;border-radius:6px;font-size:9.5px;color:#555;word-break:break-all;page-break-inside:avoid}`;

  window.Contracts = { mount };
})();
