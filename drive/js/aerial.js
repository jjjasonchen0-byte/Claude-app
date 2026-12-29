import * as THREE from 'three';
import { CITY } from './gpu.js';
// The real ground, read from aerial photos by tools/ground.py: how every spot differs in colour from the average of its kind, which lawns and paths are where, and a tree or bush for every one that is seen.
// A coarse picture covers the whole map. Around the car a sharp one, 25 cm a pixel, is put together from 128 m squares; it wraps round, so driving on only replaces the squares that were left behind.
// The file has its own licence question and may be missing; the map's own surfaces are used then.
const CELL = 128, PX = 512, REACH = 176;
const inflate = async (b) => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
export const squares = (u, v) => { const a = Math.round(u / CELL) - 2, b = Math.round(v / CELL) - 2; return Array.from({ length: 16 }, (_, k) => [a + (k & 3), b + (k >> 2)]); };      // the 16 round a place; the nearest one missing is 1.5 squares away
export class Aerial {
  static async load(bytes, renderer, C, sharp) {
    const b = await bytes; if (!b) return null; const n = new Uint32Array(b, 0, 1)[0], H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), part = ([o, l]) => new Uint8Array(b, 4 + n + o, l), A = new Aerial();
    const cover = new Uint8Array(await inflate(part(H.cover))), drop = new Set(new Uint16Array(await inflate(part(H.drop)))); C.bare = cover; for (let i = 0; i < cover.length; i++) if (cover[i]) C.A.green[i] = cover[i] === 1 ? 255 : 0;
    C.A.trees = C.A.trees.filter((_, i) => !drop.has(i / 3 | 0)); C.crowns = new Uint16Array(await inflate(part(H.trees))); if (H.bush) C.hedges = new Uint16Array(await inflate(part(H.bush)));
    const pic = (q) => createImageBitmap(new Blob([part(q)], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), base = await pic(H.base), t = new THREE.Texture(base); Object.assign(t, { flipY: false, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4, needsUpdate: true, onUpdate: () => base.close() });
    CITY.cAir = { value: t }; CITY.cPlay ??= { value: new THREE.Vector4(...C.play) }; Object.assign(A, { at: C.play, pic, r: renderer, slots: new Array(16).fill(''), wait: new Set(), jobs: [], on: CITY.cAirOn = { value: 0 }, cells: new Map(H.cells.map(([i, j, o, l]) => [i + ',' + j, [o, l]])) }); if (!sharp) return A;
    const s = A.t = new THREE.DataTexture(null, PX * 4, PX * 4); Object.assign(s, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()), needsUpdate: true }); s.source.dataReady = false; renderer.initTexture(s); CITY.cAirNear = { value: s }; return A;
  }
  update(x, z, dt) {
    if (!this.t) return; const u = x - this.at[0], v = z - this.at[1]; for (const [i, j] of squares(u, v)) { const k = (i & 3) + (j & 3) * 4, id = i + ',' + j; if (this.slots[k] === id) continue; this.slots[k] = id; this.wait.add(k); this.jobs.push([k, id]); }
    if (!this.busy && this.jobs.length) this.next();
    // shown once every square within reach is there
    let ok = true; for (const k of this.wait) { const [i, j] = this.slots[k].split(',').map(Number); if (Math.hypot(Math.max(i * CELL - u, 0, u - (i + 1) * CELL), Math.max(j * CELL - v, 0, v - (j + 1) * CELL)) < REACH + 4) ok = false; } this.on.value = ok ? Math.min(1, this.on.value + dt * 2) : 0;
  }
  async next() {
    this.busy = true; while (this.jobs.length) {
      const [k, id] = this.jobs.shift(); if (this.slots[k] !== id) continue; const c = this.cells.get(id), p = c ? await this.pic(c).catch(() => null) : null; if (this.slots[k] !== id) { p?.close(); continue; }
      const { r, t } = this, gl = r.getContext(), X = (k & 3) * PX, Y = (k >> 2) * PX; r.state.bindTexture(gl.TEXTURE_2D, r.properties.get(t).__webglTexture); r.state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); r.state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      if (p) { gl.texSubImage2D(gl.TEXTURE_2D, 0, X, Y, PX, PX, gl.RGBA, gl.UNSIGNED_BYTE, p); p.close(); } else gl.texSubImage2D(gl.TEXTURE_2D, 0, X, Y, PX, PX, gl.RGBA, gl.UNSIGNED_BYTE, this.none ||= new Uint8Array(PX * PX * 4).fill(128));
      this.wait.delete(k); if (!this.jobs.length) { r.state.bindTexture(gl.TEXTURE_2D, r.properties.get(t).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D); }
    } this.busy = false;
  }
}
// GLSL: what the photo says about a place. air.a: .5 as on the map, 0 bare earth, 1 the other way round: paving where the map has lawn, lawn where it has paving
export const AIR = /* glsl */`
#ifdef AERIAL
uniform sampler2D cAir; uniform vec4 cPlay;
vec4 aerial(vec2 p){ return texture2D(cAir, (p - cPlay.xy)/cPlay.zw); }
#ifdef AERIAL_NEAR
uniform sampler2D cAirNear; uniform float cAirOn;
vec3 tone(vec2 p, vec3 far){ vec3 n = texture2D(cAirNear, (p - cPlay.xy)/${(CELL * 4).toFixed(1)}).rgb; n = mix(far, n, cAirOn*smoothstep(${REACH.toFixed(1)}, ${(REACH * .7).toFixed(1)}, distance(p, cameraPosition.xz))); return 4.*n*n; }
#else
vec3 tone(vec2 p, vec3 far){ return 4.*far*far; }
#endif
#endif
`;
export const airDefines = () => ({ ...CITY.cAir && { AERIAL: '' }, ...CITY.cAirNear && { AERIAL_NEAR: '' } });
