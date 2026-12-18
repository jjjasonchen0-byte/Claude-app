// Shot 7, Ben's trip: his itinerary close up (the N train towards Coney Island from Astoria–Ditmars
// Blvd, 15 stops, off at 14 St–Union Sq, the walk to Outro), the camera gliding slowly down the rail
// from the departure to the arrival.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { Caption2, Footage2, M, PhoneShot2, at, type Key } from '../kit2';
import { E2, beat, seg } from '../theme2';

export const BEN_FROM = beat(56);
export const BEN_DUR = beat(64) - BEN_FROM;

const w = M['ways-2'];
/** The first clip frame shown: the sheet pulled up and settled. */
const START = (w.pull ? w.pull.frame + w.pull.n + 10 : 70);
const legs = w.itin ?? [];
const top = legs.length ? legs[0].y : 260;
const bottom = legs.length ? legs[legs.length - 1].y + legs[legs.length - 1].h : 460;

export const Ben: React.FC = () => {
  const f = useCurrentFrame();
  // (ending with the arrival a little below the middle, so the whole trip fills the frame)
  const a = at({ x: 200, y: top + 40 }), b = at({ x: 200, y: bottom - 60 });
  const keys: Key[] = [
    { f: 0, cam: { x: a.x, y: a.y, zoom: 1.62, ry: -5, rx: 3 } },
    { f: BEN_DUR, cam: { x: b.x, y: b.y, zoom: 1.74, ry: 3, rx: 1 }, ease: E2.inOutSin },
  ];
  return (
    <PhoneShot2 keys={keys} focusY={0.52} over={
      <>
        {/* a soft white fall-off behind the words: they sit over the app's own text here */}
        <div style={{
          position: 'absolute', left: 0, top: 0, width: 1080, height: 500,
          background: 'linear-gradient(rgba(250,251,252,.96) 0%, rgba(250,251,252,.9) 52%, rgba(250,251,252,0) 100%)',
          opacity: seg(f, 2, 14) * (1 - seg(f, BEN_DUR - 14, BEN_DUR - 2)), // (fading only once the words have gone)
        }} />
        <Caption2 text={'Which train.\nWhich *stop.*'} at={8} out={BEN_DUR - 28} top={130} />
      </>
    }>
      <Footage2 clip="ways-2" n={START + f} time="10:17" />
    </PhoneShot2>
  );
};
