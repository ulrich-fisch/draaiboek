// Draaiboek: project media pool — any file a project needs (footage, music, logos, PDFs, graphics…), in folders.
// - Files go up in parts (R2 multipart, same as video review) so big files get past the Worker's request size limit.
// - Folders are rows too (type 'folder'); `parent` is the folder id ('' = top level).
// - Only images, PDFs, video, audio and plain text are shown in the browser; everything else downloads (and every file is
//   served sandboxed), so an uploaded web page can never run as part of the app.
// Table: media_items (created in worker.js migrate()). R2 keys: p<projectId>/media/<itemId>[.<ext>] (+ .thumb.jpg)
// Storage counts against the project owner's plan, together with review files (storageUsed()).

import { PART_SIZE } from './review.js';

const MAX_FILE = 20 * 1024 ** 3; // 20 GB per file
const MAX_ITEMS = 5000;          // per project
const rid = (n = 6) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const INLINE = /^(image\/(jpeg|png|webp|gif|avif)|application\/pdf|video\/(mp4|webm|quicktime|x-m4v)|audio\/[a-z0-9.+-]+|text\/plain)$/;

export const MEDIA_TABLES = (db) => [
  db.prepare(`CREATE TABLE IF NOT EXISTS media_items (
    id TEXT PRIMARY KEY, project_id INTEGER NOT NULL, owner_id INTEGER NOT NULL, parent TEXT NOT NULL DEFAULT '', type TEXT NOT NULL,
    name TEXT NOT NULL, mime TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL DEFAULT 0, r2key TEXT NOT NULL DEFAULT '', thumb INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'ready', upload_id TEXT,
    uploader_id INTEGER, uploader TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`),
  db.prepare(`CREATE INDEX IF NOT EXISTS media_items_project ON media_items (project_id, parent)`),
  db.prepare(`CREATE INDEX IF NOT EXISTS media_items_owner ON media_items (owner_id)`),
];
export const mediaCleanup = (db, projectId) => [db.prepare('DELETE FROM media_items WHERE project_id = ?').bind(projectId)];

// Everything an owner stores: review cuts (not archived) + media pool files
export async function storageUsed(db, ownerId) {
  const a = await db.prepare("SELECT COALESCE(SUM(size), 0) AS n FROM review_assets WHERE owner_id = ? AND status != 'archived'").bind(ownerId).first();
  const b = await db.prepare("SELECT COALESCE(SUM(size), 0) AS n FROM media_items WHERE owner_id = ? AND type = 'file'").bind(ownerId).first();
  return ((a && a.n) || 0) + ((b && b.n) || 0);
}

const publicItem = (x) => ({ id: x.id, parent: x.parent, type: x.type, name: x.name, mime: x.mime, size: x.size, thumb: !!x.thumb, note: x.note, color: x.color,
  uploader: x.uploader, created_at: x.created_at, updated_at: x.updated_at });
const safeName = (s) => String(s || 'file').replace(/[^\w .()-]+/g, '_').slice(0, 120);
const extOf = (name) => { const m = /\.([a-z0-9]{1,8})$/i.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; };

