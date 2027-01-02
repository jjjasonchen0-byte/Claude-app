import * as THREE from 'three';
import { Body } from './player.js';
import { clamp } from './data.js';
import { material } from './gpu.js';
import { MODELS } from './models.js';
// Crashes. A car that is hit leaves its lane and becomes a loose body with its real weight: it is pushed, spins, slides on its tyres, hits walls and other cars, and comes to rest.
// Then its driver waits with the hazard lights on and drives back into the lane, or, after a hard blow, stays where it is.
// Dents are not baked into meshes: a car carries a few vectors (where, how far pushed in) and the vertex shader folds the metal there, so a crash costs nothing on the graphics card.
const G = 9.8, SLOTS = 20, HARD = 9;
export const CRUSH = { cDent: { value: Array.from({ length: SLOTS * 2 + 2 }, () => new THREE.Vector4(0, 0, 0, 0)) } };
// A dent d: x, z where the metal was hit, and how far it went in, x, z. x also carries half the width of what hit it: 32 for every 5 cm. The metal is pushed back that wide, flatter than it was, and less and less behind and beside it. Its creases stand out of the outline that touches by a sixth of that at most: enough to grip the other car's, too little to stick through it
export const CRUSHED = /* glsl */`vec3 crushed(vec3 p, vec4 d){ float a = length(d.zw); if(a < .005) return vec3(0.); float k = floor(d.x/32. + .5); vec2 t = d.zw/a, q = p.xz - vec2(d.x - k*32., d.y); float u = max(0., abs(q.x*t.y - q.y*t.x) - k*.05)/(.5 + a*1.5), g = max(0., 1. - u*u), f = clamp(a - .6*dot(q, t), 0., a*1.4)*g*g*smoothstep(1.5, .8, p.y); if(f <= 0.) return vec3(0.); float n = sin(p.x*13. + p.z*7.)*sin(p.y*19. + p.z*11.) + .5*sin(p.x*31. - p.y*23.); return vec3(t.x*f*(1.05 + .15*n), f*(.22*smoothstep(.6, .9, p.y) + .12*n), t.y*f*(1.05 + .15*n)); }
// crumpled metal stops at the wheel: h is how far in the tyre reaches, the height and place of its middle, its radius; p0 is where p was before
vec3 spared(vec3 p, vec3 p0, vec4 h){ vec2 e = p.yz - h.yz; float l = length(e), r = min(h.w, length(p0.yz - h.yz)); return abs(p.x) > h.x && l < r ? vec3(p.x, h.yz + e*(r/max(l, .01))) : p; }`;
// the same in JavaScript: how far the metal at x, z gives, and which way p moves
function fold(x, z, d) { const a = Math.hypot(d.z, d.w); if (a < .005) return 0; const k = Math.round(d.x / 32), X = x - d.x + k * 32, Z = z - d.y, u = Math.max(0, Math.abs(X * d.w - Z * d.z) / a - k * .05) / (.5 + a * 1.5), g = Math.max(0, 1 - u * u); return clamp(a - .6 * (X * d.z + Z * d.w) / a, 0, a * 1.4) * g * g; }
export function crushed(x, y, z, d) { const s = THREE.MathUtils.smoothstep, f = fold(x, z, d) * (1 - s(y, .8, 1.5)); if (!f) return [0, 0, 0]; const a = Math.hypot(d.z, d.w), n = Math.sin(x * 13 + z * 7) * Math.sin(y * 19 + z * 11) + .5 * Math.sin(x * 31 - y * 23); return [d.z / a * f * (1.05 + .15 * n), f * (.22 * s(y, .6, .9) + .12 * n), d.w / a * f * (1.05 + .15 * n)]; }

