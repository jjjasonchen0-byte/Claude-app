// Shot 8, the end (cards logo-shrink-wordmark-lockup and marker-underline-title, demos
// LogoShrinkWordmarkLockup.tsx and MarkerUnderlineTitle.tsx): a big notched blue ring (the meeting
// point) collapses into a solid dot with a slight overshoot as it lands (k66), the dot moves right to
// its place after "meet" while the letters slide in one by one, "Everyone's way there." fades in whole,
// and a blue marker stroke draws itself under "way there". Then it holds while the music fades.
// Card values kept: scale 5.4 → 1 over 0.02–0.28 of the card (inOutCubic) with a sin·0.06 brake over
// 0.26–0.37, the notch healing over 0.10–0.28 (inOutQuad), the shift over 0.34–0.47, letters at
// 0.46 + i·0.035 for 0.10 each (opacity, x 8 → 0 design px), the tagline whole over 0.72–0.84; the stroke
// 4–8 f after the line settles, 10 f, ease-out, a varying-width rough polygon (seeded).
import React, { useEffect, useRef, useState } from 'react';
import { continueRender, delayRender, useCurrentFrame } from 'remotion';
import { LightStage } from '../kit2';
import { E2, FONT, L, beat, lerp, seg } from '../theme2';

export const END_FROM = beat(64);
export const END_DUR = beat(80) - END_FROM;
/** The card's own clock: 160 f long, started so that the ring lands (0.28) on k66. */
const CARD = 160;
export const END_LAND = beat(66) - END_FROM;
const c0 = END_LAND - 0.28 * CARD;
const ct = (f: number) => (f - c0) / CARD;
/** The marker: 6 f after the tagline has settled. */
export const END_MARK = Math.round(c0 + 0.84 * CARD + 6);

const SIZE = 190;
const DOT = SIZE * 0.34;
const D = 2.25; // the card's design px → ours
const CY = 880;

