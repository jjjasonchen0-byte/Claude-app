// Made with: node docs/play-store/capture.mjs [dir] (writes the raw screens; compose.mjs makes the store's pictures of them).
// Meet's Android look on a phone-sized page, from the live site: four fictional people at public places in New
// York, one real search, then the spot, the places around it and the invite.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const REPO = path.resolve(import.meta.dirname, '../..');
const OUT = process.argv[2] || '/tmp/meet-play';
fs.rmSync(path.join(OUT, 'raw'), { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'raw'), { recursive: true });
const SITE = 'https://meet-hhdt.onrender.com/?look=android';
const EVENING = new Date(process.env.EVENING || '2026-12-29T18:30:00-05:00'); // (timetables only reach a few weeks ahead)

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' } });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, timezoneId: 'America/New_York', locale: 'en-US' });
await ctx.addInitScript(() => { try { localStorage.setItem('meet-tour', 'done'); } catch { /* none */ } });
// (Google's fonts aren't reachable from the build machine: the same files, from the repository.)
const css = "@font-face{font-family:'Google Sans Flex';font-weight:400 800;src:url(https://fonts.gstatic.com/local.woff2) format('woff2')}";
await ctx.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ body: css, contentType: 'text/css' }));
await ctx.route('https://fonts.gstatic.com/**', (r) => r.fulfill({ path: path.join(REPO, 'promo/public/fonts/google-sans-flex-latin.woff2'), contentType: 'font/woff2', headers: { 'access-control-allow-origin': '*' } }));
// ("Now" is that evening for the routes too.)
await ctx.route(/\/api\/(directions|transit\/reach|checktimes)\?/, (r) => {
  const u = new URL(r.request().url());
  if (!u.searchParams.has('time')) u.searchParams.set('time', new Date(EVENING.getTime() + 60000).toISOString());
  r.continue({ url: u.toString() });
});
// (No chains in the store's pictures: they're other companies' names.) The places: the same OpenStreetMap question to a public mirror, when the build machine can't reach the first server.
await ctx.route('https://overpass-api.de/api/interpreter', async (r) => {
  const res = await fetch('https://overpass.private.coffee/api/interpreter', { method: 'POST', body: r.request().postData(), headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'Mozilla/5.0' } }).catch(() => null);
  if (process.env.DEBUG) console.log('    mirror', res?.status);
  if (!res?.ok) return r.abort();
  const json = await res.json();
  json.elements = json.elements.filter((e) => !e.tags?.brand && !e.tags?.['brand:wikidata']);
  r.fulfill({ body: JSON.stringify(json), contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } });
});
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 44, topMax: 44, bottom: 20, bottomMax: 20 } });
page.on('response', async (r) => { if (process.env.DEBUG && /overpass|photon.*\/(api|reverse)|\/api\/(transit|directions|traveltimes|checktimes|gplaces)/.test(r.url())) console.log('   ', r.status(), r.url().slice(0, 150), (await r.text().catch(() => '')).length); });
page.on('requestfailed', (r) => { if (process.env.DEBUG && !/fonts/.test(r.url())) console.log('    failed', r.failure()?.errorText, r.url().slice(0, 120)); });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const shot = (name) => page.screenshot({ path: path.join(OUT, 'raw', `${name}.png`) });
const settled = async () => {
  await page.waitForFunction(() => ![...document.querySelectorAll('.leaflet-tile')].some((t) => !t.classList.contains('leaflet-tile-loaded')), null, { timeout: 20000 }).catch(() => log('tiles still loading'));
  await page.waitForTimeout(900);
};

for (let i = 0; i < 12; i++) { // (the free server may be asleep)
  await page.goto(SITE, { waitUntil: 'load', timeout: 90000 }).catch(() => {});
  if (await page.waitForFunction(() => !!window.__meet, null, { timeout: 15000 }).then(() => true, () => false)) break;
}
await ctx.clock.install({ time: EVENING });
await page.goto(SITE, { waitUntil: 'load' });
await page.waitForSelector('#screen-home:not([hidden])');
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(800);
await shot('0-start');
await page.evaluate(async () => {
  const { api, onUser } = window.__meet;
  await api.updateMe({ home: { address: 'McCarren Park, Brooklyn', lat: 40.72, lon: -73.951, mode: 'transit' } });
  await api.addPlace({ address: 'Broadway & West 86th Street, New York', lat: 40.7885, lon: -73.977, nickname: 'Jake', mode: 'bike' });
  await api.addPlace({ address: 'Transmitter Park, Greenpoint, Brooklyn', lat: 40.7296, lon: -73.9603, nickname: 'Emily', mode: 'transit' });
  await api.addPlace({ address: 'Hoboken Terminal, 1 Hudson Pl, Hoboken', lat: 40.7349, lon: -74.0279, nickname: 'Ryan', mode: 'transit' });
  onUser((await api.me()).user);
});
await page.waitForSelector('.person:nth-child(4)');
await page.waitForTimeout(2500);
await settled();
await shot('1-crew');
log('crew');

await page.click('#panel-body [data-action=find]');
for (let i = 0; i < 60; i++) { // (the search as it goes: compose.mjs names the frames it uses)
  await shot(`2-race-${String(i).padStart(2, '0')}`);
  if (await page.locator('.panel:not(.away) .pills').count()) break;
  await page.waitForTimeout(120);
}
await page.waitForSelector('.panel:not(.away) .pills', { timeout: 90000 });
await page.waitForTimeout(2000);
await settled();
await shot('3-fair');
log('fair');

await page.click('#panel-body [data-action=group]', { timeout: 15000 });
await page.waitForSelector('#panel-body .poi');
await page.waitForTimeout(4000);
await settled();
await shot('4-places');
const withPhoto = page.locator('#panel-body .poi', { has: page.locator('img') });
await (await withPhoto.count() ? withPhoto : page.locator('#panel-body .poi')).first().click();
await page.waitForSelector('[data-action=choose]');
await page.waitForTimeout(4000);
await settled();
await shot('5-place');
await page.click('[data-action=choose]');
await page.waitForSelector('#share-text');
await page.fill('#share-when', '2026-12-29T20:00');
await page.waitForTimeout(1500);
// (The date as Android's Chrome words it, not as the desktop browser taking the pictures does; and no other phone's maps app.)
await page.evaluate(() => {
  const el = document.querySelector('#share-when');
  const cs = getComputedStyle(el);
  const text = Object.assign(document.createElement('span'), { textContent: 'Dec 29, 2026, 8:00 PM' });
  text.style.cssText = `font:${cs.font};color:${cs.color};background:${cs.background};padding:${cs.padding};border-radius:${cs.borderRadius}`;
  el.replaceWith(text);
  for (const a of document.querySelectorAll('.btn')) if (/^\s*Apple Maps\s*$/.test(a.textContent)) a.remove();
});
await shot('6-send');
log('done', fs.readdirSync(path.join(OUT, 'raw')).length, 'pictures');
await browser.close();
