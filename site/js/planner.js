// Draaiboek: crew planner (like Float). One calendar across ALL projects.
// Automatic bookings come from each project's shoot days + Cast & crew (crew on every shoot day, cast on the days
// their character works). Manual bookings (prep, holds, unavailable, gear) live in the per-user doc 'planner':
// { bookings: [{ id, person, project, start, end, kind, note }], weeks }
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const KINDS = ['shoot', 'prep', 'hold', 'off'];
  const COLORS = ['#6366f1', '#0ea5e9', '#f59e0b', '#10b981', '#ec4899', '#8b5cf6', '#ef4444', '#14b8a6', '#eab308', '#f97316'];
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parse = (s) => new Date(s + 'T12:00:00');
  const monday = (d) => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const keyOf = (name, email) => (email && email.trim() ? email.trim().toLowerCase() : String(name || '').trim().toUpperCase());

  function mount(pane) {
    pane.innerHTML = `
      <div class="pm">
        <div class="se-toolbar">
          <button class="btn ghost small pl-prev" aria-label="◀">◀</button>
          <button class="btn ghost small pl-today" data-i18n="pl_today"></button>
          <button class="btn ghost small pl-next" aria-label="▶">▶</button>
          <b class="pl-range"></b>
          <label class="inline small muted"><span data-i18n="pl_weeks"></span> <select class="pl-weeks"><option>2</option><option>4</option><option>8</option><option>12</option></select></label>
          <button class="btn pl-add">+ <span data-i18n="pl_add"></span></button>
          <span class="pl-clash small"></span>
          <div class="se-status"></div>
        </div>
        <div class="pm-body pl-body"></div>
      </div>`;
    I18N.apply(pane);
    const body = pane.querySelector('.pl-body'), rangeEl = pane.querySelector('.pl-range'), clashEl = pane.querySelector('.pl-clash'), weeksSel = pane.querySelector('.pl-weeks');
    const saver = Production.docSaver(null, 'planner', pane.querySelector('.se-status'), () => draw());
    let projects = [], auto = [], people = new Map(), byName = new Map(), start = monday(new Date());
    // A booking typed by name matches the person from Cast & crew with that name (even if they're keyed by email)
    const resolve = (name) => byName.get(String(name || '').trim().toUpperCase()) || keyOf(name);
    const P = () => saver.data;
    const colorOf = (pid) => { const i = projects.findIndex((p) => String(p.id) === String(pid)); return i < 0 ? '#64748b' : COLORS[i % COLORS.length]; };
    const titleOf = (pid) => (projects.find((p) => String(p.id) === String(pid)) || {}).title || t('pl_other');

    // Work out who is booked when, from every project's schedule and Cast & crew
    function buildAuto() {
      auto = []; people = new Map(); byName = new Map();
      const addPerson = (name, email, kind) => {
        const k = email ? keyOf(name, email) : resolve(name); if (!k) return null;
        if (!people.has(k)) people.set(k, { key: k, name: name || email, kinds: new Set() });
        if (name) byName.set(String(name).trim().toUpperCase(), k);
        if (kind) people.get(k).kinds.add(kind); return k;
      };
      projects.forEach((p) => {
        const days = ((p.docs.schedule || {}).days || []).filter((d) => d.date);
        const crew = ((p.docs.contacts || {}).people || []).filter((x) => ['cast', 'crew', 'extras'].includes(x.kind) && (x.name || x.email));
        if (!days.length || !crew.length) { crew.forEach((x) => addPerson(x.name, x.email, x.kind)); return; }
        const scenes = Fountain.scenes(p.docs.script && Array.isArray(p.docs.script.elements) ? p.docs.script : { elements: [] });
        const byId = Object.fromEntries(scenes.map((sc) => [sc.id, sc]));
        const bd = (p.docs.breakdown || {}).scenes || {};
        const castOf = (sc) => [...new Set([...sc.chars, ...((((bd[sc.id] || {}).tags || {}).cast) || []).map((n) => n.toUpperCase())])];
        crew.forEach((x) => {
          const k = addPerson(x.name, x.email, x.kind);
          days.forEach((d) => {
            const works = x.kind !== 'cast' || !x.character || (d.items || []).some((i) => i.k === 's' && byId[i.id] && castOf(byId[i.id]).includes(x.character));
            if (works) auto.push({ person: k, project: p.id, date: d.date, kind: 'shoot', note: x.kind === 'cast' && x.character ? x.character : x.role || '' });
          });
        });
      });
      P().bookings.forEach((b) => addPerson(b.person, null, null));
    }

    // All bookings for one person on one date
    function on(key, date) {
      const list = auto.filter((b) => b.person === key && b.date === date).map((b) => ({ ...b, auto: true }));
      P().bookings.forEach((b) => { if (resolve(b.person) === key && b.start <= date && date <= (b.end || b.start)) list.push(b); });
      return list;
    }
    const isClash = (list) => { const busy = list.filter((b) => b.kind !== 'off'); const projs = new Set(busy.map((b) => String(b.project || b.id))); return projs.size > 1 || (list.some((b) => b.kind === 'off') && busy.length > 0); };

    function countClashes() {
      const today = iso(new Date());
      const dates = new Set(auto.map((b) => b.date)); P().bookings.forEach((b) => { for (let d = parse(b.start); iso(d) <= (b.end || b.start); d.setDate(d.getDate() + 1)) dates.add(iso(d)); });
      let n = 0;
      people.forEach((p) => dates.forEach((d) => { if (d >= today && isClash(on(p.key, d))) n++; }));
      return n;
    }

    function draw() {
      const weeks = Number(P().weeks) || 4;
      weeksSel.value = String(weeks);
      const days = []; for (let i = 0; i < weeks * 7; i++) { const d = new Date(start); d.setDate(d.getDate() + i); days.push(d); }
      rangeEl.textContent = `${Production.fmtDay(iso(days[0]))} – ${Production.fmtDay(iso(days[days.length - 1]))}`;
      const n = countClashes();
      clashEl.textContent = n ? '⚠ ' + t('pl_clashes', { n }) : '✓ ' + t('pl_no_clashes');
      clashEl.className = 'pl-clash small ' + (n ? 'bad' : 'ok');
      body.innerHTML = '';
      const rows = [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
      if (!rows.length) { body.appendChild(h('p', 'muted pad', t('pl_empty'))); return; }
      // Legend
      const legend = h('div', 'pl-legend');
      projects.filter((p) => auto.some((b) => b.project === p.id) || P().bookings.some((b) => String(b.project) === String(p.id))).forEach((p) => { const i = h('span', 'pl-key'); const dot = h('span', 'dot'); dot.style.background = colorOf(p.id); i.append(dot, p.title); legend.appendChild(i); });
      legend.appendChild(h('span', 'muted small', t('pl_legend')));
      body.appendChild(legend);
      const grid = h('div', 'pl-grid');
      grid.style.gridTemplateColumns = `minmax(140px, 200px) repeat(${days.length}, minmax(30px, 1fr))`;
      const today = iso(new Date());
      grid.appendChild(h('div', 'pl-corner'));
      days.forEach((d) => {
        const c = h('div', 'pl-dh' + ((d.getDay() + 6) % 7 >= 5 ? ' we' : '') + (iso(d) === today ? ' today' : ''));
        c.append(h('small', '', d.toLocaleDateString(I18N.lang === 'af' ? 'af-ZA' : 'en-ZA', { weekday: 'narrow' })), h('b', '', d.getDate()));
        if (d.getDate() === 1 || d === days[0]) c.appendChild(h('span', 'pl-mon', d.toLocaleDateString(I18N.lang === 'af' ? 'af-ZA' : 'en-ZA', { month: 'short' })));
        grid.appendChild(c);
      });
      rows.forEach((p) => {
        const nm = h('div', 'pl-name'); nm.append(h('span', '', p.name)); if (p.kinds.size) nm.appendChild(h('small', 'muted', [...p.kinds].map((k) => t('ct_' + k)).join(', ')));
        grid.appendChild(nm);
        days.forEach((d) => {
          const date = iso(d), list = on(p.key, date);
          const cell = h('div', 'pl-cell' + ((d.getDay() + 6) % 7 >= 5 ? ' we' : '') + (date === today ? ' today' : '') + (isClash(list) ? ' clash' : ''));
          list.forEach((b) => {
            const blk = h('button', 'pl-b k-' + b.kind + (b.auto ? ' auto' : ''));
            blk.style.setProperty('--c', b.kind === 'off' ? '#64748b' : colorOf(b.project));
            blk.title = `${p.name} · ${titleOf(b.project)} · ${t('bk_' + b.kind)}${b.note ? ' · ' + b.note : ''}${b.auto ? ' (' + t('pl_auto') + ')' : ''}`;
            blk.onclick = (e) => { e.stopPropagation(); if (b.auto) location.hash = `#/p/${b.project}/schedule`; else editBooking(b); };
            cell.appendChild(blk);
          });
          if (isClash(list)) cell.title = t('pl_clash');
          cell.onclick = () => editBooking(null, p.name, date);
          grid.appendChild(cell);
        });
      });
      const wrap = h('div', 'pl-wrap'); wrap.appendChild(grid);
      body.appendChild(wrap);
    }

    function editBooking(b, person, date) {
      const isNew = !b;
      const x = b ? { ...b } : { id: Production.newId(), person: person || '', project: '', start: date || iso(new Date()), end: date || iso(new Date()), kind: 'prep', note: '' };
      const f = h('div', 'form');
      const lbl = (k, el) => { const l = h('label'); l.append(h('span', '', t(k)), el); f.appendChild(l); return el; };
      const who = lbl('pl_person', h('input')); who.value = x.person; who.setAttribute('list', 'pl-people'); who.maxLength = 80;
      const dl = h('datalist'); dl.id = 'pl-people'; people.forEach((p) => { const o = h('option'); o.value = p.name; dl.appendChild(o); }); f.appendChild(dl);
      const proj = lbl('pl_project', h('select'));
      proj.appendChild(h('option', '', t('pl_other'))).value = '';
      projects.forEach((p) => { const o = h('option', '', p.title); o.value = String(p.id); proj.appendChild(o); });
      proj.value = String(x.project || '');
      const kind = lbl('pl_kind', h('select')); KINDS.forEach((k) => { const o = h('option', '', t('bk_' + k)); o.value = k; kind.appendChild(o); }); kind.value = x.kind;
      const dates = h('div', 'pl-dates');
      const s = h('input'); s.type = 'date'; s.value = x.start; const e = h('input'); e.type = 'date'; e.value = x.end || x.start;
      const ls = h('label'); ls.append(h('span', '', t('pl_start')), s); const le = h('label'); le.append(h('span', '', t('pl_end')), e);
      dates.append(ls, le); f.appendChild(dates);
      const note = lbl('pl_note', h('input')); note.value = x.note || ''; note.maxLength = 120;
      let close = null;
      if (!isNew) {
        const del = h('button', 'btn ghost small danger-text', t('pl_delete_booking')); del.type = 'button';
        del.onclick = () => { P().bookings = P().bookings.filter((y) => y.id !== b.id); saver.changed(); buildAuto(); draw(); if (close) close(); };
        f.appendChild(del);
      }
      close = App.dialog(t('pl_edit_booking'), f, t('save'), () => {
        if (!who.value.trim()) throw Object.assign(new Error(), { code: 'generic' });
        Object.assign(x, { person: who.value.trim(), project: proj.value, kind: kind.value, start: s.value || iso(new Date()), end: e.value && e.value >= s.value ? e.value : s.value, note: note.value });
        if (isNew) P().bookings.push(x); else Object.assign(P().bookings.find((y) => y.id === b.id), x);
        saver.changed(); buildAuto(); draw();
      });
    }

    pane.querySelector('.pl-prev').onclick = () => { start.setDate(start.getDate() - 7); draw(); };
    pane.querySelector('.pl-next').onclick = () => { start.setDate(start.getDate() + 7); draw(); };
    pane.querySelector('.pl-today').onclick = () => { start = monday(new Date()); draw(); };
    pane.querySelector('.pl-add').onclick = () => editBooking(null);
    weeksSel.onchange = () => { P().weeks = Number(weeksSel.value); saver.changed(); draw(); };

    (async () => {
      body.appendChild(h('p', 'muted pad', t('loading')));
      try {
        [projects] = await Promise.all([Store.planner(), saver.load(() => ({ bookings: [], weeks: 4 }))]);
        if (!Array.isArray(P().bookings)) P().bookings = [];
        projects.forEach((p) => { p.docs = p.docs || {}; });
      } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error pad', t('err_network'))); return; }
      // Start on the week of the next shoot day if nothing is booked this week
      buildAuto();
      draw();
    })();
    return { relabel() { I18N.apply(pane); if (saver.data) draw(); }, flush: () => saver.flush(), destroy() { saver.flush(); } };
  }
  window.Planner = { mount };
})();
