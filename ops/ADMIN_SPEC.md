# Fresh Coast admin, dev site and feedback (build spec, 2026-12-22)

Decisions (Mark, 2026-12-22): custom admin + Claude; dev copy at **dev.freshcoastbaking.com**; **email + password**
login; owners can publish; each user picks their notifications in the admin. Feedback is modelled on
vici-platform (kind, importance, status flow, replies).

## How it fits together

```
GitHub repo ── main ──► Cloudflare Pages production ── freshcoastbaking.com      (public; /admin login lives here too)
            └─ dev  ──► Cloudflare Pages preview    ── dev.freshcoastbaking.com  (login only, noindex, feedback bubble on)
Both use the same Postgres (Neon, free plan) and the same R2 bucket (binding UPLOADS, served at /uploads/).
```

- **Live** never changes until someone presses **Publish** in the admin.
- **Dev** = the `dev` branch, built with `FC_SITE=dev` (Cloudflare sets `CF_PAGES_BRANCH=dev`). The dev build adds
  `<meta name="robots" content="noindex">`, `/edit-overlay.js` (applies pending text/photo edits) and
  `/fc-feedback.js` (the feedback bubble). `functions/_middleware.js` sends anyone without a valid session to the login page on every address except the public ones (`PUBLIC_HOSTS`).
- **Content** lives in `src/content/site.json`. Every editable element carries `data-edit="<key path>"`
  (text) or `data-edit-photo="<key path>"` (an `<img>`). Owners' text/photo edits are saved as **pending edits**
  in the database and shown on dev at once by the overlay. **Publish** writes pending edits into `site.json` on the
  `dev` branch, then merges `dev` into `main` (GitHub API) so production rebuilds.
- **Bigger changes** (layout, new section, design, "Claude, please…") are feedback with route `claude`: the API sends a
  `repository_dispatch` to GitHub; `.github/workflows/claude-feedback.yml` runs Claude Code on the `dev` branch,
  commits, and calls back `POST /api/hooks/claude` to set the note to **Ready to review** with Claude's reply.
- **Undo** a publish: a new commit on `main` restores the files as they were before that publish (GitHub API); Cloudflare rebuilds in ~1–2 min.

## Local development (no cloud needed)

`npm run review` → `scripts/feedback-server.mjs` serves `dist/` on http://127.0.0.1:4321 **as the dev site** and
routes `/api/*` to the same handlers Cloudflare runs. With no `DATABASE_URL` it uses PGlite in `.data/pg`; with no R2
binding uploads go to `.data/uploads` (served at `/uploads/...`); with no GitHub/Resend keys, publish/undo/
Claude dispatch/email are logged and recorded but not sent. First user: `node scripts/admin-user.mjs add <email>
"<name>" owner` prints a one-time password.

## Data (Postgres; `lib/db.js` creates tables if missing)

| table | columns |
|---|---|
| users | id serial pk, email text unique (lowercase), name, role ('owner' \| 'admin'), password_hash, notify jsonb default `{"feedback":true,"ready":true,"published":true,"lead":true}`, created_at, last_login_at, reset_hash, reset_expires, active bool default true |
| login_attempts | id, key text (email or ip), at timestamptz |
| feedback | id serial, user_id, kind ('bug'\|'change'\|'idea'\|'question'), importance ('nice'\|'needed'\|'urgent'), comment, page_path, selector, element_label, element_text, edit_key, edit_type ('text'\|'photo'\|null), route ('direct'\|'claude'\|'manual'), status ('new'\|'in_progress'\|'ready'\|'published'\|'wont_do'), viewport jsonb, created_at, updated_at |
| replies | id, feedback_id, user_id null, author text, body, created_at |
| edits | id, edit_key, type ('text'\|'photo'), value text, feedback_id, user_id, status ('pending'\|'published'\|'discarded'), created_at, published_at |
| leads | id, created_at, data jsonb, status ('new'\|'contacted'\|'quoted'\|'won'\|'lost'), note text, updated_at |
| publishes | id, user_id, created_at, summary, commit_sha, deployment_id, status ('done'\|'failed'\|'undone'), detail jsonb |
| audit | id, user_id, action, detail jsonb, at |

## API (`api/app.js`, called by `functions/api/[[route]].js`)

All bodies JSON. All routes except `auth/login`, `auth/forgot`, `auth/reset`, `hooks/claude` need the session
cookie. Mutating requests must send header `X-FC: 1` and a same-site `Origin`; otherwise 403. Errors:
`{ ok:false, error:"<code>", message:"<plain words for the owner>" }`. Success: `{ ok:true, ... }`.

