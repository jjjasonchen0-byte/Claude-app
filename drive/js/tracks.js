import * as THREE from 'three';
import { CITY, target } from './gpu.js';
// Live tyre tracks. A hidden height picture lies over the ground round the car; every wheel stamps its tread into it, and the ground (ground.js) reads it:
// below nought the soil is pushed down, above it is lifted. A place always lands on the same texel, modulo the picture's size, so nothing slides when the
// car moves: only the strips that come into range are wiped. Drive far enough and the tracks are gone.
//   r height, 1 = RUT metres   g mud on hard ground   b water squeezed off a wet road   a touched at all
export const SPAN = 32, RUT = .06;
const MAX = 512, FAR = SPAN / 2, HALF = .2;      // a stamp is .4 m wide: the tyre and the soil it lifts on both sides
const vert = () => `attribute vec4 aSet; attribute vec3 aAt; varying vec4 s; varying vec3 q; void main(){ s = aSet; q = aAt; gl_Position = vec4(position.xy, 0., 1.); }`;

// how deep a wheel sinks here, 0…1: only soil gives way, wet soil more
export const sink = (C, x, z, wet) => C.roadDist(x, z) < -1.2 && C.A.green[Math.floor((z - C.play[1]) / 2) * C.map[0] + Math.floor((x - C.play[0]) / 2)] > 0 ? .5 + .45 * wet : 0;

