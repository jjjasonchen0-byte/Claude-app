import * as THREE from 'three';
// full-screen passes, baked tileable textures and one helper for extending three's standard material
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new THREE.Scene();
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);

export const pass = (fragmentShader, uniforms = {}, extra = {}) => new THREE.ShaderMaterial({
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: 'varying vec2 vUv;\n' + fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });

export function blit(renderer, material, target) {
  quad.material = material; const old = renderer.getRenderTarget();
  renderer.setRenderTarget(target); renderer.render(scene, cam); renderer.setRenderTarget(old);
}

export const target = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, ...o });

export const HASH = /* glsl */`
float h11(float p){ p = fract(p*.1031); p *= p+33.33; return fract(p*(p+p)); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q += dot(q, q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
`;
const TILE = HASH + /* glsl */`
float vn(vec2 p, float n){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  #define W(a) h21(mod(i+a, n) + seed)
  return mix(mix(W(vec2(0,0)), W(vec2(1,0)), f.x), mix(W(vec2(0,1)), W(vec2(1,1)), f.x), f.y); }
float fbm(vec2 p, float n, int o){ float s = 0., a = .5, t = 0.; for(int i=0;i<o;i++){ s += a*vn(p, n); t += a; p = p*2.; n *= 2.; a *= .5; } return s/t; }
float turb(vec2 p, float n, int o){ float s = 0., a = .5, t = 0.; for(int i=0;i<o;i++){ s += a*abs(vn(p, n)*2.-1.); t += a; p *= 2.; n *= 2.; a *= .5; } return s/t; }
// nearest and second cell distance, and the cell id
vec4 cell(vec2 p, float n){ vec2 i = floor(p), f = fract(p); vec4 r = vec4(9.,9.,0.,0.);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g = vec2(x,y), c = mod(i+g, n), o = h22(c+seed); float d = length(g+o-f);
    if(d<r.x){ r.y = r.x; r.x = d; r.zw = h22(c+seed+17.); } else if(d<r.y) r.y = d; } return r; }
`;

