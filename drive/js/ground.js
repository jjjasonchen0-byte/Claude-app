import * as THREE from 'three';
import { material } from './gpu.js';
import { Path } from './path.js';
import { rng } from './data.js';
import { RELIEF } from './relief.js';
import { TRACK } from './tracks.js';
import { AIR, airDefines } from './aerial.js';
// Roads, footpaths, plazas, parks, kerbs, quay walls, elevated roads, painted lines and the land beyond the map.
// Layers 0-7 come from the data; the extra ones are: 8 kerb face, 9 quay wall, 10 elevated road, 11 its concrete, 12 elevated track,
// 13 the ground beside a suburban street (region.js), which is worked out per pixel from how far the kerb is: kerb, verge, footpath, garden
const KERB = .15;

const PAVE = /* glsl */`
// rectangular units in running bond: xy distance to the joint, z random per unit
vec3 units(vec2 p, vec2 s, float bond){ p /= s; float r = floor(p.y); p.x += bond*r; vec2 i = floor(p), f = fract(p); vec2 e = min(f, 1.-f)*s; return vec3(e, h21(vec2(i.x, r)+.5)); }
float joint(vec2 e, float w, float px){ float d = min(e.x, e.y); return (1. - smoothstep(w, w + max(px, .004), d))*clamp(w*2.5/max(px, .001), 0., 1.); }
`;
// what a spot beside a suburban street is: road, kerb, paving, car park, or lawn with how dry, bare and sandy it is
export const LOT = /* glsl */`
    vec2 q = (texture2D(cNoise, P/5.3).rg - .5)*.22 + (texture2D(cNoise, P/41.).gr - .5)*.3; vec4 y = vY; float inner = -3.25, big = step(.8, vC); // big: a main road
    if(rd > .02) L = 0; else if(rd > -.16) L = 5;
    else if(rd > inner && y.x + q.x*.5 > .66 && big > .5) L = 1;
    else {
      float shy = rd > inner ? .75 : 1.;     // a verge is grass unless it is clearly paved
      if(y.y*shy + q.y*.4 > .5){ L = 0; lot = true; rd = 5.; } else if(y.x*shy + q.y*.4 > .6) L = 4; else { L = 3; sand = smoothstep(.45, .6, y.w + q.x); dry = smoothstep(.1, 1., y.z*shy + q.x*1.2); bare = smoothstep(.6, 1.5, y.z*shy + q.y*1.6); wild = smoothstep(.1, .2, y.x*y.z*(rd > inner ? .6 : 1.) + q.y*.15); dry *= 1. - wild; bare *= 1. - .6*wild; }
    }
`;
const FRAG = /* glsl */`
  vec3 W = vW, gn = normalize(vN); vec2 P = W.xz; int L = int(vL + .5); float px = max(length(dFdx(W)), length(dFdy(W)));
  vec2 cu = cityUV(P); vec4 M = texture2D(cMap, cu); float rd = M.a*15.9375 - 8.; if(L >= 10 && L < 13) rd = 5.;
  #ifdef YARD
  float bare = 0., soil = 0., dry = 0., sand = 0., wild = 0.; bool lot = false;
  if(L == 13){
${LOT}    if(L == 4 && gn.y < .88 && rd < -.5 || lot && gn.y < .88) { L = 3; lot = false; dry = .5; wild = 1.; }      // too steep to be paved: what looks pale from above is rock
  }
  #endif
  #ifdef AERIAL
  vec4 air = aerial(P); float bare = 0., soil = 0.; { float ragged = (texture2D(cNoise, P/3.1).r - .5)*.3; if(L == 3){ if(air.a > .82) L = 4; else bare = smoothstep(.29, .21, air.a + ragged); } else if((L == 1 || L == 2 || L == 4) && air.a + ragged*.4 > .82) L = 3; }
  #endif
  // dents and bumps (relief.js): the eye's ray is followed down into holes, then the slope there turns the light
  const mat2 G = mat2(.99911813, .04198765, -.04198765, .99911813); vec2 slope = vec2(0.), hole = vec2(0.); float side = 0., low = textureLod(cRelief, G*P/37., 0.).b, fine = 1. - smoothstep(.12, .4, px);
  if(fine > 0. && gn.y > .5 && L < 7 && L != 5){
    vec2 g = G*P; float lod = log2(max(px*32., 1.)), near = L == 0 ? smoothstep(.1, .8, rd) : smoothstep(.1, .9, -rd);
    #ifdef DEEP
    if(L == 0 && px < .16){
      vec3 v = W - cameraPosition; vec2 d = G*v.xz/max(-v.y, .04*length(v))*.085; d *= min(1., 1.6/length(d)); float n = 14., was = 0.; vec2 far = g + d;
      if(thing(g, 5.).x < 0. || thing(far, 5.).x < 0. || thing(g + d*.5, 5.).x < 0.) for(float i = 0.; i <= n; i++){ float t = i/n, h = -thing(g + d*t, lod).x*near/.085; if(h <= t){ float a = was - (t - 1./n), b = t - h; t = i == 0. ? 0. : t - b/max(a + b, 1e-4)/n; g += d*t; break; } was = h; }
      P = g*G; 
      if(cSunDir.y > .02){ vec2 s = G*cSunDir.xz/cSunDir.y; float h0 = thing(g, lod).x, sh = 0.; if(h0 < -.012) for(float i = 1.; i < 7.; i++){ float up = (-h0 + .004)*i/6.; vec2 q = s*up; q *= min(1., .8/max(length(q), 1e-4)); sh = max(sh, thing(g + q, lod).x*1. - (h0 + up)); } gSunK = 1. - .9*smoothstep(0., .008, sh)*near; }
    }
    #endif
    float e = max(.03, px); vec2 ex = vec2(e, 0.), ey = vec2(0., e); hole = L == 0 ? thing(g, lod)*vec2(near, step(.05, near)) : vec2(0.);
    float swell = L == 0 ? .022 : L == 3 || L == 6 ? .03 : .014, lump = L == 0 ? .004 : L == 3 || L == 6 ? .055 : 0.;
    #define HILL(q) (textureLod(cRelief, (q)/37., max(lod - 2., 0.)).b*swell + textureLod(cRelief, (q)/11., max(lod - .6, 0.)).a*lump)
    slope = vec2(HILL(g + ex) - HILL(g - ex), HILL(g + ey) - HILL(g - ey))*2.2/e*near*(1. - .6*cWet);     // shown steeper than it is: flat light hides real swells, a wet road does not
    if(L == 0){ vec2 k = vec2(thing(g + ex, lod).x - thing(g - ex, lod).x, thing(g + ey, lod).x - thing(g - ey, lod).x)/(2.*e)*near; slope += k; side = smoothstep(.25, .8, length(k))*fine; }
    slope = slope*G*fine; hole *= fine;
  }
  // tyre tracks (tracks.js): the eye follows them down as well, and their edges turn the light
  vec4 tr = vec4(0.); if(gn.y > .5 && L < 7 && L != 5) tr = track(P, px); 
  if(tr.a > .004){
    #ifdef DEEP
    if(L == 3 && px < .04){ vec3 v = W - cameraPosition; vec2 d = v.xz/max(-v.y, .12*length(v))*RUT; float was = 0., at = 0.; for(float i = 0.; i <= 12.; i++){ float t = i/8. - .5, h = -track(P + d*t, px).r; if(h <= t){ at = i == 0. ? t : t - .125*(t - h)/max(t - h + was, 1e-4); break; } was = h - t; at = t; } P += d*at; tr = track(P, px); }
    #endif
    vec2 e = vec2(max(.012, px), 0.); slope += vec2(track(P + e, px).r - track(P - e, px).r, track(P + e.yx, px).r - track(P - e.yx, px).r)*RUT/(2.*e.x);
  }
  vec4 n1 = texture2D(cNoise, P/83.), n2 = texture2D(cNoise, P/13.); vec3 alb = vec3(.1); float rough = .9, ao = 1., grow = 0.; vec2 bump = vec2(0.);
  const float A = -.042; mat2 R = mat2(cos(A), -sin(A), sin(A), cos(A)); vec2 Q = R*P;
  float detail = 1. - smoothstep(.02, .14, px);
  if(L == 0 || L == 10){
    // asphalt: procedural aggregate, patched repairs (texture splatting), cracks, oil and polished wheel paths
    #ifdef PHOTO
    vec4 a = photo2(0., P/2.2, n1.g*.5 + n2.b*.5); a.rg = 1. - a.rg; a.b = .4; vec4 b = a;
    #else
    vec4 a = texture2D(tAsphalt, P/2.3), b = texture2D(tAsphalt, (P.yx + 7.3)/3.71);
    #endif
    vec2 pc = Q/vec2(2.6, 5.); vec2 id = floor(pc); float pr = h21(id + 3.); vec2 pf = abs(fract(pc) - .5); float patchy = step(.95, pr)*step(max(pf.x/.42, pf.y/(.2 + .25*fract(pr*37.))), 1.);
    float big = n1.r*.6 + n1.g*.3 + n2.r*.35; float v = mix(a.b, b.b, .35);
    float old = smoothstep(.3, .7, texture2D(cNoise, P/900.).r*.7 + n1.b*.3); alb = mix(vec3(.036,.039,.0435), vec3(.056,.060,.066), old)*(.45 + 1.35*v)*(.8 + .32*big); alb *= 1. + (fract(pr*53.) > .4 ? -.22 : .16)*patchy; // dark when newly laid, paler with age: Sydney's roads in open street photos are a neutral charcoal, about sRGB 104
    float edge = patchy*(1. - smoothstep(0., .05, min(.42 - pf.x, .1)*3.4)); alb *= 1. - .45*edge;
    // two worn tracks to a lane
    float rut = (.5 + .5*cos((rd - .95)*3.808))*smoothstep(.2, .7, rd)*smoothstep(7.4, 6., rd)*smoothstep(.25, .7, n1.g + n2.b*.3); if(L == 10) rut = 0.;
    #ifdef YARD
    if(lot){ rut = 0.; vec2 b = abs(fract(Q/vec2(2.6, 11.)) - .5)*vec2(2.6, 11.); alb = mix(alb, vec3(.42), step(1.25, b.x)*step(1.4, b.y)*detail*.55*step(.35, n1.r)); }      // a car park has bays
    #endif
    alb *= 1. - .2*rut;
    vec2 cw = P/3.1 + (texture2D(cNoise, P/7.).rg - .5)*1.1; vec4 vc = crack(cw); float cr = smoothstep(.02, .0, vc.y - vc.x)*smoothstep(.6, .8, n1.g + n2.g*.35)*detail; alb *= 1. - .55*cr;
    float oil = smoothstep(.72, .95, n2.r*.7 + n1.b*.45); alb *= 1. - .3*oil;
    // edge wear and grit where the road meets the kerb
    float gut = smoothstep(1.1, .1, rd); alb = mix(alb, vec3(.070,.067,.061)*(.6 + .8*v), gut*.5*n2.r + .1*gut); ao *= mix(1., .72, smoothstep(.35, 0., rd));
    bump = ((a.rg - .5)*.9 + (b.rg - .5)*.5)*detail*(1. - .5*patchy); rough = .86 - .22*oil + .06*v - .12*patchy - .1*rut; grow = .02;
    float pit = smoothstep(.022, .042, -hole.x)*(1. - step(.3, hole.y)), rim = smoothstep(.003, .012, -hole.x)*(1. - smoothstep(.02, .035, -hole.x))*(1. - step(.2, hole.y)), tar = smoothstep(.15, .4, hole.y)*(1. - smoothstep(.7, .9, hole.y)), iron = smoothstep(.7, .9, hole.y);
    vec4 gr = crack(P*17.); float net = smoothstep(.06, .0, abs(crack(P*5.5 + n2.rg).y - crack(P*5.5 + n2.rg).x))*rim*detail; alb *= 1. - .7*net;
    alb = mix(alb, mix(vec3(.075,.068,.06), vec3(.17,.158,.14), gr.z)*(.35 + .8*smoothstep(0., .3, gr.y - gr.x)), pit*.9); alb *= 1. - .72*side; ao *= 1. - .5*side; bump += (gr.zw - .5)*.9*pit*detail; ao *= 1. - .45*pit;
    alb = mix(alb, vec3(.024,.025,.027)*(.65 + .9*v), tar*.8); rough = mix(rough, .78, tar);
    vec2 st = abs(fract((G*P)*13.) - .5); float stud = smoothstep(.36, .28, max(st.x, st.y)); alb = mix(alb, vec3(.075,.068,.062)*(.6 + .5*stud)*(.7 + .6*n2.r), iron); rough = mix(rough, .5 + .2*n2.g, iron); bump = mix(bump, (fract((G*P)*13.) - .5)*.5*(1. - stud)*detail, iron);
  } else if(L == 1 || L == 2){
    float inner = smoothstep(14., 26., M.g*255. + (n1.r - .5)*14.); 
    #ifdef PHOTO
    bool flag = L == 2 || inner > .5; vec4 s = flag ? photo(2., Q/1.8) : photo2(1., P/4.04, n1.g); s.rg = 1. - s.rg;
    #else
    vec4 s = texture2D(cStone, P/1.1);
    #endif
    if(L == 2){ // plaza: light and dark granite setts
      
      #ifdef PHOTO
      vec3 u = units(Q, vec2(.6, .9), 0.); float j = 0.;   // the photo has its own joints
      #else
      vec3 u = units(Q, vec2(.6, .3), .5); float j = joint(u.xy, .004, px);
      #endif
       float bandy = step(.86, max(abs(fract(Q.x/7.2)-.5), abs(fract(Q.y/7.2)-.5))*2.);
      alb = mix(vec3(.30,.285,.262), vec3(.15,.148,.15), bandy)*(.82 + .36*u.z)*(.75 + .5*s.b); alb *= 1. - .6*j; bump = (s.rg - .5)*.35*detail; rough = .62 + .2*s.b; ao = 1. - .3*j;
    } else { // CBD: dark granite flags. Elsewhere: concrete slabs with trowelled joints
      vec3 u = units(Q, vec2(.6, .4), .5), c = units(Q, vec2(1.5, 1.5), 0.); float j1 = joint(u.xy, .004, px), j2 = joint(c.xy, .005 + .016*c.z*c.z, px);
      #ifdef PHOTO
      u = units(Q, vec2(.6, .9), 0.); j1 = 0.;
      #endif
      vec3 g = vec3(.165,.165,.168)*(.7 + .6*u.z)*(.6 + .8*s.b), k = vec3(.255,.242,.222)*(.86 + .22*c.z)*(.7 + .6*s.b)*(.75 + .4*n2.r);
      alb = mix(k*(1. - .55*j2), g*(1. - .5*j1), inner); bump = (s.rg - .5)*.4*detail; rough = mix(.88, .66, inner); ao = 1. - .3*mix(j2, j1, inner);
      vec2 tilt = mix((vec2(c.z, h21(floor(Q/1.5) + 7.)) - .5)*.07, (vec2(u.z, h11(u.z*91.)) - .5)*.055, inner); bump += tilt;   // no two slabs quite level, and one in nine is broken
      vec2 bk = crack(P*1.1 + n2.rg*1.6).xy; alb *= 1. - .6*step(.89, c.z)*(1. - inner)*smoothstep(.02 + px, .0, abs(bk.y - bk.x));
    }
    // chewing gum, stains and wet-look grime (turbulence), darker where people do not walk
    float gum = smoothstep(.10, .06, crack(P*2.7).x)*step(.82, h21(floor(P*2.7))); alb *= 1. - .35*gum*detail; alb *= .72 + .42*smoothstep(.2, .8, n2.r*.6 + n1.g*.7);
    ao *= mix(.75, 1., smoothstep(0., .6, M.r*1.6));
  } else if(L == 3){
    // grass with dirt splatted in where it wears thin, clipped shorter near paths
    
    #ifdef PHOTO
    vec4 a = photo2(7., P/2., n2.g); a.rg = 1. - a.rg; a.b = .5; a.a = clamp(gTint.g*.42, 0., 1.); vec4 b = a;
    #else
    vec4 a = texture2D(tGrass, P/1.7), b = texture2D(tGrass, (R*R*P)/4.9);
    #endif
    float h = a.a*.6 + b.a*.4; float dirt = smoothstep(.55, .8, n2.r*.6 + n1.g*.5 + (1. - smoothstep(.55, 1., M.b))*.55 - h*.35), press = smoothstep(.08, .4, -tr.r); dirt = max(dirt, max(press, .85*smoothstep(.12, .45, tr.r)));
    #ifdef AERIAL
    dirt = max(dirt, bare); soil = dirt;
    #endif
    #ifdef YARD
    dirt = max(dirt*.35, max(bare, sand));
    #endif
    vec3 g = mix(vec3(.045,.082,.016), vec3(.115,.145,.034), n1.r*.7 + n2.b*.35)*(.45 + 1.15*mix(a.b, b.b, .4)); vec3 d = vec3(.19,.135,.082)*(.5 + texture2D(cStone, P/.9).b);
    #ifdef PHOTO
    if(dirt > .01){ vec3 t = gTint; photo(10., P/2.35); d = vec3(.13,.095,.06)*gTint; g *= t; gTint = vec3(1.); } else { g *= gTint; gTint = vec3(1.); }
    #endif
    #ifdef YARD
    g = mix(g*vec3(.9,.79,1.8), vec3(dot(g, vec3(.5)))*vec3(1.22,1.08,.7), dry*.8 + .3*smoothstep(.45, .7, n1.g)); d = mix(d, vec3(.46,.37,.235)*(.75 + .5*n2.r), sand);      // summer-dry lawns; sand at the beaches
    g = mix(g, mix(vec3(.056,.042,.028)*(.45 + 1.1*b.b), g*vec3(.42,.5,.42), smoothstep(.38, .62, n1.r*.6 + n2.g*.4)), wild);      // the bush: fallen leaves and bark, with green coming up in between
    #endif
    alb = mix(g, d, dirt); bump = (a.rg - .5)*1.3*detail + (b.rg - .5)*.5; ao = mix(.6 + .5*h, 1., dirt)*(1. - .4*press); alb = mix(alb, mix(vec3(.030,.021,.013), vec3(.115,.080,.050), smoothstep(-.95, -.3, tr.r))*(.7 + .6*n2.r), press*.85); rough = .95 - .25*press; bump *= 1. - .8*press;
    // steep ground paints itself, after Terrain3D's automatic shader: Sydney sandstone comes through, in level beds of uneven height, rusty in places and grey where it has weathered, with soil and green left on the ledges
    float bank = smoothstep(.09, .24, 1. - gn.y + (n2.r - .5)*.09 + (n1.g - .5)*.06);
    if(bank > .01){
      vec2 dn = normalize(gn.xz + 1e-4); float run = dot(P, vec2(-dn.y, dn.x)), y = W.y + (n1.r - .5)*2.6 + (n2.g - .5)*.5; y += .9*sin(y*.83 + n1.g*3.); float bed = y/1.05, f = fract(bed), id = h11(floor(bed) + 3.), F = fract(y/4.3), jo = abs(fract(run/(1.6 + 2.6*id) + id*7. + (n2.b - .5)*.35) - .5)*(1.6 + 2.6*id);
      vec4 s = texture2D(cStone, vec2(run, W.y*1.4)/2.3), k = texture2D(cStone, P/6.1); float lip = min(mix(1., smoothstep(0., .16, f)*smoothstep(1., .9, f), step(.4, id)*smoothstep(.35, .7, n2.b)*.75), smoothstep(0., .07, F)*smoothstep(1., .95, F)), cut = max(smoothstep(.02, .09, jo + (s.b - .5)*.05), smoothstep(.01, .04, px)), show = smoothstep(.0, .3, bank*1.3 - (1. - s.b)*.3 - .45*h*(1. - bank));
      vec3 r = mix(vec3(.36,.27,.165), vec3(.215,.20,.18), smoothstep(.35, .7, n1.b*.6 + k.b*.5)); r = mix(r, vec3(.34,.165,.075), smoothstep(.62, .95, id)*.55*s.b); r *= (.55 + .85*s.b)*(.8 + .4*id)*(.38 + .62*lip)*(.5 + .5*cut);
      r = mix(r, vec3(.055,.062,.05), .5*smoothstep(.55, .8, n2.r)*smoothstep(.5, 1., F)); r = mix(r, g*.75, smoothstep(.5, .62, n1.g*.55 + n2.g*.45 + .10*smoothstep(.7, 1., F) - .35*smoothstep(.25, .6, 1. - gn.y)));      // black lichen under the ledges, green on them
      alb = mix(alb, r, show); rough = mix(rough, .88, show); ao *= mix(1., (.55 + .45*lip)*(.7 + .3*cut), show); bump = mix(bump, dn*((f < .2 ? -.5 : .22)*step(.4, id) + (F < .08 ? -.9 : .1))*detail + (s.rg - .5)*.8*detail, show);
      #if defined(AERIAL) || defined(YARD)
      soil = max(soil, show);
      #endif
    }
    // between standing blades (grass.js) it is dark; where they end, the painted grass takes over
    if(cLawn > 0.) alb *= mix(.62, 1., max(dirt*.7, smoothstep(cLawn*.3, cLawn*.95, distance(W.xz, cameraPosition.xz))));
  } else if(L == 4){ vec4 s = GRAIN(1., P/4.04, P/.8); vec3 c = units(Q, vec2(1.8, 1.8), 0.); alb = vec3(.235,.215,.185)*(.6 + .8*s.b)*(.7 + .5*n2.r)*(1. - .45*joint(c.xy, .007, px)); bump = (s.rg - .5)*.5*detail; rough = .9;
  } else if(L == 5 || L == 8){
    // kerbstones: sawn joints, chipped and polished arrises (edge wear), tyre scuffs on the face
    vec4 s = GRAIN(1., P/2. + W.y*.5, P/.7 + W.y); float q = Q.x + Q.y, f = fract(q/1.3); float j = (1. - smoothstep(.0, max(.012, px), min(f, 1.-f)*1.3))*clamp(.02/px, 0., 1.);
    alb = mix(vec3(.245,.235,.215), vec3(.30,.235,.15), 
    #ifdef YARD
    .12*
    #endif
    step(.55, h21(floor(P/90.))))*(.55 + .85*s.b)*(.8 + .3*h11(floor(q/1.3)))*(1. - .6*j); rough = .8; bump = (s.rg - .5)*.5*detail;
    float wear = L == 8 ? smoothstep(.55, 1., vK)*s.b : smoothstep(-.12, .02, rd)*s.b; alb = mix(alb, alb*1.7 + .03, wear*.55); if(L == 8){ alb *= mix(.45, 1., vK)*(1. - .5*smoothstep(.55,.8,n2.g*1.3)); ao = mix(.6, 1., vK); }
  } else if(L == 6 || L == 12){ vec4 s = crack(P*9.); alb = vec3(.17,.155,.14)*(.35 + s.z)*smoothstep(0., .25, s.y - s.x + .08); alb = mix(vec3(.105,.096,.087), alb, detail); rough = .95; bump = (s.zw - .5)*.7*detail; ao = .8;
  } else if(L == 7){ float b = Q.x/.14; float f = fract(b), r = h11(floor(b)); vec4 s = texture2D(cStone, vec2(floor(b)*.37 + f*.05, Q.y*.25)); alb = mix(vec3(.17,.125,.085), vec3(.22,.205,.18), n2.r)*(.6 + .5*r)*(.6 + .8*s.b)*(1. - .8*smoothstep(.08, .0, min(f, 1.-f))*clamp(.05/px, 0., 1.)); rough = .85;
  } else { // sandstone sea wall / deck concrete
    vec2 u2 = vec2(abs(gn.x) > abs(gn.z) ? W.z : W.x, W.y); vec3 k = units(u2, vec2(1.1, .46), .5); float j = joint(k.xy, .012, px);
    #ifdef PHOTO
    vec4 s = photo(L == 9 ? 3. : 11., vec2(u2.x, -u2.y)/(L == 9 ? 3. : 1.8)); s.g = 1. - s.g; if(L == 9){ j = 0.; k.z = .5; }
    #else
    vec4 s = texture2D(cStone, u2/1.6);
    #endif
    
    if(L == 9){ float wet = smoothstep(.9, .1, W.y + (n2.r - .5)*.5); alb = vec3(.36,.255,.15)*(.55 + .75*s.b)*(.7 + .5*k.z)*(1. - .55*j); alb = mix(alb, vec3(.035,.04,.022), wet*.85); rough = mix(.9, .45, wet); bump = (s.rg - .5)*.8; }
    else { float st = texture2D(cNoise, vec2(u2.x*.21, u2.y*.012)).r; alb = vec3(.30,.29,.27)*(.7 + .5*s.b)*(.55 + .6*st); if(gn.y < -.5) alb *= .6; rough = .9; bump = (s.rg - .5)*.4*detail; }
  }
  #ifdef PHOTO
  alb *= gTint; rough = clamp(rough*gRgh, .3, 1.); bump *= 1.5;
  #endif
  #ifdef AERIAL
  if(gn.y > .5 && (L < 5 || L == 7)) { vec3 t = tone(W.xz, air.rgb); alb *= L == 3 ? t*mix(vec3(.92,.86,1.8), vec3(1.), soil) : t/(1. + max(t - 1., 0.)*.5); }      // the real colour of this very spot; Sydney's lawns are a duller green than the game's own
  #endif
  if(L != 3){ float m = min(.94, tr.g*1.2); alb = mix(alb, vec3(.125,.088,.054)*(.65 + .7*n2.r), m); rough = mix(rough, .92, m); }     // mud off the tyres
  // rain: darker, glossy, puddles in the low spots, pressed off the road for a moment by every tyre
  if(cWet > 0. && gn.y > .5){ float pool = max(smoothstep(.014, .024, -hole.x), L == 3 ? .8*smoothstep(.4, .8, -tr.r) : 0.), pud = max(smoothstep(.6, .72, n2.r*.5 + n1.r*.3 + (1. - low)*.3 + (L == 0 ? smoothstep(1.4, .2, rd)*.18 : 0.))*(L == 3 ? .2 : 1.), pool); alb = mix(alb, vec3(.06,.052,.04), pool*cWet*.9); ao = mix(ao, 1., pool*cWet); slope *= 1. - pud*cWet; pud *= 1. - .7*tr.b; float w = cWet*(L == 3 ? .5 : 1. - .75*tr.b); alb *= mix(1., .55, w); rough = mix(rough, mix(.34, .045, pud), w); bump *= mix(1., mix(.35, .02, pud), w); }
  if(gn.y > .5 && L < 3) alb *= 1. - .2*smoothstep(.5, .15, low);     // dirt settles in the dips
  bump += slope;
  #ifdef YARD
  { float pond = smoothstep(.4, .6, min(vY.z, vY.w)); if(pond > 0.){ alb = mix(alb, vec3(.018,.036,.03), pond); rough = mix(rough, .05, pond); ao = mix(ao, 1., pond); bump = mix(bump, (texture2D(cNoise, P/9. + cTime*.013).rg + texture2D(cNoise, P.yx/3.7 - cTime*.02).rg - 1.)*.10, pond); } }      // lakes and ponds above the sea
  #endif
  diffuseColor.rgb = alb;
`;
const FPARS = /* glsl */`
uniform sampler2D tAsphalt, tGrass; uniform float cLawn; varying vec3 vW, vN; varying float vK; flat varying float vL;
#ifdef YARD
varying vec4 vY; varying float vC;
#endif

#ifdef PHOTO
vec4 grain(float k, vec2 p){ vec4 s = photo(k, p); s.rg = 1. - s.rg; return s; }
#define GRAIN(k, p, q) grain(k, p)
#else
#define GRAIN(k, p, q) texture2D(cStone, q)
#endif
vec4 crack(vec2 p){ vec2 i = floor(p), f = fract(p); vec4 r = vec4(9.,9.,0.,0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g = vec2(x,y); vec2 o = fract(sin(vec2(dot(i+g,vec2(127.1,311.7)),dot(i+g,vec2(269.5,183.3))))*43758.5453); float d = length(g+o-f); if(d<r.x){ r.y=r.x; r.x=d; r.zw=o; } else if(d<r.y) r.y=d; } return r; }
` + PAVE + RELIEF + TRACK + AIR;

