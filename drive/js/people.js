import * as THREE from 'three';
import { material } from './gpu.js';
import { Falls } from './ragdoll.js';
// Draws the walkers: 16 people, each one instanced draw per level of detail. Their walk, idle and run cycles are bone
// matrices in one texture, blended in the vertex shader, so a crowd costs the CPU almost nothing.
const BONES = /* glsl */`
attribute vec3 aBone, aWei; attribute vec4 aFrame; attribute float aMix; uniform highp sampler2D bones, falls;
#define TF(X) (y < ROWS ? texelFetch(bones, ivec2(X, y), 0) : texelFetch(falls, ivec2(X, y - ROWS), 0))
mat4 bm(float b, float row){ int y = int(row), x = int(b)*3; vec4 a = TF(x), c = TF(x+1), d = TF(x+2); return mat4(a.x,c.x,d.x,0., a.y,c.y,d.y,0., a.z,c.z,d.z,0., a.w,c.w,d.w,1.); }
mat4 pose(float row){ return bm(aBone.x, row)*aWei.x + bm(aBone.y, row)*aWei.y + bm(aBone.z, row)*aWei.z; }
mat4 skin(){ mat4 m = pose(aFrame.x)*(1. - aFrame.z) + pose(aFrame.y)*aFrame.z; if(aMix > .01) m = m*(1. - aMix) + pose(aFrame.w)*aMix; return m; }
`;
export async function loadPeople(load, max, count, world) {
  const [meta, bin, img] = await Promise.all([load('assets/people.json').then((b) => JSON.parse(new TextDecoder().decode(b))), load('assets/people.bin'), load('assets/people.webp').then((b) => createImageBitmap(new Blob([b], { type: 'image/webp' })))]);
  const tex = new THREE.Texture(img); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.needsUpdate = true; tex.onUpdate = () => { img.close?.(); };
  return new People(meta, bin, tex, max, count, world);
}
class People extends THREE.Group {
  constructor(meta, bin, map, max, count, world) {
    super(); this.meta = meta; this.count = count = Math.min(count, meta.people.length); const NB = meta.bones, falls = this.falls = new Falls(meta, bin, world), rows = this.rows = falls.frames * meta.people.length, SKIN = `#define ROWS ${rows}\n` + BONES;
    const bones = new THREE.DataTexture(new Uint16Array(bin, meta.anim[0], meta.anim[1]), NB * 3, rows, THREE.RGBAFormat, THREE.HalfFloatType); bones.needsUpdate = true; this.down = new THREE.DataTexture(falls.data, NB * 3, falls.slots.length, THREE.RGBAFormat, THREE.FloatType); this.down.needsUpdate = true; const U = { bones: { value: bones }, falls: { value: this.down } };
    const mat = material('people', { map, roughness: .78 }, { uniforms: U, vpars: SKIN + 'varying float vH;', vertex: { beginnormal_vertex: 'mat4 sk = skin(); objectNormal = mat3(sk)*objectNormal;', begin_vertex: 'transformed = (sk*vec4(transformed, 1.)).xyz; vH = transformed.y;' },
      fragment: { clipping_planes_pars_fragment: 'varying float vH;', emissivemap_fragment: 'float rim = pow(1. - abs(dot(normalize(vViewPosition), normal)), 3.); totalEmissiveRadiance += diffuseColor.rgb*rim*cSkyCol*.10;' } });
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = SKIN + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (skin()*vec4(transformed, 1.)).xyz;'); };
    const cap = Math.ceil(max / count * 3) + 4; this.cap = cap;
    this.kinds = meta.people.slice(0, count).map((p) => p.lod.map((l, k) => {
      const g = new THREE.BufferGeometry(), A = (T, [o, n]) => new T(bin, o, n); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(A(Int16Array, l.pos), (v) => v / 8000), 3)); g.setAttribute('normal', new THREE.BufferAttribute(A(Int8Array, l.nor), 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(A(Uint16Array, l.uv), 2, true)); g.setAttribute('aBone', new THREE.BufferAttribute(A(Uint8Array, l.bone), 3)); g.setAttribute('aWei', new THREE.BufferAttribute(A(Uint8Array, l.wei), 3, true)); g.setIndex(new THREE.BufferAttribute(A(Uint16Array, l.idx), 1));
      g.setAttribute('aFrame', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4)); g.setAttribute('aMix', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1));
      const m = new THREE.InstancedMesh(g, mat, cap); m.customDepthMaterial = depth; m.castShadow = k < 2; m.receiveShadow = k < 2; m.frustumCulled = false; m.count = 0; this.add(m); return m;
    })); this.near = 0; this.mid = 26; 
  }
  // sees(x, y, z): is that spot on screen? shadow(...): soft contact shadow
  update(list, eye, sees, shadow) {
    for (const k of this.kinds) for (const m of k) m.count = 0; if (this.falls.changed) this.down.needsUpdate = true;
    for (const p of list) {
      const d = Math.hypot(p.x - eye.x, p.z - eye.z); if (d > 14 && !sees(p.x, p.y + 1, p.z)) continue; const m = this.kinds[p.who][d < this.near ? 0 : d < this.mid ? 1 : 2]; if (m.count >= this.cap) continue; const i = m.count++, a = m.instanceMatrix.array, o = i * 16, s = p.size, c = p.rag ? s : Math.cos(p.yaw) * s, n = p.rag ? 0 : Math.sin(p.yaw) * s; a.fill(0, o, o + 16); a[o] = c; a[o + 2] = -n; a[o + 5] = s; a[o + 8] = n; a[o + 10] = c; a[o + 12] = p.x; a[o + 13] = p.y; a[o + 14] = p.z; a[o + 15] = 1;
      const [f0, f1, k] = p.rag ? [this.rows + p.rag.i, this.rows + p.rag.i, 0] : this.falls.row(p.who, p.clip, p.t); m.geometry.attributes.aFrame.setXYZW(i, f0, f1, k, p.mix > .01 ? this.falls.row(p.who, p.was || 0, p.wt || 0)[0] : 0); m.geometry.attributes.aMix.setX(i, p.mix); if (d < 60) shadow(p.x, p.y - .01, p.z, p.yaw, .85, .75);
    }
    for (const k of this.kinds) for (const m of k) { m.visible = m.count > 0; if (m.visible) m.instanceMatrix.needsUpdate = m.geometry.attributes.aFrame.needsUpdate = m.geometry.attributes.aMix.needsUpdate = true; }
  }
}
