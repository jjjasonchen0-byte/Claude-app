// node --import ./tests/three.mjs tests/roads.test.mjs   – lanes are free, fences and bridge sides are solid from both sides, bends and hills are round, and roundabouts go the right way
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { footways, loadCity } from '../js/data.js'; import { beneath } from '../js/plants.js'; import { Roads, Traffic } from '../js/sim.js'; import { cityWalls, clearWay, roomFor } from '../js/clear.js'; import { Player, World } from '../js/player.js';
globalThis.fetch = async (u) => new Response(readFileSync(new URL('../' + u, import.meta.url)));
const C = await loadCity(); C.walls = cityWalls(C); const way = roomFor(C.walls), roads = new Roads(C, way.room); clearWay(C, roads, way);

// nothing stands in a lane, and hardly any main road scrapes a house
const [X0, Z0] = C.play, o = {}; for (const [x, z] of C.lamps) assert(C.free(x, z, .2), `a lamp in a lane at ${x}, ${z}`); for (let i = 0; i < C.A.trees.length; i += 3) assert(C.free(X0 + C.A.trees[i] / 10, Z0 + C.A.trees[i + 1] / 10, .38), 'a tree in a lane');
let n = 0, hit = 0; for (const t of roads.lanes) if (t.cls <= 9 && !t.up) for (let s = 0; s + 2 < t.len; s += 2) { roads.at(t, s, o); const { x, z } = o; roads.at(t, s + 2, o); n++; hit += way.crosses(x, z, o.x, o.z); } assert(n > 20000 && hit / n < .001, `${hit} of ${n} pieces of main road run into a house`);

// bridges: no corners in a bend, no kinks in a hill
let bend = 0, kink = 0, k = 0; for (const d of C.decks) if (!d.k) for (let i = 0, p = d.p; i + 8 < p.length; i += 3) { const a = Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1]), b = Math.hypot(p[i + 6] - p[i + 3], p[i + 7] - p[i + 4]); if (a < 2 || b < 2) continue; k++; const t = Math.atan2(p[i + 3] - p[i], p[i + 4] - p[i + 1]) - Math.atan2(p[i + 6] - p[i + 3], p[i + 7] - p[i + 4]); bend += Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) > .3; kink += Math.abs((p[i + 5] - p[i + 2]) / a - (p[i + 8] - p[i + 5]) / b) > .06; }
console.log({ mainRoadPieces: n, intoHouse: hit, bridgePieces: k, corners: bend, kinks: kink }); assert(k > 1000 && bend / k < .01 && kink / k < .02);

// a footpath on a road bridge is a kerb above its lanes, and nothing grows up through a deck
{ const road = { k: 0, w: [5, 5], p: [0, 0, 8, 100, 0, 10] }, path = { k: 3, w: [1, 1], p: [0, 4, 8, 50, 4, 9, 100, 4, 10, 140, 4, 10] }; footways([road, path]); assert.deepEqual(path.p.filter((_, i) => i % 3 === 2).map((y) => +y.toFixed(2)), [8.16, 9.16, 10.16, 10]);
  const room = beneath([road]); assert(room(50, 2, 0, 5, 14) < .5 && room(50, 2, 30, 5, 14) === 1 && Math.abs(room(50, 2, 8, 5, 14) - .6) < 1e-6 && room(50, 8.8, 7, 5, 14) === 1, 'room under a bridge'); const under = beneath(C.decks); for (const [x, z] of C.lamps) assert(under(x, C.ground(x, z), z, .4, 9) === 1, `a lamp through a bridge at ${x}, ${z}`); }

// a fence stops the car from either side; so does the side of a bridge, both on it and beside it
const flat = { ...C, walls: [[-100, 20, 100, 20, true]], posts: [], trunks: [], ground: () => 10, roadDist: () => 4, step: () => -1e9, decks: [{ k: 0, w: [4, 4], l: '1', r: '1', p: [300, -200, 10.4, 300, 200, 10.4] }], land: new Uint8Array(C.land.length).fill(1) };
const w = new World(flat); w.shore.clear(); const p = new Player(w), run = (x, z, yaw) => { p.place(x, z, 10, yaw); for (let i = 0; i < 360; i++) p.step(1 / 60, { steer: 0, gas: 1, brake: 0 }, [], null); return p; };
assert(run(0, 0, 0).z < 19, 'through the fence'); assert(run(0, 40, Math.PI).z > 21, 'through the fence from behind'); assert(run(300, 0, Math.PI / 2).x < 304, 'off the bridge'); assert(run(330, 0, -Math.PI / 2).x > 304, 'through the side of the bridge');

// roundabouts: rings that go clockwise, and traffic that flows round one without running into itself
let right = 0, wrong = 0; for (const e of C.edges) if (e[10] & 4) { const p = e[14]; let s = 0; for (let i = 0; i + 8 < p.length; i += 3) s += (p[i + 3] - p[i]) * (p[i + 7] - p[i + 4]) - (p[i + 4] - p[i + 1]) * (p[i + 6] - p[i + 3]); if (!e[2] === !e[3]) wrong++; else if (Math.abs(s) > 1) (e[2] ? s > 0 : s < 0) ? right++ : wrong++; }
assert(right > 50 && wrong < right * .05, `${right} pieces of roundabout go clockwise, ${wrong} do not`);
{ const T = new Traffic(roads, { max: 40, seed: 7 }), [X, Z] = [-834, 974], on = new Set(); let turned = 0, touch = 0; const was = new Map(); for (let i = 0; i < 30 * 90; i++) { roads.time += 1 / 30; T.step(1 / 30, X, Z); for (const c of T.cars) { if (Math.hypot(c.x - X, c.z - Z) > 26) { was.delete(c); continue; } on.add(c); const w = was.get(c); if (w) turned += Math.atan2(Math.sin(c.yaw - w), Math.cos(c.yaw - w)) < -.002 && Math.hypot(c.x - X, c.z - Z) < 18; was.set(c, c.yaw); } if (i % 15 === 0) for (const a of T.cars) for (const b of T.cars) if (a !== b && was.has(a) && was.has(b) && Math.hypot(a.x - b.x, a.z - b.z) < 1.9) touch++; }
  console.log({ clockwise: right, other: wrong, through: on.size, turned, touch }); assert(on.size > 8 && turned > 200 && touch < 6, 'traffic on the roundabout'); }
console.log('roads ok');
