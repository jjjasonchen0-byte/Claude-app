// A piece of wall as a block of voxels, after Voxel Tools (Zylann): hits carve balls out of it, and what is left is turned into a mesh. Two meshers, as there:
// blocky for walls made of pieces (bricks, boards, steel sheet), where whole pieces go missing, and smooth (surface nets) for walls that crumble (concrete, stone, render) and for glass, whose edge is all points. Pure logic, tested in tests/breaks.test.mjs
// u runs along the wall, v up, w into the building; w = 0 is the face one sees from the street
export const SIDE = 64;                       // voxels along and up, also texels of the mask in the wall's shader
const hash = (a, b, c = 0) => { const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return s - Math.floor(s); };
const frac = (v) => v - Math.floor(v), noise = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), e = (t) => t * t * (3 - 2 * t), f = e(x - i), g = e(y - j), h = e(z - k), m = (a, b, t) => a + (b - a) * t, q = (a, b, c) => hash(i + a, j + b, k + c); return m(m(m(q(0, 0, 0), q(1, 0, 0), f), m(q(0, 1, 0), q(1, 1, 0), f), g), m(m(q(0, 0, 1), q(1, 0, 1), f), m(q(0, 1, 1), q(1, 1, 1), f), g), h) - .5; };

// how each kind of wall comes apart. cell: size of a voxel   deep: layers   piece(i, j): which piece a voxel belongs to, [number, number, middle of it in voxels along and up]   rough: how ragged the edge is, in metres
export const KINDS = {
  brick: { cell: [.115, 1.15 / 14, .11], deep: 3, rough: .3, piece: (i, j, odd) => { const o = (j + odd) & 1, n = Math.floor((i - o) / 2); return [n, j, n * 2 + 1 + o, j + .5]; } },
  board: { cell: [.1, .08, .045], deep: 3, rough: .7, long: 'u', piece: (i, j) => [0, j >> 1, i + .5, (j | 1)] },
  sheet: { cell: [.1, .08, .03], deep: 2, rough: .5, long: 'v', piece: (i, j) => [i >> 1, 0, (i | 1), j + .5] },
  solid: { cell: [.1, .1, .1], deep: 3, rough: .3 },
  glass: { cell: [.1, .1, .014], deep: 1, rough: .25, shard: .6 },
};

