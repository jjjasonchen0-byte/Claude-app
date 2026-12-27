"""Rocketbox avatars (Microsoft, MIT) -> drive/assets/people.{bin,json} + people.webp

  python3 people.py <folder of <Avatar>__*.fbx/.tga> <folder of *.max.fbx animations> <out folder>

Each avatar is kept whole for close-ups, plus two lighter levels of detail, on 19 bones. Walk, idle and run are
sampled into skinning matrices, so a whole crowd animates from one texture on the GPU.
"""
import bpy, sys, os, glob, json
import numpy as np
from mathutils import Matrix
from PIL import Image

SRC, ANIM, OUT = sys.argv[1:4]
BONES = ['Pelvis', 'Spine', 'Spine2', 'Neck', 'Head'] + [f'{s} {b}' for s in 'LR' for b in
         ('Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot')]
CLIPS = [('walk_neutral_01', 32), ('idle_neutral_01', 48), ('run_neutral_01', 20)]
LODS = [12000, 2600, 520]
B, H = 1024, 512
CELL = (B + H, B)  # body, then head and hair one above the other

def reduce_bone(n):
    n = n.replace('Bip01 ', '')
    if n in BONES: return BONES.index(n)
    side = n[:2] if n[:2] in ('L ', 'R ') else ''
    if side and 'Finger' in n: return BONES.index(side + 'Hand')
    if side and 'Toe' in n: return BONES.index(side + 'Foot')
    if n == 'Spine1': return BONES.index('Spine2')
    if n.startswith('Pelvis') or n == 'Footsteps': return 0
    return BONES.index('Head')  # jaw, eyes, brows…

def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.fbx_import(filepath=path)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    return arm, [o for o in bpy.data.objects if o.type == 'MESH']

def rot(m): return m.to_quaternion().to_matrix()

def sample(path, n):
    """World rotation of every reduced bone, and the pelvis position, over one loop."""
    arm, _ = load(path)
    act = arm.animation_data.action
    a, b = act.frame_range
    R, P, F = [], [], []
    for i in range(n):
        t = a + (b - a) * i / n
        bpy.context.scene.frame_set(int(t), subframe=t - int(t))
        W = arm.matrix_world
        R.append([rot(W @ arm.pose.bones['Bip01 ' + k].matrix) for k in BONES])
        P.append((W @ arm.pose.bones['Bip01 Pelvis'].matrix).translation.copy())
        F.append(min((W @ arm.pose.bones[f'Bip01 {s} Toe0'].matrix).translation.z for s in 'LR'))
    # the game moves people itself: take the clip's own travel out, or they run ahead and snap back every loop
    for ax in (0, 1):
        step = np.polyfit(range(n), [p[ax] for p in P], 1)[0] if 'idle' not in path else 0
        for i, p in enumerate(P): p[ax] -= step * i
    leg = sum(((W @ arm.pose.bones['Bip01 L ' + x].matrix).translation - (W @ arm.pose.bones['Bip01 L ' + y].matrix).translation).length
              for x, y in (('Thigh', 'Calf'), ('Calf', 'Foot')))
    return dict(R=R, P=P, leg=leg, secs=(b - a) / bpy.context.scene.render.fps)

