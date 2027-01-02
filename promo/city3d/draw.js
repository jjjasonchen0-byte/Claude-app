// Draws film frames of the toy city: each frame from its own state (film.js), with depth of field and, when the
// camera or the rides move fast, motion blur from several moments inside the frame.
import { THREE, U, build, smooth } from './scene.js';
import { cam as camAt, state as stateAt, W, H } from './film.js';

const QUAD = new THREE.PlaneGeometry(2, 2), OC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const pass = (fs, uniforms) => { const m = new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `precision highp float; varying vec2 v; ${fs}` }); const s = new THREE.Scene(); s.add(new THREE.Mesh(QUAD, m)); return { s, m }; };
let SUN; const DAY = { sun: U.uSunC.value.toArray(), sky: U.uSky.value.toArray() };
let R, world, cam, rt, lite, acc, tmp, P = {}, size;
window.setup = async (scale = 1, opt = {}) => {
  size = [Math.round(W * scale), Math.round(H * scale)];
  R = new THREE.WebGLRenderer({ antialias: false, stencil: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); R.setPixelRatio(1); R.setSize(...size); R.outputColorSpace = THREE.LinearSRGBColorSpace; R.autoClear = false; document.body.append(R.domElement);
  const depth = new THREE.DepthTexture(...size, THREE.UnsignedInt248Type); depth.format = THREE.DepthStencilFormat;
  rt = new THREE.WebGLRenderTarget(...size, { samples: opt.samples ?? 4, stencilBuffer: true, depthBuffer: true, depthTexture: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  // (a frame made of many moments needs no smoothing within each: every moment is shifted by part of a pixel instead)
  const depth2 = new THREE.DepthTexture(...size, THREE.UnsignedInt248Type); depth2.format = THREE.DepthStencilFormat;
  lite = new THREE.WebGLRenderTarget(...size, { stencilBuffer: true, depthBuffer: true, depthTexture: depth2, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  acc = new THREE.WebGLRenderTarget(...size, { type: THREE.HalfFloatType, depthBuffer: false }); tmp = new THREE.WebGLRenderTarget(...size, { type: THREE.HalfFloatType, depthBuffer: false });
  world = await build('', opt); SUN = U.uSunDir.value.toArray(); cam = new THREE.PerspectiveCamera(30, W / H, 20, 70000);
  P.sky = pass('uniform vec3 a, b; uniform float hz; void main(){ gl_FragColor = vec4(mix(a, b, smoothstep(hz, hz + .5, v.y)), 1.0); }', { hz: { value: 0 }, a: { value: new THREE.Color('#e6f0fa') }, b: { value: new THREE.Color('#a4d0fb') } });
  // depth of field: each pixel gathers its neighbours by how far out of focus it is (a model seen through a macro lens)
  P.dof = pass(`uniform sampler2D t, d; uniform vec2 px; uniform float near, far, focus, amount, maxR, taps, turn; float lin(vec2 p){ float z = texture2D(d, p).r * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
    float coc(float z){ return clamp(abs(1.0 - focus / z) * amount, 0.0, maxR); }
    void main(){ float z = lin(v), c = coc(z); vec3 s = texture2D(t, v).rgb; float w = 1.0; if (amount > 0.01) for (int i = 1; i < 34; i++) { if (float(i) > taps) break; float r = sqrt((float(i) - .5 * step(taps, 32.0)) / taps) * maxR, a = float(i) * 2.39996 + turn; vec2 o = vec2(cos(a), sin(a)) * r; vec2 p = v + o * px; float zz = lin(p), cc = coc(zz); float k = zz > z ? min(cc, c * 2.0) : cc; float m = smoothstep(r - 1.0, r + 1.0, k); s += texture2D(t, p).rgb * m; w += m; } gl_FragColor = vec4(s / w, 1.0); }`,
    { t: { value: rt.texture }, d: { value: depth }, px: { value: new THREE.Vector2(1 / size[0], 1 / size[1]) }, near: { value: 20 }, far: { value: 70000 }, focus: { value: 1000 }, amount: { value: 0 }, maxR: { value: 12 * scale }, taps: { value: 33 }, turn: { value: 0 } });
  P.add = pass('uniform sampler2D t; uniform float k; void main(){ gl_FragColor = vec4(texture2D(t, v).rgb * k, k); }', { t: { value: tmp.texture }, k: { value: 1 } }); P.add.m.blending = THREE.CustomBlending; P.add.m.blendSrc = THREE.OneFactor; P.add.m.blendDst = THREE.OneFactor; P.add.m.transparent = true;
  P.out = pass(`uniform sampler2D t; uniform float vig; void main(){ vec3 c = texture2D(t, v).rgb; c = pow(c, vec3(1.0)); float l = dot(c, vec3(.3, .59, .11)); c = mix(vec3(l), c, 1.0 + .14 * vig); vec2 q = v - .5; c *= 1.0 - vig * .10 * smoothstep(.35, .95, length(q * vec2(.9, 1.0)) * 1.25); gl_FragColor = vec4(c, 1.0); }`, { t: { value: acc.texture }, vig: { value: 1 } });
  return { max: R.capabilities.maxTextureSize, samples: R.capabilities.maxSamples, tris: null };
};
const V = new THREE.Vector3();
function pose(f) {
  const c = camAt(f, world), d2 = Math.PI / 180, yaw = c.yaw * d2, pit = c.pitch * d2; const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pit), -Math.sin(pit), -Math.cos(yaw) * Math.cos(pit));
  const T = new THREE.Vector3(c.x, c.y, c.z); cam.position.copy(T).addScaledVector(dir, -c.dist); cam.up.set(Math.sin(yaw) * Math.sin(pit + .0001), Math.cos(pit), -Math.cos(yaw) * Math.sin(pit)); cam.lookAt(T); cam.fov = c.fov; cam.near = Math.max(8, c.dist * .05); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  // (the sky starts at the horizon, in the haze's own colour)
  const hz = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(1e6).add(cam.position).project(cam); P.sky.m.uniforms.hz.value = pit > 1.2 ? 2 : (hz.y + 1) / 2;
  return c;
}
function put(f) {
  const s = stateAt(f, world); U.uTime.value = f / 30; U.uY.value = s.uY; U.uBank.value = s.bank; U.uFlat.value = s.flat; U.uMap.value = s.map; U.uFogD.value.set(s.fog[0], s.fog[1]);
  const q = s.dusk ? 1 : 0; U.uSunDir.value.set(...(q ? [-.34, .40, .85] : SUN)).normalize(); U.uSunC.value.setRGB(...(q ? [.56, .36, .13] : DAY.sun)); U.uSky.value.setRGB(...(q ? [.62, .60, .74] : DAY.sky)); U.uFog.value.set(q ? '#fde2c8' : '#e6f0fa'); U.uWater.value.set(q ? '#bccbe8' : '#a6d2f5'); P.sky.m.uniforms.a.value.set(q ? '#fde2c8' : '#e6f0fa'); P.sky.m.uniforms.b.value.set(q ? '#9fc0ee' : '#a4d0fb');
  for (const k in world.R) { const r = world.R[k], h = s.at[k]; r.u.uHead.value = h; r.u.uA.value = s.line; r.meshes.forEach((m) => { m.visible = h > 1 && s.line > .01; }); }
  const place = (m, r, h, k, lift = 0) => { const p = r.at(h); m.visible = s.ride[lift === 'never' ? 0 : m.userData.who] > .01; const q = s.ride[m.userData.who]; m.position.set(p.x, p.y * s.uY - (m.userData.sink || 0), p.z); m.rotation.y = r.head(h, m.userData.look || 14); const dist = cam.position.distanceTo(m.position); const kk = Math.max(k, dist * (m.userData.kd || 0.0006)) * q; m.scale.setScalar(kk); return kk; };
  const ry = world.rides; ry.ryan[0].userData = { who: 'ryan', look: 70, kd: .00052, sink: 13 * s.bank }; ry.emily[0].userData = { who: 'emily', look: 22, kd: .0026 }; ry.jake[0].userData = { who: 'jake', look: 16, kd: .016 };
  // (each line ends at the back of its ride, not through it)
  const tail = (k, d) => { world.R[k].u.uHead.value = Math.max(0, s.at[k] - d * Math.min(1, s.ride[k] * 1.4)); };
  tail('ryan', 33 * place(ry.ryan[0], world.R.ryan, s.at.ryan, 1.5)); tail('emily', 6 * place(ry.emily[0], world.R.emily, s.at.emily, 3.0)); tail('jake', .5 * place(ry.jake[0], world.R.jake, s.at.jake, 15));
  ry.you.forEach((m, i) => { m.userData = { who: 'you', look: 12, kd: .0024 }; const kk = place(m, world.R.you, s.at.you, 2.8); const back = s.at.you - i * 10.6 * kk / Math.max(.01, s.ride.you); if (i === 0) tail('you', 26 * kk); if (i) { const r = world.R.you, p = r.at(Math.max(0, back)); m.position.set(p.x, p.y * s.uY, p.z); m.rotation.y = r.head(Math.max(0, back), 12); } });
  for (const m of world.sails) { const u = m.userData; const a = u.a + Math.sin(f / 90 + u.a) * .25; m.position.set(u.x + Math.cos(a) * u.v * f / 30, -12 * s.bank + Math.sin(f / 24 + u.a * 3) * .4, u.z - Math.sin(a) * u.v * f / 30); m.rotation.set(Math.sin(f / 30 + u.a) * .06, a, 0); m.scale.setScalar(u.k * Math.max(.001, s.props)); m.visible = s.props > .01; }
  world.marks.scale.y = Math.max(.001, s.uY); world.marks.visible = s.uY > .02;
  return s;
}
/** Where a spot in the world shows in the picture (film px, 1080 wide), and how many px a metre covers there. */
const project = (x, y, z) => { V.set(x, y, z); const d = V.clone().sub(cam.position).dot(cam.getWorldDirection(new THREE.Vector3())); V.project(cam); return [+((V.x + 1) / 2 * W).toFixed(2), +((1 - V.y) / 2 * H).toFixed(2), +(H / 2 / Math.tan(cam.fov * Math.PI / 360) / d).toFixed(5)]; };
const TALL = { ryan: 23, emily: 4, you: 4.2, jake: 2.1 };
window.labels = (f) => { pose(f); const s = put(f), o = {}; for (const k in world.R) { const r = world.R[k], a = r.at(0), m = world.rides[k][0], h = m.position, t = TALL[k] * m.scale.y; o[k] = { home: project(a.x, a.y * s.uY, a.z), ride: project(h.x, h.y, h.z), top: project(h.x, h.y + t, h.z) }; } o.meet = project(world.routes.meet[0], 0, world.routes.meet[1]); return o; };
window.draw = (f, n = 1) => {
  cam.clearViewOffset();
  let first = true; const c0 = camAt(f, world);
  R.setRenderTarget(acc); R.setClearColor(0x000000, 0); R.clear();
  for (let i = 0; i < n; i++) {
    const ff = n > 1 ? f + ((i + .5) / n - .5) * .55 : f; pose(ff); const s = put(ff);
    const many = n >= 5, to = many ? lite : rt; P.dof.m.uniforms.t.value = to.texture; P.dof.m.uniforms.d.value = to.depthTexture; P.dof.m.uniforms.taps.value = many ? 11 : 33; P.dof.m.uniforms.turn.value = many ? i * 1.13 : 0;
    if (many) { const h = (i * .618034) % 1 - .5, g = (i + .5) / n - .5; cam.setViewOffset(size[0], size[1], h, g, size[0], size[1]); }
    R.setRenderTarget(to); R.clear(true, true, true); R.render(P.sky.s, OC); R.clearDepth(); R.render(world.scene, cam);
    P.dof.m.uniforms.near.value = cam.near; P.dof.m.uniforms.far.value = cam.far; P.dof.m.uniforms.focus.value = c0.focus ?? c0.dist; P.dof.m.uniforms.amount.value = (c0.dof ?? 10) * size[0] / W; P.out.m.uniforms.vig.value = 1 - s.flat;
    R.setRenderTarget(tmp); R.render(P.dof.s, OC); P.add.m.uniforms.k.value = 1 / n; R.setRenderTarget(acc); R.render(P.add.s, OC); first = false; if (many) cam.clearViewOffset();
  }
  void first; R.setRenderTarget(null); R.render(P.out.s, OC); R.getContext().finish(); return R.info.render.triangles;
};
window.shot = (q = .93) => R.domElement.toDataURL('image/jpeg', q);
void smooth;
window.lens = () => Object.fromEntries(Object.entries(world.R).map(([k, r]) => [k, r.L]));
