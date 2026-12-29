import * as THREE from 'three';
import { CITY, material } from './gpu.js';
import { rng } from './data.js';
import { GF, eaveOf, head, pitched as isPitched } from './frontage.js';
import { KIT, MAT, Rows, dress, tone, turn } from './dress.js';
// Real footprints and heights; the façade is worked out per pixel: bays, floors, recessed windows (displacement by
// tracing the recess), rooms behind the glass, and reflections of the skyline. Street fronts are in fronts.js.
// Styles: 0 curtain wall 1 concrete tower 2 sandstone 3 brick 4 rendered 5 apartments 6 terrace 9 canopy; +16 = roof
// In the suburbs (tile.js) also: 7 shed 8 house 11 flats 12 shops 13 garage door 14 front door 15 fence
const PAL = [
  [0x8fa3ab, 0x7f9aa6, 0x9aa7a4, 0x6f8894, 0xa9b0ae, 0x8b8f92], [0xb8aea0, 0xa59c90, 0xc6bfb2, 0x8f8a84, 0xb3a28c, 0x9c9a97, 0x857a6e], [0xc9a877, 0xbd9a68, 0xd2b588, 0xb8956a], [0x8a4b35, 0x7a3f2e, 0x9c5f42, 0x6e4434, 0xa77a5a],
  [0xd6cfc0, 0xc4b79f, 0xb9b4ab, 0xd9d2c8, 0xa99d8b, 0xcbb9a3], [0xc9c4ba, 0xb4aca0, 0xd5d0c6, 0x9d958b, 0xa8866c], [0xcfc3ae, 0xb58f73, 0xd8d2c4, 0x94705a, 0xbcc0bd, 0xc7a98f], [0x9a9a98], [0x9a9a98], [0x8d9294, 0xb7b7b2],
];
const FPARS = /* glsl */`
varying vec3 vW; varying vec4 vF; flat varying vec4 vC; flat varying vec3 vNw; flat varying vec2 vS; uniform sampler2D cTrim;
#ifdef ROOFS
uniform sampler2D cRoof; uniform vec4 cPlay;
#endif
float sSun = 1.; vec3 gGlass = vec3(0.); float gG = 0.;
float px1(float a, float b, float x, float w){ return clamp((min(x-a, b-x))/w + .5, 0., 1.); }
vec3 pal(float k){ return k < .25 ? vec3(.55,.12,.10) : k < .4 ? vec3(.10,.22,.42) : k < .55 ? vec3(.12,.30,.20) : k < .7 ? vec3(.62,.52,.30) : k < .85 ? vec3(.08) : vec3(.6,.58,.54); }
// one strip of the trim sheet: which, metres along the wall, 0 to 1 up the strip
void carve(float id, float x, float y, float near, inout vec3 alb, inout vec2 tilt, inout float ao){ vec4 t = texture2D(cTrim, vec2(x*.5, (floor(id + .5) + clamp(y, .05, .95))/8.)); alb *= .62 + .55*t.b; ao *= t.a; tilt += (t.rg - .5)*1.7*near; }
#ifdef PHOTO
// stonework that stands proud of the wall, as a height from 0 to 1 at q in the bay: sill, surround or arch ring, lintel and keystone, pilasters. One function gives its edges and its shadow
vec2 rLo, rHi, rFw; vec4 rK; float rW, rArch;          // rK: sill overhang, surround width, lintel height, pilaster half width
float box2(vec2 q, vec2 a, vec2 b){ return px1(a.x, b.x, q.x, rFw.x)*px1(a.y, b.y, q.y, rFw.y); }
float relief(vec2 q){
  float m = 0., hw = (rHi.x - rLo.x)*.5; vec2 ce = vec2(rW*.5, rHi.y - hw);
  if(rK.w > 0.){ float x = mod(q.x, rW); x = min(x, rW - x); m = .75*clamp((rK.w - x)/rFw.x + .5, 0., 1.); }
  if(rK.x > 0.) m = max(m, box2(q, rLo - vec2(rK.x, .13), vec2(rHi.x + rK.x, rLo.y)));
  if(rK.y > 0.){ if(rArch > .5 && q.y > ce.y){ float d = length(q - ce) - hw; m = max(m, .8*clamp(min(d, rK.y - d)/rFw.x + .5, 0., 1.)); } else m = max(m, .8*box2(q, rLo - vec2(rK.y, 0.), rHi + vec2(rK.y, rArch > .5 ? 0. : rK.y))*(1. - box2(q, rLo, rHi))); }
  if(rK.z > 0. && rArch < .5) m = max(m, box2(q, vec2(rLo.x - .14, rHi.y), vec2(rHi.x + .14, rHi.y + rK.z)));
  if(rK.y > .1){ float y = q.y - rHi.y + .04; m = max(m, step(0., y)*step(y, rK.y + .12)*clamp((.10 + y*.22 - abs(q.x - rW*.5))/rFw.x + .5, 0., 1.)); }
  return m;
}
#endif
// a room behind the glass: o = position on the glass (x along the wall, y above its floor), d = ray (x, y, inward)
vec3 room(vec2 o, vec3 d, vec2 size, float deep, vec3 id, float day){
  vec3 k = vec3(h21(id.xy + id.z), h21(id.yx*1.7 + id.z + 4.), h21(id.xy*2.3 + 9. + id.z));
  vec3 t = vec3((d.x > 0. ? size.x - o.x : -o.x)/(abs(d.x) < 1e-4 ? 1e-4 : d.x), (d.y > 0. ? size.y - o.y : -o.y)/(abs(d.y) < 1e-4 ? 1e-4 : d.y), deep/max(d.z, 1e-3));
  float m = max(min(min(t.x, t.y), t.z), 0.); vec3 p = vec3(o, 0.) + d*m; vec3 c;
  vec3 wall = mix(vec3(.55,.52,.47), mix(vec3(.62,.6,.58), pal(k.x), .35), step(.55, k.y));
  float on = cNight > .3 ? step(.56, k.z) : step(.35, k.z)*.8; vec3 tint = mix(vec3(1.,.80,.55), vec3(.9,.96,1.), step(.42, k.y)); float lamp = 0.;
  if(m == t.y && d.y > 0.){ c = vec3(.62); vec2 q = fract(p.xz/vec2(1.8, 2.4)) - .5; lamp = step(abs(q.x), .3)*step(abs(q.y), .05)*1.8; }
  else if(m == t.y) c = mix(vec3(.20,.17,.14), vec3(.12,.13,.15), step(.5, k.x))*(.8 + .4*step(.5, fract(p.x*.8)));
  else { c = wall; vec2 q = m == t.z ? p.xy : p.zy;           // shelves, desks, pictures, people-height clutter
    float far = m == t.z ? 1. : 0., fx = max(length(fwidth(q)), .002);
    { vec2 gs = vec2(1.1, .85), g = floor(q/gs); float r = h21(g + k.xy*31.); if(q.y < 1.15 && r > .25) c = mix(c*.45, pal(fract(r*7.7 + k.z))*.7 + .10, .3)*(.55 + .45*step(.14, fract(q.y/gs.y))); else if(r > .93 && q.y > 1.4) c *= .6; } }
  float z = p.z/deep; vec3 light = cSkyCol*day*exp(-z*2.6)*.8 + cSunCol*day*.012*exp(-z*3.) + on*tint*.36*(1. - .35*z)*mix(1., .55, smoothstep(.1, .5, cSkyCol.g));
  return c*light + lamp*on*tint*.7;
}
`;
const MAP = /* glsl */`
  int st = int(vS.x + .5); bool roof = st >= 16; if(roof) st -= 16; float sd = vS.y, s2 = fract(sd*7.31), s3 = fract(sd*13.7), s4 = fract(sd*29.3);
  vec3 N0 = vNw; vec3 T = vec3(-N0.z, 0., N0.x), base = pow(max(vC.rgb, 0.), vec3(2.2)), alb = base; float rough = .85, metal = 0., ao = 1.; vec2 tilt = vec2(0.); vec3 emit = vec3(0.);
  float pxm = max(length(dFdx(vW)), length(dFdy(vW))); vec2 fw = fwidth(vF.xy) + 1e-4; float near = 1. - smoothstep(.015, .09, pxm);
  vec3 D = normalize(vW - cameraPosition); vec3 r = vec3(dot(D, T), D.y, max(-dot(D, N0), .02)), su = vec3(dot(cSunDir, T), cSunDir.y, dot(cSunDir, N0));
  if(st == 2 || st == 3){ base = mix(vec3(dot(base, vec3(.3,.6,.1))), base, st == 2 ? .62 : .74); alb = base; }   // weathered stone and brick are greyer than their map colour
  if(roof){
    vec4 n = texture2D(cNoise, vW.xz/17.), s = texture2D(cStone, vW.xz/1.3);
    if(st == 6 || vF.z > .5){ // pitched: terracotta tiles, slate or corrugated iron
      float along = dot(vW, normalize(vec3(-N0.z, 0., N0.x) + 1e-4)), c = vW.y*1.9; vec3 k = s2 < .55 ? vec3(.33,.12,.06) : s2 < .8 ? vec3(.085,.09,.10) : vec3(.36,.38,.38); if(vC.a > .5) k = pow(base, vec3(1.05))*.72;
      float w = s2 < .8 ? .24 : .11, f = fract(along/w), lod = clamp(1.6 - pxm/w*2., 0., 1.); tilt.x = cos(f*6.283)*.35*lod; alb = k*(.65 + .5*s.b)*(.8 + .4*n.r)*(1. - (s2 < .8 ? .35*smoothstep(.12, 0., fract(c/.34))*clamp(1.5 - pxm*5., 0., 1.) : 0.)); rough = s2 < .55 ? .85 : .5; }
    else { alb = mix(vec3(.21,.205,.195), vec3(.34,.33,.31), s3)*(.6 + .6*n.r)*(.7 + .6*s.b); vec2 g = abs(fract(vW.xz/3.) - .5); alb *= 1. - .25*smoothstep(.47, .5, max(g.x, g.y))*near; }
    #ifdef SUBURB
    if(vF.z < .5 && st != 9){ alb = base*(.72 + .3*n.r)*(.75 + .5*s.b); if(st == 7){ float f = fract(dot(vW.xz, normalize(vec2(.96 + s2*.2, s3 - .5)))/.7); tilt.x = (smoothstep(0., .1, f) - smoothstep(.1, .2, f))*.8*clamp(1.5 - pxm*7., 0., 1.); alb *= 1. - .12*step(.93, h11(floor(vW.x/9.) + floor(vW.z/7.)*3.)); rough = .55; } }
    if(st == 13){ // solar panels: dark cells, thin silver lines, aluminium round each sheet of glass
      vec2 q = vF.xy, cell = abs(fract(q/vec2(1.02, 1.7) + .5) - .5)*vec2(1.02, 1.7), bus = abs(fract(q/.157) - .5)*.157; float frame1 = 1. - smoothstep(.018, .022 + max(fw.x, fw.y), min(min(cell.x, cell.y), min(min(q.x, vF.z - q.x), min(q.y, vF.w - q.y)))), wire = 1. - smoothstep(.002, .004 + max(fw.x, fw.y), min(bus.x, bus.y)); alb = mix(vec3(.010,.014,.030), vec3(.16,.17,.19), wire*.25*clamp(.02/pxm, 0., 1.)); alb = mix(alb, vec3(.42), frame1*clamp(.05/pxm, .25, 1.)); rough = mix(.09, .4, frame1); tilt = vec2(0.); }
    else if(st == 14){ // a pool: tiles seen through moving water
      vec2 w = texture2D(cNoise, vW.xz/3.1 + cTime*.02).rg + texture2D(cNoise, vW.zx/2.3 - cTime*.027).gb - 1.; float edge = min(min(vF.x, vF.z - vF.x), min(vF.y, vF.w - vF.y)); alb = mix(vec3(.10,.40,.46), vec3(.03,.24,.32), smoothstep(.2, 1.8, edge))*(.9 + .5*smoothstep(.12, .0, abs(w.x + w.y))); tilt = w*.16; rough = .06; }
    #endif
    #ifdef ROOFS
    if(st != 9){ vec3 a = pow(texture2D(cRoof, (vW.xz - cPlay.xy)/cPlay.zw).rgb, vec3(2.2)); alb = a*(.62 + .5*s.b)*(st == 6 || vF.z > .5 ? 1. : .85 + .3*n.r); tilt += (s.rg - .5)*.3*near; }      // the real roof, with grit up close that the photo is too coarse for
    #endif
  } else if(!gl_FrontFacing && st != 15){ alb = vec3(.28)*(.6 + .6*texture2D(cStone, vF.xy/2.).b); }
  else if(st == 9){ alb = base*(.8 + .3*texture2D(cStone, vF.xy/2.).b); rough = .5; if(abs(sd - .784) < .01) ao *= mix(1., .12, cNight);      // the top of a platform roof: its lamps hang below it
   
    #ifdef SUBURB
    if(sd > .998){ gG = 1.; gGlass = vec3(.95,1.,1.05)*(.12 + 1.5*cNight); }      // a lamp
    #endif
  }
  else if(st == 10){ // cornices and string courses
    alb = mix(base, vec3(dot(base, vec3(.33))), .25)*1.08;
    #ifdef PHOTO
    vec4 q = photo(4., vec2(vF.x + sd*37., -vF.y)/1.6); alb *= mix(vec3(1.), gTint, .8); tilt = (vec2(q.r, 1. - q.g) - .5)*near; rough = .85;
    #else
    alb *= .8 + .35*texture2D(cStone, vF.xy/1.9).b;
    #endif
    if(vF.z >= 0. && vF.w <= 1.) carve(vF.z, vF.x, vF.w, near, alb, tilt, ao);
    alb *= 1. - .45*smoothstep(.45, .8, texture2D(cNoise, vec2(vF.x/2.3 + sd*9., vF.y/9.)).r)*step(abs(N0.y), .5); }
  #ifdef SUBURB
  else if(st == 13){ // a panel-lift door
    vec2 q = vF.xy; float g = abs(fract(q.y/.54 + .5) - .5)*.54, m = 1. - smoothstep(.006, .012 + fw.y, g), v = 1. - smoothstep(.004, .01 + fw.x, abs(fract(q.x/.62) - .5)*.62); float in1 = min(min(q.x, vF.z - q.x), vF.w - q.y); alb = base*(.86 + .2*texture2D(cStone, q/1.3).b)*(1. - .55*m*clamp(.05/pxm, 0., 1.))*(1. - .12*v); alb *= .55 + .45*smoothstep(.0, .06, in1); tilt.y = (fract(q.y/.54) - .5)*.12*near; rough = .5; ao = smoothstep(-.4, .5, q.y); }
  else if(st == 14){ vec2 q = vF.xy; float e = min(min(q.x, vF.z - q.x), vF.w - q.y); vec2 c = vec2(q.x/vF.z, q.y/vF.w); float pane = px1(.3, .7, c.x, fw.x)*px1(.45, .9, c.y, fw.y), panel = px1(.2, .8, c.x, fw.x)*(1. - px1(.23, .77, c.x, fw.x)*px1(.1, .36, c.y, fw.y))*px1(.08, .38, c.y, fw.y); alb = e < .07 ? vec3(.62,.6,.56) : base*(.7 + .5*texture2D(cStone, q/.9).b)*(1. - .4*panel); if(s3 > .4 && e > .07){ gG = pane; gGlass = mix(vec3(.02), vec3(.34,.25,.14), cNight*step(.5, s4)); alb = mix(alb, vec3(.03), pane); } rough = mix(.55, .06, gG); }
  else if(st == 15){ // palings, steel sheet, or a railing one can see through
    float kind = floor(sd*255. + .5), u = vF.x, v = vF.y; vec4 n = texture2D(cNoise, vec2(u, v)/3.7 + vW.zx/31.), t = texture2D(cStone, vec2(u, v)/1.7);
    if(kind < 1.5){ float b = u/.105, f = fract(b), id = h11(floor(b) + floor(vW.x*.1)); alb = mix(base, vec3(dot(base, vec3(.4))), .55)*(.55 + .7*id)*(.55 + .75*texture2D(cStone, vec2(u*1.9, v*.16)).b)*mix(.8, 1., smoothstep(0., .5, v)); alb *= 1. - .75*smoothstep(.07, .0, min(f, 1. - f))*clamp(.05/pxm, 0., 1.); rough = .92; }
    else if(kind < 2.5){ float f = fract(u/.2), post = step(abs(fract(u/2.4 + .5) - .5)*2.4, .035); alb = base*(.85 + .2*n.r)*mix(.72, 1., smoothstep(0., .35, v)); tilt.x = (smoothstep(.1, .25, f) - smoothstep(.6, .75, f) - .5)*.55*clamp(.05/pxm, 0., 1.)*(1. - post); alb *= 1. - .2*post; rough = .5; }
    else { float P = .12*exp2(ceil(max(0., log2(fw.x*36.)))), rail = max(step(abs(v - .12), .025), step(abs(v - .88), .03)), bar = step(abs(fract(u/P) - .5), .11); if(max(bar, max(rail, step(abs(fract(u/2.4 + .5) - .5)*2.4, .03))) < .5) discard; alb = base; rough = .5; } }      // far off, fewer and wider bars: never thinner than a pixel
  #endif
  else {
    float u = vF.x, v = vF.y, Ln = vF.z, H = vF.w;
    #ifdef SUBURB
    if(Ln < .2) u = dot(vW, T); bool home = st == 8 || st == 11; vec2 bay = vec2(0.);      // the triangle under a gable has no length of its own
    #endif
    // proportions per style: bay, floor, ground floor, window margins (side, sill, head), recess, mullion
    float w0 = 3.1, fh = 3.6, gf = 4.4, dep = .28, mul = .05; vec3 mg = vec3(.55, .95, .45); float glassy = 0., arch = 0., bars = 1.; vec3 frame = vec3(.05), tint = vec3(.02,.028,.032);
    if(st == 0){ w0 = 1.45 + .35*s2; fh = 3.9; gf = 5.2; dep = .05 + .12*step(.6, s3); mg = vec3(.035, s4 < .45 ? .85 : .12, .06); glassy = 1.; frame = mix(vec3(.10), vec3(.42), step(.5, s2)); tint = base*vec3(.12,.15,.17); }
    else if(st == 1){ w0 = 1.7 + 1.9*s2; fh = 3.75; gf = 5.; dep = .32 + .3*s3; mg = s4 < .4 ? vec3(.0, 1.1, .35) : vec3(.16 + .22*w0*s3, .75*step(.35, s2) + .1, .3); glassy = .5; tint = vec3(.022,.026,.028); mul = .06; }
    else if(st == 2){ w0 = 2.7 + .7*s2; fh = 4.2; gf = 5.2; dep = .42; mg = vec3(.75, .85, .75); arch = step(.5, s3); frame = mix(vec3(.45,.42,.36), vec3(.06,.10,.08), step(.6, s4)); }
    else if(st == 3){ w0 = 2.6 + .8*s2; fh = 3.6; gf = 4.3; dep = .24; mg = vec3(.62, .9, .5); arch = step(.82, s3); frame = mix(vec3(.5,.48,.44), vec3(.05), step(.5, s4)); }
    else if(st == 4){ w0 = 2.5 + 1.3*s2; fh = 3.6; dep = .22; mg = vec3(.42 + .2*s3, .9, .5); frame = vec3(.07); }
    else if(st == 5){ w0 = 3.6 + 1.2*s2; fh = 3.05; gf = 4.3; dep = 1.35; mg = vec3(.12, .06, .22); glassy = .35; frame = vec3(.13); mul = .06; }
    else if(st == 6){ w0 = 2.4 + .5*s2; fh = 3.3; gf = 3.4; dep = .14; mg = vec3(.7, .85, .55); frame = vec3(.55,.53,.5); }
    #ifdef SUBURB
    else if(st == 7){ w0 = 6. + 2.*s2; fh = 4.; gf = 4.4; dep = .1; mg = vec3(.7, 1.1, 1.4); frame = vec3(.2); }
    else if(st == 8){ w0 = 3.1 + .9*s2; fh = 2.75; gf = 2.75; dep = .1; mg = vec3(.75, .85, .5); frame = s3 < .55 ? vec3(.62,.61,.57) : vec3(.045); mul = .05; }
    else if(st == 11){ w0 = 3.3 + .7*s2; fh = 2.9; gf = 2.9; dep = .16; mg = vec3(.6, .85, .5); frame = s3 < .6 ? vec3(.62,.61,.58) : vec3(.05); }
    else if(st == 12){ w0 = 2.3 + 1.2*s2; fh = 3.4; gf = 4.; dep = .2; mg = vec3(.62, .9, .6); frame = s3 < .5 ? vec3(.5,.48,.44) : vec3(.05); }
    if(home) gf = min(gf, max(H, 1.)); else
    #endif
    if(H < gf + 2.4) gf = max(H, 1.);
    float nf = max(1., floor((H - gf)/fh + .5)); if(H > gf + 1.) fh = (H - gf)/nf;
    bool low = v < gf && st != 6;
    #ifdef SUBURB
    if(home) low = false;
    #endif
    if(low && st > 0) w0 = 4.6;      // ground floor away from the streets: fronts.js draws the rest
    float n = max(1., floor(Ln/w0 + .5)), w = Ln/n, lv = low ? -1. : floor((v - gf)/fh); if(st == 6 && v < gf) lv = -1.;
    #ifdef SUBURB
    if(v < gf) lv = -1.;
    #endif
   
    float ch = v < gf ? gf : fh, y = v < gf ? v : v - gf - lv*fh, ix = floor(clamp(u/w, 0., n - .001)); vec2 c = vec2(u - ix*w, y);
    if(low){ mg = st == 0 ? vec3(.05, .12, .6) : vec3((w - 1.1)*.5, 1.35, max(gf - 2.75, .4)); dep = min(dep, .3); arch = 0.; }
    bool blank = Ln < 1.6 || (v > H - .9 && st != 0) || (st > 1 && Ln < 2.2) || (low && st > 0 && h21(vec2(ix, sd*91.)) > .35); bool party = st == 6 && fract(ix*.5) > .3 && Ln > 14.;
    #ifdef SUBURB
    { bay = h22(vec2(ix + 3., (st == 11 ? 0. : lv) + 5.) + sd*83.); bool wide = Ln > 2.4;
      if(home){ blank = Ln < 2. || v < 0. || v > H - .12 || bay.x > (st == 8 ? .8 : .93); mg.x *= .35 + 1.1*bay.y; if(st == 8 && bay.y > .82){ mg = vec3(w*.36, 1.35, .5); } if(st == 8 && bay.x < .16){ mg.y = .08; mg.x = min(mg.x, .6); }
        if(st == 11 && fract(ix*.5 + s4*3.) < .3 && w > 2.9){ mg = vec3(.12, .06, .3); dep = 1.25; } }      // now and then a small bathroom window, or doors to the garden; flats have balconies
      else if(st == 7){ blank = !(Ln > 7. && (low ? bay.x < .42 : bay.x < .5*step(.45, s4))) || v > H - 1.; if(low){ dep = .12; mg = bay.y < .6 ? vec3((w - 3.6)*.5, .02, max(gf - 3.9, .3)) : vec3((w - 3.)*.5, 1., gf - 2.4); } }
      else if(st == 12){ if(low){ mg = vec3(.16, .42, max(gf - 2.75, .5)); dep = .35; blank = Ln < 2. || v > H - .4; } } }
    #endif
    vec2 lo = vec2(mg.x, mg.y), hi = vec2(w - mg.x, ch - mg.z); if(hi.x - lo.x < .5) blank = true;
    // --- wall
    vec2 wu = vec2(u, vW.y);
    #ifdef PHOTO
    // 3 rough and 4 smooth sandstone, 5 brick, 6 render, 11 cast concrete, each at its real size
    bool red = st == 3 || (st == 6 && s4 > .55 && base.r > base.b*1.6);
    #ifdef SUBURB
    red = st == 3 || ((st == 6 || home || st == 12) && s4 < .5 && base.r > base.b*1.25);
    #endif
    bool ash = st == 2 || (st == 1 && s4 > .8); vec2 kd = ash ? (low ? vec2(3., 3.) : vec2(4., 1.6)) : red ? vec2(5., 1.15) : st == 1 || st == 0 ? vec2(11., 1.8) : vec2(6., 2.);
    vec4 sn = photo(kd.x, vec2(u + sd*37., -vW.y)/kd.y); sn.g = 1. - sn.g;
    #else
    vec4 sn = texture2D(cStone, wu/1.9);
    #endif
    vec4 big = texture2D(cNoise, vec2(u + sd*50., vW.y)/23.), str = texture2D(cNoise, vec2(u/3.7 + sd*9., v/61.));
    alb = base*(.72 + .5*sn.b)*(.85 + .28*big.r); tilt = (sn.rg - .5)*.5*near;
    #ifdef PHOTO
    alb *= gTint; tilt *= red || ash ? 3. : 2.; rough = clamp(rough*gRgh, .35, 1.); if(ash) alb = mix(alb, alb*vec3(.62,.6,.58), smoothstep(.45, .8, str.g*1.1)*.7);
    #ifdef SUBURB
    if(st == 8 && !red && s2 < .62){ float f = fract(vW.y/.16), k = clamp(.05/pxm, 0., 1.), w = max(.05, pxm/.16); alb *= (1. - .55*min(1., .05/w)*(1. - smoothstep(0., w*1.4, min(f, 1. - f))))*(.97 + .06*h11(floor(vW.y/.16) + sd*9.)); tilt = vec2(tilt.x*.4, tilt.y*.4 - .22*k); }      // weatherboards: each one overhangs the next
    #endif
    if(ash || red){} else
    #endif
    if(st == 2 || (st == 1 && s4 > .8)){ vec2 bs = low ? vec2(1.25, .52) : vec2(.95, .38); vec2 q = wu/bs; float rw = floor(q.y); q.x += .5*rw; vec2 id = floor(q), f = fract(q); vec2 e = min(f, 1. - f)*bs; float jw = low ? .035 : .012, j = 1. - smoothstep(jw*.4, jw + pxm, min(e.x, e.y)); j *= clamp(jw*2.4/pxm, 0., 1.);
      alb *= (.78 + .42*h21(id + sd*77.)); alb *= 1. - .5*j; tilt += vec2(f.x < .5 ? -1. : 1., f.y < .5 ? -1. : 1.)*smoothstep(jw*2.2, 0., min(e.x, e.y))*vec2(step(e.x, e.y), step(e.y, e.x))*.8*near; alb = mix(alb, alb*vec3(.62,.6,.58), smoothstep(.45, .8, str.g*1.1)*.7); alb += .10*base*smoothstep(jw*3., jw, min(e.x, e.y))*(1.-j)*near; }
    else if(st == 3 || (st == 6 && s4 > .55 && base.r > base.b*1.6)){ vec2 bs = vec2(.235, .086), q = wu/bs; float rw = floor(q.y); q.x += .5*rw; vec2 id = floor(q), f = fract(q), e = min(f, 1. - f)*bs; float j = 1. - smoothstep(.003, .008 + pxm, min(e.x, e.y)), k = clamp(.03/pxm, 0., 1.);
      alb *= mix(1., .68 + .62*h21(id + sd*31.), k); alb = mix(alb, vec3(.33,.30,.26)*(.6 + .6*sn.b), j*k*.8); tilt += vec2(0., (f.y - .5)*.5*k*near); }
    else if(st == 1 || st == 5){ vec2 g = vec2(abs(c.x - w*.5) - w*.5 + .012, min(y, ch - y) - .012); float j = smoothstep(.012 + pxm, 0., min(-g.x, g.y))*clamp(.03/pxm, 0., 1.); alb *= 1. - .4*j; rough = .8; }
    // turbulence streaks under sills, soot near the ground, pale arrises
    
    #ifdef PHOTO
    alb *= 1. - .15*smoothstep(.5, .9, str.r)*(st == 0 ? .2 : 1.); if(st == 1 || st == 5) alb *= .93 + .14*h21(vec2(ix, lv) + sd*61.);      // each cast panel has its own tone
    #else
    alb *= 1. - .38*smoothstep(.42, .85, str.r)*(st == 0 ? .2 : 1.);
    #endif
     alb *= mix(.72, 1., smoothstep(0., 2.4, v + big.g*1.5)); alb *= mix(.8, 1., smoothstep(H, H - 1.6, v));
    // mouldings: string course above the shops, cornice at the top, sills
    float mould = 0., my = 0.; if(st == 2 || st == 3 || st == 4){ float a = abs(v - gf - .1), b = H - 1.05 - v; if(a < .24){ mould = 1.; my = (v - gf - .1)/.24; } if(b < .5 && b > -.15){ mould = 1.; my = 1. - (b + .15)/.65*2.; } if(mould > 0.){ alb = base*(.95 + .3*sn.b); tilt = vec2(0.); carve(st == 3 ? 3. : st == 4 ? (s4 < .5 ? 7. : 5.) : s4 < .3 ? 4. : s4 < .55 ? 5. : s4 < .8 ? 6. : 2., u, my*.5 + .5, near, alb, tilt, ao); } }
    #ifdef SUBURB
    // sheds: ribbed steel over a concrete or block base, roller doors
    bool roller = st == 7 && low && !blank && bay.y < .6;
    if(st == 7){ float up = s3 < .4 ? 0. : min(3., H*.4), f = fract(u/.2); if(v > up){ alb = base*(.8 + .25*big.r)*(1. - .25*smoothstep(.45, .8, str.r)); tilt = vec2((smoothstep(.1, .3, f) - smoothstep(.55, .75, f) - .5)*.6*clamp(.05/pxm, 0., 1.), 0.); rough = .5; } else alb = mix(alb, vec3(.33,.32,.30)*(.7 + .5*sn.b), .7); if(H < 3.2) alb = base*(.8 + .3*big.r); }
    if(st == 12 && low && v > gf - .8) alb = base*(.7 + .3*sn.b);
    #endif
    // --- window: trace the view ray into the recess
    float lod = smoothstep(.32, 1.1, max(fw.x/w, fw.y/ch)); float area = clamp((hi.x - lo.x)*(hi.y - lo.y)/(w*ch), 0., 1.);
    #ifdef PHOTO
    if(!blank && st != 0 && lod < 1.){
      rLo = lo; rHi = hi; rFw = fw; rW = w; rArch = arch; float P = st == 2 ? .13 : st == 1 || st == 5 ? .06 : .09, wide = hi.x - lo.x;
      rK = low ? vec4(.1, .12, 0., st == 2 || st == 4 ? .26 : 0.) : st == 2 ? vec4(.12, s4 < .7 ? .19 : 0., s4 < .7 ? 0. : .3, s2 > .55 ? .24 : 0.) : st == 3 ? vec4(.09, 0., arch > .5 ? 0. : .24, 0.) : st == 4 ? vec4(.1, s4 > .45 ? .14 : 0., 0., s3 > .6 ? .2 : 0.) : st == 6 ? vec4(.1, .13, 0., 0.) : vec4(st == 1 && mg.y > .2 ? .05 : 0., 0., 0., st == 1 && s4 > .5 && mg.x > .25 ? mg.x*.55 : 0.);
      if(arch > .5 && rK.y == 0.) rK.y = .22;
      float m = relief(c), k = 1. - lod, e = max(.012, pxm); vec2 g = vec2(relief(c + vec2(e, 0.)) - relief(c - vec2(e, 0.)), relief(c + vec2(0., e)) - relief(c - vec2(0., e)));
      vec3 trim = st == 3 ? mix(vec3(.46,.40,.31), base*1.25, step(.6, s2)) : st == 4 || st == 6 ? mix(base*1.12, vec3(.66,.64,.60), step(.4, s3)) : base*1.13; alb = mix(alb, trim*(.55 + .55*sn.b*2.*.5 + .2*big.r), min(m*1.4, 1.)*k*(st == 1 ? .5 : 1.));
      tilt -= g*vec2(1.5)*clamp(.05/pxm, 0., 1.)*k; if(su.z > .03) sSun *= 1. - .92*max(relief(c + clamp(su.xy/su.z, -5., 5.)*P) - m, 0.)*k; ao *= 1. - .35*max(relief(c + vec2(0., .09)) - m, 0.)*k;
      // rain washes dirt off the sill and down the wall below it
      if(rK.x > 0.){ float d = lo.y - .13 - c.y; if(d > 0.) alb *= 1. - .5*exp(-d*1.5)*smoothstep(.35, .7, texture2D(cNoise, vec2(u*.9 + sd*5., v*.03)).r)*smoothstep(-.25, .05, min(c.x - lo.x, hi.x - c.x) + .1)*k; }
      // a downpipe between some bays
      if(st > 1 && st != 5 && !low && w*n > 9.){ float ip = floor(u/w + .5), x = u - ip*w; if(h21(vec2(ip, sd*47.)) > .78 && ip > .5){ float q = 1. - smoothstep(.045, .045 + fw.x, abs(x)), br = step(abs(fract(v/1.8) - .5), .02)*step(abs(x), .075); alb = mix(alb, mix(vec3(.20,.21,.21), base*.7, step(.5, s3)), max(q, br)*k); tilt.x = mix(tilt.x, x/.045, q*k); if(su.z > .03) sSun *= 1. - .85*(1. - q)*step(abs(x + clamp(su.x/su.z, -4., 4.)*.09), .045)*k; } }
    }
    #endif
    if(!blank){
      vec2 p = c + r.xy/r.z*dep; float top = hi.y; vec2 ce = vec2(w*.5, hi.y - (hi.x - lo.x)*.5); float hw = (hi.x - lo.x)*.5;
      #define APER(q) (px1(lo.x, hi.x, q.x, fw.x)*px1(lo.y, hi.y, q.y, fw.y)*(arch > .5 && q.y > ce.y ? clamp((hw - length(q - ce))/fw.x + .5, 0., 1.) : 1.))
      float a = APER(c), g = APER(p); vec2 sp = p + su.xy/max(su.z, .02)*dep; vec2 sfw = fw + dep*.05; float ws = su.z > 0. ? px1(lo.x, hi.x, sp.x, sfw.x)*px1(lo.y, hi.y, sp.y, sfw.y) : 0.;
      float gl = a*g, rev = a*(1. - g); if(lod > 0.){ gl = mix(gl, area*.86, lod); rev = mix(rev, area*.14, lod); }
      // the recess itself: head, sill and jambs
      if(rev > .001){ vec2 q = c + r.xy/r.z*dep*.5; vec3 rn = p.y > hi.y ? vec3(0.,-1.,0.) : p.y < lo.y ? vec3(0.,1.,0.) : p.x < lo.x ? vec3(1.,0.,0.) : vec3(-1.,0.,0.); vec3 rc = (st == 0 ? frame : base*(.8 + .3*sn.b)); if(rn.y > .5 && st != 0) rc *= 1.12; alb = mix(alb, rc, rev/(max(1. - gl, .01))); tilt = mix(tilt, rn.xy*2.2, rev*(1.-lod)); ao *= mix(1., rn.y < -.5 ? .4 : .62, rev); sSun = mix(1., su.z > 0. ? max(dot(rn, su), 0.)*1.5 : 1., rev*(1.-lod)); }
      if(gl > .001){
        vec2 id = vec2(ix, lv); float hp = h21(id + sd*113.), hq = h21(id*1.3 + 7. + sd*57.);
        // frames and glazing bars
        float cols = st == 0 ? 1. : floor((hi.x - lo.x)/1.05) + 1.; vec2 e = vec2(abs(fract((p.x - lo.x)/(hi.x - lo.x)*cols + .5) - .5)*(hi.x - lo.x)/cols, min(p.y - lo.y, hi.y - p.y)); float tr = st == 2 || st == 3 || st == 6 ? abs(p.y - mix(lo.y, hi.y, .52)) : 9.;
        float fr = 1. - smoothstep(mul*.5 - fw.x*.5, mul*.5 + fw.x*.5 + .001, min(min(e.x, e.y), tr));
        #ifdef PHOTO
        { float o = min(min(p.x - lo.x, hi.x - p.x), min(p.y - lo.y, hi.y - p.y)), fo = st == 0 ? .05 : .085; fr = max(1. - smoothstep(.016, .02 + fw.x, min(min(e.x, e.y), tr)), 1. - smoothstep(fo - fw.x, fo + fw.x*.5, o)); }
        #endif
        fr *= clamp(mul*1.6/max(fw.x, fw.y), 0., 1.); fr *= 1. - lod;
        // a slab edge and glass balustrade in front of apartment balconies
        float bal = st == 5 && !low && s3 < .8 ? px1(-1., 1.05, c.y, fw.y)*a*(1. - lod) : 0.;
        float day = max(gVisF(vW), .12), soft = smoothstep(.07, .28, max(fw.x/w, fw.y/ch)); vec3 rm = vec3(0.);      // a room some pixels wide is drawn plain: its lamps and desks would only glitter
        if(soft < 1.){ float wide = st == 0 || st == 1 ? 3. : 1.; float rx = floor(ix/wide); rm = room(vec2(p.x + (ix - rx*wide)*w, min(p.y, ch - .32)), r, vec2(w*wide, ch - .3), st == 0 || st == 1 ? 7. : 4.2, vec3(rx, lv, sd*37.), day); }
        if(soft > 0.){ float on = cNight > .3 ? step(.56, h21(id + sd*37.)) : .3; rm = mix(rm, cSkyCol*day*.10 + on*vec3(.17,.15,.115)*(cNight > .3 ? 1.7 : .55), soft); }
        // blinds and curtains
        float bl = step(st == 5 || st == 6 ? .42 : .62, hp)*(hq*.9 + .1); if(p.y > hi.y - bl*(hi.y - lo.y)){ float sl = st == 0 || st == 1 ? .85 + .15*sin(p.y*140.)*clamp(1. - pxm*60., 0., 1.) : .8 + .2*sin(p.x*38.); vec3 bc = mix(vec3(.62,.6,.55), vec3(.35,.34,.33), step(.7, hq))*sl; rm = mix(rm, bc*(cSkyCol*day*1.1 + cSunCol*.16*ws*max(su.z, 0.)) + bc*cNight*.10*step(.56, hq)*vec3(1.,.8,.55), 1. - .3*lod); }
        gGlass = rm*(st == 0 ? mix(vec3(1.), base*1.3, .45)*.62 : vec3(.86)); gG = gl*(1. - fr);
        alb = mix(alb, frame, gl*fr/max(1. - gG, .01)); alb = mix(alb, tint, gG); rough = mix(rough, .055, gG); ao = mix(ao, 1., gl); sSun = mix(sSun, ws, gl*(1. - lod));
        metal = 0.; gCoat = mix(.045, st == 0 ? .16 + .16*s3 : glassy*.16, step(.01, glassy));
        // each pane sits a hair out of true, so reflections break from pane to pane
        vec2 pid = vec2(ix + floor((p.x - lo.x)/(hi.x - lo.x)*cols)*.31, lv); vec2 wob = (h22(pid + sd*41.) - .5)*(st == 0 ? .011 : .022) + (texture2D(cNoise, wu/19.).rg - .5)*(st < 2 ? .006 : .014); tilt = mix(tilt, wob, gG);
        if(bal > 0.){ float rail = px1(.98, 1.05, c.y, fw.y); gGlass = mix(gGlass, gGlass*.7 + cSkyCol*.05, bal); alb = mix(alb, vec3(.4), rail*a); gG *= 1. - rail*a; tilt *= 1. - bal; }
      }
      #ifdef SUBURB
      if(roller){ float in1 = APER(p); gG = 0.; vec3 c = pal(h21(vec2(ix, sd*17.)))*.35 + .22; alb = mix(alb, c*(.8 + .3*big.r)*(.72 + .28*smoothstep(-.6, .6, cos(p.y*52.))*clamp(.05/pxm, 0., 1.) + .14*(1. - clamp(.05/pxm, 0., 1.))), a*in1); rough = .55; }
      #endif
      // slab between glass floors
      if(st == 0 && !low && mg.y > .5 && y < mg.y){ alb = tint*2.4 + .02; rough = .09; gCoat = .16; gG = (1. - lod)*.0; metal = .0; }
    }
  }
  if(alb.r < 0.) discard;
  diffuseColor.rgb = max(alb, vec3(.004));
`;
export const SEEN = /* glsl */`float gCoat = .04; float gVisF(vec3 p){ vec2 u = cityUV(p.xz + vNw.xz*2.); if(!cityIn(u)) return 1.; vec4 M = texture2D(cMap, u); float g = texture2D(cField, u).b; return mix(M.r, 1., smoothstep(0., 1., (p.y - g)/max(M.g*320., 9.))); }`;

