import { Path } from './path.js';
import { rng } from './data.js';
import { PERIOD, key } from './sim.js';
import { hash, laneOf, nodeKey, stopAt } from './tile.js';
// The rules of the road for the suburbs: lanes, turns, traffic lights and footpaths of each 512 m square, tied together while it is loaded
// and tied to the city's own streets where those end. Pure logic, no three.js. One rule for every street instead of a stored network.
const T = 512, REACH = 32, EASE = 9;      // EASE: metres either side in which cars move over where the number of lanes changes
export class Town {
  constructor(C, roads, walkers) {
    Object.assign(this, { C, roads, walkers }); this.edges = new Map(); this.nodes = new Map(); this.tiles = new Map(); this.free = []; const [X, Z, W, D] = C.play;
    this.inside = (x, z, m = 0) => x > X + m && z > Z + m && x < X + W - m && z < Z + D - m;
    // the city's streets are cut at the edge of its map and go on from there
    this.outs = []; this.ins = []; const gone = new Set(), cut = new Set(), q = {}, In = (l, s) => { roads.at(l, s, q); return this.inside(q.x, q.z); };
    for (const l of roads.lanes) { const a = In(l, 0), b = In(l, l.len); if (a && b) continue; if (!a && !b) { gone.add(l); continue; } let lo = 0, hi = l.len; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (In(l, m) === a) lo = m; else hi = m; } cut.add(l); if (a) { l.len = Math.max(lo, 1); this.outs.push({ l, p: roads.at(l, l.len) }); } else { l.a += hi; l.len = Math.max(1, l.len - hi); this.ins.push({ l, p: roads.at(l, 0) }); } }
    const ends = new Set(this.outs.map((o) => o.l)), starts = new Set(this.ins.map((o) => o.l)); for (const t of roads.turns) if (gone.has(t.from) || gone.has(t.to) || ends.has(t.from) || starts.has(t.to)) { roads.part(t); t.from.out.splice(t.from.out.indexOf(t), 1); }
    for (const [k, c] of roads.spots) { const l = c.filter((v) => !gone.has(v[0]) && !cut.has(v[0])); if (l.length) roads.spots.set(k, l); else roads.spots.delete(k); } for (const l of cut) this.sprinkle(l, 9);
  }
  sprinkle(l, w, log) { const { roads } = this; for (let s = 6; s < l.len - 4; s += 24) { const q = roads.at(l, s), k = key(q.x, q.z), v = [l, s, q.x, q.z, w]; if (!roads.spots.has(k)) roads.spots.set(k, []); roads.spots.get(k).push(v); log?.push(k, v); } }
  // the lanes of one edge, cut off where the city's own map begins
  open(e) {
    let p = e.p, cut = [0, 0]; const n = p.length / 3, In = (i) => this.inside(p[i * 3], p[i * 3 + 1]), first = In(0), last = In(n - 1); if (first && last) return null;
    if (first || last) { const q = first ? p : flip(p); let i = 1; while (i < n && this.inside(q[i * 3], q[i * 3 + 1])) i++; let a = 0, b = 1; const at = (k) => [0, 1, 2].map((c) => q[i * 3 - 3 + c] + (q[i * 3 + c] - q[i * 3 - 3 + c]) * k); for (let k = 0; k < 12; k++) { const m = (a + b) / 2, v = at(m); if (this.inside(v[0], v[1])) a = m; else b = m; } const r = [...at(b), ...q.slice(i * 3)]; p = first ? r : flip(r); cut = first ? [1, 0] : [0, 1]; }
    const P = new Path(p, p === e.p ? e.b : null), lw = laneOf(e), { F, B } = e, k0 = nodeKey(e.p[0], e.p[1]), k1 = nodeKey(e.p[n * 3 - 3], e.p[n * 3 - 2]), lanes = [[], []]; if (P.length < 2) return null;
    for (const [dir, n] of [[1, F], [0, B]]) for (let l = 0; l < n; l++) lanes[dir].push({ lane: true, id: e.id, e: e.id, dir, l, n, P, off: dir ? (B ? (l - F + .5) * lw : (l + .5 - F / 2) * lw) : (l - B + .5) * lw, a: 0, len: P.length, up: e.up, cls: e.cls, ring: e.ring, name: e.name, v: e.v / 3.6, j: dir ? k1 : k0, from: dir ? k0 : k1, phase: -1, out: [], cars: [] });
    const ease = cut.map((c) => c * Math.min(EASE, P.length * .4)), r = { e, P, lanes, cut, go: [...ease], stop: ease, n: 0, spots: [] }; this.fit(r); return r;
  }
  fit(r) { const L = r.P.length; for (const dir of [0, 1]) for (const t of r.lanes[dir]) { const a = r.go[1 - dir], b = r.stop[dir]; t.a = Math.min(a, L - 1); t.len = Math.max(1, L - t.a - b); if (t.a + t.len > L) t.a = Math.max(0, L - t.len); } }
  *sow(k, t) {
    const { roads } = this, me = { ids: [], nodes: [], turns: [], cross: [], lit: [], rim: [] }, arms = new Map(), here = (x, z) => x >= t.X0 && x < t.X0 + T && z >= t.Z0 && z < t.Z0 + T; this.tiles.set(k, me); let work = 0;
    for (const e of t.edges) {
      if (e.cls > 12) continue; let r = this.edges.get(e.id); if (!r) { r = this.open(e); if (!r) continue; this.edges.set(e.id, r); } r.n++; me.ids.push(e.id); const p = e.p, n = p.length;
      for (const end of [0, 1]) { const a = end ? n - 3 : 0, b = end ? n - 6 : 3; if (!here(p[a], p[a + 1]) || r.cut[end]) continue; const l = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]) || 1, id = nodeKey(p[a], p[a + 1]); if (!arms.has(id)) arms.set(id, []); arms.get(id).push({ r, e, end, x: (p[b] - p[a]) / l, z: (p[b + 1] - p[a + 1]) / l, w: Math.max(e.wl, e.wr), px: p[a], pz: p[a + 1] }); }
    }
    yield;
    for (const [id, A] of arms) {
      const lit = A.length > 2 && A.some((a) => a.e.sig >> a.end & 1), N = { x: A[0].px, z: A[0].pz, lit, shift: 0, ax: 1, az: 0 }; if (lit) { const main = A.reduce((a, b) => b.w - b.e.cls > a.w - a.e.cls ? b : a), mate = this.pair(N); if (mate) Object.assign(N, { shift: mate.shift, ax: mate.ax, az: mate.az }); else Object.assign(N, { shift: hash(N.x * 10, N.z * 10) * PERIOD, ax: main.x, az: main.z }); roads.shift.set(id, N.shift); }
      this.nodes.set(id, N); me.nodes.push(id);
      const count = (a, out) => a.r.lanes[out ? a.end : 1 - a.end].length, slip = !lit && A.every((a) => Math.abs(a.x * A[0].z - a.z * A[0].x) < .4) && (A.length === 1 && this.inside(N.x, N.z, -REACH) || A.length === 3 || A.length === 2 && (count(A[0], 1) !== count(A[1], 0) || count(A[0], 0) !== count(A[1], 1)));
      A.forEach((a, i) => { const s = Math.max(slip ? EASE : 0, stopAt(A, i) + (A.length > 2 ? .2 : 0)); a.s = Math.min(s, a.r.P.length * .45); a.phase = lit ? Math.abs(a.x * N.ax + a.z * N.az) > .707 ? 0 : 1 : -1; a.r.go[a.end] = a.s; a.r.stop[a.end] = Math.min(a.s + (lit ? 4 : A.length > 2 ? .5 : 0), a.r.P.length * .49); for (const l of a.r.lanes[a.end]) l.phase = a.phase; }); for (const a of A) this.fit(a.r);
    }
    yield;
    for (const [id, A] of arms) {
      const N = this.nodes.get(id), rim = A.length === 1 && this.inside(N.x, N.z, -REACH);
      for (const a of A) { const from = a.r.lanes[a.end]; if (!from.length) continue; let some = false;
        for (const b of A) { const to = b.r.lanes[1 - b.end]; if (a === b || !to.length) continue; const ang = Math.atan2(-a.x * b.z + a.z * b.x, -a.x * b.x - a.z * b.z); if (Math.abs(ang) > 2.5) continue; some = true; if (A.length > 2 && ang < -.6) me.turns.push(roads.join(from[0], to[0], ang)); else if (A.length > 2 && ang > .6) me.turns.push(roads.join(from[from.length - 1], to[to.length - 1], ang)); else for (let l = 0; l < from.length; l++) me.turns.push(roads.join(from[l], to[Math.min(l, to.length - 1)], ang)); }
        if (some) from.forEach((l, i) => { if (l.out.length) return; const m = from.map((q, n) => [Math.abs(n - i), q]).filter(([, q]) => q.out.length).sort((p, q) => p[0] - q[0])[0]; if (m) me.turns.push(roads.join(l, m[1].out[0].to, m[1].out[0].ang)); });      // a middle lane that only ends here goes with its neighbour
        const back = a.r.lanes[1 - a.end]; if (!some && back.length) me.turns.push(roads.join(from[from.length - 1], back[back.length - 1], 3.1)); if (from[0].phase >= 0) me.lit.push(from[0]); }
      if (rim) me.rim.push(...A.map((a) => [a.r, a.end])); if (++work % 12 === 0) yield;
    }
    for (const id of me.ids) { const r = this.edges.get(id); for (const end of [0, 1]) if (r.cut[end] && !r.tied) me.rim.push([r, end]); if (r.spots.length || r.n > 1) continue; for (const side of r.lanes) for (const l of side) this.sprinkle(l, l.cls < 4 ? .5 : l.cls < 8 ? .34 : l.cls < 11 ? .16 : l.cls < 12 ? .035 : .004, r.spots); }
    for (const [r, end] of me.rim) this.tie(r, end, me); yield; yield* this.paths(k, t, arms, me);
  }
  pair(N) { for (const M of this.nodes.values()) if (M.lit && Math.hypot(M.x - N.x, M.z - N.z) < 34) return M; }
  // where a suburb's street meets the end of a city street: drive on from one to the other
  tie(r, end, me) {
    r.tied = true; const { roads } = this, best = (list, q, sg) => { let b = null, bd = 7; for (const c of list) { const dx = (c.p.x - q.x) * sg, dz = (c.p.z - q.z) * sg, on = dx * q.dx + dz * q.dz, side = Math.abs(dx * q.dz - dz * q.dx); if (Math.abs(c.p.y - q.y) > 3 || c.p.dx * q.dx + c.p.dz * q.dz < .75 || on < -6 || on > REACH + 12) continue; const d = side + Math.max(0, on) * .06; if (d < bd) { bd = d; b = c; } } return b; };
    for (const l of r.lanes[end]) { const b = best(this.ins, roads.at(l, l.len), 1); if (b) { for (const t of l.out) roads.part(t); l.out.length = 0; me.turns.push(roads.join(l, b.l, 0)); } }
    for (const o of this.outs) { if (o.on) continue; const c = r.lanes[1 - end].map((l) => ({ l, p: roads.at(l, 0) })), b = best(c, o.p, 1); if (!b) continue; o.on = true; me.tied = (me.tied || []).concat(o); me.turns.push(roads.join(o.l, b.l, 0)); }
  }
  // shortcut: footpaths of two squares do not meet, so people turn back there; join them if that ever shows
  // footpaths: along both sides of every street, round its corners and over the arms of a junction
  *paths(k, t, arms, me) {
    const { C, walkers } = this, N = [], E = [], at = new Map(), corner = (r, end, side) => at.get(r.e.id * 4 + end * 2 + side), shops = new Set(t.signs.map((s) => Math.floor(s[0] / 40) * 8192 + Math.floor(s[1] / 40)));
    const mid = (r) => { const q = r.P.at(r.P.length / 2); return q.x >= t.X0 && q.x < t.X0 + T && q.z >= t.Z0 && q.z < t.Z0 + T; };
    for (const id of me.ids) { const r = this.edges.get(id), { e, P } = r; if (e.up || e.cls < 3 || !mid(r) || e.cls === 12 && !e.name) continue; const a = r.go[0] + .6, b = P.length - r.go[1] - .6; if (b - a < 3) continue; const n = Math.max(1, Math.ceil((b - a) / 22));
      for (const side of e.ring ? [0] : [0, 1]) { const way = e.paths?.[side], off = (side ? 1 : -1) * ((side ? e.wr : e.wl) + (way ? way[0] + way[1] / 2 : 1.4)); let was = -1; for (let i = 0; i <= n; i++) { const q = P.at(a + (b - a) * i / n, off), v = N.push([q.x, q.z]) - 1; if (i === 0) at.set(id * 4 + side, v); if (i === n) at.set(id * 4 + 2 + side, v); if (was >= 0) { const l = Math.hypot(N[was][0] - q.x, N[was][1] - q.z), busy = shops.has(Math.floor((N[was][0] + q.x) / 80) * 8192 + Math.floor((N[was][1] + q.z) / 80)); if (C.roadDist(q.x, q.z) > -1.5 || C.roadDist((N[was][0] + q.x) / 2, (N[was][1] + q.z) / 2) > -1.5) { was = v; continue; } E.push([was, v, 0, -1, busy ? l / 9 : e.cls < 8 ? l / 45 : l / 110]); } was = v; } } }
    yield;
    // side 0 is left of the edge as drawn; seen from the node at its end that is its right
    for (const A of arms.values()) { const L = (a) => corner(a.r, a.end, a.end ? 0 : 1), R = (a) => corner(a.r, a.end, a.end ? 1 : 0), O = A.filter((a) => L(a) !== undefined).sort((a, b) => Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x)), lit = A.some((a) => a.phase >= 0);
      O.forEach((a, i) => { const b = O[(i + 1) % O.length]; if (R(b) !== undefined && (O.length > 1 || A.length === 1)) E.push([L(a), R(b), 0, -1, 0]); if (A.length < 3 || R(a) === undefined) return; const p = N[L(a)], q = N[R(a)], n = { x: a.px, z: a.pz }, c = C.crossings, X = [p[0], p[1], q[0], q[1], lit ? 1 : 0, lit ? nodeKey(n.x, n.z) : -1, lit ? 1 - a.phase : -1]; const j = this.free.pop() ?? c.length; c[j] = X; me.cross.push(j); if (walkers) walkers.on[j] = walkers.want[j] = 0; E.push([L(a), R(a), 1, j, 0]); }); }
    walkers?.sow(k, N, E);
  }
  signs(k) { const me = this.tiles.get(k); return [me.lit, me.cross.map((j) => this.C.crossings[j])]; }
  mow(k) {
    const me = this.tiles.get(k), { roads } = this; if (!me) return; this.tiles.delete(k); this.walkers?.mow(k); for (const t of me.turns) { roads.part(t); const i = t.from.out.indexOf(t); if (i >= 0) t.from.out.splice(i, 1); } for (const o of me.tied || []) o.on = false;
    for (const [r] of me.rim) r.tied = false; for (const id of me.nodes) { this.nodes.delete(id); roads.shift.delete(id); } for (const j of me.cross) { this.C.crossings[j] = null; this.free.push(j); }
    for (const id of me.ids) { const r = this.edges.get(id); if (--r.n) continue; this.edges.delete(id); for (let i = 0; i < r.spots.length; i += 2) { const c = roads.spots.get(r.spots[i]), j = c.indexOf(r.spots[i + 1]); if (c.length > 1) { c[j] = c[c.length - 1]; c.pop(); } else roads.spots.delete(r.spots[i]); } }
  }
}
const flip = (p) => { const o = []; for (let i = p.length - 3; i >= 0; i -= 3) o.push(p[i], p[i + 1], p[i + 2]); return o; };
// cars left at the kerb and in the driveways of one square: rows of x, z, yaw, seed
export function kerbCars(C, t) {
  const out = []; for (const e of t.edges) {
    if (!e.park || e.up || e.cls > 11 || e.cls < 3) continue; const P = new Path(e.p), m = P.at(P.length / 2); if (m.x < t.X0 || m.x >= t.X0 + T || m.z < t.Z0 || m.z >= t.Z0 + T) continue; const R = rng(e.id + 1), lw = laneOf(e), far = Math.hypot(m.x, m.z), full = far < 5500 ? .74 : far < 11000 ? .42 : .22;
    for (const [bit, side] of [[1, -1], [2, 1]]) { if (!(e.park & bit)) continue; const w = side < 0 ? e.wl : e.wr, used = e.B ? (side < 0 ? e.F : e.B) * lw : e.F * lw / 2; if (w - used < (e.cls > 9 ? .9 : 1.9)) continue; for (let s = 15; s < P.length - 15; s += 6.2) { if (R() > full) continue; const q = P.at(s, side * (w - 1.05)); if (C.roadDist(q.x, q.z) < .6 || C.roadDist(q.x, q.z) > 1.6) continue; if (C.lift && [-2.4, -.8, .8, 2.4].some((o) => { const k = P.at(s + o, side * (w + .5)); return C.lift(k.x, k.z) < .09; })) continue;      // nobody parks across a drive
      const f = e.B && side > 0 ? -1 : 1; out.push(q.x, q.z, Math.atan2(q.dx * f, q.dz * f), R()); } }
  } for (const v of t.cars) out.push(v); return out;
}
