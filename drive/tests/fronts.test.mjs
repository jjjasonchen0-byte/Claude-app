// node --import ./tests/three.mjs tests/fronts.test.mjs   – the shops at street level: whole walls, sensible floors, and known shops on their real streets
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { loadCity } from '../js/data.js'; import { KIND, walk } from '../js/frontage.js';
globalThis.fetch = async (u) => new Response(readFileSync(new URL('../' + u, import.meta.url)));
const C = await loadCity(); let units = 0, high = 0, twins = 0, awnings = 0;
for (const [b, edges] of C.fronts) for (const [k, f] of edges) {
  const top = C.A.bb[b * 11 + 4] / 10; assert(f.top <= top + .01 && f.top > -5, `front ${b}/${k} ends inside its building: ${f.top.toFixed(1)} of ${top}, ${f.units.length} units`); if (!f.units.length) { twins++; continue; } awnings += f.awn; let at = 0;
  for (const u of f.units) {
    units++; assert(Math.abs(u.a - at) < .11 && u.w > 0, `units of ${b}/${k} follow each other`); at = u.a + u.w; assert(u.kind >= 0 && u.kind <= KIND.GOODS && typeof u.name === 'string' && u.board.length === 2); assert(u.door < 0 || u.door < u.w + .1, 'a door is in its own unit');
    const s = u.a + (u.door >= 0 ? u.door : u.w / 2), step = u.y - walk(C, f.ax + f.dx * s + f.nx, f.az + f.dz * s + f.nz); if (u.door >= 0 && [KIND.SHOP, KIND.CAFE, KIND.GROCER, KIND.FASTFOOD].includes(u.kind) && Math.abs(step) > .5) high++;
  }
  assert(Math.abs(at - f.l) < .11, `units of ${b}/${k} fill the wall`);
}
assert(units > 15000 && awnings > 2500, `${units} units, ${awnings} awnings`); assert(!twins, `${twins} walls are there twice: they flicker`); assert(high < units * .01, `${high} shop doors are more than half a metre off the footpath`);
// where some shops really are: name, street, side it faces ([x, z] of its front looking out), and the way it looks
const near = (n, x, z, r) => C.signs.filter((s) => s[5].toLowerCase().includes(n) && Math.hypot(s[0] - x, s[1] - z) < r), at = (lon, lat) => [(lon - 151.2093) * 92534, (-33.8688 - lat) * 110924];
for (const [n, lon, lat, r] of [['apple', 151.2071, -33.8688, 60], ['dymocks', 151.2073, -33.8698, 70], ['louis vuitton', 151.2073, -33.8681, 90], ['zara', 151.2084, -33.8703, 90], ['sephora', 151.2084, -33.8696, 90], ['h&m', 151.2084, -33.8690, 160]]) assert(near(n, ...at(lon, lat), r).length, `${n} is on its street`);
console.log(`ok: ${units.toLocaleString('en')} units, ${C.signs.length.toLocaleString('en')} with a name, ${awnings.toLocaleString('en')} walls with awnings, ${high} high steps`);