export class Block {
  constructor(kind, odd = 0) { this.kind = kind; this.K = KINDS[kind]; this.odd = odd; const n = SIDE * SIDE * this.K.deep; this.f = new Float32Array(n).fill(1); this.worn = new Uint8Array(SIDE * SIDE); this.box = [SIDE, SIDE, 0, 0]; }
  at(i, j, k) { return this.f[(k * SIDE + j) * SIDE + i]; }
  // takes a ball (middle u, v, w and radii ru, rv, rw in metres) out of the wall. keep(u, v): false where nothing may break. Returns the voxels that came loose, [u, v, w] of their middles
  carve({ u, v, w, ru, rv, rw }, keep = () => true) {
    const { K, f, box } = this, [cu, cv, cw] = K.cell, out = [], m = Math.min(ru, rv), far = 1 + 1.3 / m, i0 = Math.max(1, Math.floor((u - ru * far) / cu)), i1 = Math.min(SIDE - 2, Math.ceil((u + ru * far) / cu)), j0 = Math.max(0, Math.floor((v - rv * far) / cv)), j1 = Math.min(SIDE - 2, Math.ceil((v + rv * far) / cv));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const p = K.piece?.(i, j, this.odd), x = (p ? p[2] : i + .5) * cu, y = (p ? p[3] : j + .5) * cv; if (!keep(x, y)) continue; const slip = p ? (hash(p[0], p[1]) - .5) * K.rough : 0, ou = K.long === 'u' ? slip * 2 : 0, ov = K.long === 'v' ? slip * 2 : 0;
      const flat = Math.hypot((x + ou - u) / ru, (y + ov - v) / rv); this.worn[j * SIDE + i] = Math.max(this.worn[j * SIDE + i], 255 * Math.min(1, Math.exp(-Math.max(0, flat - 1) * m * 2.4)));
      for (let k = 0; k < K.deep; k++) { const z = (k + .5) * cw, r = Math.hypot(flat, (z - w) / rw), d = Math.max(-1, Math.min(1, (r - 1) * m + (p ? (K.long ? 0 : slip) : (noise(x * 3.1, y * 3.1, z * 3.1) + noise(x * 8.3, y * 8.3, z * 8.3) * .6) * K.rough * 1.5 + (K.shard ? (Math.abs(frac(Math.atan2(y - v, x - u) * 1.9 + hash(u, v)) - .5) * 2 - .5) * K.shard : 0)))), q = (k * SIDE + j) * SIDE + i; if (d >= f[q]) continue; if (f[q] > 0 && d <= 0) { out.push([x, y, z, p ? p[0] : i, p ? p[1] : j]); box[0] = Math.min(box[0], i); box[1] = Math.min(box[1], j); box[2] = Math.max(box[2], i); box[3] = Math.max(box[3], j); } f[q] = d; }
    } return out;
  }
  // the hole as the wall's own shader needs it: what is left of the front (red) and how cracked and dusty it is (green)
  mask(out, at, row) { const { f, worn, K } = this; for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) { const q = at + (j * row + i) * 2, d = f[j * SIDE + i]; out[q] = K.piece ? d > 0 ? 255 : 0 : Math.max(0, Math.min(255, 128 + d * 500)); out[q + 1] = worn[j * SIDE + i]; } }
  // is the wall open all the way through at u, v?
  open(u, v) { const i = Math.floor(u / this.K.cell[0]), j = Math.floor(v / this.K.cell[1]); if (i < 0 || j < 0 || i >= SIDE || j >= SIDE) return false; for (let k = 0; k < this.K.deep; k++) if (this.at(i, j, k) > 0) return false; return true; }
  // the broken edges and the inside face of the wall, as triangles. put(corners, layer, piece): called for each four corners in a row, anticlockwise from outside the solid
  mesh(put, high) { this.K.piece ? this.blocks(put, high) : this.nets(put, high); }
  blocks(put, high) {
    const { K, box: [a, b, c, d] } = this, [cu, cv, cw] = K.cell, L = K.deep, top = Math.min(SIDE, Math.round(high / cv)), gone = (i, j, k) => i >= 0 && j >= 0 && i < SIDE && j < SIDE && k >= 0 && k < L && this.at(i, j, k) <= 0;
    for (let k = 0; k < L; k++) for (let j = Math.max(0, b - 1); j <= Math.min(SIDE - 1, d + 1); j++) for (let i = Math.max(0, a - 1); i <= Math.min(SIDE - 1, c + 1); i++) {
      if (this.at(i, j, k) <= 0) continue; const x = i * cu, X = x + cu, y = j * cv, Y = y + cv, z = k * cw, Z = z + cw, p = K.piece(i, j, this.odd), id = hash(p[0], p[1], k);
      if (gone(i - 1, j, k)) put([[x, y, z], [x, y, Z], [x, Y, Z], [x, Y, z]], k, id); if (gone(i + 1, j, k)) put([[X, y, Z], [X, y, z], [X, Y, z], [X, Y, Z]], k, id); if (gone(i, j - 1, k)) put([[x, y, z], [X, y, z], [X, y, Z], [x, y, Z]], k, id); if (gone(i, j + 1, k)) put([[x, Y, Z], [X, Y, Z], [X, Y, z], [x, Y, z]], k, id); if (gone(i, j, k - 1)) put([[X, y, z], [x, y, z], [x, Y, z], [X, Y, z]], k, id); if (k < L - 1 && gone(i, j, k + 1)) put([[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]], k, id);
    }
    for (let j = 0; j < top; j++) for (let i = 0; i < SIDE; i++) { if (this.at(i, j, L - 1) <= 0) continue; let e = i; while (e < SIDE && this.at(e, j, L - 1) > 0) e++; put([[i * cu, j * cv, L * cw], [e * cu, j * cv, L * cw], [e * cu, (j + 1) * cv, L * cw], [i * cu, (j + 1) * cv, L * cw]], L, 0); i = e; }
  }
  nets(put, high) {
    const { K, box } = this, [cu, cv, cw] = K.cell, L = K.deep, a = Math.max(0, box[0] - 3), b = Math.max(0, box[1] - 3), c = Math.min(SIDE - 1, box[2] + 3), d = Math.min(SIDE - 1, box[3] + 3), g = (i, j, k) => k < 0 ? -Math.abs(this.at(i, j, 0)) : k >= L ? -Math.abs(this.at(i, j, L - 1)) : this.at(i, j, k), spot = new Map(), top = Math.min(SIDE, Math.round(high / cv));
    // one point in every cell whose corners disagree, in the middle of where its edges are crossed
    const point = (i, j, k) => { const key = ((k + 1) * SIDE + j) * SIDE + i; let p = spot.get(key); if (p !== undefined) return p; let n = 0, x = 0, y = 0, z = 0; const V = (q) => g(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2)); for (let q = 0; q < 8; q++) for (const e of [1, 2, 4]) { if (q & e) continue; const A = V(q), B = V(q | e); if (A > 0 === B > 0) continue; const t = A / (A - B); x += (q & 1) + (e === 1 ? t : 0); y += (q >> 1 & 1) + (e === 2 ? t : 0); z += (q >> 2) + (e === 4 ? t : 0); n++; } p = n ? [(i + .5 + x / n) * cu, (j + .5 + y / n) * cv, Math.max(0, Math.min(L * cw, (k + .5 + z / n) * cw))] : null; spot.set(key, p); return p; };
    const quad = (A, B, C, D, flip, k, back) => { if (A && B && C && D) put(flip ? [D, C, B, A] : [A, B, C, D], back ? L : Math.max(0, Math.min(L - 1, k)), 0); };
    for (let k = -1; k <= L; k++) for (let j = b; j < d; j++) for (let i = a; i < c; i++) {
      const s = g(i, j, k) > 0; if (k >= 0 && k < L && j > b && s !== g(i + 1, j, k) > 0) quad(point(i, j - 1, k - 1), point(i, j, k - 1), point(i, j, k), point(i, j - 1, k), !s, k); if (k >= 0 && k < L && i > a && s !== g(i, j + 1, k) > 0) quad(point(i - 1, j, k), point(i, j, k), point(i, j, k - 1), point(i - 1, j, k - 1), !s, k);
      if (k >= 0 && k < L && i > a && j > b && s !== g(i, j, k + 1) > 0) quad(point(i - 1, j - 1, k), point(i, j - 1, k), point(i, j, k), point(i - 1, j, k), !s, k, k === L - 1);
    }
    for (const [x0, x1, y0, y1] of [[0, SIDE, d - 1, top], [0, SIDE, 0, b + 1], [0, a + 1, b + 1, d - 1], [c - 1, SIDE, b + 1, d - 1]]) if (x1 > x0 && Math.min(y1, top) > y0) { const Y = Math.min(y1, top) * cv; put([[x0 * cu, y0 * cv, L * cw + .002], [x1 * cu, y0 * cv, L * cw + .002], [x1 * cu, Y, L * cw + .002], [x0 * cu, Y, L * cw + .002]], L, 0); }
  }
}
