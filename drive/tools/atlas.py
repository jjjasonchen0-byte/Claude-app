"""The map screen of Greater Sydney:   python3 atlas.py <data folder> <out folder>      (after sydney_get.py; needs tippecanoe)

  atlas.pmtiles   streets, buildings, parks, water, names as vector tiles, zoom 8 to 15 (js/atlas.js draws them)
  atlas.bin       deflate-raw: [length][JSON: what can be searched for, street names][the road network for directions] (js/route.js reads it)
  Roads, buildings, land, water: (c) OpenStreetMap contributors, ODbL, by way of Overture Maps. Places: Overture Maps Foundation, CDLA-Permissive-2.0
"""
import json, os, re, shutil, subprocess, sys, tempfile, zlib
from collections import defaultdict
import numpy as np, shapely, pyarrow.parquet as pq
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
SRC, OUT = sys.argv[1:3]
import sydney_roads as R
from sydney_roads import AREA, KX, KY, LON0, LAT0, log
X0, Z0, X1, Z1 = AREA; BOX = shapely.box(LON0 + X0 / KX, LAT0 - Z1 / KY, LON0 + X1 / KX, LAT0 - Z0 / KY); GAME = shapely.box(X0 + 40, Z0 + 40, X1 - 40, Z1 - 40)
lonlat = lambda p: np.column_stack([LON0 + p[:, 0] / KX, LAT0 - p[:, 1] / KY]); xz = lambda g: shapely.transform(g, lambda c: np.column_stack([(c[:, 0] - LON0) * KX, (LAT0 - c[:, 1]) * KY]))
def table(f, *cols):
    t = pq.read_table(f'{SRC}/ov/{f}.parquet', columns=['geometry', 'subtype', 'class', 'names', *cols]); g = shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False)); hit = shapely.intersects(g, BOX)
    c = {k: np.array(t[k].to_pylist(), object)[hit] for k in ('subtype', 'class', *cols)}; c['name'] = np.array([(n or {}).get('primary') or '' for n in t['names'].to_pylist()], object)[hit]; return g[hit], c
tmp = tempfile.mkdtemp(); out = {z: open(f'{tmp}/{z}.geojsonl', 'w') for z in range(8, 16)}      # one file for each first zoom: tippecanoe 2.49 loses shapes that carry their own
def put(layer, geoms, props, zooms):
    for g, p, z in zip(shapely.to_geojson(shapely.set_precision(geoms, 1e-6, mode='pointwise')), props, zooms): out[z].write('{"type":"Feature","tippecanoe":{"layer":"%s"},"properties":%s,"geometry":%s}\n' % (layer, json.dumps(p, ensure_ascii=False), g))

# ------------------------------------------------------------------ the land, the water, the buildings
g, c = table('land_use'); K = dict(park='park', dog_park='park', grass='park', garden='park', recreation_ground='park', golf_course='park', fairway='pitch', green='pitch', tee='pitch', meadow='park', nature_reserve='wood', national_park='wood', protected_landscape_seascape='wood', species_management_area='wood', allotments='park', plant_nursery='park', flowerbed='park', traffic_island='park', zoo='park', water_park='park',
    pitch='pitch', track='pitch', playground='play', bunker='sand', cemetery='grave', grave_yard='grave', school='school', kindergarten='school', college='school', university='school', education='school', schoolyard='school', hospital='care', clinic='care', retail='shops', commercial='shops', industrial='works', works='works', railway='works', landfill='works', quarry='works', pedestrian='plaza', plaza='plaza', military='works', base='works', farmland='park', stadium='shops', construction='works', brownfield='works')
