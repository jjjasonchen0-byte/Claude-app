// Advert 3's clock (SPEC-3.md): "Tonight" (Michael Ramir C., Mixkit), 105.02 BPM. The film's beat 8 is the track's
// drop (74.61 s in); its beat 72 is the track's own last beat.
export const BEAT = (60 / 105.02) * 30;
/** Beat → film frame. */
export const b = (n: number) => n * BEAT;
export const MUSIC_FROM_S = 74.61 - (8 * 60) / 105.02;
export const TOTAL3 = Math.round(b(73));
/** The phone's part: the flat city is the app's own map at FLAT; the footage's 40th picture (the sheet about to be pulled) is on PULL. */
export const FLAT = b(48.4), PULL = b(50.6);
/** Film frame → picture of the app's take (60 a second, 16 ms apart; every other one is the film's even 30, and the only ones kept). */
export const pic = (f: number, last: number) => Math.max(2, Math.min(last, 40 + 2 * (Math.round(f) - Math.round(PULL))));
/** The other way: when a picture is on screen. */
export const at = (p: number) => Math.round(PULL) + (p - 40) / 2;