export function groundMaterial(tex, deep, yard) {
  return material(yard ? 'yard' : 'ground', { roughness: 1 }, {
    uniforms: { tAsphalt: { value: tex.asphalt }, tGrass: { value: tex.grass } },
    vpars: 'attribute vec4 aux; varying vec3 vW, vN; varying float vK; flat varying float vL;' + (yard ? ' attribute vec4 yard; varying vec4 vY; varying float vC;' : ''),
    vertex: { '!beginnormal_vertex': 'vec3 objectNormal = normalize(aux.xyz); vN = objectNormal; vL = aux.w;', project_vertex: 'vW = (modelMatrix*vec4(transformed, 1.)).xyz; vK = uv.x;' + (yard ? ' vY = yard; vC = uv.y;' : '') },
    fpars: '', fragment: { clipping_planes_pars_fragment: FPARS, map_fragment: FRAG, roughnessmap_fragment: 'roughnessFactor = rough;',
      normal_fragment_maps: 'if(abs(gn.y) > .5) normal = normalize(normal - (viewMatrix*vec4(bump.x, 0., bump.y, 0.)).xyz); else normal = normalize(normal + (viewMatrix*vec4(0., bump.y, 0., 0.)).xyz); gAO = ao;' },
    defines: { USE_UV: '', ...yard ? { YARD: '' } : airDefines(), ...deep && { DEEP: '' } },
  });
}