land = [(p, K[k], n) for p, k, n in zip(g, c['class'], c['name']) if k in K and shapely.get_type_id(p) in (3, 6)]; parks = [(xz(p), k, n) for p, k, n in land if n and k in ('park', 'wood', 'grave', 'pitch', 'school')]
g, c = table('land'); L = dict(wood='wood', forest='wood', scrub='wood', heath='wood', shrubbery='wood', wetland='wood', grass='park', grassland='park', beach='sand', sand='sand'); land += [(p, L[k], '') for p, k in zip(g, c['class']) if k in L and shapely.get_type_id(p) in (3, 6)]; beach = [(xz(p), n) for p, k, n in zip(g, c['class'], c['name']) if k == 'beach' and n]; peaks = [(p, n) for p, k, n in zip(g, c['class'], c['name']) if k == 'peak' and n]
size = shapely.area(np.array([p for p, _, _ in land], object)) * KX * KY; put('land', np.array([p for p, _, _ in land], object), [{'k': k} for _, k, _ in land], [8 if a > 8e5 else 10 if a > 1.2e5 else 12 if a > 1.5e4 else 14 for a in size]); log('land', len(land))
g, c = table('water'); area = np.isin(shapely.get_type_id(g), (3, 6)); a = shapely.area(g) * KX * KY; ok = area & (c['class'] != 'swimming_pool'); put('water', g[ok], [{}] * ok.sum(), [8 if v > 2e5 else 11 if v > 2e4 else 13 for v in a[ok]]); ok = area & ~ok; put('water', g[ok], [{'pool': 1}] * ok.sum(), [15] * ok.sum()); ok = np.isin(shapely.get_type_id(g), (1, 5)) & np.isin(c['class'], ('stream', 'river', 'canal')); put('stream', g[ok], [{}] * ok.sum(), [13] * ok.sum()); wet = [(p, n, k) for p, n, k in zip(g, c['name'], c['class']) if n and k in ('bay', 'river', 'lake', 'reservoir', 'lagoon', 'cape')]
g, c = table('building', 'height', 'num_floors'); a = shapely.area(g) * KX * KY; h = [v or (f or (1.3 if s < 420 else 2)) * 3.3 for v, f, s in zip(c['height'], c['num_floors'], a)]; put('build', g, [{'h': round(v, 1)} for v in h], [14 if s > 600 or v > 14 else 15 for s, v in zip(a, h)]); log('buildings', len(g))
g, c = table('infrastructure'); ok = np.isin(c['class'], ('runway', 'taxiway')); put('air', g[ok], [{'k': k} for k in c['class'][ok]], [10] * ok.sum()); ok = (c['class'] == 'pier') & np.isin(shapely.get_type_id(g), (3, 6)); put('land', g[ok], [{'k': 'pier'}] * ok.sum(), [13] * ok.sum()); stops = [(xz(p).centroid, k, n) for p, k, n in zip(g, c['class'], c['name']) if n and k in ('railway_station', 'subway_station', 'ferry_terminal', 'viewpoint')]

# ------------------------------------------------------------------ streets: those of one name and kind are joined, so that their names have room
pieces, names = R.segments(under=True); names = list(names); by = defaultdict(list)
for q, a, _ in pieces: by[(a[0], names[a[4]], a[5], int(a[2] == 0))].append(shapely.LineString(lonlat(q)))
join = lambda l: [p for p in shapely.get_parts(shapely.line_merge(shapely.MultiLineString(l)))]; first = [8, 10, 9, 11, 9, 11, 10, 12, 11, 12, 12, 12, 13]; rows = [(p, {'c': k, **({'n': n} if n else {}), **({'b': b} if b else {}), **({'o': 1} if o else {})}, first[k]) for (k, n, b, o), l in by.items() for p in join(l)]; put('road', *zip(*rows)); log('streets', len(rows))
g, c = table('segment', 'subclass', 'road_flags', 'rail_flags', 'routes'); by = defaultdict(list); W = {'footway', 'path', 'cycleway', 'steps', 'pedestrian', 'track'}
for p, t, k, s, f, r in zip(g, c['subtype'], c['class'], c['subclass'], c['road_flags'], c['rail_flags']):
    fl = {v for q in (f or r or []) for v in q['values'] or []}
    if t == 'rail': by['tram' if k in ('light_rail', 'tram', 'monorail') else 'metro' if k == 'subway' else 'rail', int('is_tunnel' in fl)].append(p)
    elif t == 'road' and k in W and s not in ('sidewalk', 'crosswalk') and not fl & {'is_tunnel', 'is_indoor'}: by['steps' if k == 'steps' else 'mall' if k == 'pedestrian' else 'path', 0].append(p)
    elif t == 'road' and k == 'service' and not fl & {'is_tunnel', 'is_indoor'}: by['service', 0].append(p)
    elif t == 'water': by['ferry', 0].append(p)
