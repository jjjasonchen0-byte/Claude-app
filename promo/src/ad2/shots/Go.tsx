// Shot 3, go (cards rhythm-interrupt-moves · jump-cut-punch-in, demo JumpCutPunchIn): the finger taps
// Let's meet, the race starts and is skipped, each person's time comes in; then the picture jumps in on
// the results twice (×1.6 on k25, ×2.4 on k28), with no tween, the zoom pinned on Ben's row so it stays
// where it is on screen (one pin for all three steps, as the card requires; placed so the last frame
// runs from just past the avatars to the card's edge, past the times: no number is cut), a 2-frame dip to brightness 0.92 at each jump. Holds ≥ 35 f (the last 45).
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Camera, Finger, Lens, Phone } from '../../kit';
import { Caption2, Footage2, LightStage, M, at, tapF } from '../kit2';
import { beat, seg } from '../theme2';

export const GO_FROM = beat(22);
export const GO_DUR = beat(31) - GO_FROM;
/** Shot-local frames of the two jumps (the second a frame early, so the last hold is 45 f). */
export const GO_JUMPS = [beat(25) - GO_FROM, beat(28) - GO_FROM - 1];
/** The finger's taps (shot-local): Let's meet, then Skip. */
export const GO_TAPS = [8, 8 + (tapF(M.go.tapSkip) - tapF(M.go.tapGo))];

const Z0 = 0.79;
const BASE = { x: 540, y: 860 };
/** What the jumps are pinned on: Ben's row. (x 241.5: at ×2.4 the frame then spans app x 76–368.) */
const TARGET = at({ x: 241.5, y: 697 });

export const Go: React.FC = () => {
  const f = useCurrentFrame();
  const n = f + tapF(M.go.tapGo) - GO_TAPS[0];
  const step = f < GO_JUMPS[0] ? 0 : f < GO_JUMPS[1] ? 1 : 2;
  const rel = [1, 1.6, 2.4][step];
  const from = [0, ...GO_JUMPS][step], to = [...GO_JUMPS, GO_DUR][step];
  // each hold breathes in a little (1 %), so the frame is never quite still
  const zoom = Z0 * rel * (1 + 0.01 * ((f - from) / (to - from)));
  // where the target sits on screen in the first framing, kept there at every step
  const s = { x: 540 + (TARGET.x - BASE.x) * Z0, y: 960 + (TARGET.y - BASE.y) * Z0 };
  const cam = { x: TARGET.x - (s.x - 540) / zoom, y: TARGET.y - (s.y - 960) / zoom, zoom };
  const dip = GO_JUMPS.some((j) => f >= j && f < j + 2);
  const go = M.go.tapGo, skip = M.go.tapSkip!;
  return (
    <AbsoluteFill style={{ filter: dip ? 'brightness(0.92)' : undefined }}>
      <LightStage>
        <Camera cam={cam}>
          <Phone glow={0}>
            <Footage2 clip="go" n={n} time="10:16" />
            <Finger x={go.x} y={go.y} at={GO_TAPS[0] - 10} down={GO_TAPS[0] - 2} up={GO_TAPS[0]} leave={GO_TAPS[0] + 10} />
            <Finger x={skip.x} y={skip.y} at={GO_TAPS[1] - 9} down={GO_TAPS[1] - 2} up={GO_TAPS[1]} />
          </Phone>
        </Camera>
        <Lens zoom={zoom} focusY={s.y / 1920} />
        {/* a soft white fall-off behind the words: they sit over the map once the frame is in close */}
        <div style={{
          position: 'absolute', left: 0, top: 0, width: 1080, height: 470,
          background: 'linear-gradient(rgba(250,251,252,.95) 0%, rgba(250,251,252,.88) 55%, rgba(250,251,252,0) 100%)',
          opacity: seg(f, GO_TAPS[1] + 2, GO_TAPS[1] + 14) * (1 - seg(f, GO_DUR - 6, GO_DUR)),
        }} />
        <Caption2 text="Timed for every *way.*" at={GO_TAPS[1] + 6} out={GO_DUR - 14} top={150} />
      </LightStage>
    </AbsoluteFill>
  );
};
