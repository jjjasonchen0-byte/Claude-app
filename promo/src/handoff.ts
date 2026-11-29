// Where each app shot opens (its camera, its first frame of footage, a finger already on its way in),
// so the shot before it can end exactly there: the camera carries on from one shot into the next and
// the screen dissolves into the next piece of footage while it moves, with no cut between them.
import type { Cam } from './kit';
import { onScreen } from './theme';
import { CAP } from './captures';

// ---- modes: a macro on the rows, framed so each row reads whole (name · mode)
const rows = onScreen(186, CAP.modes.tapPill.y + 70);
export const MODES_CAM0: Cam = { x: rows.x, y: rows.y, zoom: 2.0, rx: 0, ry: 0, rz: -1.5 };

// ---- race: the whole sheet, a hand reaching in to drag it down
const G = CAP.go;
export const RACE_DRAG = G.drag.frame ?? 10;
/** The race's first frame of footage (just before the drag). */
export const RACE_A0 = RACE_DRAG - 4;
export const RACE_CAM0: Cam = { x: 545, y: 1080, zoom: 0.9, rx: 0, ry: -9, rz: 0 };
/** The drag's hand, in the race's own frames (it starts reaching in before the race begins). */
export const RACE_HAND = { x: G.drag.x, y: G.drag.y, at: RACE_DRAG - RACE_A0 - 10, down: RACE_DRAG - RACE_A0, up: RACE_DRAG - RACE_A0 + 14, leave: RACE_DRAG - RACE_A0 + 26 };

// ---- tabs: the result's sheet, a hand reaching in to pull it up
const P = CAP.places as typeof CAP.places & { pull?: { x: number; y: number; frame: number; to: number } };
export const TABS_PULL = P.pull?.frame ?? 16;
/** The tabs' first frame of footage (just before the pull). */
export const TABS_C0 = TABS_PULL - 4;
const pull = onScreen(P.pull?.x ?? 195, P.pull?.y ?? 700);
export const TABS_CAM0: Cam = { x: 540, y: pull.y - 260, zoom: 1.0, rx: 0, ry: 6, rz: -2 };
/** The pull's hand, in the tabs' own frames (its output frame of the pull is 4: the clip starts 4 before it). */
export const TABS_HAND = { x: P.pull?.x ?? 195, y: P.pull?.y ?? 700, at: 4 - 10, down: 4, up: 4 + 18, leave: 4 + 30 };
