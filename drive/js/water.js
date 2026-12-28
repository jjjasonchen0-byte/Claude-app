import * as THREE from 'three';
import { material, target } from './gpu.js';
// The harbour: planar reflection, flow-mapped turbulent waves, see-through shallows with caustics along the quays, foam, ferry wakes
export class Water {
  constructor(C, tex, q) {
    this.C = C; this.q = q; this.on = false; const V = (value) => ({ value }), u = this.u = { tWave: V(tex.water), tMirror: V(null), mMat: V(new THREE.Matrix4()), mirror: V(0), wakes: V(Array.from({ length: 6 }, () => new THREE.Vector4(1e6, 0, 0, 1))) };
    const g = new THREE.PlaneGeometry(26000, 26000, 40, 40).rotateX(-Math.PI / 2).translate(80, 0, -440);
    this.mesh = new THREE.Mesh(g, material('water', { roughness: .06, color: 0xffffff }, { uniforms: u, vpars: 'varying vec3 vW; varying vec4 vM; uniform mat4 mMat;', vertex: { project_vertex: 'vW = (modelMatrix*vec4(transformed, 1.)).xyz; vM = mMat*vec4(vW, 1.);' },
      fragment: { clipping_planes_pars_fragment: `varying vec3 vW; varying vec4 vM; uniform sampler2D tWave, tMirror; uniform float mirror; uniform vec4 wakes[6]; vec3 body; float foam, wF;
        vec2 wn(vec2 p){ return texture2D(tWave, p).rg - .5; }
        float caus(vec2 p){ vec2 a = p/5.3 + cTime*vec2(.021,.013), b = p.yx/4.1 - cTime*vec2(.017,.019); a += wn(p/9.)*.25; float k = texture2D(cNoise, a).g + texture2D(cNoise, b).g; return pow(clamp(1. - k*1.05, 0., 1.), 5.)*7.; }`,
      map_fragment: `
        vec2 P = vW.xz; float dist = length(cameraPosition - vW), rd = texture2D(cMap, cityUV(P)).a*15.9375 - 8.; float shore = cityIn(cityUV(P)) ? max(rd + 8., 0.)*2. : 40.;
        // flow map: tide sliding along the shore, blended between two offset phases so it never tears
        vec2 fl = (texture2D(cNoise, P/420.).rb - .5)*2.2 + vec2(.25,-.12); float ph = fract(cTime*.12), ph2 = fract(ph + .5), k = abs(ph - .5)*2.;
        vec2 a = mix(wn(P/17. - fl*ph*.32), wn(P/17. - fl*ph2*.32 + .5), k), b = mix(wn(P.yx/5.3 + fl.yx*ph*.4), wn(P.yx/5.3 + fl.yx*ph2*.4 + .3), k), c = wn(P/71. + cTime*.006);
        vec2 n = a*.55 + b*.38*(1. - smoothstep(60., 420., dist)) + c*.5; foam = 0.;
        for(int i=0;i<6;i++){ vec4 w = wakes[i]; vec2 d = P - w.xy; vec2 dir = w.zw; float back = -dot(d, dir), side = abs(dot(d, vec2(-dir.y, dir.x))), l = length(dir); if(back > 0. && back < 170.){ float e = smoothstep(170., 0., back)*step(.2, l); float arm = exp(-pow((side - 4. - back*.23)/2.2, 2.)); n += vec2(-dir.y, dir.x)*sin(side*1.7 - cTime*3.)*arm*e*.35; foam += e*(exp(-side*side/ (6. + back*.12))*.8*texture2D(tWave, P/6.).a + arm*.3*texture2D(tWave, P/4.).b); } }
        n *= .34*mix(.55, 1., smoothstep(0., 14., shore)); wF = clamp(1.6 - dist/900., .22, 1.); n *= wF;
        // Beer-Lambert depth and caustics on the sandstone shelf below the walls
        float dep = 1.2 + shore*.42; vec3 rf = refract(normalize(vW - cameraPosition), vec3(0.,1.,0.), .75); vec2 bed = P + rf.xz/max(-rf.y, .3)*dep + n*1.5; vec3 abs3 = exp(-vec3(.55,.20,.24)*dep*1.7); vec3 floor3 = vec3(.20,.17,.11)*(.5 + texture2D(cStone, bed/2.7).b)*(1. + caus(bed)*cSunDir.y*1.4);
        body = floor3*abs3 + vec3(.006,.030,.030)*(1. - abs3.g); foam += smoothstep(1.7, .2, shore + texture2D(tWave, P/3. + cTime*.02).a*1.6 - .5)*.35*texture2D(tWave, P/2.3 - cTime*.015).a;
        foam = clamp(foam, 0., 1.); diffuseColor.rgb = body + foam*vec3(.62,.66,.66);`,
      roughnessmap_fragment: 'roughnessFactor = mix(.05 + .10*(1. - wF), .7, foam);', normal_fragment_maps: 'normal = normalize((viewMatrix*vec4(n.x, 1., n.y, 0.)).xyz);',
      lights_fragment_maps: `if(mirror > .5){ vec2 mu = vM.xy/vM.w + n*vec2(.10,.16); vec4 m = texture2D(tMirror, clamp(mu, .002, .998)); radiance = mix(radiance, m.rgb, mirror*m.a); }` } }));
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.cam = new THREE.PerspectiveCamera(); this.plane = new THREE.Vector4();
  }
  // a bigger map has more sea than the plane is wide: it goes along with the car, in steps
  follow(x, z) { this.mesh.position.set(Math.round(x / 2048) * 2048, 0, Math.round(z / 2048) * 2048); }
  // distance to the nearest water around the eye, on a coarse ring search
  near(x, z) { for (let r = 0; r <= 260; r += 26) for (let a = 0; a < 12; a++) if (!this.C.cover8(x + Math.cos(a * .5236) * r, z + Math.sin(a * .5236) * r)) return r; return 1e9; }
  mirror(renderer, scene, camera, w, h, hide) {
    if (!this.q.mirror || this.near(camera.position.x, camera.position.z) > (camera.position.y > 45 ? 1e8 : 230)) { this.u.mirror.value = 0; return; }
    const rw = w * this.q.mirror | 0, rh = h * this.q.mirror | 0; if (this.rt?.width !== rw || this.rt.height !== rh) { this.rt?.dispose(); this.rt = target(rw, rh, { depthBuffer: true }); this.u.tMirror.value = this.rt.texture; }
    const c = this.cam; c.copy(camera, false); c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false; const M = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1); c.matrixWorld.copy(camera.matrixWorld).premultiply(M).multiply(M); c.matrixWorldInverse.copy(c.matrixWorld).invert(); c.projectionMatrix.copy(camera.projectionMatrix);
    // oblique near plane at the waterline, so nothing under water is reflected
    const p = new THREE.Plane(new THREE.Vector3(0, 1, 0), -.05).applyMatrix4(c.matrixWorldInverse), e = c.projectionMatrix.elements, q = this.plane.set((Math.sign(p.normal.x) + e[8]) / e[0], (Math.sign(p.normal.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]), k = 2 / (p.normal.x * q.x + p.normal.y * q.y + p.normal.z * q.z + p.constant * q.w); e[2] = p.normal.x * k; e[6] = p.normal.y * k; e[10] = p.normal.z * k + 1; e[14] = p.constant * k;
    this.u.mMat.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(c.matrixWorldInverse);
    const vis = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; }); this.mesh.visible = false; const sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; const cw = scene.matrixWorldAutoUpdate; renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null); scene.matrixWorldAutoUpdate = cw; renderer.shadowMap.autoUpdate = sh; this.mesh.visible = true; hide.forEach((o, i) => { o.visible = vis[i]; }); this.u.mirror.value = 1;
  }
}
