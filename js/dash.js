import { api, isDemo } from './api.js';
import { $, $$, esc, normalizeUrl, safeImg, debounce, toast, contrastColor, resizeImage, fmt, openModal, closeModal, copyText, validUsername } from './util.js';
import { PRESETS, FONTS, PATTERNS, BTN_STYLES, RADII, AVATARS, ALIGNS, BANNER_HEIGHTS, resolveTheme, deepClone } from './themes.js';
import { profileHTML, bgFill, SOCIALS, socIcon, embedInfo, schedState } from './profile.js';
import { I, LOGO } from './icons.js';
import { openShare, profileUrl, qrInto, downloadQR } from './app.js';
import { pageIn, flip, collapse, countUp, confetti, reduced } from './motion.js';
import { tabFriendsHTML, mountFriends, refresh as refreshFriends, setBadgeHandler, resetFriends, incomingCount } from './friends.js';

const TABS = [
  { id: 'links', label: 'Links', icon: I.links },
  { id: 'appearance', label: 'Appearance', icon: I.palette },
  { id: 'friends', label: 'Friends', icon: I.users },
  { id: 'analytics', label: 'Analytics', icon: I.chart },
  { id: 'settings', label: 'Settings', icon: I.gear },
];
const EMOJI = ['🍓', '🛍️', '🎵', '🎬', '📚', '✨', '🎨', '💌', '🎮', '☕', '📷', '🔥', '💼', '🌐', '🎁', '📝', '🏆', '💬', '🎧', '📍', '🧁', '🍰', '🗓️', '💖'];

const S = { user: null, profile: null, links: [], tab: 'links', open: {}, addMenu: false, stats: null, range: 30, statsLoading: false, statsErr: '' };
export function resetDash() {
  S.profile = null; S.links = []; S.stats = null; S.open = {};
  unsub?.(); unsub = null; resetFriends();
}

/* ---------- cross-device sync ---------- */
let unsub = null;
const hasPending = () => inflight || Object.keys(pendP).length || Object.keys(pendL).length;
const editing = () => { const a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest('#tabpane'); };
const snap = () => JSON.stringify([S.profile, S.links], (k, v) => (k === 'updated_at' ? undefined : v));

function paintBadge(n = incomingCount()) {
  $$('#tabs a[href="#/edit/friends"]').forEach((a) => {
    let b = $('.badge', a);
    if (!n) { b?.remove(); return; }
    if (!b) { b = document.createElement('b'); b.className = 'badge'; a.appendChild(b); }
    b.textContent = n > 9 ? '9+' : n;
  });
  moveInd();
}

// Pull remote changes (another device, another tab) into the open dashboard without clobbering local edits.
const syncFriends = debounce(() => { if (S.profile) refreshFriends({ quiet: true }); }, 400);
const syncData = debounce(async () => {
  if (!S.profile) return;
  if (hasPending() || editing()) { syncAgain = true; return; }
  try {
    const before = snap();
    const [p, l] = await Promise.all([api.getMyProfile(), api.getMyLinks()]);
    if (hasPending() || editing()) { syncAgain = true; return; }
    p.theme = resolveTheme(p.theme); p.socials = Array.isArray(p.socials) ? p.socials : []; p.bio ||= ''; p.display_name ||= '';
    const prevP = S.profile, prevL = S.links;
    S.profile = p; S.links = l;
    if (snap() === before) return;
    if (p.username !== prevP.username) paintTop();
    if (S.tab === 'links' || S.tab === 'appearance' || S.tab === 'settings') { fadeNext = true; renderTab(); }
    else renderPreview();
    toast('Synced from another device');
  } catch { /* offline: the next event or reconnect will retry */ }
}, 600);
let syncAgain = false;
setInterval(() => { if (syncAgain && !hasPending() && !editing()) { syncAgain = false; syncData(); } }, 2000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.profile) { syncData(); syncFriends(); } });
window.addEventListener('online', () => { if (S.profile) { syncData(); syncFriends(); } });

