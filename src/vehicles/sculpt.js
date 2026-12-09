// A tiny mesh-sculpting kit for the characters and animals: smooth tubes along joint chains, lofted bodies and
// ellipsoids, each tagged per vertex with a colour, a region and an animation part, then merged into one geometry
// so a whole figure is one draw call. Everything is generated in code (no downloaded models).
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export { V };

// rings: array of arrays of Vector3 (same length each), optional start/end pole points; returns indexed geometry
function ringsToGeo(rings, poleA, poleB, closed = true) {
  const n = rings[0].length, P = [], I = [];
  const push = (p) => { P.push(p.x, p.y, p.z); return P.length / 3 - 1; };
  let a = -1, b = -1;
  if (poleA) a = push(poleA);
  const base = P.length / 3;
  for (const r of rings) for (const p of r) push(p);
  if (poleB) b = push(poleB);
  const idx = (ri, k) => base + ri * n + ((k % n) + n) % n;
  const segs = closed ? n : n - 1;
  for (let ri = 0; ri < rings.length - 1; ri++) for (let k = 0; k < segs; k++) {
    const i0 = idx(ri, k), i1 = idx(ri, k + 1), j0 = idx(ri + 1, k), j1 = idx(ri + 1, k + 1);
    I.push(i0, j0, i1, i1, j0, j1);
  }
  if (poleA) for (let k = 0; k < segs; k++) I.push(a, idx(0, k), idx(0, k + 1));
  if (poleB) { const L = rings.length - 1; for (let k = 0; k < segs; k++) I.push(b, idx(L, k + 1), idx(L, k)); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  return g;
}

// smooth tube through joint points with per-point radii [r] or [rx, ry]; rounded caps; 'lim' = 0..1 along it
export function tube(pts, rads, { seg = 10, step = 0.035, up = null, capA = 1, capB = 1, capRings = 3, cuts = [] } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
  const len = curve.getLength(), n = Math.max(3, Math.ceil(len / step));
  // radius by arc position of the control points
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const tot = cum[cum.length - 1] || 1, R = rads.map((r) => (Array.isArray(r) ? r : [r, r]));
  const radAt = (u) => {
    const d = u * tot; let i = 0; while (i < cum.length - 2 && cum[i + 1] < d) i++;
    const t = Math.min(1, Math.max(0, (d - cum[i]) / ((cum[i + 1] - cum[i]) || 1))), s = t * t * (3 - 2 * t);
    return [R[i][0] + (R[i + 1][0] - R[i][0]) * s, R[i][1] + (R[i + 1][1] - R[i][1]) * s];
  };
  const rings = [], lims = [], T = new THREE.Vector3(), Nn = new THREE.Vector3(), B = new THREE.Vector3();
  const frame = (u) => {
    curve.getTangentAt(u, T); const ref = up || (Math.abs(T.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0));
    Nn.copy(ref).addScaledVector(T, -ref.dot(T)).normalize(); B.crossVectors(T, Nn).normalize();
  };
  const ringAt = (c, rx, ry) => { const r = []; for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2; r.push(c.clone().addScaledVector(Nn, Math.cos(a) * rx).addScaledVector(B, Math.sin(a) * ry)); } return r; };
  // start cap
  let poleA = null, poleB = null;
  if (capA) {
    frame(0); const c = curve.getPointAt(0), [rx, ry] = radAt(0);
    for (let k = capRings; k >= 1; k--) { const th = (k / (capRings + 1)) * Math.PI / 2; rings.push(ringAt(c.clone().addScaledVector(T, -Math.sin(th) * Math.max(rx, ry) * capA), rx * Math.cos(th), ry * Math.cos(th))); lims.push(0); }
    poleA = c.clone().addScaledVector(T, -Math.max(rx, ry) * capA);
  }
  const us = []; for (let i = 0; i <= n; i++) us.push(i / n);
  for (const c of cuts) if (c > 0.01 && c < 0.99) us.push(c - 0.004, c + 0.004);
  us.sort((a, b) => a - b);
  for (const u of us) { frame(u); const [rx, ry] = radAt(u); rings.push(ringAt(curve.getPointAt(u), rx, ry)); lims.push(u); }
  if (capB) {
    frame(1); const c = curve.getPointAt(1), [rx, ry] = radAt(1);
    for (let k = 1; k <= capRings; k++) { const th = (k / (capRings + 1)) * Math.PI / 2; rings.push(ringAt(c.clone().addScaledVector(T, Math.sin(th) * Math.max(rx, ry) * capB), rx * Math.cos(th), ry * Math.cos(th))); lims.push(1); }
    poleB = c.clone().addScaledVector(T, Math.max(rx, ry) * capB);
  }
  const g = ringsToGeo(rings, poleA, poleB);
  const lim = []; if (poleA) lim.push(0); for (const l of lims) for (let k = 0; k < seg; k++) lim.push(l); if (poleB) lim.push(1);
  g.setAttribute('lim', new THREE.Float32BufferAttribute(lim, 1));
  return g;
}

