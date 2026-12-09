// Draaiboek: shows the help guide (site/js/help-content.js). Used in Admin → Help guide now; later the public help section.
// Help.mount(el) → { relabel() }.  Help.render(markdown) → DOM (the tiny Markdown described in help-content.js).
(function () {
  const t = (k, v) => I18N.t(k, v);
  const h = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  // Inline: **bold** and `keys / buttons`
  function inline(el, text) {
    String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g).forEach((part) => {
      if (!part) return;
      if (part.startsWith('**') && part.endsWith('**')) el.appendChild(h('b', '', part.slice(2, -2)));
      else if (part.startsWith('`') && part.endsWith('`')) el.appendChild(h('kbd', '', part.slice(1, -1)));
      else el.appendChild(document.createTextNode(part));
    });
    return el;
  }
  function render(md) {
    const out = h('div', 'hg-body');
    let list = null, listType = '';
    const close = () => { list = null; listType = ''; };
    String(md).split('\n').forEach((raw) => {
      const line = raw.trimEnd();
      if (!line.trim()) { close(); return; }
      let m;
      if ((m = line.match(/^## (.*)/))) { close(); out.appendChild(inline(h('h4'), m[1])); return; }
      if ((m = line.match(/^> (.*)/))) { close(); out.appendChild(inline(h('div', 'hg-tip'), m[1])); return; }
      if ((m = line.match(/^- (.*)/))) { if (listType !== 'ul') { list = h('ul'); listType = 'ul'; out.appendChild(list); } list.appendChild(inline(h('li'), m[1])); return; }
      if ((m = line.match(/^\d+\. (.*)/))) { if (listType !== 'ol') { list = h('ol'); listType = 'ol'; out.appendChild(list); } list.appendChild(inline(h('li'), m[1])); return; }
      if (list && /^\s{2,}/.test(raw)) { inline(list.lastChild, ' ' + line.trim()); return; }
      close(); out.appendChild(inline(h('p'), line));
    });
    return out;
  }
  const plain = (md) => String(md).replace(/\*\*|`/g, '');

  function mount(el) {
    const G = window.HelpGuide || { sections: [], updated: '' };
    const state = { sec: G.sections[0] && G.sections[0].id, art: null, q: '' };
    const wrap = h('div', 'hg');
    el.appendChild(wrap);
    function draw() {
      wrap.innerHTML = '';
      const n = G.sections.reduce((a, s) => a + s.articles.length, 0);
      const top = h('div', 'hg-top');
      const info = h('div'); info.append(h('p', 'muted small', t('hg_intro')), h('p', 'small', t('hg_count', { s: G.sections.length, a: n, d: G.updated })));
      const acts = h('div', 'dash-actions');
      const q = h('input', 'gr-q'); q.type = 'search'; q.placeholder = t('hg_search'); q.value = state.q; q.oninput = () => { state.q = q.value; drawMain(); };
      const pr = h('button', 'btn ghost small', '⎙ ' + t('hg_print')); pr.type = 'button'; pr.onclick = printAll;
      const cp = h('button', 'btn ghost small', '⧉ ' + t('hg_copy')); cp.type = 'button'; cp.onclick = copyAll;
      acts.append(q, cp, pr); top.append(info, acts); wrap.appendChild(top);
      const cols = h('div', 'hg-cols');
      const toc = h('nav', 'hg-toc');
      G.sections.forEach((s) => {
        const b = h('button', 'hg-sec' + (state.sec === s.id && !state.q ? ' on' : '')); b.type = 'button';
        b.append(h('span', 'hg-ic', s.icon), h('span', '', s.title), h('small', '', String(s.articles.length)));
        b.onclick = () => { state.sec = s.id; state.q = ''; state.art = null; draw(); };
        toc.appendChild(b);
      });
      const main = h('div', 'hg-main');
      cols.append(toc, main); wrap.appendChild(cols);
      function drawMain() {
        main.innerHTML = '';
        toc.querySelectorAll('.hg-sec').forEach((b, i) => b.classList.toggle('on', !state.q && G.sections[i].id === state.sec));
        const term = state.q.trim().toLowerCase();
        const shown = term
          ? G.sections.flatMap((s) => s.articles.filter((a) => (a.title + ' ' + plain(a.body)).toLowerCase().includes(term)).map((a) => [s, a]))
          : (G.sections.find((s) => s.id === state.sec) || G.sections[0] || { articles: [] }).articles.map((a) => [G.sections.find((s) => s.id === state.sec), a]);
        if (term) main.appendChild(h('p', 'muted small', t('hg_results', { n: shown.length })));
        else { const s = G.sections.find((x) => x.id === state.sec); if (s) main.appendChild(h('h2', 'hg-h', `${s.icon} ${s.title}`)); }
        if (!shown.length) main.appendChild(h('p', 'muted', t('gear_none_match')));
        shown.forEach(([s, a]) => {
          const card = h('article', 'ov-card hg-art'); card.id = 'hg-' + s.id + '-' + a.id;
          const hd = h('div', 'hg-arthead'); hd.append(h('h3', '', a.title), h('small', 'muted', (term ? s.title + ' · ' : '') + t('hg_updated', { d: a.updated })));
          card.append(hd, render(a.body));
          main.appendChild(card);
        });
      }
      drawMain();
    }
    function printAll() {
      const box = h('div', 'hg-print');
      box.appendChild(h('h1', '', t('hg_title')));
      box.appendChild(h('p', '', t('hg_count', { s: G.sections.length, a: G.sections.reduce((a, s) => a + s.articles.length, 0), d: G.updated })));
      G.sections.forEach((s) => { box.appendChild(h('h2', '', `${s.icon} ${s.title}`)); s.articles.forEach((a) => { box.appendChild(h('h3', '', a.title)); box.appendChild(render(a.body)); }); });
      Production.printNode(box, '.print-generic .hg-print{font:11px/1.5 Inter,Arial,sans-serif;color:#1d2433}.print-generic h1{font-size:22px}.print-generic h2{font-size:16px;margin:18px 0 4px;page-break-after:avoid;border-bottom:1px solid #ccc}.print-generic h3{font-size:13px;margin:12px 0 2px;page-break-after:avoid}.print-generic h4{font-size:11.5px;margin:8px 0 2px}.print-generic kbd{font:600 10px Inter,Arial;border:1px solid #bbb;border-radius:3px;padding:0 3px}.print-generic .hg-tip{border-left:3px solid #4f46e5;padding:4px 8px;background:#f4f5f9;margin:6px 0}.print-generic p,.print-generic li{margin:3px 0}', t('hg_title'));
    }
    async function copyAll() {
      const md = ['# ' + t('hg_title'), ...G.sections.flatMap((s) => ['', '## ' + s.title, ...s.articles.flatMap((a) => ['', '### ' + a.title, '', a.body])])].join('\n');
      try { await navigator.clipboard.writeText(md); Production.toast(t('hg_copied')); } catch (e) { Production.toast(Production.errText(e)); }
    }
    draw();
    return { relabel: draw };
  }

  window.Help = { mount, render };
})();
