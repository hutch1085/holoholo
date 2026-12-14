// The University of Hawaiʻi at Manoa (v92), built by hand like Punahou: laid out from data/uh.json (pipeline/build_uh.py:
// Overture's footprints for the buildings by name, McCarthy Mall, the Japanese Garden; the ballfield, the Ching field and
// Andrews Amphitheater measured off the USDA NAIP aerial). Hawaiʻi Hall (1912), the first permanent building: three
// storeys of cream Classical Revival, a lanai of Doric columns facing east to Varney Circle, a denticulated cornice under
// a pedimented parapet, a flat white roof. The Old Quad round its lawn: Gartley Hall's Corinthian columns, George Hall's
// segmental-arched entrance under its second-storey lanai, Dean and Crawford under their parapets. Miller Hall's hipped
// terracotta roof. The Varney Circle fountain (1932) with its tiki faces. Hamilton Library's concrete fins; Sinclair
// Library, four storeys of International style in concrete, brick, glass and sandstone; Ossipoff's Bachman Hall (1949);
// the Campus Center. I. M. Pei's Kennedy Theatre and Jefferson Hall (1963) echoing each other across East-West Road under
// their great concrete overhangs, and the Japanese Garden behind Jefferson: the koi stream, the stone pagoda, the
// teahouse. Andrews Amphitheater's horseshoe of tiers facing its stage to the north. The Stan Sheriff Center's white
// dome. Les Murakami Stadium, its grandstand under the dark green sawtooth roof. The Ching field, HAWAIʻI in its end
// zones, stands both sides. McCarthy Mall's lamps and benches, the sign at University Avenue and Dole Street, students.
import * as THREE from 'three';
import { VB, PROP_MAT, signTexture, bush } from './props.js';
import { shadowize } from './shadows.js';
import { LANDMARK_SPOTS } from './landmarks.js';

const SKIP = [   // (from pipeline/build_uh.py: each hand-built footprint's rectangle, 1 m wider)
  ['hawaii', [[-157.8188705,21.3002998],[-157.8188614,21.2996580],[-157.8191185,21.2996543],[-157.8191277,21.3002961]]],
  ['gartley', [[-157.8199870,21.2994233],[-157.8204490,21.2994126],[-157.8204542,21.2996391],[-157.8199922,21.2996498]]],
  ['dean', [[-157.8197513,21.2996735],[-157.8193842,21.2996800],[-157.8193807,21.2994798],[-157.8197478,21.2994733]]],
  ['george', [[-157.8200430,21.3001608],[-157.8204526,21.3001533],[-157.8204629,21.3007165],[-157.8200533,21.3007240]]],
  ['crawford', [[-157.8194004,21.3004450],[-157.8193942,21.3001865],[-157.8197707,21.3001775],[-157.8197769,21.3004360]]],
  ['miller', [[-157.8182577,21.2991880],[-157.8182639,21.2995419],[-157.8180568,21.2995455],[-157.8180506,21.2991916]]],
  ['hamilton', [[-157.8169609,21.3012103],[-157.8158406,21.3012427],[-157.8158117,21.3002398],[-157.8169320,21.3002075]]],
  ['sinclair', [[-157.8210151,21.2984213],[-157.8205404,21.2990052],[-157.8199132,21.2984952],[-157.8203880,21.2979114]]],
  ['bachman', [[-157.8197940,21.2975419],[-157.8197871,21.2969344],[-157.8202669,21.2969289],[-157.8202739,21.2975364]]],
  ['campus', [[-157.8191441,21.2990302],[-157.8182269,21.2980644],[-157.8186257,21.2976856],[-157.8195430,21.2986514]]],
  ['kennedy', [[-157.8153580,21.2990270],[-157.8153702,21.2995771],[-157.8147296,21.2995913],[-157.8147174,21.2990411]]],
  ['jefferson', [[-157.8139756,21.2996469],[-157.8139668,21.2990426],[-157.8143967,21.2990363],[-157.8144055,21.2996406]]],
  ['ssc', [[-157.8187755,21.2949827],[-157.8182198,21.2942405],[-157.8190146,21.2936454],[-157.8195703,21.2943876]]],
  ['murakami', [[-157.8165478,21.2922327],[-157.8167198,21.2936959],[-157.8152248,21.2938716],[-157.8150528,21.2924084]]],
  ['murakami', [[-157.8156797,21.2935992],[-157.8165399,21.2928637],[-157.8168723,21.2932525],[-157.8160121,21.2939880]]],
  ['ching', [[-157.8168623,21.2950287],[-157.8163286,21.2944958],[-157.8164849,21.2943392],[-157.8170187,21.2948721]]],
  ['andrews', [[-157.8190834,21.2974160],[-157.8184744,21.2974196],[-157.8184715,21.2969306],[-157.8190805,21.2969269]]],
];
// the generic footprints the hand-built campus stands in for; the open places (the ballpark, the field, the amphitheatre)
// neither block nor hold a roof up: their stands and walls are this module's own colliders
const OPEN = new Set(['murakami', 'ching', 'andrews']);
for (const [k, poly] of SKIP) LANDMARK_SPOTS.push({ poly, walk: OPEN.has(k) });

const NEAR = 1250, FAR = 1550, LOD = 9000;   // the campus built within NEAR m of its middle, dropped past FAR; plain massing out to LOD
const M = (s, c) => s + '|' + c;
const CREAM = M('paint', '#eee0bd'), CREAM2 = M('paint', '#e4d3ac'), TRIM = M('paint', '#f7f2e4'), ROOF = M('concrete', '#dcd9d0'),
  GLASS = M('glass', '#2b3946'), GLASS2 = M('glass', '#3e5566'), CONC = M('concrete', '#cbc5b8'), CONC2 = M('concrete', '#b0aa9e'),
  WHITEC = M('concrete', '#e6e3da'), STONE = M('stone', '#c9b68e'), LAVA = M('stone', '#55524e'), BRICK = M('stone', '#9b5b42'),
  DOOR = M('wood', '#5b3f26'), METAL = M('metal', '#a4abb2'), DARK = M('paint', '#2a2c2e'), TERRA = M('corr', '#b35a3c'), UHG = '#024731';
