#!/usr/bin/env python3
"""Cuts the game's sounds out of recordings found on Openverse (all CC0 or CC BY; credits in README.md and index.html).

    python3 -I tools/sounds.py <folder with <id>.mp3>        id = first 8 letters of the Openverse id

An engine is a set of loops, each at one steady engine speed; js/audio.js slides between them. Where the recording climbs
through the speeds (a car on a dyno), the climb is followed cycle by cycle and ironed flat before it is cut into a loop.
"""
import json, os, subprocess, sys
if os.environ.get('PYLIB'): sys.path[:0] = [os.environ['PYLIB']]
import numpy as np
from scipy import signal
SRC, OUT, R, PAD = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '../assets/sound'), 44100, .05

# engines: name, id, start s, length s, firing (or cycle) frequency range in Hz, its harmonics, engine turns per second at 1 Hz of it
F4, V8 = ([1, 2, 3, 4, 5, 6], .5), ([4, 5, 6, 8, 10, 12, 16], 2)
ENGINES = [('four0', '17e219a4', 1.5, 3, 20, 28, *F4), ('four1', '4de9852b', 3.5, 1.1, 58, 75, *F4), ('four2', '4de9852b', 6.5, 1.1, 80, 100, *F4), ('four3', '4de9852b', 9.6, 1.1, 108, 130, *F4),
           ('four4', '4de9852b', 13.2, 1.1, 140, 165, *F4), ('four5', '4de9852b', 16.4, 1.1, 170, 200, *F4), ('four6', '4de9852b', 19.6, 1.1, 200, 230, *F4), ('four7', '4de9852b', 22.3, 1.0, 225, 255, *F4),
           ('six0', 'eb737a51', 4, 3, 30, 38, [1, 2, 3, 4, 5, 6], 1 / 3), ('eight0', 'd8b830a0', 10, 3, 6.2, 7.2, [4, 6.5, 8, 12, 16], 2), ('eight1', '536d006a', 9.6, 1.4, 14, 17.5, *V8), ('eight2', '536d006a', 18.4, 1.2, 21, 25, *V8),
           ('eight3', '536d006a', 21.6, 1.1, 27, 32, *V8), ('eight4', '536d006a', 26.6, 1.1, 34, 41, *V8), ('eight5', '536d006a', 30.7, 1.0, 43, 50, *V8),
           ('diesel0', '2d4ca1ba', 54, 3, 24, 28, *F4), ('diesel1', '70b6d242', 15.7, .9, 54, 67, *F4), ('diesel2', '62057cde', 16, 1, 108, 128, *F4)]
# steady noise: name, id, start s, length s, lowest Hz kept, channels
NOISE = [('skid', '16df4f47', 3.35, 1.7, 420, 1), ('scrape', 'd0d6ae3e', 3.66, .55, 150, 1),
         ('gravel', '14ed8809', 18, 7, 90, 1), ('wind', '8ba94356', 62, 8, 60, 2), ('road', '6b539d59', 24, 9, 45, 2), ('city', '528351eb', 24, 26, 60, 2),
         ('birds', '72fd539e', 96, 40, 700, 2), ('dusk', '0082c78c', 30, 16, 500, 2), ('rain', 'b24d2aaa', 58, 10, 250, 2), ('roof', 'acecf466', 60, 12, 120, 2)]
# one blow each: name, id, start s, longest s, lowest Hz kept
ONCE = [('crash0', '3fb14625', 0, 3.2, 30), ('crash1', '6ca7d8d1', 0, 2.4, 30), ('crash2', '47a66975', 0, 3, 30), ('bump0', '9754bbd4', 0, 1.2, 30), ('bump1', 'e1d3e7a1', 0, 1.6, 30), ('bump2', '2676ad68', 0, 1.6, 30),
        ('glass0', '75813cc2', 0, 1.3, 200), ('glass1', 'be301ec2', 0, 2, 200), ('glass2', '9d967b1a', 0, 1.8, 200), ('wood0', '5119792b', 0, 1.8, 60), ('wood1', 'b5a1a850', 0, 2, 60), ('wood2', 'b227e978', 0, 1.4, 60),
        ('pole0', '6c1b56d9', 0, .6, 60), ('pole1', 'a5893b67', 0, .5, 60), ('bush0', '087bd326', 0, 1.2, 150), ('bush1', 'd452d9b4', 0, 1.2, 150), ('horn0', 'eab7cb51', 0, .7, 150), ('horn1', '9680f167', 0, .8, 150), ('horn2', 'f85b3f36', 0, .8, 150),
        ('kookaburra', 'f8ca6a20', 0, 14, 500), ('magpie', 'b19a2f96', 0, 12, 500)]


def load(i, t, n, ch=1, rate=R):
    r = subprocess.run(['ffmpeg', '-loglevel', 'error', '-ss', str(max(0, t)), '-t', str(n), '-i', f'{SRC}/{i}.mp3', '-ac', str(ch), '-ar', str(rate), '-f', 'f32le', '-'], capture_output=True)
    return np.frombuffer(r.stdout, np.float32).reshape(-1, ch).astype(float)


def save(name, x):
    x = np.clip(x, -.98, .98).astype(np.float32)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(R), '-ac', str(x.shape[1]), '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libvorbis', '-q:a', '4', f'{OUT}/{name}.ogg'], input=x.tobytes(), check=True)


