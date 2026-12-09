// Punahou School during Carnival — where the story starts. Laid out from the map data (data/punahou.json, built by
// the pipeline's carnival layout): E.K. Fernandez rides on Chamberlain Field (the lowest field, between Palm Drive and
// Chamberlain Drive), booths along Chamberlain Drive — malasadas and the long line for them, teri burgers, Portuguese
// bean soup, the jams-and-jellies table with its mango chutney, the Sound Booth in front of Mamiya — Punahou's own
// games along the field, the White Elephant tent and parking on Rice Field, string lights everywhere. And the campus:
// the Kaʻahumanu lava-rock wall along Punahou Street and Wilder Avenue under its night-blooming cereus (not in bloom in
// February), Pauahi Hall in blue lava rock under its buff and blue dome, white-plastered Old School Hall (1851),
// Thurston Memorial Chapel rising out of the Lily Pond, and the flagpole at the centre of Rice Field.
// Far (2.6 km): the rides and their lights. Near (900 m): everything. The crowd is the shared People system's.
import * as THREE from 'three';
import { VB, PROP_MAT, signTexture } from './props.js';
import { shadowize } from './shadows.js';
import { disposeDeep } from '../core.js';
import { LANDMARK_SPOTS } from './landmarks.js';
import { carGeo } from '../vehicles/cars.js';

// the generic footprints the hand-built buildings stand in for: Thurston Chapel, Pauahi Hall, Old School Hall
LANDMARK_SPOTS.push({ at: [-157.82828, 21.30294], r: 17 }, { at: [-157.831071, 21.303814], r: 19 }, { at: [-157.8301735, 21.3031404], r: 11 });

const FAR = 2600, NEAR = 900, ANIM = 1600;
const M = (s, c) => s + '|' + c;   // a colour on a props.js surface
const METAL = M('metal', '#c9ccd0'), WHITE = M('paint', '#f4f4f0'), CANVAS = (c) => M('canvas', c);
let GLOW = null;
function glowTex() {
  if (GLOW) return GLOW;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,0.95)'); g.addColorStop(0.42, 'rgba(255,255,255,0.28)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); GLOW = new THREE.CanvasTexture(c); return GLOW;
}
// bulbs: a Points cloud with a soft glow, brighter after dark (Punahou.update sets the opacity)
function bulbs(list, size = 0.55) {
  const P = new Float32Array(list.length * 3), C = new Float32Array(list.length * 3), col = new THREE.Color();
  list.forEach(([x, y, z, c], i) => { P.set([x, y, z], i * 3); col.set(c || '#ffd9a0'); C.set([col.r, col.g, col.b], i * 3); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  const m = new THREE.PointsMaterial({ size, map: glowTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: true, opacity: 0.5 });
  const p = new THREE.Points(g, m); p.userData.bulbs = true; p.frustumCulled = true; g.computeBoundingSphere(); return p;
}
const BULB = ['#ffd9a0', '#ff5d5d', '#ffd166', '#7bdff2', '#b8f2a0', '#ff9ecb', '#ffffff'];
const meshOf = (vb) => { const m = new THREE.Mesh(vb.build(), PROP_MAT); return m; };
// a sign: placed like any object, then painted into one atlas and merged into one mesh with every other sign (signAtlas)
function board(lines, w, h, bg, fg = '#ffffff', border = '#ffffff') { const o = new THREE.Object3D(); o.userData.signSpec = { lines, w, h, bg, fg, border }; return o; }
// all the signs in one texture and one draw call; their boards go into the props mesh. They light up after dark.
function signAtlas(list, vb) {
  const CW = 384, W = 2048, cells = list.map((o) => ({ o, s: o.userData.signSpec, hp: Math.max(40, Math.round(CW * o.userData.signSpec.h / o.userData.signSpec.w)) }));
  let x = 0, y = 0, rowH = 0; for (const c of cells) { if (x + CW > W) { x = 0; y += rowH; rowH = 0; } c.x = x; c.y = y; x += CW + 4; rowH = Math.max(rowH, c.hp + 4); }
  const Ht = THREE.MathUtils.ceilPowerOfTwo(Math.max(64, y + rowH)), cv = document.createElement('canvas'); cv.width = W; cv.height = Ht; const ctx = cv.getContext('2d');
  const P = [], U = [], N = [], I = [], v = new THREE.Vector3(), m4 = new THREE.Matrix4(), nrm = new THREE.Vector3();
  for (const c of cells) {
    const t = signTexture(c.s.lines, { w: CW, h: c.hp, bg: c.s.bg, fg: c.s.fg, border: c.s.border, font: 'bold 48px system-ui, sans-serif' }); ctx.drawImage(t.image, c.x, c.y); t.dispose();
    c.o.updateMatrix(); m4.copy(c.o.matrix); nrm.set(0, 0, 1).transformDirection(m4);
    const b = P.length / 3, hw = c.s.w / 2, hh = c.s.h / 2;
    for (const [lx, ly, u, vv] of [[-hw, -hh, c.x / W, 1 - (c.y + c.hp) / Ht], [hw, -hh, (c.x + CW) / W, 1 - (c.y + c.hp) / Ht], [hw, hh, (c.x + CW) / W, 1 - c.y / Ht], [-hw, hh, c.x / W, 1 - c.y / Ht]]) { v.set(lx, ly, 0.004).applyMatrix4(m4); P.push(v.x, v.y, v.z); U.push(u, vv); N.push(nrm.x, nrm.y, nrm.z); }
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    vb.push(c.o.position.x, c.o.position.y, c.o.position.z, c.o.rotation.y, 1, false); vb.box(c.s.w + 0.08, c.s.h + 0.08, 0.05, 0, 0, -0.03, M('paint', c.s.border)); vb.pop();   // the board behind it
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0 })); m.userData.sign = true; m.userData.disposeTex = tex; m.userData.noShadow = true;
  return m;
}
// soft additive light: pools on the ground under the strings and booths, a warm glow inside each booth (night only)
let POOL = null;
function poolTex() {
  if (POOL) return POOL;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.5, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  POOL = new THREE.CanvasTexture(c); return POOL;
}
function glows(list) {   // [x, y, z, ry, rx, w, h, colour]
  const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: poolTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), list.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  list.forEach(([x, y, z, ry, rx, w, h, col], i) => { q.setFromEuler(e.set(rx, ry, 0, 'YXZ')); m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(w, h, 1)); im.setMatrixAt(i, m4); im.setColorAt(i, c.set(col)); });
  im.userData.glow = true; im.frustumCulled = false; im.renderOrder = 2; return im;
}

