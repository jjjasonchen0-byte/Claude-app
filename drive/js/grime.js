import { soft } from './data.js';
import * as THREE from 'three';
import { CITY } from './gpu.js';
import { clamp } from './data.js';
import { CRUSHED } from './crash.js';
// What the streets do to the car. Mud, dust and rain are layers inside the car's own materials, not decals:
// each wheel checks what it stands on, the amounts rise, a mask painted into the mesh turns them into dirt, and it stays until it is washed.
const U = { gMud: { value: 0 }, gDust: { value: 0 }, gRain: { value: 0 }, gFlow: { value: 0 }, gDents: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) }, gArch: { value: [new THREE.Vector4(), new THREE.Vector4()] } }, ss = THREE.MathUtils.smoothstep;
// the painted mask: x how readily mud sticks here, y 1 on the wheels
export function mask(x, y, z, wheel, arches = [1.36, -1.44], tail = -2.39) {
  if (wheel) return 1; let m = .75 * (1 - ss(y, .12, .95)); for (const w of arches) { const d = Math.hypot(z - w, y - .38); m += .55 * (1 - ss(d, .42, .8)); if (z < w) m += .3 * (1 - ss(w - z, .4, 1.3)) * (1 - ss(y, .3, .8)); } return Math.min(1, m + (z < tail + .49 ? .4 * (1 - ss(y, .35, 1.05)) : 0));
}
const PARS = /* glsl */`
uniform float gMud, gDust, gRain, gFlow; uniform highp mat3 normalMatrix; varying vec3 vG, vGn; varying float vGm, vDent; float gDirt = 0., gWet = 0.; vec3 gBump = vec3(0.);
// rain sitting in beads: xy lean of the surface, z cover
vec3 beads(vec2 p, float n, float amt){ vec2 q = p*n, i = floor(q), f = fract(q) - .5, h = h22(i); float w = max(fwidth(q.x), fwidth(q.y)), a = fract(h.x*7. + gFlow*(.05 + .12*h.y)), r = (.14 + .26*h.y)*step(fract(h.x*3.7), amt)*smoothstep(0., .1, a)*smoothstep(1., .85, a); vec2 d = f - (h22(i + 7.) - .5)*.36; float l = length(d), m = smoothstep(r, r*.55, l)*step(.01, r)*smoothstep(.6, .2, w); return vec3(d/max(r, .05)*m, m); }
// …and running off in threads
vec3 threads(vec2 p, float amt){ float c = p.x*34. + sin(p.y*9. + floor(p.x*34.)*2.)*.18, i = floor(c), h = h11(i), y = p.y*1.6 + gFlow*(.35 + h) + h*9., s = fract(y), d = fract(c) - .5, m = smoothstep(.17, .05, abs(d))*smoothstep(0., .06, s)*smoothstep(.75, .1, s)*step(h21(vec2(i, floor(y))), amt*.55)*smoothstep(.6, .2, fwidth(c)); return vec3(d*4.*m, 0., m); }
`;
const LAYER = /* glsl */`{
  vec3 a = abs(vGn); vec2 p = a.y > max(a.x, a.z) ? vG.xz : a.x > a.z ? vG.zy : vG.xy; vec4 n = texture2D(cNoise, p*.55 + vGm*.13), f = texture2D(cNoise, p*2.9 + .4), k = texture2D(cNoise, p*8.3 + .7), g = texture2D(cStone, p*2.6); float up = smoothstep(.2, .9, vGn.y);
  // mud: thick where the mask is strong, broken up by splatter, darker and shinier while it is wet
  float reach = gMud*vGm*1.5 + (n.r - .5)*.75*smoothstep(0., .25, gMud) + (f.r - .5)*.45 + (k.r - .5)*.4, mud = smoothstep(.47, .60, reach); mud = max(mud, smoothstep(.80, .84, k.r*.62 + f.g*.5)*smoothstep(.05, .5, gMud*(vGm + .35))); float film = clamp(gMud*vGm*.55, 0., .5);
  float dust = clamp(gDust*(.25 + .55*up + .45*vGm)*(.55 + .9*n.r), 0., .82)*(1. - .8*gRain);
  vec3 mc = mix(vec3(.17,.122,.078), vec3(.055,.038,.024), max(gRain, .1 + .7*smoothstep(.3, .7, n.g + f.r - .5)))*(.45 + .55*g.b + .5*k.r); gDirt = max(max(mud, film), dust);
  // torn paint and broken glass where it was hit
  if(vDent > .02){ float w = smoothstep(.05, .2, vDent + (f.r - .5)*.12); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09,.088,.085), w*.75*step(.45, k.g)); diffuseColor.a = mix(diffuseColor.a, .9, w*step(diffuseColor.a, .9)*step(.5, k.r)); }
  diffuseColor.rgb = mix(mix(mix(diffuseColor.rgb, vec3(.33,.28,.215), dust), mc, film), mc, mud); diffuseColor.a = mix(diffuseColor.a, 1., gDirt*.96);
  vec2 hn = (g.rg - .5)*1.1*mud*smoothstep(.02, .004, fwidth(p.x)); gBump = normalMatrix*(a.y > max(a.x, a.z) ? vec3(hn.x, 0., hn.y) : a.x > a.z ? vec3(0., hn.y, hn.x) : vec3(hn.x, hn.y, 0.));
  if(gRain > .01){ vec3 b = beads(p, 118., gRain*.6) + beads(p + 3.1, 64., gRain*.28); if(up < .85) b += threads(a.x > a.z ? vG.zy : vec2(vG.x, vG.y - vG.z*.6), gRain); else b += threads(vec2(vG.x, -vG.z), gRain*.3); b *= .7 - .5*mud; gWet = min(b.z, 1.);
    vec3 o = a.y > max(a.x, a.z) ? vec3(b.x, 0., b.y) : a.x > a.z ? vec3(0., b.y, b.x) : vec3(b.x, b.y, 0.); gBump += normalMatrix*o*.55; diffuseColor.rgb *= 1. - .25*gRain*gDirt; diffuseColor.a = mix(diffuseColor.a, max(diffuseColor.a, .34), gWet*.6); }
}`;
const at = { map_fragment: LAYER, roughnessmap_fragment: 'roughnessFactor = mix(mix(roughnessFactor, mix(.93, .42, gRain), gDirt), .06, gWet);', metalnessmap_fragment: 'metalnessFactor *= 1. - gDirt;', normal_fragment_maps: 'if(vDent > .01){ vec3 fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); normal = normalize(mix(normal, dot(fn, normal) < 0. ? -fn : fn, min(.85, vDent*7.))); } normal = normalize(normal + gBump);', clearcoat_normal_fragment_maps: '#ifdef USE_CLEARCOAT\nclearcoatNormal = normalize(mix(clearcoatNormal, normal, min(1., vDent*7.)) + gBump);\n#endif', emissivemap_fragment: 'totalEmissiveRadiance *= (1. - .8*gDirt)*(1. - smoothstep(.10, .16, vDent));', lights_physical_fragment: '#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1. - gDirt;\n#endif' };
const after = (src, k, code) => { const inc = `#include <${k}>`; if (!src.includes(inc)) throw new Error('grime: no ' + inc); return src.replace(inc, () => inc + '\n' + code); };
export const DENTS = U.gDents, ARCHES = U.gArch;
// more: { key, pars, at, uniforms } for a material that needs shader code of its own after the dirt
export function dirty(m, more) {
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, CITY, U, more?.uniforms); s.vertexShader = after(after(CRUSHED + 'uniform vec4 gDents[6], gArch[2]; attribute float aGrime, aBody; varying vec3 vG, vGn; varying float vGm, vDent;\n' + s.vertexShader, 'begin_vertex', 'vG = position; vGm = aGrime; vDent = 0.; if(aBody > .5){ vec3 d = vec3(0.); for(int i = 0; i < 6; i++) d += crushed(position, gDents[i]); transformed = spared(spared(transformed + d, position, gArch[0]), position, gArch[1]); vDent = length(d); }'), 'beginnormal_vertex', 'vGn = normal;'); let f = after(s.fragmentShader, 'clipping_planes_pars_fragment', PARS + (more?.pars || '')); for (const k in at) f = after(f, k, at[k] + '\n' + (more?.at[k] || '')); s.fragmentShader = f; };
  m.customProgramCacheKey = () => 'grime' + (more?.key || ''); m.needsUpdate = true;
}

