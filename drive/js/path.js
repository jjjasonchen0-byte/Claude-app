// A polyline with arc-length lookup, shared by road paint, traffic, trams and walkers.
export class Path {
  constructor(p) {                      // flat [x, z, y, …]
    this.p = p; const n = this.n = p.length / 3, c = this.c = new Float32Array(n);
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
    o.x = p[i] + (p[j] - p[i]) * t + nx * off; o.z = p[i + 1] + (p[j + 1] - p[i + 1]) * t + nz * off; o.y = p[i + 2] + (p[j + 2] - p[i + 2]) * t; return o;
  }
}
