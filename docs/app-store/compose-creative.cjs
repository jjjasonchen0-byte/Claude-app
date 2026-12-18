// Made with: node docs/app-store/compose-creative.cjs (needs Playwright and the Inter font installed).
// The App Store's creative assets, in the screenshots' style (PNG: App Store Connect refused a .jpg header):
//   creative/header.png          product page header, 3840 × 1646 (21:9)
//   creative/search-results.png  search results, 3840 × 2560 (3:2)
// The streets are made up (no real map, so there is nothing to credit: Apple allows no
// copyright notices on these). As in the app, they flood out from four starting points,
// and everyone's trip to the meeting spot takes about the same time.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, 'creative');

const PEOPLE = {
  you: { name: 'You', letter: 'Y', color: '#0a84ff' },
  jake: { name: 'Jake', letter: 'J', color: '#ff9500' },
  emily: { name: 'Emily', letter: 'E', color: '#34c759' },
  ryan: { name: 'Ryan', letter: 'R', color: '#af52de' },
};

// Runs in the page: draws the streets on a canvas and places the pins and labels.
function draw(cfg) {
  const M = cfg.map;
  const host = document.getElementById('map');
  Object.assign(host.style, { left: M.x + 'px', top: M.y + 'px', width: M.w + 'px', height: M.h + 'px', borderRadius: (M.r || 0) + 'px' });
  const cv = document.createElement('canvas');
  cv.width = M.w; cv.height = M.h; host.prepend(cv);
  const g = cv.getContext('2d');
  let seed = cfg.seed >>> 0;
  const R = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const W = M.w, H = M.h, a = cfg.angle * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  const su = cfg.spacing * cfg.blockRatio, sv = cfg.spacing;
  const xy = (u, v) => {
    const x = W / 2 + u * ca - v * sa, y = H / 2 + u * sa + v * ca, A = cfg.warp;
    return [x + A * Math.sin(y / 610 + 0.7) + A * 0.5 * Math.sin(y / 230 + x / 900), y + A * Math.sin(x / 740 + 1.9)];
  };
  const rv = cfg.river;
  const riverX = (y) => { const t = y / H; return W * (rv.x0 + (rv.x1 - rv.x0) * t + rv.amp * Math.sin(t * Math.PI * 1.3 + rv.ph)); };
  const wet = (x, y) => Math.abs(x - riverX(y)) < rv.w / 2;
  const inPark = (i, j) => cfg.parks.some((p) => i > p.i0 && i < p.i1 && j > p.j0 && j < p.j1);

  // Street corners on a jittered, tilted grid (long blocks one way, short the other).
  const n = Math.ceil(Math.hypot(W, H) / sv / 2) + 3;
  const key = (i, j) => (i + n) * (2 * n + 1) + (j + n);
  const at = new Map(), pts = [];
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const [x, y] = xy(i * su + (R() - 0.5) * su * cfg.jitter, j * sv + (R() - 0.5) * sv * cfg.jitter);
    if (x < -su || x > W + su || y < -su || y > H + su || wet(x, y) || inPark(i, j)) continue;
    at.set(key(i, j), pts.length); pts.push({ x, y, i, j });
  }
  const adj = pts.map(() => []), edges = [];
  const link = (p, q, major) => {
    const L = Math.hypot(pts[p].x - pts[q].x, pts[p].y - pts[q].y), w = L * (major ? 0.8 : 1);
    edges.push({ p, q, major }); adj[p].push([q, w]); adj[q].push([p, w]);
  };
  const midWet = (p, q) => wet((pts[p].x + pts[q].x) / 2, (pts[p].y + pts[q].y) / 2);
  for (const [, id] of at) {
    const { i, j } = pts[id];
    const r = at.get(key(i + 1, j)), d = at.get(key(i, j + 1));
    if (r !== undefined && !midWet(id, r) && (j % cfg.majorEvery === 0 || R() > cfg.drop)) link(id, r, j % cfg.majorEvery === 0);
    if (d !== undefined && !midWet(id, d)) link(id, d, i % cfg.majorEvery === 0);
  }
  // Bridges: every few streets, across the river.
  const rows = new Map();
  for (let id = 0; id < pts.length; id++) { const j = pts[id].j; if (j % cfg.bridgeEvery === 0) (rows.get(j) || rows.set(j, []).get(j)).push(id); }
  for (const ids of rows.values()) {
    ids.sort((p, q) => pts[p].i - pts[q].i);
    for (let k = 1; k < ids.length; k++) {
      const p = ids[k - 1], q = ids[k];
      if (pts[q].i - pts[p].i > 1 && pts[q].i - pts[p].i < 6 && midWet(p, q)) link(p, q, true);
    }
  }

  // Travel times from each person (Dijkstra), and the fairest corner in the middle.
  const dijkstra = (src) => {
    const D = new Float64Array(pts.length).fill(Infinity), P = new Int32Array(pts.length).fill(-1), h = [[0, src]];
    D[src] = 0;
    const push = (e) => { h.push(e); let c = h.length - 1; while (c) { const p = (c - 1) >> 1; if (h[p][0] <= h[c][0]) break; [h[p], h[c]] = [h[c], h[p]]; c = p; } };
    const pop = () => { const top = h[0], last = h.pop(); if (h.length) { h[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === c) break; [h[m], h[c]] = [h[c], h[m]]; c = m; } } return top; };
    while (h.length) { const [d, u] = pop(); if (d > D[u]) continue; for (const [v, w] of adj[u]) if (d + w < D[v]) { D[v] = d + w; P[v] = u; push([D[v], v]); } }
    return { D, P };
  };
  const nearest = (x, y) => { let b = 0, bd = Infinity; for (let id = 0; id < pts.length; id++) { const d = (pts[id].x - x) ** 2 + (pts[id].y - y) ** 2; if (d < bd && adj[id].length > 1) { bd = d; b = id; } } return b; };
  // The meeting spot is where it's asked for; each person starts near where they're asked to,
  // at a corner whose trip to the spot takes the minutes asked for (so the times shown are real).
  const meet = nearest(cfg.meet[0] * W, cfg.meet[1] * H), toMeet = dijkstra(meet).D;
  const unit = cfg.people.reduce((sum, p) => sum + toMeet[nearest(p.fx * W, p.fy * H)] / p.min, 0) / cfg.people.length;
  const people = cfg.people.map((p) => {
    const tx = p.fx * W, ty = p.fy * H, goal = p.min * unit;
    let node = -1, best = Infinity;
    for (let id = 0; id < pts.length; id++) {
      const [x0, y0, x1, y1] = cfg.area, q = pts[id];
      if (adj[id].length < 2 || !Number.isFinite(toMeet[id]) || q.x < x0 * W || q.x > x1 * W || q.y < y0 * H || q.y > y1 * H) continue;
      const score = 8 * Math.abs(toMeet[id] - goal) / goal + Math.hypot(pts[id].x - tx, pts[id].y - ty) / (W * 0.06);
      if (score < best) { best = score; node = id; }
    }
    return { ...p, node };
  });
  for (const p of people) Object.assign(p, dijkstra(p.node));
  const T = Math.max(...people.map((p) => p.D[meet]));

  // The map: land, parks, river, streets, the floods, then the routes to the meeting spot.
  g.fillStyle = cfg.land; g.fillRect(0, 0, W, H);
  g.fillStyle = '#d3ebcf';
  for (const p of cfg.parks) {
    g.beginPath();
    [[p.i0, p.j0], [p.i1, p.j0], [p.i1, p.j1], [p.i0, p.j1]].forEach(([i, j], k) => { const [x, y] = xy(i * su, j * sv); k ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.closePath(); g.fill();
  }
  g.strokeStyle = '#b5d4f7'; g.lineWidth = rv.w; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); for (let y = -rv.w; y <= H + rv.w; y += 20) y === -rv.w ? g.moveTo(riverX(y), y) : g.lineTo(riverX(y), y); g.stroke();
  const seg = (e) => { g.beginPath(); g.moveTo(pts[e.p].x, pts[e.p].y); g.lineTo(pts[e.q].x, pts[e.q].y); g.stroke(); };
  for (const e of edges) { g.strokeStyle = e.major ? '#f6e2a4' : '#ffffff'; g.lineWidth = cfg.lw * (e.major ? 1.9 : 1); seg(e); }
  const reach = T * cfg.reach, flooded = [];
  for (const e of edges) {
    let k = -1, t = Infinity;
    people.forEach((p, pk) => { const d = Math.min(p.D[e.p], p.D[e.q]); if (d < t) { t = d; k = pk; } });
    if (t <= reach) flooded.push([t, k, e]);
  }
  flooded.sort((u, v) => v[0] - u[0]);
  for (const [t, k, e] of flooded) {
    g.globalAlpha = 0.95 - 0.6 * (t / reach);
    g.strokeStyle = people[k].color; g.lineWidth = cfg.flw * (e.major ? 1.6 : 1); seg(e);
  }
  g.globalAlpha = 1;
  for (const p of people) {
    const path = []; for (let u = meet; u !== -1; u = p.P[u]) path.push(pts[u]);
    const line = () => { g.beginPath(); path.forEach((q, k) => (k ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y))); g.stroke(); };
    g.setLineDash([]); g.strokeStyle = '#fff'; g.lineWidth = cfg.rw + cfg.rw * 0.9; line();
    g.setLineDash([cfg.rw * 2.2, cfg.rw * 1.5]); g.strokeStyle = p.color; g.lineWidth = cfg.rw; line();
  }
  g.setLineDash([]);

  // Pins, travel times and the meeting spot.
  const put = (html, x, y, cls) => { const el = document.createElement('div'); el.className = cls; el.innerHTML = html; el.style.left = x + 'px'; el.style.top = y + 'px'; host.appendChild(el); return el; };
  for (const p of people) {
    const { x, y } = pts[p.node], min = Math.round(p.D[meet] / unit);
    put(p.letter, x, y, 'pin').style.background = p.color;
    const chip = put(`${p.name} · ${min} min`, x, y, 'chip ' + (p.chip || 'above'));
    chip.style.color = p.color; chip.style.borderColor = p.color;
  }
  put('', pts[meet].x, pts[meet].y, 'meet');
  put('Meet here', pts[meet].x, pts[meet].y, 'meet-label');
}

