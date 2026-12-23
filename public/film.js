/* Silent looping films (the hero banner, the dock clip): they play only while on screen, never under reduced
   motion, and the hero's carries a pause button (WCAG 2.2.2). */
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const films = [...document.querySelectorAll('video[data-autoplay]')];
  const btns = [...document.querySelectorAll('[data-film-toggle]')];
  let paused = still;
  const sync = () => {
    btns.forEach(btn => {
      btn.setAttribute('aria-pressed', String(paused));
      btn.setAttribute('aria-label', paused ? 'Play the videos' : 'Pause the videos');
      btn.classList.toggle('is-paused', paused);
    });
  };
  const io = new IntersectionObserver(es => es.forEach(e => {
    const v = e.target;
    if (e.isIntersecting && !paused) { v.preload = 'auto'; v.play().catch(() => {}); }
    else v.pause();
  }), { threshold: 0.25 });
  films.forEach(v => io.observe(v));
  btns.forEach(btn => btn.addEventListener('click', () => {
    paused = !paused;
    films.forEach(v => { if (paused) v.pause(); else if (v.getBoundingClientRect().bottom > 0 && v.getBoundingClientRect().top < innerHeight) v.play().catch(() => {}); });
    sync();
  }));
  sync();
})();
