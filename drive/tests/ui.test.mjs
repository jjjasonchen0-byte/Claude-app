// The page and the script agree on their names, and the arrow keys reach every button.   node --import ./tests/three.mjs tests/ui.test.mjs
import './three.mjs';
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), page = read('index.html'), ids = [...page.matchAll(/ id="([\w-]+)"/g)].map((m) => m[1]), used = [...(read('js/main.js') + read('js/hud.js') + read('js/settings.js')).matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]);
assert.equal(new Set(ids).size, ids.length, 'an id is used twice'); for (const u of used) assert(ids.includes(u), `no #${u} in the page`); for (const [, t] of page.matchAll(/data-tab="(\w+)"/g)) assert(ids.includes('p-' + t) && ids.includes('t-' + t)); assert(page.includes('name="claude:search"'));
const { ahead } = await import('../js/hud.js'), box = (x, y, w = 100, h = 40) => ({ left: x, right: x + w, top: y, bottom: y + h });
// tabs above, cars three to a row, colours below, one wide button at the end
const B = [...[0, 110, 220, 330].map((x) => box(x, 0)), ...[0, 170, 340].map((x) => box(x, 80, 160)), ...[0, 170].map((x) => box(x, 130, 160)), ...[0, 60, 120, 180].map((x) => box(x, 260, 50, 50)), box(0, 360, 160)], go = (i, dx, dy) => ahead(B[i], B.map((b, k) => k === i ? { left: 1e6, right: 1e6, top: 1e6, bottom: 1e6 } : b), dx, dy);
assert.equal(go(0, 1, 0), 1); assert.equal(go(1, 0, 1), 4); assert.equal(go(4, 1, 0), 5); assert.equal(go(6, 0, 1), 8); assert.equal(go(7, 0, 1), 10); assert.equal(go(10, 1, 0), 11); assert.equal(go(12, 0, 1), 13); assert.equal(go(13, 0, -1), 10); assert.equal(ahead(B[0], B.slice(1), -1, 0), -1);
const seen = new Set([0]), todo = [0]; while (todo.length) { const i = todo.pop(); for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = go(i, ...d); if (k >= 0 && B[k] && !seen.has(k)) { seen.add(k); todo.push(k); } } } assert.equal(seen.size, B.length, 'a button nobody can reach');
// settings: a list goes round, a bar stops at its ends and stays on its steps
const { step } = await import('../js/settings.js'); let v = 2; const list = { list: [['a', 0], ['b', 1], ['c', 2]], get: () => v }, bar = { bar: [0, 1, .05], get: () => v };
assert.equal(step(list, 1), 0); assert.equal(step(list, -1), 1); v = 'gone'; assert.equal(step(list, 1), 0); v = 1; assert.equal(step(bar, 1), 1); v = .1; assert.equal(step(bar, 1), .15); assert.equal(step(bar, -1), .05); v = 0; assert.equal(step(bar, -1), 0);
for (const f of ['main.js', 'audio.js', 'hud.js']) assert(!/\.mute\(|set\.sound\s*=\s*[^=]/.test(read('js/' + f)));
console.log('ui ok', ids.length, 'names');
