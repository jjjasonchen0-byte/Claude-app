// Advert 2, "Everyone's way there": the film, its soundtrack alone (render2.sh mixes and muxes it), and
// each shot on its own (for stills and QA).
import React from 'react';
import { AbsoluteFill, Composition, Sequence, useCurrentFrame } from 'remotion';
import { CameraMotionBlur } from '@remotion/motion-blur';
import { FastCtx } from '../kit';
import { FPS, H, W } from '../theme';
import { Film2 } from './kit2';
import { SHOTS2, TOTAL2, type Shot2 } from './timeline2';
import { Sound2 } from './sound2';

const ShotView2: React.FC<{ shot: Shot2 }> = ({ shot }) => {
  const f = useCurrentFrame();
  const C = shot.component;
  const fast = shot.blur?.some(([a, b]) => f >= a && f <= b);
  const lensK = fast ? 0 : Math.min(1, ...(shot.blur ?? []).map(([a, b]) => Math.min(1, Math.max(a - f, f - b) / 6)));
  return (
    <AbsoluteFill>
      <FastCtx.Provider value={lensK}>
        {fast ? <CameraMotionBlur shutterAngle={200} samples={16}><C /></CameraMotionBlur> : <C />}
      </FastCtx.Provider>
      <Film2 />
    </AbsoluteFill>
  );
};

export const MeetAd2: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => (
  <AbsoluteFill style={{ background: '#f5f5f7' }}>
    <Sound2 bgm={bgm} />
    {SHOTS2.map((s) => (
      <Sequence key={s.id} from={s.from} durationInFrames={s.dur} name={s.id}>
        <ShotView2 shot={s} />
      </Sequence>
    ))}
  </AbsoluteFill>
);

export const MeetAd2Sound: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => <Sound2 bgm={bgm} />;

export const Ad2Compositions: React.FC = () => (
  <>
    <Composition id="MeetAd2" component={MeetAd2} durationInFrames={TOTAL2} fps={FPS} width={W} height={H} defaultProps={{ bgm: true }} />
    <Composition id="MeetAd2Sound" component={MeetAd2Sound} durationInFrames={TOTAL2} fps={FPS} width={W} height={H} defaultProps={{ bgm: true }} />
    {SHOTS2.map((s) => (
      <Composition key={s.id} id={`Shot2-${s.id}`} component={() => <ShotView2 shot={s} />} durationInFrames={s.dur} fps={FPS} width={W} height={H} />
    ))}
  </>
);
