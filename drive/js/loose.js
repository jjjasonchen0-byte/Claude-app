import * as THREE from 'three';
import { CITY } from './gpu.js';
// Things that stand in the city and give way when something drives into them. Lamp posts and traffic lights shear off at the foot and topple, bins, benches and bus stop poles are thrown,
// young trees break, bushes are pushed over and slowly rise again, and a grown tree stops the car but shakes and drops leaves.
// How they fall, bounce and come to rest is Jolt's work (physics.js). Everything is an item of a Scatter (cull.js): while it moves it carries its own matrix, so nothing new is drawn.
const FAR = 420;
//   m: kilograms   snap: metres a second it withstands   mid: height of its centre   way: length over which its weight is spread
//   pts: the corners it falls on, [x, y, z] from its foot   pitch: how it rings
export const LOOSE = {
  lamp: { m: 120, snap: 4.5, mid: 3.4, way: 8, pitch: 210, pts: [[0, .05, 0], [0, 4, 0], [0, 7.6, 0], [.15, 8.2, 2.2], [-.15, 8.2, 1.6]] },
  light: { m: 85, snap: 3.5, mid: 1.8, way: 4, pitch: 290, pts: [[.1, .05, .1], [-.1, .05, -.1], [0, 2, 0], [.3, 4, .1], [-.3, 4, .1], [0, 3.4, .3]] },
  bin: { m: 28, snap: .6, mid: .5, way: 1.1, pitch: 130, pts: [[.27, 0, 0], [-.27, 0, 0], [0, 0, .27], [0, 0, -.27], [.29, 1.1, 0], [-.29, 1.1, 0], [0, 1.1, .29], [0, 1.1, -.29]] },
  bench: { m: 70, snap: 1.2, mid: .45, way: 1.7, pitch: 0, pts: [[.85, 0, .25], [-.85, 0, .25], [.85, 0, -.25], [-.85, 0, -.25], [.85, .92, -.38], [-.85, .92, -.38], [.85, .46, .25], [-.85, .46, .25]] },
  pole: { m: 25, snap: 1.5, mid: 1.3, way: 2.7, pitch: 340, pts: [[0, 0, .5], [.25, 2.7, .5], [-.25, 2.7, .5], [0, 1.4, .5]] },
  stop: { m: 420, snap: 9, mid: 1.2, way: 3.4, pitch: 170, pts: [[1.7, 0, -1.1], [-1.7, 0, -1.1], [1.7, 0, .2], [-1.7, 0, .2], [1.7, 2.5, -1.2], [-1.7, 2.5, -1.2], [1.7, 2.5, .2], [-1.7, 2.5, .2]] },
  table: { m: 34, snap: .5, mid: .45, way: 1.5, pitch: 260, pts: [[.37, .75, 0], [-.37, .75, 0], [0, .75, .37], [0, .75, -.37], [.86, 0, .19], [.86, 0, -.19], [-.86, 0, .19], [-.86, 0, -.19]] },
  shade: { m: 30, snap: .8, mid: 1.4, way: 2.6, pitch: 0, pts: [[.26, 0, 0], [-.26, 0, 0], [0, 0, .26], [0, 0, -.26], [1.3, 2.1, 0], [-1.3, 2.1, 0], [0, 2.1, 1.3], [0, 2.1, -1.3], [0, 2.6, 0]] },
  sapling: { m: 140, snap: 5, mid: 2.6, way: 7, pitch: 0, wood: true, pts: [[0, 0, 0], [0, 3, 0], [1.6, 6, 0], [-1.6, 6, 0], [0, 6, 1.6], [0, 6, -1.6], [0, 9, 0]] },
  tree: { fixed: true, wood: true }, timber: { fixed: true, wood: true } };

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), a = V(), b = V(), c = V(), M = new THREE.Matrix4(), S = V();
// What a blow at height y does to a free rod: the speed its centre takes on, and how fast it turns. v: speed of what hits it
export function kicked(k, v, y, s = 1) { const r = y - k.mid * s, i = (k.way * s) ** 2 / 12, u = 1.05 * v / (1 + r * r / i); return [u, u * r / i]; }

