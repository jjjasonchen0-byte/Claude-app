import * as THREE from 'three';
// Occlusion culling. In a street of towers nearly everything is behind a wall, so ask the roof-height map instead of the
// GPU: walk 512 rays out from the camera and remember how high the skyline climbs by each distance. Anything whose top
// stays under that line cannot be seen.
const N = 512, RINGS = [6, 14, 24, 36, 50, 68, 90, 115, 145, 180, 220, 270, 330, 400, 490, 600, 740, 900, 1100, 1400, 1800, 2400], K = RINGS.length;

export class Horizon {
  constructor(C) { this.C = C; this.s = new Float32Array(N * K).fill(-9); this.next = 0; this.eye = new THREE.Vector3(1e9, 0, 0); this.hidden = 0; }
  update(eye) {
    const jump = eye.distanceToSquared(this.eye) > 25; this.eye.copy(eye);
    const { C, s } = this, { top, w, h, x, z } = C.region?.sky || { top: C.A.top, w: C.map[0], h: C.map[1], x: C.play[0], z: C.play[1] }, cell = 2, ox = (eye.x - x) / cell, oz = (eye.z - z) / cell, n = jump ? N : N / 8;
    for (let k = 0; k < n; k++, this.next = (this.next + 1) % N) {
      const a = this.next / N * 2 * Math.PI, dx = Math.cos(a) / cell, dz = Math.sin(a) / cell; let m = -9, d = 4;
      for (let r = 0; r < K; r++) {
        for (const e = RINGS[r]; d < e; d += d < 90 ? 2 : d < 400 ? 4 : 9) { const i = ox + dx * d | 0, j = oz + dz * d | 0; if (i < 0 || j < 0 || i >= w || j >= h) { d = 1e9; break; } const t = (top[j * w + i] * .1 - eye.y) / d; if (t > m) m = t; }
        s[this.next * K + r] = m;
      }
    }
  }
  // could any part of a cylinder (centre x, z, radius r, top y) be in view?
  sees(x, z, r, y) {
    const e = this.eye, dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz), near = d - r; if (near < 60) return true;
    let k = 0; while (k < K - 1 && RINGS[k + 1] <= near) k++;
    const t = (y - e.y) / (y > e.y ? near : d + r), a = Math.atan2(dz, dx) / (2 * Math.PI) * N, w = Math.asin(Math.min(1, r / d)) / (2 * Math.PI) * N + 1;
    for (let i = Math.floor(a - w); i <= a + w; i++) if (this.s[((i % N + N) % N) * K + k] < t) return true;
    return false;
  }
}

// Coarser copies of a mesh, made when it loads: its corners are gathered in cells of a given size and what is left of its triangles goes behind the full ones, in the same index.
//   shadow: cell for the shadow map, whose texels are 4 to 7 cm wide, so finer shapes than that are wasted on it
//   far: cell for a view from outside, where triangles smaller than a pixel cost a card up to four times their share. Corners that face different ways stay apart, so edges stay sharp
// mesh.userData.thin(true) switches to the far copy
export function coarse(mesh, { shadow = 0, far = 0 }) {
  const g = mesh.geometry, { position: P, normal: N } = g.attributes; if (!g.userData.parts) {
    const I = g.index.array, n = g.index.count, r = (v, cell) => Math.round(v / cell) + 2048, cut = (cell, edges) => {
      const at = new Map(), to = new Uint32Array(P.count), out = []; for (let i = 0; i < P.count; i++) { let k = (r(P.getX(i), cell) * 4096 + r(P.getY(i), cell)) * 4096 + r(P.getZ(i), cell); if (edges) k = k * 125 + (Math.round(N.getX(i) * 2) + 2) * 25 + (Math.round(N.getY(i) * 2) + 2) * 5 + Math.round(N.getZ(i) * 2) + 2; const o = at.get(k); if (o === undefined) at.set(k, to[i] = i); else to[i] = o; }
      for (let i = 0; i < n; i += 3) { const a = to[I[i]], b = to[I[i + 1]], c = to[I[i + 2]]; if (a !== b && b !== c && a !== c) out.push(a, b, c); } return out;
    }, low = shadow ? cut(shadow) : [], mid = far ? cut(far, true) : [], all = new I.constructor(n + mid.length + low.length); all.set(I); all.set(mid, n); all.set(low, n + mid.length); g.setIndex(new THREE.BufferAttribute(all, 1)); g.userData.parts = [[0, n], far ? [n, mid.length] : [0, n], [n + mid.length, low.length]];
  }
  const [full, less, dark] = g.userData.parts; let now = full; mesh.userData.thin = (on) => { now = on ? less : full; g.setDrawRange(...now); }; mesh.userData.thin(false); if (shadow) { mesh.onBeforeShadow = () => g.setDrawRange(...dark); mesh.onAfterShadow = () => g.setDrawRange(...now); }
}

const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), ball = new THREE.Sphere();
let back = null;                                       // what the mirrors see counts as seen, once alsoSee() says so (cabin.js)
export const alsoSee = (f) => { back = f; };
export function setFrustum(cam, pad = 1) { back = null; const p = cam.projectionMatrix.clone(); p.elements[0] /= pad; p.elements[5] /= pad; frustum.setFromProjectionMatrix(pm.multiplyMatrices(p, cam.matrixWorldInverse)); }
export const inFrustum = (x, y, z, r) => { ball.center.set(x, y, z); ball.radius = r; return frustum.intersectsSphere(ball) || !!back?.intersectsSphere(ball); };