export class Buf {                              // growing vertex buffer for hand-made geometry
  constructor() { this.p = []; this.a = []; this.k = []; this.i = []; }
  v(x, y, z, nx, ny, nz, l, k = 1) { this.p.push(x, y, z); this.a.push(nx * 127, ny * 127, nz * 127, l); this.k.push(k, 0); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  mesh(mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('aux', new THREE.BufferAttribute(new Int8Array(this.a), 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.k, 2)); g.setIndex(this.i); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m; }
}

export function buildGround(C, tex, deep) {
  const group = new THREE.Group(), mat = groundMaterial(tex, deep), [X0, Z0, NX, NZ] = C.play, T = C.tile, { gv, gi, gt, gf, gl } = C.A;
  // --- surfaces: one mesh per 256 m tile, 16-bit positions
  const tiles = new Map(), key = (x, z) => ((x - X0) / T | 0) + ',' + ((z - Z0) / T | 0), within = (x, z, m) => x > X0 + m && z > Z0 + m && x < X0 + NX - m && z < Z0 + NZ - m;      // C.inPlay is all of Sydney by now
  for (let r = 0; r < gt.length; r += 7) { const k = gt[r + 1] + ',' + gt[r + 2]; (tiles.get(k) || tiles.set(k, { rows: [], walls: [] }).get(k)).rows.push(r); }
  // streets that go on into the suburbs: the data closes them with a kerb and rounded corners where the map was cut, and that is drawn as road
  const rim = (x, z) => Math.min(x - X0, X0 + NX - x, z - Z0, Z0 + NZ - z), through = []; if (C.region) for (const e of C.edges) { const p = e[14]; if (!e[11]) for (let i = 0; i + 5 < p.length; i += 3) if (rim(p[i], p[i + 1]) * rim(p[i + 3], p[i + 4]) < 0) through.push([p[i], p[i + 1], p[i + 3], p[i + 4], e[7], e[8]]); }
  const open = (x, z, m) => rim(x, z) < 5 && through.some(([ax, az, bx, bz, wl, wr]) => { const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), s = ((x - ax) * dx + (z - az) * dz) / l, r = ((z - az) * dx - (x - ax) * dz) / l; return s > -6 && s < l + 6 && r > -wl - m && r < wr + m; });
  const wall = (rings, layer) => { for (const p of rings) for (let i = 0; i + 1 < p.length; i++) {
    const [ax, az] = p[i], [bx, bz] = p[i + 1], l = Math.hypot(bx - ax, bz - az); if (l < .02) continue; let nx = (bz - az) / l, nz = -(bx - ax) / l; const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (layer === 9) { if (!within(mx, mz, 3)) continue; if (C.cover8(mx + nx * 9, mz + nz * 9) && !C.cover8(mx - nx * 9, mz - nz * 9)) { nx = -nx; nz = -nz; } }
    else { if (!within(mx, mz, .5) && (!C.region || open(mx, mz, -.2))) continue; if (C.roadDist(mx + nx * .9, mz + nz * .9) < C.roadDist(mx - nx * .9, mz - nz * .9)) { nx = -nx; nz = -nz; } }
    tiles.get(key(mx, mz))?.walls.push([ax, az, bx, bz, nx, nz, layer]); } };
  wall(C.rings('kerbs', 100), 8); wall(C.rings('quay', 100), 9);
  for (const [k, { rows, walls }] of tiles) {
    const [tx, tz] = k.split(',').map(Number), ox = X0 + tx * T, oz = Z0 + tz * T; let nv = walls.length * 4, ni = walls.length * 6, nf = walls.filter((w) => w[6] === 9).length * 6, qf = 0; const fix = new Set(), gone = []; for (const r of rows) { nv += gt[r + 4]; ni += gt[r + 6]; nf += gl[r / 7 * 2 + 1]; if (gt[r] && through.length) for (let i = gt[r + 5], e = i + gt[r + 6]; i < e; i += 3) { const t = [0, 1, 2].map((k) => [ox + gv[gi[i + k] * 2] / 200, oz + gv[gi[i + k] * 2 + 1] / 200]); if (t.every(([x, z]) => open(x, z, .8))) { fix.add(i); gone.push(t); nv += 3; } } }
    // and the footpath that stays gets a kerb along the new road
    if (fix.size) for (const r of rows) { const left = new Set(), a = gt[r + 5], e = a + gt[r + 6], side = (i, k) => { const p = gi[i + k], q = gi[i + (k + 1) % 3]; return p < q ? p * 1e7 + q : q * 1e7 + p; }; if (!gt[r]) continue; for (let i = a; i < e; i += 3) if (!fix.has(i)) for (let k = 0; k < 3; k++) left.add(side(i, k));
      for (let i = a; i < e; i += 3) if (fix.has(i)) for (let k = 0; k < 3; k++) if (left.has(side(i, k))) { const [A, B, D] = [0, 1, 2].map((n) => { const v = gi[i + (k + n) % 3] * 2; return [ox + gv[v] / 200, oz + gv[v + 1] / 200]; }), l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1; let nx = (B[1] - A[1]) / l, nz = -(B[0] - A[0]) / l; if ((D[0] - A[0]) * nx + (D[1] - A[1]) * nz < 0) { nx = -nx; nz = -nz; } walls.push([...A, ...B, nx, nz, 8]); nv += 4; ni += 6; } }
    const pos = new Uint16Array(nv * 4), aux = new Int8Array(nv * 4), uv = new Uint8Array(nv * 4), idx = new (nv > 65535 ? Uint32Array : Uint16Array)(ni), fdx = new idx.constructor(nf); let v = 0, q = 0;
    const put = (x, y, z, nx, ny, nz, l, e) => { const o = v * 4; pos[o] = Math.max(0, x - ox) * 200; pos[o + 1] = (y + 20) * 200; pos[o + 2] = Math.max(0, z - oz) * 200; aux[o] = nx * 127; aux[o + 1] = ny * 127; aux[o + 2] = nz * 127; aux[o + 3] = l; uv[o] = e * 255; v++; };
    for (const r of rows) {
      const l = gt[r], b = gt[r + 3], n = gt[r + 4], s = gt[r + 5], c = gt[r + 6], v0 = v, up = l === 0 ? 0 : KERB;
      for (let i = b; i < b + n; i++) { const x = ox + gv[i * 2] / 200, z = oz + gv[i * 2 + 1] / 200, dx = (C.ground(x - 3, z) - C.ground(x + 3, z)) / 6, dz = (C.ground(x, z - 3) - C.ground(x, z + 3)) / 6, m = 1 / Math.hypot(dx, 1, dz); put(x, C.ground(x, z) + up, z, dx * m, m, dz * m, l, 1); }
      for (let i = s; i < s + c; i += 3) if (fix.has(i)) for (let k = 0; k < 3; k++) { const x = ox + gv[gi[i + k] * 2] / 200, z = oz + gv[gi[i + k] * 2 + 1] / 200; idx[q++] = v; put(x, C.ground(x, z), z, 0, 1, 0, 0, 1); } else for (let k = 0; k < 3; k++) idx[q++] = v0 + gi[i + k] - b; for (let i = gl[r / 7 * 2], e = i + gl[r / 7 * 2 + 1]; i < e; i++) fdx[qf++] = v0 + gf[i] - b;
    }
    for (const [ax, az, bx, bz, nx, nz, l] of walls) {
      if (l === 8 && gone.length) { const x = (ax + bx) / 2 - nx * .1, z = (az + bz) / 2 - nz * .1; if (gone.some((t) => { const s = t.map(([px, pz], k) => { const [qx, qz] = t[(k + 1) % 3]; return (qx - px) * (z - pz) - (qz - pz) * (x - px); }); return s.every((v) => v > -.02) || s.every((v) => v < .02); })) continue; }      // the footpath behind this kerb is road now
      const v0 = v, lo = l === 8 ? 0 : -4, ya = C.ground(ax, az), yb = C.ground(bx, bz), flip = nx * (bz - az) - nz * (bx - ax) > 0, f = (y) => l === 8 ? y - .02 : Math.min(y, lo);
      put(ax, f(ya), az, nx, 0, nz, l, 0); put(bx, f(yb), bz, nx, 0, nz, l, 0); put(bx, yb + KERB, bz, nx, 0, nz, l, 1); put(ax, ya + KERB, az, nx, 0, nz, l, 1);
      idx.set(flip ? [v0, v0 + 2, v0 + 1, v0, v0 + 3, v0 + 2] : [v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3], q); if (l === 9) { fdx.set(idx.subarray(q, q + 6), qf); qf += 6; } q += 6;
    }
    const g = new THREE.BufferGeometry(); const a = new THREE.BufferAttribute(pos, 4); g.setAttribute('position', a); g.setAttribute('aux', new THREE.BufferAttribute(aux, 4)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 4, true)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(T / 2, 40, T / 2).multiplyScalar(200), 200 * 190);
    const h = new THREE.BufferGeometry(); for (const n in g.attributes) h.setAttribute(n, g.attributes[n]); h.setIndex(new THREE.BufferAttribute(fdx, 1)); h.boundingSphere = g.boundingSphere;
    const m = new THREE.Mesh(g, mat); m.userData.lod = [g, h, 420]; m.scale.setScalar(1 / 200); m.position.set(ox, -20, oz); m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); group.add(m);
  }
  const lines = paint(C); for (const m of lines.children || []) m.userData.max = 600; group.add(decks(C.decks, mat)); group.add(lines); group.paint = lines.children[0].material; group.lines = lines.children; group.soil = mat; if (!C.region) group.add(farLand(C));
  return group;
}

