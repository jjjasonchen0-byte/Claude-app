# Sydney's buses, the yellow double-decker, a delivery truck and the light-rail tram, modelled here at about their real sizes; no badges.
#   python heavy.py <out folder> [id …]      -> <out>/<id>.glb, which tools/traffic.mjs turns into the game's files.      needs: pip install bpy (for its flat triangulation)
# A body is one sheet: round the vehicle (u, metres from the middle of the nose) by height (v). Windows, doors, lamps, gaps and livery are outlines on that sheet;
# it is cut along them, every piece gets what it is made of and how deep it sits, and the sheet is wrapped round the plan. x is left (the kerb), y up, z forward.
import json, math, os, struct, sys
import numpy as np
import bpy  # noqa: F401  mathutils comes with it
from mathutils.geometry import delaunay_2d_cdt

A = np.array; UP = A([0., 1, 0])
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
lin = lambda table, x: np.interp(x, *zip(*table))
rot = lambda ax, a: (lambda c, s: A({'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[ax]))(math.cos(a), math.sin(a))


class Kit:
    def __init__(s): s.parts = {}; s.riders = []; s.signs = []
    def add(s, code, P, N, I, group='body'):
        P, N, I = A(P, float), unit(A(N, float)), A(I, int).reshape(-1, 3)
        g = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); wrong = (g * N[I].sum(1)).sum(1) < 0; I[wrong] = I[wrong][:, [0, 2, 1]]
        s.parts.setdefault((group, code), []).append((P, N, I[np.linalg.norm(g, axis=1) > 1e-10]))
    # a box with rounded edges: middle, full size, turned by R about its middle
    def box(s, c, size, code, r=.012, R=None, group='body', seg=1):
        h = A(size, float) / 2; r = min(r, *(h * .95)); k = h - r; P, N, I = [], [], []; R = np.eye(3) if R is None else R
        for a in range(3):
            b, d = (a + 1) % 3, (a + 2) % 3; steps = [r * math.tan(math.pi / 4 * i / seg) for i in range(seg + 1)]
            gb, gd = ([-k[e] - t for t in reversed(steps)] + [k[e] + t for t in steps] for e in (b, d)); m = len(gb)
            for sg in (-1, 1):
                o = len(P)
                for x in gb:
                    for y in gd: q = np.zeros(3); q[a] = sg * h[a]; q[b] = x; q[d] = y; core = np.clip(q, -k, k); n = unit(q - core); P.append(core + r * n); N.append(n)
                I += [t for i in range(m - 1) for j in range(m - 1) for p in [o + i * m + j] for t in ([p, p + 1, p + m], [p + 1, p + m + 1, p + m])]
        s.add(code, A(P) @ R.T + A(c), A(N) @ R.T, I, group)
    def tube(s, pts, r, code, n=8, group='body', caps=True):
        pts = A(pts, float); T = unit(np.gradient(pts, axis=0)); side = unit(np.cross(T[0], UP if abs(T[0][1]) < .9 else A([1., 0, 0]))); P, N, I = [], [], []
        for i, (p, t) in enumerate(zip(pts, T)):
            side = unit(side - t * (side @ t)); up = np.cross(t, side); k = 1.
            if 0 < i < len(pts) - 1: k = 1 / max(.5, math.sqrt((1 + unit(p - pts[i - 1]) @ unit(pts[i + 1] - p)) / 2))
            for j in range(n + 1): a = j / n * 2 * math.pi; d = side * math.cos(a) + up * math.sin(a); P.append(p + d * r * k); N.append(d)
        m = n + 1; I = [t for i in range(len(pts) - 1) for j in range(n) for q in [i * m + j] for t in ([q, q + 1, q + m], [q + 1, q + m + 1, q + m])]; s.add(code, P, N, I, group)
        if caps:
            for e, sg in ((0, -1), (-1, 1)): s.disc(pts[e], T[e] * sg, r, code, n, group)
    def disc(s, c, n, r, code, seg=20, group='body', inner=0.):
        n = unit(A(n, float)); a = unit(np.cross(n, UP if abs(n[1]) < .9 else A([1., 0, 0]))); b = np.cross(n, a); t = np.linspace(0, 2 * math.pi, seg + 1)[:, None]; ring = a * np.cos(t) + b * np.sin(t); P = np.vstack([A(c) + ring * r, A(c) + ring * max(inner, 1e-6)]); m = seg + 1
        s.add(code, P, np.repeat(n[None], len(P), 0), [q for j in range(seg) for q in ([j, j + 1, j + m], [j + 1, j + m + 1, j + m])], group)
    # turned on a lathe: rows of (radius, distance along the axis, code of the piece up to the next row); sharp where the code or the angle changes much
    def lathe(s, rows, c, axis, n=28, group='body'):
        axis = unit(A(axis, float)); a = unit(np.cross(axis, UP if abs(axis[1]) < .9 else A([1., 0, 0]))); b = np.cross(axis, a); t = np.linspace(0, 2 * math.pi, n + 1)[:, None]; ring = a * np.cos(t) + b * np.sin(t); seg = []
        for (r0, h0, code, *_), (r1, h1, *_) in zip(rows, rows[1:]): d = unit(A([r1 - r0, h1 - h0], float)); seg.append((r0, h0, r1, h1, code, A([d[1], -d[0]])))
        for i, (r0, h0, r1, h1, code, q) in enumerate(seg):
            if not code: continue
            qa, qb = (unit(q + seg[j][5]) if 0 <= j < len(seg) and seg[j][5] @ q > .6 else q for j in (i - 1, i + 1)); P = np.vstack([A(c) + ring * r0 + axis * h0, A(c) + ring * r1 + axis * h1]); N = np.vstack([ring * qa[0] + axis * qa[1], ring * qb[0] + axis * qb[1]]); m = n + 1
            s.add(code, P, N, [x for j in range(n) for x in ([j, j + 1, j + m], [j + 1, j + m + 1, j + m])], group)
    def save(s, path):
        out, buf, view, acc, mats, nodes, meshes = [], b'', [], [], [], [], []
        def put(a, ty, ct, **k): nonlocal buf; view.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': a.nbytes}); buf += a.tobytes(); acc.append({'bufferView': len(view) - 1, 'componentType': ct, 'count': len(a), 'type': ty, **k}); return len(acc) - 1
        for (group, code), L in s.parts.items():
            n = 0; P, N, I = [], [], []
            for p, q, i in L: P.append(p); N.append(q); I.append(i + n); n += len(p)
            P, N, I = np.vstack(P).astype('<f4'), np.vstack(N).astype('<f4'), np.vstack(I).astype('<u4').ravel(); mats.append({'name': code, 'pbrMetallicRoughness': {'baseColorFactor': [*LOOK.get(code, (.05, .05, .05)), .35 if code in ('Glass', 'Lens') else 1], 'metallicFactor': 0, 'roughnessFactor': .5}, **({'alphaMode': 'BLEND'} if code in ('Glass', 'Lens') else {})})
            meshes.append({'primitives': [{'attributes': {'POSITION': put(P, 'VEC3', 5126, min=P.min(0).tolist(), max=P.max(0).tolist()), 'NORMAL': put(N, 'VEC3', 5126)}, 'indices': put(I, 'SCALAR', 5125), 'material': len(mats) - 1}]}); nodes.append({'mesh': len(meshes) - 1, 'name': group})
        j = json.dumps({'asset': {'version': '2.0', 'generator': 'drive/tools/heavy.py'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes))), 'extras': {'riders': np.round(s.riders, 3).tolist(), 'signs': np.round(s.signs, 4).tolist()}}], 'nodes': nodes, 'meshes': meshes, 'materials': mats, 'accessors': acc, 'bufferViews': view, 'buffers': [{'byteLength': len(buf)}]}).encode(); j += b' ' * (-len(j) % 4)
        open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(buf)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(buf), b'BIN\0') + buf); return sum(len(i) for L in s.parts.values() for *_, i in L)


# colours for a first look at the raw files; the game has its own (js/fleet.js)
LOOK = {'Paint': (.8, .82, .84), 'Gloss': (.01, .01, .012), 'Trim': (.03, .03, .03), 'Glass': (.05, .06, .07), 'Navy': (.01, .03, .16), 'Sky': (.05, .35, .7), 'Red': (.55, .01, .02), 'Head': (1, 1, .9), 'Tail': (.7, .02, .02), 'Marker': (.7, .02, .02), 'Amber': (.9, .35, .02), 'White': (.8, .8, .8), 'Chrome': (.7, .7, .7), 'Rim': (.6, .6, .62), 'RimDark': (.06, .06, .06), 'Tyre': (.025, .025, .025), 'Mirror': (.6, .65, .7), 'Lens': (.2, .2, .2), 'Roof': (.7, .7, .68), 'Disc': (.45, .45, .46), 'Seat': (.03, .06, .2), 'Pole': (.8, .5, .02), 'Cabin': (.5, .5, .48), 'Floor': (.12, .13, .14), 'Strip': (1, 1, .95), 'Inside': (.06, .06, .055)}


