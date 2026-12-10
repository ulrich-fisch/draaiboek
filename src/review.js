// Draaiboek: video / audio review (Frame.io style) for the Post-production module.
// - Cuts are uploaded in parts (R2 multipart) so big files get past the Worker's request size limit.
// - Files stream with HTTP Range requests so the player can seek.
// - Comments sit at a time (and optional end time) with an optional drawing, replies and a done flag.
// - Review links let clients watch, comment and approve without an account.
// Tables: review_assets, review_comments, review_links (created in worker.js migrate()). R2 keys: p<projectId>/review/<assetId>.<ext>
// Storage counts against the project owner's plan (featuresOf().storage).

export const PART_SIZE = 20 * 1024 * 1024; // 20 MB per part (R2 needs ≥ 5 MB except the last; Workers accept up to 100 MB per request)
const MAX_FILE = 20 * 1024 ** 3;            // 20 GB per file
const TYPES = {
  'video/mp4': ['video', 'mp4'], 'video/webm': ['video', 'webm'], 'video/quicktime': ['video', 'mov'], 'video/x-m4v': ['video', 'm4v'],
  'audio/mpeg': ['audio', 'mp3'], 'audio/mp3': ['audio', 'mp3'], 'audio/wav': ['audio', 'wav'], 'audio/x-wav': ['audio', 'wav'], 'audio/wave': ['audio', 'wav'],
  'audio/mp4': ['audio', 'm4a'], 'audio/x-m4a': ['audio', 'm4a'], 'audio/aac': ['audio', 'aac'], 'audio/ogg': ['audio', 'ogg'], 'audio/flac': ['audio', 'flac'],
};
const rid = (n = 6) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');

export const REVIEW_TABLES = (db) => [
  db.prepare(`CREATE TABLE IF NOT EXISTS review_assets (
    id TEXT PRIMARY KEY, project_id INTEGER NOT NULL, owner_id INTEGER NOT NULL, version_id TEXT NOT NULL DEFAULT '', uploader_id INTEGER, uploader TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL, kind TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0, duration REAL NOT NULL DEFAULT 0, fps REAL NOT NULL DEFAULT 25, start_tc REAL NOT NULL DEFAULT 0,
    r2key TEXT NOT NULL, thumb INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'uploading', upload_id TEXT, approved_by TEXT, approved_at INTEGER, created_at INTEGER NOT NULL)`),
  db.prepare(`CREATE INDEX IF NOT EXISTS review_assets_project ON review_assets (project_id)`),
  db.prepare(`CREATE INDEX IF NOT EXISTS review_assets_owner ON review_assets (owner_id)`),
  db.prepare(`CREATE TABLE IF NOT EXISTS review_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, asset_id TEXT NOT NULL, project_id INTEGER NOT NULL, parent_id INTEGER, user_id INTEGER, author TEXT NOT NULL,
    guest_key TEXT, link_token TEXT, tc REAL NOT NULL DEFAULT 0, tc_end REAL, text TEXT NOT NULL, drawing TEXT, done INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, edited_at INTEGER)`),
  db.prepare(`CREATE INDEX IF NOT EXISTS review_comments_asset ON review_comments (asset_id, tc)`),
  db.prepare(`CREATE TABLE IF NOT EXISTS review_links (
    token TEXT PRIMARY KEY, project_id INTEGER NOT NULL, owner_id INTEGER NOT NULL, asset_ids TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', created_by INTEGER,
    expires INTEGER, download INTEGER NOT NULL DEFAULT 0, comments INTEGER NOT NULL DEFAULT 1, revoked INTEGER NOT NULL DEFAULT 0, views INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`),
  db.prepare(`CREATE INDEX IF NOT EXISTS review_links_project ON review_links (project_id)`),
];
// Everything review-related for a project (project delete / account delete)
export const reviewCleanup = (db, projectId) => [
  db.prepare('DELETE FROM review_comments WHERE project_id = ?').bind(projectId),
  db.prepare('DELETE FROM review_links WHERE project_id = ?').bind(projectId),
  db.prepare('DELETE FROM review_assets WHERE project_id = ?').bind(projectId),
];

