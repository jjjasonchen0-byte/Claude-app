// Advert 3's toy Sydney: the real city (OpenFreeMap's buildings, streets and water, the app's own base map) as
// a sunny model, with the Harbour Bridge and the Opera House, and four friends travelling their real routes.
// Everything is a function of the film frame, so any frame can be drawn on its own.
import * as THREE from 'three';

THREE.ColorManagement.enabled = false;
export const U = {
  uY: { value: 1.25 }, uBank: { value: 1 }, uSunDir: { value: new THREE.Vector3() }, uTime: { value: 0 },
  uSky: { value: new THREE.Color(0.72, 0.755, 0.815) }, uSunC: { value: new THREE.Color(0.345, 0.305, 0.205) },
  uFog: { value: new THREE.Color('#e6f0fa') }, uFogD: { value: new THREE.Vector2(6000, 26000) }, uFlat: { value: 0 }, uWater: { value: new THREE.Color('#a6d2f5') },
  uBr: { value: new THREE.Vector4() }, uMap: { value: 0 },
};
const COMMON = /* glsl */`
uniform float uY, uTime, uFlat, uMap; uniform vec3 uSunDir, uSky, uSunC, uFog, uWater; uniform vec2 uFogD;
uniform sampler2D tLight; uniform vec4 uTile; uniform vec4 uBr;
vec2 lightAt(vec2 xz){ vec2 l = texture2D(tLight, clamp((xz - uTile.xy) / uTile.z, 0.001, 0.999)).rg; l.y = mix(.56, 1.0, l.y); return mix(l, vec2(1.0), uFlat); }
// the Harbour Bridge's own shadow on the water and the shore, worked out (deck and arches against the sun)
float bridgeShadow(vec3 p){
  vec2 a = uBr.xy, d = uBr.zw - a; float L = length(d); d /= L; vec2 n = vec2(-d.y, d.x);
  float s = 1.0; vec3 sd = uSunDir;
  float t = (52.0 * uY - p.y) / sd.y; vec2 q = p.xz + sd.xz * t - a; float u = dot(q, d), v = dot(q, n);
  s *= 1.0 - 0.9 * smoothstep(34.0, 29.0, abs(v)) * smoothstep(-340.0, -300.0, u - L*.5) * smoothstep(340.0, 300.0, u - L*.5);
  for (int i = 0; i < 2; i++) { float vv = i == 0 ? -20.0 : 20.0; float tt = (vv - dot(p.xz - a, n)) / dot(sd.xz, n); if (tt > 0.0) { vec3 h = p + sd * tt; float x = (dot(h.xz - a, d) - L * .5) / 251.0; float y = h.y / uY; float top = 134.0 - 77.0 * x * x, bot = 118.0 * (1.0 - x * x) + 8.0; if (abs(x) < 1.0) s *= 1.0 - 0.22 * smoothstep(-4.0, 3.0, y - bot) * smoothstep(4.0, -3.0, y - top); } }
  return mix(s, 1.0, uFlat);
}
vec3 fogged(vec3 c, float d){ float f = smoothstep(uFogD.x, uFogD.y, d); vec2 e = abs(vW.xz - vec2(-850.0, 366.0)) / vec2(10150.0, 11170.0); f = max(f, smoothstep(.70, .985, max(e.x, e.y)) * (1.0 - uMap)); return mix(c, uFog, f * f * (3.0 - 2.0 * f)); }
`;
const VS = (body = '') => `varying vec3 vW; varying vec3 vC; varying vec3 vN; varying float vD; attribute vec3 aC; attribute vec3 aN; ${COMMON.split('uniform sampler2D')[0]}
void main(){ vec3 p = position; ${body} vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vC = aC; vN = aN; vec4 v = viewMatrix * w; vD = -v.z; gl_Position = projectionMatrix * v; }`;
const mat = (vs, fs, extra = {}, tile) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: `precision highp float; varying vec3 vW; varying vec3 vC; varying vec3 vN; varying float vD; ${COMMON} ${fs}`, uniforms: { ...U, ...(tile || {}) }, ...extra });

