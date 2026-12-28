"""Greater Sydney, step 2 of 2: one file for each 4 x 4 km, with 8 x 8 tiles of 512 m      python3 sydney_tiles.py <data folder> <work folder> <out folder> [block,block ...]

  Read from the data: roads (sydney_roads.py), buildings, land use, water, shops, rails. Read from the aerial photos (air/<i>_<j>.jpg, 1 m to the pixel): the colour of
  each roof, what covers the ground and where the trees stand. Only those facts are kept, no part of any picture.
  A file: 'SYD1', length of the JSON, JSON {names, len: [bytes of each tile]}, the tiles (deflate-raw). A tile: the columns of SPEC, each as zigzag varints of the steps between rows.
"""
import sys, json, pickle, time, math, zlib, struct, os
from multiprocessing import Pool
import numpy as np, shapely, pyarrow.parquet as pq
from shapely.ops import substring
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from PIL import Image, ImageDraw
import mapbox_earcut as earcut
SRC, WORK, OUT = sys.argv[1:4]; sys.argv[1:3] = [SRC, WORK]
from sydney_roads import hgt, KX, KY, LON0, LAT0, AREA, CORE, H as DEMF, DEM, log
T, B = 512, 4096
ROOF = np.array([[45, 47, 52], [66, 66, 68], [80, 79, 78], [92, 91, 91], [104, 104, 105], [120, 120, 121], [143, 141, 140], [167, 165, 163], [191, 190, 189], [232, 234, 236], [104, 85, 80], [118, 97, 92], [133, 110, 103], [150, 126, 116], [172, 108, 82], [98, 116, 104]], float)
SPEC = dict(edge='k F B v name br wl wr pk sig n id'.split(), pt='x z y'.split(), house='x z yaw w d kind roof front'.split(), block='h style roof n id'.split(), bpt='x z'.split(), tri=['i'], tree='x z kind r'.split(), shop='x z yaw w name kind'.split(), rail='n br'.split(), rpt='x z y'.split(), stop='x z kind'.split())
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