const page = (cfg, body) => `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:${cfg.W}px;height:${cfg.H}px;overflow:hidden}
body{background:radial-gradient(120% 90% at 50% 0%,#ffffff 0%,#eef2fb 55%,#e4ebf8 100%);font-family:Inter;color:#0b0b10;position:relative}
#map{position:absolute;overflow:hidden}
#map canvas{position:absolute;inset:0}
.pin,.chip,.meet,.meet-label{position:absolute;z-index:3;transform:translate(-50%,-50%);white-space:nowrap}
.pin{width:${cfg.pin}px;height:${cfg.pin}px;border-radius:50%;border:${cfg.pin * 0.085}px solid #fff;box-sizing:border-box;color:#fff;
  font:700 ${cfg.pin * 0.46}px/1 Inter;display:flex;align-items:center;justify-content:center;box-shadow:0 ${cfg.pin * 0.1}px ${cfg.pin * 0.28}px rgba(20,30,60,.28)}
.chip{background:#fff;border:${cfg.chip * 0.075}px solid;border-radius:${cfg.chip * 0.32}px;padding:${cfg.chip * 0.26}px ${cfg.chip * 0.5}px;
  font:600 ${cfg.chip}px/1 Inter;letter-spacing:-0.01em;box-shadow:0 ${cfg.chip * 0.12}px ${cfg.chip * 0.4}px rgba(20,30,60,.14)}
.chip.above{transform:translate(-50%,calc(-100% - ${cfg.pin * 0.62}px))}
.chip.below{transform:translate(-50%,${cfg.pin * 0.62}px)}
.meet{width:${cfg.pin * 0.56}px;height:${cfg.pin * 0.56}px;border-radius:50%;background:#0a84ff;border:${cfg.pin * 0.1}px solid #fff;
  box-shadow:0 0 0 ${cfg.pin * 0.22}px rgba(10,132,255,.2),0 ${cfg.pin * 0.08}px ${cfg.pin * 0.24}px rgba(20,30,60,.3)}
.meet-label{transform:translate(-50%,${cfg.pin * 0.5}px);background:#1c1c1e;color:#fff;border-radius:${cfg.chip * 0.3}px;
  padding:${cfg.chip * 0.26}px ${cfg.chip * 0.5}px;font:600 ${cfg.chip}px/1 Inter;box-shadow:0 ${cfg.chip * 0.12}px ${cfg.chip * 0.4}px rgba(20,30,60,.25)}
h1{margin:0;position:absolute;z-index:2;left:0;right:0;text-align:center;font-weight:800;letter-spacing:-0.045em;line-height:1.05}
h1 b{color:#0a84ff;font-weight:800}
p.sub{margin:0;position:absolute;z-index:2;left:0;right:0;text-align:center;font-weight:500;letter-spacing:-0.02em;line-height:1.3;color:rgba(11,11,16,.58)}
.glow{position:absolute;z-index:1;transform:translate(-50%,-50%);border-radius:50%;
  background:radial-gradient(closest-side,rgba(255,255,255,.97) 0%,rgba(255,255,255,.9) 55%,rgba(255,255,255,0) 100%)}
</style></head><body><div id="map"></div>${body}<script>(${draw})(${JSON.stringify(cfg)})</script></body></html>`;

