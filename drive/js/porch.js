import { KIT, MAT, tone } from './dress.js';
// What a suburban house carries besides its windows: ridge tiles, gutters and downpipes along the roof, and at the front door a verandah, a portico or an awning, with posts, a deck and steps.
const { BEAM, BAR, RING, PIPE, GUTTER, RIDGE } = KIT, { FREE } = MAT;

// Q(f, r): a point of the plan, W2 and D2: half its size with the eaves, e: half the length of the ridge, yb and yr: heights of eave and ridge, reach: how far the eaves hang over
export function roofline(R, { Q, W2, D2, e, yb, yr, gable, roof, tiles, trim, plain, foot, reach, hid }) {
  const O = Q(0, 0), out = (f, r) => { const [x, z] = Q(f, r); return [x - O[0], z - O[1]]; }, cap = tone(roof, .78);
  // a bar from p to q, each [f, r, y], seen from the side n
  const run = (kit, p, q, n, h, d, c, m, drop = 0) => { let [a, b] = [Q(p[0], p[1]), Q(q[0], q[1])], y0 = p[2], y1 = q[2], dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz); dx /= l; dz /= l; if (n && dz * n[0] - dx * n[1] < 0) { dx = -dx; dz = -dz; [y0, y1] = [y1, y0]; } R.put(kit, (a[0] + b[0]) / 2, (y0 + y1) / 2 - drop, (a[1] + b[1]) / 2, dx, dz, Math.hypot(l, y1 - y0), h, d, c, m, Math.atan2(y1 - y0, l)); };
  if (!plain) { const m = (tiles ? MAT.TILE : MAT.METAL) | FREE, h = tiles ? .11 : .06, d = tiles ? .3 : .34; if (e > .1) run(RIDGE, [-e, 0, yr], [e, 0, yr], null, h, d, cap, m); if (!gable) for (const s of [-1, 1]) for (const t of [-1, 1]) run(RIDGE, [s * W2, t * D2, yb], [s * e, 0, yr], null, h, d, cap, m); }
  if (gable) for (const s of [-1, 1]) { const n = out(s, 0); for (const t of [-1, 1]) run(BAR, [s * W2, t * D2, yb], [s * W2, -t * .2 * ((yr - yb) / D2) ** 2, yr + .2 * ((yr - yb) / D2) ** 3], n, .2, .05, trim, MAT.PAINT, .16); if (D2 > 2.6 && !plain) { const [x, z] = Q(s * (W2 - reach), 0); R.put(BAR, x, yb + (yr - yb) * .42, z, -n[1], n[0], .6, .42, .05, trim, MAT.TIMBER); } }
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([f, r], k, c) => { if (gable && k & 1) return; const [g, s] = c[(k + 1) % 4], a = Q(f * W2, r * D2), b = Q(g * W2, s * D2), l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; if (hid(mx + dz * 1.2, mz - dx * 1.2) > yb) return;
    R.put(GUTTER, mx, yb - .12, mz, dx, dz, l + .1, .13, .13, trim, MAT.METAL); if (k & 1 || l < 3) return;
    const u = reach + .2, x = a[0] + dx * u - dz * reach, z = a[1] + dz * u + dx * reach; R.put(PIPE, x + dz * .02, foot, z - dx * .02, dx, dz, .09, yb - .35 - foot, .09, trim, MAT.METAL); if (reach > .2) R.put(BAR, x + dz * reach / 2, yb - .27, z - dx * reach / 2, dz, -dx, reach + .06, .07, .07, trim, MAT.METAL | FREE, .3); });
}

