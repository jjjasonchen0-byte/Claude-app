// Advert 2's timeline (SPEC-2.md §3): every cut on a beat of the music (film beat k = frame 14.754·k).
import type React from 'react';
import { Hook, HOOK_DUR } from './shots/Hook';
import { Plan, PLAN_DUR, PLAN_FROM } from './shots/Plan';
import { Go, GO_DUR, GO_FROM } from './shots/Go';
import { Cafe, CAFE_DUR, CAFE_FROM } from './shots/Cafe';
import { Place, PLACE_DUR, PLACE_FROM } from './shots/Place';
import { Routes, ROUTES_DUR, ROUTES_FROM } from './shots/Routes';
import { Ben, BEN_DUR, BEN_FROM } from './shots/Ben';
import { End, END_DUR, END_FROM } from './shots/End';

export type Shot2 = { id: string; from: number; dur: number; component: React.FC; blur?: [number, number][] };

export const SHOTS2: Shot2[] = [
  { id: 'hook', from: 0, dur: HOOK_DUR, component: Hook },
  { id: 'plan', from: PLAN_FROM, dur: PLAN_DUR, component: Plan },
  { id: 'go', from: GO_FROM, dur: GO_DUR, component: Go },
  { id: 'cafe', from: CAFE_FROM, dur: CAFE_DUR, component: Cafe },
  { id: 'place', from: PLACE_FROM, dur: PLACE_DUR, component: Place },
  { id: 'routes', from: ROUTES_FROM, dur: ROUTES_DUR, component: Routes },
  { id: 'ben', from: BEN_FROM, dur: BEN_DUR, component: Ben },
  { id: 'end', from: END_FROM, dur: END_DUR, component: End },
];
// (each shot starts where the one before ends)
SHOTS2.forEach((s, i) => {
  const next = SHOTS2[i + 1];
  if (next && s.from + s.dur !== next.from) throw new Error(`advert 2: ${s.id} ends at ${s.from + s.dur}, ${next.id} starts at ${next.from}`);
});
export const TOTAL2 = SHOTS2[SHOTS2.length - 1].from + SHOTS2[SHOTS2.length - 1].dur;
export const shot2 = (id: string) => SHOTS2.find((s) => s.id === id)!;
