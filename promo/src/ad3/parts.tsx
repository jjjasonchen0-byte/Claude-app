// The pieces advert 3 draws itself: its words, everyone's pins (the app's own, as it draws them on the map), their rides' tags, their times.
import React from 'react';
import { Easing, interpolate, spring, useCurrentFrame } from 'remotion';
import { FONT, W, clamp } from '../theme';
import { b } from './clock';

export type Who = 'you' | 'ryan' | 'jake' | 'emily';
export const WHO: Who[] = ['ryan', 'jake', 'emily', 'you'];
export const P: Record<Who, { name: string; letter: string; top: string; color: string; from: string; line: string; ride: string; min: number }> = {
  you: { name: 'You', letter: 'Y', top: '#3b9bff', color: '#007aff', from: 'Randwick', line: 'L2', ride: 'light rail', min: 31 },
  ryan: { name: 'Ryan', letter: 'R', top: '#ffb340', color: '#ff9500', from: 'Manly', line: 'F1', ride: 'ferry', min: 30 },
  jake: { name: 'Jake', letter: 'J', top: '#5fdc7e', color: '#34c759', from: 'St Leonards', line: '', ride: 'bike', min: 30 },
  emily: { name: 'Emily', letter: 'E', top: '#c67bea', color: '#af52de', from: 'Newtown', line: '426', ride: 'bus', min: 35 },
};
export const INK = '#0b1220', BLUE = '#007aff';
export const lin = (f: number, k: number[], v: number[], easing = Easing.inOut(Easing.cubic)) => interpolate(f, k, v, { ...clamp, easing });
export const pop = (f: number, at: number, damping = 12) => f < at ? 0 : spring({ frame: f - at, fps: 30, config: { damping, stiffness: 190, mass: 0.7 } });

/** Words: each comes up into focus in turn, and the line leaves upwards out of focus. *Blue* for the word that matters. */
export const Words: React.FC<{ text: string; from: number; to?: number; top?: number; size?: number; color?: string; glow?: string; step?: number }> = ({ text, from, to, top = 190, size = 112, color = INK, glow = 'rgba(240,247,255,.9)', step = 3.2 }) => {
  const f = useCurrentFrame();
  if (f < from - 1 || (to !== undefined && f > to + 12)) return null;
  const out = to === undefined ? 0 : interpolate(f, [to, to + 11], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
  let k = 0, blue = false;
  return (
    <div style={{ position: 'absolute', left: 0, width: W, top, textAlign: 'center', fontFamily: FONT, fontWeight: 800, fontSize: size, lineHeight: 1.06, letterSpacing: '-0.04em', color, opacity: 1 - out, transform: `translateY(${-36 * out}px)`, filter: out > 0 ? `blur(${out * 12}px)` : undefined, textShadow: `0 0 46px ${glow}, 0 0 14px ${glow}` }}>
      {text.split('\n').map((line, i) => (
        <div key={i}>{line.split(' ').map((raw, j, all) => {
          if (raw.startsWith('*')) blue = true;
          const hot = blue; if (/\*[.,!?”]*$/.test(raw)) blue = false;
          const t = interpolate(f, [from + k * step, from + k * step + 15], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) }); k++;
          return <React.Fragment key={j}><span style={{ display: 'inline-block', color: hot ? BLUE : undefined, opacity: t, transform: `translateY(${(1 - t) * 46}px) scale(${0.94 + 0.06 * t})`, filter: t < 1 ? `blur(${(1 - t) * 10}px)` : undefined }}>{raw.replace(/\*/g, '')}</span>{j < all.length - 1 ? ' ' : null}</React.Fragment>;
        })}</div>
      ))}
    </div>
  );
};

