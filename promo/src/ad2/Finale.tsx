// Advert 2's second half (SPEC-2 §4, beats 40–78): everyone's times; the invite lifting off the phone
// as a paper plane that splits in three and reaches the friends (their answers pop up); then the phone
// (you) and the three friends swing together into one dot in the middle: the dot of "meet•".
// Times in film frames; positions in world px (inside the camera) unless said otherwise.
import React, { useEffect, useRef, useState } from 'react';
import { continueRender, delayRender, Easing, interpolate, spring, useCurrentFrame } from 'remotion';
import { beatF } from './grid';
import { FRIEND, type Who } from './people';
import { C, EASE, FONT, clamp, onScreen } from '../theme';
import meta from '../../public/captures-hd-dark/meta.json';

type Pt = { x: number; y: number };
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const bez3 = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt => {
  const u = 1 - t;
  return { x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x, y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y };
};
const bez2 = (p0: Pt, p1: Pt, p2: Pt, t: number): Pt => {
  const u = 1 - t;
  return { x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x, y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y };
};

// ---------------------------------------------------------------- the times (screen px)
/** Everyone's time, quickest first, one a beat (the app's own answer for this group). */
const TIMES: { who: Who; min: number; b: number }[] = [
  { who: 'jake', min: 29, b: 40 }, { who: 'you', min: 30, b: 41 }, { who: 'ryan', min: 31, b: 42 }, { who: 'emily', min: 34, b: 43 },
];
export const TIME_BEATS = TIMES.map((t) => beatF(t.b));
const CHIPS_OUT = beatF(48.2);

export const Times: React.FC = () => {
  const f = useCurrentFrame();
  if (f < TIME_BEATS[0] - 1 || f > CHIPS_OUT + 14) return null;
  const leave = interpolate(f, [CHIPS_OUT, CHIPS_OUT + 12], [0, 1], { ...clamp, easing: EASE.in });
  return (
    <>
      {TIMES.map((t, i) => {
        const F = FRIEND[t.who];
        const at = beatF(t.b);
        const s = spring({ frame: f - at, fps: 30, config: { damping: 12, stiffness: 190, mass: 0.6 } });
        const o = interpolate(f, [at, at + 5], [0, 1], clamp) * (1 - leave);
        const x = 64 + (i % 2) * 440, y = 1330 + Math.floor(i / 2) * 112;
        return (
          <div key={t.who} style={{
            position: 'absolute', left: x, top: y + (1 - s) * 30 - leave * 20, width: 420, height: 96, borderRadius: 48, opacity: o,
            transform: `scale(${0.7 + 0.3 * s})`, transformOrigin: '30% 50%', filter: leave > 0 ? `blur(${leave * 8}px)` : undefined,
            background: 'rgba(18,18,22,.84)', border: `3px solid ${F.color}`, boxSizing: 'border-box', boxShadow: `0 16px 40px rgba(0,0,0,.5), 0 0 30px ${F.color}40`,
            display: 'flex', alignItems: 'center', gap: 18, padding: '0 26px 0 14px', fontFamily: FONT, zIndex: 60,
          }}>
            <div style={{ width: 66, height: 66, borderRadius: '50%', background: F.color, display: 'grid', placeItems: 'center', color: '#fff', fontWeight: 700, fontSize: 32, flex: 'none' }}>{F.initial}</div>
            <div style={{ color: 'rgba(255,255,255,.72)', fontWeight: 600, fontSize: 34, flex: 1, letterSpacing: '-0.01em' }}>{F.name}</div>
            <div style={{ color: '#fff', fontWeight: 800, fontSize: 52, letterSpacing: '-0.03em' }}>{t.min}<span style={{ fontSize: 32, fontWeight: 700, marginLeft: 6, color: 'rgba(255,255,255,.8)' }}>min</span></div>
          </div>
        );
      })}
    </>
  );
};

