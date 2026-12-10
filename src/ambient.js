// Living world: airliners and commuter planes on real runways, ships and small craft on the water,
// dolphins that ride your bow wave, whales that breach near you, and big winter surf on the North Shore.
// Like the car traffic, most of it is around you: small craft within a couple of kilometres of you on any stretch of
// sea, tour helicopters and light planes passing near you (some at your height when you're flying), recycled as you
// move and never popping in where you're looking.
import * as THREE from 'three';
import { lonLatToWorld, disposeDeep, mulberry, damp } from './core.js';
import { makeContainerShip, updateNavLights, makeTourHeli, addNavLights } from './vehicles/models.js';
import { makeAirliner, makeTurboprop } from './vehicles/aircraft.js';
import { makeFishingBoat, makeJetSki, makeOutrigger, makeVoyagingCanoe, makeFerry, makeTugBarge, makeSailboat, makeCatamaran } from './vehicles/craft.js';
import { makeDolphin } from './vehicles/critters.js';

const W2 = (lon, lat) => lonLatToWorld(lon, lat);
const dampA = (a, b, k, dt) => { const d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI; return a + d * (1 - Math.exp(-k * dt)); };
// runways from the map data (threshold -> far end, in the trade-wind landing direction)
const AIRPORTS = [
  { code: 'HNL', name: 'Honolulu', land: [[-157.94341, 21.32524], [-157.90707, 21.32524]], dep: [[-157.94585, 21.3068], [-157.9106, 21.3068]], jet: true, every: 75 },
  { code: 'OGG', name: 'Kahului', land: [[-156.43633, 20.88915], [-156.42459, 20.90493]], jet: true, every: 120 },
  { code: 'KOA', name: 'Kona', land: [[-156.04431, 19.75385], [-156.04701, 19.72369]], jet: true, every: 160 },
  { code: 'LIH', name: 'Lihuʻe', land: [[-159.33568, 21.98516], [-159.34881, 21.97291]], dep: [[-159.34881, 21.97291], [-159.33568, 21.98516]], jet: true, every: 150 },   // in over the sea onto 21, out over the sea off 3 (Hāʻupu ridge sits under a straight-in to 3)
  { code: 'ITO', name: 'Hilo', land: [[-155.05782, 19.72135], [-155.02932, 19.72135]], jet: true, every: 180 },
  { code: 'MKK', name: 'Molokaʻi', land: [[-157.10108, 21.14963], [-157.09112, 21.15494]], every: 260 },
  { code: 'LNY', name: 'Lanaʻi', land: [[-156.95656, 20.7807], [-156.94638, 20.79059]], every: 280 },
  { code: 'JHM', name: 'Kapalua', land: [[-156.67512, 20.95925], [-156.67094, 20.96663]], every: 300 },
  { code: 'HNM', name: 'Hana', land: [[-156.00922, 20.79565], [-156.01976, 20.79566]], dep: [[-156.01976, 20.79566], [-156.00922, 20.79565]], every: 320 },   // Haleakalā rises right behind runway 8: arrive from the sea
  { code: 'MUE', name: 'Waimea-Kohala', land: [[-155.67405, 19.99697], [-155.66225, 20.00567]], every: 320 },
];
// world positions can only be worked out once the map projection is loaded, so this runs from the constructor
function placeAirports() { for (const a of AIRPORTS) { a.l = a.land.map(p => W2(...p)); a.d = (a.dep || a.land).map(p => W2(...p)); } }
if (typeof window !== 'undefined') window.__AP = AIRPORTS;   // for the test harness
const TAILS = ['#1b5fa8', '#6a2c91', '#d7262e', '#0e8c7a', '#f2a900', '#2b2d42'];
const ROUTES = [['HNL', 'OGG'], ['HNL', 'KOA'], ['HNL', 'LIH'], ['HNL', 'ITO'], ['OGG', 'KOA'], ['OGG', 'ITO'], ['HNL', 'MKK'], ['HNL', 'LNY']];

