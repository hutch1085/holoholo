// Set dressing for the places missions happen: a geometry builder (VB) that merges every prop of a set into one mesh,
// and a library of props drawn into it. Every part says what it is made of — paint, wood, metal, corrugated iron,
// canvas, concrete, glass, leaves… — and one shared material paints that surface on (plank seams and grain, the ribs of
// corrugated sheet, canvas weave, concrete speckle, clumps of leaves) with its own roughness and shine. Edges of solid
// parts are chamfered so they catch the light, and every part darkens toward the ground it stands on.
// Every prop is built about its own origin on the ground (y = 0), in metres.
import * as THREE from 'three';
import { ENV } from './env.js';
import { carGeo } from '../vehicles/cars.js';
import { waaBody } from '../vehicles/craft.js';

const UP = new THREE.Vector3(0, 1, 0), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Color(), _hsl = {};
export const rng = (seed) => { let s = (seed >>> 0) || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296); };

// surfaces: the shader's pattern for each, and its roughness / metalness
export const SURF = { paint: 0, wood: 1, metal: 2, corr: 3, canvas: 4, concrete: 5, glass: 6, leaf: 7, rubber: 8, chrome: 9, lattice: 10, board: 11, stone: 12, clean: 13 };
const SRM = [[0.55, 0], [0.82, 0], [0.38, 0.72], [0.45, 0.62], [0.95, 0], [0.95, 0], [0.05, 0.35], [0.8, 0], [0.9, 0], [0.15, 1], [0.85, 0], [0.8, 0], [0.92, 0], [0.5, 0]];
export const S = (surf, col) => surf + '|' + col;          // a colour on a surface, e.g. S('wood', '#8a6440')
const PARSED = new Map();
function parse(col) {
  let p = PARSED.get(col); if (p) return p;
  let surf = null, c = col;
  if (typeof col === 'string' && col.includes('|')) [surf, c] = col.split('|');
  _c.set(c);
  let s = surf != null && SURF[surf] !== undefined ? SURF[surf] : null;
  if (s === null) { _c.getHSL(_hsl, THREE.SRGBColorSpace); s = _hsl.l < 0.12 ? SURF.rubber : SURF.paint; }
  p = { r: _c.r, g: _c.g, b: _c.b, s, ro: SRM[s][0], me: SRM[s][1] }; PARSED.set(col, p); return p;
}
// a box with its twelve edges chamfered (44 triangles): flat faces, narrow bevels that catch the light
function chamferBox(w, h, d, c) {
  const E = [w / 2, h / 2, d / 2], I = E.map((e) => e - c), pos = [], nor = [];
  const face = (pts) => {
    const cen = [0, 0, 0]; for (const q of pts) for (let k = 0; k < 3; k++) cen[k] += q[k] / pts.length;
    const a = [0, 1, 2].map((k) => pts[1][k] - pts[0][k]), b = [0, 1, 2].map((k) => pts[2][k] - pts[0][k]);
    let nn = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    if (nn[0] * cen[0] + nn[1] * cen[1] + nn[2] * cen[2] < 0) { pts.reverse(); nn = nn.map((v) => -v); }
    const l = Math.hypot(...nn) || 1; nn = nn.map((v) => v / l);
    for (let k = 1; k < pts.length - 1; k++) for (const q of [pts[0], pts[k], pts[k + 1]]) { pos.push(q[0], q[1], q[2]); nor.push(nn[0], nn[1], nn[2]); }
  };
  const P3 = (i, vi, j, vj, k, vk) => { const o = [0, 0, 0]; o[i] = vi; o[j] = vj; o[k] = vk; return o; };
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3, k = (i + 2) % 3;
    for (const s of [-1, 1]) face([P3(i, s * E[i], j, -I[j], k, -I[k]), P3(i, s * E[i], j, I[j], k, -I[k]), P3(i, s * E[i], j, I[j], k, I[k]), P3(i, s * E[i], j, -I[j], k, I[k])]);
    for (const si of [-1, 1]) for (const sj of [-1, 1]) face([P3(i, si * E[i], j, sj * I[j], k, -I[k]), P3(i, si * E[i], j, sj * I[j], k, I[k]), P3(i, si * I[i], j, sj * E[j], k, I[k]), P3(i, si * I[i], j, sj * E[j], k, -I[k])]);
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) face([[sx * E[0], sy * I[1], sz * I[2]], [sx * I[0], sy * E[1], sz * I[2]], [sx * I[0], sy * I[1], sz * E[2]]]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}
const solidBox = (w, h, d) => { const mn = Math.min(w, h, d), mx = Math.max(w, h, d); return mn >= 0.05 && mx >= 0.3 ? chamferBox(w, h, d, Math.min(0.04, Math.max(0.008, mn * 0.12))) : new THREE.BoxGeometry(w, h, d); };

// collects transformed, coloured triangles; push()/pop() nest placements. A placement whose origin is on the ground
// (the default) shades what is drawn in it darker toward that ground: contact shadow and grime, baked per vertex.
export class VB {
  constructor() { this.P = []; this.N = []; this.C = []; this.R = []; this.F = []; this.A = []; this.D = []; this.m = new THREE.Matrix4(); this.st = []; this.ao = true; }
  push(x = 0, y = 0, z = 0, ry = 0, s = 1, ground = true) {
    this.st.push([this.m.clone(), this.ao]); this.ao = ground;
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(s, s, s)));
    return this;
  }
  pop() { const [m, ao] = this.st.pop(); this.m = m; this.ao = ao; return this; }
  // keep: the geometry brings its own colours (tinted by col) and roughness/metalness (a car body), and stays undisposed
  geo(g0, col, local = null, keep = false) {
    const g = g0.index ? g0.toNonIndexed() : g0; if (!g.attributes.normal) g.computeVertexNormals();
    const M = local ? this.m.clone().multiply(local) : this.m, NM = new THREE.Matrix3().getNormalMatrix(M), p = g.attributes.position, n = g.attributes.normal, pc = parse(col);
    const sc = keep ? g.attributes.color : null, sr = keep ? g.attributes.rm : null, sf = keep ? SURF.clean : pc.s;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i); if (local) _v.applyMatrix4(local);            // the part's own frame: where its author drew it
      this.A.push(_v.x, _v.y, _v.z);
      let ao = 1;
      if (this.ao) { const t = Math.min(1, Math.max(0, _v.y / 0.55)); ao = 0.6 + 0.4 * t * t * (3 - 2 * t); }
      _v.fromBufferAttribute(p, i).applyMatrix4(M); this.P.push(_v.x, _v.y, _v.z);
      _n.fromBufferAttribute(n, i).applyMatrix3(NM).normalize(); this.N.push(_n.x, _n.y, _n.z);
      if (_n.y < -0.5) ao *= 0.8;                                   // undersides sit in shade
      this.C.push((sc ? sc.getX(i) : 1) * pc.r * ao, (sc ? sc.getY(i) : 1) * pc.g * ao, (sc ? sc.getZ(i) : 1) * pc.b * ao);
      this.R.push(sr ? sr.getX(i) : pc.ro, sr ? sr.getY(i) : pc.me);
      if (i % 3 === 2) {                                            // which way the triangle faces in its own frame, so planks,
        const a = this.A, k = a.length - 9;                         // ribs and boards run the right way on it (see SURF_GLSL)
        _w.set(a[k + 3] - a[k], a[k + 4] - a[k + 1], a[k + 5] - a[k + 2]); _n.set(a[k + 6] - a[k], a[k + 7] - a[k + 1], a[k + 8] - a[k + 2]); _w.cross(_n);
        const x = Math.abs(_w.x), y = Math.abs(_w.y), z = Math.abs(_w.z), o = y >= x && y >= z ? (x > z * 1.05 ? 1 : 0) : (x > z ? 2 : 3);
        const f = sf + 16 * o; this.F.push(f, f, f);
      }
    }
    if (!keep) g0.dispose(); if (g !== g0) g.dispose();
    return this;
  }
  // painted lettering (AMBULANCE, FIRE RESCUE…): a quad h metres tall facing local +z after yaw ry, from the shared decal
  // atlas; the set builds all its decals into one mesh. Nothing happens without a page to draw the letters on
  decal(x, y, z, ry, h, row) {
    if (typeof document === 'undefined') return this;
    const [u0, u1, asp] = decalAtlas().ext[row], w = h * asp, v0 = 1 - (row + 1) / DECAL_ROWS.length, v1 = 1 - row / DECAL_ROWS.length;
    const M = this.m.clone().multiply(mat(x, y, z, 0, ry, 0)); _n.set(0, 0, 1).applyMatrix3(new THREE.Matrix3().getNormalMatrix(M)).normalize();
    const C = [[-w / 2, -h / 2, u0, v0], [w / 2, -h / 2, u1, v0], [w / 2, h / 2, u1, v1], [-w / 2, h / 2, u0, v1]];
    for (const k of [0, 1, 2, 0, 2, 3]) { _v.set(C[k][0], C[k][1], 0).applyMatrix4(M); this.D.push(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, C[k][2], C[k][3]); }
    return this;
  }
  buildDecals() {
    if (!this.D.length) return null;
    const n = this.D.length / 8, P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const o = i * 8; P.set(this.D.slice(o, o + 3), i * 3); N.set(this.D.slice(o + 3, o + 6), i * 3); U.set(this.D.slice(o + 6, o + 8), i * 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    g.computeBoundingSphere(); return g;
  }
  mesh(g, tint = '#ffffff') { return this.geo(g, tint, null, true); }
  // primitives: position is the centre of the shape (boxes, cylinders) unless noted; angles in radians
  box(w, h, d, x, y, z, col, ry = 0, rx = 0, rz = 0) { return this.geo(solidBox(w, h, d), col, mat(x, y, z, rx, ry, rz)); }
  cyl(rt, rb, h, x, y, z, col, seg = 8, rx = 0, rz = 0, ry = 0, open = false) { return this.geo(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), col, mat(x, y, z, rx, ry, rz)); }
  ball(r, x, y, z, col, sx = 1, sy = 1, sz = 1, ws = 8, hs = 6, ry = 0) { return this.geo(new THREE.SphereGeometry(r, ws, hs), col, mat(x, y, z, 0, ry, 0, sx, sy, sz)); }
  cone(r, h, x, y, z, col, seg = 8, rx = 0, rz = 0, ry = 0) { return this.geo(new THREE.ConeGeometry(r, h, seg), col, mat(x, y, z, rx, ry, rz)); }
  // a stick from a to b ([x,y,z]) with radius r (posts, rails, poles, legs)
  rod(a, b, r, col, seg = 5) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    return this.geo(new THREE.CylinderGeometry(r, r, L, seg, 1, true), col, m);
  }
  // a plank / slab between two points (width w, thickness t), e.g. ramps and sloped roofs
  slab(a, b, w, t, col) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
    const m = new THREE.Matrix4().lookAt(A, B, Math.abs(d.y) / L > 0.99 ? new THREE.Vector3(0, 0, 1) : UP); m.setPosition(A.clone().add(B).multiplyScalar(0.5));
    return this.geo(solidBox(w, t, L), col, m);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('rm', new THREE.Float32BufferAttribute(this.R, 2)); g.setAttribute('sf', new THREE.Float32BufferAttribute(this.F, 1)); g.setAttribute('ap', new THREE.Float32BufferAttribute(this.A, 3));
    g.computeBoundingSphere(); return g;
  }
  get empty() { return this.P.length === 0; }
}
function mat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) { return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz)); }

// the lettering atlas: one row per word, drawn once on first use, read by VB.decal()
const DECAL_ROWS = [['AMBULANCE', '#c1121f', null], ['FIRE RESCUE', '#ffd166', '#5a0a10'], ['JET FUEL', '#1d4e89', null], ['LIFEGUARD', '#ffffff', '#7a0b12']];
let DEC = null;
function decalAtlas() {
  if (DEC) return DEC;
  const RH = 128, c = document.createElement('canvas'); c.width = 1024; c.height = RH * DECAL_ROWS.length; const x = c.getContext('2d');
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  const ext = DECAL_ROWS.map(([t, fill, stroke], i) => {
    let size = 92; const f = () => (x.font = 'bold ' + size + 'px system-ui, sans-serif'); f(); while (x.measureText(t).width > 960 && size > 20) { size -= 4; f(); }
    const w = Math.min(1020, x.measureText(t).width + 28), y = i * RH + RH / 2;
    if (stroke) { x.strokeStyle = stroke; x.lineWidth = 10; x.strokeText(t, 512, y); }
    x.fillStyle = fill; x.fillText(t, 512, y);
    return [(512 - w / 2) / 1024, (512 + w / 2) / 1024, w / RH];            // the lettered strip's u range and aspect
  });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.userData.shared = true;
  return (DEC = { tex, mat: m, ext });
}
export const decalMaterial = () => decalAtlas().mat;
export const DECAL = { ambulance: 0, fire: 1, fuel: 2, guard: 3 };

