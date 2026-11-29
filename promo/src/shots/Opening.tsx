// Shots 1–2 (one continuous take on one phone): the group chat → "But where?" (crash zoom) → you type
// and send (the tilted frame rolls level) → swipe up: the chat shrinks into its icon → swipe to page 2
// (on Android: swipe up into the app drawer) → tap Meet → its icon grows into Meet's start screen while
// the camera dives into the wordmark.
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { Camera, Finger, Lens, Phone, SCREEN_RADIUS, Stage, camAt, type Cam } from '../kit';
import { ANDROID, CAPDIR, DARK, EASE, H, K, SCREEN_H, SCREEN_W, W, clamp, onScreen } from '../theme';
import { AppIcon, ChatScreen, FIELD_AT as CHAT_FIELD, HomeScreen, MEET_SLOT, MESSAGES_DOCK, SEND_UP, StatusBar, WHERE, dockBox, iconBox, iconRadius, keyPoint, type Msg } from '../screens/phone';

// ---- the beats (local frames) ----
export const O = {
  sam: 34, priya: 64, leo: 94, where: 124,
  crash: 127, // the crash zoom onto "But where?" (6f push, 5f rebound)
  pullBack: 160,
  fieldTap: 172, typeFrom: 186, sendTap: 280, sent: 282,
  roll: 282, // the frame rolls level as your answer goes
  swipeUp: 306, morphIn: 314, // the chat shrinks into its icon (25f + 10f settle)
  swipeLeft: 360, release: 374,
  tapMeet: 394, launch: 406, // Meet's icon grows into the app (25f + 10f)
  dive: 410, end: 443, // (the headline's "Meet" lands on the music's drop: frame 443)
};
export const OPENING_DUR = O.end;

export const MSGS: Msg[] = [
  { who: 'sam', text: 'Wassup yall', at: O.sam, typing: O.sam - 16 },
  { who: 'priya', text: 'Yoooooo', at: O.priya, typing: O.priya - 14 },
  { who: 'leo', text: "let's catch up!", at: O.leo, typing: O.leo - 14 },
  { who: 'priya', text: 'But where?', at: O.where, typing: O.where - 14 },
  { who: 'you', text: "I've got just the thing", at: O.sent },
];
const DRAFT = "I've got just the thing";
/** What's typed: no apostrophe on the letters, so "Ive", and the space after it autocorrects to "I've". */
export const TYPED = 'Ive got just the thing';
const autocorrect = (t: string) => t.replace(/^Ive(?= )/, "I've");
/** Frames a letter: a quick two-thumb typist (~7.5 keys a second), done just before the send. */
export const TYPE_RATE = 4;

/**
 * The answer, typed with both thumbs (the phone held in both hands): the right thumb taps the field,
 * the keys on each half of the keyboard are that side's thumb's, the space bar goes to whichever
 * thumb didn't type the letter before it, and the right thumb sends (app px, frame).
 */
const LEFT_KEYS = 'qwertasdfgzxcv';
const KEYS = TYPED.split('').map((ch, i) => ({ ...keyPoint(ch)!, t: O.typeFrom + i * TYPE_RATE, ch }));
const SIDE = KEYS.map((k, i, all) => (k.ch === ' ' ? !LEFT_KEYS.includes(all[i - 1].ch.toLowerCase()) : LEFT_KEYS.includes(k.ch.toLowerCase())));
// (a thumb hits the space bar towards its own end of it)
const keyFor = (k: (typeof KEYS)[number], left: boolean) => (k.ch === ' ' ? { ...k, x: left ? 140 : 250 } : k);
const TAPS_L = KEYS.filter((_, i) => SIDE[i]).map((k) => keyFor(k, true));
const TAPS_R = [{ ...CHAT_FIELD, t: O.fieldTap }, ...KEYS.filter((_, i) => !SIDE[i]).map((k) => keyFor(k, false)), { ...SEND_UP, t: O.sendTap }];
/** Where a thumb waits, raised, on its own half while the other one types. */
const REST_L = { x: 60, y: 705 }, REST_R = { x: 330, y: 705 };