// ---------- rides (each: a static base and a moving part, built about its own origin on the ground) ----------
function ferris(r) {
  const R = 10.5, hub = R + 2.2, g = new THREE.Group(), base = new VB(), wheel = new VB(), lights = [], wl = [];
  for (const s of [-1, 1]) {
    base.rod([s * 2.2, 0, -4.2], [s * 1.25, hub, 0], 0.26, M('metal', '#e8e8e8')); base.rod([s * 2.2, 0, 4.2], [s * 1.25, hub, 0], 0.26, M('metal', '#e8e8e8'));
    base.rod([s * 2.2, 0.8, -4.2], [s * 2.2, 0.8, 4.2], 0.12, METAL); base.rod([s * 1.8, hub * 0.45, -2.5], [s * 1.8, hub * 0.45, 2.5], 0.1, METAL);
    for (let k = 0; k < 9; k++) lights.push([s * (2.2 - k * 0.11), k / 8 * hub, -4.2 + k / 8 * 4.2, '#ffd166'], [s * (2.2 - k * 0.11), k / 8 * hub, 4.2 - k / 8 * 4.2, '#ffd166']);
  }
  base.box(7.5, 0.5, 11, 0, 0.25, 0, M('paint', '#b0b4b8')); base.box(4.2, 0.9, 2.4, 0, 0.45, 5.4, M('paint', '#d62828'));   // deck, loading ramp
  base.box(1.6, 2.3, 1.6, 3.6, 1.15, 5.6, M('paint', '#3a86ff')); base.cyl(0.5, 0.5, 1.6, 0, hub, 0, METAL, 12, 0, Math.PI / 2);   // operator's booth, axle
  for (const s of [-1.05, 1.05]) {
    for (let k = 0; k < 32; k++) { const a0 = k / 32 * 6.283, a1 = (k + 1) / 32 * 6.283; wheel.rod([s, Math.sin(a0) * R, Math.cos(a0) * R], [s, Math.sin(a1) * R, Math.cos(a1) * R], 0.12, M('paint', '#f4f4f4'), 4); wheel.rod([s, Math.sin(a0) * R * 0.82, Math.cos(a0) * R * 0.82], [s, Math.sin(a1) * R * 0.82, Math.cos(a1) * R * 0.82], 0.07, M('paint', '#f4f4f4'), 4); }
    for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283; wheel.rod([s * 0.6, 0, 0], [s, Math.sin(a) * R, Math.cos(a) * R], 0.06, M('paint', '#f4f4f4'), 4); }
  }
  for (let k = 0; k < 64; k++) { const a = k / 64 * 6.283; for (const s of [-1.05, 1.05]) wl.push([s, Math.sin(a) * R, Math.cos(a) * R, BULB[k % 7]]); }
  for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283; for (let j = 1; j < 6; j++) wl.push([1.05, Math.sin(a) * R * j / 6, Math.cos(a) * R * j / 6, '#fff3c4']); }
  const wm = meshOf(wheel), W = new THREE.Group(); W.position.y = hub; W.add(wm, bulbs(wl, 0.8)); g.add(meshOf(base), W, bulbs(lights));
  // gondolas hang level as the wheel turns
  const gv = new VB(), cols = ['#e63946', '#ffb703', '#2a9d8f', '#3a86ff', '#ff7eb6', '#8338ec', '#06d6a0', '#f77f00'];
  gv.box(1.7, 1.0, 1.4, 0, -1.05, 0, M('paint', '#ffffff')); gv.box(1.8, 0.12, 1.5, 0, -0.5, 0, M('paint', '#ffffff')); gv.rod([0, -0.5, 0], [0, 0, 0], 0.05, METAL);
  gv.box(1.6, 0.1, 1.3, 0, -1.6, 0, M('paint', '#ffffff')); gv.box(1.72, 0.45, 0.05, 0, -0.9, 0.7, M('paint', '#ffffff'));
  const gm = new THREE.InstancedMesh(gv.build(), PROP_MAT, 16), cc = new THREE.Color();
  for (let k = 0; k < 16; k++) gm.setColorAt(k, cc.set(cols[k % 8]));
  gm.frustumCulled = false; g.add(gm);
  const m4 = new THREE.Matrix4(), v3 = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  g.userData.tick = (t) => {
    const a = t * 0.16; W.rotation.x = a;
    for (let k = 0; k < 16; k++) { const b = k / 16 * 6.283 + a; m4.compose(v3.set(0, hub + Math.sin(b) * R, Math.cos(b) * R), q, one); gm.setMatrixAt(k, m4); }
    gm.instanceMatrix.needsUpdate = true;
  };
  g.userData.tick(0); g.userData.solid = [4.2, 6, 4]; g.userData.h = hub + R;
  return g;
}
function carousel(r) {
  const g = new THREE.Group(), base = new VB(), spin = new VB(), RO = 7.2;
  base.cyl(RO + 0.6, RO + 0.8, 0.5, 0, 0.25, 0, M('paint', '#7a1f2b'), 32); for (let k = 0; k < 3; k++) base.box(2.2, 0.2 - k * 0.0, 0.9, 0, 0.1 + k * 0.17, RO + 1.1 + k * 0.5, M('paint', '#e9c46a'));
  spin.cyl(RO, RO, 0.25, 0, 0.62, 0, M('wood', '#c49a6c'), 32); spin.cyl(1.3, 1.5, 6.2, 0, 3.6, 0, M('paint', '#f1e3c2'), 16);
  for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283, x = Math.sin(a) * (RO - 0.15), z = Math.cos(a) * (RO - 0.15); spin.cyl(0.09, 0.09, 4.4, x, 2.9, z, M('chrome', '#e8d8a8'), 6); }
  // the canopy: a striped cone with a scalloped valance
  for (let k = 0; k < 16; k++) { const t0 = k / 16 * Math.PI * 2; spin.geo(new THREE.CylinderGeometry(0.4, RO + 0.6, 2.6, 2, 1, true, t0, Math.PI / 8), CANVAS(k & 1 ? '#d62828' : '#fff6e0'), new THREE.Matrix4().makeTranslation(0, 6.6, 0)); }
  spin.cyl(RO + 0.6, RO + 0.6, 0.9, 0, 5.0, 0, M('paint', '#f4d35e'), 32, 0, 0, 0, true); spin.ball(0.55, 0, 8.1, 0, M('paint', '#f4d35e'), 1, 1, 1, 10, 8); spin.cone(0.12, 1.0, 0, 8.8, 0, M('paint', '#d62828'));
  const L = []; for (let k = 0; k < 48; k++) { const a = k / 48 * 6.283; L.push([Math.sin(a) * (RO + 0.62), 5.2, Math.cos(a) * (RO + 0.62), k % 2 ? '#fff3c4' : '#ffd166']); }
  for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283; for (let j = 1; j <= 4; j++) L.push([Math.sin(a) * (RO + 0.4) * (1 - j / 5), 6.6 + j * 0.5, Math.cos(a) * (RO + 0.4) * (1 - j / 5), '#fff3c4']); }
  // horses: two rings, rising and falling on their poles
  const hv = new VB(), HC = ['#ffffff', '#f4f1de', '#3d2b1f', '#a0522d', '#d8c3a5', '#111111'];
  hv.ball(0.55, 0, 0, 0, M('paint', '#ffffff'), 1, 0.62, 1.55, 10, 7); hv.ball(0.26, 0, 0.55, 0.85, M('paint', '#ffffff'), 0.8, 1.3, 1.1, 8, 6);
  for (const [lx, lz] of [[-0.25, 0.55], [0.25, 0.55], [-0.25, -0.55], [0.25, -0.55]]) hv.rod([lx, -0.2, lz], [lx, -0.85, lz + 0.15 * Math.sign(lz)], 0.07, M('paint', '#ffffff'), 5);
  hv.box(0.62, 0.12, 0.5, 0, 0.36, 0, M('paint', '#c1121f')); hv.box(0.1, 0.5, 0.25, 0, 0.62, 1.12, M('paint', '#e9c46a'));
  const hm = new THREE.InstancedMesh(hv.build(), PROP_MAT, 24), cc = new THREE.Color(); for (let k = 0; k < 24; k++) hm.setColorAt(k, cc.set(HC[(k * 5) % 6])); hm.frustumCulled = false;
  const S = new THREE.Group(); S.add(meshOf(spin), bulbs(L, 0.5), hm); g.add(meshOf(base), S);
  const m4 = new THREE.Matrix4(), v3 = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);
  g.userData.tick = (t) => {
    S.rotation.y = t * 0.55;
    for (let k = 0; k < 24; k++) { const ring = k < 16 ? RO - 0.15 : RO - 2.2, n = k < 16 ? 16 : 8, a = (k % n) / n * 6.283 + (k < 16 ? 0 : 0.2); q.setFromAxisAngle(Y, a + Math.PI / 2); m4.compose(v3.set(Math.sin(a) * ring, 2.1 + Math.sin(t * 2.2 + k * 1.7) * 0.35, Math.cos(a) * ring), q, one); hm.setMatrixAt(k, m4); }
    hm.instanceMatrix.needsUpdate = true;
  };
  g.userData.tick(0); g.userData.solid = [7.6, 7.6, 3]; g.userData.h = 9;
  return g;
}
function pirate(r) {   // "Seven Seas": a swinging galleon on an A-frame
  const g = new THREE.Group(), base = new VB(), ship = new VB(), H = 12.5, L = [];
  for (const s of [-1, 1]) { base.rod([-5.5, 0, s * 3.6], [0, H, s * 1.4], 0.34, M('paint', '#2b59c3')); base.rod([5.5, 0, s * 3.6], [0, H, s * 1.4], 0.34, M('paint', '#2b59c3')); base.rod([-5.5, 0.3, s * 3.6], [5.5, 0.3, s * 3.6], 0.2, M('paint', '#2b59c3')); for (let k = 0; k <= 10; k++) L.push([-5.5 + k * 0.55, k / 10 * H, s * (3.6 - k * 0.22), '#ffd166'], [5.5 - k * 0.55, k / 10 * H, s * (3.6 - k * 0.22), '#ffd166']); }
  base.cyl(0.4, 0.4, 3.4, 0, H, 0, METAL, 10, Math.PI / 2); base.box(16, 0.4, 7.5, 0, 0.2, 0, M('paint', '#9aa1a8')); base.box(4, 1.2, 2.6, 0, 0.6, 4.6, M('paint', '#e9c46a'));
  // the hull hangs on two arms from the axle (local origin = the axle)
  for (const s of [-1, 1]) { ship.rod([0, 0, s * 1.2], [-4.5, -8.6, s * 1.6], 0.16, METAL); ship.rod([0, 0, s * 1.2], [4.5, -8.6, s * 1.6], 0.16, METAL); }
  const hull = new THREE.Shape(); hull.moveTo(-9, -8.2); hull.quadraticCurveTo(-7, -11.2, 0, -11.4); hull.quadraticCurveTo(7, -11.2, 9, -8.2); hull.lineTo(9.6, -6.8); hull.lineTo(-9.6, -6.8); hull.closePath();
  const hg = new THREE.ExtrudeGeometry(hull, { depth: 3.4, bevelEnabled: false }); hg.translate(0, 0, -1.7);
  ship.geo(hg, M('wood', '#7f4f24'));
  ship.box(17.5, 0.25, 3.5, 0, -8.6, 0, M('paint', '#e9c46a')); for (let k = -3; k <= 3; k++) ship.box(0.25, 0.9, 3.2, k * 2.2, -8.05, 0, M('paint', '#9d0208'));
  ship.box(0.2, 1.4, 3.6, -9.4, -6.2, 0, M('paint', '#e9c46a')); ship.box(0.2, 1.4, 3.6, 9.4, -6.2, 0, M('paint', '#e9c46a'));
  ship.cyl(0.08, 0.08, 4.5, 0, -6.2, 0, M('wood', '#5a3d22')); ship.box(0.05, 2.4, 2.8, 0.1, -5.2, 0, CANVAS('#f4f1de'));   // mast and sail
  ship.ball(0.6, 9.7, -8.2, 0, M('paint', '#e9c46a'), 0.6, 1, 0.6);   // figurehead
  const SL = []; for (let k = 0; k <= 24; k++) SL.push([-9 + k * 0.75, -6.75, 1.75, BULB[k % 7]], [-9 + k * 0.75, -6.75, -1.75, BULB[(k + 3) % 7]]);
  const Sg = new THREE.Group(); Sg.position.y = H; Sg.add(meshOf(ship), bulbs(SL, 0.5)); g.add(meshOf(base), Sg, bulbs(L));
  g.userData.tick = (t) => { const c = (t % 70) / 70, amp = c < 0.15 ? c / 0.15 : c < 0.75 ? 1 : c < 0.9 ? 1 - (c - 0.75) / 0.15 : 0; Sg.rotation.z = Math.sin(t * 2 * Math.PI / 6.2) * amp * 1.0; };
  g.userData.tick(0); g.userData.solid = [8.5, 4.2, 4]; g.userData.h = H + 3;
  return g;
}
function zeroG(r) {   // "Zero Gravity": a ring of cages that spins, then tilts up on its arm
  const g = new THREE.Group(), base = new VB(), arm = new VB(), ring = new VB(), RR = 6.2, L = [];
  base.cyl(4, 4.6, 0.6, 0, 0.3, 0, M('paint', '#3a0ca3'), 24); base.box(2.6, 2.6, 2.6, 0, 1.6, -2.6, M('paint', '#5a189a')); base.box(3, 1.1, 1.6, 0, 0.55, 6.4, M('paint', '#ffd60a'));
  arm.box(1.4, 1.4, 6, 0, 0, 2.6, M('paint', '#7209b7'));
  ring.cyl(RR, RR, 0.35, 0, 0, 0, M('paint', '#f72585'), 32, 0, 0, 0, true); ring.cyl(0.8, 0.8, 0.6, 0, 0, 0, METAL, 12);
  for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283; ring.rod([0, 0, 0], [Math.sin(a) * RR, 0, Math.cos(a) * RR], 0.12, M('paint', '#ffffff'), 4); ring.box(1.0, 1.7, 0.9, Math.sin(a) * (RR - 0.2), 0.95, Math.cos(a) * (RR - 0.2), M('paint', k % 2 ? '#4cc9f0' : '#ffd60a'), a); L.push([Math.sin(a) * RR, 0.25, Math.cos(a) * RR, BULB[k % 7]], [Math.sin(a + 0.26) * RR, 0.25, Math.cos(a + 0.26) * RR, '#fff3c4']); }
  const Rg = new THREE.Group(), Ag = new THREE.Group(); Rg.add(meshOf(ring), bulbs(L, 0.55)); Rg.position.z = 2.6; Ag.add(meshOf(arm), Rg); Ag.position.set(0, 2.4, -2.6); g.add(meshOf(base), Ag);
  g.userData.tick = (t) => { const c = (t % 60) / 60, tilt = c < 0.2 ? 0 : c < 0.35 ? (c - 0.2) / 0.15 : c < 0.7 ? 1 : c < 0.85 ? 1 - (c - 0.7) / 0.15 : 0; Ag.rotation.x = -tilt * 1.15; Rg.rotation.y = t * (c < 0.9 ? 2.2 : 0.6); };
  g.userData.tick(0); g.userData.solid = [5.2, 5.2, 3]; g.userData.h = 10;
  return g;
}
function slide(r) {   // the Super Slide: a stair tower and four lanes of bumps
  const vb = new VB(), H = 11, Ln = 26, cols = ['#ffd60a', '#e63946', '#3a86ff', '#06d6a0'], L = [];
  for (const [x, z] of [[-3, -1.5], [3, -1.5], [-3, 3.5], [3, 3.5]]) vb.rod([x, 0, z - Ln / 2 + 2], [x, H, z - Ln / 2 + 2], 0.14, M('paint', '#f4f4f4'));
  vb.box(6.6, 0.3, 5.5, 0, H, -Ln / 2 + 3, M('paint', '#ffd166')); vb.box(6.8, 1.2, 0.08, 0, H + 0.6, -Ln / 2 + 0.4, M('paint', '#e63946'));
  for (let k = 0; k < 12; k++) vb.box(1.4, 0.12, 0.6, 4.2, k * H / 12 + 0.3, -Ln / 2 + 0.6 + k * 0.42, M('metal', '#b0b4b8'));   // the stairs
  vb.box(0.1, H, 0.1, 4.9, H / 2, -Ln / 2 + 0.6, METAL);
  for (let k = 0; k < 4; k++) {
    const x = -2.4 + k * 1.6, P = [];
    for (let i = 0; i <= 20; i++) { const u = i / 20, z = -Ln / 2 + 5 + u * (Ln - 6), y = Math.max(0.5, H * (1 - u) ** 1.25 + Math.sin(u * Math.PI * 4) * 0.7 * (1 - u)); P.push([x, y, z]); }
    for (let i = 0; i < 20; i++) { vb.slab(P[i], P[i + 1], 1.4, 0.12, M('paint', cols[k])); vb.slab([P[i][0] - 0.72, P[i][1] + 0.25, P[i][2]], [P[i + 1][0] - 0.72, P[i + 1][1] + 0.25, P[i + 1][2]], 0.08, 0.5, M('paint', '#ffffff')); }
    vb.slab([x + 0.72, P[0][1] + 0.25, P[0][2]], [x + 0.72, P[20][1] + 0.25, P[20][2]], 0.08, 0.5, M('paint', '#ffffff'));
    for (let i = 0; i <= 20; i += 2) L.push([x - 0.8, P[i][1] + 0.6, P[i][2], BULB[(i + k) % 7]]);
  }
  const g = new THREE.Group(); g.add(meshOf(vb), bulbs(L, 0.45)); g.userData.solid = [4, 13, 4]; g.userData.h = H + 1.5; return g;
}
function swings(r, big = false) {   // Lolli Swings: a candy-striped tower whose chairs fly out as it turns
  const g = new THREE.Group(), base = new VB(), top = new VB(), H = big ? 9 : 6, RT = big ? 4.6 : 3.2, n = big ? 16 : 10, L = [];
  base.cyl(RT + 1.2, RT + 1.4, 0.35, 0, 0.18, 0, M('paint', '#ff70a6'), 24); base.cyl(0.55, 0.7, H, 0, H / 2, 0, M('paint', '#ffffff'), 12);
  for (let k = 0; k < 6; k++) base.cyl(0.56, 0.56, 0.35, 0, 0.8 + k * H / 6, 0, M('paint', '#e63946'), 12);
  top.cyl(RT, 0.6, 1.4, 0, 0, 0, M('paint', '#ff70a6'), 24); top.ball(0.6, 0, 0.9, 0, M('paint', '#ffd60a'), 1, 1, 1, 10, 8);
  for (let k = 0; k < 24; k++) { const a = k / 24 * 6.283; L.push([Math.sin(a) * RT, -0.6, Math.cos(a) * RT, BULB[k % 7]]); }
  const T = new THREE.Group(); T.position.y = H; T.add(meshOf(top), bulbs(L, 0.45));
  const cv = new VB(); cv.rod([0, 0, 0], [0, -2.6, 0], 0.03, METAL, 4); cv.box(0.55, 0.12, 0.5, 0, -2.7, 0, M('paint', '#ffffff')); cv.box(0.55, 0.45, 0.06, 0, -2.5, -0.25, M('paint', '#ffffff'));
  const cm = new THREE.InstancedMesh(cv.build(), PROP_MAT, n), cc = new THREE.Color(); for (let k = 0; k < n; k++) cm.setColorAt(k, cc.set(BULB[(k % 6) + 1])); cm.frustumCulled = false; T.add(cm);
  g.add(meshOf(base), T);
  const m4 = new THREE.Matrix4(), v3 = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
  g.userData.tick = (t) => {
    const c = (t % 50) / 50, w = c < 0.1 ? c / 0.1 : c < 0.8 ? 1 : c < 0.9 ? 1 - (c - 0.8) / 0.1 : 0; T.rotation.y = t * 1.1 * w + t * 0.05; const fly = w * (big ? 0.75 : 0.55);
    for (let k = 0; k < n; k++) { const a = k / n * 6.283; e.set(-fly, a, 0, 'YXZ'); q.setFromEuler(e); m4.compose(v3.set(Math.sin(a) * (RT - 0.1), -0.5, Math.cos(a) * (RT - 0.1)), q, one); cm.setMatrixAt(k, m4); }
    cm.instanceMatrix.needsUpdate = true;
  };
  g.userData.tick(0); g.userData.solid = [RT + 1.2, RT + 1.2, 3]; g.userData.h = H + 1; return g;
}
function kiddie(r, kind) {   // kiddie helicopters / the balloon race: little cars on arms round a centre post
  const g = new THREE.Group(), base = new VB(), spin = new VB(), RA = 3.6, n = 6, L = [];
  base.cyl(RA + 1.3, RA + 1.4, 0.3, 0, 0.15, 0, M('paint', kind === 'balloon' ? '#4cc9f0' : '#06d6a0'), 24); base.box(1.2, 1, 1.2, 0, 0.5, RA + 2.2, M('paint', '#ffd60a'));
  spin.cyl(0.35, 0.35, 3.4, 0, 1.7, 0, M('paint', '#ffffff'), 10); spin.cone(1.6, 1.0, 0, 3.6, 0, M('paint', '#e63946'), 12);
  for (let k = 0; k < n; k++) {
    const a = k / n * 6.283, x = Math.sin(a) * RA, z = Math.cos(a) * RA, c = BULB[k + 1];
    spin.rod([0, 2.8, 0], [x, 1.6, z], 0.06, METAL, 4);
    if (kind === 'balloon') { spin.ball(0.95, x, 2.6, z, M('paint', c), 1, 1.15, 1, 12, 8); spin.box(0.8, 0.55, 0.8, x, 1.1, z, M('wood', '#8d6e4a')); for (const s of [-1, 1]) spin.rod([x + s * 0.35, 1.35, z], [x + s * 0.5, 2.0, z], 0.02, METAL, 3); }
    else { spin.ball(0.6, x, 1.25, z, M('paint', c), 1, 0.85, 1.35, 10, 7); spin.box(0.12, 0.12, 1.3, x, 1.35, z - 1.0, M('paint', c), a); spin.box(1.6, 0.05, 0.12, x, 1.85, z, M('paint', '#ffffff'), a); }
    L.push([x, 3.0, z, BULB[k % 7]]);
  }
  const S = new THREE.Group(); S.add(meshOf(spin), bulbs(L, 0.5)); g.add(meshOf(base), S);
  g.userData.tick = (t) => { S.rotation.y = t * 0.9; S.position.y = kind === 'balloon' ? Math.sin(t * 1.3) * 0.25 : 0; };
  g.userData.solid = [RA + 1.3, RA + 1.3, 2.5]; g.userData.h = 4; return g;
}
const RIDES = { ferris, carousel, pirate, zerog: zeroG, slide, swings: (r) => swings(r, false), kidheli: (r) => kiddie(r, 'heli'), balloon: (r) => kiddie(r, 'balloon') };
const RIDE_R = { ferris: 9, carousel: 10, pirate: 11, zerog: 9, slide: 15, swings: 7, kidheli: 7, balloon: 7 };
const RIDE_SIGNS = { ferris: 'FERRIS WHEEL', carousel: 'CAROUSEL', pirate: 'SEVEN SEAS', zerog: 'ZERO GRAVITY', slide: 'SUPER SLIDE', swings: 'LOLLI SWINGS', kidheli: 'HELICOPTERS', balloon: 'BALLOON RACE' };

