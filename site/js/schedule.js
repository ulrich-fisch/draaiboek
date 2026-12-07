// Draaiboek: shooting schedule (stripboard) and day-out-of-days.
// Data (doc kind 'schedule'): { days: [{ id, date, call, items: [{ k: 's', id: sceneId } | { k: 'b', id, text }] }], perDay }
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const blank = () => ({ days: [], perDay: 5 });

  function mount(pane, { projectId, project }) {
    pane.innerHTML = `
      <div class="pm">
        <div class="se-toolbar">
          <div class="seg"><button data-tab="board" class="on" data-i18n="sc_board"></button><button data-tab="dood" data-i18n="sc_dood"></button></div>
          <button class="btn sc-add">+ <span data-i18n="sc_add_day"></span></button>
          <button class="btn ghost sc-auto" data-i18n="sc_auto"></button>
          <button class="btn ghost sc-print" data-i18n="print"></button>
          <span class="sc-sum muted small"></span>
          <div class="se-status"></div>
        </div>
        <div class="pm-body sc-body"></div>
      </div>`;
    I18N.apply(pane);
    const body = pane.querySelector('.sc-body'), sum = pane.querySelector('.sc-sum');
    const saver = Production.docSaver(projectId, 'schedule', pane.querySelector('.se-status'), () => draw());
    let ctx = null, tab = 'board';
    const D = () => saver.data;

    // ---------- Model ----------
    const scheduledIds = () => new Set(D().days.flatMap((d) => d.items.filter((i) => i.k === 's').map((i) => i.id)));
    const unscheduled = () => { const s = scheduledIds(); return ctx.scenes.filter((sc) => !s.has(sc.id)); };
    const dayEighths = (d) => d.items.reduce((a, i) => a + (i.k === 's' && ctx.byId[i.id] ? ctx.byId[i.id].eighths : 0), 0);
    const dayLabel = (d) => t('sc_day', { n: D().days.indexOf(d) + 1 }) + (d.date ? ' · ' + Production.fmtDay(d.date) : '');
    function takeItem(key) { // removes an item (scene id or banner id) from wherever it is and returns it
      for (const d of D().days) { const i = d.items.findIndex((x) => x.id === key); if (i >= 0) return d.items.splice(i, 1)[0]; }
      return { k: 's', id: key };
    }
    function moveItem(key, toDay, index) {
      const item = takeItem(key);
      if (!toDay) { if (item.k === 'b') { /* banners can't be unscheduled: dropping one there removes it */ } saver.changed(); return; }
      const d = D().days.find((x) => x.id === toDay);
      if (!d) return;
      d.items.splice(index === undefined || index < 0 ? d.items.length : Math.min(index, d.items.length), 0, item);
      saver.changed();
    }
    function addDay() {
      const last = D().days[D().days.length - 1];
      const d = { id: Production.newId(), date: last && last.date ? Production.addDays(last.date, 1) : '', call: last ? last.call : '07:00', items: [] };
      D().days.push(d); saver.changed();
      return d;
    }
    function autoSchedule() {
      const max = Math.max(1, Number(D().perDay) || 5) * 8;
      const list = unscheduled().slice().sort((a, b) => a.place.localeCompare(b.place) || a.ie.localeCompare(b.ie) || Production.dayNight(a.time).localeCompare(Production.dayNight(b.time)) || a.num - b.num);
      let day = null, total = 0;
      list.forEach((sc) => {
        if (!day || (total + sc.eighths > max && total > 0)) { day = addDay(); total = 0; }
        day.items.push({ k: 's', id: sc.id }); total += sc.eighths;
      });
      saver.changed();
    }

    // ---------- Drawing ----------
    function draw() {
      pane.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
      body.innerHTML = '';
      if (!ctx.scenes.length) {
        const box = h('div', 'soon');
        box.append(h('h1', '', t('mod_schedule')), h('p', '', t('bd_no_script')));
        const a = h('a', 'btn', t('go_to_script')); a.href = `#/p/${projectId}/script`; box.appendChild(a);
        body.appendChild(box); return;
      }
      const sched = scheduledIds();
      sum.textContent = t('sc_summary', { d: D().days.length, s: ctx.scenes.filter((sc) => sched.has(sc.id)).length, t: ctx.scenes.length });
      if (tab === 'dood') return drawDood();
      body.className = 'pm-body sc-body sc-board';
      const left = h('aside', 'sc-col sc-unsched');
      left.appendChild(h('h3', '', t('sc_unscheduled')));
      const ul = h('div', 'sc-list'); ul.dataset.day = '';
      const un = unscheduled();
      un.forEach((sc) => ul.appendChild(strip(sc, null)));
      if (!un.length) ul.appendChild(h('p', 'muted small pad', t('sc_all_scheduled')));
      dropZone(ul, null);
      left.appendChild(ul);
      const per = h('label', 'inline small muted sc-per');
      per.append(t('sc_per_day') + ' ');
      const pin = h('input'); pin.type = 'number'; pin.min = 1; pin.max = 20; pin.value = D().perDay || 5; pin.style.width = '64px';
      pin.onchange = () => { D().perDay = Math.max(1, Math.min(20, Number(pin.value) || 5)); saver.changed(); };
      per.appendChild(pin); left.appendChild(per);

      const right = h('div', 'sc-col sc-days');
      if (!D().days.length) right.appendChild(h('p', 'muted pad', t('sc_no_days')));
      D().days.forEach((d, n) => right.appendChild(dayCard(d, n)));
      body.append(left, right);
    }

    function strip(sc, day) {
      const el = h('div', 'strip ' + Production.stripClass(sc));
      el.draggable = !App.readOnly; el.dataset.key = sc.id;
      el.ondragstart = (e) => { e.dataTransfer.setData('text/plain', sc.id); e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging'); };
      el.ondragend = () => el.classList.remove('dragging');
      const ids = ctx.castIds(sc);
      el.append(
        h('span', 'st-num', sc.num),
        h('span', 'st-ie', sc.ie),
        h('span', 'st-dn', Production.dayNight(sc.time) || '—'),
        h('span', 'st-set', sc.place || sc.heading),
        h('span', 'st-syn', ctx.synopsis(sc)),
        h('span', 'st-pg', Production.pagesLabel(sc.eighths)),
        h('span', 'st-cast', ids.join(', ')),
      );
      el.title = `${sc.heading}\n${ctx.castOf(sc).map((n) => ctx.castList.find((c) => c.name === n).id + '. ' + n).join('\n')}`;
      el.appendChild(moveSelect(sc.id, day));
      return el;
    }
    function moveSelect(key, day) { // keyboard / phone alternative to dragging
      const s = h('select', 'st-move'); s.setAttribute('aria-label', t('sc_move_to'));
      s.appendChild(h('option', '', '⋯')).value = '__';
      s.appendChild(h('option', '', t('sc_unscheduled'))).value = '';
      D().days.forEach((d, i) => { const o = h('option', '', t('sc_day', { n: i + 1 })); o.value = d.id; if (day && d.id === day.id) o.disabled = true; s.appendChild(o); });
      s.onchange = () => { if (s.value !== '__') { moveItem(key, s.value || null); draw(); } };
      s.onmousedown = (e) => e.stopPropagation();
      return s;
    }
    function banner(item, day) {
      const el = h('div', 'strip strip-banner'); el.draggable = true; el.dataset.key = item.id;
      el.ondragstart = (e) => { e.dataTransfer.setData('text/plain', item.id); el.classList.add('dragging'); };
      el.ondragend = () => el.classList.remove('dragging');
      const inp = h('input', 'st-bn'); inp.value = item.text; inp.maxLength = 80; inp.placeholder = t('sc_banner_ph');
      inp.oninput = () => { item.text = inp.value; saver.changed(); };
      const x = h('button', 'icon', '✕'); x.title = t('remove'); x.onclick = () => { takeItem(item.id); saver.changed(); draw(); };
      el.append(inp, x);
      return el;
    }
    function dayCard(d, n) {
      const card = h('section', 'sc-day');
      const head = h('div', 'sc-day-head');
      head.appendChild(h('b', '', t('sc_day', { n: n + 1 })));
      const date = h('input'); date.type = 'date'; date.value = d.date || ''; date.setAttribute('aria-label', t('sc_date'));
      date.onchange = () => { d.date = date.value; saver.changed(); };
      const callL = h('label', 'inline small muted'); callL.append(t('sc_call') + ' ');
      const call = h('input'); call.type = 'time'; call.value = d.call || ''; call.onchange = () => { d.call = call.value; saver.changed(); };
      callL.appendChild(call);
      const e8 = dayEighths(d);
      const info = h('span', 'muted small', `${Production.pagesLabel(e8)} ${I18N.lang === 'af' ? 'bl.' : 'pg'} · ${d.items.filter((i) => i.k === 's').length} ${t('bd_scenes').toLowerCase()}`);
      const sp = h('span', 'grow');
      const bn = h('button', 'btn ghost small', '+ ' + t('sc_banner')); bn.onclick = () => { d.items.push({ k: 'b', id: Production.newId(), text: '' }); saver.changed(); draw(); const last = body.querySelectorAll(`.sc-day`)[n].querySelectorAll('.st-bn'); if (last.length) last[last.length - 1].focus(); };
      const del = h('button', 'icon', '🗑'); del.title = t('sc_delete_day');
      del.onclick = () => App.dialog(t('sc_delete_day'), h('p', '', t('sc_delete_day_confirm', { d: dayLabel(d) })), t('delete'), () => { D().days = D().days.filter((x) => x !== d); saver.changed(); draw(); }, true);
      head.append(date, callL, info, sp, bn, del);
      card.appendChild(head);
      const list = h('div', 'sc-list'); list.dataset.day = d.id;
      d.items.forEach((it) => {
        if (it.k === 'b') list.appendChild(banner(it, d));
        else if (ctx.byId[it.id]) list.appendChild(strip(ctx.byId[it.id], d));
      });
      if (!d.items.length) list.appendChild(h('p', 'sc-empty muted small', t('sc_drop')));
      dropZone(list, d.id);
      card.appendChild(list);
      return card;
    }
    function dropZone(list, dayId) {
      let marker = null;
      const indexAt = (y) => {
        const kids = [...list.querySelectorAll(':scope > .strip:not(.dragging)')];
        let i = 0; for (; i < kids.length; i++) { const r = kids[i].getBoundingClientRect(); if (y < r.top + r.height / 2) break; }
        return { i, kids };
      };
      list.ondragover = (e) => {
        e.preventDefault(); list.classList.add('over');
        const { i, kids } = indexAt(e.clientY);
        if (!marker) { marker = h('div', 'drop-mark'); }
        if (kids[i]) list.insertBefore(marker, kids[i]); else list.appendChild(marker);
      };
      list.ondragleave = (e) => { if (!list.contains(e.relatedTarget)) { list.classList.remove('over'); if (marker) marker.remove(); } };
      list.ondrop = (e) => {
        e.preventDefault(); list.classList.remove('over');
        const key = e.dataTransfer.getData('text/plain');
        if (marker) marker.remove();
        if (!key) return;
        // Work out the position among the items of the target day (banners count, the dragged item doesn't)
        let { i, kids } = indexAt(e.clientY);
        let index = i;
        if (dayId) {
          const d = D().days.find((x) => x.id === dayId);
          const before = kids[i] ? kids[i].dataset.key : null;
          const src = d.items.findIndex((x) => x.id === key);
          const visible = d.items.filter((x) => x.id !== key);
          index = before ? visible.findIndex((x) => x.id === before) : visible.length;
          if (src < 0 && index < 0) index = visible.length;
        }
        moveItem(key, dayId, index);
        draw();
      };
    }

    function doodRows() {
      const days = D().days;
      return ctx.castList.map((c) => {
        const works = days.map((d) => d.items.some((i) => i.k === 's' && ctx.byId[i.id] && ctx.castOf(ctx.byId[i.id]).includes(c.name)));
        const first = works.indexOf(true), last = works.lastIndexOf(true);
        const codes = works.map((w, i) => {
          if (first < 0 || i < first || i > last) return '';
          if (!w) return 'H';
          if (first === last) return 'SWF';
          return i === first ? 'SW' : i === last ? 'WF' : 'W';
        });
        return { c, codes, total: works.filter(Boolean).length };
      });
    }
    function drawDood() {
      body.className = 'pm-body sc-body sc-dood';
      if (!ctx.castList.length) { body.appendChild(h('p', 'muted pad', t('sc_no_cast'))); return; }
      const wrap = h('div', 'scroll');
      const tbl = h('table', 'dood');
      const hr = h('tr'); hr.appendChild(h('th', '', '#')); hr.appendChild(h('th', '', t('cs_character')));
      D().days.forEach((d, i) => { const th = h('th', ''); th.append(h('div', '', t('sc_day', { n: i + 1 })), h('small', 'muted', d.date ? Production.fmtDay(d.date) : '')); hr.appendChild(th); });
      hr.appendChild(h('th', '', t('dood_total')));
      tbl.appendChild(hr);
      doodRows().forEach(({ c, codes, total }) => {
        const tr = h('tr'); tr.append(h('td', 'num', c.id), h('td', '', c.name));
        codes.forEach((x) => tr.appendChild(h('td', 'code ' + (x ? 'c-' + x.toLowerCase() : ''), x)));
        tr.appendChild(h('td', 'num', total));
        tbl.appendChild(tr);
      });
      wrap.appendChild(tbl);
      body.append(wrap, h('p', 'muted small pad', t('dood_legend')));
    }

    // ---------- Print ----------
    function print() {
      const root = h('div', 'schp');
      if (tab === 'dood') {
        root.appendChild(h('h1', '', `${project.title} · ${t('sc_dood')}`));
        const tbl = h('table');
        const hr = h('tr'); ['#', t('cs_character'), ...D().days.map((d, i) => t('sc_day', { n: i + 1 }) + (d.date ? '\n' + d.date : '')), t('dood_total')].forEach((x) => hr.appendChild(h('th', '', x)));
        tbl.appendChild(hr);
        doodRows().forEach(({ c, codes, total }) => { const tr = h('tr'); [c.id, c.name, ...codes, total].forEach((x) => tr.appendChild(h('td', '', String(x)))); tbl.appendChild(tr); });
        root.append(tbl, h('p', '', t('dood_legend')));
        return Production.printNode(root, '@page { size: A4 landscape; margin: 12mm; }', `${project.title} - ${t('sc_dood')}`);
      }
      root.appendChild(h('h1', '', `${project.title} · ${t('sc_schedule_title')}`));
      D().days.forEach((d, n) => {
        root.appendChild(h('h2', '', `${dayLabel(d)}${d.call ? ' · ' + t('sc_call') + ' ' + d.call : ''} · ${Production.pagesLabel(dayEighths(d))} ${I18N.lang === 'af' ? 'bl.' : 'pg'}`));
        const tbl = h('table');
        d.items.forEach((it) => {
          const tr = h('tr');
          if (it.k === 'b') { const td = h('td', 'bn', it.text || '—'); td.colSpan = 7; tr.appendChild(td); tbl.appendChild(tr); return; }
          const sc = ctx.byId[it.id]; if (!sc) return;
          tr.className = Production.stripClass(sc);
          [sc.num, sc.ie, Production.dayNight(sc.time), sc.place || sc.heading, ctx.synopsis(sc), Production.pagesLabel(sc.eighths), ctx.castIds(sc).join(', ')].forEach((x) => tr.appendChild(h('td', '', String(x || ''))));
          tbl.appendChild(tr);
        });
        root.appendChild(tbl);
      });
      if (ctx.castList.length) {
        root.appendChild(h('h2', '', t('sc_cast_ids')));
        root.appendChild(h('p', '', ctx.castList.map((c) => `${c.id}. ${c.name}`).join('   ')));
      }
      Production.printNode(root, '@page { size: A4 landscape; margin: 12mm; }', `${project.title} - ${t('sc_schedule_title')}`);
    }

    pane.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => { tab = b.dataset.tab; draw(); }; });
    pane.querySelector('.sc-add').onclick = () => { addDay(); tab = 'board'; draw(); const days = body.querySelectorAll('.sc-day'); if (days.length) days[days.length - 1].scrollIntoView({ block: 'nearest' }); };
    pane.querySelector('.sc-auto').onclick = () => {
      if (!ctx || !unscheduled().length) return;
      App.dialog(t('sc_auto'), h('p', '', t('sc_auto_confirm', { n: D().perDay || 5 })), t('sc_auto'), () => { autoSchedule(); tab = 'board'; draw(); });
    };
    pane.querySelector('.sc-print').onclick = print;

    (async () => {
      body.appendChild(h('p', 'muted pad', t('loading')));
      try {
        [ctx] = await Promise.all([Production.loadPlanContext(projectId), saver.load(blank)]);
        if (!Array.isArray(D().days)) D().days = [];
        D().days.forEach((d) => { if (!Array.isArray(d.items)) d.items = []; });
      } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error pad', t('err_network'))); return; }
      draw();
    })();
    return { relabel() { I18N.apply(pane); if (ctx) draw(); }, flush: () => saver.flush(), destroy() { saver.flush(); } };
  }
  window.Schedule = { mount };
})();
