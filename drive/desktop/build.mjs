// node build.mjs copy            put the game files beside main.js (for npm start)
// node build.mjs win32 linux     … and make a folder per platform in dist/, ready to upload as a Steam depot
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const here = import.meta.dirname, game = join(here, 'game');
rmSync(game, { recursive: true, force: true }); mkdirSync(game);
const painted = existsSync(join(here, '../assets/above.bin')) && join(here, '../assets/sydney/above.bin');      // not needed beside the photos of the same view
for (const f of ['index.html', 'js', 'assets', 'vendor']) cpSync(join(here, '..', f), join(game, f), { recursive: true, filter: (p) => p !== painted });
const platforms = process.argv.slice(2).filter((p) => p !== 'copy');
if (platforms.length) {
  const { packager } = await import('@electron/packager');
  const out = await packager({ dir: here, out: join(here, 'dist'), overwrite: true, platform: platforms, arch: 'x64', asar: false, prune: true, icon: join(here, 'icon'), ignore: [/^\/dist/, /^\/node_modules/, /^\/build\.mjs/, /^\/icon\.ico/, /^\/package-lock/], appCopyright: 'Map data © OpenStreetMap contributors' });
  for (const d of out) for (const l of readdirSync(join(d, 'locales'))) if (!/^en-/.test(l)) rmSync(join(d, 'locales', l));      // the browser's own words in 50 languages: 45 MB the game never shows
  console.log(out.join('\n'));
}
