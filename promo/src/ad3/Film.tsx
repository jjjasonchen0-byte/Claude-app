// Advert 3, "Every trip at once" (SPEC-3.md): a toy Sydney in one take. Four friends, four ends of town, all setting off
// together; the city flattens into the app's own map, which turns out to be on a phone; that evening, the harbour.
import React, { useEffect, useRef, useState } from 'react';
import { AbsoluteFill, Easing, Img, continueRender, delayRender, getInputProps, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { AppPx, Camera, Finger, Phone, camAt, type Key } from '../kit';
import { FootBar, StatusBar } from '../screens/phone';
import { FONT, H, SCREEN_W, W, clamp } from '../theme';
import LABELS from '../../public/captures-city/labels.json';
import META from '../../public/captures-city/meta.json';
import { FLAT, PULL, at, b, pic } from './clock';
import { BLUE, INK, MeetDot, Pin, Ride, Times, WHO, Words, lin, pop, type Who } from './parts';

type XY = [number, number, number];
type Lab = Record<Who, { home: XY; ride: XY; top: XY }> & { meet: XY };
const L = LABELS as unknown as Record<string, Lab>;
const DIR = (getInputProps() as { city?: string }).city ?? 'captures-city/city'; // (a small preview's folder while cutting)
const LAST3D = Math.ceil(b(49.2)), DUSK = Math.floor(b(60.6));
const M = META as unknown as { n: number; scroll: number; tap: number; send: { x: number; y: number }; handle: { x: number; y: number }; to: number };

const City: React.FC = () => {
  const f = useCurrentFrame();
  if (f > LAST3D && f < DUSK) return null;
  return <Img src={staticFile(`${DIR}/${String(f).padStart(4, '0')}.jpg`)} style={{ position: 'absolute', width: W, height: H }} />;
};

/** A haze at the top for the words to stand on, where the city fills the picture. */
const Haze: React.FC = () => {
  const f = useCurrentFrame();
  const o = lin(f, [b(14), b(15), b(18.2), b(19.4), b(23.4), b(24.6), b(28.4), b(29.8), b(45.4), b(47)], [0, .95, .95, .25, .25, .35, .35, 1, 1, 0]);
  return o > 0 ? <AbsoluteFill style={{ opacity: o, background: 'linear-gradient(180deg, rgba(233,243,253,.98) 0%, rgba(233,243,253,.93) 17%, rgba(233,243,253,.66) 26%, rgba(233,243,253,0) 40%)' }} /> : null;
};

const POP: Record<Who, number> = { ryan: b(9), jake: b(10), emily: b(11), you: b(12) };
/** When each friend's pin rides along (the film's own close-ups), and when all four do. */
const SHOWN: Record<Who, [number, number][]> = {
  ryan: [[-1, 23.6], [37.9, 39.3]], jake: [[-1, 17], [24.5, 28.4], [37.9, 39.3]], you: [[-1, 17], [30.5, 33.2], [37.9, 39.3]], emily: [[-1, 17], [34.8, 36.8], [37.9, 39.3]],
};
const Pins: React.FC = () => {
  const f = useCurrentFrame(); const l = L[f]; if (!l || f > DUSK) return null;
  const home = f > b(45.6); const order = [...WHO].sort((p, q) => l[p].ride[1] - l[q].ride[1]);
  return (
    <>{order.map((w, i) => {
      if (home) { const s = pop(f, b(46.5) + WHO.indexOf(w) * 4, 15); return <Pin key={w} who={w} x={l[w].home[0]} y={l[w].home[1]} show={s} />; }
      if (f < POP[w]) return null;
      const s = Math.max(...SHOWN[w].map(([x, y]) => x < 0 ? lin(f, [b(y), b(y + .7)], [1, 0]) : lin(f, [b(x), b(x + .7), b(y), b(y + .7)], [0, 1, 1, 0])));
      const close = lin(f, [b(16.8), b(18.8)], [0, 1]), [x, y, k] = l[w].top; if (k <= 0) return null;
      const bob = Math.sin(f / 7 + i) * 3 * close;
      return <Pin key={w} who={w} x={x} y={y + bob} u={2.77 - .42 * close} show={s * pop(f, POP[w], 11)} labelOn={lin(f, [b(17), b(17.4), b(17.9), b(18.3)], [1, 0, 0, 1])} label={f < b(17.6) ? `${w === 'you' ? 'You' : { ryan: 'Ryan', jake: 'Jake', emily: 'Emily' }[w]} · ${{ you: 'Randwick', ryan: 'Manly', jake: 'St Leonards', emily: 'Newtown' }[w]}` : undefined} />;
    })}</>
  );
};
const Meeting: React.FC = () => {
  const f = useCurrentFrame(); const l = L[f]; if (!l || f > DUSK || f < b(38)) return null;
  return <MeetDot x={l.meet[0]} y={l.meet[1]} land={b(40)} size={lin(f, [b(44.6), b(48)], [104, 61])} show={1} label="Fratelli Fresh, Bridge St" labelOn={lin(f, [b(40.6), b(41.3), b(44.2), b(44.8)], [0, 1, 1, 0])} />;
};

// ---------------------------------------------------------------- the phone
const FULL = W / SCREEN_W;
/** The camera leaves the screen once the flat city has become the app's map (they only line up while both stand still). */
const AWAY = b(48.95);
const CAM: Key[] = [
  { f: AWAY, cam: { x: 540, y: 960, zoom: FULL, rx: 0, ry: 0, rz: 0 } },
  { f: b(51.3), cam: { y: 806, zoom: .86, ry: 0 } },
  { f: b(62), cam: { y: 800, zoom: .875 }, ease: Easing.linear },
];
const ease = (t: number) => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const AppPhone: React.FC = () => {
  const f = useCurrentFrame();
  if (f < FLAT - 1 || f > b(63.6)) return null;
  const cam = camAt(f, CAM); cam.ry = lin(f, [AWAY, b(50.3), b(52.6), b(55.6), b(58.6), b(62)], [0, -13, -3, 5, -3, 3], Easing.inOut(Easing.sin));
  const body = lin(f, [AWAY, b(49.5)], [0, 1]), chrome = lin(f, [b(49.3), b(50.7)], [0, 1]);
  const go = interpolate(f, [b(61.5), b(63.5)], [0, 1], { ...clamp, easing: Easing.bezier(.55, 0, .8, .6) });
  const up = at(40), top = at(74), s0 = at(M.scroll), s1 = at(M.scroll + 84), tap = at(M.tap);
  return (
    <AbsoluteFill style={{ opacity: interpolate(f, [FLAT - .5, b(49)], [0, 1], clamp), transform: `translateY(${go * 2050}px) rotate(${go * 9}deg)` }}>
      <Camera cam={cam}>
        <Phone body={body} chrome={chrome} glow={0} screenBg="transparent">
          <Img src={staticFile(`captures-city/raw/app/${String(pic(f, M.n)).padStart(5, '0')}.jpg`)} style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }} />
          {chrome > 0 && <AppPx style={{ opacity: chrome, pointerEvents: 'none' }}><StatusBar color="#000" time="6:04" /><FootBar color="#000" /></AppPx>}
          <Finger x={M.handle.x} y={M.handle.y} at={up - 12} down={up} up={top} leave={top + 12} path={(g) => ({ x: M.handle.x, y: M.handle.y + (150 - M.handle.y) * ease(Math.min(1, Math.max(0, (g - up) / (top - up)))) })} />
          <Finger x={250} y={690} at={s0 - 11} down={s0} up={s1 - 4} leave={s1 + 8} path={(g) => ({ x: 250, y: 690 - M.to * ease(Math.min(1, Math.max(0, (g - s0) / (s1 - s0)))) })} />
          <Finger x={M.send.x} y={M.send.y} at={tap - 10} down={tap} up={tap + 3} leave={tap + 14} />
        </Phone>
      </Camera>
    </AbsoluteFill>
  );
};
/** Behind the phone: the same map, far out of focus in the haze. */
const Stage3: React.FC = () => {
  const f = useCurrentFrame();
  const o = lin(f, [b(49), b(49.6)], [0, 1]) * lin(f, [b(61.4), b(62.9)], [1, 0]);
  if (f < AWAY || o <= 0) return null;
  const s = interpolate(f, [FLAT, b(63)], [1.02, 1.3], clamp);
  return (
    <AbsoluteFill style={{ opacity: o, background: '#e9f3fd' }}>
      <Img src={staticFile('captures-city/flat-blur.jpg')} style={{ position: 'absolute', width: W, height: H, transform: `scale(${s})`, opacity: .55 }} />
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(238,246,254,.96) 0%, rgba(238,246,254,.8) 22%, rgba(238,246,254,.25) 60%, rgba(238,246,254,.5) 100%)' }} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- the evening
const SIZE = 250, DOT = SIZE * .34, WORD = b(64.1), SUN = { x: 700, y: 838 };
/** From one colour to the other by way of white light (straight across, orange to blue goes grey). */
const mix = (a: number[], c: number[], t: number) => t < .5 ? mix2(a, [255, 251, 242], t * 2) : mix2([255, 251, 242], c, t * 2 - 1);
const mix2 = (a: number[], c: number[], t: number) => `rgb(${a.map((v, i) => Math.round(v + (c[i] - v) * t)).join(',')})`;
const Evening: React.FC = () => {
  const f = useCurrentFrame();
  const row = useRef<HTMLDivElement>(null), dot = useRef<HTMLSpanElement>(null);
  const [handle] = useState(() => delayRender('the end card: measure')); const [d, setD] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => { document.fonts.ready.then(() => { const r = row.current, q = dot.current; if (r && q) setD({ x: r.offsetLeft + q.offsetLeft + DOT / 2, y: r.offsetTop + q.offsetTop + DOT / 2 }); else continueRender(handle); }); }, [handle]);
  useEffect(() => { if (d) continueRender(handle); }, [d, handle]);
  const on = f >= b(60.8);
  // the sun, low behind the Bridge: it lifts off, shrinks, turns Meet blue, and is the dot of "meet•"
  const rise = interpolate(f, [b(62.9), b(64.9)], [0, 1], { ...clamp, easing: Easing.bezier(.5, 0, .12, 1) });
  const warm = lin(f, [b(61.2), b(62.6)], [0, 1]), tx = d?.x ?? 800, ty = d?.y ?? 330;
  const x = SUN.x + (tx - SUN.x) * rise, y = SUN.y + (ty - SUN.y) * rise - Math.sin(rise * Math.PI) * 60, r = 118 + (DOT / 2 - 118) * rise;
  const turn = lin(f, [b(63.4), b(64.6)], [0, 1]);
  const line = (from: number, n = 24) => { const t = interpolate(f, [from, from + 17], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) }); return { opacity: t, transform: `translateY(${(1 - t) * n}px)`, filter: t < 1 ? `blur(${(1 - t) * 8}px)` : undefined }; };
  const also = pop(f, b(69.5), 12);
  return (
    <AbsoluteFill style={{ opacity: on ? 1 : 0 }}>
      {on && <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(255,150,70,0) 30%, rgba(255,150,70,.55) 46%, rgba(255,140,70,.3) 62%, rgba(120,70,160,.25) 100%)', mixBlendMode: 'soft-light' }} />}
      {on && <div style={{ position: 'absolute', left: SUN.x - 900, top: SUN.y - 900, width: 1800, height: 1800, borderRadius: '50%', background: 'radial-gradient(closest-side, rgba(255,214,150,.75), rgba(255,200,140,.28) 40%, rgba(255,200,140,0) 100%)', opacity: warm * (1 - .55 * rise), mixBlendMode: 'screen' }} />}
      {on && <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, ...(rise < .2 ? { WebkitMaskImage: `linear-gradient(#000 ${828 + rise * 900}px, transparent ${862 + rise * 900}px)` } : {}) }}>
        <div style={{ position: 'absolute', left: x - r, top: y - r, width: 2 * r, height: 2 * r, borderRadius: '50%', opacity: warm, background: `radial-gradient(circle at 38% 32%, ${mix([255, 246, 214], [90, 176, 255], turn)}, ${mix([255, 190, 92], [0, 122, 255], turn)} 72%)`, boxShadow: `0 0 ${90 - 62 * rise}px ${mix([255, 205, 130], [0, 122, 255], turn)}` }} />
      </div>}
      <div ref={row} style={{ position: 'absolute', left: 0, width: W, top: 190, display: 'flex', justifyContent: 'center', alignItems: 'baseline', fontFamily: FONT, fontWeight: 800, fontSize: SIZE, letterSpacing: '-0.035em', color: INK, lineHeight: 1, whiteSpace: 'nowrap' }}>
        {'meet'.split('').map((ch, i) => { const t = interpolate(f, [WORD + i * 3, WORD + i * 3 + 14], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) }); return <span key={i} style={{ display: 'inline-block', opacity: t, transform: `scale(${1 + (1 - t) * .8})`, filter: t < 1 ? `blur(${(1 - t) * 16}px)` : undefined, transformOrigin: '50% 70%' }}>{ch}</span>; })}
        <span ref={dot} style={{ display: 'inline-block', width: DOT, height: DOT, marginLeft: SIZE * .07 }} />
      </div>
      <div style={{ position: 'absolute', left: 0, width: W, top: 482, textAlign: 'center', fontFamily: FONT, fontWeight: 800, fontSize: 88, letterSpacing: '-0.04em', color: INK, ...line(b(66)) }}>Halfway for <span style={{ color: BLUE }}>everyone.</span></div>
      <div style={{ position: 'absolute', left: 0, width: W, top: 628, textAlign: 'center', fontFamily: FONT, fontWeight: 600, fontSize: 60, letterSpacing: '-0.025em', color: INK, ...line(b(68)) }}>Coming to an App Store near you</div>
      <div style={{ position: 'absolute', left: 0, width: W, top: 714, textAlign: 'center', fontFamily: FONT, fontWeight: 700, fontSize: 54, letterSpacing: '-0.025em', color: BLUE, opacity: interpolate(f, [b(69.5), b(69.5) + 7], [0, 1], clamp), transform: `scale(${.8 + .2 * also})` }}>Play Store as well!</div>
    </AbsoluteFill>
  );
};

