// Draaiboek: keyboard shortcuts, with the standard set as defaults and the user's own choices on top.
// Choices are kept in this browser at once and saved to the account (user doc 'prefs'), so they follow the user.
// A shortcut is written like 'Ctrl+Shift+F' or 'Alt+1' (Ctrl also means ⌘ on a Mac; keys are read by position, not by letter typed).
(function () {
  const MAC = /Mac|iPhone|iPad/.test(navigator.platform || '');
  const LS = 'draaiboek_hotkeys';
  // [id, group (i18n key), label (i18n key), default shortcuts]
  const ACTIONS = [
    ['type_scene', 'wt_type', 'el_scene', ['Alt+1', 'Ctrl+1']],
    ['type_action', 'wt_type', 'el_action', ['Alt+2', 'Ctrl+2']],
    ['type_character', 'wt_type', 'el_character', ['Alt+3', 'Ctrl+3']],
    ['type_parenthetical', 'wt_type', 'el_parenthetical', ['Alt+4', 'Ctrl+4']],
    ['type_dialogue', 'wt_type', 'el_dialogue', ['Alt+5', 'Ctrl+5']],
    ['type_transition', 'wt_type', 'el_transition', ['Alt+6', 'Ctrl+6']],
    ['type_shot', 'wt_type', 'el_shot', ['Alt+7', 'Ctrl+7']],
    ['undo', 'wt_edit', 'wt_undo', ['Ctrl+Z']],
    ['redo', 'wt_edit', 'wt_redo', MAC ? ['Ctrl+Shift+Z', 'Ctrl+Y'] : ['Ctrl+Y', 'Ctrl+Shift+Z']],
    ['save', 'wt_edit', 'wt_sc_save', ['Ctrl+S']],
    ['find', 'wt_find_sec', 'wt_find', ['Ctrl+F']],
    ['replace', 'wt_find_sec', 'wt_replace', ['Ctrl+H']],
    ['find_next', 'wt_find_sec', 'wt_sc_next', ['F3']],
    ['find_prev', 'wt_find_sec', 'wt_sc_prev', ['Shift+F3']],
    ['goto', 'wt_find_sec', 'wt_goto', ['Ctrl+G']],
    ['zoom_in', 'wt_view', 'wt_zoom_in', ['Alt+=']],
    ['zoom_out', 'wt_view', 'wt_zoom_out', ['Alt+-']],
    ['zoom_fit', 'wt_view', 'wt_fit', ['Alt+0']],
    ['focus', 'wt_view', 'wt_focus', ['Ctrl+Shift+F']],
    ['typewriter', 'wt_view', 'wt_typewriter', ['Alt+Y']],
    ['tools', 'wt_view', 'wt_tools_panel', ['Alt+\\']],
    ['scenes_panel', 'wt_view', 'wt_scenes_panel', ['Alt+[']],
    ['rail', 'wt_view', 'wt_rail', ['Ctrl+\\']],
    ['marks', 'wt_rev', 'wt_marks', ['Alt+M']],
    ['next_change', 'wt_rev', 'wt_next_change_l', ['Alt+↓']],
    ['prev_change', 'wt_rev', 'wt_prev_change_l', ['Alt+↑']],
    ['new_revision', 'wt_rev', 'rev_start', ['Alt+R']],
    ['shortcuts', 'wt_help', 'wt_shortcuts', ['Ctrl+/']],
  ];
  const DEF = Object.fromEntries(ACTIONS.map((a) => [a[0], a[3]]));
  const CODES = { Equal: '=', Minus: '-', NumpadAdd: '=', NumpadSubtract: '-', Backslash: '\\', IntlBackslash: '\\', Slash: '/', NumpadDivide: '/', BracketLeft: '[', BracketRight: ']',
    Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Backquote: '`', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', Enter: 'Enter', NumpadEnter: 'Enter',
    Escape: 'Esc', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert' };
  // Combos the browser or the system keeps for itself, or that would get in the way of typing
  const RESERVED = new Set(['Ctrl+T', 'Ctrl+W', 'Ctrl+N', 'Ctrl+Shift+T', 'Ctrl+Shift+N', 'Ctrl+Shift+W', 'Ctrl+Tab', 'Ctrl+Shift+Tab', 'Ctrl+Q', 'Ctrl+L', 'Ctrl+R', 'Ctrl+Shift+R',
    'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A', 'Ctrl+P', 'Alt+F4', 'Alt+D', 'Alt+F', 'Alt+E', 'Alt+←', 'Alt+→', 'Alt+Space', 'Alt+Tab', 'Alt+Shift+T', 'F5', 'F11', 'F12', 'Ctrl+Shift+I', 'Ctrl+Shift+J', 'Ctrl+Shift+Delete']);

  let custom = {};
  try { custom = JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) { custom = {}; }
  let version = 0, prefs = {};
  const listeners = [];

  const keyName = (e) => {
    const c = e.code || '';
    if (/^Key[A-Z]$/.test(c)) return c.slice(3);
    if (/^Digit\d$/.test(c)) return c.slice(5);
    if (/^Numpad\d$/.test(c)) return c.slice(6);
    if (/^F\d{1,2}$/.test(c)) return c;
    return CODES[c] || null;
  };
  // The shortcut a key press makes, e.g. 'Ctrl+Shift+F' (null for a lone Shift/Ctrl/Alt)
  function combo(e) {
    if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(e.key)) return null;
    const k = keyName(e); if (!k) return null;
    return [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', k].filter(Boolean).join('+');
  }
  const keys = (id) => (Array.isArray(custom[id]) ? custom[id] : DEF[id] || []);
  const fmt = (c) => (MAC ? String(c || '').replace(/Ctrl\+/g, '⌘').replace(/Alt\+/g, '⌥').replace(/Shift\+/g, '⇧') : String(c || ''));
  const label = (id) => fmt(keys(id)[0] || '');
  const match = (e, id) => { const c = combo(e); return !!c && keys(id).includes(c); };
  // Which action (if any) a key press belongs to; `only` limits the search to some ids
  function find(e, only) {
    const c = combo(e); if (!c) return null;
    const a = ACTIONS.find(([id]) => (!only || only.includes(id)) && keys(id).includes(c));
    return a ? a[0] : null;
  }
  // Why a shortcut can't be used (an i18n key), or '' when it's fine
  function problem(c) {
    if (!c) return 'hk_bad';
    const parts = c.split('+'), k = parts[parts.length - 1], mod = parts.includes('Ctrl') || parts.includes('Alt');
    if (RESERVED.has(c)) return 'hk_reserved';
    if (k === 'Tab' || k === 'Esc') return 'hk_bad';
    if (!mod && !/^F\d{1,2}$/.test(k)) return 'hk_need_mod';
    return '';
  }
  const owner = (c, except) => { const a = ACTIONS.find(([id]) => id !== except && keys(id).includes(c)); return a ? a[0] : null; };
  const isCustom = (id) => Array.isArray(custom[id]);
  function changed() {
    try { localStorage.setItem(LS, JSON.stringify(custom)); } catch (e) { /* storage off */ }
    listeners.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } });
    saveSoon();
  }
  // Give an action a new shortcut; it is taken away from any other action that had it
  function set(id, c) {
    const taken = [];
    ACTIONS.forEach(([other]) => { if (other !== id && keys(other).includes(c)) { custom[other] = keys(other).filter((x) => x !== c); taken.push(other); } });
    custom[id] = [c];
    changed();
    return taken;
  }
  function reset(id) { if (id) delete custom[id]; else custom = {}; changed(); }

  // Account sync
  let timer = null;
  function saveSoon() { clearTimeout(timer); timer = setTimeout(save, 800); }
  async function save(retry) {
    if (!window.Store || !window.App || !App.user) return;
    const data = { ...prefs, hotkeys: custom };
    try { const r = await Store.saveUserDoc('prefs', data, version); version = (r && r.version) || version + 1; prefs = data; }
    catch (e) { if (e.status === 409 && !retry) { await load(true); save(true); } }
  }
  async function load(keepLocal) {
    if (!window.Store) return;
    try {
      const r = await Store.loadUserDoc('prefs');
      version = (r && r.version) || 0; prefs = (r && r.data) || {};
      if (!keepLocal && prefs.hotkeys && typeof prefs.hotkeys === 'object') {
        custom = prefs.hotkeys;
        try { localStorage.setItem(LS, JSON.stringify(custom)); } catch (e) { /* storage off */ }
        listeners.forEach((fn) => { try { fn(); } catch (e2) { /* ignore */ } });
      }
    } catch (e) { /* offline or signed out: keep what this browser has */ }
  }
  const onChange = (fn) => { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; };

  window.Hotkeys = { ACTIONS, MAC, combo, keys, label, fmt, match, find, problem, owner, set, reset, isCustom, load, onChange };
})();
