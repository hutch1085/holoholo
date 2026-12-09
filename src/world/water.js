// Ocean: camera-following radial mesh, Gerstner waves, depth-aware colour (turquoise reefs, foam lines).
import * as THREE from 'three';
import { lonLatToWorld } from '../core.js';

export const WAVES = [ // dirx, dirz, wavelength, amplitude
  [-0.78, 0.62, 46, 0.42], [-0.45, 0.89, 24, 0.26], [-0.95, -0.31, 13, 0.13], [0.35, 0.94, 7.5, 0.06],
];
const K = WAVES.map(w => 2 * Math.PI / w[2]);
const OM = WAVES.map(w => Math.sqrt(9.81 * 2 * Math.PI / w[2]));

export class Water {
  constructor(world) {
    this.w = world; this.H = world.heights;
    this.time = 0; this.sea = 1;
    // radial geometry
    const radii = [0]; let r = 0, step = 2.5;
    while (r < 140000) { r += step; radii.push(r); step *= 1.065; }
    const segs = 144; const pos = []; const idx = [];
    pos.push(0, 0, 0);
    for (let k = 1; k < radii.length; k++) for (let s = 0; s < segs; s++) { const a = s / segs * Math.PI * 2; pos.push(Math.cos(a) * radii[k], 0, Math.sin(a) * radii[k]); }
    for (let s = 0; s < segs; s++) idx.push(0, 1 + (s + 1) % segs, 1 + s);
    for (let k = 1; k < radii.length - 1; k++) for (let s = 0; s < segs; s++) {
      const a = 1 + (k - 1) * segs + s, b = 1 + (k - 1) * segs + (s + 1) % segs, c = a + segs, d = b + segs;
      idx.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    // depth textures (near & far)
    this.near = this.makeDepth(256, 2600, 700); this.far = this.makeDepth(256, 18000, 5000);
    const u = {
      uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(1, 1, 1) },
      uSkyZ: { value: new THREE.Color('#2e7fd6') }, uSkyH: { value: new THREE.Color('#a9d3f0') },
      uShallow: { value: new THREE.Color('#47d1c8') }, uDeep: { value: new THREE.Color('#062f63') },
      uNoise: { value: world.terrain.detail }, uNight: { value: 0 }, uSea: { value: 1 }, uMoon: { value: new THREE.Vector3(0, -1, 0) }, uMoonVis: { value: 0 }, uWO: { value: new THREE.Vector4() }, uWO2: { value: new THREE.Vector2() }, uRP: { value: new Float32Array(9) },
      uTurb: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) },   // murky harbours: x, z, radius, strength (set once the map is known)
      uClear: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) },   // clear water over the reef photos nearest the camera: x0, z0, x1, z1
      uClearM0: { value: null }, uClearM1: { value: null }, uClearM2: { value: null }, uClearM3: { value: null },   // and where in each the photo is drawn (its alpha)
      uDN: { value: this.near.tex }, uDNR: { value: new THREE.Vector4(0, 0, 1, 0) },
      uDF: { value: this.far.tex }, uDFR: { value: new THREE.Vector4(0, 0, 1, 0) },
      uWaves: { value: WAVES.map((w, i) => new THREE.Vector4(w[0], w[1], K[i], w[3])) }, uOm: { value: new THREE.Vector4(...OM) },
    };
    this.u = u;
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]), fog: true, transparent: true, depthWrite: false,
      vertexShader: `
        #include <common>
        #include <fog_pars_vertex>
        #include <logdepthbuf_pars_vertex>
        uniform float uTime; uniform vec4 uWaves[4]; uniform vec4 uOm; uniform float uSea;
        uniform sampler2D uDN; uniform vec4 uDNR; uniform sampler2D uDF; uniform vec4 uDFR;
        varying vec3 vWPos; varying vec3 vRel; varying vec3 vN; varying float vDepth;
        float terr(vec2 p){
          vec2 a = (p - uDNR.xy) / uDNR.z;
          if (uDNR.w > 0.5 && a.x > 0.002 && a.y > 0.002 && a.x < 0.998 && a.y < 0.998) return texture2D(uDN, a).r;
          vec2 b = (p - uDFR.xy) / uDFR.z;
          if (uDFR.w > 0.5 && b.x > 0.0 && b.y > 0.0 && b.x < 1.0 && b.y < 1.0) return texture2D(uDF, b).r;
          return -600.0;
        }
        void main(){
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float cd = length(wp.xz - cameraPosition.xz);
          float t = terr(wp.xz); float depth = max(0.0, -t);
          vDepth = -t;
          float shallow = 0.25 + 0.75 * smoothstep(0.5, 9.0, depth);
          vec3 disp = vec3(0.0); float nx = 0.0, nz = 0.0;
          float om[4]; om[0]=uOm.x; om[1]=uOm.y; om[2]=uOm.z; om[3]=uOm.w;
          for (int i = 0; i < 4; i++) {
            vec4 W = uWaves[i]; float lam = 6.2831853 / W.z;
            float a = W.w * uSea * shallow * (1.0 - smoothstep(lam * 10.0, lam * 40.0, cd));
            float ph = W.z * dot(W.xy, wp.xz) - om[i] * uTime;
            float c = cos(ph), s = sin(ph);
            float Q = 0.55 / (W.z * W.w * 4.0 + 0.0001);
            disp.x += Q * a * W.x * c; disp.z += Q * a * W.y * c; disp.y += a * s;
            nx -= a * W.z * W.x * c; nz -= a * W.z * W.y * c;
          }
          wp.xyz += disp;
          vN = normalize(vec3(nx, 1.0, nz)); vWPos = wp.xyz; vRel = mat3(modelMatrix) * position + (modelMatrix[3].xyz - cameraPosition) + disp;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <logdepthbuf_vertex>
          #include <fog_vertex>
        }`,
      fragmentShader: `
        #include <common>
        #include <fog_pars_fragment>
        #include <logdepthbuf_pars_fragment>
        uniform float uTime; uniform float uSea; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uSkyZ; uniform vec3 uSkyH;
        uniform vec3 uShallow; uniform vec3 uDeep; uniform vec4 uTurb[6]; uniform vec4 uClear[4]; uniform sampler2D uClearM0; uniform sampler2D uClearM1; uniform sampler2D uClearM2; uniform sampler2D uClearM3; uniform sampler2D uNoise; uniform float uNight; uniform vec3 uMoon; uniform float uMoonVis;
        uniform sampler2D uDN; uniform vec4 uDNR; uniform sampler2D uDF; uniform vec4 uDFR;
        varying vec3 vWPos; varying vec3 vRel; varying vec3 vN; varying float vDepth; uniform vec4 uWO; uniform vec2 uWO2; uniform float uRP[9];
        // short wind waves summed analytically: proper ripple shapes instead of blotchy noise; each fades before it can alias
        vec2 ripples(vec2 p, float dist, out float crest){
          vec2 g = vec2(0.0); float h = 0.0, hn = 0.0, lam = 9.0, amp = 0.07;
          for (int i = 0; i < 9; i++) {
            float a = 2.47 + (fract(float(i) * 0.618034) - 0.5) * 2.1;
            vec2 d = vec2(cos(a), sin(a)); float k = 6.2831853 / lam;
            float fade = 1.0 - smoothstep(lam * 18.0, lam * 70.0, dist);
            float ph = k * dot(d, p) + uRP[i] - sqrt(9.81 * k) * uTime + float(i) * 1.7;   // p is camera-relative; uRP adds the camera's own phase (exact, from the CPU)
            g += d * (amp * k * cos(ph) * fade);
            if (i < 4) { h += amp * sin(ph); hn += amp; }
            lam *= 0.72; amp *= 0.68;
          }
          crest = h / hn; return -g;
        }
        float terr(vec2 p){
          vec2 a = (p - uDNR.xy) / uDNR.z;
          vec2 b = (p - uDFR.xy) / uDFR.z;
          float hf = (uDFR.w > 0.5 && b.x > 0.0 && b.y > 0.0 && b.x < 1.0 && b.y < 1.0) ? texture2D(uDF, b).r : -600.0;
          if (uDNR.w > 0.5 && a.x > 0.0 && a.y > 0.0 && a.x < 1.0 && a.y < 1.0) {
            float e = min(min(a.x, a.y), min(1.0 - a.x, 1.0 - a.y));
            return mix(hf, texture2D(uDN, a).r, smoothstep(0.0, 0.08, e));
          }
          return hf;
        }
        void main(){
          #include <logdepthbuf_fragment>
          // camera-relative coordinates + the camera's offset within each period: world x/z far from the origin (2e5 m off
          // Kona) only resolve a few cm in float32, which made ripples noisy and foam edges blocky off Maui, Kauaʻi and Hawaiʻi
          vec3 V = normalize(-vRel);
          float dist = length(vRel);
          vec3 n1 = texture2D(uNoise, (vRel.xz + uWO.zw) / 33.0 + vec2(uTime * 0.011, uTime * 0.007)).rgb - 0.5;
          vec3 n2 = texture2D(uNoise, (vRel.xz + uWO.xy) / 8.7 + vec2(-uTime * 0.019, uTime * 0.013)).rgb - 0.5;
          float slick = texture2D(uNoise, (vRel.xz + uWO2) / 1400.0 + vec2(uTime * 0.0015, 0.0)).r;      // wind patches seen from the air
          float df = 1.0 - smoothstep(300.0, 9000.0, dist);
          float crest; vec2 rg = ripples(vRel.xz, dist, crest);
          float rough = (0.55 + 0.55 * clamp(uSea, 0.3, 1.6)) * (0.65 + 0.7 * slick);
          vec3 N = normalize(vN + vec3(rg.x, 0.0, rg.y) * rough);
          float ndv = max(dot(N, V), 0.0);
          float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
          vec3 R = reflect(-V, N);
          vec3 sky = mix(uSkyH, uSkyZ, smoothstep(-0.02, 0.5, R.y)) * 0.93;
          float fd = -terr(vWPos.xz);
          float depth = max(fd, 0.0);
          vec3 mid = vec3(0.025, 0.30, 0.42);
          vec3 water = mix(uShallow, mid, smoothstep(1.0, 14.0, depth));
          water = mix(water, uDeep, smoothstep(12.0, 70.0, depth));
          // harbours and stream-fed bays are murky: with the real soundings (Pearl Harbor's dredged 12–15 m) their water had
          // turned the open ocean's clear blue; there it is olive-green and you can't see far into it
          float turb = 0.0;
          for (int i = 0; i < 6; i++) { vec4 T = uTurb[i]; if (T.z > 0.0) turb = max(turb, T.w * (1.0 - smoothstep(T.z * 0.6, T.z, length(vWPos.xz - T.xy)))); }
          water = mix(water, vec3(0.05, 0.10, 0.06), turb * smoothstep(0.5, 4.0, depth));
          float sunUp = clamp(uSunDir.y * 2.0 + 0.15, 0.05, 1.0);
          vec3 col = mix(water * sunUp, sky, fres);
          float rs = max(dot(R, uSunDir), 0.0);
          col += uSunColor * (pow(rs, 900.0) * 8.0 + pow(rs, 90.0) * 0.18) * smoothstep(-0.05, 0.08, uSunDir.y);
          // the moon lays a glittering path across the sea at night
          float rmo = max(dot(R, uMoon), 0.0);
          col += vec3(0.78, 0.84, 0.95) * (pow(rmo, 600.0) * 2.2 + pow(rmo, 60.0) * 0.06) * uMoonVis * uNight;
          float sh = 1.0 - smoothstep(0.05, 1.1, depth);
          // (both fade with distance: from the air the depth map's grid showed through them as a lattice of stamps over the reef flats)
          float foam = sh * (0.55 + 0.45 * (n2.x + 0.5)) * step(-0.5, fd) * (1.0 - 0.75 * smoothstep(500.0, 1800.0, dist));
          float band = smoothstep(0.82, 0.98, sin(depth * 1.9 - uTime * 1.25 + n1.z * 4.0)) * (1.0 - smoothstep(0.6, 3.5, depth)) * smoothstep(0.1, 0.6, depth) * (1.0 - smoothstep(260.0, 700.0, dist));
          // the shore-break bands run up a shelving bottom; over a flat one (a harbour or marina with no soundings, Pearl
          // Harbor) the same term came out as grey blotches all over the water — and over the lumpy reef flats the real
          // soundings brought in (Kaimana, Lahaina, Kona), as leopard spots: only a beach-steep bottom gets them
          if (band > 0.001) { vec2 q = vWPos.xz; band *= smoothstep(0.3, 0.9, abs(terr(q + vec2(7.0, 0.0)) - terr(q - vec2(7.0, 0.0))) + abs(terr(q + vec2(0.0, 7.0)) - terr(q - vec2(0.0, 7.0)))); }
          // wind whitecaps need fetch: plenty out in the channels, next to none in a harbour or behind the reef
          float caps = smoothstep(0.62, 0.92, crest) * smoothstep(0.08, 0.3, n1.x + n2.y * 0.5) * clamp((uSea - 0.75) * 1.1, 0.0, 1.0) * df * smoothstep(6.0, 45.0, depth);
          foam = clamp(foam * 0.8 + band * 0.7 + caps * 0.55, 0.0, 1.0);
          col = mix(col, vec3(0.93, 0.97, 0.98) * (0.03 + 0.97 * sunUp), foam * 0.85 * (0.4 + 0.6 * sunUp));   // by moonlight foam is faint (it was a grey carpet at night)
          float alpha = mix(0.44, 1.0, smoothstep(0.0, 16.0, depth));        // reef flats read turquoise, not white
          // over a snorkel spot's reef photo the water is clear: the photo was taken through it and already holds its colour, so
          // the surface adds glare and a little tint and the coral heads and sand channels show (Hanauma read as one flat blue)
          float clr = 0.0;
          { vec2 p = vWPos.xz; vec4 C;
            // (inside each photo's rectangle, only where the photo itself is drawn: its alpha, as a 256 px mask)
            C = uClear[0]; if (C.z > C.x) clr = max(clr, smoothstep(0.0, 70.0, min(min(p.x - C.x, C.z - p.x), min(p.y - C.y, C.w - p.y))) * smoothstep(0.15, 0.7, texture2D(uClearM0, (p - C.xy) / (C.zw - C.xy)).r));
            C = uClear[1]; if (C.z > C.x) clr = max(clr, smoothstep(0.0, 70.0, min(min(p.x - C.x, C.z - p.x), min(p.y - C.y, C.w - p.y))) * smoothstep(0.15, 0.7, texture2D(uClearM1, (p - C.xy) / (C.zw - C.xy)).r));
            C = uClear[2]; if (C.z > C.x) clr = max(clr, smoothstep(0.0, 70.0, min(min(p.x - C.x, C.z - p.x), min(p.y - C.y, C.w - p.y))) * smoothstep(0.15, 0.7, texture2D(uClearM2, (p - C.xy) / (C.zw - C.xy)).r));
            C = uClear[3]; if (C.z > C.x) clr = max(clr, smoothstep(0.0, 70.0, min(min(p.x - C.x, C.z - p.x), min(p.y - C.y, C.w - p.y))) * smoothstep(0.15, 0.7, texture2D(uClearM3, (p - C.xy) / (C.zw - C.xy)).r)); }
          alpha = mix(alpha, mix(0.16, 0.5, smoothstep(0.0, 9.0, depth)), clr * (1.0 - smoothstep(3.0, 10.0, depth)));   // (shallows only: deeper, the photo is the base imagery's navy and clear water just darkened the bay — Manele)
          alpha = clamp(max(max(alpha, fres * 0.95), foam), 0.0, 1.0);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    Object.assign(mat.uniforms, u);
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.name = 'ocean';
    this.mat = mat;
  }
  makeDepth(res, span, move) {
    const data = new Float32Array(res * res);
    const tex = new THREE.DataTexture(data, res, res, THREE.RedFormat, THREE.FloatType);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
    return { res, span, move, data, tex, cx: 1e12, cz: 1e12, job: null, valid: false, stage: new Float32Array(res * res) };
  }
  updateDepth(d, x, z, uRect) {
    if (!d.job && Math.hypot(x - d.cx, z - d.cz) > d.move) d.job = { x0: x - d.span / 2, z0: z - d.span / 2, row: 0 };
    if (!d.job) return;
    const j = d.job, rows = Math.max(8, Math.ceil(d.res / 10)), st = d.span / d.res, H = this.H;
    for (let r = 0; r < rows && j.row < d.res; r++, j.row++) {
      const zz = j.z0 + (j.row + 0.5) * st;
      for (let c = 0; c < d.res; c++) d.stage[j.row * d.res + c] = H.h(j.x0 + (c + 0.5) * st, zz, false);
    }
    if (j.row >= d.res) {
      d.data.set(d.stage); d.tex.needsUpdate = true; d.cx = j.x0 + d.span / 2; d.cz = j.z0 + d.span / 2; d.valid = true;
      uRect.value.set(j.x0, j.z0, d.span, 1); d.job = null;
    }
  }
  invalidate() { this.near.cx = this.far.cx = 1e12; }
  update(dt, cam) {
    if (!this.turbSet && this.w.meta) {   // (world coordinates need the map projection: known once init() has read meta.json)
      this.turbSet = true;
      const Z = [[-157.965, 21.365, 4500, 0.85], [-158.030, 21.365, 2600, 0.85], [-157.885, 21.318, 2500, 0.55], [-155.075, 19.735, 2500, 0.35], [-156.475, 20.897, 900, 0.4], [-157.8715, 21.3105, 1500, 0.6]];   // Pearl Harbor (East and Middle Loch; West Loch); Keʻehi Lagoon; Hilo Bay; Kahului Harbor; Honolulu Harbor (by Aloha Tower it was still Caribbean blue)
      Z.forEach(([lo, la, r, k], i) => { const [x, z] = lonLatToWorld(lo, la); this.u.uTurb.value[i].set(x, z, r, k); });
    }
    this.time += dt; this.u.uTime.value = this.time;
    if (this.w.reefs && (this.clrT = (this.clrT || 0) - dt) <= 0) {   // the four reef photos nearest the camera get clear water
      this.clrT = 0.5;
      const near = this.w.reefs.filter(r => r.bmp).map(r => [Math.hypot(Math.max(r.b[0] - cam.x, 0, cam.x - r.b[2]), Math.max(r.b[1] - cam.z, 0, cam.z - r.b[3])), r]).sort((a, b) => a[0] - b[0]);
      const M = ['uClearM0', 'uClearM1', 'uClearM2', 'uClearM3'];
      if (!this.noMask) { this.noMask = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 2, 2, THREE.RedFormat, THREE.UnsignedByteType); this.noMask.unpackAlignment = 1; this.noMask.needsUpdate = true; }
      for (let i = 0; i < 4; i++) {
        const r = near[i] && near[i][0] < 8000 && near[i][1].mask ? near[i][1] : null;
        if (r) { this.u.uClear.value[i].set(r.b[0], r.b[1], r.b[2], r.b[3]); this.u[M[i]].value = r.mask; } else { this.u.uClear.value[i].set(0, 0, 0, 0); this.u[M[i]].value = this.noMask; }
      }
    }
    { // the camera's position within each tiling period / ripple phase, in double precision (see the shader)
      const fx = Math.fround(cam.x), fz = Math.fround(cam.z), m = (a, p) => ((a % p) + p) % p, U = this.u;
      U.uWO.value.set(m(fx, 8.7), m(fz, 8.7), m(fx, 33), m(fz, 33)); U.uWO2.value.set(m(fx, 1400), m(fz, 1400));
      let lam = 9.0; const rp = U.uRP.value;
      for (let i = 0; i < 9; i++) {
        const a = 2.47 + ((i * 0.618034) % 1 - 0.5) * 2.1, k = 6.2831853 / lam;
        rp[i] = m(k * (Math.cos(a) * fx + Math.sin(a) * fz), 6.283185307179586); lam = Math.fround(lam * 0.72);
      }
    }
    this.mesh.position.set(Math.round(cam.x / 8) * 8, 0, Math.round(cam.z / 8) * 8);
    this.mesh.updateMatrixWorld();
    this.updateDepth(this.near, cam.x, cam.z, this.u.uDNR);
    this.updateDepth(this.far, cam.x, cam.z, this.u.uDFR);
  }
  // wave height at a world point (for floating objects), sea-state + depth aware
  height(x, z, t = this.time) {
    let y = 0; const depth = -this.H.h(x, z, false);
    const sh = 0.25 + 0.75 * Math.min(1, Math.max(0, (depth - 0.5) / 8.5));
    for (let i = 0; i < 4; i++) { const w = WAVES[i]; y += w[3] * this.sea * sh * Math.sin(K[i] * (w[0] * x + w[1] * z) - OM[i] * t); }
    return y;
  }
  slope(x, z, out) { const e = 1.5; out.x = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e); out.z = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e); return out; }
}
