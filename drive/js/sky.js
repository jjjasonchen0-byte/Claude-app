import * as THREE from 'three';
import { CITY, blit, pass, target } from './gpu.js';
// Single-scattering atmosphere with lit cumulus and cirrus, baked to one map whenever the time changes.
// The same map gives the sky dome, the haze colour, the water's reflection and the ambient light.
const V = (v) => ({ value: v }), LAT = -33.87 * Math.PI / 180, DEC = -9 * Math.PI / 180;
const BR = [5.802e-6, 13.558e-6, 33.1e-6], BM = 5.2e-6, OZ = [.65e-6, 1.881e-6, .085e-6], R = 6360e3, TOP = 6460e3, I0 = 21;

export function sunAt(hour) {          // x east, z south
  const H = (hour - 12) * Math.PI / 12, e = -Math.cos(DEC) * Math.sin(H), n = Math.cos(LAT) * Math.sin(DEC) - Math.sin(LAT) * Math.cos(DEC) * Math.cos(H);
  return new THREE.Vector3(e, Math.sin(LAT) * Math.sin(DEC) + Math.cos(LAT) * Math.cos(DEC) * Math.cos(H), -n);
}
function transmittance(dir) {
  const c = dir.y, t = -R * c + Math.sqrt(R * R * c * c + TOP * TOP - R * R), n = 40, ds = t / n; let r = 0, m = 0, o = 0;
  for (let i = 0; i < n; i++) { const s = (i + .5) * ds, h = Math.sqrt(R * R + s * s + 2 * R * s * c) - R; r += Math.exp(-h / 8000) * ds; m += Math.exp(-h / 1200) * ds; o += Math.max(0, 1 - Math.abs(h - 25000) / 15000) * ds; }
  return BR.map((b, i) => Math.exp(-(b * r + BM * 1.1 * m + OZ[i] * o)));
}
export const SKY_UV = /* glsl */`
vec2 skyUV(vec3 d){ float e = asin(clamp(d.y, -1., 1.))/1.5707963; return vec2(atan(d.x, -d.z)/6.2831853 + .5, .5 + .5*sign(e)*sqrt(abs(e))); }`;

