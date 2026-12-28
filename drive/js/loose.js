import * as THREE from 'three';
import { CITY } from './gpu.js';
// Things that stand in the city and give way when something drives into them. Lamp posts and traffic lights shear off at the foot and topple, bins, benches and bus stop poles are thrown,
// young trees break, bushes are pushed over and slowly rise again, and a grown tree stops the car but shakes and drops leaves.
// Everything is an item of a Scatter (cull.js): while it moves it carries its own matrix, so nothing new is drawn and nothing is made while driving.
const G = 9.8, AWAKE = 14, FAR = 420;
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
  constructor(world) { this.w = world; world.loose = this; this.on = []; this.down = []; this.events = []; this.bent = new Map(); this.rustle = 0; this.jolt = { x: 0, z: 0, ax: 0, az: 0, a: 0, t: 0 }; CITY.cJolt = { value: new THREE.Vector4() };
    const g = this.bushes = new Map(); for (const it of world.C.bushes?.items || []) { const k = Math.floor(it[0] / 8) * 65536 + Math.floor(it[2] / 8); g.get(k)?.push(it) || g.set(k, [it]); } }
  // A body met a post that is a thing. True: it gave way, and the body drives on a little slower
  give(post, body, x, z, nx, nz) {
    const t = post[3], k = LOOSE[t.kind], rx = x - body.x, rz = z - body.z, v = -((body.vx + body.r * rz) * nx + (body.vz - body.r * rx) * nz); if (k.fixed || v < k.snap * (k.wood ? t.it[4] * 1.6 : 1)) return false;
    const [u, w] = kicked(k, v, .5, t.it[4]), m = k.m * (k.wood ? t.it[4] ** 2 * 1.6 : 1), dv = Math.min(v * .5, m * u / body.k.M + k.snap * .1); body.vx += nx * dv; body.vz += nz * dv; body.hitK = Math.max(body.hitK, Math.min(4, dv * 1.5)); body.contact = [x, z, dv];
    this.wake(t, post, -nx * u + (Math.random() - .5) * .5, k.wood ? .3 : .6 + v * .05, -nz * u + (Math.random() - .5) * .5, -nz * w, nx * w); this.events.push({ kind: t.kind, x, y: body.y + .4, z, v, pitch: k.pitch, wood: k.wood }); return true;
  }
  wake(t, post, vx, vy, vz, wx, wz) {
    const [x, y, z, yaw, s] = t.home ||= [...t.it.slice(0, 5)], k = LOOSE[t.kind]; post[4] ??= post[2]; post[2] = -9; Object.assign(t, { post, s, q: new THREE.Quaternion().setFromAxisAngle(UP, yaw), p: V(x, y + k.mid * s, z), v: V(vx, vy, vz), w: V(wx, (Math.random() - .5) * 2, wz), rest: 0, age: 0 });
    if (this.on.length >= AWAKE) this.sleep(this.on[0]); this.on.push(t); this.down.push(t); for (const f of t.drop || []) f(true);
  }
  sleep(t) { this.on.splice(this.on.indexOf(t), 1); }
  // back where it was, once nobody is near
  restore(t) { t.post[2] = t.post[4]; t.it.m = null; t.it[0] = t.home[0]; t.it[1] = t.home[1]; t.it[2] = t.home[2]; t.sc.dirty = true; t.move?.(null); for (const f of t.drop || []) f(false); this.down.splice(this.down.indexOf(t), 1); if (this.on.includes(t)) this.sleep(t); }
  // a trunk was hit and stayed: it sways, and leaves come down
  shake(t, v, nx, nz) { Object.assign(this.jolt, { x: t.it[0], z: t.it[2], ax: -nx, az: -nz, a: Math.min(1, v * .09), t: 0 }); this.events.push({ kind: 'tree', x: t.it[0], y: t.it[1], z: t.it[2], v, r: t.w * t.it[4], h: t.h * t.it[4], wood: true }); }
  // cars: as in ragdoll.js, those near the player
  step(dt, me, cars) {
    const n = Math.max(1, Math.ceil(dt * 100)), h = dt / n, { w } = this; for (let i = 0; i < n; i++) for (const t of this.on) this.move(t, h, cars, w, i);
    for (const t of [...this.down]) { if (Math.hypot(t.p.x - me.x, t.p.z - me.z) > FAR) { this.restore(t); continue; } if (this.on.includes(t)) { this.pose(t); if (t.rest > .7) this.sleep(t); } else for (const o of cars) if (Math.hypot(o.vx, o.vz) > .3 && Math.hypot(o.x - t.p.x, o.z - t.p.z) < LOOSE[t.kind].way * .6 + 4 && this.inside(t, o)) { t.rest = 0; if (this.on.length < AWAKE) this.on.push(t); break; } }
    const j = this.jolt; if (j.a > .01) { j.t += dt; j.a *= Math.exp(-dt * 1.5); const s = Math.sin(j.t * 11) * j.a; CITY.cJolt.value.set(j.x, j.z, j.ax * s, j.az * s); } else CITY.cJolt.value.set(0, 0, 0, 0);
    this.brush(dt, me);
  }
  corner(t, p, out) { return out.set(p[0], p[1] - LOOSE[t.kind].mid, p[2]).multiplyScalar(t.s).applyQuaternion(t.q); }
  inside(t, o) { for (const p of LOOSE[t.kind].pts) { this.corner(t, p, a).add(t.p); const x = a.x - o.x, z = a.z - o.z, f = x * o.dx + z * o.dz, s = x * o.dz - z * o.dx; if (f > o.tail - .1 && f < o.nose + .1 && Math.abs(s) < o.half + .1 && a.y < o.y + o.roof && a.y > o.y - .3) return true; } return false; }
  move(t, h, cars, w, turn) {
    const k = LOOSE[t.kind], I = (k.way * t.s) ** 2 / 12; t.age += h; t.v.y -= G * h; t.v.multiplyScalar(1 - h * .05); t.w.multiplyScalar(1 - h * (k.wood ? 1.6 : .4)); t.p.addScaledVector(t.v, h); const l = t.w.length(); if (l > 1e-4) t.q.premultiply(Q.setFromAxisAngle(b.copy(t.w).divideScalar(l), l * h)).normalize();
    // one contact: n points out of what was met. The blow is shared between its speed and its spin, all sums per kilogram
    const meet = (r, nx, ny, nz, deep, ox = 0, oz = 0, e = .15, mu = .5) => { b.copy(t.w).cross(r).add(t.v); b.x -= ox; b.z -= oz; const vn = b.x * nx + b.y * ny + b.z * nz; t.p.x += nx * deep; t.p.y += ny * deep; t.p.z += nz * deep; if (vn >= 0) return 0; const arm = (x, y, z) => { c.set(r.y * z - r.z * y, r.z * x - r.x * z, r.x * y - r.y * x); return 1 + c.lengthSq() / I; }, push = (x, y, z, q) => { t.v.x += x * q; t.v.y += y * q; t.v.z += z * q; c.set(r.y * z - r.z * y, r.z * x - r.x * z, r.x * y - r.y * x); t.w.addScaledVector(c, q / I); }, q = -(1 + (vn < -1 ? e : 0)) * vn / arm(nx, ny, nz); const tx = b.x - vn * nx, ty = b.y - vn * ny, tz = b.z - vn * nz, m = Math.hypot(tx, ty, tz); push(nx, ny, nz, q); if (m > 1e-3) push(-tx / m, -ty / m, -tz / m, Math.min(mu * q, m / arm(tx / m, ty / m, tz / m))); return q; };
    let low = 0; for (const p of k.pts) {
      const r = this.corner(t, p, a).clone(), x = t.p.x + r.x, y = t.p.y + r.y, z = t.p.z + r.z, g = w.floor(x, z, y + .4); if (y < g) { low++; meet(r, 0, 1, 0, Math.min(.05, (g - y) * .5)); }
      for (const o of cars) { const ex = x - o.x, ez = z - o.z, f = ex * o.dx + ez * o.dz, s = ex * o.dz - ez * o.dx, top = o.y + (f > o.bonnet[1] ? o.bonnet[0] : o.roof), side = o.half - Math.abs(s), end = Math.min(o.nose - f, f - o.tail), over = top - y; if (side < 0 || end < 0 || over < 0 || y < o.y - .2) continue; if (over < side && over < end) meet(r, 0, 1, 0, Math.min(.06, over), o.vx, o.vz, .2, .3); else { const u = side < end ? [o.dz * Math.sign(s), -o.dx * Math.sign(s), side] : [o.dx * (o.nose - f < f - o.tail ? 1 : -1), o.dz * (o.nose - f < f - o.tail ? 1 : -1), end]; const j = meet(r, u[0], 0, u[1], Math.min(.12, u[2]), o.vx, o.vz, .2, .3) * k.m / (o.me?.k.M || 1); if (o.me && j) { o.me.vx -= u[0] * j; o.me.vz -= u[1] * j; } } }
      if (!turn && y < g + 3) { const o = w.wall(x, z, .06); if (o) { const d = Math.hypot(o[0], o[1]) || 1; meet(r, o[0] / d, 0, o[1] / d, Math.min(.15, d)); } }
    }
    if (low > 1) t.w.multiplyScalar(1 - h * 5);                    // lying down: it stops rolling and rocking
    const sp = Math.min(40, t.v.length()); t.v.setLength(sp || 1e-9); if (t.w.length() > 14) t.w.setLength(14); t.rest = t.v.lengthSq() + t.w.lengthSq() * .3 < .06 + t.age * .02 ? t.rest + h : 0;
  }
  pose(t) { const k = LOOSE[t.kind]; this.corner(t, [0, 0, 0], a).add(t.p); M.compose(a, t.q, S.setScalar(t.s)); (t.it.m ||= new Float32Array(16)).set(M.elements); t.it[0] = a.x; t.it[1] = a.y; t.it[2] = a.z; t.sc.dirty = true; t.move?.(M, k); }
  // bushes: flat under the car, rising again within half a minute
  brush(dt, me) {
    const s = this.w.C.bushes; if (!s) return; let n = 0; if (!me.deck && !me.air) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const it of this.bushes.get((Math.floor(me.x / 8) + i) * 65536 + Math.floor(me.z / 8) + j) || []) { const x = it[0] - me.x, z = it[2] - me.z, f = x * me.dx + z * me.dz, q = x * me.dz - z * me.dx, r = .55 * it[4]; if (f < me.k.tail - r || f > me.k.nose + r || Math.abs(q) > me.half + r) continue; const o = this.bent.get(it) || { a: 0 }, d = Math.hypot(me.vx, me.vz); if (d > .5) { o.x = me.vx / d + me.dz * Math.sign(q) * .5; o.z = me.vz / d - me.dx * Math.sign(q) * .5; } else { o.x ??= me.dx; o.z ??= me.dz; } o.to = 1; o.t = 0; this.bent.set(it, o); n++; if (o.a < .5 && d > 2) this.events.push({ kind: 'bush', x: it[0], y: it[1] + .5, z: it[2], v: d, wood: true, r: .6, h: 1 }); }
    this.rustle = n ? Math.min(1, me.speed / 8) : 0; if (n) { const k = Math.exp(-dt * Math.min(2, n * .5)); me.vx *= k; me.vz *= k; }
    for (const [it, o] of this.bent) { o.t += dt; if (o.t > .15) o.to = Math.max(0, .75 - o.t / 40); o.a += (o.to - o.a) * Math.min(1, dt * (o.to > o.a ? 16 : 1.5)); if (!o.to && o.a < .02) { this.bent.delete(it); it.m = null; s.dirty = true; continue; } Q.setFromAxisAngle(b.set(o.z, 0, -o.x).normalize(), o.a * 1.15); const k = it[4]; M.makeRotationY(it[3]).scale(S.set(k, k * (1 - o.a * .5), k)).premultiply(R.makeRotationFromQuaternion(Q)).setPosition(it[0], it[1], it[2]); (it.m ||= new Float32Array(16)).set(M.elements); s.dirty = true; }
  }
}
const Q = new THREE.Quaternion(), R = new THREE.Matrix4();
