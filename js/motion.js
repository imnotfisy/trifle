// Small, dependency-free motion helpers. Everything here is a no-op when the visitor
// prefers reduced motion (and the CSS motion layer is also neutralised in that case).

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.2,.8,.2,1)';

/** Fade a freshly mounted view in. */
export function pageIn(el = document.getElementById('app')) {
  if (!el || reduced()) return;
  el.classList.remove('page-in');
  void el.offsetWidth; // restart the animation
  el.classList.add('page-in');
}

/** Reveal [data-reveal] elements as they scroll into view. */
let io;
export function reveal(root = document) {
  const els = [...root.querySelectorAll('[data-reveal]')];
  io?.disconnect();
  if (reduced() || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  io = new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
  }, { threshold: 0.12, rootMargin: '0px 0px -5% 0px' });
  els.forEach((e) => io.observe(e));
}

/** Animate a number from 0 to `to`. */
export function countUp(el, to, { dur = 950, fmt = (n) => String(Math.round(n)) } = {}) {
  to = Number(to);
  if (reduced() || !Number.isFinite(to)) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - t0) / dur);
    el.textContent = fmt(to * (1 - Math.pow(1 - t, 3)));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/**
 * FLIP: remember where each [data-id] item is, run `mutate()` (which reorders/re-renders),
 * then slide every item from its old position to its new one.
 */
export function flip(container, selector, mutate) {
  if (!container || reduced()) { mutate(); return; }
  const before = new Map([...container.querySelectorAll(selector)].map((e) => [e.dataset.id, e.getBoundingClientRect().top]));
  mutate();
  container.querySelectorAll(selector).forEach((e) => {
    const was = before.get(e.dataset.id);
    if (was == null) return;
    const dy = was - e.getBoundingClientRect().top;
    if (Math.abs(dy) > 1) e.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 340, easing: EASE });
  });
}

/** Collapse an element to nothing (used when deleting a card). */
export function collapse(el) {
  if (!el || reduced()) return Promise.resolve();
  el.style.overflow = 'hidden';
  return el.animate(
    [{ height: el.offsetHeight + 'px', opacity: 1, marginBottom: '0px' },
     { height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px', marginBottom: '-12px', borderWidth: '0px' }],
    { duration: 320, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
  ).finished.catch(() => {});
}

/** Burst of brand-coloured confetti from a point. */
export function confetti(x, y) {
  if (reduced()) return;
  const colors = ['#e5385f', '#ffc94a', '#7fd8b3', '#2a1620', '#ffffff', '#9ccfff'];
  for (let i = 0; i < 46; i++) {
    const p = document.createElement('i');
    p.className = 'confetto';
    p.style.cssText = `left:${x}px;top:${y}px;background:${colors[i % colors.length]};width:${6 + Math.random() * 6}px;height:${8 + Math.random() * 8}px;border-radius:${Math.random() < 0.3 ? '50%' : '2px'}`;
    document.body.appendChild(p);
    const a = Math.random() * Math.PI * 2, v = 120 + Math.random() * 260;
    const dx = Math.cos(a) * v, dy = Math.sin(a) * v - 200;
    const spin = Math.random() * 720 - 360;
    p.animate([
      { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
      { transform: `translate(${dx}px,${dy}px) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${dx * 1.15}px,${dy + 520}px) rotate(${spin}deg)`, opacity: 0 },
    ], { duration: 1200 + Math.random() * 800, easing: 'cubic-bezier(.2,.6,.4,1)' }).onfinish = () => p.remove();
  }
}

/** Phone follows the pointer with a subtle 3D tilt. */
export function tilt(stage, phone) {
  if (reduced() || !stage || !phone || !matchMedia('(hover: hover)').matches) return;
  stage.addEventListener('pointermove', (e) => {
    const r = stage.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    phone.style.setProperty('--ry', (x * 16).toFixed(2) + 'deg');
    phone.style.setProperty('--rx', (-y * 11).toFixed(2) + 'deg');
  });
  stage.addEventListener('pointerleave', () => { phone.style.setProperty('--ry', '0deg'); phone.style.setProperty('--rx', '0deg'); });
}

/** Wrap each word of an element in masks so it can slide up one by one. */
export function splitWords(el) {
  if (!el || reduced()) return;
  let w = 0;
  const walk = (node) => {
    [...node.childNodes].forEach((n) => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach((tok) => {
          if (!tok) return;
          if (/^\s+$/.test(tok)) { frag.append(tok); return; }
          const mask = document.createElement('span'); mask.className = 'wd';
          const inner = document.createElement('span'); inner.style.setProperty('--w', w++); inner.textContent = tok;
          mask.append(inner); frag.append(mask);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
    });
  };
  walk(el);
}

// Sticky nav gets a soft shadow once the page scrolls.
addEventListener('scroll', () => {
  const nav = document.querySelector('.nav');
  if (nav) nav.classList.toggle('scrolled', scrollY > 8);
}, { passive: true });
