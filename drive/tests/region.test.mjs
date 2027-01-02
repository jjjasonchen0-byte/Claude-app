// A square of the map is thrown away only once it is completely built.   node --import ./tests/three.mjs tests/region.test.mjs
import './three.mjs';
import assert from 'node:assert/strict';
const { Region } = await import('../js/region.js'), gone = [], far = 20 * 4096 + 20, half = far + 1;
const R = Object.assign(Object.create(Region.prototype), { tiles: new Map([[far, { done: true }], [half, { done: false }]]), wait: new Map(), jobs: [], bad: new Map(), age: 0, reach: 1000, area: [0, 0, 0, 0], box: [0, 0, 0, 0], helpers: [], want: () => [], drop(k) { gone.push(k); this.tiles.delete(k); } });
const pass = () => { R.age = 0; try { R.update(0, 0, 0); } catch (e) { if (!gone.length) throw e; } };      // the part after the clean-up needs a graphics card
pass(); assert.deepEqual(gone, [far]); R.tiles.get(half).done = true; pass(); assert.deepEqual(gone, [far, half]); console.log('region ok');
