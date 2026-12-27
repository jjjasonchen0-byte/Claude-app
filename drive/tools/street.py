# Real photographs on real buildings: python3 -I tools/street.py [folder for downloads]
# Takes openly licensed street photos from Wikimedia Commons, straightens each front with a four-corner warp and packs them
# into assets/street/walls.webp, with walls.json saying which wall each belongs to and who took it. Needs numpy and Pillow.
# Wikimedia refuses scripts that give no way to reach their owner: set CONTACT to an email address or a project's web address.
import hashlib, io, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = f'{HERE}/assets/street'; TMP = sys.argv[1] if len(sys.argv) > 1 else '/tmp/street'
SHEETS, PAD, PPM = [(1024, 1024), (2048, 1024), (2048, 2048), (4096, 4096), (8192, 4096)], 8, 96   # the smallest that fits, gap between photos, most pixels to a metre
FREE = re.compile(r'^(CC0|Public domain|CC BY(-SA)? \d\.\d( \w+)?)$')   # nothing else gets in

def ask(url):                                # one at a time, and as slowly as the server says
    if not os.environ.get('CONTACT'): sys.exit('Set CONTACT first: Wikimedia needs an email address or web address for whoever runs this')
    for n in range(12):
        time.sleep(1.2)
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': f"drive-game-assets/1.0 ({os.environ['CONTACT']})"}), timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code != 429 and e.code < 500: raise
            if b'robot policy' in e.read(): sys.exit('Wikimedia says this breaks its robot policy, https://w.wiki/4wJS')
            time.sleep(min(int(e.headers.get('Retry-After') or 0) or 15 * (n + 1), 120) + 1)
    sys.exit('Wikimedia is too busy, try later')

def about(titles):
    f = f'{TMP}/about.json'; out = json.load(open(f)) if os.path.exists(f) else {}; todo = [t for t in titles if t not in out]
    for a in range(0, len(todo), 50):
        q = dict(action='query', titles='|'.join('File:' + t for t in todo[a:a + 50]), prop='imageinfo', iiprop='url|size|extmetadata', iiurlwidth=1920, iiextmetadatafilter='LicenseShortName|LicenseUrl|Artist|DateTimeOriginal', format='json', formatversion=2)
        for p in json.loads(ask('https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode(q)))['query']['pages']:
            i = p['imageinfo'][0]; m = {k: re.sub(r'<[^>]+>', '', str(v.get('value', ''))).strip() for k, v in i['extmetadata'].items()}
            out[p['title'][5:]] = dict(src=i['thumburl'].split('?')[0].replace('//thumb.', '//upload.') if i['width'] > 1920 else i['url'], page=i['descriptionurl'], by=re.sub(r'\s+', ' ', m.get('Artist', ''))[:80], lic=m.get('LicenseShortName', ''), url=m.get('LicenseUrl', ''), date=m.get('DateTimeOriginal', '')[:10])
        json.dump(out, open(f, 'w'))
    return out

def photo(t, src):
    f = f'{TMP}/{hashlib.md5(t.encode()).hexdigest()[:12]}.img'
    if not os.path.exists(f): open(f, 'wb').write(ask(src))
    hd = f[:-4] + '.hd.png'; return Image.open(hd if os.path.exists(hd) else f).convert('RGB')      # tools/hd.py makes these

def warp(im, quad, w, h):                    # quad: left-top, right-top, right-foot, left-foot as fractions of the photo
    s = [(x * im.width, y * im.height) for x, y in quad]; A, b = [], []
    for (X, Y), (x, y) in zip([(0, 0), (w, 0), (w, h), (0, h)], s): A += [[X, Y, 1, 0, 0, 0, -x * X, -x * Y], [0, 0, 0, X, Y, 1, -y * X, -y * Y]]; b += [x, y]
    # shrink by whole steps first, so a big photo does not alias
    return im.transform((w, h), Image.PERSPECTIVE, np.linalg.solve(np.array(A, float), np.array(b, float)), Image.BICUBIC)

def level(im):                               # the game lights the wall, so bring every photo to the brightness and quieter colour of bare stone, brick or paint
    a = (np.asarray(im, float) / 255) ** 2.2; g = (a @ [.3, .6, .1])[..., None]; m = float(g.mean()); a = (g + (a - g) * .62) * (.55 * m + .45 * .2) / m; a = np.where(a > .6, .6 + (a - .6) * .4, a)
    return Image.fromarray((np.clip(a, 0, 1) ** (1 / 2.2) * 255).astype('uint8'))

def pack(sizes, W, H):                       # shelves, tallest first
    at, x, y, row = {}, PAD, PAD, 0
    for i in sorted(range(len(sizes)), key=lambda i: -sizes[i][1]):
        w, h = sizes[i]
        if x + w + PAD > W: x, y, row = PAD, y + row + 2 * PAD, 0
        if w + 2 * PAD > W or y + h + PAD > H: return None
        at[i] = (x, y); x += w + 2 * PAD; row = max(row, h)
    return at

def main():
    from street_walls import WALLS           # title, four corners, wall [ax, az, bx, bz], foot, top (metres above the footpath)
    os.makedirs(TMP, exist_ok=True); os.makedirs(OUT, exist_ok=True); info = about(sorted({w[0] for w in WALLS}))
    for t in {w[0] for w in WALLS}: assert FREE.match(info[t]['lic']), (t, info[t]['lic'])
    pics = {t: photo(t, info[t]['src']) for t in {w[0] for w in WALLS}}; span = [np.hypot(b[2] - b[0], b[3] - b[1]) for _, _, b, _, _ in WALLS]
    own = [(q[2][0] - q[3][0]) * pics[t].width / l for (t, q, *_), l in zip(WALLS, span)]                        # no sharper than the photo itself
    fit = lambda ppm: [(max(16, round(l * min(o, ppm))), max(16, round((w[4] - w[3]) * min(o, ppm)))) for w, l, o in zip(WALLS, span, own)]
    ppm, tries = PPM, iter(SHEETS); W, H = next(tries)
    while not (at := pack(size := fit(ppm), W, H)):
        if (W, H) != SHEETS[-1]: W, H = next(tries)
        else: ppm *= .97                                                                                         # as sharp as fits
    sheet = Image.new('RGB', (W, H), (96, 92, 86)); rows = []
    for i, (t, quad, wall, foot, top) in enumerate(WALLS):
        (w, h), (x, y) = size[i], at[i]; a = np.asarray(level(warp(pics[t], quad, w, h))); sheet.paste(Image.fromarray(np.pad(a, ((PAD, PAD), (PAD, PAD), (0, 0)), 'edge')), (x - PAD, y - PAD))
        rows.append([*wall, foot, top, *(round(v, 5) for v in (x / W, y / H, (x + w) / W, (y + h) / H))])
    sheet.save(f'{OUT}/walls.webp', quality=82, method=6)
    json.dump(dict(size=[W, H], walls=rows, photos=[[t.rsplit('.', 1)[0], *(info[t][k] for k in ('by', 'lic', 'url', 'page', 'date'))] for t in sorted({w[0] for w in WALLS})]), open(f'{OUT}/walls.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    print(len(WALLS), 'walls', W, H, round(ppm, 1), 'px/m', os.path.getsize(f'{OUT}/walls.webp') // 1000, 'kB')

if __name__ == '__main__': sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); main()
