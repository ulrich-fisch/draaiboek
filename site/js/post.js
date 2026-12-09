// Draaiboek: post-production tracker (project module "post", doc kind 'post').
// Data: { versions: [{ id, name, date, link, notes, status: cutting|sent|changes|approved }],
//         notes: [{ id, version, from, tc, text, status: open|done|no, at }],
//         deliverables: [{ id, name, spec, due, done, doneAt, notes }], rounds (feedback rounds included in the quote) }
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const VSTAT = ['cutting', 'sent', 'changes', 'approved'];
  const VPILL = { cutting: '', sent: 'info', changes: 'some', approved: 'ok' };
  // Deliverable presets: [i18n key for the name, spec]
  const PRESETS = [
    ['pd_master', 'ProRes 422 HQ · 1920×1080 · 25p · stereo −23 LUFS'],
    ['pd_web', 'H.264 MP4 · 1920×1080 · 25p · 12 Mbps · −14 LUFS'],
    ['pd_social', 'H.264 MP4 · 1080×1920 (9:16) · burnt-in subtitles'],
    ['pd_square', 'H.264 MP4 · 1080×1080 (1:1)'],
    ['pd_cutdown', '30 s / 15 s / 6 s versions'],
    ['pd_subs', 'SRT subtitle files (Afrikaans + English)'],
    ['pd_stems', 'WAV 48 kHz 24-bit: dialogue, music, effects (M&E)'],
    ['pd_textless', 'Master without titles or subtitles'],
    ['pd_stills', 'JPG stills / thumbnail'],
    ['pd_archive', 'Project file, media and graphics backed up'],
  ];
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const loc = () => (I18N.lang === 'af' ? 'af-ZA' : 'en-ZA');
  const fmtDay = (s) => (s ? new Date(s + 'T12:00:00').toLocaleDateString(loc(), { day: 'numeric', month: 'short' }) : '');
  // "01:23", "1:02:03", "01:02:03:12" at the start of a pasted note
  const TC = /^\s*\[?((?:\d{1,2}:)?\d{1,2}:\d{2}(?::\d{2})?)\]?\s*[-–—:]?\s*/;

  function mount(pane, { projectId }) {
    pane.innerHTML = '';
    const root = h('div', 'pm po');
    pane.appendChild(root);
    const today = iso(new Date());
    const state = { tab: 'versions', ver: '', nst: 'open' };
    try { const v = localStorage.getItem('draaiboek_post_tab'); if (['versions', 'notes', 'deliverables'].includes(v)) state.tab = v; } catch (e) { /* storage off */ }
    const bar = h('div', 'se-toolbar');
    const tabs = h('div', 'seg');
    const status = h('div', 'se-status');
    bar.append(tabs, h('span', 'po-sp'), status);
    const sum = h('div', 'po-sum');
    const body = h('div', 'pm-body po-body');
    root.append(bar, sum, body);
    body.appendChild(h('p', 'muted pad', t('loading')));
    const saver = Production.docSaver(projectId, 'post', status, () => draw());
    const D = () => saver.data;
    const versions = () => D().versions || (D().versions = []);
    const notes = () => D().notes || (D().notes = []);
    const dels = () => D().deliverables || (D().deliverables = []);
    const changed = (redraw = true) => { saver.changed(); if (redraw) draw(); };
    const ro = () => !!(window.App && App.readOnly);
    const verName = (id) => (versions().find((v) => v.id === id) || {}).name || '';

    function drawTabs() {
      tabs.innerHTML = '';
      const open = notes().filter((n) => n.status === 'open').length;
      [['versions', 'po_versions', versions().length], ['notes', 'po_notes', open], ['deliverables', 'po_deliverables', dels().filter((d) => !d.done).length]].forEach(([v, k, n]) => {
        const b = h('button', state.tab === v ? 'on' : '', t(k) + (n ? ' ' + n : '')); b.dataset.v = v;
        b.onclick = () => { state.tab = v; try { localStorage.setItem('draaiboek_post_tab', v); } catch (e) { /* storage off */ } draw(); };
        tabs.appendChild(b);
      });
    }
    function drawSum() {
      sum.innerHTML = '';
      const latest = versions().slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || versions().indexOf(b) - versions().indexOf(a))[0];
      const open = notes().filter((n) => n.status === 'open').length;
      const done = dels().filter((d) => d.done).length;
      const next = dels().filter((d) => !d.done && d.due).sort((a, b) => a.due.localeCompare(b.due))[0];
      const used = versions().filter((v) => v.status === 'changes' || v.status === 'approved' || v.status === 'sent').length;
      const inc = Number(D().rounds) || 0;
      const tile = (icon, big, label, cls) => { const x = h('div', 'ov-stat' + (cls ? ' ' + cls : '')); x.append(h('span', 'ov-si', icon), h('b', '', big), h('span', '', label)); sum.appendChild(x); };
      tile('🎬', latest ? latest.name : '–', latest ? t('po_latest', { s: t('pos_' + latest.status) }) : t('po_no_versions'));
      tile('💬', String(open), t('po_open_notes'), open ? 'warn' : '');
      tile('📦', `${done} / ${dels().length}`, t('po_delivered'));
      tile('⚑', next ? fmtDay(next.due) : '–', next ? t('po_next_due', { n: next.name }) : t('po_nothing_due'), next && next.due < today ? 'warn' : '');
      const rl = h('div', 'ov-stat' + (inc && used > inc ? ' warn' : ''));
      const ri = h('input', 'po-rounds'); ri.type = 'number'; ri.min = 0; ri.max = 20; ri.value = D().rounds || ''; ri.placeholder = '–'; ri.disabled = ro(); ri.title = t('po_rounds_hint');
      ri.onchange = () => { D().rounds = ri.value; changed(); };
      const rb = h('b'); rb.append(String(used), ' / ', ri);
      rl.append(h('span', 'ov-si', '↺'), rb, h('span', '', inc && used > inc ? t('po_rounds_over') : t('po_rounds')));
      sum.appendChild(rl);
    }

    // ---------- Versions ----------
    function drawVersions() {
      const top = h('div', 'po-top');
      if (!ro()) { const b = h('button', 'btn', '+ ' + t('po_add_version')); b.onclick = () => versionDialog(); top.appendChild(b); }
      top.appendChild(h('p', 'muted small', t('po_versions_hint')));
      body.appendChild(top);
      if (!versions().length) { body.appendChild(h('p', 'muted pad', t('po_versions_empty'))); return; }
      const list = h('div', 'po-vlist');
      versions().slice().reverse().forEach((v) => {
        const card = h('div', 'po-ver st-' + v.status);
        const hd = h('div', 'po-vhead');
        hd.append(h('b', '', v.name), h('span', 'gr-pill ' + VPILL[v.status], t('pos_' + v.status)), h('small', 'muted', fmtDay(v.date)));
        card.appendChild(hd);
        if (v.notes) card.appendChild(h('p', 'small', v.notes));
        const n = notes().filter((x) => x.version === v.id), open = n.filter((x) => x.status === 'open').length;
        const row = h('div', 'rq-actions');
        if (v.link) { const a = h('a', 'btn ghost small', '▶ ' + t('po_watch')); a.href = v.link; a.target = '_blank'; a.rel = 'noopener'; row.appendChild(a); }
        const nb = h('button', 'btn ghost small', `💬 ${t('po_notes_n', { n: n.length, o: open })}`); nb.onclick = () => { state.tab = 'notes'; state.ver = v.id; draw(); }; row.appendChild(nb);
        if (!ro()) {
          const ss = h('select', 'po-vst'); VSTAT.forEach((s) => { const o = h('option', '', t('pos_' + s)); o.value = s; ss.appendChild(o); }); ss.value = v.status;
          ss.onchange = () => { v.status = ss.value; changed(); };
          const ed = h('button', 'icon', '✎'); ed.title = t('po_edit_version'); ed.onclick = () => versionDialog(v);
          row.append(ss, ed);
        }
        card.appendChild(row);
        list.appendChild(card);
      });
      body.appendChild(list);
    }
    function versionDialog(v) {
      const isNew = !v;
      const x = v ? { ...v } : { id: Production.newId(), name: 'v' + (versions().length + 1), date: today, link: '', notes: '', status: 'cutting' };
      const f = h('div', 'form');
      const lab = (k, el) => { const l = h('label'); l.append(h('span', '', t(k)), el); return l; };
      const name = h('input'); name.maxLength = 60; name.value = x.name; name.placeholder = 'v1, Rough cut, Fine cut…';
      const date = h('input'); date.type = 'date'; date.value = x.date;
      const st = h('select'); VSTAT.forEach((s) => { const o = h('option', '', t('pos_' + s)); o.value = s; st.appendChild(o); }); st.value = x.status;
      const link = h('input'); link.type = 'url'; link.maxLength = 500; link.value = x.link; link.placeholder = 'https://vimeo.com/… · frame.io · Google Drive';
      const nt = h('textarea'); nt.rows = 3; nt.maxLength = 1000; nt.value = x.notes; nt.placeholder = t('po_version_notes_ph');
      const g = h('div', 'gr-grid'); g.append(lab('po_v_name', name), lab('bk_date', date), lab('bk_status', st));
      f.append(g, lab('po_v_link', link), lab('ab_notes', nt));
      const close = App.dialog(t(isNew ? 'po_add_version' : 'po_edit_version'), f, t('save'), () => {
        if (!name.value.trim()) { name.focus(); throw Object.assign(new Error('name'), { code: 'gear_name' }); }
        let url = link.value.trim(); if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
        Object.assign(x, { name: name.value.trim(), date: date.value || today, status: st.value, link: url, notes: nt.value.trim() });
        const i = versions().findIndex((y) => y.id === x.id); if (i >= 0) versions()[i] = x; else versions().push(x);
        changed();
      });
      if (!isNew) {
        const del = h('button', 'btn ghost danger-text', t('delete')); del.type = 'button';
        del.onclick = () => { close(); App.dialog(t('delete'), h('p', '', t('po_delete_version', { n: v.name })), t('delete'), () => { D().versions = versions().filter((y) => y.id !== v.id); notes().forEach((n) => { if (n.version === v.id) n.version = ''; }); changed(); }, true); };
        close.el.querySelector('.modal-actions').prepend(del);
      }
      close.el.classList.add('wide');
    }

    // ---------- Feedback notes ----------
    function drawNotes() {
      const top = h('div', 'po-filters gr-filters');
      const vs = h('select'); const v0 = h('option', '', t('po_all_versions')); v0.value = ''; vs.appendChild(v0);
      versions().forEach((v) => { const o = h('option', '', v.name); o.value = v.id; vs.appendChild(o); }); vs.value = state.ver;
      vs.onchange = () => { state.ver = vs.value; draw(); };
      const chips = h('div', 'gr-chips');
      [['open', 'pon_open'], ['done', 'pon_done'], ['no', 'pon_no'], ['', 'gear_all']].forEach(([s, k]) => {
        const n = notes().filter((x) => (!state.ver || x.version === state.ver) && (!s || x.status === s)).length;
        const b = h('button', 'gr-chip' + (state.nst === s ? ' on' : '')); b.type = 'button'; b.append(t(k) + ' ', h('small', '', String(n))); b.onclick = () => { state.nst = s; draw(); }; chips.appendChild(b);
      });
      const cp = h('button', 'btn ghost small', '⧉ ' + t('po_copy_editor')); cp.onclick = copyForEditor;
      const pr = h('button', 'btn ghost small', '⎙ ' + t('bk_pdf')); pr.onclick = printNotes;
      top.append(vs, chips, cp, pr);
      body.appendChild(top);
      if (!ro()) {
        // Quick add: version, who, timecode, note — Enter adds
        const add = h('div', 'po-add');
        const av = h('select'); versions().forEach((v) => { const o = h('option', '', v.name); o.value = v.id; av.appendChild(o); }); const none = h('option', '', '–'); none.value = ''; av.appendChild(none);
        av.value = state.ver || (versions().length ? versions()[versions().length - 1].id : '');
        const from = h('input', 'po-from'); from.placeholder = t('po_from_ph'); from.maxLength = 40; from.setAttribute('list', 'po-froms');
        const dl = h('datalist'); dl.id = 'po-froms'; [...new Set(notes().map((n) => n.from).filter(Boolean))].forEach((x) => { const o = h('option'); o.value = x; dl.appendChild(o); });
        try { from.value = localStorage.getItem('draaiboek_post_from') || ''; } catch (e) { /* storage off */ }
        const tc = h('input', 'po-tc'); tc.placeholder = '00:00'; tc.maxLength = 14;
        const tx = h('input', 'po-text'); tx.placeholder = t('po_note_ph'); tx.maxLength = 500;
        const go = h('button', 'btn small', '+'); go.type = 'button';
        const addIt = () => {
          if (!tx.value.trim()) { tx.focus(); return; }
          let text = tx.value.trim(), code = tc.value.trim();
          const m = !code && text.match(TC); if (m) { code = m[1]; text = text.slice(m[0].length); }
          notes().push({ id: Production.newId(), version: av.value, from: from.value.trim(), tc: code, text, status: 'open', at: Date.now() });
          try { localStorage.setItem('draaiboek_post_from', from.value.trim()); } catch (e) { /* storage off */ }
          tx.value = ''; tc.value = ''; changed(); setTimeout(() => { const i = body.querySelector('.po-text'); if (i) i.focus(); }, 0);
        };
        go.onclick = addIt; tx.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addIt(); } };
        const paste = h('button', 'btn ghost small', '⎘ ' + t('po_paste')); paste.type = 'button'; paste.onclick = () => pasteNotes(av.value, from.value.trim());
        add.append(av, from, dl, tc, tx, go, paste);
        body.appendChild(add);
      }
      const list = notes().filter((x) => (!state.ver || x.version === state.ver) && (!state.nst || x.status === state.nst))
        .sort((a, b) => (verName(a.version)).localeCompare(verName(b.version)) || tcSec(a.tc) - tcSec(b.tc) || a.at - b.at);
      if (!list.length) { body.appendChild(h('p', 'muted pad', notes().length ? t('gear_none_match') : t('po_notes_empty'))); return; }
      const box = h('div', 'po-notes');
      list.forEach((n) => {
        const row = h('div', 'po-note st-' + n.status);
        const cb = h('input'); cb.type = 'checkbox'; cb.checked = n.status === 'done'; cb.disabled = ro(); cb.title = t('pon_done');
        cb.onchange = () => { n.status = cb.checked ? 'done' : 'open'; changed(); };
        const tc = h('span', 'po-ntc', n.tc || '');
        const tx = h('span', 'po-ntext', n.text);
        const meta = h('small', 'muted', [n.from, verName(n.version)].filter(Boolean).join(' · '));
        const tools = h('span', 'gr-tools');
        if (!ro()) {
          const no = h('button', 'icon', '⊘'); no.title = t('pon_no'); no.onclick = () => { n.status = n.status === 'no' ? 'open' : 'no'; changed(); };
          const ed = h('button', 'icon', '✎'); ed.title = t('po_edit_note'); ed.onclick = () => {
            const f = h('div', 'form'); const g = h('div', 'gr-grid');
            const mk = (k, v, max) => { const l = h('label'); const i = h('input'); i.maxLength = max; i.value = v || ''; l.append(h('span', '', t(k)), i); g.appendChild(l); return i; };
            const ti = mk('po_tc', n.tc, 14), fi = mk('po_from', n.from, 40); f.appendChild(g);
            const l = h('label'); const ta = h('textarea'); ta.rows = 3; ta.maxLength = 500; ta.value = n.text; l.append(h('span', '', t('po_note')), ta); f.appendChild(l);
            App.dialog(t('po_edit_note'), f, t('save'), () => { if (!ta.value.trim()) throw Object.assign(new Error('x'), { code: 'gear_name' }); Object.assign(n, { tc: ti.value.trim(), from: fi.value.trim(), text: ta.value.trim() }); changed(); });
          };
          const del = h('button', 'icon', '✕'); del.title = t('delete'); del.onclick = () => { D().notes = notes().filter((y) => y !== n); changed(); };
          tools.append(no, ed, del);
        }
        const mid = h('span', 'po-nmid'); mid.append(tx, meta);
        row.append(cb, tc, mid, tools);
        box.appendChild(row);
      });
      body.appendChild(box);
    }
    const tcSec = (tc) => { if (!tc) return 1e9; const p = String(tc).split(':').map(Number); if (p.length === 4) p.pop(); return p.reduce((a, x) => a * 60 + (x || 0), 0); };
    function pasteNotes(version, from) {
      const f = h('div', 'form'); f.appendChild(h('p', 'muted small', t('po_paste_hint')));
      const ta = h('textarea'); ta.rows = 10; ta.placeholder = '00:12 Logo bigger\n00:45 – Swap the music here\n01:10:05 Colour too warm'; f.appendChild(ta);
      App.dialog(t('po_paste'), f, t('gear_paste_add'), () => {
        const lines = ta.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        lines.forEach((l) => { l = l.replace(/^(?:[-•*–]|\d{1,3}[.)])\s+/, ''); const m = l.match(TC); notes().push({ id: Production.newId(), version, from, tc: m ? m[1] : '', text: m ? l.slice(m[0].length) : l, status: 'open', at: Date.now() }); });
        changed(); Production.toast(t('po_pasted', { n: lines.length }));
      }).el.classList.add('wide');
      setTimeout(() => ta.focus(), 30);
    }
    const notesText = () => {
      const list = notes().filter((x) => x.status === 'open' && (!state.ver || x.version === state.ver)).sort((a, b) => tcSec(a.tc) - tcSec(b.tc));
      return `${t('po_notes_for', { v: state.ver ? verName(state.ver) : t('po_all_versions') })}\n\n` + list.map((n) => `☐ ${n.tc ? n.tc + '  ' : ''}${n.text}${n.from ? '  (' + n.from + ')' : ''}`).join('\n');
    };
    async function copyForEditor() { try { await navigator.clipboard.writeText(notesText()); Production.toast(t('po_copied')); } catch (e) { Production.toast(Production.errText(e)); } }
    function printNotes() { const box = h('div'); box.append(h('pre', 'po-print', notesText())); Production.printNode(box, '.print-generic .po-print{font:12px/1.7 Inter,Arial,sans-serif;white-space:pre-wrap}', t('po_notes')); }

    // ---------- Deliverables ----------
    function drawDeliverables() {
      const list = dels();
      const done = list.filter((d) => d.done).length;
      const top = h('div', 'po-top');
      if (!ro()) { const b = h('button', 'btn', '+ ' + t('po_add_deliverable')); b.onclick = () => delDialog(); top.appendChild(b); }
      if (list.length) { const bar = h('div', 'ov-progress po-prog'); const i = h('i'); i.style.width = (done / list.length * 100) + '%'; bar.appendChild(i); top.append(bar, h('small', 'muted', t('po_done_of', { n: done, of: list.length }))); }
      body.appendChild(top);
      if (!ro()) {
        const have = new Set(list.map((d) => d.name));
        const ideas = h('div', 'gr-chips po-ideas'); ideas.appendChild(h('span', 'muted small', t('po_presets')));
        PRESETS.filter(([k]) => !have.has(t(k))).forEach(([k, spec]) => { const b = h('button', 'gr-chip', '+ ' + t(k)); b.type = 'button'; b.onclick = () => { dels().push({ id: Production.newId(), name: t(k), spec, due: '', done: false, notes: '' }); changed(); }; ideas.appendChild(b); });
        body.appendChild(ideas);
      }
      if (!list.length) { body.appendChild(h('p', 'muted pad', t('po_del_empty'))); return; }
      const box = h('div', 'po-dels');
      list.slice().sort((a, b) => (a.done - b.done) || (a.due || '9').localeCompare(b.due || '9')).forEach((d) => {
        const row = h('div', 'po-del' + (d.done ? ' done' : ''));
        const cb = h('input'); cb.type = 'checkbox'; cb.checked = !!d.done; cb.disabled = ro();
        cb.onchange = () => { d.done = cb.checked; d.doneAt = cb.checked ? today : ''; changed(); };
        const mid = h('span', 'po-nmid'); mid.append(h('b', '', d.name), h('small', 'muted', [d.spec, d.notes].filter(Boolean).join(' · ')));
        const due = h('span', 'po-due' + (!d.done && d.due && d.due < today ? ' late' : ''), d.done ? '✓ ' + fmtDay(d.doneAt) : d.due ? t('po_due', { d: fmtDay(d.due) }) : '');
        const tools = h('span', 'gr-tools'); if (!ro()) { const ed = h('button', 'icon', '✎'); ed.onclick = () => delDialog(d); tools.appendChild(ed); }
        if (!ro()) { mid.style.cursor = 'pointer'; mid.onclick = () => delDialog(d); }
        row.append(cb, mid, due, tools);
        box.appendChild(row);
      });
      body.appendChild(box);
    }
    function delDialog(d) {
      const isNew = !d;
      const x = d ? { ...d } : { id: Production.newId(), name: '', spec: '', due: '', done: false, notes: '' };
      const f = h('div', 'form');
      const lab = (k, el) => { const l = h('label'); l.append(h('span', '', t(k)), el); return l; };
      const name = h('input'); name.maxLength = 100; name.value = x.name; name.placeholder = t('pd_master');
      const spec = h('input'); spec.maxLength = 200; spec.value = x.spec; spec.placeholder = 'ProRes 422 HQ · 1920×1080 · 25p';
      const due = h('input'); due.type = 'date'; due.value = x.due;
      const nt = h('input'); nt.maxLength = 300; nt.value = x.notes; nt.placeholder = t('po_del_notes_ph');
      f.append(lab('po_d_name', name), lab('po_d_spec', spec), lab('po_d_due', due), lab('ab_notes', nt));
      const close = App.dialog(t(isNew ? 'po_add_deliverable' : 'po_edit_deliverable'), f, t('save'), () => {
        if (!name.value.trim()) { name.focus(); throw Object.assign(new Error('name'), { code: 'gear_name' }); }
        Object.assign(x, { name: name.value.trim(), spec: spec.value.trim(), due: due.value, notes: nt.value.trim() });
        const i = dels().findIndex((y) => y.id === x.id); if (i >= 0) dels()[i] = x; else dels().push(x);
        changed();
      });
      if (!isNew) { const del = h('button', 'btn ghost danger-text', t('delete')); del.type = 'button'; del.onclick = () => { D().deliverables = dels().filter((y) => y.id !== d.id); close(); changed(); }; close.el.querySelector('.modal-actions').prepend(del); }
    }

    function draw() {
      drawTabs(); drawSum();
      body.innerHTML = '';
      ({ versions: drawVersions, notes: drawNotes, deliverables: drawDeliverables })[state.tab]();
    }
    (async () => {
      try { await saver.load(() => ({ versions: [], notes: [], deliverables: [], rounds: '' })); } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error', Production.errText(e))); return; }
      if (!pane.isConnected) return;
      draw();
    })();
    return { relabel() { if (saver.data) draw(); }, flush: () => saver.flush(), destroy() { saver.flush(); } };
  }

  window.Post = { mount, PRESETS };
})();