// A car seen from above: [x, z] round its shell, a point every 35 cm for the dents to move. From the real shell between the foot of the bumpers and the waist, so without mirrors and wheels
const ring = (q) => q.flatMap(([x, z], i) => { const [u, v] = q[(i + 1) % q.length], n = Math.ceil(Math.hypot(u - x, v - z) / .35); return Array.from({ length: n }, (_, k) => [x + (u - x) * k / n, z + (v - z) * k / n]); });
export function plan(shells, dz = 0) {
  const far = new Map(), keep = (k, v, p) => { if (!(far.get(k)?.[0] >= v)) far.set(k, [v, p]); };
  for (const g of shells) { const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = Math.abs(P.getX(i)), y = P.getY(i), z = P.getZ(i) + dz; if (y < .3 || y > .85) continue; const p = [x, z], a = Math.round(x * 25), b = Math.round(z * 25); keep('w' + b, x, p); keep('f' + a, z, p); keep('r' + a, -z, p); } }
  const q = [...far.values()].flatMap(([, [x, z]]) => [[x, z], [-x, z]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), side = (q) => { const h = []; for (const p of q) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (p[1] - h.at(-2)[1]) <= (h.at(-1)[1] - h.at(-2)[1]) * (p[0] - h.at(-2)[0])) h.pop(); h.push(p); } h.pop(); return h; }; let last = [1e9, 0]; return ring([...side(q), ...side(q.reverse())].filter((p) => Math.hypot(p[0] - last[0], p[1] - last[1]) > .09 && (last = p)));
}
// The same car as something that lies can lie on: how high its skin is at 11 places across it, in rows along it, from the real shell. outline: plan()'s, so mirrors do not count. -> { z: [], x: [[]], y: [[]] }
const ACROSS = [-.985, -.9, -.78, -.6, -.33, 0, .33, .6, .78, .9, .985];
export function tops(shells, outline, dz = 0) {
  const zs = outline.map((p) => p[1]), a = Math.min(...zs) + .01, b = Math.max(...zs) - .01, n = Math.round((b - a - .24) / Math.min(.5, .16 + (b - a) * .015)), z = [a, ...Array.from({ length: n + 1 }, (_, i) => a + .12 + (b - a - .24) * i / n), b];
  const x = z.map((v) => { let w = 0; outline.forEach(([x0, z0], i) => { const [x1, z1] = outline[(i + 1) % outline.length]; if (z0 > v !== z1 > v) w = Math.max(w, Math.abs(x0 + (x1 - x0) * (v - z0) / (z1 - z0))); }); return ACROSS.map((f) => f * w); }), y = z.map(() => ACROSS.map(() => 0));
  for (const g of shells) { const P = g.attributes.position, I = g.index, n = g.userData.parts?.[0][1] ?? I.count; for (let i = 0; i < n; i += 3) {
    const t = [0, 1, 2].map((k) => { const j = I.getX(i + k); return [P.getX(j), P.getY(j), P.getZ(j) + dz]; }), lo = Math.min(t[0][2], t[1][2], t[2][2]), hi = Math.max(t[0][2], t[1][2], t[2][2]); if (hi - lo < 1e-5) continue;
    for (let r = 0; r < z.length; r++) { if (z[r] < lo || z[r] > hi) continue; const c = []; for (let k = 0; k < 3; k++) { const p = t[k], q = t[(k + 1) % 3]; if (p[2] > z[r] !== q[2] > z[r]) { const e = (z[r] - p[2]) / (q[2] - p[2]); c.push([p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e]); } } if (c.length < 2) continue;
      const [[u, v], [U, V]] = c, l = Math.min(u, U) - .004, h = Math.max(u, U) + .004; x[r].forEach((q, k) => { if (q > l && q < h) y[r][k] = Math.max(y[r][k], Math.abs(U - u) < 1e-5 ? Math.max(v, V) : clamp(v + (V - v) * (q - u) / (U - u), Math.min(v, V), Math.max(v, V))); }); } } }
  for (const row of y) for (let k = 5; k--;) { row[k] ||= row[k + 1]; row[10 - k] ||= row[9 - k]; } return { z, x, y: y.map((r, i) => r.map((v) => v || (y[i - 1] || y[i + 1])[5] || .6)) };
}
// -> the corners of the solids that fill it, dents and all: between two rows as few as keep within 1.5 cm of the skin
export function solids({ z, x, y }, dents = []) {
  const at = (a, b, c) => { let p = [a, b, c]; for (const d of dents) { const e = crushed(a, b, c, d); p = p.map((v, i) => v + e[i]); } return p; }, T = z.map((v, r) => x[r].map((u, k) => at(u, y[r][k], v))), L = z.map((v, r) => x[r].map((u) => at(u, .22, v))), out = [];
  const flat = (row, a, b) => { for (let k = a + 1; k < b; k++) for (let i = a; i < k; i++) for (let j = k + 1; j <= b; j++) if (row[i][1] + (row[j][1] - row[i][1]) * (row[k][0] - row[i][0]) / (row[j][0] - row[i][0] || 1) > row[k][1] + .015) return false; return true; };
  for (let r = 0; r + 1 < z.length; r++) for (let a = 0; a < 10;) { let b = a + 1; while (b < 10 && flat(T[r], a, b + 1) && flat(T[r + 1], a, b + 1)) b++; out.push([r, r + 1].flatMap((q) => [...T[q].slice(a, b + 1), L[q][a], L[q][b]])); a = b; } return out;
}
const plain = (w, a, b) => ring([[-w + .25, b], [-w, b + .25], [-w, a - .25], [-w + .25, a], [w - .25, a], [w, a - .25], [w, b + .25], [w - .25, b]]);
// where that outline is now, dents and all
const skin = (b) => (b.plan ||= plain(b.half, b.nose, b.tail)).map(([x, z]) => { let u = x, v = z; for (const d of b.dents || []) { const f = fold(x, z, d); if (f) { const a = f / Math.hypot(d.z, d.w); u += d.z * a; v += d.w * a; } } return [b.x + b.dz * u + b.dx * v, b.z - b.dx * u + b.dz * v]; });
// How deep two outlines lie in each other along n, which points from B to A: for every corner [depth (below 0: the gap), place across n, place along n, whose corner, which]
function across(A, B, nx, nz) {
  const turn = (Q) => Q.map(([x, z]) => [z * nx - x * nz, x * nx + z * nz]), a = turn(A), b = turn(B), out = [];
  for (const [P, Q, s] of [[a, b, 1], [b, a, -1]]) P.forEach(([t, h], i) => { let m = -1e9; for (let k = 0, j = Q.length - 1; k < Q.length; j = k++) { const p = Q[j], q = Q[k]; if (p[0] > t !== q[0] > t) m = Math.max(m, s * (p[1] + (q[1] - p[1]) * (t - p[0]) / (q[0] - p[0]) - h)); } if (m > -1e8) out.push([m, t, h, s, i]); }); return out;
}
const deepest = (rows) => rows.reduce((m, r) => Math.max(m, r[0]), -1e9);

