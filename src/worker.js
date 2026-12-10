// Draaiboek: server side (Cloudflare Worker + D1).
// Accounts, sessions, projects and project documents (script, breakdown, schedule ...).
// Static pages come from ./site via the ASSETS binding; this file only answers /api/*.

import { review, REVIEW_TABLES, reviewCleanup } from './review.js';
import { media, MEDIA_TABLES, mediaCleanup, storageUsed } from './media.js';
import { config as payfastConfig, buildCheckout, processItn, cancelSubscription, PRICES, PAID_PLANS, MAX_SEATS, planKey, parsePlan } from './payfast.js';

const SESSION_DAYS = 30;
const FREE_PROJECT_LIMIT = 3;  // own projects on the free plan and during the trial
const TRIAL_DAYS = 14;         // every new account gets Pro features (not unlimited projects) for 14 days
const MAX_MEMBERS = 50;        // team members per project
const MAX_TEAM = 25;           // company team logins per account
// Company team logins: what each role may do in the owner's workspace. Per-user documents: 'w' = change, 'r' = look only, missing = hidden.
// prefs (shortcuts) always stay personal. Projects: producer + coordinator edit, bookkeeper views.
export const ROLE_DOCS = {
  producer: { planner: 'w', books: 'w', people: 'w', company: 'w', pipeline: 'w', contracts: 'w', locations: 'w', expenses: 'w', ptemplates: 'w' },
  coordinator: { planner: 'w', people: 'w', locations: 'w', contracts: 'w', ptemplates: 'w', company: 'r' },
  bookkeeper: { books: 'w', expenses: 'w', company: 'w', people: 'w', planner: 'r', pipeline: 'r', ptemplates: 'r' },
};
const ROLE_PROJECT = { producer: 'editor', coordinator: 'editor', bookkeeper: 'viewer' };
const COOKIE = 'draaiboek_session';
const MAX_DOC_BYTES = 2_000_000; // ~2 MB of JSON per document (a feature script is ~150 KB)
export const DOC_KINDS = new Set(['script', 'beats', 'breakdown', 'shots', 'storyboard', 'schedule', 'callsheets', 'budget', 'contacts', 'post', 'postplan']);
// Images live in the R2 bucket bound as FILES, under p<projectId>/<random name>
export const USER_DOC_KINDS = new Set(['planner', 'prefs', 'books', 'people', 'company', 'pipeline', 'contracts', 'locations', 'expenses', 'ptemplates']); // prefs: shortcuts; books: quotes + invoices; people: address book; company: company details + documents
const MAIL_MAX_RECIPIENTS = 60;
const MAIL_PER_DAY = 150;
export const PROJECT_KINDS = new Set(['feature', 'short', 'episode', 'music_video', 'commercial', 'documentary', 'other']);
const enc = new TextEncoder();

// Bump this whenever a CREATE/ALTER below changes. The database remembers which version it has.
const SCHEMA = '2026-12-10+media';

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });
// Every error carries a short code; the browser shows the message in the user's language.
const fail = (code, status) => json({ error: code }, status);

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (s) => new Uint8Array(s.match(/../g).map((h) => parseInt(h, 16)));
const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));

async function hashPassword(password, saltHex) {
  const salt = saltHex ? fromHex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
  return { salt: hex(salt), hash: hex(bits) };
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function migrate(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, name TEXT,
      salt TEXT NOT NULL, hash TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'free',
      lang TEXT, created_at INTEGER NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at INTEGER NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS attempts (key TEXT NOT NULL, at INTEGER NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'feature', logline TEXT NOT NULL DEFAULT '',
      pages REAL NOT NULL DEFAULT 0, scenes INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS projects_user ON projects (user_id, updated_at)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS members (
      project_id INTEGER NOT NULL, email TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'editor',
      invited_by INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (project_id, email))`),
    db.prepare(`CREATE INDEX IF NOT EXISTS members_email ON members (email)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL, user_id INTEGER NOT NULL, author TEXT NOT NULL,
      scene TEXT NOT NULL DEFAULT '', text TEXT NOT NULL, resolved INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS comments_project ON comments (project_id, created_at)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS planner_access (
      owner_id INTEGER NOT NULL, email TEXT NOT NULL, PRIMARY KEY (owner_id, email))`),
    db.prepare(`CREATE INDEX IF NOT EXISTS planner_access_email ON planner_access (email)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS requests (
      token TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, ref TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '',
      info TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, responded_at INTEGER)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS requests_owner ON requests (owner_id, created_at)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS cal_feeds (token TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, person_key TEXT NOT NULL)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS cal_feeds_owner ON cal_feeds (owner_id)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, plan TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS user_docs (
      user_id INTEGER NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, kind))`),
    // Contracts sent out for signing: a frozen copy of the text, and the signature once signed (public link = token)
    db.prepare(`CREATE TABLE IF NOT EXISTS signatures (
      token TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, ref TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
      company TEXT NOT NULL DEFAULT '', signer_name TEXT NOT NULL DEFAULT '', signer_email TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT 'en',
      status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL, viewed_at INTEGER, signed_at INTEGER,
      signed_name TEXT, signature TEXT, ip TEXT, ua TEXT, body_hash TEXT, consent INTEGER)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS signatures_owner ON signatures (owner_id, created_at)`),
    // Company team logins: the owner invites people by email with a role; they work in the owner's workspace
    db.prepare(`CREATE TABLE IF NOT EXISTS team (
      owner_id INTEGER NOT NULL, email TEXT NOT NULL, role TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, PRIMARY KEY (owner_id, email))`),
    db.prepare(`CREATE INDEX IF NOT EXISTS team_email ON team (email)`),
    // Activity feed (the bell): what happened in an owner's business. area = 'project' or a per-user doc kind (planner, contracts, …)
    db.prepare(`CREATE TABLE IF NOT EXISTS activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL, area TEXT NOT NULL, project_id INTEGER, actor_id INTEGER, actor TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', data TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS activity_owner ON activity (owner_id, id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS activity_project ON activity (project_id, id)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS activity_seen (user_id INTEGER NOT NULL, owner_id INTEGER NOT NULL, seen_at INTEGER NOT NULL, PRIMARY KEY (user_id, owner_id))`),
    ...MEDIA_TABLES(db), // project media pool: files + folders (src/media.js)
    ...REVIEW_TABLES(db), // video review: files, timed comments, client links (src/review.js)
    db.prepare(`CREATE TABLE IF NOT EXISTS docs (
      project_id INTEGER NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL,
      PRIMARY KEY (project_id, kind))`),
  ]);
  // Columns added after the first release (existing databases get them here)
  await addColumns(db, [['users', 'plan_period', 'TEXT'], ['users', 'pf_token', 'TEXT'], ['users', 'trial_ends', 'INTEGER'], ['users', 'seats', 'INTEGER']]);
}

