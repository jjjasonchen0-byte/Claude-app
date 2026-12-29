// Real cars, shared under CC BY 4.0 -> traffic: drive/assets/traffic/<id>.glb
//   node traffic.mjs <folder with the original .glb files> <drive folder> [id …]      needs @gltf-transform/*, meshoptimizer
// Every triangle gets a code for what it is made of (js/fleet.js holds the colours). What can never be seen from the street is thrown away, the shade
// in arches and under the car is worked out per point, and the rest is thinned into three levels of detail. One wheel is kept; the game draws it four times.
import { mkdirSync, statSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

export const CODE = ['Trim', 'Paint', 'Chrome', 'Head', 'Tail', 'Rim', 'RimDark', 'Tyre', 'Glass', 'Inside', 'Gloss', 'Lens', 'DarkRed', 'Disc', 'White', 'Mirror', 'Accent', 'Roof', 'Amber', 'Lamp', 'Skin', 'Hair', 'Navy', 'Sky', 'Red', 'Seat', 'Pole', 'Cabin', 'Floor', 'Strip', 'Marker', 'Cloth', 'Pane'], K = Object.fromEntries(CODE.map((n, i) => [n, i]));
// tonielpro520 names materials the same way in every model
const TONI = [[/License_Plate|Badge(?!.*Red)/, null], [/Alphine|Pebble|CarPaint|Hood1/, 'Paint'], [/BlackChrome/, 'Gloss'], [/Chrome/, 'Chrome'], [/BlueAccents/, 'Accent'], [/Rims1/, 'Rim'], [/Rims2/, 'RimDark'], [/Rims/, 'Rim'], [/DarkRed/, 'DarkRed'], [/LightsGlass|HeadLights_Glass|Reverse_Glass/, 'Lens'], [/Win?dows$/i, 'Glass'], [/Reflectors|RedMain|Red1/, 'Tail'], [/DRLs|ProjectorLight/, (c) => c.z > 0 ? 'Head' : 'White'], [/HeadLightsParts/, 'Gloss'], [/Mirrors/, 'Mirror'], [/Tires/, 'Tyre'], [/BrakeRotors/, 'Disc'], [/Interior/, 'Inside'], [/./, 'Trim']];
export const rules = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url)), (k, v) => (k === 'rules' || k === 'wheel') && Array.isArray(v) ? v.map(([re, ...n]) => [new RegExp(re), ...n]) : v === 'TONI' ? TONI : v), CARS = rules('./traffic.json');
// a rule: [what the part is called, code] or [.., 'front|rear'], and maybe [lowest, highest] z of the parts it is for. 'Dark' is a window nobody can look through; low down at the ends it is a lamp's glass
const LOD = [[32000, .006], [8000, .02], [1400, .1]], WHEEL = [[3200, .02], [360, .12]];
// `own`: buses, truck and tram from tools/heavy.py. They come in the right place and size, each part named after its code; `lit`: there is light inside at night
const OWN = [[48000, .004], [12000, .025], [2400, .12]], ROOM = ['Inside', 'Seat', 'Pole', 'Cabin', 'Floor', 'Strip'].map((n) => K[n]);

const [from, drive, ...only] = process.argv.slice(2), direct = process.argv[1] === fileURLToPath(import.meta.url); await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready, MeshoptDecoder.ready]);       // drivecars.mjs borrows from here with the same first two arguments
export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

