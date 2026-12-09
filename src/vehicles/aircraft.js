// Airliner and island turboprop, sculpted in code: lofted fuselage with crisp painted bands (window line,
// cheat line, belly), swept tapered wings and tail as aerofoil blades, lofted engine nacelles.
import * as THREE from 'three';
import { V, skin, blade, ell, loftZ, Body, bodyMaterial } from './sculpt.js';
import { addNavLights } from './models.js';
import { ENV } from '../world/env.js';

const hx = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };

// fuselage: stations {z, y, rx, ry}; ring vertices are placed exactly on the paint-band edges (eY, relative to the
// local centre in units of ry) so window line and cheat line come out sharp instead of smeared across a facet
function fuselage(st, eY, seg = 22) {
  const as = new Set();
  for (let k = 0; k < seg; k++) as.add(+(k / seg * Math.PI * 2).toFixed(5));
  for (const e of eY) { const a = Math.asin(Math.max(-0.999, Math.min(0.999, e))); as.add(+(((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)).toFixed(5)); as.add(+(Math.PI - a).toFixed(5)); }
  const ang = [...as].sort((a, b) => a - b);
  const rings = st.map((s) => ang.map((a) => V(Math.cos(a) * s.rx, (s.y || 0) + Math.sin(a) * s.ry, s.z)));
  const a = st[0], b = st[st.length - 1];
  return skin(rings, V(0, a.y || 0, a.z - Math.min(a.rx, a.ry) * 0.5), V(0, b.y || 0, b.z + Math.min(b.rx, b.ry) * 0.5));
}

// extra stations (interpolated) where a paint band starts or stops, so its ends are crisp too
function withCuts(F, zs) {
  const out = F.slice();
  for (const z of zs) {
    const i = out.findIndex((s, k) => k < out.length - 1 && s.z <= z && out[k + 1].z >= z); if (i < 0) continue;
    const a = out[i], b = out[i + 1], t = (z - a.z) / (b.z - a.z || 1), L = (k) => (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * t;
    out.splice(i + 1, 0, { z, y: L('y'), rx: L('rx'), ry: L('ry') });
  }
  return out;
}
export function makeAirliner(tail = '#1b5fa8') {
  const B = new Body({ crease: Math.PI / 4 }), white = hx('#f4f6f8'), belly = hx('#c9ced3'), win = hx('#18202b'), tc = hx(tail), metal = hx('#a7b0b8'), dark = hx('#22262b');
  const gloss = [0.32, 0.1], met = [0.3, 0.7];
  // tail cone (-z) to nose (+z), cabin section 3.94 m wide
  const F = [
    { z: -20.2, y: 1.3, rx: 0.22, ry: 0.2 }, { z: -18.4, y: 1.05, rx: 0.7, ry: 0.66 }, { z: -15.8, y: 0.6, rx: 1.3, ry: 1.33 }, { z: -12.6, y: 0.18, rx: 1.84, ry: 1.9 },
    { z: -10.5, y: 0.02, rx: 1.97, ry: 2.05 }, { z: 11.5, y: 0, rx: 1.97, ry: 2.05 }, { z: 13.6, y: -0.02, rx: 1.88, ry: 1.95 }, { z: 14.05, y: -0.03, rx: 1.82, ry: 1.88 }, { z: 14.2, y: -0.035, rx: 1.79, ry: 1.85 },
    { z: 15.0, y: -0.06, rx: 1.58, ry: 1.62 }, { z: 15.65, y: -0.08, rx: 1.34, ry: 1.35 }, { z: 15.8, y: -0.085, rx: 1.27, ry: 1.28 },
    { z: 16.1, y: -0.1, rx: 1.12, ry: 1.12 }, { z: 16.85, y: -0.18, rx: 0.6, ry: 0.58 }, { z: 17.2, y: -0.24, rx: 0.12, ry: 0.12 },
  ];
  B.add(fuselage(withCuts(F, [-14.05, -13.95, -11.65, -11.55, 12.15, 12.25]), [0.155, 0.17, 0.29, 0.305, -0.02, -0.005, 0.06, 0.075, -0.52, 0.27, 0.285, 0.62, 0.64]), {
    rm: gloss, colFn: (x, y, z, l, nx, ny) => {
      const ax = Math.abs(x);
      if (z > 14.12 && z < 15.72 && y > 0.46 && y < 1.02 && ax < 1.4) return { col: win };                                   // cockpit glazing
      if (z > -11.6 && z < 12.2 && y > 0.32 && y < 0.6 && ax > 1.5) return { col: win };                                                                                                 // cabin window line
      if (z > -14 && z < 13.6 && y > -0.05 && y < 0.15 && ax > 1.5) return { col: tc };                                     // cheat line
      if (y < -1.05) return { col: belly };
      return { col: white };
    },
  });
  // wings: low, swept 25 degrees, 5 degrees dihedral; leading-edge slat line in grey
  for (const s of [-1, 1]) {
    const P = [V(s * 1.5, -1.05, 2.4), V(s * 6.5, -0.65, -0.1), V(s * 12, -0.18, -2.9), V(s * 17.1, 0.25, -5.4)];
    B.add(blade(P, [6.4, 4.0, 2.6, 1.3], [0.7, 0.45, 0.28, 0.14], { up: V(0, 0, 1), seg: 12 }), { rm: met, colFn: (x, y, z, l, nx, ny) => ({ col: ny > 0.3 ? white : ny < -0.3 ? belly : metal }) });
    B.add(blade([V(s * 17.05, 0.2, -5.5), V(s * 17.35, 2.0, -6.4)], [1.2, 0.55], [0.12, 0.08], { up: V(0, 0, 1), seg: 8 }), { col: tc, rm: gloss });   // winglet
    // horizontal stabiliser
    B.add(blade([V(s * 0.55, 1.12, -16.9), V(s * 3.5, 1.4, -18.6), V(s * 6.3, 1.62, -20.0)], [3.2, 2.1, 1.1], [0.32, 0.2, 0.1], { up: V(0, 0, 1), seg: 10 }), { col: white, rm: gloss });
    // engine nacelle with pylon; dark intake face, grey core cone behind
    const ex = s * 5.9, ey = -2.05, ez = 4.2;
    B.add(loftZ([{ z: ez - 2.6, x: ex, y: ey + 0.05, rx: 0.42, ry: 0.42 }, { z: ez - 1.9, x: ex, y: ey, rx: 0.85, ry: 0.85 }, { z: ez + 0.6, x: ex, y: ey, rx: 1.06, ry: 1.06 }, { z: ez + 1.9, x: ex, y: ey, rx: 1.02, ry: 1.02 }, { z: ez + 2.15, x: ex, y: ey, rx: 0.92, ry: 0.92 }], { seg: 18 }),
      { rm: met, colFn: (x, y, z) => ({ col: z > ez + 2.0 ? metal : tail === '#ffffff' ? white : z > ez - 1.6 ? white : metal }) });
    B.add(ell(V(ex, ey, ez + 2.08), [0.86, 0.86, 0.06], { ws: 16, hs: 6 }), { col: dark, rm: [0.6, 0.3] });
    B.add(blade([V(ex, ey + 0.8, ez + 0.4), V(ex, ey + 1.25, ez - 0.6)], [2.4, 2.0], [0.22, 0.18], { up: V(0, 0, 1), seg: 6 }), { col: white, rm: gloss });
  }
  // fin: swept, in the tail colour
  B.add(blade([V(0, 1.6, -15.2), V(0, 4.8, -17.9), V(0, 8.1, -20.3)], [5.6, 3.6, 2.0], [0.42, 0.28, 0.14], { up: V(0, 0, 1), seg: 10 }), { col: tc, rm: gloss });
  const g = new THREE.Group(), mesh = new THREE.Mesh(B.build(), ENV.use(bodyMaterial(), 0.5)); g.add(mesh);
  // landing gear (shown on approach and departure)
  const gear = new THREE.Group(), gm = new THREE.MeshLambertMaterial({ color: '#2a2a2a' });
  for (const [x, z] of [[0, 12.5], [-2.6, 1.4], [2.6, 1.4]]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 6), gm); strut.position.set(x, -2.6, z); gear.add(strut);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.5, 12), gm); wheel.rotation.z = Math.PI / 2; wheel.position.set(x, -3.6, z); gear.add(wheel);
  }
  g.add(gear); g.userData.gear = gear; g.userData.gearH = 4.1;
  return addNavLights(g, [[17.2, 0.25, -5.5, '#ff2a1a', 1.2], [-17.2, 0.25, -5.5, '#22ff5a', 1.2], [17.3, 0.3, -5.8, '#ffffff', 1.6, 2], [-17.3, 0.3, -5.8, '#ffffff', 1.6, 2],
    [0, 1.3, -20.4, '#ffffff', 1.1], [0, 2.1, 1, '#ff1a0a', 1.4, 1], [0, -2.1, 3, '#ff1a0a', 1.4, 1], [2.2, -1.2, 3.6, '#fff4dc', 3.2, 4], [-2.2, -1.2, 3.6, '#fff4dc', 3.2, 4]]);
}

