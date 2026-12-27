"""What holds things up, and what people stand on: platforms, tram shelters, canopy posts, bridge piers, rails, station signs.

Called by city.py. Places come from OpenStreetMap (platforms, roofs, bridge:support); where nobody mapped the posts they are
set out the way such a structure is built, clear of roads and tracks.
Everything returned is plain lists in game metres, drawn by js/stations.js.
"""
import json, math
import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree
import mapbox_earcut as earcut

R2 = lambda v: round(float(v), 2)

def axes(p):
    """Centre, long axis, half length, half width of a polygon's tightest rectangle."""
    q = np.array(p.minimum_rotated_rectangle.exterior.coords); u, v = q[1] - q[0], q[2] - q[1]
    if np.hypot(*u) < np.hypot(*v): u, v = v, u
    L, W = np.hypot(*u), np.hypot(*v); u = u / max(L, 1e-6); return q[:4].mean(0), u, np.array([-u[1], u[0]]), L / 2, W / 2

def heights(line_pts):
    """(x, z) -> height of the nearest point of a set of 3-D polylines, or None beyond r."""
    P = np.array([p for l in line_pts for p in l]) if line_pts else np.zeros((0, 3)); t = STRtree(shapely.points(P[:, :2])) if len(P) else None
    def at(x, z, r=12):
        if t is None: return None
        q = Point(x, z); k = t.query_nearest(q, max_distance=r); return float(P[k[0]][2]) if len(k) else None
    return at

