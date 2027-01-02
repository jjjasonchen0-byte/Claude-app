// The take itself (see city-app.mjs): one tap, one pull, one scroll.
const ease = (t) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export async function take({ rig, page, film, box, meta, save, log, view }) {
  const S = process.argv[3];
  await rig.thaw();
  const drag = async (y1, n, go) => { const h = await box('#panel-handle'); await page.mouse.move(h.x, h.y); await page.mouse.down(); await go(n, (i) => page.mouse.move(h.x, h.y + (y1 - h.y) * ease((i + 1) / n))); await page.mouse.up(); };
  const off = async (n, each) => { for (let i = 0; i < n; i++) { await each(i); await rig.idle(17); } };
  await drag(830, 14, off); await rig.idle(1500); await page.evaluate(() => { document.querySelector('#panel-body').scrollTop = 0; });
  // the map where the toy city's camera ends up: looking straight down at (600, 360) in its metres, zoom 12
  const cosL = Math.cos(-33.858 * Math.PI / 180), R = 6378137;
  const my = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * R, lat = (2 * Math.atan(Math.exp((my(-33.858) - 360 / cosL) / R)) - Math.PI / 2) * 180 / Math.PI, lon = 151.225 + 600 / cosL / R * 180 / Math.PI;
  await page.evaluate(([la, lo]) => window.__meet.map.setView([la, lo], 12, { animate: false }), [lat, lon]);
  for (let i = 0; i < 40; i++) { await rig.idle(250); if (i > 3 && !(await page.evaluate(() => [...document.querySelectorAll('.leaflet-tile')].some((t) => !t.classList.contains('leaflet-tile-loaded'))))) break; }
  await rig.idle(1500); log('view', await view());
  // everyone's pin and the meeting point, as the app draws them (the film's own pins turn into these)
  meta.pins = await page.evaluate(() => [...document.querySelectorAll('.leaflet-marker-icon')].map((e) => { const r = e.getBoundingClientRect(); return { cls: e.className, text: e.textContent.trim().replace(/\s+/g, ' '), x: r.x, y: r.y, w: r.width, h: r.height, kids: [...e.querySelectorAll('*')].slice(0, 6).map((k) => { const q = k.getBoundingClientRect(), c = getComputedStyle(k); return { cls: String(k.className.baseVal ?? k.className), x: q.x, y: q.y, w: q.width, h: q.height, bg: c.backgroundColor, font: c.font, r: c.borderRadius, sh: c.boxShadow, color: c.color }; }) }; }));
  await page.screenshot({ path: `${S}/map.png` }); save(); await rig.freeze();
  rig.record('app'); const mark = (k) => { meta[k] = rig.frame(); save(); };
  await film(40); mark('pull'); { const h = await box('#panel-handle'); meta.handle = { x: h.x, y: h.y }; }
  await drag(150, 34, film); await film(130); mark('scroll');
  const sb0 = await box('[data-action=send-meet]'), to = Math.round(sb0.y - 200); meta.to = to;
  await film(84, (i) => page.evaluate((y) => { const e = document.querySelector('#panel-body'); e.scrollTop = y; }, to * ease((i + 1) / 84))); await film(40);
  const sb = await box('[data-action=send-meet]'); meta.send = { x: sb.x, y: sb.y }; mark('tap');
  await page.touchscreen.tap(sb.x, sb.y);
  for (let i = 0; i < 90 && !(await page.$('#share-when')); i++) await film(1);
  await page.evaluate(() => { const w = document.querySelector('#share-when'); if (w) { w.value = '2027-01-15T19:30'; w.dispatchEvent(new Event('change', { bubbles: true })); } });
  await film(170); const sh = await box('[data-action=native-share]'); meta.share = sh && { x: sh.x, y: sh.y }; meta.text = await page.inputValue('#share-text').catch(() => ''); mark('end');
  meta.n = rig.frame();
}
