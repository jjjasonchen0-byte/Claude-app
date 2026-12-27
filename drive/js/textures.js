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
    // the trim sheet: eight strips of stone carving, one above the other, each 2 m long and drawn to run on for ever. Every ledge in the city takes its strip from this one picture,
    // so a cornice 80 m long is as sharp as one of 2 m. rg normal, b height, a how deep in the shade
    trim: bake(r, S, `const float K = 6.2832; float hill(float y, float a, float b){ float t = (y - (a + b)*.5)/((b - a)*.5); return sqrt(max(0., 1. - t*t)); } float slab(float y, float a, float b){ return smoothstep(a, a + .02, y)*smoothstep(b, b - .02, y); }
      float H(vec2 u){ float id = floor(u.y*8.), y = clamp((fract(u.y*8.) - .04)/.92, 0., 1.), x = fract(u.x); vec2 q;
        if(id < .5){ float d = abs(fract(x*16.) - .5); return max(max(.25*slab(y, -.1, .1), .8*smoothstep(.33, .29, d)*slab(y, .14, .62)), max(.85*slab(y, .66, .76), .7 + .3*hill(y, .78, 1.02))*step(.66, y)); }      // 0 dentils
        if(id < 1.5){ q = vec2(fract(x*14.) - .5, y - .56); float e = length(q/vec2(.25, .34)), r = length(q/vec2(.40, .46)), dart = smoothstep(.06, .02, abs(abs(q.x) - .5) - (q.y + .3)*.06)*slab(y, .3, .82); float b = length(vec2((fract(x*56.) - .5)*.62, (y - .11)*3.6)); return max(max(max(.35 + .6*sqrt(max(0., 1. - e*e)), .7*smoothstep(.12, .05, abs(r - 1.))), .6*dart)*step(.22, y), max(.75*sqrt(max(0., 1. - b*b*8.)), .95*slab(y, .9, 1.1))); }      // 1 egg and dart over beads
        if(id < 2.5){ q = vec2(mod(x*48., 6.), (y - .17)/.66*5.); float w = q.y < 0. || q.y >= 5. ? 0. : q.y < 1. ? 63. : q.y < 2. ? 29. : q.y < 3. ? 21. : q.y < 4. ? 17. : 31.; return max(.25 + .5*mod(floor(w/exp2(floor(q.x))), 2.)*slab(y, .17, .83), .9*max(slab(y, -.1, .09), slab(y, .91, 1.1))); }      // 2 Greek key
        if(id < 3.5){ float c = y*6., b = floor(c), j = smoothstep(.0, .09, fract(c))*smoothstep(1., .91, fract(c)), s = fract(x*9. + mod(b, 2.)*.5), v = smoothstep(0., .03, s)*smoothstep(1., .97, s); if(b > 1.5 && b < 3.5) return .15 + .75*(1. - 2.*abs(fract(x*18.) - .5))*mix(.6, 1., j); return (b > 3.5 ? .75 + .06*(b - 4.) : .5)*(.7 + .3*j*v); }      // 3 brick, two courses set at an angle
        if(id < 4.5){ float s = fract(x*4.), g = abs(s - .2)/.2; if(y > .88) return .95; if(g < 1.) return .7 - .5*smoothstep(.5, 1., cos(s*5.*3.*K*.5 + K*.25)*.5 + .5)*slab(y, .12, .84) - .3*step(y, .08)*step(.5, fract(s*30.)); q = vec2((s - .7)*1.65, y - .46); float r = length(q); return .3 + .3*smoothstep(.32, .3, r) - .2*smoothstep(.26, .2, r) + .35*hill(r, -.12, .12); }      // 4 triglyphs and round shields
        if(id < 5.5){ q = vec2((fract(x*6.) - .5)*1.1, y - .5); float r = length(q), a = atan(q.y, q.x), p = .2 + .1*abs(cos(a*3.)); float e = max(abs(q.x) - .47, abs(q.y) - .40); return max(max(.8*smoothstep(-.02, .01, e), .35), max(.35 + .4*smoothstep(p, p - .06, r)*(.6 + .4*sin(r*30.)), .9*hill(r, -.08, .08))); }      // 5 rosettes in panels
        if(id < 6.5){ float s = x*8., k = sin(s*K*.5)*.27, c = cos(s*K*.5)*.12, h1 = hill(y - .5 - k, -.11, .11), h2 = hill(y - .5 + k, -.11, .11); q = vec2((fract(s) - .5)*.8, y - .5); return max(max(.2, max((.38 + .3*h1 + c)*step(.01, h1), (.38 + .3*h2 - c)*step(.01, h2))), max(.7*hill(length(q), -.1, .1), .85*max(slab(y, -.1, .09), slab(y, .91, 1.1)))); }      // 6 guilloche
        float o = y < .5 ? .15 + .55*smoothstep(.08, .46, y) : .75; return max(o, max(.8*hill(y, .52, .66), .85*step(.70, y) + .12*smoothstep(.70, .98, y)))*(1. - .25*smoothstep(.006, .003, abs(x - .5))); }      // 7 plain moulding, a joint every 2 m
      ${NORMAL}
      vec4 tex(vec2 u){ float h = H(u), s = 0.; for(int i = 1; i < 9; i++){ float y = u.y + float(i)*.008; if(floor(y*8.) == floor(u.y*8.)) s = max(s, H(vec2(u.x, y)) - h - float(i)*.05); } return vec4(nrm(u, 2.2), h*(.93 + .14*h21(floor(u*${S}.))), 1. - clamp(s*1.5, 0., .8)); }`, 13),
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
