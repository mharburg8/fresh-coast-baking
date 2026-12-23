# Fresh Coast Baking — website revamp (progress notes)

Last session: 2026-12-18. Replaces the WordPress site at freshcoastbaking.com (no WordPress going forward).

## What's built
- Astro 7.4.14 static site, one long home page (`src/pages/index.astro`) + `/privacy/`.
- Design kit (tasteskill) in `public/assets` (unused folders pruned from `dist` by `scripts/prune-dist.mjs`).
  Page CSS: `public/site.css`. Questionnaire steps: `public/prequal.js`.
- Look: the client's own colours from the logo (navy ink, blue action, aqua surface), Albert Sans, round radius,
  arrow buttons. Snackworks used as a mood reference only (bright food photos, round/soft tiles, one action a section).
- Sections: hero (muffin trays) · six product lines (photo swaps per row) · "How we work" statement (word-highlight)
  · three-step process (photo-chapters scroll moment) · SQF / certifications (dark band) · brand partners + retailers
  (Kroger, Meijer, Target as text, never logos) · founders · FAQ · project questionnaire · footer.
- Questionnaire = Franz's intake list, in 3 short steps (product → production → contact). Posts to `api/prequal.js`
  (Vercel function), which validates and forwards JSON to `PREQUAL_WEBHOOK_URL` = a Google Apps Script web app
  (`google/prequal-apps-script.gs`, setup in `google/SETUP.md`): row in a Google Sheet + email to Franz. No n8n (Mark).
  Honeypot spam field. Unsent drafts saved on the visitor's device only.
- `vercel.json`: 301s from every old WordPress URL to the matching section; security headers.
- SEO: title/description/OG, Organization JSON-LD, canonical, robots.txt, sitemap.xml.

## Facts used (all from the old site or Mark)
Founded 2022 via Avalon partnership; 20 employees; woman owned; Bellevue St, Detroit; founders Suzanne Dysart and
Franz Narowski; SQF Food Safety Code (per Mark, not in public SQFI search); NSF, Non-GMO Project, Certified Plant Based
badges (from old site); partners Avalon, Cool Jacks, D'Vine; retailers Kroger, Meijer, Target (per Mark).
Partner one-liners ("Ice cream sandwiches", "Cookies") are my inference from names — confirm.

## Open / next
- Franz's Drive "Marketing" folder (shared with mark@harburgautomation.com) isn't synced locally: Mark to add a
  shortcut to My Drive, then swap in new photos/videos (plant/clean-room photo for the SQF section first).
- Mark/Franz to follow `google/SETUP.md`, send the /exec URL; set PREQUAL_WEBHOOK_URL + PREQUAL_WEBHOOK_SECRET on Vercel; send one test.
- Deploy: install Vercel CLI, link project, set env vars, point DNS from WordPress host.
- Confirm with owners: show full street address and phone? (kit rule kept them off: street + city only.)
- Google Search Console: verify the new deployment, submit sitemap, watch the redirects in Coverage.
- Gate status at end of session: PASS, with 2 waived findings (`.taste-skill/waivers.json`).

## 2026-12-21 update
- Added Mark's new photos (source-assets/new-2026-12-21): hero now the full-res muffin trays; product lines use the
  dough racks, cookie cakes, stuffed cookie cut; process is 4 chapters (heart cookie cake, cookie stacks, sprinkle
  sandwich clamshells, bagged case); partners section has a photo carousel (Avalon oatmeal + Avalon packs).
