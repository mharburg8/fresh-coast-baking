// GitHub: content commits on the dev branch, publish (merge dev into main), undo (restore main's earlier tree),
// and the Claude hand-off (repository_dispatch). Env: GITHUB_TOKEN, GITHUB_REPO ("owner/name").
// Without them (local), publish writes src/content/site.json directly and the rest is logged.
const CONTENT = 'src/content/site.json';
export const configured = () => Boolean(process.env.GITHUB_TOKEN && process.env.GITHUB_REPO);

async function gh(method, path, body) {
  const r = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPO}${path}`, {
    method,
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'content-type': 'application/json', 'user-agent': 'fresh-coast-admin' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const text = await r.text();
  const data = text ? JSON.parse(text) : {};
  if (!r.ok && r.status !== 204) { const e = new Error(`GitHub ${method} ${path.split('?')[0]}: ${r.status} ${data.message || ''}`); e.status = r.status; throw e; }
  return { status: r.status, data };
}

// Local only: rebuild the dev copy in the background so the change shows on http://127.0.0.1:4321 in ~10 s.
async function rebuildLocal() {
  if (process.env.FC_HOSTED) return;
  const { spawn } = await import('node:child_process');
  spawn('npm', ['run', 'build:dev'], { stdio: 'ignore', detached: true }).unref();
}

// Set "a.b.0.c" in an object. Returns false when the path doesn't exist (we never invent new keys).
export function setPath(obj, key, value) {
  const parts = key.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) { o = o?.[/^\d+$/.test(parts[i]) ? Number(parts[i]) : parts[i]]; if (o == null || typeof o !== 'object') return false; }
  const last = /^\d+$/.test(parts.at(-1)) ? Number(parts.at(-1)) : parts.at(-1);
  if (!(last in o) || typeof o[last] !== 'string') return false;
  o[last] = value;
  return true;
}

function applyEdits(json, edits) {
  const applied = [], skipped = [];
  for (const e of edits) (setPath(json, e.edit_key, e.value) ? applied : skipped).push(e.id);
  return { applied, skipped };
}

async function localPublish(edits) {
  const fs = await import('node:fs');
  const before = fs.readFileSync(CONTENT, 'utf8');
  const dir = `${process.env.FC_DATA_DIR || '.data'}/restore-points`;
  fs.mkdirSync(dir, { recursive: true });
  const point = `${dir}/site-${Date.now()}.json`;
  fs.writeFileSync(point, before);
  const json = JSON.parse(before);
  const r = applyEdits(json, edits);
  fs.writeFileSync(CONTENT, JSON.stringify(json, null, 2) + '\n');
  console.log(`local publish: ${r.applied.length} edit(s) written to ${CONTENT} (no GitHub set up, nothing deployed; rebuild to see it)`);
  rebuildLocal();
  return { ...r, commit_sha: null, before_sha: `local:${point}`, local: true };
}

// 1. write pending edits into site.json on dev, 2. merge dev into main. Returns shas for undo.
export async function publish(edits, summary) {
  if (!configured()) return localPublish(edits);
  let applied = [], skipped = [];
  if (edits.length) {
    const { data: file } = await gh('GET', `/contents/${CONTENT}?ref=dev`);
    const json = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
    ({ applied, skipped } = applyEdits(json, edits));
    if (applied.length) {
      await gh('PUT', `/contents/${CONTENT}`, { branch: 'dev', sha: file.sha, message: `Owner edits: ${applied.length} change(s)`,
        content: Buffer.from(JSON.stringify(json, null, 2) + '\n').toString('base64') });
    }
  }
  const { data: main } = await gh('GET', '/branches/main');
  const before_sha = main.commit.sha;
  const m = await gh('POST', '/merges', { base: 'main', head: 'dev', commit_message: `Publish from admin${summary ? `: ${summary}` : ''}` });
  return { applied, skipped, before_sha, commit_sha: m.status === 204 ? before_sha : m.data.sha, nothing_new: m.status === 204 };
}

// Undo: a new commit on main whose files equal main as it was before that publish. Dev keeps its changes.
export async function restore(beforeSha, label) {
  if (String(beforeSha).startsWith('local:')) {
    const fs = await import('node:fs');
    fs.copyFileSync(beforeSha.slice(6), CONTENT);
    console.log(`local undo: ${CONTENT} restored`);
    rebuildLocal();
    return { commit_sha: null, local: true };
  }
  if (!configured()) throw new Error('GitHub is not set up');
  const { data: old } = await gh('GET', `/git/commits/${beforeSha}`);
  const { data: main } = await gh('GET', '/branches/main');
  const { data: c } = await gh('POST', '/git/commits', { message: `Undo publish: ${label}`, tree: old.tree.sha, parents: [main.commit.sha] });
  await gh('PATCH', '/git/refs/heads/main', { sha: c.sha, force: false });
  return { commit_sha: c.sha };
}

export async function devAhead() {
  if (!configured()) return null;
  try { const { data } = await gh('GET', '/compare/main...dev'); return data.ahead_by > 0; } catch { return null; }
}

export async function dispatchClaude(payload) {
  if (!configured()) { console.log(`claude hand-off skipped (no GitHub set up): feedback #${payload.feedback_id}`); return false; }
  await gh('POST', '/dispatches', { event_type: 'feedback', client_payload: payload });
  return true;
}
