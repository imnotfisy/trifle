import { api } from './api.js';
import { $, $$, esc, safeImg, debounce, toast } from './util.js';
import { flip, collapse, reduced } from './motion.js';
import { I } from './icons.js';

// Friends tab: search people, send/accept/decline requests, see friends and open their pages.
const F = { loaded: false, list: [], q: '', results: [], searching: false, seen: new Set(), onBadge: () => {} };

export const incomingCount = () => F.list.filter((f) => f.status === 'pending' && f.direction === 'in').length;
export function setBadgeHandler(fn) { F.onBadge = fn; }
export function resetFriends() { F.loaded = false; F.list = []; F.q = ''; F.results = []; F.seen = new Set(); }

const initial = (p) => esc((p.display_name || p.username || '?').trim().charAt(0).toUpperCase());
const avatar = (p) => { const a = safeImg(p.avatar_url); return a ? `<img src="${esc(a)}" alt="">` : `<span>${initial(p)}</span>`; };

function row(p, key, actions, i) {
  return `<div class="fr-row" data-id="${esc(key)}:${esc(p.id)}" style="--n:${Math.min(i, 10)}">
    <a class="fr-av" href="#/@${esc(p.username)}" aria-label="View ${esc(p.username)}’s page">${avatar(p)}</a>
    <a class="fr-meta" href="#/@${esc(p.username)}"><b>${esc(p.display_name || p.username)}</b><small>@${esc(p.username)}</small></a>
    <div class="fr-act">${actions}</div>
  </div>`;
}
const btn = (act, uid, label, cls = '') => `<button class="btn sm ${cls}" data-fr="${act}" data-uid="${esc(uid)}">${label}</button>`;

/** Static shell: the search box is rendered once so typing never loses focus. */
export function tabFriendsHTML() {
  return `<div class="friends" id="friends-root">
    <h2 class="tab-title">Friends</h2>
    <section class="card fr-search">
      <label class="fr-input">${I.search}<input id="fr-q" class="inp" placeholder="Search by username or name" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Search for people" value="${esc(F.q)}"></label>
      <div id="fr-results" aria-live="polite"></div>
    </section>
    <div id="fr-lists"><div class="skel"></div></div>
  </div>`;
}

export async function mountFriends() {
  paintResults();
  if (F.loaded) paintLists(true);
  await refresh({ enter: true, quiet: true });
}

function section(title, count, body, cls = '') {
  return `<section class="card fr-card ${cls}"><div class="card-h"><h3>${title} <span class="count">${count}</span></h3></div><div class="fr-list">${body}</div></section>`;
}

function listsHTML() {
  const incoming = F.list.filter((f) => f.status === 'pending' && f.direction === 'in');
  const outgoing = F.list.filter((f) => f.status === 'pending' && f.direction === 'out');
  const friends = F.list.filter((f) => f.status === 'accepted').sort((a, b) => (a.other.display_name || a.other.username).localeCompare(b.other.display_name || b.other.username));
  let h = '';
  if (incoming.length) h += section('Requests', incoming.length, incoming.map((f, i) => row(f.other, 'in', btn('accept', f.other.id, 'Accept', 'primary') + btn('decline', f.other.id, 'Decline', 'ghost'), i)).join(''), 'fr-incoming');
  h += section('Friends', friends.length, friends.length
    ? friends.map((f, i) => row(f.other, 'fr', `<a class="btn sm" href="#/@${esc(f.other.username)}">View</a><button class="ib red" data-fr="remove" data-uid="${esc(f.other.id)}" aria-label="Remove friend">${I.x}</button>`, i)).join('')
    : `<div class="empty fr-empty"><b>No friends yet</b>Search for a username above to send your first request.</div>`);
  if (outgoing.length) h += section('Sent requests', outgoing.length, outgoing.map((f, i) => row(f.other, 'out', btn('cancel', f.other.id, 'Cancel', 'ghost'), i)).join(''));
  return h;
}

function paintLists(enter = false) {
  const el = $('#fr-lists'); if (!el) return;
  el.innerHTML = listsHTML();
  if (enter && !reduced()) el.classList.add('enter'); else el.classList.remove('enter');
  F.onBadge(incomingCount());
}

