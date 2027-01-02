import * as THREE from 'three';
import { Buf } from './ground.js';
import { material } from './gpu.js';
import { cullTiles } from './cull.js';
import { RELIEF } from './relief.js';
// Speed humps, rubber bumps, raised crossings, cushions and rumble strips, each where the map has one (tools/bumps.py), as a real rise of the road: wheels, people and other cars stand on it.
// Shapes and paint as on NSW streets seen from above: a white line along each foot with teeth up the ramp, zebra bars on top of a crossing, black and yellow rubber in car parks.
//   L: metres along the road   h: how high   up: length of the ramp   side: how soon it ends towards the gutter   v: what a careful driver takes it at, m/s
export const SHAPES = [{ L: 3.7, h: .085, side: .35, v: 6 }, { L: .42, h: .055, side: .12, v: 2.6 }, { L: 6.4, h: .1, up: 1.1, side: .2, v: 7 }, { L: 3, h: .075, up: .75, side: .3, v: 7.5 }, { L: 2.45, h: .012, side: .2, v: 14 }];
const ease = (t) => t * t * (3 - 2 * t), SIZE = 16, cell = (x, z) => Math.floor(x / SIZE) * 8192 + Math.floor(z / SIZE);
// how high it is s metres along from its middle
export function rise(kind, s) { const { L, h, up } = SHAPES[kind], a = Math.abs(s); if (a >= L / 2) return 0; if (kind === 4) return h * Math.max(0, Math.cos(s * Math.PI * 2 / .7)) ** 2; return up ? h * ease(Math.min(1, (L / 2 - a) / up)) : h * (1 - (a * 2 / L) ** 2) ** .8; }
const local = (b, x, z) => [(x - b.x) * b.dx + (z - b.z) * b.dz, (z - b.z) * b.dx - (x - b.x) * b.dz], lip = (b, u) => Math.min(1, Math.max(0, Math.min(u - b.l, b.r - u) / SHAPES[b.kind].side));

