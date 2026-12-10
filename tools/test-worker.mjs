// Tests the server against a local in-memory database. Run: node --experimental-sqlite tools/test-worker.mjs
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/worker.js';
import { md5, pfEncode } from '../src/payfast.js';
import { makeBucket } from './r2-mock.mjs';
const sql = new DatabaseSync(':memory:');
const stmt = (q) => { let args = []; const o = {
  bind: (...a) => { args = a; return o; },
  run: async () => { const r = sql.prepare(q).run(...args); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: Number(r.changes) } }; },
  first: async () => sql.prepare(q).get(...args) ?? null,
  all: async () => ({ results: sql.prepare(q).all(...args) }),
  _exec: () => /^\s*(SELECT|PRAGMA)/i.test(q) ? { results: sql.prepare(q).all(...args) } : (sql.prepare(q).run(...args), { results: [] }) }; return o; };
const DB = { prepare: stmt, batch: async (list) => list.map((s) => s._exec()) };
const FILES = makeBucket(), store = FILES.store; // in-memory R2 stand-in (tools/r2-mock.mjs)
const env = { DB, FILES, ASSETS: { fetch: async (req) => new Response('PAGE ' + new URL(req.url).pathname) } };
const call = (path, opts = {}, cookie) => worker.fetch(new Request('https://x.test' + path, {
  ...opts, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(opts.headers || {}) } }), env);
const post = (path, body, cookie) => call(path, { method: 'POST', body: JSON.stringify(body) }, cookie);
const ck = (r) => (r.headers.get('Set-Cookie') || '').split(';')[0];
let fails = 0; let A2; const t = (name, ok) => { console.log(ok ? 'PASS' : 'FAIL', name); if (!ok) fails++; };

t('static pages pass through', (await (await call('/')).text()) === 'PAGE /');
t('anon /api/me 401', (await call('/api/me')).status === 401);
t('anon projects 401', (await call('/api/projects')).status === 401);

t('weak password rejected', (await post('/api/register', { email: 'a@b.co', password: '123' })).status === 400);
t('bad email rejected', (await post('/api/register', { email: 'nope', password: '12345678' })).status === 400);
let r = await post('/api/register', { email: 'Ulrich@Fischbowl.co.za', name: 'Ulrich', password: 'correct-horse', lang: 'af' });
t('register ok', r.status === 200); const A = ck(r);
t('cookie HttpOnly + Secure', /HttpOnly/.test(r.headers.get('Set-Cookie')) && /Secure/.test(r.headers.get('Set-Cookie')));
t('duplicate email 409', (await post('/api/register', { email: 'ulrich@fischbowl.co.za', password: 'whatever12' })).status === 409);
const me = await (await call('/api/me', {}, A)).json();
t('me: name + lang', me.name === 'Ulrich' && me.lang === 'af');

t('wrong password 401', (await post('/api/login', { email: 'ulrich@fischbowl.co.za', password: 'nope' })).status === 401);
r = await post('/api/login', { email: 'ULRICH@fischbowl.co.za', password: 'correct-horse' }); t('login ok (any case)', r.status === 200);
for (let i = 0; i < 10; i++) await post('/api/login', { email: 'brute@x.co', password: 'bad' + i });
t('brute force locked', (await post('/api/login', { email: 'brute@x.co', password: 'x' })).status === 429);
t('cross-site POST rejected', (await call('/api/projects', { method: 'POST', body: '{"title":"x"}', headers: { Origin: 'https://evil.test' } }, A)).status === 403);

// Projects
t('project needs a title', (await post('/api/projects', { title: '  ' }, A)).status === 400);
r = await post('/api/projects', { title: 'Welkom Terug Oom Paul', kind: 'episode', logline: 'Paul Kruger returns.' }, A);
const P = (await r.json()).project; t('create project', r.status === 200 && P.id && P.kind === 'episode');
r = await post('/api/projects', { title: 'Other', kind: 'nonsense' }, A); const P2 = (await r.json()).project;
t('unknown kind falls back to feature', P2.kind === 'feature');
t('list projects', (await (await call('/api/projects', {}, A)).json()).projects.length === 2);
r = await post('/api/projects/' + P.id, { title: 'Welkom Terug, Oom Paul' }, A);
t('rename project', (await r.json()).project.title === 'Welkom Terug, Oom Paul');

// Another user can't see or touch them
r = await post('/api/register', { email: 'b@b.co', password: 'password-b' }); const B = ck(r);
t('B sees no projects', (await (await call('/api/projects', {}, B)).json()).projects.length === 0);
t('B cannot read A project', (await call('/api/projects/' + P.id, {}, B)).status === 404);
t('B cannot read A script', (await call(`/api/projects/${P.id}/docs/script`, {}, B)).status === 404);
t('B cannot write A script', (await post(`/api/projects/${P.id}/docs/script`, { data: { hacked: 1 }, version: 0 }, B)).status === 404);
t('B cannot delete A project', (await post(`/api/projects/${P.id}/delete`, {}, B)).status === 404);

// Documents with version checks
const D = `/api/projects/${P.id}/docs/script`;
let d = await (await call(D, {}, A)).json(); t('empty doc', d.data === null && d.version === 0);
r = await post(D, { data: { elements: [{ t: 'scene', x: 'BINNE. KOMBUIS - NAG' }] }, version: 0, meta: { pages: 1.5, scenes: 1 } }, A);
t('first save -> v1', (await r.json()).version === 1);
r = await post(D, { data: { elements: [] }, version: 1 }, A); t('second save -> v2', (await r.json()).version === 2);
r = await post(D, { data: { elements: ['stale'] }, version: 1 }, A); t('stale save refused (409)', r.status === 409);
const c = await r.json(); t('conflict returns newest copy', c.version === 2 && Array.isArray(c.data.elements));
r = await post(D, { data: { elements: ['forced'] }, version: 1, force: true }, A); t('forced save allowed', (await r.json()).version === 3);
d = await (await call(D, {}, A)).json(); t('read back', d.version === 3 && d.data.elements[0] === 'forced');
const card = (await (await call('/api/projects/' + P.id, {}, A)).json()).project;
t('script stats on project card', card.pages === 1.5 && card.scenes === 1);
t('unknown doc kind 404', (await call(`/api/projects/${P.id}/docs/hackme`, {}, A)).status === 404);
t('huge doc refused', (await post(D, { data: 'x'.repeat(2_100_000), version: 3 }, A)).status === 413);

// Images
const img = (path, type, bytes, cookie) => call(path, { method: 'POST', body: bytes, headers: { 'Content-Type': type } }, cookie);
const F = `/api/projects/${P.id}/files`;
r = await img(F, 'image/jpeg', new Uint8Array([255, 216, 255, 1, 2, 3]), A);
const name = (await r.json()).name; t('upload image', r.status === 200 && /^[a-f0-9]+\.jpg$/.test(name));
t('non-image refused', (await img(F, 'text/html', new Uint8Array([60, 104]), A)).status === 415);
t('huge image refused', (await img(F, 'image/png', new Uint8Array(5_100_000), A)).status === 413);
r = await call(`${F}/${name}`, {}, A); t('view own image', r.status === 200 && r.headers.get('Content-Type') === 'image/jpeg' && (await r.arrayBuffer()).byteLength === 6);
t('B cannot view A image', (await call(`${F}/${name}`, {}, B)).status === 404);
t('B cannot upload to A project', (await img(F, 'image/jpeg', new Uint8Array([1]), B)).status === 404);
t('anon cannot view image', (await call(`${F}/${name}`)).status === 401);
t('path tricks refused', (await call(`${F}/..%2F..%2Fsecret.jpg`, {}, A)).status === 404);
await img(F, 'image/png', new Uint8Array([1, 2]), A);
t('two images stored', [...store.keys()].filter((k) => k.startsWith(`p${P.id}/`)).length === 2);
t('delete image', (await post(`${F}/${name}/delete`, {}, A)).status === 200 && (await call(`${F}/${name}`, {}, A)).status === 404);

// Export, delete, logout
const ex = await (await call('/api/export', {}, A)).json();
t('export includes docs', ex.projects.some((p) => p.docs.script));
t('delete project', (await post(`/api/projects/${P.id}/delete`, {}, A)).status === 200);
t('deleted doc gone', (await call(D, {}, A)).status === 404);
t('project images removed with project', [...store.keys()].filter((k) => k.startsWith(`p${P.id}/`)).length === 0);
await post('/api/logout', {}, A);
t('session dead after logout', (await call('/api/me', {}, A)).status === 401);
t('other user still signed in', (await call('/api/me', {}, B)).status === 200);

