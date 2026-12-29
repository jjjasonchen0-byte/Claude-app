import * as THREE from 'three';
import { material } from './gpu.js';
import { Scatter } from './cull.js';
import { turf } from './data.js';
import { hash } from './tile.js';
// Scanned plants, rocks, logs and bark (tools/scans.mjs). Plants take the place of a shrub in trees.js, in the form plants.js grows its trees in; where rocks lie is a rule, below.

// scan.bin -> its shapes, each with its weights as { p, n, u, b, i, count };   b: [phase, how far it trembles, 0 (no wood), light] of a plant, [skin, share of the height] of a rock
export async function openScans(z) {
  const b = await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer(), jl = new DataView(b).getUint32(0, true), { points: P, triangles: T, shapes } = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, jl))); let o = 4 + jl; const take = (K, n) => { const a = new K(b, o, n); o += a.byteLength + 3 & ~3; return a; };
  const p = take(Int16Array, P * 3), u = take(Uint16Array, P * 2), n = take(Int8Array, P * 3), c = take(Uint8Array, P * 3), ix = take(Uint16Array, T * 3), cut = (a, s, from, m, k) => Float32Array.from(a.subarray(from * s, (from + m) * s), (v) => v / k);
  return shapes.map((s) => ({ ...s, lods: s.lods.map(([a, m, f, g]) => { const q = cut(p, 3, a, m, 4000), w = s.rock === undefined ? 4 : 2, d = new Float32Array(m * w); for (let i = 0; i < m; i++) if (w === 2) { d[i * 2] = s.skin; d[i * 2 + 1] = q[i * 3 + 1] / s.size[1]; } else { d[i * 4] = c[(a + i) * 3]; d[i * 4 + 1] = c[(a + i) * 3 + 1] / 255; d[i * 4 + 3] = c[(a + i) * 3 + 2] / 255; } return { p: q, n: cut(n, 3, a, m, 127), u: cut(u, 2, a, m, 65535), b: d, i: ix.slice(f, f + g), count: m }; }) }));
}

const BOULDER = 0, STONE = 1, FACE = 2, LOG = 3, BARK = 4, FAR = 5;      // FAR: squares of 32 m each way in which rocks lie
// What lies in square i, j: rows of x, y, z, yaw, size with .s, its shape, and .solid, circles [x, z, radius] with .top that stop a car.
// Real outcrops are not on any map, so this follows the ground: ledges where a slope is too steep to hold soil, boulders below them, along the shore and in patches of the bush, dead wood and bark under the trees
export function litter(C, shapes, i, j, W = 32) {
  const of = [0, 1, 2, 3, 4].map((k) => shapes.filter((s) => s.rock === k)), out = [], G = 8, R = C.region, g = (x, z) => C.ground(x, z), open = (x, z, r, bush) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => C.roadDist(x + a, z + b) < -1.6 && (bush ? R.wild(x + a, z + b) : turf(C, x + a, z + b)) && !(C.topAt?.(x + a, z + b) > g(x + a, z + b) + .6));
  for (let n = 0; n < G * G; n++) {
    const p = i * G + n % G, r = j * G + (n / G | 0), x = (p + hash(p, r, 21)) * W / G, z = (r + hash(r, p, 22)) * W / G, bush = R.wild(x, z); if (!bush && !turf(C, x, z)) continue;
    const y = g(x, z), dx = (g(x + 1.5, z) - g(x - 1.5, z)) / 3, dz = (g(x, z + 1.5) - g(x, z - 1.5)) / 3, steep = Math.hypot(dx, dz), h = hash(p, r, 23), a = hash(p, r, 24), b = hash(p, r, 25), patch = hash(Math.floor(x / 17), Math.floor(z / 17), 26), shore = y < 3 && y > -.4 && [[7, 0], [-7, 0], [0, 7], [0, -7]].some(([c, d]) => g(x + c, z + d) < -.8);
    const put = (kind, size, yaw, sink, tilt) => { const l = of[kind], s = l[Math.floor(hash(p, r, 27 + kind) * l.length)], [w, tall, d] = s.size, half = Math.max(w, d) / 2 * size; if (!open(x, z, Math.min(half, 2.4), bush)) return; const it = [x, y - tall * size * sink, z, yaw, size], c = Math.cos(yaw), e = Math.sin(yaw); it.s = shapes.indexOf(s);
      if (tilt) { const X = new THREE.Vector3(c, dx * c - dz * e, -e).normalize(), U = new THREE.Vector3(-dx, 1, -dz).normalize(), Z = new THREE.Vector3().crossVectors(X, U).normalize(); U.crossVectors(Z, X); it.m = new Float32Array(new THREE.Matrix4().makeBasis(X.multiplyScalar(size), U.multiplyScalar(size), Z.multiplyScalar(size)).setPosition(x, it[1], z).elements); }
      const up = tall * size * (1 - sink); it.solid = []; if (up > .42) { const long = w > d, L = (long ? w : d) * size, q = (long ? d : w) * size, m = Math.max(1, Math.round(L / q)), rad = q * (tilt ? .3 : .45); for (let k = 0; k < m; k++) { const f = ((k + .5) / m - .5) * L, s = [x + (long ? c : e) * f, z + (long ? -e : c) * f, rad]; s.top = (tilt ? g(s[0], s[1]) : y) + up * .9; it.solid.push(s); } } out.push(it); };
    const down = Math.atan2(-dx, -dz);      // the scanned side of a ledge looks along +z
    if (steep > .5 && steep < 2.5 && h < (bush ? .62 : .4)) { put(FACE, .75 + a * .75, down + (b - .5) * .5, .5); continue; }
    if (shore ? h < .5 : bush && (steep > .32 ? h < .22 : patch > .72 && h < .3)) { put(a < .62 ? BOULDER : STONE, a < .62 ? .45 + b * b * 1.1 : .7 + b, a * 40, .22 + b * .16); continue; }
    if (!bush) continue;
    if (h > .965) put(LOG, .9 + a * .9, b * 6.283, .2, true); else if (h > .7) put(BARK, .9 + a * 1.5, b * 6.283, .1, true); else if (h > .58 && patch > .4) put(STONE, .3 + b * .5, a * 40, .35);
  }
  return out;
}

