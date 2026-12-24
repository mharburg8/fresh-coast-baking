# Launching the new Fresh Coast site on Cloudflare (with admin and dev copy)

The code is on GitHub: **github.com/mharburg8/fresh-coast-baking** (private; branches `main` = live, `dev` = dev copy).
These are the steps only you can do. I do everything in between. About 40 minutes, plus waiting for DNS.
Nothing touches the live WordPress site until step 6.

## What the domain looks like today (checked Dec 22, 2026)

| Record | Value | What it does | At launch |
|---|---|---|---|
| Nameservers | ns-cloud-c1…c4.googledomains.com | where DNS is managed today | **change** to Cloudflare's two (step 6) |
| A `@` | 147.79.125.230 | the current WordPress host | replaced by the Cloudflare site |
| `www` | 147.79.125.230 | same | replaced by the Cloudflare site |
| MX | aspmx.l.google.com (1), alt1 + alt2 (5), alt3 + alt4 (10) | **company email (Google Workspace)** | **must be copied exactly** |
| TXT | v=spf1 include:_spf.google.com ~all | email anti-spoofing | **must be copied** |
| TXT `google._domainkey` | v=DKIM1; k=rsa; p=MIIBIjAN… | Google email signature (DKIM) | **must be copied** |
| `dev` | (none) | | added for the dev copy |

## 1. Cloudflare account for the business (5 min)
1. Sign up at dash.cloudflare.com with a Fresh Coast email (e.g. franz@ or a shared admin@ address), free plan.
2. **Manage Account → Members →** invite yourself as Super Administrator, so you aren't locked out if someone leaves.
3. **R2 Object Storage →** turn it on (free tier: 10 GB). Cloudflare may ask for a card on file; it isn't charged at this size.

## 2. Connect the GitHub repo (5 min)
1. **Workers & Pages → Create → Pages → Connect to Git →** install the Cloudflare app for the GitHub account `mharburg8`, only for the repo `fresh-coast-baking`.
2. Project name: **fresh-coast-baking**. Production branch: **main**. Framework preset: **Astro**. Build command: `npm run build`. Output directory: `dist`.
3. After it's created: **Settings → Builds → Branch control →** preview deployments for **custom branches: dev** only.
The first build will succeed, but the admin won't work until step 4.

## 3. Database (Neon, free, 5 min)
1. neon.tech → sign up with the business Google account → new project **fresh-coast**, region **AWS US East (Ohio)** (closest to Detroit).
2. Copy the **pooled** connection string. Don't paste it in chat or email: step 4 has you type it straight into Cloudflare.

## 4. Let me in, then the secrets (10 min)
1. In this terminal type: `! npx wrangler login` and approve in the browser (pick the Fresh Coast account).
2. I'll then create the R2 bucket, generate the random secrets, and set every setting except the private ones.
3. You paste the private ones yourself, each into a hidden prompt I'll start for you:
   - `DATABASE_URL`: the Neon string from step 3.
   - `GITHUB_TOKEN`: a fine-grained token (github.com → Settings → Developer settings) for **only** `fresh-coast-baking`:
     Contents read/write, Actions read/write, Metadata read; expiry 1 year (put a reminder in your calendar).
   - `PREQUAL_WEBHOOK_URL` and `PREQUAL_WEBHOOK_SECRET` from `google/SETUP.md`, if the Google Sheet is set up (leads also
     save in the admin, so this can wait).
   - `RESEND_API_KEY` (optional; for password-reset and notification emails: resend.com, free; add the domain and its
     DNS records once DNS is on Cloudflare).

## 5. Claude for "make this change" notes (5 min)
1. console.anthropic.com → create an API key for this project → set a **monthly spend limit** (e.g. $25).
2. GitHub repo → Settings → Secrets and variables → Actions: add secret `ANTHROPIC_API_KEY`. (I add `CLAUDE_HOOK_SECRET`
   and the `SITE_URL` variable.)
3. Install the Claude GitHub app on the repo: in Claude Code type `/install-github-app`.

## 6. Move the domain to Cloudflare and go live (10 min + DNS wait)
1. **Before anything:** Google Search Console → Settings → Ownership verification. The domain has no Google TXT record,
   so it's verified through the WordPress site, which is going away. Send me what it shows (an HTML tag or file) and
   I'll keep it working, or add it as a DNS TXT record in Cloudflare.
2. Cloudflare → **Add a domain → freshcoastbaking.com → Free**. It scans the current records. **Stop and send me a
   screenshot of the list.** I'll check the five MX records and the SPF TXT match the table above before you continue.
3. In the Pages project: **Custom domains → Set up a domain →** `freshcoastbaking.com`, then `www.freshcoastbaking.com`.
   For the dev copy: DNS → add **CNAME `dev` → `dev.fresh-coast-baking.pages.dev`** (proxied).
4. Change the nameservers where the domain is registered (Squarespace Domains, since Google Domains moved there) to
   the two Cloudflare shows. Usually live within an hour.
5. When Cloudflare says the domain is **Active**: email franz@ from another address to confirm email still arrives,
   then open freshcoastbaking.com, dev.freshcoastbaking.com and freshcoastbaking.com/admin/.
6. After launch: submit `https://freshcoastbaking.com/sitemap.xml` in Search Console. Keep WordPress hosting and the
   export for 30 days, then cancel.

## 7. Accounts for the owners (2 min)
I create your admin login on the live database. In **Admin → Users** you add Suzanne and Franz (I'd make them both
**admin** so they can add people too). Each gets a one-time password to change under **My settings**, and picks which
emails they want.
