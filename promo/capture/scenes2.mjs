// Advert 2's app footage (SPEC-2.md §4): the live site, a group of four in New York on a Saturday
// morning, filmed frame by frame on an iPhone-sized page. Into public/captures2/.
// Usage: node capture/scenes2.mjs [--until <clip>] [--only <clip,clip>]
// (--only films just those clips; the others are rehearsed on the page, unfilmed, to reach the same state)
import fs from 'node:fs';
import path from 'node:path';
import { openRig, LIVE } from './rig.mjs';

const until = process.argv.includes('--until') ? process.argv[process.argv.indexOf('--until') + 1] : null;
const only = process.argv.includes('--only') ? new Set(process.argv[process.argv.indexOf('--only') + 1].split(',')) : null;
const keep = (name) => !only || only.has(name);
const OUT = path.resolve(process.env.CAP_OUT || '/home/user/Claude-app/promo/public/captures2');
fs.mkdirSync(OUT, { recursive: true });
const START = '2026-12-26T10:15:00-05:00';
const LEAVE = '2026-12-26T10:30';
const rig = await openRig({ out: OUT, url: LIVE, start: START });
const { page } = rig;
{ const rec = rig.record; rig.record = (name) => rec(name, { dry: !keep(name) }); }
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const meta = { start: START, leave: LEAVE };
const box = async (sel) => { const b = await page.locator(sel).first().boundingBox(); return b && { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };
const bodyText = () => page.evaluate(() => document.querySelector('#panel-body')?.innerText.replace(/\s+/g, ' ').slice(0, 400));
async function stepUntil(cond, max = 120, label = '', arg) {
  for (let i = 0; i < max; i++) {
    if (await page.evaluate(cond, arg)) return i;
    await rig.step(1);
  }
  throw new Error(`timed out waiting: ${label} · ${await bodyText()}`);
}
/** Off camera: page time passes until the condition holds. */
async function idleUntil(cond, ms = 60000, label = '', arg) {
  for (let t = 0; t < ms; t += 250) {
    if (await page.evaluate(cond, arg).catch(() => false)) return true;
    await rig.idle(250);
  }
  throw new Error(`timed out (off camera): ${label} · ${await bodyText()}`);
}
const writeMeta = () => {
  const file = path.join(OUT, 'meta.json');
  const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const pick = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => keep(k) || !/^(plan|go|cafe|place|ways-\d)$/.test(k)));
  fs.writeFileSync(file, JSON.stringify({ ...old, ...pick(meta), frames: { ...(old.frames || {}), ...pick(meta.frames) } }, null, 2));
};
async function tilesDrawn(label) {
  for (let i = 0; i < 80; i++) {
    const left = await page.evaluate(() => [...document.querySelectorAll('.leaflet-tile')].filter((t) => !t.classList.contains('leaflet-tile-loaded')).length);
    if (!left && i > 2) return log('tiles drawn', label, i);
    await rig.idle(250);
  }
  log('tiles still drawing', label);
}
const done = async (name) => { const c = rig.cut(); log('clip', name, c?.n, 'frames'); (meta.frames ||= {})[name] = c?.n; writeMeta(); if (until === name) await finish(); };
async function finish() {
  writeMeta();
  log('errors:', rig.errors);
  await rig.close();
  process.exit(0);
}
/** A finger's tap, recorded where and on which frame (it shows from the next frame). */
async function tap(sel, key, extra = {}) {
  const p = typeof sel === 'string' ? await box(sel) : sel;
  if (!p) throw new Error(`nothing to tap: ${sel} · ${await bodyText()}`);
  (meta[key.clip] ||= {})[key.name] = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, frame: rig.frame(), ...extra };
  await page.touchscreen.tap(p.x, p.y);
  return p;
}
/** The sheet's list scrolled by `by` px over n frames (a finger's flick: fast, then settling). */
async function scrollBody(by, n = 18, ease = (t) => 1 - Math.pow(1 - t, 3)) {
  const from = await page.evaluate(() => document.querySelector('#panel-body').scrollTop);
  for (let i = 1; i <= n; i++) {
    await page.evaluate((y) => { document.querySelector('#panel-body').scrollTop = y; }, from + by * ease(i / n));
    await rig.step(1);
  }
}
const topOf = (sel) => page.evaluate((s) => document.querySelector(s)?.getBoundingClientRect().top ?? null, sel);