export function buildingMaterial(suburb) {
  return material(suburb ? 'suburb' : 'building', { roughness: 1, side: THREE.DoubleSide }, { defines: suburb ? { SUBURB: '' } : CITY.cRoof && { ROOFS: '' },
    vpars: 'attribute vec4 fac, col; attribute vec4 nst; varying vec3 vW; varying vec4 vF; flat varying vec4 vC; flat varying vec3 vNw; flat varying vec2 vS;',
    vertex: { '!beginnormal_vertex': 'vec3 objectNormal = normalize(nst.xyz); vNw = objectNormal; vS = vec2(nst.w, col.a);', project_vertex: 'vW = (modelMatrix*vec4(transformed, 1.)).xyz; vF = fac/64.; vC = vec4(col.rgb, step(.001, col.r));' },
    fragment: { clipping_planes_pars_fragment: FPARS + SEEN, map_fragment: MAP, roughnessmap_fragment: 'roughnessFactor = rough;', metalnessmap_fragment: 'metalnessFactor = metal;',
      normal_fragment_maps: 'normal = normalize((viewMatrix*vec4(N0*faceDirection + T*tilt.x + vec3(0.,1.,0.)*tilt.y, 0.)).xyz); gAO = ao; gSunK = sSun;',
      lights_physical_fragment: 'material.roughness = mix(material.roughness, .05, gG); material.diffuseContribution *= 1. - gG; material.specularColor = mix(material.specularColor, vec3(gCoat), max(gG, step(rough, .1))); material.specularColorBlended = material.specularColor;',
      emissivemap_fragment: 'totalEmissiveRadiance += emit + gGlass*gG*(1. - gCoat - (1. - gCoat)*pow(max(1. - r.z, 0.), 5.));' },
  });
}

