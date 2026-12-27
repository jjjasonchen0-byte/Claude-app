// city.{json,bin} from city.py -> one file for the page:  node pack.mjs <folder> <out.bin>      needs meshoptimizer
// zlib of [u32 json length][json][arrays]. Ground mesh is meshopt-coded, terrain and outlines are stored as differences.
// Everything that can be derived (distance to kerb, roof heights, sky visibility) is rebuilt by the page instead.
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const [dir, out] = process.argv.slice(2), C = JSON.parse(readFileSync(`${dir}/city.json`)), raw = readFileSync(`${dir}/city.bin`), T = { i2: Int16Array, u1: Uint8Array, u2: Uint16Array, i4: Int32Array };
const A = {}; for (const [k, [o, n, t]] of Object.entries(C.arrays)) A[k] = new T[t](raw.buffer.slice(raw.byteOffset + o, raw.byteOffset + o + n * T[t].BYTES_PER_ELEMENT));
const put = {}, parts = []; let at = 0;
const add = (k, a, t, how) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength); while (at % 4) { parts.push(Buffer.alloc(1)); at++; } put[k] = [at, a.length, t, ...how || []]; parts.push(b); at += b.length; };
// terrain: 4 cm steps, predicted from the west, north and north-west neighbours, low and high bytes apart
const plane = (a, w) => { const q = Int32Array.from(a, (v) => Math.round(v / 4)), n = q.length, r = new Uint8Array(n * 2); for (let i = 0; i < n; i++) { const x = i % w, p = (x ? q[i - 1] : 0) + (i >= w ? q[i - w] : 0) - (x && i >= w ? q[i - w - 1] : 0), d = q[i] - p, z = (d << 1 ^ d >> 31) & 65535; r[i] = z & 255; r[i + n] = z >> 8; } return r; };
add('height', plane(A.height, C.hgrid[0]), 'terrain', [C.hgrid[0]]); add('wideHeight', plane(A.wideHeight, C.wgrid[0]), 'terrain', [C.wgrid[0]]);
// ground mesh: reorder each piece for the vertex cache, then meshopt's index and vertex codecs
const { gv, gi, gt } = A, nv = gv.length / 2, V = new Uint16Array(gv.length), I = new Uint32Array(gi.length);
for (let r = 0; r < gt.length; r += 7) {
  const [, , , b, n, s, c] = gt.subarray(r, r + 7), ix = Uint32Array.from(gi.subarray(s, s + c)), [map, used] = MeshoptEncoder.reorderMesh(ix, true, true); if (used !== n) throw new Error('unused vertices');
  for (let i = 0; i < n; i++) { V[(b + map[i]) * 2] = gv[(b + i) * 2]; V[(b + map[i]) * 2 + 1] = gv[(b + i) * 2 + 1]; } for (let i = 0; i < c; i++) I[s + i] = b + ix[i];
}
// a coarse index list over the same vertices for tiles far away, at most 1.2 m off
const [HW, HH, HC] = C.hgrid, hgt = (x, z) => { const i = Math.min(HW - 1, Math.round(x / HC)), j = Math.min(HH - 1, Math.round(z / HC)); return A.height[j * HW + i] / 100; }, far = [], gl = new Int32Array(gt.length / 7 * 2);
for (let r = 0; r < gt.length; r += 7) {
  const [, tx, tz, b, n, s, c] = gt.subarray(r, r + 7), P = new Float32Array(n * 3), ix = I.slice(s, s + c).map((i) => i - b); for (let i = 0; i < n; i++) { const x = V[(b + i) * 2] / 200, z = V[(b + i) * 2 + 1] / 200; P.set([x, hgt(x + tx * C.tile, z + tz * C.tile), z], i * 3); }
  const [q] = MeshoptSimplifier.simplify(ix, P, 3, 0, 1.2, ['ErrorAbsolute', 'Prune']); gl[r / 7 * 2] = far.length; gl[r / 7 * 2 + 1] = q.length; for (const i of q) far.push(b + i);
}
const F = Uint32Array.from(far); add('gf', MeshoptEncoder.encodeIndexBuffer(new Uint8Array(F.buffer), F.length, 4), 'indices', [F.length]); console.log('far ground', F.length / I.length);
const ev = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(V.buffer), nv, 4), ei = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(I.buffer), I.length, 4);
add('gv', ev, 'vertices', [nv]); add('gi', ei, 'indices', [I.length]);
// outlines: [count, 0, x, z, dx, dz, …]
const delta = (a) => { const o = Int32Array.from(a); for (let i = 0; i < a.length;) { const n = a[i]; for (let j = n - 1; j > 0; j--) for (const k of [0, 1]) o[i + 2 + j * 2 + k] -= a[i + j * 2 + k]; i += 2 + n * 2; } return o; };
const split = (a) => { const n = a.length, r = new Uint8Array(n * 3); for (let i = 0; i < n; i++) { const z = (a[i] << 1 ^ a[i] >> 31) >>> 0; if (z >= 1 << 24) throw new Error('outline too large'); r[i] = z & 255; r[i + n] = z >> 8 & 255; r[i + 2 * n] = z >> 16; } return r; };
for (const k of ['kerbs', 'quay', 'shore', 'bp']) add(k, split(delta(A[k])), 'outline');
A.gl = gl; C.arrays.gl = [0, 0, 'i4']; for (const k of ['cover', 'gt', 'gl', 'bb', 'trees', 'shrubs', 'far']) add(k, A[k], C.arrays[k][2]);
C.arrays = put; const j = Buffer.from(JSON.stringify(C)), pad = Buffer.alloc((4 - j.length % 4) % 4, 32), head = Buffer.alloc(4); head.writeUInt32LE(j.length + pad.length);
const z = deflateSync(Buffer.concat([head, j, pad, ...parts]), { level: 9 }); writeFileSync(out, z);
for (const [k, [o, n]] of Object.entries(put)) console.log(k.padEnd(11), (deflateSync(Buffer.concat(parts).subarray(o, o + n * (k === 'gt' || k === 'bb' ? 4 : 1))).length / 1e3 | 0) + ' kB'); console.log('json', deflateSync(j).length / 1e3 | 0, 'kB  total', (z.length / 1e6).toFixed(2), 'MB');
