import { SHAPES } from './shapes.js';
// The cars you can drive. A and B are the distances from the balance point to the front and rear axle, measured from each model by
// tools/realcars.mjs, like the wheel radius rw, half track, half width and the two ends. Power, torque, weight, top speed and the
// 0-100 time are the makers' figures; `final` is set so the car matches that time, and weight split and the Mini's ratios are estimates.
const electric = (nm, kw) => (r) => Math.min(nm, kw * 9549 / Math.max(r, 1));
const CONCEPT = { name: 'Concept', about: 'A design study, not a car on sale', file: 'assets/car.glb', bytes: 3301672, M: 1680, A: 1.42, B: 1.38, rw: .384, track: .82, wide: .95, nose: 2.39, tail: -2.39, hcg: .5, fd: .42, gears: [3.55, 2.2, 1.56, 1.19, .95, .77, .63], final: 3.75, idle: 900, red: 7100, torque: (r) => 455 * Math.max(.25, 1 - ((r - 4100) / 5600) ** 2), eye: [0, .955, .42], cabin: { wheel: [0, .645, .932], R: .172, lean: [0, .37, -.93], dial: [-.006, .31, .782, 1.269, .708, 1.237] }, hood: [1.17, .9], dz: -.066, arches: [1.36, -1.44] };
// cabin: middle, radius and lean of the steering wheel; dial and map: screens as middle x, width, then height and depth of the upper and of the lower edge; badge: where the wheel's badge is on its picture, middle and reach. All measured from the models
export const CARS = {
  i4: { name: 'BMW i4', about: 'eDrive40, electric, rear-wheel drive, 250 kW', bytes: 3280000, M: 2125, A: 1.584, B: 1.296, rw: .348, track: .801, wide: .93, nose: 2.439, tail: -2.344, hcg: .47, fd: 0, vmax: 190, t100: 5.7, final: 10.2, torque: electric(430, 250), eye: [-.37, 1.13, -.04], cabin: { wheel: [-.398, .911, .443], R: .180, lean: [0, .32, -.95], dial: [-.406, .30, .991, .7006, .854, .6524], map: [-.007, .29, .954, .6418, .865, .6052], badge: [.5, .5, .6] }, hood: [1.2, 1.15], plates: [[.467, 2.435], [.838, -2.225]] },
  eqe: { name: 'Mercedes EQE', about: 'AMG EQE 53, electric, all-wheel drive, 460 kW', bytes: 2620000, M: 2525, A: 1.61, B: 1.486, rw: .379, track: .843, wide: .98, nose: 2.517, tail: -2.447, hcg: .48, fd: .4, vmax: 220, t100: 3.5, final: 10, torque: electric(950, 460), hood: [1.25, 1.3], plates: [[.42], [.6]] },
  q4: { name: 'Audi Q4 e-tron', about: '50 quattro, electric, all-wheel drive, 220 kW', bytes: 3590000, M: 2140, A: 1.414, B: 1.358, rw: .374, track: .8, wide: .93, nose: 2.269, tail: -2.319, hcg: .55, fd: .35, vmax: 180, t100: 6.2, final: 10, torque: electric(460, 220), eye: [-.37, 1.25, -.02], cabin: { wheel: [-.368, .989, .433], R: .221, lean: [0, .32, -.95], dial: [-.3585, .325, 1.129, .7224, 1.019, .7025], map: [-.0275, .24, 1.064, .6502, .988, .6173] }, hood: [1.3, 1.3], plates: [[.6, 2.266], [.941, -2.199]] },
  cooper: { name: 'Mini Cooper S', about: '2.0 turbo petrol, front-wheel drive, 141 kW', bytes: 1420000, M: 1295, A: .964, B: 1.507, rw: .306, track: .734, wide: .86, nose: 1.728, tail: -2.122, hcg: .5, fd: 1, t100: 6.7, gears: [4.46, 2.51, 1.56, 1.14, .85, .67], final: 3.5, idle: 800, red: 6500, torque: (r) => Math.min(280, 141 * 9549 / r) * Math.min(1, .55 + r / 3200) * (r > 6000 ? 1 - (r - 6000) / 1500 : 1), eye: [-.33, 1.13, -.5], cabin: { wheel: [-.331, .872, -.045], R: .191, lean: [0, .36, -.93], dial: [-.3375, .195, .973, .147, .886, .119], map: [-.01, .138, .972, .1628, .838, .1293], round: true, badge: [.538, .7065, .034] }, hood: [1.2, .75], plates: [[.487, 1.72], [.764, -1.99]] },
  concept: CONCEPT,
};
// Cars you meet on Australian roads. The shape of each is measured by tools/drivecars.mjs (js/shapes.js); weight, power, torque and the 0-100 time are the
// makers' or period road-test figures, rounded; gear ratios, the speed first gear reaches (m/s), air drag and the height of the weight are estimates.
// `pull` comes from tools/fitcars.mjs: with it the car needs its real time to 100 km/h.
export const GROUPS = ['Utes and off-roaders', 'SUVs', 'Everyday cars', 'Fast road cars', 'Sports cars and classics', 'Electric'];
const FIVE = [3.5, 2.05, 1.38, 1.03, .82], SIX = [3.7, 2.15, 1.5, 1.14, .9, .74], AUTO = [4.7, 3, 2.05, 1.6, 1.28, 1, .84, .67], ute = { hcg: .68, drag: .7 }, suv = { hcg: .62, drag: .55 }, low = { hcg: .45, drag: .42 }, usual = { hcg: .53, drag: .42 };
const AT = { i4: 5, eqe: 5, q4: 5, cooper: 3, concept: 3 }; for (const [id, i] of Object.entries(AT)) CARS[id].group = GROUPS[i];
const engine = (kw, nm, red, pull) => (r) => pull * Math.min(nm * Math.min(1, .62 + r / red * .95), kw * 9549 / r) * (r > red * .94 ? 1 - (r - red * .94) / red * 3 : 1);
const add = (id, group, name, about, M, kw, nm, red, fd, t100, gears, first, pull, rest) => { const s = SHAPES[id]; CARS[id] = { name, group: GROUPS[group], about: `${about}, ${kw} kW`, ...s, lined: !!s.cabin, M, fd, t100, gears, final: +(red / 9.549 * s.rw / first / gears[0]).toFixed(2), idle: red < 5500 ? 700 : 850, red, torque: engine(kw, nm, red, pull), ...rest }; };
add('ranger', 0, 'Ford Ranger Raptor', '2.0 twin-turbo diesel, four-wheel drive', 2332, 157, 500, 4500, .35, 10.5, AUTO, 12, .781, ute);
add('hilux', 0, 'Toyota HiLux', '3.0 turbo diesel, four-wheel drive', 1815, 126, 343, 4400, .35, 12.2, FIVE, 11, .732, ute);
add('bt50', 0, 'Mazda BT-50', '3.0 turbo diesel, four-wheel drive', 2030, 140, 450, 4400, .35, 10.6, SIX, 12, .775, ute);
add('amarok', 0, 'Volkswagen Amarok', '2.0 twin-turbo diesel, four-wheel drive', 2010, 132, 420, 4500, .4, 10.9, AUTO, 11, .775, ute);
add('landrover', 0, 'Land Rover Series III', '2.25 petrol, 1970s, four-wheel drive', 1720, 52, 163, 4400, .3, 29, [3.6, 2.2, 1.5, 1], 9, .844, { hcg: .75, drag: .95 });
add('cx5', 1, 'Mazda CX-5', '2.5 petrol, all-wheel drive', 1590, 138, 250, 6300, .6, 8.9, SIX, 15, .853, suv);
add('tucson', 1, 'Hyundai Tucson', '1.6 turbo petrol, all-wheel drive', 1690, 130, 265, 6300, .6, 9.1, SIX, 14, .837, suv);
add('tiguan', 1, 'Volkswagen Tiguan R', '2.0 turbo petrol, all-wheel drive', 1746, 235, 400, 6600, .5, 4.9, SIX, 14, .978, suv);
add('q7', 1, 'Audi Q7', '3.0 V6 turbo diesel, all-wheel drive', 2060, 200, 600, 4800, .4, 6.3, AUTO, 13, .898, suv);
add('commodore', 2, 'Holden Commodore VE SS', '6.0 V8, rear-wheel drive', 1790, 270, 530, 6300, 0, 5.4, SIX, 19, .776, usual);
add('mazda3', 2, 'Mazda3 sedan', '2.0 petrol, front-wheel drive', 1340, 114, 200, 6500, 1, 8.9, SIX, 15, .872, usual);
add('mazda3h', 2, 'Mazda3 hatch', '2.5 petrol, front-wheel drive', 1310, 138, 250, 6300, 1, 7.9, SIX, 16, .802, usual);
add('corolla', 2, 'Toyota Corolla', '1.6 petrol, 1980s, front-wheel drive', 960, 58, 130, 6200, 1, 12.4, FIVE, 13, .813, usual);
add('micra', 2, 'Nissan Micra', '1.3 petrol, 1990s, front-wheel drive', 835, 55, 103, 6800, 1, 12, FIVE, 13, .817, usual);
add('volvo240', 2, 'Volvo 240', '2.3 petrol, 1980s, rear-wheel drive', 1310, 85, 185, 6000, 0, 11.6, FIVE, 14, .802, usual);
add('eclass', 2, 'Mercedes E-Class', '2.0 turbo petrol, rear-wheel drive', 1680, 155, 350, 6300, 0, 7.4, AUTO, 14, .797, usual);
add('a7', 2, 'Audi A7 Sportback', '3.0 V6 turbo petrol, all-wheel drive', 1815, 250, 500, 6700, .4, 5.3, SIX, 15, .779, usual);
add('golf', 3, 'Volkswagen Golf R32', '3.2 V6, all-wheel drive', 1477, 177, 320, 6600, .55, 6.6, SIX, 15, .787, usual);
add('a45', 3, 'Mercedes-AMG A 45', '2.0 turbo petrol, all-wheel drive', 1480, 280, 475, 6700, .5, 4.2, SIX, 14, .82, usual);
add('ek9', 3, 'Honda Civic Type R', '1.6 VTEC petrol, 1990s, front-wheel drive', 1060, 136, 160, 8400, 1, 6.7, FIVE, 16, .948, usual);
add('wrx', 3, 'Subaru WRX STI', '2.5 turbo flat four, all-wheel drive', 1495, 206, 392, 7000, .45, 5.4, SIX, 16, .789, usual);
add('evo', 3, 'Mitsubishi Lancer Evolution IX', '2.0 turbo petrol, all-wheel drive', 1410, 206, 355, 7000, .5, 5.7, SIX, 16, .755, usual);
add('e46', 3, 'BMW M3 (E46)', '3.2 straight six, rear-wheel drive', 1570, 252, 365, 8000, 0, 5.2, SIX, 18, .775, usual);
add('r32', 4, 'Nissan Skyline GT-R (R32)', '2.6 twin-turbo straight six, all-wheel drive', 1430, 206, 353, 7500, .3, 5.6, FIVE, 17, .755, low);
add('r34', 4, 'Nissan Skyline GT-R (R34)', '2.6 twin-turbo straight six, all-wheel drive', 1560, 206, 392, 7800, .3, 5.2, SIX, 17, .798, low);
add('rx7', 4, 'Mazda RX-7', 'Twin-turbo rotary, rear-wheel drive', 1280, 176, 294, 8000, 0, 5.4, FIVE, 17, .795, low);
add('mx5', 4, 'Mazda MX-5', '1.6 petrol, 1990, rear-wheel drive', 955, 85, 136, 7200, 0, 8.8, FIVE, 14, .854, low);
add('z32', 4, 'Nissan 300ZX', '3.0 V6, 1990, rear-wheel drive', 1500, 166, 268, 7000, 0, 7.2, FIVE, 17, .837, low);
add('z240', 4, 'Datsun 240Z', '2.4 straight six, 1970s, rear-wheel drive', 1045, 113, 198, 7000, 0, 8.1, FIVE, 16, .74, low);
add('e30', 4, 'BMW M3 (E30)', '2.3 petrol, 1980s, rear-wheel drive', 1200, 143, 230, 7200, 0, 6.9, FIVE, 16, .803, low);
CARS.model3 = { name: 'Tesla Model 3', group: GROUPS[5], about: 'Rear-Wheel Drive, electric, 208 kW', ...SHAPES.model3, lined: true, M: 1765, hcg: .46, fd: 0, vmax: 201, t100: 6.1, final: 10, torque: electric(380, 188) };      // the motor's 208 kW, less what it loses on the way to the road
for (const [id, k] of Object.entries(CARS)) {
  k.id = id; k.file ??= `assets/cars/${id}.glb`; k.IZ = k.M * k.A * k.B * .805; k.arches ??= [k.A, -k.B]; k.dz ??= 0;
  if (k.vmax) Object.assign(k, { ev: true, gears: [1], idle: 0, red: k.vmax / 3.6 / k.rw * k.final * 9.549 });
}
