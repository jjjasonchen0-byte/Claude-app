"""Railway and light-rail stations of the suburbs, from the outlines in the open map: platforms, the roofs over them, station buildings, footbridges with their stairs and lifts, names.

read() is called once by sydney_tiles.py, which cuts the result into the squares of the map; js/tile.js draws it. Everything is in metres, points are (x, z, y).
Known: where platforms, roofs, buildings, bridges and stairs are, and what is joined to what. By rule: how high they are (over the rail), posts, name boards and lamps, and a roof over
the middle of a platform where the map shows none."""
import math
import numpy as np, shapely
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve
from shapely.ops import substring

RAIL_TOP, HIGH, LOW, DECK, ROOF = .42, 1.0, .3, 5.7, 3.2      # the head of the rail above its line; a platform and a tram stop above that; the floor of a bridge over it; a canopy above the platform
flat = lambda g: shapely.force_2d(g)
def polys(g, least): return [p for p in shapely.get_parts(shapely.make_valid(g)) if p.geom_type == 'Polygon' and p.area > least]
def raised(p, f): return shapely.Polygon(np.column_stack([c := shapely.get_coordinates(p.exterior), f(c)]))
def axis(p):
    c = shapely.get_coordinates(shapely.minimum_rotated_rectangle(p)); e = c[1:3] - c[:2]; k = int(np.hypot(*e[1]) > np.hypot(*e[0])); l = np.hypot(*e[k]); return shapely.get_coordinates(shapely.centroid(p))[0], e[k] / l, l, e[k][::-1] * [-1, 1] / l
def chord(p, m, n):
    g = shapely.LineString([m - n * 60, m + n * 60]).intersection(p); g = max(shapely.get_parts(g), key=lambda q: q.length, default=None); return None if g is None or g.length < .5 else (shapely.get_coordinates(g).mean(0), g.length)