// shipping lanes and small-craft zones (lon, lat)
const LANES = [   // routed offline through water deep enough for each kind of vessel (WaterRouter), ends at the harbour mouths
  { kind: 'ship', pts: [[-158.25, 21.22], [-157.8735, 21.268], [-157.8728, 21.2945]], speed: 7 },   // into Honolulu Harbor
  { kind: 'barge', pts: [[-157.8735, 21.268], [-157.79862, 21.24025], [-156.79278, 21.22553], [-156.70483, 21.16245], [-156.51764, 20.98568], [-156.47705, 20.94146], [-156.47, 20.935], [-156.4733, 20.9005]], speed: 4.5 },   // Honolulu → Kahului, north of Molokaʻi and through the Pailolo Channel
  { kind: 'barge', pts: [[-157.95, 21.25], [-158.66103, 21.34339], [-159.32897, 21.94147], [-159.335, 21.945], [-159.3525, 21.9535]], speed: 4.5 },   // Honolulu → Nāwiliwili
  { kind: 'ship', pts: [[-156.5, 21.05], [-156.47064, 20.93657], [-156.47, 20.935], [-156.4733, 20.9005]], speed: 6 },   // Kahului
  { kind: 'ship', pts: [[-154.95, 19.83], [-155.05403, 19.75035], [-155.05, 19.745], [-155.0655, 19.7335]], speed: 6 },   // Hilo
  { kind: 'barge', pts: [[-155.95, 20.2], [-155.845, 20.04], [-155.8335, 20.0375]], speed: 4 },   // Kawaihae
  { kind: 'ferry', pts: [[-156.51074, 20.79011], [-156.515, 20.783], [-156.51606, 20.77816], [-156.52758, 20.77062], [-156.884, 20.738], [-156.88726, 20.74312]], speed: 11 },   // Māʻalaea ↔ Mānele (the Lānaʻi ferry has sailed from Māʻalaea since the 2023 Lahaina fire)   // Māʻalaea → Mānele Bay
  { kind: 'canoe2', pts: [[-157.862, 21.283], [-157.82457, 21.25027], [-157.74, 21.252]], speed: 3 },   // voyaging canoe off Waikīkī
];
const ZONES = [
  { kind: 'fish', at: [-157.86, 21.28], r: 6000, n: 3 }, { kind: 'fish', at: [-156.01, 19.64], r: 7000, n: 3 }, { kind: 'fish', at: [-155.06, 19.74], r: 5000, n: 2 },
  { kind: 'fish', at: [-159.35, 21.95], r: 5000, n: 2 }, { kind: 'fish', at: [-156.68, 20.87], r: 6000, n: 2 }, { kind: 'fish', at: [-157.03, 21.07], r: 5000, n: 2 },
  { kind: 'ski', at: [-157.715, 21.275], r: 1500, n: 3 }, { kind: 'ski', at: [-156.695, 20.92], r: 1500, n: 2 }, { kind: 'ski', at: [-157.835, 21.272], r: 1200, n: 2 },
  { kind: 'wala', at: [-157.83, 21.273], r: 1400, n: 2 }, { kind: 'wala', at: [-157.725, 21.405], r: 1600, n: 2 }, { kind: 'wala', at: [-155.075, 19.73], r: 1500, n: 2 }, { kind: 'wala', at: [-155.99, 19.635], r: 1500, n: 2 },
];
// surf breaks: [lon, lat, shoreward heading (deg, 0 = north), length m, name, season] — north shores break in winter, south shores in summer
const SURF = [[-158.0535, 21.6650, 150, 450, 'Pipeline', 'w'], [-158.0400, 21.6790, 135, 650, 'Sunset Beach', 'w'], [-158.0660, 21.6420, 155, 500, 'Waimea Bay', 'w'], [-158.0950, 21.6000, 160, 600, 'Haleʻiwa', 'w'], [-156.2970, 20.9420, 190, 500, 'Peʻahi (Jaws)', 'w'], [-159.5035, 22.2210, 175, 500, 'Hanalei Bay', 'w'], [-156.6380, 21.0140, 160, 400, 'Honolua Bay', 'w'],
  [-157.8285, 21.2735, 5, 500, 'Waikiki (Queens & Canoes)', 's'], [-157.8545, 21.2855, 10, 300, 'Ala Moana Bowls', 's'], [-157.8040, 21.2530, 20, 400, 'Diamond Head', 's'], [-159.4580, 21.8710, 0, 350, 'Poʻipu', 's']];

