/* Dev site only (dev.freshcoastbaking.com). Shows owners' pending text and photo edits at once, before Publish.
   GET /api/edits/overrides → { edits: { "<key>": { type: "text"|"photo", value } } }
   - [data-edit="<key>"]            text replaced (plain text only; "\n" becomes a line break; never HTML)
     with data-edit-mode="text-node" only the element's first non-empty direct text node changes; child elements
     (icons, links, muted spans, <br>) are left alone
   - one key on several elements (e.g. "cta" on four buttons): all of them change
   - img[data-edit-photo="<key>"]   src replaced, srcset/sizes removed (and any <picture> <source> set aside)
   - video[data-edit-photo="<key>"] src replaced (old poster dropped so the old still doesn't flash first)
   Originals are kept, so a refresh after an edit is discarded puts the page back as it was.
   Changed elements get an "Edited, not live yet" outline + badge, but only while the feedback panel is open.
   API for the bubble: window.fcOverlay.refresh() → Promise, .edited() → [{key,type,value,count}], .marks(bool),
   .ownText(el) → the text an owner edits for that element (direct text nodes only in text-node mode).
   A 401 (not signed in) or any error: the page is left exactly as built. */
(() => {
  if (window.fcOverlay) return;
  const ENDPOINT = '/api/edits/overrides';
  let edits = {};                 // latest overrides from the API
  const originals = new Map();    // element → what it looked like before we touched it
  let showing = false;
  let host = null, layer = null, raf = 0;

  const textOf = value => String(value ?? '');

  // ---- applying
  const setText = (el, value) => {
    const lines = textOf(value).split('\n');
    const frag = document.createDocumentFragment();
    lines.forEach((line, i) => { if (i) frag.appendChild(document.createElement('br')); frag.appendChild(document.createTextNode(line)); });
    el.replaceChildren(frag);
  };
  // data-edit-mode="text-node": only the element's own text, never its child elements
  const isTextNodeMode = el => el.getAttribute('data-edit-mode') === 'text-node';
  const ownText = el => [...el.childNodes].find(n => n.nodeType === 3 && n.nodeValue.trim()) || null;
  const undoTextNode = o => {
    o.added.forEach(n => n.remove()); o.added = [];
    if (o.node) { if (o.value == null) { o.node.remove(); o.node = null; } else o.node.nodeValue = o.value; }
  };
  const setOwnText = (el, value) => {
    const o = originals.get(el);
    undoTextNode(o);
    const lines = textOf(value).split('\n');
    if (!o.node) { o.node = document.createTextNode(''); el.appendChild(o.node); o.value = null; }   // had no text of its own
    const lead = (o.value || '').match(/^\s*/)[0], trail = (o.value || '').match(/\s*$/)[0];
    o.node.nodeValue = lead + lines[0] + (lines.length === 1 ? trail : '');
    let after = o.node;
    lines.slice(1).forEach((line, i) => {
      const br = document.createElement('br'), t = document.createTextNode(line + (i === lines.length - 2 ? trail : ''));
      after.after(br, t); after = t; o.added.push(br, t);
    });
  };
  const remember = el => {
    if (originals.has(el)) return;
    if (el.matches('img, video')) {
      const pic = el.parentElement?.localName === 'picture' ? [...el.parentElement.querySelectorAll('source')] : [];
      originals.set(el, { kind: 'media', src: el.getAttribute('src'), srcset: el.getAttribute('srcset'), sizes: el.getAttribute('sizes'),
        poster: el.getAttribute('poster'), sources: pic.map(s => [s, s.getAttribute('srcset')]) });
    } else if (isTextNodeMode(el)) {
      const node = ownText(el);
      originals.set(el, { kind: 'textnode', node, value: node ? node.nodeValue : null, added: [] });
    } else {
      originals.set(el, { kind: 'text', nodes: [...el.childNodes].map(n => n.cloneNode(true)) });
    }
  };
  const restore = el => {
    const o = originals.get(el); if (!o) return;
    if (o.kind === 'text') el.replaceChildren(...o.nodes.map(n => n.cloneNode(true)));
    else if (o.kind === 'textnode') undoTextNode(o);
    else {
      const set = (a, v) => (v == null ? el.removeAttribute(a) : el.setAttribute(a, v));
      o.sources.forEach(([s, v]) => (v == null ? s.removeAttribute('srcset') : s.setAttribute('srcset', v)));
      set('srcset', o.srcset); set('sizes', o.sizes); set('src', o.src);
      if (el.localName === 'video') { set('poster', o.poster); reloadVideo(el); }
    }
    originals.delete(el); delete el.dataset.fcEdited;
  };
  const reloadVideo = v => {
    const wasPlaying = !v.paused;
    try { v.load(); } catch {}
    if (wasPlaying || v.hasAttribute('data-autoplay') || v.autoplay) v.play?.().catch(() => {});
  };
  const setMedia = (el, url) => {
    if (el.getAttribute('src') === url) return;
    if (el.localName === 'img') {
      if (el.parentElement?.localName === 'picture') el.parentElement.querySelectorAll('source').forEach(s => s.removeAttribute('srcset'));
      el.removeAttribute('srcset'); el.removeAttribute('sizes'); el.setAttribute('src', url);
      el.loading = 'eager';
    } else {
      el.removeAttribute('poster'); el.setAttribute('src', url); reloadVideo(el);
    }
  };
  const cssKey = k => (window.CSS && CSS.escape ? CSS.escape(k) : String(k).replace(/["\\]/g, '\\$&'));
  const targets = (key, type) => type === 'photo'
    ? [...document.querySelectorAll(`img[data-edit-photo="${cssKey(key)}"], video[data-edit-photo="${cssKey(key)}"]`)]
    : [...document.querySelectorAll(`[data-edit="${cssKey(key)}"]`)];

  const apply = () => {
    const touched = new Set();
    for (const [key, e] of Object.entries(edits)) {
      if (!e || (e.type !== 'text' && e.type !== 'photo')) continue;
      for (const el of targets(key, e.type)) {
        remember(el); touched.add(el);
        if (e.type === 'text') {
          // skip the rewrite when it already shows this text (keeps focus/selection stable on refresh)
          if (originals.get(el).kind === 'textnode') setOwnText(el, e.value);
          else if (el.dataset.fcEdited !== '1' || el.innerText !== textOf(e.value)) setText(el, e.value);
        } else if (typeof e.value === 'string' && e.value) setMedia(el, e.value);
        el.dataset.fcEdited = '1';
      }
    }
    // anything we changed before that is no longer pending (discarded or published) goes back to the built version
    [...originals.keys()].forEach(el => { if (!touched.has(el)) restore(el); });
    drawMarks();
    window.dispatchEvent(new CustomEvent('fc:overlay', { detail: { edited: edited() } }));
  };

  const refresh = async () => {
    try {
      const res = await fetch(ENDPOINT, { credentials: 'same-origin', headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (res.status === 401 || !res.ok) return false;
      const j = await res.json();
      edits = (j && typeof j.edits === 'object' && j.edits) || {};
      apply();
      return true;
    } catch { return false; }
  };

  const edited = () => Object.entries(edits)
    .map(([key, e]) => ({ key, type: e.type, value: e.value, count: targets(key, e.type).length }))
    .filter(x => x.count > 0);

  // ---- "edited, not live yet" marks (own shadow root so the page's CSS can't touch them)
  const ensureLayer = () => {
    if (host) return;
    host = document.createElement('div');
    host.id = 'fc-overlay-marks';
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147482990';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host { all: initial; }
      .m { position: fixed; border: 2px dashed #2547c9; border-radius: 6px; pointer-events: none; box-shadow: 0 0 0 2px rgb(255 255 255 / .7); }
      .b { position: absolute; left: -2px; top: -24px; white-space: nowrap; background: #2547c9; color: #fff; border-radius: 6px 6px 6px 0;
        font: 600 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 5px 7px; }
      .m.low .b { top: auto; bottom: -24px; border-radius: 0 6px 6px 6px; }
    </style><div class="layer" aria-hidden="true"></div>`;
    layer = root.querySelector('.layer');
    document.documentElement.appendChild(host);
  };
  const drawMarks = () => {
    if (!showing) { if (layer) layer.replaceChildren(); return; }
    ensureLayer();
    const frag = document.createDocumentFragment();
    document.querySelectorAll('[data-fc-edited="1"]').forEach(el => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) return;   // hidden carousel slides, off screen
      const m = document.createElement('div');
      m.className = 'm' + (r.top < 28 ? ' low' : '');
      Object.assign(m.style, { left: r.left - 3 + 'px', top: r.top - 3 + 'px', width: r.width + 6 + 'px', height: r.height + 6 + 'px' });
      const b = document.createElement('span'); b.className = 'b'; b.textContent = 'Edited, not live yet';
      m.appendChild(b); frag.appendChild(m);
    });
    layer.replaceChildren(frag);
  };
  const redraw = () => { if (!showing) return; cancelAnimationFrame(raf); raf = requestAnimationFrame(drawMarks); };
  addEventListener('scroll', redraw, { passive: true });
  addEventListener('resize', redraw);
  // carousels step on by themselves; keep marks on the photo that is showing
  new MutationObserver(redraw).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });

  const marks = on => { showing = !!on; drawMarks(); };

  // the text an owner sees and edits for an element (text-node mode: its own direct text only)
  const editableText = el => isTextNodeMode(el)
    ? [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue).join('').replace(/\s+/g, ' ').trim()
    : (el.innerText || el.textContent || '').trim();

  window.fcOverlay = { refresh, edited, marks, ownText: editableText };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, { once: true });
  else refresh();
})();