- Product photos are carousels (manual: arrows, keys, swipe; `public/carousel.js`), per Mark.
- Brand waves (indigo #4f4bb0, cyan #19bfe8, lime #a8d860) redrawn from the old site's header/footer art as
  `public/img/wave.svg`: hero foot, dark footer top, 3px gradient line on the nav, SQF tile gradient. Per Mark.
- Flyer facts added: Kosher Michigan certification (type tile until they send the KM logo file), Bakery + Creamery,
  multi-head deposited mini muffins and brownie bites, flow-wrapped ice cream sandwiches, branded tubbed ice cream.
- Form video is the 4K rack walk (IMG_7429, web copy 1280).
- Waiting on: the three Photos-library videos (F40D0896…, 3BF53F7E…, D643D747…) are iCloud-only; Mark to export
  them. One "_1_106" clip gets cut to start at 7.5 s (confirm which).
- Not used: IMG_0424 scones (not a listed line), IMG_6960 (shows a customer's "Molly Bz" case label), the Avalon cake
  sell sheet screenshot (Avalon's own artwork), the flyer's phone/email (kept off per kit rules; owners to decide).
- Gate: PASS with 4 waivers (`.taste-skill/waivers.json`).
- 2026-12-21 (later): banner is now IMG_6301 (multi-head depositor) as a silent looping film with a pause button
  (`public/film.js`; stays still under reduced motion). IMG_6918 cut to start at 7.5 s (dough mixing) sits beside the
  questionnaire. IMG_0309 (forklift loading a trailer, 12 s landscape crop) is the "Store and ship" step. The old
  muffin-tray photo moved into the mini-muffins carousel. Gate: PASS.
- Feedback bubble (local only): `npm run review` → http://127.0.0.1:4321. Bubble bottom-left (or press F), point at an
  element, write the change; notes land in `feedback/comments.json` with selector, section, text and screen width.
  Served by `scripts/feedback-server.mjs`, which injects `scripts/feedback-client.js` at request time; nothing ships.
- 2026-12-21: review round 1 — all 13 bubble notes done (feedback/comments.json). Gate PASS, 5 waivers.
- 2026-12-21: review round 2 — notes 14-18 done (row highlight, 1 s slideshow with pause, stuffed photo leads the steps, 'Made with Love in Detroit since 2022', pallets photo). Gate PASS.
- 2026-12-21: round 3 — 8 more photos placed (test bake leads step 1; stuffed x2; cookies x6 incl. frozen pucks; brownie slab + retail box in cakes; ice cream assembly; Avalon PB clamshell in partners); heart on banner card. Gate PASS.
- 2026-12-21 round 4: About rewritten (Suzy and Franz, married, family owned); "Family owned" in hero kicker, facts, footer,
  JSON-LD. Full address 4731 Bellevue St, Detroit, MI 48207 (Mark's request) with a Google Maps / Apple Maps menu.
  Live background = drifting radial colour fields in the logo colours as html/body pseudo-layers (CSS only, still under
  reduced motion); sections transparent over it. Cookie cursor (img/cursor-cookie*.svg) and sprinkle burst on click
  (public/fun.js). Gate closed OPEN after 3 rounds: open = the address/postcode findings (client-given; the gate can't
  accept one) — consistency.mjs with --address-allow "4731 Bellevue St|48207|MI 48207" clears them.
- 2026-12-21 round 5: product lines reordered (Cookies, Stuffed cookies, Cakes and brownies, Mini muffins, Ice cream sandwiches, Ice cream) in list and menu; +5 photos (cookie racks x2, brownies, stuffed sprinkle x2); IMG_6960 from 5 s as a 1.6 s looping tile in How we work. Gate DONE (address only).
- 2026-12-21: background = Mark's Gradient Lab 'aura' (#2a1a5e, #5606ff, #66ccf0, #54ba60, #b4d872, 53deg, slow drift) rebuilt in CSS as html/body pseudo-layers with a 62% white veil (Mark chose: rebuild in code + soften). Grey text darkened to #47505f outside the dark band. Gate DONE (address only).
- 2026-12-21: Back to top link in footer; cookie-style primary buttons (choc chip / sprinkle footer+phone bar / double choc form), footer button bigger (note 23). Gate DONE (address only).
- 2026-12-21: notes 24-26: footer logo 64px on white tile and spacing fixed (address one line); questionnaire chips get product/storage/packaging icons and themed colours, Stuffed renamed Stuffed cookies and reordered; arrows removed from all buttons. Gate DONE (address only).
- 2026-12-21: product line rows get the same product icons as the questionnaire (white tile, dough tint when selected). Gate DONE (address only).
- 2026-12-22: notes 27-29: product-row highlight kept inside its row (pseudo panel, icons 30px); four-step pictures switch whole (no half wipe, site.js syncs .is-shown); footer button no longer squeezed on short screens (rows auto). Waiver swap: contrast (obsolete) -> carousel empty-visual timing. Gate DONE (address only).
- 2026-12-22: owners' round (notes 30-53): real logo in nav + footer; H1 "Contract Bakery Manufacturing / Detroit, MI"; new lead; cookie buttons with chips/sprinkles all over and uneven edge; subtler row highlight, no dots; slideshows 3 s; ice cream lines, creamery and Cool Jacks removed; approach strip = test bake, bagged case, cookie racks, case video (half speed); #process removed; #safety is now "Certifications" logos only (SQF + Kosher Michigan are text tiles until the owners send the logo files; NSF + Plant Based removed); retail band removed; About = "Our Story" with owners' text, facts removed, "Suzanne Dysart"; footer lede "Contract Baking Manufacturing", phone 734-660-0557 (from the flyer; confirm with Google Maps). Gate DONE (address + phone only).

## 2026-12-22: admin, dev site, feedback v2 (spec: ops/ADMIN_SPEC.md, launch steps: ops/LAUNCH.md)
- Built and tested locally (Chrome e2e: login, text edit, photo upload, Claude note, all admin tabs, publish, undo, 390 px).
- Live = `main` → freshcoastbaking.com; dev = `dev` branch → dev.freshcoastbaking.com (login only, noindex, bubble on).
- Copy lives in src/content/site.json (data-edit keys); owners' edits are pending in Postgres, shown on dev by public/edit-overlay.js, written into site.json and merged dev→main on Publish; Undo restores main's earlier tree.
- "Claude makes the change" notes → GitHub repository_dispatch → .github/workflows/claude-feedback.yml (dev branch only) → /api/hooks/claude.
- Local: `npm run review` (dev mode, PGlite in .data, uploads in .data/uploads); first login `node scripts/admin-user.mjs add <email> "<name>" admin`.
- Waiting on Mark: GitHub repo, Vercel Pro team + Neon + Blob, env vars, Anthropic key with cap, Resend + DNS, Search Console verification method, SQF + Kosher Michigan logo files, phone confirm.
- 2026-12-23: switched hosting to **Cloudflare Pages** (Mark: free for business use, 100 MB uploads). Vercel files removed;
  functions/ (API, prequal, uploads from R2, _middleware gate: everything but PUBLIC_HOSTS needs a session),
  public/_redirects + _headers, wrangler.toml (R2 binding UPLOADS). scrypt/sessions verified in workerd; gate/redirects/
  headers verified in `wrangler pages dev`; full Chrome e2e passes locally. Launch steps: ops/LAUNCH.md (Cloudflare).
  Waiting on Mark: business Cloudflare account + Git connect, Neon, `npx wrangler login`, GitHub token, Anthropic key.
