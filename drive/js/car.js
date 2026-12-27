import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { dirty, mask } from './grime.js';
// Your car: 104 separate parts in the file, batched into one mesh per material and moving piece.
function batch(root, frame, wheel) {
  const by = new Map(), inv = frame.matrixWorld.clone().invert(), out = new THREE.Group(), v = new THREE.Vector3(), nm = new THREE.Matrix3(), M = new THREE.Matrix4();
  root.traverse((m) => { if (!m.isMesh || m.userData.done) return; m.userData.done = true; const g = m.geometry, k = m.material.uuid; let b = by.get(k); if (!b) by.set(k, b = { mat: m.material, p: [], n: [], u: [], i: [] }); M.multiplyMatrices(inv, m.matrixWorld); nm.getNormalMatrix(M); const o = b.p.length / 3, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, flip = M.determinant() < 0; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M); b.p.push(v.x, v.y, v.z); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); b.n.push(v.x, v.y, v.z); b.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); } for (let i = 0; i < g.index.count; i += 3) { const [a, c, d] = [0, 1, 2].map((q) => o + g.index.getX(i + q)); flip ? b.i.push(a, d, c) : b.i.push(a, c, d); } });
  for (const b of by.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Int16Array.from(b.n, (x) => x * 32767), 3, true)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setAttribute('aGrime', new THREE.BufferAttribute(Uint8Array.from({ length: b.p.length / 3 }, (_, i) => mask(b.p[i * 3], b.p[i * 3 + 1], b.p[i * 3 + 2], wheel) * 255), 1, true)); g.setIndex(b.i); const m = new THREE.Mesh(g, b.mat); m.castShadow = /Paint|Black|Panel|Tire/.test(b.mat.name); m.receiveShadow = true; m.renderOrder = b.mat.transparent ? 3 : 0; m.frustumCulled = false; out.add(m); }
  return out;
}
export const COLOURS = { Carmine: 0x8a0a12, 'Harbour blue': 0x0b2c5c, Eucalypt: 0x1d3a2c, Sandstone: 0xa8854f, Pearl: 0xc9c8c2, Black: 0x0a0a0b };
export async function loadCar(bytes) {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, ''), src = gltf.scene; src.updateMatrixWorld(true); const car = new THREE.Group(), body = new THREE.Group(), base = new THREE.Object3D(); body.position.z = -.066; car.add(body); const O = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion();
  const pull = (name, straight) => { const n = src.getObjectByName(name), f = new THREE.Object3D(); n.matrixWorld.decompose(O, Q, S); f.position.copy(O); if (!straight) f.quaternion.copy(Q); if (name.includes('FrontL') || name.includes('FrontR')) { const e = new THREE.Euler().setFromQuaternion(Q, 'YXZ'); f.rotation.set(0, Math.abs(e.y) > 1.6 ? e.y - Math.sign(e.y) * Math.PI : e.y, 0); } f.updateMatrixWorld(true); const b = batch(n, f, name.startsWith('Wheel')); b.position.copy(O); return b; };
  const wheels = ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'].map((n) => { const w = pull(n, true); w.userData.y = w.position.y; w.rotation.order = 'YXZ'; body.parent.add(w); w.position.z -= .066; return w; }), rim = pull('InteriorSteeringCylinder'), tilt = src.getObjectByName('InteriorSteeringCylinder').getWorldQuaternion(new THREE.Quaternion()); rim.quaternion.copy(tilt); body.add(rim); body.add(batch(src, base));
  const M = {}; src.traverse((m) => { if (m.material) M[m.material.name] = m.material; }); for (const m of Object.values(M)) if (m.name.startsWith('Paint')) { m.clearcoat = 1; m.clearcoatRoughness = .04; }
  for (const n in M) if (M[n].emissive && !/light|Dashboard/.test(n)) M[n].emissive.setScalar(0);   // the file marks rims and mirrors as glowing
  if (M.Mirror) { M.Mirror.color.setScalar(.5); M.Mirror.roughness = .12; }
  for (const [n, c] of [['Headlight', 0xfff1d8], ['Brakelight', 0xff1408]]) if (M[n]) { M[n].emissive = new THREE.Color(c); M[n].emissiveIntensity = 0; }
  for (const n in M) if (!/Interior|Floormat|Dashboard|Hardware/.test(n)) dirty(M[n]);
  // number plates
  const cv = document.createElement('canvas'); cv.width = 372; cv.height = 134; const g = cv.getContext('2d'); g.fillStyle = '#e9e6d8'; g.fillRect(0, 0, 372, 134); g.fillStyle = '#10151a'; g.textAlign = 'center'; g.font = '700 92px Overpass, Arial Narrow, sans-serif'; g.fillText('SYD·026', 186, 92, 340); g.font = '600 22px Overpass, sans-serif'; g.fillText('NEW SOUTH WALES', 186, 122); const pt = new THREE.CanvasTexture(cv); pt.colorSpace = THREE.SRGBColorSpace; const pm = new THREE.MeshStandardMaterial({ map: pt, roughness: .5 });
  for (const s of [1, -1]) { let z = 0; const y = s > 0 ? .42 : .62; for (const m of body.children[body.children.length - 1].children) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < .22 && Math.abs(p.getY(i) - y) < .08 && p.getZ(i) * s > z * s) z = p.getZ(i); } const q = new THREE.Mesh(new THREE.PlaneGeometry(.372, .134), pm); q.position.set(0, y, z + s * .012); if (s < 0) q.rotation.y = Math.PI; body.add(q); }
  const E = new THREE.Euler(0, 0, 0, 'YXZ');
  return { car, body, wheels, mats: M, paint: (hex) => { for (const n in M) if (n.startsWith('Paint')) { M[n].color.setHex(hex); if (M[n].map) { M[n].map = null; M[n].needsUpdate = true; } } },
    pose(p, lights) {
      car.position.set(p.x, p.y, p.z); car.quaternion.setFromEuler(E.set(p.py, p.yaw, p.ry)); body.rotation.set(p.pitch, 0, p.roll);
      wheels.forEach((w, i) => { const front = i < 2; w.rotation.set((front ? p.spin : p.spinR) % 6.2832, front ? p.steer : 0, 0); w.position.y = w.userData.y + THREE.MathUtils.clamp(-p.roll * w.position.x + p.pitch * w.position.z * .5, -.05, .05); });
      rim.quaternion.copy(tilt).multiply(Q.setFromAxisAngle(S.set(0, 0, 1), 0)); rim.rotateZ(-p.steer * 5); if (M.Headlight) M.Headlight.emissiveIntensity = lights ? 14 : 1.2; if (M.Brakelight) M.Brakelight.emissiveIntensity = p.brake > .05 && !p.rev ? 9 : lights ? 1.6 : 0;
    } };
}
