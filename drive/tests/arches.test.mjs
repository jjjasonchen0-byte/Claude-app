// node --import ./tests/three.mjs --test tests/arches.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import * as THREE from 'three'; import { opened, seat } from '../js/arches.js';
let seed = 1; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647;
test('an opening takes away what is inside it and nothing else', () => {
  const h = [{ y: .4, z: 1, r: .4, x: .5 }, { y: .4, z: -1, r: .4, x: .6, out: .9 }], inside = (v, e) => h.some((q) => { const a = Math.abs(v.x); return a > q.x + e && a < (q.out ?? 9) - e && Math.hypot(v.y - q.y, v.z - q.z) < q.r - 2 * e; });
  const any = (a, b, c) => { let u = R(), w = R(); if (u + w > 1) { u = 1 - u; w = 1 - w; } return a.clone().addScaledVector(b.clone().sub(a), u).addScaledVector(c.clone().sub(a), w); }, size = (a, b, c) => b.clone().sub(a).cross(c.clone().sub(a)).length() / 2;
  let was = 0, is = 0; for (let n = 0; n < 1500; n++) {
    const p = Array.from({ length: 9 }, (_, i) => [R() * 2.4 - 1.2, R() * 1.4 - .2, R() * 4 - 2][i % 3]), g = new THREE.BufferGeometry(); if (n % 2) for (let i = 3; i < 9; i++) p[i] = p[i % 3] + (R() - .5) * .3; g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex([0, 1, 2]); const o = opened(g, h), at = (G, i) => new THREE.Vector3().fromBufferAttribute(G.attributes.position, G.index.getX(i));
    for (let i = 0; i < o.index.count; i += 3) { const t = [at(o, i), at(o, i + 1), at(o, i + 2)]; is += size(...t); for (let k = 0; k < 20; k++) assert.ok(!inside(any(...t), .002)); }
    const t = [at(g, 0), at(g, 1), at(g, 2)], A = size(...t); for (let k = 0; k < 200; k++) if (!inside(any(...t), 0)) was += A / 200;
  }
  assert.ok(Math.abs(is / was - 1) < .01, `${is} left, ${was} expected`);
});
test('the body rides up so that no wheel rises further into it than its room', () => {
  const at = [.78, 1.4, -1.3], room = [.02, .03]; assert.deepEqual(seat([0, .01, -.1, .02], at, room, 0, 0, 0), [0, 0, 0]);
  for (let n = 0; n < 5000; n++) { const up = [0, 0, 0, 0].map(() => R() * .23 - .1), heave = R() * .06 - .03, pitch = R() * .1 - .05, roll = R() * .1 - .05, [lift, nod, lean] = seat(up, at, room, heave, pitch, roll);
    up.forEach((u, i) => { const body = heave + lift + (i & 1 ? -1 : 1) * at[0] * (roll + lean) - (i < 2 ? at[1] : at[2]) * (pitch + nod); assert.ok(u - body < room[i >> 1] + 1e-9, `wheel ${i}: ${u - body}`); }); assert.ok(lift < .2); }
});
