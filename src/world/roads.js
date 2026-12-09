// Road network per region (Overture/OSM): drawing into terrain textures, nearest-road queries,
// graph for NPC traffic and GPS routing.
export const RW = [24, 18, 13, 11, 9.5, 7, 5, 4.2, 46, 22, 6]; // widths by class (8 runway, 9 taxiway, 10 pier)
// one carriageway of a divided road (classes 0–3): the map draws each direction as its own line, and RW is the whole road
export const RWH = [15, 11, 9, 8];
const CELL = 256, BIG = 4096;
export class RoadNet {
  constructor(region, bundle, off) {
    const { hdr, a } = bundle;
    this.region = region; this.names = hdr.names;
    // ramps and aisles mapped inside parking garages (and drives under a building) leave the network: traffic, the GPS and
    // the map used to send cars straight into the walls. They stay painted, so the stub up to the garage door still shows.
    if (off) for (const e of off) if (e < a.ea.length) { a.ea[e] = -1; a.eb[e] = -1; }
    const nn = a.nodes.length / 2;
    this.nodes = new Float32Array(nn * 2);
    for (let i = 0; i < nn * 2; i++) this.nodes[i] = a.nodes[i] / 10;
    this.ea = a.ea; this.eb = a.eb; this.ec = a.ec; this.ef = a.ef; this.en = a.en;
    const E = a.ea.length; this.E = E;
    this.es = new Uint32Array(E); this.np = a.np;
    let tot = 0; for (let i = 0; i < E; i++) { this.es[i] = tot; tot += a.np[i]; }
    const xy = new Float32Array(tot * 2); const d = a.pts;
    this.bb = new Float32Array(E * 4); this.len = new Float32Array(E);
    for (let e = 0; e < E; e++) {
      const s = this.es[e], n = a.np[e];
      let x = 0, z = 0, minx = 1e9, minz = 1e9, maxx = -1e9, maxz = -1e9, L = 0, px = 0, pz = 0;
      for (let k = 0; k < n; k++) {
        x += d[(s + k) * 2]; z += d[(s + k) * 2 + 1];
        const wx = x / 10, wz = z / 10;
        xy[(s + k) * 2] = wx; xy[(s + k) * 2 + 1] = wz;
        if (wx < minx) minx = wx; if (wx > maxx) maxx = wx; if (wz < minz) minz = wz; if (wz > maxz) maxz = wz;
        if (k) L += Math.hypot(wx - px, wz - pz); px = wx; pz = wz;
      }
      this.bb.set([minx, minz, maxx, maxz], e * 4); this.len[e] = L;
    }
    this.xy = xy;
    // spatial grids
    this.grid = new Map(); this.big = new Map();
    for (let e = 0; e < E; e++) {
      const b = e * 4;
      const add = (g, cs) => {
        const x0 = Math.floor(this.bb[b] / cs), x1 = Math.floor(this.bb[b + 2] / cs), z0 = Math.floor(this.bb[b + 1] / cs), z1 = Math.floor(this.bb[b + 3] / cs);
        if ((x1 - x0 + 1) * (z1 - z0 + 1) > 400) { // long edge: insert per segment
          const s = this.es[e], n = this.np[e];
          for (let k = 0; k < n; k++) { const k2 = (Math.floor(xy[(s + k) * 2] / cs) * 100003 + Math.floor(xy[(s + k) * 2 + 1] / cs)); push(g, k2, e); }
          return;
        }
        for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) push(g, cx * 100003 + cz, e);
      };
      add(this.grid, CELL);
      if (this.ec[e] <= 3 || this.ec[e] === 8) add(this.big, BIG);
    }
    for (const g of [this.grid, this.big]) for (const [k, v] of g) g.set(k, Int32Array.from(new Set(v)));
    // divided highways: each carriageway is its own one-way line in the map, and each was painted, bedded and driven as if
    // it were the whole two-way road (Likelike's 18 m trunk width twice over): the median came out asphalt and its slope
    // read as lanes tilting toward it. tw: 0, or which side of the line's own direction its twin runs on (+1 right, -1
    // left); ew: the width each edge is drawn, bedded and driven at.
    this.tw = new Int8Array(E); this.ew = new Float32Array(E); this.stamp = new Uint32Array(E); this.stampV = 1;
    { const t0 = performance.now(); this.findTwins(); this.twinMs = Math.round(performance.now() - t0); }
    for (let e = 0; e < E; e++) this.ew[e] = this.tw[e] && this.ec[e] <= 3 ? RWH[this.ec[e]] : RW[this.ec[e]] || 6;
    // graph (drivable, non-tunnel)
    const deg = new Uint32Array(nn + 1);
    for (let e = 0; e < E; e++) if (this.drivable(e)) { deg[this.ea[e]]++; deg[this.eb[e]]++; }
    this.adjS = new Uint32Array(nn + 1);
    for (let i = 0; i < nn; i++) this.adjS[i + 1] = this.adjS[i] + deg[i];
    this.adj = new Int32Array(this.adjS[nn]); const fill = this.adjS.slice(0, nn);
    for (let e = 0; e < E; e++) if (this.drivable(e)) { this.adj[fill[this.ea[e]]++] = e; this.adj[fill[this.eb[e]]++] = e; }
  }
  drivable(e) { return this.ea[e] >= 0 && this.ec[e] <= 7; }
  // A carriageway is a class 0–3 edge with a twin: a road of the same name (or, both unnamed, the same class) running
  // parallel 3.5–45 m to one side along most of its length, at a near-constant spacing (a switchback's two legs, the
  // same road folded back on itself, close in to a point: they don't count)
  findTwins() {
    const E = this.E, xy = this.xy, ec = this.ec, en = this.en, R = 45;
    for (let e = 0; e < E; e++) {
      const c = ec[e]; if (c > 3 || this.ea[e] < 0) continue;
      const L = this.len[e]; if (L < 12) continue;
      const s0 = this.es[e], np = this.np[e], m = Math.max(1, Math.min(8, Math.floor((L - 10) / 25)));
      let hit = 0, side = 0, dmin = 1e9, dmax = 0, dsum = 0;
      for (let q = 0; q < m; q++) {
        const sa = L * (q + 0.5) / m; let acc = 0, px = 0, pz = 0, ux = 1, uz = 0;
        for (let k = 0; k < np - 1; k++) {
          const ax = xy[(s0 + k) * 2], az = xy[(s0 + k) * 2 + 1], bx = xy[(s0 + k + 1) * 2], bz = xy[(s0 + k + 1) * 2 + 1], l = Math.hypot(bx - ax, bz - az);
          if (acc + l >= sa || k === np - 2) { const t = l > 0 ? Math.min(1, Math.max(0, (sa - acc) / l)) : 0; px = ax + (bx - ax) * t; pz = az + (bz - az) * t; ux = l > 0 ? (bx - ax) / l : 1; uz = l > 0 ? (bz - az) / l : 0; break; }
          acc += l;
        }
        const nx = -uz, nz = ux;   // (x east, z south: this normal points to the right of the line's own direction)
        let best = R, bl = 0;
        for (const f of this.query(px - R, pz - R, px + R, pz + R)) {
          if (f === e || ec[f] > 3 || this.ea[f] < 0) continue;
          if (en[e] || en[f] ? en[e] !== en[f] : ec[f] !== c) continue;
          const t0 = this.es[f], n2 = this.np[f];
          for (let k = 0; k < n2 - 1; k++) {
            const ax = xy[(t0 + k) * 2], az = xy[(t0 + k) * 2 + 1], dx = xy[(t0 + k + 1) * 2] - ax, dz = xy[(t0 + k + 1) * 2 + 1] - az, l2 = dx * dx + dz * dz;
            if (l2 < 1) continue;
            if (Math.abs((dx * ux + dz * uz) / Math.sqrt(l2)) < 0.94) continue;
            const t = ((px - ax) * dx + (pz - az) * dz) / l2; if (t < 0 || t > 1) continue;
            const qx = ax + dx * t - px, qz = az + dz * t - pz, d = Math.hypot(qx, qz);
            if (d < 3.5 || d >= best) continue;
            best = d; bl = qx * nx + qz * nz;
          }
        }
        if (best < R) { hit++; side += bl > 0 ? 1 : -1; dmin = Math.min(dmin, best); dmax = Math.max(dmax, best); dsum += best; }
      }
      if (hit * 2 > m && side && dmax - dmin <= 0.6 * dsum / hit + 6) this.tw[e] = side > 0 ? 1 : -1;
    }
  }
  query(x0, z0, x1, z1, big = false) {
    const g = big ? this.big : this.grid, cs = big ? BIG : CELL;
    const out = []; const sv = ++this.stampV;
    const cx0 = Math.floor(x0 / cs), cx1 = Math.floor(x1 / cs), cz0 = Math.floor(z0 / cs), cz1 = Math.floor(z1 / cs);
    for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) {
      const l = g.get(cx * 100003 + cz); if (!l) continue;
      for (let i = 0; i < l.length; i++) { const e = l[i]; if (this.stamp[e] !== sv) { this.stamp[e] = sv; const b = e * 4; if (this.bb[b] <= x1 && this.bb[b + 2] >= x0 && this.bb[b + 1] <= z1 && this.bb[b + 3] >= z0) out.push(e); } }
    }
    return out;
  }
  // nearest point on any drivable road (classes<=maxCls) within r metres
  nearest(x, z, r = 60, maxCls = 7, res, skipTunnel = false, minCls = 0) {
    const es = this.query(x - r, z - r, x + r, z + r);
    let best = r * r, found = false;
    for (const e of es) {
      if (this.ec[e] > maxCls || this.ec[e] < minCls || this.ea[e] < 0 || (skipTunnel && (this.ef[e] & 2))) continue;
      const s = this.es[e], n = this.np[e], xy = this.xy;
      for (let k = 0; k < n - 1; k++) {
        const ax = xy[(s + k) * 2], az = xy[(s + k) * 2 + 1], bx = xy[(s + k + 1) * 2], bz = xy[(s + k + 1) * 2 + 1];
        const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9;
        let t = ((x - ax) * dx + (z - az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = ax + dx * t, pz = az + dz * t, d2 = (px - x) ** 2 + (pz - z) ** 2;
        if (d2 < best) {
          best = d2; found = true;
          if (res) { const L = Math.sqrt(L2); res.e = e; res.k = k; res.t = t; res.x = px; res.z = pz; res.dx = dx / L; res.dz = dz / L; }
        }
      }
    }
    if (res) res.d = Math.sqrt(best);
    return found ? Math.sqrt(best) : -1;
  }
  other(e, node) { return this.ea[e] === node ? this.eb[e] : this.ea[e]; }
  nodeAt(i) { return [this.nodes[i * 2], this.nodes[i * 2 + 1]]; }
  nearestNode(x, z, r = 400) {
    const es = this.query(x - r, z - r, x + r, z + r); let best = 1e18, bn = -1;
    for (const e of es) { if (!this.drivable(e) || this.ec[e] > 6 || (this.ef[e] & 2)) continue; for (const nd of [this.ea[e], this.eb[e]]) { const d = (this.nodes[nd * 2] - x) ** 2 + (this.nodes[nd * 2 + 1] - z) ** 2; if (d < best) { best = d; bn = nd; } } }
    return bn;
  }
  // A* route between world points; returns Float32Array polyline or null
  route(x0, z0, x1, z1) {
    const a = this.nearestNode(x0, z0), b = this.nearestNode(x1, z1, 1500);
    if (a < 0 || b < 0) return null;
    const nn = this.nodes.length / 2;
    const g = new Float32Array(nn).fill(Infinity); const prevE = new Int32Array(nn).fill(-1); const closed = new Uint8Array(nn);
    const heap = []; const bx = this.nodes[b * 2], bz = this.nodes[b * 2 + 1];
    const W = [0.8, 0.85, 0.9, 1, 1.05, 1.25, 2.2, 1.8];
    const push = (n, f) => { heap.push([f, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0]; const last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    g[a] = 0; push(a, 0); let iter = 0;
    while (heap.length && iter++ < 400000) {
      const [, u] = pop(); if (closed[u]) continue; closed[u] = 1; if (u === b) break;
      for (let k = this.adjS[u]; k < this.adjS[u + 1]; k++) {
        const e = this.adj[k], v = this.other(e, u); if (closed[v]) continue;
        const ng = g[u] + this.len[e] * W[this.ec[e]];
        if (ng < g[v]) { g[v] = ng; prevE[v] = e; push(v, ng + Math.hypot(this.nodes[v * 2] - bx, this.nodes[v * 2 + 1] - bz) * 0.8); }
      }
    }
    if (prevE[b] < 0 && a !== b) return null;
    const segs = []; let u = b;
    while (u !== a) { const e = prevE[u]; const p = this.other(e, u); segs.push([e, this.ea[e] === p]); u = p; }
    segs.reverse(); const pts = [];
    for (const [e, fwd] of segs) { const s = this.es[e], n = this.np[e]; for (let k = 0; k < n; k++) { const kk = fwd ? k : n - 1 - k; pts.push(this.xy[(s + kk) * 2], this.xy[(s + kk) * 2 + 1]); } }
    return new Float32Array(pts);
  }
  // draw roads into a 2D canvas for a terrain node
  draw(ctx, x0, z0, size, px, nodeZ, urban = false) {
    const sc = px / size, big = nodeZ <= 12;
    const pad = 30; const list = this.query(x0 - pad, z0 - pad, x0 + size + pad, z0 + size + pad, big);
    if (!list.length) return;
    const maxCls = nodeZ <= 12 ? 3 : nodeZ <= 13 ? 4 : nodeZ <= 14 ? 5 : 10;
    const byCls = [[], [], [], [], [], [], [], [], [], [], [], []];   // (11: dirt and gravel streets)
    const st = this.structs;
    const wetPier = this.piers && this.piers.wet;   // harbour docks over the water are built as decks (piers.js), not painted on the seabed
    // (a dirt or gravel street — Puna's subdivisions, upcountry lanes — is painted like a track: no asphalt, kerbs or paint)
    const byTw = [[], [], [], []];   // one carriageway of a divided road: drawn at its own width (RWH), not the whole road's
    for (const e of list) { const c = this.ec[e]; if ((c <= maxCls || (c >= 8 && nodeZ >= 12)) && !(this.ef[e] & 10) && !(st && nodeZ >= 15 && st.elev[e]) && !(c === 10 && wetPier && wetPier.has(e))) (c <= 3 && this.tw[e] && !(this.ef[e] & 16) ? byTw[c] : byCls[c <= 6 && (this.ef[e] & 16) ? 11 : c]).push(e); }
    const grp = (c) => c <= 3 ? [[byCls[c], RW[c]], [byTw[c], RWH[c]]] : [[byCls[c], RW[c]]];
    const xy = this.xy;
    const path = (e) => { const s = this.es[e], n = this.np[e]; ctx.moveTo((xy[s * 2] - x0) * sc, (xy[s * 2 + 1] - z0) * sc); for (let k = 1; k < n; k++) ctx.lineTo((xy[(s + k) * 2] - x0) * sc, (xy[(s + k) * 2 + 1] - z0) * sc); };
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const minW = nodeZ <= 12 ? 1.1 : 0.9;
    const order = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
    // towns: concrete sidewalks with a curb line either side of every street (not highways, paths or runways)
    if (urban && nodeZ >= 15) {
      // (service roads — parking aisles, driveways, alleys — have none: theirs read as white smears either side of a lane)
      // (painted at about 0.6 of the concrete's look: the terrain shader brightens everything by 1.42, and the old
      // #c9c4b7 came out pure white — glaring corner fans at every junction and white outlines round every block from the air)
      for (const [w, col] of [[4.4, '#8e8b84'], [1.0, '#5f5d58']]) for (const c of order) {
        if (c <= 1 || c >= 6) continue;
        for (const [es, W] of grp(c)) { if (!es.length) continue; ctx.beginPath(); for (const e of es) path(e); ctx.strokeStyle = col; ctx.lineWidth = Math.max(minW, (W + w) * sc); ctx.stroke(); }
      }
    }
    // pass 1: shoulders / edges (darker, wider) for mid+ zoom
    if (nodeZ >= 14) {
      for (const c of order) {
        if (c === 7 || c === 10 || (urban && nodeZ >= 15 && c >= 2)) continue;
        for (const [es, W] of grp(c)) { if (!es.length) continue; ctx.beginPath(); for (const e of es) path(e); ctx.strokeStyle = c >= 8 ? '#5d5f5c' : '#6f6e68'; ctx.lineWidth = Math.max(minW, (W + 2.2) * sc); ctx.stroke(); }   // (#8b8a82 came out as white smears either side of every country road)
      }
    }
    for (const c of order) {
      if (c === 7 && byCls[11].length) {   // gravel and cinder streets: dusky grey-brown, a little narrower than paved, under the paved ones
        ctx.beginPath(); for (const e of byCls[11]) path(e);
        ctx.strokeStyle = '#6b6358'; ctx.lineWidth = Math.max(minW, 5.2 * sc); ctx.stroke();
      }
      for (const [es, W] of grp(c)) {
        if (!es.length) continue;
        ctx.beginPath(); for (const e of es) path(e);
        ctx.strokeStyle = c === 7 ? '#9b7b55' : c === 10 ? '#8a6a4a' : c >= 8 ? '#3c3e40' : c <= 1 ? '#3b3c3f' : c <= 4 ? '#45464a' : '#505154';
        ctx.lineWidth = Math.max(minW, W * sc); ctx.stroke();
      }
    }
    if (nodeZ >= 15) {   // tag paved road in the alpha channel (0.976) so the terrain shader gives it asphalt detail
      ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.strokeStyle = 'rgba(0,0,0,0.024)';
      for (const c of order) {
        if (c === 7 || c === 10) continue;
        for (const [es, W] of grp(c)) { if (!es.length) continue; ctx.beginPath(); for (const e of es) path(e); ctx.lineWidth = Math.max(minW, W * sc); ctx.stroke(); }
      }
      ctx.restore();
    }
    if (nodeZ >= 15 && !(this.marksZ && nodeZ >= this.marksZ())) { // lane markings (the finest leaves get them as geometry instead, see roadmarks.js)
      const dash = (w, col, pattern, cls, tw = false) => {
        ctx.beginPath(); for (const c of cls) for (const e of (tw ? byTw[c] || [] : byCls[c])) path(e);
        ctx.setLineDash(pattern.map(v => v * sc)); ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.6, w * sc); ctx.stroke(); ctx.setLineDash([]);
      };
      dash(0.25, '#e8c33a', [6, 6], [2, 3, 4]);
      dash(0.25, '#f2f2ee', [3, 9], [0, 1]);
      dash(0.25, '#f2f2ee', [3, 9], [0, 1, 2, 3], true);   // (a carriageway's centre is a lane divider, not a yellow centre line)
      dash(0.6, '#f4f4f0', [30, 30], [8]);
      dash(0.3, '#e2b93b', [1000, 1], [9]);
      if (nodeZ >= 16) { // edge lines on highways
        ctx.lineCap = 'butt';
        for (const c of [0, 1, 2, 3]) for (const [es, W] of grp(c)) { if (c >= 2 && W === RW[c]) continue; for (const e of es) { ctx.beginPath(); path(e); ctx.strokeStyle = 'rgba(240,240,235,0.9)'; ctx.lineWidth = (W - 1.2) * sc; ctx.stroke(); ctx.strokeStyle = c <= 1 ? '#3b3c3f' : '#45464a'; ctx.lineWidth = (W - 1.7) * sc; ctx.stroke(); } }
        dash(0.25, '#f2f2ee', [3, 9], [0, 1]);
        dash(0.25, '#f2f2ee', [3, 9], [0, 1, 2, 3], true);
        ctx.lineCap = 'round';
      }
    }
  }
}
function push(g, k, v) { let a = g.get(k); if (!a) { a = []; g.set(k, a); } a.push(v); }
