// Real cars, shared on Sketchfab under CC BY 4.0 -> drive/assets/cars/<id>.glb
//   node realcars.mjs <folder with the original .glb files> <drive folder> [id …]      needs @gltf-transform/*, meshoptimizer, sharp
// The originals are one lump per material. This splits them into connected pieces, turns the car to +z forward at its true length
// with the origin at its balance point, gives each wheel, caliper and the steering wheel its own node, moves the cabin to right-hand
// drive (the Mercedes has none, so what floats inside it goes and its glass is dark), drops the number plates (the game makes its own), renames the materials to what js/car.js looks for, and thins the mesh.
import { mkdirSync, statSync } from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsClearcoat } from '@gltf-transform/extensions';
import { weld, simplifyPrimitive, prune, dedup, meshopt, textureCompress, unpartition } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

// what each material is made of: colour, metal, roughness, opacity
const MAT = {
  Paint: [[.8, .8, .8], 0, .4], Roof: [[.78, .78, .76], 0, .25], Black: [[.018, .018, .02], 0, .35], 'Black gloss': [[.01, .01, .012], .2, .1], 'Black chrome': [[.05, .05, .055], .9, .22], Chrome: [[.72, .72, .73], 1, .12], Accent: [[.03, .24, .53], 0, .3], Red: [[.5, .01, .01], 0, .3], Badge: [[1, 1, 1], 0, .3],
  Tail: [[.2, .004, .004], 0, .15], Brakelight: [[.6, .02, .01], 0, .25], Headlight: [[.75, .75, .75], .3, .15], Reverse: [[.7, .7, .7], .3, .2], 'Lamp chrome': [[.42, .42, .44], .9, .2], 'Lamp glass': [[.02, .02, .025], 0, .03, .22], 'Lamp red': [[.5, .005, .005], 0, .05, .55], Glass: [[.02, .025, .03], 0, .03, .5], 'Glass dark': [[.012, .014, .017], 0, .03, .94], Mirror: [[.6, .6, .6], 1, .1], 'Interior mirror': [[.5, .5, .5], 1, .12],
  Rim: [[.66, .66, .68], 1, .28], 'Rim black': [[.02, .02, .022], .3, .25], Tire: [[.03, .03, .032], 0, .92], Disc: [[.55, .55, .56], 1, .38], Caliper: [[.2, .2, .2], .3, .45], Interior: [[.045, .045, .048], 0, .75], 'Interior trim': [[.3, .3, .31], .9, .35] };
const SMOOTH = /Paint|Roof|lass|Chrome/;                              // big shiny panels show every lost triangle, so they keep them all
const TONI = [[/License_Plate/, null], [/Alphine|Pebble/, 'Paint'], [/BlackChrome/, 'Black chrome'], [/Chrome/, 'Chrome'], [/BlueAccents/, 'Accent'], [/Rims1/, 'Rim'], [/Rims2/, 'Rim black'], [/DarkRed/, 'Tail'], [/LightsGlass/, 'Lamp glass'], [/Windows$/, 'Glass'], [/Reflectors|RedMain|Red1/, 'Brakelight'], [/RedBadge/, 'Red'], [/DRLs/, (c) => c.z > 0 ? 'Headlight' : 'Reverse'], [/Mirrors/, 'Mirror'], [/Tires/, 'Tire', 1], [/BrakeRotors1/, 'Disc', 1], [/BrakeRotors2/, 'Rim black'], [/Calipers/, 'Caliper'], [/Interior/, 'Interior'], [/BMWBadge/, 'Badge', 1], [/./, 'Black']];
const CARS = {
  i4: { src: 'bmwi4', len: 4.783, front: .55, rules: TONI, tris: .5, swap: /Interior/, wheel: [.2, .735, .32, .6, 1.09, .505] },
  q4: { src: 'q4etron', len: 4.588, front: .51, rules: TONI, tris: .5, swap: /Interior/, wheel: [.15, .785, .35, .59, 1.19, .562] },
  eqe: { src: 'eqe', len: 4.964, back: 1, front: .52, tris: .2, hollow: 1, rules: [[/material-a0/, (c) => c.wheel ? 'Rim' : c.z > 1.5 && Math.abs(c.x) < .1 ? 'Chrome' : 'Black gloss'], [/Burnished/, 'Paint'], [/Matte_Brass/, 'Lamp chrome'], [/Matte_Blue/, 'Headlight'], [/Burgundy/, 'Brakelight'], [/Light_Gray_Transparent/, 'Lamp red'], [/Gray_Glass/, 'Lamp glass'], [/Clear_Glass/, (c) => c.z > 1.7 ? 'Lamp glass' : 'Glass dark'], [/Satin_Chrome|-Gray_Opaque/, (c) => c.wheel ? 'Rim' : 'Chrome'], [/./, (c) => c.wheel ? 'Tire' : 'Black']] },
  cooper: { src: 'minicoopers', len: 3.85, back: 1, front: .39, tris: 1, swap: /[Bb]aked_(?!Emblema|Nomera)|Salon/, wheel: [.14, .685, .06, .52, 1.06, .25], rules: [[/Nomera|baked__|02___/, null], [/Kuzov_Main/, 'Paint'], [/Kuzov_potolok/, 'Roof'], [/Kuzov_black|PANARAMA/, 'Black gloss'], [/Koleso_mat_Base/, 'Rim black'], [/Koles_mat_Spec/, 'Rim'], [/support/, 'Caliper'], [/tormoz/, 'Disc'], [/Tire/, 'Tire'], [/Railing/, 'Chrome'], [/Emblema/, 'Badge', 1], [/[Bb]aked_/, 'Interior', 2], [/Salon|Holes/, 'Interior'], [/Glass_Windows/, 'Glass'], [/Glass_backlights$/, 'Lamp red'], [/Glass_|Front_lights_Spec/, 'Lamp glass'], [/emissive/, 'Brakelight'], [/Logo_Rot/, 'Red'], [/Mirrors/, 'Mirror'], [/front_lights_mat/, (c) => { const h = c.hi[1] - c.lo[1]; return h > .07 && h < .12 ? 'Headlight' : 'Black'; }], [/./, 'Black']] },
};

