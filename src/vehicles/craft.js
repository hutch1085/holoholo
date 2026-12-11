// Boats around the islands, sculpted in code: one lofted-hull generator (round or V sections, flared bow, sheer
// that rises forward, transom stern, painted bottom/boot stripe/topsides/deck) shared by the sailboat, the tour
// catamaran, the sportfisher, the jet ski, the six-seat outrigger canoe and the double-hulled voyaging canoe.
import * as THREE from 'three';
import { V, skin, tube, ell, loft, Body } from './sculpt.js';
import { makeRiderBody } from './people.js';
import { swapIn } from './cast.js';
import { addNavLights } from './models.js';

const hx = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lam = (o = {}) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });

// hull along z (bow at +z), waterline y = 0
export function hullGeo({ L, B, sheer = 0.8, D = 0.6, bowRise = 0.3, keelRise = 0.5, stern = 0.7, e = 1.8, crown = 0.04, n = 26, seg = 18, manu = 0 }) {
  const rings = [], nl = Math.round(seg * 0.62), nd = seg - nl;
  for (let i = 0; i <= n; i++) {
    const t = i / n, z = -L / 2 + L * t;
    const aft = stern + (1 - stern) * sm(0, 0.35, t), fwd = t > 0.52 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.52) / 0.48, 1.7))) : 1;
    const b = Math.max(0.012, (B / 2) * aft * fwd);
    const sh = sheer + bowRise * Math.pow(Math.max(0, (t - 0.45) / 0.55), 2) + manu * (Math.pow(Math.max(0, (t - 0.8) / 0.2), 2) + Math.pow(Math.max(0, (0.2 - t) / 0.2), 2));
    const kl = -D * (1 - keelRise * Math.pow(Math.max(0, (t - 0.55) / 0.45), 1.5)) * (t < 0.06 && stern > 0.3 ? 0.85 + t * 2.5 : 1);
    const r = [];
    for (let k = 0; k < nl; k++) { const a = (k / (nl - 1)) * Math.PI, c = Math.cos(a), s = Math.sin(a); r.push(V(b * Math.sign(c) * Math.pow(Math.abs(c), 2 / e), sh - (sh - kl) * Math.pow(s, 2 / e), z)); }
    for (let k = 1; k <= nd; k++) { const x = -b + (2 * b * k) / (nd + 1); r.push(V(x, sh + crown * (1 - (x / b) ** 2) * (b > 0.05 ? 1 : 0), z)); }
    rings.push(r);
  }
  const a = rings[0], c0 = a.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / a.length);
  const last = rings[rings.length - 1], c1 = last.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / last.length);
  return skin(rings, c0.setZ(-L / 2 - 0.001), c1.setZ(L / 2 + 0.02));
}
// paint a hull: deck on top, topsides, a boot stripe at the waterline, antifouling below
const hullPaint = ({ top, boot, bottom, deck, sheerY }) => (x, y, z, l, nx, ny) =>
  (ny > 0.75 && y > sheerY - 0.05 ? { col: deck } : y < -0.04 ? { col: bottom } : y < 0.1 ? { col: boot } : { col: top });