def rounded(P, r, n=4):                                   # a polygon with its corners rounded
    P = [A(p, float) for p in P]; out = []
    for i, p in enumerate(P):
        a, b = P[i - 1] - p, P[(i + 1) % len(P)] - p; la, lb = np.linalg.norm(a), np.linalg.norm(b); k = min(r, la * .45, lb * .45); a, b = p + a / la * k, p + b / lb * k
        for j in range(n + 1): t = j / n; out.append((1 - t) ** 2 * a + 2 * t * (1 - t) * p + t * t * b)
    return out
rect = lambda a, b, c, d: [(a, b), (c, b), (c, d), (a, d)]


class Skin:
    # hw half width; zf, zr the ends; y0 the lower edge, ye where the wall turns into the roof over a curve rx wide and ry high; cf, cr corner radius seen from above, bf, br how far the ends bulge;
    # side: (height, how far in); front, rear: (height, how far back), fading out `fade` metres behind the end
    def __init__(s, kit, hw, zf, zr, y0, ye, rx=.28, ry=.22, cf=.3, cr=.2, bf=.12, br=.05, side=((0, 0), (9, 0)), front=((0, 0), (9, 0)), rear=((0, 0), (9, 0)), fade=1.2, crown=.04, bend=88):
        s.kit = kit; s.__dict__.update(hw=hw, zf=zf, zr=zr, y0=y0, ye=ye, rx=rx, ry=ry, side=side, front=front, rear=rear, fade=fade, crown=crown, bf=bf, br=br, reg=[]); s.th = math.radians(bend); s.arc = .5 * (rx + ry); s.top = ye + s.arc * s.th
        def end(z, c, b, sg):
            w = hw - c; P = [(x, z - sg * b * (x / w) ** 2) for x in np.linspace(0, w, 13)]; m = 2 * b / w; q0, q1, q2 = A([w, z - sg * b]), A([hw, z - sg * (b + m * c)]), A([hw, z - sg * (b + m * c + c)]); return P[:-1] + [tuple((1 - t) ** 2 * q0 + 2 * t * (1 - t) * q1 + t * t * q2) for t in np.linspace(0, 1, 11)]
        f, r = end(zf, cf, bf, 1), end(zr, cr, br, -1)[::-1]; s.P = A(f + r); d = np.linalg.norm(np.diff(s.P, axis=0), axis=1); s.U = np.concatenate([[0], np.cumsum(d)]); s.nf = len(f); s.end = s.U[-1]; T = unit(np.gradient(s.P, s.U, axis=0)); T[0] = T[-1] = (1, 0); T[-1] = (-1, 0); s.N = np.stack([-T[:, 1], T[:, 0]], 1)
        s.N[s.nf - 1] = s.N[s.nf] = (1, 0); s.zs = s.P[s.nf - 1, 1]; s.us = s.U[s.nf - 1]
    def S(s, z): return s.us + (s.zs - z)                                       # u of a place on the left side
    def F(s, x): return float(np.sign(x) * np.interp(abs(x), s.P[:s.nf, 0], s.U[:s.nf]))      # … on the front
    def R(s, x): return float(np.interp(abs(x), s.P[s.nf:, 0][::-1], s.U[s.nf:][::-1]) * (1 if x >= 0 else -1))      # … on the rear, on the left or right half
    def base(s, u, v):
        a = np.abs(u); x, z = np.interp(a, s.U, s.P[:, 0]), np.interp(a, s.U, s.P[:, 1]); nx, nz = np.interp(a, s.U, s.N[:, 0]), np.interp(a, s.U, s.N[:, 1]); l = np.hypot(nx, nz); nx, nz = nx / l, nz / l
        th = np.clip((v - s.ye) / s.arc, 0, s.th); y = np.minimum(v, s.ye) + s.ry * np.sin(th); i = lin(s.side, np.minimum(v, s.ye)) + s.rx * (1 - np.cos(th))
        X, Z = np.minimum(x - nx * i, s.hw - i), z - nz * i
        if s.br == 0: Z = np.maximum(Z, s.zr + i)
        if s.bf == 0: Z = np.minimum(Z, s.zf - i)
        Z = Z - smooth(s.zf - s.fade, s.zf - .2, z) * lin(s.front, y) + (1 - smooth(s.zr + .2, s.zr + s.fade, z)) * lin(s.rear, y); return np.stack([X * np.where(u < 0, -1, 1), y, Z], -1)
    def normal(s, u, v):
        e = 4e-3; a, b = s.base(u + e, v) - s.base(u - e, v), s.base(u, np.minimum(v + e, s.top)) - s.base(u, v - e); return unit(np.cross(a, b))
    def at(s, u, v, d=0.): u, v = np.atleast_1d(A(u, float)), np.atleast_1d(A(v, float)); return s.base(u, v) + s.normal(u, v) * np.reshape(d, (-1, 1))
    # where something can be fixed: place, outward, along, up
    def on(s, u, v, d=0.): n = s.normal(A([u]), A([v]))[0]; p = s.at(u, v, d)[0]; a = unit(np.cross(UP, n)); return p, n, a, np.cross(n, a)
    # a sign lying on the sheet: middle, size, lean, which way it looks (0 front, 1 back, 2 left, 3 right) and how far its ends fall back round the bend
    def sign(s, u, y, w, h, side, d=.006): p, n, a, _ = s.on(u, y, d); z = n[2] if side == 0 else -n[2] if side == 1 else abs(n[0]); q = s.at(u + w / 2 * (1 if side == 0 else -1), y, d)[0] if side < 2 else p; s.kit.signs.append([*p, w, h, math.atan2(-n[1], z), side, abs(q[2] - p[2])])
    # outlines, later ones lie on top. d: how deep; code None: a hole; cover: a clear sheet over it; at: 1 left, -1 right, 0 both, None: as it is
    def cut(s, poly, code, d=0., at=None, cover=None, wall='Trim', r=0.):
        if r: poly = rounded(poly, r)
        for k in ((None,) if at is None else (1, -1) if at == 0 else (at,)): s.reg.append(([(p[0] if k is None else p[0] * k, p[1]) for p in poly], code, d, cover, wall))
    # the same in metres along the side (z, y) or across the front or rear (x, y)
    def flank(s, poly, code, d=0., at=0, r=0., **k): s.cut([(s.S(z), y) for z, y in (rounded(poly, r) if r else poly)], code, d, at, **k)
    def nose(s, poly, code, d=0., both=False, r=0., **k):
        P = rounded(poly, r) if r else poly
        for m in (1, -1) if both else (1,): s.cut([(s.F(x * m), y) for x, y in P], code, d, **k)
    def tail(s, poly, code, d=0., r=0., **k):                                     # x from .0 to one side; done for both halves
        for m in (1, -1): s.cut([(s.R(x) * m, y) for x, y in (rounded(poly, r) if r else poly)], code, d, **k)
    def gap(s, z0, y0, z1, y1, at=0, w=.007, code='Trim', d=-.008): l = math.hypot(z1 - z0, y1 - y0); a, b = (y1 - y0) / l * w / 2, -(z1 - z0) / l * w / 2; s.flank([(z0 + a, y0 + b), (z1 + a, y1 + b), (z1 - a, y1 - b), (z0 - a, y0 - b)], code, d, at)
    def flap(s, z0, y0, z1, y1, at=0, w=.007):
        for q in ((z0, y0, z1, y0), (z1, y0, z1, y1), (z1, y1, z0, y1), (z0, y1, z0, y0)): s.gap(*q, at=at, w=w)
    def build(s, inside=None, base='Paint', liner='Cabin'):                            # inside: (floor, ceiling): the wall seen through the windows opposite
        a, b = s.us, s.U[s.nf]; f = min(s.fade, (b - a) / 3); us = sorted({round(k * u, 5) for u in (*s.U, *np.arange(a, a + f, .15), *np.arange(a + f, b - f, .5), *np.arange(b - f, b, .3)) for k in (1, -1)}); vs = sorted({round(v, 4) for v in (*np.arange(s.y0, s.ye - .05, .14), *np.linspace(s.ye, s.top, 7), *(y for t in (s.side, s.front, s.rear) for y, _ in t if s.y0 < y < s.ye - .04))})
        V = [(u, v) for u in us for v in vs]; Fs = []; E = s.end; m = len(vs); lines = [(i * m + j, i * m + m + j) for i in range(len(us) - 1) for j in range(m) if vs[j] >= s.ye - 1e-3] + [(i * m + j, i * m + j + 1) for i, u in enumerate(us) for j in range(m - 1) if abs(u) < a + 1e-3 or abs(u) > b - 1e-3]
        for poly, *_ in [(rect(-E, s.y0, E, s.top),)] + s.reg:
            Q = []; poly = [(min(max(a, -E), E), min(max(b, s.y0), s.top)) for a, b in poly]
            for (a, b), (c, d) in zip(poly, poly[1:] + poly[:1]):
                bent = min(abs(a), abs(c)) < s.us + .05 or max(abs(a), abs(c)) > s.U[s.nf] - .05 or max(b, d) > s.ye; n = max(1, math.ceil(math.hypot(c - a, d - b) / (.07 if bent else .6))); Q += [(a + (c - a) * i / n, b + (d - b) * i / n) for i in range(n)]
            Q = [q for i, q in enumerate(Q) if math.dist(q, Q[i - 1]) > 1e-4]
            if sum(a * d - c * b for (a, b), (c, d) in zip(Q, Q[1:] + Q[:1])) < 0: Q.reverse()
            Fs.append(list(range(len(V), len(V) + len(Q)))); V += Q
        W, _, T, *_ = delaunay_2d_cdt([tuple(map(float, p)) for p in V], lines + [(f[i - 1], j) for f in Fs for i, j in enumerate(f)], [], 0, 1e-5, True); W = A([tuple(w) for w in W]); reg = [(None, base, 0., None, 'Trim')] + s.reg
        by = {}; edge = {}; top = np.full(len(T), -1); mid = W[A([list(t) for t in T])].mean(1)
        for k, f in enumerate(Fs):                                  # the last outline a triangle lies in
            p, q = A([V[i] for i in f]), A([V[i] for i in f[1:] + f[:1]]); x, y = mid[:, :1], mid[:, 1:]; hit = (p[:, 1] > y) != (q[:, 1] > y); dy = q[:, 1] - p[:, 1]; top[(hit & (x < p[:, 0] + (y - p[:, 1]) * (q[:, 0] - p[:, 0]) / np.where(dy == 0, 1, dy))).sum(1) % 2 == 1] = k
        for t, k in zip(T, top.tolist()):
            if k < 0: continue
            by.setdefault(k, []).append(t)
            for i in range(3): edge.setdefault(tuple(sorted((t[i], t[i - 1]))), []).append((k, t))
        B, Nn = s.base(W[:, 0], W[:, 1]), s.normal(W[:, 0], W[:, 1])
        def sheet(tris, d, code, back=False): ids = sorted({i for t in tris for i in t}); m = {i: j for j, i in enumerate(ids)}; s.kit.add(code, B[ids] + Nn[ids] * d, -Nn[ids] if back else Nn[ids], [[m[i] for i in t] for t in tris])
        for k, tris in by.items():
            _, code, d, cover, _ = reg[k]
            if code: sheet(tris, d, code)
            if cover: sheet(tris, .001, cover)
            if inside and code not in ('Glass', None): low = [t for t in tris if inside[0] - .15 < np.mean(W[list(t), 1]) < inside[1] + .1]; low and sheet(low, -.055, liner, True)
        walls = {}
        for (a, b), L in edge.items():
            if len(L) < 2 or L[0][0] == L[1][0]: continue
            (k0, t0), (k1, t1) = sorted(L, key=lambda q: reg[q[0]][2] if reg[q[0]][1] else -9); d0 = reg[k0][2] if reg[k0][1] else -.05; d1 = reg[k1][2] if reg[k1][1] else -.05
            if abs(d0 - d1) < 1e-4: continue
            into = B[list(t0)].mean(0) - (B[a] + B[b]) / 2; walls.setdefault(reg[max(k0, k1)][4], []).append((A([B[a] + Nn[a] * d0, B[b] + Nn[b] * d0, B[b] + Nn[b] * d1, B[a] + Nn[a] * d1]), unit(into - Nn[a] * (into @ Nn[a]))))
        for code, L in walls.items(): s.kit.add(code, np.vstack([p for p, _ in L]), np.repeat([n for _, n in L], 4, 0), [q for i in range(len(L)) for o in [i * 4] for q in ([o, o + 1, o + 2], [o, o + 2, o + 3])])
        # the roof, slightly domed, over the upper edge of the sheet
        a = [u for u in us if abs(u) < E - 1e-6 or u > 0]; ring = s.base(A(a), np.full(len(a), s.top)); P, I = [ring], []; n = len(a); yt = ring[0, 1]; zm, zh = (ring[:, 2].max() + ring[:, 2].min()) / 2, np.ptp(ring[:, 2]) / 2; z = ring[:, 2] - zm
        for k in (.75, .45, .15): q = ring.copy(); q[:, 0] *= k; q[:, 2] = zm + np.sign(z) * np.minimum(np.abs(z), zh - (1 - k) * min(s.hw, zh) * .98); q[:, 1] = yt + s.crown * (1 - k * k); P.append(q)
        P.append(P[-1] * [0, 1, 1]); m = len(P)
        for r in range(m - 1): I += [t for j in range(n) for p, q in [(r * n + j, r * n + (j + 1) % n)] for t in ([p, q, p + n], [q, q + n, p + n])]
        P = np.vstack(P); N = np.stack([P[:, 0] * 2 * s.crown / s.hw ** 2, np.ones(len(P)), np.zeros(len(P))], 1); s.kit.add(s.lid, P, N, I)
    lid = 'Paint'


