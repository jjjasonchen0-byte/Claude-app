import * as THREE from 'three';
import { CITY, bake, NORMAL } from './gpu.js';
// Tileable procedural textures (procedural noise, turbulence, normal and roughness maps)
export function makeTextures(r, hi) {
  const S = hi ? 1024 : 512;
  return {
    // r: fractal noise, g: turbulence, b: fine noise, a: white noise
    noise: bake(r, 512, 'vec4 tex(vec2 u){ return vec4(smoothstep(.15,.85,fbm(u*4.,4.,7)), turb(u*4.+.5,4.,7), fbm(u*32.,32.,4), h21(floor(u*512.))); }', 3),
    // stone, concrete, plaster grain. rg normal, b albedo, a pits
    stone: bake(r, 512, `float H(vec2 u){ float p = cell(u*70., 70.).x; return fbm(u*8.,8.,7)*.6 - .35*smoothstep(.22,.05,p)*step(.55, cell(u*70.,70.).z); } ${NORMAL}
      vec4 tex(vec2 u){ vec4 c = cell(u*70.,70.); return vec4(nrm(u, 9.), .5 + .5*(fbm(u*6.,6.,6) - .5) + .28*(h21(floor(u*512.)) - .5), 1. - smoothstep(.22,.05,c.x)*step(.55,c.z)); }`, 7),
    // asphalt: aggregate chips set in bitumen. rg normal, b albedo, a height
    asphalt: bake(r, S, `float H(vec2 u){ vec4 c = cell(u*110.,110.), d = cell(u*230.,230.); return smoothstep(.62,.1,c.x)*(.5+.5*c.z) + .5*smoothstep(.6,.1,d.x)*d.z + .25*fbm(u*8.,8.,5); } ${NORMAL}
      vec4 tex(vec2 u){ vec4 c = cell(u*110.,110.), d = cell(u*230.,230.); float s = smoothstep(.55,.35,c.x)*step(.3,c.z), f = smoothstep(.5,.3,d.x)*step(.45,d.z);
        float a = .3 + s*(c.w-.32)*.75 + f*(d.w-.4)*.45 + (fbm(u*5.,5.,5)-.5)*.3; return vec4(nrm(u, 1.5), clamp(a,0.,1.), clamp(H(u)*.7,0.,1.)); }`, 11),
    // grass: blades leaning every way. rg normal, b albedo, a height
    grass: bake(r, S, `float blade(vec2 u, float n, float a){ float c = cos(a), s = sin(a); vec2 p = u*n; vec2 q = vec2(p.x*1. + p.y*floor(a*3.), p.y*.16); float v = vn(vec2(mod(q.x*4., n*4.), q.y*2.), n*4.); return v; }
      float H(vec2 u){ vec4 c = cell(u*vec2(150.,38.) + turb(u*6.,6.,3)*3., 1e4); return fbm(u*46.,46.,4)*.8 + .5*vn(u*vec2(256.,64.),256.)+.35*vn(u.yx*vec2(256.,64.)+9.,256.); } ${NORMAL}
      vec4 tex(vec2 u){ float h = H(u); return vec4(nrm(u, 2.2), clamp(h*.75 + (fbm(u*5.,5.,5)-.5)*.35,0.,1.), h*.6); }`, 5),
    // water: two wave normals and foam. rg small waves, b foam, a height
    water: bake(r, 512, `float H(vec2 u){ return turb(u*5.,5.,6)*.8 + fbm(u*13.,13.,4)*.35; } ${NORMAL}
      vec4 tex(vec2 u){ vec4 c = cell(u*18. + fbm(u*9.,9.,3), 18.); return vec4(nrm(u, 14.), smoothstep(.1, .0, c.y-c.x)*smoothstep(.3,.7,fbm(u*7.,7.,5)), H(u)); }`, 9),
  };
}

// Real roofs from aerial photos (tools/roofs.py). The file is optional: without it buildings.js draws its own
export async function loadRoofs(bytes, size, [x, z, w, d]) {
  const b = await bytes; if (!b) return;
  const p = await createImageBitmap(new Blob([b], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: size, resizeQuality: 'high' }), t = new THREE.Texture(p); Object.assign(t, { flipY: false, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8, needsUpdate: true, onUpdate: () => p.close() });
  CITY.cRoof = { value: t }; CITY.cPlay = { value: new THREE.Vector4(x, z, w, d) };
}

// Photographed surfaces for the PC tiers, made by tools/mats.py: 12 materials, two pictures each, in one texture array (one texture unit)
export async function loadPhotos(renderer, load, size) {
  const n = 24, pics = Array.from({ length: n }, (_, i) => load(`assets/mat/${String(i >> 1).padStart(2, '0')}${'ab'[i & 1]}.webp`).then((b) => createImageBitmap(new Blob([b], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: size, resizeHeight: size, resizeQuality: 'high' })));
  const t = new THREE.DataArrayTexture(null, size, size, n), gl = renderer.getContext(); Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()), needsUpdate: true });
  t.source.dataReady = false; renderer.initTexture(t);         // storage only; the pictures go in one by one so they never sit in memory twice
  for (let i = 0; i < n; i++) { const p = await pics[i]; renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(t).__webglTexture); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); p.close(); }
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY); CITY.cPhoto = { value: t };
}
