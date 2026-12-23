// Serves owners' uploaded photos and videos from the R2 bucket (binding UPLOADS), with range support for video.
export async function onRequestGet({ request, env, params }) {
  const key = (Array.isArray(params.path) ? params.path.join('/') : String(params.path || ''));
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
