// A plain car for tests, made like the real ones: a body with a sloping bonnet and boot, a cabin with a raked windscreen. skin(x, z): how high it is there
import * as THREE from 'three'; import { plan, tops } from '../js/crash.js';
const W = .92, NOSE = 2.3, TAIL = -2.35, ROW = [[TAIL, .9], [-1.7, 1.0], [-1.1, 1.42], [.2, 1.44], [1.05, .98], [NOSE, .72]];      // [z, height along the middle]
const roof = (z) => { for (let i = 1; i < ROW.length; i++) if (z <= ROW[i][0]) { const [a, p] = ROW[i - 1], [b, q] = ROW[i]; return p + (q - p) * (z - a) / (b - a); } return 0; }, waist = (z) => Math.min(roof(z), .9);
export const skin = (x, z) => { if (Math.abs(x) > W || z < TAIL || z > NOSE) return -9; const t = Math.abs(x) / W; return t < .7 ? roof(z) : roof(z) + (waist(z) - roof(z)) * (t - .7) / .3; };
const X = [-1, -.9, -.7, 0, .7, .9, 1].map((v) => v * W), Z = Array.from({ length: 94 }, (_, i) => TAIL + (NOSE - TAIL) * i / 93), p = [], ix = [], n = X.length + 2;
for (const z of Z) { p.push(-W, .3, z); for (const x of X) p.push(x, skin(x, z), z); p.push(W, .3, z); } for (let i = 0; i + 1 < Z.length; i++) for (let k = 0; k + 1 < n; k++) { const a = i * n + k; ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); export const outline = plan([g]), top = tops([g], outline);
// as main.js hands a car to the physics
export const as = (me, o = {}) => ({ of: me, top, p: [me.x, me.y, me.z], q: new THREE.Quaternion().setFromEuler(new THREE.Euler(me.py || 0, me.yaw || 0, me.ry || 0, 'YXZ')).toArray(), nose: NOSE, tail: TAIL, half: W, ...o });
