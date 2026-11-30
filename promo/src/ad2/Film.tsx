// Advert 2, "Tug of war" (SPEC-2.md): one continuous take, no cuts. One camera over one world: the
// phone at rest in the middle of it (its screen is the city map), the tug of war over that screen,
// later the paper plane and the friends off to its right, and the end card where they meet.
import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CameraMotionBlur } from '@remotion/motion-blur';
import { AppPx, Camera, Caption, Finger, Phone, Stage, camAt, type Cam, type Key } from '../kit';
import { FootBar, StatusBar } from '../screens/phone';
import { EASE, SCREEN_H, SCREEN_W, clamp } from '../theme';
import { beatF, DROP, TOTAL2 } from './grid';
import { FLY, Friends, Invite, MERGE, MID, SignOff, SHRINK, Times, phoneScale, planeAt } from './Finale';
import { Tug, knotAt, STOP, GLIDE } from './Tug';
import { FRIEND, REAL, WHO } from './people';
import { PULL, RACE_HELD, RACE_LAST, SEND_AT, SEND_LAST, TAP, raceAt, raceFrames, sendAt } from './footage';
import { onScreenOnly } from './inside';
import { Sound2 } from './Sound2';

/** The camera that fills the frame with the phone's screen (the map edge to edge). */
export const FILL = 1080 / SCREEN_W;
/** Where the camera looks once the map is up (world y): the city's middle a little high, the words clear of Jake. */
const GAP_Y = 860;

// ---------------------------------------------------------------- the camera
const opening = (f: number): Cam => {
  const k = knotAt(f);
  const zoom = interpolate(f, [0, STOP, GLIDE[1]], [1.2, 1.3, FILL], { ...clamp, easing: EASE.cameraInOut });
  const follow = interpolate(f, [0, STOP, GLIDE[1]], [0.22, 0.22, 0], clamp);
  // (the friends low in the frame, the words above them; on the map, the city's middle a little high)
  const g = interpolate(f, GLIDE, [0, 1], { ...clamp, easing: EASE.camera });
  const base = { x: 560 + (540 - 560) * g, y: 1040 + (GAP_Y - 1040) * g };
  return { x: base.x + (k.x - base.x) * follow, y: base.y + (k.y - base.y) * follow, zoom, rx: 0, ry: 0, rz: 0 };
};
/** Over the race: the drop's punch in, down Manhattan with Jake's flood (the map tilted away, its avenues
 * upright), a swing across the river to Emily's and yours, back to where they meet, up over the routes. */
const RACE_KEYS: Key[] = [
  { f: DROP, cam: { x: 540, y: GAP_Y, zoom: FILL, rx: 0, ry: 0, rz: 0 } },
  { f: DROP + 5, cam: { x: 548, y: 850, zoom: 1.56 }, ease: EASE.out },
  { f: beatF(26), cam: { x: 575, y: 720, zoom: 2.2, rx: 18, rz: -6 }, ease: EASE.cameraInOut },
  { f: beatF(29), cam: { x: 600, y: 700, zoom: 2.95, rx: 29, rz: -9 } },
  { f: beatF(32.4), cam: { x: 610, y: 900, zoom: 3.15, rx: 30, rz: -10 }, ease: EASE.cameraInOut },
  { f: beatF(34), cam: { x: 690, y: 1060, zoom: 2.65, rx: 28, rz: 5 }, ease: EASE.cameraInOut },
  { f: beatF(36), cam: { x: 600, y: 780, zoom: 2.15, rx: 26, rz: 0 }, ease: EASE.camera },
  { f: beatF(38), cam: { x: 590, y: 800, zoom: 1.98, rx: 20, rz: 0 } },
  { f: beatF(41), cam: { x: 545, y: 900, zoom: 1.68, rx: 12, rz: 0 }, ease: EASE.cameraInOut },
  { f: beatF(48), cam: { x: 540, y: 905, zoom: 1.6, rx: 8, rz: 0 } },
];
/** Frames drawn with motion blur (local smear on the fastest moves). */
const BLUR: [number, number][] = [[DROP, DROP + 5]];
// (not on the swing across the river: it is not fast enough to smear, and blur switching on mid-move reads as a jump)

