"""What stands at street level: for every wall that faces a street, the shops, lobbies, arcades, garage doors and plain wall along it, in order.

Shops come from OpenStreetMap (ODbL), then gaps are filled from Overture Maps places (CDLA-Permissive-2.0, fetched by places.py), whose street address says
which side of a building they are on. Doors, arcades and car park entries come from OpenStreetMap. What is left is filled by what the building is used for.
Run by city.py. Returns names, brands (background and letter colours) and walls [building, corner, awning, units in one flat list]; a unit is seven numbers:
from dm, to dm, kind, door dm or -1, name, brand, tables outside. A wall that is there twice has no units and names the building and corner that has them.
"""
import json, math, re, hashlib
from collections import defaultdict, Counter
import numpy as np
import shapely
from shapely.geometry import LineString, Point
from shapely.strtree import STRtree

# the kinds js/fronts.js can draw
PLAIN, SHOP, CAFE, PUB, GROCER, BANK, LOBBY, SALON, HOTEL, GEMS, BOOKS, CLINIC, GARAGE, HOME, ARCADE, STONE, FASTFOOD, GOODS = range(18)
WIDTH = {SHOP: 7.5, CAFE: 6, PUB: 12, GROCER: 8, BANK: 10, LOBBY: 9, SALON: 5, HOTEL: 12, GEMS: 6, BOOKS: 6.5, CLINIC: 6, ARCADE: 4.5, FASTFOOD: 7, GOODS: 7}
OSM_KIND = {
    CAFE: 'cafe restaurant coffee tea ice_cream pastry bakery confectionery chocolate food_court deli', FASTFOOD: 'fast_food', PUB: 'pub bar nightclub biergarten casino', BANK: 'bank bureau_de_change',
    GROCER: 'supermarket convenience pharmacy chemist alcohol wine greengrocer butcher seafood variety_store tobacco newsagent kiosk health_food nutrition_supplements e-cigarette spices beverages', BOOKS: 'books antiques art music second_hand charity stationery library games collector comics public_bookcase_',
    SALON: 'hairdresser beauty massage tattoo cosmetics_ nails', GEMS: 'jewelry watches', HOTEL: 'hotel hostel motel', CLINIC: 'optician laundry dry_cleaning travel_agency copyshop clinic dentist doctors medical_supply hearing_aids post_office estate_agent ticket employment_agency money_lender',
    GOODS: 'electronics mobile_phone computer gift toys sports furniture houseware hardware doityourself outdoor camera hifi video_games bicycle florist pet kitchen bed carpet lighting interior_decoration craft party photo bag leather perfumery cosmetics frame electrical appliance vacuum_cleaner telecommunication',
    STONE: 'theatre museum gallery cinema attraction arts_centre place_of_worship townhall courthouse library_'}
OSM_KIND = {w: k for k, s in OSM_KIND.items() for w in s.split()}
OVT_KIND = {
    CAFE: 'restaurant casual_eatery cafe coffee_shop smoothie_juice_bar non_alcoholic_beverage_venue', FASTFOOD: 'fast_food_restaurant', PUB: 'bar lounge dance_club nightlife_venue', BANK: 'bank_or_credit_union',
    SHOP: 'fashion_and_apparel_store department_store second_hand_store', GOODS: 'sporting_goods_store electronics_store toys_and_games_store flowers_and_gifts_store hardware_home_and_garden_store specialty_store discount_store animal_and_pet_store personal_care_and_beauty_store',
    GROCER: 'food_and_beverage_store convenience_store pharmacy_and_drug_store', BOOKS: 'books_music_and_video_store arts_crafts_and_hobby_store art_gallery', SALON: 'personal_or_beauty_service', HOTEL: 'hotel', CLINIC: 'laundry_service vision_or_eye_care_clinic'}