const GROUND = `void main(){ vec2 l = lightAt(vW.xz); l.x *= bridgeShadow(vec3(vW.x, 0.0, vW.z)); vec3 c = vC * (uSky * l.y + uSunC * l.x); c = mix(c, vC, uFlat); gl_FragColor = vec4(fogged(c, vD), 1.0); }`;
const WATER = `
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
void main(){
  vec2 l = lightAt(vW.xz); float bs = bridgeShadow(vW); l.x *= bs;
  vec3 base = uWater;
  float px = vD / 2600.0; // metres a pixel covers here
  vec2 q = vW.xz; float t = uTime;
  float a = ns(q / 90.0 + vec2(t * .10, -t * .07)) , b = ns(q / 34.0 + vec2(-t * .22, t * .16)), c = ns(q / vec2(13.0, 9.0) + vec2(t * .5, t * .35));
  float k2 = 1.0 - smoothstep(4.0, 22.0, px * 4.0), k3 = 1.0 - smoothstep(1.2, 7.0, px * 3.0);
  float w = (a - .5) * .075 + (b - .5) * .07 * k2 + (c - .5) * .06 * k3;
  float ridge = smoothstep(.22, .0, abs(b - c) ) * smoothstep(.55, .85, a) * k3 * .8; // thin light lines, like a model's painted ripples
  vec3 V = normalize(cameraPosition - vW); float fr = pow(1.0 - max(V.y, 0.0), 3.0);
  vec3 col = base * (1.0 + w) + vec3(.10, .08, .05) * ridge;
  col = mix(col, mix(uFog, vec3(1.0), .3), fr * .6);
  vec3 lit = col * mix(vec3(.74, .80, .88), vec3(1.0), .25 * l.y + .75 * l.x);
  gl_FragColor = vec4(fogged(mix(lit, base, uFlat), vD), 1.0);
}`;
const BANK = `void main(){ float y = clamp(-vW.y / 12.0, 0.0, 1.0); vec3 c = mix(vec3(.93,.89,.80), vec3(.70,.74,.76), y); gl_FragColor = vec4(fogged(c * .92, vD), 1.0); }`;
const BUILD = `
void main(){
  vec3 n = normalize(vN); float y = vW.y / uY; vec3 c;
  if (n.y > .5) { vec2 l = lightAt(vW.xz); c = vC * (uSky * l.y + uSunC * l.x) * .955; }
  else {
    vec2 g = lightAt(vW.xz + n.xz * 4.0); float up = smoothstep(0.0, 46.0, y);
    float sun = max(0.0, dot(n, uSunDir)) * 1.18 * mix(g.x, 1.0, up * .8); float sky = mix(g.y * .92, 1.06, up);
    c = vC * (uSky * sky + uSunC * sun);
    // floors and windows, where there is room on screen to draw them
    float fl = y / 3.9, al = dot(vW.xz, vec2(-n.z, n.x)) / 4.2; float kf = 1.0 - smoothstep(.18, .5, fwidth(fl)), ka = 1.0 - smoothstep(.18, .5, fwidth(al));
    float win = smoothstep(.22, .30, fract(fl)) * smoothstep(.92, .84, fract(fl)) * mix(1.0, smoothstep(.14, .22, fract(al)) * smoothstep(.94, .86, fract(al)), ka);
    c = mix(c, c * vec3(.80, .87, .95), win * kf * .75 * step(1.0, y));
    c *= mix(.86, 1.0, smoothstep(0.0, 9.0, y));
  }
  gl_FragColor = vec4(fogged(c, vD), 1.0);
}`;
const PLAIN = `void main(){ vec3 n = normalize(vN); if (dot(n, cameraPosition - vW) < 0.0) n = -n; float s = max(0.0, dot(n, uSunDir)); float k = .5 + .5 * n.y; vec3 c = vC * (uSky * (.76 + .28 * k) + uSunC * s * 1.35); gl_FragColor = vec4(fogged(c, vD), 1.0); }`;

/** Simple solid shapes with colours, gathered into one mesh. */
class Solid {
  constructor() { this.p = []; this.n = []; this.c = []; }
  geo(g, col, m) { const q = g.index ? g.toNonIndexed() : g; if (m) q.applyMatrix4(m); q.computeVertexNormals(); const P = q.attributes.position.array, N = q.attributes.normal.array, c = new THREE.Color(col); for (let i = 0; i < P.length; i += 3) { this.p.push(P[i], P[i + 1], P[i + 2]); this.n.push(N[i], N[i + 1], N[i + 2]); this.c.push(c.r, c.g, c.b); } return this; }
  box(x, y, z, w, h, d, col, ry = 0) { const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z); return this.geo(new THREE.BoxGeometry(w, h, d), col, m); }
  /** A box with softened edges lengthways (x). */
  pill(x, y, z, w, h, d, r, col) { const s = new THREE.Shape(); const a = -w / 2, b = -d / 2; s.moveTo(a + r, b); s.lineTo(a + w - r, b); s.quadraticCurveTo(a + w, b, a + w, b + r); s.lineTo(a + w, b + d - r); s.quadraticCurveTo(a + w, b + d, a + w - r, b + d); s.lineTo(a + r, b + d); s.quadraticCurveTo(a, b + d, a, b + d - r); s.lineTo(a, b + r); s.quadraticCurveTo(a, b, a + r, b); const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 5 }); return this.geo(g, col, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(x, y, z)); }
  cyl(x, y, z, r, h, col, m2, r2 = r, seg = 18) { const m = new THREE.Matrix4().setPosition(x, y, z); if (m2) m.multiply(m2); return this.geo(new THREE.CylinderGeometry(r2, r, h, seg), col, m); }
  beam(a, b, t, col, t2 = t) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize()); return this.geo(new THREE.BoxGeometry(L, t2, t), col, new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))); }
  /** A triangle on a ball about `o`: lit smoothly. */
  ball(a, b, c, col, o) { const k = new THREE.Color(col); for (const q of [a, b, c]) { this.p.push(...q); const n = new THREE.Vector3(q[0] - o.x, q[1] - o.y, q[2] - o.z).normalize(); this.n.push(n.x, n.y, n.z); this.c.push(k.r, k.g, k.b); } return this; }
  tri(a, b, c, col) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); return this.geo(g, col); }
  mesh(m) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('aN', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(this.c, 3)); const o = new THREE.Mesh(g, m); o.frustumCulled = false; return o; }
}
const solidMat = () => mat(`varying vec3 vW; varying vec3 vC; varying vec3 vN; varying float vD; attribute vec3 aC; attribute vec3 aN;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vC = aC; vN = mat3(modelMatrix) * aN; vec4 v = viewMatrix * w; vD = -v.z; gl_Position = projectionMatrix * v; }`, PLAIN, { side: THREE.DoubleSide });

