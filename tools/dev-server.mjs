// Runs Draaiboek on your own computer with a throwaway database: node --experimental-sqlite tools/dev-server.mjs
// Then open http://localhost:8787. Optional settings come from environment variables (OWNER_EMAIL, PAYFAST_*, MAIL_FROM, RESEND_API_KEY).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { extname, join, normalize } from 'node:path';
import worker from '../src/worker.js';
const sql = new DatabaseSync(':memory:');
const stmt = (q) => { let args = []; const o = {
  bind: (...a) => { args = a; return o; },
  run: async () => { const r = sql.prepare(q).run(...args); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: Number(r.changes) } }; },
  first: async () => sql.prepare(q).get(...args) ?? null,
  all: async () => ({ results: sql.prepare(q).all(...args) }),
  _exec: () => /^\s*(SELECT|PRAGMA)/i.test(q) ? { results: sql.prepare(q).all(...args) } : (sql.prepare(q).run(...args), { results: [] }) }; return o; };
const DB = { prepare: stmt, batch: async (list) => list.map((s) => s._exec()) };
const SITE = new URL('../site/', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const ASSETS = { fetch: async (req) => {
  let p = decodeURIComponent(new URL(req.url).pathname); if (p.endsWith('/')) p += 'index.html';
  try { return new Response(await readFile(join(SITE, normalize(p))), { headers: { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' } }); }
  catch { return new Response('Not found', { status: 404 }); }
} };
const store = new Map();
const FILES = { put: async (k, v, o) => { store.set(k, { body: new Uint8Array(v), httpMetadata: o.httpMetadata }); },
  get: async (k) => store.get(k) || null, delete: async (k) => { [].concat(k).forEach((x) => store.delete(x)); },
  list: async ({ prefix }) => ({ objects: [...store.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }) };
const PORT = Number(process.env.PORT) || 8787;
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const r = await worker.fetch(new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }), { DB, ASSETS, FILES, ...Object.fromEntries(['OWNER_EMAIL', 'MAIL_FROM', 'RESEND_API_KEY', 'PAYFAST_MERCHANT_ID', 'PAYFAST_MERCHANT_KEY', 'PAYFAST_PASSPHRASE', 'PAYFAST_MODE', 'ADMIN_EMAILS', 'STAGE'].filter((k) => process.env[k]).map((k) => [k, process.env[k]])) });
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, () => console.log(`Draaiboek running on http://localhost:${PORT}`));
