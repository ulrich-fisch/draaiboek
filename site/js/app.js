// Draaiboek: app shell. Sign-in, project dashboard, project workspace with its modules.
// Pages are addressed with the part after # so the app is one page: #/  #/p/12/script  #/planner
(function () {
  const t = (k, v) => I18N.t(k, v);
  const h = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const view = document.getElementById('view');
  const KINDS = ['feature', 'short', 'episode', 'music_video', 'commercial', 'documentary', 'other'];
  const MODULES = [
    { group: 'group_write', items: [['script', '✎']] },
    { group: 'group_plan', items: [['breakdown', '◧'], ['shots', '▦'], ['storyboard', '▣']] },
    { group: 'group_shoot', items: [['schedule', '☰'], ['callsheets', '✉']] },
    { group: 'group_manage', items: [['budget', 'R'], ['contacts', '☺']] },
  ];
  const BUILT = { script: () => ScriptEditor, breakdown: () => Breakdown, shots: () => ShotList, storyboard: () => Storyboard, schedule: () => Schedule, callsheets: () => CallSheets, budget: () => Budget, contacts: () => Contacts };
  let user = null;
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
    return close;
  }

  function langSwitch() {
    const w = h('div', 'lang');
    ['en', 'af'].forEach((l) => {
      const b = h('button', I18N.lang === l ? 'on' : '', l.toUpperCase());
      b.onclick = () => { I18N.setLang(l); Store.setLang(l); route(true); };
      w.appendChild(b);
    });
    return w;
  }

  function topbar(crumbs) {
    const bar = h('header', 'topbar');
    const brand = h('a', 'brand'); brand.href = '#/';
    brand.innerHTML = '<img src="favicon.svg" alt="" width="28" height="28"><span>Draaiboek</span>';
    bar.appendChild(brand);
    const c = h('div', 'crumbs');
    (crumbs || []).forEach((x) => { c.append(h('span', 'sep', '/')); if (x.href) { const a = h('a', '', x.text); a.href = x.href; c.append(a); } else c.append(h('span', 'here', x.text)); });
    bar.appendChild(c);
    const right = h('div', 'top-right');
    right.appendChild(langSwitch());
    if (user) {
      const wrap = h('div', 'menu-wrap');
      const btn = h('button', 'avatar', (user.name || '?').slice(0, 1).toUpperCase());
      btn.title = user.name;
      const m = h('div', 'menu right'); m.hidden = true;
      m.append(h('div', 'menu-head', user.name + (user.email ? ' · ' + user.email : '')));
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
    dialog(t('new_project'), f, t('create'), async () => { const p = await Store.createProject(read()); location.hash = `#/p/${p.id}/script`; });
  }

  async function dashboard() {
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
      more.append(edit, del); card.appendChild(more);
      grid.appendChild(card);
    });
  }

  // ---------- Project workspace ----------
  async function workspace(id, mod) {
    let project;
    try { project = await Store.project(id); } catch (e) { location.hash = '#/'; return; }
    view.innerHTML = '';
    view.appendChild(topbar([{ text: t('all_projects'), href: '#/' }, { text: project.title }]));
    const ws = h('div', 'ws');
    const rail = h('nav', 'rail');
    MODULES.forEach((g) => {
      rail.appendChild(h('div', 'rail-group', t(g.group)));
      g.items.forEach(([k, icon]) => {
        const a = h('a', 'rail-item' + (k === mod ? ' on' : '')); a.href = `#/p/${id}/${k}`;
        a.append(h('span', 'ri-icon', icon), h('span', 'ri-text', t('mod_' + k)));
        if (!BUILT[k]) a.append(h('span', 'badge', t('soon_badge')));
        rail.appendChild(a);
      });
    });
    const pane = h('section', 'pane');
    ws.append(rail, pane);
    view.appendChild(ws);
    if (BUILT[mod]) current = BUILT[mod]().mount(pane, { projectId: id, project });
    else soonPanel(pane, mod);
  }

  function soonPanel(pane, mod) {
    const box = h('div', 'soon');
    box.append(h('div', 'soon-tag', t('soon')), h('h1', '', t('mod_' + mod)), h('p', '', t('soon_' + mod)), h('p', 'muted small', t('soon_footer')));
    pane.appendChild(box);
  }

  function planner() {
    view.innerHTML = '';
    view.appendChild(topbar([{ text: t('all_projects'), href: '#/' }, { text: t('nav_bookings') }]));
    const pane = h('main', 'pane solo');
    view.appendChild(pane);
    current = Planner.mount(pane);
  }

  // ---------- Router ----------
  async function route(keep) {
    if (current) {
      if (keep && current.relabel && (/#\/p\/\d+\/[a-z]+/.test(location.hash) || location.hash === '#/planner')) { // language switch: keep the module open, just relabel
        document.querySelectorAll('.topbar').forEach((b) => b.replaceWith(topbarFor()));
        document.querySelectorAll('.rail-item .ri-text').forEach((s) => { const k = s.parentElement.getAttribute('href').split('/').pop(); s.textContent = t('mod_' + k); });
        document.querySelectorAll('.rail-group').forEach((g, i) => { g.textContent = t(MODULES[i].group); });
        document.querySelectorAll('.rail-item .badge').forEach((b) => { b.textContent = t('soon_badge'); });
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
    return dashboard();
  }
  let lastProjectTitle = '';
  function topbarFor() {
    if (location.hash === '#/planner') return topbar([{ text: t('all_projects'), href: '#/' }, { text: t('nav_bookings') }]);
    const here = document.querySelector('.crumbs .here');
    lastProjectTitle = here ? here.textContent : lastProjectTitle;
    return topbar([{ text: t('all_projects'), href: '#/' }, { text: lastProjectTitle }]);
  }

  window.addEventListener('hashchange', () => route());
  window.App = { dialog };

  (async () => {
    view.innerHTML = `<div class="boot"><img src="favicon.svg" width="48" height="48" alt=""><p>${t('loading')}</p></div>`;
    user = await Store.start();
    if (user && user.lang && (user.lang === 'en' || user.lang === 'af') && !(() => { try { return localStorage.getItem('draaiboek_lang'); } catch (e) { return null; } })()) I18N.setLang(user.lang);
    route();
  })();
})();
