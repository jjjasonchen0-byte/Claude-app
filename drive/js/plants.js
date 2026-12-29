// The trees and shrubs of Sydney: what grows where, and the shape each kind has. Plain numbers only, no three.js: tile.js uses it in a worker, trees.js draws it.
// A crown is a set of leafy puffs inside the outline of the species. Branches grow from the trunk towards them, each step to the nearest free spot (space colonisation), so no two
// boughs are alike and none ends in the air; how thick they are follows from what they carry. Twigs photographed by tools/foliage.py are then set on the thin ends.
//   h height, w crown radius, r trunk radius, fork: where the first bough leaves, bottom: where the crown starts, line: its outline from there to the top (parts of w)
//   puffs [how many, radius, flatness], twigs [near, far, length], hang: how much the twigs droop, cell: their pictures (two: how often the second), bark: its picture
export const SPEC = [
  { id: 'London plane', h: 14, w: 5.2, r: .27, fork: 3.3, bottom: 3.2, line: [.55, .92, 1, .98, .84, .5], puffs: [38, 1.5, .85], twigs: [1050, 180, 1.16], hang: .18, cell: [0, 0, 0], bark: 0 },
  { id: 'Moreton Bay fig', h: 15, w: 7.8, r: .85, fork: 2, bottom: 2.6, line: [.8, 1, .98, .86, .66, .34], puffs: [42, 2.2, .7], twigs: [1210, 250, 1.4], hang: .1, cell: [1, 1, 0], bark: 3, flare: 2.3 },
  { id: 'palm', h: 11, w: 3, r: .2, palm: 40, cell: [11, 11, 0], bark: 4 },
  { id: 'jacaranda', h: 9.5, w: 4.7, r: .22, fork: 1.9, bottom: 2.6, line: [.6, .95, 1, .92, .7, .35], puffs: [24, 1.35, .7], twigs: [860, 150, 1.04], hang: .12, cell: [9, 10, .22], bark: 7 },
  { id: 'spotted gum', h: 19, w: 4.8, r: .27, fork: 6.5, bottom: 7, line: [.4, .75, 1, .98, .8, .45], puffs: [25, 1.55, .74], twigs: [990, 200, 1.16], hang: .75, cell: [2, 3, .4], bark: 1, up: .35 },
  { id: 'ironbark', h: 16, w: 4.8, r: .29, fork: 4, bottom: 4.6, line: [.5, .85, 1, .9, .8, .45], puffs: [27, 1.5, .78], twigs: [1020, 200, 1.16], hang: .6, cell: [3, 2, .4], bark: 2, up: .2 },
  { id: 'brush box', h: 10.5, w: 4.6, r: .25, fork: 2.2, bottom: 2.3, line: [.65, .95, 1, .96, .78, .42], puffs: [36, 1.35, .85], twigs: [1030, 175, 1.09], hang: .12, cell: [4, 4, 0], bark: 7 },
  { id: 'paperbark', h: 11, w: 3.4, r: .29, fork: 2.4, bottom: 2.5, line: [.6, .95, 1, .95, .78, .4], puffs: [28, 1, 1.05], twigs: [860, 150, 0.94], hang: .3, cell: [5, 5, 0], bark: 6, up: .3 },
  { id: 'she-oak', h: 14, w: 3.4, r: .2, fork: 2, bottom: 2.2, line: [.75, 1, .92, .72, .5, .2], puffs: [34, .95, 1.25], twigs: [1030, 175, 1.04], hang: .95, cell: [7, 7, 0], bark: 2, up: .3 },
  { id: 'Norfolk Island pine', h: 24, w: 4.2, r: .34, tiers: 20, cell: [8, 8, 0], bark: 5 },
  { id: 'bottlebrush', h: 5, w: 2.5, r: .1, fork: 1.1, bottom: 1.1, line: [.7, 1, 1, .9, .7, .35], puffs: [15, .85, .85], twigs: [540, 110, 0.64], hang: .55, cell: [5, 6, .5], bark: 2 },
  { id: 'cypress', h: 10.5, w: 2.2, r: .17, fork: .7, bottom: .3, line: [.8, 1, .93, .78, .55, .15], puffs: [60, .7, 1.5], twigs: [1110, 190, 0.83], hang: -.75, cell: [15, 15, 0], bark: 7, up: .8 },
  { id: 'lilly pilly', h: 7.5, w: 3.1, r: .15, fork: 1.2, bottom: 1, line: [.7, .97, 1, .95, .76, .4], puffs: [32, 1, .95], twigs: [970, 160, 0.83], hang: .05, cell: [12, 12, 0], bark: 7 }];
