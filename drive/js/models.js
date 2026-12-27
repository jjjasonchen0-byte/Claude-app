// Drawn here: a delivery truck, the buses and the tram. Sizes follow the real vehicles (metres); shapes are our own likenesses, without badges. The cars are further down.
// Everything is measured from the nose back, and up from the road: `top` is the outline over bonnet, roof and boot, `belt` the line under the windows,
// `ws`/`rs` the windscreen and rear screen [foot, head], `fo` nose to front axle. `w` share of traffic, `p` of parked cars.
const M = {
  // ---- a delivery truck
  truck: { year: '2008–26', L: 7.4, W: 2.2, wb: 4.2, fo: 1.15, r: .4, w: 3, p: 0, big: 1, box: 1, solid: 5.45, low: .45, top: [[0, .7], [.06, 1.2], [.25, 1.5], [.85, 2.3], [1.2, 2.38], [1.85, 2.36], [1.95, 3.1], [2.05, 3.12], [7.3, 3.12], [7.38, 3.05], [7.4, 1.0]], belt: [[0, .7], [1.3, 1.3], [2.2, 1.0], [7.4, 1.0]], ws: [.27, .84], rs: [7.4, 7.39], post: [], doors: [.7, 1.75], sign: '' },
  // ---- Sydney buses: a diesel low-floor, a new electric one and the yellow double-decker of the Northern Beaches
  bus: { year: '2008–14', L: 12.3, W: 2.5, wb: 6.1, fo: 2.75, r: .48, w: 4, p: 0, big: 1, box: 1, bus: 1, low: .28, H2: 2.62, accent: 0x0b3f8c, top: [[0, .8], [.04, 2.5], [.18, 2.98], [.7, 3.1], [11.8, 3.1], [12.1, 3.02], [12.27, 2.6], [12.3, 1.0]], belt: [[0, 1.14], [12.3, 1.14]], ws: [0, .1], rs: [12.3, 12.2], post: [2.45, 3.9, 5.35, 6.75, 8.15, 9.55, 10.9], doors: [.55, 1.75, 5.5, 6.75], sign: '373 Coogee' },
  ebus: { year: '2021–26', L: 12.2, W: 2.5, wb: 6.0, fo: 2.7, r: .48, w: 4, p: 0, big: 1, box: 1, bus: 1, pod: 1, low: .26, H2: 2.68, accent: 0x0b3f8c, top: [[0, .8], [.05, 2.0], [.3, 2.95], [.75, 3.16], [1.6, 3.3], [10.9, 3.3], [11.6, 3.18], [12.1, 3.05], [12.17, 2.6], [12.2, 1.0]], belt: [[0, 1.0], [12.2, 1.12]], ws: [.05, .3], rs: [12.2, 12.1], post: [2.45, 4.1, 5.35, 6.75, 8.5, 10.2], doors: [.6, 1.85, 5.4, 6.7], sign: '441 City Art Gallery' },
  deck: { year: '2017–26', L: 12.5, W: 2.5, wb: 6.6, fo: 2.7, r: .48, w: 1.6, p: 0, big: 1, box: 1, bus: 2, low: .26, H2: 2.05, accent: 0x15181c, paint: [.86, .52, .02], top: [[0, .8], [.04, 2.4], [.12, 3.7], [.4, 4.2], [.9, 4.29], [12, 4.29], [12.35, 4.2], [12.47, 3.7], [12.5, 1.0]], belt: [[0, 1.14], [12.5, 1.14]], ws: [0, .1], rs: [12.5, 12.4], post: [2.45, 3.95, 5.4, 6.9, 8.4, 9.9, 11.2], doors: [.55, 1.75, 5.5, 6.75], sign: 'B1 Mona Vale' },
  tram: { L: 13.2, W: 2.65, wb: 6.8, fo: 3.2, r: .3, w: 0, p: 0, big: 1, box: 1, tram: 1, low: .16, H2: 2.62, accent: 0xc01c22, top: [[0, .7], [.1, 1.3], [.5, 2.4], [1.3, 3.3], [2.2, 3.42], [13, 3.42], [13.18, 3.2], [13.2, 1.0]], belt: [[0, .8], [1.6, 1.2], [13.2, 1.2]], ws: [.3, 1.5], rs: [13.2, 13.19], post: [3.6, 5.5, 7.6, 9.5, 11.2], doors: [2.2, 3.5, 7.2, 8.5, 11.4, 12.6], sign: 'L2 Circular Quay' },
};
// from nose-back to the game's axes: +z is forward, 0 the middle of the vehicle
export const MODELS = {}; for (const [id, m] of Object.entries(M)) {
  const h = m.L / 2, z = (d) => h - d, flip = (a) => a.map(([d, y]) => [z(d), y]).reverse(); MODELS[id] = { ...m, id, top: flip(m.top), belt: flip(m.belt), ws: m.ws.map(z), rs: m.rs.map(z), post: m.post.map(z), doors: m.doors.map(z), solid: m.solid === undefined ? undefined : z(m.L - m.solid), axles: [h - m.fo, h - m.fo - m.wb], half: Math.max(.93, m.W / 2) }; }
