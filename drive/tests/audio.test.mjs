// every car has a recorded engine that covers its whole range, and every recording is there and whole
import assert from 'node:assert'; import test from 'node:test'; import { readFileSync, readdirSync, statSync } from 'node:fs';
import { blend, loops, voice } from '../js/audio.js'; import { CARS } from '../js/cars.js';
const dir = new URL('../assets/sound/', import.meta.url), index = JSON.parse(readFileSync(new URL('index.json', dir)));
test('the files are the ones in the index', () => {
  assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith('.ogg')).sort(), Object.keys(index).map((n) => n + '.ogg').sort());
  for (const n in index) assert.equal(statSync(new URL(n + '.ogg', dir)).size, index[n].bytes, n);
});
test('an engine never plays far from the speed it was recorded at', () => {
  const heard = new Set(); for (const [id, k] of Object.entries(CARS)) {
    if (k.ev) { assert.equal(voice(k), null); continue; } const list = loops(k, index); heard.add(list[0][0]);
    for (let r = k.idle * .95; r <= k.red * 1.03; r += 50) { const g = blend(list, r); const power = g.reduce((a, v) => a + v * v, 0), i = g.indexOf(Math.max(...g)), rate = r / list[i][1]; assert.ok(rate > .58 && rate < 1.72, `${id} at ${r} rpm plays ${list[i][0]} at ${rate.toFixed(2)}`); assert.ok(Math.abs(power - 1) < .001, `${id} at ${r}`); }
  } assert.deepEqual([...heard].sort(), ['diesel0', 'eight0', 'four0', 'six0']);
});
