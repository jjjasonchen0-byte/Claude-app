import * as THREE from 'three';
import { CITY, HASH, blit, pass, target } from './gpu.js';
// City-wide light. Every lit material gets, on top of three's own shading:
//   soft shadows  – a "shadow height" H per 2 m cell: a point is in shadow when it is below H
//   occlusion     – how much sky each spot in the street sees (baked by tools/city.py)
//   bounce light  – sunlit ground blurred over ~25 m, re-lighting the shaded side of the street
//   reflections   – rays marched through the roof-height map, so glass and paint mirror the real skyline
const V = (v) => ({ value: v });
Object.assign(CITY, {
  cField: V(null), cMap: V(null), cLamp: V(null), cNoise: V(null), cStone: V(null), cTrim: V(null), cRect: V(new THREE.Vector4()), cSize: V(new THREE.Vector2()),
  cSunDir: V(new THREE.Vector3(0, 1, 0)), cSunCol: V(new THREE.Color()), cSkyCol: V(new THREE.Color()), cNight: V(0), cTime: V(0), cLawn: V(0), cWet: V(0), cSway: V(1), cHeadPos: V(new THREE.Vector3()), cHeadDir: V(new THREE.Vector3(0, 0, 1)), cHead: V(0), cHeadX: V(.7), cTail: V(new THREE.Vector4()),
});

