// Frame-exact capture of Meet for the advert: the live site (pass `url`), or the offline test build.
//
// The page runs on a clock we hold: Playwright's fake clock drives JavaScript time (Date,
// performance.now, timers, requestAnimationFrame) and DevTools freezes the document timeline,
// so CSS transitions, CSS animations and Web Animations are stepped by hand too. Each `step()`
// moves the whole page on by exactly one video frame; a screenshot then records it. However slow
// the screenshots are, the footage plays back perfectly smoothly at 30fps.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const REPO = '/home/user/Claude-app';
export const FPS = 30;
const DT = 1000 / FPS;

export const LIVE = 'https://meet-hhdt.onrender.com/';
const OVERPASS_MIRRORS = ['https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const OVERPASS_CACHE = path.join(REPO, 'promo/capture/.cache/overpass');
/** The phone's safe areas, app px (the punch-hole status bar; the home indicator). */
export const SAFE = { top: 50, bottom: 34 };

/** A phone in New York: US English (dates as 12/4/2026, distances in miles), Eastern time. */
export const PHONE = { locale: 'en-US', lang: 'en_US', timezoneId: 'America/New_York' };

export async function openRig({ scale = 3, start = '2026-12-04T18:30:00-05:00', dark = false, out = path.join(REPO, 'promo/public/captures'), url = null, phone = PHONE } = {}) {
  let server = null;
  if (!url) {
    const html = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">' + fs.readFileSync(path.join(REPO, 'dist/meet-test.html'), 'utf8');
    server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }).listen(0);
  }
  // (the date fields take their format from the environment's language, the rest from the locale)
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, LANG: `${phone.lang}.UTF-8`, LANGUAGE: `${phone.lang}:en`, LC_ALL: `${phone.lang}.UTF-8` } });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: scale, hasTouch: true, isMobile: true, colorScheme: dark ? 'dark' : 'light', timezoneId: phone.timezoneId, locale: phone.locale });
  await ctx.route('https://cdnjs.cloudflare.com/**', (r) => r.fulfill({ path: path.join(REPO, 'node_modules/leaflet/dist/leaflet.js'), contentType: 'text/javascript' }));
  // Inter, as the site asks Google Fonts for it (that host isn't reachable from here): the same font files, served locally
  const INTER = path.join(REPO, 'promo/node_modules/@fontsource/inter/files');
  const interCss = [400, 500, 600, 700].map((w) => `@font-face{font-family:'Inter';font-style:normal;font-weight:${w};font-display:block;src:url(https://fonts.gstatic.com/local/inter-${w}.woff2) format('woff2')}`).join('\n');
  // (and Google Sans Flex, which the app asks for on Android: promo/public/fonts)
  const gsfCss = "@font-face{font-family:'Google Sans Flex';font-style:normal;font-weight:400 800;font-display:block;src:url(https://fonts.gstatic.com/local/google-sans-flex.woff2) format('woff2')}";
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ body: /Google\+Sans\+Flex/.test(r.request().url()) ? gsfCss : interCss, contentType: 'text/css' }));
  await ctx.route('https://fonts.gstatic.com/local/**', (r) => {
    if (r.request().url().includes('google-sans-flex')) return r.fulfill({ path: path.join(REPO, 'promo/public/fonts/google-sans-flex-latin.woff2'), contentType: 'font/woff2' });
    const w = r.request().url().match(/inter-(\d+)/)[1];
    r.fulfill({ path: path.join(INTER, `inter-latin-${w}-normal.woff2`), contentType: 'font/woff2' });
  });
  // The app asks overpass-api.de for nearby places; from the capture machine that host resets the
  // connection, so its requests go to mirrors of the same service (the same data and answers), a
  // few tries each. Each answer is kept (capture/.cache), so a re-shoot finds the same places.
  await ctx.route('https://overpass-api.de/api/interpreter', async (r) => {
    const body = r.request().postData() || '';
    const file = path.join(OVERPASS_CACHE, createHash('sha1').update(body).digest('hex') + '.json');
    if (fs.existsSync(file)) return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(file) });
    for (let i = 0; i < 6; i++) {
      const url = OVERPASS_MIRRORS[i % OVERPASS_MIRRORS.length];
      try {
        const res = await r.fetch({ url, timeout: 25000 });
        const text = await res.text();
        if (res.status() === 200 && JSON.parse(text).elements) {
          fs.mkdirSync(OVERPASS_CACHE, { recursive: true });
          fs.writeFileSync(file, text);
          return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: text });
        }
      } catch { /* the next mirror */ }
    }
    return r.fulfill({ status: 504, body: 'no mirror answered' });
  });
  // Street names for map points (photon, then Nominatim): a few tries each, and each answer kept, so
  // every re-shoot names the meeting point the same way (a miss would show its bare coordinates).
  const GEO_CACHE = path.join(REPO, 'promo/capture/.cache/geocode');
  const geoRoute = async (r) => {
    const u = r.request().url();
    const file = path.join(GEO_CACHE, createHash('sha1').update(u).digest('hex') + '.json');
    if (fs.existsSync(file)) return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(file) });
    for (let i = 0; i < 4; i++) {
      try {
        const res = await r.fetch({ timeout: 15000 });
        const text = await res.text();
        const j = res.status() === 200 ? JSON.parse(text) : null;
        if (j && (j.features?.length || j.display_name)) {
          fs.mkdirSync(GEO_CACHE, { recursive: true });
          fs.writeFileSync(file, text);
          return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: text });
        }
      } catch { /* again */ }
    }
    return r.fulfill({ status: 504, body: 'no answer' });
  };
  await ctx.route(/^https:\/\/photon\.komoot\.io\/reverse\?/, geoRoute);
  await ctx.route(/^https:\/\/nominatim\.openstreetmap\.org\/reverse\?/, geoRoute);
  if (url) {
    // "Leave now" is the filmed evening, not whatever time it is where the capture runs: the routing
    // requests that would otherwise take the server's own clock carry the page's time (2 min in)
    const filmed = new Date(new Date(start).getTime() + 2 * 60000).toISOString();
    await ctx.route(/\/api\/(directions|transit\/reach|checktimes)\?/, (r) => {
      const u = new URL(r.request().url());
      if (!u.searchParams.has('time')) u.searchParams.set('time', filmed);
      r.continue({ url: u.toString() });
    });
  }
  const page = await ctx.newPage();
  // A phone's safe areas (the status bar above, the home indicator below): the app lays itself out
  // around them as it does on a real phone (the advert draws the status bar and indicator on top)
  const cdp0 = await ctx.newCDPSession(page);
  await cdp0.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: SAFE.top, topMax: SAFE.top, bottom: SAFE.bottom, bottomMax: SAFE.bottom, left: 0, leftMax: 0, right: 0, rightMax: 0 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (url) {
    // the live site sleeps when idle (its host shows a "waking up" page meanwhile): wake it in a plain
    // page (real time) until the app itself is up, then film in a fresh one
    const warm = await ctx.newPage();
    for (let i = 0; i < 30; i++) {
      await warm.goto(url, { waitUntil: 'load', timeout: 120000 }).catch(() => {});
      if (await warm.waitForFunction(() => !!window.__meet, null, { timeout: 20000 }).then(() => true, () => false)) break;
    }
    await warm.close();
  }
  await page.clock.install({ time: new Date(start) });
  await page.goto(url || `http://localhost:${server.address().port}/`, { waitUntil: 'load', timeout: 120000 });
  // Playwright's fake requestAnimationFrame hands callbacks a timestamp on another time base than
  // its fake performance.now(); animations that compare the two (Meet's route race does) would jump
  // to their end. Each callback gets the page's own performance.now() instead.
  await page.evaluate(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf(() => cb(performance.now()));
  });
  // Installed, the fake clock still flows with real time; paused, it moves only when stepped (or
  // run on while idle). Otherwise each slow screenshot would let the page race ahead.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Animation.enable');

  let frozen = false;
  /** Hold the document timeline still (animations then move only when stepped). */
  async function freeze() {
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 });
    frozen = true;
  }
  /** Let real time run (for setting things up off camera). */
  async function thaw() {
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });
    frozen = false;
  }
  /** Off camera: let `ms` of page time pass quickly (timers and animations alike). */
  async function idle(ms) {
    if (frozen) { for (let t = 0; t < ms; t += DT) await advance(); return; }
    const steps = Math.ceil(ms / 50);
    for (let i = 0; i < steps; i++) { await page.clock.runFor(50); await page.waitForTimeout(50); }
  }
  async function advance() {
    await page.clock.runFor(DT);
    await page.evaluate((dt) => {
      for (const a of document.getAnimations()) {
        if (a.playState === 'paused' || a.playState === 'idle') continue;
        if (a.playState === 'finished' && a.playbackRate >= 0) continue;
        a.currentTime = (a.currentTime ?? 0) + dt * a.playbackRate;
      }
    }, DT);
  }

  let clip = null;
  const clips = [];
  /** Start recording frames into a named clip. */
  function record(name, { dry = false } = {}) {
    const dir = path.join(out, 'raw', name);
    if (!dry) {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
    }
    clip = { name, dir, n: 0, dry };
  }
  async function snap() {
    if (!clip) return;
    clip.n++;
    if (clip.dry) return; // (a rehearsal: counted, not filmed)
    await page.screenshot({ path: path.join(clip.dir, `${String(clip.n).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 93 });
  }
  /** On camera: n frames, each one step of page time and a picture of it. */
  async function step(n = 1, each) {
    for (let i = 0; i < n; i++) {
      if (each) await each(i);
      await advance();
      await snap();
    }
  }
  /** Stop recording; encode the clip (a high-quality H.264 file next to the raw frames). */
  function cut() {
    if (!clip) return null;
    if (clip.dry) { const done = clip; clip = null; return done; }
    const file = path.join(out, `${clip.name}.mp4`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(clip.dir, '%05d.jpg'),
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '12', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file]);
    clips.push({ name: clip.name, frames: clip.n, file });
    const done = clip;
    clip = null;
    return done;
  }
  /** A still picture (for the start of a shot, or a hi-res crop). */
  async function still(name, opts = {}) {
    await page.screenshot({ path: path.join(out, `${name}.png`), ...opts });
  }
  async function close() {
    await browser.close();
    server?.close();
  }
  /** The number of frames recorded so far in the current clip (a tap made now shows from the next one). */
  const frame = () => (clip ? clip.n : 0);
  return { page, cdp, errors, freeze, thaw, idle, advance, step, record, cut, still, close, clips, DT, frame };
}

/** A touch at (x, y) in page px: down, a few frames held, up. */
export async function tapAt(rig, x, y, { hold = 3 } = {}) {
  await rig.page.touchscreen.tap(x, y);
  await rig.step(hold);
}
