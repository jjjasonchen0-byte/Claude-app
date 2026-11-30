// Advert 2's footage clocks: film frame → frame of the race (60 fps) and of the invite (30 fps).
import { CITY } from './city';
import { retime } from './retime';

// ---------------------------------------------------------------- the footage's clock
/** The race (60 fps footage): film frame → race frame (city.ts). */
export const RACE_AT = CITY.raceAt;
export const raceAt = retime(RACE_AT);
/** The race's last frame before the floods (the sheet gone, everyone's pin on the map): held through the gap. */
export const RACE_HELD = CITY.raceHeld;
export const RACE_LAST = CITY.raceLast;
/** The race at frame t of an even clock (fractional): the real frames either side of that moment (by when each
 * was really drawn: city.ts), and how far between them. */
export const raceFrames = (t: number) => {
  const tau = CITY.ideal(t);
  const at = CITY.drawnAt;
  let k = Math.max(1, Math.min(RACE_LAST - 1, Math.round(t)));
  while (k > 1 && at(k) > tau) k--;
  while (k < RACE_LAST - 1 && at(k + 1) <= tau) k++;
  const w = Math.min(1, Math.max(0, (tau - at(k)) / (at(k + 1) - at(k))));
  return { a: k, b: k + 1, w };
};
/** The invite (30 fps footage, right after the race): the sheet pulled up (everyone's times), Send invite
 * tapped on beat 56, the invite page with tonight's time. */
export const SEND_AT: [number, number][] = CITY.sendAt;
export const sendAt = retime(SEND_AT);
export const SEND_LAST = CITY.sendLast;
const film = (sendFrame: number) => { // the film frame where the invite footage shows a frame (for the finger)
  let lo = SEND_AT[0][0], hi = SEND_AT[SEND_AT.length - 1][0];
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (sendAt(m) < sendFrame) lo = m; else hi = m; }
  return hi;
};
export const PULL = { down: film(10), up: film(26) };
export const TAP = film(56);
