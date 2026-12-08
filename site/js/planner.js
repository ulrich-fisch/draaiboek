// Draaiboek: crew planner, laid out like Float. Works with Draaiboek projects AND on its own.
// - Draaiboek projects: crew are booked on every shoot day, cast on the days their character works (automatic).
// - Planner jobs: light jobs that only live here (an edit, a corporate shoot...), no script needed.
// - Team: your regular people, always shown, with hours per day; can be allowed to see this planner (Pro).
// Per-user doc 'planner': { bookings: [{ id, person, project, job, kind, start, end, hours, note }],
//   jobs: [{ id, name, client, color }], team: [{ id, name, role, email, capacity, share }], zoom, view, snapshot }
// snapshot = what team members see (rows + bars only, no project data); refreshed whenever the owner opens the planner.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const TASKS = ['preprod', 'shoot', 'edit', 'colour', 'sound', 'travel', 'admin', 'hold', 'off'];
  const COLORS = ['#6366f1', '#0ea5e9', '#f59e0b', '#10b981', '#ec4899', '#8b5cf6', '#ef4444', '#14b8a6', '#eab308', '#f97316'];
  const ZOOM = { days: { w: 46, weeks: 5, step: 7 }, weeks: { w: 22, weeks: 13, step: 28 }, months: { w: 9, weeks: 52, step: 91 } };
  const GROUP_ORDER = ['team', 'cast', 'crew', 'extras', 'other'];
  const DEFAULT_CAP = 8;
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parse = (s) => new Date(s + 'T12:00:00');
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const dayDiff = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
  const isWeekend = (s) => { const g = parse(s).getDay(); return g === 0 || g === 6; };
  const monday = (d) => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const weekNo = (d) => { const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1)); return Math.ceil(((x - y0) / 86400000 + 1) / 7); };
  const keyOf = (name, email) => (email && email.trim() ? email.trim().toLowerCase() : String(name || '').trim().toUpperCase());
  const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const avColor = (key) => COLORS[[...String(key)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  const loc = () => (I18N.lang === 'af' ? 'af-ZA' : 'en-ZA');
  const task = (k) => (k === 'prep' ? 'preprod' : TASKS.includes(k) ? k : 'preprod');
  const peopleCount = (n) => (n === 1 ? t('pl_one_person') : t('pl_people_count', { n }));
  const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(24, n) : 0; };

  function mount(pane, opts = {}) {
    const shared = opts.shared || null; // owner id when viewing someone else's planner
    pane.innerHTML = `
      <div class="pm fl-pm">
        <div class="se-toolbar fl-toolbar">
          <div class="seg fl-view own"><button data-v="people" data-i18n="pl_people"></button><button data-v="projects" data-i18n="pl_projects"></button></div>
          <b class="fl-shared-title" hidden></b>
          <button class="btn ghost small pl-today" data-i18n="pl_today"></button>
          <div class="fl-nav"><button class="icon pl-prev" aria-label="◀">‹</button><b class="pl-range"></b><button class="icon pl-next" aria-label="▶">›</button></div>
          <div class="seg fl-zoom"><button data-z="days" data-i18n="pl_zoom_days"></button><button data-z="weeks" data-i18n="pl_zoom_weeks"></button><button data-z="months" data-i18n="pl_zoom_months"></button></div>
          <select class="fl-proj own"></select>
          <button class="btn ghost small fl-team own">👥 <span data-i18n="pl_team"></span></button>
          <button class="btn ghost small fl-job own">+ <span data-i18n="pl_add_job"></span></button>
          <button class="btn pl-add own">+ <span data-i18n="pl_add"></span></button>
          <span class="pl-clash small"></span>
          <div class="se-status"></div>
        </div>
        <div class="pm-body fl-body"></div>
      </div>`;
    I18N.apply(pane);
    if (shared) pane.querySelectorAll('.own').forEach((e) => { e.hidden = true; });
    const body = pane.querySelector('.fl-body'), rangeEl = pane.querySelector('.pl-range'), clashEl = pane.querySelector('.pl-clash'), projSel = pane.querySelector('.fl-proj');
    const saver = shared ? null : Production.docSaver(null, 'planner', pane.querySelector('.se-status'), () => { buildAuto(); draw(); });
    let projects = [], auto = [], people = new Map(), byName = new Map(), start = monday(new Date()), search = '', filter = '', scrollLeft = null;
    let sharedData = null, localView = { zoom: 'days', view: 'people' };
    const P = () => (saver ? saver.data : localView);
    const zoom = () => (ZOOM[P().zoom] ? P().zoom : 'days');
    const view = () => (!shared && P().view === 'projects' ? 'projects' : 'people');
    const jobs = () => (saver ? P().jobs : []);
    const colorOfProject = (pid) => { const i = projects.findIndex((p) => String(p.id) === String(pid)); return i < 0 ? '#64748b' : COLORS[i % COLORS.length]; };
    const jobOf = (id) => jobs().find((j) => j.id === id);
    const colorOfJob = (id) => { const j = jobOf(id); if (!j) return '#64748b'; return j.color || COLORS[(jobs().indexOf(j) + projects.length) % COLORS.length]; };
    const titleOfProject = (pid) => (projects.find((p) => String(p.id) === String(pid)) || {}).title || '';
    const resolve = (name) => byName.get(String(name || '').trim().toUpperCase()) || keyOf(name);
    function changed() { if (!saver) return; publish(); saver.changed(); }

    // ---------- People and automatic bookings ----------
    function buildAuto() {
      auto = []; people = new Map(); byName = new Map();
      const addPerson = (name, email, kind, role, extra) => {
        const k = email ? keyOf(name, email) : resolve(name); if (!k) return null;
        if (!people.has(k)) people.set(k, { key: k, name: name || email, kinds: new Set(), roles: new Set(), team: false, capacity: DEFAULT_CAP });
        const pp = people.get(k);
        if (name) byName.set(String(name).trim().toUpperCase(), k);
        if (kind) pp.kinds.add(kind);
        if (role) pp.roles.add(role);
        if (extra) Object.assign(pp, extra);
        return k;
      };
      (P().team || []).forEach((m) => { if (m.name || m.email) addPerson(m.name, m.email, null, m.role, { team: true, capacity: num(m.capacity) || DEFAULT_CAP }); });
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
            if (works) auto.push({ person: k, project: p.id, date: d.date, note: x.kind === 'cast' && x.character ? x.character : x.role || '' });
          });
        });
      });
      (P().bookings || []).forEach((b) => addPerson(b.person, null, null, null));
    }

    // Turn bookings into bars (consecutive shoot days of one project merge into one bar)
    function barLabel(b) {
      if (b.kind === 'off') return { label: t('bk_off'), sub: b.note || '' };
      if (b.project) return { label: titleOfProject(b.project) || t('pl_no_project'), sub: [t('bk_' + task(b.kind)), b.note].filter(Boolean).join(' · ') };
      if (b.job) { const j = jobOf(b.job); return { label: j ? j.name : t('pl_no_project'), sub: [t('bk_' + task(b.kind)), b.note].filter(Boolean).join(' · ') }; }
      return { label: b.note || t('bk_' + task(b.kind)), sub: b.note ? t('bk_' + task(b.kind)) : '' };
    }
    function personBars(p, flt) {
      const out = [];
      const list = auto.filter((b) => b.person === p.key && (!flt || flt === 'p:' + b.project));
      const groups = new Map();
      list.forEach((b) => { if (!groups.has(b.project)) groups.set(b.project, []); groups.get(b.project).push(b); });
      groups.forEach((items, pid) => {
        const dates = [...new Set(items.map((b) => b.date))].sort();
        let s = dates[0], prev = dates[0];
        const push = (a, z) => out.push({ start: a, end: z, kind: 'shoot', auto: true, hours: p.capacity, color: colorOfProject(pid), label: titleOfProject(pid), sub: items[0].note, link: pid });
        for (let i = 1; i < dates.length; i++) { if (dayDiff(prev, dates[i]) !== 1) { push(s, prev); s = dates[i]; } prev = dates[i]; }
        if (s) push(s, prev);
      });
      (P().bookings || []).filter((b) => resolve(b.person) === p.key && (!flt || flt === (b.project ? 'p:' + b.project : b.job ? 'j:' + b.job : 'x'))).forEach((b) => {
        const k = task(b.kind), hrs = num(b.hours) || p.capacity, lab = barLabel(b);
        out.push({ id: b.id, start: b.start, end: b.end || b.start, kind: k, auto: false, hours: hrs, partial: hrs < p.capacity,
          color: b.kind === 'off' ? '#94a3b8' : b.project ? colorOfProject(b.project) : b.job ? colorOfJob(b.job) : '#64748b', label: lab.label, sub: lab.sub });
      });
      return out;
    }

    // People rows (shared view builds the same rows from the snapshot)
    function peopleRows() {
      if (shared) return ((sharedData && sharedData.snapshot && sharedData.snapshot.rows) || []).map((r, i) => ({ key: 'r' + i, name: r.name, sub: r.role || '', group: r.group || 'other', capacity: r.capacity || DEFAULT_CAP, color: r.color || avColor(r.name), bars: (r.bars || []).map((b) => ({ ...b, auto: true, readonly: true })) }));
      const groupOf = (p) => (p.team ? 'team' : p.kinds.has('cast') ? 'cast' : p.kinds.has('crew') ? 'crew' : p.kinds.has('extras') ? 'extras' : 'other');
      return [...people.values()].map((p) => ({ key: p.key, name: p.name, sub: [...p.roles].filter(Boolean).slice(0, 2).join(', ') || [...p.kinds].map((k) => t('ct_' + k)).join(', '), group: groupOf(p), capacity: p.capacity, color: avColor(p.key), bars: personBars(p, filter) }));
    }
    // Days where someone has more hours than they have in a day, or is booked while unavailable
    function overbooked(row) {
      const load = {}, off = {};
      row.bars.forEach((b) => { for (let d = b.start; d <= b.end; d = addDays(d, 1)) { if (b.kind === 'off') off[d] = true; else load[d] = (load[d] || 0) + (b.hours || row.capacity); } });
      const out = new Set();
      Object.keys(load).forEach((d) => { if (load[d] > row.capacity + 0.01 || off[d]) out.add(d); });
      return out;
    }
    function lanes(bars) { // stack overlapping bars, like Float
      const ends = [];
      bars.sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end));
      bars.forEach((b) => { let l = ends.findIndex((e) => e < b.start); if (l < 0) { l = ends.length; ends.push(b.end); } else ends[l] = b.end; b.lane = l; });
      return Math.max(1, ends.length);
    }

    // What team members get to see: rows and bars only (nothing from inside the projects)
    function publish() {
      if (!saver) return;
      const sharing = (P().team || []).some((m) => m.share && m.email);
      if (!sharing) { P().snapshot = null; return; }
      const from = addDays(iso(new Date()), -31);
      const saved = filter; filter = '';
      P().snapshot = { at: Date.now(), rows: peopleRows().map((r) => ({ name: r.name, role: r.sub, group: r.group, capacity: r.capacity, color: r.color,
        bars: r.bars.filter((b) => b.end >= from).map((b) => ({ start: b.start, end: b.end, kind: b.kind, hours: b.hours, partial: !!b.partial, color: b.color, label: b.label, sub: b.sub })) })) };
      filter = saved;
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
      if (!shared) {
        projSel.innerHTML = ''; projSel.appendChild(h('option', '', t('pl_all_projects'))).value = '';
        if (projects.length) { const g = h('optgroup'); g.label = t('pl_dr_projects'); projects.forEach((p) => { const o = h('option', '', p.title); o.value = 'p:' + p.id; g.appendChild(o); }); projSel.appendChild(g); }
        if (jobs().length) { const g = h('optgroup'); g.label = t('pl_jobs'); jobs().forEach((j) => { const o = h('option', '', j.name); o.value = 'j:' + j.id; g.appendChild(o); }); projSel.appendChild(g); }
        projSel.value = filter;
      } else {
        const tt = pane.querySelector('.fl-shared-title'); tt.hidden = false; tt.textContent = t('pl_shared_title', { n: (sharedData && sharedData.owner) || '' });
      }
      const rows = peopleRows();
      let n = 0; rows.forEach((r) => overbooked(r).forEach((d) => { if (d >= today) n++; }));
      clashEl.textContent = n ? '⚠ ' + t('pl_clashes', { n }) : '✓ ' + t('pl_no_clashes');
      clashEl.className = 'pl-clash small ' + (n ? 'bad' : 'ok');
      body.innerHTML = '';
      const wrap = h('div', 'fl');
      const tw = days.length * W;

      // Header: months, then days (or week numbers when zoomed out)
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

      const grid = (height) => {
        const g = h('div', 'fl-grid'); g.style.width = tw + 'px'; g.style.height = height + 'px';
        g.style.backgroundSize = `${W}px 100%`;
        days.forEach((d, i) => { if ((d.getDay() + 6) % 7 >= 5) { const s = h('div', 'fl-we'); s.style.left = i * W + 'px'; s.style.width = W + 'px'; g.appendChild(s); } });
        const ti = dayDiff(first, today);
        if (ti >= 0 && ti < days.length) { const l = h('div', 'fl-now'); l.style.left = (ti * W + W / 2) + 'px'; g.appendChild(l); }
        return g;
      };
      const barEl = (b, clash, capacity) => {
        const s = b.start < first ? first : b.start, e = b.end > last ? last : b.end;
        if (e < first || s > last) return null;
        const left = dayDiff(first, s) * W, width = (dayDiff(s, e) + 1) * W;
        const el = h('div', `fl-bar k-${b.kind}${b.auto ? ' auto' : ''}${b.partial ? ' partial' : ''}${clash ? ' clash' : ''}${b.readonly ? ' ro' : ''}`);
        el.style.left = (left + 2) + 'px'; el.style.width = Math.max(4, width - 4) + 'px'; el.style.top = (6 + b.lane * 30) + 'px';
        el.style.setProperty('--c', b.color || '#64748b');
        const hrs = b.partial ? ' · ' + t('pl_hours_short', { h: b.hours }) : '';
        if (width > 30) { el.appendChild(h('span', 'fl-bt', b.label)); if ((b.sub || hrs) && width > 80) el.appendChild(h('span', 'fl-bs', (b.sub || '') + hrs)); }
        el.title = `${b.label}${b.sub ? ' · ' + b.sub : ''}${hrs}\n${Production.fmtDay(b.start)}${b.end !== b.start ? ' – ' + Production.fmtDay(b.end) : ''}${b.auto && !b.readonly ? '\n(' + t('pl_auto') + ')' : ''}${clash ? '\n⚠ ' + t('pl_overbooked') : ''}`;
        if (b.readonly) return el;
        if (!b.auto) {
          el.appendChild(h('span', 'fl-grip l')); el.appendChild(h('span', 'fl-grip r'));
          el.addEventListener('pointerdown', (ev) => startBarDrag(ev, b, el, W));
        } else el.onclick = () => { if (b.link) location.hash = `#/p/${b.link}/schedule`; };
        return el;
      };

      if (view() === 'projects') drawProjects(wrap, grid, barEl, tw);
      else drawPeople(wrap, grid, barEl, rows, first, last, W, tw, days.length);
      body.appendChild(wrap);
      body.appendChild(h('p', 'muted small fl-hint', shared ? t('pl_shared_note', { n: (sharedData && sharedData.owner) || '' }) : t('pl_drag_hint') + ' ' + t('pl_legend')));
      if (scrollLeft !== null) wrap.scrollLeft = scrollLeft;
      else { const ti = dayDiff(first, today); if (ti > 3) wrap.scrollLeft = (ti - 2) * W; }
    }

    function drawPeople(wrap, grid, barEl, all, first, last, W, tw, nDays) {
      const q = search.trim().toLowerCase();
      const rows = all.filter((r) => !q || r.name.toLowerCase().includes(q) || String(r.sub).toLowerCase().includes(q));
      if (!all.length) { wrap.appendChild(h('p', 'fl-empty', shared ? t('pl_shared_none') : t('pl_empty'))); return; }
      if (!rows.length) { wrap.appendChild(h('p', 'fl-empty', t('pl_no_match'))); return; }
      GROUP_ORDER.forEach((g) => {
        const list = rows.filter((r) => r.group === g).sort((a, b) => a.name.localeCompare(b.name));
        if (!list.length) return;
        const gh = h('div', 'fl-row fl-group');
        const gl = h('div', 'fl-left'); gl.append(h('b', '', g === 'team' ? t('pl_team_group') : g === 'other' ? t('pl_other_people') : t('ct_' + g)), h('small', '', String(list.length)));
        const gt = h('div', 'fl-tl'); gt.style.width = tw + 'px';
        gh.append(gl, gt); wrap.appendChild(gh);
        list.forEach((r) => {
          const nl = lanes(r.bars);
          const over = overbooked(r);
          const height = Math.max(48, 12 + nl * 30);
          const row = h('div', 'fl-row'); row.style.height = height + 'px';
          const left = h('div', 'fl-left fl-person');
          const av = h('span', 'fl-av', initials(r.name)); av.style.background = r.color;
          const info = h('div', 'fl-info'); info.append(h('b', '', r.name), h('small', '', r.sub));
          // Hours booked on weekdays in view, and how full that is (like Float's utilisation)
          let hours = 0, capDays = 0;
          for (let d = first; d <= last; d = addDays(d, 1)) if (!isWeekend(d)) capDays++;
          r.bars.forEach((b) => { if (b.kind === 'off') return; for (let d = b.start < first ? first : b.start; d <= b.end && d <= last; d = addDays(d, 1)) if (!isWeekend(d)) hours += b.hours || r.capacity; });
          const pct = capDays ? Math.round((hours / (capDays * r.capacity)) * 100) : 0;
          const util = h('span', 'fl-util' + (over.size ? ' bad' : pct > 0 ? ' some' : ''), (over.size ? '⚠ ' : '') + t('pl_util', { h: Math.round(hours * 10) / 10, p: pct }));
          left.append(av, info, util);
          const lane = h('div', 'fl-tl fl-lane' + (shared ? ' ro' : '')); lane.style.width = tw + 'px';
          lane.appendChild(grid(height));
          r.bars.forEach((b) => { const hit = [...over].some((d) => d >= b.start && d <= b.end); const el = barEl(b, hit, r.capacity); if (el) lane.appendChild(el); });
          if (!shared) lane.addEventListener('pointerdown', (ev) => { if (ev.target.closest('.fl-bar')) return; startCreateDrag(ev, lane, r.name, first, W, nDays); });
          row.append(left, lane);
          wrap.appendChild(row);
        });
      });
    }

    function drawProjects(wrap, grid, barEl, tw) {
      const projRows = projects.filter((p) => !filter || filter === 'p:' + p.id).map((p) => ({ type: 'p', p }));
      const jobRows = jobs().filter((j) => !filter || filter === 'j:' + j.id).map((j) => ({ type: 'j', j }));
      if (!projRows.length && !jobRows.length) { wrap.appendChild(h('p', 'fl-empty', t('pl_empty'))); return; }
      const section = (label, list) => {
        if (!list.length) return;
        const gh = h('div', 'fl-row fl-group');
        const gl = h('div', 'fl-left'); gl.append(h('b', '', label), h('small', '', String(list.length)));
        const gt = h('div', 'fl-tl'); gt.style.width = tw + 'px'; gh.append(gl, gt); wrap.appendChild(gh);
        list.forEach((x) => wrap.appendChild(x.type === 'p' ? projectRow(x.p, grid, barEl, tw) : jobRow(x.j, grid, barEl, tw)));
      };
      section(t('pl_dr_projects'), projRows);
      section(t('pl_jobs'), jobRows);
    }
    function rowShell(title, sub, color, onClick, bars, grid, barEl, tw, sq) {
      const nl = lanes(bars);
      const height = Math.max(48, 12 + nl * 30);
      const row = h('div', 'fl-row'); row.style.height = height + 'px';
      const left = h('div', 'fl-left fl-person fl-link');
      const av = h('span', 'fl-av sq', initials(title)); av.style.background = color;
      const info = h('div', 'fl-info'); info.append(h('b', '', title), h('small', '', sub));
      left.append(av, info); left.onclick = onClick;
      const lane = h('div', 'fl-tl fl-lane'); lane.style.width = tw + 'px';
      lane.appendChild(grid(height));
      bars.forEach((b) => { const el = barEl(b, false); if (el) lane.appendChild(el); });
      row.append(left, lane);
      return row;
    }
    function projectRow(p, grid, barEl, tw) {
      const days = [...new Set(((p.docs.schedule || {}).days || []).filter((d) => d.date).map((d) => d.date))].sort();
      const crewN = new Set(auto.filter((b) => b.project === p.id).map((b) => b.person)).size;
      const bars = [];
      let s = days[0], prev = days[0];
      const push = (a, z) => bars.push({ start: a, end: z, kind: 'shoot', auto: true, color: colorOfProject(p.id), label: p.title, sub: peopleCount(crewN), link: p.id });
      for (let i = 1; i < days.length; i++) { if (dayDiff(prev, days[i]) !== 1) { push(s, prev); s = days[i]; } prev = days[i]; }
      if (s) push(s, prev);
      P().bookings.filter((b) => String(b.project) === String(p.id)).forEach((b) => bars.push(manualBar(b, b.person)));
      return rowShell(p.title, `${t('pl_shoot_days', { n: days.length })} · ${peopleCount(crewN)}`, colorOfProject(p.id), () => { location.hash = `#/p/${p.id}/schedule`; }, bars, grid, barEl, tw);
    }
    function jobRow(j, grid, barEl, tw) {
      const bars = P().bookings.filter((b) => b.job === j.id).map((b) => manualBar(b, b.person));
      const people = new Set(P().bookings.filter((b) => b.job === j.id).map((b) => resolve(b.person))).size;
      return rowShell(j.name, [j.client, peopleCount(people)].filter(Boolean).join(' · '), colorOfJob(j.id), () => jobDialog(j), bars, grid, barEl, tw);
    }
    function manualBar(b, label) {
      const k = task(b.kind), hrs = num(b.hours);
      return { id: b.id, start: b.start, end: b.end || b.start, kind: k, auto: false, hours: hrs || DEFAULT_CAP, partial: !!hrs && hrs < DEFAULT_CAP,
        color: b.kind === 'off' ? '#94a3b8' : b.project ? colorOfProject(b.project) : b.job ? colorOfJob(b.job) : '#64748b', label, sub: t('bk_' + k) + (b.note ? ' · ' + b.note : '') };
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
        changed(); buildAuto(); draw();
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    }

    // ---------- Booking dialog ----------
    function editBooking(b, person, from, to) {
      const isNew = !b;
      const pre = !b && filter ? filter : '';
      const x = b ? { ...b } : { id: Production.newId(), person: person || '', project: pre.startsWith('p:') ? pre.slice(2) : '', job: pre.startsWith('j:') ? pre.slice(2) : '', start: from || iso(new Date()), end: to || from || iso(new Date()), kind: 'edit', hours: '', note: '' };
      const f = h('div', 'form');
      const lbl = (k, el) => { const l = h('label'); l.append(h('span', '', t(k)), el); f.appendChild(l); return el; };
      const who = lbl('pl_person', h('input')); who.value = x.person; who.setAttribute('list', 'pl-people'); who.maxLength = 80;
      const dl = h('datalist'); dl.id = 'pl-people'; people.forEach((p) => { const o = h('option'); o.value = p.name; dl.appendChild(o); }); f.appendChild(dl);
      const proj = lbl('pl_project_job', h('select'));
      proj.appendChild(h('option', '', t('pl_no_project'))).value = '';
      if (projects.length) { const g = h('optgroup'); g.label = t('pl_dr_projects'); projects.forEach((p) => { const o = h('option', '', p.title); o.value = 'p:' + p.id; g.appendChild(o); }); proj.appendChild(g); }
      const jg = h('optgroup'); jg.label = t('pl_jobs'); jobs().forEach((j) => { const o = h('option', '', j.name); o.value = 'j:' + j.id; jg.appendChild(o); });
      const nj = h('option', '', t('pl_new_job')); nj.value = 'new'; jg.appendChild(nj); proj.appendChild(jg);
      proj.value = x.project ? 'p:' + x.project : x.job ? 'j:' + x.job : '';
      const newJob = h('div', 'pl-newjob'); newJob.hidden = true;
      const jn = h('input'); jn.placeholder = t('pl_job_name'); jn.maxLength = 80;
      const jc = h('input'); jc.placeholder = t('pl_job_client'); jc.maxLength = 80;
      newJob.append(jn, jc); f.appendChild(newJob);
      proj.onchange = () => { newJob.hidden = proj.value !== 'new'; if (!newJob.hidden) jn.focus(); };
      const kind = lbl('pl_task', h('select')); TASKS.forEach((k) => { const o = h('option', '', t('bk_' + k)); o.value = k; kind.appendChild(o); }); kind.value = task(x.kind);
      const dates = h('div', 'pl-dates');
      const s = h('input'); s.type = 'date'; s.value = x.start; const e = h('input'); e.type = 'date'; e.value = x.end || x.start;
      const ls = h('label'); ls.append(h('span', '', t('pl_start')), s); const le = h('label'); le.append(h('span', '', t('pl_end')), e);
      dates.append(ls, le); f.appendChild(dates);
      const hrs = lbl('pl_hours', h('input')); hrs.type = 'number'; hrs.min = 0.5; hrs.max = 24; hrs.step = 0.5; hrs.value = x.hours || ''; hrs.placeholder = t('pl_hours_hint');
      const note = lbl('pl_note', h('input')); note.value = x.note || ''; note.maxLength = 120;
      let close = null;
      if (!isNew) {
        const del = h('button', 'btn ghost small danger-text', t('pl_delete_booking')); del.type = 'button';
        del.onclick = () => { P().bookings = P().bookings.filter((y) => y.id !== b.id); changed(); buildAuto(); draw(); if (close) close(); };
        f.appendChild(del);
      }
      close = App.dialog(t('pl_edit_booking'), f, t('save'), () => {
        if (!who.value.trim()) throw Object.assign(new Error(), { code: 'generic' });
        let project = '', job = '';
        if (proj.value === 'new') {
          if (!jn.value.trim()) { jn.focus(); throw Object.assign(new Error(), { code: 'generic' }); }
          const j = { id: Production.newId(), name: jn.value.trim(), client: jc.value.trim(), color: '' };
          P().jobs.push(j); job = j.id;
        } else if (proj.value.startsWith('p:')) project = proj.value.slice(2);
        else if (proj.value.startsWith('j:')) job = proj.value.slice(2);
        Object.assign(x, { person: who.value.trim(), project, job, kind: kind.value, start: s.value || iso(new Date()), end: e.value && e.value >= s.value ? e.value : s.value, hours: num(hrs.value) || '', note: note.value });
        if (isNew) P().bookings.push(x); else Object.assign(P().bookings.find((y) => y.id === b.id), x);
        changed(); buildAuto(); draw();
      });
      if (isNew && person) setTimeout(() => proj.focus(), 40);
    }

    // ---------- Planner jobs ----------
    function jobDialog(j) {
      const isNew = !j;
      const x = j ? { ...j } : { id: Production.newId(), name: '', client: '', color: '' };
      const f = h('div', 'form');
      const lbl = (k, el) => { const l = h('label'); l.append(h('span', '', t(k)), el); f.appendChild(l); return el; };
      const name = lbl('pl_job_name', h('input')); name.value = x.name; name.maxLength = 80;
      const client = lbl('pl_job_client', h('input')); client.value = x.client || ''; client.maxLength = 80;
      const sw = h('div', 'pl-swatches');
      let color = x.color || (isNew ? COLORS[(jobs().length + projects.length) % COLORS.length] : colorOfJob(x.id));
      COLORS.forEach((c) => { const b = h('button', 'pl-sw' + (c === color ? ' on' : '')); b.type = 'button'; b.style.background = c; b.onclick = () => { color = c; sw.querySelectorAll('.pl-sw').forEach((y) => y.classList.toggle('on', y === b)); }; sw.appendChild(b); });
      const lc = h('label'); lc.append(h('span', '', t('pl_job_color')), sw); f.appendChild(lc);
      let close = null;
      if (!isNew) {
        const conv = h('button', 'btn ghost small', '⇪ ' + t('pl_job_to_project')); conv.type = 'button'; conv.title = t('pl_job_to_project_hint');
        conv.onclick = async () => {
          try {
            const p = await Store.createProject({ title: name.value.trim() || j.name, kind: 'other', logline: client.value.trim() });
            P().bookings.forEach((b) => { if (b.job === j.id) { b.job = ''; b.project = String(p.id); } });
            P().jobs = P().jobs.filter((y) => y.id !== j.id);
            changed(); if (close) close();
            projects = await Store.planner(); projects.forEach((q) => { q.docs = q.docs || {}; });
            buildAuto(); changed(); draw();
            Production.toast(t('pl_job_converted', { n: p.title }));
          } catch (e) { if (e.code === 'pro_required') { if (close) close(); App.plansDialog(t('plan_limit')); } else Production.toast(Production.errText(e)); }
        };
        const del = h('button', 'btn ghost small danger-text', t('pl_job_delete')); del.type = 'button';
        del.onclick = () => { if (close) close(); App.dialog(t('pl_job_delete'), h('p', '', t('pl_job_delete_confirm', { n: j.name })), t('delete'), () => { P().bookings.forEach((b) => { if (b.job === j.id) b.job = ''; }); P().jobs = P().jobs.filter((y) => y.id !== j.id); changed(); buildAuto(); draw(); }, true); };
        const row = h('div', 'pl-jobact'); row.append(conv, del); f.append(row, h('p', 'muted small', t('pl_job_to_project_hint')));
      }
      close = App.dialog(t('pl_job'), f, t('save'), () => {
        if (!name.value.trim()) throw Object.assign(new Error(), { code: 'generic' });
        Object.assign(x, { name: name.value.trim(), client: client.value.trim(), color });
        if (isNew) P().jobs.push(x); else Object.assign(P().jobs.find((y) => y.id === j.id), x);
        changed(); buildAuto(); draw();
      });
    }

    // ---------- Team list ----------
    function teamDialog() {
      const box = h('div', 'form');
      box.appendChild(h('p', 'muted small', t('pl_team_hint')));
      const list = h('div', 'pl-team');
      const draft = (P().team || []).map((m) => ({ ...m }));
      const drawTeam = () => {
        list.innerHTML = '';
        const head = h('div', 'pl-trow pl-thead');
        ['ct_name', 'ct_role', 'ct_email', 'pl_capacity', 'pl_team_share', ''].forEach((k) => head.appendChild(h('span', '', k ? t(k) : '')));
        list.appendChild(head);
        draft.forEach((m) => {
          const r = h('div', 'pl-trow');
          const inp = (k, ph, type) => { const i = h('input'); if (type) i.type = type; i.placeholder = ph; i.value = m[k] || ''; i.oninput = () => { m[k] = i.value; }; return i; };
          const cap = inp('capacity', String(DEFAULT_CAP), 'number'); cap.min = 1; cap.max = 24; cap.step = 0.5;
          const sh = h('input'); sh.type = 'checkbox'; sh.checked = !!m.share; sh.onchange = () => { m.share = sh.checked; };
          const x = h('button', 'icon', '✕'); x.type = 'button'; x.title = t('remove'); x.onclick = () => { draft.splice(draft.indexOf(m), 1); drawTeam(); };
          r.append(inp('name', t('ct_name')), inp('role', t('ct_role')), inp('email', 'name@example.co.za', 'email'), cap, sh, x);
          list.appendChild(r);
        });
        const add = h('button', 'btn ghost small', '+ ' + t('pl_team_add')); add.type = 'button';
        add.onclick = () => { draft.push({ id: Production.newId(), name: '', role: '', email: '', capacity: '', share: false }); drawTeam(); const rows = list.querySelectorAll('.pl-trow:not(.pl-thead)'); rows[rows.length - 1].querySelector('input').focus(); };
        list.appendChild(add);
      };
      drawTeam();
      box.appendChild(list);
      const close = App.dialog(t('pl_team_title'), box, t('save'), () => {
        P().team = draft.filter((m) => (m.name || '').trim() || (m.email || '').trim()).map((m) => ({ id: m.id || Production.newId(), name: (m.name || '').trim(), role: (m.role || '').trim(), email: (m.email || '').trim(), capacity: num(m.capacity) || '', share: !!m.share }));
        changed(); buildAuto(); draw();
      });
      close.el.classList.add('wide');
    }

    // ---------- Toolbar ----------
    const step = () => ZOOM[zoom()].step;
    const setView = (k, v) => { P()[k] = v; if (saver) saver.changed(); };
    pane.querySelector('.pl-prev').onclick = () => { start.setDate(start.getDate() - step()); scrollLeft = 0; draw(); };
    pane.querySelector('.pl-next').onclick = () => { start.setDate(start.getDate() + step()); scrollLeft = 0; draw(); };
    pane.querySelector('.pl-today').onclick = () => { start = monday(new Date()); if (zoom() !== 'days') start.setDate(start.getDate() - 7); scrollLeft = null; draw(); };
    pane.querySelector('.pl-add').onclick = () => editBooking(null);
    pane.querySelector('.fl-job').onclick = () => jobDialog(null);
    pane.querySelector('.fl-team').onclick = teamDialog;
    pane.querySelectorAll('.fl-zoom button').forEach((b) => { b.onclick = () => { setView('zoom', b.dataset.z); scrollLeft = null; draw(); }; });
    pane.querySelectorAll('.fl-view button').forEach((b) => { b.onclick = () => { setView('view', b.dataset.v); draw(); }; });
    projSel.onchange = () => { filter = projSel.value; draw(); };

    (async () => {
      body.appendChild(h('p', 'muted pad', t('loading')));
      try {
        if (shared) {
          sharedData = await Store.sharedPlanner(shared);
        } else {
          [projects] = await Promise.all([Store.planner(), saver.load(() => ({ bookings: [], jobs: [], team: [], zoom: 'days', view: 'people', snapshot: null }))]);
          ['bookings', 'jobs', 'team'].forEach((k) => { if (!Array.isArray(P()[k])) P()[k] = []; });
          projects.forEach((p) => { p.docs = p.docs || {}; });
        }
      } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error pad', Production.errText(e))); return; }
      buildAuto();
      if (saver) {
        // Refresh what the team sees (schedules may have changed in the projects since last time)
        const before = JSON.stringify((P().snapshot || {}).rows || null);
        publish();
        if (JSON.stringify((P().snapshot || {}).rows || null) !== before) saver.changed();
      }
      draw();
    })();
    return { relabel() { I18N.apply(pane); if (saver ? saver.data : sharedData) draw(); }, flush: () => (saver ? saver.flush() : Promise.resolve()), destroy() { if (saver) saver.flush(); } };
  }
  window.Planner = { mount };
})();
