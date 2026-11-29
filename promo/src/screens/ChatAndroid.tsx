// The group chat on Android: our drawing of the familiar layout of Google's Messages app in Material 3
// (a back arrow, the group's split picture and its name on the left of the top bar; plain rounded bubbles,
// the sender's name over theirs and their picture beside it; your blue ones on the right; a round ⊕, a
// rounded "RCS message" field, a microphone that becomes send), with an Android 16 status bar, a
// Gboard-style keyboard and the gesture handle. Drawn at app size (390×844 app px); a pure function of
// the frame. The same exports as Chat.tsx (the iPhone's), so the shots take either (screens/phone.ts).
import React from 'react';
import { interpolate, Easing } from 'remotion';
import { DARK, EASE, PEOPLE, clamp } from '../theme';
import type { Msg } from './Chat';

/** Google Sans Flex: Android's own typeface (public/fonts; loaded in theme.ts). */
export const GFONT = '"Google Sans Flex", "Google Sans", Roboto, system-ui, sans-serif';
const STATUS_TIME = '6:31';

/** The chat app's own colours (Google's Material 3 palette, light or dark). */
export const CH = DARK
  ? {
    bg: '#131314', ink: '#e3e3e3', soft: '#c4c7c5', inBubble: '#333537', out: '#0842a0', outInk: '#d3e3fd', outFlat: '#0842a0',
    accent: '#a8c7fa', field: '#333537', placeholder: '#c4c7c5', icon: '#c4c7c5', dots: '#c4c7c5',
    plusBg: '#0842a0', plusInk: '#d3e3fd', micBg: '#004a77', micInk: '#c2e7ff', sendBg: '#a8c7fa', sendInk: '#062e6f',
    bar: '#131314', barLine: 'transparent', boxLine: 'transparent',
  }
  : {
    bg: '#ffffff', ink: '#1f1f1f', soft: '#444746', inBubble: '#e9eef6', out: '#0b57d0', outInk: '#ffffff', outFlat: '#0b57d0',
    accent: '#0b57d0', field: '#e9eef6', placeholder: '#444746', icon: '#444746', dots: '#5f6368',
    plusBg: '#d3e3fd', plusInk: '#041e49', micBg: '#c2e7ff', micInk: '#001d35', sendBg: '#0b57d0', sendInk: '#ffffff',
    bar: '#ffffff', barLine: 'transparent', boxLine: 'transparent',
  };

// ---------------------------------------------------------------- the status bar and the gesture handle

/**
 * Android 16's status bar on a Pixel: the time on the left, beside the punch-hole camera's space in the
 * middle; wifi, signal and the battery on the right.
 */
export const StatusBar: React.FC<{ color?: string; time?: string }> = ({ color = DARK ? '#ffffff' : '#1f1f1f', time = STATUS_TIME }) => (
  <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 48, fontFamily: GFONT, color, zIndex: 20, pointerEvents: 'none' }}>
    <span style={{ position: 'absolute', left: 26, top: 13, fontWeight: 500, fontSize: 15, lineHeight: '20px', letterSpacing: '0.01em', fontVariantNumeric: 'tabular-nums' }}>{time}</span>
    <span style={{ position: 'absolute', right: 22, top: 15, display: 'flex', gap: 7, alignItems: 'center' }}>
      {/* wifi: a filled fan */}
      <svg width="17" height="14" viewBox="0 0 24 20" fill={color}><path d="M12 19.5L.6 6.4a17 17 0 0 1 22.8 0z" /></svg>
      {/* signal: a filled triangle */}
      <svg width="14" height="14" viewBox="0 0 20 20" fill={color}><path d="M19.5 0.5v19h-19z" /></svg>
      {/* battery: a rounded bar, 82% full */}
      <svg width="25" height="13" viewBox="0 0 25 13">
        <rect x="0.6" y="0.6" width="21.6" height="11.8" rx="3.4" fill="none" stroke={color} strokeOpacity=".45" strokeWidth="1.2" />
        <rect x="2.2" y="2.2" width={18.4 * 0.82} height="8.6" rx="2" fill={color} />
        <rect x="23" y="4" width="1.6" height="5" rx=".8" fill={color} fillOpacity=".45" />
      </svg>
    </span>
  </div>
);

