"""How far are the game's kerbs from the real ones?   python3 truth.py <folder with r.json from Overpass> <out folder of city.py> [n]
Compares the built map with kerb points and footpaths surveyed by OpenStreetMap mappers. With n, only every n-th kerb point is used: build with HOLD=n to test the map on points it was not fitted to."""
import json, sys, numpy as np, shapely
from shapely.geometry import LineString, Point, Polygon, box
from shapely.strtree import STRtree

def load(osm, out):
    c = json.load(open(f'{out}/city.json')); lon0, lat0, kx, kz = c['origin']; o, n, ty = c['arrays']['kerbs']
    a = np.frombuffer(open(f'{out}/city.bin', 'rb').read(), ty, n, o); rings = []; i = 0
    while i < n: k = a[i]; rings.append(a[i + 2:i + 2 + 2 * k].reshape(-1, 2) / 100); i += 2 + 2 * k
    el = json.load(open(f'{osm}/r.json'))['elements']
    node = {e['id']: ((e['lon'] - lon0) * kx, -(e['lat'] - lat0) * kz) for e in el if e['type'] == 'node'}
    return c, [r for r in rings if len(r) > 3], el, node

def measure(osm, out, hold=0):
    c, rings, el, node = load(osm, out); x, z, w, h = c['play']; play = box(x, z, x + w, z + h); inside = play.buffer(-20)
    road = shapely.symmetric_difference_all([Polygon(r).buffer(0) for r in rings]); shapely.prepare(road)
    lines = STRtree([LineString(r) for r in rings])
    kerb = sorted(e['id'] for e in el if e['type'] == 'node' and e.get('tags', {}).get('barrier') == 'kerb' and play.contains(Point(node[e['id']])))
    kerb = [k for i, k in enumerate(kerb) if (not hold or i % hold == 0) and inside.contains(Point(node[k]))]
    d = np.array([(p := Point(node[k])).distance(lines.geometries[lines.nearest(p)]) for k in kerb]); total = on = 0
    for e in el:
        t = e.get('tags', {})
        if t.get('footway') != 'sidewalk' or t.get('bridge') or t.get('covered') == 'yes' or t.get('tunnel', 'no') != 'no' or t.get('layer', '0') != '0': continue
        l = LineString([node[n] for n in e['nodes']]).intersection(inside); total += l.length; on += l.intersection(road).length
    return dict(points=len(d), median=float(np.median(d)), p90=float(np.percentile(d, 90)), half=float((d < .5).mean()), one=float((d < 1).mean()), path_km=total / 1000, path_on_road=on / total)

if __name__ == '__main__':
    print({k: round(v, 3) for k, v in measure(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 0).items()})
