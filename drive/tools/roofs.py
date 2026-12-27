"""Real roofs from NSW Government aerial photos -> assets/roofs.webp, one picture over the whole map.   python3 -I tools/roofs.py <photo cache folder> [check.png]
Towers lean in an aerial photo, so a roof lies beside its footprint. For each 200 m square the lean is the one that puts most building outlines on edges in the photo; every roof is then moved back onto its own footprint.
The picture is not in the repository: see "Real roofs" in the README for its licence. Without the file the game draws its own roofs."""
import json, math, os, subprocess, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); cache = sys.argv[1]; os.makedirs(cache, exist_ok=True)
JS = "import { loadCity } from './js/data.js'; import { readFileSync } from 'fs'; const C = await loadCity(async (u) => { return new Uint8Array(readFileSync(u)).buffer; }), b = C.A.bb; console.log(JSON.stringify({ play: C.play, b: C.outlines.map((r, i) => [(b[i * 11 + 4] - b[i * 11 + 10]) / 10, b[i * 11 + 5], r]) }));"
C = json.loads(subprocess.run(['node', '--import', './tests/three.mjs', '--input-type=module', '-e', JS], cwd=HERE, capture_output=True, text=True, check=True).stdout)
X0, Z0, W, D = C['play']; N = 4096; M = W / N; H = round(D / M); LON, LAT, KX, KZ = 151.2093, -33.8688, 92534, 110924; R = 6378137
merc = lambda x, z: (math.radians(LON + x / KX) * R, R * math.log(math.tan(math.pi / 4 + math.radians(LAT - z / KZ) / 2)))
T = 512                                                          # one photo covers 512 m at 25 cm a pixel; ground.py uses the same ones
def get(k):
    i, j = k; f = f'{cache}/{i}_{j}.jpg'; (a, b), (c, d) = merc(X0 + i * T, Z0 + (j + 1) * T), merc(X0 + (i + 1) * T, Z0 + j * T)
    if not os.path.exists(f): b = urllib.request.urlopen(f'https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Imagery/MapServer/export?bbox={a},{b},{c},{d}&bboxSR=3857&imageSR=3857&size=2048,2048&format=jpg&f=image', timeout=90).read(); assert b[:2] == b'\xff\xd8', b[:300]; open(f, 'wb').write(b)
    return k, Image.open(f).convert('RGB').resize((round(T / M), round(T / M)), Image.LANCZOS)
nx, nz = math.ceil(W / T), math.ceil(D / T); im = Image.new('RGB', (N, H))
with ThreadPoolExecutor(3) as ex:
    for (i, j), p in ex.map(get, [(i, j) for i in range(nx) for j in range(nz)]): im.paste(p, (round(i * T / M), round(j * T / M)))
im = np.asarray(im)[:H, :N]; g = im.astype(np.float32).mean(2) ** .5; gz, gx = np.gradient(g)

B = []                                                           # points along each outline and the wall's direction there, in pixels
for h, st, rings in C['b']:
    q = (np.array(rings[0]) - [X0, Z0]) / M; e = np.roll(q, -1, 0) - q; l = np.hypot(*e.T); keep = l > 1.5; pts, nor = [], []
    for a, d, n in zip(q[keep], e[keep], l[keep]): t = np.arange(.5, n)[:, None] / n; pts.append(a + d * t); nor.append(np.repeat([[d[1] / n, -d[0] / n]], len(t), 0))
    B.append((h, st, rings, np.concatenate(pts) if pts else np.zeros((0, 2)), np.concatenate(nor) if nor else np.zeros((0, 2)), q.mean(0)))
def score(b, sx, sz):                                            # how well the outline sits on edges when moved by each (sx, sz)
    p, n = b[3], b[4]; x = np.clip((p[:, 0] + sx[:, None]).round().astype(int), 0, N - 1); z = np.clip((p[:, 1] + sz[:, None]).round().astype(int), 0, H - 1)
    return np.minimum(np.abs(gx[z, x] * n[:, 0] + gz[z, x] * n[:, 1]), 1.5).mean(1)
