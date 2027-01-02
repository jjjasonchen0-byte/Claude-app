import { clamp, GROUND, lerp, stand, surface } from './data.js';
import { Path } from './path.js';
import { CARS } from './cars.js';
import { shoreline } from './bounds.js';
import { RUT, sink } from './tracks.js';
// The car you drive: a tyre-slip bicycle model with an engine, gearbox, load transfer and springs, and everything it can hit.
const G = 9.81, SPRING = 98, DAMP = 7.5, SAG = .1;      // the springs of the body, per kilogram; it sits SAG metres deep in them
const near = (x, z, ax, az, bx, bz) => { const ex = bx - ax, ez = bz - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1), 0, 1); return [x - ax - ex * t, z - az - ez * t, t]; };

export class World {                                    // what the wheels stand on and what the body hits
  constructor(C) {
    this.C = C; const W = this.walls = new Map(), D = this.decks = new Map(), P = this.posts = new Map(), Q = this.shore = new Map(), add = (...a) => this.lay(...a); this.more = new Map();
    for (const w of C.walls) add(W, w[0], w[1], w[2], w[3], 16, w); this.line = shoreline(C); for (const s of this.line) add(Q, s[0], s[1], s[2], s[3], 16, s); for (const p of [...C.posts, ...C.trunks]) add(P, p[0], p[1], p[0], p[1], 16, p);
    for (const d of C.decks) { if (d.k === 1) continue; const p = d.p; for (let i = 0; i + 5 < p.length; i += 3) { const w = Math.max(...d.w) + 1; add(D, Math.min(p[i], p[i + 3]) - w, Math.min(p[i + 1], p[i + 4]) - w, Math.max(p[i], p[i + 3]) + w, Math.max(p[i + 1], p[i + 4]) + w, 32, [p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5], d.w[0], d.w[1], d.l[i / 3] === '1', d.r[i / 3] === '1', d.b?.[i / 3] || 0, d.b?.[i / 3 + 1] || 0]); } }
    this.hit = { deck: null, lat: 0 };
  }
  // v goes into every cell of s metres that the box round its two corners touches; log remembers which, to take it out again
  lay(m, x0, z0, x1, z1, s, v, log) { for (let i = Math.floor(Math.min(x0, x1) / s), ie = Math.floor(Math.max(x0, x1) / s); i <= ie; i++) for (let j = Math.floor(Math.min(z0, z1) / s), je = Math.floor(Math.max(z0, z1) / s); j <= je; j++) { const k = i * 8192 + j, c = m.get(k); if (c) c.push(v); else m.set(k, [v]); log?.push(m, k, v); } }
  // a suburb's walls (rows of ax, az, bx, bz; the thin ones, fences and posts, stop a car from both sides), shore, bridges and posts, for as long as it is loaded (region.js)
  *sow(name, { walls = [], skins = [], thin = [], fences = [], shore = [], bridges = [] }, posts) {
    const decks = bridges.flatMap(({ p, b, w, l, r }) => Array.from({ length: p.length / 3 - 1 }, (_, i) => Object.assign([...p.slice(i * 3, i * 3 + 6), ...w, l[i] === '1', r[i] === '1', b?.[i] || 0, b?.[i + 1] || 0], { reach: Math.max(...w) + 1 })));
    const log = []; this.more.set(name, log); let n = 0; for (const [l, m, both, of] of [[walls, this.walls, false, skins], [thin, this.walls, true, fences], [shore, this.shore]]) for (let i = 0; i < l.length; i += 4) { this.lay(m, l[i], l[i + 1], l[i + 2], l[i + 3], 16, of?.[i / 2] ? [l[i], l[i + 1], l[i + 2], l[i + 3], both, -1, of[i / 2], of[i / 2 + 1]] : [l[i], l[i + 1], l[i + 2], l[i + 3], both], log); if (++n % 1500 === 0) yield; }
    for (const p of posts) { const r = Math.max(0, p[2] - .8); this.lay(this.posts, p[0] - r, p[1] - r, p[0] + r, p[1] + r, 16, p, log); } for (const d of decks) this.lay(this.decks, Math.min(d[0], d[3]) - d.reach, Math.min(d[1], d[4]) - d.reach, Math.max(d[0], d[3]) + d.reach, Math.max(d[1], d[4]) + d.reach, 32, d, log);
  }
  mow(name) { const log = this.more.get(name) || []; this.more.delete(name); for (let i = 0; i < log.length; i += 3) { const c = log[i].get(log[i + 1]), q = c?.indexOf(log[i + 2]) ?? -1; if (q < 0) continue; if (c.length > 1) { c[q] = c[c.length - 1]; c.pop(); } else log[i].delete(log[i + 1]); } }
  floor(x, z, y, o = this.hit) {
    const C = this.C; let h = stand(C, x, z); const p = C.step(x, z); if (p > h && p < y + .6) h = p; o.deck = null; const s = this.decks.get(Math.floor(x / 32) * 8192 + Math.floor(z / 32)); if (s) for (const d of s) { const ex = d[3] - d[0], ez = d[4] - d[1], l = Math.hypot(ex, ez), t = ((x - d[0]) * ex + (z - d[1]) * ez) / (l * l), lat = ((x - d[0]) * -ez + (z - d[1]) * ex) / l, past = .02 + Math.abs(lat) * .16 / l;      // on the outside of a bend two pieces leave a gap
      if (t < -past || t > 1 + past) continue; if (lat < -d[6] - .2 || lat > d[7] + .2) continue; const f = clamp(t, 0, 1), q = d[2] + (d[5] - d[2]) * f + lat * (d[10] + (d[11] - d[10]) * f); if (q <= y + 1.1 && q > h - .3 && (!o.deck || q > h)) { h = q; o.deck = d; o.lat = lat; } } return h;
  }
}