// the rocks on the screen, square by square round the camera, and in the way of the car (world: see player.js)
export class Rocks extends THREE.Group {
  constructor(C, { shapes, rock }, q) {
    super(); this.C = C; this.shapes = shapes; this.at = new Map(); this.round = []; for (let i = -FAR; i <= FAR; i++) for (let j = -FAR; j <= FAR; j++) this.round.push([i, j]); this.round.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    const mat = material('scan', { roughness: .92 }, { uniforms: { tRock: { value: rock } }, vpars: 'attribute vec2 aB; varying vec4 vR; varying mat3 vI; varying float vT;', vertex: { begin_vertex: 'vR = vec4(uv, aB); vI = normalMatrix*mat3(instanceMatrix); vT = fract(sin(dot(floor(instanceMatrix[3].xz*4.), vec2(12.9898, 78.233)))*43758.5453);' },
      fpars: 'uniform highp sampler2DArray tRock;', fragment: { clipping_planes_pars_fragment: 'varying vec4 vR; varying mat3 vI; varying float vT;',
        '!map_fragment': 'float foot = smoothstep(.02, .5, vR.w); diffuseColor.rgb = pow(texture(tRock, vec3(vR.xy, vR.z*2.)).rgb, vec3(2.2))*mix(vec3(.62,.6,.55), mix(vec3(.86,.88,.9), vec3(1.12,1.04,.94), vT), foot);',
        normal_fragment_maps: 'normal = normalize(vI*(texture(tRock, vec3(vR.xy, vR.z*2. + 1.)).rgb*2. - 1.)); gAO = .45 + .55*foot;' } });
    const f = q.steps > 6 ? 1 : .6, geo = (m) => { const g = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', m.p, 3], ['normal', m.n, 3], ['uv', m.u, 2], ['aB', m.b, 2]]) g.setAttribute(k, new THREE.BufferAttribute(a, s)); return g.setIndex(new THREE.BufferAttribute(m.i, 1)); };
    this.kinds = shapes.map((s) => { if (s.rock === undefined) return null; const big = Math.max(...s.size), to = s.rock === BARK ? [6, 16, 30] : s.rock === STONE ? [7, 22, 80] : [11, 38, FAR * 32]; const sc = new Scatter([], s.lods.map((m, l) => { const o = new THREE.Mesh(geo(m), mat); o.receiveShadow = true; o.castShadow = l < 2 && s.rock !== BARK && q.steps > 9; return { mesh: o, to: to[l] * f }; }), { height: s.size[1] * 1.6, radius: big, near: 30, room: 1600 }); this.add(sc); return sc; });
  }
  update(eye, H) {
    const { C, at } = this, ci = Math.floor(eye.x / 32), cj = Math.floor(eye.z / 32); for (const k of at.keys()) { const [, i, j] = k.split(','); if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) > FAR + 1) { for (const s of at.get(k)) this.kinds[s].mow(k); at.delete(k); this.world?.mow(k); } }
    for (const [a, b] of this.round) { const i = ci + a, j = cj + b, k = `r,${i},${j}`; if (at.has(k) || C.region.out(i * 32 + 16, j * 32 + 16) && ![1, 31].every((d) => [1, 31].every((e) => C.region.tile(i * 32 + d, j * 32 + e)))) continue;
      const l = new Map(); for (const it of litter(C, this.shapes, i, j)) (l.get(it.s) || l.set(it.s, []).get(it.s)).push(it); at.set(k, [...l.keys()]); for (const [s, rows] of l) this.kinds[s].sow(k, rows); if (this.world) for (const _ of this.world.sow(k, {}, [...l.values()].flat().flatMap((it) => it.solid))); break; }      // one square a frame, the nearest first
    for (const s of this.children) s.update(eye, H);
  }
}
