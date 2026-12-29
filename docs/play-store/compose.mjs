// Made with: node docs/play-store/capture.mjs [dir] && node docs/play-store/compose.mjs [dir]
// Google Play's pictures: five phone screenshots (2160 × 3840, 9:16: a line on top, the app in a phone below)
// and the wide "feature graphic" (1024 × 500).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const REPO = path.resolve(import.meta.dirname, '../..');
const RAW = path.join(process.argv[2] || '/tmp/meet-play', 'raw');
const RACE = process.env.RACE || '11'; // (which picture of the search: its streets well spread out)
const data = (f, t) => `data:${t};base64,${fs.readFileSync(f).toString('base64')}`;
const FRAME = data(path.join(REPO, 'promo/public/phone/pixel-frame.png'), 'image/png');
const FONT = data(path.join(REPO, 'promo/public/fonts/google-sans-flex-latin.woff2'), 'font/woff2');
const SHOTS = [
  ['1-crew', '1-crew', 'Add your <b>crew.</b>', 'By transit, by bike, by car or on foot.'],
  ['2-race', `2-race-${RACE}`, 'Everyone’s route, <b>racing.</b>', 'The streets flood out from every address.'],
  ['3-fair', '3-fair', 'Fair for <b>everyone.</b>', 'The spot where travel times are closest.'],
  ['4-places', '4-places', 'Then pick a <b>place.</b>', 'Cafés, restaurants, bars and more around it.'],
  ['5-send', '6-send', 'Send it to the <b>group.</b>', 'Your group chat, your calendar, your maps app.'],
];

/** The phone, `w` px wide, showing a screen (the frame picture: 834 × 1710, its screen at 36.2, 29.5, 760 × 1645). */
function phone(screen, w) {
  const k = w / 834;
  const pt = (760 * k) / 390; // px per app point
  return `<div class="phone" style="width:${w}px;height:${1710 * k}px">
  <div class="screen" style="left:${36.2 * k}px;top:${29.5 * k}px;width:${760 * k}px;height:${1645 * k}px;border-radius:${98.8 * k}px">
    <img src="${data(path.join(RAW, `${screen}.png`), 'image/png')}">
    <div class="sb" style="height:${44 * pt}px;padding:0 ${26 * pt}px;font-size:${14.5 * pt}px"><span>6:30</span><i style="width:${22 * pt}px;height:${22 * pt}px"></i>
      <svg width="${46 * pt}" height="${14 * pt}" viewBox="0 0 46 14"><path d="M8 13.2 0 3.3a12.4 12.4 0 0 1 16 0z"/><path d="M31 .8v12.4H18.6z"/><rect x="36" y="1.6" width="8" height="11.6" rx="1.6"/><rect x="38.4" y="0" width="3.2" height="2.4" rx=".6"/></svg></div>
    <div class="nav" style="width:${108 * pt}px;height:${4 * pt}px;bottom:${8 * pt}px;margin-left:${-54 * pt}px;border-radius:${2 * pt}px"></div>
  </div><img class="frame" src="${FRAME}"></div>`;
}
const CSS = `@font-face{font-family:GSF;font-weight:400 800;src:url(${FONT})}
html,body{margin:0;overflow:hidden}
body{font-family:GSF,sans-serif;color:#1f1f1f;position:relative}
b{color:#0b57d0;font-weight:inherit}
.phone{position:absolute;filter:drop-shadow(0 26px 40px rgba(30,50,90,.24))}
.screen{position:absolute;overflow:hidden;background:#fff}
.screen img,.frame{width:100%;height:100%;display:block}
.frame{position:absolute;inset:0}
.sb{position:absolute;inset:0 0 auto;display:flex;align-items:center;justify-content:space-between;font-weight:600}
.sb i{position:absolute;left:50%;transform:translateX(-50%);border-radius:50%;background:#000}
.nav{position:absolute;left:50%;background:#1f1f1f}`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 2 });
const draw = async (html, file, opts) => {
  await page.setContent(`<!doctype html><html><head><style>${CSS}</style></head>${html}</html>`);
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode())); });
  await page.screenshot({ path: path.join(import.meta.dirname, file), ...opts });
};
for (const [name, screen, title, sub] of SHOTS) {
  await draw(`<body style="width:1080px;height:1920px;background:radial-gradient(120% 70% at 50% 0%,#fff 0%,#eef3fc 55%,#dfe8f8 100%)">
    <h1 style="position:absolute;top:92px;left:0;right:0;margin:0;text-align:center;font:700 84px/1.05 GSF;letter-spacing:-.03em">${title}</h1>
    <p style="position:absolute;top:202px;left:0;right:0;margin:0;text-align:center;font:500 38px/1.3 GSF;color:#5b6472">${sub}</p>
    <div style="position:absolute;left:167px;top:322px">${phone(screen, 746)}</div></body>`, `screenshots/${name}.jpg`, { type: 'jpeg', quality: 90 });
}
const wide = await browser.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
await wide.setContent(`<!doctype html><html><head><style>${CSS}</style></head>
<body style="width:1024px;height:500px;background:radial-gradient(90% 130% at 18% 10%,#fff 0%,#e9f0fd 52%,#c9dcfb 100%)">
  <div style="position:absolute;left:84px;top:142px;font:800 112px/1 GSF;letter-spacing:-.045em;display:flex;align-items:baseline">meet<span style="width:25px;height:25px;border-radius:50%;background:#0b57d0;margin-left:7px"></span></div>
  <div style="position:absolute;left:90px;top:276px;font:500 35px/1.3 GSF;letter-spacing:-.01em;color:#3c4350">The fairest place<br>for everyone to meet.</div>
  <div style="position:absolute;left:596px;top:44px;transform:rotate(7deg);transform-origin:50% 30%">${phone(`2-race-${RACE}`, 322)}</div></body></html>`);
await wide.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode())); });
await wide.screenshot({ path: path.join(import.meta.dirname, 'feature-1024x500.png') });
await browser.close();
