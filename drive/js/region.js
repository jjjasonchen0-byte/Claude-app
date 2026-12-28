import * as THREE from 'three';
import { CITY, blit, material, pass, target } from './gpu.js';
import { CityLight } from './light.js';
import { decks, groundMaterial } from './ground.js';
import { buildingMaterial, farRows, tower } from './buildings.js';
import { T, inflateRaw } from './tile.js';
// Greater Sydney round the old map. Nothing of it is stored as a mesh: each 512 m square keeps a few kilobytes (tools/sydney_tiles.py), is grown in a worker when the car
// comes near (tile.js), and is let go again. Every question the game asks about a place (C.ground, C.roadDist, …) is answered by the old map inside its box, by the tile
// outside it, and by a coarse height map where no tile is.
// Light, shadow and reflections need one map of all that is near (light.js): two windows of 4 x 4 km take turns, one in use while the other is filled for the next place.
const W = 8, CELLS = 2048, SPAN = W * T, key = (i, j) => i * 4096 + j, at = (v) => Math.floor(v / T), half = THREE.DataUtils.toHalfFloat, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const copy = (code) => pass('precision highp float; uniform highp sampler2D s; uniform vec4 org, area; void main(){ ' + code + ' }', { s: { value: null }, org: { value: new THREE.Vector4() }, area: { value: new THREE.Vector4() } });

