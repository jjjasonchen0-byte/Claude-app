import * as THREE from 'three';
import { CITY, HOLES as OPEN, material } from './gpu.js';
import { Block, SIDE } from './voxels.js';
import { KIND } from './frontage.js';
import { PAL } from './buildings.js';
import { rng } from './data.js';
// Buildings that break. A car that hits a wall chips it; hit hard enough, it goes through: a block of voxels (voxels.js) is carved there, the wall's own shader leaves out what is gone, the broken edge and a room behind it are
// drawn as a mesh, the pieces fly as rigid bodies (physics.js), and the wall lets the car in where it is open. Far behind the car the building is whole again.
const FAR = 420, ROW = SIDE * 4;
// how the styles of buildings.js come apart: kind of voxels, metres a second across the wall that a car of 1.7 t needs to go through, and the colours of the layers from the street inwards (null: the wall's own)
const CONCRETE = 0x8d8a84, PLASTER = 0xd8d4ca, TIMBER = 0xb99a6c, WOOL = 0xd9b8a4, SAND = 0xc2a070, REDBRICK = 0x8c5540, STEEL = 0x8f9496;
const STYLE = { 0: ['solid', 11, [CONCRETE, CONCRETE, PLASTER]], 1: ['solid', 14, [CONCRETE, CONCRETE, PLASTER]], 2: ['solid', 14, [SAND, SAND, PLASTER]], 3: ['brick', 11, [null, null, PLASTER]], 4: ['solid', 11, [null, REDBRICK, PLASTER]], 5: ['solid', 12, [CONCRETE, CONCRETE, PLASTER]], 6: ['solid', 10, [null, REDBRICK, PLASTER]],
  7: ['sheet', 6, [null, STEEL]], 8: ['solid', 9, [null, REDBRICK, PLASTER]], 11: ['solid', 10, [null, CONCRETE, PLASTER]], 12: ['solid', 9, [null, REDBRICK, PLASTER]], 13: ['sheet', 4, [null, STEEL]], glass: ['glass', 5, [0xa9c4bd]] };
const BLANK = new Set([KIND.PLAIN, KIND.STONE, KIND.HOME]), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), Z = new THREE.Vector3(), cl = new THREE.Color();
const rgb = (c) => [c >> 16 & 255, c >> 8 & 255, c & 255], shade = (c, k) => rgb(c).map((v) => Math.min(255, v * k)), frac = (v) => v - Math.floor(v);

