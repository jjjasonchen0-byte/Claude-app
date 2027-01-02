import { Path } from './path.js';
import { clamp, rng, stand } from './data.js';
import { MODELS, inTraffic } from './models.js';
// Traffic, traffic lights and people on foot. Pure logic with no three.js, so tests/sim.test.mjs can run it in Node.
export const key = (x, z) => Math.floor(x / 64) * 4096 + Math.floor(z / 64);
export const CYCLE = [24, 3.5, 2, 20, 3.5, 2], PERIOD = CYCLE.reduce((a, b) => a + b);

// ---------------------------------------------------------------- lanes, turns and lights
export class Roads {
  constructor(C, room) {      // room: see clear.js
    this.C = C; this.lanes = []; this.time = 0; const sides = new Map(), sig = new Map(); for (const [e, end, p] of C.phases) sig.set(e * 2 + end, p);
    C.edges.forEach((e, i) => {
      const [ja, jb, F, B, cls, kmh, name, , , lw, bits, up, sa, sb, pts] = e; if (cls > 12) return; const P = new Path(pts), L = P.length;
      for (const [dir, n] of [[1, F], [0, B]]) for (let l = 0; l < n; l++) {
        let a = dir ? sa : sb, b = L - (dir ? sb : sa); if (b - a < 1) { a = Math.max(0, (a + b) / 2 - .5); b = a + 1; }
        const off = dir ? (B ? -F * lw + (l + .5) * lw : (l + .5 - F / 2) * lw) : -(B * lw - (l + .5) * lw), t = { lane: true, id: this.lanes.length, e: i, dir, l, n, P, off, a, len: b - a, up, cls, ring: bits & 4, name, v: kmh / 3.6, j: dir ? jb : ja, from: dir ? ja : jb, phase: C.junctions[dir ? jb : ja][2] ? sig.get(i * 2 + dir) ?? -1 : -1, out: [], cars: [] };
        if (room && (t.off = room(t, F && B)) === null) continue; this.lanes.push(t); const k = i * 2 + dir; if (!sides.has(k)) sides.set(k, []); sides.get(k).push(t);
      }
    });
    this.sides = sides; this.turns = []; this.byJ = new Map();
    const plan = [], join = (...a) => plan.push(a);
    for (const [ei, end, eo, oe, ang] of C.turns) {
      const A = sides.get(ei * 2 + end), B = sides.get(eo * 2 + (oe ? 0 : 1)); if (!A || !B) continue;
      if (ang < -.6) join(A[0], B[0], ang); else if (ang > .6) join(A[A.length - 1], B[B.length - 1], ang); else for (let l = 0; l < A.length; l++) join(A[l], B[Math.min(l, B.length - 1)], ang);
    }
    this.ease(plan); for (const p of plan.splice(0)) this.turns.push(this.join(...p));
    for (const a of this.lanes) if (!a.out.length) { const k = sides.get(a.e * 2 + 1 - a.dir), b = a.out.length ? 0 : k?.[k.length - 1]; if (b && a.l === a.n - 1) this.turns.push(this.join(a, b, 3.1)); }      // dead end: turn round
    // lights that belong to one crossing of two dual roads must change together
    const sj = C.junctions.map((j, i) => [j, i]).filter(([j]) => j[2]), root = new Map(sj.map(([, i]) => [i, i])), find = (i) => { while (root.get(i) !== i) i = root.get(i); return i; };
    for (let a = 0; a < sj.length; a++) for (let b = a + 1; b < sj.length; b++) if (Math.hypot(sj[a][0][0] - sj[b][0][0], sj[a][0][1] - sj[b][0][1]) < 34) root.set(find(sj[a][1]), find(sj[b][1]));
    this.shift = new Map(sj.map(([, i]) => [i, (find(i) * 17.3) % PERIOD]));
    this.spots = new Map(); for (const t of this.lanes) for (let s = 6; s < t.len - 4; s += 24) { const q = this.at(t, s), k = key(q.x, q.z); if (!this.spots.has(k)) this.spots.set(k, []); this.spots.get(k).push([t, s, q.x, q.z]); }
  }
  // where a way straight on also moves sideways, both lanes give up some length for it: three metres on for every metre across
  ease(plan) {
    const cut = new Map(), more = (l, i, v) => { const c = cut.get(l) || [0, 0]; c[i] = Math.max(c[i], Math.min(v, l.len * .35)); cut.set(l, c); };
    for (const [a, b, ang] of plan) { if (Math.abs(ang) > .35) continue; const A = this.at(a, a.len), B = this.at(b, 0), dx = B.x - A.x, dz = B.z - A.z, side = Math.abs(dx * A.dz - dz * A.dx), miss = Math.min(24, side * 3) - (dx * A.dx + dz * A.dz); if (side < 1 || miss < 1) continue; if (a.phase >= 0) more(b, 0, miss); else { more(a, 1, miss / 2); more(b, 0, miss / 2); } }
    for (const [l, [s, e]] of cut) { l.a += s; l.len -= s + e; }
  }
  // the way from the end of lane a to the start of lane b
  join(a, b, ang) {
    const A = this.at(a, a.len), B = this.at(b, 0), d = Math.hypot(B.x - A.x, B.z - A.z), u = Math.abs(ang) > 2.6, h = u ? 7 : d * (.33 + .11 * Math.min(1, Math.abs(ang))), p = [], n = d < 3 && !u ? 3 : 11; for (let i = 0; i < n; i++) { const t = i / (n - 1), q = 1 - t, c0 = q * q * q, c1 = 3 * q * q * t, c2 = 3 * q * t * t, c3 = t * t * t; p.push(c0 * A.x + c1 * (A.x + A.dx * h) + c2 * (B.x - B.dx * h) + c3 * B.x, c0 * A.z + c1 * (A.z + A.dz * h) + c2 * (B.z - B.dz * h) + c3 * B.z, A.y * q + B.y * t); }
      const P = new Path(p), len = Math.max(P.length, .1), t = { P, len, off: 0, a: 0, dir: 1, up: a.up || b.up, from: a, to: b, ang, j: a.j, v: Math.abs(ang) < .3 ? 60 : clamp(Math.sqrt(2.3 * len / Math.abs(ang)), 2.6, 60), cars: [], held: new Set(), hit: null, cls: a.cls }; a.out.push(t); if (!this.byJ.has(a.j)) this.byJ.set(a.j, []); this.byJ.get(a.j).push(t); return t; }
  part(t) { const l = this.byJ.get(t.j) || [], i = l.indexOf(t); if (i >= 0) l.splice(i, 1); if (!l.length) this.byJ.delete(t.j); }
  // how many cars the streets round here would have: a suburb's spots say so themselves, the city has more than anyone draws
  busy(px, pz) { let n = 0; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) for (const s of this.spots.get(key(px + i * 64, pz + j * 64)) || []) n += s[4] ?? 9; return n * .7; }
  at(t, s, o = {}) {
    const P = t.P; P.at(clamp(t.dir ? t.a + s : P.length - t.a - s, 0, P.length), t.dir ? t.off : -t.off, o); if (!t.dir) { o.dx = -o.dx; o.dz = -o.dz; } if (!t.up) o.y = this.C.ground(o.x, o.z); return o;
  }
  // 0 green, 1 amber, 2 red
  light(j, phase) { if (phase < 0) return 0; let t = (this.time + this.shift.get(j)) % PERIOD; for (let i = 0; i < 6; i++) { if (t < CYCLE[i]) return (i / 3 | 0) === phase ? i % 3 : 2; t -= CYCLE[i]; } return 2; }
  // green man: 1 walk, 2 flashing (do not start), 0 wait
  walk(j, phase) { let t = (this.time + this.shift.get(j)) % PERIOD - (phase ? CYCLE[0] + CYCLE[1] + CYCLE[2] : 0); const g = CYCLE[phase * 3]; return t < 0 || t > g ? 0 : t < g - 11 ? 1 : 2; }
  // which other turns through this junction cross or join this one
  crossing(t) {
    if (t.hit) return t.hit; const near = (u) => { for (let s = 0; s <= t.len; s += 1.6) { const a = t.P.at(s); for (let r = 0; r <= u.len; r += 1.6) { const b = u.P.at(r); if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 < 4.4) return true; } } return false; };
    return t.hit = (this.byJ.get(t.j) || []).filter((u) => u.from !== t.from && near(u));
  }
}

