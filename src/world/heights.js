// Terrain height field: fine z12 tiles (≈36 m) per region, coarse z10 grids (≈143 m) everywhere,
// and a 9 m coastline mask (OSM coastline) used to carve harbours/beaches accurately.
import { P, yieldTask } from '../core.js';

const Z12 = 1048576;   // 256 * 4096 samples per mercator unit
const Z14 = 4194304;   // 256 * 2^14: the detail patches (≈9 m)
const segDist = (ax, az, bx, bz, x, z) => { const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz; let t = L > 0 ? ((x - ax) * dx + (z - az) * dz) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; return Math.hypot(ax + dx * t - x, az + dz * t - z); };
function decodeDeltaU16(hi, lo, n, w, out, off) {
  // out: Int16Array heights*4 ; row-major w columns
  const rows = n / w;
  let prevRow0 = 0;
  for (let r = 0; r < rows; r++) {
    const b = r * w;
    let v = (prevRow0 + ((hi[b] << 8) | lo[b])) & 0xffff;
    prevRow0 = v;
    out[off + b] = v - 4000;
    for (let c = 1; c < w; c++) {
      v = (v + ((hi[b + c] << 8) | lo[b + c])) & 0xffff;
      out[off + b + c] = v - 4000;
    }
  }
}

export class Heights {
  constructor() {
    this.fine = new Map();       // key tx*65536+ty -> Int16Array(65536) (h*4)
    this.coarse = [];            // {gx0, gy0, w, h, data:Int16Array}
    this.coast = new Map();      // key tx*65536+ty -> 0 water,1 land, Uint8Array(1024*128) bits
    this.fineRegions = new Set();
    this.gen = 0;
    this._lk = -1; this._lt = null;
    this._ck = -1; this._ct = null; this._cb = new Uint8Array(16); this._sd = Infinity;
    this._wx = new Float64Array(4); this._wy = new Float64Array(4); this._dx = new Float64Array(4); this._dy = new Float64Array(4);
    this.patches = [];           // land fills the coastline data left under the sea (see landPatch)
    this.wpatches = [];          // sea-level basins the coastline data filled in as land: harbours, marinas, lagoons (see waterPatch)
    this.cv = new Map();         // lake / river beds (inland.js): 256 m tiles of 4 m cells, the most the ground may stand, in dm
    this.det = [];               // detail patches (data/detail_<region>.png): ≈9 m ground over the showpieces, see addDetail
  }
  // Lakes, ponds and rivers: the elevation data is unreliable over water (Mōliʻi fishpond reads 90-130 m), so inland.js
  // fixes the samples under the water (editFine) and hands over a bed for each — just under the water level, a little
  // deeper away from the bank — that h() keeps the ground below. Beds: 256 m tiles of 4 m cells, a base height (dm)
  // plus 0.2 m steps in a byte (255: no bed).
  setCarveTile(tx, tz, base, a) { this.cv.set((tx + 4096) * 8192 + tz + 4096, { base, a }); }
  carveCell(ix, iz) { const t = this.cv.get(((ix >> 6) + 4096) * 8192 + (iz >> 6) + 4096); if (!t) return 32767; const v = t.a[(iz & 63) * 64 + (ix & 63)]; return v === 255 ? 32767 : t.base + v * 2; }
  carveAt(x, z) {
    const gx = x / 4 - 0.5, gz = z / 4 - 0.5, ix = Math.floor(gx), iz = Math.floor(gz);
    if (this.cv.get(((ix >> 6) + 4096) * 8192 + (iz >> 6) + 4096) === undefined && this.cv.get((((ix + 1) >> 6) + 4096) * 8192 + ((iz + 1) >> 6) + 4096) === undefined) return Infinity;
    const fx = gx - ix, fz = gz - iz;
    let a = this.carveCell(ix, iz), b = this.carveCell(ix + 1, iz), c = this.carveCell(ix, iz + 1), d = this.carveCell(ix + 1, iz + 1);
    if (a === 32767 && b === 32767 && c === 32767 && d === 32767) return Infinity;
    // beyond the bank a cell has no bed: let the limit climb away steeply there so the edge stays continuous
    let m = -1e9; if (a !== 32767 && a > m) m = a; if (b !== 32767 && b > m) m = b; if (c !== 32767 && c > m) m = c; if (d !== 32767 && d > m) m = d;
    m += 300; if (a === 32767) a = m; if (b === 32767) b = m; if (c === 32767) c = m; if (d === 32767) d = m;
    return ((a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz) / 10;
  }
  // rewrite fine elevation samples in a box: fn(x, z, h, i, j) returns the new height or undefined to leave it
  editFine(x0, z0, x1, z1, fn) {
    const i0 = Math.floor((x0 / P.K + P.MX0) * Z12 - 0.5), i1 = Math.ceil((x1 / P.K + P.MX0) * Z12 - 0.5);
    const j0 = Math.floor((z0 / P.K + P.MY0) * Z12 - 0.5), j1 = Math.ceil((z1 / P.K + P.MY0) * Z12 - 0.5);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const t = this.fine.get((i >> 8) * 65536 + (j >> 8)); if (!t) continue;
      const o = ((j & 255) << 8) | (i & 255), v = fn(((i + 0.5) / Z12 - P.MX0) * P.K, ((j + 0.5) / Z12 - P.MY0) * P.K, t[o] * 0.25, i, j);
      if (v !== undefined) t[o] = Math.round(v * 4);
    }
    this._lk = -1;
  }
  addCoarse(meta, u8) {
    for (const reg in meta.regions) {
      const c = meta.regions[reg].coarse; const n = c.w * c.h;
      const hi = u8.subarray(c.offset, c.offset + n), lo = u8.subarray(c.offset + n, c.offset + 2 * n);
      const data = new Int16Array(n);
      decodeDeltaU16(hi, lo, n, c.w, data, 0);
      this.coarse.push({ gx0: c.gx0, gy0: c.gy0, w: c.w, h: c.h, data, reg });
    }
  }
  addFine(reg, rmeta, u8) {
    const tiles = rmeta.terr.tiles; const N = tiles.length, S = 65536;
    const hi = u8.subarray(0, N * S), lo = u8.subarray(N * S, 2 * N * S);
    for (let i = 0; i < N; i++) {
      const t = new Int16Array(S);
      decodeDeltaU16(hi.subarray(i * S, (i + 1) * S), lo.subarray(i * S, (i + 1) * S), S, 256, t, 0);
      shoreFix(t, tiles[i][0], tiles[i][1]);
      this.fine.set(tiles[i][0] * 65536 + tiles[i][1], t);
    }
    this.fineRegions.add(reg); this._lk = -1; this.gen++;
  }
  addCoast(bundle) {
    const { hdr, a } = bundle;
    hdr.tiles.forEach(([tx, ty], i) => {
      const m = a.modes[i];
      this.coast.set(tx * 65536 + ty, m >= 2 ? a.bits.subarray((m - 2) * 131072, (m - 1) * 131072) : m);
    });
    for (const p of this.wpatches) this.applyWater(p);   // basins first, then the man-made fills (a car park beside a basin stays land)
    for (const p of this.patches) this.applyPatch(p);
    this._ck = -1; this.gen++;
  }
  // Harbour basins, marinas, lagoons and canals open to the sea that the coastline polygons drew as land (the boat
  // was handed over on dry ground beside painted docks): clear the polygon (minus its islands) to water in the 9 m mask.
  waterPatch(poly, holes = []) { const p = { poly, holes }; this.wpatches.push(p); this.applyWater(p); for (const q of this.patches) this.applyPatch(q); this._ck = -1; this.gen++; }
  applyWater({ poly, holes }) {
    const S = 4194304, px = (x) => (x / P.K + P.MX0) * S, py = (z) => (z / P.K + P.MY0) * S;
    // (v86: row by row — where each row of cell middles crosses the outline, then the cells between — rather than every
    // cell of the box testing every edge: 1.8 s of a phone-emulated load on Oʻahu's harbours. A cell is inside when an odd
    // number of crossings lie beyond it, exactly the old test's rule, with the same arithmetic)
    const cross = (pg, z, out) => { out.length = 0; for (let a = 0, b = pg.length - 1; a < pg.length; b = a++) { const [xa, za] = pg[a], [xb, zb] = pg[b]; if ((za > z) !== (zb > z)) out.push((xb - xa) * (z - za) / (zb - za) + xa); } return out.sort((p, q) => p - q); };
    let x0 = 1e18, x1 = -1e18, y0 = 1e18, y1 = -1e18; for (const [x, z] of poly) { x0 = Math.min(x0, px(x)); x1 = Math.max(x1, px(x)); y0 = Math.min(y0, py(z)); y1 = Math.max(y1, py(z)); }
    const i0 = Math.floor(x0), i1 = Math.ceil(x1), xs = [], hs = holes.map(() => []), hk = holes.map(() => 0);
    for (let j = Math.floor(y0); j <= Math.ceil(y1); j++) {
      const ty = Math.floor(j / 1024); let any = false;
      for (let tx = Math.floor(i0 / 1024); tx <= Math.floor(i1 / 1024) && !any; tx++) { const t = this.coast.get(tx * 65536 + ty); any = t !== undefined && t !== 0; }
      if (!any) continue;                                           // (the row's tiles all unknown or all sea: nothing to do)
      const z = ((j + 0.5) / S - P.MY0) * P.K;
      if (!cross(poly, z, xs).length) continue;
      for (let h = 0; h < holes.length; h++) { cross(holes[h], z, hs[h]); hk[h] = 0; }
      let k = 0;
      for (let i = i0; i <= i1; i++) {
        const x = ((i + 0.5) / S - P.MX0) * P.K;
        while (k < xs.length && xs[k] <= x) k++;
        if (((xs.length - k) & 1) === 0) { if (k >= xs.length) break; continue; }   // outside (and past the last crossing: done)
        let inHole = false;
        for (let h = 0; h < holes.length; h++) { const H = hs[h]; let q = hk[h]; while (q < H.length && H[q] <= x) q++; hk[h] = q; if ((H.length - q) & 1) inHole = true; }
        if (inHole) continue;
        const tx = Math.floor(i / 1024), key = tx * 65536 + ty; let t = this.coast.get(key);
        if (t === undefined || t === 0) continue;                   // unknown tiles use the terrain height; all-sea tiles are fine
        if (t === 1) { t = new Uint8Array(131072).fill(255); this.coast.set(key, t); }
        const ix = i - tx * 1024, iy = j - ty * 1024; t[iy * 128 + (ix >> 3)] &= ~(1 << (7 - (ix & 7)));
      }
    }
  }
  // Which 8×8-cell blocks (≈72 m) of the 9 m coastline mask hold any sea: a scan of the mask's bytes. (v86) The road
  // passes below test a block or two first and skip their probes where there's no sea within reach — most of the road
  // network — with the same result: land() can only say "sea" within a few cells of a sea cell.
  seaBlocks() {
    const W = new Map();
    for (const [key, t] of this.coast) {
      if (t === 1) continue;                                        // all land (and unknown tiles never read as sea)
      if (t === 0) { W.set(key, 0); continue; }                     // all sea
      const b = new Uint8Array(16384);
      for (let by = 0; by < 128; by++) for (let bx = 0; bx < 128; bx++) {
        const o = by * 1024 + bx; if (t[o] !== 255 || t[o + 128] !== 255 || t[o + 256] !== 255 || t[o + 384] !== 255 || t[o + 512] !== 255 || t[o + 640] !== 255 || t[o + 768] !== 255 || t[o + 896] !== 255) b[by * 128 + bx] = 1;
      }
      W.set(key, b);
    }
    return W;
  }
  // any sea cell in the box (world coordinates), to the 8-cell block
  seaIn(W, x0, z0, x1, z1) {
    const S = 4194304, b0 = Math.floor((x0 / P.K + P.MX0) * S) >> 3, b1 = Math.floor((x1 / P.K + P.MX0) * S) >> 3, c0 = Math.floor((z0 / P.K + P.MY0) * S) >> 3, c1 = Math.floor((z1 / P.K + P.MY0) * S) >> 3;
    for (let c = c0; c <= c1; c++) for (let b = b0; b <= b1; b++) {
      const t = W.get((b >> 7) * 65536 + (c >> 7)); if (t === undefined) continue;
      if (t === 0 || t[(c & 127) * 128 + (b & 127)]) return true;
    }
    return false;
  }
  // Man-made fills the coastline data missed (a harbour car park drawn as open water, its roads and buildings on the
  // sea floor): mark the polygon [[x, z], …] as land in the 9 m mask. Kept and re-applied as coastline tiles load.
  landPatch(poly) { this.patches.push(poly); this.applyPatch(poly); this._ck = -1; this.gen++; }
  // Roads over a sliver of "sea": the 9 m coastline mask clips the corner of a quay or a narrow causeway (the Ala Wai
  // Harbor's service roads are full of them) and leaves a hole in the road that a bike at speed drops straight through
  // into the water. Every short run of water (≤ 30 m, land at both ends) under a road, kerb to kerb, becomes land.
  // Bridges, tunnels and piers have their own decks and are left alone; a road that runs into the sea (a boat ramp) too.
  // Harbour moles, wharves and causeways: a street, service drive or pier on a strip of land with water close on both
  // sides (the Ala Wai's parking piers, Kewalo Basin, the Kaunakakai wharf road, Hawaiʻi Kai's marina fingers) is built
  // ground — a quay standing ~1.7 m over the water with a wall at its edge. Left to the shore rule (land 0.45 m up,
  // running down to the waterline over its last 6 m), a 30 m mole stood awash, the waves washing over its parking lot.
  // (Footpaths don't count: the strips between Ko Olina's or the Hilton's lagoons and the sea are beaches; nor does
  // mapped beach sand on a built strip.)
  quays(net, onBeach) {
    const S = 4194304, MAXW = 30, Q = this.quay || (this.quay = new Map()); let n = 0;
    const mark = (x, z) => {
      if (onBeach && onBeach(x, z)) return;   // (a sand spit with a street on it — Paikō, Kuliʻouʻou — keeps its beach)
      const i = Math.floor((x / P.K + P.MX0) * S), j = Math.floor((z / P.K + P.MY0) * S), tx = Math.floor(i / 1024), ty = Math.floor(j / 1024), key = tx * 65536 + ty;
      let t = Q.get(key); if (!t) Q.set(key, t = new Uint8Array(131072));
      const ix = i - tx * 1024, iy = j - ty * 1024; t[iy * 128 + (ix >> 3)] |= 1 << (7 - (ix & 7));
    };
    const W = this.seaBlocks(), R = MAXW + 30;   // (v86: a stretch with no sea near can't be a quay — skip its probes)
    for (let e = 0; e < net.ec.length; e++) {
      const c = net.ec[e]; if (!((c >= 3 && c <= 6) || c === 10) || (net.ef[e] & 3)) continue;   // (not bridges or tunnels)
      const s = net.es[e], np = net.np[e], xy = net.xy;
      for (let i = 0; i < np - 1; i++) {
        const ax = xy[(s + i) * 2], az = xy[(s + i) * 2 + 1], bx = xy[(s + i + 1) * 2], bz = xy[(s + i + 1) * 2 + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.5) continue;
        if (!this.seaIn(W, Math.min(ax, bx) - R, Math.min(az, bz) - R, Math.max(ax, bx) + R, Math.max(az, bz) + R)) continue;
        const nx = -(bz - az) / L, nz = (bx - ax) / L, steps = Math.ceil(L / 6);
        for (let k = 0; k <= steps; k++) {
          const x = ax + (bx - ax) * k / steps, z = az + (bz - az) * k / steps;
          if (this.land(x, z) !== 1) continue;
          let dl = -1, dr = -1;
          for (let d = 3; d <= MAXW && (dl < 0 || dr < 0); d += 3) {
            if (dl < 0 && this.land(x + nx * d, z + nz * d) === 0) dl = d;
            if (dr < 0 && this.land(x - nx * d, z - nz * d) === 0) dr = d;
          }
          if (dl < 0 || dr < 0) continue;
          for (let d = -dr; d <= dl; d += 3) mark(x + nx * d, z + nz * d);   // across the strip, wall to wall
          n++;
        }
      }
    }
    if (n) { this._lk = -1; this.gen++; }
    this.quayN = (this.quayN || 0) + n;
  }
  qbit(i, j) {
    const tx = Math.floor(i / 1024), ty = Math.floor(j / 1024), t = this.quay.get(tx * 65536 + ty); if (!t) return 0;
    const ix = i - tx * 1024, iy = j - ty * 1024; return (t[iy * 128 + (ix >> 3)] >> (7 - (ix & 7))) & 1;
  }
  // 0–1: how much of a quay the ground here is (bilinear over the 9 m cells, so a mole's top eases into the land it joins)
  quayW(x, z) {
    const u = (x / P.K + P.MX0) * 4194304 - 0.5, v = (z / P.K + P.MY0) * 4194304 - 0.5, i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j;
    return (this.qbit(i, j) * (1 - fx) + this.qbit(i + 1, j) * fx) * (1 - fy) + (this.qbit(i, j + 1) * (1 - fx) + this.qbit(i + 1, j + 1) * fx) * fy;
  }
  // Roads cut into hillsides. The 36 m elevation grid can't hold the shelf a real road is cut into, so a road painted
  // across a 30–60 % side slope stood up like a wall of asphalt (Hāna and Kahekili Hwys, Kalanianaʻole at Makapuʻu,
  // Likelike) and the bike rode on the tilt: 507 km of the islands' 15,850 km of road crossed a side slope steeper than
  // 25 %. Wherever a road's side slope passes 12 % it gets a flat bed at its (lightly smoothed) centreline height, its
  // painted width plus 2.5 m each side, with a cut bank above (≈54°) and a fill bank below (45°) that fade back into the
  // hillside 9–17 m beyond the bed. Applied in h() itself, so the mesh, the bike, traffic, lane lines and everything set
  // on the ground agree. A bed comes in over 24 m where a steep stretch starts or ends mid-road.
  async benchRoads(net, RW, tick) {
    const ST = 8, XS = 0.12, DIL = 3, OFF = 8, Z17 = 131072;
    const B = this.bench || (this.bench = { n: 0, x: new Float32Array(4096), z: new Float32Array(4096), h: new Float32Array(4096), w: new Uint8Array(4096), hw: new Uint8Array(4096), link: new Uint8Array(4096), cells: new Map(), lists: [], z17: new Set() });   // (w: 0–255; hw: quarter metres; cells: 64 m cell → its samples, packed as list·2³⁴ + start·2¹² + count into lists[list])
    const grow = (n) => { if (n <= B.x.length) return; const m = Math.max(n, B.x.length * 2); for (const k of ['x', 'z', 'h', 'w', 'hw', 'link']) { const a = new B[k].constructor(m); a.set(B[k]); B[k] = a; } };
    const add = new Map(), n0 = B.n, xy = net.xy;
    let cpu = 0, t1 = performance.now(), edges = 0, cand = 0;
    const px = [], pz = [], tx = [], tz = [], xs = [], on = [], hc = [], land = [];
    const side = (x, z, ux, uz) => Math.abs(this.raw(x - uz * OFF, z + ux * OFF, false) - this.raw(x + uz * OFF, z - ux * OFF, false)) / (2 * OFF);
    for (let e = 0; e < net.E; e++) {
      const c = net.ec[e]; if (net.ea[e] < 0 || c > 7 || (net.ef[e] & 3)) continue;
      const s0 = net.es[e], np = net.np[e];
      let L = 0; for (let i = 0; i + 1 < np; i++) L += Math.hypot(xy[(s0 + i + 1) * 2] - xy[(s0 + i) * 2], xy[(s0 + i + 1) * 2 + 1] - xy[(s0 + i) * 2 + 1]);
      if (L < 4) continue;
      edges++;
      const m = Math.max(2, Math.ceil(L / ST) + 1);
      px.length = pz.length = tx.length = tz.length = 0;
      let seg = 0, segS = 0, segL = Math.hypot(xy[(s0 + 1) * 2] - xy[s0 * 2], xy[(s0 + 1) * 2 + 1] - xy[s0 * 2 + 1]);
      for (let k = 0; k < m; k++) {
        const s = k * L / (m - 1);
        while (seg < np - 2 && s > segS + segL) { segS += segL; seg++; segL = Math.hypot(xy[(s0 + seg + 1) * 2] - xy[(s0 + seg) * 2], xy[(s0 + seg + 1) * 2 + 1] - xy[(s0 + seg) * 2 + 1]); }
        const ax = xy[(s0 + seg) * 2], az = xy[(s0 + seg) * 2 + 1], bx = xy[(s0 + seg + 1) * 2], bz = xy[(s0 + seg + 1) * 2 + 1];
        const f = segL > 1e-3 ? Math.min(1, Math.max(0, (s - segS) / segL)) : 0;
        px.push(ax + (bx - ax) * f); pz.push(az + (bz - az) * f); tx.push(segL > 1e-3 ? (bx - ax) / segL : 1); tz.push(segL > 1e-3 ? (bz - az) / segL : 0);
      }
      // a quick look every third sample first: most roads (towns, plains, ridgelines) never come near the threshold
      let mx = 0; for (let k = 0; k < m; k += 3) { const v = side(px[k], pz[k], tx[k], tz[k]); if (v > mx) mx = v; }
      if (m > 3) { const v = side(px[m - 1], pz[m - 1], tx[m - 1], tz[m - 1]); if (v > mx) mx = v; }
      if (mx > XS * 0.6) {
        cand++;
        xs.length = on.length = hc.length = land.length = 0; let any = false;
        for (let k = 0; k < m; k++) {
          const ld = this.land(px[k], pz[k]) !== 0; land.push(ld);
          const v = ld ? side(px[k], pz[k], tx[k], tz[k]) : 0; xs.push(v); if (v > XS) any = true;
        }
        if (any) {
          for (let k = 0; k < m; k++) { let o = false; if (land[k]) for (let q = Math.max(0, k - DIL); q <= Math.min(m - 1, k + DIL) && !o; q++) o = xs[q] > XS; on.push(o); }
          for (let k = 0; k < m; k++) hc.push(this.raw(px[k], pz[k], false));
          for (let pass = 0; pass < 2; pass++) { let prev = hc[0]; for (let k = 1; k < m - 1; k++) { const cur = hc[k]; hc[k] = (prev + 2 * cur + hc[k + 1]) / 4; prev = cur; } }   // (the ends, at junctions, keep their height)
          let k = 0;
          while (k < m) {
            if (!on[k]) { k++; continue; }
            let a = k, b = k; while (b + 1 < m && on[b + 1]) b++;
            if (a === b) { if (b + 1 < m && land[b + 1]) b++; else if (a > 0 && land[a - 1]) a--; }
            k = b + 1; if (a === b) continue;
            grow(B.n + (b - a + 1));
            const hw = (net.ew ? net.ew[e] : RW[c] || 6) / 2 + 2.5;   // (one carriageway of a divided road: its own width — Likelike's two beds no longer overlap across the median)
            for (let q = a; q <= b; q++) {
              const g = B.n++, ra = a === 0 ? 1e9 : q - a, rb = b === m - 1 ? 1e9 : b - q;
              B.x[g] = px[q]; B.z[g] = pz[q]; B.h[g] = hc[q]; B.w[g] = Math.round(255 * Math.min(1, (Math.min(ra, rb) + 1) / (DIL + 1))); B.hw[g] = Math.round(hw * 4); B.link[g] = q < b ? 1 : 0;
              const key = (Math.floor(px[q] / 64) + 20000) * 40000 + (Math.floor(pz[q] / 64) + 20000);
              let l = add.get(key); if (!l) add.set(key, l = []); l.push(g);
              if (q % 3 === 0 || q === b) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++)
                B.z17.add(Math.floor(((px[q] + di * 48) / P.K + P.MX0) * Z17) * Z17 + Math.floor(((pz[q] + dj * 48) / P.K + P.MY0) * Z17));   // (every point a bed reaches, 31.5 m, plus the 12 m between these samples)
            }
          }
        }
      }
      const now = performance.now();
      if (tick && now - t1 > 10) { cpu += now - t1; await tick(); t1 = performance.now(); }
    }
    cpu += performance.now() - t1;
    // one flat list per region (islands don't share cells): a Map of plain numbers instead of ~25,000 small arrays per island
    let tot = 0; for (const l of add.values()) tot += l.length;
    if (tot) {
      const li = B.lists.length, flat = new Int32Array(tot); let o = 0;
      for (const [key, l] of add) {
        if (B.cells.has(key)) { const v = B.cells.get(key), c = v % 4096, st = ((v - c) / 4096) % 4194304, L0 = B.lists[Math.floor(v / 17179869184)]; for (let q = 0; q < c; q++) l.push(L0[st + q]); }   // (a cell already holding samples: take them along)
        const c = Math.min(l.length, 4095); flat.set(l.slice(0, c), o); B.cells.set(key, (li * 4194304 + o) * 4096 + c); o += c;
      }
      B.lists.push(o < tot ? flat.slice(0, o) : flat);
    }
    for (const k of ['x', 'z', 'h', 'w', 'hw', 'link']) if (B[k].length > B.n + 1024) B[k] = B[k].slice(0, B.n + 1024);   // (room for the next region without the doubling's slack)
    this.benchCpu = (this.benchCpu || 0) + cpu; this.benchN = B.n; (this.benchLog ||= []).push({ edges, cand, n: B.n - n0, cpu: Math.round(cpu) });
    if (B.n > n0) { this._lk = -1; this.gen++; }
    return B.n - n0;
  }
  // breakwater mounds (breakwaters.js): the ground under one is pulled just below its surface, so the coast grid's ragged
  // thin strips of land can't poke through the rocks as a sawtooth (the Ala Wai mole)
  addBreakwaters(mod) {
    if (!mod.items.length) return;
    this.bwCells ||= new Map();
    for (const key of mod.cells.keys()) { let l = this.bwCells.get(key); if (!l) this.bwCells.set(key, l = []); l.push(mod); }
    this._lk = -1; this.gen++;
  }
  bwH(x, z) {
    const l = this.bwCells.get(Math.floor(x / 64) * 65536 + Math.floor(z / 64)); if (!l) return null;
    let best = null; for (const m of l) { const y = m.at(x, z); if (y !== null && (best === null || y > best)) best = y; }
    return best;
  }
  benchNode(tx, ty) { return !!this.bench && this.bench.z17.has(tx * 131072 + ty); }   // a z17 tile a road bed reaches into
  benchAt(x, z) { return !!this.bench && this.bench.z17.has(Math.floor((x / P.K + P.MX0) * 131072) * 131072 + Math.floor((z / P.K + P.MY0) * 131072)); }
  // Each nearby 8 m piece of bed asks for its own height (flat on the bed, clamped between its banks off it); the asks
  // are blended by 1/(1 + distance to that piece's centreline⁸/81), so a road's own lanes stay flat and between two beds —
  // a switchback, the two carriageways of Likelike — the ground runs down from one to the other as a bank in the gap,
  // instead of stepping where they meet (nearest-wins) or tilting both roadways into one ramp (1/distance²).
  // how far from its cell a road bed piece can still move the ground (v86, benchH): the widest bed's half-width plus the
  // 17 m its banks fade over, plus the longest piece (a piece belongs to the cell its first sample is in), plus a metre
  benchReach() {
    const B = this.bench; let hw = 0, seg = 0;
    for (let k = 0; k < B.n; k++) { if (B.hw[k] > hw) hw = B.hw[k]; if (B.link[k] && k + 1 < B.n) { const L = Math.hypot(B.x[k + 1] - B.x[k], B.z[k + 1] - B.z[k]); if (L > seg) seg = L; } }
    B.lim = hw * 0.25 + 17 + seg + 1; B.limN = B.n; return B.lim;
  }
  benchH(x, z, h) {
    const B = this.bench, KC = 1.4, KF = 1.0, F0 = 9, F1 = 17;
    if (!B.z17.has(Math.floor((x / P.K + P.MX0) * 131072) * 131072 + Math.floor((z / P.K + P.MY0) * 131072))) return h;
    const ci = Math.floor(x / 64), cj = Math.floor(z / 64), fx = x - ci * 64, fz = z - cj * 64;
    const lim = B.limN === B.n ? B.lim : this.benchReach(), lim2 = lim * lim;
    let sw = 0, sc = 0, S = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ex = di < 0 ? fx : di > 0 ? 64 - fx : 0, ez = dj < 0 ? fz : dj > 0 ? 64 - fz : 0;
      if (ex * ex + ez * ez >= lim2) continue;   // (v86: no piece starting in that cell reaches here)
      const v = B.cells.get((ci + di + 20000) * 40000 + (cj + dj + 20000)); if (v === undefined) continue;
      const cnt = v % 4096, st = ((v - cnt) / 4096) % 4194304, l = B.lists[Math.floor(v / 17179869184)];
      for (let q = st; q < st + cnt; q++) {
        const k = l[q]; if (!B.link[k]) continue;   // (each 8 m piece once: from the cell of its first sample)
        const ax = B.x[k], az = B.z[k], dx = B.x[k + 1] - ax, dz = B.z[k + 1] - az, L2 = dx * dx + dz * dz;
        let t = L2 > 1e-6 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(ax + dx * t - x, az + dz * t - z), hw = B.hw[k] * 0.25; if (d >= hw + F1) continue;
        const hr = B.h[k] + (B.h[k + 1] - B.h[k]) * t, w = (B.w[k] + (B.w[k + 1] - B.w[k]) * t) / 255, e = d > hw ? d - hw : 0;
        let c = hr; if (e > 0) { const lo = hr - e * KF, hi = hr + e * KC; c = h < lo ? lo : h > hi ? hi : h; }
        let f = 1; if (e > F0) { const u = (e - F0) / (F1 - F0); f = 1 - u * u * (3 - 2 * u); }
        const s = w * f, d2 = d * d, d4 = d2 * d2, ws = s / (1 + d4 * d4 / 81);   // (∝ 1/d⁸: d⁴ still let a divided highway's other carriageway lean its inside lanes — Likelike)
        sw += ws; sc += ws * (c - h); if (s > S) S = s;
      }
    }
    return sw > 1e-12 ? h + sc / sw * S : h;
  }
  fillRoadGaps(net, RW) {
    const S = 4194304, cells = new Map();
    const cell = (x, z) => { const i = Math.floor((x / P.K + P.MX0) * S), j = Math.floor((z / P.K + P.MY0) * S); cells.set(i * 4194304 + j, [i, j]); };
    // a bridge's end counts as land: a road that runs into the water just short of an abutment (the coastline mask a few
    // metres off, as at Ala Moana Boulevard's eastbound bridge over the Ala Wai) gets that water filled up to the bridge
    const abut = new Set();
    for (let e = 0; e < net.ec.length; e++) if (net.ea[e] >= 0 && (net.ef[e] & 1)) { abut.add(net.ea[e]); abut.add(net.eb[e]); }
    const W = this.seaBlocks();   // (v86: a road with no sea near it has no gap to fill — skip its samples)
    for (let e = 0; e < net.ec.length; e++) {
      if (net.ea[e] < 0 || net.ec[e] > 6 || (net.ef[e] & 3)) continue;
      const hw = (net.ew ? net.ew[e] : RW[net.ec[e]]) / 2, s = net.es[e], np = net.np[e], xy = net.xy;
      { let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (let i = 0; i < np; i++) { const x = xy[(s + i) * 2], z = xy[(s + i) * 2 + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
        const R = hw + 30; if (!this.seaIn(W, x0 - R, z0 - R, x1 + R, z1 + R)) continue; }
      for (const off of [0, -0.8, 0.8]) {
        let run = null, prev = abut.has(net.ea[e]) ? 1 : -1;
        for (let i = 0; i < np - 1; i++) {
          const ax = xy[(s + i) * 2], az = xy[(s + i) * 2 + 1], bx = xy[(s + i + 1) * 2], bz = xy[(s + i + 1) * 2 + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.01) continue;
          const nx = -(bz - az) / L * off * hw, nz = (bx - ax) / L * off * hw, n = Math.ceil(L / 3);
          for (let k = i ? 1 : 0; k <= n; k++) {
            const x = ax + (bx - ax) * k / n + nx, z = az + (bz - az) * k / n + nz, l = this.land(x, z);
            if (l === 0) { if (run) { run.pts.push(x, z); run.len += L / n; } else if (prev === 1) run = { pts: [x, z], len: 0 }; }
            else { if (run && l === 1 && run.len <= 30) for (let q = 0; q < run.pts.length; q += 2) cell(run.pts[q], run.pts[q + 1]); run = null; if (l >= 0) prev = l; }
          }
        }
        if (run && run.len <= 30 && abut.has(net.eb[e])) for (let q = 0; q < run.pts.length; q += 2) cell(run.pts[q], run.pts[q + 1]);   // (water up to a bridge's end)
      }
    }
    // cells that only touch corner to corner get the cell between them too: the smooth coastline (landS) reads a chain
    // of diagonal cells as a string of islands, and the hole would be back
    for (const [i, j] of [...cells.values()]) for (const [di, dj] of [[1, 1], [1, -1]]) {
      if (!cells.has((i + di) * 4194304 + j + dj) || cells.has((i + di) * 4194304 + j) || cells.has(i * 4194304 + j + dj)) continue;
      if (this.cbit(i + di, j) === 1 || this.cbit(i, j + dj) === 1) continue;
      cells.set((i + di) * 4194304 + j, [i + di, j]);
    }
    for (const [i, j] of cells.values()) {   // a small square round the middle of each cell: applyPatch fills the cells whose middles it holds
      const x = ((i + 0.5) / S - P.MX0) * P.K, z = ((j + 0.5) / S - P.MY0) * P.K, d = 2;
      this.patches.push([[x - d, z - d], [x + d, z - d], [x + d, z + d], [x - d, z + d]]); this.applyPatch(this.patches[this.patches.length - 1]);
    }
    if (cells.size) { this._ck = -1; this.gen++; }
    return cells.size;
  }
  applyPatch(poly) {
    const S = 4194304, px = (x) => (x / P.K + P.MX0) * S, py = (z) => (z / P.K + P.MY0) * S;
    let x0 = 1e18, x1 = -1e18, y0 = 1e18, y1 = -1e18; for (const [x, z] of poly) { x0 = Math.min(x0, px(x)); x1 = Math.max(x1, px(x)); y0 = Math.min(y0, py(z)); y1 = Math.max(y1, py(z)); }
    for (let j = Math.floor(y0); j <= Math.ceil(y1); j++) for (let i = Math.floor(x0); i <= Math.ceil(x1); i++) {
      const x = ((i + 0.5) / S - P.MX0) * P.K, z = ((j + 0.5) / S - P.MY0) * P.K;
      let inside = false; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const [xa, za] = poly[a], [xb, zb] = poly[b]; if ((za > z) !== (zb > z) && x < (xb - xa) * (z - za) / (zb - za) + xa) inside = !inside; }
      if (!inside) continue;
      const tx = Math.floor(i / 1024), ty = Math.floor(j / 1024), key = tx * 65536 + ty; let t = this.coast.get(key);
      if (t === undefined || t === 1) continue;                     // unknown tiles use the terrain height; all-land tiles are fine
      if (t === 0) { t = new Uint8Array(131072); this.coast.set(key, t); }
      const ix = i - tx * 1024, iy = j - ty * 1024; t[iy * 128 + (ix >> 3)] |= 1 << (7 - (ix & 7));
    }
  }
  // The highest coarse (z10, ≈143 m) sample in a box, metres. A terrain tile whose own vertices all fall in deep water may
  // still hold an islet between them: Kaʻula (0.6 km across) vanished inside its 70 km ocean tile's 2 km vertex grid —
  // the tile counted as open sea, never split, and the island was never drawn.
  coarseMax(x0, z0, x1, z1) {
    const S = 262144; let m = -1e9;
    const u0 = (x0 / P.K + P.MX0) * S - 0.5, u1 = (x1 / P.K + P.MX0) * S - 0.5, v0 = (z0 / P.K + P.MY0) * S - 0.5, v1 = (z1 / P.K + P.MY0) * S - 0.5;
    for (const c of this.coarse) {
      const i0 = Math.max(0, Math.floor(u0 - c.gx0)), i1 = Math.min(c.w - 1, Math.ceil(u1 - c.gx0)), j0 = Math.max(0, Math.floor(v0 - c.gy0)), j1 = Math.min(c.h - 1, Math.ceil(v1 - c.gy0));
      for (let j = j0; j <= j1; j++) { const o = j * c.w; for (let i = i0; i <= i1; i++) if (c.data[o + i] > m) m = c.data[o + i]; }
    }
    return m * 0.25;
  }
  coarseSample(u, v) { // u,v in z10 sample space (sample centres at integer coords)
    for (const c of this.coarse) {
      const x = u - c.gx0, y = v - c.gy0;
      if (x >= 0 && y >= 0 && x < c.w - 1 && y < c.h - 1) {
        const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, d = c.data, w = c.w, o = iy * w + ix;
        return ((d[o] * (1 - fx) + d[o + 1] * fx) * (1 - fy) + (d[o + w] * (1 - fx) + d[o + w + 1] * fx) * fy) * 0.25;
      }
    }
    return -3000;
  }
  // High-resolution ground for the showpieces the first chapter flies past — Diamond Head's ribbed tuff cone and the fluted
  // Koʻolau pali around the Nuʻuanu Pali (USGS 3DEP via the z14 terrarium tiles, ≈9 m against the fine data's 36 m).
  // Each patch fades in from its edges over ~270 m and steps aside for roads (the road network was fitted to the fine
  // ground: within half a road's width + 3 m the fine ground stands, blending to the detail 20 m further out; tunnels
  // only near their portals). The sea keeps the fine data.
  addDetail(u8, net, RW) {
    if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'DET1') return;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), hl = dv.getUint32(4, true);
    const hdr = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hl))); let o = 8 + hl;
    const cx = (gx) => ((gx + 0.5) / Z14 - P.MX0) * P.K, cz = (gy) => ((gy + 0.5) / Z14 - P.MY0) * P.K;
    for (const p of hdr.patches) {
      const n = p.w * p.h, d = new Int16Array(n), wt = new Uint8Array(n), RAMP = 30;
      decodeDeltaU16(u8.subarray(o, o + n), u8.subarray(o + n, o + 2 * n), n, p.w, d, 0); o += 2 * n;
      const sea = new Uint8Array(n);
      for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) {
        const k = j * p.w + i;
        if (d[k] <= -3990 || this.cbit(p.gx0 + i, p.gy0 + j) === 0) sea[k] = 1;   // (the patch's cells are the mask's cells)
        if (d[k] <= -3990) { d[k] = Math.round(this.raw(cx(p.gx0 + i), cz(p.gy0 + j), false) * 4); continue; }   // the sea: the fine data stays
        wt[k] = Math.min(255, Math.round(255 * Math.min(i, j, p.w - 1 - i, p.h - 1 - j) / RAMP));
      }
      this.detShore(p.w, p.h, d, sea, cx(p.gx0), cz(p.gy0));
      const Q = { gx0: p.gx0, gy0: p.gy0, w: p.w, h: p.h, d, wt, x0: cx(p.gx0), z0: cz(p.gy0), x1: cx(p.gx0 + p.w - 1), z1: cz(p.gy0 + p.h - 1) };
      const cell = (Q.x1 - Q.x0) / (p.w - 1);
      if (net) for (const e of net.query(Q.x0 - 40, Q.z0 - 40, Q.x1 + 40, Q.z1 + 40)) {
        if (net.ea[e] < 0 || net.ec[e] > 7) continue;
        const r0 = (net.ew ? net.ew[e] : RW[net.ec[e]]) / 2 + 3, r1 = r0 + 20, s0 = net.es[e], np = net.np[e], xy = net.xy, tun = net.ef[e] & 2;
        let len = 0; const L = []; for (let q = 0; q + 1 < np; q++) { L.push(len); len += Math.hypot(xy[(s0 + q + 1) * 2] - xy[(s0 + q) * 2], xy[(s0 + q + 1) * 2 + 1] - xy[(s0 + q) * 2 + 1]); }
        for (let q = 0; q + 1 < np; q++) {
          const ax = xy[(s0 + q) * 2], az = xy[(s0 + q) * 2 + 1], bx = xy[(s0 + q + 1) * 2], bz = xy[(s0 + q + 1) * 2 + 1];
          if (tun && L[q] > 60 && len - (L[q] + Math.hypot(bx - ax, bz - az)) > 60) continue;   // deep inside a tunnel: the mountain above doesn't touch the road
          const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r1 - Q.x0) / cell)), i1 = Math.min(p.w - 1, Math.ceil((Math.max(ax, bx) + r1 - Q.x0) / cell));
          const j0 = Math.max(0, Math.floor((Math.min(az, bz) - r1 - Q.z0) / cell)), j1 = Math.min(p.h - 1, Math.ceil((Math.max(az, bz) + r1 - Q.z0) / cell));
          for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
            const k = j * p.w + i; if (!wt[k]) continue;
            const t = (segDist(ax, az, bx, bz, Q.x0 + i * cell, Q.z0 + j * cell) - r0) / (r1 - r0);
            if (t < 1) wt[k] = Math.min(wt[k], Math.max(0, Math.round(255 * t)));
          }
        }
      }
      this.det.push(Q);
    }
    this._lk = -1; this.gen++;
  }
  // The ≈9 m patches carry the same made-up water surface along their shore: a picket of 5–15 m spikes one cell wide on
  // the waterline (Kaimana Beach, below Diamond Head). Cells within two of the sea that stand well above the land behind
  // them come down to it; a cliff keeps its height, the land behind it being as high.
  detShore(w, h, d, sea, x0, z0) {
    const n = w * h, D = new Uint8Array(n).fill(99);
    for (let k = 0; k < n; k++) if (sea[k]) D[k] = 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i; if (i) D[k] = Math.min(D[k], D[k - 1] + 1); if (j) { D[k] = Math.min(D[k], D[k - w] + 1); if (i) D[k] = Math.min(D[k], D[k - w - 1] + 1); if (i < w - 1) D[k] = Math.min(D[k], D[k - w + 1] + 1); } }
    for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) { const k = j * w + i; if (i < w - 1) D[k] = Math.min(D[k], D[k + 1] + 1); if (j < h - 1) { D[k] = Math.min(D[k], D[k + w] + 1); if (i < w - 1) D[k] = Math.min(D[k], D[k + w + 1] + 1); if (i) D[k] = Math.min(D[k], D[k + w - 1] + 1); } }
    const a = []; let fixed = 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, ds = D[k]; if (ds < 1 || ds > 2) continue;
      a.length = 0;
      for (let dj = -5; dj <= 5; dj++) for (let di = -5; di <= 5; di++) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
        const k2 = jj * w + ii; if (D[k2] >= ds + 2 && D[k2] < 99) a.push(d[k2]);
      }
      if (a.length < 6) continue;
      a.sort((x, y) => x - y); const ref = a[Math.floor(a.length * 0.3)], hi = a[Math.floor(a.length * 0.8)];
      if (d[k] > hi + 8 && hi < 100) { d[k] = ref + ds; fixed++; }   // (raw units: 2 m above nearly all of it, a low shore behind; 0.25 m a cell)
    }
    this.detFixed = (this.detFixed || 0) + fixed;
  }
  detailAt(x, z, f) {
    const gx = (x / P.K + P.MX0) * Z14 - 0.5, gy = (z / P.K + P.MY0) * Z14 - 0.5;
    for (const p of this.det) {
      const lx = gx - p.gx0, ly = gy - p.gy0; if (lx < 0 || ly < 0 || lx >= p.w - 1 || ly >= p.h - 1) continue;
      const ix = lx | 0, iy = ly | 0, fx = lx - ix, fy = ly - iy, o = iy * p.w + ix, W = p.wt, a = W[o], b = W[o + 1], c = W[o + p.w], e = W[o + p.w + 1];
      if (!(a | b | c | e)) return f;
      const D = p.d, w = ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + e * fx) * fy) / 255;
      const v = ((D[o] * (1 - fx) + D[o + 1] * fx) * (1 - fy) + (D[o + p.w] * (1 - fx) + D[o + p.w + 1] * fx) * fy) * 0.25;
      return f + (v - f) * w;
    }
    return f;
  }
  s(i, j) { // fine sample at z12 global sample index
    const key = (i >> 8) * 65536 + (j >> 8);
    let t;
    if (key === this._lk) t = this._lt; else { t = this.fine.get(key); this._lk = key; this._lt = t; }
    if (t) return t[((j & 255) << 8) | (i & 255)] * 0.25;
    return this.coarseSample((i + 0.5) / 4 - 0.5, (j + 0.5) / 4 - 0.5);
  }
  raw(x, z, cubic) {
    const gx = (x / P.K + P.MX0) * Z12 - 0.5, gy = (z / P.K + P.MY0) * Z12 - 0.5;
    const ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
    let v;
    if (!cubic) v = (this.s(ix, iy) * (1 - fx) + this.s(ix + 1, iy) * fx) * (1 - fy) + (this.s(ix, iy + 1) * (1 - fx) + this.s(ix + 1, iy + 1) * fx) * fy;
    else {
      const r = [0, 0, 0, 0];
      for (let k = -1; k <= 2; k++) {
        const j = iy + k;
        r[k + 1] = cr(this.s(ix - 1, j), this.s(ix, j), this.s(ix + 1, j), this.s(ix + 2, j), fx);
      }
      v = cr(r[0], r[1], r[2], r[3], fy);
    }
    if (this.det.length) v = this.detailAt(x, z, v);
    const C = this.crater;
    if (C && x >= C.x0 && z >= C.z0 && x < C.x1 && z < C.z1) {   // Halemaʻumaʻu as it is now (the elevation data predates 2018)
      const u = (x - C.x0) / C.st, w = (z - C.z0) / C.st, i = Math.min(C.nx - 2, Math.floor(u)), j = Math.min(C.nz - 2, Math.floor(w)), fx = u - i, fz = w - j, d = C.d, n = C.nx;
      v += (d[j * n + i] * (1 - fx) + d[j * n + i + 1] * fx) * (1 - fz) + (d[(j + 1) * n + i] * (1 - fx) + d[(j + 1) * n + i + 1] * fx) * fz;
    }
    return v;
  }
  // a height correction grid (new − old, decimetres) laid over the elevation data: the 2018 collapse of Halemaʻumaʻu
  addCrater(c) {
    const b = Uint8Array.from(atob(c.d), (ch) => ch.charCodeAt(0)), q = new Int16Array(b.buffer), d = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) d[i] = q[i] / 10;
    this.crater = { x0: c.x0, z0: c.z0, st: c.st, nx: c.nx, nz: c.nz, x1: c.x0 + (c.nx - 1) * c.st, z1: c.z0 + (c.nz - 1) * c.st, d, info: c };
  }
  // how much the crater correction lowers (−) or raises (+) the ground here
  craterDelta(x, z) {
    const C = this.crater; if (!C || x < C.x0 || z < C.z0 || x >= C.x1 || z >= C.z1) return 0;
    const i = Math.round((x - C.x0) / C.st), j = Math.round((z - C.z0) / C.st); return C.d[j * C.nx + i] || 0;
  }
  // The elevation data reads the sea surface as ground in places (radar noise over the water, headlands and islets
  // smeared offshore: a 30–50 m "plateau" off Lanikai, another off Mākaha). The coastline mask keeps the sea itself
  // down, but those samples still bled into the land beside them through the interpolation — sand-coloured ridges
  // along Lanikai Beach, pyramids on the sand at Mākaha and Waimea Bay. Once a tile's coastline is in: a 38 m sample
  // that is all sea may stand no higher than the sea, and one astride the shore no higher than its highest all-land
  // neighbour (a sea cliff keeps its height; a beach can't grow a ridge the land behind it doesn't have).
  // (in slices of a few ms, between which the game keeps drawing: all at once it was a 0.3 s hitch as each island arrived)
  // once the lakes and fishponds have their levels (inland.js), the posts left on the strips between them and the sea
  // (Mōliʻi's wall at Kualoa) stand out on their own: a second pass for lone posts only
  async shoreSpikesAsync() { while (this.fillFix(8, true)) await yieldTask(); }   // (v86: yieldTask, not setTimeout's 4 ms floor)
  async seaClampAsync() { while (this.fillFix(8)) await yieldTask(); while (this.seaClamp(8)) await yieldTask(); }
  // The elevation tiles fill some nearshore water with a smooth made-up surface 30–80 m up (Lanikai, Sunset Beach, the
  // back of Kāneʻohe Bay…). Where the coastline runs a sample seaward of the elevation data's own shore, that surface came
  // ashore as a jagged wall along the beach. Before the sea is zeroed (seaClamp), each shore sample that continues such a
  // fill and stands well above the land behind it is brought down to that land. A real cliff keeps its height: the water
  // off it is real (below sea level a sample or two out), or the land behind it stands as high, or it stands far above
  // the water's made-up surface.
  fillFix(budget = Infinity, spikeOnly = false) {
    const done = spikeOnly ? (this._fs || (this._fs = new Set())) : (this._ff || (this._ff = new Set())); let more = false, n = 0; const t0 = performance.now(); if (!this.ffLog && typeof location !== "undefined" && /fflog/.test(location.search)) { this.ffLog = []; this.ffSkip = []; }
    const B = 5, M = 256 + 2 * B, MM = M * M;
    const K = this._ffK || (this._ffK = new Int8Array(MM)), D = this._ffD || (this._ffD = new Uint8Array(MM)), L = this._ffL || (this._ffL = new Uint8Array(MM)), V = this._ffV || (this._ffV = new Float32Array(MM));
    const a1 = [], a2 = [], a3 = [], nb = [], NB = [-M - 1, -M, -M + 1, -1, 1, M - 1, M, M + 1];
    for (const [key, t] of this.fine) {
      if (done.has(key)) continue;
      if (performance.now() - t0 > budget) { more = true; break; }
      const c = this.coast.get(key); if (c === undefined) continue;
      done.add(key); if (c === 0 || c === 1) continue;
      const tx = Math.floor(key / 65536), ty = key % 65536, gi0 = tx * 256 - B, gj0 = ty * 256 - B;
      // each sample's 4×4 mask block, from its corners and centre: 0 sea, 1 land, 2 both, -1 no data
      for (let r = 0; r < M; r++) for (let q = 0; q < M; q++) {
        const gi = gi0 + q, gj = gj0 + r, o = r * M + q;
        const k1 = this.cbit(gi * 4, gj * 4), k2 = this.cbit(gi * 4 + 3, gj * 4), k3 = this.cbit(gi * 4, gj * 4 + 3), k4 = this.cbit(gi * 4 + 3, gj * 4 + 3), k5 = this.cbit(gi * 4 + 1, gj * 4 + 1);
        if (k1 < 0 || k2 < 0 || k3 < 0 || k4 < 0 || k5 < 0) K[o] = -1; else { const s = k1 + k2 + k3 + k4 + k5; K[o] = s === 0 ? 0 : s === 5 ? 1 : 2; }
        V[o] = (r >= B && q >= B && r < B + 256 && q < B + 256) ? t[(r - B) * 256 + q - B] * 0.25 : this.s(gi, gj);
      }
      // samples to the nearest sea (D, for land) and to the nearest land (L, for sea): chessboard distance, capped
      for (let o = 0; o < MM; o++) { D[o] = K[o] === 0 ? 0 : 99; L[o] = K[o] === 1 ? 0 : 99; }
      const relax = (o, o2) => { if (D[o2] + 1 < D[o]) D[o] = D[o2] + 1; if (L[o2] + 1 < L[o]) L[o] = L[o2] + 1; };
      for (let r = 1; r < M - 1; r++) for (let q = 1; q < M - 1; q++) { const o = r * M + q; relax(o, o - 1); relax(o, o - M); relax(o, o - M - 1); relax(o, o - M + 1); }
      for (let r = M - 2; r >= 1; r--) for (let q = M - 2; q >= 1; q--) { const o = r * M + q; relax(o, o + 1); relax(o, o + M); relax(o, o + M + 1); relax(o, o + M - 1); }
      // shore samples from the third row in to the first, each judged against the (already mended) land just behind it
      for (let ds = 3; ds >= 1; ds--) for (let r = B; r < B + 256; r++) for (let q = B; q < B + 256; q++) {
        const o = r * M + q; if (K[o] < 1 || D[o] !== ds) continue;
        const v = V[o]; if (v < 6 || v > 150) continue;
        a1.length = 0; a2.length = 0; a3.length = 0;
        for (let dr = -4; dr <= 4; dr++) for (let dq = -4; dq <= 4; dq++) {
          const o2 = (r + dr) * M + q + dq, k = K[o2], near2 = Math.abs(dr) <= 2 && Math.abs(dq) <= 2;
          if (k === 0) { if (L[o2] >= 2) a1.push(V[o2]); if (near2) a2.push(V[o2]); }
          else if (k >= 1 && near2 && D[o2] > ds) a3.push(V[o2]);
        }
        if (a3.length < 3) { if (this.ffLog && v >= 30) this.ffSkip.push([gi0 + q, gj0 + r, v, ds, 'n3', a3.length]); continue; }
        a3.sort((x, y) => x - y);
        const ref = a3[Math.floor(a3.length * 0.3)], hi = a3[Math.floor(a3.length * 0.8)];
        // a lone post: far above the third highest of the land round it (a ridge's end has its ridge behind it)
        nb.length = 0; for (const d of NB) { const o2 = o + d; if (K[o2] >= 1) nb.push(V[o2]); }
        nb.sort((x, y) => y - x);
        const third = nb.length >= 3 ? nb[2] : nb.length ? nb[nb.length - 1] : v;
        const spike = v - third > Math.max(20, 0.4 * v) && hi <= Math.max(25, 0.5 * v) && v >= hi + 3;
        let fillOK = false, fill = -1, near = -1;
        if (!spikeOnly && a1.length >= 3 && a2.length >= 1) {
          a1.sort((x, y) => x - y); a2.sort((x, y) => x - y); fill = a1[a1.length >> 1]; near = a2[a2.length >> 1];
          // the water off it is made up (above sea level), it is no higher than that surface beside it (a real cliff
          // stands above its water), and it stands above nearly all of the land just behind it, a low shore (a sea cliff
          // with a valley floor beside it — Molokaʻi's north shore, Kahana, Makapuʻu — has its high ground behind it too)
          fillOK = fill >= 2 && v <= near + Math.max(12, 0.25 * v) && hi <= 25 && v >= hi + 3;
        }
        if (!spike && !fillOK) { if (this.ffLog && v >= 30) this.ffSkip.push([gi0 + q, gj0 + r, v, ds, +fill.toFixed(1), +near.toFixed(1), +hi.toFixed(1), +third.toFixed(1)]); continue; }
        const nv = spike ? (nb.length ? nb[nb.length >> 1] : ref) : ref + 0.5 * ds;
        if (this.ffLog) this.ffLog.push([gi0 + q, gj0 + r, +v.toFixed(1), +nv.toFixed(1), +fill.toFixed(1), spike ? 'S' : 'F']);
        t[(r - B) * 256 + q - B] = Math.round(nv * 4); V[o] = nv; n++;
      }
      // a small knot of high samples on the shore with low land all round it: a few made-up samples propping each other up
      // (Kaupō Beach, under Makapuʻu). Up to a dozen samples (~120 m across) over 30 m, the land round them under half
      // as high: a real hill on the shore is bigger (Lahilahi, Puʻu Ōlaʻi) or rises from high ground (a ridge's end).
      const seen = this._ffS || (this._ffS = new Uint8Array(MM)); seen.fill(0);
      for (let r = B; r < B + 256; r++) for (let q = B; q < B + 256; q++) {
        const o = r * M + q; if (seen[o] || K[o] < 1 || D[o] > 3 || V[o] <= 30) continue;
        const mem = [o], bnd = []; seen[o] = 1; let big = false;
        for (let i = 0; i < mem.length && !big; i++) for (const d of NB) {
          const o2 = mem[i] + d, rr = Math.floor(o2 / M), qq = o2 - rr * M; if (rr < 1 || qq < 1 || rr >= M - 1 || qq >= M - 1) { big = true; break; }
          if (K[o2] < 1 || seen[o2] === 1) continue;
          if (V[o2] > 30) { if (D[o2] > 5 || mem.length >= 12) { big = true; break; } seen[o2] = 1; mem.push(o2); }
          else if (seen[o2] !== 2) { seen[o2] = 2; bnd.push(V[o2]); }
        }
        for (let i = 0; i < mem.length; i++) for (const d of NB) if (seen[mem[i] + d] === 2) seen[mem[i] + d] = 0;   // (a boundary sample may border another knot)
        if (big || bnd.length < 4) continue;
        let lo = Infinity; for (const m2 of mem) lo = Math.min(lo, V[m2]);
        bnd.sort((x, y) => x - y); const bmax = bnd[bnd.length - 1], bmed = bnd[bnd.length >> 1];
        if (bmax > 30 || bmax > 0.5 * lo) continue;
        if (!spikeOnly) {   // and the water off it is the made-up surface
          a1.length = 0; const r0 = Math.floor(mem[0] / M), q0 = mem[0] - r0 * M;
          for (let dr = -4; dr <= 4; dr++) for (let dq = -4; dq <= 4; dq++) { const o2 = (r0 + dr) * M + q0 + dq; if (K[o2] === 0 && L[o2] >= 2) a1.push(V[o2]); }
          if (a1.length < 3) continue; a1.sort((x, y) => x - y); if (a1[a1.length >> 1] < 2) continue;
        }
        for (const m2 of mem) {
          const rr = Math.floor(m2 / M), qq = m2 - rr * M; if (this.ffLog) this.ffLog.push([gi0 + qq, gj0 + rr, +V[m2].toFixed(1), +bmed.toFixed(1), -1, 'K']);
          V[m2] = bmed; if (rr >= B && qq >= B && rr < B + 256 && qq < B + 256) { t[(rr - B) * 256 + qq - B] = Math.round(bmed * 4); n++; }
        }
      }
    }
    if (n) { this._lk = -1; this.gen++; }
    this.fillFixed = (this.fillFixed || 0) + n; this.fillFixMs = (this.fillFixMs || 0) + performance.now() - t0;
    return more;
  }
  seaClamp(budget = Infinity) {
    const kind = (gi, gj) => {   // 0 all sea, 1 all land, 2 both, -1 no data
      let n1 = 0;
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { const b = this.cbit(gi * 4 + c, gj * 4 + r); if (b < 0) return -1; n1 += b; }
      return n1 === 0 ? 0 : n1 === 16 ? 1 : 2;
    };
    const done = this._sc || (this._sc = new Set()); let n = 0, more = false; const t0 = performance.now();
    for (const [key, t] of this.fine) {
      if (done.has(key)) continue;
      if (performance.now() - t0 > budget) { more = true; break; }
      const c = this.coast.get(key); if (c === undefined) continue;   // (its coastline isn't in yet)
      done.add(key); if (c === 1) continue;
      const tx = Math.floor(key / 65536), ty = key % 65536, fl = [];
      for (let r = 0; r < 256; r++) for (let q = 0; q < 256; q++) {
        const o = (r << 8) | q, v = t[o]; if (v <= 0) continue;
        const gi = tx * 256 + q, gj = ty * 256 + r;
        if (c !== 0 && this.cbit(gi * 4 + 1, gj * 4 + 1) === 1 && this.cbit(gi * 4, gj * 4) === 1 && this.cbit(gi * 4 + 3, gj * 4) === 1 && this.cbit(gi * 4, gj * 4 + 3) === 1 && this.cbit(gi * 4 + 3, gj * 4 + 3) === 1) continue;   // (inland: nothing to do — most samples)
        const k = c === 0 ? 0 : kind(gi, gj);
        if (k === 0) { t[o] = -24; fl.push(o); n++; }   // open sea the elevation data had filled in above sea level (re-filled below)
        else if (k === 2) {
          let m = -1e9; const mx = [];
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (di || dj) { const kk = kind(gi + di, gj + dj); if (kk === 1) m = Math.max(m, this.s(gi + di, gj + dj) * 4); else if (kk === 2) mx.push(this.s(gi + di, gj + dj) * 4); }
          // a sliver of shore with no solid land beside it (a spit, a pond wall) stands no higher than the shore beside it:
          // the made-up water surface left lone 50–70 m posts on such slivers (Kualoa)
          if (m === -1e9 && mx.length) { mx.sort((a, b) => a - b); m = mx[mx.length >> 1]; }
          if (m > -1e9 && v > m + 4) { t[o] = m + 4; n++; }
        }
      }
      if (fl.length) this.seaFill(t, tx, ty, fl, kind);
    }
    if (n) { this._lk = -1; this.gen++; }
    this.seaClampMs = (this.seaClampMs || 0) + performance.now() - t0;
    return more;
  }
  // Open sea that the elevation data had filled in above sea level gets its floor back from what's around it: the shore (0)
  // on one side, the real sea floor on the other. A flat stand-in depth left the real deep spots beside it as dark blue
  // lenses on a pale shelf (Keʻanae); zeroed, the shelf itself read as a sandbar.
  seaFill(t, tx, ty, fl, kind) {
    const N = fl.length, at = new Int32Array(65536).fill(-1), W = new Float32Array(N).fill(-24), ext = new Map();
    for (let i = 0; i < N; i++) at[fl[i]] = i;
    const out = (gi, gj) => {   // a neighbour in the next tile: its floor, or NaN when it's made-up sea still to come
      const kk = gi * 1048576 + gj; let v = ext.get(kk);
      if (v === undefined) { v = this.s(gi, gj) * 4; v = v > 0 && kind(gi, gj) === 0 ? NaN : Math.min(v, 0); ext.set(kk, v); }
      return v;
    };
    const DQ = [1, -1, 0, 0], DR = [0, 0, 1, -1];
    for (let it = 0; it < 60; it++) {
      let ch = 0;
      for (let i = 0; i < N; i++) {
        const o = fl[i], r = o >> 8, q = o & 255; let sum = 0, c = 0;
        for (let d = 0; d < 4; d++) {
          const rr = r + DR[d], qq = q + DQ[d]; let v;
          if (rr < 0 || qq < 0 || rr > 255 || qq > 255) v = out(tx * 256 + qq, ty * 256 + rr);
          else { const o2 = (rr << 8) | qq, a = at[o2]; v = a >= 0 ? W[a] : Math.min(t[o2], 0); }
          if (v === v) { sum += v; c++; }
        }
        if (c) { const nv = sum / c; ch = Math.max(ch, Math.abs(nv - W[i])); W[i] = nv; }
      }
      if (ch < 0.5) break;
    }
    for (let i = 0; i < N; i++) t[fl[i]] = Math.round(Math.min(W[i], -12));   // (at least 3 m of water)
  }
  // one cell of the 9 m coastline mask, by mask pixel: 1 land, 0 sea, -1 no data
  cbit(i, j) {
    const tx = Math.floor(i / 1024), ty = Math.floor(j / 1024), key = tx * 65536 + ty;
    let t; if (key === this._ck) t = this._ct; else { t = this.coast.get(key); this._ck = key; this._ct = t; }
    if (t === undefined) return -1;
    if (t === 0 || t === 1) return t;
    const ix = i - tx * 1024, iy = j - ty * 1024;
    return (t[iy * 128 + (ix >> 3)] >> (7 - (ix & 7))) & 1;
  }
  // The coastline as a smooth field: a cubic B-spline over the mask's 9 m cells, 0 out at sea, 1 inland (-1: no data).
  // Its 0.5 contour is the shoreline. Read cell by cell, the mask drew every coast as a staircase of 9 m steps — from
  // the helicopter, every beach had square notches bitten out of it. Straight coasts stay where they were, corners round
  // off, a one-cell causeway keeps ~94% of its width; a lone 9 m cell of land (or sea) melts away.
  landS(x, z) {
    const u = (x / P.K + P.MX0) * 4194304 - 0.5, v = (z / P.K + P.MY0) * 4194304 - 0.5;   // cell centres at whole numbers
    const i = Math.floor(u), j = Math.floor(v), C = this._cb;
    const tx = Math.floor((i - 1) / 1024), ty = Math.floor((j - 1) / 1024);
    let n1 = 0; this._sd = Infinity;
    if (tx === Math.floor((i + 2) / 1024) && ty === Math.floor((j + 2) / 1024)) {   // the 4×4 cells in one tile (nearly always)
      const key = tx * 65536 + ty; let t; if (key === this._ck) t = this._ct; else { t = this.coast.get(key); this._ck = key; this._ct = t; }
      if (t === undefined) return -1;
      if (t === 0 || t === 1) { if (t === 0) this._sd = -Infinity; return t; }
      const bx = i - 1 - tx * 1024, by = j - 1 - ty * 1024;
      for (let r = 0; r < 4; r++) { const row = (by + r) * 128; for (let c = 0; c < 4; c++) { const ix = bx + c, b = (t[row + (ix >> 3)] >> (7 - (ix & 7))) & 1; C[r * 4 + c] = b; n1 += b; } }
    } else {
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
        const b = this.cbit(i - 1 + c, j - 1 + r);
        if (b < 0) { const c0 = this.cbit(Math.floor(u + 0.5), Math.floor(v + 0.5)); this._sd = c0 === 0 ? -Infinity : Infinity; return c0; }   // at the edge of the data: the cell itself
        C[r * 4 + c] = b; n1 += b;
      }
    }
    if (n1 === 16) return 1; if (n1 === 0) { this._sd = -Infinity; return 0; }
    const fx = u - i, fy = v - j, wx = this._wx, wy = this._wy, dx = this._dx, dy = this._dy;
    bspl(fx, wx, dx); bspl(fy, wy, dy);
    let s = 0, gx = 0, gy = 0;
    for (let r = 0; r < 4; r++) {
      const c0 = C[r * 4], c1 = C[r * 4 + 1], c2 = C[r * 4 + 2], c3 = C[r * 4 + 3];
      const a = wx[0] * c0 + wx[1] * c1 + wx[2] * c2 + wx[3] * c3;
      s += wy[r] * a; gy += dy[r] * a; gx += wy[r] * (dx[0] * c0 + dx[1] * c1 + dx[2] * c2 + dx[3] * c3);
    }
    // how far to the shoreline (world units, + inland): the field's offset from 0.5 over its slope. It runs out to
    // ±Infinity along the spine of a narrow causeway, where the field levels off, so thin land keeps its full height.
    const g = Math.hypot(gx, gy) * (4194304 / P.K);
    this._sd = (s - 0.5) / Math.max(g, 1e-9);
    return s;
  }
  // coastline: 1 land, 0 water, -1 unknown (the smooth field's side of the shoreline)
  land(x, z) { const s = this.landS(x, z); return s < 0 ? -1 : s >= 0.5 ? 1 : 0; }
  isWater(x, z) { const l = this.land(x, z); if (l >= 0) return l === 0; return this.raw(x, z, false) < -0.5; }
  // final height used by rendering + physics
  h(x, z, cubic = true, bench = true) {   // (bench false: without the road beds — the relief shading's broad hillshade)
    let h = this.raw(x, z, cubic);
    const s = this.landS(x, z), l = s < 0 ? -1 : s >= 0.5 ? 1 : 0;
    const d = this._sd;
    if (l === 1 && this.bench && bench && !this._bOff) h = this.benchH(x, z, h);   // road beds cut into hillsides (benchRoads)
    return this.shape(x, z, h, l, d);
  }
  // h(x, z, false, true) − h(x, z, false, false): what the road beds did to the ground here, with the elevation and the
  // coastline read once (v86: the road-cut paint asks for both at 4,096 points a tile)
  benchDelta(x, z) {
    if (!this.bench || this._bOff) return 0;
    const h0 = this.raw(x, z, false), s = this.landS(x, z), l = s < 0 ? -1 : s >= 0.5 ? 1 : 0, d = this._sd;
    if (l !== 1) return 0;
    const hb = this.benchH(x, z, h0);
    return hb === h0 ? 0 : this.shape(x, z, hb, l, d) - this.shape(x, z, h0, l, d);
  }
  // the shore, quays, breakwaters and lake beds over the elevation data (l: 1 land, 0 sea, -1 unknown; d: to the shoreline)
  shape(x, z, h, l, d) {
    if (l === 1) {        // land stands at least 0.45 m up, and runs down to the waterline over its last 6 m
      let R = 6;
      if (h < 1.7 && this.quay) { const q = this.quayW(x, z); if (q > 0) { const top = 0.45 + 1.25 * q; if (h < top) h = top; R = 6 - 5.2 * q; } }   // a quay: up 1.7 m, with a wall to the water
      if (h < 0.45) h = 0.45;
      if (d < R) h *= Math.max(0, d) / R;
      if (this.bwCells) { const m = this.bwH(x, z); if (m !== null && h > m - 0.2) h = m - 0.2; }
    } else if (l === 0) { // the sea is at least 1.4 m deep, shelving up to the waterline over its last 4 m
      if (h > -1.4) h = -1.4 - Math.max(0, h) * 0.02;
      if (d > -4) h *= Math.max(0, -d) / 4;
    }
    if (this.cv.size && l !== 0) { const c = this.carveAt(x, z); if (c < h) h = Math.max(c, Math.min(h, 0.3)); }   // lake and river beds (never below the sea's reach)
    return h;
  }
  normal(x, z, e = 2, out) {
    const hx = this.h(x + e, z) - this.h(x - e, z), hz = this.h(x, z + e) - this.h(x, z - e);
    const nx = -hx, ny = 2 * e, nz = -hz; const l = Math.hypot(nx, ny, nz);
    out.set(nx / l, ny / l, nz / l); return out;
  }
  hasFine(x, z) {
    const gx = (x / P.K + P.MX0) * Z12, gy = (z / P.K + P.MY0) * Z12;
    return this.fine.has((gx >> 8) * 65536 + (gy >> 8));
  }
}
// Town waterfronts where the elevation data carries trees and buildings as terrain (a 20–25 m wall along Aliʻi Drive
// in Kailua-Kona, rocky "hills" on the piers by Aloha Tower, the Lahaina banyan, Kaunakakai's wharf, striping at
// Waipahu). Inside these zones the ground may only rise from the shore at a believable grade: 1 m at the water,
// +2.5 m per 36 m sample inland.
const SHORE_FIX = [[-155.9945, 19.6400, 1300], [-157.8680, 21.3090, 1500], [-156.6780, 20.8720, 700], [-157.0265, 21.0830, 800], [-158.0100, 21.3720, 900]];
function shoreFix(t, tx, ty) {
  const x0 = (tx * 256 / Z12 - P.MX0) * P.K, z0 = (ty * 256 / Z12 - P.MY0) * P.K, sz = 256 / Z12 * P.K;
  const zones = SHORE_FIX.map(([lo, la, r]) => { const mx = (lo + 180) / 360, my = (1 - Math.asinh(Math.tan(la * Math.PI / 180)) / Math.PI) / 2; return [(mx - P.MX0) * P.K, (my - P.MY0) * P.K, r]; })
    .filter(([x, z, r]) => x > x0 - r && x < x0 + sz + r && z > z0 - r && z < z0 + sz + r);
  if (!zones.length) return;
  const D = new Uint8Array(65536).fill(99);
  for (let o = 0; o < 65536; o++) if (t[o] <= 4) D[o] = 0;
  for (let r = 0; r < 256; r++) for (let c = 0; c < 256; c++) { const o = r * 256 + c; if (r) D[o] = Math.min(D[o], D[o - 256] + 1); if (c) D[o] = Math.min(D[o], D[o - 1] + 1); }
  for (let r = 255; r >= 0; r--) for (let c = 255; c >= 0; c--) { const o = r * 256 + c; if (r < 255) D[o] = Math.min(D[o], D[o + 256] + 1); if (c < 255) D[o] = Math.min(D[o], D[o + 1] + 1); }
  for (let r = 0; r < 256; r++) for (let c = 0; c < 256; c++) {
    const o = r * 256 + c, d = D[o]; if (d === 0 || d > 6) continue;
    const wx = x0 + (c + 0.5) / 256 * sz, wz = z0 + (r + 0.5) / 256 * sz;
    if (zones.some(([x, z, R]) => Math.hypot(x - wx, z - wz) < R)) t[o] = Math.min(t[o], 4 + 10 * d);
  }
}
// uniform cubic B-spline weights (and their slopes) for the four cells round a point a fraction f past the second one
function bspl(f, o, d) {
  const f2 = f * f, f3 = f2 * f, g = 1 - f;
  o[0] = g * g * g / 6; o[1] = (3 * f3 - 6 * f2 + 4) / 6; o[2] = (-3 * f3 + 3 * f2 + 3 * f + 1) / 6; o[3] = f3 / 6;
  d[0] = -g * g / 2; d[1] = 1.5 * f2 - 2 * f; d[2] = -1.5 * f2 + f + 0.5; d[3] = f2 / 2;
}
function cr(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
