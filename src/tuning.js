// Par times worked out from each mission's real route and the vehicles' real limits, so a medal means something.
// Bike: curvature-limited speed profile (same turn model as the bike), forward/backward accel & braking passes.
// Heli/boat: segment lengths at cruise/base speeds; untimed jobs: travel + handling time per target.
import { WaterRouter } from './world/waterpath.js';

const BIKE = { top: 46.2, acc: 14.5, brake: 24, k: 2.6 * 0.85 };   // top includes ~28% boost duty; k allows for riders cutting corners
const turnSpeed = (R) => (-15 + Math.sqrt(225 + 60 * BIKE.k * R)) / 2;

export function bikeIdeal(path, offroad) {
  if (!path || path.length < 2) return 0;
  const pts = [path[0]];                 // resample every ~5 m
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = pts[pts.length - 1], [bx, bz] = path[i], L = Math.hypot(bx - ax, bz - az);
    const n = Math.floor(L / 5); for (let k = 1; k <= n; k++) pts.push([ax + (bx - ax) * k / Math.max(1, L / 5), az + (bz - az) * k / Math.max(1, L / 5)]);
    if (Math.hypot(bx - pts[pts.length - 1][0], bz - pts[pts.length - 1][1]) > 0.5) pts.push([bx, bz]);
  }
  const n = pts.length, top = BIKE.top * (offroad ? 0.95 : 1), vc = new Float32Array(n).fill(top);
  for (let i = 3; i < n - 3; i++) {
    const h1 = Math.atan2(pts[i][0] - pts[i - 3][0], pts[i][1] - pts[i - 3][1]), h2 = Math.atan2(pts[i + 3][0] - pts[i][0], pts[i + 3][1] - pts[i][1]);
    let d = Math.abs(h2 - h1); if (d > Math.PI) d = 2 * Math.PI - d;
    if (d > 0.005) vc[i] = Math.min(top, turnSpeed(15 / d));
  }
  const v = new Float32Array(n); v[0] = 0;
  const ds = (i) => Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  for (let i = 1; i < n; i++) { const a = Math.max(0.5, BIKE.acc * (1 - v[i - 1] / top) - 0.45 - 0.02 * v[i - 1]); v[i] = Math.min(vc[i], Math.sqrt(v[i - 1] ** 2 + 2 * a * ds(i))); }
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * BIKE.brake * ds(i + 1)));
  let t = 0; for (let i = 1; i < n; i++) t += ds(i) / Math.max(1, (v[i] + v[i - 1]) / 2);
  return t;
}

// the same curvature-limited speed profile, returned per point (used by rival racers)
export function bikeProfile(path, offroad) {
  const pts = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = pts[pts.length - 1], [bx, bz] = path[i], L = Math.hypot(bx - ax, bz - az);
    const n = Math.floor(L / 5); for (let k = 1; k <= n; k++) pts.push([ax + (bx - ax) * k / Math.max(1, L / 5), az + (bz - az) * k / Math.max(1, L / 5)]);
    if (Math.hypot(bx - pts[pts.length - 1][0], bz - pts[pts.length - 1][1]) > 0.5) pts.push([bx, bz]);
  }
  const n = pts.length, top = BIKE.top * (offroad ? 0.95 : 1), vc = new Float32Array(n).fill(top);
  for (let i = 3; i < n - 3; i++) {
    const h1 = Math.atan2(pts[i][0] - pts[i - 3][0], pts[i][1] - pts[i - 3][1]), h2 = Math.atan2(pts[i + 3][0] - pts[i][0], pts[i + 3][1] - pts[i][1]);
    let d = Math.abs(h2 - h1); if (d > Math.PI) d = 2 * Math.PI - d;
    if (d > 0.005) vc[i] = Math.min(top, turnSpeed(15 / d));
  }
  const v = new Float32Array(n), cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  v[0] = 4;
  for (let i = 1; i < n; i++) { const a = Math.max(0.5, BIKE.acc * (1 - v[i - 1] / top) - 0.45 - 0.02 * v[i - 1]); v[i] = Math.min(vc[i], Math.sqrt(v[i - 1] ** 2 + 2 * a * (cum[i] - cum[i - 1]))); }
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * BIKE.brake * (cum[i + 1] - cum[i])));
  let T = 0; for (let i = 1; i < n; i++) T += (cum[i] - cum[i - 1]) / Math.max(1, (v[i] + v[i - 1]) / 2);
  return { pts, cum, v: Array.from(v), T };
}
function polyLen(p) { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return L; }

