// Advert 2's opening (SPEC-2 §4, beats 0–23): the tug of war. Four friends (dots in their app colours)
// hold ropes tied to one knot, the plan; each yanks it their way on the music's claps, faster as the
// build rises, then all four at once; in the gap before the drop everything stops, the ropes go slack,
// the knot turns Meet blue and glides to the one fair point while the friends step onto their real
// addresses on the map coming up beneath them. World px, inside the camera.
import React from 'react';
import { Easing, interpolate, spring, useCurrentFrame } from 'remotion';
import { beatF } from './grid';
import { FRIEND, KNOT0, PIN_R, REAL, SHOUT_AT, SPOT, TUG, WHO, type Who } from './people';
import { EASE, FONT, clamp } from '../theme';

type Pt = { x: number; y: number };
const add = (a: Pt, b: Pt, k = 1): Pt => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const unit = (v: Pt): Pt => { const n = Math.hypot(v.x, v.y) || 1; return { x: v.x / n, y: v.y / n }; };

/** Each friend pops in on a beat. */
export const POP: Record<Who, number> = { jake: beatF(0) - 5, ryan: beatF(1), emily: beatF(2), you: beatF(3) };
// (Jake's already popping on the first frame: the film never opens on black)
/** The ropes shoot out to the knot, and snap taut on beat 4. */
export const TIE = beatF(3.35);
export const TAUT = beatF(4);
/** The yanks, on the claps (odd beats), quicker as the build rises; k: how far the knot goes their way. */
export const YANKS: { f: number; who: Who; k: number }[] = [
  { f: beatF(5), who: 'jake', k: 0.42 }, { f: beatF(7), who: 'ryan', k: 0.42 }, { f: beatF(9), who: 'emily', k: 0.4 },
  { f: beatF(11), who: 'you', k: 0.42 }, { f: beatF(13), who: 'jake', k: 0.56 }, { f: beatF(14), who: 'ryan', k: 0.58 },
  { f: beatF(15), who: 'emily', k: 0.5 }, { f: beatF(15.5), who: 'you', k: 0.55 },
];
/** Everyone at once: the knot shakes where it is. */
export const SHAKE = beatF(16);
/** The music stops: so does everything. */
export const STOP = beatF(20);
/** The knot to the fair point, everyone onto their address. */
export const GLIDE: [number, number] = [beatF(20.5), beatF(23.4)];
/** The knot turns into Meet's meeting point. */
const BLUE: [number, number] = [beatF(20.4), beatF(21.4)];

const yankSpring = (f: number) => spring({ frame: f, fps: 30, config: { damping: 9, stiffness: 210, mass: 0.6 } });
/** Where a yank sends the knot. */
const yankTo = (i: number): Pt => lerp(KNOT0, TUG[YANKS[i].who], YANKS[i].k);
/** The knot after the yanks up to i (each spring starts from wherever the last had got to). */
const yanked = (f: number, n = YANKS.length): Pt => {
  let i = n - 1;
  while (i >= 0 && f < YANKS[i].f - 1) i--;
  if (i < 0) return KNOT0;
  const from = yanked(YANKS[i].f - 1, i);
  return lerp(from, yankTo(i), yankSpring(f - (YANKS[i].f - 1)));
};
/** A deterministic tremble (two incommensurate sines per axis). */
const tremble = (f: number, seed: number): Pt => ({
  x: Math.sin(f * 1.73 + seed) * 0.6 + Math.sin(f * 3.11 + seed * 2.3) * 0.4,
  y: Math.cos(f * 1.37 + seed * 1.7) * 0.6 + Math.sin(f * 2.69 + seed * 0.7) * 0.4,
});
const shakeAmp = (f: number) => interpolate(f, [SHAKE, SHAKE + 10, beatF(19.6)], [0, 9, 26], clamp) * (f < STOP ? 1 : 0);

export const knotAt = (frame: number): Pt => {
  const f = Math.min(frame, STOP); // (frozen in the gap)
  let p = yanked(f);
  if (f >= SHAKE - 2) {
    const back = interpolate(f, [SHAKE - 2, SHAKE + 12], [0, 1], { ...clamp, easing: EASE.out });
    p = add(lerp(p, KNOT0, back), tremble(f, 1), shakeAmp(f));
  }
  const g = interpolate(frame, GLIDE, [0, 1], { ...clamp, easing: EASE.camera });
  return g > 0 ? lerp(p, SPOT, g) : p;
};

