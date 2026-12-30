// node --import ./tests/three.mjs tools/sydney_above_cbd.mjs <work folder>     -> <work folder>/cbd.raw, for tools/sydney_above.py
// The game's old map of the CBD from above, 4 m a pixel, r g b and how much is land: ground, trees' green, streets, and roofs with the shade they throw, and the bridges
import { readFile, writeFile } from 'node:fs/promises';
globalThis.fetch = async (u) => new Response(await readFile(new URL('../' + u, import.meta.url)));
const { loadCity } = await import('../js/data.js'), C = await loadCity(), [w, h, cell] = C.map, { roadDist, green, top } = C.A, W = w >> 1, H = h >> 1, px = new Uint8Array(W * H * 4), S = cell * 2;
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const n = j * 2 * w + i * 2, r = roadDist[n] - 128, g = C.ground(C.play[0] + i * S + cell, C.play[1] + j * S + cell), t = top[n] * .1, up = t - g; let c = !C.land[n] && r <= 0 ? null : r > 0 ? [80, 81, 84] : green[n] ? [88, 104, 58] : [138, 134, 126]; if (!c) continue;
  if (up > 3) { const k = 118 + (Math.sin(Math.round(up * 5) * 12.9) * .5 + .5) * 95; c = [k, k, k + 2]; }
  let dark = 1; for (let s = 1; s < 14; s++) { const a = i + s, b = j - s; if (a >= W || b < 0) break; if (top[b * 2 * w + a * 2] * .1 > Math.max(t, g) + s * S * 1.5) { dark = .45; break; } } px.set([c[0] * dark, c[1] * dark, c[2] * dark, 255], (j * W + i) * 4);
}
// the bridges, where there is water below
for (const { p, w: wide } of C.decks) for (let i = 0, r = Math.max(...wide); i + 5 < p.length; i += 3) { const x = p[i + 3] - p[i], z = p[i + 4] - p[i + 1], L = Math.hypot(x, z) || 1; for (let a = 0; a <= L; a += 2) for (let b = -r; b <= r; b += 1.5) { const u = Math.floor((p[i] + x / L * a - z / L * b - C.play[0]) / S), v = Math.floor((p[i + 1] + z / L * a + x / L * b - C.play[1]) / S), n = (v * W + u) * 4; if (u >= 0 && v >= 0 && u < W && v < H && !px[n + 3]) px.set([98, 98, 100, 255], n); } }
await writeFile(process.argv[2] + '/cbd.raw', px); console.log(W, H, C.play);
// its lights at night, for tools/sydney_lights.py: lamps along the streets, and windows of the towers
const lit = new Uint8Array(W * H), rnd = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const n = j * 2 * w + i * 2, k = j * W + i; if (!px[k * 4 + 3]) continue; const up = top[n] * .1 - C.ground(C.play[0] + i * S + cell, C.play[1] + j * S + cell), a = i >> 2, b = j >> 2; if (px[k * 4] === 98 && px[k * 4 + 2] === 100) lit[k] = (i + j) % 3 ? 45 : 200; else if (up > 14) lit[k] = rnd(i, j) < .1 + Math.min(.2, up / 500) ? 90 + 150 * rnd(j, i) : 12; else if (roadDist[n] > 128) lit[k] = i % 4 === (rnd(a, b) * 4 | 0) && j % 4 === (rnd(b, a) * 4 | 0) ? 255 : 26; }
await writeFile(process.argv[2] + '/cbd_lights.raw', lit);