# ---------------------------------------------------------------- parts every one of them has
def lamp(k, S, u, v, r, code, d=-.02, ring='Chrome'):                          # a round lamp set into the sheet
    p, n, *_ = S.on(u, v, d); k.disc(p, n, r, code, 20); k.lathe([(r, 0, ring), (r * 1.16, .012, ring), (r * 1.2, .004, None), (0, 0, None)], p, n, 20)

# r radius, w width; steer: the front kind, whose hub stands out; else twin tyres and a deep dish. Turned round x, the outer side at +x
def wheel(k, r, w, steer, group, nuts=10):
    X = A([1., 0, 0]); R = r * .585; o = w / 2
    def tyre(c): a, b = c - w / 2, c + w / 2; k.lathe([(R, a, 'Tyre'), (r * .93, a, 'Tyre'), (r * .985, a + .022, 'Tyre'), (r, a + .05, 'Tyre')] + [q for g in (-.26, -.09, .09, .26) for z in [c + g * w] for q in ((r, z - .006, 'Tyre'), (r - .012, z - .005, 'Tyre'), (r - .012, z + .005, 'Tyre'), (r, z + .006, 'Tyre'))] + [(r, b - .05, 'Tyre'), (r * .985, b - .022, 'Tyre'), (r * .95, b - .002, 'Tyre'), (r * .80, b + .004, 'Tyre'), (r * .66, b, 'Tyre'), (R, b - .012, None)], (0, 0, 0), X, 40, group)
    tyre(0)
    if not steer: tyre(-w * 1.12)
    f = o - .035 if steer else -o * .55; k.lathe([(R + .004, o - .012, 'Rim'), (R - .008, o - .002, 'Rim'), (R - .02, o - .02, 'Rim'), (R * .9, f, 'Rim'), (R * .84, f + .004, 'Rim'), (r * .30, f + (.012 if steer else 0), 'Rim'), (r * .29, f + .03, 'Rim'), (r * .2, f + (.055 if steer else .09), 'Rim'), (r * .19, f + (.075 if steer else .17), 'Rim'), (0, f + (.08 if steer else .175), None)], (0, 0, 0), X, 40, group)
    for i in range(nuts): a = i / nuts * 2 * math.pi; q = A([0, math.cos(a), math.sin(a)]); k.lathe([(.017, 0, 'Chrome'), (.016, .026, 'Chrome'), (0, .03, None)], X * (f + .006) + q * r * .36, X, 6, group); a += math.pi / nuts; q = A([0, math.cos(a), math.sin(a)]); k.disc(X * (f + .0065) + q * R * .69, X, r * .062, 'RimDark', 12, group)
    k.disc((-o - (0 if steer else w * 1.12), 0, 0), -X, R, 'Trim', 24, group)

