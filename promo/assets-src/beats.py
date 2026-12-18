# The music's beat grid and structure (video-shotcraft music-beat-sync §1–3).
# uv run --with librosa --with scipy --python 3.11 assets-src/beats.py public/audio/house-vibez.mp3 assets-src/house-vibez
# Writes <out>-beats.json (bpm, t0, T, beats, hits, sections) and <out>-grid.json (candidate grids and why one won).
import sys, json
import numpy as np, librosa
from scipy.signal import butter, sosfilt

path, out = sys.argv[1], sys.argv[2]
y, sr = librosa.load(path, sr=None, mono=True, duration=80)
_, perc = librosa.effects.hpss(y)
_, beats = librosa.beat.beat_track(y=perc, sr=sr, tightness=400, units="time")
i = np.arange(len(beats))
(T, t0), *_ = np.linalg.lstsq(np.vstack([i, np.ones_like(i)]).T, beats, rcond=None)
print(f"beat_track: BPM={60/T:.3f} t0={t0:.4f} residual max {np.abs(beats - (t0 + i*T)).max()*1000:.0f}ms")

HOP = 64
def band_env(lo, hi, sig=perc):
    sos = butter(4, [lo, hi], btype="band", fs=sr, output="sos")
    env = librosa.onset.onset_strength(y=sosfilt(sos, sig), sr=sr, hop_length=HOP)
    return env / (env.max() + 1e-9), librosa.times_like(env, sr=sr, hop_length=HOP)

kick, kt = band_env(40, 160)
snare_body, _ = band_env(150, 500)
snare_hit, _ = band_env(1000, 3000)
hat, _ = band_env(6000, 14000)
full = librosa.onset.onset_strength(y=perc, sr=sr, hop_length=HOP); full /= full.max()

def onsets(env, thr):
    pk = librosa.onset.onset_detect(onset_envelope=env.astype(np.float64), sr=sr, hop_length=HOP, units="frames", backtrack=False, delta=thr)
    return kt[pk], env[pk]

k_t, k_s = onsets(kick, 0.08)
a_t, a_s = onsets(full, 0.06)

def grade(T_, t0_, ref, t_from, t_to, win=0.035):
    # §3 match: the share of grid beats with a real transient within win; error, drift
    n0 = int(np.ceil((t_from - t0_) / T_)); n1 = int((t_to - t0_) / T_)
    g = t0_ + np.arange(n0, n1 + 1) * T_
    d = np.array([ref[np.argmin(np.abs(ref - x))] - x for x in g])
    hit = np.abs(d) < win
    drift = np.polyfit(g[hit], d[hit], 1)[0] * (g[-1] - g[0]) * 1000 if hit.sum() > 3 else 999
    return dict(match=float(hit.mean()), mean_ms=float(np.abs(d[hit]).mean() * 1000) if hit.any() else 999, drift_ms=float(drift), n=len(g), off_ms=float(np.median(d[hit]) * 1000) if hit.any() else 0)

# where the drums play: kick envelope energy by second
start = float(k_t[k_s > 0.25][0]) if (k_s > 0.25).any() else t0
print(f"first strong kick at {start:.3f}s")
end = min(78.0, len(y) / sr - 1)
cands = {}
for mult in (0.5, 1, 2):
    Tk = T / mult
    # phase: the median offset of kicks against the grid, then refit on matched kicks
    for ref_name, ref in (("kick", k_t), ("any", a_t)):
        g = grade(Tk, t0, ref, start, end)
        t0r = t0 + g["off_ms"] / 1000
        n = np.round((ref - t0r) / Tk); near = (np.abs(ref - (t0r + n * Tk)) < 0.03) & (ref >= start)
        (T2, t02), *_ = np.linalg.lstsq(np.vstack([n[near], np.ones(near.sum())]).T, ref[near], rcond=None)
        g2 = grade(T2, t02, ref, start, end)
        cands[f"x{mult}-{ref_name}"] = dict(bpm=60 / T2, t0=t02, T=T2, **g2)
        print(f"x{mult:<3} on {ref_name:4}: BPM={60/T2:8.3f} t0={t02:.4f} match={g2['match']*100:5.1f}% mean={g2['mean_ms']:4.1f}ms drift={g2['drift_ms']:5.1f}ms n={g2['n']}")
# the winner: at x1 (the felt pulse; half and double time only if they clearly win), the reference that
# lands the most grid beats on a transient (any onset beats kicks alone here: the breakdown has no kick)
x1 = max((k for k in cands if k.startswith("x1-")), key=lambda k: cands[k]["match"])
win_key = max(cands, key=lambda k: cands[k]["match"]) if max(c["match"] for c in cands.values()) > cands[x1]["match"] + 0.05 else x1
W = cands[win_key]
T2, t02 = W["T"], W["t0"]
# move t0 to the first beat at or after the drums start
nfirst = int(np.ceil((start - t02) / T2 - 0.05))
print(f"winner {win_key}: BPM={W['bpm']:.3f}, beat 0 at {t02 + nfirst*T2:.4f}s (beat index shift {nfirst})")
t0b = t02 + nfirst * T2

rms = librosa.feature.rms(y=y, hop_length=512)[0]; rt = librosa.times_like(rms, sr=sr, hop_length=512)
beats_out, hits = [], []
nb = int((end - t0b) / T2)
for b in range(-int(t0b / T2), nb):
    t = t0b + b * T2
    sl = (kt > t - 0.03) & (kt < t + 0.03)
    beats_out.append(dict(n=b, t=round(t, 4), rms_db=round(float(20 * np.log10(rms[np.argmin(np.abs(rt - t))] + 1e-9)), 1),
                          kick=round(float(kick[sl].max()) if sl.any() else 0, 3),
                          snare=round(float(min(snare_body[sl].max(), snare_hit[sl].max())) if sl.any() else 0, 3),
                          hat=round(float(hat[sl].max()) if sl.any() else 0, 3)))
for b in range(0, len(beats_out), 4):
    seg = beats_out[b:b + 4]
    col = lambda key, fmt: ' '.join(format(s[key], fmt) for s in seg)
    print(f"bar beat {seg[0]['n']:4d} t={seg[0]['t']:6.2f}s rms={col('rms_db', '6.1f')} kick={col('kick', '.2f')} snare={col('snare', '.2f')} hat={col('hat', '.2f')}")
top = sorted([b for b in beats_out if b["n"] >= 0], key=lambda b: -b["kick"])[:12]
print("strongest kicks:", [(b["n"], b["t"], b["kick"]) for b in top])
json.dump(dict(bpm=W["bpm"], t0=t0b, T=T2, beats=beats_out, hits=[dict(t=float(t), s=float(s), k="kick") for t, s in zip(k_t, k_s)]), open(out + "-beats.json", "w"))
json.dump(dict(candidates=cands, winner=win_key, why="at x1, the reference grid with the most beats on a transient within 35 ms over the drummed part"), open(out + "-grid.json", "w"), indent=1)
