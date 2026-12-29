import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { dirty, mask, DENTS } from './grime.js';
import { coarse } from './cull.js';
import { crushed, plan } from './crash.js';
import { dimmed } from './cabin.js';
import { headlamps } from './lamps.js';
// Your car (js/cars.js says which): the parts in the file, batched into one mesh per material and moving piece.
function batch(root, frame, wheel, k) {
  const by = new Map(), inv = frame.matrixWorld.clone().invert(), out = new THREE.Group(), v = new THREE.Vector3(), nm = new THREE.Matrix3(), M = new THREE.Matrix4();
  root.traverse((m) => { if (!m.isMesh || m.userData.done) return; m.userData.done = true; const g = m.geometry, k = m.material.uuid; let b = by.get(k); if (!b) by.set(k, b = { mat: m.material, p: [], n: [], u: [], i: [] }); M.multiplyMatrices(inv, m.matrixWorld); nm.getNormalMatrix(M); const o = b.p.length / 3, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, flip = M.determinant() < 0; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M); b.p.push(v.x, v.y, v.z); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); b.n.push(v.x, v.y, v.z); b.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); } for (let i = 0; i < g.index.count; i += 3) { const [a, c, d] = [0, 1, 2].map((q) => o + g.index.getX(i + q)); flip ? b.i.push(a, d, c) : b.i.push(a, c, d); } });
  for (const b of by.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Int16Array.from(b.n, (x) => x * 32767), 3, true)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setAttribute('aGrime', new THREE.BufferAttribute(Uint8Array.from({ length: b.p.length / 3 }, (_, i) => mask(b.p[i * 3], b.p[i * 3 + 1], b.p[i * 3 + 2], wheel, k.arches, k.tail) * 255), 1, true)); g.setIndex(b.i); if (!wheel) g.setAttribute('aBody', new THREE.BufferAttribute(new Uint8Array(b.p.length / 3).fill(1), 1)); const m = new THREE.Mesh(g, b.mat); m.castShadow = /Paint|Black|Panel|Tire|Roof|^Interior/.test(b.mat.name); m.receiveShadow = true; m.renderOrder = b.mat.transparent ? 3 : 0; m.frustumCulled = false; coarse(m, { shadow: m.castShadow && .05, far: /^Interior|Floormat|Dashboard/.test(b.mat.name) ? .022 : .009 }); out.add(m); }
  return out;
}
export const COLOURS = { Carmine: 0x8a0a12, 'Harbour blue': 0x0b2c5c, Eucalypt: 0x1d3a2c, Sandstone: 0xa8854f, Pearl: 0xc9c8c2, Black: 0x0a0a0b };
export async function loadCar(bytes, k) {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, ''), src = gltf.scene; src.updateMatrixWorld(true); const car = new THREE.Group(), body = new THREE.Group(), base = new THREE.Object3D(); body.position.z = k.dz; car.add(body); const O = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion();
  const pull = (name, straight) => { const n = src.getObjectByName(name), f = new THREE.Object3D(); n.matrixWorld.decompose(O, Q, S); f.position.copy(O); if (!straight) f.quaternion.copy(Q); if (name.includes('FrontL') || name.includes('FrontR')) { const e = new THREE.Euler().setFromQuaternion(Q, 'YXZ'); f.rotation.set(0, Math.abs(e.y) > 1.6 ? e.y - Math.sign(e.y) * Math.PI : e.y, 0); } f.updateMatrixWorld(true); const wheel = name.startsWith('Wheel'), out = new THREE.Group(); out.position.copy(O); if (wheel) { const pad = src.getObjectByName(name + 'BrakePad'); if (pad) out.add(batch(pad, f, 1, k)); } out.add(batch(n, f, wheel, k)); return out; };     // the caliper steers with its wheel but does not spin
  const wheels = ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'].map((n) => { const w = pull(n, true); w.userData.y = w.position.y; car.add(w); w.position.z += k.dz; return w; }), column = src.getObjectByName('InteriorSteeringCylinder'), tilt = new THREE.Quaternion(), rim = column && pull(column.name); if (rim) { column.getWorldQuaternion(tilt); body.add(rim); } const shell = batch(src, base, 0, k); body.add(shell); k.plan = plan(shell.children.map((m) => m.geometry), k.dz);
  const M = {}; src.traverse((m) => { if (m.material) M[m.material.name] = m.material; }); for (const m of Object.values(M)) if (m.name.startsWith('Paint')) { m.clearcoat = 1; m.clearcoatRoughness = .04; }
  for (const n in M) if (M[n].emissive && !/light|Dashboard/.test(n)) M[n].emissive.setScalar(0);   // the file marks rims and mirrors as glowing
  for (const n in M) { M[n].shadowSide = THREE.DoubleSide; if (/^Interior/.test(n)) M[n].envMapIntensity = .4; }     // thin shells must stop the sun from both sides; a roof hides most of the sky
  // models without trim on doors and pillars: the bodywork seen from behind is dark trim, or the street would show through it
  if (k.lined) { const back = M['Interior lining'] = new THREE.MeshStandardMaterial({ name: 'Interior lining', color: 0x17181a, roughness: .95, side: THREE.BackSide, envMapIntensity: .4 }); for (const m of shell.children.filter((m) => m.material.name.startsWith('Paint'))) { const q = new THREE.Mesh(m.geometry, back); q.frustumCulled = false; shell.add(q); } }
  if (k.cabin) dimmed(car, M);
  if (M.Mirror) { M.Mirror.color.setScalar(.5); M.Mirror.roughness = .12; }
  for (const [n, c] of [['Headlight', 0xfff1d8], ['Brakelight', 0xff1408]]) if (M[n]) { M[n].emissive = new THREE.Color(c); M[n].emissiveIntensity = 0; }
  // clear lamps: glass that only reflects, bright reflectors behind it
  if (M['Lamp glass']) { M['Lamp glass'].opacity = .1; M['Lamp glass'].envMapIntensity = 2.5; } if (M.Headlight) { M.Headlight.color.setScalar(.72); M.Headlight.roughness = .12; M.Headlight.metalness = .6; }
  for (const n in M) if (!/Interior|Floormat|Dashboard|Hardware/.test(n)) dirty(M[n]);
  // number plates
  const cv = document.createElement('canvas'); cv.width = 372; cv.height = 134; const g = cv.getContext('2d'); g.fillStyle = '#e9e6d8'; g.fillRect(0, 0, 372, 134); g.fillStyle = '#10151a'; g.textAlign = 'center'; g.font = '700 92px Overpass, Arial Narrow, sans-serif'; g.fillText('SYD·026', 186, 92, 340); g.font = '600 22px Overpass, sans-serif'; g.fillText('NEW SOUTH WALES', 186, 122); const pt = new THREE.CanvasTexture(cv); pt.colorSpace = THREE.SRGBColorSpace; const pm = new THREE.MeshStandardMaterial({ map: pt, roughness: .5 });
  for (const s of [1, -1]) { let [y, z = 0] = (k.plates || [[.42], [.62]])[s > 0 ? 0 : 1]; if (!z) for (const m of shell.children) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < .22 && Math.abs(p.getY(i) - y) < .08 && p.getZ(i) * s > z * s) z = p.getZ(i); } const q = new THREE.Mesh(new THREE.PlaneGeometry(.372, .134), pm); q.position.set(0, y, z + s * .012); if (s < 0) q.rotation.y = Math.PI; body.add(q); }
  // where the lamps are: the middle of the glowing parts at the front, right side, in the body's own space
  const clear = headlamps(k.id, shell, M), lamp = clear?.at || [.7, .68, k.nose - .2]; if (!clear) for (const m of shell.children) if (m.material.name === 'Headlight') { const p = m.geometry.attributes.position, s = [0, 0, 0]; let n = 0; for (let i = 0; i < p.count; i++) if (p.getZ(i) > k.nose - 1) { s[0] += Math.abs(p.getX(i)); s[1] += p.getY(i); s[2] += p.getZ(i); n++; } if (n) s.forEach((v, i) => { lamp[i] = v / n; }); }
  const plates = body.children.filter((m) => m.material === pm).map((m) => [m, m.position.clone()]), push = (x, y, z) => DENTS.value.reduce((a, d) => crushed(x, y, z, d).map((v, i) => v + a[i]), [0, 0, 0]);
  const E = new THREE.Euler(0, 0, 0, 'YXZ'), all = []; car.traverse((m) => { if (m.userData.thin) all.push(m); });
  return { car, body, wheels, lamp, mats: M, dispose() { car.removeFromParent(); car.traverse((m) => { if (!m.isMesh) return; m.geometry.dispose(); for (const t of Object.values(m.material)) if (t?.isTexture) t.dispose(); m.material.dispose(); }); }, paint: (hex) => { for (const n in M) if (n.startsWith('Paint')) { M[n].color.setHex(hex); if (M[n].map) { M[n].map = null; M[n].needsUpdate = true; } } },
    tint: () => (M.Paint || Object.values(M).find((m) => m.name.startsWith('Paint')))?.color.toArray(),
    // the dents crash.js keeps, moved to where the body hangs; returns how much of the headlights is left
    dented(list) { let any = false; list.forEach((d, i) => { const e = DENTS.value[i]; if (e.x !== d.x || e.y !== d.y - k.dz || e.z !== d.z || e.w !== d.w) { e.set(d.x, d.y - k.dz, d.z, d.w); any = true; } }); if (any) { for (const [m, p] of plates) m.position.fromArray(push(p.x, p.y, p.z)).add(p); this.left = [1, -1].filter((s) => Math.hypot(...push(lamp[0] * s, lamp[1], lamp[2])) < .12).length / 2; } return this.left; }, left: 1,
    thin(on) { if (on !== all.on) { all.on = on; for (const m of all) m.userData.thin(on); } },
    pose(p, lights) {
      car.position.set(p.x, p.y, p.z); car.quaternion.setFromEuler(E.set(p.py, p.yaw, p.ry)); body.rotation.set(p.pitch, 0, p.roll); body.position.y = p.heave;
      wheels.forEach((w, i) => { const front = i < 2; if (front) w.rotation.y = p.steer; w.children[w.children.length - 1].rotation.x = (front ? p.spin : p.spinR) % 6.2832; w.position.y = w.userData.y + p.dent[i] + p.drop[i]; });
      if (rim) { rim.quaternion.copy(tilt); k.id === 'concept' ? rim.rotateY(p.steer * 5 - .262) : rim.rotateZ(-p.steer * 5); }     // the concept's column points at the driver, and its file has the wheel 15° off centre
      const rest = clear ? clear.lit(lights) : 1; if (M.Headlight) M.Headlight.emissiveIntensity = lights ? 14 * rest : 0; if (M.Brakelight) M.Brakelight.emissiveIntensity = p.brake > .05 && !p.rev ? 9 : lights ? 1.6 : 0;
    } };
}
