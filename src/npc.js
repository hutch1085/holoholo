// NPCs: road traffic on the real road graph, beach-goers & surfers, town walkers, whales, dolphins, honu,
// ambient sailboats/catamarans and tour helicopters.
import * as THREE from 'three';
import { lampGlowTexture, CAR_COLORS } from './vehicles/models.js';
import { carBodyGeo, wheelGeo, lampGeos, carMaterial, carGeo } from './vehicles/cars.js';
import { ENV } from './world/env.js';
import { makeWhale, makeDolphin, makeTurtle } from './vehicles/critters.js';
import { mulberry, damp, lonLatToWorld, worldToLonLat, disposeDeep } from './core.js';
import { RW } from './world/roads.js';
import { crowdGeometry, crowdMaterial } from './vehicles/people.js';
import { loadVat, vatMaterials, vatInstanceAttrs, clipVec, VAT_TIME } from './vehicles/vat.js';
const _R = {};   // scratch for road lookups

const SPEED = [27, 24, 19, 17, 15, 12, 7, 6];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3(), _c = new THREE.Color();
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere(new THREE.Vector3(), 3.5), _sp2 = new THREE.Sphere(new THREE.Vector3(), 2.2);
// the traffic lives in a disc round you: cars appear between R_IN and R_OUT (closer than 320 m only behind you) and drive
// off at R_DROP. It used to spread 40 cars (on a phone) out to 1150 m, which left about 3 within 150 m of you
const R_IN = 80, R_OUT = 620, R_DROP = 720, KCAP = 170;   // KCAP: instances per body style (was 64)

