"""OpenStreetMap + LiDAR terrain -> city.{json,bin}, which pack.mjs turns into drive/assets/city.bin

  python3 city.py <folder with b,r,l,p,w,x.json from Overpass and places.json from places.py> <dem5.npz> <out folder>
  node pack.mjs <out folder> ../assets/city.bin

Everything is in metres about ORIGIN: x east, z south, y up (Australian Height Datum).
  OSM data © OpenStreetMap contributors, ODbL.  Places © Overture Maps Foundation, CDLA-Permissive-2.0.  Terrain © Geoscience Australia, CC BY 4.0.
"""
import json, math, os, re, sys, time, hashlib
from collections import defaultdict
import numpy as np
import shapely
from shapely.geometry import Polygon, MultiPolygon, LineString, Point, box
from shapely.ops import unary_union, polygonize, substring
from shapely.strtree import STRtree
from scipy import ndimage
from scipy import sparse
from scipy.sparse import linalg as splinalg
from scipy.linalg import solve_banded
import smooth as curve
from pyproj import Transformer
from PIL import Image, ImageDraw
import mapbox_earcut as earcut
import fronts, stations, sydney_rail

OSM, DEM, OUT = sys.argv[1:4]
T0 = time.time()
def log(*a): print(f'{time.time() - T0:5.1f}s', *a, flush=True)

LON0, LAT0 = 151.2093, -33.8688
KX, KY = 92534.0, 110924.0
def xy(lon, lat): return ((lon - LON0) * KX, -(lat - LAT0) * KY)
X0, Z0 = -1500.0, -2740.0            # play area, north-west corner
NX, NZ = 3040, 4736                  # its size in metres
PLAY = box(X0, Z0, X0 + NX, Z0 + NZ)
WX0, WZ0, WNX, WNZ = -3160.0, -4280.0, 6480, 7680   # the skyline around it
WIDE = box(WX0, WZ0, WX0 + WNX, WZ0 + WNZ)
HC = 5.0                             # height grid cell
MC = 2.0                             # map (mask) cell
def h01(*k): return int(hashlib.md5(repr(k).encode()).hexdigest()[:8], 16) / 2**32
def num(s, d=None):
    m = re.match(r'\s*(-?\d+(\.\d+)?)', str(s or '')); return float(m[1]) if m else d

# ------------------------------------------------------------------ input
def read(f):
    els = json.load(open(f'{OSM}/{f}.json'))['elements']
    return ({e['id']: xy(e['lon'], e['lat']) for e in els if e['type'] == 'node'},
            [e for e in els if e['type'] == 'node' and e.get('tags')],
            {e['id']: e for e in sorted((e for e in els if e['type'] == 'way'), key=lambda e: 'tags' in e)}, [e for e in els if e['type'] == 'relation'])
tags = lambda e: e.get('tags', {})

def area_of(e, nodes, ways):
    """Polygon(s) of a closed way or a multipolygon relation."""
    try:
        if e['type'] == 'way':
            p = [nodes[n] for n in e['nodes'] if n in nodes]
            return Polygon(p).buffer(0) if len(p) > 3 and e['nodes'][0] == e['nodes'][-1] else None
        rings = {'outer': [], 'inner': []}
        for m in e['members']:
            if m['type'] == 'way' and m['ref'] in ways:
                p = [nodes[n] for n in ways[m['ref']]['nodes'] if n in nodes]
                if len(p) > 1: rings['inner' if m['role'] == 'inner' else 'outer'].append(LineString(p))
        out = unary_union(list(polygonize(unary_union(rings['outer'])))) if rings['outer'] else None
        if out is None or out.is_empty: return None
        for q in polygonize(unary_union(rings['inner'])) if rings['inner'] else []: out = out.difference(q)
        return out
    except Exception: return None
def polys(g):
    if g is None or g.is_empty: return []
    return [g] if g.geom_type == 'Polygon' else [p for p in getattr(g, 'geoms', []) if p.geom_type == 'Polygon']

# ------------------------------------------------------------------ land, water, parks
ln, _, lw, lr = read('l')
water, green, wood, piers, rails, sand = [], [], [], [], [], []
for e in list(lw.values()) + lr:
    t = tags(e); n, le, lu = t.get('natural'), t.get('leisure'), t.get('landuse')
    k = (water if n == 'water' or t.get('amenity') == 'fountain' else piers if t.get('man_made') in ('pier', 'breakwater') else
         wood if n in ('wood', 'scrub') or lu == 'forest' else green if le in ('park', 'garden', 'pitch', 'golf_course') or lu in ('grass', 'recreation_ground', 'village_green', 'flowerbed') or n == 'grassland' else
         rails if lu == 'railway' else None)
    if k is None or num(t.get('layer'), 0) < 0: continue
    a = area_of(e, ln, lw)
    if a is None and k is piers:
        p = [ln[q] for q in e.get('nodes', []) if q in ln]
        a = LineString(p).buffer(2.5, cap_style='flat') if len(p) > 1 else None
    if a is not None and not a.is_empty: k.append(a)
piers = unary_union(piers).intersection(WIDE)
land = unary_union([WIDE.difference(unary_union([w for w in water if w.area > 40000])), piers])   # the harbour is a water area in OSM
ponds = unary_union([w for w in water if w.area < 40000]).intersection(land)
green, wood = unary_union(green).intersection(land), unary_union(wood).intersection(land)
rails = unary_union(rails).intersection(land)
log('land', round(land.area / 1e6, 2), 'km2 of', round(WIDE.area / 1e6, 2), 'green', round(green.area / 1e6, 2))

# ------------------------------------------------------------------ terrain
d = np.load(DEM); dem, e0, n1 = d['a'], float(d['e0']), float(d['n1'])
to_utm = Transformer.from_crs(4326, 28356, always_xy=True)
def dem_grid(x0, z0, w, h, c):
    xs, zs = np.meshgrid(x0 + np.arange(w) * c, z0 + np.arange(h) * c)
    e, n = to_utm.transform(LON0 + xs / KX, LAT0 - zs / KY)
    return ndimage.map_coordinates(dem, [(n1 - n) / 5 - .5, (e - e0) / 5 - .5], order=1, mode='nearest')
def raster(geom, x0, z0, w, h, c, val=1, im=None):
    im = im or Image.new('L', (w, h)); dr = ImageDraw.Draw(im)
    f = lambda r: [((x - x0) / c, (z - z0) / c) for x, z in r.coords]
    for p in polys(geom):
        if len(p.interiors) == 0: dr.polygon(f(p.exterior), fill=val)
        else:
            m = Image.new('L', (w, h)); dm = ImageDraw.Draw(m); dm.polygon(f(p.exterior), fill=255)
            for r in p.interiors: dm.polygon(f(r), fill=0)
            im.paste(val, mask=m)
    return im
def fill_sea(H, geom, x0, z0, c):
    m = np.asarray(raster(geom.buffer(-c * .6), x0, z0, H.shape[1], H.shape[0], c)) > 0
    i = ndimage.distance_transform_edt(~m, return_distances=False, return_indices=True)
    return np.maximum(H[i[0], i[1]], 1.6)
HW, HH = int(NX / HC) + 1, int(NZ / HC) + 1
shore = land.difference(piers.buffer(1))
H = ndimage.gaussian_filter(fill_sea(dem_grid(X0, Z0, HW, HH, HC), shore, X0, Z0, HC), 1.3)
H = np.round(H * 100) / 100
def hgt(x, z):
    x, z = np.asarray(x, float), np.asarray(z, float)
    r = ndimage.map_coordinates(H, [np.atleast_1d((z - Z0) / HC), np.atleast_1d((x - X0) / HC)], order=1, mode='nearest')
    return r if x.ndim else r[0]
WC = 40.0; WW, WH = int(WNX / WC) + 1, int(WNZ / WC) + 1
HWide = ndimage.gaussian_filter(fill_sea(dem_grid(WX0, WZ0, WW, WH, WC), shore, WX0, WZ0, WC), .5)
log('terrain', H.min(), H.max())

# ------------------------------------------------------------------ roads: classify
rn, rtn, rw, _ = read('r')
MAIN = {'motorway': (3, 80), 'motorway_link': (1, 60), 'trunk': (3, 60), 'trunk_link': (1, 50), 'primary': (3, 50), 'primary_link': (1, 50), 'secondary': (2, 50),
        'secondary_link': (1, 50), 'tertiary': (2, 50), 'tertiary_link': (1, 40), 'unclassified': (2, 40), 'residential': (2, 40), 'living_street': (1, 20), 'busway': (1, 40)}
CLS = {k: i for i, k in enumerate(MAIN)}
class Way: pass
HOLD = int(os.environ.get('HOLD', 0)); GAP, STIFF, STREET = (float(v) for v in os.environ.get('FIT', '1.9,9,.05').split(','))
kerb_pts = sorted(e['id'] for e in rtn if tags(e).get('barrier') == 'kerb' and PLAY.contains(Point(rn[e['id']])))
held = [k for i, k in enumerate(kerb_pts) if HOLD and i % HOLD == 0]; known_kerbs = [k for k in kerb_pts if k not in set(held)]
kset = set(known_kerbs); at_kerb = defaultdict(set)      # nodes of the crossings with a surveyed kerb, and for each kerb the nodes of its crossings
for w in rw.values():
    if tags(w).get('footway') == 'crossing':
        for k in kset.intersection(w['nodes']): at_kerb[k].update(w['nodes'])
