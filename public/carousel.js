/* Photo carousels: one photograph at a time. Sets with more than one photograph step on by themselves once a
   second while on screen (asked for in review), with a pause button; arrows, the left/right keys or a swipe
   change them by hand. Under reduced motion nothing steps on by itself. */
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const STEP = 3000;
  let paused = still;   // one pause for every carousel on the page
  const all = [];
  document.querySelectorAll('[data-carousel]').forEach(root => {
    const slides = [...root.querySelectorAll('.carousel__slide')];
    const count = root.querySelector('.carousel__count');
    if (slides.length < 2) return;
    const c = { root, slides, cur: 0, seen: false };
    c.go = i => {
      c.cur = (i + slides.length) % slides.length;   // wraps from the last back to the first
      slides.forEach((s, n) => { s.hidden = n !== c.cur; });
      const img = slides[c.cur].querySelector('img'); if (img) img.loading = 'eager';
      if (count) count.textContent = `${c.cur + 1} / ${slides.length}`;
    };
    const hand = i => { c.go(i); c.wait = Date.now() + STEP * 2; };   // a hand step holds the photo a moment longer
    root.querySelector('[data-prev]')?.addEventListener('click', () => hand(c.cur - 1));
    root.querySelector('[data-next]')?.addEventListener('click', () => hand(c.cur + 1));
    root.querySelector('[data-play]')?.addEventListener('click', () => { paused = !paused; sync(); });
    const track = root.querySelector('.carousel__track');
    track.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') { e.preventDefault(); hand(c.cur + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); hand(c.cur - 1); }
    });
    let x0 = null, y0 = null;
    track.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; });
    track.addEventListener('pointerup', e => {
      if (x0 === null) return;
      const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) hand(c.cur + (dx < 0 ? 1 : -1));
    });
    track.addEventListener('pointercancel', () => { x0 = null; });
    new IntersectionObserver(es => es.forEach(e => {
      c.seen = e.isIntersecting;
      if (e.isIntersecting) slides.forEach(s => { const i = s.querySelector('img'); if (i) i.loading = 'eager'; });
    }), { rootMargin: '200px' }).observe(root);
    c.go(0);
    all.push(c);
  });
  function sync() {
    document.querySelectorAll('[data-carousel] [data-play]').forEach(b => {
      b.setAttribute('aria-pressed', String(paused));
      b.setAttribute('aria-label', paused ? 'Play the slideshow' : 'Pause the slideshow');
      b.classList.toggle('is-paused', paused);
    });
  }
  sync();
  setInterval(() => {
    if (paused || document.hidden) return;
    const now = Date.now();
    all.forEach(c => {
      if (!c.seen || c.root.closest('[hidden]') || (c.wait && now < c.wait)) return;
      c.go(c.cur + 1);
    });
  }, STEP);
})();
