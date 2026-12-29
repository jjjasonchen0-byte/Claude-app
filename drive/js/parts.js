import * as THREE from 'three';
import { material } from './gpu.js';
import { inFrustum } from './cull.js';
import { KIT, KITS } from './dress.js';
// Draws the solid parts of the buildings that dress.js hands out: a dozen shapes, each one instanced draw call, stretched in the vertex shader so that a window 1 m wide and one 3 m wide have borders of the same width.
// Only what is near, on screen and not behind a tower is handed to the card, and depth shrinks to nothing towards the far end, so nothing pops up.

// a corner of a shape: where it is in units of the part's width, height and depth (a), metres to add (o), its direction (n) and how much light reaches it (c); ring: o counts in widths of the border
class Shape {
  a = []; o = []; n = []; c = []; i = [];
  quad(p, n, c = [1, 1, 1, 1], ring = 0) { const v = this.a.length / 3; p.forEach(([x, y, z, ox = 0, oy = 0, oz = 0], k) => { this.a.push(x, y, z); this.o.push(ox, oy, oz, ring); this.n.push(...(Array.isArray(n[0]) ? n[k] : n)); this.c.push(c[k]); }); const [[ax, ay, az, aox = 0, aoy = 0, aoz = 0], b, d] = p, at = ([x, y, z, ox = 0, oy = 0, oz = 0]) => [x * 2 + ox * .3 - ax * 2 - aox * .3, y * 2 + oy * .3 - ay * 2 - aoy * .3, z + oz * .3 - az - aoz * .3], u = at(b), w = at(d), m = Array.isArray(n[0]) ? n[0] : n, s = (u[1] * w[2] - u[2] * w[1]) * m[0] + (u[2] * w[0] - u[0] * w[2]) * m[1] + (u[0] * w[1] - u[1] * w[0]) * m[2]; p.length === 3 ? this.i.push(v, ...(s > 0 ? [v + 2, v + 1] : [v + 1, v + 2])) : this.i.push(...(s > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map((k) => v + k)); return this; }      // the wall's own axes are left-handed, so the corners go the other way round
  geometry(far) { const g = new THREE.InstancedBufferGeometry(), n = this.c.length; g.setAttribute('position', new THREE.Float32BufferAttribute(this.a, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('off', new THREE.Float32BufferAttribute(this.o, 4)); g.setAttribute('occ', new THREE.Float32BufferAttribute(Array.from({ length: n * 2 }, (_, i) => i % 2 ? far : this.c[i >> 1]), 2)); g.setIndex(this.i); return g; }
}
// a block without its back; c: how far its front edges are cut off
function block(S, c = 0, [x0, x1, y0, y1, z0, z1] = [-.5, .5, 0, 1, 0, 1], o = [0, 0, 0, 0, 0, 0], shade = .62) {
  const P = (x, y, z, i = 0) => [x ? x1 : x0, y ? y1 : y0, z ? z1 : z0, (x ? o[1] : o[0]) + (x ? -i : i), (y ? o[3] : o[2]) + (y ? -i : i), z ? o[5] : o[4]], B = (x, y) => { const p = P(x, y, 1); p[5] -= c; return p; }, d = Math.SQRT1_2, w = [shade, shade, 1, 1];
  S.quad([P(0, 0, 1, c), P(1, 0, 1, c), P(1, 1, 1, c), P(0, 1, 1, c)], [0, 0, 1]); S.quad([P(0, 0, 0), P(0, 1, 0), B(0, 1), B(0, 0)], [-1, 0, 0], w); S.quad([P(1, 0, 0), P(1, 1, 0), B(1, 1), B(1, 0)], [1, 0, 0], w); S.quad([P(0, 0, 0), P(1, 0, 0), B(1, 0), B(0, 0)], [0, -1, 0], [.45, .45, .8, .8]); S.quad([P(0, 1, 0), P(1, 1, 0), B(1, 1), B(0, 1)], [0, 1, 0], [.8, .8, 1, 1]);
  if (c) { S.quad([B(0, 0), B(0, 1), P(0, 1, 1, c), P(0, 0, 1, c)], [-d, 0, d]); S.quad([B(1, 0), B(1, 1), P(1, 1, 1, c), P(1, 0, 1, c)], [d, 0, d]); S.quad([B(0, 0), B(1, 0), P(1, 0, 1, c), P(0, 0, 1, c)], [0, -d, d]); S.quad([B(0, 1), B(1, 1), P(1, 1, 1, c), P(0, 1, 1, c)], [0, d, d]); } return S;
}
function kit() {
  const S = Array.from({ length: KITS }, () => new Shape()), { BEAM, BAR, RING, ARCH, PIPE, GUTTER, RIDGE, SHUTTER, COOLER, HOOD } = KIT, { cos, sin, PI } = Math; block(S[BEAM]); block(S[BAR], .012);
  { const o = [[-.5, 0, 0, 0], [.5, 0, 0, 0], [.5, 1, 0, 0], [-.5, 1, 0, 0]], t = [[1, 1], [-1, 1], [-1, -1], [1, -1]], n = [[0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]]; for (let k = 0; k < 4; k++) { const e = (k + 1) % 4, A = o[k], E = o[e], a = (z) => [A[0], A[1], z], b = (z) => [E[0], E[1], z], c = (z) => [A[0], A[1], z, ...t[k]], d = (z) => [E[0], E[1], z, ...t[e]]; S[RING].quad([a(1), b(1), d(1), c(1)], [0, 0, 1], undefined, 1); S[RING].quad([a(0), b(0), b(1), a(1)], n[k], [.6, .6, 1, 1], 1); S[RING].quad([c(0), d(0), d(1), c(1)], n[k].map((v) => -v), [.5, .5, .9, .9], 1); } }
  for (let k = 0, m = 9; k < m; k++) { const p = (i, q, z) => { const a = PI * i / m; return [cos(a) / 2, sin(a), z, cos(a) * q, sin(a) * q]; }, f = (i, s) => { const a = PI * i / m; return [cos(a) * s, sin(a) * s, 0]; }; S[ARCH].quad([p(k, 0, 1), p(k, 1, 1), p(k + 1, 1, 1), p(k + 1, 0, 1)], [0, 0, 1], undefined, 1); S[ARCH].quad([p(k, 1, 0), p(k, 1, 1), p(k + 1, 1, 1), p(k + 1, 1, 0)], [f(k, 1), f(k, 1), f(k + 1, 1), f(k + 1, 1)], [.6, 1, 1, .6], 1); S[ARCH].quad([p(k, 0, 0), p(k, 0, 1), p(k + 1, 0, 1), p(k + 1, 0, 0)], [f(k, -1), f(k, -1), f(k + 1, -1), f(k + 1, -1)], [.5, .9, .9, .5], 1); }
  for (let k = 0, m = 8; k < m; k++) { const q = (i, y) => { const a = 2 * PI * i / m; return [cos(a) / 2, y, .5 + sin(a) / 2]; }, f = (i) => [cos(2 * PI * i / m), 0, sin(2 * PI * i / m)], l = (i) => .8 + .2 * sin(2 * PI * i / m); S[PIPE].quad([q(k, 0), q(k + 1, 0), q(k + 1, 1), q(k, 1)], [f(k), f(k + 1), f(k + 1), f(k)], [l(k), l(k + 1), l(k + 1), l(k)]); }
  { const G = S[GUTTER], P = [[0, 0], [.8, 0], [1, 1], [.88, 1], [.72, .18], [.02, .18]]; for (let k = 0; k + 1 < P.length; k++) { const [a, b] = [P[k], P[k + 1]], q = b[0] - a[0], r = b[1] - a[1], l = Math.hypot(q, r); G.quad([[-.5, a[1], a[0]], [.5, a[1], a[0]], [.5, b[1], b[0]], [-.5, b[1], b[0]]], [0, -q / l, r / l], k > 2 ? [.4, .4, .4, .4] : [.8, .8, 1, 1]); } for (const s of [-1, 1]) G.quad([[s / 2, 0, 0], [s / 2, 0, .8], [s / 2, 1, 1], [s / 2, 1, 0]], [s, 0, 0]); }
  { const P = [[-1, -.45], [-.62, .75], [0, 1], [.62, .75], [1, -.45]]; for (let k = 0; k < 4; k++) { const [a, b] = [P[k], P[k + 1]], q = b[0] - a[0], r = b[1] - a[1], l = Math.hypot(q, r); S[RIDGE].quad([[-.5, a[1], a[0] / 2], [.5, a[1], a[0] / 2], [.5, b[1], b[0] / 2], [-.5, b[1], b[0] / 2]], [0, q / l, -r / l]); } for (const s of [-1, 1]) S[RIDGE].quad([[s / 2, -.45, -.5], [s / 2, .75, -.31], [s / 2, .75, .31], [s / 2, -.45, .5]], [s, 0, 0]); }
  for (let k = 0; k < 4; k++) block(S[SHUTTER], .02, [-.5, .5, k / 4, (k + 1) / 4, 0, 1], [0, 0, k ? .008 : 0, k < 3 ? -.008 : 0, 0, 0], .5);      // the four leaves of a garage door
  block(S[COOLER], .02); { const m = 14, r = .2, C = S[COOLER], q = (i, k, z) => { const a = 2 * PI * i / m; return [-.12, .5, 1, cos(a) * k, sin(a) * k, z]; }; for (let k = 0; k < m; k++) { C.quad([q(k, r, .015), q(k + 1, r, .015), q(k + 1, r - .025, .015), q(k, r - .025, .015)], [0, 0, 1]); C.quad([q(k, r - .025, .004), q(k + 1, r - .025, .004), q(k + 1, .05, .004), q(k, .05, .004)], [0, 0, 1], [.12, .12, .12, .12]); } }
  { const H = S[HOOD], a = [-.5, 1, 0], b = [.5, 1, 0], c = [.5, 0, 1, 0, .14], d = [-.5, 0, 1, 0, .14], e = [.5, 0, 1], f = [-.5, 0, 1], n = [0, .8, .6]; H.quad([a, b, c, d], n); H.quad([d, c, e, f], [0, 0, 1]); H.quad([a, b, c, d].map((p) => [p[0], p[1], p[2], 0, (p[4] || 0) - .02]), n.map((v) => -v), [.45, .45, .6, .6]); for (const [x, s] of [[-.5, -1], [.5, 1]]) for (const k of [1, -1]) H.quad([[x, 1, 0], [x, 0, 1, 0, .14], [x, 0, 1]], [s * k, 0, 0], [.7, 1, 1]); }
  return S;
}
export const FAR = Object.assign(Array(KITS).fill(95), { [KIT.BEAM]: 260, [KIT.GUTTER]: 130, [KIT.RIDGE]: 160, [KIT.SHUTTER]: 130, [KIT.HOOD]: 140 });      // metres: how far each shape is drawn

const PARS = /* glsl */`
uniform float uTall; attribute vec4 off, iA, iB, iC; attribute vec2 occ; varying vec3 vQ, vL, vW; flat varying vec4 vM; flat varying vec3 vOut, vT; varying float vAo; flat varying float vBar;
vec3 part(vec3 a, vec3 n, out vec3 N){
  float g = iA.w*(3.14159265/32768.), e = iB.w*.001, s = e*(1. - off.w); vec3 S = iB.xyz*.01, t = vec3(cos(g), 0., sin(g)), o = vec3(t.z, 0., -t.x), T = t*cos(s) + vec3(0., sin(s), 0.), U = vec3(0., cos(s), 0.) - t*sin(s), q = a*S + off.xyz*mix(1., e, off.w);
  #ifndef SHADE
  q.z = q.z*(1. - smoothstep(.75, 1., distance((modelMatrix*vec4(iA.xyz*.01, 1.)).xyz, cameraPosition)/occ.y));
  #endif
  vBar = .115;
  #ifndef SHADE
  vec3 far = (modelMatrix*vec4(iA.xyz*.01, 1.)).xyz - cameraPosition; vBar *= exp2(ceil(max(0., log2(dot(far, far)/max(length(cross(abs(n.x) > .5 ? o : T, far)), .01)/projectionMatrix[1][1]*72./uTall))));      // the wider the further and the more sideways it is seen, so that no bar gets thinner than a pixel
  #endif
  vQ = q + vec3(S.x*.5, 0., 0.); vL = n; vM = vec4(iC.rgb/255., iC.a); vOut = o; vT = T; vAo = occ.x; if(a.z == 0. && off.z == 0. && iC.a < 15.5) q.z -= .03; N = T*n.x + U*n.y + o*n.z; return iA.xyz*.01 + T*q.x + U*q.y + o*q.z; }
`;
// upright bars with a rail above and below; far off fewer and wider ones, never thinner than a pixel
const CUT = `if(mt == 7 && abs(vL.y) < .5){ float x = abs(vL.z) > .5 ? vQ.x : vQ.z; if(abs(fract(x/vBar) - .5) > .1 && vQ.y > .06 && vQ.y < .92) discard; }`;
const LOOK = /* glsl */`
  int mt = int(vM.w + .5); if(mt >= 16) mt -= 16; ${CUT}
  vec3 ab = abs(vL), base = pow(vM.rgb, vec3(2.2)), alb = base; vec2 uv = ab.z > max(ab.x, ab.y) ? vQ.xy : ab.x > ab.y ? vQ.zy : vQ.xz; float rough = .7, pxm = max(length(dFdx(vW)), length(dFdy(vW))), near = 1. - smoothstep(.015, .09, pxm); vec2 tilt = vec2(0.); float ao = vAo; vec3 k0 = floor(vW*.21);
  vec4 big = texture2D(cNoise, vec2(vQ.x + k0.x, vW.y)/23.), gr = texture2D(cStone, (uv + k0.xz)/1.9);
  if(mt == 2 || mt == 3){ base = mix(vec3(dot(base, vec3(.3,.6,.1))), base, mt == 2 ? .62 : .74); alb = base; }
  alb *= mt == 1 ? .9 + .2*big.r : (.72 + .5*gr.b)*(.85 + .28*big.r); tilt = (gr.rg - .5)*(mt == 1 ? .04 : mt == 0 ? .16 : .4)*near;
  #ifdef PHOTO
  if(mt == 2 || mt == 3 || mt == 4){ vec4 sn = photo(mt == 2 ? 4. : mt == 3 ? 5. : 11., vec2(uv.x + k0.x, -uv.y)/(mt == 2 ? 1.6 : mt == 3 ? 1.15 : 1.8)); alb = base*(.85 + .28*big.r)*gTint; tilt = (vec2(sn.r, 1. - sn.g) - .5)*near*1.6; rough = clamp(.85*gRgh, .35, 1.); }
  #endif
  if(mt == 1 || mt == 7) rough = .42;
  else if(mt == 5){ float f = fract((vL.y > .9 ? vQ.z : vQ.x)/.076); tilt.x = cos(f*6.283)*.45*clamp(1.5 - pxm*30., 0., 1.); alb *= 1. - .25*step(.5, fract(f + .25))*clamp(1.5 - pxm*30., 0., 1.); rough = .5; }
  else if(mt == 6){ float f = fract(vQ.y/.055); tilt.y = (f - .5)*.9*clamp(1.4 - pxm*30., 0., 1.); alb *= 1. - .5*smoothstep(.25, .0, f)*clamp(1.4 - pxm*30., 0., 1.); rough = .6; }
  else if(mt == 8){ float f = fract(vQ.x/.4); alb *= 1. - .5*smoothstep(.08, 0., min(f, 1. - f))*clamp(.06/pxm, 0., 1.); rough = .85; }
  else if(mt == 9){ alb = mix(alb, vec3(.62,.60,.55)*(.8 + .3*gr.b), step(.5, fract(vQ.x/.34))); rough = .9; }
  float wash = smoothstep(.35, .8, texture2D(cNoise, vec2(vQ.x/3.7 + k0.z, vW.y/40.)).r); if(mt != 9 && mt != 7) alb *= 1. - .22*wash*step(ab.y, .5)*(mt == 1 ? .4 : 1.); if(mt > 1 && mt < 5 && vL.y > .5) alb *= .62;      // rain marks on the front, dirt on top
  diffuseColor.rgb = max(alb, vec3(.004));
`;
const AXES = `vec3 N0 = normalize(normal), up0 = (viewMatrix*vec4(0., 1., 0., 0.)).xyz, T0 = (viewMatrix*vec4(vT, 0.)).xyz, O0 = (viewMatrix*vec4(vOut, 0.)).xyz; vec3 A0 = ab.x > max(ab.y, ab.z) ? O0 : T0, B0 = ab.y > .7 ? O0 : up0; normal = normalize(N0 + A0*tilt.x + B0*tilt.y); gAO = ao; gOut = vOut;`;

export class Parts extends THREE.Group {
  constructor(q) {
    super(); this.sets = new Map(); this.eye = new THREE.Vector3(1e9, 0, 0); this.look = new THREE.Vector3(); this.tick = 0; const reach = q.steps > 11 ? 1.25 : q.steps > 6 ? .85 : q.steps ? .7 : .5, room = q.steps > 6 ? 1 : .5; this.far = FAR.map((f) => f * reach); this.shade = 78;
    const tall = { value: 1080 }; this.mat = material('parts', { roughness: .8 }, { broken: true, uniforms: { uTall: tall }, vpars: PARS, vertex: { '!beginnormal_vertex': 'vec3 objectNormal; vec3 place = part(position, normal, objectNormal);', '!begin_vertex': 'vec3 transformed = place;', project_vertex: 'vW = (modelMatrix*vec4(transformed, 1.)).xyz;' },
      fragment: { clipping_planes_pars_fragment: 'varying vec3 vQ, vL, vW; flat varying vec4 vM; flat varying vec3 vOut, vT; varying float vAo; flat varying float vBar;', map_fragment: LOOK, roughnessmap_fragment: 'roughnessFactor = rough;', normal_fragment_maps: AXES } });
    const depth = material('partsdepth', { depthPacking: THREE.RGBADepthPacking }, { depth: true, uniforms: { uTall: tall }, defines: { SHADE: '' }, vpars: PARS, vertex: { '!begin_vertex': 'vec3 objectNormal; vec3 transformed = part(position, normal, objectNormal);' }, fragment: { clipping_planes_pars_fragment: 'varying vec3 vQ, vL; flat varying vec4 vM; flat varying float vBar;', '!map_fragment': `int mt = int(vM.w + .5); if(mt >= 16) mt -= 16; ${CUT}` } });
    this.kits = kit().map((S, k) => { const g = S.geometry(this.far[k]), n = Math.round([26000, 26000, 7000, 2500, 5000, 3000, 3000, 400, 900, 900][k] * room), at = (name, A, s) => { const a = new THREE.InstancedBufferAttribute(new A(n * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; }, m = new THREE.Mesh(g, this.mat); m.at = [at('iA', Int16Array, 4), at('iB', Int16Array, 4), at('iC', Uint8Array, 4)]; m.room = n; g.instanceCount = 0; m.near = 0; m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true; if (q.steps) { m.castShadow = true; m.customDepthMaterial = depth; m.onBeforeShadow = () => { g.instanceCount = m.near; }; m.onAfterShadow = () => { g.instanceCount = m.all; }; } m.onBeforeRender = (r) => { tall.value = r.getRenderTarget()?.height || r.domElement.height; }; m.all = 0; m.visible = false; this.add(m); return m; });
  }
  // the parts of one square of the map, as Rows.pack() gave them
  sow(k, set) { if (set?.a.length) { this.sets.set(k, set); this.dirty = true; } }
  mow(k) { if (this.sets.delete(k)) this.dirty = true; }
  update(camera, H) {
    const eye = camera.position, dir = V.set(-camera.matrixWorld.elements[8], -camera.matrixWorld.elements[9], -camera.matrixWorld.elements[10]); if (!this.dirty && (++this.tick % 4 || eye.distanceToSquared(this.eye) < .5 && dir.dot(this.look) > .9998)) return; this.dirty = false; this.eye.copy(eye); this.look.copy(dir);
    const ox = Math.round(eye.x / 8) * 8, oz = Math.round(eye.z / 8) * 8, { far, kits, shade } = this, list = [], most = Math.max(...far); for (const s of this.sets.values()) { if (Math.abs(s.x - eye.x) > most + 300 || Math.abs(s.z - eye.z) > most + 300) continue; const c = s.cells, W = KITS + 5; for (let o = 0; o < c.length; o += W) { const x = c[o], z = c[o + 1], d = Math.hypot(x - eye.x, z - eye.z) - 23; if (d > most || !inFrustum(x, (c[o + 2] + c[o + 3]) / 2, z, 28 + (c[o + 3] - c[o + 2]) / 2) || d > 40 && !H.sees(x, z, 23, c[o + 3])) continue; list.push([d, s, o]); } }
    list.sort((a, b) => a[0] - b[0]); for (let k = 0; k < KITS; k++) {
      const m = kits[k], [A, B, C] = m.at, a = A.array, b = B.array, c = C.array, reach = far[k]; let n = 0; m.near = 0;
      for (const [d, s, o] of list) { if (d > reach) break; if (d < shade) m.near = -1; else if (m.near < 0) m.near = n; const from = s.cells[o + 4 + k], to = s.cells[o + 5 + k], sx = Math.round((s.x - ox) * 100), sz = Math.round((s.z - oz) * 100), ex = (eye.x - s.x) * 100, ez = (eye.z - s.z) * 100, P = s.a, Q = s.c, r2 = (reach * 100) ** 2;
        for (let i = from; i < to && n < m.room; i++) { const p = i * 8, x = P[p], z = P[p + 2], g = P[p + 3] >> 6 & 1023, X = ex - x, Z = ez - z; if (X * X + Z * Z > r2 && P[p + 4] < 1500 || Q[i * 4 + 3] < 16 && P[p + 6] < 60 && X * SIN[g] - Z * COS[g] < -40) continue; const w = n * 4, t = i * 4; a[w] = x + sx; a[w + 1] = P[p + 1]; a[w + 2] = z + sz; a[w + 3] = P[p + 3]; b[w] = P[p + 4]; b[w + 1] = P[p + 5]; b[w + 2] = P[p + 6]; b[w + 3] = P[p + 7]; c[w] = Q[t]; c[w + 1] = Q[t + 1]; c[w + 2] = Q[t + 2]; c[w + 3] = Q[t + 3]; n++; } }
      if (m.near < 0) m.near = n; for (const t of m.at) { t.clearUpdateRanges(); t.addUpdateRange(0, n * 4); t.needsUpdate = true; } m.all = m.geometry.instanceCount = n; m.visible = n > 0; m.position.set(ox, 0, oz); m.updateMatrix(); m.matrixWorldNeedsUpdate = true;
    }
  }
}
const V = new THREE.Vector3(), SIN = Float32Array.from({ length: 1024 }, (_, i) => Math.sin(i / 1024 * 2 * Math.PI)), COS = Float32Array.from({ length: 1024 }, (_, i) => Math.cos(i / 1024 * 2 * Math.PI));
