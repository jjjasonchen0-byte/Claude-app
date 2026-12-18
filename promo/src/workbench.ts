// The motion workbench's manifest (video-shotcraft workbench §2): advert 2 taken apart into its shots,
// its effects and its music, all read from the same tables the film renders from.
import type React from 'react';
import { MeetAd2 } from './ad2/Ad2';
import { SHOTS2, TOTAL2 } from './ad2/timeline2';
import { BGM2, BGM2_LEVEL, SFX2, sfxFrom, soften } from './ad2/sound2';

const LABELS: Record<string, string> = {
  hook: 'S1 Hook · getting there [chip]', plan: 'S2 Plan · ripples + chips', go: 'S3 Go · jump cuts', cafe: 'S4 A café',
  place: 'S5 Outro · photos lift', routes: 'S6 Routes · 2×2', ben: "S7 Ben's train", end: 'S8 meet• · lockup',
};

export const WORKBENCH = {
  name: 'Meet · advert 2 · Everyone’s way there',
  fps: 30, width: 1080, height: 1920,
  total: TOTAL2,
  background: '#f5f5f7',
  shots: SHOTS2.map((s) => ({ id: s.id, label: LABELS[s.id] ?? s.id, from: s.from, duration: s.dur, component: s.component as React.ComponentType<Record<string, unknown>> })),
  sfx: SFX2.map((s) => ({ from: sfxFrom(s.at, s.src), duration: s.dur ?? 90, src: `audio/${s.src}.mp3`, volume: s.volume * soften(s.src), label: s.src })),
  bgm: [{ from: 0, duration: TOTAL2, src: BGM2, volume: BGM2_LEVEL, label: 'House Vibez (Lily J, Mixkit)' }],
  original: MeetAd2 as React.ComponentType<Record<string, unknown>>,
};
