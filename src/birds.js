// Birds, sculpted in code like the whale, the dolphin and the honu (nothing downloaded, nothing to license). Five kinds:
//   ʻiwa       great frigatebird: black, long bent wings and a forked tail, hanging on the wind in slow circles along the coast
//   manu-o-Ku  white tern, the bird of Honolulu: pairs chasing each other over the city's trees, and along the shore
//   manu       the town's birds (the common mynah: brown, black hood, white wing patches): small flocks over streets and yards
//   ʻuaʻu kani wedge-tailed shearwater: grey-brown above, white below, stiff wings, banking low over the swells offshore
//   koaʻe kea  white-tailed tropicbird: white, long tail streamers, circling in the valleys and along the cliffs
// Every bird of a kind is one instanced draw (two when some are close: those get the full sculpt). Like the traffic, they
// are put where you are looking, and what you leave behind makes room ahead. They are drawn larger than life (about
// double), and larger again far off, up to a floor of ~10 px of wingspan: a true-size mynah at 60 m is a pixel and a half
// on a phone.
import * as THREE from 'three';
import { mulberry, damp, worldToLonLat } from './core.js';
import { V, loftZ, skin, tube, ell, Body } from './vehicles/sculpt.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _cf = new THREE.Vector3(), _c = new THREE.Color();
const hx = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---------- the birds themselves, sculpted like the whale and the honu (vehicles/sculpt.js) ----------
// x to the bird's left, y up, z forward (bill at +z); sizes in half-wingspans, scaled at the end. A rounded body lofted
// from rump to forehead, a bill, eyes, two wings and a tail. A wing is a thin cambered shell with a real leading edge,
// built from stations along the span; every other station is the gap between two flight feathers, so the trailing edge
// comes out scalloped (and fingered toward the tip). The tail is a fan of feathers made the same way. Plumage is painted
// per vertex. Each kind is built twice: in full for birds close by, and plainer (no scallops, fewer sections) for far ones.
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
// a smooth curve through [u, a, b, ...] control rows (Hermite, tangents from the neighbours)
function curve(P, u) {
  let k = 0; while (k < P.length - 2 && u > P[k + 1][0]) k++;
  const p0 = P[Math.max(0, k - 1)], p1 = P[k], p2 = P[k + 1], p3 = P[Math.min(P.length - 1, k + 2)], h = p2[0] - p1[0], t = clamp((u - p1[0]) / h, 0, 1), t2 = t * t, t3 = t2 * t, out = [u];
  for (let i = 1; i < p1.length; i++) {
    const d = (p2[i] - p1[i]) / h, m1 = p0 === p1 ? d : (d + (p1[i] - p0[i]) / (p1[0] - p0[0])) / 2, m2 = p3 === p2 ? d : (d + (p3[i] - p2[i]) / (p3[0] - p2[0])) / 2;
    out.push((2 * t3 - 3 * t2 + 1) * p1[i] + (t3 - 2 * t2 + t) * h * m1 + (3 * t2 - 2 * t3) * p2[i] + (t3 - t2) * h * m2);
  }
  return out;
}
function wingGeo(sp, sd, far) {
  const W = sp.wing, nf = W.feathers, N = far ? 7 : nf * 2 + 1, rings = [];
  let tip = null, root = null;
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1), [, le, te0, y] = curve(W.st, u), x = sd * (W.root + u * (1 - W.root));
    let te = te0; if (!far && i % 2 === 0 && i > 0 && i < N - 1) te += (le - te0) * (W.notch[0] + (W.notch[1] - W.notch[0]) * u * u);   // between two feathers
    const ch = le - te, t = (le - te0) * W.thick * (1 - 0.55 * u), cam = (le - te0) * W.camber * (1 - 0.3 * u), pt = (c, up) => V(x, y + up, le - ch * c);
    // the section: an arched line (highest about 40% back) with a little thickness round it; close by, more points across the top for the paint
    const top = (c) => pt(c, cam * Math.sin(Math.PI * Math.pow(c, 0.8)) + t * 0.5 * Math.pow(Math.sin(Math.PI * c), 0.7) * (1 - 0.35 * c)), bot = (c) => pt(c, cam * Math.sin(Math.PI * Math.pow(c, 0.8)) - t * 0.45 * Math.pow(Math.sin(Math.PI * c), 0.7) * (1 - 0.35 * c));
    rings.push(far ? [pt(0, 0), top(0.3), top(0.7), pt(1, 0), bot(0.7), bot(0.3)] : [pt(0, 0), top(0.12), top(0.28), top(0.45), top(0.62), top(0.8), pt(1, 0), bot(0.7), bot(0.3)]);
    if (i === 0) root = V(x - sd * 0.01, y + cam * 0.5, le - ch * 0.5); if (i === N - 1) tip = V(x + sd * 0.012, y, le - ch * 0.6);
  }
  return skin(rings, root, tip);
}
function tailGeo(sp, far) {
  const T = sp.tail, N = far ? 5 : T.feathers * 2 + 1, rings = [], th = 0.007; let pa = null, pb = null;
  for (let i = 0; i < N; i++) {
    const s = i / (N - 1) * 2 - 1, a = s * T.spread, e = Math.abs(s);
    let L = T.len * (1 + (T.fork || 0) * Math.pow(e, T.fp || 1.5) - (T.wedge || 0) * e * e); if (!far && i % 2 === 0 && i > 0 && i < N - 1) L *= 1 - T.notch;
    const bx = Math.sin(a) * T.base, bz = T.z + Math.cos(a) * T.base - T.base, dx = Math.sin(a), dz = -Math.cos(a), pt = (c, up) => V(bx + dx * L * c, (T.y || 0) + up - c * c * (T.droop || 0.01), bz + dz * L * c);
    rings.push([pt(0, 0), pt(0.35, th), pt(0.75, th * 0.6), pt(1, 0), pt(0.75, -th * 0.6), pt(0.35, -th)]);
    if (i === 0) pa = pt(0.5, 0).add(V(-0.004, 0, 0)); if (i === N - 1) pb = pt(0.5, 0).add(V(0.004, 0, 0));
  }
  const g = skin(rings, pa, pb), lim = g.attributes.lim.array, pos = g.attributes.position;   // lim: how far down the feather (for the paint)
  for (let i = 0; i < pos.count; i++) lim[i] = clamp(Math.hypot(pos.getX(i), pos.getZ(i) - T.z) / (T.len * (1 + (T.fork || 0))), 0, 1);
  return g;
}
function birdGeo(sp, far) {
  const B = new Body(), b = sp.body, P = sp.paint, H = sp.span / 2;
  const st = far ? b.st.filter((s, i) => i % 2 === 0 || i === b.st.length - 1) : b.st;
  B.add(loftZ(st.map(s => ({ z: s[0], rx: s[1], ry: s[2], y: s[3] || 0, ey: s[4] ?? 1 })), { seg: far ? 6 : 12 }), { colFn: (x, y, z, l, nx, ny) => ({ col: P.body(x, y, z, ny) }) });
  const bl = b.bill, z0 = b.st[b.st.length - 1][0] - 0.012, y0 = b.st[b.st.length - 1][3] || 0;
  B.add(tube([V(0, y0, z0), V(0, y0 + (bl.up || 0) * 0.4, z0 + bl.len * 0.55), V(0, y0 + (bl.up || 0) - (bl.hook || 0) * 0.3, z0 + bl.len * 0.9), V(0, y0 + (bl.up || 0) - (bl.hook || 0), z0 + bl.len)], [[bl.r, bl.r * 0.9], [bl.r * 0.72, bl.r * 0.66], [bl.r * 0.42, bl.r * 0.4], [bl.r * 0.14, bl.r * 0.14]], { seg: far ? 4 : 7, step: bl.len / 3, capA: 0, capB: 0.6, capRings: 1 }), { colFn: (x, y, z) => ({ col: P.bill ? P.bill((z - z0) / bl.len) : bl.col }) });
  if (!far) for (const sd of [1, -1]) {
    const e = b.eye; B.add(ell(V(e[0] * sd, e[1], e[2]), [e[3] * 0.7, e[3], e[3]], { ws: 7, hs: 5 }), { col: K.eye });
    B.add(ell(V(e[0] * sd * 1.06, e[1] + e[3] * 0.25, e[2] + e[3] * 0.2), [e[3] * 0.3, e[3] * 0.3, e[3] * 0.3], { ws: 5, hs: 3 }), { col: K.glint });
  }
  for (const sd of [1, -1]) B.add(wingGeo(sp, sd, far), { part: 1, colFn: (x, y, z, u, nx, ny) => { const [, le, te] = curve(sp.wing.st, u), c = clamp((le - z) / Math.max(1e-4, le - te), 0, 1), f = Math.floor(u * sp.wing.feathers); return { col: mul(P.wing(u, c, ny > 0), c > 0.42 ? (f % 2 ? 0.9 : 1) : 1 - 0.06 * (Math.floor(u * sp.wing.feathers * 1.7 + c * 3) % 2)) }; } });
  B.add(tailGeo(sp, far), { colFn: (x, y, z, l, nx, ny) => ({ col: P.tail(l, ny > 0, x) }) });
  for (const s of sp.streamers || []) B.add(tube(s.map(q => V(q[0], q[1], q[2])), s.map(q => [q[3], q[3] * 0.45]), { seg: far ? 3 : 5, step: 0.16, capA: 0, capB: 0.4, capRings: 1 }), { col: P.streamer || K.wht });
  const g = B.build(); g.deleteAttribute('rm'); g.scale(H, H, H); g.computeBoundingSphere();
  return g;
}

