/* Page behaviour asked for in review:
   - the Capabilities menu stays open once hovered, until a click elsewhere or Esc;
   - a click on a menu item closes the menu, scrolls to that product line, selects it and flashes it for half a second;
   - in the product lines, the photo follows the pointer's height across the whole section, not only over the list. */
(() => {
  const wide = () => matchMedia('(min-width: 1024px)').matches;

  // ---- menu that stays open
  document.querySelectorAll('header.nav .nav__item').forEach(item => {
    const menu = item.querySelector('.nav__menu');
    if (!menu) return;
    let t;
    item.addEventListener('pointerenter', e => { if (e.pointerType !== 'mouse' || !wide()) return; clearTimeout(t); t = setTimeout(() => { item.classList.remove('is-closing'); item.classList.add('is-held'); }, 150); });
    item.addEventListener('pointerleave', () => { clearTimeout(t); item.classList.remove('is-closing'); });
    document.addEventListener('click', e => { if (!item.contains(e.target)) item.classList.remove('is-held'); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') close(item); });
    menu.addEventListener('click', e => {
      const a = e.target.closest('a[href^="#"]');
      if (!a) return;
      e.preventDefault();
      close(item);
      go(a.getAttribute('href').slice(1));
    });
  });
  function close(item) {
    item.classList.remove('is-held');
    item.classList.add('is-closing');   // beats :hover and :focus-within until the pointer leaves
    if (item.contains(document.activeElement)) document.activeElement.blur();
  }

  // ---- go to a product line (or any section) and flash it
  function go(id) {
    const el = document.getElementById(id);
    if (!el) return;
    const row = el.matches('[data-peek-to]') ? el : null;
    const target = row ? document.getElementById('capabilities') : el;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    history.replaceState(null, '', '#' + id);
    if (row) row.click();
    const flash = row || el;
    setTimeout(() => {
      flash.classList.add('is-flash');
      setTimeout(() => flash.classList.remove('is-flash'), 500);
    }, reduce ? 0 : 450);
  }

  // ---- the photo follows the pointer's height across the whole product section
  const grid = document.querySelector('#capabilities [data-peek]');
  if (grid) {
    const rows = [...grid.querySelectorAll('[data-peek-to]')];
    let last = null;
    grid.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || !wide()) return;
      if (e.target.closest('.carousel__controls, a, button')) return;
      const y = e.clientY;
      const row = rows.find(r => { const b = r.getBoundingClientRect(); return y >= b.top && y < b.bottom; });
      if (row && row !== last) { last = row; row.click(); }
    });
  }
})();

// Note 28: show one whole step picture at a time, matching the step that is on.
(() => {
  const root = document.querySelector('#process');
  if (!root) return;
  const chapters = [...root.querySelectorAll('.mo-ph__ch')];
  const pics = chapters.map(c => c.querySelector('.mo-ph__pic'));
  const sync = () => {
    const k = Math.max(0, chapters.findIndex(c => c.classList.contains('is-on')));
    pics.forEach((p, i) => p && p.classList.toggle('is-shown', i === k));
  };
  const mo = new MutationObserver(sync);
  chapters.forEach(c => mo.observe(c, { attributes: true, attributeFilter: ['class'] }));
  sync();
})();
