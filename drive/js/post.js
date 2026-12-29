import * as THREE from 'three';
import { CITY, blit, pass, target } from './gpu.js';
import { CITY_PARS } from './light.js';
import { SKY_UV } from './sky.js';
// HDR frame -> ambient occlusion (½ size) -> haze and light shafts (¼) -> bloom -> ACES, grade, vignette, grain
const V = (v) => ({ value: v });
const DEPTH = /* glsl */`uniform highp sampler2D tDepth; uniform mat4 invP, invV; uniform vec2 px;
vec3 viewPos(vec2 u, float d){ vec4 p = invP*vec4(u*2.-1., d*2.-1., 1.); return p.xyz/p.w; }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056,.00583715)))); }`;

export class Post {
  constructor(renderer, sky, q) {
    this.r = renderer; this.q = q; const cam = { tDepth: V(null), invP: V(new THREE.Matrix4()), invV: V(new THREE.Matrix4()), px: V(new THREE.Vector2()) }; this.cam = cam;
    this.ao = pass(`precision highp float; ${DEPTH} uniform float scale;
      #define SNAP(u) ((floor((u)/px) + .5)*px)
      void main(){ vec2 c = SNAP(vUv + px*.01); float d = texture2D(tDepth, c).r; if(d >= 1.){ gl_FragColor = vec4(1., 1e4, 0., 1.); return; }
        vec3 p = viewPos(c, d); vec3 r = viewPos(c + vec2(px.x,0.), texture2D(tDepth, c + vec2(px.x,0.)).r) - p, l = p - viewPos(c - vec2(px.x,0.), texture2D(tDepth, c - vec2(px.x,0.)).r), t = viewPos(c + vec2(0.,px.y), texture2D(tDepth, c + vec2(0.,px.y)).r) - p, b = p - viewPos(c - vec2(0.,px.y), texture2D(tDepth, c - vec2(0.,px.y)).r);
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b)); float R = clamp(-p.z*.05, min(.35, -p.z*.13), 1.6), a = 0., k = ign(gl_FragCoord.xy)*6.283, sr = min(R*scale/-p.z, .12);
        for(int i=0;i<${q.ao || 8};i++){ float f = (float(i)+.5)/${(q.ao || 8).toFixed(1)}, g = k + f*15.; vec2 u = SNAP(c + vec2(cos(g)*px.x/px.y, sin(g))*f*sr); if(u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) continue; vec3 v = viewPos(u, texture2D(tDepth, u).r) - p; float vv = dot(v, v), vn = dot(v, n) - .012*-p.z*.12 - .015; a += max(0., vn)/(vv + min(.02, R*R*.16))*max(0., 1. - vv/(R*R)); }
        gl_FragColor = vec4(max(0., 1. - a*${(2.1 / (q.ao || 8)).toFixed(4)}*(.55 + R*.35)), -p.z, 0., 1.); }`, { ...cam, scale: V(1) });
    this.vol = pass(`precision highp float; ${CITY_PARS} ${DEPTH} ${SKY_UV} uniform sampler2D sky; uniform float dens, lift;
      void main(){ float d = texture2D(tDepth, vUv).r; vec3 v = viewPos(vUv, min(d, .99999)), o = invV[3].xyz, r = mat3(invV)*normalize(v); float L = min(length(v), 2600.), j = ign(gl_FragCoord.xy + .5), pt = 0.; bool far = d >= 1.;
        float mu = dot(r, cSunDir), g = .72, ph = .0796*(1.-g*g)/pow(1.+g*g-2.*g*mu, 1.5) + .035; vec3 hz = textureLod(sky, skyUV(normalize(vec3(r.x, max(r.y, .03) + .02, r.z))), 4.).rgb; float od = 0.; vec3 s = vec3(0.); float T = 1.;
        for(int i=0;i<${q.vol || 14};i++){ float f = (float(i) + j)/${(q.vol || 14).toFixed(1)}; float t = L*f*f, ds = L*2.*f/${(q.vol || 14).toFixed(1)}; vec3 p = o + r*t; float den = dens*exp(-max(p.y - 8., 0.)/lift); vec2 u = cityUV(p.xz); float lit = 1.;
          if(cityIn(u)){ vec4 F = texture2D(cField, u); lit = smoothstep(-.5, 1.5, p.y - F.r); vec3 lm = texture2D(cLamp, u).rgb; s += T*den*ds*lm*lm*cNight*14.*exp(-max(p.y - F.b - 4., 0.)*.3); }
          s += T*den*ds*(cSunCol*ph*lit*1.5 + hz*(.35 + .65*lit)); T *= exp(-den*ds); }
        if(far){ float k = 1. - T; s *= .25; T = 1. - k*.12; } gl_FragColor = vec4(s, T); }`, { ...cam, sky: V(sky), dens: V(.00042), lift: V(130), ...CITY });
    this.down = pass('precision highp float; uniform sampler2D s; uniform vec2 px; uniform float cut; void main(){ vec3 c = vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec3 t = texture2D(s, vUv + vec2(x,y)*px*1.15).rgb; if(cut > 0.){ float l = max(max(t.r,t.g),t.b); t *= max(0., l - cut)/max(l, 1e-4); t = min(t, vec3(40.)); t /= 1. + max(max(t.r,t.g),t.b)*.04; } c += t*(x==0?2.:1.)*(y==0?2.:1.); } gl_FragColor = vec4(c/16., 1.); }', { s: V(null), px: V(new THREE.Vector2()), cut: V(0) });
    this.up = pass('precision highp float; uniform sampler2D s; uniform vec2 px; void main(){ vec3 c = vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) c += texture2D(s, vUv + vec2(x,y)*px).rgb*(x==0?2.:1.)*(y==0?2.:1.); gl_FragColor = vec4(c/16.*.82, 1.); }', { s: V(null), px: V(new THREE.Vector2()) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    // eye adaptation: a centre-weighted log average of the frame, eased over time in a 1-pixel target
    this.meter = pass('precision highp float; uniform sampler2D s, last; uniform float k; void main(){ float a = 0., w = 0.; for(int y=0;y<9;y++) for(int x=0;x<12;x++){ vec2 u = (vec2(x,y) + .5)/vec2(12.,9.); float g = exp(-dot((u - vec2(.5,.42))*vec2(1.6,2.2), (u - vec2(.5,.42))*vec2(1.6,2.2))*1.6); a += g*log(clamp(dot(texture2D(s, u).rgb, vec3(.2126,.7152,.0722)), 1e-3, 12.)); w += g; } gl_FragColor = vec4(mix(texture2D(last, vec2(.5)).r, a/w, k), 0., 0., 1.); }', { s: V(null), last: V(null), k: V(1) });
    this.eye = [0, 1].map(() => target(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })); this.cut = true;
    this.final = pass(`precision highp float; ${DEPTH} uniform sampler2D tC, tAO, tV, tB, tE, tS; uniform vec2 half_; uniform float smoke, key, eMin, eMax, bloom, speed, time, fade; uniform vec2 vpx; uniform vec3 lift3;
      vec3 aces(vec3 c){ const mat3 A = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), B = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); c = A*c; c = (c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(B*c, 0., 1.); }
      void main(){ float exposure = clamp(key/exp(texture2D(tE, vec2(.5)).r), eMin, eMax); vec2 u = vUv, q = u - .5; float d = texture2D(tDepth, u).r; vec3 c = texture2D(tC, u).rgb;
        float z = -viewPos(u, d).z;      // what moves with you, like the dashboard, stays sharp
        ${q.blur ? 'if(speed > .004 && z > 1.7){ float m = smoothstep(.12, .75, length(q*vec2(1.,1.25)))*speed, w = 1.; vec2 st = q*m*.022; float j = ign(gl_FragCoord.xy); for(int i=1;i<6;i++){ vec2 b = u - st*(float(i) + j - .5); float k = step(1.7, -viewPos(b, texture2D(tDepth, b).r).z); c += min(texture2D(tC, b).rgb, vec3(12.))*k; w += k; } c /= w; }' : ''}
        ${q.ao ? 'vec2 h = px*2.; float a = 0., w = 0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 s = texture2D(tAO, u + vec2(x,y)*h).rg; float k = 1./(.02*z + .05 + abs(s.g - z)); a += s.r*k; w += k; } a /= w; float l = dot(c, vec3(.3,.6,.1)); c *= mix(a, 1., smoothstep(1.2, 5., l)*.6);' : ''}
        // smoke, drawn at half size: take it from those of the four nearest texels that saw the same thing behind it
        if(smoke > .5){ vec2 g = u*half_ - .5, b = floor(g), f = g - b; vec4 s = vec4(0.); float w = 0.; for(int i=0;i<4;i++){ vec2 o = vec2(i & 1, i >> 1), t = (b + o + .5)/half_; float k = abs(1. - o.x - f.x)*abs(1. - o.y - f.y)/(.03 + abs(viewPos(t, texture2D(tDepth, (floor(t/px + .01) + .5)*px).r).z + z)/(.1 + z*.05)) + 1e-5; s += texture2D(tS, t)*k; w += k; } s /= w; c = c*(1. - s.a) + s.rgb; }
        vec4 v = vec4(0.); float vw = 0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float k = (x==0?2.:1.)*(y==0?2.:1.); v += texture2D(tV, u + vec2(x,y)*vpx)*k; vw += k; } v /= vw; c = c*v.a + v.rgb;
        c += texture2D(tB, u).rgb*bloom; c *= exposure; c *= 1. - .24*smoothstep(.3, .9, length(q*vec2(1.05, .9)));
        // grade: a little warmth in the lights, teal in the shadows, gentle contrast
        float y = dot(c, vec3(.2126,.7152,.0722)); c *= mix(vec3(.94,1.0,1.06), vec3(1.05,1.0,.94), smoothstep(.02, .7, y)); c = mix(vec3(y), c, 1.08); c = aces(max(c, 0.)*1.18);
        c = mix(c*12.92, 1.055*pow(c, vec3(1./2.4)) - .055, step(.0031308, c)); c += (ign(gl_FragCoord.xy + fract(time)*61.) - .5)*.014; gl_FragColor = vec4(c*fade, 1.); }`,
      { ...cam, tC: V(null), tAO: V(null), tV: V(null), tB: V(null), tE: V(null), tS: V(null), half_: V(new THREE.Vector2()), smoke: V(0), key: V(.165), eMin: V(.2), eMax: V(1.5), bloom: V(.07), speed: V(0), time: V(0), fade: V(1), vpx: V(new THREE.Vector2()), lift3: V(new THREE.Vector3()) });
  }
  size(w, h) {
    if (w === this.w && h === this.h) return; this.w = w; this.h = h; const q = this.q; for (const t of [this.main, this.aoT, this.volT, this.softT, ...this.mips || []]) t?.dispose();
    this.main = target(w, h, { samples: q.msaa, depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }); const l = { minFilter: THREE.LinearFilter };
    if (q.ao) this.aoT = target(w >> 1, h >> 1, { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.volT = target(Math.max(1, w >> 2), Math.max(1, h >> 2), l); this.softT = target(Math.max(1, w >> 1), Math.max(1, h >> 1), l);
    this.mips = []; for (let i = 1; i <= 6 && h >> i > 6; i++) this.mips.push(target(Math.max(1, w >> i), Math.max(1, h >> i), l));
  }
  // soft: a scene of its own for smoke, see fx.js
  render(scene, camera, dt, soft) {
    const { r, cam, q } = this, f = this.final.uniforms; r.setRenderTarget(this.main); r.clear(); r.render(scene, camera); r.setRenderTarget(null); this.info = { calls: r.info.render.calls, triangles: r.info.render.triangles };
    cam.tDepth.value = this.main.depthTexture; cam.invP.value.copy(camera.projectionMatrixInverse); cam.invV.value.copy(camera.matrixWorld); cam.px.value.set(1 / this.w, 1 / this.h);
    if (f.smoke.value = +soft.visible) { const c = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.setClearColor(0, 0); r.setRenderTarget(this.softT); r.clear(); r.render(soft, camera); r.setRenderTarget(null); r.setClearColor(c, a); f.tS.value = this.softT.texture; f.half_.value.set(this.softT.width, this.softT.height); }
    if (q.ao) { this.ao.uniforms.scale.value = camera.projectionMatrix.elements[5] / 2; blit(r, this.ao, this.aoT); f.tAO.value = this.aoT.texture; }
    blit(r, this.vol, this.volT); f.tV.value = this.volT.texture; f.vpx.value.set(1 / this.volT.width, 1 / this.volT.height);
    let s = this.main, d = this.down.uniforms; for (const [i, m] of this.mips.entries()) { d.s.value = s.texture; d.px.value.set(1 / s.width, 1 / s.height); d.cut.value = i ? 0 : this.glow || 4; blit(r, this.down, m); s = m; }
    const u = this.up.uniforms, a = r.autoClear; r.autoClear = false; for (let i = this.mips.length - 1; i > 0; i--) { u.s.value = this.mips[i].texture; u.px.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); blit(r, this.up, this.mips[i - 1]); } r.autoClear = a;
    const e = this.meter.uniforms; e.s.value = this.main.texture; e.last.value = this.eye[0].texture; e.k.value = this.cut ? 1 : 1 - Math.exp(-dt * 1.6); this.cut = false; blit(r, this.meter, this.eye[1]); this.eye.reverse(); f.tE.value = this.eye[0].texture;
    f.tC.value = this.main.texture; f.tB.value = this.mips[0].texture; f.time.value += dt; blit(r, this.final, null);
  }
}