// how big a thing w wide and h high that stands at x, y, z may be under and beside the bridges: 1 whole, less if a deck is in its way, 0 or below: no room. list: { p: [x, z, y, …], w: [left, right] }
export function beneath(list) {
  const G = new Map(), S = 32; for (const { p, w } of list) for (let i = 0; i + 5 < p.length; i += 3) { const r = Math.max(...w) + 8, q = [p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5], ...w]; for (let a = Math.floor((Math.min(q[0], q[3]) - r) / S); a <= (Math.max(q[0], q[3]) + r) / S; a++) for (let b = Math.floor((Math.min(q[1], q[4]) - r) / S); b <= (Math.max(q[1], q[4]) + r) / S; b++) { const k = a * 8192 + b; (G.get(k) || G.set(k, []).get(k)).push(q); } }
  return (x, y, z, w, h) => { let f = 1; for (const [ax, az, ay, bx, bz, by, l, r] of G.get(Math.floor(x / S) * 8192 + Math.floor(z / S)) || []) { const ex = bx - ax, ez = bz - az, L = Math.hypot(ex, ez) || 1, t = ((x - ax) * ex + (z - az) * ez) / L, o = ((z - az) * ex - (x - ax) * ez) / L, up = ay + (by - ay) * Math.max(0, Math.min(1, t / L)) - y; if (up > 1.2) f = Math.min(f, Math.max((up - 1) / h, Math.hypot(Math.max(0, o - r, -o - l), Math.max(0, -t, t - L)) / w)); } return f; };
}
export const SHRUB = [{ id: 'garden bush', h: 1.5, w: .85, cell: 12 }, { id: 'fern', h: .8, w: .8, cell: 13 }, { id: 'strap leaves', h: 1, w: .7, cell: 14 }, { id: 'clipped hedge', h: 1.15, w: .45, cell: 12 }];
// how much of each twig picture is used: its first and last row
const ROWS = [[.15, .91], [.07, .97], [.15, .86], [.11, .79], [.09, .96], [.13, .84], [.08, .88], [.25, .85], [.14, .86], [.14, .84], [0, .93], [.18, .82], [.14, .95], [.14, .5], [0, 1], [.13, .87]];
export const SOLID = [.995, .995];      // a spot of the leaf picture with no hole, for the wood

export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const V = (x, y, z) => [x, y, z], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mix = (a, b, t) => a + (b - a) * t;
const at = (l, t) => { const i = Math.min(l.length - 2, Math.floor(t * (l.length - 1))); return mix(l[i], l[i + 1], t * (l.length - 1) - i); };

