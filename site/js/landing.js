// Draaiboek homepage: the hero animation (a script page that becomes a shoot day), the workflow tour, the full tool list,
// the South African bits, live prices (/api/prices, same numbers as the app) and the FAQ. Text lives in i18n.js (lp_ keys).
(function () {
  const t = (k, v) => I18N.t(k, v);
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, reduce ? 0 : ms));
  const COL = { cast: '#ef4444', props: '#a855f7', vehicles: '#eab308', animals: '#84cc16' };

  // ---------- Hero: type the page, tag it, turn it into a shoot day ----------
  const SCRIPT = {
    en: [['s', 'EXT. FARM ROAD - DAWN'], ['a', 'A dusty {vehicles:bakkie} stops at a padstal. {cast:MARTIE} (40s) climbs out with a {props:flask of coffee}.'], ['c', 'MARTIE'], ['p', '(to the {animals:dog})'], ['d', 'We’re late. Again.']],
    af: [['s', 'BUITE. PLAASPAD - DAGBREEK'], ['a', '’n Stowwerige {vehicles:bakkie} stop by ’n padstal. {cast:MARTIE} (40s) klim uit met ’n {props:fles koffie}.'], ['c', 'MARTIE'], ['p', '(vir die {animals:hond})'], ['d', 'Ons is laat. Weer.']],
  };
  let run = 0;
  async function hero() {
    const me = ++run;
    const lang = I18N.lang === 'af' ? 'af' : 'en';
    const paper = $('paper'), legend = $('legend'), board = $('board'), sheet = $('sheet'), ping = $('ping'), stage = $('stage');
    stage.setAttribute('aria-label', t('lp_stage_label'));
    [legend, board, sheet, ping].forEach((x) => { x.classList.remove('on'); x.innerHTML = ''; });
    stage.appendChild(ping);
    paper.innerHTML = '';
    stage.classList.remove('done');
    const lines = SCRIPT[lang].map(([k, raw]) => { const d = document.createElement('div'); d.className = 'lp-l ' + k; paper.appendChild(d); return { d, raw, plain: raw.replace(/\{[a-z]+:([^}]+)\}/g, '$1') }; });
    const caret = document.createElement('i'); caret.className = 'lp-caret';
    // 1. Typing
    for (const ln of lines) {
      if (me !== run) return;
      ln.d.appendChild(caret);
      if (reduce) { ln.d.textContent = ln.plain; continue; }
      for (let i = 1; i <= ln.plain.length; i += 2) { if (me !== run) return; ln.d.textContent = ln.plain.slice(0, i); ln.d.appendChild(caret); await wait(16); }
      ln.d.textContent = ln.plain; ln.d.appendChild(caret);
      await wait(160);
    }
    caret.remove();
    await wait(350); if (me !== run) return;
    // 2. Breakdown tags light up in the text
    lines.forEach((ln) => { ln.d.innerHTML = esc(ln.raw).replace(/\{([a-z]+):([^}]+)\}/g, (m, c, w) => `<span class="lp-tag" style="--c:${COL[c]}" data-c="${c}">${w}</span>`); });
    const order = ['cast', 'vehicles', 'props', 'animals'];
    for (const c of order) {
      if (me !== run) return;
      paper.querySelectorAll(`.lp-tag[data-c="${c}"]`).forEach((s) => s.classList.add('on'));
      const chip = document.createElement('span'); chip.className = 'lp-chip'; chip.style.setProperty('--c', COL[c]); chip.textContent = t('cat_' + c); legend.appendChild(chip);
      legend.classList.add('on');
      await wait(280);
    }
    await wait(300); if (me !== run) return;
    // 3. The scene becomes a strip on the stripboard, with the rest of day 1
    board.innerHTML = `<div class="lp-bh">${esc(t('lp_day1'))}</div>`;
    board.classList.add('on');
    const strips = [['ext-day', '1', lang === 'af' ? 'BUITE. PLAASPAD' : 'EXT. FARM ROAD', lang === 'af' ? 'DAGBREEK' : 'DAWN', '1/8', '1'],
      ['int-day', '4', lang === 'af' ? 'BINNE. PADSTAL' : 'INT. PADSTAL', lang === 'af' ? 'DAG' : 'DAY', '1 2/8', '1, 3'],
      ['int-night', '9', lang === 'af' ? 'BINNE. PLAASKOMBUIS' : 'INT. FARM KITCHEN', lang === 'af' ? 'NAG' : 'NIGHT', '7/8', '1, 2']];
    for (const [cls, num, where, when, pages, cast] of strips) {
      if (me !== run) return;
      const s = document.createElement('div'); s.className = 'lp-strip ' + cls;
      s.innerHTML = `<b>${num}</b><span>${esc(where)}</span><em>${esc(when)}</em><span class="pg">${pages}</span><span class="ca">${esc(t('lp_cast_n', { n: cast }))}</span>`;
      board.appendChild(s);
      await wait(230);
    }
    const br = document.createElement('div'); br.className = 'lp-strip brk'; br.textContent = t('lp_end_day'); board.appendChild(br);
    await wait(500); if (me !== run) return;
    // 4. Call sheet goes out, crew answer
    sheet.innerHTML = `<b>${esc(t('lp_cs_title'))}</b><dl><dt>${esc(t('lp_cs_call'))}</dt><dd>05:30</dd><dt>${esc(t('lp_cs_sunrise'))}</dt><dd>05:21</dd><dt>${esc(t('lp_cs_loc'))}</dt><dd>${esc(t('lp_cs_where'))}</dd></dl><span class="lp-sent">✓ ${esc(t('lp_cs_sent', { n: 14 }))}</span>`;
    sheet.appendChild(ping); // the crew answer lands on the call sheet
    sheet.classList.add('on');
    await wait(900); if (me !== run) return;
    ping.innerHTML = `<b>Thandi</b> ${esc(t('lp_ping'))}`;
    ping.classList.add('on');
    stage.classList.add('done');
  }

  // ---------- Workflow tour ----------
  const STAGES = [
    ['write', 'int-day'], ['plan', 'ext-day'], ['shoot', 'int-night'], ['crew', 'ext-night'], ['post', 'dusk'], ['business', 'int-day'],
  ];
  let stageOn = 'write';
  function mock(k) {
    const af = I18N.lang === 'af';
    if (k === 'write') return `<div class="mk mk-write"><div class="mk-page"><div class="lp-l s">${af ? 'BINNE. PADSTAL - DAG' : 'INT. PADSTAL - DAY'}</div><div class="lp-l a">${af ? 'Rakke vol konfyt. Die radio speel Laurika Rauch.' : 'Shelves of jam. The radio plays Laurika Rauch.'}</div><div class="lp-l c">OOM SAREL</div><div class="lp-l d rev">${af ? 'Koffie of beskuit, of albei?' : 'Coffee or rusks, or both?'}</div><span class="mk-rev">${esc(t('lp_mk_rev'))}</span></div>
      <div class="mk-beats">${[[t('lp_mk_act1'), ['#93c5fd', '#93c5fd']], [t('lp_mk_act2'), ['#fde68a', '#fca5a5', '#fde68a']], [t('lp_mk_act3'), ['#86efac']]].map(([h, cs]) => `<div><small>${esc(h)}</small>${cs.map((c) => `<i style="--c:${c}"></i>`).join('')}</div>`).join('')}</div></div>`;
    if (k === 'plan') return `<div class="mk mk-plan"><div class="mk-bd"><div class="mk-sh ext-day">4 · ${af ? 'BUITE. PLAASPAD - DAGBREEK' : 'EXT. FARM ROAD - DAWN'}</div>${[['cast', 'MARTIE, OOM SAREL'], ['props', af ? 'Fles koffie, padkaart' : 'Flask of coffee, road map'], ['vehicles', af ? 'Wit bakkie' : 'White bakkie'], ['animals', af ? 'Hond (Bles)' : 'Dog (Bles)']].map(([c, v]) => `<div class="mk-row"><span class="lp-chip" style="--c:${COL[c]}">${esc(t('cat_' + c))}</span><span>${esc(v)}</span></div>`).join('')}</div>
      <div class="mk-sb">${[['WS', 'w'], ['MS', 'm'], ['CU', 'c']].map(([s, c], i) => `<figure><div class="mk-fr ${c}"><i></i></div><figcaption>4${'ABC'[i]} · ${s}</figcaption></figure>`).join('')}</div></div>`;
    if (k === 'shoot') return `<div class="mk mk-shoot"><div class="mk-strips">${[['ext-day', '4', af ? 'BUITE. PLAASPAD' : 'EXT. FARM ROAD', '1/8'], ['int-day', '7', af ? 'BINNE. PADSTAL' : 'INT. PADSTAL', '1 2/8'], ['brk', '', t('lp_end_day'), ''], ['int-night', '12', af ? 'BINNE. KOMBUIS' : 'INT. KITCHEN', '3/8'], ['ext-night', '15', af ? 'BUITE. STOEP' : 'EXT. STOEP', '6/8']].map(([c, n, w, p]) => `<div class="lp-strip ${c}"><b>${n}</b><span>${esc(w)}</span><span class="pg">${p}</span></div>`).join('')}</div>
      <div class="mk-cs"><b>${esc(t('lp_cs_title'))}</b><dl><dt>${esc(t('lp_cs_call'))}</dt><dd>05:30</dd><dt>${esc(t('lp_cs_lunch'))}</dt><dd>12:30</dd><dt>${esc(t('lp_cs_wrap'))}</dt><dd>18:00</dd></dl><span class="lp-sent">✉ ${esc(t('lp_cs_sent', { n: 14 }))}</span></div></div>`;
    if (k === 'crew') {
      const ad = af ? 'Koffie-advertensie' : 'Coffee ad';
      const rows = [['Pieter', 'DOP', [[1, 3, 'c', ad], [6, 7, 'p', af ? 'Musiekvideo' : 'Music video']]], ['Thandi', 'Gaffer', [[1, 3, 'c', ad], [5, 6, 'c', af ? 'Dokumentêr' : 'Documentary']]], ['Lerato', af ? 'Redigeerder' : 'Editor', [[4, 8, 'p', af ? 'Redigering' : 'Edit']]], ['RED Komodo', af ? 'Toerusting' : 'Gear', [[1, 3, 'c', '×1'], [3, 4, 'x', '×2']]]];
      return `<div class="mk mk-crew"><div class="mk-days">${['M', 'D', 'W', 'D', 'V', 'S', 'S', 'M'].map((d, i) => `<span class="${i > 4 && i < 7 ? 'off' : ''}">${af ? d : 'MTWTFSSM'[i]}</span>`).join('')}</div>${rows.map(([n, r, bars]) => `<div class="mk-pr"><div class="mk-pn"><b>${esc(n)}</b><small>${esc(r)}</small></div><div class="mk-lane">${bars.map(([a, z, s, l]) => `<i class="${s}" style="left:${((a - 1) / 8) * 100}%;width:${((z - a + 1) / 8) * 100}%">${esc(l)}</i>`).join('')}</div></div>`).join('')}<span class="lp-sent mk-ok">✓ ${esc(t('lp_mk_confirmed', { n: 'Thandi' }))}</span></div>`;
    }
    if (k === 'post') return `<div class="mk mk-post"><div class="mk-player"><div class="mk-vid"><span class="mk-draw"></span><span class="mk-tc">00:00:12:08</span></div><div class="mk-tl"><i style="left:18%"></i><i style="left:46%" class="on"></i><i style="left:71%"></i><b style="width:46%"></b></div></div>
      <div class="mk-cm">${[['Annelie', '00:12', af ? 'Logo kan bietjie groter wees hier.' : 'Logo could be a bit bigger here.', 1], ['Annelie', '00:27', af ? 'Mooi! Hou hierdie skoot.' : 'Love this shot, keep it.', 0], ['Lerato', '00:44', af ? 'Musiek klaar gemeng ✓' : 'Music mix done ✓', 0]].map(([w, tc, x, on]) => `<div class="${on ? 'on' : ''}"><b>${w}</b><span class="mk-chip">${tc}</span><p>${esc(x)}</p></div>`).join('')}
      <div class="mk-gantt">${[[0, 40, '#6366f1'], [40, 20, '#f59e0b'], [60, 25, '#ec4899'], [60, 30, '#10b981'], [90, 10, '#ef4444']].map(([l, w, c]) => `<i style="left:${l}%;width:${w}%;--c:${c}"></i>`).join('')}</div></div></div>`;
    if (k === 'business') return `<div class="mk mk-biz"><div class="mk-inv"><div class="mk-ih"><b>${esc(t('lp_mk_invoice'))}</b><span>INV-0042</span></div>${[[af ? 'Regisseur, 2 dae' : 'Director, 2 days', 'R 9 000,00'], [af ? 'Kamerapakket, 2 dae' : 'Camera kit, 2 days', 'R 5 400,00'], [af ? 'Redigering, 3 dae' : 'Edit, 3 days', 'R 10 500,00']].map(([d, a]) => `<div class="mk-il"><span>${esc(d)}</span><span>${a}</span></div>`).join('')}<div class="mk-il sub"><span>${esc(t('lp_mk_vat'))}</span><span>R 3 735,00</span></div><div class="mk-il tot"><span>${esc(t('lp_mk_total'))}</span><span>R 28 635,00</span></div><span class="mk-paid">${esc(t('lp_mk_paid'))}</span></div>
      <div class="mk-side"><div class="mk-pipe">${[[t('lp_mk_lead'), 3], [t('lp_mk_quoted'), 2], [t('lp_mk_won'), 4]].map(([h, n]) => `<div><small>${esc(h)}</small>${'<i></i>'.repeat(n)}</div>`).join('')}</div><div class="mk-sig"><svg viewBox="0 0 160 40" aria-hidden="true"><path d="M6 30 C 20 4, 28 36, 40 18 S 60 8, 66 26 S 90 30, 98 12 C 104 4, 110 34, 122 22 S 146 16, 154 20" /></svg><small>${esc(t('lp_mk_signed'))}</small></div></div></div>`;
    return '';
  }
  function tour() {
    const tabs = $('tabs'); tabs.innerHTML = '';
    STAGES.forEach(([k, strip]) => {
      const b = document.createElement('button'); b.type = 'button'; b.role = 'tab'; b.className = 'lp-tab ' + strip + (k === stageOn ? ' on' : '');
      b.setAttribute('aria-selected', k === stageOn ? 'true' : 'false'); b.id = 'tab-' + k;
      b.innerHTML = `<b>${esc(t('lp_st_' + k))}</b><span>${esc(t('lp_st_' + k + '_p'))}</span>`;
      b.onclick = () => { stageOn = k; tour(); };
      b.onkeydown = (e) => { const i = STAGES.findIndex((x) => x[0] === k); const n = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0; if (n) { e.preventDefault(); stageOn = STAGES[(i + n + STAGES.length) % STAGES.length][0]; tour(); $('tab-' + stageOn).focus(); } };
      tabs.appendChild(b);
    });
    const p = $('panel');
    p.setAttribute('aria-labelledby', 'tab-' + stageOn);
    p.innerHTML = mock(stageOn) + `<ul class="lp-points">${t('lp_st_' + stageOn + '_b').split('|').map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
    p.classList.remove('swap'); void p.offsetWidth; p.classList.add('swap');
  }

  // ---------- All the tools ----------
  const GROUPS = ['write', 'plan', 'shoot', 'crew', 'post', 'business'];
  function tools() {
    const box = $('toollist'); box.innerHTML = '';
    let n = 0;
    GROUPS.forEach((g) => {
      const items = t('lp_tl_' + g).split('|').map((x) => x.split('::'));
      n += items.length;
      const col = document.createElement('div'); col.className = 'lp-tg ' + STAGES.find((s) => s[0] === g)[1];
      col.innerHTML = `<h3>${esc(t('lp_st_' + g))}</h3><ul>${items.map(([a, b]) => `<li><b>${esc(a)}</b><span>${esc(b || '')}</span></li>`).join('')}</ul>`;
      box.appendChild(col);
    });
    document.querySelector('[data-t="lp_tools_p"]').textContent = t('lp_tools_p', { n });
  }

  // ---------- South African details ----------
  let saAf = null; // the scene heading starts in the page's language; the button flips it
  function sa() {
    const box = $('sa'); box.innerHTML = '';
    if (saAf === null) saAf = I18N.lang === 'af';
    ['lang', 'money', 'cal', 'popia'].forEach((k) => {
      const d = document.createElement('div'); d.className = 'lp-sai';
      let demo = '';
      if (k === 'lang') demo = `<button type="button" class="lp-swap" id="swap"><span class="lp-l s">${saAf ? 'BINNE. KOMBUIS - NAG' : 'INT. KITCHEN - NIGHT'}</span><small>${esc(t('lp_sa_swap'))}</small></button>`;
      if (k === 'money') demo = `<div class="lp-vat"><span>${esc(t('lp_mk_vat'))}</span><b>R 1 867,50</b><span>${esc(t('lp_mk_total'))}</span><b>R 14 317,50</b></div>`;
      if (k === 'cal') demo = `<div class="lp-cal">${['21', '22', '23', '24', '25', '26', '27'].map((x, i) => `<span class="${i === 3 ? 'hol' : i > 4 ? 'off' : ''}">${x}</span>`).join('')}<small>${esc(t('lp_sa_heritage'))}</small></div>`;
      if (k === 'popia') demo = `<label class="lp-consent"><input type="checkbox" checked disabled> <span>${esc(t('lp_sa_consent'))}</span></label>`;
      d.innerHTML = `<h3>${esc(t('lp_sa_' + k))}</h3><p>${esc(t('lp_sa_' + k + '_p'))}</p>${demo}`;
      box.appendChild(d);
    });
    const sw = $('swap'); if (sw) sw.onclick = () => { saAf = !saAf; sa(); $('swap').focus(); };
  }

  // ---------- Pricing (same numbers as the app: /api/prices) ----------
  let prices = null, contact = '';
  const pst = { cur: 'zar', period: 'monthly' };
  try { const c = localStorage.getItem('draaiboek_cur'); if (c === 'zar' || c === 'usd') pst.cur = c; else { const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; pst.cur = I18N.lang === 'af' || /Johannesburg|Maseru|Mbabane|Windhoek|Gaborone/.test(tz) || /-ZA$/i.test(navigator.language || '') ? 'zar' : 'usd'; } } catch (e) { /* defaults */ }
  const money = (n, cur) => (cur === 'usd' ? '$' + n : 'R' + Number(n).toLocaleString('en-ZA').replace(/[, ]/g, ' '));
  function pricing() {
    const bar = $('pbar'), grid = $('plans');
    bar.innerHTML = ''; grid.innerHTML = '';
    const seg = (opts, key) => { const g = document.createElement('div'); g.className = 'seg'; opts.forEach(([v, label]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (pst[key] === v) b.className = 'on'; b.onclick = () => { pst[key] = v; if (key === 'cur') { try { localStorage.setItem('draaiboek_cur', v); } catch (e) { /* storage off */ } } pricing(); }; g.appendChild(b); }); return g; };
    bar.append(seg([['monthly', t('pn_monthly')], ['annual', t('pn_yearly') + ' (' + t('pn_two_free') + ')']], 'period'), seg([['zar', 'R · ZAR'], ['usd', '$ · USD']], 'cur'));
    ['free', 'solo', 'studio', 'broadcaster'].forEach((plan) => {
      const c = document.createElement('div'); c.className = 'lp-plan' + (plan === 'studio' ? ' best' : '');
      let price = '';
      if (plan === 'free') price = `<b>${money(0, pst.cur)}</b>`;
      else if (plan === 'broadcaster') price = `<b class="q">${esc(t('pn_quote'))}</b>`;
      else if (prices && prices[plan]) price = `<b>${money(prices[plan][pst.cur][pst.period], pst.cur)}</b><span>/ ${esc(t(pst.period === 'monthly' ? 'pn_month' : 'pn_year'))}</span>`;
      const extra = plan === 'studio' && prices ? `<small>${esc(t('pn_seat_price', { p: money(prices.seat[pst.cur][pst.period], pst.cur), per: t(pst.period === 'monthly' ? 'pn_month' : 'pn_year') }))}</small>` : '';
      const cta = plan === 'broadcaster' ? `<a class="btn ghost" href="mailto:${esc(contact)}?subject=${encodeURIComponent('Draaiboek Broadcaster')}">${esc(t('pn_talk'))}</a>` : `<a class="btn${plan === 'studio' ? '' : ' ghost'}" href="app.html">${esc(t(plan === 'free' ? 'lp_start' : 'lp_try'))}</a>`;
      c.innerHTML = `<h3>${esc(t('pn_name_' + plan))}${plan === 'studio' ? `<span class="lp-pop">${esc(t('pn_popular'))}</span>` : ''}</h3><p class="lp-for">${esc(t('pn_for_' + plan))}</p><div class="lp-price">${price}</div>${extra}<ul>${t('pn_list_' + plan).split('|').map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${cta}`;
      grid.appendChild(c);
    });
    $('pnote').textContent = t('pn_guests_free') + (pst.cur === 'usd' ? ' ' + t('lp_usd_note') : '');
  }
  async function loadPrices() {
    try { const r = await fetch('/api/prices'); if (r.ok) { const j = await r.json(); prices = j.prices; contact = j.contact || ''; } } catch (e) { /* page still works without prices */ }
    pricing();
  }

  // ---------- FAQ ----------
  function faq() {
    const box = $('faqlist'); box.innerHTML = '';
    for (let i = 1; i <= 7; i++) {
      const d = document.createElement('details');
      d.innerHTML = `<summary>${esc(t('lp_q' + i))}</summary><p>${esc(t('lp_a' + i))}</p>`;
      box.appendChild(d);
    }
  }

  function texts() {
    document.documentElement.lang = I18N.lang === 'af' ? 'af' : 'en';
    document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = t(e.dataset.t); });
    const sw = $('lang'); sw.innerHTML = '';
    ['en', 'af'].forEach((l) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = l.toUpperCase(); if (l === I18N.lang) b.className = 'on'; b.onclick = () => { I18N.setLang(l); saAf = null; all(); }; sw.appendChild(b); });
  }
  function all() { texts(); tour(); tools(); sa(); pricing(); faq(); hero(); }

  $('yr').textContent = new Date().getFullYear();
  $('replay').onclick = () => hero();
  const nav = $('nav');
  const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  texts(); tour(); tools(); sa(); faq(); loadPrices();
  // The hero plays once when the page opens (and again from "Play again" or a language switch)
  hero();
})();
