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
