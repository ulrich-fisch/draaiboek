// Draaiboek: call sheets, built from the shooting schedule.
// Data (doc kind 'callsheets'):
// { production: { company, producer, director, ad, phone }, actors: { CHARACTER: actor name },
//   crew: [{ id, role, name, phone, call }], days: { <dayId>: { crewCall, shootCall, wrap, location, address, parking,
//   hospital, weather, sunrise, sunset, notes, cast: { CHARACTER: { pickup, makeup, onset } }, crewCalls: { <crewId>: time } } } }
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const blank = () => ({ production: {}, actors: {}, crew: [], days: {} });
  const DEFAULT_CREW = ['Director', '1st AD', 'Producer', 'DOP', 'Gaffer', 'Sound', 'Art director', 'Makeup', 'Wardrobe'];
  const DEFAULT_CREW_AF = ['Regisseur', '1ste AR', 'Vervaardiger', 'Kinematograaf', 'Beligter', 'Klank', 'Kunsdirekteur', 'Grimering', 'Kostuums'];

  function mount(pane, { projectId, project }) {
    pane.innerHTML = `
      <div class="pm">
        <div class="se-toolbar">
          <label class="inline small muted"><span data-i18n="cs_pick"></span> <select class="cs-day"></select></label>
          <button class="btn cs-mail">✉ <span data-i18n="cs_email"></span></button>
          <button class="btn ghost cs-print" data-i18n="print"></button>
          <div class="se-status"></div>
        </div>
        <div class="pm-body cs-body"></div>
      </div>`;
    I18N.apply(pane);
    const body = pane.querySelector('.cs-body'), daySel = pane.querySelector('.cs-day');
    const saver = Production.docSaver(projectId, 'callsheets', pane.querySelector('.se-status'), () => draw());
    let ctx = null, sched = null, dayId = null, previewEl = null, people = [];
    const actorOf = (ch) => D().actors[ch] || ((people.find((p) => p.kind === 'cast' && p.character === ch) || {}).name || '');
    const D = () => saver.data;

    const days = () => sched.days || [];
    const curDay = () => days().find((d) => d.id === dayId);
    const dayScenes = (d) => d.items.filter((i) => i.k === 's' && ctx.byId[i.id]).map((i) => ctx.byId[i.id]);
    const dayCast = (d) => {
      const names = new Set(); dayScenes(d).forEach((sc) => ctx.castOf(sc).forEach((n) => names.add(n)));
      return ctx.castList.filter((c) => names.has(c.name));
    };
    const dd = () => { const x = D().days[dayId] || (D().days[dayId] = {}); x.cast = x.cast || {}; x.crewCalls = x.crewCalls || {}; return x; };
    const changed = () => { saver.changed(); renderPreview(); };

    function field(obj, key, label, opts = {}) {
      const l = h('label', opts.wide ? 'wide' : '');
      l.appendChild(h('span', '', label));
      const inp = opts.area ? h('textarea') : h('input');
      if (opts.type) inp.type = opts.type;
      if (opts.area) inp.rows = 2;
      inp.value = obj[key] || ''; inp.maxLength = opts.area ? 1000 : 200;
      inp.oninput = () => { obj[key] = inp.value; changed(); };
      l.appendChild(inp);
      return l;
    }

    function draw() {
      body.innerHTML = '';
      if (!days().length) {
        const box = h('div', 'soon');
        box.append(h('h1', '', t('mod_callsheets')), h('p', '', t('cs_no_days')));
        const a = h('a', 'btn', t('go_to_schedule')); a.href = `#/p/${projectId}/schedule`; box.appendChild(a);
        body.appendChild(box); daySel.disabled = true; return;
      }
      daySel.disabled = false;
      daySel.innerHTML = '';
      days().forEach((d, i) => { const o = h('option', '', t('sc_day', { n: i + 1 }) + (d.date ? ' · ' + Production.fmtDay(d.date) : '')); o.value = d.id; daySel.appendChild(o); });
      if (!curDay()) dayId = days()[0].id;
      daySel.value = dayId;
      const d = curDay(), x = dd(), P = D().production;
      if (!x.crewCall && d.call) x.crewCall = d.call;
      if (!D().crew.length) D().crew = (I18N.lang === 'af' ? DEFAULT_CREW_AF : DEFAULT_CREW).map((role) => ({ id: Production.newId(), role, name: '', phone: '', call: '' }));

      body.className = 'pm-body cs-body cs-grid';
      const form = h('div', 'cs-form');
      // Production (shared by all days)
      const s1 = h('section', 'cs-sec'); s1.appendChild(h('h3', '', t('cs_production')));
      const g1 = h('div', 'cs-fields');
      g1.append(field(P, 'company', t('cs_company')), field(P, 'producer', t('cs_producer')), field(P, 'director', t('cs_director')), field(P, 'ad', t('cs_ad')), field(P, 'phone', t('cs_prod_phone'), { type: 'tel' }));
      s1.appendChild(g1); form.appendChild(s1);
      // This day
      const s2 = h('section', 'cs-sec'); s2.appendChild(h('h3', '', t('cs_day_details')));
      const g2 = h('div', 'cs-fields');
      g2.append(field(x, 'crewCall', t('cs_crew_call'), { type: 'time' }), field(x, 'shootCall', t('cs_shoot_call'), { type: 'time' }), field(x, 'wrap', t('cs_wrap'), { type: 'time' }),
        field(x, 'location', t('cs_location'), { wide: true }), field(x, 'address', t('cs_address'), { wide: true }), field(x, 'parking', t('cs_parking'), { wide: true }),
        field(x, 'hospital', t('cs_hospital'), { wide: true }), field(x, 'weather', t('cs_weather')), field(x, 'sunrise', t('cs_sunrise'), { type: 'time' }), field(x, 'sunset', t('cs_sunset'), { type: 'time' }),
        field(x, 'notes', t('cs_notes'), { area: true, wide: true }));
      s2.appendChild(g2); form.appendChild(s2);
      // Cast for this day
      const s3 = h('section', 'cs-sec'); s3.appendChild(h('h3', '', t('cs_cast')));
      const cast = dayCast(d);
      if (!cast.length) s3.appendChild(h('p', 'muted small', t('cs_no_scenes_day')));
      cast.forEach((c) => {
        const row = h('div', 'cs-row cs-cast');
        row.appendChild(h('b', 'cs-id', c.id + '.'));
        const ch = h('span', 'cs-char', c.name);
        const linked = (people.find((p) => p.kind === 'cast' && p.character === c.name) || {}).name;
        const actor = h('input'); actor.placeholder = linked || t('cs_actor'); actor.value = D().actors[c.name] || ''; actor.oninput = () => { D().actors[c.name] = actor.value; changed(); };
        const ct = x.cast[c.name] || (x.cast[c.name] = {});
        const time = (k, label) => { const i = h('input'); i.type = 'time'; i.value = ct[k] || ''; i.title = label; i.setAttribute('aria-label', label); i.oninput = () => { ct[k] = i.value; changed(); }; const l = h('label', 'tiny'); l.append(h('span', '', label), i); return l; };
        row.append(ch, actor, time('pickup', t('cs_pickup')), time('makeup', t('cs_makeup')), time('onset', t('cs_onset')));
        s3.appendChild(row);
      });
      form.appendChild(s3);
      // Crew (shared list, call time per day)
      const s4 = h('section', 'cs-sec'); s4.appendChild(h('h3', '', t('cs_crew')));
      D().crew.forEach((m) => {
        const row = h('div', 'cs-row cs-crew');
        const inp = (k, ph, type) => { const i = h('input'); i.placeholder = ph; if (type) i.type = type; i.value = m[k] || ''; i.oninput = () => { m[k] = i.value; changed(); }; return i; };
        const call = h('input'); call.type = 'time'; call.title = t('sc_call'); call.value = x.crewCalls[m.id] || '';
        call.oninput = () => { x.crewCalls[m.id] = call.value; changed(); };
        const del = h('button', 'icon', '✕'); del.title = t('remove'); del.onclick = () => { D().crew = D().crew.filter((y) => y !== m); saver.changed(); draw(); };
        row.append(inp('role', t('cs_role')), inp('name', t('cs_name')), inp('phone', t('cs_phone'), 'tel'), call, del);
        s4.appendChild(row);
      });
      if (people.some((p) => p.kind === 'crew')) {
        const imp = h('button', 'btn ghost small', '⇩ ' + t('cs_import_crew'));
        imp.onclick = () => {
          people.filter((p) => p.kind === 'crew').forEach((p) => {
            let m = D().crew.find((x) => x.contact === p.id) || D().crew.find((x) => !x.contact && x.role && p.role && x.role.toLowerCase() === p.role.toLowerCase() && !x.name);
            if (!m) { m = { id: Production.newId() }; D().crew.push(m); }
            Object.assign(m, { contact: p.id, role: p.role || m.role || '', name: p.name, phone: p.phone || m.phone || '' });
          });
          saver.changed(); draw();
        };
        s4.appendChild(imp);
      }
      const add = h('button', 'btn ghost small', '+ ' + t('cs_add_crew'));
      add.onclick = () => { D().crew.push({ id: Production.newId(), role: '', name: '', phone: '' }); saver.changed(); draw(); const rows = body.querySelectorAll('.cs-crew'); rows[rows.length - 1].querySelector('input').focus(); };
      s4.appendChild(add);
      form.appendChild(s4);

      const prev = h('div', 'cs-prev-wrap');
      previewEl = h('div', 'cs-sheet');
      prev.appendChild(previewEl);
      body.append(form, prev);
      renderPreview();
    }

    // The call sheet itself (used for the preview and for printing)
    function sheet(d) {
      const x = D().days[d.id] || {}, P = D().production, n = days().indexOf(d) + 1;
      const el = h('div', 'cs-paper');
      const top = h('div', 'cs-top');
      const l = h('div', 'cs-l');
      l.append(h('div', 'cs-company', P.company || ''), h('div', 'cs-title', project.title));
      [[t('cs_producer'), P.producer], [t('cs_director'), P.director], [t('cs_ad'), P.ad], [t('cs_prod_phone'), P.phone]].forEach(([k, v]) => { if (v) l.appendChild(h('div', 'cs-kv', `${k}: ${v}`)); });
      const m = h('div', 'cs-m');
      m.append(h('div', 'cs-label', t('cs_call_sheet')), h('div', 'cs-day', t('cs_day_of', { n, t: days().length })), h('div', '', d.date ? Production.fmtDay(d.date) : ''));
      const callBox = h('div', 'cs-call');
      callBox.append(h('div', 'cs-label', t('cs_general_call')), h('div', 'cs-big', x.crewCall || d.call || '—'));
      m.appendChild(callBox);
      const r = h('div', 'cs-r');
      [[t('cs_shoot_call'), x.shootCall], [t('cs_wrap'), x.wrap], [t('cs_weather'), x.weather], [t('cs_sunrise'), x.sunrise], [t('cs_sunset'), x.sunset]].forEach(([k, v]) => r.appendChild(h('div', 'cs-kv', `${k}: ${v || '—'}`)));
      top.append(l, m, r);
      el.appendChild(top);
      const loc = h('div', 'cs-loc');
      [[t('cs_location'), x.location], [t('cs_address'), x.address], [t('cs_parking'), x.parking], [t('cs_hospital'), x.hospital]].forEach(([k, v]) => { const c = h('div'); c.append(h('div', 'cs-label', k), h('div', '', v || '—')); loc.appendChild(c); });
      el.appendChild(loc);
      // Scenes
      el.appendChild(h('div', 'cs-h', t('cs_scenes')));
      const st = h('table', 'cs-t');
      const hr = h('tr'); ['#', t('bd_ie'), t('bd_set'), t('bd_dn'), t('bd_len'), t('sc_cast_ids'), t('synopsis')].forEach((k) => hr.appendChild(h('th', '', k))); st.appendChild(hr);
      let total = 0;
      d.items.forEach((it) => {
        const tr = h('tr');
        if (it.k === 'b') { const td = h('td', 'cs-bn', it.text || '—'); td.colSpan = 7; tr.appendChild(td); st.appendChild(tr); return; }
        const sc = ctx.byId[it.id]; if (!sc) return;
        total += sc.eighths;
        [sc.num, sc.ie, sc.place || sc.heading, sc.time, Production.pagesLabel(sc.eighths), ctx.castIds(sc).join(', '), ctx.synopsis(sc)].forEach((v) => tr.appendChild(h('td', '', String(v || ''))));
        st.appendChild(tr);
      });
      const tf = h('tr', 'cs-tot'); const tl = h('td', '', ''); tl.colSpan = 4; tf.append(tl, h('td', '', Production.pagesLabel(total)), h('td', ''), h('td', '')); st.appendChild(tf);
      el.appendChild(st);
      // Cast
      const cast = dayCast(d);
      if (cast.length) {
        el.appendChild(h('div', 'cs-h', t('cs_cast')));
        const ct = h('table', 'cs-t');
        const r1 = h('tr'); ['#', t('cs_character'), t('cs_actor'), t('cs_pickup'), t('cs_makeup'), t('cs_onset')].forEach((k) => r1.appendChild(h('th', '', k))); ct.appendChild(r1);
        cast.forEach((c) => { const tm = (x.cast || {})[c.name] || {}; const tr = h('tr'); [c.id, c.name, actorOf(c.name), tm.pickup, tm.makeup, tm.onset].forEach((v) => tr.appendChild(h('td', '', String(v || '')))); ct.appendChild(tr); });
        el.appendChild(ct);
      }
      // Crew
      const crew = D().crew.filter((c) => c.role || c.name);
      if (crew.length) {
        el.appendChild(h('div', 'cs-h', t('cs_crew')));
        const grid = h('div', 'cs-crewgrid');
        crew.forEach((c) => { const row = h('div', 'cs-cr'); row.append(h('span', 'cs-role', c.role), h('span', '', c.name), h('span', 'cs-ph', c.phone), h('span', 'cs-ct', (x.crewCalls || {})[c.id] || x.crewCall || '')); grid.appendChild(row); });
        el.appendChild(grid);
      }
      if (x.notes) { el.appendChild(h('div', 'cs-h', t('cs_notes'))); el.appendChild(h('div', 'cs-notes', x.notes)); }
      return el;
    }
    function renderPreview() { const d = curDay(); if (previewEl && d) { previewEl.innerHTML = ''; previewEl.appendChild(sheet(d)); } }

    // Plain-text version of the sheet for email (the server turns it into a safe email layout)
    function mailSheet(d) {
      const x = D().days[d.id] || {}, P = D().production, n = days().indexOf(d) + 1;
      const info = [[t('cs_location'), x.location], [t('cs_address'), x.address], [t('cs_parking'), x.parking], [t('cs_hospital'), x.hospital],
        [t('cs_shoot_call'), x.shootCall], [t('cs_wrap'), x.wrap], [t('cs_weather'), x.weather], [t('cs_sunrise'), x.sunrise], [t('cs_sunset'), x.sunset],
        [t('cs_producer'), P.producer], [t('cs_director'), P.director], [t('cs_ad'), P.ad], [t('cs_prod_phone'), P.phone], [t('cs_notes'), x.notes]].filter(([, v]) => v);
      const scenes = [['#', t('bd_ie'), t('bd_set'), t('bd_dn'), t('bd_len'), t('sc_cast_ids'), t('synopsis')]];
      d.items.forEach((it) => {
        if (it.k === 'b') { scenes.push(['', '', (it.text || '').toUpperCase(), '', '', '', '']); return; }
        const sc = ctx.byId[it.id]; if (sc) scenes.push([sc.num, sc.ie, sc.place || sc.heading, sc.time, Production.pagesLabel(sc.eighths), ctx.castIds(sc).join(', '), ctx.synopsis(sc)]);
      });
      const cast = [['#', t('cs_character'), t('cs_actor'), t('cs_pickup'), t('cs_makeup'), t('cs_onset')], ...dayCast(d).map((c) => { const tm = (x.cast || {})[c.name] || {}; return [c.id, c.name, actorOf(c.name), tm.pickup || '', tm.makeup || '', tm.onset || '']; })];
      const crew = [[t('cs_role'), t('cs_name'), t('cs_phone'), t('sc_call')], ...D().crew.filter((c) => c.role || c.name).map((c) => [c.role, c.name, c.phone, (x.crewCalls || {})[c.id] || x.crewCall || ''])];
      return {
        title: project.title, subtitle: `${t('cs_call_sheet')} · ${t('cs_day_of', { n, t: days().length })}${d.date ? ' · ' + Production.fmtDay(d.date) : ''}`,
        call: x.crewCall || d.call || '', callLabel: t('cs_general_call'), info,
        blocks: [{ heading: t('cs_scenes'), rows: scenes }, { heading: t('cs_cast'), rows: cast.length > 1 ? cast : [] }, { heading: t('cs_crew'), rows: crew.length > 1 ? crew : [] }],
        footer: P.company || 'Draaiboek',
      };
    }
    function emailDialog() {
      const d = curDay(); if (!d) return;
      const withMail = people.filter((p) => /\S+@\S+\.\S+/.test(p.email || ''));
      const box = h('div', 'form');
      if (!withMail.length) { box.appendChild(h('p', '', t('cs_no_emails'))); App.dialog(t('cs_email'), box, t('mod_contacts') + ' →', () => { location.hash = `#/p/${projectId}/contacts`; }); return; }
      const n = days().indexOf(d) + 1, label = t('sc_day', { n }) + (d.date ? ' · ' + Production.fmtDay(d.date) : '');
      const subj = h('input'); subj.value = `${project.title} · ${t('cs_call_sheet')} · ${label}`; subj.maxLength = 150;
      const msg = h('textarea'); msg.rows = 3; msg.value = t('cs_message_default', { d: label }); msg.maxLength = 2000;
      const l1 = h('label'); l1.append(h('span', '', t('cs_subject')), subj);
      const l2 = h('label'); l2.append(h('span', '', t('cs_message')), msg);
      const today = new Set(dayCast(d).map((c) => c.name));
      const list = h('div', 'cs-recips');
      withMail.forEach((p) => {
        const row = h('label', 'cs-recip');
        const cb = h('input'); cb.type = 'checkbox'; cb.value = p.id;
        cb.checked = p.kind === 'crew' || (p.kind === 'cast' && today.has(p.character));
        const extra = p.kind === 'cast' ? (p.character || '') + (today.has(p.character) ? ' · ' + t('cs_in_day') : '') : p.role || t('ct_' + p.kind);
        row.append(cb, h('span', '', p.name || p.email), h('small', 'muted', extra));
        list.appendChild(row);
      });
      const tools = h('div', 'cs-recip-tools');
      const all = h('button', 'link', t('cs_select_all')); all.type = 'button'; all.onclick = () => list.querySelectorAll('input').forEach((c) => { c.checked = true; });
      const none = h('button', 'link', t('cs_select_none')); none.type = 'button'; none.onclick = () => list.querySelectorAll('input').forEach((c) => { c.checked = false; });
      tools.append(h('span', 'small muted', t('cs_email_to')), all, none);
      const fallback = h('div', 'cs-fallback'); fallback.hidden = true;
      box.append(l1, l2, tools, list, fallback);
      App.dialog(t('cs_email'), box, t('cs_send'), async () => {
        const ids = [...list.querySelectorAll('input:checked')].map((c) => c.value);
        if (!ids.length) throw Object.assign(new Error(), { code: 'no_recipients' });
        await saver.flush();
        try {
          const r = await Store.emailSheet(projectId, { to: ids, subject: subj.value, message: msg.value, sheet: mailSheet(d) });
          Production.toast(t('cs_sent', { n: r.sent }) + (r.failed.length ? ' ' + t('cs_failed', { list: r.failed.map((id) => (people.find((p) => p.id === id) || {}).name || id).join(', ') }) : ''));
        } catch (e) {
          if (e.code === 'email_unavailable') {
            // No email service yet: open the person's own email app with everyone filled in
            const emails = people.filter((p) => ids.includes(p.id)).map((p) => p.email.trim());
            const sheet = mailSheet(d);
            const text = [msg.value, '', sheet.title, sheet.subtitle, `${sheet.callLabel}: ${sheet.call}`, ...sheet.info.map(([k, v]) => `${k}: ${v}`)].join('\n');
            fallback.innerHTML = '';
            const a = h('a', 'btn', '✉ ' + t('cs_email_app'));
            a.href = `mailto:?bcc=${encodeURIComponent(emails.join(','))}&subject=${encodeURIComponent(subj.value)}&body=${encodeURIComponent(text.slice(0, 1500))}`;
            fallback.append(h('p', 'small', t('cs_email_setup')), a, h('p', 'small muted', emails.join(', ')));
            fallback.hidden = false;
          }
          throw e;
        }
      });
    }
    pane.querySelector('.cs-mail').onclick = emailDialog;

    daySel.onchange = () => { dayId = daySel.value; draw(); };
    pane.querySelector('.cs-print').onclick = () => {
      const d = curDay(); if (!d) return;
      const root = h('div', 'csp'); root.appendChild(sheet(d));
      Production.printNode(root, '@page { size: A4; margin: 10mm; }', `${project.title} - ${t('cs_call_sheet')} ${t('sc_day', { n: days().indexOf(d) + 1 })}`);
    };

    (async () => {
      body.appendChild(h('p', 'muted pad', t('loading')));
      try {
        let s;
        let c;
        [ctx, s, , c] = await Promise.all([Production.loadPlanContext(projectId), Store.loadDoc(projectId, 'schedule'), saver.load(blank), Store.loadDoc(projectId, 'contacts').catch(() => ({ data: null }))]);
        people = (c.data && Array.isArray(c.data.people)) ? c.data.people : [];
        sched = Object.assign({ days: [] }, s.data || {});
        ['production', 'actors', 'days'].forEach((k) => { if (!D()[k] || typeof D()[k] !== 'object') D()[k] = {}; });
        if (!Array.isArray(D().crew)) D().crew = [];
        // Open on the next shoot day from today, if there is one
        const today = new Date().toISOString().slice(0, 10);
        const next = days().find((d) => d.date && d.date >= today);
        dayId = (next || days()[0] || {}).id || null;
      } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error pad', t('err_network'))); return; }
      draw();
    })();
    return { relabel() { I18N.apply(pane); if (ctx) draw(); }, flush: () => saver.flush(), destroy() { saver.flush(); } };
  }
  window.CallSheets = { mount };
})();
