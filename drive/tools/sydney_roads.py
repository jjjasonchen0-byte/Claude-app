"""Greater Sydney, step 1 of 2: the road network with its heights -> <work>/roads.pkl      python3 sydney_roads.py <data folder> <work folder>

  data folder: ov/*.parquet (Overture Maps, which carries OpenStreetMap), dem/dem.npz (5 m lidar), osm/*.json (lane tags, may be missing); sydney_get.py fetches them. sydney_rim.json: where the old map's roads end
  Roads © OpenStreetMap contributors, ODbL. Terrain © Geoscience Australia, CC BY 4.0. Metres about the same origin as city.py: x east, z south, y up.
"""
import os, sys, json, glob, pickle, time, math
from collections import defaultdict
import numpy as np, shapely, pyarrow.parquet as pq
from scipy import ndimage as nd
from pyproj import Transformer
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
            pieces.append([q, (k, F, B, int(v), ni, 2 if deep else 1 if 'is_bridge' in fl else 0) + ((int(rb),) if under else ())])
    return pieces, names

if __name__ == '__main__':
    pieces, names = segments(); log('pieces', len(pieces), 'names', len(names))

    # --- only what lies outside the old map; what is cut at its edge starts where the old road ends
    rim = json.load(open(os.path.dirname(os.path.abspath(__file__)) + '/sydney_rim.json')); core = shapely.box(*CORE); area = shapely.box(*AREA); out = []; rimxy = np.array([[r['x'], r['z']] for r in rim]); used = set()
    for q, a in pieces:
        l = shapely.LineString(q)
        if not l.intersects(area): continue
        if l.intersects(core):
            for g in shapely.get_parts(l.difference(core)):
                c = shapely.get_coordinates(g)
                if g.geom_type == 'LineString' and g.length > 1: out.append([c, a])
        else: out.append([q, a])
    def on_rim(p): return min(abs(p[0] - CORE[0]), abs(p[0] - CORE[2])) < .02 and CORE[1] - 1 < p[1] < CORE[3] + 1 or min(abs(p[1] - CORE[1]), abs(p[1] - CORE[3])) < .02 and CORE[0] - 1 < p[0] < CORE[2] + 1
    snap = {}
    for i, (q, a) in enumerate(out):
        for e, p, nx in ((0, q[0], q[1]), (-1, q[-1], q[-2])):
            if not on_rim(p): continue
            dist = np.hypot(*(rimxy - p).T); u = nx - p; u /= np.hypot(*u)
            for j in np.argsort(dist)[:4]:
                r = rim[j]; v = np.array([r['dx'], r['dz']]); v = v / np.hypot(*v) * (1 if r['dir'] else -1)      # out of the old map
                if dist[j] > 9 or u @ v < .7 or j in used or not a[2] and not r['B'] and (e == 0) != bool(r['dir']): continue
                used.add(j); q[e] = [round(r['x'], 1), round(r['z'], 1)]; snap[i, e] = j; F, B = (r['F'], r['B']) if (e == 0) == bool(r['dir']) else (r['B'], r['F'])
                if F + B and bool(B) == bool(a[2]): out[i][1] = a = (a[0], F, B, *a[3:])
                break
    pieces = [[np.round(q, 1), a] for q, a in out]; log('outside', len(pieces), 'joined to the old map', len(used), 'of', len(rim))

    # --- chains of the same road become one edge, at most 400 m long
    key = lambda p: (round(p[0] * 10), round(p[1] * 10)); at = defaultdict(list)
    for i, (q, a) in enumerate(pieces): at[key(q[0])].append((i, 0)); at[key(q[-1])].append((i, 1))
    dead = set(); ln = [np.hypot(*np.diff(q, axis=0).T).sum() for q, _ in pieces]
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
        pieces[i][0] = np.vstack([pieces[i][0], pieces[j][0][1:]]); ln[i] += ln[j]; dead.add(j); k = key(pieces[j][0][-1]); at[k] = [(i, 1) if x == (j, 1) else x for x in at[k]]; at[n] = []
    E = []
    for i, (q, a) in enumerate(pieces):
        if i in dead: continue
        n = math.ceil(ln[i] / 400); s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
        for u in range(n): a0, a1 = s[-1] * u / n, s[-1] * (u + 1) / n; m = (s > a0 + .3) & (s < a1 - .3); E.append([np.round(np.vstack([[np.interp(a0, s, q[:, 0]), np.interp(a0, s, q[:, 1])], q[m], [np.interp(a1, s, q[:, 0]), np.interp(a1, s, q[:, 1])]]), 1), a])
    log('edges', len(E), 'km', round(sum(ln[i] for i in range(len(pieces)) if i not in dead) / 1000))

    # ------------------------------------------------------------------ heights
    def dense(q, step=10):
        o = [q[:1]]
        for a, b in zip(q, q[1:]): n = max(1, math.ceil(np.hypot(*(b - a)) / step)); o.append(a + (b - a) * (np.arange(1, n + 1) / n)[:, None])
        return np.vstack(o)
    P = [dense(q) for q, _ in E]; off = np.r_[0, np.cumsum([len(p) for p in P])]; A = np.vstack(P); Y = hgt(A[:, 0], A[:, 1])
    inc = defaultdict(list)
    for i, (q, a) in enumerate(E): inc[key(q[0])].append((i, 0)); inc[key(q[-1])].append((i, 1))
    rimy = {(round(r['x'] * 10), round(r['z'] * 10)): r['y'] for r in rim}
    S = [np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))] for p in P]; ny = {}
    for n, e in inc.items():                                      # a junction: the ground there, smoothed over 12 m along its roads
        g = [i for i in e if not E[i[0]][1][5]]
        if n in rimy: ny[n] = rimy[n]
        elif g or len(e) == 1: v = []; [v.extend(Y[off[i]:off[i + 1]][(S[i] if not b else S[i][-1] - S[i]) < 12]) for i, b in (g or e)]; ny[n] = float(np.median(v))
    loose = [n for n in inc if n not in ny]; nb = {n: [(key(E[i][0][0 if b else -1]), max(S[i][-1], 1)) for i, b in inc[n]] for n in loose}
    for n in loose: ny[n] = float(np.mean([ny.get(m, 5) for m, _ in nb[n]]))
    for _ in range(300):                                          # between two bridges: a straight line from bank to bank
        for n in loose: ny[n] = sum(ny[m] / l for m, l in nb[n]) / sum(1 / l for _, l in nb[n])
    log('bridge joints', len(loose)); y3 = []
    for i, (q, a) in enumerate(E):
        s, y = S[i], Y[off[i]:off[i + 1]].astype(float).copy(); y0, y1 = ny[key(q[0])], ny[key(q[-1])]
        if a[5]: y3.append(y0 + (y1 - y0) * s / s[-1]); continue
        t = np.linspace(0, s[-1], max(2, int(s[-1] / 4) + 1)); u = np.interp(t, s, y); k = 4 if a[0] > 7 else 7; u[0], u[-1] = y0, y1
        u = nd.gaussian_filter1d(np.pad(u, 3 * k, mode='reflect', reflect_type='odd'), k)[3 * k:-3 * k] if len(u) > 3 * k + 1 else y0 + (y1 - y0) * t / s[-1] if len(u) < 6 else nd.gaussian_filter1d(np.pad(u, len(u) - 1, mode='reflect', reflect_type='odd'), 2)[len(u) - 1:1 - len(u)]
        u += (y0 - u[0]) * np.exp(-t / 14) + (y1 - u[-1]) * np.exp(-(s[-1] - t) / 14); u[0], u[-1] = y0, y1; y3.append(np.interp(s, t, u))
    # a bridge clears what passes under it by 5.2 m
    L = [shapely.LineString(p) for p in P]; tree = shapely.STRtree(L); up = [i for i in range(len(E)) if E[i][1][5]]; low = 0; ia, ib = tree.query([L[i] for i in up], predicate='crosses'); lift = defaultdict(list)
    for i, j in zip(np.array(up)[ia], ib):
        if E[j][1][5]: continue
        for c in shapely.get_coordinates(shapely.get_point(shapely.intersection(L[i], L[j]), 0)) if False else shapely.get_coordinates(shapely.intersection(L[i], L[j])):
            si, sj = L[i].project(shapely.Point(c)), L[j].project(shapely.Point(c)); gap = np.interp(si, S[i], y3[i]) - np.interp(sj, S[j], y3[j])
            if gap < 5.2 and 9 < si < S[i][-1] - 9: lift[i].append((si, 5.2 - gap))
    for i, v in lift.items():
        s = S[i]; l = s[-1]; low += 1; y3[i] = y3[i] + np.max([d * np.where(s < a, np.sin(np.clip(s / a, 0, 1) * 1.5708), np.sin(np.clip((l - s) / (l - a), 0, 1) * 1.5708)) for a, d in v], 0)
    log('bridges', len(up), 'raised', low)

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
        p, y = P[i], y3[i]; keep = [0, len(p) - 1]              # as few points as hold the line to 20 cm across and 15 cm up
        st = [(0, len(p) - 1)]
        while st:
            a, e = st.pop()
            if e - a < 2: continue
            t = ((S[i][a + 1:e] - S[i][a]) / (S[i][e] - S[i][a]))[:, None]; dv = np.maximum(np.hypot(*(p[a + 1:e] - p[a] - (p[e] - p[a]) * t).T) / .2, abs(y[a + 1:e] - y[a] - (y[e] - y[a]) * t[:, 0]) / .15); m = int(dv.argmax())
            if dv[m] > 1: keep.append(a + 1 + m); st += [(a, a + 1 + m), (a + 1 + m, e)]
        keep = sorted(keep); edges.append((k, F, B, v, ni, br, wl, wr, int(pk[0]) | int(pk[1]) << 1, int(key(q[0]) in lit) | int(key(q[-1]) in lit) << 1, np.column_stack([p[keep], y[keep]])))
    log('narrowed for a building', tight, 'points', sum(len(e[10]) for e in edges)); pickle.dump((edges, list(names)), open(f'{OUT}/roads.pkl', 'wb'))
