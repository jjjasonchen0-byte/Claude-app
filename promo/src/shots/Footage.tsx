// The app shots: real footage of Meet (captured frame by frame), each carried by one camera move.
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { Camera, Caption, Finger, Footage, Lens, Phone, Stage, camAt, type Key } from '../kit';
import { BEZEL, EASE, K, PHONE_X, PHONE_Y, clamp, onScreen } from '../theme';
import { CAP } from '../captures';
import { shot } from '../timeline';
import { MODES_CAM0, RACE_A0, RACE_CAM0, RACE_HAND } from '../handoff';

const F = CAP.frames || {};
const at = (p: { x: number; y: number }) => onScreen(p.x, p.y);

/** A phone on the stage, filmed by a moving camera, showing one clip frame (or anything else). */
const PhoneShot: React.FC<{ keys: Key[]; children: React.ReactNode; over?: React.ReactNode; glow?: number; enter?: number }> = ({ keys, children, over, glow, enter = 0 }) => {
  const f = useCurrentFrame();
  const cam = camAt(f, keys);
  // (enter: the phone comes up out of the dark over this many frames, out of focus at first)
  const e = enter ? interpolate(f, [0, enter], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) }) : 1;
  return (
    <Stage glow={glow}>
      <AbsoluteFill style={e < 1 ? { opacity: e, filter: `blur(${(1 - e) * 10}px)` } : undefined}>
        <Camera cam={cam}>
          <Phone>{children}</Phone>
        </Camera>
      </AbsoluteFill>
      <Lens zoom={cam.zoom} />
      {over}
    </Stage>
  );
};

/** The next shot's first frame of footage, coming up over this one's as the camera carries on into it. */
const into = (f: number, dur: number) => interpolate(f, [dur - 12, dur - 3], [0, 1], { ...clamp, easing: Easing.inOut(Easing.sin) });

// ---------------------------------------------------------------- 4. crew: Ryan, added from the map

const crewA = (CAP.crew.tapUse.frame ?? 37) + 12; // close on the map: the tap, the address, "Use this address"
const crewBFrom = (CAP.crew.tapAdd.frame ?? 90) + 2; // (the name typed off camera) the sheet comes back down with Ryan in
const crewB = (F.crew ?? 165) - crewBFrom + 1;
export const CREW_DUR = crewA + crewB + 10;
/** The dive in out of the headline's dark (frames). */
const DIVE = 14;
/** The pull back from the map to the whole phone, through the name being typed (4× as fast). */
const PULL0 = crewA - 4, PULL1 = crewA + 12;
/** How long the push into the next shot's macro on the rows takes, at the end. */
const PUSH = 18;
export const CREW_BLUR: [number, number][] = [[2, DIVE - 2], [PULL0 + 3, PULL1 - 3]];

export const Crew: React.FC = () => {
  const f = useCurrentFrame();
  const dur = shot('crew').dur;
  const n = f < PULL0 ? f + 1 : f < PULL1 ? interpolate(f, [PULL0, PULL1], [PULL0 + 1, crewBFrom + (PULL1 - crewA)]) : crewBFrom + (f - crewA);
  const tap = at(CAP.crew.tapMap);
  const keys: Key[] = [
    // out of the dark (where the headline flew past): the whole phone, far off, and a dive into the map…
    { f: 0, cam: { x: 540, y: 900, zoom: 0.56, rx: 0, ry: -6, rz: 0 } },
    { f: DIVE, cam: { x: tap.x + 40, y: tap.y + 80, zoom: 1.5, ry: -6 }, ease: Easing.bezier(0.5, 0, 0.2, 1) },
    // …close on the map for the tap and the address…
    { f: PULL0, cam: { x: tap.x + 20, y: tap.y + 60, zoom: 1.68, ry: 2 }, ease: Easing.inOut(Easing.sin) },
    // …back out to the whole phone (Ryan is in), turning slowly…
    { f: PULL1, cam: { x: 540, y: 930, zoom: 0.72, ry: -14, rx: 4 }, ease: Easing.inOut(Easing.cubic) },
    { f: dur - PUSH, cam: { x: 540, y: 912, zoom: 0.75, ry: 4, rx: 2 }, ease: Easing.inOut(Easing.sin) },
    // …and in, onto the rows, where the next shot picks up
    { f: dur, cam: MODES_CAM0, ease: Easing.inOut(Easing.cubic) },
  ];
  return (
    <PhoneShot keys={keys} enter={8} over={<Caption text="Add your *crew.*" at={PULL1 - 2} out={dur - PUSH - 2} top={170} />}>
      <Footage clip="crew" n={n} />
      {f >= dur - 13 && <Footage clip="modes" n={1} style={{ opacity: into(f, dur) }} />}
      {f < PULL0 + 2 && <Finger x={CAP.crew.tapMap.x} y={CAP.crew.tapMap.y} at={(CAP.crew.tapMap.frame ?? 15) - 8} down={CAP.crew.tapMap.frame ?? 15} />}
      {f < PULL0 + 2 && <Finger x={CAP.crew.tapUse.x} y={CAP.crew.tapUse.y} at={(CAP.crew.tapUse.frame ?? 37) - 8} down={CAP.crew.tapUse.frame ?? 37} from={{ x: CAP.crew.tapUse.x + 40, y: CAP.crew.tapUse.y + 90 }} />}
    </PhoneShot>
  );
};

// ---------------------------------------------------------------- 5. modes: Jake walks → bikes

export const MODES_DUR = (F.modes ?? 78) + 6;
/** The pull back to the whole sheet at the end, where the race picks up. */
const BACK = 20;
export const Modes: React.FC = () => {
  const f = useCurrentFrame();
  const dur = shot('modes').dur;
  // opening where the crew shot's push ends: the macro on the rows, drifting in; then back out to the sheet
  const keys: Key[] = [
    { f: 0, cam: MODES_CAM0 },
    { f: dur - BACK, cam: { x: MODES_CAM0.x + 10, y: MODES_CAM0.y + 10, zoom: 2.14, rz: 0 }, ease: Easing.inOut(Easing.sin) },
    { f: dur, cam: RACE_CAM0, ease: Easing.inOut(Easing.cubic) },
  ];
  return (
    <PhoneShot keys={keys}>
      <Footage clip="modes" n={f + 1} />
      {f >= dur - 13 && <Footage clip="go" n={RACE_A0} style={{ opacity: into(f, dur) }} />}
      <Finger x={CAP.modes.tapPill.x} y={CAP.modes.tapPill.y} at={(CAP.modes.tapPill.frame ?? 12) - 8} down={CAP.modes.tapPill.frame ?? 12} from={{ x: CAP.modes.tapPill.x + 50, y: CAP.modes.tapPill.y + 120 }} />
      <Finger x={CAP.modes.tapBike.x} y={CAP.modes.tapBike.y} at={(CAP.modes.tapBike.frame ?? 38) - 8} down={CAP.modes.tapBike.frame ?? 38} from={{ x: CAP.modes.tapBike.x + 60, y: CAP.modes.tapBike.y + 80 }} />
      {/* the race's hand, already reaching in for the sheet */}
      <Finger x={RACE_HAND.x} y={RACE_HAND.y} at={dur + RACE_HAND.at} down={dur + RACE_HAND.down} up={dur + RACE_HAND.up} leave={dur + RACE_HAND.leave} />
    </PhoneShot>
  );
};

export { BEZEL, EASE, K, PHONE_X, PHONE_Y, clamp, interpolate, Img, staticFile, AbsoluteFill };
