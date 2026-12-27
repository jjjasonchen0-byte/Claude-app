import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { material } from './gpu.js';
// Traffic made from real cars (tools/traffic.mjs): every triangle carries a code for what it is made of, so all of them share one material and no textures.
// Three levels of detail; up close the glass is clear, with a cabin and a driver behind it, and the wheels are the car's own.
// code: colour, roughness, metal. The order is that of CODE in tools/traffic.mjs, then what only the drivers wear
const TAB = [[[.020, .020, .021], .62, 0], [[1, 1, 1], .2, 0], [[.72, .72, .73], .14, 1], [[.70, .72, .74], .1, .4], [[.30, .008, .008], .12, 0], [[.52, .53, .55], .26, 1], [[.030, .030, .033], .3, .4], [[.021, .021, .022], .9, 0], [[.010, .013, .015], .03, 0], [[.060, .057, .054], .78, 0], [[.008, .008, .009], .08, 0], [[.03, .03, .035], .03, 0], [[.12, .004, .004], .1, 0], [[.42, .42, .43], .4, 1], [[.6, .6, .6], .15, .2], [[.5, .5, .5], .05, 1], [[.03, .16, .40], .3, 0], [[.70, .70, .68], .22, 0], [[.8, .25, .02], .2, 0], [[.10, .10, .11], .06, .3], [[.42, .25, .17], .6, 0], [[.03, .02, .015], .8, 0]];
const PAINT = 1, SKIN = 20, HAIR = 21, PLATES = 24, NEAR = 24, MID = 62;

