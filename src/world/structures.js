// Road structures: tunnels (Pali, Wilson/Likelike, H-3 Harano & Hospital Rock…) and bridges/viaducts (H-1, H-3, Hāna Hwy…).
// Each structure edge gets a floor/deck profile solved from its abutments, a 3D mesh, and physics queries.
import * as THREE from 'three';
import { RW } from './roads.js';

const GRID = 128, STEP = 6, TUN_H = 7.2, ARCH0 = 4.2, MAXCUT = 16;
// the water surface of a lake (flat) or river (its banks step down the valley) at (x, z): the nearest outline point's level
export function waterLevel(w, x, z) {
  if (!w.vl) return w.level || 0;
  const R = w.ring; let bd = 1e18, bi = 0;
  for (let i = 0; i < R.length; i += 2) { const d = (R[i] - x) ** 2 + (R[i + 1] - z) ** 2; if (d < bd) { bd = d; bi = i / 2; } }
  return w.vl[bi];
}
const col = (h, k = 1) => { const c = new THREE.Color(h); return c.multiplyScalar(k); };
const C_SOFFIT = col('#cfd3d6');   // a deck's underside: lit only by the light thrown up off the ground (warm, dim), so it starts cool and pale
const C_ASPH = col('#3d3f43'), C_CONC = col('#b8b3a6'), C_CONC2 = col('#8f8b80'), C_LINE = col('#e9c23a'), C_WHITE = col('#eeeeea'), C_TILE = col('#d9d4c4');
// tunnel interior is unlit (artificial light): colours carry the shading
const T_FLOOR = col('#26282b'), T_LOW = col('#4c4a45'), T_TILE = col('#8a8576'), T_CROWN = col('#5e5b53'), T_LINE = col('#c9c9c0');

class Buf {
  constructor() { this.P = []; this.N = []; this.C = []; this.I = []; }
  v(p, n, c, k = 1) { this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.C.push(c.r * k, c.g * k, c.b * k); return this.P.length / 3 - 1; }
  // quad with winding fixed so the front face points along n
  quad(p0, p1, p2, p3, n, c, k0 = 1, k1 = k0) {
    const a = this.v(p0, n, c, k0), b = this.v(p1, n, c, k0), cc = this.v(p2, n, c, k1), d = this.v(p3, n, c, k1);
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], wx = p2[0] - p0[0], wy = p2[1] - p0[1], wz = p2[2] - p0[2];
    const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;
    if (fx * n[0] + fy * n[1] + fz * n[2] >= 0) this.I.push(a, b, cc, a, cc, d); else this.I.push(a, cc, b, a, d, cc);
  }
  mesh(mat, ox, oz) {
    if (!this.P.length) return null;
    const g = new THREE.BufferGeometry();
    for (let i = 0; i < this.P.length; i += 3) { this.P[i] -= ox; this.P[i + 2] -= oz; }
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setIndex(this.P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
  }
}

