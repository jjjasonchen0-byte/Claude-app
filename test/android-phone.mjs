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
/** Addresses to pick from. (The free address service may not answer the first time: Meet says so, and to type again.) */
async function suggested(sel) {
  const some = `document.querySelectorAll(${JSON.stringify(sel)}).length > 0`;
  for (let i = 0; i < 2; i++) {
    await until(`${some} || !!document.querySelector('.suggestions:not([hidden]) .failed')`, 20000);
    if (await ev(some)) return;
    console.log('       (the address search didn’t load: typing again)');
    await sleep(3000);
    await type(' ');
  }
  await until(some, 20000);
}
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
  sh(`am start -n ${APP}/.MainActivity`);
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

// ---- run -----------------------------------------------------------------------
const server = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_FILE: path.join(os.tmpdir(), `meet-android-${Date.now()}.json`) }, stdio: 'inherit' });
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${what}`); if (!ok) failed++; };
/** One part of the walk through the app: a part that breaks is noted, and the next still runs. */
async function part(name, fn) {
  console.log(`\n${name}`);
  try { await fn(); } catch (err) { check(false, err.message.split('\n')[0]); try { shot(`failed-${name.replace(/\W+/g, '-').toLowerCase()}`); } catch { /* no picture */ } }
}

try {
  adb('wait-for-device');
  adb('reverse', `tcp:${PORT}`, `tcp:${PORT}`);
  sh('settings put secure show_ime_with_hard_keyboard 1');
  sh('settings put system screen_off_timeout 1800000');
  sh('cmd uimode night no');
  sh('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard');
  try { adb('emu', 'geo', 'fix', '151.2073', '-33.8732'); } catch { /* a real phone: where it is */ }
  try { adb('uninstall', APP); } catch { /* not there */ }
  adb('install', '-r', 'android/app/build/outputs/apk/debug/app-debug.apk');
  sh('logcat -c');
  console.log(`Android ${sh('getprop ro.build.version.release')} (API ${sh('getprop ro.build.version.sdk')}), ${sh('dumpsys webviewupdate | grep "Current WebView"')}`);

  await part('Opening for the first time', async () => {
    const film = await open('open-first');
    await film(); // (filming slows a simulated phone a lot: done before anything is tapped)
    await until(seen('#screen-home .wordmark-xl'));
    await until('!document.documentElement.classList.contains("launching")', 8000);
    check(await ev('document.documentElement.classList.contains("android")'), 'Android’s look');
    check(await ev('window.Capacitor.getPlatform() === "android"'), 'inside the app');
    await until(seen('.tour.on'), 10000);
    await sleep(900);
    const visible = pageShows();
    check(visible, 'the page is what is on the screen');
    if (!visible) await tellOpening();
    await ev(`window.__taps = []; for (const k of ['pointerdown', 'pointerup', 'pointercancel', 'contextmenu', 'click']) addEventListener(k, (e) => window.__taps.push(k + ' ' + Math.round(e.timeStamp) + ' at ' + Math.round(performance.now()) + ' ' + e.target.className), true)`);
    shot('01-tutorial');
    const edges = await ev('({ w: innerWidth, h: innerHeight, sh: screen.height, k: devicePixelRatio, top: getComputedStyle(document.querySelector(".tour")).paddingTop, bottom: getComputedStyle(document.querySelector(".tour")).paddingBottom })');
    console.log('      page', JSON.stringify(edges), 'at', JSON.stringify(pageAt()));
    const bar = pageAt().y / edges.k + parseFloat(edges.top);
    check(bar >= 20, `kept clear of the status bar (${bar.toFixed(0)} px)`);
    await tap('.tour-skip');
    const gone = await until(`!document.querySelector('.tour')`, 4000).catch(() => false);
    if (!gone) { await tellOpening(); await tap('.tour-skip'); }
    check(await until(`!document.querySelector('.tour')`, 4000).catch(() => false), `the tutorial skipped${gone ? '' : ' (at the second tap)'}`);
    shot('02-start');
  });

  await part('Typing an address', async () => {
    await tap('#home-input', 1800);
    check(keyboardUp(), 'the keyboard is up');
    const k = await ev('({ kb: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--kb")) || 0, h: innerHeight, box: document.querySelector("#home-input").getBoundingClientRect().bottom, vv: visualViewport.height, y: scrollY })');
    console.log('      ', JSON.stringify(k));
    check(k.kb > 150, `the page knows how tall it is (${k.kb} px)`);
    check(k.box < k.h - k.kb, 'the box is above it');
    await type('Town Hall Station Sydney');
    await suggested('#home-search .suggestions li[data-i]');
    await sleep(500);
    shot('03-typing');
    const list = await ev('document.querySelector("#home-search .suggestions").getBoundingClientRect().bottom');
    check(list <= k.h - k.kb + 1, `the suggestions are above the keyboard (${list.toFixed(0)} of ${k.h - k.kb})`);
    await tap('#home-search .suggestions li[data-i]', 2500);
    await until(seen('.person'));
    check(!keyboardUp(), 'the keyboard has gone');
    if (await ev(seen('.tour.on'))) await tap('.tour-skip');
    await sleep(2500);
    shot('04-map');
  });

  await part('Adding people', async () => {
    for (const [i, [where, who]] of [['Newtown Station Sydney', 'Sam'], ['Bondi Junction Station', 'Jo']].entries()) {
      await tap('#add-search input', 1800);
      if (i === 0) {
        check(keyboardUp(), 'the keyboard is up');
        shot('05-adding');
      }
      await type(where);
      await suggested('#add-search .suggestions li[data-i]:not(.saved)');
      await sleep(400);
      if (i === 0) shot('06-suggestions');
      await tap('#add-search .suggestions li[data-i]:not(.saved)', 1200);
      await type(who);
      if (i === 0) shot('07-name');
      sh('input keyevent KEYCODE_ENTER');
      await until(`[...document.querySelectorAll('.person .p-name')].some((e) => e.textContent.includes('${who}'))`);
      await sleep(700);
    }
    // (Back while the keyboard is still on its way out would be Meet's, and leave it.)
    for (let i = 0; i < 20 && keyboardUp(); i++) await sleep(300);
    await tap('#add-search input', 1800);
    check(keyboardUp(), 'the keyboard is up again');
    await back();
    check(!keyboardUp() && inFront(), `Back puts the keyboard away, and stays in Meet (${front()})`);
    await sleep(1200);
    check(await ev(`!document.querySelector('#panel.typing')`), 'and who is meeting is in sight again');
    shot('08-people');
  });

  await part('Back in the menus', async () => {
    await tap('#btn-menu');
    await until(seen('#top-menu [data-open=settings]'));
    shot('09-menu');
    await tap('#top-menu [data-open=settings]', 900);
    check(await ev(seen('#drawer')), 'Settings is open');
    shot('10-settings');
    await back();
    check(!(await ev(seen('#drawer'))) && inFront(), 'Back closes Settings and stays in Meet');
    await tap('#btn-menu');
    await back();
    check(!(await ev(seen('#top-menu'))) && inFront(), 'Back closes the menu');
  });

  await part('A search', async () => {
    await tap('#btn-go', 1500);
    shot('11-searching');
    await until(seen('.panel:not(.away) .pills'), 90000);
    await sleep(2500);
    shot('12-found');
  });

  await part('A place, the maps apps, sharing and the calendar', async () => {
    await until(seen('#panel-body [data-action=group]'), 40000);
    await ev(`document.querySelector('#panel-body [data-action=group]').scrollIntoView({ block: 'center' })`);
    await sleep(400);
    await tap('#panel-body [data-action=group]', 1500);
    await until(seen('#panel-body .poi'));
    shot('13-list');
    await tap('#panel-body .poi', 2500);
    await until(seen('[data-action=choose]'));
    shot('14-place');
    await ev(`document.querySelector('[data-action=open-maps]').scrollIntoView({ block: 'center' })`);
    await sleep(400);
    await tap('[data-action=open-maps]', 900);
    shot('14b-maps-apps');
    await back();
    check(!(await ev(seen('.choice'))) && await ev(seen('[data-action=choose]')) && inFront(), 'Back closes the choice of maps apps');
    await ev(`document.querySelector('[data-action=choose]').scrollIntoView({ block: 'center' })`);
    await tap('[data-action=choose]', 1500);
    await until(seen('#share-text'));
    shot('15-share');
    await ev(`document.querySelector('[data-action=calendar]').scrollIntoView({ block: 'center' })`);
    await sleep(400);
    await tap('[data-action=calendar]', 3500);
    const asked = sh('logcat -d -s ActivityTaskManager:I').split('\n').filter((l) => /android\.intent\.action\.INSERT/.test(l)).pop() || '';
    console.log('      ', asked.replace(/^.*?START/, 'START').slice(0, 220), '→', front());
    check(!!asked, 'Add to calendar asks the phone’s calendar');
    shot('16-calendar');
    for (let i = 0; i < 4 && !inFront(); i++) await back();
    if (!inFront()) { sh(`am start -n ${APP}/.MainActivity`); await sleep(1200); }
    await ev(`document.querySelector('[data-action=native-share]').scrollIntoView({ block: 'center' })`);
    await sleep(400);
    await tap('[data-action=native-share]', 3000);
    shot('17-share-sheet');
    check(!inFront() || /ChooserActivity|resolver/i.test(sh('dumpsys activity activities')), `the phone’s share sheet (${front()})`);
    await back();
    check(inFront(), 'Back closes it');
    // All the way back out: the place, its list, the results, who is meeting, and out of Meet.
    const steps = [];
    for (let i = 0; i < 7 && inFront(); i++) {
      steps.push(await ev(`document.querySelector('#share-text') ? 'share' : document.querySelector('[data-action=choose]') ? 'place' : document.querySelector('#panel-body .poi') ? 'list' : document.querySelector('#panel-body .pills') ? 'results' : document.querySelector('.person') ? 'people' : '?'`));
      await back();
    }
    console.log('      ', steps.join(' → '), '→', front());
    check(steps[0] === 'share' && steps.at(-1) === 'people' && !inFront(), 'Back goes a page at a time, then leaves Meet');
    sh(`am start -n ${APP}/.MainActivity`);
    await sleep(1500);
    check(inFront() && await ev(seen('.person')), 'opened again, it is as it was');
  });

  await part('Your location', async () => {
    await ev(`document.querySelector('#btn-home').click()`);
    await until(seen('#home-locate'));
    await sleep(900);
    await tap('#home-locate', 2000);
    shot('18-location-asked');
    check(await tapPhone('While using the app'), 'the phone asks first');
    await until('!document.querySelector("#screen-main").hidden && !document.querySelector("#screen-home:not([hidden])")', 25000);
    await sleep(3000);
    shot('19-located');
    check(true, 'and the map opens where you are');
  });

  await part('Opening again', async () => {
    sh(`am force-stop ${APP}`);
    await sleep(1500);
    await (await open('open-again'))();
    await until(seen('.person'), 20000);
    await until('!document.documentElement.classList.contains("launching")', 8000);
    check(pageShows(), 'onto the map, with everyone still there');
    console.log(sh('logcat -d -v time -s Meet:I').split('\n').map((l) => `       ${l}`).join('\n'));
  });

  await part('Opening again, in the dark', async () => {
    sh('cmd uimode night yes');
    sh(`am force-stop ${APP}`);
    await sleep(1500);
    await (await open('open-again-dark'))();
    await until(seen('.person'), 20000);
    await until('!document.documentElement.classList.contains("launching")', 8000);
    await sleep(2500);
    shot('20-dark-map');
    check(await ev('matchMedia("(prefers-color-scheme: dark)").matches'), 'dark, as the phone is');
    await tap('#btn-menu');
    await tap('#top-menu [data-open=settings]', 900);
    shot('21-dark-settings');
    await back();
    sh('cmd uimode night no');
  });

  check(problems.length === 0, `no errors on the page${problems.length ? `: ${[...new Set(problems)].slice(0, 5).join(' | ')}` : ''}`);
  const crash = sh('logcat -d -b crash').split('\n').filter((l) => l.includes(APP));
  check(crash.length === 0, `no crash${crash.length ? `: ${crash.slice(0, 3).join(' | ')}` : ''}`);
} catch (err) {
  console.error(err);
  failed++;
} finally {
  try { fs.writeFileSync(path.join(dir, 'log.txt'), adb('logcat', '-d')); } catch { /* no phone */ }
  ws?.close();
  server.kill();
}
console.log(failed ? `\n${failed} failed` : '\nAll fine');
process.exit(failed ? 1 : 0);
