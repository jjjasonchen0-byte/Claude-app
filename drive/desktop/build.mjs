// node build.mjs copy            put the game files beside main.js (for npm start)
// node build.mjs win32 linux     … and make a folder per platform in dist/, ready to upload as a Steam depot
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const here = import.meta.dirname, game = join(here, 'game');
rmSync(game, { recursive: true, force: true }); mkdirSync(game);
for (const f of ['index.html', 'js', 'assets', 'vendor']) cpSync(join(here, '..', f), join(game, f), { recursive: true });
const platforms = process.argv.slice(2).filter((p) => p !== 'copy');
if (platforms.length) {
  const { packager } = await import('@electron/packager');
  const out = await packager({ dir: here, out: join(here, 'dist'), overwrite: true, platform: platforms, arch: 'x64', asar: false, prune: true, icon: join(here, 'icon'), ignore: [/^\/dist/, /^\/node_modules/, /^\/build\.mjs/, /^\/icon\.ico/, /^\/package-lock/], appCopyright: 'Map data © OpenStreetMap contributors' });
  console.log(out.join('\n'));
}
