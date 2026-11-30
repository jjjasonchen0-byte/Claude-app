// Advert 2's footage clocks: film frame → frame of the race (60 fps) and of the invite (30 fps).
import { beatF, DROP } from './grid';
import { retime } from './retime';

// ---------------------------------------------------------------- the footage's clock
/** The race (60 fps footage): film frame → race frame. The floods start on the drop; slow as they close in,
 * slowest as the meeting point lands (race 232, on beat 36), quick through the routes drawing, held on the times. */
export const RACE_AT: [number, number][] = [
  [DROP, 48], [beatF(28), 128], [beatF(32), 190], [beatF(35), 228], [beatF(36), 233], [beatF(38), 262],
  [beatF(41), 420], [beatF(43.4), 459.5], [beatF(44), 461.5], [beatF(48), 494], [beatF(53.5), 644],
  // (race 460→461 is where the app swaps everyone's labels at once: spread over 9 frames, it dissolves)
];
export const raceAt = retime(RACE_AT);
/** The race's last frame before the floods (the sheet gone, everyone's pin on the map): held through the gap. */
export const RACE_HELD = 46;

export const RACE_LAST = 644;
/**
 * When each race frame was really drawn (ms of page time). The rig stepped the page 17 ms a frame
 * (Playwright's clock rounds 16.67 up to whole ms) while the page's animation frames fire on a 16 ms grid,
 * so the floods, routes and map moves (all drawn in animation frames) moved 16 ms a frame but 32 ms every
 * 16th frame: a stutter four times a second. Frame k (1-based) shows the page as at 16·⌊(4 + 17k)/16⌋ ms
 * (the phase from where the jumps fall in the footage: frames 60, 76, 92, …).
 */
export const raceDrawnAt = (k: number) => 16 * Math.floor((4 + 17 * k) / 16);
/** The race at frame t of an even clock (fractional): the real frames either side of that moment, and how far between them. */
export const raceFrames = (t: number) => {
  const tau = 4 + 17 * t - 8; // (centred: frame k covers the 16 ms before its drawing time)
  let k = Math.max(1, Math.min(RACE_LAST - 1, Math.round(t)));
  while (k > 1 && raceDrawnAt(k) > tau) k--;
  while (k < RACE_LAST - 1 && raceDrawnAt(k + 1) <= tau) k++;
  const w = Math.min(1, Math.max(0, (tau - raceDrawnAt(k)) / (raceDrawnAt(k + 1) - raceDrawnAt(k))));
  return { a: k, b: k + 1, w };
};
/** The invite (30 fps footage, right after the race): the sheet pulled up (everyone's times), Send invite
 * tapped on beat 56, the invite page with tonight's time. */
export const SEND_AT: [number, number][] = [
  [beatF(53.5), 1], [beatF(54), 8], [beatF(55.1), 26], [beatF(56), 56], [beatF(57.1), 67], [beatF(58), 86], [beatF(59.2), 102],
  // (the app's page slide, send 56–67, a little slower than life so its first big steps dissolve)
];
export const sendAt = retime(SEND_AT);
export const SEND_LAST = 102;
const film = (sendFrame: number) => { // the film frame where the invite footage shows a frame (for the finger)
  let lo = SEND_AT[0][0], hi = SEND_AT[SEND_AT.length - 1][0];
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (sendAt(m) < sendFrame) lo = m; else hi = m; }
  return hi;
};
export const PULL = { down: film(10), up: film(26) };
export const TAP = film(56);
