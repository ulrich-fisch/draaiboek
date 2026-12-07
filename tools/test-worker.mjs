// Tests the server against a local in-memory database. Run: node --experimental-sqlite tools/test-worker.mjs
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/worker.js';
const sql = new DatabaseSync(':memory:');
const stmt = (q) => { let args = []; const o = {
  bind: (...a) => { args = a; return o; },
  run: async () => { const r = sql.prepare(q).run(...args); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: Number(r.changes) } }; },
  first: async () => sql.prepare(q).get(...args) ?? null,
  all: async () => ({ results: sql.prepare(q).all(...args) }),
  _exec: () => /^\s*(SELECT|PRAGMA)/i.test(q) ? { results: sql.prepare(q).all(...args) } : (sql.prepare(q).run(...args), { results: [] }) }; return o; };
const DB = { prepare: stmt, batch: async (list) => list.map((s) => s._exec()) };
const store = new Map();
const FILES = { put: async (k, v, o) => { store.set(k, { body: new Uint8Array(v), httpMetadata: o.httpMetadata }); },
  get: async (k) => store.get(k) || null, delete: async (k) => { [].concat(k).forEach((x) => store.delete(x)); },
  list: async ({ prefix }) => ({ objects: [...store.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }) };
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

// Account deletion
r = await post('/api/projects', { title: 'B film' }, B); const PB = (await r.json()).project;
await post(`/api/projects/${PB.id}/docs/script`, { data: { elements: [] }, version: 0 }, B);
await img(`/api/projects/${PB.id}/files`, 'image/jpeg', new Uint8Array([1, 2, 3]), B);
t('delete account needs right password', (await post('/api/me/delete', { password: 'nope' }, B)).status === 401);
t('delete account', (await post('/api/me/delete', { password: 'password-b' }, B)).status === 200);
t('deleted user signed out', (await call('/api/me', {}, B)).status === 401);
t('deleted user cannot log in', (await post('/api/login', { email: 'b@b.co', password: 'password-b' })).status === 401);
t('deleted user data gone', !sql.prepare('SELECT 1 FROM projects WHERE id = ?').get(PB.id) && !sql.prepare('SELECT 1 FROM docs WHERE project_id = ?').get(PB.id) && !sql.prepare("SELECT 1 FROM user_docs WHERE kind = 'planner'").get());
t('deleted user images gone', [...store.keys()].filter((k) => k.startsWith(`p${PB.id}/`)).length === 0);
t('email can be reused after deletion', (await post('/api/register', { email: 'b@b.co', password: 'password-c' })).status === 200);

console.log(fails ? `\n${fails} FAILED` : '\nAll tests passed');
process.exit(fails ? 1 : 0);