// Per-user planner document
const PL = '/api/me/docs/planner';
t('planner empty', (await (await call(PL, {}, B)).json()).version === 0);
r = await post(PL, { data: { bookings: [{ person: 'Ulrich' }] }, version: 0 }, B); t('planner save', (await r.json()).version === 1);
t('planner stale save refused', (await post(PL, { data: {}, version: 0 }, B)).status === 409);
t('unknown user doc 404', (await call('/api/me/docs/secrets', {}, B)).status === 404);
t('anon planner 401', (await call(PL)).status === 401);

// Crew planner aggregate only shows own projects
r = await post('/api/projects', { title: 'Planner film' }, B); const PP = (await r.json()).project;
await post(`/api/projects/${PP.id}/docs/schedule`, { data: { days: [{ id: 'd1', date: '2027-01-10', items: [] }] }, version: 0 }, B);
let pl = await (await call('/api/planner', {}, B)).json();
t('planner lists projects with docs', pl.projects.length === 1 && pl.projects[0].docs.schedule.days[0].date === '2027-01-10');

// Email: not set up -> 503; set up -> only project contacts, escaped, rate limited
const EM = `/api/projects/${PP.id}/email`;
t('email unavailable without setup', (await post(EM, { to: ['c1'] }, B)).status === 503);
env.MAIL_FROM = 'Draaiboek <callsheets@fischbowlpro.com>'; env.RESEND_API_KEY = 'test-key';
const sentMail = []; const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => { sentMail.push({ url, body: JSON.parse(opts.body), auth: opts.headers.Authorization }); return new Response('{}', { status: 200 }); };
await post(`/api/projects/${PP.id}/docs/contacts`, { data: { people: [{ id: 'c1', name: 'Jan', email: 'jan@example.com' }, { id: 'c2', name: 'No mail' }, { id: 'c3', name: 'Marie', email: 'marie@example.com' }] }, version: 0 }, B);
t('email needs recipients', (await post(EM, { to: ['c2'] }, B)).status === 400);
r = await post(EM, { to: ['c1', 'c3', 'stranger@evil.com'], subject: 'Call sheet Day 1', message: '<script>x</script> See you!', sheet: { title: '<b>Film</b>', blocks: [{ heading: 'Scenes', rows: [['#', 'Set'], ['1', '<img src=x onerror=alert(1)>']] }] } }, B);
const res = await r.json();
t('email sent to the two contacts only', r.status === 200 && res.sent === 2 && sentMail.length === 2 && sentMail.every((x) => ['jan@example.com', 'marie@example.com'].includes(x.body.to[0])));
t('email uses Resend with key + reply-to', sentMail[0].url === 'https://api.resend.com/emails' && sentMail[0].auth === 'Bearer test-key' && sentMail[0].body.reply_to === 'b@b.co');
t('email content escaped', !sentMail[0].body.html.includes('<script>') && !sentMail[0].body.html.includes('<img') && sentMail[0].body.html.includes('&lt;img'));
t('other user cannot email from this project', (await post(EM, { to: ['c1'] }, A2 = (await (async () => { const rr = await post('/api/register', { email: 'z@z.co', password: 'password-z' }); return ck(rr); })()))).status === 404);
for (let i = 0; i < 74; i++) await post(EM, { to: ['c1', 'c3'] }, B);
t('daily email limit', (await post(EM, { to: ['c1', 'c3'] }, B)).status === 429);
globalThis.fetch = realFetch; delete env.RESEND_API_KEY; delete env.MAIL_FROM;

