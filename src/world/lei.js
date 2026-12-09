// Lei: garlands of individual blossoms (or maile leaves) strung along a path that drapes over a body and rests on it.
// Used on the statues (Duke is never without them; Kamehameha on Kamehameha Day). Paths are in the body's model space.
import * as THREE from 'three';

const ICO = new THREE.IcosahedronGeometry(1, 0).attributes.position.array;   // 20 faces, 60 corners
const _n = new THREE.Vector3(), _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
export const LEI_MAT = new THREE.MeshLambertMaterial({ vertexColors: true }); LEI_MAT.userData.shared = true;

function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296); }

// keeps strung points off the body. radial(): push a point out from an axis (A, unit u) until it clears the body's surface
// in its own slice and direction (good for chest and back); settle(): push it off the nearest body points (shoulder tops, arms)
export function bodySurface(pos) {
  const n = pos.length / 3, d = new THREE.Vector3(), w = new THREE.Vector3(), CS = 0.04, grid = new Map();
  const key = (x, y, z) => (Math.floor(x / CS) + 512) * 1048576 + (Math.floor(y / CS) + 512) * 1024 + (Math.floor(z / CS) + 512);
  for (let i = 0; i < n; i++) { const k = key(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(i); }
  return {
    pos,
    radial(P, A, u, clear, band = 0.022, cone = 0.26) {
      d.subVectors(P, A); const t = d.dot(u); d.addScaledVector(u, -t); const r = d.length(); if (r < 1e-5) return P;
      d.multiplyScalar(1 / r); let rmax = 0;
      for (let i = 0; i < n; i++) {
        w.set(pos[i * 3] - A.x, pos[i * 3 + 1] - A.y, pos[i * 3 + 2] - A.z); const tv = w.dot(u); if (Math.abs(tv - t) > band) continue;
        w.addScaledVector(u, -tv); const rv = w.length(); if (rv < 1e-5 || w.dot(d) / rv < 1 - cone * cone / 2) continue;
        if (rv > rmax) rmax = rv;
      }
      if (r < rmax + clear) P.copy(A).addScaledVector(u, t).addScaledVector(d, rmax + clear);
      return P;
    },
    // the neck's half-extents just above the shoulders: [x, back, front]
    neck(N, y0, y1) { let rx = 0.04, rb = 0.04, rf = 0.04; for (let i = 0; i < n; i++) { const y = pos[i * 3 + 1]; if (y < y0 || y > y1) continue; const x = Math.abs(pos[i * 3] - N.x), z = pos[i * 3 + 2] - N.z; if (x > 0.12 || Math.abs(z) > 0.12) continue; rx = Math.max(rx, x); if (z < 0) rb = Math.max(rb, -z); else rf = Math.max(rf, z); } return [rx, rb, rf]; },
    // the body's front surface at (x, y): how far forward it reaches there
    frontZ(x, y, rad = 0.02) { let z = -1e9; for (let i = 0; i < n; i++) if (Math.abs(pos[i * 3] - x) < rad && Math.abs(pos[i * 3 + 1] - y) < rad && pos[i * 3 + 2] > z) z = pos[i * 3 + 2]; return z; },
    // the top of the body at (x, z), ignoring anything above maxY (the head)
    topY(x, z, maxY, rad = 0.022, skip = null) { let y = -1e9; for (let i = 0; i < n; i++) { const vy = pos[i * 3 + 1]; if (vy < maxY && vy > y && Math.abs(pos[i * 3] - x) < rad && Math.abs(pos[i * 3 + 2] - z) < rad && !(skip && skip(i))) y = vy; } return y; },
    settle(P, clear) {
      for (let it = 0; it < 4; it++) {
        let best = -1, bd = clear * clear;
        const cx = Math.floor(P.x / CS), cy = Math.floor(P.y / CS), cz = Math.floor(P.z / CS);
        for (let ix = -1; ix <= 1; ix++) for (let iy = -1; iy <= 1; iy++) for (let iz = -1; iz <= 1; iz++) {
          const a = grid.get((cx + ix + 512) * 1048576 + (cy + iy + 512) * 1024 + (cz + iz + 512)); if (!a) continue;
          for (const i of a) { const dx = P.x - pos[i * 3], dy = P.y - pos[i * 3 + 1], dz = P.z - pos[i * 3 + 2], q = dx * dx + dy * dy + dz * dz; if (q < bd) { bd = q; best = i; } }
        }
        if (best < 0) break;
        w.set(pos[best * 3], pos[best * 3 + 1], pos[best * 3 + 2]); d.subVectors(P, w); const L = d.length() || 1e-4; P.copy(w).addScaledVector(d, clear / L);
      }
      return P;
    },
  };
}

// strings blossoms along the points (resampled to an even gap) into one geometry with vertex colours
export class LeiBuilder {
  constructor() { this.p = []; this.c = []; this.n = []; }
  add(points, { closed = true, r = 0.021, gap = 0.028, cols = ['#ffe066'], kind = 'flower', seed = 1, settle = null }) {
    const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal'), L = curve.getLength(), n = Math.max(3, Math.round(L / gap)), R = rng(seed);
    const pts = curve.getSpacedPoints(n); if (closed) pts.pop();
    if (settle) for (const p of pts) settle(p);
    pts.forEach((P, i) => {
      const hex = cols[(kind === 'leaf' ? (i >> 1) : i) % cols.length]; _c.set(hex);
      const j = 0.9 + R() * 0.2, cr = _c.r * j, cg = _c.g * j, cb = _c.b * j;
      if (kind === 'leaf') {                                            // maile: paired leaves along the strand
        const T = curve.getTangentAt(Math.min(1, i / n)), side = i & 1 ? 1 : -1;
        _q.setFromUnitVectors(UP, T); _e.set(0, R() * 6.28, side * 0.5); _q.multiply(new THREE.Quaternion().setFromEuler(_e));
        _s.set(r * 0.42, r * 1.7, r * 0.22);
      } else { _q.setFromEuler(_e.set(R() * 6.28, R() * 6.28, R() * 6.28)); _s.set(r, r * (kind === 'shell' ? 1.35 : 0.72), r * (kind === 'shell' ? 0.7 : 1)); }
      _m.compose(P, _q, _s);
      for (let k = 0; k < ICO.length; k += 3) {
        _v.set(ICO[k], ICO[k + 1], ICO[k + 2]).applyMatrix4(_m); this.p.push(_v.x, _v.y, _v.z);
        _n.set(ICO[k] / _s.x, ICO[k + 1] / _s.y, ICO[k + 2] / _s.z).applyQuaternion(_q).normalize(); this.n.push(_n.x, _n.y, _n.z);   // soft, rounded blossoms
        const lift = kind === 'flower' && ICO[k + 1] > 0.6 ? 1.12 : 1;      // a paler heart on each blossom
        this.c.push(Math.min(1, cr * lift), Math.min(1, cg * lift), Math.min(1, cb * lift));
      }
    });
    return this;
  }
  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    const m = new THREE.Mesh(g, LEI_MAT); m.castShadow = true; m.receiveShadow = true; return m;
  }
}

