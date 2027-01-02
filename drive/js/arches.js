import * as THREE from 'three';
// Room for the wheels. Many models have bodywork right against the tyre, or through it once the wheel steers or rises: a round opening is cut into the mesh there, as wide as a real arch,
// lined with a dark well. How far a wheel may rise in it is its room; what a bump asks beyond that lifts the body instead (seat), so the two never meet.
// id: [front opening beyond the tyre, front room, rear opening, rear room] in metres, 0: the model's own arch is wide enough. From tools/arches.mjs; `traffic` is for the thinned models on the road, whose wheels only steer
export const ROOM = { i4: [.05, .02, 0, .03], cooper: [.05, .02, 0, .03], hilux: [0, .03, 0, .03], landrover: [.05, .02, 0, .03], tiguan: [.05, .02, .05, .02], mazda3: [.05, .02, 0, .03], micra: [.05, .02, .05, .02], a7: [.05, .02, .05, .02], ek9: [.05, .02, 0, .03], e46: [.05, .02, .05, .02], rx7: [.05, .02, 0, .03], z240: [.05, .02, .05, .02], eqe: [.05, .02, .05, .02], concept: [.05, .02, 0, .03], bt50: [.05, .02, 0, .03], cx5: [.05, .02, .05, .02], q7: [.05, .02, 0, .03], mazda3h: [.05, .02, .05, .02], volvo240: [.05, .02, .05, .02], golf: [.05, .02, .05, .02], wrx: [.05, .02, .05, .02], r32: [.05, .02, .05, .02], mx5: [.05, .02, 0, .03], e30: [.05, .02, .05, .02], q4: [.05, .02, 0, .03], ranger: [.05, .02, .05, .02], amarok: [0, .03, 0, .03], tucson: [.05, .02, 0, .03], commodore: [.05, .02, .05, .02], corolla: [.05, .02, .05, .02], eclass: [.05, .02, .05, .02], a45: [.05, .02, 0, .03], evo: [0, .03, 0, .03], r34: [.05, .02, .05, .02], z32: [.05, .02, 0, .03], model3: [.05, .02, .05, .02],
  traffic: { i4: [.03, 0, 0, 0], q4: [.03, 0, 0, 0], cooper: [.03, 0, 0, 0], fiat500e: [.03, 0, .03, 0], eqe: [.03, 0, 0, 0], mazda3: [.03, 0, 0, 0], mazda3h: [.03, 0, 0, 0], cx5: [.03, 0, 0, 0], tucson: [.03, 0, 0, 0], q7: [.03, 0, 0, 0], golf: [.03, 0, 0, 0], civic: [.03, 0, 0, 0], commodore: [.03, 0, 0, 0], e46: [.03, 0, 0, 0], eclass: [.03, 0, 0, 0], sclass: [.03, 0, 0, 0], a45: [.03, 0, 0, 0], a7: [.03, 0, 0, 0], model3: [.03, 0, .03, 0], volvo240: [.03, 0, 0, 0], bt50: [.03, 0, 0, 0], bus: [.03, 0, .03, 0], ebus: [.03, 0, .03, 0], deck: [.03, 0, .03, 0] } };
