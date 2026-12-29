import * as THREE from 'three';
import { dirty } from './grime.js';
// Clear headlamps for the cars you drive. `eyes`: where the lamps are on one side of the car, [across, up, radius, 1 = projector lens, else a bulb in a bowl], measured on the models (metres).
// `clear`: the model's lamp is one flat piece, so it becomes the glass and everything behind it is drawn by the shader. Otherwise each eye is a disc set into the model's own lamp.
// `rest`: how bright the model's other lamp parts (light strips) shine beside the lamps themselves.
const LAMPS = {
  eqe: { eyes: [[.67, .715, .034, 1], [.805, .73, .034, 1]], rest: .35 }, ranger: { eyes: [[.741, 1.044, .034, 1]], rest: .3 }, bt50: { eyes: [[.7675, 1.054, .026, 1]], rest: .35 }, tiguan: { eyes: [[.7075, .7775, .036, 1], [.545, .738, .022]], rest: 0 },
  hilux: { clear: 1, eyes: [[.524, .956, .048], [.729, .97, .056]] }, amarok: { clear: 1, eyes: [[.571, .8875, .06], [.72, .9375, .076]] }, landrover: { clear: 1, eyes: [[.4875, .785, .072], [.655, .891, .028]] },
  cx5: { clear: 1, eyes: [[.765, .843, .05, 1], [.645, .808, .042]] }, commodore: { clear: 1, eyes: [[.705, .806, .058, 1], [.565, .79, .055]] }, mazda3: { eyes: [[.714, .6825, .03, 1]], rest: .05 }, mazda3h: { clear: 1, eyes: [[.74, .727, .05, 1], [.625, .672, .04]] },
  corolla: { eyes: [[.479, .581, .04]] }, micra: { clear: 1, eyes: [[.5425, .676, .06]] }, volvo240: { clear: 1, eyes: [[.415, .65, .078], [.575, .65, .078]] }, golf: { eyes: [[.441, .599, .043], [.629, .6125, .026, 1]] }, a45: { eyes: [[.7025, .65, .032, 1]], rest: .3 },
  ek9: { clear: 1, eyes: [[.55, .582, .058], [.70, .588, .05]] }, wrx: { clear: 1, eyes: [[.545, .635, .066], [.685, .652, .056, 1]] }, evo: { eyes: [[.4775, .634, .034], [.5825, .66, .05, 1], [.706, .6775, .042]], rest: 0 }, e46: { eyes: [[.429, .634, .045], [.5825, .634, .04, 1]], rest: .1 },
  r32: { eyes: [[.4075, .6125, .04], [.545, .6125, .04]], rest: 0 }, r34: { clear: 1, eyes: [[.457, .64, .052], [.592, .643, .054, 1]] }, rx7: { clear: 1, eyes: [[.61, .806, .064]] }, mx5: { clear: 1, eyes: [[.5, .7275, .074]] },
  z32: { clear: 1, eyes: [[.39, .62, .036], [.505, .62, .036], [.6175, .625, .034, 1]] }, z240: { eyes: [[.66, .535, .086]], rest: .006 }, model3: { clear: 1, eyes: [[.735, .735, .04, 1], [.64, .705, .032, 1]] },
};
const PARS = /* glsl */`uniform vec4 gEye[3]; uniform float gLit; vec3 lampN = vec3(0., 0., 1.); vec4 lampC = vec4(0.); float lampOn = 0.;
// one look through the glass: p where the eye meets it, e towards the eye. The bowls, bulbs and lenses lie at their own depths, so they shift against each other
void lampIn(vec2 p, vec3 e){
  vec2 s = e.xy/max(e.z, .35); float px = max(fwidth(p.x), fwidth(p.y)), deep = .03; vec2 h = p - s*deep; float rib = sin(h.y*520.)*smoothstep(.006, .002, px); lampC = vec4(vec3(.16,.165,.175), .28); lampN = normalize(vec3(0., rib*.35, 1.)); float bright = 0.;
  for(int i = 0; i < 3; i++){ vec4 g = gEye[i]; float r = abs(g.z); if(r < .001) continue; vec2 m = (p - s*r*.22 - g.xy)/r; float d = length(m), soft = px/r; if(d > 1.09 + soft) continue; vec3 c, n; float rough, on;
    if(d > 1.) { c = vec3(.62); rough = .1; n = normalize(vec3(m*(d - 1.045)*18., 1.)); on = .03; }      // the chrome rim
    else if(g.z < 0.){ vec2 q = (p - s*r*.45 - g.xy)/r; float a = length(q)/.7; if(a < 1.){ c = vec3(.10,.11,.13); rough = .03; n = normalize(vec3(q*1.5, 1.)); on = 5.*smoothstep(1.02, .5, a) + 16.*exp(-dot(q*vec2(1.7, 2.6), q*vec2(1.7, 2.6))*3.); } else { c = vec3(.09); rough = .3; n = normalize(vec3(-m*.8, 1.)); on = .10; } }
    else { vec2 q = (p - s*r*.85 - g.xy)/r, b = (p - s*r*.45 - g.xy)/r; float l = min(length(q), 1.), a = atan(q.y, q.x), f = (floor(a*2.546) + .5)/2.546; a = mix(a, f, .8*smoothstep(.05, .015, soft)); c = vec3(.86,.87,.89); rough = .09; n = normalize(vec3(-vec2(cos(a), sin(a))*(.2 + 1.05*l), .8)); on = .5 + 5.5*pow(max(0., dot(n, normalize(vec3(-e.xy*.4, 1.)))), 5.)*(1. - .45*l);
      if(length(b) < .2){ c = length(b) < .13 ? vec3(.30,.31,.33) : vec3(.75); rough = .06; n = normalize(vec3(b*4., 1.)); on = 24.; } }
    float k = smoothstep(1.09 + soft, 1.09 - soft, d); lampC = mix(lampC, vec4(c, rough), k); lampN = mix(lampN, n, k); bright = mix(bright, on, k); }
  lampN = normalize(lampN); lampOn = bright; }
`;
// base: a layer of glass (clearcoat) with the car's own outside, over what is seen through it
const AT = { map_fragment: '{ float s = vG.x < 0. ? -1. : 1.; vec3 e = normalize(vViewPosition)*normalMatrix; lampIn(vec2(vG.x*s, vG.y), vec3(e.x*s, e.y, max(e.z, 0.))); lampN.x *= s; diffuseColor.rgb = mix(lampC.rgb, diffuseColor.rgb, gDirt); }', roughnessmap_fragment: 'roughnessFactor = mix(lampC.a, roughnessFactor, max(gDirt, gWet));', metalnessmap_fragment: 'metalnessFactor = (lampC.r < .14 ? .1 : .95)*(1. - gDirt);', normal_fragment_maps: 'normal = normalize(normalMatrix*lampN + gBump*.3);', emissivemap_fragment: 'totalEmissiveRadiance += vec3(1.,.95,.86)*lampOn*gLit*(1. - .7*gDirt)*(1. - smoothstep(.10, .16, vDent));' };

