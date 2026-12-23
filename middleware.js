// Vercel Routing Middleware. Only the dev copy (dev.freshcoastbaking.com, or any preview deployment) is gated:
// a visitor without a valid session goes to the login page on the live domain. The live site passes straight through.
// The API checks the session again on every request (this is the first lock, not the only one).
import { next } from '@vercel/functions';
import { verify, readCookie } from './lib/session.js';

export const config = { matcher: ['/((?!api/|admin/|_vercel|favicon).*)'] };

export default async function middleware(request) {
  const url = new URL(request.url);
  const isDev = url.hostname.startsWith('dev.') || process.env.VERCEL_ENV === 'preview';
  if (!isDev) return next();
  const session = await verify(readCookie(request.headers.get('cookie')));
  if (session) return next({ headers: { 'x-robots-tag': 'noindex, nofollow' } });
  const site = process.env.SITE_URL || 'https://freshcoastbaking.com';
  const back = encodeURIComponent(url.href);
  return Response.redirect(`${site}/admin/login/?next=${back}`, 302);
}
