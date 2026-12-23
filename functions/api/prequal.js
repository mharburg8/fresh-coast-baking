// Cloudflare Pages Function for the project questionnaire (logic in api/prequal.js).
import { bind } from '../../lib/env.js';
import { POST } from '../../api/prequal.js';

export async function onRequestPost({ request, env }) {
  bind(env);
  return POST(request);
}
