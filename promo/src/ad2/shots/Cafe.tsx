// Shot 4, a café: Drinks → Cafés → Fairest → Outro in real time, the sort and the scroll to Outro sped
// up a little (the dull stretch), the camera drifting with the finger. The phone sits low enough for
// the words above it.
import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { Finger } from '../../kit';
import { Caption2, Footage2, M, PhoneShot2, tapF, type Key } from '../kit2';
import { E2, beat, clamp } from '../theme2';

export const CAFE_FROM = beat(31);
export const CAFE_DUR = beat(40) - CAFE_FROM;

/** Shot frame → clip frame: real time, the first stretch at 1.5× (each tap on a knot). The list then holds
 * on Outro while the finger comes in, and the shot ends on the press: the tap lands on the cut (k40), and
 * the next shot opens on Outro's page with Google's card loaded (no loading state is ever shown). */
const c = M.cafe;
const TK: [number, number][] = [
  [0, tapF(c.tapDrinks) - 15],
  [15, tapF(c.tapDrinks)],
  [45, tapF(c.tapCafes)],
  [69, tapF(c.tapFair)],
  [69 + (c.tapOutro.frame - tapF(c.tapFair)), c.tapOutro.frame],
  [CAFE_DUR, c.tapOutro.frame],
];
const clipAt = (f: number) => interpolate(f, TK.map((k) => k[0]), TK.map((k) => k[1]), clamp);
/** The shot frame of each tap. */
export const CAFE_TAPS = [15, 45, 69, CAFE_DUR];

/** The camera: the phone a little below the middle (room for the words), turning gently with the taps. */
const cy = (z: number) => 122.5 + (960 - 250) / z; // keeps the phone's top 250 px down
export const Cafe: React.FC = () => {
  const f = useCurrentFrame();
  const n = clipAt(f);
  const taps = [c.tapDrinks, c.tapCafes, c.tapFair, c.tapOutro];
  const keys: Key[] = [
    { f: 0, cam: { x: 540, y: cy(0.95), zoom: 0.95, ry: -5, rx: 2 } },
    { f: 50, cam: { x: 548, y: cy(0.97), zoom: 0.97, ry: 0, rx: 1 }, ease: E2.inOutSin },
    { f: CAFE_DUR, cam: { x: 536, y: cy(1.0), zoom: 1.0, ry: 4, rx: 0 }, ease: E2.inOutSin },
  ];
  return (
    <PhoneShot2 keys={keys} over={<Caption2 text="Pick a *café.*" at={4} out={CAFE_DUR - 16} top={96} />}>
      <Footage2 clip="cafe" n={n} time="10:16" />
      {taps.map((p, i) => (
        <Finger key={i} x={p.x} y={p.y} at={CAFE_TAPS[i] - 10} down={CAFE_TAPS[i] - 2} up={CAFE_TAPS[i]} leave={CAFE_TAPS[i] + (i < 3 ? 9 : 11)} />
      ))}
    </PhoneShot2>
  );
};

