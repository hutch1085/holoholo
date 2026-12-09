// Waikīkī's beach the way people remember it, seen from the first chapter's boat ride: Ocean Safety towers up on their
// legs, the surfboard racks by the Duke statue at Kūhiō Beach, beach-boy canoes pulled up on the sand and a couple out
// paddling, sunset catamarans beached in front of the hotels, rows of umbrellas (the Royal Hawaiian's pink stripes),
// and the tiki torches along the beach walk that are lit as the sun goes down. Built within 2.5 km, dropped past 3.2 km.
// Everything is placed from the coastline itself: a point along the shore, then metres up the sand from the waterline.
import * as THREE from 'three';
import { VB, PROP_MAT, S, lifeguardTower, decalMaterial } from './props.js';
import { lonLatToWorld, mulberry, disposeDeep } from '../core.js';
import { makeCatamaran } from '../vehicles/craft.js';
import { makeOutrigger } from '../vehicles/models.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const NEAR = 2500, FAR = 3200, CENTER = [-157.8300, 21.2760];
const TOWERS = [[-157.8393, 21.2820], [-157.8345, 21.2797], [-157.8297, 21.2772], [-157.8262, 21.2743], [-157.8235, 21.2718], [-157.8228, 21.2689], [-157.8213, 21.2640]];
// umbrella rows: from, to (along the shore), canopy colours, rows
const UMBRELLAS = [[[-157.8302, 21.2778], [-157.8285, 21.2771], ['#f4a6c0', '#ffffff'], 2],    // the Royal Hawaiian's pink and white
  [[-157.8277, 21.2766], [-157.8268, 21.2760], ['#1f5fa8', '#ffffff'], 2],
  [[-157.8319, 21.2785], [-157.8305, 21.2779], ['#f2a33a', '#fff4e0'], 2],
  [[-157.8399, 21.2827], [-157.8381, 21.2819], ['#ffd23f', '#ffffff'], 2]];
