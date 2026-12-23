/* Fresh Coast project form: three steps, one shown at a time. system.js still checks and sends the whole form
   on submit; this file only moves between steps, checks the step being left, and keeps an unsent draft on this
   device (localStorage, per viewer). Without script all three steps show as one form. */
(() => {
  const form = document.querySelector('form[data-steps]');
  if (!form) return;
  document.documentElement.classList.add('js-steps');
  const steps = [...form.querySelectorAll('.prequal__step')];
  const label = form.querySelector('[data-step-label]');
  const KEY = 'fc-prequal-draft';
  let current = 0;

  // no past launch months
  const launch = form.querySelector('[data-min-today]');
  if (launch) { const d = new Date(); launch.min = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }

  const errFor = el => {
    const ids = (el.getAttribute('aria-describedby') || '').split(/\s+/);
    return ids.map(id => document.getElementById(id)).find(e => e && e.classList.contains('field__error'));
  };
  const mark = (el, ok) => {
    const err = errFor(el);
    if (ok) { el.removeAttribute('aria-invalid'); if (err) err.hidden = true; }
    else { el.setAttribute('aria-invalid', 'true'); if (err) err.hidden = false; }
    return ok;
  };

  // "at least one" checkbox groups: the first box carries data-group-required
  const groupOk = box => form.querySelectorAll(`input[name="${box.name}"]:checked`).length > 0;
  const syncGroup = box => {
    const anyChecked = groupOk(box);
    box.required = !anyChecked;
    return anyChecked;
  };
  form.querySelectorAll('[data-group-required]').forEach(box => {
    const fs = box.closest('fieldset');
    box.required = true;
    box.setAttribute('aria-describedby', fs.getAttribute('aria-describedby') || '');
    form.querySelectorAll(`input[name="${box.name}"]`).forEach(b => b.addEventListener('change', () => { if (syncGroup(box)) mark(box, true); }));
  });

  const checkStep = i => {
    const els = [...steps[i].querySelectorAll('input, select, textarea')].filter(el => !el.closest('.hp'));
    const seen = new Set();
    const bad = [];
    for (const el of els) {
      if (el.type === 'radio' || el.type === 'checkbox') {
        if (seen.has(el.name)) continue;
        seen.add(el.name);
        const first = form.querySelector(`input[name="${el.name}"]`);
        if (first.hasAttribute('data-group-required')) syncGroup(first);
        if (!mark(first, first.checkValidity())) bad.push(first);
        continue;
      }
      if (!mark(el, el.checkValidity())) bad.push(el);
    }
    return bad;
  };

  const show = i => {
    current = i;
    steps.forEach((s, n) => s.classList.toggle('is-current', n === i));
    if (label) label.textContent = `Step ${i + 1} of ${steps.length}`;
  };

  form.addEventListener('click', e => {
    const next = e.target.closest('[data-next]');
    const back = e.target.closest('[data-back]');
    if (!next && !back) return;
    const status = form.querySelector('[data-form-status]');
    if (next) {
      const bad = checkStep(current);
      if (bad.length) {
        if (status) status.textContent = bad.length === 1 ? '1 field to fix.' : `${bad.length} fields to fix.`;
        bad[0].focus();
        return;
      }
      if (status) status.textContent = '';
      show(current + 1);
    } else {
      show(current - 1);
    }
    const first = steps[current].querySelector('input:not([type="hidden"]), select, textarea');
    if (first) first.focus({ preventScroll: true });
    form.scrollIntoView({ block: 'nearest' });
  });

  // Enter in a text field moves on instead of sending the form early
  form.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.target.matches('textarea, button')) return;
    if (current < steps.length - 1) { e.preventDefault(); steps[current].querySelector('[data-next]').click(); }
  });

  // unsent draft, kept on this device only
  const save = () => {
    try {
      const data = {};
      new FormData(form).forEach((v, k) => { if (k === 'website') return; (data[k] = data[k] || []).push(v); });
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch { /* storage blocked: the form still works */ }
  };
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (data) {
      for (const [k, vals] of Object.entries(data)) {
        form.querySelectorAll(`[name="${k}"]`).forEach(el => {
          if (el.type === 'checkbox' || el.type === 'radio') el.checked = vals.includes(el.value);
          else el.value = vals[0] ?? '';
        });
      }
      form.querySelectorAll('[data-group-required]').forEach(syncGroup);
    }
  } catch { /* nothing kept */ }
  form.addEventListener('input', save);
  form.addEventListener('change', save);

  // system.js resets the form after a real send; clear the draft and go back to step 1 then
  form.addEventListener('reset', () => {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    setTimeout(() => { form.querySelectorAll('[data-group-required]').forEach(syncGroup); show(0); }, 0);
  });

  show(0);
})();