clips = {g: [sample(f'{ANIM}/{g}_{c}.max.fbx', n) for c, n in CLIPS] for g in 'mf'}
names = sorted({os.path.basename(f).split('__')[0] for f in glob.glob(SRC + '/*.fbx')})
cols = 4
sheet = Image.new('RGBA', (CELL[0] * cols, CELL[1] * ((len(names) + cols - 1) // cols)))
blob, meta, mats = bytearray(), [], []

def put(arr):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(arr.tobytes()); return [o, int(arr.size)]

for ai, name in enumerate(names):
    g = 'f' if 'Female' in name else 'm'
    cx, cy = ai % cols * CELL[0], ai // cols * CELL[1]
    for part, (x, y, s) in dict(body=(0, 0, B), head=(B, 0, H), opacity=(B, H, H)).items():
        for f in glob.glob(f'{SRC}/{name}__*{part}_color.tga'):
            im = Image.open(f).convert('RGBA')
            if part != 'opacity': im.putalpha(255)
            sheet.paste(im.resize((s, s), Image.LANCZOS), (cx + x, cy + y))
    rects = dict(body=(0, 0, B), head=(B, 0, H), opacity=(B, H, H))
    entry = dict(name=name, sex=g, lod=[])
    for tris in LODS:
        arm, meshes = load(f'{SRC}/{name}__{name}.fbx')
        ob = meshes[0]
        bpy.context.view_layer.objects.active = ob
        for m in list(ob.modifiers):
            if m.type == 'ARMATURE': ob.modifiers.remove(m)
        d = ob.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, tris / max(1, sum(len(p.vertices) - 2 for p in ob.data.polygons)))
        me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        me.calc_loop_triangles()
        W = ob.matrix_world; N = W.to_3x3().normalized()
        gi = [reduce_bone(v.name) for v in ob.vertex_groups]
        uvl = me.uv_layers.active.data
        out, index, idx = {}, [], []
        for t in me.loop_triangles:
            mat = ob.data.materials[t.material_index].name.lower()
            r = rects['opacity' if 'opac' in mat else 'head' if 'head' in mat else 'body']
            for l, vi in zip(t.loops, t.vertices):
                u, v = uvl[l].uv; u %= 1.0001; v %= 1.0001
                key = (vi, round(u, 4), round(v, 4), r[0], r[1])
                if key not in out:
                    vert = me.vertices[vi]; p = W @ vert.co; n = (N @ me.corner_normals[l].vector).normalized()
                    w = np.zeros(len(BONES))
                    for e in vert.groups: w[gi[e.group]] += e.weight
                    top = np.argsort(-w)[:3]; ww = w[top] / max(w[top].sum(), 1e-6)
                    out[key] = len(index)
                    index.append((p, n, (cx + r[0] + u * r[2]) / sheet.width, (cy + r[1] + (1 - v) * r[2]) / sheet.height, top, ww))
                idx.append(out[key])
        # Blender is Z-up facing -Y; three.js is Y-up: (x, z, -y) faces +Z
        P = np.array([(p.x, p.z, -p.y) for p, *_ in index]); Nn = np.array([(n.x, n.z, -n.y) for _, n, *_ in index])
        entry['lod'].append(dict(
            pos=put(np.round(P * 8000).astype('<i2')), nor=put(np.round(Nn * 127).astype('i1')),
            uv=put(np.round(np.array([(i[2], i[3]) for i in index]) * 65535).clip(0, 65535).astype('<u2')),
            bone=put(np.array([i[4] for i in index]).astype('u1')), wei=put(np.round(np.array([i[5] for i in index]) * 255).astype('u1')),
            idx=put(np.array(idx).astype('<u2')), tris=len(idx) // 3))
    # skinning matrices for this body, from the clips' world rotations
    rest = {k: arm.matrix_world @ arm.data.bones['Bip01 ' + k].matrix_local for k in BONES}
    parent = {}
    for k in BONES:
        b = arm.data.bones['Bip01 ' + k].parent
        while b and b.name.replace('Bip01 ', '') not in BONES: b = b.parent
        parent[k] = b.name.replace('Bip01 ', '') if b else None
    leg = sum((rest['L ' + x].translation - rest['L ' + y].translation).length for x, y in (('Thigh', 'Calf'), ('Calf', 'Foot')))
    C = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
    for clip in clips[g]:
        k_leg = leg / clip['leg']
        for R, P in zip(clip['R'], clip['P']):
            pose = {}
            for k, r in zip(BONES, R):
                par = parent[k]
                pos = P * k_leg if par is None else (pose[par] @ (rest[par].inverted() @ rest[k])).translation
                m = r.to_4x4() if hasattr(r, 'to_4x4') else r; m.translation = pos
                s = rest[k].to_scale(); pose[k] = m @ Matrix.Diagonal((*s, 1))
                S = C @ pose[k] @ rest[k].inverted() @ C.inverted()
                mats.extend(S[i][j] for i in range(3) for j in range(4))
    meta.append(entry); print(name, [l['tris'] for l in entry['lod']], flush=True)

m = np.array(mats, 'f2'); at = put(m)
json.dump(dict(bones=len(BONES), clips=[dict(name=c, frames=n, m=round(clips['m'][i]['secs'], 3), f=round(clips['f'][i]['secs'], 3)) for i, (c, n) in enumerate(CLIPS)],
               anim=at, people=meta), open(OUT + '/people.json', 'w'), separators=(',', ':'))
open(OUT + '/people.bin', 'wb').write(blob)
sheet.save(OUT + '/people.webp', quality=88, method=6)
print(len(blob), sheet.size, os.path.getsize(OUT + '/people.webp'))