class Mesh {
  constructor() { this.p = []; this.n = []; this.u = []; this.b = []; this.i = []; }
  get count() { return this.p.length / 3; }
  vert(p, n, u, v, b) { this.p.push(...p); this.n.push(...n); this.u.push(u, v); this.b.push(...b); return this.count - 1; }
  // a bough through points with their radii. The bark goes round it a whole number of times, so it has no seam
  tube(pts, rad, sides, bark, ao = () => 1, lobes) {
    let s = null, l = 0, prev; const turns = Math.max(1, Math.round(rad[0] * 6.28 / 1.3)); for (let k = 0; k < pts.length; k++) {
      const d = unit(sub(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)])); s = unit(s ? add(s, d, -(s[0] * d[0] + s[1] * d[1] + s[2] * d[2])) : cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])); const t = cross(d, s); if (k) l += len(sub(pts[k], pts[k - 1]));
      const o = this.count, a = ao(pts[k]); for (let i = 0; i <= sides; i++) { const q = i / sides * 6.2832, c = Math.cos(q), e = Math.sin(q), n = [s[0] * c + t[0] * e, s[1] * c + t[1] * e, s[2] * c + t[2] * e]; this.vert(add(pts[k], n, rad[k] * (lobes ? lobes(q, pts[k][1]) : 1)), n, ...SOLID, [i / sides * turns, l / 1.3, bark + 1, a]); }
      if (k) for (let i = 0; i < sides; i++) { const a = prev + i, b = o + i; this.i.push(a, a + 1, b, a + 1, b + 1, b); } prev = o; }
  }
  // a twig: a card two pieces long that bends as it hangs. o: its foot, d: along it, f: across it, puff(p): which way the crown faces there
  twig(o, d, f, size, cell, bend, puff, ao, phase, flip) {
    const [r0, r1] = ROWS[cell], cx = cell % 4, cy = cell >> 2, w = size, base = this.count, g = cross(d, f), x = add(d, [0, -1, 0], bend), d2 = unit(x); let c = o;
    for (let k = 0; k < 3; k++) { if (k) c = add(c, k === 1 ? d : d2, size / 2); for (const e of [0, 1]) { const row = e ? r1 : r0, p = add(c, f, (flip ? row - .5 : .5 - row) * w), n = unit(add(puff(p), g, .15)); this.vert(p, n, (cx + .004 + k / 2 * .992) / 4, (cy + row) / 4, [phase, k / 2, 0, ao(p)]); } }
    for (const k of [0, 2]) this.i.push(base + k, base + k + 1, base + k + 2, base + k + 1, base + k + 3, base + k + 2);
  }
}

// light that reaches a leaf: less of it the more twigs there are above and outside
function shade(cards, K) { const cell = 1.6, g = new Map(), id = (x, y, z) => ((x + 64) * 128 + y + 64) * 128 + z + 64; for (const c of cards) { const k = id(...c.map((v) => Math.floor(v / cell))); g.get(k)?.push(c) || g.set(k, [c]); }
  const raw = (p) => { let s = 0; const [a, b, c] = p.map((v) => Math.floor(v / cell)); for (let i = -1; i < 2; i++) for (let j = -1; j < 3; j++) for (let k = -1; k < 2; k++) for (const q of g.get(id(a + i, b + j, c + k)) || []) { const x = q[0] - p[0], y = q[1] - p[1], z = q[2] - p[2], d = Math.hypot(x, y, z); if (d > .15 && d < 3) s += Math.max(0, y / d + .35) / (1 + d * d * .6); } return s; };
  const l = cards.map(raw).sort((a, b) => a - b), lo = l[l.length * .12 | 0] || 0, hi = l[l.length * .95 | 0] || 1; return (p) => 1 - .72 * Math.min(1, Math.max(0, (raw(p) - lo) / (hi - lo || 1))) ** .8; }

