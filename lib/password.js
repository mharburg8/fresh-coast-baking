// Password hashing with scrypt (node:crypto). Stored as scrypt$N$salt$hash.
import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto';

const run = (pw, salt, n) => new Promise((res, rej) =>
  scrypt(pw, salt, 64, { N: n, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k))));

export async function hash(pw) {
  const salt = randomBytes(16);
  const n = 16384;
  return `scrypt$${n}$${salt.toString('base64')}$${(await run(pw, salt, n)).toString('base64')}`;
}
export async function check(pw, stored) {
  const [alg, n, salt, h] = String(stored || '').split('$');
  if (alg !== 'scrypt') { await run(String(pw), 'x', 16384); return false; }
  const got = await run(String(pw), Buffer.from(salt, 'base64'), Number(n));
  const want = Buffer.from(h, 'base64');
  return got.length === want.length && timingSafeEqual(got, want);
}
export const tempPassword = () =>
  randomBytes(9).toString('base64').replace(/[+/=]/g, '').slice(0, 12) + '-' + randomBytes(2).toString('hex');