// a cambered triangular sail from luff points (bottom->top) to a clew, as a double-sided surface
function sailGeo(tack, head, clew, camber = 0.35, rows = 10, cols = 6) {
  const P = [], I = [], up = head.clone().sub(tack), across = clew.clone().sub(tack);
  const nrm = new THREE.Vector3().crossVectors(up, across).normalize();
  for (let r = 0; r <= rows; r++) {
    const v = r / rows, luff = tack.clone().lerp(head, v), lee = clew.clone().lerp(head, v);
    for (let c = 0; c <= cols; c++) { const u = c / cols, p = luff.clone().lerp(lee, u).addScaledVector(nrm, camber * Math.sin(Math.PI * u) * (1 - v * 0.7) * luff.distanceTo(lee) / 3); P.push(p.x, p.y, p.z); }
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e2 = d + 1; I.push(a, b, d, b, e2, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  return g;
}
const sailMat = () => new THREE.MeshLambertMaterial({ color: '#f6f3ea', side: THREE.DoubleSide });

// ---------- cruising sailboat (~10 m)
export function makeSailboat(c = '#ffffff') {
  const B = new Body({ crease: Math.PI / 5 }), hullC = hx(c), navy = hx('#14325c'), red = hx('#7a2a24'), teak = hx('#b08a5a'), white = hx('#f3f2ee'), metal = hx('#c9ced3');
  B.add(hullGeo({ L: 10, B: 3.3, sheer: 0.95, D: 0.75, bowRise: 0.28, stern: 0.72, e: 1.9 }), { colFn: hullPaint({ top: hullC, boot: navy, bottom: red, deck: white, sheerY: 0.95 }) });
  // keel fin and rudder
  B.add(loft([{ y: -1.9, rx: 0.06, rz: 0.55 }, { y: -0.6, rx: 0.12, rz: 0.75 }], { seg: 10, domeA: 0.2, domeB: 0 }), { col: red });
  // cabin trunk with dark windows, cockpit coaming
  B.add(loft([{ y: 0.95, rx: 1.05, rz: 1.7, z: 0.4, e: 4 }, { y: 1.11, rx: 1.02, rz: 1.66, z: 0.39, e: 4 }, { y: 1.13, rx: 1.02, rz: 1.65, z: 0.39, e: 4 }, { y: 1.31, rx: 0.98, rz: 1.6, z: 0.37, e: 4 }, { y: 1.33, rx: 0.98, rz: 1.59, z: 0.37, e: 4 }, { y: 1.45, rx: 0.95, rz: 1.55, z: 0.35, e: 4 }], { seg: 20, domeA: 0.02, domeB: 0.12, domeRings: 2 }), { colFn: (x, y, z) => ({ col: y > 1.12 && y < 1.32 && Math.abs(z - 0.35) < 1.2 && Math.abs(x) > 0.75 ? hx('#1a2330') : white }) });
  B.add(tube([V(0, 0.95, 4.6), V(0, 1.5, 5.05)], [0.04, 0.04], { seg: 6 }), { col: metal });   // bow pulpit
  const g = new THREE.Group(); g.add(new THREE.Mesh(B.build(), lam()));
  const rig = new Body({ crease: Math.PI / 5 });
  rig.add(tube([V(0, 1.4, 0.9), V(0, 14.2, 0.9)], [0.09, 0.06], { seg: 8, step: 1 }), { col: metal });            // mast
  rig.add(tube([V(0, 2.4, 0.95), V(0, 2.3, -3.6)], [0.07, 0.05], { seg: 8, step: 1 }), { col: metal });            // boom
  rig.add(tube([V(0, 14.1, 0.9), V(0, 1.2, 4.95)], [0.012, 0.012], { seg: 4, step: 2, capA: 0, capB: 0 }), { col: metal });   // forestay
  g.add(new THREE.Mesh(rig.build(), lam()));
  g.add(new THREE.Mesh(sailGeo(V(0, 2.45, 0.85), V(0, 13.9, 0.85), V(0, 2.4, -3.5), 0.45), sailMat()));
  g.add(new THREE.Mesh(sailGeo(V(0, 1.3, 4.85), V(0, 12.0, 1.0), V(0, 1.5, 0.2), 0.35, 8, 5), sailMat()));
  g.userData.len = 10; g.userData.beam = 3.3;
  return g;
}

// ---------- tour catamaran (~15 m): twin hulls, trampoline forward, deckhouse aft, big main
export function makeCatamaran() {
  const B = new Body({ crease: Math.PI / 5 }), white = hx('#f5f5f0'), blue = hx('#1f6fb2'), bottom = hx('#2a3440'), deck = hx('#e8e2d0'), net = hx('#2b2f36'), glass = hx('#1a2330');
  for (const x of [-2.9, 2.9]) { const h = hullGeo({ L: 15, B: 1.5, sheer: 1.05, D: 0.65, bowRise: 0.35, stern: 0.55, e: 1.6, n: 30 }); h.translate(x, 0, 0); B.add(h, { colFn: hullPaint({ top: white, boot: blue, bottom, deck: white, sheerY: 1.05 }) }); }
  B.add(loft([{ y: 1.05, rx: 3.6, rz: 3.2, z: -3.2, e: 6 }, { y: 1.3, rx: 3.6, rz: 3.2, z: -3.2, e: 6 }], { seg: 24, domeA: 0.02, domeB: 0.02, domeRings: 1 }), { col: deck });                 // solid deck aft
  B.add(loft([{ y: 1.12, rx: 2.3, rz: 2.4, z: 2.3, e: 8 }, { y: 1.16, rx: 2.3, rz: 2.4, z: 2.3, e: 8 }], { seg: 20, domeA: 0.02, domeB: 0.02, domeRings: 1 }), { col: net });                   // trampoline
  B.add(loft([{ y: 1.3, rx: 2.0, rz: 1.8, z: -3.6, e: 4 }, { y: 1.79, rx: 1.95, rz: 1.73, z: -3.64, e: 4 }, { y: 1.81, rx: 1.95, rz: 1.72, z: -3.64, e: 4 }, { y: 2.34, rx: 1.88, rz: 1.64, z: -3.68, e: 4 }, { y: 2.36, rx: 1.88, rz: 1.63, z: -3.68, e: 4 }, { y: 2.6, rx: 1.85, rz: 1.6, z: -3.7, e: 4 }], { seg: 20, domeA: 0.02, domeB: 0.15, domeRings: 2 }), { colFn: (x, y) => ({ col: y > 1.8 && y < 2.35 ? glass : white }) });   // deckhouse
  const g = new THREE.Group(); g.add(new THREE.Mesh(B.build(), lam()));
  const rig = new Body({ crease: Math.PI / 5 });
  rig.add(tube([V(0, 1.3, 0.2), V(0, 17.5, 0.2)], [0.12, 0.08], { seg: 8, step: 1 }), { col: hx('#cfd3d6') });
  rig.add(tube([V(0, 3.0, 0.25), V(0, 2.9, -6.0)], [0.09, 0.07], { seg: 8, step: 1 }), { col: hx('#cfd3d6') });
  g.add(new THREE.Mesh(rig.build(), lam()));
  g.add(new THREE.Mesh(sailGeo(V(0, 3.05, 0.15), V(0, 17.2, 0.15), V(0, 3.0, -5.9), 0.4), sailMat()));
  g.userData.len = 15; g.userData.beam = 7.3;
  return g;
}

// ---------- sportfisher (~12 m): flared bow, cabin with dark glass, flybridge, outriggers
export function makeFishingBoat(c = '#f4f4f0') {
  const B = new Body({ crease: Math.PI / 5 }), top = hx(c), boot = hx('#2e86c1'), bottom = hx('#1c2833'), deck = hx('#e9ebe8'), glass = hx('#14202c'), metal = hx('#c9ced3');
  B.add(hullGeo({ L: 12, B: 4.0, sheer: 1.25, D: 0.85, bowRise: 0.55, stern: 0.88, e: 1.35, n: 28 }), { colFn: hullPaint({ top, boot, bottom, deck, sheerY: 1.25 }) });
  B.add(loft([{ y: 1.25, rx: 1.65, rz: 2.4, z: 1.2, e: 4 }, { y: 1.94, rx: 1.61, rz: 2.3, z: 1.11, e: 4 }, { y: 1.96, rx: 1.61, rz: 2.29, z: 1.11, e: 4 }, { y: 2.54, rx: 1.57, rz: 2.2, z: 1.04, e: 4 }, { y: 2.56, rx: 1.57, rz: 2.19, z: 1.04, e: 4 }, { y: 2.85, rx: 1.55, rz: 2.15, z: 1.0, e: 4 }], { seg: 20, domeA: 0.02, domeB: 0.1, domeRings: 2 }), { colFn: (x, y, z) => ({ col: y > 1.95 && y < 2.55 && (z > 2.2 || Math.abs(x) > 1.35) ? glass : top }) });
  B.add(loft([{ y: 2.9, rx: 1.4, rz: 1.5, z: 0.6, e: 4 }, { y: 3.25, rx: 1.4, rz: 1.5, z: 0.6, e: 4 }], { seg: 18, domeA: 0.02, domeB: 0.02, domeRings: 1 }), { col: top });   // flybridge
  for (const s of [-1, 1]) B.add(tube([V(s * 1.6, 1.4, 0.2), V(s * 4.6, 7.2, -2.5)], [0.04, 0.025], { seg: 6, step: 2 }), { col: metal });   // outriggers
  for (const [x, z] of [[-1.2, 1.7], [1.2, 1.7], [-1.2, -0.5], [1.2, -0.5]]) B.add(tube([V(x, 3.25, z), V(x * 0.8, 6.2, z * 0.6 + 0.2)], [0.035, 0.03], { seg: 6, step: 2 }), { col: metal });   // tower legs
  B.add(loft([{ y: 6.1, rx: 1.05, rz: 1.25, z: 0.65, e: 6 }, { y: 6.22, rx: 1.05, rz: 1.25, z: 0.65, e: 6 }], { seg: 16, domeA: 0.02, domeB: 0.02, domeRings: 1 }), { col: top });
  const g = new THREE.Group(); g.add(new THREE.Mesh(B.build(), lam()));
  g.userData.len = 12; g.userData.beam = 4;
  return g;
}

// ---------- jet ski with a rider (the rider is the motorcycle rider's body, posed onto this seat and bars)
export function makeJetSki(c = '#ffd60a') {
  const B = new Body({ crease: Math.PI / 5 }), paint = hx(c), white = hx('#f3f3f0'), dark = hx('#1d1f22');
  B.add(hullGeo({ L: 3.1, B: 1.1, sheer: 0.4, D: 0.2, bowRise: 0.2, keelRise: 0.6, stern: 0.82, e: 1.5, crown: 0.08, n: 22, seg: 26 }), { colFn: (x, y) => ({ col: y > 0.27 ? paint : y > 0.06 ? white : dark }) });
  B.add(loft([{ y: 0.4, rx: 0.23, rz: 0.6, z: -0.38, e: 3 }, { y: 0.58, rx: 0.21, rz: 0.56, z: -0.4, e: 3 }], { seg: 14, domeA: 0.02, domeB: 0.2, domeRings: 2 }), { col: hx('#34383e') });   // seat
  B.add(loft([{ y: 0.36, rx: 0.3, rz: 0.36, z: 0.45, e: 2.5 }, { y: 0.47, rx: 0.17, rz: 0.2, z: 0.25, e: 2.5 }], { seg: 12, domeA: 0.02, domeB: 0.4, domeRings: 2 }), { col: paint });   // steering column
  B.add(tube([V(-0.34, 0.5, 0.165), V(0, 0.51, 0.2), V(0.34, 0.5, 0.165)], [0.022, 0.022, 0.022], { seg: 6, step: 0.2 }), { col: dark });     // handlebar
  const g = new THREE.Group(); g.add(new THREE.Mesh(B.build(), lam()));
  // rider: hips on the seat, hands on the bars (the rider's grips sit 0.57 m ahead and 0.11 m below the hips)
  const shirt = ['#ff4fa3', '#2ec4b6', '#ff7a3d', '#1d3557'][Math.floor(Math.random() * 4)];
  const r = makeRiderBody(shirt, null, { helmet: false, lo: true, pack: false });
  r.position.set(0, 0.61 - 0.985, -0.23); g.add(r);
  swapIn(r, 'art/people/riders.png', 'ski', { shirt, pants: ['#1d3557', '#e63946', '#2a9d8f'][Math.floor(Math.random() * 3)], skin: ['#8d5524', '#c68642', '#e0ac69'][Math.floor(Math.random() * 3)], hair: '#1d1510' });
  g.userData.len = 3.2; g.userData.beam = 1.2;
  return g;
}

// ---------- seated paddler: torso, head, arms on a paddle (the paddle swings on a pivot at the hands)
function paddler(shirt, skinC, hairC, side) {
  const B = new Body({ crease: Math.PI / 5 }), sk = hx(skinC);
  B.add(loft([{ y: 0.0, rx: 0.16, rz: 0.11, e: 2.4 }, { y: 0.25, rx: 0.15, rz: 0.1, e: 2.4 }, { y: 0.45, rx: 0.18, rz: 0.1, e: 2.6 }, { y: 0.52, rx: 0.12, rz: 0.08 }], { seg: 9, domeA: 0.3, domeB: 0.4, domeRings: 2 }), { col: hx(shirt) });
  B.add(ell(V(0, 0.7, 0.02), [0.09, 0.11, 0.1], { ws: 8, hs: 6 }), { col: sk });
  B.add(ell(V(0, 0.73, -0.005), [0.098, 0.1, 0.105], { ws: 8, hs: 4, th0: 0, th1: Math.PI * 0.55, rot: [-0.4, 0, 0] }), { col: hx(hairC) });
  for (const s of [-1, 1]) B.add(tube([V(s * 0.17, 0.46, 0), V(s * 0.22, 0.3, 0.2), V(side * 0.12 + s * 0.06, 0.35 + (s === side ? -0.25 : 0.25), 0.35)], [0.045, 0.038, 0.03], { seg: 5, step: 0.16, capRings: 1 }), { col: sk });
  const body = new THREE.Mesh(B.build(), lam());
  const P = new Body({ crease: Math.PI / 5 });
  P.add(tube([V(0, 0.55, 0), V(0, -0.85, 0)], [0.018, 0.018], { seg: 4, step: 0.7, capRings: 1 }), { col: hx('#5a3d1e') });
  P.add(ell(V(0, -1.05, 0), [0.012, 0.25, 0.1], { ws: 6, hs: 4 }), { col: hx('#3a2a16') });
  const pad = new THREE.Group(); pad.position.set(side * 0.24, 0.35, 0.34); pad.add(new THREE.Mesh(P.build(), lam()));
  const g = new THREE.Group(); g.add(body, pad); g.userData.pad = pad;
  swapIn(body, 'art/people/riders.png', side > 0 ? 'pad_r' : 'pad_l', { shirt, skin: skinC, hair: hairC, pants: '#1d3557', lod: true });
  return g;
}

// ---------- six-seat outrigger canoe (waʻa, OC6), v77: a long slender hull whose ends sweep up into the manu, a thin dark
// rub rail with a pin-stripe under it, covered bow and stern decks and the open middle where the six sit; the ama out on
// the left (port: +x when the bow is +z — it was on the right), held by two arched ʻiako lashed at the gunwale and the ama.
// Shared by the canoes out paddling, the beach-boy canoes pulled up on the sand and the club racks (waaBody).
const WAA = { L: 13.6, B: 0.58, sheer: 0.36, D: 0.24, bowRise: 0.1, keelRise: 0.16, stern: 0.04, e: 1.6, manu: 0.34 };
const waaSheer = (z) => { const t = (z + WAA.L / 2) / WAA.L; return WAA.sheer + WAA.bowRise * Math.pow(Math.max(0, (t - 0.45) / 0.55), 2) + WAA.manu * (Math.pow(Math.max(0, (t - 0.8) / 0.2), 2) + Math.pow(Math.max(0, (0.2 - t) / 0.2), 2)); };
export const WAA_IAKO = [2.3, -1.55], WAA_AMA_X = 2.55;
export function waaBody(c = '#c0392b', { ama: amaC = null, deck: deckC = '#efe8d8', stripe = '#f4efe2' } = {}) {
  const B = new Body({ crease: Math.PI / 5 }), paint = hx(c), dark = hx('#151617'), cock = hx('#232528'), deck = hx(deckC), pin = hx(stripe), wood = hx('#7a5634'), rope = hx('#d9c9a0');
  const lit = new THREE.Color(c).lerp(new THREE.Color('#ffffff'), 0.18), amaCol = hx(amaC || ('#' + lit.getHexString()));
  B.add(hullGeo({ ...WAA, n: 46, seg: 14 }), { colFn: (x, y, z, l, nx, ny) => {
    const sh = waaSheer(z);
    if (ny > 0.62 && y > sh - 0.06) return { col: Math.abs(z) < 4.95 ? cock : deck };   // the open middle; covered ends
    if (y > sh - 0.055) return { col: dark };                                              // rub rail
    if (y > sh - 0.125 && y < sh - 0.095) return { col: pin };                             // pin-stripe
    return { col: paint };
  } });
  // seat 1's and seat 6's coaming: a lip round the open middle
  for (const s of [-1, 1]) B.add(tube([V(-0.2, waaSheer(s * 4.95) + 0.02, s * 4.95), V(0.2, waaSheer(s * 4.95) + 0.02, s * 4.95)], [0.025, 0.025], { seg: 5, step: 0.2, capRings: 1 }), { col: dark });
  // the ama: a slim float, its nose lifted, on the left
  const a = hullGeo({ L: 6.6, B: 0.3, sheer: 0.17, D: 0.12, bowRise: 0.14, keelRise: 0.35, stern: 0.04, e: 1.8, n: 24, seg: 10, manu: 0.06 }); a.translate(WAA_AMA_X, 0, 0.45);
  B.add(a, { colFn: (x, y) => ({ col: y > 0.15 ? hx('#2a2b2d') : amaCol }) });
  // the two ʻiako: across the hull from the far gunwale, up in an arch and down onto the ama, lashed at both ends
  for (const z of WAA_IAKO) {
    const y0 = waaSheer(z);
    B.add(tube([V(-0.36, y0 + 0.05, z), V(0.3, y0 + 0.08, z), V(0.95, y0 + 0.25, z), V(1.75, y0 + 0.22, z), V(2.35, 0.36, z), V(WAA_AMA_X, 0.2, z)], [0.06, 0.06, 0.055, 0.05, 0.046, 0.045], { seg: 7, step: 0.12, capRings: 1 }), { col: wood });
    for (const [x, y, r] of [[-0.3, y0 + 0.05, 0.075], [0.3, y0 + 0.08, 0.075], [WAA_AMA_X, 0.24, 0.07]]) B.add(tube([V(x - 0.06, y, z), V(x + 0.06, y, z)], [r, r], { seg: 7, step: 0.12, capRings: 1 }), { col: rope });
  }
  return B;
}
export function makeOutrigger(c = '#c0392b') {
  const g = new THREE.Group(); g.add(new THREE.Mesh(waaBody(c).build(), lam()));
  const skins = ['#8d5524', '#c68642', '#e0ac69', '#a86b3c'], shirts = ['#f4f1de', '#1d3557', '#e63946', '#2a9d8f', '#ffd60a', '#ff70a6'], hair = ['#120d0a', '#2b1a12', '#3b2a1a'];
  const paddles = [];
  for (let i = 0; i < 6; i++) { const p = paddler(shirts[i], skins[i % 4], hair[i % 3], i % 2 ? -1 : 1); p.position.set(0, 0.2, 5.0 - i * 1.85); g.add(p); paddles.push(p.userData.pad); }
  g.userData.paddles = paddles; g.userData.len = 13.6; g.userData.beam = 3.2;
  return g;
}

// ---------- double-hulled voyaging canoe (waʻa kaulua): dark hulls with upswept manu, lashed deck, crab-claw sails
export function makeVoyagingCanoe() {
  const B = new Body({ crease: Math.PI / 5 }), hullC = hx('#2b1d16'), deckC = hx('#8a6a45'), lash = hx('#c9b48a'), shelter = hx('#a08860');
  for (const x of [-3.2, 3.2]) { const h = hullGeo({ L: 19, B: 1.5, sheer: 1.2, D: 0.9, bowRise: 0.4, keelRise: 0.35, stern: 0.08, e: 1.7, n: 34, seg: 14, manu: 1.1 }); h.translate(x, 0, 0); B.add(h, { col: hullC }); }
  B.add(loft([{ y: 1.25, rx: 4.0, rz: 5.4, e: 10 }, { y: 1.45, rx: 4.0, rz: 5.4, e: 10 }], { seg: 24, domeA: 0.02, domeB: 0.02, domeRings: 1 }), { col: deckC });
  for (const z of [-4.6, -1.5, 1.5, 4.6]) B.add(tube([V(-4.0, 1.35, z), V(4.0, 1.35, z)], [0.12, 0.12], { seg: 6, step: 2 }), { col: deckC });   // crossbeams (ʻiako)
  B.add(loft([{ y: 1.45, rx: 1.3, rz: 1.7, z: -1.5, e: 4 }, { y: 2.6, rx: 0.15, rz: 1.6, z: -1.5, e: 3 }], { seg: 12, domeA: 0.02, domeB: 0.02, domeRings: 1 }), { col: shelter });   // pandanus shelter
  const g = new THREE.Group(); g.add(new THREE.Mesh(B.build(), lam()));
  const rig = new Body({ crease: Math.PI / 5 }), sailM = new THREE.MeshLambertMaterial({ color: '#efe4cc', side: THREE.DoubleSide });
  for (const [x, z, hgt] of [[-1.6, 2.6, 10], [1.6, -2.6, 9]]) {
    rig.add(tube([V(x, 1.4, z), V(x, 1.4 + hgt, z)], [0.13, 0.1], { seg: 7, step: 2 }), { col: hx('#5a3d1e') });
    const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(-3.6, hgt * 0.55, -2.4, hgt * 1.05); s.quadraticCurveTo(-1.0, hgt * 0.7, -0.2, hgt * 0.95); s.quadraticCurveTo(0.6, hgt * 0.5, 0, 0);
    const sg = new THREE.ShapeGeometry(s, 12); sg.rotateY(Math.PI / 2); const m = new THREE.Mesh(sg, sailM); m.position.set(x, 1.6, z); g.add(m);
  }
  g.add(new THREE.Mesh(rig.build(), lam()));
  g.userData.len = 21; g.userData.beam = 8.5;
  return g;
}

// ---------- inter-island style catamaran ferry (~34 m): twin hulls, two glazed decks, a blue sweep
export function makeFerry() {
  const B = new Body({ crease: Math.PI / 5 }), white = hx('#f4f6f8'), blue = hx('#1f6fb2'), glass = hx('#1a2330'), bottom = hx('#2a3440');
  for (const x of [-4.2, 4.2]) { const h = hullGeo({ L: 34, B: 2.7, sheer: 1.7, D: 1.0, bowRise: 0.5, keelRise: 0.4, stern: 0.6, e: 1.5, n: 30, seg: 16 }); h.translate(x, 0, 0); B.add(h, { colFn: hullPaint({ top: white, boot: blue, bottom, deck: white, sheerY: 1.7 }) }); }
  const deck = (y0, y1, rx, rz, z, win) => loft([{ y: y0, rx, rz, z, e: 5 }, { y: win[0] - 0.01, rx: rx * 0.995, rz: rz * 0.99, z, e: 5 }, { y: win[0] + 0.01, rx: rx * 0.99, rz: rz * 0.985, z, e: 5 }, { y: win[1] - 0.01, rx: rx * 0.975, rz: rz * 0.96, z, e: 5 }, { y: win[1] + 0.01, rx: rx * 0.97, rz: rz * 0.955, z, e: 5 }, { y: y1, rx: rx * 0.96, rz: rz * 0.94, z, e: 5 }], { seg: 28, domeA: 0.02, domeB: 0.04, domeRings: 2 });
  B.add(deck(1.6, 4.9, 5.4, 13.5, -1.0, [2.7, 4.1]), { colFn: (x, y) => ({ col: y > 2.7 && y < 4.1 ? glass : y < 2.4 ? blue : white }) });
  B.add(deck(4.9, 7.5, 4.2, 7.2, -2.5, [5.6, 6.9]), { colFn: (x, y) => ({ col: y > 5.6 && y < 6.9 ? glass : white }) });
  B.add(tube([V(0, 7.5, -1.0), V(0, 9.2, -1.2)], [0.18, 0.12], { seg: 8, step: 0.5 }), { col: white });   // mast
  const g = new THREE.Group(); g.add(new THREE.Mesh(B.build(), lam()));
  g.userData.len = 34; g.userData.beam = 11;
  return addNavLights(g, [[0, 9.3, -1.2, '#ffffff', 1.5], [5.4, 4.8, 4, '#ff2a1a', 1.3], [-5.4, 4.8, 4, '#22ff5a', 1.3], [0, 3.4, -17.2, '#ffffff', 1.3]]);
}

// ---------- harbour tug towing a container barge
const CONT = ['#c0392b', '#2471a3', '#1e8449', '#d4ac0d', '#7d3c98', '#a04000', '#5d6d7e', '#f0f3f4'];
export function makeTugBarge() {
  const g = new THREE.Group(), T = new Body({ crease: Math.PI / 5 }), red = hx('#b03a2e'), black = hx('#1c1c1c'), white = hx('#f2f2ee'), glass = hx('#1a2330');
  T.add(hullGeo({ L: 30, B: 9, sheer: 2.3, D: 2.6, bowRise: 0.9, keelRise: 0.3, stern: 0.88, e: 1.7, n: 26, seg: 18 }), { colFn: (x, y, z, l, nx, ny) => ({ col: ny > 0.75 && y > 2.2 ? hx('#5a5f63') : y < 0.4 ? black : red }) });
  T.add(tube([V(0, 1.6, 15.2), V(0, 1.6, 15.6)], [[3.6, 0.6], [3.4, 0.55]], { seg: 10, step: 0.3 }), { col: black });   // bow fender
  T.add(loft([{ y: 2.3, rx: 3.4, rz: 4.4, z: 4, e: 4 }, { y: 6.2, rx: 3.2, rz: 4.1, z: 4, e: 4 }], { seg: 18, domeA: 0.02, domeB: 0.03, domeRings: 1 }), { col: white });
  T.add(loft([{ y: 6.2, rx: 2.6, rz: 2.6, z: 5, e: 4 }, { y: 7.5, rx: 2.6, rz: 2.6, z: 5, e: 4 }, { y: 7.52, rx: 2.6, rz: 2.6, z: 5, e: 4 }, { y: 8.6, rx: 2.5, rz: 2.5, z: 5, e: 4 }, { y: 8.62, rx: 2.5, rz: 2.5, z: 5, e: 4 }, { y: 9.6, rx: 2.4, rz: 2.4, z: 5, e: 4 }], { seg: 16, domeA: 0.02, domeB: 0.05, domeRings: 1 }), { colFn: (x, y) => ({ col: y > 7.5 && y < 8.6 ? glass : white }) });
  T.add(tube([V(0, 6, -2), V(0, 11, -2.3)], [0.8, 0.75], { seg: 10, step: 1 }), { colFn: (x, y) => ({ col: y > 10.2 ? black : red }) });
  g.add(new THREE.Mesh(T.build(), lam()));
  const Bg = new Body({ crease: Math.PI / 4 });
  Bg.add(hullGeo({ L: 92, B: 26, sheer: 3.2, D: 1.8, bowRise: 0.6, keelRise: 0.8, stern: 0.96, e: 6, n: 16, seg: 16, crown: 0 }), { colFn: (x, y) => ({ col: y > 0.3 ? hx('#5d6d7e') : black }) });
  const barge = new THREE.Group(); barge.add(new THREE.Mesh(Bg.build(), lam()));
  // containers stay boxes (they are boxes), stacked in coloured rows
  const cm = CONT.map((c) => new THREE.MeshLambertMaterial({ color: c }));
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { const h = 2.6 * (1 + ((i + j) % 2)); const m = new THREE.Mesh(new THREE.BoxGeometry(6.8, h, 12.2), cm[(i * 3 + j * 5) % cm.length]); m.position.set(-7.4 + j * 7.4, 3.2 + h / 2, -36 + i * 14); barge.add(m); }
  barge.position.z = -140; g.add(barge);
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 94, 4), new THREE.MeshLambertMaterial({ color: '#333' })); line.rotation.x = Math.PI / 2; line.position.set(0, 1.5, -62); g.add(line);
  g.userData.len = 36; g.userData.beam = 10; g.userData.barge = barge;
  return addNavLights(g, [[0, 10.6, 5, '#ffffff', 1.6], [0, 11.8, 5, '#ffffff', 1.6], [3.6, 7, 7, '#ff2a1a', 1.4], [-3.6, 7, 7, '#22ff5a', 1.4], [0, 3, -15.2, '#ffc23a', 1.4], [0, 4.5, -186.5, '#ffffff', 1.6]]);
}
