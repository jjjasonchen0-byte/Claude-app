import * as THREE from 'three';
import { CITY, material, target } from './gpu.js';
import { inFrustum } from './cull.js';
import { rng } from './data.js';
import { AIR, airDefines } from './aerial.js';
import { LOT } from './ground.js';
// Grass that stands up. The lawns near the camera are covered in blades; further out only the painted ground is left, in the same colour, so there is no edge to see.
// One patch of blades is drawn many times, only for 4 m squares that hold grass and are in view. Every blade asks a small map drawn from above where the ground is and whether it is grass.
const CELL = 4, PARS = /* glsl */`
attribute vec4 aCell, aBlade; uniform highp sampler2D gMap, cTrack, cNoise; uniform vec4 gAt, cTrackAt; uniform vec2 gFar; uniform float cTime, cSway; varying vec3 vBlade, vUp; varying float vThin;`;
const GROW = /* glsl */`
  vec2 q = position.xz - 2.; q = aCell.z < 1. ? q : aCell.z < 2. ? vec2(-q.y, q.x) : aCell.z < 3. ? -q : vec2(q.y, -q.x); vec2 root = aCell.xy + 2. + q; float id = fract(aBlade.w + aCell.w), v = position.y;
  vec4 g = textureLod(gMap, (root - gAt.xy)*gAt.z + .5, 0.); float d = distance(root, cameraPosition.xz), stands = step(1.5, g.g + g.a);
  vec4 n1 = textureLod(cNoise, root/83., 0.), n2 = textureLod(cNoise, root/13., 0.), n3 = textureLod(cNoise, root/5.3, 0.); vec2 T = abs(root - cTrackAt.xy)*cTrackAt.z; float flat1 = smoothstep(.04, .3, abs(textureLod(cTrack, root*cTrackAt.z, 0.).r))*step(max(T.x, T.y), .45);
  bool flower = aBlade.z < 0.; float fw = v > 2.5 ? -1. : v > 1.5 ? 1. : 0.; v = min(v, 1.); float tall = abs(aBlade.z)*(.65 + .9*n3.g)*(1. - .7*smoothstep(.62, .8, n2.r*.6 + n1.g*.5)); if(flower) stands *= step(.6, n2.g); bool wild = g.b > 2.5; if(wild) tall *= flower ? 0. : 3.4*smoothstep(.4, .7, n1.r*.6 + n2.g*.4)*step(.3, fract(id*17.3));
  tall *= stands*(1. - .8*flat1)*smoothstep(gFar.y, gFar.y*.7, d)*(aCell.w < 2. && aBlade.y < 7. ? smoothstep(gFar.x, gFar.x*.6, d) : 1.); if(tall < .004) tall = 0.;
  // the wind comes over the lawn in gusts, long waves that you can see travel; between them the blades only tremble
  const vec2 W = vec2(.86, .51); float gust = smoothstep(.38, .72, textureLod(cNoise, root/61. - W*cTime*.055, 0.).r*.75 + textureLod(cNoise, root/17. - W*cTime*.16, 0.).g*.25), shiver = sin(cTime*(6. + 4.*id) + id*40.)*(.03 + .09*gust);
  float a = aBlade.y*6.2832 + id*6.; vec2 face = vec2(cos(a), sin(a)), lean = face*(.15 + .4*id) + W*(gust*.75 + shiver)*(.35 + cSway*.65) + face*flat1*2.; float bend = length(lean);
  vec3 up = vec3(lean.x*v*v, v*(1. - .3*min(bend, 1.2)*v), lean.y*v*v)*tall; vec2 side = vec2(-face.y, face.x)*aBlade.x*(1. + .09*d)*step(.004, tall);
  if(flower) up.xz += face*.012*fw*step(.004, tall);
  transformed = vec3(root.x + up.x + side.x, g.r + gAt.w + up.y - .004, root.y + up.z + side.y);
  // dark at the root, light at the tip; no two blades the same green, and one in eight has dried out
  vec3 c = mix(vec3(.045,.082,.016), vec3(.115,.145,.034), n1.r*.7 + n2.b*.35)*mix(vec3(1.25,1.02,.8), vec3(.8,1.02,1.25), fract(id*7.31))*(.75 + .55*fract(id*3.7)); float dry = step(.93 - .16*smoothstep(.45, .7, n1.g), fract(id*5.13)); c = mix(c, vec3(.27,.215,.085)*(.7 + .5*fract(id*11.)), dry*.85);
  if(wild) c *= vec3(.62,.68,.55); else if(g.b > .5) c = mix(c*vec3(.9,.79,1.8), vec3(dot(c, vec3(.5)))*vec3(1.22,1.08,.7), (g.b - 1.)*.8 + .3*smoothstep(.45, .7, n1.g));      // as in ground.js: suburban lawns, by how dry they are
  #ifdef AERIAL
  else { vec3 k = textureLod(cAir, (root - cPlay.xy)/cPlay.zw, 0.).rgb; c *= 4.*k*k*vec3(.92,.86,1.8); }
  #endif
  vBlade = c*mix(.4, 2.1, v)*(1. + .28*gust*v); if(flower) vBlade = fract(id*9.7) < .6 ? vec3(.62,.61,.55) : vec3(.62,.42,.03); vThin = .3*v; vUp = (viewMatrix*vec4(face.x*.3, 1., face.y*.3, 0.)).xyz;`;

