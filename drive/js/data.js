import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { readFronts } from './frontage.js';
import { rng } from './plants.js';
// Loads assets/city.bin. Metres: x east, z south, y up. Format notes: tools/city.py
const TYPES = { i2: Int16Array, u1: Uint8Array, u2: Uint16Array, i4: Int32Array };

export async function fetchBytes(url, onBytes) {
  let r = await fetch(url), k = 1;
  if (!r.ok && /\.(bin|glb)$/.test(url)) { r = await fetch(url + '.txt'); k = .75; }     // base64 copy, see tools/page.mjs
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  if (!r.body) { const b = await r.arrayBuffer(); onBytes?.(b.byteLength); return b; }
  const parts = []; let n = 0;
  for (const rd = r.body.getReader(); ;) {
    const { done, value } = await rd.read(); if (done) break;
    parts.push(value); n += value.length; onBytes?.(value.length * k);
  }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  if (k < 1) { const t = atob(new TextDecoder().decode(out)), b = new Uint8Array(t.length); for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i); return b.buffer; }
  return out.buffer;
}

// zlib of [u32 json length][json][arrays]; codecs are described in tools/pack.mjs
export async function loadCity(load = fetchBytes) {
  const z = await load('assets/city.bin');
  const bin = await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  await MeshoptDecoder.ready;
  const n = new Uint32Array(bin, 0, 1)[0], C = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 4, n)));
  footways(C.decks); return makeCity(C, bin.slice(4 + n));
}

// a footpath that lies on the edge of a road bridge is a raised one, a kerb above the lanes all along; at the same height the two would show through each other
export function footways(decks) {
  const roads = decks.filter((d) => !d.k).map((d) => { let a = 1e9, b = 1e9, c = -1e9, e = -1e9; for (let i = 0; i < d.p.length; i += 3) { a = Math.min(a, d.p[i]); c = Math.max(c, d.p[i]); b = Math.min(b, d.p[i + 1]); e = Math.max(e, d.p[i + 1]); } const m = Math.max(...d.w) + 2; return { p: d.p, w: d.w, box: [a - m, b - m, c + m, e + m] }; });
  for (const d of decks) if (d.k > 2) for (let i = 0, q = d.p, rim = Math.max(...d.w); i < q.length; i += 3) { const x = q[i], z = q[i + 1]; let top = -1e9; for (const { p, w, box } of roads) if (x > box[0] && z > box[1] && x < box[2] && z < box[3]) for (let k = 0; k + 5 < p.length; k += 3) { const ex = p[k + 3] - p[k], ez = p[k + 4] - p[k + 1], L = Math.hypot(ex, ez) || 1, t = ((x - p[k]) * ex + (z - p[k + 1]) * ez) / L / L, o = ((z - p[k + 1]) * ex - (x - p[k]) * ez) / L; if (t < -.02 || t > 1.02 || o > w[1] + rim || o < -w[0] - rim) continue; const y = p[k + 2] + (p[k + 5] - p[k + 2]) * t; if (Math.abs(y - q[i + 2]) < .8) top = Math.max(top, y); } if (top > -1e9) q[i + 2] = top + .16; }
}

const zig = (v) => v >>> 1 ^ -(v & 1);
const DECODE = {
  terrain(b, w) { const n = b.length / 2, q = new Int32Array(n), o = new Int16Array(n); for (let i = 0; i < n; i++) { const x = i % w; q[i] = zig(b[i] | b[i + n] << 8) + (x ? q[i - 1] : 0) + (i >= w ? q[i - w] : 0) - (x && i >= w ? q[i - w - 1] : 0); o[i] = q[i] * 4; } return o; },
  vertices(b, n) { const o = new Uint16Array(n * 2); MeshoptDecoder.decodeVertexBuffer(new Uint8Array(o.buffer), n, 4, b); return o; },
  indices(b, n) { const o = new Uint32Array(n); MeshoptDecoder.decodeIndexBuffer(new Uint8Array(o.buffer), n, 4, b); return o; },
  outline(b) { const n = b.length / 3, o = new Int32Array(n); for (let i = 0; i < n; i++) o[i] = zig(b[i] | b[i + n] << 8 | b[i + n * 2] << 16); for (let i = 0; i < n;) { const m = o[i]; for (let j = 1; j < m; j++) for (let k = 2; k < 4; k++) o[i + j * 2 + k] += o[i + j * 2 + k - 2]; i += 2 + m * 2; } return o; },
};