const _m4 = new THREE.Matrix4(), _BOX = new THREE.BoxGeometry(1, 1, 1), _S = new THREE.Vector3();
const pbox = (vb, w, h, d, x, y, z, col, ry = 0) => vb.geo(_BOX, col, _m4.makeRotationY(ry).scale(_S.set(w, h, d)).setPosition(x, y, z));   // 12 triangles
function pipL(P, x, z) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; }
// a footprint in a building's own frame (its long axis local x, its front local +z)
const toLocal = (b, th, pts) => { const c = Math.cos(th), s = Math.sin(th); return simplify(pts.map(([x, z]) => { const dx = x - b.x, dz = z - b.z; return [dx * c - dz * s, dx * s + dz * c]; })); };
// an outline with its straight-through corners taken out (a wall mapped in two pieces is one wall)
function simplify(P) {
  const out = P.filter((p, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], ux = p[0] - a[0], uz = p[1] - a[1], vx = b[0] - p[0], vz = b[1] - p[1], lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz); return !(lu > 1e-6 && lv > 1e-6 && Math.abs(ux * vz - uz * vx) / (lu * lv) < 0.05 && ux * vx + uz * vz > 0); });
  return out.length >= 3 ? out : P;
}
// the turn that lays a footprint's long axis on local x with local +z (its front) toward a point
function faceTo(b, tx, tz) { const p = b.ry + Math.PI / 2; return (tx - b.x) * Math.sin(p) + (tz - b.z) * Math.cos(p) >= 0 ? p : p - Math.PI; }
// for a footprint near enough square to front any way: the quarter turn that faces the point, and its [width, depth]
function face4(b, tx, tz) { let best = null; for (let k = 0; k < 4; k++) { const th = b.ry + k * Math.PI / 2, d = (tx - b.x) * Math.sin(th) + (tz - b.z) * Math.cos(th); if (!best || d > best[0]) best = [d, th, k % 2 ? [b.L, b.W] : [b.W, b.L]]; } return [best[1], ...best[2]]; }
function prism(vb, P, y0, h, col) {
  const sh = new THREE.Shape(); P.forEach(([x, z], i) => (i ? sh.lineTo(x, -z) : sh.moveTo(x, -z)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 1 }); g.rotateX(-Math.PI / 2); g.translate(0, y0, 0); vb.geo(g, col);
}
// the walls of a footprint: each edge with its outward normal (nx, nz) and the turn (ry) that lays a box along it
function edgesOf(P, min = 1.5) {
  const E = [];
  for (let i = 0; i < P.length; i++) {
    const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length], len = Math.hypot(bx - ax, bz - az); if (len < min) continue;
    const ux = (bx - ax) / len, uz = (bz - az) / len, mx = (ax + bx) / 2, mz = (az + bz) / 2; let nx = uz, nz = -ux;
    if (pipL(P, mx + nx * 0.4, mz + nz * 0.4)) { nx = -nx; nz = -nz; }
    E.push({ ax, az, bx, bz, len, ux, uz, nx, nz, ry: Math.atan2(-uz, ux) });
  }
  return E;
}
// a box laid along an edge from t0 to t1 (0..1): h tall round height y, d deep, its middle off metres out from the wall
function along(vb, e, t0, t1, y, h, d, off, col) { const tm = (t0 + t1) / 2; pbox(vb, (t1 - t0) * e.len, h, d, e.ax + (e.bx - e.ax) * tm + e.nx * off, y, e.az + (e.bz - e.az) * tm + e.nz * off, col, e.ry); }
const onEdge = (e, t, off = 0) => [e.ax + (e.bx - e.ax) * t + e.nx * off, e.az + (e.bz - e.az) * t + e.nz * off];
// the edge most squarely along the front (local +z)
const frontEdge = (E) => E.reduce((a, e) => (e.nz > 0.6 && (!a || e.len * e.nz > a.len * a.nz) ? e : a), null);
// windows with white surrounds and sills, floor by floor along every wall
function windows(vb, E, y0, floors, fh, o, skip = null) {
  for (const e of E) {
    const n = Math.floor((e.len - 1.2) / o.gap); if (n < 1) continue;
    const hw = o.w / 2 / e.len, fr = 0.16 / e.len;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n; if (skip && skip(e, t)) continue;
      for (let f = 0; f < floors; f++) {
        const y = y0 + f * fh + o.sill + o.h / 2;
        along(vb, e, t - hw - fr, t + hw + fr, y, o.h + 0.32, 0.06, 0.03, o.trim);
        along(vb, e, t - hw, t + hw, y, o.h, 0.06, 0.07, o.glass);
        if (o.ledge !== false) along(vb, e, t - hw - fr * 1.5, t + hw + fr * 1.5, y - o.h / 2 - 0.12, 0.14, 0.26, 0.12, o.trim);
      }
    }
  }
}
// a building on its real footprint: walls, roof, plinth, belt courses, windows (each its own, or in bands), fins,
// sunshades, the cornice on its dentils, a parapet
function footBuilding(vb, P, o) {
  const E = edgesOf(P), H = o.base + o.floors * o.fh;
  prism(vb, P, 0, H, o.wall); prism(vb, P, H - 0.05, 0.12, o.roof || ROOF);
  if (o.base) for (const e of E) along(vb, e, -0.12 / e.len, 1 + 0.12 / e.len, o.base / 2, o.base, 0.3, 0.1, o.plinth || STONE);
  if (o.belt) for (const e of E) for (let f = 1; f < o.floors; f++) along(vb, e, 0, 1, o.base + f * o.fh, 0.22, 0.16, 0.06, o.trim);
  if (o.win) windows(vb, E, o.base, o.floors, o.fh, o.win, o.skip);
  if (o.band) for (const e of E) {
    if (e.len < (o.band.min || 6)) continue;
    const n = Math.max(1, Math.round(e.len / 2.6));
    for (let f = 0; f < o.floors; f++) {
      const y = o.base + f * o.fh + o.fh * 0.56, h = o.fh * o.band.h;
      along(vb, e, 0.04, 0.96, y, h, 0.06, 0.05, o.band.glass || GLASS);
      for (let k = 0; k <= n; k++) { const t = 0.04 + 0.92 * k / n; along(vb, e, t - 0.07 / e.len, t + 0.07 / e.len, y, h, 0.1, 0.09, o.band.mull || o.trim); }
      if (o.band.spandrel) along(vb, e, 0.02, 0.98, o.base + f * o.fh + 0.3, 0.6, 0.08, 0.06, o.band.spandrel);
    }
  }
  if (o.fins) for (const e of E) {
    const n = Math.max(1, Math.round(e.len / o.fins.gap));
    for (let f = 0; f <= o.floors; f++) along(vb, e, -0.2 / e.len, 1 + 0.2 / e.len, o.base + f * o.fh, 0.4, 0.5, 0.25, o.fins.slab || o.fins.col);   // floor edges
    for (let k = 0; k <= n; k++) { const t = k / n; along(vb, e, t - 0.16 / e.len, t + 0.16 / e.len, (o.base + H) / 2, H - o.base, o.fins.d, o.fins.d / 2, o.fins.col); }
  }
  if (o.eave) for (const e of E) for (let f = 1; f <= o.floors; f++) along(vb, e, -o.eave / e.len, 1 + o.eave / e.len, o.base + f * o.fh - 0.15, 0.22, o.eave, o.eave / 2, o.eaveCol || WHITEC);
  let top = H;
  if (o.cornice) {
    for (const e of E) along(vb, e, -0.45 / e.len, 1 + 0.45 / e.len, H + 0.2, 0.42, 0.95, 0.35, o.trim);
    if (o.dentils) for (const e of E) { const n = Math.floor(e.len / 0.5); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; along(vb, e, t - 0.1 / e.len, t + 0.1 / e.len, H - 0.1, 0.2, 0.22, 0.2, o.trim); } }
    top += 0.4;
  }
  if (o.parapet) for (const e of E) { along(vb, e, -0.15 / e.len, 1 + 0.15 / e.len, top + o.parapet / 2, o.parapet, 0.32, 0.0, o.wall); along(vb, e, -0.2 / e.len, 1 + 0.2 / e.len, top + o.parapet + 0.07, 0.14, 0.46, 0.0, o.trim); }
  return { E, H, top: top + (o.parapet || 0) };
}
// a column: shaft (tapering), base, and a capital (doric: echinus and abacus; corinthian: a leafy bell and volutes)
function column(vb, x, z, y0, h, r, order, col) {
  vb.cyl(r * 0.84, r, h, x, y0 + h / 2, z, col, 12);
  vb.box(r * 2.5, 0.25, r * 2.5, x, y0 + 0.12, z, col);
  if (order === 'doric') { vb.cyl(r * 1.2, r * 0.84, 0.32, x, y0 + h + 0.16, z, col, 12); vb.box(r * 2.6, 0.28, r * 2.6, x, y0 + h + 0.46, z, col); }
  else {
    vb.cyl(r * 1.18, r * 0.84, 0.95, x, y0 + h + 0.47, z, col, 10);
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; vb.ball(r * 0.32, x + Math.sin(a) * r * 0.95, y0 + h + 0.3, z + Math.cos(a) * r * 0.95, col, 0.8, 1.4, 0.8, 5, 4); }
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) vb.ball(r * 0.26, x + sx * r * 1.05, y0 + h + 0.88, z + sz * r * 1.05, col, 1, 1, 1, 6, 4);
    vb.box(r * 2.7, 0.24, r * 2.7, x, y0 + h + 1.06, z, col);
  }
}
function pediment(vb, w, ht, x, y, z, d, col, trim) {   // a triangular gable w wide and ht tall facing +z, its raking cornices
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, ht); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2); vb.geo(g, col, new THREE.Matrix4().makeTranslation(x, y, z));
  for (const sd of [-1, 1]) vb.slab([x + sd * (w / 2 + 0.35), y - 0.05, z + 0.1], [x, y + ht + 0.25, z + 0.1], d + 0.5, 0.32, trim);
  vb.box(w + 0.7, 0.3, d + 0.5, x, y + 0.1, z + 0.1, trim);
}
function hipRoof(w, d, rise, over = 0.8) {   // a hipped roof over w x d with its eaves out by over; the ridge along x
  const W = w / 2 + over, D = d / 2 + over, R = Math.max(0, W - D), v = [[-W, 0, -D], [W, 0, -D], [W, 0, D], [-W, 0, D], [-R, rise, 0], [R, rise, 0]];
  const T = [[3, 2, 5], [3, 5, 4], [1, 0, 4], [1, 4, 5], [2, 1, 5], [0, 3, 4], [0, 1, 2], [0, 2, 3]], p = [];
  for (const t of T) for (const i of t) p.push(...v[i]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
}
// a ring sector (tiers, stands): from radius r0 to r1 between angles a0 and a1 (in x-z: (cos a, sin a)), y0 up h
function sector(vb, r0, r1, a0, a1, y0, h, col, n = 24) {
  const s = new THREE.Shape();
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, x = Math.cos(a) * r1, z = Math.sin(a) * r1; i ? s.lineTo(x, -z) : s.moveTo(x, -z); }
  for (let i = n; i >= 0; i--) { const a = a0 + (a1 - a0) * i / n; s.lineTo(Math.cos(a) * r0, -Math.sin(a) * r0); }
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, y0, 0); vb.geo(g, col);
}
// a plane laid on the ground (fields): w x d metres round (cx, cz), its texture's top toward (fx, fz)
function drape(H, cx, cz, fx, fz, w, d, tex, lift = 0.1, alpha = false) {
  const sx = Math.max(4, Math.round(w / 6)), sz = Math.max(4, Math.round(d / 6)), g = new THREE.PlaneGeometry(w, d, sx, sz);
  g.rotateX(-Math.PI / 2); g.rotateY(Math.atan2(-fx, -fz));
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = cx + p.getX(i), z = cz + p.getZ(i); p.setXYZ(i, x, H(x, z) + lift, z); }
  g.computeVertexNormals(); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex, transparent: false, alphaTest: alpha ? 0.5 : 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
  m.receiveShadow = true; m.userData.noShadow = true; m.userData.disposeTex = tex; return m;
}
// a ribbon laid on the ground along a line (the mall's pavers)
function ribbon(H, pts, w, col, lift = 0.08) {
  const P = [], C = [], c = new THREE.Color(col); let s = 3; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 2)), nx = -(bz - az) / L * w / 2, nz = (bx - ax) / L * w / 2;
    for (let k = 0; k < n; k++) {
      const x0 = ax + (bx - ax) * k / n, z0 = az + (bz - az) * k / n, x1 = ax + (bx - ax) * (k + 1) / n, z1 = az + (bz - az) * (k + 1) / n;
      const q = [[x0 - nx, z0 - nz], [x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz]].map(([x, z]) => [x, H(x, z) + lift, z]);
      for (const j of [0, 1, 2, 0, 2, 3]) { P.push(...q[j]); const t = 0.92 + 0.12 * r(); C.push(c.r * t, c.g * t, c.b * t); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })); m.receiveShadow = true; m.userData.noShadow = true; return m;
}
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const texOf = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