const getLink = (id) => S.links.find((l) => l.id === id);
const shortUrl = () => profileUrl(S.profile.username).replace(/^https?:\/\//, '');
const hex6 = (c) => { c = (c || '#000000'); return /^#[0-9a-f]{6}$/i.test(c) ? c : /^#[0-9a-f]{3}$/i.test(c) ? '#' + c.slice(1).split('').map((x) => x + x).join('') : '#000000'; };
const toLocal = (iso) => { if (!iso) return ''; const d = new Date(iso), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
function setPath(o, path, v) { const ks = path.split('.'); let t = o; ks.slice(0, -1).forEach((k) => (t = t[k] ||= {})); t[ks.at(-1)] = v; }

/* ---------- saving ---------- */
let saveTimer, inflight = 0;
const pendP = {}, pendL = {};
function setSaving(s) {
  const el = $('#savestate'); if (!el) return;
  clearTimeout(saveTimer);
  el.className = 'savestate show' + (s === 'error' ? ' error' : '');
  el.innerHTML = s === 'saving' ? '<div class="spin" style="width:14px;height:14px;border-width:2px"></div> Saving…' : s === 'error' ? 'Couldn’t save' : `${I.check} Saved`;
  if (s === 'saved') saveTimer = setTimeout(() => el.classList.remove('show'), 1600);
}
const flushP = debounce(async () => {
  const patch = { ...pendP }; Object.keys(pendP).forEach((k) => delete pendP[k]);
  inflight++;
  try { await api.updateProfile(patch); setSaving('saved'); } catch (e) { setSaving('error'); toast(e.message, 'err'); } finally { inflight--; }
}, 700);
function saveProfile(patch) { Object.assign(S.profile, patch); Object.assign(pendP, patch); setSaving('saving'); flushP(); renderPreview(); }
const flushL = debounce(async () => {
  const ids = Object.keys(pendL);
  inflight++;
  try {
    for (const id of ids) { const patch = pendL[id]; delete pendL[id]; await api.updateLink(id, patch); }
    setSaving('saved');
  } catch (e) { setSaving('error'); toast(e.message, 'err'); } finally { inflight--; }
}, 700);
function saveLink(id, patch) {
  const l = getLink(id); if (!l) return;
  Object.assign(l, patch); pendL[id] = { ...pendL[id], ...patch };
  setSaving('saving'); flushL(); renderPreview();
}
window.addEventListener('beforeunload', (e) => { if (inflight || Object.keys(pendP).length || Object.keys(pendL).length) { e.preventDefault(); e.returnValue = ''; } });

async function persistOrder() {
  S.links.forEach((l, i) => (l.position = i));
  setSaving('saving');
  try { await api.reorderLinks(S.links.map((l) => l.id)); setSaving('saved'); } catch (e) { setSaving('error'); toast(e.message, 'err'); }
  renderPreview();
}

async function uploadFile(file, kind, max) {
  if (!file) return null;
  if (!file.type.startsWith('image/')) { toast('Please choose an image file', 'err'); return null; }
  setSaving('saving');
  try { const blob = await resizeImage(file, max); const url = await api.uploadMedia(blob, kind); setSaving('saved'); return url; }
  catch (e) { setSaving('error'); toast(e.message || 'Upload failed', 'err'); return null; }
}

/* ---------- entry ---------- */
export async function viewDash(user, tab) {
  S.user = user;
  const prevTab = S.tab;
  S.tab = TABS.some((t) => t.id === tab) ? tab : 'links';
  if (S.profile && S.profile.id !== user.id) resetDash();
  if (S.profile && $('#dash')) { paintTabs(); renderTab(S.tab !== prevTab); return; }
  const app = $('#app'); app.className = '';
  app.innerHTML = '<div class="splash"><div class="spin"></div></div>';
  try { S.profile = await api.getMyProfile(); S.links = await api.getMyLinks(); }
  catch (e) { app.innerHTML = `<div class="pf-nf"><h1>Couldn’t load your page</h1><p>${esc(e.message)}</p><button class="btn primary" onclick="location.reload()">Try again</button></div>`; return; }
  S.profile.theme = resolveTheme(S.profile.theme);
  S.profile.socials = Array.isArray(S.profile.socials) ? S.profile.socials : [];
  S.profile.bio ||= ''; S.profile.display_name ||= '';
  mountDash();
  if (!S.profile.onboarded) onboarding();
}

function mountDash() {
  document.title = 'Dashboard — Trifle';
  $('#app').innerHTML = `<div id="dash">
    ${isDemo ? `<div class="demo-strip"><b>Demo mode</b> — your changes stay in this browser. Add your Supabase keys in <code>js/config.js</code> to go live.</div>` : ''}
    <header class="topbar"><div class="topbar-in">
      <a class="brand" href="#/" aria-label="Trifle home">${LOGO}<span class="sr">Trifle</span></a>
      <nav class="tabs" id="tabs" aria-label="Dashboard sections"></nav>
      <span class="grow"></span>
      <span class="urlpill"><code id="urlpill"></code><button class="ib" data-action="copy-page" aria-label="Copy page link">${I.copy}</button></span>
      <a class="btn sm" id="view-page" target="_blank" rel="noopener">View ${I.external}</a>
      <button class="ib" data-action="sign-out" title="Sign out" aria-label="Sign out">${I.logout}</button>
    </div></header>
    <div class="dash-body">
      <main class="pane" id="tabpane"></main>
      <aside class="preview-col" id="preview-col"><button class="pv-close" data-action="toggle-preview" aria-label="Close preview">${I.x}</button><div class="sticky">
        <div class="phone"><div class="phone-screen" id="preview"></div></div>
        <span class="hint">Live preview</span>
      </div></aside>
    </div>
    <button class="btn primary fab" data-action="toggle-preview">${I.eye} Preview</button>
    <div class="savestate" id="savestate" role="status"></div>
    <input type="file" id="file-avatar" accept="image/*" hidden>
    <input type="file" id="file-thumb" accept="image/*" hidden>
    <input type="file" id="file-bg" accept="image/*" hidden>
    <input type="file" id="file-banner" accept="image/*" hidden>
  </div>`;
  pageIn();
  setBadgeHandler(paintBadge);
  paintTop(); paintTabs(); renderTab(true);
  startSync();
  document.fonts?.ready.then(moveInd);
}
function startSync() {
  unsub?.();
  unsub = api.subscribe?.((ev) => (ev?.table === 'friendships' ? syncFriends() : syncData())) || null;
  refreshFriends({ quiet: true });
}
function paintTop() {
  $('#urlpill').textContent = shortUrl();
  $('#view-page').href = profileUrl(S.profile.username);
}
function paintTabs() {
  const nav = $('#tabs');
  if (!nav.children.length) nav.innerHTML = '<i class="tab-ind" aria-hidden="true"></i>' + TABS.map((t) => `<a href="#/edit/${t.id}">${t.icon}<span>${t.label}</span></a>`).join('');
  $$('a', nav).forEach((a) => a.classList.toggle('on', a.getAttribute('href') === `#/edit/${S.tab}`));
  moveInd();
}
// A sliding pill that follows the active tab.
function moveInd() {
  const nav = $('#tabs'), a = nav && $('a.on', nav), ind = nav && $('.tab-ind', nav);
  if (!a || !ind) return;
  ind.style.width = a.offsetWidth + 'px';
  ind.style.transform = `translateX(${a.offsetLeft}px)`;
}
window.addEventListener('resize', moveInd);
function renderTab(enter = false) {
  const el = $('#tabpane'); if (!el) return;
  el.classList.remove('tab-in');
  el.innerHTML = { links: tabLinks, appearance: tabAppearance, friends: tabFriendsHTML, analytics: tabAnalytics, settings: tabSettings }[S.tab]();
  if (enter && !reduced()) {
    let n = 0;
    [...el.children].forEach((c) => {
      if (c.id === 'links-list') [...c.children].forEach((k) => k.style.setProperty('--n', Math.min(n++, 12)));
      else c.style.setProperty('--n', Math.min(n++, 12));
    });
    el.classList.add('tab-in');
  }
  $('.dash-body').classList.toggle('wide', S.tab === 'analytics');
  $('#dash').dataset.tab = S.tab;
  if (S.tab === 'analytics') loadStats();
  if (S.tab === 'friends') mountFriends();
  if (S.tab === 'settings') qrInto($('#qr-box'), profileUrl(S.profile.username));
  renderPreview();
}
let rp, fadeNext = false;
function renderPreview() {
  cancelAnimationFrame(rp);
  rp = requestAnimationFrame(() => {
    const el = $('#preview'); if (!el) return;
    const top = el.scrollTop, html = profileHTML(S.profile, S.links, { preview: true, badgeHref: '#' });
    if (fadeNext && el.firstElementChild && !reduced()) {
      // Big visual change (theme, background type, button style): crossfade instead of snapping.
      fadeNext = false;
      const layer = document.createElement('div');
      layer.className = 'fade-layer'; layer.innerHTML = html;
      el.appendChild(layer);
      requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add('in')));
      setTimeout(() => { if (layer.isConnected) { el.innerHTML = html; el.scrollTop = top; } }, 500);
      return;
    }
    fadeNext = false;
    el.innerHTML = html; el.scrollTop = top;
  });
}
function bump() { const p = $('.phone'); if (!p) return; p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); }