// ------------------------------------------------------------------ the landmarks
export const BR = { a: [-1498.5, -312.8], b: [-1175.9, -938.4], south: [-1640, -35], north: [-1066, -1152] };
/** The height of the deck, so far along from the middle. */
const deckY = (u) => { const a = Math.abs(u); return a < 352 ? 52 : a < 590 ? 52 - (a - 352) / 238 * 47 : 0; };
function harbourBridge() {
  const s = new Solid(), steel = '#8f9ba6', steel2 = '#a3aeb8', stone = '#efe6d3', road = '#dfe3e6';
  const A = new THREE.Vector2(...BR.a), B = new THREE.Vector2(...BR.b), d = B.clone().sub(A).normalize(), n = new THREE.Vector2(-d.y, d.x), M = A.clone().add(B).multiplyScalar(0.5);
  const P = (u, y, v) => [M.x + d.x * u + n.x * v, y, M.y + d.y * u + n.y * v];
  const S = 251, top = (x) => 134 - 77 * x * x, bot = (x) => 118 * (1 - x * x) + 8, N = 28;
  for (const v of [-20, 20]) {
    for (let i = 0; i < N; i++) { const a = -1 + 2 * i / N, b = -1 + 2 * (i + 1) / N;
      s.beam(P(a * S, top(a), v), P(b * S, top(b), v), 4.4, steel, 4.4); s.beam(P(a * S, bot(a), v), P(b * S, bot(b), v), 5, steel, 5);
      s.beam(P(a * S, bot(a), v), P(a * S, top(a), v), 2.2, steel2); s.beam(i < N / 2 ? P(a * S, top(a), v) : P(a * S, bot(a), v), i < N / 2 ? P(b * S, bot(b), v) : P(b * S, top(b), v), 2, steel2);
      if (bot(a) > 54) s.beam(P(a * S, 52, v), P(a * S, bot(a), v), 1.5, steel2); }
  }
  for (let i = 0; i <= N; i += 2) { const a = -1 + 2 * i / N; s.beam(P(a * S, top(a), -20), P(a * S, top(a), 20), 1.8, steel2); if (i < N) s.beam(P(a * S, top(a), -20), P((a + 4 / N) * S, top(a + 4 / N), 20), 1.3, steel2); }
  // the deck, and the approaches coming down to the ground at either end
  const deck = [[-590, 5], [-352, 52], [352, 52], [590, 5]];
  for (let i = 0; i < 3; i++) { const [a, ya] = deck[i], [b, yb] = deck[i + 1]; s.beam(P(a, ya - 2, 0), P(b, yb - 2, 0), 62, road, 5); s.beam(P(a, ya + 1.2, -27), P(b, yb + 1.2, -27), 7, '#ffffff', 1.2); s.beam(P(a, ya + 1.2, 2), P(b, yb + 1.2, 2), 18, '#ffffff', 1.2); for (const v of [-31, 31]) s.beam(P(a, ya + 2.4, v), P(b, yb + 2.4, v), 1.2, steel, 4); }
  for (const u of [-520, -470, -420, -370, -330, -295, 295, 330, 370, 420, 470, 520]) for (const v of [-18, 18]) s.beam(P(u, 0, v), P(u, deckY(u) - 4, v), 5, stone);
  // the four pylons
  const ry = Math.atan2(-d.y, d.x);
  for (const u of [-268, 268]) for (const v of [-44, 44]) { const [x, , z] = P(u, 0, v); s.box(x, 22, z, 26, 44, 20, stone, ry); s.box(x, 62, z, 21, 44, 15, stone, ry); s.box(x, 85, z, 23.5, 3, 17.5, '#f8f1e2', ry); s.box(x, 88, z, 15, 4, 10, stone, ry); }
  return s;
}
export const OPERA = [-896.7, -135.8];
function operaHouse() {
  const s = new Solid(), yaw = 0.18; // the halls look north, a little east
  const f = new THREE.Vector2(Math.sin(yaw), -Math.cos(yaw)), r = new THREE.Vector2(Math.cos(yaw), Math.sin(yaw));
  const P = (F, R, y) => new THREE.Vector3(OPERA[0] + f.x * F + r.x * R, y, OPERA[1] + f.y * F + r.y * R);
  const slab = (F0, F1, R0, R1, y0, y1, col) => { const c = P((F0 + F1) / 2, (R0 + R1) / 2, (y0 + y1) / 2); s.box(c.x, c.y, c.z, R1 - R0, y1 - y0, F1 - F0, col, -yaw); };
  slab(-112, 106, -72, 70, -12, 2.5, '#f3eadb'); slab(-98, 92, -58, 58, 2.5, 13.5, '#e9d9c0'); slab(-99, 93, -59, 59, 13.5, 15, '#f7eedf'); slab(-84, 78, -50, 50, 15, 17, '#f3e8d6');
  for (let i = 0; i < 9; i++) slab(-98 - (i + 1) * 4.2, -98 - i * 4.2, -46, 46, 2, 14.2 - i * 1.35, i % 2 ? '#f6eddd' : '#ecdfca'); // the great steps
  for (const R of [-58.2, 58.2]) slab(-58, 84, R - .25, R + .25, 7.2, 9.6, '#93a0ae'); slab(92, 92.5, -50, 50, 7.2, 9.6, '#93a0ae');
  // one shell: a pair of spherical triangles leaning together (rear point, mouth's foot, tip), its mouth glazed
  const shell = (F, R, len, h, w, dir, col = '#ffffff') => {
    const y0 = 17, rear = P(F, R, y0), tip = P(F + dir * len * 1.08, R, y0 + h), N = 14;
    for (const sd of [-1, 1]) {
      const foot = P(F + dir * len * 0.70, R + sd * w, y0);
      const a = rear, b = foot, c = tip, rad = Math.max(h * 1.2, a.distanceTo(c) * .62, a.distanceTo(b) * .62, b.distanceTo(c) * .62);
      const ab = b.clone().sub(a), ac = c.clone().sub(a), nn = ab.clone().cross(ac), to = ac.clone().multiplyScalar(ab.lengthSq()).sub(ab.clone().multiplyScalar(ac.lengthSq())).cross(nn).multiplyScalar(-1 / (2 * nn.lengthSq()));
      const cc = a.clone().add(nn.clone().cross(ab).multiplyScalar(ac.lengthSq()).add(ac.clone().cross(nn).multiplyScalar(ab.lengthSq())).multiplyScalar(1 / (2 * nn.lengthSq()))); void to;
      const rc = cc.distanceTo(a), hh = Math.sqrt(Math.max(0, rad * rad - rc * rc)); const u = nn.normalize(); const inward = P(F + dir * len * .5, R, y0).sub(cc); const sg = u.dot(inward) > 0 ? 1 : -1; const o = cc.clone().add(u.multiplyScalar(sg * hh));
      const at = (i, j) => { const q = a.clone().multiplyScalar(1 - (i + j) / N).add(b.clone().multiplyScalar(i / N)).add(c.clone().multiplyScalar(j / N)); return q.sub(o).setLength(rad).add(o).toArray(); };
      for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) { s.ball(at(i, j), at(i + 1, j), at(i, j + 1), col, o); if (i + j < N - 1) s.ball(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), col, o); }
      const back = P(F + dir * len * .62, R, y0), inn = P(F + dir * len * .5, R, y0 + h * .3); for (let q = 0; q < N; q++) { const e = (k) => new THREE.Vector3(...at(N - k, k)).lerp(inn, .05).toArray(); s.tri(back.toArray(), e(q), e(q + 1), '#9db3c6'); } s.tri(back.toArray(), at(0, N), P(F + dir * len * .6, R, y0 + h * .5).toArray(), '#9db3c6');
    }
  };
  for (const [R, k] of [[-26, 1], [25, 0.85]]) { shell(-46, R, 62 * k, 58 * k, 24 * k, 1); shell(-8, R, 52 * k, 45 * k, 21 * k, 1); shell(26, R, 42 * k, 31 * k, 17 * k, 1); shell(-22, R, 50 * k, 36 * k, 20 * k, -1); }
  shell(-92, -44, 24, 17, 9, 1); shell(-82, -44, 20, 13, 8, -1);
  return s;
}