// ---------------------------------------------------------------- the page as a phone shows it
await page.evaluate(() => {
  // the map apps' buttons without the one named after a phone maker (the brand rule)
  const hide = () => { for (const a of document.querySelectorAll('a.btn')) if (/^\s*Apple Maps\s*$/.test(a.textContent)) a.remove(); };
  new MutationObserver(hide).observe(document.body, { childList: true, subtree: true });
  // a smooth scroll (Get directions jumps to Getting there) on the page's own clock, so it's filmed frame
  // by frame like everything else (the browser's own smooth scrolling runs on real time)
  const native = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (opt) {
    if (!(opt && typeof opt === 'object' && opt.behavior === 'smooth')) return native.call(this, opt);
    let sc = this.parentElement;
    while (sc && !(sc.scrollHeight > sc.clientHeight && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
    if (!sc) return native.call(this, { ...opt, behavior: 'auto' });
    const from = sc.scrollTop;
    const to = Math.min(sc.scrollHeight - sc.clientHeight, from + this.getBoundingClientRect().top - sc.getBoundingClientRect().top - (parseFloat(getComputedStyle(this).scrollMarginTop) || 0));
    const t0 = performance.now(), dur = 420;
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    const go = () => {
      const t = Math.min(1, (performance.now() - t0) / dur);
      sc.scrollTop = from + (to - from) * ease(t);
      if (t < 1) requestAnimationFrame(go);
    };
    requestAnimationFrame(go);
  };
});
// date fields as an iPhone writes them ("Dec 26, 2026 at 10:30 AM"), in the field's own font
await page.evaluate(() => {
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent:
    'input[type=datetime-local]::-webkit-datetime-edit{opacity:0}input[type=datetime-local]::-webkit-calendar-picker-indicator{opacity:0}' +
    '.ios-when{position:absolute;display:flex;align-items:center;pointer-events:none;white-space:nowrap;overflow:hidden}' }));
  const say = (v) => {
    const d = new Date(v);
    if (!v || Number.isNaN(d.getTime())) return '';
    return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} at ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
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
      // (the phone's wording is longer than the desktop field's: it shrinks a little to fit, as a phone's would)
      lab.style.fontSize = cs.fontSize;
      const room = el.offsetWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const need = lab.scrollWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (need > room) lab.style.fontSize = `${parseFloat(cs.fontSize) * Math.max(0.8, room / need)}px`;
    }
    requestAnimationFrame(tick);
  };
  tick();
});

// ---------------------------------------------------------------- off camera: the group
const g = {
  home: { address: 'Washington Square Park, New York', lat: 40.7308, lon: -73.9973, mode: 'walk' },
  friends: [
    { address: 'Fort Greene Park, Brooklyn', lat: 40.6905, lon: -73.9755, nickname: 'Olivia', mode: 'bike' },
    { address: 'Ditmars Blvd & 31st St, Astoria', lat: 40.7752, lon: -73.9120, nickname: 'Ben', mode: 'transit' },
    { address: 'Exchange Place, Jersey City', lat: 40.7163, lon: -74.0330, nickname: 'Chloe', mode: 'drive' },
  ],
};
meta.group = g;
await rig.idle(1500);
await page.evaluate(async (g) => {
  const { api, onUser } = window.__meet;
  await api.updateMe({ home: { ...g.home } });
  for (const f of g.friends) await api.addPlace(f);
  onUser((await api.me()).user);
}, g);
await rig.idle(3000);
await page.evaluate(() => document.fonts.ready);
// everyone in view above the sheet
await page.evaluate((g) => {
  const pts = [g.home, ...g.friends].map((p) => [p.lat, p.lon]);
  window.__meet.map.fitBounds(pts, { paddingTopLeft: [40, 150], paddingBottomRight: [40, 470], animate: false });
}, g);
await rig.idle(2000);
await tilesDrawn('plan');
log('people:', await bodyText());
await rig.freeze();

