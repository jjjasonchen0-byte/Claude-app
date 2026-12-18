// Shot 6, the routes (card quad-split-parallel-scenes): a hard cut on the drop to a 2×2 split, one
// person's trip in each quarter (You, Olivia / Ben, Chloe): their map, their row tapped open, their
// route staying lit as the others dim. The taps 5 frames apart (never two on one frame); from k52 a
// second round: each quarter pushes in on its route, again staggered.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Finger } from '../../kit';
import { Footage2, M, tapF } from '../kit2';
import { E2, L, beat, lerp, seg } from '../theme2';
import { K, SCREEN_H, SCREEN_W } from '../../theme';

export const ROUTES_FROM = beat(48);
export const ROUTES_DUR = beat(56) - ROUTES_FROM;
/** Shot frames: each quarter's tap, and its push-in (from k52). */
export const ROUTES_TAPS = [3, 8, 13, 18];
export const ROUTES_PUSH = [0, 4, 8, 12].map((d) => beat(52) - ROUTES_FROM + d);

const GUT = 8; // the gutter between quarters
const QW = (1080 - GUT) / 2, QH = (1920 - GUT) / 2;
const Z = QW / SCREEN_W; // screen px → quarter px (an app px is K·Z ≈ 1.38 px)
/** The top of the screen shown (app px): below the status bar, the map and the sheet's first row. */
const Y0 = 64;

const Quarter: React.FC<{ i: number; f: number }> = ({ i, f }) => {
  const clip = `ways-${i}`;
  const w = M[clip];
  // (Ben's clip goes on into his itinerary: held before the sheet is pulled up)
  const last = w.pull ? w.pull.frame : M.frames[clip];
  const n = Math.min(last, f - ROUTES_TAPS[i] + tapF(w.tap));
  // the push-in, about the middle of the map (where the trip is)
  const push = seg(f, ROUTES_PUSH[i], ROUTES_PUSH[i] + 22, E2.outCubic);
  // (and a slow drift in through the whole shot, so no quarter ever sits quite still)
  const s = lerp(push, 1, 1.2) * (1 + 0.035 * E2.inOutSin(Math.min(1, f / ROUTES_DUR)));
  const fx = QW / 2, fy = ((w.sheetTop + 150) / 2 - Y0) * K * Z;
  const finger = (part: 'hand' | 'shadow') => (
    <Finger part={part} x={w.tap.x} y={w.tap.y} at={ROUTES_TAPS[i] - 9} down={ROUTES_TAPS[i] - 2} up={ROUTES_TAPS[i]} leave={ROUTES_TAPS[i] + 11} />
  );
  return (
    <div style={{
      position: 'absolute', left: (i % 2) * (QW + GUT), top: Math.floor(i / 2) * (QH + GUT), width: QW, height: QH,
      overflow: 'hidden', borderRadius: 26, background: '#fff', isolation: 'isolate',
    }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${s})`, transformOrigin: `${fx}px ${fy}px` }}>
        <div style={{ position: 'absolute', left: 0, top: -Y0 * K * Z, width: SCREEN_W, height: SCREEN_H, zoom: Z }}>
          <Footage2 clip={clip} n={n} bars={false} />
          <div style={{ position: 'absolute', inset: 0, zIndex: 45 }}>{finger('shadow')}</div>
          <div style={{ position: 'absolute', inset: 0, zIndex: 46 }}>{finger('hand')}</div>
        </div>
      </div>
    </div>
  );
};

export const Routes: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: L.stage }}>
      {[0, 1, 2, 3].map((i) => <Quarter key={i} i={i} f={f} />)}
    </AbsoluteFill>
  );
};