// The maps below used to be 12 MB of data; they are quicker to work out than to download.
//   top: height of the roof or ground (dm)   roadDist: distance to the kerb, or to the shore on water   green: 255 on grass
// What a wheel meets: grip, how much of it rain takes, drag in newtons, bumps in metres, how it sounds (Hz against the road, loudness). In the order of the map's layers, and bare earth
const PAVING = { name: 'Footpath', mu: 1.04, wet: .3, drag: 230, bump: .003, hiss: [70, 1.15] };
export const GROUND = [
  { name: 'Road', mu: 1.22, wet: .28, drag: 190, bump: 0, hiss: [0, 1] }, PAVING,
  { name: 'Brick paving', mu: 1, wet: .34, drag: 270, bump: .006, hiss: [160, 1.4] },
  { name: 'Grass', mu: .62, wet: .4, drag: 900, bump: 0, hiss: [300, 1], soft: true },
  { name: 'Path', mu: .92, wet: .3, drag: 330, bump: .004, hiss: [240, 1.2] }, PAVING,
  { name: 'Railway track', mu: .66, wet: .25, drag: 2400, bump: .05, hiss: [700, 2.1] },
  { name: 'Timber wharf', mu: .86, wet: .5, drag: 260, bump: .008, hiss: [-60, 1.7] },
  { name: 'Bare earth', mu: .58, wet: .42, drag: 1150, bump: .015, hiss: [420, 1.3], soft: true }];