// how busy the roads are: Honolulu fills the cap, Maui and the Big Island are steady, Molokaʻi and Lānaʻi barely see a car
function islandBusy(x, z) {
  const [lon, lat] = worldToLonLat(x, z);
  if (lon < -159.9) return 0.15;                       // Niʻihau: a few ranch trucks
  if (lon < -159.2) return 0.55;                       // Kauaʻi
  if (lon < -157.5) return 1;                          // Oʻahu
  if (lon < -156.7 && lat > 20.98) return 0.25;        // Molokaʻi
  if (lon < -156.78 && lat < 20.95) return 0.3;        // Lānaʻi
  if (lon > -156.75 && lon < -155.9 && lat > 20.45) return lon < -156.55 && lat < 20.62 ? 0 : 0.6;   // Maui (Kahoʻolawe: none)
  return 0.55;                                         // Hawaiʻi Island
}
export class Traffic {
  constructor(game) {
    this.g = game; this.cars = []; this.max = 45; this.group = new THREE.Group(); this.group.name = 'traffic';
    const bodyM = ENV.use(carMaterial(), 0.9);
    const detM = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.lampM = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0x000000 });
    this.glowM = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0x000000, map: lampGlowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.kinds = [0, 1, 2, 3].map(k => {
      const body = carBodyGeo(k, 1), detail = wheelGeo(k, 1), { lights, flares } = lampGeos(k);
      const b = new THREE.InstancedMesh(body, bodyM, KCAP), d = new THREE.InstancedMesh(detail, detM, KCAP), l = new THREE.InstancedMesh(lights, this.lampM, KCAP), f = new THREE.InstancedMesh(flares, this.glowM, KCAP);
      // past lodR a car is a few pixels: the parked cars' simple body-and-wheels mesh, no shadow
      const fb = new THREE.InstancedMesh(carGeo(k, 0), bodyM, KCAP);
      b.castShadow = b.receiveShadow = d.castShadow = d.receiveShadow = true; fb.castShadow = fb.receiveShadow = false;
      b.count = d.count = l.count = f.count = fb.count = 0; b.frustumCulled = d.frustumCulled = l.frustumCulled = f.frustumCulled = fb.frustumCulled = false; l.visible = f.visible = false; f.renderOrder = 2; this.group.add(b, d, fb, l, f);
      return { b, d, l, f, fb };
    });
    this.spawnT = 0; this.rnd = mulberry(99); this.dens = 4.5; this.lodR = 110; this.grid = new Map();
  }
  // max: the most cars at once; dens: cars per km of road round you (was 1.3, spread twice as wide); lodR: full detail out to
  // here. Only the cars in view are drawn, so the cost on screen is about a sixth of the count (a phone held upright: a tenth)
  setQuality(q) { this.max = [150, 190, 240, 300][q]; this.dens = [5, 6, 7, 8][q]; this.lodR = [110, 150, 200, 260][q]; }
  edgePoint(net, e, s, out) {
    const st = net.es[e], n = net.np[e], xy = net.xy;
    let acc = 0;
    for (let k = 0; k < n - 1; k++) {
      const ax = xy[(st + k) * 2], az = xy[(st + k) * 2 + 1], bx = xy[(st + k + 1) * 2], bz = xy[(st + k + 1) * 2 + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (acc + L >= s || k === n - 2) { const t = L > 0 ? Math.min(1, Math.max(0, (s - acc) / L)) : 0; out.x = ax + (bx - ax) * t; out.z = az + (bz - az) * t; out.dx = (bx - ax) / (L || 1); out.dz = (bz - az) / (L || 1); return out; }
      acc += L;
    }
    return out;
  }
  spawn(focus) {
    const g = this.g, net = g.netAt(focus.x, focus.z); if (!net) return;
    // half the cars appear on the roads around you (main roads favoured), the rest anywhere in the kilometre around
    const close = this.rnd() < 0.65, r = close ? 380 : R_OUT + 30, list = net.query(focus.x - r, focus.z - r, focus.x + r, focus.z + r);
    const cam = g.world.camera, cdx = Math.sin(g.cam ? g.cam.yaw || 0 : 0), cdz = Math.cos(g.cam ? g.cam.yaw || 0 : 0);   // camera forward
    for (let tries = 0; tries < 20; tries++) {
      const e = list[Math.floor(this.rnd() * list.length)]; if (e === undefined) return;
      if (!net.drivable(e) || net.ec[e] > 5 || net.len[e] < 20) continue;
      if (net.ec[e] >= 4 && this.rnd() < 0.55) continue;     // side streets get fewer
      if (net.len[e] < 160 && this.rnd() > 0.35 + net.len[e] / 250) continue;   // by length, not by count: the freeway's long edges were starved
      const s = this.rnd() * net.len[e], p = this.edgePoint(net, e, s, {});
      const d = Math.hypot(p.x - focus.x, p.z - focus.z); if (d < R_IN || d > R_OUT) continue;
      if (d < 320) { const fx = p.x - cam.position.x, fz = p.z - cam.position.z; if (fx * cdx + fz * cdz > 0) continue; }   // close ones only out of sight (behind you), no popping in
      const kind = this.rnd() < 0.45 ? 0 : this.rnd() < 0.5 ? 1 : this.rnd() < 0.5 ? 2 : 3;
      const dir = net.tw && net.tw[e] ? -net.tw[e] : this.rnd() < 0.5 ? 1 : -1;   // (a divided road's carriageway runs one way: keep right, the median on your left)
      this.cars.push({ id: this.nid = (this.nid || 0) + 1, ln: this.rnd() < 0.35 ? 1 : 0, net, e, s, dir, v: SPEED[net.ec[e]] * (0.8 + this.rnd() * 0.3), vmax: SPEED[net.ec[e]], kind, col: CAR_COLORS[Math.floor(this.rnd() * CAR_COLORS.length)], x: p.x, y: 0, z: p.z, yaw: 0, vx: 0, vz: 0, honk: 0, stuck: 0, pitch: 0 });
      return;
    }
  }
  nextEdge(c) {
    const net = c.net, node = c.dir > 0 ? net.eb[c.e] : net.ea[c.e];
    const opts = [];
    for (let k = net.adjS[node]; k < net.adjS[node + 1]; k++) { const e = net.adj[k]; if (e !== c.e && net.ec[e] <= 5 && !(net.tw && net.tw[e] && (net.ea[e] === node ? 1 : -1) !== -net.tw[e])) opts.push(e); }   // (not the wrong way into a divided road's carriageway)
    if (!opts.length) { c.dir = -c.dir; return; }
    // prefer roads of similar class
    opts.sort((a, b) => Math.abs(net.ec[a] - net.ec[c.e]) - Math.abs(net.ec[b] - net.ec[c.e]) + (this.rnd() - 0.5) * 2);
    const e = opts[0];
    c.e = e; c.dir = net.ea[e] === node ? 1 : -1; c.s = c.dir > 0 ? 0 : net.len[e]; c.vmax = SPEED[net.ec[e]] * (0.85 + this.rnd() * 0.25);
  }
  update(dt, focus, player) {
    const g = this.g, H = g.world.heights;
    this.spawnT -= dt;
    // races and fragile deliveries (malasadas, eggs…) get thinner traffic: the busier town shouldn't make those a lottery
    const act = g.missions && g.missions.active, busy = act && act.type === 'race' ? 0.5 : act && (act.special === 'fragile' || act.special === 'smooth') ? 0.6 : 1;
    // how much drivable road is around: a Honolulu grid fills the cap, a Molokaʻi highway gets a few cars
    this.kmT = (this.kmT || 0) - dt;
    if (this.kmP && Math.hypot(focus.x - this.kmP[0], focus.z - this.kmP[1]) > 1500) this.kmT = 0;   // fast travel: size the new town now
    if (this.kmT <= 0) { this.kmP = [focus.x, focus.z]; this.kmT = 2; const net = g.netAt(focus.x, focus.z), B = R_OUT + 30; let km = 0; if (net) for (const e of net.query(focus.x - B, focus.z - B, focus.x + B, focus.z + B)) if (net.ec[e] <= 5 && net.drivable(e)) km += Math.min(net.len[e], 2 * B) / 1000; this.localKm = km; this.busyF = islandBusy(focus.x, focus.z); }
    const bf = this.busyF ?? 1, cap = Math.min(this.max, Math.max(bf > 0 ? (bf < 0.5 ? 1 : 2) : 0, Math.round((this.localKm || 0) * this.dens * bf)));   // cars per km of road in the disc round you
    if (this.spawnT <= 0 && this.cars.length < cap * busy) { this.spawnT = this.cars.length < cap * busy * 0.7 ? 0.05 : 0.12; this.spawn(focus); }   // (quicker while the town fills: after a fast travel)
    // arrived somewhere quieter (Honolulu to Kaunakakai): let the surplus drive off out of sight rather than linger
    if (this.cars.length > cap * busy + 2) { let far = -1, fd = 420; for (let i = 0; i < this.cars.length; i++) { const c = this.cars[i], d = Math.hypot(c.x - focus.x, c.z - focus.z); if (d > fd) { fd = d; far = i; } } if (far >= 0) this.cars.splice(far, 1); }
    // the spacing check looks at the cars in the 24 m cells round each car (it used to compare every pair: 130 cars is 17,000 pairs)
    const G = this.grid; if (G.size > 4000) G.clear(); for (const a of G.values()) a.length = 0;
    for (const c of this.cars) { const k = Math.floor(c.x / 24) * 131072 + Math.floor(c.z / 24); let a = G.get(k); if (!a) G.set(k, a = []); a.push(c); }
    const camP = g.world.camera.position, p = {}, ms = g.missions, bikeJob = ms && ms.active && g.player && g.player.kind === 'bike', race = bikeJob && ms.active.type === 'race' ? g.player.pos : null, onJob = bikeJob && !race ? g.player.pos : null;
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i];
      if (Math.hypot(c.x - focus.x, c.z - focus.z) > R_DROP || !g.world.nets[c.net.region]) { this.cars.splice(i, 1); continue; }
      // spacing / player avoidance
      let want = c.vmax;
      // during a bike race, nearby drivers pull onto the shoulder and slow right down
      let yieldTo = false;
      if (race) yieldTo = Math.hypot(c.x - race.x, c.z - race.z) < 180;
      else if (onJob) { const dx = onJob.x - c.x, dz = onJob.z - c.z, a = dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw); yieldTo = a < 0 && a > -140 && Math.abs(dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw)) < 9; }   // a rider on a job coming up behind
      if (yieldTo) c.pull = Math.min(1, (c.pull || 0) + dt * 1.5); else c.pull = Math.max(0, (c.pull || 0) - dt * 0.5);
      if (c.pull > 0) want = Math.min(want, c.vmax * (1 - 0.8 * c.pull));
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
      const gx = Math.floor(c.x / 24), gz = Math.floor(c.z / 24);
      for (let ix = -1; ix <= 1; ix++) for (let iz = -1; iz <= 1; iz++) { const A = G.get((gx + ix) * 131072 + gz + iz); if (A) for (const o of A) { if (o === c || Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz < 0.3) continue; const dx = o.x - c.x, dz = o.z - c.z; const ahead = dx * fx + dz * fz; if (ahead > 0 && ahead < 16 && Math.abs(dx * fz - dz * fx) < 2.6) want = Math.min(want, o.v * 0.9 + (ahead - 7) * 0.6); } }   // (only cars going our way: on a narrow street with parked cars the two lanes are 2.2 m apart, and two oncoming cars each took the other for the car in front and stopped nose to nose for good)
      // the rider: brake early enough to actually stop, and pull for the shoulder if they're coming straight at us
      let dodge = false;
      if (player) {
        const P = player.pos, dx = P.x - c.x, dz = P.z - c.z, ahead = dx * fx + dz * fz, lat = dx * fz - dz * fx;   // lat < 0: rider on our right
        if (ahead > 0 && ahead < 75 && Math.abs(P.y - c.y) < 4) {
          const along = (player.speed || 0) * (Math.sin(player.yaw) * fx + Math.cos(player.yaw) * fz);   // rider's speed our way (< 0: oncoming)
          if (Math.abs(lat) < 2.8) { want = Math.min(want, Math.max(0, along) + Math.sqrt(12 * Math.max(0, ahead - 7))); if (c.v < 1 && ahead < 18) c.stuck += dt; else c.stuck = 0; }
          else c.stuck = 0;
          if (along < -3 && Math.abs(lat) < 2.9 && ahead / Math.max(1, c.v - along) < 2.6) {   // only a rider actually over in our lane
            want = Math.min(want, c.v * 0.55); dodge = lat > -1.2;     // swerve right unless they're already over there
            if (c.honk <= 0) { c.honk = 2.2; g.audio.horn(c.x, c.z, 0.6); }
          }
        } else c.stuck = 0;
      }
      // a junction: wait for a car crossing it from the side — the one nearer the junction goes first (ties: the older car);
      // oncoming and same-way cars don't count. Three seconds of waiting lets a car through anyway, so nothing locks up.
      // (With three times the cars, drivers ghosting through each other at every crossroads stood out.)
      if (c.force > 0) c.force -= dt;
      else {
        const net = c.net, toN = c.dir > 0 ? net.len[c.e] - c.s : c.s; let block = false;
        if (toN < 16) {
          const ix = c.dir > 0 ? net.es[c.e] + net.np[c.e] - 1 : net.es[c.e], jx = net.xy[ix * 2], jz = net.xy[ix * 2 + 1];
          const hx = Math.floor(jx / 24), hz = Math.floor(jz / 24);
          for (let ix2 = -1; ix2 <= 1 && !block; ix2++) for (let iz2 = -1; iz2 <= 1 && !block; iz2++) {
            const A = G.get((hx + ix2) * 131072 + hz + iz2); if (!A) continue;
            for (const o of A) {
              if (o === c) continue; const ox = o.x - jx, oz = o.z - jz, od = Math.hypot(ox, oz); if (od > 9) continue;
              if (Math.abs(Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz) > 0.7) continue;   // same way, or oncoming
              if (od < toN - 0.5 || (Math.abs(od - toN) <= 0.5 && o.id < c.id)) { block = true; break; }
            }
          }
        }
        if (block) { want = Math.min(want, Math.max(0, (toN - 6) * 1.2)); c.wait = (c.wait || 0) + dt; if (c.wait > 3) { c.force = 2.5; c.wait = 0; } }
        else c.wait = 0;
      }
      c.dodge = dodge ? Math.min(1, (c.dodge || 0) + dt * 3.5) : Math.max(0, (c.dodge || 0) - dt * 0.5);
      if (c.stuck > 1.6 && c.honk <= 0) { c.honk = 1.2; g.audio.horn(c.x, c.z, 0.5); c.stuck = -3; }
      c.honk -= dt;
      c.v = damp(c.v, Math.max(0, want), c.v > want ? 6 : 1.2, dt);
      c.s += c.v * dt * c.dir;
      const L = c.net.len[c.e];
      if (c.s > L || c.s < 0) { this.nextEdge(c); }
      this.edgePoint(c.net, c.e, Math.max(0, Math.min(c.net.len[c.e], c.s)), p);
      const dx = p.dx * c.dir, dz = p.dz * c.dir;
      const tw = c.net.tw && c.net.tw[c.e] && c.net.ec[c.e] <= 3;   // one carriageway of a divided road: its lanes straddle the line (left lane for some)
      let lane = (tw ? (c.ln ? (c.net.ec[c.e] === 0 ? -3.4 : -1.8) : (c.net.ec[c.e] === 0 ? 3.4 : 1.8)) : c.net.ec[c.e] <= 1 ? 3.2 : 1.9) + Math.max(c.pull || 0, c.dodge || 0) * 2.6;
      if (c.net.park && c.net.park[c.e]) lane = Math.min(lane, (c.net.ew ? c.net.ew[c.e] : RW[c.net.ec[c.e]]) / 2 - 2.9);   // parked cars along the kerb: no room to pull over into
      const nx = p.x - dz * lane, nz = p.z + dx * lane;
      c.vx = (nx - c.x) / Math.max(dt, 1e-3); c.vz = (nz - c.z) / Math.max(dt, 1e-3);
      if (Math.hypot(c.vx, c.vz) > 80) { c.vx = c.vz = 0; }
      c.x = nx; c.z = nz;
      const ty = Math.atan2(dx, dz); let dy = ty - c.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; c.yaw += dy * Math.min(1, dt * 8);
      // the ground under a car (two height reads: most of a car's cost) every frame when it's in view or within 150 m; a car out
      // of sight further off reads it every 4th frame
      const ox = c.x - camP.x, oz = c.z - camP.z;
      if (c.seen || ox * ox + oz * oz < 22500 || (c.hT = (c.hT || 0) - 1) <= 0) {
        c.hT = 4;
        const st = c.net.structs, sd = Math.max(0, Math.min(c.net.len[c.e], c.s));
        c.y = st ? st.edgeH(c.e, sd, H.h(nx, nz)) : H.h(nx, nz);
        const hf = st ? st.edgeH(c.e, sd + 2 * c.dir, H.h(nx + dx * 2, nz + dz * 2)) : H.h(nx + dx * 2, nz + dz * 2); c.pitch = damp(c.pitch, Math.atan2(hf - c.y, 2), 6, dt);
      }
    }
    // lamps come on from dusk
    const nite = g.world.sky.night || 0, lit = nite > 0.04;
    this.lampM.color.setScalar(Math.min(1, nite * 1.6)); this.glowM.color.setScalar(Math.min(1, nite * 1.3) * 0.85);
    for (const k of this.kinds) { k.b.count = k.d.count = k.l.count = k.f.count = k.fb.count = 0; k.l.visible = k.f.visible = lit; }
    const cam = g.world.camera; cam.updateMatrixWorld(); _fr.setFromProjectionMatrix(_pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const cx = cam.position.x, cz = cam.position.z, L2 = this.lodR * this.lodR;
    let shown = 0;
    for (const c of this.cars) {
      const dx = c.x - cx, dz = c.z - cz, d2 = dx * dx + dz * dz; c.seen = false;
      if (d2 > 2025) { _sph.center.set(c.x, c.y + 1, c.z); if (!_fr.intersectsSphere(_sph)) continue; }   // out of view (within 45 m: drawn anyway, for the shadow)
      c.seen = true;
      const K = this.kinds[c.kind];
      _e.set(-c.pitch, c.yaw, 0, 'YXZ'); _q.setFromEuler(_e); _p.set(c.x, c.y, c.z); _m.compose(_p, _q, _s); _c.set(c.col);
      if (d2 < L2) { if (K.b.count >= KCAP) continue; const i = K.b.count++; K.d.count++; K.b.setMatrixAt(i, _m); K.d.setMatrixAt(i, _m); K.b.setColorAt(i, _c); }
      else { if (K.fb.count >= KCAP) continue; const i = K.fb.count++; K.fb.setMatrixAt(i, _m); K.fb.setColorAt(i, _c); }
      if (lit) { const j = K.l.count++; K.f.count++; K.l.setMatrixAt(j, _m); K.f.setMatrixAt(j, _m); }
      shown++;
    }
    this.shown = shown;
    for (const k of this.kinds) {
      k.b.instanceMatrix.needsUpdate = k.d.instanceMatrix.needsUpdate = k.fb.instanceMatrix.needsUpdate = true; if (lit) { k.l.instanceMatrix.needsUpdate = true; k.f.instanceMatrix.needsUpdate = true; }
      if (k.b.instanceColor) k.b.instanceColor.needsUpdate = true; if (k.fb.instanceColor) k.fb.instanceColor.needsUpdate = true;
    }
  }
  hit(x, z, r, y) {
    for (const c of this.cars) {
      if (Math.abs(c.x - x) > r + 3 || Math.abs(c.z - z) > r + 3) continue;
      if (y !== undefined && Math.abs(y - c.y) > 3) continue;
      // capsule along heading
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), dx = x - c.x, dz = z - c.z;
      const t = Math.max(-1.6, Math.min(1.6, dx * fx + dz * fz));
      if (Math.hypot(dx - fx * t, dz - fz * t) < r + 0.95) return c;
    }
    return null;
  }
  clear() { this.cars.length = 0; }
}

