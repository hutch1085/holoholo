// Lane markings near the camera as real geometry. Painted into the terrain textures they were ~0.6 px lines on a
// 0.56 m/px leaf texture, so up close every dash smeared into a metre-wide yellow blur. Here each dash is a thin quad
// laid on the terrain mesh's own surface (same 33x33 grid and triangle split the leaf nodes use), rebuilt as you move.
// The finest terrain leaves no longer paint markings; coarser ones (well beyond this radius) still do.
import * as THREE from 'three';
import { RW } from './roads.js';

const R = 300, MOVE = 90, LIFT = 0.035, N = 32, MAXV = 150000 * 18;
// class -> markings: [lateral offset (m, or 'edge'), width, dash on, dash off (0 = solid), colour]
const YEL = '#e8c33a', WHT = '#f2f2ee';
const SPEC = {
  0: [[0, 0.22, 3, 9, WHT], ['edge', 0.22, 0, 0, WHT]], 1: [[0, 0.22, 3, 9, WHT], ['edge', 0.22, 0, 0, WHT]],
  2: [[0, 0.2, 6, 6, YEL]], 3: [[0, 0.2, 6, 6, YEL]], 4: [[0, 0.2, 6, 6, YEL]],
  8: [[0, 0.9, 30, 20, WHT]], 9: [[0, 0.3, 0, 0, YEL]],
};
// one carriageway of a divided road: a white lane divider, a white edge line outside and, as on every divided highway in
// the islands, a yellow one along the median ('med': coloured by which side the twin carriageway runs on)
const TWSPEC = [[0, 0.2, 3, 9, WHT], ['edge', 0.22, 0, 0, 'med']];