/* ---------- Links tab ---------- */
const avatarHTML = (p) => (safeImg(p.avatar_url) ? `<img src="${esc(safeImg(p.avatar_url))}" alt="Your photo">` : `<span class="avi">${esc((p.display_name || p.username || '?').charAt(0).toUpperCase())}</span>`);

function tabLinks() {
  const p = S.profile;
  const used = new Set(p.socials.map((s) => s.type));
  return `
  <section class="card pcard">
    <button class="av-edit" data-action="pick-avatar" aria-label="Change profile photo">${avatarHTML(p)}<span class="av-badge">${I.image}</span></button>
    <div class="pfields">
      <label class="lbl">Display name<input class="inp" data-p="display_name" maxlength="60" value="${esc(p.display_name)}" placeholder="Your name"></label>
      <label class="lbl">Bio<textarea class="inp" data-p="bio" maxlength="280" rows="2" placeholder="A line or two about you">${esc(p.bio)}</textarea></label>
    </div>
  </section>

  <section class="card">
    <div class="card-h"><h3>Social icons</h3>
      <select class="inp sm" data-change="add-social" aria-label="Add a social icon"><option value="">+ Add icon…</option>${SOCIALS.filter((s) => !used.has(s.id)).map((s) => `<option value="${s.id}">${s.label}</option>`).join('')}</select>
    </div>
    ${p.socials.length ? p.socials.map((s, i) => { const d = SOCIALS.find((x) => x.id === s.type); return `<div class="soc-edit"><span class="soc-ic">${socIcon(s.type)}</span><input class="inp" data-soc="${i}" value="${esc(s.value)}" placeholder="${esc(d?.ph || '')}" aria-label="${esc(d?.label || '')}"><button class="ib red" data-action="del-social" data-i="${i}" aria-label="Remove">${I.x}</button></div>`; }).join('') : `<p class="hint">Show icons for Instagram, TikTok, YouTube, email and more under your name.</p>`}
  </section>

  <div class="addrow">
    <button class="btn primary big" data-action="add-toggle">${I.plus} Add</button>
    ${S.addMenu ? `<div class="addmenu">
      <button data-action="add" data-type="link">${I.links}Link<small>Any website</small></button>
      <button data-action="add" data-type="header">${I.type}Header<small>Group your links</small></button>
      <button data-action="add" data-type="embed">${I.play}Embed<small>Video or music</small></button>
    </div>` : ''}
  </div>

  <div id="links-list">${S.links.length ? S.links.map(linkCard).join('') : `<div class="empty"><b>No links yet</b>Tap Add to create your first link.</div>`}</div>`;
}

function statusPill(l) {
  const s = schedState(l);
  return s ? `<span class="pill ${s}">${{ upcoming: 'Scheduled', ended: 'Ended', live: 'Live · scheduled' }[s]}</span>` : '';
}
function linkCard(l) {
  const open = S.open[l.id];
  const isH = l.type === 'header', isE = l.type === 'embed';
  return `<article class="lcard ${l.active ? '' : 'off'}" data-id="${esc(l.id)}">
    <div class="lc-handle" data-handle title="Drag to reorder">${I.grip}</div>
    <div class="lc-body">
      <div class="lc-top"><span class="lc-type">${isH ? 'Header' : isE ? 'Embed' : 'Link'}</span><span class="sp">${statusPill(l)}</span>
        <label class="switch" title="Show on your page"><input type="checkbox" data-f="active" ${l.active ? 'checked' : ''} aria-label="Show on page"><i></i></label></div>
      <input class="inp lc-title" data-f="title" maxlength="120" placeholder="${isH ? 'Header text' : 'Title'}" value="${esc(l.title)}" aria-label="Title">
      ${isH ? '' : `<input class="inp lc-url" data-f="url" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="${isE ? 'Paste a YouTube, Spotify, SoundCloud or Vimeo link' : 'https://your-link.com'}" value="${esc(l.url)}" aria-label="URL">`}
      <p class="hint warn" ${isE && l.url && !embedInfo(l.url) ? '' : 'hidden'}>Not a supported player link. It will show as a normal link.</p>
      <div class="lc-tools">
        ${isH ? '' : `<button class="tool ${open === 'icon' ? 'on' : ''}" data-action="panel" data-p="icon">${I.image}<span>${l.thumbnail || l.icon ? 'Icon ✓' : 'Icon'}</span></button>
        <button class="tool ${open === 'sched' ? 'on' : ''}" data-action="panel" data-p="sched">${I.calendar}<span>${l.starts_at || l.ends_at ? 'Scheduled' : 'Schedule'}</span></button>`}
        ${l.type === 'link' ? `<button class="tool ${l.highlight ? 'on' : ''}" data-action="hl" title="Make this link wiggle">${I.sparkle}<span>Highlight</span></button>
        <button class="tool ${l.featured ? 'on' : ''}" data-action="feat" title="Big thumbnail card">${I.image}<span>Featured</span></button>` : ''}
        <span class="grow"></span>
        ${isH ? '' : `<span class="lc-clicks" title="Total clicks">${I.chart}${fmt(l.clicks || 0)}</span>`}
        <button class="ib" data-action="up" aria-label="Move up">${I.up}</button><button class="ib" data-action="down" aria-label="Move down">${I.down}</button>
        <button class="ib red" data-action="del" aria-label="Delete">${I.trash}</button>
      </div>
      ${open === 'icon' ? iconPanel(l) : ''}${open === 'sched' ? schedPanel(l) : ''}
    </div></article>`;
}
function iconPanel(l) {
  return `<div class="lc-panel"><div class="emoji-grid">${EMOJI.map((e) => `<button data-action="set-icon" data-v="${e}" class="${l.icon === e && !l.thumbnail ? 'on' : ''}" aria-label="Use ${e}">${e}</button>`).join('')}</div>
    <div class="row-actions">${safeImg(l.thumbnail) ? `<img class="thumb-prev" src="${esc(safeImg(l.thumbnail))}" alt="">` : ''}
      <button class="btn sm" data-action="pick-thumb">${I.image} ${l.thumbnail ? 'Replace image' : 'Upload image'}</button>
      ${l.icon || l.thumbnail ? `<button class="btn sm ghost" data-action="clear-icon">Remove</button>` : ''}</div>
    <p class="hint">An uploaded image is used as the thumbnail, and as the banner on a Featured link.</p></div>`;
}
function schedPanel(l) {
  return `<div class="lc-panel"><div class="row2">
    <label class="lbl">Show from<input class="inp" type="datetime-local" data-f="starts_at" value="${toLocal(l.starts_at)}"></label>
    <label class="lbl">Hide after<input class="inp" type="datetime-local" data-f="ends_at" value="${toLocal(l.ends_at)}"></label></div>
    <div class="row-actions"><span class="hint" style="flex:1">Leave a field empty for no limit. Times use your local time zone.</span>${l.starts_at || l.ends_at ? `<button class="btn sm ghost" data-action="clear-sched">Clear</button>` : ''}</div></div>`;
}
function replaceCard(id) {
  const old = $(`.lcard[data-id="${CSS.escape(id)}"]`), l = getLink(id);
  if (old && l) old.outerHTML = linkCard(l);
}
async function addLink(type) {
  S.addMenu = false;
  try {
    const pos = S.links.reduce((m, l) => Math.max(m, l.position), -1) + 1;
    const l = await api.addLink({ type, title: '', url: '', position: pos });
    S.links.push(l); renderTab();
    const t = $(`.lcard[data-id="${CSS.escape(l.id)}"] .lc-title`);
    t?.closest('.lcard')?.classList.add('pop');
    t?.focus(); t?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } catch (e) { toast(e.message, 'err'); }
}

