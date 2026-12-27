# Photographed surfaces (Poly Haven, CC0) -> assets/mat/NN{a,b}.webp, 2048 px, tileable.
#   a: colour divided by its own local average, so mid-grey means "the game's colour, unchanged"
#   b: normal x, normal y (y down the image), roughness divided by its average
# usage: python3 mats.py <folder with <id>_<map>_2k.jpg> <out folder> [numbers to make, default all]
import sys, os, numpy as np
from PIL import Image
#        id, how much of the large blotches to flatten (they give tiling away)
MATS = [('tarred_gravel', .9), ('asphalt_04', .85), ('granite_tile_03', .8), ('sandstone_blocks_05', .5), ('marble_01', .35), ('red_brick_03', .7),
        ('painted_plaster_wall', .7), ('sparse_grass', .85), ('bark_platanus', .8), ('bark_bluegum', .3), ('mud_forest', .9), ('concrete_wall_009', .6)]
SRC, OUT = sys.argv[1:3]; ONLY = {int(i) for i in sys.argv[3:]}; N = 2048; os.makedirs(OUT, exist_ok=True)
img = lambda m, k, mode: np.asarray(Image.open(f'{SRC}/{m}_{k}_2k.jpg').convert(mode).resize((N, N), Image.LANCZOS), np.float32) / 255
f = np.fft.fftfreq(N)[:, None] ** 2 + np.fft.rfftfreq(N)[None] ** 2; G = np.exp(-2 * np.pi ** 2 * (N / 9) ** 2 * f)
blur = lambda c: np.fft.irfft2(np.fft.rfft2(c) * G, s=(N, N))          # wraps, so the tile stays a tile
save = lambda a, p, q: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('uint8')).save(p, quality=q, method=6)
for i, (m, flat) in enumerate(MATS):
    if ONLY and i not in ONLY: continue
    c = img(m, 'Diffuse', 'RGB') ** 2.2 * (.4 + .6 * img(m, 'AO', 'L')[..., None]); r = img(m, 'Rough', 'L'); n = img(m, 'nor_dx', 'RGB')
    for k in range(3): low = blur(c[..., k]); c[..., k] /= low ** flat * low.mean(dtype=np.float64) ** (1 - flat)
    c /= c.mean((0, 1), np.float64); assert abs(c.mean(dtype=np.float64) - 1) < 1e-3
    save((c ** (1 / 2.2)) / 2, f'{OUT}/{i:02d}a.webp', 80); save(np.dstack([n[..., 0], n[..., 1], r / r.mean(dtype=np.float64) / 2]), f'{OUT}/{i:02d}b.webp', 78)
    print(i, m, [os.path.getsize(f'{OUT}/{i:02d}{x}.webp') // 1024 for x in 'ab'], 'clipped', round(float((c > 4.59).mean()), 5), flush=True)