def arch(k, S, z, y, r, at=0, depth=.66, lip=.055, room=None):
    ring = lambda q: [(z + q * math.cos(a), y + q * math.sin(a)) for a in np.linspace(-.6, math.pi + .6, 30)]
    S.flank(ring(r + lip), 'Trim', .006, at); S.flank(ring(r), None, 0, at)
    for m in ((1, -1) if at == 0 else (at,)):
        x1, x0 = S.hw - .02, S.hw - depth; t = np.linspace(-.35, math.pi + .35, 25); P = [[x * m, max(y + (r + .02) * math.sin(a), S.y0 - .02), z + (r + .02) * math.cos(a)] for x in (x0, x1) for a in t]; N = [[0, -math.sin(a), -math.cos(a)] for _ in (0, 1) for a in t]; n = len(t); k.add('Trim', P, N, [q for j in range(n - 1) for q in ([j, j + 1, j + n], [j + 1, j + n + 1, j + n])]); k.disc((x0 * m, y, z), (m, 0, 0), r + .02, 'Trim', 24)
        if room: q = r + .045; P = [[x * m, max(y + q * math.sin(a), room), z + q * math.cos(a)] for x in (x0 - .02, x1 - .06) for a in t]; k.add('Cabin', P, [[0, math.sin(a), math.cos(a)] for _ in (0, 1) for a in t], [q for j in range(n - 1) for q in ([j, j + 1, j + n], [j + 1, j + n + 1, j + n])]); k.add('Cabin', P[:n] + [[(x0 - .02) * m, room, z]], [[-m, 0, 0]] * (n + 1), [q for j in range(n - 1) for q in [j, j + 1, n]])

def seat(k, x, y, z, w=.43, code='Seat', back=0., rider=True):                  # y the floor; facing forward, or turned by `back`
    R = rot('y', back); at = lambda a, b, c: A([x, y, z]) + R @ A([a, b, c]); T = R @ rot('x', -.14); k.box(at(0, .43, .02), (w, .075, .42), code, .03, R); k.box(at(0, .78, -.215), (w, .62, .06), code, .028, T); k.box(at(0, .78, -.252), (w * .94, .6, .02), 'Inside', .008, T); k.box(at(0, .2, 0), (.06, .4, .26), 'Inside', .01, R)
    if code == 'Seat': k.tube([at(-w * .4, 1.02, -.27), at(-w * .4, 1.16, -.30), at(w * .4, 1.16, -.30), at(w * .4, 1.02, -.27)], .012, 'Pole', 6)
    if rider: k.riders.append([*at(0, .5, -.02), back])

def pole(k, x, z, y0, y1): k.tube([(x, y0, z), (x, y1, z)], .017, 'Pole', 7, caps=False)

def mirror(k, x, y, z, root, size=(.22, .40), drop=0):                      # housing with the glass to the rear, on a bent arm from `root`
    s = math.copysign(1, x); c = A([x, y, z]); k.box(c, (size[0], size[1], .10), 'Gloss', .035, seg=2); k.box(c - [0, 0, .048], (size[0] - .045, size[1] - .05, .012), 'Mirror', .004); r = A(root, float); k.tube([r, r + (c - r) * [.55, .1, .85] + [0, drop, 0], c + [0, size[1] / 2 + .05, .02], c + [0, size[1] / 2 - .04, .01]], .017, 'Trim', 8)

def wiper(k, S, x0, x1, y0=1.12, tilt=.1, l=.62):
    a, b = S.at(S.F(x0), y0, .012)[0], S.at(S.F(x1), y0 + tilt, .03)[0]; k.tube([a, (a + b) / 2 + S.on(S.F((x0 + x1) / 2), y0 + tilt / 2, 0)[1] * .02, b], .010, 'Trim', 6); pts = [S.at(S.F(x1 + (i / 6 - .5) * l * 2 * .9), y0 + tilt + .015 * i, .016)[0] for i in range(7)]; k.tube(pts, .008, 'Trim', 5); k.lathe([(.03, 0, 'Trim'), (.024, .035, 'Trim'), (0, .04, None)], a, S.on(S.F(x0), y0)[1], 10)