crossed = set().union(*at_kerb.values())
roads, minor, malls, tracks, heavy, foot = [], [], [], [], [], []
for w in rw.values():
    t = tags(w); hw = t.get('highway'); rl = t.get('railway')
    ids = [n for n in w['nodes'] if n in rn]
    if len(ids) < 2: continue
    lay = num(t.get('layer'), 0); tun = t.get('tunnel') not in (None, 'no', 'building_passage', 'building=passage')
    if tun or lay < 0 or t.get('indoor') == 'yes' or t.get('location') == 'underground': 
        if not (hw in MAIN and not tun): continue
    o = Way(); o.id, o.t, o.ids, o.lay = w['id'], t, ids, lay
    o.up = bool(t.get('bridge') and t['bridge'] != 'no') or (lay > 0 and hw in MAIN)
    o.line = LineString([rn[n] for n in ids])
    if not o.line.intersects(PLAY): continue
    closed = w['nodes'][0] == w['nodes'][-1]
    if hw in MAIN and t.get('access') not in ('no', 'private') and t.get('area') != 'yes':
        dl, sp = MAIN[hw]
        one = t.get('oneway') in ('yes', '1', '-1') or hw.startswith('motorway') or t.get('junction') == 'roundabout'
        if t.get('oneway') == '-1': o.ids = ids[::-1]; o.line = LineString([rn[n] for n in o.ids])
        n = num(t.get('lanes'), dl if one or dl > 1 else 2)
        if one: f, b = n, 0
        else:
            b = num(t.get('lanes:backward')); f = num(t.get('lanes:forward'))
            if f is None and b is None: b = max(1, n // 2); f = max(1, n - b)
            elif f is None: f = max(1, n - b)
            elif b is None: b = max(1, n - f)
        o.f, o.b = int(min(f, 6)), int(min(b, 5))
        pk = lambda s: any(t.get(k) in ('lane', 'street_side', 'half_on_kerb', 'yes') for k in (f'parking:{s}', 'parking:both')) or any(t.get(k) in ('parallel', 'diagonal', 'perpendicular') for k in (f'parking:lane:{s}', 'parking:lane:both'))
        o.pl, o.pr = pk('left'), pk('right')
        if hw in ('residential', 'unclassified', 'living_street') and not o.up and not any(k.startswith('parking') for k in t):
            o.pl, o.pr = h01(w['id']) < .75, not one and h01(w['id'], 1) < .6
        lw_ = 3.4 if hw.startswith(('motorway', 'trunk')) else 3.1
        o.lw = lw_; o.wl = (o.b if not one else o.f / 2) * lw_; o.wr = (o.f if not one else o.f / 2) * lw_
        # wl / wr: half widths left and right of the drawn line, seen along it; traffic keeps left
        if one: o.wl += 2.2 * o.pl + .35; o.wr += 2.2 * o.pr + .35
        else: o.wl, o.wr = o.f * lw_ + 2.2 * o.pl + .35, o.b * lw_ + 2.2 * o.pr + .35
        o.speed = num(t.get('maxspeed'), sp); o.k = CLS[hw]; o.name = t.get('name', ''); roads.append(o)
    elif hw == 'service' and not o.up and (t.get('service') not in ('parking_aisle', 'driveway', 'drive-through') and t.get('access') not in ('no', 'private') or crossed.intersection(ids)): minor.append(o)
    elif hw == 'pedestrian' and not o.up:
        a = area_of(w, rn, rw) if closed or t.get('area') == 'yes' else None
        malls.append(a if a is not None else o.line.buffer(4.5 if 'George' in t.get('name', '') or 'Martin' in t.get('name', '') else 3.5, cap_style='flat'))
    if rl == 'light_rail' and t.get('service') not in ('yard', 'siding'): tracks.append(o)
    elif rl == 'rail' and o.up: heavy.append(o)
    if hw in ('footway', 'pedestrian', 'path', 'living_street') and not o.up and lay == 0 and t.get('covered') != 'yes' and not t.get('level') and t.get('area') != 'yes': foot.append(o)
log('roads', len(roads), 'minor', len(minor), 'tracks', len(tracks), 'rail bridges', len(heavy), 'foot', len(foot))

# a few metres of street between a bridge and a tunnel lie on top of the hill, where no street is: the bridge ends at the tunnel
ends = defaultdict(list)
for o in roads + minor + tracks:
    for n in o.ids: ends[n].append(o)
stub = {o.id for o in roads if not o.up and o.line.length < 30 and PLAY.contains(o.line) for a, b in ((o.ids[0], o.ids[-1]), (o.ids[-1], o.ids[0])) if len(ends[a]) == 1 and any(q.up for q in ends[b]) and all(q.up or q is o for q in ends[b])}
log('pieces between a bridge and a tunnel', len(stub), [tuple(map(round, rn[o.ids[0]])) for o in roads if o.id in stub]); roads = [o for o in roads if o.id not in stub]
# ------------------------------------------------------------------ curves
# The map draws a bend as a few straight pieces. Points are put in between them, so that streets, bridges and tracks run round it in a curve, and on into the next street.
def rounded(ways):
    L = [np.array([rn[n] for n in o.ids], float) for o in ways]; key = lambda p: (round(p[0], 2), round(p[1], 2)); ring = [o.t.get('junction') == 'roundabout' for o in ways]
    _, pair, near = curve.through(L, lambda i, j: -60 if ring[i] and ring[j] else 200 if ring[i] or ring[j] else 9 * (ways[i].t.get('name') != ways[j].t.get('name')), key); new = 0
    for i, o in enumerate(ways):
        a, b = ([L[i][-4:-1][::-1]], [L[i][1:4]]) if o.ids[0] == o.ids[-1] else (curve.beyond(i, e, pair, near, lambda j, _: (L[j], curve.run(L[j])[-1]), 30) for e in (0, 1))
        q, at_ = curve.bend(np.vstack([x[::-1] for x in a[::-1]] + [L[i]] + b)); n0 = sum(map(len, a)); ids = [o.ids[0]]
        for k, n in enumerate(o.ids[1:], n0):
            g = q[at_[k]:at_[k + 1] + 1]
            for j in curve.thin(curve.run(g), g, .03)[1:-1]: new += 1; m = -len(rn) - 10 ** 9; rn[m] = tuple(g[j]); ids.append(m)
            ids.append(n)
        o.ids = ids; o.line = LineString([rn[n] for n in ids]); o.on = [pair.get((i, e)) or near.get((i, e)) for e in (0, 1)]; o.on = [x and (ways[x[0]], x[1]) for x in o.on]
    return new
log('points put into bends', [rounded(w) for w in (roads, minor, tracks, heavy)])
BS, BN = (-3.4, -1580.6), (257.6, -2081.9)          # midpoints of the mapped pylon pairs
deck_y = lambda u: 50.5 + 3.5 * (1 - (2 * u - 1) ** 2)      # the deck of the Harbour Bridge, 51 m up at the pylons, which it meets climbing 1 in 40
def raw(x, z):       # the land as it was surveyed, cuttings and all, also beyond this map
    e, n = to_utm.transform(LON0 + np.atleast_1d(x) / KX, LAT0 - np.atleast_1d(z) / KY); return np.maximum(ndimage.map_coordinates(dem, [(n1 - n) / 5 - .5, (e - e0) / 5 - .5], order=1, mode='nearest').astype(float), .8)
# A railway is all but level, and the land is shaped to it: cuttings and banks, as wide as the gravel. Where trams run in a street they climb with the street
def hill(r):         # where a railway goes into a hill: its last point outside, and how high the land is over the first metres of the tunnel
    out = defaultdict(list); got = []
    for i in r: out[i[0]].append(i[1]); out[i[-1]].append(i[-2])
    for w in rw.values():
        t = tags(w); ids = [n for n in w['nodes'] if n in rn]
        if t.get('railway') not in ('rail', 'light_rail') or t.get('tunnel') in (None, 'no') or len(ids) < 2: continue
        for k, l in ((ids[0], LineString([rn[n] for n in ids])), (ids[-1], LineString([rn[n] for n in ids[::-1]]))):
            if k not in out: continue
            p, b = np.array(rn[k]), np.array(rn[out[k][0]]); away = p + (b - p) / max(math.dist(p, b), .1) * 20; top = max(float(hgt(*l.interpolate(v).coords[0])) for v in (8, 16, 24, 32))
            if top > float(hgt(*away)) + 3: got.append((*rn[k], top))
    return got
def level_rails():
    yard = [[n for n in w['nodes'] if n in rn] for w in rw.values() if (t := tags(w)).get('railway') == 'rail' and t.get('tunnel') in (None, 'no') and num(t.get('layer'), 0) >= 0 and t.get('indoor') != 'yes' and not (t.get('bridge') not in (None, 'no', 'boardwalk') or num(t.get('layer'), 0) > 0)]; yard = [i for i in yard if len(i) > 1]
    global yard_y
    R = [(o.line, 1) for o in heavy] + [(LineString([rn[n] for n in i]), 0) for i in yard] + [(o.line, int(o.up)) for o in tracks]; tram = [0] * (len(R) - len(tracks)) + [1] * len(tracks); holes = hill([o.ids for o in heavy + tracks] + yard)
    st = [o for o in roads + minor if not o.up]; lift = []; tree = STRtree([o.line for o in st]); span = [(*(np.array(BS) * (1 - u) + np.array(BN) * u), deck_y(u)) for u in np.linspace(0, 1, 48)]; ex = np.array(BN) - BS; ex /= np.hypot(*ex); span = [(x - ex[1] * r, z + ex[0] * r, y) for x, z, y in span for r in (-16, -12)]
    for g, up in R:
        for j in tree.query(g, predicate='crosses') if up else (): lift += [(x.x, x.y, float(hgt(x.x, x.y))) for x in getattr(g.intersection(st[j].line), 'geoms', [g.intersection(st[j].line)]) if x.geom_type == 'Point']
    holes = [h for h in holes if all(h[2] - y > 11 or math.dist(h[:2], (x, z)) > 50 for x, z, y in lift)]      # a viaduct over a street that goes straight into a hill: the street decides
    # a tram in a street lies on the street, however that climbs
    road = unary_union([o.line.buffer(max(getattr(o, 'wl', 3), getattr(o, 'wr', 3))) for o in st]); shapely.prepare(road); on = [(x, z, float(hgt(x, z)) + .05) for (g, up), t in zip(R, tram) if t and not up for x, z in shapely.get_coordinates(shapely.line_interpolate_point(g, np.arange(0, g.length, 6))) if road.contains(Point(x, z)) and all(math.dist((x, z), h[:2]) > 40 for h in holes)]
    Y, q = sydney_rail.heights(R, tram, raw, holes, lift, span * 4 + on); yard_y = {tuple(i): sh for i, sh in zip(yard, Y[len(heavy):])}; want = H.copy(); zs, xs = np.mgrid[:HH, :HW]; xs, zs = xs * HC + X0, zs * HC + Z0; off = np.full(H.shape, 99.)
    for (g, up), sh in sorted(zip(R, Y), key=lambda v: v[0][1]):      # those on the ground first
        if not g.intersects(PLAY): continue
        if up: ground = off.copy()
        c = shapely.get_coordinates(g.segmentize(8)); y = sydney_rail.at(g, sh, c)
        for k in range(len(c) - 1):
            a, v = c[k], c[k + 1] - c[k]; l = max(float(v @ v), 1e-6); i0, j0 = np.floor((np.minimum(c[k], c[k + 1]) - 15 - [X0, Z0]) / HC).astype(int).clip(0); i1, j1 = np.ceil((np.maximum(c[k], c[k + 1]) + 15 - [X0, Z0]) / HC).astype(int) + 1; w = np.s_[j0:max(j1, 0), i0:max(i1, 0)]
            if not xs[w].size: continue
            u = np.clip(((xs[w] - a[0]) * v[0] + (zs[w] - a[1]) * v[1]) / l, 0, 1); r = np.hypot(xs[w] - a[0] - v[0] * u, zs[w] - a[1] - v[1] * u); m = (r < off[w]) & (ground[w] > 11) if up else r < off[w]; off[w] = np.where(m, r, off[w]); t = y[k] + (y[k + 1] - y[k]) * u; want[w] = np.where(m, np.minimum(H[w], t - .9) if up else t, want[w])      # under a bridge only what would stick through it
    # level as far as the gravel lies, then back to the land as it was. A street gives way by less than a metre, where trams run in it; otherwise it is left as it is: one beside a railway ends in a bank, one over a tunnel's mouth hides the track
    near = ndimage.distance_transform_edt(np.asarray(raster(road.buffer(HC * .7), X0, Z0, HW, HH, HC)) == 0) * HC; fade = lambda a, b: (lambda f: f * f * (3 - 2 * f))(np.clip((b - off) / (b - a), 0, 1)); d = want - H; d *= np.where(near > 0, 1, np.clip(2 - abs(d) / .8, 0, 1)) * np.maximum(fade(4.5, 9), fade(6, 15) * np.clip((near - 1) / 5, 0, 1)); H[:] = np.round(np.where(H < 0, H, H + d) * 100) / 100
    log('railways levelled: steepest %.1f %%' % q['steepest'], 'into a hill', len(holes), 'land moved by more than half a metre', int((abs(d) > .5).sum() * HC * HC), 'm2, most', round(float(abs(d).max()), 1), 'at', *(int(v) for v in (xs.flat[abs(d).argmax()], zs.flat[abs(d).argmax()]))); return {id(o): (o.line, sh) for o, sh in zip(heavy, Y)} | {id(o): (o.line, sh) for o, sh in zip(tracks, Y[len(R) - len(tracks):])}
rail_y = level_rails(); rail_at = lambda o, p: float(sydney_rail.at(*rail_y[id(o)], [p])[0])      # the height a line of heavy or tracks has at a point
# roundabouts: a lane or two round an island, whatever width the street's class would have
circles = [p for p in polygonize(unary_union([o.line for o in roads if o.t.get('junction') == 'roundabout' and not o.up])) if p.area / p.length ** 2 > .05]
for o in roads + minor: o.ring = next((k for k, p in enumerate(circles) if p.exterior.distance(o.line.interpolate(.5, normalized=True)) < .5), -1) if o.t.get('junction') == 'roundabout' and not o.up else -1
isles = []
for k, p in enumerate(circles):
    mine = [o for o in roads if o.ring == k]; r = math.sqrt(p.area / math.pi); n = max(int(num(o.t.get('lanes'), 2 if r > 14 and o.k < 8 else 1)) for o in mine); w = [5.4, 8.6, 12][min(n, 3) - 1]; q = max(min(w / 2, r - 1.7), r * .3)
    for o in mine: o.f, o.b, o.pl, o.pr, o.wl, o.wr, o.speed = n, 0, False, False, w / 2, q, min(o.speed, round(3.6 * math.sqrt(2.6 * r)))
    c = p.centroid; p.within(PLAY.buffer(-1)) and isles.append((c.x, c.y, r - q, p.buffer(-q, quad_segs=8)))
log('roundabouts', [(round(x), round(z), round(r, 1)) for x, z, r, _ in isles])

# ------------------------------------------------------------------ how wide the roads really are
# Lane counts only guess it. OSM mappers have traced kerbs where paths cross roads, and the footpaths beside them; every road edge is fitted to those.
# HOLD=n (read above) hides every n-th kerb point, and the footpath lines within 8 m of it, then stops after the kerbs: tools/truth.py tests the fit on what it has not seen.
def beside(l, p):
    """Distance along l, distance to its right (left is negative) and direction there."""
    s = l.project(Point(p)); a, b, q = l.interpolate(max(0, s - .6)), l.interpolate(min(l.length, s + .6)), l.interpolate(s)
    dx, dz = b.x - a.x, b.y - a.y; n = math.hypot(dx, dz) or 1
    return s, ((p[1] - q.y) * dx - (p[0] - q.x) * dz) / n, dx / n, dz / n
flat = [o for o in roads + minor if not o.up]
for o in minor: o.wl = o.wr = 2.7; o.f, o.b, o.lw, o.pl, o.pr, o.name = 1, 1, 2.6, False, False, ''
near_road = STRtree([o.line for o in flat])
for o in flat: o.ev = []
by_node = defaultdict(list)
for o in flat:
    for n in o.ids: by_node[n].append(o)
for k in known_kerbs:                    # a kerb belongs to the road its crossing crosses
    p = rn[k]; mine = [o for n in at_kerb[k] for o in by_node[n]]; o = min(mine, key=lambda o: o.line.distance(Point(p))) if mine else flat[near_road.nearest(Point(p))]; s, d, _, _ = beside(o.line, p)
    if 0 < s < o.line.length and 1.2 < abs(d) < 17: o.ev.append((s, d, 4.0))
walks = [w for w in rw.values() if tags(w).get('footway') == 'sidewalk' and not tags(w).get('bridge') and tags(w).get('tunnel') in (None, 'no') and num(tags(w).get('layer'), 0) == 0 and all(n in rn for n in w['nodes']) and len(w['nodes']) > 1]
unseen = unary_union([Point(rn[k]).buffer(8) for k in held])
walk_line = lambda w: LineString([rn[n] for n in w['nodes']]).difference(unseen) if held else LineString([rn[n] for n in w['nodes']])
for w, l in [(w, l) for w in walks for g in [walk_line(w)] for l in getattr(g, 'geoms', [g]) if not l.is_empty]:
    wd = num(tags(w).get('width')); gap = min(3.5, wd / 2 + .35) if wd else GAP
    for s0 in np.arange(1.5, l.length, 3):
        q, r = l.interpolate(s0), l.interpolate(min(l.length, s0 + .6)); t = l.interpolate(max(0, s0 - .6)); ux, uz = r.x - t.x, r.y - t.y; n = math.hypot(ux, uz) or 1
        o = flat[near_road.nearest(q)]; s, d, dx, dz = beside(o.line, (q.x, q.y))
        if 0 < s < o.line.length and 2.4 < abs(d) < 18 and abs(ux * dz - uz * dx) / n < .3: o.ev.append((s, d - math.copysign(gap, d), .35))
# a street keeps its width: where one block has no evidence, the rest of the street speaks for it
street = defaultdict(list)
for o in flat:
    for s, d, w in o.ev:
        if o.name: street[(o.name, o.f, o.b, d > 0)].append(d if d > 0 else -d)
# nor does a road touch the houses: a street leaves a footpath of 2.4 m, a lane at least .6 m
bn, btn, bw, br = read('b')
# buildings the open map lacks, mostly rows of terraces (sydney_roofs.py centre): one more way each
if os.path.exists(f := f'{OSM}/roofs.json'):
    for n, r in enumerate(json.load(open(f))):
        ids = [-(n * 1000 + i + 1) for i in range(len(r['ring']))]; bn.update(zip(ids, (tuple(q) for q in r['ring']))); bw[-n - 1] = dict(type='way', id=10 ** 11 + n, nodes=ids + ids[:1], tags={'building': r['kind'], **({'building:levels': str(r['levels'])} if 'levels' in r else {'height': str(r['height'])})})
house = [a for e in list(bw.values()) + br if (tags(e).get('building', 'no') not in ('no', 'roof', 'construction') and not tags(e).get('min_height') and not tags(e).get('building:min_level') and num(tags(e).get('layer'), 0) == 0) and (a := area_of(e, bn, bw)) is not None]; near_house = STRtree(house)
def room(o, st, side):                   # how far the road may reach at each place along it
    out = np.full(len(st), 17.)
    sure = [s for s, d, w in o.ev if w > 1 and (d > 0) == (side > 0)]
    for i, s in enumerate(st):
        if any(abs(s - q) < 6 for q in sure): continue
        x, z, nx, nz = normal_at(o, s); r = LineString([(x, z), (x + nx * side * 20, z + nz * side * 20)]); d = min((r.intersection(house[j]).distance(Point(x, z)) for j in near_house.query(r, predicate='intersects')), default=99)
        if d > .5: out[i] = max(d - 2.4, 2.6) if o.name else max(d - .6, 1.6)
    return np.minimum(out, np.minimum(np.r_[out[1:], 17], np.r_[17, out[:-1]]) + 1.2)      # no sudden steps
def fit(o):
    n = max(2, math.ceil(o.line.length / 4) + 1); st = np.linspace(0, o.line.length, n); step = st[1] - st[0]; out = []
    for right, w0 in ((False, o.wl), (True, o.wr)):
        same = street.get((o.name, o.f, o.b, right), []); prior, pw = (float(np.median(same)), STREET) if len(same) > 5 else (w0, .05)
        ev = [(s, abs(d), w) for s, d, w in o.ev if (d > 0) == right and abs(d) > 1.2]
        x = np.full(n, prior)
        for it in range(6):              # least squares with a stiff kerb line; far-out points lose their say
            A = np.zeros((3, n)); y = np.full(n, prior * pw); A[1] = pw
            for s, d, w in ev:
                i = min(n - 2, int(s / step)); f = s / step - i; e = abs(x[i] * (1 - f) + x[i + 1] * f - d); w = w / max(1, e / .6) if it else w
                A[1, i] += w * (1 - f) ** 2; A[1, i + 1] += w * f * f; A[0, i + 1] += w * f * (1 - f); A[2, i] += w * f * (1 - f); y[i] += w * d * (1 - f); y[i + 1] += w * d * f
            stiff = STIFF / step ** 1.5; A[1, :-1] += stiff; A[1, 1:] += stiff; A[0, 1:] -= stiff; A[2, :-1] -= stiff
            x = solve_banded((1, 1), A, y)
        out.append(np.minimum(np.clip(x, 1.5, 17), room(o, st, 1 if right else -1)))
    return st, *out
def normal_at(o, s):
    a, b = o.line.interpolate(max(0, s - 1)), o.line.interpolate(min(o.line.length, s + 1)); dx, dz = b.x - a.x, b.y - a.y; n = math.hypot(dx, dz) or 1
    q = o.line.interpolate(s); return q.x, q.y, -dz / n, dx / n
def ribbon(o):
    st, L, R = o.fit; at = sorted(set(st) | {o.line.project(Point(c)) for c in o.line.coords}); rows = []
    for s in at: x, z, nx, nz = normal_at(o, s); l, r = np.interp(s, st, L), np.interp(s, st, R); rows.append(((x - nx * l, z - nz * l), (x + nx * r, z + nz * r)))
    quads = [shapely.MultiPoint([*p, *q]).convex_hull for p, q in zip(rows, rows[1:])]
    ends = [Point(o.line.coords[i]).buffer(max(.5, min(L[i], R[i]) - .1), quad_segs=6) for i in (0, -1)]
    return unary_union([q for q in quads if q.area > .01] + ends)
for o in flat:
    o.fit = fit(o)
    if o.ring >= 0: o.fit[1][:], o.fit[2][:] = o.wl, o.wr
# where a street goes on from one mapped piece to the next its kerbs do too: both sides meet halfway over 25 m
heads = defaultdict(list)
for o in flat:
    for n, end in ((o.ids[0], 0), (o.ids[-1], 1)): heads[n].append((o, end))
ends = []
for n, h in heads.items():
    for i, (o, e) in enumerate(h):
        for q, g in h[i + 1:]:
            if q is o or (o.ring >= 0) != (q.ring >= 0): continue
            u, v = (np.subtract(w.line.interpolate(6 if k == 0 else max(0, w.line.length - 6)).coords[0], rn[n]) for w, k in ((o, e), (q, g)))
            if u @ v > -.93 * np.hypot(*u) * np.hypot(*v) or (len(by_node[n]) > 2 and o.name != q.name): continue
            ends.append((o, e, q, g))
            for a, b in ((1, 1), (2, 2)) if e != g else ((1, 2), (2, 1)):
                x, y = o.fit[a][-e], q.fit[b][-g]; m = (x + y) / 2
                for w, k, c, was in ((o, e, a, x), (q, g, b, y)): st = w.fit[0]; w.fit[c][:] += (m - was) * np.clip(1 - (st[-1] - st if k else st) / min(25, max(1, st[-1])), 0, 1)
def brink(o, e): x, z, nx, nz = normal_at(o, o.line.length * e); return [(x - nx * o.fit[1][-e], z - nz * o.fit[1][-e]), (x + nx * o.fit[2][-e], z + nz * o.fit[2][-e])]
joints = [shapely.MultiPoint(brink(o, e) + brink(q, g)).convex_hull for o, e, q, g in ends]; joints = [j for j in joints if j.area > .01]
for o in roads:                          # the traffic's lanes and the painted lines follow the fitted road
    o.shift = 0
    if o.up: continue
    m = slice(None) if len(o.fit[0]) < 6 else slice(1, -1); L, R = float(np.median(o.fit[1][m])), float(np.median(o.fit[2][m])); W = L + R; n = o.f + o.b
    free = lambda: W - .7 - 2.2 * (o.pl + o.pr)
    if free() / n < 2.7 and (o.pl or o.pr): o.pl, o.pr = o.pl and not o.pr, False
    if free() / n < 2.7: o.pl = o.pr = False
    if free() - n * 3.2 > 2.2 and not o.pl: o.pl = True
    if free() - n * 3.2 > 2.2 and not o.pr: o.pr = True
    o.lw = round(min(3.7, max(2.5, free() / n)), 2); used = n * o.lw + .7 + 2.2 * (o.pl + o.pr); left = -L + (W - used) / 2 + .35 + 2.2 * o.pl       # left edge of the first lane
    o.shift = float(np.clip(left + (o.f * o.lw if o.b else n * o.lw / 2), -3, 3))
    if o.b: o.wl, o.wr = o.f * o.lw + 2.2 * o.pl + .35, o.b * o.lw + 2.2 * o.pr + .35
    else: o.wl, o.wr = n * o.lw / 2 + 2.2 * o.pl + .35, n * o.lw / 2 + 2.2 * o.pr + .35
log('kerb points', len(known_kerbs), 'held back', len(held), 'fitted', sum(bool(o.ev) for o in flat), 'of', len(flat))

# ------------------------------------------------------------------ road surface (ground level)
ground = [o for o in roads if not o.up]
surf = unary_union([ribbon(o) for o in flat] + joints); core = unary_union([o.line.buffer(min(2.4, np.median(o.fit[1]) - .3, np.median(o.fit[2]) - .3), cap_style='flat') for o in flat])
deg = defaultdict(int)
for o in ground:
    for i, n in enumerate(o.ids): deg[n] += 1 if i in (0, len(o.ids) - 1) else 2
corners = unary_union([Point(rn[n]).buffer(17) for n, k in deg.items() if k > 2])
surf = unary_union([surf, surf.buffer(5, quad_segs=3).buffer(-5, quad_segs=3).intersection(corners)]).intersection(PLAY).intersection(land).simplify(.06)
# nobody walks on the road: real footpaths and traffic islands are taken out of it
xn, xtn, xw, xr = read('x')
islands = [a for w in list(xw.values()) + xr if tags(w).get('area:highway') == 'traffic_island' and (a := area_of(w, xn, xw)) is not None]
islands += [a if (a := area_of(w, rn, rw)) is not None else LineString([rn[n] for n in w['nodes']]).buffer(.9) for w in rw.values() if tags(w).get('footway') == 'traffic_island' and all(n in rn for n in w['nodes'])]
islands += [a for *_, a in isles]
walk_on = unary_union([walk_line(w).buffer(min(1.6, (num(tags(w).get('width')) or 2) / 2), cap_style='flat') for w in walks])
# between the two kerbs of a crossing there is road, whatever the lines say (corners cut wide, driveways)
zebra, wheels = [], unary_union([o.line for o in flat] + [LineString([rn[n] for n in w['nodes']]) for w in rw.values() if tags(w).get('highway') == 'service' and tags(w).get('tunnel', 'no') == 'no' and all(n in rn for n in w['nodes'])]); shapely.prepare(wheels)
for w in rw.values():
    if tags(w).get('footway') not in ('crossing', 'sidewalk') or tags(w).get('bridge') or tags(w).get('tunnel', 'no') != 'no': continue
    k = [i for i, n in enumerate(w['nodes']) if n in kset]
    if tags(w)['footway'] == 'crossing' and len(k) == 2 and k[0] == 0 and k[1] == len(w['nodes']) - 1:
        l = LineString([rn[n] for n in w['nodes']])
        if l.length < 34 and l.intersects(wheels): zebra.append(l.buffer(1.5, cap_style='flat'))
surf = unary_union([surf] + zebra)
surf = surf.difference(walk_on).buffer(-.7, join_style='mitre').buffer(.7, join_style='mitre').buffer(.0)
# kerb points pull the edge near them the last few centimetres
def pull(g):
    pts = [rn[k] for k in known_kerbs]; ed = STRtree([LineString([a, b]) for p in polys(g) for r in [p.exterior, *p.interiors] for a, b in zip(r.coords, r.coords[1:])]); mv = []
    for p in pts:
        q = Point(p); e = ed.geometries[ed.nearest(q)]; c = e.interpolate(e.project(q)); d = math.dist(p, (c.x, c.y))
        if .05 < d < 3: mv.append((c.x, c.y, p[0] - c.x, p[1] - c.y, max(2, 2.5 * d)))
    M = np.array(mv); T = STRtree([Point(m[:2]) for m in mv])
    def go(c):
        c = np.array(c); out = c.copy()
        for i, p in enumerate(c):
            j = T.query(Point(p).buffer(15))
            if len(j): w = np.exp(-((M[j, :2] - p) ** 2).sum(1) / M[j, 4] ** 2 / 2); out[i] += (w[:, None] * M[j, 2:4]).sum(0) / max(1, w.sum())
        return out
    r = [Polygon(go(dens(np.array(p.exterior.coords), 2)), [go(dens(np.array(q.coords), 2)) for q in p.interiors if Polygon(q).area > 5]).buffer(0) for p in polys(g)]
    return unary_union(r)
def dens(r, s):
    out = []
    for a, b in zip(r, r[1:]):
        k = max(1, math.ceil(math.dist(a, b) / s)); out += [a + (b - a) * j / k for j in range(k)]
    return np.array(out + [r[-1]])
def smooth(r, sd=1.5):                           # kerbs are laid in long lines and curves: rounds off what is shorter than about 3 m
    a = np.array(r.coords)[:-1]; l = np.hypot(*(np.roll(a, -1, 0) - a).T); s = np.r_[0, np.cumsum(l)]; n = max(8, int(s[-1])); at = np.arange(n) * s[-1] / n; b = np.r_[a, a[:1]]
    q = np.c_[np.interp(at, s, b[:, 0]), np.interp(at, s, b[:, 1])]; k = np.exp(-(np.arange(-6, 7) * s[-1] / n / sd) ** 2 / 2); k /= k.sum()
    return sum(np.roll(q, i, 0) * w for i, w in zip(range(-6, 7), k))
surf = unary_union([Polygon(smooth(p.exterior), [smooth(r) for r in p.interiors if Polygon(r).area > 5]).buffer(0) for p in polys(surf)])
surf = unary_union([Polygon(smooth(p.exterior, .9), [smooth(r, .9) for r in p.interiors]).buffer(0) for p in polys(pull(surf))]).difference(unary_union(islands)).union(core).intersection(land).intersection(PLAY).simplify(.06)
surf = unary_union([p for p in polys(surf) if p.area > 30])
if HOLD:
    a = np.array([v for p in polys(surf) for r in [p.exterior, *p.interiors] for v in [len(r.coords), 0] + [int(round(v * 100)) for c in r.coords for v in c]], 'i4')
    open(f'{OUT}/city.bin', 'wb').write(a.tobytes()); json.dump(dict(origin=[LON0, LAT0, KX, KY], play=[X0, Z0, NX, NZ], arrays=dict(kerbs=[0, len(a), 'i4'])), open(f'{OUT}/city.json', 'w')); sys.exit()
surf = MultiPolygon([Polygon(p.exterior, [r for r in p.interiors if Polygon(r).area > 5]) for p in polys(surf)])
log('road surface', round(surf.area / 1e6, 3), 'km2')

# ------------------------------------------------------------------ elevated roads: solve heights
STEP = 5.0
V, vid, nb, pin, zmin = [], {}, defaultdict(set), {}, {}
def vert(key, p):
    if key not in vid: vid[key] = len(V); V.append(p)
    return vid[key]
lines = []
for o in roads + heavy + [t for t in tracks if t.up]:
    if not o.up:
        for n in o.ids: pin[('n', n)] = 1
        continue
for o in roads + heavy + [t for t in tracks if t.up]:
    if not o.up: continue
    seq = []
    for i, (a, b) in enumerate(zip(o.ids, o.ids[1:])):
        pa, pb = rn[a], rn[b]; k = max(1, math.ceil(math.dist(pa, pb) / STEP)); seq.append(vert(('n', a), pa))
        for j in range(1, k): seq.append(vert((o.id, i, j), (pa[0] + (pb[0] - pa[0]) * j / k, pa[1] + (pb[1] - pa[1]) * j / k)))
    seq.append(vert(('n', o.ids[-1]), rn[o.ids[-1]])); o.seq = seq; lines.append(o)
    for a, b in zip(seq, seq[1:]): nb[a].add(b); nb[b].add(a)
# Harbour Bridge: OpenStreetMap draws its roads, tracks and paths by eye, some through each other and through the steel. They get the real cross-section, metres right of the
# centre line going north: cycleway, track, arch (-14.9), track, six lanes, lane 7, arch (14.9), lane 8, footway. Off the bridge they return to where they are mapped
DECK = dict(road=[(-4.3, -.9), (4.7, 10.2), (17.1, 18.)], rail=[(-19.8, -18.4), (-12.4, -11.4)], foot=[(-21.9, -22.9), (21.9, 22.1)])
def on_bridge(p):                                    # how far along (0 and 1 are the pylons) and how far to the right
    l = math.dist(BS, BN); ex, ez = (BN[0] - BS[0]) / l, (BN[1] - BS[1]) / l; x, z = p[0] - BS[0], p[1] - BS[1]; return (x * ex + z * ez) / l, z * ex - x * ez, (-ez, ex)
def lay_deck(o, kind, V, moved):
    mid = [on_bridge(V[i])[:2] for i in o.seq]; mid = [r for t, r in mid if .1 < t < .9 and abs(r) < 27]
    if not mid: return
    m = sum(mid) / len(mid); was, to = min(DECK[kind], key=lambda q: abs(q[0] - m))
    for i in o.seq:
        t, r, n = on_bridge(V[i]); w = min(1, max(0, (.17 - max(-t, t - 1)) / .12))
        if w > 0 and i not in moved: moved.add(i); d = (to - r) * w; V[i] = (V[i][0] + n[0] * d, V[i][1] + n[1] * d)
moved = set()
for o in lines: lay_deck(o, 'rail' if o in heavy else 'road', V, moved)
for o in lines: o.line = LineString([V[i] for i in o.seq])
A = np.array(V); G = hgt(A[:, 0], A[:, 1]); Zv = G.copy()
fixed = np.zeros(len(V), bool)
for k, i in vid.items():
    if k[0] == 'n' and (k in pin or len(nb[i]) == 1): fixed[i] = True
# Harbour Bridge: the deck between the pylons is 51 m up, rising a little to mid-span
span = LineString([BS, BN])
for i, p in enumerate(V):
    s = span.project(Point(p)); q = span.interpolate(s)
    if 0 < s < span.length and math.dist((q.x, q.y), p) < 40: Zv[i] = deck_y(s / span.length); fixed[i] = True
for o in lines:      # a railway is as high as worked out above, also on its bridges
    if id(o) in rail_y:
        for i in o.seq:
            if not fixed[i] or Zv[i] == G[i]: Zv[i] = rail_at(o, V[i]) + max((deck_y(0) - rail_at(o, q)) * max(0, 1 - math.dist(V[i], q) / 80) for q in (BS, BN)); fixed[i] = True
lay = np.zeros(len(V))
for o in lines:
    for i in o.seq: lay[i] = max(lay[i], o.lay)
I = np.array([(a, b) for a in nb for b in nb[a]])
low = np.full(len(V), -1e9); low[~fixed] = G[~fixed] + 1
ground_lines = [o.line for o in ground] + [t.line for t in tracks if not t.up]
ground_wide = [max(o.wl, o.wr) for o in ground] + [2.4 for t in tracks if not t.up]
LEN = 1 / np.hypot(*(A[I[:, 0]] - A[I[:, 1]]).T).clip(.3); NET = sparse.csr_matrix((LEN, (I[:, 0], I[:, 1])), shape=(len(V),) * 2); NET = sparse.diags(np.asarray(NET.sum(1)).ravel()) - NET
def reach(up=.13):                       # nor steeper than a road can be, on its way up from the bank
    c = np.where(fixed, Zv, 1e9)
    for _ in range(400): w = c.copy(); np.minimum.at(w, I[:, 0], c[I[:, 1]] + up / LEN); c = w
    return c
def solve():                             # one slope from bank to bank, except where a deck must stay above something: it rests there
    global Zv
    rest = np.zeros(len(V), bool); np.minimum(low, reach(), out=low)
    for _ in range(80):
        held = fixed | rest; z = np.where(rest, low, Zv); free = np.flatnonzero(~held)
        if len(free): z[free] = splinalg.spsolve(NET[free][:, free].tocsc(), -(NET[free][:, np.flatnonzero(held)] @ z[held]))
        now = ~fixed & ((z < low - 1e-6) | rest & (NET @ z > -1e-9))
        if (now == rest).all(): break
        rest = now
    Zv = np.where(fixed, Zv, np.maximum(z, low))
mouth = [i for k, i in vid.items() if k[0] == 'n' and k not in pin and len(nb[i]) == 1 and Zv[i] == G[i]]; fixed[mouth] = False; Zv[mouth] = np.minimum(G, reach(.05))[mouth]; fixed[mouth] = True      # a bridge that ends at a tunnel runs into the hill, not up it
inside = [i for i in mouth if G[i] > Zv[i] + 1]; log('bridges into a hill', [(round(V[i][0]), round(V[i][1]), round(G[i], 1), round(Zv[i], 1)) for i in inside])
low[~fixed] = np.maximum(G + .3, np.minimum(low, reach(.06)))[~fixed]      # a metre clear of the land, but level with a street that is level at both ends
for i in inside: low[(np.hypot(*(A - A[i]).T) < 60) & (G > reach(.05) + .5) & ~fixed] = -1e9
solve()
for L in (1, 2, 3, 4):
    mine = [o for o in lines if o.lay == L]
    if not mine: continue
    under = [(l, None, w) for l, w in zip(ground_lines, ground_wide)] + [(o.line, o, max(getattr(o, 'wl', 2.4), getattr(o, 'wr', 2.4))) for o in lines if o.lay < L]
    tree = STRtree([u[0] for u in under])
    for o in mine:
        for j in tree.query(o.line, predicate='crosses'):
            for x in getattr(o.line.intersection(under[j][0]), 'geoms', [o.line.intersection(under[j][0])]):
                if x.geom_type != 'Point': continue
                u = under[j][1]
                y = float(hgt(x.x, x.y)) if u is None else min((math.dist(V[i], (x.x, x.y)), Zv[i]) for i in u.seq)[1]
                for i in o.seq:
                    if math.dist(V[i], (x.x, x.y)) < 30 and not fixed[i] and under[j][0].distance(Point(V[i])) < under[j][2] + 1.5: low[i] = max(low[i], y + 6.4)
    solve()
# then the creases are bent into curves, as a beam would bend: over some 25 m, and on from the slope of the street at each end
tri, ghost = [], []
for o in lines:
    tri += list(zip(o.seq, o.seq[1:], o.seq[2:]))
    for e in (0, 1):
        if not o.on[e]: continue
        n, f = o.on[e]; k = o.seq[-e], o.seq[1 if not e else -2]
        if n.up: tri.append((k[1], k[0], n.seq[1 if not f else -2]))
        else: q = n.line.interpolate(min(8, n.line.length) if not f else max(0, n.line.length - 8)); tri.append((k[1], k[0], len(V) + len(ghost))); ghost.append((q.x, q.y))
gz = [float(hgt(*q)) for q in ghost]; P_ = np.vstack([A, np.array(ghost).reshape(-1, 2)]); T_ = np.array(tri); u, w = (np.hypot(*(P_[T_[:, 1]] - P_[T_[:, k]]).T).clip(.5) for k in (0, 2)); r_ = np.arange(len(T_)); m_ = np.sqrt((u + w) / 2)
B = sparse.csr_matrix((np.concatenate([2 / u / (u + w), -2 / u / w, 2 / w / (u + w)]) * np.tile(m_, 3), (np.tile(r_, 3), T_.T.ravel())), shape=(len(T_), len(P_))); M_ = (B.T @ B) * 9. ** 4 + sparse.diags(np.r_[np.full(len(V), STEP), np.zeros(len(ghost))])
z = np.r_[Zv, gz]; free = np.flatnonzero(~fixed); tied = np.r_[np.flatnonzero(fixed), np.arange(len(V), len(P_))]; M0, r0 = M_[free][:, free], z[free] * STEP - M_[free][:, tied] @ z[tied]; rest = np.zeros(len(free))
for _ in range(60):                      # what must stay above a street does
    Zv[free] = splinalg.spsolve((M0 + sparse.diags(rest * 1e4)).tocsc(), r0 + rest * 1e4 * low[free]); now = (Zv[free] < low[free]) * 1.
    if (now == rest).all(): break
    rest = now
log('elevated vertices', len(V), 'max', Zv.max())

# ------------------------------------------------------------------ footbridges, stairs and raised paths, with the roads and rails already in place
WALK = ('footway', 'cycleway', 'path', 'pedestrian', 'steps')
for o in heavy: o.wl = o.wr = 2.6
for o in tracks: o.wl = o.wr = 2.4
road_up = list(lines); up_line = STRtree([o.line for o in road_up]) if road_up else None
over = [(o.line, o, 6.4 if o in heavy else 5.8) for o in road_up] + [(l, None, 5.8) for l in ground_lines]
bridges, gpin, rail_lines = [], set(), []
for w in rw.values():
    t = tags(w); hw = t.get('highway'); rl = t.get('railway'); ids = [n for n in w['nodes'] if n in rn]; la = num(t.get('layer'), 0)
    if len(ids) < 2 or t.get('tunnel') not in (None, 'no') or la < 0 or t.get('indoor') == 'yes' or not LineString([rn[n] for n in ids]).intersects(PLAY): continue
    up = (t.get('bridge') not in (None, 'no', 'boardwalk') or la > 0) and not (num(t.get('level'), 0) > 0 and la <= 0)
    if rl == 'rail' and not up:
        g = LineString([rn[n] for n in ids]); over.append((g, None, 6.6)); rail_lines += [[(float(x), float(z), float(y)) for (x, z), y in zip(k.segmentize(12).coords, sydney_rail.at(g, yard_y[tuple(ids)], k.segmentize(12).coords))] for k in getattr(g.intersection(PLAY), 'geoms', [g.intersection(PLAY)]) if k.geom_type == 'LineString' and k.length > 4]
    if hw and not up and num(t.get('level'), 0) == 0: gpin.update(ids)
    if hw not in WALK or not up or t.get('area') == 'yes' or ids[0] == ids[-1]: continue
    o = Way(); o.id, o.t, o.ids, o.lay, o.up, o.line = w['id'], t, ids, max(1, la), True, LineString([rn[n] for n in ids])
    o.wl = o.wr = min(5, num(t.get('width'), {'steps': 2.4, 'cycleway': 3.2, 'pedestrian': 5}.get(hw, 3)) / 2); o.k = 4 if hw == 'steps' else 3
    on = sum(min((road_up[j].line.distance(Point(q)) - max(road_up[j].wl, road_up[j].wr) for j in up_line.query(Point(q).buffer(16))), default=9) < -.8 for q in (o.line.interpolate(k / 8, normalized=True).coords[0] for k in range(9)))
    climb = [r for t_, r in (on_bridge(rn[n])[:2] for n in ids) if .02 < t_ < .98 and abs(r) < 18.5]      # the BridgeClimb goes over the top of the arch, not along the deck
    if len(climb) * 2 > len(ids): continue
    if on < 6: bridges.append(o)          # otherwise it is the footpath of a road bridge, which is drawn with the road
fv, fid, fnb = [], {}, defaultdict(set)
def fvert(key, q):
    if key not in fid: fid[key] = len(fv); fv.append(q)
    return fid[key]
for o in bridges:
    seq = []
    for i, (a, b) in enumerate(zip(o.ids, o.ids[1:])):
        pa, pb = rn[a], rn[b]; k = max(1, math.ceil(math.dist(pa, pb) / 5)); seq += [fvert(('n', a), pa)] + [fvert((o.id, i, j), (pa[0] + (pb[0] - pa[0]) * j / k, pa[1] + (pb[1] - pa[1]) * j / k)) for j in range(1, k)]
    o.seq = seq + [fvert(('n', o.ids[-1]), rn[o.ids[-1]])]
    for a, b in zip(o.seq, o.seq[1:]): fnb[a].add(b); fnb[b].add(a)
moved = set()
for o in bridges: lay_deck(o, 'foot', fv, moved)
for o in bridges: o.line = LineString([fv[i] for i in o.seq])
fA = np.array(fv); fG = hgt(fA[:, 0], fA[:, 1]); fz = fG + 1; ffix = np.zeros(len(fv), bool); flow = fG + 1; flay = np.ones(len(fv))
for o in bridges:
    for i in o.seq: flay[i] = max(flay[i], o.lay)
for key, i in fid.items():
    if key in vid: fz[i] = Zv[vid[key]]; ffix[i] = True
    elif key[0] == 'n' and key[1] in gpin: fz[i] = fG[i]; ffix[i] = True
    else:
        q = Point(fv[i]); s_ = span.project(q)
        if 0 < s_ < span.length and span.distance(q) < 40: fz[i] = deck_y(s_ / span.length); ffix[i] = True; continue
        near = [(road_up[j].line.distance(q) - max(road_up[j].wl, road_up[j].wr), j) for j in up_line.query(q.buffer(18)) if road_up[j].lay == flay[i]]
        if near and min(near)[0] < 2.5: fz[i] = min((math.dist(V[v], fv[i]), Zv[v]) for v in road_up[min(near)[1]].seq)[1]; ffix[i] = True
fI = np.array([(a, b) for a in fnb for b in fnb[a]]); fc = np.bincount(fI[:, 0], minlength=len(fv)).clip(1)
def fsolve(it):
    global fz
    for _ in range(it): fz = np.where(ffix, fz, np.maximum(np.bincount(fI[:, 0], fz[fI[:, 1]], minlength=len(fv)) / fc, flow))
seen = set()          # a bridge that nothing ties to the ground runs level, a storey up
for i0 in range(len(fv)):
    if i0 in seen: continue
    grp, todo = {i0}, [i0]
    while todo:
        for j in fnb[todo.pop()] - grp: grp.add(j); todo.append(j)
    seen |= grp
    if not ffix[list(grp)].any(): flow[list(grp)] = fG[list(grp)].max() + 4.2 * flay[list(grp)].min()
ot = STRtree([u[0] for u in over])
for L in (1, 2, 3, 4):
    for o in [o for o in bridges if o.lay == L]:
        cross = [(o.line.intersection(over[j][0]), over[j][1], over[j][2]) for j in ot.query(o.line, predicate='crosses') if over[j][1] is None or over[j][1].lay < L] + [(o.line.intersection(u.line), u, 3.2) for u in bridges if u.lay < L and u.line.crosses(o.line)]
        for g, u, gap in cross:
            for x in getattr(g, 'geoms', [g]):
                if x.geom_type != 'Point': continue
                vz = None if u is None else [(math.dist(fv[i] if u in bridges else V[i], (x.x, x.y)), float(fz[i] if u in bridges else Zv[i])) for i in u.seq]
                y = float(hgt(x.x, x.y)) if u is None else min(vz)[1]
                for i in o.seq:
                    if math.dist(fv[i], (x.x, x.y)) < 9 and not ffix[i]: flow[i] = max(flow[i], y + gap)
    fsolve(2500)
for o in bridges: o.pts = [(*fv[i], float(fz[i])) for i in o.seq]
log('footbridges', len(bridges), 'km', round(sum(o.line.length for o in bridges) / 1000, 2), 'highest', round(max((p[2] - float(hgt(p[0], p[1])) for o in bridges for p in o.pts), default=0), 1))

decks = []
deck_poly = []
lines += bridges
for o in lines:
    if o not in bridges: o.pts = [(*V[i], float(Zv[i])) for i in o.seq]
    deck_poly.append(LineString([p[:2] for p in o.pts]).buffer(max(o.wl, o.wr) - .3, cap_style='flat'))
dt = STRtree(deck_poly)
def offs(pts, i, d):
    a, b = pts[max(i - 1, 0)], pts[min(i + 1, len(pts) - 1)]
    dx, dz = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dz) or 1
    return pts[i][0] - dz / l * d, pts[i][1] + dx / l * d     # +d to the right of travel
