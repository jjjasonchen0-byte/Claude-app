// A Pixel's home screen and app drawer (Android 16): At a Glance (the date, the weather) at the top of a
// wallpaper in soft Material colours; a row of apps, the favourites row and the search bar at the foot;
// swiped up, the app drawer slides up over it: a search bar, then every app in alphabetical order. The
// icons are themed (each app's symbol, our own drawing, in one tone on a tonal circle, as a Pixel draws
// them with themed icons on); Meet, which has no themed icon, keeps its own colours. The same exports as
// Home.tsx (the iPhone's): `page` is how far the drawer is open (0 → 1).
import React from 'react';
import { DARK } from '../theme';
import { GFONT, NavHandle, StatusBar } from './ChatAndroid';

const ICON = 56; // app px
const COLS = [55, 148.33, 241.67, 335];
/** An app icon's corner radius: a circle. */
export const iconRadius = (size: number) => size / 2;

/** The drawer's grid (an icon's top-left, app px, with the drawer open). */
const DRAWER_TOP = 142, DRAWER_ROW = 98;
export const iconBox = (col: number, row: number) => ({ x: COLS[col] - ICON / 2, y: DRAWER_TOP + row * DRAWER_ROW, w: ICON, h: ICON });
/** The apps in the drawer, A to Z (Meet among them, after Maps). */
const DRAWER = ['calculator', 'calendar', 'camera', 'chrome', 'clock', 'contacts', 'drive', 'files', 'gmail', 'keep', 'maps', 'meet', 'messages', 'phone', 'photos', 'playstore', 'recorder', 'settings', 'wallet', 'weather'];
const at = DRAWER.indexOf('meet');
/** Meet's slot in the drawer. */
export const MEET_SLOT = { col: at % 4, row: Math.floor(at / 4) };

/** The favourites row (above the search bar) and the row of apps above it, on the home screen. */
const HOTSEAT = ['phone', 'messages', 'chrome', 'camera'];
const HOME_ROW = ['gmail', 'photos', 'maps', 'calendar'];
const HOTSEAT_Y = 652, HOME_ROW_Y = 552;
export const MESSAGES_DOCK = HOTSEAT.indexOf('messages');
export const dockBox = (i: number) => ({ x: COLS[i] - ICON / 2, y: HOTSEAT_Y, w: ICON, h: ICON });

