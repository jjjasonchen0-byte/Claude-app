#!/usr/bin/env python3
"""What each house, block and street edge looks like from above -> facts for tools/sydney_tiles.py. Only measurements are kept, never a picture.
Reads the aerial photos of the NSW Government (Spatial Services, 25 cm a pixel), the property outlines with their addresses from the same service, buildings from Overture Maps.
  python3 sydney_lots.py <data folder> <work folder>         one file of facts for each 512 m square, in <data folder>/hi/facts, then all of them in hi/facts.pkl; waits for photos that are still on their way (hi/q/*.ok)"""
import json, math, os, pickle, sys, time
from multiprocessing import Pool
import numpy as np, shapely
from PIL import Image, ImageDraw
from scipy import ndimage as nd
LON0, LAT0, KX, KY = 151.2093, -33.8688, 92534.0, 110924.0; NN = 2 ** 19; T, Q, M = 512, 4, 20      # Q pixels to the metre, M metres of margin
fx = lambda x: (LON0 + x / KX + 180) / 360 * NN * 256; fz = lambda z: (1 - math.asinh(math.tan(math.radians(LAT0 - z / KY))) / math.pi) / 2 * NN * 256

T_ = np.arange(-72, 73) / 4
def fit(n, tar, pale, green, lit, need, cap):
    """kerb left, kerb right (metres from the middle line, None: not to be seen) and the footpath on each side (metres behind the kerb, width; (0, 0) none, None: not to be seen)"""
    L = np.maximum(lit, 1); ok = lit > max(8, .12 * n)
    if ok.sum() < 60: return None, None, None, None
    f = lambda a: nd.gaussian_filter1d(np.where(ok, a / L, np.interp(np.arange(145), np.nonzero(ok)[0], (a / L)[ok])), .8); t, p, g = f(tar), f(pale), f(green); top = np.median(t[np.abs(T_) < 2.6]); out = []
    if top < .38: return None, None, None, None
    for s in (-1, 1):
        i = 72 + s * np.arange(73); tt, pp, gg = t[i], p[i], g[i]; d = np.arange(73) / 4; k = path = None
        for j in range(9, 60):
            if tt[j] < .5 * top and tt[j + 2] < .5 * top: k = d[j] - (.5 * top - tt[j]) / max(tt[j - 1] - tt[j], .02) * .25 + .3; break
        if k is not None and (gg[j:j + 16].max() < .3 and pp[j:j + 8].max() < .35 or not need - .2 <= k <= cap): k = None        # tar behind tar: a car park, not a kerb
        if k is not None:
            a = int(math.ceil((k + .2) * 4)); q = pp[a:a + 25]; m = int(q.argmax()); base = np.median(q)
            if q[m] > .42 and q[m] > base + .12:
                h = (q[m] + min(base, q[m] * .5)) / 2; lo = hi = m
                while lo > 0 and q[lo - 1] > h: lo -= 1
                while hi < len(q) - 1 and q[hi + 1] > h: hi += 1
                w = (hi - lo + 1) / 4; path = (max(0, (a + lo) / 4 - k - .12), w) if .7 < w < 3.2 else None
            elif gg[a + 2:a + 18].mean() > .45 and q[2:].max() < .3: path = (0, 0)
        out.append((k, path))
    return out[0][0], out[1][0], out[0][1], out[1][1]