// all triangles in the game's axes: +z forward, +x left, the road at 0, the middle of the car at 0
export async function read(id, S) {
  const doc = await io.read(`${from}/${S.src || id}.glb`), P = [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], turn = { x: (q) => [q[2], q[1], -q[0]], '-x': (q) => [-q[2], q[1], q[0]], '-z': (q) => [-q[0], q[1], -q[2]], z: (q) => q }[S.nose || 'z'], skip = S.skip && new RegExp(S.skip), whole = [1e9, -1e9];
  if (S.keep) for (const n of doc.getRoot().listNodes()) for (const p of n.getMesh()?.listPrimitives() || []) { const w = n.getWorldMatrix(), a = p.getAttribute('POSITION'), k = S.keep[0], v = []; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); const q = w[k] * v[0] + w[4 + k] * v[1] + w[8 + k] * v[2] + w[12 + k]; whole[0] = Math.min(whole[0], q); whole[1] = Math.max(whole[1], q); } }      // the file holds more than one car
  for (const n of doc.getRoot().listNodes()) for (const p of n.getMesh()?.listPrimitives() || []) {
    const src = p.getMaterial()?.getName() || '', name = `${n.getName()}/${src}`; if (p.getMode() !== 4 || skip?.test(name)) continue; const w = n.getWorldMatrix(), a = p.getAttribute('POSITION'), b = p.getAttribute('NORMAL'), c = a.getCount(), pos = new Float32Array(c * 3), nor = new Float32Array(c * 3), v = [], out = new Uint8Array(c);
    // normals go through the inverse transpose, so stretched parts keep theirs right
    const m = [w[0], w[4], w[8], w[1], w[5], w[9], w[2], w[6], w[10]], co = [m[4] * m[8] - m[5] * m[7], m[5] * m[6] - m[3] * m[8], m[3] * m[7] - m[4] * m[6], m[2] * m[7] - m[1] * m[8], m[0] * m[8] - m[2] * m[6], m[1] * m[6] - m[0] * m[7], m[1] * m[5] - m[2] * m[4], m[2] * m[3] - m[0] * m[5], m[0] * m[4] - m[1] * m[3]], det = m[0] * co[0] + m[1] * co[1] + m[2] * co[2], sg = Math.sign(det);
    for (let i = 0; i < c; i++) { a.getElement(i, v); const o = [0, 1, 2].map((k) => w[k] * v[0] + w[4 + k] * v[1] + w[8 + k] * v[2] + w[12 + k]), q = turn(o); pos.set(q, i * 3); if (S.keep) { const f = (o[S.keep[0]] - whole[0]) / (whole[1] - whole[0]); out[i] = f < S.keep[1] || f > S.keep[2]; } if (b) { b.getElement(i, v); const t = turn([0, 1, 2].map((k) => sg * (co[k * 3] * v[0] + co[k * 3 + 1] * v[1] + co[k * 3 + 2] * v[2]))), l = Math.hypot(...t) || 1; nor.set(t.map((x) => x / l), i * 3); } }
    let ix = Uint32Array.from(p.getIndices()?.getArray() || Array.from({ length: c }, (_, i) => i)); if (sg < 0) for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
    if (!b) for (let i = 0; i < ix.length; i += 3) { const [A, B, D] = [0, 1, 2].map((k) => pos.subarray(ix[i + k] * 3, ix[i + k] * 3 + 3)), e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [D[0] - A[0], D[1] - A[1], D[2] - A[2]], t = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) nor[ix[i + k] * 3 + q] += t[q]; }
    if (S.keep) ix = ix.filter((_, i) => !out[ix[i - i % 3]]); if (!ix.length) continue; for (const j of ix) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[j * 3 + k]); hi[k] = Math.max(hi[k], pos[j * 3 + k]); }
    P.push({ pos, nor, ix, src: name });
  }
  const s = S.own ? 1 : S.L / (hi[2] - lo[2]), mid = S.own ? [0, 0, 0] : [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]; for (const p of P) for (let i = 0; i < p.pos.length; i++) p.pos[i] = (p.pos[i] - mid[i % 3]) * (i % 3 ? s : s * (S.sx || 1));
  return { P, W: (hi[0] - lo[0]) * s * (S.sx || 1), H: (hi[1] - lo[1]) * s, credit: doc.getRoot().getAsset().extras, extras: doc.getRoot().listScenes()[0]?.getExtras() };
}
// connected pieces, each with its box
export function split(P) {
  const out = []; for (const p of P) {
    const N = p.pos.length / 3, up = Int32Array.from({ length: N }, (_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, same = new Map(), by = new Map();
    for (let i = 0; i < N; i++) { const key = `${Math.round(p.pos[i * 3] * 5000)},${Math.round(p.pos[i * 3 + 1] * 5000)},${Math.round(p.pos[i * 3 + 2] * 5000)}`, j = same.get(key); if (j === undefined) same.set(key, i); else up[top(i)] = top(j); }
    for (let i = 0; i < p.ix.length; i += 3) { up[top(p.ix[i])] = top(p.ix[i + 1]); up[top(p.ix[i + 2])] = top(p.ix[i + 1]); }
    for (let i = 0; i < p.ix.length; i += 3) { const r = top(p.ix[i]); let c = by.get(r); if (!c) by.set(r, c = { p, t: [], lo: [9, 9, 9], hi: [-9, -9, -9], src: p.src }); for (let k = 0; k < 3; k++) { const j = p.ix[i + k]; c.t.push(j); for (let q = 0; q < 3; q++) { c.lo[q] = Math.min(c.lo[q], p.pos[j * 3 + q]); c.hi[q] = Math.max(c.hi[q], p.pos[j * 3 + q]); } } }
    for (const c of by.values()) { [c.x, c.y, c.z] = c.lo.map((l, i) => (l + c.hi[i]) / 2); out.push(c); }
  } return out;
}
// faces modelled inside out are turned round: from outside, whichever side of a piece shows must be its front
function outward(pieces) {
  const S = 420, R = 3.2, vote = new Float64Array(pieces.length), z = new Float32Array(S * S), who = new Int32Array(S * S), geo = (p, a, b, c) => { const e = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]), f = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]); return [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; };
  for (const glass of [1, 0]) for (let d = 0; d < 30; d++) {
    const y = -.1 + 1.05 * (d + .5) / 30, a = d * 2.399963, r = Math.sqrt(1 - y * y), D = [Math.cos(a) * r, y, Math.sin(a) * r], U = [-Math.sin(a), 0, Math.cos(a)], V = [D[1] * U[2] - D[2] * U[1], D[2] * U[0] - D[0] * U[2], D[0] * U[1] - D[1] * U[0]], at = (p, j, q) => ((p[j * 3] * q[0] + (p[j * 3 + 1] - .8) * q[1] + p[j * 3 + 2] * q[2]) / R + 1) * S / 2; z.fill(-1e9); who.fill(0);
    pieces.forEach((c, n) => { if (!glass && (c.code === K.Glass || c.code === K.Lens)) return; const p = c.p.pos; for (let i = 0; i < c.t.length; i += 3) { const j = [c.t[i], c.t[i + 1], c.t[i + 2]], u = j.map((q) => at(p, q, U)), v = j.map((q) => at(p, q, V)), h = j.map((q) => p[q * 3] * D[0] + p[q * 3 + 1] * D[1] + p[q * 3 + 2] * D[2]), A = (u[1] - u[0]) * (v[2] - v[0]) - (u[2] - u[0]) * (v[1] - v[0]); if (Math.abs(A) < 1e-6) continue; const side = Math.sign(geo(p, ...j).reduce((s, x, k) => s + x * D[k], 0)); for (let y1 = Math.max(0, Math.ceil(Math.min(...v))); y1 <= Math.max(...v) && y1 < S; y1++) for (let x1 = Math.max(0, Math.ceil(Math.min(...u))); x1 <= Math.max(...u) && x1 < S; x1++) { const w1 = ((x1 - u[0]) * (v[2] - v[0]) - (u[2] - u[0]) * (y1 - v[0])) / A, w2 = ((u[1] - u[0]) * (y1 - v[0]) - (x1 - u[0]) * (v[1] - v[0])) / A; if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue; const q = h[0] + w1 * (h[1] - h[0]) + w2 * (h[2] - h[0]); if (q > z[y1 * S + x1]) { z[y1 * S + x1] = q; who[y1 * S + x1] = side * (n + 1); } } } });
    for (const w of who) if (w) vote[Math.abs(w) - 1] += Math.sign(w) * (glass ? 1 : .01);
  }
  let n = 0; pieces.forEach((c, i) => { if (vote[i] < 0) { n++; for (let k = 0; k < c.t.length; k += 3) [c.t[k + 1], c.t[k + 2]] = [c.t[k + 2], c.t[k + 1]]; } let agree = 0; for (let k = 0; k < c.t.length; k += 3) { const g = geo(c.p.pos, c.t[k], c.t[k + 1], c.t[k + 2]); for (let q = 0; q < 3; q++) for (let e = 0; e < 3; e++) agree += g[e] * c.p.nor[c.t[k + q] * 3 + e]; } if (agree < 0) for (const j of new Set(c.t)) for (let e = 0; e < 3; e++) c.p.nor[j * 3 + e] *= -1; }); return n;
}
// one mesh out of many pieces: points with the same place, normal and code become one
export function weld(pieces, move = (x, y, z) => [x, y, z], turnN = move) {
  const at = new Map(), pos = [], nor = [], code = [], ix = []; for (const c of pieces) { const { pos: p, nor: n } = c.p, f = c.flip ? -1 : 1, seen = new Map(), id = (j) => { let q = seen.get(j); if (q !== undefined) return q; const a = move(p[j * 3] * f, p[j * 3 + 1], p[j * 3 + 2]), b = turnN(n[j * 3] * f, n[j * 3 + 1], n[j * 3 + 2]), l = Math.hypot(...b) || 1, key = `${a.map((x) => Math.round(x * 5000))},${b.map((x) => Math.round(x / l * 12))},${c.code}`; q = at.get(key); if (q === undefined) { at.set(key, q = code.length); pos.push(...a); nor.push(...b.map((x) => x / l)); code.push(c.code); } seen.set(j, q); return q; };
    for (let i = 0; i < c.t.length; i += 3) { const [a, b, d] = [id(c.t[i]), id(c.t[i + 1]), id(c.t[i + 2])]; if (a !== b && b !== d && a !== d) c.flip ? ix.push(a, d, b) : ix.push(a, b, d); } }
  return { pos: Float32Array.from(pos), nor: Float32Array.from(nor), code: Uint8Array.from(code), ix: Uint32Array.from(ix) };
}
// look at the car from all round, with a depth picture each time: who is seen at all, and how much of the sky each point sees
function look(m, extra, R = 3.2, dirs = 72, S = 700) {
  const N = m.code.length, seen = new Uint8Array(N), got = new Float32Array(N), all = new Float32Array(N), z = new Float32Array(S * S), Q = new Float32Array(N * 3), see = (c) => c === K.Glass || c === K.Lens;
  for (let d = 0; d < dirs; d++) {
    const y = d % 6 ? .02 + .96 * ((d + .5) / dirs) : -.04, a = d * 2.399963, r = Math.sqrt(1 - y * y), D = [Math.cos(a) * r, y, Math.sin(a) * r], U = [-Math.sin(a), 0, Math.cos(a)], V = [D[1] * U[2] - D[2] * U[1], D[2] * U[0] - D[0] * U[2], D[0] * U[1] - D[1] * U[0]]; z.fill(-1e9);
    const raster = (q, ix, code) => { for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3; if (code && see(code[ix[i]])) continue; const x0 = Math.min(q[a], q[b], q[c]), x1 = Math.max(q[a], q[b], q[c]), y0 = Math.min(q[a + 1], q[b + 1], q[c + 1]), y1 = Math.max(q[a + 1], q[b + 1], q[c + 1]), A = (q[b] - q[a]) * (q[c + 1] - q[a + 1]) - (q[c] - q[a]) * (q[b + 1] - q[a + 1]); if (Math.abs(A) < 1e-6) continue; for (let v = Math.max(0, Math.ceil(y0)); v <= y1 && v < S; v++) for (let u = Math.max(0, Math.ceil(x0)); u <= x1 && u < S; u++) { const w1 = ((u - q[a]) * (q[c + 1] - q[a + 1]) - (q[c] - q[a]) * (v - q[a + 1])) / A, w2 = ((q[b] - q[a]) * (v - q[a + 1]) - (u - q[a]) * (q[b + 1] - q[a + 1])) / A; if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue; const h = q[a + 2] + w1 * (q[b + 2] - q[a + 2]) + w2 * (q[c + 2] - q[a + 2]); if (h > z[v * S + u]) z[v * S + u] = h; } } };
    const project = (pos, q) => { for (let i = 0; i < pos.length; i += 3) { const x = pos[i], y = pos[i + 1] - R / 4, w = pos[i + 2]; q[i] = ((x * U[0] + w * U[2]) / R + 1) * S / 2; q[i + 1] = ((x * V[0] + y * V[1] + w * V[2]) / R + 1) * S / 2; q[i + 2] = x * D[0] + y * D[1] + w * D[2]; } return q; };
    raster(project(m.pos, Q), m.ix, m.code); for (const e of extra) raster(project(e.pos, new Float32Array(e.pos.length)), e.ix, null);
    for (let i = 0; i < N; i++) { const c = m.nor[i * 3] * D[0] + m.nor[i * 3 + 1] * D[1] + m.nor[i * 3 + 2] * D[2], u = Math.round(Q[i * 3]), v = Math.round(Q[i * 3 + 1]), open = Q[i * 3 + 2] > z[v * S + u] - .012; if (open) seen[i] = 1; const w = Math.max(c, 0) * (y > 0 ? 1 : 0); all[i] += w; if (Q[i * 3 + 2] + .012 + .02 * (1 - Math.abs(c)) > z[v * S + u]) got[i] += w; }
  }
  // a big flat face may have all its corners behind something
  const wide = (i) => { const [a, b, c] = [0, 1, 2].map((k) => m.pos.subarray(m.ix[i + k] * 3, m.ix[i + k] * 3 + 3)), e = b.map((x, k) => x - a[k]), f = c.map((x, k) => x - a[k]); return Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) > .2; };
  const ix = []; for (let i = 0; i < m.ix.length; i += 3) if (seen[m.ix[i]] || seen[m.ix[i + 1]] || seen[m.ix[i + 2]] || wide(i)) ix.push(m.ix[i], m.ix[i + 1], m.ix[i + 2]); m.ix = Uint32Array.from(ix); m.ao = Uint8Array.from(got, (g, i) => 255 * Math.min(1, (g + 1.5) / Math.max(all[i], dirs * .12))); return m;
}
const tidy = (m) => { const map = new Map(), pos = [], nor = [], tag = []; const ix = Uint32Array.from(m.ix, (j) => { let q = map.get(j); if (q === undefined) { map.set(j, q = map.size); pos.push(...m.pos.subarray(j * 3, j * 3 + 3)); nor.push(...m.nor.subarray(j * 3, j * 3 + 3)); tag.push(m.code[j], m.ao ? m.ao[j] : 255, 0, 0); } return q; }); return { pos: Float32Array.from(pos), nor: Float32Array.from(nor), tag: Uint8Array.from(tag), ix }; };
// creases may give way, the line between two materials may not (far away it may)
export const thin = (m, tris, err, loose) => { if (m.ix.length / 3 <= tris) return m; const N = m.code.length, lock = new Uint8Array(N), at = new Map(); if (!loose) for (const pass of [0, 1]) for (let i = 0; i < N; i++) { const k = `${Math.round(m.pos[i * 3] * 5000)},${Math.round(m.pos[i * 3 + 1] * 5000)},${Math.round(m.pos[i * 3 + 2] * 5000)}`, c = at.get(k); if (!pass) at.set(k, c === undefined || c === m.code[i] ? m.code[i] : -1); else if (c === -1) lock[i] = 2; } const [ix] = MeshoptSimplifier.simplifyWithAttributes(m.ix, m.pos, 3, m.nor, 3, [.2, .2, .2], lock, tris * 3, err, ['Prune', 'Permissive']); return { ...m, ix }; };

