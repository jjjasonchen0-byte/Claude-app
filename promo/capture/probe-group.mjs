// Try a group on the live site without filming: the search run with its animation skipped, then the
// meeting point and everyone's time read off the result. For choosing a group whose times come out even.
// Usage: node probe-group.mjs '<group json: { home: {address,lat,lon}, friends: [{address,lat,lon,nickname,mode}] }>'
import { openRig, LIVE } from './rig.mjs';

const g = JSON.parse(process.argv[2]);
const rig = await openRig({ url: LIVE, dark: true, scale: 1, dt: 16, start: '2026-12-04T18:30:00+11:00', phone: { locale: 'en-AU', lang: 'en_AU', timezoneId: 'Australia/Sydney' } });
const { page } = rig;
await rig.idle(1500);
await page.evaluate(async (g) => {
  const { api, onUser } = window.__meet;
  await api.updateMe({ home: { ...g.home, mode: 'transit' } });
  for (const f of g.friends) await api.addPlace(f);
  const me = await api.me();
  await api.updateMe({ settings: { ...(me.user.settings || {}), travel: 'transit' } });
  onUser((await api.me()).user);
}, g);
await rig.idle(2500);
const h = await page.locator('#panel-handle').boundingBox();
await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
await page.mouse.down();
for (let i = 1; i <= 14; i++) { await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2 + 520 * (i / 14)); await rig.idle(17); }
await page.mouse.up();
await rig.idle(2000);
const go = await page.locator('#btn-go').boundingBox();
await page.touchscreen.tap(go.x + go.width / 2, go.y + go.height / 2);
for (let i = 0; i < 600; i++) {
  if (await page.evaluate(() => !!document.querySelector('.panel:not(.away) .pills'))) break;
  await page.evaluate(() => { const s = document.querySelector('#btn-skip'); if (s && !s.hidden) s.click(); });
  await rig.idle(250);
}
const out = await page.evaluate(() => {
  const body = document.querySelector('#panel-body');
  const head = body?.querySelector('.result-head h2')?.textContent;
  const rows = [...(body?.querySelectorAll('.group.icons li') || [])].map((li) => li.textContent.replace(/\s+/g, ' ').trim()).filter((t) => /min/.test(t));
  return { head, rows };
});
console.log(JSON.stringify(out));
await rig.close();
