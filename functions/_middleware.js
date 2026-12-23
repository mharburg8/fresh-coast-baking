// Runs before every request. Only the public addresses are open to everyone; every other address (the dev copy at
// dev.freshcoastbaking.com, and the per-deployment *.pages.dev links Cloudflare makes) needs a signed-in session.
// The API checks the session again on every call.
import { bind } from '../lib/env.js';
import { verify, readCookie } from '../lib/session.js';

const OPEN = /^\/(api\/|admin\/|uploads\/|favicon)/;

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const publicHosts = (env.PUBLIC_HOSTS || 'freshcoastbaking.com,www.freshcoastbaking.com,fresh-coast-baking.pages.dev').split(',').map(h => h.trim());
  if (publicHosts.includes(url.hostname) || OPEN.test(url.pathname)) return next();
  bind(env);
  const session = await verify(readCookie(request.headers.get('cookie')));
  if (!session) {
    const site = env.SITE_URL || 'https://freshcoastbaking.com';
    return Response.redirect(`${site}/admin/login/?next=${encodeURIComponent(url.href)}`, 302);
  }
  const res = await next();
  const out = new Response(res.body, res);
  out.headers.set('x-robots-tag', 'noindex, nofollow');
  out.headers.set('cache-control', 'private, no-store');
  return out;
}
