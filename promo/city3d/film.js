// The film's clock for the 3D part: where the camera is, how far along everyone is, frame by frame.
export const W = 1080, H = 1920, FPS = 30;
/** The app's map at zoom 12, its 390 px filling the frame's width: metres a film pixel covers, and how high the camera hangs to show the same. */
export const MPP = 156543.03392 * Math.cos(-33.858 * Math.PI / 180) / 4096 * 390 / W;
const FLAT = MPP * H / 2 / Math.tan(18 * Math.PI / 180);
const mono = (ks) => { const xs = ks.map((k) => k[0]), ys = ks.map((k) => k[1]), n = xs.length, d = xs.slice(0, -1).map((x, i) => (ys[i + 1] - ys[i]) / (xs[i + 1] - x)); const m = xs.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2)); for (let i = 0; i < n - 1; i++) { if (!d[i]) { m[i] = m[i + 1] = 0; continue; } const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b; if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; } } return (x) => { if (x <= xs[0]) return ys[0]; if (x >= xs[n - 1]) return ys[n - 1]; let i = 0; while (x > xs[i + 1]) i++; const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h; return (2 * t ** 3 - 3 * t ** 2 + 1) * ys[i] + (t ** 3 - 2 * t ** 2 + t) * h * m[i] + (-2 * t ** 3 + 3 * t ** 2) * ys[i + 1] + (t ** 3 - t ** 2) * h * m[i + 1]; }; };
// Music: "Tonight" (Michael Ramir C., Mixkit), 105.02 BPM; its drop (74.61 s in the track) is film beat 8.
export const BPM = 105.02, BEAT = 60 / BPM * 30, TOTAL = Math.round(73 * BEAT);
export const b = (n) => n * BEAT;
/** The camera: beat → what it looks at (x, height, z), from how far, facing (0 = north), tilt down, lens, focus blur. */
const CAM = [
  // beat   x      y     z     dist   yaw  pitch fov  dof
  [0,     -900,   46,  -110,   400,    78,  8,   36,  15],
  [3.6,   -930,   50,  -110,   610,    60,  13,  36,  13],
  [7.5,   -1030,  40,  -210,  2000,    36,  25,  38,  9],
  [9.4,    260,    0, -2300, 24200,    15,  47,  42,  2],
  [15.9,   320,    0, -2200, 23300,    12,  48,  42,  2],
  [17.8,     0,   14,     0,  3900,   -34,  33,  39,  6],
  [19.5,     0,   14,     0,   580,   -82,  16,  36,  12],
  [22.0,     0,   14,     0,   500,  -104,  15,  36,  13],
  [24.0,     0,   30,     0,   560,  -158,  20,  36,  13],
  [25.7,     0,   24,     0,   290,  -208,  13,  36,  13],
  [28.2,     0,   24,     0,   330,  -226,  15,  36,  13],
  [29.8,     0,   24,     0,  1150,  -292,  46,  36,  10],
  [31.4,     0,   16,     0,   430,  -350,  44,  36,  12],
  [32.8,     0,   16,     0,   410,  -354,  43,  36,  12],
  [34.0,     0,   16,     0,   800,  -358,  62,  36,  11],
  [35.2,     0,   16,     0,   440,  -364,  49,  36,  12],
  [36.2,     0,   16,     0,   430,  -363,  46,  36,  12],
  [37.5,     0,   30,     0,   980,  -352,  52,  36,  11],
  [39.4, -1500,   40,   560,  1700,  -338,  36,  36,  10],
  [44.6, -1475,   40,   500,  2000,  -333,  37,  36,  10],
  [48.4,   600,    0,   360, FLAT,   -360,  89.95, 36, 0],
  [72,     600,    0,   360, FLAT,   -360,  89.95, 36, 0],
];
/** When the camera keeps to someone's ride: beats in, full, full, out. */
const FOLLOW = { ryan: [15.7, 18.1, 22.6, 25.3], jake: [22.6, 25.3, 28, 30.6], you: [28, 30.6, 32.8, 34.7], emily: [32.8, 34.7, 36.3, 39.2] };
const col = (i, f = (v) => v) => mono(CAM.map((k) => [b(k[0]), f(k[i])]));
const X = col(1), Y = col(2), Z = col(3), D = col(4, Math.log), YAW = col(5), P = col(6), F = col(7), O = col(8);
// (where nobody is followed: these, without the keys that are only an offset from a ride)
const FREE = CAM.filter((k) => k[1] || k[3]), XF = mono(FREE.map((k) => [b(k[0]), k[1]])), ZF = mono(FREE.map((k) => [b(k[0]), k[3]])); void X; void Z;
/** The ending: the evening of the invite, the harbour from Mrs Macquarie's Point with the sun going down. */
export const DUSK = 58;
const C2 = [[60, 110, 1420, -67, 5], [64, 104, 1230, -63, 4.4], [73, 104, 1120, -59.5, 4]];
const c2 = (i) => mono(C2.map((k) => [b(k[0]), k[i]])), Y2 = c2(1), D2 = c2(2), W2 = c2(3), P2 = c2(4);
export const cam = (f, w) => {
  if (f > b(DUSK)) return { x: -1030, y: Y2(f) + 120, z: -330, dist: D2(f), yaw: W2(f), pitch: P2(f), fov: 44, dof: 8, focus: D2(f) };
  let x = XF(f), z = ZF(f), y = Y(f), left = 1; let ax = 0, az = 0, ay = 0;
  for (const k in FOLLOW) { const [a, c, d, e] = FOLLOW[k].map(b), q = Math.min(sm(a, c, f), 1 - sm(d, e, f)); if (q > 0 && w) { const p = w.R[k].at(AT[k](f)); ax += p.x * q; az += p.z * q; ay += p.y * 1.25 * q; left -= q; } }
  left = Math.max(0, left); x = x * left + ax; z = z * left + az; y += ay;
  return { x, y, z, dist: Math.exp(D(f)), yaw: YAW(f), pitch: P(f), fov: F(f), dof: O(f) };
};
const LEN = { jake: 7181 };
/** How far along their way everyone is (metres from home), by beat. */
const AT = {
  ryan: mono([[14.5, 0], [16, 3600], [17.9, 8500], [19.4, 9420], [23.2, 10560], [25.6, 11080], [28, 11300], [39.4, 11921]].map(([x, y]) => [b(x), y])),
  jake: mono([[14.5, 0], [16, 1500], [20, 3500], [24.2, 5080], [25, 5270], [28.4, 5950], [31, 6500], [39.4, LEN.jake]].map(([x, y]) => [b(x), y])),
  you: mono([[14.5, 0], [16, 1900], [22, 4600], [29, 6560], [31, 6830], [33.4, 7420], [36, 7800], [39.4, 8177]].map(([x, y]) => [b(x), y])),
  emily: mono([[14.5, 0], [16, 1500], [23, 2900], [32, 4160], [34.4, 4400], [36.6, 4960], [39.4, 5974]].map(([x, y]) => [b(x), y])),
};
function sm(a, z, x) { const t = Math.min(1, Math.max(0, (x - a) / (z - a))); return t * t * (3 - 2 * t); }
export const state = (f, w) => {
  if (f > b(DUSK)) return { uY: 1.25, bank: 1, flat: 0, map: 0, dusk: 1, fog: [3200, 15000], line: 0, props: 1, ride: { you: 0, ryan: 1, jake: 0, emily: 0 }, at: { you: 0, ryan: 10230 + (f - b(62)) * 2.1, jake: 0, emily: 0 } };
  const c = cam(f, w), flat = sm(b(45), b(47.6), f), q = 1 - sm(b(38.6), b(40), f);
  return { uY: 1.25 * (1 - flat), bank: 1 - flat, flat, fog: [c.dist * 1.5 + 4500, c.dist * 3.4 + 21000], line: 1, props: 1 - sm(b(44.8), b(46.6), f), map: sm(b(45.4), b(47.4), f), ride: { you: q, ryan: q, jake: q, emily: q }, at: { you: AT.you(f), ryan: AT.ryan(f), jake: AT.jake(f), emily: AT.emily(f) } };
};