const mulberry32 = (a: number) => () => {
  let t = (a += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** A marker's stroke along `len`: a centre line with a slight wave, its width full in the middle and tapering at the end. */
const buildStroke = (len: number, seed: number) => {
  const rand = mulberry32(seed);
  const N = 40;
  const top: string[] = [], bot: string[] = [];
  const wob = Array.from({ length: N + 1 }, () => rand() - 0.5);
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = t * len;
    const mid = 16 - t * 3 + Math.sin(t * Math.PI * 1.6 + 0.4) * 2.2 + wob[i] * 1.4;
    const wBase = 13 + Math.sin(t * Math.PI) * 5 - Math.max(0, t - 0.86) * 40;
    const w = Math.max(2.2, wBase + wob[i] * 2.6);
    top.push(`${x.toFixed(1)},${(mid - w / 2).toFixed(1)}`);
    bot.push(`${x.toFixed(1)},${(mid + w / 2).toFixed(1)}`);
  }
  return `M${top.join('L')}L${bot.reverse().join('L')}Z`;
};

const arcPath = (r: number, a0: number, a1: number) => {
  const p = (a: number) => [15 + r * Math.cos((a * Math.PI) / 180), 15 + r * Math.sin((a * Math.PI) / 180)];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  return `M${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} 1 ${x1.toFixed(2)},${y1.toFixed(2)}`;
};
const Arcs: React.FC<{ w: number; color: string; blur?: number; opacity: number }> = ({ w, color, blur, opacity }) => (
  <g opacity={opacity}>
    {[[-32, 122], [148, 302]].map(([a, b], i) => (
      <path key={i} d={arcPath(10.5, a, b)} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" style={blur ? { filter: `blur(${blur}px)` } : undefined} />
    ))}
  </g>
);

export const End: React.FC = () => {
  const f = useCurrentFrame();
  const t = ct(f);
  const rowRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const markRef = useRef<HTMLSpanElement>(null);
  const [handle] = useState(() => delayRender('end: measure'));
  const [m, setM] = useState<{ dotX: number; dotY: number; markW: number } | null>(null);
  useEffect(() => {
    document.fonts.ready.then(() => {
      const row = rowRef.current, dot = dotRef.current, mark = markRef.current;
      if (row && dot && mark) setM({ dotX: row.offsetLeft + dot.offsetLeft + DOT / 2, dotY: row.offsetTop + dot.offsetTop + DOT / 2, markW: mark.offsetWidth });
      else continueRender(handle);
    });
  }, [handle]);
  useEffect(() => { if (m) continueRender(handle); }, [m, handle]);
  const dotX = m?.dotX ?? 700, dotY = m?.dotY ?? CY;
  // the ring: collapsing (with a brake), healing into the dot, then moving over to its place
  const k = seg(t, 0.02, 0.28, E2.inOutCubic);
  const brake = Math.sin(seg(t, 0.26, 0.37) * Math.PI) * 0.06;
  const s = lerp(k, 5.4, 1) * (1 + brake);
  const heal = seg(t, 0.1, 0.28, E2.inOutQuad);
  const shift = seg(t, 0.34, 0.47, E2.inOutCubic);
  const box = DOT * (30 / 26); // (the healed dot, r 13, fills DOT)
  const tag = seg(t, 0.72, 0.84, E2.inOutQuad);
  const draw = seg(f, END_MARK, END_MARK + 10);
  const drawE = 1 - Math.pow(1 - draw, 2.2);
  const markLen = (m?.markW ?? 300) + 24;
  const drift = 1 + 0.025 * E2.inOutSin(Math.min(1, f / END_DUR));
  return (
    <LightStage>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${drift})`, transformOrigin: '50% 48%' }}>
        {/* the mark */}
        <div style={{
          position: 'absolute', left: lerp(shift, 540, dotX) - box / 2, top: dotY - box / 2, width: box, height: box, transform: `scale(${s})`,
        }}>
          <svg viewBox="0 0 30 30" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
            <Arcs w={6.5} color="rgba(0,122,255,.45)" blur={2.5} opacity={1 - heal} />
            <Arcs w={3.4} color={L.accent} opacity={1 - heal * 0.85} />
            <circle cx={15} cy={15} r={13} fill={L.accent} opacity={heal} />
          </svg>
        </div>
        {/* "meet", letter by letter, the dot's place kept for the dot */}
        <div ref={rowRef} style={{
          position: 'absolute', left: 0, right: 0, top: CY - SIZE * 0.66, display: 'flex', justifyContent: 'center', alignItems: 'baseline',
          fontFamily: FONT, fontWeight: 800, fontSize: SIZE, letterSpacing: '-0.035em', color: L.ink, lineHeight: 1, whiteSpace: 'nowrap',
        }}>
          {'meet'.split('').map((ch, i) => {
            const lk = seg(t, 0.46 + i * 0.035, 0.46 + i * 0.035 + 0.1, E2.outCubic);
            return <span key={i} style={{ display: 'inline-block', opacity: lk, transform: `translateX(${lerp(lk, 8 * D, 0)}px)` }}>{ch}</span>;
          })}
          <span ref={dotRef} style={{ display: 'inline-block', width: DOT, height: DOT, marginLeft: SIZE * 0.07 }} />
        </div>
        {/* the line, and the marker under its last words */}
        <div style={{
          position: 'absolute', left: 0, right: 0, top: CY + 140, textAlign: 'center', fontFamily: FONT, fontWeight: 700, fontSize: 76,
          letterSpacing: '-0.03em', color: L.ink, opacity: tag, lineHeight: 1.1,
        }}>
          Everyone’s{' '}
          <span ref={markRef} style={{ position: 'relative', display: 'inline-block' }}>
            <svg width={markLen} height={36} viewBox={`0 0 ${markLen} 36`} style={{ position: 'absolute', left: -12, bottom: -32, overflow: 'visible', zIndex: -1 }}>
              <defs>
                <clipPath id="end-mark-reveal"><rect x={0} y={-20} width={drawE * (markLen + 6)} height={70} /></clipPath>
              </defs>
              {draw > 0 && <path d={buildStroke(markLen, 77)} fill={L.accent} clipPath="url(#end-mark-reveal)" />}
            </svg>
            way there.
          </span>
        </div>
      </div>
    </LightStage>
  );
};
