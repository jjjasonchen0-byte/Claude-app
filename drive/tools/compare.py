"""Real map | game before | game now, side by side.   python3 compare.py <osm folder> <old out> <new out> <tile cache> <picture.png> "Name,lon,lat" …
Real map: © OpenStreetMap contributors. Over the game's own roads it draws the real footpaths (green, red where the game has road there) and the surveyed kerb points (blue within 0.5 m of the game's kerb, orange further away).
With --photo first: the game's road edges, before (red) and now (blue), on NSW Government aerial photos (© Department of Customer Service)."""
import json, math, os, sys, urllib.request
import numpy as np, shapely
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import LineString, Point, Polygon, box
from shapely.strtree import STRtree
from truth import load
Z, SIZE, S = 19, 150, 5            # tile zoom, metres across, pixels a metre

def tile(cache, x, y):
    f = f'{cache}/{Z}_{x}_{y}.png'
    if not os.path.exists(f):
        r = urllib.request.Request(f'https://tile.openstreetmap.org/{Z}/{x}/{y}.png', headers={'User-Agent': 'drive-map-compare/1.0'}); open(f, 'wb').write(urllib.request.urlopen(r, timeout=30).read())
    return Image.open(f).convert('RGB')

def real(cache, lon, lat):
    n = 2 ** Z; u, v = (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n; m = 40075016.7 * math.cos(math.radians(lat)) / n; r = SIZE / m / 2
    x0, x1, y0, y1 = int(u - r), int(u + r), int(v - r), int(v + r); im = Image.new('RGB', ((x1 - x0 + 1) * 256, (y1 - y0 + 1) * 256))
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1): im.paste(tile(cache, x, y), ((x - x0) * 256, (y - y0) * 256))
    return im.crop([round(q * 256) for q in (u - r - x0, v - r - y0, u + r - x0, v + r - y0)]).resize((SIZE * S, SIZE * S), Image.LANCZOS)

def photo(cache, lon, lat):
    f = f'{cache}/photo_{lon}_{lat}.jpg'; R = 6378137; x = math.radians(lon) * R; y = R * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)); r = SIZE / 2 / math.cos(math.radians(lat))
    if not os.path.exists(f): open(f, 'wb').write(urllib.request.urlopen(f'https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Imagery/MapServer/export?bbox={x - r},{y - r},{x + r},{y + r}&bboxSR=3857&imageSR=3857&size={SIZE * S * 2},{SIZE * S * 2}&format=jpg&f=image', timeout=60).read())
    return Image.open(f).convert('RGB')

class Game:
    def __init__(self, osm, out):
        c, rings, el, node = load(osm, out); self.c, self.rings, self.lines = c, rings, STRtree([LineString(r) for r in rings]); self.node = node
        self.kerb = [node[e['id']] for e in el if e['type'] == 'node' and e.get('tags', {}).get('barrier') == 'kerb']
        self.path = [LineString([node[n] for n in e['nodes']]) for e in el if (t := e.get('tags', {})).get('footway') == 'sidewalk' and not t.get('bridge') and t.get('tunnel', 'no') == 'no' and t.get('layer', '0') == '0']
        o, n, ty = c['arrays']['bp']; a = np.frombuffer(open(f'{out}/city.bin', 'rb').read(), ty, n, o); self.walls = []; i = 0
        while i < n: k = int(a[i]); self.walls.append(a[i + 2:i + 2 + 2 * k].reshape(-1, 2) / 12 + [c['play'][0] - 300, c['play'][1] - 300]); i += 2 + 2 * k
    def draw(self, x, z):
        A = 2; w = SIZE * S * A; b = box(x - SIZE / 2, z - SIZE / 2, x + SIZE / 2, z + SIZE / 2); im = Image.new('RGB', (w, w), '#dcd8cf'); d = ImageDraw.Draw(im)
        f = lambda r: [((p[0] - b.bounds[0]) * S * A, (p[1] - b.bounds[1]) * S * A) for p in r]
        for r in self.walls:
            if len(r) > 2 and b.intersects(box(*r.min(0), *r.max(0))): d.polygon(f(r), fill='#b9ad98', outline='#a2967f')
        road = shapely.symmetric_difference_all([Polygon(r).buffer(0) for r in self.rings if b.intersects(box(*r.min(0), *r.max(0)))]).intersection(b); mask = Image.new('L', (w, w)); md = ImageDraw.Draw(mask)
        for p in getattr(road, 'geoms', [road]):
            if p.geom_type != 'Polygon': continue
            md.polygon(f(p.exterior.coords), fill=255)
            for h in p.interiors: md.polygon(f(h.coords), fill=0)
        im.paste('#5d636b', mask=mask)
        for q in self.c.get('built', {}).get('plats', []): d.polygon(f([q['v'][i:i + 2] for i in range(0, q['r'][0] * 3, 3)]), fill='#f2c14e')
        for q in self.c['decks']:
            p = [q['p'][i:i + 2] for i in range(0, len(q['p']), 3)]
            if q['k'] > 2 and b.intersects(LineString(p)): d.line(f(p), fill='#8e6bbf', width=int(sum(q['w']) * S * A))
        for l in self.path:
            for on, g in ((0, l.intersection(b).difference(road)), (1, l.intersection(b).intersection(road))):
                for q in getattr(g, 'geoms', [g]):
                    if q.geom_type == 'LineString' and not q.is_empty and q.length > .3: d.line(f(q.coords), fill='#d8261c' if on else '#2f8f4e', width=5 * A)
        for p in self.kerb:
            if b.contains(Point(p)): e = Point(p).distance(self.lines.geometries[self.lines.nearest(Point(p))]); (cx, cy), = f([p]); r = 6 * A; d.ellipse((cx - r, cy - r, cx + r, cy + r), fill='#1f6fd1' if e < .5 else '#ff8a1c', outline='white', width=A)
        return im.resize((SIZE * S, SIZE * S), Image.LANCZOS)

