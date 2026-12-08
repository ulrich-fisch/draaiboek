// Draaiboek: beat board. Plan the story on index cards in columns (acts, sequences, episodes), then send cards to the
// script as scenes, or pull existing scenes in as cards. Cards that are in the script link to their scene.
// Writer aids per card: emotional value (-5…+5, the Save the Cat "+/-" charge), conflict (who >< who), mood, characters,
// story thread (A/B/C…), status, estimated pages and private notes. Views: board, outline and the emotional arc.
// Data (doc kind 'beats'): { columns: [{ id, title, color }], cards: [{ id, col, title, heading, text, color, beat, sceneId,
//   value, conflict, mood, chars: [], thread, status, pages, notes }], threads: [{ id, name, color }],
//   story: { logline, theme, genre, want, need, antagonist, target } }   Card order = order in the cards array.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#64748b'];
  const MOODS = { tense: '😬', hopeful: '🌅', funny: '😂', sad: '😢', romantic: '❤️', scary: '😱', angry: '😠', calm: '😌', triumphant: '🏆', mysterious: '🕵️' };
  const STATUSES = ['idea', 'outline', 'draft', 'done'];
  const DEFAULT_THREADS = () => [{ id: 'A', name: t('bt_thread_a'), color: '#6366f1' }, { id: 'B', name: t('bt_thread_b'), color: '#ec4899' }, { id: 'C', name: t('bt_thread_c'), color: '#10b981' }];
  // Templates: columns, each with optional beat cards (beat = key for the name and hint)
  const TEMPLATES = {
    blank: [['bt_col_ideas', []]],
    three_act: [['bt_col_act1', ['inciting', 'plot1']], ['bt_col_act2', ['midpoint', 'plot2']], ['bt_col_act3', ['climax', 'resolution']]],
    save_cat: [['bt_col_act1', ['opening', 'theme', 'setup', 'catalyst', 'debate']], ['bt_col_act2a', ['break2', 'bstory', 'fun']], ['bt_col_act2b', ['midpoint_stc', 'badguys', 'alllost', 'darknight']], ['bt_col_act3', ['break3', 'finale', 'final']]],
    hero: [['bt_col_departure', ['ordinary', 'call', 'refusal', 'mentor', 'threshold']], ['bt_col_initiation', ['tests', 'approach', 'ordeal', 'reward']], ['bt_col_return', ['roadback', 'resurrection', 'elixir']]],
    tv: [['bt_col_teaser', []], ['bt_col_tv1', []], ['bt_col_tv2', []], ['bt_col_tv3', []], ['bt_col_tv4', []], ['bt_col_tag', []]],
  };
  const TEMPLATE_COLORS = ['#6366f1', '#0ea5e9', '#f59e0b', '#ef4444', '#10b981', '#8b5cf6'];
  const num = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
  const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const fmtPages = (p) => (window.Fountain && Fountain.fmtPages ? Fountain.fmtPages(p) : String(Math.round(p * 8) / 8));

  function mount(pane, { projectId }) {
    const readOnly = !!(window.App && App.readOnly);
    pane.innerHTML = `
      <div class="pm">
        <div class="se-toolbar bt-toolbar">
          <div class="seg bt-views"><button data-v="board" data-i18n="bt_board"></button><button data-v="outline" data-i18n="bt_outline"></button><button data-v="arc" data-i18n="bt_arc"></button></div>
          <button class="btn ghost small bt-story">★ <span data-i18n="bt_story"></span></button>
          <button class="btn ghost small bt-col-add">+ <span data-i18n="bt_add_column"></span></button>
          <button class="btn ghost small bt-template">▤ <span data-i18n="bt_template"></span></button>
          <button class="btn ghost small bt-pull">⇠ <span data-i18n="bt_pull"></span></button>
          <button class="btn small bt-push">⇢ <span data-i18n="bt_push_all"></span></button>
          <span class="bt-sum small muted"></span>
          <div class="se-status"></div>
        </div>
        <div class="bt-filters" hidden>
          <input type="search" class="bt-q" data-i18n-ph="bt_search">
          <select class="bt-fch"></select><select class="bt-fth"></select><select class="bt-fmood"></select>
          <button class="btn ghost small bt-fclear" data-i18n="bt_clear"></button>
          <span class="bt-fcount small muted"></span>
        </div>
        <div class="pm-body bt-body"></div>
      </div>`;
    I18N.apply(pane);
    if (readOnly) pane.querySelectorAll('.bt-col-add, .bt-template, .bt-pull, .bt-push').forEach((b) => { b.hidden = true; });
    const body = pane.querySelector('.bt-body'), filterBar = pane.querySelector('.bt-filters');
    const saver = Production.docSaver(projectId, 'beats', pane.querySelector('.se-status'), () => draw());
    let scenes = [], view = 'board', drag = null, scriptChars = [];
    const filt = { q: '', ch: '', th: '', mood: '' };
    const D = () => saver.data;
    const sceneOf = (id) => scenes.find((sc) => sc.id === id) || null;
    const cardsIn = (col) => D().cards.filter((c) => c.col === col);
    const colOf = (id) => D().columns.find((c) => c.id === id) || {};
    const threadOf = (id) => (D().threads || []).find((x) => x.id === id) || null;
    const colorOf = (c) => c.color || colOf(c.col).color || '';
    const changed = () => { saver.changed(); draw(); };
    const boardOrder = () => D().columns.flatMap((col) => cardsIn(col.id));
    // Pages: the real scene length once the card is in the script, otherwise the writer's estimate
    const pagesOf = (c) => { const sc = c.sceneId ? sceneOf(c.sceneId) : null; return sc ? sc.pages : num(c.pages) || 0; };
    const allChars = () => [...new Set([...scriptChars, ...D().cards.flatMap((c) => c.chars || [])])].sort();
    function matches(c) {
      if (filt.ch && !(c.chars || []).includes(filt.ch)) return false;
      if (filt.th && c.thread !== filt.th) return false;
      if (filt.mood && c.mood !== filt.mood) return false;
      if (filt.q) { const q = filt.q.toLowerCase(); if (![c.title, c.heading, c.text, c.notes, c.conflict].some((x) => String(x || '').toLowerCase().includes(q))) return false; }
      return true;
    }
    const filtering = () => !!(filt.q || filt.ch || filt.th || filt.mood);
    // The emotional change from the previous card that has a value (Save the Cat: every scene should turn)
    function shiftOf(c) {
      const v = num(c.value); if (v === null) return null;
      const order = boardOrder(); const i = order.indexOf(c);
      for (let k = i - 1; k >= 0; k--) { const p = num(order[k].value); if (p !== null) return v - p; }
      return null;
    }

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
            let at = -1;
            for (let k = pos - 1; k >= 0 && at < 0; k--) { const sid = sidOf(order[k]); if (sid && ids.has(sid)) at = endOfScene(els, sid); }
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
            added.forEach(([card, id]) => { card.sceneId = id; if (!card.status || card.status === 'idea' || card.status === 'outline') card.status = 'draft'; });
            scenes = Fountain.scenes(doc);
            saver.changed(); draw();
            try { await saver.flush(); } catch (e) { /* the normal autosave will retry */ } // save the card-to-scene links straight away
            Production.toast(added.length === 1 ? t('bt_sent1', { n: (sceneOf(added[0][1]) || {}).num || '' }) : t('bt_sent', { n: added.length }));
            if (open) openInScript(added[0][1]);
            return;
          } catch (e) { if (e.status !== 409 || attempt) throw e; } // someone saved the script meanwhile: try once more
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
    async function pullFromScript() {
      if (readOnly) return;
      const linked = new Set(D().cards.map((c) => c.sceneId).filter(Boolean));
      const todo = scenes.filter((sc) => sc.id && !linked.has(sc.id));
      if (!todo.length) { Production.toast(t('bt_pull_none')); return; }
      let bd = {};
      try { const r = await Store.loadDoc(projectId, 'breakdown'); bd = (r.data && r.data.scenes) || {}; } catch (e) { /* synopsis is optional */ }
      let target = D().columns.find((c) => c.fromScript) || (D().columns.length === 1 && !cardsIn(D().columns[0].id).length ? D().columns[0] : null);
      if (!target) { target = { id: Production.newId(), title: t('bt_col_scenes'), fromScript: true, color: '#64748b' }; D().columns.push(target); }
      todo.forEach((sc) => {
        const first = sc.els.find((el) => el.t === 'action' && el.x.trim());
        const syn = ((bd[sc.id] || {}).synopsis || '').trim() || (first ? first.x.trim().slice(0, 240) : '');
        D().cards.push({ id: Production.newId(), col: target.id, title: sc.place || sc.heading, heading: sc.heading, text: syn, color: '', sceneId: sc.id, chars: sc.chars.slice(0, 12), status: 'draft' });
      });
      changed();
      Production.toast(todo.length === 1 ? t('bt_pulled1') : t('bt_pulled', { n: todo.length }));
    }

    // ---------- Drawing ----------
    function draw() {
      pane.querySelectorAll('.bt-views button').forEach((b) => b.classList.toggle('on', b.dataset.v === view));
      const cards = D().cards, inScript = cards.filter((c) => c.sceneId && sceneOf(c.sceneId)).length;
      const pages = cards.reduce((a, c) => a + pagesOf(c), 0), target = num((D().story || {}).target);
      pane.querySelector('.bt-sum').textContent = cards.length ? t('bt_summary', { n: cards.length, s: inScript }) + (pages || target ? ' · ' + (target ? t('bt_pages_of', { p: fmtPages(pages), t: target }) : t('bt_pages', { p: fmtPages(pages) })) : '') : '';
      pane.querySelector('.bt-push').disabled = !cards.some((c) => !(c.sceneId && sceneOf(c.sceneId)));
      drawFilters();
      body.innerHTML = '';
      if (!D().columns.length) return drawEmpty();
      if (view === 'outline') return drawOutline();
      if (view === 'arc') return drawArc();
      body.className = 'pm-body bt-body';
      const board = h('div', 'bt-board');
      D().columns.forEach((col) => board.appendChild(column(col)));
      if (!readOnly) { const add = h('button', 'bt-col-new', '+ ' + t('bt_add_column')); add.type = 'button'; add.onclick = addColumn; board.appendChild(add); }
      body.appendChild(board);
    }
    function drawFilters() {
      filterBar.hidden = !D().cards.length;
      const fill = (sel, first, items, val) => { sel.innerHTML = ''; sel.appendChild(h('option', '', first)).value = ''; items.forEach(([v, l]) => { const o = h('option', '', l); o.value = v; sel.appendChild(o); }); sel.value = val; };
      fill(pane.querySelector('.bt-fch'), t('bt_f_char'), allChars().map((n) => [n, n]), filt.ch);
      fill(pane.querySelector('.bt-fth'), t('bt_f_thread'), (D().threads || []).map((x) => [x.id, `${x.id} · ${x.name}`]), filt.th);
      fill(pane.querySelector('.bt-fmood'), t('bt_f_mood'), Object.keys(MOODS).map((m) => [m, `${MOODS[m]} ${t('bt_mood_' + m)}`]), filt.mood);
      const q = pane.querySelector('.bt-q'); if (document.activeElement !== q) q.value = filt.q;
      pane.querySelector('.bt-fclear').hidden = !filtering();
      const n = D().cards.filter(matches).length;
      pane.querySelector('.bt-fcount').textContent = filtering() ? t('bt_f_count', { n, all: D().cards.length }) : '';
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
      if (col.color) el.style.setProperty('--cc', col.color);
      const head = h('div', 'bt-colhead');
      const title = h('input', 'bt-coltitle'); title.value = col.title; title.maxLength = 60; title.readOnly = readOnly; title.setAttribute('aria-label', t('bt_column'));
      title.onchange = () => { col.title = title.value.trim() || col.title; saver.changed(); };
      title.onkeydown = (e) => { if (e.key === 'Enter') title.blur(); };
      const list0 = cardsIn(col.id), pages = list0.reduce((a, c) => a + pagesOf(c), 0);
      const count = h('span', 'bt-count', String(list0.length)); count.title = t('bt_col_stats', { n: list0.length, p: fmtPages(pages) });
      head.append(title, count);
      if (pages) head.appendChild(h('span', 'bt-colpages', fmtPages(pages) + ' ' + t('bt_p')));
      if (!readOnly) { const menu = h('button', 'icon', '⋯'); menu.type = 'button'; menu.title = t('bt_column_menu'); menu.onclick = () => columnMenu(col); head.appendChild(menu); }
      el.appendChild(head);
      const list = h('div', 'bt-cards'); list.dataset.col = col.id;
      list0.forEach((c) => list.appendChild(cardEl(c)));
      el.appendChild(list);
      if (!readOnly) {
        const quick = h('input', 'bt-quick'); quick.placeholder = '+ ' + t('bt_add_card');
        quick.onkeydown = (e) => {
          if (e.key === 'Enter' && quick.value.trim()) {
            D().cards.push({ id: Production.newId(), col: col.id, title: quick.value.trim().slice(0, 120), heading: '', text: '', color: '', status: 'idea', chars: [] });
            saver.changed(); draw();
            const again = body.querySelector(`.bt-col[data-col="${col.id}"] .bt-quick`); if (again) again.focus();
          }
        };
        el.appendChild(quick);
        list.addEventListener('dragover', (e) => { if (!drag) return; e.preventDefault(); placeMarker(list, e.clientY); });
        list.addEventListener('dragleave', (e) => { if (!list.contains(e.relatedTarget)) clearMarker(); });
        list.addEventListener('drop', (e) => { e.preventDefault(); dropAt(col.id, list, e.clientY); });
      }
      return el;
    }
    // The small badges on a card: thread, mood, emotional value (+ how much it turned), status
    function badges(c) {
      const row = h('div', 'bt-badges');
      const th = threadOf(c.thread);
      if (th) { const b = h('span', 'bt-thread', th.id); b.style.background = th.color; b.title = th.name; row.appendChild(b); }
      if (c.mood && MOODS[c.mood]) { const m = h('span', 'bt-mood', MOODS[c.mood]); m.title = t('bt_mood_' + c.mood); row.appendChild(m); }
      const v = num(c.value);
      if (v !== null) {
        const p = h('span', 'bt-val ' + (v > 0 ? 'pos' : v < 0 ? 'neg' : 'zero'), (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v));
        const s = shiftOf(c);
        p.title = t('bt_value_t', { v: (v > 0 ? '+' : '') + v }) + (s === null ? '' : s === 0 ? '\n' + t('bt_flat') : '\n' + t('bt_shift', { s: (s > 0 ? '+' : '') + s }));
        if (s === 0) { p.classList.add('flat'); p.textContent += ' ='; } else if (s !== null) p.textContent += s > 0 ? ' ↗' : ' ↘';
        row.appendChild(p);
      }
      if (c.status) { const st = h('span', 'bt-status st-' + c.status, t('bt_st_' + c.status)); row.appendChild(st); }
      return row;
    }
    function cardEl(c) {
      const sc = c.sceneId ? sceneOf(c.sceneId) : null;
      const el = h('article', 'bt-card' + (c.beat && !(c.text || '').trim() ? ' hint' : '') + (filtering() && !matches(c) ? ' dim' : ''));
      el.dataset.id = c.id;
      const col = colorOf(c); if (col) el.style.setProperty('--c', col);
      const top = badges(c);
      if (top.firstChild) el.appendChild(top);
      el.appendChild(h('b', 'bt-title', c.title || t('bt_untitled')));
      const heading = sc ? sc.heading : c.heading;
      if (heading) el.appendChild(h('div', 'bt-heading', heading));
      const txt = (c.text || '').trim() || (c.beat ? t('bt_hint_' + c.beat) : '');
      if (txt) el.appendChild(h('p', 'bt-text', txt));
      if ((c.conflict || '').trim()) el.appendChild(h('div', 'bt-conflict', '⚔ ' + c.conflict.trim()));
      const foot = h('div', 'bt-foot');
      const chars = h('span', 'bt-chars');
      (c.chars || []).slice(0, 5).forEach((n) => { const a = h('span', 'bt-ch', initials(n)); a.title = n; chars.appendChild(a); });
      if ((c.chars || []).length > 5) chars.appendChild(h('span', 'bt-ch more', '+' + (c.chars.length - 5)));
      foot.appendChild(chars);
      if ((c.notes || '').trim()) { const n = h('span', 'bt-note', '✎'); n.title = c.notes; foot.appendChild(n); }
      const pg = pagesOf(c); if (pg) foot.appendChild(h('span', 'bt-pg', fmtPages(pg) + ' ' + t('bt_p')));
      if (sc) { const a = h('button', 'bt-link', t('bt_in_script', { n: sc.num })); a.type = 'button'; a.title = t('bt_open_script'); a.onclick = (e) => { e.stopPropagation(); openInScript(sc.id); }; foot.appendChild(a); }
      else if (c.sceneId) foot.appendChild(h('span', 'bt-lost', t('bt_scene_gone')));
      else if (!readOnly) { const s = h('button', 'bt-send', '⇢ ' + t('bt_send')); s.type = 'button'; s.title = t('bt_send_hint'); s.onclick = (e) => { e.stopPropagation(); sendToScript([c]); }; foot.appendChild(s); }
      el.appendChild(foot);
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
      const st = D().story || {};
      if (st.logline || st.theme) { const s = h('div', 'bt-ostory'); if (st.logline) s.appendChild(h('p', '', st.logline)); if (st.theme) s.appendChild(h('p', 'muted small', t('bt_s_theme') + ': ' + st.theme)); box.appendChild(s); }
      let n = 0;
      D().columns.forEach((col) => {
        const hd = h('h2', '', col.title); if (col.color) hd.style.setProperty('--cc', col.color); box.appendChild(hd);
        const list = cardsIn(col.id);
        if (!list.length) box.appendChild(h('p', 'muted small', t('bt_col_empty')));
        list.forEach((c) => {
          n += 1;
          const sc = c.sceneId ? sceneOf(c.sceneId) : null;
          const row = h('div', 'bt-orow' + (filtering() && !matches(c) ? ' dim' : '')); const col2 = colorOf(c); if (col2) row.style.setProperty('--c', col2);
          row.append(h('span', 'bt-onum', String(n)));
          const main = h('div', 'bt-omain');
          const tl = h('div', 'bt-otitle'); tl.append(h('b', '', c.title || t('bt_untitled')), badges(c)); main.appendChild(tl);
          if (sc || c.heading) main.appendChild(h('div', 'bt-heading', sc ? sc.heading : c.heading));
          const txt = (c.text || '').trim(); if (txt) main.appendChild(h('p', '', txt));
          if ((c.conflict || '').trim()) main.appendChild(h('div', 'bt-conflict', '⚔ ' + c.conflict.trim()));
          if ((c.chars || []).length) main.appendChild(h('div', 'muted small', c.chars.join(', ')));
          row.appendChild(main);
          row.appendChild(h('span', 'bt-ostate' + (sc ? ' ok' : ''), sc ? t('bt_in_script', { n: sc.num }) : (pagesOf(c) ? fmtPages(pagesOf(c)) + ' ' + t('bt_p') : '—')));
          row.onclick = () => editCard(c);
          box.appendChild(row);
        });
      });
      body.appendChild(box);
    }
    // The emotional arc: every card's value (-5…+5) in board order, coloured by thread, with the columns behind it
    function drawArc() {
      body.className = 'pm-body bt-body bt-arc-wrap';
      const order = boardOrder();
      const box = h('div', 'bt-arc');
      box.appendChild(h('p', 'muted small', t('bt_arc_hint')));
      const withV = order.filter((c) => num(c.value) !== null);
      if (!withV.length) { box.appendChild(h('p', 'bt-arc-empty', t('bt_arc_empty'))); body.appendChild(box); return; }
      const step = 64, padL = 40, padR = 24, top = 44, unit = 24, mid = top + 5 * unit, H = top + 10 * unit + 20;
      const W = padL + padR + Math.max(1, order.length - 1) * step;
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('width', W); svg.setAttribute('height', H + 30); svg.setAttribute('class', 'bt-arc-svg');
      const mk = (tag, attrs, txt) => { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); if (txt !== undefined) e.textContent = txt; svg.appendChild(e); return e; };
      // column bands
      let x0 = 0;
      D().columns.forEach((col, ci) => {
        const n = cardsIn(col.id).length; if (!n) return;
        const left = padL + x0 * step - step / 2, width = n * step;
        mk('rect', { x: Math.max(0, left), y: top - 36, width, height: H - top + 36, fill: col.color || '#64748b', opacity: ci % 2 ? 0.06 : 0.1, rx: 8 });
        mk('text', { x: Math.max(4, left + 8), y: top - 20, class: 'bt-arc-col' }, col.title);
        x0 += n;
      });
      // grid
      [5, 0, -5].forEach((v) => { const y = mid - v * unit; mk('line', { x1: padL - 10, x2: W - 8, y1: y, y2: y, class: v === 0 ? 'bt-arc-zero' : 'bt-arc-grid' }); mk('text', { x: 6, y: y + 4, class: 'bt-arc-ax' }, (v > 0 ? '+' : '') + v); });
      // line through the cards that have a value
      const pts = order.map((c, i) => [c, padL + i * step, num(c.value)]).filter(([, , v]) => v !== null);
      mk('polyline', { points: pts.map(([, x, v]) => `${x},${mid - v * unit}`).join(' '), class: 'bt-arc-line' });
      order.forEach((c, i) => {
        const x = padL + i * step, v = num(c.value);
        const lbl = mk('text', { x, y: H + 18, class: 'bt-arc-lbl', 'text-anchor': 'middle' }, String(i + 1)); lbl.addEventListener('click', () => editCard(c));
        if (v === null) { mk('circle', { cx: x, cy: mid, r: 3, class: 'bt-arc-none' }); return; }
        const th = threadOf(c.thread), s = shiftOf(c);
        const dot = mk('circle', { cx: x, cy: mid - v * unit, r: 8, fill: th ? th.color : colorOf(c) || '#6366f1', class: 'bt-arc-dot' + (s === 0 ? ' flat' : '') + (filtering() && !matches(c) ? ' dim' : '') });
        const tip = document.createElementNS(NS, 'title'); tip.textContent = `${i + 1}. ${c.title || t('bt_untitled')} (${v > 0 ? '+' : ''}${v})${c.mood ? ' ' + MOODS[c.mood] : ''}${s === 0 ? '\n' + t('bt_flat') : ''}`; dot.appendChild(tip);
        dot.addEventListener('click', () => editCard(c));
      });
      const scroll = h('div', 'bt-arc-scroll'); scroll.appendChild(svg); box.appendChild(scroll);
      // Quick read-outs: flat scenes, biggest turn, highest and lowest point
      const flats = order.filter((c) => shiftOf(c) === 0).length;
      const hi = withV.reduce((a, c) => (num(c.value) > num(a.value) ? c : a)), lo = withV.reduce((a, c) => (num(c.value) < num(a.value) ? c : a));
      let big = null; order.forEach((c) => { const s = shiftOf(c); if (s !== null && (!big || Math.abs(s) > Math.abs(big[1]))) big = [c, s]; });
      const facts = h('div', 'bt-arc-facts');
      const fact = (label, val) => { const d = h('div'); d.append(h('span', '', label), h('b', '', val)); facts.appendChild(d); };
      fact(t('bt_arc_high'), `${order.indexOf(hi) + 1}. ${hi.title || ''}`);
      fact(t('bt_arc_low'), `${order.indexOf(lo) + 1}. ${lo.title || ''}`);
      if (big) fact(t('bt_arc_turn'), `${order.indexOf(big[0]) + 1}. ${big[0].title || ''} (${big[1] > 0 ? '+' : ''}${big[1]})`);
      fact(t('bt_arc_flat'), flats ? t('bt_arc_flat_n', { n: flats }) : t('bt_arc_flat_none'));
      box.appendChild(facts);
      body.appendChild(box);
    }

    // ---------- Editing ----------
    function swatches(current, onPick, allowNone) {
      const sw = h('div', 'pl-swatches'); let picked = current || '';
      (allowNone ? ['', ...COLORS] : COLORS).forEach((col) => { const b = h('button', 'pl-sw' + (col === picked ? ' on' : '') + (col ? '' : ' none')); b.type = 'button'; if (col) b.style.background = col; b.title = col ? '' : t('bt_no_color'); b.onclick = () => { picked = col; sw.querySelectorAll('.pl-sw').forEach((y) => y.classList.toggle('on', y === b)); onPick(col); }; sw.appendChild(b); });
      return sw;
    }
    function editCard(c) {
      const isNew = !D().cards.includes(c);
      const sc = c.sceneId ? sceneOf(c.sceneId) : null;
      const f = h('div', 'bt-edit');
      const left = h('div', 'form'), right = h('div', 'form bt-edit-side');
      f.append(left, right);
      const lbl = (box, k, el, hint) => { const l = h('label'); l.append(h('span', '', t(k)), el); if (hint) l.appendChild(h('small', 'muted', hint)); box.appendChild(l); return el; };
      const title = lbl(left, 'bt_card_title', h('input')); title.value = c.title || ''; title.maxLength = 120; title.placeholder = c.beat ? t('bt_beat_' + c.beat) : '';
      const heading = lbl(left, 'bt_card_heading', h('input'), sc ? t('bt_heading_from_script') : ''); heading.value = sc ? sc.heading : c.heading || ''; heading.maxLength = 120; heading.placeholder = t('bt_heading_ph'); heading.disabled = !!sc;
      const text = lbl(left, 'bt_card_text', h('textarea')); text.rows = 4; text.value = c.text || ''; text.maxLength = 2000; text.placeholder = c.beat ? t('bt_hint_' + c.beat) : t('bt_text_ph');
      const conflict = lbl(left, 'bt_conflict', h('input'), t('bt_conflict_hint')); conflict.value = c.conflict || ''; conflict.maxLength = 120; conflict.placeholder = t('bt_conflict_ph');
      const notes = lbl(left, 'bt_notes', h('textarea'), t('bt_notes_hint')); notes.rows = 3; notes.value = c.notes || ''; notes.maxLength = 2000;
      // Emotional value -5…+5 (empty = not set)
      const vwrap = h('div', 'bt-vwrap');
      const vr = h('input'); vr.type = 'range'; vr.min = -5; vr.max = 5; vr.step = 1;
      const vout = h('b', 'bt-vout');
      let value = num(c.value);
      const vset = () => { vr.value = value === null ? 0 : value; vout.textContent = value === null ? t('bt_value_none') : (value > 0 ? '+' : '') + value; vout.className = 'bt-vout ' + (value === null ? '' : value > 0 ? 'pos' : value < 0 ? 'neg' : 'zero'); vr.classList.toggle('unset', value === null); };
      vr.oninput = () => { value = Number(vr.value); vset(); };
      const vclear = h('button', 'icon', '✕'); vclear.type = 'button'; vclear.title = t('bt_value_clear'); vclear.onclick = () => { value = null; vset(); };
      vwrap.append(h('span', 'bt-vend neg', '−5'), vr, h('span', 'bt-vend pos', '+5'), vout, vclear); vset();
      lbl(right, 'bt_value', vwrap, t('bt_value_hint'));
      const mood = lbl(right, 'bt_mood', h('select')); mood.appendChild(h('option', '', '—')).value = ''; Object.keys(MOODS).forEach((m) => { const o = h('option', '', `${MOODS[m]} ${t('bt_mood_' + m)}`); o.value = m; mood.appendChild(o); }); mood.value = c.mood || '';
      // Characters (chips)
      let chars = [...(c.chars || [])];
      const chBox = h('div', 'chips bt-chips');
      const chIn = h('input', 'chip-input'); chIn.placeholder = t('bt_add_char'); chIn.setAttribute('list', 'bt-charlist');
      const dl = h('datalist'); dl.id = 'bt-charlist'; allChars().forEach((n) => { const o = h('option'); o.value = n; dl.appendChild(o); });
      const drawChips = () => { chBox.innerHTML = ''; chars.forEach((n) => { const ch = h('span', 'chip', n); const x = h('button', '', '×'); x.type = 'button'; x.onclick = () => { chars = chars.filter((y) => y !== n); drawChips(); }; ch.appendChild(x); chBox.appendChild(ch); }); chBox.append(chIn, dl); };
      const addChar = () => { const v = chIn.value.trim().toUpperCase().slice(0, 40); if (v && !chars.includes(v)) chars.push(v); chIn.value = ''; drawChips(); chIn.focus(); };
      chIn.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); e.stopPropagation(); addChar(); } };
      chIn.onchange = () => { if (allChars().includes(chIn.value.trim().toUpperCase())) addChar(); };
      drawChips();
      lbl(right, 'bt_chars', chBox);
      const two = h('div', 'pl-dates');
      const thL = h('label'); const thread = h('select'); thread.appendChild(h('option', '', '—')).value = ''; (D().threads || []).forEach((x) => { const o = h('option', '', `${x.id} · ${x.name}`); o.value = x.id; thread.appendChild(o); }); thread.value = c.thread || ''; thL.append(h('span', '', t('bt_thread')), thread);
      const stL = h('label'); const status = h('select'); STATUSES.forEach((s) => { const o = h('option', '', t('bt_st_' + s)); o.value = s; status.appendChild(o); }); status.value = c.status || (sc ? 'draft' : 'idea'); stL.append(h('span', '', t('bt_status')), status);
      two.append(thL, stL); right.appendChild(two);
      const three = h('div', 'pl-dates');
      const pgL = h('label'); const pages = h('input'); pages.type = 'number'; pages.min = 0; pages.step = 0.125; pages.value = sc ? '' : c.pages || ''; pages.placeholder = sc ? fmtPages(sc.pages) : '1'; pages.disabled = !!sc; pgL.append(h('span', '', t('bt_est_pages')), pages);
      const colL = h('label'); const colSel = h('select'); D().columns.forEach((col) => { const o = h('option', '', col.title); o.value = col.id; colSel.appendChild(o); }); colSel.value = c.col; colL.append(h('span', '', t('bt_column')), colSel);
      three.append(pgL, colL); right.appendChild(three);
      let color = c.color || '';
      lbl(right, 'bt_card_color', swatches(color, (x) => { color = x; }, true), t('bt_card_color_hint'));
      let close = null;
      const read = () => Object.assign(c, { title: title.value.trim().slice(0, 120), heading: sc ? c.heading : heading.value.trim().slice(0, 120), text: text.value.slice(0, 2000), col: colSel.value, color,
        conflict: conflict.value.trim().slice(0, 120), notes: notes.value.slice(0, 2000), value, mood: mood.value, chars, thread: thread.value, status: status.value, pages: sc ? c.pages : num(pages.value) });
      const acts = h('div', 'rq-actions bt-edit-acts');
      if (!readOnly) {
        if (sc) { const o = h('button', 'btn small', '↗ ' + t('bt_open_script')); o.type = 'button'; o.onclick = () => { read(); if (isNew) D().cards.push(c); saver.changed(); close(); openInScript(sc.id); }; acts.appendChild(o); }
        else { const s = h('button', 'btn small', '⇢ ' + t('bt_send_open')); s.type = 'button'; s.onclick = async () => { read(); if (isNew) D().cards.push(c); close(); await sendToScript([c], true); }; acts.appendChild(s); }
        if (c.sceneId) { const u = h('button', 'btn ghost small', t('bt_unlink')); u.type = 'button'; u.title = t('bt_unlink_hint'); u.onclick = () => { read(); delete c.sceneId; changed(); close(); }; acts.appendChild(u); }
        if (!isNew) { const d = h('button', 'btn ghost small danger-text', t('bt_delete')); d.type = 'button'; d.onclick = () => { D().cards = D().cards.filter((x) => x !== c); changed(); close(); }; acts.appendChild(d); }
      } else {
        f.querySelectorAll('input, textarea, select, button.pl-sw, .chip button').forEach((x) => { x.disabled = true; });
        if (sc) { const o = h('button', 'btn small', '↗ ' + t('bt_open_script')); o.type = 'button'; o.onclick = () => { close(); openInScript(sc.id); }; acts.appendChild(o); }
      }
      const wrap = h('div'); wrap.append(f); if (acts.firstChild) wrap.appendChild(acts);
      close = App.dialog(t('bt_card'), wrap, readOnly ? t('back') : t('save'), () => { if (readOnly) return; read(); if (isNew) D().cards.push(c); changed(); });
      close.el.classList.add('wide');
      setTimeout(() => (c.title ? text : title).focus(), 40);
    }
    function columnMenu(col) {
      const f = h('div', 'form');
      const n = cardsIn(col.id).length;
      const idx = D().columns.indexOf(col);
      const cl = h('label'); cl.append(h('span', '', t('bt_col_color')), swatches(col.color || '', (x) => { col.color = x; changed(); }, true), h('small', 'muted', t('bt_col_color_hint'))); f.appendChild(cl);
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
    // The story at a glance: logline, theme, the hero's want and need, antagonist, target length, and the story threads
    function storyDialog() {
      const st = D().story = D().story || {};
      const f = h('div', 'bt-edit');
      const left = h('div', 'form'), right = h('div', 'form bt-edit-side');
      f.append(left, right);
      const fld = (box, k, tag, hint, ph) => { const l = h('label'); const el = h(tag); if (tag === 'textarea') el.rows = 2; el.value = st[k] || ''; el.maxLength = 600; if (ph) el.placeholder = ph; el.disabled = readOnly; l.append(h('span', '', t('bt_s_' + k)), el); if (hint) l.appendChild(h('small', 'muted', hint)); box.appendChild(l); return el; };
      const els = {
        logline: fld(left, 'logline', 'textarea', t('bt_s_logline_hint')),
        theme: fld(left, 'theme', 'input', t('bt_s_theme_hint')),
        want: fld(left, 'want', 'input', t('bt_s_want_hint')),
        need: fld(left, 'need', 'input', t('bt_s_need_hint')),
        antagonist: fld(left, 'antagonist', 'input', t('bt_s_antagonist_hint')),
        genre: fld(right, 'genre', 'input', '', t('bt_s_genre_ph')),
        target: fld(right, 'target', 'input', t('bt_s_target_hint')),
      };
      els.target.type = 'number'; els.target.min = 1; els.target.max = 400;
      // Threads
      const threads = (D().threads || DEFAULT_THREADS()).map((x) => ({ ...x }));
      const tbox = h('div', 'bt-threads');
      const drawThreads = () => {
        tbox.innerHTML = '';
        threads.forEach((x, i) => {
          const row = h('div', 'bt-trow');
          const dot = h('button', 'bt-tdot', x.id); dot.type = 'button'; dot.style.background = x.color; dot.title = t('bt_t_color');
          dot.onclick = () => { if (readOnly) return; x.color = COLORS[(COLORS.indexOf(x.color) + 1) % COLORS.length]; drawThreads(); };
          const nm = h('input'); nm.value = x.name; nm.maxLength = 40; nm.disabled = readOnly; nm.oninput = () => { x.name = nm.value; };
          row.append(dot, nm);
          if (!readOnly) { const del = h('button', 'icon', '✕'); del.type = 'button'; del.onclick = () => { threads.splice(i, 1); drawThreads(); }; row.appendChild(del); }
          tbox.appendChild(row);
        });
        if (!readOnly && threads.length < 8) {
          const add = h('button', 'btn ghost small', '+ ' + t('bt_t_add')); add.type = 'button';
          add.onclick = () => { const id = 'ABCDEFGH'.split('').find((l) => !threads.some((x) => x.id === l)); threads.push({ id, name: t('bt_t_new', { l: id }), color: COLORS[threads.length % COLORS.length] }); drawThreads(); };
          tbox.appendChild(add);
        }
      };
      drawThreads();
      const tl = h('label'); tl.append(h('span', '', t('bt_threads')), tbox, h('small', 'muted', t('bt_threads_hint'))); right.appendChild(tl);
      const close = App.dialog(t('bt_story'), f, readOnly ? t('back') : t('save'), () => {
        if (readOnly) return;
        Object.entries(els).forEach(([k, el]) => { st[k] = k === 'target' ? num(el.value) : el.value.trim(); });
        const ids = new Set(threads.map((x) => x.id));
        D().threads = threads.map((x) => ({ id: x.id, name: (x.name || '').trim() || x.id, color: x.color }));
        D().cards.forEach((c) => { if (c.thread && !ids.has(c.thread)) c.thread = ''; });
        changed();
      });
      close.el.classList.add('wide');
    }
    function addColumn() {
      D().columns.push({ id: Production.newId(), title: t('bt_new_column', { n: D().columns.length + 1 }), color: COLORS[D().columns.length % COLORS.length] });
      changed();
      const inputs = body.querySelectorAll('.bt-coltitle'); const last = inputs[inputs.length - 1]; if (last) { last.focus(); last.select(); }
    }
    function applyTemplate(k) {
      const start = D().columns.length;
      TEMPLATES[k].forEach(([key, beats], i) => {
        const id = Production.newId();
        D().columns.push({ id, title: t(key), color: TEMPLATE_COLORS[(start + i) % TEMPLATE_COLORS.length] });
        beats.forEach((b) => D().cards.push({ id: Production.newId(), col: id, title: t('bt_beat_' + b), heading: '', text: '', color: '', beat: b, status: 'idea', chars: [] }));
      });
      if (!D().threads) D().threads = DEFAULT_THREADS();
      if (!D().story) D().story = {};
      if (!D().story.target && k !== 'blank') D().story.target = k === 'tv' ? 50 : 110;
      changed();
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

    pane.querySelectorAll('.bt-views button').forEach((b) => { b.onclick = () => { view = b.dataset.v; draw(); }; });
    pane.querySelector('.bt-story').onclick = storyDialog;
    pane.querySelector('.bt-col-add').onclick = addColumn;
    pane.querySelector('.bt-template').onclick = templateDialog;
    pane.querySelector('.bt-pull').onclick = pullFromScript;
    pane.querySelector('.bt-push').onclick = () => sendToScript(boardOrder().filter((c) => !(c.sceneId && sceneOf(c.sceneId))));
    pane.querySelector('.bt-q').oninput = (e) => { filt.q = e.target.value.trim(); draw(); };
    pane.querySelector('.bt-fch').onchange = (e) => { filt.ch = e.target.value; draw(); };
    pane.querySelector('.bt-fth').onchange = (e) => { filt.th = e.target.value; draw(); };
    pane.querySelector('.bt-fmood').onchange = (e) => { filt.mood = e.target.value; draw(); };
    pane.querySelector('.bt-fclear').onclick = () => { filt.q = filt.ch = filt.th = filt.mood = ''; draw(); };

    (async () => {
      body.appendChild(h('p', 'muted pad', t('loading')));
      try {
        [scenes] = await Promise.all([Production.loadScenes(projectId), saver.load(() => ({ columns: [], cards: [] }))]);
        if (!Array.isArray(D().columns)) D().columns = [];
        if (!Array.isArray(D().cards)) D().cards = [];
        if (!Array.isArray(D().threads)) D().threads = DEFAULT_THREADS();
        if (!D().story || typeof D().story !== 'object') D().story = {};
        scriptChars = [...new Set(scenes.flatMap((sc) => sc.chars))];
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