// a car as somebody made it: what is what, which way its faces look, which parts are wheels
export function sort(id, S, all, H) {
  let F; for (const c of all) { let n = S.rules.find(([re, , at]) => re.test(c.src) && (!at || c.z > at[0] && c.z < at[1]))?.[1]; if (typeof n === 'function') n = n(c); if (n?.includes('|')) n = n.split('|')[c.z > 0 ? 0 : 1]; if ((n === 'Glass' || n === 'Dark') && Math.abs(c.z) > S.L * .33 && c.hi[1] < H * .72) n = 'Lens'; if (n === 'Dark') n = 'Gloss'; if (n === 'Plate') { c.plate = 1; n = null; } c.code = n ? K[n] : -1; if (n && c.code === undefined) throw new Error(`${id}: ${n}?`); }
  const pieces = all.filter((c) => c.code >= 0), turned = outward(pieces); const plates = all.filter((c) => c.plate || /plate|nomera/i.test(c.src));
  // wheels (`rear`: take a back one, the front ones are modelled turned): something round and upright near each corner, then all that sits inside it
  const round = pieces.filter((c) => { const h = c.hi[1] - c.lo[1], d = c.hi[2] - c.lo[2]; return h > .55 && h < 1.1 && c.lo[1] < .06 && Math.abs(h - d) < .06 && c.hi[0] - c.lo[0] < .5; }), corner = (sx, sz) => { const t = round.filter((c) => c.x * sx > 0 && c.z * sz > 0); if (!t.length) return null; const big = t.reduce((a, c) => c.hi[1] - c.lo[1] > a.hi[1] - a.lo[1] ? c : a); return { r: (big.hi[1] - big.lo[1]) / 2, s: Math.max(big.hi[1] - big.lo[1], big.hi[2] - big.lo[2]) / 2, a: Math.min(...t.map((c) => c.lo[0])), b: Math.max(...t.map((c) => c.hi[0])), y: big.y, z: big.z }; };
  const Ws = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([a, b]) => corner(a, b)); Ws.forEach((w, i) => { const o = Ws[i ^ 1]; if (!w && !o) throw new Error(`${id}: no wheels on axle ${i >> 1}`); if (!w) Ws[i] = { ...o, a: -o.b, b: -o.a }; }); for (const w of Ws) for (const c of pieces) if (c.x > w.a - .03 && c.x < w.b + .03 && Math.max(c.hi[1] - w.y, w.y - c.lo[1], c.hi[2] - w.z, w.z - c.lo[2]) < w.s * 1.03) c.wheel = w;
  if (S.wheel) for (const c of pieces) if (c.wheel) c.code = K[S.wheel.find(([re]) => re.test(c.src))[1]];      // materials that mean something else inside a wheel
  F = Ws[S.rear ? 2 : 0]; const wx = (F.a + F.b) / 2, wheel = pieces.filter((c) => c.wheel === F && !/[Cc]aliper|support/.test(c.src)); for (const c of wheel) if (c.code === K.Chrome || c.code === K.Gloss) c.code = c.code === K.Chrome ? K.Rim : K.RimDark;
  // the cabin moves over to right-hand drive
  const inside = (c) => S.cabin &&  c.lo[0] > -.78 && c.hi[0] < .78 && c.lo[1] > .3 && c.hi[1] < H - .06 && c.lo[2] > S.cabin[0] && c.hi[2] < S.cabin[1]; for (const c of pieces) if (!c.wheel && S.cabin && (c.code === K.Inside || inside(c) && c.code !== K.Glass)) { if (inside(c) && c.code !== K.Inside && !/Chrome/.test(CODE[c.code])) c.code = K.Inside; if (!S.rhd) c.flip = 1; }
  return { pieces, plates, turned, Ws, F, wx, wheel, inside };
}
function car(id, S, all, W, H) {
  let body, wheels; const f3 = (x) => +x.toFixed(3), { pieces, plates, turned, Ws, F, wx, wheel } = sort(id, S, all, H);
  body = weld(pieces.filter((c) => !c.wheel || /[Cc]aliper|support/.test(c.src))); const tyres = weld(pieces.filter((c) => c.wheel && c.code === K.Tyre)); look(body, [tyres]); wheels = [weld(wheel, (x, y, z) => [x - wx, y - F.y, z - F.z], (x, y, z) => [x, y, z])];
  return { body, wheels, note: `${turned} of ${pieces.length} turned; ` + JSON.stringify({ L: S.L, W: f3(W), H: f3(H), r: f3(F.r), axles: [f3(Ws[0].z), f3(Ws[2].z)], wx: f3(wx), plates: [1, -1].map((e, i) => { const t = plates.filter((c) => c.z * e > S.L * .4), y = S.plate?.[i] ?? (t.length ? (Math.min(...t.map((c) => c.lo[1])) + Math.max(...t.map((c) => c.hi[1]))) / 2 : e > 0 ? .45 : .8); let z = S.plate || !t.length ? 0 : Math.max(...t.map((c) => Math.max(c.lo[2] * e, c.hi[2] * e))); for (const c of pieces) if (!c.wheel && (S.plate || !t.length)) for (const j of c.t) { const [a, b, d] = c.p.pos.subarray(j * 3, j * 3 + 3); if (Math.abs(a) < .24 && Math.abs(b - y) < .07) z = Math.max(z, d * e); } return [f3(y), f3(z * e + .012 * e)]; }) }) };
}

