// The camera hangs on the car by springs: it falls back a little when you pull away, drifts out in a bend, closes in under braking and settles without swinging. Pure logic, tested in tests/chase.test.mjs.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), soft = (v, m) => m * Math.tanh(v / m);
// s = { x, v } goes to `to`, slow at both ends and never past it, the same at any frame rate; w: how stiff
export function settle(s, to, w, dt) { const e = Math.exp(-w * dt), d = s.x - to, t = (s.v + w * d) * dt; s.x = to + (d + t) * e; s.v = (s.v - w * t) * e; return s.x; }
const S = () => ({ x: 0, v: 0 });

export class Chase {
  constructor() { Object.assign(this, { yaw: S(), room: S(), speed: S(), fov: S(), pitch: S(), roll: S(), lag: [S(), S(), S()], at: null, back: 0 }); }
  // after a jump to another place or another camera there is nothing to follow from
  cut(me) { for (const s of [this.pitch, this.roll, ...this.lag]) s.x = s.v = 0; Object.assign(this.yaw, { x: me.yaw, v: 0 }); Object.assign(this.speed, { x: me.speed, v: 0 }); Object.assign(this.room, { x: 1, v: 0 }); this.at = [me.x, me.y, me.z]; this.vel = [me.vx || 0, 0, me.vz || 0]; this.back = 0; }
  step(dt, me) {
    if (dt <= 0) return; if (!this.at) this.cut(me);
    // it looks behind only when you really reverse, not when a crash throws the car back
    this.back = me.fwd > .5 ? 0 : me.fwd < -2 ? this.back + dt : this.back; const slide = me.speed > 3 ? clamp(Math.atan2(me.lat, Math.abs(me.fwd)), -.5, .5) * .55 : 0; let d = (this.back > 1.2 ? me.yaw + Math.PI : me.yaw + slide) - this.yaw.x; d -= Math.round(d / 6.28319) * 6.28319; settle(this.yaw, this.yaw.x + soft(d, .9), 4.8, dt);      // however far it has to turn, it never whirls
    // the camera has its own speed, which follows the car's: at a steady speed it is in its place, any change of speed reaches it late
    const p = [me.x, me.y, me.z]; for (let i = 0; i < 3; i++) { const v = (p[i] - this.at[i]) / dt, l = this.lag[i]; l.v -= v - this.vel[i]; this.vel[i] = v; settle(l, 0, i === 1 ? 3.5 : 3, dt); } this.at = p; settle(this.speed, me.speed, 3, dt);
    settle(this.pitch, me.py, 8, dt); settle(this.roll, me.ry + me.roll, 8, dt); const s = Math.sin(this.yaw.x), c = Math.cos(this.yaw.x), [x, y, z] = this.lag, f = soft(x.x * s + z.x * c, 1.5), r = soft(x.x * c - z.x * s, .8);
    this.off = [f * s + r * c, soft(y.x, .7), f * c - r * s];      // where it hangs beside its place, along and across the way it looks
  }
}

// Who turns the camera: the player. From the first touch of the mouse, a finger or the stick it stays where they point it, whatever the car does; only after REST seconds without one does it turn by itself again, gently at first.
// v: { ox, oy }, what the player has added to the camera's own direction
export const REST = 3;
export class Gaze {
  constructor() { this.cut(); }
  cut() { Object.assign(this, { still: 0, hold: 0, sum: 0, at: null }); }
  // n: how far the mouse went; a knocked desk is not a wish to look round
  touch(n = 9) { this.sum += n; if (this.sum > 3) this.still = REST; }
  // own: the camera's own direction, null while it has none; rate: how fast it swings back
  step(dt, v, own, rate) {
    this.sum *= Math.exp(-dt * 3); this.still = Math.max(0, this.still - dt); this.hold = this.still ? 1 : Math.max(0, this.hold - dt);
    if (own !== null && this.at !== null) { const d = own - this.at; v.ox -= (d - Math.round(d / 6.2832) * 6.2832) * this.hold; } this.at = own;
    const k = Math.exp(-dt * rate * (1 - this.hold)); v.ox -= Math.round(v.ox / 6.2832) * 6.2832; v.ox *= k; v.oy *= k;
  }
}

// The driver's head, seen from inside: thrown forward by the brakes and out of a bend, looking a little into it, and trembling with the road. Metres and radians in the car's own space (x left, y up, z ahead)
export class Head {
  constructor() { Object.assign(this, { x: S(), y: S(), z: S(), look: S(), nod: S(), roll: S(), t: 0 }); }
  step(dt, me, shake = 0) {
    if (dt <= 0) return this; const ax = soft(me.ax || 0, 11), ay = soft(me.ay || 0, 11), go = Math.min(1, me.speed / 30); this.t += dt; const t = this.t;
    settle(this.z, -ax * .0050, 7, dt); settle(this.x, -ay * .0045, 6, dt); settle(this.y, -soft(me.hv || 0, 1) * .02 - Math.abs(ay) * .0008, 12, dt); settle(this.nod, -ax * .0024, 6, dt); settle(this.roll, -ay * .0030, 5, dt); settle(this.look, me.speed > 2 && me.fwd > 0 ? soft((me.r || 0) * .38, .32) : 0, 3.2, dt);
    // the road through the seat: fast, uneven and small; a crash makes it large for a moment
    const a = .0003 + .0010 * go * go + shake * .010, n = (p) => (Math.sin(t * 71 + p) + Math.sin(t * 113.7 + p * 2.3) + Math.sin(t * 47.3 + p * 5.1)) / 3; this.off = [this.x.x + n(1) * a, this.y.x + n(4) * a * 1.4, this.z.x + n(7) * a * .6]; this.tremble = n(9) * a * .9; return this;
  }
  cut() { for (const s of [this.x, this.y, this.z, this.look, this.nod, this.roll]) s.x = s.v = 0; }
}