// lofted body: stations [{y, x, z, rx, rz, e}] stacked along y (superellipse rings), domed ends
export function loft(st, { seg = 14, domeA = 0.6, domeB = 0.6, domeRings = 3 } = {}) {
  const ring = (s, k0 = 1) => { const r = []; for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), e = 2 / (s.e || 2); r.push(V((s.x || 0) + Math.sign(c) * Math.pow(Math.abs(c), e) * s.rx * k0, s.y, (s.z || 0) + Math.sign(sn) * Math.pow(Math.abs(sn), e) * s.rz * k0)); } return r; };
  const rings = [], lims = [];
  const y0 = st[0].y, y1 = st[st.length - 1].y;
  if (domeA) for (let k = domeRings; k >= 1; k--) { const th = (k / (domeRings + 1)) * Math.PI / 2, s = st[0]; rings.push(ring({ ...s, y: s.y - Math.sin(th) * s.rz * domeA }, Math.cos(th))); lims.push(0); }
  for (const s of st) { rings.push(ring(s)); lims.push((s.y - y0) / ((y1 - y0) || 1)); }
  if (domeB) for (let k = 1; k <= domeRings; k++) { const th = (k / (domeRings + 1)) * Math.PI / 2, s = st[st.length - 1]; rings.push(ring({ ...s, y: s.y + Math.sin(th) * s.rz * domeB }, Math.cos(th))); lims.push(1); }
  const a = st[0], b = st[st.length - 1];
  const g = ringsToGeo(rings, domeA ? V(a.x || 0, a.y - a.rz * domeA, a.z || 0) : null, domeB ? V(b.x || 0, b.y + b.rz * domeB, b.z || 0) : null);
  const lim = []; if (domeA) lim.push(0); for (const l of lims) for (let k = 0; k < seg; k++) lim.push(l); if (domeB) lim.push(1);
  g.setAttribute('lim', new THREE.Float32BufferAttribute(lim, 1));
  return g;
}

// body lofted along z (heads, hulls, fins seen from the side): stations [{z, y, x, rx, ry, e, ey}], pointed or
// rounded ends via poles. 'ey' squashes the lower half (flat bellies, plastrons, hull bottoms).
export function loftZ(st, { seg = 16, poleA = null, poleB = null } = {}) {
  const ring = (s) => { const r = []; for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), e = 2 / (s.e || 2), yy = Math.sign(sn) * Math.pow(Math.abs(sn), e) * s.ry; r.push(V((s.x || 0) + Math.sign(c) * Math.pow(Math.abs(c), e) * s.rx, (s.y || 0) + (yy < 0 ? yy * (s.ey ?? 1) : yy), s.z)); } return r; };
  const rings = st.map(ring), a = st[0], b = st[st.length - 1];
  const g = ringsToGeo(rings, poleA || V(a.x || 0, a.y || 0, a.z + Math.sign(a.z - st[1].z) * Math.min(a.rx, a.ry) * 0.6), poleB || V(b.x || 0, b.y || 0, b.z + Math.sign(b.z - st[st.length - 2].z) * Math.min(b.rx, b.ry) * 0.6));
  const lim = [0]; const z0 = a.z, z1 = b.z; for (const s of st) for (let k = 0; k < seg; k++) lim.push((s.z - z0) / ((z1 - z0) || 1)); lim.push(1);
  g.setAttribute('lim', new THREE.Float32BufferAttribute(lim, 1));
  return g;
}
// skin arbitrary rings (arrays of Vector3, same length) into a closed body with optional end poles
export function skin(rings, poleA = null, poleB = null) {
  const g = ringsToGeo(rings, poleA, poleB), n = rings[0].length, lim = [];
  if (poleA) lim.push(0); rings.forEach((r, i) => { for (let k = 0; k < n; k++) lim.push(i / Math.max(1, rings.length - 1)); }); if (poleB) lim.push(1);
  g.setAttribute('lim', new THREE.Float32BufferAttribute(lim, 1));
  return g;
}
// a fin or flipper: a flat tapered blade along a path, chord across 'up', thickness along the path's other normal
export function blade(path, chords, thick, { up = V(0, 1, 0), seg = 8 } = {}) {
  return tube(path, chords.map((c, i) => [c, (Array.isArray(thick) ? thick[i] : thick)]), { seg, up, capA: 0.3, capB: 0.6, capRings: 2, step: 0.08 });
}