for k, o in enumerate(lines):
    rl_, rr_ = [], []
    for i, p in enumerate(o.pts):
        for d_, out in ((-(o.wl - .1), rl_), (o.wr - .1, rr_)):
            q = Point(offs(o.pts, i, d_)); hit = p[2] - float(hgt(p[0], p[1])) < .5; r_ = Point(offs(o.pts, i, d_ + math.copysign(.9, d_)))
            if o in roads and any(j != k and lines[j] in roads and abs(min((math.dist(v[:2], p[:2]), v[2]) for v in lines[j].pts)[1] - p[2]) < .3 for j in dt.query(r_, predicate='intersects')): hit = True
            for j in dt.query(q, predicate='intersects'):
                if j != k and not (o in roads and lines[j] in heavy) and abs(min((math.dist(v[:2], p[:2]), v[2]) for v in lines[j].pts)[1] - p[2]) < 2.5: hit = True
            out.append(0 if hit else 1)
    decks.append(dict(w=[round(o.wl, 2), round(o.wr, 2)], k=o.k if o in bridges else 1 if o in heavy else 2 if o in tracks else 0,
                      p=[round(v, 2) for p in o.pts for v in p], l=''.join(map(str, rl_)), r=''.join(map(str, rr_))))

# ------------------------------------------------------------------ road graph
at = defaultdict(list)
for o in roads:
    for i, n in enumerate(o.ids): at[n].append((o, i))