function boughs(K, R, pts) {      // nodes [x, y, z, parent]
  const D = K.h > 8 ? .55 : .36, N = []; let p = V(0, 0, 0), last = -1; const lean = [(R() - .5) * .16, 1, (R() - .5) * .16]; for (let y = 0; y < K.fork; y += D) { N.push([...p, last]); last = N.length - 1; p = add(p, unit([lean[0] + (R() - .5) * .12, 1, lean[2] + (R() - .5) * .12]), D); } N.push([...p, last]);
  const best = pts.map(() => [0, 1e9]), seek = (from) => { for (let i = 0; i < pts.length; i++) if (best[i]) for (let k = from; k < N.length; k++) { const q = N[k], e = Math.hypot(pts[i][0] - q[0], (pts[i][1] - q[1]) * (k < last ? 3 : 1), pts[i][2] - q[2]); if (e < best[i][1]) best[i] = [k, e]; } for (let i = 0; i < pts.length; i++) if (best[i] && best[i][1] < D * 1.25) best[i] = null; };
  seek(0); const made = new Set(); for (let it = 0; it < 70; it++) {
    const pull = new Map(); for (let i = 0; i < pts.length; i++) if (best[i]) { const [k] = best[i], d = unit(sub(pts[i], N[k])), s = pull.get(k); if (s) { s[0] += d[0]; s[1] += d[1]; s[2] += d[2]; } else pull.set(k, d.slice()); } if (!pull.size) break;
    const from = N.length; for (const [k, s] of pull) { const back = N[k][3] >= 0 ? unit(sub(N[k], N[N[k][3]])) : [0, 1, 0], d = unit(add(add(unit(s), back, .45), [R() - .5, (K.up || 0) + R() - .5, R() - .5], .3)), q = add(N[k], d, D), key = q.map((v) => Math.round(v * 5)).join(); if (made.has(key)) continue; made.add(key); N.push([...q, k]); } if (N.length === from) break; seek(from);
  } return N;
}

// the wood of a plant and the puffs of leaves it carries; the near and the far mesh of a species share them
const bones = new Map(); function skeleton(K, seed) {
  if (bones.has(K)) return bones.get(K); const R = rng(seed), [n, pr, flat] = K.puffs, H = K.h - K.bottom, puffs = [], room = (t) => K.w * at(K.line, t);
  // the puffs: well apart, near the outside of the outline
  for (let tries = 0, gap = pr * 1.15; puffs.length < n && tries < 4000; tries++) { if (tries % 300 === 299) gap *= .85; const t = R(), q = R() * 6.283, r = Math.max(0, room(t) - pr * .75) * Math.sqrt(.12 + R() * .88), p = [Math.cos(q) * r, K.bottom + pr * flat * .7 + t * (H - pr * flat * 1.5), Math.sin(q) * r]; if (puffs.every((o) => Math.hypot(o[0] - p[0], (o[1] - p[1]) / flat, o[2] - p[2]) > gap)) puffs.push(p); }
  const goal = []; puffs.forEach((c) => { for (let i = 0; i < 15; i++) { const d = unit([R() - .5, R() - .5, R() - .5]), r = pr * .85 * Math.cbrt(R()); goal.push([c[0] + d[0] * r, c[1] + d[1] * r * flat, c[2] + d[2] * r]); } });
  const N = boughs(K, R, goal), kids = N.map(() => []), rad = new Float64Array(N.length); for (let i = 1; i < N.length; i++) if (N[i][3] >= 0) kids[N[i][3]].push(i); for (let i = N.length - 1; i >= 0; i--) rad[i] = kids[i].length ? kids[i].reduce((s, k) => s + rad[k], 0) : 1;
  // boughs bend, they have no elbows: every point moves towards the middle of the one before and the thickest one after
  for (let t = 0; t < 4; t++) for (let i = 1; i < N.length; i++) if (kids[i].length) { const a = N[N[i][3]], b = N[kids[i].reduce((m, k) => rad[k] > rad[m] ? k : m)]; for (const c of [0, 1, 2]) N[i][c] = N[i][c] * .5 + (a[c] + b[c]) * .25; }
  const pow = Math.log(K.r / .014) / Math.log(rad[0]); for (let i = 0; i < N.length; i++) rad[i] = .014 * rad[i] ** pow;
  const o = { N, kids, rad, puffs }; bones.set(K, o); return o;
}