// ---------- People (instanced, limb animation in shader) ----------
const SKIN = ['#8d5524', '#c68642', '#e0ac69', '#f1c27d', '#a86b3c', '#6b4423'].map(c => new THREE.Color(c));
const SHIRTS = ['#e63946', '#f4a261', '#2a9d8f', '#e9c46a', '#264653', '#ffffff', '#ff70a6', '#70d6ff', '#ffd670', '#9b5de5', '#06d6a0', '#ef476f', '#118ab2'].map(c => new THREE.Color(c));
const PANTS = ['#2b2d42', '#8d99ae', '#3a5a40', '#c9ada7', '#1d3557', '#e5e5e5', '#d4a373'].map(c => new THREE.Color(c));
const TOWELS = ['#ff6b6b', '#ffd166', '#06d6a0', '#118ab2', '#f78fb3', '#ffffff', '#ff9f1c', '#7bdff2'].map(c => new THREE.Color(c));
const SUITS = ['#1f2a3a', '#2b2b30', '#3a3f47', '#1b1b1d', '#4a4f5a'].map(c => new THREE.Color(c));
const CROWD_MODELS = ['m_casual', 'm_long', 'm_shirt', 'm_suit', 'f_alt', 'f_casual', 'f_dress', 'f_tank'];
// aloha prints: the flower colours, and how often each outfit wears one (button shirts and dresses most)
const PRINTS = ['#fff6e5', '#ffe28a', '#ff9ecb', '#ffffff', '#c7f9cc', '#ffd6a5'].map(c => new THREE.Color(c)), PRINT_P = [0.25, 0.08, 0.55, 0, 0.1, 0.2, 0.5, 0.1];
const HAIR = ['#120d0a', '#1d1510', '#2b1a12', '#3b2a1a', '#120d0a', '#5a3a22', '#8a6a3a', '#c9a35e', '#9a9a9a', '#dcdcdc'].map(c => new THREE.Color(c));
export class People {
  constructor(game) {
    this.g = game; this.list = []; this.max = 170;
    // two levels of detail sharing one material: the dozen nearest people get faces and fingers, the rest a lighter body
    this.u = { uTime: { value: 0 } };
    const mat = crowdMaterial(this.u);
    this.lods = [[1, 12], [0, this.max]].map(([det, cap]) => {
      const geo = crowdGeometry(det); geo.deleteAttribute('color'); geo.deleteAttribute('rm');
      const ia = (n) => new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n);
      const L = { cap, aSkin: ia(3), aPants: ia(3), aHair: ia(4), aAnim: ia(4), n: 0 };
      geo.setAttribute('aSkin', L.aSkin); geo.setAttribute('aPants', L.aPants); geo.setAttribute('aHair', L.aHair); geo.setAttribute('aAnim', L.aAnim);
      L.mesh = new THREE.InstancedMesh(geo, mat, cap); L.mesh.count = 0; L.mesh.frustumCulled = false; L.mesh.castShadow = true;
      return L;
    });
    this.mesh = this.lods[1].mesh;
    const board = new THREE.BoxGeometry(0.55, 0.08, 2.4);
    this.boards = new THREE.InstancedMesh(board, new THREE.MeshLambertMaterial({ color: 0xffffff }), 80); this.boards.count = 0; this.boards.frustumCulled = false;
    // beach towels under the sunbathers (without them a lying figure on grass reads wrong)
    this.towels = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.9, 1.95).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xffffff }), 40);
    this.towels.count = 0; this.towels.frustumCulled = false; this.towels.receiveShadow = true;
    this.group = new THREE.Group(); this.group.add(this.lods[0].mesh, this.lods[1].mesh, this.boards, this.towels);
    this.t = 0; this.spots = new Map(); this.rnd = mulberry(5);
    // the CC0 crowd (baked walk / idle / cheer); the procedural crowd above stands in until it loads
    this.vat = null;
    loadVat('art/people/crowd.png').then((models) => this.initVat(models)).catch((e) => console.warn('crowd models', e));
    this.surfSpots = [[21.6650, -158.0530], [21.6418, -158.0660], [21.6785, -158.0410], [21.5960, -158.1080], [21.2740, -157.8280], [21.2690, -157.8200], [21.2722, -157.8345], [21.2752, -157.8392], [20.9353, -156.3577], [22.2170, -159.5050], [21.8735, -159.4545], [19.6400, -155.9969], [21.2855, -157.6728], [20.9600, -156.6900]].map(([la, lo]) => lonLatToWorld(lo, la));
  }
  // limit: the people drawn in view, nearest first (a phone had 36, and the people behind you inside 30 m — drawn for their
  // shadows — took their places: at the Carnival the 36th nearest was ~20 m ahead, and as you moved the ones at the edge
  // of the 36 flicked on and off in front of you (playtest, v71). A far figure is ~900 triangles: 64 on a phone is ~25k more.
  setQuality(q) { this.limit = [64, 96, 140, 170][q]; }
  initVat(models) {
    this.vat = CROWD_MODELS.map((name) => {
      const m = models[name]; if (!m) throw new Error('crowd model missing ' + name);
      const { mat, depth } = vatMaterials(m);
      const lv = [[m.geo, 12, true], [m.lodGeo, this.max, false]].map(([geo, cap, shadow]) => {   // past 26 m the figures are too small for their shadow to earn a draw call
        const A = vatInstanceAttrs(geo, cap), mesh = new THREE.InstancedMesh(geo, mat, cap);
        mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.customDepthMaterial = depth;
        this.group.add(mesh); return { A, mesh, cap, n: 0 };
      });
      return { m, near: lv[0], far: lv[1] };
    });
    for (const L of this.lods) { L.mesh.count = 0; L.mesh.visible = false; }
  }
  populate(focus) {
    const g = this.g, H = g.world.heights, rnd = this.rnd, P = g.world.pois;
    // beaches
    for (const b of P.beaches) {
      const d = Math.hypot(b.pos[0] - focus.x, b.pos[1] - focus.z), key = 'b' + b.name + b.pos[0];
      if (d < 1300 && !this.spots.has(key)) {
        const ppl = []; let tries = 0;
        while (ppl.length < 10 && tries++ < 80) {
          const x = b.pos[0] + (rnd() - 0.5) * 160, z = b.pos[1] + (rnd() - 0.5) * 160, h = H.h(x, z);
          if (h < 0.5 || h > 5 || H.land(x, z) !== 1 || g.world.buildings.collide(x, z, 0.8, h + 0.5, true)) continue;   // Waikīkī's hotels stand right on the sand
          if (g.world.onPavement(x, z, 0.8) || (g.world.inlandWet && g.world.inlandWet(x, z, 0.5))) continue;   // nobody sunbathes on the beach road, in the car park or in the stream mouth
          const mode = rnd() < 0.35 ? 'lie' : rnd() < 0.6 ? 'walk' : 'stand';
          ppl.push(this.add(x, z, h, mode));
        }
        this.spots.set(key, ppl);
      } else if (d > 1900 && this.spots.has(key)) { for (const p of this.spots.get(key)) p.dead = true; this.spots.delete(key); }
    }
    // surfers
    this.surfSpots.forEach(([sx, sz], i) => {
      const d = Math.hypot(sx - focus.x, sz - focus.z), key = 's' + i;
      if (d < 1600 && !this.spots.has(key)) {
        const ppl = []; let tries = 0;
        while (ppl.length < (i >= 4 && i <= 7 ? 10 : 7) && tries++ < 160) {   // Waikīkī's four breaks (Canoes, Queens, Populars, Threes) get a crowd
          const x = sx + (rnd() - 0.5) * 420, z = sz + (rnd() - 0.5) * 420, h = H.h(x, z, false);
          if (h > -1.2 || h < -6 || H.land(x, z) !== 0) continue;
          ppl.push(this.add(x, z, 0, 'surf'));
        }
        this.spots.set(key, ppl);
      } else if (d > 2300 && this.spots.has(key)) { for (const p of this.spots.get(key)) p.dead = true; this.spots.delete(key); }
    });
    // town walkers along roads
    for (const t of P.towns) {
      if (t.cls === 'hamlet') continue;
      const d = Math.hypot(t.pos[0] - focus.x, t.pos[1] - focus.z), key = 't' + t.name;
      if (d < 1100 && !this.spots.has(key)) {
        const net = g.netAt(t.pos[0], t.pos[1]); const ppl = [];
        if (net) {
          const r = {}; let tries = 0;
          while (ppl.length < 9 && tries++ < 60) {
            const x = t.pos[0] + (rnd() - 0.5) * 700, z = t.pos[1] + (rnd() - 0.5) * 700;
            if (net.nearest(x, z, 60, 5, r, true) < 0) continue;
            const side = rnd() < 0.5 ? 1 : -1; let px = 0, pz = 0, h = 0, ok = false;
            for (const off of [6, 4.5, 8]) {   // the sidewalk: close to the kerb, never inside a building (force: walls count even before their cell is drawn)
              px = r.x - r.dz * off * side; pz = r.z + r.dx * off * side; h = H.h(px, pz);
              if (h >= 0.4 && !g.world.buildings.collide(px, pz, 0.6, h + 0.5, true)) { ok = true; break; }
            }
            if (!ok) continue;
            const p = this.add(px, pz, h, 'walk'); p.dirx = r.dx * (rnd() < 0.5 ? 1 : -1); p.dirz = r.dz * Math.sign(p.dirx / (r.dx || 1)); p.yaw = Math.atan2(p.dirx, p.dirz); p.road = true;
            ppl.push(p);
          }
        }
        this.spots.set(key, ppl);
      } else if (d > 1700 && this.spots.has(key)) { for (const p of this.spots.get(key)) p.dead = true; this.spots.delete(key); }
    }
    // the Punahou Carnival's crowd
    if (g.world.punahou) g.world.punahou.populate(this, focus, rnd);
    if (g.world.waikiki) g.world.waikiki.populate(this, focus, rnd);   // Waikīkī's beach crowd
    if (g.world.tutu) g.world.tutu.populate(this, focus, rnd);         // the family on Tutu's lawn
    if (g.world.hanalani) g.world.hanalani.populate(this, focus, rnd); // Hanalani's students
    if (g.world.cats) g.world.cats.populate(this, focus, rnd);         // visitors among the cats on Lānaʻi
    if (g.world.uh) g.world.uh.populate(this, focus, rnd);             // students at UH Manoa
    this.list = this.list.filter(p => !p.dead);
  }
  add(x, z, y, mode) {
    const r = this.rnd;
    const p = { x, z, y, mode, yaw: r() * 6.28, ph: r() * 6.28, sp: mode === 'walk' ? 1.1 + r() * 0.5 : 0, skin: SKIN[Math.floor(r() * SKIN.length)], shirt: SHIRTS[Math.floor(r() * SHIRTS.length)], pants: PANTS[Math.floor(r() * PANTS.length)], t: r() * 10, scale: 0.92 + r() * 0.16 };
    const beach = mode === 'lie' || mode === 'surf', rs = r(), rp = r();
    p.hair = HAIR[Math.floor(r() * HAIR.length)]; p.long = r() < 0.42 ? 1 : 0;
    p.sleeve = rs < (beach ? 0.45 : 0.18) ? 0.0 : rs < 0.85 ? 0.36 : 1.0;
    p.pant = rp < (beach ? 0.75 : 0.45) ? 0.3 : rp < 0.75 ? 0.46 : 1.0;
    p.dirx = Math.sin(p.yaw); p.dirz = Math.cos(p.yaw);
    // outfit: beach-goers dress lighter, towns get the long sleeves and suits
    const f = r() < 0.5, w = beach ? (f ? [0, 0, 0, 0, 0.12, 0.28, 0.25, 0.35] : [0.5, 0.18, 0.32, 0, 0, 0, 0, 0]) : (f ? [0, 0, 0, 0, 0.25, 0.3, 0.2, 0.25] : [0.3, 0.27, 0.25, 0.18, 0, 0, 0, 0]);
    let u = r(), mi = 0; for (; mi < 7 && u >= w[mi]; mi++) u -= w[mi];
    p.mi = mi; if (mi === 3) p.pants = SUITS[Math.floor(r() * SUITS.length)];
    const pv = (p.ph * 1000.37) % 1, pc = (p.ph * 7919.13) % 1;   // from the person's own phase: no extra draws on the shared rng
    p.print = pv < PRINT_P[mi] ? PRINTS[Math.floor(pc * PRINTS.length)] : null;
    this.list.push(p); return p;
  }
  // Sidewalk walkers round you, wherever there is a grid of streets: like the traffic, they live in a disc that moves with
  // you. (Towns only had nine walkers each, within 350 m of the town's centre point: on most Honolulu streets the nearest
  // person was a mile off.) New ones appear well up the street you are looking along (far enough to be a dozen pixels
  // tall on this screen), or closer where you can't see them arrive: off the screen, or behind a building. The ones left
  // behind go. Fewer late at night.
  hidden(x, y, z) {   // is there a building between the camera and here?
    const B = this.g.world.buildings, c = this.g.world.camera.position;
    for (let k = 1; k <= 6; k++) { const t = 0.1 + k * 0.13; if (B.collide(c.x + (x - c.x) * t, c.z + (z - c.z) * t, 0.6, c.y + (y - c.y) * t, true)) return true; }
    return false;
  }
  streetWalkers(dt, focus) {
    const g = this.g; if ((this.swT = (this.swT || 0) - dt) > 0) return; this.swT = 0.25;
    const jump = !this.swP || Math.hypot(focus.x - this.swP[0], focus.z - this.swP[1]) > 250; this.swP = [focus.x, focus.z];   // (a fast-travel or a respawn)
    if (jump) this.arriveT = 1.5; else this.arriveT = Math.max(0, (this.arriveT || 0) - 0.25);
    const L = this.streetL || (this.streetL = []), T = g.traffic, km = (T && T.localKm) || 0, bf = (T && T.busyF) ?? 1;
    const hr = g.world.sky.hour, late = hr < 5.5 || hr > 22.5 ? 0.3 : hr < 7 || hr > 20.5 ? 0.65 : 1;
    const want = Math.min([26, 34, 44, 54][g.world.quality] ?? 34, Math.max(0, Math.round((km - 5) * 0.85 * Math.min(1, bf * 1.3) * late)));   // (km: road within ~650 m, from the traffic)
    const cam = g.world.camera, cf = cam.getWorldDirection(_p), cfx = cf.x, cfz = cf.z, cl = Math.hypot(cfx, cfz) || 1, fy = Math.atan2(cfx, cfz);
    const tf = Math.tan(cam.fov * Math.PI / 360), cosV = Math.cos(Math.min(1.45, Math.atan(tf * cam.aspect) + 0.14)), dMin = Math.min(140, Math.max(60, 1.8 * (cam.userData.vh || 800) / (2 * tf) / 16));
    // those you have left behind go; and when there are too many (night falls, you ride out of town), the ones you can't see
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i]; if (p.dead) { L.splice(i, 1); continue; }
      const dx = p.x - focus.x, dz = p.z - focus.z, d = Math.hypot(dx, dz) || 1;
      if (d > 300 || (L.length > want + 4 && (d > 150 || (dx * cfx + dz * cfz) / (d * cl) < cosV))) { p.dead = true; L.splice(i, 1); this.gone = true; }
    }
    if (L.length >= want) return;
    // arriving in town (a fresh start, a fast-travel, a respawn: the street is empty and should not be), they are simply there.
    // Only then: a jump of more than 250 m since the last look, or the first second and a half. (It also fired whenever the
    // count ran low riding through town, and put people in plain sight 30 m ahead of you — playtest, v71.)
    const fill = this.arriveT > 0 && want >= 8 && L.length < want * 0.3;
    const net = g.netAt(focus.x, focus.z); if (!net) return;
    const H = g.world.heights, B = g.world.buildings, S = g.world.sites, rnd = this.rnd;
    for (let made = 0, tries = 0; made < (fill ? 10 : 2) && tries < (fill ? 40 : 8); tries++) {
      // three in five ahead: half of those along the street you are looking down, the rest in the streets either side of it
      const ahead = rnd() < 0.6, r = ahead ? (fill ? 30 : dMin) + rnd() * 130 : 32 + rnd() * 190, a = ahead ? fy + (rnd() - 0.5) * (rnd() < 0.5 ? 0.16 : 1.3) : rnd() * 6.283;
      const x = focus.x + Math.sin(a) * r, z = focus.z + Math.cos(a) * r;
      if (net.nearest(x, z, 45, 5, _R, true, 2) < 0) continue;                           // a town street (not a freeway or highway, not a tunnel)
      const e = _R.e; if ((net.tw && net.tw[e]) || (net.ef && (net.ef[e] & 10)) || (net.structs && net.structs.elev && net.structs.elev[e])) continue;   // not a divided road, a bridge or a viaduct
      const half = (net.ew ? net.ew[e] : RW[net.ec[e]]) / 2, side = rnd() < 0.5 ? 1 : -1; let px = 0, pz = 0, h = 0, ok = false;
      for (const off of [half + 1.8, half + 2.7]) {
        px = _R.x - _R.dz * off * side; pz = _R.z + _R.dx * off * side; h = H.h(px, pz);
        if (h >= 0.4 && !B.collide(px, pz, 0.6, h + 0.5, true) && !(S && ((S.blocks && S.blocks(px, pz)) || S.collide(px, pz, 0.5, h + 0.5))) && !g.world.onPavement(px, pz, 0.3)) { ok = true; break; }
      }
      if (!ok || Math.hypot(px - focus.x, pz - focus.z) < 28) continue;
      { const dx = px - cam.position.x, dz = pz - cam.position.z, d = Math.hypot(dx, dz) || 1; if (!fill && d < dMin && (dx * cfx + dz * cfz) / (d * cl) > cosV && !this.hidden(px, h + 1, pz)) continue; }   // close by and in view: only behind a building
      const p = this.add(px, pz, h, 'walk'), dir = rnd() < 0.5 ? 1 : -1; p.dirx = _R.dx * dir; p.dirz = _R.dz * dir; p.yaw = Math.atan2(p.dirx, p.dirz); p.road = true; p.street = true;
      L.push(p); made++;
    }
  }
  update(dt, focus) {
    const g = this.g, H = g.world.heights, W = g.world.water;
    this.u.uTime.value += dt; this.t -= dt;
    if (this.t <= 0) { this.t = 1.0; this.populate(focus); }
    this.streetWalkers(dt, focus); if (this.gone) { this.gone = false; this.list = this.list.filter(p => !p.dead); }
    VAT_TIME.value += dt;
    let n = 0, nb = 0; const lim = Math.min(this.max, this.limit || this.max), cp = g.world.camera.position, V = this.vat;
    for (const L of this.lods) L.n = 0;
    if (V) for (const c of V) c.near.n = c.far.n = 0;
    // The limit is on the people in view, nearest first. It used to take the first ones in the order they were made: a phone's
    // 36 went to the Carnival's crowd, then stayed with them — a mile into town they were still the 36 "drawn", and the
    // walkers on the street beside you never were (8 within 150 m on Kapahulu Ave, none shown).
    if ((this.sortT = (this.sortT || 0) - dt) <= 0) { this.sortT = 0.5; for (const p of this.list) p.d2 = ((p.x - cp.x) ** 2 + (p.z - cp.z) ** 2) * (p.shown ? 0.8 : 1); this.list.sort((a, b) => a.d2 - b.d2); }   // (those already shown keep their places a little longer: no swapping at the edge)
    const cam = g.world.camera; cam.updateMatrixWorld(); _fr.setFromProjectionMatrix(_pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    // Who is drawn: the nearest `lim` in view; up to 12 more just out of view inside 30 m (their shadows fall into view),
    // which don't count against it; and anyone on their way out, dissolving. Nobody appears or vanishes at once in view:
    // a new person, or one who comes into the nearest `lim`, dissolves in over a third of a second; one who drops out of it
    // dissolves away. (Out of view they are simply there or not.)
    let nearN = 0, nt = 0, done = 0, nOff = 0, nOut = 0; const simLim = Math.round(lim * 2.5), fd = Math.min(1, dt * 3), shad = !!(g.world.renderer && g.world.renderer.shadowMap.enabled);
    for (const p of this.list) {
      if (done >= simLim) break; done++;
      if (p.mode === 'walk') {
        p.t -= dt; if (p.t < 0 && !p.road) { p.t = 3 + this.rnd() * 6; p.yaw += (this.rnd() - 0.5) * 2; p.dirx = Math.sin(p.yaw); p.dirz = Math.cos(p.yaw); }
        // sidewalk walkers keep following their road round bends (they used to walk straight on, off the kerb and into buildings)
        if (p.road && (p.rt = (p.rt || 0) - dt) < 0) {
          p.rt = 1.2 + this.rnd() * 0.8; const net = g.netAt(p.x, p.z);
          if (net && net.nearest(p.x, p.z, 40, 5, _R, true) >= 0) {
            const px = -_R.dz, pz = _R.dx, sd = Math.sign((p.x - _R.x) * px + (p.z - _R.z) * pz) || 1, sg = Math.sign(p.dirx * _R.dx + p.dirz * _R.dz) || 1;
            const off = p.street ? (net.ew ? net.ew[_R.e] : RW[net.ec[_R.e]]) / 2 + 1.8 : 6;   // (street walkers: their own road's kerb, not 6 m from any centre line — that is in the lane on a wide avenue)
            let dx = _R.dx * sg + (_R.x + px * off * sd - p.x) * 0.12, dz = _R.dz * sg + (_R.z + pz * off * sd - p.z) * 0.12; const l = Math.hypot(dx, dz) || 1;
            p.dirx = dx / l; p.dirz = dz / l; p.yaw = Math.atan2(p.dirx, p.dirz);
            if (p.street && _R.d > off + 7) { p.dirx = -p.dirx; p.dirz = -p.dirz; p.yaw += Math.PI; }   // walked off the end of the street: back again
          } else if (p.street) p.dead = this.gone = true;
        }
        const nx = p.x + p.dirx * p.sp * dt, nz = p.z + p.dirz * p.sp * dt, h = H.h(nx, nz);
        let prop = g.world.sites && g.world.sites.collide(nx, nz, 0.3, p.y + 0.5);          // the mission sets' tables, trucks and stands
        if (!prop && (p.bt = (p.bt || 0) - dt) < 0) {   // and the town's walls
          p.bt = 0.4; const B = g.world.buildings;
          if (B.collide(p.x, p.z, 0.2, p.y + 0.5, true)) {   // already inside (a wall that streamed in round them): step back out to the kerb
            const net = p.road && g.netAt(p.x, p.z); let out = false;
            if (net && net.nearest(p.x, p.z, 40, 5, _R, true) >= 0) for (const off of [-4.5, 4.5, -2.5, 2.5]) { const qx = _R.x - _R.dz * off, qz = _R.z + _R.dx * off; if (!B.collide(qx, qz, 0.4, p.y + 0.5, true)) { p.x = qx; p.z = qz; p.y = H.h(qx, qz, false); out = true; break; } }
            if (!out) p.dead = true;   // nowhere sensible to put them: they go home
            prop = true;
          } else prop = B.collide(nx + p.dirx * 0.7, nz + p.dirz * 0.7, 0.35, p.y + 0.5);
        }
        if (h < 0.45 || h > p.y + 1.5 || prop || (p.road && !p.street && p.t < -20) || (p.bound && !p.bound(nx, nz))) { p.dirx = -p.dirx; p.dirz = -p.dirz; p.yaw += Math.PI; p.t = 2; }
        else { p.x = nx; p.z = nz; p.y = h; }
      }
      // flee from player vehicle
      if (g.player) { const dx = p.x - g.player.pos.x, dz = p.z - g.player.pos.z; const d = Math.hypot(dx, dz); if (d < 4 && Math.abs(g.player.pos.y - p.y) < 3 && p.mode !== 'surf') { p.x += dx / d * 5 * dt; p.z += dz / d * 5 * dt; } }
      let y = p.y, rx = 0;
      if (p.mode === 'lie') { rx = -Math.PI / 2; y = p.y + 0.15; }
      if (p.mode === 'surf') { y = W.height(p.x, p.z) - 0.55; }
      _sp2.center.set(p.x, y + 1, p.z); const inV = _fr.intersectsSphere(_sp2), close = (p.x - cp.x) ** 2 + (p.z - cp.z) ** 2 <= 900;
      let fa = 1;
      if (inV) {
        if (n < lim) { p.fade = Math.min(1, (p.fade ?? 0) + fd); p.shown = true; n++; }
        else { p.shown = false; p.fade = Math.max(0, (p.fade ?? 0) - fd); if (p.fade <= 0 || nOut >= 24) continue; nOut++; }
        fa = p.fade;
      } else {
        p.fade = 1; p.shown = false;                                   // (unseen: whatever happens out of view, happens)
        if (!close || !shad || nOff >= 12) continue; nOff++;           // within 30 m: drawn anyway, for the shadow
      }
      _e.set(rx, p.yaw, 0, 'YXZ'); _q.setFromEuler(_e); _p.set(p.x, y, p.z); _s.setScalar(p.scale);
      if (V) {
        const c = V[p.mi || 0], near = nearN < 12 && (p.x - cp.x) ** 2 + (p.z - cp.z) ** 2 + (y - cp.y) ** 2 < 26 * 26 && c.near.n < c.near.cap;
        const L = near ? c.near : c.far; if (L.n >= L.cap) continue; const k = L.n++; if (near) nearN++;
        _m.compose(_p, _q, _s); L.mesh.setMatrixAt(k, _m);
        const v = clipVec(c.m, p.mode === 'walk' ? 'walk' : p.mode === 'wave' ? 'cheer' : 'idle', p.ph, p.mode === 'walk' ? p.sp / 1.25 : 1);
        L.A.aClip.setXYZW(k, v[0], v[1], v[2], v[3]); L.A.aShirt.setXYZ(k, p.shirt.r, p.shirt.g, p.shirt.b); L.A.aPants.setXYZ(k, p.pants.r, p.pants.g, p.pants.b);
        L.A.aSkin.setXYZ(k, p.skin.r, p.skin.g, p.skin.b); const hc = p.hair || HAIR[0]; L.A.aHair.setXYZ(k, hc.r, hc.g, hc.b);
        if (p.print) L.A.aPrint.setXYZW(k, p.print.r, p.print.g, p.print.b, 0.085); else L.A.aPrint.setW(k, 0);
        L.A.aFade.setX(k, fa);
        if (p.mode === 'surf' && nb < 80) { _p.set(p.x, y + 0.5, p.z); _s.setScalar(1); _m.compose(_p, _q, _s); this.boards.setMatrixAt(nb, _m); this.boards.setColorAt(nb, p.shirt); nb++; }
        if (p.mode === 'lie' && nt < 40) {
          _e.set(0, p.yaw, 0); _q.setFromEuler(_e); _p.set(p.x - Math.sin(p.yaw) * 0.82, p.y + 0.03, p.z - Math.cos(p.yaw) * 0.82); _s.setScalar(1);
          _m.compose(_p, _q, _s); this.towels.setMatrixAt(nt, _m); this.towels.setColorAt(nt, TOWELS[(p.ph * 100 | 0) % TOWELS.length]); nt++;
        }
        continue;
      }
      const near = (p.x - cp.x) ** 2 + (p.z - cp.z) ** 2 + (y - cp.y) ** 2 < 26 * 26 && this.lods[0].n < this.lods[0].cap, L = this.lods[near ? 0 : 1]; if (L.n >= L.cap) continue; const k = L.n++;
      _m.compose(_p, _q, _s); L.mesh.setMatrixAt(k, _m); L.mesh.setColorAt(k, p.shirt);
      L.aSkin.setXYZ(k, p.skin.r, p.skin.g, p.skin.b); L.aPants.setXYZ(k, p.pants.r, p.pants.g, p.pants.b);
      L.aAnim.setXYZW(k, p.ph, p.mode === 'walk' ? 1 : p.mode === 'wave' ? -1 : 0, p.sleeve ?? 0.36, p.pant ?? 0.3);
      const hc = p.hair || HAIR[0]; L.aHair.setXYZW(k, hc.r, hc.g, hc.b, p.long || 0);
      if (p.mode === 'surf' && nb < 80) { _p.set(p.x, y + 0.5, p.z); _s.setScalar(1); _m.compose(_p, _q, _s); this.boards.setMatrixAt(nb, _m); this.boards.setColorAt(nb, p.shirt); nb++; }
    }
    _s.setScalar(1);
    this.boards.count = nb; this.towels.count = nt; this.towels.instanceMatrix.needsUpdate = true; if (this.towels.instanceColor) this.towels.instanceColor.needsUpdate = true;
    for (const L of this.lods) {
      L.mesh.count = L.n; L.mesh.instanceMatrix.needsUpdate = true; if (L.mesh.instanceColor) L.mesh.instanceColor.needsUpdate = true;
      L.aSkin.needsUpdate = L.aPants.needsUpdate = L.aAnim.needsUpdate = L.aHair.needsUpdate = true;
    }
    if (V) for (const c of V) for (const L of [c.near, c.far]) {
      L.mesh.count = L.n; L.mesh.visible = L.n > 0; if (!L.n) continue;
      L.mesh.instanceMatrix.needsUpdate = true; for (const k in L.A) { L.A[k].needsUpdate = true; L.A[k].clearUpdateRanges(); L.A[k].addUpdateRange(0, L.n * L.A[k].itemSize); }
    }
    this.boards.instanceMatrix.needsUpdate = true; if (this.boards.instanceColor) this.boards.instanceColor.needsUpdate = true;
  }
}