// ---- Phase 5: plans, team sharing, comments, PayFast ----
r = await post('/api/register', { email: 'owner@fischbowl.co.za', name: 'Owner', password: 'password-o' }); const O = ck(r);
let meO = await (await call('/api/me', {}, O)).json();
t('new user starts a 14-day Pro trial, still capped at 3 projects', meO.plan === 'trial' && meO.trial_days_left === 14 && meO.limits.projects === 3 && meO.payments === false);
sql.prepare("UPDATE users SET trial_ends = ? WHERE email = 'owner@fischbowl.co.za'").run(Date.now() - 1000);
meO = await (await call('/api/me', {}, O)).json();
t('after the trial the plan is free', meO.plan === 'free' && meO.trial_days_left === 0);
for (let i = 1; i <= 3; i++) await post('/api/projects', { title: 'Free ' + i }, O);
t('4th project needs Pro (402)', (await post('/api/projects', { title: 'Free 4' }, O)).status === 402);
const OP = (await (await call('/api/projects', {}, O)).json()).projects[0];
t('sharing needs Pro', (await post(`/api/projects/${OP.id}/members`, { email: 'friend@x.co', role: 'editor' }, O)).status === 402);
env.OWNER_EMAIL = 'owner@fischbowl.co.za';
meO = await (await call('/api/me', {}, O)).json();
t('OWNER_EMAIL is always top plan', meO.plan === 'broadcaster' && meO.limits.projects === null && meO.features.studio === true);
t('owner can now make more projects', (await post('/api/projects', { title: 'Free 4' }, O)).status === 200);
// Personal preferences (keyboard shortcuts) per account
r = await post('/api/me/docs/prefs', { data: { hotkeys: { undo: ['Alt+U'] } }, version: 0 }, B);
t('save prefs', r.status === 200);
t('prefs come back for the same user only', (await (await call('/api/me/docs/prefs', {}, B)).json()).data.hotkeys.undo[0] === 'Alt+U' && (await (await call('/api/me/docs/prefs', {}, O)).json()).data === null);
// Post-production doc in a project (shows in /api/planner for Overview), expenses + project templates as user docs
r = await post(`/api/projects/${PP.id}/docs/post`, { data: { versions: [{ id: 'v1', name: 'V1', status: 'sent' }], notes: [], deliverables: [{ id: 'd1', name: 'Web master', due: '2030-01-05', done: false }] }, version: 0 }, B);
t('save post-production doc', r.status === 200);
pl = await (await call('/api/planner', {}, B)).json();
t('planner includes post deliverables', pl.projects.some((p) => p.docs && p.docs.post && p.docs.post.deliverables[0].name === 'Web master'));
r = await post('/api/me/docs/expenses', { data: { expenses: [{ id: 'e1', desc: 'Fuel', amount: 115, vat: true, target: 'p:' + PP.id }] }, version: 0 }, B);
t('save expenses doc', r.status === 200);
t('expenses private to the owner', (await (await call('/api/me/docs/expenses', {}, O)).json()).data === null);
r = await post('/api/me/docs/ptemplates', { data: { templates: [{ id: 'tp1', name: 'My corporate', docs: { budget: { sections: [] } } }] }, version: 0 }, B);
t('save project templates doc', r.status === 200 && (await (await call('/api/me/docs/ptemplates', {}, B)).json()).data.templates[0].name === 'My corporate');
// Admin page (owner only)
t('/api/me says admin for the owner only', meO.admin === true && meO.stage === 'live' && (await (await call('/api/me', {}, B)).json()).admin === false);
t('non-admin gets 404 on admin API', (await call('/api/admin/overview', {}, B)).status === 404 && (await call('/api/admin/users', {}, B)).status === 404);
t('anon gets 401 on admin API', (await call('/api/admin/users')).status === 401);
let ov = await (await call('/api/admin/overview', {}, O)).json();
t('admin overview counts + setup check', ov.users >= 4 && ov.config.owner === true && ov.config.payments === false && ov.config.schema && typeof ov.trials === 'number');
let au = (await (await call('/api/admin/users?q=z%40z', {}, O)).json()).users;
t('admin user search', au.length === 1 && au[0].email === 'z@z.co' && au[0].plan === 'free' && au[0].subscribed === false);
const Z = au[0].id;
t('give Pro', (await post('/api/admin/users/' + Z, { action: 'grant_pro' }, O)).status === 200);
let meZ = await (await call('/api/me', {}, A2)).json();
t('gifted user is Studio (gift)', meZ.plan === 'studio' && meZ.plan_period === 'gift' && meZ.limits.projects === null);
t('admin can switch a gift to Solo', (await post('/api/admin/users/' + Z, { action: 'grant', plan: 'solo' }, O)).status === 200 && (await (await call('/api/me', {}, A2)).json()).plan === 'solo');
t('admin gift needs a real plan', (await post('/api/admin/users/' + Z, { action: 'grant', plan: 'gold' }, O)).status === 400);
t('remove gift', (await post('/api/admin/users/' + Z, { action: 'remove_pro' }, O)).status === 200 && !(await (await call('/api/me', {}, A2)).json()).paid);
sql.prepare("UPDATE users SET plan = 'pro', plan_period = 'monthly', pf_token = 'tok' WHERE id = ?").run(Z);
t('cannot remove Pro from a paying subscriber', (await (await post('/api/admin/users/' + Z, { action: 'remove_pro' }, O)).json()).error === 'has_subscription');
sql.prepare("UPDATE users SET plan = 'free', plan_period = NULL, pf_token = NULL, trial_ends = ? WHERE id = ?").run(Date.now() - 1000, Z);
t('extend trial', (await post('/api/admin/users/' + Z, { action: 'extend_trial', days: 10 }, O)).status === 200 && (await (await call('/api/me', {}, A2)).json()).trial_days_left === 10);
t('bad trial days refused', (await post('/api/admin/users/' + Z, { action: 'extend_trial', days: 999 }, O)).status === 400);
t('end trial', (await post('/api/admin/users/' + Z, { action: 'end_trial' }, O)).status === 200 && (await (await call('/api/me', {}, A2)).json()).plan === 'free');
t('non-admin cannot change plans', (await post('/api/admin/users/' + Z, { action: 'grant_pro' }, B)).status === 404);
env.ADMIN_EMAILS = 'b@b.co, someone@else.co';
t('ADMIN_EMAILS adds admins', (await call('/api/admin/overview', {}, B)).status === 200);
delete env.ADMIN_EMAILS;
env.STAGE = 'dev';
r = await call('/', {});
t('test site: noindex header + stage', r.headers.get('X-Robots-Tag') === 'noindex, nofollow' && (await (await call('/api/me', {}, O)).json()).stage === 'dev');
delete env.STAGE;
t('live site: no noindex header', !(await call('/')).headers.get('X-Robots-Tag'));
t('invite editor (not registered yet)', (await post(`/api/projects/${OP.id}/members`, { email: 'Friend@X.co', role: 'editor' }, O)).status === 200);
t('invite viewer', (await post(`/api/projects/${OP.id}/members`, { email: 'viewer@x.co', role: 'viewer' }, O)).status === 200);
t('cannot invite yourself', (await post(`/api/projects/${OP.id}/members`, { email: 'owner@fischbowl.co.za' }, O)).status === 400);
let mem = await (await call(`/api/projects/${OP.id}/members`, {}, O)).json();
t('members listed, not joined yet', mem.members.length === 2 && mem.members.every((x) => !x.joined));
r = await post('/api/register', { email: 'friend@x.co', name: 'Friend', password: 'password-f' }); const FR = ck(r);
r = await post('/api/register', { email: 'viewer@x.co', name: 'Viewer', password: 'password-v' }); const V = ck(r);
let fl = (await (await call('/api/projects', {}, FR)).json()).projects;
t('invited editor sees the shared project after signing up', fl.length === 1 && fl[0].id === OP.id && fl[0].role === 'editor' && fl[0].owner_name === 'Owner');
const OD = `/api/projects/${OP.id}/docs/script`;
t('editor can save the script', (await post(OD, { data: { elements: [{ t: 'scene', x: 'INT. X', id: 's1' }] }, version: 0 }, FR)).status === 200);
t('viewer can read the script', (await (await call(OD, {}, V)).json()).version === 1);
t('viewer cannot save (403)', (await post(OD, { data: {}, version: 1 }, V)).status === 403);
t('viewer cannot upload images', (await img(`/api/projects/${OP.id}/files`, 'image/jpeg', new Uint8Array([1]), V)).status === 403);
t('editor cannot delete the project', (await post(`/api/projects/${OP.id}/delete`, {}, FR)).status === 403);
t('editor cannot invite people', (await post(`/api/projects/${OP.id}/members`, { email: 'z@x.co' }, FR)).status === 403);
t('outsider still has no access', (await call(OD, {}, A2)).status === 404);
// Comments
r = await post(`/api/projects/${OP.id}/comments`, { scene: 's1', text: 'Can we shoot this at night?' }, V);
const cm = (await r.json()).comment; t('viewer can comment', r.status === 200 && cm.author === 'Viewer');
t('empty comment refused', (await post(`/api/projects/${OP.id}/comments`, { text: '  ' }, FR)).status === 400);
t('editor resolves a comment', (await post(`/api/projects/${OP.id}/comments/${cm.id}/resolve`, { resolved: true }, FR)).status === 200);
let cl = (await (await call(`/api/projects/${OP.id}/comments`, {}, O)).json()).comments;
t('comments listed with resolved flag', cl.length === 1 && cl[0].resolved === true && cl[0].mine === false);
t('editor cannot delete someone else\'s comment', (await post(`/api/projects/${OP.id}/comments/${cm.id}/delete`, {}, FR)).status === 403);
t('outsider cannot comment', (await post(`/api/projects/${OP.id}/comments`, { text: 'hi' }, A2)).status === 404);
// Leave / remove
t('viewer can leave', (await post(`/api/projects/${OP.id}/members/remove`, { email: 'viewer@x.co' }, V)).status === 200);
t('after leaving no access', (await call(OD, {}, V)).status === 404);
t('editor cannot remove others', (await post(`/api/projects/${OP.id}/members/remove`, { email: 'someone@x.co' }, FR)).status === 403);
// Planner sharing (owner is Pro through OWNER_EMAIL here)
const snap = { at: 1, rows: [{ name: 'Friend', role: 'Editor', bars: [{ label: 'Pa Vir Kersfees', sub: 'Editing', start: '2027-01-04', end: '2027-01-06', hours: 4 }] }] };
r = await post('/api/me/docs/planner', { data: { bookings: [], jobs: [{ id: 'j1', name: 'Secret client job' }], team: [{ id: 't1', name: 'Friend', email: 'FRIEND@x.co', share: true }, { id: 't2', name: 'Noshare', email: 'viewer@x.co', share: false }], snapshot: snap }, version: 0 }, O);
t('owner saves planner with team', r.status === 200);
let sh = (await (await call('/api/planner/shared', {}, FR)).json()).planners;
t('team member sees the shared planner', sh.length === 1 && sh[0].name === 'Owner');
const spl = await (await call(`/api/planner/shared/${sh[0].owner}`, {}, FR)).json();
t('shared planner returns only the snapshot', spl.snapshot.rows[0].bars[0].hours === 4 && spl.jobs === undefined && JSON.stringify(spl).indexOf('Secret client job') === -1);
t('unshared person sees nothing', (await (await call('/api/planner/shared', {}, V)).json()).planners.length === 0 && (await call(`/api/planner/shared/${sh[0].owner}`, {}, V)).status === 404);
await post('/api/me/docs/planner', { data: { team: [], snapshot: snap }, version: 1 }, O);
t('removing share revokes access', (await call(`/api/planner/shared/${sh[0].owner}`, {}, FR)).status === 404);
sql.prepare("UPDATE users SET trial_ends = ? WHERE email = 'friend@x.co'").run(Date.now() - 1000);
r = await post('/api/me/docs/planner', { data: { team: [{ name: 'Owner', email: 'owner@fischbowl.co.za', share: true }] }, version: 0 }, FR);
t('free plan: planner is look only (upgrade needed)', r.status === 402 && (await (await call('/api/me/docs/planner', {}, FR)).json()).locked === true && (await (await call('/api/planner/shared', {}, O)).json()).planners.length === 0);

