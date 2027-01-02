import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Composition, Sequence, Still, continueRender, delayRender, staticFile, useCurrentFrame } from 'remotion';
import { CameraMotionBlur } from '@remotion/motion-blur';
import { ANDROID, FPS, H, W } from './theme';
import { FastCtx, ShotFromCtx } from './kit';
import { SHOTS, TOTAL, type Shot } from './timeline';
import { Sound, lateSfx } from './sound';
import { RACE_BEATS } from './shots/Race';
import { TABS_BEATS } from './shots/Places';
import { INVITE_BEATS } from './shots/Invite';
import { BRAND_BEATS } from './shots/Brand';
import { Thumbnail } from './Thumbnail';
import { Film2, Film2Sound } from './ad2/Film';
import { TOTAL2 } from './ad2/grid';
import { Film3 } from './ad3/Film';
import { Sound3 } from './ad3/Sound';
import { TOTAL3 } from './ad3/clock';

const LATE = lateSfx({ race: RACE_BEATS, tabs: TABS_BEATS, glide: { peak: 48 }, invite: INVITE_BEATS, brand: BRAND_BEATS });

/** Android's version: no frame is taken before Google Sans Flex is ready (declared in theme.ts). */
const useFonts = () => {
  const [handle] = useState(() => (ANDROID ? delayRender('Google Sans Flex') : null));
  useEffect(() => {
    if (handle === null) return;
    let done = false;
    const go = () => { if (!done) { done = true; continueRender(handle); } };
    Promise.all(['400 16px "Google Sans Flex"', '500 16px "Google Sans Flex"', '700 16px "Google Sans Flex"'].map((f) => document.fonts.load(f))).then(go, go);
    const t = setTimeout(go, 8000);
    return () => clearTimeout(t);
  }, [handle]);
};

/** A shot, with camera motion blur only on its listed fast frames (local). */
const ShotView: React.FC<{ shot: Shot }> = ({ shot }) => {
  const f = useCurrentFrame();
  useFonts();
  const C = shot.component;
  const fast = shot.blur?.some(([a, b]) => f >= a && f <= b);
  // the lens's depth of field steps aside inside motion blur, and eases back over 6 frames either side
  const lensK = fast ? 0 : Math.min(1, ...(shot.blur ?? []).map(([a, b]) => Math.min(1, Math.max(a - f, f - b) / 6)));
  return (
    <AbsoluteFill>
      <ShotFromCtx.Provider value={shot.from}>
        <FastCtx.Provider value={lensK}>
          {fast ? <CameraMotionBlur shutterAngle={200} samples={20}><C /></CameraMotionBlur> : <C />}
        </FastCtx.Provider>
      </ShotFromCtx.Provider>
      <Film />
    </AbsoluteFill>
  );
};

/** What a lens and a sensor add: a gentle vignette and a fine grain that changes every frame. */
const Film: React.FC = () => {
  const f = useCurrentFrame();
  const h = (n: number) => ((Math.sin(n * 127.1 + 311.7) * 43758.5453) % 1 + 1) % 1; // a fixed hash: the same grain every render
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

export const MeetAd: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => {
  useFonts();
  return (
  <AbsoluteFill style={{ background: '#000' }}>
    <Sound bgm={bgm} extra={LATE} />
    {SHOTS.map((s) => (
      <Sequence key={s.id} from={s.from} durationInFrames={s.dur} name={s.id}>
        <ShotView shot={s} />
      </Sequence>
    ))}
  </AbsoluteFill>
  );
};

/** The soundtrack alone (rendering audio needs no pictures): render.sh mixes it to WAV and muxes it. */
export const MeetAdSound: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => <Sound bgm={bgm} extra={LATE} />;

/** The cover image for posting the film. */
const Cover: React.FC = () => { useFonts(); return <Thumbnail />; };

export const Root: React.FC = () => (
  <>
    <Still id="Thumbnail" component={Cover} width={W} height={H} />
    {/* advert 2, "Tug of war" (SPEC-2.md) */}
    <Composition id="MeetAd2" component={Film2} durationInFrames={TOTAL2} fps={FPS} width={W} height={H} defaultProps={{ bgm: true }} />
    <Composition id="MeetAd3" component={Film3} durationInFrames={TOTAL3} fps={FPS} width={W} height={H} />
    <Composition id="MeetAd3Sound" component={Sound3} durationInFrames={TOTAL3} fps={FPS} width={W} height={H} />
    <Composition id="MeetAd2Sound" component={Film2Sound} durationInFrames={TOTAL2} fps={FPS} width={W} height={H} defaultProps={{ bgm: true }} />
    <Composition id="MeetAd" component={MeetAd} durationInFrames={TOTAL} fps={FPS} width={W} height={H} defaultProps={{ bgm: true }} />
    <Composition id="MeetAdSound" component={MeetAdSound} durationInFrames={TOTAL} fps={FPS} width={W} height={H} defaultProps={{ bgm: true }} />
    {SHOTS.map((s) => (
      <Composition key={s.id} id={`Shot-${s.id}`} component={() => <ShotView shot={s} />} durationInFrames={s.dur} fps={FPS} width={W} height={H} />
    ))}
  </>
);
