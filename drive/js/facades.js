import * as THREE from 'three';
import { material } from './gpu.js';
// Real photographs of Sydney buildings on the walls they show: tools/street.py straightens them and packs one sheet.
//   assets/street/walls.json: size of the sheet, walls [ax, az, bx, bz, foot, top, u0, v0, u1, v1] in metres and sheet units, and who took each photo
export async function loadStreet(load, C, most) {
  const [text, webp] = await Promise.all([load('assets/street/walls.json'), load('assets/street/walls.webp')]), info = JSON.parse(new TextDecoder().decode(text)), [w, h] = info.size, k = Math.min(1, most / w);
  const pic = await createImageBitmap(new Blob([webp], { type: 'image/webp' }), { resizeWidth: w * k, resizeHeight: h * k, resizeQuality: 'high' });
  // the photo already shows the shops, their names and awnings
  C.shot = (x, z) => info.walls.some(([ax, az, bx, bz]) => { const l = Math.hypot(bx - ax, bz - az), t = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l; return t > -.5 && t < l + .5 && Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / l < 1; });
  for (const e of C.fronts.values()) for (const f of e.values()) f.photo = C.shot(f.ax + f.dx * f.l / 2, f.az + f.dz * f.l / 2);
  C.signs = C.signs.filter((s) => !s[6].photo);
  return Object.assign(info, { pic });
}

export function buildStreet(C, { walls, pic }) {
  const p = [], n = [], u = [], m = [], ix = [];
  for (const [ax, az, bx, bz, foot, top, u0, v0, u1, v1] of walls) {
    const l = Math.hypot(bx - ax, bz - az), nx = (bz - az) / l, nz = -(bx - ax) / l, g = C.ground((ax + bx) / 2, (az + bz) / 2), o = p.length / 3;
    for (const [x, z, y, s, t, a] of [[ax, az, foot, u1, v1, l], [bx, bz, foot, u0, v1, 0], [bx, bz, top, u0, v0, 0], [ax, az, top, u1, v0, l]]) { p.push(x + nx * .06, g + y, z + nz * .06); n.push(nx, 0, nz); u.push(s, t); m.push(a, y, o); }   // seen from the street, b is on the left
    ix.push(o, o + 2, o + 1, o, o + 3, o + 2);
  }
  const map = new THREE.Texture(pic); map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 16; map.minFilter = THREE.LinearMipmapLinearFilter; map.needsUpdate = true; map.onUpdate = () => { pic.close(); map.onUpdate = null; };
  const geo = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', p, 3], ['normal', n, 3], ['uv', u, 2], ['aAt', m, 3]]) geo.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); geo.setIndex(ix);
  // glass is what is dark and grey for a hand's width or more in the photo, so not the shadows in carved stone: it reflects by day, and some of it is lit at night along with the shops
  const mesh = new THREE.Mesh(geo, material('street', { roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }, { broken: true, uniforms: { tStreet: { value: map } }, vpars: 'attribute vec3 aAt; varying vec3 vAt, vW; varying vec2 vU;', vertex: { project_vertex: 'vAt = aAt; vU = uv; vW = transformed;' },
    fragment: { clipping_planes_pars_fragment: 'uniform sampler2D tStreet; varying vec3 vAt, vW; varying vec2 vU; float gGlassy;',
      map_fragment: 'diffuseColor.rgb = texture2D(tStreet, vU).rgb; vec3 wide = textureLod(tStreet, vU, 3.).rgb; float hi = max(wide.r, max(wide.g, wide.b)); gGlassy = smoothstep(.075, .02, dot(diffuseColor.rgb, vec3(.3, .6, .1)))*smoothstep(.11, .05, dot(wide, vec3(.3, .6, .1)))*smoothstep(.62, .4, (hi - min(wide.r, min(wide.g, wide.b)))/max(hi, .001));',
      roughnessmap_fragment: 'roughnessFactor = mix(.85, .12, gGlassy);',
      emissivemap_fragment: 'float lit = step(.5, h21(floor(vAt.xy/vec2(2.7, 3.5)) + vAt.z)); totalEmissiveRadiance += cNight*(vAt.y < 4.2 ? diffuseColor.rgb*1.1 + gGlassy*vec3(.30,.23,.14) : gGlassy*lit*vec3(.42,.31,.17));' } }));
  mesh.receiveShadow = true; return mesh;
}
