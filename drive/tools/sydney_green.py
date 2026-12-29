#!/usr/bin/env python3
"""Every tree, every bush and every lawn of the suburbs where it really is -> facts for tools/sydney_tiles.py. Only places, sizes and kinds are kept, never a picture.
Reads the aerial photos of the NSW Government (Spatial Services): 25 cm a pixel around the houses (hi/t), 1 m elsewhere (air); buildings from Overture Maps, streets from sydney_roads.py.
  python3 sydney_green.py <data folder> <work folder> learn             first: learns leaf, lawn, dry grass, paving and shade from the spots of green.json, marked by hand
  python3 sydney_green.py <data folder> <work folder> [i,j ...]         one file for each 512 m square in <data folder>/green: tree and bush in rows of x, z, radius (decimetres from its corner), cov: what covers each 4 m"""
import functools, json, math, os, pickle, random, sys, time
from multiprocessing import Pool
import numpy as np, shapely
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.spatial import cKDTree
import pyarrow.parquet as pq
LON0, LAT0, KX, KY = 151.2093, -33.8688, 92534.0, 110924.0; NN = 2 ** 19; T, Q, M = 512, 2, 16; AREA = (-32256, -14336, 11264, 22528); N = (T + 2 * M) * Q
fx = lambda x: (LON0 + x / KX + 180) / 360 * NN * 256; fz = lambda z: (1 - math.asinh(math.tan(math.radians(LAT0 - z / KY))) / math.pi) / 2 * NN * 256
SRC, WORK = sys.argv[1:3]; UNKNOWN, LAWN, BARE, HARD, TREES = range(5); box = lambda a, k: nd.uniform_filter(a, k, mode='nearest')
def disk(r): g = np.arange(-math.ceil(r), math.ceil(r) + 1); return g[:, None] ** 2 + g ** 2 <= r * r

