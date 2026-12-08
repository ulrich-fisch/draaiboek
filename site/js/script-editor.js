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
  const K = (s) => Hotkeys.fmt(s);
  const hk = (id) => Hotkeys.keys(id)[0] || ''; // the (first) shortcut of an action, e.g. 'Alt+1'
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
            <button class="btn ghost se-tools-btn">🛠 <span data-i18n="wt_tools"></span></button>
          </div>
          <div class="se-status" aria-live="polite"></div>
        </div>
        <div class="se-help-bar" hidden data-i18n-html="help_body"></div>
        <div class="se-conflict" hidden><span data-i18n="conflict"></span>
          <button class="btn small se-c-load" data-i18n="conflict_reload"></button>
          <button class="btn small ghost se-c-keep" data-i18n="conflict_keep"></button></div>
        <div class="se-body">
          <aside class="se-side">
            <div class="se-tabs"><button class="on" data-tab="scenes" data-i18n="scenes_panel"></button><button data-tab="chars" data-i18n="characters_panel"></button><button data-tab="comments"><span data-i18n="comments"></span> <span class="cm-count"></span></button><button class="se-side-tog" type="button"></button></div>
            <div class="se-list"></div>
          </aside>
          <div class="se-scroll">
            <div class="se-paper-wrap"><div class="se-paper" contenteditable="true" spellcheck="true" role="textbox" aria-multiline="true"></div><div class="pb-layer" aria-hidden="true"></div></div>
            <div class="se-ac" hidden></div>
          </div>
          <aside class="se-tools" hidden></aside>
        </div>
        <div class="se-foot"></div>
        <input type="file" class="se-file" accept=".fountain,.spmd,.txt,.fdx,text/plain" hidden>
      </div>`;
    I18N.apply(root);
    const $ = (s) => root.querySelector(s);
    const paper = $('.se-paper'), scroll = $('.se-scroll'), typeSel = $('.se-type'), status = $('.se-status'), list = $('.se-list'), acBox = $('.se-ac');
    let tab = 'scenes';
    // Writing tools: view preferences live in this browser
    const pref = (k, d) => { try { const v = localStorage.getItem('draaiboek_se_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
    const setPref = (k, v) => { try { localStorage.setItem('draaiboek_se_' + k, JSON.stringify(v)); } catch (e) { /* storage off */ } };
    let zoomPref = pref('zoom', 'fit'), currentZoom = 1, typewriter = !!pref('typewriter', false), focusMode = false;
    let sessionStart = null, lastPages = 0, changedCache = [];

    function fillTypeSelect() {
      typeSel.innerHTML = '';
      ORDER.forEach((k) => { const o = h('option', '', `${t('el_' + k)}${hk('type_' + k) ? '  (' + Hotkeys.label('type_' + k) + ')' : ''}`); o.value = k; typeSel.appendChild(o); });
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
      const fitZ = avail > 0 && avail < w ? avail / w : 1;
      currentZoom = zoomPref === 'fit' ? fitZ : Math.max(0.3, Math.min(3, Number(zoomPref) || 1));
      paper.parentElement.style.zoom = Math.abs(currentZoom - 1) < 0.001 ? '' : currentZoom.toFixed(3);
      const zl = root.querySelector('.st-zoom-val'); if (zl) zl.textContent = Math.round(currentZoom * 100) + '%';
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
      pushUndo(); lastSnap = 0; // typing afterwards is its own undo step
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
      // Other shortcuts (line types, undo, save…) are handled by onKey below, through Hotkeys, so users can change them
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
    const onSel = () => { if (document.activeElement === paper) { const c = caret(); if (c && doc.elements[c.i]) { lastCaret = c; typeSel.value = doc.elements[c.i].t; markCurrentScene(c.i); updateTools(); } } };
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
      lastPages = pages || st.pages || 0;
      if (sessionStart === null) sessionStart = st.words;
      changedCache = changedIdx();
      if (findBox && !findBox.hidden && findState.q) { findState.matches = findMatches(); if (findState.cur >= findState.matches.length) findState.cur = findState.matches.length - 1; paintFind(); findCount(); }
      $('.se-foot').textContent = [st.scenes === 1 ? t('scene1') : t('scenes', { n: st.scenes }), pages ? (pages === 1 ? t('page1') : t('pages', { n: pages })) : t('est_pages', { n: Fountain.fmtPages(st.pages) }), t('words', { n: st.words.toLocaleString() }), doc.revision ? revLabel() : ''].filter(Boolean).join('  ·  ');
      drawList(st);
      updateTools();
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
    root.querySelectorAll('.se-tabs button[data-tab]').forEach((b) => b.addEventListener('click', () => {
      tab = b.dataset.tab;
      root.querySelectorAll('.se-tabs button[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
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

    // ---------- Writing tools panel (right) and keyboard shortcuts ----------
    const tools = $('.se-tools');
    const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
    let findBox = null, qInput = null, repInput = null, caseBox = null;
    const findState = { q: '', matches: [], cur: -1 };
    const kbd = (s) => h('kbd', '', K(s));
    function toolBtn(label, keys, onClick, cls) {
      const b = h('button', 'st-btn' + (cls ? ' ' + cls : '')); b.type = 'button';
      b.appendChild(h('span', 'st-l', label)); if (keys) b.appendChild(kbd(keys));
      b.title = label + (keys ? ` (${K(keys)})` : '');
      b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the cursor where it is in the script
      b.addEventListener('click', onClick);
      return b;
    }
    // Collapsible sections (open/closed remembered in this browser)
    const secState = pref('sections', {});
    const section = (key, icon) => {
      const sc = h('div', 'st-sec' + (secState[key] ? ' shut' : ''));
      const hd = h('button', 'st-h'); hd.type = 'button';
      hd.append(h('span', 'st-hi', icon), h('span', 'st-ht', t(key)), h('span', 'st-chev', '▾'));
      hd.addEventListener('mousedown', (e) => e.preventDefault());
      hd.onclick = () => { sc.classList.toggle('shut'); secState[key] = sc.classList.contains('shut'); setPref('sections', secState); };
      const body = h('div', 'st-body');
      sc.append(hd, body); tools.appendChild(sc);
      return body;
    };
    // A row with a label, an on/off switch and its shortcut
    function switchRow(label, keys, onClick, cls) {
      const b = toolBtn(label, '', onClick, 'st-switchrow ' + cls);
      const right = h('span', 'st-sr'); if (keys) right.appendChild(kbd(keys)); right.appendChild(h('span', 'st-switch', ''));
      b.appendChild(right);
      return b;
    }
    function drawTools() {
      tools.innerHTML = '';
      const head = h('div', 'st-top');
      head.append(h('b', '', '🛠 ' + t('wt_tools')));
      const keysBtn = h('button', 'icon st-topbtn', '⌨'); keysBtn.type = 'button'; keysBtn.title = `${t('wt_shortcuts')} (${Hotkeys.label('shortcuts')})`; keysBtn.onclick = shortcutsDialog;
      const hide = h('button', 'icon st-topbtn', '✕'); hide.type = 'button'; hide.title = `${t('wt_hide')} (${Hotkeys.label('tools')})`; hide.onclick = () => toggleTools(false);
      head.append(keysBtn, hide);
      tools.appendChild(head);
      if (!readOnly) {
        const ty = section('wt_type', '¶');
        const list = h('div', 'st-types');
        ORDER.forEach((k) => { const b = toolBtn(t('el_' + k), hk('type_' + k), () => applyType(k), 'st-type'); b.dataset.k = k; list.appendChild(b); });
        ty.append(list, h('p', 'st-hint', t('wt_type_hint')));
        const ed = section('wt_edit', '↶');
        const row = h('div', 'st-pair');
        row.append(toolBtn('↶ ' + t('wt_undo'), hk('undo'), doUndo, 'st-undo'), toolBtn('↷ ' + t('wt_redo'), hk('redo'), doRedo, 'st-redo'));
        ed.appendChild(row);
      }
      const fs = section('wt_find_sec', '⌕');
      const fake = toolBtn(t('wt_find_ph'), hk('find'), () => openFind(false), 'st-fakesearch');
      fs.appendChild(fake);
      findBox = h('div', 'st-find'); findBox.hidden = true; fs.appendChild(findBox); buildFind();
      const fr = h('div', 'st-pair');
      if (!readOnly) fr.appendChild(toolBtn(t('wt_replace_short'), hk('replace'), () => openFind(true)));
      fr.appendChild(toolBtn(t('wt_goto_short'), hk('goto'), gotoScene));
      fs.appendChild(fr);
      const vw = section('wt_view', '◎');
      const z = h('div', 'st-zoom');
      const zl = h('span', 'st-zlabel', t('wt_zoom'));
      const seg = h('div', 'st-seg');
      const zb = (txt, keys, fn, cls) => { const b = h('button', cls || '', txt); b.type = 'button'; b.title = `${txt === '−' ? t('wt_zoom_out') : txt === '+' ? t('wt_zoom_in') : t('wt_fit')}${keys ? ' (' + K(keys) + ')' : ''}`; b.addEventListener('mousedown', (e) => e.preventDefault()); b.onclick = fn; return b; };
      seg.append(zb('−', hk('zoom_out'), () => zoomStep(-1)), h('span', 'st-zoom-val', Math.round(currentZoom * 100) + '%'), zb('+', hk('zoom_in'), () => zoomStep(1)), zb(t('wt_fit_short'), hk('zoom_fit'), () => setZoom('fit'), 'st-fit'));
      z.append(zl, seg);
      vw.append(z, switchRow(t('wt_focus'), hk('focus'), toggleFocus, 'st-focus'), switchRow(t('wt_typewriter'), hk('typewriter'), toggleTypewriter, 'st-tw'));
      const rv = section('wt_rev', '★');
      const card = h('div', 'st-rev'); card.append(h('i', 'st-sw'), h('div', 'st-rev-t'));
      card.lastChild.append(h('b', 'st-rev-l'), h('small', 'st-rev-n'));
      rv.appendChild(card);
      rv.appendChild(switchRow(t('wt_marks'), hk('marks'), toggleMarks, 'st-marks'));
      const nav = h('div', 'st-pair'); nav.append(toolBtn('↑ ' + t('wt_prev_change'), hk('prev_change'), () => jumpChange(-1), 'st-chg'), toolBtn('↓ ' + t('wt_next_change'), hk('next_change'), () => jumpChange(1), 'st-chg'));
      rv.appendChild(nav);
      if (!readOnly) rv.appendChild(toolBtn(t('rev_start'), hk('new_revision'), startRevision, 'st-revstart'));
      if (!readOnly) {
        const ss = section('wt_session', '✎');
        ss.appendChild(h('div', 'st-stats'));
        const gl = h('label', 'st-goal'); const gi = h('input'); gi.type = 'number'; gi.min = 0; gi.step = 50; gi.placeholder = '500'; gi.value = pref('goal', '') || '';
        gi.oninput = () => { setPref('goal', Number(gi.value) || ''); updateTools(); };
        gl.append(h('span', '', t('wt_goal')), gi); ss.append(gl, h('div', 'st-bar', ''));
        ss.lastChild.appendChild(h('i'));
      }
      updateTools();
    }
    function updateTools() {
      if (!tools || !tools.firstChild) return;
      const c = (document.activeElement === paper && caret()) || lastCaret;
      const cur = c && doc.elements[c.i] ? doc.elements[c.i].t : null;
      tools.querySelectorAll('.st-type').forEach((b) => b.classList.toggle('on', b.dataset.k === cur));
      const u = tools.querySelector('.st-undo'), r = tools.querySelector('.st-redo');
      if (u) u.disabled = !undo.length; if (r) r.disabled = !redo.length;
      const zl = tools.querySelector('.st-zoom-val'); if (zl) zl.textContent = Math.round(currentZoom * 100) + '%';
      tools.querySelector('.st-fit').classList.toggle('on', zoomPref === 'fit');
      tools.querySelector('.st-focus').classList.toggle('on', focusMode);
      tools.querySelector('.st-tw').classList.toggle('on', typewriter);
      const n = changedCache.length;
      tools.querySelector('.st-sw').style.background = doc.revision ? REV_HEX[doc.revision.n % 9] : 'transparent';
      tools.querySelector('.st-rev-l').textContent = revLabel();
      tools.querySelector('.st-rev-n').textContent = !doc.revision ? t('wt_no_rev') : n === 1 ? t('wt_changed1') : t('wt_changed', { n });
      const mk = tools.querySelector('.st-marks'); mk.disabled = !doc.revision; mk.classList.toggle('on', !!doc.revision && doc.settings.marks !== false);
      tools.querySelectorAll('.st-chg').forEach((b) => { b.disabled = !n; });
      const stats = tools.querySelector('.st-stats');
      if (stats && lastStats) {
        const delta = lastStats.words - (sessionStart === null ? lastStats.words : sessionStart);
        stats.innerHTML = '';
        [[t('wt_s_words'), (delta > 0 ? '+' : '') + delta.toLocaleString()], [t('wt_s_pages'), Fountain.fmtPages ? Fountain.fmtPages(lastPages) : String(lastPages)], [t('wt_s_time'), t('wt_s_min', { n: Math.max(1, Math.round(lastPages)) })]]
          .forEach(([a, b]) => { const d = h('div'); d.append(h('span', '', a), h('b', '', b)); stats.appendChild(d); });
        const goal = Number(pref('goal', '')) || 0, bar = tools.querySelector('.st-bar');
        bar.hidden = !goal;
        if (goal) { const pct = Math.max(0, Math.min(100, (delta / goal) * 100)); bar.firstChild.style.width = pct + '%'; bar.classList.toggle('done', pct >= 100); bar.title = pct >= 100 ? t('wt_goal_done') : Math.round(pct) + '%'; }
      }
    }
    function toggleTools(show) {
      const on = show === undefined ? tools.hidden : show;
      tools.hidden = !on; setPref('tools', on);
      $('.se-tools-btn').classList.toggle('on', on);
      fit(); refresh();
    }
    function applyType(k) {
      if (readOnly) return;
      const c = (document.activeElement === paper && caret()) || lastCaret;
      paper.focus(); if (!c) return;
      setCaret(c.i, c.o); syncAll(); setType(c.i, k, true); lastCaret = caret() || c; updateTools();
    }
    function doUndo() { if (readOnly) return; paper.focus(); syncAll(); restore(undo, redo); updateTools(); }
    function doRedo() { if (readOnly) return; paper.focus(); restore(redo, undo); updateTools(); }
    function setZoom(z) { zoomPref = z; setPref('zoom', z); fit(); refresh(); updateTools(); }
    function zoomStep(d) {
      const next = d > 0 ? ZOOMS.find((x) => x > currentZoom + 0.005) || ZOOMS[ZOOMS.length - 1] : [...ZOOMS].reverse().find((x) => x < currentZoom - 0.005) || ZOOMS[0];
      setZoom(next);
    }
    function toggleFocus() { focusMode = !focusMode; document.body.classList.toggle('se-focus', focusMode); fit(); refresh(); updateTools(); if (focusMode) Production.toast(t('wt_focus_on', { k: Hotkeys.label('focus') })); }
    function centerCaret() {
      const sel = getSelection(); if (!sel.rangeCount) return;
      let rect = sel.getRangeAt(0).getBoundingClientRect();
      if (!rect.height) { const b = blockOf(sel.anchorNode); if (!b) return; rect = b.getBoundingClientRect(); }
      const sr = scroll.getBoundingClientRect();
      scroll.scrollTop += (rect.top + rect.height / 2) - (sr.top + sr.height / 2);
    }
    function toggleTypewriter() { typewriter = !typewriter; setPref('typewriter', typewriter); if (typewriter) centerCaret(); updateTools(); }
    paper.addEventListener('input', () => { if (typewriter) requestAnimationFrame(centerCaret); });
    paper.addEventListener('keyup', (e) => { if (typewriter && ['Enter', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Backspace'].includes(e.key)) requestAnimationFrame(centerCaret); });
    function changedIdx() {
      if (!doc.revision) return [];
      const base = new Set(doc.revision.base || []), out = [];
      doc.elements.forEach((el, i) => { if (el.x.trim() && !base.has(elHash(el))) out.push(i); });
      return out;
    }
    function toggleMarks() {
      if (!doc.revision) return;
      doc.settings.marks = doc.settings.marks === false;
      applySettings(); markRevisions();
      if (!readOnly) changed();
      updateTools();
    }
    function jumpChange(d) {
      if (!readOnly) syncAll();
      const idx = changedIdx(); changedCache = idx;
      if (!idx.length) return;
      const c = (document.activeElement === paper && caret()) || lastCaret || { i: -1 };
      let target = d > 0 ? idx.find((i) => i > c.i) : [...idx].reverse().find((i) => i < c.i);
      if (target === undefined) target = d > 0 ? idx[0] : idx[idx.length - 1];
      if (!readOnly) paper.focus();
      setCaret(target, 0); lastCaret = { i: target, o: 0 };
      blocks()[target].scrollIntoView({ block: 'center' });
      updateTools();
    }
    // Find and replace (matches are highlighted with the CSS Highlight API where the browser has it)
    function buildFind() {
      findBox.innerHTML = '';
      qInput = h('input', 'st-q'); qInput.type = 'search'; qInput.placeholder = t('wt_find_ph');
      repInput = h('input', 'st-rep'); repInput.placeholder = t('wt_replace_ph');
      const cl = h('label', 'st-case'); caseBox = h('input'); caseBox.type = 'checkbox'; cl.append(caseBox, h('span', '', t('wt_case')));
      const nav = h('div', 'st-row st-findnav');
      const cnt = h('small', 'st-count');
      nav.append(toolBtn('↑', 'Shift+Enter', () => findStep(-1, false)), toolBtn('↓', 'Enter', () => findStep(1, false)));
      const reps = h('div', 'st-row st-reps');
      reps.append(toolBtn(t('wt_replace_one'), '', replaceOne), toolBtn(t('wt_replace_all'), '', replaceAll));
      const close = h('button', 'icon st-fclose', '✕'); close.type = 'button'; close.title = 'Esc'; close.onclick = closeFind;
      const top = h('div', 'st-ftop'); top.append(qInput, close);
      findBox.append(top, repInput, cl, cnt, nav, reps);
      qInput.oninput = () => { findState.q = qInput.value; runFind(false); };
      caseBox.onchange = () => runFind(false);
      qInput.onkeydown = (e) => {
        if (e.key === 'Enter') { e.preventDefault(); findStep(e.shiftKey ? -1 : 1, false); }
        else if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
      };
      repInput.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); replaceOne(); } else if (e.key === 'Escape') { e.preventDefault(); closeFind(); } };
    }
    function openFind(withReplace) {
      if (tools.hidden) toggleTools(true);
      findBox.hidden = false; tools.querySelector('.st-fakesearch').hidden = true;
      repInput.hidden = readOnly || !withReplace; findBox.querySelector('.st-reps').hidden = readOnly || !withReplace;
      const sel = String(getSelection()).trim();
      if (sel && sel.length < 60 && !sel.includes('\n') && document.activeElement === paper) { qInput.value = sel; findState.q = sel; }
      qInput.focus(); qInput.select();
      runFind(false);
    }
    function closeFind() { findBox.hidden = true; tools.querySelector('.st-fakesearch').hidden = false; clearFindPaint(); findState.matches = []; findState.cur = -1; paper.focus(); if (lastCaret) setCaret(lastCaret.i, lastCaret.o); }
    function findMatches() {
      if (!readOnly) syncAll();
      const q = findState.q, out = [];
      if (!q) return out;
      const cs = caseBox && caseBox.checked, needle = cs ? q : q.toLowerCase();
      doc.elements.forEach((el, i) => { const hay = cs ? el.x : el.x.toLowerCase(); let o = hay.indexOf(needle); while (o >= 0) { out.push({ i, o, len: q.length }); o = hay.indexOf(needle, o + needle.length); } });
      return out;
    }
    function rangeAt(i, a, b) {
      const blk = blocks()[i]; if (!blk) return null;
      const pos = (o) => { const w = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT); let n, left = o; while ((n = w.nextNode())) { if (left <= n.length) return [n, left]; left -= n.length; } return null; };
      const s0 = pos(a), e0 = pos(b); if (!s0 || !e0) return null;
      const r = document.createRange(); r.setStart(s0[0], s0[1]); r.setEnd(e0[0], e0[1]); return r;
    }
    const canPaint = () => typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight !== 'undefined';
    function paintFind() {
      if (!canPaint()) return;
      const all = new Highlight(), cur = new Highlight();
      findState.matches.forEach((m, k) => { const r = rangeAt(m.i, m.o, m.o + m.len); if (r) (k === findState.cur ? cur : all).add(r); });
      CSS.highlights.set('se-find', all); CSS.highlights.set('se-find-cur', cur);
    }
    function clearFindPaint() { if (canPaint()) { CSS.highlights.delete('se-find'); CSS.highlights.delete('se-find-cur'); } }
    function findCount() {
      const el = findBox && findBox.querySelector('.st-count'); if (!el) return;
      const n = findState.matches.length;
      el.textContent = !findState.q ? '' : n ? t('wt_count', { c: findState.cur + 1, n }) : t('wt_no_match');
    }
    function runFind(keepIndex) {
      findState.matches = findMatches();
      const n = findState.matches.length;
      if (!keepIndex) {
        const c = lastCaret || { i: 0, o: 0 };
        const k = findState.matches.findIndex((m) => m.i > c.i || (m.i === c.i && m.o >= c.o));
        findState.cur = n ? (k < 0 ? 0 : k) : -1;
      } else if (findState.cur >= n) findState.cur = n - 1;
      showCur(false);
    }
    function showCur(select) {
      paintFind(); findCount();
      const m = findState.matches[findState.cur]; if (!m) return;
      const blk = blocks()[m.i]; if (!blk) return;
      const rect = blk.getBoundingClientRect(), sr = scroll.getBoundingClientRect();
      if (rect.top < sr.top + 60 || rect.bottom > sr.bottom - 60) blk.scrollIntoView({ block: 'center' });
      if (select) { if (!readOnly) paper.focus(); const r = rangeAt(m.i, m.o, m.o + m.len); if (r) { const sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); } lastCaret = { i: m.i, o: m.o }; }
    }
    function findStep(d, select) {
      if (!findState.q) { openFind(false); return; }
      if (!findState.matches.length) findState.matches = findMatches();
      const n = findState.matches.length; if (!n) { findCount(); return; }
      findState.cur = (findState.cur + d + n) % n;
      showCur(select);
    }
    function replaceOne() {
      if (readOnly) return;
      if (!findState.matches.length) runFind(false);
      const m = findState.matches[findState.cur]; if (!m) return;
      pushUndo();
      const el = doc.elements[m.i];
      el.x = el.x.slice(0, m.o) + repInput.value + el.x.slice(m.o + m.len);
      rerender(m.i, m.i + 1); changed(); lastSnap = 0;
      runFind(true);
    }
    function replaceAll() {
      if (readOnly) return;
      const ms = findMatches(); if (!ms.length) return;
      pushUndo();
      for (let k = ms.length - 1; k >= 0; k--) { const m = ms[k], el = doc.elements[m.i]; el.x = el.x.slice(0, m.o) + repInput.value + el.x.slice(m.o + m.len); }
      full(); changed(); lastSnap = 0;
      Production.toast(ms.length === 1 ? t('wt_replaced1') : t('wt_replaced', { n: ms.length }));
      runFind(false);
    }
    function gotoScene() {
      if (!readOnly) syncAll();
      const scenes = []; doc.elements.forEach((el, i) => { if (el.t === 'scene') scenes.push(i); });
      if (!scenes.length) return;
      const f = h('div', 'form');
      const l = h('label'); const inp = h('input'); inp.type = 'number'; inp.min = 1; inp.max = scenes.length; inp.value = 1;
      l.append(h('span', '', t('wt_goto_label', { n: scenes.length })), inp); f.appendChild(l);
      App.dialog(t('wt_goto'), f, t('wt_go'), () => {
        const n = Math.max(1, Math.min(scenes.length, Math.round(Number(inp.value) || 1)));
        const i = scenes[n - 1];
        if (!readOnly) paper.focus();
        setCaret(i, 0); lastCaret = { i, o: 0 }; blocks()[i].scrollIntoView({ block: 'start' });
      });
      setTimeout(() => { inp.focus(); inp.select(); }, 40);
    }
    // All shortcuts, and changing them: click a shortcut, press the new keys (Esc cancels)
    function shortcutsDialog() {
      const box = h('div', 'st-keys');
      const msg = h('p', 'st-kmsg');
      let capture = null;
      const listener = (e) => {
        if (!box.isConnected) { window.removeEventListener('keydown', listener, true); return; }
        if (!capture) return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.key === 'Escape') { capture = null; msg.textContent = ''; draw(); return; }
        const c = Hotkeys.combo(e); if (!c) return; // just Ctrl / Alt / Shift so far
        const pr = Hotkeys.problem(c);
        if (pr) { msg.textContent = t(pr, { k: K(c) }); msg.className = 'st-kmsg bad'; return; }
        const id = capture; capture = null;
        const taken = Hotkeys.set(id, c);
        const name = (x) => t(Hotkeys.ACTIONS.find((a) => a[0] === x)[2]);
        msg.textContent = t('hk_set', { a: name(id), k: K(c) }) + (taken.length ? ' ' + t('hk_moved', { a: taken.map(name).join(', ') }) : '');
        msg.className = 'st-kmsg ok';
        draw();
      };
      window.addEventListener('keydown', listener, true);
      const draw = () => {
        box.innerHTML = '';
        box.appendChild(h('p', 'muted small', t('hk_intro')));
        box.appendChild(msg);
        const groups = [...new Set(Hotkeys.ACTIONS.map((a) => a[1]))];
        groups.forEach((g) => {
          const rows = Hotkeys.ACTIONS.filter((a) => a[1] === g && !(readOnly && WRITE_ONLY.has(a[0])));
          if (!rows.length) return;
          box.appendChild(h('h3', '', t(g)));
          const tb = h('table');
          rows.forEach(([id, , lab]) => {
            const tr = h('tr'); tr.appendChild(h('td', '', t(lab)));
            const td = h('td');
            const chip = h('button', 'st-kchip' + (capture === id ? ' cap' : '') + (Hotkeys.isCustom(id) ? ' custom' : '')); chip.type = 'button';
            if (capture === id) chip.textContent = t('hk_press');
            else { const ks = Hotkeys.keys(id); if (!ks.length) chip.textContent = t('hk_none'); ks.forEach((k, i) => { if (i) chip.append(' / '); chip.appendChild(kbd(k)); }); }
            chip.title = t('hk_change');
            chip.onclick = () => { capture = capture === id ? null : id; msg.textContent = capture ? t('hk_press_hint') : ''; msg.className = 'st-kmsg'; draw(); };
            td.appendChild(chip);
            if (Hotkeys.isCustom(id)) { const r = h('button', 'icon st-kreset', '↺'); r.type = 'button'; r.title = t('hk_reset'); r.onclick = () => { Hotkeys.reset(id); draw(); }; td.appendChild(r); }
            tr.appendChild(td); tb.appendChild(tr);
          });
          box.appendChild(tb);
        });
        // Keys that always work the same way
        box.appendChild(h('h3', '', t('hk_fixed')));
        const fx = h('table');
        [[t('wt_sc_tab'), 'Tab', 'Shift+Tab'], [t('wt_sc_enter'), 'Enter'], [t('wt_sc_break'), 'Shift+Enter'], [t('wt_sc_esc'), 'Esc']].forEach(([what, ...ks]) => {
          if (readOnly && what !== t('wt_sc_esc')) return;
          const tr = h('tr'); tr.appendChild(h('td', '', what)); const td = h('td', 'st-kfixed'); ks.forEach((k, i) => { if (i) td.append(' / '); td.appendChild(kbd(k)); }); tr.appendChild(td); fx.appendChild(tr);
        });
        box.appendChild(fx);
        const foot = h('div', 'st-kfoot');
        foot.appendChild(h('span', 'muted small', t('hk_saved_note')));
        if (Hotkeys.ACTIONS.some((a) => Hotkeys.isCustom(a[0]))) { const ra = h('button', 'btn ghost small', '↺ ' + t('hk_reset_all')); ra.type = 'button'; ra.onclick = () => { Hotkeys.reset(); msg.textContent = ''; draw(); }; foot.appendChild(ra); }
        box.appendChild(foot);
        box.appendChild(h('p', 'muted small', t('wt_sc_note')));
      };
      draw();
      const close = App.dialog(t('wt_sc_title'), box, t('back'), () => {});
      close.el.querySelector('.modal-actions .btn.ghost').hidden = true;
      close.el.classList.add('wide');
    }
    // Shortcuts that work anywhere on the Script page (Enter / Tab / autocomplete are handled in the editor itself)
    const HANDLERS = {
      ...Object.fromEntries(ORDER.map((k) => ['type_' + k, () => applyType(k)])),
      undo: doUndo, redo: doRedo, save: () => save(),
      find: () => openFind(false), replace: () => openFind(true), find_next: () => findStep(1, true), find_prev: () => findStep(-1, true), goto: gotoScene,
      zoom_in: () => zoomStep(1), zoom_out: () => zoomStep(-1), zoom_fit: () => setZoom('fit'), focus: toggleFocus, typewriter: toggleTypewriter,
      tools: () => toggleTools(), scenes_panel: () => toggleSide(), marks: toggleMarks, next_change: () => jumpChange(1), prev_change: () => jumpChange(-1),
      new_revision: startRevision, shortcuts: shortcutsDialog,
    };
    const WRITE_ONLY = new Set([...ORDER.map((k) => 'type_' + k), 'undo', 'redo', 'save', 'replace', 'new_revision']);
    const NOT_IN_FIELDS = new Set([...ORDER.map((k) => 'type_' + k), 'undo', 'redo']); // in the find box, Ctrl+Z undoes the typing there
    const onKey = (e) => {
      if (e.defaultPrevented || document.querySelector('.modal-back')) return;
      const inPaper = document.activeElement === paper;
      const inField = !inPaper && /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
      if (e.key === 'Escape' && focusMode && !ac) { e.preventDefault(); toggleFocus(); return; }
      const id = Hotkeys.find(e, Object.keys(HANDLERS));
      if (!id || (readOnly && WRITE_ONLY.has(id)) || (inField && NOT_IN_FIELDS.has(id))) return;
      e.preventDefault();
      HANDLERS[id]();
    };
    // Collapse / expand the Scenes · Characters · Comments list (remembered in this browser)
    const sideBtn = $('.se-side-tog');
    function toggleSide(show) {
      const se = root.querySelector('.se');
      const min = show === undefined ? !se.classList.contains('side-min') : !show;
      se.classList.toggle('side-min', min); setPref('side_min', min);
      sideBtn.textContent = min ? '»' : '«';
      sideBtn.title = (min ? t('wt_side_show') : t('wt_side_hide')) + (hk('scenes_panel') ? ` (${Hotkeys.label('scenes_panel')})` : '');
      fit(); refresh();
    }
    sideBtn.onclick = () => toggleSide();
    toggleSide(!pref('side_min', false));
    const offHotkeys = Hotkeys.onChange(() => { fillTypeSelect(); drawTools(); $('.se-tools-btn').title = Hotkeys.label('tools'); });
    document.addEventListener('keydown', onKey);
    $('.se-tools-btn').addEventListener('click', () => toggleTools());
    $('.se-tools-btn').title = Hotkeys.label('tools');
    drawTools();
    toggleTools(!!pref('tools', window.innerWidth >= 1280));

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
      sessionStart = null; // count "words this session" from the loaded script, not from the empty page
      if (dirty) { setStatus('unsaved', 'warn'); save(); } else setStatus(Store.mode === 'local' ? 'saved_local' : 'saved', 'ok');
      if (readOnly) { paper.contentEditable = 'false'; root.querySelector('.se').classList.add('readonly'); }
      else { paper.focus(); setCaret(doc.elements.length - 1, doc.elements[doc.elements.length - 1].x.length); }
      // Opened from the beat board ("open in script"): jump to that scene
      let goto = null; try { goto = sessionStorage.getItem('draaiboek_goto'); sessionStorage.removeItem('draaiboek_goto'); } catch (e) { /* ignore */ }
      const gi = goto ? doc.elements.findIndex((el) => el.id === goto) : -1;
      if (gi >= 0) { setCaret(gi, 0); lastCaret = { i: gi, o: 0 }; setTimeout(() => blocks()[gi] && blocks()[gi].scrollIntoView({ block: 'start' }), 60); }
      loadComments();
    })();

    return {
      relabel() { fillTypeSelect(); I18N.apply(root); drawTools(); toggleSide(!root.querySelector('.se').classList.contains('side-min')); setStatus(lastStatus[0], lastStatus[1]); refresh(); onSel(); },
      async flush() { clearTimeout(saveTimer); while (saving) await new Promise((r) => setTimeout(r, 50)); if (dirty) await save(); },
      destroy() {
        if (dirty) save();
        window.removeEventListener('resize', onResize);
        window.removeEventListener('beforeunload', onUnload);
        document.removeEventListener('selectionchange', onSel);
        document.removeEventListener('click', closeMenus);
        document.removeEventListener('keydown', onKey);
        offHotkeys();
        document.body.classList.remove('se-focus');
        clearFindPaint();
      },
    };
  }

  window.ScriptEditor = { mount };
})();