async function serve(request, bucket, item, download, thumb) {
  const key = thumb ? item.r2key + '.thumb.jpg' : item.r2key;
  const head = await bucket.head(key);
  if (!head) return new Response(JSON.stringify({ error: 'not_found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  const inline = thumb || (!download && INLINE.test(item.mime));
  const type = thumb ? 'image/jpeg' : inline ? item.mime : 'application/octet-stream';
  const base = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${safeName(item.name)}"` };
  // Sandboxed: nothing in a stored file can run as the app (PDFs excepted: the browser's PDF viewer won't open sandboxed)
  if (type !== 'application/pdf') base['Content-Security-Policy'] = "sandbox; default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'";
  const size = head.size;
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

export async function media(request, env, url, path, post, H) {
  const { fail, json, cleanText } = H;
  const db = env.DB;
  if (!env.FILES) return fail('storage_unavailable', 503);
  const m = path.match(/^\/api\/projects\/(\d+)\/media(?:\/(folder|upload|items)(?:\/([a-f0-9]{12}))?(?:\/(part|complete|abort|file|thumb|delete))?(?:\/(\d+))?)?$/);
  if (!m) return fail('not_found', 404);
  const u = await H.getUser(request, db);
  if (!u) return fail('signed_out', 401);
  const a = await H.accessProject(db, u, Number(m[1]));
  if (!a) return fail('not_found', 404);
  const p = a.p, edit = H.canEdit(a);
  const [, , sec, id, action, n] = m;
  const actor = u.name || u.email;
  const readJson = async () => { try { const t = await request.text(); return t ? JSON.parse(t) : {}; } catch { return null; } };
  const getItem = (iid) => db.prepare('SELECT * FROM media_items WHERE id = ? AND project_id = ?').bind(iid, p.id).first();
  const ownerOf = () => db.prepare('SELECT id, email, name, plan, plan_period, trial_ends, seats FROM users WHERE id = ?').bind(p.user_id).first();
  const quota = async () => H.featuresOf(await ownerOf(), env).storage;
  const folderOk = async (fid) => !fid || !!(await db.prepare("SELECT id FROM media_items WHERE id = ? AND project_id = ? AND type = 'folder'").bind(fid, p.id).first());
  const parentOf = (v) => (/^[a-f0-9]{12}$/.test(String(v || '')) ? String(v) : '');
  const count = async () => ((await db.prepare('SELECT COUNT(*) AS n FROM media_items WHERE project_id = ?').bind(p.id).first()) || {}).n || 0;

  // Everything in the pool (the app builds the folder tree) + storage
  if (!sec && !post) {
    // Uploads that never finished (closed tab) are cleaned up after a day
    const stale = (await db.prepare("SELECT * FROM media_items WHERE project_id = ? AND status = 'uploading' AND created_at < ?").bind(p.id, Date.now() - 86400e3).all()).results;
    for (const s of stale) { try { if (s.upload_id) await env.FILES.resumeMultipartUpload(s.r2key, s.upload_id).abort(); } catch (e) { /* already gone */ } await db.prepare('DELETE FROM media_items WHERE id = ?').bind(s.id).run(); }
    const items = (await db.prepare("SELECT * FROM media_items WHERE project_id = ? AND status = 'ready' ORDER BY type DESC, name COLLATE NOCASE").bind(p.id).all()).results;
    return json({ items: items.map(publicItem), usage: { used: await storageUsed(db, p.user_id), quota: await quota() }, part_size: PART_SIZE, can_edit: edit });
  }

  // New folder
  if (sec === 'folder' && !id && post) {
    if (!edit) return fail('read_only', 403);
    const b = await readJson(); if (!b) return fail('bad_request', 400);
    const name = cleanText(b.name, 120); if (!name) return fail('name_needed', 400);
    const parent = parentOf(b.parent);
    if (!(await folderOk(parent))) return fail('not_found', 404);
    if ((await count()) >= MAX_ITEMS) return fail('too_many', 429);
    const fid = rid(6), now = Date.now();
    await db.prepare("INSERT INTO media_items (id, project_id, owner_id, parent, type, name, uploader_id, uploader, created_at, updated_at) VALUES (?, ?, ?, ?, 'folder', ?, ?, ?, ?, ?)")
      .bind(fid, p.id, p.user_id, parent, name, u.id, actor, now, now).run();
    return json({ item: publicItem({ id: fid, parent, type: 'folder', name, mime: '', size: 0, thumb: 0, note: '', color: '', uploader: actor, created_at: now, updated_at: now }) });
  }

  // ---- Upload in parts ----
  if (sec === 'upload') {
    if (!edit) return fail('read_only', 403);
    if (!id && post) { // start
      const b = await readJson(); if (!b) return fail('bad_request', 400);
      const size = Math.round(Number(b.size) || 0);
      if (!(size > 0) || size > MAX_FILE) return fail('too_large', 413);
      const parent = parentOf(b.parent);
      if (!(await folderOk(parent))) return fail('not_found', 404);
      if ((await storageUsed(db, p.user_id)) + size > await quota()) return fail('storage_full', 402);
      if ((await count()) >= MAX_ITEMS) return fail('too_many', 429);
      const name = cleanText(b.name, 160) || 'file';
      const mime = String(b.mime || '').split(';')[0].trim().toLowerCase().slice(0, 100) || 'application/octet-stream';
      const iid = rid(6), ext = extOf(name), key = `p${p.id}/media/${iid}${ext ? '.' + ext : ''}`;
      const up = await env.FILES.createMultipartUpload(key, { httpMetadata: { contentType: mime } });
      const now = Date.now();
      await db.prepare("INSERT INTO media_items (id, project_id, owner_id, parent, type, name, mime, size, r2key, status, upload_id, uploader_id, uploader, created_at, updated_at) VALUES (?, ?, ?, ?, 'file', ?, ?, ?, ?, 'uploading', ?, ?, ?, ?, ?)")
        .bind(iid, p.id, p.user_id, parent, name, mime, size, key, up.uploadId, u.id, actor, now, now).run();
      return json({ id: iid, part_size: PART_SIZE });
    }
    const item = id && await getItem(id);
    if (!item || item.status !== 'uploading') return fail('not_found', 404);
    const mp = env.FILES.resumeMultipartUpload(item.r2key, item.upload_id);
    if (action === 'part' && post && n) {
      const part = Number(n);
      if (!(part >= 1 && part <= 10000) || !request.body) return fail('bad_request', 400);
      const r = await mp.uploadPart(part, request.body);
      return json({ part, etag: r.etag });
    }
    if (action === 'complete' && post) {
      const b = await readJson(); const parts = (b && Array.isArray(b.parts) ? b.parts : []).map((x) => ({ partNumber: Number(x.part), etag: String(x.etag) })).filter((x) => x.partNumber > 0 && x.etag);
      if (!parts.length) return fail('bad_request', 400);
      parts.sort((x, y) => x.partNumber - y.partNumber);
      const obj = await mp.complete(parts);
      const size = obj && obj.size ? obj.size : item.size;
      await db.prepare("UPDATE media_items SET status = 'ready', upload_id = NULL, size = ?, updated_at = ? WHERE id = ?").bind(size, Date.now(), item.id).run();
      if (u.id !== p.user_id) await H.logActivity(db, { owner: p.user_id, area: 'project', project: p.id, actorId: u.id, actor, kind: 'media_upload', ref: item.id, data: { title: p.title, file: item.name }, throttle: 10 });
      return json({ item: publicItem({ ...item, status: 'ready', size }) });
    }
    if (action === 'abort' && post) {
      try { await mp.abort(); } catch (e) { /* nothing uploaded yet */ }
      await db.prepare('DELETE FROM media_items WHERE id = ?').bind(item.id).run();
      return json({ ok: true });
    }
    return fail('not_found', 404);
  }

  // ---- One item ----
  if (sec === 'items' && id) {
    const item = await getItem(id);
    if (!item || item.status !== 'ready') return fail('not_found', 404);
    if ((action === 'file' || action === 'thumb') && !post) {
      if (item.type !== 'file' || (action === 'thumb' && !item.thumb)) return fail('not_found', 404);
      return serve(request, env.FILES, item, url.searchParams.get('download') === '1', action === 'thumb');
    }
    if (!post) return fail('not_found', 404);
    if (!edit) return fail('read_only', 403);
    if (action === 'thumb') { // the browser makes a small JPG preview of images and videos
      if (item.type !== 'file') return fail('bad_request', 400);
      const bytes = await request.arrayBuffer();
      if (!bytes.byteLength || bytes.byteLength > 2 * 1024 * 1024) return fail('bad_image', 400);
      await env.FILES.put(item.r2key + '.thumb.jpg', bytes, { httpMetadata: { contentType: 'image/jpeg' } });
      await db.prepare('UPDATE media_items SET thumb = 1 WHERE id = ?').bind(item.id).run();
      return json({ ok: true });
    }
    if (action === 'delete') { // a folder takes everything inside it along
      const all = (await db.prepare('SELECT id, parent, type, r2key FROM media_items WHERE project_id = ?').bind(p.id).all()).results;
      const gone = new Set([item.id]);
      let grew = true;
      while (grew) { grew = false; all.forEach((x) => { if (!gone.has(x.id) && gone.has(x.parent)) { gone.add(x.id); grew = true; } }); }
      const files = all.filter((x) => gone.has(x.id) && x.type === 'file' && x.r2key);
      for (let i = 0; i < files.length; i += 400) {
        const keys = files.slice(i, i + 400).flatMap((x) => [x.r2key, x.r2key + '.thumb.jpg']);
        try { await env.FILES.delete(keys); } catch (e) { /* already gone */ }
      }
      const ids = [...gone];
      for (let i = 0; i < ids.length; i += 90) {
        const chunk = ids.slice(i, i + 90);
        await db.prepare(`DELETE FROM media_items WHERE project_id = ? AND id IN (${chunk.map(() => '?').join(',')})`).bind(p.id, ...chunk).run();
      }
      return json({ ok: true, removed: ids.length });
    }
    if (!action) { // rename, move to another folder, note, colour label
      const b = await readJson(); if (!b) return fail('bad_request', 400);
      let parent = item.parent;
      if (b.parent !== undefined) {
        parent = parentOf(b.parent);
        if (!(await folderOk(parent))) return fail('not_found', 404);
        if (item.type === 'folder' && parent) { // never into itself or one of its own subfolders
          const folders = (await db.prepare("SELECT id, parent FROM media_items WHERE project_id = ? AND type = 'folder'").bind(p.id).all()).results;
          const up = Object.fromEntries(folders.map((f) => [f.id, f.parent]));
          for (let f = parent, i = 0; f && i < 200; f = up[f], i++) if (f === item.id) return fail('bad_move', 400);
        }
      }
      const name = b.name !== undefined ? (cleanText(b.name, 160) || item.name) : item.name;
      const note = b.note !== undefined ? String(b.note || '').slice(0, 2000) : item.note;
      const color = b.color !== undefined ? (/^#[0-9a-f]{6}$/i.test(String(b.color)) ? String(b.color) : '') : item.color;
      await db.prepare('UPDATE media_items SET name = ?, parent = ?, note = ?, color = ?, updated_at = ? WHERE id = ?').bind(name, parent, note, color, Date.now(), item.id).run();
      return json({ ok: true });
    }
  }
  return fail('not_found', 404);
}