| method + route | body / query | returns |
|---|---|---|
| POST auth/login | `{email,password}` | sets cookie `fc_session`; `{user}` · 401 `bad_login` · 429 `slow_down` (10 tries / 15 min per email and per IP) |
| POST auth/logout | – | clears cookie |
| GET auth/me | – | `{user:{id,email,name,role,notify}}` or 401 |
| POST auth/forgot | `{email}` | always `{ok:true}`; emails a reset link valid 1 h if the user exists |
| POST auth/reset | `{token,password}` | `{ok:true}`; password ≥ 10 chars |
| POST auth/password | `{current,password}` | `{ok:true}` |
| PATCH me | `{name?, notify?}` | `{user}` |
| GET feedback | `?status=open\|new\|in_progress\|ready\|published\|wont_do\|all&mine=1` | `{items:[{...feedback, author, replies:[...]}]}` (open = new+in_progress+ready) |
| POST feedback | `{kind, importance, comment, page_path, selector?, element_label?, element_text?, edit_key?, edit_type?, new_value?, photo_url?, viewport?, route?}` | `{item}`; a text/photo edit also creates a pending edit and sets status `ready`, route `direct`; route `claude` dispatches to GitHub |
| PATCH feedback/:id | `{status?, route?}` | `{item}` (route→claude dispatches) |
| POST feedback/:id/replies | `{body}` | `{reply}` |
| GET edits | `?status=pending` | `{items}` |
| GET edits/overrides | – | `{edits:{"hero.title":{type:"text",value:"…"}, …}}` (latest pending per key) |
| DELETE edits/:id | – | discards a pending edit |
| POST upload | raw body, `Content-Type` image/jpeg\|png\|webp or video/mp4, ≤ 15 MB images, 50 MB video, header `X-Filename` | `{url}` |
| GET leads | `?status=` | `{items}` |
| PATCH leads/:id | `{status?, note?}` | `{item}` |
| GET publishes | – | `{items, pending:<count of pending edits>, dev_ahead:<bool or null>}` |
| POST publish | `{summary?}` | `{publish}` |
| POST publishes/:id/undo | – | `{publish}` |
| GET users | – (any signed-in user) | `{items}` |
| POST users | `{email,name,role}` (admin only) | `{user, temp_password}` (and an email invite if mail is set up) |
| PATCH users/:id | `{name?, role?, active?}` (admin only) | `{user}` |
| POST hooks/claude | header `X-Hook-Secret`; `{feedback_id, status, reply, commit?}` | `{ok:true}` |

`api/prequal.js` (the questionnaire) also saves each request into `leads` and notifies users with `notify.lead`.

## Settings (Cloudflare Pages → Settings → Variables and Secrets; Production and Preview)

`SESSION_SECRET` (32+ random bytes), `DATABASE_URL`, `RESEND_API_KEY` + `MAIL_FROM`,
`GITHUB_TOKEN` (fine-grained: contents + actions on the repo) + `GITHUB_REPO` (owner/name), `CLAUDE_HOOK_SECRET`, `COOKIE_DOMAIN=.freshcoastbaking.com`,
`SITE_URL=https://freshcoastbaking.com`, `DEV_URL=https://dev.freshcoastbaking.com`, existing `PREQUAL_WEBHOOK_URL`
and `PREQUAL_WEBHOOK_SECRET`. GitHub Actions secret: `ANTHROPIC_API_KEY` (with a monthly spend cap in the console),
`CLAUDE_HOOK_SECRET`.

## Files and owners (parallel build)

| part | files |
|---|---|
| Backend | `lib/*.js`, `api/app.js`, `api/prequal.js` (lead save), `functions/**`, `wrangler.toml`, `public/_redirects`, `public/_headers`, `scripts/feedback-server.mjs` (local API + dev mode), `scripts/admin-user.mjs`, `.github/workflows/claude-feedback.yml` |
| Admin UI | `public/admin/**` (login, forgot, reset, app shell with tabs Feedback, Edits & publishing, Leads, Users, My settings) |
| Bubble + overlay | `public/fc-feedback.js`, `public/fc-feedback.css`, `public/edit-overlay.js` |
| Content | `src/content/site.json`, `src/pages/index.astro` (read copy from JSON, add `data-edit` keys, dev-only head/scripts) |