/** The pull back out of the screen: the city was a phone all along; it turns a little to us; in towards
 * the sheet for the tap on Send invite. */
const REVEAL_KEYS: Key[] = [
  { f: beatF(48), cam: { x: 540, y: 905, zoom: 1.6, rx: 8, ry: 0, rz: 0 } },
  { f: beatF(50.5), cam: { x: 540, y: 960, zoom: 0.95, rx: 4, ry: -16, rz: -2 }, ease: EASE.cameraInOut },
  { f: beatF(52.5), cam: { x: 550, y: 975, zoom: 0.74, rx: 6, ry: -22, rz: -3 } },
  { f: beatF(54.5), cam: { x: 545, y: 975, zoom: 0.76, rx: 2, ry: -10, rz: -1 } },
  { f: beatF(57.6), cam: { x: 545, y: 970, zoom: 0.76, rx: 0, ry: -4, rz: 0 } },
  { f: beatF(59), cam: { x: 545, y: 930, zoom: 0.9, rx: 0, ry: 0, rz: 0 } }, // (in on the invite as it folds)
];
/** With the plane: following it off the phone across the dark to the friends. */
const FRIENDS_CAM: Cam = { x: 1950, y: 935, zoom: 0.86, rx: 0, ry: 0, rz: 0 };
const follow = (f: number): Cam => {
  const p = planeAt(f);
  const t = interpolate(f, FLY, [0, 1], clamp);
  return { x: p.x * 0.95 + 540 * 0.05, y: p.y * 0.75 + 960 * 0.25, zoom: interpolate(t, [0, 0.5, 1], [0.8, 0.66, 0.8]), rx: 0, ry: 0, rz: 0 };
};
const mix = (a: Cam, b: Cam, t: number): Cam => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, zoom: a.zoom * Math.pow(b.zoom / a.zoom, t),
  rx: (a.rx ?? 0) + ((b.rx ?? 0) - (a.rx ?? 0)) * t, ry: (a.ry ?? 0) + ((b.ry ?? 0) - (a.ry ?? 0)) * t, rz: (a.rz ?? 0) + ((b.rz ?? 0) - (a.rz ?? 0)) * t,
});
const PLANE_IN: [number, number] = [beatF(59.3), beatF(60.4)];
const PLANE_OUT: [number, number] = [beatF(60.8), beatF(62.6)];
/** The friends' answers; back to see the phone (you) and them; in to the middle as they come together. */
const END_KEYS: Key[] = [
  { f: PLANE_OUT[1], cam: FRIENDS_CAM },
  { f: beatF(64.6), cam: { x: 1945, y: 940, zoom: 0.88 } },
  // back to see all four (the phone shrinking into you, left; the friends, right), held while they swirl
  // together, then in on the merge
  { f: SHRINK[1], cam: { x: 1290, y: MID.y, zoom: 0.52 }, ease: EASE.cameraInOut },
  { f: MERGE - 3, cam: { x: 1270, y: MID.y, zoom: 0.57 }, ease: (t) => t },
  { f: MERGE + 16, cam: { x: MID.x, y: MID.y, zoom: 1 }, ease: EASE.out },
  { f: TOTAL2, cam: { x: MID.x, y: MID.y, zoom: 1.035 }, ease: (t) => t },
];

export const camAt2 = (f: number): Cam => {
  if (f < DROP) return opening(f);
  if (f < beatF(48)) return onScreenOnly(camAt(f, RACE_KEYS));
  if (f < PLANE_IN[0]) return camAt(f, REVEAL_KEYS);
  if (f < PLANE_OUT[1]) {
    const a = mix(camAt(f, REVEAL_KEYS), follow(f), interpolate(f, PLANE_IN, [0, 1], { ...clamp, easing: EASE.cameraInOut }));
    return mix(a, FRIENDS_CAM, interpolate(f, PLANE_OUT, [0, 1], { ...clamp, easing: EASE.cameraInOut }));
  }
  return camAt(f, END_KEYS);
};