/* ---------- Appearance tab ---------- */
const cf = (label, path, val) => `<label class="cf"><input type="color" data-t="${path}" value="${hex6(val)}" aria-label="${label}"><span>${label}</span><code>${hex6(val)}</code></label>`;
const chips = (path, opts, cur, extra = '') => `<div class="chips">${opts.map((o) => `<button class="chip ${extra} ${cur === o ? 'on' : ''}" data-action="chip" data-t="${path}" data-v="${esc(o)}" ${extra === 'font' ? `style="font-family:'${o}'"` : ''}>${esc(o)}</button>`).join('')}</div>`;
const range = (label, path, v, min, max, step, unit = '') => `<label class="range"><span>${label}</span><input type="range" data-t="${path}" data-u="${unit}" min="${min}" max="${max}" step="${step}" value="${v}"><output>${v}${unit}</output></label>`;
const toggle = (path, on, title, sub) => `<label class="trow"><span>${title}<small>${sub}</small></span><span class="switch"><input type="checkbox" data-t="${path}" ${on ? 'checked' : ''}><i></i></span></label>`;
function presetTile(p, cur) {
  const th = p.theme, c = th.button.color, r = { pill: '99px', round: '6px', square: '2px' }[th.button.radius];
  const bar = { outline: `border:2px solid ${c}`, soft: `background:color-mix(in srgb,${c} 24%,transparent)`, glass: 'background:rgba(255,255,255,.3);border:1px solid rgba(255,255,255,.55)', hard: `background:${c};border:2px solid ${th.text};box-shadow:2px 2px 0 ${th.text}` }[th.button.style] || `background:${c}`;
  return `<button class="preset ${cur === p.id ? 'on' : ''}" data-action="preset" data-id="${p.id}"><div class="pt" style="background:${bgFill(th.bg)}"><i class="pt-dot" style="background:${c};border-radius:50%"></i><i class="pt-bar" style="${bar};border-radius:${r}"></i><i class="pt-bar" style="${bar};border-radius:${r};width:78%"></i></div><span>${p.name}</span></button>`;
}
function tabAppearance() {
  const t = S.profile.theme, bg = t.bg, b = t.button;
  return `
  <section class="card"><div class="card-h"><h3>Themes <small>start here, then tweak anything</small></h3></div>
    <div class="presets">${PRESETS.map((p) => presetTile(p, t.preset)).join('')}</div></section>

  <section class="card"><div class="card-h"><h3>Background</h3></div>
    <div class="fgroup">${chips('bg.type', ['solid', 'gradient', 'image'], bg.type)}
      ${bg.type === 'solid' ? `<div class="colors">${cf('Colour', 'bg.color', bg.color)}</div>` : ''}
      ${bg.type === 'gradient' ? `<div class="colors">${cf('From', 'bg.color', bg.color)}${cf('To', 'bg.color2', bg.color2)}</div>${range('Angle', 'bg.angle', bg.angle, 0, 360, 5, '°')}` : ''}
      ${bg.type === 'image' ? `<div class="row-actions"><button class="btn sm" data-action="pick-bg">${I.image} ${bg.image ? 'Replace photo' : 'Upload photo'}</button>${bg.image ? `<button class="btn sm ghost" data-action="clear-bg">Remove</button>` : ''}</div>
        <label class="lbl">…or paste an image URL<input class="inp" data-t="bg.image" placeholder="https://…" value="${esc(bg.image && bg.image.startsWith('data:') ? '' : bg.image)}"></label>
        ${range('Darken', 'bg.dim', bg.dim, 0, 0.8, 0.05)}${range('Blur', 'bg.blur', bg.blur, 0, 20, 1, 'px')}
        <div class="colors">${cf('Fallback colour', 'bg.color', bg.color)}</div>` : ''}
    </div>
    <div class="fgroup"><span class="lbl">Pattern overlay</span>${chips('bg.pattern', PATTERNS, bg.pattern)}</div></section>

  <section class="card"><div class="card-h"><h3>Banner <small>a cover photo across the top</small></h3></div>
    <div class="fgroup"><div class="row-actions"><button class="btn sm" data-action="pick-banner">${I.image} ${t.banner.image ? 'Replace banner' : 'Upload banner'}</button>${t.banner.image ? `<button class="btn sm ghost" data-action="clear-banner">Remove</button>` : ''}</div>
      <label class="lbl">…or paste an image URL<input class="inp" data-t="banner.image" placeholder="https://…" value="${esc(t.banner.image && t.banner.image.startsWith('data:') ? '' : t.banner.image)}"></label></div>
    ${t.banner.image ? `<div class="fgroup">${range('Height', 'banner.px', t.banner.px > 0 ? t.banner.px : ({ short: 120, medium: 170, tall: 240 }[t.banner.height] || 170), 60, 420, 5, 'px')}${range('Focus ←→', 'banner.x', t.banner.x, 0, 100, 1, '%')}${range('Focus ↑↓', 'banner.y', t.banner.y, 0, 100, 1, '%')}${range('Corners', 'banner.round', t.banner.round, 0, 60, 1, 'px')}${range('Photo overlap', 'banner.overlap', t.banner.overlap, 0, 100, 5, '%')}</div><div class="fgroup">${toggle('banner.fade', t.banner.fade, 'Fade into background', 'Softens the bottom edge of the banner')}</div>` : ''}</section>

  <section class="card"><div class="card-h"><h3>Layout <small>move and resize things</small></h3></div>
    <div class="fgroup"><span class="lbl">Profile alignment</span>${chips('layout.align', ALIGNS, t.layout.align)}</div>
    <div class="fgroup">${range('Photo size', 'layout.avatarSize', t.layout.avatarSize, 48, 200, 2, 'px')}${range('Name size', 'layout.nameSize', t.layout.nameSize, 16, 48, 1, 'px')}${range('Top space', 'layout.top', t.layout.top, 0, 160, 4, 'px')}</div>
    <div class="fgroup">${range('Page width', 'layout.width', t.layout.width, 360, 820, 10, 'px')}${range('Link height', 'layout.linkHeight', t.layout.linkHeight, 40, 110, 2, 'px')}${range('Link spacing', 'layout.gap', t.layout.gap, 4, 32, 1, 'px')}</div>
    <div class="reset-row"><button class="btn sm ghost" data-action="reset-layout">Reset layout</button></div></section>

  <section class="card"><div class="card-h"><h3>Buttons</h3></div>
    <div class="fgroup"><span class="lbl">Style</span>${chips('button.style', BTN_STYLES, b.style)}</div>
    <div class="fgroup"><span class="lbl">Corners</span>${chips('button.radius', RADII, b.radius)}</div>
    <div class="fgroup"><span class="lbl">Colours</span><div class="colors">${cf('Button', 'button.color', b.color)}${cf('Button text', 'button.text', b.text)}</div></div></section>

  <section class="card"><div class="card-h"><h3>Text & font</h3></div>
    <div class="fgroup"><div class="colors">${cf('Text colour', 'text', t.text)}</div></div>
    <div class="fgroup"><span class="lbl">Font</span>${chips('font', FONTS, t.font, 'font')}</div></section>

  <section class="card"><div class="card-h"><h3>Profile & extras</h3></div>
    <div class="fgroup"><span class="lbl">Photo shape</span>${chips('avatar', AVATARS, t.avatar)}</div>
    <div class="fgroup">${toggle('anim', t.anim, 'Entrance animation', 'Links fade up when your page opens')}
      ${toggle('hideBadge', t.hideBadge, 'Hide “Made with Trifle”', 'Totally up to you — it’s free either way')}</div></section>`;
}

