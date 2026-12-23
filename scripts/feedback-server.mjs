// Local server that acts like the dev site (dev.freshcoastbaking.com) on this Mac only:
// serves dist/ (built with FC_SITE=dev, so the feedback bubble and edit overlay are on), runs the same /api handlers
// Vercel runs (database in .data/pg, uploads in .data/uploads), and serves /uploads/.
// Run: npm run review   (then open http://127.0.0.1:4321, sign in at /admin/login/)
// First login: node scripts/admin-user.mjs add you@example.com "Your name" admin
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from '../api/app.js';
import { POST as prequal } from '../api/prequal.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', 'dist');
const UPLOADS = path.resolve(here, '..', process.env.FC_DATA_DIR || '.data', 'uploads');
const PORT = Number(process.env.PORT || 4321);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain' };

const readBody = req => new Promise((res, rej) => { const chunks = []; let n = 0;
  req.on('data', c => { n += c.length; if (n > 5e6) { req.destroy(); rej(new Error('too big')); } else chunks.push(c); });
  req.on('end', () => res(Buffer.concat(chunks))); req.on('error', rej); });

async function api(req, res, url) {
  const buf = ['GET', 'HEAD'].includes(req.method) ? undefined : await readBody(req).catch(() => null);
  if (buf === null) { res.writeHead(413); return res.end(); }
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  const request = new Request(`http://127.0.0.1:${PORT}${req.url}`, { method: req.method, headers, body: buf });
  const out = url.pathname === '/api/prequal' ? await prequal(request) : await handle(request);
  const h = {}; out.headers.forEach((v, k) => { h[k] = v; });
  res.writeHead(out.status, h);
  res.end(Buffer.from(await out.arrayBuffer()));
}

function sendFile(req, res, file) {
  const ext = path.extname(file).toLowerCase(); const type = TYPES[ext] || 'application/octet-stream';
  const size = fs.statSync(file).size; const range = req.headers.range;
  if (range) {
    const [a, b] = range.replace('bytes=', '').split('-'); const start = Number(a), end = b ? Number(b) : size - 1;
    res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${start}-${end}/${size}`, 'accept-ranges': 'bytes', 'content-length': end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'content-type': type, 'content-length': size, 'accept-ranges': 'bytes', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    const base = url.pathname.startsWith('/uploads/') ? UPLOADS : ROOT;
    let p = decodeURIComponent(url.pathname.replace(/^\/uploads/, ''));
    if (p.endsWith('/')) p += 'index.html';
    let file = path.join(base, p);
    if (!file.startsWith(base)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
    return sendFile(req, res, file);
  } catch (e) {
    console.log(`server error: ${e.message}`);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Local dev site + admin: http://127.0.0.1:${PORT}  (admin: /admin/)`));