// Contracts sent for signing (O is Pro via OWNER_EMAIL here)
{
  const pngSig = 'data:image/png;base64,' + Buffer.from('fake-png').toString('base64');
  let sr = await post('/api/contracts/sign', { ref: 'c1', title: 'Crew deal memo', body: 'Clause 1. Be on time.', name: 'Elmarie', email: 'e@b.co', company: 'Fischbowl', lang: 'af' }, O);
  const sj = await sr.json();
  t('contract sign request made', sr.status === 200 && /^[a-f0-9]{32}$/.test(sj.token) && sj.link.endsWith('/sign.html?t=' + sj.token));
  t('free user cannot send for signing', (await post('/api/contracts/sign', { ref: 'x', title: 'T', body: 'B' }, A2)).status === 402);
  let pub = await (await call('/api/sign/' + sj.token)).json();
  t('signer sees the frozen text', pub.status === 'pending' && pub.body === 'Clause 1. Be on time.' && pub.company === 'Fischbowl' && pub.lang === 'af');
  t('viewing is noted', !!sql.prepare('SELECT viewed_at FROM signatures WHERE token = ?').get(sj.token).viewed_at);
  t('signing needs consent', (await post('/api/sign/' + sj.token, { name: 'Elmarie', signature: pngSig, agree: true }, '')).status === 400);
  t('signing needs a real signature image', (await post('/api/sign/' + sj.token, { name: 'Elmarie', signature: 'javascript:alert(1)', agree: true, consent: true }, '')).status === 400);
  sr = await post('/api/sign/' + sj.token, { name: 'Elmarie Botha', signature: pngSig, agree: true, consent: true }, '');
  const sd = await sr.json();
  t('contract signed', sr.status === 200 && sd.status === 'signed' && /^[a-f0-9]{64}$/.test(sd.body_hash));
  t('cannot sign twice', (await post('/api/sign/' + sj.token, { name: 'X', signature: pngSig, agree: true, consent: true }, '')).status === 409);
  const list = (await (await call('/api/contracts/sign', {}, O)).json()).requests;
  t('owner sees signed status', list.some((x) => x.token === sj.token && x.status === 'signed' && x.signed_name === 'Elmarie Botha' && !('signature' in x)));
  const det = (await (await call('/api/contracts/sign/' + sj.token, {}, O)).json()).request;
  t('owner gets the signed copy', det.signature === pngSig && det.body_hash === sd.body_hash);
  t('others cannot read it', (await call('/api/contracts/sign/' + sj.token, {}, A2)).status === 404);
  const s2 = (await (await post('/api/contracts/sign', { ref: 'c2', title: 'Release', body: 'Text' }, O)).json()).token;
  const s3 = (await (await post('/api/contracts/sign', { ref: 'c2', title: 'Release v2', body: 'Text 2' }, O)).json()).token;
  t('resending replaces the open link', (await call('/api/sign/' + s2)).status === 404 && (await call('/api/sign/' + s3)).status === 200);
  t('cancel a request', (await post('/api/contracts/sign/' + s3 + '/cancel', {}, O)).status === 200 && (await call('/api/sign/' + s3)).status === 404);
}

// Pencil -> confirm requests and calendar feeds (O is Pro via OWNER_EMAIL here)
r = await post('/api/planner/requests', { ref: 'b1', name: 'Lerato', email: 'lerato@x.co', info: { label: 'Pa Vir Kersfees', sub: 'Editing', start: '2027-01-04', end: '2027-01-06', hours: 4 } }, O);
const rq = await r.json(); t('create booking request', r.status === 200 && /^[a-f0-9]{32}$/.test(rq.token) && rq.url.endsWith('/confirm.html?t=' + rq.token) && rq.emailed === false);
r = await post('/api/planner/requests', { ref: 'b1', name: 'Lerato', email: 'lerato@x.co', info: { label: 'Pa Vir Kersfees', start: '2027-01-05', end: '2027-01-06' } }, O);
t('open request for the same booking is re-used', (await r.json()).token === rq.token);
let pub = await (await call('/api/confirm/' + rq.token)).json();
t('crew can open the request without logging in', pub.status === 'pending' && pub.info.start === '2027-01-05' && pub.owner === 'Owner');
t('bad answer refused', (await call('/api/confirm/' + rq.token, { method: 'POST', body: JSON.stringify({ answer: 'maybe' }), headers: { 'Content-Type': 'application/json' } })).status === 400);
r = await call('/api/confirm/' + rq.token, { method: 'POST', body: JSON.stringify({ answer: 'yes', note: 'See you then!' }), headers: { 'Content-Type': 'application/json' } });
t('crew confirms', r.status === 200 && (await r.json()).status === 'confirmed');
let rl = (await (await call('/api/planner/requests', {}, O)).json()).requests;
t('owner sees the answer', rl[0].status === 'confirmed' && rl[0].note === 'See you then!');
t('unknown token 404', (await call('/api/confirm/' + 'f'.repeat(32))).status === 404);
t('other users do not see my requests', (await (await call('/api/planner/requests', {}, V)).json()).requests.length === 0);
const calTok = 'a'.repeat(32);
await post('/api/me/docs/planner', { data: { team: [{ id: 't1', name: 'Lerato M', email: 'Lerato@x.co', calToken: calTok }],
  snapshot: { rows: [{ key: 'lerato@x.co', name: 'Lerato M', bars: [
    { ref: 'b1', start: '2027-01-05', end: '2027-01-06', label: 'Pa Vir Kersfees', sub: 'Editing, colour', hours: 4, status: 'pencil' },
    { ref: 'b2', start: '2027-01-08', end: '2027-01-08', label: 'Corporate', status: 'pencil' },
    { ref: 'b3', start: '2027-01-09', end: '2027-01-09', label: 'Dropped', status: 'declined' }] }] } }, version: 0, force: true }, O);
r = await call('/api/cal/' + calTok + '.ics');
const ics = await r.text();
t('calendar feed served as .ics', r.status === 200 && r.headers.get('Content-Type').startsWith('text/calendar') && ics.startsWith('BEGIN:VCALENDAR'));
t('calendar: confirmed answer shows as confirmed', /SUMMARY:Pa Vir Kersfees · Editing\\, colour/.test(ics) && ics.includes('DTSTART;VALUE=DATE:20270105') && ics.includes('DTEND;VALUE=DATE:20270107'));
t('calendar: pencilled booking marked, declined left out', ics.includes('SUMMARY:(Pencil) Corporate') && ics.includes('STATUS:TENTATIVE') && !ics.includes('Dropped'));
t('calendar: unknown link 404', (await call('/api/cal/' + 'b'.repeat(32) + '.ics')).status === 404);
r = await call('/api/cal/' + calTok + '.json');
{ const js = await r.json(); t('my schedule json: own upcoming bookings only', r.status === 200 && typeof js.name === 'string' && Array.isArray(js.bars) && js.bars.length === 2 && js.bars[0].status === 'confirmed' && js.bars[1].status === 'pencil' && js.name === 'Lerato M' && js.owner); }
t('my schedule json: unknown link 404', (await call('/api/cal/' + 'b'.repeat(32) + '.json')).status === 404);
let shp = await (await call('/api/planner/shared', {}, FR)).json();
// Trial users can share (Pro features) but can't go past 3 projects
r = await post('/api/register', { email: 'trial@x.co', name: 'Trial', password: 'password-t' }); const TR = ck(r);
for (let i = 1; i <= 3; i++) await post('/api/projects', { title: 'Trial ' + i }, TR);
t('trial: 4th project still needs Pro', (await post('/api/projects', { title: 'Trial 4' }, TR)).status === 402);
const TP = (await (await call('/api/projects', {}, TR)).json()).projects[0];
t('trial: can share a project', (await post(`/api/projects/${TP.id}/members`, { email: 'viewer@x.co', role: 'viewer' }, TR)).status === 200);
await post('/api/me/docs/planner', { data: { team: [{ name: 'V', email: 'viewer@x.co', share: true }] }, version: 0 }, TR);
let vs = (await (await call('/api/planner/shared', {}, V)).json()).planners;
t('trial: can share the planner', vs.length === 1);
sql.prepare("UPDATE users SET trial_ends = ? WHERE email = 'trial@x.co'").run(Date.now() - 1000);
t('trial over: invites need Pro again', (await post(`/api/projects/${TP.id}/members`, { email: 'z2@x.co' }, TR)).status === 402);
t('trial over: shared planner stops', (await call(`/api/planner/shared/${vs[0].owner}`, {}, V)).status === 404);
t('trial over: existing team keeps project access', (await call(`/api/projects/${TP.id}/docs/script`, {}, V)).status === 200);