const N = 32, LOCK = .62;
export const sweep = (x0, R) => Math.max(.2, x0 - R * Math.sin(LOCK) - .02);      // how far in a steered tyre reaches
// holes: { y, z, r, x, out }, the middle, the radius, how far in it goes and, if not through the outer skin, how far out, on both sides of the car
const planes = ({ y, z, r, x, out = 9 }) => [1, -1].map((s) => [(v) => s * v[0] - x, (v) => out - s * v[0], ...Array.from({ length: N }, (_, i) => { const a = (i + .5) / N * 2 * Math.PI, c = Math.cos(a), d = Math.sin(a); return (v) => r - (v[1] - y) * c - (v[2] - z) * d; })]);
// a polygon either side of a plane: [inside, outside]
function part(poly, f) { const a = [], b = []; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], u = f(p), v = f(q); if (u >= 0) a.push(p); if (u <= 0) b.push(p); if (u * v < 0) { const t = u / (u - v), m = p.map((e, k) => e + (q[k] - e) * t); a.push(m); b.push(m); } }); return [a.length > 2 ? a : null, b.length > 2 ? b : null]; }
// g without what lies in the holes. flat: an attribute whose first number belongs to the whole triangle (its last corner's)
export function opened(g, holes, flat) {
  const names = ['position', ...Object.keys(g.attributes).filter((n) => n !== 'position')], A = names.map((n) => g.attributes[n]), P = A[0], I = g.index, keep = [], fresh = [], code = flat ? A.slice(0, names.indexOf(flat)).reduce((s, a) => s + a.itemSize, 0) : -1;
  const at = (i) => A.flatMap((a) => Array.from({ length: a.itemSize }, (_, c) => a.getComponent(i, c))), cuts = holes.map((h) => [h, planes(h)]);
  for (let i = 0; i < I.count; i += 3) {
    const t = [I.getX(i), I.getX(i + 1), I.getX(i + 2)], near = cuts.filter(([h]) => { let z0 = 9, z1 = -9, y0 = 9, y1 = -9, x = 0; for (const k of t) { const z = P.getZ(k), y = P.getY(k); z0 = Math.min(z0, z); z1 = Math.max(z1, z); y0 = Math.min(y0, y); y1 = Math.max(y1, y); x = Math.max(x, Math.abs(P.getX(k))); } return z1 > h.z - h.r && z0 < h.z + h.r && y1 > h.y - h.r && y0 < h.y + h.r && x > h.x; });
    let list = near.length ? [t.map(at)] : null, cut = false; for (const [, sides] of near) for (const fs of sides) list = list.flatMap((p) => { let rest = p; const out = []; for (const f of fs) { const [a, b] = part(rest, f); if (b && b !== rest) out.push(b); rest = a; if (!rest) return [p]; } cut = true; return out; });
    if (!cut) { keep.push(...t); continue; } for (const p of list) { const o = P.count + fresh.length; for (const v of p) { if (flat) v[code] = A[names.indexOf(flat)].getX(t[2]); fresh.push([...v]); } for (let k = 2; k < p.length; k++) keep.push(o, o + k - 1, o + k); }
  }
  if (!fresh.length && keep.length === I.count) return g; const out = new THREE.BufferGeometry(); let o = 0;
  names.forEach((n, j) => { const a = A[j], s = a.itemSize, T = (a.array || a.data.array).constructor, b = new THREE.BufferAttribute(new T((a.count + fresh.length) * s), s, a.normalized); for (let i = 0; i < a.count; i++) for (let c = 0; c < s; c++) b.setComponent(i, c, a.getComponent(i, c)); fresh.forEach((v, i) => { for (let c = 0; c < s; c++) b.setComponent(a.count + i, c, v[o + c]); }); out.setAttribute(n, b); o += s; }); out.setIndex(keep); return out;
}
// the well behind each opening: an arch and the wall at its inner end; `to` is where it ends on the outside, a little behind the tyre's face. It reaches down as far as the bodywork on its two sides does
export function wells(holes, shell) {
  const p = [], n = [], ix = [], put = (v, m) => p.push(...v) && n.push(...m);
  for (const { y, z, r, x, to } of holes) {
    const low = [y, y]; for (const g of shell) { const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const d = Math.abs(P.getZ(i) - z); if (d > r - .01 && d < r + .1 && Math.abs(P.getX(i)) > to - .08) { const e = P.getZ(i) > z ? 0 : 1; low[e] = Math.min(low[e], P.getY(i)); } } }
    const K = 20, R = r + .003, [A, B] = low.map((v) => Math.max(-.35, Math.asin(Math.max(-1, (v + .01 - y) / R)))), a = (i) => A + i / K * (Math.PI - B - A);
    for (const s of [1, -1]) { const o = p.length / 3; for (let i = 0; i <= K; i++) { const c = Math.cos(a(i)), d = Math.sin(a(i)), q = [y + d * R, z + c * R]; put([s * x, ...q], [0, -d, -c]); put([s * to, ...q], [0, -d, -c]); put([s * x, ...q], [s, 0, 0]); } put([s * x, y, z], [s, 0, 0]); for (let i = 0; i < K; i++) { const k = o + i * 3; ix.push(k, k + 1, k + 3, k + 1, k + 4, k + 3, k + 2, k + 5, o + (K + 1) * 3); } }
  }
  return { p, n, ix };
}
// How the body sits over its wheels: up, what each rises in the car's frame (front left, front right, rear left, rear right); at, where they are [half track, front z, rear z] from the body's pivot.
// Returns what to add to its height, pitch and roll so that no wheel rises further into it than its room
export function seat(up, at, room, heave, pitch, roll) {
  const [x, zf, zr] = at, e = up.map((u, i) => Math.max(0, u - (heave + (i & 1 ? -x : x) * roll - (i < 2 ? zf : zr) * pitch) - room[i >> 1])); if (!(e[0] || e[1] || e[2] || e[3])) return [0, 0, 0];
  const nod = -(e[0] + e[1] - e[2] - e[3]) / 2 / (zf - zr), lean = (e[0] + e[2] - e[1] - e[3]) / 4 / x; return [(e[0] + e[1] + e[2] + e[3] + Math.abs(e[0] - e[1] - e[2] + e[3])) / 4 + (zf + zr) / 2 * nod, nod, lean];
}
// the openings of a car. y, R: middle and radius of its tyres; x0, x1: their inner and outer face; zf, zr: the axles. Where the skin stays as it is, what hangs inside is still cleared for the rear tyre's way up
export const holes = (room, { y, R, x0, x1, zf, zr }) => [room[0] && { y: y[0], z: zf, r: R[0] + room[0], x: sweep(x0[0], R[0]), to: x1[0] - .02 }, (room[2] || room[3]) && { y: y[1], z: zr, r: R[1] + (room[2] || room[3] + .02), x: Math.max(.2, x0[1] - .05), to: x1[1] - .02, ...!room[2] && { out: x1[1] - .015 } }].filter(Boolean);