/* ---------- Analytics tab ---------- */
const CH = { W: 640, H: 230, L: 40, R: 6, T: 14, B: 26 };
const COL = { views: '#b99aa9', clicks: '#e5385f' };
function tabAnalytics() {
  return `<div class="card-h" style="margin:0"><h2 style="font-family:var(--display);font-size:30px;letter-spacing:-.02em">Analytics</h2>
    <div class="seg" role="group" aria-label="Date range">${[7, 30, 90].map((n) => `<button data-action="range" data-n="${n}" class="${S.range === n ? 'on' : ''}">${n} days</button>`).join('')}</div></div>
    <div id="stats-body"><div class="skel"></div></div>`;
}
async function loadStats() {
  S.statsLoading = true; S.statsErr = ''; paintStats();
  const range = S.range;
  try { const st = await api.getStats(range); if (range === S.range) S.stats = st; }
  catch (e) { S.statsErr = e.message; }
  S.statsLoading = false; paintStats();
}
const niceMax = (v) => { const p = 10 ** Math.floor(Math.log10(v)); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
const fmtDay = (d) => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
function chartSVG(d) {
  const { W, H, L, R, T, B } = CH, iw = W - L - R, ih = H - T - B;
  const max = niceMax(Math.max(1, ...d.map((x) => x.views))), bw = iw / d.length, y = (v) => T + ih - (v / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f));
  const gap = Math.min(2, bw * 0.25), w1 = Math.max(1, bw - gap), w2 = Math.max(1, w1 * 0.5);
  const every = Math.ceil(d.length / 6);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Views and clicks per day">`;
  s += `<g class="grid">${ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`).join('')}</g><g class="axis">${ticks.map((v) => `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join('')}`;
  d.forEach((x, i) => { if (i % every === 0 || i === d.length - 1) s += `<text x="${L + i * bw + bw / 2}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === d.length - 1 ? 'end' : 'middle'}">${fmtDay(x.day)}</text>`; });
  s += '</g><rect id="hv" class="hv" x="0" y="' + T + '" width="' + bw + '" height="' + ih + '" rx="3"/>';
  d.forEach((x, i) => {
    const x0 = L + i * bw + gap / 2;
    if (x.views) s += `<rect class="bar" style="--i:${i}" x="${x0}" y="${y(x.views)}" width="${w1}" height="${T + ih - y(x.views)}" rx="${Math.min(3, w1 / 2)}" fill="${COL.views}"/>`;
    if (x.clicks) s += `<rect class="bar" style="--i:${i}" x="${x0 + (w1 - w2) / 2}" y="${y(x.clicks)}" width="${w2}" height="${T + ih - y(x.clicks)}" rx="${Math.min(3, w2 / 2)}" fill="${COL.clicks}"/>`;
  });
  return s + '</svg>';
}
function paintStats() {
  const el = $('#stats-body'); if (!el || S.tab !== 'analytics') return;
  if (S.statsErr) { el.innerHTML = `<div class="empty"><b>Couldn’t load analytics</b>${esc(S.statsErr)}</div>`; return; }
  if (!S.stats) { el.innerHTML = '<div class="skel"></div>'; return; }
  const st = S.stats, d = st.daily;
  const tv = d.reduce((a, x) => a + x.views, 0), tc = d.reduce((a, x) => a + x.clicks, 0), ctr = tv ? ((tc / tv) * 100).toFixed(1) : '0.0';
  const maxL = Math.max(1, ...st.links.map((l) => l.clicks)), maxR = Math.max(1, ...st.referrers.map((r) => r.n));
  el.innerHTML = `${st.sample ? `<p class="hint" style="margin:10px 0">Sample numbers for the demo. In a live Trifle these are your real visitors.</p>` : '<div style="height:12px"></div>'}
    <div class="tiles"><div class="tile" style="--n:0"><small>Views</small><b data-to="${tv}">${fmt(tv)}</b></div><div class="tile" style="--n:1"><small>Clicks</small><b data-to="${tc}">${fmt(tc)}</b></div><div class="tile" style="--n:2"><small>Click rate</small><b data-to="${ctr}" data-kind="pct">${ctr}%</b></div></div>
    <section class="card" style="margin-top:16px"><div class="legend"><span><i style="background:${COL.views}"></i>Views</span><span><i style="background:${COL.clicks}"></i>Clicks</span></div>
      <div class="chart">${chartSVG(d)}<div class="tip" hidden></div></div>
      <details style="margin-top:10px"><summary class="hint" style="cursor:pointer">View as table</summary><div style="max-height:220px;overflow:auto"><table class="compare" style="width:100%;font-size:13px;box-shadow:none;border:0"><thead><tr><th>Day</th><th>Views</th><th>Clicks</th></tr></thead><tbody>${[...d].reverse().map((x) => `<tr><td>${fmtDay(x.day)}</td><td>${x.views}</td><td>${x.clicks}</td></tr>`).join('')}</tbody></table></div></details></section>
    <div class="cols2" style="margin-top:16px">
      <section class="card"><div class="card-h"><h3>Top links</h3></div><div class="barlist">${st.links.filter((l) => l.clicks > 0).slice(0, 6).map((l, k) => `<div class="bl" style="--i:${k}"><div class="l"><span>${esc(l.title || 'Untitled')}</span><span>${fmt(l.clicks)}</span></div><div class="b"><i style="width:${(l.clicks / maxL) * 100}%"></i></div></div>`).join('') || '<p class="hint">No clicks in this period yet.</p>'}</div></section>
      <section class="card"><div class="card-h"><h3>Where visitors came from</h3></div><div class="barlist">${st.referrers.map((r, k) => `<div class="bl" style="--i:${k}"><div class="l"><span>${esc(r.ref)}</span><span>${fmt(r.n)}</span></div><div class="b"><i style="width:${(r.n / maxR) * 100}%"></i></div></div>`).join('') || '<p class="hint">No views in this period yet.</p>'}</div></section>
    </div>`;
  $$('[data-to]', el).forEach((b) => countUp(b, b.dataset.to, { fmt: b.dataset.kind === 'pct' ? (n) => n.toFixed(1) + '%' : (n) => fmt(Math.round(n)) }));
  wireChart();
}
function wireChart() {
  const c = $('.chart'); if (!c) return;
  const svg = $('svg', c), tip = $('.tip', c), hv = $('#hv', svg), d = S.stats.daily, { W, L, R, T } = CH, bw = (W - L - R) / d.length;
  const move = (e) => {
    const r = svg.getBoundingClientRect(), k = r.width / W, i = Math.floor(((e.clientX - r.left) / k - L) / bw);
    if (i < 0 || i >= d.length) return out();
    hv.setAttribute('x', L + i * bw); hv.style.opacity = 1;
    tip.hidden = false; tip.innerHTML = `<b>${fmtDay(d[i].day)}</b>Views ${d[i].views}<br>Clicks ${d[i].clicks}`;
    tip.style.left = Math.min(Math.max((L + i * bw + bw / 2) * k, 60), r.width - 60) + 'px'; tip.style.top = Math.max(T * k, (T + 10) * k) + 'px';
  };
  const out = () => { hv.style.opacity = 0; tip.hidden = true; };
  svg.addEventListener('mousemove', move); svg.addEventListener('mouseleave', out);
}

/* ---------- Settings tab ---------- */
function tabSettings() {
  const p = S.profile, url = profileUrl(p.username);
  const host = url.replace(/^https?:\/\//, '').replace(/@[^@]*$/, '@');
  return `
  <section class="card"><div class="card-h"><h3>Your page</h3></div>
    <div class="unrow"><input class="inp" readonly value="${esc(url)}" onclick="this.select()" aria-label="Page link"><button class="ib" data-action="copy-page" aria-label="Copy">${I.copy}</button></div>
    <div class="row-actions" style="margin-top:12px"><a class="btn sm" href="${esc(url)}" target="_blank" rel="noopener">View page ${I.external}</a><button class="btn sm" data-action="share-page">${I.share} Share</button></div></section>

  <section class="card"><div class="card-h"><h3>Username</h3></div>
    <label class="lbl">Your page address<div class="unrow"><span>${esc(host)}</span><input class="inp" id="un" maxlength="30" value="${esc(p.username)}" spellcheck="false" autocapitalize="off"></div></label>
    <p class="hint" id="un-hint" style="margin-top:6px">3–30 characters: lowercase letters, numbers, _ and .</p>
    <div class="row-actions" style="margin-top:10px"><button class="btn sm dark" id="un-save" data-action="save-username" disabled>Save username</button></div></section>

  <section class="card"><div class="card-h"><h3>Search & sharing</h3></div>
    <div class="pfields"><label class="lbl">Page title<input class="inp" data-p="seo_title" maxlength="70" value="${esc(p.seo_title || '')}" placeholder="${esc(p.display_name || '@' + p.username)} — Trifle"></label>
    <label class="lbl">Description<textarea class="inp" data-p="seo_description" maxlength="200" rows="2" placeholder="Shown in browser tabs and search results">${esc(p.seo_description || '')}</textarea></label></div></section>

  <section class="card"><div class="card-h"><h3>QR code</h3><button class="btn sm" data-action="dl-page-qr">Download PNG</button></div>
    <div class="qr-wrap" id="qr-box"><div class="spin"></div></div></section>

  <section class="card"><div class="card-h"><h3>Account</h3></div>
    <p class="hint" style="margin-bottom:12px">Signed in as <b>${esc(S.user.email || S.user.name || 'demo')}</b></p>
    <div class="row-actions"><button class="btn sm" data-action="sign-out">${I.logout} Sign out</button>
    ${isDemo ? `<button class="btn sm" data-action="reset-demo">Reset demo data</button>` : ''}
    <button class="btn sm danger" data-action="delete-account">Delete account</button></div></section>`;
}

/* ---------- Onboarding ---------- */
function onboarding() {
  const claim = (sessionStorage.getItem('trifle_claim') || S.profile.username || '').toLowerCase();
  const host = profileUrl('x').replace(/^https?:\/\//, '').replace(/x$/, '');
  const m = openModal(`<h2>Claim your page</h2><p class="sub">Pick the name people will use to find you. You can change it later.</p>
    <label class="lbl">Username<div class="unrow"><span>${esc(host)}</span><input id="ob-un" class="inp" value="${esc(claim)}" maxlength="30" spellcheck="false" autocapitalize="off"></div></label>
    <p class="hint" id="ob-hint" style="margin-top:6px"></p>
    <label class="lbl" style="margin-top:12px">Display name<input id="ob-name" class="inp" maxlength="60" value="${esc(S.profile.display_name)}"></label>
    <div class="row"><button class="btn primary" id="ob-go" disabled>Create my page</button></div>`);
  const un = $('#ob-un', m), hint = $('#ob-hint', m), go = $('#ob-go', m);
  const check = debounce(async () => {
    const v = un.value.trim().toLowerCase();
    if (!validUsername(v)) { hint.className = 'hint bad'; hint.textContent = 'Use 3–30 letters, numbers, _ or . (some names are reserved).'; go.disabled = true; return; }
    hint.className = 'hint'; hint.textContent = 'Checking…';
    try { const ok = await api.checkUsername(v); if (v !== un.value.trim().toLowerCase()) return; hint.className = 'hint ' + (ok ? 'ok' : 'bad'); hint.textContent = ok ? `${v} is available` : `${v} is taken`; go.disabled = !ok; }
    catch { hint.textContent = ''; go.disabled = false; }
  }, 300);
  un.addEventListener('input', check); check();
  go.addEventListener('click', async () => {
    go.disabled = true;
    try {
      const p = await api.updateProfile({ username: un.value.trim().toLowerCase(), display_name: $('#ob-name', m).value.trim(), onboarded: true });
      Object.assign(S.profile, p, { theme: S.profile.theme, socials: S.profile.socials });
      const r = go.getBoundingClientRect(); confetti(r.left + r.width / 2, r.top + r.height / 2);
      sessionStorage.removeItem('trifle_claim'); closeModal(); paintTop(); renderTab(); toast('Your page is live — add some links!');
    } catch (e) { go.disabled = false; toast(e.message, 'err'); }
  });
}

/* ---------- events ---------- */
let thumbTarget = null;
const A = {
  'add-toggle'() { S.addMenu = !S.addMenu; renderTab(); },
  add(el) { addLink(el.dataset.type); },
  panel(el, card) { const id = card.dataset.id; S.open[id] = S.open[id] === el.dataset.p ? null : el.dataset.p; replaceCard(id); },
  hl(el, card) { const l = getLink(card.dataset.id); saveLink(l.id, { highlight: !l.highlight }); el.classList.toggle('on'); },
  feat(el, card) {
    const l = getLink(card.dataset.id);
    if (!l.featured && !l.thumbnail) { toast('Add an image first (Icon → Upload image)', 'err'); S.open[l.id] = 'icon'; replaceCard(l.id); return; }
    saveLink(l.id, { featured: !l.featured }); el.classList.toggle('on');
  },
  up(el, card) { move(card.dataset.id, -1); },
  down(el, card) { move(card.dataset.id, 1); },
  async del(el, card) {
    const l = getLink(card.dataset.id);
    if (!confirm(`Delete "${l.title || l.url || 'this item'}"?`)) return;
    try {
      await api.deleteLink(l.id);
      S.links = S.links.filter((x) => x.id !== l.id);
      await collapse(card);
      renderTab();
    } catch (e) { toast(e.message, 'err'); }
  },
  'set-icon'(el, card) { saveLink(card.dataset.id, { icon: el.dataset.v, thumbnail: null }); replaceCard(card.dataset.id); },
  'clear-icon'(el, card) { saveLink(card.dataset.id, { icon: null, thumbnail: null, featured: false }); replaceCard(card.dataset.id); },
  'pick-thumb'(el, card) { thumbTarget = card.dataset.id; $('#file-thumb').click(); },
  'clear-sched'(el, card) { saveLink(card.dataset.id, { starts_at: null, ends_at: null }); replaceCard(card.dataset.id); },
  'pick-avatar'() { $('#file-avatar').click(); },
  'pick-bg'() { $('#file-bg').click(); },
  'reset-layout'() { const t = S.profile.theme; t.layout = deepClone(resolveTheme({}).layout); const bn = t.banner; Object.assign(bn, { px: 0, x: 50, y: 50, round: 26, fade: false, overlap: 50 }); saveProfile({ theme: t }); renderTab(); },
  'pick-banner'() { $('#file-banner').click(); },
  'clear-banner'() { S.profile.theme.banner.image = ''; saveProfile({ theme: S.profile.theme }); renderTab(); },
  'clear-bg'() { S.profile.theme.bg.image = ''; saveProfile({ theme: S.profile.theme }); renderTab(); },
  'add-social'() {},
  'del-social'(el) { S.profile.socials.splice(+el.dataset.i, 1); saveProfile({ socials: S.profile.socials }); renderTab(); },
  preset(el) {
    const p = PRESETS.find((x) => x.id === el.dataset.id), keep = S.profile.theme.hideBadge, banner = S.profile.theme.banner, layout = S.profile.theme.layout;
    S.profile.theme = { ...deepClone(p.theme), hideBadge: keep, banner, layout };
    fadeNext = true; bump();
    saveProfile({ theme: S.profile.theme }); renderTab();
  },
  chip(el) {
    const t = S.profile.theme; setPath(t, el.dataset.t, el.dataset.v); if (!/^(layout|banner)./.test(el.dataset.t)) t.preset = '';
    fadeNext = true;
    saveProfile({ theme: t }); renderTab();
  },
  range(el) { S.range = +el.dataset.n; S.stats = null; renderTab(); },
  'copy-page'() { copyText(profileUrl(S.profile.username)); },
  'share-page'() { openShare(profileUrl(S.profile.username), '@' + S.profile.username); },
  'dl-page-qr'() { downloadQR(profileUrl(S.profile.username), S.profile.username); },
  async 'save-username'(el) {
    const v = $('#un').value.trim().toLowerCase(); el.disabled = true;
    try { const p = await api.updateProfile({ username: v }); S.profile.username = p.username; paintTop(); toast('Username updated'); renderTab(); }
    catch (e) { el.disabled = false; toast(e.message, 'err'); }
  },
  async 'delete-account'() {
    if (!confirm('Delete your Trifle account, page and all links? This cannot be undone.')) return;
    try { await api.deleteAccount(); resetDash(); location.hash = '#/'; toast('Account deleted'); } catch (e) { toast(e.message, 'err'); }
  },
  'reset-demo'() { if (confirm('Reset all demo data?')) { api.reset(); location.reload(); } },
  'toggle-preview'() { $('#preview-col').classList.toggle('open'); },
};
function move(id, dir) {
  const i = S.links.findIndex((l) => l.id === id), j = i + dir;
  if (j < 0 || j >= S.links.length) return;
  flip($('#tabpane'), '.lcard', () => { [S.links[i], S.links[j]] = [S.links[j], S.links[i]]; renderTab(); });
  persistOrder();
  $(`.lcard[data-id="${CSS.escape(id)}"] [data-action="${dir < 0 ? 'up' : 'down'}"]`)?.focus();
}

document.addEventListener('click', (e) => {
  if (e.target.id === 'preview-col') return $('#preview-col').classList.remove('open');
  if (e.target.closest('#preview a')) { e.preventDefault(); return; }
  const el = e.target.closest('[data-action]');
  const fn = el && A[el.dataset.action];
  if (fn) fn(el, el.closest('.lcard'), e);
});

// Show/hide the banner height options once a banner URL has been entered.
document.addEventListener('change', (e) => { if (e.target.dataset?.t === 'banner.image') renderTab(); });

function onTheme(el) {
  const t = S.profile.theme, path = el.dataset.t;
  const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value;
  setPath(t, path, v); if (!/^(layout|banner)./.test(path)) t.preset = '';
  if (path === 'button.color') { const tc = contrastColor(v); t.button.text = tc; const o = $('[data-t="button.text"]'); if (o) { o.value = tc; o.closest('.cf').querySelector('code').textContent = tc; } }
  if (el.type === 'color') el.closest('.cf').querySelector('code').textContent = v;
  if (el.type === 'range') el.nextElementSibling.textContent = v + (el.dataset.u || '');
  $$('.preset.on').forEach((x) => x.classList.remove('on'));
  saveProfile({ theme: t });
}

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.f) {
    const card = el.closest('.lcard'), id = card.dataset.id, f = el.dataset.f;
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (f === 'url') v = normalizeUrl(v);
    if (f === 'starts_at' || f === 'ends_at') { const d = v ? new Date(v) : null; v = d && !isNaN(d) ? d.toISOString() : null; }
    saveLink(id, { [f]: v });
    if (f === 'active') card.classList.toggle('off', !v);
    if (f === 'url') { const h = card.querySelector('.hint.warn'); const l = getLink(id); if (h) h.hidden = !(l.type === 'embed' && v && !embedInfo(v)); }
    if (f === 'starts_at' || f === 'ends_at') { const sp = card.querySelector('.lc-top .sp'); if (sp) sp.innerHTML = statusPill(getLink(id)); }
  } else if (el.dataset.p) saveProfile({ [el.dataset.p]: el.value });
  else if (el.dataset.t) onTheme(el);
  else if (el.dataset.soc !== undefined) { S.profile.socials[+el.dataset.soc].value = el.value; saveProfile({ socials: S.profile.socials }); }
  else if (el.id === 'un') checkUsernameField(el);
});

