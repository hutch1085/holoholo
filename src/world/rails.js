// Guardrails where a bridge's approach runs along a river bank, a stream bed or a drop. Waimea Bay: Kam Hwy bends onto the
// bridge at its south end with the river right beside the shoulder, and a bike that ran wide of the bend went down the
// bank into the water. Real approaches there have W-beam rail; so do these. For every drawn bridge, at each end where the
// road carries on at grade, the first 30 m of that road, each side on its own: a rail where the ground just past the
// shoulder is water or falls away, never across another road (a side street at the bridge end stays open).
// Returns lines for Barriers.add(…, 1): [{ pts: [x, z, …], y: [road height at each] }].

const LOOK = 30, STEP = 2;

export function approachRails(net, H, wet) {
  const S = net.structs; if (!S || !net.adjS) return [];
  const out = [], xy = net.xy, E = net.ec.length;
  // a point d metres along edge e from its a-end, and the direction there
  const at = (e, d) => {
    const s = net.es[e], n = net.np[e]; let acc = 0;
    for (let k = 0; k < n - 1; k++) {
      const ax = xy[(s + k) * 2], az = xy[(s + k) * 2 + 1], bx = xy[(s + k + 1) * 2], bz = xy[(s + k + 1) * 2 + 1], L = Math.hypot(bx - ax, bz - az);
      if (acc + L >= d || k === n - 2) { const t = L > 0 ? Math.min(1, Math.max(0, (d - acc) / L)) : 0; return [ax + (bx - ax) * t, az + (bz - az) * t, (bx - ax) / (L || 1), (bz - az) / (L || 1)]; }
      acc += L;
    }
    return [xy[s * 2], xy[s * 2 + 1], 1, 0];
  };
  // another drivable road (not these) within r of (x, z)?
  const other = (x, z, r, e1, e2) => {
    for (const q of net.query(x - r - 10, z - r - 10, x + r + 10, z + r + 10)) {
      if (q === e1 || q === e2 || net.ea[q] < 0 || net.ec[q] > 6) continue;
      const hw = (net.ew ? net.ew[q] : 6) / 2 + r, s = net.es[q], n = net.np[q];
      for (let k = 0; k < n - 1; k++) {
        const ax = xy[(s + k) * 2], az = xy[(s + k) * 2 + 1], bx = xy[(s + k + 1) * 2], bz = xy[(s + k + 1) * 2 + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9;
        let t = ((x - ax) * dx + (z - az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        if (Math.hypot(x - ax - dx * t, z - az - dz * t) < hw) return true;
      }
    }
    return false;
  };
  const isWet = (x, z) => { const w = wet && wet(x, z); return !!(w && w.poly) || H.isWater(x, z); };
  for (let e = 0; e < E; e++) {
    if (S.kind[e] !== 1 || !S.show[e] || net.ea[e] < 0) continue;
    // a bridge over a river gets rail on both sides of its approaches for 60 m whatever the bank does (real ones all have
    // it). Waimea: Kam Hwy bends right down to the bridge and sharp left onto it; a bike that ran straight on at the first
    // bend crossed the gentle bank into the river beside the bridge. Now it meets the rail and is turned along it
    let overWater = false;
    for (const q of [0.25, 0.5, 0.75]) { const [x, z] = at(e, net.len[e] * q); if (isWet(x, z)) overWater = true; }
    for (const end of [0, 1]) {
      if (!(S.open[e] & (end ? 2 : 1))) continue;
      const node = end ? net.eb[e] : net.ea[e], deckY = end ? S.h1[e] : S.h0[e];
      for (let k = net.adjS[node]; k < net.adjS[node + 1]; k++) {
        const f = net.adj[k]; if (f === e || S.kind[f] || net.ec[f] > 5 || net.ea[f] < 0) continue;
        const fromA = net.ea[f] === node, L = net.len[f], hw = (net.ew ? net.ew[f] : 7) / 2;
        // the bridge's own direction out of this end, and its length, for wrapping the rail round onto its parapet
        const BL = net.len[e], bd = end ? BL - 8 : 8, [bx, bz, btx, btz] = at(e, Math.max(0, Math.min(BL, bd))), bdx = end ? -btx : btx, bdz = end ? -btz : btz;
        for (const side of [-1, 1]) {
          let pts = [], ys = [], miss = 0, d0 = -1;
          const flush = () => {
            if (pts.length >= 6) {
              // close the wedge between the approach's edge and the bridge's parapet where the road bends onto the bridge
              // (Waimea: a bike that ran straight on at the bend went through that gap into the river)
              if (d0 === 0 && BL > 12) {
                const blx = -bdz, blz = bdx, k = (pts[0] - bx) * blx + (pts[1] - bz) * blz >= 0 ? 1 : -1, w = S.hw[e] + 0.2;   // the bridge's side this rail is on
                pts.unshift(bx + blx * k * w, bz + blz * k * w); ys.unshift(S.hAt(e, Math.max(0, Math.min(BL, bd))));
              }
              out.push({ pts, y: ys });
            }
            pts = []; ys = [];
          };
          for (let d = 0; d <= Math.min(overWater ? 60 : LOOK, L - 1); d += STEP) {
            const [x, z, tx, tz] = at(f, fromA ? d : L - d), dx = fromA ? tx : -tx, dz = fromA ? tz : -tz;
            const lx = -dz * side, lz = dx * side, ry = d === 0 ? Math.max(deckY, H.h(x, z)) : H.h(x, z);
            const px = x + lx * (hw + 0.55), pz = z + lz * (hw + 0.55);
            const exposed = (overWater && d <= 60) || isWet(x + lx * (hw + 2), z + lz * (hw + 2)) || isWet(x + lx * (hw + 4), z + lz * (hw + 4)) || ry - H.h(x + lx * (hw + 3), z + lz * (hw + 3)) > 1.4;
            if (exposed && !other(px, pz, 1.5, e, f)) { if (!pts.length) d0 = d; pts.push(px, pz); ys.push(Math.max(ry, H.h(px, pz) - 0.1)); miss = 0; continue; }
            if (!pts.length) { if (d >= 6) break; continue; }   // only rails that start at the bridge
            if (++miss >= 2) break;
          }
          flush();
        }
      }
    }
  }
  return out;
}
