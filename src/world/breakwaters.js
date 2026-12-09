// Harbour breakwaters and moles: rubble mounds of basalt boulders, from the map's breakwater outlines. In the terrain they
// were too thin for the 9 m coast grid — Hilo's 3 km breakwater lay under the water as a faint line, the Ala Wai mole's
// seaward edge came out as a black sawtooth — so each is built as its own mound: a height field over the outline every
// 2 m, about 2.4 m above the sea along its crest, rubble slopes of about 1:1.4 that run on under the water past the
// outline, lumpy with boulders, basalt grey and darker where the waves wet it. The ground under it is pulled below it.
import * as THREE from 'three';

const S = 2, CREST = 2.4, SLOPE = 0.72, OUT = 3.2, C = 64;   // grid step; crest; slope; how far past the outline the toe runs; index cell
const KEY = (i, j) => i * 1048576 + j + 524288, KI = (k) => Math.floor(k / 1048576), KJ = (k, i) => k - i * 1048576 - 524288;   // (grid keys: j may be negative)
const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
let MAT = null;

export class Breakwaters {
  constructor(list, heights) {
    this.H = heights; this.items = []; this.cells = new Map();
    this.group = new THREE.Group(); this.group.name = 'breakwaters';
    for (const b of list) this.prep(b);
  }
  prep(b) {
    const rings = [b.ring, ...(b.holes || [])], E = [];
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const r of rings) for (let i = 0; i < r.length; i++) {
      const a = r[i], c = r[(i + 1) % r.length]; E.push(a[0], a[1], c[0], c[1]);
      x0 = Math.min(x0, a[0]); z0 = Math.min(z0, a[1]); x1 = Math.max(x1, a[0]); z1 = Math.max(z1, a[1]);
    }
    const it = { E, rings, b: [x0 - OUT - S, z0 - OUT - S, x1 + OUT + S, z1 + OUT + S], ecell: new Map(), V: new Map(), mesh: null };
    // edges by 8 m cell, for distances
    for (let k = 0; k < E.length; k += 4) {
      const ax = E[k], az = E[k + 1], bx = E[k + 2], bz = E[k + 3], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 4));
      for (let q = 0; q <= n; q++) { const x = ax + (bx - ax) * q / n, z = az + (bz - az) * q / n, key = Math.floor(x / 8) * 65536 + Math.floor(z / 8); let l = it.ecell.get(key); if (!l) it.ecell.set(key, l = []); if (l[l.length - 1] !== k) l.push(k); }
    }
    // the grid vertices on and around the mound: within OUT+S of an edge, or inside (scanlines)
    const gi0 = Math.floor(it.b[0] / S), gj0 = Math.floor(it.b[1] / S), gi1 = Math.ceil(it.b[2] / S), gj1 = Math.ceil(it.b[3] / S);
    const R = Math.ceil((OUT + S) / S), V = it.V;
    for (let k = 0; k < E.length; k += 4) {
      const ax = E[k], az = E[k + 1], bx = E[k + 2], bz = E[k + 3], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / S));
      for (let q = 0; q <= n; q++) {
        const ci = Math.round((ax + (bx - ax) * q / n) / S), cj = Math.round((az + (bz - az) * q / n) / S);
        for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) { const key = KEY(ci + di, cj + dj); if (!V.has(key)) V.set(key, null); }
      }
    }
    for (let j = gj0; j <= gj1; j++) {
      const z = j * S, xs = [];
      for (let k = 0; k < E.length; k += 4) { const az = E[k + 1], bz = E[k + 3]; if ((az > z) !== (bz > z)) xs.push(E[k] + (z - az) / (bz - az) * (E[k + 2] - E[k])); }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) for (let i = Math.ceil(xs[q] / S); i <= Math.floor(xs[q + 1] / S); i++) { const key = KEY(i, j); if (!V.has(key)) V.set(key, null); }
    }
    for (const key of V.keys()) {
      const i = KI(key), j = KJ(key, i), x = i * S, z = j * S, d = this.sd(it, x, z);
      if (d < -OUT - S * 0.75) { V.delete(key); continue; }
      const up = Math.min(CREST, d * SLOPE), rough = (hash(i, j) - 0.5) * 0.55 * Math.min(1, Math.max(0, (d + 0.6) / 1.2));
      V.set(key, up + rough);
    }
    this.items.push(it);
    const k0 = this.items.length - 1;
    for (let cx = Math.floor(it.b[0] / C); cx <= Math.floor(it.b[2] / C); cx++) for (let cz = Math.floor(it.b[1] / C); cz <= Math.floor(it.b[3] / C); cz++) { const key = cx * 65536 + cz; let l = this.cells.get(key); if (!l) this.cells.set(key, l = []); l.push(k0); }
  }
  // signed distance to the outline: positive inside
  sd(it, x, z) {
    let inside = false;
    for (const r of it.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside; }
    let best = 1e9; const cx = Math.floor(x / 8), cz = Math.floor(z / 8), E = it.E;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const l = it.ecell.get((cx + dx) * 65536 + cz + dz); if (!l) continue;
      for (const k of l) { const ax = E[k], az = E[k + 1], ex = E[k + 2] - ax, ez = E[k + 3] - az, L2 = ex * ex + ez * ez; let t = L2 > 0 ? ((x - ax) * ex + (z - az) * ez) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const d = Math.hypot(ax + ex * t - x, az + ez * t - z); if (d < best) best = d; }
    }
    if (best > 1e8) best = 12;   // (deep inside a wide mound: no edge within 8–16 m)
    return inside ? best : -best;
  }
  // mound surface at (x, z) (bilinear between its grid points), or null off it
  at(x, z) {
    const l = this.cells.get(Math.floor(x / C) * 65536 + Math.floor(z / C)); if (!l) return null;
    const fi = x / S, fj = z / S, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
    let best = null;
    for (const k of l) {
      const V = this.items[k].V, a = V.get(KEY(i, j)), b = V.get(KEY(i + 1, j)), c = V.get(KEY(i, j + 1)), d = V.get(KEY(i + 1, j + 1));
      if (a === undefined || b === undefined || c === undefined || d === undefined) continue;
      const y = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v; if (best === null || y > best) best = y;
    }
    return best;
  }
  hits(x, z) { const y = this.at(x, z); return y !== null && y > -0.5; }   // a boat's hull on the rocks
  // meshes for the mounds within reach of the player (they are cheap: Hilo's 3 km one is ~25,000 vertices)
  update(focus, reach = 4500) {
    for (const it of this.items) {
      const b = it.b, d = Math.hypot(Math.max(b[0] - focus.x, 0, focus.x - b[2]), Math.max(b[1] - focus.z, 0, focus.z - b[3]));
      if (!it.mesh && d < reach) { it.mesh = this.build(it); if (it.mesh) this.group.add(it.mesh); }
      else if (it.mesh && d > reach * 1.4) { this.group.remove(it.mesh); it.mesh.geometry.dispose(); it.mesh = null; }
    }
  }
  build(it) {
    const V = it.V, idx = new Map(), P = [], Cc = [], I = [];
    const ox = Math.round((it.b[0] + it.b[2]) / 2), oz = Math.round((it.b[1] + it.b[3]) / 2);
    const vert = (i, j) => {
      const key = KEY(i, j); let n = idx.get(key); if (n !== undefined) return n;
      const y = V.get(key); n = P.length / 3; idx.set(key, n); P.push(i * S - ox, y, j * S - oz);
      const h = hash(j + 7, i - 3), wet = 1 - Math.min(1, Math.max(0, (y - 0.1) / 0.7)), g = (0.28 + 0.2 * h) * (1 - 0.38 * wet);
      Cc.push(g * 1.02, g, g * 0.94); return n;
    };
    for (const key of V.keys()) {
      const i = KI(key), j = KJ(key, i);
      const a = V.get(key), b = V.get(KEY(i + 1, j)), c = V.get(KEY(i, j + 1)), d = V.get(KEY(i + 1, j + 1));
      if (b === undefined || c === undefined || d === undefined) continue;
      if (Math.max(a, b, c, d) < -1.2) continue;   // all under the water: nothing to see
      const A = vert(i, j), B = vert(i + 1, j), Cv = vert(i, j + 1), D = vert(i + 1, j + 1);
      if ((i + j) & 1) I.push(A, Cv, B, B, Cv, D); else I.push(A, Cv, D, A, D, B);
    }
    if (!I.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); g.setIndex(I);
    g.computeVertexNormals();
    MAT ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, flatShading: true });
    const m = new THREE.Mesh(g, MAT); m.position.set(ox, 0, oz); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.name = 'breakwater';
    return m;
  }
}