const TORCHES = [[[-157.8262, 21.2751], [-157.8223, 21.2714], 34, 16], [[-157.8300, 21.2778], [-157.8268, 21.2762], 22, 15]];   // from, to, metres up the sand, spacing
const RACKS = [[-157.8256, 21.2752], [-157.8250, 21.2747]];
const CANOES = [[-157.8270, 21.2756], 5];       // beach-boy canoes on the sand: start, how many (4.5 m apart)
const CATS = [[-157.8289, 21.2771], [-157.8274, 21.2763]];
// out on the water along the boat's way from the Ala Wai channel past Canoes to Diamond Head: canoes paddling,
// stand-up paddlers, and the sunset catamarans under sail
const PADDLE = [[[-157.8395, 21.2790], [-157.8285, 21.2735]], [[-157.8250, 21.2712], [-157.8345, 21.2762]]];
const SUPS = [[[-157.8330, 21.2768], [-157.8290, 21.2748]], [[-157.8240, 21.2722], [-157.8215, 21.2690]], [[-157.8375, 21.2790], [-157.8340, 21.2778]]];
const SAILS = [[[-157.8440, 21.2760], [-157.8140, 21.2560]], [[-157.8160, 21.2580], [-157.8420, 21.2740]]];
// one mesh out of a model built from many (a canoe with six paddlers, a catamaran with its sails): one draw call
function bake(o, side = THREE.FrontSide) {
  o.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(o.matrixWorld).invert(), parts = [], m = new THREE.Matrix4(), c = new THREE.Color();
  o.traverse(k => {
    if (!k.isMesh || !k.geometry) return;
    let g = k.geometry.index ? k.geometry.toNonIndexed() : k.geometry.clone(); m.multiplyMatrices(inv, k.matrixWorld); g.applyMatrix4(m);
    const n = g.attributes.position.count, mat = Array.isArray(k.material) ? k.material[0] : k.material; c.copy(mat && mat.color ? mat.color : c.set('#ffffff'));
    const vc = g.attributes.color, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r * (vc ? vc.getX(i) : 1); col[i * 3 + 1] = c.g * (vc ? vc.getY(i) : 1); col[i * 3 + 2] = c.b * (vc ? vc.getZ(i) : 1); }
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a);
    if (!g.attributes.normal) g.computeVertexNormals();
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); parts.push(g);
  });
  const geo = mergeGeometries(parts); parts.forEach(p => p.dispose());
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side }));
}
// a stand-up paddler, or (riding: true) a surfer up on a wave, as one small mesh
function rider(shirt, board, riding) {
  const g = new THREE.Group(), L = (c) => new THREE.MeshLambertMaterial({ color: c });
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 6), L(board)); b.scale.set(riding ? 0.55 : 0.75, 0.08, riding ? 2.4 : 3.2); g.add(b);
  // a surfer stands side-on: feet apart along the board, knees bent, arms out fore and aft; a paddler stands facing ahead
  const body = new THREE.Mesh(new THREE.BoxGeometry(riding ? 0.25 : 0.4, 0.6, riding ? 0.4 : 0.25), L(shirt)); body.position.set(riding ? 0.08 : 0, riding ? 1.0 : 1.2, 0); body.rotation.z = riding ? 0.3 : 0; g.add(body);
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.2, riding ? 0.6 : 0.75, riding ? 0.7 : 0.3), L('#2b2d42')); legs.position.set(0, riding ? 0.38 : 0.45, 0); g.add(legs);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), L('#c68642')); head.position.set(riding ? 0.2 : 0, riding ? 1.42 : 1.65, 0); g.add(head);
  if (riding) { const arms = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.6), L('#c68642')); arms.position.set(0.1, 1.18, 0); arms.rotation.x = 0.25; g.add(arms); }
  else { const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.0, 4), L('#333333')); pad.position.set(0.32, 1.1, 0.2); pad.rotation.x = 0.35; g.add(pad); }
  return bake(g);
}
// surf breaks: a beach point to measure from, metres offshore, how wide the peak breaks
const BREAKS = [[[-157.8268, 21.2752], 170, 90], [[-157.8240, 21.2712], 210, 80], [[-157.8340, 21.2788], 520, 120], [[-157.8392, 21.2818], 640, 110]];
// a beach-goer as a cut-out: red = swimsuit / shirt, green = skin, black = hair, alpha = the figure
const _SC = new THREE.Color();
function figureTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#00ff00'; x.beginPath(); x.arc(32, 7.5, 5, 0, 7); x.fill();                 // head
  x.fillRect(21, 15, 4, 18); x.fillRect(39, 15, 4, 18);                                        // arms
  x.fillRect(27, 40, 4, 24); x.fillRect(33, 40, 4, 24);                                        // legs
  x.fillStyle = '#ff0000'; x.fillRect(25, 14, 14, 18); x.fillRect(26, 32, 12, 9);             // top, shorts
  x.fillStyle = '#000000'; x.beginPath(); x.arc(32, 6, 5, Math.PI, 0); x.fill();              // hair
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}
function foamTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'), r = mulberry(7);
  for (let i = 0; i < 900; i++) { const px = r() * 256, py = 10 + r() * 44, w = 6 + r() * 30, a = 0.25 + r() * 0.6, e = Math.min(1, Math.min(px, 256 - px) / 40); x.fillStyle = `rgba(255,255,255,${(a * e).toFixed(3)})`; x.beginPath(); x.ellipse(px, py, w, 1.5 + r() * 3, 0, 0, 6.283); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const CANOE_COL = ['#d62828', '#f2c230', '#2a9d8f', '#1d3557', '#e76f51', '#3a5a40'];
const BOARD_COL = ['#f4f1de', '#e63946', '#ffd166', '#06d6a0', '#118ab2', '#ff9f1c', '#f15bb5', '#9b5de5', '#fefae0', '#00bbf9', '#ef476f', '#8ac926'];

function flameTex() {
  // square, for a point sprite: the flame in the middle half of it
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d'); x.translate(16, 0);
  const g = x.createRadialGradient(16, 44, 1, 16, 40, 30); g.addColorStop(0, 'rgba(255,250,220,1)'); g.addColorStop(0.25, 'rgba(255,200,90,0.95)'); g.addColorStop(0.6, 'rgba(255,110,30,0.5)'); g.addColorStop(1, 'rgba(255,60,0,0)');
  x.fillStyle = g; x.beginPath(); x.moveTo(16, 2); x.quadraticCurveTo(30, 34, 24, 56); x.quadraticCurveTo(16, 64, 8, 56); x.quadraticCurveTo(2, 34, 16, 2); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Waikiki {
  constructor(world) {
    this.w = world; this.group = new THREE.Group(); this.group.name = 'waikiki';
    this.c = lonLatToWorld(CENTER[0], CENTER[1]); this.built = null; this.t = 0; this.solids = [];
  }
  // the waterline nearest a shore point, and the seaward normal there (from the 9 m coastline mask)
  shore(lon, lat) {
    const H = this.w.heights, [x, z] = lonLatToWorld(lon, lat);
    let sx = 0, sz = 0;
    for (let k = 0; k < 32; k++) { const a = k / 32 * Math.PI * 2, ca = Math.sin(a), cb = Math.cos(a); for (const r of [50, 100, 160]) if (H.land(x + ca * r, z + cb * r) === 0) { sx += ca; sz += cb; } }
    const L = Math.hypot(sx, sz); if (L < 1e-6) return null; const nx = sx / L, nz = sz / L;
    for (let t = -220; t <= 220; t += 1.5) { const px = x + nx * t, pz = z + nz * t; if (H.land(px, pz) === 0) return { x: px - nx * 1.5, z: pz - nz * 1.5, nx, nz }; }
    return null;
  }
  // a point on the beach itself, fraction f of the way from the Hilton to Kapiʻolani Park, following the shore (the tower
  // line) rather than the straight chord, which runs hundreds of metres out to sea where the beach bows in
  beachAt(f) {
    if (!this._bl) { let L = 0; this._bl = TOWERS.map((p, i) => (L += i ? Math.hypot((p[0] - TOWERS[i - 1][0]) * 0.932, p[1] - TOWERS[i - 1][1]) : 0)); }
    const C = this._bl, t = Math.max(0, Math.min(1, f)) * C[C.length - 1];
    let i = 1; while (i < C.length - 1 && C[i] < t) i++;
    const k = (t - C[i - 1]) / Math.max(1e-9, C[i] - C[i - 1]), a = TOWERS[i - 1], b = TOWERS[i];
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  }
  // a spot d metres up the sand from the waterline, along the shore line from a to b at fraction f
  along(a, b, f, d) {
    const s = this.shore(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f); if (!s) return null;
    const x = s.x - s.nx * d, z = s.z - s.nz * d, H = this.w.heights, B = this.w.buildings;
    if (H.land(x, z) !== 1 || (B && B.collide(x, z, 1.2, H.h(x, z) + 1.5, true)) || this.w.onPavement(x, z, 1.2)) return null;   // (Kalākaua runs right along Kūhiō Beach)
    return { x, z, y: H.h(x, z), ry: Math.atan2(s.nx, s.nz), nx: s.nx, nz: s.nz };   // ry: facing the sea
  }
  build() {
    const vb = new VB(), H = this.w.heights, r = mulberry(1959), g = new THREE.Group(), flames = [], solids = [];
    // Ocean Safety towers: the same yellow tower as every other guarded beach in the game (a cabin on braced legs looking
    // out to sea, the ramp, the rescue board and can, LIFEGUARD across the front)
    for (const [lo, la] of TOWERS) {
      let p = null; for (const d of [16, 12, 20, 9]) if ((p = this.along([lo, la], [lo, la], 0, d))) break;
      if (!p) continue;
      vb.push(p.x, p.y, p.z, p.ry); lifeguardTower(vb); vb.pop(); solids.push([p.x, p.z, 2.2]);
    }
    // umbrellas and loungers in rows facing the sea
    for (const [a, b, cols, rows] of UMBRELLAS) {
      const n = 8;
      for (let i = 0; i < n; i++) for (let row = 0; row < rows; row++) {
        const p = this.along(a, b, (i + 0.5) / n, 13 + row * 6.5 + (r() - 0.5) * 1.5); if (!p) continue;
        vb.push(p.x, p.y, p.z, p.ry + (r() - 0.5) * 0.3);
        vb.cyl(0.03, 0.035, 2.4, 0, 1.2, 0, S('metal', '#e8e8e8'), 5);
        for (let k = 0; k < 8; k++) vb.geo(new THREE.ConeGeometry(1.25, 0.45, 2, 1, true, k * Math.PI / 4, Math.PI / 4), S('canvas', cols[k % 2]), new THREE.Matrix4().makeTranslation(0, 2.35, 0));
        for (const s of [-0.7, 0.7]) { vb.slab([s, 0.32, -0.9], [s, 0.32, 0.55], 0.62, 0.06, S('canvas', '#ffffff')); vb.slab([s, 0.34, -0.95], [s, 0.75, -1.35], 0.62, 0.06, S('canvas', '#ffffff')); }
        vb.pop();
      }
    }
    // surfboard racks by the Duke statue
    for (const [lo, la] of RACKS) {
      const p = this.along([lo, la], [lo, la], 0, 42); if (!p) continue;
      vb.push(p.x, p.y, p.z, p.ry + Math.PI / 2);
      for (const x of [-4.2, 4.2]) vb.box(0.12, 2.4, 0.9, x, 1.2, 0, S('metal', '#9aa3a8'));
      vb.box(8.5, 0.1, 0.12, 0, 0.5, -0.4, S('metal', '#9aa3a8')); vb.box(8.5, 0.1, 0.12, 0, 0.5, 0.4, S('metal', '#9aa3a8')); vb.box(8.5, 0.1, 0.12, 0, 2.3, 0, S('metal', '#9aa3a8'));
      for (let k = 0; k < 24; k++) { const L = 2.4 + r() * 0.8; vb.ball(0.5, -4 + k * 0.35, 0.15 + L / 2, 0, S('paint', BOARD_COL[Math.floor(r() * BOARD_COL.length)]), 0.07, L, 0.55, 6, 8); }
      vb.pop(); solids.push([p.x, p.z, 4.5]);
    }
    // beach-boy canoes pulled up on the sand, bows to the sea
    { const [[lo, la], n] = CANOES; const s0 = this.shore(lo, la);
      if (s0) for (let i = 0; i < n; i++) {
        const tx = -s0.nz, tz = s0.nx, ox = s0.x + tx * (i - (n - 1) / 2) * 4.5 - s0.nx * 9, oz = s0.z + tz * (i - (n - 1) / 2) * 4.5 - s0.nz * 9;
        if (H.land(ox, oz) !== 1) continue;
        vb.push(ox, H.h(ox, oz), oz, Math.atan2(s0.nx, s0.nz) + (r() - 0.5) * 0.12);
        const c = S('paint', CANOE_COL[(i * 3) % CANOE_COL.length]);
        vb.box(0.62, 0.55, 11.5, 0, 0.32, 0, c); vb.cone(0.31, 1.2, 0, 0.32, 6.3, c, 4, Math.PI / 2); vb.cone(0.31, 1.0, 0, 0.32, -6.2, c, 4, -Math.PI / 2);
        vb.box(0.66, 0.08, 11.6, 0, 0.62, 0, S('wood', '#6b4a2b'));                                          // gunwale
        vb.box(0.26, 0.24, 6.2, -2.4, 0.14, 0.4, S('paint', '#efe6d2'));                                       // ama
        for (const z of [2.4, -1.6]) vb.rod([0, 0.66, z], [-2.4, 0.3, z + 0.2], 0.05, S('wood', '#8a6a45'), 4);   // ʻiako
        vb.pop();
      }
    }
    const mesh = new THREE.Mesh(vb.build(), PROP_MAT); mesh.receiveShadow = true; g.add(mesh);
    if (vb.D.length) { const dm = new THREE.Mesh(vb.buildDecals(), decalMaterial()); dm.userData.noShadow = true; g.add(dm); }   // LIFEGUARD lettering
    // catamarans beached in front of the hotels
    for (const [lo, la] of CATS) {
      const s0 = this.shore(lo, la); if (!s0) continue; const o = bake(makeCatamaran(), THREE.DoubleSide); const x = s0.x - s0.nx * 2, z = s0.z - s0.nz * 2;
      o.position.set(x, Math.max(0.2, H.h(x, z)) - 0.15, z); o.rotation.y = Math.atan2(s0.nx, s0.nz); g.add(o); solids.push([x, z, 4]);
    }
    // torches: a bamboo pole each; the flames are camera-facing sprites lit at sunset
    for (const [a, b, d, sp] of TORCHES) {
      const A = lonLatToWorld(a[0], a[1]), Bw = lonLatToWorld(b[0], b[1]), n = Math.max(2, Math.round(Math.hypot(Bw[0] - A[0], Bw[1] - A[1]) / sp));
      for (let i = 0; i <= n; i++) {
        const p = this.along(a, b, i / n, d); if (!p) continue;
        flames.push([p.x, p.y + 2.55, p.z, r() * 6.28]);
      }
    }
    if (flames.length) {
      const tv = new VB(); for (const [x, y, z] of flames) { tv.push(x, y - 2.55, z, 0); tv.cyl(0.05, 0.065, 2.4, 0, 1.2, 0, S('wood', '#8a6a45'), 5); tv.cyl(0.11, 0.08, 0.32, 0, 2.42, 0, S('metal', '#3a3a38'), 6); tv.pop(); }
      g.add(new THREE.Mesh(tv.build(), PROP_MAT));
      const P = new Float32Array(flames.length * 3); flames.forEach(([x, y, z], i) => P.set([x, y + 0.47, z], i * 3));
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(P, 3));
      const mat = new THREE.PointsMaterial({ map: flameTex(), size: 1.0, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: true });
      g.add(new THREE.Points(pg, mat)); this.flames = true; this.flameMat = mat;
    }
    // two canoes out paddling
    const line = (a, b, o, sp, u) => { const A = lonLatToWorld(a[0], a[1]), B = lonLatToWorld(b[0], b[1]); g.add(o); return { o, A, B, u, sp, L: Math.hypot(B[0] - A[0], B[1] - A[1]) }; };
    this.paddlers = PADDLE.map(([a, b], i) => line(a, b, bake(makeOutrigger(CANOE_COL[i * 2])), 2.6, i * 0.45));
    for (const [i, [a, b]] of SUPS.entries()) this.paddlers.push(line(a, b, rider(['#ff70a6', '#ffd166', '#06d6a0'][i], ['#ffffff', '#ef476f', '#118ab2'][i], false), 1.1, i * 0.3));
    for (const [i, [a, b]] of SAILS.entries()) { const o = bake(makeCatamaran(), THREE.DoubleSide); this.paddlers.push(line(a, b, o, 4.2, i * 0.5)); }
    // breaking waves: white water that peels toward the beach and fades, a new set every few seconds at each break
    const fm = new THREE.MeshBasicMaterial({ map: foamTex(), transparent: true, depthWrite: false, opacity: 0, fog: true, side: THREE.DoubleSide });
    this.waves = [];
    for (const [bi, [[lo, la], off, wid]] of BREAKS.entries()) {
      const s = this.shore(lo, la); if (!s) continue;
      for (let k = 0; k < 3; k++) {
        const geo = new THREE.PlaneGeometry(wid, 9, 12, 1); geo.rotateX(-Math.PI / 2);
        const P = geo.attributes.position; for (let i = 0; i < P.count; i++) { const u = P.getX(i) / wid; P.setZ(i, P.getZ(i) + 7 * u * u * 4); }   // the line curves back at its ends
        const m = new THREE.Mesh(geo, fm.clone()); m.rotation.y = Math.atan2(s.nx, s.nz); m.renderOrder = 1;
        g.add(m); this.waves.push({ m, s, off, t: -k * 4.5 - r() * 2, life: 13, b: bi });
      }
    }
    // surfers up and riding: one on the freshest wave at each break
    this.riders = BREAKS.map((_, i) => { const o = rider(['#e63946', '#118ab2', '#ffd166', '#ffffff'][i % 4], ['#f4f1de', '#ff9f1c', '#00bbf9', '#f15bb5'][i % 4], true); o.visible = false; g.add(o); return o; });
    // the crowd as seen from the water and from up the beach: a few hundred small figures on the sand, one draw call.
    // Each fades out closer than ~45-75 m, where the real, moving beach-goers are; all go home after dark.
    {
      const sh = [], K = 72; for (let k = 0; k < K; k++) { const at = this.beachAt(0.12 + 0.68 * k / (K - 1)); sh.push(this.shore(at[0], at[1])); }
      const SHIRT = ['#e63946', '#ff70a6', '#ffd166', '#06d6a0', '#118ab2', '#073b4c', '#f4f1de', '#ff9f1c', '#8338ec', '#2a9d8f', '#ffffff', '#264653', '#e76f51', '#90be6d'];
      const SKIN = ['#8d5524', '#c68642', '#e0ac69', '#f1c27d', '#ffdbac', '#a0522d'];
      const pos = [], bc = [], sc = [], rn = [], B = this.w.buildings, c = new THREE.Color();
      for (let tries = 0; rn.length < 300 && tries < 2400; tries++) {
        const u = r(), k = Math.min(K - 1, Math.floor((u < 0.75 ? 0.18 + r() * 0.6 : r()) * K)), s = sh[k]; if (!s) continue;
        const up = 2.5 + r() * 24, side = (r() - 0.5) * 2 * 22, x = s.x - s.nx * up - s.nz * side, z = s.z - s.nz * up + s.nx * side;
        if (H.land(x, z) !== 1 || (B && B.collide(x, z, 0.8, H.h(x, z) + 1.2, true)) || solids.some(([sx, sz, sr]) => Math.hypot(x - sx, z - sz) < sr + 0.6) || this.w.onPavement(x, z, 0.8)) continue;
        const y = H.h(x, z); if (y > 4.5) continue;
        pos.push(x, y + 0.9, z); c.set(SHIRT[Math.floor(r() * SHIRT.length)]); bc.push(c.r, c.g, c.b); c.set(SKIN[Math.floor(r() * SKIN.length)]); sc.push(c.r, c.g, c.b); rn.push(r());
      }
      if (rn.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aBody', new THREE.Float32BufferAttribute(bc, 3));
        geo.setAttribute('aSkin', new THREE.Float32BufferAttribute(sc, 3)); geo.setAttribute('aRnd', new THREE.Float32BufferAttribute(rn, 1));
        this.crowdU = { map: { value: figureTex() }, uScale: { value: 400 }, uLight: { value: new THREE.Color(1, 1, 1) }, uDay: { value: 1 } };
        const mat = new THREE.ShaderMaterial({
          uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]), fog: true,
          vertexShader: `attribute vec3 aBody; attribute vec3 aSkin; attribute float aRnd; uniform float uScale; uniform float uDay;
            varying vec3 vBody; varying vec3 vSkin; varying float vKeep;
            #include <common>
            #include <fog_pars_vertex>
            #include <logdepthbuf_pars_vertex>
            void main() {
              vBody = aBody; vSkin = aSkin;
              vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
              float d = -mvPosition.z;
              vKeep = step(aRnd, smoothstep(45.0, 75.0, d)) * step(aRnd, uDay);
              gl_PointSize = vKeep > 0.5 ? uScale * 1.9 / max(d, 1.0) : 0.0;
              gl_Position = projectionMatrix * mvPosition;
              #include <logdepthbuf_vertex>
              #include <fog_vertex>
            }`,
          fragmentShader: `uniform sampler2D map; uniform vec3 uLight; varying vec3 vBody; varying vec3 vSkin; varying float vKeep;
            #include <common>
            #include <fog_pars_fragment>
            #include <logdepthbuf_pars_fragment>
            void main() {
              #include <logdepthbuf_fragment>
              if (vKeep < 0.5) discard;
              vec4 t = texture2D(map, vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y));
              if (t.a < 0.5) discard;
              vec3 col = (vBody * t.r + vSkin * t.g + vec3(0.03) * (1.0 - t.r - t.g)) / max(t.r + t.g + (1.0 - t.r - t.g), 1e-3);
              gl_FragColor = vec4(col * uLight, 1.0);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
              #include <fog_fragment>
            }`,
        });
        Object.assign(mat.uniforms, this.crowdU);
        const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; g.add(pts);
      }
    }
    this.solids = solids;
    return g;
  }
  update(dt, focus) {
    this.t += dt;
    const d = Math.hypot(this.c[0] - focus.x, this.c[1] - focus.z);
    if (!this.built && d < NEAR && this.w.regions.oahu) { this.built = this.build(); this.group.add(this.built); }
    else if (this.built && d > FAR) { this.group.remove(this.built); disposeDeep(this.built); this.built = null; this.flames = null; this.flameMat = null; this.paddlers = null; this.riders = null; this.crowdU = null; this.solids = []; return; }
    if (!this.built) return;
    // torches: lit from just before sunset to just after sunrise, a flicker each
    const sky = this.w.sky, h = sky.hour, lit = h > sky.sunset - 0.4 || h < sky.sunrise + 0.3 ? 1 : 0;
    if (this.crowdU) {   // the distant crowd: lit like everything else, thinning out after sunset, gone at night
      const R = this.w.renderer, cam = this.w.camera, L = this.crowdU.uLight.value;
      this.crowdU.uScale.value = R.domElement.height * cam.projectionMatrix.elements[5] / 2;
      L.copy(sky.hemi.color).multiplyScalar(sky.hemi.intensity / Math.PI).add(_SC.copy(sky.sun.color).multiplyScalar(sky.sun.intensity * 0.5 / Math.PI));
      this.crowdU.uDay.value = THREE.MathUtils.clamp((sky.sunset + 0.6 - h) / 1.2, 0, 1) * (h > sky.sunrise + 0.5 ? 1 : 0);
    }
    if (this.flameMat) {
      this.flameMat.opacity += ((lit ? 0.95 : 0) - this.flameMat.opacity) * Math.min(1, dt * 0.8);
      const now = performance.now() * 0.001;
      if (this.flameMat.opacity > 0.01) this.flameMat.size = 1.0 * (0.92 + 0.07 * Math.sin(now * 9) + 0.04 * Math.sin(now * 23));
    }
    // waves: each runs ~13 s from its break toward the beach, white at first, then thinning out
    if (this.waves) for (const w of this.waves) {
      w.t += dt; if (w.t > w.life) w.t -= w.life + 2 + Math.random() * 3;
      const k = Math.max(0, w.t) / w.life, a = w.t < 0 ? 0 : k < 0.08 ? k / 0.08 : Math.pow(1 - (k - 0.08) / 0.92, 1.4);
      const dist = w.off - k * Math.min(w.off * 0.55, 90), lat = (w.m.id % 5 - 2) * 14;
      w.m.position.set(w.s.x + w.s.nx * dist - w.s.nz * lat, 0.28, w.s.z + w.s.nz * dist + w.s.nx * lat); w.m.material.opacity = 0.85 * a; w.m.scale.set(1, 1, 0.6 + k * 1.4);
      w.k = w.t < 0 ? -1 : k;
    }
    if (this.riders) this.riders.forEach((o, i) => {
      let best = null; for (const w of this.waves) if (w.b === i && w.k >= 0 && w.k < 0.55 && (!best || w.k < best.k)) best = w;
      o.visible = !!best; if (!best) return;
      const side = ((best.m.id * 7) % 3 - 1) * 18 + best.k * 40, p = best.m.position;   // riding down the line as it peels
      o.position.set(p.x - best.s.nz * side - best.s.nx * 2, 0.35, p.z + best.s.nx * side - best.s.nz * 2); o.rotation.y = Math.atan2(-best.s.nz, best.s.nx);
    });
    // the paddlers: back and forth along their lines, paddles in time
    if (this.paddlers) {
      const now = performance.now() * 0.001;
      for (const p of this.paddlers) {
        p.u = (p.u + dt * p.sp / p.L) % 2; const k = p.u < 1 ? p.u : 2 - p.u, dir = p.u < 1 ? 1 : -1;
        const x = p.A[0] + (p.B[0] - p.A[0]) * k, z = p.A[1] + (p.B[1] - p.A[1]) * k;
        p.o.position.set(x, 0.05 + Math.sin(now * 1.3) * 0.05, z); p.o.rotation.y = Math.atan2((p.B[0] - p.A[0]) * dir, (p.B[1] - p.A[1]) * dir);
      }
    }
  }
  // the beach crowd: sunbathers up the sand, people at the water's edge looking out, waders in the shallows, a few walking
  // the shoreline. Added to the people system near Waikīkī and drawn before the town's walkers.
  populate(P, focus, rnd) {
    if (!this.built) return;
    const d = Math.hypot(this.c[0] - focus.x, this.c[1] - focus.z), key = 'waikiki';
    if (d < 2200 && !P.spots.has(key)) {
      const ppl = [], H = this.w.heights, n = Math.min(110, Math.round((P.limit || 130) * 0.7));
      let tries = 0;
      while (ppl.length < n && tries++ < n * 4) {
        const f = rnd() < 0.6 ? 0.22 + rnd() * 0.44 : rnd(), m = rnd(), at = this.beachAt(f);   // thickest from the Sheraton to Kūhiō, where the boat goes by
        if (m < 0.16) {   // wading
          const s = this.shore(at[0], at[1]); if (!s) continue;
          const t = 3 + rnd() * 13, x = s.x + s.nx * t, z = s.z + s.nz * t; if (H.land(x, z) !== 0) continue;
          const q = P.add(x, z, -0.55 - t * 0.03, 'stand'); q.yaw = Math.atan2(-s.nx, -s.nz) + (rnd() - 0.5) * 1.5; ppl.push(q); continue;
        }
        const up = m < 0.55 ? 8 + rnd() * 18 : m < 0.88 ? 2 + rnd() * 6 : 4 + rnd() * 8, p = this.along(at, at, 0, up); if (!p) continue;
        if (this.collide(p.x, p.z, 1.2)) continue;
        const mode = m < 0.55 ? 'lie' : m < 0.88 ? (rnd() < 0.12 ? 'wave' : 'stand') : 'walk', q = P.add(p.x, p.z, p.y, mode);
        if (mode === 'stand' || mode === 'wave') q.yaw = p.ry + (rnd() - 0.5) * 0.8;
        if (mode === 'walk') { const s = rnd() < 0.5 ? 1 : -1; q.yaw = Math.atan2(-p.nz * s, p.nx * s); q.dirx = Math.sin(q.yaw); q.dirz = Math.cos(q.yaw); q.sp = 0.7 + rnd() * 0.4; const nx = p.nx, nz = p.nz; q.bound = (x, z) => H.land(x, z) === 1 && H.land(x + nx * 30, z + nz * 30) === 0 && H.land(x + nx * 3, z + nz * 3) === 1; }
        ppl.push(q);
      }
      P.spots.set(key, ppl);
      const mine = new Set(ppl); P.list = ppl.concat(P.list.filter(q => !mine.has(q)));
    } else if (d > 2800 && P.spots.has(key)) { for (const q of P.spots.get(key)) q.dead = true; P.spots.delete(key); }
  }
  // round footprints the bike shouldn't ride through (towers, racks, beached catamarans)
  collide(x, z, r = 0.6) {
    let best = null;
    for (const [sx, sz, sr] of this.solids) { const dx = x - sx, dz = z - sz, d = Math.hypot(dx, dz); if (d < sr + r && d > 1e-4 && (!best || sr + r - d > best.depth)) best = { nx: dx / d, nz: dz / d, depth: sr + r - d, top: 5 }; }
    return best;
  }
}