for (k, u), l in by.items(): p = join(l); put('line', p, [{'k': k, **({'b': 2} if u else {})}] * len(p), [{'rail': 9, 'metro': 10, 'tram': 12, 'ferry': 11}.get(k, 14)] * len(p))

by = defaultdict(list)
for p, r in zip(g, c['routes']):
    for q in r or []:
        if q['network'] == 'AU:NSW' and q['ref']: by[q['ref']].append(p)
for k, l in by.items(): p = join(l); put('ref', p, [{'n': k}] * len(p), [9 if k[0] == 'M' else 11] * len(p))

# ------------------------------------------------------------------ names: suburbs, and the places people look for
BIG = {'Sydney': 0, 'Parramatta': 0, 'Chatswood': 1, 'Blacktown': 1, 'Bankstown': 1, 'Liverpool': 1, 'Hurstville': 1, 'Sutherland': 1, 'Manly': 1, 'Bondi Beach': 1, 'Cronulla': 1, 'North Sydney': 1, 'Ryde': 2, 'Epping': 2, 'Dee Why': 2, 'Macquarie Park': 2, 'Burwood': 2, 'Newtown': 2, 'Fairfield': 2, 'Miranda': 2, 'Bondi Junction': 2, 'Sydney Olympic Park': 2, 'Mosman': 2, 'Mascot': 2, 'Auburn': 2, 'Strathfield': 2, 'Marrickville': 2, 'Castle Hill': 2, 'Hornsby': 2, 'Maroubra': 2, 'Coogee': 2, 'Merrylands': 2, 'Kogarah': 2}
t = pq.read_table(f'{SRC}/ov/division_area.parquet', columns=['geometry', 'subtype', 'names']); SUB = [(n['primary'], xz(shapely.from_wkb(w))) for w, s, n in zip(t['geometry'].to_pylist(), t['subtype'].to_pylist(), t['names'].to_pylist()) if s in ('macrohood', 'locality') and n and n['primary']]
t = pq.read_table(f'{SRC}/ov/division.parquet', columns=['geometry', 'subtype', 'names']); MID = {n['primary']: xz(shapely.from_wkb(w)) for w, s, n in zip(t['geometry'].to_pylist(), t['subtype'].to_pylist(), t['names'].to_pylist()) if s in ('macrohood', 'locality') and n}
SUB = [(n, p, MID.get(n) if n in MID and MID[n].distance(p) < 200 else p.representative_point()) for n, p in SUB if p.intersects(GAME)]; SUB = [s for s in SUB if s[2].within(GAME)]; tree = shapely.STRtree([p for _, p, _ in SUB])
def where(pts):
    pts = np.array(pts, object); a, b = tree.query(pts, predicate='within'); o = np.full(len(pts), -1); far = np.array([SUB[j][1].area for j in range(len(SUB))]); s = np.argsort(-far[b]); o[a[s]] = b[s]; m = np.nonzero(o < 0)[0]
    if len(m): i, j = tree.query_nearest(pts[m], all_matches=False); o[m[i]] = j
    return o
