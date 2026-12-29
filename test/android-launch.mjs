// The Android app on an Android phone (GitHub's simulated one, or a real one plugged in with USB debugging
// on): installed, opened, and used with real taps, typing and the Back button.
//   MEET_SITE=http://localhost:3999 node scripts/build-app.mjs && npx cap sync android
//   (cd android && ./gradlew assembleDebug) && node test/android-phone.mjs [--shots dir]
// The app talks to a Meet server started here; map tiles, addresses, routes and places come from the real
// free services, so the search is one real search.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const WAY = process.argv[2] || 'A';
const APP = 'app.meetfair.meet', PORT = 3999, DEVTOOLS = 9333;
const at = process.argv.indexOf('--shots');
const dir = at > 0 ? process.argv[at + 1] : path.join(os.tmpdir(), 'meet-android');
fs.mkdirSync(dir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...args) => execFileSync('adb', args, { maxBuffer: 1 << 28, timeout: 90000 });
const sh = (cmd) => adb('shell', cmd).toString().trim();

// ---- the app's page, through its debugging port ------------------------------
let ws, nextId = 0;
const waiting = new Map();
const problems = [];
async function connect() {
  ws?.close();
  for (let i = 0; i < 60; i++) {
    try {
      const pid = sh(`pidof ${APP}`);
      adb('forward', `tcp:${DEVTOOLS}`, `localabstract:webview_devtools_remote_${pid}`);
      const page = (await (await fetch(`http://localhost:${DEVTOOLS}/json`)).json()).find((p) => p.type === 'page' && p.url.startsWith('https://localhost'));
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
        ws.onmessage = ({ data }) => {
          const m = JSON.parse(data);
          if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); }
          if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
        };
        await cdp('Runtime.enable');
        return;
      }
    } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('the app’s page never came up');
}
const cdp = (method, params = {}) => new Promise((ok, no) => {
  const id = ++nextId;
  const t = setTimeout(() => { waiting.delete(id); no(new Error(`no answer from the page: ${method}`)); }, 15000);
  waiting.set(id, (m) => { clearTimeout(t); if (m.error) no(new Error(m.error.message)); else ok(m.result); });
  ws.send(JSON.stringify({ id, method, params }));
});
async function ev(expression) {
  const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function until(expression, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await ev(expression).catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`waited ${ms / 1000}s for: ${expression}`);
    await sleep(150);
  }
}
const seen = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || e.closest('[hidden]')) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()`;

// ---- the phone ---------------------------------------------------------------
const shot = (name) => fs.writeFileSync(path.join(dir, `${name}.png`), adb('exec-out', 'screencap', '-p'));
/** Where the page starts on the screen (px): the phone's bars may keep it off the edges. */
function pageAt() {
  const lines = sh(`dumpsys activity ${APP}`).split('\n');
  let i = lines.findIndex((l) => /CapacitorWebView\{/.test(l));
  let x = 0, y = 0, depth = Infinity;
  for (; i >= 0; i--) {
    const m = lines[i].match(/^(\s*)\S+\{\S+ \S+ \S+ (-?\d+),(-?\d+)-/);
    if (!m) { if (depth < Infinity) break; continue; }
    if (m[1].length < depth) { depth = m[1].length; x += +m[2]; y += +m[3]; }
  }
  return { x, y };
}
/** Google's own screens (offers to sign in) can come up over the app on a new phone: past them. */
async function ours() {
  const other = front();
  if (!/^com\.google\.android\.gms\//.test(other)) return;
  console.log(`       (${other} came up over Meet)`);
  await tapPhone('Skip', 3);
  if (!inFront()) { sh(`am start -n ${APP}/.MainActivity`); await sleep(1500); }
}
/** Tap a part of the page: once it has stopped moving and is on top there (as a person would). */
async function tap(sel, wait = 700) {
  const at = `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const top = document.elementFromPoint(x, y); return r.width && top && (e.contains(top) || top.contains(e)) ? { x, y, k: devicePixelRatio } : null; })()`;
  await ours();
  let r = null;
  for (const end = Date.now() + 15000; ;) {
    const now = await ev(at).catch(() => null);
    if (now && r && now.x === r.x && now.y === r.y) break;
    r = now;
    if (Date.now() > end) throw new Error(`nothing to tap: ${sel}`);
    await sleep(250);
  }
  const o = pageAt();
  sh(`input tap ${Math.round(o.x + r.x * r.k)} ${Math.round(o.y + r.y * r.k)}`);
  await sleep(wait);
}
const type = async (text) => { sh(`input text '${text.replaceAll(' ', '%s')}'`); await sleep(400); };
const back = async () => { sh('input keyevent KEYCODE_BACK'); await sleep(900); };
const front = () => sh('dumpsys activity activities').match(/(?:topResumedActivity|mResumedActivity|ResumedActivity)[=:].*?\s(\S+\/\S+)/)?.[1] || '';
const inFront = () => front().startsWith(`${APP}/`);
/** Is the page what's on the screen, not the launch picture still (its plain colour, a third of the way down)? */
function pageShows() {
  const raw = adb('exec-out', 'screencap'), w = raw.readUInt32LE(0), h = raw.readUInt32LE(4), head = raw.length - w * h * 4;
  const dot = (x, y) => [...raw.subarray(head + (Math.round(y * h) * w + Math.round(x * w)) * 4).subarray(0, 3)];
  const launch = dot(0.02, 0.3), plain = [[0.5, 0.3], [0.3, 0.35], [0.7, 0.35], [0.5, 0.75], [0.2, 0.65]].every(([x, y]) => dot(x, y).every((c, i) => Math.abs(c - launch[i]) < 4));
  return !plain;
}
/** What the phone and the page know about the app opening, for when it goes wrong. */
async function tellOpening() {
  console.log('       page:', JSON.stringify(await ev(`(async () => { let n = 0; const t = performance.now(); const count = () => { n++; requestAnimationFrame(count); }; requestAnimationFrame(count); await new Promise((r) => setTimeout(r, 2000)); return { frames: n, launch: typeof window.MeetLaunch, shown: typeof window.MeetLaunch?.shown, cls: document.documentElement.className, vis: document.visibilityState, tour: !!document.querySelector('.tour'), taps: window.__taps }; })()`).catch((e) => e.message)));
  console.log(sh('dumpsys window windows | grep -E "Window #|mDrawState|isOnScreen" | head -60'));
  console.log(sh(`dumpsys activity ${APP} | grep -A14 "DecorView" | head -30`));
  console.log(sh(`logcat -d -v time | grep -iE " (I|W|E)/(Meet|Capacitor|ActivityTaskManager|WindowManager|ShellStartingWindow|SplashScreen|ActivityThread|ViewRootImpl|OpenGLRenderer|HWUI|chromium|cr_)|splash|starting window" | grep -iE "meet|splash|starting|E/|Davey" | tail -70`));
}
const keyboardUp = () => /mInputShown=true/.test(sh('dumpsys input_method'));
/** Open the app, filmed. */
async function open(name, seconds = 20) {
  const film = spawn('adb', ['shell', 'screenrecord', '--size', '720x1600', '--bit-rate', '12000000', '--time-limit', `${seconds}`, `/sdcard/${name}.mp4`]);
  const done = new Promise((r) => film.on('exit', r));
  await sleep(1500);
  sh(`am start -n ${APP}/.MainActivity --es try ${WAY}`);
  await connect();
  return async () => { await done; adb('pull', `/sdcard/${name}.mp4`, path.join(dir, `${name}.mp4`)); };
}
/** A button of the phone's own (not the page's), by its words. */
async function tapPhone(words, tries = 12) {
  for (let i = 0; i < tries; i++) {
    try {
      sh('uiautomator dump /sdcard/ui.xml');
      const m = sh('cat /sdcard/ui.xml').match(new RegExp(`text="${words}"[^>]*?bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`, 'i'));
      if (m) { sh(`input tap ${(+m[1] + +m[3]) >> 1} ${(+m[2] + +m[4]) >> 1}`); await sleep(1200); return true; }
    } catch { /* the screen was still moving */ }
    await sleep(500);
  }
  return false;
}

const server = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_FILE: path.join(os.tmpdir(), `meet-android-${Date.now()}.json`) }, stdio: 'ignore' });
try {
  adb('wait-for-device');
  adb('reverse', `tcp:${PORT}`, `tcp:${PORT}`);
  sh('settings put system screen_off_timeout 1800000');
  sh('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard');
  adb('install', '-r', 'android/app/build/outputs/apk/debug/app-debug.apk');
  sh('logcat -c');
  for (let i = 1; i <= 2; i++) {
    if (i > 1) { sh(`pm clear ${APP}`); await sleep(1500); }
    const film = await open(`try-${i}`);
    await film();
    await until(seen('.tour.on'), 30000).catch(() => console.log('no tour'));
    await sleep(3000);
    const ok = pageShows();
    if (i === 1) { shot('first'); console.log('page:', JSON.stringify(await ev(`performance.now()`))); }
    console.log(`RESULT ${WAY} opening ${i}: ${ok ? 'shows' : 'STUCK'}`);
    if (ok) continue;
    shot(`stuck-${i}`);
    await ev('MeetLaunch.probe("copy")'); await sleep(2500);
    console.log(sh('dumpsys SurfaceFlinger --list | grep -iE "meet|splash" | head -40'));
    const sf = sh('dumpsys SurfaceFlinger').split('\n');
    console.log(sf.filter((l) => /meetfair|Splash Screen/i.test(l)).slice(0, 60).join('\n').slice(0, 9000));
    for (const what of ['page', 'pause', 'hide', 'gone', 'detach']) {
      await ev(`MeetLaunch.probe("${what}")`); await sleep(3000);
      console.log(`RESULT ${WAY} opening ${i} after ${what}: ${pageShows() ? 'shows' : 'STUCK'}`);
    }
    await ev(`document.querySelector('.tour-skip')?.click()`); await sleep(2500);
    console.log(`RESULT ${WAY} opening ${i} after the page changed: ${pageShows() ? 'shows' : 'STUCK'}`);
    await ev('MeetLaunch.probe("copy")'); await sleep(2500);
    sh('input keyevent KEYCODE_HOME'); await sleep(2500); sh(`am start -n ${APP}/.MainActivity`); await sleep(3500);
    console.log(`RESULT ${WAY} opening ${i} after home and back: ${pageShows() ? 'shows' : 'STUCK'}`);
  }
  console.log(sh('logcat -d -v time | grep -iE "/Meet |splash|BLAST|BufferQueue|SurfaceFlinger|Transaction|starting window|chromium|cr_|EGL|gralloc|/Meet" | grep -v font_unique | head -150'));
} finally { ws?.close(); server.kill(); }
process.exit(0);
