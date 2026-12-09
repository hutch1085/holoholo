// Freeway barriers (H-1, H-2, H-3, H-201): concrete barriers along the outside of the freeway, open at the ramps and
// wherever a street crosses at grade (see /tmp pipeline build_barriers.py → data/barriers.json). Drawn near the camera
// in 400 m chunks (one draw call each) and solid to the bike: you get on and off at the ramps, like everyone else.
import * as THREE from 'three';

const CHUNK = 400, NEAR = 650, FAR = 900, CELL = 32, STEP = 6;
// jersey barrier cross-section: across (+ out), up
const PROF = [[-0.31, 0], [-0.31, 0.08], [-0.11, 0.33], [-0.09, 0.84], [0.09, 0.84], [0.11, 0.33], [0.31, 0.08], [0.31, 0]];
const TOP = 0.84;
const C_LO = new THREE.Color('#9f9b90'), C_HI = new THREE.Color('#cfcbc0');
// guardrail (style 1: a bridge's approach along a river bank or a drop, see rails.js): galvanised W-beam on posts
const RAIL_LO = 0.46, RAIL_HI = 0.8, RAIL_OUT = 0.14, POST = 0.07, POST_STEP = 1.9;
const C_BEAM = new THREE.Color('#b8bdc0'), C_BEAM2 = new THREE.Color('#8e9497'), C_POST = new THREE.Color('#7d8184');

