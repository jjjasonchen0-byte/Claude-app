import { GROUND } from './data.js';
// Engines, tyres, wind, rain, city, birds, horns and crashes are recordings (assets/sound, cut by tools/sounds.py; who made
// them is in README.md). Made from maths: the electric motor, the Sydney crossing button, splashes and the radio's slow tune.
const DIR = 'assets/sound/', FOUR = ['four1', 'four2', 'four3', 'four4', 'four5', 'four6', 'four7'];
// which recorded engine a car has, and how many times as often it fires as that engine does at the same speed. A six is the
// four's recording at one and a half times the pitch, because that is how much more often it fires.
export const voice = (k) => k.ev ? null : /diesel/.test(k.about) ? [['diesel0', 'diesel1', 'diesel2'], 1] : /V8/.test(k.about) ? [['eight0', 'eight1', 'eight2', 'eight3', 'eight4', 'eight5'], 1] : /six|V6/.test(k.about) ? [FOUR, 1.5, 'six0'] : [['four0', ...FOUR], 1];
// the loops of a car with the engine speed each was recorded at
export const loops = (k, index) => { const v = voice(k); return v ? [...(v[2] ? [[v[2], index[v[2]].rpm]] : []), ...v[0].map((n) => [n, index[n].rpm / v[1]])] : []; };
// how loud each loop is at an engine speed: only the two on either side of it sound
export const blend = (list, rpm) => { const i = list.findIndex((l) => l[1] >= rpm), out = list.map(() => 0); if (i < 1) out[i < 0 ? list.length - 1 : 0] = 1; else { const [a, b] = [list[i - 1][1], list[i][1]], t = Math.log(rpm / a) / Math.log(b / a) * Math.PI / 2; out[i - 1] = Math.cos(t); out[i] = Math.sin(t); } return out; };
const some = (list) => list[Math.floor(Math.random() * list.length)], num = (n, k) => Array.from({ length: k }, (_, i) => n + i);
const BUMP = num('bump', 3), CRASH = num('crash', 3), GLASS = num('glass', 3), WOOD = num('wood', 3), POLE = num('pole', 2), BUSH = num('bush', 2), HORN = num('horn', 3);
export class Sound {
  constructor() { this.vol = .8; this.music = false; this.buf = {}; this.bird = 25; }
  // must be called from a click
  start() {
    if (this.ctx) { this.ctx.resume?.().catch(() => {}); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const c = this.ctx = new A(), out = this.out = c.createGain(), comp = c.createDynamicsCompressor(); out.gain.value = this.vol; out.connect(comp).connect(c.destination); c.resume?.().catch(() => {});
    const noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = noise;
    const gain = this.gain = (v, to = out) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    this.engF = c.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.Q.value = .5; this.engF.connect(this.eng = gain(0)); this.mus = gain(0); this.tick = 0; this.bar = 0;
    const o = this.osc = c.createOscillator(); o.type = 'triangle'; o.connect(this.hum = gain(0)); o.start();                                         // the electric motor
    this.ready = this.load().catch((e) => console.warn('No recorded sounds: ' + e.message));
  }
  async load() {
    const get = async (n) => { const r = await fetch(DIR + n); if (!r.ok) throw new Error(n + ' ' + r.status); return r; }, index = this.index = await (await get('index.json')).json();
    await Promise.all(Object.keys(index).map(async (n) => { this.buf[n] = await this.ctx.decodeAudioData(await (await get(n + '.ogg')).arrayBuffer()); }));
    this.bed = {}; for (const n of ['skid', 'scrape', 'gravel', 'wind', 'road', 'city', 'birds', 'dusk', 'rain', 'roof']) this.bed[n] = this.round(n, this.out);
  }
  // a loop that goes round for ever, silent until its gain is raised
  round(n, to) { const s = this.ctx.createBufferSource(), g = this.gain(0, to), l = this.index[n]; s.buffer = this.buf[n]; s.loop = true; s.loopStart = l.a; s.loopEnd = l.b; s.connect(g); s.start(0, l.a + Math.random() * (l.b - l.a)); return { s, g: g.gain, rate: s.playbackRate, stop() { s.stop(); g.disconnect(); } }; }
  // one blow
  play(n, vol, rate = 1, low = 20000) { const c = this.ctx, b = this.buf[n]; if (!c || !b || vol < .004) return; const s = c.createBufferSource(), f = c.createBiquadFilter(); s.buffer = b; s.playbackRate.value = rate; f.type = 'lowpass'; f.frequency.value = low; s.connect(f).connect(this.gain(vol)); s.start(); }
  level(v) { this.vol = v; if (this.ctx) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, .05); }
  tone(f, len, vol, type = 'sine', to = this.out, at = 0, slide = 0) { const c = this.ctx; if (!c) return; const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f + slide), t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0004, t + len); o.connect(g).connect(to); o.start(t); o.stop(t + len + .02); }
  horn(vol = .5, k = 1) { this.play(HORN[Math.floor(k * 10) % 3], vol, k); }
  hit(v) { this.play(some(BUMP), Math.min(.9, .06 + v * .09), .8 + Math.random() * .3, Math.min(18000, 500 + v * v * 160)); }
  // metal folding, then glass raining down
  crash(v) { if (v < 2.5) return this.hit(v); const k = Math.min(1, v / 14); this.hit(v); this.play(some(CRASH), .25 + k * .75, .85 + Math.random() * .25, 1500 + k * 18000); if (v > 6) this.play(some(GLASS), .15 + k * .45, .85 + Math.random() * .3); }
  // a post rings, wood cracks, leaves rustle, water closes over the car
  burst(type, f, q, len, vol, at = 0) { const c = this.ctx; if (!c) return; const t = c.currentTime + at, s = c.createBufferSource(), g = c.createGain(), b = c.createBiquadFilter(); s.buffer = this.noise; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len); s.connect(b).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + len + .05); }
  clank(v, f) { const k = Math.min(1, v / 12); this.hit(Math.min(5, 1 + v * .3)); this.play(some(POLE), .2 + k * .6, Math.min(1.5, Math.max(.6, f / 240))); }
  crack(v) { const k = Math.min(1, v / 12); this.play(some(WOOD), .15 + k * .7, .85 + Math.random() * .3); this.rustle(v); }
  rustle(v) { this.play(some(BUSH), Math.min(.7, .12 + v * .05), .85 + Math.random() * .3); }
  splash() { this.burst('lowpass', 900, .5, 1.6, .9); this.burst('highpass', 1800, .4, 1.1, .35, .1); }
  // walk: 0 wait, 1 go; near: 0…1 how close the nearest crossing is; hour: the clock, for birds by day and insects at night
  step(dt, p, { walk = 0, near = 0, rain = 0, inside = 0, hour = 12 } = {}) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const on = GROUND[p.surf || 0], t = c.currentTime, set = (a, v, k = .04) => a.setTargetAtTime(v, t, k), v = p.speed, down = p.air ? 0 : 1, ear = inside ? .4 : 1;
    set(this.osc.frequency, 60 + p.rpm * .07); set(this.hum.gain, p.k.ev ? Math.min(1, v / 5) * (.006 + p.thr * .018) * ear : 0);
    if (this.bed) {
      if (this.car !== p.k) { this.car = p.k; for (const l of this.turn || []) l.stop(); this.list = loops(p.k, this.index); this.turn = this.list.map((l) => this.round(l[0], this.engF)); }
      const loud = blend(this.list.length ? this.list : [['', 1]], p.rpm); this.turn.forEach((l, i) => { set(l.g, loud[i], .03); set(l.rate, p.rpm / this.list[i][1], .025); });
      set(this.eng.gain, (.28 + p.thr * .55 + Math.min(.2, p.rpm / 30000)) * (inside ? .75 : 1)); set(this.engF.frequency, inside ? 420 + p.rpm * .1 + p.thr * 900 : 1100 + p.rpm * .5 + p.thr * 9000);
      const sk = Math.min(1, p.skid || 0) * down, dirt = on.soft || on.hiss[0] > 200, out = Math.min(1, Math.max(0, (Math.hypot(p.x, p.z) - 1300) / 1500)), day = Math.min(1, Math.max(0, Math.min(hour - 5, 19.5 - hour))), calm = ear * (1 - rain * .8) / (1 + v * .06), b = this.bed;
      set(b.skid.g, !dirt && sk > .12 ? sk * 1.1 * (1 - p.wet * .7) * ear : 0, .05); set(b.skid.rate, .82 + Math.min(.3, v * .008)); set(b.gravel.g, dirt ? Math.min(1, v * .08 * (on.soft ? .7 : 1) + sk) * down * ear : 0, .06); set(b.gravel.rate, .7 + Math.min(.6, v * .025));
      set(b.scrape.g, Math.min(.8, p.scrape * .08) * ear); set(b.scrape.rate, .8 + Math.min(.4, v * .015));
      set(b.wind.g, Math.min(1, (v / 50) ** 2 * .9) * (inside ? .5 : 1), .1); set(b.wind.rate, .8 + Math.min(.5, v / 100)); set(b.road.g, Math.min(.9, v * .022 * (dirt ? .4 : on.hiss[1])) * down, .06); set(b.road.rate, .7 + Math.min(.7, v * .016));
      set(b.city.g, (.5 - out * .38) * (.35 + day * .65) * calm, .5); set(b.birds.g, (.12 + out * .4) * day * calm, .5); set(b.dusk.g, (.05 + out * .3) * (1 - day) * calm, .5); set(b.rain.g, inside ? rain * .1 : rain * .4, .3); set(b.roof.g, inside ? rain * .5 : 0, .3);
      if ((this.bird -= dt) < 0) { this.bird = 45 + Math.random() * 90; if (out && day && !rain) this.play(some(['kookaburra', 'magpie']), .35 * out * calm, .95 + Math.random() * .1); }
    }
    // the PB/5 crossing button: slow tock to wait, quick run to walk
    this.tick -= dt; if (this.tick <= 0) { this.tick = walk ? .115 : 1.05; if (near > .02) this.tone(walk ? 960 : 520, .035, .10 * near * near, 'square'); }
    set(this.mus.gain, this.music ? .5 : 0, .6); if (this.music) { this.beat = (this.beat || 0) - dt; if (this.beat <= 0) { this.beat += .3; const i = this.bar++, chord = [[0, 7, 11, 16], [-4, 3, 7, 12], [-7, 0, 4, 9], [-2, 5, 9, 14]][(i >> 5) % 4], n = (k) => 220 * 2 ** ((chord[k % 4] + 12 * (k >> 2)) / 12); if (i % 32 === 0) for (const k of [0, 1, 2, 3]) this.tone(n(k) / 2, 10, .05, 'triangle', this.mus); if (i % 8 === 0) this.tone(n(0) / 4, 1.8, .16, 'sine', this.mus); const h = Math.sin(i * 12.9898 + (i >> 4)) * 43758.5 % 1; if (Math.abs(h) > .45) this.tone(n((Math.abs(h) * 97 | 0) % 7), 1.1, .035, 'sine', this.mus); if (i % 4 === 2) this.tone(6200, .03, .012, 'square', this.mus); } }
  }
}