def is_node(n):
    s = at[n]
    if len(s) > 1: return True
    o, i = s[0]; return i in (0, len(o.ids) - 1)
nodeY = lambda n, up: float(Zv[vid[('n', n)]]) if ('n', n) in vid else float(hgt(*rn[n]))
E = []   # directed-geometry pieces between graph nodes
for o in roads:
    cut = [i for i, n in enumerate(o.ids) if is_node(n)]
    if cut[0] != 0: cut = [0] + cut
    if cut[-1] != len(o.ids) - 1: cut.append(len(o.ids) - 1)
    for a, b in zip(cut, cut[1:]):
        if o.up:
            sa, sb = o.seq.index(vid[('n', o.ids[a])]), len(o.seq) - 1 - o.seq[::-1].index(vid[('n', o.ids[b])])
            pts = [(*V[i], float(Zv[i])) for i in o.seq[sa:sb + 1]]
        else:
            l = LineString([rn[n] for n in o.ids[a:b + 1]]); l = l.offset_curve(o.shift) if abs(o.shift) > .1 and l.length > 6 else l; l = l if l.geom_type == 'LineString' and not l.is_empty else LineString([rn[n] for n in o.ids[a:b + 1]]); pts = [(x, z, float(hgt(x, z))) for x, z in l.coords]
        L = sum(math.dist(p[:2], q[:2]) for p, q in zip(pts, pts[1:]))
        if L > .5: E.append(dict(a=o.ids[a], b=o.ids[b], o=o, pts=pts, L=L))