// ---------------------------------------------------------------- 1. plan: the list down to Leaving, the time set
rig.record('plan');
await rig.step(6);
// down the list at an even pace until the leaving row and Let's meet sit in the lower half of the sheet
const leaveTop = await topOf('.leave-row');
const ctaTop = await topOf('.cta');
const by = Math.max(0, Math.round((ctaTop ?? 900) + 60 - 790));
meta.plan = { scroll: { by, from: rig.frame(), n: 54 }, leaveTop, ctaTop };
await scrollBody(by, 54, (t) => t); // (an even glide, as if the list rolled by itself)
meta.plan.scroll.to = rig.frame();
await rig.step(14);
await tap('#leave-at', { clip: 'plan', name: 'tapTime' });
await rig.step(10); // (the time picked: the wheel itself isn't filmed)
await page.evaluate((v) => {
  const w = document.querySelector('#leave-at');
  w.value = v;
  w.dispatchEvent(new Event('input', { bubbles: true }));
  w.dispatchEvent(new Event('change', { bubbles: true }));
}, LEAVE);
meta.plan.set = rig.frame();
await rig.step(44);
log('leave row:', await page.evaluate(() => document.querySelector('.leave-row')?.innerText), await page.evaluate(() => document.querySelector('.ios-when')?.textContent));
await done('plan');

// ---------------------------------------------------------------- 2. go: Let's meet, the results
rig.record('go');
await rig.step(8);
await tap('[data-action=find]', { clip: 'go', name: 'tapGo' });
await rig.step(3);
// the race begins; Skip, once its button is up
const skipAt = await stepUntil(() => { const b = document.querySelector('#btn-skip'); return (b && !b.hidden && b.getBoundingClientRect().width > 0) || !!document.querySelector('.panel:not(.away) .result-head'); }, 240, 'skip button');
await rig.step(14);
const skipOn = await page.evaluate(() => { const b = document.querySelector('#btn-skip'); return !!b && !b.hidden && b.getBoundingClientRect().width > 0; });
if (skipOn) await tap('#btn-skip', { clip: 'go', name: 'tapSkip' });
log('skip after', skipAt);
await stepUntil(() => !!document.querySelector('.panel:not(.away) .result-head'), 900, 'results');
meta.go.resultsAt = rig.frame();
await rig.step(60);
meta.go.people = await page.evaluate(() => [...document.querySelectorAll('.panel:not(.away) .people li, .panel:not(.away) li')].slice(0, 6).map((li) => { const r = li.getBoundingClientRect(); return { text: li.innerText.replace(/\s+/g, ' ').slice(0, 60), x: r.x, y: r.y, w: r.width, h: r.height }; }));
log('results:', await bodyText());
await done('go');

