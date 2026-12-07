// Draaiboek: every word the interface says, in English and Afrikaans.
// Keep the humour light and tasteful. When adding a key, add it in BOTH languages.
(function () {
  const STR = {
    en: {
      app_tagline: 'Write it. Plan it. Shoot it.',
      loading: 'Rolling…',
      // Auth
      sign_in: 'Sign in', create_account: 'Create account', sign_out: 'Sign out',
      name: 'Name', email: 'Email', password: 'Password', password_hint: 'At least 8 characters',
      no_account: 'New here?', have_account: 'Already have an account?',
      auth_welcome: 'Welcome back to the writers’ room.',
      auth_new: 'Pull up a chair. Coffee is self-service.',
      preview_note: 'Preview mode: your work is saved in this browser only.',
      // Errors from the server
      err_bad_email: 'That email address doesn’t look right.',
      err_weak_password: 'Your password needs at least 8 characters.',
      err_email_taken: 'That email already has an account. Try signing in.',
      err_wrong_login: 'Email or password is wrong.',
      err_too_many: 'Too many attempts. Take five and try again later.',
      err_title_needed: 'Every project needs a title. Even “Untitled” is a title.',
      err_too_large: 'This document is too large to save.',
      err_network: 'Can’t reach the server. Check your connection.',
      err_generic: 'Something went wrong. Cut! Let’s try that again.',
      // Dashboard
      my_projects: 'My projects', new_project: 'New project', no_projects_title: 'Your slate is clean.',
      no_projects_body: 'Every great production starts with a blank page. Create your first project.',
      project_title: 'Title', project_kind: 'Type', logline: 'Logline', logline_ph: 'One sentence. Who wants what, and what stands in the way?',
      create: 'Create', cancel: 'Cancel', save: 'Save', delete: 'Delete', rename: 'Edit details', open: 'Open',
      confirm_delete: 'Delete “{t}” and everything in it? This can’t be undone. No reshoots.',
      updated: 'Updated {d}', pages: '{n} pages', page1: '1 page', scenes: '{n} scenes', scene1: '1 scene',
      kind_feature: 'Feature film', kind_short: 'Short film', kind_episode: 'Series episode', kind_music_video: 'Music video',
      kind_commercial: 'Commercial', kind_documentary: 'Documentary', kind_other: 'Other',
      export_data: 'Download all my data', all_projects: 'All projects',
      // Modules
      mod_script: 'Script', mod_breakdown: 'Breakdown', mod_shots: 'Shot list', mod_storyboard: 'Storyboard',
      mod_schedule: 'Schedule', mod_callsheets: 'Call sheets', mod_budget: 'Budget', mod_contacts: 'Cast & crew',
      group_write: 'Write', group_plan: 'Plan', group_shoot: 'Shoot', group_manage: 'Manage',
      soon: 'Coming soon', soon_badge: 'Soon',
      soon_breakdown: 'Tag cast, props, wardrobe, locations and vehicles straight from your script. Every scene gets its own breakdown sheet, ready for the schedule.',
      soon_shots: 'Plan every shot per scene: size, angle, movement, lens and notes. Print it for the DOP, who will still change it on the day.',
      soon_storyboard: 'Frame-by-frame boards made from photos, reference images or simple shapes. No drawing skills needed.',
      soon_schedule: 'Drag scene strips onto shoot days. Draaiboek counts pages, cast and locations so you don’t have to.',
      soon_callsheets: 'Generate call sheets from the schedule and email them to cast and crew in one click.',
      soon_budget: 'A production budget with categories, line items and totals in rand. Watch it grow. Then trim it.',
      soon_contacts: 'One list for cast, crew, locations and suppliers. Link people to characters and departments.',
      soon_footer: 'This department is still in pre-production.',
      mod_bookings: 'Crew planner', nav_bookings: 'Crew planner',
      soon_bookings: 'One calendar for all your projects, like Float: see who is booked where and when, spot clashes and open days, and book cast, crew and gear across productions. Perfect for a production house juggling several jobs at once.',
      // Script editor
      el_scene: 'Scene heading', el_action: 'Action', el_character: 'Character', el_parenthetical: 'Parenthetical',
      el_dialogue: 'Dialogue', el_transition: 'Transition', el_shot: 'Shot',
      title_page: 'Title page', scenes_panel: 'Scenes', characters_panel: 'Characters', no_scenes: 'No scenes yet. Type INT. or EXT. to start one.',
      import: 'Import', export: 'Export', export_fountain: 'Fountain (.fountain)', export_pdf: 'PDF / Print', import_fountain: 'Import Fountain or text file',
      import_confirm: 'Replace the current script with the imported file?',
      saved: 'Saved', saving: 'Saving…', unsaved: 'Unsaved changes', save_failed: 'Not saved yet. Retrying…',
      saved_local: 'Saved in this browser', conflict: 'This script was changed in another tab or device.',
      conflict_reload: 'Load the newer copy', conflict_keep: 'Keep mine',
      words: '{n} words', est_pages: '≈ {n} pages',
      tp_title: 'Title', tp_credit: 'Credit', tp_author: 'Author(s)', tp_source: 'Based on', tp_draft: 'Draft / date', tp_contact: 'Contact',
      tp_credit_default: 'Written by',
      settings: 'Settings', paper: 'Paper size', scene_numbers: 'Scene numbers', bold_scenes: 'Bold scene headings',
      shortcuts: 'Shortcuts', help: 'Help',
      help_body: '<b>Enter</b> new line in the next logical element · <b>Tab</b> change element (empty Action → Character) · <b>Shift+Enter</b> line break · <b>Ctrl+1…7</b> choose element · <b>Ctrl+Z / Ctrl+Y</b> undo / redo · Start a line with <b>INT.</b>, <b>EXT.</b>, <b>BINNE.</b> or <b>BUITE.</b> for a scene heading.',
      placeholder_start: 'FADE IN:',
      untitled: 'Untitled',
      lines: '{n} lines', line1: '1 line',
      back: 'Back',
    },
    af: {
      app_tagline: 'Skryf dit. Beplan dit. Skiet dit.',
      loading: 'Kamera rol…',
      sign_in: 'Teken in', create_account: 'Skep rekening', sign_out: 'Teken uit',
      name: 'Naam', email: 'E-pos', password: 'Wagwoord', password_hint: 'Minstens 8 karakters',
      no_account: 'Nuut hier?', have_account: 'Het jy reeds ’n rekening?',
      auth_welcome: 'Welkom terug in die skrywerskamer.',
      auth_new: 'Trek ’n stoel nader. Die koffie is selfdiens.',
      preview_note: 'Voorskoumodus: jou werk word net in hierdie blaaier gestoor.',
      err_bad_email: 'Daardie e-posadres lyk nie reg nie.',
      err_weak_password: 'Jou wagwoord moet minstens 8 karakters hê.',
      err_email_taken: 'Daardie e-pos het reeds ’n rekening. Probeer eerder inteken.',
      err_wrong_login: 'E-pos of wagwoord is verkeerd.',
      err_too_many: 'Te veel pogings. Vat ’n blaaskans en probeer later weer.',
      err_title_needed: 'Elke projek het ’n titel nodig. Selfs “Sonder titel” is ’n titel.',
      err_too_large: 'Hierdie dokument is te groot om te stoor.',
      err_network: 'Kan nie die bediener bereik nie. Kyk na jou verbinding.',
      err_generic: 'Iets het skeefgeloop. Sny! Kom ons probeer weer.',
      my_projects: 'My projekte', new_project: 'Nuwe projek', no_projects_title: 'Jou klapbord is skoon.',
      no_projects_body: 'Elke groot produksie begin met ’n leë bladsy. Skep jou eerste projek.',
      project_title: 'Titel', project_kind: 'Tipe', logline: 'Kernsin', logline_ph: 'Een sin. Wie wil wat hê, en wat staan in die pad?',
      create: 'Skep', cancel: 'Kanselleer', save: 'Stoor', delete: 'Skrap', rename: 'Wysig besonderhede', open: 'Maak oop',
      confirm_delete: 'Skrap “{t}” en alles daarin? Dit kan nie ongedaan gemaak word nie. Geen herskiet nie.',
      updated: 'Bygewerk {d}', pages: '{n} bladsye', page1: '1 bladsy', scenes: '{n} tonele', scene1: '1 toneel',
      kind_feature: 'Vollengte rolprent', kind_short: 'Kortfilm', kind_episode: 'Reeks-episode', kind_music_video: 'Musiekvideo',
      kind_commercial: 'Advertensie', kind_documentary: 'Dokumentêr', kind_other: 'Ander',
      export_data: 'Laai al my data af', all_projects: 'Alle projekte',
      mod_script: 'Draaiboek', mod_breakdown: 'Ontleding', mod_shots: 'Skootlys', mod_storyboard: 'Storiebord',
      mod_schedule: 'Skietskedule', mod_callsheets: 'Roepblaaie', mod_budget: 'Begroting', mod_contacts: 'Rolverdeling & span',
      group_write: 'Skryf', group_plan: 'Beplan', group_shoot: 'Skiet', group_manage: 'Bestuur',
      soon: 'Binnekort', soon_badge: 'Binnekort',
      soon_breakdown: 'Merk spelers, rekwisiete, kostuums, liggings en voertuie direk in jou draaiboek. Elke toneel kry sy eie ontledingsblad, gereed vir die skedule.',
      soon_shots: 'Beplan elke skoot per toneel: grootte, hoek, beweging, lens en notas. Druk dit vir die kinematograaf, wat dit op die dag in elk geval gaan verander.',
      soon_storyboard: 'Raam-vir-raam storiebord uit foto’s, verwysingsbeelde of eenvoudige vorms. Geen tekenvernuf nodig nie.',
      soon_schedule: 'Sleep toneelstroke na skietdae. Draaiboek tel bladsye, spelers en liggings sodat jy nie hoef nie.',
      soon_callsheets: 'Skep roepblaaie uit die skedule en e-pos dit met een klik aan die rolverdeling en span.',
      soon_budget: '’n Produksiebegroting met kategorieë, lynitems en totale in rand. Kyk hoe dit groei. Snoei dit dan.',
      soon_contacts: 'Een lys vir spelers, span, liggings en verskaffers. Koppel mense aan karakters en departemente.',
      soon_footer: 'Hierdie departement is nog in voorproduksie.',
      mod_bookings: 'Spanbeplanner', nav_bookings: 'Spanbeplanner',
      soon_bookings: 'Een kalender vir al jou projekte, soos Float: sien wie waar en wanneer bespreek is, vang botsings en oop dae raak, en bespreek spelers, span en toerusting oor produksies heen. Ideaal vir ’n produksiehuis met verskeie projekte tegelyk.',
      el_scene: 'Toneelopskrif', el_action: 'Aksie', el_character: 'Karakter', el_parenthetical: 'Aanwysing',
      el_dialogue: 'Dialoog', el_transition: 'Oorgang', el_shot: 'Skoot',
      title_page: 'Titelblad', scenes_panel: 'Tonele', characters_panel: 'Karakters', no_scenes: 'Nog geen tonele nie. Tik BINNE. of BUITE. om een te begin.',
      import: 'Voer in', export: 'Voer uit', export_fountain: 'Fountain (.fountain)', export_pdf: 'PDF / Druk', import_fountain: 'Voer Fountain- of tekslêer in',
      import_confirm: 'Vervang die huidige draaiboek met die ingevoerde lêer?',
      saved: 'Gestoor', saving: 'Stoor tans…', unsaved: 'Ongestoorde veranderinge', save_failed: 'Nog nie gestoor nie. Probeer weer…',
      saved_local: 'In hierdie blaaier gestoor', conflict: 'Hierdie draaiboek is in ’n ander oortjie of toestel verander.',
      conflict_reload: 'Laai die nuwer weergawe', conflict_keep: 'Hou myne',
      words: '{n} woorde', est_pages: '≈ {n} bladsye',
      tp_title: 'Titel', tp_credit: 'Krediet', tp_author: 'Skrywer(s)', tp_source: 'Gebaseer op', tp_draft: 'Weergawe / datum', tp_contact: 'Kontak',
      tp_credit_default: 'Geskryf deur',
      settings: 'Instellings', paper: 'Papiergrootte', scene_numbers: 'Toneelnommers', bold_scenes: 'Vet toneelopskrifte',
      shortcuts: 'Kortpaaie', help: 'Hulp',
      help_body: '<b>Enter</b> nuwe reël in die volgende logiese element · <b>Tab</b> verander element (leë Aksie → Karakter) · <b>Shift+Enter</b> reëlbreuk · <b>Ctrl+1…7</b> kies element · <b>Ctrl+Z / Ctrl+Y</b> ontdoen / herdoen · Begin ’n reël met <b>BINNE.</b>, <b>BUITE.</b>, <b>INT.</b> of <b>EXT.</b> vir ’n toneelopskrif.',
      placeholder_start: 'VERDOWE IN:',
      untitled: 'Sonder titel',
      lines: '{n} reëls', line1: '1 reël',
      back: 'Terug',
    },
  };

  const pick = () => {
    try { const s = localStorage.getItem('draaiboek_lang'); if (s === 'en' || s === 'af') return s; } catch (e) { /* storage off */ }
    return (navigator.language || '').toLowerCase().startsWith('af') ? 'af' : 'en';
  };
  let lang = pick();

  function t(key, vars) {
    let s = (STR[lang] && STR[lang][key]) ?? STR.en[key] ?? key;
    if (vars) for (const k in vars) s = s.replace('{' + k + '}', vars[k]);
    return s;
  }
  function setLang(l) {
    lang = l === 'af' ? 'af' : 'en';
    try { localStorage.setItem('draaiboek_lang', lang); } catch (e) { /* storage off */ }
    document.documentElement.lang = lang;
    apply(document);
  }
  // Fill every element marked data-i18n / data-i18n-ph / data-i18n-title
  function apply(root) {
    root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    root.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
    root.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
    root.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  }
  function fmtDate(ms) {
    try { return new Date(ms).toLocaleDateString(lang === 'af' ? 'af-ZA' : 'en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }); }
    catch (e) { return new Date(ms).toDateString(); }
  }
  window.I18N = { t, setLang, apply, fmtDate, get lang() { return lang; } };
  document.documentElement.lang = lang;
})();