KIND = dict(restaurant='food', casual_eatery='food', fast_food_restaurant='food', food_court='food', cafe='cafe', coffee_shop='cafe', non_alcoholic_beverage_venue='cafe', smoothie_juice_bar='cafe', bar='bar', brewery='bar', dance_club='bar', shopping='shop', fashion_and_apparel_store='shop', electronics_store='shop', department_store='shop', sporting_goods_store='shop', hardware_home_and_garden_store='shop', books_music_and_video_store='shop', toys_and_games_store='shop', discount_store='shop', flowers_and_gifts_store='shop', second_hand_store='shop', shopping_mall='mall', food_and_beverage_store='market', warehouse_club_store='market', convenience_store='market', farmers_market='market', superstore='market', gas_station='fuel', fueling_station='fuel', ev_charging_station='charge', pharmacy_and_drug_store='care', hospital='hospital', emergency_department='hospital', health_care='care', emergency_or_urgent_care_facility='care', bank_or_credit_union='bank', post_office='bank',
    college_university='school', elementary_school='school', high_school='school', place_of_learning='school', library='library', hotel='hotel', resort='hotel', bed_and_breakfast='hotel', campground='hotel', beach='beach', museum='sight', art_gallery='sight', historic_site='sight', monument='sight', lighthouse='sight', zoo='sight', aquarium='sight', amusement_park='sight', casino='sight', cultural_center='sight', public_plaza='sight', theatre_venue='stage', movie_theater='stage', performing_arts_venue='stage', music_venue='stage', stadium_arena='sport', sport_or_fitness_facility='sport', gym='sport', golf_course='sport', swimming_pool='sport', skate_park='sport', christian_place_of_worship='faith', muslim_place_of_worship='faith', buddhist_place_of_worship='faith', hindu_place_of_worship='faith', jewish_place_of_worship='faith', police_station='civic', fire_station='civic', courthouse='civic', embassy='civic', airport='airport', marina='sight', train_station='', park='', playground='')
RANK = dict(airport=0, hospital=1, mall=1, sight=2, sport=2, stage=2, school=3, hotel=3, library=3, market=3, fuel=3, charge=4, civic=3, bank=4, beach=1, bar=4, cafe=4, food=4, shop=4, care=4, faith=4)
# kinds that are often given wrongly: the name has to agree
SURE = dict(fuel=r'\bbp\b|shell|caltex|ampol|7.?eleven|coles express|reddy|united|metro|mobil|budget|speedway|liberty|costco|petrol|fuel|service station|\beg\b', hospital='hospital', airport='airport', beach='beach', school='school|college|universit|academy|tafe|institut|campus|grammar|unsw|uts', hotel=r'hotel|motel|inn\b|hostel|apartment|suites|resort|lodge|b&b|hilton|marriott|novotel|ibis|mercure|quest|hyatt|sheraton|westin|sofitel|rydges|meriton|pullman|backpackers|yha|adina|travelodge|intercontinental|holiday|four seasons|shangri|langham|vibe|ovolo', mall=r'westfield|shopping|centre|plaza|mall|arcade|market|square|village|galleries|building|world', library='librar', park=r'park|reserve|garden|oval')
t = pq.read_table(f'{SRC}/ov/place.parquet', columns=['names', 'basic_category', 'confidence', 'geometry', 'brand']); P = []
for n, k, s, w, b in zip(*[t[c].to_pylist() for c in t.column_names]):
    kind = KIND.get(k); n = (n or {}).get('primary')
    if not kind or not n or not (2 < len(n) < 44) or (s or 0) < (.77 if RANK[kind] < 4 else .85): continue
    if kind in SURE and not re.search(SURE[kind], n, re.I): continue
    r = RANK[kind] + (0 if s > .95 else 1); r = min(r, 3) if ((b or {}).get('names') or {}).get('primary') else r; P.append((n, kind, r, shapely.from_wkb(w), s))
Q = xz(np.array([p[3] for p in P], object)); P = [(n, k, r, q, s) for (n, k, r, _, s), q in zip(P, Q)]
P += [(n if k != 'railway_station' and k != 'subway_station' or 'tation' in n else n + ' Station', {'ferry_terminal': 'ferry', 'viewpoint': 'sight'}.get(k, 'station'), {'railway_station': 0, 'subway_station': 0}.get(k, 3), q, 2) for q, k, n in stops]
P += [(n, 'school' if k == 'school' else 'park', min(4, (0 if q.area > 4e5 else 1 if q.area > 8e4 else 2 if q.area > 1.5e4 else 3) + (k == 'school')), q.representative_point(), 2) for q, k, n in parks if k != 'pitch'] + [(n, 'beach', 1, q.representative_point(), 2) for q, n in beach]
P = [p for p in P if p[3].within(GAME)]; P.sort(key=lambda p: (-p[4], p[2])); seen, keep = defaultdict(list), []      # what is on the map twice is shown once
for p in P:
    k = p[0].lower().replace("'", '').replace('’', ''); x, z = p[3].x, p[3].y
    if any(np.hypot(x - a, z - b) < 260 for a, b in seen[k]): continue
    seen[k].append((x, z)); keep.append(p)
