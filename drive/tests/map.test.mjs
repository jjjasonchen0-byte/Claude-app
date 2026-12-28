// The map's search, directions and turn-by-turn, on the real data. node tests/map.test.mjs
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { open, say, Trip } from '../js/route.js';
const G = await open(readFileSync(new URL('../assets/sydney/atlas.bin', import.meta.url)));
for (const [q, name] of [['burwood', 'Burwood'], ['george st', 'George Street'], ['pacific hwy chatswood', 'Pacific Highway'], ['westfield parramatta', 'Westfield Parramatta'], ['central station', 'Central Station']]) assert.ok(G.find(q, 200, 0).slice(0, 3).some((p) => p.name.startsWith(name)), q);
assert.equal(G.find('zzqqx', 0, 0).length, 0, 'nothing is found for nonsense'); assert.equal(G.near(-10341, 1806).area, 'Burwood');
// trips: from, to, the shortest and longest length that makes sense in metres, a street on the way
for (const [a, b, lo, hi, via] of [[[200, -1960], [-18951, -6100], 22e3, 32e3, 'Western Motorway'], [[-27492, -10713], [-5318, 20781], 38e3, 56e3, 'King Georges Road'], [[26, 495], [6109, 2378], 7e3, 11e3, 'Bayswater Road']]) {
  const w = G.way({ x: a[0], z: a[1], yaw: 1.5, name: '' }, { x: b[0], z: b[1], name: 'there' }); assert.ok(w, 'there is a way'); assert.ok(w.length > lo && w.length < hi, `length ${w.length}`); assert.ok(w.length / w.time > 5 && w.length / w.time < 25, 'a believable speed'); assert.ok(w.steps.some((q) => q.name === via), via); assert.equal(w.steps.at(-1).kind, 'end'); for (const q of w.steps) assert.ok(q.kind === 'end' || say(q).length > 8); for (let i = 1; i < w.s.length; i++) assert.ok(w.s[i] >= w.s[i - 1] && Math.hypot(w.p[i * 2] - w.p[i * 2 - 2], w.p[i * 2 + 1] - w.p[i * 2 - 1]) < 1500, 'no jumps');
  // drive it: every turn is announced in order, and it ends there; leaving it is noticed
  const t = new Trip(w); let seen = -1, g; for (let m = 0, i = 0; m < w.length && !g?.done; m += 12) { while (i < w.s.length - 2 && w.s[i + 1] < m) i++; const k = (m - w.s[i]) / Math.max(1e-6, w.s[i + 1] - w.s[i]); g = t.step(w.p[i * 2] + (w.p[i * 2 + 2] - w.p[i * 2]) * k, w.p[i * 2 + 1] + (w.p[i * 2 + 3] - w.p[i * 2 + 1]) * k, .1); assert.ok(!g.off, `off at ${m | 0} of ${w.length | 0}, ${g.at | 0}`); const n = w.steps.indexOf(g.step); assert.ok(n >= seen && n <= seen + 3, `turn ${n} after ${seen}`); seen = n; } assert.ok(g.done && seen === w.steps.length - 1);
  const u = new Trip(w); for (let i = 0; i < 30; i++) g = u.step(w.p[0] + 300, w.p[1] - 900, .1); assert.ok(g.off);
}
console.log('map ok');
