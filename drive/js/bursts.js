import * as THREE from 'three';
// Effekseer: the short, sharp part of an impact. Stone chips, splinters, glass glitter and sparks are effects of its particle engine, drawn straight into the picture.
// The effects have no files: burst() writes them in Effekseer's own format (.efk, version 13), so wall colour and daylight can be written into them.
const RATE = 60, SPRITE = 2, PVA = 1, BLEND = 1, ADD = 2, SPHERE = 1, TURNED = 3;
// one kind of particle. v, a, size, grow in metres and seconds; colour 0..255; cells: the pictures in the texture, across and down
const node = (o) => ({ n: 20, life: [.6, 1.2], from: [0, .3], v: [[0, 0, 0], [0, 0, 0]], g: 9.8, size: [.05, .1], grow: 0, spin: 0, shape: [1, 1], cells: 4, blend: BLEND, colour: [255, 255, 255, 255], fade: .3, ...o });
export function burst(textures, nodes) {
  const out = [], buf = new DataView(new ArrayBuffer(4)), put = (set, l) => (...v) => { for (const x of v) { buf[set](0, x, true); for (let i = 0; i < l; i++) out.push(buf.getUint8(i)); } }, int = put('setInt32', 4), num = put('setFloat32', 4), byte = put('setUint8', 1), short = put('setUint16', 2), vec = (min, max, k = 1) => num(...max.map((x) => x * k), ...min.map((x) => x * k)), span = ([min, max], k = 1) => num(max * k, min * k);
  byte(...[...'SKFE'].map((c) => c.charCodeAt(0))); int(13, textures.length); for (const t of textures) { int(t.length + 1); short(...[...t].map((c) => c.charCodeAt(0)), 0); }
  int(0, 0, 0, 0, nodes.length, nodes.length); num(1); int(-1, 0);                          // no other pictures, sounds or models; size, seed (-1: new each time), no culling
  int(-1, nodes.length); nodes.forEach((o, i) => {
    int(SPRITE, 1, i, 52, o.n, 2, 2, 2, 1, 0, 0, Math.round(o.life[1] * RATE), Math.round(o.life[0] * RATE)); num(.02, .02, 0, 0);      // all at once, each for its own life
    int(PVA, 72); vec([0, 0, 0], [0, 0, 0]); vec(...o.v, 1 / RATE); vec([0, -o.g, 0], [0, -o.g, 0], RATE ** -2); int(0, 0);
    int(PVA, 72); vec([0, 0, -3.14], [0, 0, 3.14]); vec([0, 0, -o.spin], [0, 0, o.spin], 1 / RATE); vec([0, 0, 0], [0, 0, 0]);
    int(3, 24); span(o.size); span([o.grow, o.grow], 1 / RATE); span([0, 0]);
    int(0, SPHERE); span(o.from); span([0, 6.283]); span([0, 6.283]);
    num(0); int(0, 0, 0, 0); num(0);                                                          // depth
    int(textures.indexOf(o.tex), o.blend, 1, 1, 1, 0, 0, 1); num(o.fade * RATE, 0, 0, 1);     // smooth, clamped, hidden behind what is nearer; fades at the end of its life
    int(2); num(0, 0, 1 / o.cells, 1 / o.cells); int(1 << 20, o.cells, o.cells, 0, o.cells ** 2 - 1, 0); int(0, 0); num(0);
    int(SPRITE, 0, TURNED, 0); byte(...o.colour); int(0, 1); const [w, h] = o.shape.map((x) => x / 2); num(-w, -h, w, -h, -w, h, w, h); int(0, 0);
  });
  return new Uint8Array(out).buffer;
}
// pictures: 4 x 4 different, lighter and darker chips, shards or splinters, soft puffs, a spark, a glint
const draw = {
  chip: (g, r) => { poly(g, 7, () => .24 + r() * .22, r, 1); g.fillStyle = 'rgba(0,0,0,.35)'; poly(g, 5, () => .12 + r() * .16, r, 1, .08); },
  shard: (g, r) => { const s = g.createLinearGradient(-.4, -.4, .4, .4); s.addColorStop(0, 'rgba(255,255,255,.95)'); s.addColorStop(.5, 'rgba(200,225,225,.35)'); s.addColorStop(1, 'rgba(255,255,255,.8)'); g.fillStyle = s; poly(g, 3 + (r() * 2 | 0), () => .2 + r() * .28, r, 1); },
  splinter: (g, r) => { g.beginPath(); g.moveTo(0, -.48); g.lineTo(.03 + r() * .06, -.1 + r() * .3); g.lineTo(.01, .47); g.lineTo(-.03 - r() * .06, r() * .3 - .1); g.fill(); g.fillStyle = 'rgba(60,35,10,.35)'; g.fillRect(-.01, -.4, .02, .8); },
  puff: (g, r) => { for (let i = 0; i < 60; i++) { const a = r() * 6.28, d = r() ** .7 * .3, x = Math.cos(a) * d, y = Math.sin(a) * d, R = .04 + r() * .13, s = g.createRadialGradient(x, y, 0, x, y, R), k = 190 + r() * 65 | 0; s.addColorStop(0, `rgba(${k},${k},${k},.22)`); s.addColorStop(1, `rgba(${k},${k},${k},0)`); g.fillStyle = s; g.fillRect(x - R, y - R, R * 2, R * 2); } },
  spark: (g) => { const s = g.createRadialGradient(0, 0, 0, 0, 0, .5); s.addColorStop(0, '#fff'); s.addColorStop(.25, 'rgba(255,255,255,.8)'); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(-.5, -.5, 1, 1); },
};
const poly = (g, n, R, r, k, off = 0) => { g.beginPath(); for (let i = 0; i < n; i++) { const a = (i + r() * .7) / n * 6.283, d = R() * k; g.lineTo(Math.cos(a) * d + off, Math.sin(a) * d * .8 + off); } g.fill(); };
function picture(name) { const c = document.createElement('canvas'), N = name === 'spark' ? 1 : 4; c.width = c.height = 256; const g = c.getContext('2d'); let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647; for (let i = 0; i < N * N; i++) { g.save(); g.scale(256 / N, 256 / N); g.translate(i % N + .5, (i / N | 0) + .5); const v = 150 + r() * 105 | 0; g.fillStyle = `rgb(${v},${v},${v})`; draw[name](g, r); g.restore(); } return c; }
const STONE = { brick: [150, 88, 66], stone: [196, 172, 132], grey: [150, 150, 146] }, tint = (c, k, a = 255) => [...c.map((x) => Math.min(255, x * k)), a].map(Math.round);
// what each burst is made of. +z is the way the car goes, l how light it is
export const EFFECTS = {
  wall: (l, c) => [['chip.png', 'puff.png'], [node({ tex: 'chip.png', n: 56, from: [.3, 1.2], v: [[-4, .2, -6.5], [4, 6.2, 7]], size: [.03, .13], spin: 9, colour: tint(c, l) }), node({ tex: 'chip.png', n: 80, from: [.3, 1.2], life: [.4, .9], v: [[-5, 0, -8], [5, 7, 8]], size: [.012, .035], colour: tint(c, l) }), node({ tex: 'puff.png', n: 8, life: [.7, 1.5], g: .3, from: [.3, 1.1], v: [[-1.6, 0, -2.8], [1.6, 1.3, 2.6]], size: [.7, 1.2], grow: 1.5, spin: .5, fade: .8, colour: tint(c.map((x) => 120 + x * .35), l * .8, 70) })]],
  glass: (l) => [['shard.png', 'spark.png'], [node({ tex: 'shard.png', n: 90, from: [.2, 1.3], v: [[-3.5, -.5, -5], [3.5, 4, 8]], size: [.03, .15], spin: 12, colour: tint([190, 215, 212], l, 200) }), node({ tex: 'spark.png', n: 40, cells: 1, life: [.2, .9], from: [.2, 1.3], v: [[-3.5, -.5, -5], [3.5, 4, 8]], size: [.015, .05], blend: ADD, fade: .15, colour: tint([210, 235, 240], .25 + l * .75) })]],
  wood: (l) => [['splinter.png', 'puff.png'], [node({ tex: 'splinter.png', n: 60, from: [.2, .9], v: [[-3.5, .3, -5], [3.5, 5.5, 8]], size: [.06, .34], spin: 14, colour: tint([188, 150, 104], l) }), node({ tex: 'puff.png', n: 3, life: [.5, 1], g: .3, v: [[-1, 0, -1], [1, 1, 3]], size: [.5, .8], grow: 1.2, fade: .6, colour: tint([190, 180, 165], l * .8, 45) })]],
  sparks: () => [['spark.png'], [node({ tex: 'spark.png', n: 60, cells: 1, life: [.18, .8], from: [0, .12], v: [[-4.5, .3, -4], [4.5, 5.5, 8]], size: [.018, .05], blend: ADD, fade: .2, colour: [255, 178, 88, 255] }), node({ tex: 'spark.png', n: 16, cells: 1, life: [.05, .13], from: [0, .05], g: 0, size: [.5, 1.3], grow: 3, shape: [.035, .7], blend: ADD, fade: .06, colour: [255, 205, 140, 230] })]],
};
export class Bursts extends THREE.Mesh {
  constructor(renderer) {
    super(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'void main(){ gl_Position = vec4(2., 2., 2., 1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.); }' })); this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); this.r = renderer; this.frustumCulled = false; this.renderOrder = 1e6; this.visible = false; this.left = 0; this.made = {}; this.light = -1; this.count = 0;
    this.onBeforeRender = (r, s, camera) => this.paint(r, camera);                            // the last thing drawn, so it is hidden behind walls and cars and still smoothed with them
  }
  async load(base = 'vendor/effekseer/') {
    await new Promise((ok, no) => { const s = document.createElement('script'); s.src = base + 'effekseer.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); }); const E = globalThis.effekseer; await new Promise((ok, no) => E.initRuntime(base + 'effekseer.wasm', ok, no));
    const pics = {}; const fx = E.createContext(); fx.init(this.r.getContext(), { instanceMaxCount: 3000, squareMaxCount: 3000 }); fx.setResourceLoader((path, ok) => ok(pics[path] ??= picture(path.split("/").pop().slice(0, -4)))); fx.setRestorationOfStatesFlag(false); this.r.resetState(); this.fx = fx; this.lit(1); return this;
  }
  // how light it is outside, 0..1: written into every burst that is not itself a light
  lit(l) { l = Math.max(.25, Math.min(1, Math.round(l * 8) / 8)); if (!this.fx || l === this.light || this.left > 0) return; this.light = l; for (const e of Object.values(this.made)) this.fx.releaseEffect(e); this.made = {}; const add = (id, [textures, nodes]) => this.made[id] = this.fx.loadEffect(burst(textures, nodes), 1); for (const k in STONE) add(k, EFFECTS.wall(l, STONE[k])); for (const k of ['glass', 'wood', 'sparks']) add(k, EFFECTS[k](l)); this.r.resetState(); }
  // kind: brick, stone, grey, glass, wood or sparks; dx, dz the way it flies; k how hard, 1 is a good hit
  play(kind, x, y, z, dx, dz, k = 1) { const e = this.made[kind]; if (!e?.isLoaded || this.fx.getRestInstancesCount() < 400) return false; const h = this.fx.play(e, x, y, z); h.setRotation(0, Math.atan2(dx, dz), 0); h.setScale(k, k, k); this.left = 1.8; this.count++; return true; }
  step(dt) { this.visible = this.left > 0; if (!this.visible) return; this.left -= dt; this.fx.update(dt * RATE); }
  // resetState forgets which picture is being drawn to, so that is handed back
  paint(r, camera) { const to = r.getRenderTarget(); this.fx.setProjectionMatrix(camera.projectionMatrix.elements); this.fx.setCameraMatrix(camera.matrixWorldInverse.elements); this.fx.draw(); r.resetState(); r.setRenderTarget(to); }
}
// which of the three stones a wall colour is nearest to
export const stoneOf = ([r, g, b]) => r > b * 1.45 && r > g * 1.3 ? 'brick' : r > b * 1.15 ? 'stone' : 'grey';
