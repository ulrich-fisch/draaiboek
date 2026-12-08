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
    { group: 'group_manage', items: [['budget', 'R'], ['contacts', '☺']] },
  ];
  const BUILT = { script: () => ScriptEditor, beats: () => BeatBoard, breakdown: () => Breakdown, shots: () => ShotList, storyboard: () => Storyboard, schedule: () => Schedule, callsheets: () => CallSheets, budget: () => Budget, contacts: () => Contacts };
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
        pl.append(h('span', '', t('plan') + ': '), h('b', user.plan === 'free' ? '' : 'pro', user.plan === 'pro' ? t('plan_pro') : user.plan === 'trial' ? `${t('plan_trial_name')} · ${t('plan_trial_days', { n: user.trial_days_left })}` : t('plan_free')));
        if (user.plan !== 'pro') pl.append(h('span', 'up', ' · ' + t('upgrade')));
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

  // ---------- Plans (Free / Pro through PayFast) ----------
  function plansDialog(reason) {
    const box = h('div', 'plans');
    if (reason) box.appendChild(h('p', 'note', reason));
    if (user.plan === 'trial') box.appendChild(h('p', 'note trial-note', t('plan_trial_left', { n: user.trial_days_left })));
    const pro = user.plan === 'pro';
    const card = (name, list, current, extra) => {
      const c = h('div', 'plan-card' + (current ? ' current' : ''));
      c.appendChild(h('h3', '', name));
      if (current) c.appendChild(h('span', 'plan-tag', t('plan_current')));
      const ul = h('ul'); list.split('|').forEach((x) => ul.appendChild(h('li', '', x))); c.appendChild(ul);
      if (extra) c.appendChild(extra);
      return c;
    };
    const buy = h('div', 'plan-buy');
    const prices = user.prices || {};
    if (!pro) {
      [['monthly', 'plan_monthly'], ['annual', 'plan_annual']].forEach(([k, label]) => {
        const pr = prices[k]; if (!pr) return;
        const b = h('button', 'btn' + (k === 'annual' ? ' ghost' : ''), t(label, { a: Math.round(Number(pr.amount)) }));
        if (pr.trial_days) b.title = t('plan_trial', { n: pr.trial_days });
        b.disabled = !user.payments;
        b.onclick = async () => {
          b.disabled = true;
          try {
            const r = await Store.checkout(k);
            // Send the browser to PayFast with the signed form the server prepared
            const f = h('form'); f.method = 'POST'; f.action = r.action;
            Object.entries(r.fields).forEach(([n, v]) => { const i = h('input'); i.type = 'hidden'; i.name = n; i.value = v; f.appendChild(i); });
            document.body.appendChild(f); f.submit();
          } catch (e) { Production.toast(errText(e)); b.disabled = false; }
        };
        buy.appendChild(b);
        if (pr.trial_days) buy.appendChild(h('small', 'muted', t('plan_trial', { n: pr.trial_days })));
      });
      buy.appendChild(h('small', 'muted', user.payments ? t('plan_pay_with') : t('plan_soon')));
    } else if (user.paid && user.plan_period === 'gift') buy.appendChild(h('small', 'muted', t('plan_gift')));
    else if (user.paid) {
      const c = h('button', 'btn ghost small danger-text', t('plan_cancel'));
      c.onclick = () => dialog(t('plan_cancel'), h('p', '', t('plan_cancel_confirm')), t('plan_cancel'), async () => { await Store.cancelPlan(); user = await Store.start(); Production.toast(t('plan_cancelled')); route(); }, true);
      buy.appendChild(c);
    } else buy.appendChild(h('small', 'muted', t('plan_owner')));
    const grid = h('div', 'plan-grid');
    grid.append(card(t('plan_free'), t('plan_free_list'), user.plan === 'free'), card(user.plan === 'trial' ? `${t('plan_pro')} (${t('plan_trial_name')})` : t('plan_pro'), t('plan_pro_list'), pro || user.plan === 'trial', buy));
    box.appendChild(grid);
    if (user.plan !== 'pro') box.appendChild(h('p', 'muted small', t('plan_trial_info')));
    const close = dialog(t('plan_title'), box, t('back'), () => {});
    close.el.classList.add('wide');
    close.el.querySelector('.modal-actions .btn.ghost').hidden = true;
    return close;
  }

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
  function newProject() {
    const { f, read } = projectForm();
    dialog(t('new_project'), f, t('create'), async () => {
      try { const p = await Store.createProject(read()); location.hash = `#/p/${p.id}/script`; }
      catch (e) { if (e.code === 'pro_required') { setTimeout(() => plansDialog(t('plan_limit')), 0); return; } throw e; }
    });
  }

  async function dashboard() {
    App.readOnly = false;
    view.innerHTML = '';
    view.appendChild(topbar([{ text: t('my_projects') }]));
    const main = h('main', 'dash');
    const head = h('div', 'dash-head');
    head.append(h('h1', '', t('my_projects')));
    const actions = h('div', 'dash-actions');
    const plan = h('a', 'btn ghost', '▤ ' + t('nav_bookings')); plan.href = '#/planner';
    const nb = h('button', 'btn', '+ ' + t('new_project')); nb.onclick = newProject;
    actions.append(plan, nb); head.appendChild(actions);
    main.appendChild(head);
    if (user.local) main.appendChild(h('p', 'note', t('preview_note')));
    if (user.plan === 'trial') {
      const tn = h('p', 'note trial-note'); tn.append(t('plan_trial_left', { n: user.trial_days_left }) + ' ');
      const up = h('a', '', t('upgrade')); up.href = '#'; up.onclick = (e) => { e.preventDefault(); plansDialog(); }; tn.appendChild(up);
      main.appendChild(tn);
    }
    // Crew planners other people shared with me
    Store.sharedPlanners().then((list) => {
      if (!list.length) return;
      const row = h('div', 'shared-planners'); row.appendChild(h('span', 'muted small', t('team_schedules') + ':'));
      list.forEach((x) => { const a = h('a', 'btn ghost small', '▤ ' + x.name); a.href = `#/planner/shared/${x.owner}`; row.appendChild(a); });
      head.after(row);
    }).catch(() => {});
    const grid = h('div', 'grid');
    main.appendChild(grid);
    view.appendChild(main);
    grid.appendChild(h('p', 'muted', t('loading')));
    let projects;
    try { projects = await Store.projects(); } catch (e) { grid.innerHTML = ''; grid.appendChild(h('p', 'error', errText(e))); return; }
    grid.innerHTML = '';
    if (!projects.length) {
      const empty = h('div', 'empty');
      empty.innerHTML = '<div class="clap">🎬</div>';
      empty.append(h('h2', '', t('no_projects_title')), h('p', 'muted', t('no_projects_body')));
      const b = h('button', 'btn', '+ ' + t('new_project')); b.onclick = newProject; empty.appendChild(b);
      grid.replaceWith(empty);
      return;
    }
    projects.forEach((p) => {
      const card = h('a', 'card'); card.href = `#/p/${p.id}/script`;
      card.append(h('div', 'card-kind', t('kind_' + p.kind)), h('h3', '', p.title));
      if (p.role && p.role !== 'owner') card.append(h('div', 'card-shared', `${t('shared_by', { n: p.owner_name || '?' })} · ${t(p.role === 'viewer' ? 'role_viewer' : 'role_editor')}`));
      if (p.logline) card.append(h('p', 'card-log', p.logline));
      const meta = [];
      if (p.pages) meta.push(p.pages === 1 ? t('page1') : t('pages', { n: Fountain.fmtPages(p.pages) }));
      if (p.scenes) meta.push(p.scenes === 1 ? t('scene1') : t('scenes', { n: p.scenes }));
      meta.push(t('updated', { d: I18N.fmtDate(p.updated_at) }));
      card.append(h('div', 'card-meta', meta.join(' · ')));
      const more = h('div', 'card-more');
      const edit = h('button', 'icon', '✎'); edit.title = t('rename');
      edit.onclick = (e) => { e.preventDefault(); const { f, read } = projectForm(p); dialog(t('rename'), f, t('save'), async () => { await Store.updateProject(p.id, read()); dashboard(); }); };
      const del = h('button', 'icon', '🗑'); del.title = t('delete');
      del.onclick = (e) => { e.preventDefault(); dialog(t('delete'), h('p', '', t('confirm_delete', { t: p.title })), t('delete'), async () => { await Store.deleteProject(p.id); dashboard(); }, true); };
      if (p.role === 'owner' || !p.role) more.append(edit, del); else if (p.role === 'editor') more.append(edit);
      card.appendChild(more);
      grid.appendChild(card);
    });
  }

  // ---------- Project workspace ----------
  async function workspace(id, mod) {
    let project;
    try { project = await Store.project(id); } catch (e) { location.hash = '#/'; return; }
    currentProject = project;
    view.innerHTML = '';
    view.appendChild(topbar([{ text: t('all_projects'), href: '#/' }, { text: project.title }]));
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

  function planner(sharedOwner) {
    App.readOnly = false;
    view.innerHTML = '';
    view.appendChild(topbar([{ text: t('all_projects'), href: '#/' }, { text: sharedOwner ? t('team_schedules') : t('nav_bookings') }]));
    const pane = h('main', 'pane solo');
    view.appendChild(pane);
    current = Planner.mount(pane, sharedOwner ? { shared: sharedOwner } : {});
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
      if (keep && current.relabel && (/#\/p\/\d+\/[a-z]+/.test(location.hash) || location.hash.startsWith('#/planner'))) { // language switch: keep the module open, just relabel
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
    const m = location.hash.match(/^#\/p\/(\d+)\/([a-z]+)/);
    if (m) return workspace(Number(m[1]), m[2]);
    if (location.hash === '#/planner') return planner();
    if (location.hash === '#/admin') return user.admin ? adminView() : (location.hash = '#/');
    const sp = location.hash.match(/^#\/planner\/shared\/(\d+)$/);
    if (sp) return planner(Number(sp[1]));
    return dashboard();
  }
  function adminView() {
    view.innerHTML = '';
    view.appendChild(topbar([{ text: t('all_projects'), href: '#/' }, { text: t('ad_title') }]));
    const pane = h('main', 'pane solo');
    view.appendChild(pane);
    current = Admin.mount(pane);
  }
  let lastProjectTitle = '';
  function topbarFor() {
    if (location.hash === '#/planner') return topbar([{ text: t('all_projects'), href: '#/' }, { text: t('nav_bookings') }]);
    if (location.hash.startsWith('#/planner/shared')) return topbar([{ text: t('all_projects'), href: '#/' }, { text: t('team_schedules') }]);
    const here = document.querySelector('.crumbs .here');
    lastProjectTitle = here ? here.textContent : lastProjectTitle;
    return topbar([{ text: t('all_projects'), href: '#/' }, { text: lastProjectTitle }]);
  }

  window.addEventListener('hashchange', () => route());
  window.App = { dialog, readOnly: false, plansDialog: (r) => plansDialog(r), get user() { return user; } };

  (async () => {
    view.innerHTML = `<div class="boot"><img src="favicon.svg" width="48" height="48" alt=""><p>${t('loading')}</p></div>`;
    user = await Store.start();
    if (user && user.serverDown) {
      view.innerHTML = '';
      const b = h('div', 'boot'); b.innerHTML = '<img src="favicon.svg" width="48" height="48" alt="">';
      const r = h('button', 'btn', t('srv_retry')); r.onclick = () => location.reload();
      b.append(h('p', '', t('srv_trouble')), r); view.appendChild(b);
      return;
    }
    if (user && !user.local) Hotkeys.load();
    if (user && user.lang && (user.lang === 'en' || user.lang === 'af') && !(() => { try { return localStorage.getItem('draaiboek_lang'); } catch (e) { return null; } })()) I18N.setLang(user.lang);
    route();
  })();
})();