export const Film3: React.FC = () => (
  <AbsoluteFill style={{ background: '#e6f0fa' }}>
    <City />
    <Haze />
    <Pins />
    <Meeting />
    <Times from={b(41)} to={b(44.2)} />
    <Stage3 />
    <Evening />
    <AppPhone />
    <Words text={'“Let’s meet\n*halfway.*”'} from={b(.5)} to={b(3.35)} top={250} size={136} />
    <Words text={'Halfway\nfor *who?*'} from={b(4)} to={b(7.1)} top={250} size={136} />
    <Words text={'Four friends.\nFour *ends of town.*'} from={b(8.8)} to={b(13.9)} top={112} />
    <Words text={'Meet checks every\ntrip *at once.*'} from={b(14.5)} to={b(18.5)} top={112} />
    <Words text={'Ryan’s on the *ferry.*'} from={b(19.3)} to={b(22.7)} top={120} size={104} /><Ride who="ryan" from={b(20)} to={b(22.7)} text="from Manly" top={262} />
    <Words text={'Jake’s on his *bike.*'} from={b(24.6)} to={b(28.2)} top={120} size={104} /><Ride who="jake" from={b(25.3)} to={b(28.2)} text="over the Bridge" top={262} />
    <Words text={'You’re on the *tram.*'} from={b(30.2)} to={b(33.1)} top={120} size={104} /><Ride who="you" from={b(30.9)} to={b(33.1)} text="up George Street" top={262} />
    <Words text={'Emily’s on the *bus.*'} from={b(34.2)} to={b(36.9)} top={120} size={104} /><Ride who="emily" from={b(34.9)} to={b(36.9)} text="past Hyde Park" top={262} />
    <Words text={'And everyone\ngets there *together.*'} from={b(38)} to={b(44.2)} top={140} size={108} />
    <Words text={'Fair for everyone.\nAbout *half an hour.*'} from={b(51)} to={b(54.85)} top={96} size={100} />
    <Words text={'146 places to eat,\n*right there.*'} from={b(55.5)} to={b(58.35)} top={96} size={100} />
    <Words text={'Send the invite.\n*See you Friday.*'} from={b(59)} to={b(61.6)} top={96} size={100} />
  </AbsoluteFill>
);