async function addColumns(db, cols) {
  for (const [table, col, type] of cols) {
    const have = (await db.prepare(`PRAGMA table_info(${table})`).all()).results.map((r) => r.name);
    if (have.includes(col)) continue;
    // Two visitors right after an update can both try to add the column; the second one finding it there is fine
    try { await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`).run(); }
    catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
  }
}

let ready;
let lastInitError = '';
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function schemaNow(db) {
  // Ask a few times: a single hiccup talking to the database shouldn't send us into a full migration
  let err;
  for (let i = 0; i < 3; i++) {
    try { const v = await db.prepare("SELECT value FROM settings WHERE key = 'schema'").first(); return v ? v.value : ''; }
    catch (e) { err = e; if (/no such table/i.test(String(e && e.message))) return ''; await pause(150 * (i + 1)); }
  }
  throw err;
}
function init(db) {
  if (!ready) {
    ready = (async () => {
      let have = null;
      try { have = await schemaNow(db); } catch (e) { have = null; lastInitError = 'read: ' + String((e && e.message) || e); }
      if (have === SCHEMA) return;
      try {
        await migrate(db);
        await db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('schema', ?)").bind(SCHEMA).run();
      } catch (e) {
        // Another visitor may have finished the upgrade meanwhile: that's fine
        if ((await schemaNow(db).catch(() => '')) === SCHEMA) return;
        lastInitError = 'migrate: ' + String((e && e.message) || e);
        throw e;
      }
    })().then(() => { lastInitError = ''; }, (e) => { ready = null; console.error('init failed', lastInitError); throw e; });
  }
  return ready;
}

function cookieValue(request, name) {
  const m = (request.headers.get('Cookie') || '').match(new RegExp('(?:^|; )' + name + '=([^;]+)'));
  return m ? m[1] : null;
}

async function getUser(request, db) {
  const token = cookieValue(request, COOKIE);
  if (!token) return null;
  return (await db.prepare(
    `SELECT u.id, u.email, u.name, u.plan, u.lang, u.plan_period, u.pf_token, u.trial_ends, u.seats FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`).bind(await sha256(token), Date.now()).first()) || null;
}

async function startSession(db, userId) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const maxAge = SESSION_DAYS * 86400;
  await db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256(token), userId, Date.now() + maxAge * 1000).run();
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

async function tooMany(db, key, max = 10, windowMs = 15 * 60 * 1000) {
  await db.prepare('DELETE FROM attempts WHERE at < ?').bind(Date.now() - 24 * 3600 * 1000).run();
  const r = await db.prepare('SELECT COUNT(*) AS n FROM attempts WHERE key = ? AND at >= ?').bind(key, Date.now() - windowMs).first();
  return r.n >= max;
}
const noteAttempt = (db, key) => db.prepare('INSERT INTO attempts (key, at) VALUES (?, ?)').bind(key, Date.now()).run();

const cleanText = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const publicProject = (p, role) => ({ id: p.id, title: p.title, kind: p.kind, logline: p.logline, pages: p.pages, scenes: p.scenes, created_at: p.created_at, updated_at: p.updated_at,
  role: role || 'owner', owner_name: role && role !== 'owner' ? (p.owner_name || p.owner_email || '') : undefined });

async function ownProject(db, userId, id) {
  return db.prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?').bind(id, userId).first();
}
// The project plus the caller's role on it: owner | editor | viewer. null = no access.
async function accessProject(db, u, id) {
  const p = await db.prepare('SELECT p.*, o.name AS owner_name, o.email AS owner_email, o.plan AS owner_plan, o.trial_ends AS owner_trial_ends, o.seats AS owner_seats FROM projects p JOIN users o ON o.id = p.user_id WHERE p.id = ?').bind(id).first();
  if (!p) return null;
  if (p.user_id === u.id) return { p, role: 'owner' };
  const m = await db.prepare('SELECT role FROM members WHERE project_id = ? AND email = ?').bind(id, u.email).first();
  if (m && m.role === 'editor') return { p, role: 'editor' };
  // Company team logins see all of the owner's projects (while the owner has Pro or a trial)
  const t = await db.prepare('SELECT role FROM team WHERE owner_id = ? AND email = ?').bind(p.user_id, u.email).first();
  if (t && await teamSeatOk(db, { id: p.user_id, plan: p.owner_plan, email: p.owner_email, trial_ends: p.owner_trial_ends, seats: p.owner_seats }, u.email, curEnv)) return { p, role: ROLE_PROJECT[t.role] || 'viewer', team: t.role };
  return m ? { p, role: m.role } : null;
}
const canEdit = (a) => !!a && (a.role === 'owner' || a.role === 'editor');
// Pro = paid plan, or the owner of this Draaiboek installation (OWNER_EMAIL secret)
const isOwner = (u, env) => !!env.OWNER_EMAIL && u.email === String(env.OWNER_EMAIL).trim().toLowerCase();
// The plan someone pays for (or was given). 'pro' is the single paid plan from before the plans were split: it counts as Studio.
const paidPlan = (u) => (u.plan === 'pro' ? 'studio' : PAID_PLANS.includes(u.plan) ? u.plan : null);
// Unlimited projects: any paid plan (Solo, Studio, Broadcaster) or the owner of this installation
const isPro = (u, env) => !!paidPlan(u) || isOwner(u, env);
// Trial: Pro features (sharing, team planner) for 14 days after sign-up, but still capped at 3 projects
// Admin = the owner of this installation (OWNER_EMAIL) plus anyone listed in ADMIN_EMAILS (comma separated)
const adminEmails = (env) => [env.OWNER_EMAIL, ...String(env.ADMIN_EMAILS || '').split(',')].map((e) => String(e || '').trim().toLowerCase()).filter(Boolean);
const isAdmin = (u, env) => !!u && adminEmails(env).includes(u.email);
const inTrial = (u) => !!u.trial_ends && u.trial_ends > Date.now();
const proFeatures = (u, env) => isPro(u, env) || inTrial(u); // sharing, calendar links, booking requests, e-signatures
// What each plan includes. docs = per-user documents it may change (others can still be opened, look only);
// team = company team logins (Studio/Broadcaster add the paid extra seats); signs = e-signature requests a month (null = no limit).
const SOLO_DOCS = ['prefs', 'ptemplates', 'planner', 'books', 'people', 'company', 'contracts', 'locations', 'expenses'];
const ALL_DOCS = [...SOLO_DOCS, 'pipeline'];
const GB = 1024 ** 3;
// storage = room for review cuts (video / audio) in bytes
const PLAN_FEATURES = {
  free: { docs: ['prefs', 'ptemplates'], team: 0, signs: 0, studio: false, storage: 2 * GB },
  solo: { docs: SOLO_DOCS, team: 0, signs: 5, studio: false, storage: 100 * GB },
  trial: { docs: ALL_DOCS, team: 3, signs: 5, studio: true, storage: 5 * GB },
  studio: { docs: ALL_DOCS, team: 3, signs: null, studio: true, storage: 500 * GB },
  broadcaster: { docs: ALL_DOCS, team: 10, signs: null, studio: true, storage: 2048 * GB }, // 2 TB
};
const planOf = (u, env) => (isOwner(u, env) ? 'broadcaster' : paidPlan(u) || (inTrial(u) ? 'trial' : 'free'));
function featuresOf(u, env) {
  const plan = planOf(u, env), f = PLAN_FEATURES[plan];
  const team = f.team ? Math.min(MAX_TEAM, f.team + (plan === 'studio' || plan === 'broadcaster' ? Number(u.seats) || 0 : 0)) : 0;
  return { plan, docs: f.docs, team, signs: f.signs, studio: f.studio, storage: f.storage };
}
// Is this team login inside the owner's plan? (the first N people added count; after a downgrade the rest wait)
async function teamSeatOk(db, owner, email, env) {
  const limit = featuresOf(owner, env).team;
  if (!limit) return false;
  const me = await db.prepare('SELECT created_at FROM team WHERE owner_id = ? AND email = ?').bind(owner.id, email).first();
  if (!me) return false;
  const n = await db.prepare('SELECT COUNT(*) AS n FROM team WHERE owner_id = ? AND (created_at < ? OR (created_at = ? AND email < ?))').bind(owner.id, me.created_at, me.created_at, email).first();
  return n.n < limit;
}
async function allProjects(db, u, ws) {
  if (ws) { // working in someone's company workspace: their projects, with the role's access
    const rows = (await db.prepare('SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC LIMIT 500').bind(ws.owner.id).all()).results;
    return rows.map((p) => ({ p: { ...p, owner_name: ws.owner.name || ws.owner.email }, role: ROLE_PROJECT[ws.role] || 'viewer' }));
  }
  const own = (await db.prepare('SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC LIMIT 500').bind(u.id).all()).results.map((p) => ({ p, role: 'owner' }));
  const shared = (await db.prepare(`SELECT p.*, m.role AS m_role, o.name AS owner_name, o.email AS owner_email FROM members m
    JOIN projects p ON p.id = m.project_id JOIN users o ON o.id = p.user_id WHERE m.email = ? ORDER BY p.updated_at DESC LIMIT 500`).bind(u.email).all()).results.map((p) => ({ p, role: p.m_role }));
  return [...own, ...shared].sort((a, b) => b.p.updated_at - a.p.updated_at);
}

let curEnv = {}; // the Worker's env for helpers that need it (OWNER_EMAIL for Pro checks); set at the start of each request

// Which company workspace this request works in: null = the user's own account, false = asked for one they are not part of.
// The app sends the X-Workspace header (owner's user id); image and file links use ?ws= because <img> can't send headers.
async function workspaceOf(db, request, u, env, url) {
  const id = Number(request.headers.get('X-Workspace') || (url && url.searchParams.get('ws')) || 0);
  if (!id || id === u.id) return null;
  const row = await db.prepare('SELECT t.role, o.id, o.email, o.name, o.plan, o.trial_ends, o.seats FROM team t JOIN users o ON o.id = t.owner_id WHERE t.owner_id = ? AND t.email = ?').bind(id, u.email).first();
  if (!row || !ROLE_DOCS[row.role] || !(await teamSeatOk(db, row, u.email, env))) return false;
  return { owner: { id: row.id, email: row.email, name: row.name, plan: row.plan, trial_ends: row.trial_ends, seats: row.seats }, role: row.role };
}
// Workspaces (company teams) this person belongs to, for the switcher
async function workspacesFor(db, u, env) {
  const rows = (await db.prepare('SELECT t.owner_id AS id, t.owner_id, t.role, o.name, o.email, o.plan, o.trial_ends, o.seats FROM team t JOIN users o ON o.id = t.owner_id WHERE t.email = ? AND t.owner_id != ?').bind(u.email, u.id).all()).results;
  const out = [];
  for (const r of rows.filter((x) => ROLE_DOCS[x.role])) {
    if (!(await teamSeatOk(db, r, u.email, env))) continue;
    let company = '';
    try { const c = await db.prepare("SELECT data FROM user_docs WHERE user_id = ? AND kind = 'company'").bind(r.owner_id).first(); company = c ? ((JSON.parse(c.data) || {}).profile || {}).name || '' : ''; } catch (e) { /* no company details */ }
    const f = featuresOf(r, env);
    out.push({ owner: r.owner_id, name: company || r.name || r.email, person: r.name || r.email, role: r.role, features: { plan: f.plan, docs: f.docs, studio: f.studio } });
  }
  return out;
}
// Write one line to the activity feed. throttle (minutes): skip if the same person did the same thing to the same item recently (autosave!)
async function logActivity(db, { owner, area, project = null, actorId = null, actor = '', kind, ref = '', data = {}, throttle = 0 }) {
  try {
    const now = Date.now();
    if (throttle) {
      const recent = await db.prepare('SELECT 1 FROM activity WHERE owner_id = ? AND kind = ? AND ref = ? AND IFNULL(actor_id, 0) = ? AND IFNULL(project_id, 0) = ? AND created_at > ?')
        .bind(owner, kind, ref, actorId || 0, project || 0, now - throttle * 60000).first();
      if (recent) return;
    }
    await db.prepare('INSERT INTO activity (owner_id, area, project_id, actor_id, actor, kind, ref, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(owner, area, project, actorId, String(actor || '').slice(0, 100), kind, String(ref).slice(0, 60), JSON.stringify(data).slice(0, 2000), now).run();
    if (Math.random() < 0.02) await db.prepare('DELETE FROM activity WHERE created_at < ?').bind(now - 120 * 86400000).run(); // keep four months
  } catch (e) { /* the feed is best effort: never break the real action */ }
}

const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_IMAGE_BYTES = 5_000_000;

async function files(request, env, projectId, name, del, post) {
  const db = env.DB;
  const u = await getUser(request, db);
  if (!u) return fail('signed_out', 401);
  const a = await accessProject(db, u, projectId);
  if (!a) return fail('not_found', 404);
  const p = a.p;
  if (post && !canEdit(a)) return fail('read_only', 403);
  if (!env.FILES) return fail('storage_unavailable', 503);
  if (!name) {
    if (!post) return fail('not_found', 404);
    const type = (request.headers.get('Content-Type') || '').split(';')[0].trim();
    if (!IMAGE_TYPES[type]) return fail('bad_image', 415);
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength) return fail('bad_image', 400);
    if (bytes.byteLength > MAX_IMAGE_BYTES) return fail('too_large', 413);
    const file = hex(crypto.getRandomValues(new Uint8Array(12))) + '.' + IMAGE_TYPES[type];
    await env.FILES.put(`p${p.id}/${file}`, bytes, { httpMetadata: { contentType: type } });
    return json({ name: file });
  }
  const key = `p${p.id}/${name}`;
  if (del && post) { await env.FILES.delete(key); return json({ ok: true }); }
  if (post) return fail('not_found', 404);
  const obj = await env.FILES.get(key);
  if (!obj) return fail('not_found', 404);
  return new Response(obj.body, { headers: { 'Content-Type': (obj.httpMetadata && obj.httpMetadata.contentType) || 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable' } });
}

// Company files (certificates, letters, logo): PDFs or images, private to the account that uploaded them. Keys u<userId>/<random>.<ext>
const USER_FILE_TYPES = { ...IMAGE_TYPES, 'application/pdf': 'pdf' };
const MAX_USER_FILE_BYTES = 10_000_000;
async function userFiles(request, env, name, del, post, url) {
  const me = await getUser(request, env.DB);
  if (!me) return fail('signed_out', 401);
  // In a company workspace the files belong to the owner (logo, receipts, location photos)
  const ws = await workspaceOf(env.DB, request, me, env, url);
  if (ws === false) return fail('no_workspace', 403);
  const u = ws ? ws.owner : me;
  if (!env.FILES) return fail('storage_unavailable', 503);
  if (!name) {
    if (!post) return fail('not_found', 404);
    const type = (request.headers.get('Content-Type') || '').split(';')[0].trim();
    if (!USER_FILE_TYPES[type]) return fail('bad_file', 415);
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength) return fail('bad_file', 400);
    if (bytes.byteLength > MAX_USER_FILE_BYTES) return fail('too_large', 413);
    const file = hex(crypto.getRandomValues(new Uint8Array(12))) + '.' + USER_FILE_TYPES[type];
    await env.FILES.put(`u${u.id}/${file}`, bytes, { httpMetadata: { contentType: type } });
    return json({ name: file, size: bytes.byteLength });
  }
  const key = `u${u.id}/${name}`;
  if (del && post) { await env.FILES.delete(key); return json({ ok: true }); }
  if (post) return fail('not_found', 404);
  const obj = await env.FILES.get(key);
  if (!obj) return fail('not_found', 404);
  return new Response(obj.body, { headers: { 'Content-Type': (obj.httpMetadata && obj.httpMetadata.contentType) || 'application/octet-stream', 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=31536000, immutable' } });
}

async function deleteProjectFiles(env, projectId) { return deleteFiles(env, `p${projectId}/`); }
async function deleteFiles(env, prefix) {
  if (!env.FILES) return;
  let cursor;
  do {
    const list = await env.FILES.list({ prefix, cursor });
    const keys = list.objects.map((o) => o.key);
    if (keys.length) await env.FILES.delete(keys);
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
}

// ---- Email helpers. Everything the browser sends is treated as plain text and escaped. ----
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (v, n) => String(v ?? '').slice(0, n);
function sheetParts(sheet) {
  const blocks = Array.isArray(sheet.blocks) ? sheet.blocks.slice(0, 12) : [];
  return {
    title: cap(sheet.title, 150), subtitle: cap(sheet.subtitle, 200), call: cap(sheet.call, 20), callLabel: cap(sheet.callLabel, 40),
    info: Array.isArray(sheet.info) ? sheet.info.slice(0, 20).map((r) => [cap(r[0], 60), cap(r[1], 300)]) : [],
    blocks: blocks.map((b) => ({ heading: cap(b.heading, 80), rows: (Array.isArray(b.rows) ? b.rows.slice(0, 150) : []).map((r) => (Array.isArray(r) ? r.slice(0, 10).map((c) => cap(c, 300)) : [])) })),
    footer: cap(sheet.footer, 200),
  };
}
function renderMail(sheet, message, u) {
  const s = sheetParts(sheet);
  const td = 'style="border:1px solid #d1d5db;padding:4px 8px;font-size:13px;vertical-align:top"';
  const th = 'style="border:1px solid #d1d5db;padding:4px 8px;font-size:11px;text-align:left;background:#f1f5f9;text-transform:uppercase"';
  let out = '<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:720px">';
  if (message) out += `<p style="font-size:14px;white-space:pre-wrap">${escHtml(message)}</p>`;
  out += `<h1 style="font-size:22px;margin:16px 0 2px">${escHtml(s.title)}</h1><div style="color:#555;font-size:14px">${escHtml(s.subtitle)}</div>`;
  if (s.call) out += `<div style="display:inline-block;border:2px solid #111;border-radius:6px;padding:4px 14px;margin:12px 0"><div style="font-size:10px;text-transform:uppercase;color:#666">${escHtml(s.callLabel)}</div><div style="font-size:26px;font-weight:bold">${escHtml(s.call)}</div></div>`;
  if (s.info.length) out += '<table style="border-collapse:collapse;margin:8px 0">' + s.info.map(([k, v]) => `<tr><td style="padding:2px 12px 2px 0;color:#666;font-size:13px">${escHtml(k)}</td><td style="padding:2px 0;font-size:13px;white-space:pre-wrap">${escHtml(v)}</td></tr>`).join('') + '</table>';
  s.blocks.forEach((b) => {
    if (!b.rows.length) return;
    const [head, ...rows] = b.rows;
    out += `<h2 style="font-size:13px;text-transform:uppercase;background:#111;color:#fff;padding:4px 8px;margin:16px 0 0">${escHtml(b.heading)}</h2><table style="border-collapse:collapse;width:100%">`;
    out += '<tr>' + head.map((c) => `<th ${th}>${escHtml(c)}</th>`).join('') + '</tr>';
    out += rows.map((r) => '<tr>' + r.map((c) => `<td ${td}>${escHtml(c)}</td>`).join('') + '</tr>').join('') + '</table>';
  });
  out += `<p style="color:#888;font-size:11px;margin-top:20px">${escHtml(s.footer || 'Sent with Draaiboek')} · ${escHtml(u.name || '')} &lt;${escHtml(u.email)}&gt;</p></div>`;
  return out;
}
function mailText(sheet, message) {
  const s = sheetParts(sheet);
  const lines = [];
  if (message) lines.push(message, '');
  lines.push(s.title, s.subtitle);
  if (s.call) lines.push(`${s.callLabel}: ${s.call}`);
  s.info.forEach(([k, v]) => lines.push(`${k}: ${v}`));
  s.blocks.forEach((b) => { if (b.rows.length) { lines.push('', b.heading.toUpperCase()); b.rows.slice(1).forEach((r) => lines.push(r.filter(Boolean).join(' | '))); } });
  return lines.join('\n');
}
// Uses Cloudflare Email Sending (binding EMAIL, Workers Paid plan) if present, otherwise Resend (secret RESEND_API_KEY, free tier)
async function sendMail(env, { from, to, name, replyTo, subject, html, text }) {
  if (env.EMAIL) {
    const m = String(from).match(/^(.*)<([^>]+)>\s*$/);
    await env.EMAIL.send({ to: [{ email: to, name }], from: m ? { email: m[2].trim(), name: m[1].trim().replace(/^"|"$/g, '') } : { email: from }, replyTo: replyTo ? { email: replyTo } : undefined, subject, html, text });
    return true;
  }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], reply_to: replyTo || undefined, subject, html, text }),
  });
  return r.ok;
}

// Who may see my crew planner: team members marked "can see planner" with an email address (Pro only).
// They only ever get the snapshot the owner's browser publishes, never the projects behind it.
async function syncPlannerAccess(db, u, env, data) {
  const emails = proFeatures(u, env) && data && Array.isArray(data.team)
    ? [...new Set(data.team.filter((m) => m && m.share && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(m.email || '').trim())).map((m) => String(m.email).trim().toLowerCase()))].filter((e) => e !== u.email).slice(0, 200)
    : [];
  await db.prepare('DELETE FROM planner_access WHERE owner_id = ?').bind(u.id).run();
  for (const e of emails) await db.prepare('INSERT OR IGNORE INTO planner_access (owner_id, email) VALUES (?, ?)').bind(u.id, e).run();
  // Private calendar links (one per team member who has one)
  const feeds = proFeatures(u, env) && data && Array.isArray(data.team)
    ? data.team.filter((m) => m && /^[a-f0-9]{32}$/.test(String(m.calToken || '')) && (m.name || m.email)).slice(0, 200) : [];
  await db.prepare('DELETE FROM cal_feeds WHERE owner_id = ?').bind(u.id).run();
  for (const m of feeds) await db.prepare('INSERT OR IGNORE INTO cal_feeds (token, owner_id, person_key) VALUES (?, ?, ?)').bind(m.calToken, u.id, personKey(m.name, m.email)).run();
}
// Same rule the planner uses to recognise one person across projects: email if known, otherwise the name
const personKey = (name, email) => (email && String(email).trim() ? String(email).trim().toLowerCase() : String(name || '').trim().toUpperCase());

// Latest answer per booking (ref) for one planner owner: { ref: { status, name, at, note } }
async function requestStatuses(db, ownerId) {
  const rows = (await db.prepare('SELECT ref, status, name, note, created_at, responded_at FROM requests WHERE owner_id = ? ORDER BY created_at').bind(ownerId).all()).results;
  const out = {};
  rows.forEach((r) => { out[r.ref] = { status: r.status, name: r.name, note: r.note, at: r.responded_at || r.created_at }; });
  return out;
}
// Put the crew's answers on top of the published snapshot (so the team view and calendars are always current)
function overlayStatuses(snapshot, statuses) {
  if (!snapshot || !Array.isArray(snapshot.rows)) return snapshot;
  snapshot.rows.forEach((r) => (r.bars || []).forEach((b) => {
    const st = b.ref && statuses[b.ref];
    if (st) { b.reply = st.status; if (st.status === 'confirmed') b.status = 'confirmed'; if (st.status === 'declined') b.status = 'declined'; }
  }));
  return snapshot;
}
const icsEsc = (v) => String(v ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsDate = (iso) => String(iso).replace(/-/g, '');
function icsNextDay(iso) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10).replace(/-/g, ''); }
// Calendar (.ics) for one person: all-day events for each booking
function buildIcs(ownerName, row) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fischbowl Productions//Draaiboek//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEsc('Draaiboek · ' + (ownerName || ''))}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  (row ? row.bars || [] : []).forEach((b, i) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.start)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(b.end))) return;
    if (b.status === 'declined') return;
    const pencil = b.status === 'pencil' || b.status === 'pencil2';
    const title = `${pencil ? '(Pencil) ' : ''}${b.label || ''}${b.sub ? ' · ' + b.sub : ''}`;
    const desc = [b.sub, b.hours ? b.hours + 'h per day' : '', pencil ? 'Pencilled, not confirmed yet' : 'Confirmed', ownerName ? 'Booked by ' + ownerName : ''].filter(Boolean).join('\n');
    lines.push('BEGIN:VEVENT', `UID:${icsEsc((b.ref || 'b' + i) + '-' + b.start)}@draaiboek`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${icsDate(b.start)}`, `DTEND;VALUE=DATE:${icsNextDay(b.end)}`,
      `SUMMARY:${icsEsc(title)}`, `DESCRIPTION:${icsEsc(desc)}`, `STATUS:${pencil ? 'TENTATIVE' : 'CONFIRMED'}`, 'TRANSP:OPAQUE', 'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  // ICS lines are folded at 75 characters
  return lines.map((l) => { let out = '', x = l; while (x.length > 74) { out += x.slice(0, 74) + '\r\n '; x = x.slice(74); } return out + x; }).join('\r\n') + '\r\n';
}

async function api(request, env, url) {
  if (!env.DB) return fail('unavailable', 503);
  curEnv = env;
  // Health check (no sign-in, no start-up step): says whether the database answers. Used to diagnose "starting" errors.
  if (url.pathname === '/api/health') {
    const out = { ok: true, schema: SCHEMA, db: 'ok', stored: null, init: lastInitError || null };
    try { out.stored = await schemaNow(env.DB); } catch (e) { out.ok = false; out.db = String((e && e.message) || e).slice(0, 300); }
    return json(out, out.ok ? 200 : 503, { 'Cache-Control': 'no-store' });
  }
  // Public prices for the homepage (no sign-in, no database): the same numbers the app's plan cards use
  if (url.pathname === '/api/prices' && request.method === 'GET') {
    return json({ prices: PRICES, max_seats: MAX_SEATS, contact: env.CONTACT_EMAIL || env.OWNER_EMAIL || '' }, 200, { 'Cache-Control': 'public, max-age=600' });
  }
  try { await init(env.DB); } catch { return json({ error: 'starting', detail: lastInitError.slice(0, 300) }, 503, { 'Retry-After': '3' }); }
  const db = env.DB;
  const path = url.pathname;
  const post = request.method === 'POST';
  // Only our own pages may POST (protects against cross-site requests)
  if (post && request.headers.get('Origin') && request.headers.get('Origin') !== url.origin) return fail('bad_request', 403);

  // PayFast tells us about payments here (form-encoded, server to server, no session)
  if (path === '/api/payfast-itn' && post) {
    const cfg = payfastConfig(env);
    if (!cfg) return new Response('not configured', { status: 503 });
    const r = await processItn({ db, cfg, bodyText: await request.text() });
    return new Response(r.note, { status: r.status });
  }

  // Images (storyboard frames) are raw bytes, not JSON, so they are handled before the JSON body is read
  const fm = path.match(/^\/api\/projects\/(\d+)\/files(?:\/([a-z0-9]{8,40}\.(?:jpg|png|webp))(\/delete)?)?$/);
  if (fm) return files(request, env, Number(fm[1]), fm[2], !!fm[3], post);
  const uf = path.match(/^\/api\/me\/files(?:\/([a-z0-9]{8,40}\.(?:jpg|png|webp|pdf))(\/delete)?)?$/);
  if (uf) return userFiles(request, env, uf[1], !!uf[2], post, url);

  // Video review: raw upload parts and streamed files, plus the public review links (src/review.js)
  if (/^\/api\/(review\/|projects\/\d+\/review(\/|$))/.test(path)) {
    return review(request, env, url, path, post, { fail, json, cleanText, getUser, accessProject, canEdit, featuresOf, logActivity, storageUsed });
  }
  // Media pool: any files + folders per project (src/media.js)
  if (/^\/api\/projects\/\d+\/media(\/|$)/.test(path)) {
    return media(request, env, url, path, post, { fail, json, cleanText, getUser, accessProject, canEdit, featuresOf, logActivity });
  }

  let body = {};
  if (post) {
    const text = await request.text();
    if (text.length > MAX_DOC_BYTES + 10000) return fail('too_large', 413);
    try { body = text ? JSON.parse(text) : {}; } catch { return fail('bad_request', 400); }
  }

  // ---- Accounts ----
  if (path === '/api/me' && !post) {
    const u = await getUser(request, db);
    if (!u) return fail('signed_out', 401);
    const feat = featuresOf(u, env);
    return json({ email: u.email, name: u.name, plan: feat.plan, paid: !!paidPlan(u), plan_period: u.plan_period || null, seats: Number(u.seats) || 0, lang: u.lang,
      features: feat, max_seats: MAX_SEATS, contact: env.CONTACT_EMAIL || env.OWNER_EMAIL || '',
      trial_ends: u.trial_ends || null, trial_days_left: inTrial(u) ? Math.ceil((u.trial_ends - Date.now()) / 86400000) : 0,
      admin: isAdmin(u, env), stage: env.STAGE || 'live', id: u.id, workspaces: await workspacesFor(db, u, env),
      limits: { projects: isPro(u, env) ? null : FREE_PROJECT_LIMIT }, payments: !!payfastConfig(env),
      prices: PRICES });
  }

  if (path === '/api/register' && post) {
    const email = cleanText(body.email, 200).toLowerCase();
    const name = cleanText(body.name, 80);
    const password = String(body.password || '');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('bad_email', 400);
    if (password.length < 8) return fail('weak_password', 400);
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (await tooMany(db, 'reg:' + ip)) return fail('too_many', 429);
    await noteAttempt(db, 'reg:' + ip);
    const { salt, hash } = await hashPassword(password);
    const lang = body.lang === 'af' ? 'af' : 'en';
    try {
      const r = await db.prepare('INSERT INTO users (email, name, salt, hash, lang, created_at, trial_ends) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(email, name || email.split('@')[0], salt, hash, lang, Date.now(), Date.now() + TRIAL_DAYS * 86400000).run();
      return json({ ok: true }, 200, { 'Set-Cookie': await startSession(db, r.meta.last_row_id) });
    } catch {
      return fail('email_taken', 409);
    }
  }

  if (path === '/api/login' && post) {
    const email = cleanText(body.email, 200).toLowerCase();
    const password = String(body.password || '');
    const key = 'login:' + email;
    if (await tooMany(db, key)) return fail('too_many', 429);
    const u = await db.prepare('SELECT id, salt, hash FROM users WHERE email = ?').bind(email).first();
    if (!u) { await hashPassword(password); await noteAttempt(db, key); return fail('wrong_login', 401); }
    const { hash } = await hashPassword(password, u.salt);
    if (!safeEqual(hash, u.hash)) { await noteAttempt(db, key); return fail('wrong_login', 401); }
    return json({ ok: true }, 200, { 'Set-Cookie': await startSession(db, u.id) });
  }

  if (path === '/api/logout' && post) {
    const token = cookieValue(request, COOKIE);
    if (token) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
    return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
  }

  // ---- Crew answering a booking request (public: the secret link is the key) ----
  let cm = path.match(/^\/api\/confirm\/([a-f0-9]{32})$/);
  if (cm) {
    const r = await db.prepare('SELECT q.*, us.name AS owner_name, us.email AS owner_email FROM requests q JOIN users us ON us.id = q.owner_id WHERE q.token = ?').bind(cm[1]).first();
    if (!r) return fail('not_found', 404);
    if (!post) return json({ status: r.status, name: r.name, note: r.note, owner: r.owner_name || r.owner_email, info: JSON.parse(r.info) });
    const answer = body.answer === 'yes' ? 'confirmed' : body.answer === 'no' ? 'declined' : null;
    if (!answer) return fail('bad_request', 400);
    if (await tooMany(db, 'confirm:' + cm[1], 20)) return fail('too_many', 429);
    await noteAttempt(db, 'confirm:' + cm[1]);
    await db.prepare('UPDATE requests SET status = ?, note = ?, responded_at = ? WHERE token = ?').bind(answer, cleanText(body.note, 300), Date.now(), cm[1]).run();
    { const i = JSON.parse(r.info); await logActivity(db, { owner: r.owner_id, area: 'planner', actor: r.name || r.email, kind: answer === 'confirmed' ? 'confirm' : 'decline', ref: r.ref, data: { label: i.label || '', start: i.start || '', end: i.end || '', note: cleanText(body.note, 200) } }); }
    // Let the producer know (only if email sending is switched on)
    if (env.MAIL_FROM && (env.EMAIL || env.RESEND_API_KEY) && r.owner_email) {
      const info = JSON.parse(r.info);
      const msg = `${r.name || 'Someone'} ${answer === 'confirmed' ? 'CONFIRMED' : 'DECLINED'}: ${info.label || ''} (${info.start}${info.end && info.end !== info.start ? ' – ' + info.end : ''})${body.note ? '\n\n“' + cleanText(body.note, 300) + '”' : ''}`;
      try { await sendMail(env, { from: env.MAIL_FROM, to: r.owner_email, name: r.owner_name || '', replyTo: r.email || undefined, subject: `${answer === 'confirmed' ? '✓' : '✕'} ${r.name || ''} · ${info.label || 'Draaiboek'}`, html: `<div style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-wrap">${escHtml(msg)}</div>`, text: msg }); } catch (e) { /* best effort */ }
    }
    return json({ ok: true, status: answer });
  }

  // ---- Signing a contract (public: the secret link is the key) ----
  const sg = path.match(/^\/api\/sign\/([a-f0-9]{32})$/);
  if (sg) {
    const r = await db.prepare('SELECT * FROM signatures WHERE token = ?').bind(sg[1]).first();
    if (!r || r.status === 'cancelled') return fail('not_found', 404);
    const pub = (x) => ({ status: x.status, title: x.title, body: x.body, company: x.company, signer_name: x.signer_name, lang: x.lang, signed_at: x.signed_at, signed_name: x.signed_name, body_hash: x.body_hash });
    if (!post) {
      if (!r.viewed_at) {
        await db.prepare('UPDATE signatures SET viewed_at = ? WHERE token = ?').bind(Date.now(), sg[1]).run();
        await logActivity(db, { owner: r.owner_id, area: 'contracts', actor: r.signer_name || r.signer_email, kind: 'viewed', ref: r.ref, data: { title: r.title } });
      }
      return json(pub(r));
    }
    if (r.status !== 'pending') return fail('already_signed', 409);
    if (await tooMany(db, 'sign:' + sg[1], 20)) return fail('too_many', 429);
    await noteAttempt(db, 'sign:' + sg[1]);
    const name = cleanText(body.name, 100), sig = String(body.signature || '');
    if (!name || body.agree !== true || body.consent !== true) return fail('bad_request', 400);
    if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sig) || sig.length > 300000) return fail('bad_signature', 400);
    const now = Date.now(), hash = await sha256(r.body);
    await db.prepare("UPDATE signatures SET status = 'signed', signed_at = ?, signed_name = ?, signature = ?, ip = ?, ua = ?, body_hash = ?, consent = 1 WHERE token = ? AND status = 'pending'")
      .bind(now, name, sig, request.headers.get('CF-Connecting-IP') || '', cleanText(request.headers.get('User-Agent'), 300), hash, sg[1]).run();
    await logActivity(db, { owner: r.owner_id, area: 'contracts', actor: name, kind: 'signed', ref: r.ref, data: { title: r.title } });
    const owner = await db.prepare('SELECT name, email FROM users WHERE id = ?').bind(r.owner_id).first();
    if (owner && owner.email && env.MAIL_FROM && (env.EMAIL || env.RESEND_API_KEY)) {
      const msg = `${name} signed / het geteken: ${r.title}`;
      try { await sendMail(env, { from: env.MAIL_FROM, to: owner.email, name: owner.name || '', subject: `✍ ${name} · ${r.title}`, html: `<div style="font-family:Arial,sans-serif;font-size:14px">${escHtml(msg)}</div>`, text: msg }); } catch (e) { /* best effort */ }
    }
    return json({ ok: true, ...pub({ ...r, status: 'signed', signed_at: now, signed_name: name, body_hash: hash }) });
  }

  // ---- Private calendar feed for one team member (public: the secret link is the key) ----
  const calm = path.match(/^\/api\/cal\/([a-f0-9]{32})\.(ics|json)$/);
  if (calm && !post) {
    const f = await db.prepare('SELECT c.person_key, c.owner_id, us.name, us.email, us.plan, us.trial_ends FROM cal_feeds c JOIN users us ON us.id = c.owner_id WHERE c.token = ?').bind(calm[1]).first();
    if (!f || !proFeatures(f, env)) return new Response('Not found', { status: 404 });
    const row = await db.prepare("SELECT data FROM user_docs WHERE user_id = ? AND kind = 'planner'").bind(f.owner_id).first();
    const snap = overlayStatuses(row ? JSON.parse(row.data).snapshot : null, await requestStatuses(db, f.owner_id));
    const person = snap && Array.isArray(snap.rows) ? snap.rows.find((r) => r.key === f.person_key) : null;
    if (calm[2] === 'json') { // "My schedule" page for crew on their phone: their upcoming bookings only
      const today = new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 10); // South African date
      const bars = person ? (person.bars || []).filter((b) => b.end >= today && b.status !== 'declined').sort((a, b) => String(a.start).localeCompare(String(b.start)))
        .map((b) => ({ ref: b.ref, start: b.start, end: b.end, label: b.label || '', sub: b.sub || '', hours: b.partial ? b.hours : null, status: b.status || 'confirmed', color: b.color || '' })) : [];
      const mine = new Set(bars.map((b) => b.label));
      const deadlines = ((snap && snap.deadlines) || []).filter((d) => d.date >= today && mine.has(d.target)).map((d) => ({ date: d.date, kind: d.kind, label: d.label || '', target: d.target }));
      return json({ name: person ? person.name : '', owner: f.name || f.email, bars, deadlines, updated: snap ? snap.at || null : null });
    }
    return new Response(buildIcs(f.name || f.email, person), { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Disposition': 'inline; filename="draaiboek.ics"' } });
  }

  // Everything below needs a signed-in user
  const u = await getUser(request, db);
  if (!u) return fail('signed_out', 401);
  // Working in a company workspace? (null = own account). Asking for one you're not in (any more) is refused.
  const ws = await workspaceOf(db, request, u, env, url);
  if (ws === false) return fail('no_workspace', 403);
  const actor = u.name || u.email;

  // POPIA: people may delete their account and everything in it (password required)
  if (path === '/api/me/delete' && post) {
    const row = await db.prepare('SELECT salt, hash FROM users WHERE id = ?').bind(u.id).first();
    const { hash } = await hashPassword(String(body.password || ''), row.salt);
    if (!safeEqual(hash, row.hash)) return fail('wrong_password', 401);
    const ids = (await db.prepare('SELECT id FROM projects WHERE user_id = ?').bind(u.id).all()).results.map((r) => r.id);
    if (u.pf_token) { const cfg = payfastConfig(env); if (cfg) { try { await cancelSubscription(cfg, u.pf_token); } catch (e) { /* keep going */ } } }
    for (const id of ids) {
      await db.prepare('DELETE FROM docs WHERE project_id = ?').bind(id).run();
      await db.prepare('DELETE FROM members WHERE project_id = ?').bind(id).run();
      await db.prepare('DELETE FROM comments WHERE project_id = ?').bind(id).run();
      await db.batch([...reviewCleanup(db, id), ...mediaCleanup(db, id)]);
      try { await deleteProjectFiles(env, id); } catch (e) { /* keep going */ }
    }
    try { await deleteFiles(env, `u${u.id}/`); } catch (e) { /* keep going */ }
    await db.batch([
      db.prepare('DELETE FROM projects WHERE user_id = ?').bind(u.id),
      db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
      db.prepare('DELETE FROM user_docs WHERE user_id = ?').bind(u.id),
      db.prepare('DELETE FROM members WHERE email = ?').bind(u.email),
      db.prepare('DELETE FROM planner_access WHERE owner_id = ? OR email = ?').bind(u.id, u.email),
      db.prepare('DELETE FROM requests WHERE owner_id = ?').bind(u.id),
      db.prepare('DELETE FROM signatures WHERE owner_id = ?').bind(u.id),
      db.prepare('DELETE FROM cal_feeds WHERE owner_id = ?').bind(u.id),
      db.prepare('DELETE FROM comments WHERE user_id = ?').bind(u.id),
      db.prepare('DELETE FROM team WHERE owner_id = ? OR email = ?').bind(u.id, u.email),
      db.prepare('DELETE FROM activity WHERE owner_id = ?').bind(u.id),
      db.prepare('DELETE FROM activity_seen WHERE user_id = ? OR owner_id = ?').bind(u.id, u.id),
      db.prepare('DELETE FROM users WHERE id = ?').bind(u.id),
    ]);
    return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
  }

  // ---- Admin (owner only) ----
  if (path.startsWith('/api/admin/')) {
    const u = await getUser(request, db);
    if (!u) return fail('signed_out', 401);
    if (!isAdmin(u, env)) return fail('not_found', 404);
    const now = Date.now(), DAY = 86400000;
    const one = async (sql, ...b) => ((await db.prepare(sql).bind(...b).first()) || {}).n || 0;
    if (path === '/api/admin/overview' && !post) {
      return json({
        users: await one('SELECT COUNT(*) AS n FROM users'),
        paid: await one("SELECT COUNT(*) AS n FROM users WHERE plan IN ('pro', 'solo', 'studio', 'broadcaster') AND COALESCE(plan_period, '') <> 'gift'"),
        gifted: await one("SELECT COUNT(*) AS n FROM users WHERE plan IN ('pro', 'solo', 'studio', 'broadcaster') AND plan_period = 'gift'"),
        trials: await one("SELECT COUNT(*) AS n FROM users WHERE plan NOT IN ('pro', 'solo', 'studio', 'broadcaster') AND trial_ends > ?", now),
        by_plan: Object.fromEntries((await db.prepare("SELECT plan, COUNT(*) AS n FROM users GROUP BY plan").all()).results.map((r) => [r.plan === 'pro' ? 'studio' : r.plan, r.n])),
        signups7: await one('SELECT COUNT(*) AS n FROM users WHERE created_at > ?', now - 7 * DAY),
        signups30: await one('SELECT COUNT(*) AS n FROM users WHERE created_at > ?', now - 30 * DAY),
        active30: await one('SELECT COUNT(DISTINCT user_id) AS n FROM sessions WHERE expires_at > ?', now + (SESSION_DAYS - 30) * DAY),
        projects: await one('SELECT COUNT(*) AS n FROM projects'),
        planners: await one("SELECT COUNT(*) AS n FROM user_docs WHERE kind = 'planner'"),
        requests: await one('SELECT COUNT(*) AS n FROM requests'),
        config: { stage: env.STAGE || 'live', schema: SCHEMA, owner: !!env.OWNER_EMAIL, admins: adminEmails(env).length, payments: !!payfastConfig(env),
          payfast_sandbox: env.PAYFAST_MODE !== 'live',
          mail: !!(env.MAIL_FROM && (env.EMAIL || env.RESEND_API_KEY)), files: !!env.FILES },
      });
    }
    if (path === '/api/admin/users' && !post) {
      const q = '%' + cleanText(url.searchParams.get('q'), 100).toLowerCase() + '%';
      const rows = (await db.prepare(`SELECT u.id, u.email, u.name, u.plan, u.plan_period, u.seats, u.trial_ends, u.created_at, (u.pf_token IS NOT NULL AND u.pf_token <> '') AS subscribed,
          (SELECT COUNT(*) FROM projects p WHERE p.user_id = u.id) AS projects,
          (SELECT MAX(expires_at) FROM sessions s WHERE s.user_id = u.id) AS last_session
        FROM users u WHERE lower(u.email) LIKE ? OR lower(u.name) LIKE ? ORDER BY u.created_at DESC LIMIT 300`).bind(q, q).all()).results;
      return json({ users: rows.map((r) => ({ id: r.id, email: r.email, name: r.name, plan: paidPlan(r) || 'free', plan_period: r.plan_period || null, seats: Number(r.seats) || 0, subscribed: !!r.subscribed,
        trial_ends: r.trial_ends || null, created_at: r.created_at, projects: r.projects,
        last_seen: r.last_session ? r.last_session - SESSION_DAYS * DAY : null, admin: adminEmails(env).includes(r.email),
        owner: !!env.OWNER_EMAIL && r.email === String(env.OWNER_EMAIL).trim().toLowerCase() })) });
    }
    const am = path.match(/^\/api\/admin\/users\/(\d+)$/);
    if (am && post) {
      const target = await db.prepare('SELECT id, plan, plan_period, pf_token, trial_ends FROM users WHERE id = ?').bind(Number(am[1])).first();
      if (!target) return fail('not_found', 404);
      const action = String(body.action || '');
      if (action === 'grant_pro' || action === 'grant') { // give a plan as a gift (grant_pro = Studio, kept for older screens)
        const plan = action === 'grant_pro' ? 'studio' : PAID_PLANS.includes(body.plan) ? body.plan : '';
        if (!plan) return fail('bad_request', 400);
        if (target.plan_period !== 'gift' && target.pf_token) return fail('has_subscription', 400); // a paying customer: they change plan themselves
        const seats = plan === 'solo' ? 0 : Math.max(0, Math.min(MAX_SEATS, Math.round(Number(body.seats) || 0)));
        await db.prepare("UPDATE users SET plan = ?, plan_period = 'gift', seats = ? WHERE id = ?").bind(plan, seats, target.id).run();
      } else if (action === 'remove_pro') {
        if (!paidPlan(target)) return fail('not_pro', 400);
        if (target.plan_period !== 'gift' && target.pf_token) return fail('has_subscription', 400); // a paying customer: cancel through PayFast instead
        await db.prepare("UPDATE users SET plan = 'free', plan_period = NULL, seats = 0 WHERE id = ?").bind(target.id).run();
      } else if (action === 'extend_trial') {
        const days = Math.round(Number(body.days));
        if (!(days >= 1 && days <= 365)) return fail('bad_request', 400);
        await db.prepare('UPDATE users SET trial_ends = ? WHERE id = ?').bind(Math.max(now, target.trial_ends || 0) + days * DAY, target.id).run();
      } else if (action === 'end_trial') {
        await db.prepare('UPDATE users SET trial_ends = ? WHERE id = ?').bind(now - 1, target.id).run();
      } else return fail('bad_request', 400);
      return json({ ok: true });
    }
    return fail('not_found', 404);
  }

  if (path === '/api/me/lang' && post) {
    await db.prepare('UPDATE users SET lang = ? WHERE id = ?').bind(body.lang === 'af' ? 'af' : 'en', u.id).run();
    return json({ ok: true });
  }

  // ---- Projects ----
  if (path === '/api/projects') {
    if (!post) return json({ projects: (await allProjects(db, u, ws)).map((x) => publicProject(x.p, x.role)) });
    const title = cleanText(body.title, 120);
    if (!title) return fail('title_needed', 400);
    if (ws && ROLE_PROJECT[ws.role] !== 'editor') return fail('read_only', 403);
    const owner = ws ? ws.owner : u; // in a company workspace, new projects belong to the company owner
    const kind = PROJECT_KINDS.has(body.kind) ? body.kind : 'feature';
    const n = await db.prepare('SELECT COUNT(*) AS n FROM projects WHERE user_id = ?').bind(owner.id).first();
    if (n.n >= 500) return fail('too_many_projects', 400);
    if (!isPro(owner, env) && n.n >= FREE_PROJECT_LIMIT) return fail('pro_required', 402);
    const now = Date.now();
    const r = await db.prepare('INSERT INTO projects (user_id, title, kind, logline, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(owner.id, title, kind, cleanText(body.logline, 600), now, now).run();
    if (ws) await logActivity(db, { owner: owner.id, area: 'project', project: r.meta.last_row_id, actorId: u.id, actor, kind: 'new_project', data: { title } });
    const np = await ownProject(db, owner.id, r.meta.last_row_id);
    return json({ project: ws ? publicProject({ ...np, owner_name: owner.name || owner.email }, 'editor') : publicProject(np) });
  }

  let m = path.match(/^\/api\/projects\/(\d+)(\/delete)?$/);
  if (m) {
    const a = await accessProject(db, u, Number(m[1]));
    if (!a) return fail('not_found', 404);
    const p = a.p;
    if (!post) return json({ project: publicProject(p, a.role) });
    if (m[2] && a.role !== 'owner') return fail('owner_only', 403);
    if (!canEdit(a)) return fail('read_only', 403);
    if (m[2]) {
      await db.batch([
        db.prepare('DELETE FROM docs WHERE project_id = ?').bind(p.id),
        db.prepare('DELETE FROM members WHERE project_id = ?').bind(p.id),
        db.prepare('DELETE FROM comments WHERE project_id = ?').bind(p.id),
        db.prepare('DELETE FROM activity WHERE project_id = ?').bind(p.id),
        ...reviewCleanup(db, p.id),
        ...mediaCleanup(db, p.id),
        db.prepare('DELETE FROM projects WHERE id = ?').bind(p.id),
      ]);
      try { await deleteProjectFiles(env, p.id); } catch (e) { /* storage hiccup: the project itself is gone */ }
      return json({ ok: true });
    }
    const title = body.title !== undefined ? cleanText(body.title, 120) : p.title;
    if (!title) return fail('title_needed', 400);
    const kind = PROJECT_KINDS.has(body.kind) ? body.kind : p.kind;
    const logline = body.logline !== undefined ? cleanText(body.logline, 600) : p.logline;
    await db.prepare('UPDATE projects SET title = ?, kind = ?, logline = ?, updated_at = ? WHERE id = ?')
      .bind(title, kind, logline, Date.now(), p.id).run();
    return json({ project: publicProject({ ...p, title, kind, logline, updated_at: Date.now() }, a.role) });
  }

  // ---- Project documents (one JSON document per module) ----
  m = path.match(/^\/api\/projects\/(\d+)\/docs\/([a-z]+)$/);
  if (m) {
    const kind = m[2];
    if (!DOC_KINDS.has(kind)) return fail('not_found', 404);
    const a = await accessProject(db, u, Number(m[1]));
    if (!a) return fail('not_found', 404);
    const p = a.p;
    const row = await db.prepare('SELECT data, version, updated_at FROM docs WHERE project_id = ? AND kind = ?').bind(p.id, kind).first();
    if (!post) return json(row ? { data: JSON.parse(row.data), version: row.version, updated_at: row.updated_at } : { data: null, version: 0 });
    if (!canEdit(a)) return fail('read_only', 403);

    const data = JSON.stringify(body.data ?? null);
    if (data.length > MAX_DOC_BYTES) return fail('too_large', 413);
    const base = Number(body.version) || 0;
    const now = Date.now();
    // Optimistic locking: refuse to overwrite a newer copy saved from another tab or device
    if (row && !body.force && base !== row.version) return json({ error: 'conflict', version: row.version, data: JSON.parse(row.data) }, 409);
    let version;
    if (!row) {
      try {
        await db.prepare('INSERT INTO docs (project_id, kind, data, version, updated_at) VALUES (?, ?, ?, 1, ?)').bind(p.id, kind, data, now).run();
      } catch { return fail('conflict', 409); }
      version = 1;
    } else {
      version = row.version + 1;
      const r = await db.prepare('UPDATE docs SET data = ?, version = ?, updated_at = ? WHERE project_id = ? AND kind = ? AND version = ?')
        .bind(data, version, now, p.id, kind, row.version).run();
      if (r.meta && r.meta.changes === 0) return fail('conflict', 409);
    }
    // Small stats shown on the project cards
    const meta = body.meta || {};
    if (kind === 'script' && (meta.pages !== undefined || meta.scenes !== undefined)) {
      await db.prepare('UPDATE projects SET pages = ?, scenes = ?, updated_at = ? WHERE id = ?')
        .bind(Math.max(0, Math.min(9999, Number(meta.pages) || 0)), Math.max(0, Math.min(99999, Math.round(Number(meta.scenes) || 0))), now, p.id).run();
    } else {
      await db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').bind(now, p.id).run();
    }
    // Activity: someone else's edits (or the owner's, when others share the project). Once per person, project and module per half hour.
    let others = u.id !== p.user_id;
    if (!others) others = !!(await db.prepare('SELECT 1 FROM members WHERE project_id = ? UNION SELECT 1 FROM team WHERE owner_id = ? LIMIT 1').bind(p.id, p.user_id).first());
    if (others) await logActivity(db, { owner: p.user_id, area: 'project', project: p.id, actorId: u.id, actor, kind: 'edit', ref: kind, data: { title: p.title }, throttle: 30 });
    return json({ ok: true, version, updated_at: now });
  }

  // ---- Team: share a project with other people by email ----
  m = path.match(/^\/api\/projects\/(\d+)\/members(\/remove)?$/);
  if (m) {
    const a = await accessProject(db, u, Number(m[1]));
    if (!a) return fail('not_found', 404);
    const p = a.p;
    if (!post) {
      const rows = (await db.prepare('SELECT m.email, m.role, m.created_at, us.name FROM members m LEFT JOIN users us ON us.email = m.email WHERE m.project_id = ? ORDER BY m.created_at').bind(p.id).all()).results;
      return json({ owner: { name: p.owner_name, email: p.owner_email }, members: rows.map((r) => ({ email: r.email, role: r.role, name: r.name || null, joined: !!r.name })), role: a.role });
    }
    const email = cleanText(body.email, 200).toLowerCase();
    if (m[2]) { // remove someone (owner), or leave the project yourself
      if (a.role !== 'owner' && email !== u.email) return fail('owner_only', 403);
      await db.prepare('DELETE FROM members WHERE project_id = ? AND email = ?').bind(p.id, email).run();
      return json({ ok: true });
    }
    if (a.role !== 'owner') return fail('owner_only', 403);
    if (!proFeatures(u, env)) return fail('pro_required', 402);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email === u.email) return fail('bad_email', 400);
    const role = body.role === 'viewer' ? 'viewer' : 'editor';
    const have = await db.prepare('SELECT COUNT(*) AS n FROM members WHERE project_id = ?').bind(p.id).first();
    const exists = await db.prepare('SELECT 1 FROM members WHERE project_id = ? AND email = ?').bind(p.id, email).first();
    if (!exists && have.n >= MAX_MEMBERS) return fail('too_many_members', 400);
    if (exists) await db.prepare('UPDATE members SET role = ? WHERE project_id = ? AND email = ?').bind(role, p.id, email).run();
    else await db.prepare('INSERT INTO members (project_id, email, role, invited_by, created_at) VALUES (?, ?, ?, ?, ?)').bind(p.id, email, role, u.id, Date.now()).run();
    let emailed = false;
    if (!exists && env.MAIL_FROM && (env.EMAIL || env.RESEND_API_KEY)) {
      const who = u.name || u.email, link = `${url.origin}/app.html`;
      const msg = `${who} shared “${p.title}” with you on Draaiboek.\n${who} het “${p.title}” met jou gedeel op Draaiboek.\n\nSign in or create an account with this email address / Teken in of skep ’n rekening met hierdie e-posadres:\n${link}`;
      try { emailed = await sendMail(env, { from: env.MAIL_FROM, to: email, name: '', replyTo: u.email, subject: `${p.title} · Draaiboek`, html: `<div style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-wrap">${escHtml(msg)}</div>`, text: msg }); } catch (e) { emailed = false; }
    }
    return json({ ok: true, emailed });
  }

  // ---- Comments (anyone on the project can comment, viewers too) ----
  m = path.match(/^\/api\/projects\/(\d+)\/comments(?:\/(\d+)\/(resolve|delete))?$/);
  if (m) {
    const a = await accessProject(db, u, Number(m[1]));
    if (!a) return fail('not_found', 404);
    const p = a.p;
    if (!post) {
      const rows = (await db.prepare('SELECT id, user_id, author, scene, text, resolved, created_at FROM comments WHERE project_id = ? ORDER BY created_at LIMIT 1000').bind(p.id).all()).results;
      return json({ comments: rows.map((r) => ({ id: r.id, author: r.author, scene: r.scene, text: r.text, resolved: !!r.resolved, created_at: r.created_at, mine: r.user_id === u.id })) });
    }
    if (!m[2]) {
      const text = cleanText(body.text, 2000);
      if (!text) return fail('bad_request', 400);
      const n = await db.prepare('SELECT COUNT(*) AS n FROM comments WHERE project_id = ?').bind(p.id).first();
      if (n.n >= 5000) return fail('too_many', 429);
      const now = Date.now(), scene = cleanText(body.scene, 40);
      const r = await db.prepare('INSERT INTO comments (project_id, user_id, author, scene, text, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(p.id, u.id, u.name || u.email, scene, text, now).run();
      await logActivity(db, { owner: p.user_id, area: 'project', project: p.id, actorId: u.id, actor, kind: 'comment', data: { title: p.title, text: text.slice(0, 160), scene } });
      return json({ comment: { id: r.meta.last_row_id, author: u.name || u.email, scene, text, resolved: false, created_at: now, mine: true } });
    }
    const c = await db.prepare('SELECT id, user_id FROM comments WHERE id = ? AND project_id = ?').bind(Number(m[2]), p.id).first();
    if (!c) return fail('not_found', 404);
    if (m[3] === 'delete') {
      if (c.user_id !== u.id && a.role !== 'owner') return fail('owner_only', 403);
      await db.prepare('DELETE FROM comments WHERE id = ?').bind(c.id).run();
      return json({ ok: true });
    }
    if (c.user_id !== u.id && !canEdit(a)) return fail('read_only', 403);
    await db.prepare('UPDATE comments SET resolved = ? WHERE id = ?').bind(body.resolved === false ? 0 : 1, c.id).run();
    return json({ ok: true });
  }

  // ---- Plans: upgrade to Pro through PayFast, or cancel ----
  if (path === '/api/billing/checkout' && post) {
    const cfg = payfastConfig(env);
    if (!cfg) return fail('payments_unavailable', 503);
    // body: { plan: solo|studio, period: monthly|annual, cur: zar|usd, seats (Studio extra logins) }
    const key = planKey({ plan: body.plan, period: body.period, cur: body.cur === 'usd' ? 'usd' : 'zar', seats: body.seats });
    if (!parsePlan(key)) return fail('bad_request', 400);
    if (u.pf_token && u.plan_period === key) return fail('already_on_plan', 400);
    const orderId = 'DB' + hex(crypto.getRandomValues(new Uint8Array(8)));
    await db.prepare('INSERT INTO orders (id, user_id, plan, created_at) VALUES (?, ?, ?, ?)').bind(orderId, u.id, key, Date.now()).run();
    return json(buildCheckout({ cfg, user: u, orderId, planKey: key, origin: url.origin }));
  }
  if (path === '/api/billing/cancel' && post) {
    const cfg = payfastConfig(env);
    if (!cfg) return fail('payments_unavailable', 503);
    if (!paidPlan(u) || !u.pf_token) return fail('bad_request', 400);
    if (!(await cancelSubscription(cfg, u.pf_token))) return fail('cancel_failed', 502);
    await db.prepare("UPDATE users SET plan = 'free', plan_period = NULL, seats = 0, pf_token = NULL WHERE id = ?").bind(u.id).run();
    return json({ ok: true });
  }

  // ---- Ask a crew member to confirm a booking (Pro / trial) ----
  if (path === '/api/planner/requests') {
    { // in a company workspace, requests belong to the owner's planner (and need planner access)
      const perm = ws ? ROLE_DOCS[ws.role].planner : 'w';
      if (!perm || (post && perm !== 'w')) return fail(perm ? 'read_only' : 'no_access', 403);
    }
    const pu = ws ? ws.owner : u; // in a company workspace this belongs to the owner
    if (!post) {
      const rows = (await db.prepare('SELECT token, ref, email, name, status, note, created_at, responded_at FROM requests WHERE owner_id = ? ORDER BY created_at DESC LIMIT 1000').bind(pu.id).all()).results;
      return json({ requests: rows });
    }
    if (!proFeatures(pu, env)) return fail('pro_required', 402);
    const ref = cleanText(body.ref, 200), name = cleanText(body.name, 80), email = cleanText(body.email, 200).toLowerCase();
    if (!ref) return fail('bad_request', 400);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('bad_email', 400);
    const i = body.info || {};
    const info = { label: cleanText(i.label, 120), sub: cleanText(i.sub, 160), start: cleanText(i.start, 10), end: cleanText(i.end, 10), hours: Number(i.hours) || null, note: cleanText(i.note, 200), status: cleanText(i.status, 12) };
    const n = await db.prepare('SELECT COUNT(*) AS n FROM requests WHERE owner_id = ? AND created_at >= ?').bind(pu.id, Date.now() - 86400000).first();
    if (n.n >= 300) return fail('too_many', 429);
    // Re-use an open request for the same booking and person, but with the latest details
    let r = await db.prepare("SELECT token FROM requests WHERE owner_id = ? AND ref = ? AND email = ? AND name = ? AND status = 'pending'").bind(pu.id, ref, email, name).first();
    let token;
    if (r) { token = r.token; await db.prepare('UPDATE requests SET info = ? WHERE token = ?').bind(JSON.stringify(info), token).run(); }
    else {
      token = hex(crypto.getRandomValues(new Uint8Array(16)));
      await db.prepare('INSERT INTO requests (token, owner_id, ref, email, name, info, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(token, pu.id, ref, email, name, JSON.stringify(info), Date.now()).run();
    }
    const link = `${url.origin}/confirm.html?t=${token}`;
    let emailed = false;
    if (body.send && email && env.MAIL_FROM && (env.EMAIL || env.RESEND_API_KEY)) {
      const who = pu.name || pu.email;
      const when = `${info.start}${info.end && info.end !== info.start ? ' – ' + info.end : ''}`;
      const text = `${who} would like to book you / wil jou bespreek:\n\n${info.label}${info.sub ? ' · ' + info.sub : ''}\n${when}${info.hours ? ' · ' + info.hours + 'h' : ''}${info.note ? '\n' + info.note : ''}\n\nAccept or decline / Aanvaar of weier:\n${link}`;
      const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111;max-width:560px"><p>${escHtml(who)} would like to book you · <i>wil jou bespreek</i>:</p>
        <p style="font-size:18px;font-weight:bold;margin:12px 0 2px">${escHtml(info.label)}</p><p style="margin:0;color:#555">${escHtml(info.sub || '')}</p>
        <p style="font-size:15px">${escHtml(when)}${info.hours ? ' · ' + escHtml(info.hours) + 'h' : ''}</p>${info.note ? `<p>${escHtml(info.note)}</p>` : ''}
        <p><a href="${escHtml(link)}&a=yes" style="background:#16a34a;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">✓ Accept · Aanvaar</a>
        &nbsp; <a href="${escHtml(link)}&a=no" style="background:#dc2626;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">✕ Decline · Weier</a></p>
        <p style="color:#888;font-size:12px">Draaiboek · ${escHtml(who)} &lt;${escHtml(pu.email)}&gt;</p></div>`;
      try { emailed = await sendMail(env, { from: env.MAIL_FROM, to: email, name, replyTo: pu.email, subject: `${who}: ${info.label} · ${when}`, html, text }); } catch (e) { emailed = false; }
    }
    return json({ token, url: link, emailed, mail: !!(env.MAIL_FROM && (env.EMAIL || env.RESEND_API_KEY)) });
  }

  // ---- Planners other people shared with me (read-only snapshot only) ----
  if (path === '/api/planner/shared' && !post) {
    const rows = (await db.prepare('SELECT a.owner_id, us.name, us.email FROM planner_access a JOIN users us ON us.id = a.owner_id WHERE a.email = ? AND a.owner_id != ?').bind(u.email, u.id).all()).results;
    return json({ planners: rows.map((r) => ({ owner: r.owner_id, name: r.name || r.email })) });
  }
  m = path.match(/^\/api\/planner\/shared\/(\d+)$/);
  if (m && !post) {
    const ok = await db.prepare('SELECT 1 FROM planner_access WHERE owner_id = ? AND email = ?').bind(Number(m[1]), u.email).first();
    if (!ok) return fail('not_found', 404);
    const owner = await db.prepare('SELECT name, email, plan, trial_ends FROM users WHERE id = ?').bind(Number(m[1])).first();
    if (!owner || !proFeatures(owner, env)) return fail('not_found', 404); // sharing stops when the owner's Pro or trial ends
    const row = await db.prepare("SELECT data, updated_at FROM user_docs WHERE user_id = ? AND kind = 'planner'").bind(Number(m[1])).first();
    const data = row ? JSON.parse(row.data) : {};
    return json({ owner: owner ? owner.name || owner.email : '', snapshot: overlayStatuses(data.snapshot || null, await requestStatuses(db, Number(m[1]))), updated_at: row ? row.updated_at : 0 });
  }

  // ---- Contracts: send for signing (Pro / trial), list statuses, fetch a signed copy, cancel ----
  if (path === '/api/contracts/sign') {
    { const perm = ws ? ROLE_DOCS[ws.role].contracts : 'w'; if (!perm || (post && perm !== 'w')) return fail(perm ? 'read_only' : 'no_access', 403); }
    const cu = ws ? ws.owner : u; // in a company workspace this belongs to the owner
    if (!post) {
      const rows = (await db.prepare('SELECT token, ref, status, signer_name, signer_email, created_at, viewed_at, signed_at, signed_name FROM signatures WHERE owner_id = ? ORDER BY created_at DESC LIMIT 2000').bind(cu.id).all()).results;
      return json({ requests: rows });
    }
    if (!proFeatures(cu, env)) return fail('pro_required', 402);
    const ref = cleanText(body.ref, 60), title = cleanText(body.title, 160), text = String(body.body || '').slice(0, 60000);
    const name = cleanText(body.name, 100), email = cleanText(body.email, 200).toLowerCase();
    if (!ref || !title || !text.trim()) return fail('bad_request', 400);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('bad_email', 400);
    const n = await db.prepare('SELECT COUNT(*) AS n FROM signatures WHERE owner_id = ? AND created_at >= ?').bind(cu.id, Date.now() - 86400000).first();
    if (n.n >= 200) return fail('too_many', 429);
    const signs = featuresOf(cu, env).signs; // Solo (and the trial): a few e-signature requests per calendar month
    if (signs !== null) {
      const sa = new Date(Date.now() + 2 * 3600e3), monthStart = Date.UTC(sa.getUTCFullYear(), sa.getUTCMonth(), 1) - 2 * 3600e3;
      const m = await db.prepare('SELECT COUNT(*) AS n FROM signatures WHERE owner_id = ? AND created_at >= ?').bind(cu.id, monthStart).first();
      if (m.n >= signs) return fail('sign_limit', 402);
    }
    // A new request for the same contract replaces any open one
    await db.prepare("UPDATE signatures SET status = 'cancelled' WHERE owner_id = ? AND ref = ? AND status = 'pending'").bind(cu.id, ref).run();
    const token = hex(crypto.getRandomValues(new Uint8Array(16)));
    await db.prepare('INSERT INTO signatures (token, owner_id, ref, title, body, company, signer_name, signer_email, lang, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(token, cu.id, ref, title, text, cleanText(body.company, 120) || cu.name || '', name, email, body.lang === 'af' ? 'af' : 'en', Date.now()).run();
    const link = `${url.origin}/sign.html?t=${token}`;
    let emailed = false;
    if (body.send && email && env.MAIL_FROM && (env.EMAIL || env.RESEND_API_KEY)) {
      const who = cleanText(body.company, 120) || cu.name || cu.email;
      const textMail = `${who} sent you a document to sign / het vir jou ’n dokument gestuur om te teken:\n\n${title}\n\n${link}`;
      try { await sendMail(env, { from: env.MAIL_FROM, to: email, name, replyTo: cu.email, subject: `✍ ${title}`, html: `<div style="font-family:Arial,sans-serif;font-size:14px"><p>${escHtml(who)} sent you a document to sign · <i>het vir jou ’n dokument gestuur om te teken</i>:</p><p style="font-size:17px;font-weight:bold">${escHtml(title)}</p><p><a href="${link}" style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Read and sign · Lees en teken</a></p></div>`, text: textMail }); emailed = true; } catch (e) { /* the link still works */ }
    }
    return json({ token, link, emailed });
  }
  const sgo = path.match(/^\/api\/contracts\/sign\/([a-f0-9]{32})(\/cancel)?$/);
  if (sgo) {
    if (ws && !ROLE_DOCS[ws.role].contracts) return fail('no_access', 403);
    if (ws && post && ROLE_DOCS[ws.role].contracts !== 'w') return fail('read_only', 403);
    const r = await db.prepare('SELECT * FROM signatures WHERE token = ? AND owner_id = ?').bind(sgo[1], ws ? ws.owner.id : u.id).first();
    if (!r) return fail('not_found', 404);
    if (sgo[2] && post) { if (r.status === 'pending') await db.prepare("UPDATE signatures SET status = 'cancelled' WHERE token = ?").bind(sgo[1]).run(); return json({ ok: true }); }
    if (post) return fail('not_found', 404);
    return json({ request: r });
  }

  // ---- Company team logins (the owner manages them from their own account) ----
  if (path === '/api/team' && !post) {
    const rows = (await db.prepare('SELECT t.email, t.role, t.name, t.created_at, us.name AS uname FROM team t LEFT JOIN users us ON us.email = t.email WHERE t.owner_id = ? ORDER BY t.created_at').bind(u.id).all()).results;
    const limit = featuresOf(u, env).team;
    return json({ members: rows.map((r, i) => ({ email: r.email, role: r.role, name: r.name || r.uname || '', joined: !!r.uname, created_at: r.created_at, waiting: i >= limit })), allowed: limit > 0, max: limit, plan: planOf(u, env), seats: Number(u.seats) || 0 });
  }
  if (path === '/api/team' && post) {
    if (ws) return fail('owner_only', 403);
    const limit = featuresOf(u, env).team;
    if (!limit) return fail('studio_required', 402);
    const email = cleanText(body.email, 200).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email === u.email) return fail('bad_email', 400);
    const role = ROLE_DOCS[body.role] ? body.role : 'coordinator';
    const name = cleanText(body.name, 80);
    const exists = await db.prepare('SELECT 1 FROM team WHERE owner_id = ? AND email = ?').bind(u.id, email).first();
    if (!exists) {
      const n = await db.prepare('SELECT COUNT(*) AS n FROM team WHERE owner_id = ?').bind(u.id).first();
      if (n.n >= limit) return fail(limit >= MAX_TEAM ? 'too_many_team' : 'team_limit', 402);
      await db.prepare('INSERT INTO team (owner_id, email, role, name, created_at) VALUES (?, ?, ?, ?, ?)').bind(u.id, email, role, name, Date.now()).run();
    } else await db.prepare("UPDATE team SET role = ?, name = CASE WHEN ? = '' THEN name ELSE ? END WHERE owner_id = ? AND email = ?").bind(role, name, name, u.id, email).run();
    let emailed = false;
    if (!exists && env.MAIL_FROM && (env.EMAIL || env.RESEND_API_KEY)) {
      const who = u.name || u.email, link = `${url.origin}/app.html`;
      const msg = `${who} added you to their team on Draaiboek.\n${who} het jou by hul span op Draaiboek gevoeg.\n\nSign in or create an account with this email address, then choose the workspace at the top.\nTeken in of skep ’n rekening met hierdie e-posadres en kies dan die werkruimte bo-aan.\n${link}`;
      try { emailed = await sendMail(env, { from: env.MAIL_FROM, to: email, name, replyTo: u.email, subject: `${who} · Draaiboek`, html: `<div style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-wrap">${escHtml(msg)}</div>`, text: msg }); } catch (e) { emailed = false; }
    }
    return json({ ok: true, emailed });
  }
  if (path === '/api/team/remove' && post) { // the owner removes someone, or a member leaves a workspace (owner = that workspace)
    const email = cleanText(body.email, 200).toLowerCase();
    if (body.owner) { await db.prepare('DELETE FROM team WHERE owner_id = ? AND email = ?').bind(Number(body.owner) || 0, u.email).run(); return json({ ok: true }); }
    if (ws) return fail('owner_only', 403);
    await db.prepare('DELETE FROM team WHERE owner_id = ? AND email = ?').bind(u.id, email).run();
    return json({ ok: true });
  }

  // ---- Activity feed (the bell) ----
  if (path === '/api/activity') {
    const ctx = ws ? ws.owner.id : u.id;
    if (post) { // mark everything seen
      await db.prepare('INSERT INTO activity_seen (user_id, owner_id, seen_at) VALUES (?, ?, ?) ON CONFLICT (user_id, owner_id) DO UPDATE SET seen_at = excluded.seen_at').bind(u.id, ctx, Date.now()).run();
      return json({ ok: true });
    }
    let rows;
    if (ws) {
      const areas = ['project', ...Object.keys(ROLE_DOCS[ws.role])];
      rows = (await db.prepare(`SELECT * FROM activity WHERE owner_id = ? AND IFNULL(actor_id, 0) != ? AND area IN (${areas.map(() => '?').join(',')}) ORDER BY id DESC LIMIT 50`).bind(ctx, u.id, ...areas).all()).results;
    } else {
      rows = (await db.prepare(`SELECT * FROM activity WHERE (owner_id = ? OR (area = 'project' AND project_id IN (SELECT project_id FROM members WHERE email = ?))) AND IFNULL(actor_id, 0) != ? ORDER BY id DESC LIMIT 50`).bind(u.id, u.email, u.id).all()).results;
    }
    const seen = await db.prepare('SELECT seen_at FROM activity_seen WHERE user_id = ? AND owner_id = ?').bind(u.id, ctx).first();
    const seenAt = seen ? seen.seen_at : 0;
    return json({ items: rows.map((r) => ({ id: r.id, kind: r.kind, area: r.area, project: r.project_id, actor: r.actor, ref: r.ref, data: JSON.parse(r.data || '{}'), at: r.created_at, unread: r.created_at > seenAt })),
      unread: rows.filter((r) => r.created_at > seenAt).length, seen_at: seenAt });
  }

  // ---- Per-user documents (e.g. the crew planner, which spans all projects) ----
  let um = path.match(/^\/api\/me\/docs\/([a-z]+)$/);
  if (um) {
    const kind = um[1];
    if (!USER_DOC_KINDS.has(kind)) return fail('not_found', 404);
    // In a company workspace: the owner's document, if the role may see it (shortcuts stay personal)
    const inWs = ws && kind !== 'prefs';
    const perm = inWs ? ROLE_DOCS[ws.role][kind] : 'w';
    if (!perm) return fail('no_access', 403);
    const target = inWs ? ws.owner : u;
    const row = await db.prepare('SELECT data, version, updated_at FROM user_docs WHERE user_id = ? AND kind = ?').bind(target.id, kind).first();
    // The (owner's) plan decides what can be changed; anything else still opens, look only
    const planOk = kind === 'prefs' || featuresOf(target, env).docs.includes(kind);
    if (!post) return json(row ? { data: JSON.parse(row.data), version: row.version, updated_at: row.updated_at, access: perm, locked: !planOk } : { data: null, version: 0, access: perm, locked: !planOk });
    if (perm !== 'w') return fail('read_only', 403);
    if (!planOk) return fail('upgrade_needed', 402);
    const data = JSON.stringify(body.data ?? null);
    if (data.length > MAX_DOC_BYTES) return fail('too_large', 413);
    const base = Number(body.version) || 0, now = Date.now();
    if (row && !body.force && base !== row.version) return json({ error: 'conflict', version: row.version, data: JSON.parse(row.data) }, 409);
    if (!row) {
      try { await db.prepare('INSERT INTO user_docs (user_id, kind, data, version, updated_at) VALUES (?, ?, ?, 1, ?)').bind(target.id, kind, data, now).run(); }
      catch { return fail('conflict', 409); }
    } else {
      const r = await db.prepare('UPDATE user_docs SET data = ?, version = ?, updated_at = ? WHERE user_id = ? AND kind = ? AND version = ?')
        .bind(data, row.version + 1, now, target.id, kind, row.version).run();
      if (r.meta && r.meta.changes === 0) return fail('conflict', 409);
    }
    if (kind === 'planner') await syncPlannerAccess(db, target, env, body.data);
    if (inWs) await logActivity(db, { owner: target.id, area: kind, actorId: u.id, actor, kind: 'edit_doc', ref: kind, throttle: 30 });
    return json({ ok: true, version: row ? row.version + 1 : 1, updated_at: now });
  }

  // ---- Crew planner: what it needs from every project in one trip ----
  if (path === '/api/planner' && !post) {
    const projects = (await allProjects(db, u, ws)).slice(0, 200);
    const out = [];
    for (const { p, role } of projects) {
      const docs = (await db.prepare("SELECT kind, data FROM docs WHERE project_id = ? AND kind IN ('script', 'breakdown', 'schedule', 'contacts', 'post', 'postplan')").bind(p.id).all()).results;
      out.push({ ...publicProject(p, role), docs: Object.fromEntries(docs.map((d) => [d.kind, JSON.parse(d.data)])) });
    }
    return json({ projects: out });
  }

  // ---- Email a call sheet to people in the project's Cast & crew list ----
  m = path.match(/^\/api\/projects\/(\d+)\/email$/);
  if (m && post) {
    const a = await accessProject(db, u, Number(m[1]));
    if (!a) return fail('not_found', 404);
    if (!canEdit(a)) return fail('read_only', 403);
    const p = a.p;
    const from = env.MAIL_FROM;
    if (!from || (!env.EMAIL && !env.RESEND_API_KEY)) return fail('email_unavailable', 503);
    const crow = await db.prepare("SELECT data FROM docs WHERE project_id = ? AND kind = 'contacts'").bind(p.id).first();
    const people = (crow && JSON.parse(crow.data) && JSON.parse(crow.data).people) || [];
    const ids = Array.isArray(body.to) ? body.to.map(String) : [];
    // Only people already in this project's Cast & crew list can be emailed (so this can't become a spam tool)
    const to = people.filter((x) => ids.includes(String(x.id)) && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(x.email || '').trim()));
    if (!to.length) return fail('no_recipients', 400);
    if (to.length > MAIL_MAX_RECIPIENTS) return fail('too_many_recipients', 400);
    const key = 'mail:' + u.id;
    const sent = await db.prepare('SELECT COUNT(*) AS n FROM attempts WHERE key = ? AND at >= ?').bind(key, Date.now() - 24 * 3600 * 1000).first();
    if (sent.n + to.length > MAIL_PER_DAY) return fail('mail_limit', 429);
    const subject = cleanText(body.subject, 150) || p.title;
    const html = renderMail(body.sheet || {}, cleanText(body.message, 2000), u);
    const text = mailText(body.sheet || {}, cleanText(body.message, 2000));
    const results = [];
    for (const person of to) {
      let ok = false;
      try { ok = await sendMail(env, { from, to: String(person.email).trim(), name: cleanText(person.name, 80), replyTo: u.email, subject, html, text }); } catch (e) { ok = false; }
      if (ok) await noteAttempt(db, key);
      results.push({ id: person.id, ok });
    }
    return json({ sent: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).map((r) => r.id) });
  }

  // ---- Data export (POPIA: people may take all their data with them) ----
  if (path === '/api/export' && !post) {
    const projects = (await db.prepare('SELECT * FROM projects WHERE user_id = ? ORDER BY id').bind(u.id).all()).results;
    const out = [];
    for (const p of projects) {
      const docs = (await db.prepare('SELECT kind, data, updated_at FROM docs WHERE project_id = ?').bind(p.id).all()).results;
      out.push({ ...publicProject(p), docs: Object.fromEntries(docs.map((d) => [d.kind, JSON.parse(d.data)])) });
    }
    const udocs = (await db.prepare('SELECT kind, data FROM user_docs WHERE user_id = ?').bind(u.id).all()).results;
    return json({ account: { email: u.email, name: u.name, plan: u.plan }, projects: out, planner: Object.fromEntries(udocs.map((d) => [d.kind, JSON.parse(d.data)])), exported_at: new Date().toISOString() }, 200,
      { 'Content-Disposition': 'attachment; filename="draaiboek-data.json"' });
  }

  return fail('not_found', 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let res;
    if (url.pathname.startsWith('/api/')) {
      try { res = await api(request, env, url); } catch (e) { console.error('api error', url.pathname, e && e.stack || e); res = fail('server_error', 500); }
    } else res = env.ASSETS ? await env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
    if (env.STAGE === 'dev') { // keep the test site out of search engines
      res = new Response(res.body, res);
      res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    }
    return res;
  },
};