export const CITY_PARS = /* glsl */`
uniform highp sampler2D cField; uniform sampler2D cMap, cLamp, cNoise, cStone; uniform vec4 cRect; uniform vec2 cSize;
uniform vec3 cSunDir, cSunCol, cSkyCol, cHeadPos, cHeadDir; uniform float cNight, cTime, cWet, cHead, cHeadX; uniform vec4 cTail;
vec2 cityUV(vec2 p){ return (p - cRect.xy)*cRect.zw; }
bool cityIn(vec2 u){
#ifdef OPEN
  return false;                                   // a picture from above has its own shade
#endif
  return u.x > 0. && u.y > 0. && u.x < 1. && u.y < 1.; }
// 1 in sunlight. Four comparisons blended bilinearly give a soft edge about as wide as a real tower's penumbra.
float cityShadow(vec3 p){
  vec2 u = cityUV(p.xz); if(!cityIn(u)) return 1.;
  vec2 g = u*cSize - .5, f = fract(g); ivec2 i = ivec2(floor(g)), m = ivec2(cSize) - 1;
  vec4 h = vec4(texelFetch(cField, clamp(i, ivec2(0), m), 0).r, texelFetch(cField, clamp(i+ivec2(1,0), ivec2(0), m), 0).r,
                texelFetch(cField, clamp(i+ivec2(0,1), ivec2(0), m), 0).r, texelFetch(cField, clamp(i+ivec2(1,1), ivec2(0), m), 0).r);
  vec4 s = smoothstep(h - .2, h + 1.2, vec4(p.y + .5));
  return mix(mix(s.x, s.y, f.x), mix(s.z, s.w, f.x), f.y);
}
`;
const LIT_PARS = CITY_PARS + HASH + /* glsl */`
// low beams, one from each lamp (cHeadX either side of the middle): flat-topped, brightest far ahead, and lifted a little towards the kerb
float cityBeam(vec3 p, vec3 n){
  vec3 s = normalize(vec3(-cHeadDir.z, 0., cHeadDir.x)); float sum = 0.;
  for(int k = -1; k < 2; k += 2){
    vec3 h = p - cHeadPos - s*cHeadX*float(k); float d = length(h), z = dot(h, cHeadDir); if(z < .1) continue;
    float a = dot(h, s)/z, v = h.y/z - cHeadDir.y;
    sum += (.72*exp(-a*a*30.) + .28*exp(-a*a*4.))*smoothstep(.055 + max(-a, 0.)*.12, .015, v)*exp(min(v - .02, 0.)*5.5)*(.35 + .65*max(dot(n, -h/d), 0.))/(1. + d*d*.0035)*smoothstep(75., 25., d)*mix(.3, 1., smoothstep(.5, 7., d));
  }
  return sum*1.5;
}
vec3 gP, gN, gBounce, gLamp; float gSunK = 1., gSun = 1., gVis = 1., gAO = 1., gInside = 0.; vec3 gOut = vec3(0.);       // gOut: the way out from the wall, for a small part whose own faces look elsewhere
void cityBegin(vec3 viewPos, vec3 n){
  gP = ((vec4(viewPos, 1.) - viewMatrix[3])*viewMatrix).xyz; gN = normalize((vec4(n, 0.)*viewMatrix).xyz);
  vec3 gO = dot(gOut, gOut) > 0. ? gOut : gN; vec2 u = cityUV(gP.xz + gO.xz*1.7);
  if(cityIn(u)){
    vec4 F = texture2D(cField, u), M = texture2D(cMap, u);
    float up = max(gP.y - F.b, 0.);
    gVis = mix(M.r, 1., smoothstep(0., 1., up/max(M.g*255.*1.25, 9.)));
    gSun = cityShadow(gP + gO*vec3(1.7, .3, 1.7));
    // light coming back off sunlit road and walls
    float lit = mix(F.g, .55, smoothstep(4., 60., up));
    // …and down from the sunlit upper storeys, which is what really lights a shaded street
    gBounce = cSunCol*vec3(1.,.94,.85)*(.045*lit + .026*(1. - gVis)*smoothstep(.0, .35, cSunDir.y)) + cSkyCol*(.15*gVis + .10*(1. - gVis));
    vec3 L = texture2D(cLamp, u).rgb; float near = exp2(-max(up - 5.5, 0.)*.45);
    gLamp = L*L*cNight*9.*near*(.75 + .25*gN.y);
      // the glow of ten thousand windows, so no street is ever black
    gBounce += cNight*vec3(.030,.026,.024)*(1. + 1.5*exp2(-up*.12));
  } else { gBounce = cSunCol*.03 + cSkyCol*.12; gLamp = vec3(0.); }
  if(cHead > 0.) gLamp += vec3(1.,.95,.86)*cHead*cityBeam(gP, gN);
  // tail and brake lights redden the road behind
  if(cTail.w > 0.){ vec3 h = gP - cTail.xyz; float b = -dot(h, cHeadDir); gLamp += vec3(1.,.035,.02)*cTail.w*smoothstep(-.1, .5, b)*(.2 + max(dot(gN, -normalize(h)), 0.))/(1. + dot(h, h)*.55)*smoothstep(14., 4., b); }
}
// …and stretch into long streaks on a wet one
vec3 tailStreak(vec3 p, vec3 r, float rough){
  if(cTail.w <= 0. || dot(p - cTail.xyz, cHeadDir) > -.3 || p.y > cTail.y - .2) return vec3(0.); vec3 s = vec3(-cHeadDir.z, 0., cHeadDir.x)*.68; float g = 0.;
  for(int k = -1; k < 2; k += 2){ vec3 l = cTail.xyz + s*float(k) - p; float t = max(dot(l, r), 0.); vec3 d = l - r*t; d.y *= .3; float w = .13 + rough*t*.35; g += exp(-dot(d, d)/(w*w))*.0169/(w*w) + exp(-dot(d, d)/(w*w))*.12; }
  return vec3(1.,.05,.03)*cTail.w*g*2.2;
}
vec3 cityIrradiance(vec3 e){ return (e*mix(gVis, 1., .06) + 3.14159*gBounce*(1. - .35*max(gN.y, 0.)) + gLamp)*gAO; }
// what a ray sees when it hits the skyline: wall colour, floors, sun or shade, lit windows at night
vec3 cityWall(vec3 q, vec3 r, float rough){
  vec2 u = cityUV(q.xz - r.xz*3.); vec4 F = textureLod(cField, u, 0.); vec2 b = floor(q.xz/26.); float far = max(smoothstep(.25, 1.6, fwidth(q.y)), smoothstep(.06, .4, rough));   // windows melt together once a pixel spans one
  float k = h21(b), win = mix(smoothstep(.35, .55, abs(fract((q.y)/3.7) - .5)*2.)*.75 + .25, .66, far);
  vec3 a = mix(vec3(.34,.31,.27), mix(vec3(.12,.15,.17), vec3(.42,.33,.22), step(.72, k)), step(.4, k));
  float lit = smoothstep(-1., 2., q.y - F.r);
  vec3 c = a*win*(cSunCol*.22*lit*max(dot(-r, cSunDir)*.5 + .55, 0.) + cSkyCol*.55*mix(.35, 1., smoothstep(0., 60., q.y - F.b)));
  vec2 g = vec2(q.x+q.z, q.y)/vec2(2.6,3.7), e = smoothstep(vec2(.5), vec2(.3), abs(fract(g) - .5)); float w = step(.62, h21(floor(g) + b))*e.x*e.y; w = mix(w, .2, far);
  float shop = smoothstep(5.5, 3.2, q.y - F.b)*smoothstep(-.5, .6, q.y - F.b)*step(.3, h21(floor((q.xz + q.zx)/9.) + 5.)), near = smoothstep(2., 16., distance(q, gP));   // lit shopfronts at street level; a wall close by would mirror as one white sheet
  return c + a*textureLod(cLamp, u, 0.).rgb*cNight*.5 + cNight*near*(w*.34 + shop*.75)*mix(vec3(1.,.74,.42), vec3(.85,.93,1.), step(.6, k));
}
#ifndef CITY_STEPS
#define CITY_STEPS 9
#endif
vec3 cityReflect(vec3 p, vec3 r, float rough, vec3 env){
  vec3 dim = env*mix(gVis, 1., .05)*gAO + gBounce*(1. - gVis*.7);
  #if CITY_STEPS > 0
  if(rough < .55 && gInside < .5){
    // steps grow with distance; the hit is then refined, and a ray that only just clears a roof blends in, so edges stay smooth
    float t = 2.5, was = 0., near = 9.; vec3 o = p + gN*1.5, at = o; bool road = true; const float GROW = pow(112., 1./float(CITY_STEPS));
    for(int i = 0; i < CITY_STEPS; i++){
      vec3 q = o + r*t; vec2 u = cityUV(q.xz); if(!cityIn(u) || q.y > 280.) break;
      vec4 F = textureLod(cField, u, 0.); float gap = (q.y - F.a)/t;
      if(gap < near){ near = gap; at = q; road = F.a < F.b + .3; }
      if(gap < 0.) break;
      was = t; t *= GROW;
    }
    if(near < 0.) for(int i = 0; i < 4; i++){ float mid = (was + t)*.5; vec3 q = o + r*mid; vec4 F = textureLod(cField, cityUV(q.xz), 0.); if(q.y < F.a){ t = mid; at = q; road = F.a < F.b + .3; } else was = mid; }
    float a = smoothstep(.05 + rough*.25, -.012, near); vec2 hu = cityUV(at.xz);
    vec3 hit = road ? vec3(.055)*(cSunCol*.3*textureLod(cField, hu, 0.).g + cSkyCol*.8*gVis) + texture2D(cLamp, hu).rgb*cNight*.09 : cityWall(at, r, rough);
    // near the horizon a miss is haze between towers, not open sky
    vec3 c = mix(env, hit, a);
    return mix(c*mix(gAO, 1., .4) + tailStreak(p, r, rough), dim, smoothstep(.25, .55, rough));
  }
  #endif
  return dim;
}
`;