// One plant as a mesh: { p, n, u, b, i }. b: for wood its place on the bark, the bark's number + 1 and the light there; for leaves a phase for the wind, how far out on the twig, 0, light
export function grow(K, far, seed = 7) {
  const R = rng(seed), M = new Mesh(), side = (d) => { const r = unit([R() - .5, R() * .5 - .25, R() - .5]); return unit(cross(d, r)); };
  if (K.palm) {      // a ringed trunk, thicker at the foot, and one crown of fronds: young ones up, old ones down
    const top = V(.35, K.h, .1), n = far ? 4 : 9, pts = Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return V(top[0] * t * t, K.h * t, top[2] * t * t); }), m = far ? 22 : K.palm; M.tube(pts, pts.map((_, i) => K.r * (1.35 - .5 * Math.min(1, i / n * 5) - .12 * i / n)), far ? 5 : 10, K.bark);
    for (let i = 0; i < m; i++) { const q = i * 2.39996, t = (i + .5) / m, e0 = 1.25 - t * 1.75, L = K.w * (.92 + R() * .16) * (far ? 1.05 : 1), H = [Math.cos(q), Math.sin(q)], f = [-H[1], 0, H[0]], S = far ? 3 : 6, w = L * .155, dry = t > .93; let c = add(top, [0, .12 - t * .3, 0]), e = e0, o = 0; const [r0, r1] = ROWS[K.cell[0]];
      for (let k = 0; k <= S; k++) { const v = k / S, d = [H[0] * Math.cos(e), Math.sin(e), H[1] * Math.cos(e)], up = cross(f, d).map((x) => -x), b = M.count, g = Math.sin(Math.min(1, v * 1.6 + .12) * 1.57); for (const s of [-1, 0, 1]) { const p = add(add(c, f, s * w * 1.45), up, -Math.abs(s) * w * (.55 + .6 * v)); M.vert(p, unit(add(add(up[1] < 0 ? up.map((x) => -x) : up, f, s * .5), [0, .5, 0])), (3 + .004 + v * .99) / 4, (2 + (s < 0 ? r0 : s ? r1 : .5)) / 4, [i, v, 0, (dry ? .35 : 1) * mix(.4, 1, v) * mix(1, .62, t)]); } if (k) for (const s of [0, 1]) M.i.push(o + s, o + s + 1, b + s, o + s + 1, b + s + 1, b + s); o = b; c = add(c, d, L * 1.12 / S); e -= (1.9 - .2 * t) / S * (.5 + v); } }
    return M;
  }
  if (K.tiers) {      // Norfolk Island pine: whorls of five to seven level boughs, each a flat spray, shorter towards the tip
    const m = far ? 13 : K.tiers, n = far ? 4 : 10; M.tube(Array.from({ length: n + 1 }, (_, i) => V(0, K.h * i / n * .985, 0)), Array.from({ length: n + 1 }, (_, i) => K.r * (1 - i / n * .93)), far ? 5 : 9, K.bark, () => .7);
    for (let i = 0; i < m; i++) { const t = i / (m - 1), y = K.h * (.1 + .89 * t ** .92), L = K.w * (1 - t) ** .8 * Math.min(1, .72 + t * 3) + .35, c = far ? 5 : 5 + (i % 2), q0 = i * 1.1 + R(); for (let j = 0; j < c; j++) { const q = q0 + j / c * 6.283 + (R() - .5) * .3, l = L * (.86 + R() * .24), H = [Math.cos(q), 0, Math.sin(q)], f = [-H[2], 0, H[0]], tilt = .1 + t * .5 + (R() - .5) * .16, S = far ? 1 : 3, w = Math.min(1.25, .4 + l * .24) * (far ? 1.5 : 1); let o = 0; const [r0, r1] = ROWS[8];
      if (!far && l > 1.2) M.tube([V(0, y - .1, 0), add([0, y - .1, 0], [H[0], tilt, H[2]], l * .55)], [.05 * (1.2 - t), .012], 3, K.bark, () => .55);
      for (let k = 0; k <= S; k++) { const v = k / S, p = [H[0] * l * v, y + l * (tilt * v - .12 * v * v), H[2] * l * v], b = M.count; for (const s of [-1, 0, 1]) M.vert(add(add(p, f, s * w * (.55 + .45 * Math.sin(v * 2.6))), [0, 1, 0], Math.abs(s) * w * .3), unit([H[0] * .55 + f[0] * s * .3, .75, H[2] * .55 + f[2] * s * .3]), (.004 + v * .99) / 4, (2 + (s < 0 ? r0 : s ? r1 : .5)) / 4, [i + j, v, 0, mix(.32, 1, v) * mix(.75, 1, t)]); if (k) for (const s of [0, 1]) M.i.push(o + s, o + s + 1, b + s, o + s + 1, b + s + 1, b + s); o = b; } } }
    return M;
  }
  const [, pr, flat] = K.puffs, H = K.h - K.bottom, { N, kids, rad, puffs } = skeleton(K, seed);
  const near = (p) => { let b = puffs[0], d = 1e9; for (const c of puffs) { const e = Math.hypot(c[0] - p[0], (c[1] - p[1]) / flat, c[2] - p[2]); if (e < d) { d = e; b = c; } } return b; }, mid = [0, K.bottom + H * .42, 0], puff = (p) => unit(add(add(unit(sub(p, near(p))), unit(sub(p, mid)), .9), [0, .35, 0]));
  // twigs sit on thin wood, out from the middle of their puff, more of them towards the outside; one in six on the boughs further in, which would be bare
  const [n0, n1, size] = K.twigs, want = far ? n1 * 1.8 : n0, L = size * (far ? 1.42 : 1), thin = [], inner = []; for (let i = 1; i < N.length; i++) if (rad[i] < Math.max(.03, K.r * .13)) thin.push(i); else if (rad[i] < Math.max(.05, K.r * .3)) inner.push(i); const spots = []; for (let i = 0; i < want; i++) { const on = i % 6 || !inner.length ? thin : inner, k = on[Math.floor((i + R()) / want * on.length)], p = N[k].slice(0, 3), c = near(p), out = unit(add(sub(p, c), [R() - .5, R() - .5, R() - .5], .7)), way = unit(sub(p, N[N[k][3]])), any = unit([R() - .5, R() - .5, R() - .5]); spots.push([add(p, any, pr * (on === thin ? .42 : .5) * Math.cbrt(R()) * (far ? .8 : 1)), unit(add(add(add(add(out, any, .75), way, .4), unit(sub(p, mid)), .35), [0, -1, 0], K.hang * (.6 + R() * .8)))]); }
  const lit = shade(spots.map(([p, d]) => add(p, d, L * .45)), K);
  spots.forEach(([p, d], i) => M.twig(add(p, d, -L * .22), d, side(d), L * (.8 + R() * .4), K.cell[R() < K.cell[2] ? 1 : 0], .12 + Math.max(0, K.hang) * .35, puff, lit, i, R() < .5));
  // the wood: every node hands its thickest child on, the others start boughs of their own
  const wood = (i, from) => { const forks = new Set(), pts = from >= 0 ? [N[from].slice(0, 3)] : [], rr = from >= 0 ? [Math.min(rad[i] * 1.15, rad[from] * .93)] : []; let k = i, own = rad[i]; const rest = []; for (;;) { pts.push(N[k].slice(0, 3)); rr.push(rad[k]); const c = kids[k]; if (c.length > 1) forks.add(pts[pts.length - 1]); if (!c.length) break; let b = c[0]; for (const j of c) if (rad[j] > rad[b]) b = j; for (const j of c) if (j !== b) rest.push([j, k]); k = b; }
    if (from < 0 || rad[i] > (far ? K.r * .22 : .019)) { const step = own > .1 ? (far ? 4 : 2) : own > .03 ? (far ? 9 : 3) : 5, P = [], Q = []; for (let j = 0; j < pts.length; j++) if (!j || j === pts.length - 1 || j % step === 0 || !far && forks.has(pts[j]) && rr[j] > .05) { P.push(pts[j]); Q.push(rr[j]); } const f = K.flare || 1.45; if (from < 0) { P.unshift([P[0][0], -.4, P[0][2]], [P[0][0], .12, P[0][2]]); Q[0] = K.r * mix(1, f, .3); P[2] = [P[2][0], Math.min(.75, P[3][1] * .6), P[2][2]]; Q.unshift(K.r * f, K.r * mix(1, f, .8)); } M.tube(P, Q, Math.max(3, Math.round((own > .4 ? 16 : own > .12 ? 9 : own > .05 ? 6 : own > .03 ? 4 : 3) * (far ? .55 : 1))), K.bark, (p) => p[1] < K.bottom ? mix(.8, 1, Math.min(1, p[1] / 1.5)) : mix(.5, 1, lit(p) * .6), K.flare && from < 0 ? (q, y) => 1 + Math.max(0, 1 - y / 3) * .28 * Math.sin(q * 5) : null); }
    for (const [j, p] of rest) wood(j, p); }; wood(0, -1);
  return M;
}
// shrubs: a leafy mound, a ring of fern fronds, a tuft of straps
export function growShrub(k, seed = 3) {
  const R = rng(seed), M = new Mesh(), { h, w, cell } = SHRUB[k], up = (p) => unit([p[0], p[1] * .8 + .25, p[2]]);
  if (k === 0) { const l = []; for (let i = 0; i < 42; i++) { const y = 1 - (i + .5) / 42 * 1.85, q = i * 2.39996, r = Math.sqrt(Math.max(0, 1 - y * y)), d = [Math.cos(q) * r, y, Math.sin(q) * r]; l.push([add([0, h * .44, 0], [d[0] * w * .3, d[1] * h * .3, d[2] * w * .3]), unit([d[0] + (R() - .5) * .5, Math.max(-.3, d[1] + (R() - .3) * .5), d[2] + (R() - .5) * .5])]); } for (const [i, [p, d]] of l.entries()) M.twig(p, d, unit(cross(d, [R() - .5, R() - .5, R() - .5])), .72 * (.8 + R() * .4), cell, .15, (q) => up(sub(q, [0, h * .35, 0])), (q) => mix(.3, 1, Math.min(1, Math.max(0, q[1] / h * .6 + Math.hypot(q[0], q[2]) / w * .5))), i, R() < .5); }
  else if (k === 1) for (let i = 0; i < 11; i++) { const q = i * 2.39996, e0 = 1.25 - i / 11 * .75, L = w * (.95 + R() * .3), f = [-Math.sin(q), 0, Math.cos(q)], S = 4; let c = [0, .02, 0], e = e0, o = 0; for (let j = 0; j <= S; j++) { const v = j / S, d = [Math.cos(q) * Math.cos(e), Math.sin(e), Math.sin(q) * Math.cos(e)], b = M.count; for (const s of [-1, 1]) M.vert(add(c, f, s * L * .115), unit([d[0] * .3, 1, d[2] * .3]), (1 + .01 + v * .97) / 4, (3 + (i % 2 ? (s < 0 ? .15 : .35) : (s < 0 ? .66 : .84))) / 4, [i, v, 0, mix(.35, 1, v)]); if (j) M.i.push(o, o + 1, b, o + 1, b + 1, b); o = b; c = add(c, d, L / S); e -= 1.5 / S; } }
  else if (k === 3) {      // half a metre of hedge, cut flat: twigs lie on its sides and top, over a dark inside
    M.tube([[0, 0, 0], [0, h * .9, 0]], [w * .6, w * .6], 6, 7, () => .06); for (let i = 0; i < 52; i++) { const top = i > 41, q = i * 2.39996, y = top ? h * .97 : h * (.06 + .9 * (i % 14) / 14), r = top ? w * .75 * Math.sqrt((i - 41.5) / 10) : w * .86, n = top ? [0, 1, 0] : [Math.cos(q), .1, Math.sin(q)], g = unit(cross(n, [.3, .2, 1])), e = cross(n, g), a = R() * 6.283, d = unit(add(add(g.map((v) => v * Math.cos(a)), e, Math.sin(a)), n, .18)); M.twig(add([Math.cos(q) * r, y, Math.sin(q) * r], d, -.2), d, unit(cross(n, d)), .6, cell, .05, () => unit(add(n, [0, .25, 0])), (p) => mix(.4, 1, Math.min(1, p[1] / h)), i, R() < .5); } }
  else for (let i = 0; i < 5; i++) { const q = i * 1.2566 + R() * .5, f = [Math.cos(q), 0, Math.sin(q)], t = (R() - .5) * .5, d = unit([-f[2] * t, 1, f[0] * t]); M.twig([0, -.04, 0], d, f, h * 1.12 * (.85 + R() * .3), cell, .12, () => unit([(R() - .5) * .6, 1, (R() - .5) * .6]), (p) => mix(.35, 1, Math.min(1, p[1] / h * 1.4)), i, R() < .5); }
  return M;
}