// ------------------------------------------------------------------ the friends' rides (x forwards, metres)
export const WHO = { you: '#007aff', ryan: '#ff9500', jake: '#34c759', emily: '#af52de' };
function ferry(col) {
  const s = new Solid(); const hull = (L, B, y0, y1, c, flare = 1) => { const sh = new THREE.Shape(); const N = 24; for (let i = 0; i <= N; i++) { const t = -1 + 2 * i / N; const w = B / 2 * Math.pow(1 - Math.pow(Math.abs(t), 3.2), .62); if (!i) sh.moveTo(t * L / 2, 0); else sh.lineTo(t * L / 2, w); } for (let i = N; i >= 0; i--) { const t = -1 + 2 * i / N; sh.lineTo(t * L / 2, -B / 2 * Math.pow(1 - Math.pow(Math.abs(t), 3.2), .62)); } const g = new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false }); s.geo(g, c, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, y0, 0)); void flare; };
  hull(70, 15, -2, 3.2, col); hull(71, 15.6, 3.2, 4.0, '#ffffff'); hull(66, 14.4, 4.0, 7.2, '#fffaf0'); hull(67, 15, 7.2, 7.8, '#ffffff'); hull(56, 13, 7.8, 10.8, '#fffaf0'); hull(58, 13.8, 10.8, 11.4, '#ffffff');
  for (const y of [4.7, 8.5]) for (const z of [-1, 1]) for (let x = -22; x <= 22; x += 4.4) s.box(x, y + .8, z * (y > 6 ? 6.45 : 7.1), 2.9, 1.5, .5, '#8fb4cf');
  for (const x of [-19, 19]) { s.pill(x, 11.4, 0, 9, 3.6, 7.5, 1.6, '#ffffff'); s.box(x, 13.6, 0, 9.3, 1.3, 7.8, '#8fb4cf'); s.pill(x, 15, 0, 10, .7, 8.4, 1.6, col); }
  s.cyl(0, 15.4, 0, 2.5, 8, col, null, 2.2); s.cyl(0, 19.2, 0, 2.3, 1.4, '#ffffff'); s.cyl(-33, 9, 0, .35, 12, '#ffffff'); s.cyl(33, 9, 0, .35, 12, '#ffffff');
  return s;
}
function bus(col) {
  const s = new Solid(); s.pill(0, .9, 0, 12.4, 2.6, 2.9, .5, col); s.pill(0, 2.0, 0, 12.5, .95, 2.98, .5, '#38475a'); s.pill(0, 3.0, 0, 12.4, .5, 2.9, .5, '#ffffff'); s.pill(-1, 3.5, 0, 6, .3, 1.8, .4, '#f2f2f7');
  for (const x of [-3.9, 3.7]) for (const z of [-1.28, 1.28]) s.cyl(x, .62, z, .62, .5, '#2b2f36', new THREE.Matrix4().makeRotationX(Math.PI / 2));
  s.box(6.2, 1.3, 0, .15, .35, 2.2, '#fff3c4'); return s;
}
function tramCar(col, end) {
  const s = new Solid(); s.pill(0, .5, 0, 10.4, 2.9, 2.8, end ? 1.1 : .25, '#ffffff'); s.pill(0, 1.75, 0, 10.5, 1.1, 2.9, end ? 1.1 : .25, '#38475a'); s.pill(0, .5, 0, 10.5, .85, 2.9, end ? 1.1 : .25, col); s.pill(0, 3.4, 0, 8.4, .45, 2.1, .4, '#e5e8ee'); return s;
}
function bike(col) {
  const s = new Solid(), T = (x) => s.geo(new THREE.TorusGeometry(.36, .055, 8, 26), '#2b2f36', new THREE.Matrix4().setPosition(x, .4, 0)); T(-.55); T(.55);
  const b = (a, c, t = .07, k = col) => s.beam([...a, 0], [...c, 0], t, k); b([-.55, .4], [-.05, .42]); b([-.05, .42], [-.2, .95]); b([-.05, .42], [.42, .92]); b([-.2, .88], [.42, .92]); b([.42, 1.06], [.55, .4]); b([-.55, .4], [-.2, .88]); s.beam([.42, 1.06, -.26], [.42, 1.06, .26], .06, '#2b2f36'); s.box(-.22, .98, 0, .28, .07, .16, '#2b2f36');
  s.beam([-.2, 1.02, 0], [.12, 1.55, 0], .34, '#ffffff', .30); s.beam([.1, 1.48, -.16], [.4, 1.1, -.2], .1, '#ffffff'); s.beam([.1, 1.48, .16], [.4, 1.1, .2], .1, '#ffffff'); s.beam([-.15, 1, -.1], [.1, .62, -.12], .14, '#38475a'); s.beam([.1, .62, -.12], [-.05, .3, -.12], .12, '#38475a'); s.beam([-.15, 1, .1], [.16, .78, .12], .14, '#38475a'); s.beam([.16, .78, .12], [.02, .5, .12], .12, '#38475a');
  s.geo(new THREE.SphereGeometry(.17, 16, 12), '#f2c9a8', new THREE.Matrix4().setPosition(.24, 1.76, 0)); s.geo(new THREE.SphereGeometry(.2, 16, 10, 0, 7, 0, 1.6), col, new THREE.Matrix4().setPosition(.23, 1.79, 0)); return s;
}
function sailboat(h) { const s = new Solid(); s.pill(0, -.4, 0, 11, 1.6, 3.2, 1.5, '#ffffff'); s.cyl(0, 8, 0, .14, 15, '#c9ced6'); s.tri([.5, 1.8, 0], [.5, 15, .1], [5.2, 1.8, .9], '#ffffff'); s.tri([-.4, 1.8, 0], [-.4, 14, .2], [-5.4, 1.8, 1.4], h > .7 ? '#ffd9a8' : h > .45 ? '#bfe0ff' : '#ffffff'); return s; }