// roll: three dice of this house. Returns nothing; U.porch tells the garden where not to plant
export function porch(R, { U, b, on, ground, walls, slab, face, roll, roll2, roll3, yb, flat, tiles, brick }) {
  const { sx, sz, fx, fz, ds, df, kerb, line, drive, dw, wide, gs, gf } = U, F = b.floor, f0 = df, room = kerb - line - df, trim = b.trim, stone = brick ? MAT.BRICK : MAT.CONCRETE, low = brick ? tone(b.wall, .8) : 0xb4b0a6;
  const P = (kit, s, f, y, w, h, d, c, m, e = 0) => { const [x, , z] = on(s, f0 + f, 0); R.put(kit, x, y, z, sx, sz, w, h, d, c, m, e); }, g = (s, f) => { const [x, , z] = on(s, f0 + f, 0); return ground(x, z); };
  let [s0, s1] = b.face || [ds - 1.3, ds + 1.3]; for (const [s, h, on] of [[gs, wide / 2 + .3, wide && Math.abs(gf - df) < 2.5], [drive, dw / 2 + .1, drive !== null]]) if (on) { if (s > ds) s1 = Math.min(s1, s - h); else s0 = Math.max(s0, s + h); } s0 = Math.min(s0, ds - .75); s1 = Math.max(s1, ds + .75);
  P(RING, ds, 0, F - .22, 1.26, 2.45, .11, trim, MAT.PAINT, .13); let deep = 0; const deck = (a, e, d) => { const y = Math.min(g(a, d), g(e, d), g(a, 0), g(e, 0)) - .25; P(BEAM, (a + e) / 2, 0, y, e - a, F - .04 - y, d, low, stone | FREE); P(BAR, (a + e) / 2, -.02, F - .06, e - a + .08, .05, d + .06, 0xb9b5ab, MAT.CONCRETE | FREE); deep = d; U.porch = [a, e, d]; const q = [[a, 0], [a, d], [e, d], [e, 0]].map(([s, f]) => { const [x, , z] = on(s, f0 + f, 0); return [x, z]; }); for (let k = 0; k < 3; k++) walls.push(...q[k], ...q[k + 1]); };
  const post = (s, f, y1) => { if (brick && roll2 > .35) { P(BAR, s, f - .18, F - .02, .36, .92, .36, tone(b.wall, .95), MAT.BRICK | FREE); P(BAR, s, f - .21, F + .9, .42, .06, .42, 0xc4bfb4, MAT.CONCRETE | FREE); P(BAR, s, f - .07, F + .96, .14, y1 - F - .96, .14, trim, MAT.PAINT | FREE); } else { P(BAR, s, f - .055, F - .02, .11, y1 - F + .02, .11, trim, MAT.PAINT | FREE); P(BAR, s, f - .08, F - .02, .16, .1, .16, trim, MAT.PAINT | FREE); } };
  const vd = Math.min(2.1, room - 1.5);
  if (!flat && vd >= 1.4 && s1 - s0 > 4.4 && roll < .42) {      // a verandah along the front, under its own low roof
    deck(s0, s1, vd); const w = s1 - s0, mid = (s0 + s1) / 2, yA = Math.min(yb - .16, F + 2.85), tilt = Math.min(.17, (yA - F - 2.2) / (vd + .3)), y = (f) => yA - f * tilt, [x, , z] = on(s1 + .25, f0 + (vd + .3) / 2, 0); R.put(BEAM, x, y((vd + .3) / 2), z, fx, fz, Math.hypot(vd + .3, (vd + .3) * tilt), .06, w + .5, tone(b.roof, .86), MAT.SHEET | FREE, -Math.atan(tilt));
    P(BAR, mid, vd - .16, y(vd) - .2, w, .19, .09, trim, MAT.PAINT | FREE); P(GUTTER, mid, vd + .28, y(vd + .3) - .05, w + .5, .11, .11, trim, MAT.METAL); const n = Math.max(1, Math.round((w - .3) / 2.7)), at = Array.from({ length: n + 1 }, (_, i) => s0 + .18 + (w - .36) * i / n), door = (s) => Math.abs(s - ds) < .62; for (const s of at) if (!door(s) || s === at[0] || s === at[n]) post(s, vd - .12, y(vd) - .18);
    if (roll3 < .62) for (let i = 0; i < n; i++) { let a = at[i] + .06, e = at[i + 1] - .06; for (const [p, q] of a < ds + .6 && e > ds - .6 ? [[a, ds - .6], [ds + .6, e]] : [[a, e]]) if (q - p > .3) { if (brick && roll3 < .3) { P(BEAM, (p + q) / 2, vd - .22, F - .02, q - p, .78, .2, tone(b.wall, .95), MAT.BRICK | FREE); P(BAR, (p + q) / 2, vd - .25, F + .76, q - p, .05, .26, 0xc4bfb4, MAT.CONCRETE | FREE); } else { P(BAR, (p + q) / 2, vd - .13, F - .02, q - p, .95, .03, trim, MAT.BARS | FREE); P(BAR, (p + q) / 2, vd - .15, F + .9, q - p, .06, .07, trim, MAT.PAINT | FREE); } } }
  } else if (!flat && room > 2.6 && roll < .8) {      // a small porch over the door, gabled or flat
    const d = Math.min(1.9, room - 1), w = Math.min(2.8, s1 - s0), c = Math.max(s0 + w / 2, Math.min(s1 - w / 2, ds)), ye = F + 2.42; deck(c - w / 2, c + w / 2, d); for (const s of [-1, 1]) post(c + s * (w / 2 - .2), d - .15, ye);
    P(BAR, c, d - .2, ye - .02, w, .2, .1, trim, MAT.PAINT | FREE); for (const s of [-1, 1]) { const [x, , z] = on(c + s * w / 2, f0 + d / 2, 0); R.put(BAR, x, ye - .02, z, s * fx, s * fz, d, .2, .08, trim, MAT.PAINT | FREE); }
    if (roll2 < .3) { P(BEAM, c, -.1, ye + .16, w + .3, .16, d + .3, trim, MAT.PAINT | FREE); } else { const h = w / 2 + .22, k = .46, l = h / Math.cos(k), y = ye + .12; for (const s of [-1, 1]) { P(BEAM, c + s * h / 2, -1.6, y + h / 2 * Math.tan(k), l, .07, d + 1.85, tone(b.roof, .86), (tiles ? MAT.TILE : MAT.METAL) | FREE, -s * k); { const x = .17 * Math.tan(k) / 2; P(BAR, c + s * (h / 2 - x * Math.cos(k)), d + .24, y + h / 2 * Math.tan(k) - .1 + x * Math.sin(k), l + x * 2, .17, .05, trim, MAT.PAINT | FREE, -s * k); } } const q = [[-h, 0], [h, 0], [0, h * Math.tan(k)]].map(([s, u]) => { const [x, , z] = on(c + s, f0 + d - .05, 0); return [x, y + u, z]; }); face(q, brick ? tone(b.wall, .95) : trim); }
  } else if (flat || yb > F + 2.8) { const c = on(ds, f0 + .6, 0); slab(c[0], c[2], sx, sz, 2.2, 1.2, F + 2.5, F + 2.62, trim, 1); }
  stairs(P, ds, deep, F - .04 - g(ds, deep + .4), g(ds, deep + .4), kerb - df - deep - .3, s1 - ds > ds - s0 ? 1 : -1);
}

