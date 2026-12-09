// Boats moored in the marinas: sloops with furled covers, motor yachts and sportfishers with tuna towers, tied up in the
// slips along the map's piers. Built into the piers' own mesh (no extra draw calls); the hulls are solid to the player's boat.
import * as THREE from 'three';
import { S } from './props.js';

const WHITE = S('paint', '#f4f4ef'), CREAM = S('paint', '#efe9da'), DECKW = S('wood', '#a27f55'), MAST = S('metal', '#c8ccd1'), DARK = S('glass', '#1d2731');
const STRIPES = ['#1d3557', '#0b3d91', '#7a1f2b', '#14532d', '#111111', '#2a6f97', '#8c2f39'];
const COVERS = ['#1f4e79', '#123e6b', '#7a1f2b', '#2f5233', '#a68a5b', '#14385e', '#3c3c3c'];

// a deck outline (bow at +z) extruded from y0 up to y1
function hullGeo(L, B, y0, y1, fine = 0.45) {
  const s = new THREE.Shape(), hl = L / 2, st = B * 0.44;
  s.moveTo(-st, -hl); s.lineTo(st, -hl); s.quadraticCurveTo(B / 2, -hl * 0.6, B / 2, -hl * 0.05);
  s.quadraticCurveTo(B / 2 * 0.98, hl * fine, 0, hl); s.quadraticCurveTo(-B / 2 * 0.98, hl * fine, -B / 2, -hl * 0.05);
  s.quadraticCurveTo(-B / 2, -hl * 0.6, -st, -hl);
  const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 2 });
  g.rotateX(Math.PI / 2); g.translate(0, y1, 0);   // shape +y (the bow) → +z; the extrusion hangs down from y1 to y0
  g.computeVertexNormals();
  return g;
}
const GEO = new Map(), BOX = new THREE.BoxGeometry(1, 1, 1), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
// a plain 12-triangle box (the props' chamfered box is 44: too many for hundreds of hulls)
const bx = (vb, w, h, d, x, y, z, col) => vb.geo(BOX, col, _m.compose(_p.set(x, y, z), _q.identity(), _s.set(w, h, d)));
const hull = (k, L, B, y0, y1, fine) => { let g = GEO.get(k); if (!g) GEO.set(k, g = hullGeo(L, B, y0, y1, fine)); return g; };

// one boat at the VB's current frame: waterline at y = 0, bow toward +z. Returns [length, beam].
export function mooredBoat(vb, type, r) {
  const stripe = S('paint', STRIPES[Math.floor(r() * STRIPES.length)]);
  if (type === 0) {   // sloop
    const L = 10, B = 3.3;
    vb.geo(hull('s', L, B, -0.35, 0.82), r() < 0.85 ? WHITE : CREAM); vb.geo(hull('sb', L * 1.006, B * 1.012, -0.05, 0.1), stripe);
    bx(vb, 1.7, 0.08, 2.3, 0, 0.78, -3.2, DECKW);                                   // cockpit sole
    bx(vb, 1.95, 0.5, 3.5, 0, 1.06, -0.15, WHITE);                                  // cabin trunk
    bx(vb, 1.97, 0.16, 2.4, 0, 1.14, -0.1, DARK);                                   // ports
    const mh = 12.5 + r() * 2.5;
    vb.cyl(0.065, 0.085, mh, 0, 0.82 + mh / 2, 0.95, MAST, 4, 0, 0, 0, true);                       // mast
    vb.rod([0, 2.3, 0.95], [0, 2.25, -3.4], 0.055, MAST, 4);                        // boom
    bx(vb, 0.38, 0.44, 3.7, 0, 2.55, -1.15, S('canvas', COVERS[Math.floor(r() * COVERS.length)]));   // sail cover on the boom
    vb.rod([0, 0.82 + mh, 0.95], [0, 0.9, 4.85], 0.016, MAST, 3); vb.rod([0, 0.82 + mh, 0.95], [0, 0.9, -4.9], 0.016, MAST, 3);   // forestay, backstay
    return [L, B];
  }
  if (type === 1) {   // motor yacht
    const L = 13.5, B = 4.3;
    vb.geo(hull('y', L, B, -0.4, 1.3, 0.3), WHITE); vb.geo(hull('yb', L * 1.005, B * 1.01, 0.95, 1.12, 0.3), stripe);
    bx(vb, 3.5, 1.45, 6.4, 0, 2.02, -1.2, WHITE); bx(vb, 3.54, 0.55, 5.4, 0, 2.2, -1.0, DARK);   // saloon, windows
    bx(vb, 3.1, 0.75, 3.4, 0, 3.12, -1.9, WHITE);                                    // flybridge
    bx(vb, 3.2, 0.09, 3.0, 0, 4.25, -2.1, WHITE); for (const x of [-1.4, 1.4]) vb.rod([x, 3.5, -0.8], [x, 4.22, -0.8], 0.04, MAST, 3);   // hardtop
    bx(vb, 2.6, 0.08, 2.6, 0, 1.3, -5.3, DECKW);                                    // swim platform deck
    return [L, B];
  }
  // sportfisher with a tuna tower and outriggers
  const L = 11.5, B = 4.0;
  vb.geo(hull('f', L, B, -0.4, 1.35, 0.35), WHITE); vb.geo(hull('fb', L * 1.005, B * 1.01, -0.05, 0.12, 0.35), stripe);
  bx(vb, 3.3, 1.35, 4.2, 0, 2.0, 0.9, WHITE); bx(vb, 3.34, 0.5, 3.4, 0, 2.15, 1.3, DARK);   // cabin
  bx(vb, 2.6, 0.08, 2.2, 0, 2.72, 0.2, CREAM);                                          // bridge deck
  const top = 7.0; for (const [x, z] of [[-1.1, 1.3], [1.1, 1.3], [-1.1, -0.9], [1.1, -0.9]]) vb.rod([x, 2.7, z], [x * 0.55, top, z * 0.6 + 0.1], 0.045, MAST, 3);   // tower legs
  bx(vb, 1.4, 0.08, 1.3, 0, top, 0.3, MAST);
  for (const s of [-1, 1]) vb.rod([s * 1.6, 2.6, 0.4], [s * 3.2, 9.8, -3.6], 0.035, MAST, 3);   // outriggers
  return [L, B];
}
