# Turns the generic hand of the WebXR input profiles (MIT licence, npm package @webxr-input-profiles/assets, right.glb) into a gloved hand closed round a steering wheel rim: drive/assets/hand.bin
#   python3 tools/hand.py right.glb assets/hand.bin        needs numpy
# The fingers close joint by joint until each bone touches the rim, the thumb lies along it, and the surface is then rounded once (Loop subdivision).
# File: u32 points, u32 corners; per point i16 x3 place (1/20000 m; along the rim, towards the driver, away from the wheel's middle), i16 x3 the same point of the open hand, i8 x3 way out, u8 light; then u16 corners.
import json, struct, sys
import numpy as np
R, SKIN = .0165, .0015                       # half the thickness of the rim, and of the glove
b = open(sys.argv[1], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n]); B = b[28 + n:]
def acc(i):
    a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; c = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
    return np.frombuffer(B, {5121: 'u1', 5123: '<u2', 5126: '<f4'}[a['componentType']], a['count'] * c, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, c)
p = J['meshes'][0]['primitives'][0]; A = p['attributes']; P = acc(A['POSITION']).astype(float); joints = acc(A['JOINTS_0']); weights = acc(A['WEIGHTS_0']).astype(float); weights /= weights.sum(1, keepdims=True); tri = acc(p['indices']).reshape(-1, 3).astype(int)
_, first, same = np.unique(np.round(P, 5), axis=0, return_index=True, return_inverse=True); P, joints, weights, tri = P[first], joints[first], weights[first], same.reshape(-1)[tri]; tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
sk = J['skins'][0]; name = [J['nodes'][j]['name'] for j in sk['joints']]; rest = np.linalg.inv(acc(sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)); at = {k: i for i, k in enumerate(name)}
turn = lambda ax, a: np.eye(3) + np.sin(a) * (K := np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])) + (1 - np.cos(a)) * K @ K
def about(q, M): X = np.eye(4); X[:3, :3] = M; X[:3, 3] = q - M @ q; return X
move = {k: np.eye(4) for k in name}; spot = lambda k: (move[k] @ rest[at[k]])[:3, 3]
# where the rim lies in the hand and how far each finger bends: the bones must lie on the rim with their own thickness between, near the way a hand likes to bend (50, 72 and 45 degrees)
far = lambda q, C: np.hypot(q[..., 0] - C[0], q[..., 1] - C[1]); FINGERS = ['index', 'middle', 'ring', 'pinky']; THICK = [.0092, .0082, .0072]; LIKE = np.array([50, 72, 45.]); grid = np.array(np.meshgrid(np.arange(14, 86, 6), np.arange(36, 106, 6), np.arange(15, 76, 10), indexing='ij')).reshape(3, -1).T
def bones(f): k = [f + '-finger-' + s for s in ('phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip')]; ax = [rest[at[j]][:3, 0] / np.linalg.norm(rest[at[j]][:3, 0]) for j in k[:3]]; return k, [rest[at[j]][:3, 3] for j in k], ax
def bend(f, deg):     # the four joints, for every row of angles
    k, q, ax = bones(f); M = np.repeat(np.eye(3)[None], len(deg), 0); out = [np.repeat(q[0][None], len(deg), 0)]
    for i in range(3): T = np.stack([turn(ax[i], -np.radians(d)) for d in deg[:, i]]) if len(deg) == 1 else TURN[f][i][np.searchsorted(STEP[i], deg[:, i])]; M = M @ T; out.append(out[-1] + M @ (q[i + 1] - q[i]))
    return out, M
STEP = [np.unique(grid[:, i]) for i in range(3)]; TURN = {f: [np.stack([turn(bones(f)[2][i], -np.radians(d)) for d in STEP[i]]) for i in range(3)] for f in FINGERS}; chain = {f: bend(f, grid)[0] for f in FINGERS}; s = np.linspace(0, 1, 7)
def touch(q, e, C, t): return far(q[:, None] + (e - q)[:, None] * s[None, :, None], C).min(1) - (R + SKIN + t)
def cost(f, C): c = chain[f]; own = np.array([[c[0][0]]]) ; m = rest[at[f + '-finger-metacarpal']][:3, 3]; palm = far(m + (c[0][0] - m) * s[:, None], C).min() - (R + SKIN + .0125); return sum(touch(c[i], c[i + 1], C, THICK[i]) ** 2 for i in range(3)) * 1e6 + (((grid - LIKE) / 22) ** 2).sum(1) * .8 + palm ** 2 * 2e6 + (touch(c[2], c[3], C, 0) < 0) * 1e3
best = min(((sum(cost(f, C).min() for f in FINGERS), x, y) for x in np.arange(-.006, .016, .002) for y in np.arange(-.056, -.016, .002) for C in [np.array([x, y])])); C = np.array(best[1:]); print('rim at', C.round(4), 'misfit', round(best[0], 2))
for f in FINGERS:
    deg = grid[cost(f, C).argmin()]; k, q, ax = bones(f); print(f, deg)
    for i in range(3): p0 = spot(k[i]); a = (move[k[i]] @ rest[at[k[i]]])[:3, 0]; M = about(p0, turn(a / np.linalg.norm(a), -np.radians(deg[i]))); [move.__setitem__(j, M @ move[j]) for j in k[i:]]
