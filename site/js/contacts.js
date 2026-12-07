// Draaiboek: Cast & crew. One list for cast, crew, extras, locations and suppliers.
// Data (doc kind 'contacts'): { people: [{ id, kind, name, role, character, email, phone, rate, per, notes }] }
// Call sheets (actor names, crew, email), the budget (rates) and the crew planner all read this list.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const KINDS = ['cast', 'crew', 'extras', 'locations', 'suppliers'];
  const PER = ['day', 'week', 'flat'];
  const blank = () => ({ people: [] });

  function mount(pane, { projectId }) {
    pane.innerHTML = `
      <div class="pm">
        <div class="se-toolbar">
          <div class="seg ct-tabs"></div>
          <input class="ct-search" type="search" data-i18n-ph="ct_search">
          <button class="btn ct-add">+ <span data-i18n="ct_add"></span></button>
          <div class="se-status"></div>
        </div>
        <div class="pm-body ct-body"></div>
      </div>`;
    I18N.apply(pane);
    const body = pane.querySelector('.ct-body'), tabs = pane.querySelector('.ct-tabs'), search = pane.querySelector('.ct-search');
    const saver = Production.docSaver(projectId, 'contacts', pane.querySelector('.se-status'), () => draw());
    let ctx = null, filter = 'all';
    const P = () => saver.data.people;

    function drawTabs() {
      tabs.innerHTML = '';
      ['all', ...KINDS].forEach((k) => {
        const n = k === 'all' ? P().length : P().filter((x) => x.kind === k).length;
        const b = h('button', k === filter ? 'on' : '', `${t('ct_' + k)}${n ? ' ' + n : ''}`);
        b.onclick = () => { filter = k; draw(); };
        tabs.appendChild(b);
      });
    }

    function draw(focusId) {
      drawTabs();
      body.innerHTML = '';
      const q = search.value.trim().toLowerCase();
      const list = P().filter((x) => (filter === 'all' || x.kind === filter) && (!q || [x.name, x.role, x.character, x.email, x.phone].some((v) => String(v || '').toLowerCase().includes(q))));
      // Characters in the script nobody plays yet
      const cast = new Set(P().filter((x) => x.kind === 'cast' && x.character).map((x) => x.character));
      const uncast = ctx.castList.filter((c) => !cast.has(c.name)).map((c) => c.name);
      if ((filter === 'all' || filter === 'cast') && uncast.length && ctx.castList.length) body.appendChild(h('p', 'note ct-uncast', t('ct_uncast', { list: uncast.join(', ') })));
      if (!P().length) { body.appendChild(h('p', 'muted pad', t('ct_empty'))); }
      const grid = h('div', 'ct');
      const head = h('div', 'ct-row ct-head');
      ['ct_name', 'ct_kind', 'ct_role', 'ct_character', 'ct_email', 'ct_phone', 'ct_rate', 'ct_per', 'ct_notes', ''].forEach((k) => head.appendChild(h('div', '', k ? t(k) : '')));
      if (list.length) grid.appendChild(head);
      let focusEl = null;
      list.forEach((x) => {
        const row = h('div', 'ct-row');
        const inp = (k, ph, type, max) => { const i = h('input'); if (type) i.type = type; i.placeholder = ph || ''; i.maxLength = max || 120; i.value = x[k] || ''; i.oninput = () => { x[k] = i.value; saver.changed(); }; return i; };
        const name = inp('name', t('ct_name')); name.className = 'ct-name';
        const kind = h('select'); KINDS.forEach((k) => { const o = h('option', '', t('ct_' + k)); o.value = k; kind.appendChild(o); }); kind.value = x.kind || 'crew';
        kind.onchange = () => { x.kind = kind.value; saver.changed(); draw(); };
        const chr = h('select');
        if (x.kind === 'cast') {
          chr.appendChild(h('option', '', t('ct_none_char'))).value = '';
          const names = [...new Set([...ctx.castList.map((c) => c.name), ...(x.character ? [x.character] : [])])];
          names.forEach((n) => { const o = h('option', '', n); o.value = n; chr.appendChild(o); });
          chr.value = x.character || '';
          chr.onchange = () => { x.character = chr.value; saver.changed(); draw(); };
        } else { chr.disabled = true; chr.appendChild(h('option', '', '—')); }
        const rate = inp('rate', '0', 'number'); rate.min = 0;
        const per = h('select'); PER.forEach((k) => { const o = h('option', '', t('unit_' + k)); o.value = k; per.appendChild(o); }); per.value = x.per || 'day';
        per.onchange = () => { x.per = per.value; saver.changed(); };
        const notes = inp('notes', '', null, 300);
        const del = h('button', 'icon', '✕'); del.title = t('remove');
        del.onclick = () => App.dialog(t('remove'), h('p', '', t('ct_delete_confirm', { n: x.name || t('ct_new') })), t('remove'), () => { saver.data.people = P().filter((y) => y !== x); saver.changed(); draw(); }, true);
        const cells = [[name, 'ct_name'], [kind, 'ct_kind'], [inp('role', t('ct_role')), 'ct_role'], [chr, 'ct_character'], [inp('email', 'name@example.co.za', 'email', 200), 'ct_email'],
          [inp('phone', '', 'tel', 40), 'ct_phone'], [rate, 'ct_rate'], [per, 'ct_per'], [notes, 'ct_notes']];
        cells.forEach(([el, k]) => { const c = h('div'); c.dataset.l = t(k); c.appendChild(el); row.appendChild(c); });
        const a = h('div', 'ct-act'); a.appendChild(del); row.appendChild(a);
        grid.appendChild(row);
        if (focusId === x.id) focusEl = name;
      });
      body.appendChild(grid);
      body.appendChild(h('p', 'muted small pad', t('ct_popia')));
      if (focusEl) { focusEl.focus(); focusEl.scrollIntoView({ block: 'center' }); }
    }

    pane.querySelector('.ct-add').onclick = () => {
      const x = { id: Production.newId(), kind: filter === 'all' ? 'crew' : filter, name: '', role: '', character: '', email: '', phone: '', rate: '', per: 'day', notes: '' };
      P().push(x); saver.changed(); search.value = ''; draw(x.id);
    };
    search.oninput = () => draw();

    (async () => {
      body.appendChild(h('p', 'muted pad', t('loading')));
      try {
        [ctx] = await Promise.all([Production.loadPlanContext(projectId), saver.load(blank)]);
        if (!Array.isArray(saver.data.people)) saver.data.people = [];
      } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error pad', t('err_network'))); return; }
      draw();
    })();
    return { relabel() { I18N.apply(pane); if (ctx) draw(); }, flush: () => saver.flush(), destroy() { saver.flush(); } };
  }
  window.Contacts = { mount, KINDS };
})();
