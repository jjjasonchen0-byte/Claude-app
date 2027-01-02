// Bundles the scene and opens it in a browser page; the city's data (built by build.mjs) is served from DATA.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const HERE = path.dirname(new URL(import.meta.url).pathname), DATA = process.env.CITY_DATA || path.join(HERE, '../out/city-data'); // (three/ there holds the npm packages three, esbuild, earcut…)
const rq = createRequire(DATA + '/three/'), { chromium } = createRequire(import.meta.url)('playwright');
export async function open({ scale = 1, opt = {} } = {}) {
  const js = rq('esbuild').buildSync({ entryPoints: [HERE + '/draw.js'], bundle: true, write: false, format: 'esm', nodePaths: [DATA + '/three/node_modules'] }).outputFiles[0].contents;
  const TYPE = { '.json': 'application/json', '.png': 'image/png', '.bin': 'application/octet-stream' };
  const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; if (u === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(fs.readFileSync(HERE + '/page.html')); } if (u === '/bundle.js') { r.writeHead(200, { 'content-type': 'text/javascript' }); return r.end(js); } const f = path.join(DATA, path.normalize(u)); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'text/plain' }); fs.createReadStream(f).pipe(r); }).listen(0);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } }); page.on('pageerror', (e) => console.log('PAGE', e.message)); page.on('console', (m) => { if (/error|warn/i.test(m.type())) console.log('LOG', m.text().slice(0, 1200)); });
  await page.goto(`http://localhost:${srv.address().port}/`); await page.waitForFunction(() => !!window.setup); const info = await page.evaluate(([s, o]) => window.setup(s, o), [scale, opt]);
  return { page, info, close: async () => { await browser.close(); srv.close(); } };
}