// ---------- booths, tents, the gate ----------
function booth(vb, b) {   // a wooden booth with a striped awning; games booths hang their prizes
  const col = b.col, W = 4.4, D = 3.0;
  for (const [x, z] of [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]]) vb.box(0.12, 2.8, 0.12, x, 1.4, z, M('wood', '#d9c7a7'));
  vb.box(W, 1.05, 0.5, 0, 0.53, D / 2 - 0.25, M('wood', '#f1e3c8')); vb.box(W + 0.1, 0.06, 0.62, 0, 1.08, D / 2 - 0.25, M('wood', '#c49a6c'));   // counter
  vb.box(W, 2.6, 0.06, 0, 1.3, -D / 2, CANVAS('#f8f4ec')); for (const s of [-1, 1]) vb.box(0.06, 2.6, D, s * W / 2, 1.3, 0, CANVAS('#f8f4ec'));
  for (let k = 0; k < 8; k++) vb.slab([-W / 2 + (k + 0.5) * W / 8, 2.95, -D / 2], [-W / 2 + (k + 0.5) * W / 8, 2.55, D / 2 + 0.7], W / 8, 0.04, CANVAS(k & 1 ? col : '#ffffff'));
  if (b.game) { const pc = ['#ff70a6', '#ffd60a', '#4cc9f0', '#06d6a0', '#f77f00', '#9b5de5']; for (let k = 0; k < 9; k++) vb.ball(0.2, -W / 2 + 0.35 + k * 0.46, 2.15 - (k % 2) * 0.25, -D / 2 + 0.25, M('canvas', pc[k % 6]), 1, 1.15, 0.8, 7, 5); }
  else for (let k = 0; k < 3; k++) vb.box(0.5, 0.35, 0.35, -1.2 + k * 1.2, 1.3, D / 2 - 0.35, M('paint', ['#ffffff', '#e75480', '#f4a261'][k]));
  if (/STRONGMAN/.test(b.label)) { vb.box(0.3, 7, 0.3, W / 2 + 0.9, 3.5, 0, M('paint', '#d62828')); vb.ball(0.32, W / 2 + 0.9, 7.2, 0, M('chrome', '#f2c94c'), 1, 1, 1, 10, 8); vb.box(0.9, 0.3, 0.9, W / 2 + 0.9, 0.15, 0, M('rubber', '#222222')); }
  if (/LILY POND/.test(b.label)) { vb.cyl(1.3, 1.3, 0.35, 0, 0.18, D / 2 + 1.6, M('paint', '#3d6e8a'), 16); for (let k = 0; k < 6; k++) vb.cyl(0.25, 0.25, 0.03, Math.sin(k) * 0.8, 0.37, D / 2 + 1.6 + Math.cos(k) * 0.8, M('leaf', '#4f9a3a'), 8); }
}
function tent(vb, w, d, h, roof, wall = '#fbfbf7', open = true) {   // a peaked event tent
  const nx = Math.max(2, Math.round(w / 4)), nz = Math.max(1, Math.round(d / 5));
  for (let i = 0; i <= nx; i++) for (const s of [-1, 1]) vb.box(0.1, h, 0.1, -w / 2 + i * w / nx, h / 2, s * d / 2, METAL);
  for (const s of [-1, 1]) vb.slab([-w / 2, h, s * d / 2], [w / 2, h, s * d / 2], 0.1, 0.1, METAL);
  for (const s of [-1, 1]) vb.slab([-w / 2, h, s * d / 2 * 1.02], [-w / 2, h + d * 0.28, 0], 0.01, 0.01, METAL);
  for (let i = 0; i < nx; i++) { const x = -w / 2 + (i + 0.5) * w / nx; for (const s of [-1, 1]) vb.slab([x, h - 0.05, s * d / 2 * 1.03], [x, h + d * 0.3, 0], w / nx + 0.02, 0.05, CANVAS(roof)); }
  for (const s of [-1, 1]) vb.box(0.05, d * 0.3, d * 0.9, s * w / 2, h + d * 0.12, 0, CANVAS(roof));
  if (!open) for (const s of [-1, 1]) vb.box(w, h * 0.35, 0.04, 0, h * 0.8, s * d / 2, CANVAS(wall));
  for (let i = 0; i < nx; i++) vb.box(w / nx * 0.8, 0.35, 0.05, -w / 2 + (i + 0.5) * w / nx, h - 0.2, d / 2 + 0.02, CANVAS(i & 1 ? '#ffffff' : roof));
}

