// The automatic quality, against pretend computers. node tests/pace.test.mjs
import assert from 'node:assert/strict'; import { Pace, level } from '../js/pace.js';
// card: ms at full resolution; js: ms of script; knows: does the browser tell the card's time; hz: the screen
const run = ({ card, js = 4, knows = true, hz = 60, frames = 4000, helps = .6 }) => { const p = new Pace(); let c = card, s = js, eased = 0, moves = 0, gap = 0; for (let i = 0; i < frames; i++) { const g = c * (.25 + .75 * p.scale ** 2), need = Math.max(g, s), v = 1000 / hz; gap = Math.ceil(need / v - 1e-6) * v; if (knows) p.card(g); const r = p.frame(gap, s); if (r?.moved && i > frames / 2) moves++; if (r?.ease) { eased++; c *= helps; s *= helps; } } return { scale: p.scale, eased, moves, fps: 1000 / gap }; };
for (const knows of [true, false]) {
  let r = run({ card: 8, knows }); assert.ok(r.scale === 1 && !r.eased && r.fps > 59, 'a fast computer keeps everything');
  r = run({ card: 22, knows }); assert.ok(r.scale < 1 && r.scale >= .6 && !r.eased && r.fps > 59, 'a slower one gives up resolution, not scenery'); assert.ok(r.moves <= 6, 'and does not keep changing its mind: ' + r.moves);
  r = run({ card: 50, knows }); assert.ok(r.eased >= 1 && r.fps > 59, 'a slow one gives up scenery too');
  r = run({ card: 6, js: 24, knows }); assert.ok(r.eased >= 1 && r.fps > 59, 'a slow processor gets less traffic');
}
const r = run({ card: 5, js: 3, hz: 30 }); assert.ok(r.scale === 1 && !r.eased, 'a 30 Hz screen costs nothing');
for (const [n, want] of [['ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0, D3D11)', 3], ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)', 1], ['ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11)', 1], ['ANGLE (AMD, AMD Radeon RX 7800 XT Direct3D11)', 3], ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', 2], ['ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 Direct3D11)', 2], ['', 2]]) assert.equal(level(n), want, n);
console.log('pace: ok');