// steps down to the garden; where the street is too near they go down along the wall. shortcut: a car drives through them, give them walls if that shows
function stairs(P, s, f, drop, y, left, side) {
  const n = Math.max(1, Math.min(10, Math.ceil(drop / .18) - 1)), put = (s, f, w, h, d) => P(BEAM, s, f, y - .3, w, h + .3, d, 0xb4b0a6, MAT.CONCRETE | FREE); if (drop < .1 || left < 1) return;
  for (let k = 1; k <= n; k++) { const h = drop * (1 - k / (n + 1)); if (left > n * .3) put(s, f + (k - 1) * .3 - .02, 1.35, h, .32); else { if (k === 1) put(s, f - .02, 1.35, drop, 1); put(s + side * (.675 + (k - .5) * .3), f - .02, .32, h, 1); } }
}

// a terrace house: walls between neighbours that stand forward, and iron lace under both roofs of the verandah
export function terrace(R, { U, b, on, lo, floors, ground }) {
  if (U.kerb <= 3.2) return; const { sx, sz, fw } = U, F = b.floor, P = (kit, s, f, y, w, h, d, c, m) => { const [x, , z] = on(s, f, 0); R.put(kit, x, y, z, sx, sz, w, h, d, c, m); };
  for (const s of [-1, 1]) P(BEAM, s * (fw / 2 - .09), 0, lo - .3, .2, F + b.eh - .42 - lo + .3, 1.58, tone(b.wall, .97), MAT.PAINT | FREE), P(BEAM, s * (fw / 2 - .09), 0, F + b.eh - .43, .2, .15, .8, tone(b.wall, .97), MAT.PAINT | FREE); const [x, , z] = on(fw / 2 - .01, .81, 0); R.put(BEAM, x, F + b.eh - .3, z, U.fx, U.fz, 1.66, .05, fw - .02, tone(b.roof, .9), MAT.SHEET | FREE, -.18);
  for (let k = 0; k < floors; k++) P(BAR, 0, 1.42, F + (k === floors - 1 ? b.eh - .74 : 2.8), fw - .3, .33, .03, 0x2a3330, MAT.BARS | FREE); P(BAR, 0, -.02, lo - .2, fw - .2, F - .03 - lo + .2, 1.55, 0xb4b0a6, MAT.CONCRETE | FREE); const [gx, , gz] = on(U.ts, 2, 0), y = ground(gx, gz); stairs(P, U.ts, 1.53, F - .03 - y, y, U.kerb - 1.9, -Math.sign(U.ts) || 1);
}
