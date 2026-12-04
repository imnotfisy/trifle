export const FONTS = ['Inter', 'Poppins', 'Space Grotesk', 'Fraunces', 'Playfair Display', 'Lora', 'JetBrains Mono', 'Caveat', 'Bricolage Grotesque', 'Outfit'];

const D = {
  preset: '',
  bg: { type: 'solid', color: '#fff3d6', color2: '#ffd1f0', angle: 160, image: '', dim: 0.25, blur: 0, pattern: 'none' },
  text: '#2a1620',
  button: { style: 'fill', radius: 'pill', color: '#2a1620', text: '#ffffff' },
  font: 'Inter',
  avatar: 'circle',
  banner: { image: '', height: 'medium', px: 0, x: 50, y: 50, round: 26, fade: false, overlap: 50 },
  layout: { align: 'center', avatarSize: 96, nameSize: 24, width: 580, gap: 14, linkHeight: 58, top: 64 },
  hideBadge: false,
  anim: true,
};

export function mergeTheme(t = {}) {
  return { ...D, ...t, bg: { ...D.bg, ...(t.bg || {}) }, button: { ...D.button, ...(t.button || {}) }, banner: { ...D.banner, ...(t.banner || {}) }, layout: { ...D.layout, ...(t.layout || {}) } };
}
export const deepClone = (o) => JSON.parse(JSON.stringify(o));

const P = (id, name, theme) => ({ id, name, theme: { preset: id, ...theme } });

export const PRESETS = [
  P('custard', 'Custard', { bg: { type: 'solid', color: '#fff3d6' }, text: '#2a1620', button: { style: 'hard', radius: 'round', color: '#ffc94a', text: '#1b1b1b' }, font: 'Fraunces' }),
  P('raspberry', 'Raspberry', { bg: { type: 'gradient', color: '#e5385f', color2: '#8f1d44', angle: 160 }, text: '#ffffff', button: { style: 'glass', radius: 'pill', color: '#ffffff', text: '#ffffff' }, font: 'Poppins' }),
  P('midnight', 'Midnight', { bg: { type: 'solid', color: '#0f1020', pattern: 'dots' }, text: '#f3f0ff', button: { style: 'fill', radius: 'round', color: '#8b7bff', text: '#ffffff' }, font: 'Space Grotesk' }),
  P('mint', 'Mint', { bg: { type: 'gradient', color: '#d8fff0', color2: '#a3ecd0', angle: 170 }, text: '#0e3b2e', button: { style: 'soft', radius: 'pill', color: '#12a374', text: '#0e3b2e' }, font: 'Outfit' }),
  P('sunset', 'Sunset', { bg: { type: 'gradient', color: '#ff9a5a', color2: '#b8307f', angle: 165 }, text: '#ffffff', button: { style: 'glass', radius: 'round', color: '#ffffff', text: '#ffffff' }, font: 'Bricolage Grotesque' }),
  P('paper', 'Paper', { bg: { type: 'solid', color: '#fafaf5', pattern: 'grid' }, text: '#161616', button: { style: 'outline', radius: 'square', color: '#161616', text: '#161616' }, font: 'Lora' }),
  P('neon', 'Neon', { bg: { type: 'solid', color: '#070807', pattern: 'grid' }, text: '#dfffe9', button: { style: 'outline', radius: 'square', color: '#39ff88', text: '#39ff88' }, font: 'JetBrains Mono' }),
  P('ocean', 'Ocean', { bg: { type: 'gradient', color: '#0b3d91', color2: '#00b4d8', angle: 175 }, text: '#ffffff', button: { style: 'fill', radius: 'pill', color: '#ffffff', text: '#0b3d91' }, font: 'Outfit' }),
  P('lavender', 'Lavender', { bg: { type: 'gradient', color: '#f1e9ff', color2: '#d3c1ff', angle: 160 }, text: '#2b1b54', button: { style: 'hard', radius: 'pill', color: '#a48bff', text: '#1b1240' }, font: 'Bricolage Grotesque' }),
  P('forest', 'Forest', { bg: { type: 'solid', color: '#173d2b', pattern: 'stripes' }, text: '#eafbe7', button: { style: 'soft', radius: 'round', color: '#9be37f', text: '#eafbe7' }, font: 'Playfair Display' }),
  P('candy', 'Candy', { bg: { type: 'gradient', color: '#ffd1f0', color2: '#c7e9ff', angle: 150 }, text: '#5a1747', button: { style: 'fill', radius: 'pill', color: '#ff5fb4', text: '#ffffff' }, font: 'Caveat' }),
  P('brutal', 'Brutal', { bg: { type: 'solid', color: '#ffe14d', pattern: 'dots' }, text: '#111111', button: { style: 'hard', radius: 'square', color: '#111111', text: '#ffe14d' }, font: 'Space Grotesk' }),
].map((p) => ({ ...p, theme: mergeTheme(p.theme) }));

/** Like mergeTheme, but a bare `{preset:'midnight'}` expands to that preset's full values. */
export function resolveTheme(t = {}) {
  const base = !t.bg && !t.button && t.preset ? PRESETS.find((p) => p.id === t.preset)?.theme : null;
  return mergeTheme(base ? { ...deepClone(base), ...t } : t);
}

export const DEFAULT_THEME = deepClone(PRESETS[0].theme);

export const PATTERNS = ['none', 'dots', 'grid', 'stripes'];
export const BTN_STYLES = ['fill', 'outline', 'soft', 'hard', 'glass'];
export const RADII = ['pill', 'round', 'square'];
export const AVATARS = ['circle', 'round', 'square'];
export const ALIGNS = ['left', 'center', 'right'];
export const BANNER_HEIGHTS = ['short', 'medium', 'tall'];
