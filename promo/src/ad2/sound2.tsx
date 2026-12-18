// Advert 2's sound: House Vibez from its beat 80 (audio/house-vibez-ad2.mp3: the track cut there by
// ffmpeg, checked sample-exact against the original; the film's beat grid is the music's), and one table
// of effects, each pinned to a moment in a shot so that the loudest instant of the sound lands on that
// frame (sound-design §4.5–4.6). Softer than a trailer: the music carries it, the effects sit inside.
import React from 'react';
import { Audio, interpolate, Sequence, staticFile } from 'remotion';
import { TOTAL2, shot2 } from './timeline2';
import { HOOK_LANDS } from './shots/Hook';
import { PLAN_CHIPS, PLAN_TAP } from './shots/Plan';
import { GO_JUMPS, GO_TAPS } from './shots/Go';
import { CAFE_TAPS } from './shots/Cafe';
import { PLACE_LAND, PLACE_LIFT, PLACE_SWIPE, PLACE_TAP } from './shots/Place';
import { ROUTES_PUSH, ROUTES_TAPS } from './shots/Routes';
import { END_LAND, END_MARK } from './shots/End';
import { clamp } from './theme2';

/** Where each file is loudest (frames from its start; measured with ffmpeg + numpy). */
const PEAK_F: Record<string, number> = {
  'air-woosh-quick': 7.2, 'hit-weak': 4.4, 'impact-deep-whoosh': 18.3, pop: 1, 'riser-cine': 35.1, 'shimmer-sparkle-sweep': 27.7,
  'sparkle-touch': 14.2, 'switch-tap': 0, 'switch-light': 1, 'swoosh-quick': 8.8, 'click-camera': 5, 'transition-snap': 3,
  'marker-pen-line': 4, tap1: 1.3, tap2: 0.9, tap3: 1.1, tap4: 0.9, tap5: 1, tap6: 1, tap7: 0.9, tap8: 1.2,
};
export const sfxFrom = (peakAt: number, src: string) => Math.round(peakAt - (PEAK_F[src] ?? 0));

type Sfx = { at: number; src: string; volume: number; dur?: number; fadeIn?: number; fadeOut?: number };
const S = (id: string) => shot2(id).from;
let tapN = 0;
/** A fingertip on glass (eight real taps, taken in turn). */
const tap = (at: number, volume = 0.5): Sfx => ({ at, src: `tap${(tapN++ % 8) + 1}`, volume, dur: 8 });

// (the faintest raised about 3 dB after the final review: still soft, but heard over the music)
export const SFX2: Sfx[] = [
  // ---- the hook: a soft switch as each word lands (two samples, in turn; switch-light is ~10 dB quieter)
  ...HOOK_LANDS.map((at, i) => (i % 2 ? { at, src: 'switch-light', volume: 0.9, dur: 14 } : { at, src: 'switch-tap', volume: 0.42, dur: 14 })),
  // ---- the plan: the chips pop, the time is tapped
  ...PLAN_CHIPS.map((at, i) => ({ at: S('plan') + at + 3, src: 'pop', volume: 0.42 - i * 0.04, dur: 15 })),
  tap(S('plan') + PLAN_TAP, 0.55),
  // ---- go: Let's meet, Skip, and a tick on each jump in
  tap(S('go') + GO_TAPS[0], 0.6),
  tap(S('go') + GO_TAPS[1], 0.5),
  ...GO_JUMPS.map((at, i) => ({ at: S('go') + at, src: i ? 'switch-light' : 'click-camera', volume: i ? 0.8 : 0.32, dur: 14 })),
  // ---- a café: four taps, a light whoosh as the page comes in
  ...CAFE_TAPS.map((at) => tap(S('cafe') + at, 0.7)),
  // ---- the place: the photos lift (a light breath) and are set down on the music's last hit; the swipe;
  // the tap in the silence; the riser into the drop
  { at: S('place') + PLACE_LIFT + 5, src: 'air-woosh-quick', volume: 0.31, dur: 24 },
  { at: S('place') + PLACE_LAND, src: 'transition-snap', volume: 0.32, dur: 16 },
  { at: S('place') + PLACE_SWIPE + 6, src: 'swoosh-quick', volume: 0.17, dur: 20 },
  tap(S('place') + PLACE_TAP, 0.75),
  { at: S('routes') - 2, src: 'riser-cine', volume: 0.32, dur: 40, fadeIn: 14 },
  // ---- the routes: a low hit on the drop, the four taps, a soft click as each picture pushes in
  { at: S('routes') + 2, src: 'impact-deep-whoosh', volume: 0.5, dur: 70, fadeOut: 24 },
  ...ROUTES_TAPS.map((at, i) => tap(S('routes') + at, 0.42 - i * 0.02)),
  ...ROUTES_PUSH.map((at, i) => ({ at: S('routes') + at + 2, src: i % 2 ? 'switch-light' : 'switch-tap', volume: i % 2 ? 0.7 : 0.23, dur: 14 })),
  // ---- the end: the ring lands (a soft hit and a sparkle), the marker
  { at: S('end') + END_LAND, src: 'hit-weak', volume: 0.36, dur: 18 },
  { at: S('end') + END_LAND + 4, src: 'shimmer-sparkle-sweep', volume: 0.26, dur: 80, fadeOut: 20 },
  { at: S('end') + END_MARK + 3, src: 'marker-pen-line', volume: 0.6, dur: 24 },
];

/** Softer than the files: the hits, whooshes and the riser at about a third to two fifths. */
const SOFT: Record<string, number> = {
  'impact-deep-whoosh': 0.36, 'hit-weak': 0.4, 'riser-cine': 0.42, 'air-woosh-quick': 0.5, pop: 0.5,
};
export const soften = (src: string) => SOFT[src] ?? 0.55;

/** The small sounds inside the drop's loud section: the music dips 3.5 dB under each. */
const DIPS = ROUTES_TAPS.map((x) => S('routes') + x);
const dip = (f: number) => DIPS.reduce((v, d) => v * (1 - 0.33 * interpolate(f - d, [-3, 0, 4, 14], [0, 1, 1, 0], clamp)), 1);

/** House Vibez: in over 6 frames (it starts mid-groove), out over the last 1.5 s. */
export const BGM2 = 'audio/house-vibez-ad2.mp3';
export const BGM2_LEVEL = 0.34;
const bgmVolume = (f: number) => interpolate(f, [0, 6, TOTAL2 - 45, TOTAL2], [0, BGM2_LEVEL, BGM2_LEVEL, 0], clamp) * dip(f);

export const Sound2: React.FC<{ bgm: boolean }> = ({ bgm }) => (
  <>
    {bgm && <Audio src={staticFile(BGM2)} volume={bgmVolume} />}
    {SFX2.map((s, i) => {
      const from = sfxFrom(s.at, s.src);
      const dur = s.dur ?? 90;
      return (
        <Sequence key={i} from={from} durationInFrames={dur} layout="none" name={`sfx ${s.src}`}>
          <Audio src={staticFile(`audio/${s.src}.mp3`)} volume={(f) => s.volume * soften(s.src)
            * (s.fadeIn ? interpolate(f, [0, s.fadeIn], [0, 1], clamp) : 1)
            * (s.fadeOut ? interpolate(f, [dur - s.fadeOut, dur], [1, 0], clamp) : 1)} />
        </Sequence>
      );
    })}
  </>
);
