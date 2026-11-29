// Meet as a phone app (the App Store and Google Play versions): this same web
// app inside a native shell (Capacitor, see capacitor.config.json), with the
// phone's own location, share sheet, clipboard, haptics and status bar. In the
// app the pages come from inside the app, so the Meet server (directions,
// Google's map, ratings) is reached at the website's address, which the app
// build writes into the page (scripts/build-app.mjs). On the website none of
// this does anything. (Safe to load on the server too: it only looks for a page.)
const cap = globalThis.Capacitor;
export const NATIVE = !!cap?.isNativePlatform?.();
const SERVER = (NATIVE && globalThis.document?.querySelector('meta[name="meet-server"]')?.content) || '';
const plugin = (name) => (NATIVE ? cap.Plugins?.[name] || null : null);

/** A Meet server address ("/api/…") as this page has to ask for it. Full addresses stay as they are. */
export const server = (url) => (typeof url === 'string' && url.startsWith('/') ? SERVER + url : url);

/** Where you are, from the phone; null on the website (where the browser asks instead). */
export async function nativePosition() {
  const geo = plugin('Geolocation');
  if (!geo) return null;
  const off = () => new Error('Location is off for Meet. Allow it in your phone’s Settings, or type your address.');
  let perm = await geo.checkPermissions().catch(() => { throw off(); }); // (rejects when Location Services are off altogether)
  if (perm.location === 'prompt' || perm.location === 'prompt-with-rationale') perm = await geo.requestPermissions({ permissions: ['location'] }).catch(() => perm);
  if (perm.location === 'denied' && perm.coarseLocation !== 'granted') throw off();
  try {
    const p = await geo.getCurrentPosition({ enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
    return { lat: p.coords.latitude, lon: p.coords.longitude };
  } catch {
    throw new Error('Couldn’t find your location. Try again, or type your address.');
  }
}

/** The phone's share sheet: true once shared (or closed), null on the website. */
export async function nativeShareSheet(title, text) {
  const share = plugin('Share');
  if (!share) return null;
  try { await share.share({ title, text, dialogTitle: title }); } catch { /* closed without sharing: handled all the same */ }
  return true;
}

/** Copy to the phone's clipboard: true when copied, null on the website. */
export async function nativeCopy(text) {
  const clip = plugin('Clipboard');
  if (!clip) return null;
  try { await clip.write({ string: text }); return true; } catch { return false; }
}

/** Open a web page over the app (Safari's own view on an iPhone); the browser's new tab on the website. */
export function openPage(url) {
  const browser = plugin('Browser');
  if (browser) return browser.open({ url }).catch(() => window.open(url, '_blank'));
  window.open(url, '_blank', 'noopener');
}

/** A light tap felt through the phone (a button pressed, a switch flipped); nothing on the website. */
export function feel(kind = 'light') {
  const h = plugin('Haptics');
  if (!h) return;
  (kind === 'select' ? h.selectionStart().then(() => h.selectionChanged()).then(() => h.selectionEnd())
    : kind === 'success' ? h.notification({ type: 'SUCCESS' })
      : h.impact({ style: kind === 'medium' ? 'MEDIUM' : 'LIGHT' })).catch(() => {});
}

/** The status bar's text in the app's colours: light on dark, dark on light. */
export function statusBar(dark) {
  plugin('StatusBar')?.setStyle({ style: dark ? 'DARK' : 'LIGHT' }).catch(() => {});
}

// The website's own pages (Privacy & Terms) open over the app, with Done to come back;
// other links (maps, messaging) go to the phone, which opens their apps.
if (NATIVE && SERVER && globalThis.document) {
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    if (!a || !a.href.startsWith(`${SERVER}/`) || a.href.startsWith(`${SERVER}/api/`)) return;
    e.preventDefault();
    openPage(a.href);
  });
}
