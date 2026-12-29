// A polyline with arc-length lookup, shared by road paint, traffic, trams and walkers.
export class Path {
  constructor(p, b) {                   // flat [x, z, y, …]; b: how much it leans at each point, metres up for each metre to the right
    this.p = p; this.b = b; const n = this.n = p.length / 3, c = this.c = new Float32Array(n);
    for (let i = 1; i < n; i++) c[i] = c[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2]);
    this.length = c[n - 1];
  }
  // point at distance s, moved `off` metres to the right; {x,z,y,dx,dz}
  at(s, off = 0, o = {}) {
    const { p, c, n } = this; let a = 0, b = n - 1; while (b - a > 1) { const m = a + b >> 1; if (c[m] <= s) a = m; else b = m; }
    const i = a * 3, j = b * 3, l = c[b] - c[a] || 1, t = (s - c[a]) / l; o.dx = (p[j] - p[i]) / l; o.dz = (p[j + 1] - p[i + 1]) / l;
    let nx = -o.dz, nz = o.dx;
    if (off) {                          // mitre at the corners so parallel lines stay parallel
      const k = t < .5 ? a : b, q = t < .5 ? a - 1 : b + 1;
      if (q >= 0 && q < n) { const g = t < .5 ? c[a] - c[q] : c[q] - c[b], u = q * 3, v = k * 3, sg = t < .5 ? 1 : -1, ex = (p[v] - p[u]) / g * sg, ez = (p[v + 1] - p[u + 1]) / g * sg; let mx = nx - ez, mz = nz + ex; const m = mx * nx + mz * nz; if (m > .5) { const w = Math.abs(t < .5 ? .5 - t : t - .5) * 2; mx /= m; mz /= m; nx += (mx - nx) * w; nz += (mz - nz) * w; } }
    }
    o.x = p[i] + (p[j] - p[i]) * t + nx * off; o.z = p[i + 1] + (p[j + 1] - p[i + 1]) * t + nz * off; o.y = p[i + 2] + (p[j + 2] - p[i + 2]) * t + (off && this.b ? off * (this.b[a] + (this.b[b] - this.b[a]) * t) : 0); return o;
  }
}
// The map keeps the fewest points that hold a street to a few centimetres. This puts the curve back between them, in plan and in height: pieces no longer
// than it takes to turn a degree and a half or so, one piece where it runs straight. -> [points, lean]
export function refine(p, b) {
  const n = p.length / 3, q = [], c = []; if (n < 3) return [p, b]; const add = (x, z, y, l) => { q.push(x, z, y); c.push(l); };
  const L = [], U = []; for (let i = 0; i < n - 1; i++) { const dx = p[i * 3 + 3] - p[i * 3], dz = p[i * 3 + 4] - p[i * 3 + 1], l = Math.hypot(dx, dz) || 1e-3; L.push(l); U.push([dx / l, dz / l, (p[i * 3 + 5] - p[i * 3 + 2]) / l]); }
  // the way it goes at a point: between that of both sides, nearer to the shorter one. A long straight stays straight: only its last metres bend
  const R = [], W = []; for (let i = 1; i < n - 1; i++) { const a = Math.min(L[i - 1], L[i] * 1.5 + 3, 30), d = Math.min(L[i], L[i - 1] * 1.5 + 3, 30), u = U[i - 1], v = U[i], k = 1 / (a + d); R[i] = [a, d]; W[i] = u[0] * v[0] + u[1] * v[1] < .6 ? null : [0, 1, 2].map((e) => (u[e] * d + v[e] * a) * k); }
  add(p[0], p[1], p[2], b[0]); for (let i = 0; i < n - 1; i++) {
    const l = L[i], u = U[i], x = p[i * 3], z = p[i * 3 + 1], y = p[i * 3 + 2], at = [[0, W[i] || u]], ra = W[i] ? R[i][1] : 0, rb = W[i + 1] ? R[i + 1][0] : 0; if (ra + rb < l - 1) { if (ra) at.push([ra, u]); if (rb) at.push([l - rb, u]); } at.push([l, W[i + 1] || u]);
    for (let k = 1; k < at.length; k++) { const [s0, t0] = at[k - 1], [s1, t1] = at[k], g = s1 - s0, turn = Math.hypot(t0[0] - u[0], t0[1] - u[1]) + Math.hypot(t1[0] - u[0], t1[1] - u[1]), rise = Math.abs(t0[2] - u[2]) + Math.abs(t1[2] - u[2]), m = Math.min(Math.ceil(g / 1.5), Math.max(1, Math.ceil(turn / .03), Math.ceil(rise / .012)));
      for (let j = 1; j <= m; j++) { const f = j / m, s = s0 + g * f, h = g * f * (1 - f) * (1 - f), e = -g * f * f * (1 - f), v = (d) => (t0[d] - u[d]) * h + (t1[d] - u[d]) * e; if (j === m && k === at.length - 1) add(p[i * 3 + 3], p[i * 3 + 4], p[i * 3 + 5], b[i + 1]); else add(x + u[0] * s + v(0), z + u[1] * s + v(1), y + u[2] * s + v(2), b[i] + (b[i + 1] - b[i]) * s / l); } }
  }
  return [q, c];
}
