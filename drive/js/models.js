// Everything in traffic, thinned by tools/traffic.mjs, which prints these numbers (metres; +z is forward, 0 the middle of the vehicle). `r` tyre, `wx` middle of the tyre from the car's middle line, `plates` front and rear [height, z, lean], `seat` the driver's hips, `rim` whose wheels it wears if its own are not worth showing, `wx2` the outer tyre of a twin rear axle. `w` share of traffic, `p` of parked cars
const REAL = {
  i4: { L: 4.783, W: 1.852, H: 1.448, r: .348, wx: .801, axles: [1.536, -1.344], plates: [[.467, 2.387], [.838, -2.273]], seat: [-.37, .62, .02], w: 6, p: 5 },
  q4: { L: 4.588, W: 1.865, H: 1.632, r: .374, wx: .8, axles: [1.439, -1.333], plates: [[.6, 2.291], [.941, -2.174]], seat: [-.38, .8, .05], w: 6, p: 5 },
  cooper: { L: 3.85, W: 1.727, H: 1.42, r: .306, wx: .734, axles: [1.161, -1.311], plates: [[.487, 1.917], [.764, -1.793]], seat: [-.36, .62, -.1], w: 4, p: 5 },
  fiat500e: { eyes: [[.57, .775, .042]], L: 3.632, W: 1.683, H: 1.527, r: .314, wx: .725, axles: [1.074, -1.239], plates: [[.482, 1.816], [.854, -1.661]], seat: [-.33, .75, -.1], w: 4, p: 5, rim: 'cooper' },
  eqe: { eyes: [[.60, .70, .028], [.70, .705, .028]], L: 4.946, W: 1.961, H: 1.527, r: .378, wx: .84, axles: [1.569, -1.515], plates: [[.42, 2.47], [.52, -2.42]], w: 5, p: 4 },
  mazda3: { L: 4.66, W: 1.797, H: 1.48, r: .339, wx: .774, axles: [1.405, -1.311], plates: [[.45, 2.305], [.8, -2.264]], w: 8, p: 8 },
  mazda3h: { L: 4.46, W: 1.795, H: 1.45, r: .346, wx: .787, axles: [1.325, -1.394], plates: [[.512, 2.242], [.783, -2.142]], w: 9, p: 9 },
  cx5: { L: 4.55, W: 1.84, H: 1.64, r: .365, wx: .786, axles: [1.329, -1.363], plates: [[.45, 2.274], [.8, -2.222]], w: 9, p: 9 },
  tucson: { L: 4.475, W: 1.85, H: 1.64, r: .353, wx: .762, axles: [1.268, -1.371], plates: [[.45, 2.249], [.8, -2.249]], seat: [-.37, .78, .1], w: 8, p: 8 },
  q7: { L: 5.052, W: 1.968, H: 1.75, r: .394, wx: .827, axles: [1.558, -1.442], plates: [[.45, 2.538], [.8, -2.475]], seat: [-.4, .82, .1], w: 4, p: 4 },
  tiguan: { L: 4.509, W: 1.839, H: 1.68, r: .361, wx: .8, axles: [1.308, -1.359], plates: [[.45, 2.191], [.8, -2.17]], seat: [-.38, .78, .05], w: 6, p: 6, rim: 'q4' },
  golf: { eyes: [[.448, .615, .046], [.645, .63, .028]], L: 4.15, W: 1.735, H: 1.35, r: .297, wx: .754, axles: [1.21, -1.289], plates: [[.432, 2.087], [.466, -2.068]], w: 4, p: 4 },
  micra: { L: 3.72, W: 1.585, H: 1.47, r: .297, wx: .717, axles: [1.12, -1.243], plates: [[.486, 1.872], [.734, -1.745]], w: 2, p: 2, rim: 'civic' },
  civic: { L: 4.07, W: 1.695, H: 1.32, r: .287, wx: .733, axles: [1.244, -1.319], plates: [[.412, 2.047], [.732, -1.911]], w: 2, p: 2 },
  commodore: { L: 4.894, W: 1.899, H: 1.5, r: .371, wx: .859, axles: [1.634, -1.38], plates: [[.45, 2.455], [.8, -2.409]], w: 5, p: 5 },
  bmw3: { L: 4.52, W: 1.817, H: 1.43, r: .319, wx: .765, axles: [1.518, -1.266], plates: [[.45, 2.272], [.8, -2.166]], w: 5, p: 5 },
  e46: { L: 4.492, W: 1.78, H: 1.37, r: .32, wx: .727, axles: [1.454, -1.249], plates: [[.45, 2.258], [.8, -2.183]], seat: [-.36, .58, -.1], w: 2, p: 2 },
  eclass: { L: 4.879, W: 1.854, H: 1.45, r: .33, wx: .803, axles: [1.575, -1.295], plates: [[.45, 2.452], [.8, -2.37]], seat: [-.38, .62, -.05], w: 5, p: 5 },
  sclass: { L: 5.12, W: 1.899, H: 1.47, r: .346, wx: .776, axles: [1.705, -1.401], plates: [[.412, 2.572], [.81, -2.489]], w: 3, p: 3 },
  a45: { eyes: [[.7025, .65, .032]], L: 4.299, W: 1.78, H: 1.41, r: .318, wx: .757, axles: [1.242, -1.445], plates: [[.41, 2.158], [.772, -2.017]], w: 3, p: 3 },
  a7: { L: 4.969, W: 1.908, H: 1.44, r: .355, wx: .825, axles: [1.579, -1.382], plates: [[.485, 2.493], [.738, -2.395]], seat: [-.38, .6, 0], w: 3, p: 3 },
  model3: { L: 4.694, W: 1.849, H: 1.46, r: .367, wx: .804, axles: [1.549, -1.405], plates: [[.413, 2.359], [.758, -2.331]], seat: [-.38, .6, .05], w: 9, p: 9 },
  volvo240: { L: 4.79, W: 1.71, H: 1.42, r: .315, wx: .676, axles: [1.434, -1.19], plates: [[.404, 2.4], [.635, -2.333]], w: 1, p: 1 },
  ranger: { eyes: [[.741, 1.044, .034]], L: 5.36, W: 2.0, H: 1.79, r: .411, wx: .832, axles: [1.732, -1.48], plates: [[.45, 2.597], [.8, -2.609]], w: 9, p: 9 },
  bt50: { L: 5.28, W: 1.87, H: 1.91, r: .39, wx: .806, axles: [1.666, -1.403], plates: [[.45, 2.624], [.8, -2.627]], w: 6, p: 6 },
  amarok: { L: 5.254, W: 1.954, H: 1.8, r: .38, wx: .833, axles: [1.729, -1.362], plates: [[.45, 2.639], [.8, -2.556]], seat: [-.4, .86, .35], w: 4, p: 4 },
  hilux: { L: 5.27, W: 1.855, H: 1.83, r: .36, wx: .847, axles: [1.831, -1.413], plates: [[.45, 2.598], [.8, -2.647]], seat: [-.38, .84, .35], w: 9, p: 9 },
  nv200: { L: 4.4, W: 1.695, H: 2.03, r: .351, wx: .672, axles: [1.357, -1.4], plates: [[.595, 2.212], [.848, -2.085]], w: 11, p: 7, van: 1 },
  // built by tools/heavy.py after the real ones, without badges: a delivery truck, a diesel low-floor bus, a new electric one, the yellow double-decker of the Northern Beaches, and the tram with and without a cab
  truck: { L: 7.4, W: 2.2, H: 3.14, r: .4, wx: .855, wx2: .94, axles: [2.55, -1.65], plates: [[.535, 3.73], [.74, -3.67]], w: 3, p: 0, big: 1, box: 1 },
  bus: { L: 12.3, W: 2.5, H: 3.34, r: .48, wx: 1.07, axles: [3.43, -2.67], plates: [[.43, 6.13], [.56, -6.16]], w: 4, p: 0, big: 1, bus: 1, paint: [.80, .82, .84] },
  ebus: { L: 12.2, W: 2.5, H: 3.48, r: .48, wx: 1.07, axles: [3.38, -2.62], plates: [[.43, 6.07], [.56, -6.11]], w: 4, p: 0, big: 1, bus: 1, paint: [.80, .82, .84] },
  deck: { L: 12, W: 2.5, H: 4.44, r: .48, wx: 1.07, axles: [3.28, -2.35, -3.68], plates: [[.43, 5.98], [.56, -6.01]], w: 1.6, p: 0, big: 1, bus: 1, paint: [.86, .52, .02] },
  tram: { L: 13.2, W: 2.65, H: 3.59, axles: [], plates: [], w: 0, p: 0, big: 1 },
  trammid: { L: 13.2, W: 2.65, H: 3.52, axles: [], plates: [], w: 0, p: 0, big: 1 },
};
// a taxi: another car's body (`like`) with a lit sign on the roof
REAL.taxi = { ...REAL.eclass, like: 'eclass', w: 12, p: 0, taxi: 1, paint: [.72, .73, .74] };
export const MODELS = {}; for (const [id, m] of Object.entries(REAL)) MODELS[id] = { ...m, id, wb: m.axles[0] - m.axles[1], fo: m.L / 2 - m.axles[0], half: Math.max(.93, m.W / 2) };
const pick = (k) => { const all = Object.values(MODELS).filter((m) => m[k]), sum = all.reduce((a, m) => a + m[k], 0); return (r) => { r *= sum; for (const m of all) if ((r -= m[k]) <= 0) return m; return all[0]; }; };
export const inTraffic = pick('w'), atKerb = pick('p');
