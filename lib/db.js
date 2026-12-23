// Database: Postgres on Vercel (DATABASE_URL, Neon over HTTP); PGlite in .data/pg when running locally.
// q(text, params) returns rows. Tables are created on first use.
let runner = null, ready = null;

async function connect() {
  if (process.env.DATABASE_URL) {
    const { neon } = await import('@neondatabase/serverless');
    const sql = neon(process.env.DATABASE_URL);
    return (text, params = []) => sql.query(text, params);
  }
  const mod = '@electric-sql/pglite';
  const { PGlite } = await import(/* @vite-ignore */ mod);
  const { mkdirSync } = await import('node:fs');
  const dir = process.env.FC_DATA_DIR || '.data';
  mkdirSync(dir, { recursive: true });
  const pg = new PGlite(`${dir}/pg`);
  return async (text, params = []) => (await pg.query(text, params)).rows;
}

const SCHEMA = `
create table if not exists users (
  id serial primary key, email text unique not null, name text not null default '', role text not null default 'owner',
  password_hash text not null, session_version int not null default 1,
  notify jsonb not null default '{"feedback":true,"ready":true,"published":true,"lead":true}',
  active boolean not null default true, created_at timestamptz not null default now(), last_login_at timestamptz,
  reset_hash text, reset_expires timestamptz);
create table if not exists login_attempts (id serial primary key, key text not null, at timestamptz not null default now());
create index if not exists login_attempts_key on login_attempts (key, at);
create table if not exists feedback (
  id serial primary key, user_id int references users(id), kind text not null, importance text not null, comment text not null,
  page_path text not null default '/', selector text, element_label text, element_text text, edit_key text, edit_type text,
  route text not null default 'manual', status text not null default 'new', viewport jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists replies (
  id serial primary key, feedback_id int not null references feedback(id) on delete cascade, user_id int references users(id),
  author text not null, body text not null, created_at timestamptz not null default now());
create table if not exists edits (
  id serial primary key, edit_key text not null, type text not null, value text not null, feedback_id int references feedback(id),
  user_id int references users(id), status text not null default 'pending', created_at timestamptz not null default now(),
  published_at timestamptz);
create table if not exists leads (
  id serial primary key, created_at timestamptz not null default now(), data jsonb not null, status text not null default 'new',
  note text not null default '', updated_at timestamptz not null default now());
create table if not exists publishes (
  id serial primary key, user_id int references users(id), created_at timestamptz not null default now(), summary text not null default '',
  commit_sha text, deployment_id text, status text not null default 'done', detail jsonb not null default '{}');
alter table edits add column if not exists old_value text;
create table if not exists audit (id serial primary key, user_id int, action text not null, detail jsonb not null default '{}', at timestamptz not null default now())
`;

export async function q(text, params) {
  if (!runner) runner = await connect();
  if (!ready) ready = (async () => { for (const stmt of SCHEMA.split(';').map(s => s.trim()).filter(Boolean)) await runner(stmt); })();
  await ready;
  return runner(text, params);
}
export const one = async (text, params) => (await q(text, params))[0] || null;
export const audit = (userId, action, detail = {}) =>
  q('insert into audit (user_id, action, detail) values ($1,$2,$3)', [userId || null, action, JSON.stringify(detail)]).catch(() => {});