// --- elevated roads, railways and footbridges: slab and parapets
export function decks(list, mat) {
  const parts = new Map(), at = (x, z) => { const k = (x / 512 | 0) + ',' + (z / 512 | 0); return parts.get(k) || parts.set(k, new Buf()).get(k); };
  for (const d of list) {
    const P = new Path(d.p, d.b), [wl, wr] = d.w, n = P.n, foot = d.k > 2, top = d.k === 0 ? 10 : foot ? 11 : 12, B = at(d.p[0], d.p[1]); let prev = null;
    for (let i = 0; i < n; i++) {
      const L = P.at(P.c[i], -wl), R = P.at(P.c[i], wr), y = L.y, yr = R.y, tilt = (yr - y) / (wl + wr), nx = -L.dz, nz = L.dx, h = .95, T = foot ? .5 : 1.15, row = [];
      const add = (q, yy, a, b, c, l) => row.push(B.v(q.x, yy, q.z, a, b, c, l));
      add(L, y - (foot ? 0 : d.k * .2), -tilt * nx, 1, -tilt * nz, top); add(R, yr - (foot ? 0 : d.k * .2), -tilt * nx, 1, -tilt * nz, top);                                                  // 0 1 surface
      const lo = { x: L.x - nx * .3, z: L.z - nz * .3 }, ro = { x: R.x + nx * .3, z: R.z + nz * .3 };
      add(L, y, nx, 0, nz, 11); add(L, y + h, nx, 0, nz, 11); add(L, y + h, 0, 1, 0, 11); add(lo, y + h, 0, 1, 0, 11); add(lo, y + h, -nx, 0, -nz, 11); add(lo, y - T, -nx, 0, -nz, 11);      // 2-7 left parapet
      add(R, yr, -nx, 0, -nz, 11); add(R, yr + h, -nx, 0, -nz, 11); add(R, yr + h, 0, 1, 0, 11); add(ro, yr + h, 0, 1, 0, 11); add(ro, yr + h, nx, 0, nz, 11); add(ro, yr - T, nx, 0, nz, 11);        // 8-13 right
      add(lo, y - T, 0, -1, 0, 11); add(ro, yr - T, 0, -1, 0, 11);                                      // 14 15 underside
      add(lo, y, -nx, 0, -nz, 11); add(ro, yr, nx, 0, nz, 11);                                              // 16 17 slab edge where there is no parapet
      if (prev) {
        const f = (a, b) => B.quad(prev[a], prev[b], row[b], row[a]), pl = !foot && d.l[i - 1] === '1', pr = !foot && d.r[i - 1] === '1';      // footbridges have railings, see stations.js
        f(0, 1); f(15, 14);
        if (pl) { f(3, 2); f(5, 4); f(7, 6); } else f(7, 16);
        if (pr) { f(8, 9); f(10, 11); f(12, 13); } else f(17, 13);
      }
      prev = row;
    }
  }
  const g = new THREE.Group(); for (const b of parts.values()) { const m = b.mesh(mat); m.castShadow = true; g.add(m); } return g;
}

