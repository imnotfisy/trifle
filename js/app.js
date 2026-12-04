import { CONFIG } from './config.js';
import { api, isDemo } from './api.js';
import { $, $$, esc, toast, openModal, closeModal, copyText, validUsername } from './util.js';
import { PRESETS } from './themes.js';
import { profileHTML } from './profile.js';
import { I, LOGO } from './icons.js';
import { viewDash, resetDash } from './dash.js';
import { pageIn, reveal, tilt, splitWords, reduced } from './motion.js';
import { isNative, LIVE_URL, AUTH_REDIRECT, initNative, hideSplash, exitApp, haptic } from './native.js';

// Sign-in started inside the Android app finishes in the system browser, on the live site. That page has a ?code= but
// never started the login itself (no PKCE verifier), so hand the code back to the app through its deep link.
const handBack = !isNative && /Android/i.test(navigator.userAgent) && new URLSearchParams(location.search).has('code')
  && !sessionStorage.getItem('trifle_web_login');
if (handBack) {
  const url = AUTH_REDIRECT + location.search;
  const show = () => { const app = document.getElementById('app'); if (app) app.innerHTML = '<div class="pf-nf"><h1>Signed in ✓</h1><p>Opening the Trifle app…</p><a class="btn primary" href="' + url.replace(/"/g, '&quot;') + '">Open Trifle app</a></div>'; };
  show(); document.addEventListener('DOMContentLoaded', show); setTimeout(show, 300);
  setTimeout(() => { location.href = url; }, 150);
}

let user = null;
let heroTimer = null;

/* ---------- helpers ---------- */
export const siteBase = () => CONFIG.PUBLIC_URL || (isNative ? LIVE_URL : location.origin + location.pathname);
export const profileUrl = (username) => `${siteBase()}#/@${username}`;
const siteHost = () => { try { return new URL(siteBase()).host; } catch { return location.host; } };

function mount(html, { page = '' } = {}) {
  clearInterval(heroTimer);
  const app = $('#app');
  app.className = page;
  app.innerHTML = html;
  window.scrollTo(0, 0);
  pageIn(app);
}
const splash = () => mount('<div class="splash"><div class="spin"></div></div>');

function setMeta(title, desc) {
  document.title = title;
  let m = document.querySelector('meta[name=description]');
  if (m && desc) m.setAttribute('content', desc);
}

/* ---------- QR + share ---------- */
let qrLib;
async function makeQR(text) {
  if (!qrLib) qrLib = (await import('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm')).default;
  const qr = qrLib(0, 'M');
  qr.addData(text);
  qr.make();
  return qr;
}
export function qrSvg(qr) {
  const n = qr.getModuleCount(), m = 2;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + m * 2} ${n + m * 2}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#2a1620"/></svg>`;
}
export async function downloadQR(url, name) {
  const qr = await makeQR(url);
  const n = qr.getModuleCount(), m = 3, s = 12;
  const c = document.createElement('canvas');
  c.width = c.height = (n + m * 2) * s;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#2a1620';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) g.fillRect((k + m) * s, (r + m) * s, s, s);
  c.toBlob((b) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = `trifle-${name}-qr.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
}
export async function qrInto(el, url) {
  try { el.innerHTML = qrSvg(await makeQR(url)); }
  catch { el.innerHTML = '<p class="hint warn">QR codes need an internet connection to generate.</p>'; }
}

export function openShare(url, name) {
  const m = openModal(`
    <h2>Share ${esc(name)}</h2>
    <p class="sub">Scan the code or copy the link.</p>
    <div class="qr-wrap" id="qr-slot"><div class="spin"></div></div>
    <div class="unrow" style="margin-top:14px"><input class="inp" readonly value="${esc(url)}" aria-label="Page link" onclick="this.select()"><button class="ib" data-action="copy-url" aria-label="Copy link">${I.copy}</button></div>
    <div class="row">
      <button class="btn sm" data-action="dl-qr">Download QR</button>
      ${navigator.share ? `<button class="btn sm" data-action="native-share">Share…</button>` : ''}
      <button class="btn sm dark" data-action="close-modal">Done</button>
    </div>`);
  qrInto($('#qr-slot', m), url);
  m.dataset.url = url; m.dataset.name = name;
}

/* ---------- global actions (shared across views) ---------- */
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  const m = el.closest('.modal');
  if (a === 'close-modal') closeModal();
  else if (a === 'copy-url') copyText(m.dataset.url);
  else if (a === 'dl-qr') downloadQR(m.dataset.url, m.dataset.name);
  else if (a === 'native-share') navigator.share({ title: 'Trifle', url: m.dataset.url }).catch(() => {});
  else if (a === 'share') { const pf = el.closest('.pf-page')?.dataset; if (pf) openShare(profileUrl(pf.username), '@' + pf.username); }
  else if (a === 'back') { if (history.length > 1) history.back(); else location.hash = user ? '#/edit/friends' : '#/'; }
  else if (a === 'google') login(el);
  else if (a === 'demo-login') { await api.signInDemo(); location.hash = '#/edit'; }
  else if (a === 'sign-out') { await api.signOut(); resetDash(); location.hash = '#/'; toast('Signed out'); }
  else if (a === 'hero-theme') setHeroTheme(+el.dataset.i, true);
  else if (a === 'scroll') { e.preventDefault(); document.getElementById(el.dataset.to)?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); }
});

async function login(btn) {
  try { btn.disabled = true; await api.signInGoogle(); if (isDemo) location.hash = '#/edit'; if (isNative) btn.disabled = false; }
  catch (err) { btn.disabled = false; toast(err.message, 'err'); }
}

/* ---------- routing ---------- */
function parseRoute() {
  const q = new URLSearchParams(location.search);
  if (q.get('u')) return { name: 'profile', u: q.get('u').toLowerCase() };
  const h = location.hash.replace(/^#\/?/, '');
  if (h.startsWith('@')) return { name: 'profile', u: decodeURIComponent(h.slice(1)).toLowerCase() };
  const [seg, sub] = h.split('/');
  if (seg === 'login' || seg === 'edit') return { name: seg, sub };
  return { name: 'home' };
}

async function route() {
  const r = parseRoute();
  closeModal();
  if (r.name !== 'edit' && r.name !== 'profile') document.body.classList.remove('is-dash');
  if (r.name === 'profile') return viewProfile(r.u);
  if (r.name === 'login') return user ? (location.hash = '#/edit') : viewLogin();
  if (r.name === 'edit') return user ? viewDash(user, r.sub) : (location.hash = '#/login');
  // The app has no marketing page: go straight to sign-in or the dashboard.
  if (isNative) return (location.hash = user ? '#/edit' : '#/login');
  viewHome();
}

/* ---------- landing ---------- */
const SAMPLE = {
  profile: {
    username: 'mira', display_name: 'Mira Okafor', bio: 'Illustrator & zine maker \u{1F353} commissions open',
    socials: [{ type: 'instagram', value: 'mira' }, { type: 'tiktok', value: 'mira' }, { type: 'email', value: 'hi@example.com' }],
  },
  links: [
    { id: 's1', type: 'link', title: 'Shop the print drop', url: 'https://example.com', icon: '\u{1F353}', highlight: true },
    { id: 's2', type: 'link', title: 'Commission sheet', url: 'https://example.com', icon: '✨' },
    { id: 's3', type: 'header', title: 'Latest' },
    { id: 's4', type: 'link', title: 'Layers: the zine, out now', url: 'https://example.com', icon: '\u{1F4DA}' },
    { id: 's5', type: 'link', title: 'Studio playlist', url: 'https://example.com', icon: '\u{1F3A7}' },
    { id: 's6', type: 'link', title: 'Newsletter', url: 'https://example.com', icon: '\u{1F48C}' },
  ],
};
let heroI = 0;
function setHeroTheme(i, manual) {
  heroI = i % PRESETS.length;
  const screen = $('#hero-screen');
  if (!screen) return;
  // Crossfade: stack the new theme over the old one, then drop the old layer.
  const layer = document.createElement('div');
  layer.className = 'hero-layer';
  layer.innerHTML = profileHTML({ ...SAMPLE.profile, theme: PRESETS[heroI].theme }, SAMPLE.links, { preview: true });
  const old = [...screen.children];
  if (!old.length || reduced()) layer.classList.add('in');
  screen.appendChild(layer);
  if (old.length) {
    requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add('in')));
    setTimeout(() => old.forEach((o) => o.remove()), 800);
  }
  $$('#hero-dots button').forEach((b, k) => b.classList.toggle('on', k === heroI));
  $('#hero-name').textContent = PRESETS[heroI].name + ' theme';
  if (manual) { clearInterval(heroTimer); heroTimer = null; }
}

function viewHome() {
  setMeta('Trifle — the free link-in-bio with everything unlocked', 'Trifle is a free link-in-bio page. Custom themes, fonts, analytics, scheduling and embeds are all included.');
  const features = [
    [I.palette, 'Themes, colours, patterns', '12 starter themes, then change every colour, gradient, pattern or background photo.'],
    [I.type, 'Fonts & button styles', 'Ten fonts, five button styles and three corner shapes. Make it unmistakably yours.'],
    [I.chart, 'Real analytics', 'Views, clicks, click-through rate, top links and where your visitors come from.'],
    [I.clock, 'Link scheduling', 'Set a start and end time. Launch a drop at midnight without lifting a finger.'],
    [I.play, 'Embeds', 'Drop in a YouTube, Spotify, SoundCloud or Vimeo player right on your page.'],
    [I.sparkle, 'Highlights & featured links', 'Wiggle a link to catch eyes, or feature it with a big thumbnail.'],
    [I.qr, 'QR code', 'Download a print-ready QR code for stickers, menus and merch.'],
    [I.eye, 'Your page, your call', 'Hide the Trifle badge if you want. It’s one toggle, not a paid plan.'],
  ];
  const rows = [
    ['Custom colours, fonts & backgrounds', 'Everything', 'Limited or paid'],
    ['Analytics', 'Included', 'Basic or paid'],
    ['Link scheduling', 'Included', 'Usually paid'],
    ['Hide the platform badge', 'One toggle', 'Usually paid'],
    ['Embedded video & music players', 'Included', 'Varies'],
    ['QR code', 'Included', 'Varies'],
    ['Number of links', 'Unlimited', 'Varies'],
  ];
  mount(`
  <nav class="nav"><div class="nav-in">
    <a class="brand" href="#/">${LOGO}Trifle</a><span class="grow"></span>
    <a class="link hide-sm" href="#/" data-action="scroll" data-to="features">Features</a>
    ${user ? `<a class="btn sm primary" href="#/edit">Open dashboard</a>` : `<a class="link" href="#/login">Sign in</a><a class="btn sm primary" href="#/login">Get started — free</a>`}
  </div></nav>

  <section class="hero">
    <div>
      <span class="eyebrow"><b>New</b> Every feature, zero paywalls</span>
      <h1>All your links.<br>One page.<br><em>No paywall.</em></h1>
      <p class="lead">Trifle is the link-in-bio page where themes, fonts, analytics, scheduling and embeds are all free. There’s no premium tier and no upgrade button.</p>
      <form class="claim" id="claim" autocomplete="off">
        <span>${esc(siteHost())}/@</span>
        <input id="claim-name" placeholder="yourname" maxlength="30" aria-label="Choose your username" spellcheck="false" autocapitalize="off">
        <button class="btn primary" type="submit">Claim my page</button>
      </form>
      <div class="fine"><span>${I.check} Free to use</span><span>${I.check} Sign in with Google</span><span>${I.check} Ready in a minute</span></div>
    </div>
    <div class="stage">
      <div class="float"><div class="phone" id="hero-phone"><div class="phone-screen" id="hero-screen"></div></div></div>
      <div class="dots" id="hero-dots" role="group" aria-label="Try a theme">${PRESETS.map((p, i) => `<button data-action="hero-theme" data-i="${i}" title="${p.name}" aria-label="${p.name} theme" style="background:${p.theme.bg.type === 'gradient' ? `linear-gradient(135deg,${p.theme.bg.color},${p.theme.bg.color2})` : p.theme.bg.color}"></button>`).join('')}</div>
      <div class="cap" id="hero-name"></div>
    </div>
  </section>

  <section class="sect" id="features">
    <h2>The paid features, without the paywall.</h2>
    <p class="sub">Everything you’d expect from a link-in-bio, plus the customisation most services keep behind a subscription.</p>
    <div class="grid">${features.map(([ic, h, p]) => `<div class="fcard"><div class="fi">${ic}</div><h3>${h}</h3><p>${p}</p></div>`).join('')}</div>
  </section>

  <section class="sect">
    <h2>What’s free here is often a paid upgrade elsewhere.</h2>
    <div class="compare"><table>
      <thead><tr><th>Feature</th><th>Trifle</th><th>Most link-in-bio tools</th></tr></thead>
      <tbody>${rows.map(([a, b, c]) => `<tr><td>${a}</td><td>${I.check} ${b}</td><td>${c}</td></tr>`).join('')}</tbody>
    </table></div>
  </section>

  <section class="cta"><div class="cta-in">
    <h2>Make your page in a minute.</h2>
    <p>Sign in with Google, add your links, pick a theme. That’s it.</p>
    <a class="btn lg" href="#/login">Create my Trifle</a>
  </div></section>
  <footer class="foot"><span style="display:flex;align-items:center;gap:8px">${LOGO}Trifle · link-in-bio, layered with everything.</span><span>${isDemo ? 'Demo mode — no server connected' : ''}</span></footer>`);

  setHeroTheme(0);
  heroTimer = setInterval(() => setHeroTheme(heroI + 1), 3400);

  // ---- motion layer ----
  $('#app').insertAdjacentHTML('afterbegin', '<div class="blobs" aria-hidden="true"><i></i><i></i><i></i></div>');
  const words = ['Themes', 'Fonts', 'Analytics', 'Scheduling', 'Embeds', 'QR codes', 'Highlights', 'No paywall'];
  const strip = words.map((w) => `<span>${w}</span>`).join('');
  $('#features').insertAdjacentHTML('beforebegin', `<div class="marquee" aria-hidden="true"><div class="marquee-track">${strip}${strip}${strip}${strip}</div></div>`);
  splitWords($('.hero h1'));
  $$('.sect > h2, .sect > .sub, .cta-in, .foot').forEach((e) => e.setAttribute('data-reveal', ''));
  $$('.fcard').forEach((e, i) => { e.setAttribute('data-reveal', ''); e.style.setProperty('--d', (i % 4) * 90 + 'ms'); });
  $$('.compare tbody tr').forEach((e, i) => { e.setAttribute('data-reveal', ''); e.style.setProperty('--d', i * 70 + 'ms'); });
  reveal();
  tilt($('.stage'), $('#hero-phone'));
  $('.stage').addEventListener('pointerenter', () => clearInterval(heroTimer));
  $('.stage').addEventListener('pointerleave', () => { clearInterval(heroTimer); heroTimer = setInterval(() => setHeroTheme(heroI + 1), 3400); });
  $('#claim').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#claim-name').value.trim().toLowerCase().replace(/^@/, '');
    if (name && !validUsername(name)) return toast('Usernames are 3–30 characters: letters, numbers, _ and .', 'err');
    if (name) sessionStorage.setItem('trifle_claim', name);
    location.hash = user ? '#/edit' : '#/login';
  });
}

/* ---------- login ---------- */
const GOOGLE = `<svg viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.800 2.400 30.300 0 24 0 14.600 0 6.500 5.400 2.600 13.200l7.900 6.100C12.400 13.600 17.700 9.500 24 9.500z"/><path fill="#4285F4" d="M46.500 24.500c0-1.600-.1-3.100-.4-4.500H24v9h12.700c-.6 3-2.200 5.500-4.700 7.200l7.600 5.900c4.400-4.100 6.900-10.100 6.900-17.600z"/><path fill="#FBBC05" d="M10.500 28.700A14.500 14.500 0 0 1 9.500 24c0-1.600.3-3.200.8-4.700l-7.900-6.100A24 24 0 0 0 0 24c0 3.900.9 7.500 2.600 10.800l7.900-6.100z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.600-5.900c-2.100 1.400-4.900 2.300-8.300 2.300-6.300 0-11.600-4.100-13.500-9.800l-7.900 6.100C6.500 42.600 14.600 48 24 48z"/></svg>`;

function viewLogin() {
  setMeta('Sign in — Trifle');
  mount(`<div class="auth"><div class="auth-card">
    <a class="brand" href="#/">${LOGO}Trifle</a>
    <h1>Welcome in.</h1>
    <p>Create your page or pick up where you left off. No passwords to remember.</p>
    <button class="btn gbtn" data-action="google">${GOOGLE} Continue with Google</button>
    ${isDemo ? `<div class="or">or</div><button class="btn dark" data-action="demo-login">Try the demo account</button>
    <p class="fine">Demo mode: nothing leaves this browser. Connect Supabase (see SETUP.md) to turn on real Google login.</p>` : `<p class="fine">By continuing you agree to be kind. We only use your Google name, email and photo to set up your page.</p>`}
    <a class="back" href="#/">← Back</a>
  </div></div>`);
}

/* ---------- public profile ---------- */
async function viewProfile(username) {
  splash();
  let res;
  try { res = await api.getProfile(username); }
  catch (e) {
    return mount(`<div class="pf-nf"><h1>Couldn’t load this page</h1><p>${esc(e.message)}</p><a class="btn primary" href="#/">Go to Trifle</a></div>`);
  }
  if (!res) {
    setMeta('Not found — Trifle');
    return mount(`<div class="pf-nf">${LOGO}<h1>@${esc(username)} isn’t taken yet.</h1><p>This Trifle page doesn’t exist. Want it to be yours?</p><a class="btn primary" href="#/login" id="claim-it">Claim @${esc(username)}</a></div>`);
  }
  const { profile, links } = res;
  setMeta(profile.seo_title || `${profile.display_name || '@' + profile.username} — Trifle`, profile.seo_description || profile.bio || '');
  mount(`<div class="pf-page" data-username="${esc(profile.username)}">${isNative ? `<button class="back-btn" data-action="back" aria-label="Back">${I.back}</button>` : ''}${profileHTML(profile, links)}</div>`, { page: 'pf-root' });

  // views: not for the owner, once per tab session
  const key = 'trifle_v_' + profile.id;
  if (!(user && user.id === profile.id) && !sessionStorage.getItem(key)) { sessionStorage.setItem(key, '1'); api.trackView(profile.id); }
  $('.pf-links')?.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-id]');
    if (a && !(user && user.id === profile.id)) api.trackClick(a.dataset.id);
  });
  $('#claim-it')?.addEventListener('click', () => sessionStorage.setItem('trifle_claim', username));
}