/** One of the app's pins: the circle with its letter, the point at its foot on (x, y), the name over it. `u` is film px per app px. */
export const Pin: React.FC<{ who: Who; x: number; y: number; u?: number; show?: number; label?: string; labelOn?: number; lift?: number }> = ({ who, x, y, u = W / 390, show = 1, label, labelOn = 1, lift = 0 }) => {
  if (show <= 0.01) return null;
  const q = P[who];
  // (a name near the picture's edge slides in from it)
  const half = ((label ?? q.name).length * 3.55 + 13) * u, slide = Math.max(28 + half - x, 0) + Math.min(W - 28 - half - x, 0);
  return (
    <div style={{ position: 'absolute', left: x, top: y - lift, width: 0, height: 0, transform: `scale(${show})` }}>
      <div style={{ position: 'absolute', left: -19 * u, top: -47 * u, width: 38 * u, height: 47 * u, filter: `drop-shadow(0 ${3 * u}px ${5 * u}px rgba(0,20,50,.28))` }}>
        <svg viewBox="0 0 38 47" width={38 * u} height={47 * u} style={{ position: 'absolute', overflow: 'visible' }}>
          <path d="M13.5 36 L19 45.6 L24.5 36 Z" fill="#fff" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
          <circle cx="19" cy="19" r="19" fill="#fff" />
          <defs><linearGradient id={`g-${who}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={q.top} /><stop offset="1" stopColor={q.color} /></linearGradient></defs>
          <circle cx="19" cy="19" r="16" fill={`url(#g-${who})`} />
        </svg>
        <div style={{ position: 'absolute', left: 0, top: 0, width: 38 * u, height: 38 * u, display: 'grid', placeItems: 'center', fontFamily: FONT, fontWeight: 700, fontSize: 15 * u, color: '#fff' }}>{q.letter}</div>
      </div>
      {labelOn > 0.01 && (
        <div style={{ position: 'absolute', left: -300 + (x > -60 && x < W + 60 ? slide : 0), width: 600, top: -(47 + 31) * u, display: 'flex', justifyContent: 'center', opacity: labelOn, transform: `translateY(${(1 - labelOn) * 14}px)` }}>
          <div style={{ padding: `${5 * u}px ${11 * u}px`, borderRadius: 99, background: 'rgba(255,255,255,.94)', boxShadow: '0 6px 20px rgba(0,20,50,.16)', fontFamily: FONT, fontWeight: 600, fontSize: 13 * u, lineHeight: 1.15, color: '#111', whiteSpace: 'nowrap' }}>{label ?? q.name}</div>
        </div>
      )}
    </div>
  );
};

/** What they're on: the line's own number in their colour, then what it is. */
export const Ride: React.FC<{ who: Who; from: number; to: number; text: string; top?: number }> = ({ who, from, to, text, top = 420 }) => {
  const f = useCurrentFrame(); const q = P[who];
  const t = pop(f, from, 14), o = interpolate(f, [from, from + 6, to, to + 9], [0, 1, 1, 0], clamp);
  if (o <= 0) return null;
  return (
    <div style={{ position: 'absolute', left: 0, width: W, top, display: 'flex', justifyContent: 'center', opacity: o, transform: `translateY(${(1 - t) * 30}px)` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18, padding: '14px 32px 14px 14px', borderRadius: 99, background: 'rgba(255,255,255,.94)', boxShadow: '0 14px 44px rgba(0,30,70,.16)', fontFamily: FONT, fontWeight: 600, fontSize: 46, letterSpacing: '-0.02em', color: INK }}>
        <span style={{ display: 'inline-grid', placeItems: 'center', minWidth: 68, height: 62, padding: '0 20px', borderRadius: 99, background: q.color, color: '#fff', fontWeight: 800, fontSize: 42 }}>{q.line || <BikeIcon />}</span>{text}
      </div>
    </div>
  );
};
const BikeIcon: React.FC = () => <svg width="54" height="40" viewBox="0 0 27 20" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><circle cx="6" cy="14" r="4.5" /><circle cx="21" cy="14" r="4.5" /><path d="M6 14l5-7h7l3 7M11 7l4 7H6M15 14l3.4-8.6H21M9 4.6h4" /></svg>;

/** Everyone's time, side by side. */
export const Times: React.FC<{ from: number; to: number; top?: number }> = ({ from, to, top = 1490 }) => {
  const f = useCurrentFrame(); const out = lin(f, [to, to + 14], [0, 1], Easing.in(Easing.cubic));
  if (f < from - 1 || out >= 1) return null;
  const order: Who[] = ['you', 'ryan', 'jake', 'emily'];
  return (
    <div style={{ position: 'absolute', left: 0, width: W, top, display: 'flex', justifyContent: 'center', gap: 22, opacity: 1 - out, transform: `translateY(${out * 90}px)` }}>
      {order.map((w, i) => {
        const at = from + i * b(0.5), t = pop(f, at, 13), q = P[w];
        const n = Math.round(interpolate(f, [at + 2, at + 16], [0, q.min], { ...clamp, easing: Easing.out(Easing.cubic) }));
        return (
          <div key={w} style={{ width: 232, height: 300, borderRadius: 52, background: 'rgba(255,255,255,.95)', boxShadow: '0 24px 60px rgba(0,30,70,.22)', opacity: interpolate(f, [at, at + 4], [0, 1], clamp), transform: `translateY(${(1 - t) * 130}px) scale(${0.8 + 0.2 * t})`, textAlign: 'center', fontFamily: FONT, color: INK }}>
            <div style={{ margin: '26px auto 0', width: 92, height: 92, borderRadius: 99, display: 'grid', placeItems: 'center', background: `linear-gradient(${q.top}, ${q.color})`, color: '#fff', fontWeight: 700, fontSize: 42 }}>{q.letter}</div>
            <div style={{ marginTop: 12, fontWeight: 800, fontSize: 92, lineHeight: 1, letterSpacing: '-0.05em', fontVariantNumeric: 'tabular-nums' }}>{n}</div>
            <div style={{ marginTop: 2, fontWeight: 600, fontSize: 34, color: 'rgba(60,70,90,.72)' }}>min</div>
          </div>
        );
      })}
    </div>
  );
};

/** The meeting point: it drops in from above, a ring goes out from it, and it beats with the music like the app's. */
export const MeetDot: React.FC<{ x: number; y: number; land: number; size: number; show: number; label?: string; labelOn?: number }> = ({ x, y, land, size, show, label, labelOn = 0 }) => {
  const f = useCurrentFrame();
  if (f < land - 9 || show <= 0) return null;
  const fall = interpolate(f, [land - 9, land], [1, 0], { ...clamp, easing: Easing.in(Easing.quad) });
  const squash = f < land ? 0 : Math.exp(-(f - land) / 5) * Math.cos((f - land) / 2.1) * 0.28;
  const beat = ((f - land) / b(2)) % 1, big = interpolate(f, [land, land + 26], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  return (
    <div style={{ position: 'absolute', left: x, top: y, opacity: show }}>
      {f >= land && big < 1 && [0, 1].map((i) => { const q = Math.max(0, big - i * .14); return <div key={i} style={{ position: 'absolute', left: -640 * q, top: -330 * q, width: 1280 * q, height: 660 * q, borderRadius: '50%', border: `${14 * (1 - q)}px solid #007aff`, boxSizing: 'border-box', opacity: (1 - q) * .8 }} />; })}
      {f >= land + 8 && <div style={{ position: 'absolute', left: -size * (0.5 + beat), top: -size * (0.5 + beat), width: size * (1 + 2 * beat), height: size * (1 + 2 * beat), borderRadius: '50%', background: 'rgba(0,122,255,.38)', opacity: (1 - beat) ** 1.5 }} />}
      <div style={{ position: 'absolute', left: -size / 2, top: -size / 2 - fall * 900, width: size, height: size, borderRadius: '50%', background: BLUE, border: `${size * .14}px solid #fff`, boxSizing: 'border-box', boxShadow: '0 8px 24px rgba(0,30,80,.38)', transform: `scale(${1 + squash}, ${1 - squash})`, transformOrigin: '50% 100%' }} />
      {labelOn > 0.01 && label && (
        <div style={{ position: 'absolute', left: -400, width: 800, top: -size / 2 - 104, display: 'flex', justifyContent: 'center', opacity: labelOn, transform: `translateY(${(1 - labelOn) * 20}px)` }}>
          <div style={{ padding: '14px 32px', borderRadius: 99, background: '#fff', boxShadow: '0 12px 36px rgba(0,30,70,.22)', fontFamily: FONT, fontWeight: 700, fontSize: 44, letterSpacing: '-0.02em', color: INK, whiteSpace: 'nowrap' }}>{label}</div>
        </div>
      )}
    </div>
  );
};