/** The gesture handle at the foot of the screen. */
export const NavHandle: React.FC<{ color?: string }> = ({ color = DARK ? 'rgba(255,255,255,.85)' : 'rgba(31,31,31,.85)' }) => (
  <div style={{ position: 'absolute', bottom: 10, left: 195 - 54, width: 108, height: 4, borderRadius: 2, background: color, zIndex: 20 }} />
);

/** A person's picture (Material: a flat circle of their colour, their initial). */
const Avatar: React.FC<{ who: keyof typeof PEOPLE; size: number }> = ({ who, size }) => (
  <div style={{ width: size, height: size, borderRadius: '50%', background: PEOPLE[who].color, color: '#fff', fontWeight: 500, fontSize: size * 0.45, display: 'grid', placeItems: 'center', flex: 'none' }}>{PEOPLE[who].initial}</div>
);
/** The group's picture: one circle split between its three members, as Messages draws a group. */
const GroupAvatar: React.FC<{ size: number }> = ({ size }) => {
  const s = size, f = s * 0.3;
  return (
    <svg width={s} height={s} viewBox={`0 0 ${s} ${s}`} style={{ flex: 'none', fontFamily: GFONT }}>
      <defs><clipPath id="ga"><circle cx={s / 2} cy={s / 2} r={s / 2} /></clipPath></defs>
      <g clipPath="url(#ga)">
        <rect x="0" y="0" width={s / 2 - 0.75} height={s} fill={PEOPLE.sam.color} />
        <rect x={s / 2 + 0.75} y="0" width={s / 2} height={s / 2 - 0.75} fill={PEOPLE.priya.color} />
        <rect x={s / 2 + 0.75} y={s / 2 + 0.75} width={s / 2} height={s / 2} fill={PEOPLE.leo.color} />
      </g>
      <g fill="#fff" fontWeight={500} fontSize={f} textAnchor="middle" dominantBaseline="central">
        <text x={s * 0.27} y={s / 2}>{PEOPLE.sam.initial}</text>
        <text x={s * 0.73} y={s * 0.27}>{PEOPLE.priya.initial}</text>
        <text x={s * 0.73} y={s * 0.74}>{PEOPLE.leo.initial}</text>
      </g>
    </svg>
  );
};

// ---------------------------------------------------------------- the keyboard (Gboard's layout, Material 3)

export const KB_H = 336;
const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const M = 4, KG = 5, KW = (390 - 2 * M - 9 * KG) / 10, KH = 46, ROW_H = 56, TOP = 50;
/** The keyboard's colours (a Pixel's default blue theme, light or dark). */
const KB = DARK
  ? { bg: '#1b1c1e', key: '#3b3d40', keyDown: '#55585c', fn: '#2c3a4d', ink: '#e3e3e3', icon: '#c4c7c5', line: 'rgba(255,255,255,.14)', enter: '#a8c7fa', enterInk: '#062e6f', pop: '#46494d' }
  : { bg: '#e8edf5', key: '#ffffff', keyDown: '#d5dce6', fn: '#d3e3fd', ink: '#1f1f1f', icon: '#444746', line: 'rgba(0,0,0,.12)', enter: '#0b57d0', enterInk: '#ffffff', pop: '#ffffff' };
const SPACE = { x0: M + 50 + KG + KW + KG + KW + KG, w: 390 - 2 * M - (50 + KW + KW + KW + 56) - 5 * KG };
/** Where a key sits (its centre, keyboard px). */
const keyAt = (ch: string): { x: number; y: number; w: number } | null => {
  if (ch === ' ') return { x: SPACE.x0 + SPACE.w / 2, y: TOP + 3 * ROW_H + KH / 2, w: SPACE.w };
  for (let r = 0; r < 3; r++) {
    const i = ROWS[r].indexOf(ch.toLowerCase());
    if (i < 0) continue;
    const n = ROWS[r].length;
    const x0 = (390 - (n * KW + (n - 1) * KG)) / 2;
    return { x: x0 + i * (KW + KG) + KW / 2, y: TOP + r * ROW_H + KH / 2, w: KW };
  }
  return null;
};
/** A key's centre on the screen (app px) with the keyboard up. */
export const keyPoint = (ch: string) => { const k = keyAt(ch); return k ? { x: k.x, y: 844 - KB_H + k.y } : null; };