// the surfaces, painted on in the shader from the part's own position (metres) and facing
const SURF_GLSL = `
varying vec2 vRM; varying float vSF; varying vec3 vOP; varying vec3 vWP;
float sh(vec2 p) { p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
float sn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sh(i), sh(i + vec2(1.0, 0.0)), f.x), mix(sh(i + vec2(0.0, 1.0)), sh(i + vec2(1.0, 1.0)), f.x), f.y); }
float sfb(vec2 p) { return sn(p) * 0.5 + sn(p * 2.1 + 3.7) * 0.3 + sn(p * 4.3 + 7.1) * 0.2; }
// how much of a detail of this period (metres) survives at this pixel size: fades to its average before it can shimmer
float keep(float fw, float period) { return 1.0 - smoothstep(0.16, 0.5, fw / period); }
// o: 0 top facing, ribs/boards repeat along x; 1 top sloping along x, repeat along z; 2 wall facing x; 3 wall facing z
vec3 surfacePattern(int sfi, vec3 p, vec3 wp, inout float rMul, inout float hgt) {
  int s = sfi & 15, o = sfi >> 4;
  vec2 uv = o == 0 ? p.xz : (o == 1 ? p.zx : (o == 2 ? p.zy : p.xy));  // x: across the boards/ribs; y: along them (up a wall)
  float fw = max(length(fwidth(uv)), 1e-4);                      // metres per pixel here, taken before any branching
  if (s == 13 || s == 9) return vec3(1.0);
  float k = 1.0, macro = 0.94 + 0.12 * sn(wp.xz * 0.35 + wp.y * 0.2);
  if (s == 1 || s == 11) {                                       // wood: planks (1 run across, 11 stand as boards), grain, seams
    vec2 q = s == 11 ? uv.yx : uv; float pl = q.y / 0.15, row = floor(pl), f = fract(pl);
    float seam = smoothstep(0.0, 0.07, f) * smoothstep(1.0, 0.93, f), grain = mix(0.5, sfb(vec2(q.x * 0.9 + row * 3.1, q.y * 28.0)), keep(fw, 0.05));
    float kp = keep(fw, 0.15);
    k = (0.8 + 0.3 * grain) * mix(0.99, 0.9 + 0.18 * sh(vec2(row, 1.7)), kp) * mix(0.973, mix(0.62, 1.0, seam), kp); rMul = 0.9 + 0.2 * grain;
    hgt = 0.004 * seam * kp + 0.0006 * grain;                   // the seams are grooves
  } else if (s == 2) {                                           // metal: brushed, dulled in patches
    k = 0.93 + 0.07 * mix(0.5, sn(vec2(uv.x * 3.0, uv.y * 70.0)), keep(fw, 0.03)) - 0.08 * smoothstep(0.55, 0.9, sfb(uv * 1.7)); rMul = 0.8 + 0.5 * sfb(uv * 2.0);
  } else if (s == 3) {                                           // corrugated sheet: a rib every 76 mm, dust and rust streaks
    float rib = sin(uv.x * 82.67) * keep(fw, 0.076); hgt = 0.0065 * rib;                    // real ridges: they catch the sun
    k = (0.86 + 0.16 * rib) * (0.9 + 0.16 * sfb(vec2(uv.x * 0.6, uv.y * 4.0))); rMul = 0.8 + 0.4 * sfb(uv * 1.3);
  } else if (s == 4) {                                           // canvas: weave and soft folds
    k = 0.94 + 0.05 * mix(0.5, sn(uv * 55.0), keep(fw, 0.04)) + 0.06 * (sfb(uv * 1.2) - 0.5);
  } else if (s == 5 || s == 12) {                                // concrete, stone: speckle and blotches
    k = 0.88 + 0.16 * sfb(uv * 2.5) + 0.06 * (sh(floor(uv * 90.0)) - 0.5) * keep(fw, 0.022); if (s == 12) { float st = mix(0.5, sn(uv * 9.0), keep(fw, 0.2)); k *= 0.85 + 0.25 * st; hgt = 0.012 * st; }
  } else if (s == 6) {                                           // glass: a little reflected sky so it is never a black hole
    vec2 cell = floor(uv / vec2(1.25, 1.05)); float pane = sh(cell + 3.1), fy = fract(uv.y / 1.05);
    k = (0.7 + 0.75 * pane * pane) * mix(0.85, 1.55, smoothstep(0.2, 1.0, fy)) * (0.9 + 0.2 * clamp(0.5 * fract(uv.x * 0.37 + uv.y * 0.13), 0.0, 1.0)); macro = 1.0;
  } else if (s == 7) {                                           // leaves: clumps of light and dark
    float f = mix(0.5, sfb(uv * 4.5 + p.y), keep(fw, 0.15)); k = 0.72 + 0.55 * f; rMul = 0.9 + 0.2 * f; hgt = 0.03 * f;
  } else if (s == 10) {                                          // lattice: diamond slats over dark gaps
    vec2 d = vec2(uv.x + uv.y, uv.x - uv.y) / 0.11; float w = fw * 1.41 / 0.11 + 1e-3;
    float sl = max(1.0 - smoothstep(0.13 - w, 0.13 + w, abs(fract(d.x) - 0.5)), 1.0 - smoothstep(0.13 - w, 0.13 + w, abs(fract(d.y) - 0.5)));
    k = mix(0.57, mix(0.22, 1.0, sl), keep(fw, 0.11)); hgt = 0.008 * sl * keep(fw, 0.11);
  } else if (s == 8) { k = 0.9 + 0.1 * mix(0.5, sn(uv * 20.0), keep(fw, 0.08)); }
  else { k = 0.97 + 0.05 * sfb(uv * 1.5); }
  return vec3(k * macro);
}
vec3 reliefNormal(vec3 pos, vec3 n, float h, float faceDir) {
  vec2 dH = vec2(dFdx(h), dFdy(h));
  vec3 sx = dFdx(pos), sy = dFdy(pos), r1 = cross(sy, n), r2 = cross(n, sx);      // unnormalised: the tilt is the true slope dh/dm
  float det = dot(sx, r1) * faceDir; vec3 g = sign(det) * (dH.x * r1 + dH.y * r2);
  if (abs(det) < 1e-12) return n;
  return normalize(abs(det) * n - g);
}`;
// indirect light from the sky reflection is left to the hemisphere light, as on every other surface in the world, so props
// get only the glossy part of it (glass, chrome, wet paint catching the sky) and match the buildings and ground around them
const NO_IBL_DIFFUSE = THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '');
export const PROP_MAT = (() => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 rm; attribute float sf; attribute vec3 ap; varying vec2 vRM; varying float vSF; varying vec3 vOP; varying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM = rm; vSF = sf; vOP = ap; vWP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + SURF_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat rMul = 1.0, surfH = 0.0; diffuseColor.rgb *= surfacePattern(int(vSF + 0.5), vOP, vWP, rMul, surfH);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = reliefNormal(-vViewPosition, normal, surfH, faceDirection);')
      .replace('#include <lights_fragment_maps>', NO_IBL_DIFFUSE)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vRM.x * rMul, 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;');
  };
  m.customProgramCacheKey = () => 'prop-surf-v3';
  m.userData.shared = true; ENV.use(m, 0.6);
  return m;
})();

// ---------- signs: painted boards with real lettering (canvas) ----------
export function signTexture(lines, { bg = '#1d3557', fg = '#ffffff', w = 512, h = 160, font = 'bold 64px system-ui, sans-serif', border = '#f1faee', small = null } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = border; x.lineWidth = Math.max(4, h * 0.05); x.strokeRect(x.lineWidth / 2, x.lineWidth / 2, w - x.lineWidth, h - x.lineWidth);
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  const L = Array.isArray(lines) ? lines : [lines];
  L.forEach((t, i) => {
    let f = i === 0 ? font : (small || font.replace(/\d+px/, (m) => Math.round(parseInt(m) * 0.55) + 'px')); x.font = f;
    let size = parseInt(f.match(/(\d+)px/)[1]); while (x.measureText(t).width > w * 0.9 && size > 10) { size -= 2; f = f.replace(/\d+px/, size + 'px'); x.font = f; }
    const y = L.length === 1 ? h / 2 : h * (i === 0 ? 0.4 : 0.4 + 0.33 * i); x.fillText(t, w / 2, y);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// a sign board (w x h metres) on two posts, face toward +z; returns a Group (its own textured material)
export function signBoard(lines, { w = 2.4, h = 0.8, post = 1.4, opts = {}, postCol = '#5b4636', onWall = false } = {}) {
  const g = new THREE.Group(), tex = signTexture(lines, { w: 512, h: Math.round(512 * h / w), ...opts });
  const face = new THREE.MeshLambertMaterial({ map: tex }), side = new THREE.MeshLambertMaterial({ color: opts.border || '#f1faee' });
  const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), [side, side, side, side, face, side]);
  board.position.y = onWall ? 0 : post + h / 2; g.add(board);
  if (!onWall) { const pm = new THREE.MeshLambertMaterial({ color: postCol }); for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.09, post + h * 0.7, 0.09), pm); p.position.set(s * (w / 2 - 0.15), (post + h * 0.7) / 2, -0.06); g.add(p); } }
  g.userData.disposeTex = tex; return g;
}

// ---------- props ----------
const WOOD = S('wood', '#8a6440'), WOOD2 = S('wood', '#6f4f33'), GREYW = S('wood', '#9a9187'), METAL = S('metal', '#8d969e'), DARK = '#2b2d30', WHITE = '#f2f0ea', CONCRETE = S('concrete', '#b9b4aa');
const GLASS = S('glass', '#26394c'), CHROME = S('chrome', '#c9ced3'), TYRE = S('rubber', '#161616'), CANVAS = (c) => S('canvas', c), CORR = (c) => S('corr', c), BOARD = (c) => S('board', c), LEAF = (c) => S('leaf', c);

