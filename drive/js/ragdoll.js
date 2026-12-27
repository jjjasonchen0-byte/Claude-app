import { DataUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { clamp } from './data.js';
// People who are hit fall as jointed bodies: 18 weighted points held together by the lengths of their bones, with knees and
// elbows that bend one way only. The points move freely (Verlet), rest on the ground, on cars and against walls; the 19
// bones of the drawn person are then turned to follow them. Whoever was only knocked over gets up again.
const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 0, 9, 10, 2, 12, 13, 14, 0, 16, 17];      // pelvis, spine, chest, neck, head, then for left and right: collar, upper arm, forearm, hand, thigh, calf, foot
// the points: a bone's joint, plus an offset for the top of the head and the toes; radius; share of the body's weight
const PTS = [[0, 0, 0, .13, 14], [2, 0, 0, .14, 18], [3, 0, 0, .07, 4], [4, .15, .02, .1, 5], ...[6, 13].flatMap((u) => [[u, 0, 0, .07, 4], [u + 1, 0, 0, .05, 2], [u + 2, 0, 0, .05, 1.5]]), ...[9, 16].flatMap((t) => [[t, 0, 0, .1, 6], [t + 1, 0, 0, .07, 4], [t + 2, 0, 0, .06, 1.5], [t + 2, -.05, .15, .035, .8]])];
const [PEL, CHE, NEC, HEA, LS, LE, LH, RS, RE, RH, LT, LK, LF, LO, RT, RK, RF, RO] = PTS.keys(), N = PTS.length;
const RIGID = [[PEL, CHE], [CHE, NEC], [NEC, HEA], [CHE, LS], [CHE, RS], [NEC, LS], [NEC, RS], [LS, RS], [PEL, LT], [PEL, RT], [LT, RT], [CHE, LT], [CHE, RT], [LS, LT], [RS, RT], [LS, LE], [LE, LH], [RS, RE], [RE, RH], [LT, LK], [LK, LF], [LF, LO], [RT, RK], [RK, RF], [RF, RO]], SOFT = [11, 15];                  // the ones between hips and shoulders give a little: a back bends
// no closer than this share of their distance when standing straight: a neck, hip, knee or ankle folds only so far
const APART = [[HEA, CHE, .8], [LT, LF, .35], [RT, RF, .35], [LS, LH, .3], [RS, RH, .3], [LK, CHE, .45], [RK, CHE, .45], [LK, RK, .7], [LF, RF, .6], [LK, LO, .85], [RK, RO, .85], [LH, CHE, .4], [RH, CHE, .4], [HEA, LS, .7], [HEA, RS, .7]];
const H = 1 / 120, G = 9.81, UP = new Vector3(0, 1, 0), a = new Vector3(), b = new Vector3(), c = new Vector3(), qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion(), mm = new Matrix4();
const W = PTS.map((p) => 1 / p[4]);

