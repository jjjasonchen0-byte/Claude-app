# Made with: python3 docs/play-store/make-icons.py (needs Pillow and NumPy).
# Meet's Android icons from the iPhone app's own icon (ios/…/AppIcon-1024.png): the app's icon at every
# size, the picture on its launch screen, and the 512 px icon for the Google Play listing.
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[2]
res = root / 'android/app/src/main/res'
icon = Image.open(root / 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png').convert('RGB')

# The "m." cut out of its white background: how much ink each point has, then the ink's own colour.
a = np.asarray(icon).astype(float)
ink = np.clip((255 - a[..., 0]) / 245, 0, 1)  # (red: 11 in the letter, 10 in the dot)
dot = (a[..., 2] > 250) & (ink > 0)           # (blue stays full in the dot)
art = np.zeros((1024, 1024, 4), np.uint8)
art[..., :3] = np.where(dot[..., None], (10, 132, 255), (11, 11, 16))
art[..., 3] = np.round(ink * 255)
mark = Image.fromarray(art, 'RGBA')
mark = mark.crop(mark.getbbox())

def drawn(size, visible, share):
    """The mark in the middle of a clear square `size` wide, `share` of the `visible` part's width."""
    w = visible * share
    m = mark.resize((round(w), round(w * mark.height / mark.width)), Image.LANCZOS)
    out = Image.new('RGBA', (size, size))
    out.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2))
    return out

def on_white(size, round_):
    """The icon for Android 7, which has no layered icons: a white tile (or circle) with the mark on it."""
    k = 4
    shape = Image.new('L', (size * k, size * k))
    d, pad = ImageDraw.Draw(shape), size * k * 2 // 48
    box = (pad, pad, size * k - pad, size * k - pad)
    d.ellipse(box, fill=255) if round_ else d.rounded_rectangle(box, size * k // 5, fill=255)
    out = Image.new('RGBA', (size, size), (255, 255, 255, 0))
    out.putalpha(shape.resize((size, size), Image.LANCZOS))
    out.alpha_composite(drawn(size, size * 44 / 48, 0.62))
    return out

for name, k in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    d = res / f'mipmap-{name}'
    d.mkdir(exist_ok=True)
    # (108 dp, of which the phone shows the middle 72 in its own shape; a circle 66 across is always seen.)
    drawn(round(108 * k), 72 * k, 0.64).save(d / 'ic_launcher_foreground.png', optimize=True)
    on_white(round(48 * k), False).save(d / 'ic_launcher.png', optimize=True)
    on_white(round(48 * k), True).save(d / 'ic_launcher_round.png', optimize=True)

# The launch screen's picture: the tile the page starts with (public/img/launch-tile*.png), 152 dp wide as
# there (--tile in public/css/android.css), in the middle of the 288 dp Android gives it.
for src, folder in (('launch-tile', 'drawable-xxxhdpi'), ('launch-tile-dark', 'drawable-night-xxxhdpi')):
    tile = Image.open(root / f'public/img/{src}.png').convert('RGBA').resize((608, 608), Image.LANCZOS)
    out = Image.new('RGBA', (1152, 1152))
    out.alpha_composite(tile, (272, 272))
    out.save(res / folder / 'launch_icon.png', optimize=True)

icon.resize((512, 512), Image.LANCZOS).save(root / 'docs/play-store/icon-512.png', optimize=True)