const C = THREE.ShaderChunk;
const swap = (k, a, b) => { if (!C[k].includes(a)) throw new Error(`three.js changed: ${k} has no "${a}"`); C[k] = C[k].replace(a, () => b); };
C.envmap_physical_pars_fragment = LIT_PARS + C.envmap_physical_pars_fragment;
swap('envmap_physical_pars_fragment', 'return envMapColor.rgb * envMapIntensity;', 'return cityReflect(gP, reflectVec, roughness, envMapColor.rgb * envMapIntensity);');
swap('lights_fragment_begin', 'IncidentLight directLight;', '#ifdef STANDARD\ncityBegin(-vViewPosition, geometryNormal);\n#endif\nIncidentLight directLight;');
swap('lights_fragment_begin', 'getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n#ifdef STANDARD\ndirectLight.color *= gSun*gSunK;\n#endif');
swap('lights_fragment_maps', 'iblIrradiance += getIBLIrradiance( geometryNormal );', '#ifdef STANDARD\niblIrradiance += cityIrradiance( getIBLIrradiance( geometryNormal ) );\n#else\niblIrradiance += getIBLIrradiance( geometryNormal );\n#endif');
THREE.Material.prototype.onBeforeCompile = function (s) { if (this.isMeshStandardMaterial) Object.assign(s.uniforms, CITY); };