// ---------------------------------------------------------------- cars, buses, trucks and trams
// outside the old map's box a tram follows the track tile.js lays: on the street, unless that is far above or below (a bridge, a tunnel)
export const ride = (C, q) => { if (C.region?.out(q.x, q.z)) { const g = C.ground(q.x, q.z); if (Math.abs(q.y - g) < 2.5) q.y = g + .05; } };
export class Traffic {
  constructor(roads, { max = 40, seed = 1, paint = () => [.8, .8, .8] } = {}) {
    this.roads = roads; this.max = max; this.R = rng(seed); this.paint = paint; this.cars = []; this.pool = []; this.obs = []; this.sees = () => false; this.first = true; this.honk = null; this.o = {};
    const T = roads.C.trams.filter((t) => t[0] > 440).map((t) => ({ P: new Path(t.slice(1)), t }));
    this.trams = T.map(({ P }, i) => {                                        // keep left: the other track must be on the right
      const m = P.at(P.length / 2); let best = 14, side = 1; T.forEach((q, j) => { if (j !== i) for (let s = 0; s < q.P.length; s += 6) { const a = q.P.at(s), d = Math.hypot(a.x - m.x, a.z - m.z); if (d < best) { best = d; side = (a.x - m.x) * -m.dz + (a.z - m.z) * m.dx; } } }); const many = Math.max(1, Math.round(P.length / 620)), off = this.R();
      const n = P.length > 900 ? 5 : 3, rev = side < 0, halts = []; for (const p of roads.C.built?.plats || []) { if (p.k) continue; let x = 0, z = 0; for (let j = 0; j < p.v.length; j += 3) { x += p.v[j]; z += p.v[j + 1]; } x /= p.v.length / 3; z /= p.v.length / 3; let d = 7, at = -1; for (let s = 0; s < P.length; s += 2) { const q = P.at(s), e = Math.hypot(q.x - x, q.z - z); if (e < d) { d = e; at = s; } } if (at >= 0) halts.push(Math.min(P.length - 2, (rev ? P.length - at : at) + n * 6.6)); } halts.sort((a, b) => a - b);      // where the front stops, the tram's middle at the platform's
      return Array.from({ length: many }, (_, k) => ({ P, rev, halts, s: (k + off) / many * P.length, done: (k + off) / many * P.length, v: 8, dwell: 0, parts: Array.from({ length: n }, (_, i) => ({ type: i && i < n - 1 ? 'trammid' : 'tram', back: i > 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, r: .78, g: .78, b: .76, seed: this.R(), route: (k * .37 + off) % 1, half: 1.33, len: 13.2 })) }));
    }).flat();
  }
  spawn(px, pz) {
    const { roads, R } = this, near = this.first ? 14 : 70, far = 270; for (let k = 0; k < 12; k++) {
      const a = R() * 6.283, d = Math.sqrt(near * near + R() * (far * far - near * near)), c = roads.spots.get(key(px + Math.cos(a) * d, pz + Math.sin(a) * d)); if (!c) continue; const [t, s0, x, z] = c[R() * c.length | 0], e = Math.hypot(x - px, z - pz); if (e < near || e > far || R() > [1, .8, 1, .8, 1, .8, 1, .7, .8, .6, .35, .22, .06][t.cls]) continue;
      if (!this.first && e < 170 && this.sees(x, z)) continue; if (t.cars.some((c) => Math.abs(c.s - s0) < 13 + c.len / 2)) continue;
      let m = inTraffic(R()); if (m.L > 7 && (t.cls > 8 || t.len < 22 || t.l)) m = MODELS.mazda3h; const v = this.pool.pop() || {}, col = m.paint || (m.van || m.box && R() < .8 ? [.80, .80, .79] : this.paint(R())), q = roads.at(t, s0);
      Object.assign(v, { type: m.id, len: m.L, wb: m.wb, front: m.fo, half: m.half, big: !!(m.big || m.van), seg: t, s: s0, v: t.v * .6, a: 0, x: q.x, z: q.z, y: q.y, dx: q.dx, dz: q.dz, rx: q.x - q.dx * m.wb, rz: q.z - q.dz * m.wb, yaw: Math.atan2(q.dx, q.dz), pitch: 0, roll: 0, steer: 0, spin: 0, r: col[0], g: col[1], b: col[2], keen: .82 + R() * .26, next: null, go: false, wait: 0, still: 0, brake: false, left: false, right: false, seed: R(), hx: 0, hz: 0, hyaw: 0, hurt: 0, cross: 0, body: null, wreck: false, harm: 0, slot: 0 });
      this.pick(v); t.cars.push(v); this.cars.push(v); return true;
    } return false;
  }
  leave(v) { const c = v.seg.cars, i = c.indexOf(v); if (i >= 0) c.splice(i, 1); v.next?.held?.delete(v); }
  drop(v) { this.leave(v); v.body = null; v.slot = 0; this.cars.splice(this.cars.indexOf(v), 1); this.pool.push(v); }
  pick(v) { const o = v.seg.out; if (!o.length) { v.next = null; return; } let w = 0; const f = (t) => (Math.abs(t.ang) > .6 ? 1 : 3) * (t.to.cls > 10 ? .3 : 1) * (v.len > 7 && (t.to.cls > 9 || Math.abs(t.ang) > 1.9) ? .02 : 1) * (Math.abs(t.ang) > 2.6 ? .1 : 1); for (const t of o) w += f(t); let r = this.R() * w; for (const t of o) if ((r -= f(t)) <= 0) { v.next = t; return; } v.next = o[0]; }
  clear(v, t, d) {                                             // may v drive into turn t, whose start is d metres away?
    const { roads } = this, a = t.from, L = roads.light(a.j, a.phase); if (L === 2 || L === 1 && v.v * v.v / 6 < d) return false;
    const exit = t.to.cars.reduce((m, c) => Math.min(m, c.s - c.len + c.v * 1.5), 99); if (exit < v.len * .7 && t.len > 6) return false;
    const pat = v.wait > 14; for (const u of roads.crossing(t)) {
      if (u.cars.length || u.held.size) { for (const c of u.cars) if (c.v > .3 || !pat) return false; for (const c of u.held) if (c !== v) return false; }
      const yields = !a.ring !== !u.from.ring ? !a.ring : a.phase >= 0 ? t.ang > .6 && u.ang < .6 && u.from.phase === a.phase : a.cls > u.from.cls || a.cls === u.from.cls && t.ang > .6 && u.ang < .6; if (!yields || pat) continue;
      if (roads.light(u.from.j, u.from.phase) < 2) for (const c of u.from.cars) if (c.next === u && c.v > .5 && (u.from.len - c.s) / c.v < 3.4 + t.len / 9) return false;
    }
    return true;
  }
  step(dt, px, pz) {
    const { roads, cars, obs } = this, out = this.o; this.honk = null;
    if (this.first || !((this.k = (this.k || 0) + 1) % 40)) this.room = roads.busy(px, pz); const max = Math.min(this.max, this.room);
    if (this.first) for (let i = 0; i < max * 3 && cars.length < max; i++) this.spawn(px, pz); else if (cars.length < max) this.spawn(px, pz); this.first = false;
    for (let i = cars.length - 1; i >= 0; i--) {
      const v = cars[i], seg = v.seg, pd = Math.hypot(v.x - px, v.z - pz); if (pd > 330 || !v.next && v.s > seg.len - 2 || v.still > 45 && !this.sees(v.x, v.z) && pd > 60) { this.drop(v); continue; }
      if (v.body || v.wreck) { v.still = v.wreck ? v.still + dt : 0; if (v.body && v.seg.cars.includes(v)) { roads.at(seg, v.s, out); v.s = clamp(v.s + (v.body.vx * out.dx + v.body.vz * out.dz) * dt, 0, seg.len - .05); } continue; }      // crash.js moves it; its place in the lane goes along
      let want = seg.v * v.keen, gap = 1e9, vl = 0; const nose = v.s + v.front, look = 12 + v.v * 3.2;
      if (seg.lane) { const t = v.next, d = seg.len - nose - .3; if (t) { want = Math.min(want, Math.sqrt(t.v * t.v + 2 * 1.9 * Math.max(0, d))); if (!v.go && d < Math.max(5, v.v * v.v / 4.2 + 3)) { if (this.clear(v, t, Math.max(d, 0))) { v.go = true; t.held.add(v); } else if (d > -v.front - 1) { gap = Math.max(d, .01); } } } }
      for (const [h, slow] of seg.humps || []) { const s = (seg.dir ? h : seg.P.length - h) - seg.a; if (s > v.s - v.wb - 1) want = Math.min(want, Math.sqrt(slow * slow + 3.2 * Math.max(0, s - nose - 2))); }      // over a hump, both axles
      for (const c of seg.cars) if (c !== v && c.s > v.s) { const g = c.s - c.len + c.front - nose; if (g < gap) { gap = Math.max(g, .01); vl = c.v; } }
      let d = seg.len - nose, n = v.next, sg = seg; for (let h = 0; h < 2 && n && d < look; h++) { for (const c of n.cars) { const g = d + c.s - c.len + c.front; if (g < gap && c !== v) { gap = Math.max(g, .01); vl = c.v; } } d += n.len; sg = n; n = n.lane ? null : n.to; }
      // the player, trams and people in the way
      let blocked = null; if (pd < 190) { const reach = Math.min(gap, 3 + v.v * .5 + v.v * v.v / 5.5); for (let e = .4; e < reach && !blocked; e += 1.8) { const s = nose + e; if (s <= seg.len || !v.next) roads.at(seg, s, out); else if (s - seg.len <= v.next.len || v.next.lane) roads.at(v.next, s - seg.len, out); else roads.at(v.next.to, s - seg.len - v.next.len, out); for (const b of obs) { const q = b.r + v.half; if ((b.x - out.x) ** 2 + (b.z - out.z) ** 2 < q * q && Math.abs(b.y - out.y) < 3 && !(b.soft && e < v.v * v.v / 7)) { gap = Math.max(.01, e - (b.soft ? 1 : .6)); vl = 0; blocked = b; break; } } } }
      if (v.hurt > 0) { v.hurt -= dt; want = 0; }
      const s = 2.1 + Math.max(0, v.v * 1.25 + v.v * (v.v - vl) / (2 * Math.sqrt(1.7 * 2.4))), am = v.len > 7 ? 1.1 : 1.9; let a = am * (1 - (v.v / Math.max(want, .1)) ** 4 - (s / gap) ** 2); a = clamp(a, -8, am); v.a += (a - v.a) * Math.min(1, dt * 7); v.v = Math.max(0, v.v + (a < -4 ? a : v.a) * dt); if (gap < .25) v.v = 0;
      v.brake = v.a < -.7 || v.v < .15; v.wait = v.v < .4 && seg.lane && seg.len - nose < 6 && roads.light(seg.j, seg.phase) === 0 ? v.wait + dt : 0; v.still = v.v < .3 ? v.still + dt : 0; if (blocked?.player && v.v < .5) { v.cross += dt; if (v.cross > 3.5 && !this.honk) { this.honk = v; v.cross = -4 - this.R() * 5; } } else v.cross = Math.min(v.cross, 0) + (v.cross < 0 ? dt : 0);
      v.s += v.v * dt; v.spin += v.v * dt / .34; const tn = seg.lane ? v.next : seg, on = tn && (!seg.lane || seg.len - v.s < 38); v.left = v.hurt > 0 || on && tn.ang < -.6; v.right = v.hurt > 0 || on && tn.ang > .6;
      if (v.s > seg.len) { const n = seg.lane ? v.next : seg.to; seg.cars.splice(seg.cars.indexOf(v), 1); v.s -= seg.len; v.seg = n; n.cars.push(v); if (n.lane) { v.go = false; this.pick(v); } else { n.held.delete(v); v.next = n.to; } }
      // the front axle follows the lane, the rear axle trails it
      roads.at(v.seg, v.s, out); v.dx = out.dx; v.dz = out.dz; let ex = out.x - v.rx, ez = out.z - v.rz; const l = Math.hypot(ex, ez) || 1; ex /= l; ez /= l; v.rx = out.x - ex * v.wb; v.rz = out.z - ez * v.wb; v.steer = clamp(Math.atan2(out.dx * ez - out.dz * ex, out.dx * ex + out.dz * ez), -.6, .6);
      const back = roads.C.ground(v.rx, v.rz), yb = v.seg.up ? out.y - (v.seg.P.p.length ? this.grade(v) * v.wb : 0) : back; const mid = v.len / 2 - v.front; v.x = out.x - ex * mid; v.z = out.z - ez * mid; v.y = out.y + (yb - out.y) * mid / v.wb; v.pitch = -Math.atan2(out.y - yb, v.wb) + clamp(v.a * -.004, -.02, .03); if (roads.C.relief && !v.seg.up && Math.hypot(v.x - px, v.z - pz) < 90) { const f = roads.C.relief(out.x, out.z), b = roads.C.relief(v.rx, v.rz), k = Math.min(1, dt * 16); v.bf = (v.bf || 0) + (f - (v.bf || 0)) * k; v.bb = (v.bb || 0) + (b - (v.bb || 0)) * k; v.y += (v.bf + v.bb) / 2; v.pitch -= (v.bf - v.bb) / v.wb; } v.yaw = Math.atan2(ex, ez);
      if (v.hx || v.hz || v.hyaw) { const k = Math.exp(-v.v * dt * .22); v.hx *= k; v.hz *= k; v.hyaw *= k; if (Math.abs(v.hx) + Math.abs(v.hz) + Math.abs(v.hyaw) < .02) v.hx = v.hz = v.hyaw = 0; v.x += v.hx; v.z += v.hz; v.yaw += v.hyaw; }      // back into the lane as it drives
    }
    for (const t of this.trams) {
      const P = t.P, n = t.parts.length, L = n * 13.2, pos = (s) => { const q = P.at(clamp(t.rev ? P.length - s : s, 0, P.length)); ride(this.roads.C, q); if (t.rev) { q.dx = -q.dx; q.dz = -q.dz; } return q; }; let want = 11, stop = 1e9;
      if (t.dwell > 0) { t.dwell -= dt; want = 0; } else { const q = t.halts.find((h) => h > t.done + 5) ?? 1e9; want = Math.min(want, Math.sqrt(Math.max(.05, q - t.s) * 2 * .9)); if (q - t.s < .3) { t.dwell = 12; t.done = q; } }
      const h = pos(t.s); if (Math.hypot(h.x - px, h.z - pz) < 260) { for (let e = 1; e < 6 + t.v * t.v / 2.4; e += 2) { const q = pos(t.s + 1 + e); for (const b of obs) if (!b.tram && !b.soft && (b.x - q.x) ** 2 + (b.z - q.z) ** 2 < (b.r + 1.5) ** 2) stop = Math.min(stop, e); for (const c of cars) if ((c.x - q.x) ** 2 + (c.z - q.z) ** 2 < 7) stop = Math.min(stop, e); if (stop < 1e9) break; } }
      for (const u of this.trams) if (u.P === P && u.s > t.s && u.s - L - 3 - t.s < stop) stop = Math.max(0, u.s - L - 3 - t.s);      // the tram in front
      if (stop < 1e9) want = Math.min(want, Math.sqrt(Math.max(0, stop - 2) * 2.4)); t.v += clamp(want - t.v, -3 * dt, 1 * dt); t.s += Math.max(0, t.v) * dt; if (t.s > P.length && !this.trams.some((u) => u !== t && u.P === P && u.s < L * 2 + 5)) { t.s = t.done = L; } if (t.s < L) t.s = L;
      for (let i = 0; i < n; i++) { const a = pos(t.s - i * 13.2 - 1.6), b = pos(t.s - i * 13.2 - 11.6), p = t.parts[i], flip = i === n - 1; p.x = (a.x + b.x) / 2; p.y = (a.y + b.y) / 2 + .02; p.z = (a.z + b.z) / 2; const s = flip ? -1 : 1; p.yaw = Math.atan2((a.x - b.x) * s, (a.z - b.z) * s); p.pitch = -Math.atan2((a.y - b.y) * s, 10); p.brake = p.back; p.v = t.v; p.dx = a.dx; p.dz = a.dz; p.nose = i === 0; }
    }
  }
  grade(v) { const o = this.g ||= {}, s = v.s; this.roads.at(v.seg, Math.max(0, s - 1.5), o); const y = o.y; this.roads.at(v.seg, Math.min(v.seg.len, s + 1.5), o); return (o.y - y) / 3; }
  // after a crash: how far is v from its lane, and can it drive on from where it stands? Then the rest of the way is an offset that shrinks as it drives
  off(v) { const o = this.g ||= {}; this.roads.at(v.seg, v.s, o); return Math.abs((v.x - o.x) * -o.dz + (v.z - o.z) * o.dx); }
  rejoin(v) {
    const o = this.g ||= {}, { roads } = this; if (!v.seg.cars.includes(v)) return false; roads.at(v.seg, v.s, o); let turn = v.yaw - Math.atan2(o.dx, o.dz); turn -= Math.round(turn / 6.28319) * 6.28319; if (Math.abs(turn) > .9 || this.off(v) > 3.2) return false;
    const mid = v.len / 2 - v.front; v.dx = o.dx; v.dz = o.dz; v.rx = o.x - o.dx * v.wb; v.rz = o.z - o.dz * v.wb; v.hx = v.x - (o.x - o.dx * mid); v.hz = v.z - (o.z - o.dz * mid); v.hyaw = turn; v.v = 0; v.a = 0; v.go = false; return true;
  }
}

