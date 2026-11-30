// Advert 2's city: New York (as first made) or Sydney (render with --props='{"city":"sydney"}'). Everything
// that differs between them: the footage, the suburbs the friends shout, where they stand, the race's
// timings and the camera over it, everyone's times, the venue and the invite.
import { getInputProps } from 'remotion';
import type { Key } from '../kit';
import { EASE, SCREEN_W } from '../theme';
import { beatF, DROP } from './grid';
import nycMeta from '../../public/captures-hd-dark/meta.json';
import sydMeta from '../../public/captures-hd-sydney/meta.json';

export type Who = 'jake' | 'ryan' | 'emily' | 'you';
type Pt = { x: number; y: number };
export type Meta = {
  pins: Record<Who, Pt>;
  send: { pull: { x: number; y: number; frame: number; to: number }; tapSend: { x: number; y: number; frame: number }; text: { x: number; y: number; w: number; h: number } };
};
/** The camera that fills the frame with the phone's screen (the map edge to edge). */
export const FILL = 1080 / SCREEN_W;

type City = {
  /** Where the footage is (public/…). */
  dir: string;
  meta: Meta;
  /** What each shouts as they pull (where they live), and where the shout sits from their dot (world px). */
  shout: Record<Who, string>;
  shoutAt: Record<Who, Pt>;
  /** Where the tug of war stands them, and the knot's rest (world px): roughly as the city has them. */
  tug: Record<Who, Pt>;
  knot: Pt;
  /** The meeting point on the race's map (app px: the centre of its blue dot, measured on the footage). */
  spot: Pt;
  /** Where the camera looks once the map is up (world y). */
  gapY: number;
  /** Film frame → race frame (60 fps footage), the frame held through the gap, the last frame. */
  raceAt: [number, number][];
  raceHeld: number;
  raceLast: number;
  /** When race frame k was really drawn (ms), and the moment an even clock wants at frame t (ms). */
  drawnAt: (k: number) => number;
  ideal: (t: number) => number;
  /** Film frame → invite frame (30 fps footage), its last frame. */
  sendAt: [number, number][];
  sendLast: number;
  /** The camera over the race, from the drop to beat 48. */
  raceKeys: (gapY: number) => Key[];
  /** Everyone's time (minutes), quickest first. */
  times: { who: Who; min: number }[];
  /** The invite as it lifts off the phone. */
  invite: { title: string; address: string; when: string };
  /** The words over the map on one line (where a pin sits close under them), and the time chips small,
   * bottom right (where a pin sits at the bottom left). */
  oneLine?: boolean;
  compactChips?: boolean;
};

const NYC: City = {
  dir: 'captures-hd-dark',
  meta: nycMeta as unknown as Meta,
  shout: { jake: 'Uptown!', ryan: 'Hoboken!', emily: 'Greenpoint!', you: 'Williamsburg!' },
  shoutAt: { jake: { x: 175, y: -6 }, ryan: { x: 30, y: 92 }, emily: { x: -10, y: 96 }, you: { x: -190, y: 44 } },
  tug: { jake: { x: 600, y: 790 }, ryan: { x: 250, y: 1080 }, emily: { x: 880, y: 1000 }, you: { x: 780, y: 1390 } },
  knot: { x: 620, y: 1060 },
  spot: { x: 219.8, y: 444.7 },
  gapY: 860,
  // the floods start on the drop; slow as they close in, slowest as the meeting point lands (race 232, on
  // beat 36), quick through the routes drawing, held on the times; race 460→461, where the app swaps
  // everyone's labels at once, spread over 9 frames so it dissolves
  raceAt: [
    [DROP, 48], [beatF(28), 128], [beatF(32), 190], [beatF(35), 228], [beatF(36), 233], [beatF(38), 262],
    [beatF(41), 420], [beatF(43.4), 459.5], [beatF(44), 461.5], [beatF(48), 494], [beatF(53.5), 644],
  ],
  raceHeld: 46,
  raceLast: 644,
  // The rig stepped this footage 17 ms a frame (Playwright's clock rounds 16.67 up to whole ms) while the
  // page's animation frames fire on a 16 ms grid, so the floods and map moved 16 ms a frame but 32 ms every
  // 16th frame: frame k shows the page as at 16·⌊(4 + 17k)/16⌋ ms (the phase from where the jumps fall).
  drawnAt: (k) => 16 * Math.floor((4 + 17 * k) / 16),
  ideal: (t) => 4 + 17 * t - 8,
  sendAt: [[beatF(53.5), 1], [beatF(54), 8], [beatF(55.1), 26], [beatF(56), 56], [beatF(57.1), 67], [beatF(58), 86], [beatF(59.2), 102]],
  sendLast: 102,
  // the drop's punch in, down Manhattan with Jake's flood (the map tilted away, its avenues upright), a
  // swing across the river to Emily's and yours, back to where they meet (low in the frame, Jake clear of
  // the words), up over the routes
  raceKeys: (gapY) => [
    { f: DROP, cam: { x: 540, y: gapY, zoom: FILL, rx: 0, ry: 0, rz: 0 } },
    { f: DROP + 5, cam: { x: 548, y: 850, zoom: 1.56 }, ease: EASE.out },
    { f: beatF(26), cam: { x: 575, y: 720, zoom: 2.2, rx: 18, rz: -6 }, ease: EASE.cameraInOut },
    { f: beatF(29), cam: { x: 600, y: 700, zoom: 2.95, rx: 29, rz: -9 } },
    { f: beatF(32.4), cam: { x: 610, y: 900, zoom: 3.15, rx: 30, rz: -10 }, ease: EASE.cameraInOut },
    { f: beatF(34), cam: { x: 690, y: 1060, zoom: 2.65, rx: 28, rz: 5 }, ease: EASE.cameraInOut },
    { f: beatF(36), cam: { x: 600, y: 780, zoom: 2.15, rx: 26, rz: 0 }, ease: EASE.camera },
    { f: beatF(38), cam: { x: 590, y: 800, zoom: 1.98, rx: 20, rz: 0 } },
    { f: beatF(41), cam: { x: 545, y: 900, zoom: 1.68, rx: 12, rz: 0 }, ease: EASE.cameraInOut },
    { f: beatF(48), cam: { x: 540, y: 905, zoom: 1.6, rx: 8, rz: 0 } },
  ],
  times: [{ who: 'jake', min: 29 }, { who: 'you', min: 30 }, { who: 'ryan', min: 31 }, { who: 'emily', min: 34 }],
  invite: { title: 'Let’s meet at Handcraft', address: '367 3rd Avenue, Manhattan', when: 'Fri, Dec 4 · 8:00 PM' },
};

