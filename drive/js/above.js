import * as THREE from 'three';
import { clamp, lerp } from './data.js';
import { CITY, material } from './gpu.js';
// All of Sydney from high up, for the start screen, and the way down into a street.
// The picture is made by tools/sydney_above.py: from aerial photos (assets/above.bin, which has its own licence question and may be missing) or painted from the game's own map.
// All of it is there at 8 m a pixel; round the place looked at, sharper squares are put together in a second texture that wraps round. Its clearness says what is land: the water is drawn here.
// Below HIGH the real city shows through more and more, so that it need not be drawn at all from above that.
const CELL = 1024, N = 8, NEAR = 3500, FOV = 46, PITCH = Math.PI / 3, LAST = 7, TIME = 6.5, WAIT = 2300, HIGH = 1500, ROOM = [2000, 21000];
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, between = (a, b, d) => ss(Math.log(a), Math.log(b), Math.log(d)), ease = (t) => t * t * t * (t * (t * 6 - 15) + 10), turn = (a) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
// The way down, t: 0…1. from: { x, y, z, d }: the place looked at and how far off the eye is; to: { x, y, z, yaw }: the car. Each second halves the distance as often as the last, so it never seems to rush;
// the place chosen slides to the middle, and only near the ground does the view turn to the car's own heading and level out.   -> { x, y, z, d, pitch, yaw }
export function way(t, from, to) {
  const e = ease(clamp(t, 0, 1)), d = from.d * (LAST / from.d) ** e, k = d / from.d * (1 - e);
  return { x: lerp(to.x, from.x, k), y: lerp(to.y, from.y, k), z: lerp(to.z, from.z, k), d, pitch: lerp(.21, PITCH, between(9, 150, d)), yaw: Math.PI + turn(to.yaw - Math.PI) * (1 - between(60, 2400, d)) };
}
// how far along the way the eye is still d away
export const until = (d, from) => { let a = 0, b = 1; if (from.d <= d) return 0; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (way(m, from, { x: 0, y: 0, z: 0, yaw: 0 }).d > d) a = m; else b = m; } return a; };
export class Above {
  // bytes: the picture; sharp: with the finer squares
  static async open(bytes, region, C, renderer, sharp) {
    const n = new Uint32Array(bytes, 0, 1)[0], H = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, n))), A = Object.assign(new Above(), { region, C, r: renderer, H, blob: new Blob([bytes]), o: 4 + n, u: {}, slots: new Array(N * N).fill(''), wait: new Set(), jobs: [], pace: 1, lift: 0 }), max = renderer.capabilities.maxTextureSize, [w, h] = [(H.area[2] - H.area[0]) / 8, (H.area[3] - H.area[1]) / 8], k = sharp && w <= max ? 1 : 2;
    const pic = A.pic = (o, l, size) => createImageBitmap(A.blob.slice(A.o + o, A.o + o + l, 'image/webp'), { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none', ...size }), base = await pic(...H.base, k > 1 ? { resizeWidth: w / k, resizeHeight: h / k } : {}), t = new THREE.Texture(base); Object.assign(t, { flipY: false, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()), needsUpdate: true, onUpdate: () => base.close() }); renderer.initTexture(t);
    A.cells = new Map(H.cells.map(([i, j, o, l]) => [i + ',' + j, [o, l]])); A.sharp = sharp && H.px * N <= max; if (A.sharp) { const s = new THREE.DataTexture(null, H.px * N, H.px * N); Object.assign(s, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: t.anisotropy, needsUpdate: true }); s.source.dataReady = false; renderer.initTexture(s); A.u.tNear = { value: s }; }
    // the land's own shape, with the sea at nought and a wide rim, so that no end of the world is in sight
    const [ax, az, bx, bz] = region.area, g = new THREE.PlaneGeometry(bx - ax, bz - az, region.w - 1, region.h - 1).rotateX(-Math.PI / 2).translate((ax + bx) / 2, 0, (az + bz) / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setXYZ(i, x <= ax ? ax - 9e4 : x >= bx ? bx + 9e4 : x, Math.max(0, region.land[i]), z <= az ? az - 9e4 : z >= bz ? bz + 9e4 : z); } g.computeVertexNormals();
    Object.assign(A.u, { tAll: { value: t }, wr: { value: new THREE.Vector4(H.area[0], H.area[1], 1 / (H.area[2] - H.area[0]), 1 / (H.area[3] - H.area[1])) }, rim: { value: new THREE.Vector4(ax, az, bx, bz) }, at: { value: new THREE.Vector3(0, 0, 0) }, show: { value: new THREE.Vector2(1, 1) }, tLit: { value: null } });
    A.mesh = new THREE.Mesh(g, material('above', { roughness: 1, transparent: true }, { uniforms: A.u, vpars: 'varying vec3 vW;', vertex: { project_vertex: 'vW = transformed;' }, defines: { OPEN: '', ...A.sharp && { SHARP: '' } }, fragment: { clipping_planes_pars_fragment: 'varying vec3 vW; uniform sampler2D tAll, tNear, tLit; uniform vec4 wr, rim; uniform vec3 at; uniform vec2 show; float land;', map_fragment: `
      vec2 P = vW.xz, u = clamp((P - wr.xy)*wr.zw, 0., 1.); vec4 t = texture2D(tAll, u);
      #ifdef SHARP
      t = mix(t, texture2D(tNear, P/${(CELL * N).toFixed(1)}), at.z*smoothstep(${NEAR.toFixed(1)}, ${(NEAR * .75).toFixed(1)}, distance(P, at.xy)));
      #endif
      land = t.a; vec3 c = t.rgb/max(t.a, .02);
      // where the picture ends, in the north, west and south, the land goes under a bank of cloud; in the east the sea goes on
      float past = max(max(rim.x - P.x, rim.y - P.y), P.y - rim.w), coast = textureLod(tAll, u, 5.).a, puff = texture2D(cNoise, P/9000.).r*.6 + texture2D(cNoise, P/2700.).g*.3 + texture2D(cNoise, P/800.).b*.1;
      float bank = max(smoothstep(-1300., -200., past + (puff - .5)*2600.), smoothstep(-300., 0., past))*smoothstep(rim.z + 6000., rim.z - 2500., P.x + (puff - .5)*9000.); land *= step(past, 0.)*step(P.x, rim.z);
      vec2 wave = texture2D(cNoise, P/1900. + cTime*.0011).rg + texture2D(cNoise, P.yx/610. - cTime*.0021).gb - 1.;
      diffuseColor.rgb = mix(mix(vec3(.008, .036, .058), vec3(.016, .078, .088), coast) + wave.x*.006, c*c*1.25, land); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5, .54, .58)*(.72 + .5*puff), bank); land = max(land, bank);
      diffuseColor.a = max(show.x, show.y*smoothstep(700., 1250., distance(P, at.xy)));`, emissivemap_fragment: `
      if(cNight > .01){                           // the lights of the streets and towers (tools/sydney_lights.py), and the glow of a whole neighbourhood round them
        float l = texture2D(tLit, u).r, glow = textureLod(tLit, u, 4.5).r, k = 1. - bank; totalEmissiveRadiance += cNight*k*mix(vec3(1., .56, .24), vec3(1., .84, .62), texture2D(cNoise, P/900.).r)*(l*l*2.6 + glow*glow*.9);
      }`, roughnessmap_fragment: 'roughnessFactor = mix(.4, 1., land);', normal_fragment_maps: 'normal = normalize(normal + (viewMatrix*vec4(wave.x, 0., wave.y, 0.)).xyz*.03*(1. - land)); normal = normalize(mix(normal, (viewMatrix*vec4(0., 1., 0., 0.)).xyz, bank));' } })); A.mesh.frustumCulled = false; A.mesh.renderOrder = 40;
    A.f = { x: -300, y: 0, z: 100, d: 9600 }; A.goal = { ...A.f }; A.eye = new THREE.Vector3(); A.dir = new THREE.Vector3(); A.time = 0; A.t = 0; return A;
  }
  // the lights, fetched the first time it is dark
  async lights() {
    this.lit = true; const { r, H: { area: [a, b, c, d] } } = this, w = (c - a) / 8, k = w <= r.capabilities.maxTextureSize ? 1 : 2, pic = await createImageBitmap(await (await fetch('assets/sydney/lights.webp')).blob(), { colorSpaceConversion: 'none', resizeWidth: w / k, resizeHeight: (d - b) / 8 / k }); if (this.gone) return pic.close();
    const t = new THREE.Texture(pic, undefined, undefined, undefined, THREE.LinearFilter, THREE.LinearMipmapLinearFilter, THREE.RedFormat); Object.assign(t, { flipY: false, unpackAlignment: 1, anisotropy: this.u.tAll.value.anisotropy, needsUpdate: true, onUpdate: () => pic.close() }); r.initTexture(t); this.u.tLit.value = t;
  }
  // is nothing but this picture in sight?
  get high() { return this.eye.y > HIGH || !this.eye.y; }
  // --- before a place is chosen
  hold(x, z, d) { const [a, b, c, e] = this.region.area; this.still = true; Object.assign(this.goal, { x: clamp(x, a + 2500, c - 1500), z: clamp(z, b + 2500, e - 2500), d: clamp(d, ...ROOM) }); }
  drag(dx, dy, h) { const k = 2 * this.f.d * Math.tan(FOV / 114.592) / h, g = this.goal; this.hold(g.x - dx * k, g.z - dy * k / Math.sin(PITCH), g.d); Object.assign(this.f, { x: this.goal.x, z: this.goal.z }); }
  zoom(k, p) { const g = this.goal, d = clamp(g.d * k, ...ROOM), m = 1 - d / g.d; this.hold(g.x + (p ? p.x - g.x : 0) * m, g.z + (p ? p.z - g.z : 0) * m, d); }
  // the land under a place of the window, -1…1 across and up
  under(x, y, camera) { const o = this.eye, r = this.dir.set(x, y, .5).unproject(camera).sub(camera.position).normalize(); if (r.y > -.02) return null; let h = 0, X = 0, Z = 0; for (let i = 0; i < 5; i++) { const t = (o.y - h) / -r.y; X = o.x + r.x * t; Z = o.z + r.z * t; h = Math.max(0, this.region.coarse(X, Z)); } return { x: X, y: h, z: Z }; }
  // --- a place is chosen. to: { x, y, z, yaw }, the car itself once it is there and `land` is said: until then the eye waits high up
  leave(to) { this.to = to; this.aim = { ...to }; this.from = { ...this.f }; this.t = 0; this.stop = until(WAIT, this.f); }
  land(car) { this.to = car; this.free = true; }
  back() { Object.assign(this.f, { d: this.last.d, x: this.last.x, z: this.last.z }); this.to = null; this.free = false; this.hold(this.f.x, this.f.z, Math.max(this.f.d, 5000)); }
  // view: { fov } and the camera as the game would have it now, which the way down ends in.   -> true once it is there
  step(dt, camera, view, calm) {
    const { f, goal: g, u } = this; let q, w = 0; this.time += dt; if (CITY.cNight.value > .01 && !this.lit) this.lights().catch((e) => console.warn('No lights:', e));
    if (!this.to) { const k = 1 - Math.exp(-dt * 5); f.x += (g.x - f.x) * k; f.z += (g.z - f.z) * k; f.d *= (g.d / f.d) ** k; f.y += (Math.max(0, this.region.coarse(f.x, f.z)) - f.y) * k; if (!this.still && !calm) { g.x = -300 + Math.sin(this.time * .05) * 420; g.z = 100 + Math.sin(this.time * .037) * 260; } q = { ...f, pitch: PITCH, yaw: Math.PI }; }
    else {
      const a = this.aim, b = this.to, k = 1 - Math.exp(-dt * 3); a.x += (b.x - a.x) * k; a.y += (b.y - a.y) * k; a.z += (b.z - a.z) * k; a.yaw += turn(b.yaw - a.yaw) * k;
      this.pace += clamp((this.free ? 1 : clamp((this.stop - this.t) * TIME / .8, 0, 1)) - this.pace, -dt * 3, dt * 1.6); this.t = Math.min(1, this.t + dt / TIME * this.pace); q = way(this.t, this.from, a); q.y += 1.1 * (1 - ss(20, 400, q.d)); w = 1 - between(LAST, 42, q.d);
    }
    this.last = q; const c = Math.cos(q.pitch) * q.d, e = this.eye.set(q.x - Math.sin(q.yaw) * c, q.y + Math.sin(q.pitch) * q.d, q.z - Math.cos(q.yaw) * c);
    // over the roofs, not through them
    if (q.d < 700) { const need = Math.max(0, this.C.topAt(e.x, e.z) + 4 - e.y); this.lift += (need - this.lift) * (1 - Math.exp(-dt * (need > this.lift ? 14 : 3))); } else this.lift = 0; e.y += this.lift * (1 - w);
    const P = camera.position.clone(), Q = camera.quaternion.clone(), n = camera.near; camera.position.copy(e); camera.up.set(0, 1, 0); camera.lookAt(q.x, q.y, q.z); if (w) { camera.position.lerp(P, w); camera.quaternion.slerp(Q, w); } const h = Math.max(1, camera.position.y - Math.max(0, q.y)), wide = camera.aspect < 1 ? 58 : FOV;
    view.fov = lerp(wide, view.fov, w); camera.near = this.to ? Math.max(Math.min(n, .3), Math.min(400, (q.d - LAST) * .04)) : 400; camera.far = Math.max(9000, h * 12);
    u.show.value.set(ss(450, HIGH - 100, h), ss(20, 240, h)); this.mesh.visible = h > 20; const M = this.mesh.material; M.depthTest = M.depthWrite = u.show.value.x === 1; this.squares(dt, q.x, q.z, q.d < 14000); return this.t > .93 && this.free;
  }
  // --- the sharper squares, the nearest first
  squares(dt, x, z, on) {
    if (!this.sharp) return; const { slots, wait, jobs, u } = this, a = Math.round(x / CELL) - N / 2, b = Math.round(z / CELL) - N / 2; u.at.value.x = x; u.at.value.y = z; if (!on) { u.at.value.z = Math.max(0, u.at.value.z - dt * 2); return; }
    const old = jobs.length; for (let n = 0; n < N * N; n++) { const i = a + n % N, j = b + (n / N | 0), k = (i & N - 1) + (j & N - 1) * N, id = i + ',' + j; if (slots[k] === id) continue; slots[k] = id; wait.add(k); jobs.push([k, id, Math.hypot((i + .5) * CELL - x, (j + .5) * CELL - z)]); } if (jobs.length > old) jobs.sort((p, q) => p[2] - q[2]); if (jobs.length && !this.busy) this.next();
    let ok = true; for (const k of wait) { const [i, j] = slots[k].split(',').map(Number); if (Math.hypot(Math.max(i * CELL - x, 0, x - (i + 1) * CELL), Math.max(j * CELL - z, 0, z - (j + 1) * CELL)) < NEAR) { ok = false; break; } } u.at.value.z = clamp(u.at.value.z + (ok ? dt * 1.6 : -dt * 4), 0, 1);
  }
  async next() {
    this.busy = true; const { r, H: { px } } = this, gl = r.getContext(), bind = () => { r.state.bindTexture(gl.TEXTURE_2D, r.properties.get(this.u.tNear.value).__webglTexture); r.state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); r.state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); };
    while (this.jobs.length && !this.gone) { const l = this.jobs.splice(0, 4), got = await Promise.all(l.map(([k, id]) => this.slots[k] === id && this.cells.has(id) ? this.pic(...this.cells.get(id)).catch(() => null) : null)); if (this.gone) break; bind(); l.forEach(([k, id], n) => { if (this.slots[k] === id) { gl.texSubImage2D(gl.TEXTURE_2D, 0, (k % N) * px, (k / N | 0) * px, px, px, gl.RGBA, gl.UNSIGNED_BYTE, got[n] || (this.none ||= new Uint8Array(px * px * 4))); this.wait.delete(k); } got[n]?.close(); }); if (!this.jobs.length || this.jobs.length % 16 === 0) gl.generateMipmap(gl.TEXTURE_2D); }
    this.busy = false;
  }
  dispose() { this.gone = true; this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); for (const n of ['tAll', 'tNear', 'tLit']) this.u[n]?.value?.dispose(); this.blob = null; }
}
