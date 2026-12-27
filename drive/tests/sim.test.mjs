// node --import ./tests/three.mjs tests/sim.test.mjs   – runs the city for three minutes without a screen
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { loadCity } from '../js/data.js'; import { Path } from '../js/path.js'; import { Roads, Traffic, Walkers, PERIOD } from '../js/sim.js';
globalThis.fetch = async (u) => new Response(readFileSync(new URL('../' + u, import.meta.url)));
const C = await loadCity(), roads = new Roads(C);
// data: George Street is on land and between kerbs, Hyde Park is not a road, the QVB has a roof
assert(C.roadDist(-57, -964) > 0); assert(C.roadDist(180, 330) < 0); assert(C.topAt(-241, 328) > 40); const P = new Path([0, 0, 0, 10, 0, 1, 10, 10, 2]); assert.equal(P.length, 20); assert.equal(P.at(15).z, 5);
// every street photo lies on an outside wall of a real building, above the footpath, and names its photographer and licence
{ const S = JSON.parse(readFileSync(new URL('../assets/street/walls.json', import.meta.url))); assert(S.walls.length); for (const p of S.photos) { assert(p[1], p[0]); assert(/^(CC0|Public domain|CC BY)/.test(p[2]), p[0]); assert(p[4].startsWith('https://commons.wikimedia.org/')); }
  for (const [ax, az, bx, bz, foot, top, ...uv] of S.walls) { const on = C.outlines.some(([q], i) => q.some(([px, pz], k) => { const [rx, rz] = q[(k + 1) % q.length], l = Math.hypot(rx - px, rz - pz), dx = (rx - px) / l, dz = (rz - pz) / l, d = (x, z) => { const t = (x - px) * dx + (z - pz) * dz; return Math.abs((x - px) * dz - (z - pz) * dx) < .3 && t > -.5 && t < l + .5; }; return (bx - ax) * dx + (bz - az) * dz > 0 && d(ax, az) && d(bx, bz) && top <= (C.A.bb[i * 11 + 4] - C.A.bb[i * 11 + 10]) / 10 + 1; })); assert(on, `photo wall ${ax}, ${az} is not on a building`); assert(foot >= -2 && top > foot + 1 && uv.every((v) => v >= 0 && v <= 1)); } }
