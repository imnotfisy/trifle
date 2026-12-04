import { CONFIG } from './config.js';
import { validUsername } from './util.js';
import { isNative, Browser, AUTH_REDIRECT, LIVE_URL } from './native.js';

export const isDemo = !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY;

const listeners = new Set();
const emit = (u) => listeners.forEach((f) => f(u));
const refHost = () => { try { return document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : ''; } catch { return ''; } };

const LINK_FIELDS = ['type', 'title', 'url', 'icon', 'thumbnail', 'position', 'active', 'starts_at', 'ends_at', 'highlight', 'featured'];
const PROFILE_FIELDS = ['username', 'display_name', 'bio', 'avatar_url', 'theme', 'socials', 'seo_title', 'seo_description', 'onboarded'];
const pick = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => keys.includes(k)));

/* ===================================================================
   Supabase backend
   =================================================================== */
let sb;
let current = null;
const mapUser = (u) => u && ({ id: u.id, email: u.email, name: u.user_metadata?.full_name || u.user_metadata?.name || '', avatar: u.user_metadata?.avatar_url || '' });

function friendly(e) {
  if (e.code === '23505') return 'That username is already taken.';
  if (e.code === '23514') return 'That value isn’t allowed (check the username format or link URL).';
  return e.message || 'Something went wrong';
}
const fail = (error) => { if (error) throw new Error(friendly(error)); };

