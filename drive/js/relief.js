import * as THREE from 'three';
import { CITY } from './gpu.js';
import { rng } from './data.js';
// Dents and bumps in the ground, in one height map that the picture (ground.js) and the car's wheels (player.js) both read, so what you see is what you feel.
//   r: things in the road, metres: 16 squares of 8 m (potholes, sunk repairs, service covers, dips), flat at their edges so they can be dealt out in any order
//   g: what they are made of: .5 fresh bitumen, 1 iron   b: long swells, 0…1, tiles   a: lumps, 0…1, tiles
const N = 1024, K = N / 4, CELL = 8, SWELL = 37, LUMP = 11, COS = Math.cos(.042), SIN = Math.sin(.042);   // squares lie along the city's street grid
const sm = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };

function draw() {
  const D = new Uint16Array(N * N * 4), H = THREE.DataUtils.toHalfFloat, R = rng(41);
  // --- swells and lumps: tiling value noise, octave by octave
  for (const [ch, octaves] of [[2, [[4, 1], [9, .55], [18, .22], [40, .07]]], [3, [[9, .7], [19, 1], [41, .5], [90, .2]]]]) {
    const F = new Float32Array(N * N), sum = octaves.reduce((s, o) => s + o[1], 0);
    for (const [n, amp] of octaves) {
      const g = Float32Array.from({ length: n * n }, R), at = Array.from({ length: N }, (_, i) => { const u = (i + .5) / N * n, k = Math.floor(u), f = u - k; return [k % n, (k + 1) % n, f * f * f * (f * (f * 6 - 15) + 10)]; });
      for (let j = 0, o = 0; j < N; j++) { const [y0, y1, v] = at[j]; for (let i = 0; i < N; i++, o++) { const [x0, x1, u] = at[i], a = g[y0 * n + x0], b = g[y1 * n + x0]; F[o] += amp / sum * ((a + (g[y0 * n + x1] - a) * u) * (1 - v) + (b + (g[y1 * n + x1] - b) * u) * v); } }
    }
    for (let o = 0; o < N * N; o++) D[o * 4 + ch] = H(sm(.12, .88, F[o]));
  }
  // --- things in the road: each is [height, material] at a point, in metres from the middle of its square
  const hole = (cx, cz, r, deep) => { const [p, q, s] = [R() * 6.3, R() * 6.3, R() * 6.3]; return (x, z) => { x -= cx; z -= cz; const a = Math.atan2(z, x), e = r * (1 + .2 * Math.sin(2 * a + p) + .13 * Math.sin(3 * a + q) + .08 * Math.sin(7 * a + s)), d = Math.hypot(x, z); return [-deep * sm(e, e - .09, d) * (.8 + .2 * Math.sin(x * 23 + p) * Math.sin(z * 19 + q)) - .009 * Math.exp(-((Math.max(0, d - e) / .3) ** 2)), 0]; }; };
  const dip = (cx, cz, r, deep) => (x, z) => [-deep * Math.exp(-(((x - cx) ** 2 + (z - cz) ** 2) / (r * r))) * sm(3.8, 3, Math.max(Math.abs(x), Math.abs(z))), 0];
  const slab = (cx, cz, w, l, deep, mat = .5, belly = .006) => (x, z) => { const ex = w - Math.abs(x - cx), ez = l - Math.abs(z - cz), e = Math.min(ex, ez), k = sm(-.02, .03, e); return [-k * (deep + belly * sm(0, w, e)) - .005 * Math.exp(-((e / .05) ** 2)), mat * k]; };   // a dug-up strip, filled and settled
  const cover = (cx, cz, r, deep) => (x, z) => { const d = Math.hypot(x - cx, z - cz), k = sm(r + .015, r - .015, d); return [-deep * sm(r + .3, r, d) - .012 * Math.exp(-(((d - r) / .025) ** 2)), k || (d < r + .28 ? .5 : 0)]; };
  const lid = (cx, cz, w, l, deep) => (x, z) => { const e = Math.min(w - Math.abs(x - cx), l - Math.abs(z - cz)), k = sm(-.015, .015, e); return [-deep * sm(-.2, 0, e) - .01 * Math.exp(-((e / .025) ** 2)), k || (e > -.18 ? .5 : 0)]; };
  const things = [
    [hole(.4, -.3, .3, .055)], [hole(-1, .6, .42, .065), dip(-.8, .6, 1.2, .012)], [hole(-.7, -.9, .24, .045), hole(.1, -.4, .34, .06), hole(.9, .5, .2, .04)], [hole(0, 0, .5, .07), hole(.8, .9, .26, .05), dip(.3, .3, 1.7, .02)],
    [slab(0, 0, .45, 3.4, .013)], [slab(.6, 0, 3.4, .5, .016)], [slab(0, .5, 1.1, 1.3, .008)], [slab(-.6, -.4, .8, 2.1, .017), hole(.25, 1.6, .2, .04)],
    [cover(0, 0, .31, .013)], [cover(.7, -.5, .31, .022), dip(.7, -.5, .9, .012)], [lid(-.35, 0, .28, .42, .012), lid(.3, 0, .28, .42, .015)], [slab(-.4, 0, .4, 3.3, .014), cover(-.4, 1.2, .31, .018)],
    [dip(0, 0, 1.7, .034)], [dip(-1, -1.2, 1.1, .026), dip(1.1, 1, 1.3, .03)], [(x, z) => [-.017 * (.5 - .5 * Math.cos(z * 9)) * sm(2.6, 1.6, Math.abs(z)) * sm(1.5, .7, Math.abs(x)), 0]], [dip(.5, 0, 1.5, .028), hole(.9, .5, .22, .045)]];
  things.forEach((list, id) => { const ox = id % 4 * K, oz = (id >> 2) * K; for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) { let h = 0, m = 0; for (const f of list) { const [a, b] = f((i + .5) / K * CELL - 4, (j + .5) / K * CELL - 4); h += a; m = Math.max(m, b); } const o = ((oz + j) * N + ox + i) * 4; D[o] = H(Math.max(h, -.085)); D[o + 1] = H(m); } });
  return D;
}