const lpr = await call('/api/prices');
const prj = await lpr.json();
t('public prices for the homepage (no sign-in)', lpr.status === 200 && prj.prices.studio.zar.monthly === 549 && prj.prices.solo.usd.monthly === 12);
// PayFast
t('checkout unavailable without keys', (await post('/api/billing/checkout', { plan: 'monthly' }, FR)).status === 503);
Object.assign(env, { PAYFAST_MERCHANT_ID: '10000100', PAYFAST_MERCHANT_KEY: '46f0cd694581a', PAYFAST_PASSPHRASE: 'jt7NOE43FZPn', PAYFAST_MODE: 'sandbox' });
r = await post('/api/billing/checkout', { plan: 'studio', period: 'monthly', cur: 'zar', seats: 2 }, FR); const co = await r.json();
t('checkout: Studio + 2 logins in rand', r.status === 200 && co.action.includes('sandbox.payfast.co.za') && co.fields.signature && co.fields.recurring_amount === '707.00' && co.fields.amount === '707.00' && co.fields.item_name.includes('+2 logins'));
const cu = await (await post('/api/billing/checkout', { plan: 'solo', period: 'annual', cur: 'usd' }, FR)).json();
t('checkout: dollar price charged as fixed rand amount', cu.fields.recurring_amount === '1990.00' && cu.fields.frequency === '6');
t('bad plan refused', (await post('/api/billing/checkout', { plan: 'gold' }, FR)).status === 400);
const itn = (fields) => { const pairs = Object.entries(fields); const str = pairs.map(([k, v]) => `${k}=${pfEncode(v)}`).join('&'); return str + '&signature=' + md5(str + '&passphrase=' + pfEncode(env.PAYFAST_PASSPHRASE)); };
const realF = globalThis.fetch; globalThis.fetch = async () => new Response('VALID');
const itnCall = (bodyText) => worker.fetch(new Request('https://x.test/api/payfast-itn', { method: 'POST', body: bodyText, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }), env);
t('forged ITN refused', (await itnCall('m_payment_id=' + co.fields.m_payment_id + '&payment_status=COMPLETE&signature=bad')).status === 400);
t('wrong amount refused', (await itnCall(itn({ m_payment_id: co.fields.m_payment_id, payment_status: 'COMPLETE', amount_gross: '0.00', merchant_id: '10000100', token: 'tok1' }))).status === 400);
r = await itnCall(itn({ m_payment_id: co.fields.m_payment_id, payment_status: 'COMPLETE', amount_gross: '707.00', merchant_id: '10000100', token: 'tok1' }));
let meFR = await (await call('/api/me', {}, FR)).json();
t('valid ITN activates Studio with 2 extra logins', r.status === 200 && meFR.plan === 'studio' && meFR.seats === 2 && meFR.features.team === 5);
t('free plan lock lifted after paying', (await post('/api/me/docs/planner', { data: { team: [] }, version: 0 }, FR)).status === 200);
t('same plan twice refused', (await post('/api/billing/checkout', { plan: 'studio', period: 'monthly', cur: 'zar', seats: 2 }, FR)).status === 400);
// Switching to Solo: the new subscription replaces the old one (the old token is cancelled with PayFast)
let cancelled = [];
globalThis.fetch = async (u2) => { if (String(u2).includes('/subscriptions/')) cancelled.push(String(u2)); return new Response('VALID'); };
const co2 = await (await post('/api/billing/checkout', { plan: 'solo', period: 'monthly', cur: 'zar' }, FR)).json();
r = await itnCall(itn({ m_payment_id: co2.fields.m_payment_id, payment_status: 'COMPLETE', amount_gross: '149.00', merchant_id: '10000100', token: 'tok2' }));
meFR = await (await call('/api/me', {}, FR)).json();
t('plan change: now Solo, old subscription cancelled', meFR.plan === 'solo' && meFR.seats === 0 && cancelled.some((x) => x.includes('tok1')));
r = await itnCall(itn({ m_payment_id: co.fields.m_payment_id, payment_status: 'CANCELLED', amount_gross: '0.00', merchant_id: '10000100', token: 'tok1' }));
t('old subscription cancel notice does not downgrade', (await (await call('/api/me', {}, FR)).json()).plan === 'solo');
t('Solo: no team logins', (await post('/api/team', { email: 'x1@x.co', role: 'producer' }, FR)).status === 402);
t('Solo: 5 e-signatures a month', await (async () => { let last; for (let i = 0; i < 6; i++) last = await post('/api/contracts/sign', { ref: 'c' + i, title: 'Crew', body: 'Agree.', name: 'A' }, FR); return last.status === 402 && (await last.json()).error === 'sign_limit'; })());
t('Solo: pipeline look only', (await post('/api/me/docs/pipeline', { data: { deals: [] }, version: 0 }, FR)).status === 402);
globalThis.fetch = async () => new Response('', { status: 200 });
t('cancel subscription', (await post('/api/billing/cancel', {}, FR)).status === 200 && (await (await call('/api/me', {}, FR)).json()).paid === false);
// Team cap: trial = 3 logins; a fourth person waits

globalThis.fetch = realF;
['PAYFAST_MERCHANT_ID', 'PAYFAST_MERCHANT_KEY', 'PAYFAST_PASSPHRASE', 'PAYFAST_MODE', 'OWNER_EMAIL'].forEach((k) => delete env[k]);
t('project delete removes members + comments', (await post(`/api/projects/${OP.id}/delete`, {}, O)).status === 200 && !sql.prepare('SELECT 1 FROM members WHERE project_id = ?').get(OP.id) && !sql.prepare('SELECT 1 FROM comments WHERE project_id = ?').get(OP.id));

// ---- Company team logins + activity feed ----
sql.prepare('DELETE FROM attempts').run(); // sign-up limit per address would block the extra test accounts
const reg = async (email, name) => ck(await post('/api/register', { email, name, password: 'team-pass-1' }));
const TO = await reg('boss@studio.co', 'Boss'), CO = await reg('coord@studio.co', 'Coco'), BK = await reg('books@studio.co', 'Bea'), XX = await reg('stranger@x.co', 'Xavier');
const TOid = sql.prepare("SELECT id FROM users WHERE email = 'boss@studio.co'").get().id;
const wcall = (path, cookie) => call(path, { headers: { 'X-Workspace': String(TOid) } }, cookie);
const wpost = (path, body, cookie) => call(path, { method: 'POST', body: JSON.stringify(body), headers: { 'X-Workspace': String(TOid) } }, cookie);
await post('/api/me/docs/company', { data: { profile: { name: 'Studio Films' } }, version: 0 }, TO);
await post('/api/me/docs/planner', { data: { team: [], bookings: [] }, version: 0 }, TO);
await post('/api/me/docs/books', { data: { invoices: [] }, version: 0 }, TO);
r = await post('/api/projects', { title: 'Studio ad' }, TO); const SP = (await r.json()).project;
t('team: bad email refused', (await post('/api/team', { email: 'nope', role: 'producer' }, TO)).status === 400);
t('team: add coordinator', (await post('/api/team', { email: 'COORD@studio.co', role: 'coordinator', name: 'Coco' }, TO)).status === 200);
t('team: add bookkeeper', (await post('/api/team', { email: 'books@studio.co', role: 'bookkeeper' }, TO)).status === 200);
t('team: third login fits the trial', (await post('/api/team', { email: 'third@studio.co', role: 'producer' }, TO)).status === 200);
t('team: fourth login over the limit', (await post('/api/team', { email: 'fourth@studio.co', role: 'producer' }, TO)).status === 402);
await post('/api/team/remove', { email: 'third@studio.co' }, TO);
let tl = await (await call('/api/team', {}, TO)).json();
t('team: list shows both, joined', tl.members.length === 2 && tl.members.every((m) => m.joined) && tl.allowed === true);
let cme = await (await call('/api/me', {}, CO)).json();
t('team: workspace listed with company name + role', cme.workspaces.length === 1 && cme.workspaces[0].name === 'Studio Films' && cme.workspaces[0].role === 'coordinator' && cme.workspaces[0].owner === TOid);
t('team: stranger with header refused', (await wcall('/api/projects', XX)).status === 403);
t('team: stranger cannot read owner docs', (await wcall('/api/me/docs/planner', XX)).status === 403);
t('team: coordinator sees owner projects', (await (await wcall('/api/projects', CO)).json()).projects.some((p) => p.id === SP.id && p.role === 'editor'));
t('team: coordinator without header sees only own', (await (await call('/api/projects', {}, CO)).json()).projects.length === 0);
t('team: coordinator edits project script', (await wpost(`/api/projects/${SP.id}/docs/script`, { data: { elements: [] }, version: 0 }, CO)).status === 200);
t('team: coordinator cannot delete project', (await wpost(`/api/projects/${SP.id}/delete`, {}, CO)).status === 403);
let pr = await (await wcall('/api/me/docs/planner', CO)).json();
t('team: coordinator reads owner planner (change)', pr.access === 'w' && Array.isArray(pr.data.team));
t('team: coordinator saves owner planner', (await wpost('/api/me/docs/planner', { data: { team: [{ name: 'Gaffer' }], bookings: [] }, version: pr.version }, CO)).status === 200
  && JSON.parse(sql.prepare("SELECT data FROM user_docs WHERE user_id = ? AND kind = 'planner'").get(TOid).data).team[0].name === 'Gaffer');