k = np.arange(-.36, .361, .02); LX, LZ = (a.ravel() for a in np.meshgrid(k, k)); lean = {}; S = 200 / M; mids = np.array([b[5] for b in B]); tall = [i for i, b in enumerate(B) if b[0] > 14 and len(b[3]) > 30 and b[1] != 9]
votes = {i: (lambda s: (s - s.mean()) * min(B[i][0], 80) ** .5)(score(B[i], LX * B[i][0] / M, LZ * B[i][0] / M)) for i in tall}
for i in range(math.ceil(N / S)):
    for j in range(math.ceil(H / S)):
        near = [t for t in tall if np.hypot(*(mids[t] - [(i + .5) * S, (j + .5) * S])) < 260 / M]
        if len(near) >= 4: s = sum(votes[t] for t in near); a = int(s.argmax()); lean[i, j] = (LX[a], LZ[a], round(float((s[a] - s.mean()) / s.std()), 1), len(near))
json.dump(dict(size=200, lean=[[int(i), int(j), float(v[0]), float(v[1])] for (i, j), v in lean.items()]), open(f'{cache}/lean.json', 'w'))      # for ground.py
print({k: tuple(round(float(q), 2) for q in v) for k, v in list(lean.items())[::9]})
out = np.full((H, N, 3), 128, np.uint8); a = np.arange(-4, 4.01, .5) / M; RX, RZ = (q.ravel() for q in np.meshgrid(a, a)); far = np.exp(-(np.hypot(RX, RZ) * M / 5) ** 2); moved = []
for h, st, rings, p, n, mid in sorted(B, key=lambda b: b[0]):    # low roofs first, so a tower covers its podium
    if st == 9 or len(p) < 6: continue
    L = lean.get((int(mid[0] // S), int(mid[1] // S)), (0, 0)); s = score((0, 0, 0, p, n), L[0] * h / M + RX, L[1] * h / M + RZ) * far; b = int(s.argmax()); ox, oz = L[0] * h / M + RX[b], L[1] * h / M + RZ[b]; moved.append(math.hypot(ox, oz) * M)
    q = [(np.array(r) - [X0, Z0]) / M for r in rings]; x0, z0 = np.maximum(np.floor(q[0].min(0)).astype(int) - 1, 0); x1, z1 = np.minimum(np.ceil(q[0].max(0)).astype(int) + 2, [N, H])
    if x1 <= x0 or z1 <= z0: continue
    m = Image.new('L', (int(x1 - x0), int(z1 - z0))); d = ImageDraw.Draw(m)
    for i, r in enumerate(q): d.polygon([tuple(v) for v in r - [x0, z0]], fill=0 if i else 1, outline=1)
    ys, xs = np.nonzero(np.asarray(m)); sx = np.clip((xs + x0 + ox).round().astype(int), 0, N - 1); sz = np.clip((ys + z0 + oz).round().astype(int), 0, H - 1); v = im[sz, sx]
    if len(v): c = v.mean(0); k = min(2.6, max(1, 96 / c.mean())); out[ys + z0, xs + x0] = np.clip(v * k * (c.mean() / c) ** min(1, k - 1) * [1.02, 1, .97], 0, 255)      # a roof in a tower's shadow is dark and blue: the game has its own sun, so take the shade out
Image.fromarray(out).save(f'{HERE}/assets/roofs.webp', quality=78, method=5); print(out.shape, os.path.getsize(f'{HERE}/assets/roofs.webp'), 'bytes; moved on average', round(float(np.mean(moved)), 1), 'm, most', round(max(moved), 1))
if len(sys.argv) > 2: c = (slice(3300, 4100), slice(1700, 2500)); Image.fromarray(np.hstack([im[c], out[c]])).save(sys.argv[2])