export class Bumps extends THREE.Group {
  // rows: tools/bumps.py's file
  constructor(C, rows) { super(); this.C = C; this.cells = new Map(); this.sown = new Map(); this.at = new Map(); this.plain = C.ground; C.plain = C.ground; C.ground = (x, z) => this.plain(x, z) + this.over(x, z);
    for (let i = 0; i + 2 < rows.length; i += 3) { const k = this.key(rows[i] / 10, rows[i + 1] / 10), v = [rows[i] / 10, rows[i + 1] / 10, rows[i + 2] & 7, rows[i + 2] >> 3]; if (this.at.has(k)) this.at.get(k).push(v); else this.at.set(k, [v]); } }
  // is there one within m metres?
  near(x, z, m) { for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) for (const b of this.cells.get(cell(x + i * m, z + j * m)) || []) { const [s, u] = local(b, x, z); if (Math.abs(s) < SHAPES[b.kind].L / 2 + m && u > b.l - m && u < b.r + m) return true; } return false; }
  key(x, z) { return Math.floor(x / 512) * 4096 + Math.floor(z / 512); }
  over(x, z) { const c = this.cells.get(cell(x, z)); let y = 0; if (c) for (const b of c) { const [s, u] = local(b, x, z), k = lip(b, u); if (k > 0) y = Math.max(y, rise(b.kind, s) * k); } return y; }
  // list: [[x, z, kind, zebra]]   edges: [{ p: [x, z, y, …], wl, wr, up, lanes }]   mat: what the road is made of   paint: the meshes with its lines. Each place goes onto the street it lies on, from kerb to kerb
  sow(name, list, edges, mat, paint, far) {
    const { C } = this, out = []; if (!list.length) return out;
    for (const [x, z, kind, zebra] of list) {
      let best = 7, e = null, q; for (const r of edges) { let c = 0; for (let i = 0; i + 5 < r.p.length; i += 3) { const ax = r.p[i], az = r.p[i + 1], ex = r.p[i + 3] - ax, ez = r.p[i + 4] - az, l = Math.hypot(ex, ez); if (l > .05) { const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (l * l))), d = Math.hypot(x - ax - ex * t, z - az - ez * t); if (d < best) { best = d; e = r; q = { x: ax + ex * t, z: az + ez * t, dx: ex / l, dz: ez / l, s: c + l * t }; } } c += l; } }
      if (e && best > 2.6 && C.roadDist(x, z) < 1) continue;      // it belongs to a lane beside this street, which the game does not have
      if (!e && C.roadDist(x, z) > 1) {      // a lane or car park the traffic does not know: it goes across where the road is narrowest
        const far = (a) => { let n = 0; for (const o of [-1, 1]) for (let u = 0; u < 12 && C.roadDist(x + Math.cos(a) * u * o, z + Math.sin(a) * u * o) > 0; u += .25) n++; return n; }; let a = 0; for (let k = 1, m = far(0); k < 24; k++) { const n = far(k * Math.PI / 24); if (n < m) { m = n; a = k * Math.PI / 24; } }
        e = { wl: 4, wr: 4, lanes: [] }; q = { x, z, dx: Math.sin(a), dz: -Math.cos(a), s: 0 };
      }
      if (!e || e.up || C.roadDist(q.x, q.z) < .3) continue;
      if (out.some((b) => { const [s, u] = local(b, q.x, q.z); return Math.abs(s) < (SHAPES[b.kind].L + SHAPES[kind].L) / 2 && u > b.l - 1 && u < b.r + 1; })) continue;      // the same one mapped twice
      const wide = (o, m) => { let u = 0; while (u < m && C.roadDist(q.x - q.dz * o * (u + .2), q.z + q.dx * o * (u + .2)) > .04) u += .2; return u; }, l = -wide(-1, e.wl + 2.5), r = wide(1, e.wr + 2.5); if (r - l < 2.2) continue;
      const n = kind === 3 ? Math.max(1, Math.round((r - l) / 3.4)) : 1, put = (l, r) => { const b = { ...q, kind, zebra, l, r }; out.push(b); return b; }; if (kind === 3) for (let i = 0; i < n; i++) { const m = l + (r - l) * (i + .5) / n; put(m - .9, m + .9); } else put(l, r);
      for (const t of e.lanes) if (!(t.humps ||= []).some((h) => h[0] === q.s)) t.humps.push([q.s, SHAPES[kind].v]);
    }
    if (!out.length) return out; const log = [], A = new Buf(), p = [], uv = [], k = [], idx = [];
    for (const b of out) {
      const S = SHAPES[b.kind], R = S.L / 2 + .1, X = [], h = [[-1, b.l], [-1, b.r], [1, b.l], [1, b.r]].map(([a, u]) => [b.x + b.dx * a * R - b.dz * u, b.z + b.dz * a * R + b.dx * u]); for (let i = Math.floor(Math.min(...h.map((v) => v[0])) / SIZE); i <= Math.floor(Math.max(...h.map((v) => v[0])) / SIZE); i++) for (let j = Math.floor(Math.min(...h.map((v) => v[1])) / SIZE); j <= Math.floor(Math.max(...h.map((v) => v[1])) / SIZE); j++) { const c = i * 8192 + j; if (this.cells.has(c)) this.cells.get(c).push(b); else this.cells.set(c, [b]); log.push(c, b); }
      const m = S.up ? [0, .25, .5, .75, 1].map((t) => t * S.up) : Array.from({ length: b.kind === 4 ? 21 : 9 }, (_, i) => i * S.L / (b.kind === 4 ? 40 : 16)), s = [...m, ...m.map((v) => S.L - v).reverse()].map((v) => v - S.L / 2).filter((v, i, a) => !i || v > a[i - 1] + 1e-4), w = b.r - b.l, c = Math.max(1, Math.ceil((w - 2 * S.side) / 1.6)), us = [0, S.side * .5, S.side]; for (let i = 1; i <= c; i++) us.push(S.side + (w - 2 * S.side) * i / c); us.push(w - S.side * .5, w);
      // its foot goes on for a hand's breadth and sinks into the road there, so that no edge shows
      const rows = [[s[0] - .12, -.012], ...s.map((v) => [v, .006]), [s.at(-1) + .12, -.012]], wide = us.length + 2, y = (a, u) => { const x = b.x + b.dx * a - b.dz * u, z = b.z + b.dz * a + b.dx * u; return [x, this.plain(x, z) + rise(b.kind, a) * lip(b, u), z]; };
      rows.forEach(([a, e], i) => { const U = [-.1, ...us, w + .1]; U.forEach((t, j) => { const u = b.l + t, [x, yy, z] = y(a, u), d = .06, n = new THREE.Vector3(...y(a, u + d)).sub(new THREE.Vector3(...y(a, u - d))).cross(new THREE.Vector3(...y(a + d, u)).sub(new THREE.Vector3(...y(a - d, u)))).normalize(); if (n.y < 0) n.negate(); const low = j === 0 || j === U.length - 1 ? -.012 : e; X.push(A.v(x, yy + low, z, n.x, n.y, n.z, 10)); p.push(x, yy + low + .002, z); uv.push(a, t); k.push(b.kind + b.zebra * 8, w, S.L / 2, S.up || S.L / 3); if (i && j) { const g = i * wide + j + X[0], f = (i - 1) * wide + j + X[0]; A.quad(f - 1, f, g, g - 1); idx.push(f - 1, f, g, f - 1, g, g - 1); } }); });
    }
    const meshes = [A.mesh(mat)]; meshes[0].renderOrder = -2; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(A.a).filter((_, i) => i % 4 < 3), 3, true)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aHump', new THREE.Float32BufferAttribute(k, 4)); g.setIndex(idx); const top = new THREE.Mesh(g, this.paint ||= thermoplastic()); top.receiveShadow = true; top.renderOrder = 2; meshes.push(top);
    for (const m of meshes) { m.geometry.computeBoundingSphere(); const s = m.geometry.boundingSphere; m.userData = { cyl: [s.center.x, s.center.z, s.radius, s.center.y + 2], max: far, shown: true }; m.matrixAutoUpdate = false; this.add(m); } for (const m of paint) this.wipe(m, out); this.sown.set(name, [meshes, log]); return out;
  }
  // the lines painted on the road end at its foot: a piece that lies mostly under it goes, one that reaches in stops there
  wipe(m, list) {
    const P = m.geometry.attributes.position, I = m.geometry.index, p = P.array, ix = I.array, hit = new Set(); let any = false; if (!ix.length) return;
    for (let i = 0; i < p.length; i += 3) for (const b of list) if (Math.abs(p[i] - b.x) < 16 && Math.abs(p[i + 2] - b.z) < 16) { hit.add(i / 3); break; } if (!hit.size) return;
    const inside = (b, x, z) => { const [s, u] = local(b, x, z), R = SHAPES[b.kind].L / 2 + .03; return Math.abs(s) < R && u > b.l - .2 && u < b.r + .2 ? [s, R] : null; };
    for (let i = 0; i < ix.length; i += 3) { if (!hit.has(ix[i]) && !hit.has(ix[i + 1]) && !hit.has(ix[i + 2])) continue; const x = (p[ix[i] * 3] + p[ix[i + 1] * 3] + p[ix[i + 2] * 3]) / 3, z = (p[ix[i] * 3 + 2] + p[ix[i + 1] * 3 + 2] + p[ix[i + 2] * 3 + 2]) / 3; if (list.some((b) => inside(b, x, z))) { ix[i + 1] = ix[i + 2] = ix[i]; any = true; } }
    for (const v of hit) for (const b of list) { const q = inside(b, p[v * 3], p[v * 3 + 2]); if (q) { const d = (q[0] < 0 ? -q[1] : q[1]) - q[0]; p[v * 3] += b.dx * d; p[v * 3 + 2] += b.dz * d; any = true; } } if (any) P.needsUpdate = I.needsUpdate = true;
  }
  mow(name) { const e = this.sown.get(name); if (!e) return; this.sown.delete(name); for (const m of e[0]) { m.removeFromParent(); m.geometry.dispose(); } for (let i = 0; i < e[1].length; i += 2) { const c = this.cells.get(e[1][i]); c.splice(c.indexOf(e[1][i + 1]), 1); if (!c.length) this.cells.delete(e[1][i]); } }
  cull(H) { return cullTiles(this, H); }
}
// a: metres along, and across from the left edge   aHump: kind and zebra, width, half the length, length of the ramp
const thermoplastic = () => material('humps', { color: 0xffffff, roughness: .62, transparent: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -30, depthWrite: false }, {
  vpars: 'attribute vec4 aHump; varying vec3 vW; varying vec2 vA; varying vec4 vH;', vertex: { project_vertex: 'vW = transformed; vA = uv; vH = aHump;' }, fragment: { clipping_planes_pars_fragment: 'varying vec3 vW; varying vec2 vA; varying vec4 vH;' + RELIEF + `
  float bar(float v, float a, float b, float w){ return clamp((v - a)/w + .5, 0., 1.)*clamp((b - v)/w + .5, 0., 1.); }`,
    map_fragment: `float k = mod(vH.x + .5, 8.) - .5, zebra = step(7.5, vH.x), e = vH.z - abs(vA.x), m = 0., n = floor((vA.y - .3)/.62), t = (vA.y - .3) - n*.62, wx = fwidth(vA.x) + 1e-4, wy = fwidth(vA.y) + 1e-4; vec4 a = texture2D(cNoise, vW.xz/3.3), b = texture2D(cNoise, vW.xz/27.), c = texture2D(cStone, vW.xz/.6); vec3 ink = vec3(.62,.615,.58);
      float in_ = bar(vA.y, .12, vH.y - .12, wy);
      if(k < .5 || k > 1.5 && k < 2.5){ m = max(bar(e, .05, .2, wx), bar(e, .05, vH.w*(mod(n, 2.) < .5 ? .95 : .5), wx)*bar(t, .17, .45, wy))*in_; if(zebra > .5){ float w = (vH.y - .5)/max(1., floor((vH.y - .5)/1.1)), q = mod(vA.y - .25, w); m = max(m, bar(q, w*.5 - .27, w*.5 + .27, wy)*bar(e, vH.w + .05, 99., wx)*in_); } }
      else if(k < 1.5){ float q = mod(vA.y, .5); m = bar(e, 0., 9., wx)*bar(vA.y, 0., vH.y, wy); ink = mix(vec3(.022), vec3(.72,.47,.03), bar(q, .0, .25, wy)); }
      else if(k < 3.5) m = bar(e, .06, vH.w*.9, wx)*bar(abs(vA.y - vH.y*.5), -1., .55*clamp(1. - e/vH.w, 0., 1.), wy);
      else m = bar(mod(vA.x + .35, .7), .22, .48, wx)*bar(e, 0., 9., wx)*in_;
      float wear = a.r*.42 + b.r*.45 + c.b*.3; diffuseColor.rgb = ink*(.7 + .35*c.b)*(1. - .25*a.g); diffuseColor.a = m*(k > .5 && k < 1.5 ? 1. : (1. - smoothstep(.68, .95, wear))*.95); if(diffuseColor.a < .02) discard;` } });
