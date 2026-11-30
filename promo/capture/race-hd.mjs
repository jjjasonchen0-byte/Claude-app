// The second advert's footage ("Meet in the middle", SPEC-2.md): the live site in dark mode, filmed
// at 5× and 60 frames a second so the film can fly over the city close in and slow the race down.
//   race  the route race full-bleed: everyone's streets flooding out until they meet (the status chip and
//         the counter above the map hidden: the film sets its own type), then the result's sheet rising
//   send  (30 fps) the result's sheet pulled up, "Send invite", the invite with tonight's time
// Plus start.png: the map with everyone's pins before the race.
// Usage: node race-hd.mjs              → public/captures-hd-dark/ (New York; stepped 17 ms a frame: see rig.mjs)
//        node race-hd.mjs --city sydney → public/captures-hd-sydney/ (Sydney, an Australian iPhone; 16 ms a frame)
import fs from 'node:fs';
import path from 'node:path';
import { openRig, LIVE, PHONE } from './rig.mjs';

const CITY = process.argv.includes('--city') ? process.argv[process.argv.indexOf('--city') + 1] : 'nyc';
const SYDNEY = CITY === 'sydney';
const OUT = path.resolve(`/home/user/Claude-app/promo/public/captures-hd-${SYDNEY ? 'sydney' : 'dark'}`);
fs.mkdirSync(OUT, { recursive: true });
const FPS = 60;
// Sydney: Friday 4 December 2026, 6:30 pm in Sydney; the phone Australian (dates as 4/12/2026, kilometres)
const rig = SYDNEY
  ? await openRig({ out: OUT, url: LIVE, dark: true, scale: 5, fps: FPS, dt: 16, start: '2026-12-04T18:30:00+11:00', phone: { locale: 'en-AU', lang: 'en_AU', timezoneId: 'Australia/Sydney' } })
  : await openRig({ out: OUT, url: LIVE, dark: true, scale: 5, fps: FPS });
const { page } = rig;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const meta = { city: CITY, fps: FPS, scale: 5, dt: SYDNEY ? 16 : 1000 / FPS };
const box = async (sel) => { const b = await page.locator(sel).first().boundingBox(); return b && { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };
const writeMeta = () => fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta, null, 2));
async function tilesDrawn(label) {
  for (let i = 0; i < 80; i++) {
    const left = await page.evaluate(() => [...document.querySelectorAll('.leaflet-tile')].filter((t) => !t.classList.contains('leaflet-tile-loaded')).length);
    if (!left && i > 2) return log('tiles drawn', label, i);
    await rig.idle(250);
  }
  log('tiles still drawing', label);
}
/** Two page frames per picture: 30 fps footage from the 60 fps rig. */
const step30 = async (n) => { for (let i = 0; i < n; i++) { await rig.advance(); await rig.step(1); } };

