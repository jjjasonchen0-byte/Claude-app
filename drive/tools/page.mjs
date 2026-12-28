// The game as a claude.ai page: same files, with the binary ones as base64 text because that host may refuse to serve unknown types.
//   node page.mjs <drive folder> <out folder>
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, renameSync } from 'node:fs';
const [dir, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
for (const f of ['index.html', 'js', 'vendor', 'assets']) cpSync(`${dir}/${f}`, `${out}/${f}`, { recursive: true, filter: (p) => !/(^|\/)assets\/sydney$/.test(p) });      // the page is the city alone; the suburbs are in the PC game
for (const f of ['car.glb', 'city.bin', 'people.bin', ...['ground.bin'].filter((f) => existsSync(`${dir}/assets/${f}`)), ...['cars', 'traffic'].flatMap((d) => readdirSync(`${dir}/assets/${d}`).map((f) => `${d}/${f}`))]) { writeFileSync(`${out}/assets/${f}.txt`, readFileSync(`${out}/assets/${f}`).toString('base64')); rmSync(`${out}/assets/${f}`); }
for (const f of ['vendor', 'assets/fonts']) renameSync(`${out}/${f}/LICENSE`, `${out}/${f}/LICENSE.txt`);
