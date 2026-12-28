import * as THREE from 'three';
import { Body } from './player.js';
import { clamp } from './data.js';
import { material } from './gpu.js';
// Crashes. A car that is hit leaves its lane and becomes a loose body with its real weight: it is pushed, spins, slides on its tyres, hits walls and other cars, and comes to rest.
// Then its driver waits with the hazard lights on and drives back into the lane, or, after a hard blow, stays where it is.
// Dents are not baked into meshes: a car carries a few vectors (where, how far pushed in) and the vertex shader folds the metal there, so a crash costs nothing on the graphics card.
const G = 9.8, SLOTS = 20, HARD = 9;
export const CRUSH = { cDent: { value: Array.from({ length: SLOTS * 2 + 2 }, () => new THREE.Vector4(0, 0, 0, 0)) } };
// d: x, z of the blow, and how far it pushed in, x, z. Returns the way p moves; the same sum in both languages
export const CRUSHED = /* glsl */`vec3 crushed(vec3 p, vec4 d){ float a = length(d.zw); if(a < .005) return vec3(0.); vec2 q = p.xz - d.xy; float R = .5 + a*1.5, f = max(0., 1. - dot(q, q)/(R*R)); f *= f*smoothstep(1.5, .8, p.y); if(f <= 0.) return vec3(0.); float n = sin(p.x*13. + p.z*7.)*sin(p.y*19. + p.z*11.) + .5*sin(p.x*31. - p.y*23.); return vec3(d.z*f*(1. + .22*n), a*f*(.22*smoothstep(.6, .9, p.y) + .12*n), d.w*f*(1. + .22*n)); }`;
export function crushed(x, y, z, d) { const a = Math.hypot(d.z, d.w), R = .5 + a * 1.5, s = THREE.MathUtils.smoothstep; let f = Math.max(0, 1 - ((x - d.x) ** 2 + (z - d.y) ** 2) / (R * R)); if (a < .005 || !f) return [0, 0, 0]; f *= f * (1 - s(y, .8, 1.5)); const n = Math.sin(x * 13 + z * 7) * Math.sin(y * 19 + z * 11) + .5 * Math.sin(x * 31 - y * 23); return [d.z * f * (1 + .22 * n), a * f * (.22 * s(y, .6, .9) + .12 * n), d.w * f * (1 + .22 * n)]; }

