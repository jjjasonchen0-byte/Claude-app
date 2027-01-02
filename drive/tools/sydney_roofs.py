#!/usr/bin/env python3
"""Buildings no open map has: their roofs, read from the aerial photos of the NSW Government (Spatial Services, 1 m a pixel). Only outlines are kept, never a picture.
A small network learns what a roof is from the squares where Overture Maps knows a building on nearly every lot, then looks at the lots that have none.
  python3 sydney_roofs.py <data folder> learn      40 minutes on four cores; some squares are held back and say how good it is -> hi/roofnet.pkl
  python3 sydney_roofs.py <data folder>            -> hi/roofs.pkl, a list of polygons in metres, which sydney_tiles.py adds to the buildings
  python3 sydney_roofs.py <data folder> centre <osm folder>      the same for the centre, where the game's buildings come from OpenStreetMap -> <osm folder>/roofs.json for city.py
needs air/<i>_<j>.jpg (2048 m squares), ov/building.parquet, hi/lots.pkl;   jax, optax, pyarrow, shapely, scipy, pillow"""
import collections, json, math, os, pickle, sys, time
import numpy as np, shapely, pyarrow.parquet as pq
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from shapely import affinity
SRC = sys.argv[1]; LON0, LAT0, KX, KY = 151.2093, -33.8688, 92534.0, 110924.0; PAD, N = 24, 560      # a square of 512 m with 24 m around it
CORE, AREA = (-1500, -2740, 1540, 1996), (-32256, -14336, 11264, 22528); T0 = time.time(); log = lambda *a: print(f'{time.time() - T0:6.0f}s', *a, flush=True)
def load():
    """buildings and lots, each lot once"""
    t = pq.read_table(f'{SRC}/ov/building.parquet', columns=['geometry']); G = shapely.transform(shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False)), lambda c: np.column_stack([(c[:, 0] - LON0) * KX, (LAT0 - c[:, 1]) * KY]))
    R = [np.asarray(r) for _, r in pickle.load(open(f'{SRC}/hi/lots.pkl', 'rb')) if len(r) > 3]; P = shapely.make_valid(shapely.polygons([shapely.linearrings(np.vstack([r, r[:1]]) if (r[0] != r[-1]).any() else r) for r in R]))
    return G, P[np.unique(np.column_stack([np.round(shapely.get_coordinates(shapely.centroid(P)), 1), np.round(shapely.area(P))]), axis=0, return_index=True)[1]]