export class Structures {
  constructor(net, H, P, wet = null) {
    this.net = net; this.H = H;
    const E = net.E, xy = net.xy;
    const kind = this.kind = new Uint8Array(E);           // 1 bridge, 2 tunnel
    for (let e = 0; e < E; e++) if (net.ea[e] >= 0 && net.ec[e] <= 7) kind[e] = (net.ef[e] & 2) ? 2 : (net.ef[e] & 1) ? 1 : 0;
    // carriageway half-widths: a tunnel bore or a viaduct deck carries one direction, narrower than the painted road
    this.hw = new Float32Array(E);
    for (let e = 0; e < E; e++) if (kind[e]) this.hw[e] = Math.min((net.ew ? net.ew[e] : RW[net.ec[e]]) / 2, kind[e] === 2 ? 4.6 : 8.5);
    const inc = new Map();
    for (let e = 0; e < E; e++) if (net.ea[e] >= 0 && net.ec[e] <= 7) for (const n of [net.ea[e], net.eb[e]]) { let a = inc.get(n); if (!a) inc.set(n, a = []); a.push(e); }
    // node heights: anchors (touch a normal road, or dead-end) take terrain height; inner structure nodes are relaxed
    const hN = new Map(), anchor = new Map();
    for (let e = 0; e < E; e++) {
      if (!kind[e]) continue;
      for (const n of [net.ea[e], net.eb[e]]) {
        if (anchor.has(n)) continue;
        const list = inc.get(n) || [];
        anchor.set(n, list.length <= 1 || list.some(x => !kind[x]) || (list.some(x => kind[x] === 1) && list.some(x => kind[x] === 2)));   // ends, at-grade junctions and tunnel portals
        hN.set(n, H.h(net.nodes[n * 2], net.nodes[n * 2 + 1]));
      }
    }
    for (let it = 0; it < 200; it++) {
      let delta = 0;
      for (const [n, isA] of anchor) {
        if (isA) continue;
        let sw = 0, sh = 0;
        for (const e of inc.get(n)) { if (!kind[e]) continue; const w = 1 / Math.max(5, net.len[e]); sw += w; sh += w * hN.get(net.other(e, n)); }
        if (sw > 0) { const v = sh / sw; delta = Math.max(delta, Math.abs(v - hN.get(n))); hN.set(n, v); }
      }
      if (delta < 0.02) break;
    }
    this.h0 = new Float32Array(E); this.h1 = new Float32Array(E); this.show = new Uint8Array(E); this.elev = new Uint8Array(E); this.open = new Uint8Array(E);
    this.hump = new Float32Array(E);   // extra height at mid-span (a bridge whose ends sit at the water's edge: see below)
    const isOpen = (n) => { const list = inc.get(n) || []; return list.length <= 1 || list.some(x => !kind[x]); };
    for (let e = 0; e < E; e++) if (kind[e]) this.open[e] = (isOpen(net.ea[e]) ? 1 : 0) | (isOpen(net.eb[e]) ? 2 : 0);
    for (let e = 0; e < E; e++) {
      if (!kind[e]) continue;
      this.h0[e] = hN.get(net.ea[e]); this.h1[e] = hN.get(net.eb[e]);
      if (kind[e] === 2) { this.show[e] = 1; continue; }
      // a bridge over water must clear it: in a flat seaside town both ends sit at the water's edge, so the straight line
      // between them ran at the water's own level — Haleʻiwa's Kamehameha Highway bridge over the Anahulu wasn't built at all
      // and the highway went into the river. Lift the middle of the span (a gentle arch) 2 m clear of the water
      const L = net.len[e];
      if (L > 8) {
        let need = 0;
        for (let d = 4; d <= L - 4; d += 4) {
          const p = this.pointAt(e, d), T = d / L, f = Math.max(0.35, 4 * T * (1 - T));
          let lvl = null;
          if (H.land(p.x, p.z) === 0 && H.h(p.x, p.z, false) < 0.2) lvl = 0.3;   // the sea (and a harbour or canal mouth)
          else if (wet) { const w = wet(p.x, p.z); if (w && w.poly) lvl = waterLevel(w, p.x, p.z); }
          if (lvl !== null) need = Math.max(need, (lvl + 2.0 - p.h) / f);
        }
        if (need > 0) this.hump[e] = Math.min(4, need);
      }
      let maxGap = 0;   // bridges: only model the ones that stand clear of the ground
      for (let d = 0; d <= L; d += 6) { const p = this.pointAt(e, d); maxGap = Math.max(maxGap, p.h - H.h(p.x, p.z, false)); }
      if (maxGap > 1.0) { this.show[e] = 1; this.elev[e] = maxGap > 3 ? 1 : 0; }
    }
    // spatial grid of structure segments + per-chunk bounds (z13 cells)
    this.grid = new Map(); this.chunks = new Map(); this.cuts = [];
    for (let e = 0; e < E; e++) {
      if (!this.show[e]) continue;
      const s = net.es[e], n = net.np[e];
      const mid = this.pointAt(e, net.len[e] / 2);
      const cx = Math.floor((mid.x / P.K + P.MX0) * 8192), cy = Math.floor((mid.z / P.K + P.MY0) * 8192), key = cx * 65536 + cy;
      let c = this.chunks.get(key); if (!c) this.chunks.set(key, c = { edges: [], mesh: null, b: [1e9, 1e9, -1e9, -1e9], ox: 0, oz: 0 });
      c.edges.push(e);
      let acc = 0;
      for (let k = 0; k < n - 1; k++) {
        const ax = xy[(s + k) * 2], az = xy[(s + k) * 2 + 1], bx = xy[(s + k + 1) * 2], bz = xy[(s + k + 1) * 2 + 1], L = Math.hypot(bx - ax, bz - az);
        c.b[0] = Math.min(c.b[0], ax, bx); c.b[1] = Math.min(c.b[1], az, bz); c.b[2] = Math.max(c.b[2], ax, bx); c.b[3] = Math.max(c.b[3], az, bz);
        const x0 = Math.floor((Math.min(ax, bx) - 14) / GRID), x1 = Math.floor((Math.max(ax, bx) + 14) / GRID), z0 = Math.floor((Math.min(az, bz) - 14) / GRID), z1 = Math.floor((Math.max(az, bz) + 14) / GRID);
        for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) { const gk = gx * 100003 + gz; let a = this.grid.get(gk); if (!a) this.grid.set(gk, a = []); a.push(e, k, acc); }
        // tunnel segments where the ground dips into the tube need the terrain cut away
        if (kind[e] === 2 && L > 0.5) {
          const ya = this.hAt(e, acc), yb = this.hAt(e, acc + L); let shallow = false;
          for (let t = 0; t <= 1.0001; t += 0.125) { const g = H.h(ax + (bx - ax) * t, az + (bz - az) * t, false); if (g - (ya + (yb - ya) * t) < TUN_H + 1.5) { shallow = true; break; } }
          if (shallow) this.cuts.push({ ax, az, ya, yb, dx: (bx - ax) / L, dz: (bz - az) / L, L, W: this.hw[e] + 1.6 });
        }
        acc += L;
      }
    }
    this.cutGrid = new Map();   // 256 m cells → cut segments, for quick "is this spot inside a tunnel mouth" tests
    for (const c of this.cuts) {
      const x0 = Math.floor((Math.min(c.ax, c.ax + c.dx * c.L) - 12) / 256), x1 = Math.floor((Math.max(c.ax, c.ax + c.dx * c.L) + 12) / 256);
      const z0 = Math.floor((Math.min(c.az, c.az + c.dz * c.L) - 12) / 256), z1 = Math.floor((Math.max(c.az, c.az + c.dz * c.L) + 12) / 256);
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) { const k = gx * 100003 + gz; let a = this.cutGrid.get(k); if (!a) this.cutGrid.set(k, a = []); a.push(c); }
    }
    for (const c of this.chunks.values()) { c.b[0] -= 40; c.b[1] -= 40; c.b[2] += 40; c.b[3] += 40; c.ox = Math.round((c.b[0] + c.b[2]) / 2); c.oz = Math.round((c.b[1] + c.b[3]) / 2); }
    // tunnel portals (tunnel end touching a non-tunnel road): get a concrete headwall
    this.portals = [];
    for (let e = 0; e < E; e++) {
      if (kind[e] !== 2) continue;
      for (const end of [0, 1]) {
        const n = end ? net.eb[e] : net.ea[e];
        if (!(inc.get(n) || []).some(x => kind[x] !== 2)) continue;
        const s = net.es[e], np = net.np[e], i0 = end ? s + np - 1 : s, i1 = end ? s + np - 2 : s + 1;
        let dx = xy[i1 * 2] - xy[i0 * 2], dz = xy[i1 * 2 + 1] - xy[i0 * 2 + 1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        this.portals.push({ x: xy[i0 * 2], z: xy[i0 * 2 + 1], dx, dz, y: end ? this.h1[e] : this.h0[e], hw: this.hw[e] + 1.6, e });
      }
    }
    let nt = 0, nb = 0; for (let e = 0; e < E; e++) if (this.show[e]) kind[e] === 2 ? nt++ : nb++;
    this.count = { tunnels: nt, bridges: nb, cuts: this.cuts.length, chunks: this.chunks.size };
  }
  hAt(e, d) { const L = this.net.len[e], T = L > 0 ? Math.max(0, Math.min(1, d / L)) : 0; return this.h0[e] + (this.h1[e] - this.h0[e]) * T + (this.hump ? this.hump[e] * 4 * T * (1 - T) : 0); }
  pointAt(e, d) { // position, direction and profile height at arc-length d along edge e
    const net = this.net, s = net.es[e], n = net.np[e], xy = net.xy; let acc = 0;
    for (let k = 0; k < n - 1; k++) {
      const ax = xy[(s + k) * 2], az = xy[(s + k) * 2 + 1], bx = xy[(s + k + 1) * 2], bz = xy[(s + k + 1) * 2 + 1], L = Math.hypot(bx - ax, bz - az);
      if (acc + L >= d || k === n - 2) { const t = L > 0 ? Math.max(0, Math.min(1, (d - acc) / L)) : 0; return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: (bx - ax) / (L || 1), dz: (bz - az) / (L || 1), h: this.hAt(e, d) }; }
      acc += L;
    }
    return { x: xy[s * 2], z: xy[s * 2 + 1], dx: 1, dz: 0, h: this.h0[e] };
  }
  // height of the driving surface for traffic at arc length d (falls back to terrain for unmodelled edges)
  edgeH(e, d, terrain) { if (!this.show[e]) return terrain; const h = this.hAt(e, d); return this.kind[e] === 2 ? h : Math.max(h, terrain); }
  // physics query: the structure surface supporting an object at (x,z) whose height is y.
  // y === null: placement (bridges only). dir {x,z,e}: heading + current support edge — a structure is only
  // entered when travelling roughly along it, so riding under an overpass or across a tunnel's line doesn't snap.
  at(x, z, y, dir) {
    const list = this.grid.get(Math.floor(x / GRID) * 100003 + Math.floor(z / GRID)); if (!list) return null;
    const net = this.net, xy = net.xy; let best = null, bestS = 1e9;
    for (let i = 0; i < list.length; i += 3) {
      const e = list[i], k = list[i + 1], s = net.es[e] + k;
      const ax = xy[s * 2], az = xy[s * 2 + 1], dx = xy[s * 2 + 2] - ax, dz = xy[s * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9;
      let t = ((x - ax) * dx + (z - az) * dz) / L2, cap = 0;
      if (t < 0) { t = 0; cap = 1; } else if (t > 1) { t = 1; cap = 2; }
      if ((cap === 1 && k === 0 && (this.open[e] & 1)) || (cap === 2 && k === net.np[e] - 2 && (this.open[e] & 2))) continue;  // past a portal/abutment
      const px = ax + dx * t, pz = az + dz * t, lat = Math.hypot(x - px, z - pz), type = this.kind[e];
      const hw = this.hw[e] + (type === 2 ? 1.6 : 0.6);
      if (lat > hw + 0.4) continue;
      const L = Math.sqrt(L2), h = this.hAt(e, list[i + 2] + L * t);
      if (y === null) { if (type === 1 && (!best || h > best.h)) best = { h, type, e, lat, hw, px, pz, dx: dx / L, dz: dz / L, cap, show: this.show[e] }; continue; }
      if (type === 2 ? (y > h + TUN_H + 0.5 || y < h - 3.5) : (y < h - 1.2 || y > h + 8)) continue;   // anything inside the tube volume is in the tunnel (that ground is cut away)
      if (dir && e !== dir.e && Math.abs(dx * dir.x + dz * dir.z) / L < 0.5) continue;
      const sc = Math.abs(y - h) + lat * 0.05;
      if (sc < bestS) { bestS = sc; best = { h, type, e, lat, hw, px, pz, dx: dx / L, dz: dz / L, cap, show: this.show[e] }; }
    }
    return best;
  }
  // ---------- meshes ----------
  update(cam, group, R, budgetMs = 6) {
    const t0 = performance.now(); const todo = [];
    for (const c of this.chunks.values()) {
      const ddx = Math.max(c.b[0] - cam.x, 0, cam.x - c.b[2]), ddz = Math.max(c.b[1] - cam.z, 0, cam.z - c.b[3]), d = Math.hypot(ddx, ddz);
      if (d < R && !c.mesh) todo.push([d, c]);
      else if (d > R + 2500 && c.mesh) { group.remove(c.mesh); c.mesh.traverse(o => { if (o.geometry) o.geometry.dispose(); }); c.mesh = null; }
    }
    todo.sort((a, b) => a[0] - b[0]);
    for (const [, c] of todo) { c.mesh = this.buildChunk(c); group.add(c.mesh); if (performance.now() - t0 > budgetMs) break; }
    return todo.length;
  }
  buildChunk(c) {
    const lit = new Buf(), dark = new Buf(), lamps = new Buf(), net = this.net, H = this.H;
    for (const e of c.edges) {
      const L = net.len[e], steps = Math.max(1, Math.ceil(L / STEP)), hw = this.hw[e];
      const S = [];
      for (let i = 0; i <= steps; i++) S.push(this.pointAt(e, L * i / steps));
      for (let i = 0; i <= steps; i++) { const a = S[Math.max(0, i - 1)], b = S[Math.min(steps, i + 1)]; let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; S[i].tx = dx / l; S[i].tz = dz / l; S[i].lx = -S[i].tz; S[i].lz = S[i].tx; }
      const at = (p, u, v) => [p.x + p.lx * u, p.h + v, p.z + p.lz * u];
      if (this.kind[e] === 1) {
        const th = 1.3, pw = 0.35, ph = 0.95, W = hw + pw;
        for (let i = 0; i < steps; i++) {
          const a = S[i], b = S[i + 1], nL = [a.lx, 0, a.lz], nR = [-a.lx, 0, -a.lz];
          lit.quad(at(a, -hw, 0.06), at(a, hw, 0.06), at(b, hw, 0.06), at(b, -hw, 0.06), [0, 1, 0], C_ASPH);           // deck
          lit.quad(at(a, hw, 0.06), at(a, hw, ph), at(b, hw, ph), at(b, hw, 0.06), nR, C_CONC);                         // parapet inner faces
          lit.quad(at(a, -hw, 0.06), at(a, -hw, ph), at(b, -hw, ph), at(b, -hw, 0.06), nL, C_CONC);
          lit.quad(at(a, hw, ph), at(a, W, ph), at(b, W, ph), at(b, hw, ph), [0, 1, 0], C_TILE);                       // parapet tops
          lit.quad(at(a, -W, ph), at(a, -hw, ph), at(b, -hw, ph), at(b, -W, ph), [0, 1, 0], C_TILE);
          lit.quad(at(a, W, ph), at(a, W, 0.06 - th), at(b, W, 0.06 - th), at(b, W, ph), nL, C_CONC2);                  // outer faces
          lit.quad(at(a, -W, ph), at(a, -W, 0.06 - th), at(b, -W, 0.06 - th), at(b, -W, ph), nR, C_CONC2);
          // soffit: lit as if it faced mostly sideways — facing straight down, the hemisphere light gave it nothing but the
          // olive-brown ground colour, and every overpass underside read khaki
          { const l = Math.hypot(a.lx, 0.2, a.lz) || 1; lit.quad(at(a, -W, 0.06 - th), at(a, W, 0.06 - th), at(b, W, 0.06 - th), at(b, -W, 0.06 - th), [a.lx / l, -0.2 / l, a.lz / l], C_SOFFIT); }
          if (i % 2 === 0) { const w = 0.12; lit.quad(at(a, -w, 0.09), at(a, w, 0.09), at(b, w, 0.09), at(b, -w, 0.09), [0, 1, 0], net.ec[e] <= 1 ? C_WHITE : C_LINE); }
          if (i % 5 === 4 || (i === steps - 1 && steps < 5)) {   // piers
            const p = b, top = p.h - th, g = H.h(p.x, p.z, false);
            if (top - g > 2.5) {
              const s = 0.8 + Math.min(1.2, (top - g) / 30);
              for (const off of hw > 5 ? [-hw * 0.55, hw * 0.55] : [0]) {
                const cx = p.x + p.lx * off, cz = p.z + p.lz * off;
                const cr = [[s, s], [s, -s], [-s, -s], [-s, s]].map(([u, w]) => [cx + p.tx * u + p.lx * w, cz + p.tz * u + p.lz * w]);
                for (let k = 0; k < 4; k++) {
                  const [x0, z0] = cr[k], [x1, z1] = cr[(k + 1) % 4]; const nx = (x0 + x1) / 2 - cx, nz = (z0 + z1) / 2 - cz, l = Math.hypot(nx, nz) || 1;
                  lit.quad([x0, g - 2, z0], [x1, g - 2, z1], [x1, top, z1], [x0, top, z0], [nx / l, 0, nz / l], C_CONC2);
                }
              }
            }
          }
        }
      } else {
        // tunnel tube: rectangle to ARCH0 then an elliptical arch to TUN_H; unlit, faces inward
        const W = hw + 1.6, prof = [[-W, 0], [W, 0]];
        for (let k = 0; k <= 10; k++) { const a = k / 10 * Math.PI; prof.push([Math.cos(a) * W, ARCH0 + Math.sin(a) * (TUN_H - ARCH0)]); }
        prof.push([-W, 0]);
        for (let i = 0; i < steps; i++) {
          const a = S[i], b = S[i + 1], ka = i % 2 ? 0.8 : 1.0, kb = (i + 1) % 2 ? 0.8 : 1.0;
          for (let k = 0; k < prof.length - 1; k++) {
            const [u0, v0] = prof[k], [u1, v1] = prof[k + 1];
            let nu = -(v1 - v0), nv = u1 - u0; const l = Math.hypot(nu, nv) || 1; nu /= l; nv /= l;
            if (nu * -(u0 + u1) / 2 + nv * (3.2 - (v0 + v1) / 2) < 0) { nu = -nu; nv = -nv; }
            const c0 = k === 0 ? T_FLOOR : Math.max(v0, v1) < 1.3 ? T_LOW : Math.min(v0, v1) > TUN_H - 1.2 ? T_CROWN : T_TILE;
            dark.quad(at(a, u0, v0), at(a, u1, v1), at(b, u1, v1), at(b, u0, v0), [a.lx * nu, nv, a.lz * nu], c0, ka, kb);
          }
          if (i % 2 === 0) {
            const w = 0.12; dark.quad(at(a, -w, 0.05), at(a, w, 0.05), at(b, w, 0.05), at(b, -w, 0.05), [0, 1, 0], T_LINE);
            const y = TUN_H - 0.15; lamps.quad(at(a, -0.35, y), at(a, 0.35, y), at(b, 0.35, y), at(b, -0.35, y), [0, -1, 0], Structures.LAMP);
          }
        }
      }
    }
    for (const pt of this.portals) {   // concrete headwalls around tunnel mouths
      if (pt.x < c.b[0] || pt.x > c.b[2] || pt.z < c.b[1] || pt.z > c.b[3]) continue;
      const lx = -pt.dz, lz = pt.dx, P = (u, v, d) => [pt.x + lx * u + pt.dx * d, pt.y + v, pt.z + lz * u + pt.dz * d];
      const box = (u0, u1, v0, v1, d0, d1) => {
        lit.quad(P(u0, v0, d0), P(u1, v0, d0), P(u1, v1, d0), P(u0, v1, d0), [-pt.dx, 0, -pt.dz], C_CONC);
        lit.quad(P(u1, v0, d0), P(u1, v0, d1), P(u1, v1, d1), P(u1, v1, d0), [lx, 0, lz], C_CONC);
        lit.quad(P(u0, v0, d0), P(u0, v0, d1), P(u0, v1, d1), P(u0, v1, d0), [-lx, 0, -lz], C_CONC);
        lit.quad(P(u0, v1, d0), P(u1, v1, d0), P(u1, v1, d1), P(u0, v1, d1), [0, 1, 0], C_CONC);
      };
      const W = pt.hw;
      box(W, W + 2, -1.5, 10, -0.6, 1.4); box(-W - 2, -W, -1.5, 10, -0.6, 1.4); box(-W, W, TUN_H - 0.25, 10, -0.6, 1.4);
    }
    const grp = new THREE.Group(); grp.position.set(c.ox, 0, c.oz);
    const M = Structures.mats || (Structures.mats = {
      lit: new THREE.MeshLambertMaterial({ vertexColors: true }),
      dark: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }),
      lamp: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }),
    });
    for (const [b, m] of [[lit, M.lit], [dark, M.dark], [lamps, M.lamp]]) { const mesh = b.mesh(m, c.ox, c.oz); if (mesh) grp.add(mesh); }
    return grp;
  }
  // true when ground at (x,z,y) lies inside a tunnel's tube volume (trees and props must not stand there)
  inCut(x, z, y) {
    const list = this.cutGrid.get(Math.floor(x / 256) * 100003 + Math.floor(z / 256)); if (!list) return false;
    for (const c of list) {
      const rx = x - c.ax, rz = z - c.az, al = rx * c.dx + rz * c.dz;
      if (al < -3 || al > c.L + 3) continue;
      if (Math.abs(rx * c.dz - rz * c.dx) > c.W + 2) continue;
      if (y < c.ya + (c.yb - c.ya) * Math.max(0, Math.min(1, al / c.L)) + TUN_H + 1.5) return true;
    }
    return false;
  }
  // tunnel segments whose terrain must be cut away, with distance to (x,z)
  nearCuts(x, z, out, R = 3500) {
    for (const c of this.cuts) {
      let t = (x - c.ax) * c.dx + (z - c.az) * c.dz; t = t < 0 ? 0 : t > c.L ? c.L : t;
      const d = Math.hypot(x - c.ax - c.dx * t, z - c.az - c.dz * t);
      if (d < R) out.push([d, c]);
    }
    return out;
  }
}
Structures.LAMP = new THREE.Color(4.0, 3.3, 2.1);
Structures.MAXCUT = MAXCUT;
