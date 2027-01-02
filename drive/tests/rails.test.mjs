// Is every railway all but level, in the centre and outside it?  cd drive && node --import ./tests/three.mjs tests/rails.test.mjs
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const R = new URL('../', import.meta.url).pathname; globalThis.fetch = async (u) => new Response(readFileSync(R + u));
const { loadCity } = await import('../js/data.js'), { Path } = await import('../js/path.js'), { openBlock, readTile } = await import('../js/tile.js'), C = await loadCity();
// share of the length that is steeper than g, and the steepest; measured over 18 m, as a train would feel it
const slopes = (lines, y = (c) => c.y) => { const s = []; for (const l of lines) { const P = new Path(l); for (let a = 0; a + 18 <= P.length; a += 6) s.push(Math.abs(y(P.at(a + 18)) - y(P.at(a))) / 18 * 100); } return { over: (g) => s.filter((v) => v > g).length / s.length, max: Math.max(...s), n: s.length }; };
const say = (name, s, g) => console.log(name, 'km', (s.n * 6 / 1000).toFixed(0), 'steepest', s.max.toFixed(1) + ' %, over ' + g + ' %:', (s.over(g) * 100).toFixed(1) + ' %');
const lie = (c) => { const h = C.ground(c.x, c.z); return c.y < h - .8 ? c.y : Math.max(h, c.y); }, rails = slopes(C.built.rails, lie), decks = slopes(C.decks.filter((d) => d.k === 1).map((d) => d.p)), trams = slopes(C.trams.map((t) => t.slice(1)));
say('centre, rails on the ground', rails, 2.5); say('centre, rail bridges', decks, 2.5); say('centre, trams', trams, 5); assert(rails.over(2.5) < .02 && decks.max < 4.5 && trams.over(5) < .07 && trams.max < 11);
const out = []; for (const f of readdirSync(R + 'assets/sydney').filter((f) => /^-?\d+_-?\d+\.bin$/.test(f)).filter((_, i) => i % 5 === 0)) { const b = readFileSync(R + 'assets/sydney/' + f), B = await openBlock(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); for (let k = 0; k < 64; k++) { const t = await readTile(B, k); if (!t) continue; for (let i = 0, o = 0; i < t.rail.length; i += 2) { const p = []; for (let q = 0; q < t.rail[i]; q++, o += 3) p.push(t.rpt[o] / 10, t.rpt[o + 1] / 10, t.rpt[o + 2] / 20); if (!(t.rail[i + 1] & 10)) out.push(p); } } }
const far = slopes(out); say('a fifth of the railways outside', far, 2.5); assert(far.n > 1e3 && far.over(2.5) < .06 && far.max < 8);
// beyond the old map's box a tram rides on the street there, but stays on its bridge or in its tunnel
const { ride } = await import('../js/sim.js'), W = { ground: () => 40, region: { out: (x) => x > 0 } }, y = (x, h) => { const q = { x, z: 0, y: h }; ride(W, q); return q.y; };
assert.deepEqual([y(1, 41.3), y(1, 39), y(1, 47), y(1, 30), y(-1, 41.3)], [40.05, 40.05, 47, 30, 41.3]);
console.log('rails ok');
