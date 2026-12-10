// Draaiboek: admin page (#/admin). Only the owner (OWNER_EMAIL) and ADMIN_EMAILS can open it; the server checks this too.
// Shows numbers at a glance, a setup checklist, and every account with buttons to give Pro or change a trial.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const h = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const DAY = 86400000;
  const date = (ms) => (ms ? new Date(ms).toLocaleDateString(I18N.lang === 'af' ? 'af-ZA' : 'en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : t('ad_never'));

  function mount(root) {
    let alive = true, q = '', timer = null;
    const box = h('div', 'dash adm');
    root.appendChild(box);

    const head = h('div', 'adm-head');
    const title = h('h1', '', t('ad_title'));
    const stage = h('span', 'adm-stage');
    head.append(title, stage);
    const hint = h('p', 'muted small', t('ad_hint'));
    const stats = h('div', 'adm-stats');
    const setup = h('div', 'adm-setup');
    const search = h('input', 'adm-search'); search.type = 'search'; search.placeholder = t('ad_search');
    const table = h('div', 'adm-table');
    const more = h('p', 'muted small');
    // Two tabs: Accounts (numbers, setup, users) and the Help guide (how to use every part, kept up to date)
    const tabs = h('div', 'gr-views adm-tabs');
    const accounts = h('div', 'adm-accounts'), help = h('div', 'adm-help');
    accounts.append(hint, stats, h('h2', '', t('ad_setup')), setup, h('h2', '', t('ad_users')), search, table, more);
    box.append(head, tabs, accounts, help);
    let tab = 'accounts';
    try { if (localStorage.getItem('draaiboek_admin_tab') === 'help') tab = 'help'; } catch (e) { /* storage off */ }
    let helpView = null;
    const showTab = () => {
      tabs.innerHTML = '';
      [['accounts', 'ad_tab_accounts'], ['help', 'ad_tab_help']].forEach(([v, k]) => { const b = h('button', 'gr-view' + (tab === v ? ' on' : ''), t(k)); b.type = 'button'; b.dataset.v = v; b.onclick = () => { tab = v; try { localStorage.setItem('draaiboek_admin_tab', v); } catch (e) { /* storage off */ } showTab(); }; tabs.appendChild(b); });
      accounts.hidden = tab !== 'accounts'; help.hidden = tab !== 'help';
      if (tab === 'help' && !helpView) helpView = Help.mount(help);
    };
    showTab();

    search.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { q = search.value.trim(); loadUsers(); }, 250); };

    async function loadOverview() {
      let o;
      try { o = await Store.adminOverview(); } catch (e) { stats.textContent = Production.errText(e); return; }
      if (!alive) return;
      stage.textContent = o.config.stage === 'dev' ? t('ad_stage_dev') : t('ad_stage_live');
      stage.className = 'adm-stage ' + (o.config.stage === 'dev' ? 'dev' : 'live');
      stats.innerHTML = '';
      [[t('ad_users'), o.users], [t('ad_paid'), o.paid], [t('ad_gifted'), o.gifted], [t('ad_trials'), o.trials],
        [t('ad_signups'), `${o.signups7} / ${o.signups30}`], [t('ad_active'), o.active30], [t('ad_projects'), o.projects], [t('ad_planners'), o.planners], [t('ad_requests'), o.requests]]
        .forEach(([label, n]) => { const c = h('div', 'adm-stat'); c.append(h('b', '', String(n)), h('span', '', label)); stats.appendChild(c); });
      setup.innerHTML = '';
      const c = o.config;
      [[t('ad_cfg_owner'), c.owner], [t('ad_cfg_payments'), c.payments], ...(c.payments ? [[t('ad_cfg_sandbox'), c.payfast_sandbox]] : []), [t('ad_cfg_mail'), c.mail], [t('ad_cfg_files'), c.files]]
        .forEach(([label, on]) => { const r = h('div', 'adm-check ' + (on ? 'on' : 'off')); r.append(h('i', '', on ? '✓' : '–'), h('span', '', label), h('b', '', on ? t('ad_on') : t('ad_off'))); setup.appendChild(r); });
      const v = h('div', 'adm-check'); v.append(h('i', '', '#'), h('span', '', t('ad_schema')), h('b', '', c.schema)); setup.appendChild(v);
    }

    function planLabel(u) {
      if (u.owner) return t('plan_owner');
      if (u.plan && u.plan !== 'free') return t(u.plan_period === 'gift' ? 'ad_plan_gift' : 'ad_plan_paid', { p: App.planLabel(u.plan) + (u.seats ? ` +${u.seats}` : '') });
      if (u.trial_ends && u.trial_ends > Date.now()) return t('ad_plan_trial', { n: Math.ceil((u.trial_ends - Date.now()) / DAY) });
      return t('ad_plan_free');
    }

    function act(u, action, confirmKey) {
      const run = async (days) => {
        try { await Store.adminAction(u.id, action, days); Production.toast(t('ad_done')); loadUsers(); loadOverview(); }
        catch (e) { Production.toast(Production.errText(e)); throw e; }
      };
      if (action === 'extend_trial') {
        const f = h('div', 'form'); f.appendChild(h('p', '', t('ad_days_q')));
        const n = h('input'); n.type = 'number'; n.min = 1; n.max = 365; n.value = 14; f.appendChild(n);
        App.dialog(t('ad_extend') + ' · ' + u.email, f, t('ad_extend'), () => run(Number(n.value)));
        setTimeout(() => n.select(), 50);
        return;
      }
      if (action === 'grant') { // give a plan as a gift: which plan, and extra team logins for Studio / Broadcaster
        const f = h('div', 'form'); f.appendChild(h('p', '', t('ad_confirm_grant', { e: u.email })));
        const sel = h('select'); ['solo', 'studio', 'broadcaster'].forEach((p) => { const o = h('option', '', App.planLabel(p)); o.value = p; sel.appendChild(o); }); sel.value = u.plan && u.plan !== 'free' ? u.plan : 'studio';
        const seats = h('input'); seats.type = 'number'; seats.min = 0; seats.max = 22; seats.value = u.seats || 0;
        const l1 = h('label'); l1.append(h('span', '', t('plan')), sel);
        const l2 = h('label'); l2.append(h('span', '', t('ad_extra_logins')), seats);
        const sync = () => { l2.hidden = sel.value === 'solo'; }; sel.onchange = sync; sync();
        f.append(l1, l2);
        App.dialog(t('ad_grant') + ' · ' + u.email, f, t('ad_grant'), async () => {
          try { await Store.adminAction(u.id, 'grant', null, { plan: sel.value, seats: Number(seats.value) || 0 }); Production.toast(t('ad_done')); loadUsers(); loadOverview(); }
          catch (e) { Production.toast(Production.errText(e)); throw e; }
        });
        return;
      }
      App.dialog(u.email, h('p', '', t(confirmKey, { e: u.email })), t(action === 'remove_pro' ? 'ad_remove' : 'ad_end_trial'), () => run(), true);
    }

    async function loadUsers() {
      let list;
      try { list = await Store.adminUsers(q); } catch (e) { table.textContent = Production.errText(e); return; }
      if (!alive) return;
      table.innerHTML = '';
      const tb = h('table', 'adm-t');
      const tr0 = h('tr'); [t('ad_col_user'), t('ad_col_plan'), t('ad_col_projects'), t('ad_col_joined'), t('ad_col_seen'), ''].forEach((x) => tr0.appendChild(h('th', '', x)));
      tb.appendChild(tr0);
      const me = (App.user && App.user.email) || '';
      list.forEach((u) => {
        const tr = h('tr');
        const who = h('td');
        const nm = h('div', 'adm-name', u.name || '—');
        if (u.email === me) nm.appendChild(h('span', 'adm-tag', t('ad_you')));
        else if (u.admin) nm.appendChild(h('span', 'adm-tag', t('ad_admin')));
        who.append(nm, h('div', 'muted small', u.email));
        const paid = u.plan && u.plan !== 'free';
        const plan = h('td'); plan.appendChild(h('span', 'adm-plan ' + (paid || u.owner ? 'pro' : u.trial_ends > Date.now() ? 'trial' : 'free'), planLabel(u)));
        const actTd = h('td'); const acts = h('div', 'adm-acts'); actTd.appendChild(acts);
        const btn = (label, fn, cls) => { const b = h('button', 'btn ghost small' + (cls ? ' ' + cls : ''), label); b.onclick = fn; acts.appendChild(b); };
        if (u.owner) { /* the owner always has everything */ }
        else if (!paid) btn(t('ad_grant'), () => act(u, 'grant'));
        else if (u.plan_period === 'gift' || !u.subscribed) {
          btn(t('ad_change_gift'), () => act(u, 'grant'));
          btn(t('ad_remove'), () => act(u, 'remove_pro', 'ad_confirm_remove'), 'danger-text');
        }
        if (!paid && !u.owner) {
          btn(t('ad_extend'), () => act(u, 'extend_trial'));
          if (u.trial_ends > Date.now()) btn(t('ad_end_trial'), () => act(u, 'end_trial', 'ad_confirm_end'), 'danger-text');
        }
        tr.append(who, plan, h('td', 'n', String(u.projects)), h('td', 'small', date(u.created_at)), h('td', 'small', date(u.last_seen)), actTd);
        tb.appendChild(tr);
      });
      table.appendChild(tb);
      more.textContent = list.length >= 300 ? t('ad_more') : '';
    }

    loadOverview(); loadUsers();
    return {
      destroy() { alive = false; clearTimeout(timer); root.innerHTML = ''; },
    };
  }

  window.Admin = { mount };
})();