// open-water share of a straight line (for heli cruise estimates)
function wetShare(H, ax, az, bx, bz) { let w = 0, n = 0; const L = Math.hypot(bx - ax, bz - az); for (let d = 0; d <= L; d += 500) { const t = d / Math.max(1, L); n++; if (H.raw(ax + (bx - ax) * t, az + (bz - az) * t, false) < -40) w++; } return n ? w / n : 0; }
function heliLeg(H, ax, az, bx, bz) { const L = Math.hypot(bx - ax, bz - az), w = L > 5000 ? wetShare(H, ax, az, bx, bz) : 0; return L * w / 112 + L * (1 - w) / 74; }
function boatLeg(R, ax, az, bx, bz) {
  const f = R.route(ax, az, bx, bz); const L = f ? WaterRouter.length(f) : Math.hypot(bx - ax, bz - az) * 1.4;
  const cruise = L > 7000 ? 0.8 : L > 3500 ? 0.5 : 0; return L * cruise / 41 + L * (1 - cruise) / 28;
}

export function computePar(m, world) {
  const H = world.heights, R = world.waterRouter || (world.waterRouter = new WaterRouter(H, (x, z) => world.boatSolid(x, z)));
  const at = m.at, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let t = 0;
  if (m.type === 'race') {
    if (m.vehicle === 'bike') t = bikeIdeal(m.path, m.offroad) * 1.1;
    else {
      let p = m.vehicle === 'boat' ? m.spawn : m.start;
      for (const c of m.checkpoints) { t += m.vehicle === 'heli' ? heliLeg(H, p[0], p[1], c[0], c[1]) + 1.5 : boatLeg(R, p[0], p[1], c[0], c[1]) + 2; p = c; }
      t *= m.vehicle === 'boat' ? 1.06 : 1.12;
    }
  } else if (m.type === 'delivery' || m.type === 'ferry') {
    const a = m.vehicle === 'boat' ? (m.spawn || at) : (m.pickup ? m.pickup.pos : at), b = m.dropoff.pos;
    if (m.vehicle === 'bike') t = bikeIdeal(m.path, m.offroad) * 1.16 + 8;
    else if (m.vehicle === 'heli') t = (heliLeg(H, a[0], a[1], b[0], b[1]) + 30) * 1.15;
    else t = (boatLeg(R, a[0], a[1], b[0], b[1]) + 20);
  } else if (m.legs) {
    // relay jobs: each leg at its own vehicle's pace (bike legs follow the real road route)
    let p = m.at;
    for (const L of m.legs) {
      const a = L.from || p, b = L.to;
      if (L.veh === 'bike') {
        const net = world.nets[world.regionAt(a[0], a[1], 3000)], r = net && net === world.nets[world.regionAt(b[0], b[1], 3000)] ? net.route(a[0], a[1], b[0], b[1]) : null;
        if (r) { const pts = []; for (let i = 0; i < r.length; i += 2) pts.push([r[i], r[i + 1]]); t += bikeIdeal(pts) * 1.16 + 8; }
        else { t += Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.4 / 30 + 8; m._rough = true; }
      } else if (L.veh === 'heli') t += (heliLeg(H, a[0], a[1], b[0], b[1]) + 30) * 1.15;
      else t += boatLeg(R, a[0], a[1], b[0], b[1]) + 20;
      p = b;
    }
  } else {
    // untimed jobs: fly/drive to each target (nearest first) + time spent on each
    const per = { photo: 7, rescue: 28, fire: 45, spot: 70 }[m.type] || 20;
    const tg = (m.targets || m.victims || m.fires || []).map(o => Array.isArray(o) ? o : (o.pos || [o.x, o.z]));
    const spd = { bike: 30, heli: 72, boat: 28 }[m.vehicle];
    let p = at, left = tg.slice();
    while (left.length) { left.sort((a, b) => dist(p, a) - dist(p, b)); const q = left.shift(); t += dist(p, q) / spd; p = q; }
    if (m.type === 'rescue') t += dist(p, at) / spd;                 // bring them back
    if (m.type === 'fire') t += (m.fires || []).length * 25;         // refills at sea
    t += per * Math.max(1, tg.length || m.count || 1);
    if (m.type === 'spot' && m.area) t += dist(at, m.area) / spd;
    t *= 1.25;
  }
  return Math.max(30, Math.round(t));
}