# join pieces that only continue one another
inc = defaultdict(list)
for e in E: inc[e['a']].append(e); inc[e['b']].append(e)
def same(p, q): return (p.f, p.b, p.k, p.up, p.name, p.pl, p.pr) == (q.f, q.b, q.k, q.up, q.name, q.pl, q.pr)
for n in list(inc):
    s = inc[n]
    if len(s) == 2 and s[0] is not s[1] and same(s[0]['o'], s[1]['o']):
        p, q = (s if s[0]['b'] == n and s[1]['a'] == n else s[::-1])
        if p['b'] != n or q['a'] != n: continue
        p['pts'] = p['pts'] + q['pts'][1:]; p['L'] += q['L']; p['b'] = q['b']; E.remove(q)
        inc[q['b']] = [p if x is q else x for x in inc[q['b']]]; inc[n] = []
# clusters of nodes that are one junction on the ground
par = {}
def find(n):
    while par.setdefault(n, n) != n: par[n] = par[par[n]]; n = par[n]
    return n
for e in E:
    if e['a'] != e['b'] and len(inc[e['a']]) >= 3 and len(inc[e['b']]) >= 3 and e['L'] < 24 and not e['o'].up and e['o'].ring < 0: par[find(e['a'])] = find(e['b'])
J = defaultdict(set)
for n, s in inc.items():
    if s: J[find(n)].add(n)
sig_nodes = [e for e in rtn if tags(e).get('highway') == 'traffic_signals' or tags(e).get('crossing') == 'traffic_signals' or tags(e).get('crossing:signals') == 'yes']
sig_ids = {e['id'] for e in sig_nodes}
inner = [e for e in E if find(e['a']) == find(e['b']) and e['L'] < 40]
inner_ids = {id(e) for e in inner}; outer = [e for e in E if id(e) not in inner_ids]
jid = {k: i for i, k in enumerate(J)}
jpos = [np.mean([rn[n] for n in J[k]], axis=0) for k in J]
# signalised if a signal node sits on an approach within 32 m, or inside
sigset = set()
osm_on = defaultdict(set)
for o in roads:
    s = [n for n in o.ids if n in sig_ids]
    for n in s: osm_on[o.id].add(n)
sigxy = STRtree([Point(rn[e['id']]) for e in sig_nodes])
for e in E:
    for n, seq in ((e['a'], e['pts']), (e['b'], e['pts'][::-1])):
        if len(inc[n]) < 3 or e['o'].up and e['o'].k < 2: continue
        run = 0
        ln_ = LineString([p[:2] for p in seq]); part = substring(ln_, 0, min(32, ln_.length * .6))
        if len(sigxy.query(part.buffer(1.0), predicate='intersects')): sigset.add(jid[find(n)])
log('graph edges', len(outer), 'inner', len(inner), 'junctions', len(J), 'signalised', len(sigset))

# crossings ---------------------------------------------------------
cross = []
road_tree = STRtree([LineString([p[:2] for p in e['pts']]) for e in outer])
road_ln = road_tree.geometries
jt = STRtree([Point(p) for p in jpos])
for o in foot:
    if o.t.get('footway') != 'crossing': continue
    kind = {'traffic_signals': 1, 'uncontrolled': 2, 'zebra': 2, 'marked': 2}.get(o.t.get('crossing'), 0)
    if o.t.get('crossing:markings') in ('zebra',): kind = 2 if kind != 1 else 1
    hits = [int(j) for j in road_tree.query(o.line, predicate='crosses') if not outer[j]['o'].up]
    o.hits = hits; o.cross = None
    if not hits: continue
    m = o.line.interpolate(.5, normalized=True)
    j = min(((math.dist(jpos[i], (m.x, m.y)), int(i)) for i in jt.query(m.buffer(45))), default=(99, -1))
    o.cross = len(cross)
    cross.append(dict(line=o.line, kind=kind, hits=hits, j=j[1] if j[1] in sigset and j[0] < 45 else -1))
# where each edge stops at each end
def stops(e, i, end):
    """Distance back from the junction end at which the stop line sits."""
    l = road_ln[i]; l = l if end else l.reverse(); L = l.length; best = 0
    n = e['b'] if end else e['a']
    jn = J[find(n)]
    zone = 0
    for m in jn:
        for x in inc[m]:
            if x is e or id(x) in inner_ids: continue
            q = LineString([p[:2] for p in x['pts']]).buffer((x['o'].wl + x['o'].wr) / 2, cap_style='flat')
            near = q.intersection(l)
            if near.is_empty: continue
            ang = abs(math.sin(direction(x, m) - direction(e, n)))
            if ang < .35: continue
            zone = max(zone, L - min(l.project(Point(c)) for g in getattr(near, 'geoms', [near]) for c in g.coords))
    zone = min(zone, 22)
    for c in cross:
        if i in c['hits'] and c['kind']:
            p = c['line'].intersection(l)
            for g in getattr(p, 'geoms', [p]):
                if g.geom_type == 'Point':
                    d_ = L - l.project(g)
                    if d_ < zone + 14: best = max(best, d_ + 3.2)
    return min(max(best, zone + 1.0 if len(inc[n]) > 2 or len(jn) > 1 else 0), L * .42)
def direction(e, n):
    p = e['pts'] if e['a'] == n else e['pts'][::-1]
    q = p[1]
    for r in p[1:]:
        q = r
        if math.dist(p[0][:2], r[:2]) > 12: break
    return math.atan2(q[1] - p[0][1], q[0] - p[0][0])
names, nameix = [''], {'': 0}
def nm(s):
    if s not in nameix: nameix[s] = len(names); names.append(s)
    return nameix[s]
edges = []
for i, e in enumerate(outer):
    o = e['o']; pts = e['pts']
    if o.up is False:   # follow the ground closely
        q = [pts[0]]
        for a, b in zip(pts, pts[1:]):
            k = max(1, math.ceil(math.dist(a[:2], b[:2]) / 12))
            for j in range(1, k + 1):
                x, z = a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k; q.append((x, z, float(hgt(x, z))))
        pts = q
    edges.append([jid[find(e['a'])], jid[find(e['b'])], o.f, o.b, o.k, int(o.speed), nm(o.name), round(o.wl, 2), round(o.wr, 2), round(o.lw, 2),
                  int(o.pl) + 2 * int(o.pr) + 4 * int(o.ring >= 0), int(o.up), round(stops(e, i, 0), 1), round(stops(e, i, 1), 1), [round(v, 2) for p in pts for v in p]])
# which junction arms connect through the inner pieces (one-way aware)
succ = defaultdict(set)
for e in inner:
    succ[e['a']].add(e['b'])
    if e['o'].b: succ[e['b']].add(e['a'])
def reach(n, goal):
    seen, st = {n}, [n]
    while st:
        for q in succ[st.pop()]:
            if q not in seen: seen.add(q); st.append(q)
    return seen
turns = []
for i, e in enumerate(outer):
    for end in (1, 0):       # arriving forwards at b, or backwards at a
        if not end and not e['o'].b: continue
        n = e['b'] if end else e['a']; r = reach(n, 0); din = direction(e, n) + math.pi
        for m in r:
            for x in inc[m]:
                if id(x) in inner_ids: continue
                k = outer.index(x) if False else x.setdefault('i', next(q for q, y in enumerate(outer) if y is x))
                for out_end in (0, 1):
                    if (x['a'] if out_end == 0 else x['b']) != m or (out_end == 1 and not x['o'].b): continue
                    if x is e and out_end == end: continue
                    da = (direction(x, m) - din + math.pi * 3) % (2 * math.pi) - math.pi
                    if abs(da) > 2.5: continue
                    turns.append([i, end, k, out_end, round(da, 2)])
# signal phases: approaches grouped into two axes
arms = defaultdict(list)
for i, e in enumerate(outer):
    for end, n in ((0, e['a']), (1, e['b'])): arms[jid[find(n)]].append((i, end, direction(e, n)))
phase = {}
for j in sigset:
    s = arms[j]
    if not s: continue
    ref = max(s, key=lambda a: outer[a[0]]['o'].f + outer[a[0]]['o'].b)[2]
    for i, end, a in s: phase[(i, end)] = 0 if abs(math.cos(a - ref)) > .72 else 1
xs = []
for c in cross:
    ph = -1
    if c['j'] >= 0:
        v = [phase[(i, end)] for i in c['hits'] for end in (0, 1) if jid[find(outer[i]['b'] if end else outer[i]['a'])] == c['j'] and (i, end) in phase]
        if v: ph = 1 - round(sum(v) / len(v))      # walk while the road you cross is stopped
    l = c['line']; xs.append([round(v, 2) for p in (l.coords[0], l.coords[-1]) for v in p] + [c['kind'] if ph >= 0 or c['kind'] != 1 else 1, c['j'] if ph >= 0 else -1, max(ph, 0)])
junctions = [[round(float(p[0]), 1), round(float(p[1]), 1), 1 if i in sigset else 0] for i, p in enumerate(jpos)]
phases = [[i, end, p] for (i, end), p in phase.items()]
log('turns', len(turns), 'crossings', len(xs), 'signal crossings', sum(x[5] >= 0 for x in xs))

# ------------------------------------------------------------------ pedestrian network
pn, pv, pe = {}, [], []
allowed = land.intersection(PLAY).buffer(-1.5); shapely.prepare(allowed); shapely.prepare(surf)
for o in foot:
    p = [rn[n] for n in o.ids]; hw = o.t.get('highway')
    if o.line.length < 1.5 or not all(shapely.contains_xy(allowed, *c) for c in p): continue
    if hw == 'living_street': continue
    x = getattr(o, 'cross', None)
    kind = 1 if o.t.get('footway') == 'crossing' and x is not None else 2 if hw == 'pedestrian' else 0
    if kind == 0 and o.line.intersection(surf).length > o.line.length * .5 and o.t.get('footway') != 'crossing': continue
    ks = []
    for n in o.ids:
        if n not in pn: pn[n] = len(pv); pv.append([round(rn[n][0], 1), round(rn[n][1], 1)])
        ks.append(pn[n])
    pe.append([kind, x if kind == 1 else -1] + ks)
