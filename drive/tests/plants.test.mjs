// Shapes of the trees and what grows where.   node tests/plants.test.mjs
import assert from 'node:assert/strict';
import { SPEC, SHRUB, SOLID, grow, growShrub, species, byTheSea } from '../js/plants.js';
const sound = (m, id) => { assert(m.count && m.i.length % 3 === 0 && Math.max(...m.i) < m.count, id); for (const [a, s] of [[m.p, 3], [m.n, 3], [m.u, 2], [m.b, 4]]) assert(a.length === m.count * s && a.every(Number.isFinite), id); assert(m.u.every((v) => v >= 0 && v <= 1), id + ': outside the picture'); };
SPEC.forEach((K, k) => { const near = grow(K, false, 11 + k * 7), far = grow(K, true, 11 + k * 7); for (const m of [near, far]) { sound(m, K.id); let r = 0, h = 0, wood = 0; for (let i = 0; i < m.count; i++) { r = Math.max(r, Math.hypot(m.p[i * 3], m.p[i * 3 + 2])); h = Math.max(h, m.p[i * 3 + 1]); if (m.b[i * 4 + 2] > .5) { wood++; assert.equal(m.u[i * 2], SOLID[0]); } } assert(wood > 9 && h > K.h * .9 && h < K.h * 1.3 && r > K.w * .85 && r < K.w * 1.5, `${K.id}: ${r.toFixed(1)} wide, ${h.toFixed(1)} high`); }
  assert(near.i.length / 3 < 8000 && far.i.length < near.i.length * .4, K.id + ' is too heavy'); });
SHRUB.forEach((K, k) => { const m = growShrub(k); sound(m, K.id); let lo = 9; for (let i = 1; i < m.p.length; i += 3) lo = Math.min(lo, m.p[i]); assert(lo < .2, K.id + ' floats'); });
// a thousand trees in five places
const mix = (x, z, size, wood) => { const c = {}; for (let i = 0; i < 1000; i++) { const s = SPEC[species(x, z, size, wood, (i + .5) / 1000)].id; c[s] = (c[s] || 0) + 1; } return c; }, share = (c, ...ids) => ids.reduce((s, id) => s + (c[id] || 0), 0) / 1000;
assert(byTheSea(7250, -8000) && !byTheSea(0, 0) && !byTheSea(-28700, -11160)); assert(share(mix(7250, -8000, 4), 'Norfolk Island pine') > .05); assert(share(mix(-28700, -11160, 4), 'Norfolk Island pine') < .02);
assert(share(mix(-6300, -9600, 4, true), 'spotted gum', 'ironbark') > .65 && !mix(-6300, -9600, 4, true).palm); assert(share(mix(-2700, 3100, 4), 'London plane') > share(mix(-28700, -11160, 4), 'London plane') * 1.5); assert(share(mix(-10300, 1800, 1.5), 'bottlebrush', 'cypress', 'lilly pilly') > share(mix(-10300, 1800, 6), 'bottlebrush', 'cypress', 'lilly pilly') * 3);
console.log('plants ok', SPEC.length, 'species');
