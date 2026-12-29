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

/**
 * How round an iPhone's screen corners are (points), from its screen size: the sheet floats 8 points in
 * from them, so its bottom corners follow them (concentric, as an iPhone's own sheets do). In the app
 * only: in Safari the page stops above the browser's bar, away from the corners.
 */
const IPHONE_CORNERS = {
  '375x812': 41, '414x896': 41, '390x844': 47.33, '428x926': 53.33, '393x852': 55, '430x932': 55,
  '402x874': 62, '440x956': 62, '420x912': 62,
};
/**
 * Typing in the app: the keyboard comes up over the app, which keeps the whole screen (Keyboard, "resize":
 * "none" in capacitor.config.json: no black showing round the keyboard's rounded corners), and iOS is told
 * not to scroll the page. Left to itself it slides the whole page up to show the box being typed in, on top
 * of the sheet opening for typing: the sheet shot off the top of the screen, which was left blank. (The
 * app's screens are fixed to the window and scroll inside themselves: the page itself never needs to.)
 * How tall the keyboard is comes from the keyboard plugin (keyboardInset); the page's own measure of what
 * is in sight doesn't change for it.
 */
let keyboardHeight = 0;
const ANDROID_APP = NATIVE && cap.getPlatform?.() === 'android';
/** How much of the bottom of the screen the phone's keyboard covers now (px; 0 on the website). */
export const keyboardInset = () => keyboardHeight;
if (NATIVE && globalThis.window) {
  const set = (h) => {
    if (h === keyboardHeight) return;
    keyboardHeight = h;
    document.documentElement.style.setProperty('--kb', `${h}px`);
    document.documentElement.classList.toggle('kb-open', h > 0);
    window.dispatchEvent(new Event('meet:keyboard'));
  };
  // (Before Android 11 the page shrinks to above the keyboard instead (MainActivity.java), and then there is
  // that much less of it covered: how much it has shrunk is taken off.)
  let shown = 0, width = window.innerWidth, whole = window.innerHeight;
  const cover = () => set(Math.max(0, shown - (ANDROID_APP ? whole - window.innerHeight : 0)));
  window.addEventListener('keyboardWillShow', (e) => { shown = Math.max(0, Math.round(Number(e.keyboardHeight) || 0)); cover(); });
  window.addEventListener('keyboardWillHide', () => { shown = 0; cover(); });
  if (ANDROID_APP) {
    window.addEventListener('resize', () => {
      if (window.innerWidth !== width) { width = window.innerWidth; whole = 0; } // (turned, or unfolded)
      whole = Math.max(whole, window.innerHeight);
      cover();
    });
  }
}
plugin('Keyboard')?.setScroll?.({ isDisabled: true }).catch?.(() => {});
// (The page's scrolling is also switched off in the app's own settings: "scrollEnabled": false in
// capacitor.config.json. And should iOS slide the page up all the same, to show a box tapped low on the
// screen just as the sheet brings it to the top, it is put straight back.)
if (NATIVE && globalThis.window) {
  const back = () => { if (window.scrollY || window.scrollX) window.scrollTo(0, 0); };
  window.addEventListener('scroll', back, { passive: true });
  window.visualViewport?.addEventListener('scroll', back);
  document.addEventListener('focusin', () => { back(); setTimeout(back, 50); setTimeout(back, 400); });
}

if (NATIVE && cap.getPlatform?.() === 'ios' && globalThis.document) {
  const w = Math.min(screen.width, screen.height), h = Math.max(screen.width, screen.height);
  const r = IPHONE_CORNERS[`${w}x${h}`] ?? (h >= 812 ? 47 : 0); // (a newer size: about as round; a home button: square)
  if (r) {
    document.documentElement.style.setProperty('--screen-r', `${r}px`);
    document.documentElement.classList.add('ios-app');
  }
}

/** A Meet server address ("/api/…") as this page has to ask for it. Full addresses stay as they are. */
export const server = (url) => (typeof url === 'string' && url.startsWith('/') ? SERVER + url : url);

/** Where you are, from the phone; null on the website (where the browser asks instead). */
export async function nativePosition() {
  const geo = plugin('Geolocation');
  if (!geo) return null;
  const off = () => new Error('Location is off for Meet. Allow it in your phone’s Settings, or type your address.');
  let perm = await geo.checkPermissions().catch(() => { throw off(); }); // (rejects when Location Services are off altogether)
  // (On Android someone may have allowed their approximate location only: that will do, and they aren't asked again.)
  if (perm.coarseLocation !== 'granted' && (perm.location === 'prompt' || perm.location === 'prompt-with-rationale')) perm = await geo.requestPermissions({ permissions: ['location'] }).catch(() => perm);
  if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') throw off();
  try {
    const p = await geo.getCurrentPosition({ enableHighAccuracy: perm.location === 'granted', timeout: 12000, maximumAge: 60000 });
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

/** Android's calendar app with the event filled in (CalendarPlugin.java): true once open, null where there is none. */
export async function nativeCalendar(event) {
  const calendar = plugin('MeetCalendar');
  if (!calendar) return null;
  try { await calendar.add(event); return true; } catch { return null; }
}

/** Open a web page over the app (Safari's own view on an iPhone, Chrome's on Android); the browser's new tab on the website. */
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

/** The phone's launch screen (the Meet icon while the app starts) taken away, at once: by then the page shows the same (launch.js). */
export function hideSplash() {
  plugin('SplashScreen')?.hide({ fadeOutDuration: 0 }).catch?.(() => {});
}

/** The status bar's text in the app's colours: light on dark, dark on light (on Android the bar at the bottom too). */
export function statusBar(dark) {
  plugin(ANDROID_APP ? 'SystemBars' : 'StatusBar')?.setStyle({ style: dark ? 'DARK' : 'LIGHT' }).catch(() => {});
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