def aim(k, to, goal): q, e = spot(k), spot(to); u, v = (e - q) / np.linalg.norm(e - q), (goal - q) / np.linalg.norm(goal - q); ax = np.cross(u, v); s = np.linalg.norm(ax); return about(q, turn(ax / s, np.arctan2(s, u @ v)))
thumb = ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip']; on = lambda a, z, t: np.array([C[0] - np.sin(a) * (R + SKIN + t), C[1] + np.cos(a) * (R + SKIN + t), z])
for i, goal in enumerate([on(.25, -.036, .013), on(.62, -.062, .010), on(.80, -.080, .009)]):
    M = aim(thumb[i], thumb[i + 1], goal); [move.__setitem__(k, M @ move[k]) for k in thumb[i:]]; print(thumb[i], np.round(spot(thumb[i + 1]), 3), 'wanted', np.round(goal, 3))
full = np.stack([move[k] for k in name]); H = np.c_[P, np.ones(len(P))]; Q = np.einsum('vk,vkij,vj->vi', weights, full[joints], H)[:, :3]
d = Q[:, :2] - C; l = np.hypot(*d.T); inside = l < R + .0005; Q[inside, :2] = C + d[inside] * ((R + .0005) / l[inside])[:, None]      # the glove gives way, the rim does not
def normals(Q, tri): f = np.cross(Q[tri[:, 1]] - Q[tri[:, 0]], Q[tri[:, 2]] - Q[tri[:, 0]]); N = np.zeros_like(Q); [np.add.at(N, tri[:, i], f) for i in range(3)]; return N / np.linalg.norm(N, axis=1, keepdims=True).clip(1e-12)
# how much of the light round it reaches a point: rays against the hand itself and the rim
N = normals(Q, tri); k = np.arange(48) + .5; ph, cz = k * 2.39996, 1 - 2 * k / 48; rays = np.c_[np.cos(ph) * np.sqrt(1 - cz ** 2), np.sin(ph) * np.sqrt(1 - cz ** 2), cz]; a0, e1, e2 = Q[tri[:, 0]], Q[tri[:, 1]] - Q[tri[:, 0]], Q[tri[:, 2]] - Q[tri[:, 0]]; hit, tot = np.zeros(len(Q)), np.zeros(len(Q)); O = Q + N * .0015
for r in rays:
    w = (N @ r).clip(0); h = np.cross(r, e2); det = (e1 * h).sum(1); inv = np.where(abs(det) > 1e-14, 1 / np.where(det == 0, 1, det), 0); s = O[:, None] - a0[None]; u = (s * h).sum(2) * inv; q = np.cross(s, e1); v = (q @ r) * inv; t = (q * e2).sum(2) * inv; block = ((u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-4) & (t < .05) & (inv != 0)).any(1)
    oc = O[:, :2] - C; qa = r[0] ** 2 + r[1] ** 2; qb = oc @ r[:2]; qc = (oc ** 2).sum(1) - R * R; D = qb ** 2 - qa * qc; block |= (D > 0) & ((-qb - np.sqrt(D.clip(0))) > 0); hit += w * ~block; tot += w
light = (hit / tot.clip(1e-6)); V = np.c_[Q, P, light]
# one round of Loop subdivision, for place, open-hand place and light together
E = np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), 1); U, back, cnt = np.unique(E, axis=0, return_inverse=True, return_counts=True); back = back.reshape(-1); opp = np.concatenate([tri[:, 2], tri[:, 0], tri[:, 1]]); S = np.zeros((len(U), V.shape[1])); np.add.at(S, back, V[opp]); rim = cnt == 1
mid = np.where(rim[:, None], (V[U[:, 0]] + V[U[:, 1]]) / 2, (V[U[:, 0]] + V[U[:, 1]]) * 3 / 8 + S / 8); deg = np.bincount(U.ravel(), minlength=len(V)); beta = np.where(deg == 3, 3 / 16, 3 / (8 * deg.clip(1))); ring = np.zeros_like(V); np.add.at(ring, U[:, 0], V[U[:, 1]]); np.add.at(ring, U[:, 1], V[U[:, 0]]); old = V * (1 - deg * beta)[:, None] + ring * beta[:, None]
edge = np.zeros(len(V), bool); edge[U[rim].ravel()] = True; rr = np.zeros_like(V); np.add.at(rr, U[rim][:, 0], V[U[rim][:, 1]]); np.add.at(rr, U[rim][:, 1], V[U[rim][:, 0]]); old[edge] = V[edge] * .75 + rr[edge] / 8; m = len(tri); x, y, z = (len(V) + back[i * m:(i + 1) * m] for i in range(3)); tri = np.concatenate([np.c_[tri[:, 0], x, z], np.c_[tri[:, 1], y, x], np.c_[tri[:, 2], z, y], np.c_[x, y, z]]); V = np.concatenate([old, mid])
Q, P, light = V[:, :3], V[:, 3:6], V[:, 6]; own = lambda q: np.c_[-q[:, 2] + .012, q[:, 1] - C[1], q[:, 0] - C[0]]      # to the rim's own axes; its middle is the middle finger's root
Q, P = own(Q), own(P); N = normals(Q, tri)
if (np.cross(Q[tri[:, 1]] - Q[tri[:, 0]], Q[tri[:, 2]] - Q[tri[:, 0]]) * (Q[tri].mean(1) - Q.mean(0))).sum() < 0: tri = tri[:, ::-1]; N = -N
rec = np.zeros(len(Q), np.dtype([('q', '<i2', 3), ('p', '<i2', 3), ('n', 'i1', 3), ('l', 'u1')])); rec['q'] = np.round(Q * 20000); rec['p'] = np.round(P * 20000); rec['n'] = np.round(N * 127); rec['l'] = np.round(light.clip(0, 1) * 255)
open(sys.argv[2], 'wb').write(struct.pack('<II', len(Q), tri.size) + rec.tobytes() + tri.astype('<u2').tobytes()); print(len(Q), 'points', len(tri), 'triangles', 'wrist', np.round(own(spot('wrist')[None]), 3), 'size', np.round(Q.min(0), 3), np.round(Q.max(0), 3))
