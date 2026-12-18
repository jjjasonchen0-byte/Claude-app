// Shot 2, the plan (card radial-ripple-phone-chips, demo RadialRipplePhoneChips.tsx): the phone small in
// the middle of the light stage, four grey discs breathing behind it out of phase like a ripple; on
// screen the group scrolls slowly down to Leaving and the finger sets the time (k16). Two white chips pop
// in either side of the phone, left first (k12: the four of them, four ways), right later (k17: the
// time). Card values kept: discs (darkest outermost) scale 1 ± 0.06 at 1.5 cycles over the shot, phase
// i·1.7; chip pop outBack over 0.12 of the shot from 0.8, fade over the first 0.08, then a ±3 (design px)
// float; white chip, #2c3038 600, its shadow; the chips never overlap the phone.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { Finger } from '../../kit';
import { Footage2, M, PhoneShot2, tapF, type Key } from '../kit2';
import { CAST, E2, FONT, beat, lerp, seg } from '../theme2';
import { PHONE_H } from '../../theme';

export const PLAN_FROM = beat(10);
export const PLAN_DUR = beat(22) - PLAN_FROM;
/** Shot-local frames: the time box tapped (k16), the chips (k12, k17). */
export const PLAN_TAP = beat(16) - PLAN_FROM;
export const PLAN_CHIPS = [beat(12) - PLAN_FROM, beat(17) - PLAN_FROM];

const S = 1080 / 480; // the card's design px → ours
const DISCS = [
  { d: 1800, color: '#d7dbe1' },
  { d: 1414, color: '#e0e4e9' },
  { d: 1029, color: '#e8ebef' },
  { d: 675, color: '#eef0f3' },
];
const Z0 = 0.66, Z1 = 0.69;
/** The chips: 40 px type (the card's 13 at a phone's reading size), 92 px tall. */
const FS = 40, CH = 92;

const Clock: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#2c3038" strokeWidth={2.2} strokeLinecap="round" style={{ flex: 'none' }}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M12 6.8V12l3.4 2.2" />
  </svg>
);

export const Plan: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / PLAN_DUR;
  // the clip runs so that its tap lands on k16
  const n = f - (PLAN_TAP - tapF(M.plan.tapTime));
  const keys: Key[] = [
    { f: 0, cam: { x: 540, y: 960, zoom: Z0, ry: -3 } },
    { f: PLAN_DUR, cam: { x: 540, y: 960, zoom: Z1, ry: 0 }, ease: E2.inOutSin },
  ];
  const zoom = lerp(E2.inOutSin(t), Z0, Z1);
  // (portrait: there is little room either side of the phone, so the chips sit off its upper-left and
  // lower-right corners, clear of it, the first above its top edge and the second below its bottom)
  const half = (PHONE_H / 2) * zoom;
  const chip = (t0: number, ph: number): React.CSSProperties => {
    const p = seg(f, t0, t0 + 0.12 * PLAN_DUR, E2.outBack);
    const fl = Math.sin(t * Math.PI * 2 * 2 + ph) * 3 * S * seg(f, t0 + 0.12 * PLAN_DUR, t0 + 0.3 * PLAN_DUR);
    return {
      position: 'absolute', display: 'flex', alignItems: 'center', height: CH, borderRadius: 999, background: '#fff', color: '#2c3038',
      font: `600 ${FS}px ${FONT}`, letterSpacing: '-0.015em', whiteSpace: 'nowrap', boxShadow: `0 ${10 * S}px ${26 * S}px rgba(58,64,74,.22)`,
      opacity: seg(f, t0, t0 + 0.08 * PLAN_DUR), transform: `scale(${lerp(p, 0.8, 1)}) translateY(${fl}px)`,
    };
  };
  const discs = (
    <>
      {DISCS.map(({ d, color }, i) => (
        <div key={i} style={{
          position: 'absolute', left: 540 - d / 2, top: 960 - d / 2, width: d, height: d, borderRadius: '50%', background: color,
          transform: `scale(${1 + 0.06 * Math.sin(t * Math.PI * 2 * 1.5 + i * 1.7)})`,
        }} />
      ))}
    </>
  );
  const AV = 54;
  const chips = (
    <>
      <div style={{ ...chip(PLAN_CHIPS[0], 0), right: 540 + 34, top: 960 - half - 40 - CH, padding: '0 34px 0 16px', gap: 16, transformOrigin: '100% 100%' }}>
        <span style={{ display: 'flex' }}>
          {CAST.map((c, i) => (
            <span key={c.name} style={{
              width: AV, height: AV, borderRadius: '50%', marginLeft: i ? -16 : 0, background: c.color, color: '#fff', display: 'grid', placeItems: 'center',
              font: `700 25px ${FONT}`, boxShadow: '0 0 0 4px #fff', position: 'relative', zIndex: 4 - i,
            }}>{c.initial}</span>
          ))}
        </span>
        4 ways
      </div>
      <div style={{ ...chip(PLAN_CHIPS[1], 1.8), left: 540 + 34, top: 960 + half + 40, padding: '0 38px 0 26px', gap: 14, transformOrigin: '0% 0%' }}>
        <Clock size={44} />
        10:30 AM
      </div>
    </>
  );
  const tap = M.plan.tapTime;
  return (
    <PhoneShot2 keys={keys} under={discs} over={chips}>
      <Footage2 clip="plan" n={n} time="10:15" />
      <Finger x={tap.x} y={tap.y} at={PLAN_TAP - 11} down={PLAN_TAP - 2} up={PLAN_TAP} from={{ x: tap.x + 60, y: tap.y + 140 }} />
    </PhoneShot2>
  );
};