if (direct) mkdirSync(`${drive}/assets/traffic`, { recursive: true }); if (direct) for (const id of only.length ? only : Object.keys(CARS)) {
  const S = CARS[id], t0 = Date.now(), { P, W, H, credit, extras } = await read(id, S); let body, wheels, note = '';
  const out = new Document(), buf = out.createBuffer(), scene = out.createScene(id); Object.assign(out.getRoot().getAsset(), { copyright: [credit?.title, credit?.author, credit?.license, credit?.source].filter(Boolean).join(' | '), generator: 'drive/tools/traffic.mjs' });
  if (S.own) {
    const part = (g) => P.filter((p) => p.src.startsWith(g + '/')).map((p) => { const n = p.src.split('/')[1]; if (K[n] === undefined) throw new Error(`${id}: ${n}?`); return { p, t: p.ix, code: K[n] }; }); body = look(weld(part('body')), [], 7, 72, 1500); wheels = ['wheel', 'wheel2'].map(part).filter((w) => w.length).map((w) => weld(w)); scene.setExtras(extras);
    const q = body.pos, far = (k, f = () => 1) => { let m = -1e9; for (const i of body.ix) if (f(i)) m = Math.max(m, q[i * 3 + Math.abs(k) - 1] * Math.sign(k)); return m; }; note = JSON.stringify({ W: far(1) * 2, H: far(2), nose: far(3), tail: far(-3), plates: S.plate?.map((y, i) => [y, far(i ? -3 : 3, (j) => Math.abs(q[j * 3]) < .24 && Math.abs(q[j * 3 + 1] - y) < .07) * (i ? -1 : 1)]) }, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v);
  } else ({ body, wheels, note } = car(id, S, split(P), W, H));
  // out: near (solid and clear parts), middle, far
  const count = {}, add = (name, m) => { const t = tidy(m); count[name] = t.ix.length / 3; if (!t.ix.length) return; const acc = (ty, a) => out.createAccessor().setType(ty).setArray(a).setBuffer(buf); scene.addChild(out.createNode(name).setMesh(out.createMesh(name).addPrimitive(out.createPrimitive().setAttribute('POSITION', acc('VEC3', t.pos)).setAttribute('NORMAL', acc('VEC3', t.nor)).setAttribute('_TAG', acc('VEC4', t.tag)).setIndices(acc('SCALAR', t.ix))))); };
  const pick = (m, f) => { const ix = []; for (let i = 0; i < m.ix.length; i += 3) if (f(m.code[m.ix[i]])) ix.push(m.ix[i], m.ix[i + 1], m.ix[i + 2]); return { ...m, ix: Uint32Array.from(ix) }; }, clear = (c) => c === K.Glass || c === K.Lens, hidden = (c) => ROOM.includes(c), lod = S.own ? OWN : LOD, away = S.lit ? { ...body, code: body.code.map((c) => c === K.Glass ? K.Pane : c) } : body;
  const shell = pick(body, (c) => !clear(c) && !hidden(c)), cabin = pick(body, hidden), glass = pick(body, clear); const near = (m, n) => thin(m, n, lod[0][1]).ix, join = (...q) => ({ ...body, ix: Uint32Array.from(q.flatMap((a) => [...a])) });
  add('near', join(near(shell, lod[0][0]), near(cabin, S.own ? 30000 : 4500))); add('clear', { ...body, ix: near(glass, S.own ? 6000 : 2600) }); for (const k of [1, 2]) add(k === 1 ? 'mid' : 'far', thin(pick(away, (c) => c !== K.Lens && !hidden(c)), ...lod[k], k === 2)); wheels.forEach((w, i) => { const n = i ? i + 1 : ''; add('wheel' + n, thin(w, WHEEL[0][0] * (S.own ? 2 : 1), S.own ? .004 : WHEEL[0][1])); add('wheelFar' + n, thin(w, ...WHEEL[1], 1)); });
  await out.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 8 })); const file = `${drive}/assets/traffic/${id}.glb`; await io.write(file, out);
  console.log(id, `${(statSync(file).size / 1e3).toFixed(0)} kB`, JSON.stringify(count), `${((Date.now() - t0) / 1000).toFixed(0)} s`); console.log('   ', note, credit?.title || '');
}
