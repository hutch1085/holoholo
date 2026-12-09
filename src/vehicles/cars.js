// Cars sculpted in code: each body is lofted along its length from a side profile (nose, hood, windscreen,
// roof, rear glass, tail) with a narrower glasshouse on a rounded lower body, painted per vertex (glass, pillars,
// wheel wells, bumpers, grille) so one instanced mesh carries the whole look; the instance colour tints the paint.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// side profiles: [z, belt (top of the lower body), roof (glasshouse top; = belt where there is none)], front to back
const SPECS = [
  { L: 4.45, W: 1.8, bottom: 0.2, wz: [1.38, -1.4], cab: 0.76, bp: -0.25, prof: [[2.225, 0.62, 0.62], [2.12, 0.78, 0.78], [1.75, 0.84, 0.84], [0.98, 0.9, 0.9], [0.92, 0.91, 0.98], [0.2, 0.93, 1.43], [-0.15, 0.94, 1.46], [-0.85, 0.95, 1.42], [-1.32, 0.96, 1.0], [-1.38, 0.96, 0.96], [-2.1, 0.94, 0.94], [-2.225, 0.76, 0.76]] },   // sedan
  { L: 5.25, W: 1.96, bottom: 0.3, wz: [1.62, -1.62], cab: 0.8, bp: 0.12, bed: -0.48, prof: [[2.62, 0.78, 0.78], [2.5, 0.98, 0.98], [1.9, 1.06, 1.06], [1.2, 1.1, 1.1], [1.14, 1.11, 1.18], [0.62, 1.12, 1.78], [-0.3, 1.13, 1.8], [-0.38, 1.13, 1.2], [-0.45, 1.13, 1.13], [-2.5, 1.12, 1.12], [-2.62, 0.95, 0.95]] },   // pickup
  { L: 4.5, W: 1.9, bottom: 0.27, wz: [1.38, -1.38], cab: 0.84, bp: -0.1, prof: [[2.25, 0.72, 0.72], [2.12, 0.95, 0.95], [1.4, 1.02, 1.02], [1.3, 1.03, 1.1], [0.78, 1.04, 1.74], [-0.6, 1.05, 1.78], [-1.95, 1.05, 1.74], [-2.18, 1.04, 1.1], [-2.25, 0.95, 0.95]] },   // SUV
  { L: 3.85, W: 1.76, bottom: 0.2, wz: [1.2, -1.22], cab: 0.8, bp: -0.35, prof: [[1.925, 0.62, 0.62], [1.82, 0.8, 0.8], [1.25, 0.86, 0.86], [1.05, 0.88, 0.92], [0.38, 0.9, 1.44], [-0.9, 0.91, 1.45], [-1.62, 0.92, 1.1], [-1.75, 0.92, 0.92], [-1.925, 0.78, 0.78]] },   // hatchback
];
const lerp = (a, b, t) => a + (b - a) * t;
function at(prof, z) {
  for (let i = 0; i < prof.length - 1; i++) {
    const a = prof[i], b = prof[i + 1];
    if (z <= a[0] && z >= b[0]) { const t = (a[0] - z) / ((a[0] - b[0]) || 1); return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  }
  return z > prof[0][0] ? [prof[0][1], prof[0][2]] : [prof[prof.length - 1][1], prof[prof.length - 1][2]];
}

const PAINT = [1, 1, 1], GLASS = [0.045, 0.055, 0.07], TRIM = [0.06, 0.062, 0.068], WELL = [0.015, 0.015, 0.018], GRILLE = [0.03, 0.032, 0.035];
const RM = { paint: [0.32, 0.45], glass: [0.06, 0.3], trim: [0.6, 0.1], well: [0.95, 0] };

export function carBodyGeo(kind, lod = 1) {
  const S = SPECS[kind] || SPECS[0], hw = S.W / 2, cw = hw * S.cab, half = S.L / 2;
  // stations: every profile break, plus extra ones so the nose/tail round off and glass edges stay sharp
  const zs = new Set(S.prof.map((p) => p[0]));
  const add = (z) => zs.add(Math.round(z * 1000) / 1000);
  for (const e of [half, -half]) for (const f of lod ? [0.04, 0.13, 0.28] : [0.06, 0.2]) add(e - Math.sign(e) * f);
  if (lod) { for (let z = -half + 0.5; z < half - 0.5; z += 0.6) add(z); add(S.bp + 0.07); add(S.bp - 0.07); }
  const Z = [...zs].filter((z) => Math.abs(z) <= half).sort((a, b) => b - a);
  // ring: bottom centre -> right lower side -> belt -> glasshouse right -> roof -> left, mirrored (NR points)
  const side = lod ? [0.0, 0.35, 0.75, 1.0] : [0.0, 0.5, 1.0], cabin = lod ? [0.0, 0.55, 0.9] : [0.0, 0.9], roofN = lod ? 3 : 2;
  const rings = [], tags = [];
  for (const z of Z) {
    const u = Math.max(0, (Math.abs(z) - (half - 0.42)) / 0.42), plan = Math.sqrt(Math.max(0.0, 1 - u * u * u)), w = Math.max(0.05, hw * (0.55 + 0.45 * plan));
    const [belt, roof] = at(S.prof, z), bot = S.bottom + 0.1 * u, glass = roof - belt > 0.05;
    const slope = Math.abs(at(S.prof, z + 0.05)[1] - at(S.prof, z - 0.05)[1]) / 0.1;
    const r = [], t = [];
    // right half, bottom to top
    r.push([0, bot]); t.push('trim');
    for (const f of side) { const y = lerp(bot + 0.06, belt - 0.04, f); r.push([w * (0.93 + 0.07 * Math.sin(Math.PI * Math.min(1, f + 0.15))), y]); t.push(f < 0.2 ? 'trim' : 'paint'); }
    r.push([w * 0.9, belt]); t.push('paint');
    const cwz = Math.min(cw, w * 0.85);
    for (const f of cabin) { const y = lerp(belt + 0.015, roof - 0.04, f); r.push([lerp(cwz, cwz * 0.86, f) * (glass ? 1 : 0.999), glass ? y : belt]); t.push(glass && f > 0.2 ? (slope > 0.45 ? 'paint' : Math.abs(z - S.bp) < 0.08 ? 'paint' : 'glass') : 'paint'); }
    for (let k = 0; k < roofN; k++) { const x = cwz * 0.8 * (1 - (2 * (k + 0.5)) / roofN); r.push([x, roof + (glass ? 0.012 : 0)]); t.push(glass && slope > 0.45 ? 'glass' : (S.bed !== undefined && z < S.bed + 0.02 && !glass) ? 'well' : 'paint'); }
    // left half (mirror, top to bottom)
    const nR = r.length;
    for (let k = nR - 1 - roofN; k >= 1; k--) { r.push([-r[k][0], r[k][1]]); t.push(t[k]); }
    const sq = 1 - 0.55 * Math.max(0, (u - 0.8) / 0.2), cyR = (bot + roof) / 2;
    if (sq < 1) for (const p of r) { p[0] *= sq; p[1] = cyR + (p[1] - cyR) * (0.6 + 0.4 * sq); }
    rings.push({ z, r, t, u });
  }
  const P = [], I = [], n = rings[0].r.length;
  for (const ring of rings) for (let k = 0; k < n; k++) P.push(ring.r[k][0], ring.r[k][1], ring.z);
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + ((k + 1) % n), c = a + n, d = b + n; I.push(a, b, c, b, d, c); }
  for (const [ri, flip] of [[0, false], [rings.length - 1, true]]) {
    const base = ri * n, ctr = P.length / 3, R = rings[ri]; let cy = 0; for (const [, y] of R.r) cy += y;
    P.push(0, cy / n, R.z);
    for (let k = 0; k < n; k++) { const a = base + k, b = base + ((k + 1) % n); if (flip) I.push(ctr, b, a); else I.push(ctr, a, b); }
  }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  g.computeVertexNormals();
  const pos0 = g.attributes.position, nor0 = g.attributes.normal; let sgn = 0;
  for (let i = 0; i < pos0.count; i++) sgn += nor0.getX(i) * pos0.getX(i) + nor0.getY(i) * (pos0.getY(i) - 0.8) + nor0.getZ(i) * pos0.getZ(i) * 0.3;
  if (sgn < 0) { const A = g.index.array; for (let i = 0; i < A.length; i += 3) { const k = A[i + 1]; A[i + 1] = A[i + 2]; A[i + 2] = k; } }
  // flat colour per face (crisp window edges, pillars, wheel arches) from where the face sits on the body
  g = g.toNonIndexed();
  const pos = g.attributes.position, nF = pos.count / 3, C = new Float32Array(pos.count * 3), RMa = new Float32Array(pos.count * 2);
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3();
  const capFrom = (rings.length - 1) * n * 2;
  const cen = (f, o) => { va.fromBufferAttribute(pos, f * 3); vb.fromBufferAttribute(pos, f * 3 + 1); vc.fromBufferAttribute(pos, f * 3 + 2); o.n.crossVectors(e1.subVectors(vb, va), e2.subVectors(vc, va)); o.c.set((va.x + vb.x + vc.x) / 3, (va.y + vb.y + vc.y) / 3, (va.z + vb.z + vc.z) / 3); };
  const A1 = { n: new THREE.Vector3(), c: new THREE.Vector3() }, A2 = { n: new THREE.Vector3(), c: new THREE.Vector3() };
  for (let f = 0; f < nF; f++) {
    // both triangles of a quad are judged together (from the quad's centre) so edges follow the panel lines
    const q0 = f < capFrom ? f - (f % 2) : f;
    cen(q0, A1); if (f < capFrom) { cen(q0 + 1, A2); A1.n.add(A2.n); A1.c.add(A2.c).multiplyScalar(0.5); }
    fn.copy(A1.n).normalize();
    const x = A1.c.x, y = A1.c.y, z = A1.c.z;
    const [belt, roof] = at(S.prof, z), slope = Math.abs(at(S.prof, z + 0.05)[1] - at(S.prof, z - 0.05)[1]) / 0.1, ax = Math.abs(x);
    let tag = 'paint';
    if (roof - belt > 0.08 && y > belt + 0.012) {
      const cwz2 = Math.min(cw, hw * 0.85);
      if (ax < cwz2 * 0.8) tag = slope > 0.45 ? 'glass' : 'paint';
      else tag = slope > 0.45 ? 'paint' : Math.abs(z - S.bp) < 0.065 ? 'paint' : y < roof - 0.045 ? 'glass' : 'paint';
    }
    if (S.bed !== undefined && z < S.bed && fn.y > 0.6 && y > belt - 0.02 && ax < hw * 0.8) tag = 'well';
    if (y < S.bottom + 0.13 && Math.abs(z) > half - 0.5) tag = 'trim';
    if (fn.z * Math.sign(z) > 0.6 && Math.abs(z) > half - 0.25 && y < S.bottom + 0.3) tag = 'trim';
    if (z > half - 0.2 && fn.z > 0.5 && ax < hw * 0.5 && y > S.bottom + 0.25 && y < S.bottom + 0.45) tag = 'grille';
    if (Math.abs(fn.z) > 0.9 && Math.abs(z) > half - 0.01 && Math.abs(x) < 0.02) tag = 'trim';
    if (f >= capFrom) tag = 'trim';
    const c = tag === 'glass' ? GLASS : tag === 'trim' ? TRIM : tag === 'well' ? WELL : tag === 'grille' ? GRILLE : PAINT, rm = RM[tag === 'grille' ? 'trim' : tag];
    for (let v = 0; v < 3; v++) { C.set(c, (f * 3 + v) * 3); RMa.set(rm, (f * 3 + v) * 2); }
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('rm', new THREE.BufferAttribute(RMa, 2));
  g = toCreasedNormals(g, Math.PI / 4.2);
  g.computeBoundingSphere();
  return g;
}

// wheels: dark tyre with a silver rim face, per lod
export function wheelGeo(kind, lod = 1) {
  const S = SPECS[kind] || SPECS[0], parts = [], seg = lod ? 10 : 7, hw = S.W / 2;
  for (const wz of S.wz) for (const s of [-1, 1]) {
    const t = new THREE.CylinderGeometry(0.36, 0.36, 0.24, seg, 1); t.rotateZ(Math.PI / 2); t.translate(s * (hw - 0.1), 0.36, wz);
    parts.push([t, [0.035, 0.035, 0.04], [0.9, 0]]);
    const arch = new THREE.CircleGeometry(0.455, lod ? 10 : 6, 0, Math.PI); arch.rotateY(s * Math.PI / 2); arch.translate(s * (hw + 0.006), 0.36, wz); parts.push([arch, [0.012, 0.012, 0.014], [0.95, 0]]);
    if (lod) { const h = new THREE.CircleGeometry(0.22, seg); h.rotateY(s * Math.PI / 2); h.translate(s * (hw + 0.022), 0.36, wz); parts.push([h, [0.55, 0.57, 0.6], [0.3, 0.8]]); }
  }
  const P = [], N = [], C = [], R = [];
  for (const [g0, c, rm] of parts) { const g = g0.index ? g0.toNonIndexed() : g0; P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) { C.push(...c); R.push(...rm); } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('rm', new THREE.Float32BufferAttribute(R, 2));
  g.computeBoundingSphere();
  return g;
}

// body + wheels in one geometry (parked cars): vertex colours and per-vertex roughness/metalness
export function carGeo(kind, lod = 1) {
  const b = carBodyGeo(kind, lod), w = wheelGeo(kind, lod), out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color', 'rm']) {
    const A = b.attributes[k], B = w.attributes[k], arr = new Float32Array(A.array.length + B.array.length); arr.set(A.array, 0); arr.set(B.array, A.array.length);
    out.setAttribute(k, new THREE.BufferAttribute(arr, A.itemSize));
  }
  out.computeBoundingSphere();
  return out;
}

