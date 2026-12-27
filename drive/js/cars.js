// The cars you can drive. A and B are the distances from the balance point to the front and rear axle, measured from each model by
// tools/realcars.mjs, like the wheel radius rw, half track, half width and the two ends. Power, torque, weight, top speed and the
// 0-100 time are the makers' figures; `final` is set so the car matches that time, and weight split and the Mini's ratios are estimates.
const electric = (nm, kw) => (r) => Math.min(nm, kw * 9549 / Math.max(r, 1));
const CONCEPT = { name: 'Concept', about: 'A design study, not a car on sale', file: 'assets/car.glb', bytes: 3301672, M: 1680, A: 1.42, B: 1.38, rw: .384, track: .82, wide: .95, nose: 2.39, tail: -2.39, hcg: .5, fd: .42, gears: [3.55, 2.2, 1.56, 1.19, .95, .77, .63], final: 3.75, idle: 900, red: 7100, torque: (r) => 455 * Math.max(.25, 1 - ((r - 4100) / 5600) ** 2), eye: [0, .985, .36], hood: [1.17, .9], dz: -.066, arches: [1.36, -1.44] };
export const CARS = {
  i4: { name: 'BMW i4', about: 'eDrive40, electric, rear-wheel drive, 250 kW', bytes: 3280000, M: 2125, A: 1.584, B: 1.296, rw: .348, track: .801, wide: .93, nose: 2.439, tail: -2.344, hcg: .47, fd: 0, vmax: 190, t100: 5.7, final: 10.2, torque: electric(430, 250), eye: [-.37, 1.13, -.04], hood: [1.2, 1.15], plates: [[.467, 2.435], [.838, -2.225]] },
  eqe: { name: 'Mercedes EQE', about: 'AMG EQE 53, electric, all-wheel drive, 460 kW', bytes: 2620000, M: 2525, A: 1.61, B: 1.486, rw: .379, track: .843, wide: .98, nose: 2.517, tail: -2.447, hcg: .48, fd: .4, vmax: 220, t100: 3.5, final: 10, torque: electric(950, 460), hood: [1.25, 1.3], plates: [[.42], [.6]] },
  q4: { name: 'Audi Q4 e-tron', about: '50 quattro, electric, all-wheel drive, 220 kW', bytes: 3590000, M: 2140, A: 1.414, B: 1.358, rw: .374, track: .8, wide: .93, nose: 2.269, tail: -2.319, hcg: .55, fd: .35, vmax: 180, t100: 6.2, final: 10, torque: electric(460, 220), eye: [-.37, 1.25, -.02], hood: [1.3, 1.3], plates: [[.6, 2.266], [.941, -2.199]] },
  cooper: { name: 'Mini Cooper S', about: '2.0 turbo petrol, front-wheel drive, 141 kW', bytes: 1420000, M: 1295, A: .964, B: 1.507, rw: .306, track: .734, wide: .86, nose: 1.728, tail: -2.122, hcg: .5, fd: 1, t100: 6.7, gears: [4.46, 2.51, 1.56, 1.14, .85, .67], final: 3.5, idle: 800, red: 6500, torque: (r) => Math.min(280, 141 * 9549 / r) * Math.min(1, .55 + r / 3200) * (r > 6000 ? 1 - (r - 6000) / 1500 : 1), eye: [-.33, 1.13, -.5], hood: [1.2, .75], plates: [[.487, 1.72], [.764, -1.99]] },
  concept: CONCEPT,
};
for (const [id, k] of Object.entries(CARS)) {
  k.id = id; k.file ??= `assets/cars/${id}.glb`; k.IZ = k.M * k.A * k.B * .805; k.arches ??= [k.A, -k.B]; k.dz ??= 0;
  if (k.vmax) Object.assign(k, { ev: true, gears: [1], idle: 0, red: k.vmax / 3.6 / k.rw * k.final * 9.549 });
}