// --- thermoplastic road paint, worn by traffic
function paint(C) {
  const parts = new Map(); let B; const use = (x, z) => { const k = (x / 384 | 0) + ',' + (z / 384 | 0); B = parts.get(k); if (!B) parts.set(k, B = { p: [], u: [], i: [] }); };
  const vert = (x, y, z, u, v) => { B.p.push(x, y + .022, z); B.u.push(u, v); return B.p.length / 3 - 1; };
  const R = rng(5), G = C.ground;
  const line = (P, up, off, w, s0, s1, dash = 0, gap = 0, seed = R()) => {
    for (let s = s0; s < s1 - .3; s += dash ? dash + gap : 1e9) {
      const e = dash ? Math.min(s + dash, s1) : s1, k = Math.max(1, Math.ceil((e - s) / 5)); let pa, pb;
      for (let i = 0; i <= k; i++) { const t = s + (e - s) * i / k, a = P.at(t, off - w / 2), b = P.at(t, off + w / 2), ay = up ? a.y : G(a.x, a.z), by = up ? b.y : G(b.x, b.z), va = vert(a.x, ay, a.z, t, seed), vb = vert(b.x, by, b.z, t, seed + w); if (i) B.i.push(pa, pb, vb, pa, vb, va); pa = va; pb = vb; }
    }
  };
  const poly = (pts, o, dx, dz, tri, y) => { const v = pts.map(([f, r]) => { const x = o.x + dx * f - dz * r, z = o.z + dz * f + dx * r; return vert(x, y ?? G(x, z), z, x + z, r); }); for (const i of tri) B.i.push(v[i]); };
  const outs = new Map(); for (const [e, d, , , ang] of C.turns) { const k = e * 2 + d, f = outs.get(k) || 0; outs.set(k, f | (ang > .6 ? 2 : ang < -.6 ? 1 : 4)); }
  // angle sign: + turns right (clockwise seen from above, z south)
  const round = new Set(); for (const e of C.edges) if (e[10] & 4) round.add(e[0]).add(e[1]);
  C.edges.forEach((e, ei) => {
    const [ja, jb, F, Bk, cls, , , , , lw, bits, up, sa, sb, pts] = e, P = new Path(pts), a = sa + .2, b = P.length - sb - .2; if (cls > 12) return; use(pts[0], pts[1]);
    if (bits & 4) { for (let k = 1; k < F; k++) line(P, up, (k - F / 2) * lw, .11, 0, P.length, 1, 2); return; }
    // give way: two rows of dashes where a street comes to a roundabout
    for (const [j, s, dir, n, o0] of [[jb, b, 1, F, Bk ? -F * lw : -F * lw / 2], [ja, a, -1, Bk, 0]]) if (n && round.has(j) && !C.junctions[j][2] && b > a) for (let r = 0; r < 2; r++) for (let q = o0 + .2; q < o0 + n * lw - .5; q += 1.2) { const c = P.at(s - dir * r * .35, q + .3); poly([[-.08, -.3], [-.08, .3], [.08, .3], [.08, -.3]], c, c.dx, c.dz, [0, 1, 2, 0, 2, 3], up ? c.y : undefined); }
    if (b - a < 4) return;
    if (Bk) { if (cls <= 9 || F + Bk > 2) { line(P, up, -.11, .11, a, b); line(P, up, .11, .11, a, b); } else line(P, up, 0, .1, a, b, 3, 6); }
    for (let k = 1; k < F; k++) { const o = Bk ? -k * lw : (k - F / 2) * lw, m = Math.max(a, b - 24); line(P, up, o, .11, a, m, 3, 9); line(P, up, o, .11, m, b); }
    for (let k = 1; k < Bk; k++) { const m = Math.min(b, a + 24); line(P, up, k * lw, .11, a, m); line(P, up, k * lw, .11, m, b, 3, 9); }
    if (cls <= 3) { line(P, up, Bk ? -F * lw : -F * lw / 2, .12, a, b); line(P, up, Bk ? Bk * lw : F * lw / 2, .12, a, b); }
    const end = (j, s, dir, n, o0, key) => {       // stop line and lane arrows
      if (!C.junctions[j][2] || n < 1) return; const o = P.at(s), dx = o.dx * dir, dz = o.dz * dir, w = n * lw;
      const c = P.at(s, o0 + (Bk ? (dir > 0 ? -w / 2 : w / 2) : 0)); poly([[-.55, -w / 2 + .1], [-.55, w / 2 - .1], [-.1, w / 2 - .1], [-.1, -w / 2 + .1]], c, dx, dz, [0, 1, 2, 0, 2, 3], up ? c.y : undefined);
      const t = outs.get(ei * 2 + key) || 4; if (n < 2 && t !== 1 && t !== 2 || b - a < 22) return;
      for (let l = 0; l < n; l++) {                 // l = 0 is the left lane
        const q = P.at(s - dir * 13, o0 + (Bk ? (dir > 0 ? -w + (l + .5) * lw : w - (l + .5) * lw) : (-w / 2 + (l + .5) * lw) * dir)), m = l === 0 && t & 1 ? (t & 4 && n < 3 ? 5 : 1) : l === n - 1 && t & 2 ? (t & 4 && n < 3 ? 6 : 2) : t & 4 ? 4 : t & 1 ? 1 : 2, y = up ? q.y : undefined, tr = [0, 1, 2, 0, 2, 3];
        if (m & 4) { poly([[-2.4, -.09], [-2.4, .09], [1.2, .09], [1.2, -.09]], q, dx, dz, tr, y); poly([[1.2, -.34], [1.2, .34], [2.5, 0]], q, dx, dz, [0, 1, 2], y); } else poly([[-2.4, -.09], [-2.4, .09], [.6, .09], [.6, -.09]], q, dx, dz, tr, y);
        for (const [bit, g] of [[1, -1], [2, 1]]) if (m & bit) { poly(g > 0 ? [[.2, .05], [.2, .6], [.55, .6], [.55, .05]] : [[.2, -.6], [.2, -.05], [.55, -.05], [.55, -.6]], q, dx, dz, tr, y); poly(g > 0 ? [[-.35, .6], [.375, 1.25], [1.1, .6]] : [[-.35, -.6], [1.1, -.6], [.375, -1.25]], q, dx, dz, [0, 1, 2], y); }
      }
    };
    end(jb, b, 1, F, 0, 1); if (Bk) end(ja, a, -1, Bk, 0, 0);
  });
  for (const [ax, az, bx, bz, kind] of C.crossings) {
    if (!kind) continue; use(ax, az); const l = Math.hypot(bx - ax, bz - az); if (l < 2) continue; const dx = (bx - ax) / l, dz = (bz - az) / l, P = new Path([ax, az, 0, bx, bz, 0]);
    if (kind === 1) { line(P, 0, -1.6, .2, .1, l - .1); line(P, 0, 1.6, .2, .1, l - .1); } else for (let s = .5; s < l - .5; s += 1.05) { const c = P.at(s); poly([[-.27, -1.8], [-.27, 1.8], [.27, 1.8], [.27, -1.8]], c, dx, dz, [0, 1, 2, 0, 2, 3]); }
  }
  const mat = material('paint', { color: 0xffffff, roughness: .62, transparent: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -30, depthWrite: false, side: THREE.DoubleSide }, {
    vpars: 'varying vec3 vW;', vertex: { project_vertex: 'vW = transformed;' }, fragment: { clipping_planes_pars_fragment: 'varying vec3 vW;' + RELIEF,
      map_fragment: 'vec2 dug = thing(mat2(.99911813, .04198765, -.04198765, .99911813)*vW.xz, log2(max(length(fwidth(vW.xz))*32., 1.))); vec4 a = texture2D(cNoise, vW.xz/3.3), b = texture2D(cNoise, vW.xz/27.), c = texture2D(cStone, vW.xz/.6); float wear = a.r*.42 + b.r*.45 + c.b*.3; diffuseColor.rgb = vec3(.62,.615,.58)*(.7 + .35*c.b)*(1. - .25*a.g); diffuseColor.a = (1. - smoothstep(.56, .8, wear))*.93*(1. - smoothstep(.1, .3, dug.y))*(1. - smoothstep(.012, .03, -dug.x));' } });
  const g = new THREE.Group(); g.renderOrder = 1; for (const b of parts.values()) { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); q.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b.p.length).map((_, i) => i % 3 === 1 ? 127 : 0), 3, true)); q.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); q.setIndex(b.i); const m = new THREE.Mesh(q, mat); m.receiveShadow = true; m.renderOrder = 1; g.add(m); }
  return g;
}

