// The cover image for posting the film (1080×1920; what matters sits inside the middle 1080×1440,
// which profile grids crop to): the wordmark and the headline, the phone with everyone's routes and
// times meeting at the spot (running off the bottom of the frame), the group chat's "But where?" over
// its corner.
// Render: npx remotion still src/index.ts Thumbnail out/thumbnail.png [--props='{"android":true,"dark":true}']
import React from 'react';
import { AbsoluteFill, staticFile } from 'remotion';
import { Camera, Footage, Phone, Stage } from './kit';
import { ANDROID, C, DARK, FONT, PEOPLE } from './theme';
import { CAP } from './captures';

/** The race clip's frame with the routes drawn and everyone's time beside them. */
const ROUTES = (CAP.go.tapPlay.frame ?? 48) + 222;

export const Thumbnail: React.FC = () => {
  const emily = PEOPLE.priya;
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <Stage>
        {/* the wordmark */}
        <div style={{ position: 'absolute', left: 0, right: 0, top: 262, display: 'flex', justifyContent: 'center', alignItems: 'baseline', fontFamily: FONT, fontWeight: 800, fontSize: 76, letterSpacing: '-0.035em', color: C.white }}>
          meet<span style={{ display: 'inline-block', width: 26, height: 26, borderRadius: '50%', marginLeft: 6, background: `radial-gradient(circle at 35% 30%, ${ANDROID ? '#a8c7fa' : '#5db2ff'}, ${C.accentOnBlack} 60%)`, boxShadow: '0 0 20px rgba(10,132,255,.45)' }} />
        </div>
        {/* the headline */}
        <div style={{ position: 'absolute', left: 0, right: 0, top: 378, textAlign: 'center', fontFamily: FONT, fontWeight: 800, fontSize: 132, lineHeight: 1.02, letterSpacing: '-0.045em', color: C.white }}>
          Meet in the<br /><span style={{ color: C.accentOnBlack }}>middle.</span>
        </div>
        {/* the phone, turned a little towards us, running off the bottom */}
        <Camera cam={{ x: 540, y: 400, zoom: 0.84, rx: 6, ry: -10, rz: 3 }}>
          <Phone glow={1.4}>
            <Footage clip="go" n={ROUTES} />
          </Phone>
        </Camera>
        {/* the foot of the frame falls away into the dark */}
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 300, background: 'linear-gradient(rgba(3,3,4,0), rgba(3,3,4,.85))' }} />
        {/* "But where?" from the group chat, over the phone's corner */}
        <div style={{ position: 'absolute', left: 40, top: 850, transform: 'rotate(-4deg)', transformOrigin: '0 50%', display: 'flex', alignItems: 'flex-end', gap: 18, fontFamily: FONT }}>
          <div style={{ width: 84, height: 84, borderRadius: '50%', background: emily.color, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 42, boxShadow: '0 12px 30px rgba(0,0,0,.45)' }}>{emily.initial}</div>
          <div>
            <div style={{ color: 'rgba(255,255,255,.75)', fontSize: 30, fontWeight: 500, marginLeft: 26, marginBottom: 8 }}>{emily.name}</div>
            <div style={{ background: DARK ? '#26252a' : '#e9e9eb', color: DARK ? '#fff' : '#111', fontSize: 64, fontWeight: 600, letterSpacing: '-0.02em', padding: '22px 40px 26px', borderRadius: ANDROID ? 40 : 46, boxShadow: '0 24px 60px rgba(0,0,0,.55)' }}>
              But where?
            </div>
          </div>
        </div>
      </Stage>
      {/* the film's vignette and grain */}
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 85% 70% at 50% 46%, rgba(0,0,0,0) 62%, rgba(0,0,0,.15) 100%)' }} />
      <AbsoluteFill style={{ backgroundImage: `url(${staticFile('phone/grain.png')})`, backgroundSize: '512px 512px', mixBlendMode: 'overlay', opacity: 0.075 }} />
    </AbsoluteFill>
  );
};