// ---------------------------------------------------------------- the screen
const hdSrc = (clip: string, n: number) => staticFile(`captures-hd-dark/raw/${clip}/${String(n).padStart(5, '0')}.jpg`);
/** A frame of the high-resolution footage filling the screen; between two frames, the two blended (slow motion). */
const Hd: React.FC<{ clip: string; t: number; last: number; speed?: number; pick?: { a: number; b: number; w: number } }> = ({ clip, t, last, speed = 0, pick }) => {
  // (at 0.8× or quicker, the nearest frame: blending two frames far apart would show double)
  if (speed >= 0.8) t = Math.round(t);
  // (or, for the race, the frames either side by when they were really drawn: see raceFrames)
  const a = pick ? pick.a : Math.max(1, Math.min(last, Math.floor(t)));
  const b = pick ? Math.min(last, pick.b) : Math.min(last, a + 1);
  const w = pick ? pick.w : Math.min(1, Math.max(0, t - a));
  const st: React.CSSProperties = { position: 'absolute', left: 0, top: 0, width: SCREEN_W, height: SCREEN_H };
  return (
    <>
      <Img src={hdSrc(clip, a)} style={st} />
      {w > 0.04 && b !== a && <Img src={hdSrc(clip, b)} style={{ ...st, opacity: w }} />}
    </>
  );
};

const Screen: React.FC = () => {
  const f = useCurrentFrame();
  if (f < GLIDE[0]) return null;
  if (f < DROP) {
    // the map comes up under the tug of war from its middle outwards, as the knot glides
    const show = interpolate(f, [GLIDE[0], DROP - 4], [0, 1], { ...clamp, easing: (t) => t * t * (3 - 2 * t) });
    const r = 20 + 110 * show; // the mask's reach (% of the screen)
    const mask = show >= 1 ? undefined : `radial-gradient(ellipse ${r}% ${r * 0.62}% at 55% 48%, #000 55%, transparent 100%)`;
    return (
      <div style={{ position: 'absolute', inset: 0, maskImage: mask, WebkitMaskImage: mask, opacity: Math.min(1, show * 1.6) }}>
        <Hd clip="race" t={RACE_HELD} last={RACE_LAST} />
      </div>
    );
  }
  // (the race: by when each frame was really drawn, the two either side blended: an even clock, no stutter;
  // its frames are 16 ms apart, so blending them never shows double)
  if (f < SEND_AT[0][0]) return <Hd clip="race" t={raceAt(f)} last={RACE_LAST} pick={raceFrames(raceAt(f))} />;
  return <Hd clip="send" t={sendAt(f)} last={SEND_LAST} speed={sendAt(f + 0.5) - sendAt(f - 0.5)} />;
};

/** On the drop: a ring bursting out of each pin, in their colour (the floods are still tiny). */
const Burst: React.FC = () => {
  const f = useCurrentFrame();
  const t = (f - DROP) / 16;
  if (t < 0 || t > 1) return null;
  const e = 1 - Math.pow(1 - t, 3);
  return (
    <>
      {WHO.map((w) => {
        const p = REAL[w];
        const r = 30 + 260 * e;
        return <div key={w} style={{
          position: 'absolute', left: p.x - r, top: p.y - r, width: r * 2, height: r * 2, borderRadius: '50%',
          border: `${10 * (1 - t) + 2}px solid ${FRIEND[w].color}`, opacity: 0.9 * (1 - t), boxSizing: 'border-box',
          boxShadow: `0 0 40px ${FRIEND[w].color}`,
        }} />;
      })}
    </>
  );
};

