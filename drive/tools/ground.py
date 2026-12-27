"""The real ground from NSW Government aerial photos -> assets/ground.bin.   First tools/roofs.py <photo cache>, then:   python3 -I tools/ground.py <photo cache> <work folder> [check.png x z]
Taken out of the photos: cars, shadows, tree tops, and towers that lean over the street. What is left says two things about every spot: how its colour differs from the average of its kind
(the game multiplies its own close-up materials by that), and what it is: lawn, bare earth, paving or trees. Lawns, beds and trees in the game are then moved to where they really are.
The file is not in the repository: see "The real ground" in the README for its licence. Without it the game uses the map's own surfaces."""
import io, json, math, os, struct, subprocess, sys, zlib
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); cache, work = sys.argv[1:3]; os.makedirs(work, exist_ok=True)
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
foot = np.asarray(foot); hid = nd.binary_dilation(np.asarray(over) | foot, iterations=2); f = im.astype(np.float32); Y = f @ np.float32([.3, .59, .11]); total = f.sum(2) + 1
green = nd.uniform_filter((2 * f[..., 1] - f[..., 0] - f[..., 2]) / total, 5); warm = nd.uniform_filter((f[..., 0] - f[..., 2]) / total, 5); mean = nd.uniform_filter(Y, 5); rough = np.sqrt(np.maximum(nd.uniform_filter(Y * Y, 5) - mean * mean, 0)); del f
# leaves: green, and grainy all over; the edge between a sunny lawn and a shadow is only sharp along a line
wide = nd.uniform_filter(Y, 9); shaggy = nd.uniform_filter((np.abs(Y - nd.uniform_filter(Y, 3)) > .05 * (wide + 12)).astype(np.float32), 9)
land = L < 20; dark = nd.binary_dilation(mean < 46, iterations=2)
leafy = nd.binary_closing(nd.binary_opening((green > .035) & (shaggy > np.interp(wide, (60, 76, 98, 114), (.36, .46, .55, .72))) & land, iterations=2), iterations=3) & land & ~foot
seen = land & ~hid & ~dark & ~nd.binary_dilation(leafy, iterations=2)
share = lambda m, r: nd.uniform_filter(m.astype(np.float32), r)
w = share(seen, 7) + 1e-3; lawn = seen & (share(seen & (green > .045), 7) / w > .5); flat = seen & ~lawn
# under trees and in shadow the ground is what it is around them; the map's own lines win where the two differ by less than a stride
w = share(seen, 45); round_ = share(lawn, 45) / (w + 1e-3); soft = np.isin(L, (1, 2, 4)) & ~foot
new = nd.binary_opening((lawn | (~seen & (round_ > .55) & (w > .06))) & soft, iterations=3); del w, round_, wide, shaggy
# on the map's lawns, what is not grass is mostly paving the map does not know: paths, courts, the ring round a fountain. Only the brown and not too bright is soil
brown = (warm > .045) & (Y < 150); bare = nd.binary_opening(flat & (L == 3) & brown, iterations=3); laid = nd.binary_opening(flat & (L == 3) & ~brown, iterations=2)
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
    i, j = k; x0, z0 = i * T, j * T; p = np.asarray(Image.open(f'{cache}/{i}_{j}.jpg').convert('RGB')); n = 2048; c = (np.minimum(z0 * 2 + np.arange(n) // 2, H - 1)[:, None], np.minimum(x0 * 2 + np.arange(n) // 2, W - 1)[None])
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

# --- trees: one for every crown in the photo, the biggest first; those on the map that are not there go
crown = leafy[::2, ::2]; r = np.minimum(nd.distance_transform_edt(crown), 7.5); r += nd.uniform_filter(np.random.default_rng(1).random(r.shape), 3) * .2; near = nd.maximum_filter(r, 3) == r; zs, xs = np.nonzero(near & (r > 2.1)); o = np.argsort(-r[zs, xs])
ok = np.isin(L[::2, ::2], (1, 2, 3, 4)) & ~nd.binary_dilation(foot[::2, ::2], iterations=1) & ~nd.binary_dilation((L == 0)[::2, ::2], iterations=1); far, (iz, ix) = nd.distance_transform_edt(~ok, return_indices=True)
old = np.array(C['trees'], np.float32).reshape(-1, 3); leaf = share(crown, 5); veil = share((dark | hid)[::2, ::2], 5); tx, tz = (np.clip((old[:, a] / 10).astype(int), 0, n - 1) for a, n in ((0, NX), (1, NZ))); drop = np.nonzero((leaf[tz, tx] < .12) & (veil[tz, tx] < .6))[0]
grid = {}; put = lambda x, z, r: grid.setdefault((int(x // 8), int(z // 8)), []).append((x, z, r)); [put(x / 10, z / 10, 3) for n, (x, z, k) in enumerate(old) if n not in set(drop.tolist())]; new_ = []
for z, x in zip(zs[o], xs[o]):
    s = float(r[z, x]); a, b = (int(iz[z, x]), int(ix[z, x])) if far[z, x] <= s else (-1, -1)
    if a < 0 or any(math.hypot(u - b, v - a) < .95 * (s + t) for i in range(b // 8 - 2, b // 8 + 3) for j in range(a // 8 - 2, a // 8 + 3) for u, v, t in grid.get((i, j), ())): continue
    put(b, a, s); g = green[z * 2, x * 2]; new_.append((b * 10 + 5, a * 10 + 5, 1 if s > 5.5 else 0 if g > .09 else 4, round(s * 100)))
print(len(old), 'trees on the map,', len(drop), 'not there,', len(new_), 'more in the photo; lawn', new.sum() / 4e4, 'ha more,', (bare | laid).sum() / 4e4, 'ha less, of which paved', laid.sum() / 4e4)

head = dict(px=512, m=128, base=[0, len(base)], cells=[]); parts = [base]; at = len(base)
for name, a in (('cover', cover), ('trees', np.array(new_, np.uint16)), ('drop', drop.astype(np.uint16))): z = zlib.compress(a.tobytes(), 9); head[name] = [at, len(z)]; parts.append(z); at += len(z)
for i, j, b in cells: head['cells'].append([i, j, at, len(b)]); parts.append(b); at += len(b)
h = json.dumps(head, separators=(',', ':')).encode(); open(f'{HERE}/assets/ground.bin', 'wb').write(struct.pack('<I', len(h)) + h + b''.join(parts)); print(len(cells), 'cells,', len(base), 'bytes base,', os.path.getsize(f'{HERE}/assets/ground.bin'), 'bytes')
np.savez_compressed(f'{work}/new_trees.npz', t=np.array(new_)); Image.open(io.BytesIO(base)).convert('RGB').save(f'{work}/base.png')