// ---------------------------------------------------------------- the invite and the plane (world px)
const SEND = (meta as unknown as { send: { text: { x: number; y: number; w: number; h: number } } }).send;
/** The invite card: where the invite's text sits on the screen. */
const CARD0 = (() => {
  const a = onScreen(SEND.text.x, SEND.text.y);
  return { x: a.x, y: a.y, w: Math.min(342, SEND.text.w) * (760 / 390), h: SEND.text.h * (760 / 390) };
})();
export const LIFT = beatF(58);
export const FOLD: [number, number] = [beatF(58.6), beatF(59.5)];
export const FLY: [number, number] = [beatF(59.5), beatF(61.7)];
/** Where the friends wait, off to the right of the phone. */
export const FRIENDS: Record<Exclude<Who, 'you'>, Pt> = { jake: { x: 1950, y: 700 }, ryan: { x: 1690, y: 1090 }, emily: { x: 2210, y: 1090 } };
export const LAND: Record<Exclude<Who, 'you'>, number> = { jake: beatF(62.5), emily: beatF(63), ryan: beatF(63.5) };
const REPLY: Record<Exclude<Who, 'you'>, { text: string; dx: number; dy: number }> = {
  jake: { text: 'I’m in!', dx: 100, dy: -150 }, emily: { text: 'omw at 8', dx: -150, dy: 150 }, ryan: { text: 'See you there', dx: -215, dy: 150 },
};
const SPLIT: Pt = { x: 1950, y: 930 };
const P0: Pt = { x: CARD0.x + CARD0.w / 2, y: CARD0.y + CARD0.h / 2 - 60 };
const planePath = (t: number) => bez3(P0, { x: 860, y: 300 }, { x: 1450, y: 380 }, SPLIT, t);
const flyT = (f: number) => interpolate(f, FLY, [0, 1], { ...clamp, easing: Easing.bezier(0.45, 0.05, 0.25, 1) });
/** Where the plane is (for the camera to follow). */
export const planeAt = (f: number): Pt => planePath(flyT(f));

const Plane: React.FC<{ p: Pt; angle: number; scale: number; opacity?: number; tint?: string }> = ({ p, angle, scale, opacity = 1, tint }) => (
  <svg width={180} height={110} viewBox="0 0 180 110" style={{
    position: 'absolute', left: p.x - 90, top: p.y - 55, transform: `rotate(${angle}deg) scale(${scale})`, overflow: 'visible', opacity,
    filter: `drop-shadow(0 0 18px ${tint ?? 'rgba(160,200,255,.7)'}) drop-shadow(0 20px 30px rgba(0,0,0,.5))`,
  }}>
    {/* a folded paper plane: three faces, the folds in shade */}
    <polygon points="176,30 6,4 62,66" fill="#ffffff" stroke="#c9d6e6" strokeWidth={2.5} strokeLinejoin="round" />
    <polygon points="176,30 62,66 78,102" fill="#cdd8e6" stroke="#b7c4d6" strokeWidth={2.5} strokeLinejoin="round" />
    <polygon points="176,30 6,4 50,44" fill="#eef3f9" stroke="#c9d6e6" strokeWidth={2} strokeLinejoin="round" />
    {tint && <circle cx={150} cy={34} r={9} fill={tint} />}
  </svg>
);
const angleOf = (path: (t: number) => Pt, t: number) => {
  const a = path(Math.max(0, t - 0.01)), b = path(Math.min(1, t + 0.01));
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
};

