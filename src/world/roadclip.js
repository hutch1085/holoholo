// Keeping building footprints off the drawn road. The map's footprints and road centrelines were traced separately and
// are often a few metres apart (Pūpūkea's shops sat 4.5 m into Kam Hwy's drawn width: a wall the bike hit), and the
// roads are drawn wider than some of them were traced for. A footprint that pokes into a drivable road's drawn width is
// pulled back to its edge (a box shrinks square to its own walls, so a house keeps its gable); one that straddles the
// road (drive-throughs, porte-cochères: raised in the data, or a gate house) is left alone; a small one that was mostly
// in the road goes (a shed or a kiosk); anything bigger that can't be trimmed cleanly stays exactly as it was.

const MARGIN = 0.35;   // clear of the edge line, so a wheel on the edge doesn't clip a wall

// road pieces near a footprint's box: [ax, az, bx, bz, hw] (hw: half the drawn width, plus the margin)
export function roadSegsNear(net, x0, z0, x1, z1) {
  const out = []; if (!net) return out;
  const xy = net.xy;
  for (const e of net.query(x0 - 14, z0 - 14, x1 + 14, z1 + 14)) {
    if (net.ea[e] < 0 || net.ec[e] > 5 || (net.ef[e] & 3)) continue;   // removed; service lanes, tracks, paths; bridges, tunnels
    // an unnamed residential-class piece is mostly a driveway, a parking aisle or an 'unknown' stub ending at a door:
    // drawn as a street, but cutting buildings back for it changed more than it fixed (Kalihi Kai's warehouses, a
    // Waimalu block that went altogether)
    if (net.ec[e] === 5 && net.en && !net.en[e]) continue;
    const hw = (net.ew ? net.ew[e] : 7) / 2 + MARGIN, s = net.es[e], n = net.np[e];
    for (let k = 0; k < n - 1; k++) {
      const ax = xy[(s + k) * 2], az = xy[(s + k) * 2 + 1], bx = xy[(s + k + 1) * 2], bz = xy[(s + k + 1) * 2 + 1];
      if (Math.max(ax, bx) < x0 - hw || Math.min(ax, bx) > x1 + hw || Math.max(az, bz) < z0 - hw || Math.min(az, bz) > z1 + hw) continue;
      out.push([ax, az, bx, bz, hw]);
    }
  }
  return out;
}

// all the cell's road pieces in 32 m buckets, so each footprint only looks at the few near it
export class RoadSegGrid {
  constructor(net, x0, z0, x1, z1) {
    this.B = new Map(); this.n = 0;
    for (const sg of roadSegsNear(net, x0, z0, x1, z1)) {
      const [ax, az, bx, bz, hw] = sg; this.n++;
      const i0 = Math.floor((Math.min(ax, bx) - hw) / 32), i1 = Math.floor((Math.max(ax, bx) + hw) / 32), j0 = Math.floor((Math.min(az, bz) - hw) / 32), j1 = Math.floor((Math.max(az, bz) + hw) / 32);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i * 100003 + j; let L = this.B.get(k); if (!L) this.B.set(k, L = []); L.push(sg); }
    }
  }
  // the pieces whose drawn width reaches the circle (x, z, r)
  near(x, z, r) {
    if (!this.n) return [];
    const out = [], v = this.v = (this.v || 0) + 1;
    for (let i = Math.floor((x - r) / 32); i <= Math.floor((x + r) / 32); i++) for (let j = Math.floor((z - r) / 32); j <= Math.floor((z + r) / 32); j++) {
      const L = this.B.get(i * 100003 + j); if (!L) continue;
      for (const sg of L) {
        if (sg.v === v) continue; sg.v = v;
        const dx = sg[2] - sg[0], dz = sg[3] - sg[1], L2 = dx * dx + dz * dz || 1e-9; let t = ((x - sg[0]) * dx + (z - sg[1]) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = x - sg[0] - dx * t, ez = z - sg[1] - dz * t, R = r + sg[4];
        if (ex * ex + ez * ez < R * R) out.push(sg);
      }
    }
    return out;
  }
}