def photo(i, j):
    w = np.zeros((N, N, 3), np.uint8); X0, Z0 = i * 512 - PAD, j * 512 - PAD
    for a in range(X0 // 2048, (X0 + N) // 2048 + 1):
        for b in range(Z0 // 2048, (Z0 + N) // 2048 + 1):
            if os.path.exists(f := f'{SRC}/air/{a}_{b}.jpg'): w = np.maximum(w, np.asarray(Image.open(f).convert('RGB').crop((X0 - a * 2048, Z0 - b * 2048, X0 - a * 2048 + N, Z0 - b * 2048 + N))))
    return w
def draw(ps, i, j, line=False):
    im = Image.new('L', (N, N)); d = ImageDraw.Draw(im); o = np.array([i, j]) * 512 - PAD
    for p in shapely.get_parts(ps) if len(ps) else ():
        if p.geom_type == 'Polygon' and not p.is_empty: c = [tuple(v) for v in shapely.get_coordinates(p if line else p.exterior) - o]; d.line(c, fill=1) if line else d.polygon(c, fill=1)
    return np.asarray(im) > 0
around = lambda i, j: shapely.box(i * 512 - PAD, j * 512 - PAD, i * 512 + 512 + PAD, j * 512 + 512 + PAD)
def see(k): return np.concatenate([photo(*k), (draw(P[PT.query(around(*k))], *k, line=True) * 255).astype(np.uint8)[..., None]], -1)      # colour, and where one lot ends and the next begins
prep = lambda a: (a.astype(np.float32) / 255 - np.array([.4, .4, .37, 0], np.float32)) * np.array([4, 4, 4, 1], np.float32)

# ---- the network: down three steps and up again (a U-Net); pixels go in and come out in fours, which is four times as fast
def block(k, a, b): import jax, jax.numpy as J; return dict(w=jax.random.normal(k, (3, 3, a, b)) * (2 / (9 * a)) ** .5, b=J.zeros(b), g=J.ones(b))
def make(key, b=24, d=3):
    import jax, jax.numpy as J; k = iter(jax.random.split(key, 64)); w = [b * 2 ** i for i in range(d + 1)]; W = dict(d=[], u=[]); a = 16
    for c in w: W['d'].append([block(next(k), a, c), block(next(k), c, c)]); a = c
    for c in w[-2::-1]: W['u'].append([block(next(k), a + c, c), block(next(k), c, c)]); a = c
    W['o'] = dict(w=jax.random.normal(next(k), (1, 1, a, 4)) * .01, b=J.zeros(4)); return W
def net(W, x):
    import jax, jax.numpy as J; conv = lambda p, x: jax.lax.conv_general_dilated(x, p['w'], (1, 1), 'SAME', dimension_numbers=('NHWC', 'HWIO', 'NHWC'))
    def C(p, x): y = conv(p, x); n = y.reshape(*y.shape[:3], 8, -1); return jax.nn.relu(((n - n.mean((1, 2, 4), keepdims=True)) / J.sqrt(n.var((1, 2, 4), keepdims=True) + 1e-5)).reshape(y.shape) * p['g'] + p['b'])
    s = []; n, h, q, c = x.shape; x = x.reshape(n, h // 2, 2, q // 2, 2, c).transpose(0, 1, 3, 2, 4, 5).reshape(n, h // 2, q // 2, 4 * c)
    for i, (a, b) in enumerate(W['d']):
        if i: x = x.reshape(x.shape[0], x.shape[1] // 2, 2, x.shape[2] // 2, 2, -1).max((2, 4))
        x = C(b, C(a, x)); s.append(x)
    for (a, b), q in zip(W['u'], s[-2::-1]): x = J.repeat(J.repeat(x, 2, 1), 2, 2); x = C(b, C(a, J.concatenate([x, q], -1)))
    o = conv(W['o'], x) + W['o']['b']; return o.reshape(*o.shape[:3], 2, 2).transpose(0, 1, 3, 2, 4).reshape(n, h, -1)
def probs(keys, W):
    """how sure the net is of a roof, for every metre of a square, looked at twice: as it is and mirrored"""
    import jax; f = probs.f = getattr(probs, 'f', None) or jax.jit(lambda w, x: jax.nn.sigmoid(net(w, x))); V = np.stack([see(k) for k in keys]); a = np.asarray(f(W, prep(V))); return (a + np.asarray(f(W, prep(V[:, :, ::-1])))[:, :, ::-1]) / 2

def boxes(mask, x, z, cuts=2):
    """a few boxes that hold a roof, in the frame of its lot: cut in two wherever that leaves least air"""
    def fit(s):
        if s.sum() < 12: return None
        a, b = np.percentile(x[s], [2.5, 97.5]); c, d = np.percentile(z[s], [2.5, 97.5]); return a - .5, c - .5, b + .5, d + .5
    def air(s): r = fit(s); return 0 if r is None else (r[2] - r[0]) * (r[3] - r[1]) - s.sum()
    parts = [mask]
    for _ in range(cuts):
        best = None
        for n, s in enumerate(parts):
            w, tot = air(s), s.sum()
            if w < .16 * tot + 14: continue
            for v in (x, z):
                for c in np.arange(v[s].min() + 3.5, v[s].max() - 3.4):
                    a, b = s & (v < c), s & (v >= c)
                    if min(a.sum(), b.sum()) >= 18 and (q := w - air(a) - air(b)) > .1 * tot + 8 and (best is None or q > best[0]): best = q, n, a, b
        if best is None: break
        _, n, a, b = best; parts[n:n + 1] = [a, b]
    return [r for r in map(fit, parts) if r and min(r[2] - r[0], r[3] - r[1]) > 2.5]
def read(k, pr, lots, taken, least=45, want=.72):
    """roofs on some lots [(number, polygon)] of square k where nothing stands yet -> (number, polygon)"""
    o = np.array(k) * 512 - PAD; out = []
    for n, p in lots:
        big = p.area > 2500; lo, hi = np.maximum(np.array(p.bounds[:2]) - o, 0).astype(int), np.minimum(np.array(p.bounds[2:]) - o + 2, N).astype(int); a = np.s_[lo[1]:hi[1], lo[0]:hi[0]]; q = pr[a]
        if min(q.shape) < 4: continue
        zz, xx = np.mgrid[a]; xx = xx + o[0] + .5; zz = zz + o[1] + .5; ins = shapely.contains_xy(p.buffer(-.4), xx.ravel(), zz.ravel()).reshape(q.shape) & ~taken[a]; lab, c = nd.label(nd.binary_opening((q > .5) & ins, np.ones((3, 3)) if not big else np.ones((5, 5))))
        if not c: continue
        e = np.diff(shapely.get_coordinates(shapely.minimum_rotated_rectangle(p))[:4], axis=0); e = e[np.argmax(np.hypot(*e.T))]; t = math.atan2(e[1], e[0]); size = nd.sum(lab > 0, lab, range(1, c + 1))
        for s in np.argsort(-size)[:40 if big else 3]:
            m = lab == s + 1
            if size[s] < (200 if big else least) or q[m].mean() < (.85 if big else want): continue
            if size[s] > .78 * ins.sum() and p.area < 1200: g = p.buffer(-.15)      # a shop that fills its lot
            else:
                u = t
                if big: y, x = np.nonzero(m); r = np.diff(shapely.get_coordinates(shapely.minimum_rotated_rectangle(shapely.MultiPoint(np.column_stack([x, y]))))[:3], axis=0)[0]; u = math.atan2(r[1], r[0])      # on a wide lot a hall stands as it likes
                b = boxes(m, xx * math.cos(u) + zz * math.sin(u), zz * math.cos(u) - xx * math.sin(u), 4 if big else 2)
                if not b: continue
                g = affinity.rotate(shapely.union_all([shapely.box(*v) for v in b]), math.degrees(u), origin=(0, 0)).intersection(p.buffer(-.3))
            g = max(shapely.get_parts(g), key=shapely.area, default=g)
            if g.geom_type == 'Polygon' and g.area > least * .9: out.append((n, shapely.simplify(shapely.Polygon(g.exterior), .4)))
    return out
def inside(k): q = PT.query(shapely.box(k[0] * 512, k[1] * 512, k[0] * 512 + 512, k[1] * 512 + 512)); return q[(CP[q] // 512 == np.array(k)).all(1)]

def once(out):
    """lots lie over each other (flats, strata): one roof, once"""
    g = np.array(out, object); order = np.argsort(-shapely.area(g)); t = shapely.STRtree(g); keep = np.ones(len(g), bool); rank = np.empty(len(g), int); rank[order] = np.arange(len(g)); i, j = t.query(g, predicate='intersects'); z = (i != j) & (shapely.area(shapely.intersection(g[i], g[j])) > .25 * shapely.area(g[i])); drop = collections.defaultdict(list)
    for a, b in zip(i[z], j[z]): drop[a].append(b)
    for a in order: keep[a] = not any(keep[b] and rank[b] < rank[a] for b in drop[a])
    return g[keep]
def centre(osm, W):
    """OpenStreetMap leaves whole rows of terraces out. Where Overture has such a row it is cut at the lots, one house each; where it has nothing either, the photo is read"""
    e = json.load(open(f'{osm}/b.json'))['elements']; at = {n['id']: ((n['lon'] - LON0) * KX, (LAT0 - n['lat']) * KY) for n in e if n['type'] == 'node'}; way = {w['id']: [at[n] for n in w['nodes'] if n in at] for w in e if w['type'] == 'way'}; built = lambda w: w.get('tags', {}).get('building', w.get('tags', {}).get('building:part', 'no')) != 'no'
    K = [shapely.Polygon(way[w['id']]) for w in e if w['type'] == 'way' and built(w) and len(way[w['id']]) > 3] + [a for r in e if r['type'] == 'relation' and built(r) for a in shapely.get_parts(shapely.polygonize([shapely.LineString(way[m['ref']]) for m in r['members'] if m['type'] == 'way' and m['role'] != 'inner' and len(way.get(m['ref'], ())) > 1]))]; K = shapely.make_valid(np.array(K, object)); KT = shapely.STRtree(K)
    def cover(A): i, j = KT.query(A, predicate='intersects'); return np.array([shapely.area(shapely.intersection(shapely.union_all(K[q]), p)) if len(q) else 0 for p, q in zip(A, np.split(j, np.searchsorted(i, np.arange(1, len(A)))))])
    box = shapely.box(*CORE); M = G[GT.query(box, predicate='contains')]; h = pq.read_table(f'{SRC}/ov/building.parquet', columns=['height'])['height'].to_numpy()[GT.query(box, predicate='contains')]; q = (shapely.area(M) > 25) & (cover(M) < .25 * shapely.area(M)); M, h = M[q], h[q]; MT = shapely.STRtree(M); log('known to OpenStreetMap', len(K), 'only to Overture', len(M))
    L = np.nonzero((CP[:, 0] > CORE[0]) & (CP[:, 0] < CORE[2]) & (CP[:, 1] > CORE[1]) & (CP[:, 1] < CORE[3]) & (AP > 45) & (AP < 2500))[0]; L = L[cover(P[L]) < np.maximum(20, .1 * AP[L])]; out, left, high = [], collections.defaultdict(list), {}
    neat = lambda g: [shapely.simplify(shapely.Polygon(a.exterior), .3) for a in shapely.get_parts(g.buffer(-.9, join_style='mitre').buffer(.9, join_style='mitre')) if a.geom_type == 'Polygon' and a.area > 28]
    for n in L:
        q = MT.query(P[n], predicate='intersects'); own = [a for a in neat(shapely.union_all(M[q]).intersection(P[n].buffer(-.05)).difference(shapely.union_all(K[KT.query(P[n], predicate='intersects')]))) if a.area > 30] if len(q) else []; out += own
        if not own: left[int(CP[n, 0] // 512), int(CP[n, 1] // 512)].append((n, P[n]))
    known = len(out); lots = shapely.union_all(P[L]); out += [a for m in M for a in (neat(m.difference(lots)) if m.intersects(lots) else [m]) if a.area > 45]; whole = len(out) - known
    for k, l in left.items(): out += [g for _, g in read(k, probs([k], W)[0], l, nd.binary_dilation(draw(K[KT.query(around(*k))], *k) | draw(M[MT.query(around(*k))], *k), iterations=1), least=40)]
    # roads and railways have lots of their own, and from above a bridge can look like a roof
    e = json.load(open(f'{osm}/r.json'))['elements']; at = {n['id']: ((n['lon'] - LON0) * KX, (LAT0 - n['lat']) * KY) for n in e if n['type'] == 'node'}; ways = []
    for w in e:
        t = w.get('tags', {}); k, l = t.get('highway'), t.get('lanes', '')
        if w['type'] != 'way' or len(c := [at[n] for n in w['nodes'] if n in at]) < 2 or t.get('tunnel', 'no') != 'no' or not (k and k not in ('footway', 'steps', 'path', 'cycleway', 'corridor', 'pedestrian', 'elevator', 'platform', 'construction', 'proposed') or t.get('railway') in ('rail', 'light_rail')): continue
        ways.append(shapely.LineString(c).buffer(2 if k == 'service' or not k else 1.7 * max(2, int(l) if l.isdigit() else 2) + .6))
    ways = np.array(ways, object); wt = shapely.STRtree(ways); n = len(out); road = lambda a: shapely.area(shapely.union_all(ways[wt.query(a, predicate='intersects')]).intersection(a)) / a.area; slim = lambda a: a.area / a.minimum_rotated_rectangle.area; out = [a for a in out if road(a) < .2 and slim(a) > .55]; log('on a road or a railway, or no shape of a house', n - len(out))
    # the towers of the business district are all on the map: what is bare there is a square, a quay or a site (and dark between towers). The others here were looked at one by one: car parks, yards, a ramp
    none = shapely.union_all([shapely.box(-700, -1300, 600, 1150), *shapely.buffer(shapely.points([(394, 1484), (712, 1464), (-1294, 667), (-186, 1225), (-411, 1626), (380, -2151), (468, 1469), (746, 712), (774, 536), (775, 608), (807, 368), (877, 456)]), 6)]); n = len(out); out = [a for a in out if not none.intersects(a.centroid)]; log('known to be bare', n - len(out))
    g = once(out); R = []
    for a in g:
        q = MT.query(a, predicate='intersects'); t = [v for v in h[q] if v == v and v > 0]; r = np.hypot(*np.diff(shapely.get_coordinates(shapely.minimum_rotated_rectangle(a))[:3], axis=0).T); kind = 'terrace' if r.min() < 9 and a.area < 220 else 'house' if a.area < 260 else 'apartments' if a.area < 1200 else 'yes'; tall = max(t, default=0)      # terraces here have two floors, some three
        R.append(dict(kind=kind, **(dict(levels=3 if tall > 10 else 2) if kind in ('terrace', 'house') else dict(height=round(float(np.clip(tall, 9, 40)), 1))), ring=[[round(float(x), 2), round(float(z), 2)] for x, z in shapely.get_coordinates(shapely.orient_polygons(a))[:-1]]))
    json.dump(R, open(f'{osm}/roofs.json', 'w')); log('lots without a building', len(L), 'rows cut at the lots', known, 'whole', whole, 'from the photo', len(out) - known - whole, 'kept', len(R), dict(collections.Counter(r['kind'] for r in R)), round(sum(shapely.area(g))), 'm2')

def learn(steps=1500, B=8):
    import jax, jax.numpy as J, optax; ok = (AP > 100) & (AP < 4000); i, j = GT.query(P[ok], predicate='intersects'); has = np.bincount(i, np.minimum(shapely.area(G[j]), 400), ok.sum()) > 40; T = np.floor(CP[ok] / 512).astype(int); n = collections.Counter(map(tuple, T.tolist())); h = collections.Counter(map(tuple, T[has].tolist()))
    rng = np.random.default_rng(3); good = sorted(k for k in n if n[k] > 90 and h[k] > .97 * n[k]); rng.shuffle(good); good = [tuple(int(v) for v in k) for k in good][:564]; held, use = good[:14], good[14:]
    def sheet(k): q = PT.query(around(*k)); return np.concatenate([see(k), *(a.astype(np.uint8)[..., None] for a in (draw(G[GT.query(around(*k))], *k), draw(P[q][AP[q] < 4000], *k)))], -1)
    D = np.stack([sheet(k) for k in use]); log('squares', len(D)); W = make(jax.random.key(0)); op = optax.adamw(optax.warmup_cosine_decay_schedule(0, 2.5e-3, 60, steps, 1e-5), weight_decay=1e-4); st = op.init(W)
    def loss(W, x, y, m): o = net(W, x); p = jax.nn.sigmoid(o) * m; return (optax.sigmoid_binary_cross_entropy(o, y) * m).sum() / m.sum() + .5 * (1 - 2 * (p * y).sum() / ((p + y * m).sum() + 1))
    @jax.jit
    def step(W, st, x, y, m): l, g = jax.value_and_grad(loss)(W, x, y, m); u, st = op.update(g, st, W); return optax.apply_updates(W, u), st, l
    for s in range(steps):
        X = []
        for k in rng.integers(0, len(D), B): a, b = rng.integers(0, N - 256, 2); c = D[k, a:a + 256, b:b + 256]; c = c[::-1] if rng.random() < .5 else c; c = c[:, ::-1] if rng.random() < .5 else c; X.append(c.transpose(1, 0, 2) if rng.random() < .5 else c)
        X = np.stack(X); x = prep(X[..., :4]) * rng.uniform(.85, 1.18, (B, 1, 1, 1)).astype(np.float32); x[..., :3] += rng.uniform(-.25, .25, (B, 1, 1, 3)).astype(np.float32); W, st, l = step(W, st, x, X[..., 4].astype(np.float32), X[..., 5].astype(np.float32))
        if s % 100 == 99: log(s + 1, round(float(l), 3))
    W = jax.tree.map(np.asarray, W); pickle.dump(W, open(f'{SRC}/hi/roofnet.pkl', 'wb')); check(held, W)
def check(held, W):
    """what it would find on every lot of squares it has not seen, had their lots no building"""
    lots = found = right = all_ = 0
    for k in held:
        pr = probs([k], W)[0]; I = [n for n in inside(k) if 70 < AP[n] < 2500]; got = collections.defaultdict(list)
        for n, g in read(k, pr, [(n, P[n]) for n in I], np.zeros((N, N), bool)): got[n].append(g)
        for n in I: real = [g for g in shapely.intersection(G[GT.query(P[n], predicate='intersects')], P[n]) if g.area > 40]; lots += bool(real); found += bool(real and got[n]); all_ += len(got[n]); right += sum(any(g.intersection(r).area > .5 * min(g.area, r.area) for r in real) for g in got[n])
    log(f'held back: a roof found on {found} of {lots} lots that have one; {right} of {all_} roofs found are a known building'); return found / lots, right / all_

if __name__ == '__main__':
    G, P = load(); GT, PT, AP, CP = shapely.STRtree(G), shapely.STRtree(P), shapely.area(P), shapely.get_coordinates(shapely.centroid(P)); log('buildings', len(G), 'lots', len(P))
    if sys.argv[2:] == ['learn']: learn(); sys.exit()
    W = pickle.load(open(f'{SRC}/hi/roofnet.pkl', 'rb'))
    if sys.argv[2:3] == ['centre']: centre(sys.argv[3], W); sys.exit()
    i, j = PT.query(G, predicate='intersects'); cov = np.bincount(j, shapely.area(shapely.intersection(G[i], P[j])), len(P)); x, z = CP.T
    play = (x > AREA[0]) & (x < AREA[2]) & (z > AREA[1]) & (z < AREA[3]) & ~((x > CORE[0]) & (x < CORE[2]) & (z > CORE[1]) & (z < CORE[3])); bare = play & ((AP > 70) & (AP < 2500) & (cov < np.maximum(25, .08 * AP)) | (AP >= 2500) & (AP < 3e5) & (cov < .25 * AP)); want = collections.defaultdict(list)
    for n in np.nonzero(bare)[0]:      # a wide lot reaches into several squares
        a, b, c, d = (P[n].bounds if AP[n] >= 2500 else (*CP[n], *CP[n])); [want[u, v].append(n) for u in range(int(a // 512), int(c // 512) + 1) for v in range(int(b // 512), int(d // 512) + 1)]
    keys = sorted(want); log('lots to look at', int(bare.sum()), 'in squares', len(keys)); out = []
    for a in range(0, len(keys), 4):
        ks = keys[a:a + 4]
        for k, pr in zip(ks, probs(ks + ks[:1] * (4 - len(ks)), W)):
            cell = shapely.box(k[0] * 512, k[1] * 512, k[0] * 512 + 512, k[1] * 512 + 512); taken = nd.binary_dilation(draw(G[GT.query(around(*k))], *k), iterations=1); lots = [(n, P[n]) for n in want[k] if AP[n] < 2500] + [(n, p) for n in want[k] if AP[n] >= 2500 for p in shapely.get_parts(P[n].intersection(cell)) if p.geom_type == 'Polygon' and p.area > 300]; out += [(int(n), g) for n, g in read(k, pr, lots, taken)]
        if a % 200 == 0: log(a, 'of', len(keys), 'squares', len(out), 'roofs')
    g = once([p for _, p in out]); pickle.dump(list(g), open(f'{SRC}/hi/roofs.pkl', 'wb')); log('roofs', len(g), 'median', round(float(np.median(shapely.area(g))), 1), 'm2')