// ---------- Wildlife & ambient craft ----------
// koholā waters (winter): the ʻAuʻau Channel, Kona and Kohala, south and north shores of Oʻahu, Penguin Bank, Kauaʻi's north
// shore and west side, Mākena; naiʻa (spinners) rest in bays by day: Waiʻanae, Kona, Kealakekua, Mānele, Nāpali, Lahaina,
// Mākena, Maunalua, Kahe Point
const WHALE_AREAS = [[20.86, -156.74, 22000], [19.75, -156.10, 15000], [21.25, -157.95, 12000], [21.95, -159.30, 12000], [20.75, -156.55, 9000],
  [21.235, -157.80, 9000], [21.66, -158.10, 10000], [21.00, -157.40, 16000], [20.05, -155.92, 14000], [22.24, -159.45, 11000], [20.62, -156.46, 7000]];
const DOLPHIN_AREAS = [[21.43, -158.21, 6000], [19.60, -156.0, 8000], [20.74, -156.90, 4000], [21.90, -159.62, 5000],
  [19.475, -155.93, 3500], [22.15, -159.66, 6000], [20.87, -156.69, 4500], [20.62, -156.45, 4000], [21.265, -157.73, 4000], [21.355, -158.135, 3500]];
const TURTLE_BEACHES = [[21.6195, -158.0855], [19.1360, -155.5050], [21.8735, -159.4545], [20.9353, -156.3577], [21.2740, -157.8280]];
const RIDE_SLOTS = [[-1.1, 6.6], [1.2, 6.1], [0.1, 9.2], [-2.7, 3.6], [2.8, 4.1], [-3.4, 0.8], [3.5, -0.6], [-0.9, 11.8]];
export class Wildlife {
  constructor(game) {
    this.g = game; this.group = new THREE.Group(); this.whales = []; this.pods = []; this.turtles = []; this.craft = [];
    this.wa = WHALE_AREAS.map(([la, lo, r]) => [...lonLatToWorld(lo, la), r]);
    this.da = DOLPHIN_AREAS.map(([la, lo, r]) => [...lonLatToWorld(lo, la), r]);
    this.tb = TURTLE_BEACHES.map(([la, lo]) => lonLatToWorld(lo, la));
    this.rnd = mulberry(3); this.t = 0; this.forced = null;
  }
  inArea(areas, x, z, pad = 0) { return areas.find(([ax, az, r]) => Math.hypot(ax - x, az - z) < r + pad); }
  waterSpot(cx, cz, rmin, rmax, minDepth, dir = null, spread = 1.6, maxDepth = 1e9) {
    const H = this.g.world.heights;
    for (let i = 0; i < 30; i++) { const a = dir !== null && i < 20 ? Math.PI / 2 - dir + (this.rnd() - 0.5) * spread : this.rnd() * 6.283, r = rmin + this.rnd() * (rmax - rmin); const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; const dp = H.raw(x, z, false); if (dp < -minDepth && dp > -maxDepth && H.land(x, z) !== 1) return [x, z]; }
    return null;
  }
  forceArea(x, z, r, animal) { this.forced = { x, z, r, animal }; }
  // Sea life that is left behind is kept for the next of its kind (they come up ahead of you more often now, and sculpting
  // a pod of eight dolphins takes long enough to drop a frame).
  put(k, o) { this.group.remove(o); const F = this.free || (this.free = { w: [], d: [], t: [] }); if (F[k].length < { w: 3, d: 24, t: 6 }[k]) F[k].push(o); else disposeDeep(o); }
  get(k, make) { const F = this.free, o = F && F[k].length ? F[k].pop() : make(); this.group.add(o); return o; }
  update(dt, focus) {
    const g = this.g, W = g.world.water, H = g.world.heights;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 1.5;
      // Sea life comes up where you are looking, and what you have left behind makes room for more ahead. (Whales, pods
      // and honu were placed once and then stayed where they were: a boat under way had its five whales astern within a
      // minute, and nothing new came up ahead until they were two miles back. Upright on a phone you see a 38° slice.)
      const cf = g.world.camera.getWorldDirection(this._cf || (this._cf = new THREE.Vector3())), look = Math.atan2(cf.x, cf.z), cl = Math.hypot(cf.x, cf.z) || 1;
      const astern = (x, z, far) => { const dx = x - focus.x, dz = z - focus.z, d = Math.hypot(dx, dz); return d > far && (dx * cf.x + dz * cf.z) / (d * cl) < 0.1; };
      const wa = this.inArea(this.wa, focus.x, focus.z, 3000) || (this.forced && this.forced.animal === 'whale' ? [this.forced.x, this.forced.z, this.forced.r] : null);
      const forcedW = this.forced && this.forced.animal === 'whale', season = g.world.sky.whaleSeason !== false;
      // in season they are in all the islands' waters, not only the named grounds: there, five; elsewhere a pair now and then
      const capW = forcedW ? 5 : !season || this.forced ? (wa && season ? 5 : 0) : wa ? 5 : 2;
      if (!this.forced && capW && this.whales.length >= capW) { const k = this.whales.findIndex(w => w.st !== 'breach' && astern(w.x, w.z, 1300)); if (k >= 0) { const w = this.whales[k]; this.put('w', w.o); this.whales.splice(k, 1); } }
      if (this.whales.length < capW && (wa || this.rnd() < 0.2)) {   // out of season, only a job's own whales
        const near = this.whales.filter(w => Math.hypot(w.x - focus.x, w.z - focus.z) < 600).length >= 2;   // the first two come up close ahead and cross your path; the rest further out
        const s = forcedW ? this.waterSpot(this.forced.x, this.forced.z, 450, 2000, 22)
          : this.waterSpot(focus.x, focus.z, near ? 350 : 160, near ? 1000 : 450, wa ? 15 : 30, look, near ? 1.1 : 0.9);
        // (their heading: across what you are looking at, so they stay in the picture instead of swimming out of it)
        if (s) { const o = this.get('w', makeWhale); o.scale.setScalar(0.95 + this.rnd() * 0.25); this.whales.push({ o, x: s[0], z: s[1], yaw: !forcedW ? look + (this.rnd() < 0.5 ? -1 : 1) * (1.15 + this.rnd() * 0.5) : this.rnd() * 6.28, st: 'surface', t: 8 + this.rnd() * 10, y: forcedW ? -1 : -9, blowT: forcedW ? 2 : 4, pitch: 0, roll: 0, spotted: false, calf: this.rnd() < 0.3 }); }
      }
      const da = this.inArea(this.da, focus.x, focus.z, 2000) || (this.forced && this.forced.animal === 'dolphin' ? [this.forced.x, this.forced.z, this.forced.r] : null);
      // spinners rest in bays all round the islands: in their named waters three or four pods, elsewhere one now and then
      const fd = this.forced && this.forced.animal === 'dolphin';
      const podCap = fd || da ? (g.world.quality === 0 ? 3 : 4) : this.forced ? 0 : 1;   // (a dolphin is one draw: a phone had two pods, now three)
      if (!this.forced && this.pods.length >= podCap) { const k = this.pods.findIndex(q => q.st === 'roam' && astern(q.x, q.z, 1000)); if (k >= 0) { for (const m of this.pods[k].list) { this.put('d', m.o); } this.pods.splice(k, 1); } }
      this.podT = Math.max(0, (this.podT || 0) - 1.5);
      if (podCap && this.pods.filter(q => !q.spotted).length < podCap && this.pods.length < podCap + 1 && (da || fd || (!this.podT && this.rnd() < 0.12))) {
        const c = fd ? [this.forced.x, this.forced.z] : [focus.x, focus.z];
        const s = fd ? this.waterSpot(c[0], c[1], 250, 1500, 10) : this.waterSpot(c[0], c[1], 150, 600, 8, look, 1.4);
        if (s) {
          // (a pod found ahead sets off to cross in front of you, 120–350 m out, instead of in any direction)
          const ca = 120 + this.rnd() * 230, cs = (this.rnd() - 0.5) * 300, tx = focus.x + cf.x / cl * ca + cf.z / cl * cs, tz = focus.z + cf.z / cl * ca - cf.x / cl * cs;
          const pod = { x: s[0], z: s[1], yaw: fd ? this.rnd() * 6.28 : Math.atan2(tx - s[0], tz - s[1]), list: [], spotted: false, st: 'roam', cool: 0, rideT: 0, slowT: 0 };
          for (let i = 0; i < 8; i++) { const o = this.get('d', makeDolphin); o.rotation.set(0, 0, 0); const ox = (this.rnd() - 0.5) * 14, oz = (this.rnd() - 0.5) * 18; pod.list.push({ o, ox, oz, ph: this.rnd() * 6.28, sp: 0.9 + this.rnd() * 0.4, px: s[0] + ox, pz: s[1] + oz, y: -1, vy: 0, leap: 0, leapT: 3 + this.rnd() * 12, spin: 0, spinV: 0 }); }
          this.pods.push(pod);
          if (!da && !fd) this.podT = 150 + this.rnd() * 150;   // (out of their bays a pod is a now-and-then thing: one came up every few seconds)
        }
      }
      if (!this.turtles.length) for (const [tx, tz] of this.tb) if (Math.hypot(tx - focus.x, tz - focus.z) < 1500) {
        for (let i = 0; i < 4; i++) { for (let k = 0; k < 20; k++) { const x = tx + (this.rnd() - 0.5) * 140, z = tz + (this.rnd() - 0.5) * 140, h = H.h(x, z); if (h > 0.5 && h < 2.5) { const o = makeTurtle(); o.position.set(x, h, z); o.rotation.y = this.rnd() * 6; this.group.add(o); this.turtles.push(o); break; } } }
      }
      if (this.turtles.length && !this.tb.some(([tx, tz]) => Math.hypot(tx - focus.x, tz - focus.z) < 2200)) { for (const o of this.turtles) { this.group.remove(o); disposeDeep(o); } this.turtles = []; }
      // honu out on the reef flats: wherever you're near shallow water (1.5–9 m), a few swimming and coming up to breathe
      this.swim = this.swim || [];
      const afloat = g.player.kind === 'boat' || (g.player.kind === 'heli' && g.player.pos.y < 160), capH = afloat ? 8 : 4;   // (was five from a boat, two from the shore)
      if (this.swim.length >= capH) { const k = this.swim.findIndex(t => astern(t.x, t.z, 200)); if (k >= 0) { const t = this.swim[k]; this.put('t', t.o); this.swim.splice(k, 1); } }
      if (this.swim.length < capH) {
        const s2 = this.waterSpot(focus.x, focus.z, 25, 170, 1.5, look, 1.3, 9);
        if (s2) { const o = this.get('t', makeTurtle); o.scale.setScalar(0.9 + this.rnd() * 0.35); this.swim.push({ o, x: s2[0], z: s2[1], yaw: this.rnd() * 6.28, ph: this.rnd() * 6.28, up: 0 }); }
      }
      // (sailboats, catamarans and tour helicopters round you: Ambient, with the rest of the near-you traffic)
    }
    for (let i = (this.swim || []).length - 1; i >= 0; i--) {
      const t = this.swim[i], d = Math.hypot(t.x - focus.x, t.z - focus.z);
      if (d > 600) { this.put('t', t.o); this.swim.splice(i, 1); continue; }
      t.ph += dt * 0.35; t.x += Math.sin(t.yaw) * 0.45 * dt; t.z += Math.cos(t.yaw) * 0.45 * dt; t.yaw += Math.sin(t.ph * 0.7) * 0.15 * dt;
      const dep = H.raw(t.x, t.z, false); if (dep > -1.2 || dep < -10) t.yaw += dt * 0.9;   // stay over the reef, off the sand
      t.up = Math.max(0, Math.sin(t.ph));   // up for a breath, then back down along the reef
      const y = -1.6 + t.up * t.up * 1.52;   // (at the top of a breath the head and the top of the shell break the surface)
      t.o.position.set(t.x, Math.max(y, dep + 0.4), t.z); t.o.rotation.set(-0.25 * Math.cos(t.ph), t.yaw, 0, 'YXZ');
      if (t.up > 0.97 && Math.random() < dt * 2) g.fx.emit('spray', t.x, 0.15, t.z, 0, 0.6, 0, 1, 0.3);
      if (d < 110 && t.up > 0.85) this.saw('honu', t.x, t.z);
    }
    // whales
    for (let i = this.whales.length - 1; i >= 0; i--) {
      const w = this.whales[i]; w.t -= dt;
      const d = Math.hypot(w.x - focus.x, w.z - focus.z);
      if (d > (this.forced && this.forced.animal === 'whale' ? 6000 : 3200)) { this.put('w', w.o); this.whales.splice(i, 1); continue; }
      const sp = w.st === 'dive' ? 1.5 : 2.2; w.x += Math.sin(w.yaw) * sp * dt; w.z += Math.cos(w.yaw) * sp * dt; w.yaw += Math.sin(performance.now() * 0.0001 + i) * 0.02 * dt;
      if (H.raw(w.x + Math.sin(w.yaw) * 60, w.z + Math.cos(w.yaw) * 60, false) > -12) w.yaw += dt * 0.8;
      let ty = -1.2, tp = 0, tail = 0;
      if (w.st === 'surface') { const sw = performance.now() * 0.0012 + i; ty = -0.82 + Math.sin(sw) * 0.28; tp = Math.cos(sw) * 0.07; w.blowT -= dt; if (w.blowT < 0) { w.blowT = 4 + this.rnd() * 5; g.fx.emit('spout', w.x + Math.sin(w.yaw) * 4, 1.6, w.z + Math.cos(w.yaw) * 4, 0, 10, 0, 18, 1.3); if (d < 1500) g.audio.blow(w.x, w.z); } if (w.t < 0) { w.st = this.rnd() < (d < 600 ? 0.6 : d < 1200 ? 0.45 : 0.25) ? 'breach' : 'dive'; w.t = w.st === 'breach' ? 3.2 : 22 + this.rnd() * 15; w.vy = 13; } }
      else if (w.st === 'dive') { const k = Math.min(1, (25 - w.t) / 4); ty = -1.2 - k * 14; tp = k < 0.6 ? 0.5 * Math.sin(k / 0.6 * Math.PI) : 0; tail = k < 0.7 ? Math.min(1, k * 2) * 1.2 : 0; if (w.t < 0) { w.st = 'surface'; w.t = 10 + this.rnd() * 10; } }
      else if (w.st === 'breach') { w.vy -= 9.8 * dt; w.y += w.vy * dt; ty = w.y; tp = -1.1 + (3.2 - w.t) * 0.55; if (w.y < -2 && w.vy < 0) { g.fx.emit('splash', w.x, 0.5, w.z, 0, 12, 0, 60, 6); if (d < 2500) g.audio.splash(1); w.st = 'surface'; w.t = 12; w.y = -1.2; } }
      if (w.st !== 'breach') w.y = damp(w.y, ty, 1.2, dt);
      w.pitch = damp(w.pitch, tp, 2, dt);
      w.o.position.set(w.x, w.y + W.height(w.x, w.z) * 0.5, w.z); w.o.rotation.set(-w.pitch, w.yaw, 0, 'YXZ');
      if (d < (w.st === 'breach' ? 1300 : 750) && (w.st === 'breach' || w.y > -1.3)) this.saw(w.st === 'breach' ? 'breach' : 'whale', w.x, w.z);
      w.o.userData.tail.rotation.x = damp(w.o.userData.tail.rotation.x, tail, 3, dt) + Math.sin(performance.now() * 0.002 + i) * 0.08;
    }
    // dolphins: a pod cruising along. Near a boat that's under way they come over and ride the bow wave,
    // spinners leaping and turning over beside you, until you stop, floor it or they get bored — and then they're a treat
    // again, not company: one pod at a time, five to eight minutes before the next one comes over, and a pod that has
    // ridden with you swims off and doesn't come back. (Pod after pod joined as the last one left, and a second system
    // brought four more: a boat had dolphins at the bow 86% of the time off Waiʻanae, 73% anywhere deep; playtest, v75.)
    const P = g.player, boatSp = P.kind === 'boat' ? Math.abs(P.speed) : 0, bfx = Math.sin(P.yaw), bfz = Math.cos(P.yaw);
    const now = performance.now() * 0.001;
    this.bowCool = Math.max(0, (this.bowCool || 0) - dt);
    for (let i = this.pods.length - 1; i >= 0; i--) {
      const p = this.pods[i]; const d = Math.hypot(p.x - focus.x, p.z - focus.z);
      const back = p.left && (p.x - focus.x) * bfx + (p.z - focus.z) * bfz < 0;
      if (d > (p.spotted && p.st !== 'ride' ? 1500 : this.forced && this.forced.animal === 'dolphin' ? 4500 : back ? 600 : 3000)) { for (const m of p.list) { this.put('d', m.o); } this.pods.splice(i, 1); continue; }
      p.cool = Math.max(0, (p.cool || 0) - dt);
      let vx, vz;
      if (p.st === 'ride' && Math.hypot(focus.x + bfx * 5 - p.x, focus.z + bfz * 5 - p.z) > 150) { p.st = 'roam'; p.cool = 90; }   // you jumped away (fast travel, a reset): they stay put
      if (p.st === 'ride') {   // just off the bow, matching the boat
        p.x = focus.x + bfx * 5; p.z = focus.z + bfz * 5; p.yaw = P.yaw; vx = bfx * boatSp; vz = bfz * boatSp; p.rideT -= dt;
        p.slowT = boatSp < 3 ? p.slowT + dt : 0;
        if (p.rideT < 0 || p.slowT > 4 || boatSp > 46 || P.kind !== 'boat') { p.st = 'roam'; p.cool = 1e9; p.left = true; this.bowCool = 300 + this.rnd() * 180; p.yaw = P.yaw + (this.rnd() < 0.5 ? -1 : 1) * (0.9 + this.rnd() * 0.5); }
      } else if (p.st === 'join') {   // racing over to the boat
        const tx = focus.x + bfx * 9, tz = focus.z + bfz * 9, dx = tx - p.x, dz = tz - p.z, dl = Math.hypot(dx, dz) || 1, v = Math.min(42, boatSp + 10);
        p.yaw = Math.atan2(dx, dz); vx = dx / dl * v; vz = dz / dl * v; const st = Math.min(dl, v * dt); p.x += dx / dl * st; p.z += dz / dl * st;
        if (dl < 16) { p.st = 'ride'; p.slowT = 0; if (d < 300) this.saw('bow'); if (!g.save.bowRide) { g.save.bowRide = true; g.addCash(75, 'Dolphin escort'); } }
        else if (boatSp < 2 || dl > 1100 || P.kind !== 'boat') { p.st = 'roam'; p.cool = 1e9; p.left = true; this.bowCool = Math.max(this.bowCool, 120); }
      } else {
        const pv = p.left ? 12 : 7; vx = Math.sin(p.yaw) * pv; vz = Math.cos(p.yaw) * pv; p.x += vx * dt; p.z += vz * dt;   // (a pod that has ridden with you heads off)
        if (H.raw(p.x + Math.sin(p.yaw) * 80, p.z + Math.cos(p.yaw) * 80, false) > -8) p.yaw += dt * 1.2;
        if (boatSp > 3 && boatSp < 40 && d < 650 && !p.cool && !this.bowCool && !this.pods.some(q => q !== p && q.st !== 'roam')) { p.st = 'join'; p.rideT = 35 + this.rnd() * 25; }
      }
      if (d < 380) this.saw('dolphin', p.x, p.z);
      const ride = p.st === 'ride', sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
      for (let j = 0; j < p.list.length; j++) {
        const m = p.list[j];
        // where this one wants to be: its place in the pod, or (riding) a slot round the bow — clear of the hull
        let lat = m.ox, lon = m.oz, cx = p.x, cz = p.z;
        if (ride) { const S = RIDE_SLOTS[j % RIDE_SLOTS.length]; lat = S[0] + Math.sin(now * 0.7 + m.ph) * 0.5; lon = S[1] + Math.sin(now * 0.5 + m.ph * 2) * 0.9; cx = focus.x; cz = focus.z; }
        const tx = cx + sy * lon + cy * lat, tz = cz + cy * lon - sy * lat;
        m.px = damp(m.px + vx * dt, tx, 4, dt); m.pz = damp(m.pz + vz * dt, tz, 4, dt);
        const x = m.px, z = m.pz;
        m.leapT -= dt;
        if (m.leap > 0) {   // a spinner's leap: up and out, turning over and over, then the splash
          m.leap -= dt; m.vy -= 9.8 * dt; m.y += m.vy * dt; m.spin += m.spinV * dt;
          if ((m.y < -0.4 && m.vy < 0) || m.leap <= 0) { m.leap = 0; m.spin = 0; g.fx.emit('splash', x, 0.3, z, 0, 5, 0, 16, 1.2); if (d < 160) g.audio.splash(0.22); }
          m.o.position.set(x, m.y, z); m.o.rotation.set(-Math.atan2(m.vy, 9) * 0.8, p.yaw, m.spin, 'YXZ');
          continue;
        }
        if (m.leapT < 0) {
          m.leapT = (ride ? 3 : 7) + this.rnd() * (ride ? 7 : 16);
          if (d < 900) { m.leap = 3; m.y = -0.3; m.vy = 6.5 + this.rnd() * 2; m.spin = 0; m.spinV = (this.rnd() < 0.5 ? -1 : 1) * (2 + Math.floor(this.rnd() * 3)) * 6.283 / (2 * m.vy / 9.8); g.fx.emit('spray', x, 0.2, z, 0, 3, 0, 4, 0.6); continue; }
        }
        const ph = now * (ride ? 3.4 : 2.4) * m.sp + m.ph, s = Math.sin(ph);
        m.y = s * 1.6 - 0.7;
        m.o.position.set(x, m.y, z); m.o.rotation.set(-Math.cos(ph) * 0.9, p.yaw, 0, 'YXZ');
        if (m.y > 0.3 && Math.cos(ph) < -0.95 && Math.random() < 0.5) g.fx.emit('spray', x, 0.2, z, 0, 2, 0, 2, 0.6);
      }
    }
    // craft
    for (let i = this.craft.length - 1; i >= 0; i--) {
      const c = this.craft[i]; const d = Math.hypot(c.x - focus.x, c.z - focus.z);
      if (d > 6500) { this.group.remove(c.o); disposeDeep(c.o); this.craft.splice(i, 1); continue; }
      c.x += Math.sin(c.yaw) * c.v * dt; c.z += Math.cos(c.yaw) * c.v * dt;
      if (c.type === 'boat') {
        if (H.raw(c.x + Math.sin(c.yaw) * 120, c.z + Math.cos(c.yaw) * 120, false) > -6) c.yaw += dt * 0.6;
        c.o.position.set(c.x, W.height(c.x, c.z), c.z); c.o.rotation.set(0, c.yaw, Math.sin(performance.now() * 0.001 + i) * 0.05);
        if (Math.random() < dt * 8) g.fx.emit('wake', c.x - Math.sin(c.yaw) * 6, 0.08, c.z - Math.cos(c.yaw) * 6, 0, 0, 0, 1, 0.5);
      } else {
        const gy = Math.max(H.h(c.x + Math.sin(c.yaw) * 300, c.z + Math.cos(c.yaw) * 300, false), 0);
        c.y = damp(c.y, Math.max(c.y, gy + 180), 0.5, dt);
        c.o.position.set(c.x, c.y, c.z); c.o.rotation.set(0, c.yaw, 0); const u = c.o.userData; u.rotor.rotation.y += dt * 28; u.tail.rotation.x += dt * 50; u.body.rotation.x = 0.12;
      }
    }
  }
  clearForced() { this.forced = null; }
  // the first sighting of each, once a session: a call-out, and the very first time ever a small reward
  // which way to look, from the camera: ahead, on your left/right, behind you
  sideOf(x, z) {
    const cam = this.g.world.camera, f = cam.getWorldDirection(this._v || (this._v = new THREE.Vector3()));
    const dx = x - cam.position.x, dz = z - cam.position.z, L = Math.hypot(dx, dz) || 1, fl = Math.hypot(f.x, f.z) || 1;
    const c = (dx * f.x + dz * f.z) / (L * fl), s = (dx * f.z - dz * f.x) / (L * fl);
    return c > 0.72 ? 'ahead' : c < -0.6 ? 'behind you' : s > 0 ? 'on your left' : 'on your right';
  }
  saw(kind, x, z) {
    const g = this.g;
    if (g.menu > 0) return;   // (behind a pause the call-out waits: it comes when play does)
    // only from the boat, at the boat's own speed (v87): from the helicopter they're specks a few hundred metres down,
    // from the bike they're out past the reef, and in time-lapse (×3–×8) they're gone before you could find them. One
    // you couldn't see isn't used up — the call-out, and the first sighting's cash, wait for one you can
    if (g.player.kind !== 'boat' || (g.timelapse || 1) > 1) return;
    this.seen = this.seen || new Set(); if (this.seen.has(kind)) return; this.seen.add(kind);
    const side = x === undefined ? '' : ' ' + this.sideOf(x, z);
    const T = { whale: `Kohola! A humpback whale${side}${g.world.sky.whaleSeason ? ' — it\u2019s whale season' : ''}`, breach: `Kohola! A humpback just breached${side}`, dolphin: `Naiʻa! Spinner dolphins${side}`,
      bow: 'Naiʻa riding your bow wave! Keep her steady and they\u2019ll stay', honu: `Honu! A green sea turtle${side}, up for a breath` };
    g.ui.toast(T[kind] || kind);
    const S = g.save.sea || (g.save.sea = {}); const k = kind === 'breach' ? 'whale' : kind === 'bow' ? 'dolphin' : kind;
    if (!S[k]) { S[k] = 1; g.addCash(50, { whale: 'First whale', dolphin: 'First dolphins', honu: 'First sea turtle' }[k]); g.persist(); }
  }
}
