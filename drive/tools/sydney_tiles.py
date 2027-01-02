"""Greater Sydney, step 2 of 2: one file for each 4 x 4 km, with 8 x 8 tiles of 512 m      python3 sydney_tiles.py <data folder> <work folder> <out folder> [block,block ...]

  Read from the data: roads (sydney_roads.py), buildings, land use, water, shops, rails, paths. From sydney_lots.py (hi/facts.pkl, hi/lots.pkl): what each house looks like from above, its address and the lines of its block, and how wide each street really is. Read from the aerial photos (air/<i>_<j>.jpg, 1 m to the pixel): the colour of
  each roof, what covers the ground and where the trees stand. Only those facts are kept, no part of any picture.
  A file: 'SYD1', length of the JSON, JSON {names, len: [bytes of each tile]}, the tiles (deflate-raw). A tile: the columns of SPEC, each as zigzag varints of the steps between rows.
"""
import gc, sys, json, pickle, time, math, zlib, struct, os
from multiprocessing import Pool
import numpy as np, shapely, pyarrow.parquet as pq
from shapely.ops import substring
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from PIL import Image, ImageDraw
import mapbox_earcut as earcut
SRC, WORK, OUT = sys.argv[1:4]; sys.argv[1:3] = [SRC, WORK]
import sydney_rail, sydney_stations
from sydney_roads import hgt, KX, KY, LON0, LAT0, AREA, CORE, H as DEMF, DEM, log
T, B = 512, 4096
ROOF = np.array([[45, 47, 52], [66, 66, 68], [80, 79, 78], [92, 91, 91], [104, 104, 105], [120, 120, 121], [143, 141, 140], [167, 165, 163], [191, 190, 189], [232, 234, 236], [104, 85, 80], [118, 97, 92], [133, 110, 103], [150, 126, 116], [172, 108, 82], [98, 116, 104]], float)
SPEC = dict(edge='k F B v name br wl wr pk sig n id pl pr'.split(), pt='x z y lean'.split(), isle='x z r kind'.split(), house='x z yaw w d kind roof front'.split(), fact='colour drive number street line left right'.split(), sun='house u v w d'.split(), pool='x z yaw w d'.split(), fen='x z dx dz'.split(), stub='x z yaw len w'.split(), block='h style roof n id up'.split(), bpt='x z'.split(), tri=['i'], tree='x z r'.split(), bush='x z r'.split(), shop='x z yaw w name kind'.split(), rail='n br'.split(), rpt='x z y'.split(), stop='x z kind'.split(), path='kind n'.split(), ppt='x z'.split(), plat='kind n tri'.split(), plpt='x z y e'.split(), pltri=['i'], post='x z y h yaw w'.split(), foot='kind n'.split(), ftpt='x z y'.split(), sign='x z y yaw name'.split(), glow='x z'.split(), gant='x z y yaw w'.split())
GRASS, PAVED, DRY, LITTER, SAND, WATER, TAR, TURF, BALLAST = range(9)
def local(g): return shapely.transform(g, lambda c: np.column_stack([(c[:, 0] - LON0) * KX, (LAT0 - c[:, 1]) * KY]))
def table(f, cols, **k): t = pq.read_table(f'{SRC}/ov/{f}.parquet', columns=cols + ['geometry'], **k); return t, local(shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False)))
def varint(a):
    a = np.asarray(a, np.int64); u = (np.where(a < 0, -2 * a - 1, 2 * a)).astype(np.uint64); o = bytearray()
    for v in u.tolist():
        while v > 127: o.append(v & 127 | 128); v >>= 7
        o.append(v)
    return bytes(o)
def pack(t):
    o = [varint(np.r_[t['h'][0, 0], np.diff(np.c_[t['h'][:, :1], t['h']], axis=1)[:, 1:].ravel(), np.diff(t['h'][:, 0])]), t['cov'].astype(np.uint8).tobytes(), varint([t['look']])]
    for k, c in SPEC.items():
        r = np.asarray(t[k], np.int64).reshape(-1, len(c)); o.append(varint([len(r)]))
        for i in range(len(c)): o.append(varint(np.diff(r[:, i], prepend=0)))
    z = zlib.compressobj(9, zlib.DEFLATED, -15); return z.compress(b''.join(o)) + z.flush()

SHOPS = {'restaurant': 0, 'casual_eatery': 0, 'fast_food_restaurant': 0, 'cafe': 1, 'coffee_shop': 1, 'bar': 2, 'personal_or_beauty_service': 3, 'fashion_and_apparel_store': 4, 'shopping': 4, 'specialty_store': 4, 'electronics_store': 4, 'flowers_and_gifts_store': 4, 'sporting_goods_store': 4, 'food_and_beverage_store': 5, 'warehouse_club_store': 5, 'pharmacy_and_drug_store': 6, 'bank_or_credit_union': 7, 'real_estate_service': 7, 'travel_service': 7, 'hardware_home_and_garden_store': 4, 'dental_clinic': 7, 'printing_service': 7, 'vehicle_parts_store': 8, 'automotive_service': 8, 'auto_dealer': 8, 'animal_or_pet_service': 4, 'vision_or_eye_care_clinic': 6, 'attorney_or_law_firm': 7, 'gym': 4, 'physical_medicine_and_rehabilitation': 7}
HOUSE = {'house', 'detached', 'bungalow', 'semidetached_house', 'terrace', 'farm', 'cabin', 'static_caravan', 'dwelling_house'}
SMALL = {'garage', 'garages', 'shed', 'carport', 'outbuilding', 'hut', 'boathouse', 'greenhouse'}