function patch(n, far, flowers) {                       // n blades, of which the first `far` are also there in the distance
  const R = rng(5), P = [], B = [], I = []; for (let i = 0; i < n + flowers; i++) {
    const x = R() * CELL, z = R() * CELL, w = (.004 + R() * .0035) * (far === n ? 3 : 1), h = .05 + R() * R() * .09, turn = i < far ? 7 + R() : R(), r = R(), b = P.length / 3, add = (v, s, h) => { P.push(x, v, z); B.push(s, turn, h, r); };
    if (i < n) { add(0, -w, h); add(0, w, h); add(1, 0, h); I.push(b, b + 1, b + 2); } else { add(1, -.012, -h - .03); add(2, 0, -h - .03); add(1, .012, -h - .03); add(3, 0, -h - .03); I.push(b, b + 1, b + 2, b, b + 2, b + 3); }      // a flower: a small flat head, its height below 0
  } return { P, B, I };
}

export class Lawn extends THREE.Group {
  constructor(renderer, C, ground, q) {
    super(); const [far, near, many, few] = q.steps > 15 ? [72, 20, 9000, 1300] : q.steps > 11 ? [56, 15, 7000, 1000] : q.steps > 8 ? [42, 11, 4800, 700] : [28, 8, 2600, 420]; Object.assign(this, { renderer, C, near, far, name: 'lawn' });
    const span = this.span = far * 2 + 24, size = q.steps > 8 ? 1024 : 512; this.rt = target(size, size, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.at = new THREE.Vector4(1e9, 1e9, 1 / span, 0); this.reach = new THREE.Vector2(near, far);
    // the map from above: height, and 1 where it is grass. The layer number of the ground is in aux.w
    const look = new THREE.ShaderMaterial({ side: THREE.DoubleSide, defines: CITY.cAir ? { AERIAL: '' } : {}, uniforms: { at: { value: this.at }, cAir: CITY.cAir, cPlay: CITY.cPlay }, vertexShader: 'attribute vec4 aux; uniform vec4 at; varying float h, l, up; varying vec2 P; void main(){ vec4 w = modelMatrix*vec4(position, 1.); h = w.y - at.w; l = aux.w; up = normalize(aux.xyz).y; P = w.xz; gl_Position = vec4((w.xz - at.xy)*at.z*2., -w.y/200., 1.); }', fragmentShader: AIR + `varying float h, l, up; varying vec2 P; void main(){ float g = abs(l - 3.) < .5 && up > .84 ? 1. : 0.;
      #ifdef AERIAL
      float a = aerial(P).a; g = g > .5 ? step(.25, a)*step(a, .8) : l > .5 && l < 4.5 ? step(.84, a) : 0.;
      #endif
      gl_FragColor = vec4(h, g, 0., 1.); }` }), yard = this.yard = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { at: { value: this.at }, cMap: CITY.cMap, cRect: CITY.cRect, cNoise: CITY.cNoise }, vertexShader: 'attribute vec4 aux, yard; uniform vec4 at; varying float h, l, vC, up; varying vec4 vY; varying vec2 P; void main(){ vec4 w = modelMatrix*vec4(position, 1.); h = w.y - at.w; l = aux.w; up = normalize(aux.xyz).y; vY = yard; vC = uv.y; P = w.xz; gl_Position = vec4((w.xz - at.xy)*at.z*2., -w.y/200., 1.); }', fragmentShader: `uniform sampler2D cMap, cNoise; uniform vec4 cRect; varying float h, l, vC, up; varying vec4 vY; varying vec2 P;
      void main(){ int L = int(l + .5); float rd = texture2D(cMap, (P - cRect.xy)*cRect.zw).a*15.9375 - 8., bare = 0., dry = 0., sand = 0., wild = 0.; bool lot = false; if(L == 13){${LOT}
        if(up < .84 || max(bare, sand) > .5 || min(vY.z, vY.w) > .5) L = 4; } gl_FragColor = vec4(h, L == 3 ? 1. : 0., wild > .5 ? 3. : 1. + dry, 1.); }` });
    this.plan = new THREE.Scene(); for (const m of ground.children) if (m.userData.lod) { const c = new THREE.Mesh(m.userData.lod[0], look); c.matrixAutoUpdate = false; c.matrix.copy(m.matrix); c.frustumCulled = false; c.userData.at = [m.position.x + 128, m.position.z + 128]; this.plan.add(c); }
    const mat = material('grass', { roughness: .8, side: THREE.DoubleSide }, { uniforms: { gMap: { value: this.rt.texture }, gAt: { value: this.at }, gFar: { value: this.reach } }, vpars: PARS + (CITY.cAir ? 'uniform sampler2D cAir; uniform vec4 cPlay;' : ''), defines: airDefines(), vertex: { begin_vertex: GROW }, fragment: { clipping_planes_pars_fragment: 'varying vec3 vBlade, vUp; varying float vThin;', map_fragment: 'diffuseColor.rgb = vBlade;', normal_fragment_begin: 'normal = normalize(vUp);', lights_fragment_end: 'reflectedLight.directDiffuse += diffuseColor.rgb*vec3(1.2,1.25,.5)*cSunCol*gSun*vThin*(.15 + pow(max(dot(normalize(-vViewPosition), (viewMatrix*vec4(cSunDir, 0.)).xyz), 0.), 3.))*.6;' } });
    this.lods = [[many, few, 14], [few, few, 0]].map(([n, f, fl], i) => { const { P, B, I } = patch(n, f, fl), g = new THREE.InstancedBufferGeometry(), cap = i ? Math.ceil(Math.PI * (far + 6) ** 2 / 16) : Math.ceil(Math.PI * (near + 6) ** 2 / 16); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aBlade', new THREE.Float32BufferAttribute(B, 4)); g.setIndex(I); const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aCell', a); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = -4; this.add(m); return { m, g, a, cap }; });
    CITY.cLawn.value = far;
  }
  // the squares of the suburbs come and go
  sow(k, t) { for (const m of t.mesh) if (m.geometry.attributes.yard && m.userData.lod) { const c = new THREE.Mesh(m.userData.lod[0], this.yard); c.matrixAutoUpdate = false; m.updateMatrix(); c.matrix.copy(m.matrix); c.frustumCulled = false; c.userData = { at: [t.X0 + 256, t.Z0 + 256], half: 260, key: k }; this.plan.add(c); this.stale = true; } }
  mow(k) { for (const c of this.plan.children.filter((c) => c.userData.key === k)) this.plan.remove(c); }
  green(x, z) { const { C } = this; if (C.region?.out(x, z)) return [3, 8].includes(C.region.kind(x, z)); const i = Math.floor((x - C.play[0]) / 2), j = Math.floor((z - C.play[1]) / 2); return i >= 0 && j >= 0 && i < C.map[0] && j < C.map[1] && C.A.green[j * C.map[0] + i] > 0; }
  thin() { this.far *= .6; this.reach.set(this.near *= .6, this.far); CITY.cLawn.value = this.far; }
  update(eye) {
    const { C, near, far, lods } = this, [ox, oz] = C.play, n = [0, 0], up = eye.y - C.ground(eye.x, eye.z) > 30; if (!up) for (let i = Math.floor((eye.x - far - ox) / CELL), ie = i + Math.ceil(far * 2 / CELL); i <= ie; i++) for (let j = Math.floor((eye.z - far - oz) / CELL), je = j + Math.ceil(far * 2 / CELL); j <= je; j++) {
      const x = ox + i * CELL, z = oz + j * CELL, d = Math.hypot(x + 2 - eye.x, z + 2 - eye.z); if (d > far + 2 || !(this.green(x + 1, z + 1) || this.green(x + 3, z + 1) || this.green(x + 1, z + 3) || this.green(x + 3, z + 3)) || !inFrustum(x + 2, C.ground(x + 2, z + 2), z + 2, 3.2)) continue;
      const k = d < near + 3 ? 0 : 1, l = lods[k]; if (n[k] >= l.cap) continue; const h = Math.abs(Math.sin(i * 127.1 + j * 311.7) * 43758.5), o = n[k]++ * 4; l.a.array[o] = x; l.a.array[o + 1] = z; l.a.array[o + 2] = h * 4 % 4; l.a.array[o + 3] = h % 1 + k * 2;
    }
    lods.forEach((l, k) => { l.g.instanceCount = n[k]; l.m.visible = n[k] > 0; l.a.needsUpdate = n[k] > 0; }); if (n[0] + n[1] === 0 || !this.stale && Math.max(Math.abs(eye.x - this.at.x), Math.abs(eye.z - this.at.y)) < 9) return; this.stale = false;
    const t = this.rt.width / this.span; this.at.set(Math.round(eye.x * t) / t, Math.round(eye.z * t) / t, 1 / this.span, Math.round(C.ground(eye.x, eye.z))); for (const m of this.plan.children) { const { at: [x, z], half = 130 } = m.userData; m.visible = Math.max(Math.abs(x - eye.x), Math.abs(z - eye.z)) < half + this.span / 2; }
    const r = this.renderer, old = r.getRenderTarget(), a = r.getClearAlpha(); r.setClearAlpha(0); r.setRenderTarget(this.rt); r.clear(); r.render(this.plan, CAM); r.setRenderTarget(old); r.setClearAlpha(a);
  }
}
const CAM = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