/** A pull: a quick lean (3 frames) easing back over 18. */
const pulse = (t: number) => interpolate(t, [-1, 2, 20], [0, 1, 0], { ...clamp, easing: Easing.inOut(Easing.sin) });

export const dotAt = (who: Who, frame: number): Pt => {
  const f = Math.min(frame, STOP);
  const g = interpolate(frame, GLIDE, [0, 1], { ...clamp, easing: EASE.camera });
  const base = lerp(TUG[who], REAL[who], g);
  if (g >= 1) return base;
  const out = unit(sub(TUG[who], knotAt(f)));
  let lean = 0;
  for (const y of YANKS) lean += y.who === who ? 30 * pulse(f - y.f) : -9 * pulse(f - y.f - 1); // the yank; or being dragged
  lean += interpolate(f, [SHAKE, SHAKE + 12], [0, 22], clamp) * (f < STOP ? 1 : 0); // all leaning back
  // relaxing in the gap: the lean let go
  lean *= 1 - interpolate(frame, [STOP, STOP + 12], [0, 1], { ...clamp, easing: EASE.out });
  return add(add(base, out, lean * (1 - g)), tremble(f, WHO.indexOf(who) * 3.1), shakeAmp(f) * 0.25 * (1 - g));
};

/** How hard a rope rings after a jolt (perpendicular px at its middle). */
const ring = (who: Who, f: number) => {
  let v = 0;
  const hit = (f0: number, a: number) => { if (f >= f0) v += a * Math.exp(-(f - f0) / 7) * Math.sin((f - f0) * 1.9); };
  hit(TAUT, 22);
  for (const y of YANKS) hit(y.f, y.who === who ? 26 : 12);
  if (f >= SHAKE && f < STOP) v += Math.sin(f * 2.4 + WHO.indexOf(who)) * interpolate(f, [SHAKE, beatF(19.6)], [3, 9], clamp);
  return f >= STOP ? v * Math.exp(-(f - STOP) / 5) : v;
};

/** The ropes' sag once let go (px, downwards), gone again as the drop comes. */
const sagAt = (f: number) => interpolate(f, [STOP, STOP + 12, GLIDE[1] - 10, GLIDE[1] + 6], [0, 54, 40, 0], { ...clamp, easing: Easing.inOut(Easing.sin) });

/** The dots' size: larger as players, the size of the map's pins once on it. */
const dotR = (f: number) => interpolate(f, GLIDE, [44, PIN_R], { ...clamp, easing: EASE.camera });

