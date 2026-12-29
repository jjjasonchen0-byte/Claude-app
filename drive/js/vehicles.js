import * as THREE from 'three';
import { MODELS } from './models.js';
// Everything that stands on the road: the vehicles themselves (fleet.js), their soft shadows and the light of their headlamps on the road.
// Vehicles face +z and their left side, the kerb side in Australia, is +x.
export class Vehicles extends THREE.Group {
  constructor(max, fleet) {
    super(); this.fleet = fleet; this.add(fleet);
    // soft contact shadow under everything that stands on the road, and headlight pools at night
    const flat = (name, blending, code, n) => { const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -60, uniforms: { night: { value: 0 } }, vertexShader: 'varying vec2 p; void main(){ p = uv*2. - 1.; gl_Position = projectionMatrix*viewMatrix*instanceMatrix*vec4(position, 1.); }', fragmentShader: `varying vec2 p; uniform float night; void main(){ ${code} }` }), n); m.name = name; m.frustumCulled = false; m.count = 0; m.renderOrder = 2; this.add(m); return m; };
    this.blob = flat('blob', THREE.NormalBlending, 'vec2 q = pow(abs(p), vec2(2.4)); float d = 1. - smoothstep(.12, 1., q.x + q.y); gl_FragColor = vec4(0., 0., 0., d*.72);', max * 4 + 260);
    this.pool = flat('pool', THREE.AdditiveBlending, 'float z = (.5 - p.y*.5)*17., a = 0.; for(int k = -1; k < 2; k += 2){ float u = (p.x*5. - float(k))*.7/z; a += .72*exp(-u*u*30.) + .28*exp(-u*u*4.); } a *= smoothstep(.3, 6., z)*smoothstep(17., 6., z)*smoothstep(1., .75, abs(p.x)); gl_FragColor = vec4(vec3(1.,.93,.82)*a*night*.035, 1. + a*night*3.);', max * 3); Object.assign(this.pool.material, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); // mostly brightens what is there, so the road keeps its grain and its paint
    this.R = new THREE.Matrix4(); this.e = new THREE.Euler(0, 0, 0, 'YXZ');
  }
  begin() { this.fleet.begin(); this.blob.count = this.pool.count = 0; }
  shadow(x, y, z, yaw, w, l, pitch = 0) { const b = this.blob; if (b.count >= b.instanceMatrix.count) return; this.R.makeRotationFromEuler(this.e.set(pitch, yaw, 0)).scale(new THREE.Vector3(w, 1, l)).setPosition(x, y + .03, z); b.setMatrixAt(b.count++, this.R); }
  // v: { type, x, y, z, yaw, pitch, roll, r, g, b, brake, left, right, head, steer, spin, seed }
  // off screen only its shadow and the light of its lamps can show, and the simplest shape will do for those
  put(v, dist, seen = true) { const t = MODELS[v.type]; this.fleet.put(v, seen ? dist : 1e3); if (dist < 140) this.shadow(v.x, v.y, v.z, v.yaw, t.W * 1.22, t.L * 1.1, v.pitch || 0); this.beam(v, t, dist); }
  beam(v, t, dist) {
    if (v.head && dist < 160 && this.pool.count < this.pool.instanceMatrix.count) { const c = Math.cos(v.yaw), s = Math.sin(v.yaw), d = t.L / 2 + 8.4, y = v.y - Math.sin(v.pitch || 0) * d; this.R.makeRotationFromEuler(this.e.set(v.pitch || 0, v.yaw + Math.PI, 0)).scale(new THREE.Vector3(10 * t.W * .38, 1, 17)).setPosition(v.x + s * d, y + .05, v.z + c * d); this.pool.setMatrixAt(this.pool.count++, this.R); }
  }
  end(night) { this.fleet.end(); this.pool.material.uniforms.night.value = night; for (const m of [this.blob, this.pool]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; } }
}
export const PAINTS = [[.82, .82, .80, 9], [.42, .43, .44, 5], [.20, .21, .22, 5], [.012, .012, .014, 5], [.03, .07, .20, 3], [.34, .012, .012, 2.4], [.10, .16, .24, 2], [.46, .42, .34, 1], [.04, .11, .07, 1], [.55, .16, .02, .6]];
export const paint = (r) => { let s = r * PAINTS.reduce((a, p) => a + p[3], 0); for (const p of PAINTS) if ((s -= p[3]) <= 0) return p; return PAINTS[0]; };