const box = (b) => { const m = (b.nose + b.tail) / 2, dx = Math.sin(b.yaw), dz = Math.cos(b.yaw); return { x: b.x + dx * m, z: b.z + dz * m, dx, dz, l: (b.nose - b.tail) / 2, w: b.half }; };
// Do two cars touch? Metal against metal, as they look now. n points from b to a; x, z is the middle of what touches
export function touch(a, b) {
  const A = box(a), B = box(b), X = A.x - B.x, Z = A.z - B.z; if (X * X + Z * Z > (A.l + A.w + B.l + B.w) ** 2) return null; const axes = [[A.dx, A.dz], [A.dz, -A.dx], [B.dx, B.dz], [B.dz, -B.dx]];
  for (const [u, v] of axes) { const r = (q) => Math.abs(u * q.dx + v * q.dz) * q.l + Math.abs(u * q.dz - v * q.dx) * q.w; if (r(A) + r(B) + .1 <= Math.abs(X * u + Z * v)) return null; }
  const P = skin(a), Q = skin(b); let depth = 1e9, best = null; for (const [u, v] of axes) { const s = X * u + Z * v < 0 ? -1 : 1, rows = across(P, Q, u * s, v * s), d = deepest(rows); if (d <= 0) return null; if (d < depth) { depth = d; best = { nx: u * s, nz: v * s, depth, rows }; } }
  let t = 0, h = 0, n = 0; for (const r of best.rows) if (r[0] > 0) { n += r[0]; t += r[1] * r[0]; h += (r[2] + r[3] * r[0] / 2) * r[0]; } t /= n; h /= n; return Object.assign(best, { x: best.nx * h - best.nz * t, z: best.nz * h + best.nx * t });
}
// The blow between them: momentum is shared by weight, off-centre hits spin, and metal gives rather than bounces. Returns the closing speed and what each one's speed changed by
export function strike(a, b, t) {
  const { nx, nz } = t, A = a.k.M, B = b.k.M, ax = t.x - a.x, az = t.z - a.z, bx = t.x - b.x, bz = t.z - b.z, vx = a.vx + a.r * az - b.vx - b.r * bz, vz = a.vz - a.r * ax - b.vz + b.r * bx, vn = vx * nx + vz * nz, all = A + B; let q = Math.min(.25, t.depth + .004); if (A < 1e6) { a.x += nx * q * B / all; a.z += nz * q * B / all; } if (B < 1e6) { b.x -= nx * q * A / all; b.z -= nz * q * A / all; } if (vn >= 0) return { k: 0, a: 0, b: 0 };
  const e = vn < -3 ? 0 : .2, one = (u, v) => { const c = az * u - ax * v, d = bz * u - bx * v; return [1 / A + 1 / B + c * c / a.k.IZ + d * d / b.k.IZ, c, d]; }, [m, ca, cb] = one(nx, nz), j = -(1 + e) * vn / m, tx = -nz, tz = nx, [m2, da, db] = one(tx, tz), f = clamp(-(vx * tx + vz * tz) / m2, -.35 * j, .35 * j);
  a.vx += (nx * j + tx * f) / A; a.vz += (nz * j + tz * f) / A; a.r = clamp(a.r + (ca * j + da * f) / a.k.IZ, -7, 7); b.vx -= (nx * j + tx * f) / B; b.vz -= (nz * j + tz * f) / B; b.r = clamp(b.r - (cb * j + db * f) / b.k.IZ, -7, 7); return { k: -vn, a: j / A, b: j / B };
}