function paintResults() {
  const el = $('#fr-results'); if (!el) return;
  if (F.q.trim().length < 2) { el.innerHTML = ''; return; }
  if (F.searching) { el.innerHTML = '<div class="fr-list"><div class="fr-row sk"><div class="fr-av"></div><div class="fr-meta"><b>&nbsp;</b><small>&nbsp;</small></div></div></div>'; return; }
  if (!F.results.length) { el.innerHTML = `<p class="hint fr-none">No one found for “${esc(F.q.trim())}”.</p>`; return; }
  const state = (id) => F.list.find((f) => f.other.id === id);
  el.innerHTML = `<div class="fr-list">${F.results.map((p, i) => {
    const s = state(p.id);
    let a = btn('add', p.id, `${I.plus} Add`, 'primary');
    if (s?.status === 'accepted') a = `<span class="pill live">Friends</span>`;
    else if (s?.direction === 'out') a = `<span class="pill">Requested</span>`;
    else if (s?.direction === 'in') a = btn('accept', p.id, 'Accept', 'primary');
    return row(p, 'res', a, i);
  }).join('')}</div>`;
}

const runSearch = debounce(async () => {
  const q = F.q;
  if (q.trim().length < 2) { F.searching = false; F.results = []; paintResults(); return; }
  F.searching = true; paintResults();
  try { const r = await api.searchProfiles(q); if (q === F.q) { F.results = r; F.searching = false; paintResults(); } }
  catch (e) { F.searching = false; F.results = []; paintResults(); toast(e.message, 'err'); }
}, 260);

/** Reload from the server; slides rows to their new places and toasts about new activity. */
export async function refresh({ enter = false, quiet = false } = {}) {
  let list;
  try { list = await api.listFriendships(); }
  catch (e) {
    const el = $('#fr-lists');
    if (el) el.innerHTML = `<div class="empty"><b>Couldn’t load friends</b>${esc(/friendships|schema cache|relation/i.test(e.message) ? 'The friends tables aren’t set up yet. Run supabase/friends.sql in your Supabase SQL editor.' : e.message)}</div>`;
    return;
  }
  const prev = F.list;
  if (F.loaded && !quiet) notifyChanges(prev, list);
  else if (F.loaded) notifyChanges(prev, list);
  F.list = list;
  const wasLoaded = F.loaded;
  F.loaded = true;
  const root = $('#friends-root');
  if (root && wasLoaded && !enter) flip(root, '.fr-row', () => { paintLists(false); paintResults(); });
  else { paintLists(enter); paintResults(); }
  F.onBadge(incomingCount());
}

// Tiny in-app heads-up when something changes on the server (a friend asked you, or accepted).
function notifyChanges(prev, next) {
  const had = new Map(prev.map((f) => [f.other.id, f]));
  next.forEach((f) => {
    const old = had.get(f.other.id);
    const name = f.other.display_name || '@' + f.other.username;
    if (!old && f.status === 'pending' && f.direction === 'in') toast(`${name} sent you a friend request`);
    if (old && old.status === 'pending' && old.direction === 'out' && f.status === 'accepted') toast(`${name} accepted your request \u{1F389}`);
  });
}

/* ---------- events ---------- */
document.addEventListener('input', (e) => {
  if (e.target.id !== 'fr-q') return;
  F.q = e.target.value; F.searching = F.q.trim().length >= 2; paintResults(); runSearch();
});

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-fr]');
  if (!el || el.disabled) return;
  const act = el.dataset.fr, uid = el.dataset.uid;
  if (act === 'remove' && !confirm('Remove this friend?')) return;
  el.disabled = true; el.classList.add('busy');
  try {
    if (act === 'add') { const r = await api.requestFriend(uid); toast(r === 'accepted' ? 'You’re now friends!' : 'Friend request sent'); }
    else if (act === 'accept') { await api.respondFriend(uid, true); toast('Friend added'); }
    else if (act === 'decline') await api.respondFriend(uid, false);
    else if (act === 'cancel' || act === 'remove') await api.removeFriend(uid);
    if (act !== 'add' && act !== 'accept') await collapse(el.closest('.fr-row'));
    await refresh({ quiet: true });
  } catch (err) { toast(err.message, 'err'); el.disabled = false; el.classList.remove('busy'); }
});