const K = {
  blk: hx('#17191c'), blk2: hx('#22252a'), iwaBar: hx('#3a322c'), red: hx('#b5261d'), wht: hx('#f5f5f0'), wht2: hx('#dfe4e6'), eye: hx('#0d0d0f'), glint: hx('#e8eef2'),
  brn: hx('#5a3f2e'), brn2: hx('#3c2a20'), hood: hx('#1b1614'), buff: hx('#8b6a52'), yel: hx('#f0b81a'), prim: hx('#221912'),
  sh: hx('#5c5148'), shD: hx('#40372f'), shU: hx('#eeede8'), gry: hx('#70757a'), org: hx('#e3a328'), blue: hx('#3b4a66'),
};
const iwaWing = { root: 0.028, feathers: 12, notch: [0.04, 0.2], thick: 0.06, camber: 0.05, st: [[0, 0.13, -0.09, 0], [0.2, 0.2, -0.055, 0.022], [0.45, 0.31, 0.1, 0.052], [0.7, 0.2, 0.035, 0.036], [0.9, 0.02, -0.075, 0.004], [1, -0.1, -0.135, -0.02]] };
const iwaBody = { st: [[-0.21, 0.014, 0.014], [-0.14, 0.034, 0.034], [-0.05, 0.05, 0.052], [0.04, 0.055, 0.058], [0.11, 0.046, 0.05], [0.16, 0.036, 0.038, 0.006], [0.2, 0.033, 0.035, 0.01], [0.235, 0.02, 0.022, 0.008]], bill: { len: 0.13, r: 0.013, hook: 0.022, col: K.gry }, eye: [0.027, 0.02, 0.2, 0.008] };
const iwaTail = { z: -0.19, base: 0.028, len: 0.2, spread: 0.2, fork: 1.9, fp: 2, feathers: 6, notch: 0.1 };
const SPECIES = {
  // ʻiwa, great frigatebird (real span 2.3 m). The male: glossy black, a red throat pouch (folded away in flight)
  iwa: {
    span: 3.7, cap: 14, body: iwaBody, wing: iwaWing, tail: iwaTail,
    paint: { body: (x, y, z) => (z > 0.1 && z < 0.2 && y < -0.012 ? K.red : y > 0.01 ? K.blk : K.blk2), wing: (u, c, top) => (top && c > 0.2 && c < 0.45 && u > 0.08 && u < 0.6 ? mix(K.blk, K.iwaBar, 0.5) : top ? K.blk : K.blk2), tail: () => K.blk },
  },
  // the female: white breast and throat, a pale bar across the upper wing
  iwaf: {
    span: 3.9, cap: 14, body: iwaBody, wing: iwaWing, tail: iwaTail,
    paint: { body: (x, y, z) => (z > -0.02 && z < 0.2 && y < -0.004 - Math.max(0, z - 0.12) * 0.2 ? K.wht : y > 0.01 ? K.blk : K.blk2), wing: (u, c, top) => (top && c > 0.2 && c < 0.48 && u > 0.06 && u < 0.62 ? K.iwaBar : top ? K.blk : K.blk2), tail: () => K.blk },
  },
  // manu-o-Ku, white tern (0.75 m): all white, a big dark eye, a black bill with a blue base, turned up a little
  tern: {
    span: 1.7, cap: 10,
    body: { st: [[-0.2, 0.018, 0.016], [-0.13, 0.044, 0.04], [-0.03, 0.068, 0.064], [0.07, 0.072, 0.07], [0.15, 0.058, 0.058], [0.205, 0.052, 0.054, 0.008], [0.25, 0.04, 0.044, 0.012], [0.282, 0.018, 0.02, 0.01]], bill: { len: 0.125, r: 0.014, up: 0.01 }, eye: [0.041, 0.024, 0.236, 0.015] },
    wing: { root: 0.035, feathers: 11, notch: [0.035, 0.15], thick: 0.06, camber: 0.05, st: [[0, 0.14, -0.13, 0], [0.25, 0.2, -0.1, 0.015], [0.5, 0.2, -0.05, 0.02], [0.8, 0.07, -0.08, 0.005], [1, -0.1, -0.135, -0.01]] },
    tail: { z: -0.19, base: 0.03, len: 0.2, spread: 0.36, fork: 0.5, fp: 1.6, feathers: 6, notch: 0.09 },
    paint: { body: (x, y) => (y > -0.02 ? K.wht : K.wht2), bill: (t) => (t < 0.3 ? K.blue : K.blk), wing: (u, c, top) => (top ? K.wht : mix(K.wht, K.wht2, 0.6)), tail: (l, top) => (top ? K.wht : K.wht2) },
  },
  // manu: the town's birds, the common mynah (0.45 m): brown, a black hood, yellow bill and a yellow patch by the eye,
  // a white patch that flashes in the dark wing, white under the wing and at the tip of the tail
  manu: {
    span: 1.0, cap: 40,
    body: { st: [[-0.3, 0.03, 0.03], [-0.2, 0.085, 0.08], [-0.06, 0.13, 0.125], [0.08, 0.135, 0.135], [0.2, 0.105, 0.11], [0.28, 0.085, 0.09, 0.012], [0.34, 0.07, 0.075, 0.018], [0.385, 0.035, 0.04, 0.012]], bill: { len: 0.125, r: 0.03, hook: 0.012, col: K.yel }, eye: [0.066, 0.036, 0.33, 0.017] },
    wing: { root: 0.07, feathers: 9, notch: [0.05, 0.3], thick: 0.05, camber: 0.06, st: [[0, 0.22, -0.24, 0], [0.3, 0.27, -0.24, 0.01], [0.6, 0.25, -0.2, 0.01], [0.85, 0.14, -0.16, 0], [1, -0.02, -0.1, -0.005]] },
    tail: { z: -0.27, base: 0.05, len: 0.36, spread: 0.34, wedge: 0.12, feathers: 6, notch: 0.07 },
    paint: {
      body: (x, y, z) => (z > 0.27 && z < 0.37 && Math.abs(x) > 0.04 && y > -0.012 && y < 0.05 && z < 0.345 ? K.yel : z > 0.17 ? K.hood : z < -0.15 && y < 0 ? K.wht : y < -0.03 ? mix(K.buff, K.brn, sm(0.02, 0.2, z)) : K.brn),
      wing: (u, c, top) => (u > 0.46 && u < 0.8 && c > 0.22 && c < 0.68 ? K.wht : top ? (c < 0.42 && u < 0.5 ? K.brn : u > 0.4 || c > 0.42 ? K.prim : K.brn2) : c < 0.5 ? K.wht : K.prim),
      tail: (l) => (l > 0.78 ? K.wht : K.prim),
    },
  },
  // ʻuaʻu kani, wedge-tailed shearwater (1.0 m): grey-brown above, white below, the under-wing white with dark edges
  uau: {
    span: 2.2, cap: 14,
    body: { st: [[-0.26, 0.02, 0.018], [-0.17, 0.05, 0.045], [-0.05, 0.075, 0.068], [0.06, 0.078, 0.072], [0.15, 0.06, 0.058], [0.2, 0.05, 0.05, 0.004], [0.24, 0.04, 0.04, 0.006], [0.27, 0.02, 0.02, 0.004]], bill: { len: 0.1, r: 0.013, hook: 0.014, col: K.gry }, eye: [0.039, 0.018, 0.226, 0.009] },
    wing: { root: 0.035, feathers: 12, notch: [0.03, 0.12], thick: 0.06, camber: 0.05, st: [[0, 0.12, -0.1, 0], [0.25, 0.17, -0.07, 0.02], [0.5, 0.19, -0.02, 0.03], [0.78, 0.08, -0.05, 0.01], [1, -0.08, -0.115, -0.03]] },
    tail: { z: -0.25, base: 0.03, len: 0.3, spread: 0.2, wedge: 0.45, feathers: 6, notch: 0.05 },
    paint: { body: (x, y, z) => (y < (z > 0.18 ? 0.012 : -0.008) ? K.shU : K.sh), wing: (u, c, top) => (top ? (c > 0.45 || u > 0.7 ? K.shD : K.sh) : c < 0.1 || c > 0.8 || u > 0.88 ? K.shD : K.shU), tail: (l, top) => (top || l > 0.6 ? K.shD : K.shU) },
  },
  // koaʻe kea, white-tailed tropicbird (0.92 m): white, a black stripe through the eye, a black bar across each wing and
  // black wingtips, two tail streamers as long as the bird
  koae: {
    span: 2.1, cap: 6,
    body: { st: [[-0.24, 0.02, 0.02], [-0.16, 0.055, 0.05], [-0.04, 0.085, 0.08], [0.07, 0.088, 0.085], [0.16, 0.068, 0.068], [0.21, 0.058, 0.06, 0.006], [0.255, 0.045, 0.048, 0.01], [0.285, 0.02, 0.022, 0.008]], bill: { len: 0.12, r: 0.019, hook: 0.006, col: K.org }, eye: [0.045, 0.022, 0.236, 0.011] },
    wing: { root: 0.04, feathers: 11, notch: [0.035, 0.14], thick: 0.06, camber: 0.05, st: [[0, 0.15, -0.13, 0], [0.25, 0.21, -0.1, 0.01], [0.5, 0.21, -0.05, 0.015], [0.8, 0.08, -0.08, 0.005], [1, -0.09, -0.135, -0.01]] },
    tail: { z: -0.23, base: 0.035, len: 0.2, spread: 0.3, wedge: 0.3, feathers: 6, notch: 0.08 },
    streamers: [[[0.012, 0.004, -0.3, 0.011], [0.02, 0.012, -0.7, 0.009], [0.012, 0.004, -1.1, 0.007], [0.004, -0.02, -1.5, 0.003]], [[-0.012, 0, -0.3, 0.011], [-0.022, 0.004, -0.65, 0.009], [-0.014, -0.006, -1.0, 0.007], [-0.006, -0.03, -1.38, 0.003]]],
    paint: { body: (x, y, z) => (z > 0.15 && z < 0.275 && y > 0.008 && y < 0.04 && Math.abs(x) > 0.025 ? K.blk : K.wht), wing: (u, c, top) => (top && ((u > 0.07 && u < 0.52 && Math.abs(c - (0.92 - 1.15 * u)) < 0.13) || (u > 0.72 && c < 0.62)) ? K.blk : top ? K.wht : (u > 0.76 && c < 0.5 ? K.wht2 : K.wht)), tail: () => K.wht },
  },
};
// how each kind keeps its place: gone beyond `far`, or once `behind` you and out of sight
const KIND = {
  iwa: { far: 1200, behind: 520 }, koae: { far: 800, behind: 360 }, tern: { far: 340, behind: 130 }, manu: { far: 320, behind: 130 }, uau: { far: 480, behind: 200 },
};

