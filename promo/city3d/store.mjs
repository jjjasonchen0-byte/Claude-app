// Real answers kept: the first time the app asks something (places, trips, times), the real service is asked
// (patiently, the places from whichever of the free servers answers); after that the same answer is replayed,
// so every take of the filming shows the same thing, and the free services are asked once.
import fs from 'node:fs'; import crypto from 'node:crypto'; import { execFile } from 'node:child_process';
const DIR = (process.env.CITY_DATA || new URL('../out/city-data', import.meta.url).pathname) + '/answers'; fs.mkdirSync(DIR, { recursive: true });
const OVER = ['https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const curl = (args, input) => new Promise((res) => { const c = execFile('curl', ['-s', '-m', '60', '-w', '\n%{http_code}', ...args], { maxBuffer: 1 << 28 }, (e, out) => { const i = (out || '').lastIndexOf('\n'); res({ code: +(out || '').slice(i + 1) || 0, body: (out || '').slice(0, i) }); }); if (input != null) { c.stdin.write(input); c.stdin.end(); } });
export async function keep(ctx, log = () => {}) {
  await ctx.route(/overpass|\/api\/(directions|checktimes|transit|geocode|reverse|pois|places|isochrone|flood)|api\.transitous\.org|photon\.komoot\.io|nominatim|routing\.openstreetmap/, async (r) => {
    const q = r.request(), url = q.url(), body = q.postData(), key = crypto.createHash('sha1').update(q.method() + url.replace(/https:\/\/overpass[^/]*/, 'O') + (body || '')).digest('hex').slice(0, 16), file = `${DIR}/${key}.json`;
    if (fs.existsSync(file)) { const a = JSON.parse(fs.readFileSync(file)); return r.fulfill({ status: 200, contentType: a.type, body: a.body, headers: { 'access-control-allow-origin': '*' } }).catch(() => {}); }
    if (/overpass/.test(url)) {
      for (let i = 0; i < 6; i++) { const u = OVER[i % 3]; const a = body != null ? await curl(['-A', 'meet-promo', '-H', 'content-type: application/x-www-form-urlencoded', '--data-binary', '@-', u], body) : await curl(['-A', 'meet-promo', url.replace(/https:\/\/[^/]+\/api\/interpreter/, u)]); log('places', i, a.code, a.body.length); if (a.code === 200 && a.body.trimStart().startsWith('{') && !/"remark"\s*:\s*"runtime error/.test(a.body)) { fs.writeFileSync(file, JSON.stringify({ url, type: 'application/json', body: a.body })); return r.fulfill({ status: 200, contentType: 'application/json', body: a.body, headers: { 'access-control-allow-origin': '*' } }).catch(() => {}); } }
      return r.abort().catch(() => {});
    }
    try { const a = await r.fetch({ timeout: 60000 }); const t = await a.text(); if (a.status() === 200) fs.writeFileSync(file, JSON.stringify({ url, type: a.headers()['content-type'] || 'application/json', body: t })); else log('status', a.status(), url.slice(0, 120)); await r.fulfill({ response: a, body: t }).catch(() => {}); } catch (e) { log('failed', url.slice(0, 90), e.message.slice(0, 80)); r.abort().catch(() => {}); }
  });
}