// how far a road's lines stop short of one end: at a junction (two or more other roads end there), half the widest of
// them plus a metre; where a road just carries on (one other end), nothing
function junctionTrim(net, x, z, self) {
  let n = 0, w = 0; const xy = net.xy;
  for (const f of net.query(x - 1, z - 1, x + 1, z + 1, false)) {
    if (f === self) continue;
    const s = net.es[f], m = net.np[f], l = s + m - 1;
    if ((Math.abs(xy[s * 2] - x) < 0.5 && Math.abs(xy[s * 2 + 1] - z) < 0.5) || (Math.abs(xy[l * 2] - x) < 0.5 && Math.abs(xy[l * 2 + 1] - z) < 0.5)) { n++; w = Math.max(w, net.ew ? net.ew[f] : RW[net.ec[f]] || 0); }
  }
  return n >= 2 ? w / 2 + 1 : 0;
}
export class RoadMarks {
  constructor(world) {
    this.w = world; this.cx = 1e9; this.cz = 1e9; this.zmax = 0;
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = 1;
    world.scene.add(this.mesh);
    this.cache = new Map();   // grid-vertex heights, so neighbouring dashes don't resample the DEM
  }
  // height of the rendered leaf-terrain surface at (x, z): the node grid's triangle, split b-c like terrain.js
  meshH(x, z) {
    const P = this.w.P, zz = this.zmax === 17 && this.w.heights.benchAt(x, z) ? 18 : this.zmax, n = 2 ** zz, size = P.K / n, step = size / N;   // (road beds have 4.5 m leaves)
    const tx = Math.floor((x / P.K + P.MX0) * n), ty = Math.floor((z / P.K + P.MY0) * n);
    const bx = (tx / n - P.MX0) * P.K, bz = (ty / n - P.MY0) * P.K;
    const fi = (x - bx) / step, fj = (z - bz) / step, i = Math.min(N - 1, Math.max(0, Math.floor(fi))), j = Math.min(N - 1, Math.max(0, Math.floor(fj)));
    const fx = fi - i, fz = fj - j;
    const H = (ii, jj) => {
      const gx = bx + ii * step, gz = bz + jj * step, k = Math.round(gx * 4) + ':' + Math.round(gz * 4);
      let h = this.cache.get(k); if (h === undefined) { h = this.w.heights.h(gx, gz, true); this.cache.set(k, h); } return h;
    };
    const hb = H(i + 1, j), hc = H(i, j + 1);
    if (fx + fz < 1) { const ha = H(i, j); return ha + (hb - ha) * fx + (hc - ha) * fz; }
    const hd = H(i + 1, j + 1); return hd + (hc - hd) * (1 - fx) + (hb - hd) * (1 - fz);
  }
  // rebuilds run a few milliseconds per frame (a full rebuild is ~10-25 ms, too long for one phone frame)
  update(focus, budget = 3) {
    const T = this.w.terrain; if (!T) return;
    const zmax = T.maxZ || 17;
    const hg = this.w.heights.gen;   // (the ground changed under the lines: a region came in, road beds were cut)
    if (!this.job && (zmax !== this.zmax || hg !== this.hgen || Math.hypot(focus.x - this.cx, focus.z - this.cz) >= MOVE)) {
      if (zmax !== this.zmax || hg !== this.hgen || this.cache.size > 60000) this.cache.clear();
      this.zmax = zmax; this.hgen = hg; this.cx = focus.x; this.cz = focus.z;
      this.job = this.build(focus.x, focus.z);
    }
    if (this.job) { const t0 = performance.now(); while (performance.now() - t0 < budget) { if (this.job.next().done) { this.job = null; break; } } }
  }
  *build(cx, cz) {
    const pos = [], col = [], nor = [], C = new THREE.Color();
    const quad = (ax, az, bx, bz, w, rgb) => {
      if (pos.length >= MAXV) return;   // 150k quads at most
      const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 0.05) return;
      const nx = -dz / L * w / 2, nz = dx / L * w / 2;
      const P = [[ax + nx, az + nz], [ax - nx, az - nz], [bx - nx, bz - nz], [bx + nx, bz + nz]];
      const Y = P.map(([x, z]) => this.meshH(x, z) + LIFT);
      // lit like the road under it: the strip's own plane normal, pointing up
      const e1x = P[2][0] - P[0][0], e1y = Y[2] - Y[0], e1z = P[2][1] - P[0][1], e2x = P[1][0] - P[3][0], e2y = Y[1] - Y[3], e2z = P[1][1] - P[3][1];
      let ux = e1y * e2z - e1z * e2y, uy = e1z * e2x - e1x * e2z, uz = e1x * e2y - e1y * e2x; const ul = Math.hypot(ux, uy, uz) || 1;
      if (uy < 0) { ux = -ux; uy = -uy; uz = -uz; } ux /= ul; uy /= ul; uz /= ul;
      // counter-clockwise seen from above, so the front face (and its normal) points up
      for (const k of [0, 2, 1, 0, 3, 2]) { pos.push(P[k][0], Y[k], P[k][1]); nor.push(ux, uy, uz); col.push(rgb.r, rgb.g, rgb.b); }
    };
    for (const net of this.w.roadNets()) {
      const es = net.query(cx - R, cz - R, cx + R, cz + R, false), st = net.structs, xy = net.xy;
      for (const e of es) {
        const c = net.ec[e], tw = net.tw ? net.tw[e] : 0, spec = tw && c <= 3 ? TWSPEC : SPEC[c], W = net.ew ? net.ew[e] : RW[c]; if (!spec || (net.ef[e] & 26) || (st && st.elev && st.elev[e])) continue;   // (no lines on a road that's gone, or on dirt)
        yield;
        const s0 = net.es[e], np = net.np[e];
        // lines stop at the edge of the road they meet: through a junction the centre line ran on to the middle of the
        // crossing street (a yellow bar across Wilder Ave, out Punahou's gate)
        let Lt = 0; for (let k = 0; k < np - 1; k++) { const L = Math.hypot(xy[(s0 + k + 1) * 2] - xy[(s0 + k) * 2], xy[(s0 + k + 1) * 2 + 1] - xy[(s0 + k) * 2 + 1]); if (L >= 0.01 && L < 50000) Lt += L; }
        const t0 = junctionTrim(net, xy[s0 * 2], xy[s0 * 2 + 1], e), t1 = Lt - junctionTrim(net, xy[(s0 + np - 1) * 2], xy[(s0 + np - 1) * 2 + 1], e);
        if (t1 - t0 < 1) continue;
        for (const [off0, w, on, offL, hex] of spec) {
          const sides = off0 === 'edge' ? [(W - 1.45) / 2, -(W - 1.45) / 2] : [off0];
          for (const off of sides) {
            C.set(hex === 'med' ? (Math.sign(off) === tw ? YEL : WHT) : hex); const rgb = { r: C.r, g: C.g, b: C.b };   // (the offset runs to the right of the line's direction for off > 0, the side tw names)
            // dashes are the intervals [i*per, i*per + on] of distance along the line, so every loop below is bounded.
            // (The first version walked a running phase; float rounding could leave it 1e-15 short of a dash end
            // that s + step could no longer reach, and the loop spun forever, freezing the page.)
            const per = on + offL; let d0 = 0;
            for (let k = 0; k < np - 1; k++) {
              let ax = xy[(s0 + k) * 2], az = xy[(s0 + k) * 2 + 1], bx = xy[(s0 + k + 1) * 2], bz = xy[(s0 + k + 1) * 2 + 1];
              const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
              if (!(L >= 0.01 && L < 50000)) continue;   // also rejects NaN / Infinity
              const sd = d0; d0 += L;
              const ux = dx / L, uz = dz / L;
              if (off) { ax += -uz * off; az += ux * off; bx += -uz * off; bz += ux * off; }
              // only the part of the segment within the radius
              const tc = (cx - ax) * ux + (cz - az) * uz, px = ax + ux * tc - cx, pz = az + uz * tc - cz, dp = Math.hypot(px, pz);
              if (dp > R) continue;
              const half = Math.sqrt(R * R - dp * dp), lo = Math.max(0, tc - half, t0 - sd), hi = Math.min(L, tc + half, t1 - sd);
              if (hi - lo < 0.05) continue;
              if (!on) {
                const n = Math.ceil((hi - lo) / 3);
                for (let i = 0; i < n; i++) { const a = lo + i * 3, b = Math.min(hi, a + 3); quad(ax + ux * a, az + uz * a, ax + ux * b, az + uz * b, w, rgb); }
                continue;
              }
              for (let i = Math.floor((sd + lo) / per), i1 = Math.floor((sd + hi) / per); i <= i1; i++) {
                const a = Math.max(lo, i * per - sd), b = Math.min(hi, i * per + on - sd);
                if (b - a > 0.05) quad(ax + ux * a, az + uz * a, ax + ux * b, az + uz * b, w, rgb);
              }
            }
          }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.mesh.geometry.dispose(); this.mesh.geometry = g; this.tris = pos.length / 9;
  }
}