// GLSL `vec4 tex(vec2 uv)` (tileable) -> mip-mapped RGBA8 texture. `H(uv)` heights can use NORMAL to store a normal.
export function bake(renderer, size, code, seed = 1) {
  const rt = target(size, size, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
  const m = pass(`precision highp float; const float seed = ${seed.toFixed(1)}; const float PX = ${(1 / size).toFixed(8)};\n${TILE}\n${code}\nvoid main(){ gl_FragColor = tex(vUv); }`);
  blit(renderer, m, rt); m.dispose();
  return rt.texture;
}
export const NORMAL = /* glsl */`
vec2 nrm(vec2 u, float k){ float a = H(u); return clamp(vec2(a-H(u+vec2(PX,0.)), a-H(u+vec2(0.,PX)))*k, -1., 1.)*.5+.5; }`;

// MeshStandard/Physical material with extra GLSL. `at` maps '#include <chunk>' names to code placed AFTER the chunk
// (or, with a leading '!', in place of it).
export const CITY = {};                 // uniforms shared by every lit material (light.js fills it)
// Photographed surfaces. gTint multiplies the game's own colour and averages 1, so far away a wall looks exactly as it did without the photo.
// The normal comes back as .5 +- n/2 along the uv axes; the .5 in b stands where the generated grain used to be.
const PHOTO = /* glsl */`#define PHOTO
uniform sampler2DArray cPhoto; vec3 gTint = vec3(1.); float gRgh = 1.;
vec4 photo(float k, vec2 uv){ vec3 a = texture(cPhoto, vec3(uv, k*2.)).rgb, n = texture(cPhoto, vec3(uv, k*2. + 1.)).rgb; gTint = pow(a*2., vec3(2.2)); gRgh = n.b*2.; return vec4(n.rg, .5, 1.); }
// two turned copies in slow patches, so the tile never shows on a long road
vec4 photo2(float k, vec2 uv, float m){ m = smoothstep(.42, .58, m); const mat2 R = mat2(.8, .6, -.6, .8); vec4 a = photo(k, uv); vec3 t = gTint; float r = gRgh; vec4 b = photo(k, R*uv*.83 + .37); b.rg = (b.rg - .5)*R + .5; gTint = mix(t, gTint, m); gRgh = mix(r, gRgh, m); return mix(a, b, m); }
`;
// Holes in walls (breaks.js). A wall's shader finds the broken places it lies in and leaves out what is gone; cracks run out from there and dust lies round it
export const HOLES = 16;            // broken places at one time: the mask holds 4 x 4 squares of 64 texels (SIDE in voxels.js)
Object.assign(CITY, { cHoles: { value: 0 }, cHoleA: { value: Array.from({ length: HOLES }, () => new THREE.Vector4()) }, cHoleB: { value: Array.from({ length: HOLES }, () => new THREE.Vector4(1, 0, 1, 1)) }, cHoleMap: { value: null } });
const HOLE = /* glsl */`
uniform int cHoles; uniform vec4 cHoleA[${HOLES}], cHoleB[${HOLES}]; uniform sampler2D cHoleMap; float gHurt = 0.; bool gGone = false;
void holes(vec3 p){
  for(int i = 0; i < cHoles; i++){
    vec3 d = p - cHoleA[i].xyz; float w = d.z*cHoleB[i].x - d.x*cHoleB[i].y; if(abs(w + .2) > .7) continue; vec2 q = vec2(dot(d.xz, cHoleB[i].xy), d.y)/cHoleB[i].zw; if(min(q.x, q.y) < 0. || max(q.x, q.y) > 64.) continue;
    vec2 t = vec2(ivec2(i%4, i/4)*64), s = (t + clamp(q, .5, 63.5))/256.; vec2 c = textureLod(cHoleMap, s, 0.).rg; if(cHoleA[i].w > .5) c.r = texelFetch(cHoleMap, ivec2(t + min(q, 63.)), 0).r;
    if(c.r < .48) gGone = true; gHurt = max(gHurt, c.g); } }
`, SCAR = /* glsl */`if(gGone) discard; if(gHurt > .02){ vec4 a = texture2D(cNoise, vec2(dot(vW.xz, vec2(.71, .7)), vW.y)*.16), b = texture2D(cNoise, vec2(dot(vW.xz, vec2(.7, -.71)), vW.y)*.45); float k = min(abs(a.r - .5)*1.3, abs(b.g - .5)*2.2), line = 1. - smoothstep(0., .012 + .02*gHurt, k); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30,.28,.25), .45*gHurt*smoothstep(.2, .75, b.r + .3*gHurt)); diffuseColor.rgb *= 1. - .8*line*smoothstep(.08, .4, gHurt); }`;
// broken: true for what walls are made of; its shader needs vW, the place in the world
export function material(name, params, { uniforms = {}, vpars = '', fpars = '', vertex = {}, fragment = {}, physical = false, depth = false, broken = false, defines } = {}) {
  if (broken) { fpars += HOLE; fragment = { ...fragment, clipping_planes_fragment: 'holes(vW);', alphatest_fragment: SCAR }; }
  const m = new THREE[depth ? 'MeshDepthMaterial' : physical ? 'MeshPhysicalMaterial' : 'MeshStandardMaterial'](params);
  if (defines) m.defines = { ...m.defines, ...defines };
  const patch = (src, map) => { for (const [k, code] of Object.entries(map)) { const rep = k[0] === '!', inc = `#include <${rep ? k.slice(1) : k}>`; if (!src.includes(inc)) throw new Error(`${name}: no ${inc}`); src = src.replace(inc, () => rep ? code : inc + '\n' + code); } return src; };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, CITY, uniforms);
    s.vertexShader = vpars + '\n' + patch(s.vertexShader, vertex); s.fragmentShader = (CITY.cPhoto ? PHOTO : '') + fpars + '\n' + patch(s.fragmentShader, fragment);
  };
  m.customProgramCacheKey = () => name; m.name = name; m.userData.uniforms = uniforms;
  return m;
}
