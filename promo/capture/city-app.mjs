// The third advert's footage ("Every trip at once", SPEC-3.md): the live site in light mode, a Sydney group.
//   app   one take at 60 pictures a second (16 ms apart): the answer arriving on the map, its sheet rising with everyone's
//         times, pulled up to the places, scrolled, one opened, then "Send invite" and the invite
// meta.json has where the map was looking in every picture (the 3D city turns into it) and where each tap landed.
// Usage: node city-app.mjs [scale=3] [out]     (answers from the free services are kept in store.mjs's folder)
import fs from 'node:fs';
import path from 'node:path';
import { openRig, LIVE, SAFE } from './rig.mjs';
import { keep } from '../city3d/store.mjs';

const scale = +(process.argv[2] || 3), OUT = path.resolve(process.argv[3] || '/home/user/Claude-app/promo/public/captures-city');
fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0), ...a);
// Friday 15 January 2027, 6 pm in Sydney
const rig = await openRig({ out: OUT, url: LIVE, dark: false, scale, fps: 60, dt: 16, every: 2, start: '2027-01-15T18:00:00+11:00', phone: { locale: 'en-AU', lang: 'en_AU', timezoneId: 'Australia/Sydney' } });
const { page } = rig;
await keep(page, log);
await page.evaluate(() => localStorage.setItem('meet-tour', 'done'));
await page.reload({ waitUntil: 'load' });
// (a reload forgets the phone's safe areas: without them the app's top bar sits under the clock)
await rig.cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: SAFE.top, topMax: SAFE.top, bottom: SAFE.bottom, bottomMax: SAFE.bottom, left: 0, leftMax: 0, right: 0, rightMax: 0 } });
await page.waitForFunction(() => !!window.__meet, null, { timeout: 60000 }).catch(() => log('no app after reload'));
const box = async (sel) => { const b = await page.locator(sel).first().boundingBox().catch(() => null); return b && { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };
const g = {
  home: { address: 'Randwick, Belmore Road', lat: -33.917, lon: 151.241 },
  friends: [
    { address: 'Manly Wharf, Manly', lat: -33.8003, lon: 151.2838, nickname: 'Ryan', mode: 'transit' },
    { address: 'St Leonards, Pacific Highway', lat: -33.823, lon: 151.194, nickname: 'Jake', mode: 'bike' },
    { address: 'Newtown, King Street', lat: -33.8978, lon: 151.1796, nickname: 'Emily', mode: 'transit' },
  ],
};
// (the film draws its own words; no map button named after a phone maker; the invite's time as an iPhone words it)
await page.evaluate(() => {
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent:
    '* { -webkit-user-select: none !important; user-select: none !important; } #search-status, #flood-hud { visibility: hidden !important; } #btn-go { opacity: 0 !important; transition: none !important; }' +
    'input[type=datetime-local]::-webkit-datetime-edit{opacity:0}input[type=datetime-local]::-webkit-calendar-picker-indicator{opacity:0}' +
    '.ios-when{position:absolute;display:flex;align-items:center;pointer-events:none;white-space:nowrap;overflow:hidden}' }));
  const tick = () => {
    for (const a of document.querySelectorAll('a.btn')) if (/^\s*Apple Maps\s*$/.test(a.textContent)) a.remove();
    for (const el of document.querySelectorAll('input[type=datetime-local]')) {
      const host = el.parentElement; if (!host) continue;
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      let lab = el.nextElementSibling?.classList?.contains('ios-when') ? el.nextElementSibling : null;
      if (!lab) { lab = Object.assign(document.createElement('span'), { className: 'ios-when' }); el.after(lab); }
      const cs = getComputedStyle(el), d = new Date(el.value);
      Object.assign(lab.style, { left: `${el.offsetLeft}px`, top: `${el.offsetTop}px`, width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px`, font: cs.font, color: cs.color, paddingLeft: cs.paddingLeft, paddingRight: cs.paddingRight, boxSizing: 'border-box', justifyContent: cs.textAlign === 'right' || cs.textAlign === 'end' ? 'flex-end' : 'flex-start' });
      const text = el.value && !Number.isNaN(+d) ? `${d.toLocaleDateString('en-AU', { month: 'short', day: 'numeric', year: 'numeric' })} at ${d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}` : '';
      if (lab.textContent !== text) lab.textContent = text;
    }
    requestAnimationFrame(tick);
  };
  tick();
});
await rig.idle(1000);
await page.evaluate(async (g) => {
  const { api, onUser } = window.__meet;
  await api.updateMe({ home: { ...g.home, mode: 'transit' } });
  for (const f of g.friends) await api.addPlace(f);
  const me = await api.me();
  await api.updateMe({ settings: { ...(me.user.settings || {}), travel: 'transit', speed: 'fast' } });
  onUser((await api.me()).user);
}, g);
await rig.idle(2500);
log('group in');
const view = () => page.evaluate(() => { const m = window.__meet.map, c = m.getCenter(); return [+c.lat.toFixed(6), +c.lng.toFixed(6), +m.getZoom().toFixed(4)]; });
const meta = { scale, fps: 60, dt: 16, group: g, views: [] };
const save = () => fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta));
// the sheet down, the search started
const h = await box('#panel-handle');
await page.mouse.move(h.x, h.y); await page.mouse.down();
for (let i = 1; i <= 12; i++) { await page.mouse.move(h.x, h.y + 520 * (1 - Math.pow(1 - i / 12, 2))); await rig.idle(17); }
await page.mouse.up(); await rig.idle(1200);
await page.evaluate(() => document.querySelector('#btn-go').click());
const done = () => page.evaluate(() => !!document.querySelector('.panel:not(.away) .pills'));
// (off camera until the routes have met; then every picture, in case the answer is the next one)
let n = 0;
for (; n < 900; n++) { const s = await page.evaluate(() => document.querySelector('#search-status')?.textContent?.replace(/\s+/g, ' ').trim()); if (n % 20 === 0) log(n, s); if (await done()) break; if (process.env.SKIP !== '0') await page.evaluate(() => { const b = document.querySelector('#btn-skip'); if (b && !b.hidden) b.click(); }); await rig.idle(100); }
log('the answer is in', n, await view());
await page.screenshot({ path: path.join(OUT, 'answer.png') });
save(); await rig.freeze();
const film = async (k, each) => { for (let i = 0; i < k; i++) { if (each) await each(i); await rig.step(1); meta.views.push(await view()); } };
globalThis.__film = { rig, page, film, box, meta, save, log, view };
if (process.env.STOP === 'answer') { console.log(await page.evaluate(() => document.querySelector('#panel')?.className + ' | ' + [...document.querySelectorAll('#panel-body button, #panel-body a, #panel-body [data-action]')].map((e) => `${e.dataset.action || ''}:${e.textContent.trim().slice(0, 24)}`).join(' | '))); await rig.close(); process.exit(0); }
const part = await import('./city-app-take.mjs'); await part.take(globalThis.__film, done);
save(); await rig.close(); log('done', rig.errors);
