// The four friends in advert 2: their colours (the app's), and where they stand in the world (world px:
// the phone at rest, its screen from (160, 137.5), 1.949 world px to an app px).
import { onScreen, PEOPLE } from '../theme';
import meta from '../../public/captures-hd-dark/meta.json';

export type Who = 'jake' | 'ryan' | 'emily' | 'you';
export const WHO: Who[] = ['jake', 'ryan', 'emily', 'you'];
export const FRIEND: Record<Who, { name: string; initial: string; color: string; shout: string }> = {
  jake: { ...PEOPLE.sam, shout: 'Uptown!' },
  ryan: { ...PEOPLE.leo, shout: 'Hoboken!' },
  emily: { ...PEOPLE.priya, shout: 'Greenpoint!' },
  you: { ...PEOPLE.you, color: '#0a84ff', shout: 'Williamsburg!' },
};

type Pt = { x: number; y: number };
const M = meta as unknown as { pins: Record<Who, Pt> };
/** A pin's head sits 27 app px above its point (measured on the race footage), 19 app px across its radius. */
const HEAD_UP = 27;
export const PIN_R = 19 * (760 / 390);
/** Each friend's pin head on the map (world px). */
export const REAL: Record<Who, Pt> = Object.fromEntries(WHO.map((w) => [w, onScreen(M.pins[w].x, M.pins[w].y - HEAD_UP)])) as Record<Who, Pt>;
/** Where the tug of war stands them (world px): spread out round the knot, each on their side of town. */
export const TUG: Record<Who, Pt> = {
  jake: { x: 600, y: 790 },
  ryan: { x: 250, y: 1080 },
  emily: { x: 880, y: 1000 },
  you: { x: 780, y: 1390 },
};
/** The knot's rest, in the middle of them. */
export const KNOT0: Pt = { x: 620, y: 1060 };
/** Where each one's shout goes (world px from their dot), clear of their name and of the others. */
export const SHOUT_AT: Record<Who, Pt> = { jake: { x: 175, y: -6 }, ryan: { x: 30, y: 92 }, emily: { x: -10, y: 96 }, you: { x: -190, y: 44 } };
/** The meeting point (Handcraft) on the race's map, world px: the race's blue dot, measured on its footage
 * at app (219.8, 444.7) (the centre of its blue, frames 300–450). */
export const SPOT: Pt = onScreen(219.8, 444.7);