export class Region {
  // null when the map data is not there: the game is then the old map alone
  static async open() { try { const r = await fetch('assets/sydney/world.bin'); if (!r.ok) return null; return new Region(await inflateRaw(new Uint8Array(await r.arrayBuffer()))); } catch { return null; } }
  constructor(b) {
    const H = JSON.parse(new TextDecoder().decode(b.subarray(0, 4096))), [w, h] = H.h, [nx, nz] = H.c; let o = 4096; const part = (Type, n) => { const a = new Type(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + n * Type.BYTES_PER_ELEMENT)); o += n * Type.BYTES_PER_ELEMENT; return a; };
    this.area = H.area; this.w = w; this.h = h; this.land = Float32Array.from(part(Int16Array, w * h), (v) => v / 10); this.high = part(Int16Array, H.tall * 8); this.colours = part(Uint8Array, nx * nz * 3); this.size = [nx, nz]; this.blocks = new Set(H.blocks);
    Object.assign(this, { tiles: new Map(), wait: new Map(), jobs: [], bad: new Map(), age: 0, dirty: true, now: null, back: null });
  }
  coarse(x, z) { const { w, h, land: a, area } = this, u = clamp((x - area[0]) / 128, 0, w - 1.001), v = clamp((z - area[1]) / 128, 0, h - 1.001), i = u | 0, j = v | 0, c = j * w + i, f = u - i, g = v - j; return (a[c] * (1 - f) + a[c + 1] * f) * (1 - g) + (a[c + w] * (1 - f) + a[c + w + 1] * f) * g; }
  tile(x, z) { return this.tiles.get(key(at(x), at(z))); }

  // the old map's questions, asked of the whole of Sydney
  join(C) {
    this.C = C; const [X0, Z0, NX, NZ] = C.play, X1 = X0 + NX, Z1 = Z0 + NZ, box = this.box = [X0, Z0, X1, Z1], inside = this.inside = (x, z) => x > X0 && z > Z0 && x < X1 && z < Z1, R = this, wrap = (name, tile, none, rim) => { const old = C[name]; C[name] = (x, z) => { if (x > X0 && z > Z0 && x < X1 && z < Z1) return old(x, z); const t = R.tile(x, z); return t ? tile(t, x, z) : rim && Math.max(X0 - x, x - X1, Z0 - z, z - Z1) < 40 ? old(clamp(x, X0 + .02, X1 - .02), clamp(z, Z0 + .02, Z1 - .02)) : none(x, z); }; };      // rim: the old map's own edge is built before the squares beside it
    const cell = (t, x, z) => ((z - t.Z0) >> 1) * 256 + ((x - t.X0) >> 1), low = (x, z) => R.coarse(x, z);
    wrap('ground', (t, x, z) => { let u = clamp((x - t.X0) / 4, 0, 127.999), v = clamp((z - t.Z0) / 4, 0, 127.999); const i = u | 0, j = v | 0, h = t.h, c = j * 129 + i, a = h[c], d = h[c + 130]; u -= i; v -= j; return u >= v ? a + (h[c + 1] - a) * u + (d - h[c + 1]) * v : a + (d - h[c + 129]) * u + (h[c + 129] - a) * v; }, low, true);
    wrap('roadDist', (t, x, z) => { let u = clamp((x - t.X0) / 2 - .5, 0, 254.999), v = clamp((z - t.Z0) / 2 - .5, 0, 254.999); const i = u | 0, j = v | 0, a = t.dist, c = j * 256 + i; u -= i; v -= j; return ((a[c] * (1 - u) + a[c + 1] * u) * (1 - v) + (a[c + 256] * (1 - u) + a[c + 257] * u) * v) / 16 - 8; }, () => -8, true);
    wrap('topAt', (t, x, z) => t.top[cell(t, x, z)] / 10, low); wrap('step', () => -1e9, () => -1e9); this.kind = (x, z) => { const t = R.tile(x, z); return t ? t.kind[cell(t, x, z)] : 8; }; this.out = (x, z) => !inside(x, z); this.sea = (x, z) => C.ground(x, z) < -1 || this.kind(x, z) === 9;
    wrap('cover8', (t, x, z) => C.ground(x, z) < -.7 ? 0 : 1, (x, z) => low(x, z) < -.7 ? 0 : 1);
    const [w, n, e, s] = this.area; C.limits = [w + 30, n + 30, e - 30, s - 30]; C.inPlay = (x, z, m = 0) => x > w + m && z > n + m && x < e - m && z < s - m;
    // what the workers need of the old map: height and distance to the kerb along its rim
    const row = (f, n, p) => Float32Array.from({ length: n + 1 }, (_, i) => f(...p(i * 2))), sides = (f) => [row(f, NX / 2, (d) => [X0 + clamp(d, .01, NX - .01), Z0 + .01]), row(f, NX / 2, (d) => [X0 + clamp(d, .01, NX - .01), Z1 - .01]), row(f, NZ / 2, (d) => [X0 + .01, Z0 + clamp(d, .01, NZ - .01)]), row(f, NZ / 2, (d) => [X1 - .01, Z0 + clamp(d, .01, NZ - .01)])];
    this.setup = { base: new URL('assets/sydney/', location.href).href, core: { box, h: sides(C.ground), rd: sides(C.roadDist) } };
    this.helpers = Array.from({ length: clamp((navigator.hardwareConcurrency || 4) - 2, 1, 3) }, () => { const k = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); k.postMessage(this.setup); k.busy = 0; k.onmessage = ({ data }) => { k.busy--; this.wait.delete(data.id); if (data.error) { this.bad.set(data.id, performance.now()); console.warn('tile', data.error); } else if (data.tile) this.jobs.push(this.place(data.id, data.tile)); else this.tiles.set(data.id, null); }; return k; });
  }

  // --- what is drawn
  build(renderer, tex, q, light) {
    this.r = renderer; this.core = this.lit = light; this.sunN = 0; light.sky = this.sky = { top: this.C.A.top, w: this.C.map[0], h: this.C.map[1], x: this.box[0], z: this.box[1] }; this.reach = q.steps > 6 ? 1500 : 900; this.detail = q.steps > 6 ? 420 : 200; const mk = () => Object.assign(new THREE.Group(), { matrixAutoUpdate: false });
    this.soil = mk(); this.built = mk(); this.lines = mk(); this.lines.renderOrder = 1; this.mats = { soil: groundMaterial(tex, q.steps > 0, true), wall: buildingMaterial(true), wire: new THREE.LineBasicMaterial({ color: 0x15171a, transparent: true, opacity: .6 }) };
    this.views = [0, 1].map(() => this.window()); this.views[1] = this.window(this.views[0]);
    this.group = new THREE.Group(); this.group.add(this.soil, this.built, this.lines, this.distance()); return this.group;
  }
  window(mate) { const v = new CityLight(this.r, null, { map: [CELLS, CELLS, 2], play: [0, 0, SPAN, SPAN] }, mate); v.top = new Uint16Array(CELLS * CELLS); v.has = new Set(); return v; }
  // the land and the towers beyond the tiles
  distance() {
    const { area, w, h, size: [nx, nz], land } = this, [ax, az, bx, bz] = area, g = new THREE.PlaneGeometry(bx - ax, bz - az, w - 1, h - 1).rotateX(-Math.PI / 2).translate((ax + bx) / 2, 0, (az + bz) / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, land[i] < -.7 ? -4 : land[i] - .4); g.computeVertexNormals();
    const rgba = new Uint8Array(nx * nz * 4); for (let i = 0; i < nx * nz; i++) { rgba.set(this.colours.subarray(i * 3, i * 3 + 3), i * 4); rgba[i * 4 + 3] = 255; } const c = new THREE.DataTexture(rgba, nx, nz); Object.assign(c, { colorSpace: THREE.SRGBColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true });
    const mw = (bx - ax) / T, mh = (bz - az) / T; this.mask = new THREE.DataTexture(new Uint8Array(mw * mh), mw, mh, THREE.RedFormat); this.mask.unpackAlignment = 1; this.mask.needsUpdate = true; const U = this.farU = { tCol: { value: c }, tMask: { value: this.mask }, wr: { value: new THREE.Vector4(ax, az, 1 / (bx - ax), 1 / (bz - az)) } }, B = this.box;
    const m = new THREE.Mesh(g, material('farther', { roughness: 1 }, { uniforms: U, vpars: 'varying vec3 vW;', vertex: { project_vertex: 'vW = transformed;' }, fragment: { clipping_planes_pars_fragment: 'varying vec3 vW; uniform sampler2D tCol, tMask; uniform vec4 wr;', map_fragment: `
      if(vW.x > ${B[0].toFixed(1)} && vW.z > ${B[1].toFixed(1)} && vW.x < ${B[2].toFixed(1)} && vW.z < ${B[3].toFixed(1)}) discard; vec2 u = (vW.xz - wr.xy)*wr.zw; if(texture2D(tMask, u).r > .5) discard;
      vec4 n = texture2D(cNoise, vW.xz/170.), k = texture2D(cNoise, vW.xz/31.); vec3 c = texture2D(tCol, u + (k.rg - .5)*.0009).rgb; float leaf = smoothstep(.0, .05, c.g - max(c.r, c.b)); diffuseColor.rgb = c*mix(.55 + .9*k.b*k.g*2., .35 + 1.1*k.r, leaf)*(.75 + .5*n.r);` } })); m.frustumCulled = false; m.receiveShadow = true;
    const f = this.high, [wx, wz, wn, wm] = this.C.wide, rows = farRows(this.C).map((r) => { r[6] = this.coarse(r[0], r[1]); return r; }); for (let i = 0; i < f.length; i += 8) if (f[i] < wx || f[i + 1] < wz || f[i] > wx + wn || f[i + 1] > wz + wm) rows.push([f[i], f[i + 1], f[i + 3] / 5, f[i + 4] / 5, f[i + 2] / 40, f[i + 5] / 2, this.coarse(f[i], f[i + 1])]); const s = tower(rows.filter((r) => !this.inside(r[0], r[1])), { tMask: U.tMask, wr: U.wr }); const o = new THREE.Group(); o.add(m, s); return o;
  }

  // --- one tile arrives, a step at a time so that no frame waits for it
  *place(k, o) {
    const t = this.tiles.get(k); if (t || !this.wanted?.has(k)) return; const { X0, Z0 } = o, sphere = (s) => new THREE.Sphere(new THREE.Vector3(s ? 256 * 120 : 0, 0, s ? 256 * 120 : 0), 380 * (s ? 120 : 100)), attr = (g, n, a, s, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, s, norm)), H = o.h; let lo = 1e9, hi = -1e9; for (const v of H) { if (v < lo) lo = v; if (v > hi) hi = v; } let roof = 0; for (const v of o.top) if (v > roof) roof = v; o.max = roof / 10;
    const add = (group, g, mat, x, y, z, s, top, order) => { for (const a of [...Object.values(g.attributes), g.index]) a?.onUpload?.(function () { this.array = this.array.slice(0, 0); }); const m = new THREE.Mesh(g, mat); m.scale.setScalar(s); m.position.set(x, y, z); m.matrixAutoUpdate = false; m.updateMatrix(); m.updateMatrixWorld(true); m.receiveShadow = true; m.userData.cyl = [X0 + 256, Z0 + 256, 363, top]; m.visible = false; m.userData.key = k; m.userData.shown = false; m.renderOrder = order; group.add(m); o.mesh.push(m); return m; }; o.mesh = [];
    { const G = o.ground, g = new THREE.BufferGeometry(); attr(g, 'position', G.pos, 4); attr(g, 'aux', G.aux, 4); attr(g, 'uv', G.uv, 2, true); attr(g, 'yard', G.yard, 4, true); g.setIndex(new THREE.BufferAttribute(G.near, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(256, (lo + hi) / 2 + 20, 256).multiplyScalar(120), (370 + (hi - lo) / 2) * 120); const f = new THREE.BufferGeometry(); for (const n in g.attributes) f.setAttribute(n, g.attributes[n]); f.setIndex(new THREE.BufferAttribute(G.far, 1)); f.boundingSphere = g.boundingSphere; if (G.near.length) add(this.soil, g, this.mats.soil, X0, -20, Z0, 1 / 120, hi, -2).userData.lod = [g, f, this.detail]; }
    yield; { const D = o.build, g = new THREE.BufferGeometry(); if (D.idx.length) { attr(g, 'position', D.pos, 4); attr(g, 'fac', D.fac, 4); attr(g, 'nst', D.nst, 4); attr(g, 'col', D.col, 4, true); g.setIndex(new THREE.BufferAttribute(D.idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (lo + o.max) * 50, 0), (370 + (o.max - lo) / 2) * 100); add(this.built, g, this.mats.wall, X0 + 256, 0, Z0 + 256, .01, o.max + 1, -3).userData.main = D.main; } }
    { const P = o.paint, g = new THREE.BufferGeometry(); if (P.idx.length) { attr(g, 'position', P.pos, 3); attr(g, 'uv', P.uv, 2); const n = new Int8Array(P.pos.length); for (let i = 1; i < n.length; i += 3) n[i] = 127; attr(g, 'normal', n, 3, true); g.setIndex(new THREE.BufferAttribute(P.idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(X0 + 256, (lo + hi) / 2, Z0 + 256), 370 + (hi - lo) / 2); const m = add(this.lines, g, this.paint, 0, 0, 0, 1, hi, 1); m.userData.max = 500; } if (o.wires.length) { const l = new THREE.LineSegments(new THREE.BufferGeometry(), this.mats.wire); l.geometry.setAttribute('position', new THREE.BufferAttribute(o.wires, 3)); l.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(X0 + 256, (lo + hi) / 2, Z0 + 256), 380 + (hi - lo) / 2); l.matrixAutoUpdate = false; l.userData.cyl = [X0 + 256, Z0 + 256, 363, hi + 12]; l.userData.max = 120; l.userData.key = k; l.userData.shown = false; l.visible = false; this.lines.add(l); o.mesh.push(l); } }
    if (o.bridges.length) for (const m of [...decks(o.bridges, this.mats.soil).children]) { m.userData.cyl = [X0 + 256, Z0 + 256, 500, hi + 14]; m.userData.key = k; m.userData.shown = false; m.visible = false; this.built.add(m); o.mesh.push(m); }
    if (o.boards.length) { yield; add(this.lines, ...yield* this.boards(o), 0, 0, 0, 1, hi + 5, 1).userData.max = 170; }
    for (const n of ['ground', 'build', 'paint', 'wires', 'boards']) delete o[n]; this.tiles.set(k, o); yield; for (const f of this.onTile) { yield* f(k, o) || []; yield; } o.done = true; this.dirty = true;
  }
  onTile = []; offTile = [];
  // shop names of one square, all on one sheet
  *boards(o) {
    const n = o.boards.length, W = 512, H = 32, c = document.createElement('canvas'), rows = Math.ceil(n / 4), p = [], u = [], q = [], ink = [], I = []; c.width = W * 4; c.height = rows * H; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#fff'; x.textBaseline = 'middle';
    for (const [i, [a, b, d, nx, nz, w, text, col]] of o.boards.entries()) { if (i % 16 === 15) yield; const s = (Math.abs(a * 7.31 + d * 3.17) | 0) % 5, t = s & 1 ? text.toUpperCase() : text; x.font = ['600 25px Helvetica, Arial, sans-serif', '700 24px Helvetica, Arial, sans-serif', '700 25px Georgia, serif', '700 25px "Trebuchet MS", sans-serif', '600 26px Overpass, sans-serif'][s]; const l = Math.min(W - 6, x.measureText(t).width), X = (i & 3) * W, Y = (i >> 2) * H; x.fillText(t, X + 3, Y + 17, W - 6); const k = Math.min(w, .44 * (l + 6) / H), h = k * H / (l + 6);
      for (const [e, f] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(a + nz * e * k / 2, b + f * h / 2, d - nx * e * k / 2); q.push(nx, 0, nz); u.push((X + (e + 1) / 2 * (l + 6)) / (W * 4), 1 - (Y + (1 - f) / 2 * H) / (rows * H)); ink.push(col >> 16 & 255, col >> 8 & 255, col & 255); } I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(q), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(u), 2)); g.setAttribute('aInk', new THREE.BufferAttribute(new Uint8Array(ink), 3, true)); g.setIndex(I); g.computeBoundingSphere(); const sheet = new THREE.CanvasTexture(c); sheet.anisotropy = 4; sheet.onUpdate = () => { c.width = c.height = 1; };
    return [g, material('boards', { roughness: .6 }, { uniforms: { sheet: { value: sheet } }, vpars: 'attribute vec3 aInk; varying vec3 vI; varying vec2 vU;', vertex: { project_vertex: 'vI = aInk; vU = uv;' }, fragment: { clipping_planes_pars_fragment: 'uniform sampler2D sheet; varying vec3 vI; varying vec2 vU;', map_fragment: 'if(texture2D(sheet, vU).r < .36) discard; diffuseColor.rgb = pow(vI, vec3(2.2));', emissivemap_fragment: 'totalEmissiveRadiance += cNight*diffuseColor.rgb*.8;' } })];
  }
  drop(k) { const t = this.tiles.get(k); this.tiles.delete(k); if (!t) return; for (const m of t.mesh) { m.parent?.remove(m); const sheet = m.material.userData.uniforms?.sheet; if (sheet) { sheet.value.dispose(); m.material.dispose(); } for (const g of m.userData.lod ? m.userData.lod.slice(0, 2) : [m.geometry]) g.dispose(); } for (const f of this.offTile) f(k, t); }

  // --- the window of light: everything within it is copied together, the sky is worked out over several frames, then the windows change places
  *fill(v, tx, tz) {
    const { r, core } = this, x0 = tx * T, z0 = tz * T; v.rect.set(x0, z0, 1 / SPAN, 1 / SPAN); v.at = [x0, z0]; v.has = new Set(); v.sunned = -1; const M = this.pens ||= { land: copy('float h = texture2D(s, (org.xy + vUv*org.zw - area.xy)/area.zw).r; gl_FragColor = vec4(max(h, 0.));'), sea: copy('float h = texture2D(s, (org.xy + vUv*org.zw - area.xy)/area.zw).r; gl_FragColor = vec4(1., 0., 0., h < -.8 ? 1. : 0.);'), one: copy('gl_FragColor = texture2D(s, vUv);') };
    if (!this.hills) { this.hills = new THREE.DataTexture(Uint16Array.from(this.land, half), this.w, this.h, THREE.RedFormat, THREE.HalfFloatType); Object.assign(this.hills, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true }); }
    const put = (m, tex, dst, x, y, w, h) => { m.uniforms.s.value = tex; dst.viewport.set(x, y, w, h); dst.scissor.set(Math.max(0, x), Math.max(0, y), Math.max(0, Math.min(CELLS, x + w) - Math.max(0, x)), Math.max(0, Math.min(CELLS, y + h) - Math.max(0, y))); dst.scissorTest = true; blit(r, m, dst); dst.scissorTest = false; dst.viewport.set(0, 0, CELLS, CELLS); };
    for (const [m, dst] of [[M.land, v.full], [M.sea, v.flat]]) { m.uniforms.org.value.set(x0, z0, SPAN, SPAN); m.uniforms.area.value.set(this.area[0] - 64, this.area[1] - 64, this.w * 128, this.h * 128); put(m, this.hills, dst, 0, 0, CELLS, CELLS); } v.top.fill(0); yield;
    const [bx, bz] = [(this.box[0] - x0) / 2, (this.box[1] - z0) / 2], [cw, ch] = this.C.map; if (bx < CELLS && bz < CELLS && bx + cw > 0 && bz + ch > 0) { put(M.one, core.src, v.full, bx, bz, cw, ch); put(M.one, core.map.texture, v.flat, bx, bz, cw, ch); const a = Math.max(0, bx), b = Math.min(CELLS, bx + cw); for (let j = Math.max(0, bz); j < Math.min(CELLS, bz + ch); j++) v.top.set(this.C.A.top.subarray((j - bz) * cw + a - bx, (j - bz) * cw + b - bx), j * CELLS + a); yield; }
    const mk = (f, t) => { const x = new THREE.DataTexture(null, 256, 256, f, t); x.magFilter = x.minFilter = THREE.NearestFilter; return x; }, S = this.sheets ||= [mk(THREE.RGFormat, THREE.HalfFloatType), mk(THREE.RGBAFormat, THREE.UnsignedByteType)]; let n = 0;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const k = key(tx + i, tz + j), t = this.tiles.get(k); if (!t) { if (t === null) v.has.add(k); continue; } v.has.add(k); const x = i * 256, y = j * 256, core0 = t.near ||= this.touches(t); if (core0) { this.trim(t); } S[0].image = { data: t.src, width: 256, height: 256 }; S[0].needsUpdate = true; put(M.one, S[0], v.full, x, y, 256, 256); S[1].image = { data: t.flat, width: 256, height: 256 }; S[1].needsUpdate = true; put(M.one, S[1], v.flat, x, y, 256, 256); for (let q = 0; q < 256; q++) v.top.set(t.top.subarray(q * 256, q * 256 + 256), (y + q) * CELLS + x); if (core0) this.recore(v, put, M, i, j, x0, z0); if (++n % 6 === 0) yield; }
    yield* v.bake(v.flat.texture, this.hurry ? 4 : 1); while (this.sun && v.sunned !== this.sunN) { const n = this.sunN; yield* v.shade(this.sun); yield; if (n === this.sunN) v.sunned = n; } v.setLamps(this.lampRows(v)); this.swap(v);
  }
  touches(t) { const b = this.box; return t.X0 < b[2] && t.X0 + T > b[0] && t.Z0 < b[3] && t.Z0 + T > b[1] ? 1 : 0; }
  trim() {}
  // a tile that the old map reaches into: the old map's part is laid over it again
  recore(v, put, M, i, j, x0, z0) { const { core, box, C } = this, [cw, ch] = C.map, bx = (box[0] - x0) / 2, bz = (box[1] - z0) / 2, a = Math.max(i * 256, bx), b = Math.min(i * 256 + 256, bx + cw), c = Math.max(j * 256, bz), d = Math.min(j * 256 + 256, bz + ch); if (b <= a || d <= c) return; for (const [src, dst] of [[core.src, v.full], [core.map.texture, v.flat]]) { M.one.uniforms.s.value = src; dst.viewport.set(bx, bz, cw, ch); dst.scissor.set(a, c, b - a, d - c); dst.scissorTest = true; blit(this.r, M.one, dst); dst.scissorTest = false; dst.viewport.set(0, 0, CELLS, CELLS); } for (let y = c; y < d; y++) v.top.set(C.A.top.subarray((y - bz) * cw + a - bx, (y - bz) * cw + b - bx), y * CELLS + a); }
  swap(v) {
    this.back = this.now; this.now = v; v.sky = { top: v.top, w: CELLS, h: CELLS, x: v.at[0], z: v.at[1] }; if (this.lit !== this.core) this.light(v); const show = (g) => { for (const m of g.children) m.userData.shown = v.has.has(m.userData.key); }; show(this.soil); show(this.built); show(this.lines);
    const M = this.mask.image, [ax, az] = this.area; M.data.fill(0); for (const k of v.has) { const i = Math.floor(k / 4096 + .5), j = k - i * 4096, x = i - ax / T, z = j - az / T; if (x >= 0 && z >= 0 && x < M.width && z < M.height) M.data[z * M.width + x] = 255; } this.mask.needsUpdate = true;
  }
  setSun(d) { this.sun = d; this.sunN++; this.light(this.lit); }
  // light by the old map's own light where all that is in sight lies inside it, by the window elsewhere
  light(v) { if (v.sunned !== this.sunN) { v.setSun(this.sun); v.sunned = this.sunN; } this.lit = v; this.sky = v.sky; v.use(); }
  // street lamps and shop windows within a window
  lampRows(v) { const [x0, z0] = v.at, rows = this.oldLamps().filter((r) => r[0] > x0 - 20 && r[1] > z0 - 20 && r[0] < x0 + SPAN + 20 && r[1] < z0 + SPAN + 20); for (const k of v.has) { const t = this.tiles.get(k); if (!t) continue; for (let i = 0; i < t.lamps.length; i += 4) { const a = t.lamps[i + 3]; rows.push([t.lamps[i] + Math.sin(a) * 1.8, t.lamps[i + 1] + Math.cos(a) * 1.8, 18, .95, .82, .62]); } for (let i = 0; i < t.poles.length; i += 5) if (t.poles[i + 4]) { const a = t.poles[i + 3]; rows.push([t.poles[i] + Math.sin(a) * 1.8, t.poles[i + 2] + Math.cos(a) * 1.8, 15, .8, .7, .52]); } } return rows; }
  relight() { this.core.setLamps(this.oldLamps()); this.now?.setLamps(this.lampRows(this.now)); }

  // --- every frame: ask for tiles, take in what has come, keep the window under the car
  want(x, z, reach) { const l = [], a = this.area; for (let i = at(x - reach); i <= at(x + reach); i++) for (let j = at(z - reach); j <= at(z + reach); j++) { const X = i * T, Z = j * T, d = Math.hypot(Math.max(X - x, 0, x - X - T), Math.max(Z - z, 0, z - Z - T)); if (d > reach || X < a[0] || Z < a[1] || X >= a[2] || Z >= a[3]) continue; const b = this.box; if (X >= b[0] && Z >= b[1] && X + T <= b[2] && Z + T <= b[3]) continue; l.push([d + .1 * Math.hypot(X + 256 - x, Z + 256 - z), key(i, j), i, j]); } return l.sort((p, q) => p[0] - q[0]); }
  update(x, z, ms = 3) {
    if (this.goal) [x, z] = this.goal;
    const list = this.want(x, z, this.reach); this.wanted = new Set(list.map((l) => l[1])); this.left = 0; let close = 0;
    for (const [d, k, i, j] of list) { if (this.tiles.has(k)) continue; this.left++; if (d < 700) close++; if (this.wait.has(k) || performance.now() - (this.bad.get(k) ?? -1e9) < 5000) continue; const h = this.helpers.reduce((a, b) => b.busy < a.busy ? b : a); if (h.busy > 1) continue; h.busy++; this.wait.set(k, 1); h.postMessage({ id: k, tx: i, tz: j }); }
    if (this.age++ % 30 === 0) for (const [k, t] of this.tiles) { const i = Math.floor(k / 4096 + .5), j = k - i * 4096; if (Math.hypot(Math.max(i * T - x, 0, x - i * T - T), Math.max(j * T - z, 0, z - j * T - T)) > this.reach + 620) { this.drop(k); this.now?.has.delete(k); } }
    const t0 = performance.now(); while (this.jobs.length && performance.now() - t0 < ms) if (this.jobs[0].next().done) this.jobs.shift();
    { const b = this.box, d = Math.min(x - b[0], z - b[1], b[2] - x, b[3] - z), v = this.now && d < (this.lit === this.core ? 500 : 650) ? this.now : this.core; if (v !== this.lit && this.sun) this.light(v); }
    const ox = Math.round(x / T) - W / 2, oz = Math.round(z / T) - W / 2, n = this.now, away = !n || Math.abs(n.at[0] / T - ox) > 1 || Math.abs(n.at[1] / T - oz) > 1;
    if (!this.baking && !close && (away || this.dirty && (this.hurry || this.age - (this.last || -1e9) > (this.left ? 300 : 120)))) { this.dirty = false; this.last = this.age; this.baking = this.fill(n === this.views[0] ? this.views[1] : this.views[0], away ? ox : n.at[0] / T, away ? oz : n.at[1] / T); }
    if (this.baking && this.baking.next().done) this.baking = null;
  }
  // has everything near this place been built and lit?
  ready(x, z, r = 640) { return !this.baking && !!this.now && this.want(x, z, r).every(([, k]) => this.now.has.has(k)); }
  // stop only for a place that is not there yet: show(0…1) moves a bar
  async arrive(x, z, show) {
    if (this.ready(x, z)) return; this.hurry = true; this.goal = [x, z]; const r = 640; for (let i = 0; !this.ready(x, z, r) && i < 4000; i++) { this.update(x, z, 30); const l = this.want(x, z, r), got = l.filter(([, k]) => this.tiles.has(k)).length; show?.((got + (this.now && l.every(([, k]) => this.now.has.has(k)) ? 1 : 0)) / (l.length + 1)); await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; setTimeout(() => c.port2.postMessage(0), 4); }); } this.hurry = false; this.goal = null;
  }
}