def mosaic(d, X0, Z0):
    a, b, c, e = fx(X0 - M), fz(Z0 - M), fx(X0 + T + M), fz(Z0 + T + M); i0, j0, i1, j1 = int(a // 256), int(b // 256), int(c // 256), int(e // 256); im = Image.new('RGB', ((i1 - i0 + 1) * 256, (j1 - j0 + 1) * 256))
    for i in range(i0, i1 + 1):
        for j in range(j0, j1 + 1):
            try: im.paste(Image.open(f'{d}/{i}_{j}.jpg'), ((i - i0) * 256, (j - j0) * 256))
            except OSError: pass
    s = (T + 2 * M) * Q; return np.asarray(im.transform((s, s), Image.AFFINE, ((c - a) / s, 0, a - i0 * 256, 0, (e - b) / s, b - j0 * 256), Image.BILINEAR))

class Square:
    def __init__(s, d, X0, Z0, builds, lots, edges, again=False):
        s.X0, s.Z0 = X0, Z0; s.S = (T + 2 * M) * Q; im = mosaic(d, X0, Z0); s.im = im; s.edges = edges; s.lots = lots; s.builds = builds; a = im.astype(np.float32); s.seen = nd.uniform_filter(a.max(2), 9) > 8
        g = Image.new('L', (s.S, s.S)); dr = ImageDraw.Draw(g); [dr.line([tuple(v) for v in s.px(e['p'])], fill=1, width=16) for e in edges if e['k'] < 12 and not e['up']]; r = a[(np.asarray(g) > 0) & s.seen]; r = r[np.ptp(r, axis=1) < 40] if len(r) else r
        k = np.array([105 / 125] * 3) if len(r) < 4000 else np.clip(105 / np.median(r[r.mean(1) > np.percentile(r.mean(1), 40)], 0), .6, 1.5); s.a = np.stack([nd.uniform_filter(a[..., c] * k[c], 3) for c in range(3)], -1)      # brought to one brightness by the colour of the roads
        s.Y = s.a.mean(2); s.exg = 2 * s.a[..., 1] - s.a[..., 0] - s.a[..., 2]; s.rb = s.a[..., 0] - s.a[..., 2]; s.hard = s.Y - 1.2 * np.maximum(s.rb, 0) - 2 * np.maximum(s.exg, 0)      # high on concrete and tar, low on anything that grows
        if again: return      # squares that were read before keep how their houses were lined up, their roof shapes, pools and kerbs
        w = a.mean(2); s.busy = nd.uniform_filter(np.abs(w - nd.uniform_filter(w, 3)), 7); w = nd.gaussian_filter(w, 1.2); s.gx, s.gz = nd.sobel(w, 1), nd.sobel(w, 0)
    def px(s, q): return (np.asarray(q, float)[:, :2] - [s.X0 - M, s.Z0 - M]) * Q
    def at(s, f, x, z): i = np.clip(((np.asarray(x) - s.X0 + M) * Q).astype(int), 0, s.S - 1); j = np.clip(((np.asarray(z) - s.Z0 + M) * Q).astype(int), 0, s.S - 1); return f[j, i]
    # a photo is not taken from straight above: each roof lies up to 2.5 m from where the map has it. The best fit of its outline to the edges in the photo
    def fit(s, p):
        q = shapely.get_coordinates(p.exterior.segmentize(.6)); d = np.diff(q, axis=0); m = (q[1:] + q[:-1]) / 2; l = np.hypot(*d.T); ok = l > .05; d, m, l = d[ok], m[ok], l[ok]; nx, nz = d[:, 1] / l, -d[:, 0] / l; best = (-1, 0, 0)
        o = np.arange(-2.5, 2.6, .5); G = lambda dx, dz: (np.abs(s.at(s.gx, m[:, 0] + dx, m[:, 1] + dz) * nx + s.at(s.gz, m[:, 0] + dx, m[:, 1] + dz) * nz).clip(0, 160) * l).sum() / l.sum() - 2.2 * math.hypot(dx, dz)
        for step in (o, None):
            c = best; r = [(dx, dz) for dx in o for dz in o] if step is not None else [(c[1] + a, c[2] + b) for a in (-.25, 0, .25) for b in (-.25, 0, .25)]
            for dx, dz in r: best = max(best, (G(dx, dz), dx, dz))
        return best
    def mask(s, p, pad=0):      # window of the photo round a shape, and the shape in it
        q = s.px(shapely.get_coordinates(p.exterior)); a = np.maximum(np.floor(q.min(0)).astype(int) - pad, 0); b = np.minimum(np.ceil(q.max(0)).astype(int) + 1 + pad, s.S); im = Image.new('L', tuple(np.maximum(b - a, 1))); ImageDraw.Draw(im).polygon([tuple(v) for v in q - a], fill=1); return np.s_[a[1]:b[1], a[0]:b[0]], np.asarray(im)[:max(0, b[1] - a[1]), :max(0, b[0] - a[0])] > 0, a

    def roof(s, p, box):
        """colour, shape (0 hip, 1 gable along the ridge, 2 flat, 3 gable the other way) and solar panels of one roof; box: cx cz yaw w d of its main part, w the longer"""
        w, m, a = s.mask(p); c = s.a[w]; m = nd.binary_erosion(m, iterations=2); o = {}
        if m.sum() < 60: return o
        Y = s.Y[w]; y = Y[m]; lit = m & (Y >= np.percentile(y, 35)) & (Y <= np.percentile(y, 92)); col = np.median(c[lit], 0); o['col'] = col.round().astype(int).tolist(); o['fine'] = float(np.abs(Y - nd.uniform_filter(Y, 7))[m].mean())
        cx, cz, yaw, W, D = box; n = 4 * Q; j, i = np.mgrid[w[0].start:w[0].stop, w[1].start:w[1].stop]; x = i / Q + s.X0 - M - cx; z = j / Q + s.Z0 - M - cz; u = x * math.cos(yaw) + z * math.sin(yaw); v = -x * math.sin(yaw) + z * math.cos(yaw)
        if D > W: u, v, W, D = v, u, D, W
        inb = (np.abs(u) < W / 2 - .5) & (np.abs(v) < D / 2 - .5) & m; end = (W / 2 - np.abs(u)) < (D / 2 - np.abs(v)) - .5; mid = (W / 2 - np.abs(u)) > (D / 2 - np.abs(v)) + .5; far = np.abs(v) > .5; med = lambda k: float(np.median(Y[k & inb])) if (k & inb).sum() > 14 else None
        L = [med(mid & far & (v * k > 0)) for k in (-1, 1)]; E = [[med(end & far & (u * k > 0) & (v * h > 0)) for h in (-1, 1)] for k in (-1, 1)]; X = [med(far & (u * k > .5)) for k in (-1, 1)]
        if None not in L and None not in E[0] and None not in E[1]:
            base = max(np.mean(L), 1e-6); g = np.mean([abs(E[k][h] - L[h]) for k in (0, 1) for h in (0, 1)]) / base; hip = np.mean([abs(E[k][0] - E[k][1]) for k in (0, 1)]) / base; o['why'] = [round(g, 3), round(hip, 3), round(abs(L[0] - L[1]) / base, 3)]; o['form'] = 1 if g < .06 or g < .1 and hip > 2.5 * g else 0; spread = (max(*L, *E[0], *E[1]) - min(*L, *E[0], *E[1])) / base; o['form'] = 2 if spread < .055 and col.mean() > 95 else o['form']
        # solar panels: bluer than the roof they lie on, with a fine grid in them
        rat = (s.a[w][..., 2] + 6) / (s.a[w][..., 0] + 6); mine = float(np.median(rat[lit])); dark = m & (rat > max(mine * 1.1, 1.24)) & (s.busy[w] > 2) & (Y < 150) & (Y < col.mean() + 40); dark = nd.binary_opening(nd.binary_closing(dark, iterations=3), iterations=3); l, k = nd.label(dark); pan = []
        for b in range(1, k + 1):
            r = l == b; A = r.sum() / Q / Q
            if not 6 < A < 120: continue
            U, V = u[r], v[r]; lo, hi = np.percentile(U, [2, 98]), np.percentile(V, [2, 98]); full = A / max((lo[1] - lo[0]) * (hi[1] - hi[0]), .1)
            if full > .72 and min(lo[1] - lo[0], hi[1] - hi[0]) > 1.4 and s.busy[w][r].mean() > 3 and s.a[w][r, 2].mean() > 84 and mine < 1.3: pan.append([float(x[r].mean() + cx), float(z[r].mean() + cz), round(float(lo[1] - lo[0]), 1), round(float(hi[1] - hi[0]), 1), D > W])
        if pan: o['sun'] = max(pan, key=lambda q: q[2] * q[3]); o['suns'] = len(pan)
        return o

    def pools(s):
        a = s.a; k = (a[..., 2] > a[..., 0] + 28) & (a[..., 1] > a[..., 0] + 18) & (s.Y > 70); k = nd.binary_opening(nd.binary_closing(k, iterations=2), iterations=3); l, n = nd.label(k); o = []
        for b, w in enumerate(nd.find_objects(l), 1):
            r = l[w] == b; A = r.sum() / Q / Q
            if not 8 < A < 130: continue
            j, i = np.nonzero(r); q = shapely.minimum_rotated_rectangle(shapely.MultiPoint(np.column_stack([i, j]) / Q)); c = shapely.get_coordinates(q)
            if len(c) < 5: continue
            e, f = c[1] - c[0], c[2] - c[1]; E, F = np.hypot(*e), np.hypot(*f)
            if min(E, F) < 1.8 or A / (E * F) < .55 or max(E, F) > 5 * min(E, F): continue
            m = c[:4].mean(0) + [w[1].start / Q + s.X0 - M, w[0].start / Q + s.Z0 - M]; o.append([*m, math.atan2(e[1], e[0]) % math.pi, E, F, A / (E * F), *np.median(a[w][r], 0)])
        return o

    def kerbs(s):
        """across every street, 1 m apart along it and 25 cm across: how often tar and how often pale paving is seen at each distance from the middle"""
        o = {}; t = np.arange(-72, 73) / 4
        for e in s.edges:
            if e['up'] or e['k'] in (0, 1): continue
            q = shapely.LineString(e['p'][:, :2]); L = q.length; g = min(12, L * .25); u = np.arange(g, L - g, 1.)
            if len(u) < 6: continue
            p = shapely.get_coordinates(shapely.line_interpolate_point(q, u)); f = shapely.get_coordinates(shapely.line_interpolate_point(q, np.minimum(u + .5, L))) - shapely.get_coordinates(shapely.line_interpolate_point(q, np.maximum(u - .5, 0))); ok = (p[:, 0] >= s.X0) & (p[:, 0] < s.X0 + T) & (p[:, 1] >= s.Z0) & (p[:, 1] < s.Z0 + T); p, f = p[ok], f[ok]
            if len(p) < 6: continue
            f /= np.hypot(*f.T)[:, None] + 1e-9; x, z = p[:, :1] - f[:, 1:] * t, p[:, 1:] + f[:, :1] * t; Y, h, x_, rb = (s.at(k, x, z) for k in (s.Y, s.hard, s.exg, s.rb)); lit = Y > 48; tar = lit & (Y < 124) & (np.abs(rb) < 13) & (np.abs(x_) < 8); pale = (h > 100) & (Y > 112); green = lit & ((x_ > 9) | (rb > 24)); o[e['id']] = (len(p), *(k.sum(0).astype(np.int32) for k in (tar, pale, green, lit)))
        return o

    def back(s, p, n):
        """a roof of two kinds, such as old tiles in front and a metal extension behind: where the second begins (share of the depth from the street) and both colours"""
        w, m, _ = s.mask(p); m = nd.binary_erosion(m, iterations=2)
        if m.sum() < 500: return {}
        j, i = np.nonzero(m); c = s.a[w][m]; t = -(i * n[0] + j * n[1]) / Q; t -= t.min(); Y = c.mean(1); ok = (Y > np.percentile(Y, 12)) & (Y < np.percentile(Y, 97)); b = (t[ok] * 2).astype(int); N = b.max() + 1; c = c[ok]
        if N < 14: return {}
        f = np.array([np.median(c[b == k], 0) if (b == k).sum() > 11 else [np.nan] * 3 for k in range(N)]); g = np.isfinite(f[:, 0]); y = f.mean(1); q = np.column_stack([(f[:, 0] - f[:, 2]) / y * 2.2, np.log(y) * .8]); best = (0, 0)
        for k in range(6, N - 5):
            A, B = q[:k][g[:k]], q[k:][g[k:]]
            if len(A) < 5 or len(B) < 4: continue
            u, v = np.median(A, 0), np.median(B, 0); d = math.hypot(*(u - v)); in_ = (np.abs(A - u).sum(1).mean() * len(A) + np.abs(B - v).sum(1).mean() * len(B)) / (len(A) + len(B)); best = max(best, (d - 1.6 * in_ - (.4 if abs(u - v)[0] < .22 and .4 < k / N < .6 else 0), k))      # one half lit and one in shade is still one roof
        if best[0] < .2: return {}
        k = best[1]; return {'back': round(k / N, 2), 'two': [np.median(c[(b < k - 1) if h == 0 else (b > k)], 0).round().astype(int).tolist() for h in (0, 1)]}

    def run(s, old=None):
        had = {h['i']: h for h in old['houses']} if old else {}; out = {'v': 2, 'houses': [], 'pools': old['pools'] if old else s.pools(), 'kerbs': old['kerbs'] if old else s.kerbs()}; tree = shapely.STRtree([l['g'] for l in s.lots]); el = [e for e in s.edges if e['k'] < 13 and not e['up']]; gl = [shapely.LineString(e['p'][:, :2]) for e in el]; et = shapely.STRtree(gl); out['shift'] = []; s.found = []
        for b in s.builds:
            p = b['g']; c = p.centroid
            if not (s.X0 <= c.x < s.X0 + T and s.Z0 <= c.y < s.Z0 + T) or not s.at(s.seen, c.x, c.y): continue
            if old and b['i'] not in had: continue
            g, dx, dz = (had[b['i']]['fit'], *had[b['i']]['shift']) if old else s.fit(p); h = {'i': b['i'], 'shift': (dx, dz), 'fit': round(g)}; r = shapely.transform(p, lambda q: q + [dx, dz]); cx, cz, yaw, W, D = b['box']; h.update({k: had[b['i']][k] for k in ('col', 'fine', 'why', 'form', 'sun', 'suns') if k in had[b['i']]} if old else s.roof(r, (cx + dx, cz + dz, yaw, W, D)))
            k = tree.query(c, predicate='intersects')
            if len(k): h['lot'] = int(min(k, key=lambda i: s.lots[i]['g'].area)); h.update(s.front(s.lots[h['lot']], b, el, gl, et, r) or {})
            if 'n' in h: h.update(s.back(r, h['n']))
            out['houses'].append(h); s.found.append((h, r))
        return out

    def front(s, lot, b, el, gl, et, roof):
        """which side of the block faces its street, how far the kerb is and where the drive crosses the verge"""
        if 'front' not in lot:
            q = shapely.get_coordinates(lot['g'].exterior); lot['front'] = None; name = lot['a'].upper(); cand = []
            if shapely.is_ccw(lot['g'].exterior): q = q[::-1]
            for a, e in zip(q, q[1:]):
                l = math.hypot(*(e - a))
                if l < 1: continue
                n = np.array([-(e - a)[1], (e - a)[0]]) / l; m = (a + e) / 2
                if lot['g'].contains(shapely.Point(m + n * .3)): n = -n
                i = et.query_nearest(shapely.Point(m + n * 6), max_distance=22, all_matches=False)
                if not len(i): continue
                E = el[i[0]]; f = gl[i[0]]; k = f.project(shapely.Point(m)); o = shapely.get_coordinates(f.interpolate(k))[0]; v = o - m; d = math.hypot(*v)
                if d < 1 or (v @ n) / d < .7: continue
                g = shapely.get_coordinates(f.interpolate(min(k + 1, f.length)))[0] - shapely.get_coordinates(f.interpolate(max(k - 1, 0)))[0]; side = g[1] * v[0] - g[0] * v[1] > 0; w = E['wr'] if side else E['wl']; cand.append((bool(E['name']) and E['name'].upper() in name, -d + l * .3, a, e, n, d - w, i[0], l))
            if cand:
                top = max(cand, key=lambda c: c[:2]); all_ = [c for c in cand if c[6] == top[6] and c[4] @ top[4] > .9]; lot['front'] = [(c[2], c[3], c[4], c[5]) for c in all_]; lot['sure'] = top[0]; lot['road'] = el[top[6]]['id']
        if not lot['front']: return None
        F = max(lot['front'], key=lambda f: math.hypot(*(f[1] - f[0]))); n = F[2]; u = np.array([-n[1], n[0]]); o = (F[0] + F[1]) / 2; pts = np.vstack([np.vstack(f[:2]) for f in lot['front']]); t = (pts - o) @ u; k = max(.5, float(np.median([f[3] for f in lot['front']]))); r = {'n': n.tolist(), 'kerb': round(k, 1), 'sure': lot['sure'], 'road': lot['road'], 'wide': round(float(np.ptp(t)), 1), 'mid': (o + u * (t.min() + t.max()) / 2).tolist()}
        a = np.arange(t.min() + .1, t.max(), .25); d = np.arange(.4, max(k - .4, 1), .25)
        if len(a) < 8 or k > 14: return r
        x, z = (o[c] + u[c] * a[:, None] + n[c] * d for c in (0, 1)); hd = s.at(s.hard, x, z); Yv = s.at(s.Y, x, z); hard = (hd > 72).astype(np.float32); row = np.median(hard, 0) < .5
        if row.sum() < 3 or row.mean() < .3: r['open'] = 1; row[:] = True      # paved from wall to kerb
        c = nd.uniform_filter1d(hard[:, row].mean(1), 3, mode='nearest'); shade = (Yv[:, row] < 46).mean(); r['dark'] = round(float(shade), 2); on = np.concatenate([[0], c > .62, [0]]).astype(int); e = np.diff(on); runs = [(i, j) for i, j in zip(np.nonzero(e > 0)[0], np.nonzero(e < 0)[0]) if (j - i) * .25 >= 1.9]
        runs = [(float(c[i:j].mean()) * min((j - i) * .25, 5), a[i], a[j - 1]) for i, j in runs if (j - i) * .25 < 9.5]
        if runs: q = max(runs); r['drive'] = (round((q[1] + q[2]) / 2, 2), round(q[2] - q[1] + .25, 2)); r['o'] = o.tolist()
        # none on the verge: a paved strip through the front garden, of concrete or of red brick
        if not runs:
            q = shapely.get_coordinates(roof.exterior) - o; bt, bd = q @ u, -(q @ n); v = np.arange(.4, 5.2, .25); lim = np.where((a > bt.min() - .4) & (a < bt.max() + .4), bd.min() - .7, 5.2); x, z = (o[c] + u[c] * a[:, None] - n[c] * v for c in (0, 1)); Yv, rb, ex = (s.at(f, x, z) for f in (s.Y, s.rb, s.exg)); use = v < lim[:, None]
            pav = ((s.at(s.hard, x, z) > 76) | (Yv > 78) & (rb > 26) & (ex < 1)) & use; c = nd.uniform_filter1d(np.where(use.sum(1) > 5, pav.sum(1) / np.maximum(use.sum(1), 1), 0), 3, mode='nearest'); on = np.concatenate([[0], c > .74, [0]]).astype(int); e = np.diff(on); runs = [(float(c[i:j].mean()), a[i], a[j - 1]) for i, j in zip(np.nonzero(e > 0)[0], np.nonzero(e < 0)[0]) if (1.3 if i < 2 or j > len(a) - 3 else 2.1) <= (j - i) * .25 < 6.5]      # at the boundary it may be shared
            if runs: q = max(runs); r['drive'] = (round((q[1] + q[2]) / 2, 2), round(min(max(q[2] - q[1] + .25, 2.4), 5), 2)); r['o'] = o.tolist(); r['inside'] = 1; r.pop('open', 0)
        # how the front garden looks: paved, grass or neither
        v = np.arange(-.8, -5, -.4); x, z = (o[c] + u[c] * a[::2, None] + n[c] * v for c in (0, 1)); r['yard'] = (round(float((s.at(s.hard, x, z) > 80).mean()), 2), round(float((s.at(s.exg, x, z) > 8).mean()), 2)); return r

def ready(D):      # the photo tiles of the lists that are complete
    o = set()
    for f in os.listdir(f'{D}/q'):
        if f.endswith('.ok') and f not in DONE: DONE.add(f); HAVE.update(l.split('/')[-1].split('.')[0] for l in open(f'{D}/q/{f[:-3]}') if l.startswith('output'))
DONE, HAVE = set(), set()

def job(k):
    X0, Z0 = k[0] * T, k[1] * T; m = shapely.box(X0 - M, Z0 - M, X0 + T + M, Z0 + T + M); builds, lots, edges = [], [], []
    for i in BT.query(m):
        for p in shapely.get_parts(BG[i])[:1]:
            if p.geom_type == 'Polygon' and 17 < p.area < 700:
                r = rects(p)
                if r: builds.append({'i': int(i), 'g': p, 'box': r[0]})
    for i in LT.query(m): lots.append({'a': LOTS[i][0], 'g': LG[i], 'i': int(i)})
    for i in ET.query(m): e = E[i]; edges.append({'id': int(i), 'k': e[0], 'name': NAMES[e[4]], 'up': e[5], 'wl': e[6], 'wr': e[7], 'p': e[10]})
    f = f'{D}/facts/{k[0]}_{k[1]}.pkl'; old = pickle.load(open(f, 'rb')) if os.path.exists(f) else None; s = Square(f'{D}/t', X0, Z0, builds, lots, edges, bool(old)); r = s.run(old)
    for h in r['houses']:
        if 'lot' in h: h['a'] = s.lots[h['lot']]['a']; h['lot'] = s.lots[h['lot']]['i']
    pickle.dump(r, open(f'{D}/facts/{k[0]}_{k[1]}.tmp', 'wb')); os.replace(f'{D}/facts/{k[0]}_{k[1]}.tmp', f'{D}/facts/{k[0]}_{k[1]}.pkl'); return len(r['houses'])

KIND = {'STREET', 'ROAD', 'AVENUE', 'PLACE', 'CRESCENT', 'CLOSE', 'DRIVE', 'LANE', 'PARADE', 'COURT', 'WAY', 'CIRCUIT', 'HIGHWAY', 'GROVE', 'TERRACE', 'BOULEVARD', 'BOULEVARDE', 'ESPLANADE', 'GLADE', 'LOOP', 'MEWS', 'RISE', 'SQUARE', 'WALK', 'PATH', 'RIDGE', 'VIEW', 'GARDENS', 'CHASE', 'CIRCLE', 'CORNER', 'CROSS', 'GREEN', 'HILL', 'RETREAT', 'TRACK', 'VALE', 'QUAY', 'STRAND', 'PASS', 'LINK', 'ENTRANCE'}
def address(a, road):
    """street number and street of '12-14 SMITH STREET BURWOOD'; road: its name on the map, where that is known to be the one"""
    w = a.replace('/', ' ').split(); n = [i for i, v in enumerate(w) if v[0].isdigit()]
    if not n: return 0, None
    i = n[-1]; num = int(''.join(c for c in w[i].split('-')[0] if c.isdigit()) or 0); r = w[i + 1:]; e = [j for j, v in enumerate(r) if v in KIND]; return (num if num < 10000 else 0), road or (' '.join(v.capitalize() for v in r[:e[-1] + 1]) if e else None)

def edge(k):      # one street from all the squares it runs through
    i, c = k; e = E[i]; F_, B = e[1], e[2]; lane = 2.55; a, b = (F_ * lane, B * lane) if B else (F_ * lane / 2 + .4,) * 2; l, r, pl, pr = fit(c[0], *c[1:], max(2.3, min(a, b)), max(e[6], e[7]) + 4.5); return i, (l and round(max(l, a), 2), r and round(max(r, b), 2), pl, pr)

def merge():
    """all squares -> facts.pkl: houses by their row in the building table, pools, and for each street its real half widths and footpaths"""
    global E; E, NAMES = pickle.load(open(f'{WORK}/roads.pkl', 'rb')); H, P, K = {}, [], {}
    for f in sorted(os.listdir(f'{D}/facts')):
        if not f.endswith('.pkl'): continue
        r = pickle.load(open(f'{D}/facts/{f}', 'rb')); P += r['pools']
        for h in r['houses']:
            if 'a' in h: h['num'], h['street'] = address(h.pop('a'), NAMES[E[h['road']][4]] if h.get('sure') else None)
            H[h.pop('i')] = h
        for i, c in r['kerbs'].items(): K[i] = tuple(a + b for a, b in zip(K[i], c)) if i in K else c
    with Pool(3) as p: S = dict(p.imap_unordered(edge, K.items(), chunksize=200))
    # neighbours in one street agree on its width, unless it really changes
    key = lambda q: (round(q[0] * 10), round(q[1] * 10)); at = {}
    for i in S: [at.setdefault((key(E[i][10][k]), E[i][4]), []).append((i, k)) for k in (0, -1)]
    out = {}
    for i, v in S.items():
        w = list(v)
        for k in (0, -1):
            for j, q in at[key(E[i][10][k]), E[i][4]]:
                if j == i or E[j][2] and not E[i][2] or E[i][2] and not E[j][2]: continue
                o = S[j][:2] if q != k else S[j][1::-1]
                for s in (0, 1):
                    if o[s] and v[s] and abs(o[s] - v[s]) < 1.3: w[s] += (o[s] - v[s]) * .25
                    elif o[s] and w[s] is None: w[s] = o[s]
        out[i] = (*(a and round(a, 2) for a in w[:2]), *v[2:])
    pickle.dump((H, P, out), open(f'{D}/facts.pkl', 'wb')); n = len(out) * 2; print(len(H), 'houses', sum('drive' in h for h in H.values()), 'drives', sum('sun' in h for h in H.values()), 'with panels', len(P), 'pools', len(out), 'streets, kerbs seen', round(sum(v is not None for q in out.values() for v in q[:2]) / n, 2), 'footpath seen', round(sum(bool(v and v[1]) for q in out.values() for v in q[2:]) / n, 2), 'none', round(sum(v == (0, 0) for q in out.values() for v in q[2:]) / n, 2), flush=True)

if __name__ == '__main__':
    SRC, WORK = sys.argv[1:3]; D = f'{SRC}/hi'; os.makedirs(f'{D}/facts', exist_ok=True); t0 = time.time()
    if 'merge' in sys.argv: sys.exit(merge())
    import pyarrow.parquet as pq
    src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sydney_tiles.py')).read(); exec('def rects' + src.split('def rects')[1].split('\ndef block')[0])      # shortcut: taken from its text, as that file reads its arguments when it is loaded
    BG = shapely.from_wkb(pq.read_table(f'{SRC}/ov/building.parquet', columns=['geometry'])['geometry'].to_numpy(zero_copy_only=False)); BG = shapely.transform(BG, lambda c: np.column_stack([(c[:, 0] - LON0) * KX, (LAT0 - c[:, 1]) * KY])); BT = shapely.STRtree(BG); E, NAMES = pickle.load(open(f'{WORK}/roads.pkl', 'rb')); ET = shapely.STRtree([shapely.LineString(e[10][:, :2]) for e in E])
    LOTS = [(a, r) for a, r in pickle.load(open(f'{D}/lots.pkl', 'rb')) if len(r) > 3]; LG = np.array([shapely.Polygon(r) for _, r in LOTS], object); ok = shapely.is_valid(LG); LG[~ok] = [g if g.geom_type == 'Polygon' else max(shapely.get_parts(g), key=lambda q: q.area) for g in shapely.buffer(LG[~ok], 0)]; LT = shapely.STRtree(LG); print('read', len(BG), 'buildings', len(LOTS), 'properties', round(time.time() - t0), 's', flush=True)
    want = [tuple(map(int, k.split(','))) for k, n in json.load(open(f'{D}/houses.json')).items() if n]; want.sort(key=lambda k: math.hypot(k[0] + .5, k[1] + .5)); fresh = lambda f: os.path.exists(f) and pickle.load(open(f, 'rb')).get('v') == 2; todo = [k for k in want if not fresh(f'{D}/facts/{k[0]}_{k[1]}.pkl')]; ALL = {l.split('/')[-1].split('.')[0] for f in os.listdir(f'{D}/q') if f.endswith('.txt') for l in open(f'{D}/q/{f}') if l.startswith('output')}
    def need(k): a, b, c, e = (int(v // 256) for v in (fx(k[0] * T), fz(k[1] * T), fx(k[0] * T + T), fz(k[1] * T + T))); return [f'{i}_{j}' for i in range(a, c + 1) for j in range(b, e + 1) if f'{i}_{j}' in ALL]
    need = {k: need(k) for k in todo}; todo = [k for k in todo if need[k]]; print(len(todo), 'squares', flush=True); n = 0
    with Pool(int(os.environ.get('JOBS', 3))) as p:
        while todo:
            ready(D); go = [k for k in todo if all(t in HAVE for t in need[k])]
            for h in p.imap_unordered(job, go): n += h
            if go: print(len(todo) - len(go), 'to go', n, 'houses', round(time.time() - t0), 's', flush=True)
            todo = [k for k in todo if k not in set(go)]
            if todo and not go: time.sleep(20)
    merge()