export class Barriers {
  constructor(world) {
    this.w = world; this.group = new THREE.Group(); this.group.name = 'barriers';
    this.data = null; this.loading = false; this.segs = null; this.grid = new Map(); this.chunks = new Map(); this.cells = new Map(); this.t = 0;
    this.S = []; this.SY = []; this.ST = [];   // pieces [ax, az, bx, bz]; their own heights (NaN: on the ground); style (0 jersey, 1 guardrail)
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  }
  load() {
    if (this.data || this.loading) return; this.loading = true;
    fetch('data/barriers.json').then(r => r.ok ? r.json() : null).then(d => { if (d && d.oahu) this.index(d.oahu); }).catch(() => {}).finally(() => { this.loading = false; });
  }
  index(lines) {
    this.data = lines;
    this.add(lines.map((p) => ({ pts: Array.from(p, (v) => v / 10) })), 0);
  }
  // more lines (world m): [{ pts: [x, z, …], y: [heights, or none for the ground] }], drawn in style (0 jersey, 1 guardrail).
  // Every piece goes in a 32 m grid for the bike and a 400 m chunk for drawing; chunks already drawn are drawn again
  add(lines, style = 0) {
    const S = this.S;
    for (const L of lines) {
      const p = L.pts, Y = L.y;
      for (let k = 2; k < p.length; k += 2) {
        const ax = p[k - 2], az = p[k - 1], bx = p[k], bz = p[k + 1], s = S.length / 4;
        S.push(ax, az, bx, bz); this.SY.push(Y ? Y[k / 2 - 1] : NaN, Y ? Y[k / 2] : NaN); this.ST.push(style);
        const x0 = Math.floor((Math.min(ax, bx) - 1) / CELL), x1 = Math.floor((Math.max(ax, bx) + 1) / CELL), z0 = Math.floor((Math.min(az, bz) - 1) / CELL), z1 = Math.floor((Math.max(az, bz) + 1) / CELL);
        for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const key = i * 100003 + j; let L = this.grid.get(key); if (!L) this.grid.set(key, L = []); L.push(s); }
        const ck = Math.floor((ax + bx) / 2 / CHUNK) + ',' + Math.floor((az + bz) / 2 / CHUNK); let C = this.chunks.get(ck); if (!C) this.chunks.set(ck, C = []); C.push(s);
        const m = this.cells.get(ck); if (m) { if (m !== true) { this.group.remove(m); m.geometry.dispose(); } this.cells.delete(ck); }
      }
    }
    this.segs = Float32Array.from(S); this.segY = Float32Array.from(this.SY);
  }
  update(dt, focus) {
    if (this.w.regions && this.w.regions.oahu) this.load();
    if (!this.segs) return;
    this.t -= dt; if (this.t > 0) return; this.t = 0.4;
    let built = 0;
    for (const [ck, list] of this.chunks) {
      const [i, j] = ck.split(',').map(Number), cx = (i + 0.5) * CHUNK, cz = (j + 0.5) * CHUNK, d = Math.hypot(cx - focus.x, cz - focus.z);
      const m = this.cells.get(ck);
      if (!m && d < NEAR + CHUNK * 0.71 && !built) { const mesh = this.build(list, i * CHUNK, j * CHUNK); this.cells.set(ck, mesh || true); if (mesh) this.group.add(mesh); built++; }
      else if (m && d > FAR + CHUNK * 0.71) { if (m !== true) { this.group.remove(m); m.geometry.dispose(); } this.cells.delete(ck); }
    }
  }
  build(list, ox, oz) {
    const H = this.w.heights, P = [], N = [], C = [], I = [], S = this.segs, nP = PROF.length;
    for (const s of list) {
      const ax = S[s * 4], az = S[s * 4 + 1], bx = S[s * 4 + 2], bz = S[s * 4 + 3], L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue;
      const tx = (bx - ax) / L, tz = (bz - az) / L, nx = tz, nz = -tx, n = Math.max(1, Math.ceil(L / STEP));
      const ya = this.segY[s * 2], yb = this.segY[s * 2 + 1];
      if (this.ST[s] === 1) { this.rail(P, N, C, I, ax, az, bx, bz, ya, yb, ox, oz); continue; }
      // one ring of the profile per station, flat-shaded faces (two vertices per edge)
      const ring = [];
      for (let q = 0; q <= n; q++) {
        const x = ax + (bx - ax) * q / n, z = az + (bz - az) * q / n, y = Number.isNaN(ya) ? H.h(x, z) - 0.06 : ya + (yb - ya) * q / n - 0.06; ring.push([x, y, z]);
      }
      for (let e = 0; e < nP - 1; e++) {
        const [u0, v0] = PROF[e], [u1, v1] = PROF[e + 1];
        const du = u1 - u0, dv = v1 - v0, l = Math.hypot(du, dv) || 1, fu = -dv / l, fv = du / l;   // the face's outward normal in the profile plane (the profile runs clockwise)
        const wx = nx * fu, wy = fv, wz = nz * fu;
        const c0 = C_LO.clone().lerp(C_HI, Math.min(1, v0 / TOP + 0.15)), c1 = C_LO.clone().lerp(C_HI, Math.min(1, v1 / TOP + 0.15));
        const base = P.length / 3;
        for (const [x, y, z] of ring) {
          P.push(x + nx * u0 - ox, y + v0, z + nz * u0 - oz, x + nx * u1 - ox, y + v1, z + nz * u1 - oz);
          N.push(wx, wy, wz, wx, wy, wz); C.push(c0.r, c0.g, c0.b, c1.r, c1.g, c1.b);
        }
        for (let q = 0; q < n; q++) {
          const a = base + q * 2, b = a + 1, c = a + 2, d = a + 3;
          // winding: front face along the face normal
          const p0 = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], p1 = [P[c * 3], P[c * 3 + 1], P[c * 3 + 2]], p2 = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]];
          const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
          const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
          if (fx * wx + fy * wy + fz * wz >= 0) I.push(a, c, b, b, c, d); else I.push(a, b, c, b, d, c);
        }
      }
      // end caps (cheap: the barrier's two ends)
      for (const [end, sgn] of [[ring[0], -1], [ring[ring.length - 1], 1]]) {
        const base = P.length / 3, [x, y, z] = end;
        for (const [u, v] of PROF) { P.push(x + nx * u - ox, y + v, z + nz * u - oz); N.push(tx * sgn, 0, tz * sgn); C.push(C_HI.r * 0.9, C_HI.g * 0.9, C_HI.b * 0.9); }
        // fan from the first corner, wound to face out along the barrier
        const q0 = base * 3, q1 = (base + 1) * 3, q2 = (base + 3) * 3;
        const ux = P[q1] - P[q0], uy = P[q1 + 1] - P[q0 + 1], uz = P[q1 + 2] - P[q0 + 2], vx = P[q2] - P[q0], vy = P[q2 + 1] - P[q0 + 1], vz = P[q2 + 2] - P[q0 + 2];
        const flip = ((uy * vz - uz * vy) * tx + (ux * vy - uy * vx) * tz) * sgn < 0;
        for (let k = 1; k < nP - 1; k++) { if (!flip) I.push(base, base + k, base + k + 1); else I.push(base, base + k + 1, base + k); }
      }
    }
    if (!P.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setIndex(P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(I, 1) : new THREE.Uint16BufferAttribute(I, 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, this.mat); m.position.set(ox, 0, oz); m.matrixAutoUpdate = false; m.updateMatrix(); m.receiveShadow = true;
    return m;
  }
  // a guardrail piece: posts every ~1.9 m and the beam bolted to their road side (+n is out, away from the road)
  rail(P, N, C, I, ax, az, bx, bz, ya, yb, ox, oz) {
    const H = this.w.heights, L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L, nx = tz, nz = -tx;
    const yAt = (q) => { const x = ax + (bx - ax) * q, z = az + (bz - az) * q; return Number.isNaN(ya) ? H.h(x, z) : ya + (yb - ya) * q; };
    const quad = (p0, p1, p2, p3, nrm, col) => {
      const b = P.length / 3;
      for (const p of [p0, p1, p2, p3]) { P.push(p[0] - ox, p[1], p[2] - oz); N.push(nrm[0], nrm[1], nrm[2]); C.push(col.r, col.g, col.b); }
      // wound to face along nrm
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
      const f = (uy * vz - uz * vy) * nrm[0] + (uz * vx - ux * vz) * nrm[1] + (ux * vy - uy * vx) * nrm[2];
      if (f >= 0) I.push(b, b + 1, b + 2, b, b + 2, b + 3); else I.push(b, b + 2, b + 1, b, b + 3, b + 2);
    };
    // the beam, in ~3 m pieces following the ground (or the given heights): a face to the road, a darker back, a top lip
    const n = Math.max(1, Math.ceil(L / 3));
    for (let q = 0; q < n; q++) {
      const q0 = q / n, q1 = (q + 1) / n, x0 = ax + (bx - ax) * q0, z0 = az + (bz - az) * q0, x1 = ax + (bx - ax) * q1, z1 = az + (bz - az) * q1, y0 = yAt(q0), y1 = yAt(q1);
      const fx0 = x0 - nx * RAIL_OUT, fz0 = z0 - nz * RAIL_OUT, fx1 = x1 - nx * RAIL_OUT, fz1 = z1 - nz * RAIL_OUT;
      const kx0 = fx0 + nx * 0.07, kz0 = fz0 + nz * 0.07, kx1 = fx1 + nx * 0.07, kz1 = fz1 + nz * 0.07;
      // the W: two bulges, as a face in two bands with a crease (lit a touch differently)
      const ym0 = y0 + (RAIL_LO + RAIL_HI) / 2, ym1 = y1 + (RAIL_LO + RAIL_HI) / 2;
      quad([fx0, y0 + RAIL_LO, fz0], [fx1, y1 + RAIL_LO, fz1], [fx1, ym1, fz1], [fx0, ym0, fz0], [-nx * 0.97, -0.24, -nz * 0.97], C_BEAM);
      quad([fx0, ym0, fz0], [fx1, ym1, fz1], [fx1, y1 + RAIL_HI, fz1], [fx0, y0 + RAIL_HI, fz0], [-nx * 0.97, 0.24, -nz * 0.97], C_BEAM);
      quad([kx0, y0 + RAIL_LO, kz0], [kx0, y0 + RAIL_HI, kz0], [kx1, y1 + RAIL_HI, kz1], [kx1, y1 + RAIL_LO, kz1], [nx, 0, nz], C_BEAM2);
      quad([fx0, y0 + RAIL_HI, fz0], [fx1, y1 + RAIL_HI, fz1], [kx1, y1 + RAIL_HI, kz1], [kx0, y0 + RAIL_HI, kz0], [0, 1, 0], C_BEAM);
    }
    // posts behind the beam, down into the ground
    const np = Math.max(1, Math.round(L / POST_STEP));
    for (let q = 0; q <= np; q++) {
      const t = q / np, x = ax + (bx - ax) * t + nx * (0.07 - RAIL_OUT + POST + 0.02), z = az + (bz - az) * t + nz * (0.07 - RAIL_OUT + POST + 0.02), y = yAt(t), g = Math.min(y, H.h(x, z)) - 0.3, top = y + RAIL_HI - 0.04;
      const c = [[-POST, -POST], [POST, -POST], [POST, POST], [-POST, POST]].map(([u, v]) => [x + tx * u + nx * v, z + tz * u + nz * v]);
      for (let k = 0; k < 4; k++) {
        const [x0, z0] = c[k], [x1, z1] = c[(k + 1) % 4], ex = x1 - x0, ez = z1 - z0, l = Math.hypot(ex, ez) || 1;
        quad([x0, g, z0], [x1, g, z1], [x1, top, z1], [x0, top, z0], [ez / l, 0, -ex / l], C_POST);
      }
      quad([c[0][0], top, c[0][1]], [c[1][0], top, c[1][1]], [c[2][0], top, c[2][1]], [c[3][0], top, c[3][1]], [0, 1, 0], C_POST);
    }
  }
  // the bike against a barrier: push-out normal and depth, or null. Only at barrier height (bridges over it, jumps over it)
  // (ox, oz: where the bike was a step ago. At 150 km/h a bike moves ~2 m a step: it could be just inside the line one
  // step and just outside the next, and was then pushed on out the far side, through the rail. A move that crosses a
  // piece is put back on the side it came from)
  collide(x, z, r, y, ox, oz) {
    if (!this.segs) return null;
    const S = this.segs, L = this.grid.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL)); if (!L) return null;
    let best = null;
    for (const s of L) {
      const ax = S[s * 4], az = S[s * 4 + 1], bx = S[s * 4 + 2], bz = S[s * 4 + 3], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9;
      if (ox !== undefined) {
        const c0 = dx * (oz - az) - dz * (ox - ax), c1 = dx * (z - az) - dz * (x - ax);
        if (c0 * c1 < 0) {
          const u = c0 / (c0 - c1), ix = ox + (x - ox) * u, iz = oz + (z - oz) * u, tt = ((ix - ax) * dx + (iz - az) * dz) / l2;
          if (tt >= -0.02 && tt <= 1.02) {
            if (y !== undefined) { const Y = this.segY, ya = Y[s * 2], gy = Number.isNaN(ya) ? this.w.heights.h(ix, iz) : ya + (Y[s * 2 + 1] - ya) * Math.max(0, Math.min(1, tt)); if (y > gy + (this.ST[s] === 1 ? 2.4 : TOP + 0.25) || y < gy - 2.5) continue; }
            const l = Math.sqrt(l2), n0x = -dz / l, n0z = dx / l, sg = c0 > 0 ? 1 : -1, depth = Math.abs((x - ax) * n0x + (z - az) * n0z) + r + 0.22;
            if (!best || depth > best.depth) best = { nx: n0x * sg, nz: n0z * sg, depth, tx: dx / l, tz: dz / l };
            continue;
          }
        }
      }
      let t = ((x - ax) * dx + (z - az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + dx * t, pz = az + dz * t, ex = x - px, ez = z - pz, d = Math.hypot(ex, ez), reach = r + 0.22;
      if (d >= reach || (best && reach - d <= best.depth)) continue;
      if (y !== undefined) { const Y = this.segY, ya = Y[s * 2], gy = Number.isNaN(ya) ? this.w.heights.h(px, pz) : ya + (Y[s * 2 + 1] - ya) * t; if (y > gy + (this.ST[s] === 1 ? 2.4 : TOP + 0.25) || y < gy - 2.5) continue; }   // (a guardrail by a river: no jumping it off a crest at 140 km/h either)
      // which side: straight out from the barrier, or (dead on it) the side the bike came from
      let nx, nz; if (d > 1e-4) { nx = ex / d; nz = ez / d; } else { const l = Math.sqrt(l2); nx = dz / l; nz = -dx / l; }
      best = { nx, nz, depth: reach - d, tx: dx / Math.sqrt(l2), tz: dz / Math.sqrt(l2) };
    }
    return best;
  }
}
