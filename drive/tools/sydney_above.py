"""Sydney from high up, for the title screen. First: node --import ./tests/three.mjs tools/sydney_above_cbd.mjs <work folder>
  python3 -I tools/sydney_above.py <work folder>                   -> assets/sydney/above.bin: 4 m a pixel, painted from the game's own map (assets/sydney/*.bin): land, streets, every roof, trees, water. No part of any photo
  python3 -I tools/sydney_above.py <work folder> <photo folder>    -> assets/above.bin: the NSW Government aerial photos themselves, all of it at 8 m and the land at 2 m a pixel. Not in the repository: see "The real ground" in the README for their licence
In both, how clear a pixel is says how much of it is land: the game draws the water itself."""
import io, json, math, os, struct, sys, zlib
from multiprocessing import Pool
sys.path[:0] = [p for p in os.environ.get('PYLIB', '').split(':') if p]
import numpy as np
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = f'{HERE}/assets/sydney'; work = sys.argv[1]; photos = sys.argv[2:3]; os.makedirs(work, exist_ok=True)
AREA = -32768, -14336, 11264, 22528; T, B, PX = 512, 4096, 4; W, H = (AREA[2] - AREA[0]) // PX, (AREA[3] - AREA[1]) // PX
COLS = dict(edge=14, pt=4, isle=4, house=8, fact=7, sun=5, pool=5, fen=4, stub=5, block=6, bpt=2, tri=1, tree=3, bush=3, shop=6, rail=2, rpt=3, stop=3, path=2, ppt=2, plat=3, plpt=4, pltri=1, post=6, foot=2, ftpt=3, sign=5, glow=2, gant=5)
# what covers the ground (GRASS, PAVED, DRY, LITTER, SAND, WATER, TAR, TURF, BALLAST in sydney_tiles.py) and the roofs, as they look from the air at midday
LAND = np.array([[98, 106, 66], [150, 146, 136], [140, 126, 92], [62, 72, 44], [214, 200, 164], [24, 52, 66], [84, 85, 88], [92, 114, 60], [112, 100, 88]], np.uint8)
ROOF = np.array([[52, 54, 59], [74, 74, 76], [90, 89, 88], [104, 103, 103], [118, 118, 119], [137, 137, 138], [163, 161, 160], [189, 187, 185], [213, 212, 211], [240, 241, 242], [113, 91, 85], [130, 104, 97], [147, 118, 108], [164, 135, 121], [186, 118, 90], [110, 132, 118]])