const checkUsernameField = debounce(async (el) => {
  const v = el.value.trim().toLowerCase(), hint = $('#un-hint'), btn = $('#un-save');
  if (!hint) return;
  if (v === S.profile.username) { hint.className = 'hint'; hint.textContent = 'This is your current username.'; btn.disabled = true; return; }
  if (!validUsername(v)) { hint.className = 'hint bad'; hint.textContent = 'Use 3–30 lowercase letters, numbers, _ or . (some names are reserved).'; btn.disabled = true; return; }
  try { const ok = await api.checkUsername(v); hint.className = 'hint ' + (ok ? 'ok' : 'bad'); hint.textContent = ok ? `${v} is available` : `${v} is taken`; btn.disabled = !ok; } catch { btn.disabled = false; }
}, 300);

document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.dataset.change === 'add-social' && el.value) {
    S.profile.socials.push({ type: el.value, value: '' }); saveProfile({ socials: S.profile.socials }); renderTab();
    $$('[data-soc]').at(-1)?.focus();
  } else if (el.dataset.f === 'url') {
    const l = getLink(el.closest('.lcard').dataset.id);
    if (el.value.trim() && !l.url) toast('Only http(s), mailto and tel links are allowed', 'err');
    el.value = l.url;
  } else if (el.id === 'file-avatar') {
    const url = await uploadFile(el.files[0], 'avatar', 512); el.value = '';
    if (url) { saveProfile({ avatar_url: url }); renderTab(); }
  } else if (el.id === 'file-thumb') {
    const url = await uploadFile(el.files[0], 'thumb', 640); el.value = '';
    if (url && thumbTarget && getLink(thumbTarget)) { saveLink(thumbTarget, { thumbnail: url, icon: null }); replaceCard(thumbTarget); }
  } else if (el.id === 'file-banner') {
    const url = await uploadFile(el.files[0], 'bg', 1600); el.value = '';
    if (url) { const t = S.profile.theme; t.banner.image = url; saveProfile({ theme: t }); renderTab(); }
  } else if (el.id === 'file-bg') {
    const url = await uploadFile(el.files[0], 'bg', 1600); el.value = '';
    if (url) { const t = S.profile.theme; t.bg.image = url; t.bg.type = 'image'; t.preset = ''; saveProfile({ theme: t }); renderTab(); }
  }
});