function solid(clear) {
  const n = TAB.length, col = TAB.map(([c, r]) => new THREE.Vector4(...c, r)), met = Float32Array.from(TAB, (t) => t[2]);
  return material('fleet' + (clear ? 'clear' : ''), { roughness: 1, metalness: 1, ...clear && { transparent: true, depthWrite: false } }, { uniforms: { cTab: { value: col }, cMet: { value: met } }, vpars: 'attribute vec4 aLamp, _tag; varying vec4 vLamp; varying vec3 vO; varying float vA; flat varying int vC;', vertex: { project_vertex: 'vLamp = aLamp; vO = position; vC = int(_tag.x + .5); vA = _tag.y/255.;' },
    fragment: { clipping_planes_pars_fragment: `uniform vec4 cTab[${n}]; uniform float cMet[${n}]; varying vec4 vLamp; varying vec3 vO; varying float vA; flat varying int vC; float bulb(vec3 p){ return smoothstep(.40, .32, length(fract(vec2(abs(p.x), p.y)/.105) - .5)); }`,      // bulb: the round reflectors behind the glass of a lamp that came as one flat piece
      color_fragment: `vec4 tab = cTab[vC]; float met = cMet[vC], mud = smoothstep(.8, .15, vO.y)*texture2D(cNoise, vO.zy*.35 + vLamp.a).r*(vC == ${PAINT} || vC == 0 || vC == 5 || vC == 7 ? 1. : 0.); diffuseColor = vec4(tab.rgb, 1.); if(vC == ${PAINT}){ diffuseColor.rgb = vColor.rgb; met = .4*(1. - smoothstep(.45, .7, max(vColor.r, max(vColor.g, vColor.b))))*step(.02, vColor.g + vColor.b); } if(vC == 19) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.85,.87,.9), bulb(vO)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.085,.072,.055), mud*.4);${clear ? 'diffuseColor.a = vC == 8 ? .55 : .10;' : ''}`,
      roughnessmap_fragment: 'roughnessFactor = mix(tab.a, .85, mud*.45);', metalnessmap_fragment: 'metalnessFactor = met*(1. - mud*.6);',
      normal_fragment_maps: `gAO = mix(.25, 1., vA);${clear ? 'diffuseColor.a = mix(diffuseColor.a, .92, pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.));' : ''}`,
      emissivemap_fragment: 'float out1 = smoothstep(.55, .7, abs(vO.x)), turn = vO.x > 0. ? vLamp.y : vLamp.z, on = step(1., vLamp.w); vec3 em = vec3(0.); if(vC == 3) em = mix(vec3(1.,.95,.86)*(on > 0. ? 8. : .55), vec3(1.,.38,.02)*6., turn*out1); else if(vC == 19) em = mix(vec3(1.,.95,.86)*(on > 0. ? .4 + 8.*bulb(vO) : .04), vec3(1.,.38,.02)*6., turn*out1); else if(vC == 4) em = mix(vec3(1.,.03,.015)*(on*.9 + .02) + vec3(1.,.035,.02)*vLamp.x*5., vec3(1.,.38,.02)*6., turn*out1); else if(vC == 12) em = vec3(1.,.02,.01)*(on*.12 + vLamp.x*.5); else if(vC == 18) em = vec3(1.,.38,.02)*6.*turn; totalEmissiveRadiance += em*(1. + cNight*.6);' } });
}
// someone at the wheel: head, hair, shoulders and arms, made of a few round shapes
function driver() {
  const pos = [], nor = [], tag = [], ix = [], ball = (x, y, z, a, b, c, code, from = 0, tilt = 0) => { const o = pos.length / 3, U = 10, V = 7, s = Math.sin(tilt), k = Math.cos(tilt); for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) { const t = from + (Math.PI - from) * j / V, f = i / U * 6.2832, n = [Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f)], q = [n[0] * a, n[1] * b, n[2] * c]; pos.push(x + q[0], y + q[1] * k - q[2] * s, z + q[1] * s + q[2] * k); const m = [n[0] / a, n[1] / b, n[2] / c], l = Math.hypot(...m); nor.push(m[0] / l, (m[1] * k - m[2] * s) / l, (m[1] * s + m[2] * k) / l); tag.push(code, 170, 0, 0); } for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const p = o + j * (U + 1) + i; ix.push(p, p + 1, p + U + 1, p + 1, p + U + 2, p + U + 1); } };
  ball(0, .52, .02, .077, .105, .095, SKIN); ball(0, .555, -.005, .085, .10, .105, HAIR); ball(0, .40, 0, .05, .07, .055, SKIN); ball(0, .13, -.02, .19, .27, .125, PAINT); ball(0, .31, -.01, .215, .07, .085, PAINT);
  for (const s of [-1, 1]) { ball(s * .22, .18, .07, .05, .155, .055, PAINT, 0, -.75); ball(s * .19, .10, .27, .038, .15, .04, SKIN, 0, -1.75); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('_tag', new THREE.BufferAttribute(Uint8Array.from(tag), 4)); g.setIndex(ix); return g;
}
function plateSheet() {
  const c = document.createElement('canvas'); c.width = 1536; c.height = 552; const g = c.getContext('2d'), A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let n = 71; const rnd = (m) => (n = (n * 1103515245 + 12345) % 2147483648) % m, L = (k) => Array.from({ length: k }, () => A[rnd(23)]).join(''), D = () => String(rnd(90) + 10); g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < PLATES; i++) { const x = i % 6 * 256, y = (i / 6 | 0) * 138, white = i % 3; g.fillStyle = white ? '#e9e8e2' : '#e8b21c'; g.fillRect(x, y, 256, 92 + 46); g.strokeStyle = g.fillStyle = '#121212'; g.lineWidth = 4; g.strokeRect(x + 5, y + 5, 246, 128); g.font = 'bold 74px "Arial Narrow", Arial, sans-serif'; g.fillText(i % 2 ? `${L(2)} ${D()} ${L(2)}` : `${L(3)} ${D()}${L(1)}`, x + 128, y + 58, 228); g.font = 'bold 20px Arial, sans-serif'; g.fillText('NEW SOUTH WALES', x + 128, y + 114); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
// the lit box on a taxi's roof, lettered front and back
function taxiSign() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#f3ead0'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#141414'; x.font = 'bold 54px "Arial Narrow", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('TAXI', 128, 35);
  const t = new THREE.CanvasTexture(c), g = new THREE.BoxGeometry(.6, .15, .16), uv = g.attributes.uv; t.colorSpace = THREE.SRGBColorSpace; for (let i = 0; i < 16; i++) uv.setXY(i, .03, .5); return [g, material('taxi', { map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: .7, roughness: .4 })];
}

