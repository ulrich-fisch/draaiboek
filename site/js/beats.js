// Draaiboek: beat board. Plan the story on index cards in columns (acts, sequences, episodes), then send cards to the
// script as scenes, or pull existing scenes in as cards. Cards that are in the script link to their scene.
// Data (doc kind 'beats'): { columns: [{ id, title }], cards: [{ id, col, title, heading, text, color, beat, sceneId }] }
// Card order = order in the cards array (per column).
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#64748b'];
  // Templates: columns, each with optional beat cards (beat = key for the name and hint)
  const TEMPLATES = {
    blank: [['bt_col_ideas', []]],
    three_act: [['bt_col_act1', ['inciting', 'plot1']], ['bt_col_act2', ['midpoint', 'plot2']], ['bt_col_act3', ['climax', 'resolution']]],
    save_cat: [['bt_col_act1', ['opening', 'theme', 'setup', 'catalyst', 'debate']], ['bt_col_act2a', ['break2', 'bstory', 'fun']], ['bt_col_act2b', ['midpoint_stc', 'badguys', 'alllost', 'darknight']], ['bt_col_act3', ['break3', 'finale', 'final']]],
    hero: [['bt_col_departure', ['ordinary', 'call', 'refusal', 'mentor', 'threshold']], ['bt_col_initiation', ['tests', 'approach', 'ordeal', 'reward']], ['bt_col_return', ['roadback', 'resurrection', 'elixir']]],
    tv: [['bt_col_teaser', []], ['bt_col_tv1', []], ['bt_col_tv2', []], ['bt_col_tv3', []], ['bt_col_tv4', []], ['bt_col_tag', []]],
  };

  function mount(pane, { projectId }) {
    const readOnly = !!(window.App && App.readOnly);
    pane.innerHTML = `
      <div class="pm">
        <div class="se-toolbar bt-toolbar">
          <div class="seg"><button data-v="board" data-i18n="bt_board"></button><button data-v="outline" data-i18n="bt_outline"></button></div>
          <button class="btn ghost small bt-col-add">+ <span data-i18n="bt_add_column"></span></button>
          <button class="btn ghost small bt-template">▤ <span data-i18n="bt_template"></span></button>
          <button class="btn ghost small bt-pull">⇠ <span data-i18n="bt_pull"></span></button>
          <button class="btn small bt-push">⇢ <span data-i18n="bt_push_all"></span></button>
          <span class="bt-sum small muted"></span>
          <div class="se-status"></div>
        </div>
        <div class="pm-body bt-body"></div>
      </div>`;
    I18N.apply(pane);
    if (readOnly) pane.querySelectorAll('.bt-col-add, .bt-template, .bt-pull, .bt-push').forEach((b) => { b.hidden = true; });
    const body = pane.querySelector('.bt-body');
    const saver = Production.docSaver(projectId, 'beats', pane.querySelector('.se-status'), () => draw());
    let scenes = [], view = 'board', drag = null;
    const D = () => saver.data;
    const sceneOf = (id) => scenes.find((sc) => sc.id === id) || null;
    const cardsIn = (col) => D().cards.filter((c) => c.col === col);
    const changed = () => { saver.changed(); draw(); };

    // ---------- Script: send cards in, pull scenes out ----------
    async function loadScript() {
      const r = await Store.loadDoc(projectId, 'script');
      const doc = r.data && Array.isArray(r.data.elements) ? r.data : { titlePage: {}, elements: [], settings: {}, revision: null };
      return { doc, version: r.version || 0 };
    }
    // Insert the given cards (in board order) as scenes; each goes after the scene of the closest earlier card that is in the script
    async function sendToScript(list, open) {
      if (readOnly || !list.length) return;
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          const { doc, version } = await loadScript();
          const els = doc.elements;
          if (els.length === 1 && !String(els[0].x || '').trim()) els.length = 0; // an empty new script
          const order = boardOrder();
          const ids = new Set(els.filter((e) => e.t === 'scene' && e.id).map((e) => e.id));
          const added = [], fresh = new Map(); // cards placed in this round count as "in the script" for the next ones
          const sidOf = (card) => fresh.get(card) || card.sceneId;
          list.forEach((card) => {
            if (card.sceneId && ids.has(card.sceneId)) return;
            const pos = order.indexOf(card);
            // after the previous card already in the script...
            let at = -1;
            for (let k = pos - 1; k >= 0 && at < 0; k--) { const sid = sidOf(order[k]); if (sid && ids.has(sid)) at = endOfScene(els, sid); }
            // ...or before the next one, or at the end
            if (at < 0) { for (let k = pos + 1; k < order.length && at < 0; k++) { const sid = sidOf(order[k]); if (sid && ids.has(sid)) at = els.findIndex((e) => e.id === sid); } }
            if (at < 0) at = els.length;
            const id = Production.newId();
            const head = (card.heading || '').trim() || (card.title || t('bt_untitled')).toUpperCase();
            const block = [{ t: 'scene', x: head, id }];
            if ((card.text || '').trim()) block.push({ t: 'action', x: card.text.trim() });
            els.splice(at, 0, ...block);
            ids.add(id); fresh.set(card, id);
            added.push([card, id]);
          });
          if (!added.length) break;
          try {
            await Store.saveDoc(projectId, 'script', doc, version);
            added.forEach(([card, id]) => { card.sceneId = id; });
            scenes = Fountain.scenes(doc);
            saver.changed(); draw();
            Production.toast(added.length === 1 ? t('bt_sent1', { n: (sceneOf(added[0][1]) || {}).num || '' }) : t('bt_sent', { n: added.length }));
            if (open) openInScript(added[0][1]);
            return;
          } catch (e) { if (e.status !== 409 || attempt) throw e; } // someone saved the script meanwhile: try once more on the new version
        }
        if (open && list[0].sceneId) openInScript(list[0].sceneId);
      } catch (e) { Production.toast(Production.errText(e)); }
    }
    function endOfScene(els, sid) {
      let i = els.findIndex((e) => e.id === sid); if (i < 0) return els.length;
      for (i += 1; i < els.length; i++) if (els[i].t === 'scene') return i;
      return els.length;
    }
    function openInScript(sceneId) {
      try { sessionStorage.setItem('draaiboek_goto', sceneId); } catch (e) { /* ignore */ }
      location.hash = `#/p/${projectId}/script`;
    }
    // Scenes in the script that no card points to become cards (in script order)
    async function pullFromScript() {
      if (readOnly) return;
      const linked = new Set(D().cards.map((c) => c.sceneId).filter(Boolean));
      const todo = scenes.filter((sc) => sc.id && !linked.has(sc.id));
      if (!todo.length) { Production.toast(t('bt_pull_none')); return; }
      let bd = {};
      try { const r = await Store.loadDoc(projectId, 'breakdown'); bd = (r.data && r.data.scenes) || {}; } catch (e) { /* synopsis is optional */ }
      // Into a "Scenes" column (made if needed), from where they can be dragged into place
      let target = D().columns.find((c) => c.fromScript) || (D().columns.length === 1 && !cardsIn(D().columns[0].id).length ? D().columns[0] : null);
      if (!target) { target = { id: Production.newId(), title: t('bt_col_scenes'), fromScript: true }; D().columns.push(target); }
      const col = target.id;
      todo.forEach((sc) => {
        const first = sc.els.find((el) => el.t === 'action' && el.x.trim());
        const syn = ((bd[sc.id] || {}).synopsis || '').trim() || (first ? first.x.trim().slice(0, 240) : '');
        D().cards.push({ id: Production.newId(), col, title: sc.place || sc.heading, heading: sc.heading, text: syn, color: '', sceneId: sc.id });
      });
      changed();
      Production.toast(todo.length === 1 ? t('bt_pulled1') : t('bt_pulled', { n: todo.length }));
    }
    const boardOrder = () => D().columns.flatMap((col) => cardsIn(col.id));

    // ---------- Drawing ----------
    function draw() {
      pane.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.v === view));
      const cards = D().cards, inScript = cards.filter((c) => c.sceneId && sceneOf(c.sceneId)).length;
      pane.querySelector('.bt-sum').textContent = cards.length ? t('bt_summary', { n: cards.length, s: inScript }) : '';
      pane.querySelector('.bt-push').disabled = !cards.some((c) => !(c.sceneId && sceneOf(c.sceneId)));
      body.innerHTML = '';
      if (!D().columns.length) return drawEmpty();
      if (view === 'outline') return drawOutline();
      body.className = 'pm-body bt-body';
      const board = h('div', 'bt-board');
      D().columns.forEach((col) => board.appendChild(column(col)));
      if (!readOnly) { const add = h('button', 'bt-col-new', '+ ' + t('bt_add_column')); add.type = 'button'; add.onclick = addColumn; board.appendChild(add); }
      body.appendChild(board);
    }
    function drawEmpty() {
      body.className = 'pm-body bt-body';
      const box = h('div', 'soon bt-empty');
      box.append(h('h1', '', t('mod_beats')), h('p', '', t('bt_empty')));
      if (!readOnly) {
        const grid = h('div', 'bt-tpls');
        Object.keys(TEMPLATES).forEach((k) => { const b = h('button', 'bt-tpl'); b.type = 'button'; b.append(h('b', '', t('bt_tpl_' + k)), h('small', '', t('bt_tpl_' + k + '_d'))); b.onclick = () => applyTemplate(k); grid.appendChild(b); });
        box.appendChild(grid);
        if (scenes.length) { const p = h('button', 'btn ghost', '⇠ ' + t('bt_pull')); p.type = 'button'; p.onclick = pullFromScript; box.appendChild(p); }
      }
      body.appendChild(box);
    }
    function column(col) {
      const el = h('section', 'bt-col'); el.dataset.col = col.id;
      const head = h('div', 'bt-colhead');
      const title = h('input', 'bt-coltitle'); title.value = col.title; title.maxLength = 60; title.readOnly = readOnly; title.setAttribute('aria-label', t('bt_column'));
      title.onchange = () => { col.title = title.value.trim() || col.title; saver.changed(); };
      title.onkeydown = (e) => { if (e.key === 'Enter') title.blur(); };
      head.append(title, h('span', 'bt-count', String(cardsIn(col.id).length)));
      if (!readOnly) {
        const menu = h('button', 'icon', '⋯'); menu.type = 'button'; menu.title = t('bt_column_menu');
        menu.onclick = () => columnMenu(col);
        head.appendChild(menu);
      }
      el.appendChild(head);
      const list = h('div', 'bt-cards'); list.dataset.col = col.id;
      cardsIn(col.id).forEach((c) => list.appendChild(cardEl(c)));
      el.appendChild(list);
      if (!readOnly) {
        const quick = h('input', 'bt-quick'); quick.placeholder = '+ ' + t('bt_add_card');
        quick.onkeydown = (e) => {
          if (e.key === 'Enter' && quick.value.trim()) {
            D().cards.push({ id: Production.newId(), col: col.id, title: quick.value.trim().slice(0, 120), heading: '', text: '', color: '' });
            saver.changed(); draw();
            const again = body.querySelector(`.bt-col[data-col="${col.id}"] .bt-quick`); if (again) again.focus();
          }
        };
        el.appendChild(quick);
        // Drop target
        list.addEventListener('dragover', (e) => { if (!drag) return; e.preventDefault(); placeMarker(list, e.clientY); });
        list.addEventListener('dragleave', (e) => { if (!list.contains(e.relatedTarget)) clearMarker(); });
        list.addEventListener('drop', (e) => { e.preventDefault(); dropAt(col.id, list, e.clientY); });
      }
      return el;
    }
    function cardEl(c) {
      const sc = c.sceneId ? sceneOf(c.sceneId) : null;
      const el = h('article', 'bt-card' + (c.beat && !(c.text || '').trim() ? ' hint' : ''));
      el.dataset.id = c.id;
      if (c.color) el.style.setProperty('--c', c.color);
      el.appendChild(h('b', 'bt-title', c.title || t('bt_untitled')));
      const heading = sc ? sc.heading : c.heading;
      if (heading) el.appendChild(h('div', 'bt-heading', heading));
      const txt = (c.text || '').trim() || (c.beat ? t('bt_hint_' + c.beat) : '');
      if (txt) el.appendChild(h('p', 'bt-text', txt));
      const foot = h('div', 'bt-foot');
      if (sc) { const a = h('button', 'bt-link', t('bt_in_script', { n: sc.num })); a.type = 'button'; a.title = t('bt_open_script'); a.onclick = (e) => { e.stopPropagation(); openInScript(sc.id); }; foot.appendChild(a); }
      else if (c.sceneId) foot.appendChild(h('span', 'bt-lost', t('bt_scene_gone')));
      else if (!readOnly) { const s = h('button', 'bt-send', '⇢ ' + t('bt_send')); s.type = 'button'; s.title = t('bt_send_hint'); s.onclick = (e) => { e.stopPropagation(); sendToScript([c]); }; foot.appendChild(s); }
      if (foot.firstChild) el.appendChild(foot);
      el.onclick = () => editCard(c);
      if (!readOnly) {
        el.draggable = true;
        el.addEventListener('dragstart', (e) => { drag = c; el.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', c.id); } catch (er) { /* ignore */ } });
        el.addEventListener('dragend', () => { drag = null; el.classList.remove('dragging'); clearMarker(); });
      }
      return el;
    }
    let marker = null;
    function indexAt(list, y) { const cards = [...list.querySelectorAll('.bt-card:not(.dragging)')]; const i = cards.findIndex((el) => { const r = el.getBoundingClientRect(); return y < r.top + r.height / 2; }); return i < 0 ? cards.length : i; }
    function placeMarker(list, y) {
      if (!marker) marker = h('div', 'bt-marker');
      const cards = [...list.querySelectorAll('.bt-card:not(.dragging)')], i = indexAt(list, y);
      if (cards[i]) list.insertBefore(marker, cards[i]); else list.appendChild(marker);
    }
    function clearMarker() { if (marker) marker.remove(); }
    function dropAt(colId, list, y) {
      const c = drag; clearMarker(); if (!c) return;
      const i = indexAt(list, y);
      const others = cardsIn(colId).filter((x) => x !== c);
      const all = D().cards.filter((x) => x !== c);
      const before = others[i];
      c.col = colId;
      const at = before ? all.indexOf(before) : (others.length ? all.indexOf(others[others.length - 1]) + 1 : all.length);
      all.splice(at, 0, c);
      D().cards = all; drag = null;
      changed();
    }
    function drawOutline() {
      body.className = 'pm-body bt-body bt-outline-wrap';
      const box = h('div', 'bt-outline');
      let n = 0;
      D().columns.forEach((col) => {
        box.appendChild(h('h2', '', col.title));
        const list = cardsIn(col.id);
        if (!list.length) box.appendChild(h('p', 'muted small', t('bt_col_empty')));
        list.forEach((c) => {
          n += 1;
          const sc = c.sceneId ? sceneOf(c.sceneId) : null;
          const row = h('div', 'bt-orow'); if (c.color) row.style.setProperty('--c', c.color);
          row.append(h('span', 'bt-onum', String(n)));
          const main = h('div', 'bt-omain');
          main.append(h('b', '', c.title || t('bt_untitled')));
          if (sc || c.heading) main.appendChild(h('div', 'bt-heading', sc ? sc.heading : c.heading));
          const txt = (c.text || '').trim(); if (txt) main.appendChild(h('p', '', txt));
          row.appendChild(main);
          row.appendChild(h('span', 'bt-ostate' + (sc ? ' ok' : ''), sc ? t('bt_in_script', { n: sc.num }) : '—'));
          row.onclick = () => editCard(c);
          box.appendChild(row);
        });
      });
      body.appendChild(box);
    }

    // ---------- Editing ----------
    function editCard(c) {
      const isNew = !D().cards.includes(c);
      const sc = c.sceneId ? sceneOf(c.sceneId) : null;
      const f = h('div', 'form');
      const lbl = (k, el) => { const l = h('label'); l.append(h('span', '', t(k)), el); f.appendChild(l); return el; };
      const title = lbl('bt_card_title', h('input')); title.value = c.title || ''; title.maxLength = 120; title.placeholder = c.beat ? t('bt_beat_' + c.beat) : '';
      const heading = lbl('bt_card_heading', h('input')); heading.value = sc ? sc.heading : c.heading || ''; heading.maxLength = 120; heading.placeholder = t('bt_heading_ph'); heading.disabled = !!sc;
      if (sc) f.appendChild(h('p', 'muted small', t('bt_heading_from_script')));
      const text = lbl('bt_card_text', h('textarea')); text.rows = 4; text.value = c.text || ''; text.maxLength = 2000; text.placeholder = c.beat ? t('bt_hint_' + c.beat) : t('bt_text_ph');
      const colSel = lbl('bt_column', h('select')); D().columns.forEach((col) => { const o = h('option', '', col.title); o.value = col.id; colSel.appendChild(o); }); colSel.value = c.col;
      const sw = h('div', 'pl-swatches'); let color = c.color || '';
      ['', ...COLORS].forEach((col) => { const b = h('button', 'pl-sw' + (col === color ? ' on' : '') + (col ? '' : ' none')); b.type = 'button'; if (col) b.style.background = col; b.title = col ? '' : t('bt_no_color'); b.onclick = () => { color = col; sw.querySelectorAll('.pl-sw').forEach((y) => y.classList.toggle('on', y === b)); }; sw.appendChild(b); });
      const lc = h('label'); lc.append(h('span', '', t('pl_job_color')), sw); f.appendChild(lc);
      let close = null;
      const read = () => Object.assign(c, { title: title.value.trim().slice(0, 120), heading: sc ? c.heading : heading.value.trim().slice(0, 120), text: text.value.slice(0, 2000), col: colSel.value, color });
      const acts = h('div', 'rq-actions');
      if (!readOnly) {
        if (sc) { const o = h('button', 'btn small', '↗ ' + t('bt_open_script')); o.type = 'button'; o.onclick = () => { read(); if (isNew) D().cards.push(c); saver.changed(); close(); openInScript(sc.id); }; acts.appendChild(o); }
        else { const s = h('button', 'btn small', '⇢ ' + t('bt_send_open')); s.type = 'button'; s.onclick = async () => { read(); if (isNew) D().cards.push(c); close(); await sendToScript([c], true); }; acts.appendChild(s); }
        if (c.sceneId) { const u = h('button', 'btn ghost small', t('bt_unlink')); u.type = 'button'; u.title = t('bt_unlink_hint'); u.onclick = () => { read(); delete c.sceneId; changed(); close(); }; acts.appendChild(u); }
        if (!isNew) { const d = h('button', 'btn ghost small danger-text', t('bt_delete')); d.type = 'button'; d.onclick = () => { D().cards = D().cards.filter((x) => x !== c); changed(); close(); }; acts.appendChild(d); }
      } else { [title, heading, text, colSel].forEach((x) => { x.disabled = true; }); if (sc) { const o = h('button', 'btn small', '↗ ' + t('bt_open_script')); o.type = 'button'; o.onclick = () => { close(); openInScript(sc.id); }; acts.appendChild(o); } }
      if (acts.firstChild) f.appendChild(acts);
      if (sc) f.appendChild(h('p', 'muted small', t('bt_linked_note')));
      close = App.dialog(t('bt_card'), f, readOnly ? t('back') : t('save'), () => { if (readOnly) return; read(); if (isNew) D().cards.push(c); changed(); });
      setTimeout(() => (c.title ? text : title).focus(), 40);
    }
    function columnMenu(col) {
      const f = h('div', 'form');
      const n = cardsIn(col.id).length;
      const idx = D().columns.indexOf(col);
      const row = h('div', 'rq-actions');
      const mv = (d) => { const i = D().columns.indexOf(col), j = i + d; if (j < 0 || j >= D().columns.length) return; D().columns.splice(i, 1); D().columns.splice(j, 0, col); changed(); close(); };
      const left = h('button', 'btn ghost small', '← ' + t('bt_move_left')); left.type = 'button'; left.disabled = idx === 0; left.onclick = () => mv(-1);
      const right = h('button', 'btn ghost small', t('bt_move_right') + ' →'); right.type = 'button'; right.disabled = idx === D().columns.length - 1; right.onclick = () => mv(1);
      const send = h('button', 'btn ghost small', '⇢ ' + t('bt_send_column')); send.type = 'button'; send.disabled = !cardsIn(col.id).some((c) => !(c.sceneId && sceneOf(c.sceneId))); send.onclick = () => { close(); sendToScript(cardsIn(col.id)); };
      const del = h('button', 'btn ghost small danger-text', t('bt_delete_column')); del.type = 'button';
      del.onclick = () => {
        close();
        const go = () => { D().cards = D().cards.filter((c) => c.col !== col.id); D().columns = D().columns.filter((x) => x !== col); changed(); };
        if (!n) go(); else App.dialog(t('bt_delete_column'), h('p', '', t('bt_delete_column_confirm', { c: col.title, n })), t('delete'), go, true);
      };
      row.append(left, right, send, del); f.appendChild(row);
      const close = App.dialog(col.title, f, t('back'), () => {});
      close.el.querySelector('.modal-actions .btn.ghost').hidden = true;
    }
    function addColumn() {
      D().columns.push({ id: Production.newId(), title: t('bt_new_column', { n: D().columns.length + 1 }) });
      changed();
      const inputs = body.querySelectorAll('.bt-coltitle'); const last = inputs[inputs.length - 1]; if (last) { last.focus(); last.select(); }
    }
    function applyTemplate(k) {
      const go = () => {
        const cols = TEMPLATES[k].map(([key, beats]) => ({ id: Production.newId(), title: t(key), beats }));
        cols.forEach((c) => { D().columns.push({ id: c.id, title: c.title }); c.beats.forEach((b) => D().cards.push({ id: Production.newId(), col: c.id, title: t('bt_beat_' + b), heading: '', text: '', color: '', beat: b })); });
        changed();
      };
      go();
    }
    function templateDialog() {
      const f = h('div', 'form');
      f.appendChild(h('p', 'muted small', t('bt_template_add')));
      const grid = h('div', 'bt-tpls');
      let close = null;
      Object.keys(TEMPLATES).forEach((k) => { const b = h('button', 'bt-tpl'); b.type = 'button'; b.append(h('b', '', t('bt_tpl_' + k)), h('small', '', t('bt_tpl_' + k + '_d'))); b.onclick = () => { close(); applyTemplate(k); }; grid.appendChild(b); });
      f.appendChild(grid);
      close = App.dialog(t('bt_template'), f, t('back'), () => {});
      close.el.querySelector('.modal-actions .btn.ghost').hidden = true;
      close.el.classList.add('wide');
    }

    pane.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => { view = b.dataset.v; draw(); }; });
    pane.querySelector('.bt-col-add').onclick = addColumn;
    pane.querySelector('.bt-template').onclick = templateDialog;
    pane.querySelector('.bt-pull').onclick = pullFromScript;
    pane.querySelector('.bt-push').onclick = () => sendToScript(boardOrder().filter((c) => !(c.sceneId && sceneOf(c.sceneId))));

    (async () => {
      body.appendChild(h('p', 'muted pad', t('loading')));
      try {
        [scenes] = await Promise.all([Production.loadScenes(projectId), saver.load(() => ({ columns: [], cards: [] }))]);
        if (!Array.isArray(D().columns)) D().columns = [];
        if (!Array.isArray(D().cards)) D().cards = [];
      } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error pad', t('err_network'))); return; }
      draw();
    })();

    return {
      relabel() { I18N.apply(pane); if (saver.data) draw(); },
      flush: () => saver.flush(),
      destroy() { saver.flush(); },
    };
  }
  window.BeatBoard = { mount };
})();
