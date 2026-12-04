import { esc, normalizeUrl, safeImg, cssColor, clamp } from './util.js';
import { resolveTheme as mergeTheme, FONTS } from './themes.js';
import { I, LOGO } from './icons.js';

/* ---------- social icons ---------- */
export const SOCIALS = [
  { id: 'instagram', label: 'Instagram', base: 'https://instagram.com/', ph: 'username' },
  { id: 'tiktok', label: 'TikTok', base: 'https://tiktok.com/@', ph: 'username' },
  { id: 'youtube', label: 'YouTube', base: 'https://youtube.com/@', ph: 'channel handle' },
  { id: 'x', label: 'X', base: 'https://x.com/', ph: 'username' },
  { id: 'twitch', label: 'Twitch', base: 'https://twitch.tv/', ph: 'username' },
  { id: 'github', label: 'GitHub', base: 'https://github.com/', ph: 'username' },
  { id: 'discord', label: 'Discord', base: 'https://discord.gg/', ph: 'invite code' },
  { id: 'spotify', label: 'Spotify', base: 'https://open.spotify.com/user/', ph: 'user id' },
  { id: 'facebook', label: 'Facebook', base: 'https://facebook.com/', ph: 'page or username' },
  { id: 'threads', label: 'Threads', base: 'https://threads.net/@', ph: 'username' },
  { id: 'bluesky', label: 'Bluesky', base: 'https://bsky.app/profile/', ph: 'handle.bsky.social' },
  { id: 'snapchat', label: 'Snapchat', base: 'https://snapchat.com/add/', ph: 'username' },
  { id: 'reddit', label: 'Reddit', base: 'https://reddit.com/user/', ph: 'username' },
  { id: 'pinterest', label: 'Pinterest', base: 'https://pinterest.com/', ph: 'username' },
  { id: 'telegram', label: 'Telegram', base: 'https://t.me/', ph: 'username' },
  { id: 'whatsapp', label: 'WhatsApp', base: 'https://wa.me/', ph: 'phone number' },
  { id: 'linkedin', label: 'LinkedIn', base: 'https://linkedin.com/in/', ph: 'username' },
  { id: 'patreon', label: 'Patreon', base: 'https://patreon.com/', ph: 'creator name' },
  { id: 'kofi', label: 'Ko-fi', base: 'https://ko-fi.com/', ph: 'username' },
  { id: 'steam', label: 'Steam', base: 'https://steamcommunity.com/id/', ph: 'custom id' },
  { id: 'soundcloud', label: 'SoundCloud', base: 'https://soundcloud.com/', ph: 'username' },
  { id: 'email', label: 'Email', ph: 'you@example.com' },
  { id: 'website', label: 'Website', ph: 'yoursite.com' },
];
const SOC = Object.fromEntries(SOCIALS.map((s) => [s.id, s]));