P = keep; back = lambda q: shapely.points(lonlat(shapely.get_coordinates(np.array(q, object)))); z_ = [11, 12, 13, 14, 15, 15]
put('poi', back([p[3] for p in P]), [{'n': n, 'k': k, 'r': r} for n, k, r, _, _ in P], [z_[p[2]] for p in P]); put('place', back([m for _, _, m in SUB]), [{'n': n, 'r': BIG.get(n, 3)} for n, _, _ in SUB], [[8, 9, 10, 11][BIG.get(n, 3)] for n, _, _ in SUB])
wet = [(g_.representative_point() if shapely.get_type_id(g_) not in (0, 1) else g_ if shapely.get_type_id(g_) == 0 else g_.interpolate(.5, normalized=True), n) for g_, n, k in wet if k != 'cape']; put('sea', np.array([p for p, _ in wet], object), [{'n': n} for _, n in wet], [11] * len(wet)); [f.close() for f in out.values()]; log('places', len(P), 'suburbs', len(SUB))
run = [subprocess.Popen(['tippecanoe', '-q', '-f', '-o', f'{tmp}/{z}.pmtiles', f'-Z{z}', '-z15', '-r1', '-S', '3', '--no-feature-limit', '--no-tile-size-limit', '--no-tile-stats', *(['--no-tiny-polygon-reduction'] if z > 13 else []), f'{tmp}/{z}.geojsonl'], env={**os.environ, 'TIPPECANOE_MAX_THREADS': '1'}) for z in out]
assert not any([p.wait() for p in run]); subprocess.run(['tile-join', '-q', '-f', '-pk', '-n', 'Sydney', '-o', f'{OUT}/atlas.pmtiles', *(f'{tmp}/{z}.pmtiles' for z in out)], check=True); log('tiles', os.path.getsize(f'{OUT}/atlas.pmtiles')); shutil.rmtree(tmp)

# ------------------------------------------------------------------ the road network: what can be driven, in one connected whole; roads only pass through a node with two ends
key = lambda p: (round(p[0] * 10), round(p[1] * 10)); E = [(np.round(q, 1), a) for q, a, _ in pieces if a[5] < 2 and X0 + 30 < q[:, 0].min() and q[:, 0].max() < X1 - 30 and Z0 + 30 < q[:, 1].min() and q[:, 1].max() < Z1 - 30]
ids = {}; n = lambda p: ids.setdefault(key(p), len(ids)); A = np.array([(n(q[0]), n(q[-1]), a[2] == 0) for q, a in E]); two = A[:, 2] == 0; u, v = np.r_[A[:, 0], A[two, 1]], np.r_[A[:, 1], A[two, 0]]; _, lab = connected_components(coo_matrix((np.ones(len(u)), (u, v)), shape=(len(ids),) * 2), connection='strong'); main = np.bincount(lab).argmax(); E = [e for e, (a, b, _) in zip(E, A) if lab[a] == main and lab[b] == main]; log('network', len(E), 'of', len(A))
at = defaultdict(list); L = [[q, a] for q, a in E]; [at[key(q[e])].append((i, e)) for i, (q, a) in enumerate(L) for e in (0, -1)]; dead = set()
for k in list(at):
    e = at[k]
    if len(e) != 2: continue
    (i, a), (j, b) = e
    if i == j or L[i][1] != L[j][1] or a == b and L[i][1][2] == 0 or key(L[i][0][0]) == key(L[i][0][-1]): continue
    qi, qj = L[i][0] if a else L[i][0][::-1], L[j][0] if not b else L[j][0][::-1]
    if L[i][1][2] == 0 and a == 0: qi, qj = L[j][0], L[i][0]
    if key(qi[0]) == key(qj[-1]): continue
    L[i][0] = np.vstack([qi, qj[1:]]); dead.add(j); at[k] = []
    for m in {key(qi[0]), key(qj[-1])}: at[m] = [x for x in at[m] if x[0] not in (i, j)]
    at[key(qi[0])].append((i, 0)); at[key(qj[-1])].append((i, -1))
