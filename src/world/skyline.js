// Skyline: Honolulu's driverless elevated rail, Kualakaʻi (East Kapolei) to Kahauiki (Middle Street), 13 stations,
// ~26 km — the first stretch opened in June 2023, the airport stretch in October 2025 (data/skyline.json: the line's
// centre from the two tracks in the map data, and the stations along it). A concrete box girder on single columns
// about 40 m apart, 10–12 m up and higher over the freeway decks; side-platform stations under a white canopy with a
// concourse and stair towers below; four-car trains running end to end, stopping at every station.
import * as THREE from 'three';
import { ENV } from './env.js';
import { shadowize } from './shadows.js';

const STEP = 8, CHUNK = 40, NEAR = 3200, FAR = 3900, COL_EVERY = 5;
const W2 = 4.5, PAR_H = 1.15, PAR_T = 0.3, GIRDER = 2.0, BOT = 2.6, TRACK = 2.25;
const PLAT_L = 80, PLAT_W = 4.2, CANOPY_H = 6.2, CAR_L = 19.6, CAR_W = 3.0, CAR_H = 3.5, CARS = 4;
const col = (h) => new THREE.Color(h);
const C_CONC = col('#c9c4b8'), C_CONC_D = col('#a7a297'), C_UNDER = col('#8e8a80'), C_BED = col('#55585b'), C_RAIL = col('#6d6a66'),
  C_ROOF = col('#f4f4f0'), C_ROOF_U = col('#d8dcdc'), C_GLASS = col('#6f8f9a'), C_TEAL = col('#1f8f8c'), C_STEEL = col('#7f8588'), C_PLAT = col('#b5b0a5');

class Buf {
  constructor() { this.P = []; this.N = []; this.C = []; this.I = []; }
  v(x, y, z, n, c) { this.P.push(x, y, z); this.N.push(n[0], n[1], n[2]); this.C.push(c.r, c.g, c.b); return this.P.length / 3 - 1; }
  quad(a, b, c, d, n, k) {   // corners in order round the face; the face looks along n
    const i0 = this.v(...a, n, k), i1 = this.v(...b, n, k), i2 = this.v(...c, n, k), i3 = this.v(...d, n, k);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    const f = (uy * wz - uz * wy) * n[0] + (uz * wx - ux * wz) * n[1] + (ux * wy - uy * wx) * n[2];
    if (f >= 0) this.I.push(i0, i1, i2, i0, i2, i3); else this.I.push(i0, i2, i1, i0, i3, i2);
  }
  box(cx, cy, cz, hx, hy, hz, ux, uz, k, kTop) {   // an oriented box: half sizes along u (ux,uz), up, and the side direction
    const vx = -uz, vz = ux, P = (a, b, c) => [cx + ux * a * hx + vx * c * hz, cy + b * hy, cz + uz * a * hx + vz * c * hz];
    this.quad(P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1), P(-1, 1, 1), [0, 1, 0], kTop || k);
    this.quad(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), [0, -1, 0], k);
    this.quad(P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1), [ux, 0, uz], k);
    this.quad(P(-1, -1, -1), P(-1, 1, -1), P(-1, 1, 1), P(-1, -1, 1), [-ux, 0, -uz], k);
    this.quad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), [vx, 0, vz], k);
    this.quad(P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1), [-vx, 0, -vz], k);
  }
  cyl(x, y0, z, y1, r, k, seg = 12) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2, am = (a0 + a1) / 2;
      this.quad([x + Math.cos(a0) * r, y0, z + Math.sin(a0) * r], [x + Math.cos(a1) * r, y0, z + Math.sin(a1) * r], [x + Math.cos(a1) * r, y1, z + Math.sin(a1) * r], [x + Math.cos(a0) * r, y1, z + Math.sin(a0) * r], [Math.cos(am), 0, Math.sin(am)], k);
    }
  }
  mesh(mat, ox, oz) {
    if (!this.P.length) return null;
    for (let i = 0; i < this.P.length; i += 3) { this.P[i] -= ox; this.P[i + 2] -= oz; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setIndex(this.P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.position.set(ox, 0, oz); return m;
  }
}
let MAT = null;
const mats = () => MAT || (MAT = {
  conc: ENV.use(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }), 0.6),
  train: ENV.use(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.25 }), 1.0),
});

