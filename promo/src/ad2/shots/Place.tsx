// Shot 5, the place (card element-body-moves · contact-shadow-lift, demo ContactShadowLift.tsx): Outro's
// page, Google's card on it. On k41 its photos lift off the screen (up 17 app px ≈ 30 px on screen, ×1.08;
// a separate elliptical shadow on the glass growing ×1.72 and fading .55 → .18), hover, and are set down
// on k44, the music's last hit (in-cubic, a 2-frame stall at 0.99, a 5-frame rebound). In the silence
// a finger swipes the page up and taps Get directions (k46), which jumps to Getting there.
// For real footage: where the photos were, the card's white shows while they're up, and the shadow
// comes and goes with the lift (the page has none at rest), so the frames either side match the page.
import React from 'react';
import { Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { AppPx, Finger } from '../../kit';
import { Caption2, Footage2, M, PhoneShot2, tapF, type Key } from '../kit2';
import { E2, beat, clamp } from '../theme2';

export const PLACE_FROM = beat(40);
export const PLACE_DUR = beat(48) - PLACE_FROM;
export const PLACE_LIFT = beat(41) - PLACE_FROM;
export const PLACE_LAND = beat(44) - PLACE_FROM;
export const PLACE_TAP = beat(46) - PLACE_FROM;
const p = M.place;
/** Shot frame → clip frame: the clip's Get directions tap on k46. */
const OFF = tapF(p.tapDirections) - PLACE_TAP;
/** The shot frame the swipe starts moving the page. */
export const PLACE_SWIPE = p.swipe.from + 1 - OFF;

/** How far the page has scrolled (app px) at clip frame n: the swipe (the capture's out-cubic over its
 * frames), then the app's own quick scroll to Getting there after the tap (measured frame by frame). */
const JUMP = [132, 244, 337, 414, 475, 523];
const scrolled = (n: number) => {
  const sw = p.swipe;
  const k = Math.min(1, Math.max(0, (Math.round(n) - sw.from) / sw.n));
  const j = Math.round(n) - tapF(p.tapDirections);
  return sw.by * (1 - Math.pow(1 - k, 3)) + (j < 0 ? 0 : j < JUMP.length ? JUMP[j] : 700);
};
/** The café's web address and phone number on Google's card (app px, before any scroll): out of focus,
 * no web address in the film. */
const CONTACT = [{ x: 76, y: 777, w: 100, h: 27 }, { x: 76, y: 825, w: 124, h: 27 }];

/** Google's photo grid on the card (measured on the footage, app px). */
const PH = { x: 37, y: 337, w: 316, h: 211, r: 9 };
const LY = -17, LS = 1.08;
const outC = Easing.out(Easing.cubic), inC = Easing.in(Easing.cubic);
/** The card's timeline (t from the lift): up 0–10, hover, down to land at `land`, stall 2, rebound 5. */
const motion = (t: number, land: number) => {
  const down = land - 8;
  const y = interpolate(t, [0, 10], [0, LY], { ...clamp, easing: outC }) + interpolate(t, [down, land], [0, -LY], { ...clamp, easing: inC });
  const s = t < down
    ? interpolate(t, [0, 10], [1, LS], { ...clamp, easing: outC })
    : t < land + 2 ? interpolate(t, [down, land], [LS, 0.99], { ...clamp, easing: inC })
    : interpolate(t, [land + 2, land + 7], [0.99, 1], { ...clamp, easing: outC });
  const lift = interpolate(t, [0, 10], [0, 1], { ...clamp, easing: outC }) - interpolate(t, [down, land], [0, 1], { ...clamp, easing: inC });
  return { y, s, lift };
};

const Lift: React.FC<{ n: number; t: number; land: number }> = ({ n, t, land }) => {
  if (t < 0 || t > land + 7) return null;
  const { y, s, lift } = motion(t, land);
  const presence = Math.min(1, t / 3) * interpolate(t, [land, land + 6], [1, 0], clamp);
  const shW = PH.w * 0.88, shH = PH.h * 0.2;
  const src = staticFile(`captures2/raw/place/${String(Math.max(1, Math.min(M.frames.place, Math.round(n)))).padStart(5, '0')}.jpg`);
  return (
    <AppPx style={{ pointerEvents: 'none' }}>
      {/* where the photos were: the card's own white (2 px larger all round: no sliver of their edges) */}
      <div style={{ position: 'absolute', left: PH.x - 2, top: PH.y - 2, width: PH.w + 4, height: PH.h + 4, borderRadius: PH.r + 2, background: '#fff' }} />
      {/* the shadow on the glass */}
      <div style={{
        position: 'absolute', left: PH.x + (PH.w - shW) / 2, top: PH.y + PH.h - shH / 2 - 2, width: shW, height: shH, borderRadius: '50%',
        background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.45) 42%, rgba(0,0,0,0) 72%)',
        transform: `scale(${1 + 0.72 * lift})`, opacity: (0.55 - 0.37 * lift) * presence,
      }} />
      {/* the photos themselves, lifted */}
      <div style={{ position: 'absolute', left: PH.x, top: PH.y, width: PH.w, height: PH.h, borderRadius: PH.r, overflow: 'hidden', transform: `translateY(${y}px) scale(${s})`, boxShadow: 'none' }}>
        <Img src={src} style={{ position: 'absolute', left: -PH.x, top: -PH.y, width: 390, height: 844 }} />
      </div>
    </AppPx>
  );
};