def ints(b):                                                     # the varints of a tile, all at once
    a = np.frombuffer(b, np.uint8); end = np.nonzero(a < 128)[0]; first = np.r_[0, end[:-1] + 1]; k = np.arange(len(a)) - np.repeat(first, end - first + 1); v = np.add.reduceat((a & 127).astype(np.int64) << (7 * k), first); return np.where(v & 1, -(v + 1) // 2, v // 2)
def tile(u):                                                     # as readTile in js/tile.js
    u = zlib.decompress(u, -15); a = np.frombuffer(u, np.uint8); end = np.nonzero(a < 128)[0]; n = 33 * 32 + 33; o = int(end[n - 1]) + 1; cov = a[o:o + 16384].reshape(128, 128); v = ints(u[o + 16384:]); p = 1; t = {'cov': cov}
    for k, w in COLS.items(): m = int(v[p]); p += 1; t[k] = np.cumsum(v[p:p + m * w].reshape(w, m), 1).T; p += m * w
    return t
def strips(rows, pts, n): return [pts[a - c:a] for c, a in zip(rows[:, n], np.cumsum(rows[:, n]))]
def paint(f):
    b = open(f'{OUT}/{f}', 'rb').read(); n = struct.unpack('<I', b[4:8])[0]; head = json.loads(zlib.decompress(b[8:8 + n], -15)); o = 8 + n; bi, bj = map(int, f[:-4].split('_')); out = np.zeros((B // PX, B // PX, 4), np.uint8)
    for k, l in enumerate(head['len']):
        if not l: continue
        t = tile(b[o:o + l]); o += l; S = 2; im = Image.fromarray(LAND[t['cov']]).resize((T * S, T * S), Image.NEAREST); d = ImageDraw.Draw(im); c4 = lambda q: [tuple(p) for p in q * S]; noise = np.random.default_rng(k).normal(0, 1, (T // 2, T // 2, 1)).repeat(2 * S, 0).repeat(2 * S, 1)
        box = lambda x, z, a, w, h: c4(np.array([(x + math.cos(a) * p * w / 2 - math.sin(a) * q * h / 2, z + math.sin(a) * p * w / 2 + math.cos(a) * q * h / 2) for p, q in ((-1, -1), (1, -1), (1, 1), (-1, 1))]))
        for r, p in zip(t['path'], strips(t['path'], t['ppt'], 1)): d.line(c4(p / 10), fill=(166, 160, 148), width=round(S * [1.6, 1.2, 2.6, 5, 1.8][r[0]]))
        for r, p in zip(t['rail'], strips(t['rail'], t['rpt'], 0)): d.line(c4(p[:, :2] / 10), fill=(108, 99, 90), width=round(4.4 * S), joint='curve')
        firm = Image.fromarray(np.where(t['cov'] != 5, 255, 0).astype(np.uint8)).resize(im.size, Image.NEAREST); over = ImageDraw.Draw(firm)                          # what is not water: the land, and the bridges over it
        for r, p in zip(t['rail'], strips(t['rail'], t['rpt'], 0)): over.line(c4(p[:, :2] / 10), fill=255, width=round(5 * S), joint='curve')
        E = list(zip(t['edge'], strips(t['edge'], t['pt'], 10)))
        for e, p in E:                                           # the footpaths, then the streets
            if e[0] != 9: d.line(c4(p[:, :2] / 50), fill=(150, 146, 138), width=round((e[6] + e[7]) / 10 * S + 3 * S), joint='curve')
        for e, p in E: d.line(c4(p[:, :2] / 50), fill=(86, 87, 90) if e[0] < 4 else (80, 81, 84), width=max(2, round((e[6] + e[7]) / 10 * S)), joint='curve'); over.line(c4(p[:, :2] / 50), fill=255, width=round((e[6] + e[7]) / 10 * S + 2 * S), joint='curve')
        for x, z, a, w, h in t['pool']: d.polygon(box(x / 10, z / 10, a / 256 * math.pi, w / 10, h / 10), fill=(92, 176, 196))
        blocks = list(zip(t['block'], strips(t['block'], t['bpt'], 3))); dark = Image.new('L', im.size, 255); q = ImageDraw.Draw(dark)
        for r, p in blocks: h = min(r[0] / 2, 60); [q.polygon(c4(p / 10 + np.array([.55, .45]) * h * s), fill=130) for s in (.33, .66, 1)]        # the shade of what is tall
        for r in t['house']: q.polygon(box(r[0] / 10 + 1.8, r[1] / 10 + 1.5, r[2] / 256 * math.pi, r[3] / 5, r[4] / 5), fill=140)
        for x, z, r in t['tree']: r = r / 5; q.ellipse([(x / 4 - r + 2) * S, (z / 4 - r + 2) * S, (x / 4 + r + 2) * S, (z / 4 + r + 2) * S], fill=140)
        im = Image.fromarray((np.asarray(im) * (np.asarray(dark)[..., None] / 255.)).astype(np.uint8)); d = ImageDraw.Draw(im)
        for r, p in blocks: d.polygon(c4(p / 10), fill=tuple(int(v) for v in ROOF[min(15, max(0, r[2]))]))
        for r in t['house']:
            c = ROOF[min(15, max(0, r[6]))]; a = r[2] / 256 * math.pi; x, z, w, h = r[0] / 10, r[1] / 10, r[3] / 5, r[4] / 5; d.polygon(box(x, z, a, w, h), fill=tuple(int(v) for v in c * .86)); d.polygon(box(x + math.sin(a) * h / 4 * (w > h) - math.cos(a) * w / 4 * (w <= h), z - math.cos(a) * h / 4 * (w > h) - math.sin(a) * w / 4 * (w <= h), a, w if w > h else w / 2, h / 2 if w > h else h), fill=tuple(int(min(255, v)) for v in c * 1.1))      # one side of the roof in the sun
        for x, z, r in t['bush']: r = r / 5; d.ellipse([(x / 4 - r) * S, (z / 4 - r) * S, (x / 4 + r) * S, (z / 4 + r) * S], fill=(70, 84, 46))
        for i, (x, z, r) in enumerate(t['tree']): r = r / 5; g = (i * 37 % 17) / 17; d.ellipse([(x / 4 - r) * S, (z / 4 - r) * S, (x / 4 + r) * S, (z / 4 + r) * S], fill=(int(48 + 22 * g), int(64 + 20 * g), int(32 + 12 * g))); r *= .55; d.ellipse([(x / 4 - r * 1.4) * S, (z / 4 - r * 1.4) * S, (x / 4 + r * .6) * S, (z / 4 + r * .6) * S], fill=(int(76 + 22 * g), int(94 + 20 * g), int(50 + 12 * g)))
        a = (np.asarray(im).astype(np.float32) * (1 + .05 * noise)).clip(0, 255); lin = (a / 255) ** 2.2; m = PX * S; land = (np.asarray(firm)[..., None] > 127).astype(np.float32); g = lambda v: v.reshape(T // PX, m, T // PX, m, -1).mean((1, 3)); s = g(land); lin = g(lin * land) / np.maximum(s, 1e-3); z, x = k // 8 * T // PX, k % 8 * T // PX; out[z:z + T // PX, x:x + T // PX] = np.dstack([(lin ** (1 / 2.2) * 255), s[..., 0] * 255]).clip(0, 255).round()
    return bi, bj, out
def fits(im, a, x, z): x0, z0, x1, z1 = max(x, 0), max(z, 0), min(x + a.shape[1], im.shape[1]), min(z + a.shape[0], im.shape[0]); im[z0:z1, x0:x1] = a[z0 - z:z1 - z, x0 - x:x1 - x]
def painted():
    f = f'{work}/painted.npy'
    if os.path.exists(f): return np.load(f)
    im = np.zeros((H, W, 4), np.uint8)
    with Pool(4) as p:
        for bi, bj, a in p.imap_unordered(paint, [n for n in os.listdir(OUT) if n.endswith('.bin') and '_' in n]): fits(im, a, (bi * B - AREA[0]) // PX, (bj * B - AREA[1]) // PX)
    fits(im, np.fromfile(f'{work}/cbd.raw', np.uint8).reshape(1184, 760, 4), (-1500 - AREA[0]) // PX, (-2740 - AREA[1]) // PX); np.save(f, im); return im
# --- the photos were taken on many flights, each with its own light. The painted map has the same streets, roofs and woods in one light: how far a photo is off, as the median of its neighbourhood, is taken out of it
def small(k):
    p = f'{photos[0]}/{k[0]}_{k[1]}.jpg'
    if not os.path.exists(p): return k, None
    im = Image.open(p); im.draft('RGB', (512, 512)); return k, np.asarray(im.convert('RGB').resize((512, 512), Image.BOX)).reshape(64, 8, 64, 8, 3).astype(np.float32).mean((1, 3))
def medians(a, n=21):                                            # a: rows, with n // 2 more above and below
    v = np.lib.stride_tricks.sliding_window_view(np.pad(a, ((0, 0), (n // 2, n // 2), (0, 0)), mode='edge'), (n, n), (0, 1)); return np.stack([[np.nanmedian(r.reshape(len(r), -1), 1) for r in v[:, :, c]] for c in range(3)], 2)
def light(im):
    f = f'{work}/light.npy'
    if os.path.exists(f): return np.load(f)
    P2 = 2048; h, w = H // 8, W // 8; q = im.reshape(h, 8, w, 8, 4).astype(np.float32).mean((1, 3)); lo = np.full((h, w, 3), np.nan, np.float32)
    with Pool(4) as p:
        for (i, j), a in p.imap_unordered(small, [(i, j) for j in range(AREA[1] // P2, AREA[3] // P2) for i in range(AREA[0] // P2, -(-AREA[2] // P2))], 8):
            if a is not None: fits(lo, a, (i * P2 - AREA[0]) // 32, (j * P2 - AREA[1]) // 32)
        r = np.log((lo + 6) / (q[..., :3] + 6)); r[q[..., 3] < 200] = np.nan; from scipy import ndimage as nd; r = r[tuple(nd.distance_transform_edt(np.isnan(r[..., 0]), return_distances=False, return_indices=True))]; r = np.pad(r, ((10, 10), (0, 0), (0, 0)), mode='edge')
        m = np.concatenate(p.map(medians, [r[y:y + 32 + 20] if y + 32 < h else r[y:] for y in range(0, h, 32)], 1))
    m = nd.gaussian_filter(m, (.6, .6, 0)).clip(-.6, .6).astype(np.float32); np.save(f, m); return m
SHARP, CELL = 2, 1024
def cells(k):
    i, j = k; P2 = 2048; p = f'{photos[0]}/{i}_{j}.jpg'; x0, z0 = i * P2 - AREA[0], j * P2 - AREA[1]
    if not os.path.exists(p): return None
    a = np.asarray(Image.open(p).convert('RGB')).astype(np.float32); n = P2 // SHARP; a = a.reshape(n, SHARP, n, SHARP, 3).mean((1, 3)); im, m = np.load(f'{work}/painted.npy', mmap_mode='r'), np.load(f'{work}/light.npy')
    grow = lambda v, s, o: np.stack([np.asarray(Image.fromarray(v[..., c].astype(np.float32)).resize((n, n), Image.BILINEAR, box=(o, o, v.shape[1] - o, v.shape[0] - o))) for c in range(v.shape[2])], 2)
    def cut(v, s): x, z, w = x0 // s - 1, z0 // s - 1, P2 // s + 2; return v[np.arange(z, z + w).clip(0, v.shape[0] - 1)][:, np.arange(x, x + w).clip(0, v.shape[1] - 1)]
    g = grow(cut(m, 32), 32, 1); land = grow(cut(im[..., 3:], PX), PX, 1); return i, j, np.dstack([((a + 6) * np.exp(-g) - 6), land]).clip(0, 255).round().astype(np.uint8)
def webp(a, q): b = io.BytesIO(); Image.fromarray(a).save(b, 'WEBP', quality=q, alpha_quality=50, method=4); return b.getvalue()
def cut(k):                                                      # one file for a painted square of 4 m, or for a photo's four of 2 m
    r = cells(k) if photos else k; n = CELL // (SHARP if photos else PX); o = []
    if r is None: return k, None, o
    if photos: i, j, a = r; x0, z0 = i * 2, j * 2
    else: x0, z0 = k; x, z = (x0 * CELL - AREA[0]) // PX, (z0 * CELL - AREA[1]) // PX; a = np.asarray(np.load(f'{work}/painted.npy', mmap_mode='r')[z:z + n, x:x + n])
    for v in range(a.shape[0] // n):
        for u in range(a.shape[1] // n):
            c = a[v * n:v * n + n, u * n:u * n + n]; X, Z = (x0 + u) * CELL, (z0 + v) * CELL
            if c[..., 3].max() > 30 and AREA[0] <= X < AREA[2] and AREA[1] <= Z < AREA[3]: o.append((x0 + u, z0 + v, webp(c, 50 if photos else 55)))
    s = 8 // (SHARP if photos else PX); w = a.astype(np.float32); al = w[..., 3:] / 255 + 1e-3; g = lambda v: v.reshape(v.shape[0] // s, s, v.shape[1] // s, s, -1).mean((1, 3)); f = g(al); return (x0, z0), np.dstack([g(w[..., :3] * al) / f, g(w[..., 3:])]).round().astype(np.uint8), o
if __name__ == '__main__':
    im = painted(); base = np.zeros((H * PX // 8, W * PX // 8, 4), np.uint8); out = []
    if photos: light(im)
    want = [(i, j) for j in range(AREA[1] // 2048, AREA[3] // 2048) for i in range(AREA[0] // 2048, -(-AREA[2] // 2048))] if photos else [(i, j) for j in range(AREA[1] // CELL, AREA[3] // CELL) for i in range(AREA[0] // CELL, -(-AREA[2] // CELL))]; del im
    with Pool(4) as p:
        for (i, j), b, l in p.imap_unordered(cut, want, 4):
            if b is not None: fits(base, b, (i * CELL - AREA[0]) // 8, (j * CELL - AREA[1]) // 8); out += l
    out.sort(key=lambda c: c[:2]); blobs = [webp(base, 72)] + [c[2] for c in out]; at = np.cumsum([0] + [len(b) for b in blobs]).tolist(); head = json.dumps({'area': AREA, 'px': CELL // (SHARP if photos else PX), 'base': [0, len(blobs[0])], 'cells': [[c[0], c[1], at[k + 1], len(c[2])] for k, c in enumerate(out)]}, separators=(',', ':')).encode()
    f = f'{HERE}/assets/above.bin' if photos else f'{OUT}/above.bin'; open(f, 'wb').write(struct.pack('<I', len(head)) + head + b''.join(blobs)); Image.fromarray(base[..., :3]).save(f'{work}/base{len(photos)}.png'); print(base.shape, len(out), 'squares', len(blobs[0]) >> 10, 'KB', os.path.getsize(f) >> 20, 'MB')
