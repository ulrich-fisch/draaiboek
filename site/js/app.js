// Draaiboek: app shell. Sign-in, project dashboard, project workspace with its modules.
// Pages are addressed with the part after # so the app is one page: #/  #/p/12/script  #/planner
(function () {
  const t = (k, v) => I18N.t(k, v);
  const h = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const view = document.getElementById('view');
  const KINDS = ['feature', 'short', 'episode', 'music_video', 'commercial', 'documentary', 'other'];
  const MODULES = [
    { group: 'group_write', items: [['script', '✎'], ['beats', '▤']] },
    { group: 'group_plan', items: [['breakdown', '◧'], ['shots', '▦'], ['storyboard', '▣']] },
    { group: 'group_shoot', items: [['schedule', '☰'], ['callsheets', '✉']] },
    { group: 'group_manage', items: [['budget', 'R'], ['contacts', '☺'], ['media', '🗂']] },
    { group: 'group_post', items: [['post', '🎞'], ['postplan', '▥']] },
  ];
  const BUILT = { script: () => ScriptEditor, beats: () => BeatBoard, breakdown: () => Breakdown, shots: () => ShotList, storyboard: () => Storyboard, schedule: () => Schedule, callsheets: () => CallSheets, budget: () => Budget, contacts: () => Contacts, post: () => Post, postplan: () => PostPlan, media: () => MediaPool };
  // Company team logins: what each role may do in the owner's workspace (same table as the server's ROLE_DOCS). 'w' change, 'r' look, '' hidden.
  const ROLE_DOCS = {
    producer: { planner: 'w', books: 'w', people: 'w', company: 'w', pipeline: 'w', contracts: 'w', locations: 'w', expenses: 'w', ptemplates: 'w' },
    coordinator: { planner: 'w', people: 'w', locations: 'w', contracts: 'w', ptemplates: 'w', company: 'r' },
    bookkeeper: { books: 'w', expenses: 'w', company: 'w', people: 'w', planner: 'r', pipeline: 'r', ptemplates: 'r' },
  };
  const ROUTE_DOC = { '#/planner': 'planner', '#/gear': 'planner', '#/locations': 'locations', '#/pipeline': 'pipeline', '#/invoices': 'books', '#/money': 'expenses', '#/contracts': 'contracts', '#/people': 'people', '#/company': 'company' };
  const access = (kind) => (!user || !user.ws ? 'w' : (ROLE_DOCS[user.ws.role] || {})[kind] || '');
  const roleAccess = (hash) => (ROUTE_DOC[hash] ? access(ROUTE_DOC[hash]) : hash === '#/admin' && user && user.ws ? '' : 'w');
  // Role first (hidden / look / change), then the plan: a tool the plan doesn't include opens look only
  const routeAccess = (hash) => { const a = roleAccess(hash); return a === 'w' && ROUTE_DOC[hash] && !planHas(ROUTE_DOC[hash]) ? 'r' : a; };
  const planLockedRoute = (hash) => !!ROUTE_DOC[hash] && roleAccess(hash) !== '' && !planHas(ROUTE_DOC[hash]);
  let user = null;
  let currentProject = null;
  let current = null; // mounted module (has destroy/relabel)

  const errText = (e) => { const k = 'err_' + (e && e.code); const s = t(k); return s === k ? t('err_generic') : s; };

  // ---------- Small UI helpers ----------
  function dialog(title, body, okLabel, onOk, danger) {
    const back = h('div', 'modal-back');
    const box = h('div', 'modal');
    box.append(h('h2', '', title), body);
    const err = h('p', 'error'); err.hidden = true; box.appendChild(err);
    const row = h('div', 'modal-actions');
    const cancel = h('button', 'btn ghost', t('cancel'));
    const ok = h('button', 'btn' + (danger ? ' danger' : ''), okLabel);
    row.append(cancel, ok); box.appendChild(row);
    back.appendChild(box); document.body.appendChild(back);
    const close = () => { back.remove(); document.removeEventListener('keydown', key); };
    const key = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', key);
    cancel.onclick = close;
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
    ok.onclick = async () => {
      ok.disabled = true;
      try { await onOk(); close(); } catch (e) { err.textContent = errText(e); err.hidden = false; ok.disabled = false; }
    };
    const first = box.querySelector('input, textarea, select'); if (first) setTimeout(() => first.focus(), 30);
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') ok.click(); });
    close.el = box;
    return close;
  }

  function langSwitch() {
    const w = h('div', 'lang');
    ['en', 'af'].forEach((l) => {
      const b = h('button', I18N.lang === l ? 'on' : '', l.toUpperCase());
      b.onclick = () => { I18N.setLang(l); Store.setLang(l); const sb = document.querySelector('.stage-banner'); if (sb) sb.textContent = t('stage_banner'); route(true); };
      w.appendChild(b);
    });
    return w;
  }

  function topbar(crumbs) {
    if (user && user.stage === 'dev' && !document.querySelector('.stage-banner')) document.body.prepend(h('div', 'stage-banner', t('stage_banner')));
    const bar = h('header', 'topbar');
    const brand = h('a', 'brand'); brand.href = '#/';
    brand.innerHTML = '<img src="favicon.svg" alt="" width="28" height="28"><span>Draaiboek</span>';
    bar.appendChild(brand);
    const c = h('div', 'crumbs');
    (crumbs || []).forEach((x) => { c.append(h('span', 'sep', '/')); if (x.href) { const a = h('a', '', x.text); a.href = x.href; c.append(a); } else c.append(h('span', 'here', x.text)); });
    bar.appendChild(c);
    const right = h('div', 'top-right');
    if (user && !user.local && (user.workspaces || []).length) right.appendChild(workspaceSwitch());
    if (user && !user.local) right.appendChild(Activity.bell());
    right.append(Theme.button(), langSwitch());
    if (user) {
      const wrap = h('div', 'menu-wrap');
      const btn = h('button', 'avatar', (user.name || '?').slice(0, 1).toUpperCase());
      btn.title = user.name;
      const m = h('div', 'menu right'); m.hidden = true;
      const mh = h('div', 'menu-head', user.name + (user.email ? ' · ' + user.email : ''));
      if (user.admin) mh.appendChild(h('span', 'owner-tag', t('ad_owner')));
      m.append(mh);
      if (user.admin) { const ad = h('a', 'menu-link', '⚙ ' + t('ad_title')); ad.href = '#/admin'; m.appendChild(ad); }
      if (!user.local) {
        const pl = h('button', 'menu-plan');
        pl.append(h('span', '', t('plan') + ': '), h('b', user.plan === 'free' ? '' : 'pro', user.plan === 'trial' ? `${t('plan_trial_name')} · ${t('plan_trial_days', { n: user.trial_days_left })}` : planLabel(user.plan) + (user.plan === 'studio' && user.seats ? ` (+${user.seats})` : '')));
        if (user.plan !== 'studio' && user.plan !== 'broadcaster') pl.append(h('span', 'up', ' · ' + t('upgrade')));
        else pl.append(h('span', 'up', ' · ' + t('pn_see')));
        pl.onclick = () => plansDialog();
        m.appendChild(pl);
      }
      const ex = h('button', '', t('export_data'));
      ex.onclick = async () => { const d = await Store.exportAll(); const a = h('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })); a.download = 'draaiboek-data.json'; a.click(); };
      m.appendChild(ex);
      if (!user.local) {
        const out = h('button', '', t('sign_out'));
        out.onclick = async () => { try { await Store.logout(); } catch (e) { /* ignore */ } user = null; location.hash = '#/'; route(); };
        m.appendChild(out);
        const pv = h('a', 'menu-link', t('privacy')); pv.href = 'privacy.html'; m.appendChild(pv);
        const del = h('button', 'danger-text', t('delete_account'));
        del.onclick = () => {
          const f = h('div', 'form'); f.appendChild(h('p', '', t('delete_account_body')));
          const pw = h('input'); pw.type = 'password'; pw.autocomplete = 'current-password'; pw.placeholder = t('password'); f.appendChild(pw);
          dialog(t('delete_account'), f, t('delete'), async () => { await Store.deleteAccount(pw.value); user = null; location.hash = '#/'; route(); }, true);
        };
        m.appendChild(del);
      }
      btn.onclick = (e) => { e.stopPropagation(); m.hidden = !m.hidden; };
      document.addEventListener('click', () => { m.hidden = true; });
      wrap.append(btn, m); right.appendChild(wrap);
    }
    bar.appendChild(right);
    return bar;
  }

  // ---------- Workspace switcher (team logins): your own account or a company team you belong to ----------
  function workspaceSwitch() {
    const wrap = h('div', 'menu-wrap');
    const cur = user.ws;
    const b = h('button', 'ws-switch' + (cur ? ' in-ws' : '')); b.type = 'button';
    b.append(h('span', 'ws-ic', cur ? '🏢' : '👤'), h('span', 'ws-name', cur ? cur.name : t('tm_own')), cur ? h('small', '', t('tr_' + cur.role)) : '', h('span', 'ws-caret', '▾'));
    b.title = t('tm_switch');
    const m = h('div', 'menu right ws-menu'); m.hidden = true;
    m.appendChild(h('div', 'menu-head', t('tm_switch')));
    const opt = (id, icon, name, sub) => {
      const o = h('button', 'ws-opt' + ((Store.workspace || 0) === id ? ' on' : '')); o.type = 'button';
      const tx = h('span'); tx.append(h('b', '', name)); if (sub) tx.append(h('small', '', sub));
      o.append(h('span', 'ws-ic', icon), tx);
      o.onclick = () => { if ((Store.workspace || 0) === id) { m.hidden = true; return; } Store.setWorkspace(id); location.hash = '#/'; location.reload(); };
      return o;
    };
    m.appendChild(opt(0, '👤', t('tm_own'), user.name || user.email));
    user.workspaces.forEach((w) => m.appendChild(opt(w.owner, '🏢', w.name, t('tm_as', { r: t('tr_' + w.role) }))));
    if (cur) {
      const lv = h('button', 'danger-text small'); lv.type = 'button'; lv.textContent = t('tm_leave', { n: cur.name });
      lv.onclick = () => { m.hidden = true; dialog(t('tm_leave', { n: cur.name }), h('p', '', t('tm_leave_q', { n: cur.name })), t('tm_leave_btn'), async () => { await Store.leaveTeam(cur.owner); Store.setWorkspace(0); location.hash = '#/'; location.reload(); }, true); };
      m.appendChild(lv);
    }
    b.onclick = (e) => { e.stopPropagation(); document.querySelectorAll('.menu').forEach((x) => { if (x !== m) x.hidden = true; }); m.hidden = !m.hidden; };
    document.addEventListener('click', () => { m.hidden = true; });
    wrap.append(b, m);
    return wrap;
  }

  // ---------- Plans (Free / Pro through PayFast) ----------
  // ---------- Plans: Free, Solo, Studio (+ extra team logins), Broadcaster. Prices come from the server (/api/me prices). ----------
  // Currency: rand for South Africa, dollars elsewhere (switchable). PayFast always charges rand; dollar buyers pay the fixed rand amount.
  function currency() {
    try { const c = localStorage.getItem('draaiboek_cur'); if (c === 'zar' || c === 'usd') return c; } catch (e) { /* storage off */ }
    let tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* old browser */ }
    return I18N.lang === 'af' || /Johannesburg|Maseru|Mbabane|Windhoek|Gaborone/.test(tz) || /-ZA$/i.test(navigator.language || '') ? 'zar' : 'usd';
  }
  const fmtMoney = (n, cur) => (cur === 'usd' ? '$' + n : 'R' + Number(n).toLocaleString('en-ZA').replace(/,/g, ' '));
  const PLAN_ORDER = ['free', 'solo', 'studio', 'broadcaster'];
  function planLabel(p) { return t('pn_name_' + (p === 'pro' ? 'studio' : p)); }
  function plansDialog(reason, focus) {
    const P = user.prices || {};
    if (!P.solo) { const c0 = dialog(t('plan_title'), h('p', 'muted', t('plan_soon')), t('back'), () => {}); return c0; }
    const st = { cur: currency(), period: 'monthly', seats: Math.max(0, user.seats || 0) };
    const box = h('div', 'plans');
    if (reason) box.appendChild(h('p', 'note', reason));
    if (user.plan === 'trial') box.appendChild(h('p', 'note trial-note', t('plan_trial_left', { n: user.trial_days_left })));
    const bar = h('div', 'plan-bar');
    const seg = (opts, get, set) => { const g = h('div', 'seg'); opts.forEach(([v, label]) => { const b = h('button', get() === v ? 'on' : '', label); b.type = 'button'; b.onclick = () => { set(v); draw(); }; g.appendChild(b); }); return g; };
    const grid = h('div', 'plan-grid4');
    const foot = h('div', 'plan-foot');
    box.append(bar, grid, foot);
    const current = user.plan; // free | trial | solo | studio | broadcaster
    const priceOf = (plan, seats = 0) => { const x = P[plan]; if (!x) return null; return x[st.cur][st.period] + (plan === 'studio' ? seats * P.seat[st.cur][st.period] : 0); };
    const randFor = (plan, seats = 0) => { const side = st.cur === 'usd' ? 'usdZar' : 'zar'; return P[plan][side][st.period] + (plan === 'studio' ? seats * P.seat[side][st.period] : 0); };
    async function buy(plan, btn) {
      btn.disabled = true;
      try {
        const r = await Store.checkout({ plan, period: st.period, cur: st.cur, seats: plan === 'studio' ? st.seats : 0 });
        // Send the browser to PayFast with the signed form the server prepared
        const f = h('form'); f.method = 'POST'; f.action = r.action;
        Object.entries(r.fields).forEach(([n, v]) => { const i = h('input'); i.type = 'hidden'; i.name = n; i.value = v; f.appendChild(i); });
        document.body.appendChild(f); f.submit();
      } catch (e) { Production.toast(errText(e)); btn.disabled = false; }
    }
    function card(plan) {
      const isCur = current === plan || (current === 'trial' && plan === 'studio');
      const c = h('div', 'plan-card' + (isCur ? ' current' : '') + (plan === 'studio' ? ' best' : '') + (focus === plan ? ' focus' : ''));
      c.appendChild(h('h3', '', planLabel(plan)));
      if (isCur) c.appendChild(h('span', 'plan-tag', current === 'trial' ? t('plan_trial_name') : t('plan_current')));
      else if (plan === 'studio') c.appendChild(h('span', 'plan-tag alt', t('pn_popular')));
      c.appendChild(h('p', 'muted small plan-for', t('pn_for_' + plan)));
      const price = h('div', 'plan-price');
      if (plan === 'free') price.append(h('b', '', fmtMoney(0, st.cur)));
      else if (plan === 'broadcaster') price.append(h('b', 'small-b', t('pn_quote')));
      else { const n = priceOf(plan, st.seats); price.append(h('b', '', fmtMoney(n, st.cur)), h('span', 'muted', ' / ' + t(st.period === 'monthly' ? 'pn_month' : 'pn_year'))); }
      c.appendChild(price);
      if (plan === 'studio') { // extra team logins
        const sr = h('div', 'plan-seats');
        const minus = h('button', 'icon', '−'), plus = h('button', 'icon', '+'); minus.type = plus.type = 'button';
        const lab = h('span', '', t('pn_logins', { n: 3 + st.seats }));
        minus.onclick = () => { st.seats = Math.max(0, st.seats - 1); draw(); };
        plus.onclick = () => { st.seats = Math.min(user.max_seats || 22, st.seats + 1); draw(); };
        sr.append(minus, lab, plus);
        c.append(sr, h('small', 'muted', t('pn_seat_price', { p: fmtMoney(P.seat[st.cur][st.period], st.cur), per: t(st.period === 'monthly' ? 'pn_month' : 'pn_year') })));
      }
      const ul = h('ul'); t('pn_list_' + plan).split('|').forEach((x) => ul.appendChild(h('li', '', x))); c.appendChild(ul);
      const act = h('div', 'plan-buy');
      if (plan === 'broadcaster') {
        const a = h('a', 'btn ghost', t('pn_talk')); a.href = `mailto:${user.contact || ''}?subject=${encodeURIComponent('Draaiboek Broadcaster')}`; act.appendChild(a);
      } else if (plan === 'free') {
        if (user.paid && user.plan_period !== 'gift') {
          const cn = h('button', 'btn ghost small danger-text', t('plan_cancel'));
          cn.onclick = () => dialog(t('plan_cancel'), h('p', '', t('plan_cancel_confirm')), t('plan_cancel'), async () => { await Store.cancelPlan(); user = await Store.start(); Production.toast(t('plan_cancelled')); route(); }, true);
          act.appendChild(cn);
        }
      } else if (user.plan === 'broadcaster' && !user.paid) {
        // owner account: nothing to buy
      } else if (user.paid && user.plan_period === 'gift') {
        if (isCur) act.appendChild(h('small', 'muted', t('plan_gift')));
      } else {
        const same = user.paid && user.plan === plan && (plan !== 'studio' || st.seats === (user.seats || 0)) && String(user.plan_period || '').includes('_' + st.period + '_');
        if (same) act.appendChild(h('small', 'muted', t('plan_current')));
        else {
          const label = user.paid && PLAN_ORDER.indexOf(plan) < PLAN_ORDER.indexOf(user.plan) ? 'pn_switch' : user.paid && plan === user.plan ? 'pn_update' : 'pn_choose';
          const b = h('button', 'btn' + (plan === 'studio' ? '' : ' ghost'), t(label, { p: planLabel(plan) }));
          b.disabled = !user.payments; b.onclick = () => buy(plan, b);
          act.appendChild(b);
          if (st.cur === 'usd') act.appendChild(h('small', 'muted', t('pn_charged_rand', { r: fmtMoney(randFor(plan, st.seats), 'zar') })));
        }
      }
      c.appendChild(act);
      return c;
    }
    function draw() {
      bar.innerHTML = ''; grid.innerHTML = ''; foot.innerHTML = '';
      bar.append(seg([['monthly', t('pn_monthly')], ['annual', t('pn_yearly')]], () => st.period, (v) => { st.period = v; }),
        seg([['zar', 'R · ZAR'], ['usd', '$ · USD']], () => st.cur, (v) => { st.cur = v; try { localStorage.setItem('draaiboek_cur', v); } catch (e) { /* storage off */ } }));
      if (st.period === 'annual') bar.appendChild(h('span', 'plan-save', t('pn_two_free')));
      PLAN_ORDER.forEach((p) => grid.appendChild(card(p)));
      foot.append(h('small', 'muted', user.payments ? t('plan_pay_with') : t('plan_soon')));
      if (user.plan === 'free' || user.plan === 'trial') foot.append(h('small', 'muted', t('plan_trial_info')));
      foot.append(h('small', 'muted', t('pn_guests_free')));
    }
    draw();
    const close = dialog(t('plan_title'), box, t('back'), () => {});
    close.el.classList.add('wide', 'plans-modal');
    close.el.querySelector('.modal-actions .btn.ghost').hidden = true;
    return close;
  }
  // What the current plan includes (the owner's plan inside a company workspace). Local/demo mode: everything.
  const features = () => (user && user.ws ? user.ws.features : user && user.features) || { plan: 'studio', docs: ['prefs', 'ptemplates', 'planner', 'books', 'people', 'company', 'contracts', 'locations', 'expenses', 'pipeline'], studio: true };
  const planHas = (kind) => !!(user && user.local) || features().docs.includes(kind);
  const hasStudio = () => !!(user && user.local) || !!features().studio;
  // Which plan unlocks a tool: pipeline needs Studio, the other business tools Solo
  const unlockPlan = (kind) => (kind === 'pipeline' ? 'studio' : 'solo');

  // ---------- Share a project with the team ----------
  function shareDialog(project) {
    const box = h('div', 'share');
    const list = h('div', 'share-list');
    box.appendChild(list);
    const owner = project.role === 'owner';
    async function load() {
      list.innerHTML = '';
      let r;
      try { r = await Store.members(project.id); } catch (e) { list.appendChild(h('p', 'error', errText(e))); return; }
      const row = (who, sub, right) => { const d = h('div', 'share-row'); const l = h('div'); l.append(h('b', '', who), h('small', 'muted', sub)); d.append(l, right || h('span')); return d; };
      list.appendChild(row(r.owner.name || r.owner.email, r.owner.email, h('span', 'muted small', t('share_owner'))));
      r.members.forEach((m) => {
        let right;
        if (owner) {
          right = h('div', 'share-ctl');
          const sel = h('select'); [['editor', 'role_editor'], ['viewer', 'role_viewer']].forEach(([v, k]) => { const o = h('option', '', t(k)); o.value = v; sel.appendChild(o); }); sel.value = m.role;
          sel.onchange = async () => { try { await Store.addMember(project.id, m.email, sel.value); } catch (e) { Production.toast(errText(e)); } };
          const x = h('button', 'icon', '✕'); x.title = t('remove');
          x.onclick = async () => { try { await Store.removeMember(project.id, m.email); load(); } catch (e) { Production.toast(errText(e)); } };
          right.append(sel, x);
        } else right = h('span', 'muted small', t(m.role === 'viewer' ? 'role_viewer' : 'role_editor'));
        list.appendChild(row(m.name || m.email, m.joined ? m.email : t('share_pending'), right));
      });
    }
    if (owner) {
      const add = h('div', 'share-add');
      const em = h('input'); em.type = 'email'; em.placeholder = t('share_email_ph');
      const role = h('select'); [['editor', 'role_editor'], ['viewer', 'role_viewer']].forEach(([v, k]) => { const o = h('option', '', t(k)); o.value = v; role.appendChild(o); });
      const go = h('button', 'btn', t('share_invite'));
      go.onclick = async () => {
        if (!em.value.trim()) return;
        go.disabled = true;
        try {
          const r = await Store.addMember(project.id, em.value.trim(), role.value);
          Production.toast(r.emailed ? t('share_emailed') : t('share_not_emailed', { e: em.value.trim() }));
          em.value = ''; load();
        } catch (e) {
          if (e.code === 'pro_required') { closeShare(); plansDialog(t('err_pro_required')); } else Production.toast(errText(e));
        }
        go.disabled = false;
      };
      em.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go.click(); } };
      add.append(em, role, go);
      box.append(add, h('p', 'muted small', t('share_hint')));
    } else {
      const leave = h('button', 'btn ghost small danger-text', t('share_leave'));
      leave.onclick = () => { closeShare(); dialog(t('share_leave'), h('p', '', t('share_leave_confirm', { t: project.title })), t('share_leave'), async () => { await Store.removeMember(project.id, user.email); location.hash = '#/'; }, true); };
      box.appendChild(leave);
    }
    const closeShare = dialog(t('share_title', { t: project.title }), box, t('back'), () => {});
    closeShare.el.querySelector('.modal-actions .btn.ghost').hidden = true;
    load();
  }

  // ---------- Sign in / create account ----------
  function authView(mode) {
    view.innerHTML = '';
    const page = h('div', 'auth');
    const card = h('div', 'auth-card');
    card.innerHTML = `<img class="auth-logo" src="favicon.svg" alt="" width="56" height="56"><h1>Draaiboek</h1><p class="tag">${t('app_tagline')}</p>`;
    card.appendChild(h('p', 'muted', mode === 'register' ? t('auth_new') : t('auth_welcome')));
    const f = h('form', 'form');
    if (mode === 'register') f.innerHTML += `<label><span>${t('name')}</span><input name="name" autocomplete="name" maxlength="80"></label>`;
    f.innerHTML += `<label><span>${t('email')}</span><input name="email" type="email" autocomplete="email" required></label>
      <label><span>${t('password')}</span><input name="password" type="password" minlength="8" required autocomplete="${mode === 'register' ? 'new-password' : 'current-password'}" placeholder="${mode === 'register' ? t('password_hint') : ''}"></label>
      <p class="error" hidden></p><button class="btn wide" type="submit">${mode === 'register' ? t('create_account') : t('sign_in')}</button>`;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const b = f.querySelector('button'); b.disabled = true;
      const data = Object.fromEntries(new FormData(f));
      try {
        if (mode === 'register') await Store.register({ ...data, lang: I18N.lang }); else await Store.login(data);
        user = await Store.start();
        Hotkeys.load();
    const q = new URLSearchParams(location.search);
    if (q.get('payment')) {
      setTimeout(() => Production.toast(t(q.get('payment') === 'return' ? 'pay_return' : 'pay_cancelled')), 600);
      history.replaceState(null, '', location.pathname + location.hash);
    }
        if (user && user.lang && user.lang !== I18N.lang) I18N.setLang(user.lang);
        route();
      } catch (err) { const p = f.querySelector('.error'); p.textContent = errText(err); p.hidden = false; b.disabled = false; }
    };
    card.appendChild(f);
    const sw = h('p', 'muted small center');
    sw.append(mode === 'register' ? t('have_account') + ' ' : t('no_account') + ' ');
    const a = h('a', '', mode === 'register' ? t('sign_in') : t('create_account')); a.href = '#';
    a.onclick = (e) => { e.preventDefault(); authView(mode === 'register' ? 'login' : 'register'); };
    sw.appendChild(a); card.appendChild(sw);
    // Who makes this, and links to the home page and privacy notice (also helps browsers see it isn't a fake login page)
    const foot = h('div', 'auth-foot');
    foot.innerHTML = `<span>${t('made_by')} <a href="https://fischbowlpro.com" target="_blank" rel="noopener">Fischbowl Productions</a></span><span><a href="index.html">${t('home')}</a> · <a href="privacy.html">${t('privacy')}</a></span>`;
    card.appendChild(foot);
    const top = h('div', 'auth-lang'); top.appendChild(langSwitch());
    page.append(top, card);
    view.appendChild(page);
  }

  // ---------- Dashboard ----------
  function projectForm(p) {
    const f = h('div', 'form');
    f.innerHTML = `<label><span>${t('project_title')}</span><input name="title" maxlength="120"></label>
      <label><span>${t('project_kind')}</span><select name="kind">${KINDS.map((k) => `<option value="${k}">${t('kind_' + k)}</option>`).join('')}</select></label>
      <label><span>${t('logline')}</span><textarea name="logline" rows="3" maxlength="600" placeholder="${t('logline_ph')}"></textarea></label>`;
    f.querySelector('[name=title]').value = p ? p.title : '';
    f.querySelector('[name=kind]').value = p ? p.kind : 'feature';
    f.querySelector('[name=logline]').value = p ? p.logline : '';
    const read = () => ({ title: f.querySelector('[name=title]').value, kind: f.querySelector('[name=kind]').value, logline: f.querySelector('[name=logline]').value });
    return { f, read };
  }
  // New project: pick a starting point (blank, a built-in template or one of your own), then name it
  async function newProject() {
    if (user.ws && user.ws.role === 'bookkeeper') { Production.toast(t('tm_cant_create')); return; }
    let own = [];
    try { own = ((await Store.loadUserDoc('ptemplates')).data || {}).templates || []; } catch (e) { /* none yet */ }
    const { f, read } = projectForm();
    let choice = 'blank';
    const pickBox = h('div', 'tp-pick');
    const opts = [{ id: 'blank', name: t('tp_blank'), desc: t('tp_blank_desc'), icon: '◻' },
      ...ProjectTemplates.builtin().map((x) => ({ ...x, icon: '★', desc: x.desc })),
      ...own.map((x) => ({ id: 'own:' + x.id, name: x.name, kind: x.kind, desc: t('tp_own_desc'), icon: '♥', own: x }))];
    const kindSel = f.querySelector('[name=kind]');
    const drawPick = () => {
      pickBox.innerHTML = '';
      opts.forEach((o) => {
        const b = h('button', 'tp-opt' + (choice === o.id ? ' on' : '')); b.type = 'button';
        b.append(h('span', 'tp-ic', o.icon), h('b', '', o.name), h('small', '', o.desc || ''));
        b.onclick = () => { choice = o.id; if (o.kind && KINDS.includes(o.kind)) kindSel.value = o.kind; drawPick(); };
        if (o.own) {
          const x = h('span', 'tp-del', '×'); x.title = t('delete');
          x.onclick = async (e) => { e.stopPropagation(); try { const r = await Store.loadUserDoc('ptemplates'); const d = r.data || {}; d.templates = (d.templates || []).filter((y) => y.id !== o.own.id); await Store.saveUserDoc('ptemplates', d, r.version); opts.splice(opts.indexOf(o), 1); if (choice === o.id) choice = 'blank'; drawPick(); Production.toast(t('tp_deleted')); } catch (err) { Production.toast(errText(err)); } };
          b.appendChild(x);
        }
        pickBox.appendChild(b);
      });
    };
    drawPick();
    const wrap = h('div', 'form');
    wrap.append(h('div', 'tp-label', t('tp_start_from')), pickBox, f);
    const close = dialog(t('new_project'), wrap, t('create'), async () => {
      let p;
      try { p = await Store.createProject(read()); }
      catch (e) { if (e.code === 'pro_required') { setTimeout(() => plansDialog(t('plan_limit')), 0); return; } throw e; }
      if (choice !== 'blank') {
        const o = opts.find((x) => x.id === choice);
        const docs = o.own ? ProjectTemplates.freshDocs(o.own) : ProjectTemplates.builtinDocs(choice, I18N.lang);
        if (docs.script && docs.script.titlePage) docs.script.titlePage.title = p.title;
        await Promise.all(Object.entries(docs).map(([k, d]) => Store.saveDoc(p.id, k, d, 0).catch(() => null)));
      }
      location.hash = `#/p/${p.id}/${choice === 'blank' ? 'script' : 'budget'}`;
    });
    close.el.classList.add('wide');
    setTimeout(() => f.querySelector('[name=title]').focus(), 30);
  }
  // Save one of your projects as a reusable template (crew roles, budget lines, shoot days, deliverables, board columns; no names or numbers)
  function saveAsTemplate(p) {
    const f = h('div', 'form');
    const nm = h('input'); nm.maxLength = 80; nm.value = p.title;
    const l = h('label'); l.append(h('span', '', t('tp_name')), nm);
    const sc = h('input'); sc.type = 'checkbox';
    const sl = h('label', 'chk'); sl.append(sc, h('span', '', t('tp_with_scenes')));
    f.append(h('p', 'muted small', t('tp_save_hint')), l, sl);
    dialog(t('tp_save'), f, t('save'), async () => {
      if (!nm.value.trim()) throw Object.assign(new Error('x'), { code: 'gear_name' });
      const tpl = await ProjectTemplates.fromProject(p, sc.checked);
      tpl.name = nm.value.trim();
      const r = await Store.loadUserDoc('ptemplates').catch(() => ({ data: {}, version: 0 }));
      const d = r.data || {}; d.templates = [...(d.templates || []), tpl].slice(-40);
      await Store.saveUserDoc('ptemplates', d, r.version || 0);
      Production.toast(t('tp_saved', { n: tpl.name }));
    });
    setTimeout(() => nm.select(), 30);
  }

  // ---------- Home: one shell (menu on the left) for Overview, Projects, Crew planner, Gear ----------
  // Each tab: [route, icon, i18n key, built?]. Add new home tools here.
  const HOME_TABS = [
    { group: 'home_g_studio', items: [['#/', '⌂', 'home_overview'], ['#/projects', '▦', 'my_projects'], ['#/planner', '▤', 'nav_bookings'], ['#/gear', '🎥', 'gear_title'], ['#/locations', '📍', 'home_locations']] },
    { group: 'home_g_business', items: [['#/pipeline', '◎', 'home_pipeline'], ['#/invoices', '🧾', 'bk_title'], ['#/money', '📈', 'ex_title'], ['#/contracts', '✍', 'home_contracts'], ['#/people', '☎', 'home_addressbook'], ['#/company', '🏢', 'co_title']] },
  ];
  function homeShell(active, crumbs) {
    App.readOnly = false;
    view.innerHTML = '';
    view.appendChild(topbar(crumbs));
    const ws = h('div', 'ws home');
    if (railMin()) ws.classList.add('rail-min');
    const rail = h('nav', 'rail');
    const item = (href, icon, key, soon, label) => {
      const a = h('a', 'rail-item' + (href === active ? ' on' : '')); a.href = href; a.title = label || t(key);
      const tx = h('span', 'ri-text', label || t(key)); if (!label) tx.dataset.i18n = key;
      a.append(h('span', 'ri-icon', icon), tx);
      if (soon) a.classList.add('soon-item'); // the group heading already says "coming soon"
      if (planLockedRoute(href)) { a.classList.add('locked'); a.appendChild(h('span', 'ri-lock', '🔒')); a.title += ' · ' + t('pn_needs', { p: planLabel(unlockPlan(ROUTE_DOC[href])) }); }
      return a;
    };
    HOME_TABS.forEach((g) => {
      const gh = h('div', 'rail-group', t(g.group)); gh.dataset.i18n = g.group; rail.appendChild(gh);
      const items = g.items.filter(([href]) => routeAccess(href)); // a team role only sees the tools it may use
      if (!items.length) { gh.remove(); return; }
      items.forEach(([href, icon, key, soon]) => rail.appendChild(item(href, icon, key, soon)));
    });
    // Crew planners other people shared with me, and the admin screen
    const extra = h('div', 'rail-extra'); rail.appendChild(extra);
    if (!user.local) Store.sharedPlanners().then((list) => {
      if (!list.length || !extra.isConnected) return;
      const gh = h('div', 'rail-group', t('team_schedules')); gh.dataset.i18n = 'team_schedules'; extra.appendChild(gh);
      list.forEach((x) => extra.appendChild(item(`#/planner/shared/${x.owner}`, '◔', '', false, x.name)));
    }).catch(() => {});
    if (user.admin && !user.ws) { const gh = h('div', 'rail-group', t('home_g_admin')); gh.dataset.i18n = 'home_g_admin'; rail.append(gh, item('#/admin', '⚙', 'ad_title')); }
    const tog = h('button', 'rail-toggle'); tog.type = 'button';
    const min = ws.classList.contains('rail-min'); tog.textContent = min ? '»' : '« ' + t('rail_hide'); tog.title = (min ? t('rail_show') : t('rail_hide')) + ` (${Hotkeys.label('rail')})`;
    tog.onclick = () => toggleRail();
    rail.appendChild(tog);
    const pane = h('section', 'pane');
    ws.append(rail, pane);
    view.appendChild(ws);
    return pane;
  }
  function homeCrumbs() {
    const hs = location.hash;
    if (hs === '#/projects') return [{ text: t('my_projects') }];
    if (hs === '#/planner') return [{ text: t('nav_bookings') }];
    if (hs.startsWith('#/planner/shared')) return [{ text: t('team_schedules') }];
    if (hs === '#/gear') return [{ text: t('gear_title') }];
    if (hs === '#/invoices') return [{ text: t('bk_title') }];
    if (hs === '#/people') return [{ text: t('home_addressbook') }];
    if (hs === '#/company') return [{ text: t('co_title') }];
    if (hs === '#/pipeline') return [{ text: t('home_pipeline') }];
    if (hs === '#/contracts') return [{ text: t('home_contracts') }];
    if (hs === '#/locations') return [{ text: t('home_locations') }];
    if (hs === '#/admin') return [{ text: t('ad_title') }];
    if (hs.startsWith('#/soon/')) return [{ text: t('home_' + hs.slice(7)) }];
    return [{ text: t('home_overview') }];
  }
  const isHome = (hs) => !/^#\/p\/\d+\//.test(hs);

  // Data the Overview and Projects pages share (loaded once per visit)
  async function homeData() {
    const doc = (k) => Store.loadUserDoc(k).then((r) => r.data || {}).catch(() => ({}));
    const [projects, plan, books, company, people, pipeline] = await Promise.all([Store.projects(), doc('planner'), doc('books'), doc('company'), doc('people'), doc('pipeline')]);
    return { projects, plan, books, company, peopleList: people.people || [], pipeline };
  }
  const addDaysIso = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return isoDay(d); };
  const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dayLabel = (s, today) => {
    const d = new Date(s + 'T12:00:00'), n = Math.round((d - new Date(today + 'T12:00:00')) / 86400000);
    if (n === 0) return t('ov_today'); if (n === 1) return t('ov_tomorrow');
    return d.toLocaleDateString(I18N.lang === 'af' ? 'af-ZA' : 'en-ZA', { weekday: 'short', day: 'numeric', month: 'short' });
  };
  function trialNote(main) {
    if (user.local) main.appendChild(h('p', 'note', t('preview_note')));
    if (user.plan === 'trial' && !user.ws) {
      const tn = h('p', 'note trial-note'); tn.append(t('plan_trial_left', { n: user.trial_days_left }) + ' ');
      const up = h('a', '', t('upgrade')); up.href = '#'; up.onclick = (e) => { e.preventDefault(); plansDialog(); }; tn.appendChild(up);
      main.appendChild(tn);
    }
  }
  function projectCard(p, onChange) {
    const card = h('a', 'card'); card.href = `#/p/${p.id}/script`;
    card.append(h('div', 'card-kind', t('kind_' + p.kind)), h('h3', '', p.title));
    if (p.role && p.role !== 'owner' && !user.ws) card.append(h('div', 'card-shared', `${t('shared_by', { n: p.owner_name || '?' })} · ${t(p.role === 'viewer' ? 'role_viewer' : 'role_editor')}`));
    if (p.logline) card.append(h('p', 'card-log', p.logline));
    const meta = [];
    if (p.pages) meta.push(p.pages === 1 ? t('page1') : t('pages', { n: Fountain.fmtPages(p.pages) }));
    if (p.scenes) meta.push(p.scenes === 1 ? t('scene1') : t('scenes', { n: p.scenes }));
    meta.push(t('updated', { d: I18N.fmtDate(p.updated_at) }));
    card.append(h('div', 'card-meta', meta.join(' · ')));
    if (onChange) {
      const more = h('div', 'card-more');
      const edit = h('button', 'icon', '✎'); edit.title = t('rename');
      edit.onclick = (e) => { e.preventDefault(); const { f, read } = projectForm(p); dialog(t('rename'), f, t('save'), async () => { await Store.updateProject(p.id, read()); onChange(); }); };
      const del = h('button', 'icon', '🗑'); del.title = t('delete');
      del.onclick = (e) => { e.preventDefault(); dialog(t('delete'), h('p', '', t('confirm_delete', { t: p.title })), t('delete'), async () => { await Store.deleteProject(p.id); onChange(); }, true); };
      const tpl = h('button', 'icon', '⧉'); tpl.title = t('tp_save');
      tpl.onclick = (e) => { e.preventDefault(); saveAsTemplate(p); };
      if (p.role === 'owner' || !p.role) more.append(tpl, edit, del); else if (p.role === 'editor') { if (user.ws && access('ptemplates') === 'w') more.append(tpl); more.append(edit); }
      card.appendChild(more);
    }
    return card;
  }

  // ---------- Overview (the landing page) ----------
  async function overview() {
    const pane = homeShell('#/', homeCrumbs());
    const main = h('main', 'dash ov');
    pane.appendChild(main);
    const hr = new Date().getHours();
    const first = String(user.name || '').trim().split(/\s+/)[0];
    const hero = h('div', 'ov-hero');
    const ht = h('div');
    ht.append(h('h1', '', t(hr < 12 ? 'ov_morning' : hr < 18 ? 'ov_afternoon' : 'ov_evening') + (first && !user.local ? ', ' + first : '')),
      h('p', 'muted', new Date().toLocaleDateString(I18N.lang === 'af' ? 'af-ZA' : 'en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })));
    const acts = h('div', 'dash-actions');
    const nb = h('button', 'btn', '+ ' + t('new_project')); nb.onclick = newProject;
    const pl = h('a', 'btn ghost', '▤ ' + t('nav_bookings')); pl.href = '#/planner';
    acts.append(pl, nb); hero.append(ht, acts);
    main.appendChild(hero);
    trialNote(main);
    const body = h('div', 'ov-body'); body.appendChild(h('p', 'muted', t('loading')));
    main.appendChild(body);
    let data, sched = [];
    try { data = await homeData(); } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error', errText(e))); return; }
    try { sched = await Store.planner(); } catch (e) { /* the overview still works without shoot days */ }
    if (!body.isConnected) return;
    body.innerHTML = '';
    const { projects, plan, books, company } = data;
    const today = isoDay(new Date()), horizon = isoDay(new Date(Date.now() + 21 * 86400000));
    const titleOf = (id) => (projects.find((p) => String(p.id) === String(id)) || {}).title || '';
    // Shoot days (from each project's schedule), planner bookings and deadlines in the next three weeks
    const events = []; let shootAhead = 0;
    (sched || []).forEach((p) => {
      const days = (((p.docs || {}).schedule || {}).days || []).filter((d) => d.date && d.date >= today);
      shootAhead += days.length;
      days.forEach((d, i) => { if (d.date <= horizon) events.push({ date: d.date, icon: '🎬', title: t('ov_shoot_day', { n: ((p.docs.schedule.days || []).filter((x) => x.date).indexOf(d)) + 1 }), sub: p.title, href: `#/p/${p.id}/schedule`, kind: 'shoot' }); });
      // Post-production deliverables that are due (or late)
      (((p.docs || {}).post || {}).deliverables || []).filter((d) => !d.done && d.due && d.due <= horizon).forEach((d) => {
        const late = d.due < today;
        events.push({ date: late ? today : d.due, icon: late ? '⚠' : '🎞', title: t(late ? 'ov_del_late' : 'ov_del_due', { n: d.name }), sub: p.title, href: `#/p/${p.id}/post`, kind: late ? 'deadline' : 'booking' });
      });
    });
    const jobs = plan.jobs || [], gear = plan.gear || [], team = plan.team || [];
    (plan.bookings || []).filter((b) => b.status !== 'declined' && (b.end || b.start) >= today && b.start <= horizon).forEach((b) => {
      const what = b.project ? titleOf(b.project) : b.job ? (jobs.find((j) => j.id === b.job) || {}).name : b.note;
      const who = b.gear ? (gear.find((g) => g.id === b.gear) || {}).name : b.person;
      if (!who) return;
      events.push({ date: b.start < today ? today : b.start, icon: b.gear ? '🎥' : (b.status === 'confirmed' ? '●' : '◌'), title: who, sub: [what, b.status !== 'confirmed' ? t('st_' + b.status) : '', b.end && b.end !== b.start ? '→ ' + dayLabel(b.end, today) : ''].filter(Boolean).join(' · '), href: '#/planner', kind: 'booking' });
    });
    (plan.deadlines || []).filter((d) => d.date >= today && d.date <= horizon).forEach((d) => {
      const tg = String(d.target || ''); const name = tg.startsWith('p:') ? titleOf(tg.slice(2)) : (jobs.find((j) => j.id === tg.slice(2)) || {}).name;
      events.push({ date: d.date, icon: '⚑', title: d.label || t('dl_' + (d.kind || 'other')), sub: name || '', href: '#/planner', kind: 'deadline' });
    });
    // Gear that is due back (or late) from the Gear tab's check-outs
    (plan.checkouts || []).filter((c) => !c.back && c.due && c.due <= horizon).forEach((c) => {
      const g = gear.find((x) => x.id === c.gear); if (!g) return;
      const late = c.due < today;
      events.push({ date: late ? today : c.due, icon: late ? '⚠' : '↙', title: t(late ? 'ov_gear_late' : 'ov_gear_due', { t: g.name }), sub: c.person + (late ? ' · ' + ((n) => t(n === 1 ? 'go_late_by1' : 'go_late_by', { n }))(Math.round((new Date(today + 'T12:00:00') - new Date(c.due + 'T12:00:00')) / 86400000)) : ''), href: '#/gear', kind: late ? 'deadline' : 'booking' });
    });
    // Invoices due or overdue, and company documents that expire
    const ddiff = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
    let owed = 0;
    if (window.Books) (books.invoices || []).filter((d) => d.status === 'sent').forEach((d) => {
      const c = Books.calc(d); if (c.balance <= 0) return; owed += c.balance;
      const p = data.peopleList.find((x) => x.id === d.client);
      if (d.due && d.due <= horizon) events.push({ date: d.due < today ? today : d.due, icon: d.due < today ? '⚠' : '🧾', title: t(d.due < today ? 'ov_inv_late' : 'ov_inv_due', { n: d.no }), sub: [p ? p.company || p.name : '', Books.rand(c.balance)].filter(Boolean).join(' · '), href: '#/invoices', kind: d.due < today ? 'deadline' : 'booking' });
    });
    (company.docs || []).filter((d) => d.expires && d.expires <= addDaysIso(today, 30)).forEach((d) => {
      const late = d.expires < today;
      events.push({ date: late ? today : d.expires, icon: late ? '⚠' : '📄', title: t(late ? 'ov_doc_expired' : 'ov_doc_expires', { n: d.name || t('cot_' + d.type) }), sub: late ? t('co_expired_on', { d: I18N.fmtDate(new Date(d.expires + 'T12:00:00').getTime()) }) : t('co_expires_in', { n: ddiff(today, d.expires) }), href: '#/company', kind: late ? 'deadline' : 'booking' });
    });
    // Clients to follow up (pipeline)
    ((data.pipeline || {}).deals || []).filter((d) => d.follow && d.follow <= horizon && !['won', 'lost'].includes(d.stage)).forEach((d) => {
      const p = data.peopleList.find((x) => x.id === d.client);
      events.push({ date: d.follow < today ? today : d.follow, icon: '☎', title: t('ov_follow', { n: d.title || (p ? p.company || p.name : '') }), sub: [p ? p.company || p.name : '', d.next].filter(Boolean).join(' · '), href: '#/pipeline', kind: d.follow < today ? 'deadline' : 'booking' });
    });
    events.sort((a, b) => a.date.localeCompare(b.date) || ['deadline', 'shoot', 'booking'].indexOf(a.kind) - ['deadline', 'shoot', 'booking'].indexOf(b.kind));

    // Numbers at a glance
    const pages = projects.reduce((a, p) => a + (Number(p.pages) || 0), 0);
    const units = gear.filter((g) => g.type !== 'consumable').reduce((a, g) => a + (Math.max(1, Number(g.qty) || 1)), 0);
    const stats = h('div', 'ov-stats');
    const tile = (icon, num, label, href) => { const a = h('a', 'ov-stat'); a.href = href; a.append(h('span', 'ov-si', icon), h('b', '', String(num)), h('span', '', label)); return a; };
    stats.append(
      tile('▦', projects.length, t(projects.length === 1 ? 'ov_projects1' : 'ov_projects'), '#/projects'),
      tile('✎', pages ? Fountain.fmtPages(pages) : 0, t('ov_pages'), '#/projects'),
      routeAccess('#/planner') ? tile('🎬', shootAhead, t(shootAhead === 1 ? 'ov_shoot1' : 'ov_shoot'), '#/planner') : '',
      routeAccess('#/gear') ? tile('🎥', units, t(units === 1 ? 'ov_gear1' : 'ov_gear'), '#/gear') : '',
      routeAccess('#/invoices') ? tile('💰', owed ? Books.rand(owed).replace(/\.\d\d$/, '') : 'R 0', t('ov_owed'), '#/invoices') : '');
    body.appendChild(stats);

    const cols = h('div', 'ov-cols');
    const left = h('div', 'ov-col'), right = h('div', 'ov-col');
    cols.append(left, right); body.appendChild(cols);
    const panel = (title, link, linkText) => {
      const box = h('section', 'ov-card'); const hd = h('div', 'ov-card-head'); hd.appendChild(h('h2', '', title));
      if (link) { const a = h('a', 'small', linkText); a.href = link; hd.appendChild(a); }
      box.appendChild(hd); return box;
    };

    // Getting started (until it is all done, or hidden)
    const steps = [
      [projects.length > 0, 'ov_step_project', () => newProject()],
      [projects.some((p) => p.scenes > 0), 'ov_step_write', () => { location.hash = projects.length ? `#/p/${projects[0].id}/script` : '#/'; if (!projects.length) newProject(); }],
      [team.length > 0, 'ov_step_team', () => { location.hash = '#/planner'; }],
      [gear.length > 0, 'ov_step_gear', () => { location.hash = '#/gear'; }],
    ];
    const hidden = (() => { try { return localStorage.getItem('draaiboek_onboard_hide') === '1'; } catch (e) { return false; } })();
    const done = steps.filter((x) => x[0]).length;
    if (!hidden && done < steps.length && !user.ws) {
      const box = panel(t('ov_start'));
      const hide = h('button', 'icon', '✕'); hide.title = t('ov_hide'); hide.onclick = () => { try { localStorage.setItem('draaiboek_onboard_hide', '1'); } catch (e) { /* storage off */ } box.remove(); };
      box.querySelector('.ov-card-head').appendChild(hide);
      const bar = h('div', 'ov-progress'); const fill = h('i'); fill.style.width = (done / steps.length * 100) + '%'; bar.appendChild(fill);
      box.append(h('p', 'muted small', t('ov_start_n', { n: done, of: steps.length })), bar);
      const ul = h('div', 'ov-steps');
      steps.forEach(([ok, key, go]) => {
        const b = h('button', 'ov-step' + (ok ? ' ok' : '')); b.type = 'button';
        b.append(h('span', 'ov-tick', ok ? '✓' : ''), h('span', '', t(key)), h('span', 'ov-go', ok ? '' : '→'));
        if (!ok) b.onclick = go; else b.disabled = true;
        ul.appendChild(b);
      });
      box.appendChild(ul); left.appendChild(box);
    }

    // Recent projects
    const rec = panel(t('ov_recent'), '#/projects', t('ov_all_projects') + ' →');
    const rg = h('div', 'grid ov-grid');
    const recent = projects.slice().sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0)).slice(0, 4);
    if (!recent.length) {
      const empty = h('div', 'ov-empty'); empty.append(h('div', 'clap', '🎬'), h('b', '', t('no_projects_title')), h('p', 'muted small', t('no_projects_body')));
      const b = h('button', 'btn', '+ ' + t('new_project')); b.onclick = newProject; empty.appendChild(b); rec.appendChild(empty);
    } else {
      recent.forEach((p) => rg.appendChild(projectCard(p)));
      const add = h('button', 'card card-add'); add.type = 'button'; add.append(h('span', 'ca-plus', '+'), h('span', '', t('new_project'))); add.onclick = newProject;
      if (recent.length < 4) rg.appendChild(add);
      rec.appendChild(rg);
    }
    left.appendChild(rec);

    // Coming up
    const up = panel(t('ov_coming'), '#/planner', t('nav_bookings') + ' →');
    if (!events.length) up.appendChild(h('p', 'muted small ov-none', t('ov_nothing')));
    else {
      const list = h('div', 'ov-up'); let last = '', shown = 0;
      events.forEach((ev) => {
        if (shown >= 12) return; shown++;
        if (ev.date !== last) { list.appendChild(h('div', 'ov-day' + (ev.date === today ? ' now' : ''), dayLabel(ev.date, today))); last = ev.date; }
        const a = h('a', 'ov-ev ' + ev.kind); a.href = ev.href;
        const tx = h('span', 'ov-ev-t'); tx.append(h('b', '', ev.title)); if (ev.sub) tx.append(h('small', '', ev.sub));
        a.append(h('span', 'ov-ev-i', ev.icon), tx); list.appendChild(a);
      });
      if (events.length > shown) list.appendChild(h('p', 'muted small', t('ov_more', { n: events.length - shown })));
      up.appendChild(list);
    }
    right.appendChild(up);

    // Your tools
    const tools = panel(t('ov_tools'));
    const tl = h('div', 'ov-tools');
    [['#/projects', '▦', 'my_projects', 'ov_tool_projects'], ['#/planner', '▤', 'nav_bookings', 'ov_tool_planner'], ['#/gear', '🎥', 'gear_title', 'ov_tool_gear']].filter(([href]) => routeAccess(href)).forEach(([href, icon, k, d]) => {
      const a = h('a', 'ov-tool'); a.href = href; const tx = h('span'); tx.append(h('b', '', t(k)), h('small', '', t(d))); a.append(h('span', 'ov-ti', icon), tx); tl.appendChild(a);
    });
    tools.appendChild(tl); right.appendChild(tools);

    // A tip (changes every day)
    const tips = t('ov_tips').split('|');
    const tip = h('section', 'ov-card ov-tip');
    tip.append(h('div', 'ov-tip-k', '💡 ' + t('ov_tip')), h('p', '', tips[Math.floor(Date.now() / 86400000) % tips.length]));
    right.appendChild(tip);
  }

  // ---------- Projects ----------
  async function projectsPage() {
    const pane = homeShell('#/projects', homeCrumbs());
    const main = h('main', 'dash');
    pane.appendChild(main);
    const head = h('div', 'dash-head');
    head.append(h('h1', '', t('my_projects')));
    const actions = h('div', 'dash-actions');
    const q = h('input', 'pj-q'); q.type = 'search'; q.placeholder = t('pj_search');
    const sort = h('select', 'pj-sort');
    [['recent', 'pj_sort_recent'], ['title', 'pj_sort_title'], ['pages', 'pj_sort_pages']].forEach(([v, k]) => { const o = h('option', '', t(k)); o.value = v; sort.appendChild(o); });
    try { sort.value = localStorage.getItem('draaiboek_pj_sort') || 'recent'; } catch (e) { /* storage off */ }
    const nb = h('button', 'btn', '+ ' + t('new_project')); nb.onclick = newProject;
    actions.append(q, sort, nb); head.appendChild(actions);
    main.appendChild(head);
    trialNote(main);
    const grid = h('div', 'grid');
    main.appendChild(grid);
    grid.appendChild(h('p', 'muted', t('loading')));
    let projects;
    try { projects = await Store.projects(); } catch (e) { grid.innerHTML = ''; grid.appendChild(h('p', 'error', errText(e))); return; }
    if (!projects.length) {
      const empty = h('div', 'empty');
      empty.innerHTML = '<div class="clap">🎬</div>';
      empty.append(h('h2', '', t('no_projects_title')), h('p', 'muted', t('no_projects_body')));
      const b = h('button', 'btn', '+ ' + t('new_project')); b.onclick = newProject; empty.appendChild(b);
      grid.replaceWith(empty); q.hidden = true; sort.hidden = true;
      return;
    }
    const draw = () => {
      grid.innerHTML = '';
      const term = q.value.trim().toLowerCase();
      const list = projects.filter((p) => !term || `${p.title} ${p.logline || ''} ${t('kind_' + p.kind)}`.toLowerCase().includes(term));
      list.sort(sort.value === 'title' ? (a, b) => a.title.localeCompare(b.title) : sort.value === 'pages' ? (a, b) => (b.pages || 0) - (a.pages || 0) : (a, b) => (b.updated_at || 0) - (a.updated_at || 0));
      list.forEach((p) => grid.appendChild(projectCard(p, projectsPage)));
      if (!term) { const add = h('button', 'card card-add'); add.type = 'button'; add.append(h('span', 'ca-plus', '+'), h('span', '', t('new_project'))); add.onclick = newProject; grid.appendChild(add); }
      else if (!list.length) grid.appendChild(h('p', 'muted', t('pj_none')));
    };
    q.oninput = draw;
    sort.onchange = () => { try { localStorage.setItem('draaiboek_pj_sort', sort.value); } catch (e) { /* storage off */ } draw(); };
    draw();
  }

  function soonHome(key) {
    const pane = homeShell('#/soon/' + key, homeCrumbs());
    const box = h('div', 'soon');
    box.append(h('div', 'soon-tag', t('soon')), h('h1', '', t('home_' + key)), h('p', '', t('home_' + key + '_soon')), h('p', 'muted small', t('soon_footer')));
    pane.appendChild(box);
  }

  // ---------- Project workspace ----------
  async function workspace(id, mod) {
    let project;
    try { project = await Store.project(id); } catch (e) { location.hash = '#/'; return; }
    currentProject = project;
    view.innerHTML = '';
    view.appendChild(topbar([{ text: t('all_projects'), href: '#/projects' }, { text: project.title }]));
    if (!user.local) {
      const sh = h('button', 'btn ghost small share-btn', project.role === 'owner' ? '👥 ' + t('share') : `👥 ${t(project.role === 'viewer' ? 'role_viewer' : 'role_editor')}`);
      sh.onclick = () => shareDialog(project);
      view.querySelector('.top-right').prepend(sh);
    }
    App.readOnly = project.role === 'viewer';
    const ws = h('div', 'ws' + (App.readOnly ? ' ro' : ''));
    if (App.readOnly) view.appendChild(h('div', 'ro-banner', t('view_only')));
    const rail = h('nav', 'rail');
    if (railMin()) ws.classList.add('rail-min');
    MODULES.forEach((g) => {
      rail.appendChild(h('div', 'rail-group', t(g.group)));
      g.items.forEach(([k, icon]) => {
        const a = h('a', 'rail-item' + (k === mod ? ' on' : '')); a.href = `#/p/${id}/${k}`; a.title = t('mod_' + k);
        a.append(h('span', 'ri-icon', icon), h('span', 'ri-text', t('mod_' + k)));
        if (!BUILT[k]) a.append(h('span', 'badge', t('soon_badge')));
        rail.appendChild(a);
      });
    });
    // Collapse / expand the module menu (remembered in this browser; Ctrl+\)
    const tog = h('button', 'rail-toggle'); tog.type = 'button';
    const setTog = () => { const min = ws.classList.contains('rail-min'); tog.textContent = min ? '»' : '« ' + t('rail_hide'); tog.title = (min ? t('rail_show') : t('rail_hide')) + ` (${Hotkeys.label('rail')})`; };
    tog.onclick = () => toggleRail(); setTog(); tog.dataset.sync = '1';
    rail.appendChild(tog);
    const pane = h('section', 'pane');
    ws.append(rail, pane);
    view.appendChild(ws);
    if (BUILT[mod]) current = BUILT[mod]().mount(pane, { projectId: id, project, readOnly: App.readOnly });
    else soonPanel(pane, mod);
  }

  function soonPanel(pane, mod) {
    const box = h('div', 'soon');
    box.append(h('div', 'soon-tag', t('soon')), h('h1', '', t('mod_' + mod)), h('p', '', t('soon_' + mod)), h('p', 'muted small', t('soon_footer')));
    pane.appendChild(box);
  }

  // In a company workspace some roles may only look at a tool: saving is switched off and a banner says so
  // Call before mounting (switches saving off); call the returned function after mounting (tools clear the pane when they open)
  function lookOnly(hash, pane) {
    if (routeAccess(hash) !== 'r') return () => {};
    App.readOnly = true;
    const ws = pane.closest('.ws'); if (ws) ws.classList.add('ro');
    if (planLockedRoute(hash)) { // the plan, not the role: offer the plan that unlocks it
      const need = unlockPlan(ROUTE_DOC[hash]);
      return () => {
        const b = h('div', 'ro-banner plan-lock');
        b.append(h('span', '', '🔒 ' + (user.ws ? t('pn_ws_locked', { p: planLabel(need) }) : t('pn_locked', { p: planLabel(need) }))));
        if (!user.ws) { const up = h('button', 'btn small', t('pn_see_plans')); up.type = 'button'; up.onclick = () => plansDialog('', need); b.appendChild(up); }
        pane.prepend(b);
      };
    }
    return () => pane.prepend(h('div', 'ro-banner', t('tm_look_only', { r: t('tr_' + user.ws.role) })));
  }
  function planner(sharedOwner) {
    const pane = homeShell(sharedOwner ? `#/planner/shared/${sharedOwner}` : '#/planner', homeCrumbs());
    const banner = sharedOwner ? () => {} : lookOnly('#/planner', pane);
    current = Planner.mount(pane, sharedOwner ? { shared: sharedOwner } : {});
    banner();
  }
  function gearPage() {
    const pane = homeShell('#/gear', homeCrumbs());
    const banner = lookOnly('#/gear', pane);
    current = Gear.mount(pane);
    banner();
  }
  // Business tools: quotes & invoices, address book, company details + documents
  const HOME_TOOLS = { '#/invoices': () => Books, '#/people': () => People, '#/company': () => Company, '#/pipeline': () => Pipeline, '#/contracts': () => Contracts, '#/locations': () => Locations, '#/money': () => Expenses };
  function homeTool(hash) {
    const pane = homeShell(hash, homeCrumbs());
    const banner = lookOnly(hash, pane);
    current = HOME_TOOLS[hash]().mount(pane);
    banner();
  }

  // ---------- Module menu collapse (all project pages) ----------
  const railMin = () => { try { return localStorage.getItem('draaiboek_rail_min') === '1'; } catch (e) { return false; } };
  function toggleRail() {
    const ws = document.querySelector('.ws'); if (!ws) return;
    const min = !ws.classList.contains('rail-min');
    ws.classList.toggle('rail-min', min);
    try { localStorage.setItem('draaiboek_rail_min', min ? '1' : '0'); } catch (e) { /* storage off */ }
    const tog = ws.querySelector('.rail-toggle');
    if (tog) { tog.textContent = min ? '»' : '« ' + t('rail_hide'); tog.title = (min ? t('rail_show') : t('rail_hide')) + ` (${Hotkeys.label('rail')})`; }
    window.dispatchEvent(new Event('resize')); // let the page (e.g. the script) re-fit
  }
  document.addEventListener('keydown', (e) => {
    if (!e.defaultPrevented && Hotkeys.match(e, 'rail') && document.querySelector('.ws') && !document.querySelector('.modal-back')) { e.preventDefault(); toggleRail(); }
  });

  // ---------- Router ----------
  async function route(keep) {
    if (current) {
      if (keep && current.relabel && document.querySelector('.ws.home')) { // language switch on a home tool: relabel the menu, keep the tool open
        document.querySelectorAll('.topbar').forEach((b) => b.replaceWith(topbarFor()));
        I18N.apply(document.querySelector('.ws.home .rail'));
        const rt = document.querySelector('.rail-toggle'); if (rt) { const min = document.querySelector('.ws').classList.contains('rail-min'); rt.textContent = min ? '»' : '« ' + t('rail_hide'); rt.title = (min ? t('rail_show') : t('rail_hide')) + ` (${Hotkeys.label('rail')})`; }
        current.relabel();
        return;
      }
      if (keep && current.relabel && /#\/p\/\d+\/[a-z]+/.test(location.hash)) { // language switch: keep the module open, just relabel
        const shareBtn = document.querySelector('.share-btn');
        document.querySelectorAll('.topbar').forEach((b) => b.replaceWith(topbarFor()));
        if (shareBtn) { shareBtn.textContent = shareBtn.textContent.startsWith('👥 ') && currentProject ? (currentProject.role === 'owner' ? '👥 ' + t('share') : '👥 ' + t(currentProject.role === 'viewer' ? 'role_viewer' : 'role_editor')) : shareBtn.textContent; document.querySelector('.top-right').prepend(shareBtn); }
        const rb = document.querySelector('.ro-banner'); if (rb) rb.textContent = t('view_only');
        document.querySelectorAll('.rail-item .ri-text').forEach((s) => { const k = s.parentElement.getAttribute('href').split('/').pop(); s.textContent = t('mod_' + k); });
        document.querySelectorAll('.rail-group').forEach((g, i) => { g.textContent = t(MODULES[i].group); });
        document.querySelectorAll('.rail-item .badge').forEach((b) => { b.textContent = t('soon_badge'); });
        document.querySelectorAll('.rail-item').forEach((a) => { a.title = t('mod_' + a.getAttribute('href').split('/').pop()); });
        const rt = document.querySelector('.rail-toggle'); if (rt) { const min = document.querySelector('.ws').classList.contains('rail-min'); rt.textContent = min ? '»' : '« ' + t('rail_hide'); rt.title = (min ? t('rail_show') : t('rail_hide')) + ` (${Hotkeys.label('rail')})`; }
        current.relabel();
        return;
      }
      const leaving = current; current = null;
      try { if (leaving.flush) await leaving.flush(); } catch (e) { /* keep going */ }
      leaving.destroy();
    }
    if (!user) return authView('login');
    if (!routeAccess(location.hash)) { location.hash = '#/'; return; } // a tool this team role can't open
    const m = location.hash.match(/^#\/p\/(\d+)\/([a-z]+)/);
    if (m) return workspace(Number(m[1]), m[2]);
    if (location.hash === '#/planner') return planner();
    if (location.hash === '#/projects') return projectsPage();
    if (location.hash === '#/gear') return gearPage();
    if (HOME_TOOLS[location.hash]) return homeTool(location.hash);
    if (location.hash === '#/admin') return user.admin ? adminView() : (location.hash = '#/');
    const sp = location.hash.match(/^#\/planner\/shared\/(\d+)$/);
    if (sp) return planner(Number(sp[1]));
    const so = location.hash.match(/^#\/soon\/(pipeline|contracts|locations)$/);
    if (so) return soonHome(so[1]);
    return overview();
  }
  function adminView() {
    const pane = homeShell('#/admin', homeCrumbs());
    current = Admin.mount(pane);
  }
  let lastProjectTitle = '';
  function topbarFor() {
    if (isHome(location.hash)) return topbar(homeCrumbs());
    const here = document.querySelector('.crumbs .here');
    lastProjectTitle = here ? here.textContent : lastProjectTitle;
    return topbar([{ text: t('all_projects'), href: '#/projects' }, { text: lastProjectTitle }]);
  }

  window.addEventListener('hashchange', () => route());
  window.App = { dialog, readOnly: false, plansDialog: (r, f) => plansDialog(r, f), get user() { return user; }, access, hasStudio: () => hasStudio(), planLabel: (p) => planLabel(p) };

  (async () => {
    view.innerHTML = `<div class="boot"><img src="favicon.svg" width="48" height="48" alt=""><p>${t('loading')}</p></div>`;
    user = await Store.start();
    if (user && user.serverDown) {
      view.innerHTML = '';
      const b = h('div', 'boot'); b.innerHTML = '<img src="favicon.svg" width="48" height="48" alt="">';
      const r = h('button', 'btn', t('srv_retry')); r.onclick = () => location.reload();
      const auto = h('small', 'muted'); let left = 10;
      // Keep checking by itself, so the page comes back as soon as the server does
      const tick = setInterval(() => { left -= 1; auto.textContent = t('srv_auto', { n: left }); if (left <= 0) { clearInterval(tick); location.reload(); } }, 1000);
      auto.textContent = t('srv_auto', { n: left });
      b.append(h('p', '', t('srv_trouble')), r, auto); view.appendChild(b);
      return;
    }
    if (user && !user.local) {
      // Which workspace? A saved one you're no longer part of falls back to your own account
      const w = (user.workspaces || []).find((x) => x.owner === Store.workspace);
      if (Store.workspace && !w) Store.setWorkspace(0);
      user.ws = w || null;
      document.body.classList.toggle('in-ws', !!user.ws);
      Hotkeys.load();
    }
    if (user && user.lang && (user.lang === 'en' || user.lang === 'af') && !(() => { try { return localStorage.getItem('draaiboek_lang'); } catch (e) { return null; } })()) I18N.setLang(user.lang);
    route();
  })();
})();