def photo(X0, Z0, size=T):
    """the square with its margin: the sharp photo at four pixels to the metre and where it is, and the 1 m photo"""
    s = size + 2 * M; n = s * 4; a, b, c, e = fx(X0 - M), fz(Z0 - M), fx(X0 + size + M), fz(Z0 + size + M); i0, j0, i1, j1 = int(a // 256), int(b // 256), int(c // 256), int(e // 256); im = Image.new('RGB', ((i1 - i0 + 1) * 256, (j1 - j0 + 1) * 256)); have = False
    for i in range(i0, i1 + 1):
        for j in range(j0, j1 + 1):
            try: im.paste(Image.open(f'{SRC}/hi/t/{i}_{j}.jpg'), ((i - i0) * 256, (j - j0) * 256)); have = True
            except OSError: pass
    sharp = np.asarray(im.resize((n, n), Image.BILINEAR, box=(a - i0 * 256, b - j0 * 256, c - i0 * 256, e - j0 * 256))) if have else np.zeros((n, n, 3), np.uint8); o = np.zeros((s, s, 3), np.uint8); x0, z0 = int(X0 - M), int(Z0 - M)
    for i in range(x0 // 2048, (x0 + s - 1) // 2048 + 1):
        for j in range(z0 // 2048, (z0 + s - 1) // 2048 + 1):
            if not os.path.exists(f := f'{SRC}/air/{i}_{j}.jpg'): continue
            X, Z = i * 2048, j * 2048; a0, a1, b0, b1 = max(x0, X), min(x0 + s, X + 2048), max(z0, Z), min(z0 + s, Z + 2048); o[b0 - z0:b1 - z0, a0 - x0:a1 - x0] = np.asarray(Image.open(f).convert('RGB').crop((a0 - X, b0 - Z, a1 - X, b1 - Z)))
    return sharp, box(half(sharp.max(2).astype(np.float32)), 9) > 8, o

half = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) * .25
def level(a, r):      # one brightness everywhere, by the colour of the roads
    r = r[(np.ptp(r, axis=1) < 40) & (r.max(1) > 8)]; return a * (np.clip(105 / np.median(r[r.mean(1) > np.percentile(r.mean(1), 40)], 0), .6, 1.7) if len(r) > 800 else np.full(3, 1.25)).astype(np.float32)

def look(a, sharp):
    """what the classifier sees of every half metre (sharp) or metre: brightness, tint and unevenness, close by and around"""
    q = 2 if sharp else 1; Y = (a[..., 0] + a[..., 1] + a[..., 2]) / 3; w = lambda m: int(round(m * q)) | 1
    if sharp: m1 = box(Y, 5); fine = np.sqrt(np.maximum(half(box(Y * Y, 5) - m1 * m1), 0)); a, Y = half(a), half(Y)
    L = np.log(Y + 8); g, r = np.log(a[..., 1] + 8) - L, np.log(a[..., 0] + 8) - L; out = []
    for m in (1.5, 3, 7):
        k = w(m); b = box(L, k); out += [b, np.sqrt(np.maximum(box(L * L, k) - b * b, 0)), box(g, k), box(r, k)]
    rough = np.sqrt(np.maximum(box(Y * Y, w(2.5)) - box(Y, w(2.5)) ** 2, 0)) if not sharp else box(fine, 3); k = w(4); out += [L, g, r, np.log(rough + 1), box(np.log(rough + 1), w(3)), nd.minimum_filter(out[0], w(5)), nd.maximum_filter(out[0], w(5)), nd.maximum_filter(box(g, w(1.5)), w(4))]
    return np.stack(out, -1).astype(np.float32)

KINDS = ('leaf', 'lawn', 'dry', 'hard', 'shade'); NET = f'{SRC}/green.npz'
def learn():
    """from the spots of green.json, marked by hand; tested each time on a suburb it has not seen"""
    from sklearn.neural_network import MLPClassifier
    lab = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'green.json'))); out = {}
    for sharp in (1, 0):
        X, y, who = [], [], []; q = 2 if sharp else 1
        for n, (name, c) in enumerate(lab.items()):
            x, z = c['at']; hi, have, wide = photo(x, z, 60); im = (hi if sharp else wide).astype(np.float32); s = 60 + 2 * M; mid = lines(x, z, 60, 4, 4 if sharp else 1); F = look(level(im, im[mid]), sharp); gz, gx = np.mgrid[:F.shape[0], :F.shape[1]]
            for k, kind in enumerate(KINDS):
                for u, v, r in c.get(kind, ()): m = ((gx + .5) / q - M - u) ** 2 + ((gz + .5) / q - M - v) ** 2 <= max(r, .55 / q) ** 2; f = F[m]; X.append(f); y += [k] * len(f); who += [n] * len(f)
        X, y, who = np.concatenate(X), np.array(y), np.array(who); 
        if not sharp: X, y, who = np.concatenate([X, *TAUGHT[:1]]), np.concatenate([y, *TAUGHT[1:]]), np.concatenate([who, np.full(len(TAUGHT[0]), 99)])
        mu, sd = X.mean(0), X.std(0) + 1e-6; X = (X - mu) / sd
        def fit(m):      # as many of each kind, a little noise: the spots are few
            r = np.random.default_rng(3); i = np.concatenate([r.choice(np.nonzero(m & (y == k))[0], 1500 if sharp else 9000) for k in range(5) if (m & (y == k)).any()]); return MLPClassifier((20, 12), alpha=.6, max_iter=160, random_state=2).fit(X[i] + r.normal(0, .12, X[i].shape), y[i])
        hit = np.zeros((5, 5), int)
        for n in range(len(lab)): p = fit(who != n).predict(X[who == n]); np.add.at(hit, (y[who == n], p), 1)
        print('sharp' if sharp else '1 m', 'share right in a suburb not seen:', *(f'{k} {hit[i, i] / max(1, hit[i].sum()):.2f}' for i, k in enumerate(KINDS))); print(hit); net = fit(who >= 0); out.update({f'm{sharp}': mu, f's{sharp}': sd, **{f'w{sharp}{i}': w for i, w in enumerate(net.coefs_)}, **{f'b{sharp}{i}': w for i, w in enumerate(net.intercepts_)}})
        if not sharp: break
        np.savez(NET, **{k: v.astype(np.float32) for k, v in out.items()})      # the reader of the sharp photo is ready: it teaches the one of the 1 m photo, which has to know parks and fields
        with Pool(3) as p: got = [q for q in p.imap_unordered(lesson, random.Random(4).sample([(i, j) for i in range(AREA[0] // T, AREA[2] // T) for j in range(AREA[1] // T, AREA[3] // T)], 900), chunksize=4) if q]
        TAUGHT[:] = [np.concatenate(v) for v in zip(*got)]; print('squares that teach', len(got), 'of each kind', np.bincount(TAUGHT[1]))
    np.savez(NET, **{k: v.astype(np.float32) for k, v in out.items()})

TAUGHT = []
def lesson(k):      # up to 60 metres of each kind from a square of which the sharp photo shows a good part
    X0, Z0 = k[0] * T, k[1] * T; n = [os.path.exists(f'{SRC}/hi/t/{i}_{j}.jpg') for i in range(int(fx(X0) // 256), int(fx(X0 + T) // 256) + 1) for j in range(int(fz(Z0) // 256), int(fz(Z0 + T) // 256) + 1)]
    if not .15 < np.mean(n) < .85: return
    sharp, have, wide = photo(X0, Z0); a, w = sharp.astype(np.float32), wide.astype(np.float32); y = leaves(level(a, a[lines(X0, Z0, T, 4, 4)]), 1, np.load(NET)); same = nd.maximum_filter(y, 3) == nd.minimum_filter(y, 3); y = y[::2, ::2]; ok = (same & nd.binary_erosion(have, iterations=8))[::2, ::2] & (wide.max(2) > 8)
    F = look(level(w, w[lines(X0, Z0, T, 4, 1)]), 0); r = np.random.default_rng(k[0] * 999 + k[1] + 10 ** 6); at = np.concatenate([r.permutation(np.nonzero((ok & (y == v)).ravel())[0])[:60] for v in range(5)]); return F.reshape(-1, F.shape[-1])[at], y.ravel()[at].astype(int)

def leaves(a, sharp, net):      # the likeliest kind of every pixel, smoothed a little
    f = look(a, sharp); h = (f.reshape(-1, f.shape[-1]) - net[f'm{sharp}']) / net[f's{sharp}']
    for i in range(3): h = h @ net[f'w{sharp}{i}'] + net[f'b{sharp}{i}']; h = np.maximum(h, 0) if i < 2 else h
    h = np.exp(h - functools.reduce(np.maximum, h.T)[:, None]); h = h / (h @ np.ones(5, np.float32))[:, None] * np.array([1, 1, .35, 1, 1] if sharp else [.6, 1, .35, 1, 1], np.float32); h = h.reshape(*f.shape[:2], 5); return smooth(h)

def smooth(h):
    best = box(h[..., 0], 3); o = np.zeros(best.shape, np.uint8)
    for k in range(1, 5): v = box(h[..., k], 3); m = v > best; o[m] = k; np.maximum(best, v, out=best)
    return o

def lines(X0, Z0, size, width, q):      # the middle of the streets, in the pixels of a photo
    n = (size + 2 * M) * q; g = Image.new('L', (n, n)); d = ImageDraw.Draw(g); [d.line([tuple(v) for v in (E[i][10][:, :2] - [X0 - M, Z0 - M]) * q], fill=1, width=width * q) for i in ET.query(shapely.box(X0 - M, Z0 - M, X0 + size + M, Z0 + size + M)) if not E[i][5]]; return np.asarray(g) > 0

def crowns(c, q, light=None):
    """one disc for each crown, the biggest first: what a bigger one covers for the most part is not another tree. In a closed wood, where there is no outline, every crown is a bright spot in the photo (light) -> x, z, r in pixels, and what no disc covers"""
    c = nd.binary_opening(c, disk(.8 * q)); hole, n = nd.label(~c); size = np.bincount(hole.ravel()); c = c | (size[hole] < 5 * q * q) & (hole > 0); d = nd.gaussian_filter(nd.distance_transform_edt(c).astype(np.float32), .55 * q)
    top = (nd.maximum_filter(d, int(2 * q) | 1) == d) & (d > 1.05 * q); zs, xs = np.nonzero(top); R = np.minimum(d[zs, xs] * 1.2 + .35 * q, 9 * q); o = np.argsort(-R); free = c.copy(); out = []; H, W = c.shape
    at, n = nd.label(d > 5 * q); wood = (np.bincount(at.ravel()) > 260 * q * q)[at] & (at > 0)      # one great fig is not a wood
    if light is not None and wood.any():
        b = nd.gaussian_filter(light.astype(np.float32), 1.1 * q); zz, xx = np.nonzero((nd.maximum_filter(b, int(5.5 * q) | 1) == b) & (d > 2.4 * q) & (nd.maximum_filter(wood, 10 * q))); n = len(zz)
        if n > 2: g = cKDTree(np.column_stack([xx, zz])).query(np.column_stack([xx, zz]), 4)[0][:, 1:].mean(1); o = np.concatenate([np.arange(n) + len(xs), o]); R = np.where(wood[zs, xs], np.minimum(R, 6 * q), R); xs, zs, R = np.concatenate([xs, xx]), np.concatenate([zs, zz]), np.concatenate([R, np.clip(g * .56, 2 * q, 6 * q)])
    for i in o:
        x, z, r = xs[i], zs[i], R[i]; k = int(r) + 1; a0, a1, b0, b1 = max(0, z - k), min(H, z + k + 1), max(0, x - k), min(W, x + k + 1); g = (np.arange(a0, a1)[:, None] - z) ** 2 + (np.arange(b0, b1) - x) ** 2 <= r * r
        if free[a0:a1, b0:b1][g].sum() < .58 * g.sum(): continue
        out.append((x, z, r)); free[a0:a1, b0:b1][g] = False
    rim = Image.new('L', c.shape[::-1]); d = ImageDraw.Draw(rim); [d.ellipse((x - v, z - v, x + v, z + v), fill=1) for x, z, r in out for v in [r * 1.28 + .9 * q]]; return np.array(out, float).reshape(-1, 3), free & (np.asarray(rim) == 0)      # the ragged rim of a crown is no hedge

def square(k):
    if os.path.exists(file := f'{SRC}/green/{k[0]}_{k[1]}.npz') and not sys.argv[3:]: return 0, 0
    X0, Z0 = k[0] * T, k[1] * T; m = shapely.box(X0 - M, Z0 - M, X0 + T + M, Z0 + T + M); sharp, have, wide = photo(X0, Z0); px = lambda c: [tuple(v) for v in (np.asarray(c)[:, :2] - [X0 - M, Z0 - M]) * Q]; pic = lambda: Image.new('L', (N, N)); net = np.load(NET)
    if not have.any() and wide.max() < 9: return 0, 0
    g = pic(); d = ImageDraw.Draw(g)
    for i in ET.query(m):
        if not E[i][5]: d.line(px(E[i][10]), fill=1, width=int((E[i][6] + E[i][7] - 1) * Q))
    road = np.asarray(g) > 0; g = pic(); d = ImageDraw.Draw(g)
    for i in BT.query(m):
        for p in shapely.get_parts(BG[i]):
            if p.geom_type == 'Polygon': d.polygon(px(shapely.get_coordinates(p.exterior)), fill=1)
    built = np.asarray(g) > 0; kind = np.full((N, N), 3, np.uint8)
    if not have.all(): w = wide.astype(np.float32); kind = leaves(level(w, w[lines(X0, Z0, T, 4, 1)]), 0, net).repeat(2, 0).repeat(2, 1)
    if have.any(): a = sharp.astype(np.float32); kind = np.where(have, leaves(level(a, a[lines(X0, Z0, T, 4, 4)]), 1, net), kind)
    seen = have | (wide.max(2) > 8).repeat(2, 0).repeat(2, 1); crown, lawn, bare, shade = (kind == i for i in (0, 1, 2, 4)); wall = nd.binary_erosion(built, iterations=2)
    deep = shade & seen & ~road & (nd.distance_transform_edt(~built) > 10 * Q) & (box((crown | shade).astype(np.float32), 13 * Q) > .72) & (box(crown.astype(np.float32), 41 * Q) > .1); crown |= deep; shade &= ~deep      # no house throws this shadow: it is the dark of a wood
    crown &= ~wall & seen; tree, rest = crowns(crown, Q, np.where(have, half(sharp.sum(2, dtype=np.float32)), wide.sum(2, dtype=np.float32).repeat(2, 0).repeat(2, 1))); low = tree[:, 2] < 1.7 * Q; small, tree = tree[low], tree[~low]; rest &= ~road & ~built
    # small round ones and what is left over: single bushes and hedges, one plant for each 1.4 m
    e = nd.distance_transform_edt(rest) + np.random.default_rng((k[0] + 99) * 1000 + k[1] + 99).random(rest.shape) * .3; zs, xs = np.nonzero((nd.maximum_filter(e, 3) == e) & (e > 1.3)); r = np.minimum(e[zs, xs] / Q * 1.1 + .15, 1.5); o = np.argsort(-r); taken = np.zeros((N // 3 + 2, N // 3 + 2), bool); bush = []
    for i in o:
        a, b = zs[i] // 3, xs[i] // 3
        if not taken[a, b]: taken[a, b] = True; bush.append((xs[i], zs[i], r[i] * Q))
    small = small[~(road | built)[small[:, 1].astype(int), small[:, 0].astype(int)]]; bush = np.concatenate([small, np.array(bush, float).reshape(-1, 3)]); pack = lambda v: np.round(v[((v[:, :2] >= M * Q) & (v[:, :2] < (M + T) * Q)).all(1)] * 10 / Q - [M * 10, M * 10, 0]).astype(np.int16)
    # what covers each 4 m, as far as it can be seen between crowns and shadows
    c4 = lambda v: v[M * Q:-M * Q, M * Q:-M * Q].reshape(128, 8, 128, 8).mean((1, 3)); open_ = seen & ~crown & ~shade & ~built & ~road; g, w = c4((lawn & open_).astype(np.float32)), c4(open_.astype(np.float32)); b, t = c4((bare & open_).astype(np.float32)), c4(crown.astype(np.float32)); v = np.maximum(w, 1e-4)
    cov = np.where(w < .22, np.where(t > .4, TREES, UNKNOWN), np.where(g / v > .4, LAWN, np.where((g + b) / v > .5, BARE, HARD))); tree, bush = pack(tree), pack(bush)
    os.makedirs(f'{SRC}/green', exist_ok=True); np.savez_compressed(file[:-4] + '.tmp.npz', tree=tree, bush=bush, cov=cov.astype(np.uint8)); os.replace(file[:-4] + '.tmp.npz', file); return len(tree), len(bush)

if __name__ == '__main__':
    E, NAMES = pickle.load(open(f'{WORK}/roads.pkl', 'rb')); ET = shapely.STRtree([shapely.LineString(e[10][:, :2]) for e in E]); g = shapely.from_wkb(pq.read_table(f'{SRC}/ov/building.parquet', columns=['geometry'])['geometry'].to_numpy(zero_copy_only=False)); BG = shapely.transform(g, lambda c: np.column_stack([(c[:, 0] - LON0) * KX, (LAT0 - c[:, 1]) * KY])); BT = shapely.STRtree(BG)
    if sys.argv[3:] == ['learn']: learn(); sys.exit()
    todo = [tuple(map(int, a.split(','))) for a in sys.argv[3:]] or [(i, j) for i in range(AREA[0] // T, AREA[2] // T) for j in range(AREA[1] // T, AREA[3] // T)]; t0 = time.time(); n = np.zeros(2, int)
    with Pool(3) as p:
        for i, r in enumerate(p.imap_unordered(square, todo, chunksize=4 if len(todo) > 20 else 1)): n += r; (i + 1) % 200 == 0 and print(i + 1, 'squares', round(time.time() - t0), 's, trees and bushes', *n, flush=True)
    print('done', len(todo), round(time.time() - t0), 's, trees and bushes', *n, flush=True)
