// Does the camera follow like one on springs?  cd drive && node tests/chase.test.mjs
import assert from 'node:assert/strict'; import { Chase, Head } from '../js/chase.js'; import { elbow, hold } from '../js/cabin.js'; import * as THREE from 'three';
// a car driven by rule: go(t) gives its acceleration ahead, its turning and, if it hits something, its new speed. Returns what the camera did
export function ride(go, secs, fps = 60, v = 15, old = false) {
  const me = { x: 0, y: 0, z: 0, yaw: 0, py: 0, ry: 0, roll: 0, lat: 0, fwd: v, speed: v, vx: 0, vz: v }, C = new Chase(), dt = 1 / fps, out = { late: 0, jerk: 0, rate: 0, near: 9e9, far: 0, side: 0, track: [] }; C.cut(me); let yo = 0, was = null, vel = null, yr = 0;
  for (let i = 0; i < secs * fps; i++) {
    const [a, w, hit] = go(i / fps); if (hit !== undefined && !me.hit) { me.fwd = hit; me.hit = 1; } me.fwd += a * dt; me.yaw += w * dt; me.speed = Math.abs(me.fwd); const s = Math.sin(me.yaw), c = Math.cos(me.yaw); me.vx = s * me.fwd; me.vz = c * me.fwd; me.x += me.vx * dt; me.z += me.vz * dt;
    let yaw, ox = 0, oz = 0, d = 5.9 + me.speed * .028; if (old) { let q = (me.fwd < -2 ? me.yaw + Math.PI : me.yaw) - yo; q -= Math.round(q / 6.28319) * 6.28319; yaw = yo + q * (1 - Math.exp(-dt * 4.2)); } else { C.step(dt, me); yaw = C.yaw.x; [ox, , oz] = C.off; d = 5.9 + C.speed.x * .028; }
    const e = [me.x + ox - Math.sin(yaw) * d, me.z + oz - Math.cos(yaw) * d], r = (yaw - yo) / dt, u = was && [(e[0] - was[0]) / dt, (e[1] - was[1]) / dt], gap = Math.hypot(e[0] - me.x, e[1] - me.z); if (i > 2) { out.jerk = Math.max(out.jerk, Math.hypot(u[0] - vel[0], u[1] - vel[1]) / dt); out.rate = Math.max(out.rate, Math.abs(r)); out.turn = Math.max(out.turn || 0, Math.abs(r - yr) / dt); }
    out.late = Math.max(out.late, Math.abs(me.yaw - yaw)); out.near = Math.min(out.near, gap); out.far = Math.max(out.far, gap); out.track.push(yaw); vel = u; was = e; yo = yaw; yr = r;
  } out.end = me.yaw - yo; return out;
}
const show = (n, go, s, v) => { const a = ride(go, s, 60, v, true), b = ride(go, s, 60, v), f = (o) => `turns at ${o.rate.toFixed(1)} rad/s, starts turning at ${o.turn.toFixed(0)} rad/s², pushed ${o.jerk.toFixed(0)} m/s², ${o.near.toFixed(1)} to ${o.far.toFixed(1)} m away`; console.log(`${n}\n  before: ${f(a)}\n  now:    ${f(b)}`); return [a, b]; };
const bend = (t) => [0, t > 1 && t < 2.57 ? 1 : 0];
let [a, b] = show('a street corner', bend, 6, 9); assert(b.turn < a.turn / 2, 'starts to turn gently'); assert(b.late > .2 && b.late < .5, 'the car turns first, the camera follows'); assert(Math.abs(b.end) < .005 && Math.max(...b.track) < 1.571, 'settles without swinging past');
[a, b] = show('pulling away and braking hard', (t) => [t < 3 ? 7 : t < 5 ? -9 : 0, 0], 7, 1); assert(b.far > 6.6 && b.near < 5.6 && b.near > 4, 'falls back, then closes in');
[a, b] = show('head on into a wall', (t) => [0, 0, t > 1 ? -4 : undefined], 1.9, 20); assert(b.jerk < a.jerk / 8, 'the crash does not throw the camera'); assert(b.near > 4 && Math.abs(b.track.at(-1)) < .01, 'and it does not turn round when the car is thrown back'); assert(Math.abs(a.track.at(-1)) > 2);
[a, b] = show('spinning', (t) => [0, t > 1 && t < 3 ? 7 : 0], 4, 12); assert(b.rate < 2.3 && b.turn < 45, 'a spin does not whirl the camera'); [, b] = show('reversing for a while', () => [0, 0], 5, -5); assert(Math.abs(Math.abs(b.track.at(-1)) - Math.PI) < .01 && Math.abs(b.track[60]) < .01, 'behind you after a second');
for (const fps of [30, 144]) { const c = ride(bend, 6, fps, 9), d = ride(bend, 6, 60, 9); assert(Math.abs(c.late - d.late) < .03, 'the same at any frame rate'); } 
// the driver's head: brakes throw it forward, a bend throws it out and turns the eyes in, and it never leaves the seat, however hard the crash
const head = (me, shake = 0, secs = 1.5) => { const h = new Head(); let far = 0; for (let i = 0; i < secs * 60; i++) { h.step(1 / 60, { speed: 15, fwd: 15, ax: 0, ay: 0, r: 0, hv: 0, ...me }, shake); far = Math.max(far, Math.hypot(...h.off)); } return Object.assign(h, { far }); };
let h = head({ ax: -9 }); assert(h.off[2] > .02 && h.nod.x > .01, 'forward and down when braking'); h = head({ ay: 7, r: .5 }); assert(h.off[0] < -.015 && h.look.x > .1, 'out of a left-hand bend, looking into it'); assert(head({}).far < .003, 'no more than a tremble on a straight road'); h = head({ ax: -900, ay: 900, hv: 40, r: 9 }, 1); assert(h.far < .13 && Math.abs(h.look.x) < .33, `stays in the seat (${h.far.toFixed(3)} m)`);
// the arms: upper arm and forearm keep their length, the elbow hangs down, and the hands never cross
const at = new THREE.Vector3(-.19, .88, 0), wr = new THREE.Vector3(-.25, .92, .42), e = elbow(at, wr, .30, .255, new THREE.Vector3(-.55, -1, -.1)); assert(Math.abs(e.distanceTo(at) - .30) < 1e-6 && Math.abs(e.distanceTo(wr) - .255) < 1e-6 && e.y < .8, 'arms bend at the elbow'); assert(Math.abs(hold(.1) - .1) < .001 && hold(9) < 1.2 && hold(-9) > -1.2);
console.log('ok');