// pop-up vendor tent (EZ-up): four legs, a hipped top and a valance
export function canopy(vb, w = 3, d = 3, col = '#2a7fd4', h = 2.3) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) vb.box(0.05, h, 0.05, sx * (w / 2 - 0.03), h / 2, sz * (d / 2 - 0.03), METAL);
  vb.geo(new THREE.ConeGeometry(Math.SQRT1_2 * 1.02, 0.55, 4, 1), CANVAS(col), mat(0, h + 0.27, 0, 0, Math.PI / 4, 0, w, 1, d));
  for (const [a, b, c, e] of [[w, 0.22, 0, d / 2], [w, 0.22, 0, -d / 2], [d, 0.22, w / 2, 0], [d, 0.22, -w / 2, 0]]) vb.box(c === 0 ? a : 0.02, b, c === 0 ? 0.02 : a, c, h - 0.1, e, CANVAS(col));
}
export function picnicTable(vb, col = WOOD) {
  for (let k = 0; k < 4; k++) vb.box(1.9, 0.045, 0.17, 0, 0.76, -0.28 + k * 0.185, k & 1 ? WOOD2 : col);
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) vb.box(1.9, 0.045, 0.14, 0, 0.45, s * (0.58 + k * 0.15), k & 1 ? WOOD2 : col);
  for (const x of [-0.75, 0.75]) { vb.slab([x, 0, -0.62], [x, 0.74, 0], 0.08, 0.05, WOOD2); vb.slab([x, 0, 0.62], [x, 0.74, 0], 0.08, 0.05, WOOD2); vb.box(0.07, 0.05, 1.5, x, 0.42, 0, WOOD2); }
}
export function cooler(vb, col = '#e63946', s = 1) {
  vb.push(0, 0, 0, 0, s);
  vb.box(0.7, 0.36, 0.42, 0, 0.2, 0, col); vb.box(0.74, 0.08, 0.46, 0, 0.42, 0, WHITE); vb.box(0.5, 0.025, 0.3, 0, 0.47, 0, '#e8e6e0');
  vb.box(0.34, 0.035, 0.05, 0, 0.505, 0, '#f4f4f2'); for (const x of [-0.18, 0.18]) vb.box(0.03, 0.04, 0.04, x, 0.48, 0, '#f4f4f2');
  for (const sx of [-1, 1]) vb.box(0.03, 0.06, 0.2, sx * 0.36, 0.3, 0, '#1d1d1d');
  vb.box(0.72, 0.03, 0.44, 0, 0.02, 0, '#f4f4f2'); vb.cyl(0.02, 0.02, 0.03, 0.28, 0.08, 0.215, '#f4f4f2', 6, Math.PI / 2); vb.box(0.4, 0.07, 0.006, 0, 0.27, 0.213, WHITE);
  vb.pop();
}
export function crate(vb, s = 1, col = S('wood', '#a07a4f')) {
  vb.push(0, 0, 0, 0, s);
  vb.box(0.54, 0.4, 0.39, 0, 0.225, 0, '#3d2f22');                                                   // the dark inside between the slats
  for (const z of [-0.215, 0.215]) for (let k = 0; k < 3; k++) vb.box(0.6, 0.11, 0.025, 0, 0.07 + k * 0.155, z, col);
  for (const x of [-0.29, 0.29]) for (let k = 0; k < 3; k++) vb.box(0.025, 0.11, 0.43, x, 0.07 + k * 0.155, 0, col);
  for (const x of [-0.29, 0.29]) for (const z of [-0.215, 0.215]) vb.box(0.05, 0.45, 0.05, x, 0.225, z, WOOD2);
  for (let k = 0; k < 3; k++) vb.box(0.6, 0.02, 0.12, 0, 0.455, -0.15 + k * 0.15, col);
  vb.pop();
}
export function cone(vb) { vb.cone(0.15, 0.55, 0, 0.3, 0, '#ff6b1a', 8); vb.box(0.36, 0.04, 0.36, 0, 0.02, 0, '#e85d0c'); vb.cyl(0.115, 0.13, 0.08, 0, 0.27, 0, '#f5f5f5', 8); }
export function trashBin(vb, col = '#2f5d3a') {
  vb.cyl(0.27, 0.24, 0.85, 0, 0.43, 0, CORR(col), 12); vb.cyl(0.285, 0.285, 0.06, 0, 0.87, 0, '#1f3d27', 12);
  vb.cyl(0.18, 0.28, 0.12, 0, 0.96, 0, '#1f3d27', 12); vb.box(0.24, 0.07, 0.04, 0, 0.96, 0.225, '#0b130d', 0, -0.7);   // domed lid and its flap
}
export function bench(vb) {
  for (let k = 0; k < 3; k++) vb.box(1.7, 0.035, 0.11, 0, 0.45, -0.13 + k * 0.13, WOOD);
  for (let k = 0; k < 2; k++) vb.box(1.7, 0.09, 0.03, 0, 0.62 + k * 0.12, -0.22 - k * 0.02, WOOD, 0, -0.17);
  for (const x of [-0.75, 0.75]) { vb.box(0.05, 0.45, 0.4, x, 0.22, 0, DARK); vb.box(0.05, 0.36, 0.04, x, 0.66, -0.23, DARK); }
}
// a small surfboard standing on its tail (or lying on the sand)
export function surfboard(vb, col = '#ff9f1c', lying = false, len = 2.4) {
  const s = len / 2.4;
  if (lying) vb.ball(1, 0, 0.05, 0, col, 0.27 * s, 0.035, 1.18 * s, 10, 5);
  else { vb.ball(1, 0, 1.12 * s, 0, col, 0.27 * s, 1.18 * s, 0.04, 10, 6); vb.box(0.03, 2.1 * s, 0.045, 0, 1.12 * s, 0.01, '#ffffff'); }
}
export function boardRack(vb, cols) {
  for (const x of [-0.9, 0.9]) { vb.rod([x, 0, -0.35], [x, 1.5, 0], 0.035, WOOD2); vb.rod([x, 0, 0.35], [x, 1.5, 0], 0.035, WOOD2); }
  vb.box(1.9, 0.06, 0.06, 0, 1.45, 0, WOOD2); vb.box(1.9, 0.06, 0.06, 0, 0.35, -0.25, WOOD2);
  cols.forEach((c, i) => { vb.push(-0.7 + i * 1.4 / Math.max(1, cols.length - 1), 0.05, -0.18, 0); vb.geo(new THREE.SphereGeometry(1, 10, 6), c, mat(0, 1.1, 0, -0.22, 0, 0, 0.26, 1.12, 0.04)); vb.pop(); });
}
// a food truck: box body, cab, serving window and awning, on four wheels; serving side faces +z
export function foodTruck(vb, col = '#f4a261', trim = '#264653') {
  const W = 2.2, L = 6;
  for (const x of [-1.9, 1.7]) for (const z of [-0.95, 0.95]) vb.cyl(0.42, 0.42, 0.26, x, 0.42, z, '#1a1a1a', 12, Math.PI / 2);
  vb.box(L, 0.25, W, 0, 0.62, 0, '#3a3a3a');
  vb.box(4.2, 2.3, W, -0.7, 1.9, 0, col);
  vb.box(1.7, 1.5, W * 0.96, 2.2, 1.5, 0, col); vb.box(0.05, 0.7, W * 0.85, 3.06, 1.85, 0, '#1b2a3a');
  vb.box(2.4, 0.95, 0.04, -0.7, 2.0, W / 2 + 0.01, '#1b2a3a'); vb.box(2.6, 0.06, 0.4, -0.7, 1.5, W / 2 + 0.2, trim);
  vb.slab([-0.7, 2.6, W / 2], [-0.7, 2.75, W / 2 + 1.1], 2.8, 0.05, trim);
  vb.box(4.2, 0.25, W + 0.01, -0.7, 2.9, 0, trim);
}
// helipad: a painted concrete square with the yellow circle and white H, edge lights; landing direction any
export function helipad(vb, size = 16) {
  vb.box(size, 0.18, size, 0, 0.09, 0, S('concrete', '#8e9196'));
  const R = size * 0.36; for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; vb.box(0.4, 0.02, size * 0.07, Math.sin(a) * R, 0.19, Math.cos(a) * R, '#ffd60a', a); }
  vb.box(0.6, 0.02, size * 0.3, -size * 0.1, 0.2, 0, WHITE); vb.box(0.6, 0.02, size * 0.3, size * 0.1, 0.2, 0, WHITE); vb.box(size * 0.2, 0.02, 0.6, 0, 0.2, 0, WHITE);
  for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, r = size * 0.48; vb.cyl(0.08, 0.1, 0.2, Math.sin(a) * r, 0.28, Math.cos(a) * r, k & 1 ? '#7fd1ff' : '#ffe066', 6); }
}
// a hospital's rooftop heliport, Queen's in Honolulu as the 2022 USDA aerial shows it: a round concrete pad flush on the
// roof (FAA: 61 by 63 ft), a yellow ring round its edge, the hospital mark (a red cross with a white H) in the middle and
// edge lights; the pad's top is at y = 0.15
export function roofHeliport(vb, D = 18.6) {
  const R = D / 2, YEL = '#f2c230';
  vb.cyl(R, R, 0.15, 0, 0.075, 0, S('concrete', '#a9adb1'), 40);
  for (let k = 0; k < 64; k++) { const a = k / 64 * Math.PI * 2; vb.box(0.45, 0.02, R * 0.105, Math.sin(a) * (R - 0.9), 0.16, Math.cos(a) * (R - 0.9), YEL, a); }
  const A = D * 0.52, B = D * 0.17;
  vb.box(A, 0.02, B, 0, 0.165, 0, '#c1121f'); vb.box(B, 0.02, A, 0, 0.165, 0, '#c1121f');
  const hh = D * 0.13, hw = D * 0.032;
  vb.box(hw, 0.02, hh * 2, -hh * 0.55, 0.175, 0, '#f2f0ea'); vb.box(hw, 0.02, hh * 2, hh * 0.55, 0.175, 0, '#f2f0ea'); vb.box(hh * 1.1, 0.02, hw, 0, 0.175, 0, '#f2f0ea');
  for (let k = 0; k < 20; k++) { const a = (k + 0.5) / 20 * Math.PI * 2; vb.cyl(0.09, 0.11, 0.16, Math.sin(a) * (R - 0.25), 0.23, Math.cos(a) * (R - 0.25), k & 1 ? '#4ee37a' : '#ffe066', 6); }
}
// a lift or stair head standing up out of a roof, with the red obstruction light a pilot has to see on top of it (the FAA
// asks Queen's to light its Pauahi elevator shaft next to the pad)
export function roofShaft(vb, w = 4.2, d = 3.6, h = 5.5) {
  vb.box(w, h, d, 0, h / 2, 0, S('concrete', '#d8d2c4')); vb.box(w + 0.3, 0.2, d + 0.3, 0, h + 0.1, 0, S('concrete', '#b9b3a6'));
  vb.box(0.05, 2.2, 1.4, -w / 2 - 0.03, 1.1, 0, S('metal', '#5c6670'));
  vb.cyl(0.06, 0.06, 0.7, 0, h + 0.55, 0, METAL, 6); vb.ball(0.2, 0, h + 1.0, 0, '#ff2a1a', 1, 1, 1, 8, 6);
}
export function windsock(vb, h = 6) {
  vb.cyl(0.05, 0.07, h, 0, h / 2, 0, S('metal', '#d9d9d9'), 6); vb.ball(0.08, 0, h, 0, '#d62828', 1, 1, 1, 6, 4);
  for (let k = 0; k < 5; k++) { const r0 = 0.35 - k * 0.05, r1 = 0.35 - (k + 1) * 0.05; vb.geo(new THREE.CylinderGeometry(r1, r0, 0.42, 10, 1, true), CANVAS(k & 1 ? '#f2f0ea' : '#ff6b1a'), mat(0.22 + k * 0.42, h - 0.32 - k * 0.07, 0, 0, 0, Math.PI / 2 + 0.17)); }
}
// fences: 'ranch' (posts and three rails), 'chain' (posts, top rail and a mesh panel), 'picket'
export function fence(vb, len, kind = 'ranch', col = null) {
  const n = Math.max(1, Math.round(len / (kind === 'picket' ? 2 : 2.5))), step = len / n;
  for (let k = 0; k <= n; k++) { const x = -len / 2 + k * step; vb.box(0.1, kind === 'chain' ? 1.8 : 1.25, 0.1, x, kind === 'chain' ? 0.9 : 0.62, 0, col || (kind === 'chain' ? METAL : WOOD2)); }
  if (kind === 'ranch') for (const y of [0.35, 0.72, 1.08]) vb.box(len, 0.1, 0.05, 0, y, 0.04, col || WOOD);
  if (kind === 'chain') { vb.box(len, 0.05, 0.05, 0, 1.78, 0, METAL); vb.box(len, 1.7, 0.012, 0, 0.88, 0, S('lattice', '#a6adb3')); }
  if (kind === 'picket') { vb.box(len, 0.06, 0.03, 0, 0.75, 0.04, col || WHITE); for (let k = 0; k < Math.round(len / 0.14); k++) vb.box(0.08, 0.9, 0.025, -len / 2 + (k + 0.5) * 0.14, 0.45, 0.06, col || WHITE); }
}
export function bleachers(vb, w = 9, rows = 5) {
  for (let r = 0; r < rows; r++) { vb.box(w, 0.05, 0.3, 0, 0.45 + r * 0.42, -r * 0.62, S('metal', '#c3c8cc')); vb.box(w, 0.04, 0.25, 0, 0.18 + r * 0.42, -r * 0.62 + 0.25, S('metal', '#9aa1a8')); }
  for (let k = 0; k <= Math.round(w / 2.5); k++) { const x = -w / 2 + k * w / Math.round(w / 2.5); vb.slab([x, 0, 0.3], [x, 0.45 + (rows - 1) * 0.42, -(rows - 1) * 0.62], 0.08, 0.06, METAL); vb.box(0.07, 0.45 + (rows - 1) * 0.42, 0.07, x, (0.45 + (rows - 1) * 0.42) / 2, -(rows - 1) * 0.62, METAL); }
  vb.box(w, 0.05, 0.05, 0, 1.4 + (rows - 1) * 0.42, -(rows - 1) * 0.62 - 0.1, METAL);
}
export function backstop(vb, w = 10, h = 5) {
  for (let k = 0; k <= 4; k++) { const a = (k / 4 - 0.5) * 1.2, x = Math.sin(a) * w / 2, z = -Math.cos(a) * w / 2 + w / 2; vb.box(0.12, h, 0.12, x, h / 2, z, METAL); }
  for (let k = 0; k < 4; k++) { const a0 = (k / 4 - 0.5) * 1.2, a1 = ((k + 1) / 4 - 0.5) * 1.2, x0 = Math.sin(a0) * w / 2, z0 = -Math.cos(a0) * w / 2 + w / 2, x1 = Math.sin(a1) * w / 2, z1 = -Math.cos(a1) * w / 2 + w / 2;
    vb.slab([x0, h - 0.05, z0], [x1, h - 0.05, z1], 0.06, 0.06, METAL); vb.slab([x0, h * 0.5, z0], [x1, h * 0.5, z1], h * 0.98, 0.012, S('lattice', '#a6adb3')); }
}
export function goalPosts(vb, kind = 'soccer') {
  if (kind === 'soccer') { for (const s of [-1, 1]) vb.box(0.12, 2.44, 0.12, s * 3.66, 1.22, 0, WHITE); vb.box(7.44, 0.12, 0.12, 0, 2.44, 0, WHITE); for (const s of [-1, 1]) vb.rod([s * 3.66, 2.44, 0], [s * 3.66, 0, -1.8], 0.03, '#d0d0d0'); vb.box(7.3, 2.3, 0.01, 0, 1.2, -0.95, '#e8e8e8', 0, 0.65); return; }
  vb.box(0.2, 3.2, 0.2, 0, 1.6, 0, '#ffd60a'); vb.box(5.64, 0.15, 0.15, 0, 3.05, 0, '#ffd60a'); for (const s of [-1, 1]) vb.box(0.12, 6, 0.12, s * 2.82, 6.05, 0, '#ffd60a');
}
export function scoreboard(vb, home = '#1d3557') {
  for (const s of [-1, 1]) vb.box(0.2, 4.2, 0.2, s * 2.2, 2.1, 0, METAL);
  vb.box(5.2, 2.2, 0.35, 0, 4.4, 0, home); vb.box(4.8, 1.4, 0.05, 0, 4.25, 0.18, '#101418');
  for (const [x, y] of [[-1.3, 4.4], [-0.7, 4.4], [0.7, 4.4], [1.3, 4.4]]) vb.box(0.4, 0.6, 0.02, x, y, 0.21, '#ffb703');
}
// race start: an inflatable arch (banner hung from it is a separate textured sign) and chequered flags
export function startArch(vb, span = 10, col = '#e63946') {
  for (const s of [-1, 1]) { vb.cyl(0.55, 0.65, 4.6, s * span / 2, 2.3, 0, CANVAS(col), 12); vb.box(1.4, 0.3, 1.4, s * span / 2, 0.15, 0, '#202020'); }
  vb.cyl(0.55, 0.55, span, 0, 4.85, 0, CANVAS(col), 12, 0, Math.PI / 2);
  for (const s of [-1, 1]) { vb.box(0.04, 2.2, 0.04, s * (span / 2 + 1.2), 1.1, 0.4, METAL); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) vb.box(0.2, 0.2, 0.02, s * (span / 2 + 1.2) + 0.12 + i * 0.2, 1.95 - j * 0.2, 0.4, (i + j) & 1 ? '#111' : '#f5f5f5'); }
}
// plants and trees
export function plumeria(vb, s = 1, r = rng(1)) {
  vb.push(0, 0, 0, r() * 6, s);
  const br = [[0, 1.2, 0, 0.18], [0.5, 2.1, 0.3, 0.12], [-0.6, 2.0, -0.2, 0.12], [0.1, 2.3, -0.6, 0.11], [-0.2, 2.4, 0.6, 0.11]];
  vb.cyl(0.13, 0.17, 1.3, 0, 0.65, 0, '#8b8178', 6);
  for (const [x, y, z, w] of br.slice(1)) { vb.rod([0, 1.2, 0], [x, y, z], w, '#8b8178', 5); vb.ball(0.55, x, y + 0.25, z, 'leaf|#3f7d3a', 1.2, 0.55, 1.2, 7, 4); for (let k = 0; k < 4; k++) vb.ball(0.09, x + (r() - 0.5) * 0.7, y + 0.45, z + (r() - 0.5) * 0.7, r() < 0.5 ? '#fff6e0' : '#ffd6e5', 1, 0.6, 1, 5, 3); }
  vb.pop();
}
// a leaf blade from (x, y, z), heading yaw a and rising at e (rad): length L, widest W, the tip sagging `sag` metres below
// the straight line, folded a little along the midrib, seen from both sides. shape(t) is the width along it (0 base, 1 tip)
const LANCE = (t) => Math.sin(Math.PI * Math.pow(t, 0.75));
function blade(vb, x, y, z, a, e, L, W, sag, col, n = 5, fold = 0.22, shape = LANCE) {
  const rows = [], P = [], N = [], v = new THREE.Vector3(), w = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    const t = i / n, hw = W * shape(t) / 2, cy = L * t * Math.sin(e) - sag * t * t, cz = L * t * Math.cos(e);
    rows.push([[-hw, cy + fold * hw, cz], [0, cy, cz], [hw, cy + fold * hw, cz]]);
  }
  const tri = (A, B, C) => {
    v.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]); w.set(C[0] - A[0], C[1] - A[1], C[2] - A[2]); nn.crossVectors(v, w).normalize();
    P.push(...A, ...B, ...C); for (let k = 0; k < 3; k++) N.push(nn.x, nn.y, nn.z);
    P.push(...A, ...C, ...B); for (let k = 0; k < 3; k++) N.push(-nn.x, -nn.y, -nn.z);              // the underside
  };
  for (let i = 0; i < n; i++) for (let h = 0; h < 2; h++) { const a0 = rows[i][h], b0 = rows[i][h + 1], a1 = rows[i + 1][h], b1 = rows[i + 1][h + 1]; tri(a0, a1, b1); tri(a0, b1, b0); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  vb.geo(g, col, mat(x, y, z, 0, a, 0));
}
// ti (kī): one to three canes, each topped by a spiral of strap leaves, the young ones upright, the old ones arching out
export function tiPlant(vb, s = 1, r = rng(2), col = 'leaf|#2f8a3b') {
  if (!col.includes('|')) col = 'leaf|' + col;
  const c0 = new THREE.Color(col.split('|')[1]), shade = (k) => 'leaf|#' + c0.clone().multiplyScalar(0.82 + 0.3 * k).getHexString();
  vb.push(0, 0, 0, r() * 6, s);
  const canes = r() < 0.55 ? 2 : r() < 0.6 ? 1 : 3;
  for (let i = 0; i < canes; i++) {
    const h = 0.75 + r() * 0.45 - i * 0.18, x = (r() - 0.5) * 0.3, z = (r() - 0.5) * 0.3;
    vb.rod([x * 0.3, 0, z * 0.3], [x, h, z], 0.022, '#6b5a44', 5);
    const n = 12;
    for (let k = 0; k < n; k++) {
      const young = k / (n - 1), L = 0.5 + r() * 0.2 - young * 0.12;
      blade(vb, x, h - 0.14 + young * 0.16, z, k * 2.4 + r() * 0.3, 0.1 + young * 1.2, L, 0.13, 0.24 * (1 - young) + 0.03, shade(r()), 3, 0.15);
    }
  }
  vb.pop();
}
// a banana clump (maiʻa): mother, daughter and keiki pseudostems, each crowned with long paddle leaves that rise and then
// hang (the oldest ones dry and brown); the tallest carries a hand of green fruit and the purple heart below it
const PADDLE = (t) => Math.min(1, t * 5) * Math.sqrt(Math.max(0, 1 - t ** 5));
export function bananaClump(vb, s = 1, r = rng(3)) {
  vb.push(0, 0, 0, r() * 6, s);
  for (const [x, z, h0] of [[0, 0, 3.0], [0.6, 0.3, 2.3], [-0.4, 0.55, 1.4]]) {
    const h = h0 * (0.9 + r() * 0.2);
    vb.cyl(0.07 + h * 0.025, 0.1 + h * 0.035, h, x, h / 2, z, 'leaf|#748f4c', 7);
    const n = Math.round(4 + h * 1.4);
    for (let k = 0; k < n; k++) {
      const young = k / (n - 1), L = (0.6 + h * 0.48) * (0.85 + r() * 0.2), dry = young < 0.2 && r() < 0.55;
      blade(vb, x, h - 0.08 + young * 0.18, z, k * 2.4 + r() * 0.4, 0.3 + young * 0.95, L, L * 0.3, L * (0.62 - young * 0.45), dry ? 'leaf|#8f7d3e' : k & 1 ? 'leaf|#5c9a38' : 'leaf|#69a944', 5, 0.1, PADDLE);
    }
    if (h > 2.4) {
      vb.rod([x, h - 0.15, z], [x + 0.38, h - 0.55, z + 0.12], 0.035, 'leaf|#748f4c');
      for (let t = 0; t < 4; t++) vb.ball(0.17 - t * 0.02, x + 0.4 + t * 0.03, h - 0.62 - t * 0.13, z + 0.12, 'leaf|#86b043', 1, 0.75, 1, 6, 3);
      vb.rod([x + 0.5, h - 1.05, z + 0.12], [x + 0.58, h - 1.5, z + 0.12], 0.012, 'leaf|#748f4c', 4);
      vb.geo(new THREE.ConeGeometry(0.08, 0.26, 7), '#6b1f3a', mat(x + 0.6, h - 1.62, z + 0.12, Math.PI, 0, 0));
    }
  }
  vb.pop();
}
export function bush(vb, s = 1, col = 'leaf|#356b2e', flower = null, r = rng(4)) {
  if (!col.includes('|')) col = 'leaf|' + col;
  vb.push(0, 0, 0, 0, s);
  for (let k = 0; k < 6; k++) { const a = k * 2.4, d = k ? 0.3 + r() * 0.12 : 0; vb.ball(k ? 0.34 + r() * 0.1 : 0.48, Math.cos(a) * d, k ? 0.36 + r() * 0.22 : 0.5, Math.sin(a) * d, col, 1.1, 0.85, 1.1, 6, 4); }
  if (flower) for (let k = 0; k < 9; k++) { const a = r() * 6.28, d = 0.2 + r() * 0.35; vb.geo(new THREE.CylinderGeometry(0.07, 0.02, 0.06, 6), flower, mat(Math.cos(a) * d, 0.45 + r() * 0.4, Math.sin(a) * d, (r() - 0.5) * 0.8, 0, (r() - 0.5) * 0.8)); }
  vb.pop();
}
export function cookPine(vb, h = 22, r = rng(5)) {
  vb.cyl(0.18, 0.35, h, 0, h / 2, 0, '#6b5444', 6);
  for (let k = 0; k < 14; k++) { const y = h * (0.25 + 0.72 * k / 14), w = (1 - k / 14) * 1.6 + 0.4; vb.cyl(w * 0.2, w, 0.9, (r() - 0.5) * 0.3, y, (r() - 0.5) * 0.3, 'leaf|#2e5a34', 6); }
}
// Kona coffee (drawn only when the tree atlas is missing; sets use the atlas shrub): a rounded leafy bush in clumps,
// red and green cherries tucked along the edges
export function coffeeShrub(vb, r = rng(6)) {
  vb.cyl(0.025, 0.04, 0.5, 0, 0.25, 0, '#5a4636', 5);
  for (const [y, n, rad, d] of [[0.5, 4, 0.34, 0.26], [0.9, 4, 0.3, 0.22], [1.25, 3, 0.24, 0.15], [1.5, 1, 0.2, 0]]) {
    for (let k = 0; k < n; k++) { const a = k / n * 6.28 + y * 2 + r() * 0.5; vb.ball(rad, Math.cos(a) * d, y + (r() - 0.5) * 0.08, Math.sin(a) * d, k & 1 ? 'leaf|#24522a' : 'leaf|#2d6230', 1.1, 0.8, 1.1, 5, 3); }
    if (n > 1) for (let c = 0; c < 2; c++) { const a = r() * 6.28; vb.ball(0.04, Math.cos(a) * (d + rad * 0.8), y - 0.1, Math.sin(a) * (d + rad * 0.8), r() < 0.65 ? '#b3202a' : 'leaf|#6f9a32', 1.3, 1, 1.3, 4, 3); }
  }
}
// a rose bush: two leafy mounds and a handful of open cups of colour
export function roseBush(vb, r = rng(7), col = '#e0407a') {
  for (let k = 0; k < 4; k++) { const a = k * 1.9 + r(), d = k ? 0.16 : 0; vb.ball(k ? 0.2 + r() * 0.06 : 0.27, Math.cos(a) * d, k ? 0.3 + r() * 0.25 : 0.38, Math.sin(a) * d, k & 1 ? 'leaf|#2f5d2a' : 'leaf|#376b31', 1.1, 0.9, 1.1, 5, 3); }
  for (let k = 0; k < 6; k++) {
    const a = r() * 6.28, d = 0.12 + r() * 0.2, y = 0.5 + r() * 0.32, c = k % 3 ? col : '#ffd1dc', x = Math.cos(a) * d, z = Math.sin(a) * d;
    vb.geo(new THREE.CylinderGeometry(0.055, 0.02, 0.06, 5), c, mat(x, y, z, (r() - 0.5) * 0.6, 0, (r() - 0.5) * 0.6)); vb.ball(0.028, x, y + 0.02, z, c, 1, 0.8, 1, 4, 2);
  }
}
// a kalo (taro) plant: long stalks, each holding a big heart-shaped leaf tipped down and cupped a little at the centre
const HEART = [[0, 1], [0.42, 0.62], [0.55, 0.15], [0.47, -0.32], [0.18, -0.38], [0, -0.12], [-0.18, -0.38], [-0.47, -0.32], [-0.55, 0.15], [-0.42, 0.62]];
function heartLeaf(vb, x, y, z, a, tip, size, col) {
  const P = [], N = [], c = [0, -0.06 * size, 0.08 * size], v = new THREE.Vector3(), w = new THREE.Vector3(), nn = new THREE.Vector3();
  const pt = (k) => [HEART[k][0] * size, 0, HEART[k][1] * size];
  for (let k = 0; k < HEART.length; k++) {
    const A = c, B = pt((k + 1) % HEART.length), C = pt(k);
    v.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]); w.set(C[0] - A[0], C[1] - A[1], C[2] - A[2]); nn.crossVectors(v, w).normalize(); if (nn.y < 0) nn.negate();
    P.push(...A, ...B, ...C); for (let i = 0; i < 3; i++) N.push(nn.x, nn.y, nn.z);
    P.push(...A, ...C, ...B); for (let i = 0; i < 3; i++) N.push(-nn.x, -nn.y, -nn.z);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  vb.geo(g, col, mat(x, y, z, tip, a, 0));
}
export function taroPlant(vb, r = rng(8)) {
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * 6.28 + r() * 0.5, len = 0.55 + r() * 0.35, lean = 0.22 + r() * 0.25, tx = Math.sin(a) * len * lean, tz = Math.cos(a) * len * lean;
    vb.rod([0, 0, 0], [tx, len, tz], 0.014, 'leaf|#6f8f4a', 4);
    heartLeaf(vb, tx, len, tz, a, 0.45 + r() * 0.45, 0.4 + r() * 0.18, k & 1 ? 'leaf|#5a9a4c' : 'leaf|#66a657');
  }
}
export function ohia(vb, s = 1, r = rng(9)) {
  vb.push(0, 0, 0, r() * 6, s); vb.cyl(0.12, 0.2, 2.2, 0, 1.1, 0, '#5a4a3c', 6);
  for (let k = 0; k < 5; k++) { const x = (r() - 0.5) * 1.6, z = (r() - 0.5) * 1.6, y = 2.4 + r() * 1.2; vb.rod([0, 1.8, 0], [x, y, z], 0.07, '#5a4a3c'); vb.ball(0.7, x, y + 0.2, z, 'leaf|#5c7a4a', 1, 0.6, 1, 7, 4); for (let j = 0; j < 3; j++) vb.ball(0.1, x + (r() - 0.5) * 0.8, y + 0.5, z + (r() - 0.5) * 0.8, '#d7263d', 1, 0.7, 1, 5, 3); }
  vb.pop();
}
// harbour: a timber pier along local +z from the shore (y = deck height above the water); pilings to the seabed
export function pier(vb, len = 30, w = 2.6, deck = 1.4) {
  vb.box(w, 0.16, len, 0, deck, len / 2, S('wood', '#8a7a66'));
  for (let k = 0; k <= Math.round(len / 3); k++) { const z = k * len / Math.round(len / 3); for (const s of [-1, 1]) { vb.cyl(0.16, 0.16, deck + 3.2, s * (w / 2 - 0.05), deck - (deck + 3.2) / 2 + 0.15, z, S('wood', '#5d4b3a'), 6); } if (k % 2 === 0) for (const s of [-1, 1]) vb.cyl(0.07, 0.09, 0.22, s * (w / 2 - 0.25), deck + 0.19, z + 0.4, '#3d3d3d', 6); }
  for (const s of [-1, 1]) vb.box(0.12, 0.12, len, s * (w / 2 - 0.06), deck + 0.15, len / 2, S('wood', '#6f5d49'));
}
export function fishingPole(vb, ry = 0) { vb.push(0, 0, 0, ry); vb.rod([0, 0, 0], [0, 2.6, 1.6], 0.018, '#202020', 4); vb.cyl(0.04, 0.04, 0.08, 0, 0.5, 0.31, '#9c9c9c', 6, 0, Math.PI / 2); vb.pop(); }
// boat ramp: a concrete slipway into the water along +z
export function boatRamp(vb, len = 18, w = 7) { vb.slab([0, 0.05, -1], [0, -1.8, len], w, 0.25, S('concrete', '#a9a397')); for (const s of [-1, 1]) vb.slab([s * (w / 2 + 0.3), 0.15, -1], [s * (w / 2 + 0.3), -1.6, len], 0.35, 0.35, S('concrete', '#8f897e')); }
export function trailer(vb) {      // an empty boat trailer, tongue toward +x
  for (const s of [-1, 1]) { wheel(vb, -0.6, 0.3, s * 0.78, 0.3, 0.18, s, METAL); vb.box(0.72, 0.06, 0.26, -0.6, 0.66, s * 0.78, '#2b2d30'); }
  for (const s of [-1, 1]) vb.box(5, 0.12, 0.12, 0, 0.45, s * 0.55, METAL);
  for (const x of [-2.45, 0.9]) vb.box(0.12, 0.12, 1.22, x, 0.45, 0, METAL);
  vb.box(1.4, 0.12, 0.12, 2.9, 0.45, 0, METAL);
  for (const s of [-1, 1]) vb.box(3.2, 0.1, 0.14, -0.9, 0.62, s * 0.4, S('canvas', '#3a3a3a'));          // carpeted bunks
  vb.box(0.1, 0.8, 0.1, 2.3, 0.85, 0, METAL); vb.cyl(0.08, 0.08, 0.22, 2.3, 1.15, 0, '#1d3557', 8, Math.PI / 2);   // winch post
  for (const s of [-1, 1]) vb.box(0.05, 0.14, 0.3, -2.53, 0.55, s * 0.45, '#d62828');
}
export function carport(vb, w = 3.6, d = 6, col = '#7a2e2e') { for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) vb.box(0.12, 2.4, 0.12, x, 1.2, z, WHITE); vb.slab([0, 2.55, -d / 2 - 0.2], [0, 2.4, d / 2 + 0.2], w + 0.5, 0.08, CORR(col)); vb.box(w, 0.08, d, 0, 0.04, 0, CONCRETE); }
export function mailbox(vb, col = '#3a3a3a') { vb.box(0.1, 1.05, 0.1, 0, 0.52, 0, WOOD2); vb.box(0.24, 0.24, 0.5, 0, 1.15, 0, col); vb.cyl(0.12, 0.12, 0.5, 0, 1.27, 0, col, 8, Math.PI / 2); vb.box(0.03, 0.18, 0.06, 0.13, 1.25, -0.15, '#d62828'); }
export function slippers(vb, n = 3, r = rng(10)) { for (let k = 0; k < n; k++) for (const s of [-1, 1]) { const c = ['#1d3557', '#e63946', '#2a9d8f', '#f4a261'][k % 4]; vb.box(0.1, 0.02, 0.27, k * 0.32 + s * 0.065 + (r() - 0.5) * 0.04, 0.01, (r() - 0.5) * 0.08, c, (r() - 0.5) * 0.5); } }
// a waʻa (outrigger canoe) on a rack: hull, ama (float) and the two ʻiako booms
export function canoeRack(vb, col = '#2d2d2d') {
  for (const x of [-2.6, 2.6]) { vb.box(0.1, 0.9, 0.1, x, 0.45, -0.5, WOOD2); vb.box(0.1, 0.9, 0.1, x, 0.45, 0.5, WOOD2); vb.box(0.1, 0.1, 1.2, x, 0.9, 0, WOOD2); }
  // the club's six-seater on the rack, along x, the ama out on -z (v77: it was a long ball with a box on it)
  vb.geo(waaBody(col, { deck: '#e9e2d0' }).build(), '#ffffff', new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, 1.2, 0), true);
}
// a lei stand: a table under a canopy with a rack of lei hanging in loops (the lei themselves are strung separately)
export function leiStand(vb, col = '#f2e8cf') { canopy(vb, 3, 2.4, col, 2.3); vb.box(2.6, 0.06, 0.9, 0, 0.82, 0.55, S('canvas', '#f6f1e7')); for (const x of [-1.2, 1.2]) vb.box(0.06, 0.82, 0.8, x, 0.41, 0.55, WOOD2); vb.box(2.8, 0.05, 0.05, 0, 1.95, -0.6, WOOD2); for (const x of [-1.35, 1.35]) vb.box(0.05, 1.95, 0.05, x, 0.98, -0.6, WOOD2); }
// a coffee drying deck (hoshidana): a raised plank deck with a pitched roof on rails that rolls back over it
export function hoshidana(vb) {
  for (let x = -4; x <= 4; x += 2) for (const z of [-2.2, 2.2]) vb.box(0.18, 1.2, 0.18, x, 0.6, z, S('wood', '#6a5a48'));
  vb.box(9, 0.12, 4.8, 0, 1.25, 0, S('wood', '#9a8466')); vb.box(8.6, 0.05, 4.4, 0, 1.33, 0, S('stone', '#5a2b1f'));       // cherries drying
  for (let x = -4; x <= 4; x += 4) for (const z of [-2.35, 2.35]) vb.box(0.12, 1.4, 0.12, x + 5.2, 1.95, z, S('wood', '#6a5a48'));
  vb.slab([5.2, 3.35, -2.6], [5.2, 4.05, 0], 9.4, 0.08, CORR('#8a2c22')); vb.slab([5.2, 3.35, 2.6], [5.2, 4.05, 0], 9.4, 0.08, CORR('#8a2c22'));
}
export function burlapBags(vb, n = 4) { for (let k = 0; k < n; k++) vb.ball(0.3, (k % 2) * 0.55 - 0.27, 0.27 + Math.floor(k / 2) * 0.42, (k % 3) * 0.05, S('canvas', '#b89a6a'), 1.25, 0.9, 0.9, 7, 4); }
export function shadeHouse(vb, w = 10, d = 6, h = 2.6) {
  for (let x = -w / 2; x <= w / 2 + 0.01; x += w / 4) for (const z of [-d / 2, d / 2]) vb.box(0.08, h, 0.08, x, h / 2, z, METAL);
  vb.box(w, 0.04, d, 0, h, 0, S('canvas', '#3f4a3f')); for (const s of [-1, 1]) vb.box(w, h * 0.6, 0.02, 0, h * 0.7, s * d / 2, S('canvas', '#46524a'));
}
export function waterTrough(vb) { vb.box(2.2, 0.55, 0.7, 0, 0.28, 0, METAL); vb.box(2.05, 0.02, 0.55, 0, 0.5, 0, '#4b7a8c'); }
export function hayBales(vb, n = 3) { for (let k = 0; k < n; k++) vb.box(1.1, 0.45, 0.5, (k % 2) * 1.15, 0.23 + Math.floor(k / 2) * 0.45, Math.floor(k / 2) * 0.1, S('canvas', '#d8b75a')); }
export function railing(vb, len, h = 1.05) { const n = Math.max(1, Math.round(len / 2)); for (let k = 0; k <= n; k++) vb.box(0.07, h, 0.07, -len / 2 + k * len / n, h / 2, 0, S('metal', '#4a4a4a')); for (const y of [h - 0.03, h * 0.5]) vb.box(len, 0.05, 0.05, 0, y, 0, S('metal', '#4a4a4a')); }
// a Ferris wheel (Punahou Carnival), facing ±z
export function ferrisWheel(vb, R = 9, r = rng(11)) {
  const hub = R + 1.6;
  for (const s of [-1, 1]) { vb.rod([s * 1.2, 0, -3.2], [s * 1.0, hub, 0], 0.18, S('metal', '#d9d9d9')); vb.rod([s * 1.2, 0, 3.2], [s * 1.0, hub, 0], 0.18, S('metal', '#d9d9d9')); }
  vb.cyl(0.35, 0.35, 2.2, 0, hub, 0, S('metal', '#c0c0c0'), 10, 0, Math.PI / 2);
  for (const s of [-0.9, 0.9]) { for (let k = 0; k < 24; k++) { const a0 = k / 24 * 6.283, a1 = (k + 1) / 24 * 6.283; vb.rod([s, hub + Math.sin(a0) * R, Math.cos(a0) * R], [s, hub + Math.sin(a1) * R, Math.cos(a1) * R], 0.08, '#f4f4f4', 4); }
    for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283; vb.rod([s, hub, 0], [s, hub + Math.sin(a) * R, Math.cos(a) * R], 0.04, '#f4f4f4', 4); } }
  const cols = ['#e63946', '#ffb703', '#2a9d8f', '#3a86ff', '#ff7eb6', '#8338ec'];
  for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283, y = hub + Math.sin(a) * R, z = Math.cos(a) * R; vb.box(1.4, 0.9, 1.1, 0, y - 0.75, z, cols[k % 6]); vb.box(1.5, 0.1, 1.2, 0, y - 0.25, z, '#f4f4f4'); vb.rod([0, y - 0.2, z], [0, y, z], 0.04, '#cccccc', 4); }
}
export function striped(vb, w, d, h, a = '#e63946', b = '#ffffff') {   // a striped carnival tent
  for (let k = 0; k < 8; k++) { const t0 = k / 8 * Math.PI * 2; vb.geo(new THREE.CylinderGeometry(0.01, Math.max(w, d) * 0.6, h * 0.45, 2, 1, true, t0, Math.PI / 4), CANVAS(k & 1 ? a : b), mat(0, h * 0.78, 0, 0, 0, 0, 1, 1, d / w)); }
  vb.geo(new THREE.CylinderGeometry(Math.max(w, d) * 0.6, Math.max(w, d) * 0.6, h * 0.55, 8, 1, true), CANVAS(b), mat(0, h * 0.275, 0, 0, 0, 0, 1, 1, d / w));
}
// a one-person outrigger canoe (OC1), drawn upright along local +z: lofted hull with rocker and sheer, a deck with a
// footwell, two curved ʻiako out to the ama. Used rolled over for the Kaʻiwi Channel rescue (it was a plain box)
export function outriggerCanoe(vb, hull = '#f2c230', deck = '#f4f1e8', ama = '#1e1f22') {
  const N = 26, M = 10, L = 6.6, skin = [], top = [];
  const sec = (t) => {
    const w = 0.24 * Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.55), yb = 0.13 * (1 - Math.sin(Math.PI * t)) ** 1.5, yd = 0.3 + 0.13 * Math.abs(2 * t - 1) ** 3, z = -L / 2 + L * t;
    const ring = []; for (let k = 0; k <= M; k++) { const a = Math.PI * k / M; ring.push([-w * Math.cos(a), yd - (yd - yb) * Math.pow(Math.sin(a), 0.8), z]); }
    return { ring, w, yd, z };
  };
  const S0 = []; for (let i = 0; i <= N; i++) S0.push(sec(i / N));
  for (let i = 0; i < N; i++) {
    const A = S0[i], B = S0[i + 1];
    for (let k = 0; k < M; k++) { const a0 = A.ring[k], a1 = A.ring[k + 1], b0 = B.ring[k], b1 = B.ring[k + 1]; skin.push(...a0, ...b0, ...a1, ...a1, ...b0, ...b1); }
    top.push(-A.w, A.yd, A.z, A.w, A.yd, A.z, -B.w, B.yd, B.z, A.w, A.yd, A.z, B.w, B.yd, B.z, -B.w, B.yd, B.z);   // deck, faces up
  }
  const geo = (arr) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); g.computeVertexNormals(); return g; };
  vb.geo(geo(skin), S('paint', hull)); vb.geo(geo(top), S('paint', deck));
  vb.box(0.3, 0.03, 0.85, 0, 0.315, -0.15, '#2b2b2b');                                   // footwell
  vb.box(0.4, 0.035, 0.03, 0, 0.32, 0.9, S('paint', '#d62828')); vb.box(0.4, 0.035, 0.03, 0, 0.32, -1.7, S('paint', '#d62828'));   // pin-stripes
  const AX = 1.65, AY = 0.16;
  vb.cyl(0.085, 0.085, 1.9, AX, AY, 0, S('paint', ama), 8, Math.PI / 2);                 // ama
  for (const s of [-1, 1]) vb.cone(0.085, 0.38, AX, AY + 0.03 * (s + 1) * 0.5, s * 1.14, S('paint', ama), 8, s * Math.PI / 2);
  for (const z of [0.95, -0.5]) {                                                         // ʻiako: up off the deck, out and down to the ama
    const P = [[0.12, 0.33, z], [0.6, 0.52, z], [1.18, 0.48, z], [AX, AY + 0.07, z]];
    for (let k = 0; k < 3; k++) vb.rod(P[k], P[k + 1], 0.028, S('metal', '#c9ccd0'), 6);
  }
  return vb;
}
export function paddle(vb) { vb.rod([0, 0, -0.62], [0, 0, 0.52], 0.016, '#1c1c1c', 6); vb.box(0.2, 0.025, 0.46, 0, 0, 0.74, S('paint', '#d62828')); vb.box(0.11, 0.03, 0.03, 0, 0, -0.62, '#1c1c1c'); return vb; }
export function buoy(vb, col = '#ff6b1a') { vb.ball(0.4, 0, 0.1, 0, col, 1, 0.8, 1, 8, 5); vb.cyl(0.03, 0.03, 0.9, 0, 0.6, 0, '#cccccc', 4); }
export function interpretiveSignBase(vb) { for (const s of [-1, 1]) vb.box(0.1, 0.9, 0.1, s * 0.6, 0.45, 0, '#5b4636'); }
// a parked motorcycle on its side stand (front = +z)
export function motorbike(vb, col = '#d62828') {
  for (const z of [0.72, -0.7]) {                                     // knobby tyre, rim, hub: the axle runs across (x)
    vb.geo(new THREE.TorusGeometry(0.3, 0.085, 6, 16), TYRE, mat(0, 0.385, z, 0, Math.PI / 2, 0));
    vb.cyl(0.235, 0.235, 0.02, 0, 0.385, z, S('metal', '#b9bec4'), 12, 0, Math.PI / 2); vb.cyl(0.06, 0.06, 0.16, 0, 0.385, z, '#2b2d30', 8, 0, Math.PI / 2);
  }
  for (const s of [-1, 1]) vb.rod([s * 0.07, 0.385, 0.72], [s * 0.07, 1.02, 0.5], 0.028, CHROME);
  vb.rod([0, 0.385, -0.7], [0, 0.6, -0.1], 0.04, S('metal', '#2b2d30')); vb.box(0.22, 0.28, 0.42, 0, 0.56, 0.05, S('metal', '#3a3d42'));
  vb.cyl(0.05, 0.045, 0.62, 0.16, 0.66, -0.4, CHROME, 8, Math.PI / 2 - 0.3);
  vb.ball(0.2, 0, 0.92, 0.28, col, 1.0, 0.75, 1.5, 10, 6); vb.box(0.24, 0.07, 0.75, 0, 0.94, -0.28, '#1d1d1d');
  for (const s of [-1, 1]) vb.box(0.03, 0.18, 0.45, s * 0.13, 0.8, -0.3, col);
  vb.box(0.22, 0.19, 0.03, 0, 1.0, 0.62, WHITE); vb.slab([0, 0.74, 0.62], [0, 0.8, 0.98], 0.16, 0.02, col); vb.slab([0, 0.95, -0.62], [0, 1.02, -1.02], 0.18, 0.02, col);
  vb.rod([-0.32, 1.12, 0.48], [0.32, 1.12, 0.48], 0.02, '#202226'); for (const s of [-1, 1]) vb.cyl(0.025, 0.025, 0.12, s * 0.27, 1.12, 0.48, '#151515', 6, 0, Math.PI / 2);
  vb.rod([-0.05, 0.45, -0.05], [-0.28, 0.02, 0.0], 0.018, '#303030');
}
// a stack of white fish boxes with ice, and a hand cart
export function fishBoxes(vb) { for (let k = 0; k < 3; k++) { vb.box(0.8, 0.3, 0.5, (k % 2) * 0.1, 0.15 + k * 0.31, 0, '#f4f7f8'); } vb.box(0.72, 0.03, 0.42, 0.1, 0.95, 0, '#cfe8ef'); }
// beach umbrella and a folding chair
export function umbrella(vb, col = '#ff6b6b', col2 = '#ffffff') { vb.rod([0, 0, 0], [0.15, 2.2, 0], 0.025, S('metal', '#e8e8e8')); for (let k = 0; k < 8; k++) vb.geo(new THREE.CylinderGeometry(0.02, 1.15, 0.35, 2, 1, true, k * Math.PI / 4, Math.PI / 4), CANVAS(k & 1 ? col : col2), mat(0.15, 2.15, 0)); }
export function beachChair(vb, col = '#2a9d8f') { vb.slab([0, 0.18, -0.35], [0, 0.18, 0.35], 0.55, 0.03, CANVAS(col)); vb.slab([0, 0.18, -0.35], [0, 0.75, -0.6], 0.55, 0.03, CANVAS(col)); for (const s of [-1, 1]) vb.rod([s * 0.27, 0, 0.3], [s * 0.27, 0.18, 0.3], 0.015, S('metal', '#d0d0d0')); }
export function shower(vb) { vb.box(0.15, 2.4, 0.15, 0, 1.2, 0, S('chrome', '#c9c9c9')); vb.rod([0, 2.3, 0], [0, 2.35, 0.45], 0.03, S('chrome', '#c9c9c9')); vb.cyl(0.1, 0.06, 0.06, 0, 2.3, 0.45, S('metal', '#9a9a9a'), 8); vb.box(1.2, 0.08, 1.2, 0, 0.04, 0, CONCRETE); }