// ---------- campus: the wall and its cereus, Pauahi, Old School Hall, Thurston Chapel, the flag ----------
const _m4 = new THREE.Matrix4(), _BOX = new THREE.BoxGeometry(1, 1, 1);
const plainBox = (vb, w, h, d, x, y, z, col, ry) => vb.geo(_BOX, col, _m4.makeRotationY(ry).scale(new THREE.Vector3(w, h, d)).setPosition(x, y, z));   // 12 triangles (the chamfered box is 44)
function wallAlong(vb, pts, H, cereus, r) {
  let total = 0; for (let i = 0; i + 1 < pts.length; i++) total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  let acc = 0;
  const STONE = ['#5d5b56', '#6b6862', '#545350', '#77736b'], GREEN = ['#4f7f3a', '#5d8c43', '#3f6b2e', '#6a9448'];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 2.0)), ux = (bx - ax) / len, uz = (bz - az) / len, ry = Math.atan2(ux, uz);
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n, x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
      const y0 = H(x0, z0), y1 = H(x1, z1), xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, ym = Math.min(y0, y1), sl = len / n, at = acc + (t0 + t1) / 2 * len;
      // dry-stacked lava rock: a slightly battered course, a flatter capstone course, rounded stones standing proud of both faces
      plainBox(vb, 1.0, 1.45, sl + 0.04, xm, ym + 0.6, zm, M('stone', STONE[k % 4]), ry);
      plainBox(vb, 0.86, 0.2, sl + 0.04, xm, ym + 1.4, zm, M('stone', '#7a766d'), ry);
      for (let q = 0; q < 2; q++) { const u = r() - 0.5, side = q % 2 ? -1 : 1; vb.ball(0.22 + r() * 0.12, xm + uz * side * 0.5 + ux * u * sl, ym + 0.25 + r() * 1.0, zm - ux * side * 0.5 + uz * u * sl, M('stone', STONE[(q + k) % 4]), 1.25, 0.85, 1.1, 5, 3); }
      const cer = cereus === true || (cereus === 'near' && at < 120) || (cereus === 'far' && total - at < 120);
      if (cer) {   // night-blooming cereus: a tangle of thick three-ribbed stems along the top, arching over and down both faces
        const g = () => M('leaf', GREEN[Math.floor(r() * 4)]);
        for (let q = 0; q < 4; q++) { const u0 = r() - 0.5, u1 = u0 + (r() - 0.2) * 0.9; vb.rod([xm + ux * u0 * sl + uz * (r() - 0.5) * 0.6, ym + 1.55 + r() * 0.25, zm + uz * u0 * sl - ux * (r() - 0.5) * 0.6], [xm + ux * u1 * sl + uz * (r() - 0.5) * 0.6, ym + 1.6 + r() * 0.35, zm + uz * u1 * sl - ux * (r() - 0.5) * 0.6], 0.05, g(), 3); }
        for (let q = 0; q < 1; q++) { const u = r() - 0.5, cx = xm + ux * u * sl + uz * (r() - 0.5) * 0.5, cz = zm + uz * u * sl - ux * (r() - 0.5) * 0.5; vb.rod([cx, ym + 1.55, cz], [cx + ux * (r() - 0.5) * 0.6, ym + 2.1 + r() * 0.5, cz + uz * (r() - 0.5) * 0.6], 0.05, M('leaf', '#5d8c43'), 3); }   // stems reaching up
        for (let q = 0; q < 4; q++) {
          const side = q % 2 ? -1 : 1, u = r() - 0.5, cx = xm + ux * u * sl, cz = zm + uz * u * sl, out = 0.5 + r() * 0.2, drop = 0.4 + r() * 0.9;
          const A = [cx, ym + 1.6 + r() * 0.2, cz], B = [cx + uz * side * out, ym + 1.65 + r() * 0.15, cz - ux * side * out], C = [cx + uz * side * (out + 0.1) + ux * (r() - 0.5) * 0.4, ym + 1.6 - drop, cz - ux * side * (out + 0.1) + uz * (r() - 0.5) * 0.4];
          vb.rod(A, B, 0.045, g(), 3); vb.rod(B, C, 0.04, g(), 3);
        }
        { const u = r() - 0.5; vb.ball(0.4, xm + ux * u * sl, ym + 1.75, zm + uz * u * sl, M('leaf', '#4b7a38'), 1.6, 0.55, 1.2, 5, 3); }   // the denser knots
      }
    }
    acc += len;
  }
}
function pauahiHall(vb, L, W) {   // two storeys of blue lava rock, wings either side of a central tower, the buff-and-blue dome on top
  const rock = M('stone', '#7b818a'), trim = M('paint', '#e6d6b0'), roof = M('paint', '#5b5f63'), win = M('glass', '#2b3a44');
  const w = Math.min(L, 36) * 0.92, d = Math.min(W, 24) * 0.8, h = 9.5;
  vb.box(w, h, d, 0, h / 2, 0, rock); vb.box(w + 0.3, 0.35, d + 0.3, 0, h, 0, trim);
  // hipped roof over the wings
  vb.geo(new THREE.CylinderGeometry(0.6, Math.SQRT2 * d / 2, 3.2, 4, 1).rotateY(Math.PI / 4).scale(w / d, 1, 1), roof, new THREE.Matrix4().makeTranslation(0, h + 1.6, 0));
  for (const fl of [0, 1]) for (let k = -5; k <= 5; k++) { if (k === 0) continue; const x = k * w / 12; for (const s of [-1, 1]) { vb.box(1.1, 2.0, 0.12, x, 2.2 + fl * 4.3, s * (d / 2 + 0.03), win); vb.box(1.4, 0.25, 0.25, x, 3.3 + fl * 4.3, s * (d / 2 + 0.08), trim); } }
  // the central tower, a drum and the dome (a telescope's dome when it was built)
  vb.box(9.5, h + 5.5, 9.5, 0, (h + 5.5) / 2, 0, rock); vb.box(10, 0.45, 10, 0, h + 5.5, 0, trim); for (const y of [4.6, h]) vb.box(9.7, 0.3, 9.7, 0, y, 0, trim);
  for (const s of [-1, 1]) { vb.box(2.4, 3.4, 0.14, 0, 3.1, s * 4.78, M('wood', '#5a3d22')); vb.box(3.0, 0.45, 0.45, 0, 5.0, s * 4.85, trim); for (const x of [-2.6, 2.6]) vb.box(1.0, 2.0, 0.1, x, h + 2.6, s * 4.78, win); }
  vb.cyl(3.4, 3.6, 2.6, 0, h + 6.8, 0, M('paint', '#e3c58f'), 18); for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283; vb.box(0.75, 1.4, 0.1, Math.sin(a) * 3.5, h + 6.9, Math.cos(a) * 3.5, win, a); }
  vb.ball(3.6, 0, h + 8.1, 0, M('paint', '#2f63b0'), 1, 0.95, 1, 20, 10);
  for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; vb.geo(new THREE.TorusGeometry(3.63, 0.1, 4, 18, Math.PI / 2), M('paint', '#e3c58f'), new THREE.Matrix4().compose(new THREE.Vector3(0, h + 8.1, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, a, 0)), new THREE.Vector3(1, 0.95, 1))); }
  vb.cyl(3.75, 3.75, 0.35, 0, h + 8.15, 0, M('paint', '#e3c58f'), 20); vb.ball(0.5, 0, h + 11.6, 0, M('paint', '#e3c58f'), 1, 1, 1, 8, 6);
  // the front steps
  for (let k = 0; k < 5; k++) vb.box(5 - k * 0.2, 0.22, 1.0, 0, 0.11 + k * 0.22, d / 2 + 2.6 - k * 0.45, M('concrete', '#a8a49c'));
}
function oldSchoolHall(vb, L, W) {   // 1851: a plain rectangle of stone plastered and painted white, a gable roof, four stoops
  const w = Math.min(L, 19) * 0.97, d = Math.min(W, 12) * 0.92, h = 5.2;
  vb.box(w, h, d, 0, h / 2, 0, M('paint', '#f6f3ea')); vb.box(w + 0.2, 0.5, d + 0.2, 0, 0.25, 0, M('stone', '#b9b2a2'));   // coral foundation
  const roof = new THREE.Shape(); roof.moveTo(-d / 2 - 0.5, 0); roof.lineTo(0, 3.2); roof.lineTo(d / 2 + 0.5, 0); roof.closePath();
  const rg = new THREE.ExtrudeGeometry(roof, { depth: w + 0.8, bevelEnabled: false }); rg.translate(0, 0, -(w + 0.8) / 2); rg.rotateY(Math.PI / 2);
  vb.geo(rg, M('paint', '#5d5f5c'), new THREE.Matrix4().makeTranslation(0, h, 0));
  for (let k = -3; k <= 3; k++) for (const s of [-1, 1]) { if (Math.abs(k) === 1) continue; vb.box(1.0, 2.0, 0.1, k * w / 8, 2.6, s * (d / 2 + 0.03), M('glass', '#334450')); vb.box(1.25, 2.3, 0.06, k * w / 8, 2.6, s * (d / 2 + 0.06), M('paint', '#2f4a3a')); }
  for (const k of [-1, 1]) for (const s of [-1, 1]) { vb.box(1.3, 2.4, 0.1, k * w / 8, 1.7, s * (d / 2 + 0.03), M('wood', '#6b4a2b')); for (let j = 0; j < 3; j++) vb.box(2.0, 0.18, 0.5, k * w / 8, 0.09 + j * 0.18, s * (d / 2 + 0.95 - j * 0.3), M('concrete', '#b5b0a6')); }
  vb.box(0.7, 0.45, 0.05, w / 4, 3.6, d / 2 + 0.06, M('chrome', '#b08d57'));   // the plaque for the first students
}
function chapel(vb, L, W) {   // Ossipoff, 1967: white plaster walls with bands of stained glass under a steep copper roof gone green
  const w = Math.min(L, 30) * 0.82, d = Math.min(W, 28) * 0.82, h = 6.5, cu = M('metal', '#5f9e86');
  vb.box(w, h, d, 0, h / 2, 0, M('paint', '#f3f1ea'));
  vb.geo(new THREE.CylinderGeometry(0.4, Math.SQRT2 * Math.max(w, d) / 2 + 1.4, 9.5, 4, 1).rotateY(Math.PI / 4), cu, new THREE.Matrix4().makeTranslation(0, h + 4.75, 0));
  const SG = ['#c1121f', '#1d4e89', '#e9c46a', '#2a9d8f', '#7b2cbf'];
  for (const s of [-1, 1]) for (let k = 0; k < 14; k++) { vb.box(w / 14 - 0.05, 0.55, 0.08, -w / 2 + (k + 0.5) * w / 14, 1.0, s * (d / 2 + 0.02), M('glass', SG[(k + (s > 0 ? 2 : 0)) % 5])); vb.box(0.08, 0.55, d / 14 - 0.05, s * (w / 2 + 0.02), 1.0, -d / 2 + (k + 0.5) * d / 14, M('glass', SG[(k + 1) % 5])); }
  // the entrance side: a shingled lanai on wooden posts over the koa doors
  vb.box(w, 0.3, 4.5, 0, 3.6, -d / 2 - 2.25, M('wood', '#6b4a2b')); vb.slab([-w / 2, 3.7, -d / 2 - 4.6], [-w / 2, 4.6, -d / 2], 0.05, 0.05, M('wood', '#5a3d22'));
  vb.geo(new THREE.BoxGeometry(w + 0.6, 0.18, 5.0), M('wood', '#4e3b2a'), new THREE.Matrix4().compose(new THREE.Vector3(0, 4.15, -d / 2 - 2.3), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.22, 0, 0)), new THREE.Vector3(1, 1, 1)));
  for (let k = 0; k <= 6; k++) vb.box(0.28, 3.6, 0.28, -w / 2 + k * w / 6, 1.8, -d / 2 - 4.3, M('wood', '#6b4a2b'));
  for (const x of [-1.3, 1.3]) { vb.box(2.4, 3.3, 0.14, x, 1.65, -d / 2 - 0.05, M('wood', '#8a5a2b')); for (let j = 0; j < 3; j++) vb.box(0.6, 0.6, 0.04, x, 0.8 + j * 0.9, -d / 2 - 0.14, M('chrome', '#b87333')); }   // koa doors, copper panels
  vb.box(0.16, 1.5, 0.1, 0, h + 9.0, 0, cu); vb.box(0.8, 0.16, 0.1, 0, h + 9.3, 0, cu);   // the small copper cross
}
function flagpole(vb) { vb.cyl(0.09, 0.14, 15, 0, 7.5, 0, M('paint', '#f4f4f4'), 8); vb.ball(0.2, 0, 15.1, 0, M('chrome', '#f2c94c'), 1, 1, 1, 8, 6); vb.cyl(0.8, 0.9, 0.4, 0, 0.2, 0, M('concrete', '#bdb8ae'), 12); }
function usFlag() {
  const c = document.createElement('canvas'); c.width = 190; c.height = 100; const x = c.getContext('2d');
  for (let i = 0; i < 13; i++) { x.fillStyle = i % 2 ? '#ffffff' : '#b22234'; x.fillRect(0, i * 100 / 13, 190, 100 / 13 + 1); }
  x.fillStyle = '#3c3b6e'; x.fillRect(0, 0, 76, 54); x.fillStyle = '#ffffff'; for (let r = 0; r < 9; r++) for (let k = 0; k < (r % 2 ? 5 : 6); k++) x.fillRect(5 + k * 12.6 + (r % 2 ? 6.3 : 0), 3 + r * 5.6, 2.4, 2.4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Punahou {
  constructor(world) {
    this.w = world; this.group = new THREE.Group(); this.group.name = 'punahou'; this.L = null; this.far = null; this.near = null;
    this.solids = []; this.rides = []; this.t = 0; this.time = 0; this.bulbMats = new Set();
    fetch('data/punahou.json').then(r => r.json()).then(L => { this.L = L; }).catch(e => console.warn('punahou', e));
  }
  get center() { return this.L ? this.L.center : null; }
  h(x, z) { return Math.max(0.3, this.w.heights.h(x, z, false)); }
  solid(x, z, ry, hw, hd, y0, top) { this.solids.push({ x, z, c: Math.cos(ry), s: Math.sin(ry), hw, hd, y0, top: y0 + top, far: !this.building }); }
  buildFar() {
    const L = this.L, g = new THREE.Group(); g.name = 'punahou-far'; this.building = false;
    for (const r of L.rides) {
      const make = RIDES[r.k]; if (!make) continue;
      const o = make(), y = this.h(r.x, r.z); o.position.set(r.x, y, r.z); o.rotation.y = r.ry; g.add(o); this.rides.push(o);
      if (o.userData.solid) this.solid(r.x, r.z, r.ry, o.userData.solid[0], o.userData.solid[1], y, o.userData.solid[2]);
    }
    shadowize(g); g.traverse(m => { if (m.isPoints) m.castShadow = false; });
    return g;
  }
  buildNear() {
    const L = this.L, H = (x, z) => this.h(x, z), g = new THREE.Group(); g.name = 'punahou-near'; this.building = true;
    const vb = new VB(), objs = [], lights = [], glow = [];
    let s = 1932; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    // booths
    for (const b of L.booths) {
      const y = H(b.x, b.z); vb.push(b.x, y, b.z, b.ry); booth(vb, b); vb.pop();
      const sg = board([b.label, b.sub || ''].filter(Boolean), 4.0, 0.9, b.col); sg.position.set(b.x + Math.sin(b.ry) * 1.62, y + 3.35, b.z + Math.cos(b.ry) * 1.62); sg.rotation.y = b.ry; objs.push(sg);
      this.solid(b.x, b.z, b.ry, 2.3, 1.6, y, 3);
      for (let k = 0; k < 5; k++) lights.push([b.x + Math.sin(b.ry) * 1.9 + Math.cos(b.ry) * (k - 2) * 1.0, y + 2.7, b.z + Math.cos(b.ry) * 1.9 - Math.sin(b.ry) * (k - 2) * 1.0, '#ffe7b0']);
      glow.push([b.x - Math.sin(b.ry) * 1.42, y + 1.6, b.z - Math.cos(b.ry) * 1.42, b.ry, 0, 4.2, 2.6, '#ffcf8a'], [b.x + Math.sin(b.ry) * 2.6, y + 0.06, b.z + Math.cos(b.ry) * 2.6, b.ry, -Math.PI / 2, 7, 5, '#ffb866']);
    }
    // the Sound Booth in front of Mamiya (lost and found, announcements)
    // tents: the E.K. Fernandez games tent and the White Elephant
    for (const t of L.tents) {
      const y = H(t.x, t.z); vb.push(t.x, y, t.z, t.ry); tent(vb, t.w, t.d, 3.2, t.k === 'white' ? '#fbfbf7' : '#f4f4f4', '#fbfbf7', t.k !== 'white');
      if (t.k === 'ekgames') { const pc = ['#ff70a6', '#ffd60a', '#4cc9f0', '#06d6a0', '#f77f00', '#9b5de5', '#e63946']; for (let k = 0; k < 40; k++) vb.ball(0.3, -t.w / 2 + 0.6 + (k % 20) * (t.w - 1.2) / 19, 2.3 - Math.floor(k / 20) * 0.5, -t.d / 2 + 0.4, M('canvas', pc[k % 7]), 1, 1.2, 0.8, 7, 5); for (let k = 0; k < 5; k++) vb.box(t.w / 5 - 0.6, 1.0, 0.6, -t.w / 2 + (k + 0.5) * t.w / 5, 0.5, t.d / 2 - 0.5, M('paint', ['#e63946', '#ffd60a', '#3a86ff', '#06d6a0', '#ff70a6'][k])); }
      else for (let k = 0; k < 8; k++) { vb.box(2.4, 0.8, 1.0, -t.w / 2 + 2 + (k % 4) * (t.w - 4) / 3, 0.4, (k < 4 ? -1 : 1) * t.d / 4, M('wood', '#c49a6c')); for (let j = 0; j < 4; j++) vb.box(0.4, 0.3, 0.35, -t.w / 2 + 1.3 + (k % 4) * (t.w - 4) / 3 + j * 0.5, 0.95, (k < 4 ? -1 : 1) * t.d / 4, M('paint', BULB[(j + k) % 7])); }
      vb.pop();
      const sg = board([t.label], 7, 1.1, t.k === 'white' ? '#264653' : '#3a0ca3'); sg.position.set(t.x + Math.sin(t.ry) * (t.d / 2 + 0.1), y + 3.2 + 0.7, t.z + Math.cos(t.ry) * (t.d / 2 + 0.1)); sg.rotation.y = t.ry; objs.push(sg);
      this.solid(t.x, t.z, t.ry, t.w / 2, 0.3, y, 1); // (open-sided: only the counter side blocks)
      for (let k = 0; k <= 10; k++) for (const sd of [-1, 1]) lights.push([t.x + Math.cos(t.ry) * (-t.w / 2 + k * t.w / 10) + Math.sin(t.ry) * sd * t.d / 2, y + 3.25, t.z - Math.sin(t.ry) * (-t.w / 2 + k * t.w / 10) + Math.cos(t.ry) * sd * t.d / 2, '#fff1c9']);
    }
    // ride signs and fences
    for (const rd of L.rides) {
      const y = H(rd.x, rd.z), o = this.rides.find(q => Math.abs(q.position.x - rd.x) < 0.1 && Math.abs(q.position.z - rd.z) < 0.1), sol = o ? o.userData.solid : [5, 5];
      const sg = board([RIDE_SIGNS[rd.k] || rd.k.toUpperCase(), 'E.K. Fernandez · FunPass'], 3.6, 0.9, '#3a0ca3'); const fx = rd.x + Math.sin(rd.ry) * (sol[1] + 2.2), fz = rd.z + Math.cos(rd.ry) * (sol[1] + 2.2);
      sg.position.set(fx, y + 2.6, fz); sg.rotation.y = rd.ry; objs.push(sg); vb.push(fx, H(fx, fz), fz, rd.ry); vb.box(0.1, 2.2, 0.1, -1.6, 1.1, -0.05, METAL); vb.box(0.1, 2.2, 0.1, 1.6, 1.1, -0.05, METAL); vb.pop();
      // a low crowd-control fence round the ride
      const hw = sol[0] + 1.2, hd = sol[1] + 1.2, c = Math.cos(rd.ry), sn = Math.sin(rd.ry);
      for (const [x0, z0, x1, z1] of [[-hw, -hd, hw, -hd], [hw, -hd, hw, hd], [-hw, hd, -1.5, hd], [1.5, hd, hw, hd], [-hw, -hd, -hw, hd]]) {
        const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 2.2));
        for (let k = 0; k < n; k++) { const u0 = k / n, u1 = (k + 1) / n, ax = x0 + (x1 - x0) * u0, az = z0 + (z1 - z0) * u0, bx = x0 + (x1 - x0) * u1, bz = z0 + (z1 - z0) * u1; const wx = rd.x + ax * c + az * sn, wz = rd.z - ax * sn + az * c, vx = rd.x + bx * c + bz * sn, vz = rd.z - bx * sn + bz * c, ya = H(wx, wz), yb = H(vx, vz); vb.rod([wx, ya + 1.0, wz], [vx, yb + 1.0, vz], 0.04, METAL, 4); vb.rod([wx, ya, wz], [wx, ya + 1.05, wz], 0.035, METAL, 4); }
      }
    }
    // string lights: poles along Chamberlain Drive and across the field, strands sagging between them
    for (const [x, z] of L.poles) { const y = H(x, z); vb.cyl(0.07, 0.09, 5.2, x, y + 2.6, z, M('wood', '#6b5a48'), 6); lights.push([x, y + 5.25, z, '#fff1c9']); glow.push([x, y + 0.07, z, 0, -Math.PI / 2, 9, 9, '#ffc477']); }
    for (const rd of L.rides) { const y = H(rd.x, rd.z); glow.push([rd.x, y + 0.08, rd.z, 0, -Math.PI / 2, 26, 26, ['#ff9ecb', '#ffd166', '#7bdff2', '#b8f2a0'][(rd.x | 0) % 4]]); }
    for (const [ax, az, bx, bz] of L.strands) { const ya = H(ax, az) + 5.0, yb = H(bx, bz) + 5.0, n = Math.max(4, Math.round(Math.hypot(bx - ax, bz - az) / 0.9)); for (let k = 0; k <= n; k++) { const u = k / n, sag = Math.sin(u * Math.PI) * 0.9; lights.push([ax + (bx - ax) * u, ya + (yb - ya) * u - sag, az + (bz - az) * u, BULB[k % 7]]); } }
    // pennants on the light strings
    { const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.18, 0, 0, 0.18, 0, 0, 0, -0.42, 0, 0.18, 0, 0, -0.18, 0, 0, 0, -0.42, 0], 3)); tri.computeVertexNormals();
      const PC = ['#e63946', '#ffd60a', '#3a86ff', '#06d6a0', '#ff70a6', '#ffffff', '#f77f00'];
      L.strands.forEach(([ax, az, bx, bz], si) => {
        const ya = H(ax, az) + 4.75, yb = H(bx, bz) + 4.75, len = Math.hypot(bx - ax, bz - az), n = Math.max(3, Math.round(len / 0.85)), ry = Math.atan2(bx - ax, bz - az) + Math.PI / 2;
        for (let k = 1; k < n; k++) { const u = k / n, sag = Math.sin(u * Math.PI) * 0.75; vb.geo(tri, CANVAS(PC[(k + si) % 7]), new THREE.Matrix4().compose(new THREE.Vector3(ax + (bx - ax) * u, ya + (yb - ya) * u - sag, az + (bz - az) * u), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1))); }
      }); }
    // picnic tables with umbrellas by the food, a music stage at the east end of the field
    for (const [x, z, ry] of L.tables || []) {
      const y = H(x, z); vb.push(x, y, z, ry);
      vb.box(1.9, 0.06, 0.8, 0, 0.76, 0, M('wood', '#a47148')); for (const s of [-1, 1]) { vb.box(1.9, 0.05, 0.28, 0, 0.45, s * 0.62, M('wood', '#8d6e4a')); vb.box(0.06, 0.74, 1.5, s * 0.8, 0.37, 0, M('wood', '#6b4a2b')); }
      vb.cyl(0.03, 0.03, 2.3, 0, 1.15, 0, METAL, 5); vb.cone(1.35, 0.55, 0, 2.35, 0, CANVAS(['#e63946', '#3a86ff', '#ffd60a', '#06d6a0'][(x | 0) % 4]), 8);
      vb.pop(); this.solid(x, z, ry, 1.0, 0.9, y, 0.8);
    }
    if (L.stage) {
      const S = L.stage, y = H(S.x, S.z); vb.push(S.x, y, S.z, S.ry);
      vb.box(10, 1.1, 6, 0, 0.55, 0, M('wood', '#5a3d22')); for (let k = 0; k < 3; k++) vb.box(2.4, 0.22, 0.6, 0, 0.11 + k * 0.33, 3.3 + 0.1 * (2 - k), M('wood', '#6b4a2b'));
      for (const [x, z] of [[-4.8, -2.8], [4.8, -2.8], [-4.8, 2.8], [4.8, 2.8]]) vb.box(0.15, 4.6, 0.15, x, 3.4, z, METAL);
      vb.box(10.4, 0.25, 6.4, 0, 5.75, 0, M('metal', '#2b2d42')); vb.box(10.2, 3.6, 0.08, 0, 2.9, -2.9, CANVAS('#1d3557'));
      for (const s of [-1, 1]) { vb.box(0.9, 1.6, 0.8, s * 4.1, 1.9, 2.0, M('rubber', '#1b1b1b')); vb.cyl(0.25, 0.25, 0.05, s * 4.1, 2.3, 2.42, M('metal', '#555555'), 10, Math.PI / 2); }
      vb.box(1.6, 0.8, 0.8, -1.2, 1.5, -0.8, M('paint', '#7a1f2b')); vb.cyl(0.04, 0.04, 1.4, 1.5, 1.8, 0.8, METAL, 5);   // amps, a mic stand
      vb.pop(); this.solid(S.x, S.z, S.ry, 5, 3, y, 1.2);
      const sg = board(['LIVE MUSIC', 'Carnival stage'], 4.5, 1.0, '#1d3557', '#ffd166', '#ffd166'); sg.position.set(S.x - Math.sin(S.ry) * 2.84, y + 4.7, S.z - Math.cos(S.ry) * 2.84); sg.rotation.y = S.ry; objs.push(sg);
      for (let k = 0; k < 10; k++) lights.push([S.x + Math.cos(S.ry) * (-4.8 + k * 1.07) + Math.sin(S.ry) * 3.1, y + 5.6, S.z - Math.sin(S.ry) * (-4.8 + k * 1.07) + Math.cos(S.ry) * 3.1, BULB[k % 7]]);
      glow.push([S.x, y + 1.15, S.z, S.ry, -Math.PI / 2, 12, 8, '#ffd9a0']);
    }
    // the gate at Punahou Street and Wilder Avenue
    { const G = L.gate, y = H(G.x, G.z), c = Math.cos(G.ry), sn = Math.sin(G.ry);
      for (const sd of [-1, 1]) { const x = G.x + c * sd * 5.5, z = G.z - sn * sd * 5.5; vb.cyl(0.18, 0.2, 6.5, x, H(x, z) + 3.25, z, M('paint', '#1d3557'), 8); for (let k = 0; k < 6; k++) lights.push([x, H(x, z) + 1 + k, z, BULB[k]]); }
      const sg = board(['PUNAHOU CARNIVAL', 'E komo mai · welcome'], 10, 1.6, '#1d3557', '#ffd166', '#ffd166'); sg.position.set(G.x, y + 5.3, G.z); sg.rotation.y = G.ry; objs.push(sg);
      for (let k = 0; k <= 22; k++) lights.push([G.x + c * (-5.5 + k * 0.5), y + 6.25, G.z - sn * (-5.5 + k * 0.5), BULB[k % 7]]); }
    // the Kaʻahumanu wall under its cereus (its own mesh: no shadow pass for thousands of thin stems)
    const wvb = new VB(); for (const w of L.wall) wallAlong(wvb, w.pts, H, w.cereus, r);
    const wm = meshOf(wvb); wm.userData.noShadow = true; objs.push(wm);
    for (const w of L.wall) for (let i = 0; i + 1 < w.pts.length; i++) { const [ax, az] = w.pts[i], [bx, bz] = w.pts[i + 1], len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len; this.solid((ax + bx) / 2, (az + bz) / 2, Math.atan2(ux, uz), 0.5, len / 2, H((ax + bx) / 2, (az + bz) / 2), 2.2); }
    // the landmarks on their footprints
    const put = (o, fn) => { const y = H(o.x, o.z); vb.push(o.x, y, o.z, o.ry + Math.PI / 2, 1, true); fn(vb, o.L, o.W); vb.pop(); return y; };
    put(L.pauahi, pauahiHall); put(L.osh, oldSchoolHall);
    { const o = L.chapel, y = H(o.x, o.z); vb.push(o.x, y, o.z, 0, 1, true); chapel(vb, o.L, o.W); vb.pop(); }
    { const [fx, fz] = L.flag, y = H(fx, fz); vb.push(fx, y, fz, 0); flagpole(vb); vb.pop(); const f = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.37, 8, 1), new THREE.MeshLambertMaterial({ map: usFlag(), side: THREE.DoubleSide })); f.position.set(fx + 1.35, y + 14.2, fz); f.userData.flag = true; f.userData.disposeTex = f.material.map; objs.push(f); this.flag = f; }
    // lily pads on the Lily Pond
    { const P = L.pond, xs = P.map(p => p[0]), zs = P.map(p => p[1]), inside = (x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
      const lv = this.w.inlandWet && this.w.inlandWet((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2);
      const wy = lv && lv.level ? lv.level : H(P[0][0], P[0][1]) - 0.2;
      for (let k = 0; k < 90; k++) { const x = Math.min(...xs) + r() * (Math.max(...xs) - Math.min(...xs)), z = Math.min(...zs) + r() * (Math.max(...zs) - Math.min(...zs)); if (!inside(x, z)) continue; vb.cyl(0.32 + r() * 0.3, 0.32, 0.02, x, wy + 0.03, z, M('leaf', r() < 0.5 ? '#4f8f3a' : '#3f7a33'), 9); if (r() < 0.18) vb.ball(0.13, x + 0.15, wy + 0.12, z, M('paint', r() < 0.5 ? '#f7b2d9' : '#fff8f0'), 1, 0.7, 1, 6, 4); } }
    // parked cars on Rice Field (one instanced mesh per body style)
    const kinds = [0, 1, 2, 3], CC = ['#f1f3f5', '#2b2d42', '#9d0208', '#b0b7bf', '#c9b79c', '#1d3557', '#6c757d', '#e9ecef', '#495057'];
    for (const k of kinds) {
      const list = L.cars.filter((c, i) => i % 3 === 0 && (i / 3 | 0) % 4 === k); if (!list.length) continue;
      let geo; try { geo = carGeo(k, 0); } catch (e) { continue; }
      const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35 }), list.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), cc = new THREE.Color();
      list.forEach(([x, z, ry], i) => { m4.compose(new THREE.Vector3(x, H(x, z), z), q.setFromAxisAngle(Y, ry), new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i, m4); im.setColorAt(i, cc.set(CC[(i * 7 + k) % CC.length])); this.solid(x, z, ry, 1.0, 2.3, H(x, z), 1.5); });
      im.castShadow = true; im.receiveShadow = true; im.userData.cars = true; objs.push(im);
    }
    const signs = objs.filter(o => o.userData.signSpec); if (signs.length) objs.push(signAtlas(signs, vb));
    const mesh = meshOf(vb); g.add(mesh); for (const o of objs) if (!o.userData.signSpec) g.add(o);
    g.add(bulbs(lights, 0.5)); g.add(glows(glow));
    shadowize(g); g.traverse(m => { if (m.isPoints || m.userData.noShadow || (m.material && m.material.map && m.material.map.isCanvasTexture)) m.castShadow = false; });
    return g;
  }
  update(dt, focus) {
    if (!this.L) return;
    this.time += dt;
    const [cx, cz] = this.L.center, d = this.pin ? 0 : Math.hypot(cx - focus.x, cz - focus.z), k = this.w.regionAt(cx, cz, 3000);   // pin: built behind the title poster for a first session
    if (!k || !this.w.regions[k]) return;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.5;
      if (!this.far && d < FAR) { this.far = this.buildFar(); this.group.add(this.far); this.dirty = true; }
      else if (this.far && d > FAR * 1.2) { this.drop('far'); }
      if (!this.near && d < NEAR && this.far && this.w.bldReady && this.w.bldReady.has(k)) { this.near = this.buildNear(); this.group.add(this.near); this.dirty = true; }
      else if (this.near && d > NEAR * 1.25) this.drop('near');
    }
    if (this.far && d < ANIM) for (const o of this.rides) o.userData.tick && o.userData.tick(this.time + o.position.x * 0.37);
    if (this.near) { const cp = this.w.camera.position, far = Math.hypot(cp.x - this.L.flag[0], cp.z - this.L.flag[1]) > 480; if (far !== this.carsFar) { this.carsFar = far; this.near.traverse(m => { if (m.userData.cars) m.visible = !far; }); } }
    // after dark the bulbs glow; by day they are a warm glint
    const n = this.w.sky.night || 0, nn = Math.min(1, n * 1.6), op = 0.35 + 0.65 * nn;
    if (Math.abs(op - (this.op ?? -1)) > 0.01 || this.dirty) {
      this.op = op; this.dirty = false;
      this.group.traverse(m => {
        if (m.isPoints) { m.material.opacity = op; m.material.size = (m.userData.size ||= m.material.size) * (1 + 0.9 * nn); }
        else if (m.userData.sign) m.material.emissiveIntensity = 0.75 * nn;
        else if (m.userData.glow) m.material.opacity = 0.7 * nn;
      });
    }
    if (this.flag) { const p = this.flag.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 1.3; p.setZ(i, Math.sin(this.time * 3 + x * 2.2) * 0.12 * (x / 2.6)); } p.needsUpdate = true; }
  }
  drop(which) {
    const g = this[which]; if (!g) return; this.group.remove(g);
    g.traverse(m => { if (m.userData.disposeTex) m.userData.disposeTex.dispose(); if (m.material && m.material !== PROP_MAT) { for (const x of [].concat(m.material)) if (x !== PROP_MAT) x.dispose(); } if (m.geometry) m.geometry.dispose(); });
    this[which] = null;
    if (which === 'far') { this.rides = []; this.solids = this.solids.filter(s => !s.far); if (this.near) this.drop('near'); }
    else this.solids = this.solids.filter(s => s.far);
  }
  // trees and street furniture keep off the rides, booths, tents and the wall (from the layout, so it holds before the
  // sets are built)
  blocks(x, z) {
    const L = this.L; if (!L) return false;
    const [cx, cz] = L.center; if (Math.abs(cx - x) > 800 || Math.abs(cz - z) > 800) return false;
    if (!this.blk) {
      const B = this.blk = [];
      for (const r of L.rides) B.push([r.x, r.z, RIDE_R[r.k] || 8]);
      for (const b of L.booths) B.push([b.x, b.z, 3.6]);
      for (const t of L.tents) B.push([t.x, t.z, Math.max(t.w, t.d) / 2 + 1]);
      for (const p of L.poles) B.push([p[0], p[1], 1.2]);
      B.push([L.chapel.x, L.chapel.z, 17], [L.pauahi.x, L.pauahi.z, 18], [L.osh.x, L.osh.z, 11], [L.flag[0], L.flag[1], 4]);
      this.wsegs = []; for (const w of L.wall) for (let i = 0; i + 1 < w.pts.length; i++) this.wsegs.push([...w.pts[i], ...w.pts[i + 1]]);
    }
    for (const [bx, bz, r] of this.blk) if ((bx - x) ** 2 + (bz - z) ** 2 < r * r) return true;
    if (this.inWalk(x, z)) return true;   // Chamberlain Field and the midway along the drive
    for (const [ax, az, bx, bz] of this.wsegs) {
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz; let t = L2 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      if ((ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2 < 2.2) return true;
    }
    return false;
  }
  inWalk(x, z) {
    const W = this.L && this.L.walk; if (!W) return false;
    if (!this.wb) { this.wb = [Math.min(...W.map(p => p[0])), Math.min(...W.map(p => p[1])), Math.max(...W.map(p => p[0])), Math.max(...W.map(p => p[1]))]; }
    const b = this.wb; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) return false;
    let c = false; for (let i = 0, j = W.length - 1; i < W.length; j = i++) { const [xi, zi] = W[i], [xj, zj] = W[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; }
    return c;
  }
  // you're at the Carnival (for the place name): on the field or the midway, or close by the rides
  isAt(x, z) { if (!this.L) return false; const [cx, cz] = this.L.center; return Math.hypot(cx - x, cz - z) < 140 || this.inWalk(x, z); }
  // the Carnival crowd, handed to the shared People system: lines at the booths (the malasada line is the long one),
  // a worker behind every counter, people watching the rides, and walkers wandering the midway and the field
  populate(P, focus, rnd) {
    const L = this.L; if (!L) return;
    const [cx, cz] = L.center, d = Math.hypot(cx - focus.x, cz - focus.z), key = 'carnival', H = this.w.heights;
    if (d < 1000 && !P.spots.has(key)) {
      const ppl = [], y = (x, z) => Math.max(0.4, H.h(x, z));
      for (const ln of L.lines) for (const [x, z] of ln.pts) { const q = P.add(x, z, y(x, z), 'stand'); q.yaw = Math.atan2(ln.face[0] - x, ln.face[1] - z); ppl.push(q); }
      for (const b of L.booths) { const x = b.x - Math.sin(b.ry) * 0.4, z = b.z - Math.cos(b.ry) * 0.4, q = P.add(x, z, y(x, z), rnd() < 0.25 ? 'wave' : 'stand'); q.yaw = b.ry; ppl.push(q); }
      if (L.stage) { const S = L.stage, c = Math.cos(S.ry), sn = Math.sin(S.ry); for (const lx of [-2.6, -0.6, 1.4, 3.0]) { const x = S.x + c * lx, z = S.z - sn * lx, q = P.add(x, z, y(x, z) + 1.1, lx > 2 ? 'stand' : 'wave'); q.yaw = S.ry; ppl.push(q); } for (let k = 0; k < 10; k++) { const lx = -5 + k * 1.1, lz = 6 + (k % 3) * 1.3, x = S.x + c * lx + sn * lz, z = S.z - sn * lx + c * lz, q = P.add(x, z, y(x, z), k % 3 ? 'wave' : 'stand'); q.yaw = S.ry + Math.PI; ppl.push(q); } }
      for (const [x, z, ry] of L.tables || []) for (const s of [-1, 1]) { if (rnd() < 0.35) continue; const px = x + Math.sin(ry) * s * 1.05, pz = z + Math.cos(ry) * s * 1.05, q = P.add(px, pz, y(px, pz), 'stand'); q.yaw = ry + (s > 0 ? Math.PI : 0); ppl.push(q); }
      for (const [x, z] of L.idle) { const q = P.add(x, z, y(x, z), rnd() < 0.3 ? 'wave' : 'stand'); let best = null, bd = 1e9; for (const r of L.rides) { const dd = Math.hypot(r.x - x, r.z - z); if (dd < bd) { bd = dd; best = r; } } if (best) q.yaw = Math.atan2(best.x - x, best.z - z); ppl.push(q); }
      const W = L.walk, xs = W.map(p => p[0]), zs = W.map(p => p[1]), inside = (x, z) => { let c = false; for (let i = 0, j = W.length - 1; i < W.length; j = i++) { const [xi, zi] = W[i], [xj, zj] = W[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
      let tries = 0, n = 0;
      while (n < 46 && tries++ < 600) {
        const x = Math.min(...xs) + rnd() * (Math.max(...xs) - Math.min(...xs)), z = Math.min(...zs) + rnd() * (Math.max(...zs) - Math.min(...zs));
        if (!inside(x, z) || this.blocks(x, z)) continue;
        const q = P.add(x, z, y(x, z), 'walk'); q.sp = 0.8 + rnd() * 0.5; q.bound = inside; ppl.push(q); n++;
      }
      P.spots.set(key, ppl);
      const mine = new Set(ppl); P.list = ppl.concat(P.list.filter(q => !mine.has(q)));   // drawn first: the Carnival's crowd before the town's
    } else if (d > 1400 && P.spots.has(key)) { for (const q of P.spots.get(key)) q.dead = true; P.spots.delete(key); }
  }
  // box colliders (rides, booths, tents, the wall, parked cars): {nx, nz, depth, top} pushing out, or null
  // inside the fairground (rides, booths, tents and the walkways between them)? Bikes slow to a walking pace there
  crowd(x, z) {
    const L = this.L; if (!L) return false;
    if (!this.cb) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const o of [...(L.rides || []), ...(L.booths || []), ...(L.tents || [])]) { a = Math.min(a, o.x); b = Math.min(b, o.z); c = Math.max(c, o.x); d = Math.max(d, o.z); } this.cb = [a - 14, b - 14, c + 14, d + 14]; }
    const B = this.cb; return x > B[0] && x < B[2] && z > B[1] && z < B[3];
  }
  collide(x, z, r, y) {
    if (!this.L || !this.solids.length) return null;
    const [cx, cz] = this.L.center; if (Math.abs(cx - x) > 700 || Math.abs(cz - z) > 700) return null;
    let best = null;
    for (const b of this.solids) {
      const dx = x - b.x, dz = z - b.z; if (Math.abs(dx) > b.hw + b.hd + r || Math.abs(dz) > b.hw + b.hd + r) continue;
      if (y !== undefined && (y > b.top + 0.25 || y < b.y0 - 2.5)) continue;
      const u = dx * b.c - dz * b.s, v = dx * b.s + dz * b.c, eu = u - Math.max(-b.hw, Math.min(b.hw, u)), ev = v - Math.max(-b.hd, Math.min(b.hd, v)), e2 = eu * eu + ev * ev;
      let nu, nv, depth;
      if (e2 > 1e-8) { const e = Math.sqrt(e2); if (e >= r) continue; depth = r - e; nu = eu / e; nv = ev / e; }
      else { const pu = b.hw - Math.abs(u), pv = b.hd - Math.abs(v); if (pu < pv) { nu = u < 0 ? -1 : 1; nv = 0; depth = pu + r; } else { nu = 0; nv = v < 0 ? -1 : 1; depth = pv + r; } }
      if (!best || depth > best.depth) best = { nx: nu * b.c + nv * b.s, nz: -nu * b.s + nv * b.c, depth, top: b.top };
    }
    return best;
  }
}
