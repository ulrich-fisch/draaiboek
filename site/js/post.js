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
    // ---- Review (uploaded cuts, timed comments, client links): lives on the server, see src/review.js ----
    const online = Store.mode === 'server' && window.Review;
    let rv = null; // { assets, links, usage, part_size, can_edit }
    const uploads = {}; // version id → { pct, ctrl, bar, name }
    const base = `/api/projects/${projectId}/review`;
    const gb = (b) => (b >= 1000 * 1024 ** 3 ? (b / 1024 ** 4).toFixed(b % 1024 ** 4 ? 1 : 0) + ' TB' : b >= 1024 ** 3 ? (b / 1024 ** 3).toFixed(b >= 10 * 1024 ** 3 ? 0 : 1) + ' GB' : Math.max(1, Math.round(b / 1024 ** 2)) + ' MB');
    async function loadReview() {
      if (!online) return;
      try { rv = await Review.call('GET', base); } catch (e) { rv = null; return; }
      // A client approved a cut on the review page: mark the version approved (once)
      let any = false;
      rv.assets.filter((a) => a.approved_at).forEach((a) => { const v = versions().find((x) => x.id === a.version); if (v && (v.approvedSeen || 0) < a.approved_at) { v.status = 'approved'; v.approvedBy = a.approved_by; v.approvedSeen = a.approved_at; any = true; } });
      if (any && !ro()) changed(false);
    }
    const assetsOf = (vid) => (rv ? rv.assets.filter((a) => a.version === vid) : []);
    const busy = () => Object.keys(uploads).length > 0;
    const beforeUnload = (e) => { if (busy()) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', beforeUnload);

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
    function pickFile(cb) { const fi = h('input'); fi.type = 'file'; fi.accept = 'video/*,audio/*,.mov,.mp4,.m4v,.webm,.mp3,.wav,.m4a'; fi.onchange = () => { if (fi.files && fi.files[0]) cb(fi.files[0]); }; fi.click(); }
    function drawVersions() {
      const top = h('div', 'po-top');
      if (!ro() && online && (!rv || rv.can_edit)) { const up = h('button', 'btn', '⬆ ' + t('rv_upload_cut')); up.title = t('rv_upload_hint'); up.onclick = () => pickFile((f) => startUpload(f)); top.appendChild(up); }
      if (!ro()) { const b = h('button', 'btn ghost', '+ ' + t('po_add_version')); b.onclick = () => versionDialog(); top.appendChild(b); }
      top.appendChild(h('p', 'muted small', t(online ? 'rv_versions_hint' : 'po_versions_hint')));
      if (rv && rv.usage && rv.can_edit) {
        const u = rv.usage, pct = Math.min(100, (u.used / (u.quota || 1)) * 100);
        const m = h('div', 'rv-usage' + (pct > 90 ? ' full' : '')); m.title = t('rv_storage_hint');
        const bar = h('span', 'rv-ubar'); const fill = h('i'); fill.style.width = pct + '%'; bar.appendChild(fill);
        m.append(h('small', '', t('rv_storage', { u: gb(u.used), q: gb(u.quota) })), bar);
        top.appendChild(m);
      }
      body.appendChild(top);
      if (!versions().length) { body.appendChild(h('p', 'muted pad', t('po_versions_empty'))); return; }
      const list = h('div', 'po-vlist');
      versions().slice().reverse().forEach((v) => {
        const card = h('div', 'po-ver st-' + v.status);
        const hd = h('div', 'po-vhead');
        hd.append(h('b', '', v.name), h('span', 'gr-pill ' + VPILL[v.status], t('pos_' + v.status)), h('small', 'muted', fmtDay(v.date)));
        card.appendChild(hd);
        if (v.notes) card.appendChild(h('p', 'small', v.notes));
        // The uploaded file (latest one on this version), or an upload in progress
        const up = uploads[v.id], files = assetsOf(v.id), asset = files[files.length - 1];
        if (up) {
          const pr = h('div', 'rv-upl'); const bar = h('span', 'rv-ubar'); const fill = h('i'); fill.style.width = Math.round(up.pct * 100) + '%'; bar.appendChild(fill);
          const lab = h('small', '', t('rv_uploading', { n: up.name, p: Math.round(up.pct * 100) }));
          const x = h('button', 'btn ghost small', t('cancel')); x.type = 'button'; x.onclick = () => up.ctrl.abort();
          pr.append(lab, bar, x); card.appendChild(pr); up.bar = fill; up.lab = lab;
        } else if (asset) {
          const fr = h('div', 'rv-file');
          const th = h('button', 'rv-thumb' + (asset.kind === 'audio' ? ' audio' : '')); th.type = 'button'; th.title = t('rv_open');
          if (asset.thumb && asset.status === 'ready') { const im = h('img'); im.src = `${base}/assets/${asset.id}/thumb`; im.alt = ''; im.loading = 'lazy'; th.appendChild(im); } else th.appendChild(h('span', '', asset.kind === 'audio' ? '♪' : '🎬'));
          th.appendChild(h('span', 'rv-thumb-play', '▶'));
          if (asset.duration) th.appendChild(h('span', 'rv-thumb-dur', Review.short(asset.duration)));
          th.onclick = () => openReview(asset.id);
          const info = h('div', 'rv-finfo');
          info.append(h('b', '', asset.name), h('small', 'muted', [asset.status === 'archived' ? t('rv_archived') : gb(asset.size), t('rv_comments_open', { n: asset.comments, o: asset.open }), files.length > 1 ? t('rv_files_n', { n: files.length }) : ''].filter(Boolean).join(' · ')));
          if (asset.approved_at) info.appendChild(h('span', 'gr-pill ok', '✓ ' + t('rv_approved_by', { n: asset.approved_by })));
          const ob = h('button', 'btn small', '▶ ' + t('rv_open')); ob.type = 'button'; ob.onclick = () => openReview(asset.id); info.appendChild(ob);
          fr.append(th, info); card.appendChild(fr);
        }
        const n = notes().filter((x) => x.version === v.id), open = n.filter((x) => x.status === 'open').length;
        const row = h('div', 'rq-actions');
        if (!up && online && !ro() && (!rv || rv.can_edit)) { const ub = h('button', 'btn ghost small', '⬆ ' + t(asset ? 'rv_upload_new' : 'rv_upload_file')); ub.type = 'button'; ub.onclick = () => pickFile((f) => startUpload(f, v)); row.appendChild(ub); }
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
    // ---- Upload a cut (to an existing version, or as a new version named after the file) ----
    async function startUpload(file, v) {
      const created = !v;
      if (!v) { v = { id: Production.newId(), name: file.name.replace(/\.[a-z0-9]{2,4}$/i, '').slice(0, 60) || 'v' + (versions().length + 1), date: today, link: '', notes: '', status: 'cutting' }; versions().push(v); changed(false); }
      const up = uploads[v.id] = { pct: 0, ctrl: new AbortController(), name: file.name };
      state.tab = 'versions'; draw();
      try {
        await Review.upload(projectId, file, { version: v.id, signal: up.ctrl.signal, onProgress: (p) => { up.pct = p; if (up.bar) { up.bar.style.width = Math.round(p * 100) + '%'; up.lab.textContent = t('rv_uploading', { n: up.name, p: Math.round(p * 100) }); } } });
        delete uploads[v.id];
        if (v.status === 'cutting') { v.status = 'sent'; changed(false); }
        Production.toast(t('rv_uploaded', { n: file.name }));
      } catch (e) {
        delete uploads[v.id];
        // A version made just for this upload, with nothing else in it, goes away again
        if (created && !assetsOf(v.id).length && !notes().some((n) => n.version === v.id)) { D().versions = versions().filter((x) => x.id !== v.id); changed(false); }
        if (e.code === 'aborted') Production.toast(t('rv_upload_cancelled'));
        else if (e.code === 'cant_play') App.dialog(t('rv_cant_play_title'), h('p', '', t('rv_cant_play_upload')), t('tm_got_it'), () => {});
        else if (e.code === 'storage_full') App.plansDialog(t('err_storage_full'));
        else Production.toast(Production.errText(e));
      }
      await loadReview();
      if (pane.isConnected) draw();
    }

    // ---- The review screen (full window) ----
    let overlay = null;
    async function openReview(aid) {
      if (!rv) await loadReview();
      const asset = rv && rv.assets.find((a) => a.id === aid);
      if (!asset) { Production.toast(t('rv_not_found')); return; }
      if (overlay) overlay.close();
      const ov = h('div', 'rv-overlay'); document.body.appendChild(ov);
      const edit = rv.can_edit && !ro();
      const hd = h('div', 'rv-ohead');
      const back = h('button', 'icon rv-x', '✕'); back.type = 'button'; back.title = t('rv_close') + ' (Esc)';
      const ttl = h('div', 'rv-otitle'); ttl.append(h('b', '', verName(asset.version) || asset.name), h('small', 'muted', asset.name));
      // Switch between files of this project
      const sw = h('select', 'rv-switch');
      rv.assets.forEach((a) => { const o = h('option', '', `${verName(a.version) || '—'} · ${a.name}`); o.value = a.id; sw.appendChild(o); });
      sw.value = asset.id; sw.onchange = () => openReview(sw.value);
      const acts = h('div', 'rv-oacts');
      if (asset.approved_at) acts.appendChild(h('span', 'gr-pill ok', '✓ ' + t('rv_approved_by', { n: asset.approved_by })));
      if (edit && asset.status === 'ready') { const sh = h('button', 'btn small', '🔗 ' + t('rv_share')); sh.type = 'button'; sh.onclick = () => shareDialog(asset); acts.appendChild(sh); }
      const exWrap = h('div', 'menu-wrap'); const exB = h('button', 'btn ghost small', '⇩ ' + t('rv_export') + ' ▾'); exB.type = 'button';
      const exM = h('div', 'menu right'); exM.hidden = true;
      const mi = (label, fn) => { const b = h('button', '', label); b.type = 'button'; b.onclick = () => { exM.hidden = true; fn(); }; exM.appendChild(b); };
      mi('📋 ' + t('po_copy_editor'), async () => { try { await navigator.clipboard.writeText(Review.editorText(asset, pl.comments)); Production.toast(t('po_copied')); } catch (e) { Production.toast(Production.errText(e)); } });
      if (!ro()) mi('💬 ' + t('rv_to_notes'), () => toNotes(asset, pl.comments));
      mi('🎞 ' + t('rv_edl'), () => edlDialog(asset, pl.comments));
      mi('▦ ' + t('rv_csv'), () => Review.download(`${asset.name.replace(/\.[^.]+$/, '')}-comments.csv`, Review.toCSV(asset, pl.comments), 'text/csv'));
      mi('🖨 ' + t('bk_pdf'), () => printComments(asset, pl.comments));
      if (asset.status === 'ready') mi('⬇ ' + t('rv_download_file'), () => { const a = h('a'); a.href = `${base}/assets/${asset.id}/file?download=1`; a.download = asset.name; document.body.appendChild(a); a.click(); a.remove(); });
      exB.onclick = (e) => { e.stopPropagation(); exM.hidden = !exM.hidden; };
      ov.addEventListener('click', () => { exM.hidden = true; });
      exWrap.append(exB, exM); acts.appendChild(exWrap);
      if (edit) { const st = h('button', 'icon', '⚙'); st.type = 'button'; st.title = t('rv_settings'); st.onclick = () => settingsDialog(asset); acts.appendChild(st); }
      hd.append(back, ttl, sw, acts);
      const stage = h('div', 'rv-obody');
      ov.append(hd, stage);
      let comments = [];
      try { comments = (await Review.call('GET', `${base}/assets/${asset.id}/comments`)).comments; } catch (e) { Production.toast(Production.errText(e)); }
      if (asset.status === 'archived') stage.appendChild(h('p', 'note rv-arch', t('rv_archived_note')));
      const proot = h('div'); stage.appendChild(proot);
      const pl = Review.player(proot, {
        asset, src: asset.status === 'ready' ? `${base}/assets/${asset.id}/file` : '', poster: asset.thumb ? `${base}/assets/${asset.id}/thumb` : '',
        comments, canComment: true, canResolve: edit,
        api: {
          add: (d) => Review.call('POST', `${base}/assets/${asset.id}/comments`, d),
          edit: (id, text) => Review.call('POST', `${base}/comments/${id}`, { text }),
          done: (id, done) => Review.call('POST', `${base}/comments/${id}`, { done }),
          remove: (id) => Review.call('POST', `${base}/comments/${id}/delete`, {}),
          reload: async () => (await Review.call('GET', `${base}/assets/${asset.id}/comments`)).comments,
        },
      });
      const onEsc = (e) => { if (e.key === 'Escape' && !document.querySelector('.modal-back') && !(e.target.closest && e.target.closest('textarea, input')) && !document.fullscreenElement) close(); };
      document.addEventListener('keydown', onEsc);
      function close() {
        document.removeEventListener('keydown', onEsc); pl.destroy(); ov.remove(); overlay = null;
        if (/\/post\/r\//.test(location.hash)) history.replaceState(null, '', `#/p/${projectId}/post`);
        loadReview().then(() => { if (pane.isConnected) draw(); });
      }
      back.onclick = close;
      overlay = { close, asset };
      const m = location.hash.match(/\/post\/r\/[a-f0-9]{12}\/c(\d+)/); if (m) setTimeout(() => pl.select(Number(m[1])), 400);
    }
    function toNotes(asset, comments) {
      let n = 0;
      comments.filter((c) => !c.parent && !c.done && !notes().some((x) => x.rc === c.id)).forEach((c) => {
        notes().push({ id: Production.newId(), version: asset.version, from: c.author, tc: Review.tc(c.tc, asset.fps, asset.start), text: c.text, status: 'open', at: Date.now(), rc: c.id }); n++;
      });
      if (n) changed(false);
      Production.toast(t('rv_to_notes_done', { n }));
    }
    const tcToSec = (s, fps) => { const m = /^(\d{1,2}):(\d{2}):(\d{2})[:;.](\d{2})$/.exec(String(s).trim()); if (!m) return null; return (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / Math.round(fps || 25); };
    function edlDialog(asset, comments) {
      const f = h('div', 'form');
      const st = h('input'); st.value = '01:00:00:00'; st.placeholder = 'HH:MM:SS:FF';
      const l = h('label'); l.append(h('span', '', t('rv_edl_start')), st);
      f.append(h('p', 'muted small', t('rv_edl_hint')), l);
      App.dialog(t('rv_edl'), f, t('rv_download'), () => {
        const sec = tcToSec(st.value, asset.fps); if (sec == null) { st.focus(); throw Object.assign(new Error('x'), { code: 'bad_tc' }); }
        Review.download(`${asset.name.replace(/\.[^.]+$/, '')}-markers.edl`, Review.toEDL(asset, comments, sec), 'text/plain');
      });
    }
    function printComments(asset, comments) {
      const node = h('div');
      node.append(h('h1', '', verName(asset.version) || asset.name), h('p', '', asset.name));
      const tb = h('table'); tb.innerHTML = `<thead><tr><th>#</th><th>${t('po_tc')}</th><th>${t('po_from')}</th><th>${t('po_note')}</th><th>${t('bk_status')}</th></tr></thead>`;
      const bd = h('tbody'); tb.appendChild(bd);
      comments.filter((c) => !c.parent).forEach((c, i) => { const tr = h('tr'); [String(i + 1), Review.tc(c.tc, asset.fps, asset.start) + (c.end != null ? ' – ' + Review.tc(c.end, asset.fps, asset.start) : ''), c.author,
        c.text + comments.filter((r) => r.parent === c.id).map((r) => `\n↳ ${r.author}: ${r.text}`).join(''), t(c.done ? 'pon_done' : 'pon_open')].forEach((x) => { const td = h('td', '', x); td.style.whiteSpace = 'pre-wrap'; tr.appendChild(td); }); bd.appendChild(tr); });
      node.appendChild(tb);
      Production.printNode(node, 'table{width:100%;border-collapse:collapse;font-size:11pt}td,th{border-bottom:1px solid #ccc;padding:6px;text-align:left;vertical-align:top}th{font-size:9pt;text-transform:uppercase;color:#555}', asset.name);
    }
    function shareDialog(asset) {
      const f = h('div', 'form');
      const lab = (k, el) => { const l = h('label'); l.append(h('span', '', t(k)), el); return l; };
      const nm = h('input'); nm.maxLength = 80; nm.placeholder = t('rv_link_name_ph');
      const ex = h('select'); [[0, 'rv_never'], [7, 'rv_days7'], [30, 'rv_days30']].forEach(([d, k]) => { const o = h('option', '', t(k)); o.value = d; ex.appendChild(o); }); ex.value = 30;
      const ck = (k, on) => { const i = h('input'); i.type = 'checkbox'; i.checked = on; const l = h('label', 'chk'); l.append(i, h('span', '', t(k))); return [l, i]; };
      const [cl, cc] = ck('rv_allow_comments', true), [dl, dc] = ck('rv_allow_download', false);
      const others = rv.assets.filter((a) => a.status === 'ready' && a.id !== asset.id);
      const [al, ac] = ck('rv_include_all', false);
      f.append(h('p', 'muted small', t('rv_share_hint')), lab('rv_link_name', nm), lab('rv_expires', ex), cl, dl);
      if (others.length) f.appendChild(al);
      // Links already made for this cut
      const mine = rv.links.filter((l) => l.assets.includes(asset.id));
      if (mine.length) {
        const box = h('div', 'rv-links'); box.appendChild(h('div', 'tp-label', t('rv_links_existing')));
        mine.forEach((l) => {
          const row = h('div', 'rv-lrow'); const url = `${location.origin}/review.html?t=${l.token}`;
          row.append(h('span', '', (l.name || t('rv_link')) + ' · ' + t('rv_views', { n: l.views }) + (l.expires ? ' · ' + t('rv_until', { d: I18N.fmtDate(l.expires) }) : '')));
          const cp = h('button', 'btn ghost small', t('rv_copy')); cp.type = 'button'; cp.onclick = async () => { try { await navigator.clipboard.writeText(url); Production.toast(t('rv_link_copied')); } catch (e) { prompt('', url); } };
          const rk = h('button', 'btn ghost small danger-text', t('rv_revoke')); rk.type = 'button'; rk.onclick = async () => { try { await Review.call('POST', `${base}/links/${l.token}/revoke`, {}); row.remove(); await loadReview(); } catch (e) { Production.toast(Production.errText(e)); } };
          row.append(cp, rk); box.appendChild(row);
        });
        f.appendChild(box);
      }
      App.dialog(t('rv_share'), f, t('rv_make_link'), async () => {
        const r = await Review.call('POST', `${base}/links`, { assets: ac.checked ? [asset.id, ...others.map((a) => a.id)] : [asset.id], name: nm.value.trim(), days: Number(ex.value), comments: cc.checked, download: dc.checked });
        await loadReview();
        setTimeout(() => linkReady(r.url, nm.value.trim()), 0);
      });
    }
    function linkReady(url, who) {
      const f = h('div', 'form');
      const inp = h('input'); inp.value = url; inp.readOnly = true; inp.onclick = () => inp.select();
      const row = h('div', 'rq-actions');
      const cp = h('button', 'btn', '📋 ' + t('rv_copy')); cp.type = 'button'; cp.onclick = async () => { try { await navigator.clipboard.writeText(url); Production.toast(t('rv_link_copied')); } catch (e) { inp.select(); } };
      const msg = t('rv_share_msg', { u: url });
      const wa = h('a', 'btn ghost', 'WhatsApp'); wa.href = 'https://wa.me/?text=' + encodeURIComponent(msg); wa.target = '_blank'; wa.rel = 'noopener';
      const em = h('a', 'btn ghost', t('email')); em.href = `mailto:?subject=${encodeURIComponent(t('rv_share_subject'))}&body=${encodeURIComponent(msg)}`;
      row.append(cp, wa, em);
      f.append(h('p', '', t('rv_link_ready', { n: who || t('rv_your_client') })), inp, row);
      App.dialog(t('rv_share'), f, t('rv_done'), () => {});
      setTimeout(() => inp.select(), 50);
    }
    function settingsDialog(asset) {
      const f = h('div', 'form');
      const lab = (k, el) => { const l = h('label'); l.append(h('span', '', t(k)), el); return l; };
      const nm = h('input'); nm.maxLength = 160; nm.value = asset.name;
      const fps = h('select'); [23.976, 24, 25, 29.97, 30, 50, 59.94, 60].forEach((x) => { const o = h('option', '', String(x)); o.value = x; fps.appendChild(o); }); fps.value = String(asset.fps);
      if (fps.selectedIndex < 0) fps.value = '25';
      const st = h('input'); st.value = Review.tc(0, asset.fps, asset.start); st.placeholder = 'HH:MM:SS:FF';
      const g = h('div', 'gr-grid'); g.append(lab('rv_fps', fps), lab('rv_start_tc', st));
      f.append(lab('po_v_name', nm), g, h('p', 'muted small', t('rv_settings_hint')));
      const close = App.dialog(t('rv_settings'), f, t('save'), async () => {
        const sec = tcToSec(st.value, Number(fps.value)); if (sec == null) { st.focus(); throw Object.assign(new Error('x'), { code: 'bad_tc' }); }
        await Review.call('POST', `${base}/assets/${asset.id}`, { name: nm.value.trim(), fps: Number(fps.value), start: sec });
        await loadReview(); openReview(asset.id);
      });
      const acts = close.el.querySelector('.modal-actions');
      if (asset.status === 'ready') {
        const ar = h('button', 'btn ghost', t('rv_archive')); ar.type = 'button'; ar.title = t('rv_archive_hint');
        ar.onclick = () => { close(); App.dialog(t('rv_archive'), h('p', '', t('rv_archive_q', { n: asset.name })), t('rv_archive'), async () => { await Review.call('POST', `${base}/assets/${asset.id}/archive`, {}); if (overlay) overlay.close(); }); };
        acts.prepend(ar);
      }
      const del = h('button', 'btn ghost danger-text', t('delete')); del.type = 'button';
      del.onclick = () => { close(); App.dialog(t('delete'), h('p', '', t('rv_delete_file_q', { n: asset.name })), t('delete'), async () => { await Review.call('POST', `${base}/assets/${asset.id}/delete`, {}); if (overlay) overlay.close(); }, true); };
      acts.prepend(del);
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
      await loadReview();
      if (!pane.isConnected) return;
      draw();
      const dl = location.hash.match(/\/post\/r\/([a-f0-9]{12})/); // a link from the activity bell
      if (dl) openReview(dl[1]);
    })();
    return { relabel() { if (saver.data) draw(); }, flush: () => saver.flush(), destroy() { saver.flush(); window.removeEventListener('beforeunload', beforeUnload); if (overlay) overlay.close(); } };
  }

  window.Post = { mount, PRESETS };
})();