// Loose pieces, drawn as boxes and as broken lumps of a few shapes. The oldest make room for new ones
class Rubble extends THREE.Group {
  constructor(physics, room) {
    super(); this.ph = physics; this.room = room; this.list = []; const R = rng(11), geo = [new THREE.BoxGeometry(1, 1, 1)]; this.hulls = [];
    for (let n = 0; n < 3; n++) { const p = Array.from({ length: 12 }, () => { const a = R() * 6.28, h = R() * 2 - 1, r = Math.sqrt(1 - h * h) * (.75 + R() * .25); return [Math.cos(a) * r * .55, h * .36, Math.sin(a) * r * .45]; }), g = hullOf(p); geo.push(g); this.hulls.push(p); }
    this.kinds = geo.map((g) => { const m = new THREE.InstancedMesh(g, rubbleLook(), room); m.setColorAt(0, cl); m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; this.add(m); return m; });
  }
  // size: [along, up, deep] of a box, or one number for a lump. density: kilograms a cubic metre
  throw(size, colour, p, q, v, w, density = 1900) {
    const box = Array.isArray(size), n = box ? 0 : 1 + Math.floor(Math.random() * 3), s = box ? size.map((a) => Math.max(.02, Math.round(a * 50) / 50)) : Math.max(.06, Math.round(size * 25) / 25), shape = box ? this.ph.box(...s) : this.ph.hull(`${n},${s}`, this.hulls[n - 1].map((a) => a.map((b) => b * s))), m = Math.max(.4, density * (box ? s[0] * s[1] * s[2] : s ** 3 * .4));
    const t = this.ph.throw(shape, p, q, v, w, m); if (!t) return null; Object.assign(t, { n, s: box ? s : [s, s, s], c: colour }); this.list.push(t); while (this.list.length > this.room) this.drop(0); this.dirty = true; return t;
  }
  drop(i) { this.ph.remove(this.list[i]); this.list.splice(i, 1); this.dirty = true; }
  step(me) {
    for (let i = this.list.length - 1; i >= 0; i--) { const t = this.list[i]; if (t.lost || Math.hypot(t.p[0] - me.x, t.p[2] - me.z) > FAR) this.drop(i); else if (t.moved) { t.moved = false; this.dirty = true; } } if (!this.dirty) return; this.dirty = false;
    const n = this.kinds.map(() => 0); for (const t of this.list) { const m = this.kinds[t.n]; m.setMatrixAt(n[t.n], M.compose(P.fromArray(t.p), Q.fromArray(t.q), Z.fromArray(t.s))); m.instanceColor.setXYZ(n[t.n]++, ...t.c); } this.kinds.forEach((m, i) => { m.count = n[i]; m.visible = n[i] > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; });
  }
}
// the faces of the smallest solid round a few points: every three of them with all the others on one side
function hullOf(p) {
  const out = [], v = p.map((a) => new THREE.Vector3(...a)), n = new THREE.Vector3(), b = new THREE.Vector3(); for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) for (let k = j + 1; k < v.length; k++) { n.subVectors(v[j], v[i]).cross(b.subVectors(v[k], v[i])); let up = 0, down = 0; for (let q = 0; q < v.length; q++) { if (q === i || q === j || q === k) continue; b.subVectors(v[q], v[i]).dot(n) > 0 ? up++ : down++; } if (up && down) continue; const t = up ? [i, k, j] : [i, j, k]; for (const q of t) out.push(...p[q]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.computeVertexNormals(); return g;
}
const rubbleLook = () => rubbleLook.m ||= material('rubble', { roughness: .95 }, { vpars: 'varying vec3 vL; varying vec3 vS;', vertex: { project_vertex: 'vS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vL = position*vS + instanceMatrix[3].xyz*0. + float(gl_InstanceID)*.37;' },
  fragment: { clipping_planes_pars_fragment: 'varying vec3 vL; varying vec3 vS;', color_fragment: 'vec4 gr = texture2D(cStone, vL.xy*1.3 + vL.zz*.7); diffuseColor.rgb = pow(vColor.rgb, vec3(2.2))*(.55 + .75*gr.b);' } });

export class Breaks extends THREE.Group {
  constructor(world, physics, q) {
    super(); this.w = world; world.breaks = this; this.ph = physics; this.list = []; this.events = []; this.todo = new Set(); this.rubble = new Rubble(physics, q.steps > 11 ? 320 : q.steps > 6 ? 240 : q.steps ? 160 : 90); this.most = q.steps > 6 ? 70 : 40; this.add(this.rubble); this.n = 0;
    const map = this.map = new THREE.DataTexture(new Uint8Array(ROW * ROW * 2).fill(255), ROW, ROW, THREE.RGFormat, THREE.UnsignedByteType); map.minFilter = map.magFilter = THREE.LinearFilter; map.needsUpdate = true; CITY.cHoleMap.value = map; CITY.cHoles.value = 0;
    this.mat = material('broken', { roughness: .95, flatShading: true, side: THREE.DoubleSide }, { vpars: 'attribute vec4 ink; varying vec4 vI; varying vec3 vP;', vertex: { project_vertex: 'vI = ink; vP = position;' }, fragment: { clipping_planes_pars_fragment: LOOKP, map_fragment: LOOK, roughnessmap_fragment: 'roughnessFactor = rough;', normal_fragment_maps: 'gAO = ao; gSunK = sunk;', emissivemap_fragment: 'totalEmissiveRadiance += emit;' } });
  }
  // what stands at a point of a wall: { style, colour, seed, glass }
  skin(s, t) {
    const C = this.w.C; if (s[5] >= 0) { const o = s[5] * 11, { bb } = C.A, st = bb[o + 5], f = C.fronts?.get?.(s[5])?.get(s[6]), u = f?.units.find((v) => t >= v.a && t <= v.a + v.w); if (st > 6) return null; const garage = u?.kind === KIND.GARAGE; return { st: garage ? 13 : u && !BLANK.has(u.kind) ? 'glass' : st, colour: bb[o + 7] || PAL[st][bb[o + 9] % PAL[st].length], seed: bb[o + 9] & 255, shop: !!u && !garage, top: f && u ? f.top : bb[o + 4] / 10 }; }
    if (!s[6]) return null; const st = s[6] >>> 24; return STYLE[st] ? { st, colour: s[6] & 0xffffff, seed: s[7], shop: st === 12, top: 1e9 } : null;
  }
  // a car's round part at cx, cz touches wall s; the wall's way out is nx, nz. True: the wall gives way here and the car goes on, slower
  meet(s, body, x, z, nx, nz) {
    if (s[5] === undefined) return false; const rx = x - body.x, rz = z - body.z, v = -((body.vx + body.r * rz) * nx + (body.vz - body.r * rx) * nz); if (v < 2.2) return false;
    const [ax, az, bx, bz] = s, l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l, t = (x - ax) * dx + (z - az) * dz; if (s[4]) return s[6] >>> 24 === 15 && this.fence(s, body, x, z, nx, nz, v, l, dx, dz); const out = nx * dz - nz * dx; if (l < .8 || Math.abs(out) < .8) return false; const skin = this.skin(s, t); if (!skin) return false;
    // brick shows through the paint only where the wall's shader draws brick; the same sums as there
    const sd = skin.seed / 255, s2 = frac(sd * 7.31), s4 = frac(sd * 29.3), [r, , b] = rgb(skin.colour), warm = (r / 255) ** 2.2 / Math.max(1e-4, (b / 255) ** 2.2), home = skin.st === 8 || skin.st === 11, red = skin.st === 3 || skin.st === 6 && (s[5] >= 0 ? s4 > .55 && warm > 1.6 : s4 < .5 && warm > 1.25) || (home || skin.st === 12) && s4 < .5 && warm > 1.25, boards = skin.st === 8 && !red && s2 < .62;
    let [kind, tough, layers] = STYLE[skin.st]; if (red) { kind = 'brick'; layers = home ? [null, null, PLASTER] : [null, null, PLASTER]; } else if (boards) { kind = 'board'; tough = 7.5; layers = [null, WOOL, PLASTER]; }
    let W = this.list.find((o) => o.s === s && !o.panels && Math.abs(t - o.u0 - o.wide / 2) < o.wide / 2 - 1.6 && o.block.kind === kind); const heavy = body.k.M > 1e6 ? 0 : body.k.M; if (!heavy) return false; tough *= Math.sqrt(1700 / heavy) * (1 - .2 * Math.min(3, W?.hits || 0));
    const half = body.half + .35, room = l - .5 >= half * 2, through = v >= tough && room && (out > 0 || W?.room) || W?.gaps.some(([a, b]) => t > a - .4 && t < b + .4) && v > tough * .5; if (!through && W && this.n - W.last < 8) return false;
    if (!W) W = this.begin(s, t, l, dx, dz, kind, layers, skin, body.y); W.hits += Math.min(1, v / tough); W.last = this.n; const u = t - W.u0, y = W.floor + .62 - W.y0, keep = (a) => a + W.u0 > .22 && a + W.u0 < l - .22;
    const pane = kind === 'glass' ? .55 : 0, ball = through ? { u, v: y + .1 + pane, w: .1, ru: half + .15 + pane + Math.min(.9, (v - tough) * .06), rv: 1.25 + pane + Math.min(.7, (v - tough) * .05), rw: 3 } : kind === 'glass' ? { u, v: y + .3, w: 0, ru: .3 + v * .1, rv: .3 + v * .1, rw: 3 } : { u, v: y, w: 0, ru: .22 + v * .065, rv: .18 + v * .05, rw: .06 + Math.min(.22, v * .02) }, gone = W.block.carve(ball, keep), hurt = through ? Math.sqrt(Math.max(0, v * v - tough * tough)) * .94 : 0;
    this.spill(W, gone, body, v, through, nx, nz); this.todo.add(W); this.events.push({ x, y: W.floor + .8, z, v, through, nx, nz, vx: body.vx, vz: body.vz, colour: rgb(layers[1] ?? skin.colour), glass: skin.st === 'glass', kind, wide: ball.ru }); if (!through) return false;
    const wide = (ball.ru - pane) * .97, a = Math.max(.25, t - wide), e = Math.min(l - .25, t + wide); W.gaps.push([a, e]); this.cut(s); if (!W.room) this.enter(W, l); const dv = v - hurt; body.vx += nx * dv; body.vz += nz * dv; body.hitK = Math.max(body.hitK, dv); body.contact = [x, z, dv]; return true;
  }
  // a length of fence: the whole panel comes down. Panels in one line share a broken place, which has no room and no edge
  fence(s, body, x, z, nx, nz, v, l, dx, dz) {
    const made = s[7] & 7, high = (s[7] >> 3) / 20, tough = [3.5, 3.5, 4.5, 5, 6.5][made] * Math.sqrt(1700 / body.k.M); if (v < tough) return false; const cu = .15;
    let u = 0, W = this.list.find((o) => { if (!o.panels || o.dx * dx + o.dz * dz < .9999) return false; const ex = s[0] - o.p[0], ez = s[1] - o.p[2]; u = ex * dx + ez * dz; return Math.abs(ez * dx - ex * dz) < .05 && u > 0 && u + l < o.wide && Math.abs(body.y - o.floor) < 1; });
    if (!W) { if (this.list.length >= OPEN) this.heal(this.list[0]); const wide = SIDE * cu; u = (wide - l) / 2; W = { s, panels: [], block: new Block('solid'), dx, dz, floor: body.y, wide, gaps: [], hits: 0, last: this.n, p: [s[0] - dx * u, body.y - 1.6, s[1] - dz * u] }; this.list.push(W); }
    W.panels.push(s); s.cut = []; const { f, worn } = W.block; for (let j = 0; j < SIDE; j++) for (let i = Math.round(u / cu); i < Math.round((u + l) / cu); i++) { f[j * SIDE + i] = -1; worn[j * SIDE + i] = 0; } this.stale = true; this.ph.changed(x, z, 2);
    const R = Math.random, r = () => R() - .5, q = [0, Math.sin(-Math.atan2(dz, dx) / 2), 0, Math.cos(-Math.atan2(dz, dx) / 2)], put = (size, a, y, tone, den) => { const X = s[0] + dx * a, Z = s[1] + dz * a, near = Math.exp(-(((a - ((x - s[0]) * dx + (z - s[1]) * dz)) / 1.1) ** 2)); this.rubble.throw(size, rgb(s[6]).map((c) => c / 255 * tone), [X, this.w.floor(X, Z, body.y) + y, Z], q, [body.vx * (.15 + near * .75) + r(), .3 + R() * 2 * near, body.vz * (.15 + near * .75) + r()], [-dx * 2 * near * Math.sign(nz * dx - nx * dz) + r() * 3, r() * 3, -dz * 2 * near + r() * 3], den); };
    if (made === 4) for (let i = 0; i < 22; i++) put(i % 5 ? [.22, .08, .1] : [.5, .3, .11], R() * l, .1 + R() * high * .8, .8 + R() * .4, 1800); else if (made === 2) for (let i = 0; i < 3; i++) put([l / 3 - .02, high, .02], l * (i + .5) / 3, high / 2 + .05, 1, 900); else { for (const y of [.25, .8]) put([l, .07, .04], l / 2, high * y + .05, .8, 600); for (let i = 0, n = made === 3 ? 10 : 12; i < n; i++) put([made === 3 ? .03 : .1, high * (R() < .3 ? .6 : 1), made === 3 ? .03 : .02], l * (i + .5) / n, high / 2 + .08, .7 + R() * .5, made === 3 ? 2700 : 600); }
    const dv = Math.min(v * .4, tough * .35 + .3); body.vx += nx * dv; body.vz += nz * dv; body.hitK = Math.max(body.hitK, dv); body.contact = [x, z, dv]; this.events.push({ x, y: body.y + .7, z, v: v * .6, through: false, wood: made < 2, colour: rgb(s[6]), metal: made === 2 || made === 3, nx, nz, vx: body.vx, vz: body.vz, wide: 1.2 }); return true;
  }
  begin(s, t, l, dx, dz, kind, layers, skin, y) {
    if (this.list.length >= OPEN) this.heal(this.list[0]); const [ax, az] = s, ix = dx * t + ax, iz = dz * t + az, floor = this.w.floor(ix + dz * .6, iz - dx * .6, y), block = new Block(kind), [cu, cv, cw] = block.K.cell, wide = SIDE * cu, shift = kind === 'brick' ? .443 * .23 - skin.seed / 255 * 37 : 0; let u0 = t - wide / 2, y0 = floor - .3;
    // the voxels lie on the bricks one sees: their courses and joints are those of the photo in buildings.js
    if (kind === 'brick') { const n = Math.round((u0 - shift) / cu), m = Math.floor(y0 / cv + .13); u0 = shift + n * cu; y0 = (m - .13) * cv; block.odd = Math.abs(n + m) % 2; } const p = [ax + dx * u0, y0, az + dz * u0], W = { s, block, layers, skin, u0, y0, wide, floor, dx, dz, p, gaps: [], hits: 0, last: -99, mesh: null, id: this.n };
    this.list.push(W); return W;
  }
  // the pieces that came out, thrown the way the car was going
  spill(W, gone, body, v, through, nx, nz) {
    const { K, kind } = W.block, own = W.skin.colour, vx = body.vx, vz = body.vz, sp = Math.hypot(vx, vz), R = Math.random, r = () => R() - .5, q = [0, Math.sin(-Math.atan2(W.dz, W.dx) / 2), 0, Math.cos(-Math.atan2(W.dz, W.dx) / 2)], at = (g) => [W.p[0] + W.dx * g[0] - W.dz * g[2], W.p[1] + g[1], W.p[2] + W.dz * g[0] + W.dx * g[2]], layer = (g) => W.layers[Math.min(W.layers.length - 1, Math.floor(g[2] / K.cell[2]))] ?? own;
    // a wall that is broken through goes in with the car; what only chips off jumps back at it
    const go = (k = 1) => through ? [vx * (.35 + R() * .55) * k + r() * 3, .5 + R() * 3.2 * k, vz * (.35 + R() * .55) * k + r() * 3] : [nx * (1 + R() * 2.5) + vx * .25 + r() * 2, R() * 2.2, nz * (1 + R() * 2.5) + vz * .25 + r() * 2], spin = () => [r() * 14, r() * 14, r() * 14], n = Math.round(Math.min(this.most, through ? 22 + v * 2.6 : 2 + v * 1.4)), seen = new Set(), pick = gone.length ? Array.from({ length: n * 3 }, () => gone[Math.floor(R() * gone.length)]) : []; let k = 0;
    if (kind === 'glass') { for (let i = 0; i < n; i++) { const g = gone[Math.floor(R() * gone.length)]; if (!g) break; const p = at(g), bar = through && i % 9 === 0; if (p[1] > this.w.floor(p[0], p[2], W.floor) + .1) this.rubble.throw(bar ? [.06, .8 + R() * 1.4, .05] : [.08 + R() ** 2 * .5, .08 + R() ** 2 * .6, .02], bar ? [.16, .17, .18] : [.62, .78, .74], p, q, go(), spin(), 2400); } return; }
    for (const g of pick) { if (k >= n) break; const id = kind === 'brick' ? `${g[3]},${g[4]},${Math.floor(g[2] / .11)}` : g; if (kind === 'brick' && seen.has(id)) continue; seen.add(id); const c = layer(g), tone = shade(c, .75 + R() * .5).map((a) => a / 255), p = at(g), big = through && k % 6 === 0; if (p[1] < this.w.floor(p[0], p[2], W.floor) + .08) continue; k++;
      if (kind === 'brick' && c === own) big ? this.rubble.throw([.35 + R() * .35, .25 + R() * .25, .11], tone, p, q, go(.8), spin(), 1700) : this.rubble.throw([.22, .08, .1], tone, p, q, go(), spin(), 1800); else if (kind === 'board') g[2] < .05 ? this.rubble.throw([.5 + R() * .9, .16, .02], tone, p, q, go(), spin(), 600) : k % 3 ? this.rubble.throw([.3 + R() * .5, .3 + R() * .5, .02], shade(PLASTER, .8 + R() * .2).map((a) => a / 255), p, q, go(), spin(), 750) : this.rubble.throw([.08, .8 + R() * .8, .04], shade(TIMBER, .8 + R() * .3).map((a) => a / 255), p, q, go(), spin(), 550);
      else if (kind === 'sheet') this.rubble.throw([.3 + R() * .5, .5 + R() * .9, .02], tone, p, q, go(), spin(), 900); else c === PLASTER ? this.rubble.throw([.25 + R() * .4, .25 + R() * .4, .02], tone, p, q, go(), spin(), 750) : this.rubble.throw(big ? .5 + R() * .35 : .1 + R() ** 2 * .35, tone, p, q, go(big ? .7 : 1), spin(), 2100); }
  }
  // what is left of the wall for cars and rubble: the stretches between the gaps
  cut(s) { const all = this.list.filter((o) => o.s === s).flatMap((o) => o.gaps).sort((a, b) => a[0] - b[0]), [ax, az, bx, bz] = s, l = Math.hypot(bx - ax, bz - az), at = (t) => [ax + (bx - ax) * t / l, az + (bz - az) * t / l], out = []; let t = 0; for (const [a, b] of [...all, [l, l]]) { if (a - t > .1) out.push([...at(t), ...at(a), true]); t = Math.max(t, b); } s.cut = all.length ? out : undefined; for (const [a, b] of all.slice(-1)) this.ph.changed(...at((a + b) / 2)); }
  // the room behind: as wide as the block of voxels, as deep as the building allows, solid all round
  enter(W, l) {
    const { w } = this, u0 = Math.max(W.u0 + .02, .3), u1 = Math.min(W.u0 + W.wide - .02, l - .3), at = (u, d) => [W.s[0] + W.dx * u - W.dz * d, W.s[1] + W.dz * u + W.dx * d]; let deep = 6.5; for (const u of [u0 + .3, (u0 + u1) / 2, u1 - .3]) deep = Math.min(deep, this.reach(...at(u, .05), -W.dz, W.dx, 7) - .35); deep = Math.max(1.6, deep);
    const A = at(u0, .35), B = at(u1, .35), D = at(u1, deep), E = at(u0, deep), log = []; for (const [p, q] of [[A, E], [E, D], [D, B]]) w.lay(w.walls, ...p, ...q, 16, [...p, ...q, true], log); w.more.set('room' + W.id, log); W.room = { u0: u0 - W.u0, u1: u1 - W.u0, deep, high: Math.min(W.skin.shop ? 3.3 : 2.7, W.skin.top - W.floor - .15) }; this.ph.changed(...at((u0 + u1) / 2, deep / 2), 7);
    // things that stood in there
    const R = rng(W.id * 7 + 3), yaw = Math.atan2(-W.dz, W.dx) + Math.PI, q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], put = (size, c, u, d, y, den) => { const p = at(W.u0 + u, d); this.rubble.throw(size, rgb(c).map((a) => a / 255), [p[0], w.floor(...p, W.floor) + y + size[1] / 2 + .02, p[1]], q, [0, 0, 0], [0, 0, 0], den); }, { u0: a, u1: b } = W.room, span = b - a; if (span < 2.5 || deep < 2.5) return;
    if (W.skin.shop) for (let k = 0; k < 3; k++) { const u = a + span * (.2 + .3 * k), d = deep * (.55 + .2 * (k & 1)); put([1.1, .9, .5], [0x9a7448, 0xd9d6ce, 0x5d5148][k], u, d, 0, 180); for (let i = 0; i < 3; i++) put([.22 + R() * .12, .2 + R() * .14, .22], [0xb03a2e, 0x2f6b9a, 0xd8b23a, 0x3f7d4f, 0xe2ddd2][R() * 5 | 0], u - .35 + i * .35, d, .92, 120); }
    else { put([1.7, .42, .8], [0x6b7078, 0x7d5a4a, 0x4f5b52][R() * 3 | 0], a + span * .5, deep - .75, 0, 70); put([1, .4, .55], 0x9a7448, a + span * .5, deep * .5, 0, 160); put([.7, 1.6, .32], 0x8a6a45, a + .55, deep - .5, 0, 160); put([1.1, .62, .06], 0x15171a, a + span * .78, deep - .4, .1, 200); }
  }
  // how far one can go inside a building before leaving it through another wall
  reach(x, z, dx, dz, far) { let best = far; for (let i = Math.floor((Math.min(x, x + dx * far)) / 16); i <= Math.floor(Math.max(x, x + dx * far) / 16); i++) for (let j = Math.floor(Math.min(z, z + dz * far) / 16); j <= Math.floor(Math.max(z, z + dz * far) / 16); j++) for (const s of this.w.walls.get(i * 8192 + j) || []) { if (s[4]) continue; const ex = s[2] - s[0], ez = s[3] - s[1], k = dx * ez - dz * ex; if (k <= 1e-6) continue; const t = ((s[0] - x) * ez - (s[1] - z) * ex) / k, u = ((s[0] - x) * dz - (s[1] - z) * dx) / k; if (t > .2 && t < best && u > 0 && u < 1) best = t; } return best; }
  build(W) {
    const { block, room } = W, { kind } = block, pos = [], ink = [], own = W.skin.colour, L = block.K.deep, quad = (c, col, k) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...c[i]); ink.push(...col, k); } }, S = rng(W.id * 3 + 1), paint = [0xe6e1d5, 0xd9dde0, 0xe9dcc3, 0xcfd8cc, 0xe4d3cb][S() * 5 | 0], inner = W.skin.st === 7 || W.skin.st === 13 ? 0x8b8f90 : paint;
    block.mesh((c, layer, id) => layer === L ? quad(c, rgb(inner), kind === 'glass' ? 4 : 1) : quad(c, shade(W.layers[Math.min(layer, W.layers.length - 1)] ?? own, .7 + (id || .5) * .5), 0), room ? room.high + W.floor - W.y0 : 0);
    if (room) { const { u0: a, u1: b, deep, high } = room, z0 = L * block.K.cell[2], y0 = W.floor - W.y0, y1 = y0 + high, n = 8, C = this.w, g = (u, d) => C.floor(W.p[0] + W.dx * u - W.dz * d, W.p[2] + W.dz * u + W.dx * d, W.floor) - W.y0 + .025, wall = rgb(inner), floor = rgb(W.skin.st === 7 || W.skin.st === 13 ? 0x8a8884 : W.skin.shop ? 0xb9b2a5 : 0x94693f), low = Math.min(...[[a, 0], [b, 0], [a, deep], [b, deep]].map((p) => g(...p))) - .1;
      quad([[a, low, deep], [b, low, deep], [b, y1, deep], [a, y1, deep]], wall, 1); quad([[a, low, z0], [a, low, deep], [a, y1, deep], [a, y1, z0]], wall, 1); quad([[b, low, z0], [b, low, deep], [b, y1, deep], [b, y1, z0]], wall, 1); quad([[a, y1, z0 - .02], [b, y1, z0 - .02], [b, y1, deep], [a, y1, deep]], rgb(0xe8e6e0), 3); const up = Math.min(SIDE * block.K.cell[1], W.skin.top - W.y0), zu = z0 + .45; if (up > y1) quad([[a, y1, zu], [b, y1, zu], [b, up, zu], [a, up, zu]], wall, 1);      // above the ceiling: no view into nothing
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const u = a + (b - a) * i / n, U = a + (b - a) * (i + 1) / n, d = deep * j / n, D = deep * (j + 1) / n; quad([[u, g(u, d), d], [U, g(U, d), d], [U, g(U, D), D], [u, g(u, D), D]], floor, 2); } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('ink', new THREE.BufferAttribute(new Uint8Array(ink), 4)); geo.computeBoundingSphere(); if (W.mesh) { W.mesh.geometry.dispose(); W.mesh.geometry = geo; return; }
    const m = W.mesh = new THREE.Mesh(geo, this.mat); m.matrixAutoUpdate = false; m.matrix.set(W.dx, 0, -W.dz, W.p[0], 0, 1, 0, W.p[1], W.dz, 0, W.dx, W.p[2], 0, 0, 0, 1); m.matrixWorldNeedsUpdate = true; m.receiveShadow = true; this.add(m);
  }
  heal(W) { this.list.splice(this.list.indexOf(W), 1); this.todo.delete(W); if (W.mesh) { W.mesh.removeFromParent(); W.mesh.geometry.dispose(); } if (W.room) this.w.mow('room' + W.id); if (W.panels) for (const s of W.panels) s.cut = undefined; else this.cut(W.s); this.stale = true; }
  step(me) {
    this.n++; for (let i = this.list.length - 1; i >= 0; i--) if (Math.hypot(this.list[i].p[0] - me.x, this.list[i].p[2] - me.z) > FAR) this.heal(this.list[i]); for (const W of this.todo) { this.build(W); this.stale = true; } this.todo.clear(); this.rubble.step(me);
    if (this.stale) { this.stale = false; this.list.forEach((W, i) => { const { piece } = W.block.K, cell = W.panels ? [.15, .15] : W.block.K.cell; W.block.mask(this.map.image.data, ((i >> 2) * SIDE * ROW + (i & 3) * SIDE) * 2, ROW); CITY.cHoleA.value[i].set(...W.p, piece || W.panels ? 1 : 0); CITY.cHoleB.value[i].set(W.dx, W.dz, cell[0], cell[1]); }); this.map.needsUpdate = true; CITY.cHoles.value = this.list.length; }
  }
}
const LOOKP = 'varying vec4 vI; varying vec3 vP;', LOOK = /* glsl */`
  int kd = int(vI.w + .5); vec3 nn = abs(normalize(cross(dFdx(vP), dFdy(vP)))), c = pow(vI.rgb/255., vec3(2.2)); vec2 uv = nn.z > max(nn.x, nn.y) ? vP.xy : nn.x > nn.y ? vP.zy : vP.xz; vec4 g = texture2D(cStone, uv/1.3), n = texture2D(cNoise, uv/5.); float rough = .95, inside = smoothstep(.1, .45, vP.z), ao = 1., sunk = 1. - inside, pxm = length(fwidth(uv)); vec3 emit = vec3(0.);
  ao = mix(.9, .62*exp(-vP.z*.24) + .08, inside);
  if(kd == 0) c *= .5 + .8*g.b;
  else if(kd == 1){ c *= .86 + .2*n.r; float s = vP.y - .3; if(s < .14) c = vec3(.62,.6,.56)*(s > .12 ? .5 : 1.); if(nn.z > .7){ float x = fract(vP.x/3.4 + .2)*3.4; if(x < .92 && s < 2.12) c = mix(vec3(.55,.52,.46), vec3(.16), step(.86, max(abs(x/.92 - .5)*2., 0.))*.5); else if(x > 1.7 && x < 2.6 && s > 1.25 && s < 1.9) c = min(min(x - 1.7, 2.6 - x), min(s - 1.25, 1.9 - s)) < .05 ? vec3(.05) : mix(vec3(.12,.2,.26), vec3(.45,.38,.24), n.g); } }
  else if(kd == 2){ float b = fract(vP.x/.14), id = h11(floor(vP.x/.14) + floor((vP.z + h11(floor(vP.x/.14))*2.)/1.8)*17.); c *= (.72 + .45*id)*(.8 + .35*g.b)*(1. - .5*smoothstep(.05, .0, min(b, 1. - b))*clamp(.03/pxm, 0., 1.)); rough = .55; }
  else if(kd == 4){ c = vec3(.02); rough = .15; emit = cSkyCol*(1. - cNight)*.55 + vec3(.05,.045,.035)*cNight; }
  else { vec2 q = abs(fract(vP.xz/vec2(2.4, 2.)) - .5); float lamp = step(q.x, .16)*step(q.y, .05); emit = lamp*vec3(1.,.93,.8)*mix(.5, 2.2, cNight); }
  if(kd != 4) emit += c*inside*vec3(1.,.82,.6)*mix(.03, .30, cNight)*(kd == 3 ? .5 : 1.);
  diffuseColor.rgb = max(c, vec3(.004));
`;