function inside(x, z, p) {
  let ins = false; const n = p.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) { const xi = p[i * 2], zi = p[i * 2 + 1], xj = p[j * 2], zj = p[j * 2 + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins; }
  return ins;
}
export function area(p) { let A = 0; const n = p.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) A += p[j * 2] * p[i * 2 + 1] - p[i * 2] * p[j * 2 + 1]; return Math.abs(A) / 2; }
// distance from a point to a segment; the nearest point is left in QX, QZ (no array per call: the trim loops make
// hundreds of thousands of these while a town's cells decode, on the main thread)
let QX = 0, QZ = 0;
function segD(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9; let t = ((px - ax) * dx + (pz - az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
  QX = ax + dx * t; QZ = az + dz * t; const ex = px - QX, ez = pz - QZ; return Math.sqrt(ex * ex + ez * ez);
}
const orient = (px, pz, qx, qz, rx, rz) => Math.sign((qx - px) * (rz - pz) - (qz - pz) * (rx - px));
function crosses(ax, az, bx, bz, cx, cz, dx, dz) {
  return orient(ax, az, bx, bz, cx, cz) * orient(ax, az, bx, bz, dx, dz) < 0 && orient(cx, cz, dx, dz, ax, az) * orient(cx, cz, dx, dz, bx, bz) < 0;
}
function selfCross(p) {
  const n = p.length / 2; if (n > 48) return false;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const b = (i + 1) % n, d = (j + 1) % n;
    if (crosses(p[i * 2], p[i * 2 + 1], p[b * 2], p[b * 2 + 1], p[j * 2], p[j * 2 + 1], p[d * 2], p[d * 2 + 1])) return true;
  }
  return false;
}
// the outline as points every ≤ 1 m (so a wall the road passes mid-way is caught, not just its corners)
function dense(p, step = 1) {
  const out = [], n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const ax = p[i * 2], az = p[i * 2 + 1], j = (i + 1) % n, bx = p[j * 2], bz = p[j * 2 + 1], k = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let s = 0; s < k; s++) out.push(ax + (bx - ax) * s / k, az + (bz - az) * s / k);
  }
  return out;
}

// 'none', 'straddle' (a road's own line runs through the footprint), or 'hit' (some of it is inside a drawn road)
export function intrusion(pts, segs) {
  if (!segs.length) return 'none';
  const n = pts.length / 2;
  for (const [ax, az, bx, bz] of segs) {
    if (inside(ax, az, pts) || inside(bx, bz, pts) || inside((ax + bx) / 2, (az + bz) / 2, pts)) return 'straddle';
    for (let i = 0, j = n - 1; i < n; j = i++) if (crosses(ax, az, bx, bz, pts[j * 2], pts[j * 2 + 1], pts[i * 2], pts[i * 2 + 1])) return 'straddle';
  }
  const D = dense(pts);
  for (const [ax, az, bx, bz, hw] of segs) for (let i = 0; i < D.length; i += 2) if (segD(D[i], D[i + 1], ax, az, bx, bz) < hw - 0.05) return 'hit';
  return 'none';
}

// a polygon's outline pushed out of every road's drawn width: new points, or null if what's left isn't a building
export function pushOut(pts, segs) {
  const P = dense(pts, 2), A0 = area(pts);
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (let i = 0; i < P.length; i += 2) for (const [ax, az, bx, bz, hw] of segs) {
      const d = segD(P[i], P[i + 1], ax, az, bx, bz);
      if (d >= hw - 0.02) continue;
      const qx = QX, qz = QZ;
      let nx, nz; if (d > 1e-3) { nx = (P[i] - qx) / d; nz = (P[i + 1] - qz) / d; } else { const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1; nx = dz / l; nz = -dx / l; }
      P[i] = qx + nx * hw; P[i + 1] = qz + nz * hw; moved = true;
    }
    if (!moved) break;
  }
  // two points pushed onto the same spot (the last one of a wall and the corner after it) count once: as a pair, each
  // looked like a point on a straight line and both went, corner and all, and the wall's whole run went with them —
  // that's what cut a Kula building diagonally in half and turned others inside out (and so dropped them)
  const R = [];
  for (let i = 0; i < P.length; i += 2) { const n = R.length; if (n && Math.abs(R[n - 2] - P[i]) < 0.05 && Math.abs(R[n - 1] - P[i + 1]) < 0.05) continue; R.push(P[i], P[i + 1]); }
  if (R.length > 6 && Math.abs(R[0] - R[R.length - 2]) < 0.05 && Math.abs(R[1] - R[R.length - 1]) < 0.05) R.length -= 2;
  // drop the in-between points that ended up on a straight wall again
  const Q = [], m = R.length / 2;
  for (let i = 0; i < m; i++) {
    const a = (i + m - 1) % m, c = (i + 1) % m, ax = R[a * 2], az = R[a * 2 + 1], bx = R[i * 2], bz = R[i * 2 + 1], cx = R[c * 2], cz = R[c * 2 + 1];
    if (Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / (Math.hypot(cx - ax, cz - az) || 1) > 0.1) Q.push(bx, bz);
  }
  const out = Float32Array.from(Q.length >= 6 ? Q : R);
  if (out.length < 6 || area(out) < Math.max(8, A0 * 0.35) || selfCross(out)) return null;
  return out;
}

function edgeDist(x, z, p) {
  let best = Infinity; const n = p.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) best = Math.min(best, segD(x, z, p[j * 2], p[j * 2 + 1], p[i * 2], p[i * 2 + 1]));
  return best;
}
// did a trimmed outline only give up what was in (or right by) a road? Every part of the old one at least a metre clear
// of every road's drawn width — its walls, and points part-way in toward its middle — has to still be in the new one
function keptTheRest(orig, res, segs) {
  const clear = (x, z) => { let c = Infinity; for (const [ax, az, bx, bz, hw] of segs) c = Math.min(c, segD(x, z, ax, az, bx, bz) - hw); return c; };
  const D = dense(orig, 1.5);
  for (let i = 0; i < D.length; i += 2) if (clear(D[i], D[i + 1]) > 1 && !inside(D[i], D[i + 1], res) && edgeDist(D[i], D[i + 1], res) > 0.4) return false;
  const n = orig.length / 2; let mx = 0, mz = 0; for (let i = 0; i < n; i++) { mx += orig[i * 2]; mz += orig[i * 2 + 1]; } mx /= n; mz /= n;
  for (let i = 0; i < n; i++) for (const f of [0.35, 0.7]) {
    const x = mx + (orig[i * 2] - mx) * f, z = mz + (orig[i * 2 + 1] - mz) * f;
    if (inside(x, z, orig) && clear(x, z) > 1 && !inside(x, z, res) && edgeDist(x, z, res) > 0.4) return false;
  }
  return true;
}

