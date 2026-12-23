// Add or reset an admin login from the command line (works on the local PGlite database, or on the real one when
// DATABASE_URL is set).
//   node scripts/admin-user.mjs add owner@example.com "Name" owner|admin
//   node scripts/admin-user.mjs reset owner@example.com
//   node scripts/admin-user.mjs list
// Prints a one-time password once; it is not stored anywhere in plain text.
import { q, one } from '../lib/db.js';
import { hash, tempPassword } from '../lib/password.js';

const [cmd, email, name = '', role = 'owner'] = process.argv.slice(2);
const e = (email || '').trim().toLowerCase();

if (cmd === 'list') {
  for (const u of await q('select id, email, name, role, active, last_login_at from users order by id')) console.log(`${u.id}\t${u.email}\t${u.name}\t${u.role}\t${u.active ? 'active' : 'off'}`);
} else if (cmd === 'add' && e) {
  const pw = tempPassword();
  const u = await one(`insert into users (email, name, role, password_hash) values ($1,$2,$3,$4)
    on conflict (email) do update set password_hash = excluded.password_hash, active = true, session_version = users.session_version + 1 returning id`,
    [e, name, role === 'admin' ? 'admin' : 'owner', await hash(pw)]);
  console.log(`User ${u.id} ${e} (${role}). One-time password: ${pw}`);
} else if (cmd === 'reset' && e) {
  const pw = tempPassword();
  const u = await one('update users set password_hash = $1, session_version = session_version + 1 where email = $2 returning id', [await hash(pw), e]);
  console.log(u ? `New one-time password for ${e}: ${pw}` : `No user ${e}`);
} else {
  console.log('Usage: node scripts/admin-user.mjs add <email> "<name>" owner|admin | reset <email> | list');
}
process.exit(0);
