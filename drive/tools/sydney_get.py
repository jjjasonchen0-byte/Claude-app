"""Greater Sydney, step 0: fetch what sydney_roads.py and sydney_tiles.py read -> <data folder>/{ov,osm,dem,air}      python3 sydney_get.py <data folder>
  Needs pyarrow, numpy, pyproj and curl; about 3 GB pass through, 600 MB stay. What is already there is not fetched again.
  Overture Maps (roads, buildings, land, water: (c) OpenStreetMap contributors, ODbL; places CDLA-Permissive-2.0), lane tags from OpenStreetMap's Overpass, 5 m lidar (c) Geoscience Australia CC BY 4.0.
  NSW Government aerial photos are only looked at, for the colour of roofs and ground and where trees stand; the pictures themselves go nowhere."""
import collections, concurrent.futures as cf, json, math, os, re, subprocess, sys, time, urllib.parse, urllib.request, zlib
import numpy as np, pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq
import places as P
OUT = sys.argv[1]; W, S, E, N = 150.86, -34.08, 151.33, -33.73; [os.makedirs(f'{OUT}/{d}', exist_ok=True) for d in ('ov', 'osm', 'dem', 'air')]

def again(f, *a, n=5):
    for k in range(n):
        try: return f(*a)
        except Exception as e:
            if k == n - 1: raise
            time.sleep(1 + 2 * k)

def overture(theme, typ, *cols):
    to = f'{OUT}/ov/{typ}.parquet'; folder = f'release/{P.RELEASE}/theme={theme}/type={typ}/'; files, tok = [], ''
    if os.path.exists(to): return
    while True:
        t = urllib.request.urlopen(f'{P.BUCKET}?list-type=2&prefix={folder}' + (f'&continuation-token={urllib.request.quote(tok, safe="")}' if tok else ''), timeout=40).read().decode()
        files += zip(re.findall(r'<Key>([^<]+\.parquet)', t), map(int, re.findall(r'<Size>(\d+)', t))); m = re.search(r'<NextContinuationToken>([^<]+)', t)
        if not m: break
        tok = m[1]
    def parts(file):
        m = pq.ParquetFile(P.Remote(*file)).metadata; at = {m.schema.column(i).path: i for i in range(m.num_columns)}; lim = lambda g, c: m.row_group(g).column(at['bbox.' + c]).statistics
        return [(file, g) for g in range(m.num_row_groups) if lim(g, 'xmin').min <= E and lim(g, 'xmax').max >= W and lim(g, 'ymin').min <= N and lim(g, 'ymax').max >= S]
    def read(j):
        t = pq.ParquetFile(P.Remote(*j[0])).read_row_group(j[1], columns=['bbox', *cols]); b = t['bbox'].combine_chunks(); q = lambda c: pc.struct_field(b, c)
        return t.filter(pc.and_(pc.and_(pc.greater_equal(q('xmax'), W), pc.less_equal(q('xmin'), E)), pc.and_(pc.greater_equal(q('ymax'), S), pc.less_equal(q('ymin'), N))))
    with cf.ThreadPoolExecutor(24) as ex: jobs = [j for r in ex.map(lambda f: again(parts, f), files) for j in r]
    with cf.ThreadPoolExecutor(6) as ex: T = pa.concat_tables(list(ex.map(lambda j: again(read, j), jobs)), promote_options='default')
    pq.write_table(T, to); print(typ, T.num_rows, flush=True)

HOSTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
def lanes():
    k = 0
    for a in range(3):
        for b in range(3):
            to = f'{OUT}/osm/l{a}{b}.json'; x, y = W + (E - W) * a / 3, S + (N - S) * b / 3
            while not os.path.exists(to) and k < 90:
                q = f'[out:json][timeout:60][bbox:{y:.4f},{x:.4f},{y + (N - S) / 3:.4f},{x + (E - W) / 3:.4f}];way[highway][lanes];out tags qt;'; h = HOSTS[k % 3]; k += 1
                try:
                    r = urllib.request.urlopen(urllib.request.Request(h, data=urllib.parse.urlencode({'data': q}).encode(), headers={'User-Agent': 'drive-map-builder/1.0'}), timeout=90).read()
                    if json.loads(r).get('elements'): open(to, 'wb').write(r)
                except Exception as e: print(h, repr(e)[:80], flush=True)
                time.sleep(12)

def roundabouts():
    to = f'{OUT}/osm/round.json'
    if os.path.exists(to): return
    q = f'[out:json][timeout:60][bbox:{S},{W},{N},{E}];way[highway][junction~"roundabout|circular"];out ids qt;'
    for h in HOSTS * 3:
        try: r = urllib.request.urlopen(urllib.request.Request(h, data=urllib.parse.urlencode({'data': q}).encode(), headers={'User-Agent': 'drive-map-builder/1.0'}), timeout=60).read(); break
        except OSError as e: print(h, repr(e)[:80], flush=True); time.sleep(6)
    json.dump([e['id'] for e in json.loads(r)['elements']], open(to, 'w'))

