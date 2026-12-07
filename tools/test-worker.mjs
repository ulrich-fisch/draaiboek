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
const env = { DB, ASSETS: { fetch: async (req) => new Response('PAGE ' + new URL(req.url).pathname) } };
const call = (path, opts = {}, cookie) => worker.fetch(new Request('https://x.test' + path, {
  ...opts, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(opts.headers || {}) } }), env);
const post = (path, body, cookie) => call(path, { method: 'POST', body: JSON.stringify(body) }, cookie);
const ck = (r) => (r.headers.get('Set-Cookie') || '').split(';')[0];
let fails = 0; const t = (name, ok) => { console.log(ok ? 'PASS' : 'FAIL', name); if (!ok) fails++; };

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

// Export, delete, logout
const ex = await (await call('/api/export', {}, A)).json();
t('export includes docs', ex.projects.some((p) => p.docs.script));
t('delete project', (await post(`/api/projects/${P.id}/delete`, {}, A)).status === 200);
t('deleted doc gone', (await call(D, {}, A)).status === 404);
await post('/api/logout', {}, A);
t('session dead after logout', (await call('/api/me', {}, A)).status === 401);
t('other user still signed in', (await call('/api/me', {}, B)).status === 200);

console.log(fails ? `\n${fails} FAILED` : '\nAll tests passed');
process.exit(fails ? 1 : 0);