export function makeTurboprop(c = '#0e8c7a') {
  const B = new Body({ crease: Math.PI / 4 }), white = hx('#f4f6f8'), belly = hx('#cfd4d8'), win = hx('#18202b'), tc = hx(c), metal = hx('#a7b0b8'), dark = hx('#1d1f22');
  const gloss = [0.34, 0.08];
  const F = [
    { z: -13.6, y: 1.05, rx: 0.18, ry: 0.2 }, { z: -12.2, y: 0.85, rx: 0.55, ry: 0.6 }, { z: -9.8, y: 0.45, rx: 1.05, ry: 1.12 }, { z: -7.4, y: 0.1, rx: 1.34, ry: 1.42 },
    { z: 8.0, y: 0, rx: 1.36, ry: 1.44 }, { z: 9.6, y: -0.05, rx: 1.28, ry: 1.32 }, { z: 9.85, y: -0.06, rx: 1.25, ry: 1.28 }, { z: 9.98, y: -0.065, rx: 1.23, ry: 1.26 },
    { z: 11.0, y: -0.12, rx: 1.0, ry: 1.0 }, { z: 11.22, y: -0.13, rx: 0.93, ry: 0.92 }, { z: 11.35, y: -0.14, rx: 0.88, ry: 0.87 }, { z: 12.1, y: -0.2, rx: 0.55, ry: 0.52 }, { z: 12.6, y: -0.28, rx: 0.12, ry: 0.12 },
  ];
  B.add(fuselage(withCuts(F, [-9.05, -8.95, -7.25, -7.15, 8.55, 8.65, 9.35, 9.45]), [0.2, 0.22, 0.4, 0.42, -0.1, -0.08, 0.02, 0.04, -0.55, 0.3, 0.32, 0.66, 0.68]), {
    rm: gloss, colFn: (x, y, z) => {
      const ax = Math.abs(x);
      if (z > 9.92 && z < 11.28 && y > 0.36 && y < 0.78 && ax < 1.0) return { col: win };
      if (z > -7.2 && z < 8.6 && y > 0.28 && y < 0.58 && ax > 1.0) return { col: win };
      if (z > -9 && z < 9.4 && y > -0.12 && y < 0.05 && ax > 1.0) return { col: tc };
      if (y < -0.85) return { col: belly };
      return { col: white };
    },
  });
  // high wing, straight and tapered, root fairing on the cabin roof
  for (const s of [-1, 1]) {
    B.add(blade([V(s * 0.9, 1.5, 1.6), V(s * 6, 1.62, 1.45), V(s * 13.6, 1.82, 1.1)], [2.7, 2.3, 1.35], [0.4, 0.3, 0.14], { up: V(0, 0, 1), seg: 10 }), { col: white, rm: gloss });
    // nacelle under the wing, spinner in front
    const ex = s * 4.2, ey = 1.05, ez = 1.9;
    B.add(loftZ([{ z: ez - 3.4, x: ex, y: ey + 0.1, rx: 0.2, ry: 0.22 }, { z: ez - 2.0, x: ex, y: ey, rx: 0.52, ry: 0.6 }, { z: ez + 1.0, x: ex, y: ey, rx: 0.58, ry: 0.64 }, { z: ez + 2.1, x: ex, y: ey, rx: 0.46, ry: 0.5 }], { seg: 14 }), { col: white, rm: gloss });
    B.add(ell(V(ex, ey, ez + 2.45), [0.32, 0.32, 0.5], { ws: 12, hs: 8 }), { col: dark, rm: [0.4, 0.3] });
    // horizontal stabiliser on top of the fin (T-tail)
    B.add(blade([V(0, 5.2, -12.4), V(s * 2.4, 5.25, -12.9), V(s * 4.3, 5.3, -13.3)], [2.0, 1.6, 1.0], [0.2, 0.14, 0.08], { up: V(0, 0, 1), seg: 8 }), { col: tc, rm: gloss });
  }
  B.add(blade([V(0, 1.1, -8.8), V(0, 3.2, -10.8), V(0, 5.25, -12.5)], [4.0, 2.9, 2.1], [0.34, 0.24, 0.16], { up: V(0, 0, 1), seg: 10 }), { col: tc, rm: gloss });
  const g = new THREE.Group(); g.add(new THREE.Mesh(B.build(), ENV.use(bodyMaterial(), 0.45)));
  // propellers: a blurred disc of four blades each (spun by the ambient code)
  g.userData.props = [-1, 1].map((s) => {
    const P = new Body(); for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2; P.add(blade([V(0, 0, 0), V(Math.cos(a) * 1.75, Math.sin(a) * 1.75, 0)], [0.22, 0.1], [0.05, 0.03], { up: V(-Math.sin(a), Math.cos(a), 0.4).normalize(), seg: 6 }), { col: dark }); }
    const p = new THREE.Mesh(P.build(), new THREE.MeshLambertMaterial({ vertexColors: true })); p.position.set(s * 4.2, 1.05, 4.25); g.add(p); return p;
  });
  const gear = new THREE.Group(), gm = new THREE.MeshLambertMaterial({ color: '#2a2a2a' });
  for (const [x, z] of [[0, 6.5], [-1.6, 0], [1.6, 0]]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.4, 6), gm); strut.position.set(x, -1.9, z); gear.add(strut);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.35, 12), gm); wheel.rotation.z = Math.PI / 2; wheel.position.set(x, -2.6, z); gear.add(wheel);
  }
  g.add(gear); g.userData.gear = gear; g.userData.gearH = 3.0;
  return addNavLights(g, [[13.6, 1.82, 1.1, '#ff2a1a', 1], [-13.6, 1.82, 1.1, '#22ff5a', 1], [13.7, 1.85, 0.8, '#ffffff', 1.3, 2], [-13.7, 1.85, 0.8, '#ffffff', 1.3, 2],
    [0, 5.4, -13.6, '#ffffff', 0.9], [0, 1.5, -2, '#ff1a0a', 1.1, 1], [0, -0.5, 8.6, '#fff4dc', 2.6, 4]]);
}
