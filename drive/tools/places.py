"""Shops and other places in the CBD from Overture Maps, for fronts.py:   python3 places.py <folder>/places.json   (needs pyarrow)

Overture's places are 7 GB of files in a public bucket. Each file says which area every part of it covers, so only the few parts that touch the CBD are read, about 40 MB.
Places © Overture Maps Foundation, CDLA-Permissive-2.0. RELEASE changes every month and old ones are deleted: see docs.overturemaps.org
"""
import concurrent.futures as cf, io, json, re, sys, urllib.request
import pyarrow.parquet as pq

RELEASE = '2026-12-16.0'
BUCKET, FOLDER = 'https://overturemaps-us-west-2.s3.amazonaws.com/', f'release/{RELEASE}/theme=places/type=place/'
W, S, E, N = 151.1930, -33.8870, 151.2260, -33.8440
WANT = ('id', 'names.primary', 'basic_category', 'confidence', 'addresses', 'brand.names.primary', 'operating_status', 'bbox')


class Remote(io.RawIOBase):
    """a file on the web that is read in pieces"""
    def __init__(s, key, size): s.url, s.size, s.pos = BUCKET + key, size, 0
    def seekable(s): return True
    def readable(s): return True
    def tell(s): return s.pos
    def seek(s, o, whence=0): s.pos = o + (0, s.pos, s.size)[whence]; return s.pos
    def read(s, n=-1):
        n = s.size - s.pos if n < 0 else min(n, s.size - s.pos)
        if n <= 0: return b''
        for left in (3, 2, 1, 0):
            try: b = urllib.request.urlopen(urllib.request.Request(s.url, headers={'Range': f'bytes={s.pos}-{s.pos + n - 1}'}), timeout=60).read(); break
            except OSError:
                if not left: raise
        s.pos += len(b); return b
    def readinto(s, m): b = s.read(len(m)); m[:len(b)] = b; return len(b)


def places(file):
    f = pq.ParquetFile(Remote(*file)); m = f.metadata; at = {m.schema.column(i).path: i for i in range(m.num_columns)}
    def touches(g):
        lim = lambda c: m.row_group(g).column(at['bbox.' + c]).statistics
        return lim('xmin').min <= E and lim('xmax').max >= W and lim('ymin').min <= N and lim('ymax').max >= S
    groups = [g for g in range(m.num_row_groups) if touches(g)]
    if not groups: return []
    return [p for p in f.read_row_groups(groups, columns=list(WANT)).to_pylist() if W <= p['bbox']['xmin'] <= E and S <= p['bbox']['ymin'] <= N]


if __name__ == '__main__':
    listing = urllib.request.urlopen(f'{BUCKET}?list-type=2&prefix={FOLDER}', timeout=40).read().decode()
    files = list(zip(re.findall(r'<Key>([^<]+\.parquet)', listing), map(int, re.findall(r'<Size>(\d+)', listing))))
    if not files: sys.exit(f'release {RELEASE} is no longer there: put the newest one in RELEASE')
    with cf.ThreadPoolExecutor(8) as ex: out = [p for part in ex.map(places, files) for p in part]
    json.dump(out, open(sys.argv[1], 'w'), default=str); print(len(out), 'places')
