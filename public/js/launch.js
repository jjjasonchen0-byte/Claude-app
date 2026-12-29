// The app opening, in the phone app. While the app starts the phone shows its launch screen: the Meet
// icon in the middle (on an iPhone ios/App/App/Base.lproj/LaunchScreen.storyboard, the Splash picture; on
// Android AppTheme.NoActionBarLaunch in android/app/src/main/res/values/styles.xml). The page's first
// frame is that same picture (#launch, put in by index.html: the icon cut out of it, as big and in the same
// place), so the moment the phone hands over to the page can't be seen. Then the icon becomes the page. On
// the way to the start screen its "m." flies up into the logo and the dot spells out the rest of "meet" as
// the address bar comes up; on the way to the map (someone who has been before) the map opens out of the
// middle of the icon in a widening circle. On the website none of this happens.
import { hideSplash } from './native.js';

const root = document.documentElement;
const $ = (s) => document.querySelector(s);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// (Android draws nothing of the page while its launch screen is up, so there may be no next frame to wait for.)
const frame = () => Promise.race([new Promise((r) => requestAnimationFrame(() => r())), wait(100)]);
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Is the app opening now (the icon still showing, or turning into the page)? */
export const launching = () => root.classList.contains('launching');
let finished;
/** Settles when the opening is over: at once where there is none. */
export const launched = new Promise((r) => { finished = r; });
if (!launching()) finished();

// Where the "m" is in the icon picture, as shares of its size (from the Splash picture's own pixels).
const M = { left: 107 / 452, right: 309 / 452, top: 157 / 452, bottom: 294 / 452 };

let handed = null;
/** Once the page's first frame shows the icon, the phone's launch screen goes, at once (the two look the same). */
export function handOver() {
  if (!launching()) return Promise.resolve();
  window.__launch = true; // (index.html's stand-by: the app has started)
  handed ||= (async () => {
    // (Android with an older web engine: the page starts below the status bar, so the middle of the screen is off its own.)
    const off = window.MeetLaunch?.offset?.() || 0;
    if (off) $('#launch')?.style.setProperty('--dy', `${off}px`);
    await $('#launch img')?.decode().catch(() => {});
    await frame();
    await frame();
    hideSplash();
    // (Android: the page draws only from here on, so its app keeps the picture up until the page has.)
    if (window.MeetLaunch?.shown) await Promise.race([new Promise((r) => { window.meetLaunched = r; window.MeetLaunch.shown(); }), wait(6000)]);
  })();
  return handed;
}

function end(anims = []) {
  root.classList.remove('launching');
  $('#launch')?.remove();
  for (const a of anims) a.cancel();
  finished();
}

/** Into the start screen: the icon's "m." becomes the logo, the dot spelling out the rest; the address bar comes up. */
export async function intoStart() {
  if (!launching()) return;
  await handOver();
  const real = $('#screen-home .wordmark-xl'), overlay = $('#launch'), tile = $('#launch img'), bg = $('#launch .launch-bg');
  if (reduced() || !real || !tile) return end();
  // The logo as it ends up, the letters after the "m" folded away to begin with (the dot next to the "m").
  const r = real.getBoundingClientRect();
  const word = document.createElement('div');
  word.className = 'wordmark wordmark-xl launch-word';
  word.innerHTML = 'm<span class="eet">eet</span><i></i>';
  word.style.left = `${r.left}px`;
  word.style.top = `${r.top}px`;
  overlay.append(word);
  const eet = word.querySelector('.eet');
  eet.style.width = '0px';
  const eetWidth = Math.max(0, r.width - word.getBoundingClientRect().width);
  // Its "m" (where the letter's ink is, its middle and height) and the icon's: the icon is carried and
  // shrunk to put its "m" on the logo's, the logo coming from where the icon's is, and the one fades into
  // the other on the way.
  const style = getComputedStyle(word);
  const pen = document.createElement('canvas').getContext('2d');
  pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const ink = pen.measureText('m');
  const base = word.querySelector('i').getBoundingClientRect().bottom; // (the dot sits on the line)
  const to = {
    x: r.left + (ink.actualBoundingBoxRight - ink.actualBoundingBoxLeft) / 2,
    y: base + (ink.actualBoundingBoxDescent - ink.actualBoundingBoxAscent) / 2,
    h: ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent,
  };
  const t = tile.getBoundingClientRect();
  const from = { x: t.left + (t.width * (M.left + M.right)) / 2, y: t.top + (t.height * (M.top + M.bottom)) / 2, h: t.height * (M.bottom - M.top) };
  const k = to.h > 0 ? to.h / from.h : 0.75, dx = to.x - from.x, dy = to.y - from.y;
  tile.style.transformOrigin = `${from.x - t.left}px ${from.y - t.top}px`;
  word.style.transformOrigin = `${to.x - r.left}px ${to.y - r.top}px`;
  const fly = { duration: 640, easing: 'cubic-bezier(0.5, 0, 0.12, 1)', fill: 'both' };
  const anims = [
    tile.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${k})` }], fly),
    word.animate([{ transform: `translate(${-dx}px, ${-dy}px) scale(${1 / k})` }, { transform: 'none' }], fly),
    word.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 110, fill: 'both' }),
    tile.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, delay: 210, fill: 'both' }),
    word.querySelector('i').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 210, fill: 'both' }), // (one dot turning into the other)
    bg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 440, delay: 150, easing: 'ease-in-out', fill: 'both' }),
    eet.animate([{ width: '0px' }, { width: `${eetWidth}px` }], { duration: 560, delay: 430, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'both' }),
  ];
  // The address bar and the note at the foot come up as the logo settles.
  [$('#home-search'), $('#screen-home .home-legal')].filter(Boolean).forEach((el, i) => el.animate(
    [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }],
    { duration: 560, delay: 520 + i * 100, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' },
  ));
  await Promise.all(anims.map((a) => a.finished)).catch(() => {});
  end(anims);
}

/** Into the map: it opens out of the middle of the icon in a widening circle. `ready`: the map drawn (not waited for long). */
export async function intoMap(ready) {
  if (!launching()) return;
  await handOver();
  const overlay = $('#launch'), tile = $('#launch img');
  if (reduced() || !tile) return end();
  await Promise.race([ready, wait(400)]);
  const t = tile.getBoundingClientRect();
  const x = t.left + t.width / 2, y = t.top + t.height / 2;
  const W = window.innerWidth, H = window.innerHeight;
  const R = Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) + 2;
  const anims = [tile.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(1.5)', opacity: 0 }], { duration: 420, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' })];
  const D = 620, t0 = performance.now();
  await new Promise((done) => {
    const step = (now) => {
      const p = Math.min(1, (now - t0) / D);
      const e = p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
      const r = e * R, f = (n) => n.toFixed(1);
      overlay.style.clipPath = `path(evenodd, "M0 0H${W}V${H}H0Z M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z")`;
      if (p < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  });
  end(anims);
}
