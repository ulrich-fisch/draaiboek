// Draaiboek: post-production schedule (project module "postplan", doc kind 'postplan') — a Gantt chart that talks to the crew planner.
// Data: { tasks: [{ id, name, phase, start, end, milestone, people: [names], book: pencil|confirmed|none, after: [task ids],
//                   progress 0..100, deliverable (post deliverable id), notes }], keepOrder (push linked tasks later when one moves) }
// - Dates are inclusive; lengths are counted in working days (weekends + SA public holidays skipped).
// - People come from the crew planner's Team and this project's Cast & crew. Tasks with people book them in the planner
//   (pencil or confirmed, see planner.js `autoPost`), and the chart warns when someone is already busy (other bookings, shoot days,
//   other projects' post tasks, days off).
// - Context drawn on the chart: shoot days (Schedule), deliverable due dates (Post-production), planner deadlines for this project.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const PHASES = ['offline', 'review', 'online', 'grade', 'sound', 'music', 'vfx', 'gfx', 'delivery', 'other'];
  const PCOL = { offline: '#6366f1', review: '#f59e0b', online: '#0ea5e9', grade: '#ec4899', sound: '#10b981', music: '#14b8a6', vfx: '#8b5cf6', gfx: '#f97316', delivery: '#ef4444', other: '#64748b' };
  const LEFTW = 300, RH = 38;
  const parse = (s) => new Date(s + 'T12:00:00');
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const dayDiff = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
  const holiday = (s) => (window.Planner && Planner.holidays ? Planner.holidays(Number(s.slice(0, 4)))[s] || '' : '');
  const isOff = (s) => { const g = parse(s).getDay(); return g === 0 || g === 6 || !!holiday(s); };
  const nextWork = (s) => { let d = s; while (isOff(d)) d = addDays(d, 1); return d; };
  // The day n working days after s (n = 0 → s itself, moved onto a working day)
  const addWork = (s, n) => { let d = nextWork(s); for (let i = 0; i < n; i++) d = nextWork(addDays(d, 1)); return d; };
  const workDays = (a, b) => { let n = 0; for (let d = a; d <= b; d = addDays(d, 1)) if (!isOff(d)) n++; return n; };
  const up = (s) => String(s || '').trim().toUpperCase();
  const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const loc = () => (I18N.lang === 'af' ? 'af-ZA' : 'en-ZA');
  const fmt = (s, o) => (s ? parse(s).toLocaleDateString(loc(), o || { day: 'numeric', month: 'short' }) : '');
  const overlap = (a1, b1, a2, b2) => a1 <= b2 && a2 <= b1;

  function mount(pane, { projectId, project }) {
    pane.innerHTML = '';
    const root = h('div', 'pm pp');
    pane.appendChild(root);
    const today = iso(new Date());
    let zoom = 'day';
    try { if (localStorage.getItem('draaiboek_pp_zoom') === 'week') zoom = 'week'; } catch (e) { /* storage off */ }
    const bar = h('div', 'se-toolbar');
    const status = h('div', 'se-status');
    const sum = h('div', 'po-sum pp-sum');
    const warn = h('div', 'pp-warn');
    const body = h('div', 'pm-body pp-body');
    root.append(bar, sum, warn, body);
    body.appendChild(h('p', 'muted pad', t('loading')));
    const saver = Production.docSaver(projectId, 'postplan', status, () => draw());
    const D = () => saver.data;
    const tasks = () => D().tasks || (D().tasks = []);
    const ro = () => !!(window.App && App.readOnly);
    const changed = () => { saver.changed(); draw(); };
    const byId = (id) => tasks().find((x) => x.id === id);
    const endOf = (tk) => (tk.milestone ? tk.start : tk.end && tk.end >= tk.start ? tk.end : tk.start);
    // Context from the rest of the app (all optional: a missing piece just means less on the chart)
    const ctx = { deliverables: [], rounds: 0, shoot: [], crew: [], team: [], bookings: [], jobs: [], deadlines: [], others: [], titles: {} };

    async function loadContext() {
      const [post, sched, contacts, planner, all] = await Promise.all([
        Store.loadDoc(projectId, 'post').catch(() => ({})), Store.loadDoc(projectId, 'schedule').catch(() => ({})), Store.loadDoc(projectId, 'contacts').catch(() => ({})),
        Store.loadUserDoc('planner').catch(() => ({})), Store.planner().catch(() => []),
      ]);
      const pd = (post && post.data) || {};
      ctx.deliverables = (pd.deliverables || []).filter((d) => d.name);
      ctx.rounds = Number(pd.rounds) || 0;
      ctx.shoot = [...new Set((((sched && sched.data) || {}).days || []).filter((d) => d.date).map((d) => d.date))].sort();
      ctx.crew = ((((contacts && contacts.data) || {}).people) || []).filter((x) => x.name && ['crew', 'cast', 'extras'].includes(x.kind));
      const P = (planner && !planner.locked && planner.data) || {};
      ctx.team = (P.team || []).filter((m) => m.name);
      ctx.bookings = (P.bookings || []).filter((b) => !b.gear && b.person && b.status !== 'declined');
      ctx.jobs = P.jobs || [];
      ctx.deadlines = (P.deadlines || []).filter((x) => x.target === 'p:' + projectId && x.date);
      ctx.others = Array.isArray(all) ? all : [];
      ctx.titles = Object.fromEntries(ctx.others.map((p) => [String(p.id), p.title]));
    }
    // Who can be put on a task: planner team first, then this project's cast & crew
    function candidates() {
      const out = [], seen = new Set();
      ctx.team.forEach((m) => { if (seen.has(up(m.name))) return; seen.add(up(m.name)); out.push({ name: m.name, role: m.role || '', tags: m.tags || '', team: true }); });
      ctx.crew.forEach((x) => { if (seen.has(up(x.name))) return; seen.add(up(x.name)); out.push({ name: x.name, role: x.kind === 'cast' ? x.character || t('ct_cast') : x.role || '', team: false }); });
      tasks().forEach((tk) => (tk.people || []).forEach((n) => { if (!seen.has(up(n))) { seen.add(up(n)); out.push({ name: n, role: '', team: false }); } }));
      return out;
    }
    // Where else a person is busy (never this plan's own tasks: those are checked against each other separately)
    function busyOf(name) {
      const k = up(name), out = [];
      ctx.bookings.forEach((b) => {
        if (up(b.person) !== k) return;
        const pt = b.project ? ctx.titles[String(b.project)] || '' : b.job ? (ctx.jobs.find((j) => j.id === b.job) || {}).name || '' : '';
        out.push({ start: b.start, end: b.end || b.start, away: b.kind === 'off', label: b.kind === 'off' ? t('bk_off') : [pt, t('bk_' + (b.kind || 'preprod'))].filter(Boolean).join(' · ') });
      });
      ctx.others.forEach((p) => {
        const docs = p.docs || {};
        const inCrew = (((docs.contacts || {}).people) || []).some((x) => up(x.name) === k && ['crew', 'cast', 'extras'].includes(x.kind));
        if (inCrew) [...new Set(((docs.schedule || {}).days || []).filter((d) => d.date).map((d) => d.date))].forEach((d) => out.push({ start: d, end: d, label: t('gt_busy_shoot', { p: p.title }) }));
        if (String(p.id) === String(projectId)) return;
        (((docs.postplan || {}).tasks) || []).forEach((tk) => { if (!tk.milestone && tk.book !== 'none' && tk.start && (tk.people || []).some((n) => up(n) === k)) out.push({ start: tk.start, end: tk.end || tk.start, label: `${p.title} · ${tk.name || ''}` }); });
      });
      return out;
    }
    // Clashes for one task: [{ name, label, away }] (working days only)
    function clashesOf(tk, start = tk.start, end = endOf(tk), people = tk.people || []) {
      if (tk.milestone || !start) return [];
      const out = [];
      const hitWork = (a, b) => { for (let d = a > start ? a : start; d <= (b < end ? b : end); d = addDays(d, 1)) if (!isOff(d)) return true; return false; };
      people.forEach((n) => {
        busyOf(n).forEach((x) => { if (overlap(x.start, x.end, start, end) && hitWork(x.start, x.end)) out.push({ name: n, label: x.label, away: x.away }); });
        tasks().forEach((o) => { if (o !== tk && !o.milestone && o.start && (o.people || []).some((m) => up(m) === up(n)) && overlap(o.start, endOf(o), start, end) && hitWork(o.start, endOf(o))) out.push({ name: n, label: o.name, same: true }); });
      });
      return out;
    }
    // Linked tasks never start before the tasks they wait for end (only ever pushed later)
    function enforce() {
      if (D().keepOrder === false) return;
      for (let pass = 0; pass < 50; pass++) {
        let moved = false;
        tasks().forEach((tk) => {
          if (!tk.start) return;
          const pre = (tk.after || []).map(byId).filter((x) => x && x.start);
          if (!pre.length) return;
          const latest = pre.map(endOf).sort().pop();
          // A milestone can sit on the day the work before it ends; a task starts the next working day
          const earliest = tk.milestone ? latest : nextWork(addDays(latest, 1));
          if (tk.start < earliest) {
            const len = tk.milestone ? 1 : Math.max(1, workDays(tk.start, endOf(tk)));
            tk.start = earliest;
            tk.end = tk.milestone ? tk.start : addWork(tk.start, len - 1);
            moved = true;
          }
        });
        if (!moved) break;
      }
    }
    const dependsOn = (a, b) => { // does task a (directly or not) wait for task b?
      const seen = new Set(); const walk = (x) => { if (!x || seen.has(x.id)) return false; seen.add(x.id); return (x.after || []).some((id) => id === b.id || walk(byId(id))); };
      return walk(a);
    };

    // ---------- Toolbar + summary ----------
    function drawBar() {
      bar.innerHTML = '';
      if (!ro()) {
        const add = h('button', 'btn small', '+ ' + t('gt_add_task')); add.onclick = () => taskDialog(null, false);
        const ms = h('button', 'btn ghost small', '◆ ' + t('gt_add_milestone')); ms.onclick = () => taskDialog(null, true);
        const std = h('button', 'btn ghost small', '⚡ ' + t('gt_standard')); std.title = t('gt_standard_hint'); std.onclick = () => standardDialog();
        bar.append(add, ms, std);
      }
      const seg = h('div', 'seg');
      [['day', 'gt_days'], ['week', 'gt_weeks']].forEach(([z, k]) => { const b = h('button', zoom === z ? 'on' : '', t(k)); b.onclick = () => { zoom = z; try { localStorage.setItem('draaiboek_pp_zoom', z); } catch (e) { /* storage off */ } draw(); }; seg.appendChild(b); });
      const go = h('button', 'btn ghost small', t('gt_today')); go.onclick = () => scrollToDay(today);
      const sort = h('button', 'btn ghost small', '↧ ' + t('gt_sort')); sort.title = t('gt_sort_hint'); sort.hidden = ro();
      sort.onclick = () => { tasks().sort((a, b) => (a.start || '9').localeCompare(b.start || '9') || endOf(a).localeCompare(endOf(b))); changed(); };
      const order = h('label', 'pp-keep'); const cb = h('input'); cb.type = 'checkbox'; cb.checked = D().keepOrder !== false; cb.disabled = ro();
      cb.onchange = () => { D().keepOrder = cb.checked; if (cb.checked) enforce(); changed(); };
      order.append(cb, ' ' + t('gt_keep_order')); order.title = t('gt_keep_order_hint');
      const pdf = h('button', 'btn ghost small', '⎙ PDF'); pdf.onclick = () => printPlan();
      const pl = h('a', 'btn ghost small', '👥 ' + t('gt_open_planner')); pl.href = '#/planner'; pl.title = t('gt_open_planner_hint');
      bar.append(seg, go, sort, order, h('span', 'po-sp'), pl, pdf, status);
    }
    function drawSum() {
      sum.innerHTML = ''; warn.innerHTML = '';
      const list = tasks().filter((x) => x.start);
      const tile = (icon, big, label, cls) => { const x = h('div', 'ov-stat' + (cls ? ' ' + cls : '')); x.append(h('span', 'ov-si', icon), h('b', '', big), h('span', '', label)); sum.appendChild(x); };
      const a0 = list.map((x) => x.start).sort()[0], z0 = list.map(endOf).sort().pop();
      const work = list.filter((x) => !x.milestone);
      const pct = work.length ? Math.round(work.reduce((s, x) => s + (Number(x.progress) || 0) * Math.max(1, workDays(x.start, endOf(x))), 0) / work.reduce((s, x) => s + Math.max(1, workDays(x.start, endOf(x))), 0)) : 0;
      const clashes = list.filter((x) => clashesOf(x).length);
      const due = ctx.deliverables.filter((d) => d.due && !d.done).sort((x, y) => x.due.localeCompare(y.due))[0];
      tile('▶', a0 ? fmt(a0) : '–', t('gt_starts'));
      tile('⚑', z0 ? fmt(z0) : '–', due ? t('gt_ends_due', { d: fmt(due.due) }) : t('gt_ends'), due && z0 && z0 > due.due ? 'warn' : '');
      tile('⏱', a0 ? String(workDays(a0, z0)) : '–', t('gt_workdays'));
      tile('✓', pct + '%', t('gt_done'));
      tile('👥', String(clashes.length), t('gt_clashes'), clashes.length ? 'warn' : '');
      // Plain-language warnings
      const lines = [];
      if (due && z0 && z0 > due.due) lines.push(t('gt_warn_late', { n: due.name, d: fmt(due.due), e: fmt(z0) }));
      list.filter((x) => x.deliverable).forEach((x) => { const d = ctx.deliverables.find((y) => y.id === x.deliverable); if (d && d.due && endOf(x) > d.due) lines.push(t('gt_warn_task_late', { t: x.name, n: d.name, d: fmt(d.due) })); });
      clashes.slice(0, 4).forEach((x) => { const c = clashesOf(x)[0]; lines.push(t(c.away ? 'gt_warn_away' : 'gt_warn_busy', { p: c.name, t: x.name, w: c.label })); });
      if (clashes.length > 4) lines.push(t('gt_warn_more', { n: clashes.length - 4 }));
      if (!ctx.team.length && !ro()) lines.push(t('gt_no_team'));
      lines.forEach((l) => warn.appendChild(h('div', 'pp-wl', '⚠ ' + l)));
    }

    // ---------- The chart ----------
    let scroller = null, W = 34, first = today;
    function range() {
      const ds = [today];
      tasks().forEach((x) => { if (x.start) ds.push(x.start, endOf(x)); });
      ctx.deliverables.forEach((d) => d.due && ds.push(d.due));
      ctx.deadlines.forEach((d) => ds.push(d.date));
      if (ctx.shoot.length) ds.push(ctx.shoot[ctx.shoot.length - 1]);
      ds.sort();
      let a = addDays(ds[0], -4), z = addDays(ds[ds.length - 1], zoom === 'week' ? 28 : 14);
      a = addDays(a, -((parse(a).getDay() + 6) % 7)); // start on a Monday
      if (dayDiff(a, z) < (zoom === 'week' ? 120 : 42)) z = addDays(a, zoom === 'week' ? 120 : 42);
      return [a, z];
    }
    function scrollToDay(d) { if (scroller) scroller.scrollLeft = Math.max(0, dayDiff(first, d) * W - 3 * W); }
    function draw() {
      if (!D()) return;
      const keep = scroller ? { x: scroller.scrollLeft, y: scroller.scrollTop } : null;
      drawBar(); drawSum();
      body.innerHTML = '';
      W = zoom === 'week' ? 12 : 34;
      const [a, z] = range(); first = a;
      const n = dayDiff(a, z) + 1, tw = n * W;
      scroller = h('div', 'pp-scroll');
      const canvas = h('div', 'pp-canvas'); canvas.style.width = (LEFTW + tw) + 'px'; canvas.style.setProperty('--leftw', LEFTW + 'px');
      scroller.appendChild(canvas); body.appendChild(scroller);
      // Background: weekends / holidays, shoot days, today, due dates
      const cols = h('div', 'pp-cols'); cols.style.left = LEFTW + 'px'; cols.style.width = tw + 'px';
      const shoot = new Set(ctx.shoot);
      for (let i = 0; i < n; i++) {
        const d = addDays(a, i);
        if (shoot.has(d)) { const c = h('div', 'pp-col shoot'); c.style.left = i * W + 'px'; c.style.width = W + 'px'; c.title = t('gt_shoot_day'); cols.appendChild(c); }
        else if (isOff(d)) { const c = h('div', 'pp-col off'); c.style.left = i * W + 'px'; c.style.width = W + 'px'; if (holiday(d)) c.title = t('hol_' + holiday(d).split('|')[0]); cols.appendChild(c); }
      }
      const line = (d, cls, title) => { if (d < a || d > z) return; const l = h('div', 'pp-line ' + cls); l.style.left = (dayDiff(a, d) * W + (cls === 'today' ? W / 2 : W - 1)) + 'px'; if (title) l.title = title; cols.appendChild(l); };
      line(today, 'today', t('gt_today'));
      ctx.deliverables.forEach((d) => d.due && line(d.due, 'due', `📦 ${d.name} · ${fmt(d.due)}`));
      ctx.deadlines.forEach((d) => line(d.date, 'due', `⚑ ${d.label || t('dl_' + (d.kind || 'other'))} · ${fmt(d.date)}`));
      canvas.appendChild(cols);
      canvas.appendChild(header(a, n, tw));
      // Task rows
      const rows = h('div', 'pp-rows');
      canvas.appendChild(rows);
      const pos = {};
      if (!tasks().length) {
        const e = h('div', 'pp-empty');
        e.append(h('p', '', t('gt_empty')));
        if (!ro()) { const b = h('button', 'btn', '⚡ ' + t('gt_standard')); b.onclick = () => standardDialog(); const b2 = h('button', 'btn ghost', '+ ' + t('gt_add_task')); b2.onclick = () => taskDialog(null, false); e.append(b, ' ', b2); }
        rows.appendChild(e);
      }
      tasks().forEach((tk, i) => { rows.appendChild(taskRow(tk, a, z, tw)); pos[tk.id] = i; });
      rows.appendChild(arrows(a, tw, pos));
      // Crew lanes: everyone on this plan, with what else they have on
      const names = [...new Set(tasks().flatMap((x) => (x.people || []).map((p) => p.trim())).filter(Boolean))];
      if (names.length) {
        const sec = h('div', 'pp-sec'); const l = h('div', 'pp-left'); l.append(h('b', '', t('gt_crew')), h('small', 'muted', t('gt_crew_hint'))); sec.append(l, h('div', 'pp-lane')); sec.lastChild.style.width = tw + 'px';
        canvas.appendChild(sec);
        names.forEach((nm) => canvas.appendChild(crewRow(nm, a, z, tw)));
      }
      body.appendChild(h('p', 'muted small pad pp-hint', ro() ? t('gt_hint_ro') : t('gt_hint')));
      if (keep) { scroller.scrollLeft = keep.x; scroller.scrollTop = keep.y; } else requestAnimationFrame(() => scrollToDay(tasks().filter((x) => x.start).map((x) => x.start).sort()[0] || today));
    }
    function header(a, n, tw) {
      const hd = h('div', 'pp-head');
      const left = h('div', 'pp-left pp-hl'); left.append(h('b', '', t('gt_task')), h('small', 'muted', t('gt_when_who')));
      const tl = h('div', 'pp-htl'); tl.style.width = tw + 'px';
      const months = h('div', 'pp-months'), days = h('div', 'pp-days');
      let mStart = 0;
      for (let i = 0; i <= n; i++) {
        const d = addDays(a, i);
        if (i === n || (i > 0 && d.slice(8) === '01')) {
          const m = h('div', 'pp-month', parse(addDays(a, mStart)).toLocaleDateString(loc(), { month: 'long', year: 'numeric' }));
          m.style.left = mStart * W + 'px'; m.style.width = (i - mStart) * W + 'px'; months.appendChild(m); mStart = i;
        }
        if (i === n) break;
        const wd = parse(d).getDay();
        if (zoom === 'day') { const c = h('div', 'pp-day' + (isOff(d) ? ' off' : '') + (d === today ? ' now' : ''), String(Number(d.slice(8)))); c.style.left = i * W + 'px'; c.style.width = W + 'px'; c.title = fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }); days.appendChild(c); }
        else if (wd === 1) { const c = h('div', 'pp-day wk', String(Number(d.slice(8)))); c.style.left = i * W + 'px'; c.style.width = 7 * W + 'px'; c.title = t('gt_week_of', { d: fmt(d) }); days.appendChild(c); }
      }
      // Flags for deliverables and deadlines
      ctx.deliverables.forEach((d) => { if (!d.due) return; const f = h('div', 'pp-flag' + (d.done ? ' done' : ''), '📦'); f.style.left = (dayDiff(a, d.due) * W + W - 9) + 'px'; f.title = `${d.name} · ${fmt(d.due)}${d.done ? ' ✓' : ''}`; days.appendChild(f); });
      ctx.deadlines.forEach((d) => { const f = h('div', 'pp-flag', '⚑'); f.style.left = (dayDiff(a, d.date) * W + W - 9) + 'px'; f.title = `${d.label || t('dl_' + (d.kind || 'other'))} · ${fmt(d.date)}`; days.appendChild(f); });
      tl.append(months, days);
      hd.append(left, tl);
      return hd;
    }
    function taskRow(tk, a, z, tw) {
      const row = h('div', 'pp-row');
      const left = h('div', 'pp-left pp-task');
      left.style.setProperty('--c', PCOL[tk.phase] || PCOL.other);
      const cl = tk.start ? clashesOf(tk) : [];
      const nm = h('div', 'pp-tn');
      nm.append(h('i', 'pp-dot' + (tk.milestone ? ' pp-dms' : '')), h('span', 'pp-name', tk.name || t('gt_untitled')));
      if (cl.length) nm.appendChild(h('span', 'pp-clash', '⚠'));
      const sub = h('div', 'pp-ts');
      sub.append(h('span', '', tk.start ? (tk.milestone ? fmt(tk.start) : `${fmt(tk.start)} – ${fmt(endOf(tk))} · ${t('gt_n_days', { n: workDays(tk.start, endOf(tk)) })}`) : t('gt_no_dates')));
      const ppl = h('span', 'pp-ppl');
      (tk.people || []).slice(0, 4).forEach((p) => { const av = h('b', 'pp-av', initials(p)); av.title = p; ppl.appendChild(av); });
      if ((tk.people || []).length > 4) ppl.appendChild(h('b', 'pp-av more', '+' + (tk.people.length - 4)));
      if ((tk.people || []).length && tk.book !== 'none' && !tk.milestone) ppl.appendChild(h('small', 'pp-book', tk.book === 'confirmed' ? '✓' : '✎'));
      sub.appendChild(ppl);
      left.append(nm, sub);
      left.title = [tk.name, t('gtph_' + (tk.phase || 'other')), ...cl.map((c) => `⚠ ${c.name}: ${c.label}`)].join('\n');
      left.onclick = () => taskDialog(tk);
      const lane = h('div', 'pp-lane'); lane.style.width = tw + 'px';
      if (tk.start) lane.appendChild(barEl(tk, a, z, cl));
      else if (!ro()) { // no dates yet: click on the lane to place it
        lane.classList.add('place'); lane.title = t('gt_click_place');
        lane.onclick = (ev) => { const r = lane.getBoundingClientRect(); const d = addDays(a, Math.floor((ev.clientX - r.left) / W)); tk.start = nextWork(d); tk.end = tk.milestone ? tk.start : addWork(tk.start, 2); enforce(); changed(); };
      }
      row.append(left, lane);
      return row;
    }
    function barEl(tk, a, z, cl) {
      const s = tk.start, e = endOf(tk);
      const col = PCOL[tk.phase] || PCOL.other;
      if (tk.milestone) {
        const m = h('div', 'pp-ms' + (Number(tk.progress) >= 100 ? ' done' : '')); m.style.left = (dayDiff(a, s) * W + W / 2 - 9) + 'px'; m.style.setProperty('--c', col);
        m.title = `${tk.name} · ${fmt(s, { weekday: 'short', day: 'numeric', month: 'short' })}`;
        const lab = h('span', 'pp-ms-l', tk.name); m.appendChild(lab);
        dragify(m, tk, 'move');
        return m;
      }
      const b = h('div', 'pp-bar' + (cl.length ? ' clash' : '') + (tk.book === 'confirmed' && (tk.people || []).length ? ' conf' : ''));
      b.style.left = (dayDiff(a, s) * W + 1) + 'px'; b.style.width = Math.max(6, (dayDiff(s, e) + 1) * W - 2) + 'px'; b.style.setProperty('--c', col);
      const prog = h('i', 'pp-prog'); prog.style.width = Math.min(100, Number(tk.progress) || 0) + '%'; b.appendChild(prog);
      const w = (dayDiff(s, e) + 1) * W;
      if (w > 40) b.appendChild(h('span', 'pp-bl', [tk.name, (tk.people || []).map(initials).join(' ')].filter(Boolean).join(' · ')));
      b.title = `${tk.name}\n${fmt(s)} – ${fmt(e)} · ${t('gt_n_days', { n: workDays(s, e) })}${(tk.people || []).length ? '\n👥 ' + tk.people.join(', ') + (tk.book === 'none' ? '' : ` (${t(tk.book === 'confirmed' ? 'st_confirmed' : 'st_pencil')})`) : ''}${tk.progress ? `\n✓ ${tk.progress}%` : ''}${cl.map((c) => `\n⚠ ${c.name}: ${c.label}`).join('')}`;
      if (!ro()) { b.append(h('span', 'pp-grip l'), h('span', 'pp-grip r')); }
      dragify(b, tk, 'move');
      return b;
    }
    // Drag a bar to move it, its edges to change start / end; a click without moving opens the task
    function dragify(el, tk, kind0) {
      el.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault(); ev.stopPropagation();
        if (ro()) { taskDialog(tk); return; }
        const kind = ev.target.classList.contains('pp-grip') ? (ev.target.classList.contains('l') ? 'start' : 'end') : kind0;
        const x0 = ev.clientX, left0 = parseFloat(el.style.left), width0 = parseFloat(el.style.width || 0);
        let dd = 0, movedAny = false;
        el.setPointerCapture(ev.pointerId); el.classList.add('drag');
        const tip = h('div', 'pp-tip'); document.body.appendChild(tip);
        const move = (e2) => {
          const dx = e2.clientX - x0; if (Math.abs(dx) > 3) movedAny = true;
          dd = Math.round(dx / W);
          let s = tk.start, e = endOf(tk);
          if (kind === 'move') { s = addDays(s, dd); e = addDays(e, dd); el.style.left = (left0 + dd * W) + 'px'; }
          else if (kind === 'start') { s = addDays(s, dd); if (s > e) s = e; el.style.left = (left0 + dayDiff(tk.start, s) * W) + 'px'; el.style.width = Math.max(6, width0 - dayDiff(tk.start, s) * W) + 'px'; }
          else { e = addDays(e, dd); if (e < s) e = s; el.style.width = Math.max(6, width0 + dayDiff(endOf(tk), e) * W) + 'px'; }
          tip.textContent = tk.milestone ? fmt(s, { weekday: 'short', day: 'numeric', month: 'short' }) : `${fmt(s, { weekday: 'short', day: 'numeric', month: 'short' })} – ${fmt(e, { weekday: 'short', day: 'numeric', month: 'short' })} · ${t('gt_n_days', { n: workDays(s, e) })}`;
          tip.style.left = (e2.clientX + 12) + 'px'; tip.style.top = (e2.clientY + 14) + 'px';
        };
        const done = () => {
          el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', done); el.removeEventListener('pointercancel', done); tip.remove(); el.classList.remove('drag');
          if (!movedAny || !dd) { if (!movedAny) taskDialog(tk); else draw(); return; }
          if (kind === 'move') {
            // Keep the length in working days and land on a working day
            const len = tk.milestone ? 1 : workDays(tk.start, endOf(tk));
            tk.start = nextWork(addDays(tk.start, dd)); tk.end = tk.milestone ? tk.start : addWork(tk.start, Math.max(1, len) - 1);
          } else if (kind === 'start') { const s = addDays(tk.start, dd); tk.start = s > endOf(tk) ? endOf(tk) : s; }
          else { const e = addDays(endOf(tk), dd); tk.end = e < tk.start ? tk.start : e; }
          enforce(); changed();
        };
        el.addEventListener('pointermove', move); el.addEventListener('pointerup', done); el.addEventListener('pointercancel', done);
      });
    }
    // Arrows from a task's end to the start of every task that waits for it
    function arrows(a, tw, pos) {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('class', 'pp-arrows');
      svg.setAttribute('width', tw); svg.setAttribute('height', Math.max(1, tasks().length * RH)); svg.style.left = LEFTW + 'px';
      const defs = document.createElementNS(ns, 'defs');
      defs.innerHTML = '<marker id="pp-ah" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="currentColor"/></marker>';
      svg.appendChild(defs);
      tasks().forEach((tk) => (tk.after || []).forEach((id) => {
        const p = byId(id); if (!p || !p.start || !tk.start || pos[p.id] == null) return;
        const x1 = (dayDiff(a, endOf(p)) + 1) * W - (p.milestone ? W / 2 - 8 : 1), y1 = pos[p.id] * RH + RH / 2;
        const x2 = dayDiff(a, tk.start) * W + (tk.milestone ? W / 2 - 10 : 1), y2 = pos[tk.id] * RH + RH / 2;
        const mid = Math.max(x1 + 6, Math.min(x2 - 6, x1 + 10));
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', x2 >= x1 + 12 ? `M${x1},${y1} H${mid} V${y2} H${x2 - 1}` : `M${x1},${y1} h8 V${(y1 + y2) / 2} H${x2 - 10} V${y2} H${x2 - 1}`);
        path.setAttribute('marker-end', 'url(#pp-ah)');
        if (tk.milestone ? endOf(p) > tk.start : endOf(p) >= tk.start) path.setAttribute('class', 'bad');
        svg.appendChild(path);
      }));
      return svg;
    }
    function crewRow(name, a, z, tw) {
      const row = h('div', 'pp-row crew');
      const left = h('div', 'pp-left pp-person');
      const c = candidates().find((x) => up(x.name) === up(name)) || {};
      left.append(h('b', 'pp-av', initials(name)), h('div', 'pp-pn')); left.lastChild.append(h('span', '', name), h('small', 'muted', c.role || (c.team ? '' : t('gt_not_in_team'))));
      const lane = h('div', 'pp-lane'); lane.style.width = tw + 'px';
      const load = {};
      const put = (s, e, cls, label, col) => {
        if (e < a || s > z) return;
        const s1 = s < a ? a : s, e1 = e > z ? z : e;
        const b = h('div', 'pp-cb ' + cls); b.style.left = (dayDiff(a, s1) * W + 1) + 'px'; b.style.width = Math.max(4, (dayDiff(s1, e1) + 1) * W - 2) + 'px';
        if (col) b.style.setProperty('--c', col);
        if ((dayDiff(s1, e1) + 1) * W > 50) b.textContent = label;
        b.title = `${label}\n${fmt(s)}${e !== s ? ' – ' + fmt(e) : ''}`;
        lane.appendChild(b);
        for (let d = s1; d <= e1; d = addDays(d, 1)) if (!isOff(d) || cls === 'away') load[d] = (load[d] || 0) + 1;
      };
      busyOf(name).forEach((x) => put(x.start, x.end, x.away ? 'away' : 'other', x.label));
      tasks().forEach((tk) => { if (!tk.milestone && tk.start && (tk.people || []).some((p) => up(p) === up(name))) put(tk.start, endOf(tk), 'mine', tk.name, PCOL[tk.phase] || PCOL.other); });
      Object.keys(load).forEach((d) => { if (load[d] > 1) { const x = h('div', 'pp-over'); x.style.left = dayDiff(a, d) * W + 'px'; x.style.width = W + 'px'; x.title = t('gt_double', { n: name }); lane.appendChild(x); } });
      row.append(left, lane);
      return row;
    }

    // ---------- Dialogs ----------
    function taskDialog(tk, milestone) {
      const isNew = !tk;
      const lastEnd = tasks().filter((x) => x.start).map(endOf).sort().pop();
      const startDefault = lastEnd ? nextWork(addDays(lastEnd, 1)) : nextWork(ctx.shoot.length && ctx.shoot[ctx.shoot.length - 1] >= today ? addDays(ctx.shoot[ctx.shoot.length - 1], 1) : today);
      const x = tk ? JSON.parse(JSON.stringify(tk)) : { id: Production.newId(), name: '', phase: milestone ? 'review' : 'offline', start: startDefault, end: milestone ? startDefault : addWork(startDefault, 2), milestone: !!milestone, people: [], book: 'pencil', after: [], progress: 0, deliverable: '', notes: '' };
      if (isNew && lastEnd) { const prev = tasks().filter((y) => y.start).sort((p, q) => endOf(p).localeCompare(endOf(q))).pop(); if (prev) x.after = [prev.id]; }
      const f = h('div', 'form pp-form');
      const field = (k, el) => { const l = h('label'); l.append(h('span', '', t(k)), el); f.appendChild(l); return el; };
      const name = field('gt_f_name', h('input')); name.value = x.name; name.placeholder = t(x.milestone ? 'gt_ms_ph' : 'gt_name_ph'); name.maxLength = 120;
      const two = h('div', 'pp-two'); f.appendChild(two);
      const phase = h('select'); PHASES.forEach((p) => { const o = h('option', '', t('gtph_' + p)); o.value = p; phase.appendChild(o); }); phase.value = x.phase || 'other';
      const pl = h('label'); pl.append(h('span', '', t('gt_f_phase')), phase); two.appendChild(pl);
      const msl = h('label', 'pp-check'); const ms = h('input'); ms.type = 'checkbox'; ms.checked = !!x.milestone; msl.append(ms, ' ' + t('gt_f_milestone')); two.appendChild(msl);
      const dates = h('div', 'pp-three'); f.appendChild(dates);
      const mk = (k, type) => { const l = h('label'); const i = h('input'); i.type = type; l.append(h('span', '', t(k)), i); dates.appendChild(l); return [l, i]; };
      const [, st] = mk('gt_f_start', 'date'); st.value = x.start || '';
      const [enL, en] = mk('gt_f_end', 'date'); en.value = x.milestone ? '' : endOf(x) || '';
      const [lnL, ln] = mk('gt_f_len', 'number'); ln.min = 1; ln.max = 250; ln.value = x.start && !x.milestone ? workDays(x.start, endOf(x)) : 1; lnL.title = t('gt_f_len_hint');
      st.onchange = () => { if (st.value && !ms.checked) { en.value = addWork(st.value, Math.max(1, Number(ln.value) || 1) - 1); } paintPeople(); };
      en.onchange = () => { if (st.value && en.value) { if (en.value < st.value) en.value = st.value; ln.value = Math.max(1, workDays(st.value, en.value)); } paintPeople(); };
      ln.oninput = () => { if (st.value) en.value = addWork(st.value, Math.max(1, Number(ln.value) || 1) - 1); paintPeople(); };
      const syncMs = () => { enL.hidden = lnL.hidden = ms.checked; peopleBox.hidden = bookL.hidden = ms.checked; };
      ms.onchange = syncMs;
      // People, with how free they are on these dates
      const peopleBox = h('div', 'pp-people');
      f.appendChild(h('div', 'pp-lab', t('gt_f_people')));
      f.appendChild(peopleBox);
      const chosen = new Set((x.people || []).map(up));
      const extra = (x.people || []).filter((n) => !candidates().some((c) => up(c.name) === up(n)));
      function paintPeople() {
        peopleBox.innerHTML = '';
        const list = candidates();
        extra.forEach((n) => { if (!list.some((c) => up(c.name) === up(n))) list.push({ name: n, role: '' }); });
        if (!list.length) peopleBox.appendChild(h('p', 'muted small', t('gt_no_people')));
        const s = st.value, e = ms.checked ? s : en.value || s;
        list.forEach((c) => {
          const r = h('label', 'pp-pr' + (chosen.has(up(c.name)) ? ' on' : ''));
          const cb = h('input'); cb.type = 'checkbox'; cb.checked = chosen.has(up(c.name));
          cb.onchange = () => { if (cb.checked) chosen.add(up(c.name)); else chosen.delete(up(c.name)); r.classList.toggle('on', cb.checked); };
          const info = h('span', 'pp-pi'); info.append(h('b', '', c.name), h('small', 'muted', [c.role, c.team ? '' : t('gt_from_crew')].filter(Boolean).join(' · ')));
          let av = '';
          if (s) {
            const cl = clashesOf(tk || x, s, e, [c.name]);
            av = cl.length ? h('span', 'pp-av-st ' + (cl.some((y) => y.away) ? 'away' : 'busy'), '⚠ ' + cl.map((y) => y.label).slice(0, 2).join(', ')) : h('span', 'pp-av-st free', '✓ ' + t('gt_free'));
          }
          r.append(cb, info); if (av) r.appendChild(av);
          peopleBox.appendChild(r);
        });
        const add = h('div', 'pp-addp'); const ai = h('input'); ai.placeholder = t('gt_add_person'); ai.maxLength = 60;
        const ab = h('button', 'btn ghost small', '+'); ab.type = 'button';
        ab.onclick = () => { const v = ai.value.trim(); if (!v) return; extra.push(v); chosen.add(up(v)); paintPeople(); };
        ai.onkeydown = (e2) => { if (e2.key === 'Enter') { e2.preventDefault(); e2.stopPropagation(); ab.click(); } };
        add.append(ai, ab); peopleBox.appendChild(add);
      }
      paintPeople();
      const book = h('select'); [['pencil', 'gt_book_pencil'], ['confirmed', 'gt_book_confirmed'], ['none', 'gt_book_none']].forEach(([v, k]) => { const o = h('option', '', t(k)); o.value = v; book.appendChild(o); }); book.value = x.book || 'pencil';
      const bookL = h('label'); bookL.append(h('span', '', t('gt_f_book')), book); f.appendChild(bookL);
      // Waits for (dependencies): never offer tasks that already wait for this one (no loops)
      const others = tasks().filter((o) => o.id !== x.id && !(tk && dependsOn(o, tk)));
      const deps = new Set(x.after || []);
      if (others.length) {
        f.appendChild(h('div', 'pp-lab', t('gt_f_after')));
        const dl = h('div', 'pp-deps');
        others.forEach((o) => { const l = h('label', 'pp-dep'); const cb = h('input'); cb.type = 'checkbox'; cb.checked = deps.has(o.id); cb.onchange = () => { if (cb.checked) deps.add(o.id); else deps.delete(o.id); }; l.append(cb, ' ' + (o.name || t('gt_untitled'))); dl.appendChild(l); });
        f.appendChild(dl);
      }
      const three = h('div', 'pp-two'); f.appendChild(three);
      const prog = h('select'); [0, 10, 25, 50, 75, 90, 100].forEach((v) => { const o = h('option', '', v === 100 ? t('gt_done_full') : v + '%'); o.value = v; prog.appendChild(o); }); prog.value = String([0, 10, 25, 50, 75, 90, 100].reduce((p, v) => (Math.abs(v - (Number(x.progress) || 0)) < Math.abs(p - (Number(x.progress) || 0)) ? v : p), 0));
      const prl = h('label'); prl.append(h('span', '', t('gt_f_progress')), prog); three.appendChild(prl);
      const del = h('select'); del.appendChild(h('option', '', '–')).value = '';
      ctx.deliverables.forEach((d) => { const o = h('option', '', d.name + (d.due ? ` (${fmt(d.due)})` : '')); o.value = d.id; del.appendChild(o); }); del.value = x.deliverable || '';
      const dll = h('label'); dll.append(h('span', '', t('gt_f_deliverable')), del); three.appendChild(dll);
      const notes = field('gt_f_notes', h('textarea')); notes.rows = 2; notes.value = x.notes || '';
      syncMs();
      if (ro()) f.querySelectorAll('input, select, textarea, button').forEach((el) => { el.disabled = true; });
      if (tk && !ro()) {
        const rm = h('button', 'btn ghost small danger-text', '🗑 ' + t('gt_delete')); rm.type = 'button';
        rm.onclick = () => { if (!confirm(t('gt_delete_q', { n: tk.name || t('gt_untitled') }))) return; D().tasks = tasks().filter((o) => o !== tk); tasks().forEach((o) => { o.after = (o.after || []).filter((id) => id !== tk.id); }); close(); changed(); };
        f.appendChild(rm);
      }
      const close = App.dialog(t(isNew ? (x.milestone ? 'gt_new_ms' : 'gt_new_task') : 'gt_edit_task'), f, ro() ? t('back') : t('save'), () => {
        if (ro()) return;
        const nm = name.value.trim(); if (!nm) throw Object.assign(new Error('x'), { code: 'title_needed' });
        const s = st.value || '';
        Object.assign(x, { name: nm, phase: phase.value, milestone: ms.checked, start: s, end: ms.checked ? s : (en.value && en.value >= s ? en.value : s), book: book.value, after: [...deps].filter((id) => byId(id)), progress: Number(prog.value) || 0, deliverable: del.value, notes: notes.value.trim().slice(0, 1000) });
        const all = [...candidates().map((c) => c.name), ...extra];
        x.people = ms.checked ? [] : [...new Set(all.filter((n) => chosen.has(up(n))).map((n) => n.trim()))];
        if (tk) Object.assign(tk, x); else tasks().push(x);
        enforce(); changed();
      });
      if (ro()) close.el.querySelector('.modal-actions .btn.ghost').hidden = true;
    }

    // A typical post schedule, counted in working days from a start date
    function standardDialog() {
      const f = h('div', 'form');
      const lastShoot = ctx.shoot[ctx.shoot.length - 1];
      const st = h('input'); st.type = 'date'; st.value = nextWork(lastShoot && lastShoot >= today ? addDays(lastShoot, 1) : today);
      const l1 = h('label'); l1.append(h('span', '', t('gt_std_start')), st); f.appendChild(l1);
      const rn = h('input'); rn.type = 'number'; rn.min = 1; rn.max = 5; rn.value = Math.min(5, Math.max(1, ctx.rounds || 2));
      const l2 = h('label'); l2.append(h('span', '', t('gt_std_rounds')), rn); f.appendChild(l2);
      const cands = candidates();
      const pick = (k) => { const s = h('select'); s.appendChild(h('option', '', '–')).value = ''; cands.forEach((c) => { const o = h('option', '', c.name + (c.role ? ` · ${c.role}` : '')); o.value = c.name; s.appendChild(o); }); const l = h('label'); l.append(h('span', '', t(k)), s); f.appendChild(l); return s; };
      const ed = pick('gt_std_editor'), co = pick('gt_std_colourist'), so = pick('gt_std_sound');
      const guess = (re) => (cands.find((c) => re.test(`${c.role} ${c.tags || ''}`)) || {}).name || '';
      ed.value = guess(/edit|redigeer|redakteur/i); co.value = guess(/colou?r|grade|kleur/i); so.value = guess(/sound|audio|klank|mix/i);
      let replace = null;
      if (tasks().length) { const l = h('label', 'pp-check'); replace = h('input'); replace.type = 'checkbox'; l.append(replace, ' ' + t('gt_std_replace')); f.appendChild(l); }
      f.appendChild(h('p', 'muted small', t('gt_std_note')));
      App.dialog(t('gt_standard'), f, t('gt_std_make'), () => {
        const rounds = Math.min(5, Math.max(1, Number(rn.value) || 2));
        const E = ed.value ? [ed.value] : [], C = co.value ? [co.value] : [], S = so.value ? [so.value] : [];
        const list = [];
        const add = (key, phase, days, after, people, extra) => { const x = { id: Production.newId(), name: t(key), phase, start: '', end: '', milestone: days === 0, people: people || [], book: 'pencil', after: after.map((y) => y.id), progress: 0, deliverable: '', notes: '', _d: days, ...(extra || {}) }; list.push(x); return x; };
        const ingest = add('gts_ingest', 'offline', 1, [], E);
        let last = add('gts_assembly', 'offline', 4, [ingest], E);
        for (let r = 1; r <= rounds; r++) {
          const sent = add(r === 1 ? 'gts_v1' : 'gts_vn', 'review', 0, [last], [], { name: t(r === 1 ? 'gts_v1' : 'gts_vn', { n: r }) });
          const fb = add('gts_feedback', 'review', r === 1 ? 2 : 1, [sent], [], { name: t('gts_feedback', { n: r }) });
          last = add('gts_changes', 'offline', r === 1 ? 2 : 1, [fb], E, { name: t('gts_changes', { n: r + 1 }) });
        }
        const lock = add('gts_lock', 'review', 0, [last], []);
        const grade = add('gts_grade', 'grade', 2, [lock], C);
        const sound = add('gts_sound', 'sound', 3, [lock], S);
        const gfx = add('gts_gfx', 'gfx', 2, [lock], E);
        const online = add('gts_online', 'online', 1, [grade, sound, gfx], E);
        const qc = add('gts_qc', 'review', 1, [online], E);
        const dv = add('gts_deliver', 'delivery', 0, [qc], []);
        const firstDel = ctx.deliverables.find((d) => !d.done); if (firstDel) dv.deliverable = firstDel.id;
        // Lay out: each task starts the working day after the last thing it waits for ends (milestones sit on that day's end)
        const byLocal = Object.fromEntries(list.map((x) => [x.id, x]));
        list.forEach((x) => {
          const pre = x.after.map((id) => byLocal[id]).filter(Boolean);
          const after = pre.length ? pre.map((p) => p.end).sort().pop() : null;
          const days = x._d; delete x._d;
          if (x.milestone) { x.start = x.end = after || nextWork(st.value || today); return; }
          x.start = after ? nextWork(addDays(after, 1)) : nextWork(st.value || today);
          x.end = addWork(x.start, days - 1);
        });
        if (replace && replace.checked) D().tasks = list;
        else D().tasks = tasks().concat(list);
        changed();
        Production.toast(t('gt_std_done', { n: list.length }));
      });
    }

    function printPlan() {
      const wrap = h('div', 'pp-print');
      wrap.append(h('h1', '', `${project.title} — ${t('mod_postplan')}`));
      const tb = h('table', 'pp-ptable');
      const hr = h('tr'); [t('gt_task'), t('gt_f_phase'), t('gt_f_start'), t('gt_f_end'), t('gt_f_len'), t('gt_f_people'), '✓'].forEach((c) => hr.appendChild(h('th', '', c)));
      tb.appendChild(hr);
      tasks().forEach((tk) => {
        const r = h('tr' , tk.milestone ? 'ms' : '');
        [(tk.milestone ? '◆ ' : '') + tk.name, t('gtph_' + (tk.phase || 'other')), tk.start ? fmt(tk.start, { weekday: 'short', day: 'numeric', month: 'short' }) : '', tk.start && !tk.milestone ? fmt(endOf(tk), { weekday: 'short', day: 'numeric', month: 'short' }) : '',
          tk.start && !tk.milestone ? String(workDays(tk.start, endOf(tk))) : '', (tk.people || []).join(', '), tk.progress ? tk.progress + '%' : ''].forEach((c) => r.appendChild(h('td', '', c)));
        tb.appendChild(r);
      });
      wrap.appendChild(tb);
      if (ctx.deliverables.some((d) => d.due)) { wrap.appendChild(h('h3', '', t('po_deliverables'))); ctx.deliverables.filter((d) => d.due).forEach((d) => wrap.appendChild(h('p', '', `📦 ${d.name} — ${fmt(d.due, { weekday: 'short', day: 'numeric', month: 'long' })}`))); }
      Production.printNode(wrap, '.pp-ptable{width:100%;border-collapse:collapse;font-size:11px}.pp-ptable th,.pp-ptable td{border-bottom:1px solid #ccc;padding:5px 6px;text-align:left}.pp-ptable tr.ms td{font-weight:bold}', `${project.title} - ${t('mod_postplan')}`);
    }

    (async () => {
      try {
        await Promise.all([saver.load(() => ({ tasks: [], keepOrder: true })), loadContext()]);
      } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error', Production.errText(e))); return; }
      draw();
    })();
    return { relabel() { if (saver.data) draw(); }, flush: () => saver.flush(), destroy() { saver.flush(); } };
  }
  window.PostPlan = { mount, PHASES };
})();