const N = 1600;
export class Grime {
  constructor(C, sun, was) {
    this.C = C; [this.mud, this.dust] = was || [0, .08]; this.wet = 0; this.tyre = [0, 0, 0, 0]; this.last = [null, null, null, null]; this.n = 0; this.t = 0;
    // tyre marks: ribbons from one fixed ring buffer, oldest overwritten first
    const g = this.g = new THREE.BufferGeometry(), idx = new Uint16Array(N * 6); for (let i = 0; i < N; i++) idx.set([0, 1, 2, 2, 1, 3].map((k) => i * 4 + k), i * 6); g.setIndex(new THREE.BufferAttribute(idx, 1)); for (const [k, n] of [['position', 3], ['aMark', 4]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(N * 4 * n), n).setUsage(THREE.DynamicDrawUsage));
    this.u = { sun, t: { value: 0 }, w: CITY.cTrackAt }; this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: this.u,
      vertexShader: 'attribute vec4 aMark; uniform float t; uniform vec4 w; varying vec4 m; varying float a; varying vec2 g; void main(){ m = aMark; g = position.xz; a = aMark.x*smoothstep(90., 45., t - aMark.z); vec2 d = abs(g - w.xy)*w.z; if(m.y > .5) a *= smoothstep(.40, .48, max(d.x, d.y)); gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 sun; varying vec4 m; varying float a; varying vec2 g; float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.2)))*437.58); } void main(){ float e = abs(m.w), k = a*smoothstep(1., .75, e)*(.6 + .4*h(floor(g*28.))); if(m.y > .5) k *= .35 + .65*step(.25, h(floor(g*13.) + 3.)); vec3 c = mix(vec3(.012), vec3(.17,.12,.075), step(.5, m.y))*(sun*.8 + .01); gl_FragColor = vec4(c, k); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }
  on(x, z) { return soft(this.C, x, z); }
  wash() { this.mud = this.dust = 0; this.tyre.fill(0); this.wet = 1; }
  step(dt, me, rain, road) {
    const roll = Math.min(1, me.speed / 9), P = this.g.attributes.position, M = this.g.attributes.aMark; this.t += dt; this.u.t.value = this.t;
    const k4 = me.k; [[k4.A, k4.track], [k4.A, -k4.track], [-k4.B, k4.track], [-k4.B, -k4.track]].forEach(([a, b], i) => {      // the driven car's own four wheels: all of them leave rubber in a skid
      const x = me.x + me.dx * a + me.dz * b, z = me.z + me.dz * a - me.dx * b, y = me.wh[i] + .025, soil = !me.air && !me.deck && !me.sink && this.on(x, z);
      if (soil) { this.tyre[i] += (.35 + .65 * road - this.tyre[i]) * Math.min(1, dt * 2 * roll); this.mud += dt * roll * (.006 + .04 * road + .02 * me.slip * road) / 2; this.dust += dt * roll * .022 * (1 - road) / 2; } else this.tyre[i] *= Math.exp(-dt * me.speed * .022);
      const rubber = !soil && road < .5 && me.skid > .34 ? Math.min(.85, .3 + me.skid * .5) : 0, dirt = soil ? .4 * roll : this.tyre[i] * .8, s = me.air || me.speed < .8 ? 0 : Math.max(rubber, dirt), kind = rubber > dirt ? 0 : 1, l = this.last[i];
      if (s < .04) { this.last[i] = null; return; } const d = l ? Math.hypot(x - l[0], z - l[2]) : 0; if (l && d < .22) return; const nx = l && d < 6 ? (z - l[2]) / d : 0, nz = l && d < 6 ? -(x - l[0]) / d : 0, cur = [x, y, z, s, nx, nz];
      if (l && d < 6) { const k = this.n++ % N * 4, w = .115, q = l[4] || l[5] ? l : [...l.slice(0, 4), nx, nz]; [[q, 1], [q, -1], [cur, 1], [cur, -1]].forEach(([v, e], j) => { P.setXYZ(k + j, v[0] + v[4] * w * e, v[1], v[2] + v[5] * w * e); M.setXYZW(k + j, v[3], kind, this.t, e); }); P.addUpdateRange(k * 3, 12); M.addUpdateRange(k * 4, 16); P.needsUpdate = M.needsUpdate = true; }
      this.last[i] = cur;
    });
    // town dust settles slowly; rain rinses dust quickly and mud only a little
    if (this.dust < .3) this.dust += me.speed * dt * 4e-5; this.wet += (rain - this.wet) * Math.min(1, dt * (rain ? .5 : .07 + me.speed * .004)); this.dust -= rain * dt * .05; this.mud -= rain * dt * (.0015 + me.speed * .00012); this.mud = clamp(this.mud, 0, 1); this.dust = clamp(this.dust, 0, 1);
    U.gMud.value = this.mud; U.gDust.value = this.dust; U.gRain.value = this.wet; U.gFlow.value += dt * (.25 + me.speed * .09);
  }
}
