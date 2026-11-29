// Places: the tabs (card segmented-thumb-hero, on Meet's real sliding highlight) and the place
// screens gliding past at a steep angle (card steep-tilt-glide, demo SteepTiltGlide.tsx). The glide opens
// on the tabs' last frame (the same close-up, flat) and swings out of it to the steep angle: no cut.
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CamCtx, Camera, Caption, Finger, Footage, Lens, Phone, Stage, camAt, type Key } from '../kit';
import { BEZEL, C, H, PHONE_X, PHONE_Y, SCREEN_H, SCREEN_W, W, clamp, onScreen } from '../theme';
import { shot } from '../timeline';
import { CAP } from '../captures';
import { INVITE_OPEN } from './Invite';
import { TABS_C0, TABS_CAM0, TABS_HAND, TABS_PULL } from '../handoff';

const P = CAP.places as typeof CAP.places & { pull: { x: number; y: number; frame: number; to: number } };
const fr = (p?: { frame?: number }, d = 0) => p?.frame ?? d;

// ---------------------------------------------------------------- the tabs

// The edit, as [output frame, clip frame] knots: the pull up in real time, a quick skip while the sheet
// sits still, then the two taps in real time (Fun, then Drinks: the highlight slides out and back).
const PULL = TABS_PULL, DRINKS = fr(P.tapTab1, 106), FOOD = fr(P.tapTab2, 142);
const TK: [number, number][] = [
  [0, TABS_C0], // (pull − 4: where the race hands over)
  [PULL + 34 - (PULL - 4), PULL + 34], // pulled up, settled: everyone's time
  [PULL + 34 - (PULL - 4) + 22, DRINKS - 10], // (skipping ahead 2×)
  [PULL + 34 - (PULL - 4) + 22 + (FOOD + 32 - (DRINKS - 10)), FOOD + 32],
];
export const TABS_DUR = TK[TK.length - 1][0] + 1;
const tabClip = (f: number) => {
  for (let i = 1; i < TK.length; i++) if (f <= TK[i][0]) return interpolate(f, [TK[i - 1][0], TK[i][0]], [TK[i - 1][1], TK[i][1]]);
  return TK[TK.length - 1][1];
};
/** Output frame where clip frame c shows. */
const outOf = (c: number) => {
  for (let i = 1; i < TK.length; i++) if (c <= TK[i][1]) return interpolate(c, [TK[i - 1][1], TK[i][1]], [TK[i - 1][0], TK[i][0]]);
  return TABS_DUR;
};

export const TABS_BEATS = { pull: outOf(PULL), tab1: outOf(DRINKS), tab2: outOf(FOOD) };

const tabKeys = (): Key[] => {
  const midX = (P.tapTab1.x + P.tapTab2.x) / 2;
  const t1 = onScreen(midX, P.tapTab1.y), t2 = onScreen(midX, P.tapTab2.y);
  const oPull = outOf(PULL), oDrinks = outOf(DRINKS), oFood = outOf(FOOD);
  return [
    { f: 0, cam: TABS_CAM0 }, // (where the race's push in ends)
    // following the sheet up: everyone's time
    { f: oPull + 26, cam: { x: 540, y: 820, zoom: 1.02, rz: 0, ry: 0 }, ease: Easing.inOut(Easing.sin) },
    { f: oDrinks - 14, cam: { x: 560, y: 900, zoom: 1.1 }, ease: Easing.inOut(Easing.sin) },
    // into a macro on the tabs, between the two that are tapped: the sliding highlight is the hero (the
    // row drops a little as the shorter list under the first tab settles: the camera goes with it)
    { f: oDrinks - 2, cam: { x: t1.x, y: t1.y + 10, zoom: 2.2 }, ease: Easing.inOut(Easing.cubic) },
    { f: oFood - 4, cam: { x: t1.x - 6, y: t2.y + 10, zoom: 2.28 }, ease: Easing.inOut(Easing.sin) },
    { f: TABS_DUR - 1, cam: { x: t1.x - 12, y: t2.y + 10, zoom: 2.36 }, ease: Easing.inOut(Easing.sin) },
  ];
};

