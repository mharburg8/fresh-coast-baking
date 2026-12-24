// The admin and dev-site API. On Cloudflare Pages, functions/api/[[route]].js calls handle(); locally scripts/feedback-server.mjs does.
// Contract: ops/ADMIN_SPEC.md. Never logs passwords, tokens or note text.
import { q, one, audit } from '../lib/db.js';
import { sign, verify, readCookie, cookieHeader, MAX_AGE } from '../lib/session.js';
import { hash, check, tempPassword } from '../lib/password.js';
import { send, notify, siteUrl, devUrl } from '../lib/mail.js';
import * as github from '../lib/github.js';
import { save, TYPES } from '../lib/storage.js';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const KINDS = { bug: 'Bug', change: 'Change this', idea: 'Idea', question: 'Question' };
const IMPORTANCE = { nice: 'Nice to have', needed: 'Needed', urgent: 'Urgent' };
const STATUSES = { new: 'New', in_progress: 'In progress', ready: 'Ready to review', published: 'Published', wont_do: "Won't do" };
const ROUTES = ['direct', 'claude', 'manual'];
const LEAD_STATUSES = ['new', 'contacted', 'quoted', 'won', 'lost'];
const NOTIFY_KEYS = ['feedback', 'ready', 'published', 'lead'];

const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
const ok = (body = {}, headers) => json(200, { ok: true, ...body }, headers);
const fail = (status, error, message) => json(status, { ok: false, error, message });
const clip = (v, n) => String(v ?? '').slice(0, n);
const sha256 = s => createHash('sha256').update(s).digest('hex');
const publicUser = u => u && ({ id: u.id, email: u.email, name: u.name, role: u.role, notify: u.notify, active: u.active, last_login_at: u.last_login_at, created_at: u.created_at });

async function body(request) {
  try { return await request.json(); } catch { return {}; }
}

async function currentUser(request) {
  const p = await verify(readCookie(request.headers.get('cookie')));
  if (!p) return null;
  const u = await one('select * from users where id = $1', [p.u]);
  if (!u || !u.active || u.session_version !== p.v) return null;
  return u;
}

async function startSession(u) {
  const token = await sign({ u: u.id, v: u.session_version, exp: Math.floor(Date.now() / 1000) + MAX_AGE });
  return { 'set-cookie': cookieHeader(token) };
}

// Mutations need our header and a same-site origin (the cookie is SameSite=Lax; this closes the rest).
function sameSite(request) {
  if (request.headers.get('x-fc') !== '1') return false;
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    const host = new URL(origin).hostname, own = new URL(request.url).hostname;
    const allowed = [own, 'freshcoastbaking.com', 'www.freshcoastbaking.com', 'dev.freshcoastbaking.com', '127.0.0.1', 'localhost'];
    return allowed.includes(host);
  } catch { return false; }
}

async function tooMany(keys) {
  for (const k of keys) {
    const r = await one(`select count(*)::int as n from login_attempts where key = $1 and at > now() - interval '15 minutes'`, [k]);
    if (r.n >= 10) return true;
  }
  return false;
}

// ---------------------------------------------------------------- feedback helpers
async function feedbackRows(where, params) {
  const items = await q(`select f.*, u.name as author, u.email as author_email from feedback f left join users u on u.id = f.user_id ${where} order by f.created_at desc limit 300`, params);
  if (!items.length) return [];
  const ids = items.map(i => i.id);
  const replies = await q(`select id, feedback_id, author, body, created_at from replies where feedback_id = any($1::int[]) order by created_at`, [ids]);
  const edits = await q(`select id, feedback_id, edit_key, type, value, old_value, status from edits where feedback_id = any($1::int[])`, [ids]);
  return items.map(i => ({ ...i, kind_label: KINDS[i.kind], importance_label: IMPORTANCE[i.importance], status_label: STATUSES[i.status],
    replies: replies.filter(r => r.feedback_id === i.id), edit: edits.find(e => e.feedback_id === i.id) || null }));
}