const I = (d: React.ReactNode, size = 22, color = KB.icon, sw = 1.9) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">{d}</svg>
);

export const Keyboard: React.FC<{ frame: number; text: string; from: number; rate: number; sentAt?: number; suggestions?: (typed: string) => string[] }> = ({ frame, text, from, rate, sentAt = 1e9, suggestions }) => {
  const idx = Math.floor((frame - from) / rate);
  const since = frame - (from + idx * rate);
  const ch = idx >= 0 && idx < text.length ? text[idx] : null;
  const down = ch !== null && since < 2.6 ? keyAt(ch) : null;
  const typed = frame >= sentAt ? '' : text.slice(0, Math.max(0, Math.min(text.length, idx + 1)));
  const words = suggestions?.(typed) ?? [];
  // shift is on for the first letter (the keys show capitals), off after it
  const shiftOn = typed.length === 0 || (ch !== null && idx === 0 && since < 2.6);
  const caps = shiftOn && typed.length === 0;
  const key = (label: React.ReactNode, x: number, y: number, w: number, bg = KB.key, pressed = false, k?: string, size = 22, color = KB.ink) => (
    <div key={k ?? String(label) + x} style={{
      position: 'absolute', left: x - w / 2, top: y - KH / 2, width: w, height: KH, borderRadius: 8,
      background: pressed ? KB.keyDown : bg, display: 'grid', placeItems: 'center', fontSize: size, fontWeight: 400, color,
    }}>{label}</div>
  );
  const rowY = (r: number) => TOP + r * ROW_H + KH / 2;
  // Gboard's suggestions: the likeliest in the middle (a touch bolder), others either side
  const [a, b, c] = words;
  const strip = words.length ? [b ?? '', a ?? '', c ?? ''] : null;
  return (
    <div style={{ position: 'absolute', left: 0, bottom: 0, width: 390, height: KB_H, background: KB.bg, fontFamily: GFONT }}>
      {/* the strip: suggestions while typing, the toolbar otherwise */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 44, display: 'flex', alignItems: 'center', fontSize: 16, color: KB.ink }}>
        {strip ? strip.map((w, i) => (
          <React.Fragment key={i}>
            {i > 0 && <span style={{ width: 1, height: 20, background: KB.line }} />}
            <span style={{ flex: 1, textAlign: 'center', fontWeight: i === 1 ? 600 : 400 }}>{w}</span>
          </React.Fragment>
        )) : (
          <div style={{ display: 'flex', width: '100%', justifyContent: 'space-around', alignItems: 'center', padding: '0 8px' }}>
            {I(<><rect x="4" y="4" width="6" height="6" rx="1.5" /><rect x="14" y="4" width="6" height="6" rx="1.5" /><rect x="4" y="14" width="6" height="6" rx="1.5" /><rect x="14" y="14" width="6" height="6" rx="1.5" /></>)}
            {I(<><circle cx="12" cy="12" r="8.5" /><path d="M8.6 14.2a4.2 4.2 0 0 0 6.8 0" /><circle cx="9.3" cy="10" r=".9" fill={KB.icon} /><circle cx="14.7" cy="10" r=".9" fill={KB.icon} /></>)}
            <span style={{ fontSize: 12, fontWeight: 600, color: KB.icon, border: `1.8px solid ${KB.icon}`, borderRadius: 4, padding: '1px 3px', lineHeight: 1 }}>GIF</span>
            {I(<><rect x="6" y="5" width="12" height="15" rx="2" /><path d="M9.5 5V3.8h5V5M9 10h6M9 14h4" /></>)}
            {I(<><circle cx="12" cy="12" r="3" /><path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4L18 18M6 18l1.6-1.6M16.4 7.6L18 6" /></>)}
            {I(<><rect x="9" y="3.5" width="6" height="11" rx="3" /><path d="M6 11.5a6 6 0 0 0 12 0M12 17.5v3" /></>)}
          </div>
        )}
      </div>
      {ROWS.map((row) => row.split('').map((cc) => {
        const p = keyAt(cc)!;
        return key(caps ? cc.toUpperCase() : cc, p.x, p.y, KW, KB.key, !!down && down.x === p.x && down.y === p.y, cc);
      }))}
      {/* shift and backspace */}
      {key(<svg width="22" height="22" viewBox="0 0 24 24" fill={shiftOn ? KB.ink : 'none'} stroke={KB.ink} strokeWidth="1.8" strokeLinejoin="round"><path d="M12 3.5l8 8.5h-4.5v7.5h-7V12H4z" /></svg>, M + KW * 0.75, rowY(2), KW * 1.5, KB.fn, false, 'shift')}
      {key(<svg width="24" height="20" viewBox="0 0 26 20" fill="none" stroke={KB.ink} strokeWidth="1.8" strokeLinejoin="round"><path d="M8 2h15a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 23 18H8L1.5 10z" /><path d="M12 6.5l7 7M19 6.5l-7 7" strokeLinecap="round" /></svg>, 390 - M - KW * 0.75, rowY(2), KW * 1.5, KB.fn, false, 'bksp')}
      {/* the bottom row: ?123 · , · emoji · space · . · enter */}
      {key('?123', M + 25, rowY(3), 50, KB.fn, false, 'num', 15)}
      {key(',', M + 50 + KG + KW / 2, rowY(3), KW, KB.fn, false, 'comma', 22)}
      {key(I(<><circle cx="12" cy="12" r="8.5" /><path d="M8.6 14.2a4.2 4.2 0 0 0 6.8 0" /><circle cx="9.3" cy="10" r=".9" fill={KB.ink} /><circle cx="14.7" cy="10" r=".9" fill={KB.ink} /></>, 21, KB.ink), M + 50 + 2 * KG + KW * 1.5, rowY(3), KW, KB.fn, false, 'emoji')}
      {key('', SPACE.x0 + SPACE.w / 2, rowY(3), SPACE.w, KB.key, !!down && ch === ' ', 'space')}
      {key('.', 390 - M - 56 - KG - KW / 2, rowY(3), KW, KB.fn, false, 'dot', 22)}
      {key(<svg width="22" height="20" viewBox="0 0 24 22" fill="none" stroke={KB.enterInk} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M20 3v7.5a2 2 0 0 1-2 2H5M9.5 8L5 12.5 9.5 17" /></svg>, 390 - M - 28, rowY(3), 56, KB.enter, false, 'enter')}
      {/* the key under the thumb, its letter in a preview above it */}
      {down && ch !== null && ch !== ' ' && (
        <div style={{
          position: 'absolute', left: Math.max(2, Math.min(390 - KW - 14, down.x - KW / 2 - 7)), top: down.y - KH / 2 - 60, width: KW + 14, height: 54, borderRadius: 12,
          background: KB.pop, boxShadow: '0 2px 6px rgba(0,0,0,.22), 0 6px 14px rgba(0,0,0,.12)', display: 'grid', placeItems: 'center',
          fontSize: 30, color: KB.ink, opacity: interpolate(since, [2.1, 2.6], [1, 0], clamp), zIndex: 3,
        }}>{idx === 0 ? ch.toUpperCase() : ch}</div>
      )}
      {/* the navigation bar under the keyboard: hide the keyboard, and the gesture handle */}
      <div style={{ position: 'absolute', left: 22, top: 288 }}>{I(<path d="M6 9.5l6 6 6-6" />, 24, KB.icon, 2)}</div>
      <NavHandle />
    </div>
  );
};

/** Gboard's suggestions while "I've got just the thing" is typed (the same words as the iPhone's bar). */
const NEXT: Record<string, string[]> = { '': ['I', 'The', 'I’m'], "I've": ['got', 'been', 'never'], got: ['a', 'just', 'it'], just: ['the', 'a', 'like'], the: ['thing', 'place', 'best'] };
const WORDS = ['I', 'I’m', "I've", 'got', 'gotta', 'going', 'good', 'just', 'jump', 'justice', 'the', 'they', 'then', 'to', 'that', 'thing', 'things', 'think', 'this'];
const suggest = (raw: string): string[] => {
  const t = raw.replace(/^Ive(?= )/, "I've");
  if (t === 'I') return ['I', 'I’m', 'I’ve'];
  // (Gboard puts its correction in the middle: "I've" for "Ive")
  if (t === 'Iv' || t === 'Ive') return ['I’ve', `"${t}"`, 'I’m'];
  if (!t || t.endsWith(' ')) return NEXT[t.trim().split(' ').pop() || ''] ?? ['the', 'a', 'it'];
  const last = t.split(' ').pop() || '';
  const done = WORDS.filter((w) => w.toLowerCase().startsWith(last.toLowerCase()) && w !== last);
  const pick = last === 'th' && t.includes('the ') ? ['thing', 'the'] : last === 'thi' || last === 'thin' ? ['thing', 'think'] : done.slice(0, 2);
  return [WORDS.includes(last) ? last : pick[0] ?? last, WORDS.includes(last) ? pick[0] ?? '' : `"${last}"`, pick[1] ?? ''];
};

// ---------------------------------------------------------------- the chat

const pop = (frame: number, at: number) => interpolate(frame, [at, at + 14], [0, 1], { ...clamp, easing: EASE.spring });

const Bubble: React.FC<{ mine?: boolean; children: React.ReactNode; style?: React.CSSProperties }> = ({ mine, children, style }) => (
  <div style={{
    background: mine ? CH.out : CH.inBubble, color: mine ? CH.outInk : CH.ink, padding: '10px 15px', borderRadius: 20,
    fontSize: 16.5, lineHeight: 1.3, maxWidth: 262, whiteSpace: 'nowrap', ...style,
  }}>{children}</div>
);

const TypingDots: React.FC<{ frame: number; from: number; to: number }> = ({ frame, from, to }) => {
  if (to <= from) return null;
  const t = interpolate(frame, [from, Math.min(from + 8, from + (to - from) * 0.6), to, to + 3], [0, 1, 1, 0], clamp);
  if (t <= 0) return null;
  return (
    <div style={{ display: 'inline-flex', gap: 5, padding: '15px 16px', borderRadius: 20, background: CH.inBubble, opacity: t, transform: `scale(${0.7 + 0.3 * t})`, transformOrigin: 'left bottom' }}>
      {[0, 1, 2].map((i) => (
        <i key={i} style={{ width: 8, height: 8, borderRadius: '50%', background: CH.dots, transform: `translateY(${-3 * Math.max(0, Math.sin((frame - from) * 0.32 - i * 0.9))}px)`, opacity: 0.55 + 0.45 * Math.max(0, Math.sin((frame - from) * 0.32 - i * 0.9)) }} />
      ))}
    </div>
  );
};

const FIELD_H = 48;
/** Where the message field and the send button are (app px), with the keyboard down / up. */
export const FIELD_AT = { x: 190, y: 844 - 34 - 8 - FIELD_H / 2 };
export const SEND_UP = { x: 358, y: 844 - KB_H - 8 - FIELD_H / 2 };
/** "But where?" (the fourth message in): its bubble's middle, app px (the crash zoom's target). */
export const WHERE = { x: 102, y: 356 };

export const ChatScreen: React.FC<{
  frame: number; msgs: Msg[]; draft?: string; draftFrom?: number; draftRate?: number; sentAt?: number; fieldTapAt?: number; extra?: React.ReactNode; time?: string;
  correct?: (typed: string) => string;
}> = ({ frame, msgs, draft = '', draftFrom = 1e9, draftRate = 1.8, sentAt = 1e9, fieldTapAt = 1e9, extra, time, correct = (t) => t }) => {
  const typed = frame < draftFrom ? 0 : Math.min(draft.length, Math.floor((frame - draftFrom) / draftRate) + 1);
  const field = frame >= sentAt ? '' : correct(draft.slice(0, typed));
  const focused = frame >= fieldTapAt;
  const caretOn = Math.floor(frame / 8) % 2 === 0 || (frame >= draftFrom && frame < draftFrom + draft.length * draftRate);
  const kb = interpolate(frame, [fieldTapAt, fieldTapAt + 9], [0, 1], { ...clamp, easing: Easing.bezier(0.2, 0, 0, 1) });
  const lastMine = msgs.map((m) => m.who === 'you' && frame >= m.at).lastIndexOf(true);
  // The conversation keeps its newest message in sight above the field (as Messages does): how far it
  // has to scroll for what is shown at a frame, eased over the frames just before (a message arriving,
  // the keyboard opening). (Heights of a message from someone, one of yours, a card, "Delivered", app px.)
  const H_IN = 74, H_MINE = 54, H_CARD = 206, H_DELIVERED = 20;
  const need = (fr: number) => {
    const k = interpolate(fr, [fieldTapAt, fieldTapAt + 9], [0, 1], clamp);
    const mineLast = msgs.map((m) => m.who === 'you' && fr >= m.at).lastIndexOf(true);
    const h = msgs.reduce((sum, m, i) => {
      if (m.who === 'you') return fr < m.at ? sum : sum + (m.card ? H_CARD : H_MINE) + (i === mineLast ? H_DELIVERED : 0);
      return fr < (m.typing ?? m.at - 14) ? sum : sum + H_IN;
    }, 0);
    const fieldTop = 844 - k * KB_H - 64 - 34 * (1 - k);
    return Math.max(0, 124 + h - (fieldTop - 8));
  };
  const scroll = Array.from({ length: 8 }, (_, i) => need(frame - i)).reduce((a, b) => a + b, 0) / 8;
  const icon = (d: React.ReactNode, size = 24) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={CH.ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{d}</svg>;
  return (
    <div style={{ position: 'absolute', inset: 0, background: CH.bg, fontFamily: GFONT, overflow: 'hidden' }}>
      <StatusBar time={time} />
      {/* the top bar: back, the group's picture and name; a video call and more */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 48, height: 64, background: CH.bar, display: 'flex', alignItems: 'center', zIndex: 10 }}>
        <div style={{ marginLeft: 14, width: 32, display: 'grid', placeItems: 'center' }}>{icon(<path d="M20 12H5M11.5 5.5L5 12l6.5 6.5" />)}</div>
        <div style={{ marginLeft: 8 }}><GroupAvatar size={40} /></div>
        <div style={{ marginLeft: 12, flex: 1, fontSize: 20, color: CH.ink }}>The Crew</div>
        <div style={{ width: 44, display: 'grid', placeItems: 'center' }}>{icon(<><rect x="3" y="6.5" width="12.5" height="11" rx="2.5" /><path d="M15.5 10.5l5.5-3.2v9.4l-5.5-3.2" /></>)}</div>
        <div style={{ width: 40, marginRight: 6, display: 'grid', placeItems: 'center' }}><svg width="24" height="24" viewBox="0 0 24 24" fill={CH.ink}><circle cx="12" cy="5.5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="18.5" r="1.8" /></svg></div>
      </div>
      {/* messages */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 124, padding: '0 12px', display: 'flex', flexDirection: 'column', gap: 4, transform: `translateY(${-scroll}px)` }}>
        {msgs.map((m, i) => {
          const shown = frame >= m.at;
          const p = pop(frame, m.at);
          if (m.who === 'you') {
            if (!shown) return null;
            const fly = interpolate(frame, [m.at, m.at + 12], [1, 0], { ...clamp, easing: Easing.out(Easing.cubic) });
            return (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', marginTop: 8, transform: `translateY(${fly * (300 - 220 * kb)}px)`, opacity: interpolate(frame, [m.at, m.at + 3], [0, 1], clamp) }}>
                {m.card ? m.card : <Bubble mine>{m.text}</Bubble>}
                {i === lastMine && <div style={{ fontSize: 12, color: CH.soft, margin: '4px 6px 0 0', opacity: interpolate(frame, [m.at + 10, m.at + 16], [0, 1], clamp) }}>Delivered</div>}
              </div>
            );
          }
          const typingFrom = m.typing ?? m.at - 14;
          if (frame < typingFrom) return null;
          const fadeIn = interpolate(frame, [typingFrom, typingFrom + 6], [0, 1], clamp);
          return (
            <div key={i} style={{ marginTop: 8 }}>
              <div style={{ fontSize: 12.5, color: CH.soft, margin: '0 0 4px 52px', opacity: fadeIn }}>{PEOPLE[m.who].name}</div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                <div style={{ opacity: fadeIn }}><Avatar who={m.who} size={32} /></div>
                <div style={{ position: 'relative' }}>
                  <TypingDots frame={frame} from={typingFrom} to={m.at} />
                  {shown && (
                    <div style={{ position: frame < m.at + 3 ? 'absolute' : 'relative', left: 0, bottom: 0 }}>
                      {m.card ? <div style={{ transform: `scale(${0.4 + 0.6 * p})`, transformOrigin: 'left bottom', opacity: Math.min(1, 0.5 + p * 3) }}>{m.card}</div> :
                        <Bubble style={{ transform: `scale(${0.4 + 0.6 * p})`, transformOrigin: 'left bottom', opacity: Math.min(1, 0.5 + p * 3) }}>{m.text}</Bubble>}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {extra}
      {/* the keyboard */}
      {kb > 0 && <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: KB_H, transform: `translateY(${(1 - kb) * KB_H}px)`, zIndex: 11 }}><Keyboard frame={frame} text={draft} from={draftFrom} rate={draftRate} sentAt={sentAt} suggestions={suggest} /></div>}
      {/* writing: a round ⊕, the field (an emoji face in it, a picture at its end), then the microphone / send */}
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: kb * KB_H, padding: `8px 8px ${8 + 34 * (1 - kb)}px`, display: 'flex', gap: 8, alignItems: 'center', background: CH.bg, zIndex: 10 }}>
        <div style={{ width: 40, height: 40, borderRadius: '50%', background: CH.plusBg, display: 'grid', placeItems: 'center', flex: 'none' }}>
          <svg width="20" height="20" viewBox="0 0 20 20" stroke={CH.plusInk} strokeWidth="2.2" strokeLinecap="round"><path d="M10 4v12M4 10h12" /></svg>
        </div>
        <div style={{ flex: 1, height: FIELD_H, borderRadius: FIELD_H / 2, background: CH.field, display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px 0 12px', fontSize: 16.5, color: field ? CH.ink : CH.placeholder, whiteSpace: 'nowrap', overflow: 'hidden' }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={CH.icon} strokeWidth="1.9" strokeLinecap="round" style={{ flex: 'none' }}><circle cx="12" cy="12" r="8.5" /><path d="M8.6 14.2a4.2 4.2 0 0 0 6.8 0" /><circle cx="9.3" cy="10" r=".9" fill={CH.icon} /><circle cx="14.7" cy="10" r=".9" fill={CH.icon} /></svg>
          <span style={{ flex: 1, display: 'flex', alignItems: 'center', overflow: 'hidden' }}>
            {field || 'RCS message'}
            {focused && caretOn && <span style={{ width: 2, height: 22, background: CH.accent, marginLeft: 1, borderRadius: 1 }} />}
          </span>
          {!field && <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={CH.icon} strokeWidth="1.9" strokeLinejoin="round" style={{ flex: 'none' }}><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M6 17l4.5-5 3 3 2-2L18 16" /><circle cx="15.5" cy="8.5" r="1.3" fill={CH.icon} /></svg>}
        </div>
        {field ? (
          <div style={{ width: 48, height: 48, borderRadius: '50%', background: CH.sendBg, display: 'grid', placeItems: 'center', flex: 'none', transform: `scale(${interpolate(frame, [sentAt - 2, sentAt, sentAt + 4], [1, 0.86, 1], clamp)})` }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill={CH.sendInk}><path d="M3.4 20.4l17.4-7.5c.8-.4.8-1.5 0-1.9L3.4 3.6c-.7-.3-1.5.3-1.3 1.1L4 11l10 1-10 1-1.9 6.3c-.2.8.6 1.4 1.3 1.1z" /></svg>
          </div>
        ) : (
          <div style={{ width: 48, height: 48, borderRadius: '50%', background: CH.micBg, display: 'grid', placeItems: 'center', flex: 'none' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={CH.micInk} strokeWidth="2" strokeLinecap="round"><rect x="9" y="3.5" width="6" height="11" rx="3" fill={CH.micInk} stroke="none" /><path d="M6 11.5a6 6 0 0 0 12 0M12 17.5v3" /></svg>
          </div>
        )}
      </div>
      {kb === 0 && <NavHandle />}
    </div>
  );
};