def terrain():
    # one zipped GeoTIFF of the whole zone: its tile table is at the front, and the tiles wanted are cut out as the stream goes by
    from pyproj import Transformer
    to = f'{OUT}/dem/dem.npz'; U = 'https://elevation-direct-downloads.s3-ap-southeast-2.amazonaws.com/5m-dem/national_utm_mosaics/nationalz56_ag.zip'; CH = 16 << 20; start = 68
    if os.path.exists(to): return
    def get(i):
        a = start + i * CH
        for k in range(6):
            d = subprocess.run(['curl', '-sS', '-m', '120', '-r', f'{a}-{a + CH - 1}', U], capture_output=True).stdout
            if len(d) == CH: return d
            time.sleep(1)
        raise SystemExit(f'terrain, piece {i}: {len(d)} bytes')
    head = zlib.decompressobj(-15).decompress(get(0), 30_000_000)
    NT = 1758939; off, cnt = np.frombuffer(head, '<u8', NT, 14071924), np.frombuffer(head, '<u8', NT, 412); t = Transformer.from_crs(4326, 28356, always_xy=True); p = [t.transform(x, y) for x in (150.85, 151.34) for y in (-34.09, -33.72)]
    e0, e1, n0, n1 = min(q[0] for q in p), max(q[0] for q in p), min(q[1] for q in p), max(q[1] for q in p); c0, c1, r0, r1 = int((e0 - 140270) / 640), int((e1 - 140270) / 640), int((7567775 - n1) / 640), int((7567775 - n0) / 640); w = (84747 + 127) // 128
    need = sorted((int(off[r * w + c]), r, c) for r in range(r0, r1 + 1) for c in range(c0, c1 + 1) if cnt[r * w + c]); lo, hi = need[0][0], need[-1][0] + 65536; A = np.full(((r1 - r0 + 1) * 128, (c1 - c0 + 1) * 128), np.nan, 'f4'); D = zlib.decompressobj(-15); pos, buf, b0, k = 0, bytearray(), lo, 0
    with cf.ThreadPoolExecutor(10) as ex:
        q = collections.deque(ex.submit(get, i) for i in range(12)); n = 12
        while pos < hi:
            d = q.popleft().result(); q.append(ex.submit(get, n)); n += 1
            while d and pos < hi:
                o = D.decompress(d, 64 << 20); d = D.unconsumed_tail
                if pos + len(o) > lo: buf += o[max(0, lo - pos):]
                pos += len(o)
                while k < len(need) and need[k][0] + 65536 <= b0 + len(buf): s, r, c = need[k]; A[(r - r0) * 128:(r - r0 + 1) * 128, (c - c0) * 128:(c - c0 + 1) * 128] = np.frombuffer(bytes(buf[s - b0:s - b0 + 65536]), '<f4').reshape(128, 128); k += 1
                cut = min((need[k][0] if k < len(need) else hi) - b0, len(buf))
                if cut > 32 << 20: del buf[:cut]; b0 += cut
        for f in q: f.cancel()
    np.savez(to, a=A, e0=140270 + c0 * 640, n1=7567775 - r0 * 640); print('terrain', A.shape, flush=True)

def photos():
    R, T, KX, KY, X, Z = 6378137, 2048, 92534.0, 110924.0, 151.2093, -33.8688; mx = lambda x: math.radians(X + x / KX) * R; my = lambda z: math.log(math.tan(math.pi / 4 + math.radians(Z - z / KY) / 2)) * R
    def one(k):
        i, j = k; to = f'{OUT}/air/{i}_{j}.jpg'
        if os.path.exists(to): return
        b = again(lambda: urllib.request.urlopen(f'https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Imagery/MapServer/export?bbox={mx(i * T)},{my((j + 1) * T)},{mx((i + 1) * T)},{my(j * T)}&bboxSR=3857&imageSR=3857&size={T},{T}&format=jpg&f=image', timeout=90).read())
        if b[:2] == b'\xff\xd8': open(to, 'wb').write(b)
    J = [(i, j) for j in range(math.floor((Z + 33.74) * KY / T), math.floor((Z + 34.07) * KY / T) + 1) for i in range(math.floor((150.87 - X) * KX / T), math.floor((151.32 - X) * KX / T) + 1)]
    with cf.ThreadPoolExecutor(6) as ex: list(ex.map(one, J))
    print('photos', len(os.listdir(f'{OUT}/air')), flush=True)

if __name__ == '__main__':
    G = ('geometry', 'subtype', 'class', 'names.primary')
    overture('transportation', 'segment', 'id', *G, 'subclass', 'connectors', 'road_flags', 'level_rules', 'speed_limits', 'access_restrictions', 'width_rules', 'routes', 'sources', 'rail_flags', 'road_surface')
    overture('buildings', 'building', 'id', *G, 'height', 'num_floors', 'level', 'is_underground', 'has_parts', 'roof_shape')
    for t in ('land_use', 'water', 'land'): overture('base', t, *G)
    overture('base', 'infrastructure', *G, 'source_tags'); overture('places', 'place', 'names.primary', 'basic_category', 'confidence', 'geometry', 'brand.names.primary')
    for t in ('division', 'division_area'): overture('divisions', t, *G)
    lanes(); roundabouts(); terrain(); photos()