// Hides whole tiles that are off screen (three does that) or behind towers (it does not).
export function cullTiles(group, H) {
  let hid = 0; for (const m of group.children) { const s = m.userData.cyl; if (!s) { if (m.isGroup) hid += cullTiles(m, H); continue; } const { max, lod, main } = m.userData, d = Math.hypot(s[0] - H.eye.x, s[1] - H.eye.z) - s[2]; m.visible = m.userData.shown !== false && !(d > max) && H.sees(s[0], s[1], s[2], s[3]); if (!m.visible) { hid++; continue; }
    if (lod) m.geometry = lod[d > lod[2] ? 1 : 0]; if (main) m.geometry.setDrawRange(0, d > 420 ? main : Infinity); } return hid;
}
export function tagTiles(group) { const b = new THREE.Box3(); for (const m of group.children) if (m.isMesh && !m.isInstancedMesh) { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); if (m.geometry.boundingSphere.radius * m.scale.x > 1500) continue; m.updateMatrixWorld(); if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); b.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld); m.userData.cyl = [(b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2, Math.hypot(b.max.x - b.min.x, b.max.z - b.min.z) / 2, b.max.y]; } }

// Many copies of a few things: draw-call batching (one instanced draw per level of detail), culled per 48 m cell.
//   items: rows of [x, y, z, yaw, scale, extra], .tall stretches one upwards; one that has fallen over carries its whole matrix in .m, see loose.js   lods: [{ mesh: Mesh | Mesh[], to: metres }]
//   from: nothing nearer than this   tag: item.k goes into the unused corner of the matrix, for the shader
const gather = (items, cell) => { const m = new Map(); for (const it of items) { const k = Math.floor(it[0] / cell) + ',' + Math.floor(it[2] / cell); let c = m.get(k); if (!c) m.set(k, c = { x: (Math.floor(it[0] / cell) + .5) * cell, z: (Math.floor(it[2] / cell) + .5) * cell, y: -1e9, lo: 1e9, it: [] }); c.it.push(it); c.y = Math.max(c.y, it[1]); c.lo = Math.min(c.lo, it[1]); } return [...m.values()]; };
export class Scatter extends THREE.Group {
  constructor(items, lods, { cell = 48, height = 10, radius = 4, near = 45, colour = false, cap = 4096, room = 0, from = 0, tag = false } = {}) {
    super(); this.o = { cell, height, radius, near, from, tag }; this.tick = Math.random() * 6 | 0;
    this.cells = gather(items, cell); this.more = new Map(); const n = room || Math.min(cap, items.length);
    this.lods = lods.map(({ mesh, to }, i) => ({ to, n: 0, m: [mesh].flat().map((s) => { const m = new THREE.InstancedMesh(s.geometry, s.material, room && i < lods.length - 1 ? Math.ceil(n / 4) : n); m.count = 0; m.castShadow = s.castShadow; m.receiveShadow = s.receiveShadow; m.customDepthMaterial = s.customDepthMaterial; m.frustumCulled = false; m.userData = s.userData; if (colour) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); this.add(m); return m; }) }));
    for (const l of this.lods) for (const m of l.m.slice(1)) { m.instanceMatrix = l.m[0].instanceMatrix; if (colour) m.instanceColor = l.m[0].instanceColor; } this.colour = colour;
  }
  // more of them for a while, under a name to take them away by (region.js); room says how many fit
  sow(k, items) { this.more.set(k, gather(items, this.o.cell)); this.dirty = true; }
  mow(k) { this.more.delete(k); this.dirty = true; }
  update(eye, H, force) {
    if (!force && !this.dirty && this.tick++ % 5) return; this.dirty = false; const { cell, height, radius, near, from, tag } = this.o, L = this.lods, far = L[L.length - 1].to, R = cell * .71 + radius; for (const l of L) l.n = 0;
    for (const cells of [this.cells, ...this.more.values()]) for (const c of cells) {
      const d = Math.hypot(c.x - eye.x, c.z - eye.z); if (d - R > far) continue;
      if (d > near + R && (!inFrustum(c.x, (c.y + c.lo + height) / 2, c.z, R + height / 2) || !H.sees(c.x, c.z, R, c.y + height))) continue;
      for (const it of c.it) { const e = Math.hypot(it[0] - eye.x, it[2] - eye.z); let l = 0; if (e <= from) continue; while (l < L.length && e > L[l].to) l++; if (l === L.length) continue; const t = L[l], cap = t.m[0].instanceMatrix.count; if (t.n >= cap) continue;
        const a = t.m[0].instanceMatrix.array, o = t.n * 16, s = it[4], cs = Math.cos(it[3]) * s, sn = Math.sin(it[3]) * s; if (it.m) a.set(it.m, o); else { a[o] = cs; a[o + 1] = 0; a[o + 2] = -sn; a[o + 3] = 0; a[o + 4] = 0; a[o + 5] = s * (it.tall || 1); a[o + 6] = 0; a[o + 7] = 0; a[o + 8] = sn; a[o + 9] = 0; a[o + 10] = cs; a[o + 11] = 0; a[o + 12] = it[0]; a[o + 13] = it[1]; a[o + 14] = it[2]; a[o + 15] = 1; } if (tag) a[o + 3] = it.k; if (this.colour) { const c3 = t.m[0].instanceColor.array; c3[t.n * 3] = it[5]; c3[t.n * 3 + 1] = it[6]; c3[t.n * 3 + 2] = it[7]; } t.n++; }
    }
    for (const l of L) { const m0 = l.m[0]; m0.instanceMatrix.clearUpdateRanges(); m0.instanceMatrix.addUpdateRange(0, l.n * 16); m0.instanceMatrix.needsUpdate = true; if (this.colour) { m0.instanceColor.clearUpdateRanges(); m0.instanceColor.addUpdateRange(0, l.n * 3); m0.instanceColor.needsUpdate = true; } for (const m of l.m) { m.count = l.n; m.visible = l.n > 0; } }
  }
}
