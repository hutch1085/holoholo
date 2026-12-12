// Sky dome, sun/moon lighting, time-of-day palette, fog and trade-wind clouds.
import * as THREE from 'three';
import { P } from '../core.js';
import { lerp, mulberry } from '../core.js';
const MAXC = 2600;   // trade-wind cloud puffs, all islands (about 180 clouds)

const KEYS = [ // hour, zenith, horizon, sunColor, sunI, ambSky, ambGround, ambI, fog   (nights: moonlit blue, light enough to see the land by)
  [0, '#060b18', '#0f1a30', '#9fb4e6', 0.95, '#4e66a0', '#252b3a', 1.45, '#152036'],
  [5.2, '#0c1530', '#1e2a4a', '#a8b8e6', 0.85, '#52689a', '#272b36', 1.5, '#1e2a46'],
  [6.0, '#2f4a7a', '#f09a6a', '#ffb27a', 2.1, '#9aaed0', '#6a5848', 1.6, '#d8a184'],
  [7.2, '#3f76c4', '#cfe0ea', '#ffe2b8', 3.1, '#bcd6f0', '#857258', 1.85, '#b9d2e4'],
  [12, '#2a78d8', '#b4d9f2', '#fff6e8', 3.4, '#c8e0fa', '#907e60', 1.9, '#b7d4ea'],
  [16.5, '#2d76cf', '#bcd8ee', '#fff0d6', 3.25, '#c4daf0', '#8c7a5e', 1.85, '#bcd5e8'],
  [18.0, '#3a5c9c', '#ffb072', '#ffa060', 2.7, '#b0b4d0', '#74584a', 1.7, '#e2a882'],
  [18.8, '#253a6c', '#e9765a', '#ff7a48', 1.6, '#8084a8', '#4a3830', 1.55, '#b5705e'],
  [19.6, '#0f1834', '#26304e', '#b0c0ee', 0.9, '#56689a', '#262a36', 1.5, '#222a40'],
  [24, '#060b18', '#0f1a30', '#9fb4e6', 0.95, '#4e66a0', '#252b3a', 1.45, '#152036'],
];
const C = (h) => new THREE.Color(h);
const RAD = Math.PI / 180, LAT = 20.8 * RAD, LON = -157.5;   // the middle of the island chain; clocks run on Hawaiʻi time (150°W)
// the sun's declination and the equation of time for a day of the year (NOAA's approximation, good to a minute or so)
function solar(doy) {
  const g = 2 * Math.PI / 365 * (doy - 1);
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eot = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));   // minutes
  return { decl, eot };
}
// direction to a body at declination d and hour angle H (radians), as a world vector (x east, y up, -z north)
function skyDir(d, H, out) {
  const sa = Math.sin(LAT) * Math.sin(d) + Math.cos(LAT) * Math.cos(d) * Math.cos(H), alt = Math.asin(Math.max(-1, Math.min(1, sa)));
  const e = -Math.cos(d) * Math.sin(H), n = Math.cos(LAT) * Math.sin(d) - Math.sin(LAT) * Math.cos(d) * Math.cos(H);   // east, north components
  const h = Math.hypot(e, n) || 1, c = Math.cos(alt);
  return out.set(e / h * c, Math.sin(alt), -n / h * c);
}
const PAL = KEYS.map(k => ({ h: k[0], z: C(k[1]), hz: C(k[2]), sc: C(k[3]), si: k[4], as: C(k[5]), ag: C(k[6]), ai: k[7], fog: C(k[8]) }));