const supa = {
  async init() {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
      auth: { flowType: 'pkce', detectSessionInUrl: !isNative, persistSession: true, autoRefreshToken: true },
    });
    const { data } = await sb.auth.getSession();
    current = mapUser(data.session?.user);
    sb.auth.onAuthStateChange((_e, s) => {
      const u = mapUser(s?.user);
      if ((u?.id || null) !== (current?.id || null)) { current = u; emit(u); }
    });
    return current;
  },
  user: () => current,
  async signInGoogle() {
    if (isNative) {
      // Google refuses embedded WebViews, so sign in through the system browser and come back via a deep link.
      const { data, error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: LIVE_URL, skipBrowserRedirect: true } });
      fail(error);
      await Browser.open({ url: data.url });
      return;
    }
    sessionStorage.setItem('trifle_web_login', '1'); // lets the page tell a website login from one started in the Android app
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
    fail(error);
  },
  /** Finish a native sign-in: the deep link carries the PKCE code. */
  async handleAuthUrl(url) {
    try { await Browser.close(); } catch { /* already closed */ }
    const u = new URL(url.replace(AUTH_REDIRECT, 'https://auth.invalid/cb'));
    const err = u.searchParams.get('error_description') || (u.hash.match(/error_description=([^&]+)/) || [])[1];
    if (err) throw new Error(decodeURIComponent(err.replace(/\+/g, ' ')));
    const code = u.searchParams.get('code');
    if (!code) return;
    const { error } = await sb.auth.exchangeCodeForSession(code);
    fail(error);
  },
  async signOut() { await sb.auth.signOut(); current = null; emit(null); },

  async getMyProfile() {
    let { data, error } = await sb.from('profiles').select('*').eq('id', current.id).maybeSingle();
    fail(error);
    if (!data) { const r = await sb.rpc('ensure_profile'); fail(r.error); data = r.data; }
    return data;
  },
  async getMyLinks() {
    const { data, error } = await sb.from('links').select('*').eq('user_id', current.id).order('position');
    fail(error);
    return data || [];
  },
  async getProfile(username) {
    const { data: p, error } = await sb.from('profiles').select('*').eq('username', username).maybeSingle();
    fail(error);
    if (!p) return null;
    const { data: links, error: e2 } = await sb.from('links').select('*').eq('user_id', p.id).eq('active', true).order('position');
    fail(e2);
    return { profile: p, links: links || [] };
  },
  async updateProfile(patch) {
    const { data, error } = await sb.from('profiles').update(pick(patch, PROFILE_FIELDS)).eq('id', current.id).select().single();
    fail(error);
    return data;
  },
  async checkUsername(name) {
    if (!validUsername(name)) return false;
    const { data, error } = await sb.rpc('username_available', { p_name: name });
    fail(error);
    return !!data;
  },
  async addLink(l) {
    const { data, error } = await sb.from('links').insert({ ...pick(l, LINK_FIELDS), user_id: current.id }).select().single();
    fail(error);
    return data;
  },
  async updateLink(id, patch) {
    const { error } = await sb.from('links').update(pick(patch, LINK_FIELDS)).eq('id', id).eq('user_id', current.id);
    fail(error);
  },
  async deleteLink(id) {
    const { error } = await sb.from('links').delete().eq('id', id).eq('user_id', current.id);
    fail(error);
  },
  async reorderLinks(ids) {
    const { error } = await sb.rpc('reorder_links', { p_ids: ids });
    fail(error);
  },
  async uploadMedia(blob, kind) {
    const ext = ({ 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif' })[blob.type] || 'webp';
    const path = `${current.id}/${kind}-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from('media').upload(path, blob, { contentType: blob.type || 'image/webp', cacheControl: '31536000' });
    fail(error);
    return sb.storage.from('media').getPublicUrl(path).data.publicUrl;
  },
  trackView(profileId) { sb.rpc('track_view', { p_profile: profileId, p_ref: refHost() }).then(() => {}, () => {}); },
  trackClick(linkId) { sb.rpc('track_click', { p_link: linkId, p_ref: refHost() }).then(() => {}, () => {}); },
  async getStats(days) {
    const { data, error } = await sb.rpc('get_stats', { p_days: days });
    fail(error);
    return data;
  },
  async deleteAccount() {
    const { error } = await sb.rpc('delete_account');
    fail(error);
    await sb.auth.signOut();
    current = null; emit(null);
  },

  /* ---- friends ---- */
  async listFriendships() {
    const sel = 'id,requester_id,addressee_id,status,created_at,requester:profiles!friendships_requester_id_fkey(id,username,display_name,avatar_url),addressee:profiles!friendships_addressee_id_fkey(id,username,display_name,avatar_url)';
    const { data, error } = await sb.from('friendships').select(sel).order('created_at', { ascending: false });
    fail(error);
    return (data || []).map(mapFriendship(current.id)).filter((f) => f.other);
  },
  async searchProfiles(q) {
    const s = String(q || '').trim().toLowerCase().replace(/^@/, '').replace(/[%_\\,()*"']/g, '');
    if (s.length < 2) return [];
    const { data, error } = await sb.from('profiles').select('id,username,display_name,avatar_url')
      .or(`username.ilike.${s}%,display_name.ilike.%${s}%`).neq('id', current.id).limit(12);
    fail(error);
    return data || [];
  },
  async requestFriend(userId) { const { data, error } = await sb.rpc('request_friend', { p_target: userId }); fail(error); return data; },
  async respondFriend(userId, accept) { const { error } = await sb.rpc('respond_friend', { p_other: userId, p_accept: !!accept }); fail(error); },
  async removeFriend(userId) { const { error } = await sb.rpc('remove_friend', { p_other: userId }); fail(error); },

  /* ---- realtime: hear about changes from other devices and friends ---- */
  subscribe(onChange) {
    const uid = current.id;
    const ch = sb.channel('trifle-sync-' + uid)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, (p) => onChange({ table: 'friendships', type: p.eventType }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'links', filter: `user_id=eq.${uid}` }, (p) => onChange({ table: 'links', type: p.eventType }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `id=eq.${uid}` }, (p) => onChange({ table: 'profiles', type: p.eventType }))
      .subscribe();
    return () => { sb.removeChannel(ch); };
  },
};

/** Shape a friendships row as { id, status, direction: 'in'|'out'|..., other: profile }. */
const mapFriendship = (me) => (r) => {
  const mine = r.requester_id === me;
  return { id: r.id, status: r.status, direction: mine ? 'out' : 'in', created_at: r.created_at, other: mine ? r.addressee : r.requester };
};

/* ===================================================================
   Demo backend (localStorage) — same interface, no server needed
   =================================================================== */
const KEY = 'trifle_demo_v3';
let db = null;
let dcur = null;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* quota */ } };
const dayKey = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const rid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id' + Math.random().toString(36).slice(2) + Date.now());
const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

function rng(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function seedDb() {
  const now = Date.now();
  const iso = (d) => new Date(now + d * 864e5).toISOString();
  const mk = (user_id, i, o) => ({ id: rid(), user_id, type: 'link', title: '', url: '', icon: null, thumbnail: null, position: i, active: true, starts_at: null, ends_at: null, highlight: false, featured: false, clicks: 0, created_at: iso(-30), ...o });
  const demoLinks = [
    mk('demo-user', 0, { title: 'Shop the print drop', url: 'https://example.com/shop', icon: '🍓', highlight: true, clicks: 812 }),
    mk('demo-user', 1, { title: 'Commission sheet', url: 'https://example.com/commissions', icon: '✨', clicks: 436 }),
    mk('demo-user', 2, { type: 'embed', title: 'Studio playlist', url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M', clicks: 190 }),
    mk('demo-user', 3, { type: 'header', title: 'Elsewhere' }),
    mk('demo-user', 4, { title: 'Layers: the zine', url: 'https://example.com/zine', icon: '📚', starts_at: iso(-3), ends_at: iso(20), clicks: 254 }),
    mk('demo-user', 5, { title: 'Newsletter', url: 'https://example.com/news', icon: '💌', clicks: 121 }),
  ];
  const r = rng(7);
  const daily = {};
  for (let i = 89; i >= 0; i--) {
    const d = new Date(now - i * 864e5);
    const wd = d.getDay();
    const base = 34 + (90 - i) * 0.55 + (wd === 0 || wd === 6 ? -8 : 6);
    const v = Math.max(4, Math.round(base * (0.6 + r() * 0.8)));
    daily[dayKey(d)] = [v, Math.round(v * (0.18 + r() * 0.16))];
  }
  const sample = (id, username, display_name, bio, theme, links) => ({
    profile: { id, username, display_name, bio, avatar_url: null, theme, socials: [], seo_title: null, seo_description: null, onboarded: true, views: 0, created_at: iso(-60) },
    links: links.map((l, i) => mk(id, i, l)),
  });
  return {
    session: null,
    profiles: {
      'demo-user': {
        id: 'demo-user', username: 'demo', display_name: 'Mira Okafor', bio: 'Illustrator & zine maker \u{1F353} Commissions open this month',
        avatar_url: null, socials: [{ type: 'instagram', value: 'mira' }, { type: 'tiktok', value: 'mira' }, { type: 'email', value: 'hi@example.com' }],
        theme: { preset: 'custard' }, seo_title: null, seo_description: null, onboarded: true, views: 4210, created_at: iso(-90),
      },
    },
    links: demoLinks,
    stats: { 'demo-user': { daily } },
    extra: [
      sample('u-kairo', 'kairo', 'Kairo', 'Beats, mixes, late-night sets', { preset: 'midnight', bg: { type: 'solid', color: '#0f1020', pattern: 'dots' }, text: '#f3f0ff', button: { style: 'fill', radius: 'round', color: '#8b7bff', text: '#ffffff' }, font: 'Space Grotesk' }, [{ title: 'New EP out now', url: 'https://example.com/ep', icon: '🎧' }, { title: 'Tour dates', url: 'https://example.com/tour', icon: '📍' }]),
      sample('u-sol', 'sol.draws', 'Sol', 'Comics, sketches and snacks', { preset: 'candy' }, [{ title: 'Read the comic', url: 'https://example.com/comic', icon: '📚' }]),
      sample('u-juno', 'juno', 'Juno Park', 'Plants, pots and the occasional recipe', { preset: 'mint' }, [{ title: 'Plant care guides', url: 'https://example.com/plants', icon: '🌿' }]),
      sample('u-rae', 'raeofsun', 'Rae', 'Streaming most evenings', { preset: 'sunset' }, [{ title: 'Watch live', url: 'https://example.com/live', icon: '🎮' }]),
    ],
    // Demo friends: sol is already a friend, kairo has sent you a request, you've asked juno.
    friendships: [
      { id: rid(), requester_id: 'demo-user', addressee_id: 'u-sol', status: 'accepted', created_at: iso(-12) },
      { id: rid(), requester_id: 'u-kairo', addressee_id: 'demo-user', status: 'pending', created_at: iso(-1) },
      { id: rid(), requester_id: 'demo-user', addressee_id: 'u-juno', status: 'pending', created_at: iso(-2) },
    ],
  };
}

function loadDb() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.profiles) return d; } catch { /* fresh */ }
  return null;
}
const allProfiles = () => [...Object.values(db.profiles), ...db.extra.map((e) => e.profile)];
const delay = (ms = 60) => new Promise((r) => setTimeout(r, ms));

const demo = {
  async init() {
    db = loadDb() || seedDb();
    save();
    dcur = db.session;
    return dcur;
  },
  user: () => dcur,
  async signInGoogle() { return demo.signInDemo(); },
  async handleAuthUrl() {},
  async signInDemo() {
    dcur = { id: 'demo-user', email: 'demo@trifle.local', name: 'Mira Okafor', avatar: '' };
    db.session = dcur; save(); emit(dcur);
  },
  async signOut() { dcur = null; db.session = null; save(); emit(null); },
  async getMyProfile() { await delay(); return db.profiles[dcur.id]; },
  async getMyLinks() { return db.links.filter((l) => l.user_id === dcur.id).sort((a, b) => a.position - b.position); },
  async getProfile(username) {
    await delay();
    const p = allProfiles().find((x) => x.username === username);
    if (!p) return null;
    const own = db.links.filter((l) => l.user_id === p.id);
    const extra = db.extra.find((e) => e.profile.id === p.id)?.links || [];
    return { profile: p, links: [...own, ...extra].filter((l) => l.active).sort((a, b) => a.position - b.position) };
  },
  async updateProfile(patch) {
    const p = db.profiles[dcur.id];
    if (patch.username && patch.username !== p.username) {
      if (!(await demo.checkUsername(patch.username))) throw new Error('That username is already taken.');
    }
    Object.assign(p, pick(patch, PROFILE_FIELDS)); save();
    return p;
  },
  async checkUsername(name) {
    if (!validUsername(name)) return false;
    return !allProfiles().some((p) => p.username === name && p.id !== dcur?.id);
  },
  async addLink(l) {
    const row = { id: rid(), user_id: dcur.id, type: 'link', title: '', url: '', icon: null, thumbnail: null, position: 0, active: true, starts_at: null, ends_at: null, highlight: false, featured: false, clicks: 0, created_at: new Date().toISOString(), ...pick(l, LINK_FIELDS) };
    db.links.push(row); save();
    return { ...row };
  },
  async updateLink(id, patch) { const l = db.links.find((x) => x.id === id && x.user_id === dcur.id); if (l) { Object.assign(l, pick(patch, LINK_FIELDS)); save(); } },
  async deleteLink(id) { db.links = db.links.filter((x) => !(x.id === id && x.user_id === dcur.id)); save(); },
  async reorderLinks(ids) { ids.forEach((id, i) => { const l = db.links.find((x) => x.id === id && x.user_id === dcur.id); if (l) l.position = i; }); save(); },
  async uploadMedia(blob) { return toDataUrl(blob); },
  trackView(profileId) {
    const s = db.stats[profileId] || (db.stats[profileId] = { daily: {} });
    const k = dayKey(Date.now()); (s.daily[k] ||= [0, 0])[0]++;
    const p = db.profiles[profileId]; if (p) p.views++;
    save();
  },
  trackClick(linkId) {
    const l = db.links.find((x) => x.id === linkId); if (!l) return;
    l.clicks++;
    const s = db.stats[l.user_id] || (db.stats[l.user_id] = { daily: {} });
    (s.daily[dayKey(Date.now())] ||= [0, 0])[1]++;
    save();
  },
  async getStats(days) {
    await delay(120);
    const s = db.stats[dcur.id] || { daily: {} };
    const daily = [];
    for (let i = days - 1; i >= 0; i--) {
      const k = dayKey(Date.now() - i * 864e5);
      const [v, c] = s.daily[k] || [0, 0];
      daily.push({ day: k, views: v, clicks: c });
    }
    const totalViews = daily.reduce((a, d) => a + d.views, 0);
    const links = db.links.filter((l) => l.user_id === dcur.id && l.type !== 'header')
      .map((l) => ({ id: l.id, title: l.title || l.url || 'Untitled', type: l.type, clicks: Math.round(l.clicks * Math.min(1, days / 90)) }))
      .sort((a, b) => b.clicks - a.clicks);
    const shares = [['Direct', 0.34], ['instagram.com', 0.28], ['tiktok.com', 0.19], ['t.co', 0.1], ['youtube.com', 0.09]];
    const referrers = shares.map(([ref, f]) => ({ ref, n: Math.round(totalViews * f) }));
    return { daily, links, referrers, sample: true };
  },
  async deleteAccount() {
    delete db.profiles[dcur.id]; db.links = db.links.filter((l) => l.user_id !== dcur.id);
    db.friendships = db.friendships.filter((f) => f.requester_id !== dcur.id && f.addressee_id !== dcur.id);
    dcur = null; db.session = null; save(); emit(null);
  },
  reset() { localStorage.removeItem(KEY); },

  /* ---- friends ---- */
  async listFriendships() {
    await delay(80);
    const by = Object.fromEntries(allProfiles().map((p) => [p.id, p]));
    const pub = (p) => p && { id: p.id, username: p.username, display_name: p.display_name, avatar_url: p.avatar_url };
    return db.friendships
      .filter((f) => f.requester_id === dcur.id || f.addressee_id === dcur.id)
      .map((f) => mapFriendship(dcur.id)({ ...f, requester: pub(by[f.requester_id]), addressee: pub(by[f.addressee_id]) }))
      .filter((f) => f.other)
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  },
  async searchProfiles(q) {
    await delay(120);
    const s = String(q || '').trim().toLowerCase().replace(/^@/, '');
    if (s.length < 2) return [];
    return allProfiles()
      .filter((p) => p.id !== dcur.id && (p.username.startsWith(s) || (p.display_name || '').toLowerCase().includes(s)))
      .slice(0, 12).map((p) => ({ id: p.id, username: p.username, display_name: p.display_name, avatar_url: p.avatar_url }));
  },
  async requestFriend(userId) {
    await delay(80);
    if (userId === dcur.id) throw new Error('You can’t add yourself.');
    const f = db.friendships.find((x) => (x.requester_id === dcur.id && x.addressee_id === userId) || (x.requester_id === userId && x.addressee_id === dcur.id));
    if (f) {
      if (f.status === 'accepted') return 'friends';
      if (f.requester_id === dcur.id) return 'pending';
      f.status = 'accepted'; save(); return 'accepted';
    }
    db.friendships.push({ id: rid(), requester_id: dcur.id, addressee_id: userId, status: 'pending', created_at: new Date().toISOString() });
    save(); return 'pending';
  },
  async respondFriend(userId, accept) {
    await delay(80);
    const f = db.friendships.find((x) => x.requester_id === userId && x.addressee_id === dcur.id && x.status === 'pending');
    if (!f) return;
    if (accept) f.status = 'accepted'; else db.friendships = db.friendships.filter((x) => x !== f);
    save();
  },
  async removeFriend(userId) {
    await delay(60);
    db.friendships = db.friendships.filter((x) => !((x.requester_id === dcur.id && x.addressee_id === userId) || (x.requester_id === userId && x.addressee_id === dcur.id)));
    save();
  },

  /* Demo "sync": changes made in another browser tab show up here. */
  subscribe(onChange) {
    const h = (e) => {
      if (e.key !== KEY || !e.newValue) return;
      try { db = JSON.parse(e.newValue); dcur = db.session; } catch { return; }
      ['profiles', 'links', 'friendships'].forEach((table) => onChange({ table, type: 'UPDATE' }));
    };
    window.addEventListener('storage', h);
    return () => window.removeEventListener('storage', h);
  },
};

export const api = isDemo ? demo : supa;
api.onAuth = (cb) => { listeners.add(cb); return () => listeners.delete(cb); };
