import * as N from '../vendor/recast/recast.js';
import { key } from './sim.js';
// People near the player find their own way (Recast Navigation). Recast lays a floor plan in squares of 16 m: footpaths, squares, parks and crossings, less walls, fences, posts and what is broken.
// Detour then walks everybody over it: round lamp posts, bins, each other, cars that stand on the footpath and wrecks. Where they are going is still the footpath network's business (sim.js).
// The plan is flat, because heights come from the map. Further away, or where a way leads through a wall (an arcade that the map draws as a line), people walk along the line as before.
const S = 16, CS = .25, RIM = 4, REACH = 3, NEAR = 38, LEAVE = 46, CARS = 24, R = .27;
export const loadCrowd = (bytes) => N.init(() => N.wasm(bytes ? { wasmBinary: bytes } : {}));

export class Crowd {
  constructor(world, walkers, max = 56) {
    this.w = world; this.walkers = walkers; this.max = max; walkers.crowd = this; this.ctx = new N.RecastBuildContext(false); this.of = new Map(); this.at = [1e9, 0]; this.cars = []; this.parked = []; this.were = []; this.look = 0; this.turn = 0; this.built = 0;
  }
  // numbers near zero are exact: the plan is measured from a corner close by, and begun anew when the player is far from it
  base(x, z) {
    if (Math.hypot(x - this.at[0], z - this.at[1]) < 1500) return; for (const p of [...this.of.keys()]) this.free(p); this.crowd?.destroy(); this.mesh?.destroy(); this.at = [Math.round(x / S) * S, Math.round(z / S) * S]; this.tiles = new Map(); this.cars = [];
    this.mesh = new N.NavMesh(); this.mesh.initTiled(N.NavMeshParams.create({ orig: { x: 0, y: 0, z: 0 }, tileWidth: S, tileHeight: S, maxTiles: 128, maxPolys: 1024 })); this.crowd = new N.Crowd(this.mesh, { maxAgents: this.max + CARS, maxAgentRadius: 1.2 }); this.crowd.navMeshQuery.defaultQueryHalfExtents = { x: .9, y: 2, z: .9 };
  }
  // the ways people take that cross or run on a road, near a square
  ways(x0, z0) {
    const { n, adj, spots } = this.walkers, out = new Map(); for (const k of new Set([[-20, -20], [S + 20, -20], [-20, S + 20], [S + 20, S + 20]].map(([a, b]) => key(x0 + a, z0 + b)))) for (const [i, w] of spots.get(k) || []) for (const a of [i, w.to]) for (const e of adj[a] || []) { const id = a < e.to ? a * 1e7 + e.to : e.to * 1e7 + a; if (out.has(id)) continue; const [ax, az] = n[a], [bx, bz] = n[e.to]; out.set(id, Math.max(ax, bx) < x0 - 3 || Math.min(ax, bx) > x0 + S + 3 || Math.max(az, bz) < z0 - 3 || Math.min(az, bz) > z0 + S + 3 ? null : [ax, az, bx - ax, bz - az, (bx - ax) ** 2 + (bz - az) ** 2 || 1, e.kind === 1 ? 4 : 1]); }
    return [...out.values()].filter(Boolean);
  }
  lay(i, j) {
    const { w } = this, [ox, oz] = this.at, x0 = i * S + ox, z0 = j * S + oz, V = [], T = [], D = .5, n = (S + 2) / D, ways = this.ways(x0, z0), quad = (...p) => { const k = V.length / 3; V.push(...p); T.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    const free = (x, z) => w.C.roadDist(x, z) < 0 || ways.some(([ax, az, ex, ez, l, r]) => { const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / l)); return (x - ax - ex * t) ** 2 + (z - az - ez * t) ** 2 < r; });
    // the floor, half a metre fine, a row at a time
    for (let b = 0; b < n; b++) { const z = -1 + b * D; let from = -1; for (let a = 0; a <= n; a++) { const ok = a < n && free(x0 - 1 + (a + .5) * D, z0 + z + D / 2); if (ok && from < 0) from = a; if (!ok && from >= 0) { const u = i * S - 1 + from * D, v = i * S - 1 + a * D, q = j * S + z; quad(u, 0, q, u, 0, q + D, v, 0, q + D, v, 0, q); from = -1; } } }
    // what stands on it, as upright sheets
    const sheet = (ax, az, bx, bz) => quad(ax - ox, -1, az - oz, ax - ox, 2, az - oz, bx - ox, 2, bz - oz, bx - ox, -1, bz - oz), seen = new Set(); for (let a = Math.floor((x0 - 1) / S); a <= Math.floor((x0 + S + 1) / S); a++) for (let b = Math.floor((z0 - 1) / S); b <= Math.floor((z0 + S + 1) / S); b++) {
      for (const s of w.walls.get(a * 8192 + b) || []) if (!seen.has(s)) { seen.add(s); for (const c of s.cut || [s]) sheet(c[0], c[1], c[2], c[3]); }
      for (const p of w.posts.get(a * 8192 + b) || []) if (p[2] > 0) { const r = Math.max(.1, p[2]); sheet(p[0] - r, p[1], p[0] + r, p[1]); sheet(p[0], p[1] - r, p[0], p[1] + r); } }
    for (const [x, z, r] of this.parked) if (x > x0 - 2 && x < x0 + S + 2 && z > z0 - 2 && z < z0 + S + 2) { sheet(x - r, z, x + r, z); sheet(x, z - r, x, z + r); sheet(x - r * .7, z - r * .7, x + r * .7, z + r * .7); sheet(x - r * .7, z + r * .7, x + r * .7, z - r * .7); }
    const k = `${i},${j}`, old = this.tiles.get(k); if (old) this.mesh.removeTile(old); this.tiles.set(k, 0); this.built++; if (!T.length) return;
    const data = this.shape(V, T, i, j); if (!data) return; const a = this.mesh.addTile(data, 1, 0); if (N.statusFailed(a.status)) data.destroy(); else this.tiles.set(k, a.tileRef);
  }
  // Recast's own steps: sheets into cells, cells into a floor as far from every edge as a body is wide, the floor into polygons
  shape(V, T, i, j) {
    const { ctx } = this, n = S / CS + RIM * 2, tris = T.length / 3, lo = [i * S - RIM * CS, -1, j * S - RIM * CS], hi = [lo[0] + n * CS, 2, lo[2] + n * CS], v = new N.VerticesArray(), t = new N.TrianglesArray(), a = new N.TriangleAreasArray(), H = N.allocHeightfield(), F = N.allocCompactHeightfield(), L = N.allocContourSet(), P = N.allocPolyMesh(), CH = .2, TALL = 8, STEP = 1, q = new N.NavMeshCreateParams();
    v.copy(V); t.copy(T); a.resize(tris); N.createHeightfield(ctx, H, n, n, lo, hi, CS, CH); N.markWalkableTriangles(ctx, 45, v, V.length / 3, t, tris, a); N.rasterizeTriangles(ctx, v, V.length / 3, t, a, tris, H, STEP); N.filterLedgeSpans(ctx, TALL, STEP, H); N.filterWalkableLowHeightSpans(ctx, TALL, H);
    N.buildCompactHeightfield(ctx, TALL, STEP, H, F); N.erodeWalkableArea(ctx, 1, F); N.buildDistanceField(ctx, F); N.buildRegions(ctx, F, RIM, 12, 60); N.buildContours(ctx, F, 1.1, 40, L, 1); N.buildPolyMesh(ctx, L, 6, P); let out = null, m = P.npolys();
    if (m) { for (let k = 0; k < m; k++) { P.setAreas(k, 0); P.setFlags(k, 1); } q.setPolyMeshCreateParams(P); q.setWalkableHeight(TALL * CH); q.setWalkableRadius(CS); q.setWalkableClimb(STEP * CH); q.setCellSize(CS); q.setCellHeight(CH); q.setBuildBvTree(true); q.setTileX(i); q.setTileY(j); const r = N.createNavMeshData(q); if (r.success) out = r.navMeshData; }
    for (const o of [v, t, a, q]) o.destroy(); N.freeHeightfield(H); N.freeCompactHeightfield(F); N.freeContourSet(L); N.freePolyMesh(P); return out;
  }
  // something there broke, fell or was put back
  changed(x, z, r = 2) { if (this.tiles) for (const a of [-r, r]) for (const b of [-r, r]) { const k = `${Math.floor((x + a - this.at[0]) / S)},${Math.floor((z + b - this.at[1]) / S)}`; if (this.tiles.has(k)) (this.stale ||= new Set()).add(k); } }
  plan(px, pz) {
    const ci = Math.floor((px - this.at[0]) / S), cj = Math.floor((pz - this.at[1]) / S); for (const k of this.stale || []) { this.stale.delete(k); this.lay(...k.split(',').map(Number)); return; }
    for (let r = 0; r <= REACH; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (Math.max(Math.abs(a), Math.abs(b)) === r && !this.tiles.has(`${ci + a},${cj + b}`)) { this.lay(ci + a, cj + b); return; }
    for (const [k, ref] of this.tiles) { const [a, b] = k.split(',').map(Number); if (Math.max(Math.abs(a - ci), Math.abs(b - cj)) > REACH + 2) { if (ref) this.mesh.removeTile(ref); this.tiles.delete(k); } }
  }
  free(p) { const a = this.of.get(p); if (a) { this.crowd.removeAgent(a); this.of.delete(p); } }
  // does this one walk by itself (true) or along the line? d: metres to the player
  takes(p, d, dt) {
    let a = this.of.get(p); if (p.solo > 0) p.solo -= dt; if (p.rag || p.gone || p.flee > 0 || p.solo > 0 || d > (a ? LEAVE : NEAR)) { if (a) this.free(p); return false; } if (a) return true; if (!this.crowd || this.of.size >= this.max) return false;
    const x = p.x - this.at[0], z = p.z - this.at[1], q = this.crowd.navMeshQuery.findNearestPoly({ x, y: 0, z }); if (!q.nearestRef || Math.hypot(q.nearestPoint.x - x, q.nearestPoint.z - z) > .5) { p.solo = .5 + p.tone; return false; }
    a = this.crowd.addAgent({ x, y: 0, z }, { radius: R, height: 1.8, maxAcceleration: 5, maxSpeed: p.pace, collisionQueryRange: 4, pathOptimizationRange: 8, separationWeight: .6, updateFlags: 1 | 2 | 4 | 8, obstacleAvoidanceType: 1 }); if (a.agentIndex < 0) return false; this.of.set(p, a); p.to = null; p.held = 0; a.raw.set_vel(0, p.vx || 0); a.raw.set_vel(2, p.vz || 0); return true;
  }
  // where to, and how fast. Whoever gets nowhere is let go for a while
  lead(p, x, z, pace, dt) {
    const a = this.of.get(p); if (pace <= 0) { if (p.to) { a.resetMoveTarget(); p.to = null; } p.held = 0; return; } if (a.maxSpeed !== pace) a.maxSpeed = pace;
    if (!p.to || Math.hypot(p.to[0] - x, p.to[1] - z) > 1.2) { p.to = [x, z]; const q = { x: x - this.at[0], y: 0, z: z - this.at[1] }; if (!a.requestMoveTarget(q)) { this.free(p); p.solo = 4; return; } }
    p.held = p.v < .2 ? (p.held || 0) + dt : 0; if (p.held > 1.6) { this.free(p); p.solo = 5; }
  }
  moved(p) { this.of.get(p)?.teleport({ x: p.x - this.at[0], y: 0, z: p.z - this.at[1] }); }
  // a car that has stood on the footpath for half a second is part of the plan until it leaves: people choose the side with room
  stand(obs) {
    const at = (l, o) => l.find((q) => Math.hypot(q[0] - o[0], q[1] - o[1]) < .25), now = obs.filter((o) => this.w.C.roadDist(o.x, o.z) < o.r).map((o) => [o.x, o.z, o.r]); for (const o of [...this.parked]) if (!at(now, o)) { this.parked.splice(this.parked.indexOf(o), 1); this.changed(o[0], o[1]); }
    for (const o of now) if (at(this.were, o) && !at(this.parked, o)) { this.parked.push(o); this.changed(o[0], o[1]); } this.were = now;
  }
  // obs: round things nobody walks through, [{ x, z, r, vx, vz }]
  step(dt, px, pz, obs = [], speed = 0) {
    this.base(px, pz); if (speed < 24 && (this.turn++ & 1 || this.tiles.size < 9)) this.plan(px, pz); const { cars, crowd } = this; for (const p of this.of.keys()) if (p.gone || !this.walkers.list.includes(p)) this.free(p);
    if ((this.look -= dt) < 0) { this.look = .5; this.stand(obs); }
    let n = 0; for (const o of obs) { if (n >= CARS) break; if (Math.hypot(o.x - px, o.z - pz) > NEAR) continue; const a = cars[n] ||= crowd.addAgent({ x: 0, y: 900, z: 0 }, { radius: .9, height: 2, maxSpeed: 0, maxAcceleration: 0, updateFlags: 0 }); n++; a.raw.set_npos(0, o.x - this.at[0]); a.raw.set_npos(1, 0); a.raw.set_npos(2, o.z - this.at[1]); a.raw.set_vel(0, o.vx || 0); a.raw.set_vel(2, o.vz || 0); if (a.radius !== o.r) a.radius = o.r; } while (cars.length > n) crowd.removeAgent(cars.pop());
    if (!this.of.size) return; crowd.update(Math.min(dt, .05)); for (const [p, a] of this.of) { const r = a.raw; p.x = r.get_npos(0) + this.at[0]; p.z = r.get_npos(2) + this.at[1]; p.vx = r.get_vel(0); p.vz = r.get_vel(2); }
  }
}
