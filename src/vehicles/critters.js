// Sea life sculpted in code: humpback whale (December is whale season), spinner dolphin and green sea turtle (honu).
// Each is one or two merged meshes with painted vertex colours; the whale keeps a separate fluke group to animate.
import * as THREE from 'three';
import { V, loftZ, blade, ell, tube, Body } from './sculpt.js';

const hx = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lambert = () => new THREE.MeshLambertMaterial({ vertexColors: true });

// ---------- humpback whale: ~13 m, knobbly flat head, long white flippers, pleated throat, black-and-white flukes
export function makeWhale() {
  const dark = hx('#2b3139'), white = hx('#d9dee0'), mid = hx('#5c6670');
  const B = new Body();
  const st = [
    { z: 6.9, y: -0.32, rx: 0.12, ry: 0.08 }, { z: 6.4, y: -0.26, rx: 0.62, ry: 0.34, e: 2.4 }, { z: 5.4, y: -0.18, rx: 1.12, ry: 0.72, e: 2.3, ey: 1.25 },
    { z: 4.0, y: -0.12, rx: 1.52, ry: 1.18, e: 2.1, ey: 1.15 }, { z: 2.2, y: -0.02, rx: 1.68, ry: 1.42, ey: 1.08 }, { z: 0.2, y: 0.04, rx: 1.58, ry: 1.42 },
    { z: -1.8, y: 0.08, rx: 1.24, ry: 1.24 }, { z: -3.4, y: 0.1, rx: 0.82, ry: 0.98 }, { z: -4.7, y: 0.1, rx: 0.46, ry: 0.68 }, { z: -5.7, y: 0.06, rx: 0.24, ry: 0.42 }, { z: -6.35, y: 0.02, rx: 0.14, ry: 0.24 },
  ];
  B.add(loftZ(st, { seg: 22 }), {
    colFn: (x, y, z) => {
      // white throat pleats under the head, pale flanks blending to the dark back
      const throat = z > 0.5 && y < -0.35 - 0.1 * Math.max(0, z - 3), pleat = 0.5 + 0.5 * Math.cos(x * 9.0);
      if (throat) return { col: mix(white, mid, 0.25 + 0.35 * pleat) };
      const belly = sm(-0.2, -1.0, y) * sm(-4.5, -1.5, z) * (z < 0.5 ? 0.6 : 0);
      return { col: mix(dark, mid, belly) };
    },
  });
  // knobs (tubercles) along the head and a low dorsal hump
  for (let i = 0; i < 9; i++) { const z = 6.2 - i * 0.42, x = (i % 2 ? 1 : -1) * (0.18 + (i % 3) * 0.1); B.add(ell(V(x, 0.08 + (6.2 - z) * 0.15, z), [0.09, 0.07, 0.09], { ws: 6, hs: 4 }), { col: dark }); }
  B.add(blade([V(0, 1.28, -1.6), V(0, 1.55, -2.1)], [0.42, 0.12], [0.1, 0.04], { up: V(0, 0, 1) }), { col: dark });
  // pectoral flippers: about a third of the body, white with a dark leading top
  for (const s of [-1, 1]) {
    const P = [V(s * 1.35, -0.75, 3.0), V(s * 2.6, -1.25, 2.1), V(s * 3.7, -1.6, 0.9), V(s * 4.35, -1.8, 0.1)];
    B.add(blade(P, [0.5, 0.42, 0.32, 0.12], [0.14, 0.1, 0.07, 0.04], { up: V(0, 0, 1) }), { colFn: (x, y, z, l, nx, ny) => ({ col: ny > 0.4 && l < 0.7 ? mid : white }) });
  }
  const body = new THREE.Mesh(B.build(), lambert());
  // flukes on their own pivot at the tail stock (animated up and down)
  const T = new Body();
  for (const s of [-1, 1]) T.add(blade([V(0, 0, 0.05), V(s * 0.9, 0, -0.35), V(s * 1.75, 0, -0.55), V(s * 2.3, 0, -0.5)], [0.55, 0.62, 0.42, 0.12], [0.12, 0.09, 0.06, 0.03], { up: V(0, 0, 1), seg: 10 }), { colFn: (x, y, z, l, nx, ny) => ({ col: ny < -0.3 ? mix(white, dark, sm(1.6, 2.3, Math.abs(x)) * 0.8) : dark }) });
  const tail = new THREE.Group(); tail.position.set(0, 0.02, -6.35); tail.add(new THREE.Mesh(T.build(), lambert()));
  const g = new THREE.Group(); g.add(body, tail); g.userData.tail = tail;
  return g;
}