def follow(x, lo, hi, harm):
    """the frequency (Hz) through the recording, one value every 10 ms"""
    y = signal.decimate(x, 5); r = R / 5; n = int(r * min(.35, 14 / lo + .1)); hop = int(r * .01); t = np.arange(n // 2, len(y) - n // 2, hop); C = np.exp(np.linspace(np.log(lo), np.log(hi), 260)); w = np.hanning(n); k = np.arange(n) / r
    Y = np.stack([y[i - n // 2:i - n // 2 + n] * w for i in t], 1)
    S = sum(np.log1p(300 * np.abs(np.exp(-2j * np.pi * h * C[:, None] * k) @ Y) / n) for h in harm).T; D = S.copy(); B = np.zeros(S.shape, int); m = 6
    for j in range(1, len(D)):
        P = np.stack([np.pad(D[j - 1], (m, m), constant_values=-1e9)[m + d:len(C) + m + d] - .02 * abs(d) for d in range(-m, m + 1)]); a = P.argmax(0); D[j] += P[a, np.arange(len(C))]; B[j] = np.arange(len(C)) + a - m
    p = np.zeros(len(D), int); p[-1] = D[-1].argmax()
    for j in range(len(D) - 1, 0, -1): p[j - 1] = B[j, p[j]]
    f = C[p]; f = signal.savgol_filter(f, min(len(f) // 2 * 2 - 1, 21), 1); return t / r, f


def seal(x, L, F):
    """a loop of L samples that starts at PAD: its end runs over into its own beginning; both ends are padded with the loop itself"""
    a = int(PAD * R); s = np.linspace(0, 1, F)[:, None]; y = x[a + F:a + F + L].copy(); fade = (s, 1 - s) if F < R * .2 else (np.sqrt(s), np.sqrt(1 - s)); y[-F:] = y[-F:] * fade[1] + x[a:a + F] * fade[0]
    return np.concatenate([y[-a:], y, y[:a]])


def engine(name, i, t, n, lo, hi, harm, turns):
    x = load(i, t - .3, n + .9)[:, 0]; x = signal.sosfilt(signal.butter(2, 28, 'high', fs=R, output='sos'), x); T, f = follow(x, lo, hi, harm); g = np.interp(np.arange(len(x)) / R, T, f); mean = float(np.exp(np.log(g).mean()))
    ph = np.concatenate([[0], np.cumsum(g / mean)])[:-1]; x = np.interp(np.arange(0, ph[-1]), ph, x)                                     # ironed flat: one speed throughout
    env = np.sqrt(signal.sosfiltfilt(signal.butter(1, 4, fs=R, output='sos'), x ** 2).clip(1e-9)); x = x / env * .16                      # and one loudness
    per = R / mean * round(2 / turns); F = int(.06 * R); a = int(PAD * R); L = int(round((min(len(x) - 2 * a - F - per, n * R)) / per) * per)
    z = signal.sosfiltfilt(signal.butter(4, mean * harm[-1] * 1.1, fs=R, output='sos'), x); ref = z[a:a + F]; ref = ref / np.linalg.norm(ref); fits = lambda e: float(ref @ z[e:e + F] / np.linalg.norm(z[e:e + F])) if e + F <= len(z) else -9
    L += max(range(-int(per / 2), int(per / 2)), key=lambda d: fits(a + L + d)); fit = fits(a + L); y = seal(x[:, None], L, F)
    save(name, y); rpm = round(mean * turns * 60); print(f'{name:8} {rpm} rpm, climbed {g[0] * turns * 60:.0f} to {g[-1] * turns * 60:.0f}, {L / R:.2f} s, seam fits {fit:.2f}'); return name, dict(a=PAD, b=round(PAD + L / R, 5), rpm=rpm)


def noise(name, i, t, n, low, ch):
    F = int(R * min(1.5, n / 4)); x = load(i, t, n + 2 * PAD + F / R + .2, ch); x = signal.sosfilt(signal.butter(4, low, 'high', fs=R, output='sos'), x, axis=0); L = int(n * R); y = seal(x, L, F); y *= .12 / np.sqrt((y ** 2).mean()); y = np.tanh(y * 1.2) / 1.2
    save(name, y); q = [20 * np.log10(np.sqrt((y[j:j + 8820] ** 2).mean()) + 1e-6) for j in range(0, len(y) - 8820, 8820)]; print(f'{name:8} {n} s, loudest {np.abs(y).max():.2f}, from {min(q):.0f} to {max(q):.0f} dB'); return name, dict(a=PAD, b=round(PAD + n, 5))


def once(name, i, t, n, low):
    x = load(i, t, 60); x = signal.sosfilt(signal.butter(2, low, 'high', fs=R, output='sos'), x, axis=0); e = np.abs(x[:, 0]); s = max(0, int(np.argmax(e > e.max() * .06)) - 130); x = x[s:s + int(n * R)]; q = min(len(x) // 3, int(.15 * R)); x[-q:] *= np.linspace(1, 0, q)[:, None]; x *= .9 / np.abs(x).max()
    save(name, x); print(f'{name:8} {len(x) / R:.2f} s from {s / R:.2f}'); return name, {}


if __name__ == '__main__':
    from concurrent.futures import ThreadPoolExecutor
    os.makedirs(OUT, exist_ok=True); jobs = [(engine, a) for a in ENGINES] + [(noise, a) for a in NOISE] + [(once, a) for a in ONCE]
    with ThreadPoolExecutor(2) as p: done = dict(p.map(lambda j: j[0](*j[1]), jobs))
    for k in done: done[k]['bytes'] = os.path.getsize(f'{OUT}/{k}.ogg')
    json.dump(done, open(f'{OUT}/index.json', 'w'), separators=(',', ':')); print(len(done), 'sounds,', sum(v['bytes'] for v in done.values()) // 1024, 'KB')