// a closed lei round the neck: a ring resting on the base of the neck and the tops of the shoulders at the back, a U
// hanging onto the chest at the front. drop = how far the front hangs below the neck's base, w = half-width of the U's top
export function neckLeiPath(J, drop, w, lift = 0) {
  const N = new THREE.Vector3(...J.Neck), yb = (N.y + 0.004) + lift, rn = 0.07, P = [];
  for (let k = 0; k <= 8; k++) { const a = Math.PI / 2 + Math.PI * k / 8; P.push(new THREE.Vector3(N.x + Math.sin(a) * rn * (1 + 0.25 * Math.abs(Math.sin(a))), yb, N.z + Math.cos(a) * rn)); }
  for (let k = 1; k < 10; k++) { const s = 1 - 2 * k / 10; P.push(new THREE.Vector3(N.x - s * w, yb - 0.01 - drop * Math.pow(1 - s * s, 0.8), N.z + 0.05)); }
  return P;
}
// lays each blossom onto the body: on the chest it rests against the front surface; round the neck it rings the neck
// (just clear of it) and sits on the shoulders where they rise above that ring
export function drape(surf, J, r, chin) {
  const N = new THREE.Vector3(...J.Neck), yb = (N.y + 0.004);
  const [rx, rb, rf] = surf.neck(N, N.y + 0.01, chin - 0.01), P = surf.pos;
  const inNeck = (i) => { const dx = (P[i * 3] - N.x) / (rx * 1.02), dz = P[i * 3 + 2] - N.z; return Math.hypot(dx, dz / ((dz < 0 ? rb : rf) * 1.02)) < 1; };
  return (p) => {
    if (p.z > N.z + 0.02 && p.y < yb - 0.004) { const z = surf.frontZ(p.x, p.y); if (z > -1e8) p.z = Math.max(p.z, z + r * 0.85); return; }
    // ring: scale the point out onto an ellipse just outside the neck
    const dx = p.x - N.x, dz = p.z - N.z, ex = rx + r * 0.9, ez = (dz < 0 ? rb : rf) + r * 0.9, k = Math.hypot(dx / ex, dz / ez);
    if (k < 1) { p.x = N.x + dx / Math.max(k, 1e-3); p.z = N.z + dz / Math.max(k, 1e-3); }
    const y = surf.topY(p.x, p.z, chin, 0.022, inNeck); if (y > -1e8 && y + r * 0.8 > p.y) p.y = y + r * 0.8;
  };
}
// a lei hung over a forearm: a tight turn over the top of the arm, the loop hanging below it
export function armLeiPath(J, side, along, drop, ra = 0.052) {
  const W = new THREE.Vector3(...J['Wrist' + side]), E = new THREE.Vector3(...J['LowerArm' + side]);
  const C = W.clone().lerp(E, along), u = W.clone().sub(E).normalize();
  const v = UP.clone().addScaledVector(u, -UP.dot(u)).normalize(), wv = new THREE.Vector3().crossVectors(u, v);
  const P = [];
  for (let k = 0; k <= 6; k++) { const a = -Math.PI / 2 + Math.PI * k / 6; P.push(C.clone().addScaledVector(v, Math.cos(a) * ra).addScaledVector(wv, Math.sin(a) * ra)); }
  const down = new THREE.Vector3(0, -1, 0);
  for (const [f, s] of [[0.45, 0.9], [0.85, 0.55], [1, 0], [0.85, -0.55], [0.45, -0.9]]) P.push(C.clone().addScaledVector(wv, s * ra * 1.15).addScaledVector(down, ra * 0.4 + drop * f));
  return P;
}
// an open maile lei: from the back of the neck over one shoulder and straight down that side of the chest
export function maileStrand(J, sx, bottom) {
  const N = new THREE.Vector3(...J.Neck), yb = (N.y + 0.004), rn = 0.072, P = [];
  for (let k = 0; k <= 4; k++) { const a = Math.PI - sx * Math.PI / 2 * k / 4; P.push(new THREE.Vector3(N.x + Math.sin(a) * rn * (1 + 0.25 * k / 4), yb, N.z + Math.cos(a) * rn)); }
  for (let k = 1; k <= 7; k++) { const t = k / 7; P.push(new THREE.Vector3(N.x + sx * (0.095 + 0.015 * t), yb - 0.02 - (yb - 0.02 - bottom) * t, N.z + 0.05)); }
  return P;
}
