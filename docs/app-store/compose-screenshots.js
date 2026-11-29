// Made with: node docs/app-store/compose-screenshots.js (from the advert's captured frames, promo/public/captures/raw; writes PNGs here, saved as JPEG).
// App Store screenshots (6.9-inch iPhone, 1290 × 2796): a line on top, the app in an iPhone below.
const { chromium } = require('playwright');
const fs = require('fs');
const CAP = '/home/user/Claude-app/promo/public/captures/raw';
const FONTS = '/home/user/Claude-app/promo/node_modules/@fontsource/inter/files';
const font = (w) => fs.readFileSync(`${FONTS}/inter-latin-${w}-normal.woff2`).toString('base64');
const data = (f, t) => `data:${t};base64,${fs.readFileSync(f).toString('base64')}`;
const FRAME = data('/home/user/Claude-app/promo/public/phone/frame.png', 'image/png');
const SHOTS = [
  ['1-crew', 'modes/00076.jpg', 'Add your <b>crew.</b>', 'On the subway, on a bike, in a car or on foot.'],
  ['2-race', 'go/00181.jpg', 'Everyone’s route, <b>racing.</b>', 'The streets flood out from every address.'],
  ['3-fair', 'go/00271.jpg', 'Fair for <b>everyone.</b>', 'The spot where travel times are closest.'],
  ['4-place', 'places/00026.jpg', 'Then pick a <b>place.</b>', 'Cafés, restaurants, bars and more around it.'],
  ['5-send', 'places/00276.jpg', 'Send it to the <b>group.</b>', 'Your group chat, your calendar, your maps app.'],
];
// The frame image: 1350 × 2798, its screen at (67.6, 57.5), 1216 × 2632, corners 170.
const K = 0.79, FW = 1350 * K, FH = 2798 * K, SX = 67.63 * K, SY = 57.47 * K, SW = 1216 * K, SH = 2632 * K, SR = 170 * K;
const PT = SW / 390; // screen px per app point
const status = `<div class="sb" style="height:${50 * PT}px">
  <span class="t">9:41</span><span class="isl"></span>
  <span class="ic"><svg width="${18 * PT}" height="${12 * PT}" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
  <svg width="${16 * PT}" height="${12 * PT}" viewBox="0 0 16 12"><path d="M8 2.2c2.6 0 5 1 6.8 2.7l1.2-1.3A11.4 11.4 0 0 0 8 .4 11.4 11.4 0 0 0 0 3.6l1.2 1.3A9.6 9.6 0 0 1 8 2.2zm0 3.6c1.6 0 3.1.6 4.3 1.7l1.2-1.3A8 8 0 0 0 8 4a8 8 0 0 0-5.5 2.2l1.2 1.3A6.2 6.2 0 0 1 8 5.8zm0 3.5c.7 0 1.3.3 1.8.7L8 12 6.2 10c.5-.4 1.1-.7 1.8-.7z"/></svg>
  <svg width="${27 * PT}" height="${13 * PT}" viewBox="0 0 27 13"><rect x=".5" y=".5" width="23" height="12" rx="3.8" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="20" height="9" rx="2.5"/><path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2z" opacity=".45"/></svg></span></div>`;
const page = (shot, title, sub) => `<!doctype html><html><head><style>
@font-face{font-family:Inter;font-weight:500;src:url(data:font/woff2;base64,${font(500)})}
@font-face{font-family:Inter;font-weight:600;src:url(data:font/woff2;base64,${font(600)})}
@font-face{font-family:Inter;font-weight:800;src:url(data:font/woff2;base64,${font(800)})}
html,body{margin:0;width:1290px;height:2796px;overflow:hidden}
body{background:radial-gradient(120% 70% at 50% 0%,#ffffff 0%,#eef2fb 55%,#e4ebf8 100%);font-family:Inter;color:#0b0b10;position:relative}
h1{margin:0;position:absolute;top:150px;left:0;right:0;text-align:center;font:800 104px/1.05 Inter;letter-spacing:-0.045em}
h1 b{color:#0a84ff;font-weight:800}
p{margin:0;position:absolute;top:290px;left:0;right:0;text-align:center;font:500 46px/1.3 Inter;letter-spacing:-0.02em;color:rgba(11,11,16,.58)}
.phone{position:absolute;left:${(1290 - FW) / 2}px;top:470px;width:${FW}px;height:${FH}px;filter:drop-shadow(0 40px 60px rgba(30,50,90,.22))}
.screen{position:absolute;left:${SX}px;top:${SY}px;width:${SW}px;height:${SH}px;border-radius:${SR}px;overflow:hidden;background:#fff}
.screen img{width:100%;height:100%;display:block}
.frame{position:absolute;inset:0;width:100%;height:100%}
.sb{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;justify-content:space-between;padding:0 ${30 * PT}px 0 ${44 * PT}px;color:#000}
.sb .t{font:600 ${17 * PT}px/1 Inter;letter-spacing:-0.01em;margin-top:${4 * PT}px}
.sb .ic{display:flex;gap:${6 * PT}px;align-items:center;margin-top:${4 * PT}px}
.sb svg{fill:currentColor}
.isl{position:absolute;left:50%;top:${11 * PT}px;width:${125 * PT}px;height:${36 * PT}px;margin-left:${-62.5 * PT}px;border-radius:${18 * PT}px;background:#000}
</style></head><body>
<h1>${title}</h1><p>${sub}</p>
<div class="phone"><div class="screen"><img src="${data(`${CAP}/${shot}`, 'image/jpeg')}">${status}</div><img class="frame" src="${FRAME}"></div>
</body></html>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1290, height: 2796 }, deviceScaleFactor: 1 });
  for (const [name, shot, title, sub] of SHOTS) {
    await p.setContent(page(shot, title, sub));
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(150);
    await p.screenshot({ path: `${name}.png` });
  }
  await b.close();
})();
