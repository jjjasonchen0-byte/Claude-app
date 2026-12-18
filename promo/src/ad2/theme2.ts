// Advert 2's tokens (SPEC-2.md §1): a daylight studio, the app's own colours, and the music's beat grid.
import { Easing } from 'remotion';
export { FONT, W, H, FPS, K, clamp, EASE } from '../theme';

/** The light stage and the type on it. */
export const L = {
  stage: '#f5f5f7',
  ink: '#000000',
  inkSoft: 'rgba(60,60,67,0.6)',
  accent: '#007aff',
  chip: '#1c1c1e',
  white: '#ffffff',
};

/** The four people, as the app colours them (You, then the friends in the order they were added). */
export const CAST = [
  { name: 'You', initial: 'Y', color: '#007aff', way: 'on foot' },
  { name: 'Olivia', initial: 'O', color: '#ff9500', way: 'by bike' },
  { name: 'Ben', initial: 'B', color: '#34c759', way: 'by subway' },
  { name: 'Chloe', initial: 'C', color: '#af52de', way: 'by car' },
] as const;

/**
 * The music: House Vibez (Lily J, Mixkit), 122.003 BPM, played from its beat 80 (39.3953 s in), so the
 * film's beat k is at k beats from the start (assets-src/house-vibez-grid.json: 98.7 % of beats on a
 * percussion transient, mean error 5.0 ms). The breakdown starts on k16; the last hit before two silent
 * beats is k44; the drop is k48.
 */
export const BPM = 122.003;
export const BEAT_S = 60 / BPM;
export const MUSIC_FROM_S = 7.9207 + (80 - 16) * BEAT_S; // 39.3953 s
/** Film frame of beat k (fractional). */
export const kf = (k: number) => k * BEAT_S * 30;
/** Film frame of beat k, rounded. */
export const beat = (k: number) => Math.round(kf(k));

export const E2 = {
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inCubic: (t: number) => t * t * t,
  outBack: (t: number, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
  inOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  outQuad: (t: number) => t * (2 - t),
  inOutSin: Easing.inOut(Easing.sin),
};
/** Progress through [a, b] (frames), eased, clamped. */
export const seg = (f: number, a: number, b: number, ease: (t: number) => number = (t) => t) => ease(Math.min(1, Math.max(0, (f - a) / (b - a))));
export const lerp = (t: number, a: number, b: number) => a + (b - a) * t;