def gantries(L, RT, wired, level, shut):
    """the steel frames over electric lines that carry their wires: one each 50 m right across all the tracks, unless shut(line across) -> x, z, height of the rail, direction, half width"""
    out, seen = [], {}; cell = lambda p: (int(p[0] // 36), int(p[1] // 36))
    for i in np.nonzero(wired)[0]:
        for s in np.arange(20, L[i].length, 25):
            p, q = shapely.get_coordinates(shapely.line_interpolate_point(L[i], [s, s + 1])); c = cell(p)
            if any(np.hypot(*(p - o)) < 47 for a in range(-2, 3) for b in range(-2, 3) for o in seen.get((c[0] + a, c[1] + b), ())): continue
            d = q - p; d /= np.hypot(*d) + 1e-9; n = np.array([-d[1], d[0]]); line = shapely.LineString([p - n * 26, p + n * 26]); at = np.sort([v for j in RT.query(line, predicate='intersects') for v in (shapely.get_coordinates(shapely.intersection(line, L[j])) - p) @ n]); k = int(np.argmin(abs(at))); a = b = k
            while a and at[a] - at[a - 1] < 9: a -= 1
            while b + 1 < len(at) and at[b + 1] - at[b] < 9: b += 1
            a, b = at[a] - 2.9, at[b] + 2.9; m = p + n * (a + b) / 2
            if shut(shapely.LineString([p + n * a, p + n * b])): continue
            for v in at[(at > a) & (at < b)]: v = p + n * v; seen.setdefault(cell(v), []).append(v)
            out.append((*m, float(level(i, p[None])[0]) + RAIL_TOP, math.atan2(n[1], n[0]), (b - a) / 2))
    return out

def read(table, rails, wired, level, land, BD, BT, BA, street, over_):
    """rails: [(line, on a bridge)], level(i, points): height of line i there, land(points): of the bare ground, street(point): whether a street runs there, over_: where streets cross above the line"""
    t, g = table('infrastructure', ['class', 'names', 'source_tags'], filters=[('class', 'in', ['platform', 'railway_station', 'subway_station', 'railway_halt'])]); tag = [dict(s or []) for s in t['source_tags'].to_pylist()]; cls = t['class'].to_pylist(); nm = [(n or {}).get('primary') for n in t['names'].to_pylist()]
    L = np.array([q for q, _ in rails], object); RT = shapely.STRtree(L); st = [i for i in range(len(g)) if cls[i] != 'platform' and nm[i]]; ST = shapely.STRtree(shapely.centroid(g[st]))
    def over(c):      # the height of the nearest rail
        i = RT.query_nearest(shapely.points(c), all_matches=False)[1]; q = shapely.line_interpolate_point(L[i], shapely.line_locate_point(L[i], shapely.points(c))); return np.array([level(k, shapely.get_coordinates(p))[0] for k, p in zip(i, q)])
    P = []      # platforms: outline, tram stop, name
    for i in range(len(g)):
        k = tag[i]
        if cls[i] != 'platform' or g[i].geom_type != 'Polygon' or not (k.get('railway') == 'platform' or 'yes' in (k.get('train'), k.get('light_rail'), k.get('subway'), k.get('tram'))) or k.get('bus') == 'yes' and k.get('train') != 'yes': continue
        near = RT.query(g[i], predicate='dwithin', distance=4)
        if not len(near): continue
        tram = k.get('light_rail') == 'yes' or k.get('tram') == 'yes'; s = ST.query_nearest(g[i], max_distance=260, all_matches=False); name = (nm[st[int(s[0])]] if len(s) else nm[i]) or ''; name = name.replace(' Railway Station', '').replace(' Station', '').replace(' Light Rail', '')
        for p in polys(shapely.simplify(g[i], .15).difference(shapely.buffer(shapely.union_all(L[near]), 1.5, cap_style='flat')), 25): P.append((shapely.Polygon(p.exterior), tram, name))
    PG = np.array([p for p, _, _ in P], object); PT = shapely.STRtree(PG); AX = []
    for p in PG:      # a platform rises with its track, in flat pieces of about 20 m that are level from side to side
        m, u, l, n = axis(p); at = np.linspace(-l / 2, l / 2, max(2, round(l / 20) + 1)); h = []
        for a in at:
            w = chord(p, m + u * np.clip(a, -l / 2 + .5, l / 2 - .5), n); c = np.array([w[0] - n * w[1] / 2, w[0] + n * w[1] / 2]) if w else (m + u * a)[None]; d = shapely.distance(shapely.points(c), L[RT.query_nearest(shapely.points(c), all_matches=False)[1]]); h.append(over(c[d <= d.min() + 1]).mean())
        AX.append((m, u, at, np.array(h)))
    top = lambda k, c: np.interp((np.asarray(c)[:, :2] - AX[k][0]) @ AX[k][1], AX[k][2], AX[k][3]) + RAIL_TOP + (LOW if P[k][1] else HIGH); out = dict(plat=[], post=[], foot=[], sign=[], glow=[], gant=[], lift={}, skip=set())
    for k, (p, tram, _) in enumerate(P):
        m, u, at, _ = AX[k]; n = u[::-1] * [-1, 1]
        for a, b in zip(at, at[1:]):
            a, b = a - 9 * (a == at[0]), b + 9 * (b == at[-1])
            for q in polys(p.intersection(shapely.Polygon([m + u * s + n * w for s, w in ((a, -99), (b, -99), (b, 99), (a, 99))])), .5): out['plat'].append((raised(q, lambda c: top(k, c)), 3 if tram else 0, shapely.boundary(p)))
    # --- what stands on the platforms or over the line: station buildings, concourses, roofs
    hall, roofs = [], [[] for _ in P]
    for i in np.unique(BA.query(PG, predicate='intersects')[1]):
        b = BT[i]; c = BD['class'][i]
        if b.geom_type != 'Polygon' or b.area > 9000: continue
        near = PT.query(b, predicate='intersects'); inside = b.intersection(shapely.union_all(PG[near])); cross = sum(b.buffer(-1.2).intersection(q).length for q in L[RT.query(b, predicate='intersects')]); k = int(near[np.argmax([PG[n].intersection(b).area for n in near])])
        if c in ('roof', 'canopy'):
            if inside.area < 12: continue
            out['skip'].add(int(i)); roofs[k].append((b, cross > 5))
        elif cross > 6: hall.append((int(i), b, k))
        elif inside.area > .5 * b.area: out['lift'][int(i)] = float(top(k, shapely.get_coordinates(shapely.centroid(b)))[0])
    # --- bridges and stairs around the stations: heights such that a bridge is level, clears the rails, and the stairs take up the rest
    zone = shapely.union_all(shapely.buffer(PG[[not p[1] for p in P]], 45)); t, g = table('segment', ['class', 'road_flags'], filters=[('class', 'in', ['footway', 'path', 'pedestrian', 'cycleway', 'steps', 'corridor'])]); k = shapely.STRtree(g).query(zone, predicate='intersects'); W = []; cls = t['class'].to_pylist(); fl = t['road_flags'].to_pylist()
    for i in k:
        if g[i].geom_type != 'LineString' or g[i].length < 1: continue
        at = sorted({0., 1., *(b for r in fl[i] or [] for b in r['between'] or [])})
        for a, b in zip(at, at[1:]):
            have = {v for r in fl[i] or [] if not r['between'] or r['between'][0] <= (a + b) / 2 <= r['between'][1] for v in r['values'] or []}; q = substring(g[i], a, b, normalized=True)
            if q.length > .4: W.append((q, 'tunnel' if 'is_tunnel' in have else 'steps' if cls[i] == 'steps' else 'deck' if 'is_bridge' in have else 'path', bool(have & {'is_covered', 'is_indoor'})))
    key = lambda c: (round(c[0] * 2), round(c[1] * 2)); ends = [[key(c) for c in shapely.get_coordinates(q)[[0, -1]]] for q, _, _ in W]; low = {n for e, (_, k, _) in zip(ends, W) if k == 'tunnel' for n in e}; use = [i for i, (_, k, _) in enumerate(W) if k == 'deck' or k == 'steps' and not low & set(ends[i])]
    path = shapely.STRtree([q for q, k, _ in W if k == 'path']); ids = {n: j for j, n in enumerate(dict.fromkeys(n for i in use for n in ends[i]))}; fix, clear, HB = {}, np.full(len(ids), -99.), shapely.STRtree([b for _, b, _ in hall])
    deg = np.zeros(len(ids), int); [np.add.at(deg, [ids[n] for n in ends[i]], 1) for i in use]
    for i in use:
        q, kind, _ = W[i]; r = RT.query(q, predicate='intersects') if kind == 'deck' else []
        if len(r): h = max(level(j, shapely.get_coordinates(q.intersection(L[j]))[:1])[0] for j in r) + RAIL_TOP + DECK; clear[[ids[n] for n in ends[i]]] = np.maximum(clear[[ids[n] for n in ends[i]]], h)
    halls = {}
    for i, b, k in hall: h = over(shapely.get_coordinates(b.exterior)).max() + RAIL_TOP + DECK; halls[i] = h; out['lift'][i] = -float(h)      # below 0: it stands above the line, on legs
    on = lambda p: next(iter(PT.query(p, predicate='dwithin', distance=1.2)), None)
    for n, j in ids.items():
        p = shapely.Point(n[0] / 2, n[1] / 2); c = shapely.get_coordinates(p); b = HB.query(p, predicate='intersects') if hall else []
        if clear[j] > -99: fix[j] = clear[j]
        elif len(b): fix[j] = halls[hall[int(b[0])][0]]
        elif deg[j] == 1 or len(path.query(p, predicate='dwithin', distance=.3)): k = on(p); fix[j] = float(top(k, c)[0]) if k is not None else float(land(c)[0]) + .15
    r, c, v = [], [], []
    for i in use:
        a, b = (ids[n] for n in ends[i]); w = (60 if W[i][1] == 'deck' else 1) / W[i][0].length
        if a != b: r += [a, b, a, b]; c += [a, b, b, a]; v += [w, w, -w, -w]
    j = np.array(list(fix), int); r += list(j); c += list(j); v += [1e6] * len(j); rhs = np.zeros(len(ids)); rhs[j] = np.array(list(fix.values())) * 1e6; r += list(range(len(ids))); c += list(range(len(ids))); v += [1e-9] * len(ids); y = spsolve(coo_matrix((v, (r, c)), (len(ids),) * 2).tocsc(), rhs)
    group = np.arange(len(ids))
    for _ in range(40):
        for i in use: a, b = (ids[n] for n in ends[i]); group[[a, b]] = min(group[a], group[b])
    known = set(group[j].tolist()); tall = []
    for i in use:
        q, kind, roof = W[i]; a, b = (ids[n] for n in ends[i])
        if group[a] not in known or kind == 'steps' and not .5 < abs(y[a] - y[b]) < q.length * 1.1 or HB.query(shapely.line_interpolate_point(q, .5, normalized=True), predicate='intersects').size: continue
        if kind == 'deck' and abs(y[a] - y[b]) > .14 * q.length + .3:      # too steep to walk: it stays level, and a lift goes down at its end
            e, h = (a, y[b]) if y[a] < y[b] else (b, y[a]); n = list(ids)[e]; tall.append((n[0] / 2, n[1] / 2, y[e], h)); ya, yb = h, h
        else: ya, yb = y[a], y[b]
        c = shapely.get_coordinates(shapely.simplify(q, .15)); s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; out['foot'].append((shapely.LineString(np.column_stack([c, ya + (yb - ya) * s / s[-1]])), int(kind == 'steps') + 2 * roof))
    # legs under halls and bridges: on platforms and land, never on a track or a street
    foot = lambda p: None if len(RT.query(p, predicate='dwithin', distance=2.3)) or street(p) else (lambda k, c: float(top(k, c)[0]) if k is not None else float(land(c)[0]))(on(p), shapely.get_coordinates(p))
    for i, b, k in hall:
        m, u, l, n = axis(b)
        for a in np.arange(-l / 2 + 2, l / 2 - 1, 9):
            for o in np.arange(-45, 46, 9):
                p = shapely.Point(m + u * a + n * o)
                if p.within(b.buffer(-.8)) and (y0 := foot(p)) is not None and halls[i] - y0 > 2.6: out['post'].append((p.x, p.y, y0, halls[i] - .6 - y0, 0, .9))
    for q, k in out['foot']:
        if k & 1 or q.length < 5: continue
        for a in np.arange(3, q.length - 1, 13):
            p = shapely.line_interpolate_point(q, a); y1 = shapely.get_z(p)
            if (y0 := foot(shapely.force_2d(p))) is not None and y1 - y0 > 2.8: out['post'].append((p.x, p.y, y0, float(y1) - .35 - y0, 0, 1.2))
    for x, z, y0, y1 in tall: out['post'].append((x, z, y0, y1 - y0 + 3, 0, 0))
    # --- roofs, the posts under them, names and lamps
    stand = shapely.STRtree([BT[i] for i in out['lift']]) if out['lift'] else None; FT = shapely.STRtree([flat(q) for q, _ in out['foot']]); busy = lambda p, d: (stand is not None and len(stand.query(p, predicate='dwithin', distance=d))) or len(FT.query(p, predicate='dwithin', distance=d + 1.2))
    for k, (p, tram, name) in enumerate(P):
        m, u, l, n = axis(p); own = [(q, h) for r, h in roofs[k] for q in polys(r if h else r.difference(shapely.buffer(shapely.union_all(L[RT.query(r, predicate='dwithin', distance=2)]), 1.1, cap_style='flat')), 10)]
        if not own and l > 12:
            half = 7 if tram else min(27, l * .17); band = shapely.Polygon([m + u * a + n * b for a, b in ((-half, -40), (half, -40), (half, 40), (-half, 40))]); own = [(q, False) for q in polys(p.buffer(-.8).intersection(band), 10)]
        for q, high in own:
            q = shapely.simplify(shapely.Polygon(q.exterior), .3); lift = [halls[i] for i, b, _ in hall if b.intersects(q)]; f = (lambda c: np.full(len(c), (max(lift) + 4.3 if lift else top(k, shapely.get_coordinates(shapely.centroid(p))).max() + 5))) if high else (lambda c: top(k, c) + (2.7 if tram else ROOF)); r = raised(q.segmentize(24), f); out['plat'].append((r, 1, shapely.boundary(q)))
            m2, u2, l2, n2 = axis(q); step = max(1, round((l2 - 2.4) / 6)); two = 0
            for a in np.linspace(-l2 / 2 + 1.2, l2 / 2 - 1.2, step + 1):
                w = chord(q, m2 + u2 * a, n2)
                if w is None: continue
                for o in ([-.27, .27] if w[1] > 8 else [0]):
                    x = w[0] + n2 * o * w[1]; s = shapely.Point(x); kk = on(s)
                    if kk is None and high and (len(RT.query(s, predicate='dwithin', distance=2.2))): continue
                    if busy(s, .3): continue
                    y0 = float(top(kk, x[None])[0]) if kk is not None else float(land(x[None])[0]); h = float(f(x[None])[0]) - y0
                    if 1.5 < h < 16: out['post'].append((*x, y0, h, math.atan2(n2[1], n2[0]), w[1] * (.5 if w[1] > 8 else 1) - .3))
        if not name: continue
        shade = shapely.union_all([q for q, _ in own]) if own else shapely.Point(1e9, 0); N = max(1, round(l / (14 if tram else 20)))
        for j in range(N):
            w = chord(p, m + u * ((j + .5) / N - .5) * l, n)
            if w is None or w[1] < 1.2 or busy(shapely.Point(w[0]), 1.4): continue
            x = w[0] + u * 2.6; y0 = float(top(k, x[None])[0]); s = shapely.Point(x)
            if not s.within(p): continue
            if j % 2 == 0: out['sign'].append((*x, y0, math.atan2(n[0], n[1]), name))
            x = x + u * 2.5; s = shapely.Point(x)      # a lamp, where no roof is
            if s.within(p) and s.distance(shade) > 1.2 and not busy(s, 1): y0 = float(top(k, x[None])[0]); out['sign'].append((*x, y0, math.atan2(n[0], n[1]), None))
    # lit from above at night: under the roofs each 6 m, and at the lamps
    for g_, kind, _ in out['plat']:
        if kind == 1: m, u, l, n = axis(g_); out['glow'] += [tuple(m + u * a) for a in np.linspace(-l / 2 + 2, l / 2 - 2, max(1, round(l / 8)))]
    out['glow'] += [(x, z) for x, z, _, _, name in out['sign'] if name is None]
    if hall:      # and where a station hall stands over the platform
        H = shapely.STRtree([b for _, b, _ in hall])
        for m, u, at, _ in AX: c = [m + u * a for a in np.arange(at[0] + 3, at[-1], 8)]; out['glow'] += [tuple(p) for p in c if len(H.query(shapely.Point(p), predicate='intersects'))]
    block = shapely.STRtree([flat(q) for q, _ in out['foot']] + [b for _, b, _ in hall] + [r for l_ in roofs for r, high in l_ if high] + ([shapely.Point(p[:2]).buffer(13) for p in over_] if len(over_) else [])); out['gant'] = gantries(L, RT, wired, level, lambda q: len(block.query(q, predicate='dwithin', distance=1.5)) or any(street(shapely.Point(c)) or len(BA.query(shapely.Point(c), predicate='dwithin', distance=.4)) for c in shapely.get_coordinates(q)))
    out['L'], out['RT'] = L, RT; return out
