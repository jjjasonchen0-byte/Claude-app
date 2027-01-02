// The toy city's geometry from OpenFreeMap's vector tiles (the app's own base map): per tile, flat ground
// layers, the water's mask and banks, bridges and piers, buildings. Units: metres round CENTRE, x east, z south.
import fs from 'node:fs'; import { createRequire } from 'node:module';
const require = createRequire((process.env.CITY_DATA || new URL('../out/city-data', import.meta.url).pathname) + '/three/');
const { VectorTile, classifyRings } = await import(require.resolve('@mapbox/vector-tile')); const PB = await import(require.resolve('pbf')); const Pbf = PB.default || PB.PbfReader;
const EC = await import(require.resolve('earcut')); const earcut = EC.default;
const CENTRE = { lat: -33.858, lon: 151.225 };
const R = 6378137, cosL = Math.cos(CENTRE.lat * Math.PI / 180);
const mx = (lon) => R * lon * Math.PI / 180, my = (lat) => -R * Math.asinh(Math.tan(lat * Math.PI / 180));
const C = { x: mx(CENTRE.lon), y: my(CENTRE.lat) };
export const toWorld = (lat, lon) => [(mx(lon) - C.x) * cosL, (my(lat) - C.y) * cosL];
const N = 2 ** 14, WORLD = 2 * Math.PI * R;
const tileX = (x) => (x / N * WORLD - WORLD / 2 - C.x) * cosL, tileY = (y) => (y / N * WORLD - WORLD / 2 - C.y) * cosL;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const OUT = 'city'; fs.mkdirSync(OUT, { recursive: true });
const COL = { land: '#f4f1ea', residential: '#f1ece2', wood: '#bfe0a6', grass: '#cdeab6', park: '#c6e6af', sand: '#f8ecc4', pitch: '#b9dfa0', school: '#f0eed2', rock: '#e4ded2', casing: '#dcd6ca', road: '#ffffff', motorway: '#fff0cc', motorCasing: '#ecdcb6', rail: '#b9b4ab', pool: '#a6d2f5', commercial: '#f2ece6', hospital: '#f7e8ed', rw: '#e9e5dd' };
const WIDTH = { motorway: 24, trunk: 18, primary: 17, secondary: 14, tertiary: 12, minor: 8.5, busway: 8 };
const OPERA = toWorld(-33.85678, 151.2153), BR0 = toWorld(-33.8560, 151.2087), BR1 = toWorld(-33.8480, 151.2130);
const segd = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz); };
const E0 = toWorld(-33.8556, 151.2085), E1 = toWorld(-33.8489, 151.2127); // (between the ends of its approaches)
const apart = (pts) => { const out = []; let run = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[i + 1]; if (b) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 25)); for (let j = 0; j < n; j++) { const q = [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]; const near = segd(q[0], q[1], E0, E1) < 48; if (near) { if (run.length > 1) out.push(run); run = []; } else if (j === 0 || !run.length) run.push(q); } } else if (segd(a[0], a[1], E0, E1) >= 48) run.push(a); } if (run.length > 1) out.push(run); return out; };
const idx = []; let tot = { ground: 0, bld: 0, polys: 0, water: 0, trees: 0 };
const heights = []; // for the light bake: [ring pts…, height]
for (const f of fs.readdirSync('tiles')) {
  const [tx, ty] = f.replace('.pbf', '').split('_').map(Number);
  const t = new VectorTile(new Pbf(fs.readFileSync('tiles/' + f)));
  const x0 = tileX(tx), z0 = tileY(ty), size = tileX(tx + 1) - x0, k = size / 4096;
  const W = (p) => [x0 + p.x * k, z0 + p.y * k];
  const g = { p: [], c: [] }, bridge = { p: [], c: [], n: [] }, water = { p: [] }, bank = { p: [] }, bld = { p: [], n: [], c: [], h: [] }, trees = [];
  const inTile = (x, z) => x >= x0 && x < x0 + size && z >= z0 && z < z0 + size;
  const fill = (rings, col, to = g, y = 0) => {
    const flat = [], holes = []; rings.forEach((r, i) => { if (i) holes.push(flat.length / 2); for (const q of r) flat.push(...W(q)); });
    const ix = earcut(flat, holes); for (const i of ix) { to.p.push(flat[i * 2], y, flat[i * 2 + 1]); to.c?.push(...col); to.n?.push(0, 1, 0); }
  };
  const polys = (layer, fn) => { const L = t.layers[layer]; if (!L) return; for (let i = 0; i < L.length; i++) { const ft = L.feature(i); if (ft.type !== 3) continue; for (const poly of classifyRings(ft.loadGeometry())) fn(poly.map((r) => r.slice(0, -1)), ft.properties, i); } };
  // flat land
  const rect = [[{ x: 0, y: 0 }, { x: 4096, y: 0 }, { x: 4096, y: 4096 }, { x: 0, y: 4096 }]];
  fill(rect, hex(COL.land));
  const area = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p.x * q.y - q.x * p.y; } return Math.abs(a / 2) * k * k; };
  const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i].y > y) !== (r[j].y > y) && x < (r[j].x - r[i].x) * (y - r[i].y) / (r[j].y - r[i].y) + r[i].x) c = !c; return c; };
  const greens = [];
  polys('landuse', (r, p) => { const c = { residential: 'residential', suburb: null, school: 'school', university: 'school', college: 'school', commercial: 'commercial', retail: 'commercial', industrial: 'commercial', hospital: 'hospital', railway: 'rw', military: 'residential' }[p.class]; if (c) fill(r, hex(COL[c])); });
  polys('landcover', (r, p) => { const c = { wood: 'wood', grass: p.subclass === 'golf_course' || p.subclass === 'park' ? 'park' : 'grass', sand: 'sand', rock: 'rock', wetland: 'grass' }[p.class]; if (c) fill(r, hex(COL[c])); if (c === 'wood' || c === 'park') greens.push([r, c]); });
  polys('landuse', (r, p) => { if (p.class === 'pitch' || p.class === 'track') fill(r, hex(COL.pitch)); });
  // streets: casings, then fills
  const T = t.layers.transportation, roads = [];
  for (let i = 0; T && i < T.length; i++) { const ft = T.feature(i), p = ft.properties; if (ft.type !== 2 || p.brunnel === 'tunnel') continue; const rail = p.class === 'rail'; const w = rail ? 3.2 : WIDTH[p.class]; if (!w || /construction/.test(p.class)) continue; if (rail && p.service) continue; for (const l of ft.loadGeometry()) { const pts = l.map(W).filter((q, j, a) => !j || Math.hypot(q[0] - a[j - 1][0], q[1] - a[j - 1][1]) > 0.5); if (pts.length > 1) for (const part of apart(pts)) roads.push({ pts: part, w: p.ramp ? w * 0.6 : w, cls: rail ? 'rail' : p.class, br: p.brunnel === 'bridge' }); } }
  const ribbon = (pts, w, col, to, y) => {
    const L = [], Rr = [];
    for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(pts.length - 1, i + 1)]; let d1 = [b[0] - a[0], b[1] - a[1]], d2 = [c[0] - b[0], c[1] - b[1]]; const l1 = Math.hypot(...d1) || 1, l2 = Math.hypot(...d2) || 1; d1 = i ? [d1[0] / l1, d1[1] / l1] : [d2[0] / l2, d2[1] / l2]; d2 = i < pts.length - 1 ? [d2[0] / l2, d2[1] / l2] : d1; let m = [d1[0] + d2[0], d1[1] + d2[1]]; const ml = Math.hypot(...m) || 1; m = [m[0] / ml, m[1] / ml]; const cs = Math.max(0.5, m[0] * d1[0] + m[1] * d1[1]); const n = [-m[1] * w / 2 / cs, m[0] * w / 2 / cs]; L.push([b[0] + n[0], b[1] + n[1]]); Rr.push([b[0] - n[0], b[1] - n[1]]); }
    for (let i = 0; i < pts.length - 1; i++) { for (const q of [L[i], Rr[i], L[i + 1], L[i + 1], Rr[i], Rr[i + 1]]) { to.p.push(q[0], y, q[1]); to.c.push(...col); to.n?.push(0, 1, 0); } }
  };
  const order = ['minor', 'busway', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'];
  roads.sort((a, b) => order.indexOf(a.cls) - order.indexOf(b.cls));
  for (const r of roads) if (r.cls !== 'rail' && r.cls !== 'minor') ribbon(r.pts, r.w + 4, hex(r.cls === 'motorway' ? COL.motorCasing : COL.casing), g, 0);
  for (const r of roads) ribbon(r.pts, r.w, hex(r.cls === 'rail' ? COL.rail : r.cls === 'motorway' ? COL.motorway : COL.road), g, 0);
  // water
  const edge = (a, b) => (a.x === b.x && (a.x <= 0 || a.x >= 4096)) || (a.y === b.y && (a.y <= 0 || a.y >= 4096));
  const wpolys = [];
  polys('water', (r, p) => { if (p.class === 'swimming_pool') return fill(r, hex(COL.pool)); if (p.class === 'pond' || p.class === 'lake') { if (area(r[0]) < 60000) return fill(r, hex(COL.pool)); } if (p.brunnel === 'tunnel') return; wpolys.push(r); fill(r, null, { p: water.p }, 0);
    for (const ring of r) for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; if (edge(a, b)) continue; const A = W(a), B = W(b); bank.p.push(A[0], 0, A[1], A[0], -12, A[1], B[0], 0, B[1], B[0], 0, B[1], A[0], -12, A[1], B[0], -12, B[1]); } });
  const wet = (x, y) => wpolys.some((r) => inRing(x, y, r[0]) && !r.slice(1).some((h) => inRing(x, y, h)));
  // bridges and piers: thin slabs over the water
  const slab = (rings, col, y, th) => { fill(rings, col, bridge, y); const dk = col.map((v) => v * 0.86); for (const ring of rings) for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; if (edge(a, b)) continue; const A = W(a), B = W(b); const l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, n = [(B[1] - A[1]) / l, 0, -(B[0] - A[0]) / l]; for (const q of [[A, y], [A, y - th], [B, y], [B, y], [A, y - th], [B, y - th]]) { bridge.p.push(q[0][0], q[1], q[0][1]); bridge.c.push(...dk); bridge.n.push(...n); } } };
  const nearBridge = (r) => { return r.some((q) => { const c = W(q); return segd(c[0], c[1], E0, E1) < 45; }); };
  polys('transportation', (r, p) => { if (p.class === 'pier') slab(r, hex('#e9e3d6'), -5, 5); else if (p.class === 'bridge' && !nearBridge(r[0])) slab(r, hex('#efebe3'), 2.5, 5); });
  for (const r of roads) if (r.br && !r.pts.every((q) => segd(q[0], q[1], BR0, BR1) < 60)) { if (r.cls !== 'rail') ribbon(r.pts, r.w + 4, hex(r.cls === 'motorway' ? COL.motorCasing : COL.casing), bridge, 2.9); ribbon(r.pts, r.w, hex(r.cls === 'rail' ? COL.rail : r.cls === 'motorway' ? COL.motorway : COL.road), bridge, 3.3); }
  // buildings
  const TINT = ['#ffffff', '#fdfaf3', '#fbf5ea', '#f7f1e6', '#fff7ee', '#f3f5f7', '#f6e9dc', '#eef3f8'];
  polys('building', (r, p, i) => {
    let h = Number(p.render_height) || 5, y = Number(p.render_min_height) || 0; const o = W(r[0][0]);
    if (r[0].some((q) => { const c = W(q); return Math.hypot(c[0] - OPERA[0], c[1] - OPERA[1]) < 118; })) return; // (its own model stands here)
    if (segd(o[0], o[1], BR0, BR1) < 64) return;
    const a = area(r[0]); if (a < 18) return; if (h <= 5) h = 5 + 3.5 * hash(o[0] * 0.13 + o[1] * 0.07);
    tot.polys++;
    const q = hash(Math.round(h * 10) * 3.1 + Math.round(o[0] / 260) * 17 + Math.round(o[1] / 260) * 5); let c = hex(TINT[Math.floor(q * TINT.length)]); if (h < 11 && a < 700 && hash(o[0] + o[1] * 3) < 0.45) c = hex(['#f2cdb4', '#eec3a8', '#f5d8c2'][Math.floor(hash(o[1]) * 3)]);
    const flat = [], holes = []; r.forEach((ring, j) => { if (j) holes.push(flat.length / 2); for (const v of ring) flat.push(...W(v)); });
    for (const v of earcut(flat, holes)) { bld.p.push(flat[v * 2], h, flat[v * 2 + 1]); bld.n.push(0, 1, 0); bld.c.push(...c); }
    const wc = h < 11 ? hex('#fbf6ec') : c;
    for (const ring of r) for (let j = 0; j < ring.length; j++) { const u = ring[j], v = ring[(j + 1) % ring.length]; const A = W(u), B = W(v); const l = Math.hypot(B[0] - A[0], B[1] - A[1]); if (l < 0.3) continue; const n = [(B[1] - A[1]) / l, 0, -(B[0] - A[0]) / l]; for (const s of [[A, h], [B, h], [A, y], [A, y], [B, h], [B, y]]) { bld.p.push(s[0][0], s[1], s[0][1]); bld.n.push(...n); bld.c.push(...wc); } }
    heights.push([h, ...flat.slice(0, r[0].length * 2).map((v) => +v.toFixed(1))]);
  });
  // trees in the parks and woods
  let sd = tx * 7919 + ty * 104729; const rnd = () => hash(++sd * 0.731);
  for (const [r, c] of greens) { const a = area(r[0]); let n = Math.min(900, a / (c === 'wood' ? 420 : 1500)); n = Math.floor(n) + (rnd() < n % 1 ? 1 : 0); let bx = [1e9, 1e9, -1e9, -1e9]; for (const q of r[0]) bx = [Math.min(bx[0], q.x), Math.min(bx[1], q.y), Math.max(bx[2], q.x), Math.max(bx[3], q.y)]; for (let j = 0, tr = 0; j < n && tr < n * 6; tr++) { const x = bx[0] + rnd() * (bx[2] - bx[0]), y = bx[1] + rnd() * (bx[3] - bx[1]); if (x < 0 || y < 0 || x > 4096 || y > 4096 || !inRing(x, y, r[0]) || r.slice(1).some((h) => inRing(x, y, h)) || wet(x, y)) continue; j++; const [X, Z] = W({ x, y }); trees.push(X, Z, 4.5 + rnd() * 5, rnd()); } }
  const name = `${tx}_${ty}`, parts = {};
  let off = 0; const bufs = [];
  const put = (key, arr, Type) => { const a = Type.from(arr); let b = Buffer.from(a.buffer); if (b.length % 4) b = Buffer.concat([b, Buffer.alloc(4 - b.length % 4)]); parts[key] = [off, a.length]; off += b.length; bufs.push(b); };
  put('gp', g.p, Float32Array); put('gc', g.c, Uint8Array); put('wp', water.p, Float32Array); put('kp', bank.p, Float32Array); put('bp', bridge.p, Float32Array); put('bc', bridge.c, Uint8Array); put('bn', bridge.n, Float32Array);
  put('hp', bld.p, Float32Array); put('hn', bld.n.map((v) => Math.round(v * 127)), Int8Array); put('hc', bld.c, Uint8Array); put('tr', trees, Float32Array);
  fs.writeFileSync(`${OUT}/${name}.bin`, Buffer.concat(bufs));
  idx.push({ name, x0, z0, size, parts }); tot.ground += g.p.length / 9; tot.bld += bld.p.length / 9; tot.water += water.p.length / 9; tot.trees += trees.length / 4;
}
fs.writeFileSync(`${OUT}/index.json`, JSON.stringify({ centre: CENTRE, cosL, tiles: idx }));
{ const yaw = 0.18, P = (F, R) => [+(OPERA[0] + Math.sin(yaw) * F + Math.cos(yaw) * R).toFixed(1), +(OPERA[1] - Math.cos(yaw) * F + Math.sin(yaw) * R).toFixed(1)];
  heights.push([11, ...P(-84, -52), ...P(78, -52), ...P(78, 52), ...P(-84, 52)]);
  for (const [R, k] of [[-26, 1], [25, 0.85]]) for (const [F, l, h, w, d] of [[-46, 62, 58, 24, 1], [-8, 52, 45, 21, 1], [26, 42, 31, 17, 1], [-22, 50, 36, 20, -1]]) for (let q = 0; q < 5; q++) { const a = q / 5, b = (q + 1) / 5; heights.push([11 + h * k * Math.pow((a + b) / 2, .8), ...P(F + d * l * k * a, R - w * k * a), ...P(F + d * l * k * b, R - w * k * b), ...P(F + d * l * k * b, R + w * k * b), ...P(F + d * l * k * a, R + w * k * a + .1)]); } }
fs.writeFileSync(`${OUT}/heights.json`, JSON.stringify(heights));
console.log(tot, idx.length, 'tiles; x', Math.min(...idx.map((t) => t.x0)).toFixed(0), Math.max(...idx.map((t) => t.x0 + t.size)).toFixed(0), 'z', Math.min(...idx.map((t) => t.z0)).toFixed(0), Math.max(...idx.map((t) => t.z0 + t.size)).toFixed(0), 'tile', idx[0].size.toFixed(1));
