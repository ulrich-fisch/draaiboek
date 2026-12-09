// Draaiboek: locations library (home tab #/locations). Places you have shot or scouted, reusable across projects.
// Data (user doc 'locations'): { locations: [{ id, name, type, status: idea|scouted|approved|unavailable, address, gps, area,
//   contact (address book id), contactName, contactPhone, fee, per: day|flat, photos: [file], cover, permit, parking, power, toilets, noise, light,
//   access, notes, tags, created }] }
// Photos go to /api/me/files (shrunk in the browser first). "Used in" matches script scene headings (INT. VILLA - NIGHT → VILLA).
(function () {
  const t = (k, v) => I18N.t(k, v);
  const { h, money } = Production;
  const TYPES = ['house', 'farm', 'office', 'shop', 'street', 'studio', 'venue', 'nature', 'other'];
  const ICON = { house: '🏠', farm: '🌾', office: '🏢', shop: '🏪', street: '🛣', studio: '🎬', venue: '🎪', nature: '🌳', other: '📍' };
  const STATUS = ['idea', 'scouted', 'approved', 'unavailable'];
  const PILL = { idea: '', scouted: 'info', approved: 'ok', unavailable: 'bad' };
  const DETAILS = ['permit', 'parking', 'power', 'toilets', 'noise', 'light', 'access'];
  const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0; };
  const norm = (s) => String(s || '').trim().toLowerCase();
  // "INT./EXT. OUPA SE PLAAS - DAG" → "oupa se plaas"
  const headingPlace = (x) => norm(String(x || '').replace(/^\s*(INT\.?\/EXT\.?|EXT\.?\/INT\.?|I\/E\.?|INT\.?|EXT\.?|BINNE\.?|BUITE\.?)\s*/i, '').split(/\s+[-–—]\s+/)[0]);
  const mapUrl = (l) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(l.gps || l.address || l.name);

  function mount(pane) {
    pane.innerHTML = '';
    const root = h('div', 'dash lo');
    pane.appendChild(root);
    const state = { q: '', type: '', status: '' };
    const head = h('div', 'dash-head');
    const ht = h('div'); const h1 = h('h1'); const sub = h('p', 'muted small gr-sub'); ht.append(h1, sub);
    const acts = h('div', 'dash-actions'); const status = h('span', 'se-status'); const add = h('button', 'btn');
    acts.append(status, add); head.append(ht, acts);
    const filters = h('div', 'gr-filters'); const body = h('div', 'gr-list');
    root.append(head, filters, body);
    body.appendChild(h('p', 'muted', t('loading')));
    const labels = () => { h1.textContent = t('home_locations'); sub.textContent = t('lo_sub'); add.textContent = '+ ' + t('lo_add'); };
    labels();
    const saver = Production.docSaver(null, 'locations', status, () => draw());
    const list = () => saver.data.locations || (saver.data.locations = []);
    let people = [], projects = [];
    const changed = (redraw = true) => { saver.changed(); if (redraw) draw(); };
    const personOf = (id) => people.find((p) => p.id === id);
    // Projects whose script has a scene set at this location
    const usedIn = (l) => projects.filter((p) => (((p.docs || {}).script || {}).elements || []).some((e) => e.t === 'scene' && headingPlace(e.x) && (headingPlace(e.x) === norm(l.name) || (l.tags && String(l.tags).split(',').map(norm).includes(headingPlace(e.x))))));
    const photoUrl = (name) => Store.userFileUrl(name);

    function drawFilters() {
      filters.innerHTML = '';
      filters.hidden = !list().length;
      const q = h('input', 'gr-q'); q.type = 'search'; q.placeholder = t('lo_search'); q.value = state.q; q.oninput = () => { state.q = q.value; drawBody(); };
      const chips = h('div', 'gr-chips');
      const count = (k) => list().filter((l) => !k || l.type === k).length;
      const chip = (k, label) => { const b = h('button', 'gr-chip' + (state.type === k ? ' on' : '')); b.type = 'button'; b.append(label + ' ', h('small', '', String(count(k)))); b.onclick = () => { state.type = k; drawFilters(); drawBody(); }; return b; };
      chips.appendChild(chip('', t('gear_all')));
      TYPES.filter((k) => count(k)).forEach((k) => chips.appendChild(chip(k, ICON[k] + ' ' + t('lot_' + k))));
      const ss = h('select', 'gr-cond'); [['', 'lo_any_status'], ...STATUS.map((s) => [s, 'los_' + s])].forEach(([v, k]) => { const o = h('option', '', t(k)); o.value = v; ss.appendChild(o); });
      ss.value = state.status; ss.onchange = () => { state.status = ss.value; drawBody(); };
      filters.append(q, chips, ss);
    }
    function drawBody() {
      body.innerHTML = '';
      if (!list().length) {
        const e = h('div', 'empty gr-empty'); e.append(h('div', 'clap', '📍'), h('h2', '', t('lo_empty_title')), h('p', 'muted', t('lo_empty_body')));
        const row = h('div', 'rq-actions'); const b = h('button', 'btn', '+ ' + t('lo_add')); b.onclick = () => edit(); row.appendChild(b);
        const sc = suggestFromScripts(); if (sc.length) { const b2 = h('button', 'btn ghost', t('lo_from_scripts', { n: sc.length })); b2.onclick = () => importFromScripts(sc); row.appendChild(b2); }
        e.appendChild(row); body.appendChild(e); return;
      }
      const term = norm(state.q);
      const rows = list().filter((l) => (!state.type || l.type === state.type) && (!state.status || (l.status || 'idea') === state.status) && (!term || norm([l.name, l.address, l.area, l.tags, l.notes, l.contactName, t('lot_' + l.type)].join(' ')).includes(term)))
        .sort((a, b) => a.name.localeCompare(b.name));
      if (!rows.length) { body.appendChild(h('p', 'muted', t('gear_none_match'))); return; }
      const grid = h('div', 'lo-grid');
      rows.forEach((l) => {
        const card = h('div', 'lo-card');
        const ph = h('div', 'lo-photo');
        const cover = l.cover || (l.photos || [])[0];
        if (cover) { const img = h('img'); img.src = photoUrl(cover); img.alt = ''; img.loading = 'lazy'; ph.appendChild(img); } else ph.append(h('span', '', ICON[l.type] || '📍'));
        if ((l.photos || []).length > 1) ph.appendChild(h('span', 'lo-count', '📷 ' + l.photos.length));
        ph.appendChild(h('span', 'gr-pill lo-st ' + PILL[l.status || 'idea'], t('los_' + (l.status || 'idea'))));
        const info = h('div', 'lo-info');
        info.append(h('b', '', l.name), h('small', '', [ICON[l.type] + ' ' + t('lot_' + l.type), l.area].filter(Boolean).join(' · ')));
        const meta = h('div', 'lo-meta');
        if (num(l.fee)) meta.append(h('span', '', money(num(l.fee)) + (l.per === 'flat' ? '' : ' / ' + t('unit_day'))));
        const used = usedIn(l); if (used.length) meta.append(h('span', 'muted', '🎬 ' + used.map((p) => p.title).join(', ')));
        info.appendChild(meta);
        card.append(ph, info);
        card.onclick = () => edit(l);
        grid.appendChild(card);
      });
      body.appendChild(grid);
    }
    function draw() { drawFilters(); drawBody(); }

    // Scene headings across all projects that are not in the library yet
    function suggestFromScripts() {
      const have = new Set(list().map((l) => norm(l.name)));
      const found = new Map();
      projects.forEach((p) => (((p.docs || {}).script || {}).elements || []).forEach((e) => { if (e.t !== 'scene') return; const k = headingPlace(e.x); if (k && k.length > 1 && !have.has(k) && !found.has(k)) found.set(k, { name: String(e.x).replace(/^\s*\S+\s*/, '').split(/\s+[-–—]\s+/)[0].trim(), project: p.title }); }));
      return [...found.values()];
    }
    function importFromScripts(sc) {
      const f = h('div', 'form'); f.appendChild(h('p', 'muted small', t('lo_from_scripts_hint')));
      const box = h('div', 'gk-pick');
      sc.forEach((x, i) => { const r = h('label', 'gk-pick-r'); const cb = h('input'); cb.type = 'checkbox'; cb.checked = true; cb.dataset.i = i; r.append(cb, h('span', '', x.name), h('small', 'muted', x.project)); box.appendChild(r); });
      f.appendChild(box);
      App.dialog(t('lo_from_scripts_t'), f, t('ab_import_btn'), () => {
        [...box.querySelectorAll('input:checked')].forEach((cb) => { const x = sc[Number(cb.dataset.i)]; const nm = x.name.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase()); list().push(blank({ name: nm, status: 'idea' })); });
        changed();
      }).el.classList.add('wide');
    }
    const blank = (extra) => ({ id: Production.newId(), name: '', type: 'house', status: 'idea', address: '', gps: '', area: '', contact: '', contactName: '', contactPhone: '', fee: '', per: 'day', photos: [], cover: '', permit: '', parking: '', power: '', toilets: '', noise: '', light: '', access: '', notes: '', tags: '', created: Date.now(), ...(extra || {}) });

    // ---------- Add / edit ----------
    function edit(l) {
      const isNew = !l;
      const x = l ? { ...l, photos: [...(l.photos || [])] } : blank({ type: state.type || 'house' });
      const uploaded = []; // photos added in this dialog (removed again if it is cancelled)
      const f = h('div', 'form gr-edit lo-edit');
      const grid = (...els) => { const g = h('div', 'gr-grid'); g.append(...els); return g; };
      const lab = (label, el) => { const l2 = h('label'); l2.append(h('span', '', label), el); return l2; };
      const inp = (key, ph, type, max) => { const i = h(type === 'area' ? 'textarea' : 'input'); if (type && type !== 'area') i.type = type; if (type === 'area') i.rows = 2; if (type === 'number') { i.min = 0; i.step = 'any'; } i.placeholder = ph || ''; i.maxLength = max || 200; i.value = x[key] == null ? '' : x[key]; i.oninput = () => { x[key] = i.value; }; return i; };
      const sel = (key, opts) => { const s = h('select'); opts.forEach(([v, txt]) => { const o = h('option', '', txt); o.value = v; s.appendChild(o); }); s.value = x[key]; s.onchange = () => { x[key] = s.value; }; return s; };
      // Photos
      const gal = h('div', 'lo-gal');
      const drawGal = () => {
        gal.innerHTML = '';
        x.photos.forEach((p) => {
          const th = h('div', 'lo-thumb' + ((x.cover || x.photos[0]) === p ? ' cover' : ''));
          const img = h('img'); img.src = photoUrl(p); img.alt = ''; th.appendChild(img);
          const star = h('button', 'icon', '★'); star.type = 'button'; star.title = t('lo_cover'); star.onclick = () => { x.cover = p; drawGal(); };
          const del = h('button', 'icon', '✕'); del.type = 'button'; del.title = t('delete'); del.onclick = () => { x.photos = x.photos.filter((y) => y !== p); if (x.cover === p) x.cover = ''; drawGal(); };
          const big = h('button', 'icon', '⤢'); big.type = 'button'; big.title = t('co_view'); big.onclick = () => window.Company ? Company.openFile(p) : window.open(photoUrl(p), '_blank');
          th.append(h('div', 'lo-tools'));
          th.lastChild.append(star, big, del);
          gal.appendChild(th);
        });
        const up = h('button', 'lo-up'); up.type = 'button'; up.append(h('span', '', '＋'), h('small', '', t('lo_photos_add')));
        up.onclick = () => {
          const fi = h('input'); fi.type = 'file'; fi.accept = 'image/*'; fi.multiple = true;
          fi.onchange = async () => {
            const files = [...(fi.files || [])].slice(0, 12);
            if (!files.length) return;
            Production.toast(t('lo_uploading', { n: files.length }));
            for (const file of files) {
              try { const small = await Production.shrinkImage(file, 1600, 0.82); const name = await Store.uploadUserFile(small); x.photos.push(name); uploaded.push(name); }
              catch (e) { Production.toast(Production.errText(e)); }
            }
            drawGal();
          };
          fi.click();
        };
        gal.appendChild(up);
      };
      drawGal();
      f.appendChild(gal);
      const nameI = inp('name', t('lo_name_ph'), null, 100);
      const contactS = h('select'); const c0 = h('option', '', t('lo_contact_pick')); c0.value = ''; contactS.appendChild(c0);
      people.slice().sort((a, b) => a.name.localeCompare(b.name)).forEach((p) => { const o = h('option', '', p.name + (p.phone ? ' · ' + p.phone : '')); o.value = p.id; contactS.appendChild(o); });
      contactS.value = x.contact || '';
      const cn = inp('contactName', t('ab_name_ph'), null, 80), cp = inp('contactPhone', '082 123 4567', 'tel', 40);
      contactS.onchange = () => { x.contact = contactS.value; const p = personOf(contactS.value); if (p) { x.contactName = p.name; x.contactPhone = p.phone || ''; cn.value = x.contactName; cp.value = x.contactPhone; } };
      f.append(grid(lab(t('lo_name'), nameI), lab(t('ab_type'), sel('type', TYPES.map((k) => [k, ICON[k] + ' ' + t('lot_' + k)]))), lab(t('lo_status'), sel('status', STATUS.map((s) => [s, t('los_' + s)])))),
        grid(lab(t('ab_address'), inp('address', t('ab_address_ph'), 'area', 300)), lab(t('lo_area'), inp('area', t('lo_area_ph'), null, 80)), lab(t('lo_gps'), inp('gps', '-25.7479, 28.2293', null, 60))),
        grid(lab(t('lo_contact'), contactS), lab(t('lo_contact_name'), cn), lab(t('ab_phone'), cp)),
        grid(lab(t('lo_fee'), inp('fee', '0', 'number')), lab(t('ab_per'), sel('per', [['day', t('unit_day')], ['flat', t('unit_flat')]])), lab(t('lo_tags'), inp('tags', t('lo_tags_ph'), null, 200))));
      const det = h('div', 'gr-grid lo-details'); DETAILS.forEach((k) => det.appendChild(lab(t('lod_' + k), inp(k, t('lod_' + k + '_ph'), null, 200)))); f.appendChild(det);
      f.appendChild(lab(t('ab_notes'), inp('notes', t('lo_notes_ph'), 'area', 2000)));
      let close = null;
      if (!isNew) {
        const box = h('div', 'gr-coming');
        const used = usedIn(l);
        box.appendChild(h('b', 'small', t('lo_used')));
        if (!used.length) box.appendChild(h('p', 'muted small', t('lo_used_none')));
        used.forEach((p) => { const a = h('a', 'gr-crow', '🎬 ' + p.title); a.href = `#/p/${p.id}/script`; a.onclick = () => close(); box.appendChild(a); });
        const row = h('div', 'rq-actions');
        const m = h('a', 'btn ghost small', '🗺 ' + t('lo_map')); m.href = mapUrl(l); m.target = '_blank'; m.rel = 'noopener'; row.appendChild(m);
        const pb = h('button', 'btn ghost small', '＋ ' + t('ab_to_project')); pb.type = 'button'; pb.onclick = () => { close(); toProject(l); }; row.appendChild(pb);
        const cb = h('a', 'btn ghost small', '✍ ' + t('lo_contract')); cb.href = '#/contracts'; cb.onclick = () => close(); row.appendChild(cb);
        box.appendChild(row); f.appendChild(box);
      }
      let saved = false;
      close = App.dialog(isNew ? t('lo_new') : t('lo_edit'), f, t('save'), () => {
        if (!String(x.name || '').trim()) { nameI.focus(); throw Object.assign(new Error('name'), { code: 'gear_name' }); }
        const clean = { ...x, name: String(x.name).trim().slice(0, 100), fee: num(x.fee) || '' };
        const i = list().findIndex((y) => y.id === clean.id); if (i >= 0) list()[i] = clean; else list().push(clean);
        // Photos removed in the dialog are deleted from storage
        if (l) (l.photos || []).filter((p) => !clean.photos.includes(p)).forEach((p) => Store.deleteUserFile(p));
        saved = true; changed();
      });
      // Cancelled: throw away photos uploaded in this dialog
      const obs = new MutationObserver(() => { if (!close.el.isConnected) { obs.disconnect(); if (!saved) uploaded.forEach((p) => Store.deleteUserFile(p)); } });
      obs.observe(document.body, { childList: true, subtree: true });
      if (!isNew) {
        const del = h('button', 'btn ghost danger-text', t('delete')); del.type = 'button';
        del.onclick = () => { saved = true; close(); App.dialog(t('delete'), h('p', '', t('lo_delete_q', { n: l.name })), t('delete'), () => { (l.photos || []).forEach((p) => Store.deleteUserFile(p)); saver.data.locations = list().filter((y) => y.id !== l.id); changed(); }, true); };
        close.el.querySelector('.modal-actions').prepend(del);
      }
      close.el.classList.add('wide');
      setTimeout(() => nameI.focus(), 30);
    }
    // Add a location to a project's Cast & crew list (kind "locations"), so call sheets can use it
    function toProject(l) {
      const editable = projects.filter((p) => !p.role || p.role === 'owner' || p.role === 'editor');
      if (!editable.length) { Production.toast(t('ov_step_project')); return; }
      const f = h('div', 'form'); const lb = h('label'); const s = h('select'); editable.forEach((p) => { const o = h('option', '', p.title); o.value = p.id; s.appendChild(o); }); lb.append(h('span', '', t('ab_which_project')), s); f.append(lb, h('p', 'muted small', t('lo_to_project_hint')));
      App.dialog(t('ab_to_project'), f, t('ab_add_btn'), async () => {
        const r = await Store.loadDoc(s.value, 'contacts');
        const doc = (r && r.data) || { people: [] }; if (!Array.isArray(doc.people)) doc.people = [];
        if (doc.people.some((c) => c.kind === 'locations' && norm(c.name) === norm(l.name))) { Production.toast(t('ab_already_there')); return; }
        doc.people.push({ id: Production.newId(), kind: 'locations', name: l.name, role: l.contactName || '', character: '', email: '', phone: l.contactPhone || '', rate: l.fee || '', per: l.per === 'flat' ? 'flat' : 'day', notes: [l.address, l.gps ? 'GPS ' + l.gps : '', l.parking ? t('lod_parking') + ': ' + l.parking : ''].filter(Boolean).join(' · ') });
        await Store.saveDoc(s.value, 'contacts', doc, (r && r.version) || 0);
        Production.toast(t('ab_added_project', { n: l.name, t: (projects.find((p) => String(p.id) === String(s.value)) || {}).title || '' }));
      });
    }

    add.onclick = () => edit();
    (async () => {
      try {
        const [pe, pj] = await Promise.all([Store.loadUserDoc('people').then((r) => (r.data && r.data.people) || []).catch(() => []), Store.planner().catch(() => []), saver.load(() => ({ locations: [] }))]);
        people = pe; projects = pj || [];
      } catch (e) { body.innerHTML = ''; body.appendChild(h('p', 'error', Production.errText(e))); return; }
      if (!pane.isConnected) return;
      draw();
    })();
    return { relabel() { labels(); if (saver.data) draw(); }, flush: () => saver.flush(), destroy() { saver.flush(); } };
  }

  window.Locations = { mount };
})();
