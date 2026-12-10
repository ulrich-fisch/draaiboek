// Draaiboek: talks to the server. When there is no server (a preview link, or opening the
// files directly), it switches to "local mode" and keeps everything in this browser instead.
(function () {
  let mode = 'server';
  let mem = null; // in-memory copy for local mode

  // ---- local mode helpers ----
  const KEY = 'draaiboek_local_v1';
  function load() {
    if (mem) return mem;
    try { mem = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { mem = null; }
    if (!mem) mem = { nextId: 1, projects: [], docs: {} };
    return mem;
  }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* storage full or off: keep in memory */ } }
  const err = (code, status, extra) => Object.assign(new Error(code), { code, status, ...extra });

  async function local(method, path, body) {
    const db = load();
    let m;
    if (path === '/api/projects') {
      if (method === 'GET') return { projects: [...db.projects].sort((a, b) => b.updated_at - a.updated_at) };
      if (!String(body.title || '').trim()) throw err('title_needed', 400);
      const now = Date.now();
      const p = { role: 'owner', id: db.nextId++, title: String(body.title).trim().slice(0, 120), kind: body.kind || 'feature', logline: String(body.logline || '').slice(0, 600), pages: 0, scenes: 0, created_at: now, updated_at: now };
      db.projects.push(p); persist(); return { project: p };
    }
    if ((m = path.match(/^\/api\/projects\/(\d+)(\/delete)?$/))) {
      const p = db.projects.find((x) => x.id === Number(m[1]));
      if (!p) throw err('not_found', 404);
      if (method === 'GET') return { project: p };
      if (m[2]) { db.projects = db.projects.filter((x) => x !== p); Object.keys(db.docs).forEach((k) => { if (k.startsWith(p.id + ':')) delete db.docs[k]; }); persist(); return { ok: true }; }
      if (body.title !== undefined) { if (!String(body.title).trim()) throw err('title_needed', 400); p.title = String(body.title).trim().slice(0, 120); }
      if (body.kind) p.kind = body.kind;
      if (body.logline !== undefined) p.logline = String(body.logline).slice(0, 600);
      p.updated_at = Date.now(); persist(); return { project: p };
    }
    if ((m = path.match(/^\/api\/projects\/(\d+)\/docs\/([a-z]+)$/))) {
      const p = db.projects.find((x) => x.id === Number(m[1]));
      if (!p) throw err('not_found', 404);
      const k = p.id + ':' + m[2];
      if (method === 'GET') return db.docs[k] || { data: null, version: 0 };
      const cur = db.docs[k];
      const version = (cur ? cur.version : 0) + 1;
      db.docs[k] = { data: body.data, version, updated_at: Date.now() };
      p.updated_at = Date.now();
      if (body.meta && m[2] === 'script') { p.pages = body.meta.pages || 0; p.scenes = body.meta.scenes || 0; }
      persist(); return { ok: true, version };
    }
    if (path === '/api/planner') return { projects: db.projects.map((p) => ({ ...p, docs: Object.fromEntries(['script', 'breakdown', 'schedule', 'contacts', 'post', 'postplan'].map((k) => [k, (db.docs[p.id + ':' + k] || {}).data]).filter(([, v]) => v)) })) };
    if ((m = path.match(/^\/api\/me\/docs\/([a-z]+)$/))) {
      const k = 'user:' + m[1];
      if (method === 'GET') return db.docs[k] || { data: null, version: 0 };
      const version = ((db.docs[k] || {}).version || 0) + 1;
      db.docs[k] = { data: body.data, version, updated_at: Date.now() }; persist(); return { ok: true, version };
    }
    if (/\/email$/.test(path)) throw err('email_unavailable', 503);
    if ((m = path.match(/^\/api\/projects\/(\d+)\/comments(?:\/(\d+)\/(resolve|delete))?$/))) {
      const k = m[1] + ':comments';
      const list = db.docs[k] || (db.docs[k] = { data: [], version: 1 });
      if (method === 'GET') return { comments: list.data };
      if (!m[2]) { if (!String(body.text || '').trim()) throw err('bad_request', 400); const c = { id: Date.now(), author: 'Demo', scene: body.scene || '', text: String(body.text).trim().slice(0, 2000), resolved: false, created_at: Date.now(), mine: true }; list.data.push(c); persist(); return { comment: c }; }
      const c = list.data.find((x) => String(x.id) === m[2]);
      if (m[3] === 'delete') list.data = list.data.filter((x) => x !== c); else if (c) c.resolved = body.resolved !== false;
      persist(); return { ok: true };
    }
    if (path === '/api/planner/shared') return { planners: [] };
    if (path === '/api/contracts/sign' && method === 'GET') return { requests: [] };
    if (/\/members|\/billing\/|\/planner\/shared\/|\/contracts\/sign/.test(path)) throw err('live_only', 400);
    if (path === '/api/export') return { projects: db.projects.map((p) => ({ ...p, docs: Object.fromEntries(Object.entries(db.docs).filter(([k]) => k.startsWith(p.id + ':')).map(([k, v]) => [k.split(':')[1], v.data])) })) };
    return { ok: true };
  }

  // Company workspace (team logins): the owner's user id, sent with every request. 0 = your own account.
  let ws = 0;
  try { ws = Number(localStorage.getItem('draaiboek_ws')) || 0; } catch (e) { /* storage off */ }
  const wsHeaders = (h) => (ws ? { ...h, 'X-Workspace': String(ws) } : h);
  // Removed from a team (or the owner's Pro ended) while working in it: back to your own account
  const lostWorkspace = (data) => { if (data && data.error === 'no_workspace' && ws) { Store.setWorkspace(0); location.hash = '#/'; location.reload(); } };

  async function request(method, path, body) {
    if (mode === 'local') return local(method, path, body);
    let r, data;
    // "starting" = the server is getting its database ready (e.g. right after an update) and did nothing yet:
    // safe to ask again, so wait a moment and retry a few times before showing an error
    for (let i = 0; ; i++) {
      try {
        r = await fetch(path, { method, credentials: 'same-origin', headers: wsHeaders(body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
      } catch (e) { throw err('network', 0); }
      data = null;
      try { data = await r.json(); } catch (e) { /* not JSON */ }
      if (r.status === 503 && data && data.error === 'starting' && i < 4) { await new Promise((ok) => setTimeout(ok, 1500 * (i + 1))); continue; }
      break;
    }
    if (!r.ok) { lostWorkspace(data); throw err((data && data.error) || 'generic', r.status, { data }); }
    return data;
  }

  const Store = {
    get mode() { return mode; },
    get workspace() { return ws; },
    setWorkspace(id) { ws = Number(id) || 0; try { if (ws) localStorage.setItem('draaiboek_ws', String(ws)); else localStorage.removeItem('draaiboek_ws'); } catch (e) { /* storage off */ } },
    // Team logins (managed by the owner) and the activity feed
    team: () => request('GET', '/api/team'),
    addTeamMember: (email, role, name) => request('POST', '/api/team', { email, role, name }),
    removeTeamMember: (email) => request('POST', '/api/team/remove', { email }),
    leaveTeam: (owner) => request('POST', '/api/team/remove', { owner }),
    activity: () => (mode === 'local' ? Promise.resolve({ items: [], unread: 0 }) : request('GET', '/api/activity')),
    activitySeen: () => (mode === 'local' ? Promise.resolve() : request('POST', '/api/activity', {})),
    // Works out whether a Draaiboek server is there. Returns the signed-in user or null.
    async start() {
      try {
        // A server that is there but busy (e.g. upgrading its database right after an update) answers 5xx:
        // wait and ask again, and never fall back to the browser-only demo for that.
        for (let i = 0; ; i++) {
          const r = await fetch('/api/me', { credentials: 'same-origin' });
          // Right after an update the server upgrades its database for a moment: keep asking for about 40 seconds
          if (r.status >= 500) { if (i < 8) { await new Promise((ok) => setTimeout(ok, Math.min(6000, 1500 * (i + 1)))); continue; } return { serverDown: true }; }
          const type = r.headers.get('Content-Type') || '';
          if (!type.includes('application/json')) throw new Error('no server');
          if (r.status === 401) return null;
          if (!r.ok) throw new Error('no server');
          return await r.json();
        }
      } catch (e) {
        mode = 'local';
        return { name: 'Demo', email: '', plan: 'pro', local: true, limits: { projects: null }, payments: false, prices: {} };
      }
    },
    adminOverview: () => request('GET', '/api/admin/overview'),
    adminUsers: (q) => request('GET', '/api/admin/users?q=' + encodeURIComponent(q || '')).then((r) => r.users),
    adminAction: (id, action, days, extra) => request('POST', '/api/admin/users/' + id, { action, days, ...(extra || {}) }),
    register: (b) => request('POST', '/api/register', b),
    login: (b) => request('POST', '/api/login', b),
    logout: () => request('POST', '/api/logout', {}),
    deleteAccount: (password) => request('POST', '/api/me/delete', { password }),
    setLang: (lang) => (mode === 'server' ? request('POST', '/api/me/lang', { lang }).catch(() => {}) : Promise.resolve()),
    projects: () => request('GET', '/api/projects').then((r) => r.projects),
    createProject: (b) => request('POST', '/api/projects', b).then((r) => r.project),
    updateProject: (id, b) => request('POST', '/api/projects/' + id, b).then((r) => r.project),
    deleteProject: (id) => request('POST', `/api/projects/${id}/delete`, {}),
    project: (id) => request('GET', '/api/projects/' + id).then((r) => r.project),
    loadDoc: (id, kind) => request('GET', `/api/projects/${id}/docs/${kind}`),
    saveDoc: (id, kind, data, version, meta, force) => request('POST', `/api/projects/${id}/docs/${kind}`, { data, version, meta, force }),
    exportAll: () => request('GET', '/api/export'),
    planner: () => request('GET', '/api/planner').then((r) => r.projects),
    sharedPlanners: () => request('GET', '/api/planner/shared').then((r) => r.planners),
    // Contracts out for signing
    signRequests: () => request('GET', '/api/contracts/sign').then((r) => r.requests || []),
    sendForSigning: (b) => request('POST', '/api/contracts/sign', b),
    signedCopy: (token) => request('GET', '/api/contracts/sign/' + token).then((r) => r.request),
    cancelSigning: (token) => request('POST', `/api/contracts/sign/${token}/cancel`, {}),
    planRequests: () => (mode === 'local' ? Promise.resolve([]) : request('GET', '/api/planner/requests').then((r) => r.requests)),
    createRequest: (payload) => request('POST', '/api/planner/requests', payload),
    sharedPlanner: (owner) => request('GET', '/api/planner/shared/' + owner),
    loadUserDoc: (kind) => request('GET', '/api/me/docs/' + kind),
    saveUserDoc: (kind, data, version) => request('POST', '/api/me/docs/' + kind, { data, version }),
    emailSheet: (id, payload) => request('POST', `/api/projects/${id}/email`, payload),
    members: (id) => request('GET', `/api/projects/${id}/members`),
    addMember: (id, email, role) => request('POST', `/api/projects/${id}/members`, { email, role }),
    removeMember: (id, email) => request('POST', `/api/projects/${id}/members/remove`, { email }),
    comments: (id) => request('GET', `/api/projects/${id}/comments`).then((r) => r.comments),
    addComment: (id, scene, text) => request('POST', `/api/projects/${id}/comments`, { scene, text }).then((r) => r.comment),
    resolveComment: (id, cid, resolved) => request('POST', `/api/projects/${id}/comments/${cid}/resolve`, { resolved }),
    deleteComment: (id, cid) => request('POST', `/api/projects/${id}/comments/${cid}/delete`, {}),
    checkout: (choice) => request('POST', '/api/billing/checkout', choice), // { plan, period, cur, seats }
    cancelPlan: () => request('POST', '/api/billing/cancel', {}),
    // Images: on the server they go to file storage; in local mode they stay inside the document as small data URLs
    async uploadImage(id, blob) {
      if (mode === 'local') return new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
      let r;
      try { r = await fetch(`/api/projects/${id}/files`, { method: 'POST', credentials: 'same-origin', headers: wsHeaders({ 'Content-Type': blob.type || 'image/jpeg' }), body: blob }); }
      catch (e) { throw err('network', 0); }
      const data = await r.json().catch(() => null);
      if (!r.ok) throw err((data && data.error) || 'generic', r.status);
      return data.name;
    },
    // Company files (PDF or image): server file storage, or a data URL inside the document in local mode
    async uploadUserFile(blob) {
      if (mode === 'local') { if (blob.size > 1500000) throw err('too_large', 413); return new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); }); }
      let r;
      try { r = await fetch('/api/me/files', { method: 'POST', credentials: 'same-origin', headers: wsHeaders({ 'Content-Type': blob.type || 'application/octet-stream' }), body: blob }); }
      catch (e) { throw err('network', 0); }
      const data = await r.json().catch(() => null);
      if (!r.ok) throw err((data && data.error) || 'generic', r.status);
      return data.name;
    },
    userFileUrl: (name) => (!name ? '' : name.startsWith('data:') ? name : `/api/me/files/${name}${ws ? '?ws=' + ws : ''}`), // links can't send headers
    deleteUserFile: (name) => (mode === 'local' || !name || name.startsWith('data:') ? Promise.resolve() : request('POST', `/api/me/files/${name}/delete`, {}).catch(() => {})),
    imageUrl: (id, name) => (!name ? '' : name.startsWith('data:') ? name : `/api/projects/${id}/files/${name}`),
    deleteImage: (id, name) => (mode === 'local' || !name || name.startsWith('data:') ? Promise.resolve() : request('POST', `/api/projects/${id}/files/${name}/delete`, {}).catch(() => {})),
  };
  window.Store = Store;
})();
