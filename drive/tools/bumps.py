"""Speed humps, bumps, raised crossings and cushions of Greater Sydney, each where it is mapped -> assets/bumps.bin      python3 bumps.py <file or folder>...
  Reads what is there of: OpenStreetMap answers (*.json with elements), an OpenStreetMap extract (*.osm.pbf, needs the osmium package), Overture's infrastructure.parquet.
  © OpenStreetMap contributors, ODbL. Rows of int32: x and z in decimetres about the same origin as city.py, kind | zebra << 3 (js/bumps.js has the shapes)."""
import glob, json, math, os, sys
import numpy as np
KX, KY, LON0, LAT0 = 92534.0, 110924.0, 151.2093, -33.8688; HERE = os.path.dirname(os.path.abspath(__file__)); W, S, E, N = 150.86, -34.08, 151.33, -33.73
KIND = {'hump': 0, 'bump': 1, 'mini_bumps': 1, 'table': 2, 'choked_table': 2, 'cushion': 3, 'rumble_strip': 4}
def kind(t):
    k = {KIND[v] for v in str(t.get('traffic_calming') or t.get('traffic_calming:forward') or '').split(';') if v in KIND}
    return min(k) if k else 2 if t.get('crossing') == 'raised' or t.get('crossing:raised') == 'yes' else None
FOOT = {'footway', 'path', 'cycleway', 'steps', 'pedestrian', 'corridor', 'bridleway'}
def under(t): return t.get('tunnel', 'no') != 'no' or 'yes' in (t.get('covered'), t.get('indoor')) or 'underground' in (t.get('location'), t.get('parking')) or t.get('layer', '0').startswith('-')
rows, seen = [], {}
def put(lon, lat, t, src):
    k = kind(t)
    if k is None or not (W < lon < E and S < lat < N): return
    x, z = (lon - LON0) * KX, (LAT0 - lat) * KY; c = (round(x / 6), round(z / 6))
    if any(math.hypot(x - a, z - b) < 5 for i in (-1, 0, 1) for j in (-1, 0, 1) for a, b in seen.get((c[0] + i, c[1] + j), ())): return
    seen.setdefault(c, []).append((x, z)); rows.append((round(x * 10), round(z * 10), k | (t.get('crossing') in ('zebra', 'uncontrolled', 'marked') or t.get('crossing:markings') in ('zebra', 'yes') or t.get('crossing_ref') == 'zebra') << 3)); src[k] = src.get(k, 0) + 1
def read(f):
    src = {}
    if f.endswith('.pbf'):
        import osmium
        N = {o.id: (o.location.lon, o.location.lat, dict(o.tags)) for o in osmium.FileProcessor(f, osmium.osm.NODE).with_filter(osmium.filter.KeyFilter('traffic_calming', 'crossing:raised', 'crossing')) if kind(dict(o.tags)) is not None}; good = set()
        for w in osmium.FileProcessor(f, osmium.osm.WAY).with_filter(osmium.filter.KeyFilter('highway')):      # only on a road, and not in a garage under the ground
            if w.tags['highway'] not in FOOT and not under(w.tags): good.update(n.ref for n in w.nodes if n.ref in N)
        for i in sorted(good): put(*N[i], src)
    elif f.endswith('.json'):
        L = json.load(open(f)); L = L.get('elements', []) if isinstance(L, dict) else []; at = {e['id']: e for e in L if e['type'] == 'node' and 'lat' in e}
        for e in L:
            t = e.get('tags') or {}
            if e['type'] == 'node' and 'lat' in e: put(e['lon'], e['lat'], t, src)
            elif e['type'] == 'way' and kind(t) is not None and e['nodes'][0] == e['nodes'][-1]: p = [at[i] for i in e['nodes'][1:] if i in at]; p and put(sum(q['lon'] for q in p) / len(p), sum(q['lat'] for q in p) / len(p), t, src)
    else:
        import pyarrow.parquet as pq
        for r in pq.read_table(f, columns=['bbox', 'source_tags']).to_pylist(): b = r['bbox']; put((b['xmin'] + b['xmax']) / 2, (b['ymin'] + b['ymax']) / 2, dict(r['source_tags'] or []), src)
    print(os.path.basename(f), {k: src.get(v, 0) for k, v in KIND.items() if v in src}, flush=True)
for a in sys.argv[1:]:
    for f in sorted(glob.glob(a + '/*') if os.path.isdir(a) else [a]): read(f)
np.array(sorted(rows), '<i4').tofile(f'{HERE}/../assets/bumps.bin'); print(len(rows), 'in all')
