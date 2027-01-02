// node look.mjs <out dir> <scale> <frame,frame,…> [subframes]: a few frames to look at
import fs from 'node:fs'; import { open } from './serve.mjs';
const [,, out, scale, list, n = '1'] = process.argv; fs.mkdirSync(out, { recursive: true }); const t0 = Date.now(); let ms = 0; const { page, info, close } = await open({ scale: +scale }); console.log(JSON.stringify(info), 'ready', Date.now() - t0);
for (const f of list.split(',').map(Number)) { const t = Date.now(); await page.evaluate(([f, n]) => window.draw(f, n), [f, +n]); fs.writeFileSync(`${out}/${String(f).padStart(4, '0')}.jpg`, Buffer.from((await page.evaluate(() => window.shot())).split(',')[1], 'base64')); const L = await page.evaluate((f) => window.labels(f), f); fs.writeFileSync(`${out}/${String(f).padStart(4, '0')}.json`, JSON.stringify(L)); ms += Date.now() - t; }
console.log(JSON.stringify(await page.evaluate(() => window.lens()))); console.log('drawn in', ms, 'ms');
await close();
