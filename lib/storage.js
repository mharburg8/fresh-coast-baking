// Uploaded photos and videos: Vercel Blob when BLOB_READ_WRITE_TOKEN is set; .data/uploads locally (served at /uploads/).
import { randomBytes } from 'node:crypto';

// Vercel caps a function's request body at 4.5 MB: the bubble shrinks photos before upload; videos must be under 4.4 MB.
export const TYPES = { 'image/jpeg': ['jpg', 4.4e6], 'image/png': ['png', 4.4e6], 'image/webp': ['webp', 4.4e6], 'video/mp4': ['mp4', 4.4e6] };

export async function save(buf, type, filename = '') {
  const [ext] = TYPES[type];
  const base = String(filename).toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'upload';
  const name = `owner-uploads/${base}-${randomBytes(4).toString('hex')}.${ext}`;
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = await import('@vercel/blob');
    const b = await put(name, buf, { access: 'public', contentType: type, addRandomSuffix: false });
    return b.url;
  }
  const fs = await import('node:fs');
  const dir = `${process.env.FC_DATA_DIR || '.data'}/uploads/owner-uploads`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(`${process.env.FC_DATA_DIR || '.data'}/uploads/${name}`, buf);
  return `/uploads/${name}`;
}
