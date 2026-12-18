// Shot 1, the hook (card pill-chip-slot-cycle-handled, demo PillChipSlotCycleHandled.tsx): on the light
// stage, "Getting there [chip]" where the dark chip rolls through the four friends and their ways
// (O by bike → B by subway → C by car → Y on foot). The chip's width follows its word, measured once the
// font is in (the card's pitfall: never measure with the fallback font), interpolated within each roll
// so the sentence is pushed and drawn back; grey ghost words above and below at 13 % (half-speed
// parallax). Each roll is an 18-frame inOutCubic window landing on a beat (k4, k6, k8).
import React, { useEffect, useState } from 'react';
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame } from 'remotion';
import { LightStage } from '../kit2';
import { CAST, E2, FONT, L, beat, lerp, seg } from '../theme2';

export const HOOK_DUR = beat(10);
/** The frames each roll lands on (the switch sounds sit there). */
export const HOOK_LANDS = [beat(4), beat(6), beat(8)];
const ROLL = 18;

const WORDS = [CAST[1], CAST[2], CAST[3], CAST[0]];
// (sized so the widest line, with "by subway", keeps ≥ 64 px each side, and set high enough to clear a
// feed's right-hand buttons, which start lower down)
const SENT = 84; // the sentence's size (the headline minimum)
const CHIP_H = 120; // the card's 48 at this scale (×2.5)
const KS = CHIP_H / 48;
const WORD_FONT = `700 50px Inter`;
const AV = 66; // the avatar in the chip (the card's emoji, as the app's own mark for a person)
const PAD_L = 22, GAP = 14, PAD_R = 34;
/** The sentence's line (its middle), and the eyebrow above it. */
const ROW_Y = 830, EYEBROW_Y = ROW_Y - 290;

/** Each word's width, measured in Inter once it has loaded. */
const useWidths = () => {
  const [handle] = useState(() => delayRender('hook: measure the words'));
  const [w, setW] = useState<number[] | null>(null);
  useEffect(() => {
    const done = () => {
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.font = WORD_FONT;
      setW(WORDS.map((o) => ctx.measureText(o.way).width));
      continueRender(handle);
    };
    document.fonts.load(WORD_FONT).then(done, done);
  }, [handle]);
  return w ?? WORDS.map((o) => o.way.length * 33);
};

export const Hook: React.FC = () => {
  const f = useCurrentFrame();
  const widths = useWidths().map((w) => PAD_L + AV + GAP + w + PAD_R);
  let pos = 0;
  for (const land of HOOK_LANDS) pos += seg(f, land - ROLL, land, E2.inOutCubic);
  const ci = Math.min(WORDS.length - 1, Math.floor(pos));
  const frac = pos - ci;
  const chipW = lerp(frac, widths[ci], widths[Math.min(ci + 1, WORDS.length - 1)]);
  // the ghosts: the neighbours of the nearest word, moving at half the chip's speed
  const near = Math.round(pos);
  const roll = (pos - near) * CHIP_H * 0.5;
  const settle = 1 - Math.min(1, Math.abs(pos - near) * 3);
  const ghost = (top: number): React.CSSProperties => ({
    position: 'absolute', left: '50%', top, font: WORD_FONT, color: L.ink, whiteSpace: 'nowrap', letterSpacing: '-0.02em',
    transform: `translateX(-50%) translateY(${-roll}px)`, opacity: 0.13 * (0.4 + settle * 0.6),
  });
  // in: the eyebrow and the sentence rise and sharpen (blur-slide), the sentence a few frames later; both
  // already most of the way in on frame 0 (the feed's first picture must read: no blank opening)
  const rise = (d: number) => seg(f, d, d + 14, E2.outCubic);
  const inStyle = (d: number): React.CSSProperties => {
    const t = rise(d);
    return { opacity: t, transform: `translateY(${(1 - t) * 36}px)`, filter: t < 1 ? `blur(${(1 - t) * 10}px)` : undefined };
  };
  // the whole frame drifts a little closer throughout (the studio camera breathing)
  const drift = 1 + 0.035 * E2.inOutSin(Math.min(1, f / HOOK_DUR));
  return (
    <LightStage>
      <AbsoluteFill style={{ transform: `scale(${drift})`, transformOrigin: '50% 52%', fontFamily: FONT }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: EYEBROW_Y, textAlign: 'center', fontWeight: 600, fontSize: 54, letterSpacing: '-0.02em', color: L.inkSoft, ...inStyle(-10) }}>
          Saturday brunch, 10:30.
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: ROW_Y - CHIP_H / 2, height: CHIP_H, display: 'flex', alignItems: 'center', justifyContent: 'center', ...inStyle(-6) }}>
          <div style={{ flex: 'none', fontWeight: 800, fontSize: SENT, letterSpacing: '-0.035em', color: L.ink, lineHeight: 1 }}>Getting there</div>
          <div style={{ position: 'relative', flex: 'none' }}>
            <div style={{
              position: 'relative', height: CHIP_H, width: chipW, margin: `0 0 0 ${14 * KS * 0.9}px`, flex: 'none', borderRadius: 999,
              background: L.chip, boxShadow: `0 ${8 * KS}px ${24 * KS}px rgba(20,22,40,.22)`, overflow: 'hidden',
            }}>
              <div style={{ position: 'absolute', left: 0, right: 0, top: 0, transform: `translateY(${-pos * CHIP_H}px)` }}>
                {WORDS.map((o) => (
                  <div key={o.way} style={{ height: CHIP_H, display: 'flex', alignItems: 'center', gap: GAP, paddingLeft: PAD_L, whiteSpace: 'nowrap' }}>
                    <span style={{
                      width: AV, height: AV, borderRadius: '50%', flex: 'none', display: 'grid', placeItems: 'center',
                      background: `linear-gradient(180deg, rgba(255,255,255,.22), rgba(255,255,255,0) 60%), ${o.color}`,
                      color: '#fff', fontWeight: 700, fontSize: AV * 0.46,
                    }}>{o.initial}</span>
                    <span style={{ font: WORD_FONT, color: '#fff', letterSpacing: '-0.02em' }}>{o.way}</span>
                  </div>
                ))}
              </div>
            </div>
            <div style={ghost(-38 * KS)}>{near > 0 ? WORDS[near - 1].way : ''}</div>
            <div style={ghost(58 * KS)}>{near < WORDS.length - 1 ? WORDS[near + 1].way : ''}</div>
          </div>
        </div>
      </AbsoluteFill>
    </LightStage>
  );
};
