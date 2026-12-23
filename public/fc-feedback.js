/* Feedback bubble for the dev site (dev.freshcoastbaking.com), signed-in owners only. Replaces the local-only
   scripts/feedback-client.js. Flow (modelled on vici-platform): What kind? → How important? → Point at it / Whole page →
     - pointed at text with data-edit        → "Edit this text" (saved as a pending edit, shown on dev at once)
     - pointed at a photo/video (data-edit-photo, or a slide/figure holding one) → "Replace this photo/video"
     - anything else, or "Describe a change instead" → description + "Who should handle it?" (Claude on dev / Mark)
   Also lists My notes (status, replies, reply box) and links to the admin. Contract: ops/ADMIN_SPEC.md.
   Uploads: Vercel caps request bodies at 4.5 MB (server limit 4.4 MB), so photos are resized here to ≤ 2400 px and
   re-encoded as JPEG 0.85 (PNG kept only when it has transparency and stays under 4 MB); videos only up to 4 MB.
   Keys: F starts pointing (when not typing), Esc cancels pointing / closes, Cmd/Ctrl+Enter sends. */
(() => {
  if (window.__fcFeedback) return; window.__fcFeedback = true;

  const KINDS = [['bug', 'Bug'], ['change', 'Change this'], ['idea', 'Idea'], ['question', 'Question']];
  const IMPORTANCE = [['nice', 'Nice to have'], ['needed', 'Needed'], ['urgent', 'Urgent']];
  const STATUS = { new: 'New', in_progress: 'In progress', ready: 'Ready to review', published: 'Live', wont_do: 'Won’t do' };
  const IMG_IN = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];   // what owners may pick (HEIC decodes in Safari)
  const VIDEO_TYPES = ['video/mp4'];
  const MB = 1048576, SERVER_MAX = 4.4 * MB, VIDEO_MAX = 4 * MB, PNG_KEEP_MAX = 4 * MB, IMG_EDGE = 2400, JPEG_Q = 0.85;
  const VIDEO_TOO_BIG = 'Videos over 4 MB are too big to upload here. Send it to Mark and he’ll add it.';
  const TOAST_EDIT = 'Saved on the dev site. It goes live when someone presses Publish in the admin.';
  const SIGNED_OUT = 'You’ve been signed out. Open the admin to sign in again, then come back.';

  // ---- API (same origin, session cookie; X-FC: 1 on everything that changes something)
  const api = async (path, { method = 'GET', body } = {}) => {
    const opts = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (method !== 'GET') opts.headers['X-FC'] = '1';
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    let res, j = {};
    try { res = await fetch(path, opts); } catch { throw new Error('That didn’t send (no connection?). What you typed is still here; try again.'); }
    try { j = await res.json(); } catch {}
    if (res.status === 401) throw Object.assign(new Error(SIGNED_OUT), { signedOut: true });
    if (!res.ok || j.ok === false) throw new Error(j.message || 'Something went wrong. Please try again.');
    return j;
  };
  // raw upload with progress (fetch has no upload progress)
  const upload = (blob, name, onProgress) => new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/upload'); x.withCredentials = true;
    x.setRequestHeader('Content-Type', blob.type);
    x.setRequestHeader('X-Filename', name);
    x.setRequestHeader('X-FC', '1');
    x.setRequestHeader('Accept', 'application/json');
    x.upload.onprogress = e => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onerror = () => reject(new Error('The upload stopped (no connection?). Please try again.'));
    x.onload = () => {
      let j = {}; try { j = JSON.parse(x.responseText); } catch {}
      if (x.status === 401) return reject(Object.assign(new Error(SIGNED_OUT), { signedOut: true }));
      if (x.status === 413 && !j.message) return reject(new Error('That file is too big to upload here (4 MB limit). Send it to Mark and he’ll add it.'));
      if (x.status < 200 || x.status >= 300 || j.ok === false || !j.url) return reject(new Error(j.message || 'The upload didn’t work. Please try again.'));
      resolve(j.url);
    };
    x.send(blob);
  });

  const start = async () => {
    let me;
    try { me = (await api('/api/auth/me')).user; } catch { return; }   // not signed in: no bubble at all
    if (me) build(me);
  };

  function build(me) {
    // ---------------------------------------------------------------- shadow DOM
    const host = document.createElement('div');
    host.id = 'fc-feedback-host';
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483000';
    document.documentElement.appendChild(host);
    const root = host.attachShadow({ mode: 'open' });
    const chips = (name, list, legend) => `<fieldset class="chips"><legend>${legend}</legend>${list.map(([v, t]) =>
      `<label class="chip"><input type="radio" name="${name}" value="${v}"><span>${t}</span></label>`).join('')}</fieldset>`;
    root.innerHTML = `
<style>
  :host { all: initial; }
  * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  [hidden] { display: none !important; }
  button, input, textarea, a { font: inherit; color: inherit; }
  :focus-visible { outline: 3px solid #f2b705; outline-offset: 2px; }
  .bubble { pointer-events: auto; position: fixed; left: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); width: 56px; height: 56px; border-radius: 50%;
    border: 2px solid #fff; cursor: pointer; background: #2547c9; color: #fff; box-shadow: 0 6px 20px rgb(20 32 58 / .35); display: grid; place-items: center; padding: 0; }
  .bubble:hover { background: #1d3aa8; }
  .bubble svg { width: 26px; height: 26px; }
  .count { position: absolute; top: -5px; right: -5px; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; background: #d92d20; color: #fff;
    font: 700 12px/22px sans-serif; text-align: center; border: 2px solid #fff; box-sizing: content-box; }
  .panel { pointer-events: auto; position: fixed; left: 16px; bottom: calc(84px + env(safe-area-inset-bottom)); width: min(420px, calc(100vw - 32px));
    max-height: min(78vh, 680px); display: flex; flex-direction: column; background: #fff; color: #14203a; border-radius: 16px;
    box-shadow: 0 16px 48px rgb(20 32 58 / .32); font-size: 15px; line-height: 1.4; }
  .head { display: flex; align-items: center; gap: 8px; padding: 12px 12px 0 16px; }
  .head h2 { margin: 0; font-size: 17px; font-weight: 700; flex: 1; }
  .tabs { display: flex; gap: 4px; padding: 6px 16px 0; border-bottom: 1px solid #e3e7ee; }
  .tab { min-height: 44px; padding: 0 12px; border: 0; background: none; cursor: pointer; font-weight: 600; color: #4a5468; border-bottom: 3px solid transparent; }
  .tab[aria-selected="true"] { color: #2547c9; border-bottom-color: #2547c9; }
  .body { overflow: auto; padding: 14px 16px 16px; display: grid; gap: 14px; overscroll-behavior: contain; }
  fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
  legend, .label { font-size: 14px; font-weight: 700; margin-bottom: 6px; padding: 0; display: block; }
  .opt { font-weight: 400; color: #626b7c; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chips legend { width: 100%; }
  .chip { position: relative; }
  .chip input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
  .chip span { display: inline-flex; align-items: center; min-height: 44px; padding: 0 14px; border-radius: 999px; border: 1px solid #c9cfdb; background: #fff; font-size: 14px; font-weight: 600; cursor: pointer; }
  .chip input:checked + span { background: #2547c9; border-color: #2547c9; color: #fff; }
  .chip input:focus-visible + span { outline: 3px solid #f2b705; outline-offset: 2px; }
  .chip input[value="urgent"]:checked + span { background: #b42318; border-color: #b42318; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .btn { min-height: 44px; padding: 0 16px; border-radius: 999px; border: 1px solid #c9cfdb; background: #fff; color: #14203a; font-size: 14px; font-weight: 600;
    cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; text-decoration: none; }
  .btn:hover { border-color: #14203a; }
  .btn--primary { background: #2547c9; border-color: #2547c9; color: #fff; }
  .btn--primary:hover { background: #1d3aa8; border-color: #1d3aa8; }
  .btn[disabled] { opacity: .7; cursor: progress; }
  .btn--ghost { border-color: transparent; background: none; }
  .icon { width: 44px; padding: 0; }
  .kbd { font: 600 11px/1 ui-monospace, monospace; border: 1px solid currentColor; border-radius: 4px; padding: 2px 4px; opacity: .75; }
  .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(1turn); } }
  .about { display: grid; gap: 8px; padding: 10px 12px; border-radius: 12px; background: #f3f5fa; }
  .about p { margin: 0; font-size: 14px; overflow-wrap: anywhere; }
  .modes { display: flex; gap: 6px; flex-wrap: wrap; }
  textarea { width: 100%; min-height: 96px; resize: vertical; border: 1px solid #c9cfdb; border-radius: 10px; padding: 10px; font-size: 16px; color: #14203a; background: #fff; }
  textarea:focus { border-color: #2547c9; }
  .hint { margin: 4px 0 0; font-size: 13px; color: #626b7c; }
  .err { margin: 0; padding: 8px 10px; border-radius: 8px; background: #fef3f2; color: #b42318; font-size: 14px; }
  .err a { color: inherit; font-weight: 700; }
  .route { display: grid; gap: 6px; }
  .radio { display: flex; gap: 10px; align-items: flex-start; min-height: 44px; padding: 10px 12px; border: 1px solid #c9cfdb; border-radius: 12px; cursor: pointer; font-size: 14px; }
  .radio input { margin: 2px 0 0; width: 18px; height: 18px; accent-color: #2547c9; flex: none; }
  .radio:has(input:checked) { border-color: #2547c9; background: #f0f3fd; }
  .radio small { display: block; color: #626b7c; }
  .file { display: grid; gap: 8px; }
  .file input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .file input:focus-visible + .btn { outline: 3px solid #f2b705; outline-offset: 2px; }
  .preview { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .preview figure { margin: 0; display: grid; gap: 4px; font-size: 12px; color: #626b7c; }
  .preview img, .preview video { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 8px; background: #e3e7ee; display: block; }
  .bar { height: 6px; border-radius: 3px; background: #e3e7ee; overflow: hidden; }
  .bar i { display: block; height: 100%; width: 0; background: #2547c9; transition: width .15s; }
  .pending { margin: 0; font-size: 13px; color: #1d3aa8; background: #f0f3fd; padding: 8px 10px; border-radius: 8px; }
  .pending a { color: inherit; font-weight: 700; }
  .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
  .item { border: 1px solid #e3e7ee; border-radius: 12px; padding: 10px 12px; display: grid; gap: 6px; font-size: 14px; }
  .item.is-done { opacity: .7; }
  .tags { display: flex; flex-wrap: wrap; gap: 4px; }
  .tag { font-size: 12px; font-weight: 700; padding: 3px 8px; border-radius: 999px; background: #eef1f6; color: #14203a; }
  .st-in_progress { background: #fff4d6; color: #7a5200; } .st-ready { background: #dcfae6; color: #085d3a; }
  .st-published { background: #e0e9ff; color: #1d3aa8; } .st-wont_do { background: #f2f4f7; color: #626b7c; }
  .imp-urgent { background: #fee4e2; color: #b42318; }
  .meta { color: #626b7c; font-size: 12px; }
  .txt { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; }
  .replies { list-style: none; margin: 0; padding: 0 0 0 10px; border-left: 3px solid #e3e7ee; display: grid; gap: 6px; }
  .replies b { font-size: 12px; }
  .reply { display: grid; gap: 6px; }
  .reply textarea { min-height: 64px; }
  .empty { color: #626b7c; margin: 0; }
  .foot { display: flex; gap: 8px; justify-content: space-between; align-items: center; padding: 4px 16px; border-top: 1px solid #e3e7ee; font-size: 13px; }
  .foot a { color: #2547c9; font-weight: 700; min-height: 44px; display: inline-flex; align-items: center; }
  .hl { position: fixed; pointer-events: none; border: 2px solid #f2b705; background: rgb(242 183 5 / .14); border-radius: 4px; }
  .hl.can { border-color: #2547c9; background: rgb(37 71 201 / .10); }
  .label-tag { position: fixed; pointer-events: none; background: #14203a; color: #fff; font-size: 12px; padding: 5px 8px; border-radius: 6px; max-width: min(360px, calc(100vw - 16px)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .banner { pointer-events: auto; position: fixed; top: 12px; left: 50%; transform: translateX(-50%); background: #14203a; color: #fff; border-radius: 999px; padding: 6px 6px 6px 16px;
    font-size: 14px; display: flex; gap: 10px; align-items: center; box-shadow: 0 6px 20px rgb(0 0 0 / .25); width: max-content; max-width: calc(100vw - 24px); }
  .pin { pointer-events: auto; position: fixed; width: 28px; height: 28px; border-radius: 50%; border: 2px solid #fff; background: #2547c9; color: #fff;
    font: 700 12px/24px sans-serif; text-align: center; cursor: pointer; box-shadow: 0 2px 8px rgb(0 0 0 / .3); padding: 0; }
  .pin::before { content: ""; position: absolute; inset: -8px; }
  .toast { pointer-events: auto; position: fixed; left: 50%; transform: translateX(-50%); bottom: calc(16px + env(safe-area-inset-bottom)); width: max-content; max-width: min(460px, calc(100vw - 24px));
    background: #14203a; color: #fff; border-radius: 12px; padding: 12px 14px; font-size: 14px; box-shadow: 0 8px 24px rgb(0 0 0 / .3); display: flex; gap: 10px; align-items: center; }
  .toast .btn { min-height: 44px; background: none; color: #fff; border-color: rgb(255 255 255 / .5); flex: none; }
  @media (max-width: 639px) {
    /* keep clear of the site's phone action bar (64px + safe area) */
    .bubble { bottom: calc(76px + env(safe-area-inset-bottom)); left: 12px; width: 52px; height: 52px; }
    .bubble[aria-expanded="true"] { display: none; }   /* the sheet covers it; it has its own close button */
    .panel { left: 0; right: 0; bottom: 0; width: 100%; max-height: 90vh; max-height: 90dvh; border-radius: 16px 16px 0 0; padding-bottom: env(safe-area-inset-bottom); }
    .toast { bottom: calc(140px + env(safe-area-inset-bottom)); }
    .banner { top: 8px; font-size: 13px; }
  }
  @media (prefers-reduced-motion: reduce) { * { transition: none !important; } .spin { animation-duration: 2.4s; } }
</style>
<div class="pins"></div>
<div class="hl" hidden></div>
<div class="label-tag" hidden></div>
<div class="banner" hidden><span id="fc-banner-msg">Click the part you mean</span><button class="btn" type="button" data-act="cancel-pick">Cancel <span class="kbd">Esc</span></button></div>
<div class="panel" hidden role="dialog" aria-modal="true" aria-labelledby="fc-title">
  <div class="head"><h2 id="fc-title">Feedback &amp; edits</h2><button class="btn btn--ghost icon" type="button" data-act="close" aria-label="Close feedback">
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
  <div class="tabs" role="tablist" aria-label="Feedback">
    <button class="tab" type="button" role="tab" id="fc-tab-new" aria-controls="fc-new" aria-selected="true" data-tab="new">New note</button>
    <button class="tab" type="button" role="tab" id="fc-tab-mine" aria-controls="fc-mine" aria-selected="false" tabindex="-1" data-tab="mine">My notes <span class="mine-count"></span></button>
  </div>
  <form class="body" id="fc-new" role="tabpanel" aria-labelledby="fc-tab-new" novalidate>
    <p class="pending" hidden></p>
    ${chips('fc-kind', KINDS, 'What kind? <span class="opt">(required)</span>')}
    ${chips('fc-imp', IMPORTANCE, 'How important? <span class="opt">(required)</span>')}
    <div role="group" aria-labelledby="fc-about-l">
      <span class="label" id="fc-about-l">What is it about?</span>
      <div class="about">
        <p class="about-what" aria-live="polite">The whole page</p>
        <div class="row">
          <button class="btn btn--primary" type="button" data-act="pick">Point at it <span class="kbd" aria-hidden="true">F</span></button>
          <button class="btn" type="button" data-act="whole" hidden>Whole page instead</button>
        </div>
      </div>
    </div>
    <div class="modes" role="group" aria-label="What to do" hidden></div>
    <div class="m-text" hidden>
      <label class="label" for="fc-newtext">New text <span class="opt">(required)</span></label>
      <textarea id="fc-newtext" rows="4" maxlength="4000" aria-describedby="fc-newtext-h"></textarea>
      <p class="hint" id="fc-newtext-h">Enter starts a new line. It shows on the dev site straight away; the live site changes when someone presses Publish.</p>
    </div>
    <div class="m-photo file" hidden>
      <span class="label" id="fc-file-l">New photo <span class="opt">(required)</span></span>
      <div class="row"><input type="file" id="fc-file" aria-labelledby="fc-file-l" aria-describedby="fc-file-h"><label class="btn" for="fc-file">Choose a file</label><span class="file-name meta"></span></div>
      <p class="hint" id="fc-file-h"></p>
      <div class="preview" hidden><figure><span class="was"></span><figcaption>Now</figcaption></figure><figure><span class="will"></span><figcaption>New</figcaption></figure></div>
      <div class="bar" hidden aria-hidden="true"><i></i></div>
    </div>
    <div class="m-desc">
      <label class="label" for="fc-comment"><span class="desc-l">Describe it</span> <span class="opt desc-req">(required)</span></label>
      <textarea id="fc-comment" rows="4" maxlength="4000"></textarea>
    </div>
    <fieldset class="route m-route">
      <legend>Who should handle it?</legend>
      <label class="radio"><input type="radio" name="fc-route" value="claude"><span>Claude makes the change on the dev site<small>It shows here as Ready to review; then Publish it from the admin.</small></span></label>
      <label class="radio"><input type="radio" name="fc-route" value="manual"><span>Leave it for Mark<small>Mark reads it and replies here.</small></span></label>
    </fieldset>
    <p class="err" role="alert" hidden></p>
    <p class="sr-status" role="status" aria-live="polite" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)"></p>
    <div class="row"><button class="btn btn--primary send" type="submit"><span class="spin" hidden aria-hidden="true"></span><span class="send-l">Send</span></button><button class="btn" type="button" data-act="reset">Clear</button><span class="meta" aria-hidden="true">or <span class="kbd">⌘</span>/<span class="kbd">Ctrl</span> + <span class="kbd">Enter</span></span></div>
  </form>
  <div class="body" id="fc-mine" role="tabpanel" aria-labelledby="fc-tab-mine" hidden>
    <label class="radio"><input type="checkbox" class="show-done"><span>Show finished notes</span></label>
    <p class="mine-err err" role="alert" hidden></p>
    <ul class="list"></ul>
  </div>
  <div class="foot"><span class="meta who"></span><a href="/admin/">Open admin →</a></div>
</div>
<button class="bubble" type="button" aria-haspopup="dialog" aria-expanded="false" aria-label="Feedback and edits">
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h7M8.5 14h4"/></svg>
  <span class="count" hidden aria-hidden="true"></span>
</button>
<div class="toasts" role="status" aria-live="polite"></div>`;

    const $ = s => root.querySelector(s);
    const $$ = s => [...root.querySelectorAll(s)];
    const bubble = $('.bubble'), panel = $('.panel'), form = $('#fc-new'), mine = $('#fc-mine'), list = $('.list'), count = $('.count');
    const hl = $('.hl'), tagEl = $('.label-tag'), banner = $('.banner'), pins = $('.pins'), toasts = $('.toasts');
    const aboutWhat = $('.about-what'), wholeBtn = $('[data-act="whole"]'), pickBtn = $('[data-act="pick"]'), modes = $('.modes');
    const mText = $('.m-text'), mPhoto = $('.m-photo'), mRoute = $('.m-route');
    const newText = $('#fc-newtext'), comment = $('#fc-comment'), fileIn = $('#fc-file'), err = $('.err'), send = $('.send');
    const sendL = $('.send-l'), spin = $('.spin'), srStatus = $('.sr-status');
    $('.who').textContent = `Signed in as ${me.name || me.email}`;

    // ---------------------------------------------------------------- state
    let notes = [], picking = false, hovered = null, lastFocus = null, routeTouched = false;
    let target = null;      // { el, kind:'text'|'photo'|'none', key }
    let mode = 'desc';      // 'text' | 'photo' | 'desc'
    let file = null, fileUrl = null;
    const inTool = el => el === host || host.contains(el);
    const val = name => root.querySelector(`input[name="${name}"]:checked`)?.value;
    const setVal = (name, v) => { const i = root.querySelector(`input[name="${name}"][value="${v}"]`); if (i) i.checked = true; };
    const busy = text => {
      send.disabled = !!text; spin.hidden = !text; sendL.textContent = text || 'Send';
      if (text && !/%$/.test(text)) srStatus.textContent = text;
    };

    // ---------------------------------------------------------------- describing elements
    const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
    const textNodeMode = el => el.getAttribute('data-edit-mode') === 'text-node';
    // the text an owner edits: data-edit-mode="text-node" → only the element's own direct text (not icons, links, muted spans)
    const textNow = el => textNodeMode(el)
      ? clean([...el.childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue).join(''))
      : (el.innerText || el.textContent || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    const cssPath = el => {
      if (!(el instanceof Element)) return '';
      const k = el.getAttribute('data-edit'), p = el.getAttribute('data-edit-photo');
      if (k) return `[data-edit="${CSS.escape(k)}"]`;
      if (p) return `${el.localName}[data-edit-photo="${CSS.escape(p)}"]`;
      const parts = [];
      while (el && el.nodeType === 1 && el !== document.body && parts.length < 7) {
        if (el.id) { parts.unshift('#' + CSS.escape(el.id)); break; }
        let s = el.localName;
        const cls = [...el.classList].filter(c => !/^(is-|m-|mo-js|has-)/.test(c)).slice(0, 2);
        if (cls.length) s += '.' + cls.map(c => CSS.escape(c)).join('.');
        const par = el.parentElement;
        if (par) { const same = [...par.children].filter(c => c.localName === el.localName); if (same.length > 1) s += `:nth-of-type(${same.indexOf(el) + 1})`; }
        parts.unshift(s); el = el.parentElement;
      }
      return parts.join(' > ');
    };
    const KIND_NAMES = { img: 'Photo', video: 'Video', h1: 'Main heading', h2: 'Heading', h3: 'Subheading', h4: 'Subheading', p: 'Text', a: 'Link',
      button: 'Button', li: 'List item', form: 'Form', input: 'Field', section: 'Section', figure: 'Picture', blockquote: 'Quote', nav: 'Menu',
      footer: 'Footer', header: 'Header', address: 'Address' };
    const label = el => {
      const k = KIND_NAMES[el.localName] || (el.closest('a') ? 'Link' : 'Text');
      const t = clean(el.getAttribute('alt') || (el.matches('[data-edit]') ? textNow(el) : '') || el.getAttribute('aria-label') || el.innerText);
      return t ? `${k}: ${t.slice(0, 70)}${t.length > 70 ? '…' : ''}` : k;
    };
    const visibleMedia = scope => [...scope.querySelectorAll('img[data-edit-photo], video[data-edit-photo]')]
      .filter(m => { const r = m.getBoundingClientRect(); return r.width && r.height; });

    // What did they point at? Editable text wins (it sits on top of hero photos), then a photo/video, then anything.
    const resolve = (x, y, fallback) => {
      const stack = (document.elementsFromPoint ? document.elementsFromPoint(x, y) : [fallback])
        .filter(e => e && !inTool(e) && e !== document.documentElement && e !== document.body);
      const top = stack[0] || (fallback && !inTool(fallback) ? fallback : null);
      if (!top) return null;
      const editEl = top.closest('[data-edit]');
      if (editEl) return { el: editEl, kind: 'text', key: editEl.getAttribute('data-edit') };
      let photoEl = top.closest('img[data-edit-photo], video[data-edit-photo]');
      if (!photoEl) {   // a carousel slide, its controls area, or a figure holding one
        const holder = top.closest('figure, .carousel__slide, [data-carousel]');
        if (holder) photoEl = visibleMedia(holder)[0] || null;
      }
      if (!photoEl) {   // a photo under a see-through overlay, caption scrim or pause button
        for (const e of stack.slice(0, 6)) {
          if (e.matches('img[data-edit-photo], video[data-edit-photo]')) { photoEl = e; break; }
          if (e.matches('section, main, footer, header')) break;
        }
      }
      if (photoEl) return { el: photoEl, kind: 'photo', key: photoEl.getAttribute('data-edit-photo') };
      return { el: top, kind: 'none' };
    };

    // ---------------------------------------------------------------- toasts (aria-live region)
    let toastTimer = 0;
    const toast = (msg, action) => {
      const t = document.createElement('div'); t.className = 'toast';
      const s = document.createElement('span'); s.textContent = msg; t.appendChild(s);
      if (action) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = action.label; b.onclick = () => { t.remove(); action.run(); }; t.appendChild(b); }
      toasts.replaceChildren(t);
      clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), action ? 9000 : 6000);
    };

    // ---------------------------------------------------------------- panel open/close + focus trap
    const focusables = () => $$('.panel button, .panel a[href], .panel input, .panel textarea')
      .filter(e => !e.disabled && e.offsetParent !== null && e.tabIndex !== -1 && !(e.type === 'radio' && !e.checked && root.querySelector(`input[name="${e.name}"]:checked`)));
    const openPanel = focusEl => {
      if (panel.hidden && !picking) lastFocus = document.activeElement;
      panel.hidden = false; bubble.setAttribute('aria-expanded', 'true');
      window.fcOverlay?.marks?.(true); showPending(); placePins();
      setTimeout(() => (focusEl && !focusEl.closest('[hidden]') ? focusEl : root.querySelector('input[name="fc-kind"]:checked') || pickBtn).focus(), 0);
    };
    const closePanel = () => {
      panel.hidden = true; bubble.setAttribute('aria-expanded', 'false');
      window.fcOverlay?.marks?.(false); pins.replaceChildren();
      (lastFocus && lastFocus !== document.body && !inTool(lastFocus) && lastFocus.isConnected ? lastFocus : bubble).focus?.();
    };
    bubble.onclick = () => (panel.hidden ? openPanel() : closePanel());
    panel.addEventListener('keydown', e => {
      if (e.key !== 'Tab') return;
      const f = focusables(); if (!f.length) return;
      const first = f[0], last = f[f.length - 1], cur = root.activeElement;
      if (e.shiftKey && (cur === first || !panel.contains(cur))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (cur === last || !panel.contains(cur))) { e.preventDefault(); first.focus(); }
    });

    // tabs (left/right arrows move between them)
    const showTab = name => {
      $$('.tab').forEach(t => { const on = t.dataset.tab === name; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
      form.hidden = name !== 'new'; mine.hidden = name !== 'mine';
      if (name === 'mine') loadNotes();
    };
    $$('.tab').forEach(t => {
      t.onclick = () => showTab(t.dataset.tab);
      t.onkeydown = e => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault(); const o = $(`.tab[data-tab="${t.dataset.tab === 'new' ? 'mine' : 'new'}"]`); showTab(o.dataset.tab); o.focus();
      };
    });

    // ---------------------------------------------------------------- form state
    const showPending = () => {
      const p = $('.pending'), e = window.fcOverlay?.edited?.() || [];
      p.hidden = !e.length;
      if (!e.length) return;
      p.replaceChildren(`${e.length} edit${e.length > 1 ? 's' : ''} on this page ${e.length > 1 ? 'are' : 'is'} on the dev site but not live yet (dashed outline). `);
      const a = document.createElement('a'); a.href = '/admin/#edits'; a.textContent = 'Review and publish'; p.appendChild(a);
    };
    const defaultRoute = () => { if (!routeTouched) setVal('fc-route', ['change', 'bug'].includes(val('fc-kind')) ? 'claude' : 'manual'); };
    $$('input[name="fc-kind"]').forEach(i => i.addEventListener('change', () => { defaultRoute(); syncMode(); }));
    $$('input[name="fc-route"]').forEach(i => i.addEventListener('change', () => { routeTouched = true; }));

    const modeBtn = (m, text) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.dataset.mode = m; b.textContent = text; b.setAttribute('aria-pressed', 'false'); return b; };
    const currentText = t => {
      const e = (window.fcOverlay?.edited?.() || []).find(x => x.key === t.key && x.type === 'text');
      return e ? String(e.value) : textNow(t.el);
    };
    const setTarget = t => {
      target = t; modes.replaceChildren(); hl.hidden = true;
      if (!t) {
        aboutWhat.textContent = 'The whole page'; wholeBtn.hidden = true; pickBtn.firstChild.textContent = 'Point at it ';
        modes.hidden = true; mode = 'desc'; syncMode(); return;
      }
      aboutWhat.textContent = `About: ${label(t.el)}`; wholeBtn.hidden = false; pickBtn.firstChild.textContent = 'Point again ';
      if (t.kind === 'text') {
        const n = document.querySelectorAll(`[data-edit="${CSS.escape(t.key)}"]`).length;
        if (n > 1) aboutWhat.textContent += ` (on the page ${n} times; all of them change)`;
        modes.append(modeBtn('text', 'Edit this text'), modeBtn('desc', 'Describe a change instead')); mode = 'text'; newText.value = currentText(t);
      } else if (t.kind === 'photo') {
        modes.append(modeBtn('photo', t.el.localName === 'video' ? 'Replace this video' : 'Replace this photo'), modeBtn('desc', 'Describe a change instead'));
        mode = 'photo'; setupPhoto(t.el);
      } else mode = 'desc';
      modes.hidden = t.kind === 'none';
      syncMode();
    };
    const syncMode = () => {
      modes.querySelectorAll('[data-mode]').forEach(b => { const on = b.dataset.mode === mode; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('btn--primary', on); });
      mText.hidden = mode !== 'text'; mPhoto.hidden = mode !== 'photo';
      const direct = mode !== 'desc';
      mRoute.hidden = direct;
      $('.desc-l').textContent = direct ? 'Note for the team' : 'Describe it';
      $('.desc-req').textContent = direct ? '(optional)' : '(required)';
      comment.placeholder = direct ? 'e.g. Updated for the new season'
        : ({ bug: 'e.g. The photo is cut off on my phone', idea: 'e.g. Show the new pumpkin muffin here', question: 'e.g. Can we add our hours?' }[val('fc-kind')]
          || 'e.g. Make this photo bigger, or move this section above the map');
      if (direct && val('fc-kind') !== 'change' && val('fc-kind') !== 'bug') setVal('fc-kind', 'change');
      showError('');
    };
    modes.addEventListener('click', e => {
      const b = e.target.closest('[data-mode]'); if (!b) return;
      mode = b.dataset.mode; syncMode(); (mode === 'text' ? newText : mode === 'photo' ? fileIn : comment).focus();
    });

    // ---------------------------------------------------------------- photo / video picker
    const setupPhoto = el => {
      const isVideo = el.localName === 'video';
      fileIn.accept = (isVideo ? VIDEO_TYPES : IMG_IN).join(',');
      $('#fc-file-h').textContent = isVideo ? 'MP4 video, up to 4 MB (a few seconds, silent: it plays muted on a loop). Bigger videos: send them to Mark.'
        : 'JPG, PNG, WebP or iPhone photo. It’s resized for the web before upload, and location data is removed.';
      $('#fc-file-l').firstChild.textContent = isVideo ? 'New video ' : 'New photo ';
      clearFile();
    };
    const clearFile = () => {
      file = null; if (fileUrl) URL.revokeObjectURL(fileUrl); fileUrl = null; fileIn.value = '';
      $('.file-name').textContent = ''; $('.preview').hidden = true; $('.bar').hidden = true; $('.bar i').style.width = '0';
      $('.was').replaceChildren(); $('.will').replaceChildren();
    };
    const mediaEl = (tag, src) => {
      const m = document.createElement(tag); m.src = src;
      if (tag === 'video') { m.muted = true; m.loop = true; m.playsInline = true; m.autoplay = true; } else m.alt = '';
      return m;
    };
    const EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', mp4: 'video/mp4', m4v: 'video/mp4' };
    fileIn.addEventListener('change', () => {
      const f = fileIn.files?.[0]; showError('');
      if (!f || !target) return;
      const isVideo = target.el.localName === 'video';
      const type = f.type || EXT[(f.name.split('.').pop() || '').toLowerCase()] || '';
      if (isVideo) {
        if (!VIDEO_TYPES.includes(type)) { clearFile(); return showError('This spot needs an MP4 video.'); }
        if (f.size > VIDEO_MAX) { clearFile(); return showError(VIDEO_TOO_BIG); }
      } else if (!IMG_IN.includes(type)) { clearFile(); return showError('This spot needs a photo (JPG, PNG, WebP or iPhone photo).'); }
      file = f.type ? f : new File([f], f.name, { type });
      if (fileUrl) URL.revokeObjectURL(fileUrl); fileUrl = URL.createObjectURL(file);
      $('.file-name').textContent = `${f.name} (${(f.size / MB).toFixed(1)} MB)`;
      $('.was').replaceChildren(mediaEl(isVideo ? 'video' : 'img', target.el.currentSrc || target.el.getAttribute('src') || ''));
      const will = mediaEl(isVideo ? 'video' : 'img', fileUrl);
      if (!isVideo) will.onerror = () => { $('.will').textContent = 'No preview in this browser; it will still be converted on upload if possible.'; };
      $('.will').replaceChildren(will);
      $('.preview').hidden = false;
    });

    // Photos: decode (an <img> applies EXIF rotation; Safari also reads HEIC), scale to ≤ 2400 px, re-encode.
    // Re-encoding keeps uploads under Vercel's 4.5 MB body limit and drops GPS/camera data from the file.
    const decode = f => new Promise((resolve, reject) => {
      const url = URL.createObjectURL(f), img = new Image();
      img.onload = () => resolve({ img, done: () => URL.revokeObjectURL(url) });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(/heic|heif/i.test(f.type + f.name)
        ? 'This browser can’t open iPhone (HEIC) photos. Open it in Photos and share or export it as JPG, or use Safari.'
        : 'That photo couldn’t be opened. Try saving it as a JPG first.')); };
      img.src = url;
    });
    const toBlob = (c, type, q) => new Promise(r => c.toBlob(r, type, q));
    const hasAlpha = c => {
      const s = document.createElement('canvas'); s.width = Math.min(200, c.width); s.height = Math.min(200, c.height);
      const x = s.getContext('2d'); x.drawImage(c, 0, 0, s.width, s.height);
      const d = x.getImageData(0, 0, s.width, s.height).data;
      for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
      return false;
    };
    const prepareImage = async f => {
      const { img, done } = await decode(f);
      try {
        const w = img.naturalWidth, h = img.naturalHeight, scale = Math.min(1, IMG_EDGE / Math.max(w, h));
        const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
        const ctx = c.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, c.width, c.height);
        if (f.type === 'image/png' && seeThrough(c)) {
          const png = await toBlob(c, 'image/png');
          if (png && png.size < PNG_KEEP_MAX) return { blob: png, ext: 'png' };
          // too heavy as PNG: JPEG on white (transparency is lost)
        }
        ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.globalCompositeOperation = 'source-over';
        const jpg = await toBlob(c, 'image/jpeg', JPEG_Q);
        if (!jpg) throw new Error('That photo couldn’t be converted. Try saving it as a JPG first.');
        if (jpg.size > SERVER_MAX) throw new Error('That photo is still too big after resizing. Send it to Mark and he’ll add it.');
        return { blob: jpg, ext: 'jpg' };
      } finally { done(); }
    };
    const seeThrough = c => { try { return hasAlpha(c); } catch { return true; } };
    // X-Filename must be plain ASCII (request headers can't carry “Café.jpg”)
    const safeName = (n, ext) => {
      const base = (n || 'upload').replace(/\.[^.]+$/, '').normalize('NFKD').replace(/[^\w\-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'upload';
      return `${base}.${ext}`;
    };

    // ---------------------------------------------------------------- pointing
    const bannerMsg = $('#fc-banner-msg');
    const startPick = () => {
      if (picking) return;
      if (panel.hidden) lastFocus = document.activeElement;
      showTab('new');
      picking = true; panel.hidden = true; pins.replaceChildren(); window.fcOverlay?.marks?.(false);
      banner.hidden = false; bannerMsg.textContent = matchMedia('(hover: hover)').matches ? 'Click the part you mean' : 'Tap the part you mean';
      document.documentElement.style.cursor = 'crosshair';
      banner.querySelector('button').focus();
    };
    const stopPick = reopen => {
      picking = false; banner.hidden = true; hl.hidden = true; tagEl.hidden = true; hovered = null; document.documentElement.style.cursor = '';
      if (reopen) openPanel(pickBtn);
    };
    const outline = (t, withTag) => {
      const r = t.el.getBoundingClientRect();
      Object.assign(hl.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      hl.classList.toggle('can', t.kind !== 'none'); hl.hidden = false;
      if (!withTag) { tagEl.hidden = true; return; }
      tagEl.textContent = label(t.el) + (t.kind === 'text' ? ' · you can edit this text' : t.kind === 'photo' ? ' · you can replace this' : '');
      tagEl.style.left = Math.max(8, Math.min(r.left, innerWidth - 368)) + 'px';
      tagEl.style.top = (r.top > 34 ? r.top - 30 : Math.min(r.bottom + 6, innerHeight - 30)) + 'px';
      tagEl.hidden = false;
    };
    document.addEventListener('mousemove', e => {
      if (!picking) return;
      const t = resolve(e.clientX, e.clientY, e.target);
      if (!t || t.el === hovered) return;
      hovered = t.el; outline(t, true);
    }, true);
    // while pointing, the page's own clicks, swipes, links and forms don't fire
    const swallow = e => { if (picking && !inTool(e.target)) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); } };
    ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'auxclick', 'submit'].forEach(t => document.addEventListener(t, swallow, true));
    document.addEventListener('click', e => {
      if (!picking || inTool(e.target)) return;
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      const t = resolve(e.clientX, e.clientY, e.target);
      stopPick(false);
      if (t) { setTarget(t); outline(t, false); setTimeout(() => { if (!picking) hl.hidden = true; }, 1500); }
      openPanel(mode === 'text' ? newText : mode === 'photo' ? fileIn : comment);
    }, true);

    // ---------------------------------------------------------------- send
    const showError = (msg, signedOut) => {
      err.hidden = !msg; err.replaceChildren();
      if (!msg) return;
      err.append(msg);
      if (signedOut) { const a = document.createElement('a'); a.href = '/admin/'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = ' Sign in'; err.append(a); }
    };
    const baseBody = () => {
      const el = target?.el, b = {
        kind: val('fc-kind'), importance: val('fc-imp'), page_path: location.pathname,
        viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio || 1, scroll_y: Math.round(scrollY) },
      };
      if (el) {
        b.selector = cssPath(el); b.element_label = label(el);
        b.element_text = clean(el.matches('img, video') ? (el.getAttribute('alt') || el.getAttribute('aria-label') || el.currentSrc || el.getAttribute('src'))
          : el.matches('[data-edit]') ? textNow(el) : el.innerText).slice(0, 300);
        // what was there before, for the admin's before/after view
        b.old_value = el.matches('img, video') ? (el.getAttribute('src') || '') : (el.matches('[data-edit]') ? textNow(el) : '');
      }
      return b;
    };
    const resetForm = () => {
      setVal('fc-kind', 'change'); setVal('fc-imp', 'nice'); routeTouched = false; defaultRoute();
      comment.value = ''; newText.value = ''; clearFile(); setTarget(null); showError('');
    };
    const editDone = async () => {
      await window.fcOverlay?.refresh?.();
      resetForm(); closePanel();
      toast(TOAST_EDIT, { label: 'Open admin', run: () => { location.href = '/admin/#edits'; } });
    };
    form.addEventListener('submit', async e => {
      e.preventDefault(); if (send.disabled) return;
      showError('');
      if (!val('fc-kind')) return showError('Choose what kind of note this is.');
      if (!val('fc-imp')) return showError('Choose how important it is.');
      const note = comment.value.trim(), body = baseBody();
      if (mode === 'text') {
        const next = newText.value.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim();
        if (!next) { newText.focus(); return showError('Type the new text, or choose “Describe a change instead”.'); }
        if (next === currentText(target)) { newText.focus(); return showError('That’s the same as the text now. Change it, or choose “Describe a change instead”.'); }
        body.edit_key = target.key; body.edit_type = 'text'; body.new_value = next;
        body.comment = note || `Changed the text to: ${next.slice(0, 500)}`;
      } else if (mode === 'photo') {
        if (!file) { fileIn.focus(); return showError('Choose the new file first, or choose “Describe a change instead”.'); }
      } else {
        if (!note) { comment.focus(); return showError('Please describe what you’d like (a sentence is plenty).'); }
        body.comment = note; body.route = val('fc-route') || 'manual';
      }
      try {
        if (mode === 'text') {
          busy('Saving…');
          await api('/api/feedback', { method: 'POST', body });
          await editDone();
        } else if (mode === 'photo') {
          const bar = $('.bar'), fill = $('.bar i'), isVideo = file.type.startsWith('video/');
          busy(isVideo ? 'Checking…' : 'Resizing…');
          const prepared = isVideo ? { blob: file, ext: 'mp4' } : await prepareImage(file);
          if (prepared.blob.size > SERVER_MAX) throw new Error(isVideo ? VIDEO_TOO_BIG : 'That photo is too big to upload here. Send it to Mark and he’ll add it.');
          bar.hidden = false; busy('Uploading…');
          const url = await upload(prepared.blob, safeName(file.name, prepared.ext), p => { fill.style.width = Math.round(p * 100) + '%'; busy(`Uploading ${Math.round(p * 100)}%`); });
          busy('Saving…');
          body.edit_key = target.key; body.edit_type = 'photo'; body.photo_url = url;
          body.comment = note || `Replaced the ${isVideo ? 'video' : 'photo'}.`;
          await api('/api/feedback', { method: 'POST', body });
          await editDone();
        } else {
          busy('Sending…');
          await api('/api/feedback', { method: 'POST', body });
          resetForm(); closePanel();
          toast(body.route === 'claude' ? 'Sent. Claude will make the change on the dev site; the note says Ready to review when it’s done.'
            : 'Sent. Mark will pick it up and reply in My notes.');
        }
        loadNotes();
      } catch (x) {
        showError(x.message, x.signedOut);
      } finally {
        busy(''); srStatus.textContent = ''; $('.bar').hidden = true;
      }
    });
    form.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); } });

    // ---------------------------------------------------------------- my notes
    const findEl = n => { try { return n.page_path === location.pathname && n.selector ? document.querySelector(n.selector) : null; } catch { return null; } };
    const flash = el => {
      el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      setTimeout(() => { outline({ el, kind: 'none' }, false); setTimeout(() => { hl.hidden = true; }, 1600); }, 450);
    };
    const tag = (text, cls) => { const s = document.createElement('span'); s.className = 'tag ' + (cls || ''); s.textContent = text; return s; };
    const nameOf = (list, v) => (list.find(k => k[0] === v) || [v, v])[1];
    const isDone = n => n.status === 'published' || n.status === 'wont_do';
    const when = d => { try { return d ? new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; } catch { return ''; } };
    const btn = text => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = text; return b; };
    const renderNotes = () => {
      const open = notes.filter(n => !isDone(n));
      const ready = notes.filter(n => n.status === 'ready').length;
      count.hidden = !ready; count.textContent = ready;
      bubble.setAttribute('aria-label', ready ? `Feedback and edits, ${ready} ready to review` : 'Feedback and edits');
      $('.mine-count').textContent = open.length ? `(${open.length})` : '';
      const showDone = $('.show-done').checked;
      const shown = notes.filter(n => showDone || !isDone(n)).sort((a, b) =>
        (b.status === 'ready') - (a.status === 'ready') || new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));
      list.replaceChildren();
      if (!shown.length) {
        const li = document.createElement('li'), p = document.createElement('p'); p.className = 'empty';
        p.textContent = notes.length ? 'Nothing open. Tick “Show finished notes” to see older ones.' : 'No notes yet. Use New note, then Point at it.';
        li.appendChild(p); list.appendChild(li); return;
      }
      shown.forEach(n => {
        const li = document.createElement('li'); li.className = 'item' + (isDone(n) ? ' is-done' : '');
        const tags = document.createElement('div'); tags.className = 'tags';
        tags.append(tag(n.status === 'ready' && n.edit_type ? 'On dev, not live yet' : (STATUS[n.status] || n.status), 'st-' + n.status),
          tag(nameOf(KINDS, n.kind)), tag(nameOf(IMPORTANCE, n.importance), 'imp-' + n.importance));
        if (n.route === 'claude') tags.append(tag('Claude'));
        const p = document.createElement('p'); p.className = 'txt'; p.textContent = n.comment || '';
        const meta = document.createElement('div'); meta.className = 'meta';
        meta.textContent = [n.element_label || 'Whole page', n.page_path && n.page_path !== location.pathname ? n.page_path : '', when(n.created_at)].filter(Boolean).join(' · ');
        li.append(tags, p, meta);
        if (n.replies?.length) {
          const ul = document.createElement('ul'); ul.className = 'replies'; ul.setAttribute('aria-label', 'Replies');
          n.replies.forEach(r => {
            const rl = document.createElement('li'), b = document.createElement('b'), t = document.createElement('div');
            b.textContent = [r.author || 'Team', when(r.created_at)].filter(Boolean).join(' · '); t.className = 'txt'; t.textContent = r.body || '';
            rl.append(b, t); ul.appendChild(rl);
          });
          li.appendChild(ul);
        }
        const row = document.createElement('div'); row.className = 'row';
        const el = findEl(n);
        if (el) { const b = btn('Show on page'); b.onclick = () => { closePanel(); flash(el); }; row.appendChild(b); }
        const rb = btn('Reply'); rb.setAttribute('aria-expanded', 'false'); row.appendChild(rb);
        li.appendChild(row);
        const rf = document.createElement('form'); rf.className = 'reply'; rf.hidden = true; rf.noValidate = true;
        const rid = 'fc-r-' + String(n.id).replace(/\W/g, '');
        rf.innerHTML = `<label class="label" for="${rid}">Your reply</label><textarea id="${rid}" rows="2" maxlength="4000"></textarea><p class="err" role="alert" hidden></p><div class="row"><button class="btn btn--primary" type="submit">Send reply</button><button class="btn" type="button">Cancel</button></div>`;
        const rta = rf.querySelector('textarea'), rerr = rf.querySelector('.err');
        rb.onclick = () => { rf.hidden = !rf.hidden; rb.setAttribute('aria-expanded', String(!rf.hidden)); if (!rf.hidden) rta.focus(); };
        rf.querySelector('button[type="button"]').onclick = () => { rf.hidden = true; rb.setAttribute('aria-expanded', 'false'); rb.focus(); };
        rta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); rf.requestSubmit(); } });
        rf.onsubmit = async e => {
          e.preventDefault(); const body = rta.value.trim();
          if (!body) { rerr.hidden = false; rerr.textContent = 'Type a reply first.'; rta.focus(); return; }
          const sb = rf.querySelector('[type="submit"]'); sb.disabled = true;
          try { await api(`/api/feedback/${encodeURIComponent(n.id)}/replies`, { method: 'POST', body: { body } }); toast('Reply sent.'); rta.blur(); await loadNotes(); }
          catch (x) { rerr.hidden = false; rerr.textContent = x.message; sb.disabled = false; }
        };
        li.appendChild(rf);
        list.appendChild(li);
      });
    };
    $('.show-done').addEventListener('change', renderNotes);
    let loading = null;
    const loadNotes = () => loading || (loading = (async () => {
      const e = $('.mine-err');
      try { notes = (await api('/api/feedback?mine=1&status=all')).items || []; e.hidden = true; }
      catch (x) { e.hidden = false; e.textContent = x.message; }
      finally { loading = null; }
      if (!root.activeElement?.closest?.('.reply')) renderNotes();   // don't wipe a reply someone is typing
      placePins();
    })());

    // numbered pins on open notes for this page, only while the panel is open
    const placePins = () => {
      pins.replaceChildren();
      if (panel.hidden) return;
      notes.filter(n => !isDone(n)).forEach((n, i) => {
        const el = findEl(n); if (!el) return;
        const r = el.getBoundingClientRect();
        if ((!r.width && !r.height) || r.bottom < 0 || r.top > innerHeight) return;
        const pin = document.createElement('button'); pin.type = 'button'; pin.className = 'pin'; pin.textContent = i + 1;
        pin.setAttribute('aria-label', `Your note: ${clean(n.comment).slice(0, 80)}`); pin.title = clean(n.comment).slice(0, 120);
        pin.style.left = Math.max(4, Math.min(r.right - 16, innerWidth - 34)) + 'px'; pin.style.top = Math.max(4, r.top - 12) + 'px';   // top-right, clear of the edit badge
        pin.onclick = () => { showTab('mine'); $('.tab[data-tab="mine"]').focus(); };
        pins.appendChild(pin);
      });
    };
    let raf = 0; const repin = () => { if (panel.hidden) return; cancelAnimationFrame(raf); raf = requestAnimationFrame(placePins); };
    addEventListener('scroll', repin, { passive: true }); addEventListener('resize', repin);

    // ---------------------------------------------------------------- buttons + keys
    root.addEventListener('click', e => {
      const act = e.target.closest?.('[data-act]')?.dataset.act;
      if (act === 'pick') startPick();
      else if (act === 'whole') { setTarget(null); pickBtn.focus(); }
      else if (act === 'cancel-pick') stopPick(true);
      else if (act === 'close') closePanel();
      else if (act === 'reset') { resetForm(); root.querySelector('input[name="fc-kind"]:checked')?.focus(); }
    });
    addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (picking) { e.preventDefault(); stopPick(true); return; }
        if (!panel.hidden) { e.preventDefault(); closePanel(); return; }
      }
      const t = e.composedPath()[0];
      const typing = t?.closest?.('input, textarea, select') || t?.isContentEditable;
      if (!typing && (e.key === 'f' || e.key === 'F') && !e.metaKey && !e.ctrlKey && !e.altKey && !picking) { e.preventDefault(); startPick(); }
    }, true);

    // ---------------------------------------------------------------- go
    resetForm();
    window.addEventListener('fc:overlay', () => { if (!panel.hidden) showPending(); });
    loadNotes();
    // replies and "Ready to review" show up without a reload
    setInterval(() => { if (document.visibilityState === 'visible') loadNotes(); }, 120000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