export function buildBuildings(C) {
  const group = new THREE.Group(), mat = buildingMaterial(), { bb } = C.A, [X0, Z0] = C.play, T = 256, tiles = new Map(), R = rng(77), up = [0, 1, 0];
  const walls = C.walls = [];                                       // [ax, az, bx, bz] of everything a car can hit
  const tile = (x, z) => { const k = ((x - X0) / T | 0) + ',' + ((z - Z0) / T | 0); return tiles.get(k) || tiles.set(k, { x: X0 + (((x - X0) / T | 0) + .5) * T, z: Z0 + (((z - Z0) / T | 0) + .5) * T, p: [], f: [], c: [], n: [], i: [], d: [] }).get(k); };   // d: rooftop clutter, left out far away
  const sets = new Map(), rows = (x, z) => { const X = X0 + (((x - X0) / 256 | 0) + .5) * 256, Z = Z0 + (((z - Z0) / 256 | 0) + .5) * 256, k = X + ',' + Z; return sets.get(k) || sets.set(k, new Rows(X, Z)).get(k); };
  const vert = (B, x, y, z, n, st, f, c, s) => { B.p.push(x, y, z); B.f.push(...f); B.n.push(n[0] * 127, n[1] * 127, n[2] * 127, st); B.c.push(c >> 16 & 255, c >> 8 & 255, c & 255, s); return B.p.length / 3 - 1; };
  const box = (B, cx, cz, w, d, a, y0, y1, c, s) => { const ca = Math.cos(a), sa = Math.sin(a), q = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, z]) => [cx + (x * ca - z * sa) / 2, cz + (x * sa + z * ca) / 2]); for (let i = 0; i < 4; i++) { const [ax, az] = q[i], [bx, bz] = q[(i + 1) % 4], l = Math.hypot(bx - ax, bz - az), n = [(bz - az) / l, 0, -(bx - ax) / l], v = [[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]].map((p) => vert(B, ...p, n, 9, [0, 0, 1, 1], c, s)); B.d.push(v[0], v[2], v[1], v[0], v[3], v[2]); } const v = q.map((p) => vert(B, p[0], y1, p[1], up, 9 + 16, [0, 0, 0, 0], c, s)); B.d.push(v[0], v[2], v[1], v[0], v[3], v[2]); };
  for (let i = 0; i < bb.length; i += 11) {
    const [, nr, base10, min10, top10, st, roof, colour, roofCol, seed, gnd10] = bb.subarray(i, i + 11), top = top10 / 10, gnd = gnd10 / 10, y0 = Math.min(min10 / 10, base10 / 10 < min10 / 10 - .6 ? 1e9 : base10 / 10 - .5), rings = C.outlines[i / 11];
    const outer = rings[0]; let sx = 0, sz = 0; for (const [x, z] of outer) { sx += x; sz += z; } sx /= outer.length; sz /= outer.length; const B = tile(sx, sz), col = colour || PAL[st][seed % PAL[st].length], H = top - gnd, float = min10 / 10 > base10 / 10 + 2.6;
    const pitched = isPitched(roof, outer.length), eave = eaveOf(top, gnd, roof, outer.length), fronts = C.fronts.get(i / 11); if (fronts) for (const f of fronts.values()) f.colour = col;
    for (const q of rings) { for (let k = 0; k < q.length; k++) {
      const [ax, az] = q[k], [bx, bz] = q[(k + 1) % q.length], l = Math.hypot(bx - ax, bz - az); if (l < .05) continue; const n = [(bz - az) / l, 0, -(bx - ax) / l];
      const foot = q === outer && fronts?.get(k)?.top || y0, a = vert(B, ax, foot, az, n, st, [0, foot - gnd, l, eave - gnd], col, seed), b = vert(B, bx, foot, bz, n, st, [l, foot - gnd, l, eave - gnd], col, seed), c = vert(B, bx, eave, bz, n, st, [l, eave - gnd, l, eave - gnd], col, seed), d = vert(B, ax, eave, az, n, st, [0, eave - gnd, l, eave - gnd], col, seed);
      B.i.push(a, c, b, a, d, c); if (!float && st !== 9) walls.push([ax, az, bx, bz]);
    } }
    // everything that stands out from the walls (dress.js): piers, floor ledges, fins, sills, balconies; and between the shops below
    if (st !== 9 && !float && H > 2.5) { const n = outer.length, P = rows(sx, sz);
      for (let k = 0; k < n; k++) { const [ax, az] = outer[k], [bx, bz] = outer[(k + 1) % n], mx = (ax + bx) / 2, mz = (az + bz) / 2, f = fronts?.get(k); if (C.region?.out(mx, mz) || C.shot?.(mx, mz)) continue;
        dress(P, { ax, az, bx, bz, g: gnd, foot: (f?.top || y0) - gnd, top: eave - gnd, st, colour: col, seed: seed & 255, ends: [turn(outer, k), turn(outer, (k + 1) % n)], hid: (x, z) => C.topAt(x, z) });
        if (f && !f.photo) shopfront(P, f, col, st); } }
    // cornice along the top and a string course above the shops, as real ledges with mitred corners
    const ledge = st === 9 || float ? 0 : [.0, .14, .55, .3, .36, .14, .34][st] || 0, gf = st > 1 && st < 5 ? GF[st] : 0; if (ledge) for (const q of rings) {
      const N = q.map(([ax, az], k) => { const [bx, bz] = q[(k + 1) % q.length], l = Math.hypot(bx - ax, bz - az) || 1; return [(bz - az) / l, -(bx - ax) / l, l]; }), out = (k, d) => { const [ax, az] = N[(k + N.length - 1) % N.length], [bx, bz] = N[k], m = d / Math.max(.5, 1 + ax * bx + az * bz); return [q[k][0] + (ax + bx) * m, q[k][1] + (az + bz) * m]; };
      const strip = (lo, hi, d, id, at) => { for (let k = 0; k < q.length; k++) { const e = (k + 1) % q.length, [nx, nz, l] = N[k], up = at?.(k) || 0, y0 = lo + up, y1 = hi + up; if (l < .4) continue; const A = out(k, d), E = out(e, d), a = q[k], b = q[e], face = (p, n) => { const v = p.map(([x, y, z, u], i) => vert(B, x, y, z, n, 10, [u, y - gnd, n[1] ? -1 : id, i >> 1], col, seed)); B.d.push(v[0], v[2], v[1], v[0], v[3], v[2]); }; face([[A[0], y0, A[1], 0], [E[0], y0, E[1], l], [E[0], y1, E[1], l], [A[0], y1, A[1], 0]], [nx, 0, nz]); face([[A[0], y1, A[1], 0], [E[0], y1, E[1], l], [b[0], y1, b[1], l], [a[0], y1, a[1], 0]], [0, 1, 0]); face([[a[0], y0, a[1], 0], [b[0], y0, b[1], l], [E[0], y0, E[1], l], [A[0], y0, A[1], 0]], [0, -1, 0]); } };
      if (fronts && [...fronts.values()].some((f) => eave - f.top < .68)) strip(eave - .1, eave, .06, 7);      // so low that a cornice would hide the shop's name
      else if (ledge > .2) { strip(eave - .72, eave - .42, ledge * .5, st === 3 ? 3 : 0); strip(eave - .42, eave - .06, ledge, st === 2 && seed & 1 ? 1 : 7); } else strip(eave - .35, eave, ledge, 7); if (gf && H > gf + 4) strip(gnd + gf - .06, gnd + gf + .24, ledge * .55, st === 2 ? [2, 1, 6, 7][seed & 3] : 7, (k) => q === outer && fronts?.has(k) ? fronts.get(k).top - gnd - gf : 0);
    }
    const rc = roofCol || 0x000000, ry = st === 9 || pitched ? eave : top - .9;
    const f = [0, 0, 0, 0];
    if (pitched || roof >= 2) {                                      // hipped, pyramid and dome roofs from the longest axis
      let best = 0, ux = 1, uz = 0; for (let k = 0; k < outer.length; k++) { const [ax, az] = outer[k], [bx, bz] = outer[(k + 1) % outer.length], l = Math.hypot(bx - ax, bz - az); if (l > best) { best = l; ux = (bx - ax) / l; uz = (bz - az) / l; } }
      let lo = 1e9, hi = -1e9, a = 1e9, b = -1e9; for (const [x, z] of outer) { const p = (x - sx) * ux + (z - sz) * uz, q = -(x - sx) * uz + (z - sz) * ux; lo = Math.min(lo, p); hi = Math.max(hi, p); a = Math.min(a, q); b = Math.max(b, q); }
      const half = pitched ? Math.max(0, (hi - lo) / 2 - (b - a) / 2) : 0, mp = (lo + hi) / 2, mq = (a + b) / 2, rise = pitched ? top - eave : Math.min(14, (b - a) * (roof === 3 ? .5 : .8));
      const steps = roof === 3 ? 7 : 1, S = roofCol || (roof === 3 ? 0x6f9a86 : 0);
      for (let k = 0; k < outer.length; k++) { const A = outer[k], E = outer[(k + 1) % outer.length], pr = ([x, z]) => { const p = Math.min(half, Math.max(-half, (x - sx) * ux + (z - sz) * uz - mp)) + mp; return [sx + p * ux - mq * uz, sz + p * uz + mq * ux]; }, a1 = pr(A), e1 = pr(E); let pv = null;
        for (let j = 0; j <= steps; j++) { const t = j / steps, m = roof === 3 ? 1 - Math.cos(t * Math.PI / 2) : t, yy = eave + rise * (roof === 3 ? Math.sin(t * Math.PI / 2) : t), P = [A[0] + (a1[0] - A[0]) * m, yy, A[1] + (a1[1] - A[1]) * m], Q = [E[0] + (e1[0] - E[0]) * m, yy, E[1] + (e1[1] - E[1]) * m]; if (pv) { const [p0, q0] = pv, e = [q0[0] - p0[0], 0, q0[2] - p0[2]], g = [P[0] - p0[0] + 1e-5, P[1] - p0[1], P[2] - p0[2]]; let n = [e[2] * g[1] - 0, e[0] * g[2] * -1 + e[2] * g[0] * 1, -e[0] * g[1]]; n[1] = Math.abs(n[1]) + 1e-4; const l = Math.hypot(...n); n = n.map((v) => v / l); const v = [p0, q0, Q, P].map((w) => vert(B, ...w, n, st + 16, [0, 0, 1, 0], S, seed)); B.i.push(v[0], v[2], v[1], v[0], v[3], v[2]); } pv = [P, Q]; } }
    } else {
      const flat = rings.map((q) => q.map(([x, z]) => new THREE.Vector2(x, z))), tri = THREE.ShapeUtils.triangulateShape(flat[0], flat.slice(1)), v0 = B.p.length / 3; for (const q of rings) for (const [x, z] of q) vert(B, x, ry, z, up, st + 16, f, rc, seed); for (const [a, b, c] of tri) B.i.push(v0 + a, v0 + c, v0 + b);
      if (H > 24 && st !== 9 && nr === 1) {                             // lift overruns, chillers and masts, thrown Poisson-style inside the outline
        let a = 0; for (let k = 0; k < outer.length; k++) { const [x, z] = outer[k], [x2, z2] = outer[(k + 1) % outer.length]; a += x * z2 - x2 * z; } a = Math.abs(a) / 2; const ang = Math.atan2(outer[1][1] - outer[0][1], outer[1][0] - outer[0][0]), put = [], want = Math.min(7, 1 + a / 260), sc = Math.sqrt(a);
        for (let t = 0; t < 40 && put.length < want; t++) { const x = sx + (R() - .5) * sc * 1.1, z = sz + (R() - .5) * sc * 1.1, big = put.length === 0, w = big ? sc * .4 : 2 + R() * 5, d = big ? sc * .3 : 2 + R() * 4, rad = Math.max(w, d) * .6; if (!inside(outer, x, z) || put.some((p) => Math.hypot(p[0] - x, p[1] - z) < p[2] + rad)) continue; if (![[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([i, j]) => inside(outer, x + i * rad * .8, z + j * rad * .8))) continue; put.push([x, z, rad]); box(B, x, z, w, d, ang, ry, ry + (big ? 3.4 + R() * 3 : 1.4 + R() * 1.8), big ? 0x9a978f : 0x8a8f92, seed); }
        if (H > 110 && put.length) box(B, put[0][0], put[0][1], .35, .35, 0, ry, top + 9 + R() * 14, 0xd0d0d0, seed);
      }
    }
  }
  for (const B of tiles.values()) {
    // 24 bytes a corner instead of 36: centimetres from the tile's middle, façade sizes in 1/64 m
    const g = new THREE.BufferGeometry(), at = (n, a, s, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, s, norm)), n = B.p.length / 3, P = new Int16Array(n * 4), idx = B.i.concat(B.d); for (let i = 0; i < n; i++) { P[i * 4] = (B.p[i * 3] - B.x) * 100; P[i * 4 + 1] = B.p[i * 3 + 1] * 100; P[i * 4 + 2] = (B.p[i * 3 + 2] - B.z) * 100; }
    at('position', P, 4); at('fac', Int16Array.from(B.f, (v) => v * 64), 4); at('nst', new Int8Array(B.n), 4); at('col', new Uint8Array(B.c), 4, true); g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.userData.main = B.i.length; m.scale.setScalar(.01); m.position.set(B.x, 0, B.z); m.updateMatrix(); m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m);
  }
  C.dressing = [...sets].map(([k, r]) => ['core' + k, r.pack()]); if (!C.region) group.add(tower(farRows(C))); return group;
}
// piers between the shops and a moulding over each name board
function shopfront(P, f, col, st) {
  const at = (kit, a, b, y0, y1, d, c, m, e) => { if (b - a > .02 && y1 - y0 > .02) P.put(kit, f.ax + f.dx * (a + b) / 2, y0, f.az + f.dz * (a + b) / 2, f.dx, f.dz, b - a, y1 - y0, d, c, m, e); }, m = st === 2 ? MAT.STONE : st === 3 ? MAT.BRICK : st === 1 ? MAT.CONCRETE : MAT.PAINT, c = tone(col, 1.02);
  f.units.forEach((u, i) => { const [h, b] = head(u, f, f.awn), e = u.a + u.w; at(KIT.BAR, Math.max(0, u.a - .15), u.a + .15, u.foot + .3, f.top, .1, c, m); if (i === f.units.length - 1) at(KIT.BAR, e - .15, e, u.foot + .3, f.top, .1, c, m); if (b) { const y = u.y + h + .05; at(KIT.BAR, u.a + .15, e - .15, y + b, Math.min(y + b + .1, f.top), .16, 0x2c2e30, MAT.PAINT); at(KIT.BAR, u.a + .15, e - .15, y - .06, y, .09, 0x2c2e30, MAT.PAINT); } });
  at(KIT.BAR, 0, f.l, f.top - .1, f.top + .06, .13, c, m);
}
export function inside(q, x, z) { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const [xi, zi] = q[i], [xj, zj] = q[j]; if (zi > z !== zj > z && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; }

// the suburbs around the CBD: one instanced box per building
export const farRows = (C) => { const f = C.A.far, [WX, WZ] = C.wide; return Array.from({ length: f.length / 7 }, (_, i) => { const o = i * 7; return [f[o] / 5 + WX, f[o + 1] / 5 + WZ, f[o + 2] / 10, f[o + 3] / 10, f[o + 4] / 1000, f[o + 5] / 10, f[o + 6] / 10]; }); };
// rows of [x, z, width, depth, turn, height, ground]. hide: a map of the places where the real thing stands (region.js)
export function tower(rows, hide) {
  const n = rows.length, g = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), R = rng(3); g.setIndex([...g.index.array].filter((_, i) => (i / 6 | 0) !== 3));
  const m = new THREE.InstancedMesh(g, material(hide ? 'towers' : 'skyline', { roughness: .85 }, { uniforms: hide, vpars: (hide ? 'uniform sampler2D tMask; uniform vec4 wr; ' : '') + 'varying vec3 vP; flat varying float vId; varying vec3 vNo;', vertex: { project_vertex: 'vec4 wp = instanceMatrix*vec4(transformed, 1.); vP = wp.xyz; vId = fract(float(gl_InstanceID)*.6180339); vNo = normal;' + (hide ? ' if(texture2D(tMask, (instanceMatrix[3].xz - wr.xy)*wr.zw).r > .5) gl_Position = vec4(0., 0., 2., 1.);' : '') },
    fragment: { clipping_planes_pars_fragment: 'varying vec3 vP; flat varying float vId; varying vec3 vNo;', map_fragment: `
      vec3 k = vColor.rgb; float px = length(fwidth(vP)); float hz = dot(vP.xz, vec2(.7,.71)); vec2 q = vec2(hz/2.9, vP.y/3.2), f = abs(fract(q) - .5); float win = step(f.x, .3)*step(f.y, .27)*step(abs(vNo.y), .5), lod = smoothstep(.5, 1.6, px); win = mix(win, .3*step(abs(vNo.y), .5), lod);
      vec4 n = texture2D(cNoise, vP.xz/60.); if(vNo.y > .5) k = mix(vec3(.23,.22,.21), vec3(.30,.13,.08), step(.45, vId)*step(vP.y, 1e4))*(.7 + .5*n.r); diffuseColor.rgb = mix(k, vec3(.03,.035,.04), win*.85); float on = win*cNight*step(.55, h21(floor(q) + vId*50.)); totalEmissiveRadiance += on*vec3(1.,.72,.42)*.4;`, roughnessmap_fragment: 'roughnessFactor = mix(.85, .2, win*(1.-lod));', color_fragment: 'diffuseColor.rgb = diffuseColor.rgb;' } }), n), M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), c = new THREE.Color(), pal = [0xc9bba4, 0xb8a68c, 0x9c6b52, 0xd6cdbd, 0xa89f94, 0x8a5a44, 0xbfc0bc];
  for (let i = 0; i < n; i++) { const [x, z, w, d, a, h, y] = rows[i]; M.compose(new THREE.Vector3(x, y - 2, z), q.setFromAxisAngle(Y, a), new THREE.Vector3(w, h + 2, d)); m.setMatrixAt(i, M); m.setColorAt(i, c.setHex(pal[R() * 7 | 0])); }
  m.frustumCulled = false; return m;
}