export class Loose {
  constructor(world, physics) { this.w = world; this.ph = physics; world.loose = this; this.down = []; this.events = []; this.bent = new Map(); this.rustle = 0; this.jolt = { x: 0, z: 0, ax: 0, az: 0, a: 0, t: 0 }; CITY.cJolt = { value: new THREE.Vector4() };
    this.bushes = world.C.bushes?.at || new Map(); }
  // A body met a post that is a thing. True: it gave way, and the body drives on a little slower
  give(post, body, x, z, nx, nz) {
    const t = post[3], k = LOOSE[t.kind], rx = x - body.x, rz = z - body.z, v = -((body.vx + body.r * rz) * nx + (body.vz - body.r * rx) * nz); if (k.fixed || v < k.snap * (k.wood ? t.it[4] * 1.6 : 1)) return false;
    const [u, w] = kicked(k, v, .5, t.it[4]), m = k.m * (k.wood ? t.it[4] ** 2 * 1.6 : 1), dv = Math.min(v * .5, m * u / body.k.M + k.snap * .1); body.vx += nx * dv; body.vz += nz * dv; body.hitK = Math.max(body.hitK, Math.min(4, dv * 1.5)); body.contact = [x, z, dv];
    this.wake(t, post, -nx * u + (Math.random() - .5) * .5, k.wood ? .3 : .6 + v * .05, -nz * u + (Math.random() - .5) * .5, -nz * w, nx * w); this.events.push({ kind: t.kind, x, y: body.y + .4, z, v, pitch: k.pitch, wood: k.wood }); return true;
  }
  // from here on it is a body of Jolt's: its corners, a hand wide, are the shape
  wake(t, post, vx, vy, vz, wx, wz) {
    const [x, y, z, yaw, s] = t.home ||= [...t.it.slice(0, 5)], k = LOOSE[t.kind], r = .07; post[4] ??= post[2]; post[2] = -9; Object.assign(t, { post, s, q: new THREE.Quaternion().setFromAxisAngle(UP, yaw), p: V(x, y + k.mid * s, z) });
    const shape = this.ph.hull(`${t.kind} ${s.toFixed(2)}`, k.pts.flatMap(([a, b, c]) => [[r, 0], [-r, 0], [0, r], [0, -r]].flatMap(([e, f]) => [[a * s + e, (b - k.mid) * s + .01, c * s + f], [a * s + e, (b - k.mid) * s + .06, c * s + f]])));
    t.body = this.ph.throw(shape, t.p.toArray(), t.q.toArray(), [vx, vy, vz], [wx, (Math.random() - .5) * 2, wz], k.m * (k.wood ? s * s : 1), { mu: .7, e: .15, top: 6 + Math.hypot(vx, vz) * 1.4, damp: k.wood ? 1.6 : .9, reach: k.way * s * .7 + 1 }); this.down.push(t); for (const f of t.drop || []) f(true);
  }
  // back where it was, once nobody is near
  restore(t) { t.post[2] = t.post[4]; t.it.m = null; t.it[0] = t.home[0]; t.it[1] = t.home[1]; t.it[2] = t.home[2]; t.sc.dirty = true; t.move?.(null); for (const f of t.drop || []) f(false); this.down.splice(this.down.indexOf(t), 1); if (t.body) this.ph.remove(t.body); t.body = null; }
  // a trunk was hit and stayed: it sways, and leaves come down
  shake(t, v, nx, nz) { Object.assign(this.jolt, { x: t.it[0], z: t.it[2], ax: -nx, az: -nz, a: Math.min(1, v * .09), t: 0 }); this.events.push({ kind: 'tree', x: t.it[0], y: t.it[1], z: t.it[2], v, r: t.w * t.it[4], h: t.h * t.it[4], wood: true }); }
  step(dt, me) {
    for (const t of [...this.down]) { if (Math.hypot(t.p.x - me.x, t.p.z - me.z) > FAR) this.restore(t); else if (t.body?.moved) { t.p.fromArray(t.body.p); t.q.fromArray(t.body.q); t.body.moved = false; this.pose(t); } }
    const j = this.jolt; if (j.a > .01) { j.t += dt; j.a *= Math.exp(-dt * 1.5); const s = Math.sin(j.t * 11) * j.a; CITY.cJolt.value.set(j.x, j.z, j.ax * s, j.az * s); } else CITY.cJolt.value.set(0, 0, 0, 0);
    this.brush(dt, me);
  }
  corner(t, p, out) { return out.set(p[0], p[1] - LOOSE[t.kind].mid, p[2]).multiplyScalar(t.s).applyQuaternion(t.q); }
  pose(t) { const k = LOOSE[t.kind]; this.corner(t, [0, 0, 0], a).add(t.p); M.compose(a, t.q, S.setScalar(t.s)); (t.it.m ||= new Float32Array(16)).set(M.elements); t.it[0] = a.x; t.it[1] = a.y; t.it[2] = a.z; t.sc.dirty = true; t.move?.(M, k); }
  // bushes: flat under the car, rising again within half a minute
  brush(dt, me) {
    const s = this.w.C.bushes; if (!s) return; let n = 0; if (!me.deck && !me.air) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const it of this.bushes.get((Math.floor(me.x / 8) + i) * 65536 + Math.floor(me.z / 8) + j) || []) { const x = it[0] - me.x, z = it[2] - me.z, f = x * me.dx + z * me.dz, q = x * me.dz - z * me.dx, r = .55 * it[4]; if (f < me.k.tail - r || f > me.k.nose + r || Math.abs(q) > me.half + r) continue; const o = this.bent.get(it) || { a: 0 }, d = Math.hypot(me.vx, me.vz); if (d > .5) { o.x = me.vx / d + me.dz * Math.sign(q) * .5; o.z = me.vz / d - me.dx * Math.sign(q) * .5; } else { o.x ??= me.dx; o.z ??= me.dz; } o.to = 1; o.t = 0; this.bent.set(it, o); n++; if (o.a < .5 && d > 2) this.events.push({ kind: 'bush', x: it[0], y: it[1] + .5, z: it[2], v: d, wood: true, r: .6, h: 1 }); }
    this.rustle = n ? Math.min(1, me.speed / 8) : 0; if (n) { const k = Math.exp(-dt * Math.min(2, n * .5)); me.vx *= k; me.vz *= k; }
    for (const [it, o] of this.bent) { o.t += dt; if (o.t > .15) o.to = Math.max(0, .75 - o.t / 40); o.a += (o.to - o.a) * Math.min(1, dt * (o.to > o.a ? 16 : 1.5)); if (!o.to && o.a < .02) { this.bent.delete(it); it.m = null; s.dirty = true; continue; } Q.setFromAxisAngle(b.set(o.z, 0, -o.x).normalize(), o.a * 1.15); const k = it[4]; M.makeRotationY(it[3]).scale(S.set(k, k * (1 - o.a * .5), k)).premultiply(R.makeRotationFromQuaternion(Q)).setPosition(it[0], it[1], it[2]); (it.m ||= new Float32Array(16)).set(M.elements); s.dirty = true; }
  }
}
const Q = new THREE.Quaternion(), R = new THREE.Matrix4();
