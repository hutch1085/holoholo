// Lakes, reservoirs, ponds, rivers and streams (map water, built offline into data/inland_<region>.json). The terrain
// drew them as dry ground — trees grew in Nuʻuanu Reservoir, Mōliʻi fishpond was a 120 m mound (the elevation data is
// junk over water) — so each one now gets:
//   · a level from its banks: lakes flat, rivers stepping down their banks to the sea;
//   · a bed: heights.h() keeps the ground under the water (inland beds, see Heights.carveAt), roads across it excepted;
//   · a water surface built near you (lakes within 7 km, rivers 3.5 km, streams as ribbons within 1.6 km);
//   · no trees or grass in it (World.inlandWet), and a splash if you ride or land in it (vehicles.js).
import * as THREE from 'three';
import { ENV } from './env.js';
import { RW } from './roads.js';
import { yieldTask } from '../core.js';

const G = 64, NEAR_LAKE = 7000, NEAR_RIVER = 3500, NEAR_STREAM = 1600, TILE = 26, C = 4;
let M = null;
// gentle wind ripples: a sum of plane waves with integer wave numbers so the tile repeats seamlessly
function rippleTexture() {
  const N = 256, d = new Uint8Array(N * N * 4), W = [];
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 22; i++) { const a = rnd() * 6.283, f = 2 + Math.floor(rnd() * 13); W.push([Math.round(Math.cos(a) * f), Math.round(Math.sin(a) * f), rnd() * 6.283, 1 / Math.pow(f, 0.9)]); }
  const hgt = (u, v) => { let h = 0; for (const [a, b, p, k] of W) h += Math.sin((u * a + v * b) * 6.2832 / N + p) * k; return h; };
  const M2 = N + 2, G = new Float64Array(M2 * M2), at = (u, v) => G[(v + 1) * M2 + u + 1];   // (v86: each height once, then read 4 times — 0.3 s of a phone-emulated load)
  for (let v = -1; v <= N; v++) for (let u = -1; u <= N; u++) G[(v + 1) * M2 + u + 1] = hgt(u, v);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const dx = (at(i + 1, j) - at(i - 1, j)) * 4, dz = (at(i, j + 1) - at(i, j - 1)) * 4, L = Math.hypot(dx, dz, 1), o = (j * N + i) * 4;
    d[o] = (-dx / L * 0.5 + 0.5) * 255; d[o + 1] = (-dz / L * 0.5 + 0.5) * 255; d[o + 2] = (1 / L * 0.5 + 0.5) * 255; d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