// (the startup shader warm-up: main.js)
export function skylineWarm() { const m = mats(), g = new THREE.BoxGeometry(1, 1, 1); g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count * 3).fill(1), 3)); return [new THREE.Mesh(g, m.conc), new THREE.Mesh(g, m.train)]; }
export class Skyline {
  constructor(w) { this.w = w; this.group = new THREE.Group(); this.group.name = 'skyline'; this.ready = false; this.chunks = new Map(); this.t = 0; this.cols = new Map(); }
  async load() {
    const d = await fetch('data/skyline.json').then(r => (r.ok ? r.json() : null)).catch(() => null); if (!d) return;
    const p = d.pts, n = p.length; this.n = n;
    this.x = new Float64Array(n); this.z = new Float64Array(n); this.s = new Float64Array(n);
    for (let i = 0; i < n; i++) { this.x[i] = p[i][0]; this.z[i] = p[i][1]; if (i) this.s[i] = this.s[i - 1] + Math.hypot(this.x[i] - this.x[i - 1], this.z[i] - this.z[i - 1]); }
    this.len = this.s[n - 1]; this.stations = d.stations;
    // a grid of the line, for "is this near the guideway?" (the station buildings in the footprint data are drawn here)
    this.grid = new Map(); for (let i = 0; i < n; i++) { const k = Math.floor(this.x[i] / 64) * 100003 + Math.floor(this.z[i] / 64); let L = this.grid.get(k); if (!L) this.grid.set(k, L = []); L.push(i); }
    this.b0 = [Math.min(...this.x) - 100, Math.min(...this.z) - 100, Math.max(...this.x) + 100, Math.max(...this.z) + 100];
  }
  // distance to the guideway's centre (Infinity beyond 64 m)
  dist(x, z) {
    if (!this.grid || x < this.b0[0] || z < this.b0[1] || x > this.b0[2] || z > this.b0[3]) return Infinity;
    let best = Infinity; const gx = Math.floor(x / 64), gz = Math.floor(z / 64);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const L = this.grid.get((gx + a) * 100003 + gz + b); if (!L) continue;
      for (const i of L) { if (i + 1 >= this.n) continue; const ax = this.x[i], az = this.z[i], dx = this.x[i + 1] - ax, dz = this.z[i + 1] - az, l2 = dx * dx + dz * dz || 1e-9;
        let t = ((x - ax) * dx + (z - az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t; const d = Math.hypot(ax + dx * t - x, az + dz * t - z); if (d < best) best = d; } }
    return best;
  }
  // the deck's height along the line: 10.5 m over the ground at least, 7 m over any road deck under it, smoothed
  profile() {
    const W = this.w, H = W.heights, n = this.n, req = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = this.dir(i), nx = -a[1], nz = a[0]; let g = 0, b = -1e9;
      for (const u of [-5, 0, 5]) {
        const x = this.x[i] + nx * u, z = this.z[i] + nz * u; g = Math.max(g, H.h(x, z));
        for (const net of W.roadNets()) { const q = net.structs && net.structs.at(x, z, null); if (q && q.type === 1 && q.h > b) b = q.h; }
      }
      req[i] = Math.max(g + 10.5, b > -1e9 ? b + 7.2 : 0);
    }
    const mx = new Float64Array(n); for (let i = 0; i < n; i++) { let m = 0; for (let k = Math.max(0, i - 5); k <= Math.min(n - 1, i + 5); k++) m = Math.max(m, req[k]); mx[i] = m; }
    let y = mx; for (let pass = 0; pass < 3; pass++) { const o = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = Math.max(0, i - 6); k <= Math.min(n - 1, i + 6); k++) { s += y[k]; c++; } o[i] = Math.max(s / c, req[i]); } y = o; }
    for (const st of this.stations) {   // level through the platforms
      const i0 = this.idx(st.s - PLAT_L / 2 - 16), i1 = this.idx(st.s + PLAT_L / 2 + 16); let m = 0; for (let i = i0; i <= i1; i++) m = Math.max(m, y[i]);
      for (let i = Math.max(0, i0 - 8); i <= Math.min(n - 1, i1 + 8); i++) { const f = i < i0 ? (i - (i0 - 8)) / 8 : i > i1 ? ((i1 + 8) - i) / 8 : 1; y[i] = y[i] + (m - y[i]) * Math.max(0, f); }
    }
    this.y = y;
  }
  idx(s) { let lo = 0, hi = this.n - 1; s = Math.max(0, Math.min(this.len, s)); while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.s[m] <= s) lo = m; else hi = m; } return lo; }
  dir(i) { const a = Math.max(0, i - 1), b = Math.min(this.n - 1, i + 1), dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; }
  at(s) {   // position, heading and deck height at arc length s
    const i = this.idx(s), j = Math.min(this.n - 1, i + 1), seg = this.s[j] - this.s[i] || 1, f = Math.max(0, Math.min(1, (s - this.s[i]) / seg));
    const dx = this.x[j] - this.x[i], dz = this.z[j] - this.z[i], l = Math.hypot(dx, dz) || 1;
    return { x: this.x[i] + dx * f, z: this.z[i] + dz * f, y: this.y[i] + (this.y[j] - this.y[i]) * f, ux: dx / l, uz: dz / l };
  }
  update(dt, focus) {
    if (!this.n) return;
    const W = this.w;
    if (!this.y) { if (!W.regions.oahu || !W.nets.oahu || !W.bldReady.has('oahu')) return; this.profile(); this.trainsInit(); }
    const near = focus.x > this.b0[0] - FAR && focus.x < this.b0[2] + FAR && focus.z > this.b0[1] - FAR && focus.z < this.b0[3] + FAR;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.5; let built = 0;
      for (let c = 0; c * CHUNK < this.n - 1; c++) {
        const i0 = c * CHUNK, i1 = Math.min(this.n - 1, i0 + CHUNK), mx = (this.x[i0] + this.x[i1]) / 2, mz = (this.z[i0] + this.z[i1]) / 2, d = near ? Math.hypot(mx - focus.x, mz - focus.z) : Infinity;
        const have = this.chunks.get(c);
        if (!have && d < NEAR && built < 2) { const o = this.buildChunk(c, i0, i1); this.chunks.set(c, o); if (o) this.group.add(o); built++; }
        else if (have !== undefined && d > FAR) { if (have) { this.group.remove(have); have.traverse(m => { if (m.geometry) m.geometry.dispose(); }); } this.chunks.delete(c); this.cols.delete(c); }
      }
    }
    this.trainsUpdate(dt, focus, near);
  }
  buildChunk(c, i0, i1) {
    const H = this.w.heights, B = new Buf(), cols = [];
    const ring = (i) => { const [ux, uz] = this.dir(i), nx = -uz, nz = ux, y = this.y[i], x = this.x[i], z = this.z[i]; return { x, z, y, ux, uz, nx, nz, P: (u, v) => [x + nx * u, y + v, z + nz * u] }; };
    // the girder's cross-section (lateral u, height v from the deck top), outer faces and the deck, as strips along the line
    const PROF = [[-W2, PAR_H], [-W2 + PAR_T, PAR_H], [-W2 + PAR_T, 0], [W2 - PAR_T, 0], [W2 - PAR_T, PAR_H], [W2, PAR_H], [W2, -0.35], [BOT, -GIRDER], [-BOT, -GIRDER], [-W2, -0.35], [-W2, PAR_H]];
    const KS = [C_CONC, C_CONC_D, C_CONC_D, C_CONC, C_CONC_D, C_CONC, C_CONC_D, C_UNDER, C_CONC_D, C_CONC];
    for (let i = i0; i < i1; i++) {
      const a = ring(i), b = ring(i + 1);
      for (let k = 0; k + 1 < PROF.length; k++) {
        const [u0, v0] = PROF[k], [u1, v1] = PROF[k + 1], eu = u1 - u0, ev = v1 - v0, l = Math.hypot(eu, ev) || 1;
        const nu = -ev / l, nv = eu / l;   // outward (the profile runs clockwise, u to the right and v up)
        const n = nv < -0.9 ? [a.nx * 0.98, -0.196, a.nz * 0.98] : [a.nx * nu, nv, a.nz * nu];   // (the underside lit as if facing sideways: straight down it read khaki)
        B.quad(a.P(u0, v0), a.P(u1, v1), b.P(u1, v1), b.P(u0, v0), n, KS[k]);
      }
      // track beds and rails
      for (const tc of [-TRACK, TRACK]) {
        B.quad(a.P(tc - 1.2, 0.04), a.P(tc + 1.2, 0.04), b.P(tc + 1.2, 0.04), b.P(tc - 1.2, 0.04), [0, 1, 0], C_BED);
        for (const r of [-0.72, 0.72]) B.quad(a.P(tc + r - 0.05, 0.22), a.P(tc + r + 0.05, 0.22), b.P(tc + r + 0.05, 0.22), b.P(tc + r - 0.05, 0.22), [0, 1, 0], C_RAIL);
      }
    }
    // columns (not in the water, not inside a station's footprint — stations stand on their own frames)
    for (let i = i0; i < i1; i++) {
      if (i % COL_EVERY) continue;
      const r = ring(i), s = this.s[i];
      if (this.stations.some(st => Math.abs(st.s - s) < PLAT_L / 2 + 6)) continue;
      if (H.land(r.x, r.z) === 0 || (this.w.inlandWet && this.w.inlandWet(r.x, r.z, 0))) continue;
      const g = Math.max(0, H.h(r.x, r.z)), top = r.y - GIRDER - 1.4;
      B.cyl(r.x, g - 1.5, r.z, top + 0.2, 1.05, C_CONC_D);
      B.box(r.x, top + 0.7, r.z, 1.3, 0.7, 3.4, r.ux, r.uz, C_CONC_D, C_UNDER);   // the cap
      cols.push(r.x, r.z, top);
    }
    for (const st of this.stations) if (st.s >= this.s[i0] - 1 && st.s < this.s[i1]) this.station(B, st, cols);
    this.cols.set(c, cols);
    const mx = (this.x[i0] + this.x[i1]) / 2, mz = (this.z[i0] + this.z[i1]) / 2;
    const m = B.mesh(mats().conc, mx, mz); if (!m) return null; m.castShadow = m.receiveShadow = true; m.name = 'skyline-' + c;
    return m;
  }
  station(B, st, cols) {
    const H = this.w.heights, a = this.at(st.s), ux = a.ux, uz = a.uz, nx = -uz, nz = ux, y = a.y;
    const P = (along, u, v) => [a.x + ux * along + nx * u, y + v, a.z + uz * along + nz * u];
    const hl = PLAT_L / 2, outer = W2 + PLAT_W;
    for (const sd of [-1, 1]) {
      // platform slab and its edge
      const u0 = sd * W2, u1 = sd * outer;
      B.quad(P(-hl, u0, 1.0), P(hl, u0, 1.0), P(hl, u1, 1.0), P(-hl, u1, 1.0), [0, 1, 0], C_PLAT);
      B.quad(P(-hl, u1, 1.0), P(hl, u1, 1.0), P(hl, u1, -1.6), P(-hl, u1, -1.6), [nx * sd, 0, nz * sd], C_CONC_D);
      B.quad(P(-hl, u0, -1.6), P(hl, u0, -1.6), P(hl, u1, -1.6), P(-hl, u1, -1.6), [0, -1, 0], C_UNDER);
      // glass wind screen along the back of the platform, the teal band above it
      B.quad(P(-hl + 4, u1 - 0.2, 1.0), P(hl - 4, u1 - 0.2, 1.0), P(hl - 4, u1 - 0.2, 3.2), P(-hl + 4, u1 - 0.2, 3.2), [-nx * sd, 0, -nz * sd], C_GLASS);
      B.quad(P(-hl + 4, u1 - 0.2, 3.2), P(hl - 4, u1 - 0.2, 3.2), P(hl - 4, u1 - 0.2, 3.7), P(-hl + 4, u1 - 0.2, 3.7), [-nx * sd, 0, -nz * sd], C_TEAL);
      // canopy posts
      for (let k = -3; k <= 3; k++) B.box(...P(k * 12, sd * (outer - 0.6), 1.0 + CANOPY_H / 2), 0.18, CANOPY_H / 2, 0.18, ux, uz, C_STEEL);
    }
    // the canopy: a shallow white wave over both platforms
    const SEG = 10;
    for (let k = 0; k < SEG; k++) {
      const u0 = -outer - 1 + (2 * outer + 2) * k / SEG, u1 = -outer - 1 + (2 * outer + 2) * (k + 1) / SEG;
      const v0 = 1 + CANOPY_H + Math.sin(k / SEG * Math.PI) * 1.4, v1 = 1 + CANOPY_H + Math.sin((k + 1) / SEG * Math.PI) * 1.4;
      const du = u1 - u0, dv = v1 - v0, l = Math.hypot(du, dv), nu = -dv / l, nvv = du / l;
      B.quad(P(-hl - 3, u0, v0), P(hl + 3, u0, v0), P(hl + 3, u1, v1), P(-hl - 3, u1, v1), [nx * nu, nvv, nz * nu], C_ROOF);
      B.quad(P(-hl - 3, u0, v0 - 0.25), P(hl + 3, u0, v0 - 0.25), P(hl + 3, u1, v1 - 0.25), P(-hl - 3, u1, v1 - 0.25), [-nx * nu, -nvv, -nz * nu], C_ROOF_U);
    }
    // the frames under the station, the concourse box and two stair/lift towers down to the street
    const g = Math.max(0, H.h(a.x, a.z));
    for (const al of [-hl + 6, -hl / 3, hl / 3, hl - 6]) for (const sd of [-1, 1]) {
      const [cx, , cz] = P(al, sd * (W2 + 1.2), 0); const gg = Math.max(0, H.h(cx, cz));
      B.box(cx, (gg - 1 + y - 1.6) / 2, cz, 0.8, (y - 1.6 - gg + 1) / 2, 0.8, ux, uz, C_CONC_D); cols.push(cx, cz, y - 2);
    }
    { const [cx, , cz] = P(0, 0, 0); B.box(cx, y - GIRDER - 3.2, cz, 18, 1.6, outer, ux, uz, C_CONC, C_CONC);
      for (const sd of [-1, 1]) B.quad(P(-17, sd * (outer + 0.03), -GIRDER - 4.3), P(17, sd * (outer + 0.03), -GIRDER - 4.3), P(17, sd * (outer + 0.03), -GIRDER - 2.4), P(-17, sd * (outer + 0.03), -GIRDER - 2.4), [nx * sd, 0, nz * sd], C_GLASS); }   // the concourse's glazing
    for (const al of [-hl + 3, hl - 3]) {
      const sd = al < 0 ? -1 : 1, [cx, , cz] = P(al + sd * 6, sd * (outer + 3.2), 0), gg = Math.max(0, H.h(cx, cz));
      B.box(cx, (gg + y + 3) / 2, cz, 3.2, (y + 3 - gg) / 2, 3.0, ux, uz, C_CONC, C_ROOF); cols.push(cx, cz, y + 3);
      const [gx, , gz] = P(al + sd * 6, sd * (outer + 1.6), 0); B.box(gx, (gg + y - 2) / 2 + 1, gz, 2.2, (y - 2 - gg) / 2, 0.06, ux, uz, C_GLASS);
    }
  }
  // the bike, a walker or the helicopter against the columns, frames and stair towers (the deck too, up in the air)
  collide(x, z, r, y) {
    if (!this.y || x < this.b0[0] || z < this.b0[1] || x > this.b0[2] || z > this.b0[3]) return null;
    let best = null;
    for (const cols of this.cols.values()) for (let k = 0; k < cols.length; k += 3) {
      const dx = x - cols[k], dz = z - cols[k + 1]; if (Math.abs(dx) > 6 || Math.abs(dz) > 6) continue;
      if (y !== undefined && y > cols[k + 2]) continue;
      const d = Math.hypot(dx, dz), reach = r + 1.15; if (d >= reach) continue;
      if (!best || reach - d > best.depth) best = { nx: d > 1e-4 ? dx / d : 1, nz: d > 1e-4 ? dz / d : 0, depth: reach - d, top: cols[k + 2] };
    }
    if (y !== undefined && this.dist(x, z) < W2 + r) {   // up at deck height: the girder
      const i = this.near(x, z); if (i >= 0 && y > this.y[i] - GIRDER - 0.5 && y < this.y[i] + PAR_H + 0.4) {
        const [ux, uz] = this.dir(i), nx = -uz, nz = ux, u = (x - this.x[i]) * nx + (z - this.z[i]) * nz, sd = u < 0 ? -1 : 1, depth = W2 + r - Math.abs(u);
        if (depth > 0 && (!best || depth > best.depth)) best = { nx: nx * sd, nz: nz * sd, depth, top: this.y[i] + PAR_H };
      }
    }
    return best;
  }
  near(x, z) { let bi = -1, bd = Infinity; const gx = Math.floor(x / 64), gz = Math.floor(z / 64); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const L = this.grid.get((gx + a) * 100003 + gz + b); if (L) for (const i of L) { const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } } } return bi; }
  // ---------- trains ----------
  trainsInit() {
    this.trains = [];
    for (let k = 0; k < 4; k++) this.trains.push({ s: this.len * (0.08 + k * 0.24), dir: k % 2 ? -1 : 1, v: 0, dwell: k * 7, o: null });
  }
  trainMesh() {
    const B = new Buf(), hl = CAR_L / 2 - 0.3;
    for (let c = 0; c < CARS; c++) {
      const o = (c - (CARS - 1) / 2) * CAR_L, end = c === 0 ? -1 : c === CARS - 1 ? 1 : 0;
      B.box(o, 0.45 + CAR_H / 2, 0, hl, CAR_H / 2, CAR_W / 2, 1, 0, C_ROOF, C_ROOF_U);
      for (const sd of [-1, 1]) {   // the window band and the teal stripe, both sides
        B.quad([o - hl + 1.2, 1.9, sd * (CAR_W / 2 + 0.02)], [o + hl - 1.2, 1.9, sd * (CAR_W / 2 + 0.02)], [o + hl - 1.2, 3.1, sd * (CAR_W / 2 + 0.02)], [o - hl + 1.2, 3.1, sd * (CAR_W / 2 + 0.02)], [0, 0, sd], C_GLASS);
        B.quad([o - hl, 1.25, sd * (CAR_W / 2 + 0.025)], [o + hl, 1.25, sd * (CAR_W / 2 + 0.025)], [o + hl, 1.55, sd * (CAR_W / 2 + 0.025)], [o - hl, 1.55, sd * (CAR_W / 2 + 0.025)], [0, 0, sd], C_TEAL);
      }
      if (end) {   // a raked dark nose at each end of the train
        const x0 = o + end * hl, x1 = x0 + end * 1.4;
        B.quad([x0, 1.0, -CAR_W / 2], [x0, 1.0, CAR_W / 2], [x1, 2.0, CAR_W / 2 - 0.3], [x1, 2.0, -CAR_W / 2 + 0.3], [end * 0.6, 0.8, 0], C_ROOF);
        B.quad([x1, 2.0, -CAR_W / 2 + 0.3], [x1, 2.0, CAR_W / 2 - 0.3], [x0, 3.8, CAR_W / 2], [x0, 3.8, -CAR_W / 2], [end * 0.8, 0.6, 0], C_GLASS);
        B.quad([x0, 0.45, -CAR_W / 2], [x0, 0.45, CAR_W / 2], [x1, 1.0, CAR_W / 2 - 0.3], [x1, 1.0, -CAR_W / 2 + 0.3], [end, -0.3, 0], C_UNDER);
      }
    }
    const m = B.mesh(mats().train, 0, 0); m.castShadow = true; m.receiveShadow = false; return m;
  }
  trainsUpdate(dt, focus, near) {
    if (!this.trains) return;
    const VMAX = 22, ACC = 1.0, DWELL = 25;
    for (const t of this.trains) {
      // the next stop ahead: a station, or the end of the line
      const ahead = this.stations.map(st => st.s).concat([60, this.len - 60]).filter(s => (s - t.s) * t.dir > 0.5).sort((a, b) => (a - b) * t.dir)[0];
      if (t.dwell > 0) { t.dwell -= dt; t.v = 0; }
      else if (ahead === undefined) { t.dir = -t.dir; t.dwell = DWELL; }
      else {
        const gap = Math.abs(ahead - t.s), vStop = Math.sqrt(2 * ACC * gap);
        t.v = Math.min(VMAX, t.v + ACC * dt, vStop);
        t.s += t.dir * Math.min(gap, t.v * dt);
        if (gap - t.v * dt <= 0.3) { t.s = ahead; t.v = 0; t.dwell = (ahead < 61 || ahead > this.len - 61) ? DWELL * 3 : DWELL; if (ahead < 61 || ahead > this.len - 61) t.dir = -t.dir; }
      }
      const p = this.at(t.s), show = near && Math.hypot(p.x - focus.x, p.z - focus.z) < 2600;
      if (show && !t.o) { t.o = shadowize(this.trainMesh()); this.group.add(t.o); }
      else if (!show && t.o) { this.group.remove(t.o); t.o.geometry.dispose(); t.o = null; }
      if (t.o) {
        const u = t.dir > 0 ? TRACK : -TRACK;   // keep right
        t.o.position.set(p.x - p.uz * u, p.y + 0.05, p.z + p.ux * u);
        t.o.rotation.set(0, Math.atan2(-p.uz, p.ux) + (t.dir < 0 ? Math.PI : 0), 0);
      }
    }
  }
}
