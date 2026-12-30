"""Sydney's lights from high up at night, for the title screen: PYLIB=<libs> python3 -I tools/sydney_lights.py <work folder>     -> assets/sydney/lights.webp, 8 m a pixel
A lamp every 30 to 45 m along every street of the game's own map, brighter on the big roads, lit shops, and the windows of tall blocks. After tools/sydney_above_cbd.mjs, which makes the CBD's part."""
import sys; from importlib.util import module_from_spec, spec_from_file_location
from os.path import abspath, dirname, join
s = spec_from_file_location('above', join(dirname(abspath(__file__)), 'sydney_above.py')); A = module_from_spec(s); s.loader.exec_module(A); np, struct, json, zlib, os = A.np, A.struct, A.json, A.zlib, A.os
S = 8; W, H = A.W * A.PX // S, A.H * A.PX // S
def lights(f):
    b = open(f'{A.OUT}/{f}', 'rb').read(); n = struct.unpack('<I', b[4:8])[0]; head = json.loads(zlib.decompress(b[8:8 + n], -15)); o = 8 + n; bi, bj = map(int, f[:-4].split('_')); out = []; rng = np.random.default_rng((bi + 99) * 1000 + bj + 99)
    for k, l in enumerate(head['len']):
        if not l: continue
        t = A.tile(b[o:o + l]); o += l; at = np.array([k % 8 * A.T + bi * A.B, k // 8 * A.T + bj * A.B])
        for e, p in zip(t['edge'], A.strips(t['edge'], t['pt'], 10)):
            if e[0] == 9: continue
            p = p[:, :2] / 50; q = np.hypot(*np.diff(p, axis=0).T); c = np.r_[0, np.cumsum(q)]; big = e[0] < 4; step = 30 if big else 45
            d = np.arange(rng.uniform(0, step), c[-1], step); out.append(np.c_[np.interp(d, c, p[:, 0]) + at[0], np.interp(d, c, p[:, 1]) + at[1], rng.uniform(.7, 1.15, len(d)) * (1.5 if big else .62)])
            d = np.arange(0, c[-1], 6); out.append(np.c_[np.interp(d, c, p[:, 0]) + at[0], np.interp(d, c, p[:, 1]) + at[1], np.full(len(d), .09 if big else .025)])      # the lit road between them
        for r in t['shop']: out.append(np.array([[r[0] / 10 + at[0], r[1] / 10 + at[1], .5]]))
        for r, p in zip(t['block'], A.strips(t['block'], t['bpt'], 3)):
            if r[0] / 2 > 11: p = p / 10; m = min(40, int(r[0] / 2 / 4 * max(1, np.ptp(p[:, 0]) * np.ptp(p[:, 1]) / 900))); out.append(np.c_[rng.uniform(p.min(0), p.max(0), (m, 2)) + at, rng.uniform(.1, .45, m)])
    return np.concatenate(out).astype(np.float32) if out else np.zeros((0, 3), np.float32)
if __name__ == '__main__':
    with A.Pool(4) as p: v = np.concatenate(p.map(lights, [n for n in os.listdir(A.OUT) if n.endswith('.bin') and '_' in n]))
    x, z = (v[:, 0] - A.AREA[0]) / S - .5, (v[:, 1] - A.AREA[1]) / S - .5; i, j = np.floor(x).astype(int), np.floor(z).astype(int); u, w = x - i, z - j; im = np.zeros(W * H, np.float32)
    for a in (0, 1):
        for b in (0, 1): ok = (i + a >= 0) & (j + b >= 0) & (i + a < W) & (j + b < H); im += np.bincount(((j + b) * W + i + a)[ok], (v[:, 2] * (u if a else 1 - u) * (w if b else 1 - w))[ok], W * H)          # shared among four pixels, so that a lamp lies where it stands
    im = im.reshape(H, W); c = np.fromfile(f'{sys.argv[1]}/cbd_lights.raw', np.uint8).reshape(592, 2, 380, 2).astype(np.float32).mean((1, 3)) / 110; x, z = (-1500 - A.AREA[0]) // S, (-2740 - A.AREA[1]) // S; im[z:z + 592, x:x + 380] = np.maximum(im[z:z + 592, x:x + 380] * (c == 0), c)
    out = (np.sqrt(im / 2).clip(0, 1) * 255).round().astype(np.uint8); f = f'{A.OUT}/lights.webp'; A.Image.fromarray(out).save(f, 'WEBP', quality=45, method=4); print(out.shape, len(v), 'lights', os.path.getsize(f) >> 10, 'KB, brightest', im.max(), 'mean', out.mean())
