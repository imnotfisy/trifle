export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Returns a safe http(s)/mailto/tel URL, or '' if the input can't be made safe. */
export function normalizeUrl(u) {
  u = (u || '').trim();
  if (!u) return '';
  if (/^(https?:\/\/|mailto:|tel:)/i.test(u)) return u;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u)) return 'mailto:' + u;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return ''; // javascript:, data:, etc.
  return 'https://' + u;
}

/** Only allow real image URLs (or base64 images from demo mode) in <img src>. */
export function safeImg(u) {
  u = (u || '').trim();
  return /^(https?:\/\/|data:image\/(png|jpeg|webp|gif);base64,)/i.test(u) ? u : '';
}

export const cssColor = (v, fb = '#000000') => (/^#[0-9a-f]{3,8}$/i.test(v || '') ? v : fb);
export const clamp = (n, a, b, fb = a) => (Number.isFinite(+n) ? Math.min(b, Math.max(a, +n)) : fb);

export function debounce(fn, ms = 300) {
  let t;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.cancel = () => clearTimeout(t);
  return d;
}

export function contrastColor(hex) {
  const h = (hex || '#000').replace('#', '');
  const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#1b1b1b' : '#ffffff';
}

export const fmt = (n) => (n >= 10000 ? Math.round(n / 1000) + 'k' : n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n || 0));

export function toast(msg, kind = 'ok') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 250); }, 3200);
}

let escHandler;
export function openModal(html, { cls = '' } = {}) {
  closeModal();
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-back"><div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div></div>`;
  const back = root.firstElementChild;
  back.addEventListener('mousedown', (e) => { if (e.target === back) closeModal(); });
  escHandler = (e) => { if (e.key === 'Escape') closeModal(); };
  document.addEventListener('keydown', escHandler);
  return back.firstElementChild;
}
export function closeModal() {
  $('#modal-root').innerHTML = '';
  if (escHandler) document.removeEventListener('keydown', escHandler);
}

export async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Copied to clipboard'); }
  catch { toast('Copy failed — select and copy manually', 'err'); }
}

/** Downscale an image file to at most `max` px and return a compressed Blob. */
export async function resizeImage(file, max = 512, quality = 0.86) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not process image'))), 'image/webp', quality));
}

export const RESERVED = ['admin', 'api', 'app', 'login', 'signup', 'signin', 'edit', 'dashboard', 'settings', 'trifle', 'about', 'terms', 'privacy', 'help', 'support', 'www', 'static', 'assets', 'u', 'me', 'root', 'null', 'undefined', 'home', 'index', 'auth', 'billing', 'blog', 'contact'];
export const validUsername = (u) => /^[a-z0-9_.]{3,30}$/.test(u) && !RESERVED.includes(u);
