import * as THREE from 'three';
import { Mesh } from './landmarks.js';
import { Path } from './path.js';
import { RAMP } from './data.js';
import { tagTiles } from './cull.js';
// Rails, platforms, tram shelters, posts under roofs, bridge piers, railings and station signs. Where they stand: tools/stations.py
const v3 = (x, y, z) => new THREE.Vector3(x, y, z), UP = v3(0, 1, 0), GAUGE = .7175;
const steel = [.19, .20, .21], pale = [.52, .53, .53], concrete = [.36, .35, .33], stone = [.52, .40, .25], rail = [.33, .31, .29], rust = [.16, .10, .07], glass = [.06, .09, .10], timber = [.30, .17, .08], paving = [.40, .39, .37], yellow = [.80, .60, .05], white = [.78, .78, .76];

export function buildStations(C, mat, scatter, H) {
  const B = C.built, G = new THREE.Group(); if (!B) return G;
  const sets = new Map(), at = (x, z, max, size = 256) => { const k = max + ',' + Math.floor(x / size) + ',' + Math.floor(z / size); let m = sets.get(k); if (!m) { sets.set(k, m = new Mesh()); m.max = max; } return m; };
  const flat = (m, pts, k) => { const n = pts.map((p) => m.v(p, UP, k)); for (let i = 1; i + 1 < n.length; i++) m.i.push(n[0], n[i], n[i + 1]); };
  const post = (m, x, z, y0, y1, r, k, seg = 10) => { m.lathe(x, z, [[r, y0], [r, y1]], seg, k); };
  // a strip along a line: middle offset, width, from height y0 to y1 above it; hides nothing underneath
  const strip = (P, off, w, lo, hi, k, max, y, step = 6) => { const n = Math.max(1, Math.ceil(P.length / step)); let a = null, m; for (let i = 0; i <= n; i++) { const s = P.length * i / n, L = P.at(s, off - w / 2), R = P.at(s, off + w / 2), h = y(L, off); if (!a) m = at(L.x, L.z, max); const b = [v3(L.x, h + lo, L.z), v3(L.x, h + hi, L.z), v3(R.x, h + hi, R.z), v3(R.x, h + lo, R.z)]; if (a) { m.quad(a[1], a[2], b[2], b[1], k); if (hi - lo > .04) { m.quad(a[0], a[1], b[1], b[0], k); m.quad(a[2], a[3], b[3], b[2], k); } } a = b; if (Math.floor(L.x / 256) !== Math.floor(P.at(Math.max(0, s - step)).x / 256)) m = at(L.x, L.z, max); } };

  // --- rails. Trams on the street run in grooves; everything else on sleepers in ballast
  const ties = [], sleepers = (P, y) => { for (let s = .35; s < P.length; s += .7) { const c = P.at(s); ties.push([c.x, y(c), c.z, Math.atan2(c.dx, c.dz), 1]); } };
  // beyond the old map's box tile.js draws the track, at the height of the street there
  const runs = (P) => { if (!C.region) return [P]; const all = []; let q = []; for (let s = 0; s < P.length; s++) { const c = P.at(s), o = C.region.out(c.x, c.z); if (!o || q.length) q.push(c.x, c.z, c.y); if (o || s + 1 >= P.length) { if (q.length > 3) all.push(new Path(q)); q = []; } } return all; };
  for (const P of C.trams.flatMap((t) => runs(new Path(t.slice(1))))) { const up = (c) => c.y > C.ground(c.x, c.z) + .6, lie = (c) => { const h = H(c.x, c.z); return c.y < h - 2.5 ? c.y : Math.max(h, c.y); }; for (const o of [-GAUGE, GAUGE]) strip(P, o, .11, -.16, .035, rail, 260, lie, 5); for (let s = .35; s < P.length; s += .7) { const c = P.at(s); if (up(c)) ties.push([c.x, c.y - .3, c.z, Math.atan2(c.dx, c.dz), 1]); } }
  // where the land stops short of the track, beside a street that a bridge goes over, a block of concrete carries it
  const block = (P, y, w, max) => { const n = Math.max(1, Math.ceil(P.length / 3)), gap = (c) => { const d = y(c) - C.ground(c.x, c.z); return d > .15 && d < max; }; for (let i = 0; i < n; i++) { const s = P.length * i / n, e = P.length * (i + 1) / n, a = P.at(s), b = P.at(e); if (!gap(a) && !gap(b)) continue; const Q = new Path([a.x, a.z, a.y, b.x, b.z, b.y]); strip(Q, 0, w, -5, .04, concrete, 420, y, 3); for (const o of [-w / 2, w / 2]) { const l = P.at(s, o), r = P.at(e, o); C.walls.push([l.x, l.z, r.x, r.z, true]); } } };
  for (const l of B.rails) { const P = new Path(l), y = (c) => { const h = C.ground(c.x, c.z); return c.y < h - .8 ? c.y : Math.max(h, c.y); }; block(P, y, 3.7, 9); for (const o of [-GAUGE, GAUGE]) strip(P, o, .08, .1, .27, rail, 260, y, 8); sleepers(P, y); }
  for (const d of C.decks) if (d.k === 1) { const P = new Path(d.p), y = (c) => c.y - .2; for (const o of [-GAUGE, GAUGE]) strip(P, o, .08, .1, .27, rail, 260, y, 8); sleepers(P, y); }
  const tie = new Mesh(); tie.block(v3(0, 0, 0), v3(1, 0, 0), v3(0, 0, 1), -.06, .13, 1.25, .12, 1.22, .1, [.30, .29, .27]); scatter(ties, tie, null, { a: 75, height: 1, radius: 1, cap: 9000 });

  // --- platforms: paved top, a face down to the ballast, a white edge and the yellow line to stand behind
  for (const p of B.plats) {
    const n = p.v.length / 3, V = (i, dy = 0) => v3(p.v[i * 3], p.v[i * 3 + 2] + dy, p.v[i * 3 + 1]), m = at(p.v[0], p.v[1], 420), top = []; for (let i = 0; i < n; i++) top.push(m.v(V(i), UP, paving)); for (let i = 0; i < p.i.length; i += 3) { const [a, b, c] = [p.i[i], p.i[i + 1], p.i[i + 2]].map((k) => V(k)), f = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x) > 0; m.i.push(top[p.i[i]], top[p.i[i + (f ? 2 : 1)]], top[p.i[i + (f ? 1 : 2)]]); }
    let a = 0; for (const b of p.r) { let area = 0; for (let i = a; i < b; i++) { const j = i + 1 < b ? i + 1 : a; area += p.v[i * 3] * p.v[j * 3 + 1] - p.v[j * 3] * p.v[i * 3 + 1]; } const s = area > 0 === (a === 0) ? 1 : -1; for (let i = a; i < b; i++) { const j = i + 1 < b ? i + 1 : a, A = V(i), D = V(j), e = D.clone().sub(A).setY(0), l = e.length(); if (l < .02) continue; e.multiplyScalar(1 / l); const q = v3(-e.z * s, 0, e.x * s), lo = (P, k) => v3(P.x, p.f[k], P.z), side = p.k ? stone : concrete;      // q points onto the platform
      s > 0 ? m.quad(A, D, lo(D, j), lo(A, i), side) : m.quad(D, A, lo(A, i), lo(D, j), side); if (p.e[i] !== '1') continue; const at2 = (P, d, u = .012) => P.clone().addScaledVector(q, d).setY(P.y + u); for (const [d0, d1, k] of [[0, .12, white], p.k ? [.62, .74, yellow] : [.45, .75, yellow]]) { const r = [at2(A, d0), at2(D, d0), at2(D, d1), at2(A, d1)]; flat(m, s > 0 ? r.reverse() : r, k); } } a = b; }
    for (const [x, z, dx, dz, w, y] of p.m) { const q = (f, r, h) => v3(x + dx * f - dz * r, h, z + dz * f + dx * r), g = C.ground(x + dx * RAMP, z + dz * RAMP) + .02, A = q(0, -w / 2, y), D = q(0, w / 2, y), c = q(RAMP, w / 2, g), d = q(RAMP, -w / 2, g); m.quad(A, D, c, d, paving); m.tri(A, d, q(0, -w / 2, g - .3), concrete); m.tri(D, q(0, w / 2, g - .3), c, concrete); for (const r of [-w / 2 + .1, w / 2 - .1]) { for (const f of [.2, RAMP - .3]) { const h = y + (g - y) * f / RAMP, u = q(f, r, 0); post(m, u.x, u.z, h, h + .95, .025, pale, 5); } m.beam(q(.2, r, y + .95), q(RAMP - .3, r, g + .98), .05, .05, pale); const e = q(.2, r, 0), o = q(RAMP - .3, r, 0); if (Math.abs(g - H(e.x, e.z)) < 1.6) C.walls.push([e.x, e.z, o.x, o.z, true]); } }
  }

  // --- posts and beams under roofs and raised blocks
  for (const { y, k, r } of B.frames) {
    for (const row of r) { let last = null; for (let i = 0; i < row.length; i += 3) { const [x, z, b] = [row[i], row[i + 1], row[i + 2]], m = at(x, z, 520), o = v3(x, 0, z), X = v3(1, 0, 0), Z = v3(0, 0, 1);
      if (k === 1) { m.block(o, X, Z, b - .3, b + .5, .62, .62, .58, .58, stone); m.block(o, X, Z, b + .5, y - .45, .46, .46, .42, .42, stone); m.block(o, X, Z, y - .45, y, .5, .5, .66, .66, stone); }
      else if (k === 2) { post(m, x, z, b - .4, y + .05, .5, concrete, 16); }
      else { m.block(o, X, Z, b - .1, b + .1, .2, .2, .17, .17, steel); post(m, x, z, b + .1, y - .1, .1, pale); m.block(o, X, Z, y - .24, y, .11, .11, .3, .3, steel); }
      C.posts.push([x, z, k === 2 ? .5 : k ? .5 : .13]); const t = v3(x, y - .12, z); if (last && last.distanceTo(t) < 26 && k !== 2) m.beam(last, t, k ? .5 : .14, .24, k ? stone : steel); last = t; } }
    if (k === 0) for (let j = 0; j + 1 < r.length; j++) for (let i = 0; i < r[j].length; i += 3) { let best = 6, q = null; const a = v3(r[j][i], y - .1, r[j][i + 1]); for (let n = 0; n < r[j + 1].length; n += 3) { const d = Math.hypot(r[j + 1][n] - a.x, r[j + 1][n + 1] - a.z); if (d < best * 2) { best = d / 2; q = v3(r[j + 1][n], y - .1, r[j + 1][n + 1]); } } if (q) at(a.x, a.z, 520).beam(a, q, .12, .2, steel); }
  }

  // --- tram shelters: a row of posts at the back, a thin tilted roof on arms, glass between, a bench and a light strip
  for (const [x, y, z, yaw, len, mid] of B.shelters) {
    const m = at(x, z, 420), f = v3(Math.sin(yaw), 0, Math.cos(yaw)), u = v3(f.z, 0, -f.x), q = (a, b, h) => v3(x + u.x * a + f.x * b, y + h, z + u.z * a + f.z * b), n = Math.max(1, Math.round(len / 3.6)), lead = 1.7, tail = mid ? 1.7 : .45, hy = (b) => 2.72 + (mid ? Math.abs(b) : b) * .07;
    for (let i = 0; i <= n; i++) { const a = -len / 2 + .3 + (len - .6) * i / n, o = q(a, 0, 0); post(m, o.x, o.z, y - .05, y + 2.72, .075, steel); m.beam(q(a, -tail, hy(-tail) - .06), q(a, 0, 2.66), .09, .13, steel); m.beam(q(a, 0, 2.66), q(a, lead, hy(lead) - .06), .09, .13, steel); C.posts.push([o.x, o.z, .1]);
      if (i < n && i % 2 === 0) { const e = a + (len - .6) / n; if (Math.abs(y - H(x, z)) < 1.6) { const l = q(a, 0, 0), k = q(e, 0, 0); C.walls.push([l.x, l.z, k.x, k.z, true]); } m.beam(q(a + .12, mid ? 0 : -.05, 1.3), q(e - .12, mid ? 0 : -.05, 1.3), .025, 1.9, glass); m.beam(q(a + .5, .42, .46), q(e - .5, .42, .46), .4, .06, timber); for (const g of [a + .7, e - .7]) m.beam(q(g, .42, 0), q(g, .42, .44), .06, .3, steel, f); if (mid) m.beam(q(a + .5, -.42, .46), q(e - .5, -.42, .46), .4, .06, timber); } }
    for (const [b0, b1] of mid ? [[-tail, 0], [0, lead]] : [[-tail, lead]]) { const h0 = hy(b0), h1 = hy(b1), T = .07, A = [q(-len / 2, b0, h0), q(len / 2, b0, h0), q(len / 2, b1, h1), q(-len / 2, b1, h1)], D = A.map((p) => p.clone().setY(p.y + T)); m.quad(D[3], D[2], D[1], D[0], [.45, .47, .47]); m.quad(A[0], A[1], A[2], A[3], [.5, .5, .49]); for (let i = 0; i < 4; i++) m.quad(A[(i + 1) % 4], A[i], D[i], D[(i + 1) % 4], steel); }
    m.beam(q(-len / 2 + .3, .5, 2.68), q(len / 2 - .3, .5, 2.68), .09, .03, [2.6, 2.6, 2.4]); const r = q(len / 2 + .7, .3, 0); post(m, r.x, r.z, y, y + 1.05, .05, steel); m.beam(q(len / 2 + .7, .36, 1.02), q(len / 2 + .7, .36, 1.32), .2, .12, [.05, .22, .30], f);      // card reader
  }

  // --- bridge piers: columns on footings, and a crosshead that carries the whole width
  for (const [x, z, top, dx, dz, wl, wr, r, cols] of B.piers) {
    const m = at(x, z, 900, 512), u = v3(-dz, 0, dx), f = v3(dx, 0, dz), slim = r < .4, d = slim ? .45 : 1.25, os = []; for (let i = 0; i < cols.length; i += 2) os.push([cols[i], cols[i + 1]]); if (C.free && os.some(([o, b]) => !C.free(x + u.x * o, z + u.z * o, r, b - 1, top - .6))) continue;      // no column in a lane below
    const lo = Math.min(-wl + .35, ...os.map((o) => o[0] - r)), hi = Math.max(wr - .35, ...os.map((o) => o[0] + r)), c = v3(x + u.x * (lo + hi) / 2, 0, z + u.z * (lo + hi) / 2), h = (hi - lo) / 2, foot = Math.max(...os.map((o) => Math.abs(o[0] - (lo + hi) / 2))) + r;
    m.block(c, u, f, top - d * .45, top + .02, h, r * 1.05, h, r * 1.05, concrete); m.block(c, u, f, top - d, top - d * .45, Math.min(h, foot + .15), r * .95, h, r * 1.05, concrete);      // hammerhead: deeper over the columns
    for (const [o, b] of os) { const X = x + u.x * o, Z = z + u.z * o; if (slim) post(m, X, Z, b - .3, top - d + .02, r, pale, 12); else { m.lathe(X, Z, [[r, b - .6], [r, top - d + .05]], 18, concrete); m.block(v3(X, 0, Z), u, f, b - .5, b + .35, r + .35, r + .35, r + .3, r + .3, concrete); } C.posts.push(Object.assign([X, Z, slim ? r : r + .3], { top })); }
  }

  // --- railings on footbridges, treads on their stairs
  for (const d of C.decks) if (d.k > 2) {
    const P = new Path(d.p), [wl, wr] = d.w, seg = (s) => { let i = 0; while (i < P.n - 2 && P.c[i + 1] < s) i++; return i; };
    for (const [o, on] of [[-wl + .06, d.l], [wr - .06, d.r]]) { let a = null; const n = Math.max(1, Math.round(P.length / 2)); for (let i = 0; i <= n; i++) { const s = P.length * i / n, c = P.at(s, o), b = v3(c.x, c.y, c.z), m = at(c.x, c.z, 230); if (on[seg(s)] !== '1') { a = null; continue; } post(m, c.x, c.z, c.y - .1, c.y + 1.1, .03, steel, 5); if (a) for (const h of [.18, .48, .78, 1.1]) m.beam(a.clone().setY(a.y + h), b.clone().setY(b.y + h), h > 1 ? .07 : .025, .04, h > 1 ? pale : steel); a = b; } }
    if (d.k === 4) { const y0 = d.p[2], y1 = d.p[d.p.length - 1], n = Math.round(Math.abs(y1 - y0) / .165); for (let i = 0; i < n; i++) { const c = P.at(P.length * (i + .5) / n), m = at(c.x, c.z, 230), t = P.length / n / 2 + .02; m.block(v3(c.x, 0, c.z), v3(-c.dz, 0, c.dx), v3(c.dx, 0, c.dz), c.y - .2, c.y + .083, (wl + wr) / 2 - .1, t, (wl + wr) / 2 - .1, t, paving); } }
  }

  // --- station names on every platform, and a sign with the letter of the service at each way down to the trains
  const label = (n) => n[4] + (n[5] ? '|L' : '|T'), names = [...new Set(B.names.map(label))], cv = document.createElement('canvas'), W = 512, h = 72; cv.width = W; cv.height = h * (names.length + 1); const g = cv.getContext('2d'); g.fillStyle = '#14181c'; g.fillRect(0, 0, W, cv.height); g.textBaseline = 'middle'; g.fillStyle = '#f4f4f0'; names.forEach((n, i) => { g.font = '600 40px Arial, sans-serif'; g.fillText(n.slice(0, -2), 82, h * (i + .5) + 2, W - 96); });
  const mark = (x, y, r, col, c) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = `700 ${r * 1.5}px Arial, sans-serif`; g.textAlign = 'center'; g.fillText(c, x, y + 2); g.textAlign = 'left'; }, by = h * (names.length + .5); mark(120, by, 32, '#f6891f', 'T'); names.forEach((n, i) => n.endsWith('L') ? mark(38, h * (i + .5), 27, '#e4002b', 'L') : mark(38, h * (i + .5), 27, '#f6891f', 'T'));
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; const pos = [], nor = [], uv = [], idx = [], face = (x, y, z, yaw, w, t, px, py, pw, ph) => { const f = [Math.sin(yaw), Math.cos(yaw)], o = pos.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x + f[1] * a * w / 2, y + b * t / 2, z - f[0] * a * w / 2); nor.push(f[0], 0, f[1]); uv.push((px + (a + 1) / 2 * pw) / W, 1 - (py + (1 - b) / 2 * ph) / cv.height); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const both = (x, y, z, yaw, off, ...a) => { for (const s of [0, Math.PI]) face(x + Math.sin(yaw + s) * off, y, z + Math.cos(yaw + s) * off, yaw + s, ...a); };
  for (const [x, y, z, yaw, name, light] of B.names) { const m = at(x, z, 300), u = v3(Math.cos(yaw), 0, -Math.sin(yaw)); for (const s of [-1, 1]) { post(m, x + u.x * s * 1.05, z + u.z * s * 1.05, y - .05, y + 2.35, .04, steel, 6); if (Math.abs(y - H(x, z)) < 1.6) C.posts.push([x + u.x * s * 1.05, z + u.z * s * 1.05, .06]); } m.beam(v3(x - u.x * 1.1, y + 2.05, z - u.z * 1.1), v3(x + u.x * 1.1, y + 2.05, z + u.z * 1.1), .06, .36, steel); both(x, y + 2.05, z, yaw, .036, 2.13, .3, 0, h * names.indexOf(name + (light ? '|L' : '|T')), W, h); }
  for (const [x, z] of B.totems) { const m = at(x, z, 300), y = H(x, z); let yaw = 0, best = 9; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, d = -C.roadDist(x + Math.sin(a) * 4, z + Math.cos(a) * 4); if (d < best) { best = d; yaw = a; } } post(m, x, z, y - .1, y + 3.1, .06, steel, 8); m.beam(v3(x, y + 2.95, z), v3(x, y + 3.55, z), .62, .1, steel, v3(Math.sin(yaw), 0, Math.cos(yaw))); both(x, y + 3.25, z, yaw, .056, .56, .56, 84, h * names.length, 72, h); C.posts.push([x, z, .08]); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); sg.setIndex(idx); const signs = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: .12, roughness: .5 })); signs.receiveShadow = true;

  for (const m of sets.values()) { const o = m.build(mat); o.userData.max = m.max; G.add(o); } tagTiles(G); G.add(signs); return G;
}
