// Draaiboek: project media pool (project module "media"). Any files in folders: footage, music, logos, graphics, PDFs, release forms…
// Server side: src/media.js (/api/projects/:id/media…). Uploads go up in parts (Review.sendParts), so big files are fine.
// - Drop files or whole folders on the page, or use Upload files / Upload folder; folder structure is kept.
// - Folders: open, rename, move (drag onto a folder or the path at the top), delete (with everything inside).
// - Files: preview images, video, audio, PDFs and text; download; rename; move; note; colour label.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h } = Production;
  const KIND_ICON = { image: '🖼', video: '🎬', audio: '🎵', pdf: '📕', doc: '📄', sheet: '📊', slides: '📽', archive: '🗜', design: '🎨', project: '🎛', text: '📝', font: '🔤', other: '📎' };
  const EXT_KIND = {
    jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', gif: 'image', heic: 'image', tif: 'image', tiff: 'image', bmp: 'image', avif: 'image', dng: 'image', cr2: 'image', arw: 'image', nef: 'image', exr: 'image', dpx: 'image',
    mp4: 'video', mov: 'video', m4v: 'video', webm: 'video', mxf: 'video', avi: 'video', mkv: 'video', braw: 'video', r3d: 'video', mts: 'video',
    mp3: 'audio', wav: 'audio', aif: 'audio', aiff: 'audio', m4a: 'audio', aac: 'audio', ogg: 'audio', flac: 'audio',
    pdf: 'pdf', doc: 'doc', docx: 'doc', rtf: 'doc', odt: 'doc', pages: 'doc', fountain: 'text', fdx: 'doc', txt: 'text', md: 'text', srt: 'text', vtt: 'text', csv: 'sheet', xls: 'sheet', xlsx: 'sheet', numbers: 'sheet', ods: 'sheet',
    ppt: 'slides', pptx: 'slides', key: 'slides', zip: 'archive', rar: 'archive', '7z': 'archive', psd: 'design', ai: 'design', svg: 'design', eps: 'design', indd: 'design', fig: 'design', aep: 'project', prproj: 'project', drp: 'project', drt: 'project', fcpxml: 'project', xml: 'project', edl: 'project', aaf: 'project', otf: 'font', ttf: 'font', woff: 'font', woff2: 'font',
  };
  const COLORS = ['', '#ef4444', '#f59e0b', '#10b981', '#0ea5e9', '#8b5cf6', '#ec4899'];
  const extOf = (n) => { const m = /\.([a-z0-9]{1,8})$/i.exec(String(n || '')); return m ? m[1].toLowerCase() : ''; };
  const kindOf = (it) => (it.type === 'folder' ? 'folder' : /^image\//.test(it.mime) ? 'image' : /^video\//.test(it.mime) ? 'video' : /^audio\//.test(it.mime) ? 'audio' : it.mime === 'application/pdf' ? 'pdf' : EXT_KIND[extOf(it.name)] || (/^text\//.test(it.mime) ? 'text' : 'other'));
  const viewable = (it) => ['image', 'video', 'audio', 'pdf'].includes(kindOf(it)) || it.mime === 'text/plain';
  const size = (b) => (b >= 1024 ** 3 ? (b / 1024 ** 3).toFixed(b >= 10 * 1024 ** 3 ? 0 : 1) + ' GB' : b >= 1024 ** 2 ? (b / 1024 ** 2).toFixed(b >= 10 * 1024 ** 2 ? 0 : 1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
  const gb = (b) => (b >= 1000 * 1024 ** 3 ? (b / 1024 ** 4).toFixed(1).replace(/\.0$/, '') + ' TB' : b >= 1024 ** 3 ? (b / 1024 ** 3).toFixed(b >= 10 * 1024 ** 3 ? 0 : 1) + ' GB' : Math.max(1, Math.round(b / 1024 ** 2)) + ' MB');
  const loc = () => (I18N.lang === 'af' ? 'af-ZA' : 'en-ZA');
  const when = (ms) => new Date(ms).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' });

  function mount(pane, { projectId }) {
    pane.innerHTML = '';
    const root = h('div', 'pm mp');
    pane.appendChild(root);
    const base = `/api/projects/${projectId}/media`;
    const online = Store.mode === 'server' && window.Review;
    if (!online) { root.appendChild(h('div', 'soon')).append(h('h1', '', t('mod_media')), h('p', '', t('mp_offline'))); return { destroy() {} }; }
    const state = { folder: '', q: '', view: 'grid', sort: 'name', sel: new Set() };
    try { state.folder = sessionStorage.getItem('draaiboek_mp_' + projectId) || ''; const v = localStorage.getItem('draaiboek_mp_view'); if (v === 'list') state.view = 'list'; const so = localStorage.getItem('draaiboek_mp_sort'); if (['name', 'date', 'size', 'type'].includes(so)) state.sort = so; } catch (e) { /* storage off */ }
    let data = { items: [], usage: null, can_edit: false };
    const ro = () => !!(window.App && App.readOnly) || !data.can_edit;
    const bar = h('div', 'se-toolbar mp-bar');
    const crumbs = h('div', 'mp-crumbs');
    const body = h('div', 'pm-body mp-body');
    const queue = h('div', 'mp-queue'); queue.hidden = true;
    root.append(bar, crumbs, body, queue);
    body.appendChild(h('p', 'muted pad', t('loading')));
    const items = () => data.items;
    const byId = (id) => items().find((x) => x.id === id);
    const childrenOf = (fid) => items().filter((x) => x.parent === fid);
    const pathOf = (fid) => { const out = []; let f = byId(fid), i = 0; while (f && i++ < 50) { out.unshift(f); f = byId(f.parent); } return out; };
    const countIn = (fid) => { let n = 0, s = 0; const walk = (id) => childrenOf(id).forEach((x) => { if (x.type === 'folder') walk(x.id); else { n++; s += x.size; } }); walk(fid); return { n, s }; };
    const setFolder = (fid) => { state.folder = fid && byId(fid) ? fid : ''; state.sel.clear(); try { sessionStorage.setItem('draaiboek_mp_' + projectId, state.folder); } catch (e) { /* storage off */ } draw(); };

    async function load() {
      try { data = await Review.call('GET', base); }
      catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error pad', Production.errText(e))); return false; }
      if (state.folder && !byId(state.folder)) state.folder = '';
      return true;
    }
    const refresh = async () => { if (await load()) draw(); };

    // ---------- Upload ----------
    const jobs = []; // { file, parent, pct, ctrl, status: wait|up|done|fail, err }
    let running = 0;
    const busy = () => jobs.some((j) => j.status === 'wait' || j.status === 'up');
    const beforeUnload = (e) => { if (busy()) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', beforeUnload);
    function paintQueue() {
      const live = jobs.filter((j) => j.status !== 'done' || Date.now() - j.doneAt < 4000);
      queue.hidden = !live.length; queue.innerHTML = '';
      if (!live.length) return;
      const left = jobs.filter((j) => j.status === 'wait' || j.status === 'up').length;
      const hd = h('div', 'mp-qh'); hd.append(h('b', '', left ? t('mp_uploading_n', { n: left }) : t('mp_uploads_done')));
      const x = h('button', 'btn ghost small', left ? t('mp_cancel_all') : '✕'); x.type = 'button';
      x.onclick = () => { jobs.forEach((j) => { if (j.status === 'wait') j.status = 'cancel'; if (j.status === 'up') j.ctrl.abort(); }); if (!left) { jobs.length = 0; } paintQueue(); };
      hd.appendChild(x); queue.appendChild(hd);
      live.slice(-8).forEach((j) => {
        const r = h('div', 'mp-qr ' + j.status);
        const b = h('span', 'rv-ubar'); const fill = h('i'); fill.style.width = Math.round((j.pct || 0) * 100) + '%'; b.appendChild(fill);
        r.append(h('small', '', j.file.name), b, h('small', 'muted', j.status === 'fail' ? '⚠ ' + j.err : j.status === 'done' ? '✓' : j.status === 'wait' ? t('mp_waiting') : Math.round((j.pct || 0) * 100) + '%'));
        j.fill = fill; j.lab = r.lastChild;
        queue.appendChild(r);
      });
    }
    async function thumbFor(file, id) {
      let blob = null;
      try {
        if (/^image\/(jpeg|png|webp|gif|avif)$/.test(file.type)) blob = await Production.shrinkImage(file, 480, 0.8);
        else if (/^video\//.test(file.type) || /\.(mp4|mov|m4v|webm)$/i.test(file.name)) blob = (await Review.probe(file)).thumb;
      } catch (e) { blob = null; }
      if (!blob) return;
      try { await fetch(`${base}/items/${id}/thumb`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'image/jpeg' }, body: blob }); } catch (e) { /* no thumbnail */ }
    }
    function pump() {
      while (running < 2) {
        const j = jobs.find((x) => x.status === 'wait'); if (!j) break;
        running++; j.status = 'up'; j.ctrl = new AbortController(); paintQueue();
        (async () => {
          try {
            const mime = j.file.type || (Review.mimeOf(j.file)) || 'application/octet-stream';
            const id = await Review.sendParts(base, { name: j.file.name, mime, size: j.file.size, parent: j.parent }, j.file, { signal: j.ctrl.signal,
              onProgress: (p) => { j.pct = p; if (j.fill) j.fill.style.width = Math.round(p * 100) + '%'; if (j.lab) j.lab.textContent = Math.round(p * 100) + '%'; } });
            await thumbFor(j.file, id);
            j.status = 'done'; j.doneAt = Date.now();
          } catch (e) {
            if (e.code === 'aborted') j.status = 'cancel';
            else { j.status = 'fail'; j.err = e.code === 'storage_full' ? t('mp_full') : e.code === 'too_large' ? t('mp_too_large') : Production.errText(e); if (e.code === 'storage_full') jobs.forEach((x) => { if (x.status === 'wait') { x.status = 'fail'; x.err = t('mp_full'); } }); }
          }
          running--; paintQueue(); pump();
          if (!busy()) { await refresh(); setTimeout(paintQueue, 4200); }
        })();
      }
    }
    // Make (or reuse) the folders on a relative path like "Day 1/Card A", inside `parent`
    const folderCache = new Map();
    async function ensurePath(parent, parts) {
      let cur = parent;
      for (const name of parts) {
        const key = cur + '/' + name.toLowerCase();
        if (folderCache.has(key)) { cur = folderCache.get(key); continue; }
        const have = items().find((x) => x.type === 'folder' && x.parent === cur && x.name.toLowerCase() === name.toLowerCase());
        if (have) { cur = have.id; folderCache.set(key, cur); continue; }
        const r = await Review.call('POST', `${base}/folder`, { name, parent: cur });
        data.items.push(r.item); folderCache.set(key, r.item.id); cur = r.item.id;
      }
      return cur;
    }
    async function addFiles(list, parent = state.folder) {
      if (ro()) return;
      const files = list.filter((x) => x.file && x.file.size > 0);
      if (!files.length) return;
      const total = files.reduce((s, x) => s + x.file.size, 0);
      if (data.usage && data.usage.used + total > data.usage.quota) {
        App.dialog(t('mp_full_title'), h('p', '', t('mp_full_text', { u: gb(data.usage.used), q: gb(data.usage.quota) })), t('pn_see_plans'), () => App.plansDialog('', 'studio'));
        return;
      }
      folderCache.clear();
      try {
        for (const x of files) {
          const dirs = (x.path || '').split('/').filter(Boolean).slice(0, -1);
          const where = dirs.length ? await ensurePath(parent, dirs) : parent;
          jobs.push({ file: x.file, parent: where, pct: 0, status: 'wait' });
        }
      } catch (e) { Production.toast(Production.errText(e)); }
      draw(); paintQueue(); pump();
    }
    function pick(folder) {
      const fi = h('input'); fi.type = 'file'; fi.multiple = true; if (folder) { fi.webkitdirectory = true; fi.setAttribute('webkitdirectory', ''); }
      fi.onchange = () => addFiles([...fi.files].map((f) => ({ file: f, path: folder ? f.webkitRelativePath : '' })));
      fi.click();
    }
    // Dropped files and folders (folders are read with the entries API)
    async function readDrop(dt) {
      const entries = [...(dt.items || [])].map((i) => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null)).filter(Boolean);
      if (!entries.length) return [...(dt.files || [])].map((f) => ({ file: f, path: '' }));
      const out = [];
      const walk = async (en, path) => {
        if (en.isFile) { const f = await new Promise((res, rej) => en.file(res, rej)).catch(() => null); if (f && !/^\./.test(f.name)) out.push({ file: f, path: path + f.name }); return; }
        if (en.isDirectory) {
          const rd = en.createReader();
          for (;;) { const batch = await new Promise((res) => rd.readEntries(res, () => res([]))); if (!batch.length) break; for (const c of batch) await walk(c, path + en.name + '/'); }
        }
      };
      for (const en of entries) await walk(en, '');
      return out;
    }
    let dragDepth = 0;
    const isFileDrag = (e) => [...(e.dataTransfer && e.dataTransfer.types || [])].includes('Files');
    root.addEventListener('dragenter', (e) => { if (!isFileDrag(e) || ro()) return; e.preventDefault(); dragDepth++; root.classList.add('mp-dropping'); });
    root.addEventListener('dragleave', (e) => { if (!isFileDrag(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) root.classList.remove('mp-dropping'); });
    root.addEventListener('dragover', (e) => { if (isFileDrag(e) && !ro()) e.preventDefault(); });
    root.addEventListener('drop', async (e) => {
      if (!isFileDrag(e) || ro()) return;
      e.preventDefault(); dragDepth = 0; root.classList.remove('mp-dropping');
      const into = e.target.closest && e.target.closest('[data-folder]');
      const list = await readDrop(e.dataTransfer);
      addFiles(list, into ? into.dataset.folder : state.folder);
    });

    // ---------- Changes ----------
    async function patch(it, body) { await Review.call('POST', `${base}/items/${it.id}`, body); Object.assign(it, body); }
    async function moveTo(ids, parent) {
      let n = 0;
      for (const id of ids) {
        const it = byId(id); if (!it || it.parent === parent || it.id === parent) continue;
        try { await patch(it, { parent }); n++; } catch (e) { Production.toast(e.code === 'bad_move' ? t('mp_bad_move') : Production.errText(e)); }
      }
      state.sel.clear(); draw();
      if (n) Production.toast(t('mp_moved', { n }));
    }
    function newFolder() {
      const f = h('div', 'form'); const i = h('input'); i.maxLength = 120; i.placeholder = t('mp_folder_ph');
      const l = h('label'); l.append(h('span', '', t('mp_folder_name')), i); f.appendChild(l);
      App.dialog(t('mp_new_folder'), f, t('mp_create'), async () => {
        const name = i.value.trim(); if (!name) throw Object.assign(new Error('x'), { code: 'name_needed' });
        const r = await Review.call('POST', `${base}/folder`, { name, parent: state.folder });
        data.items.push(r.item); draw();
      });
    }
    function quickFolders() { // one click: the usual folder set for a shoot
      if (ro()) return;
      const names = t('mp_quick_set').split('|');
      App.dialog(t('mp_quick'), h('p', '', t('mp_quick_q', { l: names.join(', ') })), t('mp_create'), async () => {
        for (const name of names) { if (!childrenOf(state.folder).some((x) => x.type === 'folder' && x.name.toLowerCase() === name.toLowerCase())) { const r = await Review.call('POST', `${base}/folder`, { name, parent: state.folder }); data.items.push(r.item); } }
        draw();
      });
    }
    function renameDialog(it) {
      const f = h('div', 'form'); const i = h('input'); i.maxLength = 160; i.value = it.name;
      const l = h('label'); l.append(h('span', '', t('mp_name')), i); f.appendChild(l);
      App.dialog(t('mp_rename'), f, t('save'), async () => { const v = i.value.trim(); if (!v) throw Object.assign(new Error('x'), { code: 'name_needed' }); await patch(it, { name: v }); draw(); });
      setTimeout(() => { const dot = it.type === 'file' ? i.value.lastIndexOf('.') : -1; i.setSelectionRange(0, dot > 0 ? dot : i.value.length); }, 40);
    }
    function moveDialog(ids) {
      const f = h('div', 'form');
      const sel = h('select');
      const moving = new Set(ids);
      const blocked = (fid) => { let x = byId(fid), i = 0; while (x && i++ < 50) { if (moving.has(x.id)) return true; x = byId(x.parent); } return false; };
      sel.appendChild(h('option', '', '🏠 ' + t('mod_media'))).value = '';
      const walk = (pid, depth) => childrenOf(pid).filter((x) => x.type === 'folder').sort((a, b) => a.name.localeCompare(b.name)).forEach((x) => { if (blocked(x.id)) return; const o = h('option', '', '  '.repeat(depth) + '📁 ' + x.name); o.value = x.id; sel.appendChild(o); walk(x.id, depth + 1); });
      walk('', 1);
      sel.value = state.folder;
      const l = h('label'); l.append(h('span', '', t('mp_move_to')), sel); f.appendChild(l);
      App.dialog(t('mp_move_n', { n: ids.length }), f, t('mp_move'), () => moveTo(ids, sel.value));
    }
    function deleteDialog(ids) {
      const list = ids.map(byId).filter(Boolean);
      let files = 0, bytes = 0, folders = 0;
      list.forEach((x) => { if (x.type === 'folder') { folders++; const c = countIn(x.id); files += c.n; bytes += c.s; } else { files++; bytes += x.size; } });
      const msg = list.length === 1 && list[0].type === 'folder' ? t('mp_del_folder_q', { n: list[0].name, f: files, s: size(bytes || 0) }) : t('mp_del_q', { n: list.length, s: size(bytes || 0) });
      App.dialog(t('mp_delete'), h('p', '', msg + ' ' + t('mp_del_forever')), t('mp_delete'), async () => {
        for (const x of list) await Review.call('POST', `${base}/items/${x.id}/delete`, {});
        state.sel.clear(); await refresh();
        Production.toast(t('mp_deleted'));
      }, true);
      void folders;
    }
    const fileUrl = (it, dl) => `${base}/items/${it.id}/file${dl ? '?download=1' : ''}`;
    function download(it) { const a = document.createElement('a'); a.href = fileUrl(it, true); a.download = it.name; document.body.appendChild(a); a.click(); a.remove(); }

    // ---------- Preview ----------
    let overlay = null;
    function preview(it) {
      const files = shown().filter((x) => x.type === 'file');
      const back = h('div', 'mp-ov');
      const box = h('div', 'mp-ovbox');
      back.appendChild(box); document.body.appendChild(back);
      const close = () => { back.remove(); document.removeEventListener('keydown', key); overlay = null; };
      overlay = { close };
      const key = (e) => {
        if (e.target.closest && e.target.closest('textarea, input')) return;
        if (e.key === 'Escape') close();
        else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const i = files.indexOf(cur) + (e.key === 'ArrowRight' ? 1 : -1); if (files[i]) show(files[i]); }
      };
      document.addEventListener('keydown', key);
      back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
      let cur = it;
      function show(x) {
        cur = x; box.innerHTML = '';
        const hd = h('div', 'mp-ovh');
        hd.append(h('b', '', x.name), h('small', 'muted', [size(x.size), when(x.created_at), x.uploader].filter(Boolean).join(' · ')));
        const acts = h('div', 'mp-ovacts');
        const dl = h('button', 'btn small', '⬇ ' + t('mp_download')); dl.onclick = () => download(x); acts.appendChild(dl);
        if (!ro()) {
          const rn = h('button', 'btn ghost small', t('mp_rename')); rn.onclick = () => renameDialog(x);
          const mv = h('button', 'btn ghost small', t('mp_move')); mv.onclick = () => { close(); moveDialog([x.id]); };
          const rm = h('button', 'btn ghost small danger-text', '🗑'); rm.title = t('mp_delete'); rm.onclick = () => { close(); deleteDialog([x.id]); };
          acts.append(rn, mv, rm);
        }
        const xb = h('button', 'btn ghost small', '✕'); xb.onclick = close; acts.appendChild(xb);
        hd.appendChild(acts);
        const stage = h('div', 'mp-stage');
        const k = kindOf(x);
        if (k === 'image' && /^image\/(jpeg|png|webp|gif|avif)$/.test(x.mime)) { const im = h('img'); im.src = fileUrl(x); im.alt = x.name; stage.appendChild(im); }
        else if (k === 'video' && /^video\/(mp4|webm|quicktime|x-m4v)$/.test(x.mime)) { const v = h('video'); v.src = fileUrl(x); v.controls = true; v.playsInline = true; v.preload = 'metadata'; stage.appendChild(v); }
        else if (k === 'audio') { const a = h('audio'); a.src = fileUrl(x); a.controls = true; stage.appendChild(a); }
        else if (k === 'pdf') { const fr = h('iframe'); fr.src = fileUrl(x); fr.title = x.name; stage.appendChild(fr); }
        else if (x.mime === 'text/plain' && x.size < 2e6) { const pre = h('pre', 'mp-text', t('loading')); fetch(fileUrl(x), { credentials: 'same-origin' }).then((r) => r.text()).then((s) => { pre.textContent = s; }).catch(() => { pre.textContent = ''; }); stage.appendChild(pre); }
        else { const n = h('div', 'mp-nopreview'); n.append(h('div', 'mp-bigicon', KIND_ICON[k] || KIND_ICON.other), h('p', 'muted', t('mp_no_preview'))); const b = h('button', 'btn', '⬇ ' + t('mp_download')); b.onclick = () => download(x); n.appendChild(b); stage.appendChild(n); }
        const side = h('div', 'mp-ovside');
        const note = h('textarea'); note.rows = 3; note.placeholder = t('mp_note_ph'); note.value = x.note || ''; note.disabled = ro(); note.maxLength = 2000;
        note.onchange = async () => { try { await patch(x, { note: note.value }); draw(); } catch (e) { Production.toast(Production.errText(e)); } };
        const sw = h('div', 'mp-colors');
        COLORS.forEach((c) => { const b = h('button', 'mp-sw' + ((x.color || '') === c ? ' on' : '')); b.type = 'button'; b.style.setProperty('--c', c || 'transparent'); b.title = c ? t('mp_label') : t('mp_no_label'); b.disabled = ro(); b.onclick = async () => { try { await patch(x, { color: c }); show(x); draw(); } catch (e) { Production.toast(Production.errText(e)); } }; sw.appendChild(b); });
        side.append(h('small', 'muted', t('mp_note')), note, h('small', 'muted', t('mp_label')), sw);
        const nav = h('div', 'mp-ovnav');
        const i = files.indexOf(x);
        const pv = h('button', 'btn ghost small', '‹'); pv.disabled = i <= 0; pv.onclick = () => show(files[i - 1]);
        const nx = h('button', 'btn ghost small', '›'); nx.disabled = i < 0 || i >= files.length - 1; nx.onclick = () => show(files[i + 1]);
        nav.append(pv, h('small', 'muted', files.length > 1 ? `${i + 1} / ${files.length}` : ''), nx);
        box.append(hd, stage, side, nav);
      }
      show(it);
    }

    // ---------- Drawing ----------
    function shown() {
      let list;
      if (state.q) { const q = state.q.toLowerCase(); list = items().filter((x) => x.name.toLowerCase().includes(q) || (x.note || '').toLowerCase().includes(q)); }
      else list = childrenOf(state.folder);
      const cmp = { name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }), date: (a, b) => b.created_at - a.created_at, size: (a, b) => b.size - a.size, type: (a, b) => kindOf(a).localeCompare(kindOf(b)) || a.name.localeCompare(b.name) }[state.sort];
      return list.slice().sort((a, b) => (a.type === b.type ? cmp(a, b) : a.type === 'folder' ? -1 : 1));
    }
    function drawBar() {
      bar.innerHTML = '';
      if (!ro()) {
        const upb = h('button', 'btn small', '⬆ ' + t('mp_upload')); upb.onclick = () => pick(false);
        const upf = h('button', 'btn ghost small', '📁⬆ ' + t('mp_upload_folder')); upf.onclick = () => pick(true);
        const nf = h('button', 'btn ghost small', '+ ' + t('mp_new_folder')); nf.onclick = newFolder;
        const qf = h('button', 'btn ghost small', '⚡ ' + t('mp_quick')); qf.title = t('mp_quick_hint'); qf.onclick = quickFolders;
        bar.append(upb, upf, nf, qf);
      }
      const q = h('input', 'mp-search'); q.type = 'search'; q.placeholder = t('mp_search'); q.value = state.q;
      q.oninput = () => { state.q = q.value.trim(); drawList(); drawCrumbs(); };
      const sort = h('select', 'mp-sort'); ['name', 'date', 'size', 'type'].forEach((s) => { const o = h('option', '', t('mp_sort_' + s)); o.value = s; sort.appendChild(o); }); sort.value = state.sort;
      sort.onchange = () => { state.sort = sort.value; try { localStorage.setItem('draaiboek_mp_sort', state.sort); } catch (e) { /* storage off */ } drawList(); };
      const seg = h('div', 'seg');
      [['grid', '▦'], ['list', '☰']].forEach(([v, ic]) => { const b = h('button', state.view === v ? 'on' : '', ic); b.title = t('mp_view_' + v); b.onclick = () => { state.view = v; try { localStorage.setItem('draaiboek_mp_view', v); } catch (e) { /* storage off */ } draw(); }; seg.appendChild(b); });
      bar.append(h('span', 'po-sp'), q, sort, seg);
      if (data.usage) {
        const u = data.usage, pct = Math.min(100, (u.used / (u.quota || 1)) * 100);
        const m = h('div', 'rv-usage' + (pct > 90 ? ' full' : '')); m.title = t('mp_storage_hint');
        const b = h('span', 'rv-ubar'); const fill = h('i'); fill.style.width = pct + '%'; b.appendChild(fill);
        m.append(h('small', '', t('rv_storage', { u: gb(u.used), q: gb(u.quota) })), b);
        bar.appendChild(m);
      }
    }
    function dropTarget(el, fid) { // drag items in the pool onto a folder / the path to move them
      el.dataset.folder = fid;
      if (ro()) return;
      el.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('text/x-mp')) { e.preventDefault(); el.classList.add('mp-over'); } });
      el.addEventListener('dragleave', () => el.classList.remove('mp-over'));
      el.addEventListener('drop', (e) => {
        const raw = e.dataTransfer.getData('text/x-mp'); el.classList.remove('mp-over');
        if (!raw) return; e.preventDefault(); e.stopPropagation();
        moveTo(raw.split(','), fid);
      });
    }
    function drawCrumbs() {
      crumbs.innerHTML = '';
      const home = h('button', 'mp-crumb' + (!state.folder && !state.q ? ' on' : ''), '🏠 ' + t('mod_media')); home.type = 'button'; home.onclick = () => { state.q = ''; setFolder(''); };
      dropTarget(home, ''); crumbs.appendChild(home);
      if (state.q) { crumbs.appendChild(h('span', 'mp-sep', '›')); crumbs.appendChild(h('span', 'mp-crumb on', t('mp_results', { q: state.q }))); }
      else pathOf(state.folder).forEach((f, i, arr) => {
        crumbs.appendChild(h('span', 'mp-sep', '›'));
        const b = h('button', 'mp-crumb' + (i === arr.length - 1 ? ' on' : ''), f.name); b.type = 'button'; b.onclick = () => setFolder(f.id);
        dropTarget(b, f.id); crumbs.appendChild(b);
      });
      // Selection actions
      if (state.sel.size) {
        const acts = h('div', 'mp-selacts');
        acts.appendChild(h('small', '', t('mp_selected', { n: state.sel.size })));
        const files = [...state.sel].map(byId).filter((x) => x && x.type === 'file');
        if (files.length) { const d = h('button', 'btn ghost small', '⬇ ' + t('mp_download')); d.onclick = () => files.forEach((x, i) => setTimeout(() => download(x), i * 400)); acts.appendChild(d); }
        if (!ro()) {
          const mv = h('button', 'btn ghost small', t('mp_move')); mv.onclick = () => moveDialog([...state.sel]);
          const rm = h('button', 'btn ghost small danger-text', '🗑 ' + t('mp_delete')); rm.onclick = () => deleteDialog([...state.sel]);
          acts.append(mv, rm);
        }
        const cl = h('button', 'btn ghost small', '✕'); cl.onclick = () => { state.sel.clear(); draw(); }; acts.appendChild(cl);
        crumbs.appendChild(acts);
      }
    }
    function menuFor(it, anchor) {
      document.querySelectorAll('.mp-menu').forEach((m) => m.remove());
      const m = h('div', 'mp-menu');
      const add = (label, fn, cls) => { const b = h('button', cls || '', label); b.type = 'button'; b.onclick = () => { m.remove(); fn(); }; m.appendChild(b); };
      if (it.type === 'folder') add('📂 ' + t('mp_open'), () => { state.q = ''; setFolder(it.id); });
      else { if (viewable(it)) add('👁 ' + t('mp_preview'), () => preview(it)); add('⬇ ' + t('mp_download'), () => download(it)); }
      if (!ro()) { add('✎ ' + t('mp_rename'), () => renameDialog(it)); add('↪ ' + t('mp_move'), () => moveDialog([it.id])); add('🗑 ' + t('mp_delete'), () => deleteDialog([it.id]), 'danger-text'); }
      document.body.appendChild(m);
      const r = anchor.getBoundingClientRect();
      m.style.top = Math.min(window.innerHeight - m.offsetHeight - 8, r.bottom + 4) + 'px'; m.style.left = Math.max(8, Math.min(window.innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth)) + 'px';
      setTimeout(() => document.addEventListener('mousedown', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', off); } }), 0);
    }
    function itemEl(it) {
      const k = kindOf(it), list = state.view === 'list';
      const el = h('div', `mp-item ${list ? 'row' : 'card'} k-${k}${state.sel.has(it.id) ? ' sel' : ''}`);
      if (it.color) el.style.setProperty('--lab', it.color);
      const cb = h('input', 'mp-cb'); cb.type = 'checkbox'; cb.checked = state.sel.has(it.id); cb.title = t('mp_select');
      cb.onclick = (e) => { e.stopPropagation(); if (cb.checked) state.sel.add(it.id); else state.sel.delete(it.id); el.classList.toggle('sel', cb.checked); drawCrumbs(); };
      const th = h('div', 'mp-th');
      if (it.type === 'file' && it.thumb) { const im = h('img'); im.src = `${base}/items/${it.id}/thumb`; im.alt = ''; im.loading = 'lazy'; th.appendChild(im); if (k === 'video') th.appendChild(h('span', 'mp-play', '▶')); }
      else th.appendChild(h('span', 'mp-icon', it.type === 'folder' ? '📁' : KIND_ICON[k] || KIND_ICON.other));
      if (it.type === 'file' && !it.thumb && !list) th.appendChild(h('span', 'mp-ext', extOf(it.name).toUpperCase()));
      const info = h('div', 'mp-info');
      const c = it.type === 'folder' ? countIn(it.id) : null;
      const inFolder = state.q && it.parent ? (byId(it.parent) || {}).name : '';
      info.append(h('b', 'mp-name', it.name), h('small', 'muted', it.type === 'folder' ? (c.n ? t(c.n === 1 ? 'mp_files_one' : 'mp_files_n', { n: c.n, s: size(c.s) }) : t('mp_empty_folder')) : [size(it.size), list ? when(it.created_at) : '', list ? it.uploader : '', inFolder ? '📁 ' + inFolder : ''].filter(Boolean).join(' · ')));
      if (it.note) info.appendChild(h('small', 'mp-note', '✎ ' + it.note));
      const more = h('button', 'mp-more', '⋯'); more.type = 'button'; more.title = t('mp_more'); more.onclick = (e) => { e.stopPropagation(); menuFor(it, more); };
      el.append(cb, th, info, more);
      el.tabIndex = 0;
      const open = () => { if (it.type === 'folder') { state.q = ''; setFolder(it.id); } else if (viewable(it)) preview(it); else download(it); };
      el.onclick = (e) => { if (e.shiftKey || e.ctrlKey || e.metaKey) { cb.checked = !cb.checked; cb.onclick(e); return; } open(); };
      el.onkeydown = (e) => { if (e.key === 'Enter') open(); else if (e.key === 'Delete' && !ro()) deleteDialog(state.sel.size ? [...state.sel] : [it.id]); };
      if (!ro()) {
        el.draggable = true;
        el.addEventListener('dragstart', (e) => { const ids = state.sel.has(it.id) ? [...state.sel] : [it.id]; e.dataTransfer.setData('text/x-mp', ids.join(',')); e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging'); });
        el.addEventListener('dragend', () => el.classList.remove('dragging'));
      }
      if (it.type === 'folder') dropTarget(el, it.id);
      return el;
    }
    function drawList() {
      body.innerHTML = '';
      const list = shown();
      if (!list.length) {
        const e = h('div', 'mp-empty');
        e.append(h('div', 'mp-bigicon', state.q ? '🔍' : '📂'), h('p', '', state.q ? t('mp_none_found') : state.folder ? t('mp_folder_empty') : t('mp_pool_empty')));
        if (!state.q && !ro()) { e.appendChild(h('p', 'muted small', t('mp_drop_hint'))); const b = h('button', 'btn', '⬆ ' + t('mp_upload')); b.onclick = () => pick(false); e.appendChild(b); if (!state.folder) { const q = h('button', 'btn ghost', '⚡ ' + t('mp_quick')); q.onclick = quickFolders; e.append(' ', q); } }
        body.appendChild(e);
      } else {
        const grid = h('div', state.view === 'list' ? 'mp-list' : 'mp-grid');
        list.forEach((it) => grid.appendChild(itemEl(it)));
        body.appendChild(grid);
        if (!ro()) body.appendChild(h('p', 'muted small pad', t('mp_drop_hint')));
      }
      // Waiting uploads for this folder show as ghosts so it's clear where they will land
      const pending = jobs.filter((j) => (j.status === 'wait' || j.status === 'up') && j.parent === state.folder && !state.q);
      if (pending.length) body.prepend(h('p', 'muted small pad', t('mp_coming', { n: pending.length })));
    }
    function draw() { drawBar(); drawCrumbs(); drawList(); }

    (async () => { if (await load()) draw(); })();
    return { relabel() { draw(); }, destroy() { window.removeEventListener('beforeunload', beforeUnload); if (overlay) overlay.close(); document.querySelectorAll('.mp-menu').forEach((m) => m.remove()); } };
  }
  window.MediaPool = { mount };
})();