// ---------- beach, water and event extras ----------
// sit-on-top kayak on the sand with its paddle across the cockpit (Kailua's kayaks out to the Mokulua islets)
export function kayak(vb, col = '#ffd60a') {
  vb.ball(1, 0, 0.16, 0, col, 0.37, 0.16, 1.95, 12, 6);
  vb.box(0.42, 0.05, 0.62, 0, 0.29, 0.2, '#1d1d1d'); vb.box(0.36, 0.05, 0.45, 0, 0.29, -0.75, '#1d1d1d');
  vb.rod([-1.05, 0.37, 0.42], [1.05, 0.37, 0.28], 0.016, '#2b2b2b', 5);
  for (const s of [-1, 1]) vb.box(0.44, 0.02, 0.17, s * 1.2, 0.37, s > 0 ? 0.27 : 0.43, '#f4f4f4');
}
// bodyboard lying on the sand: short, wide, slick bottom, coiled leash
export function bodyboard(vb, col = '#3a86ff') { vb.ball(1, 0, 0.035, 0, col, 0.29, 0.03, 0.53, 10, 4); vb.ball(1, 0, 0.05, 0, '#f4f4f4', 0.25, 0.012, 0.47, 10, 4); vb.cyl(0.07, 0.07, 0.02, 0.08, 0.07, -0.36, '#111111', 10, 0, 0, 0, true); }
// a photographer's tripod with a long white telephoto lens (Pipeline's sand is lined with them in winter)
export function tripodCam(vb) {
  for (const a of [0.4, 2.5, 4.6]) vb.rod([0, 1.32, 0], [Math.sin(a) * 0.42, 0, Math.cos(a) * 0.42], 0.014, '#1f1f1f', 4);
  vb.box(0.15, 0.13, 0.17, 0, 1.43, -0.06, '#151515'); vb.cyl(0.065, 0.075, 0.62, 0, 1.45, 0.3, '#e7e5df', 10, Math.PI / 2); vb.cyl(0.08, 0.08, 0.07, 0, 1.45, 0.63, '#151515', 10, Math.PI / 2);
}
// the floating light board of the Kona night manta snorkel: a foam float with lights shining down and a rope rail to hold
export function lightBoard(vb) {
  vb.box(2.4, 0.16, 1.2, 0, 0.04, 0, '#f4f4f0'); vb.box(2.46, 0.05, 1.26, 0, -0.06, 0, '#1d3557');
  for (const x of [-0.8, 0, 0.8]) for (const z of [-0.32, 0.32]) vb.cyl(0.11, 0.11, 0.05, x, 0.14, z, '#fff3b0', 8);
  for (const s of [-1, 1]) { vb.rod([-1.25, 0.12, s * 0.66], [1.25, 0.12, s * 0.66], 0.02, '#ffb703', 4); vb.rod([s * 1.25, 0.12, -0.66], [s * 1.25, 0.12, 0.66], 0.02, '#ffb703', 4); }
}
// drag-strip starting lights ("the tree"): pre-stage, stage, three ambers, green, red, for both lanes
export function dragTree(vb) {
  vb.box(1.1, 0.5, 0.6, 0, 0.25, 0, '#3a3a3a'); vb.box(0.16, 3.3, 0.16, 0, 1.65, 0, '#2b2d30'); vb.box(0.86, 1.62, 0.16, 0, 2.55, 0, '#161616');
  ['#f8f8f8', '#f8f8f8', '#ffb703', '#ffb703', '#ffb703', '#38b000', '#d00000'].forEach((c, i) => { for (const s of [-1, 1]) vb.cyl(0.085, 0.085, 0.05, s * 0.22, 3.23 - i * 0.22, 0.09, c, 8, Math.PI / 2); });
}
// a paniolo hitching rail, posts worn smooth (Makawao's ranching main street)
export function hitchRail(vb, len = 3.2) { for (const x of [-len / 2, len / 2]) vb.box(0.16, 1.15, 0.16, x, 0.57, 0, WOOD2); vb.box(len + 0.3, 0.1, 0.12, 0, 1.0, 0, WOOD); vb.box(len + 0.1, 0.08, 0.1, 0, 0.55, 0, WOOD2); }
// sun-bleached driftwood logs on the sand
export function driftwood(vb, r = rng(12)) { for (let k = 0; k < 3; k++) { const a = r() * 6.28, L = 1.2 + r() * 2.6, x = (r() - 0.5) * 2.2, z = (r() - 0.5) * 2.2, t = 0.07 + r() * 0.09; vb.rod([x - Math.sin(a) * L / 2, t, z - Math.cos(a) * L / 2], [x + Math.sin(a) * L / 2, t + r() * 0.08, z + Math.cos(a) * L / 2], t, S('stone', '#cbbfac'), 6); } }
// amateur telescope on a tripod (the public stargazing at the visitor station below the summit)
export function telescope(vb) {
  for (const a of [0, 2.09, 4.19]) vb.rod([0, 1.0, 0], [Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5], 0.02, '#2b2b2b', 4);
  vb.box(0.16, 0.2, 0.16, 0, 1.08, 0, '#2b2b2b'); vb.cyl(0.13, 0.13, 1.05, 0, 1.38, 0.1, '#f1f1f1', 12, -0.75); vb.cyl(0.14, 0.14, 0.1, 0, 1.69, 0.47, '#1a1a1a', 12, -0.75);
}
// airport baggage cart with a couple of bags
export function baggageCart(vb) {
  vb.box(1.4, 0.08, 2.2, 0, 0.42, 0, METAL); for (const x of [-0.55, 0.55]) for (const z of [-0.85, 0.85]) vb.cyl(0.17, 0.17, 0.1, x, 0.17, z, DARK, 10, 0, Math.PI / 2);
  for (const x of [-0.7, 0.7]) vb.box(0.05, 0.9, 2.2, x, 0.9, 0, METAL); vb.rod([0, 0.4, 1.1], [0, 0.35, 1.9], 0.03, DARK, 4);
  vb.box(0.5, 0.65, 0.3, -0.3, 0.78, -0.4, '#1d3557'); vb.box(0.45, 0.55, 0.28, 0.3, 0.74, 0.3, '#9d0208'); vb.box(0.4, 0.3, 0.6, 0.1, 0.62, -0.95, '#3d405b');
}
// a glass-topped display case on a table (Niʻihau shell lei are kept in cases, not hung out in the wind)
export function displayCase(vb) { picnicTable(vb, '#7a5c3e'); vb.box(1.6, 0.12, 0.7, 0, 0.84, 0, '#3b2a1a'); vb.box(1.56, 0.02, 0.66, 0, 0.91, 0, S('canvas', '#efe8d8')); vb.box(1.6, 0.2, 0.7, 0, 1.0, 0, S('glass', '#cfe3ea')); }
// a reef-grounded concrete fuel barge, upright and rust-streaked (Lānaʻi's Shipwreck Beach); length along z
export function wreck(vb, L = 114, B = 17, r = rng(14)) {
  const C = S('concrete', '#857767'), C2 = S('concrete', '#76695b'), R1 = S('stone', '#8b4a2b'), R2 = S('stone', '#6b3a22'), D = S('concrete', '#5d544a'), H = '#1e1a17';
  vb.box(B, 9.5, L * 0.86, 0, 1.25, -L * 0.04, C);                      // hull: bottom on the reef, about 6 m showing
  vb.ball(1, 0, 1.25, L * 0.39, C, B / 2, 4.75, L * 0.11, 12, 6);         // bow
  vb.box(B + 0.3, 0.55, L * 0.86, 0, 6.1, -L * 0.04, D);                  // deck edge
  for (let k = 0; k < 30; k++) { const z = (r() - 0.5) * L * 0.8, h = 1.5 + r() * 4.5, s = r() < 0.5 ? -1 : 1; vb.box(0.16, h, 0.5 + r() * 2.6, s * (B / 2 + 0.05), 6 - h / 2, z, r() < 0.55 ? R1 : R2); }
  for (let k = 0; k < 9; k++) { const s = r() < 0.5 ? -1 : 1; vb.box(0.2, 1.1 + r() * 1.4, 1.4 + r() * 2.4, s * (B / 2 + 0.07), 1.6 + r() * 2.6, (r() - 0.5) * L * 0.72, H); }
  vb.box(B * 0.7, 4.4, 10, 0, 8.6, -L * 0.36, C2); vb.box(B * 0.74, 0.4, 10.6, 0, 10.9, -L * 0.36, D);
  for (let k = 0; k < 5; k++) vb.box(1.0, 0.9, 0.2, -B * 0.28 + k * B * 0.14, 9.2, -L * 0.36 + 5.05, H);
  for (let k = 0; k < 5; k++) vb.cyl(0.45, 0.45, B * 0.86, 0, 6.75, -L * 0.22 + k * L * 0.12, '#6e5f52', 8, 0, Math.PI / 2);
  vb.cyl(0.35, 0.5, 8, 0, 10.4, L * 0.22, '#5e4a3a', 8); vb.rod([0, 13.5, L * 0.22], [0, 7, L * 0.33], 0.18, '#5e4a3a', 6);
}
// a red-and-white EMERGENCY sign block, a kalo crate, a bucket of cut flowers
export function kaloCrate(vb, r = rng(15)) { crate(vb, 1, '#8a6440'); for (let k = 0; k < 7; k++) vb.ball(0.1, (r() - 0.5) * 0.4, 0.47 + r() * 0.06, (r() - 0.5) * 0.28, '#6b4a33', 1, 1.3, 1, 6, 4); }
export function flowerBucket(vb, col = '#e0407a', r = rng(16)) { vb.cyl(0.17, 0.14, 0.36, 0, 0.18, 0, '#2a6f97', 10); for (let k = 0; k < 9; k++) { const x = (r() - 0.5) * 0.24, z = (r() - 0.5) * 0.24; vb.rod([x * 0.3, 0.3, z * 0.3], [x, 0.78, z], 0.008, '#2f5d2a', 3); vb.ball(0.045, x, 0.8, z, col, 1, 0.9, 1, 6, 4); } }

