// Keeping the frame on the screen: while the camera flies over the map (the phone's screen seen from
// inside), no corner of the frame may see past the screen's edge. The camera's own maths (kit Camera:
// perspective 2600 about the frame's centre, rotateX·rotateY·rotateZ, then CSS zoom) run backwards from
// each edge of the frame to the map's plane; if any lands off the screen, the zoom goes up until none does.
import type { Cam } from '../kit';

const P = 2600;
/** The screen in world px, less a small margin. */
const SCR = { x0: 160 + 10, y0: 137.5 + 10, x1: 920 - 10, y1: 1782.5 - 10 };
const rad = (d = 0) => (d * Math.PI) / 180;

/** The columns of Rx·Ry·Rz for a point in the plane (z = 0). */
const plane = (c: Cam) => {
  const [a, b, g] = [rad(c.rx), rad(c.ry), rad(c.rz)];
  const [ca, sa, cb, sb, cg, sg] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(g), Math.sin(g)];
  // Rz columns
  const z1 = [cg, sg, 0], z2 = [-sg, cg, 0];
  const ry = (v: number[]) => [cb * v[0] + sb * v[2], v[1], -sb * v[0] + cb * v[2]];
  const rx = (v: number[]) => [v[0], ca * v[1] - sa * v[2], sa * v[1] + ca * v[2]];
  return [rx(ry(z1)), rx(ry(z2))];
};

/** Where on the map's plane (world px) the frame's point (sx, sy) from its centre looks. */
export const unproject = (c: Cam, sx: number, sy: number) => {
  const [u, v] = plane(c);
  // rows: (P·A0 + sx·A2)·q = sx·P, (P·A1 + sy·A2)·q = sy·P, with A = [u v] (3×2)
  const a = P * u[0] + sx * u[2], b = P * v[0] + sx * v[2];
  const c2 = P * u[1] + sy * u[2], d = P * v[1] + sy * v[2];
  const det = a * d - b * c2;
  const qx = (sx * P * d - b * sy * P) / det, qy = (a * sy * P - c2 * sx * P) / det;
  return { x: c.x + qx / c.zoom, y: c.y + qy / c.zoom };
};

const EDGES: [number, number][] = [[-540, -960], [540, -960], [-540, 960], [540, 960], [0, -960], [-540, 0], [540, 0], [0, 960]];
const inside = (c: Cam) => EDGES.every(([sx, sy]) => {
  const p = unproject(c, sx, sy);
  return p.x >= SCR.x0 && p.x <= SCR.x1 && p.y >= SCR.y0 && p.y <= SCR.y1;
});

/** The camera, zoomed in just enough (if at all) that the frame stays on the screen. */
export const onScreenOnly = (c: Cam): Cam => {
  if (inside(c)) return c;
  let lo = c.zoom, hi = c.zoom * 4;
  for (let i = 0; i < 40; i++) {
    const z = (lo + hi) / 2;
    if (inside({ ...c, zoom: z })) hi = z; else lo = z;
  }
  return { ...c, zoom: hi };
};