t('team: coordinator cannot see invoices', (await wcall('/api/me/docs/books', CO)).status === 403);
t('team: coordinator company is look-only', (await (await wcall('/api/me/docs/company', CO)).json()).access === 'r' && (await wpost('/api/me/docs/company', { data: {}, version: 1 }, CO)).status === 403);
t('team: prefs stay personal', (await wpost('/api/me/docs/prefs', { data: { hotkeys: { x: 1 } }, version: 0 }, CO)).status === 200 && !sql.prepare("SELECT 1 FROM user_docs WHERE user_id = ? AND kind = 'prefs'").get(TOid));
r = await wpost('/api/projects', { title: 'Made by Coco' }, CO); const CP = (await r.json()).project;
t('team: coordinator creates project for the owner', r.status === 200 && sql.prepare('SELECT user_id FROM projects WHERE id = ?').get(CP.id).user_id === TOid);
t('team: bookkeeper is viewer on projects', (await wpost(`/api/projects/${SP.id}/docs/script`, { data: {}, version: 1 }, BK)).status === 403 && (await wcall(`/api/projects/${SP.id}/docs/script`, BK)).status === 200);
t('team: bookkeeper cannot create projects', (await wpost('/api/projects', { title: 'Nope' }, BK)).status === 403);
t('team: bookkeeper edits invoices', (await wpost('/api/me/docs/books', { data: { invoices: [{ no: 'INV-1' }] }, version: 1 }, BK)).status === 200);
t('team: bookkeeper planner is look-only', (await wpost('/api/me/docs/planner', { data: {}, version: 2 }, BK)).status === 403);
t('team: bookkeeper cannot see contracts', (await wcall('/api/me/docs/contracts', BK)).status === 403 && (await wcall('/api/contracts/sign', BK)).status === 403);
t('team: bookkeeper cannot send booking requests', (await wpost('/api/planner/requests', { ref: 'x', name: 'A' }, BK)).status === 403);
// Files: a team member uploads into the owner's space; the owner (and ?ws= links) can read it
const tf = await call('/api/me/files', { method: 'POST', body: new Uint8Array([37, 80, 68, 70]), headers: { 'Content-Type': 'application/pdf', 'X-Workspace': String(TOid) } }, BK);
const tfName = (await tf.json()).name;
t('team: file goes to owner storage', store.has(`u${TOid}/${tfName}`));
t('team: owner reads it; member via ?ws=', (await call('/api/me/files/' + tfName, {}, TO)).status === 200 && (await call(`/api/me/files/${tfName}?ws=${TOid}`, {}, CO)).status === 200);
t('team: stranger cannot read it via ?ws=', (await call(`/api/me/files/${tfName}?ws=${TOid}`, {}, XX)).status === 403);
// Activity
let act = await (await call('/api/activity', {}, TO)).json();
t('activity: owner sees team edits + new project', act.items.some((i) => i.kind === 'edit' && i.actor === 'Coco' && i.ref === 'script') && act.items.some((i) => i.kind === 'edit_doc' && i.ref === 'books' && i.actor === 'Bea') && act.items.some((i) => i.kind === 'new_project'));
t('activity: unread counted', act.unread >= 3);
await wpost(`/api/projects/${SP.id}/docs/script`, { data: { elements: [1] }, version: 2 }, CO);
t('activity: autosave throttled', (await (await call('/api/activity', {}, TO)).json()).items.filter((i) => i.kind === 'edit' && i.project === SP.id && i.actor === 'Coco').length === 1);
await post(`/api/projects/${SP.id}/comments`, { text: 'Love the opening', scene: '' }, TO);
let ca = await (await wcall('/api/activity', CO)).json();
t('activity: coordinator sees owner comment, not own edits', ca.items.some((i) => i.kind === 'comment' && i.data.text === 'Love the opening') && !ca.items.some((i) => i.actor === 'Coco'));
t('activity: bookkeeper does not see planner/contract areas', (await (await wcall('/api/activity', BK)).json()).items.every((i) => ['project', 'books', 'expenses', 'company', 'people', 'planner', 'pipeline', 'ptemplates'].includes(i.area)));
t('activity: mark seen', (await post('/api/activity', {}, TO)).status === 200 && (await (await call('/api/activity', {}, TO)).json()).unread === 0);
// Crew confirmation lands in the owner's feed
const trq = await (await wpost('/api/planner/requests', { ref: 'b1', name: 'Grip Gert', info: { label: 'Studio ad', start: '2027-01-10' } }, CO)).json();
t('team: coordinator request stored under owner', sql.prepare('SELECT owner_id FROM requests WHERE token = ?').get(trq.token).owner_id === TOid);
await call('/api/confirm/' + trq.token, { method: 'POST', body: JSON.stringify({ answer: 'yes' }), headers: { 'Content-Type': 'application/json' } });
act = await (await call('/api/activity', {}, TO)).json();
t('activity: crew confirmation in feed', act.unread === 1 && act.items[0].kind === 'confirm' && act.items[0].actor === 'Grip Gert' && act.items[0].data.label === 'Studio ad');
// Removing / leaving
t('team: member leaves', (await post('/api/team/remove', { owner: TOid }, BK)).status === 200 && (await wcall('/api/me/docs/books', BK)).status === 403);
t('team: owner removes coordinator', (await post('/api/team/remove', { email: 'coord@studio.co' }, TO)).status === 200 && (await wcall('/api/projects', CO)).status === 403 && (await call(`/api/projects/${SP.id}`, {}, CO)).status === 404);
await post('/api/team', { email: 'coord@studio.co', role: 'producer' }, TO);
sql.prepare('UPDATE users SET trial_ends = ? WHERE id = ?').run(Date.now() - 1000, TOid);
t('team: workspace closes when owner has no Pro', (await wcall('/api/projects', CO)).status === 403 && (await (await call('/api/me', {}, CO)).json()).workspaces.length === 0);
t('team: adding needs Pro', (await post('/api/team', { email: 'new@studio.co', role: 'producer' }, TO)).status === 402);