// ---------- the buildings ----------
const WIN = { w: 1.35, h: 2.3, gap: 3.3, sill: 0.95, glass: GLASS, trim: TRIM, ledge: false }, WIN_HH = { ...WIN, ledge: true };
function hawaiiHall(vb, L, W) {   // the block at the back of the footprint, the Doric lanai across its front (+z)
  const w = L * 0.97, d = W * 0.76, z0 = -(W - d) / 2, fz = z0 + d / 2, h = 13.2, lz = W / 2 - 0.9, cw = w * 0.64;
  const P = [[-w / 2, z0 - d / 2], [w / 2, z0 - d / 2], [w / 2, z0 + d / 2], [-w / 2, z0 + d / 2]];
  const { E } = footBuilding(vb, P, { base: 1.2, floors: 3, fh: 4.0, wall: CREAM, trim: TRIM, belt: true, win: WIN_HH, cornice: true, dentils: true, parapet: 1.1 });
  // the lanai: its floor on the basement, the columns, the entablature carried across them and the pediment over the middle
  pbox(vb, cw + 2.4, 1.2, W - d + 0.4, 0, 0.6, (fz + W / 2) / 2, STONE);
  const n = 12; for (let k = 0; k < n; k++) column(vb, -cw / 2 + k * cw / (n - 1), lz, 1.2, h - 1.75, 0.72, 'doric', TRIM);
  pbox(vb, cw + 2.2, 0.55, W - d + 0.3, 0, h + 0.05, (fz + W / 2) / 2, TRIM); pbox(vb, cw + 2.2, 0.75, 1.1, 0, h + 0.7, lz, CREAM2);
  pbox(vb, cw + 3.2, 0.38, W - d + 1.4, 0, h + 1.25, (fz + W / 2) / 2 + 0.3, TRIM);
  for (let x = -cw / 2 - 1.2; x <= cw / 2 + 1.2; x += 0.5) pbox(vb, 0.2, 0.22, 0.25, x, h + 0.95, lz + 0.62, TRIM);
  pbox(vb, cw + 2.4, 1.1, 0.34, 0, h + 2.0, lz + 0.3, CREAM); pediment(vb, 17, 3.0, 0, h + 2.55, lz + 0.3, 1.2, CREAM, TRIM);
  pbox(vb, cw + 2.2, 0.1, W - d, 0, h + 1.46, (fz + W / 2) / 2, ROOF);
  // the steps up from Varney Circle, the doors
  for (let k = 0; k < 6; k++) pbox(vb, 12 - k * 0.3, 0.2, 0.42, 0, 0.1 + k * 0.2, W / 2 + 2.6 - k * 0.42, STONE);
  for (const x of [-1.4, 1.4]) { pbox(vb, 2.2, 3.4, 0.14, x, 2.9, fz + 0.08, DOOR); pbox(vb, 2.6, 0.9, 0.12, x, 5.0, fz + 0.06, GLASS); }
  pbox(vb, 6.8, 0.45, 0.4, 0, 4.7, fz + 0.2, TRIM);
  return E;
}
function gartleyHall(vb, L, W) {   // three storeys behind a portico of four giant Corinthian columns
  const d = W - 3.4, z0 = -1.7, w = L * 0.97, h = 12.8, P = [[-w / 2, z0 - d / 2], [w / 2, z0 - d / 2], [w / 2, z0 + d / 2], [-w / 2, z0 + d / 2]];
  footBuilding(vb, P, { base: 1.0, floors: 3, fh: 3.95, wall: CREAM, trim: TRIM, belt: true, win: WIN, cornice: true, dentils: true, parapet: 0.9 });
  const pz = z0 + d / 2 + 2.4, pw = 13;
  pbox(vb, pw + 2, 1.0, 3.4, 0, 0.5, z0 + d / 2 + 1.7, STONE);
  for (let k = 0; k < 4; k++) column(vb, -pw / 2 + k * pw / 3, pz, 1.0, h - 2.2, 0.62, 'corinthian', TRIM);
  pbox(vb, pw + 2.2, 1.3, 3.6, 0, h + 0.1, z0 + d / 2 + 1.7, TRIM); pbox(vb, pw + 2.8, 0.35, 4.2, 0, h + 0.9, z0 + d / 2 + 1.8, TRIM);
  for (let k = 0; k < 5; k++) pbox(vb, 8 - k * 0.3, 0.2, 0.45, 0, 0.1 + k * 0.2, z0 + d / 2 + 4.6 - k * 0.45, STONE);
  pbox(vb, 2.4, 3.2, 0.14, 0, 2.6, z0 + d / 2 + 0.08, DOOR);
}
function millerHall(vb, L, W) {   // two storeys of cream stucco under a hipped roof of terracotta tile
  const w = L * 0.95, d = W * 0.9, h = 8.3, P = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  footBuilding(vb, P, { base: 0.7, floors: 2, fh: 3.8, wall: CREAM, trim: TRIM, belt: true, win: { ...WIN, gap: 3.0 } });
  pbox(vb, w + 0.5, 0.35, d + 0.5, 0, h + 0.12, 0, TRIM);
  vb.geo(hipRoof(w, d, 4.0, 0.9), TERRA, new THREE.Matrix4().makeTranslation(0, h + 0.3, 0));
  pbox(vb, 4.2, 0.25, 2.4, 0, 3.4, d / 2 + 1.2, TERRA); for (const x of [-1.8, 1.8]) pbox(vb, 0.3, 2.7, 0.3, x, 2.05, d / 2 + 2.2, TRIM);   // the entry porch
  pbox(vb, 2.0, 2.6, 0.14, 0, 1.95, d / 2 + 0.08, DOOR);
}
function kennedyTheatre(vb, L, W) {   // the house and its fly tower under a great flat roof carried on a ring of slender columns
  const w = L * 0.8, d = W * 0.74, h = 10.2;
  pbox(vb, w, h, d, 0, h / 2, 0, CONC); pbox(vb, w * 0.7, h - 1.4, 0.2, 0, (h - 1.4) / 2, d / 2 + 0.1, GLASS2);
  for (let k = 0; k <= 10; k++) pbox(vb, 0.18, h - 1.4, 0.3, -w * 0.35 + k * w * 0.07, (h - 1.4) / 2, d / 2 + 0.2, CONC2);
  pbox(vb, L * 0.36, 21, W * 0.34, 0, 10.5, -W * 0.1, CONC2); pbox(vb, L * 0.36 + 0.6, 0.6, W * 0.34 + 0.6, 0, 21.2, -W * 0.1, WHITEC);
  pbox(vb, L, 1.6, W, 0, h + 0.8, 0, WHITEC); pbox(vb, L - 0.8, 0.3, W - 0.8, 0, h - 0.1, 0, CONC2);   // the roof: its deep fascia, the soffit
  const cs = 4.2, nx = Math.round((L - 2.4) / cs), nz = Math.round((W - 2.4) / cs);
  for (let i = 0; i <= nx; i++) for (const s of [-1, 1]) pbox(vb, 0.55, h, 0.55, -L / 2 + 1.2 + i * (L - 2.4) / nx, h / 2, s * (W / 2 - 1.2), WHITEC);
  for (let j = 1; j < nz; j++) for (const s of [-1, 1]) pbox(vb, 0.55, h, 0.55, s * (L / 2 - 1.2), h / 2, -W / 2 + 1.2 + j * (W - 2.4) / nz, WHITEC);
  pbox(vb, L * 0.5, 0.3, 6, 0, 0.15, W / 2 + 2.8, CONC);
}
function jeffersonHall(vb, L, W) {   // four storeys: deep floor slabs and columns round a glazed core, the roof's overhang above it all
  const fh = 3.8, H = 4 * fh, ins = 2.6;
  pbox(vb, L - 11, fh, W - 11, 0, fh / 2, 0, GLASS2);                         // the ground floor, recessed
  pbox(vb, L - ins * 2 - 1.8, H - fh, W - ins * 2 - 1.8, 0, fh + (H - fh) / 2, 0, WHITEC);
  for (let f = 1; f < 4; f++) { const y = f * fh; pbox(vb, L - ins * 2 - 1.6, fh * 0.55, W - ins * 2 - 1.6, 0, y + fh * 0.55, 0, GLASS); pbox(vb, L - ins * 2 + 0.6, 0.55, W - ins * 2 + 0.6, 0, y, 0, WHITEC); pbox(vb, L - ins * 2 + 0.8, 1.0, 0.12, 0, y + 0.75, (W / 2 - ins + 0.35), WHITEC); pbox(vb, L - ins * 2 + 0.8, 1.0, 0.12, 0, y + 0.75, -(W / 2 - ins + 0.35), WHITEC); }
  const cs = 4.3, nx = Math.round((L - ins * 2) / cs), nz = Math.round((W - ins * 2) / cs);
  for (let i = 0; i <= nx; i++) for (const s of [-1, 1]) pbox(vb, 0.6, H, 0.6, -L / 2 + ins + i * (L - ins * 2) / nx, H / 2, s * (W / 2 - ins), WHITEC);
  for (let j = 1; j < nz; j++) for (const s of [-1, 1]) pbox(vb, 0.6, H, 0.6, s * (L / 2 - ins), H / 2, -W / 2 + ins + j * (W - ins * 2) / nz, WHITEC);
  pbox(vb, L, 1.7, W, 0, H + 0.85, 0, WHITEC); pbox(vb, L - 1.0, 0.3, W - 1.0, 0, H - 0.1, 0, CONC2);
  pbox(vb, 10, 0.3, 5, 0, 0.15, W / 2 + 2.5, CONC);
}
function stanSheriff(vb, R) {   // the arena: a ribbed drum, a band of glass at the concourse, the white dome
  const hd = 11, rise = 12.5, Rs = (R * R + rise * rise) / (2 * rise), th = Math.asin(R / Rs);
  vb.cyl(R - 0.6, R - 0.6, hd, 0, hd / 2, 0, WHITEC, 48);
  vb.cyl(R - 0.3, R - 0.3, 2.6, 0, 2.6, 0, GLASS2, 48, 0, 0, 0, true);
  for (let k = 0; k < 40; k++) { const a = k / 40 * 6.283; pbox(vb, 0.7, hd, 1.3, Math.sin(a) * (R - 0.2), hd / 2, Math.cos(a) * (R - 0.2), CONC, a); }
  vb.cyl(R + 0.6, R + 0.6, 0.9, 0, hd + 0.2, 0, WHITEC, 48);
  vb.geo(new THREE.SphereGeometry(Rs, 48, 6, 0, 6.2832, 0, th), M('paint', '#f4f4f1'), new THREE.Matrix4().makeTranslation(0, hd + 0.6 + rise - Rs, 0));
  for (let k = 0; k < 4; k++) { const a = k / 4 * 6.283 + 0.4; vb.push(Math.sin(a) * (R + 2.5), 0, Math.cos(a) * (R + 2.5), a); pbox(vb, 12, 0.4, 6, 0, 4.2, 0, WHITEC); for (const x of [-5.4, 5.4]) pbox(vb, 0.4, 4.2, 0.4, x, 2.1, 2.6, WHITEC); vb.pop(); }
}
function fountain(vb) {   // Varney Circle's fountain: a round basin, a pedestal and bowl, the tiki pillar with a face each way
  vb.cyl(4.3, 4.5, 0.6, 0, 0.3, 0, STONE, 28); vb.cyl(3.9, 3.9, 0.04, 0, 0.61, 0, M('glass', '#4f8ea3'), 28);
  vb.cyl(0.7, 0.9, 1.2, 0, 1.1, 0, STONE, 12); vb.cyl(1.6, 0.5, 0.55, 0, 1.95, 0, STONE, 16); vb.cyl(1.42, 1.42, 0.04, 0, 2.24, 0, M('glass', '#4f8ea3'), 16);
  const WOOD = M('wood', '#5d3b22'), D = M('paint', '#1d1a17');
  pbox(vb, 0.8, 2.6, 0.8, 0, 3.4, 0, WOOD); vb.box(1.0, 0.3, 1.0, 0, 4.85, 0, WOOD);
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; vb.push(0, 0, 0, a);
    pbox(vb, 0.7, 0.14, 0.12, 0, 4.15, 0.44, WOOD); for (const x of [-0.18, 0.18]) { pbox(vb, 0.2, 0.16, 0.06, x, 3.95, 0.43, TRIM); pbox(vb, 0.09, 0.09, 0.06, x, 3.95, 0.47, D); }
    pbox(vb, 0.16, 0.36, 0.14, 0, 3.62, 0.48, WOOD); pbox(vb, 0.5, 0.2, 0.08, 0, 3.12, 0.43, D); pbox(vb, 0.56, 0.06, 0.1, 0, 3.25, 0.45, TRIM);
    vb.pop(); }
}

