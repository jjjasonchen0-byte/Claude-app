"""How high every railway lies: all lines as one net, so gentle that a train could climb it.
  A line follows the land where the land is gentle (railways were cut and banked to be so, and the survey shows it roughly), lies at the street where it crosses one on the level, under the
  bridges over it and over the streets below it. Between these it bends slowly, in cuttings and on banks, never steeper than STEEP; beside tracks lie at one height. The smallest sum of squares,
  solved a few times over with more weight on whatever is still too steep or too close."""
import numpy as np, shapely
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
STEEP, HARD, STREET, RAMP, STEP = .022, .035, .045, .11, 12.      # trains 1 in 45, and 1 in 30, the steepest there is around Sydney, where bridges leave no other way; light rail, which also runs in streets, 1 in 22, or 1 in 9 where it has to get from a street up to a bridge; metres from point to point
def real(g, far=300):
    """which lines belong to a net of more than far metres: short ones on their own are the private lifts that go down the cliffs to the harbour, and crane tracks"""
    a, b = shapely.STRtree(g).query(g, predicate='dwithin', distance=1.2); c = connected_components(coo_matrix((np.ones(len(a)), (a, b)), (len(g),) * 2))[1]; return np.bincount(c, shapely.length(g))[c] > far
def heights(rails, light, land, dig, lift, cross, rounds=60):
    """rails: [(line, on a bridge)]   light: which are light rail   land(x, z) -> height   dig, lift, cross: [x, z, height of the street] of bridges over the line, streets below it, and level crossings -> for each line (distances along, heights)"""
    S = [np.linspace(0, g.length, max(2, int(np.ceil(g.length / STEP)) + 1)) for g, _ in rails]; XY = [shapely.get_coordinates(shapely.line_interpolate_point(g, s)) for (g, _), s in zip(rails, S)]; P = np.concatenate(XY); o = np.r_[0, np.cumsum([len(s) for s in S])]; n = len(P)
    line = np.repeat(np.arange(len(S)), np.diff(o)); onb = np.array([bool(b) for _, b in rails])[line]; lr = np.asarray(light, bool)[line]; s = np.concatenate(S); way = np.gradient(P[:, 0]), np.gradient(P[:, 1])
    for a, b in zip(o, o[1:]): way[0][a:b], way[1][a:b] = np.gradient(P[a:b, 0]), np.gradient(P[a:b, 1])
    U = np.column_stack(way); U /= np.maximum(np.hypot(*U.T), 1e-6)[:, None]; t = cKDTree(P)
    # one point where lines meet, end to end or at a switch
    top = np.arange(n); ends = np.r_[o[:-1], o[1:] - 1]
    def root(i):
        while top[i] != i: i = top[i]
        return i
    for i in ends:
        for j in t.query_ball_point(P[i], 1.2): top[root(i)] = root(j)
    node = np.unique([root(i) for i in range(n)], return_inverse=True)[1]; m = node.max() + 1; g = land(P[:, 0], P[:, 1]).astype(float)
    a = np.delete(np.arange(n - 1), o[1:-1] - 1); b = a + 1; l = np.maximum(s[b] - s[a], .5); steep = np.where(lr[a], STREET, STEEP); R, C, V, Q = [], [], [], []; rows = 0
    def add(cols, vals, rhs, w):      # rows of the sum: w * (Σ vals * y[cols] - rhs)²
        nonlocal rows; k = len(rhs); cols, vals = np.reshape(cols, (len(vals), k)) if len(vals) else cols, [np.broadcast_to(v, k) for v in vals]; q = np.sqrt(np.broadcast_to(w, k))
        for c, v in zip(cols, vals): R.append(np.arange(rows, rows + k)); C.append(node[c]); V.append(v * q)
        Q.append(rhs * q); rows += k
    # a bend in height: between the two pieces at every point, also from one line into the next where they go on straight
    i = np.setdiff1d(np.arange(n), ends); d0, d1 = np.maximum(s[i] - s[i - 1], .5), np.maximum(s[i + 1] - s[i], .5); bend = [(i - 1, i, i + 1, d0, d1)]; last, nxt = {}, []
    for k, (p, q) in enumerate(zip(o, o[1:])): last.setdefault(node[p], []).append((p, p + 1)); last.setdefault(node[q - 1], []).append((q - 1, q - 2))
    for v in last.values():
        for x in range(len(v)):
            for y in range(x):
                (e, f), (h, k) = v[x], v[y]; u, w = P[f] - P[e], P[k] - P[h]
                if u @ w < -.94 * np.hypot(*u) * np.hypot(*w): nxt.append((f, e, k, np.hypot(*u), np.hypot(*w)))
    if nxt: z = np.array(nxt, float); bend.append((z[:, 0].astype(int), z[:, 1].astype(int), z[:, 2].astype(int), np.maximum(z[:, 3], .5), np.maximum(z[:, 4], .5)))
    for p, q, r, d0, d1 in bend: add([p, q, r], [1 / d0, -1 / d0 - 1 / d1, 1 / d1], np.zeros(len(p)), np.where(lr[q], 5e4, 6e5) * STEP / (d0 + d1))      # trams bend as streets do
    # tracks side by side
    pr = t.query_pairs(7.5, output_type='ndarray'); pr = pr[(line[pr[:, 0]] != line[pr[:, 1]]) & (abs((U[pr[:, 0]] * U[pr[:, 1]]).sum(1)) > .97) & (node[pr[:, 0]] != node[pr[:, 1]]) & (onb[pr[:, 0]] == onb[pr[:, 1]])]; d = P[pr[:, 1]] - P[pr[:, 0]]; pr = pr[abs((d * U[pr[:, 0]]).sum(1)) < STEP * .55]; add([pr[:, 0], pr[:, 1]], [1, -1], np.zeros(len(pr)), 40)
    def near(at, far):      # the points of the net at a place: street height, and how far along
        if not len(at): return np.zeros(0, int), np.zeros(0)
        k = [(i, h) for (x, z, h) in at for i in t.query_ball_point((x, z), far)]; return np.array([v[0] for v in k], int), np.array([v[1] for v in k])
    ci, ch = near(cross, 8.); add([ci], [1], ch - .05, 30); di, dh = near(dig, 13.); li, lh = near(lift, 13.); fixed = rows, [list(v) for v in (R, C, V, Q)]; y = None; wl = np.where(onb, 0, .6); ws = np.zeros(len(a)); wd, wh, rd, ru = np.zeros(len(di)), np.zeros(len(li)), 5.3, 5.3
    for k in range(rounds):
        if k == 8:      # left to itself it lies well above that bridge: the street crosses a creek there, on its way under the railway
            z = h[di] > dh + 7; li, lh, di, dh = np.r_[li, di[z]], np.r_[lh, dh[z]], di[~z], dh[~z]; wd, wh = np.zeros(len(di)), np.zeros(len(li))
        if k == rounds // 2:      # still too steep between two bridges: it may climb harder around there, and there is only just room
            j = a[up > steep * 1.05]; hot = np.zeros(n, bool); hot[[v for q in t.query_ball_point(P[j], 420) for v in q] if len(j) else []] = True; steep = np.where(hot[a] & ~lr[a], HARD, steep); j = ci[abs(h[ci] - ch) > .3]; ramp = np.zeros(n, bool); ramp[[v for q in t.query_ball_point(P[j], 90) for v in q] if len(j) else []] = True; ramp &= lr; steep = np.where(ramp[a], RAMP, steep); rd, ru = np.where(hot[di], 3.9, 5.3), np.where(ramp[li], 4.4, np.where(hot[li], 4.8, 5.3))
        rows = fixed[0]; R, C, V, Q = (list(v) for v in fixed[1])
        add([np.arange(n)], [1], g, np.maximum(wl, 1e-5)); add([a, b], [-1 / l, 1 / l], steep * (.94 if k else 0) * (np.sign(y[node[b]] - y[node[a]]) if k else 1), ws * l / STEP); add([di], [1], dh - rd, wd); add([li], [1], lh + ru, wh)
        r, c, v, q = (np.concatenate(z) for z in (R, C, V, Q)); A = coo_matrix((v, (r, c)), (rows, m)).tocsr(); y = spsolve((A.T @ A).tocsc(), A.T @ q); h = y[node]
        wl = np.where(onb, 0, .6) / (1 + ((h - g) / 1.5) ** 2); up = abs(h[b] - h[a]) / l; ws = np.where(up > steep * .94, np.minimum(np.maximum(ws * 1.6, 3e3), 1e6), ws * .55); ws[ws < 1] = 0
        if k < 8: continue
        wd = np.where(h[di] > dh - rd, np.maximum(wd * 1.45, 2), wd * .7); wh = np.where(h[li] < lh + ru, np.maximum(wh * 1.45, 2), wh * .7)
    return [(s_, h[p:q]) for s_, p, q in zip(S, o, o[1:])], dict(steepest=float((up * 100).max()), over=float((l * (up > steep * 1.1)).sum() / l.sum()), dig=(h[di] - dh), lift=(h[li] - lh), cross=h[ci] - ch, land=h[~onb] - g[~onb], pairs=abs(y[node[pr[:, 0]]] - y[node[pr[:, 1]]]))
def at(line, sh, c):
    """height of a line at points near it"""
    return np.interp(shapely.line_locate_point(line, shapely.points(np.asarray(c)[:, :2])), *sh)
