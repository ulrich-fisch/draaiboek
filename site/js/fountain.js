// Draaiboek: Fountain import/export (fountain.io), the plain-text screenplay format
// that Celtx, Final Draft, Highland, WriterSolo and others can read.
(function () {
  const SCENE_RE = /^(INT|EXT|EST|INT\.?\/EXT|EXT\.?\/INT|I\/E|E\/I|BINNE|BUITE|BINNE\.?\/BUITE|BUITE\.?\/BINNE)[\.\s]/i;
  const TP_KEYS = { title: 'title', credit: 'credit', author: 'author', authors: 'author', source: 'source', 'draft date': 'draft', draft: 'draft', date: 'draft', contact: 'contact' };
  const isUpper = (s) => /[A-ZÀ-Ý]/.test(s) && s === s.toUpperCase();

  function parse(text) {
    text = String(text || '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
    // Remove boneyard /* ... */ and notes [[ ... ]]
    text = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\[\[[\s\S]*?\]\]/g, '');
    let lines = text.split('\n');
    const titlePage = {};

    // Title page: key: value lines at the very top, ended by a blank line
    if (/^\s*(title|credit|author|authors|source|draft date|draft|date|contact)\s*:/i.test(lines[0] || '')) {
      let key = null, i = 0;
      for (; i < lines.length; i++) {
        const ln = lines[i];
        if (!ln.trim()) break;
        const kv = ln.match(/^\s*([A-Za-z ]+):\s*(.*)$/);
        if (kv && !/^\s{2,}/.test(ln)) {
          key = TP_KEYS[kv[1].trim().toLowerCase()] || null;
          if (key) titlePage[key] = kv[2].trim();
        } else if (key) {
          titlePage[key] = (titlePage[key] ? titlePage[key] + '\n' : '') + ln.trim();
        }
      }
      lines = lines.slice(i + 1);
    }
    for (const k in titlePage) titlePage[k] = titlePage[k].replace(/^_+|_+$/g, '').replace(/\*/g, '');

    const elements = [];
    const push = (t, x) => elements.push({ t, x: x.replace(/\*\*|\*|_/g, (m) => (m === '_' ? '_' : '')) });
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const ln = raw.trim();
      const prevBlank = i === 0 || !lines[i - 1].trim();
      const next = (lines[i + 1] || '').trim();
      if (!ln) continue;
      if (/^={3,}$/.test(ln)) continue;          // page break
      if (/^#/.test(ln) || /^=(?!=)/.test(ln)) continue; // sections and synopses
      if (/^\.[^.]/.test(ln)) { push('scene', ln.slice(1).trim().replace(/\s*#[^#]+#\s*$/, '')); continue; }
      if (prevBlank && SCENE_RE.test(ln)) { push('scene', ln.replace(/\s*#[^#]+#\s*$/, '')); continue; }
      if (/^>.*<$/.test(ln)) { push('action', ln.slice(1, -1).trim()); continue; } // centred text
      if (/^>/.test(ln)) { push('transition', ln.slice(1).trim()); continue; }
      if (prevBlank && !next && isUpper(ln) && /TO:$/.test(ln)) { push('transition', ln); continue; }
      if (/^!/.test(ln)) { // forced action: gather the paragraph
        let x = ln.slice(1);
        while (i + 1 < lines.length && lines[i + 1].trim()) x += '\n' + lines[++i].trim();
        push('action', x); continue;
      }
      const forcedChar = /^@/.test(ln);
      if (forcedChar || (prevBlank && next && isUpper(ln.replace(/\(.*?\)/g, '')) && !/[.!?]$/.test(ln.replace(/\(.*?\)/g, '').trim()) && !/^\d+$/.test(ln))) {
        push('character', (forcedChar ? ln.slice(1) : ln).replace(/\s*\^$/, '').trim());
        while (i + 1 < lines.length && lines[i + 1].trim()) {
          const d = lines[++i].trim();
          if (/^\(.*\)$/.test(d)) push('parenthetical', d);
          else if (elements[elements.length - 1].t === 'dialogue') elements[elements.length - 1].x += '\n' + d;
          else push('dialogue', d);
        }
        continue;
      }
      // Plain action paragraph
      let x = ln;
      while (i + 1 < lines.length && lines[i + 1].trim() && !SCENE_RE.test(lines[i + 1].trim())) x += '\n' + lines[++i].trim();
      push('action', x);
    }
    return { titlePage, elements };
  }

  function exportText(doc) {
    const tp = doc.titlePage || {};
    const out = [];
    const tpLines = [['Title', tp.title], ['Credit', tp.credit], ['Author', tp.author], ['Source', tp.source], ['Draft date', tp.draft], ['Contact', tp.contact]]
      .filter(([, v]) => v && String(v).trim())
      .map(([k, v]) => { const parts = String(v).split('\n'); return parts.length > 1 ? `${k}:\n` + parts.map((p) => '    ' + p).join('\n') : `${k}: ${v}`; });
    if (tpLines.length) out.push(tpLines.join('\n'), '');
    let prev = null;
    for (const el of doc.elements || []) {
      const x = String(el.x || '');
      if (!x.trim()) { prev = el.t; continue; }
      const tight = (el.t === 'dialogue' || el.t === 'parenthetical') && ['character', 'parenthetical', 'dialogue'].includes(prev);
      if (!tight && out.length) out.push('');
      switch (el.t) {
        case 'scene': { const u = x.toUpperCase(); out.push(SCENE_RE.test(u) ? u : '.' + u); break; }
        case 'character': { const u = x.toUpperCase(); out.push(/[A-ZÀ-Ý]/.test(u) ? u : '@' + u); break; }
        case 'parenthetical': out.push(/^\(.*\)$/.test(x.trim()) ? x.trim() : '(' + x.trim() + ')'); break;
        case 'dialogue': out.push(x); break;
        case 'transition': { const u = x.toUpperCase(); out.push(/TO:$/.test(u) ? u : '> ' + u); break; }
        case 'shot': out.push('!' + x.toUpperCase()); break;
        default: out.push(isUpper(x.split('\n')[0]) || SCENE_RE.test(x) ? '!' + x : x);
      }
      prev = el.t;
    }
    return out.join('\n') + '\n';
  }

  // Rough page count using standard screenplay line widths (≈ 55 lines per page)
  const WIDTH = { scene: 61, action: 61, shot: 61, character: 38, parenthetical: 25, dialogue: 35, transition: 61 };
  const GAP = { scene: 2, action: 1, shot: 1, character: 1, parenthetical: 0, dialogue: 0, transition: 1 };
  function stats(doc) {
    let lines = 0, words = 0, scenes = 0, first = true;
    const chars = {};
    let lastChar = null;
    for (const el of doc.elements || []) {
      const x = String(el.x || '');
      if (el.t === 'scene') scenes++;
      if (el.t === 'character') { lastChar = x.replace(/\(.*?\)/g, '').replace(/\s*\^$/, '').trim().toUpperCase(); if (lastChar) chars[lastChar] = chars[lastChar] || { lines: 0, scenes: new Set() }; }
      if (el.t === 'dialogue' && lastChar && chars[lastChar]) { chars[lastChar].lines++; chars[lastChar].scenes.add(scenes); }
      words += (x.match(/\S+/g) || []).length;
      const w = WIDTH[el.t] || 61;
      const n = x.split('\n').reduce((a, part) => a + Math.max(1, Math.ceil(part.length / w)), 0);
      lines += n + (first ? 0 : GAP[el.t] || 0);
      first = false;
    }
    const pages = lines ? Math.max(0.125, Math.round((lines / 55) * 8) / 8) : 0;
    return { lines, words, scenes, pages, characters: Object.entries(chars).map(([name, v]) => ({ name, lines: v.lines, scenes: v.scenes.size })).sort((a, b) => b.lines - a.lines) };
  }

  // Page counts in eighths, the way schedulers count them: 2.375 -> "2 3/8"
  function fmtPages(p) {
    const e = Math.round((p || 0) * 8), whole = Math.floor(e / 8), rem = e % 8;
    const frac = rem ? ({ 2: '1/4', 4: '1/2', 6: '3/4' }[rem] || rem + '/8') : '';
    return whole && frac ? whole + ' ' + frac : whole ? String(whole) : frac || '0';
  }

  // Scene list for the planning modules: heading parts, length in eighths, who speaks
  const TIME_RE = /\s+[-–—]\s+([^-–—]+)$/;
  function scenes(doc) {
    const out = [];
    let cur = null, first = true;
    for (const el of doc.elements || []) {
      const x = String(el.x || '');
      if (el.t === 'scene') {
        const heading = x.trim().toUpperCase();
        const ie = (heading.match(SCENE_RE) || [''])[0].replace(/[.\s]+$/, '');
        const tm = heading.match(TIME_RE);
        const place = heading.replace(SCENE_RE, '').replace(TIME_RE, '').replace(/^[.\s]+/, '').trim();
        cur = { id: el.id || null, num: out.length + 1, heading, ie, place, time: tm ? tm[1].trim() : '', lines: 0, chars: [], els: [], headEl: el };
        out.push(cur); first = true;
      }
      if (!cur) continue;
      if (el.t !== 'scene') cur.els.push(el);
      if (el.t === 'character') {
        const n = x.replace(/\(.*?\)/g, '').replace(/\s*\^$/, '').trim().toUpperCase();
        if (n && !cur.chars.includes(n)) cur.chars.push(n);
      }
      const w = WIDTH[el.t] || 61;
      cur.lines += x.split('\n').reduce((a, part) => a + Math.max(1, Math.ceil(part.length / w)), 0) + (first ? 0 : GAP[el.t] || 0);
      first = false;
    }
    out.forEach((sc) => { sc.eighths = Math.max(1, Math.round((sc.lines / 55) * 8)); sc.pages = sc.eighths / 8; });
    return out;
  }

  window.Fountain = { parse, exportText, stats, scenes, fmtPages, SCENE_RE };
})();