/**
 * Both thumbs, worked out together so they never overlap. Each one presses its keys in turn (on a key
 * for 1.5 frames), goes back to its resting place when there's time before its next key, and comes in
 * from there; and their pads are never nearer each other across the keyboard than SEP: whichever is
 * further from its next press gives way, sideways to its own side.
 */
type Pt = { x: number; y: number; lift: number; busy: number };
const HOLD = 1.5, APPROACH = 3, RETURN = 3.5, SEP = 125;
const eio = Easing.inOut(Easing.sin);
const c01 = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: { x: number; y: number }, b: { x: number; y: number }, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const solo = (taps: { x: number; y: number; t: number }[], rest: { x: number; y: number }, g: number): Pt => {
  const i = taps.findIndex((k) => k.t > g);
  const next = i === -1 ? null : taps[i];
  const prev = i === -1 ? taps[taps.length - 1] : i > 0 ? taps[i - 1] : null;
  if (prev && g - prev.t < HOLD) return { x: prev.x, y: prev.y, lift: 0, busy: 0 };
  if (!prev && next) { const e = eio(c01((g - (next.t - APPROACH)) / APPROACH)); return { ...mix(rest, next, e), lift: 0.24 * (1 - e), busy: next.t - g }; }
  if (prev && !next) { const e = eio(c01((g - prev.t - HOLD) / RETURN)); return { ...mix(prev, rest, e), lift: 0.24 * e, busy: 99 }; }
  const a = prev!, b = next!;
  if (b.t - a.t <= HOLD + APPROACH + RETURN) {
    const s = c01((g - a.t - HOLD) / (b.t - a.t - HOLD));
    return { ...mix(a, b, eio(s)), lift: 0.16 * Math.sin(Math.PI * s), busy: b.t - g };
  }
  if (g < a.t + HOLD + RETURN) { const e = eio(c01((g - a.t - HOLD) / RETURN)); return { ...mix(a, rest, e), lift: 0.24 * e, busy: b.t - g }; }
  if (g < b.t - APPROACH) return { ...rest, lift: 0.24, busy: b.t - g };
  const e = eio(c01((g - (b.t - APPROACH)) / APPROACH));
  return { ...mix(rest, b, e), lift: 0.24 * (1 - e), busy: b.t - g };
};
const thumbsAt = (g: number) => {
  const L = solo(TAPS_L, REST_L, g), R = solo(TAPS_R, REST_R, g);
  const short = SEP - (R.x - L.x);
  if (short > 0) {
    if (L.busy >= R.busy) L.x -= short; else R.x += short;
  }
  return { L, R };
};
const trackL = (g: number) => thumbsAt(g).L, trackR = (g: number) => thumbsAt(g).R;

/** The dive's target on Meet's start screen (app px): the end of the wordmark, its blue dot. */
const WORD = ANDROID ? { x: 265, y: 336 } : { x: 262, y: 336 };

// "But where?": the 4th incoming bubble's centre (app px), and the field.
const WHERE_AT = onScreen(WHERE.x, WHERE.y);
const FIELD_AT = onScreen(190, 803);
const WORD_AT = onScreen(WORD.x, WORD.y); // Meet's wordmark on its start screen
const MEET_BOX = iconBox(MEET_SLOT.col, MEET_SLOT.row);
const MEET_AT = onScreen(MEET_BOX.x + MEET_BOX.w / 2, MEET_BOX.y + MEET_BOX.h / 2); // Meet's icon on page 2
/** The corners of the display (app px), which an app's window has while it fills it. */
const SCREEN_R = SCREEN_RADIUS;

