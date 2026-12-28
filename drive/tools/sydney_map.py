"""The picture on the map screen (see sydney_map.mjs). Streets (c) OpenStreetMap contributors, ODbL"""
import json, sys, numpy as np; from PIL import Image, ImageDraw; from scipy import ndimage as nd
W, H = 5440, 4608; cov = np.fromfile(sys.argv[1] + '/cov.bin', np.uint8).reshape(H, W); roads = json.load(open(sys.argv[1] + '/roads.json'))
C = {0: (74, 80, 62), 1: (66, 63, 58), 2: (74, 78, 60), 3: (62, 92, 58), 4: (196, 182, 146), 5: (19, 62, 86), 6: (62, 59, 55), 7: (74, 112, 66), 8: (70, 64, 58)}
x0, z0, x1, z1 = [(v - o) // 8 for v, o in zip((-1500, -2740, 1540, 1996), (-32256, -14336, -32256, -14336))]; cov[z0:z1, x0:x1] = 1      # the city has its own, finer map on top
img = np.stack([sum((cov == k) * float(c[i]) for k, c in C.items()) for i in range(3)], -1); img = np.stack([nd.gaussian_filter(img[..., i], .9) for i in range(3)], -1)
im = Image.fromarray(img.clip(0, 255).astype(np.uint8)); d = ImageDraw.Draw(im); look = {0: ((236, 186, 104), 5), 1: ((236, 186, 104), 3)}
for lo, hi, col, w in ((9, 11, (112, 106, 95), 1), (8, 8, (150, 141, 124), 2), (4, 7, (206, 195, 170), 3), (2, 3, (232, 220, 194), 4), (0, 1, (240, 190, 108), 5)):
    for c, p in roads:
        if lo <= c <= hi: d.line([v / 8 for v in p], fill=col, width=w, joint='curve')
im = im.resize((W // 2, H // 2), Image.LANCZOS); im.save(sys.argv[2], quality=80, method=6); print(im.size)
