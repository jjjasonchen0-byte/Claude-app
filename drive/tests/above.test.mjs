import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Above, way, until } from '../js/above.js';
const from = { x: -300, y: 0, z: 100, d: 9600 }, to = { x: 6100, y: 12, z: 2400, yaw: -.4 };
test('the way down starts where the title camera is and ends behind the car, looking its way', () => {
  const a = way(0, from, to), b = way(1, from, to);
  assert.deepEqual([a.x, a.y, a.z, a.d], [-300, 0, 100, 9600]); assert.ok(Math.abs(a.pitch - Math.PI / 3) < 1e-9, '60 degrees'); assert.equal(a.yaw, Math.PI);
  assert.deepEqual([b.x, b.y, b.z], [6100, 12, 2400]); assert.ok(Math.abs(b.d - 7) < 1e-9 && b.pitch < .3); assert.ok(Math.abs(Math.sin(b.yaw - to.yaw)) < 1e-9 && Math.cos(b.yaw - to.yaw) > 0);
});
test('it only ever comes closer, without a jump', () => {
  let p = way(0, from, to); for (let i = 1; i <= 400; i++) { const q = way(i / 400, from, to); assert.ok(q.d < p.d + 1e-9); assert.ok(p.d / q.d < 1.05, `too fast at ${i}`); assert.ok(Math.hypot(q.x - p.x, q.z - p.z) < Math.max(.5, p.d * .06), `sideways at ${i}`); assert.ok(Math.abs(q.yaw - p.yaw) < .05 && Math.abs(q.pitch - p.pitch) < .03); p = q; }
});
test('it waits high up until the streets are built', () => { const t = until(2300, from); assert.ok(Math.abs(way(t, from, to).d - 2300) < 1); assert.equal(until(2300, { ...from, d: 2000 }), 0); });
test('the picture has all of Sydney, and says what is water', async () => {
  const b = await readFile(new URL('../assets/sydney/above.bin', import.meta.url)), n = b.readUInt32LE(0), H = JSON.parse(b.subarray(4, 4 + n)), has = new Set(H.cells.map(([i, j]) => `${i},${j}`)), sq = (x, z) => has.has(`${Math.floor(x / 1024)},${Math.floor(z / 1024)}`);
  for (const [x, z] of [[60, 60], [-2279, -8095], [-27492, -10713], [-14086, 18017], [6109, 2378]]) assert.ok(sq(x, z)); assert.ok(!sq(10500, 8000), 'the open sea needs no square'); for (const [, , o, l] of [[0, 0, ...H.base], ...H.cells]) assert.equal(b.toString('latin1', 4 + n + o + 8, 4 + n + o + 12) + (4 + n + o + l <= b.length), 'WEBPtrue');
});
test('there are lights for the night, for the same piece of land', async () => {
  const b = await readFile(new URL('../assets/sydney/lights.webp', import.meta.url)); assert.equal(b.toString('latin1', 8, 15), 'WEBPVP8'); const at = b.indexOf(Buffer.from([0x9d, 1, 0x2a])); assert.deepEqual([b.readUInt16LE(at + 3) & 16383, b.readUInt16LE(at + 5) & 16383], [44032 / 8, 36864 / 8]);
});
test('by day the lights were never fetched, and putting the picture away still works', () => {
  const gone = [], bin = (n) => ({ dispose: () => gone.push(n) }), a = Object.assign(new Above(), { mesh: { removeFromParent() {}, geometry: bin('g'), material: bin('m') }, u: { tAll: { value: bin('all') }, tLit: { value: null } } }); a.dispose(); assert.deepEqual(gone, ['g', 'm', 'all']);
});