/** Sydney (capture/race-hd.mjs --city sydney): Jake in Crows Nest (bike), Ryan in Balmain, Emily in
 * Marrickville and You at Bondi Junction (by train or bus); they meet at Zushi, Barangaroo, on the harbour. */
const SYD: City = {
  dir: 'captures-hd-sydney',
  meta: sydMeta as unknown as Meta,
  shout: { jake: 'Crows Nest!', ryan: 'Balmain!', emily: 'Marrickville!', you: 'Bondi Junction!' },
  shoutAt: { jake: { x: 185, y: -6 }, ryan: { x: 30, y: 92 }, emily: { x: 70, y: 92 }, you: { x: -60, y: 92 } },
  // (as the map has them: Jake north, Ryan west, Emily south-west, you east)
  tug: { jake: { x: 580, y: 760 }, ryan: { x: 250, y: 1000 }, emily: { x: 300, y: 1380 }, you: { x: 870, y: 1240 } },
  knot: { x: 570, y: 1080 },
  spot: { x: 195.9, y: 379.9 },
  // (the screen's top edge stays out of frame: at least 137.5 + 675.6)
  gapY: 815,
  // the floods start on the drop (race 57); slowest as the meeting point lands (race 246, on beat 36); quick
  // through the routes drawing; race 488→489, the label swap, spread into a dissolve; the result at 524
  raceAt: [
    [DROP, 57], [beatF(28), 137], [beatF(32), 200], [beatF(35), 240], [beatF(36), 246], [beatF(38), 276],
    [beatF(41), 443], [beatF(43.4), 487.5], [beatF(44), 489.5], [beatF(48), 524], [beatF(50), 558], [beatF(53.5), 674],
  ],
  // (race 524–558: the app's quick zoom onto the result, slowed to half speed so it blends, not jumps)
  raceHeld: 50,
  raceLast: 674,
  // (filmed 16 ms a frame: every frame exactly one animation frame on)
  drawnAt: (k) => 16 * k,
  ideal: (t) => 16 * t,
  sendAt: [[beatF(53.5), 1], [beatF(54), 8], [beatF(55.1), 26], [beatF(56), 56], [beatF(57.1), 68], [beatF(58), 86], [beatF(59.2), 102]],
  sendLast: 102,
  // the drop's punch in; down from Crows Nest with Jake's flood to the harbour (the map tilted away); a swing
  // east to yours coming in from Bondi Junction; back to Barangaroo as they meet (low in the frame, Jake
  // clear of the words); up over the routes
  raceKeys: (gapY) => [
    { f: DROP, cam: { x: 540, y: gapY, zoom: FILL, rx: 0, ry: 0, rz: 0 } },
    { f: DROP + 5, cam: { x: 545, y: 805, zoom: 1.56 }, ease: EASE.out },
    { f: beatF(26), cam: { x: 555, y: 700, zoom: 2.2, rx: 18, rz: -4 }, ease: EASE.cameraInOut },
    { f: beatF(29), cam: { x: 560, y: 690, zoom: 2.6, rx: 28, rz: -6 } },
    { f: beatF(32.4), cam: { x: 555, y: 770, zoom: 2.45, rx: 30, rz: -4 }, ease: EASE.cameraInOut },
    { f: beatF(34), cam: { x: 690, y: 950, zoom: 2.5, rx: 28, rz: 6 }, ease: EASE.cameraInOut },
    { f: beatF(36), cam: { x: 560, y: 680, zoom: 2.46, rx: 26, rz: 0 }, ease: EASE.camera },
    { f: beatF(38), cam: { x: 555, y: 700, zoom: 2.15, rx: 20, rz: 0 } },
    { f: beatF(41), cam: { x: 545, y: 830, zoom: 1.62, rx: 12, rz: 0 }, ease: EASE.cameraInOut },
    { f: beatF(48), cam: { x: 540, y: 840, zoom: 1.55, rx: 8, rz: 0 } },
  ],
  times: [{ who: 'jake', min: 19 }, { who: 'ryan', min: 27 }, { who: 'you', min: 28 }, { who: 'emily', min: 29 }],
  invite: { title: 'Let’s meet at Zushi', address: 'Wulugul Walk, Barangaroo', when: 'Fri, 4 Dec · 8:00 pm' },
  oneLine: true,
  compactChips: true,
};

export const SYDNEY = (getInputProps() as { city?: string }).city === 'sydney';
export const CITY: City = SYDNEY ? SYD : NYC;