const cy = (z: number, top: number) => 122.5 + (960 - top) / z; // the camera's y that puts the phone's top `top` px down
export const Place: React.FC = () => {
  const f = useCurrentFrame();
  // the app answers the tap ~100 ms after the finger lifts (the capture's answer comes the very next frame):
  // the pressed frame is held 3 frames, so the finger is seen to come off before the page scrolls
  const HOLD = 3;
  const n = f < PLACE_TAP ? f + OFF : Math.max(tapF(p.tapDirections) - 1, f + OFF - HOLD);
  const keys: Key[] = [
    { f: 0, cam: { x: 540, y: cy(0.92, 240), zoom: 0.92, ry: -4, rx: 1 } },
    { f: PLACE_LAND, cam: { x: 544, y: cy(0.96, 240), zoom: 0.96, ry: 1, rx: 0 }, ease: E2.inOutSin },
    // (still until the words have gone, then an easy move in to the swipe and the tap)
    { f: PLACE_LAND + 6, cam: { x: 544, y: cy(0.96, 240), zoom: 0.96, ry: 1, rx: 0 } },
    { f: PLACE_TAP - 3, cam: { x: 566, y: 1150, zoom: 1.12, ry: 3 }, ease: E2.inOutSin },
    { f: PLACE_DUR, cam: { x: 570, y: 1160, zoom: 1.16, ry: 4 }, ease: E2.inOutSin },
  ];
  const sw = p.swipe, tap = p.tapDirections;
  const down = PLACE_SWIPE - 1;
  return (
    <PhoneShot2 keys={keys} over={<Caption2 text="See it *first.*" at={4} out={PLACE_LAND - 8} top={96} />}>
      <Footage2 clip="place" n={n} time="10:16" redact={CONTACT.map((r) => ({ ...r, y: r.y - scrolled(n) }))} />
      <Lift n={n} t={f - PLACE_LIFT} land={PLACE_LAND - PLACE_LIFT} />
      <Finger x={sw.x} y={sw.y} at={down - 9} down={down} up={down + sw.n} leave={down + sw.n + 5}
        path={(g) => ({ x: sw.x, y: sw.y - sw.by * (1 - Math.pow(1 - Math.min(1, Math.max(0, (g - down) / sw.n)), 3)) })} />
      <Finger x={tap.x} y={tap.y} at={PLACE_TAP - 8} down={PLACE_TAP - 2} up={PLACE_TAP} leave={PLACE_TAP + 6} />
    </PhoneShot2>
  );
};
