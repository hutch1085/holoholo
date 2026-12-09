// Hanalani Schools in Mililani (94-294 Anania Drive), where Cousin Hiʻilei waits in chapter 2. Founded in 1952 as
// King's School in Wahiawā, renamed Hanalani ("hana", work; "lani", heaven) in 1973, on these six acres since 1978.
// Laid out from data/hanalani.json (pipeline/build_hanalani.py: the Overture footprints, the USDA NAIP aerial of
// February 2022 for what stands where, the shadows in it for the heights): the Student Activity Center — "the Dream",
// 2005 — with the solar arrays on its white roof; the Sprung practice court beside it, a white tension-fabric arch; the
// classroom buildings under hipped roofs, solar on the slopes that face the sun; the covered walks between them; the
// little pavilion; the row of short buses south of the gym; two playgrounds east of the lawn; the sign on Anania
// Drive in purple and gold. Students in school colours from 7:30 to 3:30. Next door, Noholoa Neighborhood Park's
// ball field is where a helicopter can come down.
// Nothing we could use shows the building fronts: their colours are a guess in Mililani's earth tones.
import * as THREE from 'three';
import { VB, PROP_MAT, S, signTexture, picnicTable, bench, trashBin, rng } from './props.js';
import { shadowize } from './shadows.js';
import { disposeDeep } from '../core.js';
import { LANDMARK_SPOTS } from './landmarks.js';

// the generic footprints the hand-built campus stands in for (where buildings.js decodes their centres: a box's
// centre or a polygon's vertex mean) and
// what each is patched to for collisions and landings: [top, clear height under it] (the walks can be ridden under)
const SKIP = [[-158.009322, 21.4407135, 'walk'], [-158.009386, 21.4404583, 'class'], [-158.0090836, 21.4403913, 'sprung'], [-158.0092459, 21.4411207, 'walk'],
  [-158.009008, 21.4413035, 'class'], [-158.0090793, 21.4413189, 'walk'], [-158.0092768, 21.4409301, 'class'], [-158.0087026, 21.44052, 'sac'],
  [-158.0089197, 21.4404281, 'link'], [-158.0086414, 21.4412374, 'play'], [-158.0091102, 21.4405471, 'walk']];
for (const [lo, la] of SKIP) LANDMARK_SPOTS.push({ at: [lo, la], r: 4 });
const TOPS = { walk: [3.45, 3.05], link: [4.95, 4.45], class: [7.4, 0], sprung: [7.7, 0], sac: [12.8, 0], play: [4.5, 0] };
const NEAR = 1500, FAR = 1900, PITCH = 0.36, OH = 0.9, WALK_H = 3.2, LINK_H = 4.6, SAC_H = 12;
const PURPLE = '#4b2a73', GOLD = '#e2b23a';
const WALL = S('paint', '#ece1ca'), BASE = S('paint', '#9a8a72'), TRIM = S('paint', '#f4f1e8'), DOOR = S('paint', '#3f6b5a'), GLASS = S('glass', '#26343f');
const PANEL = S('glass', '#22324a'), ROOFS = { '2affd95f': '#8a7a66', '593186f3': '#5f6360', '7d4c22e0': '#7d6a55', nw: '#8f7f68' };