const cellOf = (C, x, z) => { const i = Math.floor((x - C.play[0]) / C.map[2]), j = Math.floor((z - C.play[1]) / C.map[2]); return i < 0 || j < 0 || i >= C.map[0] || j >= C.map[1] ? -1 : j * C.map[0] + i; };
const layer = (C, x, z) => { const c = cellOf(C, x, z); return c < 0 && C.region ? C.region.kind(x, z) : C.bare?.[c] === 2 ? 8 : C.bare?.[c] === 3 ? 4 : C.A.green[c] ? 3 : C.A.kind?.[c] ?? 1; };
export const surface = (C, x, z) => C.roadDist(x, z) > -.3 ? 0 : layer(C, x, z);
export const turf = (C, x, z) => { const c = cellOf(C, x, z); if (c < 0) return !!C.region && [3, 8].includes(C.region.kind(x, z)); return C.A.green[c] > 0 || C.bare?.[c] === 2; };      // grass or bare earth
// the height a foot or a wheel stands at: up the kerb, over half a metre as a tyre rolls onto it
export const stand = (C, x, z) => { const k = C.roadDist(x, z); return C.ground(x, z) + (C.lift?.(x, z) ?? .15) * Math.min(1, Math.max(0, .3 - k * 2.5)); };
export const soft = (C, x, z) => C.roadDist(x, z) < -1.2 && turf(C, x, z);
function buildMaps(C) {
  const { bb, bp, kerbs, quay, gv, gi, gt } = C.A, [X0, Z0] = C.play, [w, h, cell] = C.map, n = w * h, X = [];
  const fill = (rings, f) => {                                       // even-odd scanline fill at cell centres
    let lo = h, hi = -1; const row = (z) => (z - Z0) / cell - .5;
    for (const q of rings) for (let i = 0, k = q.length - 1; i < q.length; k = i++) {
      let [ax, az] = q[k], [bx, bz] = q[i]; if (az > bz) [ax, az, bx, bz] = [bx, bz, ax, az];
      const j0 = Math.max(0, Math.ceil(row(az))), j1 = Math.min(h - 1, Math.ceil(row(bz)) - 1), m = (bx - ax) / (bz - az) * cell; if (j0 > j1) continue; if (j0 < lo) lo = j0; if (j1 > hi) hi = j1;
      for (let j = j0, x = ax + m * (j0 - row(az)); j <= j1; j++, x += m) (X[j] ||= []).push(x);
    }
    for (let j = lo; j <= hi; j++) { const r = X[j]; if (!r?.length) continue; r.sort((a, b) => a - b); for (let k = 0; k + 1 < r.length; k += 2) for (let i = Math.max(0, Math.ceil((r[k] - X0) / cell - .5)), m = Math.min(w - 1, (r[k + 1] - X0) / cell - .5); i <= m; i++) f(j * w + i); r.length = 0; }
  };
  const top = new Uint16Array(n); for (let j = 0, i = 0; j < h; j++) for (let x = 0; x < w; x++, i++) top[i] = Math.max(0, C.ground(X0 + (x + .5) * cell, Z0 + (j + .5) * cell) * 10);
  C.outlines = []; for (let i = 0; i < bb.length; i += 11) { const rs = []; for (let r = 0, o = bb[i]; r < bb[i + 1]; r++) { const m = bp[o * 2], q = []; for (let k = 1; k <= m; k++) q.push([bp[(o + k) * 2] / 12 - 300 + X0, bp[(o + k) * 2 + 1] / 12 - 300 + Z0]); rs.push(q); o += m + 1; } C.outlines.push(rs); const t = bb[i + 4]; if (bb[i + 5] !== 9) fill(rs, (c) => { if (top[c] < t) top[c] = t; }); }
  const [tx, tz] = C.marks.tower, ti = (tx - X0) / cell | 0, tj = (tz - Z0) / cell | 0; for (let j = -6; j < 7; j++) for (let i = -6; i < 7; i++) { const c = (tj + j) * w + ti + i; top[c] = Math.max(top[c], Math.abs(i) < 3 && Math.abs(j) < 3 ? 2500 : 600); }
  // exact distance to the nearest kerb within 8 m, positive on the road
  const near = new Float32Array(n).fill(8), road = new Uint8Array(n), land = new Uint8Array(n), shore = new Float32Array(n).fill(16);
  const spread = (rings, d, R) => { for (const q of rings) for (let k = 0; k + 1 < q.length; k++) { const [ax, az] = q[k], [bx, bz] = q[k + 1], ex = bx - ax, ez = bz - az, l = ex * ex + ez * ez || 1; for (let j = Math.max(0, (Math.min(az, bz) - R - Z0) / cell | 0), je = Math.min(h - 1, (Math.max(az, bz) + R - Z0) / cell); j <= je; j++) for (let i = Math.max(0, (Math.min(ax, bx) - R - X0) / cell | 0), ie = Math.min(w - 1, (Math.max(ax, bx) + R - X0) / cell); i <= ie; i++) { const x = X0 + (i + .5) * cell - ax, z = Z0 + (j + .5) * cell - az; let t = (x * ex + z * ez) / l; t = t < 0 ? 0 : t > 1 ? 1 : t; const u = Math.hypot(x - ex * t, z - ez * t), c = j * w + i; if (u < d[c]) d[c] = u; } } };
  const K = [...C.rings('kerbs', 100)], Q = [...C.rings('quay', 100)]; fill(K, (c) => { road[c] = 1; }); fill(Q, (c) => { land[c] = 1; }); spread(K, near, 8); spread(Q, shore, 16);
  const dist = new Uint8Array(n); for (let i = 0; i < n; i++) dist[i] = Math.round(((road[i] ? Math.min(near[i], 7.9) : land[i] ? -near[i] : Math.min(shore[i], 15.8) / 2 - 8)) * 16 + 128);
  const g = new Uint8Array(n), kind = new Uint8Array(n).fill(1), T = C.tile, grass = C.layers.indexOf('grass'); for (let r = 0; r < gt.length; r += 7) if (gt[r] > 1 && gt[r] !== 5) { const ox = X0 + gt[r + 1] * T, oz = Z0 + gt[r + 2] * T, P = (i) => [ox + gv[gi[i] * 2] / 200, oz + gv[gi[i] * 2 + 1] / 200]; for (let i = gt[r + 5], e = i + gt[r + 6]; i < e; i += 3) fill([[P(i), P(i + 1), P(i + 2)]], (c) => { kind[c] = gt[r]; if (gt[r] === grass) g[c] = 255; }); }
  Object.assign(C.A, { top, roadDist: dist, green: g, kind }); C.land = land;
}

