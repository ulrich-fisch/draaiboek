// Draaiboek: the review player (Frame.io style), shared by the Post-production module and the public review page (review.html).
// Review.player(root, opts) → { setComments, destroy, seek, media }
//   opts: { asset {id, name, kind, duration, fps, start}, src, poster, comments [], canComment, canResolve,
//           api { add(data), edit(id, text), done(id, flag), remove(id), reload() } }
// Review.upload(projectId, file, { version, onProgress, signal }) → asset id (uploads in parts, makes a thumbnail)
// Review.tc(seconds, fps, start) → "HH:MM:SS:FF"; Review.toEDL / toCSV / editorText for handing comments to the edit.
(function () {
  const t = (k, v) => I18N.t(k, v);
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const COLORS = ['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#ffffff'];
  const pad = (n, l = 2) => String(Math.floor(n)).padStart(l, '0');
  // Timecode (non-drop): frames counted at the nominal rate (23.976 → 24, 29.97 → 30)
  function tc(sec, fps = 25, start = 0) {
    const nom = Math.round(fps) || 25;
    const total = Math.max(0, Math.round((Number(sec) + Number(start || 0)) * fps));
    const ff = total % nom, s = Math.floor(total / nom);
    return `${pad(s / 3600)}:${pad((s / 60) % 60)}:${pad(s % 60)}:${pad(ff)}`;
  }
  const short = (sec) => { sec = Math.max(0, Number(sec) || 0); const m = Math.floor(sec / 60), s = Math.floor(sec % 60); return m >= 60 ? `${Math.floor(m / 60)}:${pad(m % 60)}:${pad(s)}` : `${m}:${pad(s)}`; };
  const ago = (ms) => { const s = (Date.now() - ms) / 1000; if (s < 60) return t('ac_now'); if (s < 3600) return t('ac_min', { n: Math.floor(s / 60) }); if (s < 86400) return t('ac_hours', { n: Math.floor(s / 3600) }); return I18N.fmtDate(ms); };
  const initials = (n) => String(n || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const hue = (s) => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) % 360; return x; };

  // ======================= Player =======================
  function player(root, opts) {
    const A = opts.asset, fps = Number(A.fps) || 25, start = Number(A.start) || 0;
    let comments = opts.comments || [], filter = 'all', active = null, drawMode = false, strokes = [], color = COLORS[0], inT = null, outT = null, destroyed = false;
    root.innerHTML = ''; root.classList.add('rv');
    const main = h('div', 'rv-main'), side = h('div', 'rv-side');
    root.append(main, side);
    // --- stage ---
    const stage = h('div', 'rv-stage' + (A.kind === 'audio' ? ' audio' : ''));
    const media = h(A.kind === 'audio' ? 'audio' : 'video', 'rv-media');
    media.src = opts.src; media.preload = 'metadata'; media.playsInline = true;
    if (A.kind === 'video' && opts.poster) media.poster = opts.poster;
    const canvas = h('canvas', 'rv-draw');
    const big = h('button', 'rv-big', '▶'); big.type = 'button'; big.setAttribute('aria-label', t('rv_play'));
    stage.append(media, canvas, big);
    if (A.kind === 'audio') { const card = h('div', 'rv-audio'); card.append(h('div', 'rv-audio-ic', '♪'), h('b', '', A.name)); stage.insertBefore(card, canvas); }
    // --- timeline ---
    const tl = h('div', 'rv-tl'); const track = h('div', 'rv-track'); const buf = h('div', 'rv-buf'), prog = h('div', 'rv-prog'), range = h('div', 'rv-range'), head = h('div', 'rv-head'), tip = h('div', 'rv-tip');
    const marks = h('div', 'rv-marks');
    track.append(buf, range, prog, head); tl.append(track, marks, tip);
    // --- controls ---
    const ctl = h('div', 'rv-ctl');
    const B = (txt, title, fn, cls) => { const b = h('button', 'rv-btn' + (cls ? ' ' + cls : ''), txt); b.type = 'button'; b.title = title; b.onclick = fn; return b; };
    const playB = B('▶', t('rv_play') + ' (Space)', () => toggle());
    const prevB = B('⇤', t('rv_prev_frame') + ' (←)', () => step(-1));
    const nextB = B('⇥', t('rv_next_frame') + ' (→)', () => step(1));
    const tcEl = h('button', 'rv-tc'); tcEl.type = 'button'; tcEl.title = t('rv_tc_toggle');
    let showTc = true; tcEl.onclick = () => { showTc = !showTc; paintTime(); };
    const durEl = h('span', 'rv-dur');
    const speed = h('select', 'rv-speed'); [0.5, 1, 1.5, 2].forEach((s) => { const o = h('option', '', s + '×'); o.value = s; speed.appendChild(o); }); speed.value = 1;
    speed.onchange = () => { media.playbackRate = Number(speed.value); };
    const muteB = B('🔊', t('rv_mute') + ' (M)', () => { media.muted = !media.muted; muteB.textContent = media.muted ? '🔇' : '🔊'; });
    const fsB = B('⛶', t('rv_fullscreen') + ' (F)', () => fullscreen());
    const sp = h('span', 'rv-sp');
    ctl.append(playB, prevB, nextB, tcEl, durEl, sp, speed, muteB);
    if (A.kind === 'video') ctl.appendChild(fsB);
    main.append(stage, tl, ctl);
    // --- composer ---
    let ta, sendB, chip, drawB, palette;
    if (opts.canComment) {
      const comp = h('div', 'rv-compose');
      chip = h('button', 'rv-chip'); chip.type = 'button'; chip.title = t('rv_chip_hint');
      // First click pins the start here; with a start pinned, a click at a later moment adds an end (a range); again clears it
      chip.onclick = () => { const now = media.currentTime || 0; if (outT != null) outT = null; else if (inT == null) inT = now; else if (now > inT + 0.04) outT = now; else inT = now; paintChip(); };
      ta = h('textarea', 'rv-ta'); ta.rows = 1; ta.maxLength = 2000; ta.placeholder = t('rv_comment_ph');
      ta.onfocus = () => { if (!media.paused) media.pause(); if (inT == null) inT = media.currentTime; paintChip(); };
      ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px'; };
      ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } if (e.key === 'Escape') { ta.blur(); } e.stopPropagation(); };
      drawB = B('✏', t('rv_draw') + ' (D)', () => setDraw(!drawMode), 'rv-drawb');
      palette = h('span', 'rv-pal'); palette.hidden = true;
      COLORS.forEach((c) => { const s = h('button', 'rv-col' + (c === color ? ' on' : '')); s.type = 'button'; s.style.background = c; s.onclick = () => { color = c; palette.querySelectorAll('.rv-col').forEach((x) => x.classList.toggle('on', x === s)); }; palette.appendChild(s); });
      const undo = B('↶', t('rv_undo_stroke'), () => { strokes.pop(); paintDraw(); }); palette.appendChild(undo);
      sendB = h('button', 'btn small', t('rv_send')); sendB.type = 'button'; sendB.onclick = send;
      const row = h('div', 'rv-crow'); row.append(chip, drawB, palette, h('span', 'rv-sp'), sendB);
      comp.append(ta, row);
      main.appendChild(comp);
    }
    // --- side panel ---
    const shead = h('div', 'rv-shead'); const title = h('b'); const chips = h('div', 'rv-filter');
    shead.append(title, chips); const list = h('div', 'rv-list');
    side.append(shead, list);

    // ---------- time + painting ----------
    const dur = () => (Number.isFinite(media.duration) && media.duration > 0 ? media.duration : Number(A.duration) || 0);
    const fmt = (s) => (showTc ? tc(s, fps, start) : short(s));
    function paintTime() {
      const d = dur(), cur = media.currentTime || 0;
      tcEl.textContent = fmt(cur); durEl.textContent = '/ ' + fmt(d);
      const pct = d ? (cur / d) * 100 : 0; prog.style.width = pct + '%'; head.style.left = pct + '%';
      try { if (media.buffered.length && d) buf.style.width = (media.buffered.end(media.buffered.length - 1) / d) * 100 + '%'; } catch (e) { /* not yet */ }
      playB.textContent = media.paused ? '▶' : '❚❚'; big.hidden = !media.paused || drawMode;
      if (!media.paused) { if (active && active.drawing) clearCanvas(); highlightCurrent(cur); }
      if (opts.canComment && document.activeElement !== ta && !ta.value && inT == null) paintChip();
    }
    function paintChip() {
      if (!chip) return;
      const at = inT != null ? inT : media.currentTime || 0;
      chip.textContent = '@ ' + fmt(at) + (outT != null ? ' → ' + fmt(outT) : '');
      chip.classList.toggle('ranged', outT != null);
      if (outT != null) { const d = dur() || 1; range.hidden = false; range.style.left = (at / d) * 100 + '%'; range.style.width = ((outT - at) / d) * 100 + '%'; }
      else if (!active || active.end == null) range.hidden = true;
    }
    const toggle = () => { if (drawMode) setDraw(false); if (media.paused) { inT = null; outT = null; media.play().catch(() => {}); } else media.pause(); };
    const step = (n) => { media.pause(); media.currentTime = Math.max(0, Math.min(dur(), (media.currentTime || 0) + n / fps)); };
    const seek = (s) => { media.currentTime = Math.max(0, Math.min(dur(), s)); };
    const fullscreen = () => { const el = root; if (document.fullscreenElement) document.exitFullscreen(); else if (el.requestFullscreen) el.requestFullscreen().catch(() => {}); };
    big.onclick = toggle;
    media.addEventListener('click', toggle);
    ['timeupdate', 'play', 'pause', 'loadedmetadata', 'progress', 'seeked', 'ratechange'].forEach((ev) => media.addEventListener(ev, paintTime));
    media.addEventListener('loadedmetadata', () => { paintMarks(); fitCanvas(); });
    media.addEventListener('error', () => { stage.appendChild(h('p', 'rv-err', t('rv_cant_play'))); });
    // Timeline: click / drag to seek, hover shows the time
    const tlTime = (e) => { const r = track.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * dur(); };
    let dragging = false;
    tl.addEventListener('pointerdown', (e) => { if (e.target.closest('.rv-mark')) return; dragging = true; tl.setPointerCapture(e.pointerId); seek(tlTime(e)); });
    tl.addEventListener('pointermove', (e) => { const s = tlTime(e); tip.textContent = fmt(s); tip.style.left = (s / (dur() || 1)) * 100 + '%'; tip.hidden = false; if (dragging) seek(s); });
    tl.addEventListener('pointerup', () => { dragging = false; });
    tl.addEventListener('pointerleave', () => { tip.hidden = true; });

    // ---------- drawing on the frame ----------
    const ctx = canvas.getContext('2d');
    // The picture's real area inside the stage (letterboxing aside), so drawings line up at any size
    function contentRect() {
      const W = canvas.clientWidth, H = canvas.clientHeight;
      const vw = media.videoWidth || 16, vh = media.videoHeight || 9;
      if (A.kind !== 'video') return { x: 0, y: 0, w: W, h: H };
      const s = Math.min(W / vw, H / vh); const w = vw * s, hh = vh * s;
      return { x: (W - w) / 2, y: (H - hh) / 2, w, h: hh };
    }
    function fitCanvas() { const dpr = window.devicePixelRatio || 1; canvas.width = canvas.clientWidth * dpr; canvas.height = canvas.clientHeight * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); paintDraw(); }
    const ro = new ResizeObserver(fitCanvas); ro.observe(stage);
    function clearCanvas() { ctx.clearRect(0, 0, canvas.width, canvas.height); }
    function drawPaths(paths, col) {
      const r = contentRect();
      ctx.lineWidth = Math.max(2.5, r.w / 260); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = col; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 3;
      paths.forEach((p) => { if (p.length < 4) return; ctx.beginPath(); ctx.moveTo(r.x + p[0] * r.w, r.y + p[1] * r.h); for (let i = 2; i < p.length; i += 2) ctx.lineTo(r.x + p[i] * r.w, r.y + p[i + 1] * r.h); ctx.stroke(); });
    }
    function paintDraw() {
      clearCanvas();
      if (drawMode) { drawPaths(strokes, color); return; }
      if (active && active.drawing && media.paused) drawPaths(active.drawing.paths || [], active.drawing.color || COLORS[0]);
    }
    function setDraw(on) {
      drawMode = on; if (on) { media.pause(); if (inT == null) inT = media.currentTime; active = null; paintList(); }
      canvas.classList.toggle('on', on); if (drawB) drawB.classList.toggle('on', on); if (palette) palette.hidden = !on;
      paintChip(); paintDraw(); paintTime();
      if (on && ta) setTimeout(() => ta.focus(), 0);
    }
    let cur = null;
    const pt = (e) => { const r = contentRect(), b = canvas.getBoundingClientRect(); return [Math.round(((e.clientX - b.left - r.x) / r.w) * 1000) / 1000, Math.round(((e.clientY - b.top - r.y) / r.h) * 1000) / 1000]; };
    canvas.addEventListener('pointerdown', (e) => { if (!drawMode) return; canvas.setPointerCapture(e.pointerId); cur = pt(e); strokes.push(cur); });
    canvas.addEventListener('pointermove', (e) => { if (!drawMode || !cur) return; const [x, y] = pt(e); const lx = cur[cur.length - 2], ly = cur[cur.length - 1]; if (Math.abs(x - lx) + Math.abs(y - ly) < 0.004 || cur.length > 800) return; cur.push(x, y); paintDraw(); });
    canvas.addEventListener('pointerup', () => { cur = null; });

    // ---------- comments ----------
    const tops = () => comments.filter((c) => !c.parent);
    const repliesOf = (id) => comments.filter((c) => c.parent === id);
    function paintMarks() {
      marks.innerHTML = ''; const d = dur(); if (!d) return;
      tops().forEach((c) => {
        const m = h('button', 'rv-mark' + (c.done ? ' done' : '') + (active && active.id === c.id ? ' on' : '')); m.type = 'button';
        m.style.left = (c.tc / d) * 100 + '%'; m.style.setProperty('--h', hue(c.author)); m.textContent = initials(c.author);
        if (c.end != null) { const w = h('span', 'rv-mark-r'); w.style.width = `calc(${((c.end - c.tc) / d) * 100}% * var(--tlw, 1))`; m.appendChild(w); }
        m.title = `${fmt(c.tc)} · ${c.author}: ${c.text}`;
        m.onclick = (e) => { e.stopPropagation(); select(c); };
        marks.appendChild(m);
      });
      marks.style.setProperty('--tlw', 1);
    }
    function select(c) {
      if (drawMode) setDraw(false);
      active = c; media.pause(); seek(c.tc);
      if (c.end != null) { const d = dur() || 1; range.hidden = false; range.style.left = (c.tc / d) * 100 + '%'; range.style.width = ((c.end - c.tc) / d) * 100 + '%'; } else range.hidden = true;
      paintList(); paintMarks(); setTimeout(paintDraw, 60);
      const el = list.querySelector(`[data-id="${c.id}"]`); if (el) el.scrollIntoView({ block: 'nearest' });
    }
    media.addEventListener('seeked', () => { if (active && Math.abs(media.currentTime - active.tc) > 1 / fps + 0.02) { active = null; paintList(); paintMarks(); range.hidden = outT == null; } paintDraw(); });
    let lastHi = null;
    function highlightCurrent(now) {
      const c = tops().find((x) => now >= x.tc - 0.02 && now < (x.end != null ? x.end : x.tc + 2));
      const id = c ? c.id : null; if (id === lastHi) return; lastHi = id;
      list.querySelectorAll('.rv-c').forEach((el) => el.classList.toggle('now', String(el.dataset.id) === String(id)));
    }
    function paintList() {
      const all = tops(), open = all.filter((c) => !c.done).length;
      title.textContent = t('rv_comments_n', { n: all.length });
      chips.innerHTML = '';
      [['all', t('gear_all'), all.length], ['open', t('pon_open'), open], ['done', t('pon_done'), all.length - open]].forEach(([k, label, n]) => {
        const b = h('button', 'gr-chip' + (filter === k ? ' on' : '')); b.type = 'button'; b.append(label + ' ', h('small', '', String(n))); b.onclick = () => { filter = k; paintList(); }; chips.appendChild(b);
      });
      list.innerHTML = '';
      const shown = all.filter((c) => filter === 'all' || (filter === 'open' ? !c.done : c.done));
      if (!shown.length) list.appendChild(h('p', 'muted rv-empty', all.length ? t('gear_none_match') : t(opts.canComment ? 'rv_no_comments' : 'rv_no_comments_ro')));
      shown.forEach((c, i) => list.appendChild(commentEl(c, i + 1)));
    }
    function commentEl(c, n) {
      const el = h('div', 'rv-c' + (c.done ? ' done' : '') + (active && active.id === c.id ? ' on' : '')); el.dataset.id = c.id;
      const top = h('div', 'rv-ctop');
      const av = h('span', 'rv-av', initials(c.author)); av.style.setProperty('--h', hue(c.author));
      const who = h('span', 'rv-who'); who.append(h('b', '', c.author), h('small', '', (c.guest ? t('rv_guest') + ' · ' : '') + ago(c.at) + (c.edited ? ' · ' + t('rv_edited') : '')));
      const tcb = h('button', 'rv-ctc', '#' + n + ' ' + fmt(c.tc) + (c.end != null ? ' → ' + fmt(c.end) : '') + (c.drawing ? ' ✏' : '')); tcb.type = 'button'; tcb.onclick = () => select(c);
      top.append(av, who);
      if (opts.canResolve) { const cb = h('input'); cb.type = 'checkbox'; cb.checked = c.done; cb.title = t('rv_mark_done'); cb.onclick = (e) => e.stopPropagation(); cb.onchange = async () => { c.done = cb.checked; paintList(); paintMarks(); try { await opts.api.done(c.id, cb.checked); } catch (err) { toast(err); } }; top.appendChild(cb); }
      el.append(top, tcb, h('p', 'rv-text', c.text));
      const acts = h('div', 'rv-cacts');
      if (opts.canComment) { const rb = h('button', 'rv-link', t('rv_reply')); rb.type = 'button'; rb.onclick = (e) => { e.stopPropagation(); replyBox(el, c); }; acts.appendChild(rb); }
      if (c.own) {
        const eb = h('button', 'rv-link', t('rv_edit')); eb.type = 'button'; eb.onclick = (e) => { e.stopPropagation(); editBox(el, c); };
        acts.appendChild(eb);
      }
      if (c.own || opts.canResolve) { const db = h('button', 'rv-link danger-text', t('delete')); db.type = 'button'; db.onclick = async (e) => { e.stopPropagation(); if (!confirm(t('rv_delete_q'))) return; try { await opts.api.remove(c.id); comments = comments.filter((x) => x.id !== c.id && x.parent !== c.id); if (active && active.id === c.id) active = null; paintList(); paintMarks(); paintDraw(); } catch (err) { toast(err); } }; acts.appendChild(db); }
      el.appendChild(acts);
      repliesOf(c.id).forEach((r) => {
        const re = h('div', 'rv-reply'); const rw = h('span', 'rv-who'); rw.append(h('b', '', r.author), h('small', '', ago(r.at)));
        re.append(rw, h('p', 'rv-text', r.text));
        if (r.own || opts.canResolve) { const x = h('button', 'rv-link danger-text', '✕'); x.type = 'button'; x.title = t('delete'); x.onclick = async (e) => { e.stopPropagation(); try { await opts.api.remove(r.id); comments = comments.filter((y) => y.id !== r.id); paintList(); } catch (err) { toast(err); } }; rw.appendChild(x); }
        el.appendChild(re);
      });
      el.onclick = (e) => { if (!e.target.closest('textarea, input, button')) select(c); };
      return el;
    }
    function replyBox(el, c) {
      if (el.querySelector('.rv-rbox')) return;
      const box = h('div', 'rv-rbox'); const r = h('textarea', 'rv-ta'); r.rows = 1; r.placeholder = t('rv_reply_ph'); r.maxLength = 2000;
      const go = h('button', 'btn small', t('rv_send')); go.type = 'button';
      const sendReply = async () => { const text = r.value.trim(); if (!text) return; go.disabled = true; try { await opts.api.add({ parent: c.id, text }); await refresh(); } catch (err) { toast(err); go.disabled = false; } };
      go.onclick = sendReply; r.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendReply(); } };
      box.append(r, go); el.appendChild(box); r.focus();
    }
    function editBox(el, c) {
      const p = el.querySelector('.rv-text'); if (!p || el.querySelector('.rv-ebox')) return;
      const box = h('div', 'rv-rbox rv-ebox'); const r = h('textarea', 'rv-ta'); r.value = c.text; r.maxLength = 2000; r.rows = 2;
      const go = h('button', 'btn small', t('save')); go.type = 'button';
      go.onclick = async () => { const text = r.value.trim(); if (!text) return; try { await opts.api.edit(c.id, text); c.text = text; c.edited = Date.now(); paintList(); } catch (err) { toast(err); } };
      r.onkeydown = (e) => e.stopPropagation();
      p.replaceWith(box); box.append(r, go); r.focus();
    }
    async function send() {
      const text = ta.value.trim(); if (!text) { ta.focus(); return; }
      const at = inT != null ? inT : media.currentTime || 0;
      const data = { tc: Math.round(at * 1000) / 1000, end: outT != null ? Math.round(outT * 1000) / 1000 : null, text, drawing: strokes.length ? { color, paths: strokes } : null };
      sendB.disabled = true;
      try {
        await opts.api.add(data);
        ta.value = ''; ta.style.height = ''; strokes = []; inT = null; outT = null; if (drawMode) setDraw(false);
        ta.blur(); // keyboard shortcuts work again; the next comment picks up the new moment when you click in
        await refresh(); paintChip(); range.hidden = true;
      } catch (err) { toast(err); }
      sendB.disabled = false;
    }
    function toast(err) { const k = 'err_' + ((err && err.code) || 'generic'), s = t(k); const msg = s && s !== k ? s : String((err && (err.code || err.message)) || err); if (window.Production) Production.toast(msg); else alert(msg); }
    async function refresh() { if (!opts.api.reload) return; try { const next = await opts.api.reload(); if (destroyed) return; comments = next; if (active) active = comments.find((c) => c.id === active.id) || null; paintList(); paintMarks(); } catch (e) { /* offline for a moment */ } }

    // ---------- keyboard ----------
    function onKey(e) {
      if (destroyed || !root.isConnected) return;
      if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
      if (document.querySelector('.modal-back') && !root.closest('.modal-back')) return; // a dialog is open on top
      const k = e.key;
      if (k === ' ' || k === 'k' || k === 'K') { e.preventDefault(); toggle(); }
      else if (k === 'ArrowLeft') { e.preventDefault(); if (e.shiftKey) seek(media.currentTime - 1); else step(-1); }
      else if (k === 'ArrowRight') { e.preventDefault(); if (e.shiftKey) seek(media.currentTime + 1); else step(1); }
      else if (k === 'j' || k === 'J') { e.preventDefault(); seek(media.currentTime - 5); }
      else if (k === 'l' || k === 'L') { e.preventDefault(); if (media.paused) { media.playbackRate = 1; media.play().catch(() => {}); } else { media.playbackRate = Math.min(4, media.playbackRate * 2); } speed.value = [0.5, 1, 1.5, 2].includes(media.playbackRate) ? media.playbackRate : speed.value; }
      else if ((k === 'c' || k === 'C' || k === 'Enter') && ta) { e.preventDefault(); ta.focus(); }
      else if ((k === 'd' || k === 'D') && drawB) { e.preventDefault(); setDraw(!drawMode); }
      else if (k === 'f' || k === 'F') { e.preventDefault(); fullscreen(); }
      else if (k === 'm' || k === 'M') { e.preventDefault(); muteB.click(); }
      else if (k === 'Escape' && drawMode) { setDraw(false); }
    }
    document.addEventListener('keydown', onKey);
    const poll = setInterval(() => { if (!document.hidden && media.paused) refresh(); }, 20000); // others' new comments

    paintList(); paintMarks(); paintTime(); paintChip(); range.hidden = true; tip.hidden = true;
    return {
      media, seek, select: (id) => { const c = comments.find((x) => String(x.id) === String(id)); if (c) select(c); },
      setComments(c) { comments = c; paintList(); paintMarks(); }, get comments() { return comments; }, refresh,
      destroy() { destroyed = true; document.removeEventListener('keydown', onKey); clearInterval(poll); ro.disconnect(); try { media.pause(); media.removeAttribute('src'); media.load(); } catch (e) { /* gone */ } },
    };
  }

  // ======================= Upload =======================
  // Look inside the file first: can this browser play it, how long is it, and a thumbnail from early on
  function probe(file) {
    return new Promise((resolve, reject) => {
      const isAudio = /^audio\//.test(file.type);
      const el = document.createElement(isAudio ? 'audio' : 'video'); el.preload = 'metadata'; el.muted = true; el.playsInline = true;
      const url = URL.createObjectURL(file); let done = false;
      const finish = (v, err) => { if (done) return; done = true; clearTimeout(timer); URL.revokeObjectURL(url); err ? reject(err) : resolve(v); };
      const timer = setTimeout(() => finish(null, Object.assign(new Error('x'), { code: 'cant_play' })), 20000);
      el.onerror = () => finish(null, Object.assign(new Error('x'), { code: 'cant_play' }));
      el.onloadedmetadata = () => {
        const duration = Number.isFinite(el.duration) ? el.duration : 0;
        if (isAudio) { finish({ kind: 'audio', duration, thumb: null }); return; }
        if (!el.videoWidth) { finish(null, Object.assign(new Error('x'), { code: 'cant_play' })); return; }
        el.currentTime = Math.min(2, duration * 0.1);
      };
      el.onseeked = () => {
        try {
          const w = 480, hh = Math.round((el.videoHeight / el.videoWidth) * w) || 270;
          const c = document.createElement('canvas'); c.width = w; c.height = hh; c.getContext('2d').drawImage(el, 0, 0, w, hh);
          c.toBlob((b) => finish({ kind: 'video', duration: el.duration, thumb: b }), 'image/jpeg', 0.8);
        } catch (e) { finish({ kind: 'video', duration: el.duration, thumb: null }); }
      };
      el.src = url;
    });
  }
  const MIME_FIX = { mov: 'video/quicktime', mp4: 'video/mp4', m4v: 'video/x-m4v', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', flac: 'audio/flac' };
  const mimeOf = (file) => file.type || MIME_FIX[(file.name.split('.').pop() || '').toLowerCase()] || '';
  async function api(method, path, body) {
    const r = await fetch(path, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    let d = null; try { d = await r.json(); } catch (e) { /* not JSON */ }
    if (!r.ok) throw Object.assign(new Error((d && d.error) || 'generic'), { code: (d && d.error) || 'generic', status: r.status });
    return d;
  }
  // One part with progress (fetch has no upload progress, so XMLHttpRequest)
  function putPart(url, blob, onProg, signal) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest(); x.open('POST', url); x.withCredentials = true;
      x.upload.onprogress = (e) => onProg(e.loaded);
      x.onload = () => { if (x.status >= 200 && x.status < 300) { try { resolve(JSON.parse(x.responseText)); } catch (e) { reject(new Error('bad')); } } else { let c = 'generic'; try { c = JSON.parse(x.responseText).error; } catch (e) { /* plain */ } reject(Object.assign(new Error(c), { code: c, status: x.status })); } };
      x.onerror = () => reject(Object.assign(new Error('network'), { code: 'network' }));
      x.onabort = () => reject(Object.assign(new Error('aborted'), { code: 'aborted' }));
      if (signal) signal.addEventListener('abort', () => x.abort(), { once: true });
      x.send(blob);
    });
  }
  // Send a file in parts to <base>/upload (review cuts and the media pool use the same server routine). Returns the new id.
  async function sendParts(base, startBody, file, { onProgress = () => {}, signal } = {}) {
    const start = await api('POST', `${base}/upload`, startBody);
    const size = start.part_size, n = Math.max(1, Math.ceil(file.size / size));
    const loaded = new Array(n).fill(0), parts = [];
    const report = () => onProgress(Math.min(1, loaded.reduce((a, b) => a + b, 0) / (file.size || 1)));
    let next = 0;
    const worker = async () => {
      while (next < n) {
        const i = next++; const blob = file.slice(i * size, Math.min(file.size, (i + 1) * size));
        for (let attempt = 1; ; attempt++) {
          try { const r = await putPart(`${base}/upload/${start.id}/part/${i + 1}`, blob, (b) => { loaded[i] = b; report(); }, signal); parts.push({ part: r.part, etag: r.etag }); loaded[i] = blob.size; report(); break; }
          catch (e) { if (e.code === 'aborted' || attempt >= 4 || (e.status && e.status < 500 && e.status !== 408 && e.status !== 429)) throw e; await new Promise((res) => setTimeout(res, 1500 * attempt)); }
        }
      }
    };
    try {
      await Promise.all([worker(), worker(), worker()]); // three parts at a time
      await api('POST', `${base}/upload/${start.id}/complete`, { parts });
    } catch (e) {
      try { await api('POST', `${base}/upload/${start.id}/abort`, {}); } catch (e2) { /* best effort */ }
      throw e;
    }
    return start.id;
  }
  async function upload(projectId, file, { version = '', fps = 25, onProgress = () => {}, signal } = {}) {
    const mime = mimeOf(file);
    const info = await probe(file);
    const base = `/api/projects/${projectId}/review`;
    const id = await sendParts(base, { name: file.name, mime, size: file.size, duration: info.duration, fps, version }, file, { onProgress, signal });
    if (info.thumb) { try { await fetch(`${base}/assets/${id}/thumb`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'image/jpeg' }, body: info.thumb }); } catch (e) { /* no thumbnail */ } }
    return id;
  }

  // ======================= Hand-off to the edit =======================
  // DaVinci Resolve timeline markers (Timeline → Import → Timeline Markers from EDL)
  function toEDL(asset, comments, startTc = 3600) {
    const fps = Number(asset.fps) || 25, nom = Math.round(fps);
    const lines = [`TITLE: ${String(asset.name).replace(/[\r\n]/g, ' ')}`, 'FCM: NON-DROP FRAME', ''];
    comments.filter((c) => !c.parent).forEach((c, i) => {
      const a = tc(c.tc, fps, startTc), b = tc(c.tc + 1 / fps, fps, startTc);
      const durF = c.end != null ? Math.max(1, Math.round((c.end - c.tc) * nom)) : 1;
      const text = `${c.author}: ${c.text}`.replace(/[\r\n|]+/g, ' ').slice(0, 250);
      lines.push(`${String(i + 1).padStart(3, '0')}  001      V     C        ${a} ${b} ${a} ${b}  `, ` |C:${c.done ? 'ResolveColorGreen' : 'ResolveColorRed'} |M:${text} |D:${durF}`, '');
    });
    return lines.join('\r\n');
  }
  const csvCell = (v) => { const s = String(v == null ? '' : v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  function toCSV(asset, comments) {
    const fps = Number(asset.fps) || 25, start = Number(asset.start) || 0;
    const rows = [['#', 'Timecode', 'End', 'Author', 'Comment', 'Status', 'Replies']];
    comments.filter((c) => !c.parent).forEach((c, i) => rows.push([i + 1, tc(c.tc, fps, start), c.end != null ? tc(c.end, fps, start) : '', c.author, c.text, c.done ? 'done' : 'open',
      comments.filter((r) => r.parent === c.id).map((r) => `${r.author}: ${r.text}`).join(' / ')]));
    return '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  }
  function editorText(asset, comments, onlyOpen = true) {
    const fps = Number(asset.fps) || 25, start = Number(asset.start) || 0;
    const list = comments.filter((c) => !c.parent && (!onlyOpen || !c.done));
    return `${asset.name}\n\n` + list.map((c, i) => `${i + 1}. [${tc(c.tc, fps, start)}${c.end != null ? ' – ' + tc(c.end, fps, start) : ''}] ${c.text} (${c.author})` +
      comments.filter((r) => r.parent === c.id).map((r) => `\n    ↳ ${r.author}: ${r.text}`).join('')).join('\n');
  }
  const download = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };

  window.Review = { player, upload, sendParts, probe, tc, short, toEDL, toCSV, editorText, download, mimeOf, call: api };
})();
