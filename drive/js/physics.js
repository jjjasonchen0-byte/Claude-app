import initJolt from '../vendor/jolt/jolt.js';
import { solids } from './crash.js';
// Jolt Physics: everything that falls, tumbles and piles up. Broken bits of buildings (breaks.js) and street furniture (loose.js) are real rigid bodies here: they collide with
// the ground, the walls, the cars and each other, and go to sleep when they lie still. The cars themselves keep their own handling (player.js) and push through as solids cut from their real bodywork, dents and all.
// The ground and walls are laid out in squares of 16 m, only where something is falling.
const STILL = 0, MOVING = 1, S = 16, N = 32, IDLE = 12;
export const loadPhysics = () => initJolt();
// quaternion for a turn about the upright axis: z of the shape points to dx, dz
const yawOf = (dx, dz) => { const a = Math.atan2(dx, dz) / 2; return [0, Math.sin(a), 0, Math.cos(a)]; };

export class Physics {
  constructor(J, world, max = 640) {
    this.J = J; this.w = world; const s = new J.JoltSettings(), pair = new J.ObjectLayerPairFilterTable(2), bp = new J.BroadPhaseLayerInterfaceTable(2, 2), lay = [new J.BroadPhaseLayer(0), new J.BroadPhaseLayer(1)];
    pair.EnableCollision(STILL, MOVING); pair.EnableCollision(MOVING, MOVING); lay.forEach((l, i) => bp.MapObjectToBroadPhaseLayer(i, l)); s.mMaxBodies = max + 600; s.mMaxBodyPairs = 8192; s.mMaxContactConstraints = 4096;
    s.mObjectLayerPairFilter = pair; s.mBroadPhaseLayerInterface = bp; s.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 2, pair, 2);
    this.jolt = new J.JoltInterface(s); J.destroy(s); lay.forEach((l) => J.destroy(l)); this.bi = this.jolt.GetPhysicsSystem().GetBodyInterface();
    this.p = new J.RVec3(0, 0, 0); this.v = new J.Vec3(0, 0, 0); this.o = new J.Vec3(0, 0, 0); this.q = new J.Quat(0, 0, 0, 1); this.live = new Set(); this.squares = new Map(); this.shapes = new Map(); this.cars = new Map(); this.at = [0, 0]; this.t = 0;
  }
  // numbers near zero are exact, those at the edge of Sydney are not: positions are kept from a point close by, chosen anew whenever nothing is falling
  base(x, z) { if (this.live.size || Math.hypot(x - this.at[0], z - this.at[1]) < 1500) return; this.clear(); this.at = [Math.round(x / S) * S, Math.round(z / S) * S]; }
  clear() { for (const k of [...this.squares.keys()]) this.drop(k); for (const k of [...this.cars.keys()]) this.leave(k); }
  set(p, q) { this.p.Set(p[0] - this.at[0], p[1], p[2] - this.at[1]); this.q.Set(q[0], q[1], q[2], q[3]); }
  shape(settings) { const r = settings.Create(); if (r.HasError()) throw new Error('Jolt: ' + r.GetError().c_str()); const s = r.Get(); s.AddRef(); this.J.destroy(settings); return s; }
  // shapes are made once and shared by everything that looks the same
  keep(key, make) { let s = this.shapes.get(key); if (!s) this.shapes.set(key, s = make()); return s; }
  box(x, y, z) { return this.keep(`b${x},${y},${z}`, () => { this.v.Set(x / 2, y / 2, z / 2); return this.shape(new this.J.BoxShapeSettings(this.v, Math.min(.02, x / 5, y / 5, z / 5))); }); }
  hull(key, pts) { return this.keep('h' + key, () => { const s = new this.J.ConvexHullShapeSettings(); for (const p of pts) { this.v.Set(p[0], p[1], p[2]); s.mPoints.push_back(this.v); } s.mMaxConvexRadius = .02; return this.shape(s); }); }
  // a car: solids() in one piece
  hulls(list) {
    const { J } = this, s = new J.StaticCompoundShapeSettings(); this.v.Set(0, 0, 0); this.q.Set(0, 0, 0, 1); const o = new J.Vec3(0, 0, 0);
    for (const pts of list) { const h = new J.ConvexHullShapeSettings(); for (const p of pts) { this.v.Set(p[0], p[1], p[2]); h.mPoints.push_back(this.v); } h.mMaxConvexRadius = .01; const r = h.Create(); if (!r.HasError()) { const one = r.Get(); one.AddRef(); s.AddShapeShape(o, this.q, one, 0); one.Release(); } J.destroy(h); } J.destroy(o); return this.shape(s);
  }
  // boxes in one piece: [x, y, z of the middle, turn (dx, dz), width, height, depth]
  boxes(list) { const { J } = this, s = new J.StaticCompoundShapeSettings(); for (const [x, y, z, dx, dz, a, b, c] of list) { const q = yawOf(dx, dz), v = new J.Vec3(a / 2, b / 2, c / 2); this.v.Set(x, y, z); this.q.Set(q[0], q[1], q[2], q[3]); s.AddShapeShapeSettings(this.v, this.q, new J.BoxShapeSettings(v, .01), 0); J.destroy(v); } return this.shape(s); }
  body(shape, p, q, type, o = {}) {
    const { J } = this; this.set(p, q); const still = type === J.EMotionType_Static, c = new J.BodyCreationSettings(shape, this.p, this.q, type, still ? STILL : MOVING); c.mFriction = o.mu ?? .65; c.mRestitution = o.e ?? .12;
    if (o.m) { c.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia; c.mMassPropertiesOverride.mMass = o.m; c.mMotionQuality = J.EMotionQuality_LinearCast; c.mLinearDamping = .04; c.mAngularDamping = o.damp ?? .15; c.mMaxAngularVelocity = Math.min(30, 32 / (o.reach || 1)); if (o.top) c.mMaxLinearVelocity = o.top; }
    const b = this.bi.CreateBody(c); J.destroy(c); if (!b || !J.getPointer(b)) return null; this.bi.AddBody(b.GetID(), still ? J.EActivation_DontActivate : J.EActivation_Activate); return b;
  }
  kill(b) { this.bi.RemoveBody(b.GetID()); this.bi.DestroyBody(b.GetID()); }
  // something that falls. p, q: where it is and how it is turned   v, w: speed and spin   m: kilograms. The answer has .p and .q, kept up to date by step(), and .rest: 0 while it moves
  throw(shape, p, q, v, w, m, o = {}) {
    this.base(p[0], p[2]); this.ground(p[0], p[1], p[2], o.reach); const b = this.body(shape, p, q, this.J.EMotionType_Dynamic, { ...o, m }); if (!b) return null; this.v.Set(v[0], v[1], v[2]); this.o.Set(w[0], w[1], w[2]); this.bi.SetLinearAndAngularVelocity(b.GetID(), this.v, this.o); const t = { b, p: [...p], q: [...q], rest: 0, reach: o.reach, v: Math.hypot(v[0], v[1], v[2]) }; this.live.add(t); return t;
  }
  remove(t) { if (this.live.delete(t)) this.kill(t.b); }
  // the squares of ground and wall round a point
  ground(x, y, z, r = 1.5) { for (const i of new Set([Math.floor((x - r) / S), Math.floor((x + r) / S)])) for (const j of new Set([Math.floor((z - r) / S), Math.floor((z + r) / S)])) { const k = `${i},${j},${Math.round(y / 6)}`, q = this.squares.get(k); if (q) q.t = this.t; else this.squares.set(k, this.lay(i, j, y)); } }
  lay(i, j, y) {
    const { J, w } = this, x0 = i * S, z0 = j * S, d = S / (N - 1), h = new J.HeightFieldShapeSettings(), out = []; h.mSampleCount = N; h.mBlockSize = 2; this.v.Set(0, 0, 0); h.mOffset = this.v; this.v.Set(d, 1, d); h.mScale = this.v; h.mHeightSamples.resize(N * N);
    const H = new Float32Array(J.HEAPF32.buffer, J.getPointer(h.mHeightSamples.data()), N * N), f = {}; for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) H[b * N + a] = w.floor(x0 + a * d, z0 + b * d, y, f); const place = (shape, o) => { out.push(this.body(shape, [x0, 0, z0], [0, 0, 0, 1], J.EMotionType_Static, o)); shape.Release(); }; place(this.shape(h), { mu: .8 });
    // the walls that cross this square, each a box as thick as a wall behind its face; where one is broken, only what is left of it
    const list = []; for (const s of w.walls.get(i * 8192 + j) || []) for (const [ax, az, bx, bz] of s.cut || [s]) { const ex = bx - ax, ez = bz - az, l = Math.hypot(ex, ez); if (l < .05) continue; let t0 = 0, t1 = 1; for (const [p, e, lo] of [[ax, ex, x0], [az, ez, z0]]) { if (Math.abs(e) < 1e-6) { if (p < lo - .5 || p > lo + S + .5) t1 = -1; continue; } const a = (lo - .5 - p) / e, b = (lo + S + .5 - p) / e; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); } if (t1 <= t0) continue; const t = (t0 + t1) / 2, x = ax + ex * t, z = az + ez * t, g = w.C.ground(x, z), top = Math.min(s.top ?? g + 7, g + 7), k = s[4] ? 0 : .15; list.push([x - x0 - ez / l * k, (g - 1 + top) / 2, z - z0 + ex / l * k, ez / l, -ex / l, l * (t1 - t0), top - g + 1, .3]); }
    if (list.length) place(this.boxes(list)); return { i, j, t: this.t, b: out.filter(Boolean) };
  }
  drop(k) { for (const b of this.squares.get(k).b) this.kill(b); this.squares.delete(k); }
  // a wall there has changed: its squares are laid out again and what leans on them wakes up
  changed(x, z, r = 5) { for (const [k, q] of [...this.squares]) if (Math.abs((q.i + .5) * S - x) < S / 2 + r && Math.abs((q.j + .5) * S - z) < S / 2 + r) this.drop(k); for (const t of this.live) if (Math.hypot(t.p[0] - x, t.p[2] - z) < r + 2) { this.ground(...t.p, t.reach); this.bi.ActivateBody(t.b.GetID()); } }
  wake(x, z, r) { for (const t of this.live) if (t.rest && Math.hypot(t.p[0] - x, t.p[2] - z) < r) { t.rest = 0; this.bi.ActivateBody(t.b.GetID()); } }
  leave(k) { const e = this.cars.get(k); this.kill(e.b); e.own?.Release(); this.cars.delete(k); this.wake(e.p[0], e.p[2], e.r); }
  // Every car near something loose goes from where it was to where it is drawn now, within the same step, so what lies on it lies on what one sees. What had gone to sleep on it or against it wakes when it moves off, is dented or is gone
  // Returns how far the fastest of them went, in metres
  // cars: [{ of: whose, p, q: where the body hangs, top: tops() in crash.js, dents, nose, tail }]
  follow(dt, cars) {
    const { J, bi } = this, here = new Set(); let most = 0;
    for (const c of cars) {
      const r = Math.max(c.nose, -c.tail) + 3.5; let by = false; if (c.top) for (const t of this.live) if (Math.abs(t.p[0] - c.p[0]) < r && Math.abs(t.p[2] - c.p[2]) < r) { by = true; break; } if (!by) continue; here.add(c.of);
      const dents = (c.dents || []).filter((d) => d.z || d.w), sig = dents.map((d) => `${d.x.toFixed(1)},${d.y.toFixed(1)},${d.z.toFixed(2)},${d.w.toFixed(2)}`).join(), form = () => dents.length ? this.hulls(solids(c.top, dents)) : this.keep(c.top, () => this.hulls(solids(c.top))); let e = this.cars.get(c.of);
      if (!e) { const shape = form(), b = this.body(shape, c.p, c.q, J.EMotionType_Kinematic, { mu: .3 }); if (!b) { if (dents.length) shape.Release(); continue; } this.cars.set(c.of, e = { b, own: dents.length ? shape : null, top: c.top, sig, p: [...c.p], q: [...c.q], r, go: false }); this.wake(c.p[0], c.p[2], r); continue; }
      if (e.top !== c.top || e.sig !== sig) { const shape = form(); bi.SetShape(e.b.GetID(), shape, false, J.EActivation_Activate); e.own?.Release(); Object.assign(e, { own: dents.length ? shape : null, top: c.top, sig }); this.wake(c.p[0], c.p[2], r); }
      const way = Math.hypot(...c.p.map((v, i) => v - e.p[i])), turn = Math.hypot(...c.q.map((v, i) => v - e.q[i])), go = way > 2e-4 || Math.min(turn, 2 - turn) > 1e-4; if (!go && !e.go) continue; if (go && !e.go) this.wake(e.p[0], e.p[2], r);
      this.set(c.p, c.q); if (way > 4) { bi.SetPositionAndRotation(e.b.GetID(), this.p, this.q, J.EActivation_Activate); this.v.Set(0, 0, 0); bi.SetLinearAndAngularVelocity(e.b.GetID(), this.v, this.v); } else bi.MoveKinematic(e.b.GetID(), this.p, this.q, dt); if (way < 4) most = Math.max(most, way, go ? 1e-3 : 0); e.go = go; e.p = [...c.p]; e.q = [...c.q];
    }
    for (const k of [...this.cars.keys()]) if (!here.has(k)) this.leave(k); return most;
  }
  step(dt, cars) {
    if (!(dt > 0)) return; this.t += dt; if (!this.live.size) { if (this.t > 5 && this.squares.size) { this.clear(); } return; } const { J, bi } = this; const way = this.follow(dt, cars); let busy = way > 0; if (!busy) for (const t of this.live) if (t.b.IsActive()) { busy = true; break; } if (!busy) return;
    let long = 0; for (const t of this.live) if (!t.rest && t.reach > 2.5) long = 2; this.jolt.Step(dt, Math.max((dt > 1 / 50 ? 2 : 1) + long, Math.min(5, Math.ceil(way / .05))));      // the tip of a falling lamp post is fast: smaller steps, or it is through the road before it meets it; and a car that runs into something may not be inside it before it is noticed
    for (const t of this.live) { if (!t.b.IsActive()) { t.rest += dt; continue; } bi.GetPositionAndRotation(t.b.GetID(), this.p, this.q); const y = this.p.GetY(); t.p[0] = this.p.GetX() + this.at[0]; t.p[1] = y; t.p[2] = this.p.GetZ() + this.at[1]; t.q[0] = this.q.GetX(); t.q[1] = this.q.GetY(); t.q[2] = this.q.GetZ(); t.q[3] = this.q.GetW(); t.rest = 0; t.moved = true; this.ground(t.p[0], y, t.p[2], t.reach);
      // squeezed or spun through the ground: lifted back until its lowest point is on top of it
      const m = t.b.GetCenterOfMassPosition(), mx = m.GetX() + this.at[0], my = m.GetY(), mz = m.GetZ() + this.at[1], g = this.w.floor(mx, mz, my + 1, this.f ||= {}); if (my < g - .04) { t.p[1] += g + .02 - t.b.GetWorldSpaceBounds().mMin.GetY(); this.set(t.p, t.q); this.v.Set(0, 0, 0); this.bi.SetPositionAndRotation(t.b.GetID(), this.p, this.q, J.EActivation_Activate); this.bi.SetLinearAndAngularVelocity(t.b.GetID(), this.v, this.v); } }
    if (this.squares.size > 24) for (const [k, q] of this.squares) if (this.t - q.t > IDLE) { let used = false; for (const t of this.live) if (Math.abs((q.i + .5) * S - t.p[0]) < S / 2 + 2 && Math.abs((q.j + .5) * S - t.p[2]) < S / 2 + 2) { used = true; break; } if (!used) this.drop(k); }
  }
}
