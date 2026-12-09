// Lahaina at the end of 2026, three years after the August 2023 fire. The footprint data still had the town as it
// stood before (most of it machine-traced from older imagery); the lots the map's editors marked as cleared
// (data/lahaina.json) are now, house by house: rebuilt (about a third, fresh paint and new tin roofs — some 600 homes
// were back by the third anniversary), going up (about a fifth: bare timber frames — another 400 were under way), or
// still an empty lot. The commercial blocks and apartment buildings of Front Street aren't back yet. Front Street
// itself reopened on 1 August 2026 with new pavement, sidewalks and a seawall railing; the banyan in Courthouse Square
// came through and is leafing out again.
import * as THREE from 'three';
import { ENV } from './env.js';
import { shadowize } from './shadows.js';

const CELL = 160, NEAR = 900, FAR = 1100;
const hash = (x, z) => { const s = Math.sin(Math.round(x * 2) * 12.9898 + Math.round(z * 2) * 78.233) * 43758.5453; return s - Math.floor(s); };
const pip = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const zi = r[i + 1], zj = r[j + 1]; if ((zi > z) !== (zj > z) && x < r[j] + (r[i] - r[j]) * (z - zj) / (zi - zj)) c = !c; } return c; };

export class Lahaina {
  constructor(w) { this.w = w; this.group = new THREE.Group(); this.group.name = 'lahaina'; this.frames = new Map(); this.built = new Map(); this.t = 0; }
  async load() {
    const d = await fetch('data/lahaina.json').then(r => (r.ok ? r.json() : null)).catch(() => null); if (!d) return false;
    this.burn = d.burn.map(p => ({ rings: p, b: bbox(p[0]) })); this.front = d.front; this.banyan = d.banyan;
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const p of this.burn) { x0 = Math.min(x0, p.b[0]); z0 = Math.min(z0, p.b[1]); x1 = Math.max(x1, p.b[2]); z1 = Math.max(z1, p.b[3]); }
    this.b = [x0, z0, x1, z1];
    return true;
  }
  inBurn(x, z) {
    if (!this.b || x < this.b[0] || z < this.b[1] || x > this.b[2] || z > this.b[3]) return false;
    for (const p of this.burn) { const b = p.b; if (x < b[0] || z < b[1] || x > b[2] || z > b[3]) continue; if (pip(p.rings[0], x, z) && !p.rings.slice(1).some(h => pip(h, x, z))) return true; }
    return false;
  }
  // what became of a footprint: 0 untouched, 1 gone (an empty lot), 2 going up (a frame is drawn here), 3 rebuilt
  fate(x, z, area, box) {
    if (!this.inBurn(x, z)) return 0;
    if (!box || area > 450) return 1;   // shops, the old commercial blocks, apartment buildings: not back yet
    const u = hash(x, z);
    if (u < 0.34) return 3;
    if (u < 0.53) { this.addFrame(box); return 2; }
    return 1;
  }
  addFrame(f) {
    const k = Math.floor(f.cx / CELL) * 100003 + Math.floor(f.cz / CELL); let L = this.frames.get(k);
    if (!L) this.frames.set(k, L = []);
    if (!L.some(g => Math.abs(g.cx - f.cx) < 0.5 && Math.abs(g.cz - f.cz) < 0.5)) L.push(f);
  }
  update(dt, focus) {
    if (!this.b) return;
    this.t -= dt; if (this.t > 0) return; this.t = 0.7;
    const near = focus.x > this.b[0] - FAR && focus.x < this.b[2] + FAR && focus.z > this.b[1] - FAR && focus.z < this.b[3] + FAR;
    for (const [k, L] of this.frames) {
      const f0 = L[0], d = near ? Math.hypot(f0.cx - focus.x, f0.cz - focus.z) : Infinity, have = this.built.get(k);
      if (!have && d < NEAR) { const m = this.buildFrames(L); if (m) { this.group.add(m); this.built.set(k, m); } }
      else if (have && d > FAR) { this.group.remove(have); have.geometry.dispose(); this.built.delete(k); }
    }
    if (near && !this.rail && this.w.regions.maui) this.buildRail();
    if (near && !this.tree && this.banyan && this.w.regions.maui) { this.tree = shadowize(banyanTree(this.banyan, this.w.heights, this.w.veg)); this.group.add(this.tree); }
  }
  // timber frames on their slabs: studs, plates, a ridge and rafters, some walls already sheathed
  buildFrames(L) {
    const H = this.w.heights, P = [], N = [], C = [], I = [];
    const ox = L[0].cx, oz = L[0].cz;
    const LUM = new THREE.Color('#d9bc8c'), OSB = new THREE.Color('#c8a06a'), SLAB = new THREE.Color('#bdb8ad'), WRAP = new THREE.Color('#e9ecef');
    const box = (cx, cy, cz, hx, hy, hz, ux, uz, c) => {
      const vx = -uz, vz = ux, Q = (a, b, e) => [cx + ux * a * hx + vx * e * hz - ox, cy + b * hy, cz + uz * a * hx + vz * e * hz - oz];
      const faces = [[[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1], [0, 1, 0]], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1], [ux, 0, uz]], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-ux, 0, -uz]],
        [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], [vx, 0, vz]], [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1], [-vx, 0, -vz]]];
      for (const [a, b, cc, d, n] of faces) {
        const base = P.length / 3; for (const p of [a, b, cc, d]) { P.push(...Q(...p)); N.push(...n); C.push(c.r, c.g, c.b); }
        const A = Q(...a), B = Q(...b), D = Q(...cc), e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [D[0] - A[0], D[1] - A[1], D[2] - A[2]];
        const f = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2];
        if (f >= 0) I.push(base, base + 1, base + 2, base, base + 2, base + 3); else I.push(base, base + 2, base + 1, base, base + 3, base + 2);
      }
    };
    const beam = (p0, p1, t, c) => {   // a square timber from p0 to p1
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2], l = Math.hypot(dx, dy, dz) || 1, d = [dx / l, dy / l, dz / l];
      let sx = d[2], sz = -d[0]; const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl;   // side: horizontal, across the beam
      const ux2 = -sz * d[1], uy2 = sz * d[0] - sx * d[2], uz2 = sx * d[1];               // up: side x dir
      const cr = (p, a, b) => [p[0] + sx * a * t + ux2 * b * t - ox, p[1] + uy2 * b * t, p[2] + sz * a * t + uz2 * b * t - oz];
      for (const [a0, b0, a1, b1] of [[1, 1, 1, -1], [-1, 1, 1, 1], [-1, -1, -1, 1], [1, -1, -1, -1]]) {
        const n = [sx * (a0 + a1) / 2 + ux2 * (b0 + b1) / 2, uy2 * (b0 + b1) / 2, sz * (a0 + a1) / 2 + uz2 * (b0 + b1) / 2];
        const q = [cr(p0, a0, b0), cr(p1, a0, b0), cr(p1, a1, b1), cr(p0, a1, b1)], base = P.length / 3;
        for (const v of q) { P.push(...v); N.push(...n); C.push(c.r, c.g, c.b); }
        I.push(base, base + 1, base + 2, base, base + 2, base + 3, base, base + 2, base + 1, base, base + 3, base + 2);
      }
    };
    for (const f of L) {
      const w = Math.min(f.w, 18), d = Math.min(f.d, 14), ux = f.ux, uz = f.uz, vx = -uz, vz = ux, g = H.h(f.cx, f.cz, false) + 0.25;
      const u = hash(f.cx + 1, f.cz), stage = u < 0.35 ? 0 : u < 0.75 ? 1 : 2;   // 0 walls framed, 1 roof framed, 2 sheathed and wrapped
      const at = (a, b) => [f.cx + ux * a + vx * b, f.cz + uz * a + vz * b];
      box(f.cx, g - 0.2, f.cz, w / 2 + 0.3, 0.2, d / 2 + 0.3, ux, uz, SLAB);   // the slab
      const WH = 2.7;
      for (const [side, len, a0, b0, da, db] of [[0, w, -w / 2, -d / 2, 1, 0], [1, w, -w / 2, d / 2, 1, 0], [2, d, -w / 2, -d / 2, 0, 1], [3, d, w / 2, -d / 2, 0, 1]]) {
        const n = Math.max(2, Math.round(len / 1.6));
        for (let k = 0; k <= n; k++) { const [x, z] = at(a0 + da * len * k / n, b0 + db * len * k / n); box(x, g + WH / 2, z, 0.05, WH / 2, 0.05, ux, uz, LUM); }
        const [mx, mz] = at(a0 + da * len / 2, b0 + db * len / 2);
        box(mx, g + WH, mz, da ? len / 2 : 0.06, 0.07, db ? len / 2 : 0.06, ux, uz, LUM);   // top plate
        if (stage === 2 && side !== 1) box(mx, g + WH / 2, mz, da ? len / 2 : 0.04, WH / 2, db ? len / 2 : 0.04, ux, uz, side === 0 ? WRAP : OSB);
      }
      if (stage >= 1) {   // a gable along the long side: ridge and rafter pairs
        const along = w >= d, half = (along ? d : w) / 2, rise = half * 0.45, L2 = along ? w : d;
        const [rx, rz] = at(0, 0); box(rx, g + WH + rise, rz, along ? L2 / 2 : 0.06, 0.08, along ? 0.06 : L2 / 2, ux, uz, LUM);
        const n = Math.max(3, Math.round(L2 / 1.2));
        for (let k = 0; k <= n; k++) {
          const t = -L2 / 2 + L2 * k / n;
          for (const sd of [-1, 1]) {   // a rafter pair: eave to ridge
            const e = along ? at(t, sd * half) : at(sd * half, t), r = along ? at(t, 0) : at(0, t);
            beam([e[0], g + WH, e[1]], [r[0], g + WH + rise, r[1]], 0.05, LUM);
          }
        }
      }
    }
    if (!P.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setIndex(P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(I, 1) : new THREE.Uint16BufferAttribute(I, 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, frameMat()); m.position.set(ox, 0, oz); m.castShadow = m.receiveShadow = true; return m;
  }
  // the new seawall railing along Front Street's makai side (galvanised posts and three rails)
  buildRail() {
    this.rail = true;
    const H = this.w.heights, P = [], N = [], C = [], I = [], RC = new THREE.Color('#d7dad6'), ox = this.banyan ? this.banyan[0] : 0, oz = this.banyan ? this.banyan[1] : 0;
    const quad = (a, b, c, d, n) => { const s = P.length / 3; for (const p of [a, b, c, d]) { P.push(p[0] - ox, p[1], p[2] - oz); N.push(...n); C.push(RC.r, RC.g, RC.b); } I.push(s, s + 1, s + 2, s, s + 2, s + 3, s, s + 2, s + 1, s, s + 3, s + 2); };
    for (const L of this.front) for (let i = 0; i + 3 < L.length; i += 2) {
      const ax = L[i], az = L[i + 1], bx = L[i + 2], bz = L[i + 3], len = Math.hypot(bx - ax, bz - az); if (len < 0.5) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len, n = Math.ceil(len / 2.5);
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n, x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
        // the sea side of the road, if the water is within 16 m of its centre there
        let side = 0; for (const sd of [-1, 1]) for (const r of [8, 11, 14, 16]) if (!side && H.land(x0 - uz * sd * r, z0 + ux * sd * r) === 0) side = sd * (r - 2.5);
        if (!side) continue;
        const p0 = [x0 - uz * side, 0, z0 + ux * side], p1 = [x1 - uz * side, 0, z1 + ux * side];
        if (H.land(p0[0], p0[2]) !== 1 || H.land(p1[0], p1[2]) !== 1) continue;
        const g0 = H.h(p0[0], p0[2]), g1 = H.h(p1[0], p1[2]), nn = [-uz * Math.sign(side), 0, ux * Math.sign(side)];
        for (const y of [0.45, 0.8, 1.1]) quad([p0[0], g0 + y, p0[2]], [p1[0], g1 + y, p1[2]], [p1[0], g1 + y + 0.05, p1[2]], [p0[0], g0 + y + 0.05, p0[2]], nn);
        quad([p0[0] - ux * 0.04, g0, p0[2] - uz * 0.04], [p0[0] + ux * 0.04, g0, p0[2] + uz * 0.04], [p0[0] + ux * 0.04, g0 + 1.15, p0[2] + uz * 0.04], [p0[0] - ux * 0.04, g0 + 1.15, p0[2] - uz * 0.04], nn);
      }
    }
    if (!P.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
    const m = new THREE.Mesh(g, frameMat()); m.position.set(ox, 0, oz); m.castShadow = true; this.group.add(m);
  }
}
function bbox(r) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); } return [x0, z0, x1, z1]; }
let FM = null;
const frameMat = () => FM || (FM = ENV.use(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }), 0.6));
// The Lahaina banyan (planted 1873): one tree that has spread over two-thirds of an acre of Courthouse Square on
// sixteen-odd trunks grown down from its limbs. Scorched in 2023, it is leafing out again: a thinner, brighter crown.
function banyanTree(at, H, veg) {
  const g = new THREE.Group(), [x, z] = at, y = Math.max(0, H.h(x, z));
  const bark = ENV.use(new THREE.MeshStandardMaterial({ color: '#6d6458', roughness: 0.95 }), 0.5);
  const trunk = new THREE.CylinderGeometry(1, 1.25, 1, 9, 1, true);
  const add = (geo, mat, px, py, pz, sx, sy, sz, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.scale.set(sx, sy, sz); m.rotation.y = ry; g.add(m); return m; };
  add(trunk, bark, 0, 4, 0, 1.9, 8, 1.9);   // the old main trunk
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 17; k++) {   // aerial-root trunks round the square, and the limbs reaching out to them
    const a = k / 17 * Math.PI * 2 + rnd() * 0.3, r = 9 + rnd() * 17, px = Math.cos(a) * r, pz = Math.sin(a) * r, h = 7 + rnd() * 2.5, w = 0.35 + rnd() * 0.45;
    add(trunk, bark, px, h / 2, pz, w, h, w);
    const limb = add(trunk, bark, px / 2, h + 0.6, pz / 2, 0.45, r, 0.45); limb.lookAt(new THREE.Vector3(px, h + 0.6, pz)); limb.rotateX(Math.PI / 2);   // (g sits at the origin until the end)
  }
  // the crown: the island's own painted banyan crowns, a dozen and a half of them overlapping over ~55 m (smooth
  // balls read as a giant green blob); a shade brighter, the new leaves
  const sp = veg && veg.sp && (veg.sp.banyan || veg.sp.monkeypod), cards = [];
  if (sp) for (let k = 0; k < 18; k++) {
    const a = rnd() * Math.PI * 2, r = k === 0 ? 0 : 6 + Math.sqrt(rnd()) * 20, px = Math.cos(a) * r, pz = Math.sin(a) * r;
    cards.push(sp, px, -0.5, pz, 14.5 + rnd() * 3 - r * 0.05, rnd() * 6.28, 1.04 + rnd() * 0.08);
  }
  const im = cards.length && veg.mesh(cards); if (im) { im.name = 'banyan-crown'; g.add(im); }
  g.position.set(x, y, z); g.name = 'Lahaina banyan';
  return g;
}
