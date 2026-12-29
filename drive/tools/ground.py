"""The real ground from NSW Government aerial photos -> assets/ground.bin.   First tools/roofs.py <photo cache>, and tools/sydney_green.py learn, whose green.npz goes into the photo cache, then:   python3 -I tools/ground.py <photo cache> <work folder> [check.png x z]
Taken out of the photos: cars, shadows, tree tops, and towers that lean over the street. What is left says two things about every spot: how its colour differs from the average of its kind
(the game multiplies its own close-up materials by that), and what it is: lawn, bare earth, paving or trees. Lawns, beds and trees in the game are then moved to where they really are.
The file is not in the repository: see "The real ground" in the README for its licence. Without it the game uses the map's own surfaces."""
import io, json, math, os, struct, subprocess, sys, zlib
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.spatial import cKDTree
Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); cache, work = sys.argv[1:3]; os.makedirs(work, exist_ok=True); sys.path.insert(0, f'{HERE}/tools'); import sydney_green as G
subprocess.run(['node', '--import', './tests/three.mjs', 'tools/ground.mjs', work], cwd=HERE, check=True)
C = json.load(open(f'{work}/map.json')); X0, Z0, NX, NZ = C['play']; W, H = NX * 2, NZ * 2; L = np.fromfile(f'{work}/layer.bin', np.uint8).reshape(H, W); T = 512
im = np.zeros((H, W, 3), np.uint8)                                # half a metre a pixel: enough to decide what is what
def load(k): i, j = k; return k, Image.open(f'{cache}/{i}_{j}.jpg').convert('RGB').resize((T * 2, T * 2), Image.BOX)
with ThreadPoolExecutor(4) as ex:
    for (i, j), p in ex.map(load, [(i, j) for j in range(math.ceil(NZ / T)) for i in range(math.ceil(NX / T))]): a = np.asarray(p)[:H - j * T * 2, :W - i * T * 2]; im[j * T * 2:j * T * 2 + a.shape[0], i * T * 2:i * T * 2 + a.shape[1]] = a

