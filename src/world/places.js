// Named places that aren't streets — parks, beaches, campuses, golf courses, malls, piers, airports, forest reserves… — so the
// GPS can always say where you are ("Kapiʻolani Park"). Outlines come from Overture Maps (data/areas.json, built offline):
// smallest first, delta-encoded, looked up through a 1 km grid with a point-in-polygon test. Named natural features (peaks,
// ridges, passes, cliffs, crater rims, beach and point markers) fill in where there's no outline.
const ALIAS = { 'Kapiolani Regional Park': 'Kapiʻolani Park', 'Queen Kapiolani Park': 'Kapiʻolani Park', 'Downtown Honolulu Business Improvement District': 'Downtown Honolulu' };
// the names on the map's paperwork, not the ones people say: a fisheries zone or a business district isn't a place you'd
// call by name, so it doesn't get a banner (or the GPS line) — the beach or town around it does; a bay's conservation
// district is just the bay
const PAPERWORK = /\bMLCD\b|Fisheries Management Area|Game Management Area|Business Improvement District|Shoreline Fisheries/i;
const plainName = (n) => PAPERWORK.test(n) ? null : n.replace(/ Marine Life Conservation District$/i, '').replace(/ State Seabird Sanctuary(, Offshore Island)?$/i, '').replace(/, Offshore Island$/i, '').replace(/\bInstitue\b/g, 'Institute').replace(/\bCemetary\b/g, 'Cemetery');   // (typos in the map data)
const CELL = 1000, EDGE = 30;   // simplified outlines run a few metres inside the real edge: count "just outside" as there
const NEAR = { beach: 150, peninsula: 500, saddle: 600, ridge: 300, cliff: 250, volcanic_caldera_rim: 300, valley: 250, peak: 250, hill: 250, volcano: 500 };
const FAR = { peak: 3000, hill: 1500, volcano: 8000 };
const pip = (xy, x, z) => {
  let inside = false;
  for (let p = 0, n = xy.length, q = n - 2; p < n; q = p, p += 2) {
    const xi = xy[p], zi = xy[p + 1], xj = xy[q], zj = xy[q + 1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};
const edgeDist = (xy, x, z) => {
  let best = 1e9;
  for (let p = 0, n = xy.length, q = n - 2; p < n; q = p, p += 2) {
    const ax = xy[q], az = xy[q + 1], bx = xy[p] - ax, bz = xy[p + 1] - az, L = bx * bx + bz * bz;
    const t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / L)) : 0;
    best = Math.min(best, Math.hypot(ax + bx * t - x, az + bz * t - z));
  }
  return best;
};
export class Places {
  constructor() {
    this.ready = false; this.A = []; this.grid = new Map(); this.f = null;
    fetch('data/areas.json').then(r => r.ok ? r.json() : []).then(d => this.init(d)).catch(() => {});
  }
  init(d) {
    const A = Array.isArray(d) ? d : (d.a || []);
    for (const o of A) {
      const nm = plainName(ALIAS[o.n] || o.n); if (!nm) continue;
      const p = o.p, n = p.length, xy = new Float64Array(n);
      xy[0] = p[0]; xy[1] = p[1]; for (let i = 2; i < n; i++) xy[i] = xy[i - 2] + p[i];
      let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      for (let i = 0; i < n; i += 2) { x0 = Math.min(x0, xy[i]); x1 = Math.max(x1, xy[i]); z0 = Math.min(z0, xy[i + 1]); z1 = Math.max(z1, xy[i + 1]); }
      const a = { n: nm, c: o.c, a: o.a, xy, b: [x0, z0, x1, z1] }, idx = this.A.length; this.A.push(a);
      for (let cx = Math.floor((x0 - EDGE) / CELL); cx <= Math.floor((x1 + EDGE) / CELL); cx++) for (let cz = Math.floor((z0 - EDGE) / CELL); cz <= Math.floor((z1 + EDGE) / CELL); cz++) {
        const k = cx * 100000 + cz; let L = this.grid.get(k); if (!L) this.grid.set(k, L = []); L.push(idx);
      }
    }
    if (!Array.isArray(d) && d.f) { this.fn = d.fn; this.fc = d.fc; this.f = Int32Array.from(d.f); }
    this.ready = true;
  }
  // the most specific (smallest) named area containing (x, z); failing that, the smallest whose edge is within EDGE m; or null
  // the outlines that reach into a box and pass a test (say, every cemetery), and whether a point is inside one
  inBox(x0, z0, x1, z1, test) {
    const out = new Set();
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
      const L = this.grid.get(cx * 100000 + cz); if (L) for (const i of L) { const a = this.A[i]; if (test(a) && a.b[0] <= x1 && a.b[2] >= x0 && a.b[1] <= z1 && a.b[3] >= z0) out.add(a); }
    }
    return [...out];
  }
  inside(a, x, z) { return x >= a.b[0] && x <= a.b[2] && z >= a.b[1] && z <= a.b[3] && pip(a.xy, x, z); }
  at(x, z) {
    if (!this.ready) return null;
    const L = this.grid.get(Math.floor(x / CELL) * 100000 + Math.floor(z / CELL)); if (!L) return null;
    let near = null;
    for (const i of L) {   // cell lists keep the global smallest-first order
      const a = this.A[i], b = a.b;
      if (x < b[0] - EDGE || x > b[2] + EDGE || z < b[1] - EDGE || z > b[3] + EDGE) continue;
      if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && pip(a.xy, x, z)) return a;
      if (!near && edgeDist(a.xy, x, z) <= EDGE) near = a;
    }
    return near;
  }
  // a named natural feature you're at (far = false: on the ridge, at the pass, by the beach marker) or near (far = true: peaks within a few km)
  feature(x, z, far) {
    const F = this.f; if (!F) return null;
    const R = far ? FAR : NEAR; let best = null, bs = 1e9;
    for (let i = 0; i < F.length; i += 4) {
      const dx = F[i + 2] - x, dz = F[i + 3] - z; if (dx > 8000 || dx < -8000 || dz > 8000 || dz < -8000) continue;
      const c = this.fc[F[i + 1]], r = R[c]; if (!r) continue;
      const d = Math.hypot(dx, dz); if (d > r) continue;
      if (d / r < bs) { bs = d / r; best = { n: this.fn[F[i]], c, d }; }
    }
    return best;
  }
}