const box = (b) => { const m = (b.nose + b.tail) / 2, dx = Math.sin(b.yaw), dz = Math.cos(b.yaw); return { x: b.x + dx * m, z: b.z + dz * m, dx, dz, l: (b.nose - b.tail) / 2, w: b.half }; };
// Do two cars touch? n points from b to a. The corners of a car are round, so they are tested a little inside
export function touch(a, b) {
  const A = box(a), B = box(b), X = A.x - B.x, Z = A.z - B.z; let depth = 1e9, nx = 0, nz = 0; if (X * X + Z * Z > (A.l + A.w + B.l + B.w) ** 2) return null;
  for (const [u, v] of [[A.dx, A.dz], [A.dz, -A.dx], [B.dx, B.dz], [B.dz, -B.dx]]) { const d = X * u + Z * v, r = (q) => Math.abs(u * q.dx + v * q.dz) * q.l + Math.abs(u * q.dz - v * q.dx) * q.w, o = r(A) + r(B) - Math.abs(d); if (o <= 0) return null; if (o < depth) { depth = o; nx = d < 0 ? -u : u; nz = d < 0 ? -v : v; } }
  let px = 0, pz = 0, n = 0; for (const [q, o] of [[A, B], [B, A]]) for (const f of [-1, -.5, 0, .5, 1]) for (const s of [-1, 1]) { const g = f * q.l, h = s * q.w * (Math.abs(f) === 1 ? .8 : 1), x = q.x + q.dx * g + q.dz * h, z = q.z + q.dz * g - q.dx * h, ex = x - o.x, ez = z - o.z; if (Math.abs(ex * o.dx + ez * o.dz) <= o.l && Math.abs(ex * o.dz - ez * o.dx) <= o.w) { px += x; pz += z; n++; } }
  if (!n) { const r = Math.abs(nx * B.dx + nz * B.dz) * B.l + Math.abs(nx * B.dz - nz * B.dx) * B.w - depth / 2; px = B.x + nx * r; pz = B.z + nz * r; n = 1; } return { nx, nz, depth, x: px / n, z: pz / n };
}
// The blow between them: momentum is shared by weight, off-centre hits spin, and metal gives rather than bounces. Returns the closing speed and what each one's speed changed by
export function strike(a, b, t) {
  const { nx, nz } = t, A = a.k.M, B = b.k.M, ax = t.x - a.x, az = t.z - a.z, bx = t.x - b.x, bz = t.z - b.z, vx = a.vx + a.r * az - b.vx - b.r * bz, vz = a.vz - a.r * ax - b.vz + b.r * bx, vn = vx * nx + vz * nz, all = A + B; let q = Math.min(.25, t.depth + .004); if (A < 1e6) { a.x += nx * q * B / all; a.z += nz * q * B / all; } if (B < 1e6) { b.x -= nx * q * A / all; b.z -= nz * q * A / all; } if (vn >= 0) return { k: 0, a: 0, b: 0 };
  const e = vn < -3 ? .06 : .2, one = (u, v) => { const c = az * u - ax * v, d = bz * u - bx * v; return [1 / A + 1 / B + c * c / a.k.IZ + d * d / b.k.IZ, c, d]; }, [m, ca, cb] = one(nx, nz), j = -(1 + e) * vn / m, tx = -nz, tz = nx, [m2, da, db] = one(tx, tz), f = clamp(-(vx * tx + vz * tz) / m2, -.35 * j, .35 * j);
  a.vx += (nx * j + tx * f) / A; a.vz += (nz * j + tz * f) / A; a.r = clamp(a.r + (ca * j + da * f) / a.k.IZ, -7, 7); b.vx -= (nx * j + tx * f) / B; b.vz -= (nz * j + tz * f) / B; b.r = clamp(b.r - (cb * j + db * f) / b.k.IZ, -7, 7); return { k: -vn, a: j / A, b: j / B };
}

// A car that is not driving: tyres that only slide, brakes that come on when the driver wakes up
class Loose extends Body {
  constructor(c, world) {
    super(); const v = c.v || 0, dx = Math.sin(c.yaw), dz = Math.cos(c.yaw), rail = c.type.startsWith('tram'), L = c.len, W = c.half * 2, M = rail ? 1e9 : L * W * (L > 7 ? 330 : 190); Object.assign(this, { c, w: world, x: c.x, y: c.y, z: c.z, yaw: c.yaw, dx, dz, vx: dx * v, vz: dz * v, r: 0, half: c.half, nose: L / 2, tail: -L / 2, k: { M, IZ: M * (L * L + W * W) / 13 }, base: L * .3, t: 0, rest: 0, lean: 0, lv: 0, nod: 0, nv: 0, deck: null, rail }); const h = L / 2 - c.half; this.circ = h > c.half ? [h, h / 2, 0, -h / 2, -h] : [h, 0, -h];
  }
  step(dt) {
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n; this.t += dt; const shoved = (this.shove = Math.max(0, (this.shove || 0) - dt)) > 0, roll = this.t < .45 && !this.c.parked || shoved ? .12 : .7, side = shoved ? .45 : .85;      // a car that someone leans on rolls away instead of standing like a rock
    for (let i = 0; i < n; i++) {
      this.dx = Math.sin(this.yaw); this.dz = Math.cos(this.yaw); for (const o of [this.base, -this.base]) { const vx = this.vx + this.r * this.dz * o, vz = this.vz - this.r * this.dx * o, u = vx * this.dx + vz * this.dz, v = vx * this.dz - vz * this.dx, s = Math.hypot(u, v) || 1, g = G * h * (1 - this.wet * .25), fu = -Math.sign(u) * Math.min(Math.abs(u) * .6, roll * g * Math.abs(u) / s + .02 * g), fv = -Math.sign(v) * Math.min(Math.abs(v) * .6, side * g * Math.abs(v) / s); const ax = (this.dx * fu + this.dz * fv) / 2, az = (this.dz * fu - this.dx * fv) / 2; this.vx += ax; this.vz += az; this.r += (this.dz * o * ax - this.dx * o * az) * this.k.M / this.k.IZ; }
      this.x += this.vx * h; this.z += this.vz * h; this.yaw += this.r * h; for (const [q, v] of [['lean', 'lv'], ['nod', 'nv']]) { this[v] -= (this[q] * 80 + this[v] * 7) * h; this[q] = clamp(this[q] + this[v] * h, -.3, .3); }
    }
    this.dx = Math.sin(this.yaw); this.dz = Math.cos(this.yaw); const s = this.speed = Math.hypot(this.vx, this.vz), f = {}, at = (o) => this.w.floor(this.x + this.dx * o, this.z + this.dz * o, this.y + .3, f), a = at(this.base), b = at(-this.base), p = -Math.atan2(a - b, this.base * 2), c = this.c, e = Math.min(1, dt * 14); this.deck = f.deck; this.y += ((a + b) / 2 - this.y) * e; this.rest = s < .25 && Math.abs(this.r) < .12 ? this.rest + dt : 0;
    c.x = this.x; c.y = this.y; c.z = this.z; c.yaw = this.yaw; c.dx = this.dx; c.dz = this.dz; c.v = s; this.pitch = (this.pitch ?? p) + (p - (this.pitch ?? p)) * e; c.pitch = this.pitch + this.nod; c.roll = this.lean; c.spin = (c.spin || 0) + (this.vx * this.dx + this.vz * this.dz) * (roll < .5 ? 1 : .15) * dt / .34;
  }
}