export class Fleet extends THREE.Group {
  // files: { id: bytes }; max: cars at once
  static async load(files, models, max, near = 1) { const f = new Fleet(models, max, near), loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); await Promise.all(Object.entries(files).map(async ([id, bytes]) => f.addKind(id, await loader.parseAsync(await bytes, '')))); return f; }
  constructor(models, max, near) {
    super(); this.models = models; this.max = max; this.near = NEAR * near; this.kinds = {}; this.body = solid(false); this.glass = solid(true); this.all = [];
    this.driver = this.mesh(driver(), this.body, 40); this.driver.castShadow = false;
    const pg = new THREE.PlaneGeometry(.372, .134); this.no = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 1); pg.setAttribute('aNo', this.no);
    this.plate = new THREE.InstancedMesh(pg, material('plates', { map: plateSheet(), roughness: .45 }, { vpars: 'attribute float aNo;', vertex: { uv_vertex: 'vMapUv = (vMapUv + vec2(mod(aNo, 6.), 3. - floor(aNo/6.)))/vec2(6., 4.);' } }), max * 2); this.plate.frustumCulled = false; this.plate.receiveShadow = true; this.add(this.plate);
    this.sign = new THREE.InstancedMesh(...taxiSign(), 40); this.sign.frustumCulled = false; this.sign.castShadow = true; this.add(this.sign);
    this.M = new THREE.Matrix4(); this.W = new THREE.Matrix4(); this.R = new THREE.Matrix4(); this.S = new THREE.Vector3(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.begin();
  }
  mesh(g, mat, n, twin) {
    const m = new THREE.InstancedMesh(g, mat, n); g.setAttribute('aLamp', twin ? twin.geometry.attributes.aLamp : new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); if (twin) { m.instanceMatrix = twin.instanceMatrix; m.instanceColor = twin.instanceColor; } else m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; this.add(m); this.all.push(m); return m;
  }
  addKind(id, gltf) {
    const G = {}; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse((o) => { if (!o.isMesh) return; const a = o.geometry.attributes, p = new Float32Array(a.position.count * 3), v = new THREE.Vector3(), g = new THREE.BufferGeometry(); for (let i = 0; i < a.position.count; i++) v.fromBufferAttribute(a.position, i).applyMatrix4(o.matrixWorld).toArray(p, i * 3); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', a.normal); g.setAttribute('_tag', a._tag); g.setIndex(o.geometry.index); G[o.name] = g; });
    const few = Math.min(this.max, 14), k = this.kinds[id] = { near: this.mesh(G.near, this.body, few), mid: this.mesh(G.mid, this.body, few * 2), far: this.mesh(G.far, this.body, this.max), wheel: this.mesh(G.wheel, this.body, few * 4), wheelFar: this.mesh(G.wheelFar, this.body, few * 8) }; if (G.clear) { k.clear = this.mesh(G.clear, this.glass, few, k.near); k.clear.castShadow = false; k.clear.renderOrder = 1; }
  }
  begin() { for (const m of this.all) m.count = 0; this.plate.count = this.sign.count = 0; }
  one(m, M, v, lamp = true) { const i = m.count++; m.setMatrixAt(i, M); if (lamp) { m.instanceColor.setXYZ(i, v.r, v.g, v.b); } m.geometry.attributes.aLamp.setXYZW(i, v.brake ? 1 : 0, v.left ? 1 : 0, v.right ? 1 : 0, (v.head ? 1 : 0) + (v.seed || 0) * .4); }
  put(v, dist) {
    const t = this.models[v.type], k = this.kinds[t.like || v.type], room = (m) => m.count < m.instanceMatrix.count, lod = dist < this.near && room(k.near) ? 'near' : dist < MID && room(k.mid) ? 'mid' : 'far'; if (!room(k[lod])) return; const M = this.M.makeRotationFromEuler(this.e.set(v.pitch || 0, v.yaw, v.roll || 0)).setPosition(v.x, v.y, v.z), put = (m, x, y, z, turn = 0, tilt = 0) => m.multiplyMatrices(M, this.W.makeRotationFromEuler(this.e.set(tilt, turn, 0)).setPosition(x, y, z));
    this.one(k[lod], M, v); if (lod === 'near' && k.clear) k.clear.count = k.near.count; const q = this.kinds[t.rim || t.like || v.type], w = lod === 'near' ? q.wheel : q.wheelFar, size = t.rim ? t.r / this.models[t.rim].r : 1;
    for (const s of [1, -1]) t.axles.forEach((z, i) => { if (!room(w)) return; put(this.R, s * t.wx, t.r, z, (i ? 0 : v.steer || 0) + (s < 0 ? Math.PI : 0)); this.R.multiply(this.W.makeRotationX((v.spin || 0) * s)).scale(this.S.setScalar(size)); this.one(w, this.R, v); });
    if (t.taxi && room(this.sign)) this.sign.setMatrixAt(this.sign.count++, put(this.R, 0, t.H + .05, -.15));
    if (dist < 45) t.plates.forEach(([y, z, lean = 0], back) => { if (!room(this.plate)) return; this.no.setX(this.plate.count, Math.floor((v.seed || 0) * 997 % 1 * PLATES)); this.plate.setMatrixAt(this.plate.count++, put(this.R, 0, y, z + (back ? -.012 : .012), back ? Math.PI : 0, lean)); });
    if (lod === 'near' && !v.parked && t.seat && room(this.driver)) { const d = this.driver, i = d.count, a = (v.seed || 0) * 91.7 % 1, b = (v.seed || 0) * 37.3 % 1; this.one(d, put(this.R, ...t.seat), v); d.instanceColor.setXYZ(i, .03 + a * .5, .03 + b * .45, .04 + (a * 7 % 1) * .5); }
  }
  end() { for (const m of this.all) { m.visible = m.count > 0; if (m.count) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = m.geometry.attributes.aLamp.needsUpdate = true; } for (const m of [this.plate, this.sign]) m.visible = m.count > 0; this.sign.instanceMatrix.needsUpdate = this.plate.instanceMatrix.needsUpdate = this.no.needsUpdate = true; }
}