export function addRelief(C) {
  const D = draw(), F = THREE.DataUtils.fromHalfFloat, W = N - 1;
  const tex = (u, v, ch) => { u = u * N - .5; v = v * N - .5; const i = Math.floor(u), j = Math.floor(v), at = (a, b) => F(D[((b & W) * N + (a & W)) * 4 + ch]); u -= i; v -= j; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
  const thing = (x, z) => {
    let i = Math.floor(x / CELL), j = Math.floor(z / CELL), u = x / CELL - i, v = z / CELL - j, h = Math.imul(i, 0x9E3779B1) ^ Math.imul(j, 0x85EBCA77); h = Math.imul(h ^ h >>> 15, 0x2C1B3C6D); h ^= h >>> 13; h >>>= 0;
    if ((h >>> 4 & 15) > 5) return 0; if (h & 256) u = 1 - u; if (h & 512) v = 1 - v; if (h & 1024) [u, v] = [v, u]; const id = h & 15; return tex((id % 4 + u) / 4, ((id >> 2) + v) / 4, 0);
  };
  // height of the surface at a point against the smooth map, metres, never above it
  C.relief = (x, z) => {
    const rd = C.roadDist(x, z), px = COS * x - SIN * z, pz = SIN * x + COS * z, swell = tex(px / SWELL, pz / SWELL, 2) - 1, lump = tex(px / LUMP, pz / LUMP, 3) - 1;
    if (rd > 0) return sm(.1, .8, rd) * (swell * .022 + lump * .004 + thing(px, pz));
    const i = Math.floor((z - C.play[1]) / 2) * C.map[0] + Math.floor((x - C.play[0]) / 2); return sm(.1, .9, -rd) * (C.A.green[i] > 0 || C.bare?.[i] === 2 ? swell * .03 + lump * .055 : swell * .014);
  };
  const t = new THREE.DataTexture(D, N, N, THREE.RGBAFormat, THREE.HalfFloatType); Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true }); CITY.cRelief = { value: t };
}

// The same sums on the graphics card. thing(): height and material; px picks the mip, because neighbouring squares are not neighbours in the map.
export const RELIEF = /* glsl */`
uniform highp sampler2D cRelief;
vec2 thing(vec2 p, float lod){
  vec2 c = floor(p/8.), u = p/8. - c; uint h = uint(int(c.x))*0x9E3779B1u ^ uint(int(c.y))*0x85EBCA77u; h = (h ^ (h >> 15))*0x2C1B3C6Du; h ^= h >> 13;
  if((h >> 4 & 15u) > 5u) return vec2(0.); if((h & 256u) != 0u) u.x = 1. - u.x; if((h & 512u) != 0u) u.y = 1. - u.y; if((h & 1024u) != 0u) u = u.yx;
  return textureLod(cRelief, (vec2(float(h & 3u), float(h >> 2 & 3u)) + u)/4., lod).rg;
}
`;