// lights: never two greens at once, and people only walk while the road they cross is red
const J = [...roads.shift.keys()]; for (let t = 0; t < PERIOD; t += .5) { roads.time = t; for (const j of J) { assert(!(roads.light(j, 0) < 2 && roads.light(j, 1) < 2)); for (const p of [0, 1]) if (roads.walk(j, p)) assert.equal(roads.light(j, 1 - p), 2); } }
let worst = 0, moved = 0, hits = 0, red = 0, off = 0, n = 0, peds = 0, wet = 0, stuck = 0;
for (const [px, pz] of [[-110, -783], [-121, 664], [336, 212], [129, -592]]) {
  const T = new Traffic(roads, { max: 45, seed: 3 }), W = new Walkers(roads, { max: 80 }); for (const l of [...roads.lanes, ...roads.turns]) { l.cars.length = 0; l.held?.clear(); } roads.time = 0; const seen = new Map();
  for (let i = 0; i < 45 * 30; i++) {
    const dt = 1 / 30; roads.time += dt; T.obs = W.list.filter((p) => p.road).map((p) => ({ x: p.x, y: p.y, z: p.z, r: .45 })); const was = new Map(T.cars.map((c) => [c, c.seg])); const t0 = performance.now(); T.step(dt, px, pz); W.step(dt, px, pz, T.cars, null); worst = Math.max(worst, i > 60 ? performance.now() - t0 : 0);
    for (const c of T.cars) { n++; moved += c.v * dt; if (!c.seg.lane && was.get(c)?.lane && roads.light(c.seg.from.j, c.seg.from.phase) === 2) red++; if (!c.seg.up && C.roadDist(c.x, c.z) < -.6) off++; if (c.still > 40) stuck++; assert(Number.isFinite(c.x + c.z + c.yaw + c.v)); }
    if (i % 15 === 0) for (let a = 0; a < T.cars.length; a++) for (let b = a + 1; b < T.cars.length; b++) { const p = T.cars[a], q = T.cars[b]; if (p.seg === q.seg && Math.hypot(p.x - q.x, p.z - q.z) < 2.2) hits++; }
    for (const w of W.list) { peds++; if (!C.land[Math.floor((w.z - C.play[1]) / 2) * C.map[0] + Math.floor((w.x - C.play[0]) / 2)]) wet++; assert(Number.isFinite(w.x + w.z + w.y)); }
  }
  assert(T.cars.length > 20, 'few cars at ' + px); assert(W.list.length > 40, 'few people at ' + px);
}
console.log({ meanSpeedKmh: +(moved / n * 30 * 3.6).toFixed(1), ranRed: red, offRoadPct: +(off / n * 100).toFixed(2), overlaps: hits, stuckPct: +(stuck / n * 100).toFixed(2), pedsInWaterPct: +(wet / peds * 100).toFixed(2), worstStepMs: +worst.toFixed(2) });
assert(moved / n * 30 > 1.5, 'traffic is jammed'); assert(off / n < .06); assert(hits < 25); assert(wet / peds < .02); assert(red < 5); console.log('ok');
// the car: about five seconds to 100 km/h, stops in about 40 m, corners without spinning, bounces off walls, falls off nothing
import { Player, World } from '../js/player.js'; C.walls ||= [[20, -100, 20, 100], [20, 100, 20, -100]]; C.posts ||= []; C.trunks ||= [];
const flat = { ...C, ground: () => 10, roadDist: () => 4, decks: [], land: new Uint8Array(C.land.length).fill(1) }, w = new World(flat), p = new Player(w), go = (s, inp) => { for (let i = 0; i < s * 60; i++) p.step(1 / 60, { steer: 0, gas: 0, brake: 0, ...inp }, [], T0); }, T0 = null;
p.place(0, 0, 10, Math.PI / 2 * 0); let t = 0; while (p.fwd < 27.78 && t < 15) { go(1 / 60, { gas: 1 }); t += 1 / 60; } const z0 = p.z; while (p.fwd > .1) go(1 / 60, { brake: 1 }); const stop = p.z - z0; p.place(-900, 0, 10, 0); go(3, { gas: .6 }); const v = p.speed; go(2, { gas: .35, steer: .6 }); const drift = Math.abs(p.lat / p.fwd), turned = p.yaw; p.place(0, 0, 10, Math.PI / 2); go(4, { gas: 1 }); const wallX = p.x;
p.place(-900, 0, 10, 0); go(2, { brake: 1 }); console.log({ zeroTo100: +t.toFixed(2), stopM: +stop.toFixed(1), v: +v.toFixed(1), drift: +drift.toFixed(2), turned: +turned.toFixed(2), wallX: +wallX.toFixed(2), reverse: +p.fwd.toFixed(1) });
assert(t > 3.5 && t < 7); assert(stop > 30 && stop < 50); assert(drift < .25); assert(turned < -.6, 'right turn'); assert(wallX < 20); assert(p.fwd < -2); console.log('car ok');
// steering at a standstill turns the front wheels and nothing else; rolling slowly, the car follows the circle its wheels point round
for (const side of [-1, 1]) { p.place(-900, 0, 10, 0); go(3, { steer: side }); assert(Math.abs(p.steer) > .5, 'wheels turned'); assert(Math.abs(p.yaw) < 1e-3 && Math.hypot(p.x + 900, p.z) < 1e-3 && Math.abs(p.roll) < 1e-3, `car moved while standing: yaw ${p.yaw.toFixed(3)}`); }
p.place(-900, 0, 10, 0); while (p.fwd < 1.4) go(1 / 60, { gas: .15, steer: -1 }); { const y = p.yaw, d = p.fwd; go(1, { gas: .02, steer: -1 }); const want = (d + p.fwd) / 2 * Math.tan(p.steer) / 2.8; assert(Math.abs(p.yaw - y - want) < .12 * want, `turned ${(p.yaw - y).toFixed(3)}, wheels say ${want.toFixed(3)}`); } console.log('steering ok');
// dirt: a wheel on dry grass gathers dust, on wet grass mud; it stays on the road, rain rinses it, a wash clears it; low panels and wheels catch it first
import { Grime, mask } from '../js/grime.js'; let grass = true; const soil = { ...flat, roadDist: () => grass ? -5 : 4, A: { ...C.A, green: new Uint8Array(C.A.green.length).fill(255) } }, G = new Grime(soil, { value: null }, [0, 0]), car = { x: 0, y: 10, z: 0, dx: 0, dz: 1, speed: 14, slip: 0, skid: 0, brake: 0, wh: [10, 10, 10, 10] };
const drive = (s, rain, wet) => { for (let i = 0; i < s * 30; i++) { car.z += 14 / 30; G.step(1 / 30, car, rain, wet); } return [G.mud, G.dust]; };
const [m1, d1] = drive(6, 0, 0), [m2] = drive(8, 1, 1); assert(m1 < .15 && d1 > .15, 'dry grass is dust'); assert(m2 > .5, 'wet grass is mud'); grass = false; const [m3] = drive(10, 0, 0); assert(m3 > m2 - .01, 'mud stays'); const [m4, d4] = drive(20, 1, 1); assert(m4 < m3 && m4 > .3 && d4 < .05, 'rain rinses dust, not mud'); G.wash(); assert.deepEqual([G.mud, G.dust], [0, 0]);
assert(mask(0, .3, -2, 0) > mask(0, 1.2, 0, 0) + .5 && mask(0, 0, 0, 1) === 1); assert([...G.g.attributes.position.array].every(Number.isFinite)); console.log('dirt ok', { m1, d1, m2, m3, m4 });
// every car: the maker's 0-100 time and top speed, a sane stop and corner, and a model whose wheels sit where the driving maths has them
import { CARS } from '../js/cars.js';
for (const k of Object.values(CARS)) {
  const q = new Player(w, k), run = (s, inp) => { for (let i = 0; i < s * 60; i++) q.step(1 / 60, { steer: 0, gas: 0, brake: 0, ...inp }, [], null); }; q.place(-900, 0, 10, 0); let t = 0; while (q.fwd < 27.78 && t < 15) { run(1 / 60, { gas: 1 }); t += 1 / 60; } const z = q.z; while (q.fwd > .1) run(1 / 60, { brake: 1 }); const stop = q.z - z;
  q.place(-900, 0, 10, 0); for (let i = 0; i < 50; i++) { q.z = 0; run(1, { gas: 1 }); } const top = q.fwd * 3.6; q.place(-900, 0, 10, 0); run(3, { gas: .5 }); run(2, { gas: .2, steer: .6 }); const turn = q.yaw, slide = Math.abs(q.lat / q.fwd); q.place(-900, 0, 10, 0); run(2, { brake: 1 });
  console.log(k.name, { t100: +t.toFixed(2), stop: +stop.toFixed(1), top: Math.round(top), turn: +turn.toFixed(2), slide: +slide.toFixed(2), reverse: +q.fwd.toFixed(1) });
  if (k.t100) assert(Math.abs(t / k.t100 - 1) < .05, `0-100 in ${t.toFixed(2)} s, should be ${k.t100}`); if (k.vmax) assert(Math.abs(top / k.vmax - 1) < .04, `top speed ${top}`); assert(stop > 30 && stop < 45); assert(turn < -.5 && slide < .25); assert(q.fwd < -1.5);
  const glb = readFileSync(new URL('../' + k.file, import.meta.url)), G = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12))), at = (n) => G.nodes.find((o) => o.name === n)?.translation; assert(Math.abs(glb.length / k.bytes - 1) < .02, 'size for the progress bar');
  if (k.id !== 'concept') { const [x, y, z] = at('WheelFrontL'), r = at('WheelRearR'); assert(Math.hypot(x - k.track, y - k.rw, z - k.A) < .01 && Math.abs(r[2] + k.B) < .03 && r[0] < 0, k.name + ' wheels'); assert(!!at('InteriorSteeringCylinder') === !!k.eye); assert(/CC-BY-4.0/.test(G.asset.copyright)); }
} console.log('cars ok');