// one material for all of them: painted colours, and wings that beat. pr (from the sculpting kit): x = 1 on the wings,
// z = how far out along the span. aFlap, per bird: where the beat is (radians), how deep, the wing's set (dihedral).
function birdMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec3 pr;\nattribute vec4 aFlap;\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float bC = 1.0, bS = 0.0;
      if (pr.x > 0.5) { float th = aFlap.z + aFlap.y * sin(aFlap.x - pr.z * 0.9); bC = cos(th); bS = sin(th) * sign(position.x); objectNormal.xy = vec2(objectNormal.x * bC - objectNormal.y * bS, objectNormal.x * bS + objectNormal.y * bC); if (objectNormal.y < 0.0) objectNormal.y *= -0.5; }   // (light comes through a spread wing: seen from below it is not in shadow)`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.xy = vec2(transformed.x * bC - transformed.y * bS, transformed.x * bS + transformed.y * bC);`);
  };
  m.customProgramCacheKey = () => 'holo-bird';
  return m;
}

export class Birds {
  constructor(g) {
    this.g = g; this.group = new THREE.Group(); this.group.name = 'birds'; this.rnd = mulberry(80517); this.groups = []; this.t = 2; this.k = 0; this.clock = 0; this.shown = 0;
    const mat = birdMaterial(); this.kinds = {};
    const inst = (geo, cap) => {
      const mesh = new THREE.InstancedMesh(geo, mat, cap), fl = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); fl.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aFlap', fl);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false; mesh.count = 0; mesh.visible = false;
      for (let i = 0; i < cap; i++) mesh.setColorAt(i, _c.setRGB(1, 1, 1));
      this.group.add(mesh); return { mesh, fl, n: 0, cap };
    };
    for (const name in SPECIES) { const sp = SPECIES[name]; this.kinds[name] = { sp, near: inst(birdGeo(sp, false), Math.min(sp.cap, 12)), far: inst(birdGeo(sp, true), sp.cap) }; }
    this.setQuality(g.world.quality ?? 1);
  }
  // groups of each kind round you, and birds to a group (a phone: at most ~30 birds, five draws)
  setQuality(q) {
    q = clamp(q | 0, 0, 3); this.nearR = [38, 48, 60, 70][q];
    this.caps = { manu: [2, 2, 2, 3][q], tern: [1, 2, 2, 3][q], iwa: [1, 2, 2, 3][q], uau: [1, 2, 2, 2][q], koae: [1, 1, 2, 2][q] };
    this.size = { manu: [[4, 7], [5, 8], [5, 9], [6, 11]][q], tern: [2, 3], iwa: [[1, 3], [1, 3], [2, 4], [2, 4]][q], uau: [[2, 4], [3, 5], [3, 6], [3, 6]][q], koae: [1, 2] };
  }
  clear() { this.groups.length = 0; }
  // a place to put some: mostly in the part of the world on screen (and a little either side), else anywhere round you
  spot(focus, look, hf, rmin, rmax, front = 0.78) {
    const r = rmin + this.rnd() * (rmax - rmin), a = this.rnd() < front ? look + (this.rnd() - 0.5) * 2 * (hf + 0.22) : this.rnd() * 6.283;
    return [focus.x + Math.sin(a) * r, focus.z + Math.cos(a) * r, a, r];
  }
  // is there both land and sea within r of here?
  coastal(x, z, r) { const H = this.g.world.heights; let w = 0, l = 0; for (let i = 0; i < 8; i++) { const a = i * 0.785; for (const k of [0.45, 1]) { if (H.isWater(x + Math.cos(a) * r * k, z + Math.sin(a) * r * k)) w++; else l++; } } return w > 1 && l > 1; }
  ground(x, z) { return Math.max(0, this.g.world.heights.h(x, z)); }
  add(kind, x, z, o) { const G = Object.assign({ kind, x, z, fade: 0, t: this.rnd() * 100, birds: [] }, o); this.groups.push(G); return G; }
  bird(o) { const r = this.rnd; return Object.assign({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, ph: r() * 6.283, p1: r() * 6.283, p2: r() * 6.283, w1: 0.7 + r() * 0.6, w2: 0.9 + r() * 0.8, amp: 0, dih: 0, sh: 0.86 + r() * 0.24 }, o); }

  honolulu(x, z) { const [lon, lat] = worldToLonLat(x, z); return lon > -157.97 && lon < -157.69 && lat > 21.25 && lat < 21.35; }   // Hickam to Niu Valley, shore to the back of the valleys
  // open water: sea on (nearly) every side at 250 m — not a canal, a pond or a boat harbor
  openSea(x, z) { const H = this.g.world.heights; let w = 0; for (let i = 0; i < 8; i++) if (H.isWater(x + Math.cos(i * 0.785) * 250, z + Math.sin(i * 0.785) * 250)) w++; return w >= 6; }
  manage(focus, fx, fz, look, hf) {
    const g = this.g, H = g.world.heights, rnd = this.rnd, hr = g.world.sky.hour, day = hr > 5.7 && hr < 19.3;
    this.afloat = H.isWater(focus.x, focus.z);
    for (let i = this.groups.length - 1; i >= 0; i--) {
      const G = this.groups[i], dx = G.x - focus.x, dz = G.z - focus.z, d = Math.hypot(dx, dz), dot = d > 1 ? (dx * fx + dz * fz) / d : 1, k = KIND[G.kind];
      if (d > k.far * 1.25 || (dot < -0.25 && d > k.behind) || (G.leave && G.fade <= 0)) { this.groups.splice(i, 1); continue; }   // out of sight (or shrunk away): gone
      if (d > k.far) G.leave = true;                                                                                               // in sight: it dwindles first
      // each keeps to its own country: town birds don't follow you out to sea, Honolulu's terns stay in Honolulu
      if ((G.kind === 'manu' && H.isWater(G.x, G.z) && !this.coastal(G.x, G.z, 120)) || (G.town && !this.honolulu(G.x, G.z))) G.leave = true;
      // at dusk they go to roost a few at a time (the ones you aren't looking at first), not all at once
      if (!day && ((G.nt = (G.nt ?? 5 + rnd() * 40) - 0.45) <= 0 || dot < 0.5)) G.leave = true;
    }
    if (!day) return;
    const kind = ['manu', 'iwa', 'tern', 'uau', 'manu', 'koae'][this.k++ % 6], n0 = this.groups.reduce((a, G) => a + (G.kind === kind && !G.leave ? 1 : 0), 0);
    const km = (g.traffic && g.traffic.localKm) || 0, sz = this.size[kind], n = sz[0] + Math.floor(rnd() * (sz[1] - sz[0] + 1));
    if (kind === 'manu') {
      // over streets, yards and trees: as many flocks as the setting allows in town, one now and then out in the country
      if (n0 >= (km >= 8 ? this.caps.manu : 1) || (km < 8 && rnd() > 0.35)) return;
      const [x, z, a] = this.spot(focus, look, hf, 55, 150), h = H.h(x, z); if (h < 1.5 || h > 1300 || H.isWater(x, z)) return;
      const G = this.add('manu', x, z, { yaw: a + (rnd() < 0.5 ? 1 : -1) * (1.1 + rnd() * 0.9), spd: 10 + rnd() * 2.5, agl: 10 + rnd() * 13, roam: 55 + rnd() * 40, turnMax: 0.7, turnT: [2, 5], lead: 50, hx: focus.x + fx * 50, hz: focus.z + fz * 50 });
      G.y = Math.max(0, h) + G.agl;
      for (let i = 0; i < n; i++) G.birds.push(this.bird({ ox: (rnd() - 0.5) * 9, oy: (rnd() - 0.5) * 2.4, oz: (rnd() - 0.5) * 11, fr: 27 + rnd() * 7, am: 0.85 + rnd() * 0.25 }));
    } else if (kind === 'tern') {
      // manu-o-Ku: over Honolulu's streets (the only city they nest in), and along any shore
      if (n0 >= this.caps.tern) return;
      const [x, z, a] = this.spot(focus, look, hf, 50, 150), water = H.isWater(x, z), town = !water && km >= 12 && this.honolulu(x, z);
      if (water ? !this.coastal(x, z, 450) || rnd() > 0.5 : !town) return;
      const G = this.add('tern', x, z, { yaw: a + (rnd() < 0.5 ? 1 : -1) * (0.9 + rnd() * 1.2), spd: 10.5 + rnd() * 3, agl: water ? 5 + rnd() * 10 : 15 + rnd() * 22, roam: 55 + rnd() * 35, turnMax: 1.5, turnT: [0.8, 2.4], town, lead: town ? 55 : 0, hx: town ? focus.x + fx * 55 : x, hz: town ? focus.z + fz * 55 : z });   // (a shore pair keeps to its bit of shore)
      G.y = this.ground(x, z) + G.agl;
      for (let i = 0; i < n; i++) G.birds.push(this.bird({ ox: (rnd() - 0.5) * 2, oy: (rnd() - 0.5) * 1.5, oz: -i * (2.2 + rnd() * 1.6), fr: 15 + rnd() * 3, am: 0.72, chase: 1 }));
    } else if (kind === 'iwa') {
      // hanging on the wind over the shore: slow circles, wings still
      if (n0 >= this.caps.iwa) return;
      const [x, z, , r] = this.spot(focus, look, hf, 150, 480); if (!this.coastal(x, z, 500)) return;
      const G = this.add('iwa', x, z, { vx: (rnd() - 0.5) * 1.6, vz: (rnd() - 0.5) * 1.6, base: this.ground(x, z) }), top = clamp(r * 0.4, 60, 180);
      for (let i = 0; i < n; i++) G.birds.push(this.bird({ sk: rnd() < 0.45 ? 'iwaf' : 'iwa', r: 38 + rnd() * 75, ang: rnd() * 6.283, dir: rnd() < 0.7 ? 1 : -1, alt: 42 + rnd() * (top - 42), spd: 8.5 + rnd() * 3, bank: 0.3, dih: 0.05, flapT: 5 + rnd() * 10 }));
    } else if (kind === 'uau') {
      // low over the swells offshore
      if (n0 >= this.caps.uau) return;
      const [x, z, a] = this.spot(focus, look, hf, 55, 300); if (!H.isWater(x, z) || H.raw(x, z, false) > -2 || !this.openSea(x, z)) return;
      const G = this.add('uau', x, z, { yaw: a + (rnd() < 0.5 ? 1 : -1) * (1.0 + rnd() * 1.1), spd: 12.5 + rnd() * 2.5, agl: 0, roam: 120 + rnd() * 60, turnMax: 0.25, turnT: [3, 7], sea: true, lead: 100, hx: focus.x + fx * 100, hz: focus.z + fz * 100 });
      G.y = 0;
      for (let i = 0; i < n; i++) G.birds.push(this.bird({ ox: (rnd() - 0.5) * 60, oy: 0, oz: (rnd() - 0.5) * 70, fr: 12, am: 0.05, dih: -0.06, arc: 0.45 + rnd() * 0.2 }));
    } else {
      // koaʻe kea: where the land stands on end (valleys, pali, craters)
      if (n0 >= this.caps.koae) return;
      const [x, z] = this.spot(focus, look, hf, 120, 380); let lo = 1e9, hi = -1e9;
      for (let i = 0; i < 6; i++) { const h = H.h(x + Math.cos(i * 1.047) * 230, z + Math.sin(i * 1.047) * 230); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      if (hi - lo < 160 || hi < 60) return;
      const G = this.add('koae', x, z, { vx: 0, vz: 0, base: Math.max(0, lo) + (hi - lo) * (0.35 + rnd() * 0.3) });
      for (let i = 0; i < n; i++) G.birds.push(this.bird({ r: 45 + rnd() * 60, ang: rnd() * 6.283, dir: rnd() < 0.5 ? 1 : -1, alt: (rnd() - 0.5) * 30, spd: 11 + rnd() * 2.5, bank: 0.28, fr: 15, am: 0.55, steady: 1 }));
    }
  }

  update(dt, focus) {
    const g = this.g, H = g.world.heights, cam = g.world.camera, rnd = this.rnd; if (!(dt > 0)) dt = 0; dt = Math.min(dt, 0.1); this.clock += dt;
    const cf = cam.getWorldDirection(_cf), cl = Math.hypot(cf.x, cf.z) || 1, fx = cf.x / cl, fz = cf.z / cl, look = Math.atan2(fx, fz);
    const hf = Math.min(1.1, Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect));
    if ((this.t -= dt) <= 0) { this.t = 0.45; this.manage(focus, fx, fz, look, hf); }
    for (const name in this.kinds) this.kinds[name].near.n = this.kinds[name].far.n = 0;
    const cp = cam.position, pxr = (cam.userData.vh || 800) / (2 * Math.tan(cam.fov * Math.PI / 360)), B = g.world.buildings;
    let shown = 0;
    for (const G of this.groups) {
      G.t += dt; G.fade = clamp(G.fade + (G.leave ? -dt / 1.6 : dt / 1.4), 0, 1);
      const circ = G.kind === 'iwa' || G.kind === 'koae';
      if (circ) {
        G.x += G.vx * dt; G.z += G.vz * dt;
        for (const b of G.birds) {
          b.ang += b.dir * b.spd / b.r * dt;
          b.x = G.x + Math.cos(b.ang) * b.r; b.z = G.z + Math.sin(b.ang) * b.r;
          if ((b.gt = (b.gt || 0) - dt) <= 0) { b.gt = 0.5 + rnd() * 0.3; b.gy = Math.max(0, H.h(b.x, b.z)); }
          const ty = Math.max(G.base + b.alt + Math.sin(G.t * 0.13 + b.p1) * 7, (b.gy || 0) + 28);
          b.y = b.y ? damp(b.y, ty, 0.6, dt) : ty;
          b.yaw = Math.atan2(-Math.sin(b.ang) * b.dir, Math.cos(b.ang) * b.dir); b.roll = b.dir * b.bank * (1 + 0.25 * Math.sin(G.t * 0.4 + b.p2)); b.pitch = 0.04 * Math.sin(G.t * 0.3 + b.p1);
          if (b.steady) { b.ph += b.fr * dt; b.amp = b.am * (0.55 + 0.45 * clamp(Math.sin(G.t * 0.5 + b.p2) * 3 + 1.2, 0, 1)); }    // beats, with a short glide now and then
          else { b.flapT -= dt; if (b.flapT < -2.6) b.flapT = 7 + rnd() * 11; const f = b.flapT < 0 ? Math.sin(-b.flapT / 2.6 * Math.PI) : 0; b.ph += 5.5 * dt; b.amp = 0.03 + 0.42 * f; }   // a few slow, deep beats every so often
        }
      } else {
        // a flock (or a chasing pair, or shearwaters in line): its centre wanders round the place it was put, keeping clear of walls and land
        if ((G.tt = (G.tt ?? 0) - dt) <= 0) { G.tt = G.turnT[0] + rnd() * (G.turnT[1] - G.turnT[0]); G.turn = (rnd() - 0.5) * 2 * G.turnMax; }
        if (G.lead && !!G.sea === !!this.afloat) { G.hx = damp(G.hx, focus.x + fx * G.lead, 0.5, dt); G.hz = damp(G.hz, focus.z + fz * G.lead, 0.5, dt); }   // (their patch keeps up with you, a little ahead: land birds while you are on land, seabirds while you are afloat)
        let turn = G.turn; const hx2 = G.hx - G.x, hz2 = G.hz - G.z;
        if (hx2 * hx2 + hz2 * hz2 > G.roam * G.roam) turn = clamp(wrap(Math.atan2(hx2, hz2) - G.yaw) * 1.2, -1, 1) * Math.max(0.55, G.turnMax);
        if ((G.pt = (G.pt ?? 0) - dt) <= 0) {
          G.pt = 0.35; const sn = Math.sin(G.yaw), cs = Math.cos(G.yaw), ax = G.x + sn * 30, az = G.z + cs * 30;
          if (G.sea) { G.block = !H.isWater(ax, az) || H.raw(ax, az, false) > -1.2; }
          else {
            const gy = Math.max(0, H.h(G.x, G.z), H.h(ax, az), H.h(G.x + sn * 60, G.z + cs * 60));
            G.block = !!B.collide(ax, az, 4, G.y) || !!B.collide(G.x + sn * 14, G.z + cs * 14, 3, G.y);
            G.lift = G.block ? Math.min(70, (G.lift || 0) + 9) : Math.max(0, (G.lift || 0) - 1.5);
            G.ty = gy + G.agl + G.lift;
          }
          if (G.block && !G.av) G.av = rnd() < 0.5 ? 1 : -1; else if (!G.block) G.av = 0;
        }
        if (G.block) turn = G.av * 1.4;
        G.rate = damp(G.rate || 0, turn, 3, dt); G.yaw += G.rate * dt;
        const sn = Math.sin(G.yaw), cs = Math.cos(G.yaw); G.x += sn * G.spd * dt; G.z += cs * G.spd * dt;
        if (!G.sea) G.y = damp(G.y, G.ty ?? G.y, 1.1, dt);
        const T = G.t; let i = 0;
        for (const b of G.birds) {
          let lx, ly, lz, roll = -G.rate * 0.55, pitch = 0;
          if (G.sea) {
            // long arcs: up off one swell, over on a wingtip, down the next; a few beats in the trough
            const s = Math.sin(T * b.arc + b.p1), c = Math.cos(T * b.arc + b.p1);
            lx = b.ox + 11 * Math.sin(T * b.arc * 0.5 + b.p2); lz = b.oz; ly = 1.3 + 3.4 * (0.5 + 0.5 * s);
            roll += 0.95 * Math.cos(T * b.arc * 0.5 + b.p2) * (0.6 + 0.4 * Math.abs(c)); pitch = -0.12 * c;
            b.ph += b.fr * dt; b.amp = damp(b.amp, s < -0.55 ? 0.5 : 0.05, 4, dt);
          } else if (b.chase) {
            // one leads, the others on its tail, swapping sides
            const k = i === 0 ? 0 : 1; lx = b.ox + k * 2.2 * Math.sin(T * 1.1 * b.w1 + b.p1); ly = b.oy + 1.1 * Math.sin(T * 1.6 * b.w2 + b.p2) + 2.2 * Math.sin(T * 0.45 + 1.3); lz = b.oz + k * 1.4 * Math.sin(T * 0.7 + b.p2);
            roll += 0.3 * Math.cos(T * 1.1 * b.w1 + b.p1) * k; pitch = 0.1 * Math.cos(T * 0.45 + 1.3);
            b.ph += b.fr * dt; b.amp = b.am * (0.75 + 0.25 * Math.sin(T * 0.9 + b.p1));
          } else {
            lx = b.ox + 1.3 * Math.sin(T * b.w1 + b.p1); ly = b.oy + 0.7 * Math.sin(T * b.w2 + b.p2); lz = b.oz + 1.6 * Math.cos(T * b.w1 * 0.7 + b.p2);
            roll += 0.12 * Math.sin(T * b.w2 + b.p1);
            b.ph += b.fr * dt; b.amp = b.am;
          }
          b.x = G.x + lx * cs + lz * sn; b.z = G.z - lx * sn + lz * cs; b.y = G.y + ly; b.yaw = G.yaw + (G.sea ? 0.25 * Math.sin(T * b.arc * 0.5 + b.p2 + 1.57) : 0); b.roll = roll; b.pitch = pitch; i++;
        }
      }
      // draw
      const f = G.fade * G.fade * (3 - 2 * G.fade); if (f <= 0.01) continue;
      for (const b of G.birds) {
        const K2 = this.kinds[b.sk || G.kind], sp = K2.sp;
        if (b.ph > 6.2832) b.ph -= 6.2832;
        const d = Math.hypot(b.x - cp.x, b.y - cp.y, b.z - cp.z), px = sp.span * pxr / Math.max(1, d), s = f * clamp(11 / px, 1, 2.3);
        const L = d < this.nearR && K2.near.n < K2.near.cap ? K2.near : K2.far; if (L.n >= L.cap) continue; const k = L.n++;   // close by: the full sculpt
        _e.set(-b.pitch, b.yaw, b.roll, 'YXZ'); _q.setFromEuler(_e); _p.set(b.x, b.y, b.z); _s.setScalar(s); _m.compose(_p, _q, _s);
        L.mesh.setMatrixAt(k, _m); L.fl.setXYZW(k, b.ph, b.amp, b.dih, 0); L.mesh.setColorAt(k, _c.setRGB(b.sh, b.sh, b.sh)); shown++;
      }
    }
    this.shown = shown;
    for (const name in this.kinds) for (const k of [this.kinds[name].near, this.kinds[name].far]) {
      const m = k.mesh; m.count = k.n; m.visible = k.n > 0;
      if (k.n) { m.instanceMatrix.needsUpdate = true; k.fl.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    }
  }
}