/* ---------- drag to reorder ---------- */
let dragEl = null;
document.addEventListener('mousedown', (e) => { const h = e.target.closest('[data-handle]'); if (h) h.closest('.lcard').draggable = true; });
document.addEventListener('dragstart', (e) => {
  const c = e.target.closest?.('.lcard'); if (!c || !c.draggable) return;
  dragEl = c; c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.dataset.id);
});
document.addEventListener('dragover', (e) => {
  if (!dragEl) return;
  const list = $('#links-list'); if (!list || !list.contains(e.target)) return;
  e.preventDefault();
  // offsetTop ignores in-flight transforms, so the slide animation can't make this flicker.
  const y = e.clientY - list.getBoundingClientRect().top;
  const after = [...list.querySelectorAll('.lcard:not(.dragging)')].find((x) => y < x.offsetTop + x.offsetHeight / 2);
  if (dragEl.nextElementSibling !== (after || null)) flip(list, '.lcard', () => list.insertBefore(dragEl, after || null));
});
document.addEventListener('dragend', () => {
  if (!dragEl) return;
  dragEl.classList.remove('dragging'); dragEl.draggable = false;
  const ids = $$('#links-list .lcard').map((c) => c.dataset.id);
  dragEl = null;
  if (ids.join() !== S.links.map((l) => l.id).join()) { S.links = ids.map(getLink); persistOrder(); }
});
