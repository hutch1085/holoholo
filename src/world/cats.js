// The Lānaʻi Cat Sanctuary (1 Kaupili Road, a mile from the airport): six hundred-odd rescued cats roaming free behind
// a cat-proof fence. Laid out from data/cats.json (pipeline/build_cats.py, off the USDA NAIP aerial of January 2022):
// the big wooded enclosure along the dirt road, the garden enclosure round the red-roofed cat house, the shade-netted
// runs, the gravel loop and the visitors' parking, the office huts, the gift-shop trailer and the yellow bus by the yard.
// Inside: kiawe to nap under, red volcanic rocks and long grass, shelters knocked up from pallets and painted bright,
// cat condos, climbing frames, the covered "catfurteria" with its bowls. The cats sit, loaf, sleep curled up, wander
// about with their tails up — and the greeting committee comes to the fence when you turn up. They meow when you're close.
// What the aerial can't show — the shelters' colours, where each one stands — is invented in the spirit of the photos.
import * as THREE from 'three';
import { VB, PROP_MAT, S, rng, signBoard } from './props.js';
import { shadowize } from './shadows.js';
import { disposeDeep } from '../core.js';
import { carGeo } from '../vehicles/cars.js';

const NEAR = 650, FAR = 820, SHOW = 200;   // build within NEAR m; the cats drawn within SHOW m of the camera (a cat is a pixel by then)
const pip = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const COATS = ['#d8822e', '#e09a4a', '#1f1f22', '#2a2a2d', '#7c7f86', '#8f9298', '#7a5c3e', '#5e4632', '#ece9e2', '#e6d2a6', '#c9b08a', '#3b2c22', '#a8acb2'];