// ---- Video review (Frame.io style) ----
sql.prepare('DELETE FROM attempts').run();
const RV = await reg('editor@cuts.co', 'Edie'), RX = await reg('viewer@cuts.co', 'Vee'), RS = await reg('stranger2@cuts.co', 'Sid');
const RP = (await (await post('/api/projects', { title: 'Coffee ad' }, RV)).json()).project;
await post(`/api/projects/${RP.id}/members`, { email: 'viewer@cuts.co', role: 'viewer' }, RV);
const rjson = (path, body, cookie) => post(path, body, cookie);
const rraw = (path, bytes, cookie, type = 'application/octet-stream') => call(path, { method: 'POST', body: bytes, headers: { 'Content-Type': type } }, cookie);
t('review: bad file type refused', (await rjson(`/api/projects/${RP.id}/review/upload`, { name: 'x.mov', mime: 'video/x-prores', size: 100 }, RV)).status === 415);
t('review: viewer cannot upload', (await rjson(`/api/projects/${RP.id}/review/upload`, { name: 'v1.mp4', mime: 'video/mp4', size: 100 }, RX)).status === 403);
t('review: over the storage quota refused', (await rjson(`/api/projects/${RP.id}/review/upload`, { name: 'huge.mp4', mime: 'video/mp4', size: 6 * 1024 ** 3 }, RV)).status === 402);
const vid = new Uint8Array(30000).map((_, i) => i % 251);
r = await rjson(`/api/projects/${RP.id}/review/upload`, { name: 'Rough cut V1.mp4', mime: 'video/mp4', size: vid.length, duration: 62.5, fps: 25, version: 'v1' }, RV);
const up = await r.json();
t('review: upload started', r.status === 200 && /^[a-f0-9]{12}$/.test(up.id) && up.part_size > 0);
const p1 = await (await rraw(`/api/projects/${RP.id}/review/upload/${up.id}/part/1`, vid.slice(0, 20000), RV)).json();
const p2 = await (await rraw(`/api/projects/${RP.id}/review/upload/${up.id}/part/2`, vid.slice(20000), RV)).json();
t('review: parts uploaded', !!p1.etag && !!p2.etag);
r = await rjson(`/api/projects/${RP.id}/review/upload/${up.id}/complete`, { parts: [{ part: 2, etag: p2.etag }, { part: 1, etag: p1.etag }] }, RV);
t('review: upload completed, file joined in order', r.status === 200 && store.get(`p${RP.id}/review/${up.id}.mp4`).body.length === 30000 && store.get(`p${RP.id}/review/${up.id}.mp4`).body[20000] === vid[20000]);
r = await call(`/api/projects/${RP.id}/review/assets/${up.id}/file`, { headers: { Range: 'bytes=100-199' } }, RX);
const chunk = new Uint8Array(await r.arrayBuffer());
t('review: player can seek (range request)', r.status === 206 && r.headers.get('Content-Range') === 'bytes 100-199/30000' && chunk.length === 100 && chunk[0] === vid[100]);
t('review: stranger cannot watch', (await call(`/api/projects/${RP.id}/review/assets/${up.id}/file`, {}, RS)).status === 404);
let rv = await (await call(`/api/projects/${RP.id}/review`, {}, RV)).json();
t('review: list shows the cut + storage used', rv.assets.length === 1 && rv.assets[0].name === 'Rough cut V1.mp4' && rv.assets[0].version === 'v1' && rv.usage.used === 30000 && rv.usage.quota === 5 * 1024 ** 3);
r = await rjson(`/api/projects/${RP.id}/review/assets/${up.id}/comments`, { tc: 12.48, end: 15, text: 'Logo too small here', drawing: { color: '#ff0', paths: [[0.1, 0.1, 0.5, 0.5]] } }, RX);
const c1 = (await r.json()).id;
t('review: viewer can comment with a range + drawing', r.status === 200 && c1 > 0);
t('review: reply', (await rjson(`/api/projects/${RP.id}/review/assets/${up.id}/comments`, { parent: c1, text: 'Fixed in V2' }, RV)).status === 200);
let rcl = (await (await call(`/api/projects/${RP.id}/review/assets/${up.id}/comments`, {}, RX)).json()).comments;
t("review: comments come back with time, range, drawing, own flag", rcl.length === 2 && rcl[0].tc === 12.48 && rcl[0].end === 15 && rcl[0].drawing.paths.length === 1 && rcl[0].own === true && rcl[1].parent === c1 && rcl[1].tc === 12.48);
t('review: viewer cannot mark done', (await rjson(`/api/projects/${RP.id}/review/comments/${c1}`, { done: true }, RX)).status === 403);
t('review: editor marks done', (await rjson(`/api/projects/${RP.id}/review/comments/${c1}`, { done: true }, RV)).status === 200);
// Client review link
r = await rjson(`/api/projects/${RP.id}/review/links`, { assets: [up.id], name: 'Client', days: 7, download: false }, RV);
const lk = await r.json();
t('review: link created', r.status === 200 && /^[a-f0-9]{24}$/.test(lk.token) && lk.url.includes('review.html?t='));
t('review: viewer cannot make links', (await rjson(`/api/projects/${RP.id}/review/links`, { assets: [up.id] }, RX)).status === 403);
let pubI = await (await call(`/api/review/${lk.token}`)).json();
t('review: public link shows the cut, no account needed', pubI.project === 'Coffee ad' && pubI.assets.length === 1 && pubI.comments === true && pubI.download === false);
t('review: public file streams', (await call(`/api/review/${lk.token}/file/${up.id}`, { headers: { Range: 'bytes=0-9' } })).status === 206);
t('review: download refused when not allowed', !(await call(`/api/review/${lk.token}/file/${up.id}?download=1`)).headers.get('Content-Disposition'));
r = await call(`/api/review/${lk.token}/comments/${up.id}`, { method: 'POST', body: JSON.stringify({ name: 'Mia (client)', guest: 'g-123', tc: 30, text: 'Love the music' }) });
const gc = (await r.json()).id;
t('review: client comments', r.status === 200 && gc > 0);
t('review: client needs a name', (await call(`/api/review/${lk.token}/comments/${up.id}`, { method: 'POST', body: JSON.stringify({ guest: 'g-1', tc: 1, text: 'x' }) })).status === 400);
let pc = (await (await call(`/api/review/${lk.token}/comments/${up.id}`, { headers: { 'X-Guest': 'g-123' } })).json()).comments;
t('review: client sees all comments, own marked', pc.length === 3 && pc.find((c) => c.id === gc).own === true && pc.find((c) => c.id === c1).own === false);
t('review: client cannot edit someone else\'s comment', (await call(`/api/review/${lk.token}/comments/${up.id}/${c1}`, { method: 'POST', body: JSON.stringify({ guest: 'g-123', text: 'hack' }) })).status === 404);
t('review: client edits own comment', (await call(`/api/review/${lk.token}/comments/${up.id}/${gc}`, { method: 'POST', body: JSON.stringify({ guest: 'g-123', text: 'Love the music!' }) })).status === 200);
t('review: client approves', (await call(`/api/review/${lk.token}/approve/${up.id}`, { method: 'POST', body: JSON.stringify({ name: 'Mia (client)' }) })).status === 200
  && (await (await call(`/api/projects/${RP.id}/review`, {}, RV)).json()).assets[0].approved_by === 'Mia (client)');
let ract = await (await call('/api/activity', {}, RV)).json();
t('review: owner bell shows client comment + approval', ract.items.some((i) => i.kind === 'review_comment' && i.actor === 'Mia (client)' && i.ref === up.id) && ract.items.some((i) => i.kind === 'review_approved'));
t('review: link revoked', (await rjson(`/api/projects/${RP.id}/review/links/${lk.token}/revoke`, {}, RV)).status === 200 && (await call(`/api/review/${lk.token}`)).status === 404);
t('review: bad token', (await call('/api/review/' + 'a'.repeat(24))).status === 404);
// Archive frees storage but keeps comments; delete removes everything
t('review: archive keeps comments, frees storage', (await rjson(`/api/projects/${RP.id}/review/assets/${up.id}/archive`, {}, RV)).status === 200
  && !store.has(`p${RP.id}/review/${up.id}.mp4`) && (await (await call(`/api/projects/${RP.id}/review`, {}, RV)).json()).usage.used === 0
  && (await (await call(`/api/projects/${RP.id}/review/assets/${up.id}/comments`, {}, RV)).json()).comments.length === 3);