// ------------------------------------------------------------------ a route: its line, its height, where along it
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
class Route {
  constructor(legs, opt) {
    let pts = []; this.marks = []; let L = 0;
    for (const l of legs) { const from = L; for (const q of l.pts) { const p = pts[pts.length - 1]; if (p) { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < 1) continue; L += d; } pts.push([q[0], q[1], L]); } this.marks.push({ mode: l.mode, from, to: L }); }
    this.L = L; // re-drawn with its corners rounded, every 10 m
    const at = (s) => { let i = 1; while (i < pts.length - 1 && pts[i][2] < s) i++; const a = pts[i - 1], b = pts[i], t = Math.min(1, Math.max(0, (s - a[2]) / (b[2] - a[2] || 1))); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    const n = Math.round(L / 10), R = opt.round || 26; this.p = [];
    for (let i = 0; i <= n; i++) { const s = L * i / n; let x = 0, z = 0, w = 0; for (let k = -4; k <= 4; k++) { const q = at(Math.min(L, Math.max(0, s + k * R / 4))), g = Math.exp(-k * k / 7); x += q[0] * g; z += q[1] * g; w += g; } const e = Math.min(1, s / R, (L - s) / R), q0 = at(s); this.p.push([x / w * e + q0[0] * (1 - e), z / w * e + q0[1] * (1 - e), s]); }
    this.y = this.p.map(([x, z]) => opt.y(x, z));
  }
  at(s) { const n = this.p.length - 1, f = Math.min(1, Math.max(0, s / this.L)) * n, i = Math.min(n - 1, Math.floor(f)), t = f - i, a = this.p[i], b = this.p[i + 1]; return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, y: this.y[i] + (this.y[i + 1] - this.y[i]) * t }; }
  head(s, d = 14) { const a = this.at(Math.max(0, s - d)), b = this.at(Math.min(this.L, s + d)); return Math.atan2(-(b.z - a.z), b.x - a.x); }
  tube(col) {
    const N = this.p.length, K = 8, P = [], D = [], S = [], ix = [];
    for (let i = 0; i < N; i++) { const a = this.p[Math.max(0, i - 1)], b = this.p[Math.min(N - 1, i + 1)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; for (let k = 0; k < K; k++) { const q = k / K * 2 * Math.PI; P.push(this.p[i][0], this.y[i], this.p[i][1]); D.push(nx * Math.cos(q), Math.sin(q), nz * Math.cos(q)); S.push(this.p[i][2]); } if (i) for (let k = 0; k < K; k++) { const a0 = (i - 1) * K + k, a1 = (i - 1) * K + (k + 1) % K, b0 = i * K + k, b1 = i * K + (k + 1) % K; ix.push(a0, b0, a1, a1, b0, b1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(D, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(ix);
    this.u = { uHead: { value: 0 }, uCol: { value: new THREE.Color(col) }, uA: { value: 1 }, uK: { value: 0.0024 } };
    const vs = (grow) => `attribute vec3 aD; attribute float aS; varying float vS; varying vec3 vN; varying float vD; uniform float uY, uK; void main(){ vec4 c = viewMatrix * vec4(position.x, position.y * uY, position.z, 1.0); float r = max(2.6, -c.z * uK) * ${grow.toFixed(2)}; vec3 p = vec3(position.x, position.y * uY + r * .6, position.z) + aD * r; vec4 v = viewMatrix * vec4(p, 1.0); v.xyz *= 1.0 - .10 * smoothstep(1800.0, 5000.0, -c.z); vS = aS; vN = aD; vD = -v.z; gl_Position = projectionMatrix * v; }`;
    const fs = (white, ghost) => `precision highp float; varying float vS; varying vec3 vN; varying float vD; uniform float uHead, uA; uniform vec3 uCol; void main(){ if (vS > uHead) discard; vec3 c = ${white ? 'vec3(1.0)' : 'uCol * (.90 + .16 * vN.y)'}; gl_FragColor = vec4(c, uA * ${ghost ? '.42' : '1.0'}); }`;
    const mk = (white, ghost, o) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...this.u, uY: U.uY }, vertexShader: vs(white ? 1.62 : 1), fragmentShader: fs(white, ghost), transparent: true, side: white ? THREE.BackSide : THREE.FrontSide, depthWrite: !ghost, depthFunc: ghost ? THREE.GreaterDepth : THREE.LessEqualDepth })); m.renderOrder = o; m.frustumCulled = false; return m; };
    return [mk(false, true, 40), mk(true, false, 41), mk(false, false, 42)];
  }
}