// one tiny mesh per water material, for the startup shader warm-up (main.js): their programs compile behind the poster
export function inlandWarm() { const m = mats(), g = new THREE.PlaneGeometry(1, 1); return [m.l, m.r, m.s].map(x => new THREE.Mesh(g, x)); }
function mats() {
  if (M) return M;
  const nm = rippleTexture();
  // the water is pulled a little toward the camera in the vertex shader, so a stream on a bank the coarse terrain
  // rounds over (or a shoreline) still shows instead of flickering under the ground
  const mk = (color, opacity, k, bias) => {
    const m = ENV.use(new THREE.MeshStandardMaterial({ color, roughness: 0.08, metalness: 0.0, transparent: true, opacity, normalMap: nm, normalScale: new THREE.Vector2(k, k), depthWrite: false }), 0.9);
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        { float dd = length(mvPosition.xyz); mvPosition.xyz *= 1.0 - min(${bias.toFixed(2)}, dd * 0.015) / max(dd, 0.001); gl_Position = projectionMatrix * mvPosition; }`);
    };
    m.customProgramCacheKey = () => 'inland-water-' + bias;
    return m;
  };
  M = { l: mk('#2d5d61', 0.92, 0.16, 0.35), r: mk('#3a6258', 0.9, 0.24, 0.5), s: mk('#45685a', 0.88, 0.32, 1.2), nm };
  return M;
}
const dryKey = (ix, iz) => (ix + 1e6) * 2e6 + (iz + 1e6);   // a 4 m cell, the one carve() and wet() share
const dec = (p, k) => { const n = p.length, a = new Float64Array(n); a[0] = p[0] * k; a[1] = p[1] * k; for (let i = 2; i < n; i++) a[i] = a[i - 2] + p[i] * k; return a; };
const bbox = (a) => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < a.length; i += 2) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); z0 = Math.min(z0, a[i + 1]); z1 = Math.max(z1, a[i + 1]); } return [x0, z0, x1, z1]; };
const pip = (a, x, z) => { let c = false; for (let p = 0, q = a.length - 2; p < a.length; q = p, p += 2) { const xi = a[p], zi = a[p + 1], xj = a[q], zj = a[q + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const segD = (ax, az, bx, bz, x, z) => { const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz; let t = L > 0 ? ((x - ax) * dx + (z - az) * dz) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; return Math.hypot(ax + dx * t - x, az + dz * t - z); };
const bdist = (b, x, z) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3]));
const pct = (s, q) => s[Math.min(s.length - 1, Math.max(0, Math.floor((s.length - 1) * q)))];

export class Inland {
  constructor(d, heights) {
    this.H = heights; this.group = new THREE.Group(); this.group.name = 'inland';
    this.items = []; this.grid = new Map(); this.t = 0;
    const add = (it, x0, z0, x1, z1) => { for (let gx = Math.floor(x0 / G); gx <= Math.floor(x1 / G); gx++) for (let gz = Math.floor(z0 / G); gz <= Math.floor(z1 / G); gz++) { const k = gx * 1e6 + gz; let L = this.grid.get(k); if (!L) this.grid.set(k, L = []); L.push(it); } };
    for (const o of d.l || []) {
      const ring = dec(o.p, 0.5), holes = (o.h || []).map(h => dec(h, 0.5)), b = bbox(ring);
      const it = { poly: true, k: o.k, n: o.n || '', ring, holes, b, level: 0, vl: null, mesh: null };
      this.items.push(it); add(it, ...b);
    }
    for (const o of d.s || []) {
      const pts = dec(o.p, 1), b = bbox(pts), w = o.k === 'R' ? 8 : o.k === 'c' ? 5 : 3.4;
      const it = { poly: false, k: o.k, pts, b, w, mesh: null };
      this.items.push(it);
      for (let i = 0; i + 3 < pts.length; i += 2) add(it, Math.min(pts[i], pts[i + 2]) - w, Math.min(pts[i + 1], pts[i + 3]) - w, Math.max(pts[i], pts[i + 2]) + w, Math.max(pts[i + 1], pts[i + 3]) + w);
    }
  }
  // Water levels, then beds. Levels read the ground before anything is changed. Async: yields between ponds so a
  // region load doesn't stall a frame.
  async prepare(net) {
    const polys = this.items.filter(it => it.poly), beds = new Map();
    let work = 0, t0 = performance.now();
    const step = async (fn) => { for (const it of polys) { fn(it); if (performance.now() - t0 > 8) { work += performance.now() - t0; await yieldTask(); t0 = performance.now(); } } };
    await step(it => this.levels(it));
    await step(it => this.fixDEM(it));
    await step(it => this.carve(it, net, beds));
    // pack each 256 m tile: a base height plus 0.2 m steps
    for (const [k, T] of beds) {
      let lo = 32767; for (let o = 0; o < 4096; o++) if (T[o] < lo) lo = T[o];
      const a = new Uint8Array(4096);
      for (let o = 0; o < 4096; o++) a[o] = T[o] === 32767 ? 255 : Math.min(254, Math.round((T[o] - lo) / 2));
      this.H.setCarveTile(Math.floor(k / 8192) - 4096, (k % 8192) - 4096, lo, a);
    }
    this.prepMs = Math.round(work + performance.now() - t0);
    for (const it of polys) { it.bk = null; it.vx = it.vz = null; }   // the bank lookups were only for levels and beds (a river keeps its levels, vl)
    this.H._ck = -1; this.H._lk = -1; this.H.gen++;
  }
  // the elevation samples under the water go under it; beside junk water (sea-level ponds), lone samples standing far
  // above their neighbours (the walls between fishpond lobes, a 'dune' at a river mouth) come down to them
  fixDEM(it) {
    const H = this.H, [x0, z0, x1, z1] = it.b;
    H.editFine(x0 - 4, z0 - 4, x1 + 4, z1 + 4, (x, z, v) => {
      if (!this.inside(it, x, z)) return;
      const lv = it.vl ? this.bank(it, x, z)[1] : it.level;
      return v > lv - 0.6 ? lv - 0.6 : undefined;
    });
    if (!it.junk) return;
    const n = new Float32Array(8);
    H.editFine(x0 - 45, z0 - 45, x1 + 45, z1 + 45, (x, z, v, i, j) => {
      if (this.inside(it, x, z)) return;
      const lv = it.vl ? this.bank(it, x, z)[1] : it.level;
      if (v < lv + 3) return;
      // beside a river mouth or a shore pond, the sea's junk shows up on the beach as a dune: ramp it from the water line
      let ds = 1e9; for (let r = 10; r <= 60 && ds > 1e8; r += 10) for (let a = 0; a < 8; a++) if (H.land(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r) === 0) { ds = r; break; }
      if (ds < 1e8) return Math.min(v, lv + 0.6 + ds * 0.12);
      let k = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (a || b) n[k++] = H.s(i + a, j + b);
      n.sort(); const med = (n[3] + n[4]) / 2;
      return v > med + 6 ? med + 1 : undefined;
    });
  }
  levels(it) {
    const H = this.H, rings = [it.ring, ...it.holes], n = rings.reduce((s, r) => s + r.length / 2, 0);
    const vx = new Float64Array(n), vz = new Float64Array(n), sh = new Float32Array(n), ringOf = new Int32Array(n);
    let k = 0;
    rings.forEach((r, ri) => { for (let i = 0; i < r.length; i += 2, k++) { vx[k] = r[i]; vz[k] = r[i + 1]; sh[k] = Math.max(0.45, H.h(r[i], r[i + 1], false)); ringOf[k] = ri; } });
    it.vx = vx; it.vz = vz;
    // bank vertices bucketed for the nearest-bank lookups below and in carve()
    const B = new Map(); for (let i = 0; i < n; i++) { const key = Math.floor(vx[i] / 24) * 1e6 + Math.floor(vz[i] / 24); let L = B.get(key); if (!L) B.set(key, L = []); L.push(i); }
    it.bk = B;
    if (it.k === 'l') {
      // a lake is flat. Where the elevation data is flat inside it, that's the water (a reservoir); where it's junk
      // (sea-level ponds), the low banks decide.
      const [x0, z0, x1, z1] = it.b, ins = [], N = 16;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = x0 + (x1 - x0) * (i + 0.5) / N, z = z0 + (z1 - z0) * (j + 0.5) / N; if (this.inside(it, x, z)) ins.push(H.h(x, z, false)); }
      const S = Array.from(sh).sort((a, b) => a - b);
      ins.sort((a, b) => a - b);
      let level = pct(S, 0.12) + 0.15;
      if (ins.length >= 4) { const flat = pct(ins, 0.7) - pct(ins, 0.1) < 1.2 && pct(ins, 0.1) > 0.6; level = flat ? pct(ins, 0.3) + 0.3 : Math.min(level, pct(ins, 0.3) + 0.3); }
      // a small pond (or one whose bed data isn't flat) never sits above its lowest bank: on a slope the DEM can't see
      // the hollow it lies in (Punahou's Lily Pond read a metre and a half above the lawn on its downhill side)
      let area = 0; for (let p = 0, q = it.ring.length - 2; p < it.ring.length; q = p, p += 2) area += it.ring[q] * it.ring[p + 1] - it.ring[p] * it.ring[q + 1];
      area = Math.abs(area) / 2;
      if (area < 20000 || !(ins.length >= 4 && pct(ins, 0.7) - pct(ins, 0.1) < 1.2)) level = Math.min(level, pct(S, 0.06) + 0.1);
      it.level = Math.max(0.8, level); it.vl = null;
      it.junk = ins.length >= 4 && pct(ins, 0.7) > it.level + 2.5;   // the data shows a mound where the water is
    } else {
      // a river steps down its banks: each bank point takes the lowest bank within 60 m (both sides), smoothed along the bank
      const L = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let m = sh[i]; const bx = Math.floor(vx[i] / 24), bz = Math.floor(vz[i] / 24);
        for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const Q = B.get((bx + a) * 1e6 + bz + b); if (Q) for (const j of Q) if (sh[j] < m && Math.hypot(vx[j] - vx[i], vz[j] - vz[i]) < 60) m = sh[j]; }
        L[i] = m;
      }
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let s = 0, c = 0;
        for (let d = -3; d <= 3; d++) { const j = i + d; if (j >= 0 && j < n && ringOf[j] === ringOf[i]) { s += L[j]; c++; } }
        out[i] = Math.max(0.45, Math.min(s / c, sh[i] - 0.1) - 0.15);
      }
      it.vl = out; it.level = pct(Array.from(out).sort((a, b) => a - b), 0.5);
      const [x0, z0, x1, z1] = it.b, ins = [], N = 16;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = x0 + (x1 - x0) * (i + 0.5) / N, z = z0 + (z1 - z0) * (j + 0.5) / N; if (this.inside(it, x, z)) ins.push(H.h(x, z, false) - this.bank(it, x, z)[1]); }
      ins.sort((a, b) => a - b);
      it.junk = ins.length >= 3 && pct(ins, 0.7) > 2.5;
    }
  }
  inside(it, x, z) { return pip(it.ring, x, z) && !it.holes.some(h => pip(h, x, z)); }
  // nearest bank point: [distance, its water level]
  bank(it, x, z) {
    const bx = Math.floor(x / 24), bz = Math.floor(z / 24); let best = 1e9, lv = it.level;
    for (let r = 0; r <= 12; r++) {
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
        if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
        const Q = it.bk.get((bx + a) * 1e6 + bz + b); if (!Q) continue;
        for (const j of Q) { const d = Math.hypot(it.vx[j] - x, it.vz[j] - z); if (d < best) { best = d; if (it.vl) lv = it.vl[j]; } }
      }
      if (best < (r - 0.5) * 24) break;
      if (r === 3 && !it.vl) break;   // lakes only need the distance up to ~70 m (the bed is as deep as it gets by then)
    }
    return [best, lv];
  }
  // the bed: inside, under the water by 0.35 m at the bank to 2.5 m out in it; a 4 m rim outside held just above the
  // water so junk elevation can't stand up through the shore; roads that cross on the ground (not bridges) left alone
  carve(it, net, beds) {
    const [bx0, bz0, bx1, bz1] = it.b, ix0 = Math.floor(bx0 / C) - 3, iz0 = Math.floor(bz0 / C) - 3, nx = Math.floor(bx1 / C) + 4 - ix0, nz = Math.floor(bz1 / C) + 4 - iz0;
    if (nx * nz > 4e6) return;
    const tgt = new Float32Array(nx * nz).fill(NaN), lev = new Float32Array(nx * nz).fill(NaN);
    const rings = [it.ring, ...it.holes], xs = [];
    for (let j = 0; j < nz; j++) {
      const z = (iz0 + j + 0.5) * C; xs.length = 0;
      for (const r of rings) for (let p = 0, q = r.length - 2; p < r.length; q = p, p += 2) { const zi = r[p + 1], zj = r[q + 1]; if ((zi > z) !== (zj > z)) xs.push(r[p] + (r[q] - r[p]) * (z - zi) / (zj - zi)); }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      for (let s = 0; s + 1 < xs.length; s += 2) {
        const i0 = Math.max(0, Math.ceil(xs[s] / C - 0.5) - ix0), i1 = Math.min(nx - 1, Math.floor(xs[s + 1] / C - 0.5) - ix0);
        for (let i = i0; i <= i1; i++) { const [dd, lv] = this.bank(it, (ix0 + i + 0.5) * C, z); tgt[j * nx + i] = lv - Math.min(2.5, 0.35 + dd * 0.12); lev[j * nx + i] = lv; }
      }
    }
    // the rim: one cell (4 m) round a reservoir; three round junk water, rising 0.45 / 1.0 / 1.6 m above it
    const rims = it.junk ? 3 : 1;
    for (let pass = 1; pass <= rims; pass++) {
      const add = [];
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i; if (!isNaN(lev[k])) continue;
        let m = Infinity;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < nx && jj < nz) { const v = lev[jj * nx + ii]; if (v < m) m = v; } }
        if (m < Infinity) add.push(k, m);
      }
      for (let q = 0; q < add.length; q += 2) { lev[add[q]] = add[q + 1]; tgt[add[q]] = add[q + 1] + [0, 0.45, 1.0, 1.6][pass]; }
    }
    if (net) for (const e of net.query(bx0 - 30, bz0 - 30, bx1 + 30, bz1 + 30)) {
      if (net.ea[e] < 0 || net.ec[e] > 7 || (net.ef[e] & 3)) continue;
      const r = (net.ew ? net.ew[e] : RW[net.ec[e]]) / 2 + 1.5, s0 = net.es[e], np = net.np[e], xy = net.xy;
      for (let q = 0; q + 1 < np; q++) {
        const ax = xy[(s0 + q) * 2], az = xy[(s0 + q) * 2 + 1], bx = xy[(s0 + q + 1) * 2], bz = xy[(s0 + q + 1) * 2 + 1];
        const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) / C) - ix0), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx) + r) / C) - ix0);
        const j0 = Math.max(0, Math.floor((Math.min(az, bz) - r) / C) - iz0), j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz) + r) / C) - iz0);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (segD(ax, az, bx, bz, (ix0 + i + 0.5) * C, (iz0 + j + 0.5) * C) < r) {
          // and the road through it stays dry ground: a pond mapped over Keomuku Road by Koʻele had its surface a metre
          // above the road, and every bike going up to Lanaʻi City splashed in it
          if (!isNaN(lev[j * nx + i])) (it.dry ||= new Set()).add(dryKey(ix0 + i, iz0 + j));
          tgt[j * nx + i] = NaN;
        }
      }
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const v = tgt[j * nx + i]; if (isNaN(v)) continue;
      const ix = ix0 + i, iz = iz0 + j, key = ((ix >> 6) + 4096) * 8192 + (iz >> 6) + 4096, o = (iz & 63) * 64 + (ix & 63), dv = Math.round(v * 10);
      let T = beds.get(key); if (!T) beds.set(key, T = new Int16Array(4096).fill(32767));
      if (dv < T[o]) T[o] = dv;
    }
  }
  // water under (x, z): a lake / river you're in (checked first), or a stream within pad metres; null if dry
  wet(x, z, pad = 0) {
    const L = this.grid.get(Math.floor(x / G) * 1e6 + Math.floor(z / G)); if (!L) return null;
    for (const it of L) {
      if (!it.poly) continue; const b = it.b;
      if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
      if (this.inside(it, x, z)) { if (it.dry && it.dry.has(dryKey(Math.floor(x / C), Math.floor(z / C)))) continue; return it; }
    }
    for (const it of L) {
      if (it.poly) continue; const b = it.b, r = it.w / 2 + pad;
      if (x < b[0] - r || x > b[2] + r || z < b[1] - r || z > b[3] + r) continue;
      const p = it.pts; for (let i = 0; i + 3 < p.length; i += 2) if (segD(p[i], p[i + 1], p[i + 2], p[i + 3], x, z) < r) return it;
    }
    return null;
  }
  update(dt, focus) {
    const nm = mats().nm; nm.offset.x = (nm.offset.x + dt * 0.011) % 1; nm.offset.y = (nm.offset.y + dt * 0.006) % 1;
    this.t -= dt; if (this.t > 0) return; this.t = 0.4;
    let built = 0;
    for (const it of this.items) {
      const d = bdist(it.b, focus.x, focus.z), R = it.poly ? (it.k === 'l' ? NEAR_LAKE : NEAR_RIVER) : NEAR_STREAM;
      if (it.mesh === null && d < R && built < 8) { it.mesh = (it.poly ? this.polyMesh(it) : this.ribbon(it)) || false; if (it.mesh) this.group.add(it.mesh); built++; }
      else if (it.mesh && d > R * 1.3) { this.group.remove(it.mesh); it.mesh.geometry.dispose(); it.mesh = null; }
      else if (it.mesh === false && d > R * 1.3) it.mesh = null;
    }
  }
  polyMesh(it) {
    const ox = (it.b[0] + it.b[2]) / 2, oz = (it.b[1] + it.b[3]) / 2;
    const v2 = (a) => { const r = []; for (let i = 0; i < a.length; i += 2) r.push(new THREE.Vector2(a[i], a[i + 1])); return r; };
    const contour = v2(it.ring), holes = it.holes.map(v2);
    let faces; try { faces = THREE.ShapeUtils.triangulateShape(contour, holes); } catch (e) { return null; }
    if (!faces.length) return null;
    const all = contour.concat(...holes), P = new Float32Array(all.length * 3), U = new Float32Array(all.length * 2);
    for (let i = 0; i < all.length; i++) {
      const p = all[i], y = it.vl ? it.vl[i] : it.level;          // lakes flat; rivers step down their banks
      P[i * 3] = p.x - ox; P[i * 3 + 1] = y; P[i * 3 + 2] = p.y - oz; U[i * 2] = p.x / TILE; U[i * 2 + 1] = p.y / TILE;
    }
    // (none of it out over the sea: a river mouth or a pond the coastline gives to the sea drew a bright lens on the ocean)
    const H = this.H, I = [];
    for (const f of faces) {
      const a = all[f[0]], b = all[f[1]], c = all[f[2]];
      let sea = 0; for (const p of [a, b, c]) if (H.land(p.x, p.y) === 0) sea++;
      if (sea >= 2 && H.land((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3) === 0) continue;
      I.push(f[0], f[2], f[1]);
    }
    if (!I.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    g.setIndex(all.length > 65535 ? new THREE.Uint32BufferAttribute(I, 1) : new THREE.Uint16BufferAttribute(I, 1)); g.computeVertexNormals();
    const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    const m = new THREE.Mesh(g, it.k === 'l' ? mats().l : mats().r); m.position.set(ox, 0, oz); m.receiveShadow = true; m.renderOrder = 1; return m;
  }
  ribbon(it) {
    const H = this.H, p = it.pts, ox = (it.b[0] + it.b[2]) / 2, oz = (it.b[1] + it.b[3]) / 2, hw = it.w / 2, P = [], U = [], I = [];
    const pts = [];
    for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 6)); for (let k = 0; k < n; k++) pts.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); }
    pts.push([p[p.length - 2], p[p.length - 1]]);
    // a stream ends where it meets the sea (one step past the shore, so it reaches the water's edge)
    for (let i = 1; i < pts.length; i++) if (H.land(pts[i][0], pts[i][1]) === 0 && H.land(pts[i - 1][0], pts[i - 1][1]) === 0) { pts.length = i; break; }
    while (pts.length > 1 && H.land(pts[0][0], pts[0][1]) === 0 && H.land(pts[1][0], pts[1][1]) === 0) pts.shift();
    if (pts.length < 2) return null;
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L;
      const [x, z] = pts[i];
      let y = Math.min(H.h(x, z), H.h(x + nx * hw, z + nz * hw), H.h(x - nx * hw, z - nz * hw)) + 0.12;   // the low side of the gully
      if (H.land(x, z) === 0) y = Math.max(y, 0.3);
      if (i) s += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
      P.push(x + nx * hw - ox, y, z + nz * hw - oz, x - nx * hw - ox, y, z - nz * hw - oz); U.push(0, s / TILE, it.w / TILE, s / TILE);
      if (i) { const k = i * 2; I.push(k - 2, k, k - 1, k - 1, k, k + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.setIndex(I); g.computeVertexNormals();
    const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    const m = new THREE.Mesh(g, it.k === 'R' ? mats().r : mats().s); m.position.set(ox, 0, oz); m.receiveShadow = true; m.renderOrder = 1; return m;
  }
}
