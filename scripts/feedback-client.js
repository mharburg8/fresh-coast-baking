/* Feedback bubble for the local review server (scripts/feedback-server.mjs). Never part of the built site.
   Click the bubble, then "Point at something", then click any element and write what should change.
   Notes go to feedback/comments.json. Keyboard: F to start pointing, Esc to cancel, Cmd/Ctrl+Enter to save. */
(() => {
  if (window.__fcFeedback) return; window.__fcFeedback = true;
  const API = '/__feedback';
  let notes = [];
  let picking = false;
  let hovered = null;

  // ---- shadow root so the page's styles and the tool's never mix
  const host = document.createElement('div');
  host.id = 'fc-feedback-host';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483000';
  document.documentElement.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
  <style>
    :host { all: initial; }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .bubble { pointer-events: auto; position: fixed; left: 16px; bottom: 16px; width: 56px; height: 56px; border-radius: 50%; border: 0; cursor: pointer;
      background: linear-gradient(135deg, #4f4bb0, #19bfe8 60%, #a8d860); color: #fff; box-shadow: 0 6px 20px rgb(20 32 58 / .35); display: grid; place-items: center; }
    .bubble:focus-visible, button:focus-visible, textarea:focus-visible { outline: 3px solid #f2b705; outline-offset: 2px; }
    .bubble svg { width: 26px; height: 26px; }
    .count { position: absolute; top: -4px; right: -4px; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; background: #d92d20; color: #fff; font: 700 12px/22px sans-serif; text-align: center; }
    .count[hidden] { display: none; }
    .panel { pointer-events: auto; position: fixed; left: 16px; bottom: 84px; width: min(380px, calc(100vw - 32px)); max-height: min(70vh, 560px); overflow: auto;
      background: #fff; color: #14203a; border-radius: 16px; box-shadow: 0 12px 40px rgb(20 32 58 / .28); padding: 16px; display: grid; gap: 12px; }
    .panel[hidden], .pop[hidden], .banner[hidden] { display: none; }
    .panel h2 { margin: 0; font-size: 16px; font-weight: 600; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; }
    .btn { min-height: 40px; padding: 0 14px; border-radius: 999px; border: 1px solid #c9cfdb; background: #fff; color: #14203a; font-size: 14px; font-weight: 600; cursor: pointer; }
    .btn--primary { background: #2547c9; border-color: #2547c9; color: #fff; }
    .btn--small { min-height: 32px; padding: 0 10px; font-size: 13px; }
    .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .item { border: 1px solid #e3e7ee; border-radius: 12px; padding: 10px 12px; display: grid; gap: 6px; font-size: 14px; }
    .item.is-done { opacity: .55; }
    .item.is-done .txt { text-decoration: line-through; }
    .meta { color: #626b7c; font-size: 12px; }
    .num { display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: #2547c9; color: #fff; font-size: 12px; font-weight: 700; margin-right: 6px; }
    .empty { color: #626b7c; font-size: 14px; margin: 0; }
    .hl { position: fixed; pointer-events: none; border: 2px solid #f2b705; background: rgb(242 183 5 / .12); border-radius: 4px; transition: all .06s; }
    .hl[hidden] { display: none; }
    .tag { position: fixed; pointer-events: none; background: #14203a; color: #fff; font-size: 12px; padding: 4px 8px; border-radius: 6px; max-width: 320px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tag[hidden] { display: none; }
    .banner { pointer-events: auto; position: fixed; top: 12px; left: 50%; transform: translateX(-50%); background: #14203a; color: #fff; border-radius: 999px; padding: 8px 8px 8px 16px; font-size: 14px; display: flex; gap: 12px; align-items: center; box-shadow: 0 6px 20px rgb(0 0 0 / .25); max-width: calc(100vw - 24px); }
    .banner .btn { min-height: 32px; }
    .pop { pointer-events: auto; position: fixed; width: min(340px, calc(100vw - 24px)); background: #fff; color: #14203a; border-radius: 14px; box-shadow: 0 12px 40px rgb(20 32 58 / .3); padding: 14px; display: grid; gap: 10px; }
    .pop label { font-size: 13px; font-weight: 600; }
    .pop .what { font-size: 12px; color: #626b7c; margin: 0; }
    textarea { width: 100%; min-height: 96px; resize: vertical; border: 1px solid #c9cfdb; border-radius: 10px; padding: 10px; font-size: 15px; color: #14203a; }
    .pin { pointer-events: auto; position: absolute; width: 26px; height: 26px; border-radius: 50%; border: 2px solid #fff; background: #2547c9; color: #fff; font: 700 12px/22px sans-serif; text-align: center; cursor: pointer; box-shadow: 0 2px 8px rgb(0 0 0 / .3); }
    .pins { position: absolute; left: 0; top: 0; width: 0; height: 0; }
    @media (max-width: 639px) { .bubble { bottom: 96px; width: 52px; height: 52px; } .panel { bottom: 160px; } }
  </style>
  <div class="pins" part="pins"></div>
  <div class="hl" hidden></div>
  <div class="tag" hidden></div>
  <div class="banner" hidden role="status"><span>Click the thing you want changed</span><button class="btn btn--small" data-act="cancel-pick">Cancel (Esc)</button></div>
  <form class="pop" hidden>
    <p class="what"></p>
    <label for="fc-c">What should change?</label>
    <textarea id="fc-c" required placeholder="e.g. Make this photo bigger, or use the heart cookie here"></textarea>
    <div class="row"><button class="btn btn--primary" type="submit">Save note</button><button class="btn" type="button" data-act="cancel-pop">Cancel</button></div>
  </form>
  <div class="panel" hidden role="dialog" aria-label="Feedback notes">
    <h2>Feedback on this page</h2>
    <div class="row"><button class="btn btn--primary" data-act="pick">Point at something</button><button class="btn" data-act="general">General note</button></div>
    <ul class="list"></ul>
  </div>
  <button class="bubble" aria-label="Feedback: point at something to change" aria-expanded="false">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h7M8.5 14h4"/></svg>
    <span class="count" hidden>0</span>
  </button>`;
  const $ = s => root.querySelector(s);
  const bubble = $('.bubble'), panel = $('.panel'), list = $('.list'), count = $('.count');
  const hl = $('.hl'), tag = $('.tag'), banner = $('.banner'), pop = $('.pop'), ta = $('textarea'), what = $('.what'), pins = $('.pins');

  // ---- describing an element
  const cssPath = el => {
    if (!(el instanceof Element)) return '';
    const parts = [];
    while (el && el.nodeType === 1 && el !== document.body && parts.length < 7) {
      if (el.id) { parts.unshift('#' + CSS.escape(el.id)); break; }
      let s = el.localName;
      const cls = [...el.classList].filter(c => !/^(is-|m-|mo-js|has-)/.test(c)).slice(0, 2);
      if (cls.length) s += '.' + cls.map(c => CSS.escape(c)).join('.');
      const p = el.parentElement;
      if (p) { const same = [...p.children].filter(c => c.localName === el.localName); if (same.length > 1) s += `:nth-of-type(${same.indexOf(el) + 1})`; }
      parts.unshift(s); el = el.parentElement;
    }
    return parts.join(' > ');
  };
  const label = el => {
    const kind = { img: 'Photo', video: 'Video', h1: 'Main heading', h2: 'Heading', h3: 'Subheading', p: 'Text', a: 'Link', button: 'Button', li: 'List item', form: 'Form', input: 'Field', section: 'Section', figure: 'Picture' }[el.localName] || el.localName;
    const t = (el.getAttribute('alt') || el.getAttribute('aria-label') || el.innerText || '').trim().replace(/\s+/g, ' ');
    return t ? `${kind}: “${t.slice(0, 70)}${t.length > 70 ? '…' : ''}”` : kind;
  };
  const sectionOf = el => {
    const s = el.closest('main > section, footer, header');
    if (!s) return '';
    const h = s.querySelector('h1, h2'); return (s.id ? '#' + s.id : s.localName) + (h ? ` (${h.innerText.trim().slice(0, 50)})` : '');
  };
  const inTool = el => el === host || host.contains(el);

  // ---- data
  const load = async () => { try { notes = await (await fetch(API)).json(); } catch { notes = []; } render(); };
  const here = () => location.pathname;
  const render = () => {
    const mine = notes.filter(n => n.page === here());
    const open = mine.filter(n => n.status !== 'done').length;
    count.textContent = open; count.hidden = !open;
    list.innerHTML = mine.length ? '' : '<li><p class="empty">No notes yet. Point at something on the page to leave one.</p></li>';
    mine.slice().reverse().forEach(n => {
      const li = document.createElement('li');
      li.className = 'item' + (n.status === 'done' ? ' is-done' : '');
      li.innerHTML = `<div><span class="num">${n.n}</span><span class="txt"></span></div><div class="meta"></div>
        <div class="row"><button class="btn btn--small" data-go>Show</button><button class="btn btn--small" data-done>${n.status === 'done' ? 'Reopen' : 'Mark done'}</button><button class="btn btn--small" data-del>Delete</button></div>`;
      li.querySelector('.txt').textContent = n.comment;
      li.querySelector('.meta').textContent = [n.element || 'General note', n.section, n.viewport ? `${n.viewport.w}px wide` : ''].filter(Boolean).join(' · ');
      li.querySelector('[data-go]').onclick = () => { const el = find(n); if (el) { el.scrollIntoView({ block: 'center' }); flash(el); } else if (n.scrollY != null) scrollTo(0, n.scrollY); };
      li.querySelector('[data-done]').onclick = async () => { await fetch(`${API}/${n.id}`, { method: 'PATCH', body: JSON.stringify({ status: n.status === 'done' ? 'open' : 'done' }) }); load(); };
      li.querySelector('[data-del]').onclick = async () => { if (!confirm(`Delete note ${n.n}?`)) return; await fetch(`${API}/${n.id}`, { method: 'DELETE' }); load(); };
      list.appendChild(li);
    });
    placePins();
  };
  const find = n => { try { return n.selector ? document.querySelector(n.selector) : null; } catch { return null; } };
  const placePins = () => {
    pins.innerHTML = '';
    notes.filter(n => n.page === here() && n.status !== 'done').forEach(n => {
      const el = find(n); if (!el) return;
      const r = el.getBoundingClientRect(); if (!r.width && !r.height) return;
      const pin = document.createElement('button');
      pin.className = 'pin'; pin.textContent = n.n; pin.title = n.comment; pin.setAttribute('aria-label', `Note ${n.n}: ${n.comment}`);
      pin.style.left = Math.max(4, r.left - 10) + 'px'; pin.style.top = Math.max(4, r.top - 10) + 'px'; pin.style.position = 'fixed';
      pin.onclick = () => { openPanel(true); };
      pins.appendChild(pin);
    });
  };
  let raf = 0; const repin = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(placePins); };
  addEventListener('scroll', repin, { passive: true }); addEventListener('resize', repin);
  const flash = el => { const r = el.getBoundingClientRect(); Object.assign(hl.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); hl.hidden = false; setTimeout(() => { if (!picking) hl.hidden = true; }, 1200); };

  // ---- panel
  const openPanel = on => { panel.hidden = !on; bubble.setAttribute('aria-expanded', String(on)); if (on) load(); };
  bubble.onclick = () => openPanel(panel.hidden);
  root.addEventListener('click', e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'pick') startPick();
    if (act === 'general') { openPanel(false); showPop(null); }
    if (act === 'cancel-pick') stopPick();
    if (act === 'cancel-pop') { pop.hidden = true; target = null; hl.hidden = true; }
  });

  // ---- pointing
  const startPick = () => { openPanel(false); picking = true; banner.hidden = false; document.documentElement.style.cursor = 'crosshair'; };
  const stopPick = () => { picking = false; banner.hidden = true; hl.hidden = true; tag.hidden = true; hovered = null; document.documentElement.style.cursor = ''; };
  const outline = el => {
    const r = el.getBoundingClientRect();
    Object.assign(hl.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); hl.hidden = false;
    tag.textContent = label(el); tag.style.left = Math.max(8, Math.min(r.left, innerWidth - 330)) + 'px'; tag.style.top = (r.top > 30 ? r.top - 28 : r.bottom + 6) + 'px'; tag.hidden = false;
  };
  document.addEventListener('mousemove', e => {
    if (!picking) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || inTool(el) || el === hovered) return;
    hovered = el; outline(el);
  }, true);
  const swallow = e => { if (picking && !inTool(e.target)) { e.preventDefault(); e.stopPropagation(); } };
  ['mousedown', 'mouseup', 'pointerdown', 'pointerup'].forEach(t => document.addEventListener(t, swallow, true));
  document.addEventListener('click', e => {
    if (!picking || inTool(e.target)) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    const el = document.elementFromPoint(e.clientX, e.clientY) || e.target;
    stopPick(); outline(el); tag.hidden = true; showPop(el);
  }, true);

  // ---- writing a note
  let target = null;
  const showPop = el => {
    target = el;
    what.textContent = el ? `${label(el)} · ${sectionOf(el) || 'page'}` : 'General note about this page';
    ta.value = ''; pop.hidden = false;
    const r = el ? el.getBoundingClientRect() : { left: innerWidth / 2 - 170, bottom: innerHeight / 3, top: innerHeight / 3 };
    const w = Math.min(340, innerWidth - 24);
    pop.style.left = Math.max(12, Math.min(r.left, innerWidth - w - 12)) + 'px';
    const below = r.bottom + 10, h = 230;
    pop.style.top = (below + h < innerHeight ? below : Math.max(12, r.top - h - 10)) + 'px';
    setTimeout(() => ta.focus(), 0);
  };
  pop.addEventListener('submit', async e => {
    e.preventDefault();
    const comment = ta.value.trim(); if (!comment) { ta.focus(); return; }
    const el = target, r = el?.getBoundingClientRect();
    const payload = { page: here(), comment, selector: el ? cssPath(el) : '', section: el ? sectionOf(el) : '', element: el ? label(el) : '',
      text: el ? (el.innerText || el.getAttribute('alt') || el.currentSrc || '').trim().slice(0, 300) : '',
      viewport: { w: innerWidth, h: innerHeight }, rect: r ? { x: Math.round(r.left), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) } : null, scrollY: Math.round(scrollY) };
    const btn = pop.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Saving…';
    try { const res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }); if (!res.ok) throw 0;
      pop.hidden = true; hl.hidden = true; target = null; await load();
    } catch { alert('Could not save the note. Is the review server still running?'); }
    finally { btn.disabled = false; btn.textContent = 'Save note'; }
  });
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) pop.requestSubmit(); });

  // ---- keys
  addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (picking) stopPick(); else if (!pop.hidden) { pop.hidden = true; hl.hidden = true; } else if (!panel.hidden) openPanel(false); }
    const typing = e.target.closest?.('input, textarea, select, [contenteditable]') || (e.composedPath()[0]?.localName === 'textarea');
    if (!typing && (e.key === 'f' || e.key === 'F') && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); startPick(); }
  }, true);

  load();
})();