async function handToClaude(item, u) {
  const sent = await github.dispatchClaude({ feedback_id: item.id, kind: item.kind, importance: item.importance, comment: item.comment,
    page_path: item.page_path, selector: item.selector || '', element_label: item.element_label || '', element_text: item.element_text || '', author: u.name || 'Owner' });
  await q(`update feedback set status = 'in_progress', updated_at = now() where id = $1`, [item.id]);
  await q(`insert into replies (feedback_id, author, body) values ($1, 'Claude', $2)`, [item.id, sent
    ? 'Got it. I am working on this on the dev site and will reply here when it is ready to review.'
    : 'Queued for Claude. (The automatic hand-off is not switched on yet, so Mark will pick this up.)']);
}

// ---------------------------------------------------------------- routes
const routes = {
  // ---- auth
  async 'POST auth/login'(request) {
    const b = await body(request);
    const email = clip(b.email, 200).trim().toLowerCase(), ip = request.headers.get('cf-connecting-ip') || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local';
    if (await tooMany([`e:${email}`, `i:${ip}`])) return fail(429, 'slow_down', 'Too many tries. Please wait 15 minutes and try again, or reset your password.');
    const u = await one('select * from users where email = $1', [email]);
    const good = await check(clip(b.password, 200), u?.password_hash);
    if (!u || !good || !u.active) {
      await q('insert into login_attempts (key) values ($1), ($2)', [`e:${email}`, `i:${ip}`]);
      return fail(401, 'bad_login', 'That email and password don’t match. Check them and try again.');
    }
    await q('update users set last_login_at = now() where id = $1', [u.id]);
    await q('delete from login_attempts where key = $1', [`e:${email}`]);
    audit(u.id, 'login');
    return ok({ user: publicUser(u) }, await startSession(u));
  },
  async 'POST auth/logout'() { return ok({}, { 'set-cookie': cookieHeader('', 0) }); },
  async 'GET auth/me'(request, u) { return ok({ user: publicUser(u) }); },
  async 'POST auth/forgot'(request) {
    const b = await body(request);
    const u = await one('select * from users where email = $1 and active', [clip(b.email, 200).trim().toLowerCase()]);
    if (u) {
      const token = randomBytes(24).toString('base64url');
      await q(`update users set reset_hash = $1, reset_expires = now() + interval '1 hour' where id = $2`, [sha256(token), u.id]);
      await send(u.email, 'Reset your Fresh Coast website password',
        `Hi ${u.name || ''},\n\nUse this link within an hour to choose a new password:\n${siteUrl()}/admin/reset/?token=${token}\n\nIf you didn't ask for this, you can ignore this email.`);
      audit(u.id, 'password_reset_requested');
    }
    return ok({ message: 'If that email has an account, a reset link is on its way.' });
  },
  async 'POST auth/reset'(request) {
    const b = await body(request);
    const pw = clip(b.password, 200);
    if (pw.length < 10) return fail(422, 'weak', 'Use at least 10 characters.');
    const u = await one('select * from users where reset_hash = $1 and reset_expires > now() and active', [sha256(clip(b.token, 100))]);
    if (!u) return fail(400, 'bad_token', 'This reset link has expired or was already used. Ask for a new one.');
    const r = await one(`update users set password_hash = $1, reset_hash = null, reset_expires = null, session_version = session_version + 1 where id = $2 returning *`, [await hash(pw), u.id]);
    audit(u.id, 'password_reset');
    return ok({ user: publicUser(r) }, await startSession(r));
  },
  async 'POST auth/password'(request, u) {
    const b = await body(request);
    if (!(await check(clip(b.current, 200), u.password_hash))) return fail(401, 'bad_password', 'Your current password isn’t right.');
    const pw = clip(b.password, 200);
    if (pw.length < 10) return fail(422, 'weak', 'Use at least 10 characters.');
    const r = await one('update users set password_hash = $1, session_version = session_version + 1 where id = $2 returning *', [await hash(pw), u.id]);
    audit(u.id, 'password_changed');
    return ok({ user: publicUser(r) }, await startSession(r));
  },
  async 'PATCH me'(request, u) {
    const b = await body(request);
    const name = b.name !== undefined ? clip(b.name, 80).trim() : u.name;
    const notify = { ...u.notify };
    if (b.notify && typeof b.notify === 'object') for (const k of NOTIFY_KEYS) if (k in b.notify) notify[k] = Boolean(b.notify[k]);
    const r = await one('update users set name = $1, notify = $2 where id = $3 returning *', [name, JSON.stringify(notify), u.id]);
    return ok({ user: publicUser(r) });
  },

  // ---- feedback
  async 'GET feedback'(request, u) {
    const p = new URL(request.url).searchParams;
    const status = p.get('status') || 'open';
    const conds = [], params = [];
    if (status === 'open') conds.push(`f.status in ('new','in_progress','ready')`);
    else if (STATUSES[status]) { params.push(status); conds.push(`f.status = $${params.length}`); }
    if (p.get('mine') === '1') { params.push(u.id); conds.push(`f.user_id = $${params.length}`); }
    return ok({ items: await feedbackRows(conds.length ? `where ${conds.join(' and ')}` : '', params) });
  },
  async 'POST feedback'(request, u) {
    const b = await body(request);
    const kind = KINDS[b.kind] ? b.kind : 'change', importance = IMPORTANCE[b.importance] ? b.importance : 'nice';
    const editType = ['text', 'photo'].includes(b.edit_type) ? b.edit_type : null;
    const editKey = editType ? clip(b.edit_key, 200).trim() : null;
    let value = null;
    if (editType === 'text') value = clip(b.new_value, 4000);
    if (editType === 'photo') value = clip(b.photo_url, 500);
    if (editType && (!editKey || !/^[A-Za-z0-9_.-]+$/.test(editKey) || !value)) return fail(422, 'bad_edit', 'That edit is missing the new text or photo.');
    if (editType === 'photo' && !/^\/uploads\/owner-uploads\/[a-z0-9.-]+$/.test(value)) return fail(422, 'bad_photo', 'Please upload the photo again.');
    if (editType === 'photo' && /video/i.test(editKey) !== /\.mp4$/i.test(value)) return fail(422, 'bad_media', /video/i.test(editKey) ? 'This spot needs an MP4 video.' : 'This spot needs a photo.');
    let comment = clip(b.comment, 4000).trim();
    if (!comment && editType) comment = editType === 'text' ? 'Changed the text.' : 'Replaced the photo.';
    if (!comment) return fail(422, 'empty', 'Please describe what you’d like changed.');
    const recent = await one(`select count(*)::int as n from feedback where user_id = $1 and created_at > now() - interval '1 hour'`, [u.id]);
    if (recent.n >= 60) return fail(429, 'slow_down', 'That’s a lot of notes in one hour. Thank you! Please try again a little later.');
    const route = editType ? 'direct' : (ROUTES.includes(b.route) ? b.route : 'manual');
    const status = editType ? 'ready' : 'new';
    const vp = b.viewport && typeof b.viewport === 'object' ? { w: Number(b.viewport.w) || 0, h: Number(b.viewport.h) || 0 } : null;
    const item = await one(`insert into feedback (user_id, kind, importance, comment, page_path, selector, element_label, element_text, edit_key, edit_type, route, status, viewport)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning *`,
      [u.id, kind, importance, comment, clip(b.page_path, 300) || '/', clip(b.selector, 1000) || null, clip(b.element_label, 300) || null,
        clip(b.element_text, 300) || null, editKey, editType, route, status, vp ? JSON.stringify(vp) : null]);
    if (editType) await q('insert into edits (edit_key, type, value, feedback_id, user_id, old_value) values ($1,$2,$3,$4,$5,$6)', [editKey, editType, value, item.id, u.id, clip(b.old_value, 4000) || null]);
    if (route === 'claude') await handToClaude(item, u);
    audit(u.id, 'feedback_new', { id: item.id, kind, route });
    await notify('feedback', `New website note from ${u.name || u.email}: ${KINDS[kind]} (${IMPORTANCE[importance]})`,
      `${u.name || u.email} left a note on the dev site.\n\nOpen it in the admin: ${siteUrl()}/admin/#feedback-${item.id}`, u.id);
    return ok({ item: (await feedbackRows('where f.id = $1', [item.id]))[0] });
  },
  async 'PATCH feedback/:id'(request, u, id) {
    const b = await body(request);
    const f = await one('select * from feedback where id = $1', [id]);
    if (!f) return fail(404, 'not_found', 'That note no longer exists.');
    const status = STATUSES[b.status] ? b.status : f.status, route = ROUTES.includes(b.route) ? b.route : f.route;
    await q('update feedback set status = $1, route = $2, updated_at = now() where id = $3', [status, route, id]);
    if (route === 'claude' && f.route !== 'claude') await handToClaude(f, u);
    if (status !== f.status && f.user_id && f.user_id !== u.id) {
      const who = await one('select email, notify from users where id = $1 and active', [f.user_id]);
      if (who && (status !== 'ready' || who.notify?.ready !== false))
        await send(who.email, `Your website note is now: ${STATUSES[status]}`, `${u.name || 'Someone'} set your note to "${STATUSES[status]}".\n\n${siteUrl()}/admin/#feedback-${id}`);
    }
    audit(u.id, 'feedback_update', { id, status, route });
    return ok({ item: (await feedbackRows('where f.id = $1', [id]))[0] });
  },
  async 'POST feedback/:id/replies'(request, u, id) {
    const b = await body(request);
    const text = clip(b.body, 2000).trim();
    if (!text) return fail(422, 'empty', 'Write a reply first.');
    const f = await one('select * from feedback where id = $1', [id]);
    if (!f) return fail(404, 'not_found', 'That note no longer exists.');
    const reply = await one('insert into replies (feedback_id, user_id, author, body) values ($1,$2,$3,$4) returning *', [id, u.id, u.name || u.email, text]);
    await q('update feedback set updated_at = now() where id = $1', [id]);
    if (f.user_id && f.user_id !== u.id) {
      const who = await one('select email from users where id = $1 and active', [f.user_id]);
      if (who) await send(who.email, 'New reply on your website note', `${u.name || 'Someone'} replied to your note.\n\n${siteUrl()}/admin/#feedback-${id}`);
    }
    return ok({ reply });
  },

  // ---- edits
  async 'GET edits'(request) {
    const status = new URL(request.url).searchParams.get('status') || 'pending';
    const items = await q(`select e.*, u.name as author from edits e left join users u on u.id = e.user_id where e.status = $1 order by e.created_at desc limit 300`, [status]);
    return ok({ items });
  },
  async 'GET edits/overrides'() {
    const rows = await q(`select distinct on (edit_key) edit_key, type, value from edits where status = 'pending' order by edit_key, created_at desc`);
    return ok({ edits: Object.fromEntries(rows.map(r => [r.edit_key, { type: r.type, value: r.value }])) });
  },
  async 'DELETE edits/:id'(request, u, id) {
    const e = await one(`update edits set status = 'discarded' where id = $1 and status = 'pending' returning *`, [id]);
    if (!e) return fail(404, 'not_found', 'That edit was already published or removed.');
    if (e.feedback_id) await q(`update feedback set status = 'wont_do', updated_at = now() where id = $1 and status = 'ready'`, [e.feedback_id]);
    audit(u.id, 'edit_discard', { id });
    return ok();
  },

  // ---- upload
  async 'POST upload'(request, u) {
    const type = (request.headers.get('content-type') || '').split(';')[0].trim();
    if (!TYPES[type]) return fail(415, 'type', 'Please choose a JPG, PNG or WebP photo, or an MP4 video.');
    const buf = Buffer.from(await request.arrayBuffer());
    if (!buf.length) return fail(422, 'empty', 'That file is empty.');
    if (buf.length > TYPES[type][1]) return fail(413, 'too_big', type === 'video/mp4' ? 'Videos can be up to 50 MB. Trim it or send it to Mark and he’ll add it.' : 'That photo is too big (up to 15 MB). Try a smaller one.');
    const url = await save(buf, type, request.headers.get('x-filename') || '');
    audit(u.id, 'upload', { type, bytes: buf.length });
    return ok({ url });
  },

  // ---- leads
  async 'GET leads'(request) {
    const status = new URL(request.url).searchParams.get('status');
    const items = LEAD_STATUSES.includes(status)
      ? await q('select * from leads where status = $1 order by created_at desc limit 500', [status])
      : await q('select * from leads order by created_at desc limit 500');
    return ok({ items });
  },
  async 'PATCH leads/:id'(request, u, id) {
    const b = await body(request);
    const l = await one('select * from leads where id = $1', [id]);
    if (!l) return fail(404, 'not_found', 'That request no longer exists.');
    const item = await one('update leads set status = $1, note = $2, updated_at = now() where id = $3 returning *',
      [LEAD_STATUSES.includes(b.status) ? b.status : l.status, b.note !== undefined ? clip(b.note, 2000) : l.note, id]);
    audit(u.id, 'lead_update', { id });
    return ok({ item });
  },

  // ---- publishing
  async 'GET publishes'() {
    const items = await q(`select p.*, u.name as author from publishes p left join users u on u.id = p.user_id order by p.created_at desc limit 50`);
    const pending = await one(`select count(*)::int as n from edits where status = 'pending'`);
    return ok({ items, pending: pending.n, dev_ahead: await github.devAhead(), github: github.configured(), prelaunch: process.env.FC_PRELAUNCH === '1' });
  },
  async 'POST publish'(request, u) {
    const b = await body(request);
    const summary = clip(b.summary, 200).trim();
    const edits = await q(`select distinct on (edit_key) * from edits where status = 'pending' order by edit_key, created_at desc`);
    let r;
    try { r = await github.publish(edits, summary); }
    catch (e) {
      console.log(`publish failed: ${e.message}`);
      await q(`insert into publishes (user_id, summary, status, detail) values ($1,$2,'failed',$3)`, [u.id, summary, JSON.stringify({ error: e.message })]);
      return fail(502, 'publish_failed', 'Publishing didn’t go through, and the live site is unchanged. Try again in a minute; if it keeps failing, Mark has been told.');
    }
    const ids = r.applied;
    if (ids.length) {
      await q(`update edits set status = 'published', published_at = now() where id = any($1::int[])`, [ids]);
      // older pending edits for the same keys are superseded by the newest one
      await q(`update edits set status = 'discarded' where status = 'pending' and edit_key = any($1::text[])`, [edits.filter(e => ids.includes(e.id)).map(e => e.edit_key)]);
      await q(`update feedback set status = 'published', updated_at = now() where id in (select feedback_id from edits where id = any($1::int[]))`, [ids]);
    }
    await q(`update feedback set status = 'published', updated_at = now() where status = 'ready' and route = 'claude'`);
    const p = await one(`insert into publishes (user_id, summary, commit_sha, status, detail) values ($1,$2,$3,'done',$4) returning *`,
      [u.id, summary, r.commit_sha, JSON.stringify({ before_sha: r.before_sha, applied: ids.length, skipped: r.skipped, local: !!r.local, nothing_new: !!r.nothing_new })]);
    audit(u.id, 'publish', { id: p.id, applied: ids.length });
    await notify('published', `Website published by ${u.name || u.email}`,
      `${u.name || u.email} published the dev site to ${siteUrl()}${summary ? `\n\nWhat changed: ${summary}` : ''}.\n\nIt shows on the live site in about 2 minutes. To undo, open ${siteUrl()}/admin/#publishing`, u.id);
    return ok({ publish: p });
  },
  async 'POST publishes/:id/undo'(request, u, id) {
    const p = await one('select * from publishes where id = $1', [id]);
    const latest = await one(`select id from publishes where status = 'done' order by created_at desc limit 1`);
    if (!p || p.status !== 'done' || latest?.id !== p.id) return fail(409, 'not_latest', 'Only the most recent publish can be undone.');
    if (!p.detail?.before_sha && !p.detail?.local) return fail(409, 'no_restore_point', 'This publish has no earlier version to go back to.');
    try { await github.restore(p.detail.before_sha, p.summary || `publish #${p.id}`); }
    catch (e) { console.log(`undo failed: ${e.message}`); return fail(502, 'undo_failed', 'Undo didn’t go through. The live site is unchanged. Try again in a minute.'); }
    const r = await one(`update publishes set status = 'undone' where id = $1 returning *`, [id]);
    audit(u.id, 'publish_undo', { id });
    await notify('published', `Website publish undone by ${u.name || u.email}`, `The live site is going back to how it was before "${p.summary || `publish #${p.id}`}". The changes are still on the dev site.`, u.id);
    return ok({ publish: r });
  },

  // ---- users
  async 'GET users'() {
    return ok({ items: (await q('select * from users order by created_at')).map(publicUser) });
  },
  async 'POST users'(request, u) {
    if (u.role !== 'admin') return fail(403, 'admins_only', 'Only an admin can add people.');
    const b = await body(request);
    const email = clip(b.email, 200).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(422, 'email', 'Enter a full email address.');
    if (await one('select id from users where email = $1', [email])) return fail(409, 'exists', 'Someone with that email already has an account.');
    const temp = tempPassword();
    const user = await one('insert into users (email, name, role, password_hash) values ($1,$2,$3,$4) returning *',
      [email, clip(b.name, 80).trim(), b.role === 'admin' ? 'admin' : 'owner', await hash(temp)]);
    audit(u.id, 'user_add', { id: user.id });
    await send(email, 'Your Fresh Coast website login', `Hi ${user.name || ''},\n\n${u.name || 'Mark'} added you to the Fresh Coast website admin.\nSign in at ${siteUrl()}/admin/login/ with this email. ${u.name || 'They'} will give you your first password; please change it under My settings.`);
    return ok({ user: publicUser(user), temp_password: temp });
  },
  async 'PATCH users/:id'(request, u, id) {
    if (u.role !== 'admin') return fail(403, 'admins_only', 'Only an admin can change people.');
    const b = await body(request);
    const t = await one('select * from users where id = $1', [id]);
    if (!t) return fail(404, 'not_found', 'That person no longer exists.');
    if (t.id === u.id && (b.active === false || b.role === 'owner')) return fail(409, 'self', 'You can’t remove your own admin access.');
    const active = typeof b.active === 'boolean' ? b.active : t.active;
    const r = await one(`update users set name = $1, role = $2, active = $3, session_version = session_version + $4 where id = $5 returning *`,
      [b.name !== undefined ? clip(b.name, 80).trim() : t.name, ['owner', 'admin'].includes(b.role) ? b.role : t.role, active, active === t.active ? 0 : 1, id]);
    audit(u.id, 'user_update', { id, active });
    return ok({ user: publicUser(r) });
  },

  // ---- Claude callback (GitHub Action)
  async 'POST hooks/claude'(request) {
    const secret = process.env.CLAUDE_HOOK_SECRET || '';
    const got = request.headers.get('x-hook-secret') || '';
    if (!secret || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) return fail(401, 'bad_secret', 'Not allowed.');
    const b = await body(request);
    const id = Number(b.feedback_id);
    const f = await one('select * from feedback where id = $1', [id]);
    if (!f) return fail(404, 'not_found', 'No such note.');
    const status = ['ready', 'in_progress', 'new'].includes(b.status) ? b.status : 'ready';
    await q('update feedback set status = $1, updated_at = now() where id = $2', [status, id]);
    if (b.reply) await q(`insert into replies (feedback_id, author, body) values ($1, 'Claude', $2)`, [id, clip(b.reply, 4000)]);
    if (status === 'ready') {
      const who = f.user_id ? await one('select id, email, notify from users where id = $1 and active', [f.user_id]) : null;
      if (who && who.notify?.ready !== false) await send(who.email, 'Your website change is ready to review',
        `Claude made the change you asked for. Have a look on the dev site:\n${devUrl()}${f.page_path || '/'}\n\nIf it looks right, press Publish in the admin: ${siteUrl()}/admin/#publishing`);
    }
    return ok();
  },
};

const OPEN = new Set(['POST auth/login', 'POST auth/logout', 'POST auth/forgot', 'POST auth/reset', 'POST hooks/claude']);

export async function handle(request) {
  const url = new URL(request.url);
  const route = (url.searchParams.get('route') || url.pathname.replace(/^\/api\//, '')).replace(/^\/+|\/+$/g, '');
  const method = request.method.toUpperCase();
  let fn = null, id = null, name = `${method} ${route}`;
  if (routes[name]) fn = routes[name];
  else {
    const m = route.match(/^(.*?)\/(\d+)(\/.*)?$/);
    if (m) { name = `${method} ${m[1]}/:id${m[3] || ''}`; fn = routes[name]; id = Number(m[2]); }
  }
  if (!fn) return fail(404, 'no_route', 'Not found.');
  try {
    if (method !== 'GET' && name !== 'POST hooks/claude' && !sameSite(request)) return fail(403, 'cross_site', 'Please reload the page and try again.');
    if (OPEN.has(name)) return await fn(request, null, id);
    const u = await currentUser(request);
    if (!u) return fail(401, 'signed_out', 'Please sign in again.');
    return await fn(request, u, id);
  } catch (e) {
    console.log(`api error on ${name}: ${e.message}`);
    return fail(500, 'server', 'Something went wrong on our side. Please try again.');
  }
}

export const GET = handle, POST = handle, PATCH = handle, DELETE = handle;