E = [e for i, e in enumerate(L) if i not in dead]; sg = [xz(shapely.from_wkb(w)) for w in pq.read_table(f'{SRC}/ov/infrastructure.parquet', filters=[('class', '=', 'traffic_signals')], columns=['geometry'])['geometry'].to_pylist()]; lit = shapely.STRtree(sg)
nodes = sorted({key(q[e]) for q, _ in E for e in (0, -1)}, key=lambda k: (k[0] // 5120, k[1] // 5120, k)); ids = {k: i for i, k in enumerate(nodes)}; N = np.array(nodes, np.int32); E.sort(key=lambda e: ids[key(e[0][0])]); red = np.zeros(len(N), np.uint8); red[np.unique(lit.query(shapely.points(N / 10.), predicate='dwithin', distance=22)[0])] = 1
used = sorted({a[4] for _, a in E}, key=lambda i: names[i]); nm = {o: i for i, o in enumerate(used)}; S_ = [np.round(shapely.get_coordinates(shapely.LineString(q).simplify(.6)) * 10).astype(np.int32) for q, _ in E]; length = [np.hypot(*np.diff(q, axis=0).T).sum() for q, _ in E]
part = [('x', np.diff(N[:, 0], prepend=0).astype('<i4')), ('z', np.diff(N[:, 1], prepend=0).astype('<i4')), ('red', red), ('a', np.diff([ids[key(q[0])] for q, _ in E], prepend=0).astype('<i4')), ('b', np.array([ids[key(q[-1])] - ids[key(q[0])] for q, _ in E], '<i4')), ('len', np.round(np.array(length) * 10).astype('<u4')), ('name', np.array([nm[a[4]] for _, a in E], '<u2')), ('cls', np.array([a[0] for _, a in E], 'u1')), ('v', np.array([min(a[3], 255) for _, a in E], 'u1')), ('flag', np.array([(a[2] == 0) | (a[5] & 1) << 1 | a[6] << 2 for _, a in E], 'u1')), ('n', np.array([len(s) - 2 for s in S_], '<u2')), ('p', np.concatenate([np.diff(s, axis=0)[:-1].ravel() for s in S_]).astype('<i2'))]
assert max(abs(np.diff(s, axis=0)[:-1]).max(initial=0) for s in S_) < 32768

# ------------------------------------------------------------------ what can be searched for: suburbs, streets (once for each suburb they are in), places
by = defaultdict(list); mids = where([shapely.LineString(q).interpolate(.5, normalized=True) for q, _ in E])
for (q, a), s, l in zip(E, mids, length):
    if names[a[4]]: by[names[a[4]], s].append((l, q, a[0]))
rows = [(n, -1, 'suburb', BIG.get(n, 3), m.x, m.y) for n, _, m in SUB]
for (n, s), l in by.items(): q = max(l, key=lambda v: v[0])[1]; m = shapely.LineString(q).interpolate(.5, normalized=True); rows.append((n, int(s), 'street', min(v[2] for v in l) // 2, m.x, m.y))
rows += [(n, int(s), k, r, q.x, q.y) for (n, k, r, q, _), s in zip(P, where([p[3] for p in P]))]; kinds = sorted({r[2] for r in rows})
J = {'names': [names[i] for i in used], 'kinds': kinds, 'find': [[r[0] for r in rows], [r[1] for r in rows], [kinds.index(r[2]) for r in rows], [r[3] for r in rows], [round(r[4]) for r in rows], [round(r[5]) for r in rows]], 'part': [[k, a.dtype.str[1:], len(a)] for k, a in part]}
j = json.dumps(J, ensure_ascii=False, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); raw = len(j).to_bytes(4, 'little') + j
for _, a in part: raw += a.tobytes(); raw += b'\0' * (-len(raw) % 4)
z = zlib.compressobj(9, zlib.DEFLATED, -15); z = z.compress(raw) + z.flush(); open(f'{OUT}/atlas.bin', 'wb').write(z); log('search and roads', len(rows), 'entries', len(E), 'roads', len(N), 'junctions', len(z), 'bytes')
