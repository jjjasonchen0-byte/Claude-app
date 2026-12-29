import * as THREE from 'three';
import { material } from './gpu.js';
import { SEEN } from './buildings.js';
// The ground floor of every wall that faces a street, as tools/fronts.py found it: real shops in their real order, lobbies, arcades, garage doors.
// Each unit is one rectangle with its own floor level, so shops step down a hill as they do in the street; what is in it is worked out per pixel, with things standing at real distances behind the glass.
const PARS = /* glsl */`
varying vec3 vW; varying vec4 vF; flat varying vec4 vC, vK, vG; flat varying vec3 vNw; flat varying vec2 vS;
float sSun = 1.; vec3 gGlass = vec3(0.); float gG = 0.;
float px1(float a, float b, float x, float w){ return clamp((min(x-a, b-x))/w + .5, 0., 1.); }
float bx(vec2 p, vec2 c, vec2 h, float e){ vec2 d = h - abs(p - c); return clamp(min(d.x, d.y)/e + .5, 0., 1.); }
float dot2(vec2 p, vec2 c, float r, float e){ return clamp((r - length(p - c))/e + .5, 0., 1.); }
vec3 dye(float k){ return k < .16 ? vec3(.03) : k < .3 ? vec3(.62,.60,.56) : k < .42 ? vec3(.05,.08,.17) : k < .54 ? vec3(.42,.33,.22) : k < .64 ? vec3(.34,.10,.06) : k < .74 ? vec3(.12,.15,.08) : k < .86 ? vec3(.22,.23,.25) : vec3(.52,.24,.26); }
vec3 pack(float k){ return k < .2 ? vec3(.58,.08,.06) : k < .36 ? vec3(.62,.46,.06) : k < .5 ? vec3(.06,.22,.45) : k < .64 ? vec3(.10,.34,.14) : k < .8 ? vec3(.66,.64,.60) : k < .9 ? vec3(.55,.24,.05) : vec3(.10,.10,.11); }
#define PUT(ink, on) { float A = clamp(on, 0., 1.); o = vec4(mix(o.rgb, ink, A), max(o.a, A)); }
// what stands in the shop on an upright sheet some way behind the glass: colour and how solid. q: metres along the front and above the floor, e: size of a pixel there
vec4 thing(int kd, int layer, vec2 q, float e, float us, float W, float dx, vec3 sg){
  vec4 o = vec4(0.); if(q.y < 0. || q.x < .1 || q.x > W - .1) return o; float gap = step(.75, abs(q.x - dx));
  if(kd == 1 && us < .62){
    if(layer == 0){ float s = 1.05, i = floor(q.x/s), h = h21(vec2(i, us*91.)); vec2 p = vec2(q.x - (i + .5)*s - (h - .5)*.3, q.y - .16); if(h > .3 && gap > .5){ vec3 a = dye(fract(h*7.3)), b = dye(fract(h*17.9)); float sk = step(.72, fract(h*5.1));
        PUT(b, bx(p, vec2(-.075, .48), vec2(.058, .46), e)) PUT(b, bx(p, vec2(.075, .48), vec2(.058, .46), e)) PUT(b, sk*bx(p, vec2(0., .72), vec2(.17 + .1*(.95 - p.y), .26), e)) PUT(a, bx(p, vec2(0., 1.18), vec2(.13 + .16*clamp(p.y - 1., 0., .32), .29), e)) PUT(a*.9, bx(vec2(abs(p.x), p.y), vec2(.215, 1.13), vec2(.042, .3), e)) PUT(vec3(.55,.52,.48), dot2(vec2(p.x, (p.y - 1.62)*.8), vec2(0.), .092, e)) PUT(vec3(.55,.52,.48), bx(p, vec2(0., 1.5), vec2(.04, .06), e)) }
      PUT(vec3(.42,.40,.37), gap*bx(q, vec2(W*.5, .08), vec2(W*.5, .08), e)) }
    else { float s = 1.9, i = floor(q.x/s), h = h21(vec2(i, us*37.)); vec2 p = vec2(q.x - (i + .5)*s, q.y); if(h > .25){ float g = floor(p.x/.055), k = h21(vec2(g, i + us*7.)), l = .62 + .3*h21(vec2(g*.5, i)); PUT(mix(dye(fract(h*3. + floor(g/6.)*.37)), dye(k), .3)*(.6 + .5*k), px1(-.7, .7, p.x, e)*px1(1.46 - l, 1.46, p.y, e)) PUT(vec3(.35), bx(p, vec2(0., 1.5), vec2(.78, .014), e)) PUT(vec3(.3), bx(vec2(abs(p.x), p.y), vec2(.76, .75), vec2(.013, .75), e)) } }
  } else if(kd == 1 || kd == 11 || kd == 5){
    if(layer == 1){ float s = 2.3, i = floor(q.x/s), h = h21(vec2(i, us*53.)); vec2 p = vec2(q.x - (i + .5)*s, q.y); if(h > .2){ vec3 top = kd == 5 ? sg : mix(vec3(.55,.42,.28), vec3(.62), step(.5, us)); PUT(top, bx(p, vec2(0., .9), vec2(.85, .035), e)) PUT(top*.55, bx(p, vec2(0., .44), vec2(.75, .43), e)) float g = floor(p.x/.24); if(h21(vec2(g, i + us)) > .35) PUT(pack(h21(vec2(g, i*3. + us)))*.8, bx(vec2(fract(p.x/.24) - .5, p.y), vec2(0., 1.02), vec2(.36, .09 + .05*h), e*3.)*step(abs(p.x), .72)) if(kd == 5) PUT(vec3(.10,.16,.24), bx(p, vec2(.2, 1.17), vec2(.26, .17), e)) } }
  } else if(kd == 2 || kd == 16){
    if(layer == 0){ float s = 1.65, i = floor(q.x/s); vec2 p = vec2(q.x - (i + .5)*s, q.y); if(gap > .5){ vec3 wd = us < .5 ? vec3(.26,.15,.08) : vec3(.10,.10,.11), ch = kd == 16 ? sg*.7 : us < .33 ? vec3(.05) : us < .66 ? vec3(.24,.13,.07) : vec3(.5,.48,.44); PUT(vec3(.05), bx(p, vec2(0., .37), vec2(.022, .36), e)) PUT(vec3(.05), bx(p, vec2(0., .02), vec2(.2, .015), e)) PUT(wd*1.6, bx(p, vec2(0., .745), vec2(.33, .016), e)) vec2 a = vec2(abs(p.x), p.y); PUT(ch, bx(a, vec2(.56, .45), vec2(.17, .016), e)) PUT(ch, bx(a, vec2(.725, .66), vec2(.014, .2), e)) PUT(ch, bx(a, vec2(.41, .22), vec2(.011, .22), e)) PUT(ch, bx(a, vec2(.71, .22), vec2(.011, .22), e)) PUT(vec3(.7), bx(p, vec2(.12, .8), vec2(.035, .04), e)) } }
    else { PUT(kd == 16 ? mix(sg, vec3(.6), .3) : us < .5 ? vec3(.24,.14,.08) : vec3(.42,.42,.40), px1(-1., W*.8, q.x, e)*px1(0., 1.04, q.y, e)*(.75 + .25*step(.05, fract(q.x/.5)))) PUT(vec3(.5), px1(-1., W*.8, q.x, e)*px1(1.02, 1.08, q.y, e))
      float g = floor(q.x/.16), k = h21(vec2(g, floor(q.y/.14) + us*9.)); PUT(mix(vec3(1.1,.9,.6), vec3(.45,.24,.09)*1.6, step(.4, k)), px1(.4, min(2.6, W*.6), q.x, e)*px1(1.1, 1.4, q.y, e)) PUT(vec3(.32), bx(q, vec2(W*.68, 1.28), vec2(.36, .2), e)) PUT(vec3(.02), bx(q, vec2(W*.68, 1.2), vec2(.28, .06), e)) }
  } else if(kd == 3){
    if(layer == 1){ PUT(vec3(.17,.08,.035)*(.7 + .4*step(.06, fract(q.x/.6))), px1(0., 1.08, q.y, e)) PUT(vec3(.30,.16,.07), px1(1.06, 1.13, q.y, e)) float i = floor(q.x/.9), x = q.x - (i + .5)*.9; PUT(vec3(.6,.5,.25), bx(vec2(x, q.y), vec2(0., 1.3), vec2(.016, .17), e)) PUT(pack(h11(i + us*9.)), bx(vec2(x, q.y), vec2(0., 1.52), vec2(.03, .07), e)) }
    else { float s = 1.4, i = floor(q.x/s); vec2 p = vec2(q.x - (i + .5)*s, q.y); if(h21(vec2(i, us*71.)) > .3){ PUT(vec3(.13,.065,.03), bx(p, vec2(0., 1.05), vec2(.3, .02), e)) PUT(vec3(.05), bx(p, vec2(0., .52), vec2(.025, .52), e)) vec2 a = vec2(abs(p.x), p.y); PUT(vec3(.12,.06,.03), bx(a, vec2(.5, .74), vec2(.16, .025), e)) PUT(vec3(.12,.06,.03), bx(vec2(abs(a.x - .5), p.y), vec2(.13, .36), vec2(.014, .37), e)) } }
  } else if(kd == 4){ float hgt = layer == 0 ? 1.35 : 1.95, row = floor(q.y/.34), i = floor(q.x/(.075 + .05*h11(row + us*7.))), k = h21(vec2(i, row + us*31.)), g = h21(vec2(floor(q.x/.42), row + us*13.)); float aisle = layer == 0 ? step(.55, abs(fract(q.x/3.4 + us) - .5)*3.4) : 1.;
      if(q.y < hgt && aisle > .5 && gap > .5){ float f = fract(q.y/.34); vec3 c = pack(fract(g + .12*k))*(.75 + .5*k); c = mix(vec3(.05), c, step(f, .55 + .3*g)); c = mix(c, vec3(.72,.70,.62), step(f, .1)); PUT(c, px1(-1., hgt, q.y, e)) }
  } else if(kd == 6 || kd == 8){
    if(layer == 1){ float x = q.x - clamp(dx + 1.6, 2.6, max(2.6, W - 2.6)); vec3 c = kd == 8 ? vec3(.22,.12,.06) : us < .5 ? vec3(.62,.60,.56) : vec3(.12,.11,.10); PUT(c*(.8 + .3*step(.04, fract(x/.8))), px1(-1.7, 1.7, x, e)*px1(0., 1.08, q.y, e)) PUT(c*1.5 + .06, px1(-1.75, 1.75, x, e)*px1(1.08, 1.13, q.y, e)) PUT(vec3(.02), bx(vec2(abs(x), q.y), vec2(.7, 1.3), vec2(.24, .16), e)) }
    else { float s = 5.2, i = floor(q.x/s), h = h21(vec2(i, us*17.)); vec2 p = vec2(q.x - (i + .5)*s, q.y); if(h > .45 && gap > .5){ vec3 c = kd == 8 ? vec3(.30,.16,.10) : dye(fract(h*9.)); PUT(c, bx(p, vec2(0., .3), vec2(.95, .14), e)) PUT(c*.85, bx(p, vec2(0., .56), vec2(.95, .2), e)) PUT(c*.7, bx(vec2(abs(p.x), p.y), vec2(.95, .4), vec2(.09, .24), e)) } else if(h > .18){ PUT(vec3(.5,.48,.45), bx(p, vec2(0., .25), vec2(.2 + .1*(p.y - .25), .25), e)) float l = texture2D(cNoise, q*.9 + h).r; PUT(vec3(.05,.13,.04)*(.5 + l), dot2(p, vec2(0., 1.15), .5 + .5*l - .1, e*2.)*step(.45, l + .2)) } }
  } else if(kd == 7){ float s = 1.45, i = floor(q.x/s); vec2 p = vec2(q.x - (i + .5)*s, q.y);
    if(layer == 1){ PUT(vec3(.9,.86,.8)*1.3, bx(p, vec2(0., 1.45), vec2(.42, .62), e)) PUT(vec3(.16,.19,.22), bx(p, vec2(0., 1.45), vec2(.36, .56), e)) PUT(vec3(.5,.45,.4), bx(p, vec2(0., .8), vec2(.5, .03), e)) }
    else if(gap > .5){ PUT(vec3(.03), bx(p, vec2(0., .52), vec2(.27, .07), e)) PUT(vec3(.03), bx(p, vec2(0., .82), vec2(.23, .3), e)) PUT(vec3(.55), bx(p, vec2(0., .24), vec2(.03, .22), e)) PUT(vec3(.55), bx(p, vec2(0., .02), vec2(.24, .02), e)) }
  } else if(kd == 9){ if(layer == 0){ float s = .42, i = floor(q.x/s), h = h21(vec2(i, us*61.)); vec2 p = vec2(q.x - (i + .5)*s, q.y - .95); PUT(sg*.12 + vec3(.015,.012,.02), px1(-.3, .95, p.y, e)) PUT(vec3(.55,.53,.5), bx(p, vec2(0., -.15), vec2(9., .02), e)) if(h > .2){ float t = p.y; PUT(vec3(.03,.03,.04) + step(.6, h)*.45, step(-.13, t)*step(t, .22)*clamp((.15 - .28*t*step(.0, t) - abs(p.x))/e + .5, 0., 1.)) float r = abs(length(p - vec2(0., .1)) - .085); PUT(mix(vec3(1.6,1.25,.5), vec3(1.5), step(.5, fract(h*7.))), clamp((.012 - r)/e + .5, 0., 1.)*step(p.y, .1)) } }
  } else if(kd == 10){ if(layer == 0){ float i = floor(q.x/.3), h = h21(vec2(i, us*67.)); vec2 p = vec2(q.x - (i + .5)*.3, q.y - .5); PUT(vec3(.32,.20,.11), px1(-.6, 0., p.y, e)) if(h > .15) PUT(pack(fract(h*5.3))*.9, bx(p, vec2(0., .16), vec2(.095 + .02*h, .15), e)) if(h > .15) PUT(vec3(.7), bx(p, vec2(0., .2), vec2(.06, .02), e)) }
    else { float i = floor(q.x/1.5); vec2 p = vec2(q.x - (i + .5)*1.5, q.y); float r = floor(q.y/.3), g = floor(q.x/.045), k = h21(vec2(g, r + us*9.)); PUT(mix(vec3(.05), pack(k)*.7, step(fract(q.y/.3), .62 + .3*k)), px1(-.62, .62, p.x, e)*px1(0., 1.5, q.y, e)) } }
  return o;
}
// the room itself behind the front, with the things in it. o: point on the glass, d: ray (along the wall, up, inwards)
vec3 inside(int kd, vec2 at, vec3 d, float W, float H, float us, float dx, vec3 sg, float day, float e){
  float deep = kd == 6 ? 11. : kd == 8 ? 9. : kd == 14 ? 26. : kd == 12 ? 14. : 6.5; vec3 k = vec3(us, fract(us*17.3), fract(us*41.7));
  vec3 t = vec3((d.x > 0. ? W - at.x : -at.x)/(abs(d.x) < 1e-4 ? 1e-4 : d.x), (d.y > 0. ? H - at.y : -at.y)/(abs(d.y) < 1e-4 ? 1e-4 : d.y), deep/max(d.z, 1e-3));
  float m = max(min(min(t.x, t.y), t.z), 0.); vec3 p = vec3(at, 0.) + d*m, c; float lamp = 0., ex = e*(1. + m*.12);
  vec3 tint = kd == 4 || kd == 11 || kd == 5 ? vec3(.93,.98,1.) : kd == 3 || kd == 8 ? vec3(1.,.70,.40) : kd == 2 ? vec3(1.,.80,.56) : mix(vec3(1.,.86,.68), vec3(.97,.98,1.), step(.5, k.y));
  float lit = kd == 4 || kd == 16 ? 1.25 : kd == 3 ? .5 : kd == 2 ? .7 : kd == 12 ? .16 : kd == 6 ? .6 : 1., on = cNight > .3 ? step(kd == 6 || kd == 8 || kd == 14 || kd == 4 || kd == 3 ? .0 : .22, k.z) + .12 : 1.;
  vec3 wall = kd == 3 ? vec3(.20,.12,.07) : kd == 4 ? vec3(.66) : kd == 6 ? mix(vec3(.55,.50,.43), vec3(.30,.27,.24), step(.5, k.x)) : kd == 8 ? vec3(.34,.23,.14) : kd == 2 ? (k.x < .3 ? vec3(.36,.17,.12) : k.x < .6 ? vec3(.58,.55,.50) : vec3(.12,.17,.15)) : kd == 12 ? vec3(.34) : mix(vec3(.62,.60,.57), vec3(.40,.38,.36), step(.6, k.y));
  if(m == t.y && d.y > 0.){ c = kd == 3 || kd == 2 && k.y < .4 ? vec3(.10) : vec3(.55); vec2 g = kd == 6 || kd == 8 ? vec2(2.2) : kd == 4 || kd == 12 ? vec2(1.8, 2.4) : vec2(1.5), q = fract(p.xz/g) - .5; lamp = kd == 4 || kd == 12 || kd == 11 ? step(abs(q.x), .3)*step(abs(q.y), .06) : 1. - smoothstep(.05, .075, length(q)); }
  else if(m == t.y){ vec2 g = p.xz/(kd == 14 || kd == 3 ? .5 : 1.2); float j = step(.03, min(fract(g.x), fract(g.y))); c = kd == 2 || kd == 3 || kd == 10 ? vec3(.20,.12,.07)*(.7 + .5*h11(floor(p.x/.12))) : kd == 14 ? mix(vec3(.10,.08,.07), vec3(.5,.45,.37), mod(floor(g.x) + floor(g.y), 2.)) : kd == 6 || kd == 8 ? mix(vec3(.42,.40,.37), vec3(.14,.13,.13), step(.6, k.z))*(.85 + .15*j) : vec3(.30,.29,.28)*(.85 + .15*j); }
  else { c = wall; vec2 q = m == t.z ? p.xy : p.zy; float back = m == t.z ? 1. : 0., fx = max(length(fwidth(q)), .003);
    if(kd == 14){ float b = floor(q.x/3.6), x = fract(q.x/3.6); if(back < .5){ if(q.y < 2.6 && x > .06 && x < .94) { vec2 g = vec2(floor(q.x/.3), floor(q.y/.5)); float v = h21(g + b*7. + us*9.), f = fract(q.y/.5); c = q.y < .45 ? vec3(.10,.08,.06) : mix(vec3(.34,.29,.23), pack(v)*.75, step(f, .3 + .4*v)*step(.12, fract(q.x/.3))*step(.35, v)); c = mix(c, vec3(.05), step(abs(x - .5), .012)); } else if(q.y > 2.7 && q.y < 3.05 && x > .1 && x < .9) c = pack(h11(b*3. + us*7.)); else c = vec3(.5,.44,.35); } else c = vec3(1.2,1.15,1.05); }
    else if(kd == 6 || kd == 8){ vec2 g = fract(q/vec2(1.6, .9)); c *= .8 + .2*step(.012, min(g.x, g.y)); float x = abs(fract(q.x/3.2) - .5)*3.2; if(back > .5 && q.y < 2.3 && x < .62) c = vec3(.36,.36,.37)*(.7 + .5*step(.012, x))*(.9 + .2*sin(q.y*2.)); else if(back > .5 && kd == 8 && abs(q.y - 1.8) < .5 && x > 1.1) c = dye(k.z)*.8 + .1; }
    else if(kd == 3 || kd == 2 && back > .5 && k.x < .55){ float r = floor(q.y/.42), i = floor(q.x/.1), h = h21(vec2(i, r + us*3.)), f = fract(q.y/.42); if(q.y > 1.25 && q.y < 2.5){ c = kd == 3 ? vec3(1.1,.62,.22) : vec3(.16,.12,.09); vec3 b = h < .4 ? vec3(.20,.10,.03) : h < .65 ? vec3(.05,.14,.05) : h < .85 ? vec3(.55,.50,.42) : vec3(.35,.05,.03); float w = f < .5 ? .36 : .15; c = mix(c, b, step(abs(fract(q.x/.1) - .5), w)*step(f, .55 + .25*h)*step(fx, .06)); c = mix(c, vec3(.12,.07,.04), step(f, .06)); } }
    else if((kd == 2 || kd == 16) && back > .5){ if(q.y > 1.75 && q.y < 2.65){ float i = floor(q.x/1.15), x = fract(q.x/1.15); if(x > .04 && x < .96){ float l = step(.35, fract(q.y/.115))*step(h21(vec2(floor(q.x/.09), floor(q.y/.115) + us)), .62)*step(.1, x)*step(x, .85)*step(fx, .05); c = kd == 16 ? mix(vec3(1.25,1.2,1.1), pack(h11(i + us*5.))*1.5, step(x, .42)*step(2.05, q.y)) : vec3(.03); c = mix(c, kd == 16 ? vec3(.1) : vec3(.62), l*(kd == 16 ? step(q.y, 2.) : 1.)); } } }
    else if(back < .5 && (kd == 2 || kd == 16 || kd == 7 || kd == 9 || kd == 11)){ // side walls: panelling or tiles up to the waist, framed prints above
      float i = floor(q.x/1.5), x = abs(fract(q.x/1.5) - .5)*1.5, h = h11(i + us*37.); c = q.y < 1.05 ? (kd == 16 ? mix(sg, vec3(.6), .5) : mix(wall, vec3(.16,.09,.05), kd == 2 ? .75 : .15))*(.8 + .2*step(.04, fract(q.x/.3))) : wall; if(h > .35 && x < .36 && abs(q.y - 1.72) < .3) c = x < .32 && abs(q.y - 1.72) < .26 ? dye(fract(h*9.))*.8 + .08 : vec3(.04); }
    else if(kd == 4){ float r = floor(q.y/.36), i = floor(q.x/.1), g = h21(vec2(floor(q.x/.7), r + us*3.)), f = fract(q.y/.36); if(q.y < 2.15){ c = mix(vec3(.75,.85,.95), pack(fract(g + .15*h21(vec2(i, r)))), step(f, .72)*step(.12, f)); c *= back > .5 ? 1.15 : .9; c = mix(c, vec3(.12), step(abs(fract(q.x/.7) - .5), .5)*step(.47, abs(fract(q.x/.7) - .5))); } }
    else if(kd == 5){ if(q.y < 2.5 && back > .5) c = sg*(.8 + .2*step(.01, fract(q.x/1.2))); if(back > .5 && abs(q.y - 1.75) < .3 && abs(fract(q.x/2.4) - .5) < .22) c = vec3(.9); }
    else if(kd == 12){ c *= .75; if(q.y < 1. && back < .5) c = mix(vec3(.55,.42,.03), vec3(.04), step(.5, fract((q.x + q.y)/.5)))*.7; }
    else { float r = floor(q.y/.42), g = h21(vec2(floor(q.x/.5), r + us*21.)), f = fract(q.y/.42); if(q.y > .4 && q.y < 2.1){ vec3 s = kd == 10 ? pack(h21(vec2(floor(q.x/.045), r + us)))*.7 : g > .3 ? dye(fract(g*7.))*(.8 + .4*step(.5, fract(f*4.))) : wall*.6; c = mix(wall*.45, s, step(f, kd == 10 ? .8 : .55)*step(.08, abs(fract(q.x/.5) - .02))); c = mix(c, wall*1.1, step(.92, f)); } else if(q.y > 2.25 && q.y < 2.75 && back > .5 && abs(q.x - W*.5) < min(1.6, W*.3)) c = mix(sg, vec3(.8), .15); } }
  // nearest thing first: a sheet close to the glass, then one further in
  float hit = m;
  if(kd != 12 && kd != 14) for(int i = 1; i >= 0; i--){ float z = i == 0 ? (kd == 9 ? .32 : kd == 10 ? .3 : kd == 1 ? .6 : kd == 4 ? 1.1 : kd == 6 || kd == 8 ? 2.6 : 1.05) : (kd == 6 ? 7.4 : kd == 8 ? 6. : kd == 7 ? 2.5 : 3.1), s = z/max(d.z, 1e-3); if(s < m){ vec4 o = thing(kd, i, at + d.xy*s, e*(1. + s*.12) + .001, us, W, dx, sg); c = mix(c, o.rgb, o.a); hit = mix(hit, s, o.a); lamp *= 1. - o.a; } }
  if(kd == 2 || kd == 3){ float s = 2./max(d.z, 1e-3); if(s < hit){ vec2 q = at + d.xy*s; float g = 1.3, x = q.x - (floor(q.x/g) + .5)*g, l = dot2(vec2(x, q.y), vec2(0., 2.12), .1, ex); c = mix(c, tint*2., l*on); c = mix(c, vec3(.03), bx(vec2(x, q.y), vec2(0., 2.6), vec2(.006, .42), ex)*(1. - l)); } }
  float z = clamp(hit*d.z/deep, 0., 1.); vec3 light = cSkyCol*day*exp(-hit*d.z*.42)*.9 + cSunCol*day*.014*exp(-hit*d.z*.5) + on*lit*tint*.72*(1. - .3*z)*mix(1., .75, smoothstep(.1, .5, cSkyCol.g)); return c*light + lamp*on*lit*tint*1.3;
}
`;
const MAP = /* glsl */`
  int kd = int(vS.x + .5); bool goods = kd == 17; if(goods) kd = 1; int st = int(vK.y + .5); float sd = vS.y, us = goods ? .62 + vK.w/255.*.38 : kd == 1 ? vK.w/255.*.62 : vK.w/255., awn = vK.z, W = vF.z, Ht = vF.w, dx = vK.x > 254.5 ? -9. : vK.x/254.*W; vec2 P = vF.xy; vec3 sg = pow(vG.rgb, vec3(2.2));
  vec3 N0 = vNw, T = vec3(-N0.z, 0., N0.x), base = pow(max(vC.rgb, 0.), vec3(2.2)), alb; float rough = .85, metal = 0., ao = 1.; vec2 tilt = vec2(0.); vec3 emit = vec3(0.);
  float pxm = max(length(dFdx(vW)), length(dFdy(vW))), near = 1. - smoothstep(.015, .09, pxm); vec2 fw = fwidth(P) + 1e-4;
  vec3 D = normalize(vW - cameraPosition), r = vec3(dot(D, T), D.y, max(-dot(D, N0), .02)), su = vec3(dot(cSunDir, T), cSunDir.y, dot(cSunDir, N0));
  if(st == 2 || st == 3) base = mix(vec3(dot(base, vec3(.3,.6,.1))), base, st == 2 ? .62 : .74);
  bool trade = kd == 1 || kd == 2 || kd == 3 || kd == 4 || kd == 5 || kd == 7 || kd == 9 || kd == 10 || kd == 11 || kd == 16, solidW = kd == 0 || kd == 13 || kd == 15;
  // --- the wall between and around the openings
  float al = dot(vW, T); bool clad = st == 0 || st == 1 && fract(sd*29.3) < .5 || P.y < 3.55 && (trade && fract(us*31.7) > .72 || kd == 9), ash = !clad && st == 2, red = !clad && st == 3;
  vec4 big = texture2D(cNoise, vec2(al, vW.y)/23.);
  #ifdef PHOTO
  vec2 sk = clad ? vec2(2., 1.1) : ash ? vec2(3., 3.) : red ? vec2(5., 1.15) : st == 1 ? vec2(11., 1.8) : vec2(6., 2.); vec4 sn = photo(sk.x, vec2(al, -vW.y)/sk.y); sn.g = 1. - sn.g; sn.b = .55;
  #else
  vec4 sn = texture2D(cStone, vec2(al, vW.y)/1.9);
  #endif
  if(clad){ base = P.y > 3.55 && trade ? base*.8 : kd == 9 ? vec3(.035) : trade ? mix(sg, vec3(.05), step(.86, fract(us*31.7))) : fract(sd*7.31) < .4 ? vec3(.06,.058,.06) : fract(sd*7.31) < .7 ? vec3(.42,.39,.35) : vec3(.20,.18,.165); vec2 g = vec2(al, vW.y)/vec2(1.2, .75), e = min(fract(g), 1. - fract(g))*vec2(1.2, .75); alb = base*(.85 + .3*sn.b)*(1. - .5*(1. - smoothstep(.002, .005 + pxm, min(e.x, e.y)))*clamp(.012/pxm, 0., 1.)); rough = trade ? .5 : .24; tilt = (sn.rg - .5)*.15*near; }
  else { alb = base*(.72 + .5*sn.b)*(.85 + .28*big.r); tilt = (sn.rg - .5)*(ash || red ? 1.4 : .9)*near; }
  #ifdef PHOTO
  alb *= gTint; if(!clad) rough = clamp(rough*gRgh, .35, 1.);
  #endif
  if(st == 0 && P.y > 3.55){ alb = base*.12 + .012; rough = .09; gCoat = .14; tilt = (texture2D(cNoise, vec2(al, vW.y)/19.).rg - .5)*.006; }      // dark glass between the shops and the tower's first floor
  alb *= mix(.72, 1., smoothstep(-.1, 1.6, P.y + big.g*1.2));
  // --- the openings: bay, margins, head, sill, how deep the glass sits
  float bay = kd == 0 ? 5. : kd == 6 || kd == 8 ? 6.2 : kd == 15 ? 3.9 : kd == 13 ? 3.3 : kd == 3 ? 2.7 : 8.6, n = max(1., floor(W/bay + .5)), w = W/n, ix = floor(clamp(P.x/w, 0., n - .001)); vec2 c = vec2(P.x - ix*w, P.y); float bh = h21(vec2(ix, us*83.)), dc = dx - ix*w; bool dr = dx > -1. && dc >= 0. && dc < w;
  float edge = st == 0 || clad ? .16 : st == 2 ? .4 : .26, sill = .1, hd = awn > .5 ? 2.66 : 2.95, dep = .17, dw = 1.7, step_ = 1.65, fas = trade ? .46 : 0., frost = 0.; vec3 fr0 = us < .45 ? vec3(.025) : us < .7 ? vec3(.36,.36,.37) : vec3(.05,.045,.04);
  if(kd == 1){ sill = us < .45 ? .05 : .32; } else if(kd == 2){ sill = .52; dw = 1.05; step_ = 1.1; fr0 = us < .3 ? vec3(.17,.09,.045) : us < .5 ? vec3(.03,.09,.06) : vec3(.025); }
  else if(kd == 3){ sill = 1.22; dw = 1.5; step_ = .8; edge = .55; fr0 = fract(us*7.) < .5 ? vec3(.16,.075,.03) : vec3(.03,.075,.05); fas = .5; } else if(kd == 4){ sill = .12; dw = 1.9; step_ = 1.9; fr0 = vec3(.4,.4,.41); } else if(kd == 5){ sill = .08; dw = 1.9; frost = .55; }
  else if(kd == 6){ sill = .03; hd = clamp(Ht - .45, 2.6, 4.7); dw = 2.3; step_ = 1.9; edge = st == 0 ? .3 : .55; dep = .3; } else if(kd == 8){ sill = .03; hd = clamp(Ht - .6, 2.6, 3.7); dw = 2.4; step_ = 1.7; edge = .6; dep = .3; fr0 = vec3(.42,.28,.10); fas = .4; }
  else if(kd == 7){ sill = .4; dw = 1.; step_ = 1.5; } else if(kd == 9){ sill = .72; hd = 2.35; dw = 1.1; step_ = 2.2; edge = .7; dep = .1; fas = .5; } else if(kd == 10){ sill = .42; dw = 1.; step_ = 1.2; fr0 = vec3(.03,.06,.045); } else if(kd == 11){ sill = .35; dw = 1.; frost = .8; }
  else if(kd == 12){ sill = 0.; hd = min(Ht - .3, 3.); edge = .3; dep = us < .55 ? .12 : .3; } else if(kd == 14){ sill = 0.; hd = min(Ht - .45, 3.5); edge = .3; dep = .02; fas = .4; } else if(kd == 16){ sill = .04; dw = 1.9; }
  hd = min(hd, Ht - .2 - fas*.8); float arch = st == 2 && fract(sd*13.7) >= .5 && !clad && awn < .5 && (kd == 15 || kd == 14 || kd == 6) && w < 6.5 ? 1. : 0.;
  vec2 lo = vec2(edge, 0.), hi = vec2(w - edge, hd); bool door = dr && kd != 12 && kd != 14; dc = clamp(dc, edge + dw*.5 + .05, max(edge + dw*.5 + .05, w - edge - dw*.5 - .05));
  if(solidW){ // a wall with windows or a door in it
    dw = kd == 15 ? 1.9 : 1.; dep = kd == 15 ? .4 : .16; bool vent = kd == 0 && bh < .3; if(kd == 15) arch = fract(sd*13.7) < .5 ? 0. : arch;
    if(door){ lo = vec2(dc - dw*.5, 0.); hi = vec2(dc + dw*.5, min(kd == 15 ? 3.1 : 2.25, Ht - .3)); }
    else if(kd == 13){ lo = vec2(w*.5 - .62, .95); hi = vec2(w*.5 + .62, min(2.45, Ht - .3)); } else if(kd == 15){ lo = vec2(w*.5 - .75, 1.25); hi = vec2(w*.5 + .75, min(3.7, Ht - .5)); }
    else if(vent){ lo = vec2(w*.5 - .8, 1.9); hi = vec2(w*.5 + .8, min(2.7, Ht - .3)); } else { lo = vec2(9e3); hi = vec2(9e3); }
    if(kd == 15 && st == 2){ vec2 bs = vec2(1.15, .46), q = vec2(al, vW.y)/bs; q.x += .5*floor(q.y); vec2 f = fract(q), e = min(f, 1. - f)*bs; float j = 1. - smoothstep(.012, .03 + pxm, min(e.x, e.y)); j *= clamp(.07/pxm, 0., 1.); alb *= 1. - .5*j; tilt += vec2(f.x < .5 ? -1. : 1., f.y < .5 ? -1. : 1.)*smoothstep(.07, 0., min(e.x, e.y))*vec2(step(e.x, e.y), step(e.y, e.x))*.8*near; }
  }
  float hw = (hi.x - lo.x)*.5, cx = (lo.x + hi.x)*.5, rise = arch > .5 ? min(hw, 1.1) : 0.;
  #define HEAD(q) (arch > .5 ? hi.y - rise*(1. - sqrt(max(0., 1. - pow((q.x - cx)/hw, 2.)))) : hi.y)
  #define APER(q) (px1(lo.x, hi.x, q.x, fw.x)*px1(lo.y - (lo.y < .01 ? 9. : 0.), HEAD(q), q.y, fw.y))
  float lod = smoothstep(.3, .9, max(fw.x/2., fw.y)), day = max(gVisF(vW), .12);
  // surround of an opening in a wall, and the board over a shop
  if(solidW && hi.x < 9e2 && kd != 0){ float g = .13, m = max(px1(lo.x - g, hi.x + g, c.x, fw.x)*px1(lo.y - (lo.y > .1 ? .12 : 0.), HEAD(c) + g, c.y, fw.y), lo.y > .1 ? px1(lo.x - .22, hi.x + .22, c.x, fw.x)*px1(lo.y - .12, lo.y, c.y, fw.y) : 0.); alb = mix(alb, alb*1.18 + .02, m); }
  if(fas > 0.){ float f0 = hd + .05, on = px1(f0, f0 + fas, P.y, fw.y)*px1(.06, W - .06, P.x, fw.x); vec3 k = vG.a > .5 || trade ? sg : vec3(.05); alb = mix(alb, k*(.9 + .2*sn.b), on); rough = mix(rough, .38, on); tilt *= 1. - on; tilt.y += on*(smoothstep(.03, 0., P.y - f0) - smoothstep(-.03, 0., P.y - f0 - fas))*-.7*near; ao *= 1. - .5*smoothstep(.12, 0., f0 - P.y)*step(P.y, f0); emit += on*k*cNight*(vG.a > .5 ? .55 : .1); }
  vec2 p = c + r.xy/r.z*dep; float a = APER(c), g = APER(p), ws; { vec2 sp = p + su.xy/max(su.z, .02)*dep, sf = fw + dep*.05; ws = su.z > 0. ? px1(lo.x, hi.x, sp.x, sf.x)*px1(lo.y - 9., hi.y, sp.y, sf.y) : 0.; }
  float gl = a*g, rev = a*(1. - g);
  if(rev > .001){ vec3 rn = p.y > HEAD(p) ? vec3(0.,-1.,0.) : p.y < lo.y ? vec3(0.,1.,0.) : p.x < lo.x ? vec3(1.,0.,0.) : vec3(-1.,0.,0.); alb = mix(alb, trade || kd == 6 ? mix(alb, fr0, .6) : alb, rev); tilt = mix(tilt, rn.xy*2.2, rev*(1. - lod)); ao *= mix(1., rn.y < -.5 ? .4 : .62, rev); sSun = mix(1., su.z > 0. ? max(dot(rn, su), 0.)*1.5 : 1., rev*(1. - lod)); }
  if(gl > .001){
    float x = p.x + ix*w, half_ = dw*.5; bool at = door && abs(p.x - dc) < half_ + .04 && p.y < 2.32; vec3 opaque = vec3(-1.); float orough = .6; vec2 ot = vec2(0.);
    if(p.y < 0. || p.y < sill && !at && !solidW && kd != 12 && kd != 14){ // plinth and stall riser under the window
      if(kd == 3 || kd == 2 && us > .5){ vec2 bs = kd == 3 ? vec2(.15, .075) : vec2(.1), q = p/bs; q.x += .5*floor(q.y)*(kd == 3 ? 1. : 0.); vec2 e = min(fract(q), 1. - fract(q))*bs; float t = fract(us*7.), v = h21(floor(q)); vec3 k = kd == 2 ? mix(vec3(.62,.60,.55), sg, .35) : t < .3 ? vec3(.03,.10,.06) : t < .55 ? vec3(.15,.035,.03) : t < .8 ? vec3(.34,.26,.13) : vec3(.05,.07,.14); if(kd == 3 && abs(p.y - sill + .12) < .038) k = vec3(.45,.36,.18); opaque = mix(k*(.8 + .4*v), k*.45, (1. - smoothstep(.001, .003 + pxm, min(e.x, e.y)))*clamp(.012/pxm, 0., 1.)); orough = .16; ot = (h22(floor(q)) - .5)*.05*near; }
      else if(kd == 2 || kd == 10){ float q = abs(fract(p.x/.72) - .5)*.72; opaque = fr0*(1.1 - .35*smoothstep(.27, .285, q)); }
      else { opaque = clad ? base : mix(vec3(.045), alb*.6, step(.6, fract(us*3.))); orough = .3; } }
    else if(kd == 12 && us < .55){ float s = fract(p.y/.095); vec3 k = us < .3 ? vec3(.40,.41,.41) : us < .42 ? vec3(.10,.17,.13) : vec3(.48,.45,.38); opaque = k*(.75 + .35*s)*(.85 + .3*big.r); ot = vec2(0., cos(s*6.283)*.6*near); orough = .5; }
    else if(kd == 0 && !door){ float s = fract(p.y/.07); opaque = vec3(.16,.17,.17)*(.4 + .8*s); ot = vec2(0., .5*near); }
    else if(solidW && door){ vec2 q = vec2(p.x - lo.x, p.y); float two = dw > 1.4 ? 2. : 1., lx = fract(q.x/dw*two)*dw/two, lw = dw/two, h = hi.y; vec3 k = kd == 0 ? vec3(.17,.19,.19) : kd == 15 ? vec3(.13,.065,.03) : dye(fract(us*11. + sd))*.7 + vec3(.02); float pan = kd == 0 ? 0. : px1(.13, lw - .13, lx, fw.x)*(1. - px1(-9., .25, q.y, fw.y))*(1. - smoothstep(.0, .02, abs(q.y - h*.45) - .04 < 0. ? 1. : 0.))*step(q.y, h - .16);
      opaque = k*(1. - .3*pan)*(.85 + .3*sn.b); opaque = mix(opaque, vec3(.02), step(lx, .008)*(1. - lod)); opaque = mix(opaque, vec3(.5,.42,.22), dot2(vec2(lx, q.y), vec2(two > 1.5 && q.x > lw ? .1 : lw - .1, 1.05), .035, fw.x)); orough = .45; }
    if(opaque.r >= 0.){ alb = mix(alb, opaque, gl); rough = mix(rough, orough, gl); tilt = mix(tilt, ot, gl); sSun = mix(sSun, ws, gl*(1. - lod)); ao *= mix(1., .85, gl); }
    else {
      // panes: upright bars, one bar over the doors, and the door leaves
      float span = hi.x - lo.x, cols = max(1., floor(span/step_ + .5)), e = abs(fract((p.x - lo.x)/span*cols + .5) - .5)*span/cols, bars = kd == 14 || kd == 12 ? 9. : min(e, min(p.x - lo.x, hi.x - p.x)); float bw = kd == 6 ? .022 : .03, fr = 0.;
      if(solidW){ bars = min(min(abs(p.x - cx), min(p.x - lo.x, hi.x - p.x)), min(abs(p.y - mix(lo.y, hi.y, .5)), min(p.y - lo.y, HEAD(p) - p.y))); bw = .035; }
      else if(kd != 14 && kd != 12){ float v = min(abs(p.y - 2.32) + (kd == 1 && us < .45 && !at || kd == 9 ? 9. : 0.), HEAD(p) - p.y); if(!at) v = min(v, abs(p.y - sill)); bars = min(bars + (at ? 9. : 0.), v);
        if(door){ float q = abs(p.x - dc); bars = min(bars, abs(q - half_) + (p.y > 2.32 ? 9. : 0.)); if(at){ float lw = dw > 1.4 ? min(q, half_ - q) : half_ - q; bars = min(bars, max(lw - .035, 0.)); bars = min(bars, max(p.y - .1, 0.)); fr = bx(vec2(dw > 1.4 ? q : p.x - dc + half_, p.y), vec2(.13, 1.1), vec2(.013, .28), fw.x)*step(0., bw); } } }
      fr = max(fr, 1. - smoothstep(bw - fw.x*.5, bw + fw.x*.5, bars)); fr *= clamp(bw*3./max(fw.x, fw.y), 0., 1.)*(1. - lod*.7);
      vec3 rm;
      if(solidW){ float h = h21(vec2(ix, us*19.)), s = .75 + .25*sin(p.x*46.); rm = mix(vec3(.55,.52,.46), vec3(.30,.28,.26), step(.6, h))*s*(cSkyCol*day*.9 + cSunCol*.12*ws*max(su.z, 0.)) + vec3(1.,.75,.45)*.35*cNight*step(.55, h); if(kd == 15) rm *= .35; }
      else { rm = lod >= 1. ? vec3(0.) : inside(kd, vec2(x, max(p.y, 0.)), r, W, max(hd + .1, 2.9), us, dx, sg, day, pxm); if(lod > 0.) rm = mix(rm, (cSkyCol*day*.12 + vec3(.20,.17,.13)*(cNight > .3 ? 1.5 : .6))*mix(vec3(1.), sg + .4, .3), lod);
        // stuck on the glass: a frosted band, posters, and the cash machines of a bank
        if(frost > 0. && !at){ float f = px1(.75, kd == 5 ? 1.25 : 1.75, p.y, fw.y)*frost; rm = mix(rm, mix(vec3(.7), sg, kd == 5 ? .75 : .15)*(cSkyCol*day*.8 + cSunCol*.18*ws*max(su.z, 0.) + cNight*.3), f); }
        if(kd == 4 && !at){ vec2 q = vec2(x/1.05, (p.y - .55)/.95), i = floor(q); float h = h21(i + us*57.); vec2 f = abs(fract(q) - .5); if(h > .52 && i.y >= 0. && i.y < 2.){ vec3 k = pack(fract(h*13.)); if(f.x < .2 && f.y < .16) k = mix(k, vec3(.75), .7); rm = mix(rm, k*(cSkyCol*day*.9 + cSunCol*.2*ws*max(su.z, 0.) + cNight*.35), step(max(f.x, f.y), .42)*.95); } }
        if(kd == 5 && !at){ float q = abs(abs(p.x - dc) - half_ - .85); if(door && q < .42 && p.y > .5 && p.y < 2.05){ vec3 k = sg*.7; if(abs(p.y - 1.42) < .17 && q < .2) k = vec3(.15,.32,.5) + .3*cNight; else if(abs(p.y - 1.08) < .06 && q < .16) k = vec3(.02); rm = k*(cSkyCol*day + cSunCol*.25*ws*max(su.z, 0.) + .15 + cNight*.5); } } }
      gGlass = rm*(kd == 14 || kd == 12 ? 1. : .9); gG = gl*(1. - fr); alb = mix(alb, fr0, gl*fr/max(1. - gG, .01)); alb = mix(alb, vec3(.02), gG); rough = mix(rough, .055, gG); ao = mix(ao, 1., gl); sSun = mix(sSun, ws, gl*(1. - lod)); gCoat = kd == 14 || kd == 12 ? 0. : .055; if(fr > .01) rough = mix(rough, .35, gl*fr);
      vec2 pid = vec2(floor((p.x - lo.x)/span*cols), step(2.32, p.y)); tilt = mix(tilt, (h22(pid + us*41.) - .5)*.012 + (texture2D(cNoise, vec2(al, vW.y)/19.).rg - .5)*.008, gl);
    } }
  // the light under an awning
  if(awn > .5){ float s = smoothstep(1.2, 3.1, P.y)*step(P.y, 3.15); ao *= 1. - .25*s; emit += alb*vec3(1.,.9,.75)*cNight*.22*s; }
  diffuseColor.rgb = max(alb, vec3(.004));
`;