export const Tabs: React.FC = () => {
  const f = useCurrentFrame();
  const n = tabClip(f);
  const oPull = outOf(PULL), oDrinks = outOf(DRINKS), oFood = outOf(FOOD);
  const lift = P.pull?.to ?? 110;
  const cam = camAt(f, tabKeys());
  return (
    <Stage>
      <Camera cam={cam}>
        <Phone>
          <Footage clip="places" n={n} />
          <Finger x={TABS_HAND.x} y={TABS_HAND.y} at={TABS_HAND.at} down={TABS_HAND.down} up={TABS_HAND.up} leave={TABS_HAND.leave}
            path={(g) => ({ x: P.pull?.x ?? 195, y: interpolate(g, [oPull, oPull + 18], [P.pull?.y ?? 700, lift], { ...clamp, easing: Easing.bezier(0.3, 0.6, 0.4, 1) }) })} />
          <Finger x={P.tapTab1.x} y={P.tapTab1.y} at={oDrinks - 10} down={oDrinks} up={oDrinks + 3} leave={oDrinks + 11} />
          <Finger x={P.tapTab2.x} y={P.tapTab2.y} at={oFood - 10} down={oFood} up={oFood + 3} leave={oFood + 11} />
        </Phone>
      </Camera>
      <Lens zoom={cam.zoom} />
    </Stage>
  );
};

// ---------------------------------------------------------------- the glide

/** The place screens, in order (frames of the places clip, each once its page has settled). */
const SCREENS = [fr(P.tapTab2) + 30, fr(P.tapSort, fr(P.tapGroup) + 24) + 26, fr(P.tapSend) - 4, CAP.placesLast]; // (Drinks, the bars by fairness, the bar, the invite)
export const GLIDE_DUR = 111; // (to the beat)
/** The first frames: out of the tabs' close-up (flat, magnified, the same frame of the app) to the steep angle. */
const INTRO = 30;
/** The last frames: the last screen (the invite) turns to face the camera and settles where the next shot opens. */
const SETTLE = 30;
const GAP = 110;
const STRIP_W = SCREENS.length * SCREEN_W + (SCREENS.length - 1) * GAP;
// the fixed camera (demo constants; the angle is the card's identity, −60°)
const CAM = { persp: 1100, origin: '30% 58%', rotY: -60, rotZ: -2, left: '30%', top: '13%', scale: 0.78 };

const Strip: React.FC<{ shade: number; ry: number; rz: number; first: number }> = ({ shade, ry, rz, first }) => (
  <CamCtx.Provider value={{ x: 0, y: 0, zoom: 1, rx: 0, ry, rz }}>
    <div style={{ position: 'relative', width: STRIP_W, height: SCREEN_H }}>
      {SCREENS.map((n, i) => (
        <Phone key={i} x={i * (SCREEN_W + GAP) - BEZEL} y={-BEZEL} glow={0}>
          <Footage clip="places" n={i === 0 ? first : n} />
          <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: shade }} />
        </Phone>
      ))}
    </div>
  </CamCtx.Provider>
);

type View = { lx: number; ry: number; rz: number; scale: number; left: number; top: number };
const Layer: React.FC<{ v: View; shade: number; opacity: number; first: number }> = ({ v, shade, opacity, first }) => (
  <AbsoluteFill style={{ opacity }}>
    <AbsoluteFill style={{ perspective: CAM.persp, perspectiveOrigin: CAM.origin }}>
      <div style={{ position: 'absolute', left: v.left, top: v.top, transform: `rotateY(${v.ry}deg) rotateZ(${v.rz}deg)`, transformOrigin: 'left top' }}>
        <div style={{ transform: `scale(${v.scale}) translateX(${v.lx}px)`, transformOrigin: 'left top' }}><Strip shade={shade} ry={v.ry} rz={v.rz} first={first} /></div>
      </div>
    </AbsoluteFill>
  </AbsoluteFill>
);
const LEFT0 = 0.3 * 1080, TOP0 = 0.13 * 1920; // (CAM.left, CAM.top)
const LAST_X = (SCREENS.length - 1) * (SCREEN_W + GAP); // the last screen's place on the strip

