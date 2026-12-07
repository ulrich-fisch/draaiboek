// Draaiboek: the screenplay editor.
// The script is a list of elements [{t: 'scene'|'action'|..., x: 'text'}]. Each element is one
// <div class="el"> inside one contenteditable "paper". Typing inside an element is left to the
// browser; everything that changes the structure (Enter, merging, pasting, undo) goes through
// this file so the formatting can never get mangled.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const ORDER = ['scene', 'action', 'character', 'parenthetical', 'dialogue', 'transition', 'shot'];
  const NEXT = { scene: 'action', action: 'action', character: 'dialogue', parenthetical: 'dialogue', dialogue: 'action', transition: 'scene', shot: 'action' };
  const TAB = { action: 'character', character: 'transition', transition: 'scene', scene: 'shot', shot: 'action', dialogue: 'parenthetical', parenthetical: 'dialogue' };
  const ESCAPE_EMPTY = new Set(['character', 'parenthetical', 'dialogue', 'transition', 'shot']);
  const FDX_TYPES = { 'Scene Heading': 'scene', Action: 'action', Character: 'character', Parenthetical: 'parenthetical', Dialogue: 'dialogue', Transition: 'transition', Shot: 'shot', General: 'action' };
  const FDX_NAMES = Object.fromEntries(Object.entries(FDX_TYPES).filter(([k]) => k !== 'General').map(([k, v]) => [v, k]));
  const h = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const blankDoc = () => ({ titlePage: { title: '', credit: '', author: '', source: '', draft: '', contact: '' }, elements: [{ t: 'scene', x: '' }], settings: { paper: 'a4', numbers: false, bold: true, breaks: true, marks: true }, revision: null });

  function mount(root, opts) {
    const { projectId, project } = opts;
    const readOnly = !!opts.readOnly;
    let doc = blankDoc();
    let version = 0;
    let undo = [], redo = [], lastSnap = 0;
    let saveTimer = null, saving = false, dirty = false, retryTimer = null;
    let known = []; // character names for autocomplete
    let ac = null;  // autocomplete state {items, sel}
    const backupKey = 'draaiboek_backup_' + projectId;

    // ---------- Layout ----------
    root.innerHTML = `
      <div class="se">
        <div class="se-toolbar">
          <div class="se-tools-left">
            <select class="se-type" aria-label="Element"></select>
            <button class="btn ghost se-tp" data-i18n="title_page"></button>
            <div class="menu-wrap">
              <button class="btn ghost se-io"><span data-i18n="import"></span> / <span data-i18n="export"></span> ▾</button>
              <div class="menu se-io-menu" hidden>
                <button data-act="import" data-i18n="import_fountain"></button>
                <hr>
                <button data-act="pdf" data-i18n="export_pdf"></button>
                <button data-act="fountain" data-i18n="export_fountain"></button>
                <button data-act="fdx">Final Draft (.fdx)</button>
              </div>
            </div>
            <div class="menu-wrap">
              <button class="btn ghost se-set" data-i18n="settings"></button>
              <div class="menu se-set-menu" hidden>
                <label class="row"><span data-i18n="paper"></span>
                  <select class="se-paper-size"><option value="a4">A4</option><option value="letter">US Letter</option></select></label>
                <label class="row"><input type="checkbox" class="se-numbers"> <span data-i18n="scene_numbers"></span></label>
                <label class="row"><input type="checkbox" class="se-bold"> <span data-i18n="bold_scenes"></span></label>
                <label class="row"><input type="checkbox" class="se-breaks"> <span data-i18n="page_breaks"></span></label>
                <hr>
                <div class="row"><span data-i18n="rev"></span> <b class="se-rev-name"></b></div>
                <label class="row"><input type="checkbox" class="se-marks"> <span data-i18n="rev_marks"></span></label>
                <button class="se-rev-start" data-i18n="rev_start"></button>
              </div>
            </div>
            <button class="btn ghost se-help" data-i18n="help"></button>
          </div>
          <div class="se-status" aria-live="polite"></div>
        </div>
        <div class="se-help-bar" hidden data-i18n-html="help_body"></div>
        <div class="se-conflict" hidden><span data-i18n="conflict"></span>
          <button class="btn small se-c-load" data-i18n="conflict_reload"></button>
          <button class="btn small ghost se-c-keep" data-i18n="conflict_keep"></button></div>
        <div class="se-body">
          <aside class="se-side">
            <div class="se-tabs"><button class="on" data-tab="scenes" data-i18n="scenes_panel"></button><button data-tab="chars" data-i18n="characters_panel"></button><button data-tab="comments"><span data-i18n="comments"></span> <span class="cm-count"></span></button></div>
            <div class="se-list"></div>
          </aside>
          <div class="se-scroll">
            <div class="se-paper-wrap"><div class="se-paper" contenteditable="true" spellcheck="true" role="textbox" aria-multiline="true"></div><div class="pb-layer" aria-hidden="true"></div></div>
            <div class="se-ac" hidden></div>
          </div>
        </div>
        <div class="se-foot"></div>
        <input type="file" class="se-file" accept=".fountain,.spmd,.txt,.fdx,text/plain" hidden>
      </div>`;
    I18N.apply(root);
    const $ = (s) => root.querySelector(s);
    const paper = $('.se-paper'), scroll = $('.se-scroll'), typeSel = $('.se-type'), status = $('.se-status'), list = $('.se-list'), acBox = $('.se-ac');
    let tab = 'scenes';

    function fillTypeSelect() {
      typeSel.innerHTML = '';
      ORDER.forEach((k, i) => { const o = h('option', '', `${t('el_' + k)}  (Ctrl+${i + 1})`); o.value = k; typeSel.appendChild(o); });
    }
    fillTypeSelect();

    // ---------- Rendering ----------
    function renderBlock(div, el) {
      div.className = 'el el-' + el.t;
      div.dataset.t = el.t;
      if (el.id) div.dataset.id = el.id; else delete div.dataset.id;
      div.textContent = el.x;
      if (!el.x || el.x.endsWith('\n')) div.appendChild(document.createElement('br'));
    }
    function renderAll() {
      const f = document.createDocumentFragment();
      doc.elements.forEach((el) => { const d = h('div'); renderBlock(d, el); f.appendChild(d); });
      paper.innerHTML = '';
      paper.appendChild(f);
      applySettings();
      refresh();
    }
    function applySettings() {
      const s = doc.settings;
      paper.classList.toggle('numbers', !!s.numbers);
      paper.classList.toggle('bold-scenes', s.bold !== false);
      paper.classList.toggle('letter', s.paper === 'letter');
      paper.classList.toggle('marks', s.marks !== false && !!doc.revision);
      $('.se-breaks').checked = s.breaks !== false;
      $('.se-marks').checked = s.marks !== false;
      $('.se-rev-name').textContent = revLabel();
      $('.se-paper-size').value = s.paper || 'a4';
      $('.se-numbers').checked = !!s.numbers;
      $('.se-bold').checked = s.bold !== false;
      fit();
    }
    // Shrink the page on small screens so it always fits
    function fit() {
      const inch = 96, w = (doc.settings.paper === 'letter' ? 8.5 : 8.27) * inch;
      const avail = scroll.clientWidth - 32;
      paper.parentElement.style.zoom = avail > 0 && avail < w ? (avail / w).toFixed(3) : '';
    }
    const onResize = () => fit();
    window.addEventListener('resize', onResize);

    // ---------- Caret helpers ----------
    const blocks = () => paper.children;
    const indexOf = (div) => Array.prototype.indexOf.call(paper.children, div);
    function blockOf(node) {
      while (node && node !== paper) { if (node.parentNode === paper) return node; node = node.parentNode; }
      return null;
    }
    function offsetIn(block, node, off) {
      const r = document.createRange();
      r.setStart(block, 0);
      try { r.setEnd(node, off); } catch (e) { return 0; }
      return r.toString().length;
    }
    function caret() {
      const s = getSelection();
      if (!s.rangeCount) return null;
      const r = s.getRangeAt(0);
      const b1 = blockOf(r.startContainer), b2 = blockOf(r.endContainer);
      if (!b1 || !b2) return null;
      const i1 = indexOf(b1), i2 = indexOf(b2);
      return { i: i1, o: offsetIn(b1, r.startContainer, r.startOffset), i2, o2: offsetIn(b2, r.endContainer, r.endOffset), collapsed: r.collapsed };
    }
    function setCaret(i, o) {
      const b = blocks()[Math.max(0, Math.min(i, blocks().length - 1))];
      if (!b) return;
      const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      let n, left = o, node = null, pos = 0;
      while ((n = w.nextNode())) { if (left <= n.length) { node = n; pos = left; break; } left -= n.length; }
      const r = document.createRange();
      if (node) r.setStart(node, pos); else r.setStart(b, 0);
      r.collapse(true);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      const rect = b.getBoundingClientRect(), sr = scroll.getBoundingClientRect();
      if (rect.top < sr.top + 40 || rect.bottom > sr.bottom - 40) b.scrollIntoView({ block: 'center' });
    }

    // ---------- Undo ----------
    function snapshot() {
      const c = caret();
      return { els: JSON.stringify(doc.elements), c: c ? [c.i, c.o] : [0, 0] };
    }
    function pushUndo() { undo.push(snapshot()); if (undo.length > 300) undo.shift(); redo = []; lastSnap = Date.now(); }
    function restore(from, to) {
      if (!from.length) return;
      to.push(snapshot());
      const s = from.pop();
      doc.elements = JSON.parse(s.els);
      renderAll(); setCaret(s.c[0], s.c[1]); changed(false);
    }

    // ---------- Model sync ----------
    function readBlock(div) { const el = { t: div.dataset.t || 'action', x: div.textContent.replace(/\u00a0/g, ' ') }; if (div.dataset.id) el.id = div.dataset.id; return el; }
    // Every scene keeps a permanent id so breakdowns and shots stay attached to it when scenes move
    function ensureIds() {
      const seen = new Set();
      doc.elements.forEach((el, i) => {
        if (el.t !== 'scene') return;
        if (!el.id || seen.has(el.id)) { el.id = Production.newId(); const b = blocks()[i]; if (b) b.dataset.id = el.id; }
        seen.add(el.id);
      });
    }
    // Fix anything the browser slipped in: stray text, spans, extra elements
    function sanitize() {
      let fixed = false;
      const c = caret();
      [...paper.childNodes].forEach((n) => {
        if (n.nodeType === 1 && n.classList.contains('el') && n.parentNode === paper) {
          const extra = [...n.childNodes].some((k) => k.nodeType === 1 && k.nodeName !== 'BR') || n.querySelectorAll('br').length > 1;
          if (extra) { renderBlock(n, readBlock(n)); fixed = true; }
          return;
        }
        const text = n.textContent;
        if (n.nodeType === 1 && n.nodeName === 'BR') { n.remove(); fixed = true; return; }
        const d = h('div'); renderBlock(d, { t: 'action', x: text });
        paper.replaceChild(d, n); fixed = true;
      });
      if (!paper.children.length) { const d = h('div'); renderBlock(d, { t: 'action', x: '' }); paper.appendChild(d); fixed = true; }
      if (fixed && c) setCaret(c.i, c.o);
    }
    function syncAll() { doc.elements = [...blocks()].map(readBlock); }

    // ---------- Structural edits ----------
    function rerender(from, to) { // re-render blocks [from, to) from the model, adding/removing divs as needed
      const bs = blocks();
      while (bs.length < doc.elements.length) paper.appendChild(h('div'));
      while (bs.length > doc.elements.length) paper.lastChild.remove();
      for (let i = from; i < Math.min(to, doc.elements.length); i++) renderBlock(bs[i], doc.elements[i]);
    }
    function full() { rerender(0, doc.elements.length); }
    function setType(i, type, keepCaret) {
      const c = caret();
      const el = doc.elements[i];
      if (!el || el.t === type) return;
      pushUndo();
      el.t = type;
      if (type === 'parenthetical' && !el.x.trim()) el.x = '()';
      if (el.t !== 'parenthetical' && el.x === '()') el.x = '';
      renderBlock(blocks()[i], el);
      if (type === 'parenthetical' && el.x === '()') setCaret(i, 1);
      else if (c) setCaret(i, keepCaret ? c.o : el.x.length);
      changed();
    }
    function deleteSelection(c) {
      const a = { i: c.i, o: c.o }, b = { i: c.i2, o: c.o2 };
      const e1 = doc.elements[a.i], e2 = doc.elements[b.i];
      e1.x = e1.x.slice(0, a.o) + e2.x.slice(b.o);
      doc.elements.splice(a.i + 1, b.i - a.i);
      return a;
    }
    function insertTextAt(i, o, text) {
      const el = doc.elements[i];
      el.x = el.x.slice(0, o) + text + el.x.slice(o);
      renderBlock(blocks()[i], el);
      setCaret(i, o + text.length);
    }
    function enter() {
      syncAll();
      let c = caret(); if (!c) return;
      pushUndo();
      if (!c.collapsed) { const p = deleteSelection(c); full(); c = { i: p.i, o: p.o }; }
      const el = doc.elements[c.i];
      // An empty dialogue/character/etc. line + Enter drops back to Action (like Final Draft)
      if (!el.x.trim() && ESCAPE_EMPTY.has(el.t)) { el.t = 'action'; el.x = ''; renderBlock(blocks()[c.i], el); setCaret(c.i, 0); changed(); return; }
      // Typed a transition in an Action line
      if (el.t === 'action' && /^[A-ZÀ-Ý .'-]+ (TO|NA):$/.test(el.x.trim())) el.t = 'transition';
      let left = el.x.slice(0, c.o), right = el.x.slice(c.o), next = NEXT[el.t];
      if (el.t === 'parenthetical' && right.trim() === ')') { left = el.x; right = ''; }
      if (c.o === 0 && el.x) {
        doc.elements.splice(c.i, 0, { t: el.t, x: '' });
        full(); setCaret(c.i + 1, 0);
      } else {
        el.x = left;
        doc.elements.splice(c.i + 1, 0, { t: next, x: next === 'parenthetical' && !right ? '()' : right });
        full(); setCaret(c.i + 1, 0);
      }
      changed();
    }
    function backspaceAtStart(i) {
      if (i === 0) { const el = doc.elements[0]; if (el.t !== 'action' && !el.x) setType(0, 'action'); return; }
      pushUndo();
      const prev = doc.elements[i - 1], cur = doc.elements[i];
      if (!prev.x) { doc.elements.splice(i - 1, 1); full(); setCaret(i - 1, 0); }
      else { const o = prev.x.length; prev.x += cur.x; doc.elements.splice(i, 1); full(); setCaret(i - 1, o); }
      changed();
    }
    function deleteAtEnd(i) {
      if (i >= doc.elements.length - 1) return;
      pushUndo();
      const cur = doc.elements[i], o = cur.x.length;
      cur.x += doc.elements[i + 1].x; doc.elements.splice(i + 1, 1); full(); setCaret(i, o); changed();
    }
    function pasteText(text) {
      syncAll();
      let c = caret(); if (!c) return;
      pushUndo();
      if (!c.collapsed) { const p = deleteSelection(c); full(); c = { i: p.i, o: p.o }; }
      text = text.replace(/\r\n?/g, '\n');
      if (!text.includes('\n')) { insertTextAt(c.i, c.o, text); changed(); return; }
      const parsed = Fountain.parse(text).elements.filter((e) => e.x.trim());
      if (!parsed.length) return;
      const el = doc.elements[c.i];
      const left = el.x.slice(0, c.o), right = el.x.slice(c.o);
      const add = parsed.map((e) => ({ ...e }));
      let at = c.i;
      if (left) { el.x = left; at = c.i + 1; } else { doc.elements.splice(c.i, 1); }
      doc.elements.splice(at, 0, ...add);
      const last = at + add.length - 1;
      if (right) doc.elements.splice(last + 1, 0, { t: el.t, x: right });
      full(); setCaret(last, doc.elements[last].x.length); changed();
    }

    // ---------- Events ----------
    paper.addEventListener('beforeinput', (e) => {
      const type = e.inputType;
      if (type === 'historyUndo') { e.preventDefault(); restore(undo, redo); return; }
      if (type === 'historyRedo') { e.preventDefault(); restore(redo, undo); return; }
      if (type === 'insertParagraph') { e.preventDefault(); if (ac && acAccept()) return; enter(); return; }
      if (type === 'insertLineBreak') { e.preventDefault(); syncAll(); const c = caret(); if (c) { pushUndo(); if (!c.collapsed) { deleteSelection(c); full(); } insertTextAt(c.i, c.o, '\n'); changed(); } return; }
      if (type === 'insertFromDrop' || type === 'deleteByDrag') { e.preventDefault(); return; }
      if (type === 'insertFromPaste') return; // handled by the paste event
      const c = caret(); if (!c) return;
      const multi = c.i !== c.i2;
      if (multi && (type.startsWith('delete') || type.startsWith('insert'))) pushUndo();
      else if (Date.now() - lastSnap > 1200) pushUndo();
      if (multi && (type.startsWith('delete') || type === 'insertText' || type === 'insertReplacementText')) {
        e.preventDefault(); syncAll();
        const p = deleteSelection(c); full();
        if (type.startsWith('insert') && e.data) insertTextAt(p.i, p.o, e.data); else setCaret(p.i, p.o);
        changed(); return;
      }
      if (c.collapsed && type === 'deleteContentBackward' && c.o === 0) { e.preventDefault(); syncAll(); backspaceAtStart(c.i); return; }
      if (c.collapsed && type === 'deleteContentForward' && c.o >= doc.elements[c.i].x.length) { e.preventDefault(); syncAll(); deleteAtEnd(c.i); return; }
    });

    paper.addEventListener('input', () => {
      sanitize();
      const c = caret();
      if (c) {
        const div = blocks()[c.i];
        const el = readBlock(div);
        doc.elements[c.i] = el;
        if (div.querySelector('br') && el.x && !el.x.endsWith('\n')) { div.querySelector('br').remove(); }
        // Smart switches while typing
        if (el.t === 'action' && Fountain.SCENE_RE.test(el.x)) setType(c.i, 'scene', true);
        else if (el.t === 'dialogue' && el.x === '(') { doc.elements[c.i].x = '()'; renderBlock(div, doc.elements[c.i]); setType(c.i, 'parenthetical', true); setCaret(c.i, 1); }
        if (doc.elements[c.i].t === 'character') acShow(c.i); else acHide();
      }
      if (doc.elements.length !== blocks().length) syncAll();
      changed();
    });

    paper.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (ac) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); ac.sel = (ac.sel + (e.key === 'ArrowDown' ? 1 : -1) + ac.items.length) % ac.items.length; acDraw(); return; }
        if (e.key === 'Tab') { e.preventDefault(); acAccept(); return; }
        if (e.key === 'Escape') { acHide(); return; }
      }
      if (e.key === 'Tab') {
        e.preventDefault(); syncAll();
        const c = caret(); if (!c) return;
        const cur = doc.elements[c.i].t;
        setType(c.i, e.shiftKey ? ORDER[(ORDER.indexOf(cur) + ORDER.length - 1) % ORDER.length] : TAB[cur], true);
        return;
      }
      if (mod && /^[1-7]$/.test(e.key)) { e.preventDefault(); syncAll(); const c = caret(); if (c) setType(c.i, ORDER[Number(e.key) - 1], true); return; }
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); syncAll(); restore(undo, redo); return; }
      if (mod && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); restore(redo, undo); return; }
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
    });

    paper.addEventListener('paste', (e) => { e.preventDefault(); pasteText((e.clipboardData || window.clipboardData).getData('text/plain')); });
    function selectionAsText() {
      const c = caret(); if (!c || c.collapsed) return null;
      syncAll();
      const els = doc.elements.slice(c.i, c.i2 + 1).map((e) => ({ ...e }));
      els[els.length - 1].x = els[els.length - 1].x.slice(0, c.i === c.i2 ? c.o2 : c.o2);
      els[0].x = els[0].x.slice(c.o);
      if (c.i === c.i2) els[0].x = doc.elements[c.i].x.slice(c.o, c.o2);
      return { c, text: c.i === c.i2 ? els[0].x : Fountain.exportText({ elements: els }).trim() };
    }
    paper.addEventListener('copy', (e) => { const s = selectionAsText(); if (!s) return; e.preventDefault(); e.clipboardData.setData('text/plain', s.text); });
    paper.addEventListener('cut', (e) => {
      const s = selectionAsText(); if (!s) return;
      e.preventDefault(); e.clipboardData.setData('text/plain', s.text);
      pushUndo(); const p = deleteSelection(s.c); full(); setCaret(p.i, p.o); changed();
    });
    paper.addEventListener('drop', (e) => e.preventDefault());
    const onSel = () => { if (document.activeElement === paper) { const c = caret(); if (c && doc.elements[c.i]) { typeSel.value = doc.elements[c.i].t; markCurrentScene(c.i); } } };
    document.addEventListener('selectionchange', onSel);
    paper.addEventListener('blur', () => setTimeout(acHide, 150));
    typeSel.addEventListener('change', () => { const c = lastCaret; paper.focus(); if (c) { setCaret(c.i, c.o); syncAll(); setType(c.i, typeSel.value, true); } });
    let lastCaret = null;
    typeSel.addEventListener('mousedown', () => { lastCaret = caret(); });
    typeSel.addEventListener('focus', () => { if (!lastCaret) lastCaret = caret(); });

    // ---------- Character autocomplete ----------
    function acShow(i) {
      const q = doc.elements[i].x.trim().toUpperCase();
      if (!q) return acHide();
      const names = new Set(known);
      doc.elements.forEach((e, k) => { if (k !== i && e.t === 'character') { const n = e.x.replace(/\(.*?\)/g, '').trim().toUpperCase(); if (n) names.add(n); } });
      const items = [...names].filter((n) => n.startsWith(q) && n !== q).slice(0, 6);
      if (!items.length) return acHide();
      ac = { i, items, sel: 0 };
      acDraw();
    }
    function acDraw() {
      acBox.innerHTML = '';
      ac.items.forEach((n, k) => {
        const b = h('button', k === ac.sel ? 'on' : '', n);
        b.addEventListener('mousedown', (e) => { e.preventDefault(); ac.sel = k; acAccept(); });
        acBox.appendChild(b);
      });
      const b = blocks()[ac.i].getBoundingClientRect(), sr = scroll.getBoundingClientRect();
      acBox.style.top = (b.bottom - sr.top + scroll.scrollTop + 2) + 'px';
      acBox.style.left = (b.left - sr.left + scroll.scrollLeft) + 'px';
      acBox.hidden = false;
    }
    function acAccept() {
      if (!ac) return false;
      const { i, items, sel } = ac;
      pushUndo();
      doc.elements[i].x = items[sel];
      renderBlock(blocks()[i], doc.elements[i]);
      setCaret(i, items[sel].length);
      acHide(); changed();
      return true;
    }
    function acHide() { ac = null; acBox.hidden = true; }

    // ---------- Side panel, footer ----------
    let refreshTimer = null;
    function refresh() { clearTimeout(refreshTimer); refreshTimer = setTimeout(doRefresh, 250); }
    let lastStats = null;
    function doRefresh() {
      const st = Fountain.stats(doc);
      lastStats = st;
      known = st.characters.map((c) => c.name);
      paper.classList.toggle('blank', doc.elements.length === 1 && !doc.elements[0].x);
      if (blocks()[0]) blocks()[0].dataset.ph = doc.elements[0].t === 'scene' ? 'INT. / EXT. / BINNE. / BUITE.' : t('placeholder_start');
      markRevisions();
      const pages = paginate();
      $('.se-foot').textContent = [st.scenes === 1 ? t('scene1') : t('scenes', { n: st.scenes }), pages ? (pages === 1 ? t('page1') : t('pages', { n: pages })) : t('est_pages', { n: Fountain.fmtPages(st.pages) }), t('words', { n: st.words.toLocaleString() }), doc.revision ? revLabel() : ''].filter(Boolean).join('  ·  ');
      drawList(st);
      if (opts.onStats) opts.onStats(st);
    }
    function drawList(st) {
      list.innerHTML = '';
      if (tab === 'scenes') {
        let n = 0;
        doc.elements.forEach((el, i) => {
          if (el.t !== 'scene') return;
          n++;
          const b = h('button', 'se-item');
          b.dataset.i = i;
          b.append(h('span', 'num', n), h('span', 'txt', el.x.toUpperCase() || '—'));
          const open = comments.filter((c) => c.scene === el.id && !c.resolved).length;
          if (open) b.append(h('span', 'cm-badge', '💬 ' + open));
          b.addEventListener('click', () => { paper.focus(); setCaret(i, 0); blocks()[i].scrollIntoView({ block: 'start' }); });
          list.appendChild(b);
        });
        if (!n) list.appendChild(h('p', 'muted small pad', t('no_scenes')));
      } else if (tab === 'comments') {
        drawComments();
      } else {
        st.characters.forEach((c) => {
          const b = h('div', 'se-item static');
          b.append(h('span', 'txt', c.name), h('span', 'num', c.lines === 1 ? t('line1') : t('lines', { n: c.lines })));
          list.appendChild(b);
        });
      }
    }
    function markCurrentScene(i) {
      if (tab === 'comments') { const id = sceneIdAt(i); if (id !== cmScene) { cmScene = id; drawComments(); } }
      let s = -1;
      for (let k = i; k >= 0; k--) if (doc.elements[k] && doc.elements[k].t === 'scene') { s = k; break; }
      list.querySelectorAll('.se-item').forEach((b) => b.classList.toggle('on', Number(b.dataset.i) === s));
    }
    root.querySelectorAll('.se-tabs button').forEach((b) => b.addEventListener('click', () => {
      tab = b.dataset.tab;
      root.querySelectorAll('.se-tabs button').forEach((x) => x.classList.toggle('on', x === b));
      if (tab === 'comments') { const c = caret() || lastCaret; cmScene = sceneIdAt(c ? c.i : 0); loadComments(); }
      if (lastStats) drawList(lastStats);
    }));

    // ---------- Revisions (industry colours: White, Blue, Pink, Yellow, Green, Goldenrod, Buff, Salmon, Cherry) ----------
    const REV_HEX = ['#ffffff', '#bfdbfe', '#fbcfe8', '#fef08a', '#bbf7d0', '#fcd34d', '#f5deb3', '#fdba74', '#fca5a5'];
    const fnv = (str) => { let x = 0x811c9dc5; for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 0x01000193); } return (x >>> 0).toString(36); };
    const elHash = (el) => fnv(el.t + '|' + el.x);
    function revLabel() {
      if (!doc.revision) return t('rev_none');
      const c = t('rev_c' + (doc.revision.n % 9));
      return t('rev_label', { c, d: doc.revision.date || '' });
    }
    function markRevisions() {
      const on = !!doc.revision && doc.settings.marks !== false;
      const base = on ? new Set(doc.revision.base || []) : null;
      [...blocks()].forEach((b, i) => { const el = doc.elements[i]; b.classList.toggle('revised', !!(on && el && el.x.trim() && !base.has(elHash(el)))); });
    }
    function startRevision() {
      const n = doc.revision ? doc.revision.n + 1 : 1;
      const today = new Date();
      const date = `${today.getDate()}/${today.getMonth() + 1}/${today.getFullYear()}`;
      App.dialog(t('rev_start'), h('p', '', t('rev_start_confirm', { c: t('rev_c' + (n % 9)) })), t('rev_start'), () => {
        syncAll();
        doc.revision = { n, date, base: doc.elements.map(elHash) };
        applySettings(); changed();
      });
    }

    // ---------- Page breaks, measured from the real layout (same sizes as the printed page) ----------
    const pbLayer = $('.pb-layer');
    let exactPages = 0;
    function paginate() {
      pbLayer.innerHTML = '';
      const bs = [...blocks()];
      if (!bs.length || !paper.offsetHeight) { exactPages = 0; return 0; }
      const H = (doc.settings.paper === 'letter' ? 9 : 9.69) * 96; // printable height between 1in margins
      const start = paper.offsetTop + 96;
      let pageStart = start, page = 1, first = 0;
      const show = doc.settings.breaks !== false;
      for (let i = 0; i < bs.length; i++) {
        const b = bs[i];
        const bottom = b.offsetTop + b.offsetHeight;
        if (bottom - pageStart > H && i > first) {
          // Don't leave a scene heading, character name or parenthetical alone at the bottom of a page
          let k = i;
          while (k - 1 > first && ['scene', 'character', 'parenthetical'].includes(bs[k - 1].dataset.t)) k--;
          if (bs[i].dataset.t === 'dialogue' || bs[i].dataset.t === 'parenthetical') { while (k - 1 > first && bs[k].dataset.t !== 'character' && ['dialogue', 'parenthetical'].includes(bs[k].dataset.t)) k--; if (bs[k - 1] && bs[k - 1].dataset.t === 'character' && k - 1 > first) k--; }
          i = k; page++; first = k; pageStart = bs[k].offsetTop;
          if (show) { const m = h('div', 'pb-mark'); m.style.top = (bs[k].offsetTop - 9) + 'px'; m.appendChild(h('span', '', page + '.')); pbLayer.appendChild(m); }
        }
      }
      exactPages = page;
      return page;
    }

    // ---------- Comments (team notes per scene; viewers can comment too) ----------
    let comments = [], cmScene = null, cmMode = 'scene';
    const sceneIdAt = (i) => { for (let k = i; k >= 0; k--) if (doc.elements[k] && doc.elements[k].t === 'scene') return doc.elements[k].id || null; return null; };
    const sceneName = (id) => { const i = doc.elements.findIndex((e) => e.id === id); if (i < 0) return t('cm_before_scenes'); const n = doc.elements.slice(0, i + 1).filter((e) => e.t === 'scene').length; return `${n}. ${doc.elements[i].x.toUpperCase()}`; };
    async function loadComments() {
      try { comments = await Store.comments(projectId); } catch (e) { comments = []; }
      updateCmCount(); if (lastStats && tab !== 'chars') drawList(lastStats);
    }
    function updateCmCount() { const n = comments.filter((c) => !c.resolved).length; $('.cm-count').textContent = n ? n : ''; }
    function drawComments() {
      list.innerHTML = '';
      const seg = h('div', 'seg cm-seg');
      [['scene', 'cm_scene'], ['all', 'cm_all']].forEach(([k, l]) => { const b = h('button', cmMode === k ? 'on' : '', t(l)); b.onclick = () => { cmMode = k; drawComments(); }; seg.appendChild(b); });
      list.appendChild(seg);
      if (cmMode === 'scene') list.appendChild(h('div', 'cm-where', cmScene ? sceneName(cmScene) : t('cm_before_scenes')));
      const shown = comments.filter((c) => cmMode === 'all' || (c.scene || null) === (cmScene || null) || (!c.scene && !cmScene));
      if (!shown.length) list.appendChild(h('p', 'muted small pad', cmMode === 'all' ? t('cm_none_all') : t('cm_none')));
      shown.slice().reverse().forEach((c) => {
        const d = h('div', 'cm' + (c.resolved ? ' resolved' : ''));
        const head = h('div', 'cm-head');
        head.append(h('b', '', c.author), h('small', 'muted', I18N.fmtDate(c.created_at)));
        d.appendChild(head);
        if (cmMode === 'all' && c.scene) { const sc = h('button', 'link small', sceneName(c.scene)); sc.onclick = () => { const i = doc.elements.findIndex((e) => e.id === c.scene); if (i >= 0) { paper.focus(); setCaret(i, 0); } }; d.appendChild(sc); }
        d.appendChild(h('div', 'cm-text', c.text));
        const act = h('div', 'cm-act');
        const res = h('button', 'link small', c.resolved ? t('cm_reopen') : t('cm_resolve'));
        res.onclick = async () => { try { await Store.resolveComment(projectId, c.id, !c.resolved); c.resolved = !c.resolved; updateCmCount(); drawComments(); } catch (e) { Production.toast(Production.errText(e)); } };
        act.appendChild(res);
        if (c.mine || opts.project.role === 'owner') { const del = h('button', 'link small danger-text', t('delete')); del.onclick = async () => { try { await Store.deleteComment(projectId, c.id); comments = comments.filter((x) => x !== c); updateCmCount(); drawComments(); } catch (e) { Production.toast(Production.errText(e)); } }; act.appendChild(del); }
        d.appendChild(act);
        list.appendChild(d);
      });
      const box = h('div', 'cm-new');
      const ta = h('textarea'); ta.rows = 3; ta.placeholder = t('cm_ph'); ta.maxLength = 2000;
      const add = h('button', 'btn small', t('cm_add'));
      add.onclick = async () => {
        if (!ta.value.trim()) return;
        add.disabled = true;
        try { const c = await Store.addComment(projectId, cmMode === 'scene' ? cmScene || '' : cmScene || '', ta.value.trim()); comments.push(c); ta.value = ''; updateCmCount(); drawComments(); }
        catch (e) { Production.toast(Production.errText(e)); }
        add.disabled = false;
      };
      ta.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add.click(); };
      box.append(ta, add);
      list.appendChild(box);
    }

    // ---------- Saving ----------
    let lastStatus = ['saving', ''];
    function setStatus(key, cls) { lastStatus = [key, cls]; status.textContent = t(key); status.className = 'se-status ' + (cls || ''); }
    function changed(full = true) {
      if (readOnly) { refresh(); return; }
      dirty = true;
      if (full) refresh(); else refresh();
      setStatus('unsaved', 'warn');
      try { localStorage.setItem(backupKey, JSON.stringify({ at: Date.now(), version, doc })); } catch (e) { /* ignore */ }
      clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 1200);
    }
    async function save(force) {
      if (saving) { clearTimeout(saveTimer); saveTimer = setTimeout(save, 800); return; }
      if (!dirty && !force) return;
      clearTimeout(retryTimer);
      saving = true; dirty = false;
      setStatus('saving');
      ensureIds();
      const st = Fountain.stats(doc);
      try {
        const r = await Store.saveDoc(projectId, 'script', doc, version, { pages: exactPages || st.pages, scenes: st.scenes }, force === true);
        version = r.version;
        try { localStorage.removeItem(backupKey); } catch (e) { /* ignore */ }
        if (!dirty) setStatus(Store.mode === 'local' ? 'saved_local' : 'saved', 'ok');
      } catch (e) {
        dirty = true;
        if (e.code === 'conflict') { $('.se-conflict').hidden = false; conflictData = e.data; setStatus('unsaved', 'warn'); }
        else { setStatus('save_failed', 'bad'); retryTimer = setTimeout(save, 5000); }
      } finally { saving = false; }
      if (dirty && $('.se-conflict').hidden) { clearTimeout(saveTimer); saveTimer = setTimeout(save, 1200); }
    }
    let conflictData = null;
    $('.se-c-load').addEventListener('click', () => {
      if (!conflictData) return;
      doc = normalize(conflictData.data); version = conflictData.version; dirty = false;
      $('.se-conflict').hidden = true; undo = []; redo = []; renderAll(); setStatus('saved', 'ok');
    });
    $('.se-c-keep').addEventListener('click', () => { $('.se-conflict').hidden = true; dirty = true; save(true); });
    const onUnload = (e) => { if (dirty || saving) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', onUnload);

    // ---------- Toolbar actions ----------
    const ioMenu = $('.se-io-menu'), setMenu = $('.se-set-menu');
    const closeMenus = (e) => { if (!e || !e.target.closest('.menu-wrap')) { ioMenu.hidden = true; setMenu.hidden = true; } };
    document.addEventListener('click', closeMenus);
    $('.se-io').addEventListener('click', () => { setMenu.hidden = true; ioMenu.hidden = !ioMenu.hidden; });
    $('.se-set').addEventListener('click', () => { ioMenu.hidden = true; setMenu.hidden = !setMenu.hidden; });
    $('.se-help').addEventListener('click', () => { $('.se-help-bar').hidden = !$('.se-help-bar').hidden; });
    $('.se-paper-size').addEventListener('change', (e) => { doc.settings.paper = e.target.value; applySettings(); changed(); });
    $('.se-numbers').addEventListener('change', (e) => { doc.settings.numbers = e.target.checked; applySettings(); changed(); });
    $('.se-bold').addEventListener('change', (e) => { doc.settings.bold = e.target.checked; applySettings(); changed(); });
    $('.se-breaks').addEventListener('change', (e) => { doc.settings.breaks = e.target.checked; applySettings(); changed(); });
    $('.se-marks').addEventListener('change', (e) => { doc.settings.marks = e.target.checked; applySettings(); changed(); });
    $('.se-rev-start').addEventListener('click', () => { setMenu.hidden = true; if (!readOnly) startRevision(); });
    ioMenu.addEventListener('click', (e) => {
      const act = e.target.dataset.act; if (!act) return;
      ioMenu.hidden = true;
      syncAll();
      const name = (doc.titlePage.title || project.title || 'script').replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'script';
      if (act === 'import') $('.se-file').click();
      if (act === 'fountain') download(name + '.fountain', Fountain.exportText(doc), 'text/plain');
      if (act === 'fdx') download(name + '.fdx', toFdx(doc), 'application/xml');
      if (act === 'pdf') printScript();
    });
    $('.se-file').addEventListener('change', async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      const text = await f.text();
      const isEmpty = doc.elements.every((x) => !x.x.trim());
      const go = () => {
        pushUndo();
        const parsed = /\.fdx$/i.test(f.name) || /<FinalDraft/i.test(text.slice(0, 500)) ? fromFdx(text) : Fountain.parse(text);
        doc.elements = parsed.elements.length ? parsed.elements : [{ t: 'scene', x: '' }];
        doc.titlePage = { ...doc.titlePage, ...parsed.titlePage };
        renderAll(); setCaret(0, 0); changed();
      };
      if (isEmpty) go(); else App.dialog(t('import'), h('p', '', t('import_confirm')), t('import'), go);
    });
    $('.se-tp').addEventListener('click', titlePageDialog);

    function download(name, text, type) {
      const a = h('a'); a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' })); a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }

    function titlePageDialog() {
      const tp = doc.titlePage;
      const fields = [['title', 'tp_title'], ['credit', 'tp_credit'], ['author', 'tp_author'], ['source', 'tp_source'], ['draft', 'tp_draft'], ['contact', 'tp_contact']];
      const body = h('div', 'form');
      fields.forEach(([k, label]) => {
        const l = h('label'); l.append(h('span', '', t(label)));
        const inp = k === 'contact' ? h('textarea') : h('input');
        inp.name = k; inp.value = tp[k] || (k === 'title' ? project.title : k === 'credit' ? t('tp_credit_default') : '');
        if (k === 'contact') inp.rows = 3;
        l.appendChild(inp); body.appendChild(l);
      });
      App.dialog(t('title_page'), body, t('save'), () => {
        pushUndo();
        fields.forEach(([k]) => { doc.titlePage[k] = body.querySelector(`[name=${k}]`).value.trim(); });
        changed();
      });
    }

    // ---------- Final Draft (.fdx) ----------
    function fromFdx(xml) {
      const d = new DOMParser().parseFromString(xml, 'application/xml');
      const elements = [];
      d.querySelectorAll('Content > Paragraph').forEach((p) => {
        const type = FDX_TYPES[p.getAttribute('Type')] || 'action';
        const x = [...p.querySelectorAll('Text')].map((n) => n.textContent).join('');
        if (x.trim()) elements.push({ t: type, x });
      });
      return { titlePage: {}, elements };
    }
    function toFdx(d) {
      const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const paras = d.elements.filter((e) => e.x.trim()).map((e) => `    <Paragraph Type="${FDX_NAMES[e.t] || 'Action'}"><Text>${esc(['scene', 'character', 'transition', 'shot'].includes(e.t) ? e.x.toUpperCase() : e.x)}</Text></Paragraph>`).join('\n');
      return `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n<FinalDraft DocumentType="Script" Template="No" Version="5">\n  <Content>\n${paras}\n  </Content>\n</FinalDraft>\n`;
    }

    // ---------- PDF / print ----------
    function printScript() {
      const tp = doc.titlePage;
      const pr = h('div', 'print-root' + (doc.settings.numbers ? ' numbers' : '') + (doc.settings.bold !== false ? ' bold-scenes' : '') + (doc.revision && doc.settings.marks !== false ? ' marks' : ''));
      const base = doc.revision ? new Set(doc.revision.base || []) : null;
      if (tp.title || project.title) {
        const page = h('section', 'print-title');
        const mid = h('div', 'pt-mid');
        mid.append(h('div', 'pt-title', (tp.title || project.title).toUpperCase()));
        if (tp.credit) mid.append(h('div', 'pt-line', tp.credit));
        if (tp.author) tp.author.split('\n').forEach((a) => mid.append(h('div', 'pt-line', a)));
        if (tp.source) mid.append(h('div', 'pt-src', tp.source));
        page.append(mid);
        const foot = h('div', 'pt-foot');
        foot.append(h('div', 'pt-contact', tp.contact || ''), h('div', 'pt-draft', tp.draft || ''));
        page.append(foot);
        pr.appendChild(page);
      }
      const body = h('section', 'print-body');
      doc.elements.forEach((el) => { if (el.x.trim() || el.t === 'action') { const d = h('div', 'el el-' + el.t + (base && el.x.trim() && !base.has(elHash(el)) ? ' revised' : ''), el.x); body.appendChild(d); } });
      pr.appendChild(body);
      const style = h('style', '', `@page { size: ${doc.settings.paper === 'letter' ? 'letter' : 'A4'}; margin: 1in 1in 1in 1.5in; @top-right { content: counter(page) "."; font-family: 'Courier Prime', 'Courier New', monospace; font-size: 12pt; }${doc.revision ? ` @top-left { content: "${revLabel().replace(/["\\]/g, '')}"; font-family: 'Courier Prime', 'Courier New', monospace; font-size: 10pt; }` : ''} } @page :first { counter-reset: page 0; @top-right { content: none; } }`);
      document.head.appendChild(style);
      document.body.appendChild(pr);
      document.body.classList.add('printing');
      const done = () => { document.body.classList.remove('printing'); pr.remove(); style.remove(); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      const prevTitle = document.title; document.title = (tp.title || project.title || 'script');
      setTimeout(() => { window.print(); document.title = prevTitle; setTimeout(done, 500); }, 50);
    }

    // ---------- Loading ----------
    function normalize(d) {
      const base = blankDoc();
      if (!d || typeof d !== 'object') return base;
      const els = Array.isArray(d.elements) ? d.elements.filter((e) => e && ORDER.includes(e.t)).map((e) => (e.id ? { t: e.t, x: String(e.x || ''), id: String(e.id) } : { t: e.t, x: String(e.x || '') })) : [];
      const rev = d.revision && typeof d.revision === 'object' ? { n: Number(d.revision.n) || 1, date: String(d.revision.date || ''), base: Array.isArray(d.revision.base) ? d.revision.base.map(String) : [] } : null;
      return { titlePage: { ...base.titlePage, ...(d.titlePage || {}) }, elements: els.length ? els : base.elements, settings: { ...base.settings, ...(d.settings || {}) }, revision: rev };
    }
    (async () => {
      setStatus('saving');
      status.textContent = t('loading');
      let r;
      try { r = await Store.loadDoc(projectId, 'script'); } catch (e) { r = null; }
      let backup = null;
      try { backup = JSON.parse(localStorage.getItem(backupKey) || 'null'); } catch (e) { /* ignore */ }
      if (r) { doc = normalize(r.data); version = r.version || 0; }
      if (backup && (!r || (backup.version >= version && backup.at > (r.updated_at || 0)))) {
        doc = normalize(backup.doc); dirty = true; // unsaved work from last time: save it now
      }
      if (!r && !backup) { setStatus('err_network', 'bad'); }
      renderAll();
      if (dirty) { setStatus('unsaved', 'warn'); save(); } else setStatus(Store.mode === 'local' ? 'saved_local' : 'saved', 'ok');
      if (readOnly) { paper.contentEditable = 'false'; root.querySelector('.se').classList.add('readonly'); }
      else { paper.focus(); setCaret(doc.elements.length - 1, doc.elements[doc.elements.length - 1].x.length); }
      loadComments();
    })();

    return {
      relabel() { fillTypeSelect(); I18N.apply(root); setStatus(lastStatus[0], lastStatus[1]); refresh(); onSel(); },
      async flush() { clearTimeout(saveTimer); while (saving) await new Promise((r) => setTimeout(r, 50)); if (dirty) await save(); },
      destroy() {
        if (dirty) save();
        window.removeEventListener('resize', onResize);
        window.removeEventListener('beforeunload', onUnload);
        document.removeEventListener('selectionchange', onSel);
        document.removeEventListener('click', closeMenus);
      },
    };
  }

  window.ScriptEditor = { mount };
})();