// ---------------------------------------------------------------- people
export class Walkers {
  constructor(roads, { max = 80, people = 16, seed = 2 } = {}) {
    this.roads = roads; this.max = max; this.kinds = people; this.R = rng(seed); this.list = []; this.pool = []; this.first = true; this.sees = () => false; this.ticks = []; this.gaps = []; this.more = new Map();
    const { n, e } = roads.C.foot, N = this.n = n, adj = this.adj = n.map(() => []); for (const [kind, cx, ...p] of e) for (let i = 0; i + 1 < p.length; i++) { const l = Math.hypot(N[p[i]][0] - N[p[i + 1]][0], N[p[i]][1] - N[p[i + 1]][1]); if (l < .05) continue; adj[p[i]].push({ to: p[i + 1], kind, cx, l }); adj[p[i + 1]].push({ to: p[i], kind, cx, l }); }
    this.spots = new Map(); const shops = new Set(roads.C.signs.map((s) => Math.floor(s[0] / 20) * 8192 + Math.floor(s[1] / 20))); adj.forEach((a, i) => { for (const w of a) if (w.to > i && w.kind !== 1) { const [x, z] = N[i], [u, v] = N[w.to], busy = shops.has(Math.floor((x + u) / 40) * 8192 + Math.floor((z + v) / 40)), c = Math.max(1, Math.round(w.l / 9 * (w.kind === 2 ? 4 : busy ? 3 : 1))); for (let k = 0; k < c; k++) { const t = (k + .5) / c, q = key(x + (u - x) * t, z + (v - z) * t); if (!this.spots.has(q)) this.spots.set(q, []); this.spots.get(q).push([i, w, t]); } } });
    this.on = roads.C.crossings.map(() => 0); this.want = roads.C.crossings.map(() => 0);
  }
  // the footpaths of a suburb (suburbs.js), for as long as it is loaded: places [x, z] and ways [from, to, kind, crossing, people at a time]
  sow(name, N, E) {
    const at = N.map((p) => { const i = this.gaps.pop() ?? this.n.length; this.n[i] = p; this.adj[i] = []; return i; }), keys = [];
    for (const [a, b, kind, cx, m] of E) { const A = N[a], B = N[b], l = Math.hypot(A[0] - B[0], A[1] - B[1]); if (l < .05) continue; const w = { to: at[b], kind, cx, l }; this.adj[at[a]].push(w); this.adj[at[b]].push({ to: at[a], kind, cx, l }); const c = Math.ceil(m); for (let k = 0; k < c; k++) { const t = (k + .5) / c, q = key(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t), v = [at[a], w, t, m / c]; if (!this.spots.has(q)) this.spots.set(q, []); this.spots.get(q).push(v); keys.push(q, v); } }
    this.more.set(name, [at, keys]);
  }
  mow(name) { const [at, keys] = this.more.get(name) || [[], []]; this.more.delete(name); for (const i of at) { this.n[i] = this.adj[i] = null; this.gaps.push(i); } for (let i = 0; i < keys.length; i += 2) { const c = this.spots.get(keys[i]); c.splice(c.indexOf(keys[i + 1]), 1); if (!c.length) this.spots.delete(keys[i]); } }
  busy(px, pz) { let n = 0; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const s of this.spots.get(key(px + i * 64, pz + j * 64)) || []) n += s[3] ?? 9; return n * .5; }
  spawn(px, pz) {
    const { R, n } = this, far = 125; for (let k = 0; k < 10; k++) { const a = R() * 6.283, d = 6 + Math.sqrt(R()) * (far - 6), c = this.spots.get(key(px + Math.cos(a) * d, pz + Math.sin(a) * d)); if (!c) continue; const [i, w, t] = c[R() * c.length | 0], A = n[i], B = n[w.to], x = A[0] + (B[0] - A[0]) * t, z = A[1] + (B[1] - A[1]) * t, e = Math.hypot(x - px, z - pz); if (e > far || e < 5 || !this.first && e < 75 && this.sees(x, z)) continue;
      const rev = R() < .5, p = this.pool.pop() || {}; Object.assign(p, { x, z, y: 0, from: rev ? w.to : i, w: rev ? this.adj[w.to].find((q) => q.to === i && q.cx === w.cx) || w : w, off: (R() < .75 ? -1 : 1) * (.2 + R() * (w.kind === 2 ? 3 : .75)), v: 0, pace: 1.12 + R() * .5, yaw: R() * 6.28, who: R() * this.kinds | 0, t: R() * 9, clip: 0, mix: 0, idle: R() < .05 ? 5 + R() * 20 : 0, flee: 0, fx: 0, fz: 0, road: false, wait: false, size: .94 + R() * .11, tone: R(), stuck: 0, rag: null, gone: false, wary: .1 + R() * .9 }); p.yaw = Math.atan2(n[p.w.to][0] - x, n[p.w.to][1] - z); this.list.push(p); return true; } return false;
  }
  drop(i) { const p = this.list[i]; this.list[i] = this.list[this.list.length - 1]; this.list.pop(); this.pool.push(p); }
  // may this person step off the kerb onto crossing c?
  may(c, cars, player) {
    const X = this.roads.C.crossings[c]; if (!X) return true; if (X[5] >= 0) return this.roads.walk(X[5], X[6]) === 1; const mx = (X[0] + X[2]) / 2, mz = (X[1] + X[3]) / 2, reach = X[4] === 2 ? 2.2 : 4.6; this.want[c] = .4;
    for (const v of cars) { const d = Math.hypot(v.x - mx, v.z - mz); if (d < 45 && v.v > .8 && (mx - v.x) * v.dx + (mz - v.z) * v.dz > 0 && d / v.v < reach) return false; } if (player) { const d = Math.hypot(player.x - mx, player.z - mz); if (player.speed > 1.5 && d < 40 && d / player.speed < reach && (mx - player.x) * player.vx + (mz - player.z) * player.vz > 0) return false; } return true;
  }
  step(dt, px, pz, cars, player) {
    const { list, n, R, on, want } = this, C = this.roads.C; if (list.length && list.every((p) => Math.hypot(p.x - px, p.z - pz) > 150)) { list.length = 0; this.first = true; }      // the player jumped to another place
    if (this.first || !((this.k || 0) % 40)) this.room = this.busy(px, pz); const max = Math.min(this.max, this.room);
    if (this.first) for (let i = 0; i < max * 4 && list.length < max; i++) this.spawn(px, pz); else for (let i = 0; i < 2 && list.length < max; i++) this.spawn(px, pz); this.first = false; for (let i = 0; i < want.length; i++) { on[i] = 0; if (want[i] > 0) want[i] -= dt; }
    this.k = (this.k || 0) + 1;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i], pd = Math.hypot(p.x - px, p.z - pz); if (pd > 150 || p.gone || (p.stuck > 6 || p.rag?.hurt) && pd > 30 && !this.sees(p.x, p.z)) { p.rag = null; this.drop(i); continue; }
      if (p.rag) { p.road = C.roadDist(p.x, p.z) > -.4; continue; }              // on the ground: ragdoll.js moves them
      let A = n[p.from], B = n[p.w.to]; const l = p.w.l, ux = (B[0] - A[0]) / l, uz = (B[1] - A[1]) / l; let s = (p.x - A[0]) * ux + (p.z - A[1]) * uz;
      p.wait = false; if (s > l - .7) {                                       // reached the node: choose where next
        const o = this.adj[p.w.to]; let pick = null, w = 0; for (const q of o) { if (q.to === p.from && o.length > 1) continue; const c = n[q.to], d = ((c[0] - B[0]) * ux + (c[1] - B[1]) * uz) / q.l, k = (1.15 + d) * (q.kind === 1 ? 1.3 : 1); w += k; if (R() * w < k) pick = q; } pick ||= p.plan || o[0]; pick = p.plan || pick;
        if (pick.kind === 1 && pick.cx !== p.w.cx && !this.may(pick.cx, cars, player)) { p.plan = pick; p.wait = true; } else { p.plan = null; p.from = p.w.to; p.w = pick; if (pick.kind !== 2 && Math.abs(p.off) > 1.1) p.off = Math.sign(p.off) * R(); if (R() < .015 && pick.kind !== 1) p.idle = 3 + R() * 9; }
      }
      A = n[p.from]; B = n[p.w.to]; const cx = (B[0] - A[0]) / p.w.l, cz = (B[1] - A[1]) / p.w.l; s = clamp((p.x - A[0]) * cx + (p.z - A[1]) * cz, 0, p.w.l); const t = Math.min(s + 1.6, p.w.l + .4); let gx = A[0] + cx * t - cz * p.off - p.x, gz = A[1] + cz * t + cx * p.off - p.z, g = Math.hypot(gx, gz) || 1; gx /= g; gz /= g;
      p.road = C.roadDist(p.x, p.z) > 0; let pace = p.pace; if (p.w.kind === 1 && p.w.cx >= 0) { on[p.w.cx]++; const X = C.crossings[p.w.cx]; if (X?.[5] >= 0 && this.roads.walk(X[5], X[6]) !== 1) pace = 2.6; }
      if (p.wait) pace = 0; if (p.idle > 0) { p.idle -= dt; pace = 0; } const own = this.crowd?.takes(p, pd, dt); if (own) { const t = Math.min(s + 9, p.w.l + .4); this.crowd.lead(p, A[0] + cx * t - cz * p.off, A[1] + cz * t + cx * p.off, pace, dt); }
      // keep a little personal space
      if (!own && (i + this.k) % 3 === 0) { p.sx = p.sz = 0; for (const q of list) if (q !== p) { const dx = p.x - q.x, dz = p.z - q.z, d = dx * dx + dz * dz; if (d < .8 && d > 1e-4) { const k = (.9 - Math.sqrt(d)) / Math.sqrt(d); p.sx += dx * k; p.sz += dz * k; } } }
      let vx = gx * pace + (p.sx || 0) * 1.2, vz = gz * pace + (p.sz || 0) * 1.2;
      // jump clear of the player's car. Some look up late, and whoever is still there is knocked over
      if (player && Math.abs(p.y - player.y) < 3) {
        const dx = p.x - player.x, dz = p.z - player.z, sp = player.speed, hx = player.dx, hz = player.dz, sg = player.fwd < 0 ? -1 : 1, al = (dx * hx + dz * hz) * sg, la = -dx * hz + dz * hx;
        if (al > -2.6 && al < 3 + sp * p.wary && Math.abs(la) < 1.75 && sp > 1.2) { const k = la >= 0 ? 1 : -1; p.flee = .55; p.fx = -hz * k + hx * sg * .25; p.fz = hx * k + hz * sg * .25; }
        if (al * sg < player.nose + .2 && al * sg > player.tail - .2 && Math.abs(la) < player.half + .22 && this.knock && sp > 1.8) { this.knock(p, player); continue; }
        if ((!this.knock || sp <= 1.8) && Math.abs(al) < 2.75 && Math.abs(la) < 1.42) { const k = la >= 0 ? 1 : -1, push = 1.44 - Math.abs(la); p.x += -hz * k * push; p.z += hx * k * push; if (own) this.crowd.moved(p); }
      }
      if (p.road && this.knock) for (const v of cars) if (v.v > 2) { const dx = p.x - v.x, dz = p.z - v.z; if (Math.abs(dx * v.dx + dz * v.dz) < v.len / 2 + .15 && Math.abs(dx * v.dz - dz * v.dx) < v.half + .2 && Math.abs(p.y - v.y) < 2) { this.knock(p, v); break; } } if (p.rag) continue;
      if (p.flee > 0) { p.flee -= dt; vx = p.fx * 4.8; vz = p.fz * 4.8; p.idle = 0; }
      const k = Math.min(1, dt * (p.flee > 0 ? 14 : 6)); if (!own || p.flee > 0) { p.vx = (p.vx || 0) + (vx - (p.vx || 0)) * k; p.vz = (p.vz || 0) + (vz - (p.vz || 0)) * k; p.x += p.vx * dt; p.z += p.vz * dt; } p.v = Math.hypot(p.vx, p.vz); p.stuck = p.v < .2 && !p.wait && p.idle <= 0 ? p.stuck + dt : 0;
      if (p.v > .25) { let d = Math.atan2(p.vx, p.vz) - p.yaw; d -= Math.round(d / 6.28319) * 6.28319; p.yaw += d * Math.min(1, dt * 8); }
      p.y += (Math.max(C.step(p.x, p.z), stand(C, p.x, p.z)) - p.y) * (p.y ? Math.min(1, dt * 14) : 1);
      const clip = p.v > 2.2 ? 2 : p.v > .3 ? 0 : 1; if (clip !== p.clip) { p.was = p.clip; p.wt = p.t; p.clip = clip; p.mix = 1; if (clip === 1) p.t = p.tone * 9; } p.mix = Math.max(0, p.mix - dt * 5); p.t += dt * (clip === 0 ? p.v / 1.13 : clip === 2 ? p.v / 2.83 : 1);
    }
  }
}