const [from, drive, ...only] = process.argv.slice(2);
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready, MeshoptDecoder.ready]); mkdirSync(`${drive}/assets/cars`, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
for (const id of only.length ? only : Object.keys(CARS)) {
  const K = CARS[id], doc = await io.read(`${from}/${K.src}.glb`), P = [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], turn = (q) => K.back ? [q[2], q[1], -q[0]] : q;
  // every primitive in world space, facing +z
  for (const n of doc.getRoot().listNodes()) for (const p of n.getMesh()?.listPrimitives() || []) {
    const w = n.getWorldMatrix(), size = [0, 4, 8].map((k) => Math.hypot(w[k], w[k + 1], w[k + 2])); if (Math.max(...size) > Math.min(...size) * 1.001) throw new Error(`${id}: ${n.getName()} is stretched, its normals would be wrong`);
    const a = p.getAttribute('POSITION'), b = p.getAttribute('NORMAL'), uv = p.getAttribute('TEXCOORD_0'), c = a.getCount(), v = [], pos = new Float32Array(c * 3), nor = new Float32Array(c * 3), tex = new Float32Array(c * 2), rot = (x, t) => turn([0, 1, 2].map((k) => w[k] * x[0] + w[4 + k] * x[1] + w[8 + k] * x[2] + t * w[12 + k]));
    for (let i = 0; i < c; i++) { const q = rot(a.getElement(i, v), 1); pos.set(q, i * 3); q.forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); }); const m = rot(b.getElement(i, v), 0), l = Math.hypot(...m) || 1; nor.set(m.map((x) => x / l), i * 3); if (uv) tex.set(uv.getElement(i, []), i * 2); }
    P.push({ pos, nor, tex, ix: p.getIndices()?.getArray() || Uint32Array.from({ length: c }, (_, i) => i), mat: p.getMaterial() });
  }
  // split into connected pieces
  const s = K.len / (hi[2] - lo[2]), mid = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2], pieces = [];
  for (const p of P) {
    const N = p.pos.length / 3, up = Int32Array.from({ length: N }, (_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, same = new Map(), by = new Map();
    for (let i = 0; i < N; i++) { for (let k = 0; k < 3; k++) p.pos[i * 3 + k] = (p.pos[i * 3 + k] - mid[k]) * s; const key = [0, 1, 2].map((k) => Math.round(p.pos[i * 3 + k] * 5000)).join(), j = same.get(key); if (j === undefined) same.set(key, i); else up[top(i)] = top(j); }
    for (let i = 0; i < p.ix.length; i += 3) { up[top(p.ix[i])] = top(p.ix[i + 1]); up[top(p.ix[i + 2])] = top(p.ix[i + 1]); }
    for (let i = 0; i < p.ix.length; i += 3) { const r = top(p.ix[i]); let c = by.get(r); if (!c) by.set(r, c = { p, t: [], lo: [9, 9, 9], hi: [-9, -9, -9], src: p.mat.getName() }); for (let k = 0; k < 3; k++) { const j = p.ix[i + k]; c.t.push(j); for (let q = 0; q < 3; q++) { c.lo[q] = Math.min(c.lo[q], p.pos[j * 3 + q]); c.hi[q] = Math.max(c.hi[q], p.pos[j * 3 + q]); } } }
    for (const c of by.values()) { [c.x, c.y, c.z] = c.lo.map((l, i) => (l + c.hi[i]) / 2); pieces.push(c); }
  }
  // the wheels: something round and upright near each corner, then all that sits inside it
  const round = pieces.filter((c) => { const h = c.hi[1] - c.lo[1], d = c.hi[2] - c.lo[2]; return h > .58 && h < .85 && c.lo[1] < .02 && Math.abs(h - d) < .02 && c.hi[0] - c.lo[0] < .4; });
  const W = [['FrontL', 1, 1], ['FrontR', -1, 1], ['RearL', 1, -1], ['RearR', -1, -1]].map(([n, sx, sz]) => { const t = round.filter((c) => c.x * sx > 0 && c.z * sz > 0), a = Math.min(...t.map((c) => c.lo[0])), b = Math.max(...t.map((c) => c.hi[0])), r = Math.max(...t.map((c) => c.hi[1] - c.lo[1])) / 2; return { n: 'Wheel' + n, r, a, b, x: (a + b) / 2, y: r, z: t[0].z }; });
  for (const w of W) for (const c of pieces) if (!/UnderCarrier/.test(c.src) && c.x > w.a - .02 && c.x < w.b + .02 && Math.max(c.hi[1] - w.y, w.y - c.lo[1], c.hi[2] - w.z, w.z - c.lo[2]) < w.r * 1.03) c.wheel = w;
  const base = W[0].z - W[2].z, A = base * K.front, dz = A - W[0].z, plates = pieces.filter((c) => /License_Plate|Nomera/.test(c.src));
  // steering wheel: the pieces inside its box; its shaft is square to the ring
  let shaft = null; if (K.wheel) { const g = pieces.filter((c) => !c.wheel && c.lo.every((x, i) => x >= K.wheel[i]) && c.hi.every((x, i) => x <= K.wheel[i + 3])), ring = g.reduce((a, c) => c.hi[1] - c.lo[1] > a.hi[1] - a.lo[1] ? c : a); let yy = 0, zz = 0, yz = 0; for (const j of ring.t) { const y = ring.p.pos[j * 3 + 1] - ring.y, z = ring.p.pos[j * 3 + 2] - ring.z; yy += y * y; zz += z * z; yz += y * z; } const lean = .5 * Math.atan2(2 * yz, yy - zz); for (const c of g) c.rim = true; shaft = { x: ring.x, y: ring.y, z: ring.z, lean, n: g.length }; }

  // build the new file
  const out = new Document(), buf = out.createBuffer(), scene = out.createScene(id), root = out.createNode(id), cc = out.createExtension(KHRMaterialsClearcoat), mats = new Map(), parts = new Map(), img = new Map(); scene.addChild(root); Object.assign(out.getRoot().getAsset(), { copyright: Object.values(doc.getRoot().getAsset().extras || {}).join(' | '), generator: 'drive/tools/realcars.mjs' });
  const material = (name, c, tex) => { const key = tex ? name + c.src : name; let m = mats.get(key); if (m) return m; const [rgb, metal, rough, a = 1] = MAT[name]; m = out.createMaterial(tex === 2 ? `Interior ${c.src}` : name).setBaseColorFactor([...(tex ? [1, 1, 1] : rgb), a]).setMetallicFactor(metal).setRoughnessFactor(tex === 2 ? .55 : rough).setAlphaMode(a < 1 ? 'BLEND' : 'OPAQUE'); if (name === 'Paint') m.setExtension('KHR_materials_clearcoat', cc.createClearcoat().setClearcoatFactor(1)); const t = tex && c.p.mat.getBaseColorTexture(); if (t) { let q = img.get(t); if (!q) img.set(t, q = out.createTexture(c.src).setImage(t.getImage()).setMimeType(t.getMimeType())); m.setBaseColorTexture(q); } mats.set(key, m); return m; };
  const count = {}; for (const c of pieces) {
    let [, name, tex] = K.rules.find(([re]) => re.test(c.src)); if (typeof name === 'function') name = name(c); if (!name) continue;
    const inside = !c.wheel && c.lo[0] > -.72 && c.hi[0] < .72 && c.lo[1] > .4 && c.hi[1] < 1.35 && c.lo[2] > -1.3 && c.hi[2] < .75; if (K.hollow && inside) continue; const swap = K.wheel && !c.wheel && (K.swap.test(c.src) || inside), part = c.rim ? 'InteriorSteeringCylinder' : c.wheel ? c.wheel.n + (name === 'Caliper' ? 'BrakePad' : '') : 'Body'; if (inside && /Chrome|chrome/.test(name)) name = 'Interior trim'; if (name === 'Mirror' && Math.abs(c.x) < .4) name = 'Interior mirror'; if (name === 'Badge' && c.rim) [name, tex] = ['Interior', 2];     // no mud or rain in the cabin
    const mat = material(name, c, tex), key = part + '|' + (tex ? name + c.src : name); let g = parts.get(key); if (!g) parts.set(key, g = { part, mat, tex, p: [], n: [], u: [], i: [], at: new Map() }); const o = c.rim ? [swap ? -shaft.x : shaft.x, shaft.y, shaft.z] : c.wheel ? [c.wheel.x, c.wheel.y, c.wheel.z] : [0, 0, 0], cs = Math.cos(shaft?.lean || 0), sn = Math.sin(shaft?.lean || 0), f = swap ? -1 : 1, tilt = (x, y, z) => c.rim ? [x, y * cs + z * sn, z * cs - y * sn] : [x, y, z];
    let seen = g.at.get(c.p); if (!seen) g.at.set(c.p, seen = new Map());
    const id3 = c.t.map((j) => { let q = seen.get(j); if (q === undefined) { seen.set(j, q = g.p.length / 3); const { pos, nor, tex: t } = c.p; g.p.push(...tilt(pos[j * 3] * f - o[0], pos[j * 3 + 1] - o[1], pos[j * 3 + 2] - o[2])); g.n.push(...tilt(nor[j * 3] * f, nor[j * 3 + 1], nor[j * 3 + 2])); g.u.push(t[j * 2], t[j * 2 + 1]); } return q; });
    for (let i = 0; i < id3.length; i += 3) swap ? g.i.push(id3[i], id3[i + 2], id3[i + 1]) : g.i.push(id3[i], id3[i + 1], id3[i + 2]);
  }
  const nodes = new Map(), node = (n) => { let q = nodes.get(n); if (q) return q; q = out.createNode(n); const w = W.find((w) => w.n === n); if (w) q.setTranslation([w.x, w.y, w.z + dz]); else if (n === 'Body') q.setTranslation([0, 0, dz]); else if (shaft && n.startsWith('Interior')) q.setTranslation([-shaft.x, shaft.y, shaft.z + dz]).setRotation([Math.sin(shaft.lean / 2), 0, 0, Math.cos(shaft.lean / 2)]); (n.endsWith('BrakePad') ? node(n.slice(0, -8)) : root).addChild(q); nodes.set(n, q); return q; };
  for (const g of parts.values()) { const acc = (t, a) => out.createAccessor().setType(t).setArray(a).setBuffer(buf), pr = out.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array(g.p))).setAttribute('NORMAL', acc('VEC3', new Float32Array(g.n))).setIndices(acc('SCALAR', new Uint32Array(g.i))).setMaterial(g.mat); if (g.tex) pr.setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.u))); node(g.part).addChild(out.createNode().setMesh(out.createMesh(g.mat.getName()).addPrimitive(pr))); }
  await out.transform(weld()); if (K.tris < 1) for (const m of out.getRoot().listMeshes()) if (!SMOOTH.test(m.getName())) simplifyPrimitive(m.listPrimitives()[0], { simplifier: MeshoptSimplifier, ratio: K.tris, error: .0004 });
  await out.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 86 }), dedup(), prune(), unpartition(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  let tris = 0; for (const m of out.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const t = p.getIndices().getCount() / 3; tris += t; count[p.getMaterial().getName()] = (count[p.getMaterial().getName()] || 0) + t; }
  await io.write(`${drive}/assets/cars/${id}.glb`, out);
  const f3 = (x) => +x.toFixed(3); console.log(id, (statSync(`${drive}/assets/cars/${id}.glb`).size / 1e6).toFixed(2), 'MB', tris, 'triangles', JSON.stringify(count)); console.log('   ', JSON.stringify({ A: f3(A), B: f3(base - A), rw: f3(W[0].r), track: f3(W[0].x), wide: f3((Math.max(...W.map((w) => w.b)))), nose: f3(K.len / 2 + dz), tail: f3(-K.len / 2 + dz), plates: plates.map((c) => [f3(c.y), f3(c.z + dz)]), steering: shaft && [f3(-shaft.x), f3(shaft.y), f3(shaft.z + dz), f3(shaft.lean), shaft.n], copyright: out.getRoot().getAsset().copyright }));
}
