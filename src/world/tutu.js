// Tutu's house in Kāneʻohe, where the first chapter lands: a plantation-style cottage on its post-and-pier footing
// beside Kapunahala's park — board-and-batten walls, a hip roof of red corrugated iron, jalousie windows, a front lanai
// with steps, a carport with Uncle's pickup, an ʻilima hedge, a mango tree and a plumeria — and the family out on the
// lawn getting ready for her ninetieth: a pop-up tent, folding tables, coolers, string lights, a banner. The park
// lawn in front is kept clear of trees so the helicopter can come down on it.
import * as THREE from 'three';
import { VB, PROP_MAT, S, signTexture } from './props.js';
import { disposeDeep } from '../core.js';
import { LANDMARK_SPOTS } from './landmarks.js';

export const TUTU = { x: 17399, z: 4824, ry: -2.614, lawn: [17385, 4800] };   // the house (its lanai toward the lawn) and the landing lawn
LANDMARK_SPOTS.push({ at: [-157.803026, 21.406905], r: 15 });   // no generic house on Tutu's lot
const NEAR = 1600, FAR = 2100;

export class Tutu {
  constructor(world) { this.w = world; this.group = new THREE.Group(); this.group.name = 'tutu'; this.built = null; this.solids = []; }
  // the vegetation leaves the lawn and the yard open
  clear(x, z) { return Math.hypot(x - TUTU.lawn[0], z - TUTU.lawn[1]) < 34 || Math.hypot(x - TUTU.x, z - TUTU.z) < 15; }
  build() {
    const H = this.w.heights, vb = new VB(), g = new THREE.Group(), { x, z, ry } = TUTU, y = H.h(x, z);
    const WALL = S('board', '#d7e8cf'), TRIM = S('paint', '#fbfaf5'), ROOF = S('corr', '#8a3b2e'), POST = S('wood', '#6b5945'), JAL = S('glass', '#2d3a40');
    vb.push(x, y, z, ry);
    // post-and-pier footing, floor, walls
    for (let i = -2; i <= 2; i++) for (const zz of [-4.2, 0, 4.2]) vb.box(0.22, 0.7, 0.22, i * 2.6, 0.35, zz, S('concrete', '#a9a59b'));
    vb.box(11.2, 0.2, 9.2, 0, 0.8, 0, S('wood', '#8d7b64'));
    vb.box(10.6, 2.7, 8.6, 0, 2.25, 0, WALL);
    for (let i = -5; i <= 5; i++) vb.box(0.08, 2.7, 0.08, i * 1.06, 2.25, 4.32, TRIM);           // battens on the front
    vb.box(10.8, 0.14, 8.8, 0, 3.62, 0, TRIM);                                                    // fascia
    // hip roof (red corrugated iron), with a small vent cap
    vb.geo(new THREE.CylinderGeometry(0.6, 8.3, 2.4, 4, 1).rotateY(Math.PI / 4).scale(1.0, 1, 0.82), ROOF, new THREE.Matrix4().makeTranslation(0, 4.9, 0));
    vb.box(0.9, 0.35, 0.9, 0, 6.2, 0, ROOF);
    // jalousie windows: a stack of glass louvres in white frames
    for (const [wx, wz, r] of [[-3.3, 4.34, 0], [3.3, 4.34, 0], [-5.32, 1.5, Math.PI / 2], [-5.32, -2, Math.PI / 2], [5.32, 1.5, Math.PI / 2], [5.32, -2, Math.PI / 2], [-2, -4.34, 0], [2, -4.34, 0]]) {
      vb.push(wx, 0, wz, r, 1, false); vb.box(1.5, 1.4, 0.08, 0, 2.35, 0, TRIM); for (let k = 0; k < 7; k++) vb.box(1.32, 0.12, 0.1, 0, 1.78 + k * 0.18, 0.02, JAL); vb.pop();
    }
    vb.box(1.0, 2.1, 0.1, 0, 1.95, 4.33, S('wood', '#7a4a2a'));                                   // front door
    // the lanai: deck, posts, rail, its own little roof, steps down to the lawn
    vb.box(10.6, 0.16, 2.8, 0, 0.8, 5.7, S('wood', '#9b8467'));
    for (let i = -2; i <= 2; i++) vb.box(0.16, 2.6, 0.16, i * 2.6, 2.1, 7.0, TRIM);
    vb.box(10.6, 0.1, 0.1, 0, 1.7, 7.0, TRIM); for (let i = -25; i <= 25; i++) if (Math.abs(i) > 2) vb.box(0.05, 0.8, 0.05, i * 0.2, 1.3, 7.0, TRIM);
    vb.slab([0, 3.5, 4.4], [0, 3.05, 7.3], 11.0, 0.08, ROOF);
    for (let k = 0; k < 4; k++) vb.box(1.6, 0.16, 0.32, 0, 0.62 - k * 0.18, 7.3 + k * 0.3, S('wood', '#9b8467'));
    // carport with the pickup (simple boxes)
    vb.push(-8.6, 0, 1.0, 0); for (const [px, pz] of [[-1.6, -3], [1.6, -3], [-1.6, 3], [1.6, 3]]) vb.box(0.14, 2.4, 0.14, px, 1.2, pz, TRIM); vb.box(3.8, 0.1, 6.8, 0, 2.45, 0, ROOF);
    vb.box(1.9, 0.8, 5.0, 0, 0.75, 0.2, S('paint', '#7c8a91')); vb.box(1.85, 0.7, 1.9, 0, 1.45, 0.9, S('paint', '#7c8a91')); vb.box(1.87, 0.45, 1.6, 0, 1.55, 0.9, JAL);
    for (const [wx, wz] of [[-0.95, 1.9], [0.95, 1.9], [-0.95, -1.5], [0.95, -1.5]]) vb.cyl(0.38, 0.38, 0.28, wx, 0.38, wz, S('rubber', '#1b1b1b'), 10, 0, Math.PI / 2);
    vb.pop();
    // ʻilima hedge along the front: low shrubs with orange-gold flowers
    for (let i = -6; i <= 6; i++) { vb.ball(0.6, i * 0.95, 0.5, 9.6, S('leaf', '#4f7a3a'), 1, 0.8, 1, 7, 5); for (let k = 0; k < 4; k++) vb.ball(0.07, i * 0.95 + (k - 1.5) * 0.25, 0.85 + (k % 2) * 0.1, 9.25, S('paint', '#f4a300'), 1, 1, 1, 5, 4); }
    // mango tree in the side yard, plumeria by the steps
    // (from the world's painted atlas when it's there, so they match every other mango and plumeria on the island: built
    // from balls they read as a big smooth green blob beside the house)
    const veg = this.w.veg, cards = [], at = (px, pz) => [x + px * Math.cos(ry) + pz * Math.sin(ry), z - px * Math.sin(ry) + pz * Math.cos(ry)];
    if (veg && veg.sp && veg.sp.mango) { const [mx, mz] = at(8.5, -3); cards.push(veg.sp.mango, mx, H.h(mx, mz) - 0.1, mz, 9.5, 1.1, 1.0); }
    else { vb.cyl(0.35, 0.5, 4.5, 8.5, 2.25, -3, S('wood', '#5b4636'), 8); vb.ball(4.2, 8.5, 6.2, -3, S('leaf', '#2f5d2a'), 1.15, 0.75, 1.15, 10, 7); }
    if (veg && veg.sp && veg.sp.plumeria) { const [mx, mz] = at(4.6, 8.6); cards.push(veg.sp.plumeria, mx, H.h(mx, mz) - 0.1, mz, 4.2, 2.3, 1.02); }
    else {
      vb.cyl(0.14, 0.2, 2.2, 4.6, 1.1, 8.6, S('wood', '#8a7b6b'), 6); vb.ball(1.2, 4.6, 2.7, 8.6, S('leaf', '#4f7a3a'), 1.2, 0.6, 1.2, 8, 6);
      for (let k = 0; k < 9; k++) vb.ball(0.09, 4.6 + Math.cos(k) * 0.9, 3.0 + (k % 3) * 0.12, 8.6 + Math.sin(k) * 0.9, S('paint', k % 2 ? '#fff6e5' : '#ffd27a'), 1, 1, 1, 5, 4);
    }
    if (cards.length) { const im = veg.mesh(cards); if (im) { im.name = 'tutu-trees'; g.add(im); } }
    vb.pop();
    // the party being set up on the lawn: tent, tables, coolers, string lights
    const ary = Math.atan2(TUTU.lawn[0] - x, TUTU.lawn[1] - z), sx = Math.sin(ary + Math.PI / 2), sz = Math.cos(ary + Math.PI / 2);   // off to the side of the line from the lanai to the lawn
    const lx = x + (TUTU.lawn[0] - x) * 0.45 + sx * 10, lz = z + (TUTU.lawn[1] - z) * 0.45 + sz * 10, ly = H.h(lx, lz);
    vb.push(lx, ly, lz, ary);
    for (const [px, pz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) vb.cyl(0.04, 0.04, 2.4, px, 1.2, pz, S('metal', '#d0d0d0'), 5);
    vb.geo(new THREE.CylinderGeometry(0.2, 4.4, 1.1, 4, 1).rotateY(Math.PI / 4), S('canvas', '#ffffff'), new THREE.Matrix4().makeTranslation(0, 2.95, 0));
    for (const tz of [-1.2, 1.2]) { vb.box(3.6, 0.06, 0.8, 0, 0.76, tz, S('canvas', '#f4f4f0')); for (const tx of [-1.6, 1.6]) vb.rod([tx, 0, tz], [tx, 0.74, tz], 0.03, S('metal', '#999'), 3); }
    vb.box(0.8, 0.45, 0.45, 3.8, 0.23, 2.2, S('paint', '#1f6fb2')); vb.box(0.82, 0.08, 0.47, 3.8, 0.48, 2.2, S('paint', '#ffffff'));
    vb.box(0.7, 0.42, 0.42, 4.2, 0.21, 1.3, S('paint', '#d62828'));
    vb.pop();
    const mesh = new THREE.Mesh(vb.build(), PROP_MAT); mesh.receiveShadow = true; mesh.castShadow = true; g.add(mesh);
    // banner: Hauʻoli Lā Hānau, Tutu! 90
    const tex = signTexture(['Hauʻoli La Hanau, Tutu!', '90 · Happy Birthday'], { w: 512, h: 128, bg: '#fff3d6', fg: '#b3261e', border: '#f4a300' });
    const ban = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 0.95), new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide })); ban.userData.disposeTex = tex;
    ban.position.set(lx + Math.sin(ary) * -3.05, ly + 2.25, lz + Math.cos(ary) * -3.05); ban.rotation.y = ary; g.add(ban);
    // string lights from the lanai to the tent
    const pts = [], col = [], c = new THREE.Color(), hx = x + Math.sin(ry) * 7, hz = z + Math.cos(ry) * 7;
    for (let k = 0; k <= 24; k++) { const t = k / 24, px = hx + (lx - hx) * t, pz = hz + (lz - hz) * t, py = Math.max(y, ly) + 2.9 - Math.sin(Math.PI * t) * 0.6; pts.push(px, py, pz); c.set(['#ffd9a0', '#ff9ecb', '#7bdff2', '#b8f2a0'][k % 4]); col.push(c.r, c.g, c.b); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); pg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.bulbs = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.35, vertexColors: true, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending })); g.add(this.bulbs);
    this.solids = [[x, z, 7], [x + Math.sin(ry + Math.PI / 2) * 8.6, z + Math.cos(ry + Math.PI / 2) * 8.6, 3.5]];
    return g;
  }
  update(dt, focus) {
    const d = Math.hypot(TUTU.x - focus.x, TUTU.z - focus.z);
    if (!this.built && d < NEAR && this.w.regions.oahu) { this.built = this.build(); this.group.add(this.built); }
    else if (this.built && d > FAR) { this.group.remove(this.built); disposeDeep(this.built); this.built = null; this.bulbs = null; }
    if (this.bulbs) { const nn = this.w.buildings && this.w.buildings.u ? this.w.buildings.u.uNight.value : 0; this.bulbs.material.opacity = 0.35 + 0.6 * nn; }
  }
  // the family on the lawn: Tutu in her pink muʻumuʻu up front, the aunties and uncles and cousins waving
  populate(P, focus, rnd) {
    const d = Math.hypot(TUTU.x - focus.x, TUTU.z - focus.z), key = 'tutu', H = this.w.heights;
    if (d < 900 && !P.spots.has(key)) {
      const ppl = [], [lx, lz] = TUTU.lawn, bx = TUTU.x + (lx - TUTU.x) * 0.42, bz = TUTU.z + (lz - TUTU.z) * 0.42, face = Math.atan2(lx - bx, lz - bz);
      for (let i = 0; i < 9; i++) {
        const a = face + Math.PI / 2, s = (i - 4) * 1.6, px = bx + Math.sin(a) * s + (rnd() - 0.5) * 1.2, pz = bz + Math.cos(a) * s + (rnd() - 0.5) * 1.2;
        const q = P.add(px, pz, H.h(px, pz), i % 3 === 1 ? 'stand' : 'wave'); q.yaw = face + (rnd() - 0.5) * 0.5;
        if (i === 4) { if (P.g && P.g.save && P.g.save.missions.st_p) { q.dead = true; continue; } q.shirt = new THREE.Color('#f29bbd'); q.hair = new THREE.Color('#dcdcdc'); q.long = 1; q.mode = 'wave'; q.scale = 0.95; }   // Tutu (after chapter 1 she's the storyteller at this spot instead)
        if (i === 0 || i === 7) q.scale = 0.7;   // the little cousins
        ppl.push(q);
      }
      P.spots.set(key, ppl); const mine = new Set(ppl); P.list = ppl.concat(P.list.filter(q => !mine.has(q)));
    } else if (d > 1300 && P.spots.has(key)) { for (const q of P.spots.get(key)) q.dead = true; P.spots.delete(key); }
  }
  collide(x, z, r = 0.6) {
    let best = null;
    for (const [sx, sz, sr] of this.solids) { const dx = x - sx, dz = z - sz, d = Math.hypot(dx, dz); if (d < sr + r && d > 1e-4 && (!best || sr + r - d > best.depth)) best = { nx: dx / d, nz: dz / d, depth: sr + r - d, top: 6.5 }; }
    return best;
  }
}
