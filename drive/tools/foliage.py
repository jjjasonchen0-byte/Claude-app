# Twigs of Sydney's trees -> assets/tree/leaf.webp (colour, coverage) and leaf_n.webp (surface direction, shade between the leaves).
# Every leaf is a piece of a scanned one (Poly Haven, CC0) bent into the shape of the species and set on a twig in 3D the way it grows; the twig is then seen from the front.
# 4 x 4 pictures: plane, fig, gum, gum 2 | brush box, paperbark, bottlebrush, she-oak | Norfolk pine, jacaranda flowers, jacaranda leaf, palm frond | small leaves, fern, strap leaves, cypress
# usage: python3 foliage.py <folder with <id>__<map>.<ext> 2k> <out folder> [bark | less | numbers, for a look at only those]
from multiprocessing import Pool
import sys, glob, math, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
SRC, OUT = sys.argv[1:3]; ONLY = [int(i) for i in sys.argv[3:] if i.isdigit()]; C, SS = 512, 3; N = C * SS; A = np.array; rad = math.radians
# leaf_m.webp: the smaller copies of leaf.webp, 1024 wide at the left, the others in a column beside it. Plain averaging closes the gaps between leaves, and a twig far away turns into one big leaf;
# here every copy keeps the share of gaps the full picture has, and some chance decides which spots stay, so that it still reads as many small leaves
def less():
    p = np.asarray(Image.open(f'{OUT}/leaf.webp').convert('RGBA'), np.float32) / 255; c, a = p[..., :3] ** 2.2, p[..., 3]; keep = (a > .5).reshape(4, C, 4, C).mean((1, 3)); r = np.random.default_rng(5); half = lambda m: (m[::2, ::2] + m[1::2, ::2] + m[::2, 1::2] + m[1::2, 1::2]) / 4; out = np.zeros((1024, 1536, 4), np.float32); y = 0
    while len(a) > 1:
        w = half(a) + 1e-3; c = half(c * (a + 1e-3)[..., None]) / w[..., None]; a = half(a); n = len(a); b = a.copy()
        for j in range(4 if n >= 16 else 0):
            for i in range(4): k = n // 4; q = b[j * k:j * k + k, i * k:i * k + k]; q += r.normal(0, q.std() * (.35 if n == 1024 else .85) * (.4 if j * 4 + i in (8, 11, 15) else 1), q.shape) * (q > .06) - (q <= .06); q[:] = .5 + (q - np.quantile(q, 1 - keep[j, i])) * 1.4
        at = (0, 0) if n == 1024 else (y, 1024); out[at[0]:at[0] + n, at[1]:at[1] + n] = np.dstack([(c * np.exp(r.normal(0, .25 if n == 1024 else .5, (n, n, 1)))) ** (1 / 2.2), b]); y += n if n < 1024 else 0
    Image.fromarray((np.clip(out, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA').save(f'{OUT}/leaf_m.webp', quality=88, method=6, exact=True)
if sys.argv[3:] == ['less']: less(); sys.exit()      # only leaf_m.webp, for a leaf.webp that is there already (scans.mjs)
lin = lambda c: (np.asarray(c, np.float32) / 255) ** 2.2
def scan(a, d='Diffuse', al='Alpha'): f = lambda m: glob.glob(f'{SRC}/{a}__{m}.*')[0]; return lin(Image.open(f(d)).convert('RGB')), np.asarray(Image.open(f(al)).convert('L'), np.float32) / 255
ISL, PAC, S1, S2, S4, JAC, SMALL, FERN = scan('island_tree_01', 'leaves_diff', 'leaves_alpha'), scan('pachira_aquatica_01', 'leaves_diff', 'leaves_alpha'), scan('shrub_01'), scan('shrub_02'), scan('shrub_04'), scan('jacaranda_tree', 'leaves_diff', 'leaves_alpha'), scan('tree_small_02', 'leaves_diff', 'leaves_alpha'), scan('fern_02')
# where each leaf lies in its scan: foot, tip, width (in 640ths of the picture)
LEAF = dict(fig=[(ISL, (175, 246), (177, 14), 108), (ISL, (62, 252), (56, 16), 78), (ISL, (58, 603), (55, 407), 100)], gum=[(S2, (364, 538), (360, 209), 60), (S2, (494, 521), (441, 266), 42), (S2, (589, 519), (534, 252), 42)], box=[(PAC, (184, 243), (127, 33), 74), (PAC, (186, 242), (289, 99), 60)],
            dull=[(S4, (192, 583), (182, 413), 54), (S4, (289, 589), (271, 451), 60)], plane=[(S1, (231, 476), (214, 268), 160)], small=[(SMALL, (143, 485), (50, 508), 58), (SMALL, (131, 216), (40, 245), 56)])
unit = lambda v: v / (np.linalg.norm(v) + 1e-9)

class Cell:
    def __init__(s, seed, metres): s.r = np.random.default_rng(seed); s.px = N / metres; s.w = metres; s.p = []; s.c = []; s.n = []
    def put(s, p, c, n): s.p.append(p.astype(np.float32)); s.c.append(np.broadcast_to(np.asarray(c, np.float32), p.shape)); s.n.append(np.broadcast_to(np.asarray(n, np.float32), p.shape))
    # one leaf from its foot: d along it, n out of its upper side. wide(v): half width; k: sideways curve (a sickle), droop, fold along the midrib
    def leaf(s, kind, pos, d, n, L, W, col, wide=lambda v: np.sin(np.pi * np.clip(v, 0, 1) ** .8) ** .75, k=0., droop=.12, fold=.25, vary=.16, keep=.75):
        r = s.r; (im, al), a, b, w = LEAF[kind][r.integers(len(LEAF[kind]))]; q = 1.35 * s.px; nv, ns = max(6, int(L * q)), max(4, int(W * q)); v, t = np.meshgrid(np.linspace(0, 1, nv), np.linspace(-1, 1, ns), indexing='ij'); m = wide(v, t) if wide is lobed else np.abs(t) <= wide(v); v, t = v[m], t[m]
        f = im.shape[0] / 640; a, b = A(a) * f, A(b) * f; ax = b - a; sd = A([-ax[1], ax[0]]) / np.hypot(*ax) * w * f / 2; q = a + ax * (.02 + v[:, None] * .96) + sd * (t * .9)[:, None]; x, y = (q + .5).astype(int).T; x, y = x.clip(0, im.shape[1] - 1), y.clip(0, im.shape[0] - 1); c = im[y, x]
        ok = al[y, x] > .5; c = np.where(ok[:, None], c, c[ok].mean(0) if ok.any() else .1); g = c.mean(0); lum = c.sum(1, keepdims=True) / g.sum(); own = c / g; c = (own ** .6 * lum ** .4 * keep + 1 - keep) * lin(col) * (1 + r.normal(0, vary)) * (1 + A([.35, .1, 0]) * max(0, r.normal(0, vary)))
        d = unit(d); n = unit(n - d * (n @ d)); u = np.cross(n, d); o = t * W / 2; P = pos + d * (L * v * (1 - .5 * abs(k) * v))[:, None] + u * (o + k * L * v * v)[:, None] + n * (np.abs(o) * fold - droop * L * v * v)[:, None]
        nn = n - u * (np.sign(t) * fold)[:, None] + d * (2 * droop * v)[:, None]; flip = nn[:, 2] < 0; nn[flip] *= -1; c = np.where(flip[:, None], c * A([1.25, 1.2, 1.35]), c); s.put(P, c, nn)
    # a round stem or needle through the points p
    def stem(s, p, r0, r1, col):
        p = np.asarray(p, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; k = max(4, int(L[-1] * s.px * 1.3)); t = np.linspace(0, L[-1], k); q = np.stack([np.interp(t, L, p[:, i]) for i in range(3)], 1); d = np.gradient(q, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9; u = np.cross(d, A([0, 0, 1.])); u /= np.linalg.norm(u, axis=1, keepdims=True) + 1e-9
        rr = np.interp(t, [0, L[-1]], [r0, r1]); m = max(2, int(max(r0, r1) * 2 * s.px * 1.3)); f = np.linspace(-1, 1, m); z = np.sqrt(1 - f * f * .98); P = q[:, None] + u[:, None] * (f[None, :, None] * rr[:, None, None]) + A([0, 0, 1.]) * (z[None, :, None] * rr[:, None, None]); n = u[:, None] * f[None, :, None] + A([0, 0, 1.]) * z[None, :, None]; s.put(P.reshape(-1, 3), lin(col), n.reshape(-1, 3))
    # a whole scanned frond laid from a to b (pixels foot, tip, height), slightly arched
    def frond(s, sc, box, foot, tip, pos, d, n, L, col, droop=.15):
        im, al = sc; f = im.shape[0] / 640; a, b = A(foot) * f, A(tip) * f; ax = b - a; l = np.hypot(*ax); H = box * f; q = 1.3 * s.px; W = L * H / l; v, t = np.meshgrid(np.linspace(0, 1, int(L * q)), np.linspace(-.5, .5, int(W * q)), indexing='ij'); v, t = v.ravel(), t.ravel(); p = a + ax * v[:, None] + A([-ax[1], ax[0]]) / l * H * t[:, None]; x, y = (p + .5).astype(int).T; m = (x >= 0) & (y >= 0) & (x < im.shape[1]) & (y < im.shape[0]); x, y = x.clip(0, im.shape[1] - 1), y.clip(0, im.shape[0] - 1); m &= al[y, x] > .5; v, t, x, y = v[m], t[m], x[m], y[m]; c = im[y, x]; c = c / c.mean(0) * lin(col) * (1 + s.r.normal(0, .15))
        d = unit(d); n = unit(n - d * (n @ d)); u = np.cross(n, d); s.put(pos + d * (L * v)[:, None] + u * (t * W)[:, None] + n * (-droop * L * v * v - .25 * W * t * t)[:, None], c, n + d * (2 * droop * v)[:, None] + u * (t * .5)[:, None])
    # nearest point wins; what lies deeper between the leaves gets less light
    def shoot(s):
        p, c, n = (np.concatenate(k) for k in (s.p, s.c, s.n)); f = min(1, .985 * s.w / np.quantile(p[:, 0], .9995), .485 * s.w / np.quantile(np.abs(p[:, 1]), .9995)); p = p * f; n = n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9); x = (p[:, 0] * s.px).astype(int); y = ((s.w / 2 - p[:, 1]) * s.px).astype(int); m = (x >= 3) & (y >= 3) & (x < N - 3) & (y < N - 3); o = np.nonzero(m)[0]; o = o[np.argsort(p[o, 2], kind='stable')]; i = y[o] * N + x[o]
        z = np.full(N * N, -9., np.float32); z[i] = p[o, 2]; col = np.zeros((N * N, 3), np.float32); col[i] = c[o]; nr = np.zeros((N * N, 3), np.float32); nr[i] = n[o]; z, col, nr = z.reshape(N, N), col.reshape(N, N, 3), nr.reshape(N, N, 3); a = (z > -8).astype(np.float32)
        ao = np.ones((N, N), np.float32); back = np.where(a > 0, z, p[:, 2].min() - .02)
        for w, k in ((.012, 5.), (.035, 3.), (.09, 1.5)): b = nd.gaussian_filter(back, w * s.px); ao *= np.exp(-np.clip(b - z, 0, .2) / w * .28 * k / 3)
        a4 = lambda m: m.reshape(C, SS, C, SS, *m.shape[2:]).mean((1, 3)); w = a4(a); f = lambda m: a4(m * a[..., None]) / np.maximum(w, 1e-4)[..., None]; col, nr, ao = f(col), f(nr), f(ao[..., None])
        # the colour runs on past the edge, so that small copies keep clean edges
        v = np.dstack([col, nr, ao]); idx = nd.distance_transform_edt(w < .3, return_distances=False, return_indices=True); return v[tuple(idx)], w

def bush(s, n, spread=.5, reach=.9, z=.16):      # a forked twig: main stem to the right, side twigs both ways. Gives back points with their direction
    r = s.r; W = s.w; out = []; main = [A([0, 0, 0.])]; d = A([1, 0, 0.])
    for i in range(12): d = unit(d + A([0, r.normal(0, .06), r.normal(0, .06)])); main.append(main[-1] + d * W * reach / 12)
    twigs = [(A(main), .012 * W, .004 * W)]
    for i in range(n): k = 1 + int((i + .5) / n * 10); g = 1 if i % 2 else -1; e = spread * (1 - .45 * k / 11) * r.uniform(.75, 1.1); q = [main[k]]; h = unit(A([.75, g * r.uniform(.6, 1), r.normal(0, .5)])); [q.append(q[-1] + unit(h + A([j * .06, 0, 0])) * W * e / 6 * .95) for j in range(6)]; twigs.append((A(q), .006 * W, .0025 * W))
    for p, a, b in twigs: p[:, 2] = p[:, 2].clip(-z * W, z * W)
    return twigs
def along(p, t): k = t * (len(p) - 1); i = min(len(p) - 2, int(k)); return p[i] + (p[i + 1] - p[i]) * (k - i), unit(p[i + 1] - p[i])
Z = A([0, 0, 1.]); ell = lambda a: (lambda v: np.sin(np.pi * np.clip(v, 0, 1) ** a) ** .7)

# London plane: five pointed lobes with a few coarse teeth, drawn once as a picture
_p = [(0, 0), (.14, .06), (.5, -.04), (.42, .1), (.62, .18), (.48, .24), (.98, .5), (.72, .5), (.78, .62), (.5, .52), (.34, .56), (.46, .76), (.3, .74), (.26, .86), (0, 1)]; _i = Image.new('L', (256, 256)); ImageDraw.Draw(_i).polygon([(128 + x * 126, 12 + y * 240) for x, y in _p + [(-x, y) for x, y in _p[::-1]]], fill=255); LOBES = np.asarray(_i) > 0
def lobed(v, t): return LOBES[(v * 255).astype(int), ((t + 1) * 127.5).astype(int)]
def plane(s):
    for p, a, b in bush(s, 9, .48):
        s.stem(p, a, b, (96, 88, 62))
        for t in np.linspace(.08, 1, 17): q, d = along(p, t); g = s.r.choice([-1, 1]); e = unit(d * s.r.uniform(.2, 1) + A([0, g * s.r.uniform(.2, 1.), s.r.normal(0, .3)])); f = q + e * .05; s.stem([q, f], .0022, .0018, (120, 124, 70)); s.leaf('plane', f, e, Z + s.r.normal(0, .38, 3), s.r.uniform(.095, .14), s.r.uniform(.105, .15), (86, 112, 48), lobed, droop=.2, fold=.1)
def fig(s):
    for p, a, b in bush(s, 11, .46):
        s.stem(p, a * 1.3, b * 1.4, (92, 84, 70))
        for t in np.r_[np.linspace(.15, .92, 8), [1] * 7]: q, d = along(p, t); e = unit(d * s.r.uniform(.3, 1) + A([0, s.r.normal(0, .8), s.r.normal(0, .4)])); s.leaf('fig', q + e * .03, e, Z + s.r.normal(0, .4, 3), s.r.uniform(.13, .2), s.r.uniform(.064, .09), (60, 84, 38) if s.r.random() < .97 else (120, 112, 48), ell(.85), droop=.12, fold=.18)
def gum(s, seed=0, n=14, tip=(100, 110, 66)):      # leaves hang from thin twigs like sickles, edge on as often as not
    for p, a, b in bush(s, n, .52):
        p[:, 1] += .02 * np.linspace(0, 1, len(p)); s.stem(p, a * .8, b * .7, (128, 92, 62))
        for t in np.linspace(.06, 1, 32): q, d = along(p, t); g = s.r.choice([-1, 1]); e = unit(A([1.1, 0, 0]) + d * .3 + A([0, g * s.r.uniform(.1, .95), s.r.normal(0, .35)])); s.leaf('gum', q + e * .012, e, unit(Z * .8 + s.r.normal(0, .75, 3)), s.r.uniform(.12, .21), s.r.uniform(.024, .037), tip if s.r.random() < .95 else (134, 100, 66), lambda v: np.interp(v, [0, .12, .3, .6, .85, 1], [.1, .7, 1, .8, .35, 0]), k=g * s.r.uniform(.08, .3), droop=s.r.uniform(-.05, .15), fold=.12, vary=.2)
def box(s):
    for p, a, b in bush(s, 10, .46):
        s.stem(p, a, b * 1.3, (112, 84, 62))
        for t in (.18, .34, .5, .66, .82, 1, 1): q, d = along(p, t); [s.leaf('box', q, unit(d * s.r.uniform(.3, .8) + A([0, math.sin(h), math.cos(h) * .5])), Z + s.r.normal(0, .3, 3) + d * .2, s.r.uniform(.1, .15), s.r.uniform(.044, .06), (68, 94, 42), ell(.9), droop=.15, fold=.2) for h in s.r.uniform(0, 6.28) + np.arange(5) * 1.257]
def spike(s, q, d, l, n, L, W, col, kind='dull'):      # stiff narrow leaves all round a stem
    for t in np.linspace(0, 1, n): h = s.r.uniform(0, 6.28); e = unit(d * .75 + A([0, math.sin(h), math.cos(h) * .8])); s.leaf(kind, q + d * l * t, e, Z + s.r.normal(0, .6, 3), L * s.r.uniform(.7, 1.1), W, col, ell(.9), droop=.05, fold=.1, vary=.14, keep=.5)
def paper(s, red=0):
    for p, a, b in bush(s, 17, .46):
        s.stem(p, a * .7, b, (118, 98, 78)); q, d = along(p, .2); e, _ = along(p, 1); l = np.linalg.norm(e - q); spike(s, q, unit(e - q), l, int(l * 340), .078, .0155, (78, 96, 54))
        if red and s.r.random() < red:      # bottlebrush: red threads round the twig, a tuft of new leaves beyond
            o, d = along(p, .62); [s.stem([o + d * k, o + d * k + unit(A([d[0] * .3, d[1] * .3, 0]) + A([0, 0, 1]) * math.cos(h) + A([-d[1], d[0], 0]) * math.sin(h)) * .03], .0011, .0016, (176, 26 + s.r.integers(30), 34)) for k, h in zip(s.r.uniform(-.045, .055, 620), s.r.uniform(0, 6.28, 620))]
def oak(s):      # she-oak: hundreds of thin green twigs hang like hair
    for p, a, b in bush(s, 12, .42):
        s.stem(p, a, b, (84, 70, 56))
        for t in np.linspace(.05, 1, 80): q, d = along(p, t); e = unit(A([1, 0, 0]) + d * .35 + s.r.normal(0, .26, 3)); L = s.r.uniform(.16, .3); s.stem([q, q + e * L * .5 + s.r.normal(0, .006, 3), q + (e + A([.3, 0, 0])) * L * .8], .003, .002, tuple(A((84, 94, 60)) * s.r.uniform(.75, 1.2)))
def norfolk(s):      # a flat spray: ropes of short needles left and right of one stem
    for y0 in (0,):
        s.stem([[0, 0, 0], [s.w * .97, 0, 0]], .011, .004, (86, 74, 54))
        for i, x in enumerate(np.linspace(.03, .97, 100)):
            g = 1 if i % 2 else -1; L = s.w * .4 * min(1, (1 - x) * 2.2 + .22) * s.r.uniform(.85, 1.05); q = A([x * s.w, 0, 0]); e = unit(A([.62, g, s.r.normal(0, .15)])); s.stem([q, q + e * L * .6, q + e * L + A([L * .08, 0, 0])], .0085, .006, tuple(A((60, 82, 42)) * s.r.uniform(.8, 1.15)))
            for k in np.linspace(.04, 1, int(L * 150)): h = s.r.uniform(-1, 1); o = q + e * L * k; s.stem([o, o + unit(e * .9 + A([-e[1], e[0], 0]) * h + Z * .5) * .022], .0022, .0014, tuple(A((66, 92, 46)) * s.r.uniform(.8, 1.3)))
def bloom(s):      # jacaranda in November: loose heads of lilac trumpets on bare twigs
    for p, a, b in bush(s, 8, .46):
        s.stem(p, a, b, (104, 92, 78))
        for t in 1.02 - .8 * s.r.random(190) ** 1.6: q, d = along(p, min(1, t)); o = q + s.r.normal(0, .03, 3); e = unit(A([.7, -.1, .3]) + s.r.normal(0, .7, 3)); L = s.r.uniform(.026, .042); s.leaf('dull', o, e, Z + s.r.normal(0, .5, 3), L, L * .7, [(150, 124, 206), (134, 106, 194), (168, 146, 216)][s.r.integers(3)], lambda v: np.interp(v, [0, .5, .8, .93, 1], [.35, .55, 1, .85, .35]), droop=-.2, fold=.5, vary=.1, keep=.35)
JF = [((105, 143), (628, 130), 285), ((638, 513), (160, 498), 255), ((2, 320), (270, 330), 230)]
def jaca(s):
    for i in range(18): f, t, h = JF[s.r.integers(2)]; y = (i / 17 - .5) * 1.5; q = A([s.r.uniform(0, .42) * s.w, y * .16 * s.w, s.r.normal(0, .05)]); s.frond(JAC, h, f, t, q, A([1, y * .75, s.r.normal(0, .2)]), Z + s.r.normal(0, .25, 3), s.w * s.r.uniform(.42, .55), (84, 108, 46))
    s.stem([[0, 0, -.02], [s.w * .5, 0, -.02]], .012, .005, (104, 92, 78))
def palm(s):      # one whole frond, seen from above: long leaflets either side of the stem
    s.stem([[0, 0, .03], [s.w * .5, 0, .03], [s.w * .98, 0, .02]], .028, .006, (128, 132, 66))
    for i, x in enumerate(np.linspace(.07, .985, 112)):
        g = 1 if i % 2 else -1; L = s.w * .43 * min(1, .3 + x * 4) * min(1, (1 - x) * 1.7 + .3); q = A([x * s.w, 0, .02]); e = unit(A([.55 + x * .9, g, s.r.normal(0, .12)])); s.leaf('box', q, e, Z + A([0, g * .3, 0]) + s.r.normal(0, .15, 3), L * s.r.uniform(.92, 1.05), s.w * .018, (82, 104, 46), lambda v: np.interp(v, [0, .1, .6, 1], [.5, 1, .8, 0]), droop=.12, fold=.35, vary=.1, keep=.5)
def small(s):
    for p, a, b in bush(s, 16, .47):
        s.stem(p, a * .8, b, (98, 80, 60))
        for t in np.linspace(.06, 1, 24): q, d = along(p, t); g = s.r.choice([-1, 1]); e = unit(d * .6 + A([0, g, s.r.normal(0, .5)])); s.leaf('small', q + e * .005, e, Z + s.r.normal(0, .42, 3), s.r.uniform(.05, .075), s.r.uniform(.028, .04), (70, 98, 42) if s.r.random() < .95 else (132, 84, 52), ell(.9), droop=.12, fold=.2)
FB = [((106, 606), (114, 72), 92), ((245, 482), (232, 20), 88), ((512, 566), (497, 72), 78)]
def fern(s):      # two fronds side by side
    for k, y in enumerate((-.25, .25)): f, t, h = FB[k]; s.frond(FERN, h, f, t, A([.01 * s.w, y * s.w, 0]), A([1, 0, 0]), Z, s.w * .97, (84, 112, 44), droop=.05)
def strap(s):      # lomandra, grass trees, flax: blades out of one foot
    for i in range(190): h = float(np.clip(s.r.normal(0, .26), -.5, .5)); L = s.w * s.r.uniform(.6, 1.0); e = A([math.cos(h), math.sin(h), 0]); g = math.copysign(1, h); s.leaf('gum', A([0, h * .05 * s.w, s.r.uniform(-.05, .05)]), e, Z + s.r.normal(0, .5, 3), L, s.w * s.r.uniform(.014, .022), (92, 114, 52) if s.r.random() < .86 else (160, 142, 92), lambda v: np.interp(v, [0, .1, .7, 1], [.8, 1, .8, 0]), k=g * s.r.uniform(0, .28), fold=.3, keep=.4)
def cypress(s):      # flat fans of scale leaves
    for p, a, b in bush(s, 15, .42, z=.08):
        s.stem(p, a * .8, b, (92, 74, 54))
        for t in np.linspace(.08, 1, 23):
            q, d = along(p, t); g = s.r.choice([-1, 1]); e = unit(d + A([0, g * .7, s.r.normal(0, .35)])); L = s.r.uniform(.05, .09); s.stem([q, q + e * L], .0034, .0022, (76, 104, 44))
            for k in np.linspace(.15, 1, 7): h = 1 if s.r.random() < .5 else -1; f = unit(e + A([-e[1], e[0], 0]) * h * .7 + A([0, 0, s.r.normal(0, .25)])); s.stem([q + e * L * k, q + e * L * k + f * .026], .0032, .002, tuple(A((78, 108, 44)) * s.r.uniform(.8, 1.2)))
CELLS = [(plane, 1.05), (fig, .95), (gum, 1.05), (lambda s: gum(s, 1, 13, (108, 112, 72)), 1.15), (box, .85), (paper, .62), (lambda s: paper(s, .75), .62), (oak, .95), (norfolk, 1.3), (bloom, .8), (jaca, .95), (palm, 3.2), (small, .55), (fern, .8), (strap, .9), (cypress, .55)]
# barks of the trunks -> bN.webp (colour) and bNn.webp (direction, roughness): scan, colour the bark has on that tree in Sydney, how much of the scan's own colours and blotches to keep
BARK = [('japanese_sycamore', None, 1, 0), ('bark_bluegum', (172, 156, 136), .7, .5), ('bark_brown_02', (76, 65, 56), .15, .8), ('chinese_hackberry_bark', (126, 117, 104), .4, .5), ('palm_tree_bark', (138, 126, 110), .5, .7), ('pine_bark', (92, 77, 64), .35, .5), ('japanese_camphor_bark', (184, 166, 144), .4, .7), ('trident_maple_bark', (100, 87, 72), .5, .5)]
def bark(i):
    a, col, hue, flat = BARK[i]; M = 1024; g = lambda m, k: np.asarray(Image.open(glob.glob(f'{SRC}/{a}__{m}.*')[0]).convert(k).resize((M, M), Image.LANCZOS), np.float32) / 255; c = g('Diffuse', 'RGB') ** 2.2 * (.35 + .65 * g('AO', 'L')[..., None]); n = g('nor_gl', 'RGB'); lum = c.mean(-1, keepdims=True); low = nd.gaussian_filter(lum, (M / 8, M / 8, 0), mode='wrap'); lum = lum / (low / low.mean()) ** flat
    if col: q = c / c.mean((0, 1)) + 1e-4; q /= q.mean(-1, keepdims=True); c = lum / lum.mean() * q ** hue * lin(col)
    else: c = c * .8
    save = lambda m, p, k: Image.fromarray((np.clip(m, 0, 1) * 255 + .5).astype(np.uint8)).save(p, quality=k, method=6); save(c ** (1 / 2.2), f'{OUT}/b{i}.webp', 78); save(np.dstack([n[..., 0], n[..., 1], g('Rough', 'L')]), f'{OUT}/b{i}n.webp', 74)
def draw(i): f, w = CELLS[i]; s = Cell(100 + i, w); f(s); return (i, *s.shoot())
if __name__ == '__main__':
    if sys.argv[3:] == ['less']: less(); sys.exit()
    if sys.argv[3:] == ['bark']: [bark(i) for i in range(len(BARK))]; sys.exit()
    one = np.zeros((4 * C, 4 * C, 7), np.float32); al = np.zeros((4 * C, 4 * C), np.float32)
    with Pool(4) as pool:
        for i, v, a in pool.imap_unordered(draw, [i for i in range(16) if not ONLY or i in ONLY]):
            y, x = i // 4 * C, i % 4 * C; one[y:y + C, x:x + C] = v; al[y:y + C, x:x + C] = a; ys, xs = np.nonzero(nd.uniform_filter(a, 5) > .15); print(i, 'fills', [round(float(k) / C, 3) for k in (xs.min(), xs.max(), ys.min(), ys.max())], 'covers %.2f' % a.mean(), flush=True)
    # as dark as real leaves, and wood takes its one texel of this picture from the corner, which must have no hole
    for i in range(16):
        c = one[i // 4 * C:(i // 4 + 1) * C, i % 4 * C:(i % 4 + 1) * C]; m = al[i // 4 * C:(i // 4 + 1) * C, i % 4 * C:(i % 4 + 1) * C] > .5
        if i != 9 and m.any(): c[..., :3] *= min(1, (.068 if i in (2, 3) else .088) / (c[m][:, :3] @ np.float32([.21, .72, .07])).mean())
    al[-24:, -24:] = 1
    b8 = lambda m: (np.clip(m, 0, 1) * 255 + .5).astype(np.uint8); Image.fromarray(np.dstack([b8(one[..., :3] ** (1 / 2.2)), b8(al)]), 'RGBA').save(f'{OUT}/leaf.webp', quality=88, method=6, exact=True); Image.fromarray(np.dstack([b8(one[..., 3:5] * .5 + .5), b8(one[..., 6])])).save(f'{OUT}/leaf_n.webp', quality=82, method=6)
    less()
