// Khronos "Car Concept" (Darmstadt Graphics Group, CC BY 4.0) -> drive/assets/car.glb
//   node car.mjs <CarConcept.gltf> <out.glb>        needs @gltf-transform/*, meshoptimizer, sharp
// Fewer triangles, mirrored to right-hand drive, no logos, plain blended glass.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, prune, dedup, quantize, meshopt, textureCompress, unpartition } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const [src, out] = process.argv.slice(2);
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const root = doc.getRoot();
for (const e of root.listExtensionsUsed()) if (/variants|iridescence|transmission/.test(e.extensionName)) e.dispose();
for (const n of root.listNodes()) if (/License|Emblem|Floormats|PedalAccelArm|PedalBrakeArm/.test(n.getName())) n.setMesh(null);
root.listMaterials().forEach((m, i) => {
  if (!m.getName()) m.setName('Black' + i);
  if (m.getName() === 'Glass') m.setAlphaMode('BLEND').setBaseColorFactor([0.02, 0.025, 0.03, 0.45]).setRoughnessFactor(0.03);
  if (/Hardware|Black/.test(m.getName())) m.setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]);
});
// mirror x: positions, normals, tangents, node translations; then flip the winding
for (const m of root.listMaterials()) for (const s of ['BaseColor', 'Normal', 'MetallicRoughness', 'Emissive', 'Occlusion']) {
  const t = m[`get${s}Texture`](); if (t && /Khronos/.test(t.getURI() + t.getName())) m[`set${s}Texture`](null);
}
const done = new Set();
for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
  for (const s of ['POSITION', 'NORMAL', 'TANGENT']) {
    const a = p.getAttribute(s); if (!a || done.has(a)) continue; done.add(a);
    const v = []; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); v[0] = -v[0]; if (s === 'TANGENT') v[3] = -v[3]; a.setElement(i, v); }
  }
  const ix = p.getIndices(); if (done.has(ix)) continue; done.add(ix);
  const arr = ix.getArray(); for (let i = 0; i < arr.length; i += 3) [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
}
for (const n of root.listNodes()) n.setMatrix(n.getMatrix().map((v, i) => ((i % 4 === 0) !== (i < 4) ? -v : v))); // S·M·S
await doc.transform(prune(), dedup(), weld(),
  simplify({ simplifier: MeshoptSimplifier, ratio: 0.24, error: 0.0022 }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }),
  prune(), unpartition(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
let tris = 0; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices().getCount() / 3;
await io.write(out, doc);
console.log('triangles', tris, 'textures', root.listTextures().map((t) => t.getName() || t.getURI()).join(' '));