def build(file, c):
    els = json.load(open(file))['elements']; hgt, polys, PLAY, num = c['hgt'], c['polys'], c['PLAY'], c['num']
    nd = {e['id']: c['xy'](e['lon'], e['lat']) for e in els if e['type'] == 'node'}; ways = {e['id']: e for e in els if e['type'] == 'way'}
    tag = lambda e: e.get('tags', {}); H = lambda x, z: float(hgt(x, z)); log = c['log']
    decks, tracks, rails, surf, solid, land = c['decks'], c['tracks'], c['rails'], c['surf'], c['solid'], c['land']
    shapely.prepare(land); shapely.prepare(surf)
    # tracks: 3-D lines, trams first. (points, elevated, train)
    tram3 = [l for l, up in tracks]; train3 = [[(x, z, H(x, z)) for x, z in l] for l in rails] + [[tuple(d['p'][i:i + 3]) for i in range(0, len(d['p']), 3)] for d in decks if d['k'] == 1]
    fine = lambda L: [q for a, b in zip(L, L[1:]) for q in [tuple(a[k] + (b[k] - a[k]) * j / max(1, int(math.dist(a, b) / 3)) for k in range(3)) for j in range(max(1, int(math.dist(a, b) / 3)))]] + [L[-1]]
    tramY, trainY = heights([fine(l) for l in tram3]), heights([fine(l) for l in train3])
    line = lambda l: LineString([p[:2] for p in l])
    tram_way, train_way = unary_union([line(l).buffer(1.42, cap_style='flat') for l in tram3]), unary_union([line(l).buffer(1.62, cap_style='flat') for l in train3])
    lines3 = [line(l) for l in tram3 + train3]; near_track = STRtree(lines3)
    deck = [Polygon(LineString([d['p'][i:i + 2] for i in range(0, len(d['p']), 3)]).buffer(max(d['w']) + .3, cap_style='flat').exterior) if len(d['p']) > 5 else Polygon() for d in decks]; deck_t = STRtree(deck)
    solid_t = STRtree([p for p, _ in solid])
    def under(q):                       # highest deck, building or ground below height q[2]
        y = H(q[0], q[1]); p = Point(q[0], q[1])
        for j in deck_t.query(p, predicate='intersects'):
            P = decks[j]['p']; z = min((math.dist(P[i:i + 2], q[:2]), P[i + 2]) for i in range(0, len(P), 3))[1]
            if y < z < q[2] - 1.5: y = z
        return y

    # --- platforms
    plats, flats = [], []
    for e in els:
        t = tag(e)
        if t.get('railway') != 'platform' or t.get('tunnel') or t.get('location') == 'underground' or num(t.get('layer'), 0) < 0 or num(t.get('level'), 0) < 0 or 'description' in t or t.get('indoor') == 'yes': continue
        if e['type'] == 'relation':
            rings = [LineString([nd[n] for n in ways[m['ref']]['nodes'] if n in nd]) for m in e['members'] if m['type'] == 'way' and m['ref'] in ways]
            g = unary_union(list(shapely.ops.polygonize(unary_union(rings))))
            if g.is_empty: g = unary_union(rings).buffer(2)
        else:
            p = [nd[n] for n in e['nodes'] if n in nd]
            if len(p) < 2: continue
            g = Polygon(p).buffer(0) if len(p) > 3 and e['nodes'][0] == e['nodes'][-1] else LineString(p).buffer(1.5, cap_style='flat')
        if g.is_empty or not g.intersects(PLAY): continue
        m = g.representative_point(); a, b = tramY(m.x, m.y, 9), trainY(m.x, m.y, 9); light = 'light_rail' in t or (a is not None and b is None)
        if (a if light else b) is None: continue
        g = g.difference(tram_way if light else train_way)
        plats.append((g, light, t, (tramY if light else trainY)))
    out = []
    for g, light, t, yat in plats:
        for p in polys(g.buffer(-.3).buffer(.3).simplify(.05)):
            if p.area < 12: continue
            V, idx, ends = [], [], []
            rings = [p.exterior, *p.interiors]
            for r in rings: V += c['dens'](np.array(r.coords), 6)[:-1].tolist(); ends.append(len(V))
            tri = earcut.triangulate_float64(np.array(V), np.array(ends, 'u4')).tolist()
            ys = [yat(x, z, 15) for x, z in V]; mid = float(np.median([y for y in ys if y is not None])); ys = [(mid if y is None else y) + (.30 if light else 1.15) for y in ys]
            edge = []                   # does the side after this corner face a track?
            for a, b in zip([0] + ends, ends):
                for i in range(a, b):
                    j = i + 1 if i + 1 < b else a; q = Point((V[i][0] + V[j][0]) / 2, (V[i][1] + V[j][1]) / 2); edge.append(int(any(lines3[k].distance(q) < 2.3 for k in near_track.query(q.buffer(2.4)))))
            lift = mid - H(*p.representative_point().coords[0]); foot = [R2(H(x, z) - .4 if lift < 3.5 else y - 1.1) for (x, z), y in zip(V, ys)]
            o, u, v, L, W = axes(p); ramps = []      # a ramp at each end of a tram platform: middle, direction, width, height
            for e_ in (-1, 1) if light else ():
                cut = p.intersection(LineString([o + u * e_ * (L - .5) - v * (W + 1), o + u * e_ * (L - .5) + v * (W + 1)]))
                if cut.is_empty or cut.length < 1.2: continue
                m = np.array(cut.centroid.coords[0]) + u * e_ * .4; ramps.append([R2(m[0]), R2(m[1]), round(u[0] * e_, 3), round(u[1] * e_, 3), R2(cut.length - .1), R2((yat(*m, 15) or mid) + .30)])
            out.append(dict(m=ramps, v=[R2(k) for (x, z), y in zip(V, ys) for k in (x, z, y)], f=foot, r=ends, i=tri, e=''.join(map(str, edge)), k=0 if light else 1)); flats.append((p, mid + (.30 if light else 1.15), light, t))
    plat_t = STRtree([f[0] for f in flats]); log('platforms', len(out), 'area', round(sum(f[0].area for f in flats)))
    def stand(x, z, top):               # what a post stands on: platform, deck or ground
        k = [flats[j][1] for j in plat_t.query(Point(x, z), predicate='intersects') if flats[j][1] < top - 1.5]
        return max(k + [under((x, z, top))]) if shapely.contains_xy(land, x, z) or k else -3.0

    # --- posts under roofs. A spot is free when it is off the road and the tracks, and not in a building
    clear_road = surf.buffer(.55); shapely.prepare(clear_road); clear_track = unary_union([line(l).buffer(1.85 if i < len(tram3) else 1.75) for i, l in enumerate(tram3 + train3)]); shapely.prepare(clear_track)
    low_track = unary_union([line(l).buffer(1.9) for l, up in tracks if not up] + [LineString(l).buffer(1.8) for l in rails]); shapely.prepare(low_track)
    def free(x, z, top=None, track=clear_track):
        if shapely.contains_xy(clear_road, x, z) or shapely.contains_xy(track, x, z): return False
        return not any(top is None or solid[j][1] > top - .5 for j in solid_t.query(Point(x, z), predicate='intersects'))
    frames, posts, lost = [], 0, 0
    for p, y, stone in c['roofs']:
        o, u, v, L, W = axes(p); inn = p.buffer(-.22); inn = inn if not inn.is_empty else p; shapely.prepare(inn); touch = [j for j in solid_t.query(p.buffer(.7), predicate='intersects') if solid[j][1] > y - 1]; wall = unary_union([solid[j][0] for j in touch]).buffer(1.6) if touch else None
        nl = max(1, round((2 * L - 1) / 7.5)); across = [0.] if W < 2.0 else [-(W - .55), W - .55] if W < 6.5 else list(np.linspace(-(W - .7), W - .7, max(3, 1 + math.ceil((2 * W - 1.4) / 10)))); rows = []
        for a in across:
            row = []
            for i in range(nl + 1):
                s = -(L - .55) + (2 * L - 1.1) * i / nl; best = None
                for da in (0, .6, 1.2, 1.8, 2.4, 3.0, 3.6):
                    for ds in (0, .7, -.7, 1.4, -1.4, 2.4, -2.4):
                        q = o + u * (s + ds) + v * (a - math.copysign(da, a) if a else da * (1 if i % 2 else -1))
                        if shapely.contains_xy(inn, *q) and free(*q, y) and not (wall is not None and wall.contains(Point(q))): best = q; break
                    if best is not None: break
                if best is not None and not any(math.dist(best, r[:2]) < 2.2 for w in rows + [row] for r in w): row.append((*best, stand(*best, y)))
            if row: rows.append(row)
        rows = [[q for q in r if y - q[2] > 1.8] for r in rows]; rows = [r for r in rows if r]
        n = sum(map(len, rows)); posts += n; lost += not n and not touch
        if n: frames.append(dict(y=R2(y), k=int(stone), r=[[R2(k) for q in r for k in q] for r in rows]))
    # blocks of a building that start above an open ground floor
    for p, y in c['raised']:
        r = c['dens'](np.array(p.buffer(-.9).exterior.coords), 9) if p.buffer(-.9).geom_type == 'Polygon' and not p.buffer(-.9).is_empty else []
        row = [(x, z, stand(x, z, y)) for x, z in r[:-1] if free(x, z, y)] if len(r) else []
        for q in row: posts += 1; frames.append(dict(y=R2(y), k=2, r=[[R2(k) for k in q]]))
    log('posts', posts, 'under', len(frames), 'roofs; roofs with nothing under them', lost)

    # --- tram shelters where no roof is mapped: one or two canopies along the back of the platform
    roof_u = STRtree([r[0] for r in c['roofs']]); shelters, names = [], []
    stations = [(Point(nd[e['id']]) if e['type'] == 'node' else Polygon([nd[n] for n in e['nodes'] if n in nd]).centroid, tag(e).get('name')) for e in els if tag(e).get('railway') in ('station', 'tram_stop', 'halt') and tag(e).get('name') and (e['type'] == 'node' or e['type'] == 'way' and len(e['nodes']) > 3)]
    for p, y, light, t in flats:
        o, u, v, L, W = axes(p); name = min(((s.distance(p), n) for s, n in stations), default=(999, ''))
        name = (name[1] if name[0] < 160 else t.get('name', '')).replace(' Light Rail', '').replace(' Station', '')
        side = [min((lines3[k].distance(Point(o + v * s * W)) for k in near_track.query(Point(o).buffer(14))), default=9) for s in (-1, 1)]; back = 1 if side[1] > side[0] + .8 else -1 if side[0] > side[1] + .8 else 0
        face = -back or 1; yaw = math.atan2(v[0] * face, v[1] * face); covered = bool(len(roof_u.query(p, predicate='intersects')))
        for s in ([-.45, .45] if L > 18 else [0.]):
            q = o + u * L * s + v * back * max(0, W - .95)
            if not p.buffer(.4).contains(Point(q)): q = np.array(shapely.ops.nearest_points(p.buffer(-.8) if not p.buffer(-.8).is_empty else p, Point(q))[0].coords[0])
            gy = max([yy for yy in [ (tramY if light else trainY)(*q, 15)] if yy is not None] or [y - .3]) + (.30 if light else 1.15)
            if light and not covered: shelters.append([R2(q[0]), R2(gy), R2(q[1]), round(yaw, 3), R2(min(11, L * (.8 if L > 18 else 1.5))), int(back == 0)])
            q2 = q + u * (min(6.2, L * .4) * (1 if s >= 0 else -1))
            if p.buffer(-.3).contains(Point(q2)): names.append([R2(q2[0]), R2(gy), R2(q2[1]), round(yaw, 3), name, 1 if light else 0])
    totem = []
    for e in els:
        if tag(e).get('railway') == 'subway_entrance' and e['type'] == 'node' and PLAY.contains(Point(nd[e['id']])) and free(*nd[e['id']]): totem.append([R2(nd[e['id']][0]), R2(nd[e['id']][1])])
    log('shelters', len(shelters), 'name boards', len(names), 'entrance signs', len(totem), sorted({n[4] for n in names}))

    # --- piers under bridges: the mapped ones first, then one wherever a span grows too long
    real = []
    for e in els:
        k = tag(e).get('bridge:support')
        if not k or k in ('pylon', 'abutment') or e['type'] == 'relation': continue
        p = [nd[n] for n in (e['nodes'] if e['type'] == 'way' else [e['id']]) if n in nd]
        if p: real.append(tuple(np.mean(p, 0)))
    piers, taken = [], 0
    for n, d in enumerate(decks):
        P = [d['p'][i:i + 3] for i in range(0, len(d['p']), 3)]
        if d['k'] == 4 or len(P) < 2: continue
        wl, wr = d['w']; l = LineString([p[:2] for p in P]); cum = np.concatenate([[0], np.cumsum([math.dist(a[:2], b[:2]) for a, b in zip(P, P[1:])])]); foot = d['k'] == 3; gap, r = (16, .28) if foot else (27, .62); thick = .5 if foot else 1.15
        def at(s):
            i = min(len(P) - 2, max(0, int(np.searchsorted(cum, s)) - 1)); a, b = P[i], P[i + 1]; f = (s - cum[i]) / max(cum[i + 1] - cum[i], 1e-6); D = math.dist(a[:2], b[:2]) or 1
            return a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, (b[0] - a[0]) / D, (b[1] - a[1]) / D
        have = [s for q in real for s in [l.project(Point(q))] if l.distance(Point(q)) < max(wl, wr) + 2]; own = [(s, 1) for s in have]
        have += [l.project(Point(q[0], q[1])) for q in piers if abs(l.distance(Point(q[0], q[1]))) < min(wl, wr) and abs(at(l.project(Point(q[0], q[1])))[2] - q[2]) < 2.5]
        s = gap / 2 if l.length > gap / 2 else l.length / 2; todo = own + [(x, 0) for x in np.arange(s, max(s + .1, l.length - 2), 2.)]
        for s, known in todo:
            x, z, y, dx, dz = at(s)
            if c['no_pier'](x, z) or y - H(x, z) < 2.6: continue
            if not known and any(abs(s - h) < gap for h in have): continue
            # an end that meets another deck is held by that deck's piers, so only the open length matters
            far = min((abs(s - h) for h in have), default=99); top = y - thick; spot = lambda o, q=r: (lambda X, Z: free(X, Z, top, low_track) and not any(j != n and decks[j]['p'][2] < y - 2.5 and decks[j]['p'][2] > H(X, Z) + 2 for j in deck_t.query(Point(X, Z).buffer(q), predicate='intersects')))(x - dz * o, z + dx * o)
            wide = wl + wr > 8.5; sets = [[-wl * .55, wr * .55]] if wide else [[0.], [-wl * .5], [wr * .5]]
            sets += [[a, b] for m in (1, 2.5, 4, 6, 8, 11) for a, b in ((-wl - m, wr + m), (-wl * .5, wr + m), (-wl - m, wr * .5))] if far > gap * 1.35 else []
            cols = [0.] if known and not wide else [-wl * .55, wr * .55] if known else next((c_ for c_ in sets if all(map(spot, c_))), None)
            if not cols: continue
            have.append(s); base = [stand(x - dz * o, z + dx * o, top) for o in cols]
            piers.append([R2(x), R2(z), R2(top), round(dx, 3), round(dz, 3), R2(wl), R2(wr), r, [R2(k) for o, b in zip(cols, base) for k in (o, b)]]); taken += known
    log('piers', len(piers), 'of them mapped', taken)
    return dict(plats=out, frames=frames, shelters=shelters, names=names, totems=totem, piers=piers, rails=[[R2(k) for q in l for k in q[:2]] for l in rails])
