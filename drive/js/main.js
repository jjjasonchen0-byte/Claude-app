import * as THREE from 'three';
import { loadCity } from './data.js';
import { CITY } from './gpu.js';
import { CityLight } from './light.js';
import { Sky } from './sky.js';
import { makeTextures } from './textures.js';
import { buildGround } from './ground.js';
import { buildBuildings } from './buildings.js';
import { Horizon, cullTiles, setFrustum, tagTiles } from './cull.js';
import { Post } from './post.js';
import { buildLandmarks } from './landmarks.js';
import { Water } from './water.js';

const Q = new URLSearchParams(location.search), TIERS = [
  { name: 'Low', msaa: 0, ao: 0, vol: 8, shadow: 1024, dpr: 1, steps: 0 }, { name: 'Medium', msaa: 2, ao: 0, vol: 10, shadow: 1536, dpr: 1.35, steps: 6 },
  { name: 'High', msaa: 4, ao: 8, vol: 14, shadow: 2048, dpr: 1.75, steps: 9, blur: 1, mirror: .5 }, { name: 'Ultra', msaa: 4, ao: 14, vol: 24, shadow: 3072, dpr: 2, steps: 12, blur: 1, mirror: .7 }];
const q = TIERS[Q.get('q') ?? 2];
const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas'), antialias: false, powerPreference: 'high-performance' }); renderer.info.autoReset = false;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, .25, 9000);
const t0 = performance.now(), log = (m) => console.log((performance.now() - t0 | 0) + ' ms', m);
const C = await loadCity(); log('data');
const tex = makeTextures(renderer, q.steps > 6); CITY.cNoise.value = tex.noise; CITY.cStone.value = tex.stone;
const light = new CityLight(renderer, C), sky = new Sky(renderer, tex.noise); log('light');
light.setLamps(C.lamps.map(([x, z]) => [x, z, 17, .95, .72, .46]));
const ground = buildGround(C, tex); log('ground'); const buildings = buildBuildings(C); log('buildings');
const marks = buildLandmarks(C), water = new Water(C, tex, q); log('landmarks');
scene.add(sky.dome, ground, buildings, marks, water.mesh); tagTiles(ground); tagTiles(buildings);
const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.setScalar(q.shadow); Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 1, far: 500 }); sun.shadow.normalBias = .06; sun.shadow.bias = -.0004; scene.add(sun, sun.target);
const H = new Horizon(C), post = new Post(renderer, sky.map.texture, q);
function setTime(h) { const s = sky.set(h); light.setSun(s.dir); scene.environment = s.env; sun.color.copy(s.col); const u = post.final.uniforms; u.eMin.value = THREE.MathUtils.lerp(.16, .9, s.night); u.eMax.value = THREE.MathUtils.lerp(1.5, 2.6, s.night); post.glow = THREE.MathUtils.lerp(4.5, .9, s.night); post.cut = true; post.vol.uniforms.dens.value = THREE.MathUtils.lerp(.00019, .0005, s.night); return s; }
let S = setTime(+(Q.get('t') ?? 16.2)); log('time');
const cv = (Q.get('cam') || '-205,20,60,0,0').split(',').map(Number);
function frame(dt = 1 / 60) {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, q.dpr); renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); post.size(w * dpr | 0, h * dpr | 0); camera.aspect = w / h; camera.updateProjectionMatrix();
  camera.position.set(cv[0], cv[1] < 1000 ? cv[1] : 0, cv[2]); if (Q.has('agl')) camera.position.y += C.ground(cv[0], cv[2]); camera.rotation.set(cv[4] * Math.PI / 180, -cv[3] * Math.PI / 180, 0, 'YXZ'); camera.updateMatrixWorld();
  setFrustum(camera); H.update(camera.position); const hid = cullTiles(ground, H) + cullTiles(buildings, H);
  sun.target.position.copy(camera.position); sun.position.copy(camera.position).addScaledVector(S.dir, 250); renderer.info.reset(); water.mirror(renderer, scene, camera, post.w, post.h, [ground]); post.render(scene, camera, dt); return { hid, ...post.info };
}
console.log(JSON.stringify(frame())); document.title = 'ready'; window.__app = { CITY, light, renderer, post, frame, cv, C, setTime: (h) => { S = setTime(h); }, H, THREE, scene, camera };