const half = THREE.DataUtils.toHalfFloat;
export class CityLight {
  // city: its maps are drawn here. win { map, play }: a window that travels (region.js); it fills src and flat itself, then runs bake(). mate: another window whose scratch pictures it may use
  constructor(renderer, city, win, mate) {
    this.r = renderer; const { map: [w, h, cell], play: [X0, Z0, NX, NZ] } = win || city, n = w * h; Object.assign(this, { w, h, cell, rect: new THREE.Vector4(X0, Z0, 1 / NX, 1 / NZ) });
    const o = { type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.LinearFilter }; this.field = target(w, h);
    if (mate) Object.assign(this, { a: mate.a, b: mate.b, lo: mate.lo, sum: mate.sum, flat: mate.flat }); else { this.a = target(w, h, o); this.b = target(w, h, o); this.lo = [0, 1].map(() => target(w >> 2, h >> 2, o)); }
    const hp = 'precision highp float; uniform highp sampler2D s, t; uniform vec2 d; uniform float k, w;\n';
    const u = () => ({ s: V(null), t: V(null), d: V(new THREE.Vector2()), k: V(0), w: V(1) });
    this.first = pass(hp + 'void main(){ gl_FragColor = vec4(max(texture2D(s, vUv + d).r, texture2D(s, vUv + d*1.6).r - k*.6) - k); }', u());
    this.grow = pass(hp + 'void main(){ vec2 q = vUv + d; float a = texture2D(s, vUv).r; if(q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.) a = max(a, texture2D(s, q).r - k); gl_FragColor = vec4(a); }', u());
    this.lit = pass(hp + 'void main(){ float H = texture2D(s, vUv).r; vec2 g = texture2D(t, vUv).rg; gl_FragColor = vec4(g.r > g.g + 2. ? .5*w*step(H, g.g + 14.) : w*smoothstep(1.5, -.5, H - g.g)); }', u());
    this.blur = pass(hp + 'void main(){ float a = 0., n = 0.; for(int i=-6;i<=6;i++){ float g = exp(-float(i*i)/14.); a += g*texture2D(s, vUv + d*float(i)).r; n += g; } gl_FragColor = vec4(a/n); }', u());
    this.join = pass(hp + 'uniform highp sampler2D l; void main(){ vec2 g = texture2D(t, vUv).rg; gl_FragColor = vec4(texture2D(s, vUv).r, texture2D(l, vUv).r, g.g, g.r); }', { ...u(), l: V(null) });
    if (win) { this.full = target(w, h, { format: THREE.RGFormat, minFilter: THREE.LinearFilter }); this.src = this.full.texture; this.flat ||= target(w, h, { type: THREE.UnsignedByteType }); return; }
    const A = city.A, m = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { m[i * 4 + 2] = A.green[i]; m[i * 4 + 3] = A.roadDist[i]; }
    const tex = (d, f, t) => { const x = new THREE.DataTexture(d, w, h, f, t); x.minFilter = x.magFilter = THREE.LinearFilter; x.needsUpdate = true; x.onUpdate = () => { x.image = { data: null, width: w, height: h }; }; return x; };
    const flat = tex(m, THREE.RGBAFormat, THREE.UnsignedByteType);
    const g = new Uint16Array(n * 2); let i = 0;
    for (let z = 0; z < h; z++) for (let x = 0; x < w; x++, i++) { g[i * 2] = half(A.top[i] / 10); g[i * 2 + 1] = half(city.ground(X0 + (x + .5) * cell, Z0 + (z + .5) * cell)); }
    this.src = tex(g, THREE.RGFormat, THREE.HalfFloatType); for (const _ of this.bake(flat, 4)); flat.dispose(); this.use();
  }
  // everything that is lit reads these from now on
  use() { CITY.cRect.value.copy(this.rect); CITY.cSize.value.set(this.w, this.h); CITY.cMap.value = this.map?.texture; CITY.cField.value = this.field.texture; CITY.cLamp.value = this.pools?.texture || null; }
  // light baking: how much sky each cell sees (16 directions, 11 steps), and the local mean roof height. at: how many directions at a time; a pause after each lot
  *bake(flat, at) {
    const { w, h, r } = this, keep = !!this.full, sum = this.sum || target(w, h), old = r.getRenderTarget(), sky = pass(`precision highp float; uniform highp sampler2D t; uniform float k; const vec2 px = vec2(${2 / (w * 2)}, ${2 / (h * 2)});
      void main(){ float s = 0., e = texture2D(t, vUv).g + .5; for(int j=0;j<${at};j++){ float a = (k + float(j)*${(16 / at).toFixed(1)})*.3926991, b = 0., d = 1.6; vec2 o = vec2(cos(a), sin(a)); for(int i=0;i<11;i++){ b = max(b, (texture2D(t, vUv + o*d*px).r - e)/(d*2.)); d *= 1.52; } s += 1. - b/sqrt(1. + b*b); } gl_FragColor = vec4(s/16., 0., 0., 1.); }`, { t: V(this.src), k: V(0) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    r.setRenderTarget(sum); r.clear(); r.setRenderTarget(old); for (let i = 0; i < 16 / at; i++) { const auto = r.autoClear; r.autoClear = false; sky.uniforms.k.value = i; blit(r, sky, sum); r.autoClear = auto; yield; }
    const lo = [0, 1].map(() => target(w >> 3, h >> 3)), roofs = pass('precision highp float; uniform highp sampler2D t; void main(){ vec2 g = texture2D(t, vUv).rg; float b = step(3., g.r - g.g); gl_FragColor = vec4((g.r - g.g)*b, b, 0., 1.); }', { t: V(this.src) }), blur = pass('precision highp float; uniform highp sampler2D s; uniform vec2 d; void main(){ vec4 a = vec4(0.); float n = 0.; for(int i=-5;i<=5;i++){ float g = exp(-float(i*i)/8.); a += g*texture2D(s, vUv + d*float(i)); n += g; } gl_FragColor = a/n; }', { s: V(null), d: V(new THREE.Vector2()) });
    blit(r, roofs, lo[0]); for (const [a, b, x, y] of [[0, 1, 8 / w, 0], [1, 0, 0, 8 / h]]) { blur.uniforms.s.value = lo[a].texture; blur.uniforms.d.value.set(x, y); blit(r, blur, lo[b]); }
    this.map ||= target(w, h, { type: THREE.UnsignedByteType }); const join = pass('precision highp float; uniform highp sampler2D a, b; uniform sampler2D c; void main(){ vec4 g = texture2D(b, vUv), m = texture2D(c, vUv); gl_FragColor = vec4(texture2D(a, vUv).r, g.r/max(g.g, .12)/255., m.b, m.a); }', { a: V(sum.texture), b: V(lo[0].texture), c: V(flat) });
    blit(r, join, this.map); if (keep) this.sum = sum; for (const x of [...keep ? [] : [sum], ...lo, sky, roofs, blur, join]) x.dispose();
  }
  // dir points to the sun
  setSun(dir) { for (const _ of this.shade(dir)); }
  // the same, with pauses so that no frame carries all of it
  *shade(dir) {
    const run = (m, src, dst, dx, dz, k = 0) => { m.uniforms.s.value = src.texture || src; m.uniforms.d.value.set(dx, dz); m.uniforms.k.value = k; blit(this.r, m, dst); };
    const l = Math.max(Math.hypot(dir.x, dir.z), 1e-3), y = Math.max(dir.y, .06), slope = y / l * this.cell * 1.02, ux = dir.x / l / this.w * 1.02, uz = dir.z / l / this.h * 1.02;
    run(this.first, this.src, this.a, ux, uz, slope);
    const steps = Math.min(10, Math.ceil(Math.log2(300 / slope)));
    for (let i = 0, s = 1; i < steps; i++, s *= 2) { run(this.grow, this.a, this.b, ux * s, uz * s, slope * s); [this.a, this.b] = [this.b, this.a]; if (i % 3 === 2) yield; }
    yield;
    this.lit.uniforms.t.value = this.src; this.lit.uniforms.w.value = Math.min(1, y * 1.4 + .25); run(this.lit, this.a, this.lo[0], 0, 0);
    run(this.blur, this.lo[0], this.lo[1], 4 / this.w, 0); run(this.blur, this.lo[1], this.lo[0], 0, 4 / this.h);
    this.join.uniforms.t.value = this.src; this.join.uniforms.l.value = this.lo[0].texture; run(this.join, this.a, this.field, 0, 0);
  }
  // night-time light on the ground: rows of [x, z, radius, r, g, b] splatted into one map
  setLamps(rows) {
    const [w, h] = [this.w, this.h], rt = target(w, h, { type: THREE.UnsignedByteType }), g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('a', new THREE.InstancedBufferAttribute(new Float32Array(rows.flatMap((r) => r.slice(0, 3))), 3)); g.setAttribute('c', new THREE.InstancedBufferAttribute(new Float32Array(rows.flatMap((r) => r.slice(3))), 3));
    const m = new THREE.ShaderMaterial({ uniforms: { cRect: V(this.rect) }, vertexShader: 'attribute vec3 a, c; uniform vec4 cRect; varying vec2 p; varying vec3 v; void main(){ p = position.xy; v = c; gl_Position = vec4(((a.xy + p*a.z - cRect.xy)*cRect.zw)*2. - 1., 0., 1.); }',
      fragmentShader: 'varying vec2 p; varying vec3 v; void main(){ float d = dot(p, p); if(d > 1.) discard; float f = (1. - d); gl_FragColor = vec4(v*f*f/(1. + d*5.), 1.); }', blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    const q = new THREE.Mesh(g, m); q.frustumCulled = false; const s = new THREE.Scene(); s.add(q); const old = this.r.getRenderTarget();
    this.r.setRenderTarget(rt); this.r.clear(); this.r.render(s, new THREE.Camera()); this.r.setRenderTarget(old); m.dispose(); g.dispose(); const shown = CITY.cLamp.value === (this.pools?.texture || null); this.pools?.dispose(); this.pools = rt; if (shown) CITY.cLamp.value = rt.texture;
  }
}
