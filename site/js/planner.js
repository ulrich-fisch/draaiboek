// Draaiboek: crew planner, laid out like Float. One timeline across ALL projects.
// Rows are people (grouped by department) or projects; bookings are bars that stretch across days.
// Automatic bookings come from each project's shoot days + Cast & crew (crew on every shoot day, cast on the days
// their character works). Manual bookings (prep, holds, unavailable, gear) live in the per-user doc 'planner':
// { bookings: [{ id, person, project, start, end, kind, note }], zoom, view }
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const KINDS = ['shoot', 'prep', 'hold', 'off'];
  const COLORS = ['#6366f1', '#0ea5e9', '#f59e0b', '#10b981', '#ec4899', '#8b5cf6', '#ef4444', '#14b8a6', '#eab308', '#f97316'];
  const ZOOM = { days: { w: 46, weeks: 5, step: 7 }, weeks: { w: 22, weeks: 13, step: 28 }, months: { w: 9, weeks: 52, step: 91 } };
  const GROUP_ORDER = ['cast', 'crew', 'extras', 'other'];
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parse = (s) => new Date(s + 'T12:00:00');
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const dayDiff = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
  const monday = (d) => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const weekNo = (d) => { const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1)); return Math.ceil(((x - y0) / 86400000 + 1) / 7); };
  const keyOf = (name, email) => (email && email.trim() ? email.trim().toLowerCase() : String(name || '').trim().toUpperCase());
  const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const loc = () => (I18N.lang === 'af' ? 'af-ZA' : 'en-ZA');

  function mount(pane) {
    pane.innerHTML = `
      <div class="pm fl-pm">
        <div class="se-toolbar fl-toolbar">
          <div class="seg fl-view"><button data-v="people" data-i18n="pl_people"></button><button data-v="projects" data-i18n="pl_projects"></button></div>
          <button class="btn ghost small pl-today" data-i18n="pl_today"></button>
          <div class="fl-nav"><button class="icon pl-prev" aria-label="◀">‹</button><b class="pl-range"></b><button class="icon pl-next" aria-label="▶">›</button></div>
          <div class="seg fl-zoom"><button data-z="days" data-i18n="pl_zoom_days"></button><button data-z="weeks" data-i18n="pl_zoom_weeks"></button><button data-z="months" data-i18n="pl_zoom_months"></button></div>
          <select class="fl-proj"></select>
          <button class="btn pl-add">+ <span data-i18n="pl_add"></span></button>
          <span class="pl-clash small"></span>
          <div class="se-status"></div>
        </div>
        <div class="pm-body fl-body"></div>
      </div>`;
    I18N.apply(pane);
    const body = pane.querySelector('.fl-body'), rangeEl = pane.querySelector('.pl-range'), clashEl = pane.querySelector('.pl-clash'), projSel = pane.querySelector('.fl-proj');
    const saver = Production.docSaver(null, 'planner', pane.querySelector('.se-status'), () => { buildAuto(); draw(); });
    let projects = [], auto = [], people = new Map(), byName = new Map(), start = monday(new Date()), search = '', projFilter = '', scrollLeft = null;
    const P = () => saver.data;
    const zoom = () => (ZOOM[P().zoom] ? P().zoom : 'days');
    const view = () => (P().view === 'projects' ? 'projects' : 'people');
    const colorOf = (pid) => { const i = projects.findIndex((p) => String(p.id) === String(pid)); return i < 0 ? '#64748b' : COLORS[i % COLORS.length]; };
    const titleOf = (pid) => (projects.find((p) => String(p.id) === String(pid)) || {}).title || t('pl_other');
    const resolve = (name) => byName.get(String(name || '').trim().toUpperCase()) || keyOf(name);

    // ---------- Who is booked when ----------
    function buildAuto() {
      auto = []; people = new Map(); byName = new Map();
      const addPerson = (name, email, kind, role) => {
        const k = email ? keyOf(name, email) : resolve(name); if (!k) return null;
        if (!people.has(k)) people.set(k, { key: k, name: name || email, kinds: new Set(), roles: new Set() });
        const pp = people.get(k);
        if (name) byName.set(String(name).trim().toUpperCase(), k);
        if (kind) pp.kinds.add(kind);
        if (role) pp.roles.add(role);
        return k;
      };
      projects.forEach((p) => {
        const days = ((p.docs.schedule || {}).days || []).filter((d) => d.date);
        const crew = ((p.docs.contacts || {}).people || []).filter((x) => ['cast', 'crew', 'extras'].includes(x.kind) && (x.name || x.email));
        const scenes = Fountain.scenes(p.docs.script && Array.isArray(p.docs.script.elements) ? p.docs.script : { elements: [] });
        const byId = Object.fromEntries(scenes.map((sc) => [sc.id, sc]));
        const bd = (p.docs.breakdown || {}).scenes || {};
        const castOf = (sc) => [...new Set([...sc.chars, ...((((bd[sc.id] || {}).tags || {}).cast) || []).map((n) => n.toUpperCase())])];
        crew.forEach((x) => {
          const k = addPerson(x.name, x.email, x.kind, x.kind === 'cast' ? x.character : x.role);
          days.forEach((d) => {
            const works = x.kind !== 'cast' || !x.character || (d.items || []).some((i) => i.k === 's' && byId[i.id] && castOf(byId[i.id]).includes(x.character));
            if (works) auto.push({ person: k, project: p.id, date: d.date, kind: 'shoot', note: x.kind === 'cast' && x.character ? x.character : x.role || '' });
          });
        });
      });
      P().bookings.forEach((b) => addPerson(b.person, null, null, null));
    }

    // Bars for one row: consecutive auto days of the same project merge into one bar; manual bookings are ranges
    function barsFor(filter) {
      const out = [];
      const groups = new Map();
      auto.filter(filter.auto).forEach((b) => { const k = b.person + '|' + b.project; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b); });
      groups.forEach((list) => {
        const dates = [...new Set(list.map((b) => b.date))].sort();
        let s = dates[0], prev = dates[0];
        const push = (a, z) => out.push({ start: a, end: z, project: list[0].project, kind: 'shoot', auto: true, note: list[0].note });
        for (let i = 1; i < dates.length; i++) { if (dayDiff(prev, dates[i]) !== 1) { push(s, prev); s = dates[i]; } prev = dates[i]; }
        if (s) push(s, prev);
      });
      P().bookings.filter(filter.manual).forEach((b) => out.push({ ...b, end: b.end || b.start, auto: false }));
      return out;
    }
    function lanes(bars) { // stack overlapping bars on top of each other, like Float
      const ends = [];
      bars.sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end));
      bars.forEach((b) => { let l = ends.findIndex((e) => e < b.start); if (l < 0) { l = ends.length; ends.push(b.end); } else ends[l] = b.end; b.lane = l; });
      return Math.max(1, ends.length);
    }
    // Dates where someone is double-booked (two projects on one day, or busy while unavailable)
    function clashDates(bars) {
      const byDate = {};
      bars.forEach((b) => { for (let d = b.start; d <= b.end; d = addDays(d, 1)) (byDate[d] = byDate[d] || []).push(b); });
      const out = new Set();
      Object.entries(byDate).forEach(([d, list]) => {
        const busy = list.filter((b) => b.kind !== 'off');
        if (new Set(busy.map((b) => String(b.project || b.id))).size > 1 || (list.some((b) => b.kind === 'off') && busy.length)) out.add(d);
      });
      return out;
    }
    const personFilter = (key) => ({
      auto: (b) => b.person === key && (!projFilter || String(b.project) === projFilter),
      manual: (b) => resolve(b.person) === key && (!projFilter || String(b.project || '') === projFilter),
    });
    function countClashes() {
      const today = iso(new Date());
      let n = 0;
      people.forEach((p) => { clashDates(barsFor(personFilter(p.key))).forEach((d) => { if (d >= today) n++; }); });
      return n;
    }

    // ---------- Drawing ----------
    function draw() {
      const old = body.querySelector('.fl'); if (old) scrollLeft = old.scrollLeft;
      const z = ZOOM[zoom()], W = z.w, days = [];
      for (let i = 0; i < z.weeks * 7; i++) { const d = new Date(start); d.setDate(d.getDate() + i); days.push(d); }
      const first = iso(days[0]), last = iso(days[days.length - 1]), today = iso(new Date());
      pane.querySelectorAll('.fl-zoom button').forEach((b) => b.classList.toggle('on', b.dataset.z === zoom()));
      pane.querySelectorAll('.fl-view button').forEach((b) => b.classList.toggle('on', b.dataset.v === view()));
      rangeEl.textContent = `${days[0].toLocaleDateString(loc(), { day: 'numeric', month: 'short' })} – ${days[days.length - 1].toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' })}`;
      projSel.innerHTML = ''; projSel.appendChild(h('option', '', t('pl_all_projects'))).value = '';
      projects.forEach((p) => { const o = h('option', '', p.title); o.value = String(p.id); projSel.appendChild(o); });
      projSel.value = projFilter;
      const n = countClashes();
      clashEl.textContent = n ? '⚠ ' + t('pl_clashes', { n }) : '✓ ' + t('pl_no_clashes');
      clashEl.className = 'pl-clash small ' + (n ? 'bad' : 'ok');
      body.innerHTML = '';
      const wrap = h('div', 'fl');
      const tw = days.length * W;

      // Header: months on top, then days (or week numbers when zoomed out)
      const head = h('div', 'fl-row fl-head');
      const corner = h('div', 'fl-left fl-corner');
      if (view() === 'people') {
        const si = h('input', 'fl-search'); si.type = 'search'; si.placeholder = t('pl_search'); si.value = search;
        si.oninput = () => { search = si.value; const pos = si.selectionStart; draw(); const again = body.querySelector('.fl-search'); if (again) { again.focus(); again.setSelectionRange(pos, pos); } };
        corner.appendChild(si);
      }
      head.appendChild(corner);
      const tl = h('div', 'fl-tl'); tl.style.width = tw + 'px';
      const months = h('div', 'fl-months'), dayRow = h('div', 'fl-days');
      let mStart = 0;
      days.forEach((d, i) => {
        if (i === days.length - 1 || days[i + 1].getMonth() !== d.getMonth()) {
          const m = h('div', 'fl-month', d.toLocaleDateString(loc(), { month: (i - mStart + 1) * W > 90 ? 'long' : 'short', year: 'numeric' }));
          m.style.left = mStart * W + 'px'; m.style.width = (i - mStart + 1) * W + 'px'; months.appendChild(m); mStart = i + 1;
        }
        const we = (d.getDay() + 6) % 7 >= 5;
        if (zoom() === 'days') {
          const c = h('div', 'fl-day' + (we ? ' we' : '') + (iso(d) === today ? ' today' : ''));
          c.style.left = i * W + 'px'; c.style.width = W + 'px';
          c.append(h('small', '', d.toLocaleDateString(loc(), { weekday: 'short' }).replace('.', '')), h('b', '', d.getDate()));
          dayRow.appendChild(c);
        } else if (d.getDay() === 1) {
          const c = h('div', 'fl-day fl-wk'); c.style.left = i * W + 'px'; c.style.width = 7 * W + 'px';
          c.append(h('small', '', t('pl_wk', { n: weekNo(d) })), h('b', '', zoom() === 'weeks' ? d.getDate() + ' ' + d.toLocaleDateString(loc(), { month: 'short' }) : ''));
          dayRow.appendChild(c);
        }
      });
      tl.append(months, dayRow);
      head.appendChild(tl);
      wrap.appendChild(head);

      // Background shared by every row: weekends shaded, a line for today
      const grid = (height) => {
        const g = h('div', 'fl-grid'); g.style.width = tw + 'px'; g.style.height = height + 'px';
        g.style.backgroundSize = `${W}px 100%`;
        days.forEach((d, i) => { if ((d.getDay() + 6) % 7 >= 5) { const s = h('div', 'fl-we'); s.style.left = i * W + 'px'; s.style.width = W + 'px'; g.appendChild(s); } });
        const ti = dayDiff(first, today);
        if (ti >= 0 && ti < days.length) { const l = h('div', 'fl-now'); l.style.left = (ti * W + W / 2) + 'px'; g.appendChild(l); }
        return g;
      };
      const barEl = (b, clash) => {
        const s = b.start < first ? first : b.start, e = b.end > last ? last : b.end;
        if (e < first || s > last) return null;
        const left = dayDiff(first, s) * W, width = (dayDiff(s, e) + 1) * W;
        const el = h('div', `fl-bar k-${b.kind}${b.auto ? ' auto' : ''}${clash ? ' clash' : ''}`);
        el.style.left = (left + 2) + 'px'; el.style.width = Math.max(4, width - 4) + 'px'; el.style.top = (6 + b.lane * 30) + 'px';
        el.style.setProperty('--c', b.kind === 'off' ? '#94a3b8' : colorOf(b.project));
        // Bookings not tied to a project show their note (or type) instead of "Other"
        const noProj = !b.auto && !b.project;
        const label = b.kind === 'off' ? t('pl_unavailable') : view() === 'projects' ? b.label : noProj ? (b.note || t('bk_' + b.kind)) : titleOf(b.project);
        const sub = b.kind === 'off' ? b.note : noProj ? (b.note ? t('bk_' + b.kind) : '') : (b.note || (b.kind !== 'shoot' ? t('bk_' + b.kind) : ''));
        if (width > 30) { el.appendChild(h('span', 'fl-bt', label)); if (sub && width > 90) el.appendChild(h('span', 'fl-bs', sub)); }
        el.title = `${label}${sub ? ' · ' + sub : ''}\n${Production.fmtDay(b.start)}${b.end !== b.start ? ' – ' + Production.fmtDay(b.end) : ''}${b.auto ? '\n(' + t('pl_auto') + ')' : ''}${clash ? '\n⚠ ' + t('pl_clash') : ''}`;
        if (!b.auto) {
          el.appendChild(h('span', 'fl-grip l')); el.appendChild(h('span', 'fl-grip r'));
          el.addEventListener('pointerdown', (ev) => startBarDrag(ev, b, el, W));
        } else el.onclick = () => { if (b.project) location.hash = `#/p/${b.project}/schedule`; };
        return el;
      };

      if (view() === 'projects') drawProjects(wrap, grid, barEl, tw);
      else drawPeople(wrap, grid, barEl, first, last, W, tw, days.length);
      body.appendChild(wrap);
      body.appendChild(h('p', 'muted small fl-hint', t('pl_drag_hint') + ' ' + t('pl_legend')));
      // Keep the same scroll position after a redraw; on first open, bring today into view
      if (scrollLeft !== null) wrap.scrollLeft = scrollLeft;
      else { const ti = dayDiff(first, today); if (ti > 3) wrap.scrollLeft = (ti - 2) * W; }
    }

    function drawPeople(wrap, grid, barEl, first, last, W, tw, nDays) {
      const q = search.trim().toLowerCase();
      const rows = [...people.values()].filter((p) => !q || p.name.toLowerCase().includes(q) || [...p.roles].some((r) => String(r).toLowerCase().includes(q)));
      if (!people.size) { wrap.appendChild(h('p', 'fl-empty', t('pl_empty'))); return; }
      if (!rows.length) { wrap.appendChild(h('p', 'fl-empty', t('pl_no_match'))); return; }
      const groupOf = (p) => (p.kinds.has('cast') ? 'cast' : p.kinds.has('crew') ? 'crew' : p.kinds.has('extras') ? 'extras' : 'other');
      GROUP_ORDER.forEach((g) => {
        const list = rows.filter((p) => groupOf(p) === g).sort((a, b) => a.name.localeCompare(b.name));
        if (!list.length) return;
        const gh = h('div', 'fl-row fl-group');
        const gl = h('div', 'fl-left'); gl.append(h('b', '', g === 'other' ? t('pl_other_people') : t('ct_' + g)), h('small', '', String(list.length)));
        const gt = h('div', 'fl-tl'); gt.style.width = tw + 'px';
        gh.append(gl, gt); wrap.appendChild(gh);
        list.forEach((p) => {
          const bars = barsFor(personFilter(p.key));
          const nl = lanes(bars);
          const clashes = clashDates(bars);
          const height = Math.max(48, 12 + nl * 30);
          const row = h('div', 'fl-row'); row.style.height = height + 'px';
          const left = h('div', 'fl-left fl-person');
          const av = h('span', 'fl-av', initials(p.name)); av.style.background = COLORS[[...p.key].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
          const info = h('div', 'fl-info');
          info.append(h('b', '', p.name), h('small', '', [...p.roles].filter(Boolean).slice(0, 2).join(', ') || [...p.kinds].map((k) => t('ct_' + k)).join(', ')));
          // Days booked in the visible range (Float shows scheduled hours here)
          const booked = new Set();
          bars.forEach((b) => { if (b.kind === 'off') return; for (let d = b.start < first ? first : b.start; d <= b.end && d <= last; d = addDays(d, 1)) booked.add(d); });
          left.append(av, info, h('span', 'fl-util' + (clashes.size ? ' bad' : ''), (clashes.size ? '⚠ ' : '') + t('pl_booked', { n: booked.size })));
          const lane = h('div', 'fl-tl fl-lane'); lane.style.width = tw + 'px';
          lane.appendChild(grid(height));
          bars.forEach((b) => { const hit = [...clashes].some((d) => d >= b.start && d <= b.end); const el = barEl(b, hit); if (el) lane.appendChild(el); });
          lane.addEventListener('pointerdown', (ev) => { if (ev.target.closest('.fl-bar')) return; startCreateDrag(ev, lane, p.name, first, W, nDays); });
          row.append(left, lane);
          wrap.appendChild(row);
        });
      });
    }

    function drawProjects(wrap, grid, barEl, tw) {
      const list = projects.filter((p) => !projFilter || String(p.id) === projFilter);
      if (!list.length) { wrap.appendChild(h('p', 'fl-empty', t('pl_empty'))); return; }
      list.forEach((p) => {
        const days = [...new Set(((p.docs.schedule || {}).days || []).filter((d) => d.date).map((d) => d.date))].sort();
        const crewN = new Set(auto.filter((b) => b.project === p.id).map((b) => b.person)).size;
        const bars = [];
        let s = days[0], prev = days[0];
        const push = (a, z) => bars.push({ start: a, end: z, project: p.id, kind: 'shoot', auto: true, label: p.title, note: t('pl_people_count', { n: crewN }) });
        for (let i = 1; i < days.length; i++) { if (dayDiff(prev, days[i]) !== 1) { push(s, prev); s = days[i]; } prev = days[i]; }
        if (s) push(s, prev);
        P().bookings.filter((b) => String(b.project) === String(p.id)).forEach((b) => bars.push({ ...b, end: b.end || b.start, auto: false, label: b.person }));
        const nl = lanes(bars);
        const height = Math.max(48, 12 + nl * 30);
        const row = h('div', 'fl-row'); row.style.height = height + 'px';
        const left = h('div', 'fl-left fl-person fl-link');
        const av = h('span', 'fl-av sq', initials(p.title)); av.style.background = colorOf(p.id);
        const info = h('div', 'fl-info'); info.append(h('b', '', p.title), h('small', '', `${t('pl_shoot_days', { n: days.length })} · ${t('pl_people_count', { n: crewN })}`));
        left.append(av, info);
        left.onclick = () => { location.hash = `#/p/${p.id}/schedule`; };
        const lane = h('div', 'fl-tl fl-lane'); lane.style.width = tw + 'px';
        lane.appendChild(grid(height));
        bars.forEach((b) => { const el = barEl(b, false); if (el) lane.appendChild(el); });
        row.append(left, lane);
        wrap.appendChild(row);
      });
    }

    // ---------- Dragging (pointer events work for mouse and touch) ----------
    function startCreateDrag(ev, lane, person, first, W, nDays) {
      if (ev.button !== 0) return;
      const r = lane.getBoundingClientRect();
      const dayAt = (x) => Math.max(0, Math.min(nDays - 1, Math.floor((x - r.left) / W)));
      const d0 = dayAt(ev.clientX);
      const ghost = h('div', 'fl-bar fl-ghost'); ghost.style.top = '6px'; lane.appendChild(ghost);
      let d1 = d0;
      const place = () => { const a = Math.min(d0, d1), b = Math.max(d0, d1); ghost.style.left = (a * W + 2) + 'px'; ghost.style.width = ((b - a + 1) * W - 4) + 'px'; };
      place();
      const move = (e) => { d1 = dayAt(e.clientX); place(); };
      const up = () => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
        ghost.remove();
        editBooking(null, person, addDays(first, Math.min(d0, d1)), addDays(first, Math.max(d0, d1)));
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    }
    function startBarDrag(ev, b, el, W) {
      if (ev.button !== 0) return;
      ev.preventDefault(); ev.stopPropagation();
      const mode = ev.target.classList.contains('fl-grip') ? (ev.target.classList.contains('l') ? 'left' : 'right') : 'move';
      const x0 = ev.clientX, left0 = parseFloat(el.style.left), width0 = parseFloat(el.style.width);
      let delta = 0, moved = false;
      el.classList.add('dragging');
      const move = (e) => {
        delta = Math.round((e.clientX - x0) / W); if (Math.abs(e.clientX - x0) > 4) moved = true;
        if (mode === 'move') el.style.left = (left0 + delta * W) + 'px';
        else if (mode === 'right') el.style.width = Math.max(W - 4, width0 + delta * W) + 'px';
        else { const d = Math.min(delta, Math.round((width0 + 4) / W) - 1); el.style.left = (left0 + d * W) + 'px'; el.style.width = (width0 - d * W) + 'px'; }
      };
      const up = () => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
        el.classList.remove('dragging');
        const real = P().bookings.find((y) => y.id === b.id);
        if (!real) return;
        if (!moved || !delta) { if (!moved) editBooking(real); else draw(); return; }
        const end = real.end || real.start;
        if (mode === 'move') { real.start = addDays(real.start, delta); real.end = addDays(end, delta); }
        else if (mode === 'right') { const e2 = addDays(end, delta); real.end = e2 < real.start ? real.start : e2; }
        else { const s2 = addDays(real.start, delta); real.start = s2 > end ? end : s2; }
        saver.changed(); buildAuto(); draw();
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    }

    // ---------- Add / edit a booking ----------
    function editBooking(b, person, from, to) {
      const isNew = !b;
      const x = b ? { ...b } : { id: Production.newId(), person: person || '', project: projFilter || '', start: from || iso(new Date()), end: to || from || iso(new Date()), kind: 'prep', note: '' };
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
      if (isNew && person) setTimeout(() => proj.focus(), 40);
    }

    // ---------- Toolbar ----------
    const step = () => ZOOM[zoom()].step;
    pane.querySelector('.pl-prev').onclick = () => { start.setDate(start.getDate() - step()); scrollLeft = 0; draw(); };
    pane.querySelector('.pl-next').onclick = () => { start.setDate(start.getDate() + step()); scrollLeft = 0; draw(); };
    pane.querySelector('.pl-today').onclick = () => { start = monday(new Date()); if (zoom() !== 'days') start.setDate(start.getDate() - 7); scrollLeft = null; draw(); };
    pane.querySelector('.pl-add').onclick = () => editBooking(null);
    pane.querySelectorAll('.fl-zoom button').forEach((b) => { b.onclick = () => { P().zoom = b.dataset.z; saver.changed(); scrollLeft = null; draw(); }; });
    pane.querySelectorAll('.fl-view button').forEach((b) => { b.onclick = () => { P().view = b.dataset.v; saver.changed(); draw(); }; });
    projSel.onchange = () => { projFilter = projSel.value; draw(); };

    (async () => {
      body.appendChild(h('p', 'muted pad', t('loading')));
      try {
        [projects] = await Promise.all([Store.planner(), saver.load(() => ({ bookings: [], zoom: 'days', view: 'people' }))]);
        if (!Array.isArray(P().bookings)) P().bookings = [];
        projects.forEach((p) => { p.docs = p.docs || {}; });
      } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error pad', t('err_network'))); return; }
      buildAuto();
      draw();
    })();
    return { relabel() { I18N.apply(pane); if (saver.data) draw(); }, flush: () => saver.flush(), destroy() { saver.flush(); } };
  }
  window.Planner = { mount };
})();
