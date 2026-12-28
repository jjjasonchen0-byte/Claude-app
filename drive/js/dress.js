// Which solid parts stand on a wall, and where: piers, floor ledges, fins, sills, frames, balconies, gutters, porches. Plain numbers, so that the worker that grows the suburbs can use it too; parts.js draws them.
// A part is a shape out of a small kit, stretched to a width, height and depth. layout() is the same sum that the wall shader of buildings.js does for its windows (tests/parts.test.mjs compares the two), so a sill lies under the window that is drawn there.
export const KIT = { BEAM: 0, BAR: 1, RING: 2, ARCH: 3, PIPE: 4, GUTTER: 5, RIDGE: 6, SHUTTER: 7, COOLER: 8, HOOD: 9 }, KITS = 10;
// what it is made of. FREE: stands by itself, so it is also seen from behind
export const MAT = { PAINT: 0, METAL: 1, STONE: 2, BRICK: 3, CONCRETE: 4, SHEET: 5, TIMBER: 6, BARS: 7, TILE: 8, STRIPES: 9, FREE: 16 };

const F = Math.fround, fr = (v) => F(v - Math.floor(v)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const h21 = (x, y) => { let a = fr(F(F(x) * F(.1031))), b = fr(F(F(y) * F(.1031))), c = a; const k = F(33.33), d = F(F(F(a * F(b + k)) + F(b * F(c + k))) + F(c * F(a + k))); a = F(a + d); b = F(b + d); c = F(c + d); return fr(F(F(a + b) * c)); };
export const h22 = (x, y) => { let a = fr(F(F(x) * F(.1031))), b = fr(F(F(y) * F(.1030))), c = fr(F(F(x) * F(.0973))); const k = F(33.33), d = F(F(F(a * F(b + k)) + F(b * F(c + k))) + F(c * F(a + k))); a = F(a + d); b = F(b + d); c = F(c + d); return [fr(F(F(a + b) * c)), fr(F(F(a + c) * b))]; };

// the windows of a wall Ln long and H high: floors of [low, bays, bay width, windows [from, to, foot, head, balcony]], in metres along and up the wall
export function layout(st, Ln, H, seed, sub) {
  Ln = Math.trunc(Ln * 64) / 64; H = Math.trunc(H * 64) / 64; const sd = (seed & 255) / 255, s2 = fr(sd * 7.31), s3 = fr(sd * 13.7), s4 = fr(sd * 29.3), home = sub && (st === 8 || st === 11);
  let w0 = 3.1, fh = 3.6, gf = 4.4, mg = [.55, .95, .45], arch = false;
  if (st === 0) { w0 = 1.45 + .35 * s2; fh = 3.9; gf = 5.2; mg = [.035, s4 < .45 ? .85 : .12, .06]; }
  else if (st === 1) { w0 = 1.7 + 1.9 * s2; fh = 3.75; gf = 5; mg = s4 < .4 ? [0, 1.1, .35] : [.16 + .22 * w0 * s3, (s2 >= .35 ? .75 : 0) + .1, .3]; }
  else if (st === 2) { w0 = 2.7 + .7 * s2; fh = 4.2; gf = 5.2; mg = [.75, .85, .75]; arch = s3 >= .5; }
  else if (st === 3) { w0 = 2.6 + .8 * s2; fh = 3.6; gf = 4.3; mg = [.62, .9, .5]; arch = s3 >= .82; }
  else if (st === 4) { w0 = 2.5 + 1.3 * s2; mg = [.42 + .2 * s3, .9, .5]; }
  else if (st === 5) { w0 = 3.6 + 1.2 * s2; fh = 3.05; gf = 4.3; mg = [.12, .06, .22]; }
  else if (st === 6) { w0 = 2.4 + .5 * s2; fh = 3.3; gf = 3.4; mg = [.7, .85, .55]; }
  else if (sub && st === 7) { w0 = 6 + 2 * s2; fh = 4; gf = 4.4; mg = [.7, 1.1, 1.4]; }
  else if (sub && st === 8) { w0 = 3.1 + .9 * s2; fh = gf = 2.75; mg = [.75, .85, .5]; }
  else if (sub && st === 11) { w0 = 3.3 + .7 * s2; fh = gf = 2.9; mg = [.6, .85, .5]; }
  else if (sub && st === 12) { w0 = 2.3 + 1.2 * s2; fh = 3.4; gf = 4; mg = [.62, .9, .6]; }
  if (home) gf = Math.min(gf, Math.max(H, 1)); else if (H < gf + 2.4) gf = Math.max(H, 1);
  const nf = Math.max(1, Math.floor((H - gf) / fh + .5)); if (H > gf + 1) fh = (H - gf) / nf; const floors = [];
  for (let lv = -1; lv < (H > gf + .1 ? nf : 0); lv++) {
    const low = lv < 0 && st !== 6 && !home, n = Math.max(1, Math.floor(Ln / (low && st > 0 ? 4.6 : w0) + .5)), w = Ln / n, base = lv < 0 ? 0 : gf + lv * fh, ch = lv < 0 ? gf : fh, wins = [];
    for (let ix = 0; ix < n; ix++) {
      let [x, y, z] = low ? st === 0 ? [.05, .12, .6] : [(w - 1.1) * .5, 1.35, Math.max(gf - 2.75, .4)] : mg, blank = Ln < 1.6 || (st > 1 && Ln < 2.2) || (low && st > 0 && h21(ix, F(sd * 91)) > .35), top = st === 0 ? H : H - .9, deep = st === 5 && !low;
      if (sub) { const [p, q] = h22(F(ix + 3 + F(sd * 83)), F((st === 11 ? 0 : lv) + 5 + F(sd * 83)));
        if (home) { blank = Ln < 2 || p > (st === 8 ? .8 : .93); top = H - .12; x *= .35 + 1.1 * q; if (st === 8 && q > .82) [x, y, z] = [w * .36, 1.35, .5]; if (st === 8 && p < .16) { y = .08; x = Math.min(x, .6); } if (st === 11 && fr(ix * .5 + s4 * 3) < .3 && w > 2.9) { [x, y, z] = [.12, .06, .3]; deep = true; } }
        else if (st === 7) { blank = !(Ln > 7 && p < (low ? .42 : s4 >= .45 ? .5 : 0)); top = H - 1; if (low) [x, y, z] = q < .6 ? [(w - 3.6) * .5, .02, Math.max(gf - 3.9, .3)] : [(w - 3) * .5, 1, gf - 2.4]; }
        else if (st === 12 && low) { [x, y, z] = [.16, .42, Math.max(gf - 2.75, .5)]; blank = Ln < 2; top = H - .4; } }
      const v1 = Math.min(base + ch - z, top); if (!blank && w - 2 * x >= .5 && v1 - base - y > .3) wins.push([ix * w + x, (ix + 1) * w - x, base + y, v1, deep, v1 < base + ch - z]);
    }
    floors.push({ low, n, w, base, ch, wins });
  }
  return { gf, fh, s2, s3, s4, mg, arch, floors };
}

// how far a ledge must reach beyond a corner of an outline for a metre of depth: 0 where the outline turns inwards
export const turn = (q, k) => { const n = q.length, [ax, az] = q[(k + n - 1) % n], [bx, bz] = q[k], [cx, cz] = q[(k + 1) % n], ux = bx - ax, uz = bz - az, vx = cx - bx, vz = cz - bz, m = Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1, s = (ux * vz - uz * vx) / m, c = (ux * vx + uz * vz) / m; return s > .02 ? Math.min(2, s / (1 + Math.max(c, -.9))) : 0; };
export const tone = (c, k) => Math.min(255, (c >> 16 & 255) * k) << 16 | Math.min(255, (c >> 8 & 255) * k) << 8 | Math.min(255, (c & 255) * k);
// parts gathered for one square of the map, then packed: 16 numbers of 16 bits... in centimetres from its middle, sorted by cells of 32 m and by shape
export class Rows {
  constructor(x, z) { this.x = x; this.z = z; this.r = []; }
  // (x, z): middle of its foot on the wall, (dx, dz): along the wall; the outside is at (dz, -dx). e: slope along it, or the width of a ring's border
  put(kit, x, y, z, dx, dz, w, h, d, c, m, e = 0) { this.r.push(kit, x, y, z, dx, dz, w, h, d, c, m, e); }
  pack(cell = 32) {
    const { r, x: X, z: Z } = this, n = r.length / 12, keys = new Float64Array(n); for (let i = 0; i < n; i++) keys[i] = ((Math.floor((r[i * 12 + 1] - X) / cell) + 64) * 128 + Math.floor((r[i * 12 + 3] - Z) / cell) + 64) * KITS + r[i * 12]; const order = Uint32Array.from({ length: n }, (_, i) => i).sort((a, b) => keys[a] - keys[b]);
    const a = new Int16Array(n * 8), c = new Uint8Array(n * 4), cells = []; let last = -1, k = null;
    order.forEach((i, o) => { const [kit, x, y, z, dx, dz, w, h, d, col, m, e] = r.slice(i * 12, i * 12 + 12), id = Math.floor(keys[i] / KITS); a.set([Math.round((x - X) * 100), Math.round(y * 100), Math.round((z - Z) * 100), Math.round(Math.atan2(dz, dx) * 32768 / Math.PI), Math.round(w * 100), Math.round(h * 100), Math.round(d * 100), Math.round(e * 1000)], o * 8); c.set([col >> 16 & 255, col >> 8 & 255, col & 255, m], o * 4);
      if (id !== last) { last = id; cells.push(k = [X + (Math.floor(id / 128) - 63.5) * cell, Z + (id % 128 - 63.5) * cell, 1e9, -1e9, ...Array(KITS + 1).fill(o)]); } k[2] = Math.min(k[2], y); k[3] = Math.max(k[3], y + h); for (let q = kit + 1; q <= KITS; q++) k[4 + q] = o + 1; });
    return { x: X, z: Z, a, c, cells: new Float64Array(cells.flat()) };
  }
}

const WHITE = 0xcecdc7, BLACK = 0x3e3e3e, STEEL = [0x595959, 0xacacac];
// w: { ax, az, bx, bz: its ends, g: height of its zero, foot, top: from and to above that, cap: no windows above this, st, colour, seed, sub, ends: how far a ledge reaches round each corner for a metre of depth, hid(x, z): height of what stands there }
export function dress(R, w) {
  const { ax, az, bx, bz, g, st, colour, seed, sub, foot, top: H, cap = H, ends = [0, 0], hid } = w, Ln = Math.hypot(bx - ax, bz - az); if (Ln < 1.2 || H - Math.max(foot, 0) < 1.5) return null; const dx = (bx - ax) / Ln, dz = (bz - az) / Ln, L = layout(st, Ln, H, seed, sub), { gf, s2, s3, s4, mg, floors, arch } = L, r5 = fr((seed & 255) * .387), r6 = fr((seed & 255) * .619), { BEAM, BAR, RING, ARCH, PIPE, HOOD, COOLER, GUTTER } = KIT, up = floors.at(-1);
  // how high the wall is hidden behind what stands next to it, at each upper bay
  const seen = Array.from({ length: up.n }, (_, i) => { const u = (i + .5) * up.w; return hid ? hid(ax + dx * u + dz * 1.6, az + dz * u - dx * 1.6) - g : -99; }), all = Math.min(...seen), under = (u) => seen[clamp(u / up.w | 0, 0, up.n - 1)]; if (all > H - 1) return L;
  const box = (kit, u0, u1, v0, v1, d, c, m, f = 0, e = 0) => { v0 = Math.max(v0, foot); if (v1 - v0 < .02 || u1 - u0 < .02) return; const u = (u0 + u1) / 2; R.put(kit, ax + dx * u + dz * f, g + v0, az + dz * u - dx * f, dx, dz, u1 - u0, v1 - v0, d, c, m, e); };
  const ledge = (v0, v1, d, c, m, kit = BEAM) => { if (v1 > all) box(kit, -ends[0] * d, Ln + ends[1] * d, v0, v1, d, c, m); };
  const pier = (u, hw, v0, v1, d, c, m) => { v0 = Math.max(v0, under(clamp(u, .01, Ln - .01))); if (v1 - v0 > .5) box(BEAM, Math.max(-ends[0] * d, u - hw), Math.min(Ln + ends[1] * d, u + hw), v0, v1, d, c, m); };
  const each = (f) => { for (const l of floors) for (const o of l.wins) if (o[2] >= foot - .02 && o[3] < cap + .02 && o[3] > under((o[0] + o[1]) / 2)) f(o, l); };
  const upper = floors.filter((l) => l.base >= gf - .01 && l.base >= foot - .5), lo = Math.max(gf, foot);
  if (st === 0) {
    const kind = (seed * 7 + 3) % 4, c = STEEL[s2 >= .5 ? 1 : 0], fin = [.34, .12, .1, .16][kind], shelf = [.07, .3, .62, .16][kind], skip = up.n > 44 ? 2 : 1; if (!upper.length) { ledge(H - .25, H + .1, .18, c, MAT.METAL); return L; }
    for (let i = 0; i <= up.n; i += skip) pier(i * up.w, kind ? .035 : .05, lo, H + (kind ? .05 : .35), fin, c, MAT.METAL); for (const l of upper) kind === 2 ? ledge(l.base + l.ch - .45, l.base + l.ch - .37, shelf, c, MAT.METAL) : ledge(l.base - .1, l.base + (kind === 3 && mg[1] > .5 ? .75 : .1), shelf, kind === 3 ? tone(colour, .8) : c, MAT.METAL); ledge(H - .3, H + .12, .22, c, MAT.METAL);
  } else if (st === 1) {
    const flat = mg[0] < .01, m = s4 > .8 ? MAT.STONE : MAT.CONCRETE, d = .26 + .3 * s3, across = flat || s2 > .6, c = tone(colour, 1.03), c2 = tone(colour, .94), y = (l) => [l.base - mg[2], l.base + mg[1]];
    if (flat) { const k = r5 < .5 ? 3 : 4; for (let i = 0; i <= up.n; i += k) pier(i * up.w, .22, lo, H, d * .7, c2, m); } else for (let i = 0; i <= up.n; i++) pier(i * up.w, mg[0], lo, H, across ? d * .55 : d, c, m);
    for (const l of upper) { const [a, b] = y(l); if (l.base > lo + .1 || !flat) ledge(Math.max(a, lo - .3), b, across ? d : d * .55, across ? c : c2, m); if (across && r6 > .5) ledge(a - .06, a, d + .1, tone(c, .9), m); } ledge(H - .9, H + .1, d * (across ? 1.05 : .8), c, m);
  } else if (st === 5) {
    const deep = r5 < .62 && Ln > 5 ? 1.15 : .3, solid = r6 < .3, m = MAT.CONCRETE, c = tone(colour, 1.04), rail = solid ? tone(colour, .9) : [0x2f3336, 0xb9bcbd, 0x4a4038][seed % 3]; for (const l of upper) { ledge(l.base - .2, l.base + .02, deep, c, m); if (deep > 1) { for (let i = 0; i < up.n; i++) if (l.base > seen[i]) { const a = i ? i * up.w : -ends[0] * (deep - .05), b = i < up.n - 1 ? (i + 1) * up.w : Ln + ends[1] * (deep - .05); solid ? box(BEAM, a, b, l.base, l.base + 1.02, .1, rail, m | MAT.FREE, deep - .1) : (box(BAR, a, b, l.base + .02, l.base + 1.02, .04, rail, MAT.BARS | MAT.FREE, deep - .07), box(BAR, a, b, l.base + 1, l.base + 1.06, .07, rail, MAT.METAL | MAT.FREE, deep - .09)); } } }
    if (deep > 1) for (let i = 0; i <= up.n; i += r6 > .6 ? 2 : 1) pier(i * up.w, .09, lo, H - .2, deep, c, m); else for (let i = 0; i <= up.n; i++) pier(i * up.w, .12, lo, H, .22, c, m); ledge(H - .22, H + .12, deep > 1 ? deep + .08 : .34, c, m);
    if (deep > 1) each((o, l) => { if (l.low || h21(o[0] * 7, l.base + seed) > .22) return; box(COOLER, o[1] - 1.05, o[1] - .25, l.base + .02, l.base + .6, .3, 0xd8d8d2, MAT.METAL | MAT.FREE, .05); });
  } else if (st === 7) {
    const c = tone(colour, .8); each((o, l) => { if (!l.low) return box(RING, o[0] - .06, o[1] + .06, o[2] - .06, o[3] + .06, .06, BLACK, MAT.METAL, 0, .08); box(RING, o[0] - .14, o[1] + .14, o[2] < .1 ? o[2] - .3 : o[2] - .14, o[3] + .14, .12, c, MAT.METAL, 0, .16); if (o[2] < .1 && r5 < .5) box(HOOD, o[0] - .5, o[1] + .5, o[3] + .2, o[3] + .75, 1.1, tone(colour, .92), MAT.SHEET); });
    if (H > 3.2) { if (s3 >= .4) ledge(Math.min(3, H * .4) - .08, Math.min(3, H * .4), .06, c, MAT.METAL); ledge(H - .02, H + .1, .1, c, MAT.METAL); if (Ln > 7) { box(GUTTER, 0, Ln, H - .22, H - .1, .14, c, MAT.METAL); for (let u = .3; u < Ln; u += 11 + r6 * 4) box(PIPE, u - .06, u + .06, -.4, H - .2, .12, c, MAT.METAL, .02); } }
  } else {      // stone, brick and render, terraces, flats, shops, houses: what a bricklayer and a joiner would add to each window
    const home = st === 8 || st === 11, photo = st === 3 || ((st === 6 || home || st === 12) && s4 < .5 && (colour >> 16) > (colour & 255) * 1.12), m = st === 2 ? MAT.STONE : photo ? MAT.BRICK : MAT.PAINT, pale = st === 3 ? s2 >= .6 ? tone(colour, 1.1) : 0xb4a894 : st === 4 || st === 6 ? s3 >= .4 ? 0xd3d0ca : tone(colour, 1.05) : st === 12 ? 0xd8d4c8 : tone(colour, 1.06), pm = st === 2 ? MAT.STONE : MAT.PAINT;
    const frame = home || st === 12 ? s3 < (st === 8 ? .55 : st === 11 ? .6 : .5) ? WHITE : BLACK : pale, sill = st === 8 || st === 11 ? photo ? tone(colour, .82) : frame : pale, extra = st === 8 ? r5 < .14 ? 1 : r5 < .24 ? 2 : 0 : 0, cloth = [0x5f7a5a, 0x7a2f2a, 0x3b4f6b, 0xb58a3a, 0x4a4a48][seed % 5];
    const ring = !home && st !== 12 && !photo && s4 < .7 || arch || st === 6;
    each((o, l) => { const [u0, u1, v0, v1, deep, cut] = o, hw = (u1 - u0) / 2; if (l.low && st !== 12) { box(RING, u0 - .1, u1 + .1, v0 - .1, v1 + .1, .06, pale, pm, 0, .12); return; }
      if (st === 11 && deep) { const d = 1.15, solid = r6 < .5; if (l.base < 1) return; box(BEAM, u0 - .15, u1 + .15, l.base - .14, l.base + .05, d, 0xb9b6ae, MAT.CONCRETE | MAT.FREE); if (solid) box(BEAM, u0 - .15, u1 + .15, l.base + .05, l.base + .95, .12, tone(colour, .92), m | MAT.FREE, d - .12); else box(BAR, u0 - .15, u1 + .15, l.base + .05, l.base + 1, .03, frame, MAT.BARS | MAT.FREE, d - .05); for (const u of [u0 - .15, u1 + .05]) solid ? box(BEAM, u, u + .1, l.base + .05, l.base + .95, d - .1, tone(colour, .92), m | MAT.FREE) : box(BAR, u, u + .03, l.base + .05, l.base + 1, d - .05, frame, MAT.BARS | MAT.FREE); return; }
      if (st === 12 && l.low) return;
      if (home || st === 12) box(RING, u0 - .05, u1 + .05, v0 - .05, v1 + .05, photo ? .045 : .06, frame, MAT.PAINT, 0, photo ? .07 : .1);
      else if (arch && !cut) { const s = v1 - hw; box(ARCH, u0, u1, s, v1, .1, pale, pm, 0, .2); box(BAR, u0 - .26, u0 + .02, s - .12, s, .14, pale, pm); box(BAR, u1 - .02, u1 + .26, s - .12, s, .14, pale, pm); box(BAR, (u0 + u1) / 2 - .13, (u0 + u1) / 2 + .13, v1 - .06, v1 + .3, .16, pale, pm); }
      else if (ring) box(RING, u0 - .17, u1 + .17, v0 - .02, v1 + .17, .08, pale, pm, 0, .19);
      if (v0 - l.base > .3) box(BAR, u0 - .14, u1 + .14, v0 - (home ? .09 : .14), v0, home ? .12 : st === 2 ? .24 : .18, sill, home && photo ? MAT.BRICK : pm);
      if (cut || arch) return; if (st === 3 && !ring) box(BAR, u0 - .16, u1 + .16, v1, v1 + .24, .07, pale, pm); else if ((st === 2 || st === 4 && s3 > .6 || st === 6 && s2 > .5) && l.base >= gf - .01) { box(BAR, u0 - .3, u1 + .3, v1 + .2, v1 + .34, .26, pale, pm); for (const u of [u0 - .2, u1 + .06]) box(BAR, u, u + .14, v1 - .02, v1 + .2, .15, pale, pm); }
      if (extra === 1 && v1 - v0 > .9 && v1 < H - .42) box(HOOD, u0 - .12, u1 + .12, v1 - .5, v1 + .12, .75, cloth, MAT.STRIPES); else if (extra === 2 && u1 - u0 < 2.2 && v1 - v0 > .8) for (const s of [u0 - .5, u1 + .1]) box(BAR, s, s + .4, v0, v1, .045, cloth, MAT.TIMBER);
    });
    if (!home) {
      const c = st === 12 ? tone(colour, .95) : pale, wide = st === 2 && s2 > .55 ? .26 : st === 4 && s3 > .6 ? .2 : 0; if (wide || st === 3 && r5 < .6 || st === 12) for (let i = 0; i <= up.n; i += wide || up.n < 4 ? 1 : 3) pier(i * up.w, wide || .24, st === 12 ? Math.max(foot, 0) : lo, H - (st === 12 ? .3 : 1.05), wide ? .16 : .12, st === 3 || st === 12 ? tone(colour, .97) : c, st === 3 ? MAT.BRICK : m);
      if (st < 5) for (const l of upper) if (l.base > gf + 1 && (r6 < .5 || st === 2)) ledge(l.base - .02, l.base + .2, st === 2 ? .15 : .09, c, pm); if (st === 2 || st === 4 && s4 < .5) for (const [u, s] of [[0, 1], [Ln, -1]]) if (Ln > 5 && !wide) for (let v = Math.max(lo + .4, under(u ? Ln - .1 : .1)), i = 0; v < H - 1.5; v += .46, i++) { const l = i & 1 ? .38 : .66; box(BAR, s > 0 ? -ends[0] * .05 : u - l, s > 0 ? l : u + ends[1] * .05, v, v + .42, .05, c, pm); }
      if (st === 12 || st === 6) { ledge(H - .12, H + .08, .14, c, pm); if (Ln > 4 && gf < H - 1) ledge(gf + .05, gf + .2, .1, c, pm); }
    }
  }
  return L;
}