# ---------------------------------------------------------------- city buses, one or two decks
def bus(id):
    k = Kit(); E, D = id == 'ebus', id == 'deck'; L, hw = (12.0, 1.25) if D else (12.2, 1.25) if E else (12.3, 1.25); h = L / 2; r = .48; fa = h - 2.72; ax = [fa, -2.35, -3.68] if D else [fa, fa - (6.0 if E else 6.1)]; y0 = .29
    if E: S = Skin(k, hw, h, -h, y0, 2.98, .30, .26, cf=.44, cr=.36, bf=.20, br=.08, side=((.29, .025), (.6, 0), (1.2, 0), (2.98, .05)), front=((.29, .07), (.55, 0), (.95, .01), (1.5, .07), (2.2, .20), (2.8, .38), (3.2, .60)), rear=((.29, .06), (.6, 0), (2, .03), (3.2, .22)), fade=1.5)
    elif D: S = Skin(k, hw, h, -h, y0, 3.98, .24, .22, cf=.32, cr=.29, bf=.14, br=.05, side=((.29, .02), (.6, 0), (2.2, 0), (3.98, .04)), front=((.29, .05), (.55, 0), (1.0, 0), (2.1, .05), (2.6, .08), (3.6, .22), (4.2, .42)), rear=((.29, .05), (.6, 0), (3, .02), (4.2, .14)))
    else: S = Skin(k, hw, h, -h, y0, 2.84, .30, .24, cf=.36, cr=.36, bf=.11, br=.04, side=((.29, .02), (.6, 0), (1.1, 0), (2.84, .045)), front=((.29, .06), (.52, 0), (1.0, 0), (1.6, .035), (2.5, .13), (3.1, .26)), rear=((.29, .05), (.6, 0), (2.2, .02), (3.1, .12)))
    S.lid = 'Paint' if D else 'Roof'; end = S.end; top = S.top; y1 = 2.62 if E else 2.02 if D else 2.60; yw = 1.0; roof = S.ye + S.ry
    # livery: two sweeps towards the tail
    def sweep(a, b, code, p=1.7): S.cut([(S.S(a + (b - a) * (1 - (1 - t) ** p) if E else a + (b - a) * t ** p), y0 + (top - y0) * t) for t in np.linspace(0, 1, 15)] + [(end, top), (end, y0)], code, 0, 0)
    if E: sweep(1.6, -3.6, 'Sky', 1.5); sweep(-1.0, -4.9, 'Navy', 1.5)
    elif not D: sweep(1.2, -4.0, 'Sky'); sweep(-.7, -5.3, 'Navy')
    S.cut(rect(-end, y0, end, y0 + .10), 'Trim', -.006)
    # black glazing right round, and the windows in it
    zb = -h + .55; a = S.S(zb); S.cut(rounded([(-a, yw + .04), (0, yw), (a, yw + .04), (a, y1 + .07), (-a, y1 + .07)], .1), 'Gloss')
    if D: S.cut(rounded(rect(-S.S(-h + .35), 2.50, S.S(-h + .35), 3.72), .1), 'Gloss')
    S.nose(rect(-1.08, y1 - .1, 1.08, 2.56 if D else (2.93 if E else 2.90)), 'Gloss', r=.06)
    dl = [(h - .62, h - 1.86), (.72, -.62) if not D else (.86, -.44)]      # doors on the kerb side: from, to
    posts = [h - .98, h - 2.02, 2.05, .72, -.62, -1.95, -3.25, -4.45, -h + .62]; panes = lambda m, lo, hi, P, skip=(): [S.flank(rect(a - .035, lo, b + .035, hi), 'Glass', -.004, m, r=.05) for a, b in zip(P, P[1:]) if not any(a <= q[0] + .1 and b >= q[1] - .1 for q in skip)]
    pl = [dl[0][1] - .05, 2.55, dl[1][0] + .04, dl[1][1] - .04, -1.95, -3.25, -4.45, -h + .62] if not D else [dl[0][1] - .05, 2.5, dl[1][0] + .04, dl[1][1] - .04, -1.9, -3.2, -4.4]
    panes(1, yw + .08, y1, pl, [(dl[1][0], dl[1][1])]); pr = [h - .78, h - 1.75, 3.0, 1.65, .3, -1.05, -2.4, -3.7, -h + .62] if not D else [h - .78, h - 1.75, 1.65, .3, -1.05, -2.4, -4.4]; panes(-1, yw + .08, y1, pr, [(h - 1.75, 1.65)] if D else ())
    for m, P in ((1, pl), (-1, pr)):
        for a, b in zip(P[1 if m > 0 else 2:], P[2 if m > 0 else 3:]):
            if a - b > .9 and not D and not (m > 0 and a <= dl[1][0] + .1 and b >= dl[1][1] - .1): S.gap(a - .06, y1 - .36, b + .06, y1 - .36, m, .018, 'Trim', .002); S.gap((a + b) / 2, y1 - .36, (a + b) / 2, y1 - .02, m, .018, 'Trim', .002)      # opening top lights
    if D:
        pu = list(np.linspace(h - .72, -h + .5, 9)); panes(0, 2.60, 3.62, pu)
    # doors: two leaves each, glazed nearly to the floor
    for q, (a, b) in enumerate(dl):
        S.flank(rect(a, y0 + .05, b, y1 + .02), 'Trim', -.03, 1, r=.04); m = (a + b) / 2
        for c, d in ((a - .035, m + .012), (m - .012, b + .035)): S.flank(rect(c, y0 + .09, d, y1 - .02), 'Gloss', -.022, 1, r=.03); S.flank(rect(c - .055, y0 + .2, d + .055, y1 - .1), 'Glass', -.028, 1, r=.05); z = (c + d) / 2; k.tube([(hw - .09, .95, z + .14), (hw - .09, 1.0, z + .14), (hw - .09, 1.55, z - .10), (hw - .09, 1.6, z - .10)], .013, 'Pole', 6)
    # windscreen
    if D: S.nose(rect(-1.06, 1.02, 1.06, 1.98), 'Glass', -.006, r=.09); S.cut(rounded(rect(S.F(-1.0), 2.60, S.F(1.0), 3.64), .1), 'Glass', -.006); S.nose(rect(-.012, 2.6, .012, 3.64), 'Gloss')
    elif E: S.cut(rounded([(-S.S(h - .62), 1.32), (S.F(-.95), 1.0), (S.F(.95), 1.0), (S.S(h - .62), 1.32), (S.S(h - .62), 2.40), (S.F(.95), 2.52), (S.F(-.95), 2.52), (-S.S(h - .62), 2.40)], .1), 'Glass', -.006)
    else: S.nose(rect(-1.10, 1.06, 1.10, 2.50), 'Glass', -.006, r=.09); S.nose(rect(-.012, 1.06, .012, 2.5), 'Gloss')
    # lamps, grille, bumper
    if E: pocket = [(.50, .70), (.60, .80), (1.13, .93), (1.19, .84), (1.12, .70)]; S.nose(pocket, 'Gloss', -.045, True, r=.04, cover='Lens'); S.nose(rect(-.42, .62, .42, .86), 'Gloss', -.012, r=.04); L3 = [(.72, .757, .048), (.87, .775, .048), (1.01, .80, .042)]
    else: S.nose(rect(.58, .56, 1.16, .86), 'Gloss', -.045, True, r=.07, cover='Lens'); S.nose(rect(-.50, .60, .50, .90), 'Gloss', -.012, r=.05); L3 = [(.71, .71, .075), (.89, .71, .068), (1.04, .71, .05)]
    for m in (1, -1):
        for i, (x, y, q) in enumerate(L3): lamp(k, S, S.F(x * m), y, q, 'Amber' if i == 2 else 'Head', -.032)
        lamp(k, S, S.F(.95 * m), .43, .038, 'White', -.004); lamp(k, S, S.F(.75 * m), roof - .10 if not D else 4.05, .022, 'Amber', .006, 'Trim')
    for i in range(4): p, n, a, b = S.on(0, .65 + i * .062 if not E else .66 + i * .05, .004); k.box(p, (.88 if not E else .72, .02, .02), 'Trim', .006)
    S.nose(rect(-1.2, .535, 1.2, .545), 'Trim', -.008); S.nose(rect(-.36, .36, .36, .50), 'Trim', -.012, r=.03)
    wiper(k, S, -.18, -.62, yw + .10); wiper(k, S, .86, .42, yw + .10)
    # side: panel gaps, flaps, markers
    for m, Z in ((1, (dl[0][1] - .1, 2.5, 1.55, -.72, -1.75, -3.75 if not D else -4.5, -4.8)), (-1, (h - .8, 4.05, 2.5, 1.4, .3, -.8, -1.75, -3.75 if not D else -4.5, -4.8))):
        for z in Z:
            if all(abs(z - a) > .64 for a in ax): S.gap(z, y0 + .1, z, yw + .02, m)
        for a, b in zip(Z, Z[1:]):
            if a - b > .8 and all(min(abs(a - q), abs(b - q)) > .5 and not b < q < a for q in ax): S.gap(a, .72, b, .72, m)
    S.flap(-4.7, .66, -4.15, 1.0 if D else .96, 0); S.flap(1.35, .5, 1.0, .8, -1)
    for i in range(7): S.gap(-h + .95, .60 + i * .05, -h + .42, .60 + i * .05, 0, .022, 'Trim', -.012)
    for m in (1, -1):
        for z in (2.3, .1 if m < 0 else 1.3, -1.6, -5.0): p, *_ = S.on(S.S(z) * m, .62, .006); k.box(p, (.02, .035, .10), 'Amber', .006)
        p, *_ = S.on(S.S(h - .5) * m, .98 if not D else .95, .012); k.box(p, (.03, .05, .12), 'Amber', .012)
    for z in ax: arch(k, S, z, r, .575, room=.36)
    # tail
    if D: S.tail([(0, 2.62), (.98, 2.62), (.98, 3.56), (0, 3.56)], 'Glass', -.006); S.tail([(0, 2.55), (1.05, 2.55), (1.05, 2.60), (0, 2.60)], 'Gloss')
    else: S.tail([(0, 1.70), (1.0, 1.70), (1.0, 2.62), (0, 2.62)], 'Gloss'); S.tail([(0, 1.78), (.92, 1.78), (.92, 2.40), (0, 2.40)], 'Glass', -.006)
    S.tail([(0, .66), (.80, .66), (.80, 1.44), (0, 1.44)], 'Trim', -.03); S.tail([(0, .47), (1.2, .47), (1.2, .478), (0, .478)], 'Trim', -.008); zt = lambda y, d=0: S.at(end - .001, y, d)[0][2]
    for i in range(9): y = .71 + i * .085; k.box((0, y, zt(y, -.012)), (1.56, .035, .035), 'Trim', .006, rot('x', -.5))
    for m in (1, -1):
        for y, c, q in ((.62, 'White', .042), (.76, 'Amber', .062), (.93, 'Tail', .068), (1.10, 'Tail', .068)): lamp(k, S, S.R(1.0) * m, y, q, c, .008, 'Trim')
        p, n, *_ = S.on(S.R(.72) * m, .40, .004); k.box(p, (.16, .04, .02), 'Tail', .006); p, n, *_ = S.on(S.R(.95) * m, roof - .16, .006); k.box(p, (.10, .03, .03), 'Tail', .008)
    k.box((0, 2.52 if D else 2.70, zt(2.52 if D else 2.70, .01)), (.42, .03, .02), 'Tail', .006)
    # mirrors
    mirror(k, 1.44, 2.02 if not D else 1.62, h + .10, S.at(S.F(1.12), 2.74 if not D else 2.24, 0)[0], drop=.05); mirror(k, -1.44, 1.98 if not D else 1.62, h + .02, S.at(S.F(-1.12), 2.74 if not D else 2.24, 0)[0], drop=.05)
    # roof
    if E:
        k.box((0, roof + .06, -.6), (1.92, .26, 7.6), 'Roof', .11, seg=3)
        for z in (2.0, .3, -1.4, -3.1): k.box((0, roof + .195, z), (1.5, .02, 1.45), 'Trim', .008); [k.box((0, roof + .21, z + d), (1.4, .015, .03), 'Disc', .004) for d in (-.5, -.25, 0, .25, .5)]
        k.box((0, roof + .05, -4.9), (1.5, .2, .8), 'Roof', .07, seg=2)
    elif D: [k.box((x, roof + .035, z), (.75, .05, .75), 'Paint', .02) for x, z in ((0, 1.8), (0, -2.6))]
    else:
        for z, l in ((2.4, 2.3), (-3.6, 1.9)):
            k.box((0, roof + .12, z), (1.75, .24, l), 'Roof', .08, seg=2)
            for x in (-.45, .45): k.lathe([(.29, 0, 'Trim'), (.29, .014, 'Trim'), (.25, .016, 'Inside'), (.25, .004, 'Inside'), (0, .004, None)], (x, roof + .237, z), UP, 22); [k.box((x, roof + .252, z), (.5, .008, .012), 'Trim', .002, rot('y', a)) for a in (0, .785, 1.57, 2.36)]
            k.box((0, roof + .11, z + l / 2 + .02), (1.3, .13, .03), 'Trim', .008)
        for z in (.2, -1.6): k.box((0, roof + .05, z), (.72, .05, .72), 'Roof', .02)
    k.tube([(.3, roof + .04, 4.1), (.3, roof + .24, 4.0)], .008, 'Trim', 6)
    # inside: floor, higher at the back, ceiling with two light lines, seats, rails, the driver's place
    fl, fb, zc = .35, .74, -1.35 if not D else -1.5; ce = 2.12 if D else 2.70; k.box((0, fl - .02, (h - .8 + zc) / 2), (hw * 2 - .13, .04, h - .8 - zc), 'Floor', .005); k.box((0, fl - .02, h - .65), (1.70, .04, .7), 'Floor', .005); k.box((0, (fb + .34) / 2, (zc - h + .5) / 2), (hw * 2 - .13, fb - .34, h + zc - .5), 'Floor', .02); k.box((0, .315, -.35), (hw * 2 - .16, .03, L - 1.7), 'Trim', .01); k.box((0, .315, h - .75), (1.6, .03, .7), 'Trim', .01)
    def deck(fy, cy, z0, z1, rows):
        k.box((0, cy + .02, (z0 + z1) / 2), (hw * 2 - .3, .03, z0 - z1), 'Cabin', .01)
        for x in (.62, -.62): k.box((x, cy - .008, (z0 + z1) / 2), (.10, .03, z0 - z1 - .5), 'Strip', .008); k.tube([(x * .72, cy - .16, z0 - .5), (x * .72, cy - .16, z1 + .4)], .016, 'Pole', 6)
        for m, Z in ((1, rows[0]), (-1, rows[1])):
            for i, z in enumerate(Z): f = fy(z); [seat(k, x * m, f, z) for x in (.945, .49)]; i % 2 == 0 and pole(k, .255 * m, z - .2, f, cy)
    step = lambda z: fb if z < zc else fl
    deck(step, ce, h - .95, -h + .5, ([2.55, 1.75, 1.0 if not D else 1.2][:2] + ([-1.2] if not D else []) + [-1.95, -2.7, -3.45, -4.2], [1.9 if not D else 1.2, 1.15 if not D else .45, .4 if not D else -.3, -.35 if not D else -1.05, -1.1 if not D else -1.95, -1.95 if not D else -2.7, -2.7 if not D else -3.45, -3.45 if not D else -4.2, *([-4.2] if not D else [])]))
    if D: k.box((0, 2.19, 0), (hw * 2 - .16, .07, L - 1.0), 'Floor', .01); deck(lambda z: 2.23, 3.93, h - .8, -h + .5, (list(np.arange(4.75, -5.2, -.8)), [4.75] + list(np.arange(1.9, -5.2, -.8))))
    [seat(k, x, fb, -h + (1.05 if not D else 1.15)) for x in (-.9, -.45, 0, .45, .9)]; k.box((0, (fb + 1.35) / 2, -h + .57), (hw * 2 - .3, 1.35 - fb, .72), 'Cabin', .04)
    [pole(k, .62, z, fl, ce) for z in (dl[0][1], dl[1][0] + .12, dl[1][1] - .12)]
    dz = h - 1.42; k.box((0, .74, h - .58), (1.84, .72, .40), 'Inside', .12, seg=2); k.box((-.62, 1.10, h - .70), (.80, .16, .42), 'Inside', .07, rot('x', .25), seg=2); k.box((-.62, .56, dz), (.95, .42, 1.0), 'Floor', .02); seat(k, -.62, .60, dz - .12, .48, 'Inside', rider=False); k.riders.insert(0, [-.62, 1.08, dz - .06, 0]); k.tube([A([-.62, 1.28, dz + .42]) + rot('x', .95) @ A([.225 * math.cos(a), .225 * math.sin(a), 0]) for a in np.linspace(0, 2 * math.pi, 17)], .014, 'Inside', 6, caps=False); k.tube([(-.62, 1.0, dz + .52), (-.62, 1.28, dz + .42)], .03, 'Inside', 6); k.box((-.62, 1.0, dz - .62), (1.0, 1.35, .03), 'Inside', .01); k.box((-.13, .92, dz - .1), (.03, .75, .95), 'Cabin', .01); k.box((.02, 1.12, dz + .35), (.14, .24, .10), 'Pole', .02)
    S.build((fl, ce if not D else 3.9)); wheel(k, r, .285, True, 'wheel'); wheel(k, r, .275, False, 'wheel2')
    # destination signs: middle, width, height, lean, which way they face
    S.sign(0, 2.29 if D else 2.72, 1.75 if D else 1.72, .26, 0); S.sign(S.R(.36), 2.36 if D else 2.51, .62, .16, 1); S.sign(S.S((pl[0] + pl[1]) / 2 - .1), y1 - .14, .95, .19, 2)
    return k