// ---------------------------------------------------------------- the words
const L = { align: 'left' as const, left: 64, width: 952, top: 220 };
const Words: React.FC = () => (
  <>
    <Caption text={'Where are we\n*meeting?*'} at={-8} out={beatF(4.6)} size={104} {...L} />
    <Caption text={'Everyone pulls\ntheir way.'} at={beatF(5.2)} out={beatF(12.6)} size={100} {...L} />
    <Caption text={'Someone always gets\nthe *long trip.*'} at={beatF(13.2)} out={beatF(19.1)} size={88} {...L} />
    <Caption text={'Meet finds\nthe *middle.*'} at={beatF(20)} out={DROP + 8} size={104} {...L} />
    <Caption text={'Every route,\nall at *once.*'} at={beatF(25.4)} out={beatF(31.4)} size={104} {...L} />
    <Caption text={'Until they\n*meet.*'} at={beatF(35.6)} out={beatF(40.2)} size={104} {...L} />
    <Caption text={'Fair for\n*everyone.*'} at={beatF(44)} out={beatF(48.3)} size={104} {...L} />
    <Caption text={'Send it to the *group.*'} at={beatF(51)} out={beatF(57.4)} size={92} {...L} top={196} />
  </>
);

/** A dark wash behind the words while they sit over the map (so they read on a busy street grid). */
const Scrim: React.FC = () => {
  const f = useCurrentFrame();
  const o = interpolate(f, [GLIDE[0], DROP, beatF(48.5), beatF(50.5)], [0, 1, 1, 0], clamp);
  if (o <= 0) return null;
  return <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(0,0,0,.62) 0%, rgba(0,0,0,.35) 22%, rgba(0,0,0,0) 34%)', opacity: o }} />;
};

const World: React.FC = () => {
  const f = useCurrentFrame();
  const cam = camAt2(f);
  const chrome = interpolate(f, [beatF(48.6), beatF(50.4)], [0, 1], clamp);
  return (
    <>
      <Stage glow={0.8} />
      <Camera cam={cam}>
        {f < SHRINK[1] && (
          <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, transformOrigin: '540px 960px', transform: `scale(${phoneScale(f)})` }}>
            <Phone body={f < DROP ? 0 : 1} chrome={chrome} glow={chrome * 0.8} screenBg={f < DROP ? 'transparent' : '#000'}>
              <Screen />
              {chrome > 0 && <AppPx style={{ opacity: chrome, pointerEvents: 'none' }}><StatusBar color="#fff" time="6:32" /><FootBar color="#fff" /></AppPx>}
              <Finger x={195} y={712} at={PULL.down - 12} down={PULL.down} up={PULL.up} leave={PULL.up + 12}
                path={(g) => ({ x: 195, y: 712 - 462 * (1 - Math.pow(1 - Math.min(1, Math.max(0, (g - PULL.down) / (PULL.up - PULL.down))), 2.2)) })} />
              <Finger x={287.5} y={528.75} at={TAP - 10} down={TAP} up={TAP + 3} leave={TAP + 14} />
            </Phone>
          </div>
        )}
        <Burst />
        <Tug fade={interpolate(f, [DROP, DROP + 8], [1, 0], clamp)} />
        <Invite />
        <Friends />
        <SignOff />
      </Camera>
      <Times />
      <Scrim />
    </>
  );
};

export const Film2: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => {
  const f = useCurrentFrame();
  const fast = BLUR.some(([a, b]) => f >= a && f <= b);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <Sound2 bgm={bgm} />
      {fast ? <CameraMotionBlur shutterAngle={180} samples={10}><World /></CameraMotionBlur> : <World />}
      <Words />
      <Film />
    </AbsoluteFill>
  );
};
/** The soundtrack alone (render2.sh renders it to WAV and muxes it). */
export const Film2Sound: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => <Sound2 bgm={bgm} />;

/** A lens's gentle vignette and a sensor's fine grain, changing every frame (as advert 1). */
const Film: React.FC = () => {
  const f = useCurrentFrame();
  const h = (n: number) => ((Math.sin(n * 127.1 + 311.7) * 43758.5453) % 1 + 1) % 1;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 85% 70% at 50% 46%, rgba(0,0,0,0) 62%, rgba(0,0,0,.15) 100%)' }} />
      <AbsoluteFill style={{
        backgroundImage: `url(${staticFile('phone/grain.png')})`, backgroundSize: '512px 512px',
        backgroundPosition: `${Math.floor(h(f) * 512)}px ${Math.floor(h(f + 0.5) * 512)}px`, mixBlendMode: 'overlay', opacity: 0.075,
      }} />
    </AbsoluteFill>
  );
};