export function buildFronts(C) {
  const T = 256, [X0, Z0] = C.play, tiles = new Map(), group = new THREE.Group(), { bb } = C.A;
  const mat = material('fronts', { roughness: 1, side: THREE.DoubleSide }, { broken: true,
    vpars: 'attribute vec4 fac, col, nst, kin, sig; varying vec3 vW; varying vec4 vF; flat varying vec4 vC, vK, vG; flat varying vec3 vNw; flat varying vec2 vS;',
    vertex: { '!beginnormal_vertex': 'vec3 objectNormal = normalize(nst.xyz); vNw = objectNormal; vS = vec2(nst.w, col.a); vK = kin; vG = sig;', project_vertex: 'vW = (modelMatrix*vec4(transformed, 1.)).xyz; vF = fac/64.; vC = col;' },
    fragment: { clipping_planes_pars_fragment: PARS + SEEN, map_fragment: MAP, roughnessmap_fragment: 'roughnessFactor = rough;', metalnessmap_fragment: 'metalnessFactor = metal;', normal_fragment_maps: 'normal = normalize((viewMatrix*vec4(N0*faceDirection + T*tilt.x + vec3(0.,1.,0.)*tilt.y, 0.)).xyz); gAO = ao; gSunK = sSun;',
      lights_physical_fragment: 'material.roughness = mix(material.roughness, .05, gG); material.diffuseContribution *= 1. - gG; material.specularColor = mix(material.specularColor, vec3(gCoat), max(gG, step(rough, .1))); material.specularColorBlended = material.specularColor;', emissivemap_fragment: 'totalEmissiveRadiance += emit + gGlass*gG*(1. - gCoat - (1. - gCoat)*pow(max(1. - r.z, 0.), 5.));' } });
  for (const [b, edges] of C.fronts) for (const f of edges.values()) {
    if (!f.units.length) continue; const st = f.st, seed = bb[b * 11 + 9], col = f.colour, k = ((f.ax - X0) / T | 0) + ',' + ((f.az - Z0) / T | 0); let B = tiles.get(k); if (!B) tiles.set(k, B = { x: X0 + (((f.ax - X0) / T | 0) + .5) * T, z: Z0 + (((f.az - Z0) / T | 0) + .5) * T, p: [], f: [], n: [], c: [], k: [], g: [], i: [] });
    for (const u of f.units) {
      const o = B.k.length / 4, H = f.top - u.y, d = u.door < 0 ? 255 : Math.min(254, u.door / u.w * 254), [bg] = u.board;
      for (const [s, y] of [[0, u.foot], [u.w, u.foot], [u.w, f.top], [0, f.top]]) { B.p.push((f.ax + f.dx * (u.a + s) - B.x) * 100, y * 100, (f.az + f.dz * (u.a + s) - B.z) * 100, 0); B.f.push(s * 64, (y - u.y) * 64, u.w * 64, H * 64); B.n.push(f.nx * 127, 0, f.nz * 127, u.kind); B.c.push(col >> 16 & 255, col >> 8 & 255, col & 255, seed); B.k.push(d, st, f.awn ? 1 : 0, u.r * 255); B.g.push(bg >> 16 & 255, bg >> 8 & 255, bg & 255, u.name ? 255 : 0); }
      B.i.push(o, o + 2, o + 1, o, o + 3, o + 2);
    }
  }
  for (const B of tiles.values()) { const g = new THREE.BufferGeometry(), at = (n, a, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, 4, norm)); at('position', new Int16Array(B.p)); at('fac', new Int16Array(B.f)); at('nst', new Int8Array(B.n)); at('col', new Uint8Array(B.c), true); at('kin', new Uint8Array(B.k)); at('sig', new Uint8Array(B.g), true); g.setIndex(B.i); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.scale.setScalar(.01); m.position.set(B.x, 0, B.z); m.updateMatrix(); m.matrixAutoUpdate = false; m.receiveShadow = true; group.add(m); }
  return group;
}