const pip = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const segD = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz; let t = L2 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; return Math.hypot(ax + dx * t - x, az + dz * t - z); };
const edgeD = (P, x, z) => { let d = 1e9; for (let i = 0, j = P.length - 1; i < P.length; j = i++) d = Math.min(d, segD(x, z, P[j][0], P[j][1], P[i][0], P[i][1])); return d; };
// a rectangle [cx, cz, w, d] turned by ry, as a polygon
const rectPts = (cx, cz, w, d, ry) => { const c = Math.cos(ry), s = Math.sin(ry); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [cx + a * w / 2 * c + b * d / 2 * s, cz - a * w / 2 * s + b * d / 2 * c]); };
// convex faces ([[x, y, z], …], fanned) each turned to face `want`, as one geometry with flat normals
function faceGeo(polys) {
  const P = [], N = [];
  for (const [pts, want] of polys) {
    const [a, b, c] = pts, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) continue;
    nx /= l; ny /= l; nz /= l; let q = pts;
    if (nx * want[0] + ny * want[1] + nz * want[2] < 0) { q = pts.slice().reverse(); nx = -nx; ny = -ny; nz = -nz; }
    for (let k = 1; k + 1 < q.length; k++) for (const p of [q[0], q[k], q[k + 1]]) { P.push(p[0], p[1], p[2]); N.push(nx, ny, nz); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return g;
}
// a footprint's flat cap at height y, facing up or down
function cap(pts, y, want) {
  const T = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []);
  return T.map((t) => [t.map((i) => [pts[i][0], y, pts[i][1]]), want]);
}
// the edges of an outline, each with its outward normal and the turn that lays a box's x along it
function edges(P) {
  const out = [];
  for (let i = 0; i < P.length; i++) {
    const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length], len = Math.hypot(bx - ax, bz - az); if (len < 0.3) continue;
    const dx = (bx - ax) / len, dz = (bz - az) / len, mx = (ax + bx) / 2, mz = (az + bz) / 2; let nx = dz, nz = -dx;
    if (pip(P, mx + nx * 0.3, mz + nz * 0.3)) { nx = -nx; nz = -nz; }
    out.push({ ax, az, bx, bz, len, dx, dz, nx, nz, mx, mz, ry: Math.atan2(-dz, dx) });
  }
  return out;
}
function walls(vb, E, y0, y1, col, t = 0.3, out = 0) { for (const e of E) vb.box(e.len + t, y1 - y0, t, e.mx + e.nx * (out - t / 2), (y0 + y1) / 2, e.mz + e.nz * (out - t / 2), col, e.ry); }
// a row of windows (or doors) along a wall, centred, in white frames
function openings(vb, e, y0, h, w, gap, col, frame = TRIM) {
  const n = Math.floor((e.len - 1.4) / (w + gap)); if (n < 1) return;
  const s0 = (e.len - n * (w + gap) + gap) / 2;
  for (let k = 0; k < n; k++) {
    const s = s0 + k * (w + gap) + w / 2, x = e.ax + e.dx * s, z = e.az + e.dz * s;
    if (frame) vb.box(w + 0.18, h + 0.18, 0.06, x + e.nx * 0.03, y0 + h / 2, z + e.nz * 0.03, frame, e.ry);
    vb.box(w, h, 0.06, x + e.nx * 0.07, y0 + h / 2, z + e.nz * 0.07, col, e.ry);
  }
}
// a hipped roof over a rectangle of half-sizes W2 × D2 (the overhang included), eaves at y = e, all four slopes alike
function hipRoof(W2, D2, e, p) {
  const sw = W2 < D2, a = sw ? D2 : W2, b = sw ? W2 : D2, r = a - b, top = e + p * b, T = sw ? (x, y, z) => [z, y, x] : (x, y, z) => [x, y, z], up = [0, 1, 0];
  return [[[T(-a, e, b), T(a, e, b), T(r, top, 0), T(-r, top, 0)], up], [[T(a, e, -b), T(-a, e, -b), T(-r, top, 0), T(r, top, 0)], up],
    [[T(a, e, b), T(a, e, -b), T(r, top, 0)], up], [[T(-a, e, -b), T(-a, e, b), T(-r, top, 0)], up],
    [[T(-a, e, -b), T(a, e, -b), T(a, e, b), T(-a, e, b)], [0, -1, 0]]];   // the soffit under the eaves
}