// ------------------------------------------------------------------ the city
export async function build(base, { trees = true, skip = () => false } = {}) {
  const scene = new THREE.Scene(); scene.background = null;
  const idx = await (await fetch(`${base}/city/index.json`)).json(), routes = await (await fetch(`${base}/routes.json`)).json(), sun = await (await fetch(`${base}/sun.json`)).json();
  U.uSunDir.value.set(...sun).normalize(); U.uBr.value.set(...BR.a, ...BR.b);
  const load = (u) => new THREE.TextureLoader().loadAsync(u);
  const ST = { stencilWrite: true, stencilRef: 1 }; const white = null; void white;
  const treeGeo = new THREE.IcosahedronGeometry(1, 0).toNonIndexed(); treeGeo.computeVertexNormals();
  await Promise.all(idx.tiles.filter((t) => !skip(t)).map(async (t) => {
    const [buf, tex] = await Promise.all([fetch(`${base}/city/${t.name}.bin`).then((r) => r.arrayBuffer()), load(`${base}/city/${t.name}.png`)]);
    tex.flipY = false; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 4; tex.needsUpdate = true;
    const tile = { tLight: { value: tex }, uTile: { value: new THREE.Vector4(t.x0, t.z0, t.size, 0) } };
    const A = (k, T) => { const [o, n] = t.parts[k]; return new T(buf, o, n); };
    const geo = (p, c, n) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(A(p, Float32Array), 3)); if (c) g.setAttribute('aC', new THREE.BufferAttribute(A(c, Uint8Array), 3, true)); if (n) { const [, cnt] = t.parts[n]; void cnt; g.setAttribute('aN', n === 'hn' ? new THREE.BufferAttribute(A(n, Int8Array), 3, true) : new THREE.BufferAttribute(A(n, Float32Array), 3)); } g.boundingSphere = new THREE.Sphere(new THREE.Vector3(t.x0 + t.size / 2, 60, t.z0 + t.size / 2), t.size * .78); return g; };
    const add = (g, m, order) => { const o = new THREE.Mesh(g, m); o.renderOrder = order; scene.add(o); return o; };
    if (t.parts.wp[1]) add(geo('wp'), mat(VS(), 'void main(){ gl_FragColor = vec4(1.0); }', { colorWrite: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide, ...ST, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp }, tile), 1);
    add(geo('gp', 'gc'), mat(VS(), GROUND, { depthWrite: false, depthTest: false, side: THREE.DoubleSide, ...ST, stencilFunc: THREE.NotEqualStencilFunc }, tile), 2);
    const wg = new THREE.PlaneGeometry(t.size, t.size, 1, 1).rotateX(-Math.PI / 2).translate(t.x0 + t.size / 2, 0, t.z0 + t.size / 2); wg.setAttribute('aC', wg.attributes.normal); wg.setAttribute('aN', wg.attributes.normal);
    if (t.parts.wp[1]) { add(wg, mat(VS('p.y = -12.0 * uBank;').replace('uniform float uY', 'uniform float uBank, uY'), WATER, { ...ST, stencilFunc: THREE.EqualStencilFunc }, tile), 3); add(geo('kp'), mat(VS('p.y *= uBank;').replace('uniform float uY', 'uniform float uBank, uY'), BANK, { side: THREE.DoubleSide, ...ST, stencilFunc: THREE.EqualStencilFunc }, tile), 3.5); }
    if (t.parts.bp[1]) add(geo('bp', 'bc', 'bn'), mat(VS('p.y *= uY * .8;'), GROUND.replace('vC * (uSky * l.y + uSunC * l.x)', 'vC * (vN.y > .5 ? uSky * l.y + uSunC * l.x : uSky * .8)'), { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }, tile), 5);
    if (t.parts.hp[1]) add(geo('hp', 'hc', 'hn'), mat(VS('p.y *= uY;'), BUILD, { side: THREE.DoubleSide }, tile), 6);
    const tr = A('tr', Float32Array);
    if (trees && tr.length) {
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', treeGeo.attributes.position); g.setAttribute('aN', treeGeo.attributes.normal); g.setAttribute('aT', new THREE.InstancedBufferAttribute(tr, 4)); g.instanceCount = tr.length / 4; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(t.x0 + t.size / 2, 10, t.z0 + t.size / 2), t.size * .76);
      add(g, mat(`varying vec3 vW; varying vec3 vC; varying vec3 vN; varying float vD; attribute vec4 aT; attribute vec3 aN; uniform float uY; void main(){ float r = aT.z; float a = aT.w * 6.28; mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a)); vec3 q = position; q.xz = m * q.xz; vec3 p = vec3(aT.x + q.x * r * .8, max(0.0, (q.y * 1.0 + .85) * r * .85 * uY), aT.y + q.z * r * .8); vN = vec3(m * aN.xz, aN.y).xzy; vC = mix(vec3(.55, .77, .47), vec3(.70, .86, .55), fract(aT.w * 7.3)); if (aT.w > .965) vC = vec3(.80, .68, .90); vW = p; vec4 v = viewMatrix * vec4(p, 1.0); vD = -v.z; gl_Position = projectionMatrix * v; }`,
        `void main(){ vec2 l = lightAt(vW.xz); vec3 n = normalize(vN); float s = max(0.0, dot(n, uSunDir)) * mix(l.x, 1.0, .5); vec3 c = vC * (uSky * (.66 + .30 * (.5 + .5 * n.y)) + uSunC * s * 1.5); gl_FragColor = vec4(fogged(mix(c, vC, uFlat), vD), 1.0); }`, {}, tile), 7);
    }
  }));
  // landmarks
  const marks = new THREE.Group(); for (const s of [harbourBridge(), operaHouse()]) { const m = s.mesh(solidMat()); m.renderOrder = 8; marks.add(m); } scene.add(marks);
  // the friends
  const axis = { a: new THREE.Vector2(...BR.a), b: new THREE.Vector2(...BR.b) }, dir = axis.b.clone().sub(axis.a), len = dir.length(); dir.normalize(); const mid = axis.a.clone().add(axis.b).multiplyScalar(.5);
  const onBridge = (x, z) => { const q = new THREE.Vector2(x, z).sub(mid), u = q.dot(dir), v = Math.abs(-q.x * dir.y + q.y * dir.x); return v < 60 ? deckY(u) : 0; }; void len;
  // Jake rides over the Harbour Bridge (its cycleway is on the west side). The free routing service has no way over
  // it for bikes and puts them on a ferry beside it, so that stretch of his line is drawn by hand.
  const jl = routes.jake.legs[0].pts, cut = (x, z) => { let k = 0, m = 1e9; jl.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); if (d < m) { m = d; k = i; } }); return k; };
  routes.jake.legs[0].pts = [...jl.slice(0, cut(-1413, -1046) + 1), [-1330, -1100], [-1200, -1185], [-1108, -1192], [-1091, -1162], [-1631.6, -113.6], [-1632, -40], [-1570, 80], [-1500, 235], ...jl.slice(cut(-1427, 321))];
  const R = {
    you: new Route(routes.you.legs, { y: () => 3 }), emily: new Route(routes.emily.legs, { y: () => 3 }),
    jake: new Route(routes.jake.legs, { y: (x, z) => 3 + onBridge(x, z) }), ryan: new Route(routes.ryan.legs, { y: (x, z) => 2, round: 120 }),
  };
  for (const k in R) { R[k].meshes = R[k].tube(WHO[k]); R[k].meshes.forEach((m) => scene.add(m)); }
  const ride = (solids) => solids.map((s) => { const m = s.mesh(solidMat()); m.renderOrder = 30; scene.add(m); return m; });
  const rides = { ryan: ride([ferry(WHO.ryan)]), emily: ride([bus(WHO.emily)]), you: ride([tramCar(WHO.you, true), tramCar(WHO.you, false), tramCar(WHO.you, true)]), jake: ride([bike(WHO.jake)]) };
  // sails on the harbour, kept clear of the ferry's line
  const wp = []; let sd = 11; const rnd = () => { const s = Math.sin(++sd * 127.1) * 43758.5453; return s - Math.floor(s); };
  const spots = [[-650, -700], [-300, -520], [150, -900], [520, -430], [-420, -980], [900, -1150], [1500, -700], [1250, -250], [2100, -1300], [2500, -700], [-1900, -900], [-2250, -560], [-1750, -1250], [3100, -1900], [3600, -1300], [2900, -2700], [700, 150], [1800, 60], [-120, -240], [4200, -2500], [3900, -3500], [4700, -4200], [2600, -150], [-900, -620]];
  for (const [x, z] of spots) { const s = sailboat(rnd()); const m = s.mesh(solidMat()); m.renderOrder = 9; m.userData = { x, z, a: rnd() * 6.28, k: 1.5 + rnd() * .8, v: 3 + rnd() * 3 }; scene.add(m); wp.push(m); }
  return { scene, R, rides, sails: wp, marks, routes };
}
export { THREE, smooth };
