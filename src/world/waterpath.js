// Boat routing: A* over a coarse water grid so GPS lines go round headlands and out of harbours.
// Cells are classified lazily (5 samples each) and memoised per search; paths are string-pulled afterwards.
export class WaterRouter {
  // solid(x, z): what a hull can't pass besides land and shallows (pier decks and the boats tied up at them, breakwaters,
  // sheds out over the water), from World.boatSolid. Without it the routes went straight through Heʻeia Kea's pier and
  // Waiʻanae's breakwater: a GPS line into the rocks, and the boat that followed it stuck at the start.
  constructor(H, solid = null) { this.H = H; this.solid = solid; this.md = 0; this.relax = false; }
  // md: minimum depth for this search (shipping lanes keep to deep water; a speedboat only needs a metre)
  // relax: second try for reef country (Kāneʻohe Bay, Hanalei): skim anything the hull itself can clear
  // (the elevation data reads ~0 m in some dredged harbours and off Waikīkī, where the hull floats fine: relaxed, any open water in the coastline mask will do)
  wet(x, z) { const H = this.H, l = H.land(x, z); if (l >= 0) return l === 0 && ((this.relax && !this.md) || H.raw(x, z, false) < -Math.max(this.relax ? 0.45 : 0.8, this.md)); return H.raw(x, z, false) < -Math.max(this.relax ? 1 : 1.5, this.md); }
  // what a boat can actually float over (the boat's own test, with a little margin)
  wetFine(x, z) { const H = this.H; return H.land(x, z) !== 1 && H.h(x, z, false) < -Math.max(this.relax ? 0.42 : 0.6, this.md); }
  // straight run between two points: checked every 10 m near either end (piers and breakwaters are thin), coarser out at sea
  clearLine(ax, az, bx, bz, step = 40) {
    const L = Math.hypot(bx - ax, bz - az); if (L < 1) return true;
    const ux = (bx - ax) / L, uz = (bz - az) / L;
    for (let d = 8; d < L;) {
      const x = ax + ux * d, z = az + uz * d, end = d < 2000 || L - d < 2000;
      if (!(end ? this.wetFine(x, z) : this.wet(x, z))) return false;
      d += end ? 10 : step;
    }
    return true;
  }
  route(x0, z0, x1, z1, minDepth = 0) {
    this.md = minDepth;
    let f = null;
    try { f = this.search(x0, z0, x1, z1) || (minDepth ? null : (this.relax = true, this.search(x0, z0, x1, z1))); } finally { this.md = 0; this.relax = false; }
    return f && this.solid ? this.harbours(f) : f;
  }
  // ---- the harbour ends of a route, at hull scale: piers, breakwaters, moored boats and sheds the coarse grid can't see
  hullOk(x, z) {
    for (const [dx, dz] of [[0, 0], [2.4, 0], [-2.4, 0], [0, 2.4], [0, -2.4]]) { const px = x + dx, pz = z + dz; if (this.H.land(px, pz) === 1 || this.H.h(px, pz, false) > -0.5 || this.solid(px, pz)) return false; }
    return true;
  }
  hullLine(ax, az, bx, bz) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 2.5);
    for (let i = 1; i < n; i++) { const t = i / n; if (!this.hullOk(ax + (bx - ax) * t, az + (bz - az) * t)) return false; }
    return true;
  }
  // a 5 m-grid A* between two points a few hundred metres apart: out of a basin, round the pier, through the mouth
  fine(x0, z0, x1, z1, pad, cell = 5) {
    const minX = Math.min(x0, x1) - pad, minZ = Math.min(z0, z1) - pad;
    const W = Math.ceil((Math.max(x0, x1) + pad - minX) / cell), Hh = Math.ceil((Math.max(z0, z1) + pad - minZ) / cell), N = W * Hh;
    if (N > 160000) return null;
    const state = new Int8Array(N), cx = (i) => minX + (i % W + 0.5) * cell, cz = (i) => minZ + (Math.floor(i / W) + 0.5) * cell;
    const ok = (i) => { if (!state[i]) state[i] = this.hullOk(cx(i), cz(i)) ? 1 : 2; return state[i] === 1; };
    const near = (x, z) => {   // the closest open cell within 25 m (a boat moored tight to the quay starts in a blocked cell)
      const ix = Math.floor((x - minX) / cell), iz = Math.floor((z - minZ) / cell); let best = -1, bd = 1e9;
      for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) { const jx = ix + dx, jz = iz + dz; if (jx < 0 || jz < 0 || jx >= W || jz >= Hh) continue; const k = jz * W + jx; if (!ok(k)) continue; const d = dx * dx + dz * dz; if (d < bd) { bd = d; best = k; } }
      return best;
    };
    const s = near(x0, z0), t = near(x1, z1); if (s < 0 || t < 0) return null;
    const g = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N), heap = [], hf = [];
    const push = (i, f) => { heap.push(i); hf.push(f); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (hf[p] <= hf[c]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; [hf[p], hf[c]] = [hf[c], hf[p]]; c = p; } };
    const pop = () => { const top = heap[0]; const li = heap.pop(), lf = hf.pop(); if (heap.length) { heap[0] = li; hf[0] = lf; let c = 0; for (;;) { const l = c * 2 + 1, r = l + 1; let m = c; if (l < heap.length && hf[l] < hf[m]) m = l; if (r < heap.length && hf[r] < hf[m]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; [hf[m], hf[c]] = [hf[c], hf[m]]; c = m; } } return top; };
    const tx = t % W, tz = Math.floor(t / W), hcost = (i) => Math.hypot(i % W - tx, Math.floor(i / W) - tz);
    const D8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    g[s] = 0; push(s, hcost(s)); let found = false, iter = 0;
    while (heap.length && iter++ < 60000) {
      const i = pop(); if (closed[i]) continue; closed[i] = 1; if (i === t) { found = true; break; }
      const ix = i % W, iz = Math.floor(i / W);
      for (const [dx, dz, c] of D8) {
        const jx = ix + dx, jz = iz + dz; if (jx < 0 || jz < 0 || jx >= W || jz >= Hh) continue;
        const j = jz * W + jx; if (closed[j] || !ok(j)) continue;
        if (dx && dz && (!ok(iz * W + jx) || !ok(jz * W + ix))) continue;
        if (cell > 6) { const mx = (cx(i) + cx(j)) / 2, mz = (cz(i) + cz(j)) / 2; if (this.H.land(mx, mz) === 1 || this.solid(mx, mz)) continue; }   // coarser cells: no hopping a breakwater between two centres
        let edge = 0; for (const [ex, ez] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) { const kx = jx + ex, kz = jz + ez; if (kx >= 0 && kz >= 0 && kx < W && kz < Hh && !ok(kz * W + kx)) edge = 1; }   // keep a boat-length off things
        const ng = g[i] + c + edge * 0.6;
        if (ng < g[j]) { g[j] = ng; from[j] = i; push(j, ng + hcost(j)); }
      }
    }
    if (!found) return null;
    const cells = []; for (let i = t; i >= 0; i = from[i]) { cells.push(i); if (i === s) break; }
    cells.reverse();
    const pts = [[x0, z0], ...cells.map((i) => [cx(i), cz(i)]), [x1, z1]];
    const out = [pts[0]]; let a = 0;
    while (a < pts.length - 1) { let b = pts.length - 1; while (b > a + 1 && !this.hullLine(pts[a][0], pts[a][1], pts[b][0], pts[b][1])) b--; out.push(pts[b]); a = b; }
    return out;
  }
  // replace each end's first few hundred metres with a hull-scale route when the coarse one runs through something
  harbours(f) {
    const pts = []; for (let k = 0; k < f.length; k += 2) pts.push([f[k], f[k + 1]]);
    // remembered per harbour end and destination for a minute (a boat off its line asks again every few seconds), and
    // never more than ~0.3 s of searching in one go: a basin with no way out mustn't freeze the game
    const memo = this.memo || (this.memo = new Map()), now = (typeof performance !== 'undefined' ? performance.now() : Date.now()), t0 = now;
    for (const [k, v] of memo) if (now - v.t > 60000) memo.delete(k);
    // join a harbour stretch F onto this coarse route: from this route's own start, to the vertex nearest F's far end
    const join = (F, P) => {
      // the stretch of P that F's end lies on: carry on from that stretch's far vertex (never back to one behind it)
      const [ax, az] = F[F.length - 1]; let k = 1, bd = 1e18;
      for (let i = 1; i < P.length; i++) {
        const [px, pz] = P[i - 1], dx = P[i][0] - px, dz = P[i][1] - pz, L2 = dx * dx + dz * dz || 1e-9; let t = ((ax - px) * dx + (az - pz) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = (px + dx * t - ax) ** 2 + (pz + dz * t - az) ** 2; if (d < bd) { bd = d; k = i; }
      }
      if (k < P.length && (P[k][0] - ax) ** 2 + (P[k][1] - az) ** 2 < 0.25) k++;
      return [P[0], ...F.slice(1), ...P.slice(k)];
    };
    const fix = (P) => {
      const end = P[P.length - 1], key = Math.round(P[0][0] / 40) + ':' + Math.round(P[0][1] / 40) + '>' + Math.round(end[0] / 200) + ':' + Math.round(end[1] / 200), got = memo.get(key);
      if (got) return got.F ? join(got.F, P) : P;
      const r = fixNow(P);
      memo.set(key, { t: now, F: r.F });
      return r.F ? join(r.F, P) : P;
    };
    const fixNow = (P) => {
      // the coarse route clear for a hull over its first 400 m? then leave it
      let acc = 0, bad = false;
      for (let k = 1; k < P.length && acc < 400 && !bad; k++) { const [ax, az] = P[k - 1], [bx, bz] = P[k], L = Math.hypot(bx - ax, bz - az), n = Math.ceil(Math.min(L, 400 - acc) / 2.5); for (let i = 1; i <= n && !bad; i++) { const t = Math.min(1, i * 2.5 / (L || 1)); if (!this.hullOk(ax + (bx - ax) * t, az + (bz - az) * t)) bad = true; } acc += L; }
      if (!bad) return { F: null };
      // wider and wider, coarser and coarser: a harbour whose mouth is the far end of the basin from where you're headed
      // (Waiʻanae, out the south end and round the breakwater to go north) needs the big one
      for (const [reach, pad, cell] of [[300, 160, 5], [1200, 700, 10], [2000, 1100, 15]]) {
        if ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0 > 300) break;
        // the point `reach` metres along the coarse route, nudged to open water
        let d = 0, k = 1, A = null;
        for (; k < P.length; k++) { const [ax, az] = P[k - 1], [bx, bz] = P[k], L = Math.hypot(bx - ax, bz - az); if (d + L >= reach) { const t = (reach - d) / (L || 1); A = [ax + (bx - ax) * t, az + (bz - az) * t]; break; } d += L; }
        if (!A) { A = P[P.length - 1]; k = P.length - 1; }
        if (!this.hullOk(A[0], A[1])) continue;
        const F = this.fine(P[0][0], P[0][1], A[0], A[1], pad, cell);
        if (F) return { F };
      }
      return { F: null };
    };
    let P = fix(pts); P = fix(P.slice().reverse()).reverse();
    const flat = []; for (const p of P) flat.push(p[0], p[1]);
    return flat;
  }
  search(x0, z0, x1, z1) {
    if (this.clearLine(x0, z0, x1, z1)) return [x0, z0, x1, z1];
    const pad = 9000, span = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)) + pad * 2;
    const cell = Math.max(120, Math.ceil(span / 700));
    const minX = Math.min(x0, x1) - pad, minZ = Math.min(z0, z1) - pad;
    const W = Math.ceil((Math.max(x0, x1) + pad - minX) / cell), Hh = Math.ceil((Math.max(z0, z1) + pad - minZ) / cell);
    const N = W * Hh, state = new Int8Array(N);           // 0 unknown, 1 water, 2 land
    const cx = (i) => minX + (i % W + 0.5) * cell, cz = (i) => minZ + (Math.floor(i / W) + 0.5) * cell;
    const isWater = (i) => {
      if (!state[i]) { const x = cx(i), z = cz(i), o = cell * 0.3; let w = 0; for (const [dx, dz] of [[0, 0], [o, 0], [-o, 0], [0, o], [0, -o]]) if (this.wet(x + dx, z + dz)) w++; state[i] = w >= 3 ? 1 : 2; }
      return state[i] === 1;
    };
    const idx = (x, z) => { const ix = Math.floor((x - minX) / cell), iz = Math.floor((z - minZ) / cell); return ix < 0 || iz < 0 || ix >= W || iz >= Hh ? -1 : iz * W + ix; };
    // nearest water cell you can actually get to in a straight line (harbour basins can be smaller than a cell,
    // and the nearest wet cell can be on the far side of a pier or up a river mouth)
    const snap = (x, z) => {
      const s = idx(x, z); if (s >= 0 && isWater(s) && this.clearLine(x, z, cx(s), cz(s))) return s;
      const sx = s % W, sz = Math.floor(s / W); let any = -1;
      for (let r = 1; r < 30; r++) {
        let best = -1, bd = 1e18;
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue; const ix = sx + dx, iz = sz + dz; if (ix < 0 || iz < 0 || ix >= W || iz >= Hh) continue;
          const k = iz * W + ix; if (!isWater(k)) continue; if (any < 0) any = k;
          const d = (cx(k) - x) ** 2 + (cz(k) - z) ** 2; if (d < bd && this.clearLine(x, z, cx(k), cz(k))) { bd = d; best = k; }
        }
        if (best >= 0) return best;
      }
      return any;
    };
    const s = snap(x0, z0), t = snap(x1, z1); if (s < 0 || t < 0) return null;
    // A* (binary heap); a small penalty next to land keeps routes off the rocks
    const g = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const heap = [], hf = [];
    const push = (i, f) => { heap.push(i); hf.push(f); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (hf[p] <= hf[c]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; [hf[p], hf[c]] = [hf[c], hf[p]]; c = p; } };
    const pop = () => { const top = heap[0]; const li = heap.pop(), lf = hf.pop(); if (heap.length) { heap[0] = li; hf[0] = lf; let c = 0; for (;;) { const l = c * 2 + 1, r = l + 1; let m = c; if (l < heap.length && hf[l] < hf[m]) m = l; if (r < heap.length && hf[r] < hf[m]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; [hf[m], hf[c]] = [hf[c], hf[m]]; c = m; } } return top; };
    const tx = t % W, tz = Math.floor(t / W), hcost = (i) => Math.hypot(i % W - tx, Math.floor(i / W) - tz);
    g[s] = 0; push(s, hcost(s)); let found = false, iter = 0;
    const D8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    while (heap.length && iter++ < 400000) {
      const i = pop(); if (closed[i]) continue; closed[i] = 1; if (i === t) { found = true; break; }
      const ix = i % W, iz = Math.floor(i / W);
      for (const [dx, dz, c] of D8) {
        const jx = ix + dx, jz = iz + dz; if (jx < 0 || jz < 0 || jx >= W || jz >= Hh) continue;
        const j = jz * W + jx; if (closed[j] || !isWater(j)) continue;
        if (dx && dz && (!isWater(iz * W + jx) || !isWater(jz * W + ix))) continue;   // no squeezing diagonally past a point
        let near = 0; for (const [ex, ez] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const kx = jx + ex, kz = jz + ez; if (kx >= 0 && kz >= 0 && kx < W && kz < Hh && !isWater(kz * W + kx)) near = 1; }
        const ng = g[i] + c + near * 0.8;
        if (ng < g[j]) { g[j] = ng; from[j] = i; push(j, ng + hcost(j)); }
      }
    }
    if (!found) return null;
    const cells = []; for (let i = t; i >= 0; i = from[i]) { cells.push(i); if (i === s) break; }
    cells.reverse();
    const pts = [[x0, z0], ...cells.map(i => [cx(i), cz(i)]), [x1, z1]];
    // string pulling: keep only the corners we can't see past
    const out = [pts[0]]; let a = 0;
    while (a < pts.length - 1) {
      let b = pts.length - 1;
      while (b > a + 1 && !this.clearLine(pts[a][0], pts[a][1], pts[b][0], pts[b][1], cell * 0.4)) b--;
      out.push(pts[b]); a = b;
    }
    const flat = []; for (const p of out) flat.push(p[0], p[1]);
    return flat;
  }
  static length(f) { let L = 0; for (let k = 2; k < f.length; k += 2) L += Math.hypot(f[k] - f[k - 2], f[k + 1] - f[k - 1]); return L; }
  // point `ahead` metres past the closest point of the route to (x,z)
  static ahead(f, x, z, ahead) {
    let best = 1e18, bk = 0, bt = 0;
    for (let k = 2; k < f.length; k += 2) {
      const ax = f[k - 2], az = f[k - 1], dx = f[k] - ax, dz = f[k + 1] - az, L2 = dx * dx + dz * dz || 1;
      let t = ((x - ax) * dx + (z - az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2; if (d < best) { best = d; bk = k; bt = t; }
    }
    let rem = ahead, k = bk, px = f[k - 2] + (f[k] - f[k - 2]) * bt, pz = f[k - 1] + (f[k + 1] - f[k - 1]) * bt;
    while (k < f.length) {
      const L = Math.hypot(f[k] - px, f[k + 1] - pz);
      if (L >= rem) { const u = rem / (L || 1); return [px + (f[k] - px) * u, pz + (f[k + 1] - pz) * u, Math.sqrt(best)]; }
      rem -= L; px = f[k]; pz = f[k + 1]; k += 2;
    }
    return [f[f.length - 2], f[f.length - 1], Math.sqrt(best)];
  }
}
