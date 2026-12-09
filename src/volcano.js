// Kīlauea, alive: a lava lake on the floor of Halemaʻumaʻu with episodic fountains, a gas plume that rides the wind,
// glow on the clouds at night, and the odd earthquake when you're close. During "Pele's Fury" a fissure opens on the
// East Rift Zone and sends a flow downhill to the sea, with a steam plume where it meets the ocean.
import * as THREE from 'three';
import { lonLatToWorld, damp } from './core.js';

const SUMMIT = [-155.2830, 19.4075];   // Halemaʻumaʻu
const RIFT = [-155.0900, 19.3905];     // the mission's fissure, just downrift of Puʻu ʻŌʻō

// Lava as it looks in Halemaʻumaʻu: a black-to-silver crust broken into plates by glowing cracks, the plates drifting
// away from the upwelling and the cracks opening and healing as they go, molten patches where the fountains play.
// (It used to be a texture of random orange scribbles.) One shader on the lake and on the rift flow; the pattern is
// worked out per pixel from world position, so it never repeats, and fades to its average colour with distance.
const LAVA_GLSL = /* glsl */`
uniform float uTime; uniform float uNight; uniform vec2 uVent; uniform float uEp; uniform float uSpread; uniform sampler2D uMask; uniform vec4 uMaskT;
varying vec2 vLP;   // metres from the lake's middle (or across and along the flow): small numbers keep the pattern exact
vec2 lvH2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float lvH(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 15731.743); }
float lvN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lvH(i), lvH(i + vec2(1.0, 0.0)), f.x), mix(lvH(i + vec2(0.0, 1.0)), lvH(i + vec2(1.0, 1.0)), f.x), f.y); }
// cells (the crust plates): x = distance to the nearest crack, y = which plate
vec2 lvVor(vec2 x) {
  vec2 n = floor(x), f = fract(x), mg = vec2(0.0), mr = vec2(0.0); float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), r = g + 0.15 + 0.7 * lvH2(n + g) - f; float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = mg + vec2(float(i), float(j)), r = g + 0.15 + 0.7 * lvH2(n + g) - f, dd = r - mr;
    if (dot(dd, dd) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(dd)));
  }
  return vec2(md, lvH(n + mg));
}
// how much of a pixel (width aa) at distance x from the crack's mid-line is crack (half-width w): thin cracks far off
// come out faint instead of as one-pixel orange wires
float lvCov(float x, float w, float aa) { float lo = max(x - 0.5 * aa, -w), hi = min(x + 0.5 * aa, w); return clamp((hi - lo) / aa, 0.0, 1.0); }
vec3 lava(vec2 p, float k) {
  float heat = clamp((k - 0.3) / 0.7, 0.0, 1.0), cb;
#ifndef LAVA_FLOW
  // the crater floor: hot round the vents; during an episode a fresh flow spreads out east across it, its margin in
  // lobes and toes, and once the fountains stop it crusts over where it lies (only the vents keep glowing)
  vec2 dv2 = p - uVent; float dE = length(vec2(dv2.x * (dv2.x > 0.0 ? 0.55 : 1.4), dv2.y));
  float lob = (lvN(p * 0.008 + 2.0) - 0.5) * 0.5 + (lvN(p * 0.03 + 7.0) - 0.5) * 0.16;
  float fresh = 1.0 - smoothstep(0.75, 1.0, dE / uSpread + lob);
  heat = max(heat, max(exp(-dE / 70.0), fresh * (0.04 + 0.86 * uEp)));
#endif
  cb = 0.1 + 0.9 * smoothstep(0.02, 0.35, heat);                    // cold crust: dull seams, not glowing cracks
#ifdef LAVA_FLOW
  vec2 dir = vec2(0.0, 1.0); float spd = 0.8;                      // down the channel
#else
  vec2 dv = p - uVent; float dl = length(dv); vec2 dir = dl > 1.0 ? dv / dl : vec2(0.0); float spd = 0.55;   // away from the upwelling
#endif
  // two crack networks on a cycle, each drifting then fading out as the other fades in: plates split and weld
  const float T = 34.0;
  float ph0 = fract(uTime / T), ph1 = fract(uTime / T + 0.5), w0 = 1.0 - abs(2.0 * ph0 - 1.0);
  vec2 q0 = p - dir * spd * T * (ph0 - 0.5), q1 = p - dir * spd * T * (ph1 - 0.5);
  const float S = 1.0 / 26.0;                                      // plates ~26 m across (a constant: scaled by position, the pattern tore)
  vec2 v0 = lvVor(q0 * S + vec2(17.0, 3.0)), v1 = lvVor(q1 * S + vec2(-5.0, 41.0));
  float wd = mix(0.006, 0.032, heat), aa0 = fwidth(v0.x) + 1e-5, aa1 = fwidth(v1.x) + 1e-5;
  float wv0 = wd * (0.4 + 1.2 * lvN(q0 * 0.07)), wv1 = wd * (0.4 + 1.2 * lvN(q1 * 0.07 + 9.0));   // cracks pinch and widen
  // some stretches of crack have skinned over and glow dull red; others are open and bright
  float sg0 = 0.25 + 0.75 * smoothstep(0.3, 0.65, lvN(q0 * 0.045 + 3.0)), sg1 = 0.25 + 0.75 * smoothstep(0.3, 0.65, lvN(q1 * 0.045 + 7.0));
  sg0 *= cb; sg1 *= cb;
  float c = mix(lvCov(v1.x, wv1, aa1) * sg1, lvCov(v0.x, wv0, aa0) * sg0, w0);
  float core = mix(lvCov(v1.x, wv1 * 0.4, aa1) * sg1, lvCov(v0.x, wv0 * 0.4, aa0) * sg0, w0);
  float halo = mix(exp(-v1.x / (wv1 * 2.5 + 0.003)) * sg1, exp(-v0.x / (wv0 * 2.5 + 0.003)) * sg0, w0);
  float id = mix(v1.y, v0.y, w0);
  // the crust: glassy black to silver-grey, a little different plate to plate; unlit at night but for the lake's own glow
  float tx = lvN(p * 0.35) * 0.5 + lvN(p * 1.3) * 0.3 + lvN(p * 4.1) * 0.2;
  vec3 crust = vec3(0.022, 0.024, 0.028) + vec3(0.05, 0.053, 0.06) * (0.45 * id + 0.55 * tx);   // fresh basalt: black, a little blue
  crust += vec3(0.02, 0.022, 0.026) * smoothstep(0.62, 0.9, tx) * (1.0 - uNight);                     // its glassy silver sheen
  crust = crust * mix(1.0, 0.25, uNight) + vec3(0.07, 0.012, 0.0) * uNight * heat * 0.6;
  float flick = 0.82 + 0.18 * lvN(p * 0.15 + vec2(uTime * 0.6, -uTime * 0.45));
  float gk = (0.8 + 1.5 * uNight) * flick;
  vec3 edge = vec3(0.92, 0.13, 0.012), hot = vec3(1.0, 0.5, 0.1);
  vec3 col = crust + edge * gk * halo * mix(0.02 + 0.1 * heat, 0.08 + 0.25 * heat, uNight) * cb;   // the crust lit red along the cracks
  col = mix(col, edge * gk, c);
  col = mix(col, hot * gk * 1.25, core);
  // molten patches over the upwelling, where the fountains play
  float melt = smoothstep(0.7, 0.9, lvN(p * 0.022 + vec2(uTime * 0.012, -uTime * 0.009)) * 0.55 + heat * 0.5);
  vec3 molten = mix(edge, hot, lvN(p * 0.25 + vec2(uTime * 0.25, uTime * 0.1))) * gk * 1.15;
  col = mix(col, molten * (0.75 + 0.25 * tx), melt);
#ifndef LAVA_FLOW
  // ooze-outs: lava squeezing up through the crust far from the vents, between episodes
  float ooze = smoothstep(0.93, 0.975, lvN(p * 0.05 + 17.0)) * smoothstep(0.45, 0.8, lvN(p * 0.004 + vec2(3.0, uTime * 0.002)));
  col = mix(col, molten * 0.9, ooze * (1.0 - 0.6 * uEp));
#endif
  // far off, the network is finer than a pixel: settle on its average colour instead of shimmering
  float fp = length(fwidth(p));
  vec3 avg = crust + edge * gk * (0.008 * cb + (0.15 + 0.2 * uNight) * heat * heat) + molten * melt * 0.8;
  return mix(col, avg, smoothstep(2.5, 8.0, fp));
}
`;
function lavaMaterial(flow) {
  const m = new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true, fog: true });
  const u = m.userData.u = { uTime: { value: 0 }, uNight: { value: 0 }, uVent: { value: new THREE.Vector2() }, uOrigin: { value: new THREE.Vector2() }, uEp: { value: 0 }, uSpread: { value: 90 },
    uMask: { value: MASK1 }, uMaskT: { value: new THREE.Vector4(0, 0, 0.5, 0.5) } };
  if (!flow) m.transparent = true;   // the crater floor fades out under the foot of the walls
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    if (flow) sh.defines = Object.assign(sh.defines || {}, { LAVA_FLOW: '' });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLP; uniform vec2 uOrigin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (flow ? 'vLP = uv * 40.0;' : 'vLP = (modelMatrix * vec4(transformed, 1.0)).xz - uOrigin;'));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + LAVA_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = lava(vLP, vColor.r);\n#ifndef LAVA_FLOW\n  diffuseColor.a *= smoothstep(3.0, 32.0, (texture2D(uMask, vLP * uMaskT.xy + uMaskT.zw).r * 255.0 - 128.0) * 0.5);\n#endif');
  };
  m.customProgramCacheKey = () => (flow ? 'lava-flow-v6' : 'lava-lake-v6');
  return m;
}
// a 1×1 "everywhere inside" mask for lava that has no outline
const MASK1 = (() => { const t = new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType); t.needsUpdate = true; return t; })();
// signed distance to a polygon's edge (metres, + inside) on a grid, 2 per metre about 128: the crater floor's outline,
// so the floor can fade out smoothly instead of ending wherever the coarse terrain triangles poke up through it
function polyMask(poly, st) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const [x, z] of poly) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  x0 -= 3 * st; z0 -= 3 * st; const nx = Math.ceil((x1 - x0) / st) + 4, nz = Math.ceil((z1 - z0) / st) + 4, d = new Uint8Array(nx * nz), n = poly.length;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const px = x0 + i * st, pz = z0 + j * st; let md = 1e18, ins = false;
    for (let k = 0, m = n - 1; k < n; m = k++) {
      const ax = poly[m][0], az = poly[m][1], bx = poly[k][0], bz = poly[k][1], ex = bx - ax, ez = bz - az;
      if ((az > pz) !== (bz > pz) && px < ex * (pz - az) / ez + ax) ins = !ins;
      const t = Math.max(0, Math.min(1, ((px - ax) * ex + (pz - az) * ez) / (ex * ex + ez * ez || 1))), dx = ax + ex * t - px, dz = az + ez * t - pz, q = dx * dx + dz * dz;
      if (q < md) md = q;
    }
    d[j * nx + i] = Math.max(0, Math.min(255, Math.round(128 + (ins ? 2 : -2) * Math.sqrt(md))));
  }
  const tex = new THREE.DataTexture(d, nx, nz, THREE.RedFormat, THREE.UnsignedByteType); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return { tex, x0, z0, st, nx, nz };
}
function glowTexture() {   // a wide, soft haze (the old sprite read as a second sun hanging over the crater)
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) { const t = i / 10; gr.addColorStop(t, `rgba(255,255,255,${Math.exp(-t * t * 4.5) * (1 - t)})`); }
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function softTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Volcano {
  constructor(game) {
    this.g = game; this.group = new THREE.Group(); this.group.name = 'volcano';
    this.soft = softTexture();
    this.lakeMat = lavaMaterial(false);
    this.flowMat = lavaMaterial(true);   // fresh lava at the front, cooling crust behind (vertex colour = heat)
    this.glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: '#ff6a1a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.sGlowMat = this.glowMat.clone();   // Halemaʻumaʻu's: faint between episodes, bright while it fountains
    // nothing grows in Halemaʻumaʻu: trees were standing up out of the lava lake
    (game.world.noGrow ||= []).push((x, z) => this.barren(x, z));
    const [sx, sz] = lonLatToWorld(...SUMMIT); this.summit = { x: sx, z: sz, y: 0, ready: false };
    this.plumes = []; this.t = 0; this.episode = { on: false, t: 40 }; this.quakeT = 30; this.quakeSeen = false; this.flow = null;
  }
  // where the lava lake lies: the lowest part of the crater floor, flooded to the height a third of the nearby floor lies below
  lakeSpot() {
    if (this.spot) return this.spot;
    const C = this.g.world.heights.crater;   // Halemaʻumaʻu as it is now: the floor the 2020–2026 eruptions laid down
    if (C) { const I = C.info; this.vent = { x: I.vent[0], z: I.vent[1], y: I.vent[2] }; return (this.spot = { x: I.centre[0], z: I.centre[1], y: I.floor }); }
    const H = this.g.world.heights, s = this.summit; let lo = 1e9, lx = s.x, lz = s.z;
    for (let r = 0; r <= 600; r += 30) { const n = Math.max(1, Math.round(r / 20)); for (let k = 0; k < n; k++) { const a = k / n * 6.283, x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r, h = H.h(x, z); if (h < lo) { lo = h; lx = x; lz = z; } } }
    const hs = []; for (let r = 0; r <= 450; r += 25) { const n = Math.max(1, Math.round(r / 15)); for (let k = 0; k < n; k++) { const a = k / n * 6.283; hs.push(H.h(lx + Math.cos(a) * r, lz + Math.sin(a) * r)); } }
    hs.sort((p, q) => p - q);
    return (this.spot = { x: lx, z: lz, y: Math.max(lo + 3, hs[Math.floor(hs.length * 0.33)] + 1.5) });
  }
  // inside the crater, below its rim: bare rock and lava
  barren(x, z) {
    const s = this.summit; if (Math.abs(x - s.x) > 2000 || Math.abs(z - s.z) > 2000) return false;
    const W = this.g.world, r = W.regionAt(s.x, s.z); if (!r || !W.regions[r]) return false;   // (not before the island's heights are in)
    const H = W.heights; if (H.crater) {   // the pit, its walls, the new cones — and the caldera floor round it (fumes, fresh lava)
      if (Math.abs(H.craterDelta(x, z)) > 2) return true;
      const c = H.crater.info.centre; return Math.hypot(x - c[0], z - c[1]) < 2400 && H.h(x, z) < 1150;
    }
    const L = this.lakeSpot(); return Math.hypot(x - L.x, z - L.z) < 1300 && H.h(x, z) < L.y + 55;
  }
  buildSummit() {
    const s = this.summit, L = this.lakeSpot(), lx = L.x, lz = L.z, lvl = L.y, C = this.g.world.heights.crater;
    s.x = lx; s.z = lz; s.y = lvl;
    if (C) {   // the crater floor (its outline traced from the 2025 imagery) and the pond in the vent
      const V = this.vent, U = this.lakeMat.userData.u; U.uOrigin.value.set(lx, lz); U.uVent.value.set(V.x - lx, V.z - lz);
      const sh = new THREE.Shape((C.info.polyB || C.info.poly).map(([x, z]) => new THREE.Vector2(x - lx, -(z - lz))));   // (a little wider than the floor: it fades out at the edge)
      const mk = polyMask(C.info.poly, 14); U.uMask.value = mk.tex;
      U.uMaskT.value.set(1 / (mk.st * mk.nx), 1 / (mk.st * mk.nz), ((lx - mk.x0) / mk.st + 0.5) / mk.nx, ((lz - mk.z0) / mk.st + 0.5) / mk.nz);
      const fg = new THREE.ShapeGeometry(sh, 4); fg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(fg.attributes.position.count * 3).fill(0.3), 3));
      const floor = new THREE.Mesh(fg, this.lakeMat); floor.rotation.x = -Math.PI / 2; floor.position.set(lx, lvl + 0.35, lz); floor.renderOrder = -1;   // before the plume and the fountain
      const pg = new THREE.CircleGeometry(30, 28); pg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pg.attributes.position.count * 3).fill(1), 3));
      const pond = new THREE.Mesh(pg, this.lakeMat); pond.rotation.x = -Math.PI / 2; pond.position.set(V.x, V.y + 0.3, V.z); pond.renderOrder = -1;
      // the night glow lights the gas column over the vent (down on the floor it read as the whole crater on fire)
      s.glow = new THREE.Sprite(this.sGlowMat); s.glow.position.set(V.x, V.y + 260, V.z); s.glow.scale.set(760, 1100, 1);
      s.o = new THREE.Group(); s.o.add(floor, pond, s.glow); this.group.add(s.o); s.ready = true;
      return;
    }
    this.vent = { x: lx + 105, z: lz - 40, y: lvl };
    this.lakeMat.userData.u.uOrigin.value.set(lx, lz); this.lakeMat.userData.u.uVent.value.set(105, -40);   // (the vents, from the lake's middle)
    // mostly black, cooled crust; the hot part is around the vents, where the fountains play
    const lg = new THREE.RingGeometry(1, 650, 72, 14), lp = lg.attributes.position, lc = new Float32Array(lp.count * 3);
    for (let i = 0; i < lp.count; i++) { const d = Math.hypot(lp.getX(i) - 105, -lp.getY(i) + 40), k = 0.32 + 0.68 * Math.exp(-d / 160); lc.set([k, k * 0.92, k * 0.88], i * 3); }   // (the ring is rotated flat: its y is world −z)
    lg.setAttribute('color', new THREE.BufferAttribute(lc, 3));
    const lake = new THREE.Mesh(lg, this.lakeMat); lake.rotation.x = -Math.PI / 2; lake.position.set(lx, lvl, lz);
    s.glow = new THREE.Sprite(this.glowMat); s.glow.position.set(lx + 60, lvl + 12, lz - 30); s.glow.scale.setScalar(1300);   // low in the crater: the walls hide its middle
    s.o = new THREE.Group(); s.o.add(lake, s.glow); this.group.add(s.o); s.ready = true;
  }
  plume(x, y, z, kind) {   // one puff of a rising, drifting column
    const m = new THREE.SpriteMaterial({ map: this.soft, color: kind === 'laze' ? '#f2f4f5' : '#cfcac2', transparent: true, opacity: 0, depthWrite: false });
    const sp = new THREE.Sprite(m); sp.position.set(x + (Math.random() - 0.5) * 60, y + 20, z + (Math.random() - 0.5) * 60); this.group.add(sp);
    this.plumes.push({ sp, age: 0, life: 70 + Math.random() * 40, kind, s0: kind === 'laze' ? 60 : 90 });
  }
  // a fissure on the East Rift for the lava rescue: the flow follows the steepest way down to the sea
  begin(m) {
    const H = this.g.world.heights, [vx, vz] = lonLatToWorld(...RIFT), path = [[vx, vz]];
    let x = vx, z = vz, dx = 0, dz = 0;
    for (let i = 0; i < 2400; i++) {
      const e = 12, gx = H.h(x + e, z) - H.h(x - e, z), gz = H.h(x, z + e) - H.h(x, z - e), l = Math.hypot(gx, gz) || 1e-6;
      dx = dx * 0.75 - gx / l * 0.25; dz = dz * 0.75 - gz / l * 0.25; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;   // downhill, with some momentum so it doesn't dither
      x += dx * 15; z += dz * 15; path.push([x, z]);
      if (H.h(x, z) < 0.3) break;
    }
    const L = path.length, sideOf = (k, sgn) => { const [ax, az] = path[Math.max(0, k - 2)], [bx, bz] = path[Math.min(L - 1, k + 2)]; let tx = bx - ax, tz = bz - az; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl; return [path[k][0] - tz * sgn * 160, path[k][1] + tx * sgn * 160]; };
    m.victims = [[0.34, 1], [0.58, -1], [0.82, 1]].map(([f, sgn]) => { let p = sideOf(Math.floor(L * f), sgn); if (H.h(p[0], p[1]) < 2) p = sideOf(Math.floor(L * f), -sgn); return p; });
    this.buildFlow(path); this.flow.front = Math.floor(L * 0.12); this.flow.limit = 0;
    return path;
  }
  buildFlow(path) {
    const H = this.g.world.heights, L = path.length, P = [], UV = [], I = []; let along = 0;
    for (let i = 0; i < L; i++) {
      const [x, z] = path[i], [ax, az] = path[Math.max(0, i - 1)], [bx, bz] = path[Math.min(L - 1, i + 1)];
      let tx = bx - ax, tz = bz - az; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      if (i) along += Math.hypot(x - path[i - 1][0], z - path[i - 1][1]);
      const w = 32 + 22 * Math.sin(i * 0.11) + 14 * Math.sin(i * 0.37 + 1.7) + Math.min(30, i * 0.6);   // lobes widen downhill
      for (const k of [-1, 0, 1]) { const px = x - tz * w * k, pz = z + tx * w * k; P.push(px, Math.max(0.2, H.h(px, pz)) + 1.1, pz); UV.push((k + 1) * 0.5 * w / 40, along / 40); }
      if (i) { const b = (i - 1) * 3; for (const [p, q] of [[0, 1], [1, 2]]) I.push(b + p, b + q, b + 3 + p, b + q, b + 3 + q, b + 3 + p); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); geo.setIndex(I);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(P.length).fill(1), 3));
    const mesh = new THREE.Mesh(geo, this.flowMat); mesh.frustumCulled = false; geo.setDrawRange(0, 0);
    const vent = new THREE.Sprite(this.glowMat), front = new THREE.Sprite(this.glowMat);
    const o = new THREE.Group(); o.add(mesh, vent, front); this.group.add(o);
    const vy = Math.max(0, H.h(path[0][0], path[0][1]));
    vent.position.set(path[0][0], vy + 25, path[0][1]); vent.scale.setScalar(520); front.scale.setScalar(260);
    this.flow = { path, o, mesh, front: 0, vent: { x: path[0][0], y: vy, z: path[0][1] }, frontS: front, entry: false };
  }
  end() {
    const f = this.flow; if (!f) return;
    this.group.remove(f.o); f.mesh.geometry.dispose(); this.flow = null;
  }
  update(dt, focus) {
    if (!dt) return;
    const g = this.g, W = g.world, s = this.summit, night = W.sky.night || 0, qm = g.save.settings.quality === 0 ? 0.5 : 1;   // phones: half the fire and smoke
    const ds = Math.hypot(s.x - focus.x, s.z - focus.z);
    if (!s.ready && ds < 30000 && W.regionAt(s.x, s.z) && W.regions[W.regionAt(s.x, s.z)]) this.buildSummit();
    this.t += dt;
    for (const M of [this.lakeMat, this.flowMat]) { M.userData.u.uTime.value = this.t % 3400; M.userData.u.uNight.value = night; }   // (the crust drifts)
    { const U = this.lakeMat.userData.u, on = this.episode.on;   // an episode: the vent field brightens, a fresh flow spreads east; then it cools
      U.uEp.value = damp(U.uEp.value, on ? 1 : 0, 0.25, dt); if (on) U.uSpread.value = Math.min(650, U.uSpread.value + dt * 9); }   // (the field holds its size as it cools)
    this.glowMat.opacity = night * 0.32;   // glow on the gas over the crater at night
    this.sGlowMat.opacity = night * (0.05 + 0.2 * this.lakeMat.userData.u.uEp.value);
    if (s.ready) {
      s.o.visible = ds < 60000;
      // episodic fountaining: a minute or two of fire, then a few minutes' pause
      const E = this.episode; E.t -= dt;
      if (E.t <= 0) { E.on = !E.on; E.t = E.on ? 60 + Math.random() * 60 : 160 + Math.random() * 200; if (E.on) this.lakeMat.userData.u.uSpread.value = 90; if (E.on && ds < 25000) g.ui.toast('Kilauea is fountaining in Halemaʻumaʻu'); }
      if (ds < 40000) {
        const V = this.vent, rate = (E.on ? 60 : 5) * qm, vmax = E.on ? 62 : 14;   // episodes throw fountains a couple of hundred metres up
        for (let k = 0, n = Math.random() < (rate * dt) % 1 ? Math.ceil(rate * dt) : Math.floor(rate * dt); k < n; k++)
          g.fx.emit(E.on ? (Math.random() < 0.3 ? 'spatter' : 'fountain') : 'lava', V.x + (Math.random() - 0.5) * 22, V.y + 2, V.z + (Math.random() - 0.5) * 22, (Math.random() - 0.5) * 8, vmax * (0.55 + Math.random() * 0.45), (Math.random() - 0.5) * 8, 1, 4);
        if (Math.random() < dt * (E.on ? 1.2 : 0.4) * qm) this.plume(V.x, V.y + (E.on ? 170 : 50), V.z, 'gas');
      }
      // earthquakes when you're close
      if (ds < 7000) { this.quakeT -= dt; if (this.quakeT <= 0) { this.quakeT = 25 + Math.random() * 50; g.cam.shake = Math.max(g.cam.shake || 0, 0.55); g.audio.thunder && g.audio.thunder(0.35, false); if (!this.quakeSeen) { this.quakeSeen = true; g.ui.toast('Earthquake! Kilauea stay restless'); } } }
    }
    // the rift eruption during the rescue: the front creeps downhill over the length of the job
    const f = this.flow, M = g.missions;
    if (f) {
      const st = M && M.st, m = M && M.active;
      if (!m || m.special !== 'lava') { this.end(); }
      else {
        const L = f.path.length, want = Math.floor(L * Math.min(1, 0.15 + 0.85 * st.t / 600));   // reaches the sea in about ten minutes
        if (want > f.front || !f.shaded) {   // glowing near the vent and the front, dark crust in between
          f.front = Math.max(f.front, want); f.mesh.geometry.setDrawRange(0, Math.max(0, f.front - 1) * 12); f.shaded = true;
          const C = f.mesh.geometry.attributes.color;
          for (let i = 0; i < L; i++) { const hot = Math.max(Math.exp(-(f.front - i) / 25), Math.exp(-i / 18), 0.22), k = 0.3 + 0.7 * hot; for (let j = 0; j < 3; j++) C.setXYZ(i * 3 + j, k, k * (0.85 + 0.15 * hot), k * (0.8 + 0.2 * hot)); }
          C.needsUpdate = true;
        }
        const [fx, fz] = f.path[Math.min(L - 1, f.front)], fy = Math.max(0, W.heights.h(fx, fz));
        f.frontS.position.set(fx, fy + 40, fz);
        const dv = Math.hypot(f.vent.x - focus.x, f.vent.z - focus.z);
        if (dv < 30000) {
          for (let k = 0; k < (Math.random() < 0.6 * qm ? 2 : 1); k++) g.fx.emit('lava', f.vent.x + (Math.random() - 0.5) * 140, f.vent.y + 3, f.vent.z + (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 6, 30 + Math.random() * 25, (Math.random() - 0.5) * 6, 1, 6);   // a curtain of fire along the fissure
          if (Math.random() < dt * 1.5) this.plume(f.vent.x, f.vent.y + 100, f.vent.z, 'gas');
          if (Math.random() < dt * 6) g.fx.emit('glow', fx + (Math.random() - 0.5) * 60, fy + 3, fz + (Math.random() - 0.5) * 60, 0, 3, 0, 1, 18, [1.0, 0.42, 0.1]);
          if (dv < 6000) { this.quakeT -= dt; if (this.quakeT <= 0) { this.quakeT = 18 + Math.random() * 30; g.cam.shake = Math.max(g.cam.shake || 0, 0.5); } }
        }
        if (f.front >= L - 1) {   // ocean entry: laze billows where the lava hits the sea
          if (!f.entry) { f.entry = true; g.ui.toast('The flow has reached the ocean — stay clear of the laze plume'); }
          if (Math.random() < dt * 2.5) this.plume(fx, 4, fz, 'laze');
          if (Math.random() < dt * 10) g.fx.emit('steam', fx + (Math.random() - 0.5) * 80, 3, fz + (Math.random() - 0.5) * 80, 0, 6, 0, 1, 20);
        }
      }
    }
    // plume puffs rise, spread and drift downwind
    const Wd = g.weather, wx = Wd ? Wd.wx : -5, wz = Wd ? Wd.wz : 3;
    for (let i = this.plumes.length - 1; i >= 0; i--) {
      const p = this.plumes[i]; p.age += dt; const k = p.age / p.life;
      if (k >= 1) { this.group.remove(p.sp); p.sp.material.dispose(); this.plumes.splice(i, 1); continue; }
      p.sp.position.x += wx * (0.4 + k) * dt; p.sp.position.z += wz * (0.4 + k) * dt; p.sp.position.y += (p.kind === 'laze' ? 6 : 9) * (1 - k * 0.6) * dt;
      p.sp.scale.setScalar(p.s0 + k * (p.kind === 'laze' ? 420 : 650));
      p.sp.material.opacity = Math.min(1, p.age / 6) * (1 - k) * (p.kind === 'laze' ? 0.55 : 0.42);
      if (p.kind === 'gas') p.sp.material.color.setRGB(0.81 + night * 0.15, 0.79 - night * 0.25, 0.76 - night * 0.45);   // lit orange from below at night
    }
  }
}