// What stands where. kind: what the map says (0 broad crown, 1 fig, 2 palm, 3 jacaranda, 4 gum; it often only guesses), size: crown radius in metres, h1, h2: two numbers from 0 to 1 that belong to the tree
//                plane fig palm jac spot iron box paper oak norf bottle cypr lilly
const TOWN = [10, 3, 5, 7, 13, 12, 18, 9, 3, .15, 9, 6, 13], BUSH = [0, 0, 0, 0, 42, 38, 2, 2, 9, 0, 0, 0, 7];
const SMALL = [.3, 0, 1.8, .7, .3, .3, .6, .8, .8, .6, 3, 2.2, 2.4], LARGE = [1.8, 4, 0, .6, 2, 1.7, 1.1, .5, .8, .3, 0, 0, .1];
const NORTH = [1.3, .7, .9, 1.3, 1.9, 1, .9, .6, .7, .5, .7, 1.5, 1.2], WEST = [.6, .5, 1, 1, .9, 1.8, .8, 1.4, 1.5, .4, 1.4, 1.4, .9], INNER = [2.6, 2.2, 1, 1, .8, .5, 1.3, 1.5, .5, 1, .8, .5, .9], COAST = [.5, 1.3, 1.6, .4, .3, .3, 1.1, 1.4, 1.2, 45, .9, .8, 1.2];
const SEA = [[-14400, 8100], [-7800, 7300], [2400, 6500], [5760, 4700], [8200, 3900], [12500, 2300], [16500, -4700], [20000, -5700], [23000, -5600]];      // where the ocean begins: z, x
export const byTheSea = (x, z) => { let i = 0; while (i < SEA.length - 2 && SEA[i + 1][0] < z) i++; const [a, b] = [SEA[i], SEA[i + 1]]; return x > mix(a[1], b[1], Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])))) - 900; };
export function species(x, z, size, wood, h1) {
  const zone = byTheSea(x, z) ? COAST : x < -15000 ? WEST : z < -5200 || z > 13500 ? NORTH : x > -6500 ? INNER : null, w = (wood ? BUSH : TOWN).map((v, i) => v * (wood || !zone ? 1 : zone[i]) * (size < 2.4 ? SMALL[i] : size > 5 ? LARGE[i] : 1)); let t = h1 * w.reduce((a, b) => a + b, 0); for (let i = 0; i < w.length; i++) if ((t -= w[i]) < 0) return i; return 6;
}