log('foot network', len(pv), 'nodes', len(pe), 'ways')

# ------------------------------------------------------------------ ground surfaces
mall = unary_union([m for m in malls if m is not None]).intersection(land).intersection(PLAY).difference(surf)
tram_bed = unary_union([t.line.buffer(1.7) for t in tracks if not t.up]).intersection(land).intersection(PLAY)
paths = unary_union([o.line.buffer(min(4, max(.8, num(o.t.get('width'), 0) / 2)) if o.t.get('width') else 1.5 if o.t.get('footway') != 'sidewalk' else 1.8) for o in foot])
play_land = land.intersection(PLAY)
kerb = surf.buffer(.32, quad_segs=2).difference(surf).intersection(play_land)
walk_near = surf.buffer(5.5, quad_segs=3)
g_green = unary_union([green, wood]).union(unary_union([Point(x, z).buffer(r + 3) for x, z, r, _ in isles if r > 1.9])).intersection(PLAY).difference(unary_union([surf, kerb, mall, ponds] + [a.difference(a.buffer(-.9)) for *_, a in isles])).simplify(.1)
g_path = paths.intersection(g_green); g_green = g_green.difference(g_path)
g_pier = piers.intersection(PLAY).difference(unary_union([surf, kerb]))
taken = unary_union([surf, kerb, mall, g_green, g_path, ponds, g_pier])
rest = play_land.difference(taken)
g_rail = rails.intersection(rest); rest = rest.difference(g_rail)
layers = [('road', surf, 8), ('pave', rest, 8), ('mall', mall.difference(g_pier), 8), ('grass', g_green, 16), ('path', g_path, 16), ('kerb', kerb, 8), ('rail', g_rail, 32), ('pier', g_pier, 32)]
log('surfaces', {k: round(g.area) for k, g, _ in layers})
TILE = 256
def clip(g, *b):
    try: return shapely.clip_by_rect(g, *b)
    except shapely.errors.GEOSException: return g.intersection(box(*b))
def split(g, x, z, s, cell, out):
    if g.is_empty: return
    if s <= cell: out.extend((p, x, z) for p in polys(g) if p.area > .02); return
    h = s / 2
    for i in (0, 1):
        for j in (0, 1):
            split(clip(g, x + i * h, z + j * h, x + i * h + h, z + j * h + h), x + i * h, z + j * h, h, cell, out)
gv, gi, gt = [], [], []
tiles = []
nT = 0
TX, TZ = math.ceil(NX / TILE), math.ceil(NZ / TILE)
bytile = defaultdict(list)
for li, (name, g, cell) in enumerate(layers):
    out = []; g = g.buffer(0)
    for tx in range(TX):
        for tz in range(TZ):
            x, z = X0 + tx * TILE, Z0 + tz * TILE
            part = clip(g, x, z, x + TILE, z + TILE)
            o2 = []; split(part, x, z, TILE, cell, o2)
            if o2: bytile[(li, tx, tz)] = o2
    log(' split', name)
for (li, tx, tz), ps in sorted(bytile.items()):
    base = len(gv); seen = {}; start = len(gi)
    x0, z0 = X0 + tx * TILE, Z0 + tz * TILE
    for p, _, _ in ps:
        rs = [np.array(p.exterior.coords)[:-1]] + [np.array(r.coords)[:-1] for r in p.interiors]
        c = np.concatenate(rs); ends = np.cumsum([len(r) for r in rs]).astype('u4')
        tr = earcut.triangulate_float64(c, ends).reshape(-1, 3)
        for t in tr:
            a, b, d_ = c[t[0]], c[t[1]], c[t[2]]
            ar = (b[0] - a[0]) * (d_[1] - a[1]) - (b[1] - a[1]) * (d_[0] - a[0])
            if abs(ar) < 1e-3: continue
            for k in ((t[0], t[2], t[1]) if ar > 0 else t):    # face up
                key = (round((c[k][0] - x0) * 200), round((c[k][1] - z0) * 200))
                if key not in seen: seen[key] = len(gv) - base; gv.append(key)
                gi.append(seen[key])
    tiles.append([li, tx, tz, base, len(gv) - base, start, len(gi) - start])