// ---------- the cats: four poses, each a coat mesh (tinted per cat) and a white mesh (chest, muzzle, socks) ----------
// a tiny geometry builder: parts with a colour and an animation tag (k: 0 still, 1 tail, 2-5 legs FL FR HL HR) and pivot
function CatB() { this.P = []; this.N = []; this.C = []; this.K = []; this.V = []; }
CatB.prototype.add = function (g, m, col, k = 0, piv = [0, 0, 0]) {
  g = g.index ? g.toNonIndexed() : g; g.applyMatrix4(m); g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, c = new THREE.Color(col);
  for (let i = 0; i < p.count; i++) { this.P.push(p.getX(i), p.getY(i), p.getZ(i)); this.N.push(n.getX(i), n.getY(i), n.getZ(i)); this.C.push(c.r, c.g, c.b); this.K.push(k); this.V.push(...piv); }
  g.dispose(); return this;
};
CatB.prototype.geo = function () {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(this.K, 1)); g.setAttribute('aP', new THREE.Float32BufferAttribute(this.V, 3));
  g.computeBoundingSphere(); return g;
};
const M4 = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const SPH = (s = 6, t = 4) => new THREE.SphereGeometry(1, s, t), CYL = (rt, rb, h, s = 5) => new THREE.CylinderGeometry(rt, rb, h, s, 1), CON = (r, h) => new THREE.ConeGeometry(r, h, 4, 1);
const COAT = '#ffffff', EYE = '#202418', NOSE = '#c98a8a';
function head(cb, w, x, y, z, ry = 0, tilt = 0) {   // head, ears, eyes, nose; the muzzle goes to the white mesh
  cb.add(SPH(7, 5), M4(x, y, z, 0.085, 0.078, 0.08, tilt, ry), COAT);
  for (const s of [-1, 1]) {
    cb.add(CON(0.032, 0.07), M4(x + Math.cos(ry) * s * 0.045, y + 0.075, z - Math.sin(ry) * s * 0.045, 1, 1, 0.6, 0, ry, -s * 0.3), COAT);
    cb.add(SPH(4, 3), M4(x + Math.cos(ry) * s * 0.034 + Math.sin(ry) * 0.068, y + 0.012, z - Math.sin(ry) * s * 0.034 + Math.cos(ry) * 0.068, 0.014, 0.014, 0.01, 0, ry), EYE);
  }
  w.add(SPH(5, 4), M4(x + Math.sin(ry) * 0.06, y - 0.025, z + Math.cos(ry) * 0.06, 0.045, 0.035, 0.035, 0, ry), '#f4f1ea');
  cb.add(SPH(4, 3), M4(x + Math.sin(ry) * 0.098, y - 0.008, z + Math.cos(ry) * 0.098, 0.012, 0.009, 0.008, 0, ry), NOSE);
}
function tail(cb, pts, r0 = 0.024, piv = null, k = 1) {   // a chain of segments through pts; swishes about its root (k 1)
  const pv = piv || pts[0];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = new THREE.Vector3(...pts[i]), b = new THREE.Vector3(...pts[i + 1]), d = b.clone().sub(a), L = d.length(), r = r0 * (1 - 0.4 * i / pts.length);
    const g = CYL(r * 0.9, r, L * 1.15, 5); g.translate(0, L / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    cb.add(g, new THREE.Matrix4().compose(a, q, new THREE.Vector3(1, 1, 1)), COAT, k, pv);
  }
}
const POSES = {
  walk() {
    const c = new CatB(), w = new CatB();
    c.add(SPH(8, 5), M4(0, 0.25, 0, 0.105, 0.1, 0.21), COAT);
    c.add(SPH(6, 4), M4(0, 0.28, 0.16, 0.08, 0.085, 0.08), COAT);   // shoulders
    w.add(SPH(6, 4), M4(0, 0.21, 0.13, 0.065, 0.06, 0.07), '#f4f1ea');   // the chest
    head(c, w, 0, 0.36, 0.25);
    [[-0.055, 0.15, 2], [0.055, 0.15, 3], [-0.06, -0.14, 4], [0.06, -0.14, 5]].forEach(([x, z, k]) => {
      const piv = [x, 0.22, z]; c.add(CYL(0.024, 0.02, 0.2), M4(x, 0.12, z), COAT, k, piv); w.add(SPH(4, 3), M4(x, 0.025, z + 0.012, 0.026, 0.022, 0.034), '#f4f1ea', k, piv);
    });
    tail(c, [[0, 0.28, -0.19], [0, 0.36, -0.27], [0, 0.47, -0.3], [0, 0.56, -0.27], [0, 0.6, -0.22]]);
    return [c.geo(), w.geo()];
  },
  sit() {
    const c = new CatB(), w = new CatB();
    c.add(SPH(8, 5), M4(0, 0.17, -0.03, 0.11, 0.16, 0.12, -0.35), COAT);
    for (const s of [-1, 1]) c.add(SPH(6, 4), M4(s * 0.07, 0.075, -0.05, 0.07, 0.075, 0.1), COAT);   // haunches
    w.add(SPH(6, 4), M4(0, 0.21, 0.065, 0.06, 0.08, 0.05), '#f4f1ea');
    head(c, w, 0, 0.37, 0.05);
    for (const s of [-1, 1]) { c.add(CYL(0.022, 0.02, 0.18), M4(s * 0.04, 0.09, 0.07), COAT); w.add(SPH(4, 3), M4(s * 0.04, 0.015, 0.085, 0.025, 0.02, 0.034), '#f4f1ea'); }
    tail(c, [[0.06, 0.03, -0.14], [0.13, 0.025, -0.06], [0.14, 0.022, 0.04], [0.09, 0.02, 0.12], [0.03, 0.02, 0.15]], 0.022, [0.06, 0.03, -0.14]);
    return [c.geo(), w.geo()];
  },
  loaf() {
    const c = new CatB(), w = new CatB();
    c.add(SPH(8, 5), M4(0, 0.115, 0, 0.12, 0.11, 0.2), COAT);
    w.add(SPH(5, 4), M4(0, 0.06, 0.17, 0.07, 0.05, 0.05), '#f4f1ea');
    head(c, w, 0, 0.2, 0.2);
    tail(c, [[0.05, 0.04, -0.18], [0.11, 0.03, -0.1], [0.13, 0.025, 0.0], [0.12, 0.02, 0.09]], 0.022, [0.05, 0.04, -0.18]);
    return [c.geo(), w.geo()];
  },
  sleep() {
    const c = new CatB(), w = new CatB();
    c.add(SPH(8, 5), M4(0, 0.08, 0, 0.18, 0.08, 0.16, 0, 0.4), COAT);
    c.add(SPH(7, 4), M4(0.075, 0.1, 0.1, 0.075, 0.06, 0.07, 0.4, 0.9), COAT);
    for (const s of [-1, 1]) c.add(CON(0.03, 0.06), M4(0.075 + s * 0.03, 0.155, 0.12, 1, 1, 0.6, 0.3, 0.9, -s * 0.3), COAT);
    w.add(SPH(5, 4), M4(0.12, 0.085, 0.13, 0.035, 0.028, 0.03, 0, 0.9), '#f4f1ea');
    tail(c, [[-0.14, 0.03, -0.06], [-0.13, 0.03, 0.06], [-0.05, 0.03, 0.15], [0.05, 0.03, 0.18]], 0.022, [-0.14, 0.03, -0.06], 0);   // tucked round, still
    return [c.geo(), w.geo()];
  },
};
// one material for every cat mesh: the tail swishes, the legs walk (only for a cat on the move), all from a clock
function catMaterial(U) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; attribute float aK; attribute vec3 aP; attribute float aPh; attribute float aMv;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float tt = uTime + aPh * 6.2832;
        if (aK > 0.5 && aK < 1.5) { float a = sin(tt * 1.6) * 0.45 * clamp(length(transformed - aP) * 4.0, 0.0, 1.0); vec3 d = transformed - aP; float c = cos(a), s = sin(a); transformed = aP + vec3(c * d.x + s * d.z, d.y, -s * d.x + c * d.z); }
        else if (aK > 1.5) { float ph = (aK < 2.5 || aK > 4.5) ? 0.0 : 3.1416; float a = sin(tt * 9.0 + ph) * 0.5 * aMv; vec3 d = transformed - aP; float c = cos(a), s = sin(a); transformed = aP + vec3(d.x, c * d.y - s * d.z, s * d.y + c * d.z); }`);
  };
  m.customProgramCacheKey = () => 'holoholo-cat-v1';
  return m;
}

// ---------- the sanctuary's set ----------
// a see-through wire fence (chain link) with the inward overhang that keeps cats in: one textured mesh for all of it
let WIRE = null;
function wireTex() {
  if (WIRE) return WIRE;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.clearRect(0, 0, 64, 64); x.strokeStyle = 'rgba(205,210,214,1)'; x.lineWidth = 3;
  x.beginPath(); for (let k = -64; k <= 64; k += 16) { x.moveTo(k, 0); x.lineTo(k + 64, 64); x.moveTo(k + 64, 0); x.lineTo(k, 64); } x.stroke();
  WIRE = new THREE.CanvasTexture(c); WIRE.wrapS = WIRE.wrapT = THREE.RepeatWrapping; WIRE.anisotropy = 4; return WIRE;
}
function wireMesh(strips) {   // strips: [ax, ay0, ay1, az, bx, by0, by1, bz, lx, lz] quads: bottom/top heights at each end, the top edge leaned by (lx, lz)
  const P = [], U = [], I = [];
  for (const [ax, ay0, ay1, az, bx, by0, by1, bz, lx = 0, lz = 0] of strips) {
    const b = P.length / 3, L = Math.hypot(bx - ax, bz - az), H = Math.max(Math.hypot(ay1 - ay0, lx, lz), Math.hypot(by1 - by0, lx, lz));
    P.push(ax, ay0, az, bx, by0, bz, bx + lx, by1, bz + lz, ax + lx, ay1, az + lz); U.push(0, 0, L / 0.5, 0, L / 0.5, H / 0.5, 0, H / 0.5); I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: wireTex(), transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  m.userData.noShadow = true; m.renderOrder = 2; return m;
}
// gravel and grass laid over the ground: cells of a 1.5 m grid inside a polygon, or a ribbon along a line
const EARTH = ['#7a4630', '#8a5236', '#6e3f2b', '#8d7a4a', '#9a8a55', '#6f7f3c', '#5e7536'].map((c) => new THREE.Color(c));
const GRAVEL = ['#6f5a48', '#7c6a58', '#857565', '#8e7f6c', '#7a6552', '#94846f', '#6a5544'].map((c) => new THREE.Color(c));   // red-dirt gravel, the lot's ruts darker
function ground(H, polys, ribbons, col) {   // col: a colour, 'earth' for red dirt, dry grass and green patches, or 'gravel'
  const pal = col === 'earth' ? EARTH : col === 'gravel' ? GRAVEL : null, P = [], I = [], C = [], c = pal ? null : new THREE.Color(col), cell = pal ? 1.0 : 1.5, f = col === 'gravel' ? 2.2 : 1;
  const nz = (x, z) => Math.sin(x * 0.31 + Math.sin(z * 0.17) * 2) + Math.sin(z * 0.27 - x * 0.11) * 0.8 + Math.sin(x * 1.3 + z * 1.1) * 0.35;
  const vtx = (x, z, sh) => { P.push(x, H(x, z) + 0.05, z); if (c) { const t = 0.9 + 0.1 * sh; C.push(c.r * t, c.g * t, c.b * t); } else { const n = nz(x * f, z * f), e = pal[Math.max(0, Math.min(6, Math.floor((n + 2.1) / 4.2 * 7)))], t = 0.88 + 0.14 * sh; C.push(e.r * t, e.g * t, e.b * t); } return P.length / 3 - 1; };
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const poly of polys) {
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    for (let x = Math.min(...xs); x < Math.max(...xs); x += cell) for (let z = Math.min(...zs); z < Math.max(...zs); z += cell) {
      if (!pip(poly, x + cell / 2, z + cell / 2)) continue;
      const a = vtx(x, z, r()), b = vtx(x + cell, z, r()), d = vtx(x + cell, z + cell, r()), e = vtx(x, z + cell, r()); I.push(a, e, d, a, d, b);
    }
  }
  for (const [pts, w] of ribbons) for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 2)), nx = -(bz - az) / L * w / 2, nz = (bx - ax) / L * w / 2;
    for (let k = 0; k < n; k++) {
      const x0 = ax + (bx - ax) * k / n, z0 = az + (bz - az) * k / n, x1 = ax + (bx - ax) * (k + 1) / n, z1 = az + (bz - az) * (k + 1) / n;
      const a = vtx(x0 - nx, z0 - nz, r()), b = vtx(x0 + nx, z0 + nz, r()), d = vtx(x1 + nx, z1 + nz, r()), e = vtx(x1 - nx, z1 - nz, r()); I.push(a, b, d, a, d, e);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
  m.receiveShadow = true; m.userData.noShadow = true; m.userData.floor = col; return m;
}
const PAINT = ['#ff8fab', '#4cc9f0', '#ffd166', '#80ed99', '#f78c6b', '#b8a1e3', '#ffffff', '#06d6a0'];
function palletHut(vb, r, w, d) {   // slatted pallet walls painted bright, a corrugated lean-to roof, a cat-sized door
  const h = 0.9 + r() * 0.5, col = S('wood', PAINT[Math.floor(r() * PAINT.length)]), col2 = S('wood', PAINT[Math.floor(r() * PAINT.length)]);
  for (const [x, z, ww, dd] of [[0, -d / 2, w, 0.06], [-w / 2, 0, 0.06, d], [w / 2, 0, 0.06, d]]) for (let k = 0; k < 4; k++) vb.box(ww || 0.06, 0.14, dd || 0.06, x, 0.12 + k * h / 4, z, k % 2 ? col : col2);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) vb.box(0.08, h + 0.25, 0.08, sx * w / 2, (h + 0.25) / 2, sz * d / 2, S('wood', '#8a6440'));
  vb.slab([0, h + 0.45, -d / 2 - 0.2], [0, h + 0.15, d / 2 + 0.25], w + 0.4, 0.04, S('corr', r() < 0.5 ? '#c9cdd2' : '#8fa3b1'));
  vb.box(w * 0.9, 0.05, d * 0.9, 0, 0.05, 0, S('wood', '#a47148'));   // the floor
  if (r() < 0.6) for (let k = 0; k < 2; k++) vb.box(0.5, 0.12, 0.45, (k - 0.5) * w * 0.45, 0.1, -d * 0.15, S('canvas', ['#5c7cfa', '#e64980', '#fab005'][k]));   // cushions
}
function condo(vb, r) {   // a cat condo: boxes stacked on a post, holes, a ramp
  const col = S('board', PAINT[Math.floor(r() * PAINT.length)]);
  vb.box(0.12, 1.9, 0.12, 0, 0.95, 0, S('wood', '#6f4f33'));
  for (const [y, x] of [[0.45, -0.25], [1.05, 0.25], [1.65, -0.1]]) { vb.box(0.6, 0.45, 0.5, x, y, 0, col); vb.cyl(0.13, 0.13, 0.02, x, y, 0.26, '#2a2420', 10, Math.PI / 2); vb.box(0.66, 0.04, 0.56, x, y + 0.24, 0, S('wood', '#8a6440')); }
  vb.slab([-0.6, 0.02, 0.2], [-0.25, 0.68, 0.2], 0.25, 0.03, S('wood', '#a47148'));
}
function climber(vb, r) {   // posts wrapped in rope with platforms at three heights
  for (const [x, z] of [[-0.6, -0.5], [0.6, -0.5], [0, 0.6]]) { vb.cyl(0.07, 0.08, 2.1, x, 1.05, z, S('wood', '#7a5a3a'), 6); vb.cyl(0.09, 0.09, 0.7, x, 0.6, z, S('canvas', '#c2a878'), 7); }
  for (const [y, x, z] of [[0.6, -0.3, -0.2], [1.25, 0.3, 0.1], [1.9, 0, -0.1]]) vb.box(1.0, 0.05, 0.8, x, y, z, S('wood', '#b08b5b'));
}
function kiawe(vb, r, s = 1) {   // a kiawe: a short crooked trunk, spreading limbs, a flat-topped feathery crown
  const t = S('wood', '#5d4a3a'), l = ['#3f6b2e', '#4b7a36', '#557f3b'];
  const h = (2.6 + r() * 1.6) * s, lean = (r() - 0.5) * 0.6;
  vb.rod([0, 0, 0], [lean, h * 0.55, lean * 0.4], 0.16 * s, t, 6);
  for (let k = 0; k < 4; k++) { const a = k * 1.57 + r(), L = (1.4 + r() * 1.4) * s; vb.rod([lean, h * 0.5, lean * 0.4], [lean + Math.cos(a) * L, h * (0.8 + r() * 0.2), lean * 0.4 + Math.sin(a) * L], 0.07 * s, t, 5); }
  for (let k = 0; k < 7; k++) { const a = r() * 6.28, d = r() * 2.2 * s; vb.ball(1.1 * s + r() * 0.6 * s, lean + Math.cos(a) * d, h + 0.2 + r() * 0.5, lean * 0.4 + Math.sin(a) * d, S('leaf', l[k % 3]), 1.3, 0.38, 1.3, 7, 4); }
}
function hut(vb, w, d, h, wall, roof, trim, pitch = 0.35) {   // board walls, a door and windows, a hipped roof
  vb.box(w + 0.2, 0.3, d + 0.2, 0, 0.15, 0, S('concrete', '#a7a29a')); vb.box(w, h, d, 0, 0.3 + h / 2, 0, S('board', wall));
  vb.box(1.0, 2.0, 0.06, 0, 1.3, d / 2 + 0.02, S('wood', trim)); for (const s of [-1, 1]) if (w > 3) vb.box(1.0, 0.9, 0.05, s * w / 3.2, 1.7, d / 2 + 0.02, S('glass', '#2b3540'));
  const ph = Math.max(w, d) * pitch / 2 + 0.2;
  vb.geo(new THREE.CylinderGeometry(0.2, Math.SQRT2 / 2, ph, 4, 1).rotateY(Math.PI / 4).scale(w + 0.8, 1, d + 0.8), S('corr', roof), new THREE.Matrix4().makeTranslation(0, 0.3 + h + ph / 2, 0));
}
function yellowBus(vb) {   // the old yellow bus parked by the yard (a school bus: hood out front, a row of windows)
  vb.box(2.4, 2.3, 9.0, 0, 1.55, 0, S('paint', '#f2b705')); vb.box(2.3, 0.9, 1.4, 0, 0.95, 5.0, S('paint', '#f2b705'));
  for (let k = 0; k < 8; k++) for (const s of [-1, 1]) vb.box(0.04, 0.75, 0.85, s * 1.21, 2.0, -3.6 + k * 1.0, S('glass', '#2b3540'));
  for (const s of [-1, 1]) { vb.box(0.03, 0.12, 9.0, s * 1.21, 1.3, 0, '#1b1b1b'); vb.box(0.03, 0.12, 9.0, s * 1.21, 1.05, 0, '#1b1b1b'); }
  vb.box(2.2, 0.7, 0.05, 0, 2.2, 4.52, S('glass', '#2b3540'));
  for (const [x, z] of [[-1.05, 3.6], [1.05, 3.6], [-1.05, -2.8], [1.05, -2.8], [-1.05, -3.8], [1.05, -3.8]]) vb.cyl(0.5, 0.5, 0.3, x, 0.5, z, S('rubber', '#161616'), 10, 0, Math.PI / 2);
}
function trailerBox(vb, w, d, col, trim) {   // an office / gift-shop trailer up on blocks, a little porch and an awning
  vb.box(w, 2.6, d, 0, 1.75, 0, S('paint', col)); vb.box(w + 0.1, 0.15, d + 0.1, 0, 3.08, 0, S('metal', '#d7d9db'));
  for (let k = 0; k < Math.floor(d / 2.4); k++) vb.box(0.05, 0.9, 1.1, w / 2 + 0.01, 2.0, -d / 2 + 1.4 + k * 2.4, S('glass', '#2b3540'));
  for (let k = 0; k < 4; k++) vb.box(0.4, 0.45, 0.4, 0, 0.22, -d / 2 + 1 + k * (d - 2) / 3, S('concrete', '#9e978b'));
  vb.box(1.8, 0.12, 2.0, w / 2 + 0.9, 0.42, 0, S('wood', '#8a6440')); vb.slab([w / 2, 2.9, 0], [w / 2 + 2.0, 2.4, 0], 3.2, 0.05, S('canvas', trim));
  vb.box(0.05, 2.0, 0.9, w / 2 + 0.01, 1.45, 0, S('wood', '#5d4030'));
}

export class Cats {
  constructor(world) {
    this.w = world; this.group = new THREE.Group(); this.group.name = 'cat-sanctuary'; this.L = null; this.near = null;
    this.solids = []; this.t = 0; this.time = 0; this.U = { value: 0 }; this.meowT = 3;
    fetch('data/cats.json').then((r) => r.json()).then((L) => { this.L = L; }).catch((e) => console.warn('cats', e));
  }
  get center() { return this.L ? this.L.center : null; }
  h(x, z) { return this.w.heights.h(x, z) + 0.06; }   // (the drawn ground follows the smooth heights; a little proud of it)
  solid(x, z, ry, hw, hd, y0, top) { this.solids.push({ x, z, c: Math.cos(ry), s: Math.sin(ry), hw, hd, y0, top: y0 + top }); }
  build() {
    const L = this.L, H = (x, z) => this.h(x, z), g = new THREE.Group(); g.name = 'cats-near';
    const vb = new VB(), objs = [], r = rng(1004);
    this.solids = [];
    // gravel on the yard and the parking (the loop is the island's road); the enclosures' floor: red dirt, dry grass, green
    objs.push(ground(H, [L.yard, L.parking], [], 'gravel')); objs.push(ground(H, [L.main, ...L.runs], [], 'earth'));
    // fences: wire panels on posts, a rail on top, the overhang leaning in; a gate on the main enclosure by the parking
    const strips = [], gx = L.gate[0], gz = L.gate[1];
    const fenceAround = (poly, gate) => {
      for (let i = 0; i < poly.length; i++) {
        const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length], len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, n = Math.max(1, Math.round(len / 2.5));
        // the inward normal: toward the polygon's centre
        const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cz = poly.reduce((s, p) => s + p[1], 0) / poly.length;
        let nx = -uz, nz = ux; if ((cx - (ax + bx) / 2) * nx + (cz - (az + bz) / 2) * nz < 0) { nx = -nx; nz = -nz; }
        for (let k = 0; k < n; k++) {
          const x0 = ax + ux * len * k / n, z0 = az + uz * len * k / n, x1 = ax + ux * len * (k + 1) / n, z1 = az + uz * len * (k + 1) / n;
          if (gate && Math.hypot((x0 + x1) / 2 - gx, (z0 + z1) / 2 - gz) < 1.3) { vb.box(0.1, 2.3, 0.1, x0, H(x0, z0) + 1.15, z0, S('metal', '#9aa1a8')); continue; }   // the gateway
          const y0 = H(x0, z0), y1 = H(x1, z1);
          strips.push([x0, y0 + 0.02, y0 + 2.1, z0, x1, y1 + 0.02, y1 + 2.1, z1]);
          strips.push([x0, y0 + 2.1, y0 + 2.55, z0, x1, y1 + 2.1, y1 + 2.55, z1, nx * 0.45, nz * 0.45]);   // the overhang leans in 45 cm
          vb.box(0.07, 2.1, 0.07, x0, y0 + 1.05, z0, S('metal', '#9aa1a8')); vb.rod([x0, y0 + 2.1, z0], [x0 + nx * 0.45, y0 + 2.6, z0 + nz * 0.45], 0.03, S('metal', '#9aa1a8'));
          vb.rod([x0, y0 + 2.1, z0], [x1, y1 + 2.1, z1], 0.025, S('metal', '#b5bcc2'));
        }
        this.solid((ax + bx) / 2, (az + bz) / 2, Math.atan2(ux, uz), 0.15, len / 2, H((ax + bx) / 2, (az + bz) / 2), 2.6);
      }
    };
    fenceAround(L.main, true); fenceAround(L.garden, false);
    { const y = H(gx, gz); vb.push(gx, y, gz, 0); vb.box(1.2, 2.0, 0.05, 0.6, 1.0, 0, S('metal', '#9aa1a8')); vb.box(1.2, 1.9, 0.02, 0.6, 1.0, 0.03, S('lattice', '#c9ced3')); vb.pop(); }
    objs.push(wireMesh(strips));
    // the shade-netted runs: a frame of posts with dark netting over the top and down the sides
    const net = [];
    for (const run of L.runs) {
      const ys = run.map(([x, z]) => H(x, z));
      run.forEach(([x, z], i) => vb.box(0.1, 2.7, 0.1, x, ys[i] + 1.35, z, S('metal', '#6c757d')));
      for (let i = 0; i < run.length; i++) { const [ax, az] = run[i], [bx, bz] = run[(i + 1) % run.length]; net.push([ax, ys[i], ys[i] + 2.7, az, bx, ys[(i + 1) % run.length], ys[(i + 1) % run.length] + 2.7, bz]); this.solid((ax + bx) / 2, (az + bz) / 2, Math.atan2(bx - ax, bz - az), 0.15, Math.hypot(bx - ax, bz - az) / 2, ys[i], 2.7); }
      const cx = run.reduce((s, p) => s + p[0], 0) / 4, cz = run.reduce((s, p) => s + p[1], 0) / 4, y = Math.max(...ys) + 2.72, [A, B, , D] = run;
      net.push([A[0], y, y, A[1], B[0], y, y, B[1], D[0] - A[0], D[1] - A[1]]);   // the netting over the top
      for (let k = 0; k < 4; k++) { const x = cx + (r() - 0.5) * 6, z = cz + (r() - 0.5) * 6; vb.push(x, H(x, z), z, r() * 6.28); condo(vb, r); vb.pop(); }
    }
    { const m = wireMesh(net); m.material = m.material.clone(); m.material.map = null; m.material.color = new THREE.Color('#1e2a22'); m.material.opacity = 0.55; m.material.alphaTest = 0; objs.push(m); }
    // inside the big enclosure: kiawe, rocks, long grass, pallet huts, condos, climbers, the catfurteria, water
    const inMain = (x, z) => pip(L.main, x, z), xs = L.main.map((p) => p[0]), zs = L.main.map((p) => p[1]);
    const spots = [], free = (x, z, d) => spots.every(([a, b, e]) => (a - x) ** 2 + (b - z) ** 2 > (d + e) ** 2);
    const pick = (d, inside = inMain, B = [xs, zs], tries = 60) => { for (let k = 0; k < tries; k++) { const x = Math.min(...B[0]) + 1.5 + r() * (Math.max(...B[0]) - Math.min(...B[0]) - 3), z = Math.min(...B[1]) + 1.5 + r() * (Math.max(...B[1]) - Math.min(...B[1]) - 3); if (inside(x, z) && free(x, z, d)) { spots.push([x, z, d]); return [x, z]; } } return null; };
    this.perches = [];   // spots up off the ground where a cat can lie: hut roofs, condo boxes, climber platforms, limbs
    { const p = pick(4.5); if (p) { const [x, z] = p, y = H(x, z), ry = r() * 6.28; vb.push(x, y, z, ry);   // the catfurteria
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) vb.box(0.12, 2.4, 0.12, sx * 3, 1.2, sz * 2, S('wood', '#6f4f33'));
      vb.box(6.6, 0.08, 4.6, 0, 2.45, 0, S('corr', '#b7c3cc')); vb.box(5.4, 0.06, 0.7, 0, 0.45, 0, S('wood', '#a47148')); for (const s of [-1, 1]) vb.box(0.06, 0.45, 0.6, s * 2.6, 0.22, 0, S('wood', '#6f4f33'));
      for (let k = 0; k < 12; k++) { vb.cyl(0.1, 0.08, 0.05, -2.4 + k * 0.44, 0.03, 0.9, S('chrome', k % 2 ? '#c9ced3' : '#e05a5a'), 8); vb.cyl(0.1, 0.08, 0.05, -2.4 + k * 0.44, 0.5, 0, S('chrome', '#c9ced3'), 8); }
      vb.pop(); this.feeder = [x, z]; this.solid(x, z, ry, 3, 2, y, 2.5); } }
    for (let k = 0; k < 18; k++) { const p = pick(3.2); if (!p) continue; const [x, z] = p, s = 0.85 + r() * 0.4; vb.push(x, H(x, z), z, r() * 6.28); kiawe(vb, r, s); vb.pop(); this.perches.push([x + 1.2, H(x, z) + 1.9 * s, z, 0]); this.solid(x, z, 0, 0.25, 0.25, H(x, z), 3); }
    for (let k = 0; k < 11; k++) { const p = pick(1.8); if (!p) continue; const [x, z] = p, w = 1.4 + r() * 1.0, d = 1.1 + r() * 0.8, ry = r() * 6.28, y = H(x, z); vb.push(x, y, z, ry); palletHut(vb, r, w, d); vb.pop(); this.perches.push([x, y + 1.6, z, ry]); this.solid(x, z, ry, w / 2, d / 2, y, 1.5); }
    for (let k = 0; k < 6; k++) { const p = pick(1.2); if (!p) continue; const [x, z] = p, y = H(x, z), ry = r() * 6.28; vb.push(x, y, z, ry); condo(vb, r); vb.pop(); this.perches.push([x - Math.cos(ry) * 0.1, y + 1.9, z + Math.sin(ry) * 0.1, ry], [x + Math.cos(ry) * 0.25, y + 1.3, z - Math.sin(ry) * 0.25, ry]); this.solid(x, z, ry, 0.5, 0.4, y, 1.9); }
    for (let k = 0; k < 4; k++) { const p = pick(1.4); if (!p) continue; const [x, z] = p, y = H(x, z), ry = r() * 6.28; vb.push(x, y, z, ry); climber(vb, r); vb.pop(); this.perches.push([x, y + 1.95, z, ry], [x - 0.3, y + 0.65, z - 0.2, ry]); }
    for (let k = 0; k < 26; k++) { const p = pick(0.8); if (!p) continue; const [x, z] = p, s = 0.3 + r() * 0.45; vb.ball(s, x, H(x, z) + s * 0.25, z, S('stone', ['#5b3426', '#6e4030', '#4a3a34', '#3e3634'][k % 4]), 1 + r() * 0.7, 0.55 + r() * 0.4, 0.8 + r() * 0.6, 5 + (k % 3), 3 + (k % 2), r() * 6.28); }
    for (let k = 0; k < 4; k++) { const p = pick(0.6); if (!p) continue; const [x, z] = p; vb.cyl(0.35, 0.3, 0.12, x, H(x, z) + 0.06, z, S('paint', '#3a6ea5'), 10); vb.cyl(0.3, 0.3, 0.02, x, H(x, z) + 0.12, z, S('glass', '#5fa8d3'), 10); }
    for (let k = 0; k < 170; k++) {   // tufts of long grass: a few thin blades leaning out
      const x = Math.min(...xs) + r() * (Math.max(...xs) - Math.min(...xs)), z = Math.min(...zs) + r() * (Math.max(...zs) - Math.min(...zs)); if (!inMain(x, z) || !free(x, z, 0.3)) continue;
      const y = H(x, z), col = S('leaf', ['#7d7f45', '#8f8a52', '#6b7a3a', '#a39a63'][k % 4]), h = 0.35 + r() * 0.45;
      for (let q = 0; q < 4; q++) { const a = r() * 6.28, l = 0.12 + r() * 0.15; vb.rod([x, y, z], [x + Math.sin(a) * l, y + h * (0.7 + r() * 0.3), z + Math.cos(a) * l], 0.018, col, 3); }
    }
    // the garden enclosure: its red-roofed cat house, a shed, planting beds and a path; kiawe at the edges
    const gxs = L.garden.map((p) => p[0]), gzs = L.garden.map((p) => p[1]), inGarden = (x, z) => pip(L.garden, x, z);
    for (let k = 0; k < 4; k++) { const p = pick(3, inGarden, [gxs, gzs]); if (!p) continue; const [x, z] = p; vb.push(x, H(x, z), z, r() * 6.28); kiawe(vb, r, 0.8); vb.pop(); }
    for (let k = 0; k < 14; k++) { const p = pick(0.9, inGarden, [gxs, gzs]); if (!p) continue; const [x, z] = p; vb.ball(0.6 + r() * 0.5, x, H(x, z) + 0.35, z, S('leaf', ['#3f7a35', '#5a8f3c', '#2f6b2a'][k % 3]), 1.2, 0.8, 1.2, 6, 4); if (r() < 0.4) vb.ball(0.12, x + 0.3, H(x, z) + 0.9, z, S('paint', ['#ff6b9a', '#ffd166', '#f78c6b'][k % 3]), 1, 1, 1, 5, 3); }
    // the buildings round the yard and the parking
    for (const b of L.huts) {
      const y = H(b.x, b.z); vb.push(b.x, y, b.z, b.ry);
      if (b.k === 'office') hut(vb, b.w, b.d, 2.6, '#f1e6d0', '#c8642f', '#7a4b2a');
      else if (b.k === 'hale') hut(vb, b.w, b.d, 2.9, '#e9efe4', '#8fb996', '#3d5a40');
      else if (b.k === 'cathouse') hut(vb, b.w * 0.8, b.d * 0.8, 2.3, '#fff3d6', '#b5402d', '#2a9d8f');
      else if (b.k === 'bus') { vb.push(0, 0, 0, Math.PI / 2); yellowBus(vb); vb.pop(); }
      else if (b.k === 'shop') { vb.push(0, 0, 0, 0); trailerBox(vb, b.w, b.d, '#f3ead7', '#2a9d8f'); vb.pop(); }
      else if (b.k === 'trailer') trailerBox(vb, b.w * 0.5, b.d, '#f4f4f2', '#6c757d');
      else hut(vb, b.w, b.d, b.k === 'store' ? 3.4 : 2.5, b.k === 'store' ? '#4a4f55' : '#a9adb3', '#3a3f45', '#2b2d30', 0.12);
      vb.pop(); this.solid(b.x, b.z, b.ry, b.w / 2, b.d / 2, y, 3);
      if (b.k === 'cathouse') this.perches.push([b.x, y + 2.9, b.z, b.ry]);
    }
    // the sign by the parking (plain lettering, no logo)
    { const [sx, sz] = L.sign, [fx, fz] = L.signFace, y = H(sx, sz), sg = signBoard(['Lanaʻi Cat Sanctuary', 'Visitors welcome · please close the gate'], { w: 3.4, h: 1.15, post: 1.1, opts: { bg: '#2d6a4f', fg: '#fff8e7', border: '#d8b26e' } });
      sg.position.set(sx, y, sz); sg.rotation.y = Math.atan2(fx - sx, fz - sz); objs.push(sg); }
    // a few cars in the parking
    { let geo = null; try { geo = carGeo(0, 0); } catch (e) { }
      if (geo) { const P = L.parking, n = 4, im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35 }), n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), cc = new THREE.Color();
        const [ax, az] = P[0], [bx, bz] = P[1], ry = Math.atan2(bx - ax, bz - az) + Math.PI / 2;
        for (let k = 0; k < n; k++) { const t = 0.15 + k * 0.2, x = ax + (bx - ax) * t + (P[3][0] - ax) * 0.42, z = az + (bz - az) * t + (P[3][1] - az) * 0.42; m4.compose(new THREE.Vector3(x, H(x, z), z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1)); im.setMatrixAt(k, m4); im.setColorAt(k, cc.set(['#f1f3f5', '#9d0208', '#495057', '#c9b79c'][k])); this.solid(x, z, ry, 1.0, 2.3, H(x, z), 1.5); }
        im.castShadow = true; objs.push(im); } }
    const mesh = new THREE.Mesh(vb.build(), PROP_MAT); g.add(mesh); for (const o of objs) g.add(o);
    shadowize(g); g.traverse((m) => { if (m.userData.noShadow || (m.material && m.material.transparent)) m.castShadow = false; });
    this.buildCats(g, r);
    return g;
  }
  // ---------- the cats themselves ----------
  buildCats(g, r) {
    const L = this.L, H = (x, z) => this.h(x, z), mat = catMaterial(this.U), CAP = { sit: 110, loaf: 105, sleep: 70, walk: 40 };
    this.pose = {};
    for (const k of Object.keys(CAP)) {
      const [cg, wg] = POSES[k](), n = CAP[k], ph = new THREE.InstancedBufferAttribute(new Float32Array(n), 1), mv = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
      for (const geo of [cg, wg]) { geo.setAttribute('aPh', ph); geo.setAttribute('aMv', mv); }
      const coat = new THREE.InstancedMesh(cg, mat, n), white = new THREE.InstancedMesh(wg, mat, n);
      coat.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
      for (const m of [coat, white]) { m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.userData.noShadow = true; g.add(m); }
      this.pose[k] = { coat, white, ph, mv, free: Array.from({ length: n }, (_, i) => n - 1 - i), n };
      const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < n; i++) { coat.setMatrixAt(i, z); white.setMatrixAt(i, z); }
    }
    // where each cat lives: the big enclosure, the garden, the runs; some up on perches
    const areas = [{ P: L.main, n: 175 }, { P: L.garden, n: 40 }, ...L.runs.map((P) => ({ P, n: 12 }))];
    this.cats = [];
    const sample = (P) => { const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]); for (let k = 0; k < 40; k++) { const x = Math.min(...xs) + r() * (Math.max(...xs) - Math.min(...xs)), z = Math.min(...zs) + r() * (Math.max(...zs) - Math.min(...zs)); if (pip(P, x, z) && !this.hitsSolid(x, z, 0.3)) return [x, z]; } return null; };
    const perches = this.perches.slice();
    areas.forEach((A, ai) => {
      for (let k = 0; k < A.n; k++) {
        const up = ai === 0 && perches.length && r() < 0.16;
        let x, z, y, pose;
        if (up) { const p = perches.splice(Math.floor(r() * perches.length), 1)[0]; [x, y, z] = p; pose = r() < 0.5 ? 'loaf' : 'sleep'; }
        else { const s = sample(A.P); if (!s) continue; [x, z] = s; y = H(x, z); const q = r(); pose = q < 0.34 ? 'sit' : q < 0.6 ? 'loaf' : q < 0.82 ? 'sleep' : 'walk'; }
        const coat = new THREE.Color(COATS[Math.floor(r() * COATS.length)]), white = r() < 0.45;
        const c = { x, z, y, ry: r() * 6.28, area: ai, up, coat, white, ph: r(), pose: null, slot: -1, t: 3 + r() * 20, tx: x, tz: z, sp: 0.35 + r() * 0.25 };
        if (pose === 'walk') { const t = this.pickIn(A.P, x, z, 9); if (t) { [c.tx, c.tz] = t; this.startWalk(c); } }   // (a walker heads somewhere from the start, legs going)
        if (!c.pose && !this.setPose(c, pose === 'walk' ? 'sit' : pose)) continue; this.cats.push(c);
      }
    });
    this.areas = areas; this.flush();
  }
  hitsSolid(x, z, r) { for (const s of this.solids) { const dx = x - s.x, dz = z - s.z, u = dx * s.c - dz * s.s, v = dx * s.s + dz * s.c; if (Math.abs(u) < s.hw + r && Math.abs(v) < s.hd + r) return true; } return false; }
  setPose(c, pose) {
    if (c.pose === pose) return true;
    const P = this.pose[pose]; if (!P.free.length) return false;
    if (c.pose) { const O = this.pose[c.pose], z = new THREE.Matrix4().makeScale(0, 0, 0); O.coat.setMatrixAt(c.slot, z); O.white.setMatrixAt(c.slot, z); O.free.push(c.slot); O.dirty = true; }
    c.pose = pose; c.slot = P.free.pop(); P.coat.setColorAt(c.slot, c.coat); P.ph.setX(c.slot, c.ph); P.mv.setX(c.slot, 0); P.ph.needsUpdate = P.mv.needsUpdate = true; P.dirty = true; this.place(c); return true;
  }
  place(c) {
    const P = this.pose[c.pose], m = this._m || (this._m = new THREE.Matrix4()), q = this._q || (this._q = new THREE.Quaternion()), Y = this._Y || (this._Y = new THREE.Vector3(0, 1, 0)), s = 1.12;
    m.compose(new THREE.Vector3(c.x, c.y, c.z), q.setFromAxisAngle(Y, c.ry), new THREE.Vector3(s, s, s)); P.coat.setMatrixAt(c.slot, m);
    if (c.white) P.white.setMatrixAt(c.slot, m); else P.white.setMatrixAt(c.slot, m.makeScale(0, 0, 0));
    P.dirty = true;
  }
  flush() {
    for (const k in this.pose) {
      const P = this.pose[k]; if (!P.dirty) continue; P.dirty = false; P.coat.instanceMatrix.needsUpdate = P.white.instanceMatrix.needsUpdate = true; if (P.coat.instanceColor) P.coat.instanceColor.needsUpdate = true;
      let hi = -1; for (const c of this.cats) if (c.pose === k && c.slot > hi) hi = c.slot; P.coat.count = P.white.count = hi + 1;   // only the slots in use are drawn
    }
  }
  // a cat gets up and wanders, sits down again, lies down, nods off; the greeting committee heads for the fence by you
  tickCats(dt, focus) {
    const H = (x, z) => this.h(x, z), r = Math.random;
    const greet = focus && Math.hypot(focus.x - this.L.gate[0], focus.z - this.L.gate[1]) < 45 ? focus : null;
    let greeters = 0; for (const c of this.cats) if (c.greet) { if (greet) greeters++; else if (c.pose !== 'walk') c.greet = false; }   // (the walkers on their way count too)
    for (const c of this.cats) {
      c.t -= dt;
      if (c.pose === 'walk') {
        const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz);
        if (d < 0.25 || c.t < -25) { this.pose.walk.mv.setX(c.slot, 0); this.pose.walk.mv.needsUpdate = true; this.setPose(c, c.greet ? 'sit' : r() < 0.6 ? 'sit' : 'loaf'); c.t = c.greet ? 20 + r() * 20 : 6 + r() * 30; continue; }
        const want = Math.atan2(dx, dz); let da = want - c.ry; da = Math.atan2(Math.sin(da), Math.cos(da)); c.ry += Math.max(-2.5 * dt, Math.min(2.5 * dt, da));
        const st = Math.min(d, c.sp * dt * Math.max(0, Math.cos(da))); const nx = c.x + Math.sin(c.ry) * st, nz = c.z + Math.cos(c.ry) * st;
        if (pip(this.areas[c.area].P, nx, nz)) { c.x = nx; c.z = nz; c.y = H(c.x, c.z); } else c.t = -30;
        this.place(c); continue;
      }
      if (c.t > 0 || c.up) continue;
      // decide: wander (or come and say hello), lie down, sleep
      const q = r();
      if (greet && c.area === 0 && greeters < 9 && q < 0.5 && Math.hypot(c.x - greet.x, c.z - greet.z) < 40) {
        // the fence point nearest you, just inside
        const t = this.fenceNear(greet.x, greet.z); if (t) { c.tx = t[0] + (r() - 0.5) * 3; c.tz = t[1] + (r() - 0.5) * 3; if (pip(this.L.main, c.tx, c.tz)) { if (!c.greet) { c.greet = true; greeters++; } this.startWalk(c); continue; } }
      }
      if (c.greet) { c.greet = false; greeters--; }
      if (q < 0.45 && this.pose.walk.free.length) { const s = this.pickIn(this.areas[c.area].P, c.x, c.z, 9); if (s) { [c.tx, c.tz] = s; this.startWalk(c); continue; } }
      this.setPose(c, q < 0.7 ? 'loaf' : q < 0.9 ? 'sleep' : 'sit'); c.t = 10 + r() * 40;
    }
    this.flush();
  }
  startWalk(c) { if (this.setPose(c, 'walk')) { this.pose.walk.mv.setX(c.slot, 1); this.pose.walk.mv.needsUpdate = true; c.t = 0; } }
  pickIn(P, x, z, R) { for (let k = 0; k < 12; k++) { const a = Math.random() * 6.28, d = 2 + Math.random() * R, tx = x + Math.sin(a) * d, tz = z + Math.cos(a) * d; if (pip(P, tx, tz) && !this.hitsSolid(tx, tz, 0.3)) return [tx, tz]; } return null; }
  fenceNear(x, z) {
    const P = this.L.main; let best = null, bd = 1e9;
    for (let i = 0; i < P.length; i++) { const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length], vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz))), px = ax + vx * t, pz = az + vz * t, d = Math.hypot(px - x, pz - z);
      if (d < bd) { bd = d; const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cz = P.reduce((s, p) => s + p[1], 0) / P.length, k = 1.2 / Math.max(1, Math.hypot(cx - px, cz - pz)); best = [px + (cx - px) * k, pz + (cz - pz) * k]; } }
    return best;
  }
  update(dt, focus) {
    if (!this.L) return;
    const [cx, cz] = this.L.center, d = Math.hypot(cx - focus.x, cz - focus.z), k = this.w.regionAt(cx, cz, 3000);
    if (!k || !this.w.regions[k]) return;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.5;
      if (!this.near && d < NEAR) { this.near = this.build(); this.group.add(this.near); }
      else if (this.near && d > FAR) this.drop();
    }
    if (!this.near) return;
    const cp = this.w.camera.position, show = Math.hypot(cp.x - cx, cp.z - cz) < SHOW;
    if (show !== this.shown) { this.shown = show; for (const P of Object.values(this.pose)) P.coat.visible = P.white.visible = show; }
    if (!show) return;
    this.time += dt; this.U.value = this.time;
    this.tickCats(Math.min(dt, 0.1), focus);
    // meows when you're close
    this.meowT -= dt;
    if (this.meowT <= 0) {
      this.meowT = 1.5 + Math.random() * 5;
      let best = 1e9; for (const c of this.cats) { const e = Math.hypot(c.x - focus.x, c.z - focus.z); if (e < best) best = e; }
      const a = this.w.audio; if (best < 30 && a && a.meow) a.meow(Math.max(0.05, 0.4 * (1 - best / 30)), 0.85 + Math.random() * 0.4);
    }
  }
  drop() {
    const g = this.near; if (!g) return; this.group.remove(g);
    g.traverse((m) => { if (m.userData.disposeTex) m.userData.disposeTex.dispose(); if (m.material && m.material !== PROP_MAT) for (const x of [].concat(m.material)) { if (x.map && x.map !== WIRE) x.map.dispose(); x.dispose(); } if (m.geometry) m.geometry.dispose(); });
    this.near = null; this.solids = []; this.cats = []; this.pose = {}; this.shown = undefined;
  }
  // trees and street furniture keep off the compound
  blocks(x, z) {
    const L = this.L; if (!L) return false;
    const [cx, cz] = L.center; if (Math.abs(cx - x) > 200 || Math.abs(cz - z) > 200) return false;
    if (pip(L.main, x, z) || pip(L.garden, x, z) || pip(L.parking, x, z) || pip(L.yard, x, z) || L.runs.some((P) => pip(P, x, z))) return true;
    for (let i = 0; i + 1 < L.loop.length; i++) { const [ax, az] = L.loop[i], [bx, bz] = L.loop[i + 1], vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz))); if (Math.hypot(ax + vx * t - x, az + vz * t - z) < 5) return true; }
    for (const b of L.huts) if (Math.hypot(b.x - x, b.z - z) < Math.max(b.w, b.d) / 2 + 2) return true;
    return false;
  }
  collide(x, z, r, y) {
    if (!this.near || !this.solids.length) return null;
    const [cx, cz] = this.L.center; if (Math.abs(cx - x) > 150 || Math.abs(cz - z) > 150) return null;
    let best = null;
    for (const b of this.solids) {
      if (y !== undefined && y > b.top + 0.3) continue;
      const dx = x - b.x, dz = z - b.z, u = dx * b.c - dz * b.s, v = dx * b.s + dz * b.c, pu = b.hw + r - Math.abs(u), pv = b.hd + r - Math.abs(v);
      if (pu <= 0 || pv <= 0) continue;
      const depth = Math.min(pu, pv); if (best && depth <= best.depth) continue;
      const [nu, nv] = pu < pv ? [Math.sign(u) || 1, 0] : [0, Math.sign(v) || 1];
      best = { nx: nu * b.c + nv * b.s, nz: -nu * b.s + nv * b.c, depth, top: b.top };
    }
    return best;
  }
  // visitors and a volunteer among the cats, ten to three
  populate(P, focus, rnd) {
    const L = this.L; if (!L) return;
    const [cx, cz] = L.center, d = Math.hypot(cx - focus.x, cz - focus.z), key = 'cats', H = this.w.heights;
    if (d < 500 && !P.spots.has(key)) {
      const hr = this.w.sky.hour, open = hr > 10 && hr < 15, ppl = [], xs = L.main.map((p) => p[0]), zs = L.main.map((p) => p[1]);
      const inside = (x, z) => pip(L.main, x, z) && !this.hitsSolid(x, z, 0.5);
      for (let n = 0, k = 0; n < (open ? 9 : 1) && k < 300; k++) {
        const x = Math.min(...xs) + rnd() * (Math.max(...xs) - Math.min(...xs)), z = Math.min(...zs) + rnd() * (Math.max(...zs) - Math.min(...zs)); if (!inside(x, z)) continue;
        const q = P.add(x, z, H.h(x, z), rnd() < 0.6 ? 'walk' : 'stand'); q.sp = 0.35 + rnd() * 0.3; q.bound = inside;
        if (n === 0) { q.shirt = new THREE.Color('#2d6a4f'); q.pants = new THREE.Color('#3a3f4a'); }   // the volunteer in the sanctuary's green
        ppl.push(q); n++;
      }
      P.spots.set(key, ppl); const mine = new Set(ppl); P.list = ppl.concat(P.list.filter((q) => !mine.has(q)));
    } else if (d > 650 && P.spots.has(key)) { for (const q of P.spots.get(key)) q.dead = true; P.spots.delete(key); }
  }
}