# ---------------------------------------------------------------- a cab-over delivery truck with a box body
def truck(id):
    k = Kit(); h, r, hw = 3.7, .40, .99; fa, ra = h - 1.15, h - 5.35; X = A([1., 0, 0]); Z = A([0, 0, 1.])
    S = Skin(k, hw, h, h - 1.74, .44, 2.06, .17, .19, cf=.28, cr=.18, bf=.07, br=0, side=((.44, .02), (.9, 0), (1.34, .005), (2.06, .10)), front=((.44, .04), (.62, 0), (1.2, .02), (1.34, .06), (2.2, .42), (2.4, .52)), fade=1.1, crown=.02)
    S.cut(rect(-S.S(h - .62), .44, S.S(h - .62), .665), 'Trim', .018); S.nose(rect(-.30, .47, .30, .60), 'Gloss', .008, r=.02)
    S.nose(rect(-.94, 1.32, .94, 2.10), 'Gloss', r=.07); S.nose(rect(-.89, 1.38, .89, 2.05), 'Glass', -.006, r=.07)
    S.flank([(h - .40, 1.36), (h - 1.56, 1.36), (h - 1.56, 2.04), (h - .54, 2.04)], 'Gloss', r=.06); S.flank([(h - .46, 1.41), (h - 1.51, 1.41), (h - 1.51, 1.99), (h - .59, 1.99)], 'Glass', -.006, r=.05); S.gap(h - .74, 1.42, h - .74, 1.98, 0, .02, 'Gloss', 0)
    for a in ((h - .34, .98, h - .34, 1.34), (h - .34, 1.34, h - .48, 2.07), (h - .48, 2.07, h - 1.61, 2.07), (h - 1.61, 2.07, h - 1.61, .98), (h - 1.61, .98, h - .34, .98)): S.gap(*a)
    S.flank(rect(h - 1.50, 1.16, h - 1.32, 1.23), 'Trim', -.012, 0, r=.02)
    S.nose(rect(-.46, .97, .46, 1.11), 'Trim', -.02, r=.03); S.nose(rect(-.90, 1.20, .90, 1.208), 'Trim', -.008); [k.box(S.at(0, y, -.005)[0], (.88, .022, .02), 'Chrome', .006) for y in (1.01, 1.065)]
    S.nose([(.50, .71), (.915, .71), (.925, .95), (.56, .94)], 'Gloss', -.045, True, r=.03, cover='Lens'); S.cut([(S.F(.935), .72), (S.S(h - .30), .74), (S.S(h - .30), .92), (S.F(.945), .94)], 'Amber', .002, 0)
    for m in (1, -1):
        lamp(k, S, S.F(.665 * m), .83, .080, 'Head', -.03); lamp(k, S, S.F(.835 * m), .835, .058, 'Head', -.03); lamp(k, S, S.F(.70 * m), .555, .045, 'White', .012, 'Trim'); p, *_ = S.on(S.S(h - 1.41) * m, 1.195, .012); k.box(p, (.03, .03, .16), 'Trim', .012); lamp(k, S, S.F(.55 * m), 2.19, .02, 'Amber', .006, 'Trim')
        root = S.at(S.S(h - .47) * m, 1.44, 0)[0]; mirror(k, 1.24 * m, 1.72, h - .30, root, (.18, .36)); k.box((1.22 * m, 1.42, h - .32), (.17, .15, .08), 'Gloss', .03, seg=2)
    arch(k, S, fa, r, .50, depth=.55); wiper(k, S, -.10, -.50, 1.37, .05, .48); wiper(k, S, .66, .26, 1.37, .05, .48)
    k.box((0, 2.40, h - 1.18), (1.55, .24, .62), 'Paint', .10, rot('x', -.42), seg=3); S.lid = 'Paint'
    # the box: panels with ribs, aluminium rails and corner posts, a roller door
    z1, z0 = h - 1.93, -h + .04; c, l = (z1 + z0) / 2, z1 - z0; k.box((0, 2.05, c), (2.16, 2.10, l), 'Roof', .02)
    for m in (1, -1):
        for y in (1.02, 3.09): k.box((1.075 * m, y, c), (.06, .10, l + .02), 'Disc', .014)
        for z in (z0 + .03, z1 - .03): k.box((1.075 * m, 2.05, z), (.06, 2.12, .08), 'Disc', .014)
        for z in np.linspace(z0 + .62, z1 - .62, 8): k.box((1.082 * m, 2.05, z), (.012, 2.0, .035), 'Roof', .005)
        for z in (z0 + .5, c, z1 - .5): k.box((1.108 * m, 1.02, z), (.012, .03, .10), 'Amber', .004)
        for y in (.56, .76): k.box((1.0 * m, y, (fa + ra) / 2 - .06), (.03, .09, 2.62), 'Disc', .01)
        for z in (fa - 1.0, ra + .85): k.box((.97 * m, .74, z), (.03, .46, .05), 'Trim', .008)
        k.box((.78 * m, .50, ra - .62), (.50, .50, .014), 'Trim', .004); k.tube([(.80 * m, .955, ra + .55), (.80 * m, .955, ra - .60)], .02, 'Trim', 6)
        a = np.linspace(.25, 2.9, 12); k.add('Trim', [[x * m, .4 + .52 * math.sin(t), ra + .52 * math.cos(t)] for x in (.54, 1.05) for t in a], [[0, math.sin(t), math.cos(t)] for _ in (0, 1) for t in a], [q for j in range(11) for q in ([j, j + 1, j + 12], [j + 1, j + 13, j + 12])])
        for x, q in ((.93, 'Tail'), (.80, 'Amber'), (.67, 'White')): k.box((x * m, .74, -h + .02), (.115, .115, .05), q, .012)
        k.box((.80 * m, .74, -h + .05), (.42, .15, .05), 'Trim', .01); k.box((.62 * m, .60, -h + .025), (.18, .06, .012), 'Tail', .004); k.box((1.0 * m, 3.03, -h + .02), (.09, .04, .02), 'Tail', .008); k.box((1.0 * m, 3.05, z1 + .012), (.09, .04, .02), 'Amber', .008)
        k.box((.38 * m, .80, -.75), (.07, .20, 2 * h - 1.35), 'Trim', .01)
    for i in range(15): k.box((0, 1.13 + i * .127, -h + .03), (1.94, .118, .03), 'Roof', .008)
    for q in ((0, 1.03, 2.08, .10), (0, 3.06, 2.08, .10), (1.02, 2.05, .10, 2.1), (-1.02, 2.05, .10, 2.1)): k.box((q[0], q[1], -h + .025), (q[2], q[3], .05), 'Disc', .01)
    k.box((0, 1.10, -h + .002), (.34, .03, .02), 'Chrome', .008); k.box((0, .50, -h + .06), (2.04, .10, .07), 'Disc', .012); k.box((0, .74, -h + .05), (.46, .16, .03), 'Trim', .008)
    for z in np.arange(z0 + .3, z1, .55): k.box((0, .95, z), (2.02, .08, .05), 'Trim', .008)
    k.lathe([(0, -.42, 'Disc'), (.23, -.42, 'Disc'), (.25, -.39, 'Disc'), (.25, .39, 'Disc'), (.23, .42, 'Disc'), (0, .42, None)], (.70, .62, fa - 1.35), Z, 24); k.box((-.68, .64, fa - 1.25), (.42, .36, .62), 'Trim', .02)
    k.tube([(-.62, r, ra), (.62, r, ra)], .07, 'Trim', 10); k.lathe([(0, -.2, 'Trim'), (.15, -.12, 'Trim'), (.19, 0, 'Trim'), (.15, .12, 'Trim'), (0, .2, None)], (0, r, ra), X, 16); k.tube([(0, .5, ra + .15), (0, .66, fa - .9)], .045, 'Trim', 8); k.tube([(-.75, r - .05, fa), (.75, r - .05, fa)], .05, 'Trim', 8); k.box((0, .74, fa - .15), (.62, .46, 1.0), 'Trim', .05)
    # the cab
    k.box((0, .97, h - .92), (1.84, .05, 1.46), 'Inside', .01); k.box((0, 1.17, h - .42), (1.66, .24, .36), 'Inside', .07, seg=2); k.box((-.5, 1.31, h - .46), (.46, .10, .26), 'Inside', .04)
    for x in (-.5, .08, .55): seat(k, x, .74, h - 1.18, .46 if x < 0 else .42, 'Inside', rider=False)
    k.riders.append([-.5, 1.24, h - 1.14, 0]); k.tube([A([-.5, 1.46, h - .72]) + rot('x', .75) @ A([.21 * math.cos(a), .21 * math.sin(a), 0]) for a in np.linspace(0, 2 * math.pi, 17)], .013, 'Inside', 6, caps=False); k.tube([(-.5, 1.3, h - .56), (-.5, 1.46, h - .72)], .025, 'Inside', 6)
    S.build((1.0, 2.1), liner='Inside'); wheel(k, r, .225, True, 'wheel', 6); wheel(k, r, .215, False, 'wheel2', 6); return k


