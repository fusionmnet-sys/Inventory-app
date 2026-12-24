// The hub: scales send weights here, and the dashboard reads them. No packages needed.
// Run: npm run hub       Settings: PORT, HOST, DATA_DIR, DEVICE_KEY (see README)
import { createServer } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emptyState, ingest, act } from '../dashboard/js/model.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const PUBLIC = ['dashboard', 'v2'].map((d) => join(ROOT, d) + sep);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
const digest = (s) => createHash('sha256').update(s).digest();

function readOr(file, fallback) { try { return readFileSync(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; return fallback; } }

export function createHub({ dataDir, deviceKey, clock = Date.now }) {
  mkdirSync(dataDir, { recursive: true });
  const file = join(dataDir, 'line.json'); const saved = readOr(file, null);
  // A damaged file stops the hub here on purpose, so it is never written over with nothing.
  let state = saved === null ? emptyState() : JSON.parse(saved);
  if (state.app !== 'kitchen-line' || state.version !== 1) throw new Error(`${file} is not from this app.`);
  const keyFile = join(dataDir, 'device-key.txt'); let key = deviceKey || readOr(keyFile, '').trim();
  if (!key) { key = randomBytes(18).toString('base64url'); writeFileSync(keyFile, key + '\n', { mode: 0o600 }); }
  const want = digest(`Bearer ${key}`);

  let dirty = false;
  function save() { writeFileSync(file + '.new', JSON.stringify(state)); renameSync(file + '.new', file); dirty = false; }
  const timer = setInterval(() => { if (dirty) try { save(); } catch (e) { console.error('Could not save:', e.message); } }, 5000); timer.unref();

  const send = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(JSON.stringify(body)); };
  async function body(req) {
    // Asking for JSON also stops other websites from posting here through someone's browser.
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return { status: 415, error: 'Send JSON, with content-type application/json.' };
    let size = 0; const parts = []; for await (const c of req) { size += c.length; if (size > 64 * 1024) return { status: 413, error: 'Too much at once.' }; parts.push(c); }
    try { return { value: JSON.parse(Buffer.concat(parts).toString('utf8')) }; } catch { return { status: 400, error: 'That is not JSON.' }; }
  }
  async function api(req, res, path) {
    if (path === '/api/state' && req.method === 'GET') return send(res, 200, { state, now: clock() });
    if (path === '/api/readings' && req.method === 'POST') {
      if (!timingSafeEqual(digest(req.headers.authorization ?? ''), want)) return send(res, 401, { ok: false, error: 'Wrong or missing device key.' });
      const b = await body(req); if (b.error) return send(res, b.status, { ok: false, error: b.error });
      const r = ingest(state, Array.isArray(b.value) ? b.value : [b.value], clock()); if (!r.ok) return send(res, 400, r);
      state = r.state; dirty = true; return send(res, 200, { ok: true });
    }
    if (path === '/api/actions' && req.method === 'POST') {
      const b = await body(req); if (b.error) return send(res, b.status, { ok: false, error: b.error });
      const { state: next, ...r } = act(state, b.value, clock()); if (!r.ok) return send(res, 400, r);
      const old = state; state = next; try { save(); } catch (e) { state = old; throw e; }
      return send(res, 200, r);
    }
    return send(res, 404, { ok: false, error: 'No such address.' });
  }
  async function page(req, res, path) {
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
    if (path === '/' || path === '/dashboard') { res.writeHead(302, { location: '/dashboard/' }).end(); return; }
    const target = resolve(ROOT, '.' + (path.endsWith('/') ? path + 'index.html' : path));
    try {
      if (!PUBLIC.some((p) => target.startsWith(p))) throw new Error('private');
      const data = await readFile(target);
      res.writeHead(200, { 'content-type': TYPES[extname(target)] ?? 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' }); res.end(req.method === 'HEAD' ? undefined : data);
    } catch { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); }
  }
  const server = createServer(async (req, res) => {
    try {
      let path; try { path = decodeURIComponent(new URL(req.url, 'http://hub').pathname); } catch { res.writeHead(400).end(); return; }
      await (path.startsWith('/api/') ? api : page)(req, res, path);
    } catch (e) { console.error(e); if (!res.headersSent) send(res, 500, { ok: false, error: 'The hub had a problem and did not save that.' }); else res.end(); }
  });
  return { server, key, stop() { clearInterval(timer); if (dirty) save(); server.close(); server.closeAllConnections(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8080); const host = process.env.HOST || '127.0.0.1'; const dataDir = process.env.DATA_DIR || join(ROOT, 'data');
  const hub = createHub({ dataDir, deviceKey: process.env.DEVICE_KEY });
  hub.server.listen(port, host, () => {
    console.log(`Dashboard: http://${host === '0.0.0.0' ? 'localhost' : host}:${port}/dashboard/`);
    console.log(process.env.DEVICE_KEY ? 'Device key: from DEVICE_KEY' : `Device key: in ${join(dataDir, 'device-key.txt')}`);
    if (host === '127.0.0.1') console.log('Only this computer can connect. To let scales in, start with HOST=0.0.0.0');
  });
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { hub.stop(); process.exit(0); });
}
