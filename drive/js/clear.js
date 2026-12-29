// Keeps the lanes of the city's own map free: lanes that scrape a house move over or carry no traffic, trees and lamps that
// stand in a lane step aside, and a bridge has no wall where a lane runs through it.
import { beneath } from './plants.js';
const CAR = .98, CELL = 4;

// [ax, az, bx, bz, -, building, which of its walls] of every house wall a car can hit; only the outline outside can break
export function cityWalls(C) {
  const { bb } = C.A, W = []; for (let i = 0; i < bb.length; i += 11) { if (bb[i + 5] === 9 || bb[i + 3] / 10 > bb[i + 2] / 10 + 2.6) continue; for (const [n, q] of C.outlines[i / 11].entries()) q.forEach(([ax, az], k) => { const [bx, bz] = q[(k + 1) % q.length]; if (Math.hypot(bx - ax, bz - az) >= .05) W.push(n ? [ax, az, bx, bz] : [ax, az, bx, bz, false, i / 11, k]); }); } return W;
}

// how far each lane may lie from the middle of its street. room(t) -> the nearest offset that clears every house, or null
export function roomFor(walls) {
  const G = new Map(), S = 8; for (const w of walls) for (let i = Math.floor((Math.min(w[0], w[2]) - 1) / S), a = Math.floor((Math.max(w[0], w[2]) + 1) / S); i <= a; i++) for (let j = Math.floor((Math.min(w[1], w[3]) - 1) / S), b = Math.floor((Math.max(w[1], w[3]) + 1) / S); j <= b; j++) { const k = i * 8192 + j; (G.get(k) || G.set(k, []).get(k)).push(w); }
  const near = (x, z) => { let d = 9; for (const [ax, az, bx, bz] of G.get(Math.floor(x / S) * 8192 + Math.floor(z / S)) || []) { const ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); d = Math.min(d, Math.hypot(ax + ex * t - x, az + ez * t - z)); } return d; };
  const crosses = (x, z, X, Z) => { const n = Math.ceil(Math.hypot(X - x, Z - z) / .2); for (let i = 0; i <= n; i++) if (near(x + (X - x) * i / n, z + (Z - z) * i / n) < .15) return true; return false; };
  const room = (t, two) => { const at = (off) => { let n = 0; for (let s = 0; s <= t.len; s += 1.5) { const o = t.P.at(t.dir ? t.a + s : t.P.length - t.a - s, t.dir ? off : -off); if (near(o.x, o.z) < CAR) n++; } return n; }; let best = t.off, least = at(t.off); for (const d of [.25, -.25, .5, -.5, .75, -.75, 1, -1, 1.25, -1.25]) { if (!least) break; const off = t.off + d; if (two && (off * t.off < 0 || Math.abs(off) < CAR)) continue; const n = at(off); if (n < least) { least = n; best = off; } } return least && t.cls > 9 && !t.up ? null : best; };
  return { room, crosses };
}

export function clearWay(C, roads, { crosses }) {
  const [X0, Z0] = C.play, W = Math.ceil(C.play[2] / CELL) + 2, H = Math.ceil(C.play[3] / CELL) + 2, head = new Int32Array(W * H).fill(-1), next = [], pts = [], o = {}, cell = (x, z) => { const i = Math.floor((x - X0) / CELL), j = Math.floor((z - Z0) / CELL); return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i; };
  for (const t of [...roads.lanes, ...roads.turns]) for (let s = 0; s <= t.len; s += 1.2) { roads.at(t, s, o); const c = cell(o.x, o.z); if (c < 0) continue; next.push(head[c]); head[c] = next.length - 1; pts.push(o.x, o.z, o.y); }
  // does no car pass within r metres of its side here, at any height or between two?
  const free = C.free = (x, z, r, lo = -99, hi = 999) => { const q = r + CAR, a = Math.floor((x - q - X0) / CELL), b = Math.floor((x + q - X0) / CELL), c = Math.floor((z - q - Z0) / CELL), d = Math.floor((z + q - Z0) / CELL); for (let i = Math.max(a, 0); i <= Math.min(b, W - 1); i++) for (let j = Math.max(c, 0); j <= Math.min(d, H - 1); j++) for (let n = head[j * W + i]; n >= 0; n = next[n]) if (Math.hypot(pts[n * 3] - x, pts[n * 3 + 1] - z) < q && pts[n * 3 + 2] > lo && pts[n * 3 + 2] < hi) return false; return true; };
  // the nearest place beside the lanes on the same side of every wall, or null
  const aside = C.aside = (x, z, r) => { if (free(x, z, r)) return [x, z]; for (let d = .4; d <= 2.8; d += .4) for (let k = 0; k < 8; k++) { const X = x + Math.cos(k * Math.PI / 4) * d, Z = z + Math.sin(k * Math.PI / 4) * d; if (free(X, Z, r) && !crosses(x, z, X, Z)) return [X, Z]; } return null; };
  const under = beneath(C.decks); C.lamps = C.lamps.flatMap(([x, z, ...more]) => { const p = aside(x, z, .2); return p && under(p[0], C.ground(...p), p[1], .4, 9.3) === 1 ? [[...p, ...more]] : []; });
  for (const [k, n] of [['trees', 3], ['crowns', 4]]) { const A = k === 'trees' ? C.A.trees : C.crowns; if (!A) continue; const keep = []; for (let i = 0; i < A.length; i += n) { const x = X0 + A[i] / 10, z = Z0 + A[i + 1] / 10, r = n === 4 ? Math.min(1.15, .1 + A[i + 3] / 1400) : .45, p = aside(x, z, r); if (p) keep.push(Math.round((p[0] - X0) * 10), Math.round((p[1] - Z0) * 10), ...A.subarray(i + 2, i + n)); } if (n === 3) C.A.trees = A.constructor.from(keep); else C.crowns = A.constructor.from(keep); }
  for (const d of C.decks) { if (d.k === 1 || !(d.l + d.r).includes('1')) continue; const p = d.p, side = [[...d.l], [...d.r]]; for (let i = 0; i + 5 < p.length; i += 3) { const ex = p[i + 3] - p[i], ez = p[i + 4] - p[i + 1], l = Math.hypot(ex, ez) || 1, n = Math.max(1, Math.round(l)); for (const k of [0, 1]) if (side[k][i / 3] === '1') for (let q = 0; q <= n; q++) { const w = k ? d.w[1] : -d.w[0], t = q / n, y = p[i + 2] + (p[i + 5] - p[i + 2]) * t; if (!free(p[i] + ex * t - ez / l * w, p[i + 1] + ez * t + ex / l * w, -.05, y - 1, y + 1)) { side[k][i / 3] = '0'; break; } } } d.l = side[0].join(''); d.r = side[1].join(''); }
}
