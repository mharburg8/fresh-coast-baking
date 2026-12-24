Launching the new Fresh Coast site on Cloudflare Workers

Code: **github.com/mharburg8/fresh-coast-baking** (private). `main` = live site, `dev` = dev copy.
Cloudflare account: Franz@freshcoastbaking.com. Status and next steps, in order.

## Done
- [x] Cloudflare account (business) and the domain added on the Free plan.
- [x] DNS records copied and checked: 5 Google MX, SPF, DKIM (identical to before), the Google ownership CNAME
      (`bnvlewb6yv3m`, DNS only), DMARC `p=none`. A records still point to WordPress (DNS only).
- [x] Nameservers switched at Squarespace to edna/moura.ns.cloudflare.com. Checked through 1.1.1.1 and 8.8.8.8:
      email and WordPress unaffected.
- [x] Code changed to two Cloudflare Workers: `fresh-coast-baking` (live) and `fresh-coast-baking-dev` (dev copy).

## 1. Let me in (1 min)
Type `! npx wrangler login` here and approve with the Franz@ account. I then create the photo storage (R2), the
random secrets, deploy both Workers, and attach dev.freshcoastbaking.com.

## 2. Turn on R2 (1 min)
Cloudflare → **R2 Object Storage** → enable (free tier 10 GB; it may ask for a card, nothing is charged at this size).

## 3. Database (Neon, free, 5 min)
neon.tech → sign up with the Fresh Coast Google account → project **fresh-coast**, region **AWS US East (Ohio)**.
Copy the **pooled** connection string; don't paste it in chat. I'll start a hidden prompt for you to paste it into.

## 4. Build settings on the existing Worker (2 min)
Workers & Pages → **fresh-coast-baking** → Settings → **Build**:
- Deploy command: `npx wrangler deploy` (build command: leave empty; the config runs the build).
- **Branch control:** production branch `main`; **turn off "non-production branch builds"** (otherwise the dev branch
  would be uploaded as an unlocked preview of the live Worker).
After I've deployed `fresh-coast-baking-dev` (step 1): open it → Settings → Build → **Connect** the same repo,
production branch **dev**, deploy command `npx wrangler deploy --env dev`.

## 5. Private values (5 min, hidden prompts I start for you)
`DATABASE_URL` (Neon), `GITHUB_TOKEN` (github.com → Settings → Developer settings → fine-grained token for only
`fresh-coast-baking`: Contents read/write, Actions read/write; 1-year expiry), and later `RESEND_API_KEY` (emails) and
the Google Sheet values from `google/SETUP.md`.

## 6. Claude for "make this change" notes (5 min)
console.anthropic.com → API key with a **monthly spend limit** → GitHub repo → Settings → Secrets → Actions →
`ANTHROPIC_API_KEY`. Then in Claude Code: `/install-github-app`.

## 7. Go live (5 min)
When the new site checks out on its workers.dev address: Cloudflare → DNS → **delete the two A records**
(`freshcoastbaking.com` and `www` → 147.79.125.230). I immediately attach both names to the live Worker. Then I check
the site, the admin, the old WordPress links (they redirect) and email. Keep WordPress hosting and the export for 30 days.

## 8. Owners
I create your admin login on the live database; you add Suzanne and Franz in Admin → Users (as admins).

## Before the swap (Mark, Dec 24: keep WordPress live until the owners finish)
- freshcoastbaking.com stays on WordPress. The owners work on **dev.freshcoastbaking.com**, admin at
  **dev.freshcoastbaking.com/admin/** (`FC_PRELAUNCH=1`, `SITE_URL` = the dev address in wrangler.toml).
- "Publish" before the swap saves the launch version (the `main` Worker), not visible at freshcoastbaking.com.
- **The swap, only after Mark confirms:** owners publish once more; set dev `SITE_URL` back to
  https://freshcoastbaking.com and remove `FC_PRELAUNCH`; delete the two A records; attach freshcoastbaking.com + www
  to the `fresh-coast-baking` Worker; check site, admin, old links, email. ~10 minutes, WordPress can be put back by
  re-adding the two A records (147.79.125.230).