/** The invite lifts off the screen, folds into a paper plane, and flies to the friends; there it splits in three. */
export const Invite: React.FC = () => {
  const f = useCurrentFrame();
  if (f < LIFT - 1) return null;
  const lift = interpolate(f, [LIFT, FOLD[0]], [0, 1], { ...clamp, easing: EASE.out });
  const fold = interpolate(f, FOLD, [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
  const card = f < FOLD[1] && (
    <div style={{
      position: 'absolute', left: CARD0.x, top: CARD0.y - 70 * lift, width: CARD0.w, height: CARD0.h, borderRadius: 26,
      transform: `scale(${(1 + 0.12 * lift) * (1 - 0.55 * fold)}, ${(1 + 0.12 * lift) * (1 - 0.96 * fold)}) rotate(${-8 * fold}deg)`, transformOrigin: '50% 50%',
      background: 'linear-gradient(160deg, #1f8bff, #0a6cff)', color: '#fff', fontFamily: FONT, padding: '26px 34px', boxSizing: 'border-box',
      opacity: interpolate(f, [LIFT, LIFT + 4], [0, 1], clamp), boxShadow: `0 ${20 + 40 * lift}px ${40 + 60 * lift}px rgba(0,0,0,.55), 0 0 ${60 * lift}px rgba(10,132,255,.6)`,
      filter: fold > 0.5 ? `blur(${(fold - 0.5) * 6}px)` : undefined,
    }}>
      <div style={{ fontWeight: 800, fontSize: 50, letterSpacing: '-0.02em', lineHeight: 1.1 }}>Let’s meet at Handcraft</div>
      <div style={{ fontWeight: 500, fontSize: 34, opacity: 0.9, marginTop: 8 }}>367 3rd Avenue, Manhattan</div>
      <div style={{ fontWeight: 700, fontSize: 40, marginTop: 4 }}>Fri, Dec 4 · 8:00 PM</div>
    </div>
  );
  // the plane: springs out of the fold, flies the arc, and over the friends splits in three, one each
  const t = flyT(f);
  const pop = f < FOLD[1] ? 0 : spring({ frame: f - FOLD[1], fps: 30, config: { damping: 10, stiffness: 200, mass: 0.6 } });
  const boost = interpolate(t, [0, 0.25, 0.8, 1], [1, 1.5, 1.5, 1.1], clamp);
  const main = f >= FOLD[1] && f < FLY[1] + 1;
  // the trail behind it
  const trail = main && t > 0.02 ? Array.from({ length: 18 }, (_, i) => {
    const a = planePath(Math.max(0, t - (i + 1) * 0.02)), b = planePath(Math.max(0, t - i * 0.02));
    return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#d6e8ff" strokeWidth={16 - i * 0.8} strokeLinecap="round" opacity={(1 - i / 18) * 0.6} />;
  }) : null;
  const kids = (Object.keys(FRIENDS) as (keyof typeof FRIENDS)[]).map((w) => {
    const end = LAND[w];
    if (f < FLY[1] || f > end + 2) return null;
    const path = (u: number) => bez2(SPLIT, { x: (SPLIT.x + FRIENDS[w].x) / 2 + (w === 'jake' ? 160 : w === 'emily' ? 200 : -200), y: (SPLIT.y + FRIENDS[w].y) / 2 - 140 }, FRIENDS[w], u);
    const u = interpolate(f, [FLY[1], end], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
    return <Plane key={w} p={path(u)} angle={angleOf(path, u)} scale={1.05 * (1 - 0.6 * u)} tint={FRIEND[w].color} opacity={interpolate(u, [0.85, 1], [1, 0], clamp)} />;
  });
  return (
    <>
      {card}
      <svg width={4000} height={2000} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>{trail}</svg>
      {main && <Plane p={planePath(t)} angle={angleOf(planePath, t)} scale={1.7 * pop * boost} opacity={interpolate(f, [FLY[1] - 3, FLY[1] + 1], [1, 0], clamp)} />}
      {kids}
    </>
  );
};

// ---------------------------------------------------------------- the friends, their answers, the merge (world px)
/** The middle, where everyone comes together (and the wordmark stands). */
export const MID: Pt = { x: 1250, y: 960 };
export const SHRINK: [number, number] = [beatF(65), beatF(66.2)];
export const GATHER: [number, number] = [beatF(65.9), beatF(68)];
export const MERGE = beatF(68);
const DOT_R = 80;
/** You: the phone's middle. */
const YOU0: Pt = { x: 540, y: 960 };
const bubbleOut = beatF(65.5);

/** How small the phone has got (1: as it is): it shrinks into your dot. */
export const phoneScale = (f: number) => interpolate(f, SHRINK, [1, 0.06], { ...clamp, easing: Easing.inOut(Easing.cubic) });

const gatherPos = (who: Who, f: number): Pt => {
  const from = who === 'you' ? YOU0 : FRIENDS[who];
  const u = interpolate(f, GATHER, [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  // each swings in on its own curve (so they arrive spiralling, not in straight lines)
  const bend: Record<Who, Pt> = { you: { x: 0, y: -210 }, jake: { x: 130, y: -130 }, ryan: { x: -100, y: 190 }, emily: { x: 150, y: 150 } };
  const c = { x: (from.x + MID.x) / 2 + bend[who].x, y: (from.y + MID.y) / 2 + bend[who].y };
  return bez2(from, c, MID, u);
};

export const Friends: React.FC = () => {
  const f = useCurrentFrame();
  if (f < beatF(56) || f > MERGE + 2) return null;
  const all: Who[] = ['jake', 'ryan', 'emily', 'you']; // (you drawn last: the blue one on top as they meet)
  return (
    <>
      {all.map((who) => {
        if (who === 'you' && f < SHRINK[1] - 6) return null;
        const F = FRIEND[who];
        const p = gatherPos(who, f);
        const landed = who === 'you' ? SHRINK[1] - 6 : LAND[who];
        // waiting faintly until the invite arrives; then lit, with a pop
        const lit = f < landed ? 0 : spring({ frame: f - landed, fps: 30, config: { damping: 9, stiffness: 220, mass: 0.6 } });
        const base = who === 'you' ? interpolate(f, [SHRINK[1] - 6, SHRINK[1]], [0, 1], clamp) : interpolate(f, [beatF(56), beatF(58)], [0, 0.45], clamp);
        const o = Math.max(base, Math.min(1, lit));
        const r = DOT_R * (who === 'you' ? 1 : 0.86 + 0.14 * Math.min(1.2, lit));
        const ring = interpolate(f - landed, [0, 16], [0, 1], clamp);
        const reply = who !== 'you' ? REPLY[who] : null;
        const rs = reply ? spring({ frame: f - landed - 3, fps: 30, config: { damping: 12, stiffness: 200, mass: 0.6 } }) : 0;
        const ro = reply ? interpolate(f, [landed + 3, landed + 8, bubbleOut, bubbleOut + 10], [0, 1, 1, 0], clamp) : 0;
        const tail = f > GATHER[0] + 2 && f < MERGE ? [1, 2, 3, 4, 5, 6].map((k) => ({ p: gatherPos(who, f - k * 0.8), k })) : [];
        return (
          <React.Fragment key={who}>
            {tail.map(({ p: q, k }) => (
              <div key={k} style={{ position: 'absolute', left: q.x - r * (1 - k * 0.1), top: q.y - r * (1 - k * 0.1), width: r * 2 * (1 - k * 0.1), height: r * 2 * (1 - k * 0.1), borderRadius: '50%', background: F.color, opacity: 0.32 * (1 - k / 7), filter: 'blur(6px)' }} />
            ))}
            {f >= landed && ring < 1 && (
              <div style={{ position: 'absolute', left: p.x - r * (1 + ring * 1.4), top: p.y - r * (1 + ring * 1.4), width: r * 2 * (1 + ring * 1.4), height: r * 2 * (1 + ring * 1.4), borderRadius: '50%', border: `6px solid ${F.color}`, opacity: 0.8 * (1 - ring), boxSizing: 'border-box' }} />
            )}
            <div style={{
              position: 'absolute', left: p.x - r, top: p.y - r, width: r * 2, height: r * 2, borderRadius: '50%', opacity: o,
              background: F.color, border: `${r * 0.1}px solid #fff`, boxSizing: 'border-box', display: 'grid', placeItems: 'center',
              color: '#fff', fontFamily: FONT, fontWeight: 700, fontSize: r * 0.9, boxShadow: `0 16px 40px rgba(0,0,0,.55), 0 0 ${50 * Math.min(1, lit)}px ${F.color}`,
              filter: lit > 0 || who === 'you' ? undefined : 'saturate(.4) brightness(.7)',
            }}>{F.initial}</div>
            {who !== 'you' && f < GATHER[0] + 4 && (
              <div style={{ position: 'absolute', left: p.x - 150, top: p.y + r + 14, width: 300, textAlign: 'center', fontFamily: FONT, fontWeight: 600, fontSize: 40, color: 'rgba(255,255,255,.8)', opacity: o * interpolate(f, [GATHER[0] - 6, GATHER[0] + 4], [1, 0], clamp) }}>{F.name}</div>
            )}
            {reply && ro > 0 && (
              <div style={{
                position: 'absolute', left: p.x + reply.dx, top: p.y + reply.dy, opacity: ro, transform: `scale(${0.6 + 0.4 * rs})`, transformOrigin: reply.dx < 0 ? '80% 0%' : '0% 100%',
                padding: '18px 34px 22px', borderRadius: 44, background: '#2c2c31', color: '#fff', fontFamily: FONT, fontWeight: 600, fontSize: 64, letterSpacing: '-0.02em', whiteSpace: 'nowrap',
                boxShadow: '0 20px 50px rgba(0,0,0,.5)', border: `2px solid ${F.color}88`,
              }}>{reply.text}</div>
            )}
          </React.Fragment>
        );
      })}
    </>
  );
};

// ---------------------------------------------------------------- the sign-off (world px, around MID)
const WORD = 'meet';
const SIZE = 210;
const DOTS = SIZE * 0.34;
const WORD_AT = MERGE + 6;
const TAG = beatF(70);
const COMING = beatF(72);
const ALSO = beatF(74);

export const SignOff: React.FC = () => {
  const f = useCurrentFrame();
  const cx = MID.x, cy = MID.y - 40;
  const rowRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const [handle] = useState(() => delayRender('sign-off: measure'));
  const [dotAt, setDotAt] = useState<Pt | null>(null);
  useEffect(() => {
    document.fonts.ready.then(() => {
      const row = rowRef.current, dot = dotRef.current;
      if (row && dot) setDotAt({ x: row.offsetLeft + dot.offsetLeft + DOTS / 2, y: row.offsetTop + dot.offsetTop + DOTS / 2 });
      else continueRender(handle);
    });
  }, [handle]);
  useEffect(() => { if (dotAt) continueRender(handle); }, [dotAt, handle]);
  // the four arrive: a flash, one blue dot that swells, then glides into its place as the wordmark's dot
  const swell = spring({ frame: f - MERGE, fps: 30, config: { damping: 10, stiffness: 160, mass: 0.8 } });
  const glide = interpolate(f, [WORD_AT - 2, WORD_AT + 20], [0, 1], { ...clamp, easing: Easing.bezier(0.16, 1, 0.3, 1) });
  const dx = dotAt?.x ?? cx, dy = dotAt?.y ?? cy;
  const at = lerp(MID, { x: dx, y: dy }, glide);
  const size = interpolate(glide, [0, 1], [DOT_R * 2.3 * swell, DOTS]);
  const flash = interpolate(f - MERGE, [0, 3, 18], [0, 1, 0], clamp);
  const ring = interpolate(f - MERGE, [0, 22], [0, 1], clamp);
  const tag = interpolate(f, [TAG, TAG + 18], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const lift = interpolate(f, [COMING - 6, COMING + 22], [0, -80], { ...clamp, easing: Easing.bezier(0.45, 0, 0.15, 1) });
  const coming = interpolate(f, [COMING, COMING + 18], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const also = f < ALSO ? 0 : spring({ frame: f - ALSO, fps: 30, config: { damping: 12, stiffness: 170, mass: 0.7 } });
  const alsoIn = interpolate(f, [ALSO, ALSO + 8], [0, 1], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: 4000, height: 2000, transform: `translateY(${lift}px)` }}>
      {f >= MERGE && ring < 1 && <div style={{ position: 'absolute', left: MID.x - 400 * ring - 60, top: MID.y - 400 * ring - 60, width: 800 * ring + 120, height: 800 * ring + 120, borderRadius: '50%', border: `${8 * (1 - ring) + 1}px solid rgba(120,180,255,.9)`, opacity: 1 - ring, boxSizing: 'border-box' }} />}
      {flash > 0 && <div style={{ position: 'absolute', left: MID.x - 500, top: MID.y - 500, width: 1000, height: 1000, borderRadius: '50%', background: 'radial-gradient(closest-side, rgba(255,255,255,.95), rgba(120,180,255,.5) 30%, rgba(10,132,255,0) 70%)', opacity: flash }} />}
      {f >= MERGE && <div style={{
        position: 'absolute', left: at.x - size / 2, top: at.y - size / 2, width: size, height: size, borderRadius: '50%',
        background: `radial-gradient(circle at 35% 30%, #5db2ff, ${C.accentOnBlack} 60%)`, boxShadow: `0 0 ${interpolate(glide, [0, 1], [90, 30])}px rgba(10,132,255,${interpolate(glide, [0, 1], [0.8, 0.45])})`,
      }} />}
      {/* "meet": each letter lands from big and blurred, the dot's place kept for the dot */}
      <div ref={rowRef} style={{ position: 'absolute', left: cx - 800, width: 1600, top: cy - SIZE * 0.62, display: 'flex', justifyContent: 'center', alignItems: 'baseline', fontFamily: FONT, fontWeight: 800, fontSize: SIZE, letterSpacing: '-0.035em', color: C.white, lineHeight: 1, whiteSpace: 'nowrap' }}>
        {WORD.split('').map((ch, i) => {
          const t = interpolate(f, [WORD_AT + i * 3, WORD_AT + i * 3 + 14], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
          return <span key={i} style={{ display: 'inline-block', opacity: t, transform: `scale(${1 + (1 - t) * 0.9})`, filter: t < 1 ? `blur(${(1 - t) * 18}px)` : undefined, transformOrigin: '50% 70%' }}>{ch}</span>;
        })}
        <span ref={dotRef} style={{ display: 'inline-block', width: DOTS, height: DOTS, marginLeft: SIZE * 0.07 }} />
      </div>
      <div style={{ position: 'absolute', left: cx - 700, width: 1400, top: cy + 190, textAlign: 'center', fontFamily: FONT, fontWeight: 800, fontSize: 84, letterSpacing: '-0.035em', color: C.white, opacity: tag, transform: `translateY(${(1 - tag) * 24}px)`, filter: tag < 1 ? `blur(${(1 - tag) * 8}px)` : undefined }}>
        Meet in the <span style={{ color: C.accentOnBlack }}>middle.</span>
      </div>
      <div style={{ position: 'absolute', left: cx - 700, width: 1400, top: cy + 345, textAlign: 'center', fontFamily: FONT, fontWeight: 600, fontSize: 60, letterSpacing: '-0.02em', color: 'rgba(255,255,255,0.88)', opacity: coming, transform: `translateY(${(1 - coming) * 24}px)`, filter: coming < 1 ? `blur(${(1 - coming) * 8}px)` : undefined }}>
        Coming to an App Store near you
      </div>
      <div style={{ position: 'absolute', left: cx - 700, width: 1400, top: cy + 435, textAlign: 'center', fontFamily: FONT, fontWeight: 700, fontSize: 54, letterSpacing: '-0.02em', color: C.accentOnBlack, opacity: alsoIn, transform: `scale(${interpolate(also, [0, 1], [0.8, 1])})`, transformOrigin: '50% 60%', filter: alsoIn < 1 ? `blur(${(1 - alsoIn) * 6}px)` : undefined }}>
        Play Store as well!
      </div>
    </div>
  );
};
export const SIGNOFF_BEATS = { merge: MERGE, word: WORD_AT, tag: TAG, coming: COMING, also: ALSO };