// ---------- the open places: the ballpark, the field, the amphitheatre ----------
function ballparkTex() {   // Les Murakami's field, home plate 15 m up from the bottom edge, center field up; 150 m square
  const N = 1024, S = 150, k = N / S, [c, x] = canvas(N, N), X = (lat) => N / 2 + lat * k, Y = (fwd) => N - (15 + fwd) * k;
  const fence = (t) => 99 + 18 * Math.cos(2 * t), pt = (t, r) => [X(Math.sin(t) * r), Y(Math.cos(t) * r)];
  x.clearRect(0, 0, N, N);
  // the playing surface: fair territory out to the fence, the foul ground either side and behind the plate
  x.beginPath(); x.moveTo(...pt(-Math.PI / 4, 0));
  for (let i = 0; i <= 60; i++) { const t = -Math.PI / 4 + i / 60 * Math.PI / 2; x.lineTo(...pt(t, fence(t) + 0.5)); }
  x.lineTo(...pt(Math.PI / 4 + 0.16, 96)); x.lineTo(X(17), Y(-12)); x.lineTo(X(-17), Y(-12)); x.lineTo(...pt(-Math.PI / 4 - 0.16, 96)); x.closePath();
  x.fillStyle = '#3f7d3a'; x.fill(); x.save(); x.clip();
  for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'; x.beginPath(); x.moveTo(X(0), Y(0)); x.arc(X(0), Y(0), (i + 1) * 9 * k, -Math.PI, 0); x.arc(X(0), Y(0), i * 9 * k, 0, -Math.PI, true); x.fill(); }
  // the warning track
  x.beginPath(); for (let i = 0; i <= 60; i++) { const t = -Math.PI / 4 - 0.2 + i / 60 * (Math.PI / 2 + 0.4); x.lineTo(...pt(t, fence(Math.max(-Math.PI / 4, Math.min(Math.PI / 4, t))) + 1)); }
  for (let i = 60; i >= 0; i--) { const t = -Math.PI / 4 - 0.2 + i / 60 * (Math.PI / 2 + 0.4); x.lineTo(...pt(t, fence(Math.max(-Math.PI / 4, Math.min(Math.PI / 4, t))) - 4.5)); }
  x.closePath(); x.fillStyle = '#a5553a'; x.fill();
  x.restore();
  // the infield skin: the arc 29 m round the rubber, the grass diamond inside the base paths, the mound and the cutouts
  const rub = 18.4, B = 27.43, d2 = B / Math.SQRT2;
  x.fillStyle = '#a5553a'; x.beginPath(); x.moveTo(X(0), Y(0)); x.lineTo(...pt(-Math.PI / 4, 36)); x.arc(X(0), Y(rub), 29 * k, -Math.PI / 2 - 0.95, -Math.PI / 2 + 0.95); x.lineTo(...pt(Math.PI / 4, 36)); x.closePath(); x.fill();
  x.fillStyle = '#3f7d3a'; x.beginPath(); const g = 1.6; x.moveTo(X(0), Y(g * 1.6)); x.lineTo(X(d2 - g), Y(d2)); x.lineTo(X(0), Y(2 * d2 - g * 1.6)); x.lineTo(X(-d2 + g), Y(d2)); x.closePath(); x.fill();
  x.fillStyle = '#a5553a'; for (const [lx, fy, r] of [[0, rub, 2.75], [0, 0, 4.0], [d2, d2, 2.2], [-d2, d2, 2.2], [0, 2 * d2, 2.2]]) { x.beginPath(); x.arc(X(lx), Y(fy), r * k, 0, 6.283); x.fill(); }
  // chalk: the foul lines, the batter's and catcher's boxes, the bases, the plate and rubber
  x.strokeStyle = '#ffffff'; x.lineWidth = 0.12 * k; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(X(0), Y(0)); x.lineTo(...pt(s * Math.PI / 4, fence(Math.PI / 4))); x.stroke(); }
  for (const s of [-1, 1]) x.strokeRect(X(s * 1.0) - (s < 0 ? 1.2 * k : 0), Y(1.0), 1.2 * k, 1.8 * k);
  x.fillStyle = '#ffffff'; for (const [lx, fy] of [[d2, d2], [-d2, d2], [0, 2 * d2]]) x.fillRect(X(lx) - 0.2 * k, Y(fy) - 0.2 * k, 0.4 * k, 0.4 * k);
  x.fillRect(X(0) - 0.22 * k, Y(0) - 0.22 * k, 0.44 * k, 0.44 * k); x.fillRect(X(0) - 0.3 * k, Y(rub) - 0.08 * k, 0.6 * k, 0.16 * k);
  return texOf(c);
}
function fieldTex() {   // the Ching field: 110 x 49 m inside a 128 x 64 m apron, its length along the canvas
  const W = 1024, Hh = 512, k = W / 128, [c, x] = canvas(W, Hh), X = (m) => W / 2 + m * k, Y = (m) => Hh / 2 + m * k, yd = 0.9144;
  x.fillStyle = '#2f6b35'; x.fillRect(0, 0, W, Hh);
  for (let i = -10; i < 10; i++) { x.fillStyle = i % 2 ? '#3f8a44' : '#3a8240'; x.fillRect(X(i * 5 * yd), Y(-24.4), 5 * yd * k + 1, 48.8 * k); }
  x.fillStyle = UHG; for (const s of [-1, 1]) x.fillRect(X(s > 0 ? 50 * yd : -60 * yd), Y(-24.4), 10 * yd * k, 48.8 * k);
  x.strokeStyle = '#ffffff'; x.lineWidth = 0.15 * k; x.strokeRect(X(-60 * yd), Y(-24.4), 120 * yd * k, 48.8 * k);
  for (let i = -10; i <= 10; i++) { x.beginPath(); x.moveTo(X(i * 5 * yd), Y(-24.4)); x.lineTo(X(i * 5 * yd), Y(24.4)); x.stroke(); }
  x.fillStyle = '#ffffff'; for (let i = -49; i <= 49; i++) if (i % 5) for (const z of [-24.0, -6.1, 6.1, 24.0]) x.fillRect(X(i * yd) - 0.05 * k, Y(z) - 0.3 * k, 0.1 * k, 0.6 * k);
  x.font = `bold ${Math.round(1.8 * k)}px system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 1; i <= 9; i++) { const n = 50 - Math.abs(i - 5) * 10, mx = X((i - 5) * 10 * yd); x.save(); x.translate(mx, Y(16)); x.fillText(String(n), 0, 0); x.restore(); x.save(); x.translate(mx, Y(-16)); x.rotate(Math.PI); x.fillText(String(n), 0, 0); x.restore(); }
  x.font = `bold ${Math.round(5.4 * k)}px system-ui, sans-serif`;
  for (const s of [-1, 1]) { x.save(); x.translate(X(s * 55 * yd), Y(0)); x.rotate(s * Math.PI / 2); x.fillText('HAWAIʻI', 0, 0); x.restore(); }
  return texOf(c);
}

// ---------- the campus ----------
export class UH {
  constructor(world) {
    this.w = world; this.group = new THREE.Group(); this.group.name = 'uh'; this.L = null; this.far = null; this.near = null;
    this.solids = []; this.t = 0;
    fetch('data/uh.json').then((r) => r.json()).then((L) => { this.L = L; this.prep(); }).catch((e) => console.warn('uh', e));
  }
  prep() {
    const L = this.L, B = L.b, xs = [], zs = [];
    for (const k in B) for (const [x, z] of B[k].pts) { xs.push(x); zs.push(z); }
    L.center = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
    const q = ['gartley', 'dean', 'george', 'crawford'].map((k) => B[k]); L.quad = [q.reduce((s, o) => s + o.x, 0) / 4, q.reduce((s, o) => s + o.z, 0) / 4];
    // the ballpark: home plate, the line to center field and its right hand
    const a = L.murakami.brg * Math.PI / 180; L.murakami.f = [Math.sin(a), -Math.cos(a)];
    const c = L.ching.brg * Math.PI / 180; L.ching.u = [Math.sin(c), -Math.cos(c)];
    const s = B.ssc, P = s.pts; s.cx = P.reduce((t, p) => t + p[0], 0) / P.length; s.cz = P.reduce((t, p) => t + p[1], 0) / P.length; s.R = P.reduce((t, p) => t + Math.hypot(p[0] - s.cx, p[1] - s.cz), 0) / P.length;
  }
  h(x, z) { return this.w.heights.h(x, z); }
  base(pts) { let m = 1e9; for (const [x, z] of pts) m = Math.min(m, this.h(x, z)); return m - 0.25; }
  solid(x, z, ry, hw, hd, y0, top) { this.solids.push({ x, z, c: Math.cos(ry), s: Math.sin(ry), hw, hd, y0, top: y0 + top }); }
  // far off: the campus's massing, so the skyline keeps it (buildings.js leaves these footprints to this module)
  buildFar() {
    const L = this.L, vb = new VB(), g = new THREE.Group(); g.name = 'uh-far';
    const HT = { hawaii: [15.5, CREAM], gartley: [14, CREAM], dean: [10, CREAM], george: [10.5, CREAM], crawford: [13.4, CREAM], miller: [11, CREAM], hamilton: [23.4, CONC], sinclair: [17.6, CONC], bachman: [9.6, WHITEC], campus: [14.2, CONC], kennedy: [12, WHITEC], jefferson: [17, WHITEC] };
    for (const k in HT) { const b = L.b[k], y = this.base(b.pts); vb.push(b.x, y, b.z, 0, 1, false); prism(vb, b.pts.map(([x, z]) => [x - b.x, z - b.z]), 0, HT[k][0], HT[k][1]); vb.pop(); }
    { const s = L.b.ssc, y = this.base(s.pts); vb.push(s.cx, y, s.cz, 0, 1, false); vb.cyl(s.R, s.R, 11, 0, 5.5, 0, WHITEC, 24); vb.ball(s.R * 1.05, 0, 11, 0, WHITEC, 1, 0.24, 1, 24, 4); vb.pop(); }
    g.add(new THREE.Mesh(vb.build(), PROP_MAT)); return g;
  }
  // the campus close by, in three pieces half a second apart (each its own mesh, so a piece out of view isn't drawn): the
  // old campus round Varney Circle and the Quad; the middle (the libraries, the Campus Center, Pei's pair, the garden,
  // McCarthy Mall); the arena, the fields and the amphitheatre down by Dole Street. (Built in one go it was a 300 ms stall.)
  buildNear() { const g = new THREE.Group(); g.name = 'uh-near'; for (const p of this.nearParts()) g.add(p); return g; }
  *nearParts() {
    const L = this.L, B = L.b, H = (x, z) => this.h(x, z);
    let vb = new VB(), objs = [];
    let sd = 1912; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const put = (b, th, fn) => { const y = this.base(b.pts); vb.push(b.x, y, b.z, th, 1, true); const out = fn(y); vb.pop(); return out; };
    const part = (name) => {
      const g = new THREE.Group(); g.name = name; g.add(new THREE.Mesh(vb.build(), PROP_MAT)); for (const o of objs) g.add(o);
      shadowize(g); g.traverse((m) => { if (m.userData.noShadow || (m.material && m.material.map && m.material.map.isCanvasTexture)) m.castShadow = false; });
      vb = new VB(); objs = []; return g;
    };
    const quad = L.quad, V = L.varney;
    // Hawaiʻi Hall, facing Varney Circle; Miller Hall too
    put(B.hawaii, faceTo(B.hawaii, V.x, V.z), () => hawaiiHall(vb, B.hawaii.L, B.hawaii.W));
    put(B.miller, faceTo(B.miller, V.x, V.z), () => millerHall(vb, B.miller.L, B.miller.W));
    // the Old Quad: Dean and Gartley along its south side, George and Crawford the north, each hall facing across the lawn
    put(B.gartley, faceTo(B.gartley, B.gartley.x, quad[1]), () => gartleyHall(vb, B.gartley.L, B.gartley.W));   // (the lawn runs east-west: the halls face across it)
    for (const [k, fl, fh, extra] of [['dean', 2, 4.0, null], ['crawford', 3, 3.9, null], ['george', 2, 4.2, 'george']]) {
      const b = B[k], th = face4(b, b.x, quad[1])[0], P = toLocal(b, th, b.pts), f0 = frontEdge(edgesOf(P));
      put(b, th, () => {
        const { E } = footBuilding(vb, P, { base: 0.8, floors: fl, fh, wall: CREAM, trim: TRIM, belt: true, win: WIN, cornice: true, dentils: false, parapet: 0.9,
          skip: f0 ? (e, t) => e.ax === f0.ax && e.az === f0.az && Math.abs(t - 0.5) < 2.6 / e.len : null });
        const fe = frontEdge(E); if (!fe) return;
        const [ex, ez] = onEdge(fe, 0.5, 0), ry = Math.atan2(fe.nx, fe.nz);
        vb.push(ex, 0, ez, ry);
        if (extra === 'george') {   // the segmental-arched entrance, the second-storey lanai along the front
          const s = new THREE.Shape(); s.moveTo(-2.4, 0); s.lineTo(-2.4, 3.3); s.quadraticCurveTo(0, 4.6, 2.4, 3.3); s.lineTo(2.4, 0); s.lineTo(1.7, 0); s.lineTo(1.7, 3.1); s.quadraticCurveTo(0, 4.0, -1.7, 3.1); s.lineTo(-1.7, 0); s.closePath();
          const ag = new THREE.ExtrudeGeometry(s, { depth: 0.7, bevelEnabled: false }); vb.geo(ag, TRIM, new THREE.Matrix4().makeTranslation(0, 0.8, -0.05));
          const o = new THREE.Shape(); o.moveTo(-1.7, 0); o.lineTo(-1.7, 3.1); o.quadraticCurveTo(0, 4.0, 1.7, 3.1); o.lineTo(1.7, 0); o.closePath();
          vb.geo(new THREE.ExtrudeGeometry(o, { depth: 0.1, bevelEnabled: false }), M('paint', '#3b2c22'), new THREE.Matrix4().makeTranslation(0, 0.8, 0.02));
          const lw = fe.len * 0.7, n = Math.max(4, Math.round(lw / 2.6));
          pbox(vb, lw, 3.6, 0.1, 0, 0.8 + fh + 1.9, 0.08, M('paint', '#6a5f52'));
          for (let i = 0; i <= n; i++) column(vb, -lw / 2 + i * lw / n, 1.6, 0.8 + fh + 0.2, fh - 1.3, 0.22, 'doric', TRIM);
          pbox(vb, lw + 0.8, 0.25, 2.2, 0, 0.8 + fh + 0.05, 1.1, TRIM); pbox(vb, lw + 0.8, 0.55, 2.2, 0, 0.8 + 2 * fh - 0.3, 1.1, TRIM);
          pbox(vb, lw, 0.1, 0.12, 0, 0.8 + fh + 1.05, 1.75, TRIM); for (let i = 0; i < n * 4; i++) pbox(vb, 0.07, 0.8, 0.07, -lw / 2 + (i + 0.5) * lw / (n * 4), 0.8 + fh + 0.6, 1.75, TRIM);
          for (let k2 = 0; k2 < 4; k2++) pbox(vb, 7 - k2 * 0.3, 0.2, 0.45, 0, 0.1 + k2 * 0.2, 1.9 - k2 * 0.45, STONE);
        } else {   // a plain portal: a door under a cornice, steps
          pbox(vb, 2.2, 3.0, 0.14, 0, 2.3, 0.07, DOOR); pbox(vb, 3.6, 0.45, 0.5, 0, 4.1, 0.25, TRIM); for (const x of [-1.5, 1.5]) pbox(vb, 0.4, 3.3, 0.3, x, 2.45, 0.15, TRIM);
          for (let k2 = 0; k2 < 4; k2++) pbox(vb, 5 - k2 * 0.3, 0.2, 0.45, 0, 0.1 + k2 * 0.2, 1.7 - k2 * 0.45, STONE);
        }
        vb.pop();
      });
    }
    // Varney Circle's fountain
    { const y = H(V.x, V.z) - 0.1; vb.push(V.x, y, V.z, 0); fountain(vb); vb.pop(); this.solid(V.x, V.z, 0, 4.3, 4.3, y, 0.6); }
    // the sign at University Avenue and Dole Street: a lava-rock wall, the name on a plaque
    { const S = L.sign, ry = Math.atan2(S.face[0] - S.at[0], S.face[1] - S.at[1]), x = S.at[0] - Math.sin(ry) * 4, z = S.at[1] - Math.cos(ry) * 4, y = H(x, z);
      vb.push(x, y, z, ry); pbox(vb, 9.5, 1.5, 0.9, 0, 0.75, 0, LAVA); for (let k = 0; k < 14; k++) { vb.ball(0.3 + r() * 0.1, -4.4 + k * 0.68, 0.12, 0.5, LAVA, 1.2, 0.6, 0.6, 5, 3); vb.ball(0.3 + r() * 0.12, -4.4 + k * 0.68, 0.3 + r() * 0.9, -0.45, LAVA, 1.2, 0.8, 0.6, 5, 3); } pbox(vb, 9.8, 0.16, 1.1, 0, 1.56, 0, M('stone', '#8a857c')); pbox(vb, 8.7, 1.2, 0.08, 0, 0.84, 0.47, M('stone', '#6d6962')); vb.pop();
      const tex = signTexture(['University of Hawaiʻi at Manoa'], { bg: '#2e2d2a', fg: '#efe7d2', border: '#8a857c', w: 1024, h: 128, font: 'bold 64px Georgia, serif' });
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 1.05), new THREE.MeshLambertMaterial({ map: tex })); pl.position.set(x + Math.sin(ry) * 0.52, y + 0.84, z + Math.cos(ry) * 0.52); pl.rotation.y = ry; pl.userData.disposeTex = tex; objs.push(pl);
      this.solid(x, z, ry + Math.PI / 2, 0.5, 4.8, y, 1.6);
      for (let k = 0; k < 6; k++) { const a = ry + Math.PI / 2, ox = (k - 2.5) * 1.6; vb.push(x + Math.sin(a) * ox - Math.sin(ry) * 1.2, y, z + Math.cos(a) * ox - Math.cos(ry) * 1.2, r() * 6.28); bush(vb, 0.7 + r() * 0.3, k % 2 ? '#3f7a33' : '#5b8f3e', k % 3 ? null : '#f0c419'); vb.pop(); } }
    yield part('uh-old');
    // the libraries, Bachman Hall, the Campus Center: on their own footprints
    const foot = (k, o, face) => { const b = B[k], th = face ? faceTo(b, face[0], face[1]) : b.ry + Math.PI / 2, P = toLocal(b, th, b.pts); return put(b, th, () => footBuilding(vb, P, o)); };
    foot('hamilton', { base: 1.2, floors: 5, fh: 4.2, wall: M('glass', '#36444e'), roof: CONC2, trim: CONC, fins: { gap: 1.7, d: 1.0, col: M('concrete', '#d3cdc0') }, parapet: 0.8 });
    { const b = B.hamilton, y = this.base(b.pts), [px, pz] = b.pts.reduce((a, q) => [a[0] + q[0] / b.pts.length, a[1] + q[1] / b.pts.length], [0, 0]); vb.push(px, y, pz, b.ry); pbox(vb, 14, 3.2, 9, 0, 22.2 + 1.6, 0, CONC2); pbox(vb, 6, 2.2, 5, 9, 22.2 + 1.1, 3, CONC2); vb.pop(); }
    foot('sinclair', { base: 1.4, floors: 4, fh: 3.9, wall: BRICK, trim: CONC, plinth: M('stone', '#d4c29b'), band: { h: 0.52, glass: GLASS, mull: CONC, spandrel: CONC, min: 14 }, eave: 0.6, eaveCol: CONC, parapet: 0.6 });
    foot('bachman', { base: 0.6, floors: 2, fh: 3.9, wall: M('paint', '#f1ede2'), trim: M('wood', '#5e4630'), band: { h: 0.46, glass: GLASS2, mull: M('wood', '#5e4630'), min: 5 }, eave: 1.6, eaveCol: TRIM, roof: M('concrete', '#8f8a82') });
    foot('campus', { base: 0.6, floors: 3, fh: 4.4, wall: CONC, trim: CONC2, band: { h: 0.5, glass: GLASS2, mull: CONC2, min: 6 }, eave: 1.3, eaveCol: WHITEC, parapet: 0.5 }, [V.x, V.z]);
    // Pei's pair across East-West Road
    { const [th, w, d] = face4(B.kennedy, B.jefferson.x, B.jefferson.z); put(B.kennedy, th, () => kennedyTheatre(vb, w, d)); }
    put(B.jefferson, faceTo(B.jefferson, B.kennedy.x, B.kennedy.z), () => jeffersonHall(vb, B.jefferson.L, B.jefferson.W));
    this.garden(vb, objs, r);
    // McCarthy Mall: the paved way, lamps both sides, benches
    objs.push(ribbon(H, L.mall, 7, '#bdb4a2'));
    { let acc = 0; for (let i = 0; i + 1 < L.mall.length; i++) {
      const [ax, az] = L.mall[i], [bx, bz] = L.mall[i + 1], len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
      for (let d = (22 - acc % 22) % 22; d < len; d += 22) for (const s of [-1, 1]) {
        const x = ax + ux * d - uz * s * 4.6, z = az + uz * d + ux * s * 4.6, y = H(x, z);
        vb.cyl(0.07, 0.1, 4.2, x, y + 2.1, z, M('metal', '#2f3a3a'), 6); vb.box(0.42, 0.55, 0.42, x, y + 4.45, z, M('glass', '#f3ecd2')); vb.cone(0.34, 0.3, x, y + 4.88, z, M('metal', '#2f3a3a'), 4);
        if ((Math.round((acc + d) / 22) + (s > 0 ? 1 : 0)) % 2) { const bx2 = x + ux * 5, bz2 = z + uz * 5, by = H(bx2, bz2); vb.push(bx2, by, bz2, 0); pbox(vb, 1.8, 0.06, 0.45, 0, 0.45, 0, M('wood', '#8a6440'), Math.atan2(-uz, ux)); pbox(vb, 1.8, 0.4, 0.06, -s * uz * 0.2, 0.7, s * ux * 0.2, M('wood', '#8a6440'), Math.atan2(-uz, ux)); for (const q of [-0.8, 0.8]) pbox(vb, 0.08, 0.45, 0.4, q * ux, 0.22, q * uz, M('metal', '#2f3a3a'), Math.atan2(-uz, ux)); vb.pop(); }
      }
      acc += len;
    } }
    yield part('uh-middle');
    // the Stan Sheriff Center, Les Murakami Stadium, the Ching field, Andrews Amphitheater
    { const s = B.ssc, y = this.base(s.pts); vb.push(s.cx, y, s.cz, 0); stanSheriff(vb, s.R); vb.pop(); }
    this.ballpark(vb, objs, r);
    this.field(vb, objs, r);
    this.amphitheatre(vb, r);
    yield part('uh-sports');
  }
  // the Japanese Garden behind Jefferson Hall: the koi stream down its length, stepping stones, the stone pagoda, the
  // teahouse, stone lanterns, clipped shrubs
  garden(vb, objs, r) {
    const P = this.L.garden, H = (x, z) => this.h(x, z), xs = P.map((p) => p[0]), zs = P.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), mx = (x0 + x1) / 2;
    const path = []; for (let i = 0; i <= 24; i++) { const z = z0 + 4 + (z1 - z0 - 8) * i / 24, x = mx - 6 + Math.sin(i * 0.7) * 6 + Math.sin(i * 0.23) * 3; if (pipL(P, x, z)) path.push([x, z]); }
    if (path.length > 2) {
      objs.push(ribbon(H, path, 2.6, '#3e7f8c', 0.07));
      for (let i = 0; i < path.length; i++) for (const s of [-1, 1]) { const [x, z] = path[i], [qx, qz] = path[Math.min(path.length - 1, i + 1)], [px, pz] = path[Math.max(0, i - 1)], L = Math.hypot(qx - px, qz - pz) || 1, nx = -(qz - pz) / L, nz = (qx - px) / L; const bx = x + nx * s * 1.5, bz = z + nz * s * 1.5; vb.ball(0.32 + r() * 0.25, bx, H(bx, bz) + 0.12, bz, LAVA, 1.3, 0.7, 1.1, 6, 4); }
      for (let i = 2; i < path.length - 1; i += 3) { const [x, z] = path[i]; vb.ball(0.16, x + (r() - 0.5), H(x, z) + 0.06, z + (r() - 0.5), M('paint', r() < 0.5 ? '#f07a2a' : '#f4f1ea'), 2.2, 0.5, 1, 6, 3); }   // koi
      { const [x, z] = path[Math.floor(path.length / 2)]; for (let k = -2; k <= 2; k++) vb.cyl(0.45, 0.5, 0.18, x + k * 0.9, H(x + k * 0.9, z) + 0.1, z + (k % 2) * 0.3, M('stone', '#9d9890'), 8); }
    }
    const spot = (fx, fz) => [x0 + (x1 - x0) * fx, z0 + (z1 - z0) * fz];
    { const [x, z] = spot(0.78, 0.32), y = H(x, z); vb.push(x, y, z, 0.3);   // the stone pagoda
      pbox(vb, 1.4, 0.5, 1.4, 0, 0.25, 0, M('stone', '#8f8b84')); let yy = 0.5; for (let k = 0; k < 5; k++) { const s = 1.25 - k * 0.12; pbox(vb, s * 0.6, 0.45, s * 0.6, 0, yy + 0.22, 0, M('stone', '#9a958d')); vb.cyl(0.05, s * 0.95, 0.25, 0, yy + 0.57, 0, M('stone', '#7e7a73'), 4, 0, 0, Math.PI / 4); yy += 0.7; } vb.cyl(0.05, 0.12, 0.9, 0, yy + 0.4, 0, M('stone', '#7e7a73'), 6); vb.pop(); this.solid(x, z, 0.3, 0.8, 0.8, y, 4); }
    { const [x, z] = spot(0.35, 0.72), y = H(x, z); vb.push(x, y, z, 0.15);   // the teahouse: on a low platform, shōji walls, a dark hipped roof, a veranda
      pbox(vb, 7.2, 0.5, 6.2, 0, 0.25, 0, M('stone', '#a49e94')); pbox(vb, 6, 2.4, 5, 0, 1.7, 0, M('wood', '#b9925f'));
      for (const s of [-1, 1]) for (let k = 0; k < 6; k++) pbox(vb, 0.85, 1.7, 0.06, -2.5 + k, 1.55, s * 2.53, M('paint', '#f2ede1'));
      vb.geo(hipRoof(6, 5, 1.9, 1.0), M('board', '#4a4845'), new THREE.Matrix4().makeTranslation(0, 2.9, 0)); pbox(vb, 6.6, 0.12, 1.4, 0, 0.62, 3.2, M('wood', '#8a6a44')); vb.pop(); this.solid(x, z, 0.15, 3.6, 3.1, y, 3.5); }
    for (const [fx, fz] of [[0.2, 0.2], [0.68, 0.6], [0.25, 0.48]]) { const [x, z] = spot(fx, fz), y = H(x, z); vb.push(x, y, z, r() * 6.28);   // stone lanterns
      pbox(vb, 0.6, 0.25, 0.6, 0, 0.12, 0, M('stone', '#8f8b84')); vb.cyl(0.13, 0.16, 0.8, 0, 0.65, 0, M('stone', '#9a958d'), 6); pbox(vb, 0.55, 0.45, 0.55, 0, 1.28, 0, M('stone', '#9a958d')); pbox(vb, 0.22, 0.2, 0.6, 0, 1.3, 0, M('paint', '#2a2826')); vb.cyl(0.05, 0.6, 0.32, 0, 1.66, 0, M('stone', '#7e7a73'), 6); vb.pop(); }
    for (let k = 0, n = 0; k < 200 && n < 16; k++) { const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0); if (!pipL(P, x, z) || path.some(([px, pz]) => Math.hypot(px - x, pz - z) < 3)) continue; vb.push(x, H(x, z), z, r() * 6.28); bush(vb, 0.8 + r() * 0.6, r() < 0.5 ? '#2f5d2a' : '#3d6e32', null, () => r()); vb.pop(); n++; }
  }
  // Les Murakami Stadium: the field, the grandstand wrapped round home plate under its sawtooth roof, the outfield wall,
  // the foul poles, the scoreboard, the light towers
  ballpark(vb, objs, r) {
    const BP = this.L.murakami, [hx, hz] = BP.home, [fx, fz] = BP.f, H = (x, z) => this.h(x, z);
    const at = (t, d) => [hx + (fx * Math.cos(t) + fz * Math.sin(t)) * d, hz + (fz * Math.cos(t) - fx * Math.sin(t)) * d];   // t: the angle off the line to center field
    objs.push(drape(H, hx + fx * 60, hz + fz * 60, fx, fz, 150, 150, ballparkTex(), 0.1, true));
    const y0 = H(hx, hz) - 0.2, SEAT = M('paint', '#3b6f4b'), DK = M('paint', '#25523a'), FENCE = M('canvas', '#1f4d36');
    // the stands: rows climbing away from the plate from 22 m out, between 22° past each base line
    const a0 = Math.PI * 0.78, a1 = Math.PI * 1.22, rows = 16, rin = 22, dep = 0.85, rise = 0.45, seg = 22;
    vb.push(hx, y0, hz, 0);
    const f0 = Math.atan2(fz, fx), T = (t) => f0 - t;   // the world angle (x-z) of the direction t off the center-field line
    for (let j = 0; j < seg; j++) {
      const ta = a0 + (a1 - a0) * j / seg, tb = a0 + (a1 - a0) * (j + 1) / seg, span = [T(tb), T(ta)];
      for (let k = 0; k < rows; k += 2) sector(vb, rin + k * dep, rin + rows * dep + 1.2, span[0], span[1], 0.6, 0.9 + (k + 1) * rise, k % 4 ? SEAT : DK, 3);
      sector(vb, rin + rows * dep + 1.2, rin + rows * dep + 2.2, span[0], span[1], 0, 0.9 + rows * rise + 3.0, CONC2, 3);
    }
    sector(vb, rin - 1.4, rin, T(a1), T(a0), 0, 1.4, M('concrete', '#8d8a83'), 24);
    // the sawtooth roof: folded plates round the arc, dark green, on columns at the back and along the front
    const rr0 = rin + 2.5, rr1 = rin + rows * dep + 2.6, ytop = 0.9 + rows * rise + 7.0, n = 24, pos = [];
    for (let j = 0; j < n; j++) {
      const ta = T(a0 + (a1 - a0) * j / n), tb = T(a0 + (a1 - a0) * (j + 1) / n), ya = ytop + (j % 2 ? 0 : 1.6), yb = ytop + (j % 2 ? 1.6 : 0);
      const q = [[Math.cos(ta) * rr0, ya - 0.8, Math.sin(ta) * rr0], [Math.cos(ta) * rr1, ya, Math.sin(ta) * rr1], [Math.cos(tb) * rr1, yb, Math.sin(tb) * rr1], [Math.cos(tb) * rr0, yb - 0.8, Math.sin(tb) * rr0]];
      for (const i of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) pos.push(...q[i]);
      if (j % 2 === 0) { const rr = rr1 - 0.3; vb.cyl(0.3, 0.35, ya, Math.cos(ta) * rr, ya / 2, Math.sin(ta) * rr, METAL, 6); vb.rod([Math.cos(ta) * rr, ya - 0.2, Math.sin(ta) * rr], [Math.cos(ta) * (rr0 + 3), ya - 0.75, Math.sin(ta) * (rr0 + 3)], 0.12, METAL, 4); }   // cantilevered from the back
    }
    { const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.computeVertexNormals(); vb.geo(rg, DK); }
    vb.pop();
    // the outfield wall, the foul poles, the scoreboard, the light towers
    const fence = (t) => 99 + 18 * Math.cos(2 * t);
    for (let i = 0; i < 30; i++) {
      const ta = -Math.PI / 4 + i / 30 * Math.PI / 2, tb = ta + Math.PI / 60, [ax, az] = at(ta, fence(ta) + 0.6), [bx, bz] = at(tb, fence(tb) + 0.6), len = Math.hypot(bx - ax, bz - az), y = Math.min(H(ax, az), H(bx, bz));
      pbox(vb, len + 0.05, 2.6, 0.35, (ax + bx) / 2, y + 1.3, (az + bz) / 2, FENCE, Math.atan2(-(bz - az), bx - ax)); pbox(vb, len + 0.05, 0.12, 0.45, (ax + bx) / 2, y + 2.62, (az + bz) / 2, M('paint', '#f2c230'), Math.atan2(-(bz - az), bx - ax));
      this.solid((ax + bx) / 2, (az + bz) / 2, Math.atan2(bx - ax, bz - az), 0.25, len / 2, y, 2.7);
    }
    for (const s of [-1, 1]) { const [x, z] = at(s * Math.PI / 4, fence(Math.PI / 4) + 0.8), y = H(x, z); vb.cyl(0.18, 0.22, 16, x, y + 8, z, M('paint', '#f2c230'), 8); }
    { const [x, z] = at(0, 128), y = H(x, z), ry = Math.atan2(-fx, -fz); vb.push(x, y, z, ry); for (const q of [-5, 5]) pbox(vb, 0.6, 8, 0.6, q, 4, 0, METAL); pbox(vb, 15, 6, 1.0, 0, 9.5, 0, M('paint', '#1b2a24')); for (let k = 0; k < 9; k++) pbox(vb, 1.2, 0.8, 0.1, -6 + k * 1.5, 10.6, 0.52, M('glass', '#d6e3c9')); pbox(vb, 13, 2.2, 0.1, 0, 8.4, 0.52, M('glass', '#203b2e')); vb.pop(); this.solid(x, z, ry, 7.5, 0.5, y, 12.5); }
    for (const [t, d] of [[Math.PI * 0.62, 50], [-Math.PI * 0.62, 50], [Math.PI * 0.3, 108], [-Math.PI * 0.3, 108], [Math.PI * 0.12, 126], [-Math.PI * 0.12, 126]]) {
      const [x, z] = at(t, d), y = H(x, z), ry = Math.atan2(hx + fx * 50 - x, hz + fz * 50 - z); vb.cyl(0.35, 0.5, 30, x, y + 15, z, METAL, 8); vb.push(x, y + 30, z, ry); pbox(vb, 5.5, 3.2, 0.5, 0, 0, 0, METAL); for (let k = 0; k < 12; k++) pbox(vb, 0.7, 0.6, 0.12, -2.2 + (k % 6) * 0.88, (k < 6 ? 0.7 : -0.7), 0.3, M('glass', '#fff6d8')); vb.pop(); this.solid(x, z, 0, 0.6, 0.6, y, 30); }
    // dugouts along the lines
    for (const s of [-1, 1]) { const [x, z] = at(s * Math.PI * 0.32, 24), y = H(x, z), ry = Math.atan2(hx + fx * 18 - x, hz + fz * 18 - z); vb.push(x, y, z, ry); pbox(vb, 14, 1.2, 0.3, 0, 0.6, 1.6, CONC2); pbox(vb, 14.6, 0.3, 3.6, 0, 2.5, 0, DK); pbox(vb, 14, 2.4, 0.3, 0, 1.2, -1.7, CONC2); vb.pop(); }
    // the stands as colliders: the arc in pieces
    for (let j = 0; j < 8; j++) { const t = a0 + (a1 - a0) * (j + 0.5) / 8, [x, z] = at(t, rin + rows * dep / 2 + 1), ry = Math.atan2(x - hx, z - hz); this.solid(x, z, ry, (rin + 8) * (a1 - a0) / 16, rows * dep / 2 + 1.5, y0, 0.9 + rows * rise + 2); }
  }
  // the Ching field: the turf, the stands both sides (the bigger one with its press box, on the side of the complex's
  // building), light towers at the corners
  field(vb, objs, r) {
    const C = this.L.ching, [cx, cz] = C.c, [ux, uz] = C.u, H = (x, z) => this.h(x, z), b = this.L.b.ching;
    objs.push(drape(H, cx, cz, -uz, ux, 128, 64, fieldTex(), 0.1));   // (the canvas runs along u: its top is the field's side)
    const ny = -(b.x - cx) * uz + (b.z - cz) * ux > 0 ? 1 : -1;       // which side the complex's building stands
    const ALU = M('metal', '#b8bec5'), RISE = M('metal', '#8c939a');
    for (const side of [1, -1]) {
      const big = side === ny, rows = big ? 22 : 12, len = big ? 84 : 72, ry = Math.atan2(-uz, ux), nx = -uz * side, nz = ux * side;
      const sx = cx + nx * 28, sz = cz + nz * 28, y = H(sx, sz) - 0.1;
      vb.push(sx, y, sz, ry + (side > 0 ? Math.PI : 0));
      for (let k = 0; k < rows; k++) { pbox(vb, len, 0.06, 0.55, 0, 0.45 + k * 0.42, 0.4 + k * 0.82, ALU); pbox(vb, len, 0.42, 0.05, 0, 0.21 + k * 0.42, 0.12 + k * 0.82, RISE); }
      pbox(vb, len, 0.42 * rows + 0.4, 0.3, 0, (0.42 * rows + 0.4) / 2, rows * 0.82 + 0.3, RISE);
      for (const q of [-len / 2, -len / 6, len / 6, len / 2]) pbox(vb, 1.4, 0.42 * rows, rows * 0.82, q, 0.21 * rows, rows * 0.41, M('metal', '#9ba2a9'));
      if (big) { pbox(vb, 30, 4.2, 4.5, 0, 0.42 * rows + 2.4, rows * 0.82 - 1.6, M('paint', '#e9e6de')); pbox(vb, 28, 1.6, 0.1, 0, 0.42 * rows + 2.8, rows * 0.82 - 3.9, GLASS); pbox(vb, 31, 0.4, 5.2, 0, 0.42 * rows + 4.6, rows * 0.82 - 1.6, M('paint', UHG)); }
      vb.pop();
      this.solid(sx - nx * (rows * 0.41 - 0.4) * -1, sz - nz * (rows * 0.41 - 0.4) * -1, ry, len / 2, rows * 0.41 + 0.4, y, 0.42 * rows + 0.5);
    }
    for (const [a, s] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const x = cx + ux * a * 62 - uz * s * 34, z = cz + uz * a * 62 + ux * s * 34, y = H(x, z); vb.cyl(0.3, 0.45, 26, x, y + 13, z, METAL, 8); vb.push(x, y + 26, z, Math.atan2(cx - x, cz - z)); pbox(vb, 4.5, 2.6, 0.45, 0, 0, 0, METAL); for (let k = 0; k < 8; k++) pbox(vb, 0.8, 0.7, 0.12, -1.6 + (k % 4) * 1.07, k < 4 ? 0.55 : -0.55, 0.28, M('glass', '#fff6d8')); vb.pop(); this.solid(x, z, 0, 0.5, 0.5, y, 26); }
  }
  // Andrews Amphitheater: tiers in a horseshoe round the orchestra lawn, the stage at its north end
  amphitheatre(vb, r) {
    const A = this.L.andrews, [cx, cz] = A.c, [sx, sz] = A.stage, H = (x, z) => this.h(x, z), y0 = H(cx, cz) - 0.15, back = Math.atan2(cz - sz, cx - sx);   // the direction from the stage through the bowl
    const span = 1.85, n = 9, dr = (A.r1 - A.r0) / n, rise = 0.42, SEATC = M('concrete', '#c2bcae');
    vb.push(cx, y0, cz, 0);
    for (let k = 0; k < n; k++) sector(vb, A.r0 + k * dr, A.r1, back - span, back + span, 0, (k + 1) * rise + 0.1, k % 2 ? SEATC : M('concrete', '#b3ad9f'), 28);
    sector(vb, A.r1, A.r1 + 1.0, back - span, back + span, 0, n * rise + 1.3, M('concrete', '#a7a194'), 28);
    vb.pop();
    // the stage: a raised platform, the backdrop wall and its wings
    const ry = Math.atan2(cx - sx, cz - sz), y = H(sx, sz) - 0.1; vb.push(sx, y, sz, ry);
    pbox(vb, 18, 1.3, 9, 0, 0.65, 0, M('concrete', '#bcb6a8')); for (let k = 0; k < 3; k++) pbox(vb, 6 - k * 0.4, 0.22, 0.6, 0, 0.11 + k * 0.4, 4.8 - k * 0.3, M('concrete', '#bcb6a8'));
    pbox(vb, 20, 5.5, 0.8, 0, 2.75, -4.6, CREAM); pbox(vb, 21, 0.45, 1.4, 0, 5.6, -4.5, TRIM); for (const s of [-1, 1]) { pbox(vb, 0.8, 4.2, 6, s * 10.2, 2.1, -1.6, CREAM); pbox(vb, 1.2, 0.35, 6.4, s * 10.2, 4.3, -1.6, TRIM); }
    vb.pop();
    this.solid(sx, sz, ry, 9.2, 4.8, y, 1.3); this.solid(sx - Math.sin(ry) * 4.6, sz - Math.cos(ry) * 4.6, ry, 10, 0.5, y, 5.6);
    // the back wall as colliders, in pieces round the horseshoe (the tiers are steps to wander)
    for (let j = 0; j < 16; j++) { const a = back - span + (j + 0.5) * span / 8, rm = A.r1 + 0.5, x = cx + Math.cos(a) * rm, z = cz + Math.sin(a) * rm; this.solid(x, z, Math.atan2(Math.cos(a), Math.sin(a)), rm * span / 16, 0.6, y0, n * rise + 1.3); }
  }
  update(dt, focus) {
    if (!this.L) return;
    const [cx, cz] = this.L.center, d = Math.hypot(cx - focus.x, cz - focus.z), k = this.w.regionAt(cx, cz, 3000);
    if (!k || !this.w.regions[k]) return;
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.5;
    if (!this.far && d < LOD) { this.far = this.buildFar(); this.group.add(this.far); }
    else if (this.far && d > LOD * 1.15) this.drop('far');
    if (!this.near && d < NEAR && this.w.bldReady && this.w.bldReady.has(k)) { this.near = new THREE.Group(); this.near.name = 'uh-near'; this.group.add(this.near); this.parts = this.nearParts(); }
    else if (this.near && d > FAR) this.drop('near');
    if (this.parts) { const n = this.parts.next(); if (n.done) this.parts = null; else this.near.add(n.value); }
    if (this.far) this.far.visible = !(this.near && !this.parts);   // (the plain massing stays till the last piece is in)
  }
  drop(which) {
    const g = this[which]; if (!g) return; this.group.remove(g);
    g.traverse((m) => { if (m.userData.disposeTex) m.userData.disposeTex.dispose(); if (m.material && m.material !== PROP_MAT) for (const x of [].concat(m.material)) if (x !== PROP_MAT) x.dispose(); if (m.geometry) m.geometry.dispose(); });
    this[which] = null; if (which === 'near') { this.solids = []; this.parts = null; }
  }
  // trees and street furniture keep off the fields, the stands, the amphitheatre, the fountain and the mall
  blocks(x, z) {
    const L = this.L; if (!L || !L.center) return false;
    const [cx, cz] = L.center; if (Math.abs(cx - x) > 700 || Math.abs(cz - z) > 700) return false;
    const BP = L.murakami, [hx, hz] = BP.home, dx = x - hx, dz = z - hz, dd = Math.hypot(dx, dz);
    if (dd < 135) { const t = Math.atan2(dx * BP.f[1] - dz * BP.f[0], dx * BP.f[0] + dz * BP.f[1]); if (Math.abs(t) < Math.PI / 4 + 0.25 || dd < 48) return true; }
    const C = L.ching, ex = x - C.c[0], ez = z - C.c[1], u = ex * C.u[0] + ez * C.u[1], v = -ex * C.u[1] + ez * C.u[0]; if (Math.abs(u) < 66 && Math.abs(v) < 52) return true;
    const A = L.andrews; if (Math.hypot(x - A.c[0], z - A.c[1]) < A.r1 + 2 || Math.hypot(x - A.stage[0], z - A.stage[1]) < 13) return true;
    if (Math.hypot(x - L.varney.x, z - L.varney.z) < 6) return true;
    const M2 = L.mall; for (let i = 0; i + 1 < M2.length; i++) { const [ax, az] = M2[i], [bx, bz] = M2[i + 1], vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2)); if ((ax + vx * t - x) ** 2 + (az + vz * t - z) ** 2 < 4.2 * 4.2) return true; }
    return false;
  }
  collide(x, z, r, y) {
    if (!this.L || !this.solids.length) return null;
    const [cx, cz] = this.L.center; if (Math.abs(cx - x) > 800 || Math.abs(cz - z) > 800) return null;
    let best = null;
    for (const b of this.solids) {
      const dx = x - b.x, dz = z - b.z; if (Math.abs(dx) > b.hw + b.hd + r || Math.abs(dz) > b.hw + b.hd + r) continue;
      if (y !== undefined && (y > b.top + 0.25 || y < b.y0 - 2.5)) continue;
      const u = dx * b.c - dz * b.s, v = dx * b.s + dz * b.c, eu = u - Math.max(-b.hw, Math.min(b.hw, u)), ev = v - Math.max(-b.hd, Math.min(b.hd, v)), e2 = eu * eu + ev * ev;
      let nu, nv, depth;
      if (e2 > 1e-8) { const e = Math.sqrt(e2); if (e >= r) continue; depth = r - e; nu = eu / e; nv = ev / e; }
      else { const pu = b.hw - Math.abs(u), pv = b.hd - Math.abs(v); if (pu < pv) { nu = u < 0 ? -1 : 1; nv = 0; depth = pu + r; } else { nu = 0; nv = v < 0 ? -1 : 1; depth = pv + r; } }
      if (!best || depth > best.depth) best = { nx: nu * b.c + nv * b.s, nz: -nu * b.s + nv * b.c, depth, top: b.top };
    }
    return best;
  }
  // students: walking McCarthy Mall and the Old Quad's lawn, round Varney Circle; knots of them by the Campus Center,
  // Hamilton's doors and the fountain. School hours bring them; at night a few
  populate(P, focus, rnd) {
    const L = this.L; if (!L || !L.center) return;
    const [cx, cz] = L.center, d = Math.hypot(cx - focus.x, cz - focus.z), key = 'uh', H = this.w.heights;
    if (d < 1100 && !P.spots.has(key)) {
      const hr = this.w.sky.hour, day = hr > 7 && hr < 18.5, ppl = [], y = (x, z) => H.h(x, z);
      const SH = ['#024731', '#f4f4f0', '#024731', '#2f3e46', '#c8d5b9'].map((c) => new THREE.Color(c));
      const stu = (q) => { if (rnd() < 0.45) { q.shirt = SH[Math.floor(rnd() * SH.length)]; q.print = null; } q.scale = 0.9 + rnd() * 0.12; return q; };
      const nearMall = (x, z) => { const M2 = L.mall; for (let i = 0; i + 1 < M2.length; i++) { const [ax, az] = M2[i], [bx, bz] = M2[i + 1], vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2)); if ((ax + vx * t - x) ** 2 + (az + vz * t - z) ** 2 < 3.2 * 3.2) return true; } return false; };
      const [qx, qz] = L.quad, inQuad = (x, z) => Math.abs(x - qx) < 22 && Math.abs(z - qz) < 30;
      const walk = (n, pick, bound) => { for (let k = 0, m = 0; m < n && k < n * 30; k++) { const p = pick(); if (!p || !bound(p[0], p[1])) continue; const q = stu(P.add(p[0], p[1], y(p[0], p[1]), 'walk')); q.sp = 0.9 + rnd() * 0.5; q.bound = bound; ppl.push(q); m++; } };
      const M2 = L.mall, mallPt = () => { const i = Math.floor(rnd() * (M2.length - 1)), t = rnd(), [ax, az] = M2[i], [bx, bz] = M2[i + 1]; return [ax + (bx - ax) * t + (rnd() - 0.5) * 4, az + (bz - az) * t + (rnd() - 0.5) * 4]; };
      walk(day ? 34 : 5, mallPt, nearMall);
      walk(day ? 14 : 2, () => [qx + (rnd() - 0.5) * 40, qz + (rnd() - 0.5) * 56], inQuad);
      if (day) {
        const V = L.varney, nearV = (x, z) => { const e = Math.hypot(x - V.x, z - V.z); return e > 6 && e < 14; };
        walk(6, () => { const a = rnd() * 6.28, e = 7 + rnd() * 6; return [V.x + Math.cos(a) * e, V.z + Math.sin(a) * e]; }, nearV);
        const knot = (gx, gz) => { for (let k = 0; k < 4; k++) { const a = k / 4 * 6.28 + rnd() * 0.5, x = gx + Math.sin(a) * 1.1, z = gz + Math.cos(a) * 1.1, q = stu(P.add(x, z, y(x, z), rnd() < 0.2 ? 'wave' : 'stand')); q.yaw = Math.atan2(gx - x, gz - z); ppl.push(q); } };
        knot(V.x + 7.5, V.z + 1); const M0 = L.mall[0], M5 = L.mall[Math.min(5, L.mall.length - 1)]; knot(M0[0] + 12, M0[1] + 3.2); knot(M5[0], M5[1] - 3.2);
      }
      P.spots.set(key, ppl);
      const mine = new Set(ppl); P.list = ppl.concat(P.list.filter((q) => !mine.has(q)));
    } else if (d > 1400 && P.spots.has(key)) { for (const q of P.spots.get(key)) q.dead = true; P.spots.delete(key); }
  }
}
