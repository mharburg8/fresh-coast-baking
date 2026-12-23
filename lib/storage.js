// Uploaded photos and videos. On Cloudflare they go to the R2 bucket bound as UPLOADS; locally to .data/uploads.
// Either way the page uses /uploads/owner-uploads/<name>, served by functions/uploads/[[path]].js (or the local server).
import { randomBytes } from 'node:crypto';
import { bindings } from './env.js';

// Photos are shrunk in the browser first; these are the hard limits.
export const TYPES = { 'image/jpeg': ['jpg', 15e6], 'image/png': ['png', 15e6], 'image/webp': ['webp', 15e6], 'video/mp4': ['mp4', 50e6] };

export async function save(buf, type, filename = '') {
  const [ext] = TYPES[type];
  const base = String(filename).toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'upload';
  const name = `owner-uploads/${base}-${randomBytes(4).toString('hex')}.${ext}`;
  const r2 = bindings().UPLOADS;
  if (r2) {
    await r2.put(name, buf, { httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000, immutable' } });
    return `/uploads/${name}`;
  }
  const fs = await import('node:fs');
  const dir = `${process.env.FC_DATA_DIR || '.data'}/uploads/owner-uploads`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(`${process.env.FC_DATA_DIR || '.data'}/uploads/${name}`, buf);
  return `/uploads/${name}`;
}