export class Ragdoll {
  // rest: where the 19 joints are in the figure's own space; joints and turns: how they stand now, in the world
  constructor(rest, size, joints, turns, vel, floor) {
    this.rest = rest; this.size = size; this.floor = floor; this.t = 0; this.still = 0; this.done = false; this.P = new Float64Array(N * 3); this.O = new Float64Array(N * 3); this.Q = turns.map((q) => q.clone()); this.J = joints.map((j) => j.clone());
    const home = PTS.map(([j, y, z]) => new Vector3(rest[j].x, rest[j].y + y, rest[j].z + z)), len = (i, j) => home[i].distanceTo(home[j]) * size;
    PTS.forEach(([j, y, z], i) => { a.set(0, y, z).multiplyScalar(size).applyQuaternion(turns[j]).add(joints[j]).toArray(this.P, i * 3); for (let k = 0; k < 3; k++) this.O[i * 3 + k] = this.P[i * 3 + k] - vel[k] * H; });
    this.rigid = RIGID.map(([i, j], k) => [i, j, len(i, j), k >= SOFT[0] && k < SOFT[1] ? .25 : 1]); this.apart = APART.map(([i, j, s]) => [i, j, len(i, j) * s]);
    // directions of the bones when standing straight, and the frame of hips and shoulders
    this.dir = (i, j) => home[j].clone().sub(home[i]).normalize(); this.hips0 = this.frame(home, LT, RT, PEL, CHE); this.shoul0 = this.frame(home, LS, RS, CHE, NEC);
  }
  frame(p, l, r, lo, hi) { const g = Array.isArray(p) ? (i, v) => v.copy(p[i]) : (i, v) => v.fromArray(p, i * 3), x = g(l, a).sub(g(r, b)).normalize(), y = g(hi, c).sub(g(lo, b)); y.addScaledVector(x, -y.dot(x)).normalize(); return new Quaternion().setFromRotationMatrix(mm.makeBasis(x, y, new Vector3().crossVectors(x, y))); }
  pair(i, j, want, k, only) {                          // move two points until they are the wanted distance apart
    const P = this.P, u = i * 3, v = j * 3, x = P[v] - P[u], y = P[v + 1] - P[u + 1], z = P[v + 2] - P[u + 2], d = Math.sqrt(x * x + y * y + z * z) || 1e-6; if (only && d >= want) return; const f = (d - want) / d / (W[i] + W[j]) * k, p = f * W[i], q = f * W[j]; P[u] += x * p; P[u + 1] += y * p; P[u + 2] += z * p; P[v] -= x * q; P[v + 1] -= y * q; P[v + 2] -= z * q;
  }
  hinge(top, mid, end, fx, fy, fz) {                   // the middle joint may only stand out towards f
    const P = this.P, t = top * 3, m = mid * 3, e = end * 3; let x = P[e] - P[t], y = P[e + 1] - P[t + 1], z = P[e + 2] - P[t + 2]; const l = x * x + y * y + z * z || 1e-6, s = clamp(((P[m] - P[t]) * x + (P[m + 1] - P[t + 1]) * y + (P[m + 2] - P[t + 2]) * z) / l, 0, 1); x = P[m] - P[t] - x * s; y = P[m + 1] - P[t + 1] - y * s; z = P[m + 2] - P[t + 2] - z * s; const o = x * fx + y * fy + z * fz; if (o >= 0) return;
    const k = -o * .5; P[m] += fx * k; P[m + 1] += fy * k; P[m + 2] += fz * k; for (const j of [t, e]) { P[j] -= fx * k * .5; P[j + 1] -= fy * k * .5; P[j + 2] -= fz * k * .5; }
  }
  // cars: { x, y, z, dx, dz, vx, vz, half, nose, tail, bonnet: [height, how far forward the windscreen starts], roof }; walls(x, z, r) gives [push x, push z] or null
  step(dt, cars = [], walls = null) {
    if (this.done) return; this.t += dt; const n = Math.min(8, Math.max(1, Math.round(dt / H))); let move = 0;
    for (let s = 0; s < n; s++) {
      const { P, O } = this; for (let i = 0; i < N * 3; i++) { let v = (P[i] - O[i]) * .9995; v = clamp(v, -.26, .26); O[i] = P[i]; P[i] += v - (i % 3 === 1 ? G * H * H : 0); }
      for (let it = 0; it < 6; it++) {
        for (const [i, j, l, k] of this.rigid) this.pair(i, j, l, k); for (const [i, j, l] of this.apart) this.pair(i, j, l, .5, true);
        const q = this.hips(); a.set(0, 0, 1).applyQuaternion(q); const fx = a.x, fy = a.y, fz = a.z; this.hinge(LT, LK, LF, fx, fy, fz); this.hinge(RT, RK, RF, fx, fy, fz); this.hinge(LS, LE, LH, -fx, -fy, -fz); this.hinge(RS, RE, RH, -fx, -fy, -fz);
      }
      for (let i = 0; i < N; i++) this.touch(i, cars, walls, s * H - n * H);
    }
    const { P, O } = this; for (let i = 0; i < N * 3; i++) move += (P[i] - O[i]) ** 2; const v = Math.sqrt(move / N) / H; this.still = v < .22 ? this.still + dt : 0; if (this.still > .6 || this.t > 14) this.done = true; this.follow();
  }
  touch(i, cars, walls, back) {
    const { P, O } = this, k = i * 3, r = PTS[i][3] * this.size; let x = P[k], y = P[k + 1], z = P[k + 2];
    const land = (nx, ny, nz, depth, cx, cy, cz, rub) => {          // out of the obstacle, losing the speed into it and some of the speed along it
      let vx = P[k] - O[k] - cx, vy = P[k + 1] - O[k + 1] - cy, vz = P[k + 2] - O[k + 2] - cz; const vn = vx * nx + vy * ny + vz * nz, into = Math.min(0, vn); vx -= nx * vn; vy -= ny * vn; vz -= nz * vn; const vt = Math.hypot(vx, vy, vz) || 1e-9, keep = Math.max(0, 1 - rub * (-into + depth * .35) / vt), out = Math.max(vn, -into * .12);
      P[k] += nx * depth; P[k + 1] += ny * depth; P[k + 2] += nz * depth; O[k] = P[k] - cx - vx * keep - nx * out; O[k + 1] = P[k + 1] - cy - vy * keep - ny * out; O[k + 2] = P[k + 2] - cz - vz * keep - nz * out;
    };
    for (const c of cars) {                             // a car is a box with a bonnet, a sloping windscreen and a roof
      const qx = x - c.x - c.vx * back, qz = z - c.z - c.vz * back, f = qx * c.dx + qz * c.dz, s = -qx * c.dz + qz * c.dx, h = y - c.y; if (f > c.nose + r || f < c.tail - r || Math.abs(s) > c.half + r) continue;
      const [bh, bf] = c.bonnet, w = clamp((bf - f) / .9, 0, 1), fall = Math.max(0, f - bf) / (c.nose - bf), top = bh + (c.roof - bh) * w - .3 * fall; if (h > top + r || h < .2) continue;                  // whoever lies flat passes under it
      const dt_ = top + r - h, df = c.nose + r - f, db = f - c.tail + r, ds = c.half + r - Math.abs(s), m = Math.min(dt_ * .8, df, db, ds), vx = c.vx * H, vz = c.vz * H, cap = .05 + Math.hypot(vx, vz); if (h < .5 && m > .3) continue;     // under the floor, not in the cabin
      if (m === df) land(c.dx, 0, c.dz, Math.min(df, cap), vx, 0, vz, .35); else if (m === db) land(-c.dx, 0, -c.dz, Math.min(db, cap), vx, 0, vz, .35); else if (m === ds) { const g = Math.sign(s) || 1; land(-c.dz * g, 0, c.dx * g, Math.min(ds, cap), vx, 0, vz, .3); }
      else { const sl = w ? w < 1 ? (c.roof - bh) / .9 : 0 : .3 / (c.nose - bf), l = Math.hypot(1, sl); land(c.dx * sl / l, 1 / l, c.dz * sl / l, Math.min(dt_ / l, cap), vx, 0, vz, .16); }
      x = P[k]; y = P[k + 1]; z = P[k + 2];
    }
    if (walls) { const w = walls(x, z, r); if (w) { const d = Math.hypot(w[0], w[1]) || 1; land(w[0] / d, 0, w[1] / d, d, 0, 0, 0, .4); x = P[k]; z = P[k + 2]; } }
    const g = this.floor(x, z, y) + r - P[k + 1]; if (g > 0) land(0, 1, 0, Math.min(g, .3), 0, 0, 0, .75);
  }
  hips() { return qa.copy(this.frame(this.P, LT, RT, PEL, CHE)).multiply(qb.copy(this.hips0).invert()); }
  // turn the bones so that they lie along the points
  follow() {
    const { Q, J, P, rest, size } = this, at = (i, v) => v.fromArray(P, i * 3), limb = (bone, parent, i, j) => { const d = this.dir(i, j); a.copy(d).applyQuaternion(Q[parent]); at(j, b).sub(at(i, c)).normalize(); Q[bone].copy(qc.setFromUnitVectors(a, b)).multiply(Q[parent]); };
    Q[0].copy(this.hips()); Q[2].copy(this.frame(P, LS, RS, CHE, NEC)).multiply(qb.copy(this.shoul0).invert()); Q[1].copy(Q[0]).slerp(Q[2], .5); Q[3].copy(Q[2]); limb(4, 2, NEC, HEA); Q[3].slerp(Q[4], .5);
    for (const [col, s, e, h, t, k, f, o] of [[5, LS, LE, LH, LT, LK, LF, LO], [12, RS, RE, RH, RT, RK, RF, RO]]) { limb(col, 2, CHE, s); limb(col + 1, 2, s, e); limb(col + 2, col + 1, e, h); Q[col + 3].copy(Q[col + 2]); limb(col + 4, 0, t, k); limb(col + 5, col + 4, k, f); limb(col + 6, col + 5, f, o); }
    chain(rest, size, Q, J, P);
  }
  get middle() { return this.J[0]; }
  get facing() { a.set(0, 0, 1).applyQuaternion(this.Q[0]); b.set(0, 1, 0).applyQuaternion(this.Q[0]); const s = Math.abs(a.y) > .6 ? Math.sign(a.y) : 0; return Math.atan2(s ? -s * b.x : a.x, s ? -s * b.z : a.z); }        // lying on the back or the front: get up along the line of the body
}
// joints from turns, starting at the pelvis; a joint that has a point of its own sits there if the points are given
const POINT = []; PTS.forEach(([j, y, z], i) => { if (!y && !z) POINT[j] = i; });
export function chain(rest, size, Q, J, P) { for (let i = P ? 0 : 1; i < 19; i++) { const p = PARENT[i]; if (P && POINT[i] !== undefined) { J[i].fromArray(P, POINT[i] * 3); continue; } J[i].copy(rest[i]).sub(rest[p]).multiplyScalar(size).applyQuaternion(Q[p]).add(J[p]); } }
// getting up: onto hands and knees (or sitting up, from the back), then one knee, then standing. Degrees each bone leans forward, from upright; arms and legs: left, right
const POSE = (back, arm, leg) => [...back, back[2], ...arm[0], ...leg[0], back[2], ...arm[1], ...leg[1]];
const FOURS = POSE([76, 80, 80, 55, 25], [[-12, -4, -70], [-6, 0, -70]], [[-4, 88, 150], [6, 88, 150]]), SIT = POSE([-22, -6, 8, 14, 8], [[34, 22, 60], [30, 24, 60]], [[-118, -28, -8], [-104, -14, -4]]), KNEEL = POSE([10, 20, 26, 14, 4], [[-42, -78, -60], [6, -14, -10]], [[-84, 2, 0], [8, 86, 125]]);
const CLEAR = { 0: .13, 7: .05, 8: .05, 10: .07, 14: .05, 15: .05, 17: .07 }, SIDE = new Vector3(1, 0, 0);      // how high above the ground a joint stays
// stand = turns when standing (figure's own space); t runs 0 … 1
export function rise(rest, size, from, stand, yaw, x, z, floor, t, Q, J) {
  const lie = from.Q[0], back = a.set(0, 0, 1).applyQuaternion(lie).y > .3, keys = [back ? SIT : FOURS, KNEEL, null], n = Math.min(2, Math.floor(t * 3)), k = t * 3 - n, e = k * k * (3 - 2 * k); qa.setFromAxisAngle(UP, yaw);
  const at = (key, i, q) => { q.copy(stand[i]); if (key) q.premultiply(qc.setFromAxisAngle(SIDE, key[i] / 57.2958)); return q.premultiply(qa); }, first = n ? 1 : e;
  for (let i = 0; i < 19; i++) { if (n) at(keys[n - 1], i, Q[i]); else Q[i].copy(from.Q[i]); Q[i].slerp(at(keys[n], i, qb), e); }
  J[0].set(from.J[0].x + (x - from.J[0].x) * first, 0, from.J[0].z + (z - from.J[0].z) * first); chain(rest, size, Q, J); const ground = floor(x, z, from.J[0].y + 1); let y = 0; for (let i = 0; i < 19; i++) y = Math.max(y, (CLEAR[i] ?? (i === 11 || i === 18 ? rest[i].y : .06)) * size - J[i].y);
  y = first < 1 ? Math.max(y, from.J[0].y - ground) * (1 - first) + y * first : y; for (const q of J) q.y += ground + y;
}

