// Draaiboek: the activity bell. Shows what happened in your business (crew confirmations, contracts opened / signed,
// comments, team members' edits) with an unread count. Checks the server every minute while the tab is open,
// and can show desktop notifications when the tab is in the background (localStorage draaiboek_notify).
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const POLL_MS = 60000;
  let state = { items: [], unread: 0 }, timer = null, started = false, lastPoll = 0;
  const AREA = { planner: 'nav_bookings', books: 'bk_title', expenses: 'ex_title', company: 'co_title', people: 'home_addressbook', pipeline: 'home_pipeline', contracts: 'home_contracts', locations: 'home_locations', ptemplates: 'ac_templates' };
  const AREA_HREF = { planner: '#/planner', books: '#/invoices', expenses: '#/money', company: '#/company', people: '#/people', pipeline: '#/pipeline', contracts: '#/contracts', locations: '#/locations', ptemplates: '#/projects' };
  const notifyOn = () => { try { return localStorage.getItem('draaiboek_notify') === '1'; } catch (e) { return false; } };
  const lastKey = () => 'draaiboek_notified_' + (Store.workspace || 'me');

  // One feed line → { icon, text, sub, href }
  function describe(it) {
    const a = it.actor || t('ac_someone'), d = it.data || {}, p = d.title || '';
    const when = d.start ? I18N.fmtDate(new Date(d.start + 'T12:00:00').getTime()) + (d.end && d.end !== d.start ? ' – ' + I18N.fmtDate(new Date(d.end + 'T12:00:00').getTime()) : '') : '';
    switch (it.kind) {
      case 'confirm': return { icon: '✓', cls: 'ok', text: t('ac_confirm', { a, l: d.label || '' }), sub: [when, d.note ? '“' + d.note + '”' : ''].filter(Boolean).join(' · '), href: '#/planner' };
      case 'decline': return { icon: '✕', cls: 'bad', text: t('ac_decline', { a, l: d.label || '' }), sub: [when, d.note ? '“' + d.note + '”' : ''].filter(Boolean).join(' · '), href: '#/planner' };
      case 'viewed': return { icon: '👁', text: t('ac_viewed', { a, t: p }), href: '#/contracts' };
      case 'signed': return { icon: '✍', cls: 'ok', text: t('ac_signed', { a, t: p }), href: '#/contracts' };
      case 'comment': return { icon: '💬', text: t('ac_comment', { a, p }), sub: d.text ? '“' + d.text + '”' : '', href: `#/p/${it.project}/script` };
      case 'edit': return { icon: '✎', text: t('ac_edit', { a, m: t('mod_' + it.ref).toLowerCase(), p }), href: `#/p/${it.project}/${it.ref}` };
      case 'new_project': return { icon: '＋', text: t('ac_new_project', { a, p }), href: `#/p/${it.project}/script` };
      case 'review_comment': return { icon: '🎬', text: t('ac_review_comment', { a, f: d.file || '', p }), sub: d.text ? '“' + d.text + '”' : '', href: `#/p/${it.project}/post/r/${it.ref}` };
      case 'review_approved': return { icon: '✓', cls: 'ok', text: t('ac_review_approved', { a, f: d.file || '', p }), href: `#/p/${it.project}/post/r/${it.ref}` };
      case 'review_upload': return { icon: '⬆', text: t('ac_review_upload', { a, f: d.file || '', p }), href: `#/p/${it.project}/post/r/${it.ref}` };
      case 'media_upload': return { icon: '🗂', text: t('ac_media_upload', { a, f: d.file || '', p }), href: `#/p/${it.project}/media` };
      case 'edit_doc': return { icon: '✎', text: t('ac_edit_doc', { a, m: t(AREA[it.ref] || 'ac_something').toLowerCase() }), href: AREA_HREF[it.ref] || '#/' };
      default: return { icon: '•', text: a, href: '#/' };
    }
  }
  function ago(ms) {
    const s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 60) return t('ac_now');
    if (s < 3600) return t('ac_min', { n: Math.floor(s / 60) });
    if (s < 86400) return t('ac_hours', { n: Math.floor(s / 3600) });
    if (s < 7 * 86400) return t('ac_days', { n: Math.floor(s / 86400) });
    return I18N.fmtDate(ms);
  }

  function paintBadges() {
    document.querySelectorAll('.bell-n').forEach((b) => { b.textContent = state.unread > 9 ? '9+' : String(state.unread); b.hidden = !state.unread; });
    document.querySelectorAll('.bell').forEach((b) => { b.title = state.unread ? t('ac_unread', { n: state.unread }) : t('ac_title'); });
  }
  function notifyNew(items) {
    let last = 0;
    try { last = Number(localStorage.getItem(lastKey())) || 0; } catch (e) { /* storage off */ }
    const max = items.reduce((m, i) => Math.max(m, i.id), 0);
    if (!max) return;
    try { localStorage.setItem(lastKey(), String(Math.max(max, last))); } catch (e) { /* storage off */ }
    if (!last) return; // first look: nothing is "new" yet
    if (!notifyOn() || !('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) return;
    items.filter((i) => i.id > last && i.unread).slice(0, 3).reverse().forEach((i) => {
      const x = describe(i);
      try { const n = new Notification(x.text, { body: x.sub || '', tag: 'draaiboek-' + i.id, icon: 'favicon.svg' }); n.onclick = () => { window.focus(); location.hash = x.href; n.close(); }; } catch (e) { /* not allowed here */ }
    });
  }
  async function poll(force) {
    if (!force && document.hidden && !notifyOn()) return;
    lastPoll = Date.now();
    try {
      const r = await Store.activity();
      state = { items: r.items || [], unread: r.unread || 0 };
      paintBadges(); notifyNew(state.items);
      const open = document.querySelector('.bell-panel:not([hidden])'); if (open) drawList(open);
      return true;
    } catch (e) { /* offline for a moment: try again next round */ }
  }
  function start() {
    if (started || (App.user && App.user.local)) return;
    started = true; poll();
    timer = setInterval(poll, POLL_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  }

  function drawList(panel) {
    const list = panel.querySelector('.bell-list'); list.innerHTML = '';
    if (!state.items.length) { list.appendChild(h('p', 'muted bell-empty', t('ac_empty'))); return; }
    state.items.forEach((it) => {
      const x = describe(it);
      const a = h('a', 'bell-item' + (it.unread ? ' unread' : '')); a.href = x.href;
      const tx = h('span', 'bell-t'); tx.append(h('b', '', x.text)); if (x.sub) tx.append(h('small', '', x.sub)); tx.append(h('small', 'bell-ago', ago(it.at)));
      a.append(h('span', 'bell-ic' + (x.cls ? ' ' + x.cls : ''), x.icon), tx);
      a.onclick = () => { panel.hidden = true; };
      list.appendChild(a);
    });
  }
  // The bell button for the top bar (a fresh one each time the top bar is drawn)
  function bell() {
    const wrap = h('div', 'menu-wrap bell-wrap');
    const b = h('button', 'bell'); b.type = 'button'; b.setAttribute('aria-label', t('ac_title'));
    b.append(h('span', 'bell-ic0', '🔔'), h('span', 'bell-n'));
    const panel = h('div', 'menu right bell-panel'); panel.hidden = true;
    const head = h('div', 'bell-head'); head.append(h('b', '', t('ac_title')));
    const nt = h('label', 'chk bell-notify'); const cb = h('input'); cb.type = 'checkbox'; cb.checked = notifyOn() && ('Notification' in window) && Notification.permission === 'granted';
    nt.append(cb, h('span', '', t('ac_desktop'))); nt.title = t('ac_desktop_hint');
    cb.onchange = async () => {
      if (cb.checked) {
        if (!('Notification' in window)) { cb.checked = false; Production.toast(t('ac_no_notify')); return; }
        const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
        if (p !== 'granted') { cb.checked = false; Production.toast(t('ac_notify_blocked')); return; }
      }
      try { localStorage.setItem('draaiboek_notify', cb.checked ? '1' : '0'); } catch (e) { /* storage off */ }
      if (cb.checked) Production.toast(t('ac_notify_on'));
    };
    head.appendChild(nt);
    panel.append(head, h('div', 'bell-list'));
    panel.onclick = (e) => e.stopPropagation();
    b.onclick = async (e) => {
      e.stopPropagation();
      document.querySelectorAll('.menu').forEach((m) => { if (m !== panel) m.hidden = true; });
      panel.hidden = !panel.hidden;
      if (panel.hidden) return;
      drawList(panel);
      await poll(true); // fresh look every time the bell opens
      if (state.unread) { // opening the bell counts as reading; the lines stay highlighted until the next look
        state.unread = 0; paintBadges();
        try { await Store.activitySeen(); } catch (err) { /* try again next time */ }
        state.items.forEach((i) => { i.unread = false; });
      }
    };
    document.addEventListener('click', () => { panel.hidden = true; });
    wrap.append(b, panel);
    setTimeout(paintBadges, 0);
    if (started && Date.now() - lastPoll > 15000) poll(); // moving between pages also refreshes the count
    start();
    return wrap;
  }

  window.Activity = { bell, poll, describe };
})();