const publicAsset = (a) => ({ id: a.id, version: a.version_id, name: a.name, kind: a.kind, mime: a.mime, size: a.size, duration: a.duration, fps: a.fps, start: a.start_tc,
  thumb: !!a.thumb, status: a.status, uploader: a.uploader, approved_by: a.approved_by || null, approved_at: a.approved_at || null, created_at: a.created_at });
const publicComment = (c, own) => ({ id: c.id, asset: c.asset_id, parent: c.parent_id || null, author: c.author, guest: !c.user_id, tc: c.tc, end: c.tc_end, text: c.text,
  drawing: c.drawing ? JSON.parse(c.drawing) : null, done: !!c.done, at: c.created_at, edited: c.edited_at || null, own: !!own });

// Serve a stored file, honouring Range requests (the video player seeks with these)
async function serveFile(request, bucket, key, type, extra = {}) {
  const head = await bucket.head(key);
  if (!head) return new Response(JSON.stringify({ error: 'not_found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  const size = head.size;
  const base = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff', ...extra };
  const m = /^bytes=(\d*)-(\d*)$/.exec((request.headers.get('Range') || '').trim());
  if (m && (m[1] !== '' || m[2] !== '')) {
    let start, end;
    if (m[1] === '') { start = Math.max(0, size - Number(m[2])); end = size - 1; } else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    const obj = await bucket.get(key, { range: { offset: start, length: end - start + 1 } });
    return new Response(obj.body, { status: 206, headers: { ...base, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}` } });
  }
  const obj = await bucket.get(key);
  return new Response(obj.body, { headers: { ...base, 'Content-Length': String(size) } });
}
const safeName = (s) => String(s || 'file').replace(/[^\w .()-]+/g, '_').slice(0, 120);

export async function review(request, env, url, path, post, H) {
  const { fail, json, cleanText } = H;
  const db = env.DB;
  if (!env.FILES) return fail('storage_unavailable', 503);
  const readJson = async () => { try { const t = await request.text(); return t ? JSON.parse(t) : {}; } catch { return null; } };
  const usage = async (ownerId) => ((await db.prepare("SELECT COALESCE(SUM(size), 0) AS n FROM review_assets WHERE owner_id = ? AND status != 'archived'").bind(ownerId).first()) || {}).n || 0;
  const ownerOf = (id) => db.prepare('SELECT id, email, name, plan, plan_period, trial_ends, seats FROM users WHERE id = ?').bind(id).first();
  const commentText = (v) => String(v == null ? '' : v).replace(/\r/g, '').trim().slice(0, 2000);
  const drawingOf = (d) => { if (!d || !Array.isArray(d.paths) || !d.paths.length) return null; const s = JSON.stringify({ color: String(d.color || '#ff3b30').slice(0, 20), paths: d.paths.slice(0, 60) }); return s.length <= 40000 ? s : null; };
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

  // ===================== Public review links (no account) =====================
  const pub = path.match(/^\/api\/review\/([a-f0-9]{24})(?:\/(file|thumb|comments|approve|logo)(?:\/([a-f0-9]{12}))?(?:\/(\d+))?(\/delete)?)?$/);
  if (pub) {
    const [, token, what, aid, cid, del] = pub;
    const link = await db.prepare('SELECT * FROM review_links WHERE token = ?').bind(token).first();
    if (!link || link.revoked || (link.expires && link.expires < Date.now())) return fail('link_expired', 404);
    const ids = JSON.parse(link.asset_ids || '[]');
    const asset = aid ? (ids.includes(aid) ? await db.prepare("SELECT * FROM review_assets WHERE id = ? AND project_id = ? AND status = 'ready'").bind(aid, link.project_id).first() : null) : null;
    if (aid && !asset) return fail('not_found', 404);
    if (!what) {
      const project = await db.prepare('SELECT title FROM projects WHERE id = ?').bind(link.project_id).first();
      const assets = ids.length ? (await db.prepare(`SELECT * FROM review_assets WHERE id IN (${ids.map(() => '?').join(',')}) AND project_id = ? AND status = 'ready' ORDER BY created_at`).bind(...ids, link.project_id).all()).results : [];
      const owner = await ownerOf(link.owner_id);
      let company = {}; try { const c = await db.prepare("SELECT data FROM user_docs WHERE user_id = ? AND kind = 'company'").bind(link.owner_id).first(); company = c ? (JSON.parse(c.data).profile || {}) : {}; } catch (e) { /* none */ }
      const branded = owner && H.featuresOf(owner, env).plan !== 'free'; // paid plans show their own name + logo
      await db.prepare('UPDATE review_links SET views = views + 1 WHERE token = ?').bind(token).run();
      return json({ project: project ? project.title : '', name: link.name, comments: !!link.comments, download: !!link.download,
        company: branded ? (company.trading || company.name || '') : '', logo: branded && !!company.logo, assets: assets.map(publicAsset) });
    }
    if (what === 'logo' && !post) {
      let company = {}; try { const c = await db.prepare("SELECT data FROM user_docs WHERE user_id = ? AND kind = 'company'").bind(link.owner_id).first(); company = c ? (JSON.parse(c.data).profile || {}) : {}; } catch (e) { /* none */ }
      if (!company.logo || !/^[a-z0-9]{8,40}\.(jpg|png|webp)$/.test(company.logo)) return fail('not_found', 404);
      const obj = await env.FILES.get(`u${link.owner_id}/${company.logo}`);
      if (!obj) return fail('not_found', 404);
      return new Response(obj.body, { headers: { 'Content-Type': (obj.httpMetadata && obj.httpMetadata.contentType) || 'image/png', 'Cache-Control': 'public, max-age=3600' } });
    }
    if (what === 'file' && !post) {
      const dl = url.searchParams.get('download') === '1' && link.download;
      return serveFile(request, env.FILES, asset.r2key, asset.mime, dl ? { 'Content-Disposition': `attachment; filename="${safeName(asset.name)}"` } : {});
    }
    if (what === 'thumb' && !post) return asset.thumb ? serveFile(request, env.FILES, asset.r2key + '.thumb.jpg', 'image/jpeg') : fail('not_found', 404);
    if (what === 'comments' && !post) {
      const g = request.headers.get('X-Guest') || '';
      const rows = (await db.prepare('SELECT * FROM review_comments WHERE asset_id = ? ORDER BY tc, id').bind(asset.id).all()).results;
      return json({ comments: rows.map((c) => publicComment(c, g && c.guest_key === g)) });
    }
    if (what === 'comments' && post) {
      if (!link.comments) return fail('read_only', 403);
      const b = await readJson(); if (!b) return fail('bad_request', 400);
      const guest = String(b.guest || '').slice(0, 64);
      if (cid) { // a reviewer edits or deletes their own comment
        const c = await db.prepare('SELECT * FROM review_comments WHERE id = ? AND asset_id = ?').bind(Number(cid), asset.id).first();
        if (!c || !guest || c.guest_key !== guest) return fail('not_found', 404);
        if (del) { await db.prepare('DELETE FROM review_comments WHERE id = ? OR parent_id = ?').bind(c.id, c.id).run(); return json({ ok: true }); }
        const text = commentText(b.text); if (!text) return fail('bad_request', 400);
        await db.prepare('UPDATE review_comments SET text = ?, edited_at = ? WHERE id = ?').bind(text, Date.now(), c.id).run();
        return json({ ok: true });
      }
      const name = cleanText(b.name, 60), text = commentText(b.text);
      if (!name || !text || !guest) return fail('bad_request', 400);
      const recent = await db.prepare('SELECT COUNT(*) AS n FROM review_comments WHERE link_token = ? AND created_at > ?').bind(token, Date.now() - 3600e3).first();
      if (recent.n >= 300) return fail('too_many', 429);
      let parent = b.parent ? await db.prepare('SELECT id, tc, tc_end FROM review_comments WHERE id = ? AND asset_id = ? AND parent_id IS NULL').bind(Number(b.parent), asset.id).first() : null;
      const tc = parent ? parent.tc : Math.max(0, Math.min(num(b.tc), asset.duration || 1e7));
      const end = parent ? null : (b.end != null && num(b.end) > tc ? Math.min(num(b.end), asset.duration || 1e7) : null);
      const r = await db.prepare('INSERT INTO review_comments (asset_id, project_id, parent_id, author, guest_key, link_token, tc, tc_end, text, drawing, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(asset.id, link.project_id, parent ? parent.id : null, name, guest, token, tc, end, text, parent ? null : drawingOf(b.drawing), Date.now()).run();
      const project = await db.prepare('SELECT title FROM projects WHERE id = ?').bind(link.project_id).first();
      await H.logActivity(db, { owner: link.owner_id, area: 'project', project: link.project_id, actor: name, kind: 'review_comment', ref: asset.id,
        data: { title: project ? project.title : '', file: asset.name, text: text.slice(0, 160), tc }, throttle: 10 });
      return json({ id: r.meta.last_row_id });
    }
    if (what === 'approve' && post) {
      const b = await readJson(); const name = cleanText(b && b.name, 60);
      if (!name) return fail('bad_request', 400);
      await db.prepare('UPDATE review_assets SET approved_by = ?, approved_at = ? WHERE id = ?').bind(name, Date.now(), asset.id).run();
      const project = await db.prepare('SELECT title FROM projects WHERE id = ?').bind(link.project_id).first();
      await H.logActivity(db, { owner: link.owner_id, area: 'project', project: link.project_id, actor: name, kind: 'review_approved', ref: asset.id, data: { title: project ? project.title : '', file: asset.name } });
      return json({ ok: true });
    }
    return fail('not_found', 404);
  }

  // ===================== In the app (signed in, project access) =====================
  const m = path.match(/^\/api\/projects\/(\d+)\/review(?:\/(upload|assets|comments|links)(?:\/([a-z0-9]{1,40}))?(?:\/(part|complete|abort|thumb|file|comments|archive|delete|revoke))?(?:\/(\d+))?)?$/);
  if (!m) return fail('not_found', 404);
  const u = await H.getUser(request, db);
  if (!u) return fail('signed_out', 401);
  const a = await H.accessProject(db, u, Number(m[1]));
  if (!a) return fail('not_found', 404);
  const p = a.p, edit = H.canEdit(a);
  const [, , sec, id, action, n] = m;
  const actor = u.name || u.email;
  const getAsset = (aid) => db.prepare('SELECT * FROM review_assets WHERE id = ? AND project_id = ?').bind(aid, p.id).first();

  // Overview: files, links, storage
  if (!sec && !post) {
    // Uploads that never finished (closed tab) are cleaned up after a day
    const stale = (await db.prepare("SELECT * FROM review_assets WHERE project_id = ? AND status = 'uploading' AND created_at < ?").bind(p.id, Date.now() - 86400e3).all()).results;
    for (const s of stale) { try { if (s.upload_id) await env.FILES.resumeMultipartUpload(s.r2key, s.upload_id).abort(); } catch (e) { /* already gone */ } await db.prepare('DELETE FROM review_assets WHERE id = ?').bind(s.id).run(); }
    const assets = (await db.prepare("SELECT * FROM review_assets WHERE project_id = ? AND status != 'uploading' ORDER BY created_at").bind(p.id).all()).results;
    const counts = Object.fromEntries((await db.prepare('SELECT asset_id, COUNT(*) AS n, SUM(CASE WHEN done = 0 AND parent_id IS NULL THEN 1 ELSE 0 END) AS open FROM review_comments WHERE project_id = ? GROUP BY asset_id').bind(p.id).all()).results.map((r) => [r.asset_id, r]));
    const links = edit ? (await db.prepare('SELECT * FROM review_links WHERE project_id = ? AND revoked = 0 ORDER BY created_at DESC').bind(p.id).all()).results : [];
    const owner = await ownerOf(p.user_id);
    return json({ assets: assets.map((x) => ({ ...publicAsset(x), comments: (counts[x.id] || {}).n || 0, open: (counts[x.id] || {}).open || 0 })),
      links: links.map((l) => ({ token: l.token, name: l.name, assets: JSON.parse(l.asset_ids), expires: l.expires, download: !!l.download, comments: !!l.comments, views: l.views, created_at: l.created_at })),
      usage: { used: await usage(p.user_id), quota: H.featuresOf(owner, env).storage }, part_size: PART_SIZE, can_edit: edit });
  }

  // ---- Upload in parts ----
  if (sec === 'upload') {
    if (!edit) return fail('read_only', 403);
    if (!id && post) { // start
      const b = await readJson(); if (!b) return fail('bad_request', 400);
      const mime = String(b.mime || '').split(';')[0].trim().toLowerCase(), t = TYPES[mime];
      if (!t) return fail('bad_media', 415);
      const size = Math.round(num(b.size));
      if (!(size > 0) || size > MAX_FILE) return fail('too_large', 413);
      const owner = await ownerOf(p.user_id);
      const quota = H.featuresOf(owner, env).storage;
      if ((await usage(p.user_id)) + size > quota) return fail('storage_full', 402);
      const aid = rid(6), key = `p${p.id}/review/${aid}.${t[1]}`;
      const up = await env.FILES.createMultipartUpload(key, { httpMetadata: { contentType: mime } });
      await db.prepare('INSERT INTO review_assets (id, project_id, owner_id, version_id, uploader_id, uploader, name, kind, mime, size, duration, fps, r2key, status, upload_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(aid, p.id, p.user_id, cleanText(b.version, 40), u.id, actor, cleanText(b.name, 160) || 'Cut', t[0], mime, size, Math.max(0, num(b.duration)), Math.min(120, Math.max(1, num(b.fps, 25))), key, 'uploading', up.uploadId, Date.now()).run();
      return json({ id: aid, part_size: PART_SIZE });
    }
    const asset = id && await getAsset(id);
    if (!asset || asset.status !== 'uploading') return fail('not_found', 404);
    const mp = env.FILES.resumeMultipartUpload(asset.r2key, asset.upload_id);
    if (action === 'part' && post && n) {
      const part = Number(n);
      if (!(part >= 1 && part <= 10000) || !request.body) return fail('bad_request', 400);
      const r = await mp.uploadPart(part, request.body);
      return json({ part: part, etag: r.etag });
    }
    if (action === 'complete' && post) {
      const b = await readJson(); const parts = (b && Array.isArray(b.parts) ? b.parts : []).map((x) => ({ partNumber: Number(x.part), etag: String(x.etag) })).filter((x) => x.partNumber > 0 && x.etag);
      if (!parts.length) return fail('bad_request', 400);
      parts.sort((x, y) => x.partNumber - y.partNumber);
      const obj = await mp.complete(parts);
      const size = obj && obj.size ? obj.size : asset.size;
      await db.prepare("UPDATE review_assets SET status = 'ready', upload_id = NULL, size = ? WHERE id = ?").bind(size, asset.id).run();
      if (u.id !== p.user_id) await H.logActivity(db, { owner: p.user_id, area: 'project', project: p.id, actorId: u.id, actor, kind: 'review_upload', ref: asset.id, data: { title: p.title, file: asset.name } });
      return json({ asset: publicAsset({ ...asset, status: 'ready', size }) });
    }
    if (action === 'abort' && post) {
      try { await mp.abort(); } catch (e) { /* nothing uploaded yet */ }
      await db.prepare('DELETE FROM review_assets WHERE id = ?').bind(asset.id).run();
      return json({ ok: true });
    }
    return fail('not_found', 404);
  }

  // ---- One file ----
  if (sec === 'assets' && id) {
    const asset = await getAsset(id);
    if (!asset || asset.status === 'uploading') return fail('not_found', 404);
    if (action === 'file' && !post) {
      if (asset.status !== 'ready') return fail('not_found', 404);
      return serveFile(request, env.FILES, asset.r2key, asset.mime, url.searchParams.get('download') === '1' ? { 'Content-Disposition': `attachment; filename="${safeName(asset.name)}"` } : {});
    }
    if (action === 'thumb' && !post) return asset.thumb ? serveFile(request, env.FILES, asset.r2key + '.thumb.jpg', 'image/jpeg') : fail('not_found', 404);
    if (action === 'thumb' && post) {
      if (!edit) return fail('read_only', 403);
      const bytes = await request.arrayBuffer();
      if (!bytes.byteLength || bytes.byteLength > 2 * 1024 * 1024) return fail('bad_image', 400);
      await env.FILES.put(asset.r2key + '.thumb.jpg', bytes, { httpMetadata: { contentType: 'image/jpeg' } });
      await db.prepare('UPDATE review_assets SET thumb = 1 WHERE id = ?').bind(asset.id).run();
      return json({ ok: true });
    }
    if (action === 'comments' && !post) {
      const rows = (await db.prepare('SELECT * FROM review_comments WHERE asset_id = ? ORDER BY tc, id').bind(asset.id).all()).results;
      return json({ comments: rows.map((c) => publicComment(c, c.user_id === u.id)) });
    }
    if (action === 'comments' && post) { // anyone with access may comment (viewers too, like project comments)
      const b = await readJson(); if (!b) return fail('bad_request', 400);
      const text = commentText(b.text); if (!text) return fail('bad_request', 400);
      const parent = b.parent ? await db.prepare('SELECT id, tc FROM review_comments WHERE id = ? AND asset_id = ? AND parent_id IS NULL').bind(Number(b.parent), asset.id).first() : null;
      const tc = parent ? parent.tc : Math.max(0, num(b.tc));
      const end = parent ? null : (b.end != null && num(b.end) > tc ? num(b.end) : null);
      const r = await db.prepare('INSERT INTO review_comments (asset_id, project_id, parent_id, user_id, author, tc, tc_end, text, drawing, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(asset.id, p.id, parent ? parent.id : null, u.id, actor, tc, end, text, parent ? null : drawingOf(b.drawing), Date.now()).run();
      await H.logActivity(db, { owner: p.user_id, area: 'project', project: p.id, actorId: u.id, actor, kind: 'review_comment', ref: asset.id, data: { title: p.title, file: asset.name, text: text.slice(0, 160), tc }, throttle: 10 });
      return json({ id: r.meta.last_row_id });
    }
    if (!post) return fail('not_found', 404);
    if (!edit) return fail('read_only', 403);
    if (action === 'archive') { // free the storage, keep the comments
      try { await env.FILES.delete([asset.r2key, asset.r2key + '.thumb.jpg']); } catch (e) { /* already gone */ }
      await db.prepare("UPDATE review_assets SET status = 'archived', thumb = 0 WHERE id = ?").bind(asset.id).run();
      return json({ ok: true });
    }
    if (action === 'delete') {
      try { await env.FILES.delete([asset.r2key, asset.r2key + '.thumb.jpg']); } catch (e) { /* already gone */ }
      await db.batch([db.prepare('DELETE FROM review_comments WHERE asset_id = ?').bind(asset.id), db.prepare('DELETE FROM review_assets WHERE id = ?').bind(asset.id)]);
      return json({ ok: true });
    }
    if (!action) { // rename, frame rate, start timecode, which version it belongs to
      const b = await readJson(); if (!b) return fail('bad_request', 400);
      await db.prepare('UPDATE review_assets SET name = ?, fps = ?, start_tc = ?, version_id = ? WHERE id = ?')
        .bind(b.name !== undefined ? (cleanText(b.name, 160) || asset.name) : asset.name, b.fps !== undefined ? Math.min(120, Math.max(1, num(b.fps, asset.fps))) : asset.fps,
          b.start !== undefined ? Math.max(0, num(b.start)) : asset.start_tc, b.version !== undefined ? cleanText(b.version, 40) : asset.version_id, asset.id).run();
      return json({ ok: true });
    }
    return fail('not_found', 404);
  }

  // ---- One comment: edit text / mark done / delete ----
  if (sec === 'comments' && id && /^\d+$/.test(id) && post) {
    const c = await db.prepare('SELECT * FROM review_comments WHERE id = ? AND project_id = ?').bind(Number(id), p.id).first();
    if (!c) return fail('not_found', 404);
    const mine = c.user_id === u.id;
    if (action === 'delete') {
      if (!mine && !edit) return fail('read_only', 403);
      await db.prepare('DELETE FROM review_comments WHERE id = ? OR parent_id = ?').bind(c.id, c.id).run();
      return json({ ok: true });
    }
    const b = await readJson(); if (!b) return fail('bad_request', 400);
    if (b.done !== undefined) { if (!edit) return fail('read_only', 403); await db.prepare('UPDATE review_comments SET done = ? WHERE id = ?').bind(b.done ? 1 : 0, c.id).run(); }
    if (b.text !== undefined) {
      if (!mine) return fail('read_only', 403);
      const text = commentText(b.text); if (!text) return fail('bad_request', 400);
      await db.prepare('UPDATE review_comments SET text = ?, edited_at = ? WHERE id = ?').bind(text, Date.now(), c.id).run();
    }
    return json({ ok: true });
  }

  // ---- Review links for clients ----
  if (sec === 'links') {
    if (!edit) return fail('read_only', 403);
    if (!id && post) {
      const b = await readJson(); if (!b) return fail('bad_request', 400);
      const want = (Array.isArray(b.assets) ? b.assets : []).map(String).slice(0, 50);
      const ok = want.length ? (await db.prepare(`SELECT id FROM review_assets WHERE project_id = ? AND status = 'ready' AND id IN (${want.map(() => '?').join(',')})`).bind(p.id, ...want).all()).results.map((r) => r.id) : [];
      if (!ok.length) return fail('bad_request', 400);
      const n2 = await db.prepare('SELECT COUNT(*) AS n FROM review_links WHERE project_id = ? AND revoked = 0').bind(p.id).first();
      if (n2.n >= 100) return fail('too_many', 429);
      const days = Math.round(num(b.days));
      const token = rid(12);
      await db.prepare('INSERT INTO review_links (token, project_id, owner_id, asset_ids, name, created_by, expires, download, comments, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(token, p.id, p.user_id, JSON.stringify(ok), cleanText(b.name, 80), u.id, days > 0 ? Date.now() + days * 86400e3 : null, b.download ? 1 : 0, b.comments === false ? 0 : 1, Date.now()).run();
      return json({ token, url: `${url.origin}/review.html?t=${token}` });
    }
    if (id && action === 'revoke' && post) {
      await db.prepare('UPDATE review_links SET revoked = 1 WHERE token = ? AND project_id = ?').bind(id, p.id).run();
      return json({ ok: true });
    }
  }
  return fail('not_found', 404);
}