def load():
    global E, NAMES, EB, ET, BD, BT, BA, LU, LG, LA, WG, WA, PL, PG, RAIL, DIG, LIFT, STOP, TIDE
    E, NAMES = pickle.load(open(f'{WORK}/roads.pkl', 'rb')); EL = [shapely.LineString(e[10][:, :2]) for e in E]; ET = shapely.STRtree(EL); EB = EL
    t, BT = table('building', ['class', 'subtype', 'height', 'num_floors', 'roof_shape']); BD = {k: np.array(t[k].to_pylist(), object) for k in ('class', 'subtype', 'height', 'num_floors', 'roof_shape')}; BA = shapely.STRtree(BT)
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
    t, g = table('segment', ['class', 'road_flags', 'level_rules', 'rail_flags'], filters=[('subtype', '=', 'rail')]) if 0 else table('segment', ['class', 'level_rules', 'rail_flags'], filters=[('subtype', '=', 'rail')]); RAIL = []
    for c, f, q in zip(t['class'].to_pylist(), t['rail_flags'].to_pylist(), g):      # one line can be 10 km long, with bridges and tunnels in it
        if c not in ('standard_gauge', 'light_rail') or q.geom_type != 'LineString': continue
        at = sorted({0., 1., *(b for r in f or [] for b in r['between'] or [])})
        for a, b in zip(at, at[1:]):
            have = {v for r in f or [] if not r['between'] or r['between'][0] <= (a + b) / 2 <= r['between'][1] for v in r['values']}
            if 'is_tunnel' not in have and (b - a) * q.length > 3: RAIL.append((substring(q, a, b, normalized=True), int('is_bridge' in have)))
    # where a street crosses the line on a bridge, or the line a street: x, z and the height of the street. The terrain model is too coarse to show cuttings and banks
    def cross(rail, road):
        out = []; a, b = shapely.STRtree([EL[i] for i in road]).query(rail, predicate='intersects')
        for i, j in zip(a, b):
            q = E[road[j]][10]; out += [(*p, q[np.argmin(np.hypot(q[:, 0] - p[0], q[:, 1] - p[1])), 2]) for p in shapely.get_coordinates(shapely.intersection(rail[i], EL[road[j]]))]
        return np.array(out)
    DIG = cross([g_ for g_, br in RAIL if not br], [i for i, e in enumerate(E) if e[5]]); LIFT = cross([g_ for g_, br in RAIL if br], [i for i, e in enumerate(E) if not e[5]])
    t, g = table('infrastructure', ['class', 'source_tags'], filters=[('class', '=', 'bus_stop')]); g2 = shapely.get_coordinates(g[shapely.get_type_id(g) == 0]); STOP = [(*p, 1 if dict(s or []).get('shelter') == 'yes' else 0) for p, s in zip(g2, [s for s, q in zip(t['source_tags'].to_pylist(), g) if shapely.get_type_id(q) == 0])]
    log('read')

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
        if not e[5]: d.line(p, fill=1, width=max(3, round(e[6] + e[7])), joint='curve')
        if e[0] < 9 and not e[5]: dm.line(p, fill=1, width=4)
    road, mid = arr(road) > 0, arr(mid) > 0
    bidx = BA.query(box.buffer(30), predicate='intersects'); bp = pic(); d = ImageDraw.Draw(bp)
    for i in bidx: fill(d, BT[i], 1)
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
    free = ~(road | built) & seen; leafy = (sg > 7) & (sY < 84) & (rough > 4.5) | (sg > 3) & (sY < 50) & (rough > 5); leafy &= ~built & seen & ~sea; lawn = (sg > 9) & ~leafy; dry = (rb > 13) & ~leafy & ~lawn
    cov8 = lambda m: m.reshape(512, 8, 512, 8).mean((1, 3)); w = cov8(free.astype(np.float32)) + 1e-4; fr = lambda m: nd.uniform_filter(cov8((m & free).astype(np.float32)), 1) / w; fl, fg, fd = fr(leafy), fr(lawn), fr(dry); shade = fr((Y < 52) & ~leafy)
    cov = np.where(fl > .72, LITTER, np.where(fg + fl * .8 > .36, GRASS, np.where(fd > .5, DRY, PAVED))); thin = w < .12; z8 = zone[4::8, 4::8]; cov[thin] = np.where(np.isin(z8[thin], (7, 8, 9)), PAVED, GRASS); cov[(shade > .6) & (cov == PAVED) & ~np.isin(z8, (7, 8, 9))] = GRASS; cov = np.where(nd.uniform_filter((cov == PAVED).astype(np.float32), 3) < .2, np.where(cov == PAVED, GRASS, cov), cov)
    un = ~seen[4::8, 4::8]; cov[un] = GRASS
    u = lu[4::8, 4::8]
    for k, v in ((1, TURF), (3, TAR), (5, SAND), (6, BALLAST)): cov[u == k] = v
    cov[(u == 4) & (cov == PAVED)] = GRASS; cov[(u == 12) & (cov != SAND)] = LITTER; seaf = cov8(sea.astype(np.float32)); cov[seaf > .5] = WATER
    rl = pic(); d = ImageDraw.Draw(rl); [d.line([tuple(v) for v in shapely.get_coordinates(g_) - [X0, Z0]], fill=1, width=7) for g_, br in RAIL if not br and g_.intersects(box)]; rl = arr(rl) > 0; cov[(cov8(rl.astype(np.float32)) > .3) & (cov != WATER)] = BALLAST
    # --- trees: one for each crown, the wide ones first
    c = leafy & ~road & ~rl; r = np.minimum(nd.distance_transform_edt(c), 7.5); r += nd.uniform_filter(rng.random(r.shape).astype(np.float32), 3) * .2; top = nd.maximum_filter(r, 5) == r; zs, xs = np.nonzero(top & (r > 1.7)); R = r[zs, xs]; o = np.argsort(-R); xs, zs, R = xs[o], zs[o], R[o]; ground = lu[zs, xs]
    kt = cKDTree(np.column_stack([xs, zs])) if len(xs) else None; keep = np.ones(len(xs), bool)
    if kt:
        for i, near in enumerate(kt.query_ball_point(np.column_stack([xs, zs]), np.maximum(3.2, R * 1.05))):
            if keep[i]: near = np.array(near); keep[near[near > i]] = False
    solid = nd.distance_transform_edt(~(road | built)); xs, zs, R = xs[keep], zs[keep], R[keep]; ok = (solid[zs, xs] > .9) & (lu[zs, xs] != 1) & ~sea[zs, xs]; xs, zs, R = xs[ok], zs[ok], R[ok]
    # --- terrain
    g = np.arange(-1, 258) * 16.; gx, gz = np.meshgrid(X0 + g, Z0 + g); raw = hgt(gx, gz); hole = hgt(gx, gz, np.isnan(DEM).astype(np.float32)); wet = nd.uniform_filter(sea.astype(np.float32), 9); ws = np.zeros((259, 259)); ws[1:-1, 1:-1] = wet[np.minimum(np.arange(257) * 16, B - 1)][:, np.minimum(np.arange(257) * 16, B - 1)]; ws[0], ws[-1], ws[:, 0], ws[:, -1] = ws[1], ws[-2], ws[:, 1], ws[:, -2]
    tide = TIDE[np.clip((gz - AREA[1]) // 16, 0, len(TIDE) - 1).astype(int), np.clip((gx - AREA[0]) // 16, 0, TIDE.shape[1] - 1).astype(int)]; raw = np.where((ws > .5) & ((raw < 1.6) | tide) | (hole > .5), -3 * np.maximum(ws, hole > .5), np.where((raw < .35) & (ws > .08), -3 * np.maximum(ws, .4), raw)); hh = np.round(raw[1:-1, 1:-1] * 10).astype(int)
    # --- buildings
    lines = [EB[i] for i in ei if E[i][0] < 13 and not E[i][5]]; lt = shapely.STRtree(lines) if lines else None; houses, blocks = [], []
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
        if sea[pz, px] and hgt([x], [z])[0] < .3: continue
        plain = c is None or c in HOUSE; home = c in HOUSE or plain and sub in (None, 'residential') and A < 520 and (h or 0) < 9.6 and (fl or 1) < 3 and zn not in (7, 8, 9)
        if c in SMALL or A < 46 and home and not touch[j]: kind = 2
        elif home and touch[j] and A < 210 and (c == 'terrace' or shapely.minimum_rotated_rectangle(p).area > 0): m = shapely.get_coordinates(shapely.minimum_rotated_rectangle(p)); kind = 1 if len(m) > 4 and min(np.hypot(*(m[1] - m[0])), np.hypot(*(m[2] - m[1]))) < 8.5 and c not in ('detached',) else 3
        else: kind = 0
        if home or c in SMALL:
            rr = rects(p)
            if not rr: continue
            two = 2 if (fl or 0) >= 2 or (h or 0) > 6.3 or kind == 1 and rng.random() < .55 and not h else 1; roof = tone(p); front = 0; fd = 63
            if nrd[j] < 60 and kind != 2:
                q = shapely.get_coordinates(lines[nrl[j]].interpolate(lines[nrl[j]].project(shapely.Point(rr[0][:2] if len(rr[0]) == 5 else rr[0][0]))))[0]; v = q - np.array(rr[0][:2]); a = rr[0][2]; u = (v[0] * math.cos(a) + v[1] * math.sin(a), -v[0] * math.sin(a) + v[1] * math.cos(a)); ew, ed = rr[0][3] / 2, rr[0][4] / 2; s = 0 if abs(u[0]) / max(ew, 1) > abs(u[1]) / max(ed, 1) and u[0] > 0 else 1 if abs(u[0]) / max(ew, 1) > abs(u[1]) / max(ed, 1) else 2 if u[1] > 0 else 3
                gap = (abs(u[0]) - ew) if s < 2 else (abs(u[1]) - ed); front = s; fd = int(np.clip(gap * 1.5, 0, 63))
            shape = BD['roof_shape'][i]; rf = 1 if shape in ('gabled', 'half-hipped') else 0 if shape in ('hipped',) else 2 if shape in ('flat', 'skillion') else (1 if rng.random() < (.8 if kind == 1 else .28 if roof > 9 else .4) else 0) if kind != 2 else (1 if rng.random() < .55 else 2)
            for u, (rx, rz, a, w, dd) in enumerate(rr if kind != 2 else rr[:1]): houses.append((x, z, len(houses) if 0 else j, u, rx, rz, a, w, dd, two | kind << 2 | (u > 0) << 4 | rf << 5, roof, front | fd << 2))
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
    for g_, br in RAIL:
        if not g_.intersects(box): continue
        away = lambda c2, p: np.maximum(0, np.hypot(c2[:, :1] - p[:, 0], c2[:, 1:2] - p[:, 1]) - 12); dig = lambda c2, y: np.minimum(np.maximum(y, (LIFT[:, 2] + 5.2 - away(c2, LIFT) * .04).max(1)), (DIG[:, 2] - 5.4 + away(c2, DIG) * .06).min(1)); ends = shapely.get_coordinates(g_)[[0, -1]]; he = dig(ends, hgt(ends[:, 0], ends[:, 1])); lev = lambda c2: dig(c2, np.interp([shapely.line_locate_point(g_, shapely.Point(p)) for p in c2], [0, g_.length], he) if br else nd.gaussian_filter1d(hgt(c2[:, 0], c2[:, 1]).astype(float), 1, mode='nearest'))
        for q in shapely.get_parts(g_.intersection(box).difference(shapely.box(*CORE))):
            if q.geom_type == 'LineString' and q.length > 4:
                c2 = shapely.get_coordinates(q.segmentize(24)); u = [np.floor(c2[:, k] / T) for k in (0, 1)]
                cut = sorted({(i, 0.) for i in range(len(c2))} | {(i, float((T * m - c2[i, k]) / (c2[i + 1, k] - c2[i, k]))) for k in (0, 1) for i in range(len(c2) - 1) if u[k][i] != u[k][i + 1] for m in [max(u[k][i], u[k][i + 1])]}); c2 = np.array([c2[i] if f == 0 else c2[i] + (c2[i + 1] - c2[i]) * f for i, f in cut])      # a point where it leaves a square
                rails.append((np.column_stack([c2, lev(c2)]), br))
    # ------------------------------------------------------------------ out: tile by tile
    hs = np.array([(v[0], v[1], v[2], v[3]) for v in houses]).reshape(-1, 4); blobs = []; count = dict.fromkeys(SPEC, 0); size = dict.fromkeys([*SPEC, 'h', 'cov'], 0); elines = {i: EB[i] for i in ei}
    tw = Tw = None; tt = shapely.STRtree(list(elines.values())) if elines else None; eids = list(elines)
    for tj in range(8):
        for ti in range(8):
            x0, z0 = X0 + ti * T, Z0 + tj * T; t = {k: [] for k in SPEC}; inside = AREA[0] <= x0 < AREA[2] and AREA[1] <= z0 < AREA[3] and not (CORE[0] <= x0 and x0 + T <= CORE[2] and CORE[1] <= z0 and z0 + T <= CORE[3])
            if not inside: blobs.append(b''); continue
            t['h'] = hh[tj * 32:tj * 32 + 33, ti * 32:ti * 32 + 33]; t['cov'] = cov[tj * 64:tj * 64 + 64, ti * 64:ti * 64 + 64].copy(); t['look'] = 0; dm_ = lambda v, o: int(round((v - o) * 10))
            for u in sorted(tt.query(shapely.box(x0 - 30, z0 - 30, x0 + T + 30, z0 + T + 30), predicate='intersects')) if tt else []:
                i = eids[u]; k, F, Bk, v, ni, br, wl, wr, pk, sig, p = E[i]; t['edge'].append((k, F, Bk, v, nm(NAMES[ni]), br, round(wl * 10), round(wr * 10), pk, sig, len(p), i)); t['pt'] += [(dm_(a, x0), dm_(c, z0), round(y * 20)) for a, c, y in p]
            for v in sorted((houses[i] for i in np.nonzero((hs[:, 0] >= x0) & (hs[:, 0] < x0 + T) & (hs[:, 1] >= z0) & (hs[:, 1] < z0 + T))[0]), key=lambda v: (int((v[0] - x0) // 32), v[1] if int((v[0] - x0) // 32) % 2 else -v[1], v[2], v[3])): t['house'].append((dm_(v[4], x0), dm_(v[5], z0), round(v[6] / math.pi * 256) % 256, round(v[7] * 5), round(v[8] * 5), v[9], v[10], v[11]))
            for x, z, q, h, st, rf, i in blocks:
                if not (x0 <= x < x0 + T and z0 <= z < z0 + T): continue
                tri = earcut.triangulate_int32(q.astype(np.int32), np.array([len(q)], np.uint32)); t['block'].append((h, st, rf, len(q), len(tri) // 3)); t['bpt'] += [(a - round(x0 * 10), c - round(z0 * 10)) for a, c in q.tolist()]; t['tri'] += [(int(a),) for a in tri]
            m = (xs >= x0 - X0) & (xs < x0 - X0 + T) & (zs >= z0 - Z0) & (zs < z0 - Z0 + T); tx, tz, tr = xs[m] - (x0 - X0), zs[m] - (z0 - Z0), R[m]; o = np.lexsort((tz, tx // 16)); bush = np.isin(lu[zs[m], xs[m]], (12,)); kr = rng.random(m.sum())
            t['tree'] = [(int(tx[i]), int(tz[i]), 0 if bush[i] and kr[i] < .85 or kr[i] < .46 else 1 if kr[i] < .72 else 2 if kr[i] < .77 else 3 if kr[i] < .9 else 4, int(min(15, round(tr[i] * 2)))) for i in o]
            t['shop'] = [(dm_(a, x0), dm_(c, z0), round(y / 6.2832 * 256) % 256, round(w * 5), i, k) for a, c, y, w, i, k in shops if x0 <= a < x0 + T and z0 <= c < z0 + T]
            for p, br in rails:
                m = (p[:-1, :2] + p[1:, :2]) / 2 - [x0, z0]; k = np.where(((m >= 0) & (m <= T)).all(1), 1, np.where(((m > -40) & (m < T + 40)).all(1), 2, 0))      # 1 in this square, 2 beside it: only shapes the land
                for r in np.split(np.arange(len(k)), np.nonzero(np.diff(k))[0] + 1):
                    if k[r[0]]: r = np.append(r, r[-1] + 1); t['rail'].append((len(r), br + 2 * (k[r[0]] == 2))); t['rpt'] += [(dm_(a, x0), dm_(c, z0), round(y * 20)) for a, c, y in p[r]]
            t['stop'] = [(dm_(a, x0), dm_(c, z0), k) for a, c, k in STOP if x0 <= a < x0 + T and z0 <= c < z0 + T]
            for k in SPEC: count[k] += len(t[k])
            blobs.append(pack(t))
    # the far view: one colour for each 64 m, and the tall buildings as plain boxes
    pal = np.array([[62, 84, 36], [128, 122, 112], [122, 106, 72], [44, 56, 28], [190, 176, 138], [24, 52, 66], [72, 72, 74], [58, 98, 40], [92, 78, 66]], np.float32); q = pal[cov].repeat(2, 0).repeat(2, 1); f4 = lambda m: m.reshape(1024, 4, 1024, 4).mean((1, 3))[..., None]; rf = np.zeros((B, B), np.uint8); d = Image.fromarray(rf); dd = ImageDraw.Draw(d); [fill(dd, BT[v[6]], int(ROOF[v[5]].mean())) for v in blocks]; [dd.regular_polygon((v[0] - X0, v[1] - Z0, max(3, (v[7] + v[8]) / 3.4)), 4, fill=int(ROOF[v[10]].mean())) for v in houses if not v[3]]; rf = arr(d); q = q * (1 - f4(road)) + 74 * f4(road); a = f4(rf > 0); q = q * (1 - a) + f4(rf); a = f4(leafy) * .8; q = q * (1 - a) + np.array([40, 54, 26.]) * a; tint = q.reshape(64, 16, 64, 16, 3).mean((1, 3)).astype(np.uint8)
    tall = [(*shapely.get_coordinates(shapely.centroid(BT[v[6]]))[0], *rects(shapely.get_parts(BT[v[6]])[0])[0][-3:], v[3] / 2, v[4], v[5]) for v in blocks if v[3] >= 48]
    if not any(blobs): return b, 0, count, 0, tint, tall
    j = json.dumps({'names': list(names), 'len': [len(v) for v in blobs]}, separators=(',', ':'), ensure_ascii=False).encode(); z = zlib.compressobj(9, zlib.DEFLATED, -15); j = z.compress(j) + z.flush(); data = b'SYD1' + struct.pack('<I', len(j)) + j + b''.join(blobs); open(f'{OUT}/{bi}_{bj}.bin', 'wb').write(data)
    if os.environ.get('SEE'):                                    # a check: photo beside what was read from it
        pal = np.array([[110, 160, 70], [190, 180, 165], [180, 150, 100], [70, 90, 50], [230, 215, 170], [40, 80, 120], [90, 90, 90], [90, 200, 70], [120, 80, 60]], np.uint8); q = pal[np.kron(cov, np.ones((8, 8), int))]; q[road] = 60; q[built] = [200, 90, 60]; v = Image.fromarray(q); dd = ImageDraw.Draw(v); [dd.ellipse([a - r_, c - r_, a + r_, c + r_], outline=(0, 60, 0)) for a, c, r_ in zip(xs.tolist(), zs.tolist(), R.tolist())]; a, c = (int(s) for s in os.environ['SEE'].split(',')); Image.fromarray(np.hstack([n[c:c + 700, a:a + 700].clip(0, 255).astype(np.uint8), np.asarray(v)[c:c + 700, a:a + 700]])).save(f'{WORK}/see.png')
    return b, len(data), count, time.time() - t0, tint, tall

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); load(); want = [tuple(map(int, a.split(','))) for a in sys.argv[4:]] or [(i, j) for i in range(AREA[0] // B, -(-AREA[2] // B)) for j in range(AREA[1] // B, -(-AREA[3] // B))]; want.sort(key=lambda b: abs(b[0]) + abs(b[1])); tot = 0; cnt = {}; nx, nz = (AREA[2] - AREA[0]) // 64, (AREA[3] - AREA[1]) // 64; far = np.zeros((nz, nx, 3), np.uint8); high = []
    with Pool(min(3, len(want))) as p:
        for b, n, c, s, tint, tall in p.imap_unordered(block, want, chunksize=1):
            tot += n; high += tall; x, z = b[0] * 64 - AREA[0] // 64, b[1] * 64 - AREA[1] // 64; a, e = slice(max(0, z), min(nz, z + 64)), slice(max(0, x), min(nx, x + 64)); far[a, e] = tint[max(0, -z):, max(0, -x):][:a.stop - a.start, :e.stop - e.start]; [cnt.__setitem__(k, cnt.get(k, 0) + v) for k, v in c.items()]; log(b, n // 1024, 'KB', f'{s:.0f}s', {k: v for k, v in c.items() if k in ('edge', 'house', 'block', 'tree', 'shop')})
    if not sys.argv[4:]:                                         # the whole city in one small file: heights each 128 m, colours each 64 m, tall buildings
        gx, gz = np.meshgrid(np.arange(AREA[0], AREA[2] + 1, 128.), np.arange(AREA[1], AREA[3] + 1, 128.)); y = np.round(np.where(hgt(gx, gz, np.isnan(DEM).astype(np.float32)) > .5, -3, hgt(gx, gz, nd.uniform_filter(DEMF, 15))) * 10).astype('<i2'); high = np.round(np.array(high) * [1, 1, 40, 5, 5, 2, 1, 1]).astype('<i2'); z = zlib.compressobj(9, zlib.DEFLATED, -15)
        head = json.dumps({'area': AREA, 'h': y.shape[::-1], 'c': (nx, nz), 'tall': len(high), 'blocks': sorted(f[:-4] for f in os.listdir(OUT) if '_' in f)}).encode().ljust(4096); open(f'{OUT}/world.bin', 'wb').write(z.compress(head + y.tobytes() + high.tobytes() + far.tobytes()) + z.flush())
    log('total MB', tot / 1e6, cnt)
