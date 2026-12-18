// Advert 2's shared pieces: the daylight studio, its footage (public/captures2), the phone on it, a film look.
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { AppPx, Camera, Caption, Lens, Phone, camAt, type Key } from '../kit';
import { FootBar, StatusBar } from '../screens/phone';
import { K, SCREEN_H, SCREEN_W, onScreen } from '../theme';
import meta from '../../public/captures2/meta.json';
import { L } from './theme2';

type P = { x: number; y: number; frame: number };
/** What the capture recorded (capture/scenes2.mjs): taps in app px and the clip frame they show from. */
export const M = meta as unknown as {
  frames: Record<string, number>;
  plan: { tapTime: P; set: number; scroll: { from: number; to: number; by: number } };
  go: { tapGo: P; tapSkip?: P; resultsAt: number };
  cafe: { pull: P; tapDrinks: P; tapCafes: P; tapFair: P; tapOutro: P };
  place: { card: { x: number; y: number; w: number; h: number } | null; tapDirections: P; swipe: { x: number; y: number; from: number; n: number; by: number } };
} & Record<string, {
  tap: P; sheetTop: number; row: { x: number; y: number; w: number; h: number };
  pull?: { x: number; y: number; frame: number; to: number; n: number }; scroll?: { from: number; by: number };
  itin?: { text: string; y: number; h: number }[];
}>;

/** The clip frame (1-based) a tap shows from. (A tap fires as the finger lifts: the shots put the finger
 * down two frames before this and up on it.) */
export const tapF = (p?: { frame?: number }) => (p?.frame ?? 0) + 1;

/**
 * The daylight studio: an off-white sweep lit from above, a little brighter behind the subject and
 * falling to a soft grey at the edges.
 */
export const LightStage: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ background: `radial-gradient(ellipse 85% 60% at 50% 42%, #ffffff 0%, ${L.stage} 48%, #e6e6eb 100%)`, overflow: 'hidden' }}>
    {children}
  </AbsoluteFill>
);

/** One captured frame of an advert 2 clip, filling the screen, with the phone's status bar over it.
 * `redact`: boxes (app px) shown out of focus, so what is written there can't be read. */
export const Footage2: React.FC<{
  clip: string; n: number; time?: string; bars?: boolean; style?: React.CSSProperties; redact?: { x: number; y: number; w: number; h: number }[];
}> = ({ clip, n, time = '10:16', bars = true, style, redact = [] }) => {
  const i = Math.max(1, Math.min(M.frames[clip] ?? 1, Math.round(n)));
  const src = staticFile(`captures2/raw/${clip}/${String(i).padStart(5, '0')}.jpg`);
  return (
    <>
      <Img src={src} style={{ position: 'absolute', left: 0, top: 0, width: SCREEN_W, height: SCREEN_H, ...style }} />
      {redact.filter((r) => r.y + r.h > 0 && r.y < 844).map((r, k) => (
        <div key={k} style={{ position: 'absolute', left: r.x * K, top: r.y * K, width: r.w * K, height: r.h * K, overflow: 'hidden', borderRadius: 6 * K }}>
          <Img src={src} style={{ position: 'absolute', left: -r.x * K, top: -r.y * K, width: SCREEN_W, height: SCREEN_H, filter: `blur(${4.5 * K}px)` }} />
        </div>
      ))}
      {bars && (
        <AppPx style={{ pointerEvents: 'none' }}>
          <StatusBar time={time} color="#000" />
          <FootBar />
        </AppPx>
      )}
    </>
  );
};

/** The phone on the light stage, filmed by a moving camera. */
export const PhoneShot2: React.FC<{ keys: Key[]; children: React.ReactNode; over?: React.ReactNode; under?: React.ReactNode; focusY?: number }> = ({ keys, children, over, under, focusY }) => {
  const f = useCurrentFrame();
  const cam = camAt(f, keys);
  return (
    <LightStage>
      {under}
      <Camera cam={cam}>
        <Phone glow={0}>{children}</Phone>
      </Camera>
      <Lens zoom={cam.zoom} focusY={focusY} />
      {over}
    </LightStage>
  );
};

/** A caption in ink on the light stage, its key word in Meet blue. */
export const Caption2: React.FC<React.ComponentProps<typeof Caption>> = (p) => <Caption color={L.ink} accent={L.accent} size={88} {...p} />;

/** A point on the screen (app px) → world px. */
export const at = (p: { x: number; y: number }) => onScreen(p.x, p.y);

/** A lens and a sensor's touch, lighter than advert 1's (a light picture): a faint vignette and a fine grain. */
export const Film2: React.FC = () => {
  const f = useCurrentFrame();
  const h = (n: number) => ((Math.sin(n * 127.1 + 311.7) * 43758.5453) % 1 + 1) % 1;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 90% 75% at 50% 46%, rgba(0,0,0,0) 65%, rgba(0,0,0,.07) 100%)' }} />
      <AbsoluteFill style={{
        backgroundImage: `url(${staticFile('phone/grain.png')})`, backgroundSize: '512px 512px',
        backgroundPosition: `${Math.floor(h(f) * 512)}px ${Math.floor(h(f + 0.5) * 512)}px`, mixBlendMode: 'overlay', opacity: 0.06,
      }} />
    </AbsoluteFill>
  );
};

export { camAt, type Key };