// ---------- spinner dolphin: ~2 m, long beak, falcate dorsal fin, three-tone
export function makeDolphin() {
  const back = hx('#3d4650'), flank = hx('#8a96a2'), belly = hx('#e8ecee');
  const B = new Body();
  const st = [
    { z: 1.38, y: -0.02, rx: 0.025, ry: 0.022 }, { z: 1.12, y: -0.01, rx: 0.05, ry: 0.045 }, { z: 0.98, y: 0.0, rx: 0.1, ry: 0.11 }, { z: 0.86, y: 0.03, rx: 0.16, ry: 0.17 },
    { z: 0.55, y: 0.03, rx: 0.25, ry: 0.27 }, { z: 0.1, y: 0.02, rx: 0.29, ry: 0.31 }, { z: -0.35, y: 0.02, rx: 0.22, ry: 0.26 }, { z: -0.72, y: 0.03, rx: 0.1, ry: 0.17 },
    { z: -0.98, y: 0.02, rx: 0.045, ry: 0.09 }, { z: -1.1, y: 0.01, rx: 0.03, ry: 0.05 },
  ];
  B.add(loftZ(st, { seg: 16 }), { colFn: (x, y, z) => ({ col: y > 0.08 + 0.04 * Math.sin(z * 3.0) ? back : y > -0.09 ? mix(flank, back, sm(-0.09, 0.1, y)) : mix(belly, flank, sm(-0.2, -0.08, y)) }) });
  B.add(blade([V(0, 0.27, 0.0), V(0, 0.42, -0.16), V(0, 0.53, -0.36)], [0.16, 0.1, 0.03], [0.03, 0.022, 0.01], { up: V(0, 0, 1) }), { col: back });
  for (const s of [-1, 1]) B.add(blade([V(s * 0.2, -0.12, 0.55), V(s * 0.33, -0.2, 0.42), V(s * 0.42, -0.24, 0.3)], [0.07, 0.055, 0.02], [0.018, 0.014, 0.008], { up: V(0, 0, 1) }), { col: flank });
  for (const s of [-1, 1]) B.add(blade([V(0, 0.01, -1.06), V(s * 0.14, 0.01, -1.15), V(s * 0.29, 0.01, -1.22)], [0.09, 0.08, 0.025], [0.02, 0.014, 0.008], { up: V(0, 0, 1) }), { col: back });
  for (const s of [-1, 1]) B.add(ell(V(s * 0.115, 0.04, 0.86), [0.014, 0.014, 0.012], { ws: 6, hs: 4 }), { col: [0.03, 0.03, 0.035] });
  const g = new THREE.Group(); g.add(new THREE.Mesh(B.build(), lambert()));
  return g;
}

// ---------- green sea turtle (honu): domed carapace with scutes, cream plastron, long front flippers
const SCUTES = (() => { const c = []; for (let i = 0; i < 5; i++) c.push([0, 0.36 - i * 0.2]); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) c.push([s * 0.3, 0.27 - i * 0.2]); for (let i = 0; i < 11; i++) { const a = -Math.PI * 0.9 + i * (Math.PI * 1.8 / 10); for (const s of [-1, 1]) c.push([s * Math.abs(Math.sin(a)) * 0.49, Math.cos(a) * 0.6]); } return c; })();
export function makeTurtle() {
  const shell = hx('#5e5233'), seam = hx('#2e2616'), light = hx('#8a7a4a'), plast = hx('#d9cc9a'), skin = hx('#6f6a4c'), spot = hx('#a39a72');
  const B = new Body();
  // carapace sampled densely so the scute seams can be painted per vertex
  const st = [];
  for (let i = 0; i <= 22; i++) {
    const z = 0.6 - i * (1.24 / 22), u = (z + 0.02) / 0.62, k = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u), 2.6)));
    st.push({ z, y: 0.07 + 0.05 * k, rx: Math.max(0.05, 0.5 * Math.pow(k, 0.7)), ry: Math.max(0.03, 0.25 * Math.pow(k, 0.9)), ey: 0.34, e: 2.2 });
  }
  B.add(loftZ(st, { seg: 30 }), {
    colFn: (x, y, z) => {
      if (y < 0.09) return { col: plast };
      let d1 = 9, d2 = 9; for (const [cx, cz] of SCUTES) { const d = Math.hypot(x - cx, (z - cz) * 1.1); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
      const edge = 1 - sm(0.0, 0.045, d2 - d1);
      return { col: mix(mix(shell, light, sm(0.25, 0.0, d1) * 0.5), seam, edge * 0.85) };
    },
  });
  // head on a short neck, dark eye, pale scales
  B.add(tube([V(0, 0.1, 0.5), V(0, 0.12, 0.66)], [0.075, 0.07], { seg: 10, capA: 0, capB: 0 }), { col: skin });
  B.add(ell(V(0, 0.13, 0.75), [0.085, 0.07, 0.11], { ws: 12, hs: 8 }), { colFn: (x, y) => ({ col: y > 0.15 ? mix(skin, spot, 0.5) : skin }) });
  for (const s of [-1, 1]) B.add(ell(V(s * 0.062, 0.15, 0.8), [0.016, 0.018, 0.016], { ws: 6, hs: 4 }), { col: [0.02, 0.02, 0.02] });
  // front flippers sweep long and back, rear ones short and rounded
  for (const s of [-1, 1]) {
    B.add(blade([V(s * 0.32, 0.08, 0.32), V(s * 0.6, 0.05, 0.28), V(s * 0.82, 0.03, 0.12), V(s * 0.95, 0.02, -0.05)], [0.11, 0.12, 0.09, 0.03], [0.035, 0.03, 0.02, 0.01], { up: V(0, 0, 1) }), { colFn: (x, y, z, l) => ({ col: Math.sin(x * 40) * Math.sin(z * 40) > 0.6 ? spot : skin }) });
    B.add(blade([V(s * 0.25, 0.07, -0.45), V(s * 0.38, 0.05, -0.55), V(s * 0.45, 0.04, -0.66)], [0.08, 0.08, 0.04], [0.025, 0.02, 0.01], { up: V(0, 0, 1) }), { col: skin });
  }
  const m = new THREE.Mesh(B.build(), lambert()); m.castShadow = m.receiveShadow = true;
  const g = new THREE.Group(); g.add(m);
  return g;
}