const up2 = await (await rjson(`/api/projects/${RP.id}/review/upload`, { name: 'v2.mp4', mime: 'video/mp4', size: 10 }, RV)).json();
await rraw(`/api/projects/${RP.id}/review/upload/${up2.id}/part/1`, new Uint8Array(10), RV);
t('review: abort cleans up', (await rjson(`/api/projects/${RP.id}/review/upload/${up2.id}/abort`, {}, RV)).status === 200 && !sql.prepare('SELECT 1 FROM review_assets WHERE id = ?').get(up2.id));
// ---- Media pool (files + folders) ----
const MB = `/api/projects/${RP.id}/media`;
let mp = await (await call(MB, {}, RV)).json();
const rvUsed = mp.usage.used;
t('media: empty pool + shared storage meter', Array.isArray(mp.items) && mp.items.length === 0 && mp.can_edit === true && mp.usage.quota > 0);
t('media: viewer sees the pool but cannot change it', (await call(MB, {}, RX)).status === 200 && (await rjson(`${MB}/folder`, { name: 'Nope' }, RX)).status === 403);
t('media: stranger gets nothing', (await call(MB, {}, RS)).status === 404);
r = await rjson(`${MB}/folder`, { name: 'Music' }, RV); const fMusic = (await r.json()).item;
t('media: folder made', r.status === 200 && fMusic.type === 'folder' && /^[a-f0-9]{12}$/.test(fMusic.id));
const fSub = (await (await rjson(`${MB}/folder`, { name: 'Licensed', parent: fMusic.id }, RV)).json()).item;
t('media: subfolder', fSub.parent === fMusic.id);
t('media: folder needs a name', (await rjson(`${MB}/folder`, { name: '  ' }, RV)).status === 400);
const page = new TextEncoder().encode('<html><script>alert(1)</script></html>');
r = await rjson(`${MB}/upload`, { name: 'evil.html', mime: 'text/html', size: page.length, parent: fSub.id }, RV); const mu = await r.json();
const pe = await (await rraw(`${MB}/upload/${mu.id}/part/1`, page, RV)).json();
r = await rjson(`${MB}/upload/${mu.id}/complete`, { parts: [{ part: 1, etag: pe.etag }] }, RV);
const m1 = sql.prepare('SELECT * FROM media_items WHERE id = ?').get(mu.id);
t('media: any file type uploads into a folder', r.status === 200 && m1.status === 'ready' && m1.parent === fSub.id && m1.r2key === `p${RP.id}/media/${mu.id}.html`);
r = await call(`${MB}/items/${mu.id}/file`, {}, RX);
t('media: a web page is never served as a page (download + sandbox)', r.status === 200 && r.headers.get('Content-Type') === 'application/octet-stream' && /attachment/.test(r.headers.get('Content-Disposition')) && /sandbox/.test(r.headers.get('Content-Security-Policy') || ''));
const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4, 5, 6]);
const mu2 = await (await rjson(`${MB}/upload`, { name: 'logo.png', mime: 'image/png', size: png.length }, RV)).json();
const e2 = await (await rraw(`${MB}/upload/${mu2.id}/part/1`, png, RV)).json();
await rjson(`${MB}/upload/${mu2.id}/complete`, { parts: [{ part: 1, etag: e2.etag }] }, RV);
r = await call(`${MB}/items/${mu2.id}/file`, { headers: { Range: 'bytes=2-5' } }, RX);
t('media: images show inline, with ranges', r.status === 206 && r.headers.get('Content-Type') === 'image/png' && /inline/.test(r.headers.get('Content-Disposition')));
t('media: download link forces a download', /attachment/.test((await call(`${MB}/items/${mu2.id}/file?download=1`, {}, RV)).headers.get('Content-Disposition')));
t('media: thumbnail', (await rraw(`${MB}/items/${mu2.id}/thumb`, new Uint8Array([255, 216, 255]), RV, 'image/jpeg')).status === 200 && (await call(`${MB}/items/${mu2.id}/thumb`, {}, RV)).status === 200);
t('media: rename + note + label', (await rjson(`${MB}/items/${mu2.id}`, { name: 'Logo final.png', note: 'Use on white', color: '#10b981' }, RV)).status === 200 && sql.prepare('SELECT name, note, color FROM media_items WHERE id = ?').get(mu2.id).color === '#10b981');
t('media: move a file into a folder', (await rjson(`${MB}/items/${mu2.id}`, { parent: fMusic.id }, RV)).status === 200 && sql.prepare('SELECT parent FROM media_items WHERE id = ?').get(mu2.id).parent === fMusic.id);
t('media: a folder cannot go inside its own subfolder', (await rjson(`${MB}/items/${fMusic.id}`, { parent: fSub.id }, RV)).status === 400);
t('media: viewer cannot rename', (await rjson(`${MB}/items/${mu2.id}`, { name: 'x' }, RX)).status === 403);
mp = await (await call(MB, {}, RV)).json();
t('media: list has folders + files, storage counts both pools', mp.items.length === 4 && mp.usage.used === rvUsed + page.length + png.length);
t('media: review storage counts media files too', (await (await call(`/api/projects/${RP.id}/review`, {}, RV)).json()).usage.used === rvUsed + page.length + png.length);
t('media: over the quota refused', (await rjson(`${MB}/upload`, { name: 'big.mov', mime: 'video/quicktime', size: 6 * 1024 ** 3 }, RV)).status === 402);
const mu3 = await (await rjson(`${MB}/upload`, { name: 'half.wav', mime: 'audio/wav', size: 10 }, RV)).json();
t('media: unfinished uploads are not listed', !(await (await call(MB, {}, RV)).json()).items.some((x) => x.id === mu3.id));
t('media: abort cleans up', (await rjson(`${MB}/upload/${mu3.id}/abort`, {}, RV)).status === 200 && !sql.prepare('SELECT 1 FROM media_items WHERE id = ?').get(mu3.id));
r = await rjson(`${MB}/items/${fMusic.id}/delete`, {}, RV);
t('media: deleting a folder removes everything inside, files too', r.status === 200 && (await r.json()).removed === 4 && !sql.prepare('SELECT 1 FROM media_items WHERE project_id = ?').get(RP.id) && !store.has(`p${RP.id}/media/${mu.id}.html`) && !store.has(`p${RP.id}/media/${mu2.id}.png`));
await rjson(`${MB}/folder`, { name: 'Leftover' }, RV);
t('review: project delete removes review data + media pool', (await post(`/api/projects/${RP.id}/delete`, {}, RV)).status === 200 && !sql.prepare('SELECT 1 FROM review_comments WHERE project_id = ?').get(RP.id) && !sql.prepare('SELECT 1 FROM review_assets WHERE project_id = ?').get(RP.id) && !sql.prepare('SELECT 1 FROM media_items WHERE project_id = ?').get(RP.id));

// Account deletion
r = await post('/api/projects', { title: 'B film' }, B); const PB = (await r.json()).project;
await post(`/api/projects/${PB.id}/docs/script`, { data: { elements: [] }, version: 0 }, B);
await img(`/api/projects/${PB.id}/files`, 'image/jpeg', new Uint8Array([1, 2, 3]), B);
// Company files (per user) and the new per-user documents
const uf = await img('/api/me/files', 'application/pdf', new Uint8Array([37, 80, 68, 70]), B);
const ufName = (await uf.json()).name;
t('user file upload (pdf)', uf.status === 200 && /\.pdf$/.test(ufName) && store.has(`u${sql.prepare("SELECT id FROM users WHERE email = 'b@b.co'").get().id}/${ufName}`));
t('user file: wrong type refused', (await img('/api/me/files', 'text/html', new Uint8Array([60]), B)).status === 415);
t('user file readable by owner', (await call('/api/me/files/' + ufName, {}, B)).status === 200);
t('user file not readable by others', (await call('/api/me/files/' + ufName, {}, A2 || '')).status !== 200);
for (const k of ['books', 'people', 'company']) t(`user doc ${k} saves`, (await post('/api/me/docs/' + k, { data: { ok: k }, version: 0 }, B)).status === 200 && (await (await call('/api/me/docs/' + k, {}, B)).json()).data.ok === k);
t('unknown user doc kind refused', (await post('/api/me/docs/secrets', { data: {}, version: 0 }, B)).status === 404);
t('delete account needs right password', (await post('/api/me/delete', { password: 'nope' }, B)).status === 401);
t('delete account', (await post('/api/me/delete', { password: 'password-b' }, B)).status === 200);
t('deleted user signed out', (await call('/api/me', {}, B)).status === 401);
t('deleted user cannot log in', (await post('/api/login', { email: 'b@b.co', password: 'password-b' })).status === 401);
t('deleted user data gone', !sql.prepare('SELECT 1 FROM projects WHERE id = ?').get(PB.id) && !sql.prepare('SELECT 1 FROM docs WHERE project_id = ?').get(PB.id) && !sql.prepare('SELECT 1 FROM user_docs WHERE user_id NOT IN (SELECT id FROM users)').get() && !sql.prepare('SELECT 1 FROM planner_access WHERE owner_id NOT IN (SELECT id FROM users)').get());
t('deleted user images gone', [...store.keys()].filter((k) => k.startsWith(`p${PB.id}/`)).length === 0);
t('deleted user company files gone', [...store.keys()].filter((k) => k.startsWith('u') && k.endsWith(ufName)).length === 0);
t('email can be reused after deletion', (await post('/api/register', { email: 'b@b.co', password: 'password-c' })).status === 200);

console.log(fails ? `\n${fails} FAILED` : '\nAll tests passed');
process.exit(fails ? 1 : 0);
