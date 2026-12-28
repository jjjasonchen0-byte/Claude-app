// Who is on the ground floor: the rows of tools/fronts.py as walls with their units, each with its own floor level. Drawn by fronts.js, furnished by props.js
export const KIND = { PLAIN: 0, SHOP: 1, CAFE: 2, PUB: 3, GROCER: 4, BANK: 5, LOBBY: 6, SALON: 7, HOTEL: 8, GEMS: 9, BOOKS: 10, CLINIC: 11, GARAGE: 12, HOME: 13, ARCADE: 14, STONE: 15, FASTFOOD: 16, GOODS: 17 };
// ground floor and storey heights of each style, as in the wall shader of buildings.js
export const GF = [5.2, 5, 5.2, 4.3, 4.4, 4.3, 3.4], FH = [3.9, 3.75, 4.2, 3.6, 3.6, 3.05, 3.3];
// boards of shops that are not part of a chain: background, letters
const BOARDS = [[0x111214, 0xf2f0ea], [0xefe9da, 0x1c1a18], [0x16302a, 0xd9b765], [0xf4f4f2, 0x202224], [0x14213d, 0xf5f3ee], [0x7a1b1e, 0xf6ead2], [0x2b1d14, 0xe6cfa0], [0x1b1b1b, 0xd8a74a], [0xd9d4c8, 0x7a1b1e], [0x20424b, 0xf0ece0], [0x3b3b3d, 0xffffff], [0xb8322a, 0xffffff]];
const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

// rows of the file -> C.fronts: Map(building -> Map(edge -> front)) and C.signs, one [x, z, facing, width, kind, name, front, unit] for each named unit
export function readFronts(C) {
  const { names, brands, walls } = C.fronts, { bb } = C.A, all = new Map(); C.signs = [];
  for (const [b, k, awn, u, cb, ck] of walls) {
    const q = C.outlines[b][0], [ax, az] = q[k], [bx, bz] = q[(k + 1) % q.length], l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l, f = { b, k, ax, az, l, dx, dz, nx: dz, nz: -dx, awn, units: [] };
    for (let i = 0; i < u.length; i += 7) {
      const a = u[i] / 10, e = i + 7 < u.length ? u[i + 1] / 10 : l, name = names[u[i + 4]], r = hash(b + k * 7.3, i + 1), o = { a, w: e - a, kind: u[i + 2], door: u[i + 3] < 0 ? -1 : u[i + 3] / 10 - a, name, seats: u[i + 6], r }; if (o.w < .05) continue; if (o.kind === KIND.SHOP && !name && r > .35) o.kind = KIND.GOODS;      // nobody knows what is sold here: not always clothes
      o.board = brands[u[i + 5]] || BOARDS[Math.floor(hash(name.length + b, k + i) * BOARDS.length)]; f.units.push(o);
      if (name) C.signs.push([ax + dx * (a + o.w / 2), az + dz * (a + o.w / 2), Math.atan2(f.nx, f.nz), o.w, o.kind, name, f, o]);
    }
    if (!all.has(b)) all.set(b, new Map()); all.get(b).set(k, f);
    const o = b * 11, gnd = bb[o + 10] / 10; f.st = bb[o + 5]; const eave = eaveOf(bb[o + 4] / 10, gnd, bb[o + 6], q.length); if (cb === undefined) level(C, f, gnd, eave); else f.top = Math.min(eave - .05, all.get(cb).get(ck).top);      // a wall that is there twice, as the foot of a tower and of its podium, starts above the shops of the other one
  }
  C.fronts = all;
}

// how high the footpath is at a point: kerbs stand 15 cm above the road
export const walk = (C, x, z) => C.ground(x, z) + (C.roadDist(x, z) < 0 ? .15 : 0);
// how high the opening of a shop is and how deep the board above it, as in the shader of fronts.js. awn: under an awning
export function head(u, f, awn) {
  const H = f.top - u.y, K = KIND, k = u.kind, mid = (v, a, b) => Math.max(a, Math.min(b, v)); let h = awn ? 2.66 : 2.95, b = .46;
  if (k === K.LOBBY) { h = mid(H - .45, 2.6, 4.7); b = 0; } else if (k === K.HOTEL) { h = mid(H - .6, 2.6, 3.7); b = .4; } else if (k === K.GEMS) { h = 2.35; b = .5; } else if (k === K.PUB) b = .5; else if (k === K.ARCADE) { h = Math.min(H - .45, 3.5); b = .4; } else if (k === K.STONE || k === K.PLAIN || k === K.HOME || k === K.GARAGE) b = 0;
  return b ? [Math.min(h, H - .2 - b * .8), b] : [k === K.LOBBY ? Math.min(h - .3, 2.75) : Math.min(3.3, H - .35), 0];
}

// where the wall ends and a pitched roof begins
export const pitched = (roof, n) => roof === 1 && n >= 4 && n <= 8, eaveOf = (top, gnd, roof, n) => pitched(roof, n) ? top - Math.min(2.6, (top - gnd) * .3) : top;
// floor level of every unit, and the line where the storeys above begin
function level(C, f, gnd, eave) {
  const { st } = f, at = (s) => walk(C, f.ax + f.dx * s + f.nx, f.az + f.dz * s + f.nz); let lo = 1e9, hi = -1e9;
  for (const u of f.units) { const a = at(u.a + .1), b = at(u.a + u.w - .1); u.y = u.door >= 0 ? at(u.a + u.door) + .02 : Math.max(a, b); u.y = Math.max(u.y, Math.max(a, b) - .45); u.foot = Math.min(a, b) - .5; lo = Math.min(lo, u.y); hi = Math.max(hi, u.y); }
  const H = eave - gnd, gf = GF[st], n = Math.max(1, Math.floor((H - gf) / FH[st] + .5)), fh = H > gf + 1 ? (H - gf) / n : 0; let top = gnd + gf;
  if (fh) { while (top - hi < 3.35 && top + fh < eave) top += fh; while (top - lo > gf + fh * .9 && top - fh - hi > 3.35) top -= fh; }
  f.top = Math.min(eave - .05, Math.max(hi + 2.5, Math.min(top, eave - (st === 6 ? .3 : .7))));
}