export class Sky {
  constructor(renderer, noise, size = 1536) {
    this.r = renderer; this.map = target(size, size / 2, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping });
    const f3 = (a) => `vec3(${a.map((v) => v.toExponential(4)).join(',')})`;
    this.mat = pass(`precision highp float; uniform vec3 sun; uniform vec3 sunT; uniform float night, cover; uniform sampler2D noise;
      const vec3 BR = ${f3(BR)}, OZ = ${f3(OZ)}; const float BM = ${BM.toExponential(3)}, RE = 6360e3, RT = 6460e3;
      float ext(vec3 o, vec3 d){ float b = dot(o, d); return -b + sqrt(max(b*b - dot(o,o) + RT*RT, 0.)); }
      vec3 dens(float h){ return vec3(exp(-h/8000.), exp(-h/1200.), max(0., 1. - abs(h-25000.)/15000.)); }
      vec3 od(vec3 o, vec3 d){ float t = ext(o, d)/8.; vec3 s = vec3(0.); for(int i=0;i<8;i++){ vec3 p = o + d*t*(float(i)+.5); s += dens(max(length(p)-RE, 0.))*t; } return s; }
      vec3 T(vec3 o){ return exp(-(BR*o.x + BM*1.1*o.y + OZ*o.z)); }
      float fb(vec2 p){ return texture2D(noise, p).r*.52 + texture2D(noise, p*2.13 + .3).g*.27 + texture2D(noise, p*4.7 + .7).r*.14 + texture2D(noise, p*11.).g*.07; }
      float cumulus(vec2 p){ float c = fb(p) + .22*(texture2D(noise, p*.31 + .1).r - .5); return smoothstep(1. - cover, 1. - cover + .2, c + .22); }
      void main(){
        float az = (vUv.x - .5)*6.2831853, v = vUv.y*2. - 1., e = sign(v)*v*v*1.5707963;
        vec3 d = vec3(sin(az)*cos(e), sin(e), -cos(az)*cos(e)); bool below = d.y < 0.; vec3 dd = d; if(below) dd = normalize(vec3(d.x, .004, d.z));
        vec3 o = vec3(0., RE + 60., 0.); float L = ext(o, dd), mu = dot(dd, sun); vec3 sc = vec3(0.), acc = vec3(0.); float prev = 0.;
        for(int i=0;i<28;i++){ float f = (float(i)+1.)/28.; f *= f; float t = L*f, ds = t - prev; vec3 p = o + dd*(prev + ds*.5); prev = t;
          vec3 de = dens(length(p)-RE)*ds; acc += de; float shade = smoothstep(-.02, .02, dot(normalize(p), sun) + sqrt(max(1. - RE*RE/dot(p,p), 0.)));
          vec3 tr = T(acc)*T(od(p, sun))*shade; float g = .76;
          float pr = .0596831*(1.+mu*mu), pm = .1193662*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu, 1.5));
          sc += tr*(BR*de.x*(pr + .035) + BM*de.y*(min(pm, 2.2) + .03)); }
        vec3 col = sc*${I0.toFixed(1)}*1.9;
        // night: city glow at the horizon
        col += night*(vec3(.0035,.005,.011) + vec3(.034,.021,.012)*exp(-max(dd.y,0.)*7.));
        if(!below && d.y > .015){
          float ty = 1./(d.y + .045); vec2 p = d.xz*ty*.17 + vec2(.37,.11); float c = cumulus(p), sh = 0.;
          vec2 sd = normalize(sun.xz + 1e-4)*.014/(max(sun.y, .12) + .35);
          for(int i=1;i<=4;i++) sh += cumulus(p + sd*float(i));
          vec3 amb = mix(col, vec3(dot(col, vec3(.33))), .55) + night*vec3(.012,.010,.009);
          float edge = exp(-sh*.62)*(.75 + .5*pow(max(mu,0.), 6.)); vec3 lit = sunT*edge*1.75 + amb*(.82 - .3*c);
          float a = c*smoothstep(.02, .16, d.y); col = mix(col, mix(lit, col, exp(-d.y*7.)*.75), a*.96);
          float ci = smoothstep(.52, .95, texture2D(noise, d.xz*ty*vec2(.05,.11) + .2).g*.6 + texture2D(noise, d.xz*ty*vec2(.13,.4)).r*.4); col += ci*(1.-a)*(sunT*.42 + amb*.1)*smoothstep(.05,.3,d.y);
        }
        if(below) col = mix(col, col*.35, smoothstep(0., -.12, d.y));
        gl_FragColor = vec4(min(col, vec3(60.)), 1.);
      }`, { sun: V(new THREE.Vector3()), sunT: V(new THREE.Color()), night: V(0), cover: V(.42), noise: V(noise) });
    this.uniforms = { skyMap: V(this.map.texture), sun: CITY.cSunDir, sunT: V(new THREE.Color()), disc: V(1), star: V(0), low: V(new THREE.Color()) };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: this.uniforms,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*vec4(mat3(viewMatrix)*position*100., 1.); gl_Position.z = gl_Position.w*.99999; }',
      fragmentShader: `precision highp float; uniform sampler2D skyMap; uniform vec3 sun, sunT, low; uniform float disc, star; varying vec3 d;${SKY_UV}
        float h(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){ vec3 n = normalize(d); vec2 u = skyUV(n); vec3 c = textureLod(skyMap, u, 0.).rgb;
          // the copy used for reflections in cars also shows a street: road below, façades with windows either side
          if(disc < .5){ float az = atan(n.x, n.z), id = floor(az*3.5), top = .16 + .42*fract(sin(id*91.7 + 4.)*437.5); vec2 w = vec2(az*28., n.y*26.); float win = step(.3, fract(w.x))*step(.35, fract(w.y)), on = step(.62, fract(sin(dot(floor(w), vec2(12.99, 78.2)))*437.58));
            vec3 wall = low*(1.6 + 1.5*fract(id*.37)); wall = mix(wall, mix(c*.55, vec3(.9,.62,.34)*on, star), win*.75); c = mix(c, wall, smoothstep(top + .01, top - .01, n.y)); c = mix(c, low, smoothstep(.02, -.05, n.y)); }
          float m = dot(n, sun); c += disc*sunT*(smoothstep(.99995, .99998, m)*45. + pow(max(m,0.), 1400.)*1.2);
          if(star > 0. && n.y > 0.){ vec3 q = n*170., i = floor(q); float r = h(i); c += star*step(.9965, r)*smoothstep(.45,.05,length(fract(q)-.5))*vec3(.8,.9,1.)*.35*smoothstep(.05,.4,n.y); }
          gl_FragColor = vec4(c, 1.); }` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -10;
    this.pm = new THREE.PMREMGenerator(renderer);
  }
  set(hour, cover = .42) {
    const d = sunAt(hour), night = 1 - THREE.MathUtils.smoothstep(d.y, -.1, .06), T = d.y > -.03 ? transmittance(new THREE.Vector3(d.x, Math.max(d.y, .005), d.z).normalize()) : [0, 0, 0];
    const fade = THREE.MathUtils.smoothstep(d.y, -.03, .03), sun = new THREE.Color(T[0] * fade, T[1] * fade, T[2] * fade).multiplyScalar(I0);
    const u = this.mat.uniforms; u.sun.value.copy(d); u.sunT.value.copy(sun).multiplyScalar(1 / I0 * 3); u.night.value = night; u.cover.value = cover;
    blit(this.r, this.mat, this.map);
    // after dusk the one shadow-casting light becomes the moon
    const moon = d.y < -.03, dir = moon ? new THREE.Vector3(.45, .62, -.64).normalize() : new THREE.Vector3(d.x, Math.max(d.y, .02), d.z).normalize();
    const col = moon ? new THREE.Color(.032, .042, .065).multiplyScalar(night) : sun;
    CITY.cSunDir.value.copy(dir); CITY.cSunCol.value.copy(col); CITY.cNight.value = night;
    this.uniforms.sunT.value.copy(moon ? new THREE.Color(.25, .28, .33) : sun); this.uniforms.star.value = night;
    // average sky radiance, read back from a tiny copy
    const px = new Float32Array(4 * 32), rt = this.tiny ||= target(8, 4, { type: THREE.FloatType }); this.copy ||= pass('uniform sampler2D s; void main(){ gl_FragColor = textureLod(s, vec2(vUv.x, .56 + vUv.y*.4), 6.); }', { s: V(this.map.texture) });
    blit(this.r, this.copy, rt); this.r.readRenderTargetPixels(rt, 0, 0, 8, 4, px); const s = CITY.cSkyCol.value.setRGB(0, 0, 0); for (let i = 0; i < 32; i++) { s.r += px[i * 4] / 32; s.g += px[i * 4 + 1] / 32; s.b += px[i * 4 + 2] / 32; }
    this.uniforms.low.value.copy(col).multiplyScalar(.045 * Math.max(dir.y, .1)).add(s.clone().multiplyScalar(.14));
    const sc = this.scene ||= new THREE.Scene(), parent = this.dome.parent; sc.add(this.dome); this.uniforms.disc.value = 0;
    const env = this.pm.fromScene(sc, 0, .1, 200); this.uniforms.disc.value = 1; parent?.add(this.dome);
    this.env?.dispose(); this.env = env; return { env: env.texture, dir, col, night, alt: d.y };
  }
}
