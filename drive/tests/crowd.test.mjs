// People find their way (crowd.js): along a footpath with lamp posts, bins and a car across it and both ways at once.   node --import ./tests/three.mjs tests/crowd.test.mjs
import './three.mjs';
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const { Crowd, loadCrowd } = await import('../js/crowd.js'), { Walkers } = await import('../js/sim.js'), { World } = await import('../js/player.js');
await loadCrowd(readFileSync(new URL('../vendor/recast/recast-navigation.wasm.wasm', import.meta.url)));
// a footpath 4 m wide from z = -60 to 60 between a wall (x = 2) and a road (x < -2); far from the middle of the map, where numbers are coarse
const X = -20000, Z = 9000, posts = []; for (let i = -5; i <= 5; i++) posts.push([X + (i % 2 ? .3 : -.4), Z + i * 9 + 4, .25]);
const n = 100, C = { posts, trunks: [], decks: [], walls: [[X + 2, Z - 70, X + 2, Z + 70, 1]], rings: () => [], ground: () => 0, step: () => 0, roadDist: (x) => -2 - (x - X), signs: [], crossings: [], land: new Uint8Array(n * n).fill(1), play: [X - 100, Z - 100, 200, 200], map: [n, n, 2], inPlay: () => true, foot: { n: [[X, Z - 60], [X, Z + 60]], e: [[0, -1, 0, 1]] } };
const run = (own, secs = 85, foot = C.foot) => {
  const w = new World({ ...C, foot }), W = new Walkers({ C: { ...C, foot }, walk: () => 1 }, { max: 0 }); W.first = false; W.sees = () => true; const D = own ? new Crowd(w, W) : null; let touch = 0, met = 0, time = 0, peak = 0, steps = 0; const put = (i, to, off) => { const p = { from: i, w: W.adj[i][0], off, x: foot.n[i][0] - off * (i ? -1 : 1), z: foot.n[i][1] + (i ? -1 : 1) * to, y: 0, v: 0, pace: 1.2 + .1 * (to % 3), yaw: 0, who: 0, t: 0, idle: 0, flee: 0, size: 1, tone: .5, stuck: 0, start: i }; W.list.push(p); return p; };
  for (let k = 0; k < 9; k++) { put(0, 2 + k * 2.5, k % 3 * .5 - .5); put(1, 2 + k * 2.5, k % 3 * .5 - .5); }
  const car = [-1.4, 0, 1.4].map((a) => ({ x: X - 1 + a * .35, z: Z + a, r: .9 })), there = new Set(), here = [...W.list], M = (foot.n[0][1] + foot.n[1][1]) / 2;
  for (let i = 0; i < secs * 30; i++) { W.step(1 / 30, X, M, [], null); const t = performance.now(); D?.step(1 / 30, X, M, car); if (i > 60) { const q = performance.now() - t; time += q; peak = Math.max(peak, q); steps++; }
    for (const p of here) { assert(Number.isFinite(p.x + p.z)); if ((p.z - M) * (p.start ? -1 : 1) > 20) there.add(p); if (Math.abs(p.z - M) < 34) for (const o of [...posts.map(([x, z, r]) => ({ x, z, r })), ...car]) if (Math.hypot(p.x - o.x, p.z - o.z) < o.r - .02) touch++; if (Math.abs(p.z - M) < 34) for (const q of here) if (p !== q && Math.hypot(p.x - q.x, p.z - q.z) < .3) met++; } }
  return { through: there.size, of: here.length, inThings: touch, inEachOther: met / 2, ms: +(time / Math.max(1, steps)).toFixed(3), peak: +peak.toFixed(1), squares: D?.built, D };
};
const { D: a, ...before } = run(false), { D, ...after } = run(true); console.log('along the line ', before, '\nby themselves  ', after);
assert(after.through >= after.of - 1, 'somebody does not get past'); assert(after.inThings < before.inThings * .05, 'they walk through things'); assert(after.inEachOther < before.inEachOther * .25 + 5, 'they walk through each other');
console.log('crowd ok');
process.exit(0);