// --- hills and shores beyond the drivable area
function farLand(C) {
  const [WX, WZ] = C.wide, [w, h, c] = C.wgrid, g = new THREE.PlaneGeometry((w - 1) * c, (h - 1) * c, w - 1, h - 1).rotateX(-Math.PI / 2).translate(WX + (w - 1) * c / 2, 0, WZ + (h - 1) * c / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, C.ground(p.getX(i), p.getZ(i))); g.computeVertexNormals();
  const cover = new THREE.DataTexture(C.A.cover.map((v) => v * 100), C.cover[0], C.cover[1], THREE.RedFormat); cover.magFilter = cover.minFilter = THREE.LinearFilter; cover.unpackAlignment = 1; cover.needsUpdate = true;
  const [X0, Z0, NX, NZ] = C.play;
  const m = new THREE.Mesh(g, material('far', { roughness: 1 }, { uniforms: { cover: { value: cover }, wr: { value: new THREE.Vector4(WX, WZ, 1 / (C.cover[0] * 8), 1 / (C.cover[1] * 8)) } }, vpars: 'varying vec3 vW;', vertex: { project_vertex: 'vW = transformed;' },
    fragment: { clipping_planes_pars_fragment: 'varying vec3 vW; uniform sampler2D cover; uniform vec4 wr;', map_fragment: `
      if(vW.x > ${(X0 + 1).toFixed(1)} && vW.z > ${(Z0 + 1).toFixed(1)} && vW.x < ${(X0 + NX - 1).toFixed(1)} && vW.z < ${(Z0 + NZ - 1).toFixed(1)}) discard;
      vec4 n = texture2D(cNoise, vW.xz/170.), k = texture2D(cNoise, vW.xz/31.); float cv = texture2D(cover, (vW.xz - wr.xy)*wr.zw + (k.rg - .5)*.0012).r*2.55; if(cv < .42) discard;
      vec3 tree = mix(vec3(.018,.034,.012), vec3(.05,.07,.024), k.r)*(.5 + k.g); vec3 town = mix(vec3(.16,.14,.12), vec3(.24,.17,.13), k.g)*(.6 + .6*k.b);
      diffuseColor.rgb = mix(mix(town, tree, smoothstep(.45, .7, n.r*.6 + k.r*.5)), tree, smoothstep(1.2, 1.7, cv));` } })); m.frustumCulled = false; return m;
}