// head and tail lamps (lit at night) sitting on the new noses and tails, plus the soft glow cards
export function lampGeos(kind) {
  const S = SPECS[kind] || SPECS[0], hw = S.W / 2, half = S.L / 2;
  const fy = at(S.prof, half - 0.14)[0] - 0.07, ry = at(S.prof, -half + 0.14)[0] - 0.07;
  const P = [], C = [];
  const quad = (x, y, z, w, h, back, c) => { const q = new THREE.PlaneGeometry(w, h).toNonIndexed(); if (back) q.rotateY(Math.PI); q.translate(x, y, z); P.push(...q.attributes.position.array); for (let k = 0; k < q.attributes.position.count; k++) C.push(...c); };
  for (const s of [-1, 1]) { quad(s * hw * 0.6, fy, half - 0.03, 0.34, 0.13, false, [1, 0.93, 0.76]); quad(s * hw * 0.66, ry, -half + 0.03, 0.32, 0.13, true, [1, 0.08, 0.04]); }
  const lights = new THREE.BufferGeometry(); lights.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); lights.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); lights.computeVertexNormals();
  const FP = [], FC = [], FU = [];
  for (const [z, y, c, back] of [[half + 0.05, fy, [1, 0.88, 0.62], false], [-half - 0.05, ry, [0.9, 0.06, 0.03], true]]) {
    const q = new THREE.PlaneGeometry(2.3, 0.9).toNonIndexed(); if (back) q.rotateY(Math.PI); q.translate(0, y, z);
    FP.push(...q.attributes.position.array); FU.push(...q.attributes.uv.array); for (let k = 0; k < q.attributes.position.count; k++) FC.push(...c);
  }
  const flares = new THREE.BufferGeometry(); flares.setAttribute('position', new THREE.Float32BufferAttribute(FP, 3)); flares.setAttribute('color', new THREE.Float32BufferAttribute(FC, 3)); flares.setAttribute('uv', new THREE.Float32BufferAttribute(FU, 2));
  return { lights, flares };
}

// paint, glass and trim in one material: roughness/metalness come per vertex (glass glossy, tyres matte)
export function carMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 rm; varying vec2 vRM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM = rm;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRM;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;');
  };
  m.customProgramCacheKey = () => 'car-rm-v1';
  return m;
}