// ---------------------------------------------------------------- 3. cafe: Drinks → Cafés → Fairest → Outro
rig.record('cafe');
await rig.step(4);
// the sheet up by its tab, then the list on until the tabs are in sight
const hp = await box('#panel-handle');
meta.cafe = { pull: { x: hp.x, y: hp.y, frame: rig.frame() } };
await page.mouse.move(hp.x, hp.y);
await page.mouse.down();
const rise = hp.y - 110;
for (let i = 1; i <= 16; i++) {
  await page.mouse.move(hp.x, hp.y - rise * (1 - Math.pow(1 - i / 16, 2.2)));
  await rig.step(1);
}
await page.mouse.up();
meta.cafe.pull.to = 110;
await rig.step(24);
const pillsY = () => page.evaluate(() => document.querySelector('.panel:not(.away) .pills')?.getBoundingClientRect().top ?? 9999);
let need = (await pillsY()) - 300;
meta.cafe.scroll = need > 0 ? { by: need, frame: rig.frame() } : null;
if (need > 0) { await scrollBody(need, 16); await rig.step(10); }
const tabAt = async (re) => (await page.$$eval('.pills .pill', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { text: e.textContent.trim(), x: r.x + r.width / 2, y: r.y + r.height / 2 }; }))).find((t) => new RegExp(re).test(t.text));
const drinks = await tabAt('Drinks');
if (!drinks) throw new Error('no Drinks tab · ' + (await bodyText()));
await tap(drinks, { clip: 'cafe', name: 'tapDrinks' });
await rig.step(30);
const cafes = await page.locator('[data-action=group]', { hasText: /Caf/ }).first().boundingBox();
if (!cafes) throw new Error('no Cafés group · ' + (await bodyText()));
await tap({ x: cafes.x + cafes.width / 2, y: cafes.y + cafes.height / 2 }, { clip: 'cafe', name: 'tapCafes' });
await stepUntil(() => document.querySelectorAll('[data-action=place]').length > 5, 240, 'cafés list');
await rig.step(24);
await tap('[data-action=sort][data-sort=fair]', { clip: 'cafe', name: 'tapFair' });
await rig.step(30);
const rows = await page.$$eval('[data-action=place]', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { text: e.innerText.replace(/\s+/g, ' ').slice(0, 50), x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
log('fairest:', rows.slice(0, 8).map((r) => `${Math.round(r.y)} ${r.text}`).join(' | '));
let outro = rows.find((r) => /^(\d+ )?Outro\b/i.test(r.text));
if (!outro) throw new Error('Outro is not on the list');
if (outro.y > 740) { await scrollBody(outro.y - 560, 16); await rig.step(8); outro = (await page.$$eval('[data-action=place]', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { text: e.innerText, x: r.x + r.width / 2, y: r.y + r.height / 2 }; }))).find((r) => /^(\d+\s+)?Outro\b/i.test(r.text)); }
await tap(outro, { clip: 'cafe', name: 'tapOutro' });
await stepUntil(() => !!document.querySelector('[data-action=choose]'), 120, 'Outro page');
await rig.step(30);
await done('cafe');

// ---------------------------------------------------------------- off camera: Google's card loads (its photos)
await rig.thaw();
await idleUntil(() => {
  const el = document.querySelector('gmp-place-details');
  return !!el && el.getBoundingClientRect().height > 300;
}, 40000, 'place card');
await rig.idle(12000);
log('place:', await bodyText());
await rig.freeze();

// ---------------------------------------------------------------- 4. place: the page held, Get directions
rig.record('place');
await rig.step(4);
meta.place = { card: await page.evaluate(() => { const r = document.querySelector('gmp-place-details')?.getBoundingClientRect(); return r && { x: r.x, y: r.y, w: r.width, h: r.height }; }) };
await rig.step(80);
// Google's card fills the screen: a finger's swipe up brings Outro's name and its buttons up from under it
{
  const dir = await box('[data-action=jump][data-to=getting-there]');
  const by = Math.max(0, Math.round(dir.y - 640));
  meta.place.swipe = { x: 300, y: 700, from: rig.frame(), n: 14, by };
  await scrollBody(by, 14);
  await rig.step(8);
}
await tap('[data-action=jump][data-to=getting-there]', { clip: 'place', name: 'tapDirections' });
await rig.step(40);
log('getting there:', await bodyText());
await done('place');

