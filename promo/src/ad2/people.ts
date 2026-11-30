// The four friends in advert 2: their colours (the app's), what they shout, and where they stand in the
// world (world px: the phone at rest, its screen from (160, 137.5), 1.949 world px to an app px).
import { onScreen, PEOPLE } from '../theme';
import { CITY, type Who } from './city';

export type { Who };
export const WHO: Who[] = ['jake', 'ryan', 'emily', 'you'];
export const FRIEND: Record<Who, { name: string; initial: string; color: string; shout: string }> = {
  jake: { ...PEOPLE.sam, shout: CITY.shout.jake },
  ryan: { ...PEOPLE.leo, shout: CITY.shout.ryan },
  emily: { ...PEOPLE.priya, shout: CITY.shout.emily },
  you: { ...PEOPLE.you, color: '#0a84ff', shout: CITY.shout.you },
};

type Pt = { x: number; y: number };
/** A pin's head sits 27 app px above its point (measured on the race footage), 19 app px across its radius. */
const HEAD_UP = 27;
export const PIN_R = 19 * (760 / 390);
/** Each friend's pin head on the map (world px). */
export const REAL: Record<Who, Pt> = Object.fromEntries(WHO.map((w) => [w, onScreen(CITY.meta.pins[w].x, CITY.meta.pins[w].y - HEAD_UP)])) as Record<Who, Pt>;
/** Where the tug of war stands them (world px): spread out round the knot, each on their side of town. */
export const TUG: Record<Who, Pt> = CITY.tug;
/** The knot's rest, in the middle of them. */
export const KNOT0: Pt = CITY.knot;
/** Where each one's shout goes (world px from their dot), clear of their name and of the others. */
export const SHOUT_AT: Record<Who, Pt> = CITY.shoutAt;
/** The meeting point on the race's map, world px: the race's blue dot, measured on its footage. */
export const SPOT: Pt = onScreen(CITY.spot.x, CITY.spot.y);