OVT_KIND = {w: k for k, s in OVT_KIND.items() for w in s.split()}
# what a chain's sign looks like: background, letters. A name in its own colours, no logos
BRANDS = [(re.compile(k, re.I), v) for k, v in {
    r'^7-?eleven': (0xf4f4f0, 0x12774a), r'^commonwealth bank|^commbank': (0xffcc00, 0x1a1a1a), r'^westpac': (0xd5002b, 0xffffff), r'^nab\b|national australia': (0x101010, 0xe02020), r'^anz\b': (0x00629b, 0xffffff), r'^st\.? george': (0xc8102e, 0xffffff), r'^hsbc': (0xf6f6f6, 0xdb0011),
    r'^ing\b': (0xff6200, 0xffffff), r'^bankwest': (0xe07818, 0xffffff), r'^macquarie': (0x101010, 0xf0f0f0), r'^bendigo': (0x981d35, 0xffffff), r'^woolworths': (0xf4f4f0, 0x178841), r'^coles': (0xe01a22, 0xffffff), r'^aldi': (0x001e5f, 0xffffff), r'^iga\b': (0xd8232a, 0xffffff),
    r'^mcdonald': (0xb5121b, 0xffc72c), r'^kfc': (0xc4122f, 0xffffff), r'^hungry jack': (0xd62300, 0xffc72c), r'^subway': (0x005c35, 0xffc600), r'^domino': (0x006491, 0xffffff), r'^guzman|^gyg': (0xffd200, 0x101010), r'^oporto': (0xe8481c, 0xffffff), r'^nando': (0x111111, 0xe1251b), r'^grill.?d': (0x2b2b2b, 0xf2ede0),
    r'^starbucks': (0x00573d, 0xffffff), r'^gloria jean': (0x3a2418, 0xe8d8b0), r'^boost': (0x7ab800, 0xffffff), r'^gong cha': (0xa6192e, 0xffffff), r'^chatime': (0x582c83, 0xffffff), r'^sushi hub': (0xc8102e, 0xffffff), r'^zambrero': (0x2c2a29, 0xe35205), r'^mad mex': (0x111111, 0xe4002b), r'^krispy': (0xf5f5f0, 0x00693c),
    r'^chemist warehouse': (0xffe000, 0xd71920), r'^priceline': (0xe6007e, 0xffffff), r'^terry white|^terrywhite': (0xf5f5f5, 0x00788a), r'^blooms': (0x0b7a4b, 0xffffff), r'^telstra': (0xf5f5f5, 0x0d54ff), r'^optus': (0x00a4a6, 0xffde00), r'^vodafone': (0xe60000, 0xffffff), r'^jb hi': (0xffec00, 0x111111), r'^officeworks': (0x0055a4, 0xffffff),
    r'^apple': (0xd8d9da, 0x2a2a2a), r'^h&m': (0xf4f4f4, 0xcc071e), r'^zara': (0xf4f4f4, 0x111111), r'^uniqlo': (0xf4f4f4, 0xe60012), r'^cotton on': (0x111111, 0xffffff), r'^kmart': (0xf4f4f4, 0xe0202a), r'^target': (0xf4f4f4, 0xcc0000), r'^david jones': (0x111111, 0xffffff), r'^myer': (0x111111, 0xffffff), r'^rebel': (0x111111, 0xffffff),
    r'^dymocks': (0x111111, 0xe4002b), r'^bws': (0xf07d00, 0xffffff), r'^dan murphy': (0x0a5c36, 0xffffff), r'^liquorland': (0xd7182a, 0xffffff), r'^ezymart|^ezy mart': (0xe2231a, 0xffffff), r'^city convenience': (0x1b4f9c, 0xffffff), r'^flight centre': (0xe31837, 0xffffff), r'^lebara|^amaysim': (0xe35205, 0xffffff),
    r'^specsavers': (0x00843d, 0xffffff), r'^opsm': (0x1b365d, 0xffffff), r'^sephora': (0x111111, 0xffffff), r'^mecca': (0xf4f0ea, 0x111111), r'^lush': (0x111111, 0xffffff), r'^aesop': (0xe8e2d2, 0x3a352c), r'^lego': (0xffd500, 0xd01012), r'^daiso': (0xe5007f, 0xffffff), r'^miniso': (0xe60012, 0xffffff), r'^australia post': (0xdc1928, 0xffffff),
    r'^ibis': (0xb71c1c, 0xffffff), r'^travelodge': (0x0b3c7d, 0xffffff), r'^anytime fitness': (0x6b3fa0, 0xffffff), r'^fitness first': (0x111111, 0xe2001a)}.items()]