# ---------------------------------------------------------------- the light-rail tram: a section with a cab, and one without
def tram(id):
    k = Kit(); C = id == 'tram'; hw, e, y0, X = 1.325, 6.28, .20, A([1., 0, 0]); side = ((.2, .07), (.5, .015), (.9, 0), (2.92, .05)); ye, fl, ce = 2.92, .36, 2.42
    if C: S = Skin(k, hw, 6.6, -e, y0, ye, .34, .26, cf=.60, cr=.10, bf=.44, br=0., side=side, front=((.2, .46), (.42, .16), (.72, 0), (1.0, .03), (1.5, .32), (2.2, .88), (2.9, 1.50), (3.4, 2.0)), fade=3.4, crown=.05)
    else: S = Skin(k, hw, e, -e, y0, ye, .34, .26, cf=.10, cr=.10, bf=0., br=0., side=side, crown=.05)
    S.lid = 'Roof'; roof = ye + .26; s = S.S; doors = [(2.0, .62), (-3.15, -4.53)] if C else [(4.0, 2.62), (-2.62, -4.0)]; bz = 3.35 if C else 0.
    if C: S.cut([(-s(4.3), y0), (s(4.3), y0), (s(4.0), 1.0), (s(2.9), 2.2), (s(1.2), S.top), (-s(1.2), S.top), (-s(2.9), 2.2), (-s(4.0), 1.0)], 'Red'); S.cut([(q, y) for q, y in ((-s(3.2), y0), (s(3.2), y0), (s(3.2), y0 + .16), (-s(3.2), y0 + .16))], 'Trim', -.004)
    S.flank(rect(-e, y0, 3.2 if C else e, y0 + .10), 'Trim', -.004); top = 2.62
    a = s(2.6) if C else S.end
    for m in (1, -1): S.cut([(s(3.9 if C else e) * m, .98), (s(-e) * m, .98), (s(-e) * m, top), (s(2.9 if C else e) * m, top)], 'Gloss')
    if C:
        S.cut(rounded([(S.F(-1.16), 1.02), (S.F(1.16), 1.02), (s(5.0), 1.30), (s(3.95), 1.62), (s(3.15), 2.42), (s(3.5), 2.74), (-s(3.5), 2.74), (-s(3.15), 2.42), (-s(3.95), 1.62), (-s(5.0), 1.30)], .12), 'Gloss'); S.nose([(-.98, 1.12), (.98, 1.12), (1.06, 1.5), (1.02, 2.40), (-1.02, 2.40), (-1.06, 1.5)], 'Glass', -.006, r=.12)
        S.flank([(5.45, 1.42), (4.12, 1.66), (3.55, 2.38), (5.2, 2.42)], 'Glass', -.006, 0, r=.10)
    P = [3.55 if C else e - .1, *(q for d in doors for q in (d[0] + .08, d[1] - .08)), -e + .12]
    for a, b in zip(P[::2], P[1::2]):
        n = max(1, round((a - b) / 1.75))
        if a - b > .5: [S.flank(([(a, 1.07), (b, 1.07), (b, 2.52), (a - .7, 2.52)] if C and a == P[0] else rect(a - (a - b) * i / n - .03, 1.07, a - (a - b) * (i + 1) / n + .03, 2.52)), 'Glass', -.004, 0, r=.07) for i in range(n)]
    for a, b in doors:
        S.flank(rect(a, .30, b, 2.60), 'Trim', -.03, 0, r=.05); m = (a + b) / 2
        for c, d in ((a - .03, m + .008), (m - .008, b + .03)): S.flank(rect(c, .33, d, 2.56), 'Gloss', -.02, 0, r=.04); S.flank(rect(c - .07, .62, d + .07, 2.44), 'Glass', -.026, 0, r=.07)
        for g in (1, -1): p, *_ = S.on(s(m) * g, 2.68, .008); k.box(p, (.02, .035, .5), 'Amber', .008); p, *_ = S.on(s(a + .16) * g, 1.28, .01); k.box(p, (.025, .10, .06), 'Pole', .01)
    # skirts, bogies, the way through to the next section
    cuts = [z for z in (bz + 1.35, bz - 1.35, *(q for d in doors for q in d), -e + .5, *(() if C else (e - .5,))) if z < (3.6 if C else 9)]
    for z in cuts: S.gap(z, y0 + .1, z, .95 if all(abs(z - q) > .02 for d in doors for q in d) else .3, 0, .012)
    zs = [3.2 if C else e, *sorted((z for d in doors for z in d), reverse=True), -e]
    for a, b in zip(zs[::2], zs[1::2]): S.gap(a, .60, b, .60, 0, .012)
    if C: S.nose(rect(-1.25, .57, 1.25, .58), 'Trim', -.008); S.nose(rect(-.30, .24, .30, .42), 'Trim', -.01, r=.05)
    for z in (bz + .85, bz - .85):
        for m in (1, -1): k.lathe([(0, -.06, 'Trim'), (.33, -.06, 'Disc'), (.33, -.03, 'Disc'), (.30, -.028, 'Disc'), (.295, .06, 'Disc'), (.25, .065, 'Trim'), (.12, .04, 'Trim'), (.10, .09, 'Trim'), (0, .10, None)], (.76 * m, .30, z), X * m, 32)
        k.tube([(-.7, .30, z), (.7, .30, z)], .06, 'Trim', 8)
    for m in (1, -1): k.box((.98 * m, .33, bz), (.12, .18, 2.4), 'Trim', .03); k.box((.76 * m, .10, bz), (.08, .07, .9), 'Disc', .01); k.box((.99 * m, .30, bz + .85), (.10, .24, .24), 'Trim', .04); k.box((.99 * m, .30, bz - .85), (.10, .24, .24), 'Trim', .04)
    ends = (-1,) if C else (1, -1); S.tail([(0, fl), (.64, fl), (.64, 2.34), (0, 2.34)], None)
    if not C: S.nose(rect(-.64, fl, .64, 2.34), None)
    for g in ends:
        for i in range(8):
            z = g * (e + .02 + .048 * i); w = 1.19 + .035 * (i % 2)
            for m in (1, -1): k.box((w * m, 1.62, z), (.07, 2.46, .05), 'Trim', .015)
            k.box((0, 2.86 + .03 * (i % 2), z), (2.42, .07, .05), 'Trim', .015); k.box((0, .34, z), (2.36, .06, .05), 'Trim', .01)
        for m in (1, -1): k.box((.92 * m, 1.4, g * (e + .17)), (.50, 2.2, .30), 'Inside', .02)
        k.box((0, fl - .03, g * (e + .15)), (1.4, .05, .36), 'Floor', .005); k.box((0, 2.5, g * (e + .15)), (1.5, .3, .32), 'Inside', .01)
    # lamps on the nose
    if C:
        S.nose([(.50, .70), (1.02, .76), (1.08, .93), (.56, .87)], 'Gloss', -.04, True, r=.04, cover='Lens'); S.nose([(.46, .925), (1.10, .985), (1.10, 1.005), (.46, .95)], 'Head', .002, True)
        for m in (1, -1): [lamp(k, S, S.F(x * m), y, .052, 'Head', -.026) for x, y in ((.62, .79), (.76, .81))]; lamp(k, S, S.F(.90 * m), .835, .046, 'Marker', -.026); lamp(k, S, S.F(1.0 * m), .86, .03, 'Amber', -.026); p, *_ = S.on(s(4.35) * m, 2.5, .05); k.box(p, (.16, .10, .20), 'Gloss', .04, seg=2)
        a, b = S.at(0, 1.12, .015)[0], S.at(S.F(-.30), 1.95, .03)[0]; k.tube([a, (a + b) / 2 + [0, .02, .04], b], .014, 'Trim', 6); k.tube([S.at(S.F(-.30 + .02 * i), 1.45 + .16 * i, .016)[0] for i in range(6)], .010, 'Trim', 5)
    # on the roof: air conditioning, converters, resistors, and a pantograph lying down
    def pod(z, l, w=1.86, hh=.30, fans=0, grille=False):
        k.box((0, roof + hh / 2 + .02, z), (w, hh, l), 'Roof', .07, seg=2)
        for i in range(fans): q = z + (i - (fans - 1) / 2) * l / fans; k.lathe([(.30, 0, 'Trim'), (.30, .016, 'Trim'), (.26, .018, 'Inside'), (.26, .004, 'Inside'), (0, .004, None)], (0, roof + hh + .02, q), UP, 22); [k.box((0, roof + hh + .034, q), (.52, .008, .012), 'Trim', .002, rot('y', a)) for a in (0, .785, 1.57, 2.36)]
        if grille: [k.box((w / 2 * m, roof + hh / 2 + .03, z + (i - 5) * l * .075), (.02, hh * .55, l * .045), 'Trim', .004) for i in range(11) for m in (1, -1)]
    for m in (1, -1): k.box((1.0 * m, roof + .03, -1.6 if C else 0), (.05, .06, 9.0 if C else 12.2), 'Disc', .01)
    if C:
        pod(1.5, 2.5, fans=2); pod(-1.0, 1.9, 1.7, .24, grille=True); q = roof + .10
        for m in (1, -1): k.tube([(.55 * m, q, -2.6), (.55 * m, q, -4.4)], .025, 'Disc', 8); [k.lathe([(.05, 0, 'Red'), (.03, .03, 'Red'), (.05, .06, 'Red'), (.03, .09, None)], (.55 * m, roof + .01, z), UP, 12) for z in (-2.7, -4.3)]
        k.box((0, q + .02, -2.75), (1.1, .06, .16), 'Trim', .02); k.tube([(.1, q + .05, -2.8), (.06, q + .15, -4.6)], .03, 'Disc', 8); [k.tube([(.05 * m, q + .16, -4.6), (.40 * m, q + .24, -3.0)], .017, 'Disc', 8) for m in (1, -1)]; [k.tube([(-.80, q + .20, z), (-.62, q + .29, z), (.62, q + .29, z), (.80, q + .20, z)], .018, 'Trim', 6) for z in (-2.92, -3.16)]
    else: pod(3.6, 2.6, fans=2); pod(.6, 2.2, 1.7, .26, grille=True); pod(-1.9, 1.6, 1.7, .24); pod(-4.4, 2.4, fans=2)
    # inside
    z1 = 3.95 if C else e - .02; z0 = -e + .02; m0, l = (z1 + z0) / 2, z1 - z0; k.box((0, fl - .04, m0), (2.5, .08, l), 'Floor', .005); k.box((0, .22, m0 - .2), (2.3, .05, l - .5), 'Trim', .01); k.box((0, ce + .03, m0), (2.3, .04, l), 'Cabin', .01)
    for x in (.55, -.55): k.box((x, ce, m0), (.12, .03, l - .3), 'Strip', .008); k.tube([(x * 1.35, ce - .28, z1 - .4), (x * 1.35, ce - .28, z0 + .4)], .016, 'Pole', 6)
    for m in (1, -1): k.box((.99 * m, .58, bz), (.46, .44, 2.3), 'Cabin', .05, seg=2)
    rows = [(3.05, math.pi), (2.45, 0), (-.05, math.pi), (-.85, 0), (-1.65, math.pi), (-2.45, 0), (-5.15, math.pi), (-5.75, 0)] if C else [(5.7, math.pi), (4.9, 0), (1.85, math.pi), (1.05, 0), (.1, math.pi), (-.7, 0), (-1.75, math.pi), (-4.7, 0), (-5.5, math.pi)]
    for z, t in rows: [seat(k, x * m, fl, z, .42, back=t) for x in (.98, .54) for m in (1, -1) if not (x < .6 and abs(z) > 5)]
    for a, b in doors: [pole(k, x, z, fl, ce) for x in (.62, -.62) for z in (a + .1, b - .1)]; pole(k, 0, (a + b) / 2, fl, ce)
    if C:
        k.box((0, 1.42, 3.98), (2.30, 2.15, .05), 'Inside', .01); k.box((0, .60, 4.7), (1.7, .06, 1.5), 'Floor', .01); k.box((0, .86, 5.45), (1.35, .40, .44), 'Inside', .10, rot('x', .2), seg=2); [k.box((x, 1.10, 5.38), (.30, .18, .03), 'Gloss', .01, rot('x', -.5)) for x in (-.38, 0, .38)]; seat(k, 0, .62, 4.55, .48, 'Inside', rider=False); k.riders.insert(0, [0, 1.12, 4.6, 0])
        S.sign(0, 2.53, 1.3, .20, 0)
    for m in (1, -1): S.sign(s(sum(P[2:4]) / 2) * m, 2.44, .95, .16, 2 if m > 0 else 3)
    S.build((fl, ce)); return k


MAKE = {**{i: bus for i in ('bus', 'ebus', 'deck')}, 'truck': truck, 'tram': tram, 'trammid': tram}
if __name__ == '__main__':
    argv = sys.argv[1:]; out = argv[0]; os.makedirs(out, exist_ok=True)
    for i in argv[1:] or MAKE: k = MAKE[i](i); print(i, k.save(f'{out}/{i}.glb'), 'triangles', len(k.riders), 'seats')