export const RAMP = 3.4;                                           // length of a tram platform's end ramp
// Height of a tram platform or its ramp at a place, else -1e9: people and wheels stand on it
function platformHeight(C) {
  const cells = new Map(), add = (t) => { const xs = [t[0], t[3], t[6]], zs = [t[1], t[4], t[7]]; for (let i = Math.floor(Math.min(...xs) / 8); i <= Math.floor(Math.max(...xs) / 8); i++) for (let j = Math.floor(Math.min(...zs) / 8); j <= Math.floor(Math.max(...zs) / 8); j++) { const k = i * 65536 + j; cells.get(k)?.push(t) || cells.set(k, [t]); } };
  for (const p of C.built?.plats || []) { if (p.k) continue; const V = (i) => [p.v[i * 3], p.v[i * 3 + 1], p.v[i * 3 + 2]]; for (let i = 0; i < p.i.length; i += 3) add([...V(p.i[i]), ...V(p.i[i + 1]), ...V(p.i[i + 2])]);
    for (const [x, z, dx, dz, w, y] of p.m) { const q = (f, r, h) => [x + dx * f - dz * r, z + dz * f + dx * r, h], g = C.ground(x + dx * RAMP, z + dz * RAMP) + .02, a = q(0, -w / 2, y), b = q(0, w / 2, y), c = q(RAMP, w / 2, g), d = q(RAMP, -w / 2, g); add([...a, ...b, ...c]); add([...a, ...c, ...d]); } }
  return (x, z) => { let y = -1e9; for (const [ax, az, ay, bx, bz, by, cx, cz, cy] of cells.get(Math.floor(x / 8) * 65536 + Math.floor(z / 8)) || []) { const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz), u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d; if (u > -.01 && v > -.01 && u + v < 1.01) y = Math.max(y, u * ay + v * by + (1 - u - v) * cy); } return y; };
}
export function makeCity(C, bin) {
  const A = {}; for (const [k, [o, n, t, p]] of Object.entries(C.arrays)) A[k] = DECODE[t] ? DECODE[t](new Uint8Array(bin, o, n), p) : new TYPES[t](bin, o, n);
  C.A = A;
  const [X0, Z0, NX, NZ] = C.play, [WX, WZ, WNX, WNZ] = C.wide;
  const grid = (a, x0, z0, w, h, c, half, k) => (x, z) => {        // bilinear lookup, clamped
    let u = (x - x0) / c - half, v = (z - z0) / c - half;
    u = u < 0 ? 0 : u > w - 1.001 ? w - 1.001 : u; v = v < 0 ? 0 : v > h - 1.001 ? h - 1.001 : v;
    const i = u | 0, j = v | 0, o = j * w + i; u -= i; v -= j;
    return ((a[o] * (1 - u) + a[o + 1] * u) * (1 - v) + (a[o + w] * (1 - u) + a[o + w + 1] * u) * v) * k;
  };
  const near = grid(A.height, X0, Z0, ...C.hgrid, 0, .01), far = grid(A.wideHeight, WX, WZ, ...C.wgrid, 0, .01);
  C.inPlay = (x, z, m = 0) => x > X0 + m && z > Z0 + m && x < X0 + NX - m && z < Z0 + NZ - m;
  C.ground = (x, z) => C.inPlay(x, z) ? near(x, z) : far(x, z);
  C.rings = function* (name, k) { const a = A[name]; for (let i = 0; i < a.length;) { const n = a[i], p = []; for (let j = 0; j < n; j++) p.push([a[i + 2 + j * 2] / k, a[i + 3 + j * 2] / k]); i += 2 + n * 2; yield p; } };
  buildMaps(C);
  C.step = platformHeight(C); C.lift = () => .15;
  const rd = grid(A.roadDist, X0, Z0, ...C.map, .5, 1 / 16);
  C.roadDist = (x, z) => rd(x, z) - 8;                             // + inside the road, − outside (metres)
  C.topAt = grid(A.top, X0, Z0, ...C.map, .5, .1);
  readFronts(C);
  C.cover8 = (x, z) => { const i = (x - WX) / 8 | 0, j = (z - WZ) / 8 | 0; return x < WX || z < WZ || i >= C.cover[0] || j >= C.cover[1] ? 0 : A.cover[j * C.cover[0] + i]; };
  return C;
}

// small deterministic random stream
export { rng };
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