export class Hanalani {
  constructor(world) {
    this.w = world; this.group = new THREE.Group(); this.group.name = 'hanalani'; this.L = null; this.built = null; this.solids = []; this.t = 0;
    fetch('data/hanalani.json').then((r) => r.json()).then((L) => this.prep(L)).catch((e) => console.warn('hanalani', e));
  }
  prep(L) {
    // everything that keeps trees and lamp posts off: the buildings, the walks, the court, the buses, the playgrounds…
    L.solidPolys = [L.sac.pts, ...L.cls.map((b) => b.pts), rectPts(L.sprung.x, L.sprung.z, L.sprung.span, L.sprung.len, L.sprung.ry), L.link.pts, ...L.walks.map((w) => w.pts)];
    L.bldPolys = [L.sac.pts, ...L.cls.map((b) => b.pts), rectPts(L.sprung.x, L.sprung.z, L.sprung.span, L.sprung.len, L.sprung.ry)];
    const xs = L.campus.map((p) => p[0]).concat(L.land[0]), zs = L.campus.map((p) => p[1]).concat(L.land[1]);
    L.bb = [Math.min(...xs) - 60, Math.min(...zs) - 60, Math.max(...xs) + 60, Math.max(...zs) + 60];
    L.skipW = SKIP.map(([lo, la, k]) => { const [x, z] = this.w.ll(lo, la); return { x, z, k }; });
    this.L = L;
  }
  // the ball field next door stays open for the helicopter; the rest is in blocks()
  clear(x, z) { const L = this.L; return !!L && Math.hypot(x - L.land[0], z - L.land[1]) < 34; }
  blocks(x, z) {
    const L = this.L; if (!L || x < L.bb[0] || x > L.bb[2] || z < L.bb[1] || z > L.bb[3]) return false;
    if (Math.hypot(x - L.land[0], z - L.land[1]) < 34) return true;
    for (const P of L.solidPolys) if (pip(P, x, z) || edgeD(P, x, z) < 1.6) return true;
    for (const [bx, bz] of L.buses) if (Math.hypot(x - bx, z - bz) < 5) return true;
    for (const [px, pz] of L.play) if (Math.hypot(x - px, z - pz) < 7) return true;
    if (Math.hypot(x - L.pav[0], z - L.pav[1]) < 7 || Math.hypot(x - L.sign[0], z - L.sign[1]) < 4) return true;
    return false;
  }
  build() {
    const L = this.L, H = this.w.heights, vb = new VB(), pvb = new VB(), g = new THREE.Group(), objs = [], r = rng(1952);
    const [C0x, C0z] = L.center; g.position.set(C0x, 0, C0z);
    vb.push(-C0x, 0, -C0z, 0, 1, false); pvb.push(-C0x, 0, -C0z, 0, 1, false);
    const baseOf = (P) => Math.min(...P.map(([x, z]) => H.h(x, z))) - 0.05;
    const solids = this.solids = [];
    // ---------- the classroom buildings: walls with windows and doors, a cross-hipped roof, solar on the sunny slopes ----------
    for (const b of L.cls) {
      const y0 = baseOf(b.pts), E = edges(b.pts), e = b.eave, top = e + PITCH * OH, roof = S('concrete', ROOFS[b.id] || '#8a7a66');
      vb.push(0, y0, 0, 0, 1, true);
      walls(vb, E, -1.2, top, WALL); walls(vb, E, -1.2, 0.85, BASE, 0.08, 0.04);
      for (const ed of E) if (ed.len > 4) {
        openings(vb, ed, 0.95, 1.35, 1.5, 1.6, GLASS);
        if (ed.len > 9) openings(vb, ed, 0, 2.15, 1.0, 7.4, DOOR);   // classroom doors between the windows
      }
      const polys = cap(b.pts, top - 0.04, [0, 1, 0]);
      const R = b.rects.map(([cx, cz, w, d]) => ({ cx, cz, W2: w / 2 + OH, D2: d / 2 + OH, c: Math.cos(b.ry), s: Math.sin(b.ry) }));
      const env = (x, z) => { let h = -1e9; for (const q of R) { const dx = x - q.cx, dz = z - q.cz, u = dx * q.c - dz * q.s, v = dx * q.s + dz * q.c, m = Math.min(q.W2 - Math.abs(u), q.D2 - Math.abs(v)); if (m >= 0) h = Math.max(h, e + PITCH * m); } return h; };
      const mods = [];
      for (const q of R) {
        vb.push(q.cx, 0, q.cz, b.ry, 1, false);
        vb.geo(faceGeo(hipRoof(q.W2, q.D2, e, PITCH)), roof);
        for (const [w, d, x, z] of [[q.W2 * 2, 0.06, 0, q.D2], [q.W2 * 2, 0.06, 0, -q.D2], [0.06, q.D2 * 2, q.W2, 0], [0.06, q.D2 * 2, -q.W2, 0]]) vb.box(w, 0.3, d, x, e - 0.1, z, TRIM);   // fascia
        vb.pop();
        // panels: 1.0 × 1.6 m modules, rows up each long slope that doesn't face north, only where this slope is on top
        const sw = q.W2 < q.D2, a = sw ? q.D2 : q.W2, bb = sw ? q.W2 : q.D2, rr = a - bb;
        if (a * bb * 4 < 140) continue;
        for (const sg of [1, -1]) {
          const fx = sw ? sg : 0, fz = sw ? 0 : sg, wx = fx * q.c + fz * q.s, wz = -fx * q.s + fz * q.c;
          if (wz < -0.35) continue;
          for (let v1 = bb - 0.8; v1 - 1.6 >= 0.6; v1 -= 1.66) {
            const v0 = v1 - 1.6, um = rr + v0 - 0.7; if (um < 1) break;
            const n = Math.floor(2 * um / 1.04), u0 = -n * 1.04 / 2;
            for (let k = 0; k < n; k++) {
              const ua = u0 + k * 1.04 + 0.02, ub = ua + 1.0;
              const cor = [[ua, v1], [ub, v1], [ub, v0], [ua, v0]].map(([s, v]) => { const lu = sw ? v * sg : s, lv = sw ? s : v * sg; return [q.cx + lu * q.c + lv * q.s, e + PITCH * (bb - v) + 0.07, q.cz - lu * q.s + lv * q.c]; });
              const mx = (cor[0][0] + cor[2][0]) / 2, mz = (cor[0][2] + cor[2][2]) / 2, my = (cor[0][1] + cor[2][1]) / 2;
              if (env(mx, mz) > my - 0.02 || !cor.every(([x, , z]) => pip(b.pts, x, z) || edgeD(b.pts, x, z) < OH - 0.2)) continue;
              mods.push([cor, [wx, 1, wz]]);
            }
          }
        }
      }
      vb.geo(faceGeo(polys), roof);
      if (mods.length) { pvb.push(0, y0, 0, 0, 1, false); pvb.geo(faceGeo(mods), PANEL); pvb.pop(); }
      vb.pop();
      if (b.id === 'nw') { const [p0, p1, , p3] = b.pts; this.solid((p0[0] + p1[0] + b.pts[2][0] + p3[0]) / 4, (p0[1] + p1[1] + b.pts[2][1] + p3[1]) / 4, b.ry, Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 2, Math.hypot(p3[0] - p0[0], p3[1] - p0[1]) / 2, y0, 7.2); }
    }
    // ---------- the Student Activity Center ----------
    { const A = L.sac, y0 = baseOf(A.pts), E = edges(A.pts), c = Math.cos(A.ry), s = Math.sin(A.ry);
      vb.push(0, y0, 0, 0, 1, true);
      walls(vb, E, -1.2, 4.6, S('paint', '#d6cebd')); walls(vb, E, 4.6, 10.9, S('paint', '#ece7dd')); walls(vb, E, 10.9, SAC_H + 0.8, S('paint', PURPLE), 0.32);
      walls(vb, E, 10.62, 10.9, S('metal', GOLD), 0.06, 0.05);
      for (const ed of E) if (ed.len > 6) {
        openings(vb, ed, 8.4, 1.6, 2.6, 2.2, GLASS);   // the gym's clerestory
        if (ed.nz < -0.6 || ed.nx > 0.6) { openings(vb, ed, 1.2, 2.2, 1.8, 1.7, GLASS); openings(vb, ed, 5.4, 2.0, 1.8, 1.7, GLASS); }   // offices, library, studios
      }
      vb.geo(faceGeo(cap(A.pts, SAC_H, [0, 1, 0])), S('concrete', '#e9e8e3'));
      // the solar arrays: rows tilted 10° to the south on the flat roof
      for (const [ax, az, w, d] of A.panels) {
        const n = Math.max(1, Math.floor(d / 2.3));
        for (let j = 0; j < n; j++) {
          const lv = -d / 2 + 1.15 + j * 2.3, x = ax + lv * s, z = az + lv * c;
          if (!pip(A.pts, x, z) || edgeD(A.pts, x, z) < 1.2) continue;
          vb.box(Math.max(1, w - 0.4), 0.06, 1.9, x, SAC_H + 0.5, z, PANEL, A.ry, 0.17);
          vb.box(Math.max(1, w - 0.6), 0.3, 0.08, x - 0.85 * s, SAC_H + 0.25, z - 0.85 * c, S('metal', '#9aa0a6'), A.ry);
        }
      }
      // air handlers and vents
      const inArr = (x, z) => A.panels.some(([ax, az, w, d]) => Math.abs((x - ax) * c - (z - az) * s) < w / 2 + 1.5 && Math.abs((x - ax) * s + (z - az) * c) < d / 2 + 1.5);
      const xs = A.pts.map((p) => p[0]), zs = A.pts.map((p) => p[1]);
      for (let k = 0, n = 0; k < 400 && n < 24; k++) {
        const x = Math.min(...xs) + r() * (Math.max(...xs) - Math.min(...xs)), z = Math.min(...zs) + r() * (Math.max(...zs) - Math.min(...zs));
        if (!pip(A.pts, x, z) || edgeD(A.pts, x, z) < 2.5 || inArr(x, z)) continue;
        if (n < 4) vb.box(2.6, 1.7, 1.8, x, SAC_H + 0.85, z, S('metal', '#b9bcbf'), A.ry); else vb.cyl(0.25, 0.3, 0.6, x, SAC_H + 0.3, z, S('metal', '#5b5f63'), 8);
        n++;
      }
      // the entrance on the lawn side: a canopy, glass doors, the name above
      const north = E.filter((ed) => ed.nz < -0.6).sort((a, b) => b.len - a.len)[0];
      if (north) {
        const { mx, mz, nx, nz, ry } = north;
        vb.box(9, 0.35, 3.6, mx + nx * 1.8, 4.3, mz + nz * 1.8, S('paint', PURPLE), ry); vb.box(9.1, 0.12, 3.7, mx + nx * 1.8, 4.53, mz + nz * 1.8, TRIM, ry);
        for (const sd of [-1, 1]) vb.box(0.3, 4.2, 0.3, mx + nx * 3.4 + north.dx * sd * 4.2, 2.1, mz + nz * 3.4 + north.dz * sd * 4.2, TRIM, ry);
        vb.box(5.2, 2.6, 0.1, mx + nx * 0.06, 1.3, mz + nz * 0.06, GLASS, ry); for (let k = -2; k <= 2; k++) vb.box(0.08, 2.7, 0.14, mx + nx * 0.08 + north.dx * k * 1.3, 1.35, mz + nz * 0.08 + north.dz * k * 1.3, TRIM, ry);
        const tex = signTexture(['STUDENT ACTIVITY CENTER'], { w: 1024, h: 96, bg: PURPLE, fg: GOLD, border: GOLD, font: 'bold 64px system-ui, sans-serif' });
        const m = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 0.8), new THREE.MeshLambertMaterial({ map: tex })); m.userData.disposeTex = tex;
        m.position.set(mx + nx * 0.2 - C0x, y0 + 5.5, mz + nz * 0.2 - C0z); m.rotation.y = Math.atan2(nx, nz); objs.push(m);
      }
      // RISE UP, ROYALS! — the banner on the side facing the drive and the park
      const east = E.filter((ed) => ed.nx > 0.6).sort((a, b) => b.len - a.len)[0];
      if (east) {
        const tex = signTexture(['RISE UP, ROYALS!'], { w: 1024, h: 192, bg: PURPLE, fg: GOLD, border: GOLD, font: 'bold 120px system-ui, sans-serif' });
        const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.9), new THREE.MeshLambertMaterial({ map: tex })); m.userData.disposeTex = tex;
        m.position.set(east.mx + east.nx * 0.12 - C0x, y0 + 7.0, east.mz + east.nz * 0.12 - C0z); m.rotation.y = Math.atan2(east.nx, east.nz); objs.push(m);
      }
      // roll-up doors on the bus side
      const south = E.filter((ed) => ed.nz > 0.6).sort((a, b) => b.len - a.len)[0];
      if (south) for (const sd of [-0.25, 0.25]) { const x = south.mx + south.dx * sd * south.len, z = south.mz + south.dz * sd * south.len; vb.box(3.6, 3.8, 0.1, x + south.nx * 0.05, 1.9, z + south.nz * 0.05, S('corr', '#8d939a'), south.ry); }
      vb.pop();
    }
    // ---------- the Sprung: a white tension-fabric arch over the practice court ----------
    { const P = L.sprung, y0 = Math.min(...rectPts(P.x, P.z, P.span, P.len, P.ry).map(([x, z]) => H.h(x, z))) - 0.05, hs = P.span / 2, hl = P.len / 2;
      const prof = []; for (let k = 0; k <= 16; k++) { const a = Math.PI * k / 16; prof.push([-Math.cos(a) * hs * (k === 0 || k === 16 ? 1 : 0.995), 3.0 + 4.6 * Math.sin(a)]); }
      prof.unshift([-hs, -0.6]); prof.push([hs, -0.6]);
      const shell = [];
      for (let k = 0; k + 1 < prof.length; k++) { const [x0, h0] = prof[k], [x1, h1] = prof[k + 1], mx = (x0 + x1) / 2, my = (h0 + h1) / 2; shell.push([[[x0, h0, -hl], [x1, h1, -hl], [x1, h1, hl], [x0, h0, hl]], [mx, Math.max(0, my - 3), 0]]); }
      const ends = []; for (const sz of [-1, 1]) for (let k = 0; k < prof.length; k++) { const q = prof[(k + 1) % prof.length]; ends.push([[[0, 2.0, sz * hl], [prof[k][0], prof[k][1], sz * hl], [q[0], q[1], sz * hl]], [0, 0, sz]]); }
      vb.push(P.x, y0, P.z, P.ry, 1, true);
      vb.geo(faceGeo(shell), S('canvas', '#f5f5f2')); vb.geo(faceGeo(ends), S('paint', '#e4e4df'));
      for (let zz = -hl; zz <= hl + 0.01; zz += P.len / 7) for (let k = 1; k + 2 < prof.length; k++) vb.rod([prof[k][0] * 1.012, prof[k][1] + 0.05, zz], [prof[k + 1][0] * 1.012, prof[k + 1][1] + 0.05, zz], 0.07, S('metal', '#a3aab1'), 5);
      vb.box(4.4, 4.2, 0.12, 0, 2.1, hl + 0.06, S('corr', '#7d848b')); vb.box(1.0, 2.2, 0.1, -5, 1.1, -hl - 0.05, S('paint', '#6c737a'));
      vb.pop();
    }
    // ---------- covered walks and the canopy between the court and the gym ----------
    const nearBld = (x, z) => L.bldPolys.some((B) => pip(B, x, z) || edgeD(B, x, z) < 0.8);
    const walk = (pts, h, step) => {
      const y0 = baseOf(pts), E = edges(pts), polys = [...cap(pts, h, [0, 1, 0]), ...cap(pts, h - 0.18, [0, -1, 0])];
      vb.push(0, y0, 0, 0, 1, true);
      vb.geo(faceGeo(polys), S('paint', '#d9d9d4'));
      for (const ed of E) {
        vb.box(ed.len, 0.3, 0.08, ed.mx + ed.nx * 0.02, h - 0.1, ed.mz + ed.nz * 0.02, TRIM, ed.ry);
        const n = Math.max(1, Math.ceil(ed.len / step));
        for (let k = 0; k <= n; k++) {
          const t = k / n, x = ed.ax + (ed.bx - ed.ax) * t - ed.nx * 0.3, z = ed.az + (ed.bz - ed.az) * t - ed.nz * 0.3;
          if (!pip(pts, x, z) || nearBld(x, z)) continue;
          vb.box(0.18, h + 1.2, 0.18, x, (h - 1.2) / 2, z, TRIM);
        }
      }
      vb.pop();
    };
    for (const w of L.walks) walk(w.pts, WALK_H, 3.6);
    walk(L.link.pts, LINK_H, 5.2);
    { const [lx, lz] = [L.link.pts.reduce((a, p) => a + p[0], 0) / L.link.pts.length, L.link.pts.reduce((a, p) => a + p[1], 0) / L.link.pts.length];
      for (const k of [-1, 0, 1]) { const x = lx + Math.sin(L.sac.ry) * k * 7, z = lz + Math.cos(L.sac.ry) * k * 7; vb.push(x, H.h(x, z), z, L.sac.ry + Math.PI / 2); picnicTable(vb, S('paint', PURPLE)); vb.pop(); } }
    // ---------- the pavilion by the south walk ----------
    { const [px, pz, w, d] = L.pav, y = H.h(px, pz);
      vb.push(px, y, pz, 0);
      vb.box(w, 0.15, d, 0, 0.07, 0, S('concrete', '#b8b2a6'));
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]]) vb.box(0.24, 3.0, 0.24, x * (w / 2 - 0.3), 1.5, z * (d / 2 - 0.3), TRIM);
      vb.geo(new THREE.CylinderGeometry(0.2, (w + 1.4) * Math.SQRT1_2, 2.1, 4, 1).rotateY(Math.PI / 4).scale(1, 1, (d + 1.4) / (w + 1.4)), S('corr', '#8e9296'), new THREE.Matrix4().makeTranslation(0, 4.05, 0));
      for (const z of [-1.4, 1.4]) { vb.push(0, 0.15, z, 0); picnicTable(vb); vb.pop(); }
      vb.pop(); this.solid(px, pz, 0, w / 2, d / 2, y, 5.1, true);
    }
    // ---------- the bus row south of the gym ----------
    for (const [bx, bz, yaw, yel] of L.buses) { vb.push(bx, H.h(bx, bz), bz, yaw); bus(vb, yel); vb.pop(); this.solid(bx, bz, yaw, 1.15, 3.1, H.h(bx, bz), 2.7); }
    // ---------- two playgrounds east of the lawn ----------
    L.play.forEach(([px, pz], i) => {
      const y = H.h(px, pz); vb.push(px, y, pz, 0.0);
      vb.box(11, 0.08, 9, 0, 0.04, 0, S('rubber', i ? '#4a5a3c' : '#3e4a58'));
      const POST = S('paint', '#2f7d4a'), ROOF = S('paint', i ? '#e63946' : '#f2c12e'), SLIDE = S('paint', '#2b7bd6');
      for (const [x, z] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) vb.box(0.14, 3.3, 0.14, x - 1.5, 1.65, z, POST);
      vb.box(3.2, 0.14, 3.2, -1.5, 1.5, 0, S('wood', '#9b7a55')); vb.cone(2.5, 1.2, -1.5, 3.9, 0, ROOF, 4, 0, 0, Math.PI / 4);
      vb.slab([0.1, 1.5, 0.6], [3.4, 0.25, 0.6], 0.8, 0.06, SLIDE); vb.slab([-3.1, 1.5, -0.4], [-4.4, 0.05, -0.4], 0.7, 0.08, S('paint', '#f2c12e'));
      for (const sd of [-1, 1]) vb.rod([0.1, 2.05, 0.6 + sd * 0.42], [3.4, 0.75, 0.6 + sd * 0.42], 0.03, S('metal', '#c9ccd0'), 4);   // the slide's rails
      if (i) { for (const x of [-1.6, 1.6]) { vb.rod([x + 1.5, 0, -2.9], [x + 1.5, 2.6, -3.6], 0.06, POST, 6); vb.rod([x + 1.5, 0, -4.3], [x + 1.5, 2.6, -3.6], 0.06, POST, 6); }
        vb.rod([-0.1, 2.6, -3.6], [3.1, 2.6, -3.6], 0.05, POST, 6);
        for (const x of [-0.8, 0.8]) { vb.rod([x + 1.5, 0.55, -3.6], [x + 1.5, 2.6, -3.6], 0.012, S('metal', '#888'), 3); vb.box(0.55, 0.05, 0.22, x + 1.5, 0.55, -3.6, S('rubber', '#1b1b1b')); } }
      vb.pop(); solids.push({ x: px - 1.5, z: pz, c: 1, s: 0, hw: 1.8, hd: 1.8, top: y + 4.5, y0: y });
    });
    // ---------- the sign on Anania Drive ----------
    { const [sx, sz, syaw] = L.sign, y = H.h(sx, sz), STONE = S('stone', '#4a4844');
      vb.push(sx, y, sz, syaw);
      vb.box(5.0, 0.7, 1.0, 0, 0.3, 0, STONE); for (const sd of [-1, 1]) vb.box(0.7, 2.7, 0.9, sd * 2.35, 1.3, 0, STONE);
      vb.box(3.95, 1.6, 0.24, 0, 1.65, 0, S('paint', PURPLE));
      vb.box(1.4, 0.22, 0.14, 0, 2.62, 0, S('metal', GOLD)); for (let k = -2; k <= 2; k++) vb.cone(0.12, 0.42 - Math.abs(k) * 0.07, k * 0.3, 2.93 - Math.abs(k) * 0.035, 0, S('metal', GOLD), 4);
      for (let k = 0; k < 7; k++) vb.ball(0.32, -2.6 + k * 0.87, 0.75, 0.75, S('leaf', '#3f6e34'), 1, 0.8, 1, 7, 5);   // a hedge in front
      vb.pop();
      const tex = signTexture(['HANALANI SCHOOLS', 'Royals · Est. 1952'], { w: 768, h: 304, bg: PURPLE, fg: GOLD, border: GOLD, font: 'bold 92px system-ui, sans-serif' });
      const mat = new THREE.MeshLambertMaterial({ map: tex });
      for (const sd of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(3.75, 1.48), mat); m.position.set(sx + Math.sin(syaw) * 0.125 * sd - C0x, y + 1.65, sz + Math.cos(syaw) * 0.125 * sd - C0z); m.rotation.y = syaw + (sd < 0 ? Math.PI : 0); if (sd > 0) m.userData.disposeTex = tex; objs.push(m); }
      this.solid(sx, sz, syaw, 2.75, 0.55, y, 3.0);
    }
    // benches and bins along the lawn's walks
    for (const [wx, wz] of L.walks.flatMap((w) => [w.pts[0], w.pts[Math.floor(w.pts.length / 2)]])) {
      const x = wx + (r() - 0.5) * 3, z = wz + (r() - 0.5) * 3; if (this.blocksBld(x, z)) continue;
      vb.push(x, H.h(x, z), z, r() * 6.28); (r() < 0.6 ? bench : trashBin)(vb); vb.pop();
    }
    vb.pop(); pvb.pop();
    const mesh = new THREE.Mesh(vb.build(), PROP_MAT); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
    const pm = new THREE.Mesh(pvb.build(), PROP_MAT); pm.receiveShadow = true; pm.userData.noShadow = true; g.add(pm);
    for (const o of objs) g.add(o);
    shadowize(g); g.traverse((m) => { if (m.userData.noShadow || (m.material && m.material.map && m.material.map.isCanvasTexture)) m.castShadow = false; });
    return g;
  }
  blocksBld(x, z) { return this.L.bldPolys.some((B) => pip(B, x, z) || edgeD(B, x, z) < 2) || this.L.walks.some((w) => pip(w.pts, x, z)); }
  // a box collider: centre, turn, half-sizes, base and top
  solid(x, z, ry, hw, hd, y0, h, far = false) { this.solids.push({ x, z, c: Math.cos(ry), s: Math.sin(ry), hw, hd, y0, top: y0 + h, far }); }
  update(dt, focus) {
    const L = this.L; if (!L) return;
    const d = Math.hypot(L.center[0] - focus.x, L.center[1] - focus.z);
    if (!this.built && d < NEAR && this.w.regions.oahu && this.w.buildings) { this.built = this.build(); this.group.add(this.built); this.t = 0; }
    else if (this.built && d > FAR) { this.group.remove(this.built); this.built.traverse((m) => { if (m.userData.disposeTex) m.userData.disposeTex.dispose(); }); disposeDeep(this.built); this.built = null; this.solids = []; }
    // the generic footprints under the hand-built ones: their tops for collisions and landings, room to ride under the walks
    if (d < NEAR && (this.t -= dt) <= 0) {
      this.t = 1;
      const B = this.w.buildings, b = L.bb;
      for (const o of B.footprintsIn(b[0], b[1], b[2], b[3])) {
        if (o._hn) continue; o._hn = 1;
        const k = L.skipW.find((q) => Math.abs(q.x - o.cx) < 4 && Math.abs(q.z - o.cz) < 4); if (!k) continue;
        const [top, under] = TOPS[k.k]; o.top = o.ground + top; o.h = top; if (under) o.minh = under;
      }
    }
  }
  // students in school colours: walking the walks and the lawn, in little groups, and a knot of them by the park
  // watching for whatever is about to land on the ball field
  populate(P, focus, rnd) {
    const L = this.L; if (!L) return;
    const d = Math.hypot(L.center[0] - focus.x, L.center[1] - focus.z), key = 'hanalani', H = this.w.heights;
    if (d < 700 && !P.spots.has(key)) {
      const hr = this.w.sky.hour, school = hr > 7.4 && hr < 15.6, ppl = [];
      const SH = ['#5b2a86', '#e8b923', '#f2f2ee', '#9aa0a6', '#5b2a86'].map((c) => new THREE.Color(c)), PA = ['#bfa77a', '#26324a', '#3a3f4a'].map((c) => new THREE.Color(c));
      const kid = (q, small) => { q.shirt = SH[Math.floor(rnd() * SH.length)]; q.pants = PA[Math.floor(rnd() * PA.length)]; q.print = null; q.sleeve = 0.36; q.pant = rnd() < 0.6 ? 1.0 : 0.46; q.scale = small ? 0.72 + rnd() * 0.08 : 0.88 + rnd() * 0.08; return q; };
      const xs = L.campus.map((p) => p[0]), zs = L.campus.map((p) => p[1]);
      const open = (x, z) => pip(L.campus, x, z) && !this.blocksBld(x, z);
      for (let n = 0, k = 0; n < (school ? 26 : 4) && k < 600; k++) {
        const x = Math.min(...xs) + rnd() * (Math.max(...xs) - Math.min(...xs)), z = Math.min(...zs) + rnd() * (Math.max(...zs) - Math.min(...zs));
        if (!open(x, z)) continue;
        const q = kid(P.add(x, z, H.h(x, z), 'walk'), rnd() < 0.3); q.sp = 0.8 + rnd() * 0.5; q.bound = open; ppl.push(q); n++;
      }
      if (school) for (let gi = 0; gi < 3; gi++) {   // little groups on the lawn
        let gx = 0, gz = 0, ok = false;
        for (let k = 0; k < 60 && !ok; k++) { gx = Math.min(...xs) + rnd() * (Math.max(...xs) - Math.min(...xs)); gz = Math.min(...zs) + rnd() * (Math.max(...zs) - Math.min(...zs)); ok = open(gx, gz) && open(gx + 2, gz) && open(gx - 2, gz); }
        if (!ok) continue;
        for (let k = 0; k < 4; k++) { const a = k / 4 * 6.28, x = gx + Math.sin(a) * 1.1, z = gz + Math.cos(a) * 1.1, q = kid(P.add(x, z, H.h(x, z), rnd() < 0.2 ? 'wave' : 'stand'), false); q.yaw = Math.atan2(gx - x, gz - z); ppl.push(q); }
      }
      // the knot by the park, looking toward the field
      const [cx, cz] = L.crowd, face = Math.atan2(L.land[0] - cx, L.land[1] - cz);
      for (let k = 0; k < (school ? 8 : 3); k++) { const a = face + Math.PI / 2, s = (k - 3.5) * 1.05, x = cx + Math.sin(a) * s + (rnd() - 0.5), z = cz + Math.cos(a) * s + (rnd() - 0.5), q = kid(P.add(x, z, H.h(x, z), rnd() < 0.45 ? 'wave' : 'stand'), k === 2); q.yaw = face + (rnd() - 0.5) * 0.4; ppl.push(q); }
      P.spots.set(key, ppl); const mine = new Set(ppl); P.list = ppl.concat(P.list.filter((q) => !mine.has(q)));
    } else if (d > 1000 && P.spots.has(key)) { for (const q of P.spots.get(key)) q.dead = true; P.spots.delete(key); }
  }
  // buses, the sign, the pavilion, the playground towers, the building the footprints miss: {nx, nz, depth, top} or null
  collide(x, z, r, y) {
    const L = this.L; if (!L || !this.solids.length || x < L.bb[0] || x > L.bb[2] || z < L.bb[1] || z > L.bb[3]) return null;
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
}