QUIET = re.compile(r'^(Martin Place|Macquarie Street|Hickson Road|Barangaroo Avenue|Wulugul Walk|Cahill Expressway|Art Gallery Road|St Marys Road|College Street|Hospital Road|Shakespeare Place|Bridge Street|Loftus Street|Young Street|Phillip Street|Bent Street|Spring Street|O.Connell Street|Farrer Place|Chifley Square|Broadway Bus.*|Upper Fort Street|Lower Fort Street|Argyle Place)$')   # streets without awnings
STREET = {'st': 'street', 'str': 'street', 'rd': 'road', 'ave': 'avenue', 'av': 'avenue', 'ln': 'lane', 'pl': 'place', 'hwy': 'highway', 'sq': 'square', 'pde': 'parade', 'tce': 'terrace', 'cres': 'crescent', 'ct': 'court', 'dr': 'drive', 'esp': 'esplanade', 'qy': 'quay', 'bvd': 'boulevard', 'cct': 'circuit'}
UP = re.compile(r'\b(?:level|lvl|floor|fl|suite|ste|office|room|l)\.?\s*(\d+)|\b(\d+)(?:st|nd|rd|th)\s+(?:floor|level)|\b(first|second|third|fourth|upper|basement|lower ground|lg|mezzanine)\b|^\s*(\d{3,})\s*/', re.I)
low = lambda s: re.sub(r'[^a-z0-9]', '', re.sub(r"\b(the|pty|ltd|sydney|cbd|australia|cafe|restaurant|bar|hotel|store|shop|pharmacy)\b", '', re.sub(r"['’&]", '', s.lower())))
def h01(*k): return int(hashlib.md5(repr(k).encode()).hexdigest()[:8], 16) / 2**32
def road_of(address):
    """'Shop 9/1 Little Pier St' -> 'little pier street'"""
    m = re.findall(r"\d+[a-z]?\s+((?:[A-Za-z'’.]+\s+){1,3}?)(" + '|'.join([*STREET, *STREET.values()]) + r')\b', address or '', re.I)
    return (m[-1][0].strip() + ' ' + STREET.get(m[-1][1].lower(), m[-1][1].lower())).lower() if m else None
def clean(n):
    n = re.sub(r'\s+', ' ', re.sub(r'[^\x20-\u024f’–]', '', re.split(r'\s+[|–—]\s+|\s+-\s+|\s*\(', n)[0])).strip()
    for _ in range(2): n = re.sub(r'(?<=\w\w)[ ,@]+(at |in )?(Westfield|Sydney|Sydney CBD|CBD|QVB|George St(reet)?|Pitt St(reet)?( Mall)?|Barangaroo|The Rocks|Darling (Harbour|Square|Quarter)|Circular Quay|Haymarket|Chinatown|Surry Hills|Darlinghurst|Pyrmont|Martin Place|World Square|Town Hall|Wynyard|Australia|NSW|Pty Ltd|Level \d+)$', '', n, flags=re.I)
    return '' if not re.search(r'[^\W\d]{2}|\w&\w|^\d\w', n) or re.fullmatch(r'(\d.*\s)?[\w .’\']*\b(street|st|sydney|sydney city|road|cbd)', n, re.I) else n      # an address is not a name

def shops(osm, ovt, xy, num):
    """[(x, z, name, kind, rank, road, whole building or None, seats outside)]; rank 0 is the surest"""
    out = []
    for e in osm:
        t = e.get('tags', {}); c = e.get('center', e)
        if 'lat' not in c or num(t.get('level'), 0) not in (0, None) or t.get('indoor') == 'yes' or t.get('location') == 'underground': continue
        n = clean(t['name:en'] if re.search(r'[^\x00-\u024f]', t['name']) and t.get('name:en') else t['name']); v = t.get('shop') or t.get('amenity') or t.get('tourism')
        if v in ('mall', 'attraction', 'public_bookcase', 'artwork', 'car', 'storage_rental') and v != 'mall': continue
        out.append((*xy(c['lon'], c['lat']), n if 1 < len(n) < 30 else '', SHOP if v == 'mall' else OSM_KIND.get(v, SHOP), 0, (t.get('addr:street') or '').lower() or None, e['id'] if e['type'] != 'node' and 'building' in t else None, t.get('outdoor_seating') in ('yes', 'sidewalk', 'pedestrian_zone', 'garden')))
    seen = defaultdict(list)
    for s in out: seen[low(s[2])[:4]].append(s)
    kept = Counter()
    for e in sorted(ovt, key=lambda e: -e['confidence']):
        k = OVT_KIND.get(e.get('basic_category')); a = ((e.get('addresses') or [{}])[0] or {}).get('freeform') or ''; m = UP.search(a); shop = re.search(r'\bshops?\b|\bground\b|\bG\d+\b', a, re.I)
        if k is None or e['confidence'] < (.9 if k in (SALON, SHOP, GOODS) and not shop else .8) or (e.get('operating_status') or 'open') != 'open' or (m and not re.search(r'\bground\b', a, re.I)): continue
        if k in (SALON, SHOP, GOODS, BOOKS) and not shop and not e.get('brand') and re.search(r'clinic|cosmetic|studio|laser|skin|bridal|tailor|online|design|wholesale|import|consult|group|agency', e['names']['primary'], re.I): continue
        if (r := re.search(r'\bshops?\s*(\d+)', a, re.I)) and int(r[1]) > 1000: continue        # upper floors of the big centres are numbered in thousands
        n = clean(e['names']['primary']); b = e['bbox']; x, z = xy(b['xmin'], b['ymin']); key = low(n)
        if not 1 < len(n) < 30 or any(math.dist(s[:2], (x, z)) < 110 and (low(s[2]).startswith(key) or key.startswith(low(s[2]))) for s in seen[key[:4]]): continue
        if re.search(r'jewel|diamond|watches|\bopals?\b', n, re.I): k = GEMS
        s = (x, z, n, k, 1 if e.get('brand') or shop else 2, road_of(a), None, False); seen[key[:4]].append(s); out.append(s); kept[k] += 1
    return out