export function socialUrl(id, val) {
  val = (val || '').trim();
  if (!val) return '';
  if (id === 'email') return /^mailto:/i.test(val) ? val : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val) ? 'mailto:' + val : '';
  if (id === 'website') return normalizeUrl(val);
  if (/^https?:\/\//i.test(val)) return val;
  if (/^[\w-]+(\.[\w-]+)+\//.test(val)) return 'https://' + val;
  const s = SOC[id];
  if (!s?.base) return '';
  return s.base + encodeURIComponent(val.replace(/^@/, ''));
}

export function socIcon(id) {
  if (id === 'email') return I.mail;
  if (id === 'website') return I.globe;
  return `<span class="si" style="--si:url('https://cdn.jsdelivr.net/npm/simple-icons@13/icons/${id}.svg')"></span>`;
}

/* ---------- embeds ---------- */
export function embedInfo(url) {
  let m;
  if ((m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/i)))
    return { kind: 'YouTube', src: `https://www.youtube-nocookie.com/embed/${m[1]}`, ratio: '16/9' };
  // Accepts share links, /embed/ links (what Spotify's "Embed" button gives you), localized /intl-xx/ links and old /user/x/playlist/ links.
  if ((m = url.match(/open\.spotify\.com\/(?:embed(?:-podcast)?\/|intl-[a-z]+\/)?(?:user\/[^/?#]+\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]+)/i)))
    return { kind: 'Spotify', src: `https://open.spotify.com/embed/${m[1]}/${m[2]}`, h: /track|episode/i.test(m[1]) ? 152 : 352 };
  if (/^https?:\/\/(www\.)?soundcloud\.com\//i.test(url))
    return { kind: 'SoundCloud', src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&auto_play=false`, h: 166 };
  if ((m = url.match(/vimeo\.com\/(?:video\/|channels\/[\w-]+\/)?(\d+)/i)))
    return { kind: 'Vimeo', src: `https://player.vimeo.com/video/${m[1]}`, ratio: '16/9' };
  return null;
}

/* ---------- schedule ---------- */
export function schedState(l, now = Date.now()) {
  const s = l.starts_at ? new Date(l.starts_at).getTime() : null;
  const e = l.ends_at ? new Date(l.ends_at).getTime() : null;
  if (s && s > now) return 'upcoming';
  if (e && e <= now) return 'ended';
  return s || e ? 'live' : '';
}
const isVisible = (l) => l.active !== false && schedState(l) !== 'upcoming' && schedState(l) !== 'ended';

/* ---------- background ---------- */
export function bgFill(bg) {
  const c1 = cssColor(bg.color, '#ffffff');
  if (bg.type === 'gradient') return `linear-gradient(${clamp(bg.angle, 0, 360, 160)}deg, ${c1}, ${cssColor(bg.color2, '#cccccc')})`;
  return c1;
}

function linkBlock(l, i, t, preview) {
  const style = `style="--i:${i}"`;
  if (l.type === 'header') return l.title ? `<div class="pf-item" ${style}><h3 class="pf-header">${esc(l.title)}</h3></div>` : '';
  const url = normalizeUrl(l.url);
  if (!url) return '';
  if (l.type === 'embed') {
    const e = embedInfo(url);
    if (e) {
      const box = e.ratio ? `aspect-ratio:${e.ratio}` : `height:calc(${e.h}px * var(--u, 1))`;
      if (preview) return `<div class="pf-item" ${style}><div class="pf-embed pf-embed-ph" style="${box}">${I.play}<span>${e.kind} player</span></div></div>`;
      return `<div class="pf-item" ${style}><div class="pf-embed" style="${box}"><iframe src="${esc(e.src)}" title="${esc(l.title || e.kind)}" loading="lazy" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div></div>`;
    }
  }
  const thumb = safeImg(l.thumbnail);
  const lead = thumb ? `<img class="pf-thumb" src="${esc(thumb)}" alt="">` : l.icon ? `<span class="pf-emoji">${esc(l.icon)}</span>` : '';
  const title = esc(l.title || url.replace(/^https?:\/\/(www\.)?/, ''));
  const attrs = `href="${esc(url)}" target="_blank" rel="noopener nofollow" data-id="${esc(l.id)}"`;
  if (l.featured && thumb) {
    return `<div class="pf-item" ${style}><a class="pf-link feat ${l.highlight ? 'hl' : ''}" ${attrs}><span class="pf-banner"><img src="${esc(thumb)}" alt=""></span><span class="t">${title}</span></a></div>`;
  }
  return `<div class="pf-item" ${style}><a class="pf-link ${l.highlight ? 'hl' : ''}" ${attrs}>${lead}<span class="t">${title}</span></a></div>`;
}

/**
 * Renders a profile page. Used by the public page, the dashboard phone preview and the landing demo.
 * opts.preview: static placeholders for embeds, no animation replays.
 */
export function profileHTML(p, links, { preview = false, badgeHref = './' } = {}) {
  const t = mergeTheme(p.theme);
  const font = FONTS.includes(t.font) ? t.font : 'Inter';
  const radius = { pill: ['999px', '22px', '50%'], round: ['14px', '14px', '10px'], square: ['2px', '2px', '2px'] }[t.button.radius] || ['999px', '22px', '50%'];
  const L = t.layout, al = ['left', 'center', 'right'].includes(L.align) ? L.align : 'center';
  const chPx = t.banner.px > 0 ? clamp(t.banner.px, 60, 420, 170) : { short: 120, medium: 170, tall: 240 }[t.banner.height] || 170;
  const vars = [
    `--pf-text:${cssColor(t.text, '#111111')}`,
    `--pf-btn:${cssColor(t.button.color, '#111111')}`,
    `--pf-btn-text:${cssColor(t.button.text, '#ffffff')}`,
    `--pf-font:'${font}',system-ui,sans-serif`,
    `--pf-r:${radius[0]}`, `--pf-rf:${radius[1]}`, `--pf-rt:${radius[2]}`,
    `--pf-bgfill:${bgFill(t.bg)}`,
    `--pf-dim:${clamp(t.bg.dim, 0, 0.8, 0.25)}`,
    `--pf-blur:${clamp(t.bg.blur, 0, 20, 0)}px`,
    `--pf-ta:${al}`, `--pf-ji:${{ left: 'start', center: 'center', right: 'end' }[al]}`, `--pf-jc:${{ left: 'flex-start', center: 'center', right: 'flex-end' }[al]}`,
    `--pf-av:${clamp(L.avatarSize, 48, 200, 96)}px`, `--pf-name:${clamp(L.nameSize, 16, 48, 24)}px`, `--pf-w:${clamp(L.width, 360, 820, 580)}px`,
    `--pf-gap:${clamp(L.gap, 4, 32, 14)}px`, `--pf-lh:${clamp(L.linkHeight, 40, 110, 58)}px`, `--pf-top:${clamp(L.top, 0, 160, 64)}px`,
    `--pf-ch:${chPx}px`, `--pf-ov:${clamp(t.banner.overlap, 0, 100, 50) / 100}`, `--pf-cx:${clamp(t.banner.x, 0, 100, 50)}%`, `--pf-cy:${clamp(t.banner.y, 0, 100, 50)}%`, `--pf-cr:${clamp(t.banner.round, 0, 60, 26)}px`,
  ].join(';');
  const bgImg = t.bg.type === 'image' ? safeImg(t.bg.image) : '';
  const pattern = ['dots', 'grid', 'stripes'].includes(t.bg.pattern) ? t.bg.pattern : 'none';

  const cover = safeImg(t.banner.image);
  const coverH = ['short', 'medium', 'tall'].includes(t.banner.height) ? t.banner.height : 'medium';
  const initial = (p.display_name || p.username || '?').trim().charAt(0).toUpperCase();
  const av = safeImg(p.avatar_url);
  const avatar = av ? `<img class="pf-avatar" src="${esc(av)}" alt="${esc(p.display_name || p.username)}">` : `<div class="pf-avatar pf-initial" aria-hidden="true">${esc(initial)}</div>`;

  const socials = (p.socials || [])
    .map((s) => ({ s, url: socialUrl(s.type, s.value) }))
    .filter((x) => x.url && SOC[x.s.type])
    .map(({ s, url }) => `<a class="pf-soc" href="${esc(url)}" target="_blank" rel="noopener nofollow" aria-label="${esc(SOC[s.type].label)}" title="${esc(SOC[s.type].label)}">${socIcon(s.type)}</a>`)
    .join('');

  let n = 2;
  const blocks = links.filter(isVisible).map((l) => linkBlock(l, n++, t, preview)).join('');
  const empty = blocks ? '' : `<p class="pf-empty">No links yet.</p>`;

  return `<div class="pf" style="${vars}" data-bg="${esc(t.bg.type)}" data-btn="${esc(t.button.style)}" data-avatar="${esc(t.avatar)}"${cover ? ` data-cover="${coverH}"` : ''} data-anim="${preview || !t.anim ? 'off' : 'on'}">
    <div class="pf-bg" data-pat="${pattern}">${bgImg ? `<img src="${esc(bgImg)}" alt=""><i class="pf-dimmer"></i>` : ''}</div>
    <div class="pf-inner">
      ${cover ? `<div class="pf-cover"${t.banner.fade ? ' data-fade' : ''}><img src="${esc(cover)}" alt=""></div>` : ''}
      ${preview ? '' : `<button class="pf-share" data-action="share" aria-label="Share this page">${I.share}</button>`}
      <header class="pf-head pf-item" style="--i:0">
        ${avatar}
        <h1>${esc(p.display_name || '@' + p.username)}</h1>
        ${p.bio ? `<p class="pf-bio">${esc(p.bio)}</p>` : ''}
        ${socials ? `<div class="pf-socials">${socials}</div>` : ''}
      </header>
      <main class="pf-links">${blocks}${empty}</main>
      ${t.hideBadge ? '' : `<a class="pf-badge pf-item" style="--i:${n}" href="${esc(badgeHref)}"${preview ? ' tabindex="-1"' : ''}>${LOGO}<span>Made with Trifle</span></a>`}
    </div>
  </div>`;
}