// A car that is not driving: tyres that only slide, brakes that come on when the driver wakes up
class Loose extends Body {
  constructor(c, world) {
    super(); const v = c.v || 0, dx = Math.sin(c.yaw), dz = Math.cos(c.yaw), rail = c.type.startsWith('tram'), L = c.len, W = c.half * 2, M = rail ? 1e9 : L * W * (L > 7 ? 330 : 190); Object.assign(this, { c, w: world, x: c.x, y: c.y, z: c.z, yaw: c.yaw, dx, dz, vx: dx * v, vz: dz * v, r: 0, half: c.half, nose: L / 2, tail: -L / 2, k: { M, IZ: M * (L * L + W * W) / 13 }, base: L * .3, t: 0, rest: 0, lean: 0, lv: 0, nod: 0, nv: 0, deck: null, rail }); const m = MODELS[c.type]; this.plan = (MODELS[m?.like] || m)?.plan; const h = L / 2 - c.half; this.circ = h > c.half ? [h, h / 2, 0, -h / 2, -h] : [h, 0, -h];
  }
  get dents() { const s = this.c.slot; return s ? CRUSH.cDent.value.slice(s * 2, s * 2 + 2) : []; }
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
  constructor(world, traffic, near) { this.w = world; this.t = traffic; this.near = near; this.loose = []; this.slots = Array.from({ length: SLOTS }, () => null); this.bits = new Bits(); this.mine = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)); this.hurt = 0; this.hits = []; this.shut = []; traffic.crash = this; }
  body(c) { const b = new Loose(c, this.w); b.wet = this.wet || 0; return b; }
  free(b) { if (b.c.body || b.rail) return; b.c.body = b; b.c.hx = b.c.hz = b.c.hyaw = 0; this.loose.push(b); }
  // a dent in a list of them: into the one that is already there, or the smallest
  press(list, x, z, dx, dz, wide) { let best = null, m = 1e9; for (const d of list) { const a = Math.hypot(d.z, d.w), w = Math.round(d.x / 32), k = a > .005 && Math.hypot(d.x - w * 32 - x, d.y - z) < .7 + w * .05 && d.z * dx + d.w * dz > 0 ? a - 9 : a; if (k < m) { m = k; best = d; } } if (m >= 0) best.set(x, z, 0, 0); const w = Math.round(best.x / 32); best.x += Math.max(0, Math.round(wide * 20) - w) * 32; best.z += dx; best.w += dz; const a = Math.hypot(best.z, best.w), k = Math.min(1, .46 / a); best.z *= k; best.w *= k; }
  // car b (or the player's) took a blow at x, z in its own frame, from the side nx, nz points to; its speed changed by dv, and what hit it was twice `wide` across. Returns how far the metal went in
  dent(b, x, z, nx, nz, dv, wide) {
    const deep = clamp((dv - 1) * .042, 0, .42); if (!deep || b.rail) return 0; const px = (nx * b.dz - nz * b.dx) * deep, pz = (nx * b.dx + nz * b.dz) * deep; if (!b.c) { this.press(this.mine, x, z, px, pz, wide); this.hurt += dv; return deep; }
    const c = b.c; c.harm = (c.harm || 0) + dv; let i = c.slot ? c.slot - 1 : this.slots.findIndex((q, j) => !q || q.slot !== j + 1); if (i < 0) { let far = -1; this.slots.forEach((q, j) => { const d = Math.hypot(q.x - b.x, q.z - b.z); if (d > far) { far = d; i = j; } }); this.slots[i].slot = 0; } const two = CRUSH.cDent.value.slice(i * 2 + 2, i * 2 + 4); if (!c.slot) { this.slots[i] = c; c.slot = i + 1; two[0].set(0, 0, 0, 0); two[1].set(0, 0, 0, 0); } this.press(two, x, z, px, pz, wide); return deep;
  }
  hit(a, b, t) {
    const s = strike(a, b, t); if (s.k > .15 || t.depth > .03) a.rest = b.rest = 0; if (!s.k) return s;
    // what will touch once the metal has given way: that wide it is pushed in, on both
    const give = [s.a, s.b].reduce((g, dv) => g + clamp((dv - 1) * .042, 0, .42), 0), on = t.rows.filter((r) => r[0] > t.depth - give * .6 - .02), lo = Math.min(...on.map((r) => r[1])), hi = Math.max(...on.map((r) => r[1])), wide = Math.max(0, (hi - lo) / 2 - .15);
    for (const [q, dv, g] of [[a, s.a, 1], [b, s.b, -1]]) { const own = on.filter((r) => r[3] === g), ex = t.x - q.x, ez = t.z - q.z; let x = ex * q.dz - ez * q.dx, z = ex * q.dx + ez * q.dz; if (own.length) { x = z = 0; for (const r of own) { x += q.plan[r[4]][0] / own.length; z += q.plan[r[4]][1] / own.length; } } this.dent(q, x, z, t.nx * g, t.nz * g, dv, wide); this.shake(q, t.nx * g * dv, t.nz * g * dv); }
    if (give) this.shut.push({ a, b, nx: t.nx, nz: t.nz, v: Math.max(3, s.k), t: .6 }); if (s.k > 2.5) this.hits.push({ x: t.x, y: (a.y + b.y) / 2 + .55, z: t.z, k: s.k, vx: (a.vx + b.vx) / 2, vz: (a.vz + b.vz) / 2, paint: b.c && [b.c.r, b.c.g, b.c.b], nx: t.nx, nz: t.nz }); return s;
  }
  // against something that does not move: flat along a wall, narrow round a post or a corner
  slam(b, nx, nz, dv) { const [x, z, , post] = b.contact, ex = x - b.x, ez = z - b.z, f = Math.abs(nx * b.dx + nz * b.dz), deep = this.dent(b, ex * b.dz - ez * b.dx, ex * b.dx + ez * b.dz, nx, nz, dv, post ? 0 : f > .9 ? b.half * .7 : f < .35 ? 1 : 0); if (deep) this.shut.push({ a: b, nx, nz, v: Math.max(3, dv), t: .6, left: deep }); }
  // While the metal gives way the cars go on towards each other, as fast as they met, until they touch; and torn metal holds for a moment, but weaker than an engine
  close(dt) {
    this.shut = this.shut.filter((q) => {
      const { a, b, nx, nz } = q, m = Math.min(q.v * dt, b ? Math.max(0, -deepest(across(skin(a), skin(b.rail ? this.body(b.c) : b), nx, nz))) : q.left); if (m > 9) return false; const A = a.k.M, B = b ? b.k.M : 1e12, f = B / (A + B); a.x -= nx * m * f; a.z -= nz * m * f; if (!b) { q.left -= m; return q.left > .001 && (q.t -= dt) > .3; }
      b.x += nx * m * (1 - f); b.z += nz * m * (1 - f); const pull = clamp((a.vx - b.vx) * nx + (a.vz - b.vz) * nz, 0, 5 * dt); a.vx -= nx * pull * f; a.vz -= nz * pull * f; b.vx += nx * pull * (1 - f); b.vz += nz * pull * (1 - f); return (q.t -= dt) > 0; });
  }
  // the circles that meet walls go back with a pushed-in nose or tail
  tuck(b) { const q = b.circ.full || b.circ, to = (z) => b.dents.reduce((s, d) => { const f = fold(0, z, d); return f ? s + d.w / Math.hypot(d.z, d.w) * f : s; }, 0), lo = q.at(-1) + Math.max(0, to(b.tail)), hi = q[0] + Math.min(0, to(b.nose)); b.circ = Object.assign(q.map((o) => clamp(o, lo, hi)), { full: q }); }
  // the body dives and leans on its springs
  shake(b, x, z) { const f = x * b.dx + z * b.dz, l = x * b.dz - z * b.dx; if (b.c) { b.nv = clamp(b.nv - f * .13, -3, 3); b.lv = clamp(b.lv + l * .2, -3, 3); } else { b.pv = clamp(b.pv - f * .1, -1.6, 1.6); b.rv = clamp(b.rv + l * .12, -1.8, 1.8); b.hv += Math.min(.8, Math.hypot(x, z) * .06); } }
  step(dt, me, wet = 0) {
    const { t, loose, hits } = this; this.wet = wet; hits.length = 0; me.hitCar = null; me.dents = this.mine; me.plan = me.k.plan ||= plain(me.half, me.k.nose, me.k.tail); for (let i = loose.length - 1; i >= 0; i--) if (loose[i].c.body !== loose[i]) loose.splice(i, 1);
    const cars = t ? [...t.cars] : []; if (t) for (const q of t.trams) cars.push(...q.parts); const by = (b, r) => [...cars, ...this.near(b.x, b.z, r)], beside = (a, c) => c.body !== a && Math.abs(c.x - a.x) < 11 && Math.abs(c.z - a.z) < 11 && Math.abs(c.y - a.y) < 1.25, wall = (b) => { b.hitK = 0; b.scrape = 0; b.contact = null; const vx = b.vx, vz = b.vz; this.tuck(b); b.solid(); if (b.hitK > 1.5 && b.contact) { const ax = b.vx - vx, az = b.vz - vz, l = Math.hypot(ax, az) || 1; this.slam(b, ax / l, az / l, l); this.shake(b, ax, az); hits.push({ x: b.contact[0], y: b.y + .55, z: b.contact[1], k: b.hitK, vx: b.vx, vz: b.vz, paint: b.c && [b.c.r, b.c.g, b.c.b], nx: ax / l, nz: az / l, wall: true }); } };
    // the player's walls were met in its own step
    if (me.hitK > 1.5 && me.contact && me.blow) { const [ax, az] = me.blow, l = Math.hypot(ax, az) || 1; this.slam(me, ax / l, az / l, l); this.shake(me, ax, az); hits.push({ x: me.contact[0], y: me.y + .55, z: me.contact[1], k: me.hitK, vx: me.vx, vz: me.vz, nx: ax / l, nz: az / l, wall: true }); }
    // all cars move before any two are held against each other: one that has not moved yet looks a whole step too deep and is pushed off
    const idle = (b) => b.rest > .5 && b.t > 1 && b.c.wreck, moved = new Set(loose), go = (b) => { if (!idle(b)) { b.step(dt); wall(b); } }; loose.forEach(go);
    const tries = me.thr > .25 && me.speed < 4; this.lean = Math.max(0, (this.lean || 0) - dt * .5); for (const c of by(me, 14)) { if (!beside(me, c)) continue; const b = c.body || this.body(c), q = touch(me, b); if (!q) continue; if (tries && !b.rail) { this.lean = Math.min(1, this.lean + dt * 1.5); if (this.lean > .3) { this.free(b); b.shove = .3; } } const soft = !c.body && !b.rail, M = b.k.M, I = b.k.IZ, vn = (me.vx + me.r * (q.z - me.z) - b.vx) * q.nx + (me.vz - me.r * (q.x - me.x) - b.vz) * q.nz; if (soft && vn > -.8) { b.k.M = 1e9; b.k.IZ = 1e9; } const s = this.hit(me, b, q); b.k.M = M; b.k.IZ = I; if (s.k > .8) { this.free(b); if (b.rail) this.halt(c, s.k); } if (s.k) { me.hitK = Math.max(me.hitK, s.k); me.contact = [q.x, q.z, s.k]; if (!b.rail) me.hitCar = c; } else if (me.speed > 3) me.scrape = Math.max(me.scrape, Math.abs((me.vx - b.vx) * -q.nz + (me.vz - b.vz) * q.nx)); }
    for (const b of [...loose]) {
      if (idle(b)) continue; if (!moved.has(b)) go(b); if (b.speed > .3) for (const c of by(b, 14)) { if (!beside(b, c) || c === b.c) continue; const o = c.body || this.body(c), q = touch(b, o); if (!q) continue; const s = this.hit(b, o, q); if (s.k > .8) { this.free(o); if (o.rail) this.halt(c, s.k); } }
      const c = b.c; if (c.parked) { if (b.rest > .6) { c.v = 0; c.body = null; } } else if (b.rest > (c.harm > HARD ? .6 : 1.6)) { if (c.harm > HARD || !t.rejoin(c)) { c.wreck = true; c.hurt = 1e9; if (t.off(c) > 2.3) t.leave(c); } else { c.body = null; c.hurt = 1 + (c.seed || 0) * 1.5; } }
      if (!c.parked) c.left = c.right = true;
    }
    this.close(dt); this.tuck(me);
  }
  halt(part, k) { const q = this.t.trams.find((u) => u.parts.includes(part)); if (q && k > 2) { q.v *= .4; q.dwell = Math.max(q.dwell, 9); } }
  repair() { this.hurt = 0; for (const d of this.mine) d.set(0, 0, 0, 0); }
}