// Broken-off pieces, from one fixed pool: glass, plastic, paint, orange and red lamp covers
const BITS = 110;
class Bits extends THREE.InstancedMesh {
  constructor() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([1, .2, .1, -.7, .15, .7, -.5, .1, -.8, .1, -.2, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0], 3)); g.setIndex([0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3]); super(g, material('bits', { roughness: .35, metalness: .1, flatShading: true }), BITS); this.setColorAt(0, new THREE.Color()); this.frustumCulled = false; this.count = 0; this.p = Array.from({ length: BITS }, () => ({ life: 0 })); this.next = 0; this.M = new THREE.Matrix4(); this.E = new THREE.Euler(); this.Q = new THREE.Quaternion(); this.P = new THREE.Vector3(); this.S = new THREE.Vector3(); }
  throw(n, x, y, z, vx, vz, paint) { const R = Math.random, r = () => R() - .5; for (let i = 0; i < n; i++) { const p = this.p[this.next = (this.next + 1) % BITS], k = R(), big = R() < .2; Object.assign(p, { x: x + r() * .6, y: y + r() * .3, z: z + r() * .6, vx: vx * (.3 + R() * .8) + r() * 4, vy: 1 + R() * 3.5, vz: vz * (.3 + R() * .8) + r() * 4, a: R() * 6, b: R() * 6, va: r() * 22, vb: r() * 22, s: big ? .07 + R() * .1 : .012 + R() * .03, life: 14 + R() * 10, c: k < .4 ? [.55, .62, .64] : k < .6 && paint ? paint : k < .92 ? [.015, .015, .017] : k < .96 ? [.6, .2, .02] : [.4, .01, .01] }); } }
  step(dt, ground) {
    let n = 0; for (const p of this.p) { if (p.life <= 0) continue; p.life -= dt; const g = ground(p.x, p.z) + p.s * .2; if (p.y > g + .004 || p.vy > .3) { p.vy -= G * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.a += p.va * dt; p.b += p.vb * dt; if (p.y < g) { p.y = g; p.vy *= -.32; p.vx *= .6; p.vz *= .6; p.va *= .5; p.vb *= .5; if (Math.abs(p.vy) < .4) { p.vy = 0; p.a = 0; p.va = p.vb = 0; } } } else { p.y = g; const k = Math.exp(-dt * 5); p.x += (p.vx *= k) * dt; p.z += (p.vz *= k) * dt; }
      this.setMatrixAt(n, this.M.compose(this.P.set(p.x, p.y, p.z), this.Q.setFromEuler(this.E.set(p.a, p.b, 0)), this.S.setScalar(p.s * Math.min(1, p.life)))); this.instanceColor.setXYZ(n++, ...p.c); }
    this.count = n; this.visible = n > 0; if (n) this.instanceMatrix.needsUpdate = this.instanceColor.needsUpdate = true;
  }
}

