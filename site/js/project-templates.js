// Draaiboek: project templates. Built-in starting points (English + Afrikaans) and "Save as template" from your own projects
// (user doc 'ptemplates': { templates: [{ id, name, kind, created, docs: { script, budget, contacts, schedule, post, beats } }] }).
// ProjectTemplates.list() → [{ id, name, kind, desc, own }]; ProjectTemplates.docs(id, lang) → docs to write into a new project.
(function () {
  const id = () => Production.newId();
  const L = (en, af) => ({ en, af });
  const pick = (v, lang) => (v && typeof v === 'object' && 'en' in v ? v[lang === 'af' ? 'af' : 'en'] : v);
  const COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#a855f7', '#ec4899', '#64748b'];
  // Shared pieces
  const R = {
    producer: L('Producer', 'Vervaardiger'), director: L('Director', 'Regisseur'), dop: L('Director of photography', 'Direkteur van fotografie'), cam: L('Camera operator', 'Kameraoperateur'),
    ac: L('1st AC / focus puller', 'Eerste kamera-assistent'), sound: L('Sound recordist', 'Klankopnemer'), gaffer: L('Gaffer', 'Gaffer'), grip: L('Grip', 'Grip'), pm: L('Production manager', 'Produksiebestuurder'),
    ad: L('1st AD', 'Eerste assistent-regisseur'), art: L('Art director', 'Kunsregisseur'), stylist: L('Stylist / wardrobe', 'Stilis / kostuums'), mua: L('Hair & make-up', 'Hare en grimering'),
    editor: L('Editor', 'Redigeerder'), colourist: L('Colourist', 'Kleurgradeerder'), mixer: L('Sound mixer (post)', 'Klankmenger (na)'), runner: L('Runner', 'Hardloper'), bts: L('Behind the scenes / stills', 'Agter die skerms / stilfoto’s'), host: L('Presenter / host', 'Aanbieder'),
  };
  const line = (desc, qty, unit) => ({ desc, qty, unit });
  const D = {
    master: [L('Web master', 'Webmeester'), 'H.264 MP4 · 1920×1080 · 25p · −14 LUFS'], broadcast: [L('Broadcast master', 'Uitsaaimeester'), 'ProRes 422 HQ · 1920×1080 · 25p · −23 LUFS'],
    social: [L('Social 9:16', 'Sosiaal 9:16'), 'H.264 MP4 · 1080×1920 · burnt-in subtitles'], square: [L('Square 1:1', 'Vierkant 1:1'), 'H.264 MP4 · 1080×1080'],
    cutdown: [L('Cut-downs', 'Korter weergawes'), '30 s / 15 s / 6 s'], subs: [L('Subtitles', 'Onderskrifte'), 'SRT (Afrikaans + English)'], stills: [L('Stills / thumbnail', 'Stilfoto’s / duimnael'), 'JPG'],
    textless: [L('Textless master', 'Teksvrye meester'), ''], stems: [L('Audio stems', 'Klankstamme'), 'WAV 48 kHz: dialogue, music, effects'], archive: [L('Archive', 'Argief'), L('Project, media and graphics backed up', 'Projek, media en grafika gerugsteun')],
    trailer: [L('Trailer', 'Lokprent'), 'H.264 MP4 · 1920×1080'], highlights: [L('Highlights video (2–3 min)', 'Hoogtepunte-video (2–3 min)'), 'H.264 MP4 · 1920×1080'], full: [L('Full recording', 'Volledige opname'), 'H.264 MP4'],
    clips: [L('Social clips (3×)', 'Sosiale snitte (3×)'), '1080×1920 · 30–60 s'], audio: [L('Audio episode', 'Klankepisode'), 'MP3 · 128 kbps · −16 LUFS'],
  };
  const BUILTIN = {
    corporate: {
      kind: 'commercial', name: L('Corporate / brand video', 'Korporatiewe / handelsmerkvideo'), desc: L('Interviews and B-roll, 1 shoot day, web and social versions.', 'Onderhoude en B-rol, 1 skietdag, web- en sosiale weergawes.'),
      scenes: [['INT. OFFICE – DAY', L('Interview with the client’s spokesperson.', 'Onderhoud met die kliënt se woordvoerder.')], ['INT. WORKSPACE – DAY', L('B-roll: people at work, details, product.', 'B-rol: mense by die werk, besonderhede, produk.')], ['EXT. BUILDING – DAY', L('Establishing shots and drone.', 'Vestigingskote en hommeltuig.')]],
      beats: [L('Hook', 'Haak'), L('Problem', 'Probleem'), L('Solution', 'Oplossing'), L('Proof', 'Bewys'), L('Call to action', 'Oproep tot aksie')],
      crew: ['producer', 'director', 'dop', 'sound', 'gaffer', 'editor'], days: 1,
      budget: { crew: [line(R.director, 1, 'day'), line(R.dop, 1, 'day'), line(R.sound, 1, 'day'), line(R.gaffer, 1, 'day')], camera: [line(L('Camera kit', 'Kamerastel'), 1, 'day'), line(L('Drone', 'Hommeltuig'), 1, 'day')], lighting: [line(L('Lighting kit', 'Beligtingstel'), 1, 'day')], post: [line(L('Edit', 'Redigering'), 3, 'day'), line(L('Colour grade', 'Kleurgradering'), 1, 'day'), line(L('Music licence', 'Musieklisensie'), 1, 'flat')], postsound: [line(L('Sound mix', 'Klankmenging'), 1, 'day')], transport: [line(L('Vehicle / km', 'Voertuig / km'), 1, 'day')], catering: [line(L('Lunch', 'Middagete'), 1, 'day')] },
      post: ['master', 'social', 'cutdown', 'subs', 'archive'], rounds: 2,
    },
    music_video: {
      kind: 'music_video', name: L('Music video', 'Musiekvideo'), desc: L('Performance and story, art department, wardrobe, 1–2 shoot days.', 'Vertoning en storie, kunsdepartement, kostuums, 1–2 skietdae.'),
      scenes: [['INT. STUDIO – NIGHT', L('Performance: full song, wide and close.', 'Vertoning: volle liedjie, wyd en naby.')], ['EXT. STREET – NIGHT', L('Story: the artist walks through the city.', 'Storie: die kunstenaar stap deur die stad.')], ['INT. CAR – NIGHT', L('Story: close-ups, reflections.', 'Storie: nabykote, weerkaatsings.')]],
      beats: [L('Intro', 'Inleiding'), L('Verse 1', 'Vers 1'), L('Chorus', 'Refrein'), L('Verse 2', 'Vers 2'), L('Bridge', 'Brug'), L('Final chorus', 'Laaste refrein')],
      crew: ['producer', 'director', 'dop', 'ac', 'gaffer', 'art', 'stylist', 'mua', 'editor', 'colourist'], days: 1,
      budget: { crew: [line(R.director, 1, 'day'), line(R.dop, 1, 'day'), line(R.ac, 1, 'day'), line(R.gaffer, 1, 'day')], camera: [line(L('Camera package + lenses', 'Kamerapakket + lense'), 1, 'day')], lighting: [line(L('Lighting + haze', 'Beligting + mis'), 1, 'day')], art: [line(L('Art department and props', 'Kunsdepartement en rekwisiete'), 1, 'flat')], makeup: [line(R.mua, 1, 'day'), line(L('Wardrobe', 'Kostuums'), 1, 'flat')], locations: [line(L('Studio / location hire', 'Ateljee- / plekhuur'), 1, 'day')], post: [line(L('Edit', 'Redigering'), 3, 'day'), line(L('Colour grade', 'Kleurgradering'), 1, 'day'), line(L('VFX / clean-up', 'VFX / skoonmaak'), 1, 'flat')] },
      post: ['master', 'social', 'square', 'stills', 'archive'], rounds: 2,
    },
    commercial: {
      kind: 'commercial', name: L('TV / online commercial', 'TV- / aanlyn-advertensie'), desc: L('Agency-style ad: 2 shoot days, cut-downs, textless and subtitles.', 'Agentskapstyl-advertensie: 2 skietdae, korter weergawes, teksvry en onderskrifte.'),
      scenes: [['INT. KITCHEN – DAY', L('Opening: the everyday problem.', 'Opening: die alledaagse probleem.')], ['INT. KITCHEN – DAY', L('The product saves the day.', 'Die produk red die dag.')], ['INT. STUDIO – DAY', L('Pack shot and end frame.', 'Produkskoot en eindraam.')]],
      beats: [L('Hook', 'Haak'), L('Problem', 'Probleem'), L('Product', 'Produk'), L('Payoff', 'Uitbetaling'), L('End frame', 'Eindraam')],
      crew: ['producer', 'pm', 'director', 'ad', 'dop', 'ac', 'gaffer', 'grip', 'sound', 'art', 'stylist', 'mua', 'runner', 'editor', 'colourist', 'mixer'], days: 2,
      budget: { producers: [line(R.producer, 5, 'day'), line(R.pm, 4, 'day')], director: [line(L('Director’s fee', 'Regisseursfooi'), 1, 'flat')], cast: [line(L('Lead actor', 'Hoofakteur'), 2, 'day'), line(L('Usage / buy-out', 'Gebruiksregte'), 1, 'flat')], crew: [line(R.ad, 2, 'day'), line(R.dop, 2, 'day'), line(R.ac, 2, 'day'), line(R.gaffer, 2, 'day'), line(R.grip, 2, 'day'), line(R.sound, 2, 'day'), line(R.runner, 2, 'day')], camera: [line(L('Camera package', 'Kamerapakket'), 2, 'day')], lighting: [line(L('Lighting and grip truck', 'Beligting- en grip-trok'), 2, 'day')], art: [line(L('Set build and props', 'Stelbou en rekwisiete'), 1, 'flat')], makeup: [line(R.mua, 2, 'day'), line(L('Wardrobe', 'Kostuums'), 1, 'flat')], locations: [line(L('Location fee', 'Liggingfooi'), 2, 'day')], catering: [line(L('Catering', 'Spyseniering'), 2, 'day')], post: [line(L('Offline edit', 'Rofredigering'), 5, 'day'), line(L('Online and grade', 'Afwerking en gradering'), 2, 'day'), line(L('Graphics / end frame', 'Grafika / eindraam'), 1, 'flat')], postsound: [line(L('Sound design and mix', 'Klankontwerp en menging'), 1, 'flat'), line(L('Music licence', 'Musieklisensie'), 1, 'flat')], insurance: [line(L('Production insurance', 'Produksieversekering'), 1, 'flat')] },
      post: ['broadcast', 'master', 'cutdown', 'textless', 'subs', 'social', 'archive'], rounds: 3,
    },
    short: {
      kind: 'short', name: L('Short film', 'Kortfilm'), desc: L('Three-act beat board, 3 shoot days, festival deliverables.', 'Driebedryf-storiebord, 3 skietdae, feeslewerings.'),
      scenes: [['INT. HOUSE – NIGHT', L('', '')], ['EXT. ROAD – DAY', L('', '')]],
      beats: [L('Act I', 'Bedryf I'), L('Act II', 'Bedryf II'), L('Act III', 'Bedryf III')],
      crew: ['producer', 'director', 'ad', 'dop', 'ac', 'gaffer', 'sound', 'art', 'stylist', 'mua', 'editor', 'colourist', 'mixer'], days: 3,
      budget: { story: [line(L('Script', 'Draaiboek'), 1, 'flat')], cast: [line(L('Lead', 'Hoofrol'), 3, 'day'), line(L('Supporting', 'Byrol'), 2, 'day')], crew: [line(R.ad, 3, 'day'), line(R.dop, 3, 'day'), line(R.ac, 3, 'day'), line(R.gaffer, 3, 'day'), line(R.sound, 3, 'day')], camera: [line(L('Camera package', 'Kamerapakket'), 3, 'day')], lighting: [line(L('Lighting', 'Beligting'), 3, 'day')], art: [line(L('Art and props', 'Kuns en rekwisiete'), 1, 'flat')], locations: [line(L('Locations', 'Liggings'), 3, 'day')], catering: [line(L('Catering', 'Spyseniering'), 3, 'day')], post: [line(L('Edit', 'Redigering'), 10, 'day'), line(L('Colour grade', 'Kleurgradering'), 2, 'day')], postsound: [line(L('Sound mix', 'Klankmenging'), 2, 'day')], marketing: [line(L('Festival entries', 'Fees-inskrywings'), 1, 'flat')] },
      post: ['broadcast', 'master', 'subs', 'trailer', 'stills', 'stems', 'archive'], rounds: 0,
    },
    documentary: {
      kind: 'documentary', name: L('Documentary / interview series', 'Dokumentêr / onderhoudreeks'), desc: L('Interviews, B-roll and archive, 2 shoot days, subtitles.', 'Onderhoude, B-rol en argief, 2 skietdae, onderskrifte.'),
      scenes: [['INT. HOME – DAY', L('Interview: main contributor.', 'Onderhoud: hoofbydraer.')], ['EXT. TOWN – DAY', L('B-roll: places from the story.', 'B-rol: plekke uit die storie.')], ['ARCHIVE', L('Photos and old footage.', 'Foto’s en ou beeldmateriaal.')]],
      beats: [L('Opening', 'Opening'), L('Background', 'Agtergrond'), L('Turning point', 'Keerpunt'), L('Today', 'Vandag'), L('Ending', 'Einde')],
      crew: ['producer', 'director', 'cam', 'sound', 'editor', 'colourist'], days: 2,
      budget: { crew: [line(R.director, 2, 'day'), line(R.cam, 2, 'day'), line(R.sound, 2, 'day')], camera: [line(L('Camera and interview lights', 'Kamera en onderhoudligte'), 2, 'day')], transport: [line(L('Travel', 'Reis'), 2, 'day')], post: [line(L('Edit', 'Redigering'), 8, 'day'), line(L('Archive licences', 'Argieflisensies'), 1, 'flat'), line(L('Transcription and subtitles', 'Transkripsie en onderskrifte'), 1, 'flat')] },
      post: ['broadcast', 'master', 'subs', 'stills', 'archive'], rounds: 2,
    },
    event: {
      kind: 'other', name: L('Event coverage', 'Geleentheidsdekking'), desc: L('Two cameras, highlights video, full recording and social clips.', 'Twee kameras, hoogtepunte-video, volledige opname en sosiale snitte.'),
      scenes: [['INT. VENUE – NIGHT', L('Main stage: speeches and performances (2 cameras).', 'Hoofverhoog: toesprake en optredes (2 kameras).')], ['INT. VENUE – NIGHT', L('Crowd, details, interviews with guests.', 'Skare, besonderhede, onderhoude met gaste.')]],
      beats: [L('Arrival', 'Aankoms'), L('Main moments', 'Hoofoomblikke'), L('Interviews', 'Onderhoude'), L('Close', 'Afsluiting')],
      crew: ['producer', 'cam', 'cam', 'sound', 'bts', 'editor'], days: 1,
      budget: { crew: [line(R.cam, 2, 'day'), line(R.sound, 1, 'day'), line(R.bts, 1, 'day')], camera: [line(L('Two camera kits', 'Twee kamerastelle'), 1, 'day')], post: [line(L('Highlights edit', 'Hoogtepunte-redigering'), 2, 'day'), line(L('Social clips', 'Sosiale snitte'), 1, 'day')] },
      post: ['highlights', 'full', 'clips', 'stills', 'archive'], rounds: 1,
    },
    podcast: {
      kind: 'other', name: L('Podcast / studio series', 'Podgooi / ateljeereeks'), desc: L('Multi-camera studio recording, video and audio episodes, clips.', 'Multikamera-ateljeeopname, video- en klankepisodes, snitte.'),
      scenes: [['INT. STUDIO – DAY', L('Episode recording: host and guest (3 cameras).', 'Episode-opname: aanbieder en gas (3 kameras).')]],
      beats: [L('Cold open', 'Koue opening'), L('Introduction', 'Inleiding'), L('Conversation', 'Gesprek'), L('Wrap-up', 'Afsluiting')],
      crew: ['producer', 'host', 'cam', 'sound', 'editor'], days: 1,
      budget: { crew: [line(R.cam, 1, 'day'), line(R.sound, 1, 'day')], locations: [line(L('Studio hire', 'Ateljeehuur'), 1, 'day')], post: [line(L('Multicam edit', 'Multikamera-redigering'), 1, 'day'), line(L('Clips', 'Snitte'), 1, 'day')] },
      post: ['master', 'audio', 'clips', 'stills'], rounds: 1,
    },
  };
  const SEC_GROUP = { story: 'atl', producers: 'atl', director: 'atl', cast: 'atl', crew: 'btl', camera: 'btl', lighting: 'btl', sound: 'btl', art: 'btl', makeup: 'btl', locations: 'btl', transport: 'btl', catering: 'btl', post: 'post', postsound: 'post', insurance: 'other', marketing: 'other' };

  function builtinDocs(key, lang) {
    const T = BUILTIN[key];
    const tx = (k) => I18N.t(k);
    const elements = [];
    T.scenes.forEach(([head, act]) => { elements.push({ t: 'scene', x: head, id: id() }); const a = pick(act, lang); if (a) elements.push({ t: 'action', x: a }); });
    const budget = { contingency: 10, sections: Object.entries(T.budget).map(([k, lines]) => ({ id: id(), key: k, name: tx('sec_' + k), group: SEC_GROUP[k] || 'other', lines: lines.map((l) => ({ id: id(), desc: pick(l.desc, lang), qty: l.qty, unit: l.unit, rate: '', actual: '' })) })) };
    const contacts = { people: T.crew.map((r) => ({ id: id(), kind: 'crew', name: '', role: pick(R[r], lang), character: '', email: '', phone: '', rate: '', per: 'day', notes: '' })) };
    const schedule = { perDay: 5, days: Array.from({ length: T.days }, () => ({ id: id(), date: '', call: '07:00', items: [] })) };
    const post = { versions: [], notes: [], rounds: T.rounds || '', deliverables: T.post.map((k) => ({ id: id(), name: pick(D[k][0], lang), spec: pick(D[k][1], lang), due: '', done: false, notes: '' })) };
    const beats = { columns: T.beats.map((b, i) => ({ id: id(), title: pick(b, lang), color: COLORS[i % COLORS.length] })), cards: [] };
    return { script: { titlePage: { title: '', credit: '', author: '', source: '', draft: '', contact: '' }, elements, settings: { paper: 'a4', numbers: false, bold: true, breaks: true, marks: true }, revision: null }, budget, contacts, schedule, post, beats };
  }

  // Make a reusable template from an existing project (personal details are left out)
  async function fromProject(project, includeScenes) {
    const load = (k) => Store.loadDoc(project.id, k).then((r) => r && r.data).catch(() => null);
    const [script, budget, contacts, schedule, post, beats] = await Promise.all(['script', 'budget', 'contacts', 'schedule', 'post', 'beats'].map(load));
    const docs = {};
    if (budget && budget.sections) docs.budget = { contingency: budget.contingency, sections: budget.sections.map((s) => ({ ...s, id: id(), lines: (s.lines || []).filter((l) => !l.consumable).map((l) => ({ id: id(), desc: l.desc, qty: l.qty, unit: l.unit, rate: l.rate, actual: '' })) })) };
    if (contacts && contacts.people) docs.contacts = { people: contacts.people.filter((p) => p.kind !== 'cast' && p.kind !== 'extras' && (p.role || '').trim()).map((p) => ({ id: id(), kind: p.kind, name: '', role: p.role, character: '', email: '', phone: '', rate: p.rate || '', per: p.per || 'day', notes: '' })) };
    if (schedule && schedule.days) docs.schedule = { perDay: schedule.perDay || 5, days: schedule.days.map((d) => ({ id: id(), date: '', call: d.call || '07:00', items: (d.items || []).filter((i) => i.k === 'b').map((i) => ({ ...i, id: id() })) })) };
    if (post && post.deliverables) docs.post = { versions: [], notes: [], rounds: post.rounds || '', deliverables: post.deliverables.map((d) => ({ id: id(), name: d.name, spec: d.spec, due: '', done: false, notes: d.notes || '' })) };
    if (beats && beats.columns) docs.beats = { columns: beats.columns.map((c) => ({ ...c, fromScript: false })), cards: (beats.cards || []).map((c) => ({ ...c, id: id(), sceneId: '', status: 'idea' })), threads: beats.threads, story: beats.story ? { ...beats.story, logline: '' } : undefined };
    if (includeScenes && script && script.elements) {
      docs.script = { titlePage: { title: '', credit: '', author: '', source: '', draft: '', contact: '' }, settings: script.settings, revision: null, elements: script.elements.filter((e) => e.t === 'scene' && String(e.x || '').trim()).map((e) => ({ t: 'scene', x: e.x, id: id() })) };
      // Cards from the board point at the new scenes by position
    }
    return { id: id(), name: project.title, kind: project.kind, created: Date.now(), docs };
  }
  // Fresh copy of a saved template's docs (new ids so two projects never share them)
  const freshDocs = (tpl) => JSON.parse(JSON.stringify(tpl.docs || {}));

  window.ProjectTemplates = {
    builtin: () => Object.entries(BUILTIN).map(([k, v]) => ({ id: k, kind: v.kind, name: pick(v.name, I18N.lang), desc: pick(v.desc, I18N.lang), crew: v.crew.length, days: v.days })),
    builtinDocs, fromProject, freshDocs,
  };
})();