/* ---------- boot ---------- */
async function boot() {
  if (handBack) return;
  try {
    user = await api.init();
  } catch (e) {
    console.error(e);
    $('#app').innerHTML = `<div class="pf-nf"><h1>Can’t reach the server</h1><p>${esc(e.message)}. Check your connection and the Supabase settings in js/config.js.</p><button class="btn primary" onclick="location.reload()">Try again</button></div>`;
    return;
  }
  const q = new URLSearchParams(location.search);
  if (q.get('error_description')) toast(q.get('error_description'), 'err');
  if (q.get('code') || q.get('error')) {
    history.replaceState(null, '', location.pathname + (q.get('code') && user ? '#/edit' : '#/login'));
  }
  api.onAuth((u) => {
    const prev = user; user = u;
    if (u && !prev && ['login', 'home'].includes(parseRoute().name)) location.hash = '#/edit';
    if (!u && parseRoute().name === 'edit') location.hash = '#/login';
  });
  window.addEventListener('hashchange', route);
  initNative({
    onAuthUrl: async (url) => { try { await api.handleAuthUrl(url); haptic('success'); } catch (e) { toast(e.message, 'err'); } },
    onBack() {
      if ($('.modal')) return closeModal();
      if ($('#preview-col.open')) return $('#preview-col').classList.remove('open');
      const r = parseRoute();
      if (r.name === 'edit' && r.sub && r.sub !== 'links') location.hash = '#/edit/links';
      else if (r.name === 'profile' && history.length > 1) history.back();
      else if (r.name === 'profile') location.hash = user ? '#/edit/friends' : '#/login';
      else exitApp();
    },
    onResume: () => window.dispatchEvent(new Event('online')),
  });
  await route();
  hideSplash();
}
boot();
