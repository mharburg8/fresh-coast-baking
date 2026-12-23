# Launching the new Fresh Coast site (with admin and dev copy)

Everything is built and tested on this Mac. These are the steps only you (Mark) can do, in order. About 45 minutes.
Each step says what it's for. Nothing touches the live WordPress site until step 7.

## What the domain looks like today (checked Dec 22, 2026)

| Record | Value | What it does | At launch |
|---|---|---|---|
| Nameservers | ns-cloud-c1…c4.googledomains.com | where DNS is managed (Squarespace Domains / Google Cloud DNS) | **keep** |
| A `@` | 147.79.125.230 | the current WordPress host | **change** to Vercel |
| `www` | 147.79.125.230 | same | **change** to Vercel |
| MX | aspmx.l.google.com + alt1–alt4 | **company email (Google Workspace)** | **don't touch** |
| TXT | v=spf1 include:_spf.google.com ~all | email anti-spoofing | **keep**; add Resend's include in step 5 |
| `dev` | (none) | | **add** for the dev copy |

Because we only change the A/www records and leave MX and TXT alone, company email keeps working.

## 1. GitHub (5 min)
1. Create a **private** repo, ideally in a GitHub organisation owned by the business (e.g. `freshcoastbaking`), with you as an admin.
2. Tell me the repo name. I'll make the first commit and push `main`, then create the `dev` branch from it.

## 2. Vercel (10 min)
1. Create a Vercel team for the business (Pro plan, about $20/month: the free plan doesn't allow business sites). Add yourself.
2. **Add New → Project →** import the GitHub repo. Framework: Astro (detected). Leave the build settings as they are.
3. **Settings → Domains:** add `freshcoastbaking.com` (production, `main`), `www.freshcoastbaking.com` (redirect to the apex), and
   `dev.freshcoastbaking.com` → **Git branch: dev**.
4. **Settings → Deployment Protection:** set **Vercel Authentication** to **Disabled** (or "Only production deployments
   unprotected" is not enough). Our own login protects the dev copy instead. Otherwise owners would need Vercel accounts.
5. **Storage → Marketplace:** add **Neon Postgres** (free plan) and **Blob**, both connected to Production *and* Preview.
   This sets `DATABASE_URL` and `BLOB_READ_WRITE_TOKEN` for you.

## 3. Environment variables (Vercel → Settings → Environment Variables; tick Production and Preview)
| Name | Value |
|---|---|
| `SESSION_SECRET` | a long random string. I'll generate one when you're ready (never paste it in chat or email) |
| `COOKIE_DOMAIN` | `.freshcoastbaking.com` |
| `SITE_URL` | `https://freshcoastbaking.com` |
| `DEV_URL` | `https://dev.freshcoastbaking.com` |
| `GITHUB_REPO` | `owner/name` of the repo |
| `GITHUB_TOKEN` | fine-grained token for **only this repo**: Contents read/write, Actions read/write, Metadata read. Expiry 1 year (calendar a reminder) |
| `CLAUDE_HOOK_SECRET` | another long random string (same value goes in GitHub in step 4) |
| `PREQUAL_WEBHOOK_URL`, `PREQUAL_WEBHOOK_SECRET` | from `google/SETUP.md` (the Google Sheet script) |
| `RESEND_API_KEY`, `MAIL_FROM` | from step 5, e.g. `Fresh Coast website <website@freshcoastbaking.com>` |

## 4. Claude for "make this change" notes (5 min)
1. In console.anthropic.com create an API key for this project and set a **monthly spend limit** (e.g. $25).
2. GitHub repo → Settings → Secrets and variables → Actions: secrets `ANTHROPIC_API_KEY`, `CLAUDE_HOOK_SECRET`; variable `SITE_URL` = `https://freshcoastbaking.com`.
3. Install the Claude GitHub app on the repo (`claude.ai/install-github-app` or `/install-github-app` in Claude Code).

## 5. Email for password resets and notifications (Resend, free plan, 10 min)
1. resend.com → add domain `freshcoastbaking.com` (it suggests the `send.` subdomain). Add the DNS records it shows
   (an MX and TXT on `send.` plus a DKIM TXT). These sit on subdomains, so they don't affect Google Workspace mail.
2. Copy the API key into `RESEND_API_KEY`.
Without this step everything still works, except emails: you'd reset passwords with `node scripts/admin-user.mjs reset <email>`.

## 6. Accounts for the owners (2 min, after the first deploy)
I'll create your admin login, then you add Suzanne and Franz in **Admin → Users**. Each gets a one-time password to change
under **My settings**, and picks which emails they want.

## 7. Go live (5 min + DNS wait)
1. Check `https://<project>.vercel.app` and `https://dev.freshcoastbaking.com` (after its DNS below) look right.
2. In the domain's DNS: set A `@` to **76.76.21.21**, set `www` to CNAME **cname.vercel-dns.com**, add `dev` CNAME
   **cname.vercel-dns.com**. Leave MX and TXT alone. (Vercel shows the exact values on the Domains page; use those if different.)
3. Wait for Vercel to show the domains as valid (minutes to an hour). Send a test email to franz@ to confirm mail still flows.
4. Google Search Console: **before step 2**, open Settings → Ownership verification. The domain has no Google
   verification TXT record, so it's verified some other way (an HTML tag, an HTML file or Google Analytics on the
   WordPress site), and that goes away with WordPress. Send me the tag or file and I'll add it to the new site, or add
   it as a DNS TXT record (sturdiest). After launch, submit `https://freshcoastbaking.com/sitemap.xml`.
5. Keep the WordPress hosting and the export for 30 days, then cancel.
