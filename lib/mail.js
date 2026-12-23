// Email through Resend (RESEND_API_KEY + MAIL_FROM). Without a key, emails are logged (subject only) and skipped.
import { q } from './db.js';

export async function send(to, subject, text) {
  const key = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM;
  if (!key || !from) { console.log(`mail skipped (not set up): "${subject}" to ${Array.isArray(to) ? to.length : 1} recipient(s)`); return false; }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: Array.isArray(to) ? to : [to], subject, text }),
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) console.log(`mail failed: ${r.status}`);
    return r.ok;
  } catch { console.log('mail failed: network'); return false; }
}

// pref: 'feedback' | 'ready' | 'published' | 'lead'. exceptId: don't email the person who did it.
export async function notify(pref, subject, text, exceptId = null) {
  const rows = await q(`select id, email from users where active and coalesce((notify->>$1)::boolean, true)`, [pref]);
  const to = rows.filter(r => r.id !== exceptId).map(r => r.email);
  if (to.length) await send(to, subject, text);
}

export const siteUrl = () => process.env.SITE_URL || 'https://freshcoastbaking.com';
export const devUrl = () => process.env.DEV_URL || 'https://dev.freshcoastbaking.com';