# --- what hides the ground: buildings, and in the photo also their walls where they lean; and bridges
j = json.load(open(f'{cache}/lean.json')); lean = {(a, b): (x, z) for a, b, x, z in j['lean']}; S = j['size']; foot, over = Image.new('1', (W, H)), Image.new('1', (W, H)); df, do = ImageDraw.Draw(foot), ImageDraw.Draw(over)
for h, st, rings in C['b']:
    q = [(np.array(r) - [X0, Z0]) * 2 for r in rings]; mid = q[0].mean(0) / 2; lx, lz = lean.get((int(mid[0] // S), int(mid[1] // S)), (0, 0)); df.polygon([tuple(v) for v in q[0]], fill=1); n = int(math.hypot(lx, lz) * h / 1.5) + 1
    for k in range(n + 1): do.polygon([tuple(v) for v in q[0] + np.array([lx, lz]) * h * 2 * k / n], fill=1)
    for r in q[1:]: df.polygon([tuple(v) for v in r], fill=0)
for w, p in C['decks']: do.line([((p[k] - X0) * 2, (p[k + 1] - Z0) * 2) for k in range(0, len(p), 3)], fill=1, width=round(w * 4), joint='curve')
foot = np.asarray(foot); hid = nd.binary_dilation(np.asarray(over) | foot, iterations=2); land = L < 20; street = nd.binary_erosion(L == 0, iterations=6) & ~hid
# the shadows of the buildings: when the photo was taken the sun stood due west, .87 up for each metre along (what fits the dark parts of the streets best). There, and exactly as far as the light is blue, the photo is made as light as in the sun
B = Image.new('F', (W // 4, H // 4)); d = ImageDraw.Draw(B); [d.polygon([tuple(v) for v in (np.array(r[0]) - [X0, Z0]) / 2], fill=float(h)) for h, st, r in sorted(C['b'], key=lambda b: b[0])]; B = np.asarray(B); S2 = np.zeros(B.shape, bool)
for k in range(1, int(B.max() / .87 / 2) + 1): v = round(k * .035); S2[:B.shape[0] - v, k:] |= B[v:, :-k] > k * 2 * .87
q = [nd.uniform_filter(im[..., c].astype(np.float32), 7) + 4 for c in (0, 2)]; cast = nd.binary_dilation(S2, iterations=6).repeat(4, 0).repeat(4, 1) & (q[0] < q[1] * .78); del q; sunny = im[street & ~cast][::7].astype(np.float32); haze = np.percentile(im[land & cast][::31], 1, axis=0).astype(np.float32); gain = (np.median(sunny, 0) - haze) / (np.median(im[street & cast][::7], 0) - haze); rim = nd.binary_dilation(cast, iterations=5) & ~nd.binary_erosion(cast, iterations=5); print('in shadow the light is less by', gain.round(2), haze)
def lit(a, x, z, n):                                             # a: photo from x, z on (in half metres), n of its pixels to half a metre
    m = cast[z:z + a.shape[0] // n, x:x + a.shape[1] // n].repeat(n, 0).repeat(n, 1); a = a.copy(); a[:m.shape[0], :m.shape[1]][m] = np.minimum(a[:m.shape[0], :m.shape[1]][m] * gain + haze * (1 - gain), 255).clip(0); return a
im = lit(im, 0, 0, 1); f = im.astype(np.float32); Y = f @ np.float32([.3, .59, .11]); total = f.sum(2) + 1
green = nd.uniform_filter((2 * f[..., 1] - f[..., 0] - f[..., 2]) / total, 5); warm = nd.uniform_filter((f[..., 0] - f[..., 2]) / total, 5); mean = nd.uniform_filter(Y, 5); rough = np.sqrt(np.maximum(nd.uniform_filter(Y * Y, 5) - mean * mean, 0)); del f, total
# leaf, lawn, dry grass, paving or shade: what tools/sydney_green.py learned from spots marked by hand, here on the photos of the city, with a margin of 16 m
net = np.load(f'{cache}/green.npz'); M = 32
def sort(k):
    i, j = k; a0, b0 = max(0, j * T * 2 - M), max(0, i * T * 2 - M); a1, b1 = min(H, (j + 1) * T * 2 + M), min(W, (i + 1) * T * 2 + M); p = Image.new('RGB', ((b1 - b0) * 2, (a1 - a0) * 2))
    for u in range(b0 // (T * 2), (b1 - 1) // (T * 2) + 1):
        for v in range(a0 // (T * 2), (a1 - 1) // (T * 2) + 1): p.paste(Image.open(f'{cache}/{u}_{v}.jpg').convert('RGB'), (u * T * 4 - b0 * 2, v * T * 4 - a0 * 2))
    a = lit(np.asarray(p), b0, a0, 2).astype(np.float32); k = G.leaves(G.level(a, sunny), 1, net); y, x = j * T * 2, i * T * 2; return (y, x), k[y - a0:y - a0 + T * 2, x - b0:x - b0 + T * 2]
what = np.full((H, W), 3, np.uint8)
with ThreadPoolExecutor(2) as ex:
    for (y, x), k in ex.map(sort, [(i, j) for j in range(math.ceil(NZ / T)) for i in range(math.ceil(NX / T))]): what[y:y + k.shape[0], x:x + k.shape[1]] = k
leafy = nd.binary_opening(what == 0, iterations=1) & land & ~nd.binary_erosion(foot, iterations=2); dark = what == 4
seen = land & ~hid & ~dark & ~rim & ~nd.binary_dilation(leafy, iterations=2)
share = lambda m, r: nd.uniform_filter(m.astype(np.float32), r)
w = share(seen, 7) + 1e-3; lawn = seen & (share(seen & (what == 1), 7) / w > .5); flat = seen & (what == 3) & ~lawn
# under trees and in shadow the ground is what it is around them; the map's own paths stay, and its lines win where the two differ by less than a stride
w = share(seen, 45); round_ = share(lawn, 45) / (w + 1e-3); soft = np.isin(L, (1, 2)) & ~foot
new = nd.binary_opening((lawn | (~seen & (round_ > .55) & (w > .06))) & soft, iterations=3); del w, round_
# on the map's lawns, what is not grass is mostly paving the map does not know: paths, courts, the ring round a fountain. Only the brown and not too bright is soil
brown = (warm > .045) & (Y < 150); clear = ~nd.binary_dilation(leafy | dark | cast, iterations=4); bare = nd.binary_opening((flat | seen & (what == 2) & (warm > .09)) & (L == 3) & brown & ~cast, iterations=3); laid = nd.binary_opening(flat & clear & (L == 3) & ~brown, iterations=2)
at_, n = nd.label(laid); laid &= (np.bincount(at_.ravel()) > 48)[at_]; laid = nd.binary_dilation(laid) & (L == 3) & ~bare; del at_
if len(sys.argv) > 4:                                            # a check: photo beside what was read from it
    x, z = [int((float(v) - o) * 2) for v, o in zip(sys.argv[4:6], (X0, Z0))]; c = (slice(max(0, z - 400), z + 400), slice(max(0, x - 400), x + 400)); k = np.zeros((H, W), np.uint8); k[seen] = 1; k[lawn] = 2; k[new] = 7; k[bare] = 8; k[laid] = 9; k[leafy] = 3; k[dark & ~leafy] = 4; k[hid] = 5; k[~land] = 6
    pal = np.array([[0, 0, 0], [190, 180, 165], [110, 200, 60], [20, 90, 30], [40, 40, 90], [120, 40, 40], [20, 60, 90], [255, 60, 200], [255, 140, 0], [230, 220, 120]], np.uint8); g = np.array([[90, 90, 90], [190, 180, 165], [220, 160, 90], [110, 200, 60], [230, 220, 120], [255, 255, 255], [120, 80, 60], [150, 100, 60]] + [[120, 40, 40]] * 30, np.uint8)
    Image.fromarray(np.hstack([im[c], pal[k[c]], g[np.minimum(L[c], 30)]])).save(sys.argv[3]); sys.exit()

# --- colour: each spot against the average of its kind, 1 = the same. On the road only broad tones, for what is on it (lines, cars) the game has already
kind = L.copy(); kind[new] = 3; kind[bare] = 21; kind[laid] = 4; lin = (np.arange(256) / 255).astype(np.float32) ** 2.2; road = kind == 0; plain = np.where(road, (rough < 7) & (Y < 125), True) & seen
ref = np.ones((256, 3), np.float32); grey = np.array([.21, .72, .07], np.float32)
def tone(l, k):                                                  # l: linear colour, k: its kind. Roads and rails keep their own hue: only how light or dark they are is taken
    q = l / ref[k]; b = (l @ grey / (ref[k] @ grey))[..., None]; m = ((k == 0) | (k == 6))[..., None]; return np.where(m, np.clip(b * .9 + q * .1, .6, 1.6), np.clip(q * .7 + b * .3, .25, 4))
for k in np.unique(kind[land]): m = (kind == k) & plain & (Y > (58 if k == 0 else 0)); ref[k] = np.median(lin[im[m][::7]], 0) if m.sum() > 500 else .1
print({int(k): ref[k].round(3).tolist() for k in np.unique(kind[land])})
q = 4; small = lambda a: a.reshape(-1, q, W // q, q, a.shape[2] if a.ndim > 2 else 1).mean((1, 3)); w = small(plain.astype(np.float32)); r = np.concatenate([small(tone(lin[im[j:j + 1024]], kind[j:j + 1024]) * plain[j:j + 1024, :, None]) for j in range(0, H, 1024)])
fill = np.ones_like(r)                                            # what is hidden takes the tone of what is seen near it, and further away none
for s in (22, 7, 1.6): b = nd.gaussian_filter(w, (s, s, 0)); v = nd.gaussian_filter(r, (s, s, 0)) / (b + 1e-4); a = np.clip(b * (1 if s > 7 else 2.5), 0, 1); fill = fill * (1 - a) + v * a
enc = lambda a: (np.sqrt(np.clip(a, 0, 4) / 4) * 255 + .5).astype(np.uint8)
def up(a, n, x0, z0, size, res):                                  # part of a 2 m picture, enlarged: x0.. in metres
    xs, zs = ((np.arange(n) + .5) * res + o for o in (x0, z0)); g = np.meshgrid(zs / 2 - .5, xs / 2 - .5, indexing='ij'); return np.stack([nd.map_coordinates(a[..., c], g, order=1, mode='nearest') for c in range(a.shape[2])], -1)
def tile(k):                                                     # one photo at its full 25 cm, cut into 128 m cells
    i, j = k; x0, z0 = i * T, j * T; p = lit(np.asarray(Image.open(f'{cache}/{i}_{j}.jpg').convert('RGB')), x0 * 2, z0 * 2, 2); n = 2048; c = (np.minimum(z0 * 2 + np.arange(n) // 2, H - 1)[:, None], np.minimum(x0 * 2 + np.arange(n) // 2, W - 1)[None])
    m = nd.uniform_filter((seen & ~road)[c].astype(np.float32), 7); m = np.clip(m * 2 - 1, 0, 1)[..., None]; o = tone(lin[p], kind[c]) * m + up(fill, n, x0, z0, T, .25) * (1 - m); o[(~land | foot)[c]] = 1; ground = (land & ~foot)[c]; e = enc(o); cells = []
    for a in range(4):
        for b in range(4):
            u = (slice(b * 512, b * 512 + 512), slice(a * 512, a * 512 + 512))
            if ground[u].mean() < .01: continue
            f = io.BytesIO(); Image.fromarray(e[u]).save(f, 'WEBP', quality=68, method=4); cells.append((i * 4 + a, j * 4 + b, f.getvalue()))
    return k, cells, enc(o.reshape(1024, 2, 1024, 2, 3).mean((1, 3)))
base = np.full((H, W, 3), 128, np.uint8); cells = []
with ThreadPoolExecutor(4) as ex:
    for (i, j), c, b in ex.map(tile, [(i, j) for j in range(math.ceil(NZ / T)) for i in range(math.ceil(NX / T))]): cells += c; t = base[j * 1024:j * 1024 + 1024, i * 1024:i * 1024 + 1024]; t[:] = b[:t.shape[0], :t.shape[1]]
turn = np.full((H, W), 128, np.uint8); turn[new | laid] = 255; turn[bare] = 0; base = Image.fromarray(np.dstack([base, turn])).resize((2048, round(2048 * NZ / NX)), Image.BOX); f = io.BytesIO(); base.save(f, 'WEBP', quality=75, method=5, alpha_quality=100); base = f.getvalue()
cover = np.zeros((H // 4, W // 4), np.uint8); cover[small(new[..., None].astype(np.float32))[..., 0] > .5] = 1; cover[small(bare[..., None].astype(np.float32))[..., 0] > .5] = 2; cover[small(laid[..., None].astype(np.float32))[..., 0] > .5] = 3

# --- trees: one for every crown in the photo, as wide as it is there; one of the map's that stands under a crown gives it its kind. The map's own stay only where the photo cannot tell: in deep shade or behind a tower
disc, rest = G.crowns(leafy, 2, Y); disc = disc / 2; old = np.array(C['trees'], np.float32).reshape(-1, 3); q = old[:, :2] / 10; cell = np.minimum((q * 2).astype(int), [W - 1, H - 1]); veil = share(dark | hid | cast, 9)[cell[:, 1], cell[:, 0]] > .6; low = disc[:, 2] < 1.7; tall, low = disc[~low], disc[low]
near = cKDTree(q).query(tall[:, :2]); known = near[0] < tall[:, 2] * .9; under = cKDTree(tall[:, :2]).query(q); drop = np.nonzero(~veil | (under[0] < tall[under[1], 2] + 1.5))[0]
ok = np.isin(L[::2, ::2], (1, 2, 3, 4)) & ~nd.binary_dilation(foot[::2, ::2], iterations=1) & ~nd.binary_dilation((L == 0)[::2, ::2], iterations=1); far, (iz, ix) = nd.distance_transform_edt(~ok, return_indices=True); new_ = []; bush = []; low = [tuple(v) for v in low]
for (x, z, s), n, k in zip(tall, near[1], known):
    a, b = int(z), int(x)
    if a >= NZ or b >= NX or far[a, b] > s * 1.2 + 1: continue
    if far[a, b] > 0: z, x = iz[a, b] + .5, ix[a, b] + .5
    g = green[min(H - 1, int(z * 2)), min(W - 1, int(x * 2))]; new_.append((round(x * 10), round(z * 10), int(old[n, 2]) if k else 1 if s > 5.5 else 0 if g > .09 else 4, round(s * 100)))
rest &= ~foot & ~nd.binary_dilation(L == 0, iterations=1); e = nd.distance_transform_edt(rest) + np.random.default_rng(1).random(rest.shape) * .3; zs, xs = np.nonzero((nd.maximum_filter(e, 3) == e) & (e > 1.3)); s = np.minimum(e[zs, xs] / 2 * 1.1 + .15, 1.5); taken = np.zeros((H // 3 + 2, W // 3 + 2), bool)
for i in np.argsort(-s):
    a, b = zs[i] // 3, xs[i] // 3
    if not taken[a, b]: taken[a, b] = True; low.append((xs[i] / 2, zs[i] / 2, s[i]))
bush = [(round(x * 10), round(z * 10), round(s * 100)) for x, z, s in low if ok[min(NZ - 1, int(z)), min(NX - 1, int(x))]]
print(len(old), 'trees on the map,', len(old) - len(drop), 'kept unseen,', len(new_), 'crowns,', int(known.sum()), 'of them on the map,', len(bush), 'bushes; lawn', new.sum() / 4e4, 'ha more,', (bare | laid).sum() / 4e4, 'ha less, of which paved', laid.sum() / 4e4)

head = dict(px=512, m=128, base=[0, len(base)], cells=[]); parts = [base]; at = len(base)
for name, a in (('cover', cover), ('trees', np.array(new_, np.uint16)), ('drop', drop.astype(np.uint16)), ('bush', np.array(bush, np.uint16))): z = zlib.compress(a.tobytes(), 9); head[name] = [at, len(z)]; parts.append(z); at += len(z)
for i, j, b in cells: head['cells'].append([i, j, at, len(b)]); parts.append(b); at += len(b)
h = json.dumps(head, separators=(',', ':')).encode(); open(f'{HERE}/assets/ground.bin', 'wb').write(struct.pack('<I', len(h)) + h + b''.join(parts)); print(len(cells), 'cells,', len(base), 'bytes base,', os.path.getsize(f'{HERE}/assets/ground.bin'), 'bytes')
np.savez_compressed(f'{work}/new_trees.npz', t=np.array(new_)); Image.open(io.BytesIO(base)).convert('RGB').save(f'{work}/base.png')
