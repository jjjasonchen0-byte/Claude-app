// The payoff, in real life: the friends meet at a brick-walled cocktail kitchen on 3rd Avenue on a
// December night, where Meet sent them (live action, Higgsfield: a GPT Image start frame, Seedance 2.5
// from it, the image-to-video model at or near the top of every realism board in Nov 2026): the end of
// a hug, then each picks up their own drink and the four glasses meet. A slow push-in, as if handheld;
// it ends on the clink.
import React from 'react';
import { AbsoluteFill, interpolate, OffthreadVideo, staticFile, useCurrentFrame } from 'remotion';
import { clamp } from '../theme';

export const LIVE_FROM = 0.6; // seconds into the clip: the hug, laughing
/** The clip is 24 fps: played 1.25× each of its frames shows exactly once (no judder), a touch brisk. */
const RATE = 1.25;
/** Cut just after the glasses meet (4.4 s into the clip). */
export const LIVE_DUR = 92;
/** The clink (frames into this shot): as the glasses touch (4.35 s into the clip), just before the cut. */
export const LIVE_CLINK = 90;

export const Live: React.FC = () => {
  const f = useCurrentFrame();
  const push = interpolate(f, [0, LIVE_DUR], [1.04, 1.1], clamp);
  // a little handheld life (slow, small, fixed: the same every render)
  const hx = Math.sin(f * 0.11) * 4 + Math.sin(f * 0.037 + 1) * 6;
  const hy = Math.cos(f * 0.09) * 3 + Math.sin(f * 0.029) * 5;
  return (
    <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `translate(${hx}px, ${hy}px) scale(${push})` }}>
        <OffthreadVideo src={staticFile('live/handcraft.mp4')} startFrom={Math.round(LIVE_FROM * 30)} playbackRate={RATE} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </AbsoluteFill>
      {/* out to black on the last frames, for the brand */}
      <AbsoluteFill style={{ background: '#000', opacity: interpolate(f, [LIVE_DUR - 2, LIVE_DUR], [0, 1], clamp) }} />
    </AbsoluteFill>
  );
};
