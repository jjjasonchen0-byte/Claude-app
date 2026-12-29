"""Greater Sydney, step 1 of 2: the road network with its heights -> <work>/roads.pkl      python3 sydney_roads.py <data folder> <work folder>

  data folder: ov/*.parquet (Overture Maps, which carries OpenStreetMap), dem/dem.npz (5 m lidar), osm/*.json (lane tags, may be missing); sydney_get.py fetches them. sydney_rim.json: where the old map's roads end
  Roads © OpenStreetMap contributors, ODbL. Terrain © Geoscience Australia, CC BY 4.0. Metres about the same origin as city.py: x east, z south, y up.
"""
import os, sys, json, glob, pickle, time, math
from collections import defaultdict
import numpy as np, shapely, pyarrow.parquet as pq
from scipy import ndimage as nd
from pyproj import Transformer
import smooth
SRC, OUT = sys.argv[1:3]; T0 = time.time(); log = lambda *a: print(f'{time.time() - T0:5.0f}s', *a, flush=True)
KX, KY, LON0, LAT0 = 92534.0, 110924.0, 151.2093, -33.8688
AREA = (-32256, -14336, 11264, 22528)                            # west, north, east, south
CORE = (-1500, -2740, 1540, 1996)                                # the old map keeps this box
CLS = {k: i for i, k in enumerate(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street'])}
SPEED = [90, 60, 70, 50, 60, 50, 60, 50, 50, 40, 50, 50, 20]
ONE, TWO = [3, 1, 3, 1, 2, 1, 2, 1, 1, 1, 1, 1, 1], [2, 1, 2, 1, 2, 1, 1, 1, 1, 1, 1, 1, 1]      # lanes each way where nobody has counted them

# ------------------------------------------------------------------ terrain
d = np.load(f'{SRC}/dem/dem.npz'); DEM, E0, N1 = d['a'], float(d['e0']), float(d['n1']); DEM[(DEM < -20) | (DEM > 400)] = np.nan
hole = np.isnan(DEM); H = np.where(hole, 0, DEM).astype(np.float32); w = nd.gaussian_filter((~hole).astype(np.float32), 1.1); H = nd.gaussian_filter(H, 1.1) / np.maximum(w, 1e-3); H[w < .02] = 0
TR = Transformer.from_crs(4326, 28356, always_xy=True)
def hgt(x, z, a=H, order=1):
    e, n = TR.transform(LON0 + np.asarray(x) / KX, LAT0 - np.asarray(z) / KY); return nd.map_coordinates(a, [(N1 - n) / 5 - .5, (e - E0) / 5 - .5], order=order, mode='nearest')
log('terrain', H.shape)

def segments(under=False):
    """Every street as pieces between junctions: [points, (class, lanes, lanes back, speed, name, bridge)], and the names. under: tunnels as well, with bridge = 2, and at the end whether it is part of a roundabout"""
    lanes, ring = {}, set(json.load(open(f'{SRC}/osm/round.json'))) if under else ()
    for f in glob.glob(f'{SRC}/osm/l*.json'):
        for e in json.load(open(f)).get('elements', []): lanes[e['id']] = e.get('tags', {})
    log('lane tags', len(lanes))
    rows = pq.read_table(f'{SRC}/ov/segment.parquet', filters=[('subtype', '=', 'road')], columns=['class', 'subclass', 'road_flags', 'level_rules', 'access_restrictions', 'connectors', 'names', 'speed_limits', 'sources', 'geometry']).to_pylist()
    num = lambda s: int(s) if str(s).isdigit() else None
    pieces, names = [], {'': 0}
    for r in rows:
        c, sub = r['class'], r['subclass']; name = (r['names'] or {}).get('primary') or ''; flags = [(q['between'] or [0, 1], q['values']) for q in r['road_flags'] or []]; allf = {v for _, f in flags for v in f}
        if 'is_under_construction' in allf or 'is_abandoned' in allf: continue
        if c == 'service':
            if not (sub == 'alley' or sub is None and name): continue
            k = 12
        else:
            k = CLS.get(c)
            if k is None: continue
            if 'is_link' in allf and k < 10 and k % 2 == 0: k += 1
        deny = [a for a in r['access_restrictions'] or [] if a['access_type'] == 'denied']; dirs = {(a['when'] or {}).get('heading') for a in deny if not (a['when'] or {}).get('during') and not (a['when'] or {}).get('mode') and not (a['when'] or {}).get('vehicle') and not (a['when'] or {}).get('using')}
        if None in dirs and k > 9: continue                      # private
        one = 'backward' in dirs or 'forward' in dirs or k == 0
        p = shapely.get_coordinates(shapely.from_wkb(r['geometry'])); p = np.column_stack([(p[:, 0] - LON0) * KX, (LAT0 - p[:, 1]) * KY])
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; L = s[-1]
        if L < .5: continue
        cut = {0., L}
        for q in r['connectors'] or []: a = q['at'] * L; i = int(np.argmin(abs(s - a))); cut.add(float(s[i]) if abs(s[i] - a) < 2 else a)
        for b, f in flags:
            if {'is_bridge', 'is_tunnel'} & set(f): cut |= {b[0] * L, b[1] * L}
        cut = sorted(cut); cut = [a for i, a in enumerate(cut) if i == 0 or a - cut[i - 1] > .3 or a == L]
        t, rb = {}, 0
        for q in r['sources'] or []:
            m = str(q.get('record_id') or '')
            if m.startswith('w'): rb |= int(m[1:].split('@')[0]) in ring; t = lanes.get(int(m[1:].split('@')[0]), t)
        n = num(t.get('lanes')); f, b = num(t.get('lanes:forward')), num(t.get('lanes:backward'))
        if one: F, B = min(n or ONE[k], 6), 0
        elif f and b: F, B = min(f, 5), min(b, 5)
        elif n: F, B = min(5, max(1, n - n // 2)), min(5, max(1, n // 2))
        else: F = B = TWO[k]
        v = next((q['max_speed']['value'] for q in r['speed_limits'] or [] if q.get('max_speed')), None) or SPEED[k]
        ni = names.setdefault(name, len(names))
        for a, e in zip(cut, cut[1:]):
            if e - a < .3: continue
            m = (a + e) / 2 / L; fl = {v for b, f in flags if b[0] <= m <= b[1] for v in f}; lv = next((q['value'] for q in r['level_rules'] or [] if (q['between'] or [0, 1])[0] <= m <= (q['between'] or [0, 1])[1]), 0)
            deep = 'is_tunnel' in fl or 'is_covered' in fl and lv < 0 or lv < -1
            if deep and not under: continue
            i = (s > a + .05) & (s < e - .05); q = np.vstack([[np.interp(a, s, p[:, 0]), np.interp(a, s, p[:, 1])], p[i], [np.interp(e, s, p[:, 0]), np.interp(e, s, p[:, 1])]])
            if 'forward' in dirs and 'backward' not in dirs: q = q[::-1]
            pieces.append([q, (k, F, B, int(v), ni, 2 if deep else 1 if 'is_bridge' in fl else 0) + ((int(rb),) if under else ()), lv])
    return pieces, names

plan = None
def plan_(i): return plan(i)      # a pool can only send what has a name

if __name__ == '__main__':
    pieces, names = segments(); log('pieces', len(pieces), 'names', len(names))

    # --- only what lies outside the old map; what is cut at its edge starts where the old road ends
    rim = json.load(open(os.path.dirname(os.path.abspath(__file__)) + '/sydney_rim.json')); core = shapely.box(*CORE); area = shapely.box(*AREA); out = []; rimxy = np.array([[r['x'], r['z']] for r in rim]); used = set()
    for q, a, lv in pieces:
        l = shapely.LineString(q)
        if not l.intersects(area): continue
        if l.intersects(core):
            for g in shapely.get_parts(l.difference(core)):
                c = shapely.get_coordinates(g)
                if g.geom_type == 'LineString' and g.length > 1: out.append([c, a, lv])
        else: out.append([q, a, lv])
    def on_rim(p): return min(abs(p[0] - CORE[0]), abs(p[0] - CORE[2])) < .02 and CORE[1] - 1 < p[1] < CORE[3] + 1 or min(abs(p[1] - CORE[1]), abs(p[1] - CORE[3])) < .02 and CORE[0] - 1 < p[0] < CORE[2] + 1
    snap = {}
    for i, (q, a, _) in enumerate(out):
        for e, p, nx in ((0, q[0], q[1]), (-1, q[-1], q[-2])):
            if not on_rim(p): continue
            dist = np.hypot(*(rimxy - p).T); u = nx - p; u /= np.hypot(*u)
            for j in np.argsort(dist)[:4]:
                r = rim[j]; v = np.array([r['dx'], r['dz']]); v = v / np.hypot(*v) * (1 if r['dir'] else -1)      # out of the old map
                if dist[j] > 9 or u @ v < .7 or j in used or not a[2] and not r['B'] and (e == 0) != bool(r['dir']): continue
                used.add(j); q[e] = [round(r['x'], 1), round(r['z'], 1)]; snap[i, e] = j; F, B = (r['F'], r['B']) if (e == 0) == bool(r['dir']) else (r['B'], r['F'])
                if F + B and bool(B) == bool(a[2]): out[i][1] = a = (a[0], F, B, *a[3:])
                break
    pieces = [[np.round(q, 1), a, lv] for q, a, lv in out]; log('outside', len(pieces), 'joined to the old map', len(used), 'of', len(rim))

    # --- chains of the same road become one edge, at most 400 m long
    key = lambda p: (round(p[0] * 10), round(p[1] * 10)); at = defaultdict(list)
    for i, (q, a, _) in enumerate(pieces): at[key(q[0])].append((i, 0)); at[key(q[-1])].append((i, 1))
    dead = set(); ln = [np.hypot(*np.diff(q, axis=0).T).sum() for q, _, _ in pieces]
    for n, e in list(at.items()):
        if len(e) != 2: continue
        (i, a), (j, b) = e
        if i == j or i in dead or j in dead or pieces[i][1] != pieces[j][1] or ln[i] + ln[j] > 400 or key(pieces[i][0][0]) == key(pieces[i][0][-1]): continue
        if a == b:                                                # drawn towards each other: turn one round, if it is two-way and even
            if pieces[i][1][1] != pieces[i][1][2]: continue
            pieces[j][0] = pieces[j][0][::-1]
            for k in {key(pieces[j][0][0]), key(pieces[j][0][-1])}: at[k] = [(x, 1 - y) if x == j else (x, y) for x, y in at[k]]
            b = 1 - b
        if a == 0: i, j = j, i                                    # i ends where j starts
        pieces[i][0] = np.vstack([pieces[i][0], pieces[j][0][1:]]); pieces[i][2] = max(pieces[i][2], pieces[j][2]); ln[i] += ln[j]; dead.add(j); k = key(pieces[j][0][-1]); at[k] = [(i, 1) if x == (j, 1) else x for x in at[k]]; at[n] = []
    E, LV = [], []
    for i, (q, a, lv) in enumerate(pieces):
        if i in dead: continue
        n = math.ceil(ln[i] / 400); s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
        for u in range(n): a0, a1 = s[-1] * u / n, s[-1] * (u + 1) / n; m = (s > a0 + .3) & (s < a1 - .3); E.append([np.round(np.vstack([[np.interp(a0, s, q[:, 0]), np.interp(a0, s, q[:, 1])], q[m], [np.interp(a1, s, q[:, 0]), np.interp(a1, s, q[:, 1])]]), 1), a]); LV.append(lv)
    log('edges', len(E), 'km', round(sum(ln[i] for i in range(len(pieces)) if i not in dead) / 1000))

    # ------------------------------------------------------------------ roundabouts: middle and radius of every ring the map has
    ids = set(json.load(open(f'{SRC}/osm/round.json'))); t = pq.read_table(f'{SRC}/ov/segment.parquet', filters=[('subtype', '=', 'road')], columns=['sources', 'geometry']).to_pylist(); g = [shapely.from_wkb(r['geometry']) for r in t if any(str(q.get('record_id') or '').startswith('w') and int(str(q['record_id'])[1:].split('@')[0]) in ids for q in r['sources'] or [])]
    g = shapely.line_merge(shapely.MultiLineString(list(shapely.transform(np.array(g, object), lambda c: np.column_stack([(c[:, 0] - LON0) * KX, (LAT0 - c[:, 1]) * KY]))))); g = [r for r in shapely.get_parts(g) if r.is_ring]; ring = {}; RT = shapely.STRtree(g); mid = shapely.line_interpolate_point([shapely.LineString(q) for q, _ in E], .5, normalized=True); ia, ib = RT.query(mid, predicate='dwithin', distance=.4)
    for i, j in zip(ia, ib):
        if max(g[j].distance(shapely.Point(p)) for p in E[i][0]) < .5: ring[int(i)] = int(j)
    round_ = []
    for r in g: c = shapely.get_coordinates(r)[:-1]; m = shapely.Polygon(r).centroid; d = np.hypot(c[:, 0] - m.x, c[:, 1] - m.y); round_.append((m.x, m.y, float(d.mean()), bool(np.ptp(d) < .3 * d.mean() and d.mean() < 40)))
    for i, j in ring.items():                                     # one way, clockwise
        q, a = E[i]; x, z = round_[j][:2]; w = np.unwrap(np.arctan2(q[:, 1] - z, q[:, 0] - x)); E[i] = [q if w[-1] > w[0] else q[::-1], (a[0], max(1, min(3, a[1] if not a[2] else max(a[1], a[2]))), 0, *a[3:])]
    log('roundabouts', len(g), 'their streets', len(ring))

    # ------------------------------------------------------------------ bends
    N = len(E); Q = [q for q, _ in E]; same = lambda i, j: -60 if i in ring and ring.get(j) == ring[i] else 200 if i in ring or j in ring else (0 if E[i][1][0] // 2 == E[j][1][0] // 2 else 7) + (0 if E[i][1][4] == E[j][1][4] else 9); inc, pair, near = smooth.through(Q, same, key); rimd = {(round(r['x'] * 10), round(r['z'] * 10)): np.array([r['dx'], r['dz']]) / math.hypot(r['dx'], r['dz']) for r in rim}
    def ahead(i, e, value, room):                                 # what lies past an end; past the edge of the old map: straight on
        k = key(Q[i][-e]); o = smooth.beyond(i, e, pair, near, value, room)
        if k in rimd and not o: d = rimd[k]; u = Q[i][-e] - Q[i][1 if not e else -2]; d = d * (1 if d @ u > 0 else -1); return [Q[i][-e] + d * np.array([[4.], [20.], [40.]])]
        return o
    def plan(i):
        q = Q[i]
        if i in ring and round_[ring[i]][3]:                      # part of a ring: a piece of a circle, the way it is driven
            x, z, r, _ = round_[ring[i]]; a = np.unwrap(np.arctan2(q[:, 1] - z, q[:, 0] - x)); n = max(2, math.ceil(abs(a[-1] - a[0]) * r / 1.5)); a = np.linspace(a[0], a[-1], n + 1); return np.column_stack([x + r * np.cos(a), z + r * np.sin(a)])
        one = lambda j, e: (Q[j], np.hypot(*np.diff(Q[j], axis=0).T).sum()); A, B = ahead(i, 0, one, 60), ahead(i, 1, one, 60); a = np.vstack([v[::-1] for v in A[::-1]] + [q] + B); n0 = sum(map(len, A)); n1 = n0 + len(q) - 1
        ok = [0]; [ok.append(j) for j in range(1, len(a)) if j in (n0, n1) or math.dist(a[j], a[ok[-1]]) > 1.2 and not (j < n0 and math.dist(a[j], a[n0]) < 1.2 or j < n1 and math.dist(a[j], a[n1]) < 1.2)]; a = a[ok]; p, at_ = smooth.bend(a); return smooth.soften(p, 1.5)[at_[ok.index(n0)]:at_[ok.index(n1)] + 1]
    import multiprocessing as mp
    with mp.get_context('fork').Pool(4) as pool: P = pool.map(plan_, range(N), 2000)
    log('bends', sum(map(len, P)), 'points'); taken = {n for n in inc}; pos = {}
    for n, e in inc.items():
        m = [x for x in e if pair.get(x) in e]; r = [ring[i] for i, _ in e if i in ring and round_[ring[i]][3]]; v = None
        if n in rimd: pass
        elif r: x, z, d, _ = round_[r[0]]; v = np.array(n) / 10 - (x, z); v = v / max(np.hypot(*v), .01) * d + (x, z)
        elif len(m) == 2: v = np.mean([P[i][-b] for i, b in m], 0)
        k = n if v is None else key(np.round(v, 1))
        if k != n and k in taken: k = n
        taken.add(k); pos[n] = np.array(k) / 10
    for i, q in enumerate(Q):
        p = P[i]; s = smooth.run(p); a, b = pos[key(q[0])], pos[key(q[-1])]; p = smooth.pull(p, s, a - p[0], b - p[-1]); p[0], p[-1] = a, b; ok = np.r_[True, np.hypot(*np.diff(p, axis=0).T) > .05]; ok[-1] = True; P[i] = p[ok]
        if len(P[i]) > 2 and math.dist(P[i][-1], P[i][-2]) < .05: P[i] = np.delete(P[i], -2, 0)
    S = [smooth.run(p) for p in P]; off = np.r_[0, np.cumsum([len(p) for p in P])]; A = np.vstack(P); log('moved by up to', round(max(math.dist(np.array(n) / 10, v) for n, v in pos.items()), 2), 'm')

    # ------------------------------------------------------------------ heights, and how much a street leans to one side
    nr = np.vstack([np.gradient(p, axis=0) if len(p) > 1 else p * 0 for p in P]); nr = np.column_stack([-nr[:, 1], nr[:, 0]]) / np.maximum(np.hypot(*nr.T), 1e-6)[:, None]; big = np.repeat([4. if a[0] > 7 else 4.5 + 1.6 * a[1] for _, a in E], np.diff(off)); bare = np.where(hole, H, DEM).astype(np.float32)
    raw = hgt(A[:, 0], A[:, 1]).astype(float); tilt = (hgt(*(A + nr * big[:, None]).T, bare) - hgt(*(A - nr * big[:, None]).T, bare)) / (2 * big); lim = np.repeat([.07 if a[0] < 4 else .055 if a[0] < 8 else .045 for _, a in E], np.diff(off)); tilt = np.clip(tilt, -lim, lim)
    part = lambda v, i: v[off[i]:off[i + 1]]; rimy = {(round(r['x'] * 10), round(r['z'] * 10)): r['y'] for r in rim}; y3, lean = [None] * N, [None] * N
    for i, (q, a) in enumerate(E):
        if a[5]: continue
        for v, out_, m, sg in ((raw, y3, 7 if a[0] > 7 else 11, 1), (tilt, lean, 12, -1)):
            f = lambda j, e, me: (None, 0) if E[j][1][5] else (part(v, j) * (sg if e == me else 1), S[j][-1])      # drawn the other way, right is left
            X, Z = smooth.beyond(i, 0, pair, near, lambda j, e: f(j, e, 0), 45), smooth.beyond(i, 1, pair, near, lambda j, e: f(j, e, 1), 45); w = part(v, i); n0 = sum(map(len, X)); w = np.concatenate([x[::-1] for x in X[::-1]] + [w] + Z); st = S[i][-1] / max(len(S[i]) - 1, 1); out_[i] = smooth.soften(w, m / max(st, .5))[n0:n0 + len(S[i])]
    ny = {}
    for n, e in inc.items():
        g = [(1 / (E[i][1][0] + 1) ** 2, y3[i][-b]) for i, b in e if not E[i][1][5]]
        if n in rimy: ny[n] = rimy[n]
        elif g: ny[n] = sum(w * v for w, v in g) / sum(w for w, _ in g)
        elif len(e) == 1: ny[n] = float(hgt(*pos[n][:, None])[0])
    for i, (q, a) in enumerate(E):
        if not a[5]: y3[i] = smooth.pull(y3[i], S[i], ny[key(q[0])] - y3[i][0], ny[key(q[-1])] - y3[i][-1], 30)
        if not a[5] and S[i][-1] > 6:                              # no street here is steeper than about one in four: more than that is a cliff or a wall beside it
            for m in (14, 24, 40, 70, 999):
                if np.abs(np.diff(np.interp(np.arange(0, S[i][-1], 4), S[i], y3[i]))).max(initial=0) < .24 * 4: break
                y3[i] = smooth.soften(y3[i], m / max(S[i][-1] / (len(S[i]) - 1), .5)) if m < 99 else np.interp(S[i], [0, S[i][-1]], y3[i][[0, -1]])
    # bridges: a line of them from bank to bank is one smooth curve. It leaves the bank at the slope the street has there, clears what passes below, and the crown of the high ones is known
    loose = [n for n in inc if n not in ny]; nb = {n: [(key(E[i][0][0 if b else -1]), max(S[i][-1], 1)) for i, b in inc[n]] for n in loose}; guess = dict(ny)
    for n in loose: guess[n] = float(np.mean([ny.get(m, 5) for m, _ in nb[n]]))
    for _ in range(300):
        for n in loose: guess[n] = sum(guess[m] / l for m, l in nb[n]) / sum(1 / l for _, l in nb[n])
    L = [shapely.LineString(p) for p in P]; tree = shapely.STRtree(L); up = [i for i in range(N) if E[i][1][5]]; ia, ib = tree.query([L[i] for i in up], predicate='crosses'); over = defaultdict(list); [over[up[i]].append(j) for i, j in zip(ia, ib)]
    tall = json.load(open(f'{SRC}/osm/maxheight.json')) if os.path.exists(f'{SRC}/osm/maxheight.json') else []; TT = shapely.STRtree([shapely.Point(p[:2]) for p in tall]); done, chains = set(), []; CROWN = [(-5690, -2970, 45.), (-2200, 0, 29.5)]      # Gladesville and Anzac Bridge: road level at the crown, from the clearance given for ships
    for i in up:
        if i in done: continue
        c = [(i, 0)]; done.add(i)
        for e in (1, 0):
            j, w = i, e
            while (j, w) in pair and E[pair[j, w][0]][1][5] and pair[j, w][0] not in done: j, w = pair[j, w]; done.add(j); c = c + [(j, w)] if e else [(j, 1 - w)] + c; w = 1 - w      # (street, drawn against the line?)
        chains.append(c)
    low = 0; chains.sort(key=lambda c: (max(LV[i] for i, _ in c), min(E[i][1][0] for i, _ in c), -sum(S[i][-1] for i, _ in c))); rise = lambda s, a, l: np.where(s < a, .5 - .5 * np.cos(np.clip(s / max(a, .1), 0, 1) * math.pi), .5 - .5 * np.cos(np.clip((l - s) / max(l - a, .1), 0, 1) * math.pi))
    def slope(i, e):                                              # of the street that follows, seen from this one
        j, w = pair.get((i, e)) or near.get((i, e)) or (None, 0)
        if j is None or y3[j] is None or S[j][-1] < 2: return None
        s, y = S[j], y3[j]; s, y = (s, y) if not w else (s[-1] - s[::-1], y[::-1]); return (np.interp(min(8, s[-1]), s, y) - y[0]) / min(8, s[-1])
    for c in chains:
        n0 = [key(E[i][0][-r]) for i, r in c] + [key(E[c[-1][0]][0][-(1 - c[-1][1])])]; cut = np.r_[0, np.cumsum([S[i][-1] for i, _ in c])]; s = np.concatenate([cut[k] + (S[i] if not r else S[i][-1] - S[i][::-1]) for k, (i, r) in enumerate(c)]); xy = np.vstack([P[i] if not r else P[i][::-1] for i, r in c]); l = s[-1]
        fix = [(cut[k], ny[n]) for k, n in enumerate(n0) if n in ny or k in (0, len(n0) - 1) and ny.setdefault(n, guess[n]) is not None]; fs, fy = map(np.array, zip(*fix)); y = np.interp(s, fs, fy); r = min(l, 250)
        for e, (i, w) in ((0, (c[0][0], c[0][1])), (1, (c[-1][0], 1 - c[-1][1]))):
            g = slope(i, w)
            if g is None: continue
            t = s if not e else l - s; k = (fy[1] - fy[0]) / max(fs[1] - fs[0], 1) if not e else (fy[-2] - fy[-1]) / max(fs[-1] - fs[-2], 1); y = y + np.clip(-g - k, -.07, .07) * t * np.clip(1 - t / r, 0, None) ** 2
        lift = [(s[k], d) for k, d in enumerate(hgt(*xy.T) + .1 - y) if d > .25 and 12 < s[k] < l - 12][::4]; line = shapely.LineString(xy)
        for i, _ in c:
            for j in over[i]:
                if y3[j] is None or j in done and E[j][1][5] and (LV[j] >= LV[i] or y3[j] is None): continue
                for p in shapely.get_parts(shapely.intersection(L[i], L[j])):
                    if p.geom_type != 'Point': continue
                    a = line.project(p); m = [tall[k][2] for k in TT.query(p, predicate='dwithin', distance=30)]; need = min(7.5, max(4.5, min(m) + 1.3)) if m else 5.6 if E[j][1][0] < 8 else 5.2; gap = np.interp(a, s, y) - np.interp(L[j].project(p), S[j], y3[j])
                    if gap < need and 9 < a < l - 9: lift.append((a, min(need - gap, .07 * min(a, l - a) + .4)))
        for x, z, h in CROWN:
            if l > 150 and (d := np.hypot(xy[:, 0] - x, xy[:, 1] - z)).min() < 90: a = s[int(d.argmin())]; a = min(max(a, l * .3), l * .7); v = min(h - np.interp(a, s, y), .057 * l / 2); lift += [(a, v)] if v > 0 else []; log('crown', x, z, 'length', round(l), 'from', round(y[0], 1), round(y[-1], 1), 'to', round(np.interp(a, s, y) + max(v, 0), 1))
        if lift: low += 1; y = y + np.max([d * rise(s, a, l) for a, d in lift], 0)
        y = smooth.soften(y, 8 / max(l / max(len(s) - 1, 1), .5)); k = 0
        for q, (i, r) in enumerate(c):
            v = y[k:k + len(S[i])]; k += len(S[i]); a, b = n0[q], n0[q + 1]; [ny.setdefault(n, float(w)) for n, w in ((a, v[0]), (b, v[-1]))]; v = smooth.pull(v, s[k - len(S[i]):k] - s[k - len(S[i])], ny[a] - v[0], ny[b] - v[-1], 30); y3[i] = v if not r else v[::-1]
            # it leans into its bends
            h = np.unwrap(np.arctan2(*np.gradient(P[i], axis=0).T)) if len(P[i]) > 2 else np.zeros(len(P[i])); bow = np.gradient(smooth.soften(h, 4), np.maximum(S[i], np.arange(len(h)) * 1e-3)) if len(h) > 2 else h; lean[i] = smooth.soften(np.clip(bow * E[i][1][3] ** 2 / 127 * .4, -.06, .06), 6)
    for n, e in inc.items():                                      # both sides of a joint lean the same way
        for x in e:
            o = pair.get(x)
            if o is None or x > o: continue
            sg = -1 if x[1] == o[1] else 1; m = (lean[x[0]][-x[1]] + sg * lean[o[0]][-o[1]]) / 2
            for (i, b), v in ((x, m), (o, m * sg)): lean[i] = smooth.pull(lean[i], S[i], (v - lean[i][0]) * (b == 0), (v - lean[i][-1]) * (b == 1), 20)
    log('bridges', len(up), 'in', len(chains), 'lines, raised', low)

    # ------------------------------------------------------------------ which junctions have lights, and how much room there is
    q = pq.read_table(f'{SRC}/ov/infrastructure.parquet', filters=[('class', '=', 'traffic_signals')], columns=['geometry'])['geometry'].to_pylist(); sg = shapely.get_coordinates(shapely.from_wkb(np.array(q, object))); sg = np.column_stack([(sg[:, 0] - LON0) * KX, (LAT0 - sg[:, 1]) * KY])
    from scipy.spatial import cKDTree
    J = [n for n, e in inc.items() if len({key(E[i][0][0 if b else -1]) for i, b in e}) > 2 and any(E[i][1][0] < 11 for i, _ in e)]; dist, _ = cKDTree(sg).query(np.array(J) / 10); lit = {n for n, v in zip(J, dist) if v < 24}; log('signals', len(sg), 'junctions', len(J), 'with lights', len(lit))
    b = pq.read_table(f'{SRC}/ov/building.parquet', columns=['geometry'])['geometry'].to_numpy(zero_copy_only=False); g = shapely.from_wkb(b); g = shapely.transform(g, lambda c: np.column_stack([(c[:, 0] - LON0) * KX, (LAT0 - c[:, 1]) * KY])); bt = shapely.STRtree(g); log('buildings', len(g))
    rng = np.random.default_rng(3); tight = 0; edges = []
    mid = shapely.points(np.vstack([[l.interpolate(t, normalized=True).coords[0] for t in (.2, .4, .5, .6, .8)] for l in L])); near = bt.query_nearest(mid, max_distance=14, return_distance=True, all_matches=False); room = np.full(len(mid), 14.); room[near[0][0]] = near[1]; room = room.reshape(-1, 5).min(1)
    for i, (q, (k, F, B, v, ni, br)) in enumerate(E):
        lw = 3.5 if k < 4 else 3.2 if k < 8 else 3.1; pk = [0, 0]
        if k in (10, 11) and not br: pk = [rng.random() < .8, rng.random() < (.55 if B else .3)]
        elif k == 8 and not br: pk = [1, 1] if rng.random() < .55 else [0, 0]
        ex = .35 if k > 3 else 1.6 if k in (0, 2) else .9
        if B: wl, wr = F * lw + ex + 2.2 * pk[0], B * lw + ex + 2.2 * pk[1]
        else: wl = wr = F * lw / 2 + ex; wl += 2.2 * pk[0]; wr += 2.2 * pk[1]
        cap = max(room[i] - .9, 2.4)
        if not br and max(wl, wr) > cap: tight += 1; pk = [p and w <= cap for p, w in zip(pk, (wl, wr))]; wl, wr = min(wl, cap), min(wr, cap)
        C = np.column_stack([P[i], y3[i] * 2, lean[i] * 8]); keep = smooth.thin(S[i], C, .06); edges.append((k, F, B, v, ni, br, wl, wr, int(pk[0]) | int(pk[1]) << 1, int(key(q[0]) in lit) | int(key(q[-1]) in lit) << 1, np.column_stack([P[i], y3[i], lean[i]])[keep]))      # as few points as hold it to 6 cm across and 3 cm up; path.js puts the curve back
    log('narrowed for a building', tight, 'points', sum(len(e[10]) for e in edges)); pickle.dump((edges, list(names)), open(f'{OUT}/roads.pkl', 'wb')); json.dump(dict(rings=[r[:3] for r in round_], streets=ring), open(f'{OUT}/rings.json', 'w'))