export class Crash {
  // near(x, z, r): parked cars around a place
  constructor(world, traffic, near) { this.w = world; this.t = traffic; this.near = near; this.loose = []; this.slots = Array.from({ length: SLOTS }, () => null); this.bits = new Bits(); this.mine = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)); this.hurt = 0; this.hits = []; traffic.crash = this; }
  body(c) { const b = new Loose(c, this.w); b.wet = this.wet || 0; return b; }
  free(b) { if (b.c.body || b.rail) return; b.c.body = b; b.c.hx = b.c.hz = b.c.hyaw = 0; this.loose.push(b); }
  // a dent in a list of them: into the one that is already there, or the smallest
  press(list, x, z, dx, dz) { let best = null, m = 1e9; for (const d of list) { const a = Math.hypot(d.z, d.w), k = a > .005 && Math.hypot(d.x - x, d.y - z) < .7 ? a - 9 : a; if (k < m) { m = k; best = d; } } if (m >= 0) best.set(x, z, 0, 0); best.z += dx; best.w += dz; const a = Math.hypot(best.z, best.w), k = Math.min(1, .46 / a); best.z *= k; best.w *= k; }
  // car b (or the player's) took a blow at x, z from the side nx, nz points to, and its speed changed by dv
  dent(b, x, z, nx, nz, dv) {
    const deep = clamp((dv - 1) * .042, 0, .42); if (!deep) return; const ex = x - b.x, ez = z - b.z, lx = ex * b.dz - ez * b.dx, lz = ex * b.dx + ez * b.dz, px = (nx * b.dz - nz * b.dx) * deep, pz = (nx * b.dx + nz * b.dz) * deep; if (!b.c) { this.press(this.mine, lx, lz, px, pz); this.hurt += dv; return; }
    const c = b.c; if (b.rail) return; c.harm = (c.harm || 0) + dv; let i = c.slot ? c.slot - 1 : this.slots.findIndex((q, j) => !q || q.slot !== j + 1); if (i < 0) { let far = -1; this.slots.forEach((q, j) => { const d = Math.hypot(q.x - b.x, q.z - b.z); if (d > far) { far = d; i = j; } }); this.slots[i].slot = 0; } const two = CRUSH.cDent.value.slice(i * 2 + 2, i * 2 + 4); if (!c.slot) { this.slots[i] = c; c.slot = i + 1; two[0].set(0, 0, 0, 0); two[1].set(0, 0, 0, 0); } this.press(two, lx, lz, px, pz);
  }
  hit(a, b, t) {
    const s = strike(a, b, t); if (s.k > .15 || t.depth > .03) a.rest = b.rest = 0; if (!s.k) return s; for (const [q, dv, g] of [[a, s.a, 1], [b, s.b, -1]]) { this.dent(q, t.x, t.z, t.nx * g, t.nz * g, dv); this.shake(q, t.nx * g * dv, t.nz * g * dv); } if (s.k > 2.5) this.hits.push({ x: t.x, y: (a.y + b.y) / 2 + .55, z: t.z, k: s.k, vx: (a.vx + b.vx) / 2, vz: (a.vz + b.vz) / 2, paint: b.c && [b.c.r, b.c.g, b.c.b], nx: t.nx, nz: t.nz }); return s;
  }
  // the body dives and leans on its springs
  shake(b, x, z) { const f = x * b.dx + z * b.dz, l = x * b.dz - z * b.dx; if (b.c) { b.nv = clamp(b.nv - f * .13, -3, 3); b.lv = clamp(b.lv + l * .2, -3, 3); } else { b.pv = clamp(b.pv - f * .1, -1.6, 1.6); b.rv = clamp(b.rv + l * .12, -1.8, 1.8); b.hv += Math.min(.8, Math.hypot(x, z) * .06); } }
  step(dt, me, wet = 0) {
    const { t, loose, hits } = this; this.wet = wet; hits.length = 0; me.hitCar = null; for (let i = loose.length - 1; i >= 0; i--) if (loose[i].c.body !== loose[i]) loose.splice(i, 1);
    const cars = t ? [...t.cars] : []; if (t) for (const q of t.trams) cars.push(...q.parts); const by = (b, r) => [...cars, ...this.near(b.x, b.z, r)], close = (a, c) => c.body !== a && Math.abs(c.x - a.x) < 11 && Math.abs(c.z - a.z) < 11 && Math.abs(c.y - a.y) < 1.25, wall = (b) => { b.hitK = 0; b.scrape = 0; b.contact = null; const vx = b.vx, vz = b.vz; b.solid(); if (b.hitK > 1.5 && b.contact) { const ax = b.vx - vx, az = b.vz - vz, l = Math.hypot(ax, az) || 1; this.dent(b, b.contact[0], b.contact[1], ax / l, az / l, l); this.shake(b, ax, az); hits.push({ x: b.contact[0], y: b.y + .55, z: b.contact[1], k: b.hitK, vx: b.vx, vz: b.vz, paint: b.c && [b.c.r, b.c.g, b.c.b], nx: ax / l, nz: az / l, wall: true }); } };
    // the player's walls were met in its own step
    if (me.hitK > 1.5 && me.contact && me.blow) { const [ax, az] = me.blow, l = Math.hypot(ax, az) || 1; this.dent(me, me.contact[0], me.contact[1], ax / l, az / l, l); this.shake(me, ax, az); hits.push({ x: me.contact[0], y: me.y + .55, z: me.contact[1], k: me.hitK, vx: me.vx, vz: me.vz, nx: ax / l, nz: az / l, wall: true }); }
    const tries = me.thr > .25 && me.speed < 4; this.lean = Math.max(0, (this.lean || 0) - dt * .5); for (const c of by(me, 14)) { if (!close(me, c)) continue; const b = c.body || this.body(c), q = touch(me, b); if (!q) continue; if (tries && !b.rail) { this.lean = Math.min(1, this.lean + dt * 1.5); if (this.lean > .3) { this.free(b); b.shove = .3; } } const soft = !c.body && !b.rail, M = b.k.M, I = b.k.IZ, vn = (me.vx + me.r * (q.z - me.z) - b.vx) * q.nx + (me.vz - me.r * (q.x - me.x) - b.vz) * q.nz; if (soft && vn > -.8) { b.k.M = 1e9; b.k.IZ = 1e9; } const s = this.hit(me, b, q); b.k.M = M; b.k.IZ = I; if (s.k > .8) { this.free(b); if (b.rail) this.halt(c, s.k); } if (s.k) { me.hitK = Math.max(me.hitK, s.k); me.contact = [q.x, q.z, s.k]; if (!b.rail) me.hitCar = c; } else if (me.speed > 3) me.scrape = Math.max(me.scrape, Math.abs((me.vx - b.vx) * -q.nz + (me.vz - b.vz) * q.nx)); }
    for (const b of [...loose]) {
      if (b.rest > .5 && b.t > 1 && b.c.wreck) continue; b.step(dt); wall(b); if (b.speed > .3) for (const c of by(b, 14)) { if (!close(b, c) || c === b.c) continue; const o = c.body || this.body(c), q = touch(b, o); if (!q) continue; const s = this.hit(b, o, q); if (s.k > .8) { this.free(o); if (o.rail) this.halt(c, s.k); } }
      const c = b.c; if (c.parked) { if (b.rest > .6) { c.v = 0; c.body = null; } } else if (b.rest > (c.harm > HARD ? .6 : 1.6)) { if (c.harm > HARD || !t.rejoin(c)) { c.wreck = true; c.hurt = 1e9; if (t.off(c) > 2.3) t.leave(c); } else { c.body = null; c.hurt = 1 + (c.seed || 0) * 1.5; } }
      if (!c.parked) c.left = c.right = true;
    }
  }
  halt(part, k) { const q = this.t.trams.find((u) => u.parts.includes(part)); if (q && k > 2) { q.v *= .4; q.dwell = Math.max(q.dwell, 9); } }
  repair() { this.hurt = 0; for (const d of this.mine) d.set(0, 0, 0, 0); }
}
