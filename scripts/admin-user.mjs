// Add or reset an admin login from the command line (works on the local PGlite database, or on the real one when
// DATABASE_URL is set).
//   node scripts/admin-user.mjs add owner@example.com "Name" owner|admin
//   node scripts/admin-user.mjs reset owner@example.com
//   node scripts/admin-user.mjs list
// Add --copy to put the password on the clipboard instead of printing it.
// Prints a one-time password once; it is not stored anywhere in plain text.
import { q, one } from '../lib/db.js';
import { hash, tempPassword } from '../lib/password.js';

const args = process.argv.slice(2);
const copy = args.includes('--copy');
const [cmd, email, name = '', role = 'owner'] = args.filter(a => a !== '--copy');
// --copy puts the password on the macOS clipboard instead of printing it (keeps it out of logs and chat).
async function show(msg, pw) {
  if (!copy) return console.log(`${msg} One-time password: ${pw}`);
  const { execFileSync } = await import('node:child_process');
  execFileSync('pbcopy', { input: pw });
  console.log(`${msg} One-time password copied to the clipboard (not shown).`);
}
const e = (email || '').trim().toLowerCase();

if (cmd === 'list') {
  for (const u of await q('select id, email, name, role, active, last_login_at from users order by id')) console.log(`${u.id}\t${u.email}\t${u.name}\t${u.role}\t${u.active ? 'active' : 'off'}`);
} else if (cmd === 'add' && e) {
  const pw = tempPassword();
  const u = await one(`insert into users (email, name, role, password_hash) values ($1,$2,$3,$4)
    on conflict (email) do update set password_hash = excluded.password_hash, active = true, session_version = users.session_version + 1 returning id`,
    [e, name, role === 'admin' ? 'admin' : 'owner', await hash(pw)]);
  await show(`User ${u.id} ${e} (${role}).`, pw);
} else if (cmd === 'reset' && e) {
  const pw = tempPassword();
  const u = await one('update users set password_hash = $1, session_version = session_version + 1 where email = $2 returning id', [await hash(pw), e]);
  if (u) await show(`New one-time password for ${e}.`, pw); else console.log(`No user ${e}`);
} else {
  console.log('Usage: node scripts/admin-user.mjs add <email> "<name>" owner|admin | reset <email> | list');
}
process.exit(0);
