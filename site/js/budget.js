// Draaiboek: production budget in rand.
// Data (doc kind 'budget'): { contingency, sections: [{ id, key, name, group, lines: [{ id, desc, qty, unit, rate, actual, contact }] }] }
// group: atl (above the line) | btl (below the line) | post | other. key marks template sections (cast, crew ...).
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h, money } = Production;
  const GROUPS = [['atl', 'Above the line', 'Bo die lyn'], ['btl', 'Below the line', 'Onder die lyn'], ['post', 'bu_post'], ['other', 'bu_other']];
  const TEMPLATE = [['atl', ['story', 'producers', 'director', 'cast']], ['btl', ['crew', 'camera', 'lighting', 'sound', 'art', 'makeup', 'locations', 'transport', 'catering']], ['post', ['post', 'postsound']], ['other', ['insurance', 'marketing']]];
  const UNITS = ['day', 'week', 'flat', 'item'];
  const groupName = (g) => ({ atl: I18N.lang === 'af' ? 'Bo die lyn' : 'Above the line', btl: I18N.lang === 'af' ? 'Onder die lyn' : 'Below the line', post: I18N.lang === 'af' ? 'Naproduksie' : 'Post-production', other: I18N.lang === 'af' ? 'Ander' : 'Other' }[g]);
  const num = (v) => Math.max(0, Number(v) || 0);
  const lineTotal = (l) => num(l.qty || (l.unit === 'flat' ? 1 : 0)) * num(l.rate);
  const secTotal = (s) => s.lines.reduce((a, l) => a + lineTotal(l), 0);
  const secActual = (s) => s.lines.reduce((a, l) => a + num(l.actual), 0);
  const blank = () => ({ contingency: 10, sections: [] });

  function mount(pane, { projectId, project }) {
    pane.innerHTML = `
      <div class="pm">
        <div class="se-toolbar">
          <div class="seg"><button data-tab="detail" class="on" data-i18n="bu_detail"></button><button data-tab="top" data-i18n="bu_topsheet"></button></div>
          <button class="btn ghost bu-crew" data-i18n="bu_from_crew"></button>
          <button class="btn ghost bu-print" data-i18n="print"></button>
          <span class="bu-sum small"></span>
          <div class="se-status"></div>
        </div>
        <div class="pm-body bu-body"></div>
      </div>`;
    I18N.apply(pane);
    const body = pane.querySelector('.bu-body'), sum = pane.querySelector('.bu-sum');
    const saver = Production.docSaver(projectId, 'budget', pane.querySelector('.se-status'), () => draw());
    let tab = 'detail';
    const B = () => saver.data;

    const totals = () => {
      const est = B().sections.reduce((a, s) => a + secTotal(s), 0), act = B().sections.reduce((a, s) => a + secActual(s), 0);
      const cont = est * num(B().contingency) / 100;
      return { est, act, cont, grand: est + cont };
    };
    function refreshTotals() {
      const T = totals();
      sum.innerHTML = '';
      sum.append(h('span', 'muted', t('bu_grand') + ' '), h('b', '', money(T.grand)), h('span', 'muted', ` · ${t('bu_actual')} `), h('b', '', money(T.act)));
      body.querySelectorAll('[data-sec]').forEach((el) => {
        const s = B().sections.find((x) => x.id === el.dataset.sec); if (!s) return;
        el.querySelector('.bu-sec-est').textContent = money(secTotal(s));
        el.querySelector('.bu-sec-act').textContent = money(secActual(s));
        el.querySelectorAll('[data-line]').forEach((r) => { const l = s.lines.find((x) => x.id === r.dataset.line); if (!l) return; r.querySelector('.bu-lt').textContent = money(lineTotal(l)); const v = num(l.actual) - lineTotal(l); const ve = r.querySelector('.bu-var'); ve.textContent = l.actual === '' || l.actual === undefined ? '' : (v > 0 ? '+' : '') + money(v); ve.className = 'bu-var ' + (l.actual !== '' && l.actual !== undefined ? (v > 0 ? 'over' : 'under') : ''); });
      });
      const gt = body.querySelector('.bu-grand'); if (gt) drawGrand(gt);
    }
    const changed = () => { saver.changed(); refreshTotals(); };

    function drawGrand(box) {
      const T = totals();
      box.innerHTML = '';
      const cl = h('label', 'inline'); cl.append(t('bu_contingency') + ' ');
      const ci = h('input'); ci.type = 'number'; ci.min = 0; ci.max = 50; ci.value = B().contingency ?? 10; ci.style.width = '64px';
      ci.onchange = () => { B().contingency = num(ci.value); changed(); };
      cl.append(ci, ' %');
      box.append(
        row2(t('bu_subtotal'), money(T.est)),
        (() => { const r = h('div', 'bu-gl'); r.append(cl, h('b', '', money(T.cont))); return r; })(),
        row2(t('bu_grand'), money(T.grand), 'big'),
        row2(t('bu_actual'), money(T.act)),
        row2(t('bu_variance'), (T.act - T.grand > 0 ? '+' : '') + money(T.act - T.grand), T.act > T.grand ? 'over' : 'under'),
      );
    }
    const row2 = (k, v, cls) => { const r = h('div', 'bu-gl ' + (cls || '')); r.append(h('span', '', k), h('b', '', v)); return r; };

    function draw() {
      pane.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
      body.innerHTML = '';
      if (tab === 'top') { drawTop(); refreshTotals(); return; }
      body.appendChild(h('p', 'muted small', t('bu_hint')));
      GROUPS.forEach(([g]) => {
        const secs = B().sections.filter((s) => s.group === g);
        body.appendChild(h('h2', 'bu-group', groupName(g)));
        secs.forEach((s) => body.appendChild(section(s)));
        const add = h('button', 'btn ghost small', '+ ' + t('bu_add_section'));
        add.onclick = () => { const s = { id: Production.newId(), key: null, name: '', group: g, lines: [] }; B().sections.push(s); saver.changed(); draw(); const el = body.querySelector(`[data-sec="${s.id}"] .bu-sec-name`); if (el) el.focus(); };
        body.appendChild(add);
      });
      const g = h('div', 'bu-grand'); body.appendChild(g);
      refreshTotals();
    }

    function section(s) {
      const card = h('section', 'bu-sec'); card.dataset.sec = s.id;
      const head = h('div', 'bu-sec-head');
      const name = h('input', 'bu-sec-name'); name.value = s.name; name.placeholder = t('bu_section_ph'); name.maxLength = 80;
      name.oninput = () => { s.name = name.value; saver.changed(); };
      const del = h('button', 'icon', '🗑'); del.title = t('bu_delete_section');
      del.onclick = () => App.dialog(t('bu_delete_section'), h('p', '', t('bu_delete_section_confirm', { n: s.name })), t('remove'), () => { B().sections = B().sections.filter((x) => x !== s); saver.changed(); draw(); }, true);
      head.append(name, h('span', 'bu-sec-est'), h('span', 'bu-sec-act muted'), del);
      card.appendChild(head);
      if (s.lines.length) {
        const hr = h('div', 'bu-line bu-lhead');
        ['bu_desc', 'bu_qty', 'bu_unit', 'bu_rate', 'bu_estimate', 'bu_actual', 'bu_variance', ''].forEach((k) => hr.appendChild(h('div', '', k ? t(k) : '')));
        card.appendChild(hr);
      }
      s.lines.forEach((l) => {
        const r = h('div', 'bu-line'); r.dataset.line = l.id;
        const inp = (k, type, ph) => { const i = h('input'); if (type) { i.type = type; i.min = 0; i.step = 'any'; } i.placeholder = ph || ''; i.value = l[k] ?? ''; i.oninput = () => { l[k] = i.value; changed(); }; return i; };
        const desc = inp('desc', null, t('bu_desc')); desc.maxLength = 120;
        if (l.contact) desc.title = t('bu_linked');
        const unit = h('select'); UNITS.forEach((u) => { const o = h('option', '', t('unit_' + u)); o.value = u; unit.appendChild(o); }); unit.value = l.unit || 'flat';
        unit.onchange = () => { l.unit = unit.value; changed(); };
        const x = h('button', 'icon', '✕'); x.title = t('remove'); x.onclick = () => { s.lines = s.lines.filter((y) => y !== l); saver.changed(); draw(); };
        const cells = [[desc, 'bu_desc'], [inp('qty', 'number', '1'), 'bu_qty'], [unit, 'bu_unit'], [inp('rate', 'number', '0'), 'bu_rate'], [h('span', 'bu-lt'), 'bu_estimate'], [inp('actual', 'number', ''), 'bu_actual'], [h('span', 'bu-var'), 'bu_variance']];
        cells.forEach(([el, k]) => { const c = h('div'); c.dataset.l = t(k); c.appendChild(el); r.appendChild(c); });
        if (l.contact) r.classList.add('linked');
        const a = h('div'); a.appendChild(x); r.appendChild(a);
        card.appendChild(r);
      });
      const add = h('button', 'btn ghost small bu-add', '+ ' + t('bu_add_line'));
      add.onclick = () => { const l = { id: Production.newId(), desc: '', qty: 1, unit: 'day', rate: '', actual: '' }; s.lines.push(l); saver.changed(); draw(); const el = body.querySelector(`[data-line="${l.id}"] input`); if (el) el.focus(); };
      card.appendChild(add);
      return card;
    }

    function topTable() {
      const tbl = h('table', 'bu-top');
      const hr = h('tr'); ['', t('bu_estimate'), t('bu_actual'), t('bu_variance')].forEach((k) => hr.appendChild(h('th', '', k))); tbl.appendChild(hr);
      GROUPS.forEach(([g]) => {
        const secs = B().sections.filter((s) => s.group === g);
        if (!secs.length) return;
        const gr = h('tr', 'grp'); const gt = h('td', '', groupName(g)); gt.colSpan = 4; gr.appendChild(gt); tbl.appendChild(gr);
        let ge = 0, ga = 0;
        secs.forEach((s) => { const e = secTotal(s), a = secActual(s); ge += e; ga += a; const tr = h('tr'); [s.name || '—', money(e), money(a), a ? money(a - e) : ''].forEach((v) => tr.appendChild(h('td', '', v))); tbl.appendChild(tr); });
        const st = h('tr', 'sub'); [t('bu_subtotal'), money(ge), money(ga), ''].forEach((v) => st.appendChild(h('td', '', v))); tbl.appendChild(st);
      });
      const T = totals();
      [[`${t('bu_contingency')} (${num(B().contingency)}%)`, money(T.cont), '', ''], [t('bu_grand'), money(T.grand), money(T.act), money(T.act - T.grand)]].forEach((r, i) => {
        const tr = h('tr', i ? 'grand' : 'sub'); r.forEach((v) => tr.appendChild(h('td', '', v))); tbl.appendChild(tr);
      });
      return tbl;
    }
    function drawTop() { const w = h('div', 'bu-topwrap'); w.append(h('h2', '', `${project.title} · ${t('bu_topsheet')}`), topTable()); body.appendChild(w); }

    // Pull rates from Cast & crew and days from the schedule into Cast / Crew lines
    async function fromCrew() {
      let contacts, sched, ctx;
      try {
        [contacts, sched, ctx] = await Promise.all([Store.loadDoc(projectId, 'contacts'), Store.loadDoc(projectId, 'schedule'), Production.loadPlanContext(projectId)]);
      } catch (e) { Production.toast(Production.errText(e)); return; }
      const people = ((contacts.data && contacts.data.people) || []).filter((p) => ['cast', 'crew', 'extras'].includes(p.kind) && num(p.rate) > 0);
      if (!people.length) { Production.toast(t('bu_from_crew_none')); return; }
      const days = ((sched.data && sched.data.days) || []);
      const shootDays = Math.max(1, days.length);
      const castDays = (ch) => days.filter((d) => (d.items || []).some((i) => i.k === 's' && ctx.byId[i.id] && ctx.castOf(ctx.byId[i.id]).includes(ch))).length || 1;
      const secFor = (key, group) => {
        let s = B().sections.find((x) => x.key === key);
        if (!s) { s = { id: Production.newId(), key, name: t('sec_' + key), group, lines: [] }; B().sections.push(s); }
        return s;
      };
      let n = 0;
      people.forEach((p) => {
        const s = secFor(p.kind === 'cast' ? 'cast' : 'crew', p.kind === 'cast' ? 'atl' : 'btl');
        const d = p.kind === 'cast' && p.character ? castDays(p.character) : shootDays;
        const unit = p.per || 'day';
        const qty = unit === 'day' ? d : unit === 'week' ? Math.max(1, Math.ceil(d / 5)) : 1;
        const desc = [p.name, p.kind === 'cast' ? p.character : p.role].filter(Boolean).join(' · ');
        let l = B().sections.flatMap((x) => x.lines).find((x) => x.contact === p.id);
        if (!l) { l = { id: Production.newId(), contact: p.id, actual: '' }; s.lines.push(l); }
        Object.assign(l, { desc, qty, unit, rate: num(p.rate) });
        n++;
      });
      saver.changed(); draw();
      Production.toast(t('bu_from_crew_done', { n }));
    }

    function print() {
      const root = h('div', 'bup');
      root.appendChild(h('h1', '', `${project.title} · ${t('mod_budget')}`));
      root.appendChild(h('h2', '', t('bu_topsheet')));
      root.appendChild(topTable());
      B().sections.filter((s) => s.lines.length).forEach((s) => {
        root.appendChild(h('h2', '', `${s.name} · ${money(secTotal(s))}`));
        const tbl = h('table');
        const hr = h('tr'); ['bu_desc', 'bu_qty', 'bu_unit', 'bu_rate', 'bu_estimate', 'bu_actual'].forEach((k) => hr.appendChild(h('th', '', t(k)))); tbl.appendChild(hr);
        s.lines.forEach((l) => { const tr = h('tr'); [l.desc, l.qty, t('unit_' + (l.unit || 'flat')), money(l.rate), money(lineTotal(l)), l.actual === '' || l.actual === undefined ? '' : money(l.actual)].forEach((v) => tr.appendChild(h('td', '', String(v ?? '')))); tbl.appendChild(tr); });
        root.appendChild(tbl);
      });
      Production.printNode(root, '@page { size: A4; margin: 14mm; }', `${project.title} - ${t('mod_budget')}`);
    }

    pane.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => { tab = b.dataset.tab; draw(); }; });
    pane.querySelector('.bu-crew').onclick = fromCrew;
    pane.querySelector('.bu-print').onclick = print;

    (async () => {
      body.appendChild(h('p', 'muted pad', t('loading')));
      try { await saver.load(blank); } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error pad', t('err_network'))); return; }
      if (!Array.isArray(B().sections) || !B().sections.length) {
        B().sections = TEMPLATE.flatMap(([g, keys]) => keys.map((k) => ({ id: Production.newId(), key: k, name: t('sec_' + k), group: g, lines: [] })));
      }
      B().sections.forEach((s) => { if (!Array.isArray(s.lines)) s.lines = []; });
      draw();
    })();
    return { relabel() { I18N.apply(pane); if (saver.data) draw(); }, flush: () => saver.flush(), destroy() { saver.flush(); } };
  }
  // A fresh budget with the standard sections (also used when a planner job becomes a project)
  const template = () => ({ contingency: 10, sections: TEMPLATE.flatMap(([g, keys]) => keys.map((k) => ({ id: Production.newId(), key: k, name: t('sec_' + k), group: g, lines: [] }))) });
  window.Budget = { mount, template };
})();