def build(p, g):
    """p: saved Overpass answer with the shops, places file. g: walls, facts about each building, roads and helpers from city.py"""
    xy, hgt, num, log, walls, info, mall, surf = (g[k] for k in ('xy', 'hgt', 'num', 'log', 'walls', 'info', 'mall', 'surf'))
    pois = shops(json.load(open(p[0]))['elements'], json.load(open(p[1])), xy, num); log('shops', len(pois), 'from the map', sum(s[4] == 0 for s in pois))
    solid = STRtree(g['solid']); lines = [LineString(r[1]) if not isinstance(r[1], LineString) else r[1] for r in g['roads']]; rt = STRtree(lines); near = surf.buffer(9); shapely.prepare(near); shapely.prepare(mall)
    # --- which walls face a street, and which street
    F = []
    for w, (q, r, i, st, h, k) in enumerate(walls):
        l = math.dist(q, r); nx, nz = (r[1] - q[1]) / l, -(r[0] - q[0]) / l; m = ((q[0] + r[0]) / 2, (q[1] + r[1]) / 2)
        if l < .9 or len(solid.query(Point(m[0] + nx * 1.2, m[1] + nz * 1.2), predicate='within')): continue
        best = None
        for s in (.5, .15, .85):
            a = (q[0] + (r[0] - q[0]) * s, q[1] + (r[1] - q[1]) * s); ray = LineString([(a[0] + nx * .5, a[1] + nz * .5), (a[0] + nx * 34, a[1] + nz * 34)]); wall = min((g['solid'][j].distance(Point(a)) for j in solid.query(ray, predicate='intersects') if g['solid'][j].distance(Point(a)) > .4), default=99)
            for j in rt.query(ray, predicate='intersects'):
                d = Point(a).distance(ray.intersection(lines[j]))
                if d < wall + .5 and (best is None or (d + 12 * (g['roads'][j][2] == 'service')) < best[0]): best = (d + 12 * (g['roads'][j][2] == 'service'), j)
        open_ = shapely.contains_xy(near, m[0] + nx * 3, m[1] + nz * 3) or mall.distance(Point(m[0] + nx * 3, m[1] + nz * 3)) < 2
        if not best and not open_: continue
        name, cls = (g['roads'][best[1]][0], g['roads'][best[1]][2]) if best else ('', 'plaza')
        F.append(dict(w=w, q=q, r=r, l=l, i=i, k=k, st=st, h=h, n=(nx, nz), line=LineString([q, r]), road=(name or '').lower(), name=name, cls=cls, back=cls == 'service' and not name, u=[]))
    # the same wall can be there twice, as the foot of a tower and of its podium: one of them carries the street front, the others leave the space free
    order = sorted(range(len(F)), key=lambda j: (-round(F[j]['l'], 1), F[j]['h'])); lt = STRtree([f['line'] for f in F]); twin = {}
    for a in order:
        if a in twin: continue
        for b in lt.query(F[a]['line'].buffer(.3), predicate='contains'):
            if b != a and b not in twin and F[a]['n'][0] * F[b]['n'][0] + F[a]['n'][1] * F[b]['n'][1] > .95: twin[int(b)] = a
    free = [(F[j], F[a]) for j, a in sorted(twin.items())]; F = [f for j, f in enumerate(F) if j not in twin]
    ft = STRtree([f['line'] for f in F]); log('walls to a street', len(F), 'km', round(sum(f['l'] for f in F) / 1000, 1), Counter(f['cls'] for f in F).most_common(8))
    room = lambda f, a, b: a >= -.01 and b <= f['l'] + .01 and all(b <= u[0] + .01 or a >= u[1] - .01 for u in f['u'])
    def place(f, s, width, least, reach, unit):
        """put a unit as close to s as the free wall allows, narrower if it must be"""
        cuts = sorted([(0, 0), (f['l'], f['l'])] + [(u[0], u[1]) for u in f['u']]); best = None
        for (_, a), (b, _) in zip(cuts, cuts[1:]):
            if b - a < least: continue
            wd = min(width, b - a); wd = b - a if b - a - wd < 2.2 else wd; c = min(max(s, a + wd / 2), b - wd / 2)
            if abs(c - s) <= reach + wd / 2 and (best is None or abs(c - s) < best[0]): best = (abs(c - s), c - wd / 2, c + wd / 2)
        if not best: return False
        f['u'].append([best[1], best[2], *unit]); return True
    # --- ways in: car parks and loading docks, arcades, doors
    counts = Counter()
    for x, z, what in g['ways_in']:
        c = min(((F[j]['line'].distance(Point(x, z)), j) for j in ft.query(Point(x, z).buffer(3.5))), default=None)
        if not c: continue
        f = F[c[1]]; s = f['line'].project(Point(x, z))
        if what == 'car' and f['l'] > 3.4: counts['garage'] += place(f, s, 5.4, 3.2, 2, [GARAGE, s, '', 0])
        elif what == 'arcade' and f['l'] > 3: counts['arcade'] += place(f, s, 4.6, 2.6, 2, [ARCADE, s, '', 0])
        elif what == 'main' and f['st'] != 2 and f['l'] > 5: f.setdefault('door', []).append(s)
        else: f.setdefault('door', []).append(s)
    # --- shops. Whole buildings first, then the surest single ones
    whole = {s[6]: s for s in pois if s[6]}
    for f in F:
        s = whole.get(info[f['i']]['id'])
        if s and f['st'] != 9: f['whole'] = s
    seats, lost = [], 0
    for s in sorted((s for s in pois if not s[6]), key=lambda s: (s[4], h01(s[2]))):
        x, z, n, k, rank, road = s[:6]; p = Point(x, z); c = []
        for j in ft.query(p.buffer(45 if road else 24)):
            f = F[j]; d = f['line'].distance(p)
            if f['back'] or f['l'] < 2.6 or f['st'] == 6 and rank and d > 9: continue
            if road and f['road'] == road: d -= 24
            elif d > 24: continue
            if f['road'] == '' : d += 5
            c.append((d + max(0, 5 - f['l']), j))
        done = False
        for d, j in sorted(c)[:4]:
            f = F[j]; t = f['line'].project(p)
            if place(f, t, WIDTH.get(k, 7) * (.85 + .4 * h01(n, 1)), 3 if f['l'] >= 3 else 2.6, 12 if rank == 0 else 16, [k, None, n, 0]):
                done = True
                if s[7]: seats.append((f, len(f['u']) - 1))
                break
        lost += not done
    log('ways in', dict(counts), 'shops with no room', lost)
    # --- the rest of each wall, by what the building is
    alive = STRtree([f['line'].interpolate((u[0] + u[1]) / 2) for f in F for u in f['u'] if u[2] not in (GARAGE, ARCADE)] or [Point(1e6, 0)])
    mix, eats = Counter(), defaultdict(list)
    for f in F: eats[f['i']] += [u[2] in (CAFE, PUB, FASTFOOD) for u in f['u'] if u[2] not in (GARAGE, ARCADE)]
    for f in F:
        t = info[f['i']]; b = t['use']; s = f.get('whole'); st = f['st']; busy = len(alive.query(f['line'].buffer(28))) / 3
        if f['l'] < 2.2 and st not in (0, 1): fill = PLAIN      # the side of a bay or a pier
        elif s: fill = s[3]
        elif f['back']: fill = PLAIN
        elif b in ('church', 'cathedral', 'chapel', 'synagogue', 'museum', 'government', 'civic', 'school', 'university', 'hospital', 'public', 'college') or t['stone']: fill = STONE
        elif st == 6 or b in ('house', 'terrace', 'detached', 'semidetached_house'): fill = HOME
        elif b in ('parking', 'garage', 'garages', 'warehouse', 'industrial', 'service', 'transportation', 'train_station', 'construction', 'shed'): fill = PLAIN
        elif b in ('apartments', 'residential', 'dormitory') or st == 5: fill = SHOP if busy > 2.5 else HOME
        elif b == 'hotel': fill = HOTEL
        elif st == 0 or b in ('office', 'skyscraper') or f['h'] > 45: fill = LOBBY
        else: fill = SHOP if busy >= 1 else LOBBY if f['h'] > 14 or b == 'commercial' else HOME if h01(f['i']) < .4 else PLAIN
        if fill == SHOP and (e := eats[f['i']]) and sum(e) > .7 * len(e): fill = CAFE      # a row of places to eat has no dress shop in its gaps
        U = sorted(f['u']); a = 0; row = []
        for u in [*U, [f['l'], f['l']]]:
            if u[0] - a > .05:
                if u[0] - a < 1.3 and row: row[-1][1] = u[0]
                elif u[0] - a < 1.3 and len(u) > 2: u[0] = a
                else:
                    # a building with a name on its shops keeps lobbies whole; long gaps in shopping streets become several unnamed shops
                    n = max(1, round((u[0] - a) / (7.5 if fill in (SHOP, CAFE) else 60 if fill in (LOBBY, HOTEL, STONE, PLAIN, HOME) else 14)))
                    row += [[a + (u[0] - a) * j / n, a + (u[0] - a) * (j + 1) / n, fill, None, s[2] if s and j == n // 2 and (u[0] - a) > 6 else '', 0] for j in range(n)]
            if len(u) > 2: row.append(u)
            a = max(a, u[1])
        for u in row:
            w = u[1] - u[0]; d = next((s for s in f.get('door', []) if u[0] + .5 < s < u[1] - .5), None)
            if d is None and not (u[2] in (LOBBY, HOTEL, STONE, HOME, PLAIN) and (w < 6 or f.get('door') or f['back'] and h01(f['w']) > .35 or f['l'] < 9)): d = u[0] + w * (.5 if u[2] in (ARCADE, GARAGE, LOBBY, HOTEL, STONE, BANK, GEMS) else [.24, .5, .76][int(h01(f['w'], round(u[0])) * 3)])
            u[3] = d; mix[u[2]] += w
        f['row'] = row
        shop = sum(u[1] - u[0] for u in row if u[2] in (SHOP, CAFE, PUB, GROCER, BANK, SALON, GEMS, BOOKS, CLINIC, FASTFOOD, GOODS, HOTEL)) / f['l']
        f['awn'] = int(shop > .45 and f['l'] > 4 and f['h'] > 5.5 and not t['stone'] and not f['back'] and not QUIET.match(f['name'] or '') and not (f['cls'] == 'plaza' and st == 0) and h01(f['i'], 7) < (.93 if st != 0 else .6))
    log('street level, metres', {['plain', 'shop', 'cafe', 'pub', 'grocer', 'bank', 'lobby', 'salon', 'hotel', 'gems', 'books', 'clinic', 'garage', 'home', 'arcade', 'stone', 'fastfood', 'goods'][k]: round(v) for k, v in mix.most_common()}, 'awnings', sum(f['awn'] for f in F))
    names, brands = [''], [None]
    ix = lambda L, v: L.index(v) if v in L else L.append(v) or len(L) - 1
    rows, done = [], set()
    out_seats = {id(f['u'][k]) for f, k in seats}
    for f in F:
        if all(u[2] == PLAIN or u[2] == HOME and f['st'] == 6 for u in f['row']): continue
        us = []
        for u in f['row']:
            c = next((v for k, v in BRANDS if u[4] and k.search(u[4])), None); us += [round(u[0] * 10), round(u[1] * 10), u[2], -1 if u[3] is None else round(u[3] * 10), ix(names, u[4]), ix(brands, c), int(id(u) in out_seats)]
        rows.append([f['i'], f['k'], f['awn'], us]); done.add(id(f))
    rows += [[f['i'], f['k'], 0, [], a['i'], a['k']] for f, a in free if id(a) in done]
    return dict(names=names, brands=[list(b) if b else 0 for b in brands], walls=rows)