const person = (id, fx, fy, min, chip) => ({ ...PEOPLE[id], fx, fy, min, chip });
const ASSETS = [
  {
    // Header: the map fills the banner, one line on top; the meeting spot sits in the middle.
    file: 'header.png',
    cfg: {
      W: 3840, H: 1646, seed: 7, pin: 160, chip: 74,
      map: { x: 0, y: 0, w: 3840, h: 1646 },
      land: '#eef0f4', spacing: 66, blockRatio: 2.3, angle: -14, jitter: 0.08, warp: 46, drop: 0.07, majorEvery: 5, bridgeEvery: 4,
      lw: 5, flw: 6.5, rw: 17, reach: 1.12,
      river: { x0: 0.355, x1: 0.315, amp: 0.012, ph: 0.4, w: 170 },
      parks: [{ i0: 5, i1: 8, j0: -9, j1: -4 }],
      meet: [0.5, 0.66], area: [0.08, 0.25, 0.92, 0.8],
      people: [person('ryan', 0.15, 0.42, 31), person('jake', 0.34, 0.76, 28, 'below'), person('emily', 0.82, 0.47, 32), person('you', 0.71, 0.7, 30, 'below')],
    },
    body: `<div class="glow" style="left:1920px;top:430px;width:2900px;height:820px"></div>
<h1 style="top:250px;font-size:210px">Meet in the <b>middle.</b></h1>
<p class="sub" style="top:500px;font-size:84px">The spot that’s fair for everyone.</p>`,
  },
  {
    // Search results: a headline that says what the app does, and the map on a card below.
    file: 'search-results.png',
    cfg: {
      W: 3840, H: 2560, seed: 21, pin: 160, chip: 74,
      map: { x: 200, y: 780, w: 3440, h: 1600, r: 110 },
      land: '#eef0f4', spacing: 66, blockRatio: 2.3, angle: -14, jitter: 0.08, warp: 46, drop: 0.07, majorEvery: 5, bridgeEvery: 4,
      lw: 5, flw: 6.5, rw: 17, reach: 1.12,
      river: { x0: 0.31, x1: 0.27, amp: 0.012, ph: 1.1, w: 160 },
      parks: [{ i0: 4, i1: 7, j0: -8, j1: -4 }],
      meet: [0.49, 0.5], area: [0.06, 0.14, 0.94, 0.84],
      people: [person('ryan', 0.15, 0.36, 31), person('jake', 0.27, 0.78, 29, 'below'), person('emily', 0.84, 0.34, 32), person('you', 0.73, 0.76, 30, 'below')],
    },
    body: `<h1 style="top:190px;font-size:240px">Fair for <b>everyone.</b></h1>
<p class="sub" style="top:480px;font-size:96px">Find the spot where everyone’s trip is about the same.</p>
<div style="position:absolute;left:200px;top:780px;width:3440px;height:1600px;border-radius:110px;box-shadow:0 60px 120px rgba(30,50,90,.18)"></div>`,
  },
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  for (const { file, cfg, body } of ASSETS) {
    const p = await b.newPage({ viewport: { width: cfg.W, height: cfg.H }, deviceScaleFactor: 1 });
    await p.setContent(page(cfg, body));
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(OUT, file), type: 'png' });
    await p.close();
    console.log(file, cfg.W, '×', cfg.H);
  }
  await b.close();
})();