const _cf = new THREE.Vector3();
export class Ambient {
  constructor(game) {
    this.g = game; this.group = new THREE.Group(); this.group.name = 'ambient';
    placeAirports(); for (const z of ZONES) z.c = W2(...z.at);
    this.planes = []; this.ships = []; this.rnd = mulberry(77); this.t = 0;
    this.apT = new Map(AIRPORTS.map(a => [a.code, 3 + this.rnd() * 15]));
    this.lanes = LANES.map(l => ({ ...l, w: l.pts.map(p => W2(...p)) }));
    this.surf = SURF.map(([lo, la, hd, len, name, season]) => { const [x, z] = W2(lo, la); const a = hd * Math.PI / 180; return { x, z, fx: Math.sin(a), fz: -Math.cos(a), len, name, season, t: this.rnd() * 8, seen: false }; });
    this.bow = null; this.max = { planes: 6, ships: 9, local: 8, air: 3 }; this.air = [];
  }
  setQuality(q) { this.max = { planes: [2, 4, 6, 7][q], ships: [4, 6, 9, 11][q], local: [8, 9, 10, 12][q], air: [2, 3, 3, 4][q] }; }
  // ---------- aircraft ----------
  spawnPlane(ap, mode) {
    const g = this.g, H = g.world.heights, jet = ap.jet && this.rnd() < 0.85;
    const [a, b] = mode === 'dep' ? ap.d : ap.l, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    const rwy = Math.max(0, H.h(a[0], a[1])), o = jet ? makeAirliner(TAILS[Math.floor(this.rnd() * TAILS.length)]) : makeTurboprop(TAILS[Math.floor(this.rnd() * TAILS.length)]);
    this.group.add(o);
    const p = { o, ap, mode, jet, ux, uz, a, L, rwy, yaw: Math.atan2(ux, uz), roll: 0, pitch: 0, t: 0, turn: (this.rnd() < 0.5 ? -1 : 1) * (0.25 + this.rnd() * 0.3) };
    if (mode === 'arr') { p.s = -(jet ? 16000 : 9000); p.v = jet ? 72 : 52; }   // s = metres along the runway axis from the threshold
    else { p.s = 0; p.v = 0; p.climb = 0; p.y = rwy + o.userData.gearH; }
    this.place(p);
    this.planes.push(p); return p;
  }
  spawnCruiser(r, near) {
    const A = AIRPORTS.find(a => a.code === r[0]), B = AIRPORTS.find(a => a.code === r[1]);
    const [ax, az] = A.l[0], [bx, bz] = B.l[0], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    const t = Math.max(0.1, Math.min(0.9, ((near.x - ax) * ux + (near.z - az) * uz) / L + (this.rnd() - 0.5) * 0.12));
    const dir = this.rnd() < 0.5 ? 1 : -1, jet = !r[1].match(/MKK|LNY/), o = jet ? makeAirliner(TAILS[Math.floor(this.rnd() * TAILS.length)]) : makeTurboprop(TAILS[Math.floor(this.rnd() * TAILS.length)]);
    o.userData.gear.visible = false; this.group.add(o);
    const p = { o, mode: 'cruise', jet, ux: ux * dir, uz: uz * dir, x: ax + ux * L * t, z: az + uz * L * t, y: jet ? 4200 + this.rnd() * 2500 : 2400 + this.rnd() * 900, v: jet ? 200 : 110, yaw: Math.atan2(ux * dir, uz * dir), roll: 0, pitch: 0, t: 0 };
    this.planes.push(p); return p;
  }
  place(p) {
    if (p.mode === 'cruise') return;
    p.x = p.a[0] + p.ux * p.s; p.z = p.a[1] + p.uz * p.s;
  }
  updatePlanes(dt, focus) {
    const g = this.g, H = g.world.heights, v = g.player;
    // schedule: arrivals and departures at airports you're near, cruisers on routes you're under
    for (const ap of AIRPORTS) {
      const d = Math.hypot(ap.l[0][0] - focus.x, ap.l[0][1] - focus.z);
      if (d > 32000) continue;
      let t = this.apT.get(ap.code) - dt;
      if (t <= 0 && this.planes.length < this.max.planes) { this.spawnPlane(ap, this.rnd() < 0.5 ? 'arr' : 'dep'); t = ap.every * (0.6 + this.rnd() * 0.8); }
      this.apT.set(ap.code, t);
    }
    this.cruT = (this.cruT || 20) - dt;
    if (this.cruT <= 0) {
      this.cruT = 35 + this.rnd() * 40;
      if (this.planes.filter(p => p.mode === 'cruise').length < 2 && this.planes.length < this.max.planes) {
        const near = ROUTES.filter(r => { const A = AIRPORTS.find(a => a.code === r[0]).l[0], B = AIRPORTS.find(a => a.code === r[1]).l[0]; const L = Math.hypot(B[0] - A[0], B[1] - A[1]), t = Math.max(0, Math.min(1, ((focus.x - A[0]) * (B[0] - A[0]) + (focus.z - A[1]) * (B[1] - A[1])) / (L * L))); return Math.hypot(A[0] + (B[0] - A[0]) * t - focus.x, A[1] + (B[1] - A[1]) * t - focus.z) < 25000; });
        if (near.length) this.spawnCruiser(near[Math.floor(this.rnd() * near.length)], focus);
      }
    }
    for (let i = this.planes.length - 1; i >= 0; i--) {
      const p = this.planes[i], o = p.o, u = o.userData; p.t += dt;
      if (p.mode === 'arr') {
        const glide = Math.tan(3 * Math.PI / 180);
        if (p.s < 0) {
          p.s += p.v * dt; this.place(p);
          const gy = p.rwy + u.gearH + Math.max(0, -p.s) * glide, ty = p.s < -2500 ? Math.max(gy, Math.max(0, H.raw(p.x, p.z, false), H.raw(p.x + p.ux * 1200, p.z + p.uz * 1200, false)) + 220) : gy;
          p.y = p.y === undefined ? ty : damp(p.y, ty, p.s < -2500 ? 0.6 : 2.5, dt); p.pitch = 0.05;
        }
        else { p.v = Math.max(14, p.v - (p.jet ? 2.6 : 2.2) * dt); p.s += p.v * dt; p.y = p.rwy + u.gearH; p.pitch = damp(p.pitch, 0, 2, dt); if (p.s < 30 && !p.touch) { p.touch = true; if (Math.hypot(p.x - focus.x, p.z - focus.z) < 1500) g.fx.emit('smoke', p.x, p.rwy + 0.5, p.z, 0, 1, 0, 6, 2); } }
        this.place(p);
        if (p.s > p.L * 0.9) { this.drop(i); continue; }
      } else if (p.mode === 'dep') {
        const vr = p.jet ? 76 : 52;
        if (p.climb === 0) { p.v += (p.jet ? 2.3 : 2.6) * dt; p.s += p.v * dt; this.place(p); p.y = Math.max(p.rwy, H.h(p.x, p.z)) + u.gearH; if (p.v > vr) p.climb = 1; }
        else { p.v = Math.min(p.jet ? 125 : 85, p.v + 1.2 * dt); p.s += p.v * dt; this.place(p); p.y = Math.max(p.y + p.v * Math.sin(p.jet ? 0.13 : 0.1) * dt, Math.max(0, H.h(p.x, p.z)) + u.gearH + 2); p.pitch = damp(p.pitch, p.jet ? 0.2 : 0.15, 1, dt); const agl = p.y - p.rwy; if (agl > 60) u.gear.visible = false; if (agl > 900) { p.mode = 'out'; } }
        if (p.mode === 'dep') this.place(p);
      }
      if (p.mode === 'out' || p.mode === 'cruise') {
        if (p.mode === 'out') { p.yaw += p.turn * 0.06 * dt * (p.t < 200 ? 1 : 0); p.roll = damp(p.roll, p.t < 200 ? -p.turn * 0.4 : 0, 1, dt); p.y = Math.max(p.y + 4 * dt, Math.max(0, H.raw(p.x + p.ux * 1500, p.z + p.uz * 1500, false)) + 300); p.ux = Math.sin(p.yaw); p.uz = Math.cos(p.yaw); }
        p.x += p.ux * p.v * dt; p.z += p.uz * p.v * dt;
        if (Math.hypot(p.x - focus.x, p.z - focus.z) > (p.mode === 'cruise' ? 45000 : 30000)) { this.drop(i); continue; }
      }
      o.position.set(p.x, p.y, p.z); o.rotation.set(-p.pitch, p.yaw, p.roll, 'YXZ');
      if (u.props) for (const pr of u.props) pr.rotation.z += dt * 40;
      this.near(p, p.jet ? 20 : 14);
      if (!p.heard && Math.hypot(p.x - focus.x, p.y - focus.y, p.z - focus.z) < 700) { p.heard = true; g.audio.jetPass && g.audio.jetPass(p.jet); }
    }
  }
  drop(i) { const p = this.planes[i]; this.group.remove(p.o); disposeDeep(p.o); this.planes.splice(i, 1); }
  // Small craft and local aircraft come and go more often now (the ones behind you make room for ones ahead), and building
  // a helicopter or a boat takes a few milliseconds — a dropped frame each time. So one that goes is kept, up to three of
  // a kind, and the next of its kind is that one again.
  retire(o, key) { this.group.remove(o); const P = this.pool || (this.pool = {}), L = P[key] || (P[key] = []); if (L.length < 3) L.push(o); else disposeDeep(o); }
  take(key) { const L = this.pool && this.pool[key], o = L && L.length ? L.pop() : null; if (o) this.group.add(o); return o; }
  // a tour helicopter or a light plane on a line that passes 150 m - 1.2 km from you; flying yourself, some come by at your height
  spawnLocalAir(focus) {
    const g = this.g, H = g.world.heights, v = g.player, heli = this.rnd() < 0.6;
    // Routed across the sky you are looking at. (They came from any bearing, three to five km out, to pass somewhere within
    // 1.2 km of you: seen upright on a phone — a 38° slice — one was in view under a tenth of the time.) Two in three cross
    // from one side to the other, half a km to a mile ahead; the rest come toward you from ahead and pass to one side.
    const cf = g.world.camera.getWorldDirection(_cf), cl = Math.hypot(cf.x, cf.z) || 1, fx = cf.x / cl, fz = cf.z / cl;
    const spd = heli ? 50 + this.rnd() * 10 : 60 + this.rnd() * 12, agl = heli ? 160 + this.rnd() * 280 : 320 + this.rnd() * 420, cross = this.rnd() < 0.65;
    const flying = v.kind === 'heli' && !v.landed && v.alt > 20;
    const ahead = Math.max(500, agl * 2.1) + this.rnd() * 750;                                          // (high ones pass further off: 30° up is the top of the screen)
    const side = cross ? (this.rnd() - 0.5) * 500 : (this.rnd() < 0.5 ? -1 : 1) * (180 + this.rnd() * 300);   // (a head-on one never comes straight down your own track)
    const rel = cross ? (this.rnd() < 0.5 ? 1 : -1) * (1.05 + this.rnd()) : Math.PI + (this.rnd() - 0.5) * 0.5, ca = Math.cos(rel), sa = Math.sin(rel);
    const ux = fx * ca - fz * sa, uz = fx * sa + fz * ca, run = cross ? 1800 + this.rnd() * 900 : 3000 + this.rnd() * 1200, T = run / spd, lead = flying ? 1 : 0.7;
    const px = focus.x + (v.vel ? v.vel.x : 0) * T * lead + fx * ahead - fz * side, pz = focus.z + (v.vel ? v.vel.z : 0) * T * lead + fz * ahead + fx * side;   // where you will be by then
    const sx = px - ux * run, sz = pz - uz * run, dx = ux, dz = uz, L2 = 1;
    let o = this.take(heli ? 'heli' : 'prop');
    if (o) { /* one from before */ } else if (heli) {
      const c = [['#1f6fb2', '#ffffff'], ['#f2b705', '#1d1d1d'], ['#111418', '#c9a227'], ['#e8eef2', '#d62828'], ['#c0392b', '#f4f1de']][Math.floor(this.rnd() * 5)];
      o = makeTourHeli(c[0]); const u = o.userData; if (u.bucket) u.bucket.visible = false; if (u.winch) u.winch.visible = false; if (u.disc) u.disc.material.opacity = 0.16;
      addNavLights(o, [[1.25, 1.25, 0.3, '#ff2a1a', 0.7], [-1.25, 1.25, 0.3, '#22ff5a', 0.7], [0, 2.95, -1.0, '#ff2a1a', 0.9, 1], [0, 2.2, -6.6, '#ffffff', 0.8, 2]]);
    } else { o = makeTurboprop(['#e8eef2', '#d7262e', '#1b5fa8', '#f2a900'][Math.floor(this.rnd() * 4)]); o.scale.setScalar(0.55); o.userData.gear.visible = false; }
    if (!o.parent) this.group.add(o);
    const alt = v.kind === 'heli' && !v.landed && v.alt > 60 && this.rnd() < 0.45 ? Math.max(v.pos.y + (this.rnd() - 0.5) * 140, Math.max(0, H.h(focus.x, focus.z)) + 90) : null;
    const y0 = alt ?? Math.max(0, H.h(sx, sz)) + agl;
    this.air.push({ o, heli, ux: dx / L2, uz: dz / L2, x: sx, z: sz, y: y0, v: spd, agl, alt, yaw: Math.atan2(dx, dz), roll: 0, pitch: heli ? 0.1 : 0, t: 0, dmin: 1e9 });
  }
  updateLocalAir(dt, focus) {
    const g = this.g, H = g.world.heights, v = g.player;
    this.laT = (this.laT ?? 1.5) - dt;
    if (this.laT <= 0) { this.laT = 4 + this.rnd() * 6; if (this.air.length < this.max.air) this.spawnLocalAir(focus); }
    const cf = g.world.camera.getWorldDirection(_cf), cl = Math.hypot(cf.x, cf.z) || 1, flying = v.kind === 'heli' && !v.landed && v.alt > 20 && !(v.crashT > 0);
    for (let i = this.air.length - 1; i >= 0; i--) {
      const p = this.air[i], o = p.o, u = o.userData; p.t += dt;
      p.x += p.ux * p.v * dt; p.z += p.uz * p.v * dt;
      // clear the ground ahead (ridges come up fast at 50 m/s)
      let gy = 0; for (const k of [0, 300, 700, 1200]) gy = Math.max(gy, H.h(p.x + p.ux * k, p.z + p.uz * k, false));
      // (now that they are routed across your path: when you are flying, one that comes within 450 m at your height moves 105 m above or below you: clear of the 90 m "near miss")
      if (flying && !p.sep && Math.abs(p.y - v.pos.y) < 55 && Math.hypot(p.x - v.pos.x, p.z - v.pos.z) < 450) p.sep = (p.y >= v.pos.y ? 1 : -1) * 105;
      const ty = Math.max((p.alt ?? gy + p.agl) + (p.sep || 0), gy + (p.heli ? 90 : 160));
      p.y = damp(p.y, ty, p.sep ? 0.9 : p.heli ? 0.5 : 0.35, dt);
      p.pitch = damp(p.pitch, (p.heli ? 0.1 : 0) - Math.max(-0.25, Math.min(0.25, (ty - p.y) * 0.004)), 1.5, dt);
      const d = Math.hypot(p.x - focus.x, p.z - focus.z); p.dmin = Math.min(p.dmin, d);
      // gone once it has passed and is out of sight (2.4 km off and not where you are looking, or 5 km anywhere): the next one comes in ahead
      const seen = ((p.x - focus.x) * cf.x + (p.z - focus.z) * cf.z) / ((d || 1) * cl) > 0.45;
      if ((d > p.dmin + 900 && d > (seen ? 5200 : 2400)) || d > 9500) { this.retire(o, p.heli ? 'heli' : 'prop'); this.air.splice(i, 1); continue; }
      o.position.set(p.x, p.y, p.z); o.rotation.set(-p.pitch, p.yaw, p.roll, 'YXZ');
      if (p.heli) { u.rotor.rotation.y += dt * 28; u.tail.rotation.x += dt * 50; }
      else if (u.props) for (const pr of u.props) pr.rotation.z += dt * 40;
      this.near(p, p.heli ? 9 : 11);
      if (!p.heard && Math.hypot(p.x - focus.x, p.y - focus.y, p.z - focus.z) < 650) { p.heard = true; if (p.heli) g.audio.heliPass && g.audio.heliPass(); else g.audio.jetPass && g.audio.jetPass(false); }
    }
  }
  // a helicopter that strays into another aircraft's path
  near(p, r) {
    const g = this.g, v = g.player; if (v.kind !== 'heli' || v.crashT > 0) return;
    const d = Math.hypot(p.x - v.pos.x, p.y - v.pos.y, p.z - v.pos.z);
    if (d < r) v.crash('aircraft');
    else if (d < 90 && !p.close) { p.close = true; g.ui.flash('Near miss!'); g.cam.shake = 0.6; g.audio.whoosh(); }
  }
  // ---------- boats ----------
  makeShip(kind) {
    if (kind === 'ship') return makeContainerShip(this.rnd() < 0.5 ? '#1c2833' : '#17324d');
    if (kind === 'barge') return makeTugBarge();
    if (kind === 'ferry') return makeFerry();
    if (kind === 'canoe2') return makeVoyagingCanoe();
    if (kind === 'fish') return makeFishingBoat(this.rnd() < 0.6 ? '#f4f4f0' : '#d8e7f0');
    if (kind === 'ski') return makeJetSki(['#ffd60a', '#ff4fa3', '#2ec4b6', '#ff7a3d'][Math.floor(this.rnd() * 4)]);
    if (kind === 'sail') return makeSailboat(this.rnd() < 0.6 ? '#ffffff' : this.rnd() < 0.5 ? '#1d4e89' : '#8c1c13');
    if (kind === 'cat') return makeCatamaran();
    return makeOutrigger(['#c0392b', '#1d3557', '#f4a261', '#2a9d8f'][Math.floor(this.rnd() * 4)]);
  }
  // how far to the nearest land (the 9 m coastline mask), up to max
  shoreDist(x, z, max) { const H = this.g.world.heights; for (let r = 25; r <= max; r *= 1.6) for (let a = 0; a < 8; a++) if (H.land(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r) === 1) return r; return max + 1; }
  // Small craft round you: two in three in the water you are facing, the rest anywhere out to 2 km. Close ones only where
  // the camera can't see them appear: "close" is where a boat would be more than ~9 px long on this screen (380 m on a
  // phone held upright, 650 m on a monitor). (They were spread evenly all the way round: looking out to sea from Lahaina
  // on a phone, four boats shared 360° and the 38° you could see usually held none.) The ones put ahead start out heading
  // for the water just in front of you, so they come to you instead of wandering off. Arriving somewhere with no boats
  // about (a fast-travel, a fresh start), the first three are simply there.
  spawnLocalBoat(focus) {
    const H = this.g.world.heights, cam = this.g.world.camera, cf = cam.getWorldDirection(_cf), cl = Math.hypot(cf.x, cf.z) || 1, look = Math.atan2(cf.x, cf.z);
    const tf = Math.tan(cam.fov * Math.PI / 360), hf = Math.atan(tf * cam.aspect) + 0.14, cosV = Math.cos(Math.min(1.4, hf));   // the edge of the screen, and a little
    const dIn = Math.min(650, Math.max(380, 6 * (cam.userData.vh || 800) / (2 * tf) / 9)), fill = this.ships.reduce((a, s) => a + (s.local && Math.hypot(s.x - focus.x, s.z - focus.z) < 1500 ? 1 : 0), 0) < 3;
    for (let k = 0; k < 10; k++) {
      const front = this.rnd() < 0.66, near = this.rnd() < 0.5, r = front ? 300 + this.rnd() * 1100 : near ? 200 + this.rnd() * 600 : 800 + this.rnd() * 1200;
      const a = front ? look + (this.rnd() - 0.5) * 1.7 : this.rnd() * 6.283;
      const x = focus.x + Math.sin(a) * r, z = focus.z + Math.cos(a) * r;
      if (!H.isWater(x, z) || H.h(x, z, false) > -1) continue;
      { const dx = x - cam.position.x, dz = z - cam.position.z, L = Math.hypot(dx, dz) || 1; if (L < (fill ? 180 : dIn) && (dx * cf.x + dz * cf.z) / (L * cl) > cosV) continue; }
      if (this.ships.some(s => Math.hypot(s.x - x, s.z - z) < 120)) continue;
      const sd = this.shoreDist(x, z, 800); if (sd < 40) continue;
      const pick = (w) => { let t = this.rnd() * w.reduce((a, b) => a + b[1], 0); for (const [k2, p] of w) if ((t -= p) <= 0) return k2; return w[0][0]; };
      const kind = sd < 160 ? pick([['wala', 35], ['ski', 30], ['sail', 20], ['fish', 15]]) : sd < 520 ? pick([['ski', 22], ['sail', 32], ['cat', 20], ['fish', 26]]) : pick([['fish', 42], ['sail', 32], ['cat', 26]]);
      const o = this.take('b' + kind) || this.makeShip(kind); if (!o.parent) this.group.add(o);
      // (ahead: bound for a point 80–350 m in front of you, a little to one side)
      const ta = 80 + this.rnd() * 270, ts = (this.rnd() - 0.5) * 360, tx = focus.x + (cf.x * ta + cf.z * ts) / cl, tz = focus.z + (cf.z * ta - cf.x * ts) / cl;
      this.ships.push({ o, kind, local: true, x, z, yaw: front ? Math.atan2(tx - x, tz - z) : this.rnd() * 6.283, v: { fish: 5, ski: 13, wala: 2.4, sail: 4.5, cat: 5.5 }[kind] * (0.75 + this.rnd() * 0.5), len: o.userData.len || 6, beam: o.userData.beam || 2, wT: 0 });
      return true;
    }
    return false;
  }
  updateShips(dt, focus) {
    const g = this.g, H = g.world.heights, Wt = g.world.water, v = g.player;
    this.lbT = (this.lbT || 0) - dt;
    if (this.lbT <= 0) { this.lbT = 0.5; if (this.ships.filter(s => s.local).length < this.max.local) this.spawnLocalBoat(focus); }
    this.shipT = (this.shipT || 0) - dt;
    if (this.shipT <= 0) {
      this.shipT = 2;
      // lane traffic near you: one vessel per lane, somewhere along the stretch you can see
      for (const ln of this.lanes) {
        if (this.ships.length >= this.max.ships || this.ships.some(s => s.lane === ln)) continue;

        let best = 1e18, seg = 0, t = 0;
        for (let k = 1; k < ln.w.length; k++) { const [ax, az] = ln.w[k - 1], [bx, bz] = ln.w[k], L2 = (bx - ax) ** 2 + (bz - az) ** 2; const u = Math.max(0, Math.min(1, ((focus.x - ax) * (bx - ax) + (focus.z - az) * (bz - az)) / L2)); const d = (ax + (bx - ax) * u - focus.x) ** 2 + (az + (bz - az) * u - focus.z) ** 2; if (d < best) { best = d; seg = k; t = u; } }
        if (best > 7000 * 7000) continue;
        const [ax, az] = ln.w[seg - 1], [bx, bz] = ln.w[seg], o = this.makeShip(ln.kind), dir = this.rnd() < 0.5 ? 1 : -1;
        const off = (this.rnd() - 0.5) * 2500;
        const L = Math.hypot(bx - ax, bz - az); let u = Math.max(0, Math.min(1, t + off / L));
        this.group.add(o);
        this.ships.push({ o, kind: ln.kind, lane: ln, seg, u, dir, v: ln.speed * (0.85 + this.rnd() * 0.3), x: ax + (bx - ax) * u, z: az + (bz - az) * u, yaw: Math.atan2((bx - ax) * dir, (bz - az) * dir), len: o.userData.len || 20, beam: o.userData.beam || 5 });
      }
      for (const zn of ZONES) {
        const d = Math.hypot(zn.c[0] - focus.x, zn.c[1] - focus.z); if (d > zn.r + 3000) continue;
        const have = this.ships.filter(s => s.zone === zn).length;
        if (have >= zn.n || this.ships.length >= this.max.ships + 3) continue;
        for (let k = 0; k < 20; k++) {
          const a = this.rnd() * 6.283, r = this.rnd() * zn.r, x = zn.c[0] + Math.cos(a) * r, z = zn.c[1] + Math.sin(a) * r;
          const deep = zn.kind === 'fish' ? -25 : -2.5, raw = H.raw(x, z, false);
          if (H.land(x, z) === 1 || raw > deep || (zn.kind !== 'fish' && raw < -30) || Math.hypot(x - focus.x, z - focus.z) < 250) continue;
          const o = this.makeShip(zn.kind); this.group.add(o);
          this.ships.push({ o, kind: zn.kind, zone: zn, x, z, yaw: this.rnd() * 6.283, i: k, v: { fish: 3, ski: 14, wala: 2.4 }[zn.kind] * (0.7 + this.rnd() * 0.5), len: o.userData.len, beam: o.userData.beam, wT: 0 });
          break;
        }
      }
    }
    const now = performance.now() * 0.001;
    const camS = g.world.camera, cfS = camS.getWorldDirection(_cf), clS = Math.hypot(cfS.x, cfS.z) || 1, cosS = Math.cos(Math.min(1.4, Math.atan(Math.tan(camS.fov * Math.PI / 360) * camS.aspect) + 0.2));
    for (let i = this.ships.length - 1; i >= 0; i--) {
      const s = this.ships[i], d = Math.hypot(s.x - focus.x, s.z - focus.z);
      // (a small boat goes once it is 900 m behind you, or a mile off anywhere but on screen: it makes room for one ahead)
      const dotS = s.local ? ((s.x - focus.x) * cfS.x + (s.z - focus.z) * cfS.z) / ((d || 1) * clS) : 1;
      if (d > (s.lane ? 9500 : s.local ? (dotS < -0.25 ? 900 : dotS < cosS ? 1500 : 2600) : 6000)) { if (s.local) this.retire(s.o, 'b' + s.kind); else { this.group.remove(s.o); disposeDeep(s.o); } this.ships.splice(i, 1); continue; }
      if (s.lane) {
        const w = s.lane.w; let [ax, az] = w[s.seg - 1], [bx, bz] = w[s.seg]; let L = Math.hypot(bx - ax, bz - az);
        s.u += s.dir * s.v * dt / L;
        // at the end of the lane a ship has made port: out of sight it just goes, in sight it turns round slowly
        const end = (s.u > 1 && s.seg === w.length - 1) || (s.u < 0 && s.seg === 1);
        if (end && d > 2000) { this.group.remove(s.o); disposeDeep(s.o); this.ships.splice(i, 1); continue; }
        if (s.u > 1) { if (s.seg < w.length - 1) { s.seg++; s.u = 0; } else { s.dir = -1; s.u = 1; } }
        if (s.u < 0) { if (s.seg > 1) { s.seg--; s.u = 1; } else { s.dir = 1; s.u = 0; } }
        [ax, az] = w[s.seg - 1]; [bx, bz] = w[s.seg];
        s.x = ax + (bx - ax) * s.u; s.z = az + (bz - az) * s.u;
        s.yaw = dampA(s.yaw, Math.atan2((bx - ax) * s.dir, (bz - az) * s.dir), s.len > 60 ? 0.15 : 0.5, dt);
      } else {
        s.wT -= dt;
        if (s.wT <= 0) { s.wT = s.kind === 'ski' ? 2 + this.rnd() * 3 : 8 + this.rnd() * 10; s.turn = (this.rnd() - 0.5) * (s.kind === 'ski' ? 1.6 : 0.3); }
        const ahead = s.kind === 'ski' ? 40 : 80, ax = s.x + Math.sin(s.yaw) * ahead, az = s.z + Math.cos(s.yaw) * ahead;
        // zone craft keep to their patch; craft round you keep off the land (the coastline mask: the depth data near shore isn't reliable)
        const blocked = s.local ? !H.isWater(ax, az) || H.h(ax, az, false) > -1 : H.land(ax, az) === 1 || H.raw(ax, az, false) > -1.5 || Math.hypot(s.x - s.zone.c[0], s.z - s.zone.c[1]) > s.zone.r * 1.2;
        if (blocked) s.yaw += dt * 1.1;
        else s.yaw += s.turn * dt;
        s.x += Math.sin(s.yaw) * s.v * dt; s.z += Math.cos(s.yaw) * s.v * dt;
      }
      const wy = Wt.height(s.x, s.z), big = s.len > 60;
      s.o.position.set(s.x, wy * (big ? 0.3 : 1) + (s.kind === 'ski' ? Math.max(0, Math.sin(now * 3 + i)) * 0.3 : 0), s.z);
      s.o.rotation.set(big ? 0 : Math.sin(now * 0.9 + i) * 0.03, s.yaw, Math.sin(now * 0.7 + i * 2) * (big ? 0.008 : 0.05), 'YXZ');
      if (s.o.userData.paddles) for (let k = 0; k < s.o.userData.paddles.length; k++) s.o.userData.paddles[k].rotation.x = Math.sin(now * 3.2 + (k % 2) * 0.4) * 0.8;
      if (s.o.userData.barge) s.o.userData.barge.rotation.z = Math.sin(now * 0.5 + i) * 0.01;
      if (d < 1500 && Math.random() < dt * (s.kind === 'ski' ? 14 : big ? 10 : 5)) { const sx = s.x - Math.sin(s.yaw) * s.len * 0.5, sz = s.z - Math.cos(s.yaw) * s.len * 0.5; g.fx.emit('wake', sx, 0.08, sz, 0, 0, 0, 1, big ? 2.5 : 0.6); if (s.kind === 'ski') g.fx.emit('spray', sx, 0.3, sz, 0, 1.5, 0, 1, 0.5); }
      // your boat bumps off other vessels (a container ship is a wall)
      if (v.kind === 'boat' && d < s.len) {
        const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), dx = v.pos.x - s.x, dz = v.pos.z - s.z, along = dx * fx + dz * fz, lat = dx * fz - dz * fx;
        const hl = s.len / 2, hb = s.beam / 2 + 1.6;
        if (Math.abs(along) < hl && Math.abs(lat) < hb) {
          const push = hb - Math.abs(lat), sg = lat >= 0 ? 1 : -1;
          v.pos.x += fz * push * sg; v.pos.z -= fx * push * sg;
          const imp = Math.abs(v.speed); v.speed *= -0.3; v.vel.multiplyScalar(-0.3);
          if (imp > 6) { g.audio.thud(Math.min(1, imp / 20)); g.cam.shake = Math.min(1, imp / 25); g.fx.emit('splash', v.pos.x, 0.6, v.pos.z, 0, 3, 0, 14, 2); g.onBump && g.onBump(imp); }
        }
      }
    }
  }
  // ---------- ocean life & surf ----------
  updateSea(dt, focus) {
    const g = this.g, v = g.player, H = g.world.heights;
    // dolphins join a fast boat in open water and ride the bow wave for a while
    if (!this.bow) {
      this.bowT = (this.bowT || 25) - dt;
      if (this.bowT <= 0) {
        this.bowT = 20;
        if (v.kind === 'boat' && v.speed > 9 && v.speed < 30 && H.raw(v.pos.x, v.pos.z, false) < -30 && this.rnd() < 0.35) {
          const list = []; for (let k = 0; k < 4; k++) { const o = makeDolphin(); this.group.add(o); list.push({ o, side: k % 2 ? 1 : -1, ahead: 6 + k * 2.4, ph: this.rnd() * 6.28 }); }
          this.bow = { list, t: 40 + this.rnd() * 30 };
          g.ui.toast('Naiʻa! Spinner dolphins are riding your bow wave');
          if (!g.save.bowRide) { g.save.bowRide = true; g.addCash(75, 'Dolphin escort'); }
        }
      }
    } else {
      const b = this.bow; b.t -= dt;
      const gone = b.t <= 0 || v.kind !== 'boat' || v.speed < 5;
      const now = performance.now() * 0.001, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      for (const d of b.list) {
        const ph = now * 3.1 + d.ph, s = Math.sin(ph), lag = gone ? (40 - b.t) * 2 : 0;
        const ax = v.pos.x + fx * (d.ahead - lag) + fz * d.side * 2.6, az = v.pos.z + fz * (d.ahead - lag) - fx * d.side * 2.6;
        d.o.position.set(ax, s * 1.4 - 0.6, az); d.o.rotation.set(-Math.cos(ph) * 0.8, v.yaw, 0, 'YXZ');
        if (s > 0.6 && Math.random() < dt * 4) g.fx.emit('spray', ax, 0.2, az, 0, 2, 0, 2, 0.5);
      }
      if (gone && b.t < -6 || v.kind !== 'boat') { for (const d of b.list) { this.group.remove(d.o); disposeDeep(d.o); } this.bow = null; }
    }
    // North Shore and other winter breaks: sets of big waves rolling in and breaking white
    const winter = g.world.sky.winter !== false;
    for (const s of this.surf) {
      if ((s.season === 'w') !== winter) continue;   // the swell that's running this time of year
      const d = Math.hypot(s.x - focus.x, s.z - focus.z); if (d > 5000) continue;
      if (!s.seen && d < 1200) { s.seen = true; g.ui.toast(`${s.name}: ${winter ? 'winter' : 'summer'} swell is up — sets rolling in`); }
      s.t -= dt;
      if (s.t <= 0) { s.t = 7 + this.rnd() * 6; s.wave = { k: 0, n: 3 + Math.floor(this.rnd() * 2) }; }
      const w = s.wave; if (!w) continue;
      w.k += dt; const prog = w.k / 6; if (prog > 1) { s.wave = null; continue; }
      // a breaking lip moving shoreward along a line parallel to the beach
      const lx = -s.fz, lz = s.fx, dist = 260 * (1 - prog);
      if (Math.random() < dt * 60) {
        const u = (Math.random() - 0.5) * s.len, x = s.x - s.fx * dist + lx * u, z = s.z - s.fz * dist + lz * u;
        if (H.land(x, z) !== 1 && H.raw(x, z, false) < -0.5) g.fx.emit(prog > 0.45 ? 'splash' : 'spray', x, 0.6 + (1 - prog) * 2.5, z, s.fx * 3, 3 + (1 - prog) * 5, s.fz * 3, prog > 0.45 ? 3 : 2, prog > 0.45 ? 2.5 : 1.2);
      }
      if (d < 900 && prog > 0.45 && !w.boom) { w.boom = true; g.audio.splash(Math.max(0.15, 1 - d / 900)); }
    }
  }
  update(dt, focus) {
    if (!dt) return;
    this.updatePlanes(dt, focus);
    this.updateLocalAir(dt, focus);
    this.updateShips(dt, focus);
    this.updateSea(dt, focus);
    // after dark: wingtip and masthead lights, beacons and strobes, landing lights on final
    const W = this.g.world, night = W.sky.night || 0, cam = W.camera.position; this.lt = (this.lt || 0) + dt;
    if (night > 0.15 || this.lightsOn) {
      this.lightsOn = night > 0.15;
      for (const p of this.planes) updateNavLights(p.o, night, this.lt, cam, p.mode === 'arr' || (p.mode === 'dep' && p.y - p.rwy < 900));
      for (const p of this.air) updateNavLights(p.o, night, this.lt, cam);
      for (const sh of this.ships) updateNavLights(sh.o, night, this.lt, cam);
    }
  }
}
