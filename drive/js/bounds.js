import * as THREE from 'three';
// Where the car may not go: the water's edge and the rim of the map. Each is a striped barrier that shows from about 55 m and
// fades as you drive up to it, so it warns from afar and does not fill the windscreen up close.
const RIM = 14, HIGH = 1.5;                               // the car's middle stops 14 m from the end of the data (js/player.js)
export const shoreline = (C) => { const [X, Z, W, D] = C.play, inside = (x, z) => x > X + RIM && z > Z + RIM && x < X + W - RIM && z < Z + D - RIM, out = []; for (const q of C.rings('quay', 100)) for (let i = 0; i + 1 < q.length; i++) { const [ax, az] = q[i], [bx, bz] = q[i + 1]; if (inside(ax, az) || inside(bx, bz)) out.push([ax, az, bx, bz]); } return out; };
export function buildBounds(C, shore) {
  const [X0, Z0, W, D] = C.play, r = 2.45, [x0, z0, x1, z1] = C.limits ? [C.limits[0] - r, C.limits[1] - r, C.limits[2] + r, C.limits[3] + r] : [X0 + RIM - r, Z0 + RIM - r, X0 + W - RIM + r, Z0 + D - RIM + r], pos = [], uv = [], idx = []; let run = 0;
  const panel = (ax, az, bx, bz, ay, by) => { const l = Math.hypot(bx - ax, bz - az), o = pos.length / 3; if (l < .01) return; pos.push(ax, ay, az, bx, by, bz, bx, by + HIGH, bz, ax, ay + HIGH, az); uv.push(run, 0, run + l, 0, run + l, 1, run, 1); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); run += l; };
  const rim = [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]];
  for (const [ax, az, bx, bz] of rim) { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 4), at = (i) => [ax + (bx - ax) * i / n, az + (bz - az) * i / n]; for (let i = 0; i < n; i++) { const [px, pz] = at(i), [qx, qz] = at(i + 1); panel(px, pz, qx, qz, C.ground(px, pz) + .1, C.ground(qx, qz) + .1); } }
  // a road on a bridge or viaduct gets its own piece, across the deck
  for (const d of C.decks) { if (d.k) continue; const p = d.p; for (let i = 0; i + 5 < p.length; i += 3) for (const [ax, az, bx, bz] of rim) { const flat = az === bz, a = flat ? p[i + 1] - az : p[i] - ax, b = flat ? p[i + 4] - az : p[i + 3] - ax; if (a * b >= 0) continue; const t = a / (a - b), x = p[i] + (p[i + 3] - p[i]) * t, z = p[i + 1] + (p[i + 4] - p[i + 1]) * t, y = p[i + 2] + (p[i + 5] - p[i + 2]) * t + .1, along = Math.abs(flat ? p[i + 4] - p[i + 1] : p[i + 3] - p[i]) / Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1]), w = Math.min(30, Math.max(...d.w) / Math.max(along, .2)); flat ? panel(x - w, z, x + w, z, y, y) : panel(x, z - w, x, z + w, y, y); } }
  for (const [ax, az, bx, bz] of shore) panel(ax, az, bx, bz, C.ground(ax, az) + .1, C.ground(bx, bz) + .1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const u = { car: { value: new THREE.Vector3() }, light: { value: new THREE.Color() } };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, transparent: true, depthWrite: false, vertexShader: 'varying vec3 w; varying vec2 p; void main(){ w = position; p = uv; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.); }',
    fragmentShader: `uniform vec3 car, light; varying vec3 w; varying vec2 p; void main(){
      float d = distance(w.xz, car.xz), a = mix(.12, .85, smoothstep(3., 34., d))*smoothstep(56., 44., d)*smoothstep(7., 4., abs(w.y - car.y)); if(a < .004) discard;
      vec2 q = vec2(p.x, p.y*${HIGH.toFixed(1)}); float s = (q.x + q.y)/1.3, e = fwidth(s)*1.2, line = abs(fract(s) - .5), bar = 1. - smoothstep(.25 - e, .25 + e, line);     // leaning bars with gaps between them
      float mid = abs(p.y - .5), ends = smoothstep(.5, .5 - fwidth(p.y)*1.5, mid); gl_FragColor = vec4(mix(vec3(1.,.78,.70), vec3(.90,.02,.05), step(.5, fract(s*.5)))*light, a*bar*ends); }` }));
  mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.u = u; return mesh;
}
