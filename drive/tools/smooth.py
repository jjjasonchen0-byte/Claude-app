"""Streets as they are driven: the map draws a bend as a few straight pieces, this turns them into curves that go on from one street into the next. Used by sydney_roads.py and city.py."""
import math
import numpy as np
from collections import defaultdict
from scipy import ndimage as nd

def bend(q, step=2., soft=(30, 65)):
    """a smooth line through the points q; corners sharper than soft (degrees) stay corners. Returns points no more than step apart and where each of q is among them"""
    n = len(q); u = np.diff(q, axis=0); l = np.maximum(np.hypot(*u.T), 1e-6); u = u / l[:, None]; P, at = [q[:1]], [0]; ta, tb = u.copy(), u.copy()      # the way it leaves a point, and arrives at the next
    if n > 2:
        a = np.minimum(l[:-1], 15.); b = np.minimum(l[1:], 15.); a, b = np.minimum(a, b * 1.5 + 4), np.minimum(b, a * 1.5 + 4); t = u[:-1] * b[:, None] + u[1:] * a[:, None]; t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        f = np.clip((soft[1] - np.degrees(np.arccos(np.clip((u[:-1] * u[1:]).sum(1), -1, 1)))) / (soft[1] - soft[0]), 0, 1)[:, None]; tb[:-1] += (t - u[:-1]) * f; ta[1:] += (t - u[1:]) * f; ra, rb = np.r_[0, b], np.r_[a, 0]
    else: ra = rb = np.zeros(1)
    for i in range(n - 1):                # each leg: a curve out of the bend behind it, straight, a curve into the next one
        cut = [(q[i], ta[i], None)]
        if ra[i] and ra[i] + rb[i] < l[i] - 1: cut.append((q[i] + u[i] * ra[i], u[i], None))
        if rb[i] and ra[i] + rb[i] < l[i] - 1: cut.append((q[i] + u[i] * (l[i] - rb[i]), u[i], None))
        cut.append((q[i + 1], tb[i], None))
        for (p0, d0, _), (p1, d1, _) in zip(cut, cut[1:]):
            c = math.dist(p0, p1); k = max(1, math.ceil(c / step)); s = (np.arange(1, k + 1) / k)[:, None]; P.append(p0 * (1 + 2 * s) * (1 - s) ** 2 + d0 * c * s * (1 - s) ** 2 + p1 * s * s * (3 - 2 * s) - d1 * c * s * s * (1 - s))
        at.append(sum(map(len, P)) - 1)
    return np.vstack(P), at

run = lambda p: np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]
def soften(v, k):
    """gaussian along a line whose ends stay where they are"""
    if len(v) < 3 or k <= 0: return v
    m = min(len(v) - 1, int(3 * k) + 1); w = np.concatenate([2 * v[0] - v[m:0:-1], v, 2 * v[-1] - v[-2:-m - 2:-1]]); return nd.gaussian_filter1d(w, k, axis=0)[m:len(w) - m]
def pull(v, s, d0, d1, far=25.):
    """v moved by d0 at its start and d1 at its end, dying out along the line without a kink"""
    L = max(s[-1], 1e-6); r = min(L, far); w0, w1 = np.cos(np.minimum(s / r, 1) * math.pi / 2) ** 2, np.cos(np.minimum((L - s) / r, 1) * math.pi / 2) ** 2
    return v + (w0[:, None] * d0 + w1[:, None] * d1 if v.ndim > 1 else w0 * d0 + w1 * d1)

def through(lines, like, key):
    """which street goes on as which: {(i, end): (j, end)}, and the same for those that only branch off. like(i, j): how much less alike two streets are, in degrees"""
    inc = defaultdict(list)
    for i, q in enumerate(lines): inc[key(q[0])].append((i, 0)); inc[key(q[-1])].append((i, 1))
    def out(i, e):
        q = lines[i] if not e else lines[i][::-1]; d = q[1:] - q[0]; k = int(np.argmax(np.hypot(*d.T) > 6)) if (np.hypot(*d.T) > 6).any() else -1; return d[k] / max(np.hypot(*d[k]), 1e-6)
    pair, near = {}, {}
    for n, e in inc.items():
        if len(e) < 2: continue
        d = [out(*x) for x in e]; c = sorted((math.degrees(math.acos(max(-1, min(1, float(-d[a] @ d[b]))))) + like(e[a][0], e[b][0]), a, b) for a in range(len(e)) for b in range(a) if e[a][0] != e[b][0])
        for v, a, b in c:
            if (v < 42 or len(e) == 2) and e[a] not in pair and e[b] not in pair: pair[e[a]] = e[b]; pair[e[b]] = e[a]
        for v, a, b in c:                 # one that branches off starts out along the street it leaves
            for a, b in ((a, b), (b, a)):
                if v < 30 and e[a] not in pair and e[a] not in near: near[e[a]] = e[b]
    return inc, pair, near

def beyond(i, end, pair, near, value, room=60.):
    """what follows street i past its end: value(j) of the next streets, turned to run on, up to room metres; without the point both share"""
    o, far, seen = [], 0, {i}
    while far < room and ((i, end) in pair or not o and (i, end) in near):
        j, e = pair.get((i, end)) or near[i, end]
        if j in seen: break
        seen.add(j); v, s = value(j, e)
        if v is None: break
        o.append((v if not e else v[::-1])[1:]); far += s; i, end = j, 1 - e
    return o

def thin(s, C, tol):
    """indices of the few points that hold the columns C of a line within tol"""
    keep, st = [0, len(s) - 1], [(0, len(s) - 1)]; C = C / tol
    while st:
        a, e = st.pop()
        if e - a < 2: continue
        t = ((s[a + 1:e] - s[a]) / max(s[e] - s[a], 1e-9))[:, None]; d = abs(C[a + 1:e] - C[a] - (C[e] - C[a]) * t); d = np.maximum(np.hypot(d[:, 0], d[:, 1]), d[:, 2:].max(1)) if C.shape[1] > 2 else np.hypot(d[:, 0], d[:, 1]); m = int(d.argmax())
        if d[m] > 1: keep.append(a + 1 + m); st += [(a, a + 1 + m), (a + 1 + m, e)]
    return sorted(keep)