def reserve(E, lots):
    """how far it is from the middle of each street to the surveyed front of the blocks on its left and right, and to the middle of the next carriageway beside it: medians along the street, nan: open"""
    f = f'{SRC}/hi/reserve.npy'
    if os.path.exists(f) and len(o := np.load(f)) == len(E): return o
    A, N, I = [], [], []
    for i, e in enumerate(E):
        q = shapely.LineString(e[10][:, :2]); L = q.length; m = min(9, max(3, int(L / 18))); t = np.linspace(min(9, L * .25), max(L - 9, L * .75), m); a, b = (shapely.get_coordinates(q.interpolate(np.clip(t + d, 0, L))) for d in (-.5, .5)); n = b - a; n = np.column_stack([-n[:, 1], n[:, 0]]) / np.maximum(np.hypot(*n.T), .01)[:, None]
        for s in (-1, 1): A.append((a + b) / 2); N.append(n * s); I.append(np.full(m, i * 2 + (s > 0)))
    A, N, I = map(np.concatenate, (A, N, I)); D = np.full((2, len(A)), np.nan); ray = shapely.linestrings(np.stack([A + N * .6, A + N * 24], 1))
    for w, g in enumerate((np.array([shapely.LinearRing(r) for r in lots], object), np.array([shapely.LineString(e[10][:, :2]) for e in E], object))):
        a, b = shapely.STRtree(g).query(ray, predicate='intersects')
        if w: ok = (b != I[a] // 2) & np.array([E[j][5] == E[i][5] for i, j in zip(I[a] // 2, b)]); a, b = a[ok], b[ok]; q = shapely.line_locate_point(g[b], shapely.points(A[a])); d = shapely.get_coordinates(shapely.line_interpolate_point(g[b], q + .5)) - shapely.get_coordinates(shapely.line_interpolate_point(g[b], q - .5)); ok = abs((d * N[a]).sum(1)) < .35 * np.hypot(*d.T); a, b = a[ok], b[ok]      # one that runs the same way
        np.fmin.at(D[w], a, shapely.distance(shapely.points(A[a]), shapely.intersection(ray[a], g[b])))
    o = np.full((len(E) * 2, 2), np.nan); st = np.r_[0, np.nonzero(np.diff(I))[0] + 1, len(I)]
    for a, b in zip(st, st[1:]):
        for w in (0, 1):
            v = D[w, a:b]; v = v[~np.isnan(v)]
            if len(v) > (b - a) * .45: o[I[a], w] = np.median(v)
    o = o.reshape(len(E), 2, 2); np.save(f, o); return o

def widths(E, S, lots):
    """half widths of every street, kerb to middle line, left and right. First what the photo shows (S), where that fits between the blocks; else what streets of its kind have between fronts that far apart; and like the rest of the same street"""
    R = reserve(E, lots); n = len(E); k = np.array([e[0] for e in E]); br = np.array([bool(e[5]) for e in E]); lanes = np.array([max(1, e[1] if e[2] else e[1] / 2) for e in E], float); rule = np.array([e[6:8] for e in E], float); rule[(k == 2) | (k == 3)] -= np.where(k[(k == 2) | (k == 3)] == 2, 1.25, .5)[:, None]
    lane = np.array([3.3, 3.3, 3.2, 3.2, 3.1, 3.1, 3.1, 3.1, 3, 3, 2.7, 2.7, 2.2] + [2.2] * 9); least = np.maximum(lanes * lane[np.minimum(k, 12)] * .97, np.where(k > 11, 1.7, 2.5)); seen = np.array([[np.nan if v is None else v for v in S.get(i, (None,) * 4)[:2]] for i in range(n)], float); front, beside = R[..., 0], R[..., 1]
    room = np.where(front < 5, front - .3, front - 1.5); bad = (seen > room + .3) | (seen > 11.4) & ~(front > 14); seen[bad] = np.nan; one = np.isnan(seen); seen = np.where(one & ~one[:, ::-1] & ~np.isnan(front) & (abs(front - front[:, ::-1]) < 1), seen[:, ::-1], seen)      # one kerb seen, blocks as far away on both sides
    # the same street further along: a stretch much wider than the rest is a wrong reading
    by = {}
    for i, e in enumerate(E):
        if e[4] and not e[5]: by.setdefault((e[4], e[0], e[1], e[2]), []).append(i)
    mid = np.array([e[10][len(e[10]) // 2, :2] for e in E]); like = np.full((n, 2), np.nan); odd = 0
    for g in by.values():
        g = np.array(g); v = seen[g]; ok = ~np.isnan(v).all(1)
        if ok.sum() < 2: continue
        h, w = g[ok], np.nanmean(v[ok], 1); t = cKDTree(mid[h])
        for i in g:
            q = t.query_ball_point(mid[i], 450)
            if len(q) > 1: like[i] = np.median(w[q])
    off = seen > like + 1.9; odd = int(off.sum()); seen[off] = np.nan
    # what streets of a kind have between fronts so far apart
    typical = np.full((n, 2), np.nan); x = np.arange(4, 20, .5)
    for c in range(13):
        m = (k == c) & ~br; ok = m[:, None] & ~np.isnan(seen) & ~np.isnan(front) & np.isnan(beside)
        if ok.sum() < 60: continue
        a, b = front[ok], seen[ok]; y = np.array([np.median(b[abs(a - v) < .8]) if (abs(a - v) < .8).sum() > 12 else np.nan for v in x]); g = ~np.isnan(y); m2 = m[:, None] & ~np.isnan(front); typical[m2] = np.interp(front[m2], x[g], np.maximum.accumulate(y[g]))
    # nothing known at all: the rule for its kind, corrected by how far that is off where the kerb is seen
    fix = np.array([np.nanmedian((rule - seen)[(k == c) & ~br]) if (~np.isnan(seen[(k == c) & ~br])).sum() > 60 else 0 for c in range(22)]); w = np.where(np.isnan(seen), np.where(np.isnan(like), np.where(np.isnan(typical), rule - np.clip(fix, 0, 1.5)[np.minimum(k, 21)][:, None], typical), like), seen)
    w = np.minimum(np.maximum(w, least[:, None]), np.where(np.isnan(front), 12, np.maximum(room, 1.6))); near = ~np.isnan(beside) & ~br[:, None]; w[near] = np.minimum(w[near], np.maximum(beside[near] * .5 - .1, np.minimum(least[:, None].repeat(2, 1)[near], beside[near] * .62)))      # two carriageways share what lies between them
    log('street widths: seen', int((~np.isnan(seen)).sum()), 'sides, wrong readings dropped', int(bad.sum()), odd, 'narrower than before by over 1 m', int(((np.array([e[6:8] for e in E]) - w) > 1).any(1).sum())); return w

def rows(G, D):
    """A row of houses that the map has as one building, cut at the lines between the lots: {entry: its houses}. A house, or an unnamed building where three or more such narrow houses stand side by side"""
    if not os.path.exists(f := f'{SRC}/hi/lots.pkl'): return {}
    P = [np.asarray(r) for _, r in pickle.load(open(f, 'rb')) if len(r) > 3]; P = shapely.make_valid(shapely.polygons([shapely.linearrings(np.vstack([r, r[:1]])) for r in P])); P = P[np.unique(np.column_stack([np.round(shapely.get_coordinates(shapely.centroid(P)), 1), np.round(shapely.area(P))]), axis=0, return_index=True)[1]]
    A = shapely.area(G); home = np.array([c in HOUSE for c in D['class']]); m = np.nonzero(home & (A > 120) | np.array([c is None and s in (None, 'residential') for c, s in zip(D['class'], D['subtype'])]) & (A > 180))[0]
    i, j = shapely.STRtree(P).query(G[m], predicate='intersects'); X = shapely.intersection(G[m[i]], P[j]); a = shapely.area(X); whole = np.bincount(i, a, len(m)) / A[m]; out = {}; by = {}
    for k, x, v in zip(i, X, a):
        if v > 35: by.setdefault(k, []).append(max(shapely.get_parts(x), key=lambda p: p.area))
    def narrow(p): c = shapely.get_coordinates(shapely.minimum_rotated_rectangle(p)); return min(np.hypot(*(c[1] - c[0])), np.hypot(*(c[2] - c[1])))
    for k, v in by.items():
        mid = np.median([p.area for p in v])
        if len(v) > 1 and .75 < whole[k] < 1.06 and (mid < 280 if home[m[k]] else len(v) > 2 and mid < 170 and np.median([narrow(p) for p in v]) < 9): out[int(m[k])] = v
    log('rows cut at the lots', len(out), 'into houses', sum(map(len, out.values()))); return out

def load():
    global E, NAMES, EB, ET, BD, BT, BA, LU, LG, LA, WG, WA, PL, PG, RAIL, RH, LIGHT, STOP, TIDE, STN, PLT, FTT, WIRED
    E, NAMES = pickle.load(open(f'{WORK}/roads.pkl', 'rb')); EL = [shapely.LineString(e[10][:, :2]) for e in E]; ET = shapely.STRtree(EL); EB = EL
    t, BT = table('building', ['class', 'subtype', 'height', 'num_floors', 'roof_shape']); BD = {k: np.array(t[k].to_pylist(), object) for k in ('class', 'subtype', 'height', 'num_floors', 'roof_shape')}
    LU, LG = [], []
    for f in ('land_use', 'land', 'infrastructure'):
        t, g = table(f, ['class', 'subtype'], filters=None if f != 'infrastructure' else [('class', 'in', ['parking'])]); LU += list(zip(t['class'].to_pylist(), t['subtype'].to_pylist())); LG.append(g)
    LG = np.concatenate(LG); ok = np.isin(shapely.get_type_id(LG), (3, 6)); LG = LG[ok]; LU = [u for u, o in zip(LU, ok) if o]; LA = shapely.STRtree(LG)
    t, WG = table('water', ['class', 'subtype']); ok = np.isin(shapely.get_type_id(WG), (3, 6)) & (np.array(t['class'].to_pylist()) != 'swimming_pool'); WG = WG[ok]; WA = shapely.STRtree(WG)
    # tidal water, 16 m to the cell: joined to low water, and low somewhere within 600 m. The terrain model runs straight from bank to bank over it, metres too high
    w, h = (AREA[2] - AREA[0]) // 16, (AREA[3] - AREA[1]) // 16; im = Image.new('L', (w, h)); d = ImageDraw.Draw(im)
    for p in shapely.get_parts(WG):
        if p.area > 2000: d.polygon([tuple(c) for c in (shapely.get_coordinates(p.exterior) - AREA[:2]) / 16], fill=1); [d.polygon([tuple(c) for c in (shapely.get_coordinates(r) - AREA[:2]) / 16], fill=0) for r in p.interiors]
    dem = np.nan_to_num(hgt(*np.meshgrid(AREA[0] + 8. + np.arange(w) * 16, AREA[1] + 8. + np.arange(h) * 16))); l, n = nd.label(np.asarray(im) > 0, np.ones((3, 3))); T = (nd.minimum(dem, l, np.arange(n + 1)) < 1)[l] & (l > 0); TIDE = T & (nd.minimum_filter(np.where(T, dem, 99), 75) < 1.2); log('tidal', int(TIDE.sum() * 256 / 1e4), 'ha')
    t, PG = table('place', ['names', 'basic_category', 'confidence']); PL = list(zip([(n or {}).get('primary') for n in t['names'].to_pylist()], t['basic_category'].to_pylist(), t['confidence'].to_pylist()))
    t, g = table('segment', ['class', 'road_flags', 'level_rules', 'rail_flags'], filters=[('subtype', '=', 'rail')]) if 0 else table('segment', ['class', 'level_rules', 'rail_flags'], filters=[('subtype', '=', 'rail')]); RAIL, WIRED, LIGHT = [], [], []; net = np.array([c not in ('funicular', 'monorail') for c in t['class'].to_pylist()]); net[net] = sydney_rail.real(g[net])
    for c, f, q, ok in zip(t['class'].to_pylist(), t['rail_flags'].to_pylist(), g, net):      # one line can be 10 km long, with bridges and tunnels in it
        if not ok or c not in ('standard_gauge', 'light_rail') or q.geom_type != 'LineString': continue
        at = sorted({0., 1., *(b for r in f or [] for b in r['between'] or [])})
        for a, b in zip(at, at[1:]):
            have = {v for r in f or [] if not r['between'] or r['between'][0] <= (a + b) / 2 <= r['between'][1] for v in r['values']}
            if 'is_tunnel' not in have and (b - a) * q.length > 3: RAIL.append((substring(q, a, b, normalized=True), int('is_bridge' in have))); LIGHT.append(c == 'light_rail'); WIRED.append(c == 'standard_gauge' and 'is_passenger' in have and not have & {'is_disused', 'is_abandoned'})
    # a house, its garage and its shed can share one entry: each stands on its own, the first under the entry's own number (that is what sydney_lots.py looked at). Then the roofs only the photos know (sydney_roofs.py)
    more = [(i, p) for i, g_ in enumerate(BT) if g_.geom_type != 'Polygon' for p in shapely.get_parts(g_)[1:] if p.geom_type == 'Polygon']; BT = np.array([g_ if g_.geom_type == 'Polygon' else shapely.get_parts(g_)[0] for g_ in BT], object)
    with Pool(1) as p: row = p.apply(rows, (BT, BD))      # on its own: the lots take 2 GB that would stay with every worker
    more += [(k, p) for k, v in row.items() for p in v[1:]]; BT[list(row)] = np.array([v[0] for v in row.values()], object)
    # No building stands in a street. One that does is cut open along it; what only the photos know is none where it lies on a street, a bridge or a railway by a fifth, or where the map has a beach, water, a court, a car park, a park or a building site: there it was sand, boats, a cover or bare ground more often than a roof
    # shortcut: a building that really spans its street has a gap there, not an arch; draw arches when a place known for one needs it
    way = shapely.buffer(np.array(EL, object), [max(e[6], e[7]) + .6 for e in E], cap_style='flat'); flat = np.array([not e[5] for e in E]); i, j = ET.query(BT, predicate='intersects'); ok = flat[j]; i, j = i[ok], j[ok]; l = np.bincount(i, shapely.length(shapely.intersection(BT[i], np.array(EL, object)[j])), len(BT)); cut = np.nonzero(l > 4)[0]
    for k in cut:
        q = sorted((p for p in shapely.get_parts(shapely.difference(BT[k], shapely.union_all(way[j[i == k]]))) if p.area > 20), key=lambda p: -p.area); BT[k] = q[0] if q else shapely.Point(0, 0).buffer(.01); more += [(k, p) for p in q[1:]]
    f = f'{SRC}/hi/roofs.pkl'; q = np.array(pickle.load(open(f, 'rb')) if os.path.exists(f) else [], object); hard = np.r_[way, shapely.buffer(np.array([g_ for g_, _ in RAIL], object), 1.8, cap_style='flat')]; i, j = shapely.STRtree(hard).query(q, predicate='intersects'); on = np.bincount(i, shapely.area(shapely.intersection(q[i], hard[j])), len(q)) > .2 * shapely.area(q); bare = np.r_[WG, LG[[u[0] in ('beach', 'sand', 'pitch', 'track', 'playground', 'recreation_ground', 'golf_course', 'bunker', 'parking', 'park', 'garden', 'grass', 'cemetery', 'construction') for u in LU]]]; on[np.unique(shapely.STRtree(bare).query(shapely.centroid(q), predicate='intersects')[0])] = True; seen = list(q[~on]); log('buildings cut by a street', len(cut), 'roofs that were none', len(q) - len(seen))
    new = np.array([p for _, p in more] + seen, object); BT = np.concatenate([BT, new]); BD = {k: np.r_[v, np.array([v[i] for i, _ in more] + [None] * len(seen), object)] for k, v in BD.items()}; BA = shapely.STRtree(BT); log('buildings', len(BT), 'parts of others', len(more), 'from photos', len(seen))
    # where a street crosses the line on a bridge, or the line a street: x, z and the height of the street. The terrain model is too coarse to show cuttings and banks
    def cross(rail, road):
        out = []; a, b = shapely.STRtree([EL[i] for i in road]).query(rail, predicate='intersects')
        for i, j in zip(a, b):
            q = E[road[j]][10]; out += [(*p, q[np.argmin(np.hypot(q[:, 0] - p[0], q[:, 1] - p[1])), 2]) for p in shapely.get_coordinates(shapely.intersection(rail[i], EL[road[j]]))]
        return np.array(out)
    DIG = cross([g_ for g_, br in RAIL if not br], [i for i, e in enumerate(E) if e[5]]); flat = [i for i, e in enumerate(E) if not e[5]]; LIFT = cross([g_ for g_, br in RAIL if br], flat); RH, q = sydney_rail.heights(RAIL, LIGHT, hgt, DIG, LIFT, cross([g_ for g_, br in RAIL if not br], flat)); log('rails: steepest %.1f %%' % q['steepest'], 'share steeper than wanted %.2f %%' % (q['over'] * 100), 'deepest cut and highest bank', *np.round(np.percentile(q['land'], [.5, 99.5]), 1))
    t, g = table('infrastructure', ['class', 'source_tags'], filters=[('class', '=', 'bus_stop')]); g2 = shapely.get_coordinates(g[shapely.get_type_id(g) == 0]); STOP = [(*p, 1 if dict(s or []).get('shelter') == 'yes' else 0) for p, s in zip(g2, [s for s, q in zip(t['source_tags'].to_pylist(), g) if shapely.get_type_id(q) == 0])]
    STN = sydney_stations.read(table, RAIL, WIRED, lambda i, c: sydney_rail.at(RAIL[i][0], RH[i], c), lambda c: hgt(c[:, 0], c[:, 1]), BD, BT, BA, lambda p: any(E[i][0] < 13 and shapely.distance(EL[i], p) < max(E[i][6:8]) + .6 for i in ET.query(p, predicate='dwithin', distance=14)), DIG); PLT = shapely.STRtree([p for p, *_ in STN['plat']]); FTT = shapely.STRtree([p for p, _ in STN['foot']]); log('stations:', {k: len(v) for k, v in STN.items() if k not in ('L', 'RT')})
    # what sydney_lots.py found, and the footpaths and park paths of the map
    global H, POOL, POOLT, LG_, WAY, WAYT, ISLE; H, POOL, S = pickle.load(open(f'{SRC}/hi/facts.pkl', 'rb')) if os.path.exists(f'{SRC}/hi/facts.pkl') else ({}, [], {}); [H.pop(k, None) for k in row]; LG_ = [r for _, r in pickle.load(open(f'{SRC}/hi/lots.pkl', 'rb')) if len(r) > 3] if H else []; POOLT = shapely.STRtree([shapely.Point(p[:2]) for p in POOL]) if POOL else None; seen = 0
    WIDE = widths(E, S, LG_); j = json.load(open(f'{WORK}/rings.json')); ring = {int(k): v for k, v in j['streets'].items()}; ISLE = np.full((len(j['rings']), 4), 0.); ISLE[:, :3] = j['rings']      # roundabouts: a lane or two round an island
    for i, e in enumerate(E):
        k, F_, B_, v, ni, br, wl, wr, pk = e[:9]; l, r, pl, pr = S.get(i, (None,) * 4); rnd = np.random.default_rng(i); new = list(WIDE[i]) if not br else [wl, wr]; seen += l is not None
        if k in (9, 10, 11) and not br: lane = 3.1 if k > 9 else 3.2; used = (F_ * lane, B_ * lane) if B_ else (F_ * lane / 2,) * 2; pk = sum(int(w - u > 1.75 and (pk >> s & 1 or rnd.random() < .7)) << s for s, (w, u) in enumerate(zip(new, used)))
        if i in ring and not br: r = ISLE[ring[i], 2]; w = [5.4, 8.6, 12][min(F_, 3) - 1]; new = [w / 2, max(min(w / 2, r - 1.7), r * .3)]; pk = 0; e = (*e[:3], min(e[3], round(3.6 * math.sqrt(2.6 * r))), *e[4:]); ISLE[ring[i], 3] = max(ISLE[ring[i], 3], new[1])
        # nothing to be seen under trees: the kind of footpath such streets have
        paths = [0 if p == (0, 0) or k < 4 or br or i in ring and d else 1 + min(31, round(p[0] * 4)) + (max(4, min(12, round(p[1] * 4))) << 5) if p else (1 + 3 + (7 << 5) if k < 9 else 1 + 7 + (5 << 5) if k < 12 and rnd.random() < .7 else 0) for d, p in enumerate((pl, pr))]; E[i] = (*e[:5], int(bool(br)) | (i in ring) << 1, *new, pk, *e[9:11], *paths, wl - new[0], wr - new[1])
    kc = {'footway': 0, 'path': 1, 'cycleway': 2, 'pedestrian': 3, 'steps': 4}; t, g = table('segment', ['class', 'subclass', 'road_flags'], filters=[('class', 'in', list(kc))]); WAY = []; W2 = {}
    for c, s, f, q in zip(t['class'].to_pylist(), t['subclass'].to_pylist(), t['road_flags'].to_pylist(), g):
        if q.geom_type != 'LineString' or s in ('sidewalk', 'crosswalk') or q.length < 6 or any(v in ('is_tunnel', 'is_bridge', 'is_indoor') for r in f or [] for v in r['values'] or []): continue
        p = shapely.get_coordinates(q.interpolate(np.linspace(0, q.length, max(3, int(q.length / 4))))); near = sum(ET.query_nearest(shapely.Point(a), max_distance=11, all_matches=False).size > 0 for a in p)
        if near < .6 * len(p): WAY.append((kc[c], q.simplify(.25)))      # one that runs along a street is its footpath, and drawn with it
    WAYT = shapely.STRtree([q for _, q in WAY]); log('read', len(H), 'houses known', seen, 'kerbs seen', len(WAY), 'paths')

def rects(p):
    """A house as one to three boxes that share a direction: (cx, cz, yaw, w, d), the biggest first."""
    m = shapely.minimum_rotated_rectangle(p); c = shapely.get_coordinates(m)
    if len(c) < 5: return []
    u = c[1] - c[0]; v = c[2] - c[1]
    if np.hypot(*u) < np.hypot(*v): u, v = v, -u
    L = np.hypot(*u); u = u / L; q = shapely.get_coordinates(p.exterior)[:-1]; R = np.column_stack([u, [-u[1], u[0]]]); q = q @ R; ang = math.atan2(u[1], u[0])
    lo, hi = q.min(0), q.max(0); area = p.area; back = lambda a, b, c, d: ((np.array([(a + c) / 2, (b + d) / 2]) @ R.T), c - a, d - b)
    if area > .86 * np.prod(hi - lo) or len(q) < 5: s = math.sqrt(area / np.prod(hi - lo)); m = (lo + hi) / 2; e = (hi - lo) * s / 2; o = [back(*(m - e), *(m + e))]
    else:
        gx, gz = (np.unique(np.round(q[:, i] / .7) * .7) for i in (0, 1))
        if len(gx) > 14: gx = np.linspace(lo[0], hi[0], 14)
        if len(gz) > 14: gz = np.linspace(lo[1], hi[1], 14)
        cx, cz = (gx[1:] + gx[:-1]) / 2, (gz[1:] + gz[:-1]) / 2; M = shapely.contains_xy(shapely.Polygon(q), *np.meshgrid(cx, cz)); A = np.outer(np.diff(gz), np.diff(gx)); o = []; left = M * A; bad = (~M) * A; nz, nx = M.shape; used = []
        for _ in range(3):
            S, N = (np.pad(np.cumsum(np.cumsum(a, 0), 1), ((1, 0), (1, 0))) for a in (left, bad)); i0, i1 = np.triu_indices(nz + 1, 1); j0, j1 = np.triu_indices(nx + 1, 1); f = lambda a: a[i1][:, j1] - a[i0][:, j1] - a[i1][:, j0] + a[i0][:, j0]
            W, D = gx[j1] - gx[j0], gz[i1] - gz[i0]; g = f(S) - 1.6 * f(N) - 50 * ((W[None] < 2.6) | (D[:, None] < 2.6)); k = np.unravel_index(int(g.argmax()), g.shape)
            if g[k] < max(9, .09 * area): break
            r = (gx[j0[k[1]]], gz[i0[k[0]]], gx[j1[k[1]]], gz[i1[k[0]]]); o.append(back(*r)); left[i0[k[0]]:i1[k[0]], j0[k[1]]:j1[k[1]]] = 0
        if not o: m = (lo + hi) / 2; s = math.sqrt(area / np.prod(hi - lo)); e = (hi - lo) * s / 2; o = [back(*(m - e), *(m + e))]
    return [(*c, ang % math.pi, w, d) for c, w, d in o]

TONE = np.array([[int(c[i:i + 2], 16) for i in (0, 2, 4)] for c in '33353a 4a4b4d 5b5956 6b6966 7a7a7a 8b8c8d 9c9a96 aaa7a2 b8b6b1 c6c4be 65493f 744f43 855d4e 957262 90553f 5f7a68'.split()], float)      # ROOF as tile.js paints it
f3 = lambda a: np.concatenate([a.mean(-1, keepdims=True), 1.6 * (a - a.mean(-1, keepdims=True))], -1)
def shade_(c):
    """the colour of a roof in the photo -> as it is painted: less contrast, more colour"""
    if not c: return None
    c = np.array(c, float); m = c.mean(); return [int(np.clip(np.interp(m, [40, 66, 92, 120, 143, 191, 235], [48, 74, 107, 139, 156, 184, 202]) + (v - m) * 1.45, 4, 251)) for v in c]

def two_roofs(rr, h, p, side):
    """a house whose roof changes behind the front rooms: its boxes, cut where the photo shows it, each with the colour of its own roof (0: that of the first)"""
    f = h['L']['f']; t = shapely.get_coordinates(p.exterior) @ f; y = t.max() - h['back'] * np.ptp(t); x, z, a, w, d = rr[0][:5]; D = w if side < 2 else d; m = np.array([x, z]) @ f; l1, l2 = m + D / 2 - y, y - m + D / 2; c = shade_(h['two'][1]); c2 = 32768 | (c[0] >> 3) << 10 | (c[1] >> 3) << 5 | c[2] >> 3; h['col'] = h['two'][0]; o = []
    if l1 > 2.5 and l2 > 2: k = lambda l, q: (x + f[0] * q, z + f[1] * q, a, *((l, d) if side < 2 else (w, l))); o = [(*k(l1, (D - l1) / 2), 0), (*k(l2, -(D - l2) / 2), c2)]
    elif l1 <= 2.5: h['col'] = h['two'][1]; return [(*r[:5], 0) for r in rr]
    else: o = [(*rr[0][:5], 0)]
    return o + [(*r[:5], c2 if np.array(r[:2]) @ f < y else 0) for r in rr[1:]]

def lay(h, r):
    """where a house stands on its block. h: what is known of it, r: its main part (middle, yaw, w, d) -> side: which of its walls faces the street, m: the middle of that wall, f: the way to the street, gap: from the wall to the boundary, line: from there to the kerb"""
    if 'n' not in h: return None
    x, z, a, w, d = r; n = np.array(h['n']); u = np.array([math.cos(a), math.sin(a)]); v = np.array([-u[1], u[0]]); c = [n @ u, -(n @ u), n @ v, -(n @ v)]; s = int(np.argmax(c))
    if c[s] < .72: return None
    f = (u, -u, v, -v)[s]; m = np.array([x, z]) + f * (w if s < 2 else d) / 2; o = np.array(h.get('o', h['mid'])); g = float((o - m) @ f); e = E[h['road']]; q = shapely.get_coordinates(EB[h['road']].interpolate(EB[h['road']].project(shapely.Point(o))))[0]; k = EB[h['road']].project(shapely.Point(o)); t = shapely.get_coordinates(shapely.line_interpolate_point(EB[h['road']], [max(k - 1, 0), min(k + 1, EB[h['road']].length)])); t = t[1] - t[0]; right = t[1] * (q - o)[0] - t[0] * (q - o)[1] > 0
    return dict(side=s, m=m, f=f, gap=g, line=h['kerb'] + e[14 if right else 13]) if -3 < g < 45 else None

def block(b):
    t0 = time.time(); bi, bj = b; X0, Z0 = bi * B, bj * B; box = shapely.box(X0, Z0, X0 + B, Z0 + B); rng = np.random.default_rng((bi + 50) * 100 + bj + 50); names = {}; nm = lambda s: names.setdefault(s, len(names))
    im = np.full((B, B, 3), 0, np.uint8); seen = np.zeros((B, B), bool)
    for i in (0, 1):
        for j in (0, 1):
            f = f'{SRC}/air/{bi * 2 + i}_{bj * 2 + j}.jpg'
            if os.path.exists(f): im[j * 2048:j * 2048 + 2048, i * 2048:i * 2048 + 2048] = np.asarray(Image.open(f).convert('RGB')); seen[j * 2048:j * 2048 + 2048, i * 2048:i * 2048 + 2048] = True
    pic = lambda: Image.new('L', (B, B)); arr = lambda m: np.asarray(m)
    def fill(d, g, v):
        for p in shapely.get_parts(g):
            if p.geom_type == 'Polygon':
                d.polygon([tuple(c) for c in shapely.get_coordinates(p.exterior) - [X0, Z0]], fill=v)
                for r in p.interiors: d.polygon([tuple(c) for c in shapely.get_coordinates(r) - [X0, Z0]], fill=0)
    # --- masks at 1 m: roads, buildings, water, land use
    ei = np.sort(ET.query(box.buffer(32), predicate='intersects')); road = pic(); d = ImageDraw.Draw(road); mid = pic(); dm = ImageDraw.Draw(mid)
    for i in ei:
        e = E[i]; p = [tuple(c) for c in e[10][:, :2] - [X0, Z0]]
        if not e[5] & 1: d.line(p, fill=1, width=max(3, round(e[6] + e[7])), joint='curve')
        if e[0] < 9 and not e[5] & 1: dm.line(p, fill=1, width=4)
    road, mid = arr(road) > 0, arr(mid) > 0
    bidx = BA.query(box.buffer(30), predicate='intersects'); bp = pic(); d = ImageDraw.Draw(bp)
    for i in bidx: fill(d, BT[i], 1)
    for i in PLT.query(box): fill(d, shapely.force_2d(STN['plat'][i][0]), 1)
    built = arr(bp) > 0; wm = pic(); d = ImageDraw.Draw(wm); wi = WA.query(box, predicate='intersects')
    for i in wi: fill(d, WG[i], 1)
    sea = arr(wm) > 0; lu = pic(); d = ImageDraw.Draw(lu); K = {'pitch': 1, 'track': 1, 'playground': 2, 'parking': 3, 'golf_course': 4, 'fairway': 4, 'green': 1, 'tee': 1, 'bunker': 5, 'beach': 5, 'sand': 5, 'railway': 6, 'industrial': 7, 'commercial': 8, 'retail': 9, 'school': 10, 'cemetery': 11, 'wood': 12, 'forest': 12, 'scrub': 12, 'park': 13, 'grass': 13, 'garden': 13, 'recreation_ground': 13, 'residential': 14, 'college': 10, 'university': 10, 'hospital': 10, 'nature_reserve': 13, 'meadow': 13}; order = [14, 7, 8, 9, 10, 11, 13, 4, 12, 6, 3, 5, 2, 1]; by = {}
    for i in LA.query(box, predicate='intersects'):
        k = K.get(LU[i][0]) or {'park': 13, 'golf': 4, 'recreation': 13, 'forest': 12, 'shrub': 12}.get(LU[i][1])
        if k: by.setdefault(k, []).append(i)
    zone = pic(); dz = ImageDraw.Draw(zone)
    for k in order:
        for i in by.get(k, []): fill(dz if k in (7, 8, 9, 10, 14) else d, LG[i], k)
    lu, zone = arr(lu), arr(zone)
    # --- the photo, brought to one brightness by the colour of the roads in it
    n = np.zeros((B, B, 3), np.float32)
    for i in range(4):
        for j in range(4):
            s = np.s_[j * 1024:j * 1024 + 1024, i * 1024:i * 1024 + 1024]; r = im[s][mid[s] & seen[s]]; r = r[np.ptp(r.astype(int), axis=1) < 40] if len(r) else r; Y = r.mean(1) if len(r) else []; med = np.median(r[Y > np.percentile(Y, 40)], 0) if len(r) > 800 else np.array([125, 126, 124.]); n[s] = im[s] * np.clip(105 / med, .6, 1.5)
    Y = n.mean(2); exg = 2 * n[..., 1] - n[..., 0] - n[..., 2]; rb = n[..., 0] - n[..., 2]; sY = nd.uniform_filter(Y, 5); rough = nd.uniform_filter(abs(Y - sY), 5); sg = nd.uniform_filter(exg, 3)
    free = ~(road | built) & seen; leaf = lambda sg, sY, rough: (sg > 7) & (sY < 84) & (rough > 4.5) | (sg > 3) & (sY < 50) & (rough > 5); leafy = leaf(sg, sY, rough); m = im.astype(np.float32); v = m.mean(2); u = nd.uniform_filter(v, 5); leafy |= leaf(nd.uniform_filter(2 * m[..., 1] - m[..., 0] - m[..., 2], 3), u, nd.uniform_filter(abs(v - u), 5)); del m, v, u; leafy &= ~built & seen & ~sea; lawn = (sg > 9) & ~leafy; dry = (rb > 13) & ~leafy & ~lawn
    cov8 = lambda m: m.reshape(512, 8, 512, 8).mean((1, 3)); w = cov8(free.astype(np.float32)) + 1e-4; fr = lambda m: nd.uniform_filter(cov8((m & free).astype(np.float32)), 1) / w; fl, fg, fd = fr(leafy), fr(lawn), fr(dry); shade = fr((Y < 52) & ~leafy)
    deep = nd.uniform_filter(fl, 9) > .8; cov = np.where((fl > .72) & deep, LITTER, np.where(fg + fl * .8 > .36, GRASS, np.where(fd > .5, DRY, PAVED))); thin = w < .12; z8 = zone[4::8, 4::8]; cov[thin] = np.where(np.isin(z8[thin], (7, 8, 9)), PAVED, GRASS); cov[(shade > .6) & (cov == PAVED) & ~np.isin(z8, (7, 8, 9))] = GRASS; cov = np.where(nd.uniform_filter((cov == PAVED).astype(np.float32), 3) < .2, np.where(cov == PAVED, GRASS, cov), cov)
    un = ~seen[4::8, 4::8]; cov[un] = GRASS; cov, z8, cov8 = cov.repeat(2, 0).repeat(2, 1), zone[2::4, 2::4], lambda m: m.reshape(1024, 4, 1024, 4).mean((1, 3))
    # what tools/sydney_green.py read there, to 4 m: every crown, bush and hedge, and the lawns between them. What lies in shade or under a roof is like the nearest that can be seen
    g4 = np.zeros((1024, 1024), np.uint8); tree, bush = [np.zeros((0, 3))], [np.zeros((0, 3))]
    for j in range(8):
        for i in range(8):
            if os.path.exists(p := f'{SRC}/green/{X0 // T + i}_{Z0 // T + j}.npz'): w = np.load(p); g4[j * 128:j * 128 + 128, i * 128:i * 128 + 128] = w['cov']; tree.append(w['tree'] / 10 + [i * T, j * T, 0]); bush.append(w['bush'] / 10 + [i * T, j * T, 0])
    off, (a, c) = nd.distance_transform_edt((g4 == 0) | (g4 > 3), return_indices=True); u = lu[2::4, 2::4]; hard = g4[a, c] == 3; hard &= (u != 4) & (u != 13) | nd.binary_opening(hard, np.ones((3, 3))); k = (off < 4) & (cov != WATER); cov[k] = np.where(hard, PAVED, np.where(g4[a, c] == 2, DRY, GRASS))[k]; tree, bush = np.concatenate(tree), np.concatenate(bush)
    u = u.copy(); wood, _ = nd.label(u == 12); size = np.bincount(wood.ravel()); size[np.unique(np.r_[wood[0], wood[-1], wood[:, 0], wood[:, -1]])] = 1 << 20; u[(wood > 0) & (size[wood] < 1900)] = 13      # a wood under 3 hectares is a clump of trees in a park
    cov[(cov == LITTER) & ~np.isin(u, (0, 12))] = GRASS      # parks, gardens and churchyards are mown under their trees; only bushland has a floor of leaves
    for k, v in ((1, TURF), (3, TAR), (5, SAND), (6, BALLAST)): cov[u == k] = v
    cov[(u == 12) & (cov != SAND)] = LITTER; seaf = cov8(sea.astype(np.float32)); cov[seaf > .5] = WATER
    rl = pic(); d = ImageDraw.Draw(rl); [d.line([tuple(v) for v in shapely.get_coordinates(g_) - [X0, Z0]], fill=1, width=7) for g_, br in RAIL if not br and g_.intersects(box)]; rl = arr(rl) > 0; cov[(cov8(rl.astype(np.float32)) > .3) & (cov != WATER)] = BALLAST
    # --- trees stand where they are seen; a crown over the road or a roof has its trunk beside it. Bushes: none on the floor of the bush, where the undergrowth grows by rule (js/trees.js)
    at = lambda v: (np.clip(v[:, 1].astype(int), 0, B - 1), np.clip(v[:, 0].astype(int), 0, B - 1)); no = (lu == 1) | sea | rl; solid = nd.distance_transform_edt(~(road | built)); off, (tz, tx) = nd.distance_transform_edt(solid < 1.5, return_indices=True)
    tree = tree[~no[at(tree)] & (off[at(tree)] < tree[:, 2] * 1.3 + 1.5)]; k = off[at(tree)] > 0; tree[k, :2] = np.column_stack([tx[at(tree)], tz[at(tree)]])[k] + .5
    c = at(bush); bush = bush[~no[c] & (solid[c] > .7) & (cov[c[0] // 4, c[1] // 4] != LITTER)]; green = pic(); d = ImageDraw.Draw(green); [d.ellipse((x - r, z - r, x + r, z + r), fill=1) for x, z, r in tree.tolist()]; green = arr(green) > 0
    # --- terrain
    g = np.arange(-1, 258) * 16.; gx, gz = np.meshgrid(X0 + g, Z0 + g); raw = hgt(gx, gz); hole = hgt(gx, gz, np.isnan(DEM).astype(np.float32)); wet = nd.uniform_filter(sea.astype(np.float32), 9); ws = np.zeros((259, 259)); ws[1:-1, 1:-1] = wet[np.minimum(np.arange(257) * 16, B - 1)][:, np.minimum(np.arange(257) * 16, B - 1)]; ws[0], ws[-1], ws[:, 0], ws[:, -1] = ws[1], ws[-2], ws[:, 1], ws[:, -2]
    tide = TIDE[np.clip((gz - AREA[1]) // 16, 0, len(TIDE) - 1).astype(int), np.clip((gx - AREA[0]) // 16, 0, TIDE.shape[1] - 1).astype(int)]; raw = np.where((ws > .5) & ((raw < 1.6) | tide) | (hole > .5), -3 * np.maximum(ws, hole > .5), np.where((raw < .35) & (ws > .08), -3 * np.maximum(ws, .4), raw)); hh = np.round(raw[1:-1, 1:-1] * 10).astype(int)
    # --- buildings
    lines = [EB[i] for i in ei if E[i][0] < 13 and not E[i][5] & 1]; lt = shapely.STRtree(lines) if lines else None; houses, blocks = [], []
    polys = [(i, p) for i in bidx for p in shapely.get_parts(BT[i])[:1] if p.geom_type == 'Polygon']; cen = shapely.get_coordinates(shapely.centroid(np.array([p for _, p in polys], object))) if polys else np.zeros((0, 2)); area = np.array([p.area for _, p in polys]); touch = np.zeros(len(polys), int); geo = np.array([p for _, p in polys], object)
    if len(polys): a, b2 = shapely.STRtree(geo).query(geo, predicate='dwithin', distance=.35); m = (a != b2) & (area[a] > 40) & (area[b2] > 40); np.add.at(touch, a[m], 1); nr = lt.query_nearest(shapely.points(cen), return_distance=True, all_matches=False) if lt else None; nrl = np.zeros(len(polys), int); nrd = np.full(len(polys), 99.); (nrl.__setitem__(nr[0][0], nr[0][1]), nrd.__setitem__(nr[0][0], nr[1])) if nr else None
    def tone(p):
        q = shapely.get_coordinates(p.exterior) - [X0, Z0]; a = np.maximum(np.floor(q.min(0)).astype(int), 0); e = np.minimum(np.ceil(q.max(0)).astype(int) + 1, B)
        if (e - a).min() < 3: return 4
        m = Image.new('L', tuple(e - a)); ImageDraw.Draw(m).polygon([tuple(v) for v in q - a], fill=1); c = n[a[1]:e[1], a[0]:e[0]][arr(m) > 0]
        if len(c) < 8 or not c.any(): return int(rng.choice([2, 3, 4, 11, 12]))
        y = c.mean(1); c = c[(y >= np.percentile(y, 35)) & (y <= np.percentile(y, 90))]; c = np.median(c, 0); f = lambda a: np.concatenate([a.mean(-1, keepdims=True), 2.2 * (a - a.mean(-1, keepdims=True))], -1); return int(((f(ROOF) - f(c)) ** 2).sum(1).argmin())
    for j, (i, p) in enumerate(polys):
        x, z = cen[j]; A = area[j]; c = BD['class'][i]; sub = BD['subtype'][i]; h = BD['height'][i]; fl = BD['num_floors'][i]; own = X0 <= x < X0 + B and Z0 <= z < Z0 + B
        if not own or A < 17 or CORE[0] - 1 < x < CORE[2] + 1 and CORE[1] - 1 < z < CORE[3] + 1: continue
        px, pz = min(B - 1, int(x - X0)), min(B - 1, int(z - Z0)); zn = zone[pz, px]
        if sea[pz, px] and hgt([x], [z])[0] < .3 or int(i) in STN['skip']: continue
        plain = c is None or c in HOUSE; home = c in HOUSE or plain and sub in (None, 'residential') and A < 520 and (h or 0) < 9.6 and (fl or 1) < 3 and zn not in (7, 8, 9)
        flats = c == 'apartments' or (fl or 0) > 2 or (h or 0) > 9.6 or A > 420; lived = c in (None, 'residential', 'apartments', 'dormitory') and sub in (None, 'residential') and A < 700 and (h or 0) < 13 and (fl or 1) < 4 and zn not in (7, 8, 9)
        if not home and lived and (H.get(int(i), {}).get('form') in (0, 1) or not flats): home = True      # its photo shows a pitched roof
        if c in SMALL or A < 46 and home and not touch[j]: kind = 2
        elif home and flats and c not in HOUSE and (c is not None or A > 420): kind = 3
        elif home and touch[j] and A < 210 and (c == 'terrace' or shapely.minimum_rotated_rectangle(p).area > 0): m = shapely.get_coordinates(shapely.minimum_rotated_rectangle(p)); kind = 1 if len(m) > 4 and min(np.hypot(*(m[1] - m[0])), np.hypot(*(m[2] - m[1]))) < 8.5 and c not in ('detached',) else 0
        else: kind = 0
        if home or c in SMALL:
            rr = rects(p)
            if not rr: continue
            two = (3 if (fl or 0) > 2 or (h or 0) > 9 or not fl and not h and rng.random() < .5 else 2) if kind == 3 else 2 if (fl or 0) >= 2 or (h or 0) > 6.3 or kind == 1 and rng.random() < .55 and not h else 1; hf = H.get(int(i), {}); col = shade_(hf.get('col')); roof = int(((f3(TONE) - f3(np.array(col, float))) ** 2).sum(1).argmin()) if col else tone(p); front = 0; fd = 63
            if nrd[j] < 60:
                q = shapely.get_coordinates(lines[nrl[j]].interpolate(lines[nrl[j]].project(shapely.Point(rr[0][:2] if len(rr[0]) == 5 else rr[0][0]))))[0]; v = q - np.array(rr[0][:2]); a = rr[0][2]; u = (v[0] * math.cos(a) + v[1] * math.sin(a), -v[0] * math.sin(a) + v[1] * math.cos(a)); ew, ed = rr[0][3] / 2, rr[0][4] / 2; s = 0 if abs(u[0]) / max(ew, 1) > abs(u[1]) / max(ed, 1) and u[0] > 0 else 1 if abs(u[0]) / max(ew, 1) > abs(u[1]) / max(ed, 1) else 2 if u[1] > 0 else 3
                gap = (abs(u[0]) - ew) if s < 2 else (abs(u[1]) - ed); front = s; fd = int(np.clip(gap * 1.5, 0, 63))
                L = lay(hf, rr[0]) if kind != 2 else None
                if L: front, fd = L['side'], int(np.clip((L['gap'] + 4) * 1.5, 0, 63)); hf['L'] = L
            shape = BD['roof_shape'][i]; rf = hf['form'] if 'form' in hf and kind != 2 else 1 if shape in ('gabled', 'half-hipped') else 0 if shape in ('hipped',) else 2 if shape in ('flat', 'skillion') else (1 if rng.random() < (.8 if kind == 1 else .28 if roof > 9 else .4) else 0) if kind != 2 else (1 if rng.random() < .55 else 2)
            rr = two_roofs(rr, hf, p, front) if hf.get('L') and 'back' in hf and kind < 2 else [(*r[:5], 0) for r in (rr if kind != 2 else rr[:1])]
            for u, (rx, rz, a, w, dd, c2) in enumerate(rr): houses.append((x, z, j, u, rx, rz, a, w, dd, two | kind << 2 | (u > 0) << 4 | (0 if c2 else rf) << 5, c2 if u else roof, front | fd << 2, int(i)))
        else:
            q = p.simplify(.35, preserve_topology=True); q = shapely.get_coordinates(shapely.orient_polygons(q, exterior_cw=False).exterior)[:-1] if q.geom_type == 'Polygon' else None
            if q is None or len(q) < 3: continue
            q = np.round(q * 10).astype(int); q = q[np.r_[True, np.any(np.diff(q, axis=0) != 0, axis=1)]]
            if len(q) < 3: continue
            hh_ = h or (fl * 3.3 + 1 if fl else 0); near = nrd[j] < 30
            if c in ('roof', 'canopy'): st, hh_ = 9, hh_ or 4.5
            elif c in ('industrial', 'warehouse', 'hangar', 'factory', 'supermarket', 'stadium', 'grandstand', 'sports_hall', 'sports_centre', 'barn') or c is None and zn == 7 or c is None and A > 1500 and (hh_ or 0) < 13 and zn != 10: st, hh_ = 7, hh_ or 8
            elif c in ('church', 'cathedral', 'chapel', 'temple', 'mosque'): st, hh_ = 2 if rng.random() < .4 else 3, hh_ or 9
            elif c in ('apartments', 'residential', 'dormitory', 'hotel') or c is None and zn in (0, 14, 13) and (hh_ or 0) > 7: hh_ = hh_ or 9.6; st = 11 if hh_ < 14 else 5
            elif c in ('retail', 'commercial', 'office', 'kiosk', 'mixed_use') or zn in (8, 9): hh_ = hh_ or (7.2 if A < 500 else 6); st = (12 if near and A < 1800 else 7 if A > 1800 else 4) if hh_ < 13 else 1 if hh_ < 40 and rng.random() < .55 else 0 if rng.random() < .55 else 1
            elif c in ('school', 'college', 'university', 'kindergarten', 'hospital', 'civic', 'public', 'government', 'fire_station') or zn == 10: st, hh_ = 3 if rng.random() < .7 else 4, hh_ or 7
            else: hh_ = hh_ or (4 if A < 300 else 6.5); st = 4 if rng.random() < .5 else 3
            if touch[j] and near and st in (3, 4) and hh_ < 13 and A < 700: st = 12          # a row along the street: shops
            blocks.append((x, z, q, round(max(2.6, min(hh_, 260)) * 2), st, tone(p), i))
    # --- shops: names from the open places data, on the wall that faces the road
    shops = []; bg = shapely.STRtree([shapely.Polygon(q[2] / 10) for q in blocks]) if blocks else None; pi = [i for i in shapely.STRtree(PG).query(box) if PL[i][1] in SHOPS and PL[i][0] and (PL[i][2] or 0) > .55] if bg is not None and lines else []; slots = {}
    for i in pi:
        p = shapely.get_coordinates(PG[i])[0]; k = bg.query_nearest(PG[i], max_distance=9, all_matches=False)
        if not len(k): continue
        k = int(k[0]); q = blocks[k][2] / 10
        if blocks[k][4] == 9: continue
        best = None
        for a, b_ in zip(q, np.roll(q, -1, 0)):
            l = np.hypot(*(b_ - a))
            if l < 3.2: continue
            u = (b_ - a) / l; no = np.array([u[1], -u[0]]); s = np.clip((p - a) @ u, 1.6, l - 1.6); f = a + u * s; o2 = lt.query_nearest(shapely.Point(f + no * 7), max_distance=13, return_distance=True, all_matches=False)
            if not len(o2[0]): continue
            dr = o2[1][0] + np.hypot(*(p - f)) * .5
            if best is None or dr < best[0]: best = (dr, tuple(a), a, u, no, l, s)
        if best: slots.setdefault((k, best[1]), []).append((best[6], i, best))
    for (k, _), v in slots.items():
        l, a, u, no = v[0][2][5], *v[0][2][2:5]; m = max(1, int(l / 4.6)); v = sorted(v, key=lambda q: -PL[q[1]][2])[:m]; v.sort(key=lambda q: q[0]); m = max(len(v), min(m, max(1, round(l / 6.5)))); w = l / m; free_ = list(range(m)); 
        for s, i, _ in v: c = min(free_, key=lambda f: abs((f + .5) * w - s)); free_.remove(c); f = a + u * (c + .5) * w; shops.append((*f, math.atan2(no[0], no[1]) % 6.2832, min(w, 24), nm(PL[i][0][:34]), SHOPS[PL[i][1]]))
    # --- rails above ground, and bus stops
    rails = []
    for (g_, br), wired, tram, sh in zip(RAIL, WIRED, LIGHT, RH):
        if not g_.intersects(box): continue
        for q in shapely.get_parts(g_.intersection(box).difference(shapely.box(*CORE))):
            if q.geom_type == 'LineString' and q.length > 4:
                c2 = shapely.get_coordinates(q.segmentize(24)); u = [np.floor(c2[:, k] / T) for k in (0, 1)]
                cut = sorted({(i, 0.) for i in range(len(c2))} | {(i, float((T * m - c2[i, k]) / (c2[i + 1, k] - c2[i, k]))) for k in (0, 1) for i in range(len(c2) - 1) if u[k][i] != u[k][i + 1] for m in [max(u[k][i], u[k][i + 1])]}); c2 = np.array([c2[i] if f == 0 else c2[i] + (c2[i + 1] - c2[i]) * f for i, f in cut])      # a point where it leaves a square
                rails.append((np.column_stack([c2, sydney_rail.at(g_, sh, c2)]), br + 4 * wired + 8 * tram))
    # --- the lines of the blocks, behind the front of the house; and drives whose kerb lies in the next square
    cut, stubs = [], {}; best = {}
    for i in bidx:      # a drive that several houses of one block were found to share belongs to the one it leads to
        h = H.get(int(i), {})
        if 'drive' in h and h.get('L') and h.get('lot') is not None: best.setdefault(h['lot'], []).append((h['L']['gap'] + h['L']['line'], h))
    for v in best.values():
        v.sort(key=lambda q: q[0]); kept = []
        for _, h in v:
            a = np.array(h['o']) + np.array([-h['n'][1], h['n'][0]]) * h['drive'][0]
            if any(np.hypot(*(a - k)) < 4 for k in kept): del h['drive']; h['dark'] = 0
            else: kept.append(a)
    for i in bidx:
        h = H.get(int(i)); p = shapely.get_parts(BT[i])[0]
        if not h or 'n' not in h or p.area < 46: continue
        r = rects(p); L = h.get('L') or r and lay(h, r[0])
        if not L: continue
        f = L['f']; side = np.array([-f[1], f[0]]); q = L['m'] - f * .8
        if h.get('lot') is not None:
            g = shapely.Polygon(LG_[h['lot']])
            if g.area < 4000: cut.append(g.exterior.difference(shapely.Polygon([q - side * 90, q + side * 90, q + side * 90 + f * 90, q - side * 90 + f * 90])))
        if 'drive' in h and L['line'] + L['gap'] > 2:
            u = np.array([-h['n'][1], h['n'][0]]); a = np.array(h['o']) + u * h['drive'][0]; a = L['m'] + side * ((a - L['m']) @ side); e = a + f * (L['line'] + L['gap']); ka, ke = np.floor(a / T), np.floor(e / T)
            if (ka != ke).any(): k = max(((ke[c] + (f[c] < 0)) * T - a[c]) / f[c] for c in (0, 1) if ka[c] != ke[c]); a = a + f * k; c = (int(ke[0] - X0 / T), int(ke[1] - Z0 / T)); stubs.setdefault(c, []).append((*a, math.atan2(f[0], f[1]) % 6.2832, L['line'] + L['gap'] - k, min(6, max(2.5, h['drive'][1])))) if L['line'] + L['gap'] - k > .3 else None
    fences = {}
    if cut:
        g = shapely.union_all(shapely.set_precision(np.array(cut, object), .1), grid_size=.1); g = shapely.line_merge(g) if g.geom_type == 'MultiLineString' else g
        for l in shapely.get_parts(shapely.simplify(g, .35)):
            if l.geom_type != 'LineString': continue
            c = shapely.get_coordinates(l)
            for a, e in zip(c, c[1:]):
                m = (a + e) / 2; k = int((m[0] - X0) // T), int((m[1] - Z0) // T)
                if np.hypot(*(e - a)) > 1.2 and 0 <= k[0] < 8 and 0 <= k[1] < 8: fences.setdefault(k, []).append((a, e))
        for v in fences.values(): v.sort(key=lambda s: (int(s[0][0] // 32), s[0][1]))
    # ------------------------------------------------------------------ out: tile by tile
    hs = np.array([(v[0], v[1], v[2], v[3]) for v in houses]).reshape(-1, 4); blobs = []; count = dict.fromkeys(SPEC, 0); size = dict.fromkeys([*SPEC, 'h', 'cov'], 0); elines = {i: EB[i] for i in ei}
    tw = Tw = None; tt = shapely.STRtree(list(elines.values())) if elines else None; eids = list(elines)
    for tj in range(8):
        for ti in range(8):
            x0, z0 = X0 + ti * T, Z0 + tj * T; t = {k: [] for k in SPEC}; inside = AREA[0] <= x0 < AREA[2] and AREA[1] <= z0 < AREA[3] and not (CORE[0] <= x0 and x0 + T <= CORE[2] and CORE[1] <= z0 and z0 + T <= CORE[3])
            if not inside: blobs.append(b''); continue
            t['h'] = hh[tj * 32:tj * 32 + 33, ti * 32:ti * 32 + 33]; t['cov'] = cov[tj * 128:tj * 128 + 128, ti * 128:ti * 128 + 128].copy(); t['look'] = 0; dm_ = lambda v, o: int(round((v - o) * 10))
            for u in sorted(tt.query(shapely.box(x0 - 30, z0 - 30, x0 + T + 30, z0 + T + 30), predicate='intersects')) if tt else []:
                i = eids[u]; k, F, Bk, v, ni, br, wl, wr, pk, sig, p, pl, pr = E[i][:13]; t['edge'].append((k, F, Bk, v, nm(NAMES[ni]), br, round(wl * 10), round(wr * 10), pk, sig, len(p), i, pl, pr)); t['pt'] += [(round((a - x0) * 50), round((c - z0) * 50), round(y * 100), round(b * 250)) for a, c, y, b in p]
            t['isle'] = [(dm_(x, x0), dm_(z, z0), round((r - w) * 10), int(r - w < 1.9)) for x, z, r, w in ISLE if w and x0 - 40 - r < x < x0 + T + 40 + r and z0 - 40 - r < z < z0 + T + 40 + r]
            for v in sorted((houses[i] for i in np.nonzero((hs[:, 0] >= x0) & (hs[:, 0] < x0 + T) & (hs[:, 1] >= z0) & (hs[:, 1] < z0 + T))[0]), key=lambda v: (int((v[0] - x0) // 32), v[1] if int((v[0] - x0) // 32) % 2 else -v[1], v[2], v[3])): 
                t['house'].append((dm_(v[4], x0), dm_(v[5], z0), round(v[6] / math.pi * 256) % 256, round(v[7] * 5), round(v[8] * 5), v[9], v[10], v[11]))
                if v[3]: continue
                h = H.get(v[12], {}); L = h.get('L'); c = shade_(h.get('col')); row = [(c[0] >> 3) << 10 | (c[1] >> 3) << 5 | c[2] >> 3 if c else 0, 0, 0, 0, 0, 0, 0]
                if L:
                    side = np.array([-L['f'][1], L['f'][0]]); u = np.array([-h['n'][1], h['n'][0]]); mid = np.array(h['mid']); row[4] = max(1, round(L['line'] * 10)); row[5:7] = sorted(round(float((mid + u * k * h['wide'] / 2 - L['m']) @ side) * 10) for k in (-1, 1)); row[1] = int(h.get('dark', 1) < .6)
                    if h.get('num'): row[2:4] = h['num'], nm(h['street'] or '')
                    if 'drive' in h and L['line'] + L['gap'] > 2:
                        a, w = h['drive']; c = float((np.array(h['o']) + u * a - L['m']) @ side)
                        if abs(c) < 15.8: row[1] = 2 + (round((c + 16) * 4) | min(15, round(w * 2)) << 7)
                if 'sun' in h and not v[9] >> 2 & 3 == 2:
                    sx, sz, su, sv, _ = h['sun']; p = np.array([sx, sz]) - h['shift'] - v[4:6]; ca, sa = math.cos(v[6]), math.sin(v[6]); f, r = p @ [ca, sa], p @ [-sa, ca]; f, r = (f, r) if v[7] >= v[8] else (r, -f); t['sun'].append((len(t['fact']), *(round(k * 10) for k in (f, r, su, sv))))
                t['fact'].append(row)
            t['pool'] = [(dm_(p[0], x0), dm_(p[1], z0), round(p[2] / math.pi * 256) % 256, round(p[3] * 10), round(p[4] * 10)) for p in (POOL[i] for i in (np.sort(POOLT.query(shapely.box(x0, z0, x0 + T - .01, z0 + T - .01))) if POOLT else []))]
            t['fen'] = [(dm_(a[0], x0), dm_(a[1], z0), dm_(c[0], a[0]), dm_(c[1], a[1])) for a, c in fences.get((ti, tj), []) if not len(PLT.query(shapely.LineString([a, c]), predicate='intersects'))]; t['stub'] = [(dm_(x, x0), dm_(z, z0), round(y / 6.2832 * 256) % 256, round(l * 10), round(w * 10)) for x, z, y, l, w in stubs.get((ti, tj), [])]
            for q in (WAYT.query(shapely.box(x0, z0, x0 + T, z0 + T), predicate='intersects') if WAYT else []):
                for r in shapely.get_parts(shapely.intersection(WAY[q][1], shapely.box(x0, z0, x0 + T, z0 + T))):
                    if r.geom_type == 'LineString' and r.length > 1.5: c = shapely.get_coordinates(r); t['path'].append((WAY[q][0], len(c))); t['ppt'] += [(dm_(a, x0), dm_(e, z0)) for a, e in c]
            for x, z, q, h, st, rf, i in blocks:
                if not (x0 <= x < x0 + T and z0 <= z < z0 + T): continue
                y = STN['lift'].get(int(i)); st = st if y is None else 1 if y < 0 else 3 if hh_ < 9 else st; y = 0 if y is None else round(abs(y) * 20) * 2 + 1 + (y < 0)      # odd: stands on a platform, even: on legs over the line
                tri = earcut.triangulate_int32(q.astype(np.int32), np.array([len(q)], np.uint32)); t['block'].append((h, st, rf, len(q), len(tri) // 3, y)); t['bpt'] += [(a - round(x0 * 10), c - round(z0 * 10)) for a, c in q.tolist()]; t['tri'] += [(int(a),) for a in tri]
            for k, v in (('tree', tree), ('bush', bush)): v = v - [x0 - X0, z0 - Z0, 0]; v = v[((v[:, :2] >= 0) & (v[:, :2] < T)).all(1)]; v = v[np.lexsort((v[:, 1], v[:, 0] // 16))]; t[k] = np.floor(v * [4, 4, 5] + [0, 0, .5]).astype(int).tolist()      # quarter metres, and the radius in steps of 20 cm
            t['shop'] = [(dm_(a, x0), dm_(c, z0), round(y / 6.2832 * 256) % 256, round(w * 5), i, k) for a, c, y, w, i, k in shops if x0 <= a < x0 + T and z0 <= c < z0 + T]
            for p, br in rails:
                m = (p[:-1, :2] + p[1:, :2]) / 2 - [x0, z0]; k = np.where(((m >= 0) & (m <= T)).all(1), 1, np.where(((m > -40) & (m < T + 40)).all(1), 2, 0))      # 1 in this square, 2 beside it: only shapes the land
                for r in np.split(np.arange(len(k)), np.nonzero(np.diff(k))[0] + 1):
                    if k[r[0]]: r = np.append(r, r[-1] + 1); t['rail'].append((len(r), br + 2 * (k[r[0]] == 2))); t['rpt'] += [(dm_(a, x0), dm_(c, z0), round(y * 20)) for a, c, y in p[r]]
            t['stop'] = [(dm_(a, x0), dm_(c, z0), k) for a, c, k in STOP if x0 <= a < x0 + T and z0 <= c < z0 + T]
            sq = shapely.box(x0, z0, x0 + T, z0 + T); inq = lambda v: x0 <= v[0] < x0 + T and z0 <= v[1] < z0 + T; y20 = lambda v: int(round(v * 20))
            for q in PLT.query(sq, predicate='intersects'):
                g_, kind, rim = STN['plat'][q]
                for p in shapely.get_parts(g_.intersection(sq)):
                    if p.geom_type != 'Polygon' or p.area < .5: continue
                    c = shapely.get_coordinates(shapely.orient_polygons(p, exterior_cw=False).exterior, include_z=True)[:-1]; e = np.roll(c, -1, 0); d = e - c; l = np.hypot(d[:, 0], d[:, 1]) + 1e-9; m = shapely.points((c[:, :2] + e[:, :2]) / 2 + np.column_stack([d[:, 1], -d[:, 0]]) / l[:, None] * 2.2)
                    line = np.zeros(len(c), int); line[np.unique(STN['RT'].query(m, predicate='dwithin', distance=1.9)[0])] = 1; line[shapely.distance(rim, shapely.points((c[:, :2] + e[:, :2]) / 2)) > .05] = 2      # the edge beside a track, the back, or where the next piece goes on
                    tri = earcut.triangulate_float64(c[:, :2], np.array([len(c)], np.uint32)); t['plat'].append((kind, len(c), len(tri) // 3)); t['plpt'] += [(dm_(a, x0), dm_(b_, z0), y20(y), int(k)) for (a, b_, y), k in zip(c, line)]; t['pltri'] += [(int(a),) for a in tri]
            for q in FTT.query(sq, predicate='intersects'):
                for p in shapely.get_parts(STN['foot'][q][0].intersection(sq)):
                    if p.geom_type == 'LineString' and p.length > .3: c = shapely.get_coordinates(p, include_z=True); t['foot'].append((STN['foot'][q][1], len(c))); t['ftpt'] += [(dm_(a, x0), dm_(b_, z0), y20(y)) for a, b_, y in c]
            t['post'] = [(dm_(a, x0), dm_(c, z0), y20(y), y20(h), round(w / 6.2832 * 256) % 256, round(b_ * 10)) for a, c, y, h, w, b_ in filter(inq, STN['post'])]; t['sign'] = [(dm_(a, x0), dm_(c, z0), y20(y), round(w / 6.2832 * 256) % 256, nm(n_) if n_ else -1) for a, c, y, w, n_ in filter(inq, STN['sign'])]; t['glow'] = [(dm_(a, x0), dm_(c, z0)) for a, c in filter(inq, STN['glow'])]; t['gant'] = [(dm_(a, x0), dm_(c, z0), y20(y), round(w / 6.2832 * 256) % 256, round(b_ * 10)) for a, c, y, w, b_ in filter(inq, STN['gant'])]
            for k in SPEC: count[k] += len(t[k])
            blobs.append(pack(t))
    # the far view: one colour for each 64 m, and the tall buildings as plain boxes
    pal = np.array([[62, 84, 36], [128, 122, 112], [122, 106, 72], [44, 56, 28], [190, 176, 138], [24, 52, 66], [72, 72, 74], [58, 98, 40], [92, 78, 66]], np.float32); q = pal[cov]; f4 = lambda m: m.reshape(1024, 4, 1024, 4).mean((1, 3))[..., None]; rf = np.zeros((B, B), np.uint8); d = Image.fromarray(rf); dd = ImageDraw.Draw(d); [fill(dd, BT[v[6]], int(ROOF[v[5]].mean())) for v in blocks]; [dd.regular_polygon((v[0] - X0, v[1] - Z0, max(3, (v[7] + v[8]) / 3.4)), 4, fill=int(ROOF[v[10]].mean())) for v in houses if not v[3]]; rf = arr(d); q = q * (1 - f4(road)) + 74 * f4(road); a = f4(rf > 0); q = q * (1 - a) + f4(rf); a = f4(green) * .8; q = q * (1 - a) + np.array([40, 54, 26.]) * a; tint = q.reshape(64, 16, 64, 16, 3).mean((1, 3)).astype(np.uint8)
    tall = [(*shapely.get_coordinates(shapely.centroid(BT[v[6]]))[0], *rects(shapely.get_parts(BT[v[6]])[0])[0][-3:], v[3] / 2, v[4], v[5]) for v in blocks if v[3] >= 48]
    if not any(blobs): return b, 0, count, 0, tint, tall
    j = json.dumps({'names': list(names), 'len': [len(v) for v in blobs]}, separators=(',', ':'), ensure_ascii=False).encode(); z = zlib.compressobj(9, zlib.DEFLATED, -15); j = z.compress(j) + z.flush(); data = b'SYD1' + struct.pack('<I', len(j)) + j + b''.join(blobs); open(f'{OUT}/{bi}_{bj}.bin', 'wb').write(data)
    if os.environ.get('SEE'):                                    # a check: photo beside what was read from it
        pal = np.array([[110, 160, 70], [190, 180, 165], [180, 150, 100], [70, 90, 50], [230, 215, 170], [40, 80, 120], [90, 90, 90], [90, 200, 70], [120, 80, 60]], np.uint8); q = pal[np.kron(cov, np.ones((4, 4), int))]; q[road] = 60; q[built] = [200, 90, 60]; v = Image.fromarray(q); dd = ImageDraw.Draw(v); [dd.ellipse([a - r_, c - r_, a + r_, c + r_], outline=(0, 60, 0)) for a, c, r_ in tree.tolist()]; [dd.ellipse([a - r_, c - r_, a + r_, c + r_], outline=(200, 0, 160)) for a, c, r_ in bush.tolist()]; a, c = (int(s) for s in os.environ['SEE'].split(',')); Image.fromarray(np.hstack([n[c:c + 700, a:a + 700].clip(0, 255).astype(np.uint8), np.asarray(v)[c:c + 700, a:a + 700]])).save(f'{WORK}/see.png')
    return b, len(data), count, time.time() - t0, tint, tall

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); load(); want = [tuple(map(int, a.split(','))) for a in sys.argv[4:]] or [(i, j) for i in range(AREA[0] // B, -(-AREA[2] // B)) for j in range(AREA[1] // B, -(-AREA[3] // B))]; want.sort(key=lambda b: abs(b[0]) + abs(b[1])); tot = 0; cnt = {}; nx, nz = (AREA[2] - AREA[0]) // 64, (AREA[3] - AREA[1]) // 64; far = np.zeros((nz, nx, 3), np.uint8); high = []
    gc.freeze()
    with Pool(min(int(os.environ.get('JOBS', 2)), len(want)), maxtasksperchild=3) as p:      # each worker slowly makes its own copy of the 5 GB they share: a fresh one after three blocks
        for b, n, c, s, tint, tall in p.imap_unordered(block, want, chunksize=1):
            tot += n; high += tall; x, z = b[0] * 64 - AREA[0] // 64, b[1] * 64 - AREA[1] // 64; a, e = slice(max(0, z), min(nz, z + 64)), slice(max(0, x), min(nx, x + 64)); far[a, e] = tint[max(0, -z):, max(0, -x):][:a.stop - a.start, :e.stop - e.start]; [cnt.__setitem__(k, cnt.get(k, 0) + v) for k, v in c.items()]; log(b, n // 1024, 'KB', f'{s:.0f}s', {k: v for k, v in c.items() if k in ('edge', 'house', 'block', 'tree', 'shop')})
    if not sys.argv[4:]:                                         # the whole city in one small file: heights each 128 m, colours each 64 m, tall buildings
        gx, gz = np.meshgrid(np.arange(AREA[0], AREA[2] + 1, 128.), np.arange(AREA[1], AREA[3] + 1, 128.)); y = np.round(np.where(hgt(gx, gz, np.isnan(DEM).astype(np.float32)) > .5, -3, hgt(gx, gz, nd.uniform_filter(DEMF, 15))) * 10).astype('<i2'); high = np.round(np.array(high) * [1, 1, 40, 5, 5, 2, 1, 1]).astype('<i2'); z = zlib.compressobj(9, zlib.DEFLATED, -15)
        head = json.dumps({'area': AREA, 'h': y.shape[::-1], 'c': (nx, nz), 'tall': len(high), 'blocks': sorted(f[:-4] for f in os.listdir(OUT) if '_' in f)}).encode().ljust(4096); open(f'{OUT}/world.bin', 'wb').write(z.compress(head + y.tobytes() + high.tobytes() + far.tobytes()) + z.flush())
    log('total MB', tot / 1e6, cnt)
