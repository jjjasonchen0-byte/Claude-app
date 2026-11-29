// Builds www/: the web app as it goes inside the phone apps (iPhone and
// Android, made with Capacitor: capacitor.config.json). The same files as the
// website, with the libraries the server would hand out put beside them, and
// the website's address written into the page, where the app reaches the Meet
// server (directions, Google's map, ratings) and its Privacy & Terms page.
// Run: node scripts/build-app.mjs, then npx cap sync.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'www');
const SITE = (process.env.MEET_SITE || 'https://meet-hhdt.onrender.com').replace(/\/$/, '');

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, 'public'), out, { recursive: true });

// The libraries (the server serves these from node_modules).
const lib = (from, to, files) => {
  fs.mkdirSync(path.join(out, to), { recursive: true });
  for (const f of files) fs.cpSync(path.join(root, 'node_modules', from, f), path.join(out, to, f), { recursive: true });
};
lib('leaflet/dist', 'vendor/leaflet', ['leaflet.js', 'leaflet.css', 'images']);
lib('maplibre-gl/dist', 'vendor/maplibre', ['maplibre-gl.mjs', 'maplibre-gl-shared.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css']);
lib('@maplibre/maplibre-gl-leaflet', 'vendor/maplibre-leaflet', ['leaflet-maplibre-gl.js']);

// The page: where the Meet server is, and Privacy & Terms from the website (opened over the app).
const indexFile = path.join(out, 'index.html');
let html = fs.readFileSync(indexFile, 'utf8');
const head = '<meta charset="utf-8">';
if (!html.includes(head)) throw new Error('build-app: no <meta charset> to put the server address after');
html = html.replace(head, `${head}\n  <meta name="meet-server" content="${SITE}">`);
if (html.split('href="/privacy"').length !== 3) throw new Error('build-app: expected two links to /privacy');
html = html.replaceAll(' target="_blank" rel="noopener">Privacy', '>Privacy').replaceAll('href="/privacy"', `href="${SITE}/privacy?in=app"`);
fs.writeFileSync(indexFile, html);
// (The website's own pages, which the app opens from the website instead.)
for (const f of ['privacy.html', 'support.html']) fs.rmSync(path.join(out, f), { force: true });

const size = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(dir, e.name)) : fs.statSync(path.join(dir, e.name)).size), 0);
console.log(`www/ written (${(size(out) / 1e6).toFixed(1)} MB), server ${SITE}`);