// just behind a wall, and not round its end: the way out is back through it
const beside = (ex, ez, s) => { const x = s[2] - s[0], z = s[3] - s[1]; return Math.abs(ex * x + ez * z) < 1e-6 * (x * x + z * z); };
World.prototype.wall = function (x, z, r) {             // the way out of a wall for something round at x, z; null when clear
  let best = 0, out = null; for (let i = Math.floor((x - r) / 16); i <= Math.floor((x + r) / 16); i++) for (let j = Math.floor((z - r) / 16); j <= Math.floor((z + r) / 16); j++) for (const [m, post] of [[this.walls, 0], [this.posts, 1]]) for (const whole of m.get(i * 8192 + j) || []) for (const s of whole.cut || [whole]) {
    const [ex, ez] = post ? [x - s[0], z - s[1]] : near(x, z, s[0], s[1], s[2], s[3]), past = !post && !s[4] && (s[2] - s[0]) * ez - (s[3] - s[1]) * ex > 0, g = Math.hypot(ex, ez), d = past && beside(ex, ez, s) ? -g : g, q = r + (post ? s[2] : 0) - d; if (q <= best || g < 1e-4 || past && g > .5) continue; best = q; out = [ex / d * q, ez / d * q]; } return out;
};

// What a car's body does when it meets something that does not move. Used for the player's car and for cars knocked loose (crash.js)
export class Body {
  push(nx, nz, depth, cx, cz) {      // resolve one contact; n points out of the obstacle
    const { M, IZ } = this.k; this.x += nx * depth; this.z += nz * depth; const rx = cx - this.x, rz = cz - this.z, vx = this.vx + this.r * rz, vz = this.vz - this.r * rx, vn = vx * nx + vz * nz; if (vn >= 0) return 0; const cr = rz * nx - rx * nz, j = -(vn < -3 ? 1 : 1.1) * vn / (1 + cr * cr * M / IZ), tx = -nz, tz = nx, vt = vx * tx + vz * tz, f = clamp(-vt * .25, -j * .35, j * .35); this.vx += nx * j + tx * f; this.vz += nz * j + tz * f; this.r += clamp((cr * j + (rz * tx - rx * tz) * f) * M / IZ, -2.2, 2.2); this.scrape = Math.max(this.scrape, Math.abs(vt)); this.hitK = Math.max(this.hitK, -vn); return -vn;
  }
  solid() {
    const { w, half: HALF, circ: CIRC } = this, C = w.C, high = this.y - C.ground(this.x, this.z) > 2.5, f = {};
    for (const o of CIRC) {
      let cx = this.x + this.dx * o, cz = this.z + this.dz * o;
      if (!high) for (const [map, R] of [[w.walls, HALF], [w.posts, HALF], [w.shore, HALF]]) for (let i = Math.floor((cx - 1.8) / 16); i <= Math.floor((cx + 1.8) / 16); i++) for (let j = Math.floor((cz - 1.8) / 16); j <= Math.floor((cz + 1.8) / 16); j++) for (const whole of map.get(i * 8192 + j) || []) for (const s of whole.cut || [whole]) {
        const post = map === w.posts, shore = map === w.shore; if (shore && this.deck || s.top < this.y + .3) continue; let [ex, ez] = post ? [cx - s[0], cz - s[1]] : near(cx, cz, s[0], s[1], s[2], s[3]), d = Math.hypot(ex, ez); const q = post ? R + s[2] : R; if (d >= q || d < 1e-4) continue; const past = !post && !s[4] && (s[2] - s[0]) * ez - (s[3] - s[1]) * ex > 0; if (past && !shore && d > .5) continue; if (past && (shore || beside(ex, ez, s))) d = -d; const thing = post && w.loose && s[3]; if (thing && w.loose.give(s, this, cx - ex / d * HALF, cz - ez / d * HALF, ex / d, ez / d)) continue; if (!post && !shore && w.breaks?.meet(whole, this, cx - ex / d * HALF, cz - ez / d * HALF, ex / d, ez / d)) break; const k = this.push(ex / d, ez / d, q - d, cx - ex / d * HALF, cz - ez / d * HALF); if (k) this.contact = [cx - ex, cz - ez, k, post]; if (thing && k > 1.2 && thing.kind === 'tree') w.loose.shake(thing, k, ex / d, ez / d); cx = this.x + this.dx * o; cz = this.z + this.dz * o; }
      w.floor(cx, cz, this.y, f); if (f.deck) { const d = f.deck, l = Math.hypot(d[3] - d[0], d[4] - d[1]), rx = -(d[4] - d[1]) / l, rz = (d[3] - d[0]) / l; if (d[8] && f.lat < -d[6] + HALF) { this.push(rx, rz, HALF - d[6] - f.lat, cx - rx * HALF, cz - rz * HALF); this.contact = [cx - rx, cz - rz, 1]; } else if (d[9] && f.lat > d[7] - HALF) { this.push(-rx, -rz, f.lat - d[7] + HALF, cx + rx * HALF, cz + rz * HALF); this.contact = [cx + rx, cz + rz, 1]; } }
      // the side of any other bridge at the height of the car: a wall beside the lane, or the edge of a slab too high to climb. From both sides
      for (const d of w.decks.get(Math.floor(cx / 32) * 8192 + Math.floor(cz / 32)) || []) { if (d === f.deck) continue; const ex = d[3] - d[0], ez = d[4] - d[1], l = Math.hypot(ex, ez), t = ((cx - d[0]) * ex + (cz - d[1]) * ez) / (l * l); if (t < 0 || t > 1) continue; const lat = ((cz - d[1]) * ex - (cx - d[0]) * ez) / l;
        for (const [at, rail, out] of [[-d[6], d[8], -1], [d[7], d[9], 1]]) { let e = lat - at; if (e * out > 0) e = out * Math.max(1e-3, e * out - .3); if (Math.abs(e) >= HALF) continue; const top = d[2] + (d[5] - d[2]) * t + at * (d[10] + (d[11] - d[10]) * t); if (top < this.y + (rail ? -.6 : .6) || top - 1.15 > this.y + 1.2) continue; const g = Math.sign(e), nx = -ez / l * g, nz = ex / l * g; this.push(nx, nz, HALF - Math.abs(e), cx - nx * HALF, cz - nz * HALF); this.contact = [cx - nx, cz - nz, 1]; break; } }
    }
  }
}
export class Player extends Body {
  constructor(world, k = CARS.concept) { super(); this.w = world; this.fit(k); Object.assign(this, { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, r: 0, vy: 0, steer: 0, rpm: 900, gear: 1, rev: false, cut: 0, slip: 0, spin: 0, spinR: 0, pitch: 0, roll: 0, pv: 0, rv: 0, py: 0, ry: 0, ax: 0, ay: 0, wh: [0, 0, 0, 0], dent: [0, 0, 0, 0], drop: [0, 0, 0, 0], load: [1, 1], hold: 0, pull: 0, wp: 0, wr: 0, fresh: true, heave: 0, hv: 0, jolt: 0, brake: 0, thr: 0, wet: 0, air: false, sink: 0, hitK: 0, scrape: 0, fwd: 0, lat: 0, speed: 0, dx: 0, dz: 1, surf: 0, km: 0 }); }
  // sit in another car; the body is three circles in a row
  fit(k) { this.k = k; this.half = k.wide + .02; this.nose = k.nose; this.tail = k.tail; const c = (k.nose + k.tail) / 2, h = (k.nose - k.tail) / 2 - this.half; this.circ = [c + h, c, c - h]; }
  place(x, z, y, yaw) { Object.assign(this, { x, z, y: this.w.floor(x, z, y + .5), yaw, vx: 0, vz: 0, r: 0, vy: 0, gear: 1, rev: false, pitch: 0, roll: 0, pv: 0, rv: 0, py: 0, ry: 0, sink: 0, steer: 0, slip: 0, brake: 0, thr: 0, heave: 0, hv: 0, jolt: 0, pull: 0, hold: 0, give: [0, 0, 0, 0], kerb: null, fresh: true, air: false, load: [1, 1] }); this.dx = Math.sin(yaw); this.dz = Math.cos(yaw); this.fwd = this.lat = this.speed = 0; }
  // input: steer −1 (left) … 1, gas 0…1, brake 0…1, hand true/false
  step(dt, inp) {
    this.hitK = 0; this.scrape = 0; const n = Math.max(1, Math.ceil(dt / (1 / 120))); this.contact = null; this.blow = [0, 0]; let far = 0; for (let i = 0; i < n; i++) { this.sub(dt / n, inp); far += this.speed * dt / n; if (far < .3 && i < n - 1) continue; far = 0; const vx = this.vx, vz = this.vz; this.solid(); this.blow[0] += this.vx - vx; this.blow[1] += this.vz - vz; } this.settle(dt); this.km += Math.abs(this.fwd) * dt / 1000;
  }
  sub(h, inp) {
    const { M, IZ, A, B, rw: RW, gears: GEARS, final: FINAL, red } = this.k, L = A + B, C = this.w.C, dx = this.dx = Math.sin(this.yaw), dz = this.dz = Math.cos(this.yaw); let u = this.vx * dx + this.vz * dz, v = this.vx * dz - this.vz * dx;       // forward, and sideways to the left (+x when facing +z)
    const sp = Math.abs(u), go = Math.hypot(u, v); let gas = inp.gas, brk = inp.brake; if (this.sink) gas = 0;
    if (!this.rev && u < 1 && brk > .1 && gas < .1) this.rev = true; else if (this.rev && (gas > .1 && u > -1)) this.rev = false; if (this.rev) [gas, brk] = [brk, u < -.5 ? gas : gas];
    // parked, the wheel turns to a fixed angle; at speed it turns until the front tyres grip best, wherever the car is heading, and follows the car's path when let go
    const ease = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, fast = ease(5, 13, go) * !this.rev, beta = go > 4 ? Math.atan2(v, sp) : 0, park = -inp.steer * (.6 / (1 + (go / 14) ** 1.5) + .035) + clamp(beta * .55, -.3, .3) * !this.rev, roll = Math.atan2(v + A * this.r, Math.max(sp, 3)) * .9 - inp.steer * .15, aim = clamp(lerp(park, roll, fast), -.62, .62), rate = 3.2 * h; this.steer += clamp(aim - this.steer, -rate, rate);
    // a quick turn is safe at any speed; the key held down on and on makes the tail let go, and letting go of the key catches it again
    const push = Math.sign(inp.steer) * clamp((Math.abs(inp.steer) - .8) * 5, 0, 1); this.hold = push * this.hold < 0 || !push ? Math.sign(this.hold) * Math.max(0, Math.abs(this.hold) - h * 3) : this.hold + push * h * (.5 + go / 56); const loose = ease(1.5, 2.6, Math.abs(this.hold)) * ease(15, 23, go) * fast, side = 1 + .85 * ease(9, 30, go);
    // grip, by what is under the car
    this.surf = this.deck ? 0 : surface(C, this.x, this.z); const on = GROUND[this.surf], mu = on.mu * (1 - this.wet * on.wet);
    const lt = clamp(this.ax * this.k.hcg / L / G, -.28, .28), Nf = M * G * (B / L - lt) * this.load[0], Nr = M * G * (A / L + lt) * this.load[1], air = this.air ? 0 : 1;      // light over a crest, heavy in a dip, nothing in the air
    // engine and automatic gearbox
    const ratio = (this.rev ? GEARS[0] * .93 : GEARS[this.gear - 1]) * FINAL, wr = sp / RW * ratio * 9.549; this.cut = Math.max(0, this.cut - h); const target = clamp(Math.max(wr, this.k.idle + gas * (sp < 7 && !this.k.ev ? 2600 : 0)) + this.slip * 1500, this.k.idle * .95, red); this.rpm += (target - this.rpm) * Math.min(1, h * 14);
    if (!this.rev && !this.cut) { if (this.rpm > lerp(3300, red - 400, gas) && this.gear < GEARS.length && this.slip < .5) { this.gear++; this.cut = .16; } else if (this.gear > 1 && wr < lerp(1500, 3300, gas) && sp / RW * GEARS[this.gear - 2] * FINAL * 9.549 < red - 900) { this.gear--; this.cut = .1; } }
    let drive = this.cut || this.rpm > red - 50 ? 0 : this.k.torque(this.rpm) * ratio * .88 / RW * gas; if (this.rev) drive = -drive * .6 * (sp > 9 ? 0 : 1);
    const fr = this.k.fd, heavy = M / 1680; let fd = drive * fr, rd = drive * (1 - fr), bf = brk * 11500 * heavy, br = brk * 6200 * heavy; this.pull = clamp(this.pull + (inp.hand ? 2.2 : -7) * h, 0, 1); const hand = this.pull * 5600 * heavy; const engineBrake = gas < .05 && sp > 1 ? this.k.ev ? M * .8 : 500 : 0;
    const sgn = u > .05 ? 1 : u < -.05 ? -1 : 0, still = go < .35; let Fxf = fd - sgn * Math.min(bf, mu * Nf * .97), Fxr = rd - sgn * (Math.min(br, mu * Nr * .95) + engineBrake + hand); const over = fr > .5 ? Math.abs(fd) - mu * Nf * .98 : Math.abs(rd) - mu * Nr * .98; this.slip = lerp(this.slip, clamp(over / 3500, 0, 1.4) + (sp > 2 ? this.pull * .9 : 0), Math.min(1, h * 9));
    Fxf = clamp(Fxf, -mu * Nf, mu * Nf); Fxr = clamp(Fxr, -mu * Nr, mu * Nr);
    const af = Math.atan2(v + A * this.r, Math.max(sp, .6)) * 1 - this.steer * (u < -.3 ? -1 : 1), ar = Math.atan2(v - B * this.r, Math.max(sp, .6)), tyre = (a, D) => -D * Math.sin(1.42 * Math.atan(12.5 * a)), circ = (D, F) => Math.sqrt(Math.max(.06 * D * D, D * D - F * F));
    // below walking pace the wheels simply roll where they point: a tyre that is not rolling must not push the car round. A car sliding sideways is not slow
    const slow = clamp(1 - (go - 1.5) / 3.5, 0, 1), kr = u * Math.tan(this.steer) / L;
    let Fyf = (1 - slow) * tyre(af, circ(mu * side * Nf, Fxf * .75)), Fyr = (1 - slow) * tyre(ar, circ(mu * side * Nr * 1.1, Fxr * .75) * (1 - this.pull * .42) * (1 - .6 * loose)); this.skid = Math.max(0, Math.abs(ar) - .13) * sp * .3 + this.slip * .7 + (brk > .8 && sp > 5 ? .35 : 0);
    const drag = (this.k.drag || .46) * u * Math.abs(u) + on.drag * sgn * Math.min(1, sp), cs = Math.cos(this.steer), sn = Math.sin(this.steer), slope = this.deck || !air ? 0 : 1, gx = slope * (C.ground(this.x + dx * 1.4, this.z + dz * 1.4) - C.ground(this.x - dx * 1.4, this.z - dz * 1.4)) / 2.8;
    let ax = (Fxf * cs - Fyf * sn + Fxr - drag) * air / M - gx * G * .55 * (still && brk + (gas < .05) > 0 ? 0 : 1), ay = (Fyf * cs + Fxf * sn * (1 - slow) + Fyr) * air / M + slow * u * kr, rr = (A * (Fyf * cs + Fxf * sn * (1 - slow)) - B * Fyr) * air / IZ; if (this.sink) { ax = -u * 2; ay = -v * 2; rr = -this.r * 2; }
    if (still && gas < .05) { u *= Math.exp(-h * 9); if (Math.abs(u) < .03) u = 0; } this.ax = lerp(this.ax, ax, Math.min(1, h * 12)); this.ay = lerp(this.ay, ay, Math.min(1, h * 12));
    // in the car's turning frame
    const u1 = u + (ax + v * this.r) * h; let v1 = v + (ay - u * this.r) * h; this.r += rr * h; if (brk > 0 && sgn && Math.sign(u1) !== sgn && !gas) u = 0; else u = u1;
    if (slow > 0 && air) { const k = 1 - Math.exp(-h * 18 * slow), most = mu * G * .7 * slow * h, turn = most * L / 2 * M / IZ; this.r += clamp((kr - this.r) * k, -turn, turn); v1 += clamp((kr * B - v1) * k, -most, most); } this.r *= 1 - h * (.35 + this.pull * 1.3); v = v1;
    this.yaw += this.r * h; const c = Math.sin(this.yaw), d = Math.cos(this.yaw); this.vx = c * u + d * v; this.vz = d * u - c * v; this.x += this.vx * h; this.z += this.vz * h; this.dx = c; this.dz = d; this.fwd = u; this.lat = v; this.speed = Math.hypot(this.vx, this.vz); this.brake = brk; this.thr = gas; const whirl = Math.sign(drive) * this.slip * 6; this.spin += (u + (fr > .5 ? whirl : 0)) / RW * h; this.spinR += (inp.hand ? 0 : (u + (fr > .5 ? 0 : whirl)) / RW) * h;
  }
  // how far a wheel drops into the ground: a tyre is too big to touch the bottom of a narrow crack
  tread(x, z) { const f = this.w.C.relief, d = .1, b = GROUND[this.surf].bump; return f ? Math.max(f(x, z), f(x + this.dx * d, z + this.dz * d), f(x - this.dx * d, z - this.dz * d)) - (b && b * (.5 + .25 * (Math.sin(x * 9.7 + z * 3.1) + Math.sin(z * 10.9 - x * 2.3)))) : 0; }
  // the body on its four springs. The ground can push it up but never pull it down: over a crest, off a kerb or a ledge faster than it can fall, the car leaves the ground, turns in the air as it left it, and lands on its springs
  settle(dt) {
    const { w } = this, { A, B, track: t } = this.k, C = w.C, q = this.wh, f = {}, rx = this.dz, rz = -this.dx, L = A + B, spots = [[A, t, B / L / 2], [A, -t, B / L / 2], [-B, t, A / L / 2], [-B, -t, A / L / 2]], was0 = this.from || (this.from = [0, 0, 0, 0]); let i = 0; for (const [a, b] of spots) q[i++] = w.floor(this.x + this.dx * a + rx * b, this.z + this.dz * a + rz * b, this.y, f); this.deck = w.floor(this.x, this.z, this.y, f) && f.deck;
    if (this.fresh) { this.fresh = false; for (i = 0; i < 4; i++) was0[i] = q[i]; this.y = (q[0] + q[1] + q[2] + q[3]) / 4; this.py = -Math.atan2((q[0] + q[1] - q[2] - q[3]) / 2, L); this.ry = Math.atan2((q[0] + q[2] - q[1] - q[3]) / 2, t * 2); this.vy = this.wp = this.wr = 0; }
    const n = Math.max(2, Math.ceil(dt * 240)), h = dt / n, top = this.speed * .6 + 1, hung = this.y - 1.2, rate = q.map((v, i) => was0[i] < hung ? 0 : clamp((v - was0[i]) / Math.max(dt, .001), -top, top)), put = [0, 0, 0, 0]; let on = 0, blow = 0; for (let k = 1; k <= n; k++) {
      let up = 0, nod = 0, lean = 0; const sp = Math.sin(this.py), sr = Math.sin(this.ry); for (i = 0; i < 4; i++) { const [a, b, part] = spots[i], F = was0[i] + (q[i] - was0[i]) * k / n, c = F - (this.y - sp * a + sr * b), v = rate[i] - (this.vy - this.wp * a + this.wr * b); put[i] = c; if (c < -SAG) continue; const s = part * clamp(G + SPRING * c + DAMP * v + (c > .08 ? 900 * (c - .08) + 14 * v : 0), 0, 90); if (c > .1) blow = Math.max(blow, this.wp * a - this.wr * b - this.vy); up += s; nod -= s * a; lean += s * b; }
      on += up; this.vy += (up - G) * h; this.wp += nod / 1.7 * h; this.wr += lean / .42 * h; if (!up) { this.wp -= Math.max(0, Math.abs(this.py) - .35) * Math.sign(this.py) * 60 * h; this.wr -= this.ry * 6 * h; } this.wp *= 1 - 1.2 * h; this.wr *= 1 - 2 * h; this.y += this.vy * h; this.py = clamp(this.py + this.wp * h, -.8, .8); this.ry = clamp(this.ry + this.wr * h, -.6, .6);
    }
    const deep = Math.max(...put) - .17; if (deep > 0) { this.y += deep; this.vy = Math.max(this.vy, 0); } for (i = 0; i < 4; i++) { was0[i] = q[i]; this.drop[i] = clamp(put[i], -SAG, .13); } if (blow > 2.2) this.hitK = Math.max(this.hitK, (blow - 1.4) * .7);
    this.air = on === 0; const e2 = 1 - Math.exp(-dt * 22), load = (a, b) => { let v = 0; for (const j of [a, b]) if (put[j] > -SAG) v += clamp(1 + (SPRING * put[j]) / G, 0, 1.6) / 2; return v; }; this.load[0] += (load(0, 1) - this.load[0]) * e2; this.load[1] += (load(2, 3) - this.load[1]) * e2; if (this.air) this.load[0] = this.load[1] = 0;
    // dents: the wheels go down into them at once, the body follows on its springs and dampers
    const e = this.dent, was = [...e]; let jolt = 0; i = 0; for (const [a, b] of [[A, t], [A, -t], [-B, t], [-B, -t]]) { const x = this.x + this.dx * a + rx * b, z = this.z + this.dz * a + rz * b; w.floor(x, z, this.y, f); const off = this.air || f.deck || this.sink || !C.inPlay(x, z, 3); this.give[i] += ((off || !C.land ? 0 : sink(C, x, z, this.wet || 0) * RUT * .8) - this.give[i]) * Math.min(1, dt * 6); e[i] = (off ? 0 : this.tread(x, z)) - this.give[i]; if (this.speed > 1) jolt = Math.max(jolt, Math.abs(e[i] - was[i]) / Math.max(dt, .008)); i++; }     // kerbs: what a wheel climbs beyond the lie of the land throws the body up, and costs speed; dropping off one does not
    const k = this.kerb, now = this.air || this.deck || this.sink ? null : q.map((y, i) => { const [a, b] = [[A, t], [A, -t], [-B, t], [-B, -t]][i]; return y - (C.plain || C.ground)(this.x + this.dx * a + rx * b, this.z + this.dz * a + rz * b); }); this.kerb = now;
    if (k && now) { const d = now.map((v, i) => Math.abs(v - k[i]) < .22 ? v - k[i] : 0), climb = d.reduce((a, v) => a + Math.max(0, v), 0), v = Math.max(1.2, this.speed), keep = Math.max(.6, 1 - Math.min(G * climb / 4 * 1.5 / v, v * .4) / v); if (this.speed > .3) { this.vx *= keep; this.vz *= keep; } if (this.speed > 1) jolt = Math.max(jolt, Math.max(...d.map(Math.abs)) / Math.max(dt, .008)); }
    this.jolt = jolt; const up = (e[0] + e[1] + e[2] + e[3]) / 4, nod = -(e[0] + e[1] - e[2] - e[3]) / 2 / (A + B), lean = (e[0] + e[2] - e[1] - e[3]) / 4 / t, o = was, per = 1 / Math.max(dt, .008), dU = (up - (o[0] + o[1] + o[2] + o[3]) / 4) * per, dN = (nod + (o[0] + o[1] - o[2] - o[3]) / 2 / (A + B)) * per, dL = (lean - (o[0] + o[2] - o[1] - o[3]) / 4 / t) * per;
    for (let k = 0, h = dt / 3; k < 3; k++) { this.pv += ((nod - this.ax * .0052 - this.pitch) * 95 - (this.pv - dN * .5) * 11) * h; this.pitch += this.pv * h; this.rv += ((lean + this.ay * .0062 - this.roll) * 90 - (this.rv - dL * .5) * 10) * h; this.roll += this.rv * h; this.hv += ((up - this.heave) * 110 - (this.hv - dU) * 7) * h; this.heave += this.hv * h; }
    // harbour
    const dry = (x, z) => C.region?.out(x, z) ? !C.region.sea(x, z) : C.land[Math.floor((z - C.play[1]) / 2) * C.map[0] + Math.floor((x - C.play[0]) / 2)], wet = !this.deck && C.inPlay(this.x, this.z, 5) && this.y < Math.max(3, C.ground(this.x, this.z) + 1) && !dry(this.x, this.z) && ![-1.7, 1.7].some((o) => dry(this.x + o, this.z) || dry(this.x, this.z + o));     // the shore map is 2 m coarse
    if (wet || this.sink) { this.sink += dt; this.y -= dt * 1.3; this.pitch = this.sink * .16; }
    const E = C.limits || [C.play[0] + 14, C.play[1] + 14, C.play[0] + C.play[2] - 14, C.play[1] + C.play[3] - 14]; for (const [k, lo, hi] of [['x', E[0], E[2]], ['z', E[1], E[3]]]) if (this[k] < lo || this[k] > hi) { this[k] = clamp(this[k], lo, hi); this['v' + k] *= -.2; }
  }
}