/** The shared-element curve (card transition-travel A): 25f to 1.03, then 10f back to 1. */
const morphP = (f: number, start: number) =>
  f <= start + 25
    ? interpolate(f, [start, start + 25], [0, 1.03], { ...clamp, easing: Easing.bezier(0.4, 0, 0.2, 1) })
    : interpolate(f, [start + 25, start + 35], [1.03, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const openingCam = (f: number): Cam => {
  // Base path: close on the chat, following the conversation down; back to the whole phone to close it; the dive.
  const base = camAt(f, [
    { f: 0, cam: { x: 505, y: 760, zoom: 1.26 } },
    { f: O.where, cam: { x: 490, y: 860, zoom: 1.4 }, ease: Easing.inOut(Easing.sin) },
    { f: O.crash, cam: { x: 490, y: 860, zoom: 1.4 } },
    { f: O.crash + 6, cam: { x: WHERE_AT.x, y: WHERE_AT.y, zoom: 3.0 }, ease: EASE.crash },
    { f: O.crash + 11, cam: { x: WHERE_AT.x, y: WHERE_AT.y, zoom: 2.85 }, ease: Easing.out(Easing.cubic) },
    { f: O.pullBack, cam: { x: WHERE_AT.x, y: WHERE_AT.y, zoom: 2.85 } },
    // close on the keyboard and both thumbs (the hands holding the phone just out of frame)
    { f: O.pullBack + 26, cam: { x: 540, y: 1180, zoom: 1.56 } },
    { f: O.sendTap, cam: { x: 540, y: 1165, zoom: 1.62 }, ease: Easing.inOut(Easing.sin) },
    { f: O.swipeUp, cam: { x: 540, y: 1000, zoom: 1.3 } },
    { f: O.morphIn + 22, cam: { x: 540, y: 960, zoom: 0.96 } },
    { f: O.release + 12, cam: { x: 540, y: 960, zoom: 0.98 }, ease: Easing.inOut(Easing.sin) },
    // a punch in towards Meet's icon for the tap…
    { f: O.tapMeet + 8, cam: { x: MEET_AT.x + 60, y: MEET_AT.y + 120, zoom: 1.7 } },
    { f: O.launch, cam: { x: MEET_AT.x + 70, y: MEET_AT.y + 130, zoom: 1.78 }, ease: Easing.inOut(Easing.sin) },
    // …and on, without stopping, into the app as it opens: a dive into its wordmark
    { f: O.end, cam: { x: WORD_AT.x, y: WORD_AT.y, zoom: 4.4 }, ease: Easing.bezier(0.45, 0, 0.9, 0.6) },
  ]);
  // The dutch roll (card tension-camera-moves B): held at a tilt while there is no answer, then one
  // overshoot back to level as yours goes: −9° → +1.2° in 14f, → 0 in 10f; a slow drift while tilted.
  const drift = Math.sin(Math.min(f, O.roll) * 0.035) * 0.8 * interpolate(f, [O.crash, O.crash + 10, O.roll, O.roll + 6], [0, 1, 1, 0], clamp);
  // level through the greetings; the tilt comes with "But where?" (the crash), and holds till the answer
  const tilt = interpolate(f, [O.where - 2, O.crash + 6], [0, -9], { ...clamp, easing: Easing.out(Easing.cubic) });
  const rz = f < O.roll ? tilt : f < O.roll + 14
    ? interpolate(f, [O.roll, O.roll + 14], [-9, 1.2], { easing: Easing.out(Easing.cubic) })
    : interpolate(f, [O.roll + 14, O.roll + 24], [1.2, 0], { ...clamp, easing: Easing.inOut(Easing.quad) });
  // While Meet opens out of its icon its wordmark is still on the move: the dive follows where it is.
  if (f > O.launch) {
    const p = morphP(f, O.launch);
    const icon = MEET_BOX;
    const ow = lerp(icon.w, 390, p), ox = lerp(icon.x, 0, p), oy = lerp(icon.y, 0, p);
    const now = onScreen(ox + WORD.x * (ow / 390), oy + WORD.y * (ow / 390));
    const t = Easing.in(Easing.quad)(Math.min(1, (f - O.launch) / (O.end - O.launch)));
    base.x += (now.x - WORD_AT.x) * t;
    base.y += (now.y - WORD_AT.y) * t;
  }
  return { ...base, rz: rz + drift, ry: interpolate(f, [O.morphIn, O.swipeLeft, O.tapMeet], [0, -7, 0], clamp) };
};

/** Frames that get motion blur (only the fast pushes: aesthetic rule, card crash-zoom-punch). */
export const OPENING_BLUR: [number, number][] = [[O.crash - 2, O.crash + 8], [O.end - 12, O.end]];

export const Opening: React.FC = () => {
  const f = useCurrentFrame();
  const cam = openingCam(f);

  // ---- close the chat into its icon ----
  const chats = dockBox(MESSAGES_DOCK); // (Messages, in the dock)
  const pClose = f < O.morphIn ? 0 : morphP(f, O.morphIn);
  const lift = interpolate(f, [O.swipeUp, O.morphIn], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) }); // the app follows the finger up a little first
  // the shape travels to the slot (to p = 1); the overshoot past it is a uniform scale about the slot's
  // centre, so the icon stays round instead of squashing
  const pc = Math.min(1, pClose), over = pClose > 1 ? 1 - (pClose - 1) * 1.5 : 1;
  const cw0 = lerp(390, chats.w, pc) * (1 - 0.06 * lift * (1 - pc));
  const ch0 = lerp(844, chats.h, pc) * (1 - 0.06 * lift * (1 - pc));
  const cw = cw0 * over, ch = ch0 * over;
  const cx = lerp(0, chats.x, pc) + (390 - cw0) / 2 * (1 - pc) + (cw0 - cw) / 2;
  const cy = lerp(0, chats.y, pc) + (844 - ch0) / 2 * (1 - pc) - 30 * lift * (1 - pc) + (ch0 - ch) / 2;
  const cr = lerp(SCREEN_R, iconRadius(chats.w), pc) * over; // (into a rounded-square icon)
  const appFade = interpolate(pClose, [0.55, 0.85], [1, 0], clamp);
  const homeIn = interpolate(f, [O.swipeUp, O.morphIn + 30], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });

  // ---- swipe to page 2 ----
  const drag = interpolate(f, [O.swipeLeft, O.release], [0, 0.62], { ...clamp, easing: Easing.inOut(Easing.sin) });
  const settle = interpolate(f, [O.release, O.release + 14], [0.62, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const page = f < O.release ? drag : settle;

  // ---- tap Meet; its icon grows into the app ----
  const meet = MEET_BOX;
  const press = interpolate(f, [O.tapMeet + 6, O.tapMeet + 8, O.launch - 2, O.launch + 2], [1, 0.86, 0.86, 1], clamp);
  const pOpen = f < O.launch ? 0 : morphP(f, O.launch);
  const ow = lerp(meet.w, 390, pOpen), oh = lerp(meet.h, 844, pOpen);
  const ox = lerp(meet.x, 0, pOpen), oy = lerp(meet.y, 0, pOpen);
  const or = lerp(iconRadius(meet.w), SCREEN_R, Math.min(1, pOpen));
  const iconFade = interpolate(pOpen, [0, 0.1], [1, 0], clamp); // (the icon hands over to the app's screen at once)

  const chatOn = f < O.morphIn + 36;
  return (
    <Stage glow={interpolate(f, [0, 30], [0, 1], clamp)}>
      <AbsoluteFill style={{ opacity: interpolate(f, [0, 16], [0, 1], clamp) }}>
        <Camera cam={cam}>
          <Phone screenBg="#000">
            {/* the home screen, settling in behind the closing app (not drawn once Meet's window covers it all) */}
            {f >= O.swipeUp - 2 && pOpen < 1 && (
              <div style={{ position: 'absolute', inset: 0, zoom: K, width: 390, height: 844 }}>
                <div style={{ position: 'absolute', inset: 0, transform: `scale(${lerp(0.9, 1, homeIn)})`, filter: homeIn < 1 ? `blur(${(1 - homeIn) * 8}px)` : undefined }}>
                  <HomeScreen page={page} hide={chatOn ? 'messages' : f >= O.launch ? 'meet' : undefined} press={{ id: 'meet', s: press }} dim={(1 - homeIn) * 0.5} />
                </div>
              </div>
            )}
            {/* the chat app (shrinking into its icon) */}
            {chatOn && (
              <div style={{ position: 'absolute', zoom: K, left: cx, top: cy, width: cw, height: ch, borderRadius: cr, overflow: 'hidden', boxShadow: pClose > 0 ? `0 ${lerp(30, 2, Math.min(1, pClose))}px ${lerp(80, 8, Math.min(1, pClose))}px rgba(0,0,0,${lerp(0.4, 0.15, Math.min(1, pClose))})` : undefined }}>
                <div style={{ position: 'absolute', left: 0, top: 0, width: 390, height: 844, transform: `scale(${cw / 390})`, transformOrigin: '0 0', opacity: appFade }}>
                  <ChatScreen frame={f} msgs={MSGS} draft={TYPED} correct={autocorrect} draftFrom={O.typeFrom} draftRate={TYPE_RATE} sentAt={O.sendTap + 2} fieldTapAt={O.fieldTap + 3} />
                </div>
                {pClose > 0.5 && <div style={{ position: 'absolute', inset: 0, opacity: 1 - appFade }}><AppIcon id="messages" size={cw} /></div>}
              </div>
            )}
            {/* Meet, opening out of its icon */}
            {f >= O.launch && (
              <div style={{ position: 'absolute', zoom: K, left: ox, top: oy, width: ow, height: oh, borderRadius: or, overflow: 'hidden', background: DARK ? '#000' : '#fff', boxShadow: `0 ${lerp(2, 30, Math.min(1, pOpen))}px ${lerp(8, 80, Math.min(1, pOpen))}px rgba(0,0,0,.3)` }}>
                <Img src={staticFile(`${CAPDIR}/start.png`)} style={{ position: 'absolute', left: 0, top: 0, width: ow, height: (ow / 390) * 844, opacity: 1 - iconFade }} />
                <div style={{ position: 'absolute', left: 0, top: 0, width: 390, height: 844, transform: `scale(${ow / 390})`, transformOrigin: '0 0', opacity: 1 - iconFade }}><StatusBar time="6:31" /></div>
                {iconFade > 0 && <div style={{ position: 'absolute', left: 0, top: (oh - ow) / 2, opacity: iconFade }}><AppIcon id="meet" size={ow} /></div>}
              </div>
            )}
            {/* both thumbs type; then the right hand lets go and its finger swipes and taps */}
            <Finger digit="thumbR" x={CHAT_FIELD.x} y={CHAT_FIELD.y} at={O.fieldTap - 9} taps={TAPS_R} track={trackR} leave={O.sendTap + 13} />
            <Finger digit="thumbL" x={TAPS_L[0].x} y={TAPS_L[0].y} at={O.fieldTap + 2} taps={TAPS_L} track={trackL} leave={O.sendTap + 10} />
            <Finger x={195} y={830} at={O.swipeUp - 6} down={O.swipeUp} up={O.morphIn + 2} leave={O.morphIn + 11}
              path={(fr) => (fr < O.swipeUp ? null : { x: 195, y: interpolate(fr, [O.swipeUp, O.morphIn + 2], [830, 560], { ...clamp, easing: Easing.in(Easing.quad) }) })} />
            {ANDROID ? (
              // (Android: a swipe up from the home screen opens the app drawer)
              <Finger x={210} y={690} at={O.swipeLeft - 6} down={O.swipeLeft} up={O.release} leave={O.release + 10}
                path={(fr) => (fr < O.swipeLeft ? null : { x: 210 - (fr - O.swipeLeft) * 0.8, y: interpolate(fr, [O.swipeLeft, O.release], [690, 330], { ...clamp, easing: Easing.inOut(Easing.sin) }) })} />
            ) : (
              <Finger x={320} y={420} at={O.swipeLeft - 6} down={O.swipeLeft} up={O.release} leave={O.release + 10}
                path={(fr) => (fr < O.swipeLeft ? null : { x: interpolate(fr, [O.swipeLeft, O.release], [320, 78], { ...clamp, easing: Easing.inOut(Easing.sin) }), y: 420 - (fr - O.swipeLeft) * 0.6 })} />
            )}
            <Finger x={meet.x + meet.w / 2} y={meet.y + meet.h / 2} at={O.tapMeet} down={O.tapMeet + 7} up={O.launch - 1} leave={O.launch + 9} />
          </Phone>
        </Camera>
      </AbsoluteFill>
      {f < O.launch && <Lens zoom={cam.zoom} />}
      {/* the dive ends in black: the wordmark hands over to the headline */}
      <AbsoluteFill style={{ background: '#000', opacity: interpolate(f, [O.end - 7, O.end], [0, 1], clamp) }} />
    </Stage>
  );
};
export { W, H, SCREEN_W, SCREEN_H };