def onto(im, g, x, z, col):
    im = im.copy(); d = ImageDraw.Draw(im); k = im.width / SIZE; b = box(x - SIZE / 2, z - SIZE / 2, x + SIZE / 2, z + SIZE / 2); f = lambda r: [((p[0] - x + SIZE / 2) * k, (p[1] - z + SIZE / 2) * k) for p in r]
    for r in g.rings:
        if b.intersects(box(*r.min(0), *r.max(0))): d.line(f(list(r) + [r[0]]), fill='white', width=9); d.line(f(list(r) + [r[0]]), fill=col, width=5)
    return im.resize((SIZE * S, SIZE * S), Image.LANCZOS)

if __name__ == '__main__' and sys.argv[1] == '--photo':
    osm, old, new, cache, out, *places = sys.argv[2:]; g = [Game(osm, old), Game(osm, new)]; W, T, H = SIZE * S, 46, SIZE * S + 44; im = Image.new('RGB', (W * 2 + 20, T + H * len(places) + 34), 'white'); d = ImageDraw.Draw(im); font = lambda s, b=1: ImageFont.truetype(f'/usr/share/fonts/truetype/dejavu/DejaVuSans{"-Bold" * b}.ttf', s)
    for i, t in enumerate(('Aerial photo + game kerbs before', 'Aerial photo + game kerbs now')): d.text((i * (W + 20) + 6, 8), t, fill='black', font=font(24))
    for j, p in enumerate(places):
        name, lon, lat = p.split(','); lon, lat = float(lon), float(lat); lon0, lat0, kx, kz = g[0].c['origin']; x, z = (lon - lon0) * kx, -(lat - lat0) * kz; y = T + j * H; d.text((6, y + 4), name, fill='#333', font=font(22, 0)); ph = photo(cache, lon, lat)
        for i, (q, col) in enumerate(zip(g, ('#e0241b', '#0a6cff'))): im.paste(onto(ph, q, x, z, col), (i * (W + 20), y + 34))
    d.text((6, T + H * len(places) + 6), 'Photo: NSW Imagery, © Department of Customer Service. Game map from © OpenStreetMap contributors', fill='#555', font=font(18, 0)); im.save(out); print(im.size)
elif __name__ == '__main__':
    osm, old, new, cache, out, *places = sys.argv[1:]; os.makedirs(cache, exist_ok=True); g = [Game(osm, old), Game(osm, new)]; W, T, H = SIZE * S, 46, SIZE * S + 60; im = Image.new('RGB', (W * 3 + 40, T + H * len(places) + 44), 'white'); d = ImageDraw.Draw(im); font = lambda s, b=1: ImageFont.truetype(f'/usr/share/fonts/truetype/dejavu/DejaVuSans{"-Bold" * b}.ttf', s)
    for i, t in enumerate(('Real map (OpenStreetMap)', 'Game before', 'Game now')): d.text((i * (W + 20) + 6, 8), t, fill='black', font=font(26))
    for j, p in enumerate(places):
        name, lon, lat = p.split(','); lon, lat = float(lon), float(lat); lon0, lat0, kx, kz = g[0].c['origin']; x, z = (lon - lon0) * kx, -(lat - lat0) * kz; y = T + j * H; d.text((6, y + 6), name, fill='#333', font=font(24, 0))
        for i, q in enumerate((real(cache, lon, lat), g[0].draw(x, z), g[1].draw(x, z))): im.paste(q, (i * (W + 20), y + 40))
    x, y = 6, T + H * len(places) + 6
    for col, t in (('#5d636b', 'game road'), ('#b9ad98', 'building'), ('#f2c14e', 'platform'), ('#8e6bbf', 'footbridge'), ('#2f8f4e', 'real footpath'), ('#d8261c', 'real footpath with game road on it'), ('#1f6fd1', 'real kerb point, game kerb within 0.5 m'), ('#ff8a1c', 'further away')):
        d.rectangle((x, y + 4, x + 20, y + 24), fill=col); d.text((x + 28, y + 2), t, fill='#333', font=font(19, 0)); x += 28 + d.textlength(t, font=font(19, 0)) + 26
    d.text((W * 3 + 40 - 6 - d.textlength('© OpenStreetMap contributors', font=font(19, 0)), 14), '© OpenStreetMap contributors', fill='#555', font=font(19, 0)); im.save(out); print(im.size)
