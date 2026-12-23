// Cloudflare Pages passes settings and bindings in context.env. Copy the text settings into process.env so the
// shared code reads them the same way it does locally, and keep the bindings (R2 bucket) for storage.js.
let current = {};
export function bind(env = {}) {
  current = env;
  globalThis.process ??= { env: {} };
  process.env ??= {};
  for (const [k, v] of Object.entries(env)) if (typeof v === 'string') process.env[k] = v;
  process.env.FC_HOSTED = '1';
}
export const bindings = () => current;
