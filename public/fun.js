/* A sprinkle burst wherever someone clicks (asked for in review). Skipped under reduced motion, in form
   fields, and for anything but a primary mouse or touch press. Pure decoration: aria-hidden, no layout shift. */
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const COLORS = ['#ff6fa8', '#ffd23f', '#4f4bb0', '#19bfe8', '#a8d860', '#ffffff', '#ff8a3d'];
  let layer = null;   // made on the first click only
  const getLayer = () => {
    if (layer) return layer;
    layer = document.createElement('div');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147482000;overflow:hidden';
    document.body.appendChild(layer);
    return layer;
  };
  addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable], #fc-feedback-host')) return;
    const n = 16;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('i');
      const w = 3 + Math.random() * 2, h = 9 + Math.random() * 6;
      s.style.cssText = `position:absolute;left:${e.clientX - w / 2}px;top:${e.clientY - h / 2}px;width:${w}px;height:${h}px;border-radius:${w}px;background:${COLORS[i % COLORS.length]};box-shadow:0 0 0 .5px rgb(0 0 0 / .08);will-change:transform,opacity`;
      getLayer().appendChild(s);
      const a = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.6;
      const d = 46 + Math.random() * 46;
      const dx = Math.cos(a) * d, dy = Math.sin(a) * d;
      const r0 = Math.random() * 360, r1 = r0 + (Math.random() > 0.5 ? 1 : -1) * (200 + Math.random() * 260);
      s.animate([
        { transform: `translate(0,0) rotate(${r0}deg) scale(.6)`, opacity: 1 },
        { transform: `translate(${dx * 0.8}px,${dy * 0.8}px) rotate(${(r0 + r1) / 2}deg) scale(1)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${dx}px,${dy + 26}px) rotate(${r1}deg) scale(.9)`, opacity: 0 },
      ], { duration: 650 + Math.random() * 250, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => s.remove();
    }
  }, { passive: true });
})();