// ---------------------------------------------------------------- 5. ways: each person's route, in turn
// Off camera, once: the sheet down to half height and everyone's route in view on the map above it.
const HALF = 404; // (the sheet's top, app px: it settles on its own stop near this)
let HALF_TOP = HALF;
await rig.thaw();
{
  const hp = await box('#panel-handle');
  await page.mouse.move(hp.x, hp.y);
  await page.mouse.down();
  for (let i = 1; i <= 14; i++) { await page.mouse.move(hp.x, hp.y + (HALF - hp.y) * (i / 14)); await rig.idle(24); }
  await page.mouse.up();
  await rig.idle(1200);
  const top = await topOf('.panel:not(.away)');
  HALF_TOP = top;
  log('sheet top', top);
  const out = await page.evaluate(() => { const r = document.querySelector('.panel:not(.away)').getBoundingClientRect(); return r.top; });
  await page.evaluate(({ g, top }) => {
    const pts = [g.home, ...g.friends].map((p) => [p.lat, p.lon]).concat([[40.7342, -73.9910]]);
    window.__meet.map.fitBounds(pts, { paddingTopLeft: [26, 70], paddingBottomRight: [26, 844 - top + 18], animate: false });
  }, { g, top: out });
  await rig.idle(1500);
}
// (Ben last: his clip pulls the sheet up, and it stays up)
for (const i of [0, 1, 3, 2]) {
  await rig.thaw();
  await page.evaluate(() => { for (const b of document.querySelectorAll('[data-action=dir-toggle][aria-expanded=true]')) b.click(); });
  await rig.idle(900);
  // row i just under the top of the sheet (measured again once it has settled)
  for (let k = 0; k < 3; k++) {
    await page.evaluate((i) => {
      const row = document.querySelector(`[data-action=dir-toggle][data-pi="${i}"]`);
      const sc = document.querySelector('#panel-body');
      sc.scrollTop += row.getBoundingClientRect().top - sc.getBoundingClientRect().top - 46;
    }, i);
    await rig.idle(400);
  }
  // the map on this person's own trip: from where they are to Outro (816 Broadway), filling the map above the sheet
  await page.evaluate(({ p, top }) => {
    window.__meet.map.fitBounds([[p.lat, p.lon], [40.7327, -73.9908]], { paddingTopLeft: [46, 150], paddingBottomRight: [46, 844 - top + 46], animate: false });
  }, { p: i === 0 ? g.home : g.friends[i - 1], top: HALF_TOP });
  await rig.idle(1500);
  await tilesDrawn(`ways-${i}`);
  await rig.freeze();
  rig.record(`ways-${i}`);
  await rig.step(8);
  await tap(`[data-action=dir-toggle][data-pi="${i}"]`, { clip: `ways-${i}`, name: 'tap' });
  meta[`ways-${i}`].sheetTop = await topOf('.panel:not(.away)');
  await rig.step(48);
  meta[`ways-${i}`].row = await page.evaluate((i) => { const r = document.querySelector(`[data-action=dir-toggle][data-pi="${i}"]`).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, i);
  if (i === 2) {
    // Ben's journey: the sheet pulled up by its tab, then down his itinerary at an easy pace
    const hp = await box('#panel-handle');
    meta['ways-2'].pull = { x: hp.x, y: hp.y, frame: rig.frame(), to: 110, n: 16 };
    await page.mouse.move(hp.x, hp.y);
    await page.mouse.down();
    for (let k = 1; k <= 16; k++) { await page.mouse.move(hp.x, hp.y - (hp.y - 110) * (1 - Math.pow(1 - k / 16, 2.2))); await rig.step(1); }
    await page.mouse.up();
    await rig.step(16);
    meta['ways-2'].itin = await page.evaluate(() => [...document.querySelectorAll('.legs .leg')].map((l) => { const r = l.getBoundingClientRect(); return { text: l.innerText.replace(/\s+/g, ' ').slice(0, 80), y: r.y, h: r.height }; }));
    log('itinerary', JSON.stringify(meta['ways-2'].itin));
    const legsTop = await topOf('.legs');
    meta['ways-2'].scroll = { from: rig.frame(), by: Math.max(0, Math.round(legsTop - 300)) };
    await scrollBody(meta['ways-2'].scroll.by, 70, (t) => (1 - Math.cos(Math.PI * t)) / 2);
    await rig.step(30);
  }
  log(`ways-${i}:`, await bodyText());
  await done(`ways-${i}`);
}
await finish();