// a short school bus (a cutaway van with a passenger box), nose toward +z
function bus(vb, yel) {
  const B = S('paint', yel ? '#f2b300' : '#ece5d1'), G = S('glass', '#1f2a33'), K = S('rubber', '#1b1b1b'), Wt = S('paint', '#f7f7f2');
  vb.box(2.2, 2.05, 4.9, 0, 1.55, -0.75, B);
  vb.box(2.24, 0.72, 4.3, 0, 2.02, -0.9, G);
  vb.box(2.24, 0.1, 4.92, 0, 2.6, -0.75, Wt);
  vb.box(2.1, 1.1, 1.25, 0, 1.05, 2.25, B);
  vb.box(1.95, 0.72, 0.08, 0, 2.0, 1.72, G, 0, -0.35);
  vb.box(2.2, 0.25, 0.2, 0, 0.55, 2.9, K); vb.box(2.2, 0.25, 0.2, 0, 0.55, -3.25, K);
  vb.box(2.26, 0.07, 4.9, 0, 1.05, -0.75, K);
  vb.box(0.9, 0.8, 0.05, 0, 1.95, -3.22, G);   // the rear door's window
  for (const [x, c] of [[-0.85, '#d62828'], [-0.55, '#f4a300'], [0.55, '#f4a300'], [0.85, '#d62828']]) vb.cyl(0.1, 0.1, 0.06, x, 2.42, -3.22, S('paint', c), 10, Math.PI / 2);   // warning lights
  for (const x of [-0.75, 0.75]) vb.cyl(0.13, 0.13, 0.06, x, 1.15, 2.89, S('chrome', '#f4f4f0'), 10, Math.PI / 2);   // headlights
  for (const [wx, wz] of [[-0.97, 2.05], [0.97, 2.05], [-0.97, -2.1], [0.97, -2.1]]) vb.cyl(0.42, 0.42, 0.3, wx, 0.42, wz, K, 12, 0, Math.PI / 2);
}
