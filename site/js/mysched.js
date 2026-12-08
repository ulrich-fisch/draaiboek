// Draaiboek: "My schedule", a simple phone-friendly list of one person's upcoming bookings.
// Used by the public page my.html (opened from the person's private link) and by the shared planner view.
// MySchedule.render(box, { name, owner, bars: [{ start, end, label, sub, hours, status, color }], deadlines, updated }, { icsUrl })
(function () {
  const t = (k, v) => I18N.t(k, v);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const parse = (s) => new Date(s + 'T12:00:00');
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const loc = () => (I18N.lang === 'af' ? 'af-ZA' : 'en-ZA');
  const monday = (s) => { const d = parse(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
  const day = (s, opts) => parse(s).toLocaleDateString(loc(), opts || { weekday: 'short', day: 'numeric', month: 'short' });

  function render(box, data, opts = {}) {
    box.innerHTML = '';
    const root = el('div', 'ms');
    const head = el('div', 'ms-head');
    head.append(el('h1', '', data.name ? t('ms_hi', { n: data.name.split(' ')[0] }) : t('ms_title')), el('p', 'muted', t('ms_from', { o: data.owner || '' })));
    if (opts.icsUrl) { const a = el('a', 'btn ghost small', '📅 ' + t('ms_add_cal')); a.href = opts.icsUrl.replace(/^https?:/, 'webcal:'); head.appendChild(a); }
    root.appendChild(head);
    const today = iso(new Date());
    const items = [...(data.bars || []).map((b) => ({ type: 'b', date: b.start < today ? today : b.start, b })), ...(data.deadlines || []).map((d) => ({ type: 'd', date: d.date, d }))]
      .sort((a, b) => a.date.localeCompare(b.date) || (a.type === 'd' ? 1 : -1));
    if (!items.length) { root.appendChild(el('p', 'ms-none', t('ms_none'))); box.appendChild(root); return; }
    const thisWeek = monday(today);
    const nd = parse(thisWeek); nd.setDate(nd.getDate() + 7); const nextWeek = iso(nd);
    let current = null;
    items.forEach((it) => {
      const wk = monday(it.date);
      const group = wk === thisWeek ? t('ms_this_week') : wk === nextWeek ? t('ms_next_week') : parse(it.date).toLocaleDateString(loc(), { month: 'long', year: 'numeric' });
      if (group !== current) { current = group; root.appendChild(el('h2', 'ms-group', group)); }
      if (it.type === 'd') {
        const d = it.d, row = el('div', 'ms-dl');
        row.append(el('b', '', '⚑ ' + day(d.date)), el('span', '', `${d.target} · ${d.label || t('dl_' + (d.kind || 'other'))}`));
        root.appendChild(row);
        return;
      }
      const b = it.b, card = el('div', 'ms-card' + (b.status === 'pencil' || b.status === 'pencil2' ? ' pencil' : ''));
      if (b.color) card.style.setProperty('--c', b.color);
      const when = el('div', 'ms-when');
      const now = b.start <= today && b.end >= today;
      when.append(el('b', '', b.start === b.end ? day(b.start) : `${day(b.start, { day: 'numeric', month: 'short' })} – ${day(b.end)}`));
      if (now) when.appendChild(el('span', 'ms-now', t('ms_today')));
      const what = el('div', 'ms-what');
      what.append(el('b', '', b.label || '—'));
      if (b.sub || b.hours) what.appendChild(el('span', 'muted', [b.sub, b.hours ? t('pl_hours_short', { h: b.hours }) : ''].filter(Boolean).join(' · ')));
      what.appendChild(el('span', 'ms-st ' + (b.status === 'confirmed' ? 'ok' : 'pen'), b.status === 'confirmed' ? '✓ ' + t('ms_confirmed') : '✎ ' + t('ms_pencil')));
      card.append(when, what);
      root.appendChild(card);
    });
    if (data.updated) root.appendChild(el('p', 'muted small ms-upd', t('ms_updated', { d: new Date(data.updated).toLocaleString(loc(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })));
    box.appendChild(root);
  }
  window.MySchedule = { render };
})();
