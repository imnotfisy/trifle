// Glue for the Capacitor (Android/iOS) shell. On the plain website every export is a harmless no-op.
// No bundler here: plugins are reached through the bridge the native runtime injects as window.Capacitor.

const cap = window.Capacitor;
export const isNative = !!(cap && cap.isNativePlatform && cap.isNativePlatform());

/** Where the live site lives; used for share links so they work for people outside the app. */
export const LIVE_URL = 'https://imnotfisy.github.io/trifle/';
/** Custom-scheme deep link Google sign-in returns to. Must be listed in Supabase → Auth → Redirect URLs. */
export const AUTH_REDIRECT = 'io.github.imnotfisy.trifle://auth';

const plugin = (name) => (isNative ? (cap.registerPlugin ? cap.registerPlugin(name) : cap.Plugins?.[name]) || null : null);
export const Browser = plugin('Browser');
const App = plugin('App');
const StatusBar = plugin('StatusBar');
const SplashScreen = plugin('SplashScreen');
const Haptics = plugin('Haptics');

if (isNative) document.documentElement.classList.add('is-app');

const safe = (p) => Promise.resolve(p).catch(() => {});
const call = (pl, m, arg) => { try { return typeof pl?.[m] === 'function' ? safe(pl[m](arg)) : Promise.resolve(); } catch { return Promise.resolve(); } };

export const haptic = (kind = 'light') => {
  if (!Haptics) return;
  if (kind === 'success') call(Haptics, 'notification', { type: 'SUCCESS' });
  else call(Haptics, 'impact', { style: kind === 'heavy' ? 'HEAVY' : kind === 'medium' ? 'MEDIUM' : 'LIGHT' });
};

export function hideSplash() { if (SplashScreen) call(SplashScreen, 'hide', { fadeOutDuration: 250 }); }

/** Called once at startup. `handlers.onAuthUrl(url)` receives the deep link after Google sign-in. */
export function initNative({ onAuthUrl, onBack, onResume }) {
  if (!isNative) return;
  if (StatusBar) {
    call(StatusBar, 'setOverlaysWebContent', { overlay: false });
    call(StatusBar, 'setBackgroundColor', { color: '#fffdf8' });
    call(StatusBar, 'setStyle', { style: 'LIGHT' }); // dark icons on our light header
  }
  App?.addListener('appUrlOpen', ({ url }) => { if (url && url.startsWith(AUTH_REDIRECT)) onAuthUrl(url); });
  App?.addListener('backButton', () => onBack());
  App?.addListener('resume', () => onResume());
  // A light tick on anything tappable, like a native control.
  document.addEventListener('click', (e) => { if (e.target.closest('.tabs a, .btn, .ib, [data-fr], .fr-av, .pf-link')) haptic('light'); }, true);
}

export const exitApp = () => { if (App) call(App, 'exitApp'); };
