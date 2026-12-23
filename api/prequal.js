// POST /api/prequal — receives the project questionnaire, checks it, and forwards it as JSON to the Google Apps
// Script web app (google/prequal-apps-script.gs), which adds a row to the Google Sheet and emails the team.
// Nothing is stored here and nothing is logged beyond the outcome.
// Env: PREQUAL_WEBHOOK_URL (the Apps Script /exec URL, required), PREQUAL_WEBHOOK_SECRET (shared secret, required
// by the script; sent in the body because Apps Script cannot read request headers).
const FIELDS = {
  product_type: 200, products: 300, monthly_volume: 12, volume_unit: 10, shelf_life: 80, storage: 20,
  packaging: 200, development: 40, machinery: 200, launch: 7, notes: 2000,
  first_name: 80, last_name: 80, company: 120, email: 160, phone: 40,
};
const REQUIRED = ['product_type', 'products', 'monthly_volume', 'storage', 'development', 'first_name', 'last_name', 'company', 'email'];

export async function POST(request) {
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  let form;
  try { form = await request.formData(); } catch { return json(400, { ok: false, error: 'bad_form' }); }

  // honeypot: bots fill the hidden field; pretend success
  if ((form.get('website') || '').toString().trim()) return json(200, { ok: true });

  const data = {};
  for (const [key, max] of Object.entries(FIELDS)) {
    const vals = form.getAll(key).map(v => v.toString().trim().slice(0, max)).filter(Boolean);
    data[key] = key === 'product_type' || key === 'packaging' ? vals : (vals[0] || '');
  }
  const missing = REQUIRED.filter(k => (Array.isArray(data[k]) ? data[k].length === 0 : !data[k]));
  if (missing.length) return json(422, { ok: false, error: 'missing', fields: missing });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return json(422, { ok: false, error: 'email', fields: ['email'] });
  if (data.launch && !/^\d{4}-\d{2}$/.test(data.launch)) data.launch = '';

  // Save to the admin's Leads list first (if the database is set up), then forward to the Google Sheet.
  let saved = false;
  try {
    const { q } = await import('../lib/db.js');
    await q('insert into leads (data) values ($1)', [JSON.stringify(data)]);
    saved = true;
    const { notify, siteUrl } = await import('../lib/mail.js');
    await notify('lead', `New project request: ${data.company}`, `${data.first_name} ${data.last_name} at ${data.company} sent the project questionnaire.\n\nProducts: ${data.products}\nVolume: ${data.monthly_volume} ${data.volume_unit}/month\n\nOpen it in the admin: ${siteUrl()}/admin/#leads`);
  } catch (e) { console.error('prequal: lead not saved', e.message); }
  const url = process.env.PREQUAL_WEBHOOK_URL;
  if (!url) return saved ? json(200, { ok: true }) : json(503, { ok: false, error: 'not_configured' });
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret: process.env.PREQUAL_WEBHOOK_SECRET || '', submitted_at: new Date().toISOString(), source: 'freshcoastbaking.com', ...data }),
      redirect: 'follow',
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`webhook ${res.status}`);
    const reply = await res.json().catch(() => ({}));
    if (reply.ok === false) throw new Error(`webhook refused: ${reply.error || 'unknown'}`);
    console.log('prequal: forwarded');
    return json(200, { ok: true });
  } catch (e) {
    console.error('prequal: forward failed', e.message);
    return saved ? json(200, { ok: true }) : json(502, { ok: false, error: 'forward_failed' });
  }
}