// A footprint record from Buildings.decode, pulled off the road in place. Returns false if it should go.
// Anything sizeable (120 m² and up, or 8 m tall) is never dropped: if it can't be trimmed cleanly it stays as it was
export function clipFootprint(o, segs) {
  if (o.name || o.minh > 3 || !segs.length) return true;   // the hand-traced ones; canopies raised over a road
  const k = intrusion(o.pts, segs);
  if (k !== 'hit') return true;
  const a0 = area(o.pts), big = a0 >= 120 || o.h >= 8;
  if (o.box) {
    // the box shrinks a wall at a time (whichever faces the road it's in) until it's clear: square to its own walls
    const { cx, cz, ux, uz } = o, vx = -uz, vz = ux;
    let u0 = -o.w / 2, u1 = o.w / 2, v0 = -o.d / 2, v1 = o.d / 2;
    const make = () => { const mx = cx + ux * (u0 + u1) / 2 + vx * (v0 + v1) / 2, mz = cz + uz * (u0 + u1) / 2 + vz * (v0 + v1) / 2, h = (u1 - u0) / 2, d = (v1 - v0) / 2; return [mx, mz, h, d, [mx - ux * h - vx * d, mz - uz * h - vz * d, mx + ux * h - vx * d, mz + uz * h - vz * d, mx + ux * h + vx * d, mz + uz * h + vz * d, mx - ux * h + vx * d, mz - uz * h + vz * d]]; };
    let maxHw = 0; for (const sg of segs) maxHw = Math.max(maxHw, sg[4]);
    for (let it = 0; it < 160; it++) {
      const [, , h, d, pts] = make();
      if (h * 2 < 2.4 || d * 2 < 2.4 || h * d * 4 < o.w * o.d * 0.4) return big;
      // no wall comes in further than a road's half-width (nothing pokes deeper into one without its line crossing the
      // box, which would have been a straddle): past that, it's chasing the wrong road
      if (u0 + o.w / 2 > maxHw + 0.5 || o.w / 2 - u1 > maxHw + 0.5 || v0 + o.d / 2 > maxHw + 0.5 || o.d / 2 - v1 > maxHw + 0.5) return big;
      // the deepest point in a road, and which way that road lies from it
      const D = dense(pts); let worst = 0, tx = 0, tz = 0;
      for (const [ax, az, bx, bz, hw] of segs) for (let i = 0; i < D.length; i += 2) {
        const dd = segD(D[i], D[i + 1], ax, az, bx, bz);
        if (hw - dd > worst) { worst = hw - dd; const l = dd || 1e-3; tx = (QX - D[i]) / l; tz = (QZ - D[i + 1]) / l; }
      }
      if (worst < 0.05) {
        const [mx, mz, hh, dd, P] = make();
        // its look (wall colour, facade, roof) is keyed to where it stood and how big it was: keep that, so a trimmed
        // downtown tower stays glass and a trimmed house keeps its paint
        o.hx = o.cx; o.hz = o.cz; o.a0 = a0;
        o.cx = mx; o.cz = mz; o.w = hh * 2; o.d = dd * 2; o.pts = P; o.r = Math.hypot(hh, dd); o.clipped = 1;
        return true;
      }
      // pull in the wall whose outward face points most toward that road, by what's still in it (in small bites)
      const fu = tx * ux + tz * uz, fv = tx * vx + tz * vz, step = Math.min(Math.max(worst, 0.1), 0.5);
      if (Math.abs(fu) >= Math.abs(fv)) { if (fu > 0) u1 -= step; else u0 += step; }
      else { if (fv > 0) v1 -= step; else v0 += step; }
    }
    return big;
  }
  const r = pushOut(o.pts, segs);
  if (!r || !keptTheRest(o.pts, r, segs)) return big;
  let mx = 0, mz = 0; const n = r.length / 2; for (let i = 0; i < n; i++) { mx += r[i * 2]; mz += r[i * 2 + 1]; } mx /= n; mz /= n;
  let rr = 0; for (let i = 0; i < n; i++) rr = Math.max(rr, Math.hypot(r[i * 2] - mx, r[i * 2 + 1] - mz));
  o.hx = o.cx; o.hz = o.cz; o.a0 = a0;
  o.pts = r; o.cx = mx; o.cz = mz; o.r = rr; o.clipped = 1;
  return true;
}
