// Serves a built SPA (apps/web/dist) and proxies /api to the backend. No dependencies.
// Usage: WEB_PORT=9879 API_URL=http://127.0.0.1:9878 [ADMIN_DIST=apps/admin/dist] [DOWNLOADS_DIR=~/gym-downloads]
//          node scripts/serve-web.mjs [distDir]
// /downloads/<file> serves real files from DOWNLOADS_DIR (e.g. DTGym.apk) and 404s otherwise.
import { createReadStream, statSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(process.argv[2] ?? join(fileURLToPath(new URL('.', import.meta.url)), '../apps/web/dist'));
const port = Number(process.env.WEB_PORT ?? 9879);
const host = process.env.WEB_HOST ?? '0.0.0.0';
const api = new URL(process.env.API_URL ?? 'http://127.0.0.1:9878');
const ADMIN_PREFIX = '/admin';
const adminRoot = process.env.ADMIN_DIST ? resolve(process.env.ADMIN_DIST) : null;
const DOWNLOADS_PREFIX = '/downloads/';
const downloadsRoot = process.env.DOWNLOADS_DIR ? resolve(process.env.DOWNLOADS_DIR) : null;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
  '.apk': 'application/vnd.android.package-archive',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
};

function proxy(req, res) {
  const upstream = request(
    { host: api.hostname, port: api.port, method: req.method, path: req.url, headers: { ...req.headers, host: api.host } },
    (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res); // streams SSE and Range responses as they arrive
    },
  );
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ success: false, error: 'Backend unavailable' }));
  });
  req.pipe(upstream);
}

function fileFor(dir, urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const candidate = normalize(join(dir, decoded));
  if (candidate !== dir && !candidate.startsWith(dir + sep)) return null; // path traversal
  try {
    if (statSync(candidate).isFile()) return candidate;
  } catch { /* fall through to SPA index */ }
  return join(dir, 'index.html');
}

/** Picks the SPA for a path: /admin/* → admin build (when configured), everything else → member site. */
function resolveFile(url) {
  const path = url.split('?')[0];
  if (adminRoot && (path === ADMIN_PREFIX || path.startsWith(`${ADMIN_PREFIX}/`))) {
    return fileFor(adminRoot, path.slice(ADMIN_PREFIX.length) || '/');
  }
  return fileFor(root, path);
}

/** A real file under DOWNLOADS_DIR, or null (never falls back to the SPA). */
function downloadFile(url) {
  if (!downloadsRoot) return null;
  const name = decodeURIComponent(url.split('?')[0].slice(DOWNLOADS_PREFIX.length));
  if (!/^[A-Za-z0-9._-]+$/.test(name)) return null;
  const file = join(downloadsRoot, name);
  try { return statSync(file).isFile() ? { file, size: statSync(file).size } : null; } catch { return null; }
}

createServer((req, res) => {
  if (req.url?.startsWith('/api/')) return proxy(req, res);
  if (req.url?.startsWith(DOWNLOADS_PREFIX)) {
    let dl = null;
    try { dl = downloadFile(req.url); } catch { dl = null; }
    if (!dl) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not available yet.');
      return;
    }
    res.writeHead(200, {
      'content-type': TYPES[extname(dl.file)] ?? 'application/octet-stream',
      'content-length': dl.size,
      'content-disposition': `attachment; filename="${dl.file.split(sep).pop()}"`,
      'cache-control': 'no-cache',
      'x-content-type-options': 'nosniff',
    });
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(dl.file).on('error', () => res.end()).pipe(res);
    return;
  }
  let file;
  try { file = resolveFile(req.url ?? '/'); } catch { file = null; }
  if (!file) {
    res.writeHead(400).end();
    return;
  }
  const isAsset = file.includes(`${sep}assets${sep}`);
  let size = null;
  try { size = statSync(file).size; } catch { size = null; }
  res.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    ...(size !== null ? { 'content-length': size } : {}),
  });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(file).on('error', () => res.end()).pipe(res);
}).listen(port, host, () => process.stdout.write(`web on http://${host}:${port} -> ${api.href}\n`));
