// Draaiboek: crew planner, laid out like Float. Works with Draaiboek projects AND on its own.
// - Draaiboek projects: crew are booked on every shoot day, cast on the days their character works (automatic).
// - Planner jobs: light jobs that only live here (an edit, a corporate shoot...), no script needed.
// - Team: your regular people, always shown, with hours per day and rates; may see this planner / get a calendar link.
// - Pencil -> confirm: bookings are pencilled until confirmed; crew can accept/decline from a link (email or WhatsApp).
// Per-user doc 'planner': { bookings: [{ id, person, project, job, kind, status, statusAt, start, end, hours, note }],
//   jobs: [{ id, name, client, color }], team: [{ id, name, role, email, phone, capacity, rate, unit, share, calToken }],
//   paid: { 'YYYY-MM|personKey': true }, zoom, view, showCosts, snapshot,
//   gear: [{ id, name, kind, qty, rate }] (bookable items; their bookings carry gear: id and units),
//   deadlines: [{ id, target: 'p:<projectId>' | 'j:<jobId>', date, kind: delivery|review|other, label }] }
// Team members may have days: [1..7] (Mon..Sun) they work; bookings outside those are flagged.
// South African public holidays are shaded and, like weekends, not billed for normal bookings.
// snapshot = what team members (and their calendars) see: rows + bars only, no project data.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h, money } = Production;
  const TASKS = ['preprod', 'shoot', 'edit', 'colour', 'sound', 'travel', 'admin', 'off'];
  const STATUSES = ['pencil', 'pencil2', 'confirmed', 'declined'];
  // Post schedule phases → planner task colours
  const POST_KIND = { offline: 'edit', online: 'edit', review: 'edit', vfx: 'edit', gfx: 'edit', delivery: 'edit', other: 'edit', grade: 'colour', sound: 'sound', music: 'sound' };
  const COLORS = ['#6366f1', '#0ea5e9', '#f59e0b', '#10b981', '#ec4899', '#8b5cf6', '#ef4444', '#14b8a6', '#eab308', '#f97316'];
  const ZOOM = { days: { w: 46, weeks: 5, step: 7 }, weeks: { w: 22, weeks: 13, step: 28 }, months: { w: 9, weeks: 52, step: 91 } };
  const GROUP_ORDER = ['team', 'cast', 'crew', 'extras', 'other', 'gear'];
  const GEAR_KINDS = ['camera', 'lens', 'lighting', 'grip', 'sound', 'vehicle', 'room', 'other'];
  const GEAR_ICON = { camera: '🎥', lens: '◎', lighting: '💡', grip: '🔧', sound: '🎙', vehicle: '🚐', room: '🚪', other: '📦' };
  const GEAR_BUDGET = { camera: 'camera', lens: 'camera', grip: 'camera', lighting: 'lighting', sound: 'sound', vehicle: 'transport', room: 'post', other: 'camera' };
  const DL_KINDS = ['delivery', 'review', 'other'];
  const DL_COLOR = { delivery: '#ef4444', review: '#f59e0b', other: '#6366f1' };
  const DEFAULT_CAP = 8;
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parse = (s) => new Date(s + 'T12:00:00');
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const dayDiff = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
  const isWeekend = (s) => { const g = parse(s).getDay(); return g === 0 || g === 6; };
  // South African public holidays (Public Holidays Act: one that falls on a Sunday is also taken on the Monday)
  const holCache = {};
  function holidays(year) {
    if (holCache[year]) return holCache[year];
    const out = {};
    [['01-01', 'new_year'], ['03-21', 'human_rights'], ['04-27', 'freedom'], ['05-01', 'workers'], ['06-16', 'youth'], ['08-09', 'women'],
      ['09-24', 'heritage'], ['12-16', 'reconciliation'], ['12-25', 'christmas'], ['12-26', 'goodwill']].forEach(([md, k]) => { out[`${year}-${md}`] = k; });
    // Easter Sunday (anonymous Gregorian algorithm) gives Good Friday and Family Day
    const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const hh = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - hh - k) % 7, m = Math.floor((a + 11 * hh + 22 * l) / 451);
    const easter = iso(new Date(year, Math.floor((hh + l - 7 * m + 114) / 31) - 1, ((hh + l - 7 * m + 114) % 31) + 1, 12));
    out[addDays(easter, -2)] = 'good_friday'; out[addDays(easter, 1)] = 'family';
    Object.keys(out).forEach((day) => { if (parse(day).getDay() === 0) { const mon = addDays(day, 1); if (!out[mon]) out[mon] = out[day] + '|obs'; } });
    holCache[year] = out;
    return out;
  }
  const holidayKey = (s) => holidays(Number(s.slice(0, 4)))[s] || '';
  const holidayName = (s) => { const k = holidayKey(s); if (!k) return ''; const [base, obs] = k.split('|'); return t('hol_' + base) + (obs ? ` (${t('hol_observed')})` : ''); };
  const isOffDay = (s) => isWeekend(s) || !!holidayKey(s);
  const weekday = (s) => ((parse(s).getDay() + 6) % 7) + 1; // 1 = Monday ... 7 = Sunday
  const worksOn = (days, s) => !Array.isArray(days) || !days.length || days.includes(weekday(s));
  const monday = (d) => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const weekNo = (d) => { const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1)); return Math.ceil(((x - y0) / 86400000 + 1) / 7); };
  const keyOf = (name, email) => (email && email.trim() ? email.trim().toLowerCase() : String(name || '').trim().toUpperCase());
  const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const avColor = (key) => COLORS[[...String(key)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  const loc = () => (I18N.lang === 'af' ? 'af-ZA' : 'en-ZA');
  const task = (k) => (k === 'prep' || k === 'hold' ? 'preprod' : TASKS.includes(k) ? k : 'preprod');
  const statusOf = (b) => (STATUSES.includes(b.status) ? b.status : b.kind === 'hold' ? 'pencil' : 'confirmed');
  const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(24, n) : 0; };
  const rate = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
  const peopleCount = (n) => (n === 1 ? t('pl_one_person') : t('pl_people_count', { n }));
  const randHex = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const fmtRange = (a, b) => Production.fmtDay(a) + (b && b !== a ? ' – ' + Production.fmtDay(b) : '');
  // Billable days of a bar between two dates: shoot days (automatic) count every day; other bookings skip weekends
  // and public holidays, unless the booking sits only on such days
  function billableDays(bar, from, to) {
    const s = bar.start < from ? from : bar.start, e = bar.end > to ? to : bar.end;
    if (e < s) return 0;
    let all = 0, wk = 0;
    for (let d = s; d <= e; d = addDays(d, 1)) { all++; if (!isOffDay(d)) wk++; }
    if (bar.auto && !bar.postAuto) return all; // post schedule tasks are workdays, like normal bookings
    let anyWorkdayInBooking = false;
    for (let d = bar.start; d <= bar.end; d = addDays(d, 1)) if (!isOffDay(d)) { anyWorkdayInBooking = true; break; }
    return anyWorkdayInBooking ? wk : all;
  }

  function mount(pane, opts = {}) {
    const shared = opts.shared || null; // owner id when viewing someone else's planner
    pane.innerHTML = `
      <div class="pm fl-pm">
        <div class="se-toolbar fl-toolbar">
          <div class="seg fl-view own"><button data-v="people" data-i18n="pl_people"></button><button data-v="projects" data-i18n="pl_projects"></button></div>
          <div class="seg fl-mine" hidden><button data-m="1" data-i18n="ms_title"></button><button data-m="0" data-i18n="ms_whole"></button></div>
          <b class="fl-shared-title" hidden></b>
          <button class="btn ghost small pl-today" data-i18n="pl_today"></button>
          <div class="fl-nav"><button class="icon pl-prev" aria-label="◀">‹</button><b class="pl-range"></b><button class="icon pl-next" aria-label="▶">›</button></div>
          <div class="seg fl-zoom"><button data-z="days" data-i18n="pl_zoom_days"></button><button data-z="weeks" data-i18n="pl_zoom_weeks"></button><button data-z="months" data-i18n="pl_zoom_months"></button></div>
          <select class="fl-proj own"></select>
          <button class="btn ghost small fl-costs own">R <span data-i18n="pl_show_costs"></span></button>
          <button class="btn ghost small fl-free own">🔍 <span data-i18n="fr_btn"></span></button>
          <button class="btn ghost small fl-report own">🧾 <span data-i18n="pl_reports"></span></button>
          <button class="btn ghost small fl-copy own">⧉ <span data-i18n="cw_btn"></span></button>
          <button class="btn ghost small fl-team own">👥 <span data-i18n="pl_team"></span></button>
          <button class="btn ghost small fl-gear own">🎥 <span data-i18n="pl_gear"></span></button>
          <button class="btn ghost small fl-dl own">⚑ <span data-i18n="pl_deadline"></span></button>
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
    let autoGear = [], autoPost = [], gearRowsCache = [];
    let projects = [], auto = [], people = new Map(), byName = new Map(), start = monday(new Date()), search = '', filter = '', scrollLeft = null;
    let sharedData = null, requests = {}, localView = { zoom: 'days', view: 'people' };
    const P = () => (saver ? saver.data : localView);
    const zoom = () => (ZOOM[P().zoom] ? P().zoom : 'days');
    const view = () => (!shared && P().view === 'projects' ? 'projects' : 'people');
    const jobs = () => (saver ? P().jobs : []);
    const gearList = () => (saver ? (P().gear || []).filter((g) => g.type !== 'consumable') : []); // consumables (tape, batteries) live on the Gear tab and are not booked
    const gearOf = (id) => gearList().find((g) => g.id === id);
    const deadlines = () => (shared ? ((sharedData && sharedData.snapshot && sharedData.snapshot.deadlines) || []) : P().deadlines || []);
    const targetName = (tg) => (String(tg).startsWith('p:') ? titleOfProject(tg.slice(2)) : String(tg).startsWith('j:') ? (jobOf(tg.slice(2)) || {}).name || '' : '');
    const targetColor = (tg) => (String(tg).startsWith('p:') ? colorOfProject(tg.slice(2)) : colorOfJob(String(tg).slice(2)));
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
        if (!people.has(k)) people.set(k, { key: k, name: name || email, kinds: new Set(), roles: new Set(), tags: [], team: false, capacity: DEFAULT_CAP, email: '', phone: '', rate: 0, unit: 'day' });
        const pp = people.get(k);
        if (name) byName.set(String(name).trim().toUpperCase(), k);
        if (kind) pp.kinds.add(kind);
        if (role) pp.roles.add(role);
        if (email && !pp.email) pp.email = email;
        if (extra) Object.entries(extra).forEach(([a, v]) => { if (v !== undefined && v !== '' && !(a === 'rate' && pp.team && pp.rate)) pp[a] = v; });
        return k;
      };
      // Team first: their rates and hours win over what projects say
      (P().team || []).forEach((m) => { if (m.name || m.email) addPerson(m.name, m.email, null, m.role, { team: true, capacity: num(m.capacity) || DEFAULT_CAP, phone: m.phone || '', rate: rate(m.rate), unit: m.unit === 'hour' ? 'hour' : 'day', days: Array.isArray(m.days) && m.days.length ? m.days.slice() : undefined, tags: String(m.tags || '').split(',').map((x) => x.trim()).filter(Boolean) }); });
      // Gear named exactly like an Equipment or Vehicles element in a breakdown is booked on that scene's shoot days
      autoGear = []; autoPost = [];
      const gearByName = new Map(gearList().filter((g) => g.name).map((g) => [g.name.trim().toLowerCase(), g.id]));
      projects.forEach((p) => {
        const days = ((p.docs.schedule || {}).days || []).filter((d) => d.date);
        const crew = ((p.docs.contacts || {}).people || []).filter((x) => ['cast', 'crew', 'extras'].includes(x.kind) && (x.name || x.email));
        const scenes = Fountain.scenes(p.docs.script && Array.isArray(p.docs.script.elements) ? p.docs.script : { elements: [] });
        const byId = Object.fromEntries(scenes.map((sc) => [sc.id, sc]));
        const bd = (p.docs.breakdown || {}).scenes || {};
        const castOf = (sc) => [...new Set([...sc.chars, ...((((bd[sc.id] || {}).tags || {}).cast) || []).map((n) => n.toUpperCase())])];
        if (gearByName.size) days.forEach((d) => {
          const found = new Set();
          (d.items || []).forEach((i) => { if (i.k !== 's') return; const tags = (bd[i.id] || {}).tags || {}; [...(tags.equipment || []), ...(tags.vehicles || [])].forEach((n) => { const id = gearByName.get(String(n).trim().toLowerCase()); if (id) found.add(id); }); });
          found.forEach((id) => autoGear.push({ gear: id, project: p.id, date: d.date }));
        });
        // Post schedule (Finish → Post schedule): tasks with people book them on the task's dates, unless the task says "don't book"
        (((p.docs.postplan || {}).tasks) || []).forEach((tk) => {
          if (tk.milestone || tk.book === 'none' || !tk.start || !Array.isArray(tk.people)) return;
          tk.people.forEach((name) => {
            const k = addPerson(name, null, null, null); if (!k) return;
            autoPost.push({ person: k, project: p.id, start: tk.start, end: tk.end && tk.end >= tk.start ? tk.end : tk.start, note: tk.name || '', task: tk.id,
              status: tk.book === 'confirmed' ? 'confirmed' : 'pencil', kind: POST_KIND[tk.phase] || 'edit' });
          });
        });
        crew.forEach((x) => {
          const dayRate = x.per === 'day' ? rate(x.rate) : x.per === 'week' ? rate(x.rate) / 5 : 0;
          const k = addPerson(x.name, x.email, x.kind, x.kind === 'cast' ? x.character : x.role, { phone: x.phone || undefined, rate: dayRate || undefined });
          days.forEach((d) => {
            const works = x.kind !== 'cast' || !x.character || (d.items || []).some((i) => i.k === 's' && byId[i.id] && castOf(byId[i.id]).includes(x.character));
            if (works) auto.push({ person: k, project: p.id, date: d.date, note: x.kind === 'cast' && x.character ? x.character : x.role || '' });
          });
        });
      });
      (P().bookings || []).forEach((b) => addPerson(b.person, null, null, null));
    }

    // ---------- Bars ----------
    function barLabel(b) {
      if (b.gear) { const lbl = b.project ? titleOfProject(b.project) : b.job ? (jobOf(b.job) || {}).name : ''; return { label: lbl || b.note || t('pl_no_project'), sub: '' }; }
      if (b.kind === 'off') return { label: t('bk_off'), sub: b.note || '' };
      if (b.project) return { label: titleOfProject(b.project) || t('pl_no_project'), sub: [t('bk_' + task(b.kind)), b.note].filter(Boolean).join(' · ') };
      if (b.job) { const j = jobOf(b.job); return { label: j ? j.name : t('pl_no_project'), sub: [t('bk_' + task(b.kind)), b.note].filter(Boolean).join(' · ') }; }
      return { label: b.note || t('bk_' + task(b.kind)), sub: b.note ? t('bk_' + task(b.kind)) : '' };
    }
    const reqFor = (ref) => requests[ref] || null;
    // Gear bookings: "who" is the item, the task line says what kind of item it is
    const whoOf = (b) => (b.gear ? (gearOf(b.gear) || {}).name || '?' : b.person);
    const unitsOf = (b) => Math.max(1, Math.round(Number(b.units) || 1));
    const colorOfBooking = (b) => (b.kind === 'off' ? '#94a3b8' : b.project ? colorOfProject(b.project) : b.job ? colorOfJob(b.job) : '#64748b');
    function gearBars(g, flt) {
      const out = [];
      const items = autoGear.filter((b) => b.gear === g.id && (!flt || flt === 'p:' + b.project));
      const groups = new Map();
      items.forEach((b) => { if (!groups.has(b.project)) groups.set(b.project, []); groups.get(b.project).push(b.date); });
      groups.forEach((list, pid) => {
        const dates = [...new Set(list)].sort();
        let s0 = dates[0], prev = dates[0];
        const push = (a, z) => out.push({ ref: `g:${g.id}:${pid}:${a}`, start: a, end: z, kind: 'gear', auto: true, gearAuto: true, hours: 1, color: colorOfProject(pid), label: titleOfProject(pid), sub: t('bk_shoot'), link: pid, status: 'confirmed', person: g.name });
        for (let i = 1; i < dates.length; i++) { if (dayDiff(prev, dates[i]) !== 1) { push(s0, prev); s0 = dates[i]; } prev = dates[i]; }
        if (s0) push(s0, prev);
      });
      (P().bookings || []).filter((b) => b.gear === g.id && (!flt || flt === (b.project ? 'p:' + b.project : b.job ? 'j:' + b.job : 'x'))).forEach((b) => {
        const u = unitsOf(b), lab = barLabel(b);
        out.push({ id: b.id, ref: b.id, start: b.start, end: b.end || b.start, kind: 'gear', auto: false, hours: u, partial: false, status: statusOf(b), person: g.name,
          color: colorOfBooking(b), label: lab.label, sub: [u > 1 ? '×' + u : '', b.note].filter(Boolean).join(' · ') || t('gk_' + (g.kind || 'other')), job: b.job, project: b.project, gear: g.id });
      });
      return out;
    }
    const gearAsPerson = (g) => ({ key: 'g:' + g.id, name: g.name, rate: rate(g.rate), unit: 'day', capacity: Math.max(1, Math.round(Number(g.qty) || 1)), isGear: true, gear: g });
    function personBars(p, flt) {
      const out = [];
      const list = auto.filter((b) => b.person === p.key && (!flt || flt === 'p:' + b.project));
      const groups = new Map();
      list.forEach((b) => { if (!groups.has(b.project)) groups.set(b.project, []); groups.get(b.project).push(b); });
      groups.forEach((items, pid) => {
        const dates = [...new Set(items.map((b) => b.date))].sort();
        let s = dates[0], prev = dates[0];
        const push = (a, z) => {
          const ref = `a:${p.key}:${pid}:${a}:${z}`, rq = reqFor(ref);
          out.push({ ref, start: a, end: z, kind: 'shoot', auto: true, hours: p.capacity, color: colorOfProject(pid), label: titleOfProject(pid), sub: items[0].note, link: pid,
            status: rq && rq.status === 'declined' ? 'declined' : 'confirmed', reply: rq ? rq.status : null, person: p.name });
        };
        for (let i = 1; i < dates.length; i++) { if (dayDiff(prev, dates[i]) !== 1) { push(s, prev); s = dates[i]; } prev = dates[i]; }
        if (s) push(s, prev);
      });
      autoPost.filter((b) => b.person === p.key && (!flt || flt === 'p:' + b.project)).forEach((b) => {
        const ref = `t:${b.project}:${b.task}:${p.key}`, rq = reqFor(ref);
        out.push({ ref, start: b.start, end: b.end, kind: b.kind, auto: true, postAuto: true, hours: p.capacity, color: colorOfProject(b.project), label: titleOfProject(b.project), sub: b.note, link: b.project,
          status: rq && rq.status === 'declined' ? 'declined' : rq && rq.status === 'confirmed' ? 'confirmed' : b.status, reply: rq ? rq.status : null, person: p.name });
      });
      (P().bookings || []).filter((b) => resolve(b.person) === p.key && (!flt || flt === (b.project ? 'p:' + b.project : b.job ? 'j:' + b.job : 'x'))).forEach((b) => {
        const k = task(b.kind), hrs = num(b.hours) || p.capacity, lab = barLabel(b), rq = reqFor(b.id);
        out.push({ id: b.id, ref: b.id, start: b.start, end: b.end || b.start, kind: k, auto: false, hours: hrs, partial: hrs < p.capacity, status: statusOf(b), reply: rq ? rq.status : null, person: p.name,
          color: b.kind === 'off' ? '#94a3b8' : b.project ? colorOfProject(b.project) : b.job ? colorOfJob(b.job) : '#64748b', label: lab.label, sub: lab.sub, job: b.job, project: b.project });
      });
      return out;
    }
    // Money for one bar between two dates (people need a rate in the Team list or in Cast & crew)
    function costOf(bar, person, from, to) {
      if (!person || !person.rate || bar.kind === 'off' || bar.status === 'declined') return 0;
      const days = billableDays(bar, from || bar.start, to || bar.end);
      if (person.isGear) return person.rate * days * (bar.hours || 1);
      const hrs = bar.hours || person.capacity;
      return person.unit === 'hour' ? person.rate * hrs * days : person.rate * days * (hrs / person.capacity);
    }

    // People rows (the shared view builds the same rows from the snapshot)
    function peopleRows() {
      if (shared) return ((sharedData && sharedData.snapshot && sharedData.snapshot.rows) || []).map((r, i) => ({ key: r.key || 'r' + i, name: r.name, sub: r.role || '', group: r.group || 'other', capacity: r.capacity || DEFAULT_CAP, color: r.color || avColor(r.name), days: r.days, icon: r.icon, bars: (r.bars || []).map((b) => ({ ...b, auto: true, readonly: true })) }));
      const groupOf = (p) => (p.team ? 'team' : p.kinds.has('cast') ? 'cast' : p.kinds.has('crew') ? 'crew' : p.kinds.has('extras') ? 'extras' : 'other');
      const list = [...people.values()].map((p) => ({ key: p.key, name: p.name, person: p, sub: [...p.roles].filter(Boolean).slice(0, 2).join(', ') || [...p.kinds].map((k) => t('ct_' + k)).join(', '), group: groupOf(p), capacity: p.capacity, color: avColor(p.key), days: p.days, bars: personBars(p, filter) }));
      gearList().filter((g) => g.name).forEach((g) => { const gp = gearAsPerson(g); list.push({ key: gp.key, name: g.name, person: gp, gearId: g.id, icon: GEAR_ICON[g.kind] || GEAR_ICON.other, sub: t('gk_' + (g.kind || 'other')) + (gp.capacity > 1 ? ' · ×' + gp.capacity : ''), group: 'gear', capacity: gp.capacity, color: '#475569', bars: gearBars(g, filter) }); });
      return list;
    }
    // Days with a problem: more booked than they have (hours, or units of gear), booked while off,
    // or booked on a day they don't work (row.away gets those, for the tooltip)
    function overbooked(row) {
      const load = {}, off = {};
      row.away = new Set();
      row.bars.forEach((b) => { if (b.status === 'declined') return; for (let d = b.start; d <= b.end; d = addDays(d, 1)) { if (b.postAuto && isOffDay(d)) continue; if (b.kind === 'off') off[d] = true; else { load[d] = (load[d] || 0) + (b.hours || row.capacity); if (!worksOn(row.days, d)) row.away.add(d); } } });
      const out = new Set(row.away);
      Object.keys(load).forEach((d) => { if (load[d] > row.capacity + 0.01 || off[d]) out.add(d); });
      return out;
    }
    function lanes(bars) {
      const ends = [];
      bars.sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end));
      bars.forEach((b) => { let l = ends.findIndex((e) => e < b.start); if (l < 0) { l = ends.length; ends.push(b.end); } else ends[l] = b.end; b.lane = l; });
      return Math.max(1, ends.length);
    }

    // What team members and their calendars get: rows and bars only
    function publish() {
      if (!saver) return;
      const needed = (P().team || []).some((m) => (m.share && m.email) || m.calToken);
      if (!needed) { P().snapshot = null; return; }
      const from = addDays(iso(new Date()), -31);
      const saved = filter; filter = '';
      P().snapshot = { at: Date.now(), deadlines: (P().deadlines || []).filter((x) => x.date >= from).map((x) => ({ id: x.id, date: x.date, kind: x.kind, label: x.label || '', target: targetName(x.target), color: targetColor(x.target) })),
        rows: peopleRows().map((r) => ({ key: r.key, name: r.name, role: r.sub, group: r.group, capacity: r.capacity, color: r.color, days: r.days, icon: r.icon,
        bars: r.bars.filter((b) => b.end >= from).map((b) => ({ ref: b.ref, start: b.start, end: b.end, kind: b.kind, hours: b.hours, partial: !!b.partial, color: b.color, label: b.label, sub: b.sub, status: b.status })) })) };
      filter = saved;
    }

    // Answers from crew: a confirmed/declined reply updates the pencilled booking
    async function loadRequests() {
      let list = [];
      try { list = await Store.planRequests(); } catch (e) { list = []; }
      requests = {};
      list.slice().reverse().forEach((r) => { requests[r.ref] = { status: r.status, name: r.name, note: r.note, at: r.responded_at || r.created_at, email: r.email, token: r.token }; });
      let touched = false;
      (P().bookings || []).forEach((b) => {
        const r = requests[b.id];
        if (r && r.status !== 'pending' && r.at > (b.statusAt || 0) && statusOf(b) !== r.status) { b.status = r.status; b.statusAt = r.at; touched = true; }
      });
      return touched;
    }

    // A deadline flag: in the header strip, or (inRow) standing on a project/job row
    function flagEl(x, first, W, today, inRow) {
      const left = dayDiff(first, x.date) * W;
      if (left < 0) return null;
      const name = shared ? x.target : targetName(x.target);
      const kindLabel = t('dl_' + (DL_KINDS.includes(x.kind) ? x.kind : 'other'));
      const n = dayDiff(today, x.date);
      const when = n === 0 ? t('dl_today') : n === 1 ? t('dl_tomorrow') : n > 0 ? t('dl_in', { n }) : t('dl_overdue', { n: -n });
      const el = h('div', 'fl-flag' + (inRow ? ' inrow' : '') + (n < 0 ? ' past' : n <= 7 ? ' soon' : ''));
      el.style.left = (left + W / 2) + 'px';
      el.style.setProperty('--c', DL_COLOR[x.kind] || DL_COLOR.other);
      el.append(h('i', '', '⚑'), h('span', '', x.label || kindLabel));
      el.title = `${kindLabel}${x.label ? ': ' + x.label : ''}\n${name}\n${Production.fmtDay(x.date)} · ${when}`;
      if (!shared) el.onclick = (ev) => { ev.stopPropagation(); deadlineDialog(x); };
      return el;
    }

    // ---------- Drawing ----------
    // Shared view: the viewer's own row, as a phone-friendly list
    const myRow = () => { const em = String((App.user && App.user.email) || '').toLowerCase(); return ((sharedData && sharedData.snapshot && sharedData.snapshot.rows) || []).find((r) => r.key === em) || null; };
    function drawMine() {
      const r = myRow(), today = iso(new Date());
      const bars = r ? (r.bars || []).filter((b) => b.end >= today && b.status !== 'declined').sort((a, b) => a.start.localeCompare(b.start)).map((b) => ({ ...b, hours: b.partial ? b.hours : null })) : [];
      const labels = new Set(bars.map((b) => b.label));
      body.innerHTML = '';
      const box = h('div', 'ms-in');
      MySchedule.render(box, { name: r ? r.name : '', owner: (sharedData && sharedData.owner) || '', bars, deadlines: deadlines().filter((x) => x.date >= today && labels.has(x.target)), updated: sharedData && sharedData.snapshot ? sharedData.snapshot.at : null });
      body.appendChild(box);
    }

    function draw() {
      if (shared) {
        const mineSeg = pane.querySelector('.fl-mine');
        mineSeg.hidden = !myRow();
        const mine = !!myRow() && localView.mine !== false;
        mineSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', (b.dataset.m === '1') === mine));
        pane.querySelectorAll('.fl-nav, .fl-zoom, .pl-today, .pl-clash').forEach((e) => { e.hidden = mine; });
        if (mine) { pane.querySelector('.fl-shared-title').hidden = false; pane.querySelector('.fl-shared-title').textContent = t('pl_shared_title', { n: (sharedData && sharedData.owner) || '' }); drawMine(); return; }
      }
      const old = body.querySelector('.fl'); if (old) scrollLeft = old.scrollLeft;
      const z = ZOOM[zoom()], W = z.w, days = [];
      for (let i = 0; i < z.weeks * 7; i++) { const d = new Date(start); d.setDate(d.getDate() + i); days.push(d); }
      const first = iso(days[0]), last = iso(days[days.length - 1]), today = iso(new Date());
      pane.querySelectorAll('.fl-zoom button').forEach((b) => b.classList.toggle('on', b.dataset.z === zoom()));
      pane.querySelectorAll('.fl-view button').forEach((b) => b.classList.toggle('on', b.dataset.v === view()));
      pane.querySelector('.fl-costs').classList.toggle('on', !!P().showCosts);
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
      body.dataset.first = first; body.dataset.last = last; body.dataset.w = W;
      const wrap = h('div', 'fl');
      const tw = days.length * W;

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
          const hol = holidayName(iso(d));
          const c = h('div', 'fl-day' + (we ? ' we' : '') + (hol ? ' hol' : '') + (iso(d) === today ? ' today' : ''));
          c.style.left = i * W + 'px'; c.style.width = W + 'px';
          if (hol) c.title = `${t('pl_holiday')}: ${hol}`;
          c.append(h('small', '', d.toLocaleDateString(loc(), { weekday: 'short' }).replace('.', '')), h('b', '', d.getDate()));
          dayRow.appendChild(c);
        } else if (d.getDay() === 1) {
          const c = h('div', 'fl-day fl-wk'); c.style.left = i * W + 'px'; c.style.width = 7 * W + 'px';
          c.append(h('small', '', t('pl_wk', { n: weekNo(d) })), h('b', '', zoom() === 'weeks' ? d.getDate() + ' ' + d.toLocaleDateString(loc(), { month: 'short' }) : ''));
          dayRow.appendChild(c);
        }
      });
      tl.append(months, dayRow);
      // Deadline flags (delivery, client review...) along the top of the timeline
      const dls = deadlines().filter((x) => shared || !filter || x.target === filter);
      if (dls.length || (!shared && (P().deadlines || []).length)) {
        head.classList.add('has-flags');
        const strip = h('div', 'fl-flags');
        dls.filter((x) => x.date >= first && x.date <= last).sort((a, b) => a.date.localeCompare(b.date)).forEach((x) => strip.appendChild(flagEl(x, first, W, today)));
        tl.appendChild(strip);
      }
      head.appendChild(tl);
      wrap.appendChild(head);

      const grid = (height, rowDays, onlyTarget) => {
        const g = h('div', 'fl-grid'); g.style.width = tw + 'px'; g.style.height = height + 'px';
        g.style.backgroundSize = `${W}px 100%`;
        days.forEach((d, i) => {
          const ds = iso(d), cls = !worksOn(rowDays, ds) ? 'fl-na' : holidayKey(ds) ? 'fl-hol' : (d.getDay() + 6) % 7 >= 5 ? 'fl-we' : '';
          if (cls) { const sh = h('div', cls); sh.style.left = i * W + 'px'; sh.style.width = W + 'px'; g.appendChild(sh); }
        });
        deadlines().filter((x) => (shared || !filter || x.target === filter) && (!onlyTarget || x.target === onlyTarget) && x.date >= first && x.date <= last).forEach((x) => {
          const ln = h('div', 'fl-dline'); ln.style.left = (dayDiff(first, x.date) * W + W / 2) + 'px'; ln.style.setProperty('--c', DL_COLOR[x.kind] || DL_COLOR.other); g.appendChild(ln);
        });
        const ti = dayDiff(first, today);
        if (ti >= 0 && ti < days.length) { const l = h('div', 'fl-now'); l.style.left = (ti * W + W / 2) + 'px'; g.appendChild(l); }
        return g;
      };
      const barEl = (b, clash, person, away) => {
        const s = b.start < first ? first : b.start, e = b.end > last ? last : b.end;
        if (e < first || s > last) return null;
        const left = dayDiff(first, s) * W, width = (dayDiff(s, e) + 1) * W;
        const st = b.status || 'confirmed';
        const el = h('div', `fl-bar k-${b.kind} st-${st}${b.auto ? ' auto' : ''}${b.partial ? ' partial' : ''}${clash ? ' clash' : ''}${b.readonly ? ' ro' : ''}`);
        el.style.left = (left + 2) + 'px'; el.style.width = Math.max(4, width - 4) + 'px'; el.style.top = (6 + b.lane * 30) + 'px';
        el.style.setProperty('--c', b.color || '#64748b');
        const hrs = b.partial ? ' · ' + t('pl_hours_short', { h: b.hours }) : '';
        const badge = b.reply === 'pending' ? '⏳' : b.reply === 'confirmed' ? '✓' : b.reply === 'declined' || st === 'declined' ? '✕' : st === 'pencil' || st === 'pencil2' ? '✎' : '';
        if (width > 30) {
          const top = h('span', 'fl-bt'); if (badge) top.appendChild(h('i', 'fl-badge', badge)); top.append(b.label);
          el.appendChild(top);
          if ((b.sub || hrs) && width > 80) el.appendChild(h('span', 'fl-bs', (b.sub || '') + hrs));
        }
        const cost = person ? costOf(b, person) : 0;
        const stLine = b.reply === 'pending' ? t('st_waiting') : b.reply === 'confirmed' ? t('st_said_yes', { n: b.person || '' }) : b.reply === 'declined' ? t('st_said_no', { n: b.person || '' }) : t('st_' + st);
        el.title = `${b.label}${b.sub ? ' · ' + b.sub : ''}${hrs}\n${fmtRange(b.start, b.end)}\n${stLine}${cost ? '\n' + money(cost) : ''}${b.auto && !b.readonly ? '\n(' + t('pl_auto') + ')' : ''}${clash ? '\n⚠ ' + (away ? t('pl_unavailable', { n: b.person || '' }) : b.kind === 'gear' ? t('pl_gear_clash') : t('pl_overbooked')) : ''}`;
        if (b.readonly) return el;
        if (!b.auto) {
          el.appendChild(h('span', 'fl-grip l')); el.appendChild(h('span', 'fl-grip r'));
          el.addEventListener('pointerdown', (ev) => startBarDrag(ev, b, el, W));
        } else if (b.postRow) el.onclick = () => { location.hash = `#/p/${b.link}/postplan`; };
        else el.onclick = () => autoDialog(b);
        if (b.gear && !b.auto) el.classList.add('gearbar');
        return el;
      };

      if (view() === 'projects') drawProjects(wrap, grid, barEl, tw);
      else drawPeople(wrap, grid, barEl, rows, first, last, W, tw, days.length);
      body.appendChild(wrap);
      body.appendChild(h('p', 'muted small fl-hint', shared ? t('pl_shared_note', { n: (sharedData && sharedData.owner) || '' }) : t('pl_drag_hint') + ' ✎ ' + t('st_pencil') + ' · ✓ ' + t('st_confirmed') + ' · ⏳ ' + t('st_waiting') + ' · ✕ ' + t('st_declined') + '. ' + t('pl_legend')));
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
        const gl = h('div', 'fl-left'); gl.append(h('b', '', g === 'team' ? t('pl_team_group') : g === 'other' ? t('pl_other_people') : g === 'gear' ? t('pl_gear_group') : t('ct_' + g)), h('small', '', String(list.length)));
        const gt = h('div', 'fl-tl'); gt.style.width = tw + 'px';
        gh.append(gl, gt); wrap.appendChild(gh);
        list.forEach((r) => {
          const nl = lanes(r.bars);
          const over = overbooked(r);
          const height = Math.max(48, 12 + nl * 30);
          const row = h('div', 'fl-row'); row.style.height = height + 'px';
          const left = h('div', 'fl-left fl-person');
          const av = h('span', 'fl-av' + (r.group === 'gear' ? ' sq gear' : ''), r.group === 'gear' ? (r.icon || '📦') : initials(r.name)); av.style.background = r.color;
          const info = h('div', 'fl-info'); info.append(h('b', '', r.name), h('small', '', r.sub));
          let pill;
          if (P().showCosts && r.person) {
            const sum = r.bars.reduce((a, b) => a + costOf(b, r.person, first, last), 0);
            pill = h('span', 'fl-util' + (sum ? ' some' : ''), r.person.rate ? money(sum) : '—');
          } else if (r.group === 'gear') {
            const busy = new Set(); r.bars.forEach((b) => { if (b.status === 'declined') return; for (let d = b.start < first ? first : b.start; d <= b.end && d <= last; d = addDays(d, 1)) busy.add(d); });
            pill = h('span', 'fl-util' + (over.size ? ' bad' : busy.size ? ' some' : ''), (over.size ? '⚠ ' : '') + t('pl_gear_days', { n: busy.size }));
          } else {
            let hours = 0, capDays = 0;
            const workday = (d) => (Array.isArray(r.days) && r.days.length ? worksOn(r.days, d) && !holidayKey(d) : !isOffDay(d));
            for (let d = first; d <= last; d = addDays(d, 1)) if (workday(d)) capDays++;
            r.bars.forEach((b) => { if (b.kind === 'off' || b.status === 'declined') return; for (let d = b.start < first ? first : b.start; d <= b.end && d <= last; d = addDays(d, 1)) if (workday(d)) hours += b.hours || r.capacity; });
            const pct = capDays ? Math.round((hours / (capDays * r.capacity)) * 100) : 0;
            pill = h('span', 'fl-util' + (over.size ? ' bad' : pct > 0 ? ' some' : ''), (over.size ? '⚠ ' : '') + t('pl_util', { h: Math.round(hours * 10) / 10, p: pct }));
          }
          left.append(av, info, pill);
          const lane = h('div', 'fl-tl fl-lane' + (shared ? ' ro' : '')); lane.style.width = tw + 'px';
          lane.appendChild(grid(height, r.days && r.days.length ? r.days : null));
          r.bars.forEach((b) => {
            const hit = b.status !== 'declined' && [...over].some((d) => d >= b.start && d <= b.end);
            const away = hit && [...r.away].some((d) => d >= b.start && d <= b.end);
            const el = barEl(b, hit, r.person, away); if (el) lane.appendChild(el);
          });
          if (!shared) lane.addEventListener('pointerdown', (ev) => { if (ev.target.closest('.fl-bar')) return; startCreateDrag(ev, lane, r.gearId ? { gear: r.gearId } : r.name, first, W, nDays); });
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
    // Total crew cost of a project or job (all its bars, every person)
    function totalCost(match) {
      let sum = 0;
      people.forEach((p) => personBars(p, '').forEach((b) => { if (match(b)) sum += costOf(b, p); }));
      gearList().forEach((g) => { const gp = gearAsPerson(g); gearBars(g, '').forEach((b) => { if (match(b)) sum += costOf(b, gp); }); });
      return sum;
    }
    function rowShell(title, sub, color, onClick, bars, grid, barEl, tw, target) {
      const nl = lanes(bars);
      const height = Math.max(48, 12 + nl * 30);
      const row = h('div', 'fl-row'); row.style.height = height + 'px';
      const left = h('div', 'fl-left fl-person fl-link');
      const av = h('span', 'fl-av sq', initials(title)); av.style.background = color;
      const info = h('div', 'fl-info'); info.append(h('b', '', title), h('small', '', sub));
      left.append(av, info); left.onclick = onClick;
      const lane = h('div', 'fl-tl fl-lane'); lane.style.width = tw + 'px';
      lane.appendChild(grid(height, null, target || 'none'));
      bars.forEach((b) => { const el = barEl(b, false); if (el) lane.appendChild(el); });
      const tl0 = body.dataset.first;
      if (target && tl0) deadlines().filter((x) => x.target === target).forEach((x) => { const fe = flagEl(x, tl0, Number(body.dataset.w), iso(new Date()), true); if (fe && x.date <= body.dataset.last) lane.appendChild(fe); });
      row.append(left, lane);
      return row;
    }
    function projectRow(p, grid, barEl, tw) {
      const days = [...new Set(((p.docs.schedule || {}).days || []).filter((d) => d.date).map((d) => d.date))].sort();
      const crewN = new Set(auto.filter((b) => b.project === p.id).map((b) => b.person)).size;
      const bars = [];
      let s = days[0], prev = days[0];
      const push = (a, z) => bars.push({ start: a, end: z, kind: 'shoot', auto: true, color: colorOfProject(p.id), label: p.title, sub: peopleCount(crewN), link: p.id, projectRow: true });
      for (let i = 1; i < days.length; i++) { if (dayDiff(prev, days[i]) !== 1) { push(s, prev); s = days[i]; } prev = days[i]; }
      if (s) push(s, prev);
      // Post schedule: one bar from the first task to the last
      const pt = (((p.docs.postplan || {}).tasks) || []).filter((tk) => tk.start);
      if (pt.length) {
        const a0 = pt.map((tk) => tk.start).sort()[0], z0 = pt.map((tk) => (tk.end && tk.end >= tk.start ? tk.end : tk.start)).sort().pop();
        bars.push({ start: a0, end: z0, kind: 'edit', auto: true, postAuto: true, color: colorOfProject(p.id), label: p.title, sub: t('mod_postplan'), link: p.id, projectRow: true, postRow: true });
      }
      P().bookings.filter((b) => String(b.project) === String(p.id)).forEach((b) => bars.push(manualBar(b, whoOf(b))));
      const cost = totalCost((b) => b.link === p.id || String(b.project || '') === String(p.id));
      return rowShell(p.title, [t('pl_shoot_days', { n: days.length }), peopleCount(crewN), cost ? money(cost) : ''].filter(Boolean).join(' · '), colorOfProject(p.id), () => { location.hash = `#/p/${p.id}/schedule`; }, bars, grid, barEl, tw, 'p:' + p.id);
    }
    function jobRow(j, grid, barEl, tw) {
      const bars = P().bookings.filter((b) => b.job === j.id).map((b) => manualBar(b, whoOf(b)));
      const n = new Set(P().bookings.filter((b) => b.job === j.id && !b.gear).map((b) => resolve(b.person))).size;
      const cost = totalCost((b) => b.job === j.id);
      return rowShell(j.name, [j.client, peopleCount(n), cost ? money(cost) : ''].filter(Boolean).join(' · '), colorOfJob(j.id), () => jobDialog(j), bars, grid, barEl, tw, 'j:' + j.id);
    }
    function manualBar(b, label) {
      const k = task(b.kind), hrs = num(b.hours), rq = reqFor(b.id);
      if (b.gear) { const g = gearOf(b.gear) || {}; return { id: b.id, ref: b.id, start: b.start, end: b.end || b.start, kind: 'gear', auto: false, hours: unitsOf(b), status: statusOf(b), person: label, color: colorOfBooking(b), label: (GEAR_ICON[g.kind] || '') + ' ' + label, sub: [unitsOf(b) > 1 ? '×' + unitsOf(b) : '', b.note].filter(Boolean).join(' · ') || t('gk_' + (g.kind || 'other')), gear: b.gear }; }
      return { id: b.id, ref: b.id, start: b.start, end: b.end || b.start, kind: k, auto: false, hours: hrs || DEFAULT_CAP, partial: !!hrs && hrs < DEFAULT_CAP, status: statusOf(b), reply: rq ? rq.status : null, person: b.person,
        color: colorOfBooking(b), label, sub: t('bk_' + k) + (b.note ? ' · ' + b.note : '') };
    }

    // ---------- Dragging ----------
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
        // Moving a confirmed booking to other dates puts it back in pencil until they confirm again
        if (statusOf(real) === 'confirmed' && reqFor(real.id) && reqFor(real.id).status === 'confirmed') { real.status = 'pencil'; real.statusAt = Date.now(); }
        changed(); buildAuto(); draw();
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    }

    // ---------- Ask someone to confirm (email, copy link or WhatsApp) ----------
    function requestDialog(name, bar) {
      const p = people.get(resolve(name)) || { name, email: '', phone: '' };
      const f = h('div', 'form');
      f.appendChild(h('div', 'rq-sum', `${bar.label}${bar.sub ? ' · ' + bar.sub : ''}`));
      f.appendChild(h('div', 'muted small', fmtRange(bar.start, bar.end) + (bar.partial ? ' · ' + t('pl_hours_short', { h: bar.hours }) : '')));
      const last = reqFor(bar.ref);
      if (last) f.appendChild(h('p', 'note small', t('rq_last', { s: last.status === 'pending' ? t('st_waiting') : t('st_' + last.status) }) + (last.note ? ` · “${last.note}”` : '')));
      const el = h('label'); const em = h('input'); em.type = 'email'; em.value = p.email || ''; em.placeholder = 'name@example.co.za';
      el.append(h('span', '', t('ct_email')), em); f.appendChild(el);
      const pl = h('label'); const ph = h('input'); ph.type = 'tel'; ph.value = p.phone || ''; ph.placeholder = '082 123 4567';
      pl.append(h('span', '', t('pl_phone')), ph); f.appendChild(pl);
      f.appendChild(h('p', 'muted small', t('rq_hint')));
      const out = h('p', 'note small'); out.hidden = true; f.appendChild(out);
      const row = h('div', 'rq-actions');
      const make = async (send) => {
        const r = await Store.createRequest({ ref: bar.ref, name: p.name, email: em.value.trim(), send, info: { label: bar.label, sub: bar.sub, start: bar.start, end: bar.end, hours: bar.partial ? bar.hours : null, status: bar.status } });
        requests[bar.ref] = { status: 'pending', name: p.name, at: Date.now(), email: em.value.trim(), token: r.token };
        draw();
        return r;
      };
      const mail = h('button', 'btn small', '✉ ' + t('rq_send_email')); mail.type = 'button';
      mail.onclick = async () => {
        if (!em.value.trim()) { out.textContent = t('rq_need_email'); out.hidden = false; em.focus(); return; }
        mail.disabled = true;
        try { const r = await make(true); out.textContent = r.emailed ? t('rq_sent', { e: em.value.trim() }) : t('rq_no_mail'); out.hidden = false; }
        catch (e) { if (e.code === 'pro_required') { close(); App.plansDialog(t('err_pro_required')); return; } out.textContent = Production.errText(e); out.hidden = false; }
        mail.disabled = false;
      };
      const copy = h('button', 'btn ghost small', '🔗 ' + t('rq_copy')); copy.type = 'button';
      copy.onclick = async () => {
        try { const r = await make(false); try { await navigator.clipboard.writeText(r.url); out.textContent = t('rq_copied'); } catch (e2) { out.textContent = r.url; } out.hidden = false; }
        catch (e) { if (e.code === 'pro_required') { close(); App.plansDialog(t('err_pro_required')); return; } out.textContent = Production.errText(e); out.hidden = false; }
      };
      const wa = h('button', 'btn ghost small', '💬 ' + t('rq_whatsapp')); wa.type = 'button';
      wa.onclick = async () => {
        const win = window.open('about:blank', '_blank');
        try {
          const r = await make(false);
          const text = t('rq_wa_text', { o: (App.user && App.user.name) || 'Draaiboek', l: bar.label + (bar.sub ? ' · ' + bar.sub : ''), d: fmtRange(bar.start, bar.end), u: r.url });
          let num = ph.value.replace(/[^\d+]/g, ''); if (num.startsWith('0')) num = '27' + num.slice(1); num = num.replace('+', '');
          const link = `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
          if (win) win.location = link; else { out.textContent = link; out.hidden = false; }
        } catch (e) { if (win) win.close(); if (e.code === 'pro_required') { close(); App.plansDialog(t('err_pro_required')); return; } out.textContent = Production.errText(e); out.hidden = false; }
      };
      row.append(mail, copy, wa); f.appendChild(row);
      const close = App.dialog(t('rq_title', { n: p.name }), f, t('back'), () => {});
      close.el.querySelector('.modal-actions .btn.ghost').hidden = true;
    }
    function autoDialog(bar) {
      const f = h('div', 'form');
      f.append(h('div', 'rq-sum', `${bar.person} · ${bar.label}`), h('div', 'muted small', `${bar.sub || ''} · ${fmtRange(bar.start, bar.end)}`), h('p', 'muted small', t('pl_auto')));
      const row = h('div', 'rq-actions');
      const ask = h('button', 'btn small', '✓ ' + t('rq_ask')); ask.type = 'button'; ask.onclick = () => { close(); requestDialog(bar.person, bar); };
      const open = h('button', 'btn ghost small', bar.postAuto ? t('gt_open') : t('rq_open_schedule')); open.type = 'button'; open.onclick = () => { close(); location.hash = `#/p/${bar.link}/${bar.gearAuto ? 'breakdown' : bar.postAuto ? 'postplan' : 'schedule'}`; };
      if (bar.postAuto) f.querySelector('p.muted').textContent = t('pl_auto_post', { s: t('st_' + (bar.status || 'pencil')) });
      if (bar.gearAuto) { f.lastChild.textContent = t('pl_auto_gear'); row.append(open); } else row.append(ask, open);
      f.appendChild(row);
      const close = App.dialog(t('rq_booking'), f, t('back'), () => {});
      close.el.querySelector('.modal-actions .btn.ghost').hidden = true;
    }

    // Project / job picker (with "new job") used by the gear and deadline dialogs
    function targetPicker(f, value, labelKey, allowNone) {
      const l = h('label'); const sel = h('select'); l.append(h('span', '', t(labelKey)), sel); f.appendChild(l);
      if (allowNone) sel.appendChild(h('option', '', t('pl_no_project'))).value = '';
      if (projects.length) { const g = h('optgroup'); g.label = t('pl_dr_projects'); projects.forEach((p) => { const o = h('option', '', p.title); o.value = 'p:' + p.id; g.appendChild(o); }); sel.appendChild(g); }
      const jg = h('optgroup'); jg.label = t('pl_jobs'); jobs().forEach((j) => { const o = h('option', '', j.name); o.value = 'j:' + j.id; jg.appendChild(o); });
      const nj = h('option', '', t('pl_new_job')); nj.value = 'new'; jg.appendChild(nj); sel.appendChild(jg);
      sel.value = value || (allowNone ? '' : sel.options[0] ? sel.options[0].value : '');
      const box = h('div', 'pl-newjob'); box.hidden = sel.value !== 'new';
      const jn = h('input'); jn.placeholder = t('pl_job_name'); jn.maxLength = 80;
      const jc = h('input'); jc.placeholder = t('pl_job_client'); jc.maxLength = 80;
      box.append(jn, jc); f.appendChild(box);
      sel.onchange = () => { box.hidden = sel.value !== 'new'; if (!box.hidden) jn.focus(); };
      return {
        sel,
        // Returns 'p:<id>' / 'j:<id>' / '' and creates the new job if needed
        read() {
          if (sel.value !== 'new') return sel.value;
          if (!jn.value.trim()) { jn.focus(); throw Object.assign(new Error(), { code: 'generic' }); }
          const j = { id: Production.newId(), name: jn.value.trim(), client: jc.value.trim(), color: '' };
          P().jobs.push(j); sel.appendChild(h('option', '', j.name)).value = 'j:' + j.id; sel.value = 'j:' + j.id; box.hidden = true;
          return 'j:' + j.id;
        },
      };
    }

    // ---------- Gear booking dialog ----------
    function gearBooking(b, gearId, from, to) {
      if (!gearList().length) { Production.toast(t('pl_gear_none')); return gearDialog(); }
      const isNew = !b;
      const pre = !b && filter ? filter : '';
      const x = b ? { ...b } : { id: Production.newId(), gear: gearId || gearList()[0].id, person: '', project: pre.startsWith('p:') ? pre.slice(2) : '', job: pre.startsWith('j:') ? pre.slice(2) : '', kind: 'gear', status: 'pencil', start: from || iso(new Date()), end: to || from || iso(new Date()), units: 1, note: '' };
      const f = h('div', 'form');
      const lbl = (k, el) => { const l = h('label'); l.append(h('span', '', t(k)), el); f.appendChild(l); return el; };
      const item = lbl('pl_gear_name', h('select'));
      gearList().forEach((g) => { const o = h('option', '', `${GEAR_ICON[g.kind] || ''} ${g.name}${Number(g.qty) > 1 ? ' (×' + g.qty + ')' : ''}`); o.value = g.id; item.appendChild(o); });
      item.value = x.gear;
      const tp = targetPicker(f, x.project ? 'p:' + x.project : x.job ? 'j:' + x.job : '', 'pl_project_job', true);
      const two = h('div', 'pl-dates');
      const sl = h('label'); const stat = h('select'); STATUSES.forEach((k) => { const o = h('option', '', t('st_' + k)); o.value = k; stat.appendChild(o); }); stat.value = statusOf(x); sl.append(h('span', '', t('pl_status')), stat);
      const ul = h('label'); const units = h('input'); units.type = 'number'; units.min = 1; units.max = 999; units.value = unitsOf(x); ul.append(h('span', '', t('pl_gear_units')), units);
      two.append(sl, ul); f.appendChild(two);
      const syncUnits = () => { const g = gearOf(item.value); ul.hidden = !g || !(Number(g.qty) > 1); };
      item.onchange = syncUnits; syncUnits();
      const dates = h('div', 'pl-dates');
      const sd = h('input'); sd.type = 'date'; sd.value = x.start; const ed = h('input'); ed.type = 'date'; ed.value = x.end || x.start;
      const ls = h('label'); ls.append(h('span', '', t('pl_start')), sd); const le = h('label'); le.append(h('span', '', t('pl_end')), ed);
      dates.append(ls, le); f.appendChild(dates);
      const note = lbl('pl_gear_note', h('input')); note.value = x.note || ''; note.maxLength = 120;
      const rp = repeatPicker(f);
      let close = null;
      if (!isNew) {
        const acts = h('div', 'rq-actions');
        const del = h('button', 'btn ghost small danger-text', t('pl_delete_booking')); del.type = 'button';
        del.onclick = () => { P().bookings = P().bookings.filter((y) => y.id !== b.id); changed(); buildAuto(); draw(); if (close) close(); };
        acts.appendChild(del); seriesButton(acts, b, () => close && close()); f.appendChild(acts);
      }
      close = App.dialog(t('pl_gear_booking'), f, t('save'), () => {
        const tg = tp.read();
        const g = gearOf(item.value);
        Object.assign(x, { gear: item.value, person: '', kind: 'gear', project: tg.startsWith('p:') ? tg.slice(2) : '', job: tg.startsWith('j:') ? tg.slice(2) : '', status: stat.value,
          start: sd.value || iso(new Date()), end: ed.value && ed.value >= sd.value ? ed.value : sd.value, units: g && Number(g.qty) > 1 ? Math.max(1, Math.min(Number(g.qty), Math.round(Number(units.value) || 1))) : 1, note: note.value });
        const real = P().bookings.find((y) => y.id === x.id);
        if (!real) P().bookings.push(x); else Object.assign(real, x);
        const extra = addRepeats(real || x, rp.read());
        changed(); buildAuto(); draw();
        if (extra) Production.toast(t('rp_done', { n: extra + 1 }));
      });
    }

    // ---------- Gear & rooms list ----------
    function gearDialog() {
      let close;
      const box = h('div', 'form');
      box.appendChild(h('p', 'muted small', t('pl_gear_hint')));
      const full = h('a', 'small', t('pl_gear_full') + ' →'); full.href = '#/gear'; full.onclick = () => close(); box.appendChild(full);
      const list = h('div', 'pl-team');
      const draft = gearList().map((g) => ({ ...g }));
      const drawList = () => {
        list.innerHTML = '';
        draft.forEach((g) => {
          const card = h('div', 'pl-tcard');
          const line = h('div', 'pl-tline');
          const field = (k, label, type, ph, cls) => { const l = h('label', cls || ''); const i = h('input'); if (type) i.type = type; i.placeholder = ph || ''; i.value = g[k] || ''; i.oninput = () => { g[k] = i.value; }; l.append(h('span', '', label), i); return l; };
          const kl = h('label', 'md'); const ks = h('select'); GEAR_KINDS.forEach((k) => { const o = h('option', '', `${GEAR_ICON[k]} ${t('gk_' + k)}`); o.value = k; ks.appendChild(o); }); ks.value = GEAR_KINDS.includes(g.kind) ? g.kind : 'camera'; g.kind = ks.value; ks.onchange = () => { g.kind = ks.value; }; kl.append(h('span', '', t('pl_gear_kind')), ks);
          const qty = field('qty', t('pl_gear_qty'), 'number', '1', 'sm'); qty.querySelector('input').min = 1;
          const rt = field('rate', t('pl_gear_rate'), 'number', '0', 'sm'); rt.querySelector('input').min = 0;
          const xb = h('button', 'icon', '✕'); xb.type = 'button'; xb.title = t('remove'); xb.onclick = () => { draft.splice(draft.indexOf(g), 1); drawList(); };
          line.append(field('name', t('pl_gear_name'), null, 'Sony FX3'), kl, qty, rt, xb);
          card.appendChild(line); list.appendChild(card);
        });
        const add = h('button', 'btn ghost small', '+ ' + t('pl_gear_add')); add.type = 'button';
        add.onclick = () => { draft.push({ id: Production.newId(), name: '', kind: 'camera', qty: 1, rate: '' }); drawList(); const cards = list.querySelectorAll('.pl-tcard'); cards[cards.length - 1].querySelector('input').focus(); };
        const tools = h('div', 'rq-actions'); tools.appendChild(add); list.appendChild(tools);
      };
      drawList();
      box.appendChild(list);
      close = App.dialog(t('pl_gear_title'), box, t('save'), () => {
        const keep = draft.filter((g) => (g.name || '').trim()).map((g) => ({ ...g, id: g.id || Production.newId(), name: g.name.trim().slice(0, 80), kind: GEAR_KINDS.includes(g.kind) ? g.kind : 'other', qty: Math.max(1, Math.round(Number(g.qty) || 1)), rate: rate(g.rate) || '' }));
        const ids = new Set(keep.map((g) => g.id));
        P().gear = [...keep, ...(P().gear || []).filter((g) => g.type === 'consumable')];
        P().bookings = P().bookings.filter((b) => !b.gear || ids.has(b.gear)); // bookings of removed items go too
        changed(); buildAuto(); draw();
      });
      close.el.classList.add('wide');
    }

    // ---------- Deadlines (delivery, client review...) ----------
    function deadlineDialog(d, target) {
      const isNew = !d;
      const x = d ? { ...d } : { id: Production.newId(), target: target || (filter || ''), date: iso(new Date()), kind: 'delivery', label: '' };
      const f = h('div', 'form');
      const tp = targetPicker(f, x.target, 'dl_for', false);
      const two = h('div', 'pl-dates');
      const kl = h('label'); const ks = h('select'); DL_KINDS.forEach((k) => { const o = h('option', '', t('dl_' + k)); o.value = k; ks.appendChild(o); }); ks.value = DL_KINDS.includes(x.kind) ? x.kind : 'other'; kl.append(h('span', '', t('dl_kind')), ks);
      const dl = h('label'); const di = h('input'); di.type = 'date'; di.value = x.date; dl.append(h('span', '', t('pl_date')), di);
      two.append(kl, dl); f.appendChild(two);
      const ll = h('label'); const li = h('input'); li.maxLength = 60; li.value = x.label || ''; li.placeholder = t('dl_label_ph'); ll.append(h('span', '', t('dl_label')), li); f.appendChild(ll);
      let close = null;
      if (!isNew) {
        const acts = h('div', 'rq-actions');
        const del = h('button', 'btn ghost small danger-text', t('dl_delete')); del.type = 'button';
        del.onclick = () => { P().deadlines = (P().deadlines || []).filter((y) => y.id !== d.id); changed(); draw(); if (close) close(); };
        acts.appendChild(del); f.appendChild(acts);
      }
      close = App.dialog(t('dl_title'), f, t('save'), () => {
        const tg = tp.read();
        if (!tg) { tp.sel.focus(); throw Object.assign(new Error(), { code: 'generic' }); }
        Object.assign(x, { target: tg, kind: ks.value, date: di.value || iso(new Date()), label: li.value.trim() });
        P().deadlines = P().deadlines || [];
        if (isNew) P().deadlines.push(x); else Object.assign(P().deadlines.find((y) => y.id === d.id), x);
        changed(); buildAuto(); draw();
      });
    }

    // ---------- Who's free? Find people (or gear) free on given dates, by role or skill ----------
    function freeDialog() {
      const f = h('div', 'form');
      const ql = h('label'); const q = h('input'); q.placeholder = t('fr_role_ph'); q.setAttribute('list', 'fr-roles'); ql.append(h('span', '', t('fr_role')), q); f.appendChild(ql);
      const dl = h('datalist'); dl.id = 'fr-roles';
      const known = new Set(); people.forEach((p) => { p.roles.forEach((r) => r && known.add(r)); (p.tags || []).forEach((x) => known.add(x)); });
      [...known].sort().forEach((r) => { const o = h('option'); o.value = r; dl.appendChild(o); }); f.appendChild(dl);
      const next = monday(new Date()); next.setDate(next.getDate() + 7);
      const two = h('div', 'pl-dates');
      const a = h('input'); a.type = 'date'; a.value = iso(next); const z = h('input'); z.type = 'date'; z.value = addDays(iso(next), 2);
      const la = h('label'); la.append(h('span', '', t('pl_start')), a); const lz = h('label'); lz.append(h('span', '', t('pl_end')), z);
      two.append(la, lz); f.appendChild(two);
      const gl = h('label', 'chk'); const gc = h('input'); gc.type = 'checkbox'; gl.append(gc, h('span', '', t('fr_gear'))); f.appendChild(gl);
      const out = h('div', 'fr-list'); f.appendChild(out);
      let close = null;
      const run = () => {
        out.innerHTML = '';
        let from = a.value, to = z.value && z.value >= a.value ? z.value : a.value;
        if (!from) return;
        if (dayDiff(from, to) > 62) to = addDays(from, 62);
        const saved = filter; filter = ''; const rows = peopleRows(); filter = saved;
        const words = q.value.toLowerCase().split(/[,\s]+/).filter(Boolean);
        const n = dayDiff(from, to) + 1;
        const res = [];
        rows.forEach((r) => {
          if (r.group === 'gear' && !gc.checked) return;
          const hay = [r.name, r.sub, ...(r.person && r.person.roles ? [...r.person.roles] : []), ...((r.person && r.person.tags) || []), r.gearId ? t('gk_' + ((gearOf(r.gearId) || {}).kind || 'other')) : ''].join(' ').toLowerCase();
          if (words.length && !words.every((w) => hay.includes(w))) return;
          let free = 0, part = 0, away = 0;
          const busy = [];
          for (let d = from; d <= to; d = addDays(d, 1)) {
            if (!worksOn(r.days, d)) { away++; continue; }
            let load = 0, off = false, what = '';
            r.bars.forEach((b) => { if (b.status === 'declined' || b.start > d || b.end < d) return; if (b.kind === 'off') off = true; else { load += b.hours || r.capacity; what = what || b.label; } });
            if (off || load >= r.capacity - 0.01) busy.push({ d, what: off ? t('bk_off') : what });
            else if (load > 0) { part++; free++; } else free++;
          }
          res.push({ r, free, part, away, busy, n });
        });
        res.sort((x, y) => (y.free === y.n) - (x.free === x.n) || y.free - x.free || x.r.name.localeCompare(y.r.name));
        if (!res.length) { out.appendChild(h('p', 'muted small', t('fr_none'))); return; }
        res.slice(0, 60).forEach((x) => {
          const it = h('div', 'fr-item ' + (x.free === x.n ? 'ok' : x.free ? 'some' : 'no'));
          const av = h('span', 'fl-av' + (x.r.group === 'gear' ? ' sq gear' : ''), x.r.group === 'gear' ? x.r.icon || '📦' : initials(x.r.name)); av.style.background = x.r.color;
          const info = h('div', 'fr-info');
          info.append(h('b', '', x.r.name), h('small', 'muted', [x.r.sub, ...((x.r.person && x.r.person.tags) || [])].filter(Boolean).join(' · ')));
          const sum = x.free === x.n ? t('fr_all_free', { n: x.n }) : x.free ? t('fr_some_free', { f: x.free, n: x.n }) : t('fr_busy');
          info.appendChild(h('span', 'fr-sum', sum + (x.part ? ' · ' + t('fr_part', { n: x.part }) : '') + (x.away ? ' · ' + t('fr_away', { n: x.away }) : '')));
          if (x.busy.length) info.appendChild(h('small', 'fr-busy', x.busy.slice(0, 4).map((b) => `${Production.fmtDay(b.d)}: ${b.what}`).join(' · ') + (x.busy.length > 4 ? ' …' : '')));
          const book = h('button', 'btn small' + (x.free === x.n ? '' : ' ghost'), t('fr_book')); book.type = 'button';
          book.onclick = () => { close(); editBooking(null, x.r.gearId ? { gear: x.r.gearId } : x.r.name, from, to); };
          it.append(av, info, book); out.appendChild(it);
        });
      };
      [q, a, z].forEach((e) => { e.oninput = run; }); gc.onchange = run; a.onchange = () => { if (z.value < a.value) z.value = a.value; run(); }; z.onchange = run;
      q.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); run(); } };
      run();
      close = App.dialog(t('fr_title'), f, t('back'), () => {});
      close.el.querySelector('.modal-actions .btn.ghost').hidden = true;
      close.el.classList.add('wide');
      setTimeout(() => q.focus(), 40);
    }

    // ---------- Copy a week's bookings to another week ----------
    function copyWeekDialog() {
      const f = h('div', 'form');
      const thisMon = iso(monday(new Date())), lastMon = addDays(thisMon, -7);
      const two = h('div', 'pl-dates');
      const a = h('input'); a.type = 'date'; a.value = lastMon; const z = h('input'); z.type = 'date'; z.value = thisMon;
      const la = h('label'); la.append(h('span', '', t('cw_from')), a); const lz = h('label'); lz.append(h('span', '', t('cw_to')), z);
      two.append(la, lz); f.appendChild(two);
      const chk = (k, on) => { const l = h('label', 'chk'); const c = h('input'); c.type = 'checkbox'; c.checked = on; l.append(c, h('span', '', t(k))); f.appendChild(l); return c; };
      const cp = chk('cw_people', true), cg = chk('cw_gear', true), cpen = chk('cw_pencil', true);
      if (filter) f.appendChild(h('p', 'note small', t('cw_only', { n: targetName(filter) })));
      const info = h('p', 'muted small'); f.appendChild(info);
      const snap = (v) => iso(monday(parse(v || thisMon)));
      const pick = () => {
        const from = snap(a.value), to = addDays(from, 6);
        return (P().bookings || []).filter((b) => b.start >= from && b.start <= to && (b.gear ? cg.checked : cp.checked) && (!filter || filter === (b.project ? 'p:' + b.project : b.job ? 'j:' + b.job : 'x')));
      };
      const upd = () => { const n = pick().length; info.textContent = t(n === 0 ? 'cw_count_none' : n === 1 ? 'cw_count_one' : 'cw_count', { n, a: Production.fmtDay(snap(a.value)), b: Production.fmtDay(snap(z.value)) }); };
      [a, z].forEach((e) => { e.onchange = upd; }); [cp, cg].forEach((e) => { e.onchange = upd; });
      upd();
      App.dialog(t('cw_title'), f, t('cw_go'), () => {
        const shift = dayDiff(snap(a.value), snap(z.value));
        const list = pick();
        if (!shift || !list.length) throw Object.assign(new Error(), { code: 'generic' });
        list.forEach((b) => {
          const c = { ...b, id: Production.newId(), start: addDays(b.start, shift), end: addDays(b.end || b.start, shift) };
          delete c.series;
          if (cpen.checked && !b.gear && b.kind !== 'off') { c.status = 'pencil'; c.statusAt = Date.now(); }
          P().bookings.push(c);
        });
        changed(); buildAuto();
        start = monday(parse(snap(z.value))); scrollLeft = 0; draw();
        Production.toast(t(list.length === 1 ? 'cw_done_one' : 'cw_done', { n: list.length }));
      });
    }

    // ---------- Repeat ("every Monday for 6 weeks") ----------
    function repeatPicker(f) {
      const row = h('div', 'pl-dates pl-repeat');
      const rl = h('label'); const every = h('select');
      [['0', 'rp_none'], ['1', 'rp_week'], ['2', 'rp_2weeks'], ['4', 'rp_4weeks']].forEach(([v, k]) => { const o = h('option', '', t(k)); o.value = v; every.appendChild(o); });
      rl.append(h('span', '', t('rp_repeat')), every);
      const cl = h('label'); const count = h('input'); count.type = 'number'; count.min = 2; count.max = 52; count.value = 6; cl.append(h('span', '', t('rp_times')), count);
      cl.hidden = true; every.onchange = () => { cl.hidden = every.value === '0'; };
      row.append(rl, cl); f.appendChild(row);
      return { read: () => ({ every: Number(every.value) || 0, count: Math.max(2, Math.min(52, Math.round(Number(count.value) || 2))) }) };
    }
    // Adds the copies after the first booking; all of them share a series id
    function addRepeats(x, rp) {
      if (!rp.every) return 0;
      x.series = x.series || Production.newId();
      const len = dayDiff(x.start, x.end || x.start);
      for (let i = 1; i < rp.count; i++) {
        const s0 = addDays(x.start, 7 * rp.every * i);
        P().bookings.push({ ...x, id: Production.newId(), start: s0, end: addDays(s0, len) });
      }
      return rp.count - 1;
    }
    function seriesButton(acts, b, done) {
      const n = b && b.series ? P().bookings.filter((y) => y.series === b.series).length : 0;
      if (n < 2) return;
      const del = h('button', 'btn ghost small danger-text', t('rp_delete_all', { n })); del.type = 'button';
      del.onclick = () => { P().bookings = P().bookings.filter((y) => y.series !== b.series); changed(); buildAuto(); draw(); done(); };
      acts.appendChild(del);
    }

    // ---------- Booking dialog ----------
    function editBooking(b, person, from, to) {
      if ((b && b.gear) || (person && person.gear)) return gearBooking(b, b ? b.gear : person.gear, from, to);
      const isNew = !b;
      const pre = !b && filter ? filter : '';
      const x = b ? { ...b } : { id: Production.newId(), person: person || '', project: pre.startsWith('p:') ? pre.slice(2) : '', job: pre.startsWith('j:') ? pre.slice(2) : '', start: from || iso(new Date()), end: to || from || iso(new Date()), kind: 'edit', status: 'pencil', hours: '', note: '' };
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
      const two = h('div', 'pl-dates');
      const kl = h('label'); const kind = h('select'); TASKS.forEach((k) => { const o = h('option', '', t('bk_' + k)); o.value = k; kind.appendChild(o); }); kind.value = x.kind === 'off' ? 'off' : task(x.kind); kl.append(h('span', '', t('pl_task')), kind);
      const sl = h('label'); const stat = h('select'); STATUSES.forEach((k) => { const o = h('option', '', t('st_' + k)); o.value = k; stat.appendChild(o); }); stat.value = statusOf(x); sl.append(h('span', '', t('pl_status')), stat);
      two.append(kl, sl); f.appendChild(two);
      const dates = h('div', 'pl-dates');
      const s = h('input'); s.type = 'date'; s.value = x.start; const e = h('input'); e.type = 'date'; e.value = x.end || x.start;
      const ls = h('label'); ls.append(h('span', '', t('pl_start')), s); const le = h('label'); le.append(h('span', '', t('pl_end')), e);
      dates.append(ls, le); f.appendChild(dates);
      const hrs = lbl('pl_hours', h('input')); hrs.type = 'number'; hrs.min = 0.5; hrs.max = 24; hrs.step = 0.5; hrs.value = x.hours || ''; hrs.placeholder = t('pl_hours_hint');
      const note = lbl('pl_note', h('input')); note.value = x.note || ''; note.maxLength = 120;
      const rp = repeatPicker(f);
      const rq = !isNew && reqFor(b.id);
      if (rq) f.appendChild(h('p', 'note small', t('rq_last', { s: rq.status === 'pending' ? t('st_waiting') : t('st_' + rq.status) }) + (rq.note ? ` · “${rq.note}”` : '')));
      let close = null;
      const read = () => {
        let project = '', job = '';
        if (proj.value === 'new') {
          if (!jn.value.trim()) { jn.focus(); throw Object.assign(new Error(), { code: 'generic' }); }
          const j = { id: Production.newId(), name: jn.value.trim(), client: jc.value.trim(), color: '' };
          P().jobs.push(j); job = j.id; proj.value = 'j:' + j.id;
        } else if (proj.value.startsWith('p:')) project = proj.value.slice(2);
        else if (proj.value.startsWith('j:')) job = proj.value.slice(2);
        const st = stat.value;
        Object.assign(x, { person: who.value.trim(), project, job, kind: kind.value, status: st, statusAt: st !== statusOf(b || {}) ? Date.now() : (x.statusAt || 0), start: s.value || iso(new Date()), end: e.value && e.value >= s.value ? e.value : s.value, hours: num(hrs.value) || '', note: note.value });
      };
      const commit = () => {
        if (!who.value.trim()) throw Object.assign(new Error(), { code: 'generic' });
        read();
        const real = P().bookings.find((y) => y.id === x.id);
        if (!real) P().bookings.push(x); else Object.assign(real, x);
        const extra = addRepeats(real || x, rp.read());
        changed(); buildAuto(); draw();
        if (extra) Production.toast(t('rp_done', { n: extra + 1 }));
      };
      const acts = h('div', 'rq-actions');
      const ask = h('button', 'btn ghost small', '✓ ' + t('rq_ask')); ask.type = 'button';
      ask.onclick = () => {
        try { commit(); } catch (err) { return; }
        close();
        const p = people.get(resolve(x.person));
        const bar = personBars(p, '').find((y) => y.id === x.id);
        if (bar) requestDialog(x.person, bar);
      };
      acts.appendChild(ask);
      if (!isNew) {
        const del = h('button', 'btn ghost small danger-text', t('pl_delete_booking')); del.type = 'button';
        del.onclick = () => { P().bookings = P().bookings.filter((y) => y.id !== b.id); changed(); buildAuto(); draw(); if (close) close(); };
        acts.appendChild(del);
        seriesButton(acts, b, () => close && close());
      }
      f.appendChild(acts);
      close = App.dialog(t('pl_edit_booking'), f, t('save'), commit);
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
            // Crew costs of the job go into the new project's budget (Crew section)
            const lines = [];
            people.forEach((pp) => personBars(pp, '').filter((b) => b.job === j.id && b.kind !== 'off' && b.status !== 'declined').forEach((b) => {
              const days = billableDays(b, b.start, b.end), hrs = b.hours || pp.capacity;
              const dayRate = pp.unit === 'hour' ? pp.rate * hrs : pp.rate * (hrs / pp.capacity);
              lines.push({ id: Production.newId(), desc: `${pp.name} · ${t('bk_' + b.kind)}`, qty: days, unit: 'day', rate: dayRate ? Math.round(dayRate * 100) / 100 : '', actual: '' });
            }));
            const gearLines = {};
            gearList().forEach((g) => gearBars(g, '').filter((b) => b.job === j.id && b.status !== 'declined').forEach((b) => {
              const sec = GEAR_BUDGET[g.kind] || 'camera';
              (gearLines[sec] = gearLines[sec] || []).push({ id: Production.newId(), desc: g.name + ((b.hours || 1) > 1 ? ' ×' + b.hours : ''), qty: billableDays(b, b.start, b.end), unit: 'day', rate: rate(g.rate) ? rate(g.rate) * (b.hours || 1) : '', actual: '' });
            }));
            let budgetNote = '';
            if ((lines.length || Object.keys(gearLines).length) && window.Budget && Budget.template) {
              const bud = Budget.template();
              const crew = bud.sections.find((s) => s.key === 'crew'); if (crew) crew.lines = lines;
              Object.entries(gearLines).forEach(([k, ls]) => { const sec = bud.sections.find((s) => s.key === k); if (sec) sec.lines.push(...ls); });
              try { await Store.saveDoc(p.id, 'budget', bud, 0); budgetNote = ' ' + t('pl_job_budget'); } catch (e) { /* budget is optional */ }
            }
            P().bookings.forEach((b) => { if (b.job === j.id) { b.job = ''; b.project = String(p.id); } });
            (P().deadlines || []).forEach((x) => { if (x.target === 'j:' + j.id) x.target = 'p:' + p.id; });
            P().jobs = P().jobs.filter((y) => y.id !== j.id);
            if (close) close();
            projects = await Store.planner(); projects.forEach((q) => { q.docs = q.docs || {}; });
            buildAuto(); changed(); draw();
            Production.toast(t('pl_job_converted', { n: p.title }) + budgetNote);
          } catch (e) { if (e.code === 'pro_required') { if (close) close(); App.plansDialog(t('plan_limit')); } else Production.toast(Production.errText(e)); }
        };
        const del = h('button', 'btn ghost small danger-text', t('pl_job_delete')); del.type = 'button';
        del.onclick = () => { if (close) close(); App.dialog(t('pl_job_delete'), h('p', '', t('pl_job_delete_confirm', { n: j.name })), t('delete'), () => { P().bookings.forEach((b) => { if (b.job === j.id) b.job = ''; }); P().deadlines = (P().deadlines || []).filter((x) => x.target !== 'j:' + j.id); P().jobs = P().jobs.filter((y) => y.id !== j.id); changed(); buildAuto(); draw(); }, true); };
        // Deadlines of this job
        const dlBox = h('div', 'pl-dls');
        dlBox.appendChild(h('span', 'pl-dls-l', t('pl_deadlines')));
        (P().deadlines || []).filter((x) => x.target === 'j:' + j.id).sort((a, b) => a.date.localeCompare(b.date)).forEach((x) => {
          const chip = h('button', 'pl-dlchip'); chip.type = 'button'; chip.style.setProperty('--c', DL_COLOR[x.kind] || DL_COLOR.other);
          chip.textContent = `⚑ ${Production.fmtDay(x.date)} · ${x.label || t('dl_' + x.kind)}`;
          chip.onclick = () => { if (close) close(); deadlineDialog(x); };
          dlBox.appendChild(chip);
        });
        const addDl = h('button', 'btn ghost small', '+ ' + t('pl_deadline')); addDl.type = 'button';
        addDl.onclick = () => { if (close) close(); deadlineDialog(null, 'j:' + j.id); };
        dlBox.appendChild(addDl);
        f.appendChild(dlBox);
        const row = h('div', 'pl-jobact'); row.append(conv, del); f.append(row, h('p', 'muted small', t('pl_job_to_project_hint')));
      }
      close = App.dialog(t('pl_job'), f, t('save'), () => {
        if (!name.value.trim()) throw Object.assign(new Error(), { code: 'generic' });
        Object.assign(x, { name: name.value.trim(), client: client.value.trim(), color });
        if (isNew) P().jobs.push(x); else Object.assign(P().jobs.find((y) => y.id === j.id), x);
        changed(); buildAuto(); draw();
      });
    }

    // ---------- Team list (hours, rates, sharing, calendar links) ----------
    const calUrl = (tok) => `${location.origin}/api/cal/${tok}.ics`;
    function calDialog(m, onReset) {
      const f = h('div', 'form');
      f.appendChild(h('p', 'muted small', t('cal_hint', { n: m.name || m.email })));
      const inp = h('input'); inp.readOnly = true; inp.value = calUrl(m.calToken); inp.onclick = () => inp.select();
      f.appendChild(inp);
      const row = h('div', 'rq-actions');
      const copy = h('button', 'btn small', '🔗 ' + t('cal_copy')); copy.type = 'button';
      copy.onclick = async () => { try { await navigator.clipboard.writeText(inp.value); Production.toast(t('rq_copied')); } catch (e) { inp.select(); } };
      const apple = h('a', 'btn ghost small', '📅 ' + t('cal_apple')); apple.href = inp.value.replace(/^https?:/, 'webcal:');
      const reset = h('button', 'btn ghost small danger-text', t('cal_reset')); reset.type = 'button';
      reset.onclick = () => { m.calToken = randHex(); inp.value = calUrl(m.calToken); apple.href = inp.value.replace(/^https?:/, 'webcal:'); if (onReset) onReset(); };
      row.append(copy, apple, reset); f.appendChild(row);
      // Phone page with just their upcoming bookings (same private key as the calendar)
      f.appendChild(h('h3', 'cal-h', '📱 ' + t('ms_link')));
      f.appendChild(h('p', 'muted small', t('ms_link_hint', { n: m.name || m.email })));
      const myUrl = () => `${location.origin}/my.html?t=${m.calToken}`;
      const mi = h('input'); mi.readOnly = true; mi.value = myUrl(); mi.onclick = () => mi.select(); f.appendChild(mi);
      const row2 = h('div', 'rq-actions');
      const copy2 = h('button', 'btn small', '🔗 ' + t('cal_copy')); copy2.type = 'button';
      copy2.onclick = async () => { try { await navigator.clipboard.writeText(mi.value); Production.toast(t('rq_copied')); } catch (e) { mi.select(); } };
      const wa = h('a', 'btn ghost small', '💬 ' + t('rq_whatsapp')); wa.target = '_blank'; wa.rel = 'noopener';
      const waHref = () => { let n = String(m.phone || '').replace(/[^\d+]/g, ''); if (n.startsWith('0')) n = '27' + n.slice(1); return `https://wa.me/${n.replace('+', '')}?text=${encodeURIComponent(t('ms_wa_text', { n: String(m.name || '').split(' ')[0], o: (App.user && App.user.name) || 'Draaiboek', u: myUrl() }))}`; };
      wa.href = waHref();
      row2.append(copy2, wa); f.appendChild(row2);
      reset.addEventListener('click', () => { mi.value = myUrl(); wa.href = waHref(); });
      f.appendChild(h('p', 'note small', t('cal_save_first')));
      const close = App.dialog(t('cal_title', { n: m.name || m.email }), f, t('back'), () => {});
      close.el.querySelector('.modal-actions .btn.ghost').hidden = true;
    }
    function teamDialog() {
      const box = h('div', 'form');
      box.appendChild(h('p', 'muted small', t('pl_team_hint')));
      const list = h('div', 'pl-team');
      const draft = (P().team || []).map((m) => ({ ...m }));
      const drawTeam = () => {
        list.innerHTML = '';
        draft.forEach((m) => {
          const card = h('div', 'pl-tcard');
          const field = (k, label, type, ph, cls) => { const l = h('label', cls || ''); const i = h('input'); if (type) i.type = type; i.placeholder = ph || ''; i.value = m[k] || ''; i.oninput = () => { m[k] = i.value; }; l.append(h('span', '', label), i); return l; };
          const cap = field('capacity', t('pl_capacity'), 'number', String(DEFAULT_CAP), 'sm'); cap.querySelector('input').min = 1; cap.querySelector('input').max = 24;
          const rt = field('rate', t('pl_rate'), 'number', '0', 'sm'); rt.querySelector('input').min = 0;
          const ul = h('label', 'sm'); const us = h('select'); [['day', 'unit_day'], ['hour', 'unit_hour']].forEach(([v, k]) => { const o = h('option', '', t(k)); o.value = v; us.appendChild(o); }); us.value = m.unit === 'hour' ? 'hour' : 'day'; us.onchange = () => { m.unit = us.value; }; ul.append(h('span', '', t('ct_per')), us);
          const shl = h('label', 'chk'); const sh = h('input'); sh.type = 'checkbox'; sh.checked = !!m.share; sh.onchange = () => { m.share = sh.checked; }; shl.append(sh, h('span', '', t('pl_team_share')));
          const cal = h('button', 'btn ghost small', '📅 ' + t('cal_link')); cal.type = 'button';
          cal.onclick = () => { if (!m.calToken) m.calToken = randHex(); calDialog(m); };
          const x = h('button', 'icon', '✕'); x.type = 'button'; x.title = t('remove'); x.onclick = () => { draft.splice(draft.indexOf(m), 1); drawTeam(); };
          const top = h('div', 'pl-tline');
          top.append(field('name', t('ct_name'), null, ''), field('role', t('ct_role'), null, ''), field('tags', t('pl_tags'), null, t('pl_tags_ph')), field('email', t('ct_email'), 'email', 'name@example.co.za'), field('phone', t('pl_phone'), 'tel', '082 123 4567'));
          const bottom = h('div', 'pl-tline');
          bottom.append(cap, rt, ul, shl, cal, x);
          // Working days: leave all off when they can work any day
          const wd = h('div', 'pl-wd'); wd.appendChild(h('span', 'pl-wd-l', t('pl_workdays')));
          const ref = parse('2026-01-05'); // a Monday
          for (let i = 1; i <= 7; i++) {
            const dd = new Date(ref); dd.setDate(ref.getDate() + i - 1);
            const btn = h('button', 'pl-wdb' + ((m.days || []).includes(i) ? ' on' : ''), dd.toLocaleDateString(loc(), { weekday: 'short' }).replace('.', ''));
            btn.type = 'button';
            btn.onclick = () => { m.days = (m.days || []).includes(i) ? m.days.filter((v) => v !== i) : [...(m.days || []), i].sort(); btn.classList.toggle('on'); hint.textContent = (m.days || []).length ? '' : t('pl_workdays_any'); };
            wd.appendChild(btn);
          }
          const hint = h('small', 'muted', (m.days || []).length ? '' : t('pl_workdays_any')); wd.appendChild(hint);
          card.append(top, bottom, wd);
          list.appendChild(card);
        });
        const add = h('button', 'btn ghost small', '+ ' + t('pl_team_add')); add.type = 'button';
        add.onclick = () => { draft.push({ id: Production.newId(), name: '', role: '', email: '', phone: '', capacity: '', rate: '', unit: 'day', share: false }); drawTeam(); const cards = list.querySelectorAll('.pl-tcard'); cards[cards.length - 1].querySelector('input').focus(); };
        // Quick add: people from your projects' Cast & crew who aren't on the team yet
        const extra = [...people.values()].filter((p) => !p.team && p.kinds.size && !draft.some((m) => keyOf(m.name, m.email) === p.key));
        const tools = h('div', 'rq-actions'); tools.appendChild(add);
        if (extra.length) {
          const pick = h('select'); pick.appendChild(h('option', '', '+ ' + t('ct_crew') + ' / ' + t('ct_cast') + '…')).value = '';
          extra.forEach((p) => { const o = h('option', '', p.name + ([...p.roles][0] ? ' · ' + [...p.roles][0] : '')); o.value = p.key; pick.appendChild(o); });
          pick.onchange = () => { const p = people.get(pick.value); if (p) { draft.push({ id: Production.newId(), name: p.name, role: [...p.roles][0] || '', email: p.email || '', phone: p.phone || '', capacity: '', rate: p.rate ? Math.round(p.rate) : '', unit: 'day', share: false }); drawTeam(); } };
          tools.appendChild(pick);
        }
        list.appendChild(tools);
      };
      drawTeam();
      box.appendChild(list);
      const close = App.dialog(t('pl_team_title'), box, t('save'), () => {
        P().team = draft.filter((m) => (m.name || '').trim() || (m.email || '').trim()).map((m) => ({ id: m.id || Production.newId(), name: (m.name || '').trim(), role: (m.role || '').trim(), tags: String(m.tags || '').split(',').map((x) => x.trim()).filter(Boolean).join(', ').slice(0, 200), email: (m.email || '').trim(), phone: (m.phone || '').trim(), capacity: num(m.capacity) || '', rate: rate(m.rate) || '', unit: m.unit === 'hour' ? 'hour' : 'day', share: !!m.share, calToken: m.calToken || undefined, days: Array.isArray(m.days) && m.days.length && m.days.length < 7 ? m.days.filter((v) => v >= 1 && v <= 7) : undefined }));
        changed(); buildAuto(); draw();
      });
      close.el.classList.add('wide');
    }

    // ---------- Reports: costs (who do I owe what), hours per person, hours per job; PDF and Excel ----------
    function monthLines(from, to) {
      const out = [];
      const everyone = [...[...people.values()].sort((x, y) => x.name.localeCompare(y.name)), ...gearList().map(gearAsPerson).sort((x, y) => x.name.localeCompare(y.name))];
      everyone.forEach((p) => {
        (p.isGear ? gearBars(p.gear, '') : personBars(p, '')).forEach((b) => {
          if (b.kind === 'off' || b.status === 'declined' || b.end < from || b.start > to) return;
          const days = billableDays(b, from, to); if (!days) return;
          out.push({ p, who: p.name, isGear: !!p.isGear, job: b.label || t('pl_no_project'),
            task: p.isGear ? t('gk_' + (p.gear.kind || 'other')) + ((b.hours || 1) > 1 ? ' ×' + b.hours : '') : b.auto ? t('bk_shoot') : t('bk_' + b.kind),
            days, hours: p.isGear ? 0 : (b.hours || p.capacity) * days, amount: costOf(b, p, from, to), confirmed: b.status === 'confirmed' });
        });
      });
      return out;
    }
    const r1 = (v) => Math.round(v * 10) / 10;
    function reportDialog() {
      let month = iso(new Date()).slice(0, 7), tab = 'costs';
      const box = h('div', 'cr');
      const nav = h('div', 'cr-nav');
      const prev = h('button', 'icon', '‹'); const next = h('button', 'icon', '›'); const label = h('b');
      nav.append(prev, label, next);
      const tabs = h('div', 'seg cr-tabs');
      [['costs', 'rp_costs'], ['person', 'rp_person'], ['job', 'rp_job']].forEach(([k, l]) => { const b = h('button', '', t(l)); b.type = 'button'; b.dataset.k = k; b.onclick = () => { tab = k; build(); }; tabs.appendChild(b); });
      const content = h('div');
      const hint = h('p', 'muted small');
      box.append(nav, tabs, content, hint);
      let lines = [], from = '', to = '';
      const range = () => { from = month + '-01'; const d = parse(from); d.setMonth(d.getMonth() + 1); d.setDate(0); to = iso(d); };
      const table = (heads, numeric) => { const tbl = h('table', 'cr-t'); const hr = h('tr'); heads.forEach((k, i) => hr.appendChild(h('th', numeric.includes(i) ? 'n' : '', k))); tbl.appendChild(hr); return tbl; };
      const tr = (cells, cls, numeric) => { const r = h('tr', cls || ''); cells.forEach((c, i) => r.appendChild(c instanceof Node ? (() => { const td = h('td', numeric.includes(i) ? 'n' : ''); td.appendChild(c); return td; })() : h('td', numeric.includes(i) ? 'n' : '', c))); return r; };
      // Groups lines by a key, keeping first-seen order
      const groupBy = (list, key) => { const m = new Map(); list.forEach((l) => { const k = key(l); if (!m.has(k)) m.set(k, []); m.get(k).push(l); }); return m; };
      const sumOf = (list, f) => list.reduce((x, l) => x + l[f], 0);

      const build = () => {
        range();
        label.textContent = parse(from).toLocaleDateString(loc(), { month: 'long', year: 'numeric' });
        tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.k === tab));
        lines = monthLines(from, to);
        content.innerHTML = '';
        hint.textContent = tab === 'costs' ? t('cr_hint') : t('rp_hours_hint');
        if (!lines.length) { content.appendChild(h('p', 'muted pad', t('cr_none'))); return; }
        if (tab === 'costs') {
          const priced = lines.filter((l) => l.p.rate);
          if (!priced.length) { content.appendChild(h('p', 'muted pad', t('cr_none'))); return; }
          const N = [2, 3, 4, 5];
          const tbl = table([t('cr_person'), t('cr_job'), t('cr_days'), t('cr_hours'), t('cr_amount'), t('cr_paid')], N);
          let owed = 0, pencil = 0, gearHead = false;
          groupBy(priced, (l) => l.p.key).forEach((ls) => {
            const p = ls[0].p;
            if (p.isGear && !gearHead) { gearHead = true; const gh = h('tr', 'cr-group'); const td0 = h('td', '', t('pl_gear_group')); td0.colSpan = 6; gh.appendChild(td0); tbl.appendChild(gh); }
            ls.forEach((l, i) => {
              let paid = '';
              if (!i) { paid = h('input'); paid.type = 'checkbox'; const key = month + '|' + p.key; paid.checked = !!(P().paid || {})[key]; paid.onchange = () => { P().paid = P().paid || {}; if (paid.checked) P().paid[key] = true; else delete P().paid[key]; saver.changed(); }; }
              const row = tr([i ? '' : p.name, `${l.job} · ${l.task}${l.confirmed ? '' : ' (' + t('st_pencil') + ')'}`, String(l.days), l.isGear ? '' : String(r1(l.hours)), money(l.amount), paid], l.confirmed ? '' : 'pencil', N);
              if (!i) row.firstChild.className = 'cr-name';
              tbl.appendChild(row);
              if (l.confirmed) owed += l.amount; else pencil += l.amount;
            });
            tbl.appendChild(tr(['', t('cr_total'), '', '', money(sumOf(ls, 'amount')), ''], 'cr-sub', N));
          });
          content.appendChild(tbl);
          const sum = h('div', 'cr-sum'); sum.append(h('div', '', `${t('cr_owed')}: `), h('b', '', money(owed)), h('div', 'muted', `${t('cr_pencilled')}: ${money(pencil)}`)); content.appendChild(sum);
        } else if (tab === 'person') {
          const N = [2, 3, 4];
          const tbl = table([t('cr_person'), t('cr_job'), t('cr_days'), t('cr_hours'), t('cr_amount')], N);
          const crew = lines.filter((l) => !l.isGear);
          groupBy(crew, (l) => l.p.key).forEach((ls) => {
            let firstJob = true;
            groupBy(ls, (l) => l.job).forEach((js, job) => tbl.appendChild(tr([firstJob ? (firstJob = false, ls[0].who) : '', job, String(sumOf(js, 'days')), String(r1(sumOf(js, 'hours'))), ls[0].p.rate ? money(sumOf(js, 'amount')) : '—'], '', N)));
            tbl.appendChild(tr(['', t('cr_total'), String(sumOf(ls, 'days')), String(r1(sumOf(ls, 'hours'))), ls[0].p.rate ? money(sumOf(ls, 'amount')) : '—'], 'cr-sub', N));
          });
          content.appendChild(tbl);
          const sum = h('div', 'cr-sum'); sum.append(h('div', '', `${t('rp_total_hours')}: `), h('b', '', String(r1(sumOf(crew, 'hours'))))); content.appendChild(sum);
        } else {
          const N = [2, 3, 4];
          const tbl = table([t('cr_job'), t('rp_who'), t('cr_days'), t('cr_hours'), t('cr_amount')], N);
          groupBy(lines, (l) => l.job).forEach((ls, job) => {
            let firstRow = true;
            groupBy(ls, (l) => l.p.key).forEach((ws) => {
              tbl.appendChild(tr([firstRow ? job : '', ws[0].who + (ws[0].isGear ? ' (' + t('pl_gear') + ')' : ''), String(sumOf(ws, 'days')), ws[0].isGear ? '' : String(r1(sumOf(ws, 'hours'))), ws[0].p.rate ? money(sumOf(ws, 'amount')) : '—'], '', N));
              firstRow = false;
            });
            tbl.appendChild(tr(['', t('cr_total'), '', String(r1(sumOf(ls, 'hours'))), ls.some((l) => l.p.rate) ? money(sumOf(ls, 'amount')) : '—'], 'cr-sub', N));
          });
          content.appendChild(tbl);
        }
      };
      prev.onclick = () => { const d = parse(month + '-01'); d.setMonth(d.getMonth() - 1); month = iso(d).slice(0, 7); build(); };
      next.onclick = () => { const d = parse(month + '-01'); d.setMonth(d.getMonth() + 1); month = iso(d).slice(0, 7); build(); };
      build();
      const acts = h('div', 'rq-actions');
      const pr = h('button', 'btn ghost small', '📄 ' + t('rp_pdf')); pr.type = 'button';
      pr.onclick = () => {
        const root = h('div', 'crp');
        root.appendChild(h('h1', '', `${t(tab === 'costs' ? 'rp_costs' : tab === 'person' ? 'rp_person' : 'rp_job')} · ${label.textContent}`));
        const copy = content.cloneNode(true); copy.querySelectorAll('input[type=checkbox]').forEach((c, i) => { const real = content.querySelectorAll('input[type=checkbox]')[i]; c.replaceWith(document.createTextNode(real && real.checked ? '✓' : '')); });
        root.appendChild(copy);
        Production.printNode(root, '@page { size: A4; margin: 14mm; }', `Draaiboek ${month}`);
      };
      const xl = h('button', 'btn ghost small', '📊 ' + t('rp_excel')); xl.type = 'button';
      xl.onclick = () => {
        range();
        const all = monthLines(from, to);
        const paidOf = (k) => ((P().paid || {})[month + '|' + k] ? '✓' : '');
        const costRows = [[t('cr_person'), t('cr_job'), t('pl_task'), t('pl_status'), t('cr_days'), t('cr_hours'), t('cr_amount'), t('cr_paid')]];
        all.filter((l) => l.p.rate).forEach((l) => costRows.push([l.who, l.job, l.task, l.confirmed ? t('st_confirmed') : t('st_pencil'), l.days, l.isGear ? '' : r1(l.hours), l.amount, paidOf(l.p.key)]));
        const pr0 = all.filter((l) => l.p.rate);
        costRows.push([t('cr_owed'), '', '', '', '', '', sumOf(pr0.filter((l) => l.confirmed), 'amount'), ''], [t('cr_pencilled'), '', '', '', '', '', sumOf(pr0.filter((l) => !l.confirmed), 'amount'), '']);
        const personRows = [[t('cr_person'), t('cr_job'), t('cr_days'), t('cr_hours'), t('cr_amount')]], pBold = [];
        groupBy(all.filter((l) => !l.isGear), (l) => l.p.key).forEach((ls) => {
          groupBy(ls, (l) => l.job).forEach((js, job) => personRows.push([ls[0].who, job, sumOf(js, 'days'), r1(sumOf(js, 'hours')), ls[0].p.rate ? sumOf(js, 'amount') : '']));
          pBold.push(personRows.length); personRows.push([ls[0].who + ' · ' + t('cr_total'), '', sumOf(ls, 'days'), r1(sumOf(ls, 'hours')), ls[0].p.rate ? sumOf(ls, 'amount') : '']);
        });
        const jobRows = [[t('cr_job'), t('rp_who'), t('cr_days'), t('cr_hours'), t('cr_amount')]], jBold = [];
        groupBy(all, (l) => l.job).forEach((ls, job) => {
          groupBy(ls, (l) => l.p.key).forEach((ws) => jobRows.push([job, ws[0].who + (ws[0].isGear ? ' (' + t('pl_gear') + ')' : ''), sumOf(ws, 'days'), ws[0].isGear ? '' : r1(sumOf(ws, 'hours')), ws[0].p.rate ? sumOf(ws, 'amount') : '']));
          jBold.push(jobRows.length); jobRows.push([job + ' · ' + t('cr_total'), '', '', r1(sumOf(ls, 'hours')), ls.some((l) => l.p.rate) ? sumOf(ls, 'amount') : '']);
        });
        Xlsx.download(`draaiboek-${month}.xlsx`, [
          { name: t('rp_costs'), rows: costRows, widths: [24, 32, 16, 12, 8, 8, 14, 7], money: [6], bold: [costRows.length - 2, costRows.length - 1] },
          { name: t('rp_person'), rows: personRows, widths: [28, 34, 8, 8, 14], money: [4], bold: pBold },
          { name: t('rp_job'), rows: jobRows, widths: [34, 28, 8, 8, 14], money: [4], bold: jBold },
        ]);
      };
      acts.append(pr, xl); box.appendChild(acts);
      const close = App.dialog(t('pl_reports'), box, t('back'), () => {});
      close.el.classList.add('wide');
      close.el.querySelector('.modal-actions .btn.ghost').hidden = true;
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
    pane.querySelector('.fl-gear').onclick = gearDialog;
    pane.querySelector('.fl-dl').onclick = () => deadlineDialog(null);
    pane.querySelector('.fl-report').onclick = reportDialog;
    pane.querySelector('.fl-costs').onclick = () => { setView('showCosts', !P().showCosts); draw(); };
    pane.querySelectorAll('.fl-zoom button').forEach((b) => { b.onclick = () => { setView('zoom', b.dataset.z); scrollLeft = null; draw(); }; });
    pane.querySelectorAll('.fl-view button').forEach((b) => { b.onclick = () => { setView('view', b.dataset.v); draw(); }; });
    projSel.onchange = () => { filter = projSel.value; draw(); };
    pane.querySelectorAll('.fl-mine button').forEach((b) => { b.onclick = () => { localView.mine = b.dataset.m === '1'; draw(); }; });
    pane.querySelector('.fl-free').onclick = () => freeDialog();
    pane.querySelector('.fl-copy').onclick = () => copyWeekDialog();

    let poll = null;
    (async () => {
      body.appendChild(h('p', 'muted pad', t('loading')));
      try {
        if (shared) {
          sharedData = await Store.sharedPlanner(shared);
        } else {
          [projects] = await Promise.all([Store.planner(), saver.load(() => ({ bookings: [], jobs: [], team: [], gear: [], deadlines: [], paid: {}, zoom: 'days', view: 'people', snapshot: null }))]);
          ['bookings', 'jobs', 'team', 'gear', 'deadlines'].forEach((k) => { if (!Array.isArray(P()[k])) P()[k] = []; });
          if (!P().paid || typeof P().paid !== 'object') P().paid = {};
          projects.forEach((p) => { p.docs = p.docs || {}; });
        }
      } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error pad', Production.errText(e))); return; }
      buildAuto();
      if (saver) {
        const touched = await loadRequests();
        // Refresh what the team and their calendars see (schedules may have changed since last time)
        const before = JSON.stringify((P().snapshot || {}).rows || null);
        publish();
        if (touched || JSON.stringify((P().snapshot || {}).rows || null) !== before) saver.changed();
        // Check for crew answers every minute while the planner is open
        poll = setInterval(async () => { if (await loadRequests()) { publish(); saver.changed(); } draw(); }, 60000);
      }
      draw();
    })();
    return { relabel() { I18N.apply(pane); if (saver ? saver.data : sharedData) draw(); }, flush: () => (saver ? saver.flush() : Promise.resolve()), destroy() { clearInterval(poll); if (saver) saver.flush(); } };
  }
  window.Planner = { mount, holidays };
})();
