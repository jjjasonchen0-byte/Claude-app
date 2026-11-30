// Advert 2's sound: House Vibez from its beat 104 (the film's clock: grid.ts), and the effects, each
// pinned so its loudest instant lands on its moment (minus the file's own peak delay, measured with
// librosa: the same method as advert 1's sound.tsx). The rope sounds are Epidemic Sound's (downloaded
// for this film); the rest are the free library's (Mixkit) as in advert 1.
import React from 'react';
import { Audio, interpolate, Sequence, staticFile } from 'remotion';
import { beatF, DROP, MUSIC_FROM_S, TOTAL2 } from './grid';
import { GLIDE, POP, STOP, TAUT, YANKS } from './Tug';
import { FLY, FOLD, LAND, LIFT, MERGE, SHRINK, SIGNOFF_BEATS, TIME_BEATS } from './Finale';
import { PULL, TAP } from './footage';
import { clamp } from '../theme';
import { SYDNEY } from './city';

/** Where each file is loudest (frames from its start). */
const PEAK: Record<string, number> = {
  pop: 0.9, 'rope-creak': 32.7, 'rope-strain': 66.9, 'rope-swish': 55.2, 'swoosh-quick': 9.9, 'impact-deep-whoosh': 18.9,
  'impact-cine-big': 65.1, 'whoosh-big': 21.3, 'air-woosh-deep': 17.1, 'whoosh-fast': 21.6, 'sparkle-poof-hit': 2.7,
  'ui-message-pop': 1.5, 'air-zoom-vacuum': 13.5, 'whoosh-swirl': 59.1, 'switch-tap': 0, 'paper-slide': 10.5,
  'paper-crumple-quick': 7.8, 'wing-flutter': 6.3, 'wind-swoosh-short': 4.8, 'light-aura': 33.6, 'light-transition-magic': 79.5,
  'sparkle-touch': 14.1,
};
type Sfx = { at: number; src: string; volume: number; dur?: number; fadeIn?: number; fadeOut?: number };
const fromOf = (s: Sfx) => Math.round(s.at - (PEAK[s.src] ?? 0));
/** The rope sounds are downloaded afresh for each video (their licence): Sydney's are its own copies. */
const fileOf = (src: string) => (SYDNEY && src.startsWith('rope-') ? `${src}-syd` : src);