// Real cars, thinned by tools/traffic.mjs, which prints these numbers. `r` tyre, `wx` middle of the tyre from the car's middle line, `plates` front and rear [height, z, lean], `seat` the driver's hips, `rim` whose wheels it wears if its own are not worth showing
const REAL = {
  i4: { L: 4.783, W: 1.852, H: 1.448, r: .348, wx: .801, axles: [1.536, -1.344], plates: [[.467, 2.387], [.838, -2.273]], seat: [-.37, .62, .02], w: 6, p: 5 },
  q4: { L: 4.588, W: 1.865, H: 1.632, r: .374, wx: .8, axles: [1.439, -1.333], plates: [[.6, 2.291], [.941, -2.174]], seat: [-.38, .8, .05], w: 6, p: 5 },
  cooper: { L: 3.85, W: 1.727, H: 1.42, r: .306, wx: .734, axles: [1.161, -1.311], plates: [[.487, 1.917], [.764, -1.793]], seat: [-.36, .62, -.1], w: 4, p: 5 },
  fiat500e: { L: 3.632, W: 1.683, H: 1.527, r: .314, wx: .725, axles: [1.074, -1.239], plates: [[.482, 1.816], [.854, -1.661]], seat: [-.33, .75, -.1], w: 4, p: 5, rim: 'cooper' },
  eqe: { L: 4.946, W: 1.961, H: 1.527, r: .378, wx: .84, axles: [1.569, -1.515], plates: [[.42, 2.47], [.52, -2.42]], w: 5, p: 4 },
  mazda3: { L: 4.66, W: 1.797, H: 1.48, r: .339, wx: .774, axles: [1.405, -1.311], plates: [[.45, 2.305], [.8, -2.264]], w: 8, p: 8 },
  mazda3h: { L: 4.46, W: 1.795, H: 1.45, r: .346, wx: .787, axles: [1.325, -1.394], plates: [[.512, 2.242], [.783, -2.142]], w: 9, p: 9 },
  cx5: { L: 4.55, W: 1.84, H: 1.64, r: .365, wx: .786, axles: [1.329, -1.363], plates: [[.45, 2.274], [.8, -2.222]], w: 9, p: 9 },
  tucson: { L: 4.475, W: 1.85, H: 1.64, r: .353, wx: .762, axles: [1.268, -1.371], plates: [[.45, 2.249], [.8, -2.249]], seat: [-.37, .78, .1], w: 8, p: 8 },
  q7: { L: 5.052, W: 1.968, H: 1.75, r: .394, wx: .827, axles: [1.558, -1.442], plates: [[.45, 2.538], [.8, -2.475]], seat: [-.4, .82, .1], w: 4, p: 4 },
  tiguan: { L: 4.509, W: 1.839, H: 1.68, r: .361, wx: .8, axles: [1.308, -1.359], plates: [[.45, 2.191], [.8, -2.17]], seat: [-.38, .78, .05], w: 6, p: 6, rim: 'q4' },
  golf: { L: 4.15, W: 1.735, H: 1.35, r: .297, wx: .754, axles: [1.21, -1.289], plates: [[.432, 2.087], [.466, -2.068]], w: 4, p: 4 },
  micra: { L: 3.72, W: 1.585, H: 1.47, r: .297, wx: .717, axles: [1.12, -1.243], plates: [[.486, 1.872], [.734, -1.745]], w: 2, p: 2, rim: 'civic' },
  civic: { L: 4.07, W: 1.695, H: 1.32, r: .287, wx: .733, axles: [1.244, -1.319], plates: [[.412, 2.047], [.732, -1.911]], w: 2, p: 2 },
  commodore: { L: 4.894, W: 1.899, H: 1.5, r: .371, wx: .859, axles: [1.634, -1.38], plates: [[.45, 2.455], [.8, -2.409]], w: 5, p: 5 },
  bmw3: { L: 4.52, W: 1.817, H: 1.43, r: .319, wx: .765, axles: [1.518, -1.266], plates: [[.45, 2.272], [.8, -2.166]], w: 5, p: 5 },
  e46: { L: 4.492, W: 1.78, H: 1.37, r: .32, wx: .727, axles: [1.454, -1.249], plates: [[.45, 2.258], [.8, -2.183]], seat: [-.36, .58, -.1], w: 2, p: 2 },
  eclass: { L: 4.879, W: 1.854, H: 1.45, r: .33, wx: .803, axles: [1.575, -1.295], plates: [[.45, 2.452], [.8, -2.37]], seat: [-.38, .62, -.05], w: 5, p: 5 },
  sclass: { L: 5.12, W: 1.899, H: 1.47, r: .346, wx: .776, axles: [1.705, -1.401], plates: [[.412, 2.572], [.81, -2.489]], w: 3, p: 3 },
  a45: { L: 4.299, W: 1.78, H: 1.41, r: .318, wx: .757, axles: [1.242, -1.445], plates: [[.41, 2.158], [.772, -2.017]], w: 3, p: 3 },
  a7: { L: 4.969, W: 1.908, H: 1.44, r: .355, wx: .825, axles: [1.579, -1.382], plates: [[.485, 2.493], [.738, -2.395]], seat: [-.38, .6, 0], w: 3, p: 3 },
  model3: { L: 4.694, W: 1.849, H: 1.46, r: .367, wx: .804, axles: [1.549, -1.405], plates: [[.413, 2.359], [.758, -2.331]], seat: [-.38, .6, .05], w: 9, p: 9 },
  volvo240: { L: 4.79, W: 1.71, H: 1.42, r: .315, wx: .676, axles: [1.434, -1.19], plates: [[.404, 2.4], [.635, -2.333]], w: 1, p: 1 },
  ranger: { L: 5.36, W: 2.0, H: 1.79, r: .411, wx: .832, axles: [1.732, -1.48], plates: [[.45, 2.597], [.8, -2.609]], w: 9, p: 9 },
  bt50: { L: 5.28, W: 1.87, H: 1.91, r: .39, wx: .806, axles: [1.666, -1.403], plates: [[.45, 2.624], [.8, -2.627]], w: 6, p: 6 },
  amarok: { L: 5.254, W: 1.954, H: 1.8, r: .38, wx: .833, axles: [1.729, -1.362], plates: [[.45, 2.639], [.8, -2.556]], seat: [-.4, .86, .35], w: 4, p: 4 },
  hilux: { L: 5.27, W: 1.855, H: 1.83, r: .36, wx: .847, axles: [1.831, -1.413], plates: [[.45, 2.598], [.8, -2.647]], seat: [-.38, .84, .35], w: 9, p: 9 },
  nv200: { L: 4.4, W: 1.695, H: 2.03, r: .351, wx: .672, axles: [1.357, -1.4], plates: [[.595, 2.212], [.848, -2.085]], w: 11, p: 7, van: 1 },
};
// a taxi: another car's body (`like`) with a lit sign on the roof
REAL.taxi = { ...REAL.eclass, like: 'eclass', w: 12, p: 0, taxi: 1, paint: [.72, .73, .74] };
for (const [id, m] of Object.entries(REAL)) MODELS[id] = { ...m, id, real: 1, wb: m.axles[0] - m.axles[1], fo: m.L / 2 - m.axles[0], half: Math.max(.93, m.W / 2) };
const pick = (k) => { const all = Object.values(MODELS).filter((m) => m[k]), sum = all.reduce((a, m) => a + m[k], 0); return (r) => { r *= sum; for (const m of all) if ((r -= m[k]) <= 0) return m; return all[0]; }; };
export const inTraffic = pick('w'), atKerb = pick('p');
