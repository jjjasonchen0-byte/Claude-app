// Advert 3's sound: "Tonight" from 70 s in (its drop on the film's beat 8, its own ending on beat 72), and the effects,
// each placed so its loudest instant lands on its moment. The horn, bells, brakes and gulls are made in city3d/sounds.py.
import React from 'react';
import { Audio, interpolate, Sequence, staticFile } from 'remotion';
import { clamp } from '../theme';
import META from '../../public/captures-city/meta.json';
import { MUSIC_FROM_S, at, b } from './clock';

/** Where each file is loudest (frames from its start). */
const PEAK: Record<string, number> = {
  pop: 0.9, 'swoosh-quick': 9.9, 'impact-deep-whoosh': 18.9, 'impact-cine-big': 65.1, 'whoosh-big': 21.3, 'air-woosh-deep': 17.1, 'whoosh-fast': 21.6,
  'sparkle-poof-hit': 2.7, 'air-zoom-vacuum': 13.5, 'whoosh-swirl': 59.1, 'switch-tap': 0, 'light-transition-magic': 79.5, 'sparkle-touch': 14.1,
};
type Sfx = { at: number; src: string; volume: number; dur?: number; fadeIn?: number; fadeOut?: number };
const tap = at((META as unknown as { tap: number }).tap);
export const SFX3: Sfx[] = [
  // (the music drops away for a moment here: gulls over the harbour, then the rise into the drop)
  { at: b(4.1), src: 'city-gulls', volume: .2, dur: 90, fadeIn: 6, fadeOut: 40 },
  { at: b(8) - 54, src: 'riser-cine', volume: .1, dur: 58, fadeIn: 10 },
  // up over the whole harbour, onto the drop
  { at: b(7.9), src: 'air-woosh-deep', volume: .3, dur: 80 },
  { at: b(8), src: 'impact-deep-whoosh', volume: .42, dur: 110, fadeOut: 30 },
  ...[9, 10, 11, 12].map((n, i) => ({ at: b(n), src: 'pop', volume: .52 - i * .04, dur: 14 })),
  // everyone sets off: down to the ferry
  { at: b(14.7), src: 'swoosh-quick', volume: .24, dur: 22 },
  { at: b(17.4), src: 'whoosh-big', volume: .3, dur: 50 },
  { at: b(19.3), src: 'city-ferry-horn', volume: .26, dur: 100, fadeOut: 30 },
  { at: b(24.3), src: 'whoosh-fast', volume: .22, dur: 45 },
  { at: b(25.4), src: 'city-bike-bell', volume: .22, dur: 70, fadeOut: 20 },
  { at: b(29.5), src: 'air-woosh-deep', volume: .24, dur: 80 },
  { at: b(30.9), src: 'city-tram-bell', volume: .24, dur: 78, fadeOut: 20 },
  { at: b(33.9), src: 'whoosh-fast', volume: .18, dur: 45 },
  { at: b(35.1), src: 'city-bus-air', volume: .34, dur: 36 },
  { at: b(38), src: 'air-woosh-deep', volume: .22, dur: 80 },
  // the spot, and everyone's time
  { at: b(40), src: 'impact-cine-big', volume: .32, dur: 140, fadeOut: 40 },
  { at: b(40) + 1, src: 'sparkle-poof-hit', volume: .26, dur: 80, fadeOut: 30 },
  ...[0, 1, 2, 3].map((i) => ({ at: b(41 + i * .5), src: 'pop', volume: .44 - i * .035, dur: 14 })),
  // the city folds flat, and it was a phone
  { at: b(46.4), src: 'whoosh-swirl', volume: .34, dur: 76 },
  { at: b(49.4), src: 'air-woosh-deep', volume: .24, dur: 80 },
  { at: at(40), src: 'switch-tap', volume: .16, dur: 10 }, { at: at(60), src: 'swoosh-quick', volume: .14, dur: 20 },
  { at: tap, src: 'switch-tap', volume: .32, dur: 12 }, { at: tap + 9, src: 'swoosh-quick', volume: .16, dur: 20 },
  // the evening: the phone drops away, the sun lifts off and becomes the dot
  { at: b(62.5), src: 'whoosh-big', volume: .22, dur: 50 },
  { at: b(64.5), src: 'light-transition-magic', volume: .24, dur: 100, fadeIn: 16, fadeOut: 20 },
  { at: b(64.9), src: 'sparkle-poof-hit', volume: .24, dur: 80, fadeOut: 30 },
  { at: b(68) + 6, src: 'sparkle-touch', volume: .2, dur: 60, fadeOut: 20 },
  { at: b(69.5) + 2, src: 'pop', volume: .42, dur: 15 },
];
/** The music steps back a little under the small sounds that carry the story. */
const DIPS: [number, number][] = [[b(19.3), 34], [b(25.4), 24], [b(30.9), 26], [b(35.1), 16], [tap, 8], ...[0, 1, 2, 3].map((i) => [b(41 + i * .5), 6] as [number, number])];
const dip = (f: number) => DIPS.reduce((v, [d, n]) => Math.min(v, 1 - .25 * interpolate(f - d, [-3, 1, n, n + 12], [0, 1, 1, 0], clamp)), 1);

export const Sound3: React.FC = () => (
  <>
    <Audio src={staticFile('audio/tonight.mp3')} trimBefore={Math.round(MUSIC_FROM_S * 30)} volume={(f) => interpolate(f, [0, 8], [0, .36], clamp) * dip(f)} />
    {SFX3.map((s, i) => {
      const dur = s.dur ?? 90;
      return (
        <Sequence key={i} from={Math.round(s.at - (PEAK[s.src] ?? 0))} durationInFrames={dur} layout="none" name={`sfx ${s.src}`}>
          <Audio src={staticFile(`audio/${s.src}.mp3`)} volume={(f) => s.volume * (s.fadeIn ? interpolate(f, [0, s.fadeIn], [0, 1], clamp) : 1) * (s.fadeOut ? interpolate(f, [dur - s.fadeOut, dur], [1, 0], clamp) : 1)} />
        </Sequence>
      );
    })}
  </>
);