export const Glide: React.FC = () => {
  const f = useCurrentFrame();
  // where the tabs shot left the phone (its real length, after the cut moved to the beat): the glide
  // opens on exactly that frame of the app, at that size and place, and swings out of it
  const tabsLast = shot('tabs').dur - 1;
  const endCam = camAt(tabsLast, tabKeys());
  const open = { left: W / 2 + (PHONE_X + BEZEL - endCam.x) * endCam.zoom, top: H / 2 + (PHONE_Y + BEZEL - endCam.y) * endCam.zoom, zoom: endCam.zoom };
  const first = tabClip(tabsLast);
  const introAt = (g: number) => Easing.inOut(Easing.cubic)(Math.min(1, Math.max(0, g / INTRO)));
  // the page moves, the camera doesn't: a soft start, then nearly steady, never stopping dead
  const glide = Easing.bezier(0.3, 0.12, 0.72, 0.9);
  const lxAt = (g: number) => interpolate(interpolate(g, [0, GLIDE_DUR + 20], [0, 1], { easing: glide, ...clamp }), [0, 1], [500, -(STRIP_W - SCREEN_W * 1.2)]);
  // the settle: the strip turns square to the camera and the last screen lands where the invite opens
  const viewAt = (g: number): View => {
    if (g < INTRO) {
      // the opening swing: the first screen's corner and size travel in frame space (the size on a log
      // scale, as a zoom), the tilt grows from flat to the card's angle
      const q = introAt(g);
      const scale = Math.exp(Math.log(open.zoom) * (1 - q) + Math.log(CAM.scale) * q);
      const d = (open.left - LEFT0) * (1 - q) + CAM.scale * lxAt(g) * q;
      return { lx: d / scale, ry: CAM.rotY * q, rz: CAM.rotZ * q, scale, left: LEFT0, top: open.top * (1 - q) + TOP0 * q };
    }
    const p = Easing.inOut(Easing.cubic)(Math.min(1, Math.max(0, (g - (GLIDE_DUR - SETTLE)) / SETTLE)));
    const lxEnd = (INVITE_OPEN.left - LEFT0) / INVITE_OPEN.zoom - LAST_X;
    return {
      lx: lxAt(g) * (1 - p) + lxEnd * p, ry: CAM.rotY * (1 - p), rz: CAM.rotZ * (1 - p),
      scale: CAM.scale + (INVITE_OPEN.zoom - CAM.scale) * p, left: LEFT0, top: TOP0 + (INVITE_OPEN.top - TOP0) * p,
    };
  };
  const v = viewAt(f);
  const settle = Math.min(1, Math.max(0, (f - (GLIDE_DUR - SETTLE)) / SETTLE));
  const q = introAt(f);
  const shade = 0;
  const speed = Math.abs(lxAt(f - 1) - lxAt(f + 1)) / 2 * (1 - settle) * q;
  const g1 = Math.min(0.42, speed * 0.03), g2 = Math.min(0.22, speed * 0.016);
  return (
    <Stage>
      {g2 > 0.02 && <Layer v={viewAt(f - 5)} shade={shade} opacity={g2} first={first} />}
      {g1 > 0.02 && <Layer v={viewAt(f - 2.5)} shade={shade} opacity={g1} first={first} />}
      <Layer v={v} shade={shade} opacity={1} first={first} />
      {/* the tabs' depth of field, carried over and gone as the camera pulls back */}
      <Lens zoom={v.scale} />
      <AbsoluteFill style={{ opacity: (1 - settle) * q, background: 'radial-gradient(ellipse 105% 95% at 55% 42%, transparent 60%, rgba(0,0,0,0.25) 85%, rgba(0,0,0,0.55) 100%)' }} />
      {/* the light falls off towards the floor: room for the line */}
      <AbsoluteFill style={{ opacity: (1 - settle) * q, background: 'linear-gradient(180deg, rgba(0,0,0,0) 58%, rgba(0,0,0,.62) 76%, rgba(0,0,0,.82) 100%)' }} />
      <Caption text="Then pick a *place.*" at={INTRO - 8} out={GLIDE_DUR - SETTLE} top={1600} />
    </Stage>
  );
};

export { C, Img, staticFile };