// Everybody who is down at the moment. Each has one row of bone matrices, laid out like the walk cycles in people.bin
export class Falls {
  constructor(meta, bin, { floor, wall = null, slots = 12 } = {}) {
    this.meta = meta; this.half = new Uint16Array(bin, meta.anim[0], meta.anim[1]); this.floor = floor; this.wall = wall; this.slots = Array(slots).fill(null); this.data = new Float32Array(slots * meta.bones * 12); this.frames = meta.clips.reduce((n, c) => n + c.frames, 0); this.start = meta.clips.map((c, i) => meta.clips.slice(0, i).reduce((n, q) => n + q.frames, 0)); this.rests = []; this.changed = false;
  }
  row(who, clip, t) { const c = this.meta.clips[clip], sec = c[this.meta.people[who].sex] || c.m, f = ((t / sec) % 1 + 1) % 1 * c.frames, a = Math.floor(f) % c.frames, b = this.frames * who + this.start[clip]; return [b + a, b + (a + 1) % c.frames, f - Math.floor(f)]; }
  bone(row, b) { const o = (row * this.meta.bones + b) * 12, m = []; for (let i = 0; i < 12; i++) m.push(DataUtils.fromHalfFloat(this.half[o + i])); return m; }
  turn(m) { const v = [0, 1, 2].map((i) => new Vector3(m[i], m[4 + i], m[8 + i]).normalize()); return new Quaternion().setFromRotationMatrix(mm.makeBasis(...v)); }
  // The file has no joints, only how each bone moves. A joint is the point that a bone and its parent carry to the same place in every frame.
  rest(who) {
    if (this.rests[who]) return this.rests[who]; const J = [], B = this.meta.bones, solve = (rows) => {       // least squares, leaning slightly to the guess g
      const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], y = [0, 0, 0]; for (const [r, d, w] of rows) for (let i = 0; i < 3; i++) { y[i] += w * r[i] * d; for (let j = 0; j < 3; j++) A[i][j] += w * r[i] * r[j]; }
      const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]), D = det(A); return new Vector3(...[0, 1, 2].map((k) => det(A.map((l, i) => l.map((v, j) => j === k ? y[i] : v))) / D)); };
    const g = this.seams(who); for (let b = 0; b < B; b++) { const p = PARENT[b], rows = [[[1, 0, 0], g[b].x, 1e-3], [[0, 1, 0], g[b].y, 1e-3], [[0, 0, 1], g[b].z, 1e-3]]; if (p >= 0) for (let f = 0; f < this.frames; f += 2) { const P = this.bone(this.frames * who + f, p), Q = this.bone(this.frames * who + f, b); for (let i = 0; i < 12; i += 4) rows.push([[P[i] - Q[i], P[i + 1] - Q[i + 1], P[i + 2] - Q[i + 2]], Q[i + 3] - P[i + 3], 1]); } J.push(solve(rows)); }
    return this.rests[who] = J;
  }
  // first guess: the middle of the skin that a bone shares with its parent
  seams(who) {
    const l = this.meta.people[who].lod[1], bin = this.half.buffer, pos = new Int16Array(bin, ...l.pos), bone = new Uint8Array(bin, ...l.bone), wei = new Uint8Array(bin, ...l.wei), s = PARENT.map(() => [0, 0, 0, 1e-9]);
    for (let v = 0; v < pos.length / 3; v++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const b = bone[v * 3 + i], p = bone[v * 3 + j], w = b === 0 && i === j ? wei[v * 3 + i] : PARENT[b] === p ? wei[v * 3 + i] * wei[v * 3 + j] : 0; if (w) { for (let k = 0; k < 3; k++) s[b][k] += pos[v * 3 + k] / 8000 * w; s[b][3] += w; } }
    return s.map(([x, y, z, w]) => new Vector3(x / w, y / w, z / w));
  }
  pose(p) { const rest = this.rest(p.who), row = this.row(p.who, p.clip, p.t)[0], q = new Quaternion().setFromAxisAngle(UP, p.yaw), Q = [], J = []; for (let b = 0; b < 19; b++) { const m = this.bone(row, b), r = rest[b]; Q.push(this.turn(m).premultiply(q)); J.push(new Vector3(m[0] * r.x + m[1] * r.y + m[2] * r.z + m[3], m[4] * r.x + m[5] * r.y + m[6] * r.z + m[7], m[8] * r.x + m[9] * r.y + m[10] * r.z + m[11]).multiplyScalar(p.size).applyQuaternion(q).add(a.set(p.x, p.y, p.z))); } return { rest, Q, J }; }
  // speed: how fast the car came at them, m/s. From about 30 km/h on they stay down
  knock(p, speed) {
    let i = this.slots.indexOf(null); if (i < 0) { i = 0; for (let k = 1; k < this.slots.length; k++) if (this.slots[k].age > this.slots[i].age) i = k; const o = this.slots[i].p; o.rag = null; o.gone = true; } const { rest, Q, J } = this.pose(p);
    p.mix = 0; p.rag = this.slots[i] = { i, p, age: 0, rest, up: 0, hurt: speed > 8, doll: new Ragdoll(rest, p.size, J, Q, [p.vx || 0, 0, p.vz || 0], this.floor), Q, J }; this.write(p.rag);
  }
  free(s) { this.slots[s.i] = null; s.p.rag = null; }
  step(dt, cars) {
    this.changed = false; for (const s of this.slots) if (s) {
      const { p, doll: d } = s, by = cars.filter((c) => Math.hypot(c.x - p.x, c.z - p.z) < 9 && Math.abs(c.y - p.y) < 4); s.age += dt; if (p.rag !== s) { this.slots[s.i] = null; continue; }
      const again = d.done && by.find((c) => Math.hypot(c.vx, c.vz) > .7 && Math.hypot(c.x - p.x, c.z - p.z) < 3.4); if (again) { s.hurt ||= Math.hypot(again.vx, again.vz) > 8; if (s.up) { s.doll = new Ragdoll(s.rest, p.size, s.J, s.Q, [0, 0, 0], this.floor); s.up = 0; this.changed = true; continue; } d.done = false; d.still = 0; d.t = 0; }
      if (!d.done) { d.step(dt, by, this.wall); s.Q = d.Q; s.J = d.J; s.lie = 1 + p.tone * 2; }
      else if (s.hurt) continue; else if ((s.lie -= dt) > 0) continue;
      else {                                             // only knocked over: up again
        if (!s.up) { s.yaw = d.facing; s.at = [d.J[0].x, d.J[0].z]; s.Q = d.Q.map((q) => q.clone()); s.J = d.J.map((j) => j.clone()); s.stand = this.pose({ ...p, clip: 1, t: p.tone * 9, yaw: 0, x: 0, y: 0, z: 0 }).Q; } s.up = Math.min(1, s.up + dt / 2.6); rise(s.rest, p.size, d, s.stand, s.yaw, ...s.at, this.floor, s.up, s.Q, s.J);
        if (s.up >= 1) { Object.assign(p, { x: s.at[0], z: s.at[1], y: this.floor(...s.at, p.y + 1), yaw: s.yaw, vx: 0, vz: 0, v: 0, clip: 1, t: p.tone * 9, mix: 0, idle: .8 + p.tone, flee: 0, wait: false, stuck: 0 }); this.free(s); continue; }
      }
      p.x = s.J[0].x; p.z = s.J[0].z; p.y = this.floor(p.x, p.z, s.J[0].y); this.write(s);
    }
  }
  write(s) { const { p, i, rest, Q, J } = s; this.changed = true; for (let b = 0; b < 19; b++) { mm.makeRotationFromQuaternion(Q[b]); const e = mm.elements, r = rest[b], o = (i * 19 + b) * 12; for (let k = 0; k < 3; k++) { const x = e[k], y = e[4 + k], z = e[8 + k]; this.data.set([x, y, z, (J[b].getComponent(k) - [p.x, p.y, p.z][k]) / p.size - x * r.x - y * r.y - z * r.z], o + k * 4); } } }
}