log('ground verts', len(gv), 'tris', len(gi) // 3, 'max tile verts', max(t[4] for t in tiles))

# edges with a face: kerbs (road side), quay walls
def rings_of(g): return [np.array(r.coords) for p in polys(g) for r in [p.exterior, *p.interiors]]
frame = PLAY.exterior.buffer(1.0); shapely.prepare(frame)
kerb_lines = [dens(r, 8) for r in rings_of(surf)]
quay = [dens(r, 8) for r in rings_of(play_land.simplify(.2)) if len(r) > 3]
wide_shore = [r for r in rings_of(land.simplify(4)) if len(r) > 3]

# ------------------------------------------------------------------ buildings
items, parts = [], []
for e in list(bw.values()) + br:
    t = tags(e)
    if not ('building' in t or 'building:part' in t) or t.get('location') == 'underground' or num(t.get('layer'), 0) < 0 or t.get('building') in ('no', 'roof_', 'construction_'): continue
    a = area_of(e, bn, bw)
    if a is None or a.is_empty or a.area < 6: continue
    (parts if 'building:part' in t and 'building' not in t else items).append((e, t, a))
OPERA = next(a for e, t, a in items if e['id'] == 9596872)
skip_zone = unary_union([OPERA.buffer(4)] + [a.buffer(3) for e, t, a in items + parts if 'Harbour Bridge' in t.get('name', '')])
tower = next(a for e, t, a in items + parts if t.get('name') == 'Sydney Tower')
ptree = STRtree([p[2] for p in parts])
KNOWN = {'Chifley Tower': 244, 'Citigroup Centre': 243, 'Deutsche Bank Place': 240, 'Greenland Centre': 237, 'Salesforce Tower': 263, 'Governor Phillip Tower': 227, 'Governor Macquarie Tower': 145, 'Aurora Place': 219,
         'MLC Centre': 228, '25 Martin Place': 228, 'World Tower': 230, 'Australia Square': 170, 'Grosvenor Place': 180, 'Quay Quarter Tower': 216, 'International Towers': 200, 'Suncorp Place': 193, 'AMP Building': 117, 'Gateway': 160,
         'Quay West': 138, '1 Bligh': 139, 'Ernst': 222, 'Latitude': 222, 'ANZ Tower': 195, '161 Castlereagh': 195, 'Lumiere': 151, 'Meriton Suites Kent': 150, 'Sydney Place': 263, 'One Barangaroo': 271, 'Crown Towers': 271}
bl, whole, podiums = [], [], []
def height(t, a, part):
    n = t.get('name', '')
    for k, v in KNOWN.items():
        if k.lower() in n.lower() and num(t.get('height'), 0) < v and num(t.get('building:levels'), 30) > 14: return float(v)
    h = num(t.get('height'))
    if h: return h
    lv = num(t.get('building:levels'))
    kind = t.get('building') or t.get('building:part')
    fl = 3.15 if kind in ('apartments', 'residential', 'house', 'terrace', 'hotel', 'detached', 'semidetached_house') else 3.8
    if lv: return min(232, max(3.2, lv * fl + (2.5 if lv > 12 else .8) + num(t.get('roof:levels'), 0) * 2.5))
    return None
HER = re.compile(r'GPO|Post Office|Customs House|Town Hall|Lands Dep|Queen Victoria Building|Treasury|Barracks|Museum|Library|Church|Cathedral|Conservatorium|Parliament|Mint|Strand Arcade|Synagogue|Courthouse|Court House|Art Gallery|Observatory|Bank of New South|State Theatre|Government House|Terminal|Central$|Burns Philp|Paddy')
def style(t, h, a, e):
    k = t.get('building') or t.get('building:part'); m = t.get('building:material') or t.get('building:facade:material') or ''; n = t.get('name', '') + t.get('alt_name', ''); r = h01(e['id'])
    y = num(t.get('start_date'), 0) or 0
    if k in ('roof', 'carport') or t.get('amenity') == 'shelter': return 9
    if m in ('sandstone', 'stone') or k in ('church', 'cathedral') or HER.search(n) or t.get('heritage') or (0 < y < 1915): return 2
    if m == 'brick' or k in ('warehouse',): return 3
    if m in ('glass', 'mirror'): return 0
    if k in ('house', 'terrace', 'detached', 'semidetached_house') or (k in ('residential', 'yes') and h < 11 and a.area < 220): return 6
    if k in ('apartments', 'residential') : return 5
    if h > 70: return 0 if r < .62 else 1
    if h > 38: return 1 if r < .55 else 0 if r < .85 else 5
    if h > 14: return 4 if r < .32 else 1 if r < .58 else 3 if r < .82 else 2
    return 4 if r < .5 else 3 if r < .85 else 2
COL = {'peru': (196, 152, 108), 'gold': (214, 170, 80), 'white': (232, 232, 228), 'grey': (150, 150, 150), 'black': (40, 40, 42), 'beige': (222, 210, 184), 'orange': (206, 130, 70), 'brown': (120, 84, 60), 'red': (150, 62, 50), 'lightskyblue': (150, 196, 230), 'saddlebrown': (120, 80, 50), 'lightgray': (205, 205, 205)}
def colour(s):
    if not s: return 0
    s = s.strip().lower()
    if s in COL: r = COL[s]
    elif re.match(r'^#[0-9a-f]{3}$', s): r = tuple(int(c * 2, 16) for c in s[1:])
    elif re.match(r'^#[0-9a-f]{6}$', s): r = tuple(int(s[i:i + 2], 16) for i in (1, 3, 5))
    else: return 0
    return r[0] << 16 | r[1] << 8 | r[2] or 1
# How the best-known buildings really look: name -> style, wall colour, roof colour, and the window proportions s2-s4 of js/buildings.js
G = 0x6f9a86     # weathered copper
LOOK = [(re.compile(k), v) for k, v in {
    r'Queen Victoria Building': (2, 0xc49f68, G, .3, .9, .3), r'^Sydney Town Hall': (2, 0xc6a26a, G, .5, .9, .3), r'General Post Office|^GPO|^No\.? 1 Martin': (2, 0xc3a16f, 0, .3, .9, .3),
    r'Customs House': (2, 0xcbb083, 0, .4, .9, .3), r'Department of Lands': (2, 0xc7a570, G, .4, .9, .3), r'Chief Secretary|^Department of Education|Treasury|Challis House|Darlinghurst Law': (2, 0xc8a878, 0, .4, .9, .3),
    r'St Mary.s Cathedral$|St Andrew.?s Cathedral|Great Synagogue|Uniting Church|Scots Presb|Garrison Church': (2, 0xc4a57a, 0x55595c, .8, .9, .3), r'State Library|Mitchell Library|Art Gallery of|^Australian Museum|Government House|Conservatorium|Sydney Hospital|Royal Automobile': (2, 0xcdb084, 0, .6, .4, .3),
    r'^Central$|Central Station': (2, 0xc9a874, 0, .5, .9, .3), r'State Theatre': (2, 0xcabb9c, 0, .2, .9, .3), r'Dymocks': (4, 0xe3dac6, 0, .2, .3, .5), r'Strand': (4, 0xd9c3a5, 0, .2, .3, .5), r'David Jones': (2, 0xccb58c, 0, .7, .2, .3),
    r'Commonwealth Bank Building|Commonwealth Savings': (2, 0xcfbd9b, 0, .3, .2, .3), r'Hyde Park Barracks|St James.? Church': (3, 0xb8754c, 0x5b5148, .8, .9, .3), r'Parliament of New|^The Mint|Sydney Mint': (4, 0xe0d3b4, 0, .8, .3, .5),
    r'BMA House': (4, 0xd7c29a, 0, .2, .2, .5), r'^Astor Ap': (4, 0xbfb39e, 0, .3, .3, .5), r'Paddy': (3, 0x9a5b40, 0, .8, .3, .3), r'Museum of Contemporary': (2, 0xc9ab77, 0, .5, .2, .3), r'Radisson (Blu|Plaza)': (2, 0xc2a57d, 0, .4, .9, .3),
    r'Town Hall House': (1, 0xa79e91, 0, .3, .8, .2), r'Australia Square': (1, 0xdcd7cb, 0, .1, .7, .2), r'25 Martin Place|MLC Centre': (1, 0xe3ded3, 0, .6, .9, .2), r'IBM Building': (1, 0xbcb7ac, 0, .0, .9, .2), r'Grosvenor Place': (1, 0xdad8d1, 0, .3, .9, .2), r'Royal Exchange B': (1, 0x9d8f80, 0, .3, .6, .6),
    r'Norwich House|Federal Law Courts': (1, 0xa99e90, 0, .3, .7, .6), r'Shangri-La|Four Seasons|Intercontinental|InterContinental': (1, 0xc6b7a2, 0, .3, .3, .6), r'Quay Quarter': (1, 0xdedfdb, 0, .4, .9, .2), r'Governor (Phillip|Macquarie)': (1, 0xa8a8a0, 0, .2, .3, .6),
    r'Chifley Tower': (1, 0xb39b90, 0, .2, .2, .6), r'Citigroup|Angel Place|Darling Park': (1, 0xa3a5a1, 0, .1, .2, .2), r'Bennelong Apartments|Opera Quays|Quay Grand': (5, 0xd3c7b1, 0, .2, .3, .5),
    r'Aurora Place': (0, 0xdde6e5, 0, .4, .3, .2), r'Deutsche Bank': (0, 0xa9b6bc, 0, .7, .3, .7), r'1 Bligh|One Bligh': (0, 0xb6cad0, 0, .4, .3, .8), r'Salesforce': (0, 0x5a86ad, 0, .7, .3, .7), r'^Tower [123]$|International Tower': (0, 0x87a19a, 0, .5, .8, .7),
    r'Crown (Sydney|Towers)': (0, 0xa6bccb, 0, .3, .3, .8), r'Westpac Place|EY Centre|Ernst': (0, 0x8297a5, 0, .4, .3, .7), r'^Gateway': (0, 0x2f8c96, 0, .4, .3, .3), r'Waldorf Astoria|One Circular Quay': (0, 0xb88d4a, 0, .4, .3, .7), r'Capitol Theatre|Grace Hotel': (4, 0xd8c39c, 0, .2, .3, .5), r'Reserve Bank': (1, 0x6d6a66, 0, .3, .9, .2), r'Hilton Sydney': (0, 0x8b98a0, 0, .4, .3, .3), r'AMP Building': (0, 0x8f9488, 0, .3, .8, .2), r'Qantas House': (0, 0x5e8f86, 0, .3, .3, .3), r'The Ribbon': (0, 0x8d8a80, 0, .3, .8, .8),
}.items()]
def look(name):
    v = next((v for k, v in LOOK if name and k.search(name)), None)
    if not v: return None
    fr = lambda x: x - math.floor(x)
    return *v[:3], min(range(1, 256), key=lambda i: sum((fr(i / 255 * m) - w) ** 2 for m, w in zip((7.31, 13.7, 29.3), v[3:])))
for e, t, a in items:
    if a.representative_point().within(skip_zone) or not a.intersects(PLAY): continue
    k = [parts[i] for i in ptree.query(a, predicate='intersects') if parts[i][2].representative_point().within(a)]
    if k and sum(p[2].area for p in k) > a.area * .55 and 'building:part' not in t:
        whole.append(a)
        # what the parts leave open inside the outline is the podium, whose height is the outline's own when that is not the tower's
        lv, ht = num(t.get('building:levels'), 0), num(t.get('height'), 0); h = lv * 3.9 + 1 if 0 < lv <= 12 else ht if 0 < ht < 35 else min([12] + [q for p in k if not num(p[1].get('min_height'), num(p[1].get('building:min_level'), 0)) and (q := height(p[1], p[2], 1))])
        glass = {} if t.get('building') not in ('office', 'commercial', 'retail', 'mixed', 'yes') or look(t.get('name', '')) else {'building:material': t.get('building:material') or 'glass'}
        for p in [] if 'Bligh' in t.get('name', '') else polys(a.difference(unary_union([p[2] for p in k])).buffer(-1.2, join_style='mitre').buffer(1.2, join_style='mitre')):      # 1 Bligh Street stands over open steps
            if p.area > 30: bl.append([e, {**t, **glass, 'height': h}, p, h]); podiums.append(p.area)
        continue
    bl.append([e, t, a, height(t, a, 0)])
for e, t, a in parts:
    if a.representative_point().within(skip_zone) or t.get('name') == 'Sydney Tower' or not a.intersects(PLAY) or t.get('building:part') in ('no', 'steps') or (num(t.get('height'), 0) > 70 and a.distance(tower) < 12): continue
    bl.append([e, t, a, height(t, a, 1)])
log('podiums', len(podiums), 'm2', round(sum(podiums)))
known_h = [(b[2].centroid.coords[0], b[3]) for b in bl if b[3]]
kt = STRtree([Point(c) for c, _ in known_h])
for b in bl:
    if b[3] is None:
        near = [known_h[i][1] for i in kt.query(b[2].centroid.buffer(70))]
        b[3] = min(24, max(4, (float(np.median(near)) if near else 8) * (.7 + .4 * h01(b[0]['id'])))) if b[2].area > 60 else 4
ROOF = {'flat': 0, 'gabled': 1, 'hipped': 1, 'pyramidal': 2, 'dome': 3, 'round': 3, 'spherical': 3, 'skillion': 0, 'saltbox': 1}
def ty(t):           # a light rail track with its heights
    if t.up: return [(*V[i], float(Zv[i])) for i in t.seq]
    c = shapely.get_coordinates(t.line.segmentize(12)); return [(float(x), float(z), float(y)) for (x, z), y in zip(c, sydney_rail.at(*rail_y[id(t)], c))]
tramY = stations.heights([ty(t) for t in tracks]); trainY = stations.heights(rail_lines + [o.pts for o in lines if o in heavy])
all_track = unary_union([t.line for t in tracks] + [LineString(l) for l in rail_lines] + [o.line for o in heavy])
bb, bp = [], []     # per-building records, and ring points
solid, solid_top, roofs, raised = [], [], [], []
walls, info = [], {}      # every ground-floor wall, and what its building is, for fronts.py
named = [i for i in items if i[1].get('name')]; nt = STRtree([i[2] for i in named]); seen_looks = defaultdict(int)
blt = STRtree([b[2] for b in bl]); base_of = lambda t: num(t.get('min_height'), num(t.get('building:min_level'), 0) * 3.6); down = []
for k, (e, t, a, h) in enumerate(bl):      # parts that begin in mid-air
    mh = base_of(t); m = a.representative_point()
    if t.get('building') == 'train_station' and a.intersects(all_track) and (y := trainY(m.x, m.y, 12)) and y - float(hgt(m.x, m.y)) > 4: bl[k][3] = y - 1.25 - float(hgt(m.x, m.y)); bl[k][1] = {**t, 'building:colour': '#b9b4a8'}; continue      # the hall below the tracks
    if mh < 2.5 or t.get('name') == 'Sydney Tower' or style(t, h, a, e) == 9: continue
    f = a.difference(unary_union([bl[j][2] for j in blt.query(a, predicate='intersects') if j != k and base_of(bl[j][1]) < mh - .5 and bl[j][3] >= mh - 1.5]).buffer(.1))
    if f.area < max(15, a.area * .3): continue
    if 'Chifley' not in t.get('name', '') and any(w.intersection(f).area > f.area * .5 for w in whole): down.append(k)      # the building's outline is on the ground there: its lower floors were never drawn as a part
    else: raised += [(p, float(hgt(*p.representative_point().coords[0])) + mh) for p in polys(f) if p.area > 15]
for k in down: bl[k][1] = {q: v for q, v in bl[k][1].items() if q not in ('min_height', 'building:min_level')}
log('parts brought down to the ground', len(down), 'standing on posts', len(raised))
# two drawings of one place (a building's outline and its parts, or parts that overlap) would both draw the same wall, and the two flicker: the one that hides the other keeps the place
mid_of = lambda a: float(np.median(hgt(*np.array(a.simplify(.12).exterior.coords)[:-1].T))); solids = [style(t, h, a, e) != 9 for e, t, a, h in bl]; reach_ = [(lo if (lo := base_of(b[1])) >= 2.5 else 0, b[3]) for b in bl]
first = sorted((k for k in range(len(bl)) if solids[k]), key=lambda k: (-reach_[k][1], reach_[k][0], -bl[k][2].area)); rank = {k: i for i, k in enumerate(first)}; blt = STRtree([b[2] for b in bl]); left = {}; tidy = lambda g: [q for q in polys(g.buffer(-.2, join_style='mitre').buffer(.2, join_style='mitre')) if q.area > 3]
for k in first:      # the tallest first; left: what remains of each, with the height it begins at
    a, (lo, hi) = bl[k][2], reach_[k]; over = [j for j in blt.query(a, predicate='intersects') if j != k and solids[j] and rank[j] < rank[k] and bl[j][2].intersection(a).area > .3]
    hide = [q for j in over for q, l in left.get(j, [(bl[j][2], reach_[j][0])]) if l <= lo + .5]; g = unary_union(hide) if hide else None
    if g is not None and g.intersection(a).area > .3: left[k] = [(q, lo) for q in tidy(a.difference(g))]
    for j in over:      # a tower drawn from inside its podium begins on the podium's roof
        new = []
        for q, l in left.get(j, [(bl[j][2], reach_[j][0])]):
            if lo < l < hi - .2 and q.intersection(a).area > 3: new += [(u, hi - .2) for u in tidy(q.intersection(a))] + [(u, l) for u in tidy(q.difference(a))]
            else: new.append((q, l))
        if new != left.get(j, [(bl[j][2], reach_[j][0])]): left[j] = new
log('buildings cut where another hides them', len(left), 'gone', sum(not c for c in left.values()))
bl = [[b[0], {**b[1], 'min_height': l} if l > reach_[k][0] + .1 else b[1], q, b[3], mid_of(b[2])] for k, b in enumerate(bl) if k in left for q, l in left[k]] + [b for k, b in enumerate(bl) if k not in left]
# where a street runs through a building the house stands over it, and where a bridge does the house is lower there
cars = [o for o in lines if getattr(o, 'k', 99) <= 9]; ct = STRtree([o.line for o in cars]); split = []; opened = 0
def level(o, q):
    c = np.array(o.pts); d = np.r_[0, np.cumsum(np.hypot(*np.diff(c[:, :2], axis=0).T))]; return float(np.interp(o.line.project(q) / max(o.line.length, 1e-6) * d[-1], d, c[:, 2])) if o.up else float(hgt(q.x, q.y))
for b in bl:
    a, h = b[2], b[3]; near_ = [cars[j] for j in ct.query(a, predicate='intersects')] if style(b[1], h, a, b[0]) != 9 else []; bits = []
    for o in near_:
        run = o.line.intersection(a)
        if run.length < 4: continue
        g = b[4] if len(b) > 4 else mid_of(a); ys = [level(o, run.interpolate(d)) for d in np.arange(0, run.length, 2.)] if run.geom_type == 'LineString' else [level(o, q.interpolate(.5, normalized=True)) for q in run.geoms if q.length > 0]; lo, hi = min(ys), max(ys)
        if g + h < lo - .5 or g + base_of(b[1]) > hi + 4: continue
        way = o.line.buffer(max(o.wl, o.wr) + .8, cap_style='flat'); cut = b[2].intersection(way)
        if cut.area < 3: continue
        opened += 1; b = [b[0], b[1], b[2].difference(way), h, g]; plain = {q: v for q, v in b[1].items() if q not in ('min_height', 'building:min_level')}
        if lo - g > 4.2: bits.append([b[0], plain, cut, lo - 1.7 - g, g])
        elif h > hi + 7.7 - g: bits.append([b[0], {**plain, 'min_height': hi + 5.2 - g}, cut, h, g])
    split += [[b[0], b[1], q, *b[3:]] for q in tidy(b[2]) if q.area > 60] + [[x[0], x[1], q, *x[3:]] for x in bits for q in tidy(x[2])] if bits or b[2] is not a else [b]
bl = split; log('streets and bridges led through buildings', opened)
for e, t, a, h, *mid in sorted(bl, key=lambda b: b[3]):
    # a part takes the name of the building it belongs to
    own = t.get('name') or next((n for i in nt.query(a.representative_point(), predicate='within') for n in [tags(named[i][0])['name']] if look(n)), ''); lk = look(own); seen_looks[own] += bool(lk)
    st = style(t, h, a, e); st = lk[0] if lk and st != 9 else st; mh = num(t.get('min_height'), (num(t.get('building:min_level'), 0)) * 3.6)
    if st == 9:
        h = min(h, 5.0) if not num(t.get('height')) else h; mh = max(mh, h - .35)
        if not num(t.get('height')):      # high enough for what runs beneath it
            m = a.representative_point(); g0 = float(np.median(hgt(*np.array(m.coords[0]).reshape(2, 1)))); need = [y + 4.9 for y in [tramY(m.x, m.y, max(6, a.area ** .5 / 2)), trainY(m.x, m.y, max(6, a.area ** .5 / 2))] if y is not None and a.intersects(all_track)] + [g0 + 4.8] * a.intersects(surf)
            h = max([h] + [y - g0 + .35 for y in need]); mh = h - .35
    rs_ = t.get('roof:shape')
    for p in polys(a.simplify(.12)):
        p = shapely.geometry.polygon.orient(p, 1)
        c = np.array(p.exterior.coords)[:-1]; gh = hgt(c[:, 0], c[:, 1]); base = float(gh.min()); mg = mid[0] if mid else float(np.median(gh)); top = mg + h
        roof = ROOF.get(rs_, 1 if st == 6 and p.area < 400 and h01(e['id'], 2) < .8 else 0)
        if len(p.interiors) or (roof == 1 and len(c) > 8): roof = 0 if roof == 1 else roof
        if st == 6 and roof == 1 and not num(t.get('height')): top += min(2.6, h * 3 / 7)      # the floors of a house end at the eaves (eaveOf in js/frontage.js), its roof comes on top
        i = len(bb); rings = [p.exterior, *p.interiors]
        bb.append([len(bp) // 2, len(rings), round(base * 10), round((mg + mh) * 10) if mh else round(base * 10) - 5, round(top * 10), st, roof, lk[1] if lk else colour(t.get('building:colour') or t.get('colour')), lk[2] if lk and lk[2] else colour(t.get('roof:colour')), lk[3] if lk else round(h01(e['id'], 3) * 255), round(mg * 10)])
        for r in rings:
            q = np.array(r.coords)[:-1]; bp.append(len(q)); bp.append(0)
            for x, z in q: bp.append(round((x - X0 + 300) * 12)); bp.append(round((z - Z0 + 300) * 12))
        if mh < 3 and st != 9: solid.append(p); solid_top.append((p, top))
        if st == 9: roofs.append((p, mg + mh, bool(re.search('Central', next((tags(named[j][0])['name'] for j in nt.query(p.buffer(1), predicate='intersects')), '')))))
        if mh < 1 and h > 2.8 and st != 9:
            name = own or next((tags(named[j][0])['name'] for j in nt.query(a.representative_point(), predicate='within')), ''); info[i] = dict(id=e['id'], use=t.get('building') or t.get('building:part') or '', name=name, stone=bool(HER.search(name)) and not re.search('Queen Victoria|Strand|State Theatre|Paddy|Terminal', name))
            walls += [(q, r, i, st, h, k) for k, (q, r) in enumerate(zip(p.exterior.coords, p.exterior.coords[1:]))]
print(sorted([(round(b[3]), tags(b[0]).get('name', '?')[:24]) for b in bl], reverse=True)[:26])
log('known looks', sum(seen_looks.values()), 'pieces', sorted(k for k, v in seen_looks.items() if v))
log('buildings', len(bb), 'points', len(bp) // 2, 'tallest', max(b[4] for b in bb) / 10)

# ------------------------------------------------------------------ shops, lobbies, arcades and garage doors at street level
at_grade = lambda t: not num(t.get('layer'), 0) and not num(t.get('level'), 0) and t.get('tunnel') in (None, 'no', 'building_passage')
streets = [(t.get('name', ''), LineString([rn[n] for n in w['nodes'] if n in rn]), t['highway']) for w in rw.values() if len(w['nodes']) > 1 and (t := tags(w)).get('highway') in ('primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'pedestrian', 'service', 'trunk', 'primary_link', 'busway') and at_grade(t)]
ways_in = [(*rn[e['id']], 'car' if t.get('amenity') == 'parking_entrance' or t.get('entrance') == 'garage' or t.get('door') == 'overhead' else 'main' if t['entrance'] == 'main' else 'door') for e in rtn if (t := tags(e)).get('amenity') == 'parking_entrance' or t.get('entrance') not in (None, 'emergency', 'no') and not num(t.get('level'), 0)]
so = STRtree(solid)
for w in rw.values():
    t = tags(w); kind = 'car' if t.get('highway') == 'service' else 'arcade' if t.get('highway') in ('footway', 'corridor', 'pedestrian', 'path') and (t.get('indoor') in ('yes', 'corridor') or t.get('covered') == 'yes' or t.get('tunnel') == 'building_passage') else None
    if not kind or not at_grade(t) or len(w['nodes']) < 2: continue
    line = LineString([rn[n] for n in w['nodes'] if n in rn])
    for j in so.query(line, predicate='intersects'):
        x = line.intersection(solid[j].exterior); ways_in += [(*q.coords[0], kind) for q in getattr(x, 'geoms', [x]) if q.geom_type == 'Point']
front = fronts.build((f'{OSM}/p.json', f'{OSM}/places.json'), dict(xy=xy, hgt=hgt, num=num, log=log, walls=walls, info=info, mall=mall, surf=surf, solid=solid, roads=streets, ways_in=ways_in))

# ------------------------------------------------------------------ trees, lamps, parked cars, stops
def poisson(geom, r, seed):
    rng = np.random.default_rng(seed); out = []; grid = {}
    x0, z0, x1, z1 = geom.bounds; n = int((x1 - x0) * (z1 - z0) / (r * r) * 1.6)
    pts = np.column_stack([rng.uniform(x0, x1, n), rng.uniform(z0, z1, n)]); shapely.prepare(geom)
    for x, z in pts[shapely.contains_xy(geom, pts[:, 0], pts[:, 1])]:
        c = (int(x // r), int(z // r))
        if all(math.dist((x, z), q) >= r for i in (-1, 0, 1) for j in (-1, 0, 1) for q in grid.get((c[0] + i, c[1] + j), ())):
            grid.setdefault(c, []).append((x, z)); out.append((x, z))
    return out
solid_u = unary_union(solid); shapely.prepare(solid_u)
hyde = box(*[v for p in (xy(151.2093, -33.8698), xy(151.2125, -33.8775)) for v in p]); shapely.prepare(hyde)
trees = []
for e in rtn:
    t = tags(e)
    if t.get('natural') != 'tree': continue
    x, z = rn[e['id']]
    if not PLAY.contains(Point(x, z)) or shapely.contains_xy(solid_u, x, z) or shapely.contains_xy(surf, x, z): continue
    s = (t.get('species') or '') + (t.get('genus') or '') + (t.get('leaf_type') or '')
    k = 2 if re.search('palm|Phoenix|Jubaea|Livistona|Washingtonia', s, re.I) else 3 if 'Jacaranda' in s else 1 if 'Ficus' in s or shapely.contains_xy(hyde, x, z) else 0 if h01(e['id']) < .72 else 4
    trees.append((x, z, k))
have = STRtree([Point(t[:2]) for t in trees])
fill = unary_union([wood, green.buffer(-3)]).intersection(PLAY).difference(unary_union([surf.buffer(2), paths.buffer(.6), solid_u.buffer(2), mall.buffer(1), ponds.buffer(1), rails, piers.buffer(1)]))
pitch = [area_of(e, ln, lw) for e in lw.values() if tags(e).get('leisure') == 'pitch']
fill = fill.difference(unary_union([p for p in pitch if p]))
for x, z in poisson(fill, 11, 5):
    if not len(have.query(Point(x, z).buffer(8))): trees.append((x, z, 1 if h01(x) < .4 else 4 if h01(x) < .75 else 0))
shrubs = [p for p in poisson(fill, 7, 9) if h01(p[0]) < .5] + [(x + math.cos(k * 2.4) * (r - 1.4) * math.sqrt((k + .5) / m), z + math.sin(k * 2.4) * (r - 1.4) * math.sqrt((k + .5) / m)) for x, z, r, _ in isles if r > 2.2 and h01(x) < .6 for m in [max(1, round((r - .9) ** 2 * .5))] for k in range(m)]
lamps = [rn[e['id']] for e in rtn if tags(e).get('highway') == 'street_lamp' and PLAY.contains(Point(rn[e['id']]))]
lamp_dir = []
lt = STRtree([Point(p) for p in lamps]); extra = []
for e in outer:
    o = e['o']
    if o.up and o.k > 1: continue
    l = LineString([p[:2] for p in e['pts']]); ys = [p[2] for p in e['pts']]; s = 14
    while s < l.length - 8:
        sd = 1 if int(s / 28) % 2 else -1
        off_ = (o.wr + .7) if sd > 0 else -(o.wl + .7)
        a, b = l.interpolate(s - .5), l.interpolate(s + .5); x, z = a.x - (b.y - a.y) * off_, a.y + (b.x - a.x) * off_
        if (o.up or not shapely.contains_xy(surf, x, z)) and PLAY.contains(Point(x, z)) and not len(lt.query(Point(x, z).buffer(16))) and not shapely.contains_xy(solid_u, x, z): extra.append((x, z, o.up, e, s))
        s += 28
kept = []; grid = defaultdict(list)
for q in extra:
    c = (int(q[0] // 18), int(q[1] // 18))
    if any(math.dist(q[:2], r[:2]) < 15 for i in (-1, 0, 1) for j in (-1, 0, 1) for r in grid[(c[0] + i, c[1] + j)]): continue
    grid[c].append(q); kept.append(q)
rl2 = [LineString([p[:2] for p in e['pts']]) for e in outer]; rt2 = STRtree(rl2)
lamp_out = []
def y_on(e, s):
    acc = 0
    for a, b in zip(e['pts'], e['pts'][1:]):
        d_ = math.dist(a[:2], b[:2])
        if acc + d_ >= s: return a[2] + (b[2] - a[2]) * (s - acc) / max(d_, .01)
        acc += d_
    return e['pts'][-1][2]
for q in [(*p, False, None, 0) for p in lamps] + kept:
    p = Point(q[:2]); i = rt2.nearest(p); n = rl2[i].interpolate(rl2[i].project(p))
    y = y_on(q[3], q[4]) if q[2] else float(hgt(q[0], q[1])) + .15
    lamp_out.append([round(q[0], 1), round(q[1], 1), round(y, 1), round(math.atan2(n.x - q[0], n.y - q[1]), 2)])
stops_ = [[round(rn[e['id']][0], 1), round(rn[e['id']][1], 1), int(tags(e).get('shelter') != 'no')] for e in rtn if tags(e).get('highway') == 'bus_stop' and PLAY.contains(Point(rn[e['id']])) and not shapely.contains_xy(solid_u, *rn[e['id']])]
log('trees', len(trees), 'shrubs', len(shrubs), 'lamps', len(lamp_out), 'stops', len(stops_))

# ------------------------------------------------------------------ light rail: chain the track pieces into lines
tr = []
left = [t for t in tracks]
ends = defaultdict(list)
for t in left: ends[t.ids[0]].append(t); ends[t.ids[-1]].append(t)
used = set()
def grow(ch, end):
    while True:
        n = ch[-1][1] if end else ch[0][0]
        pt = ch[-1][2][-2:] if end else ch[0][2][1::-1]
        best = None
        for t in ends[n]:
            if id(t) in used: continue
            p = ty(t); p = p if t.ids[0] == n else p[::-1]
            v, w_ = (pt[1][0] - pt[0][0], pt[1][1] - pt[0][1]), (p[1][0] - p[0][0], p[1][1] - p[0][1])
            c = (v[0] * w_[0] + v[1] * w_[1]) / (math.hypot(*v) * math.hypot(*w_) or 1)
            if c > .85 and (best is None or c > best[0]): best = (c, t, p)
        if not best: return
        _, t, p = best; used.add(id(t)); far = t.ids[-1] if t.ids[0] == n else t.ids[0]
        ch.append((n, far, p)) if end else ch.insert(0, (far, n, p[::-1]))
for t in sorted(left, key=lambda t: -t.line.length):
    if id(t) in used: continue
    used.add(id(t)); ch = [(t.ids[0], t.ids[-1], ty(t))]; grow(ch, 1); grow(ch, 0)
    pts = []
    for _, _, p in ch: pts += p if not pts else p[1:]
    L = sum(math.dist(a[:2], b[:2]) for a, b in zip(pts, pts[1:]))
    if L > 60: tr.append([round(L)] + [round(v, 2) for p in pts for v in p])
log('tram lines', [t[0] for t in tr])

# ------------------------------------------------------------------ stations, posts and piers
built = stations.build(f'{OSM}/x.json', dict(xy=xy, hgt=hgt, polys=polys, dens=dens, PLAY=PLAY, num=num, log=log, decks=decks, tracks=[(ty(t), t.up) for t in tracks], rails=rail_lines, surf=surf, solid=solid_top, land=land, roofs=roofs, raised=raised,
                       no_pier=lambda x, z: 0 < span.project(Point(x, z)) < span.length and span.distance(Point(x, z)) < 40))
# ------------------------------------------------------------------ maps: road distance, sky visibility, roof height
MW, MH = int(NX / MC), int(NZ / MC)
# wide land cover: 0 water, 1 city, 2 green, 3 road
wc = raster(land, WX0, WZ0, WNX // 8, WNZ // 8, 8.0); wc = raster(unary_union([green, wood]), WX0, WZ0, WNX // 8, WNZ // 8, 8.0, 2, wc)

# ------------------------------------------------------------------ backdrop buildings as boxes
wn, _, ww, wr = read('w'); far = []
rot_play = PLAY.buffer(-2)
for e in list(ww.values()) + wr:
    t = tags(e)
    if t.get('building') in ('roof', 'no') or num(t.get('layer'), 0) < 0: continue
    a = area_of(e, wn, ww)
    if a is None or a.is_empty or a.area < 45 or rot_play.intersects(a): continue
    c = a.centroid
    if not WIDE.contains(c): continue
    h = height(t, a, 0) or (6 if a.area < 300 else 9)
    r = a.minimum_rotated_rectangle
    if r.geom_type != 'Polygon': continue
    q = np.array(r.exterior.coords); u, v = q[1] - q[0], q[2] - q[1]; lu_, lv = np.hypot(*u), np.hypot(*v)
    f = math.sqrt(a.area / max(lu_ * lv, 1))
    m = q[:4].mean(0); wi, wj = (m[0] - WX0) / WC, (m[1] - WZ0) / WC
    b = float(ndimage.map_coordinates(HWide, [[wj], [wi]], order=1, mode='nearest')[0])
    far += [round((m[0] - WX0) * 5), round((m[1] - WZ0) * 5), round(lu_ * f * 10), round(lv * f * 10), round(math.atan2(-u[1], u[0]) * 1000), round(h * 10), round(b * 10)]
log('backdrop boxes', len(far) // 7)

# ------------------------------------------------------------------ write
blob = bytearray(); arrays = {}
def put(name, a, ty):
    a = np.asarray(a); b = a.astype(ty); assert np.all(np.abs(b.astype('f8') - a.astype('f8')) < 1), name
    while len(blob) % 4: blob.append(0)
    arrays[name] = [len(blob), int(b.size), ty]; blob.extend(b.tobytes())
def rings(rs, k=100, big='i4'):
    out = []
    for r in rs: out += [len(r), 0] + [int(round(v * k)) for p in r for v in p]
    return out
put('height', np.round(H * 100), 'i2'); put('wideHeight', np.round(HWide * 100), 'i2'); put('cover', np.asarray(wc), 'u1')
put('gv', np.array(gv).ravel(), 'u2'); put('gi', gi, 'u2'); put('gt', np.array(tiles).ravel(), 'i4')
put('kerbs', rings(kerb_lines), 'i4'); put('quay', rings(quay), 'i4'); put('shore', rings(wide_shore, 10), 'i4')
put('bb', np.array(bb).ravel(), 'i4'); put('bp', bp, 'u2')
put('trees', [v for x, z, k in trees for v in (round((x - X0) * 10), round((z - Z0) * 10), k)], 'u2'); put('shrubs', [v for x, z in shrubs for v in (round((x - X0) * 10), round((z - Z0) * 10))], 'u2')
put('far', far, 'i2') if max(far) < 32768 else put('far', far, 'i4')
def where(n, area=None):
    a = area or next(b[2] for b in bl if n in tags(b[0]).get('name', '')); r = a.minimum_rotated_rectangle; q = np.array(r.exterior.coords); u, v = q[1] - q[0], q[2] - q[1]
    c = a.centroid; return [round(c.x, 1), round(c.y, 1), round(math.atan2(-u[1], u[0]), 3), round(float(np.hypot(*u)), 1), round(float(np.hypot(*v)), 1), round(float(hgt(c.x, c.y)), 1)]
marks = dict(opera=where('', OPERA), tower=where('', tower), qvb=where('Queen Victoria Building'), townhall=where('Sydney Town Hall'), stmary=where("St Mary's Cathedral"), bridge=[round(v, 1) for v in (*BS, *BN)])
opera_ring = [round(v, 1) for p in max(polys(OPERA), key=lambda p: p.area).simplify(.5).exterior.coords for v in p]
json.dump(dict(origin=[LON0, LAT0, KX, KY], play=[X0, Z0, NX, NZ], wide=[WX0, WZ0, WNX, WNZ], hgrid=[HW, HH, HC], wgrid=[WW, WH, WC], map=[MW, MH, MC], cover=[WNX // 8, WNZ // 8], tile=TILE,
               layers=[l[0] for l in layers], arrays=arrays, names=names, edges=edges, turns=turns, junctions=junctions, phases=phases, crossings=xs, decks=decks, foot=dict(n=pv, e=pe),
               fronts=front, lamps=lamp_out, stops=stops_, trams=tr, isles=[[round(v, 2) for v in i[:3]] for i in isles], built=built, marks=marks, opera=opera_ring), open(f'{OUT}/city.json', 'w'), separators=(',', ':'))
open(f'{OUT}/city.bin', 'wb').write(blob)     # raw; tools/pack.mjs makes the file the page loads
log('wrote', len(blob) / 1e6, 'MB'); print({k: v[1] for k, v in arrays.items()})