export class Sky {
  constructor(world) {
    this.w = world; this.hour = 9.0; this.speed = 24 / (40 * 60); // 40 min per day
    this.setDate(new Date());
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.position.set(0, 1, 0);
    this.hemi = new THREE.HemisphereLight(0xc4defa, 0x8a7a5c, 1.1);
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.zenith = new THREE.Color(); this.horizon = new THREE.Color(); this.fogColor = new THREE.Color();
    this.night = 0;
    const geo = new THREE.SphereGeometry(1, 48, 24);
    this.u = { uSun: { value: this.sunDir }, uZ: { value: this.zenith }, uH: { value: this.horizon }, uSunC: { value: new THREE.Color() }, uNight: { value: 0 }, uMoon: { value: new THREE.Vector3() }, uMoonVis: { value: 1 }, uOver: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.BackSide, depthWrite: false, depthTest: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position * 1000.0, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `
        uniform vec3 uSun; uniform vec3 uZ; uniform vec3 uH; uniform vec3 uSunC; uniform float uNight; uniform vec3 uMoon; uniform float uMoonVis; uniform float uOver;
        varying vec3 vDir;
        float h3(vec3 p){ p = fract(p * 0.3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        void main(){
          vec3 d = normalize(vDir);
          float y = d.y;
          float t = pow(clamp(y, 0.0, 1.0), 0.45);
          // twilight: the warm band hugs the sun's side of the horizon; the far side goes blue first
          vec2 sxz = uSun.xz; float sl = length(sxz);
          float side = dot(normalize(d.xz + vec2(1e-5)), sxz / max(sl, 1e-4)) * 0.5 + 0.5;
          float tw = (1.0 - smoothstep(0.05, 0.4, abs(uSun.y + 0.08))) * step(1e-3, sl);
          vec3 hz = mix(uH, mix(uZ * 1.3 + vec3(0.035, 0.025, 0.05), uH, smoothstep(0.2, 0.95, side)), tw);
          vec3 col = mix(hz, uZ, t);
          col = mix(col, uH * 0.55 + vec3(0.02,0.04,0.07), smoothstep(0.0, -0.25, y));
          float s = max(dot(d, uSun), 0.0);
          col += uSunC * (pow(s, 1800.0) * 40.0 + pow(s, 64.0) * 0.35 + pow(s, 6.0) * 0.12) * (1.0 - uNight * 0.85) * (1.0 - 0.97 * uOver);   // (behind a storm's deck: gone)
          if (uNight > 0.01) {
            vec3 q = floor(d * 260.0);
            float st = step(0.9965, h3(q)) * smoothstep(0.0, 0.25, y);
            col += vec3(st) * uNight * (0.6 + 0.4 * h3(q + 3.0)) * (1.0 - uOver);
          }
          // the moon, lit from the real sun direction, so it shows the right phase (and can hang in the daytime sky)
          float m = dot(d, uMoon);
          if (m > 0.9985) {
            vec3 off = d - uMoon * m; float R = 0.028, r = length(off) / R;
            float disc = 1.0 - smoothstep(0.92, 1.0, r);
            vec3 nrm = normalize(off / R - uMoon * sqrt(max(0.0, 1.0 - r * r)));   // the near face: a crescent stays a crescent, a full moon is full
            float lit = smoothstep(-0.05, 0.12, dot(nrm, uSun));
            vec3 mc = vec3(0.86, 0.88, 0.93) * (0.05 + 0.95 * lit) * (0.9 + 0.1 * h3(floor(nrm * 40.0)));
            float vis = mix(0.22, 2.4, uNight) * uMoonVis * smoothstep(-0.02, 0.04, y) * (1.0 - 0.92 * uOver);
            col = mix(col, col + mc * vis, disc);
          }
          col += vec3(0.85, 0.88, 0.95) * pow(max(m, 0.0), 40.0) * 0.12 * uNight * uMoonVis * (1.0 - uOver);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.dome = new THREE.Mesh(geo, mat); this.dome.frustumCulled = false; this.dome.renderOrder = -10; this.dome.name = 'sky';
    this.fog = new THREE.FogExp2(0xb7d4ea, 1.5e-5);
    this.clouds = this.makeClouds();
  }
  makeClouds() {
    // a puff: soft-edged fractal noise in a disc (the edge of a real cumulus is lumpy, not a smooth blob)
    const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const ctx = cv.getContext('2d');
    const img = ctx.createImageData(S, S), rnd = mulberry(42), G = 32, grid = new Float32Array(G * G);
    for (let i = 0; i < grid.length; i++) grid[i] = rnd();
    const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const g = (a, b) => grid[((b % G + G) % G) * G + ((a % G + G) % G)];
      return (g(xi, yi) * (1 - u) + g(xi + 1, yi) * u) * (1 - v) + (g(xi, yi + 1) * (1 - u) + g(xi + 1, yi + 1) * u) * v; };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (x + 0.5) / S - 0.5, dy = (y + 0.5) / S - 0.5, r = Math.hypot(dx, dy) * 2;
      let f = 0, amp = 0.5, fr = 4; for (let o = 0; o < 4; o++) { f += amp * vn(x / S * fr, y / S * fr); amp *= 0.5; fr *= 2; }
      const edge = 1 - Math.min(1, Math.max(0, (r - 0.45 + (f - 0.5) * 0.55) / 0.42));   // a ragged rim
      const a = Math.max(0, Math.min(1, edge * edge * (3 - 2 * edge) * (0.78 + 0.35 * f)));
      const o = (y * S + x) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = 255; img.data[o + 3] = Math.round(a * 255);
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const geo = new THREE.PlaneGeometry(1, 1);
    const inst = new THREE.InstancedBufferGeometry(); inst.index = geo.index; inst.attributes.position = geo.attributes.position; inst.attributes.uv = geo.attributes.uv;
    const off = new Float32Array(MAXC * 4), puf = new Float32Array(MAXC * 4);
    inst.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4)); inst.setAttribute('aPuf', new THREE.InstancedBufferAttribute(puf, 4));
    inst.instanceCount = 0;
    this.cloudU = { map: { value: tex }, uSunC: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uSun: { value: this.sunDir }, uStorm: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]), transparent: true, depthWrite: false, fog: true,
      vertexShader: `
        #include <common>
        #include <fog_pars_vertex>
        #include <logdepthbuf_pars_vertex>
        attribute vec4 aOff; attribute vec4 aPuf; uniform vec3 uSun;
        varying vec2 vUv; varying vec2 vQ; varying float vRel; varying float vA; varying vec3 vSunV;
        void main(){
          // aOff: centre, size · aPuf: texture turn, height in its cloud (0 base .. 1 top), opacity, squash
          float c = cos(aPuf.x), s = sin(aPuf.x); vec2 d = uv - 0.5;
          vUv = vec2(c * d.x - s * d.y, s * d.x + c * d.y) + 0.5;   // the texture turns, the card stays upright
          vQ = position.xy; vRel = aPuf.y;
          vec4 mv = viewMatrix * vec4(aOff.xyz, 1.0);
          mv.xy += position.xy * vec2(aOff.w, aOff.w * aPuf.w);
          vA = aPuf.z * smoothstep(70.0, 280.0, -mv.z);   // fly into one: it thins away, not a flat card over the screen
          vSunV = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
          vec4 mvPosition = mv; gl_Position = projectionMatrix * mv;
          #include <logdepthbuf_vertex>
          #include <fog_vertex>
        }`,
      fragmentShader: `
        #include <common>
        #include <fog_pars_fragment>
        #include <logdepthbuf_pars_fragment>
        uniform sampler2D map; uniform vec3 uSunC; uniform vec3 uAmb; uniform float uStorm;
        varying vec2 vUv; varying vec2 vQ; varying float vRel; varying float vA; varying vec3 vSunV;
        void main(){
          #include <logdepthbuf_fragment>
          float a = texture2D(map, vUv).a * vA;
          if (a < 0.004) discard;
          // each puff lit as a ball: bright on the sun side, shaded away from it; low puffs sit in the cloud's own shadow
          vec2 q = vQ * 2.0; float r2 = min(1.0, dot(q, q));
          vec3 n = normalize(vec3(q, sqrt(1.0 - r2) + 0.3));
          float lam = clamp(dot(n, vSunV) * 0.5 + 0.5, 0.0, 1.0);
          float self = mix(0.5, 1.0, vRel) * mix(0.78, 1.0, smoothstep(-0.7, 0.5, q.y));
          vec3 col = uAmb * (0.5 + 0.3 * vRel) + uSunC * (0.12 + 0.6 * lam) * self;
          col += uSunC * r2 * r2 * max(0.0, -vSunV.z) * 0.4;   // the sun behind it: a bright rim
          col *= 1.0 - uStorm * 0.68;
          gl_FragColor = vec4(col, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    Object.assign(mat.uniforms, this.cloudU);
    const mesh = new THREE.Mesh(inst, mat); mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.name = 'clouds';
    this.cloudOff = off; this.cloudPuf = puf; this.cloudGeo = inst;
    return mesh;
  }
  // Trade-wind cumulus: they bank up against the windward (east-northeast-facing) slopes and crests and sit there — the
  // Koʻolau and the Hāna side wrapped in cloud, Kona, Lahaina and the Waiʻanae coast mostly clear — with bases around
  // 600 m, and none above the inversion (~2,500 m: the tops of Haleakalā, Mauna Kea and Mauna Loa stand clear in the
  // sun); a few scattered out over the sea. Each island group gets its own share: seeded in one pool, Kauaʻi (loaded
  // first) used to take all of them and Oʻahu's sky was empty.
  // Each cloud is a heap of puffs: a flat, wide base layer, a middle that builds up and a few small ones on top, the
  // whole thing drawn out along the wind (v65 — it was 3–5 big flat cards stacked, the same blob on each).
  seedClouds(heights, regions, quality = 2) {
    const rnd = mulberry(7), rnk = mulberry(11); let n = 0;
    const TW = [-0.866, 0.5], PW = [-TW[1], TW[0]];   // the way the trades blow (toward the west-southwest; weather.js)
    // every cloud is seeded; lower quality settings draw a share of them (each cloud has a rank: setCloudQuality)
    const SHARE = { kauai: 470, oahu: 700, maui: 620, hawaii: 680 };
    const M = this.cloudM = new Float32Array(MAXC * 8);   // x, y, z, size, turn, height-in-cloud, opacity, squash
    const RK = this.cloudRank = new Float32Array(MAXC);
    for (const { k, b } of regions) {
      const cap = Math.min(MAXC, n + (SHARE[k] || 190));
      for (let tries = 0; tries < 12000 && n < cap; tries++) {
        const x = lerp(b[0], b[2], rnd()), z = lerp(b[1], b[3], rnd());
        const h = heights.raw(x, z, false);
        let p, base;
        if (h < 40) { p = 0.008; base = 600 + rnd() * 250; }   // fair-weather cumulus out over the sea
        else if (h > 2500) continue;                            // above the inversion
        else {
          // windward: the ground rises into the wind here (upwind of it, 1.5 km off, it stands lower); and just past a
          // high crest the cloud spills over a little way (the Pali lookout, the heads of Mānoa and Nuʻuanu)
          const up = Math.max(0, heights.raw(x - TW[0] * 1500, z - TW[1] * 1500, false)), ww = Math.min(1, Math.max(0, (h - up) / 1500 * 6));
          const up3 = h > 300 ? heights.raw(x - TW[0] * 2500, z - TW[1] * 2500, false) : 0, sp = Math.min(1, Math.max(0, (up3 - h) / 500));
          p = 0.03 + 0.85 * ww * (h > 150 ? 1 : 0.35) + 0.3 * sp;
          base = Math.max(550, Math.min(2300, h + 60 + rnd() * 260));   // hugging the slope, over the crest
        }
        if (rnd() > p) continue;
        const R = 320 + rnd() * 420, tall = 180 + rnd() * 360, np = 10 + Math.floor(rnd() * 9), sc = R / 380, rank = rnk();
        for (let q = 0; q < np && n < cap; q++) {
          const lvl = q < np * 0.45 ? 0 : q < np * 0.8 ? 1 : 2, spread = [1, 0.68, 0.38][lvl] * R;
          const an = rnd() * 6.283, d = Math.sqrt(rnd()) * spread, al = Math.cos(an) * d * 1.45, cr = Math.sin(an) * d;
          const size = [330, 270, 200][lvl] * (0.75 + rnd() * 0.55) * sc;
          const py = base + (lvl === 0 ? size * 0.18 + rnd() * 30 : lvl === 1 ? tall * (0.35 + rnd() * 0.3) : tall * (0.72 + rnd() * 0.28));
          M.set([x + TW[0] * al + PW[0] * cr, py, z + TW[1] * al + PW[1] * cr, size, rnd() * 6.283, Math.min(1, (py - base) / tall), 0.72 + rnd() * 0.28, lvl === 0 ? 0.6 : 0.88], n * 8); RK[n] = rank; n++;
        }
      }
    }
    this.cloudCount = n; this.cloudIdx = null; this.cloudSortT = 0; this.cloudCam = null;
    this.setCloudQuality(quality, true);
    this.sortClouds(new THREE.Vector3(0, 1e5, 0));
  }
  // phones (quality 0) draw half the clouds and quality 1 three quarters: whole clouds go, never puffs out of one.
  // Called again whenever the quality changes, including the automatic step down on a slow phone
  setCloudQuality(q, force) {
    const k = [0.5, 0.75, 1, 1][q] ?? 1; if (k === this.cloudKeep && !force) return;
    this.cloudKeep = k; this.cloudIdx = null; this.cloudCam = null; this.cloudSortT = 0;
  }
  // back to front from the camera (a quarter-second at most out of date): the puffs blend over each other properly
  sortClouds(cam) {
    const n = this.cloudCount || 0, M = this.cloudM; if (!n || !M) return;
    if (!this.cloudIdx) { const RK = this.cloudRank, keep = this.cloudKeep ?? 1, a = []; for (let i = 0; i < n; i++) if (!RK || RK[i] < keep) a.push(i); this.cloudIdx = Uint32Array.from(a); }
    const idx = this.cloudIdx, m = idx.length;
    const dd = this.cloudD && this.cloudD.length === n ? this.cloudD : (this.cloudD = new Float32Array(n));
    for (let j = 0; j < m; j++) { const i = idx[j], dx = M[i * 8] - cam.x, dy = M[i * 8 + 1] - cam.y, dz = M[i * 8 + 2] - cam.z; dd[i] = dx * dx + dy * dy + dz * dz; }
    idx.sort((a, b) => dd[b] - dd[a]);
    const off = this.cloudOff, puf = this.cloudPuf;
    for (let j = 0; j < m; j++) { const i = idx[j] * 8; off[j * 4] = M[i]; off[j * 4 + 1] = M[i + 1]; off[j * 4 + 2] = M[i + 2]; off[j * 4 + 3] = M[i + 3]; puf[j * 4] = M[i + 4]; puf[j * 4 + 1] = M[i + 5]; puf[j * 4 + 2] = M[i + 6]; puf[j * 4 + 3] = M[i + 7]; }
    this.cloudGeo.instanceCount = m;
    this.cloudGeo.attributes.aOff.needsUpdate = true; this.cloudGeo.attributes.aPuf.needsUpdate = true;
  }
  // the season comes from the real date: day length, how high the sun gets, sunrise and sunset, and the moon's phase
  setDate(dt) {
    const hst = new Date(dt.getTime() - 10 * 3600e3), y = hst.getUTCFullYear();
    this.dayKey = hst.toISOString().slice(0, 10);
    this.month = hst.getUTCMonth();
    this.whaleSeason = [10, 11, 0, 1, 2, 3, 4].includes(this.month);   // koholā are here roughly November to May
    this.winter = [9, 10, 11, 0, 1, 2, 3].includes(this.month);       // North Shore season: October to April
    this.doy = Math.floor((Date.UTC(y, hst.getUTCMonth(), hst.getUTCDate()) - Date.UTC(y, 0, 0)) / 86400e3);
    const { decl, eot } = solar(this.doy); this.decl = decl;
    this.solarOff = (4 * (LON + 150) + eot) / 60;                      // clock -> local solar time, hours
    const cosH0 = (Math.sin(-0.833 * RAD) - Math.sin(LAT) * Math.sin(decl)) / (Math.cos(LAT) * Math.cos(decl)), H0 = Math.acos(Math.max(-1, Math.min(1, cosH0))) / RAD / 15;
    this.noon = 12 - this.solarOff; this.sunrise = this.noon - H0; this.sunset = this.noon + H0;
    this.moonAge = ((dt.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400e3 / 29.530589) % 1;   // 0 new, 0.5 full
    const n = (dt.getTime() - Date.UTC(2000, 0, 1, 12)) / 86400e3, gM = (357.528 + 0.9856003 * n) * RAD;
    this.lamS = ((280.46 + 0.9856474 * n) % 360) * RAD + (1.915 * Math.sin(gM) + 0.02 * Math.sin(2 * gM)) * RAD;   // sun's ecliptic longitude
  }
  // named moments for missions and settings, relative to the day's real sunrise and sunset
  at(name) {
    return { sunrise: this.sunrise + 0.12, morning: this.sunrise + 0.9, noon: this.noon, golden: this.sunset - 0.55, sunset: this.sunset - 0.25, dusk: this.sunset + 0.3, night: this.sunset + 3.2 }[name] ?? +name;
  }
  // the palette was drawn for a 6:15 sunrise and an 18:45 sunset: stretch the real day onto it
  palHour(h) {
    const R = this.sunrise, S = this.sunset;
    if (h >= R && h <= S) return 6.25 + (h - R) / (S - R) * 12.5;
    const nightLen = 24 - (S - R), into = ((h - S) % 24 + 24) % 24;
    return (18.75 + into / nightLen * 11.5) % 24;
  }
  pal(h) {
    let i = 0; while (i < PAL.length - 2 && PAL[i + 1].h <= h) i++;
    const a = PAL[i], b = PAL[i + 1], t = (h - a.h) / (b.h - a.h);
    return { a, b, t };
  }
  update(dt, cam, timeFlow) {
    this.lastDt = dt || 0.016;
    // left running past midnight in Hawaiʻi: pick up the new day's sun, moon and season
    const now = Date.now();
    if (now - (this.dateChk || 0) > 60000) { this.dateChk = now; if (new Date(now - 10 * 3600e3).toISOString().slice(0, 10) !== this.dayKey) this.setDate(new Date(now)); }
    if (timeFlow) this.hour = (this.hour + dt * this.speed * timeFlow) % 24;
    const h = this.hour;
    const { a, b, t } = this.pal(this.palHour(h));
    this.zenith.copy(a.z).lerp(b.z, t); this.horizon.copy(a.hz).lerp(b.hz, t); this.fogColor.copy(a.fog).lerp(b.fog, t);
    // overcast: under a squall the sky goes slate grey; under a storm dark slate, darkest overhead (v84: a storm stopped at
    // the squall's light grey, so it never looked like one)
    const sk = Math.max(this.storm || 0, (this.wet || 0) * 0.45);
    if (sk > 0.01) {
      const nk = 1 - (this.night || 0) * 0.85, st = this.storm || 0;
      const gz = (this.skyGreyZ ||= new THREE.Color()).setRGB(0.34, 0.38, 0.43).lerp(this.stormZ ||= new THREE.Color(0.045, 0.05, 0.06), st).multiplyScalar(nk);
      const gh = (this.skyGreyH ||= new THREE.Color()).setRGB(0.34, 0.38, 0.43).lerp(this.stormH ||= new THREE.Color(0.09, 0.097, 0.11), st).multiplyScalar(nk);
      this.zenith.lerp(gz, sk * 0.92); this.horizon.lerp(gh, sk * 0.88);
    }
    this.u.uOver.value = Math.min(1, Math.max(this.storm || 0, (this.wet || 0) * 0.8));
    const sunC = a.sc.clone().lerp(b.sc, t), si = lerp(a.si, b.si, t);
    // the real sun for today's date: in December it rises about 6:55, peaks ~47° up in the south and sets about 5:45
    const Hs = (h + this.solarOff - 12) * 15 * RAD;
    skyDir(this.decl, Hs, this.sunDir);
    this.night = THREE.MathUtils.clamp((0.08 - this.sunDir.y) / 0.25, 0, 1);
    // the moon trails the sun by its age through the month; near full it rides opposite, high in winter
    // the moon sits its phase angle east of the sun along the ecliptic: a winter full moon rides high, a summer one low
    const ph = this.moonAge * 2 * Math.PI, moonDir = this.moonV || (this.moonV = new THREE.Vector3());
    const eps = 23.44 * RAD, lm = this.lamS + ph, ra = (l) => Math.atan2(Math.cos(eps) * Math.sin(l), Math.cos(l));
    skyDir(Math.asin(Math.sin(eps) * Math.sin(lm)), Hs - (ra(lm) - ra(this.lamS)), moonDir);
    this.u.uMoon.value.copy(moonDir); this.u.uMoonVis.value = Math.min(1, Math.max(0, (moonDir.y + 0.05) * 8));
    const lightDir = this.night > 0.5 ? (moonDir.y > 0.05 ? moonDir : new THREE.Vector3(0.3, 0.9, 0.2).normalize()) : this.sunDir;
    if (this.night > 0.5) this.moonLight = 0.25 + 0.75 * Math.sin(Math.PI * this.moonAge) * Math.min(1, Math.max(0, moonDir.y * 4));
    this.sun.position.copy(lightDir).multiplyScalar(1000);
    this.sun.color.copy(sunC); this.sun.intensity = si * (this.night > 0.5 ? (this.moonLight ?? 1) : 1);
    this.hemi.color.copy(a.as).lerp(b.as, t); this.hemi.groundColor.copy(a.ag).lerp(b.ag, t); this.hemi.intensity = lerp(a.ai, b.ai, t);
    this.u.uSunC.value.copy(sunC); this.u.uNight.value = this.night;
    this.fog.color.copy(this.fogColor);
    const alt = Math.max(0, cam.y), wet = this.wet || 0;
    this.fog.density = 1.45e-5 * (1 - Math.min(0.6, alt / 8000)) * (1 + wet * 7);
    if (wet > 0.01) {   // inside a rain squall: grey, dim and close
      this.fog.color.lerp(new THREE.Color(0.36, 0.4, 0.44).multiplyScalar(1 - this.night * 0.8), wet * 0.7);
      this.sun.intensity *= 1 - wet * 0.55; this.hemi.intensity *= 1 - wet * 0.25;
    }
    // vog: Kīlauea's haze, carried by the trades round Ka Lae and back up the Kona coast, trapped under the inversion. On
    // the leeward and south sides of Hawaiʻi Island the far mountains fade into a warm grey; above ~2 km it's clear
    if (P.K) {
      const lon = (cam.x / P.K + P.MX0) * 360 - 180, my = cam.z / P.K + P.MY0, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * my))) * 180 / Math.PI;
      const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
      const isl = sm(-156.15, -156.0, lon) * (1 - sm(20.25, 20.4, lat));                       // Hawaiʻi Island
      const lee = Math.max(1 - sm(-155.75, -155.45, lon), 1 - sm(19.25, 19.5, lat));           // the Kona and Kaʻū sides
      const vog = isl * lee * (1 - sm(1300, 2300, alt)) * (1 - wet * 0.5) * (this.vogLevel ?? 0.75);
      if (vog > 0.01) {
        this.fog.color.lerp(new THREE.Color(0.74, 0.72, 0.67).multiplyScalar(1 - this.night * 0.82), vog * 0.65);
        this.fog.density *= 1 + vog * 1.7; this.sun.intensity *= 1 - vog * 0.12;
      }
    }
    const storm = this.storm || 0;
    if (storm > 0.01) {   // a storm: dark slate, low and close, and the daylight goes with it (v84: all of it darker)
      this.fog.color.lerp(new THREE.Color(0.1, 0.11, 0.125).multiplyScalar(1 - this.night * 0.85), storm * 0.85);
      this.fog.density *= 1 + storm * 2.2; this.sun.intensity *= 1 - storm * 0.82; this.hemi.intensity *= 1 - storm * 0.5;
    }
    if (this.flash > 0.01) {   // lightning lights up everything for a blink
      const f = this.flash * (0.6 + 0.4 * Math.sin(this.flash * 40)); this.hemi.intensity += f * 1.8; this.fog.color.lerp(new THREE.Color(0.85, 0.88, 1), f * 0.5);
      this.flash = Math.max(0, this.flash - (this.lastDt || 0.016) * 4.5);
    }
    this.dome.position.copy(cam);
    this.cloudU.uSunC.value.copy(sunC).multiplyScalar(Math.min(1, si / 2.5));
    this.cloudU.uAmb.value.copy(this.hemi.color).multiplyScalar(this.hemi.intensity * 0.75);
    this.cloudU.uStorm.value = storm;
    this.cloudSortT = (this.cloudSortT || 0) - (dt || 0.016);
    if (this.cloudSortT <= 0 || !this.cloudCam || this.cloudCam.distanceToSquared(cam) > 2500) { this.cloudSortT = 0.25; (this.cloudCam ||= new THREE.Vector3()).copy(cam); this.sortClouds(cam); }
  }
}