// -> { lit(on), at: middle of the lamps } for the car's batched body
export function headlamps(id, shell, M) {
  const L = LAMPS[id]; if (!L) return null; const U = { gEye: { value: [0, 1, 2].map((i) => { const [x = 0, y = 0, r = 0, lens] = L.eyes[i] || []; return new THREE.Vector4(x, y, lens ? -r : r, 0); }) }, gLit: { value: 0 } }, mat = new THREE.MeshPhysicalMaterial({ name: 'Headlight clear', clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.4 }); dirty(mat, { key: 'lamp', pars: PARS, at: AT, uniforms: U });
  if (L.clear) for (const m of shell.children) { if (m.material.name === 'Headlight') m.material = mat; } else {
    const solid = shell.children.filter((m) => !/Lamp glass|Headlight clear|lining/.test(m.material.name)).map((m) => m.geometry), tris = []; for (const g of solid) { const P = g.attributes.position, I = g.index.array; for (let i = 0; i < I.length; i += 3) { const t = [I[i], I[i + 1], I[i + 2]].map((j) => [P.getX(j), P.getY(j), P.getZ(j)]); if (t[0][2] > 1 && t.some((v) => L.eyes.some(([x, y, r]) => Math.abs(Math.abs(v[0]) - x) < r + .3 && Math.abs(v[1] - y) < r + .3))) tris.push(t); } }
    const front = (x, y) => { let z = 0; for (const [a, b, c] of tris) { const bx = b[0] - a[0], by = b[1] - a[1], cx = c[0] - a[0], cy = c[1] - a[1], d = bx * cy - by * cx; if (Math.abs(d) < 1e-9) continue; const u = ((x - a[0]) * cy - (y - a[1]) * cx) / d, v = (bx * (y - a[1]) - by * (x - a[0])) / d; if (u >= 0 && v >= 0 && u + v <= 1) z = Math.max(z, a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2])); } return z; };
    const p = [], n = [], ix = []; for (const [x0, y, r0] of L.eyes) for (const s of [1, -1]) { const x = x0 * s, r = r0 * 1.09, z = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => front(x + a, y + b)), flat = (v) => Math.max(-.6, Math.min(.6, v)), dx = flat((z[1] - z[2]) / r / 2), dy = flat((z[3] - z[4]) / r / 2), l = Math.hypot(dx, dy, 1), top = Math.max(z[0], (z[1] + z[2]) / 2, (z[3] + z[4]) / 2) + .003, o = p.length / 3; for (let k = 0; k <= 28; k++) { const a = k * Math.PI / 14, u = k && Math.cos(a) * r, v = k && Math.sin(a) * r; p.push(x + u, y + v, top + dx * u + dy * v); n.push(-dx / l, -dy / l, 1 / l); if (k) ix.push(o, o + k, o + k % 28 + 1); } }
    const g = new THREE.BufferGeometry(), N = p.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('aGrime', new THREE.BufferAttribute(new Uint8Array(N).fill(20), 1, true)); g.setAttribute('aBody', new THREE.BufferAttribute(new Uint8Array(N).fill(1), 1)); g.setIndex(ix); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; shell.add(m);
  }
  let z = 0, n = 0; for (const m of shell.children) if (m.material === mat) { const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i++) if (P.getZ(i) > 1) { z += P.getZ(i); n++; } } const mean = (i) => L.eyes.reduce((a, e) => a + e[i], 0) / L.eyes.length;
  M[mat.name] = mat; return { at: [mean(0), mean(1), z / n], lit(on) { U.gLit.value = on ? 1 : 0; return L.clear ? 0 : L.rest ?? 1; } };
}