/** Themed icons: light, a pale blue circle and a deep blue symbol; dark, the other way round. */
const TONE = DARK ? { bg: '#0842a0', ink: '#d3e3fd' } : { bg: '#d3e3fd', ink: '#0842a0' };
const sv = (children: React.ReactNode, sw = 1.9) => (
  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke={TONE.ink} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
const fillc = TONE.ink;
/** Each app's name, and its usual symbol in our own drawing. */
const APPS: Record<string, { name: string; glyph: React.ReactNode }> = {
  phone: { name: 'Phone', glyph: <svg width="28" height="28" viewBox="0 0 24 24"><path d="M6.6 3.5h2.6l1.5 4.2-2 1.3a11 11 0 0 0 6.3 6.3l1.3-2 4.2 1.5v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z" fill={fillc} /></svg> },
  messages: { name: 'Messages', glyph: <svg width="30" height="30" viewBox="0 0 24 24"><path d="M5 4.5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-4.5 3.5v-3.5H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z" fill={fillc} /><path d="M7.5 9h9M7.5 12.5h6" stroke={TONE.bg} strokeWidth="1.8" strokeLinecap="round" /></svg> },
  chrome: { name: 'Chrome', glyph: sv(<><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.3 3.5 5.2 3.5 8.5s-1.1 6.2-3.5 8.5c-2.4-2.3-3.5-5.2-3.5-8.5s1.1-6.2 3.5-8.5z" /></>) },
  camera: { name: 'Camera', glyph: sv(<><path d="M4 8.5a2 2 0 0 1 2-2h2l1.5-2h5l1.5 2h2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" /><circle cx="12" cy="12.5" r="3.4" /></>) },
  gmail: { name: 'Gmail', glyph: sv(<><rect x="3.5" y="6" width="17" height="12.5" rx="2" /><path d="M4 7l8 6 8-6" /></>) },
  photos: { name: 'Photos', glyph: sv(<><rect x="4" y="4.5" width="16" height="15" rx="3" /><path d="M6.5 17l4-4.5 3 3 2-2 2.5 3.5" /><circle cx="15.5" cy="9" r="1.4" fill={fillc} stroke="none" /></>) },
  maps: { name: 'Maps', glyph: sv(<><path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.4" /></>) },
  calendar: { name: 'Calendar', glyph: <div style={{ fontFamily: GFONT, fontWeight: 600, fontSize: 21, color: TONE.ink, lineHeight: 1 }}>4</div> },
  calculator: { name: 'Calculator', glyph: sv(<><rect x="5" y="3.5" width="14" height="17" rx="2.5" /><path d="M8 8h8M8.5 12.5h.01M12 12.5h.01M15.5 12.5h.01M8.5 16h.01M12 16h.01M15.5 16h.01" strokeWidth="2.4" /></>) },
  clock: { name: 'Clock', glyph: sv(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3.5 2" /></>) },
  contacts: { name: 'Contacts', glyph: sv(<><circle cx="12" cy="9" r="3.4" /><path d="M5.5 19.5c.9-3.4 3.4-5.2 6.5-5.2s5.6 1.8 6.5 5.2" /></>) },
  drive: { name: 'Drive', glyph: sv(<><path d="M7 19.5h10l4-7-4-7H7l-4 7z" /><path d="M3 12.5h18" /></>) },
  files: { name: 'Files', glyph: sv(<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />) },
  keep: { name: 'Keep Notes', glyph: sv(<><path d="M12 3.5a5.5 5.5 0 0 0-3.2 10c.5.4.8.9.8 1.5V17h4.8v-2c0-.6.3-1.1.8-1.5A5.5 5.5 0 0 0 12 3.5z" /><path d="M10 20.5h4" /></>) },
  playstore: { name: 'Play Store', glyph: sv(<><path d="M5.5 8.5h13l-1 11h-11z" /><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5" /><path d="M10.5 12v5l4-2.5z" fill={fillc} /></>) },
  recorder: { name: 'Recorder', glyph: sv(<path d="M5 12h.01M8 9v6M11 6v12M14 8.5v7M17 10.5v3M19.5 12h.01" strokeWidth="2.3" />) },
  settings: { name: 'Settings', glyph: sv(<><circle cx="12" cy="12" r="3" /><path d="M12 3.5l1.6 2.3 2.7-.7.6 2.7 2.6 1-1 2.5 1.4 2.4-2.4 1.4.2 2.8-2.8-.1-1.2 2.5-2.5-1.2-2.5 1.2-1.2-2.5-2.8.1.2-2.8-2.4-1.4L4.5 11l-1-2.5 2.6-1 .6-2.7 2.7.7z" /></>, 1.6) },
  wallet: { name: 'Wallet', glyph: sv(<><rect x="3.5" y="6" width="17" height="13" rx="2.5" /><path d="M3.5 10h17M15 14.5h2.5" /></>) },
  weather: { name: 'Weather', glyph: sv(<><circle cx="9" cy="9" r="3" /><path d="M9 3v1.2M3 9h1.2M4.8 4.8l.9.9M13.2 4.8l-.9.9" /><path d="M8.5 19.5h9a3.2 3.2 0 0 0 0-6.4 4.6 4.6 0 0 0-8.6 1.2A2.6 2.6 0 0 0 8.5 19.5z" /></>) },
};

/** Meet's icon, in its own colours (no themed version): the wordmark's letter and blue dot on white. */
export const MeetIcon: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" style={{ display: 'block' }}>
    <rect width="100" height="100" fill={DARK ? '#0b0b0e' : '#ffffff'} />
    <text x="44" y="67" textAnchor="middle" fontFamily="Inter" fontWeight={800} fontSize={62} letterSpacing={-3} fill={DARK ? '#ffffff' : '#0b0b10'}>m</text>
    <circle cx="80" cy="63" r="7.5" fill="#1a73e8" />
  </svg>
);

export const AppIcon: React.FC<{ id: string; size?: number }> = ({ id, size = ICON }) => {
  const box = { width: size, height: size, borderRadius: '50%', overflow: 'hidden' as const, boxShadow: '0 1px 3px rgba(0,0,0,.22)' };
  if (id === 'meet') return <div style={box}><MeetIcon size={size} /></div>;
  const a = APPS[id];
  return (
    <div style={{ ...box, background: TONE.bg, display: 'grid', placeItems: 'center' }}>
      <div style={{ transform: `scale(${size / ICON})`, display: 'grid', placeItems: 'center' }}>{a.glyph}</div>
    </div>
  );
};

/** A Pixel wallpaper: soft overlapping shapes in Material blues and violets. */
const WALL = DARK
  ? 'radial-gradient(70% 45% at 18% 20%, #2b4a8a 0%, rgba(43,74,138,0) 70%), radial-gradient(60% 40% at 88% 42%, #4a3a7a 0%, rgba(74,58,122,0) 70%), radial-gradient(80% 50% at 40% 92%, #12536a 0%, rgba(18,83,106,0) 70%), #0d1424'
  : 'radial-gradient(70% 45% at 18% 20%, #8fb3f5 0%, rgba(143,179,245,0) 70%), radial-gradient(60% 40% at 88% 42%, #b59ef0 0%, rgba(181,158,240,0) 70%), radial-gradient(80% 50% at 40% 92%, #6fc3d6 0%, rgba(111,195,214,0) 70%), #5b7fd0';

const Label: React.FC<{ children: React.ReactNode; on: 'wall' | 'drawer' }> = ({ children, on }) => (
  <div style={{
    marginTop: 6, fontSize: 12.5, lineHeight: '16px', textAlign: 'center', whiteSpace: 'nowrap', fontFamily: GFONT,
    color: on === 'wall' ? '#ffffff' : DARK ? '#e3e3e3' : '#1f1f1f', textShadow: on === 'wall' ? '0 1px 3px rgba(0,0,0,.35)' : undefined,
  }}>{children}</div>
);

const Slot: React.FC<{ id: string; x: number; y: number; on: 'wall' | 'drawer'; hide?: string; press?: { id: string; s: number }; label?: boolean }> = ({ id, x, y, on, hide, press, label = true }) => (
  <div style={{ position: 'absolute', left: x - 45, top: y, width: 90, display: 'flex', flexDirection: 'column', alignItems: 'center', opacity: hide === id ? 0 : 1 }}>
    <div style={{ transform: press?.id === id ? `scale(${press.s})` : undefined }}><AppIcon id={id} /></div>
    {label && <Label on={on}>{APPS[id]?.name ?? 'Meet'}</Label>}
  </div>
);

export const HomeScreen: React.FC<{ page: number; hide?: string; press?: { id: string; s: number }; dim?: number }> = ({ page, hide, press, dim = 0 }) => {
  const d = Math.max(0, Math.min(1, page));
  const drawerBg = DARK ? '#1b1b1b' : '#f0f4f9';
  return (
    <div style={{ position: 'absolute', inset: 0, background: WALL, overflow: 'hidden', fontFamily: GFONT }}>
      {/* the home screen (it sinks back a little as the drawer comes up) */}
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 - 0.06 * d})`, opacity: 1 - 0.85 * d, transformOrigin: '50% 60%' }}>
        {/* At a Glance */}
        <div style={{ position: 'absolute', left: 26, top: 78, color: '#fff', textShadow: '0 1px 4px rgba(0,0,0,.25)' }}>
          <div style={{ fontSize: 24, fontWeight: 400, lineHeight: '30px' }}>Fri, Dec 4</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, fontSize: 16 }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7.5 18.5h9a3.6 3.6 0 0 0 .4-7.2 5 5 0 0 0-9.6 1.4 2.9 2.9 0 0 0 .2 5.8z" /></svg>
            41°F
          </div>
        </div>
        {HOME_ROW.map((id, i) => <Slot key={id} id={id} x={COLS[i]} y={HOME_ROW_Y} on="wall" hide={hide} press={press} />)}
        {HOTSEAT.map((id, i) => <Slot key={id} id={id} x={COLS[i]} y={HOTSEAT_Y} on="wall" hide={hide} press={press} label={false} />)}
        {/* the search bar */}
        <div style={{ position: 'absolute', left: 20, right: 20, top: 734, height: 52, borderRadius: 26, background: DARK ? 'rgba(40,42,44,.92)' : 'rgba(255,255,255,.92)', display: 'flex', alignItems: 'center', padding: '0 18px', gap: 12 }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={DARK ? '#c4c7c5' : '#444746'} strokeWidth="2.1" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5l5 5" /></svg>
          <span style={{ flex: 1 }} />
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={DARK ? '#c4c7c5' : '#444746'} strokeWidth="2" strokeLinecap="round"><rect x="9" y="3.5" width="6" height="11" rx="3" /><path d="M6 11.5a6 6 0 0 0 12 0M12 17.5v3" /></svg>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={DARK ? '#c4c7c5' : '#444746'} strokeWidth="2" strokeLinecap="round"><path d="M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3" /><circle cx="12" cy="12" r="3" /></svg>
        </div>
      </div>
      {/* the app drawer, sliding up */}
      {d > 0 && (
        <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 844, transform: `translateY(${(1 - d) * 844}px)`, background: drawerBg, opacity: Math.min(1, d * 3), borderRadius: `${28 * (1 - d)}px ${28 * (1 - d)}px 0 0` }}>
          <div style={{ position: 'absolute', left: 20, right: 20, top: 64, height: 52, borderRadius: 26, background: DARK ? '#333537' : '#ffffff', display: 'flex', alignItems: 'center', padding: '0 18px', gap: 12, color: DARK ? '#c4c7c5' : '#444746', fontSize: 16 }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5l5 5" /></svg>
            Search apps
          </div>
          {DRAWER.map((id, i) => <Slot key={id} id={id} x={COLS[i % 4]} y={DRAWER_TOP + Math.floor(i / 4) * DRAWER_ROW} on="drawer" hide={hide} press={press} />)}
        </div>
      )}
      <StatusBar color={d > 0.5 ? (DARK ? '#ffffff' : '#1f1f1f') : '#ffffff'} />
      <NavHandle color={d > 0.5 ? undefined : 'rgba(255,255,255,.9)'} />
      {dim > 0 && <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: dim }} />}
    </div>
  );
};
