// Tree shaking: one library file with only the parts of three.js the game names.
// The map's own library is used whole, with the small reader of its one-file tiles.
//   npm i three@0.187.0 maplibre-gl@6.23.1 pmtiles@4.5.0 esbuild && node vendor.mjs <drive folder>
import { build } from 'esbuild';
import { copyFileSync, readdirSync, readFileSync, statSync } from 'node:fs';
const [dir] = process.argv.slice(2), src = readdirSync(`${dir}/js`).map((f) => readFileSync(`${dir}/js/${f}`, 'utf8')).join('\n');
const names = [...new Set([...src.matchAll(/\bTHREE\.([A-Z]\w+)/g)].map((m) => m[1]))].sort(), addons = new Map();
for (const [, list, from] of src.matchAll(/import \{([^}]+)\} from '(three\/addons\/[^']+)'/g)) for (const n of list.split(',')) (addons.get(from) || addons.set(from, new Set()).get(from)).add(n.trim());
const contents = [`export { ${names.join(', ')} } from 'three';`, ...[...addons].map(([f, n]) => `export { ${[...n].join(', ')} } from '${f}';`)].join('\n');
await build({ stdin: { contents, resolveDir: process.cwd() }, bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'inline', outfile: `${dir}/vendor/three.js`, banner: { js: '/*! three.js 0.187.0, MIT, https://github.com/mrdoob/three.js/blob/dev/LICENSE; reduced by tools/vendor.mjs */' } });
console.log(names.length, 'names', [...addons.keys()].join(' '), statSync(`${dir}/vendor/three.js`).size);
for (const [from, to] of [['maplibre-gl.mjs', 'maplibre.js'], ['maplibre-gl-worker.mjs', 'maplibre-worker.js']]) copyFileSync(`node_modules/maplibre-gl/dist/${from}`, `${dir}/vendor/${to}`);
await build({ stdin: { contents: "export { PMTiles } from 'pmtiles';", resolveDir: process.cwd() }, bundle: true, minify: true, format: 'esm', target: 'es2022', outfile: `${dir}/vendor/pmtiles.js`, banner: { js: '/*! pmtiles 4.5.0, BSD-3-Clause, https://github.com/protomaps/PMTiles; fflate, MIT */' } });