// ---------- the most-seen pieces, built with some care ----------
// a road wheel on an axle along z: tyre, rim face and hub; side = which way its outer face looks (+1: +z)
function wheel(vb, x, y, z, r, w, side, rim = CHROME) {
  vb.cyl(r, r, w, x, y, z, TYRE, 12, Math.PI / 2);
  vb.cyl(r * 0.6, r * 0.6, 0.02, x, y, z + side * (w / 2 + 0.006), rim, 10, Math.PI / 2);
  vb.cyl(r * 0.18, r * 0.24, 0.05, x, y, z + side * (w / 2 + 0.03), METAL, 6, Math.PI / 2);
}
// the game's own pickup (the sculpted body the parked cars use), painted; it faces +x like the trucks here
let PICKUP = null;
export const BED = { x: -1.5, y: 1.12 };                      // middle of the load bed, in the pickup's frame
export function pickup(vb, col = '#b0b7bf') { vb.push(0, 0, 0, Math.PI / 2, 1, true); vb.mesh(PICKUP || (PICKUP = carGeo(1, 1)), col); vb.pop(); }
// an ambulance (van cab and box module) or a pumper fire engine, facing +x
export function emergencyTruck(vb, kind = 'ambulance') {
  const fire = kind === 'fire', red = '#c1121f', white = '#f4f4f2', L = fire ? 9.2 : 6.8, half = L / 2;
  vb.box(L - 0.7, 0.24, 1.0, -0.1, 0.62, 0, DARK);                                           // frame rails
  const fx = half - (fire ? 1.35 : 1.15), rx = fire ? [-half + 1.7, -half + 3.0] : [-half + 1.5];
  for (const s of [-1, 1]) { wheel(vb, fx, 0.5, s * 1.02, 0.5, 0.3, s); for (const x of rx) { wheel(vb, x, 0.5, s * 0.86, 0.5, 0.28, s); wheel(vb, x, 0.5, s * 1.16, 0.5, 0.28, s); } }
  if (!fire) {
    const hood = half - 0.38, cab = half - 1.45;
    vb.box(0.76, 0.6, 2.05, hood, 1.05, 0, white);                                             // hood
    vb.box(1.5, 1.55, 2.15, cab, 1.52, 0, white);                                              // cab
    vb.slab([half - 0.76, 1.36, 0], [half - 1.2, 2.18, 0], 1.95, 0.05, GLASS);                 // windscreen
    for (const s of [-1, 1]) { vb.box(0.85, 0.55, 0.04, cab + 0.05, 1.92, s * 1.08, GLASS); vb.box(0.06, 0.12, 0.25, half - 0.95, 1.85, s * 1.2, DARK); }
    vb.box(4.6, 2.25, 2.36, -half + 2.3, 1.9, 0, white);                                        // the patient module
    vb.box(4.62, 0.26, 2.38, -half + 2.3, 1.42, 0, red); vb.box(4.62, 0.08, 2.38, -half + 2.3, 2.92, 0, red);
    for (const s of [-1, 1]) { vb.box(0.9, 0.45, 0.03, -half + 1.4, 2.35, s * 1.19, GLASS); vb.box(1.0, 1.7, 0.025, -half + 3.1, 1.8, s * 1.19, '#e6e6e2'); vb.decal(-half + 2.3, 1.95, s * 1.212, s > 0 ? 0 : Math.PI, 0.42, DECAL.ambulance); }
    vb.box(0.03, 1.95, 1.0, -half - 0.005, 1.78, -0.52, '#e2e2de'); vb.box(0.03, 1.95, 1.0, -half - 0.005, 1.78, 0.52, '#e2e2de');   // rear doors
    for (const z of [-0.52, 0.52]) vb.box(0.03, 0.4, 0.6, -half - 0.01, 2.3, z, GLASS);
    for (const [x, z] of [[-half + 0.06, -1.12], [-half + 0.06, 1.12], [cab - 0.7, -1.12], [cab - 0.7, 1.12]]) vb.box(0.12, 0.14, 0.06, x, 2.96, z, '#ff2d2d');
    for (let k = 0; k < 6; k++) vb.box(0.2, 0.12, 0.34, cab - 0.5 + k * 0.2, 2.36, 0, k % 2 ? white : '#ff2d2d');   // light bar
    vb.box(0.08, 0.32, 1.5, half + 0.02, 1.0, 0, '#202326'); for (const s of [-1, 1]) vb.box(0.06, 0.16, 0.3, half + 0.03, 1.18, s * 0.78, '#fff6d8');
    vb.box(0.2, 0.18, 2.1, half + 0.05, 0.62, 0, CHROME);
  } else {
    const cab = half - 1.3;
    vb.box(2.6, 2.0, 2.45, cab, 1.82, 0, red); vb.box(0.06, 0.9, 2.2, half + 0.005, 2.25, 0, GLASS);           // tilt cab, big screen
    for (const s of [-1, 1]) vb.decal(cab - 0.05, 1.6, s * 1.237, s > 0 ? 0 : Math.PI, 0.34, DECAL.fire);
    for (const s of [-1, 1]) { vb.box(1.0, 0.75, 0.04, cab + 0.55, 2.3, s * 1.23, GLASS); vb.box(0.9, 0.75, 0.04, cab - 0.6, 2.3, s * 1.23, GLASS); }
    vb.box(6.6, 1.9, 2.45, -half + 3.3, 1.75, 0, red);                                            // body
    vb.box(6.62, 0.18, 2.47, -half + 3.3, 1.3, 0, white); vb.box(2.62, 0.18, 2.47, cab, 1.3, 0, white);
    for (const s of [-1, 1]) for (let d = 0; d < 3; d++) {                                         // roll-up compartment doors
      const x = -half + 1.2 + d * 2.05; vb.box(1.7, 1.15, 0.03, x, 2.0, s * 1.235, METAL);
      for (let k = 1; k < 8; k++) vb.box(1.68, 0.012, 0.012, x, 1.45 + k * 0.14, s * 1.252, '#5d646b');
    }
    vb.box(6.3, 0.06, 0.06, -half + 3.2, 3.0, -0.55, METAL); vb.box(6.3, 0.06, 0.06, -half + 3.2, 3.0, 0.05, METAL);   // ladder
    for (let k = 0; k < 18; k++) vb.box(0.04, 0.04, 0.6, -half + 0.3 + k * 0.35, 3.0, -0.25, METAL);
    for (let k = 0; k < 4; k++) vb.box(1.6, 0.16, 0.18, -half + 0.9, 2.78, 0.45 + k * 0.18, S('canvas', '#e9dfc4'));   // hose bed
    for (let k = 0; k < 8; k++) vb.box(0.2, 0.12, 0.34, cab - 0.7 + k * 0.2, 2.88, 0, k % 2 ? white : '#ff2d2d');      // light bar
    vb.box(0.1, 0.4, 1.4, half + 0.03, 1.15, 0, '#202326'); for (const s of [-1, 1]) vb.box(0.06, 0.2, 0.32, half + 0.04, 1.42, s * 0.85, '#fff6d8');
    vb.box(0.3, 0.3, 2.45, half + 0.12, 0.72, 0, CHROME);
  }
}
// a refueller for the helicopter base: cab and a round tank on a chassis, facing +x like the other trucks
export function fuelTruck(vb, col = '#f1f3f5') {
  vb.box(6.0, 0.24, 1.0, -0.2, 0.62, 0, DARK);
  for (const s of [-1, 1]) { wheel(vb, 2.0, 0.46, s * 1.0, 0.46, 0.28, s); for (const x of [-1.7, -2.6]) wheel(vb, x, 0.46, s * 1.0, 0.46, 0.28, s); }
  vb.box(1.7, 1.6, 2.2, 2.15, 1.6, 0, col); vb.box(0.05, 0.6, 2.05, 3.01, 2.05, 0, GLASS); for (const s of [-1, 1]) vb.box(0.9, 0.55, 0.04, 2.25, 2.05, s * 1.105, GLASS);
  vb.box(0.06, 0.3, 1.9, 3.02, 1.15, 0, '#202326'); vb.box(0.22, 0.18, 2.3, 3.05, 0.66, 0, CHROME); for (const s of [-1, 1]) vb.box(0.05, 0.16, 0.3, 3.03, 1.36, s * 0.78, '#fff6d8');
  vb.cyl(1.02, 1.02, 3.9, -0.85, 1.85, 0, S('metal', '#dfe3e6'), 20, 0, Math.PI / 2);                    // tank
  for (const x of [-2.8, 1.1]) vb.cyl(1.04, 1.04, 0.08, x, 1.85, 0, METAL, 20, 0, Math.PI / 2);
  vb.box(3.92, 0.22, 2.12, -0.85, 1.0, 0, '#1d4e89'); vb.box(1.4, 0.08, 0.5, -0.85, 2.9, 0, METAL);
  for (const s of [-1, 1]) vb.decal(-0.85, 1.85, s * 1.04, s > 0 ? 0 : Math.PI, 0.5, DECAL.fuel);
  vb.cyl(0.32, 0.32, 0.5, -3.15, 1.15, 0, DARK, 14, Math.PI / 2); vb.cyl(0.35, 0.35, 0.06, -3.15, 1.15, 0, '#2b2d30', 14, Math.PI / 2);   // hose reel
  for (let k = 0; k < 4; k++) vb.box(0.04, 0.04, 0.4, -3.0, 0.9 + k * 0.4, 0.95, METAL);
}
// a small wooden food stand: painted board walls, a corrugated shed roof, the counter and awning out front (+z), string lights
export function shack(vb, { w = 3.6, d = 2.6, h = 2.6, wall = '#f4e1c1', trim = '#2a9d8f', roof = '#b5502d', awning = '#e76f51' } = {}) {
  const W2 = BOARD(wall);
  vb.box(w + 0.2, 0.14, d + 0.2, 0, 0.07, 0, CONCRETE);
  vb.box(w, h, 0.1, 0, h / 2 + 0.1, -d / 2 + 0.05, W2); for (const s of [-1, 1]) vb.box(0.1, h, d, s * (w / 2 - 0.05), h / 2 + 0.1, 0, W2);
  vb.box(w - 0.2, h - 0.2, 0.04, 0, h / 2 + 0.1, -d / 2 + 0.12, '#4a3b2e');                                  // the dim inside
  vb.box(w, 0.95, 0.1, 0, 0.58, d / 2 - 0.05, W2); vb.box(w + 0.14, 0.06, 0.45, 0, 1.08, d / 2 + 0.1, S('wood', '#8a6440'));   // counter
  vb.box(w, 0.4, 0.1, 0, h - 0.1, d / 2 - 0.05, W2);
  for (const s of [-1, 1]) vb.box(0.14, h, 0.14, s * (w / 2 - 0.06), h / 2 + 0.1, d / 2 - 0.06, trim);
  vb.box(w + 0.02, 0.08, 0.12, 0, h + 0.06, d / 2 - 0.04, trim);
  vb.box(w * 0.6, 0.55, 0.04, 0, 1.95, -d / 2 + 0.17, '#24323b'); for (let k = 0; k < 4; k++) vb.box(w * 0.5, 0.035, 0.01, 0, 1.8 + k * 0.1, -d / 2 + 0.195, '#f1faee');
  for (let k = 0; k < 7; k++) vb.cyl(0.035, 0.035, 0.22, -w / 2 + 0.5 + k * 0.32, 1.53, -d / 2 + 0.32, ['#e63946', '#ffb703', '#06d6a0', '#3a86ff', '#ff7eb6', '#9b5de5', '#f77f00'][k], 8);   // bottles on the back shelf
  vb.box(w - 0.6, 0.04, 0.22, 0, 1.4, -d / 2 + 0.3, S('wood', '#8a6440'));
  vb.slab([0, h + 0.02, d / 2], [0, h - 0.55, d / 2 + 1.25], w + 0.3, 0.06, CANVAS(awning));                                  // awning
  const nS = Math.round(w / 0.6), oy = 0.042 * 1.25 / 1.374, oz = 0.042 * 0.57 / 1.374;           // stripes sit just proud of the awning's top
  for (let k = 0; k < nS; k++) if (k & 1) { const x = -w / 2 - 0.15 + (k + 0.5) * (w + 0.3) / nS; vb.slab([x, h + 0.02 + oy, d / 2 + oz], [x, h - 0.55 + oy, d / 2 + 1.25 + oz], (w + 0.3) / nS, 0.02, CANVAS('#ffffff')); }
  vb.box(w + 0.3, 0.2, 0.02, 0, h - 0.65, d / 2 + 1.26, CANVAS(awning));
  vb.slab([0, h + 0.6, -d / 2 - 0.25], [0, h + 0.05, d / 2 + 0.12], w + 0.45, 0.05, CORR(roof));                              // corrugated shed roof
  for (let k = 0; k <= 10; k++) { const x = -w / 2 - 0.1 + k * (w + 0.2) / 10, sag = Math.sin(k / 10 * Math.PI) * 0.12; vb.ball(0.045, x, h - 0.78 - sag, d / 2 + 1.27, S('glass', '#ffe9a8'), 1, 1.2, 1, 6, 4); }   // string lights
  vb.rod([-w / 2 - 0.1, h - 0.72, d / 2 + 1.27], [w / 2 + 0.1, h - 0.72, d / 2 + 1.27], 0.006, '#111111', 3);
}
// a plantation-era house: board-and-batten walls on post-and-pier footings behind a lattice skirt, a corrugated hip
// roof, jalousie windows, a screened door and a lānai across the front (+z)
export function plantationHouse(vb, { w = 10, d = 8, wall = '#cfe0c3', trim = '#ffffff', roof = '#7a2e2e', h = 2.8, raise = 0.7 } = {}) {
  for (let x = -w / 2 + 0.3; x <= w / 2 - 0.2; x += 1.6) for (let z = -d / 2 + 0.3; z <= d / 2 - 0.2; z += 1.6) vb.box(0.22, raise, 0.22, x, raise / 2, z, S('concrete', '#8c8579'));
  const lat = S('lattice', '#e9e4d8');
  vb.box(w - 0.1, raise - 0.05, 0.03, 0, raise / 2, d / 2 - 0.08, lat); vb.box(w - 0.1, raise - 0.05, 0.03, 0, raise / 2, -d / 2 + 0.08, lat);
  for (const s of [-1, 1]) vb.box(0.03, raise - 0.05, d - 0.2, s * (w / 2 - 0.08), raise / 2, 0, lat);
  vb.box(w, 0.2, d, 0, raise + 0.1, 0, S('wood', '#7f7466'));
  vb.box(w, h, d, 0, raise + 0.2 + h / 2, 0, BOARD(wall));
  const top = raise + 0.2 + h;
  vb.box(w + 0.06, 0.18, d + 0.06, 0, top - 0.09, 0, trim);                                                     // fascia band
  vb.geo(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1), CORR(roof), mat(0, top + 1.0, 0, 0, Math.PI / 4, 0, w + 1.2, 2.0, d + 1.2));
  const jalousie = (x, z, ry) => { vb.push(x, raise + 1.65, z, ry, 1, false); vb.box(1.36, 1.26, 0.06, 0, 0, 0, trim); vb.box(1.2, 1.1, 0.03, 0, 0, 0.02, '#2a3a44'); for (let k = 0; k < 7; k++) vb.box(1.16, 0.15, 0.012, 0, -0.48 + k * 0.16, 0.06, GLASS, 0, -0.35); vb.box(1.5, 0.08, 0.14, 0, -0.67, 0.05, trim); vb.pop(); };
  for (const x of [-w / 2 + 1.6, w / 2 - 1.6]) jalousie(x, d / 2 + 0.02, 0);
  for (const s of [-1, 1]) for (const z of [-d / 4, d / 4]) jalousie(s * (w / 2 + 0.02), z, s * Math.PI / 2);
  jalousie(-w / 4, -d / 2 - 0.02, Math.PI); jalousie(w / 4, -d / 2 - 0.02, Math.PI);
  vb.box(1.1, 2.15, 0.06, 0, raise + 0.2 + 1.07, d / 2 + 0.03, trim); vb.box(0.92, 1.95, 0.02, 0, raise + 0.2 + 1.05, d / 2 + 0.07, S('glass', '#3a4650'));   // screen door
  vb.box(w * 0.75, 0.15, 2.2, 0, raise + 0.1, d / 2 + 1.1, S('wood', '#8a7a66'));                                // lānai
  for (const x of [-w * 0.37, w * 0.37]) vb.box(0.15, h, 0.15, x, raise + h / 2, d / 2 + 2.1, trim);
  vb.slab([0, top - 0.1, d / 2], [0, top - 0.55, d / 2 + 2.4], w * 0.8, 0.06, CORR(roof));
  vb.box(w * 0.75, 0.08, 0.06, 0, raise + 1.05, d / 2 + 2.15, trim); for (let k = 0; k < 18; k++) { const x = -w * 0.37 + k * w * 0.75 / 17; if (Math.abs(x) < 0.75) continue; vb.box(0.04, 0.85, 0.04, x, raise + 0.62, d / 2 + 2.15, trim); }
  for (let k = 0; k < 3; k++) vb.box(1.4, 0.15, 0.32, 0, raise - 0.12 - k * 0.2, d / 2 + 2.35 + k * 0.3, S('wood', '#9a9187'));
  for (const x of [-w * 0.3, w * 0.3]) { vb.cyl(0.2, 0.16, 0.36, x, raise + 0.36, d / 2 + 1.8, S('concrete', '#b5654a'), 10); vb.ball(0.32, x, raise + 0.72, d / 2 + 1.8, S('leaf', '#2f7a34'), 1, 0.8, 1, 8, 5); }   // potted plants
}
// a lifeguard tower: a board cabin with windows on three sides up on braced legs, a deck rail, a ramp, the rescue board
// leaning on a leg, the rescue can on the deck and the flag on the roof; it looks out over +z
export function lifeguardTower(vb) {
  const Y = '#ffcc1a', B = '#c8241b', post = S('wood', '#e6e1d6');   // yellow cabin, red roof
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) vb.box(0.16, 1.95, 0.16, sx * 1.15, 0.97, sz * 1.0, post);
  for (const sx of [-1, 1]) { vb.rod([sx * 1.15, 0.2, -1.0], [sx * 1.15, 1.8, 1.0], 0.04, post); vb.rod([sx * 1.15, 0.2, 1.0], [sx * 1.15, 1.8, -1.0], 0.04, post); }
  vb.rod([-1.15, 0.2, -1.0], [1.15, 1.8, -1.0], 0.04, post);
  vb.box(2.9, 0.12, 2.7, 0, 1.98, 0.15, S('wood', '#9a9187'));
  vb.box(2.3, 1.5, 1.8, 0, 2.79, -0.25, BOARD(Y));
  vb.box(2.02, 0.6, 0.05, 0, 3.0, 0.66, GLASS); vb.box(2.12, 0.08, 0.1, 0, 2.66, 0.67, WHITE);
  for (const x of [-1.16, 1.16]) { vb.box(0.05, 0.6, 1.3, x, 3.0, -0.25, GLASS); vb.box(0.08, 0.08, 1.4, x, 2.66, -0.25, WHITE); }
  vb.box(0.8, 1.3, 0.04, 0.5, 2.7, -1.16, '#e0b812');
  vb.slab([0, 3.95, -1.35], [0, 3.5, 0.95], 2.75, 0.08, CORR(B)); vb.box(2.8, 0.12, 0.08, 0, 3.5, 0.95, B);
  vb.box(2.9, 0.06, 0.06, 0, 2.98, 1.47, WHITE); vb.box(2.9, 0.05, 0.05, 0, 2.5, 1.47, WHITE); for (const x of [-1.42, -0.47, 0.47, 1.42]) vb.box(0.07, 1.0, 0.07, x, 2.48, 1.47, WHITE);
  vb.slab([0.95, 1.95, 1.5], [0.95, 0.02, 4.2], 0.9, 0.08, S('wood', '#9a9187')); for (const s of [-1, 1]) vb.rod([0.95 + s * 0.45, 2.85, 1.5], [0.95 + s * 0.45, 0.95, 4.2], 0.025, WHITE);
  vb.push(-1.35, 0, 1.25, 0.15, 1, true); vb.ball(1, 0, 1.45, 0, S('paint', '#ffd60a'), 0.3, 1.45, 0.06, 12, 6); vb.box(0.05, 2.6, 0.07, 0, 1.45, 0.02, '#d62828'); vb.pop();   // rescue board
  vb.cyl(0.12, 0.12, 0.7, -0.6, 2.16, 0.9, '#d62828', 10, 0, Math.PI / 2); for (const s of [-1, 1]) vb.ball(0.12, -0.6 + s * 0.35, 2.16, 0.9, '#d62828', 1, 1, 1, 8, 5);   // rescue can
  vb.rod([0.9, 3.9, -0.9], [0.9, 5.4, -0.9], 0.025, METAL); vb.box(0.02, 0.45, 0.7, 0.9, 5.15, -0.55, CANVAS('#ffd60a')); vb.box(0.022, 0.22, 0.7, 0.9, 5.04, -0.55, CANVAS('#d62828'));
  vb.box(1.3, 0.32, 0.04, 0, 3.33, 0.69, '#d62828'); vb.decal(0, 3.33, 0.716, 0, 0.27, DECAL.guard);
}
// a hangar: corrugated walls and gable roof, big sliding doors in panels, a side door and a strip of windows (+z front)
export function hangar(vb, w = 16, d = 14, h = 6, col = '#c9cdd2', door = '#7b848c') {
  vb.box(w + 2, 0.12, 4, 0, 0.06, d / 2 + 2, CONCRETE);
  vb.box(w, h, d, 0, h / 2, 0, CORR(col));
  vb.slab([-w / 2 - 0.3, h - 0.05, 0], [0.0, h + w * 0.18, 0], d + 0.6, 0.15, CORR('#8f979e')); vb.slab([w / 2 + 0.3, h - 0.05, 0], [0, h + w * 0.18, 0], d + 0.6, 0.15, CORR('#8f979e'));
  const gable = () => new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, w * 0.18)]), { depth: 0.12, bevelEnabled: false });
  vb.geo(gable(), CORR(col), mat(0, h - 0.01, d / 2 - 0.12)); vb.geo(gable(), CORR(col), mat(0, h - 0.01, -d / 2));           // gable ends
  vb.box(w * 0.72, h * 0.82, 0.08, 0, h * 0.41, d / 2 + 0.03, S('metal', door)); for (let k = 1; k < 6; k++) vb.box(0.05, h * 0.82, 0.1, -w * 0.36 + k * w * 0.12, h * 0.41, d / 2 + 0.05, '#4f575e');
  vb.box(w * 0.74, 0.14, 0.2, 0, h * 0.82 + 0.07, d / 2 + 0.08, METAL);
  vb.box(0.95, 2.1, 0.06, w / 2 - 1.3, 1.05, d / 2 + 0.03, '#3d4650');
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) vb.box(0.05, 0.7, 1.6, s * (w / 2 + 0.01), h - 1.2, -d / 2 + 2 + k * 3.2, GLASS);
}
// a small terminal / office: plastered walls on a base course, framed windows, a glass door under a canopy, a parapet
// roof with an air-conditioner on it (+z front)
export function smallBuilding(vb, { w = 10, d = 7, h = 3.4, wall = '#e9e4d8', roof = '#6c7a89', trim = '#3d5a80', canopyCol = '#3d5a80' } = {}) {
  vb.box(w, h, d, 0, h / 2, 0, wall); vb.box(w + 0.04, 0.45, d + 0.04, 0, 0.22, 0, S('concrete', '#a7a29a'));
  vb.box(w + 0.3, 0.45, d + 0.3, 0, h + 0.22, 0, trim); vb.box(w - 0.2, 0.06, d - 0.2, 0, h + 0.36, 0, S('concrete', '#8d9196'));
  vb.box(1.4, 0.9, 1.0, w / 4, h + 0.9, -d / 4, METAL); vb.cyl(0.35, 0.35, 0.05, w / 4, h + 1.37, -d / 4, '#3a3f44', 12);
  for (let k = 0; k < Math.floor(w / 2.2); k++) { const x = -w / 2 + 1.3 + k * 2.2; if (Math.abs(x) < 1) continue; vb.box(1.42, 1.22, 0.06, x, 1.75, d / 2 + 0.01, trim); vb.box(1.3, 1.1, 0.04, x, 1.75, d / 2 + 0.04, GLASS); vb.box(1.5, 0.08, 0.14, x, 1.12, d / 2 + 0.05, trim); }
  vb.box(1.5, 2.3, 0.06, 0, 1.15, d / 2 + 0.01, trim); vb.box(1.3, 2.15, 0.04, 0, 1.1, d / 2 + 0.04, GLASS);
  vb.box(3.4, 0.14, 2.0, 0, 2.7, d / 2 + 1.0, S('metal', canopyCol)); for (const s of [-1, 1]) vb.box(0.1, 2.7, 0.1, s * 1.6, 1.35, d / 2 + 1.9, S('metal', trim));
}
