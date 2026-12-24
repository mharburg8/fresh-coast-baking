/* Fresh Coast admin: shared helpers + sign-in pages + the signed-in app. Plain JS, no libraries.
   Talks to /api/* (contract: ops/ADMIN_SPEC.md, api/app.js). Never stores secrets in localStorage or URLs. */
(function () {
  'use strict';

  // ---------- shared helpers ----------
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function ApiError(message, status, code, data) {
    this.message = message; this.status = status; this.code = code; this.data = data || {};
  }
  ApiError.prototype = Object.create(Error.prototype);

  function loginUrl() {
    var here = location.pathname + location.search + location.hash;
    return '/admin/login/?next=' + encodeURIComponent(here);
  }

  /** api('GET', 'feedback?status=all') / api('POST', 'auth/login', {...}, {noRedirect:true}) */
  function api(method, route, body, opts) {
    opts = opts || {};
    var init = {
      method: method,
      credentials: 'same-origin',
      headers: { 'X-FC': '1', 'Accept': 'application/json' }
    };
    if (body !== undefined && body !== null) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    return fetch('/api/' + route, init).then(function (res) {
      return res.text().then(function (text) {
        var data = {};
        try { data = text ? JSON.parse(text) : {}; } catch (e) { data = {}; }
        if (res.status === 401 && !opts.noRedirect) {
          location.href = loginUrl();
          throw new ApiError('Your sign-in has run out. Taking you to the sign-in page…', 401, 'signed_out', data);
        }
        if (!res.ok || data.ok === false) {
          throw new ApiError(data.message || fallbackMessage(res.status), res.status, data.error || 'error', data);
        }
        return data;
      });
    }, function () {
      throw new ApiError("We couldn't reach the server. Check your internet connection and try again.", 0, 'network');
    });
  }
  function fallbackMessage(status) {
    if (status === 403) return "You don't have permission to do that.";
    if (status === 404) return "We couldn't find that. It may have been removed. Try refreshing the page.";
    if (status === 429) return 'Too many tries. Please wait a few minutes and try again.';
    if (status >= 500) return 'Something went wrong on our side. Please try again in a minute.';
    return 'That didn’t work. Please try again.';
  }

  /** h('div', {class:'x', onclick: fn}, 'text', childNode, [more]); text is always set safely (no innerHTML). */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k === 'class') el.className = v;
        else if (k in el && typeof v !== 'string') el[k] = v;
        else el.setAttribute(k, v === true ? '' : String(v));
      });
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(el, x); }); return; }
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  /** Only allow http(s) and same-site paths in links and image sources. */
  function safeUrl(u) {
    if (!u || typeof u !== 'string') return null;
    if (/^\/(?![\/\\])/.test(u)) return u;
    try { var p = new URL(u, location.href); return (p.protocol === 'https:' || p.protocol === 'http:') ? p.href : null; }
    catch (e) { return null; }
  }

  function fmtDate(iso, withTime) {
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d)) return '';
    var o = { month: 'short', day: 'numeric' };
    if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
    if (withTime !== false) { o.hour = 'numeric'; o.minute = '2-digit'; }
    return d.toLocaleString(undefined, o);
  }
  function fmtAgo(iso) {
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d)) return '';
    var s = (Date.now() - d.getTime()) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) { var hrs = Math.round(s / 3600); return hrs + (hrs === 1 ? ' hour ago' : ' hours ago'); }
    if (s < 86400 * 7) { var days = Math.round(s / 86400); return days === 1 ? 'yesterday' : days + ' days ago'; }
    return fmtDate(iso, false);
  }
  function timeEl(iso) { return h('time', { datetime: iso || '', title: fmtDate(iso) }, fmtAgo(iso)); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function truncate(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  function setErr(input, msg) {
    var err = document.getElementById(input.id + '-err');
    if (msg) { input.setAttribute('aria-invalid', 'true'); if (err) { err.textContent = msg; err.hidden = false; } }
    else { input.removeAttribute('aria-invalid'); if (err) { err.textContent = ''; err.hidden = true; } }
    return !msg;
  }
  function say(el, msg, kind) {
    if (!el) return;
    el.className = 'notice' + (msg ? ' notice--' + (kind || 'info') : '');
    el.textContent = msg || '';
  }
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.disabled = true; if (label) btn.textContent = label; }
    else { btn.disabled = false; if (btn.dataset.label) btn.textContent = btn.dataset.label; }
  }
  var toastTimer;
  function toast(msg, bad) {
    var t = $('#toast'); if (!t) return;
    t.textContent = msg; t.className = 'toast' + (bad ? ' toast--bad' : ''); t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, bad ? 8000 : 4500);
  }
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  /** Accessible confirm using <dialog>; resolves true/false. Cancel is focused by default. */
  function ask(opts) {
    return new Promise(function (resolve) {
      var dlg = document.createElement('dialog');
      if (typeof dlg.showModal !== 'function') { resolve(window.confirm(opts.title + '\n\n' + (opts.body || ''))); return; }
      dlg.className = 'card dialog';
      dlg.setAttribute('aria-labelledby', 'dlg-title');
      var yes = h('button', { class: 'btn ' + (opts.danger ? 'btn--danger-solid' : 'btn--primary'), type: 'button' }, opts.yes || 'Yes');
      var no = h('button', { class: 'btn', type: 'button' }, opts.no || 'Cancel');
      append(dlg, [
        h('h2', { id: 'dlg-title' }, opts.title),
        opts.body ? (typeof opts.body === 'string' ? h('p', null, opts.body) : opts.body) : null,
        h('div', { class: 'row' }, yes, no)
      ]);
      function done(v) { dlg.close(); dlg.remove(); resolve(v); }
      yes.addEventListener('click', function () { done(true); });
      no.addEventListener('click', function () { done(false); });
      dlg.addEventListener('cancel', function (e) { e.preventDefault(); done(false); });
      document.body.appendChild(dlg);
      dlg.showModal();
      no.focus();
    });
  }

  function wirePasswordToggles() {
    $$('[data-pw-toggle]').forEach(function (btn) {
      if (btn.dataset.wired) return; btn.dataset.wired = '1';
      btn.setAttribute('aria-label', 'Show password');
      btn.addEventListener('click', function () {
        var input = document.getElementById(btn.getAttribute('data-pw-toggle'));
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.textContent = show ? 'Hide' : 'Show';
        btn.setAttribute('aria-pressed', show ? 'true' : 'false');
        btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      });
    });
  }

  /** Where to go after sign-in. Allowed: a same-site path ("/x", not "//x"), an https URL on
      freshcoastbaking.com / www. / dev., or this origin when running locally. Anything else: /admin/. */
  var NEXT_HOSTS = ['freshcoastbaking.com', 'www.freshcoastbaking.com', 'dev.freshcoastbaking.com'];
  function isLocal() { return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname); }
  function safeNext(raw) {
    if (!raw) return '/admin/';
    if (/^\/(?![\/\\])/.test(raw)) return raw;
    try {
      var u = new URL(raw);
      if (u.protocol === 'https:' && NEXT_HOSTS.indexOf(u.hostname.toLowerCase()) >= 0 && !u.port && !u.username) return u.href;
      if (isLocal() && u.origin === location.origin) return u.href;
    } catch (e) { /* fall through */ }
    return '/admin/';
  }

  // ---------- sign-in pages ----------
  function pageLogin() {
    var form = $('#login-form'), email = $('#email'), pw = $('#password'), msg = $('#form-msg');
    var next = safeNext(new URLSearchParams(location.search).get('next'));
    // Already signed in? Go straight on.
    api('GET', 'auth/me', null, { noRedirect: true }).then(function () { location.replace(next); }, function () {});
    email.focus();
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = email.value.trim();
      var ok = setErr(email, !v ? 'Please type your email.' : (!EMAIL_RE.test(v) ? 'That doesn’t look like an email address. Check for typos.' : ''));
      ok = setErr(pw, !pw.value ? 'Please type your password.' : '') && ok;
      if (!ok) { ($('[aria-invalid="true"]', form) || email).focus(); return; }
      var btn = $('button[type="submit"]', form);
      busy(btn, true, 'Signing in…'); say(msg, '');
      api('POST', 'auth/login', { email: v.toLowerCase(), password: pw.value }, { noRedirect: true })
        .then(function () { say(msg, 'Signed in. One moment…', 'ok'); location.replace(next); })
        .catch(function (err) {
          busy(btn, false);
          say(msg, err.status === 401 && !err.data.message ? 'That email and password don’t match. Check them and try again.' : err.message, 'bad');
          pw.value = ''; pw.focus();
        });
    });
  }

  function pageForgot() {
    var form = $('#forgot-form'), email = $('#email'), msg = $('#form-msg');
    email.focus();
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = email.value.trim();
      if (!setErr(email, !v ? 'Please type your email.' : (!EMAIL_RE.test(v) ? 'That doesn’t look like an email address. Check for typos.' : ''))) { email.focus(); return; }
      var btn = $('button[type="submit"]', form);
      busy(btn, true, 'Sending…'); say(msg, '');
      api('POST', 'auth/forgot', { email: v.toLowerCase() }, { noRedirect: true })
        .then(function () {
          say(msg, 'If ' + v + ' has an account, we’ve emailed a link to choose a new password. It works for 1 hour. Don’t see it? Check your spam folder.', 'ok');
          busy(btn, false); btn.textContent = 'Send again';
        })
        .catch(function (err) { busy(btn, false); say(msg, err.message, 'bad'); });
    });
  }

  function pageReset() {
    var token = new URLSearchParams(location.search).get('token') || '';
    // Keep the one-time code out of the address bar and browser history once it has been read.
    if (token && history.replaceState) history.replaceState(null, '', location.pathname);
    var form = $('#reset-form'), pw = $('#password'), pw2 = $('#password2'), msg = $('#form-msg');
    if (!token) { $('#no-token').hidden = false; form.hidden = true; return; }
    pw.focus();
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var ok = setErr(pw, pw.value.length < 10 ? 'Use at least 10 characters (you have ' + pw.value.length + ').' : '');
      ok = setErr(pw2, pw2.value !== pw.value ? 'The two passwords don’t match. Type it again.' : '') && ok;
      if (!ok) { $('[aria-invalid="true"]', form).focus(); return; }
      var btn = $('button[type="submit"]', form);
      busy(btn, true, 'Saving…'); say(msg, '');
      api('POST', 'auth/reset', { token: token, password: pw.value }, { noRedirect: true })
        .then(function () {
          form.hidden = true;
          var done = h('div', { class: 'stack' },
            h('p', { class: 'notice notice--ok', role: 'status' }, 'Your new password is saved.'),
            h('a', { class: 'btn btn--primary btn--big', href: '/admin/login/' }, 'Sign in'));
          form.parentNode.insertBefore(done, form);
          $('a', done).focus();
        })
        .catch(function (err) {
          busy(btn, false);
          say(msg, err.message + (err.status === 400 || err.status === 410 ? ' You can ask for a new link on the “Forgot password” page.' : ''), 'bad');
        });
    });
  }

  // ---------- the signed-in app ----------
  var me = null;
  var DEV_URL = (function () {
    if (isLocal()) return location.origin;
    var m = document.querySelector('meta[name="fc-dev-url"]');
    return ((m && m.content) || 'https://dev.freshcoastbaking.com').replace(/\/+$/, '');
  })();
  function devLink(path) { return DEV_URL + (path && path.charAt(0) === '/' ? path : '/' + (path || '')); }

  var KIND = { bug: 'Something’s broken', change: 'Change', idea: 'Idea', question: 'Question' };
  var IMPORTANCE = { urgent: 'Urgent', needed: 'Needed', nice: 'Nice to have' };
  var IMP_ORDER = { urgent: 0, needed: 1, nice: 2 };
  var STATUS = { new: 'New', in_progress: 'In progress', ready: 'Ready to review', published: 'Published', wont_do: 'Won’t do' };
  var ROUTE = { direct: 'Direct edit', claude: 'Claude', manual: 'Manual' };
  var ROUTE_HINT = {
    direct: 'A text or photo swap you can publish.',
    claude: 'Claude makes the change on the dev site and replies here.',
    manual: 'A person will take care of it.'
  };
  var CHIPS = [
    ['open', 'Open'], ['new', 'New'], ['in_progress', 'In progress'], ['ready', 'Ready to review'],
    ['published', 'Published'], ['wont_do', 'Won’t do'], ['all', 'All']
  ];
  var LEAD_STATUS = { new: 'New', contacted: 'Contacted', quoted: 'Quoted', won: 'Won', lost: 'Lost' };

  var state = { feedback: [], fbFilter: 'open', fbLoaded: false, leads: [], users: [] };

  function isOpen(s) { return s === 'new' || s === 'in_progress' || s === 'ready'; }
  function matchesFilter(item, f) { return f === 'all' || (f === 'open' ? isOpen(item.status) : item.status === f); }
  function humanKey(k) {
    var s = String(k || '').split('.').filter(function (p) { return !/^\d+$/.test(p); }).pop() || '';
    s = s.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
    return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '';
  }

  function pageApp() {
    var dl = $('#dev-link'); if (dl) dl.href = DEV_URL + '/';
    $('#logout').addEventListener('click', function () {
      api('POST', 'auth/logout', {}, { noRedirect: true }).catch(function () {}).then(function () { location.href = '/admin/login/'; });
    });
    api('GET', 'auth/me').then(function (d) {
      me = d.user;
      $('#me-name').textContent = 'Signed in as ' + (me.name || me.email);
      if (me.name) $('#logout').textContent = 'Sign out (' + me.name.split(' ')[0] + ')';
      $('#boot').remove();
      setupFeedback(); setupPublish(); setupLeads(); setupUsers(); setupSettings();
      setupTabs();
      // Tab badges for what needs attention, loaded in the background.
      loadFeedback().catch(function () {});
      loadLeads(true).catch(function () {});
      if (currentTab().tab !== 'publish') api('GET', 'publishes').then(function (p) { setCount('publish', p.pending || 0, 'waiting to go live'); }).catch(function () {});
    }).catch(function (err) { if (err.status !== 401) $('#boot').textContent = err.message; });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && me) loadTab(currentTab().tab, true);
    });
  }

  function setCount(tab, n, what) {
    var el = $('#count-' + tab); if (!el) return;
    el.textContent = n ? String(n) : '';
    if (n) el.setAttribute('aria-label', n + ' ' + what); else el.removeAttribute('aria-label');
  }

  // ----- tabs (hash: #feedback, #feedback-12, #publishing, #leads, #users, #settings) -----
  var TABS = ['feedback', 'publish', 'leads', 'users', 'settings'];
  var HASH = { feedback: 'feedback', publish: 'publishing', leads: 'leads', users: 'users', settings: 'settings' };
  var loaders = {};
  function currentTab() {
    var raw = location.hash.replace(/^#/, ''), m = raw.match(/^feedback-(\d+)$/);
    if (m) return { tab: 'feedback', focus: +m[1] };
    if (raw === 'edits') return { tab: 'publish' };
    for (var k in HASH) if (HASH[k] === raw || k === raw) return { tab: k };
    return { tab: 'feedback' };
  }
  function setupTabs() {
    var list = $('[role="tablist"]');
    $$('.tab', list).forEach(function (tab) {
      tab.addEventListener('click', function () {
        var want = '#' + HASH[tab.dataset.tab];
        if (location.hash !== want) history.replaceState(null, '', want);
        showTab(tab.dataset.tab);
      });
    });
    list.addEventListener('keydown', function (e) {
      var tabs = $$('.tab', list), i = tabs.indexOf(document.activeElement), n = -1;
      if (i < 0) return;
      if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = tabs.length - 1;
      if (n < 0) return;
      e.preventDefault(); tabs[n].focus(); tabs[n].click();
    });
    window.addEventListener('hashchange', function () { var c = currentTab(); showTab(c.tab, c.focus); });
    var c = currentTab(); showTab(c.tab, c.focus);
  }
  function showTab(name, focusId) {
    TABS.forEach(function (t) {
      var on = t === name, tab = $('#tab-' + t);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      $('#panel-' + t).hidden = !on;
    });
    if (focusId) state.focusNote = focusId;
    loadTab(name);
  }
  function loadTab(name, quiet) { if (loaders[name]) loaders[name](quiet); }

  // ----- feedback -----
  function setupFeedback() {
    var chips = $('#fb-chips');
    CHIPS.forEach(function (c) {
      chips.appendChild(h('button', {
        class: 'chip', type: 'button', 'data-filter': c[0], 'aria-pressed': c[0] === state.fbFilter ? 'true' : 'false',
        onclick: function () { state.fbFilter = c[0]; renderFeedback(); }
      }, c[1], ' ', h('span', { class: 'chip__n' })));
    });
    $('#fb-refresh').addEventListener('click', function () { loaders.feedback(); });
    $('#fb-mine').addEventListener('change', function () { loaders.feedback(); });
    loaders.feedback = function (quiet) {
      if (!state.fbLoaded) clear($('#fb-list')).appendChild(h('p', { class: 'loading' }, 'Loading feedback…'));
      loadFeedback(true).then(function () { if (!$('#panel-feedback').hidden) renderFeedback(); }, function (err) {
        if (!quiet) clear($('#fb-list')).appendChild(h('div', { class: 'notice notice--bad', role: 'alert' }, err.message));
      });
    };
  }
  var fbPromise = null;
  function loadFeedback(force) {
    if (fbPromise && !force) return fbPromise;
    var q = 'feedback?status=all' + ($('#fb-mine').checked ? '&mine=1' : '');
    fbPromise = api('GET', q).then(function (r) {
      state.feedback = r.items || [];
      state.fbLoaded = true;
      countFeedback();
      return state.feedback;
    });
    fbPromise.catch(function () { fbPromise = null; });
    return fbPromise;
  }
  function countFeedback() {
    setCount('feedback', state.feedback.filter(function (f) { return f.status === 'new' || f.status === 'ready'; }).length, 'new or ready to review');
  }
  function sortFeedback(a, b) {
    if (isOpen(a.status) !== isOpen(b.status)) return isOpen(a.status) ? -1 : 1;
    var ia = IMP_ORDER[a.importance] != null ? IMP_ORDER[a.importance] : 3, ib = IMP_ORDER[b.importance] != null ? IMP_ORDER[b.importance] : 3;
    if (ia !== ib) return ia - ib;
    return new Date(b.created_at) - new Date(a.created_at);
  }
  function updateChipCounts() {
    $$('#fb-chips .chip').forEach(function (chip) {
      var f = chip.dataset.filter;
      chip.setAttribute('aria-pressed', f === state.fbFilter ? 'true' : 'false');
      $('.chip__n', chip).textContent = String(state.feedback.filter(function (i) { return matchesFilter(i, f); }).length);
    });
  }
  function renderFeedback() {
    // A deep link (#feedback-12, from an email) opens that note even if the current filter hides it.
    var target = state.focusNote ? state.feedback.filter(function (f) { return f.id === state.focusNote; })[0] : null;
    if (target && !matchesFilter(target, state.fbFilter)) state.fbFilter = 'all';
    updateChipCounts();
    var list = clear($('#fb-list'));
    var items = state.feedback.filter(function (i) { return matchesFilter(i, state.fbFilter); }).sort(sortFeedback);
    var label = (CHIPS.filter(function (c) { return c[0] === state.fbFilter; })[0] || [])[1];
    $('#fb-status').textContent = 'Showing ' + plural(items.length, 'note') + ': ' + label;
    if (state.focusNote && !target) {
      list.appendChild(h('p', { class: 'notice notice--info' }, 'We couldn’t find that note. It may have been removed' + ($('#fb-mine').checked ? ', or “Only mine” is hiding it' : '') + '.'));
      state.focusNote = null;
    }
    if (!items.length) {
      var any = state.feedback.length;
      list.appendChild(h('div', { class: 'empty' },
        h('h2', null, any ? 'Nothing here' : 'No feedback yet'),
        h('p', { class: 'muted' }, any
          ? 'No notes are “' + label + '”. Try another filter above.'
          : 'Open the dev site, press the Feedback button in the corner, then click the part of the page you want to change.'),
        h('a', { class: 'btn btn--primary', href: DEV_URL + '/', target: '_blank', rel: 'noopener' }, 'Open the dev site')));
      return;
    }
    items.forEach(function (it) { list.appendChild(feedbackCard(it)); });
    if (target) {
      var card = document.getElementById('fb-' + target.id);
      if (card) {
        card.classList.add('card--highlight');
        card.setAttribute('tabindex', '-1');
        card.scrollIntoView({ block: 'start' });
        card.focus({ preventScroll: true });
      }
      state.focusNote = null;
    }
  }

  function feedbackPreview(it) {
    var ed = it.edit;
    var type = it.edit_type || (ed && ed.type);
    if (!ed || (type !== 'text' && type !== 'photo')) return null;
    if (type === 'photo') {
      var src = safeUrl(ed.value);
      return src ? photoDiff(src, it.element_label, ed.status, ed.old_value) : null;
    }
    return diffBox(ed.old_value || it.element_text, ed.value, ed.status);
  }
  function newLabel(status, photo) {
    if (status === 'discarded') return 'Suggested (not used)';
    if (status === 'published') return 'New (now live)';
    return photo ? 'New photo' : 'New';
  }
  function diffBox(oldText, newText, editStatus) {
    return h('div', { class: 'diff' },
      h('div', { class: 'diff__box' }, h('span', { class: 'diff__label' }, 'Before'), oldText ? String(oldText) : h('span', { class: 'muted' }, '(not recorded)')),
      h('span', { class: 'diff__arrow', 'aria-hidden': 'true' }, '→'),
      h('div', { class: 'diff__box diff__box--new' }, h('span', { class: 'diff__label' }, newLabel(editStatus)), String(newText == null ? '' : newText)));
  }
  function photoDiff(src, label, editStatus, oldSrc) {
    var was = oldSrc ? safeUrl(oldSrc) : null;
    return h('div', { class: 'diff' },
      h('div', { class: 'diff__box' }, h('span', { class: 'diff__label' }, 'Before'), was ? h('img', { src: was, alt: 'The photo on the page now', loading: 'lazy' }) : h('span', { class: 'muted small' }, 'The photo that was on the page')),
      h('span', { class: 'diff__arrow', 'aria-hidden': 'true' }, '→'),
      h('div', { class: 'diff__box diff__box--new' }, h('span', { class: 'diff__label' }, newLabel(editStatus, true)),
        h('a', { href: src, target: '_blank', rel: 'noopener' }, h('img', { src: src, alt: 'New photo for ' + (label || 'this spot'), loading: 'lazy' }))));
  }

  function feedbackCard(it) {
    var cid = 'fb-' + it.id;
    var card = h('article', { class: 'card', id: cid, 'aria-labelledby': cid + '-title' });
    var kindTag = h('span', { class: 'tag' + (it.kind === 'bug' ? ' tag--bug' : '') }, it.kind_label || KIND[it.kind] || 'Note');
    var impTag = it.importance ? h('span', { class: 'tag' + (it.importance === 'urgent' ? ' tag--urgent' : it.importance === 'needed' ? ' tag--needed' : '') }, it.importance_label || IMPORTANCE[it.importance] || it.importance) : null;
    var statusTag = h('span', { class: 'tag ' + (it.status === 'ready' ? 'tag--needed' : it.status === 'published' ? 'tag--ok' : it.status === 'wont_do' ? 'tag--off' : '') }, STATUS[it.status] || it.status_label || it.status);

    var where = [];
    if (it.page_path) where.push(it.page_path === '/' ? 'Home page' : 'Page ' + it.page_path);
    if (it.element_label) where.push(it.element_label);

    append(card, [
      h('div', { class: 'spread' },
        h('div', { class: 'row' }, kindTag, impTag, statusTag),
        h('div', { class: 'meta' }, h('span', { title: it.author_email || '' }, it.author || 'Someone'), timeEl(it.created_at))),
      h('h3', { id: cid + '-title', class: 'visually-hidden' }, 'Note ' + it.id + ' from ' + (it.author || 'someone')),
      it.comment ? h('p', { class: 'quote' }, it.comment) : h('p', { class: 'muted' }, '(No note written)'),
      where.length ? h('p', { class: 'where' }, where.join(' · ')) : null,
      feedbackPreview(it),
      h('div', null, h('a', { class: 'btn', href: devLink(it.page_path || '/'), target: '_blank', rel: 'noopener' }, 'Open on dev site', h('span', { class: 'visually-hidden' }, ' (opens in a new tab)')))
    ]);

    var sel = h('select', { id: cid + '-status' });
    Object.keys(STATUS).forEach(function (k) { sel.appendChild(h('option', { value: k, selected: it.status === k }, STATUS[k])); });
    sel.addEventListener('change', function () {
      var prev = it.status, val = sel.value;
      sel.disabled = true;
      api('PATCH', 'feedback/' + it.id, { status: val }).then(function (d) {
        mergeItem(it, d.item || { status: val });
        refreshCard(it, cid + '-status');
        toast('Marked “' + STATUS[it.status] + '”.');
      }).catch(function (err) { sel.value = prev; sel.disabled = false; toast(err.message, true); });
    });

    var seg = h('fieldset', { class: 'seg' }, h('legend', null, 'Handle with'));
    Object.keys(ROUTE).forEach(function (k) {
      var inp = h('input', { type: 'radio', name: cid + '-route', value: k, checked: it.route === k, id: cid + '-route-' + k, 'aria-describedby': cid + '-route-hint' });
      inp.addEventListener('change', function () { changeRoute(it, k, cid); });
      seg.appendChild(h('label', null, inp, h('span', null, ROUTE[k])));
    });
    seg.appendChild(h('p', { class: 'hint seg__hint', id: cid + '-route-hint' }, it.route ? ROUTE_HINT[it.route] || '' : 'Choose who should take care of this.'));

    card.appendChild(h('div', { class: 'controls' },
      h('div', { class: 'field' }, h('label', { for: cid + '-status' }, 'Status'), sel),
      seg));

    // reply thread
    var thread = h('div', { class: 'thread' });
    var replies = it.replies || [];
    var heading = h('h4', { class: 'small muted thread__head' }, replies.length ? plural(replies.length, 'reply', 'replies') : 'No replies yet');
    var rlist = h('div', { class: 'stack-sm' });
    replies.forEach(function (r) { rlist.appendChild(replyEl(r)); });
    var ta = h('textarea', { id: cid + '-reply', rows: 2, maxlength: 4000, placeholder: 'Write a reply…', 'aria-describedby': cid + '-reply-err ' + cid + '-reply-hint' });
    var send = h('button', { class: 'btn btn--primary', type: 'submit' }, 'Send reply');
    var form = h('form', { class: 'reply-form', novalidate: true },
      h('div', { class: 'field' }, h('label', { for: cid + '-reply', class: 'visually-hidden' }, 'Reply to this note'), ta,
        h('p', { class: 'visually-hidden', id: cid + '-reply-hint' }, 'Press Control and Enter to send.'),
        h('p', { class: 'err', id: cid + '-reply-err', hidden: true })),
      send);
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); if (form.requestSubmit) form.requestSubmit(); else send.click(); }
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var body = ta.value.trim();
      if (!setErr(ta, body ? '' : 'Type a reply first.')) { ta.focus(); return; }
      busy(send, true, 'Sending…');
      api('POST', 'feedback/' + it.id + '/replies', { body: body }).then(function (d) {
        var r = d.reply || { author: me.name || me.email, body: body, created_at: new Date().toISOString() };
        it.replies = (it.replies || []).concat([r]);
        rlist.appendChild(replyEl(r));
        heading.textContent = plural(it.replies.length, 'reply', 'replies');
        ta.value = ''; setErr(ta, ''); busy(send, false); ta.focus();
        toast('Reply sent.');
      }).catch(function (err) { busy(send, false); setErr(ta, err.message); });
    });
    append(thread, [heading, rlist, form]);
    card.appendChild(thread);
    return card;
  }
  function mergeItem(it, upd) {
    // PATCH returns the bare row; keep the joined fields (author, replies, edit, labels) we already have.
    Object.keys(upd).forEach(function (k) { if (upd[k] !== undefined) it[k] = upd[k]; });
  }
  function replyEl(r) {
    var isClaude = !r.user_id && /^claude$/i.test(r.author || '');
    return h('div', { class: 'reply' + (isClaude ? ' reply--claude' : '') },
      h('span', { class: 'reply__who' }, (r.author || 'Someone') + ' · ', timeEl(r.created_at)),
      h('p', { class: 'reply__body' }, r.body || ''));
  }
  function refreshCard(it, focusId) {
    var old = document.getElementById('fb-' + it.id);
    if (old) old.replaceWith(feedbackCard(it));
    updateChipCounts(); countFeedback();
    if (focusId) { var f = document.getElementById(focusId); if (f) f.focus(); }
  }
  function changeRoute(it, route, cid) {
    var prev = it.route;
    var go = route === 'claude'
      ? ask({ title: 'Send this to Claude?', yes: 'Yes, send to Claude',
          body: 'Claude will make this change on the dev site (not the live site) and reply here when it’s ready for you to look at. Nothing goes live until you press Publish.' })
      : Promise.resolve(true);
    go.then(function (yes) {
      if (!yes) { refreshCard(it, cid + '-route-' + (prev || route)); return; }
      api('PATCH', 'feedback/' + it.id, { route: route }).then(function (d) {
        mergeItem(it, d.item || { route: route });
        refreshCard(it, cid + '-route-' + route);
        toast(route === 'claude' ? 'Sent to Claude. You’ll see a reply here when it’s done.' : 'Will be handled with: ' + ROUTE[route] + '.');
      }).catch(function (err) { refreshCard(it, cid + '-route-' + (prev || route)); toast(err.message, true); });
    });
  }

  // ----- edits & publishing -----
  var pub = { loaded: false, publishes: [], dev_ahead: null, github: true, edits: [] };
  function setupPublish() { loaders.publish = function () { loadPublish(); }; }
  function loadPublish() {
    var box = $('#pub-box');
    if (!pub.loaded) clear(box).appendChild(h('p', { class: 'loading' }, 'Loading…'));
    return Promise.all([
      api('GET', 'publishes'),
      api('GET', 'edits?status=pending'),
      loadFeedback().catch(function () { return []; }),
      state.usersLoaded ? null : api('GET', 'users').then(function (d) { state.users = d.items || []; }).catch(function () {})
    ]).then(function (r) {
      pub.loaded = true;
      pub.publishes = (r[0].items || []).slice().sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); });
      pub.dev_ahead = r[0].dev_ahead;
      pub.github = r[0].github !== false;
      pub.edits = latestPerKey(r[1].items || []);
      setCount('publish', pub.edits.length, 'waiting to go live');
      renderPublishBox(); renderEdits(); renderHistory();
    }).catch(function (err) {
      clear(box).appendChild(h('div', { class: 'notice notice--bad', role: 'alert' }, err.message));
    });
  }
  /** Only the newest pending edit for each spot is published (the API does the same), so list only those. */
  function latestPerKey(items) {
    var seen = {}, out = [];
    items.slice().sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); }).forEach(function (e) {
      if (e.status && e.status !== 'pending') return;
      if (seen[e.edit_key]) { seen[e.edit_key].older = (seen[e.edit_key].older || 0) + 1; return; }
      seen[e.edit_key] = e; out.push(e);
    });
    return out;
  }
  function fbById(id) { for (var i = 0; i < state.feedback.length; i++) if (state.feedback[i].id === id) return state.feedback[i]; return null; }
  function editLabel(e) {
    var fb = e.feedback_id != null ? fbById(e.feedback_id) : null;
    return (fb && fb.element_label) || humanKey(e.edit_key) || 'Site text';
  }
  function editsSummary(edits) {
    var t = edits.filter(function (e) { return e.type !== 'photo'; }).length, p = edits.length - t, parts = [];
    if (t) parts.push(plural(t, 'text change'));
    if (p) parts.push(plural(p, 'new photo'));
    return parts.join(' and ');
  }
  function renderPublishBox() {
    var box = clear($('#pub-box'));
    var edits = pub.edits, n = edits.length, ahead = pub.dev_ahead;
    var can = n > 0 || ahead !== false;
    var headline;
    if (n && ahead) headline = editsSummary(edits) + ', plus other changes made on the dev site, are waiting to go live.';
    else if (n) headline = editsSummary(edits) + (n === 1 ? ' is' : ' are') + ' waiting to go live.';
    else if (ahead === true) headline = 'Changes made on the dev site (for example by Claude) are waiting to go live.';
    else if (ahead === false) headline = 'Nothing new to publish. The live site matches the dev site.';
    else headline = 'No text or photo edits are waiting. If other changes were made on the dev site, publishing sends them live.';
    var ready = state.feedback.filter(function (f) { return f.status === 'ready' && f.route === 'claude'; });

    var summary = h('input', { id: 'pub-summary', type: 'text', maxlength: 200, autocomplete: 'off', 'aria-describedby': 'pub-summary-hint' });
    summary.value = n ? 'Updated ' + editsSummary(edits) : (ready.length ? truncate(ready[0].comment, 80) : '');
    var btn = h('button', { class: 'btn btn--primary btn--big', type: 'button', disabled: !can }, 'Publish to live site');
    var area = h('div', { class: 'stack' });
    append(box, [
      h('h2', null, headline),
      !pub.github ? h('p', { class: 'small muted' }, 'Practice mode: publishing updates this computer’s copy only.') : null,
      ready.length ? h('p', { class: 'notice notice--info' }, plural(ready.length, 'change from Claude is', 'changes from Claude are') + ' marked “Ready to review” and will go live too. Have a look on the ',
        h('a', { href: DEV_URL + '/', target: '_blank', rel: 'noopener' }, 'dev site'), ' first.') : null,
      can ? h('div', { class: 'field narrow' }, h('label', { for: 'pub-summary' }, 'What changed? (optional)'), summary,
        h('p', { class: 'hint', id: 'pub-summary-hint' }, 'A few words for the history list, so you can find this later.')) : null,
      h('div', null, btn),
      area
    ]);
    btn.addEventListener('click', function () {
      btn.hidden = true;
      var list = h('ul');
      edits.forEach(function (e) {
        list.appendChild(h('li', null, editLabel(e) + ': ', e.type === 'photo' ? 'a new photo' : '“' + truncate(e.value, 90) + '”'));
      });
      ready.forEach(function (f) { list.appendChild(h('li', null, 'Claude’s change: “' + truncate(f.comment, 90) + '”')); });
      if (ahead !== false) list.appendChild(h('li', null, 'Any other changes on the dev site that aren’t live yet.'));
      var yes = h('button', { class: 'btn btn--primary btn--big', type: 'button' }, 'Yes, publish now');
      var no = h('button', { class: 'btn', type: 'button' }, 'Cancel');
      var msg = h('div', { class: 'notice', role: 'status', 'aria-live': 'polite' });
      var conf = h('div', { class: 'confirm', role: 'group', 'aria-labelledby': 'pub-confirm-title' },
        h('h3', { id: 'pub-confirm-title', tabindex: '-1' }, pub.prelaunch ? 'Before launch: this becomes the version of the new site that goes live when Mark switches freshcoastbaking.com over (the old site stays up until then):' : pub.github ? 'This goes live on freshcoastbaking.com for everyone to see:' : 'Practice publish. This updates this computer’s copy only:'),
        list,
        h('p', { class: 'muted' }, 'It takes 1–2 minutes to show on the live site. If something looks wrong, you can undo it from the history below.'),
        msg, h('div', { class: 'row' }, yes, no));
      clear(area).appendChild(conf);
      $('#pub-confirm-title').focus();
      no.addEventListener('click', function () { clear(area); btn.hidden = false; btn.focus(); });
      yes.addEventListener('click', function () {
        busy(yes, true, 'Publishing…'); no.disabled = true; say(msg, 'Publishing… please keep this page open.', 'info');
        api('POST', 'publish', summary.value.trim() ? { summary: summary.value.trim() } : {}).then(function (d) {
          var det = (d.publish && d.publish.detail) || {};
          var text = det.nothing_new ? 'Done. There was nothing new to send, so the live site is unchanged.'
            : (pub.prelaunch ? 'Saved as the launch version. freshcoastbaking.com keeps showing the old site until Mark switches it over.' : 'Published. It takes 1–2 minutes to show on the live site' + (pub.github ? ' (refresh freshcoastbaking.com to check).' : '.'));
          loadFeedback(true).catch(function () {}).then(loadPublish).then(function () {
            var box2 = $('#pub-box');
            box2.insertBefore(h('p', { class: 'notice notice--ok', role: 'status', tabindex: '-1', id: 'pub-done' }, text), box2.firstChild);
            $('#pub-done').focus();
          });
        }).catch(function (err) { busy(yes, false); no.disabled = false; say(msg, err.message, 'bad'); });
      });
    });
  }
  function renderEdits() {
    var list = clear($('#edits-list'));
    if (!pub.edits.length) {
      list.appendChild(h('div', { class: 'empty' },
        h('h3', null, 'No edits waiting'),
        h('p', { class: 'muted' }, 'To change words or a photo, open the dev site, press Feedback, click the spot and choose to edit the text or swap the photo.'),
        h('a', { class: 'btn', href: DEV_URL + '/', target: '_blank', rel: 'noopener' }, 'Open the dev site')));
      return;
    }
    pub.edits.forEach(function (e) {
      var fb = e.feedback_id != null ? fbById(e.feedback_id) : null;
      var src = e.type === 'photo' ? safeUrl(e.value) : null;
      var preview = e.type === 'photo'
        ? (src ? photoDiff(src, editLabel(e), 'pending', e.old_value) : h('p', { class: 'muted' }, '(The new photo is missing.)'))
        : diffBox(e.old_value || (fb ? fb.element_text : null), e.value, 'pending');
      var discard = h('button', { class: 'btn btn--danger', type: 'button' }, 'Discard');
      discard.addEventListener('click', function () {
        ask({ title: 'Discard this edit?', danger: true, yes: 'Discard edit',
          body: 'The change to “' + editLabel(e) + '” is taken off the dev site and won’t be published. Its feedback note is marked “Won’t do”.' })
          .then(function (yes) {
            if (!yes) { discard.focus(); return; }
            busy(discard, true, 'Discarding…');
            api('DELETE', 'edits/' + e.id).then(function () {
              toast('Edit discarded.');
              loadFeedback(true).catch(function () {}).then(loadPublish);
            }).catch(function (err) { busy(discard, false); toast(err.message, true); });
          });
      });
      list.appendChild(h('article', { class: 'card' },
        h('div', { class: 'spread' },
          h('h3', null, editLabel(e)),
          h('div', { class: 'meta' }, e.author ? h('span', null, e.author) : null, timeEl(e.created_at))),
        preview,
        e.older ? h('p', { class: 'small muted' }, 'This replaces ' + plural(e.older, 'earlier edit') + ' to the same spot.') : null,
        h('div', { class: 'row' },
          h('a', { class: 'btn', href: devLink(fb && fb.page_path ? fb.page_path : '/'), target: '_blank', rel: 'noopener' }, 'See it on dev site'),
          fb ? h('a', { class: 'btn btn--quiet', href: '#feedback-' + fb.id }, 'See the note') : null,
          discard)));
    });
  }
  function renderHistory() {
    var box = clear($('#pub-history'));
    var items = pub.publishes;
    if (!items.length) { box.appendChild(h('p', { class: 'muted' }, 'Nothing has been published from here yet. Each publish will show here, with a way to undo the latest one.')); return; }
    var latestDone = items.filter(function (p) { return p.status === 'done'; })[0];
    items.forEach(function (p) {
      var det = p.detail || {};
      var tag = p.status === 'done' ? h('span', { class: 'tag tag--ok' }, p === latestDone ? 'Live now' : 'Published')
        : p.status === 'undone' ? h('span', { class: 'tag tag--off' }, 'Undone')
        : h('span', { class: 'tag tag--bug' }, 'Didn’t go through');
      var what = [];
      if (p.status === 'done') {
        if (det.nothing_new) what.push('nothing new to send');
        else if (det.applied) what.push(plural(det.applied, 'text or photo edit'));
        var sk = Array.isArray(det.skipped) ? det.skipped.length : (+det.skipped || 0);
        if (sk) what.push(plural(sk, 'edit') + ' skipped');
        if (det.local) what.push('practice mode');
      }
      if (p.status === 'failed') what.push('the live site was not changed');
      var who = p.author || userName(p.user_id);
      var row = h('div', { class: 'hist__row' },
        h('div', { class: 'stack-sm tight' },
          h('div', { class: 'row' }, h('strong', null, p.summary || 'Site update'), tag),
          h('span', { class: 'meta' }, [fmtDate(p.created_at), who].concat(what).filter(Boolean).join(' · '))));
      if (p === latestDone) {
        var undo = h('button', { class: 'btn btn--danger', type: 'button' }, 'Undo this publish');
        undo.addEventListener('click', function () {
          ask({ title: 'Undo this publish?', danger: true, yes: 'Yes, undo it',
            body: 'The live site goes back to how it was before ' + fmtDate(p.created_at) + '. It takes 1–2 minutes to show. The dev site is not changed, so you can fix things there and publish again.' })
            .then(function (yes) {
              if (!yes) { undo.focus(); return; }
              busy(undo, true, 'Undoing…');
              api('POST', 'publishes/' + p.id + '/undo', {}).then(function () {
                toast('Undone. The live site goes back to the earlier version in 1–2 minutes.'); loadPublish();
              }).catch(function (err) { busy(undo, false); toast(err.message, true); });
            });
        });
        row.appendChild(undo);
      }
      box.appendChild(row);
    });
  }
  function userName(id) {
    if (id == null) return '';
    if (me && me.id === id) return me.name || me.email;
    for (var i = 0; i < state.users.length; i++) if (state.users[i].id === id) return state.users[i].name || state.users[i].email;
    return '';
  }

  // ----- leads -----
  function setupLeads() {
    loaders.leads = function () {
      loadLeads().then(renderLeads, function (err) {
        clear($('#leads-list')).appendChild(h('div', { class: 'notice notice--bad', role: 'alert' }, err.message));
      });
    };
    var t;
    $('#leads-search').addEventListener('input', function () { clearTimeout(t); t = setTimeout(renderLeads, 150); });
    $('#leads-filter').addEventListener('change', renderLeads);
    $('#leads-refresh').addEventListener('click', function () { loaders.leads(); });
  }
  function countNewLeads() { setCount('leads', state.leads.filter(function (l) { return (l.status || 'new') === 'new'; }).length, 'new'); }
  function loadLeads(quiet) {
    if (!state.leadsLoaded && !quiet) clear($('#leads-list')).appendChild(h('p', { class: 'loading' }, 'Loading requests…'));
    return api('GET', 'leads').then(function (d) {
      state.leads = (d.items || []).slice().sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); });
      state.leadsLoaded = true;
      countNewLeads();
      return state.leads;
    });
  }
  function listText(v) { return Array.isArray(v) ? v.join(', ') : (v || ''); }
  function fmtMonth(v) {
    if (!/^\d{4}-\d{2}$/.test(v || '')) return v || '';
    return new Date(+v.slice(0, 4), +v.slice(5, 7) - 1, 1).toLocaleString(undefined, { month: 'long', year: 'numeric' });
  }
  function leadText(l) {
    var d = l.data || {};
    return [d.company, d.first_name, d.last_name, d.name, d.email, d.phone, listText(d.product_type), d.products, d.notes, l.note].join(' ').toLowerCase();
  }
  function renderLeads() {
    var box = clear($('#leads-list'));
    var q = $('#leads-search').value.trim().toLowerCase(), f = $('#leads-filter').value;
    var items = state.leads.filter(function (l) {
      var s = l.status || 'new';
      if (f === 'open' && (s === 'won' || s === 'lost')) return false;
      if (f && f !== 'open' && s !== f) return false;
      return !q || q.split(/\s+/).every(function (w) { return leadText(l).indexOf(w) >= 0; });
    });
    $('#leads-status').textContent = 'Showing ' + plural(items.length, 'request');
    if (!items.length) {
      box.appendChild(h('div', { class: 'empty' },
        h('h2', null, state.leads.length ? 'No matches' : 'No requests yet'),
        h('p', { class: 'muted' }, state.leads.length ? 'Nothing matches. Try fewer words, or choose “All requests”.'
          : 'When someone fills in “Start a project” on the website, it shows up here. You can also get an email for each one (see My settings).')));
      return;
    }
    items.forEach(function (l) { box.appendChild(leadCard(l)); });
  }
  function leadCard(l) {
    var d = l.data || {}, lid = 'lead-' + l.id;
    var name = [d.first_name, d.last_name].filter(Boolean).join(' ') || d.name || '';
    var email = d.email && EMAIL_RE.test(d.email) ? d.email : null;
    var rows = [
      ['Product type', listText(d.product_type)],
      ['Products', d.products],
      ['Volume a month', [d.monthly_volume, d.monthly_volume ? d.volume_unit : ''].filter(Boolean).join(' ')],
      ['Storage', d.storage],
      ['Packaging', listText(d.packaging)],
      ['Help needed', d.development],
      ['Shelf life', d.shelf_life],
      ['Launch', fmtMonth(d.launch)],
      ['Machinery', d.machinery]
    ].filter(function (r) { return r[1]; });

    var sel = h('select', { id: lid + '-status' });
    Object.keys(LEAD_STATUS).forEach(function (k) { sel.appendChild(h('option', { value: k, selected: (l.status || 'new') === k }, LEAD_STATUS[k])); });
    sel.addEventListener('change', function () {
      var prev = l.status || 'new';
      sel.disabled = true;
      api('PATCH', 'leads/' + l.id, { status: sel.value }).then(function (r) {
        Object.assign(l, r.item || { status: sel.value }); sel.disabled = false; countNewLeads();
        toast('Marked “' + LEAD_STATUS[l.status] + '”.');
      }).catch(function (err) { sel.value = prev; sel.disabled = false; toast(err.message, true); });
    });

    var note = h('textarea', { id: lid + '-note', rows: 2, maxlength: 2000, placeholder: 'e.g. Called Tuesday, sending samples', 'aria-describedby': lid + '-note-msg' });
    note.value = l.note || '';
    var save = h('button', { class: 'btn', type: 'button' }, 'Save note');
    var noteMsg = h('span', { class: 'small muted', id: lid + '-note-msg', role: 'status', 'aria-live': 'polite' });
    function saveNote() {
      if ((note.value || '') === (l.note || '')) { noteMsg.textContent = 'No changes to save.'; return; }
      busy(save, true, 'Saving…');
      api('PATCH', 'leads/' + l.id, { note: note.value }).then(function (r) {
        Object.assign(l, r.item || { note: note.value }); busy(save, false); noteMsg.textContent = 'Saved.';
      }).catch(function (err) { busy(save, false); noteMsg.textContent = err.message; });
    }
    save.addEventListener('click', saveNote);
    note.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveNote(); } });
    note.addEventListener('input', function () { noteMsg.textContent = note.value !== (l.note || '') ? 'Not saved yet' : ''; });

    return h('article', { class: 'card', 'aria-labelledby': lid + '-title' },
      h('div', { class: 'spread' },
        h('div', { class: 'stack-sm tight' },
          h('h3', { id: lid + '-title' }, d.company || name || 'Request'),
          h('div', { class: 'meta' }, name ? h('span', null, name) : null,
            email ? h('a', { href: 'mailto:' + email + '?subject=' + encodeURIComponent('Your Fresh Coast request') }, email) : (d.email ? h('span', null, d.email) : null),
            d.phone ? h('a', { href: 'tel:' + String(d.phone).replace(/[^\d+]/g, '') }, d.phone) : null)),
        h('span', { class: 'meta' }, timeEl(l.created_at))),
      rows.length ? h('dl', { class: 'lead-grid' }, rows.map(function (r) { return h('div', null, h('dt', null, r[0]), h('dd', null, String(r[1]))); })) : null,
      d.notes ? h('div', { class: 'stack-sm tight' }, h('span', { class: 'small muted' }, 'Their notes'), h('p', { class: 'quote quote--sm' }, d.notes)) : null,
      h('div', { class: 'controls' },
        h('div', { class: 'field' }, h('label', { for: lid + '-status' }, 'Status'), sel),
        h('div', { class: 'field' }, h('label', { for: lid + '-note' }, 'Your note (only the team sees this)'), note,
          h('div', { class: 'row' }, save, noteMsg))));
  }

  // ----- users -----
  function isAdmin() { return !!me && me.role === 'admin'; }
  function setupUsers() {
    loaders.users = loadUsers;
    var form = $('#add-user-form'), name = $('#nu-name'), email = $('#nu-email'), role = $('#nu-role'), msg = $('#nu-msg');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var em = email.value.trim().toLowerCase();
      var ok = setErr(name, name.value.trim() ? '' : 'Please type their name.');
      var dup = state.users.some(function (u) { return (u.email || '').toLowerCase() === em; });
      ok = setErr(email, !em ? 'Please type their email.' : !EMAIL_RE.test(em) ? 'That doesn’t look like an email address. Check for typos.'
        : dup ? 'This person already has an account. Find them in the list above.' : '') && ok;
      if (!ok) { $('[aria-invalid="true"]', form).focus(); return; }
      var btn = $('button[type="submit"]', form);
      busy(btn, true, 'Adding…'); say(msg, '');
      api('POST', 'users', { email: em, name: name.value.trim(), role: role.value }).then(function (d) {
        busy(btn, false); form.reset(); role.value = 'owner';
        showTempPassword(d.user || { email: em }, d.temp_password);
        loadUsers();
      }).catch(function (err) { busy(btn, false); say(msg, err.message, 'bad'); });
    });
  }
  function showTempPassword(u, pw) {
    var box = clear($('#nu-result')); box.hidden = false;
    var code = h('code', null, pw || '');
    var copy = h('button', { class: 'btn', type: 'button' }, 'Copy password');
    copy.addEventListener('click', function () {
      var done = function () { copy.textContent = 'Copied'; toast('Password copied.'); setTimeout(function () { copy.textContent = 'Copy password'; }, 2500); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(pw).then(done, function () { selectText(code); });
      else selectText(code);
    });
    var dismiss = h('button', { class: 'btn btn--quiet', type: 'button' }, 'I’ve sent it, hide the password');
    dismiss.addEventListener('click', function () { clear(box); box.hidden = true; $('#nu-name').focus(); });
    append(box, [
      h('div', { class: 'notice notice--ok', role: 'status', tabindex: '-1', id: 'nu-done' }, (u.name || u.email) + ' can now sign in.'),
      pw ? h('p', null, 'Their first password is below. It is shown only this once, so copy it now and send it to them privately (a text message is fine, separate from any email). They can change it under My settings.') : null,
      pw ? h('div', { class: 'secret' }, code, copy) : null,
      h('p', { class: 'muted small' }, 'They sign in at ' + location.origin + '/admin/login/ with ' + (u.email || 'their email') + '.'),
      h('div', null, dismiss)
    ]);
    $('#nu-done').focus();
  }
  function selectText(el) {
    var r = document.createRange(); r.selectNodeContents(el); var s = getSelection(); s.removeAllRanges(); s.addRange(r);
    toast('Press Ctrl+C (or ⌘C on a Mac) to copy.');
  }
  function loadUsers() {
    var box = $('#users-list');
    if (!state.usersLoaded) clear(box).appendChild(h('p', { class: 'loading' }, 'Loading…'));
    $('#add-user-card').hidden = !isAdmin();
    return api('GET', 'users').then(function (d) {
      state.usersLoaded = true;
      state.users = (d.items || []).slice().sort(function (a, b) {
        if ((a.active !== false) !== (b.active !== false)) return a.active !== false ? -1 : 1;
        return String(a.name || a.email).localeCompare(String(b.name || b.email));
      });
      renderUsers();
    }).catch(function (err) { clear(box).appendChild(h('div', { class: 'notice notice--bad', role: 'alert' }, err.message)); });
  }
  function renderUsers() {
    var box = clear($('#users-list'));
    if (!isAdmin()) box.appendChild(h('p', { class: 'notice notice--info' }, 'Only admins can add people or turn off someone’s access. Ask an admin if someone needs to be added.'));
    if (!state.users.length) { box.appendChild(h('p', { class: 'muted' }, 'No one here yet.')); return; }
    state.users.forEach(function (u) {
      var self = me && u.id === me.id, active = u.active !== false, uid = 'user-' + u.id;
      var card = h('article', { class: 'card' + (active ? '' : ' card--muted'), 'aria-labelledby': uid + '-title' },
        h('div', { class: 'stack-sm tight' },
          h('div', { class: 'row' }, h('h3', { id: uid + '-title' }, u.name || u.email),
            h('span', { class: 'tag' }, u.role === 'admin' ? 'Admin' : 'Owner'),
            self ? h('span', { class: 'tag tag--ok' }, 'You') : null,
            active ? null : h('span', { class: 'tag tag--off' }, 'Access off')),
          h('span', { class: 'meta' }, u.email + (u.last_login_at ? ' · Last signed in ' + fmtAgo(u.last_login_at) : ' · Hasn’t signed in yet'))));
      if (isAdmin() && !self) {
        var role = h('select', { id: uid + '-role', class: 'select--auto' },
          h('option', { value: 'owner', selected: u.role !== 'admin' }, 'Owner'), h('option', { value: 'admin', selected: u.role === 'admin' }, 'Admin'));
        role.addEventListener('change', function () {
          var prev = u.role; role.disabled = true;
          api('PATCH', 'users/' + u.id, { role: role.value }).then(function (d) {
            Object.assign(u, d.user || { role: role.value });
            toast((u.name || u.email) + ' is now ' + (u.role === 'admin' ? 'an admin.' : 'an owner.'));
            renderUsers(); var r = document.getElementById(uid + '-role'); if (r) r.focus();
          }).catch(function (err) { role.value = prev; role.disabled = false; toast(err.message, true); });
        });
        var toggle = h('button', { class: 'btn' + (active ? ' btn--danger' : ''), type: 'button' }, active ? 'Turn off access' : 'Turn access back on');
        toggle.addEventListener('click', function () {
          var go = active ? ask({ title: 'Turn off access for ' + (u.name || u.email) + '?', danger: true, yes: 'Turn off access',
            body: 'They won’t be able to sign in to the admin or the dev site. Their feedback and replies stay. You can turn access back on any time.' }) : Promise.resolve(true);
          go.then(function (yes) {
            if (!yes) { toggle.focus(); return; }
            busy(toggle, true, 'Saving…');
            api('PATCH', 'users/' + u.id, { active: !active }).then(function (d) {
              Object.assign(u, d.user || { active: !active });
              toast(u.active !== false ? 'Access turned back on.' : 'Access turned off.');
              loadUsers();
            }).catch(function (err) { busy(toggle, false); toast(err.message, true); });
          });
        });
        card.appendChild(h('div', { class: 'row' }, h('label', { class: 'small muted', for: uid + '-role' }, 'Role'), role, toggle));
      }
      box.appendChild(card);
    });
  }

  // ----- my settings -----
  function setupSettings() {
    $('#set-email').textContent = 'Signed in as ' + me.email;
    $('#pw-username').value = me.email;
    var name = $('#set-name'); name.value = me.name || '';
    $('#name-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var v = name.value.trim();
      if (!setErr(name, v ? '' : 'Please type your name.')) { name.focus(); return; }
      var btn = $('button[type="submit"]', e.target);
      busy(btn, true, 'Saving…'); say($('#name-msg'), '');
      api('PATCH', 'me', { name: v }).then(function (d) {
        me = d.user || Object.assign(me, { name: v }); busy(btn, false); say($('#name-msg'), 'Saved.', 'ok');
      }).catch(function (err) { busy(btn, false); say($('#name-msg'), err.message, 'bad'); });
    });

    var notify = Object.assign({ feedback: true, ready: true, published: true, lead: true }, me.notify || {});
    $$('[data-notify]').forEach(function (box) {
      var key = box.getAttribute('data-notify');
      box.checked = !!notify[key];
      box.addEventListener('change', function () {
        var next = Object.assign({}, notify); next[key] = box.checked;
        say($('#notify-msg'), 'Saving…', 'info');
        api('PATCH', 'me', { notify: next }).then(function (d) {
          notify = (d.user && d.user.notify) || next; me.notify = notify;
          say($('#notify-msg'), 'Saved.', 'ok');
        }).catch(function (err) { box.checked = !box.checked; say($('#notify-msg'), err.message, 'bad'); });
      });
    });

    var cur = $('#pw-current'), pw = $('#pw-new'), pw2 = $('#pw-new2');
    $('#pw-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var ok = setErr(cur, cur.value ? '' : 'Please type your current password.');
      ok = setErr(pw, pw.value.length < 10 ? 'Use at least 10 characters (you have ' + pw.value.length + ').' : pw.value === cur.value ? 'Choose a password different from your current one.' : '') && ok;
      ok = setErr(pw2, pw2.value !== pw.value ? 'The two new passwords don’t match.' : '') && ok;
      if (!ok) { $('#pw-form [aria-invalid="true"]').focus(); return; }
      var btn = $('button[type="submit"]', e.target);
      busy(btn, true, 'Saving…'); say($('#pw-msg'), '');
      api('POST', 'auth/password', { current: cur.value, password: pw.value }, { noRedirect: true }).then(function () {
        busy(btn, false); cur.value = pw.value = pw2.value = '';
        say($('#pw-msg'), 'Your password is changed. Use the new one next time you sign in.', 'ok');
      }).catch(function (err) {
        busy(btn, false);
        if (err.code === 'signed_out' || (err.status === 401 && !err.data.message)) { location.href = loginUrl(); return; }
        if (err.code === 'bad_password' || err.status === 401) { setErr(cur, err.message); cur.focus(); }
        else say($('#pw-msg'), err.message, 'bad');
      });
    });
  }

  // ---------- start ----------
  var page = document.body.getAttribute('data-page');
  wirePasswordToggles();
  if (page === 'login') pageLogin();
  else if (page === 'forgot') pageForgot();
  else if (page === 'reset') pageReset();
  else if (page === 'app') pageApp();

  window.FCAdmin = { api: api };
})();
