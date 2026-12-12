// Weather: gusty trade winds (stronger in the big channels and up high) that push a hovering helicopter around,
// sea state that follows the wind, passing rain squalls drifting down from the windward side, and rainbows after them.
// Storms (Settings › Weather, or a job that calls for one) bring a Kona-low sky: sheets of sideways rain, gusts past
// 40 mph, big seas, and lightning with thunder that arrives late by the distance to the strike.
import * as THREE from 'three';
import { lonLatToWorld, mulberry, damp } from './core.js';

// channels where the trades funnel between islands: [lon, lat, radius m, boost]
const CHANNEL_LL = [[-157.45, 21.18, 26000, 0.7, 'Kaiwi Channel'], [-155.95, 20.40, 32000, 0.9, 'ʻAlenuihaha Channel'], [-156.76, 21.05, 11000, 0.5, 'Pailolo Channel'], [-156.97, 20.93, 9000, 0.4, 'Kalohi Channel'], [-158.95, 21.65, 40000, 0.4, 'Kauaʻi Channel']];
let CHANNELS = [];
const TRADE = (() => { const a = 240 * Math.PI / 180; return [Math.sin(a), -Math.cos(a)]; })();   // blowing toward the WSW (trades come from the ENE)

// a trade-wind shower cloud: overlapping puffs on a flat base, grey underneath and white on top
function cloudGeo(rnd) {
  const parts = [], n = 6 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const s = new THREE.SphereGeometry(1, 16, 10), a = rnd() * 6.283, d = Math.sqrt(rnd()) * 0.5;
    const r = 0.36 + rnd() * 0.3, sx = r * (1.1 + rnd() * 0.4), sy = 0.3 + rnd() * 0.35 + (d < 0.25 ? 0.3 : 0);
    s.scale(sx, sy, sx); s.translate(Math.cos(a) * d, sy * 0.75 + rnd() * 0.2, Math.sin(a) * d); parts.push(s);
  }
  let nv = 0, ni = 0; for (const q of parts) { nv += q.attributes.position.count; ni += q.index.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), I = new Uint32Array(ni);
  let vo = 0, io = 0, top = 0;
  for (const q of parts) {
    P.set(q.attributes.position.array, vo * 3); N.set(q.attributes.normal.array, vo * 3);
    const idx = q.index.array; for (let k = 0; k < idx.length; k++) I[io + k] = idx[k] + vo;
    vo += q.attributes.position.count; io += idx.length; q.dispose();
  }
  for (let i = 0; i < nv; i++) { if (P[i * 3 + 1] < 0) { P[i * 3 + 1] = 0; N[i * 3] *= 0.3; N[i * 3 + 1] = -1; N[i * 3 + 2] *= 0.3; } top = Math.max(top, P[i * 3 + 1]); }   // cumulus sit on a flat base
  for (let i = 0; i < nv; i++) { const t = Math.pow(Math.min(1, P[i * 3 + 1] / top), 0.7); C[i * 3] = 0.52 + 0.45 * t; C[i * 3 + 1] = 0.56 + 0.42 * t; C[i * 3 + 2] = 0.62 + 0.38 * t; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setIndex(new THREE.BufferAttribute(I, 1)); g.normalizeNormals(); g.computeBoundingSphere();
  return g;
}
function cloudMat() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a *= smoothstep(0.03, 0.5, abs(dot(normalize(normal), normalize(vViewPosition))));   // soft edges\n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => 'cloud-v1';
  return m;
}
function rainTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(120,130,140,0.0)'); gr.addColorStop(0.15, 'rgba(120,130,140,0.85)'); gr.addColorStop(1, 'rgba(120,130,140,0.55)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 256);
  x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(0,0,0,${0.2 + Math.random() * 0.5})`; x.fillRect(Math.random() * 64, 0, 1 + Math.random() * 3, 256); }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; return t;
}

export class Weather {
  constructor(game) {
    this.g = game; this.group = new THREE.Group(); this.group.name = 'weather'; this.rnd = mulberry(404);
    CHANNELS = CHANNEL_LL.map(([lo, la, r, b, n]) => { const [x, z] = lonLatToWorld(lo, la); return { x, z, r, b, n }; });   // after the projection is loaded
    this.t = 0; this.wx = TRADE[0] * 7; this.wz = TRADE[1] * 7; this.speed = 7; this.channel = null; this.rain = 0; this.squalls = [];
    this.curtainTex = rainTexture(); this.spawnT = 20; this.drift = 0.22;
    // rain streaks around the camera: thin strips turned to face it, bright at the head and fading up the tail (v84: they
    // were 1-pixel lines, hard to see at all on a phone). About a centimetre wide close up, never under a pixel far off,
    // in a 24 m band round eye level where they can be seen (they were spread up a 100 m column). (The renderer keeps a
    // logarithmic depth buffer: a shader of our own needs the logdepthbuf chunks, or it hides behind everything but sky)
    const N = 2400, pos = new Float32Array(N * 12), cor = new Float32Array(N * 8), idx = new Uint16Array(N * 6);
    for (let i = 0; i < N; i++) {
      const x = (Math.random() - 0.5) * 80, y = Math.random() * 24, z = (Math.random() - 0.5) * 80;
      for (let c = 0; c < 4; c++) pos.set([x, y, z], i * 12 + c * 3);
      cor.set([-1, 0, 1, 0, 1, 1, -1, 1], i * 8);
      const v = i * 4; idx.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('corner', new THREE.BufferAttribute(cor, 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.drops = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xdbe4ec) }, uOpacity: { value: 0 }, uLen: { value: 1.6 }, uWidth: { value: 0.012 }, uPx: { value: 0.002 }, uFall: { value: 0 }, uSpan: { value: 24 } },
      vertexShader: `#include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec2 corner; uniform float uLen; uniform float uWidth; uniform float uPx; uniform float uFall; uniform float uSpan; varying float vA;
        void main() {
          vec3 c = (modelMatrix * vec4(position.x, mod(position.y - uFall, uSpan), position.z, 1.0)).xyz, down = normalize((modelMatrix * vec4(0.0, -1.0, 0.0, 0.0)).xyz);
          vec3 v = cameraPosition - c; float d = length(v);
          vec3 sd = cross(down, v / max(d, 1e-3)); float sl = length(sd); sd = sl > 1e-4 ? sd / sl : vec3(1.0, 0.0, 0.0);
          vec3 p = c + sd * (corner.x * 0.5 * max(uWidth, d * uPx)) + down * (corner.y * uLen);
          vA = (0.25 + 0.75 * corner.y) * smoothstep(1.0, 3.5, d) * (1.0 - smoothstep(30.0, 55.0, d));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <logdepthbuf_pars_fragment>
        uniform vec3 uColor; uniform float uOpacity; varying float vA;
        void main() {
          #include <logdepthbuf_fragment>
          gl_FragColor = vec4(uColor, uOpacity * vA);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    }));
    this.drops.frustumCulled = false; this.group.add(this.drops);
    // splashes on the ground in front of the camera: little rings that open and fade where drops land (v84), so rain
    // shows on the road being ridden and not only against the sky. Each lands on the real ground (or the sea) and, once
    // played out, lands again somewhere new; heavier rain brings them back sooner
    const M = 240, sp = new Float32Array(M * 12), sc = new Float32Array(M * 8), st = new Float32Array(M * 4).fill(-9), si = new Uint16Array(M * 6);
    for (let i = 0; i < M; i++) { sc.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8); const v = i * 4; si.set([v, v + 2, v + 1, v, v + 3, v + 2], i * 6); }   // (wound to face up)
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('corner', new THREE.BufferAttribute(sc, 2)); sg.setAttribute('t0', new THREE.BufferAttribute(st, 1)); sg.setIndex(new THREE.BufferAttribute(si, 1));
    this.splash = new THREE.Mesh(sg, new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0xe6edf3) }, uOpacity: { value: 0 } },
      vertexShader: `#include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec2 corner; attribute float t0; uniform float uTime; varying vec2 vUv; varying float vAge;
        void main() {
          float age = clamp((uTime - t0) / 0.42, 0.0, 1.0); vAge = age; vUv = corner;
          float r = mix(0.03, 0.13, sqrt(age));
          gl_Position = projectionMatrix * viewMatrix * vec4(position + vec3(corner.x * r, 0.03, corner.y * r), 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <logdepthbuf_pars_fragment>
        uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv; varying float vAge;
        void main() {
          #include <logdepthbuf_fragment>
          float d = length(vUv), ring = smoothstep(0.58, 0.78, d) * (1.0 - smoothstep(0.82, 1.0, d));
          float hit = (1.0 - smoothstep(0.0, 0.4, d)) * (1.0 - smoothstep(0.0, 0.3, vAge));
          float a = max(ring, hit) * (1.0 - vAge) * uOpacity; if (a < 0.01) discard;
          gl_FragColor = vec4(uColor, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    }));
    this.splash.frustumCulled = false; this.splash.visible = false; this.group.add(this.splash); this.splT = 0;
    // rainbow: an annulus at the anti-solar point, 42 degrees out
    const ring = new THREE.RingGeometry(0.95, 1.0, 160, 1, 0, Math.PI * 2);
    this.bow = new THREE.Mesh(ring, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uA: { value: 0 } },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uA; varying vec2 vP; vec3 hue(float t){ return clamp(abs(mod(t*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0,0.0,1.0); }
        void main(){ float r = (length(vP) - 0.95) / 0.05; float e = smoothstep(0.0,0.15,r) * smoothstep(1.0,0.85,r); gl_FragColor = vec4(hue(0.78 * (1.0 - r)) * e * uA, 1.0); }`,
    }));
    this.bow.frustumCulled = false; this.bow.renderOrder = 1; this.bow.visible = false; this.group.add(this.bow); this.bowA = 0;
    this.toastT = 0; this.chanSeen = new Set();
    // storms
    this.storm = 0; this.flash = 0; this.boltT = 5; this.bolts = []; this.thunder = []; this.stormSeen = false;
    this.boltMat = new THREE.MeshBasicMaterial({ color: 0xe8efff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  }
  // Settings › Weather: 'calm' | 'showers' | 'storms' (older saves stored true/false for "Rain showers")
  mode() { const w = this.g.save && this.g.save.settings && this.g.save.settings.weather; return w === false ? 'calm' : w === 'calm' || w === 'storms' ? w : 'showers'; }
  // each session rolls its own weather (with the default setting): mostly fair with passing trade showers,
  // sometimes showery all day, now and then a stormy day with fronts rolling through
  rollDay() {
    if (this.mode() !== 'showers') { this.day = this.mode() === 'storms' ? 'stormy' : 'fair'; return; }
    if (this.g.save && this.g.save.missions && !this.g.save.missions.st_p) { this.day = 'fair'; return; }   // the first chapter gets the postcard weather
    const r = Math.random(); this.day = r < 0.55 ? 'fair' : r < 0.85 ? 'showery' : 'stormy';
    if (this.day === 'showery') this.spawnT = 2;
    if (this.g.save && !this.g.save.intro) return;   // a first session has enough to read (how-to card, Tutu's call)
    this.g.ui.toast({ fair: 'Today: fair, with the odd trade-wind shower', showery: 'Today: showery — liquid sunshine on and off all day', stormy: 'Today: unsettled — storm fronts rolling through' }[this.day]);
  }
  // how stormy it should be right now: the setting (or a stormy day) cycles fronts through; a job can bring one with it
  stormTarget() {
    const g = this.g, M = g.missions, m = M && M.active;
    if (m && m.storm && M.st && m.legs && m.legs[M.st.leg] && !m.legs[M.st.leg].calm && (m.legs[M.st.leg].veh === 'heli' || m.storm === 'all')) return 0.9;   // the medicine run's channel crossing; the Kona storm chapter (until a calm leg: the morning after)
    if (this.mode() === 'storms') return 0.25 + 0.75 * Math.max(0, Math.sin(this.t * 2 * Math.PI / 480));   // fronts roll through every eight minutes or so
    if (this.mode() === 'showers' && this.day === 'stormy') return Math.max(0, 0.9 * Math.sin(this.t * 2 * Math.PI / 600 - 0.6));   // a stormy day: rougher spells, then breaks
    return 0;
  }
  spawnBolt(cam) {
    const g = this.g, H = g.world.heights, cd = new THREE.Vector3(); g.world.camera.getWorldDirection(cd);
    const ang = Math.atan2(cd.x, cd.z) + (this.rnd() - 0.5) * 2.2, d = 1500 + this.rnd() * 6000;
    const x = cam.x + Math.sin(ang) * d, z = cam.z + Math.cos(ang) * d, gy = Math.max(0, H.h(x, z)), top = Math.max(gy + 400, 1100);
    // a jagged channel down from the cloud base, with a branch or two
    const pts = [], n = 14; let px = x + (this.rnd() - 0.5) * 300, pz = z + (this.rnd() - 0.5) * 300;
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push(new THREE.Vector3(px, top + (gy - top) * t, pz)); px += (this.rnd() - 0.5) * 90 + (x - px) * 0.25; pz += (this.rnd() - 0.5) * 90 + (z - pz) * 0.25; }
    const r = Math.max(2.5, d * 0.0016), grp = new THREE.Group();
    grp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.1), 40, r, 4, false), this.boltMat));
    for (let b = 0; b < 2; b++) {
      const k = 3 + Math.floor(this.rnd() * 6), q = [pts[k].clone()]; let bx = q[0].x, by = q[0].y, bz = q[0].z;
      for (let i = 0; i < 5; i++) { bx += (this.rnd() - 0.5) * 160; by -= 60 + this.rnd() * 80; bz += (this.rnd() - 0.5) * 160; q.push(new THREE.Vector3(bx, by, bz)); }
      grp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 12, r * 0.55, 3, false), this.boltMat));
    }
    this.group.add(grp); this.bolts.push({ grp, life: 0.32 });
    this.flash = 1; g.world.sky.flash = 1;
    const dist = Math.hypot(x - cam.x, z - cam.z, top * 0.4 - cam.y);
    this.thunder.push({ t: dist / 343, v: Math.min(1, 2200 / dist), near: dist < 2200 });
  }
  // rain on the roof: follows the shower, hushes while a menu or the map is open
  sound(muted) {
    const A = this.g.audio; if (!A.on) return;
    if (!this.rainSnd) this.rainSnd = A.ambLoop ? A.ambLoop('rain', 'highpass', 2400, 0.4, 3.4) : A.noiseLoop('highpass', 2400, 0.4);
    const want = muted ? 0 : this.rain * 0.22;
    if (Math.abs(want - (this.lastRain ?? -1)) > 0.004) { this.lastRain = want; this.rainSnd.g.gain.setTargetAtTime(want, A.ctx.currentTime, 0.4); }
    // a storm howls: low, breathy wind that rises and falls with the gusts
    if (!this.windSnd) this.windSnd = A.ambLoop ? A.ambLoop('wind', 'bandpass', 380, 0.9, 0.55) : A.noiseLoop('bandpass', 380, 0.9);
    const ww = muted ? 0 : Math.min(0.2, this.storm * 0.16 + Math.max(0, this.speed - 14) * 0.004);
    if (Math.abs(ww - (this.lastWind ?? -1)) > 0.004) { this.lastWind = ww; this.windSnd.g.gain.setTargetAtTime(ww, A.ctx.currentTime, 0.6); if (A.ambTone) A.ambTone(this.windSnd, 300 + this.speed * 9, 900 + this.speed * 60, 0.8); else this.windSnd.f && this.windSnd.f.frequency.setTargetAtTime(300 + this.speed * 9, A.ctx.currentTime, 0.8); }
  }
  windAt(x, z, y) {
    let boost = 0, ch = null;
    for (const c of CHANNELS) { const d = Math.hypot(c.x - x, c.z - z); if (d < c.r) { const k = c.b * (1 - d / c.r); if (k > boost) { boost = k; ch = c; } } }
    return { boost, ch, alt: Math.min(0.6, Math.max(0, y) / 2500) };
  }
  spawnSquall(focus, near) {
    // squalls form upwind and ride the trades across the islands (on a showery day, closer in and more of them)
    const up = near ? 2500 + this.rnd() * 7000 : 9000 + this.rnd() * 9000, side = (this.rnd() - 0.5) * (near ? 6000 : 12000);
    const x = focus.x - TRADE[0] * up + TRADE[1] * side, z = focus.z - TRADE[1] * up - TRADE[0] * side, R = 1300 + this.rnd() * 1400;
    const cap = new THREE.Mesh(cloudGeo(this.rnd), cloudMat());
    cap.scale.set(R * 1.15, 620, R * 1.15); cap.rotation.y = this.rnd() * 6.283;
    const cur = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.85, R, 1, 28, 1, true), new THREE.MeshBasicMaterial({ map: this.curtainTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.55, fog: true }));
    this.curtainTex.repeat.set(8, 1);
    const grp = new THREE.Group(); grp.add(cap, cur); this.group.add(grp);
    this.squalls.push({ x, z, R, grp, cap, cur, life: 600 + this.rnd() * 300, a: 0 });
  }
  update(dt, focus, cam) {
    const g = this.g, sky = g.world.sky, water = g.world.water, v = g.player;
    this.t += dt;
    // trade winds: steady, with gusts on top
    const { boost, ch, alt } = this.windAt(focus.x, focus.z, focus.y);
    const gust = 1 + 0.3 * Math.sin(this.t * 0.61) * Math.sin(this.t * 0.17 + 1.3) + 0.15 * Math.sin(this.t * 2.3) * Math.sin(this.t * 0.9);
    this.storm = damp(this.storm, this.stormTarget(), 0.06, dt);
    const S = this.storm, gustS = 1 + S * (0.35 * Math.sin(this.t * 1.7) * Math.sin(this.t * 0.43 + 2) + 0.2 * Math.sin(this.t * 3.1));
    const want = 6.5 * (1 + boost + alt) * gust * gustS * (1 + this.rain * 0.8 * (1 - S)) * (1 + S * 1.15);   // a storm roughly doubles the trades: ~45 mph, gusting 60
    this.speed = damp(this.speed, want, 1.5, dt);
    this.wx = TRADE[0] * this.speed; this.wz = TRADE[1] * this.speed;
    const veg = g.world.veg; if (veg && veg.u.uWind) { veg.u.uWind.value = Math.min(3.2, 0.45 + this.speed / 12); veg.u.uWDir.value.set(TRADE[0], TRADE[1]); }   // trees bend with it
    // sea state follows the wind (and the channels pile it up)
    const calm = g.missions && g.missions.active && g.missions.active.special === 'smooth' ? 0.8 : 1;   // the evening lull for a sunset cruise
    water.sea = damp(water.sea, (0.85 + this.speed / 30 + boost * 0.5 + S * 0.9) * calm, 0.3, dt); water.u.uSea.value = water.sea;
    if (S > 0.45 && !this.stormSeen) { this.stormSeen = true; g.ui.toast('Storm moving in — heavy rain, strong gusts, big seas'); }
    if (S < 0.1) this.stormSeen = false;
    if (ch && !this.chanSeen.has(ch.n) && v.kind !== 'bike') { this.chanSeen.add(ch.n); g.ui.toast(`${ch.n}: trades funnel through here — expect gusts and chop`); }
    // squalls
    this.spawnT -= dt;
    const first = this.g.save && this.g.save.missions && !this.g.save.missions.st_p && this.mode() !== 'storms';   // no squalls over the first chapter
    const showers = !first && (this.mode() !== 'calm' || this.storm > 0.2);   // Settings › Weather
    const wet = this.day === 'showery';
    if (this.spawnT <= 0) { this.spawnT = (wet ? 18 + this.rnd() * 30 : 50 + this.rnd() * 70) * (1 - this.storm * 0.6); if (showers && this.squalls.length < (wet ? 5 : 3) + Math.round(this.storm * 3)) this.spawnSquall(focus, wet); }
    let rain = 0, near = null;
    for (let i = this.squalls.length - 1; i >= 0; i--) {
      const s = this.squalls[i]; s.life -= dt; s.x += this.wx * 0.9 * dt; s.z += this.wz * 0.9 * dt;
      if (!showers) { s.life = Math.min(s.life, 0); s.a = Math.min(s.a, 0.6); }   // switched off: let them drift away fast
      const d = Math.hypot(s.x - focus.x, s.z - focus.z);
      if (s.life <= 0 || d > 30000) { s.a -= dt * 0.1; if (s.a <= 0) { this.group.remove(s.grp); s.grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); this.squalls.splice(i, 1); continue; } }
      else s.a = Math.min(1, s.a + dt * 0.05);
      s.grp.position.set(s.x, 0, s.z); s.cap.position.y = 720; s.cur.scale.y = 730; s.cur.position.y = 365;   // trade cumulus bases sit around 700 m
      s.cap.material.opacity = 0.85 * s.a; s.cur.material.opacity = 0.5 * s.a;
      if (d < s.R) rain = Math.max(rain, s.a * Math.min(1, (s.R - d) / 400));
      if (!near || d < near.d) near = { s, d };
    }
    rain = Math.max(rain, S * (0.5 + 0.4 * Math.pow(Math.sin(this.t * 0.11), 2)));   // under a storm it rains everywhere, in waves
    this.rain = damp(this.rain, rain, 1.2, dt);
    sky.wet = this.rain; sky.storm = S;
    this.ground = Math.max(this.rain, (this.ground || 0) - dt * 0.015); const tu = g.world.terrain.uniforms; if (tu.uWet) tu.uWet.value = this.ground;   // roads stay wet a while after the rain
    // lightning, and thunder arriving at the speed of sound
    if (S > 0.5) { this.boltT -= dt; if (this.boltT <= 0) { this.boltT = (3 + this.rnd() * 12) / S; this.spawnBolt(cam); } }
    for (let i = this.bolts.length - 1; i >= 0; i--) { const b = this.bolts[i]; b.life -= dt; b.grp.visible = b.life > 0.2 || (b.life > 0.06 && b.life < 0.14); if (b.life <= 0) { this.group.remove(b.grp); b.grp.traverse(o => o.geometry && o.geometry.dispose()); this.bolts.splice(i, 1); } }
    for (let i = this.thunder.length - 1; i >= 0; i--) { const th = this.thunder[i]; th.t -= dt; if (th.t <= 0) { g.audio.thunder && g.audio.thunder(th.v, th.near); this.thunder.splice(i, 1); } }
    if (this.rain > 0.3 && this.toastT <= 0 && S < 0.3) { this.toastT = 180; g.ui.toast('Passing squall — liquid sunshine, gusty trades'); this.wasWet = true; }
    this.toastT -= dt;
    // rain streaks follow the camera
    const DU = this.drops.material.uniforms;
    DU.uOpacity.value = Math.min(0.9, this.rain * (0.55 + S * 0.35)); this.drops.visible = this.rain > 0.02;
    // the streaks take the light of the hour: full-bright drops on a night sky read as stars through the storm
    { const nt = sky.night || 0, k = 1 - nt * 0.72; if (Math.abs(k - (this.dropK ?? -1)) > 0.01) { this.dropK = k; DU.uColor.value.setHex(0xdbe4ec).multiplyScalar(k); } }
    this.drops.scale.set(1 - S * 0.5, 1, 1 - S * 0.5);   // the same drops packed closer: a downpour
    DU.uLen.value = 1.6 * (1 + S * 0.35);   // falling harder: longer streaks
    // the splashes: only with the camera near the ground (not from a helicopter up high)
    { const H = g.world.heights, gy = H.h(cam.x, cam.z), on = this.rain > 0.12 && cam.y - Math.max(gy, 0) < 40;
      this.splash.visible = on;
      if (on) {
        const SU = this.splash.material.uniforms, geo2 = this.splash.geometry, P2 = geo2.attributes.position, T2 = geo2.attributes.t0, n = g.save && g.save.settings && g.save.settings.quality === 0 ? 150 : 240;
        this.splT += dt; SU.uTime.value = this.splT; SU.uOpacity.value = Math.min(0.7, this.rain - 0.1); SU.uColor.value.setHex(0xe6edf3).multiplyScalar(this.dropK ?? 1);
        geo2.setDrawRange(0, n * 6);
        const f = g.world.camera.getWorldDirection(this.fwd ||= new THREE.Vector3()), fa = Math.atan2(f.z, f.x), gap = 0.6 * (1 - Math.min(1, this.rain));
        let moved = false;
        for (let i = 0; i < n; i++) {
          if (this.splT < T2.array[i * 4] + 0.42) continue;   // (still playing, or not landed yet)
          const a = fa + (this.rnd() - 0.5) * 2.2, d = 1.5 + Math.pow(this.rnd(), 0.7) * 15, x = cam.x + Math.cos(a) * d, z = cam.z + Math.sin(a) * d, y = Math.max(H.h(x, z), 0), t = this.splT + this.rnd() * (0.05 + gap);
          for (let c = 0; c < 4; c++) { P2.array.set([x, y, z], (i * 4 + c) * 3); T2.array[i * 4 + c] = t; }
          moved = true;
        }
        if (moved) { P2.needsUpdate = true; T2.needsUpdate = true; }
      }
    }
    { const c = g.world.camera, H = g.world.renderer.domElement.height || 1; DU.uPx.value = 1.25 * 2 * Math.tan((c.fov || 60) * Math.PI / 360) / H; }   // (a streak's least width, in metres per metre away)
    const dq = g.save && g.save.settings && g.save.settings.quality === 0 ? 1400 : 2400; if (this.dropN !== dq) { this.dropN = dq; this.drops.geometry.setDrawRange(0, dq * 6); }   // phones: half the streaks
    if (this.drops.visible) { DU.uFall.value = (DU.uFall.value + dt * (32 + S * 14)) % 2400; this.drops.position.set(cam.x, cam.y - 4, cam.z); this.drops.rotation.z = this.wx * (0.01 + S * 0.025); this.drops.rotation.x = -this.wz * (0.01 + S * 0.025); }   // sideways in a storm

    // rainbow: sun behind you, a squall in front of you
    const sun = sky.sunDir, anti = new THREE.Vector3(-sun.x, -sun.y, -sun.z);
    let bow = 0;
    if (sun.y > 0.03 && sun.y < 0.62 && near && this.rain < 0.25) {
      const dx = (near.s.x - focus.x) / Math.max(1, near.d), dz = (near.s.z - focus.z) / Math.max(1, near.d), ah = Math.hypot(anti.x, anti.z) || 1;
      const facing = dx * anti.x / ah + dz * anti.z / ah;
      if (facing > 0.6 && near.d < 9000) bow = near.s.a * Math.min(1, (facing - 0.6) / 0.25) * (this.wasWet ? 1 : 0.6);
    }
    this.bowA = damp(this.bowA, bow, 0.4, dt);
    this.bow.visible = this.bowA > 0.01;
    if (this.bow.visible) {
      const D = 7000, R = D * Math.tan(42 * Math.PI / 180);
      this.bow.position.set(cam.x + anti.x * D, cam.y + anti.y * D, cam.z + anti.z * D); this.bow.scale.setScalar(R); this.bow.lookAt(cam);
      this.bow.material.uniforms.uA.value = this.bowA * 0.32;
      if (this.bowA > 0.5 && !this.bowSeen) { this.bowSeen = true; g.ui.toast('Anuenue — rainbow!'); }
    }
  }
}