// The film draws its own words over the race: the status chip ("Finding everyone's routes… Skip Stop") and
// the counter above the map ("Longest trip: 34 min") hidden; the play button invisible but still there to tap.
// (Also, as in scenes.mjs: no map button named after a phone maker.)
await page.evaluate(() => {
  document.head.appendChild(Object.assign(document.createElement('style'), { id: 'film-hide', textContent:
    '#search-status, #flood-hud { visibility: hidden !important; } #btn-go { opacity: 0 !important; transition: none !important; }' }));
  const hide = () => { for (const a of document.querySelectorAll('a.btn')) if (/^\s*Apple Maps\s*$/.test(a.textContent)) a.remove(); };
  new MutationObserver(hide).observe(document.body, { childList: true, subtree: true });
});
// The invite's date field as an iPhone words it ("Dec 4, 2026 at 8:00 PM"), as in scenes.mjs.
await page.evaluate((au) => {
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent:
    'input[type=datetime-local]::-webkit-datetime-edit{opacity:0}input[type=datetime-local]::-webkit-calendar-picker-indicator{opacity:0}' +
    '.ios-when{position:absolute;display:flex;align-items:center;pointer-events:none;white-space:nowrap;overflow:hidden}' }));
  const say = (v) => {
    const d = new Date(v);
    if (!v || Number.isNaN(d.getTime())) return '';
    // (an iPhone's wording: "Dec 4, 2026 at 8:00 PM" in the US, "4 Dec 2026 at 8:00 pm" in Australia)
    const loc = au ? 'en-AU' : 'en-US';
    return `${d.toLocaleDateString(loc, { month: 'short', day: 'numeric', year: 'numeric' })} at ${d.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' })}`;
  };
  const tick = () => {
    for (const el of document.querySelectorAll('input[type=datetime-local]')) {
      const host = el.parentElement;
      if (!host) continue;
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      let lab = el.nextElementSibling?.classList?.contains('ios-when') ? el.nextElementSibling : null;
      if (!lab) { lab = Object.assign(document.createElement('span'), { className: 'ios-when' }); el.after(lab); }
      const cs = getComputedStyle(el);
      Object.assign(lab.style, {
        left: `${el.offsetLeft}px`, top: `${el.offsetTop}px`, width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px`,
        font: cs.font, color: cs.color, paddingLeft: cs.paddingLeft, paddingRight: cs.paddingRight, boxSizing: 'border-box',
        justifyContent: cs.textAlign === 'right' || cs.textAlign === 'end' ? 'flex-end' : cs.textAlign === 'center' ? 'center' : 'flex-start',
      });
      const text = say(el.value);
      if (lab.textContent !== text) lab.textContent = text;
    }
    requestAnimationFrame(tick);
  };
  tick();
}, SYDNEY);

// ---------------------------------------------------------------- off camera: the group
// The same fictional New York group as the first advert (scenes.mjs), in the same order (their colours
// come from it), each already on their way of travelling: You, Emily and Ryan by train, Jake by bike.
const g = SYDNEY ? {
  // Sydney: fictional people at public places round the city, chosen (capture/probe-group.mjs) so their
  // trips come out about even, as in New York: You at Bondi Junction (train), Jake in Crows Nest (bike),
  // Emily in Marrickville (train), Ryan in Balmain
  home: { address: 'Bondi Junction Station, Bondi Junction', lat: -33.8916, lon: 151.2479 },
  friends: [
    { address: 'Crows Nest, Willoughby Road', lat: -33.8263, lon: 151.2038, nickname: 'Jake', mode: 'bike' },
    { address: 'Marrickville Station, Marrickville', lat: -33.9147, lon: 151.1549, nickname: 'Emily', mode: 'transit' },
    { address: 'Balmain, Darling Street', lat: -33.8590, lon: 151.1800, nickname: 'Ryan', mode: 'transit' },
  ],
} : {
  home: { address: 'McCarren Park, Brooklyn', lat: 40.7200, lon: -73.9510 },
  friends: [
    { address: 'Broadway & West 86th Street, New York', lat: 40.7885, lon: -73.9770, nickname: 'Jake', mode: 'bike' },
    { address: 'Transmitter Park, Greenpoint, Brooklyn', lat: 40.7296, lon: -73.9603, nickname: 'Emily', mode: 'transit' },
    { address: 'Hoboken Terminal, 1 Hudson Pl, Hoboken', lat: 40.7349, lon: -74.0279, nickname: 'Ryan', mode: 'transit' },
  ],
};
meta.group = g;
await rig.idle(1500);
await page.evaluate(async (g) => {
  const { api, onUser } = window.__meet;
  await api.updateMe({ home: { ...g.home, mode: 'transit' } });
  for (const f of g.friends) await api.addPlace(f);
  const me = await api.me();
  await api.updateMe({ settings: { ...(me.user.settings || {}), travel: 'transit' } });
  onUser((await api.me()).user);
}, g);
await rig.idle(3000);
// the four of them framed as in the first advert's race (the whole screen is map once the sheet is down)
await page.evaluate((g) => {
  const m = window.__meet.map;
  const pts = [g.home, ...g.friends].map((p) => [p.lat, p.lon]);
  m.fitBounds(pts, { paddingTopLeft: [48, 200], paddingBottomRight: [48, 250], animate: false });
}, g);
await rig.idle(2500);
// the sheet pulled all the way down (the play button then shows above it)
const h = await box('#panel-handle');
await page.mouse.move(h.x, h.y);
await page.mouse.down();
for (let i = 1; i <= 14; i++) { await page.mouse.move(h.x, h.y + 520 * (1 - Math.pow(1 - i / 14, 2))); await rig.idle(17); }
await page.mouse.up();
await rig.idle(2500);
await tilesDrawn('start');
await page.evaluate(() => document.fonts.ready);
// everyone's pin, where the map shows them (app px), for the film's opening to stand its dots on
meta.pins = await page.evaluate((g) => {
  const m = window.__meet.map;
  const at = (p) => { const c = m.latLngToContainerPoint([p.lat, p.lon]); return { x: c.x, y: c.y }; };
  return { you: at(g.home), jake: at(g.friends[0]), emily: at(g.friends[1]), ryan: at(g.friends[2]) };
}, g);
meta.view = await page.evaluate(() => { const m = window.__meet.map; const c = m.getCenter(); return { lat: c.lat, lon: c.lng, zoom: m.getZoom() }; });
await rig.still('start', { type: 'png' });
log('start still', meta.pins);
writeMeta();
await rig.freeze();

// ---------------------------------------------------------------- race (60 fps)
rig.record('race');
await rig.step(12);
const go = await box('#btn-go');
meta.race = { tap: { x: go.x, y: go.y, frame: rig.frame() } };
await page.touchscreen.tap(go.x, go.y);
let f = 0;
for (; f < 2400; f++) {
  if (await page.evaluate(() => !!document.querySelector('.panel:not(.away) .pills'))) break;
  await rig.step(1);
}
meta.race.resultsAt = rig.frame();
log('race frames until results', f);
await rig.step(150); // the map settling on the spot, the sheet up
// where the meeting point ends up (app px)
meta.race.spot = await page.evaluate(() => {
  const s = document.querySelector('.meet-halo, .meet-pin, .leaflet-marker-icon.meet');
  const r = s?.getBoundingClientRect();
  return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
});
const c1 = rig.cut();
meta.frames = { race: c1.n };
log('race clip', c1.n, 'frames');
writeMeta();

// ---------------------------------------------------------------- send (30 fps): the sheet up, Send invite
rig.record('send');
await step30(10);
const hp = await box('#panel-handle');
meta.send = { pull: { x: hp.x, y: hp.y, frame: rig.frame() } };
await page.mouse.move(hp.x, hp.y);
await page.mouse.down();
const rise = hp.y - 250;
for (let i = 1; i <= 16; i++) {
  await page.mouse.move(hp.x, hp.y - rise * (1 - Math.pow(1 - i / 16, 2.2)));
  await step30(1);
}
await page.mouse.up();
meta.send.pull.to = 250;
await step30(30);
const sb = await box('[data-action=send-meet]');
if (!sb) throw new Error('no Send invite on the result: ' + (await page.textContent('#panel-body')).replace(/\s+/g, ' ').slice(0, 300));
meta.send.tapSend = { x: sb.x, y: sb.y, frame: rig.frame() };
await page.touchscreen.tap(sb.x, sb.y);
for (let i = 0; i < 60 && !(await page.$('#share-when')); i++) await step30(1);
if (!(await page.$('#share-when'))) throw new Error('the invite page did not open');
await step30(6);
await page.evaluate(() => {
  const w = document.querySelector('#share-when');
  w.value = '2026-12-04T20:00'; // (8 pm where the phone is)
  w.dispatchEvent(new Event('change', { bubbles: true }));
});
await step30(40);
meta.shareText = await page.inputValue('#share-text').catch(() => '');
const ta = await box('#share-text');
meta.send.text = ta && { x: ta.b.x, y: ta.b.y, w: ta.b.width, h: ta.b.height };
const sh = await box('[data-action=native-share]');
meta.send.shareBtn = sh && { x: sh.x, y: sh.y };
const c2 = rig.cut();
meta.frames.send = c2.n;
writeMeta();
log('send clip', c2.n, 'frames; errors:', rig.errors);
await rig.close();