export class Tracks {
  constructor(renderer, C, size) {
    this.r = renderer; this.C = C; this.rt = target(size, size, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 }); this.last = new WeakMap(); this.fade = 0; this.scene = new THREE.Scene(); this.cam = new THREE.Camera();
    const mk = (fragmentShader, src, dst, order) => { const g = new THREE.BufferGeometry(), idx = new Uint16Array(MAX * 6); for (let i = 0; i < MAX; i++) idx.set([0, 1, 2, 2, 1, 3].map((k) => i * 4 + k), i * 6); g.setIndex(new THREE.BufferAttribute(idx, 1)); for (const [k, n] of [['position', 3], ['aSet', 4], ['aAt', 3]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(MAX * 4 * n), n).setUsage(THREE.DynamicDrawUsage)); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: vert(), fragmentShader, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: src, blendDst: dst, blendSrcAlpha: src, blendDstAlpha: dst })); m.frustumCulled = false; m.renderOrder = order; m.n = 0; this.scene.add(m); return m; };
    this.wipe = mk('varying vec4 s; varying vec3 q; void main(){ gl_FragColor = s; }', THREE.ZeroFactor, THREE.SrcColorFactor, 0);           // what is there, times s
    this.stamp = mk(/* glsl */`varying vec4 s; varying vec3 q; float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.2)))*437.58); }
      void main(){                                  // q: metres across, metres along, how much the wheel slides; s: height, mud, water, strength
        float x = abs(q.x), churn = clamp(q.z, 0., 1.), a = q.y + x*.7, n = mix(h(floor(q.xy*60.)), h(floor(q.xy*23.) + 9.), .5);
        float rib = smoothstep(.004, .012, abs(x - .034))*smoothstep(.0, .010, abs(x)), lug = smoothstep(.22, .44, abs(fract(a/.09 + step(0., q.x)*.5) - .5)*2.)*mix(1., rib, .8), tyre = smoothstep(.116, .100, x);
        float bank = exp(-pow((x - .148)/.026, 2.))*(.55 + .7*n), deep = tyre*mix(.42 + .58*lug, .8 + .2*n, churn);
        float height = s.x*(bank*(.75 + churn*.6) - deep), print = s.y*tyre*mix(lug, .6, churn)*(.55 + .45*n), dry = s.z*tyre*(.8 + .2*lug), on = s.w*smoothstep(${HALF.toFixed(2)}, .17, x); if(s.x < .01) on *= tyre;
        gl_FragColor = vec4(height, print, dry, 1.)*on; }`, THREE.OneFactor, THREE.OneMinusSrcAlphaFactor, 1);
    CITY.cTrack = { value: this.rt.texture }; CITY.cTrackAt = { value: new THREE.Vector4(0, 0, 1 / SPAN, size) }; this.at = null; this.gone = true;
  }
  // four corners [x, z] in the world -> the picture, once for every copy that touches it
  quad(m, P, set, at) {
    const xs = P.map((p) => p[0] / SPAN), zs = P.map((p) => p[1] / SPAN), g = m.geometry.attributes;
    for (let i = Math.floor(Math.min(...xs)); i <= Math.floor(Math.max(...xs)); i++) for (let j = Math.floor(Math.min(...zs)); j <= Math.floor(Math.max(...zs)); j++) { if (m.n >= MAX) return; const o = m.n++ * 4; P.forEach((p, k) => { g.position.setXYZ(o + k, (xs[k] - i) * 2 - 1, (zs[k] - j) * 2 - 1, 0); g.aSet.setXYZW(o + k, ...set[k % set.length]); g.aAt.setXYZ(o + k, ...at?.[k] || [0, 0, 0]); }); }
  }
  box(x0, z0, x1, z1, set) { this.quad(this.wipe, [[x0, z0], [x1, z0], [x0, z1], [x1, z1]], [set]); }
  // one wheel of something, from where it was to where it is
  roll(who, i, x, z, set, slide) {
    let list = this.last.get(who); if (!list) this.last.set(who, list = []); const l = list[i]; if (!set) { list[i] = null; return; } if (!l) { list[i] = { x, z, set, slide, s: 0 }; return; }
    const d = Math.hypot(x - l.x, z - l.z); if (d < .04) return; const n = d < 4 ? [(z - l.z) / d * HALF, -(x - l.x) / d * HALF] : null, now = { x, z, set, slide, s: (l.s + d) % 620, n };
    if (n) { const m = l.n || n, w = HALF; this.quad(this.stamp, [[l.x + m[0], l.z + m[1]], [l.x - m[0], l.z - m[1]], [x + n[0], z + n[1]], [x - n[0], z - n[1]]], [l.set, l.set, set, set], [[w, l.s, l.slide], [-w, l.s, l.slide], [w, l.s + d, slide], [-w, l.s + d, slide]]); } list[i] = now;
  }
  step(dt, me, wet, rain, tyres, cars, models) {
    const { C } = this, cx = Math.round(me.x), cz = Math.round(me.z), was = this.at, F = FAR, none = [0, 0, 0, 0]; this.wipe.n = this.stamp.n = 0;
    if (!was || Math.abs(cx - was[0]) > F || Math.abs(cz - was[1]) > F) this.box(0, 0, SPAN - 1e-4, SPAN - 1e-4, none);
    else { const dx = cx - was[0], dz = cz - was[1]; if (dx) this.box(dx > 0 ? was[0] + F : cx - F, 0, dx > 0 ? cx + F : was[0] - F, SPAN - 1e-4, none); if (dz) this.box(0, dz > 0 ? was[1] + F : cz - F, SPAN - 1e-4, dz > 0 ? cz + F : was[1] - F, none); }
    this.at = [cx, cz]; CITY.cTrackAt.value.x = cx; CITY.cTrackAt.value.y = cz;
    // a wet road closes behind a tyre in seconds; rain slowly washes mud off and rounds ruts
    if ((this.fade += dt) > .1) { const t = this.fade; this.fade = 0; if (wet > .02) this.box(0, 0, SPAN - 1e-4, SPAN - 1e-4, [Math.exp(-t * rain * .006), Math.exp(-t * rain * .07), Math.exp(-t / 2.6), 1]); }
    const k = me.k, rx = me.dz, rz = -me.dx; [[k.A, k.track], [k.A, -k.track], [-k.B, k.track], [-k.B, -k.track]].forEach(([a, b], i) => { const x = me.x + me.dx * a + rx * b, z = me.z + me.dz * a + rz * b, soft = me.air || me.deck || me.sink ? -1 : sink(C, x, z, wet); this.roll(me, i, x, z, soft < 0 ? null : soft ? [soft, 0, 0, 1] : [0, Math.min(1, tyres[i] * 1.3), wet, Math.min(1, tyres[i] * 1.3 + wet)], me.skid * .8); });
    if (wet > .15) for (const c of cars) if (Math.abs(c.x - cx) < F - 3 && Math.abs(c.z - cz) < F - 3) { const m = models[c.type], s = Math.sin(c.yaw), q = Math.cos(c.yaw), b = m.wx || m.W / 2 - .12; m.axles.forEach((a, i) => { for (const o of [b, -b]) this.roll(c, i * 2 + (o < 0), c.x + s * a + q * o, c.z + q * a - s * o, [0, 0, wet, wet], 0); }); }
    if (!this.wipe.n && !this.stamp.n) return; for (const m of [this.wipe, this.stamp]) { m.visible = m.n > 0; m.geometry.setDrawRange(0, m.n * 6); for (const a of Object.values(m.geometry.attributes)) { a.clearUpdateRanges(); a.addUpdateRange(0, m.n * 4 * a.itemSize); a.needsUpdate = true; } }
    const r = this.r, old = r.getRenderTarget(), clear = r.autoClear, sh = r.shadowMap.autoUpdate; r.autoClear = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.render(this.scene, this.cam); r.setRenderTarget(old); r.autoClear = clear; r.shadowMap.autoUpdate = sh;
  }
}

// How the ground reads it. track(): the picture at a place, nothing outside its reach; e: how blurred
export const TRACK = /* glsl */`
#define RUT ${RUT.toFixed(3)}
uniform highp sampler2D cTrack; uniform vec4 cTrackAt;
vec4 track(vec2 p, float px){ vec2 d = abs(p - cTrackAt.xy)*cTrackAt.z; return textureLod(cTrack, p*cTrackAt.z, log2(max(px*cTrackAt.w*cTrackAt.z, 1.)))*smoothstep(.49, .42, max(d.x, d.y)); }
`;