export const SFX2: Sfx[] = [
  // ---- four friends pop in, one a beat; the ropes swing out and crack taut
  ...(['jake', 'ryan', 'emily', 'you'] as const).map((w, i) => ({ at: Math.max(1, POP[w]), src: 'pop', volume: 0.5 - i * 0.04, dur: 14 })),
  { at: TAUT, src: 'rope-swish', volume: 0.32, dur: 66, fadeIn: 24 },
  // ---- each yank: the rope creaks tight into it, a short swish of the pull
  ...YANKS.map((y, i) => ({ at: y.f + 1, src: 'rope-creak', volume: 0.36 - (i % 2) * 0.06, dur: 40 })),
  ...YANKS.map((y, i) => ({ at: y.f, src: 'swoosh-quick', volume: 0.16 + 0.02 * (i % 2), dur: 18 })),
  // ---- everyone at once: the ropes strain until the music stops (and so does the sound)
  { at: STOP - 4, src: 'rope-strain', volume: 0.34, dur: Math.round(STOP - (STOP - 4 - 66.9)), fadeIn: 30, fadeOut: 4 },
  // ---- the gap: the knot turns Meet blue, glides to the middle
  { at: GLIDE[0] + 6, src: 'light-aura', volume: 0.3, dur: 90, fadeOut: 24 },
  { at: DROP - 4, src: 'light-transition-magic', volume: 0.22, dur: 90, fadeIn: 20 },
  // ---- the drop: the race bursts out
  { at: DROP, src: 'impact-deep-whoosh', volume: 0.4, dur: 110, fadeOut: 30 },
  { at: DROP + 3, src: 'whoosh-big', volume: 0.22, dur: 50 },
  // ---- over the race: the dive down Manhattan, the swing across the river, the meeting point landing
  { at: beatF(26.5), src: 'air-woosh-deep', volume: 0.24, dur: 80 },
  { at: beatF(33.3), src: 'whoosh-fast', volume: 0.3, dur: 45 },
  { at: beatF(36), src: 'sparkle-poof-hit', volume: 0.26, dur: 80, fadeOut: 30 },
  // ---- everyone's time, one a beat
  ...TIME_BEATS.map((at, i) => ({ at, src: 'pop', volume: 0.44 - i * 0.035, dur: 16 })),
  // ---- out of the screen: it was a phone
  { at: beatF(49.4), src: 'air-woosh-deep', volume: 0.26, dur: 80 },
  { at: PULL.down, src: 'switch-tap', volume: 0.16, dur: 10 },
  { at: TAP, src: 'switch-tap', volume: 0.3, dur: 12 },
  // ---- the invite lifts, folds into a plane, flies; splits for each friend
  { at: LIFT + 5, src: 'paper-slide', volume: 0.36, dur: 30 },
  { at: FOLD[1] - 2, src: 'paper-crumple-quick', volume: 0.26, dur: 34 },
  { at: FLY[0] + 6, src: 'wind-swoosh-short', volume: 0.26, dur: 40 },
  { at: FLY[0] + 12, src: 'wing-flutter', volume: 0.42, dur: 56, fadeOut: 22 },
  { at: FLY[1], src: 'swoosh-quick', volume: 0.2, dur: 20 },
  // ---- their answers
  ...(['jake', 'emily', 'ryan'] as const).map((w, i) => ({ at: LAND[w] + 3, src: 'ui-message-pop', volume: 0.9 - i * 0.07, dur: 26 })),
  // ---- you shrink to a dot; everyone swirls in; one dot: meet
  { at: SHRINK[0] + 12, src: 'air-zoom-vacuum', volume: 0.24, dur: 40 },
  { at: MERGE, src: 'whoosh-swirl', volume: 0.5, dur: 66 },
  { at: MERGE, src: 'impact-cine-big', volume: 0.3, dur: 150, fadeOut: 40 },
  { at: MERGE + 1, src: 'sparkle-poof-hit', volume: 0.2, dur: 70, fadeOut: 30 },
  { at: SIGNOFF_BEATS.coming + 6, src: 'sparkle-touch', volume: 0.2, dur: 60, fadeOut: 20 },
  { at: SIGNOFF_BEATS.also + 4, src: 'pop', volume: 0.42, dur: 15 },
];

/** The small sounds that sit inside the loud second half: the music dips 3 dB under each. */
const DIPS = [...TIME_BEATS, TAP, ...Object.values(LAND).map((x) => x + 3)];
const dip = (f: number) => DIPS.reduce((v, d) => v * (1 - 0.3 * interpolate(f - d, [-3, 0, 4, 14], [0, 1, 1, 0], clamp)), 1);
/** In over 6 frames (it starts mid-song), out over the last 1.7 s. */
const bgmVolume = (f: number) => interpolate(f, [0, 6, TOTAL2 - 50, TOTAL2], [0, 0.34, 0.34, 0], clamp) * dip(f);

export const Sound2: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => (
  <>
    {bgm && <Audio src={staticFile('audio/house-vibez.mp3')} trimBefore={Math.round(MUSIC_FROM_S * 30)} volume={bgmVolume} />}
    {SFX2.map((s, i) => {
      const from = fromOf(s);
      const dur = s.dur ?? 90;
      return (
        <Sequence key={i} from={from} durationInFrames={dur} layout="none" name={`sfx ${s.src}`}>
          <Audio src={staticFile(`audio/${fileOf(s.src)}.mp3`)} volume={(f) => s.volume
            * (s.fadeIn ? interpolate(f, [0, s.fadeIn], [0, 1], clamp) : 1)
            * (s.fadeOut ? interpolate(f, [dur - s.fadeOut, dur], [1, 0], clamp) : 1)} />
        </Sequence>
      );
    })}
  </>
);
