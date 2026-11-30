// Advert 2's clock (SPEC-2.md §3): House Vibez (Lily J, Mixkit), 122.003 BPM. The track's beat n falls
// at 0.066 + n·0.49179 s (fitted on its percussion: claps on beats 2 and 4, the kick on every beat).
// The film starts on the track's beat 104, so film beat b is the track's beat 104 + b: the groove fading
// out, the clap build (film beats 2–19), two empty bars, and the drop on film beat 24.
export const BPM = 122.00322;
const BEAT_S = 60 / BPM;
/** Where the film starts in the track (s): its beat 104. */
export const MUSIC_FROM_S = 0.066 + 104 * BEAT_S;
/** Film beat b → film frame (30 fps). */
export const beatF = (b: number) => b * BEAT_S * 30;
/** Frames per beat (14.75). */
export const BEAT = BEAT_S * 30;
/** The drop: film beat 24. */
export const DROP = beatF(24);
/** The film's length: 76 beats and a second's hold on the end card. */
export const TOTAL2 = Math.round(beatF(78));
