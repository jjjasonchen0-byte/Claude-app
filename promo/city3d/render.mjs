// The 3D part of advert 3, frame by frame: node render.mjs <out dir> <scale> [--part i/n] [--n max subframes] [--from a --to b]
// Frames that exist are skipped; `--over 4 --n 10` draws again the ones so fast that they need more than 4 moments. `--labels file.json` only writes where everyone is on screen in every frame.
import fs from 'node:fs'; import { open } from './serve.mjs'; import { b, TOTAL } from './film.js';
const a = process.argv, opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
const out = a[2], scale = +a[3] || 1, [part, parts] = opt('part', '0/1').split('/').map(Number), max = +opt('n', 4), over = +opt('over', 0);
const LAST = Math.ceil(b(49.2)), DUSK = Math.floor(b(60.6)); // (between them the picture is the phone's)
const all = []; for (let f = 0; f < TOTAL; f++) if (f <= LAST || f >= DUSK) all.push(f);
const t0 = Date.now(), { page, close } = await open({ scale: opt('labels') ? .1 : scale, opt: opt('labels') ? { samples: 0, trees: false } : {} });
if (opt('labels')) { const L = {}; for (const f of all) L[f] = await page.evaluate((f) => window.labels(f), f); fs.writeFileSync(opt('labels'), JSON.stringify(L)); console.log('labels', all.length); await close(); process.exit(0); }
fs.mkdirSync(out, { recursive: true });
// how far the picture moves while the shutter is open decides how many moments each frame is made of
const speed = (L0, L1) => Math.max(...['you', 'ryan', 'jake', 'emily'].flatMap((k) => ['home', 'ride'].map((q) => { const p = L0[k][q], r = L1[k][q]; if (p[2] <= 0 || r[2] <= 0) return 0; const on = (v) => v[0] > -900 && v[0] < 1980 && v[1] > -900 && v[1] < 2820; return on(p) || on(r) ? Math.hypot(p[0] - r[0], p[1] - r[1]) : 0; })), Math.hypot(L0.meet[0] - L1.meet[0], L0.meet[1] - L1.meet[1]) * (Math.abs(L0.meet[0]) < 2500 && L0.meet[2] > 0 ? 1 : 0));
const todo = all.filter((f, i) => i % parts === part && f >= +opt('from', 0) && f <= +opt('to', 1e9) && (over || !fs.existsSync(`${out}/${String(f).padStart(4, '0')}.jpg`))); let sum = 0;
for (const [i, f] of todo.entries()) {
  const v = max > 1 ? speed(await page.evaluate((f) => window.labels(f - .5), f), await page.evaluate((f) => window.labels(f + .5), f)) * .55 : 0, n = Math.max(1, Math.min(max, Math.ceil(v / 7))); sum += n;
  if (over && n <= over) continue;
  if (a.includes('--list')) { console.log(f, n, v.toFixed(0)); continue; }
  await page.evaluate(([f, n]) => window.draw(f, n), [f, n]);
  const d = await page.evaluate((q) => window.shot(q), scale < .7 ? .85 : .93), tmp = `${out}/.${f}.tmp`; fs.writeFileSync(tmp, Buffer.from(d.split(',')[1], 'base64')); fs.renameSync(tmp, `${out}/${String(f).padStart(4, '0')}.jpg`);
  if (i % 50 === 49) console.log(part, f, `${i + 1}/${todo.length}`, ((Date.now() - t0) / 1000 / (i + 1)).toFixed(2), 's each', (sum / (i + 1)).toFixed(2), 'moments');
}
await close(); console.log('part', part, 'done', todo.length, ((Date.now() - t0) / 1000).toFixed(0), 's');
