// Cloudflare Worker for freshcoastbaking.com (worker "fresh-coast-baking", built from main) and the dev copy
// dev.freshcoastbaking.com (worker "fresh-coast-baking-dev", built from dev, FC_SITE=dev).
// Routes: /api/prequal → questionnaire; /api/* → admin API; /uploads/* → owners' photos in R2; everything else →
// the built site (ASSETS). On the dev copy every page except /admin/ needs a signed-in session.
import { bind } from '../lib/env.js';
import { handle } from '../api/app.js';
import { POST as prequal } from '../api/prequal.js';
import { verify, readCookie } from '../lib/session.js';

const OPEN_ON_DEV = /^\/(admin\/|favicon)/;

async function upload(request, env, key) {
  if (!/^owner-uploads\/[a-z0-9.-]+$/.test(key) || !env.UPLOADS) return new Response('Not found', { status: 404 });
  const range = request.headers.get('range');
  const obj = await env.UPLOADS.get(key, range ? { range: request.headers } : undefined);
  if (!obj) return new Response('Not found', { status: 404 });
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  headers.set('accept-ranges', 'bytes');
  headers.set('x-content-type-options', 'nosniff');
  if (range && obj.range) {
    const start = obj.range.offset ?? 0, len = obj.range.length ?? obj.size - start;
    headers.set('content-range', `bytes ${start}-${start + len - 1}/${obj.size}`);
    return new Response(obj.body, { status: 206, headers });
  }
  return new Response(obj.body, { headers });
}

export default {
  async fetch(request, env) {
    bind(env);
    const url = new URL(request.url);
    if (url.hostname === 'www.freshcoastbaking.com') {
      return Response.redirect(`https://freshcoastbaking.com${url.pathname}${url.search}`, 301);
    }
    if (url.pathname === '/api/prequal') {
      return request.method === 'POST' ? prequal(request) : new Response('Method not allowed', { status: 405 });
    }
    if (url.pathname.startsWith('/api/')) return handle(request);
    if (url.pathname.startsWith('/uploads/')) return upload(request, env, url.pathname.slice('/uploads/'.length));

    const isDev = env.FC_SITE === 'dev';
    if (isDev && !OPEN_ON_DEV.test(url.pathname)) {
      const session = await verify(readCookie(request.headers.get('cookie')));
      if (!session) {
        const site = env.SITE_URL || 'https://freshcoastbaking.com';
        return Response.redirect(`${site}/admin/login/?next=${encodeURIComponent(url.href)}`, 302);
      }
    }
    const res = await env.ASSETS.fetch(request);
    if (!isDev && !url.hostname.endsWith('.workers.dev')) return res;
    if (!isDev) { const o = new Response(res.body, res); o.headers.set('x-robots-tag', 'noindex, nofollow'); return o; }
    const out = new Response(res.body, res);
    out.headers.set('x-robots-tag', 'noindex, nofollow');
    out.headers.set('cache-control', 'private, no-store');
    return out;
  },
};