// ellipsoid (optionally a cap: theta range from the top), centred, with Euler rotation
export function ell(c, r, { ws = 12, hs = 8, rot = null, th0 = 0, th1 = Math.PI, ph0 = 0, ph1 = Math.PI * 2 } = {}) {
  const g = new THREE.SphereGeometry(1, ws, hs, ph0, ph1 - ph0, th0, th1 - th0);
  const m = BufferGeometryMerge(g); m.scale(r[0], r[1], r[2]); if (rot) m.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot))); m.translate(c.x, c.y, c.z);
  m.setAttribute('lim', new THREE.Float32BufferAttribute(new Float32Array(m.attributes.position.count), 1));
  return m;
}
// SphereGeometry duplicates its seam and pole vertices: weld them so smooth normals have no crease
function BufferGeometryMerge(g) {
  const p = g.attributes.position, map = new Map(), P = [], remap = [];
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(5)},${p.getY(i).toFixed(5)},${p.getZ(i).toFixed(5)}`;
    let j = map.get(key); if (j === undefined) { j = P.length / 3; P.push(p.getX(i), p.getY(i), p.getZ(i)); map.set(key, j); }
    remap.push(j);
  }
  const I = [], src = g.index ? g.index.array : [...Array(p.count).keys()];
  for (let i = 0; i < src.length; i += 3) { const a = remap[src[i]], b = remap[src[i + 1]], c = remap[src[i + 2]]; if (a !== b && b !== c && a !== c) I.push(a, b, c); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setIndex(I); return o;
}

// make every part's triangles face outward (signed volume about its own centroid), then smooth normals
export function orient(g) {
  const p = g.attributes.position.array, I = g.index.array, c = [0, 0, 0], n = p.length / 3;
  for (let i = 0; i < n; i++) { c[0] += p[i * 3]; c[1] += p[i * 3 + 1]; c[2] += p[i * 3 + 2]; }
  c[0] /= n; c[1] /= n; c[2] /= n;
  let vol = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, d = I[t + 2] * 3;
    const ax = p[a] - c[0], ay = p[a + 1] - c[1], az = p[a + 2] - c[2], bx = p[b] - c[0], by = p[b + 1] - c[1], bz = p[b + 2] - c[2], dx = p[d] - c[0], dy = p[d + 1] - c[1], dz = p[d + 2] - c[2];
    vol += ax * (by * dz - bz * dy) - ay * (bx * dz - bz * dx) + az * (bx * dy - by * dx);
  }
  if (vol < 0) for (let t = 0; t < I.length; t += 3) { const k = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = k; }
  g.index.needsUpdate = true; g.computeVertexNormals();
  return g;
}

// collects parts with per-vertex colour (rgb), region, part and roughness/metal, then merges into one geometry
export class Body {
  constructor(def = {}) { this.parts = []; this.def = def; }
  add(g, { col = [1, 1, 1], reg = 0, part = 0, rm = [0.8, 0], colFn = null, crease = this.def.crease } = {}) {
    orient(g);
    if (crease) { const lim = g.attributes.lim; g = toCreasedNormals(g, crease); if (!g.attributes.lim && lim) g.setAttribute('lim', lim); }
    const n = g.attributes.position.count, C = new Float32Array(n * 3), PR = new Float32Array(n * 3), RM = new Float32Array(n * 2);
    const lim = g.attributes.lim ? g.attributes.lim.array : null, pos = g.attributes.position, nor = g.attributes.normal;
    for (let i = 0; i < n; i++) {
      let c = col, r = reg, m = rm;
      if (colFn) { const o = colFn(pos.getX(i), pos.getY(i), pos.getZ(i), lim ? lim[i] : 0, nor.getX(i), nor.getY(i), nor.getZ(i)); if (o) { c = o.col || c; r = o.reg ?? r; m = o.rm || m; } }
      C.set(c, i * 3); PR.set([part, r, lim ? lim[i] : 0], i * 3); RM.set(m, i * 2);
    }
    g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('pr', new THREE.BufferAttribute(PR, 3)); g.setAttribute('rm', new THREE.BufferAttribute(RM, 2));
    g.deleteAttribute('lim'); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'pr', 'rm'].includes(k)) g.deleteAttribute(k);
    this.parts.push(g); return g;
  }
  build() {
    let nv = 0, ni = 0; for (const g of this.parts) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const out = new THREE.BufferGeometry(), A = { position: 3, normal: 3, color: 3, pr: 3, rm: 2 }, buf = {};
    for (const k in A) buf[k] = new Float32Array(nv * A[k]);
    const I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let ov = 0, oi = 0;
    for (const g of this.parts) {
      for (const k in A) buf[k].set(g.attributes[k].array, ov * A[k]);
      const src = g.index ? g.index.array : [...Array(g.attributes.position.count).keys()];
      for (let i = 0; i < src.length; i++) I[oi + i] = src[i] + ov;
      ov += g.attributes.position.count; oi += src.length;
    }
    for (const k in A) out.setAttribute(k, new THREE.BufferAttribute(buf[k], A[k]));
    out.setIndex(new THREE.BufferAttribute(I, 1)); out.computeBoundingSphere();
    return out;
  }
}

// a MeshStandardMaterial that reads roughness/metalness per vertex (helmet gloss, matte cloth, leather gloves)
export function bodyMaterial(opts = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, ...opts });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 rm; varying vec2 vRM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM = rm;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRM;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;');
  };
  m.customProgramCacheKey = () => 'body-rm-v1';
  return m;
}
