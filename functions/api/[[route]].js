// Cloudflare Pages Function: every /api/<route> request (except /api/prequal) goes to the shared handler.
import { bind } from '../../lib/env.js';
import { handle } from '../../api/app.js';

export async function onRequest({ request, env }) {
  bind(env);
  return handle(request);
}
