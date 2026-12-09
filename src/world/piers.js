// Harbour piers and docks from the map (road class 10). Painted onto the terrain they sat under the water like flat
// stripes; over the water they are now timber decks on pilings. Decks are built near the player in 1 km cells; the
// bike rides on them (Game.groundAt) and boats bump into them (Boat.blocked).
import * as THREE from 'three';
import { VB, PROP_MAT, S } from './props.js';
import { mooredBoat } from './marina.js';
import { mulberry } from '../core.js';
import { RW } from './roads.js';

const CELL = 1000, G = 40, DECK = 1.35, W = 3.0, NEAR = 1300, BOATS = 900;
const DECK_C = S('board', '#8d7b64'), RAIL_C = S('wood', '#6b5945'), PILE_C = S('wood', '#4f4033'), CLEAT_C = S('metal', '#3a3a38');
const CON_C = S('concrete', '#8f8b83'), CON_D = S('concrete', '#6f6c66'), DECK_R = 1.9;   // concrete piers: a service road out over the water

export class Piers {
  constructor(net, heights) {
    this.net = net; this.H = heights;
    this.group = new THREE.Group(); this.group.name = 'piers';
    this.segs = []; this.grid = new Map(); this.byCell = new Map(); this.cells = new Map(); this.wet = new Set();
    this.boats = new Map();   // moored hulls by 40 m grid cell: [cx, cz, ux, uz, half length, half beam] (solid to the player's boat)
    this.index();
  }
  // every pier edge that touches the water becomes a run of deck segments (and is no longer painted on the seabed)
  index() {
    const n = this.net, H = this.H, xy = n.xy;
    for (let e = 0; e < n.ec.length; e++) {
      if (n.ec[e] !== 10) continue;   // (piers are draw-only edges: no routing node, ea < 0)
      const s = n.es[e], np = n.np[e];
      // (along the whole run, not just at its corners: a straight pier with both ends on the bank crossed open water and was
      // never built — painted on the seabed under Pearl Harbor and Keʻehi instead)
      let wet = 0; for (let i = 0; i < np - 1 && !wet; i++) { const ax = xy[(s + i) * 2], az = xy[(s + i) * 2 + 1], bx = xy[(s + i + 1) * 2], bz = xy[(s + i + 1) * 2 + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3)); for (let k = 0; k <= n && !wet; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n; if (H.h(x, z) < 0.3 || H.isWater(x, z)) wet++; } }   // (harbour basins can sit a little above 0 in the elevation data)
      if (!wet) continue;
      this.wet.add(e);
      for (let i = 0; i < np - 1; i++) {
        const ax = xy[(s + i) * 2], az = xy[(s + i) * 2 + 1], bx = xy[(s + i + 1) * 2], bz = xy[(s + i + 1) * 2 + 1];
        const L = Math.hypot(bx - ax, bz - az); if (!(L > 0.3 && L < 3000)) continue;
        this.add(ax, az, bx, bz, this.endY(ax, az, DECK), this.endY(bx, bz, DECK), W, 0);
      }
    }
    // Service roads that run out over the water — the map draws many working piers that way (Pearl Harbor's naval piers,
    // Port Allen, Hāna, Heʻeia Kea, the Makai Research Pier, Honolulu Harbor's Pier 1): beyond the 30 m that fillRoadGaps
    // bridges with land they were painted on the seabed, nothing to ride or bump into. Each wet stretch becomes a concrete
    // pier as wide as the road, 4 m onto the bank at each end.
    for (let e = 0; e < n.ec.length; e++) {
      const c = n.ec[e]; if (c > 7 || n.ea[e] < 0 || (n.ef[e] & 3)) continue;
      const s = n.es[e], np = n.np[e], pts = [];
      for (let i = 0; i < np - 1; i++) {
        const ax = xy[(s + i) * 2], az = xy[(s + i) * 2 + 1], bx = xy[(s + i + 1) * 2], bz = xy[(s + i + 1) * 2 + 1], m = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3));
        for (let k = i ? 1 : 0; k <= m; k++) { const x = ax + (bx - ax) * k / m, z = az + (bz - az) * k / m; pts.push([x, z, H.land(x, z) === 0 && H.h(x, z) < 0.3]); }
      }
      let k = 0;
      while (k < pts.length) {
        if (!pts[k][2]) { k++; continue; }
        let a = k, b = k; while (b + 1 < pts.length && pts[b + 1][2]) b++;
        k = b + 1;
        let len = 0; for (let q = a; q < b; q++) len += Math.hypot(pts[q + 1][0] - pts[q][0], pts[q + 1][1] - pts[q][1]);
        if (len < 24) continue;   // (fillRoadGaps gives short gaps land)
        const a0 = Math.max(0, a - 1), b0 = Math.min(pts.length - 1, b + 1), wd = Math.max(4, (n.ew ? n.ew[e] : RW[c]) || 5);
        for (let q = a0; q < b0; q++) {
          const [ax, az] = pts[q], [bx, bz] = pts[q + 1];
          this.add(ax, az, bx, bz, this.endY(ax, az, DECK_R), this.endY(bx, bz, DECK_R), wd, 1);
        }
        this.roadDecks = (this.roadDecks || 0) + 1;
      }
    }
  }
  // a deck end: at least the deck height; on the bank a little above the ground, but no higher than a quay top (a pier whose
  // root the map puts 5–6 m up a bank ramped down to the water like a slide)
  endY(x, z, deck) { return Math.max(deck, Math.min(this.H.h(x, z) + 0.3, 3.0)); }
  add(ax, az, bx, bz, ya, yb, w, kind) {
    const k = this.segs.length; this.segs.push([ax, az, bx, bz, ya, yb, w, kind]);
    const x0 = Math.floor((Math.min(ax, bx) - w) / G), x1 = Math.floor((Math.max(ax, bx) + w) / G), z0 = Math.floor((Math.min(az, bz) - w) / G), z1 = Math.floor((Math.max(az, bz) + w) / G);
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) { const key = gx * 1e6 + gz; let L2 = this.grid.get(key); if (!L2) this.grid.set(key, L2 = []); L2.push(k); }
    const ck = Math.floor((ax + bx) / 2 / CELL) * 1e5 + Math.floor((az + bz) / 2 / CELL); let C = this.byCell.get(ck); if (!C) this.byCell.set(ck, C = []); C.push(k);
  }
  // deck height under (x, z), or null when not on a pier
  at(x, z, pad = 0) {
    const L = this.grid.get(Math.floor(x / G) * 1e6 + Math.floor(z / G)); if (!L) return null;
    let best = null;
    for (const k of L) {
      const [ax, az, bx, bz, ya, yb, w] = this.segs[k], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
      let t = ((x - ax) * dx + (z - az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      if (Math.hypot(ax + dx * t - x, az + dz * t - z) > w / 2 + pad) continue;
      const y = ya + (yb - ya) * t; if (best === null || y > best) best = y;
    }
    return best;
  }
  // a boat hull point running into a deck that stands over the water
  hits(x, z, pad = 0.3) { const y = this.at(x, z, pad); return (y !== null && (this.H.h(x, z) < 0.6 || this.H.isWater(x, z))) || this.boatAt(x, z, pad); }
  // a moored hull within pad metres of (x, z)
  boatAt(x, z, pad = 0) {
    const L = this.boats.get(Math.floor(x / G) * 1e6 + Math.floor(z / G)); if (!L) return false;
    for (const b of L) { const dx = x - b[0], dz = z - b[1], a = dx * b[2] + dz * b[3], c = -dx * b[3] + dz * b[2]; if (Math.abs(a) < b[4] + pad && Math.abs(c) < b[5] + pad) return true; }
    return false;
  }
  update(focus) {
    if (!this.segs.length) return;
    const cx = Math.floor(focus.x / CELL), cz = Math.floor(focus.z / CELL);
    let built = 0;
    for (let i = -1; i <= 1 && !built; i++) for (let j = -1; j <= 1 && !built; j++) {   // at most one cell a frame (no hitch)
      const ck = (cx + i) * 1e5 + (cz + j); if (this.cells.has(ck) || !this.byCell.has(ck)) continue;
      const ox = (cx + i + 0.5) * CELL, oz = (cz + j + 0.5) * CELL;
      if (Math.hypot(ox - focus.x, oz - focus.z) > NEAR + CELL * 0.71) continue;
      const m = this.build(this.byCell.get(ck), ox, oz); this.cells.set(ck, { m, x: ox, z: oz, ck, list: this.byCell.get(ck), boats: null, bm: null }); if (m) this.group.add(m); built++;
    }
    // moored boats: their own mesh per cell, only within ~900 m (specks beyond that), one cell a frame
    let moored = 0; const BR = this.boatR || BOATS;
    for (const c of this.cells.values()) {
      const d = Math.hypot(c.x - focus.x, c.z - focus.z);
      if (!c.bm && !moored && d < BR + CELL * 0.71) { const vb = new VB(); c.boats = this.moor(vb, c.list, c.x, c.z, focus, c.ck); c.bm = vb.P.length ? new THREE.Mesh(vb.build(), PROP_MAT) : true; if (c.bm !== true) { c.bm.position.set(c.x, 0, c.z); c.bm.matrixAutoUpdate = false; c.bm.updateMatrix(); this.group.add(c.bm); } moored++; }
      else if (c.bm && d > BR + CELL * 1.1) this.dropBoats(c);
    }
    for (const [ck, c] of this.cells) {
      if (Math.hypot(c.x - focus.x, c.z - focus.z) < NEAR + CELL * 1.2) continue;
      if (c.m) { this.group.remove(c.m); c.m.geometry.dispose(); }
      this.dropBoats(c);
      this.cells.delete(ck);
    }
  }
  // Boats in the slips: along each side of every deck run, hulls parallel to it (a finger pier's slip, or side-tied along
  // a main dock), wherever the whole hull floats clear of docks and other boats. A few slips stand empty.
  moor(vb, list, ox, oz, focus, ck) {
    const H = this.H, r = mulberry((ck * 2654435761) >>> 0), occ = new Set(), placed = [];
    const OC = 2.5, okey = (x, z) => Math.floor(x / OC) * 1e6 + Math.floor(z / OC);
    const free = (cx, cz, ux, uz, hl, hb) => {
      if (focus && Math.hypot(cx - focus.x, cz - focus.z) < hl + 14) return false;   // never build a hull around the player
      for (let a = -1; a <= 1.001; a += 0.5) for (let c = -1; c <= 1.001; c += 1) {
        const x = cx + ux * a * hl - uz * c * hb, z = cz + uz * a * hl + ux * c * hb;
        if (H.land(x, z) === 1 || H.h(x, z, false) > -0.7 || this.at(x, z, 0.15) !== null || occ.has(okey(x, z))) return false;
      }
      return true;
    };
    const mark = (cx, cz, ux, uz, hl, hb) => { for (let a = -hl - 0.6; a <= hl + 0.6; a += OC * 0.5) for (let c = -hb - 0.4; c <= hb + 0.4; c += OC * 0.5) occ.add(okey(cx + ux * a - uz * c, cz + uz * a + ux * c)); };
    for (const k of list) {
      const [ax, az, bx, bz, , , , kind] = this.segs[k], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 7 || kind) continue;   // (no yachts along the navy's piers)
      const ux = dx / L, uz = dz / L;
      for (const s of [-1, 1]) {
        let t = 0.8 + r() * 1.5;
        while (t < L - 4) {
          const type = r() < 0.6 ? 0 : r() < 0.6 ? 1 : 2, len = [10, 13.5, 11.5][type], bm = [3.3, 4.3, 4.0][type], want = r() < 0.86;
          let sc = 0.85 + r() * 0.35, hl = 0, hb = 0, cx = 0, cz = 0, ok = false;
          // the map's docks are wider than real finger piers: when the slip is tight, try a smaller boat before giving up
          for (const k of [1, 0.8, 0.64]) {
            const s2 = sc * k; hl = len * s2 / 2; hb = bm * s2 / 2; if (t + hl * 2 > L + 3) continue;
            const off = W / 2 + hb + 0.4; cx = ax + ux * (t + hl) - uz * s * off; cz = az + uz * (t + hl) + ux * s * off;
            if (want && free(cx, cz, ux, uz, hl, hb)) { sc = s2; ok = true; break; }
          }
          if (!hl || t + hl * 2 > L + 3) break;
          if (ok) {
            const bow = r() < 0.5 ? 1 : -1, ry = Math.atan2(ux * bow, uz * bow);
            vb.push(cx - ox, 0, cz - oz, ry, sc, false); mooredBoat(vb, type, r); vb.pop();
            mark(cx, cz, ux, uz, hl, hb);
            const rec = [cx, cz, ux, uz, hl, hb], g0 = Math.floor((cx - hl - 1) / G), g1 = Math.floor((cx + hl + 1) / G), h0 = Math.floor((cz - hl - 1) / G), h1 = Math.floor((cz + hl + 1) / G);
            for (let gx = g0; gx <= g1; gx++) for (let gz = h0; gz <= h1; gz++) { const key = gx * 1e6 + gz; let B = this.boats.get(key); if (!B) this.boats.set(key, B = []); B.push(rec); placed.push([key, rec]); }
          }
          t += hl * 2 + 1.2 + r() * 1.4;
        }
      }
    }
    return placed;
  }
  dropBoats(c) {
    if (c.bm && c.bm !== true) { this.group.remove(c.bm); c.bm.geometry.dispose(); }
    if (c.boats) for (const [k, b] of c.boats) { const L = this.boats.get(k); if (L) { const i = L.indexOf(b); if (i >= 0) L.splice(i, 1); if (!L.length) this.boats.delete(k); } }
    c.bm = null; c.boats = null;
  }
  build(list, ox, oz) {
    const vb = new VB(), H = this.H;
    for (const k of list) {
      const [ax, az, bx, bz, ya, yb, w, kind] = this.segs[k], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), ry = Math.atan2(dx, dz);
      vb.push(ax - ox, 0, az - oz, ry, 1, false);
      if (kind === 1) {   // concrete: a thick slab with low kerbs, square columns in rows across it
        vb.slab([0, ya - 0.3, -0.25], [0, yb - 0.3, L + 0.25], w, 0.6, CON_C);
        for (const s of [-1, 1]) vb.slab([s * (w / 2 - 0.15), ya + 0.08, 0], [s * (w / 2 - 0.15), yb + 0.08, L], 0.3, 0.16, CON_D);
        const n = Math.max(1, Math.round(L / 6)), rows = w > 9 ? [-1, 0, 1] : [-1, 1];
        for (let i = 0; i <= n; i++) {
          const t = i / n, y = ya + (yb - ya) * t, floor = H.h(ax + dx * t, az + dz * t);
          if (floor > y - 0.9) continue;
          const bot = Math.max(floor - 0.5, -8), h = y - 0.6 - bot;
          for (const s of rows) vb.box(0.55, h, 0.55, s * (w / 2 - 0.6), bot + h / 2, L * t, CON_D);
        }
        vb.pop(); continue;
      }
      vb.slab([0, ya - 0.09, -0.15], [0, yb - 0.09, L + 0.15], W, 0.18, DECK_C);                                  // planking (overlaps the next run)
      for (const s of [-1, 1]) vb.slab([s * (W / 2 - 0.07), ya + 0.07, 0], [s * (W / 2 - 0.07), yb + 0.07, L], 0.14, 0.14, RAIL_C);   // rub rails
      const n = Math.max(1, Math.round(L / 3.2));
      for (let i = 0; i <= n; i++) {
        const t = i / n, y = ya + (yb - ya) * t, wx = ax + dx * t, wz = az + dz * t, floor = H.h(wx, wz);
        if (floor > y - 0.6) continue;                                                                          // on the bank: no piling
        const bot = Math.max(floor - 0.5, -6), h = y - 0.12 - bot;
        for (const s of [-1, 1]) vb.cyl(0.15, 0.17, h, s * (W / 2 - 0.15), bot + h / 2, L * t, PILE_C, 4, 0, 0, 0, true);
        if (i % 2 === 1) vb.box(0.26, 0.09, 0.1, (i % 4 === 1 ? 1 : -1) * (W / 2 - 0.3), y + 0.04, L * t, CLEAT_C);  // cleats to tie up to
      }
      vb.pop();
    }
    if (!vb.P.length) return null;
    const m = new THREE.Mesh(vb.build(), PROP_MAT); m.position.set(ox, 0, oz); m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  }
}
