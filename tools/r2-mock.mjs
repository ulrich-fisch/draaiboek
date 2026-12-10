// A tiny in-memory stand-in for a Cloudflare R2 bucket (put/get/head/delete/list, ranged reads, multipart uploads),
// used by tools/dev-server.mjs and tools/test-worker.mjs.
const bytesOf = async (v) => (v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(await new Response(v).arrayBuffer()));
export function makeBucket() {
  const store = new Map(), uploads = new Map();
  const view = (key, e, range) => {
    let body = e.body, r;
    if (range) { const off = range.offset || 0, len = range.length ?? (e.body.length - off); body = e.body.slice(off, off + len); r = { offset: off, length: body.length }; }
    return { key, body, size: e.body.length, range: r, httpMetadata: e.httpMetadata, httpEtag: '"mock"' };
  };
  return {
    store,
    put: async (k, v, o = {}) => { store.set(k, { body: await bytesOf(v), httpMetadata: o.httpMetadata }); return { key: k }; },
    get: async (k, o = {}) => { const e = store.get(k); return e ? view(k, e, o.range) : null; },
    head: async (k) => { const e = store.get(k); return e ? { key: k, size: e.body.length, httpMetadata: e.httpMetadata } : null; },
    delete: async (k) => { [].concat(k).forEach((x) => store.delete(x)); },
    list: async ({ prefix }) => ({ objects: [...store.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }),
    createMultipartUpload: async (k, o = {}) => { const id = 'up' + Math.random().toString(36).slice(2); uploads.set(id, { k, parts: new Map(), httpMetadata: o.httpMetadata }); return { key: k, uploadId: id }; },
    resumeMultipartUpload: (k, id) => ({
      key: k, uploadId: id,
      uploadPart: async (n, v) => { const up = uploads.get(id); if (!up) throw new Error('no such upload'); up.parts.set(n, await bytesOf(v)); return { partNumber: n, etag: 'etag' + n }; },
      complete: async (parts) => {
        const up = uploads.get(id); if (!up) throw new Error('no such upload');
        const bufs = parts.map((p) => up.parts.get(p.partNumber)); const out = new Uint8Array(bufs.reduce((a, b) => a + b.length, 0));
        let o = 0; bufs.forEach((b) => { out.set(b, o); o += b.length; });
        store.set(k, { body: out, httpMetadata: up.httpMetadata }); uploads.delete(id);
        return { key: k, size: out.length, httpEtag: '"mock"' };
      },
      abort: async () => { uploads.delete(id); },
    }),
  };
}