export const Tug: React.FC<{ fade?: number }> = ({ fade = 1 }) => {
  const f = useCurrentFrame();
  if (fade <= 0) return null;
  const knot = knotAt(f);
  const R = dotR(f);
  const blue = interpolate(f, BLUE, [0, 1], { ...clamp, easing: EASE.out });
  const labels = interpolate(f, [GLIDE[0] + 6, GLIDE[0] + 30], [1, 0], clamp);
  const sag = sagAt(f);
  return (
    <div style={{ position: 'absolute', inset: 0, opacity: fade, pointerEvents: 'none' }}>
      {/* the ropes */}
      <svg width={1080} height={1920} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        <defs>
          <filter id="rope-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7" /></filter>
        </defs>
        {WHO.map((who, i) => {
          const d = dotAt(who, f);
          const p = interpolate(f, [TIE + i * 1.2, TAUT], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
          if (p <= 0 || f < POP[who]) return null;
          const end = lerp(d, knot, p);
          const n = unit(sub(end, d));
          const mid = lerp(d, end, 0.5);
          const c = add(add(mid, { x: -n.y, y: n.x }, ring(who, f) * p), { x: 0, y: sag });
          const path = `M ${d.x} ${d.y} Q ${c.x} ${c.y} ${end.x} ${end.y}`;
          const col = FRIEND[who].color;
          return (
            <g key={who}>
              <path d={path} stroke={col} strokeWidth={20} strokeLinecap="round" fill="none" opacity={0.45} filter="url(#rope-glow)" />
              <path d={path} stroke={col} strokeWidth={8} strokeLinecap="round" fill="none" />
              <path d={path} stroke="rgba(255,255,255,.55)" strokeWidth={2.2} strokeLinecap="round" fill="none" />
            </g>
          );
        })}
      </svg>
      {/* the knot: a white knot of rope; then Meet's meeting point */}
      {f >= TIE && (() => {
        const s = spring({ frame: f - TIE, fps: 30, config: { damping: 12, stiffness: 180, mass: 0.6 } });
        const r = 17 + 3 * blue;
        return (
          <div style={{
            position: 'absolute', left: knot.x - r, top: knot.y - r, width: r * 2, height: r * 2, borderRadius: '50%', transform: `scale(${s})`,
            background: `rgb(${Math.round(245 - 235 * blue)},${Math.round(245 - 113 * blue)},${Math.round(245 + 10 * blue)})`,
            border: `${4 + blue}px solid ${blue > 0.5 ? '#fff' : 'rgba(0,0,0,.55)'}`, boxSizing: 'border-box',
            boxShadow: `0 6px 18px rgba(0,0,0,.5), 0 0 ${40 * blue}px ${14 * blue}px rgba(10,132,255,${0.6 * blue})`,
          }} />
        );
      })()}
      {/* the friends */}
      {WHO.map((who) => {
        if (f < POP[who] - 1) return null;
        const p = dotAt(who, f);
        const F = FRIEND[who];
        const s = spring({ frame: f - POP[who], fps: 30, config: { damping: 10, stiffness: 190, mass: 0.6 } });
        const ripple = interpolate(f - POP[who], [0, 18], [0, 1], clamp);
        const first = YANKS.find((y) => y.who === who)!;
        const shout = interpolate(f - first.f, [0, 4, 22, 30], [0, 1, 1, 0], clamp);
        const shoutS = spring({ frame: f - first.f, fps: 30, config: { damping: 11, stiffness: 220, mass: 0.5 } });
        return (
          <React.Fragment key={who}>
            {ripple < 1 && (
              <div style={{
                position: 'absolute', left: p.x - R * (1 + ripple * 1.6), top: p.y - R * (1 + ripple * 1.6), width: R * 2 * (1 + ripple * 1.6), height: R * 2 * (1 + ripple * 1.6),
                borderRadius: '50%', border: `3px solid ${F.color}`, opacity: 0.7 * (1 - ripple), boxSizing: 'border-box',
              }} />
            )}
            <div style={{
              position: 'absolute', left: p.x - R, top: p.y - R, width: R * 2, height: R * 2, borderRadius: '50%', transform: `scale(${s})`,
              background: F.color, border: `${Math.max(3, R * 0.11)}px solid #fff`, boxSizing: 'border-box', display: 'grid', placeItems: 'center',
              fontFamily: FONT, fontWeight: 700, fontSize: R * 0.9, color: '#fff', boxShadow: `0 10px 26px rgba(0,0,0,.55), 0 0 30px ${F.color}66`,
            }}>{F.initial}</div>
            {/* the name, above, as the map's pins label them */}
            {labels > 0 && (
              <div style={{
                position: 'absolute', left: p.x - 120, top: p.y - R - 62, width: 240, display: 'flex', justifyContent: 'center', opacity: labels * Math.min(1, s),
              }}>
                <div style={{ padding: '6px 16px 8px', borderRadius: 14, background: 'rgba(22,22,26,.88)', border: `2px solid ${F.color}`, color: '#fff', fontFamily: FONT, fontWeight: 600, fontSize: 28, letterSpacing: '-0.01em' }}>{F.name}</div>
              </div>
            )}
            {/* their first pull: where they want to go */}
            {shout > 0 && (
              <div style={{
                position: 'absolute', left: p.x + SHOUT_AT[who].x - 160, top: p.y + SHOUT_AT[who].y - 32, width: 320, display: 'flex', justifyContent: 'center',
                opacity: shout, transform: `scale(${0.6 + 0.4 * shoutS}) rotate(${SHOUT_AT[who].x >= 0 ? 4 : -4}deg)`,
              }}>
                <div style={{ padding: '10px 22px 12px', borderRadius: 24, background: F.color, color: '#fff', fontFamily: FONT, fontWeight: 800, fontSize: 36, letterSpacing: '-0.02em', boxShadow: '0 12px 30px rgba(0,0,0,.45)' }}>{F.shout}</div>
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};
