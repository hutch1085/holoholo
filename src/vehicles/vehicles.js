// Arcade vehicle physics on the real heightfield / coastline / buildings.
import * as THREE from 'three';
import { clamp, damp, angDiff } from '../core.js';
import { makeBike, makeHeli, makeBoat } from './models.js';
import { RW } from '../world/roads.js';
import { waterLevel } from '../world/structures.js';
import { shadowize } from '../world/shadows.js';

const GRAV = 15;
// every ride's stats sit on top of these, so a stat one kind of ride doesn't list still has its plain value (the
// bike and boat rides list no photo or winch stat: photo jobs and boat rescues on them read undefined — NaN — and
// never counted a photo or pulled anyone aboard)
const NO_RIDE = { speed: 1, accel: 1, grip: 1, handle: 1, off: 0.58, smooth: 1, steady: 1, winch: 1, floats: 0, photo: 1, swell: 1, comfort: 1 };
const tmp = new THREE.Vector3();

class Vehicle {
  constructor(game) {
    this.g = game; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.speed = 0;
    this.boost = 1; this.boosting = false; this.crashT = 0; this.alt = 0; this.cruise = 0; this.open = false; this.openT = 0;
    this.safe = { x: 0, z: 0, yaw: 0, t: 0 }; this.impact = 0; this.contactT = 0;
  }
  get fx() { return Math.sin(this.yaw); }
  get fz() { return Math.cos(this.yaw); }
  kmh() { return Math.abs(this.hspeed ? this.hspeed() : this.speed) * 3.6; }
  up(k) { const u = this.g.upgrades[this.kind] || {}; return u[k] || 0; }
  // the Garage ride's feel (garage.js stats; 1 = Bo's own)
  get R() { return this.ride || NO_RIDE; }
  // v77, boost: faster, harder and a little longer (a full tank 5 → 6¼ s), and the speed it built doesn't vanish the
  // moment it runs out — the ride coasts down over a few seconds (coastT) instead of hitting a wall at 3–4 g. A full tank
  // from flat out on the bike was worth 56 m of road; now 180. (Playtest: "make things go even faster".)
  boostTick(dt, want) {
    const cap = 1 + this.up('boost') * 0.3;
    this.boosting = want && this.boost > 0.02;
    if (this.boosting) this.boost -= dt * 0.16 / cap; else this.boost = Math.min(1, this.boost + dt * 0.075);
    this.coastT = this.boosting ? 3 : Math.max(0, (this.coastT || 0) - dt);
  }
  // helicopter high cruise: well above the terrain with clear air ahead, a long overland leg can cruise (and time-lapse) too
  checkHigh(dt) {
    this.highT = (this.highT || 0) - dt;
    if (this.highT > 0) return this.high;
    this.highT = 0.4;
    const H = this.g.world.heights, x = this.pos.x, z = this.pos.z, y = this.pos.y, clear = this.cruise > 0.05 ? 160 : 220;
    let ok = y - Math.max(0, H.raw(x, z, false)) > clear;
    const L = Math.max(2400, this.hspeed() * 20);
    for (let d = 300; ok && d <= L; d += 300) if (y - Math.max(0, H.raw(x + this.fx * d, z + this.fz * d, false)) < clear) ok = false;
    this.high = ok; return ok;
  }
  checkOpen(dt) { // open ocean check for cruise (cheap ring test, every 0.4 s)
    this.openT -= dt;
    if (this.openT > 0) return this.open;
    this.openT = 0.4;
    const H = this.g.world.heights; let ok = H.raw(this.pos.x, this.pos.z, false) < -10;
    for (let i = 0; ok && i < 10; i++) { const a = i / 10 * Math.PI * 2; if (H.raw(this.pos.x + Math.cos(a) * 1600, this.pos.z + Math.sin(a) * 1600, false) > -6) ok = false; }
    // look ahead along velocity for approaching land
    const sp = this.hspeed ? this.hspeed() : this.speed;
    for (let d = 1800; ok && d <= Math.max(1800, sp * 9); d += 900) if (H.raw(this.pos.x + this.fx * d, this.pos.z + this.fz * d, false) > -6) ok = false;
    this.open = ok; return ok;
  }
  setSafe() { this.safe.x = this.pos.x; this.safe.z = this.pos.z; this.safe.yaw = this.yaw; }
}

export class Bike extends Vehicle {
  constructor(game, paint, shirt, ride) {
    super(game); this.kind = 'bike'; this.ride = ride ? { ...NO_RIDE, ...ride.stats } : null; this.rideId = ride ? ride.id : 'street'; this.obj = shadowize(makeBike(paint, shirt, this.rideId));
    this.vy = 0; this.air = false; this.airT = 0; this.lean = 0; this.pitch = 0; this.wheelie = 0; this.rpm = 0; this.gear = 1; this.onRoad = false;
    this.road = {}; this.roadName = ''; this.tumble = new THREE.Vector3(); this.surface = 0; this.gInfo = { type: 0, s: null }; this.inTunnel = false; this.sDir = { x: 0, z: 1, e: -1 };
  }
  place(x, z, yaw, yHint = null) {
    const gi = this.gInfo; this.pos.set(x, this.g.groundAt(x, z, yHint, gi), z); this.inTunnel = gi.type === 2; this.yaw = yaw; this.speed = 0; this.vy = 0; this.air = false; this.crashT = 0;
    this.obj.rotation.set(0, yaw, 0); this.obj.userData.lean.rotation.set(0, 0, 0); this.setSafe(); this.sync(0);
  }
  update(dt, I) {
    const g = this.g, H = g.world.heights;
    if (this.crashT > 0) return this.crashUpdate(dt);
    const eng = 1 + this.up('engine') * 0.08, hand = 1 + this.up('handling') * 0.1;
    const rd = g.nearestRoad(this.pos.x, this.pos.z, 30, this.road, !this.inTunnel);
    const halfW = rd >= 0 ? (this.road.net.ew ? this.road.net.ew[this.road.e] : RW[g.roadClass(this.road)]) / 2 : 0;   // (one carriageway of a divided road: its own width — the median is off-road)
    this.onRoad = rd >= 0 && rd < halfW + 1.6;
    this.roadName = this.onRoad ? g.roadName(this.road) : '';
    this.surface = this.onRoad ? 0 : 1;
    this.boostTick(dt, I.boost && I.throttle > 0.1);
    let top = (this.boosting ? 72 : 44) * eng * this.R.speed * (this.onRoad ? 1 : this.R.off);   // (boost: 98 → 161 mph top; was 125)
    // the carnival crowd: slow among the booths (17 mph) (a new player's first press of W did 58 mph through the people)
    const PU = g.world.punahou; if (PU && PU.crowd(this.pos.x, this.pos.z)) { top = Math.min(top, 7.5); if (!g.save.crowdHint && Math.abs(this.speed) > 7) { g.save.crowdHint = true; g.ui.toast('Carnival crowd — take it slow till you\'re out the gate'); } }
    const R = this.R;
    let a = 0; const sp = Math.abs(this.speed);
    const fx = this.fx, fz = this.fz;
    if (!this.air) {
      const tight = I.tight || 0;   // stick hard sideways: hold U-turn pace (throttle fades out above ~4 m/s, brakes above 7)
      if (I.throttle > 0) a += (this.boosting ? 34 : 14.5) * eng * R.accel * I.throttle * (1 - tight * clamp((this.speed - 4) / 3, 0, 1)) * Math.max(0, 1 - Math.max(0, this.speed) / top);
      if (tight > 0 && this.speed > 7) a -= tight * Math.min(8, (this.speed - 7) * 1.5);
      if (I.brake > 0) a -= this.speed > 0.5 ? 30 * I.brake : (this.speed > -8 ? 9 * I.brake : 0);
      if (I.handbrake) a -= Math.sign(this.speed) * Math.min(20, sp * 4);
      if (I.hold) a -= Math.sign(this.speed) * Math.min(9, sp * 2.5);   // one-stick: let go and the bike pulls up
      a -= Math.sign(this.speed) * (this.onRoad ? 0.45 : 2.2 * (R.off > 0.8 ? 0.45 : 1)) + this.speed * 0.02;   // (the trail bike barely notices the dirt)
      if (this.speed > top) a -= (this.speed - top) * (this.coastT > 0 && top > 20 ? 0.45 : 1.4);   // (after a boost: coast down; the carnival crowd's 17 mph still bites)
      const hf = g.groundAt(this.pos.x + fx * 2, this.pos.z + fz * 2, this.pos.y, null, this.sDir), hb = g.groundAt(this.pos.x - fx * 2, this.pos.z - fz * 2, this.pos.y, null, this.sDir);
      a -= 9.8 * clamp((hf - hb) / 4, -0.8, 0.8) * 0.55;
    }
    this.speed += a * dt;
    if (sp < 0.15 && !I.throttle && !I.brake) this.speed = 0;
    let turn = I.steer * 2.6 * hand * R.grip / (1 + sp / 15);
    if (I.tight > 0 && sp < 14) turn *= 1 + 0.3 * I.tight * (1 - sp / 14);   // full lock at low speed: U-turn inside one road
    if (sp < 3) turn *= 0.3 + sp / 4;
    turn = clamp(turn, -Math.max(0.75, sp / 1.8), Math.max(0.75, sp / 1.8));   // never tighter than a real scooter (~1.8 m radius)
    if (I.handbrake && sp > 6) turn *= 1.7;
    if (this.air) turn *= 0.3;
    const Wd = g.weather;
    if (Wd && Wd.ground > 0.3 && sp > 25) turn *= 1 - 0.18 * Wd.ground * Math.min(1, (sp - 25) / 20);   // wet roads: wider lines at speed
    this.yaw -= turn * dt * (this.speed < -0.2 ? -1 : 1);
    const nfx = Math.sin(this.yaw), nfz = Math.cos(this.yaw);
    let nx = this.pos.x + nfx * this.speed * dt, nz = this.pos.z + nfz * this.speed * dt;
    if (Wd && Wd.storm > 0.1 && !this.air && sp > 6) {   // storm gusts shove you toward the side of the road
      const lat = (Wd.wx * -nfz + Wd.wz * nfx) * 0.035 * Wd.storm; nx += -nfz * lat * dt; nz += nfx * lat * dt;
    }
    // buildings
    const col = g.world.buildings.collide(nx, nz, 0.8, this.pos.y + 0.4);
    if (col) {
      const vn = (nfx * this.speed) * col.nx + (nfz * this.speed) * col.nz;
      nx += col.nx * (col.depth + 0.02); nz += col.nz * (col.depth + 0.02);
      if (vn < -24) return this.crash('wall');
      if (vn < -3) { this.speed *= 0.55; g.audio.thud(Math.min(1, -vn / 20)); g.cam.shake = Math.max(g.cam.shake, 0.4); }
    }
    // parked cars: the bike's middle and its front wheel
    const st = g.world.streets;
    if (st) {
      let pc = st.collide(nx, nz, 0.5, this.pos.y);
      const pf = st.collide(nx + nfx * 0.8, nz + nfz * 0.8, 0.42, this.pos.y);
      if (pf && (!pc || pf.depth > pc.depth)) pc = pf;
      if (pc) {
        const vn = (nfx * this.speed) * pc.nx + (nfz * this.speed) * pc.nz;
        nx += pc.nx * (pc.depth + 0.02); nz += pc.nz * (pc.depth + 0.02);
        if (vn < -22) return this.crash('parked');
        if (vn < -3) { this.speed *= 0.55; g.audio.thud(Math.min(1, -vn / 20)); g.cam.shake = Math.max(g.cam.shake, 0.4); }
      }
    }
    // freeway barriers: a square hit is a crash; a glancing one turns you along the barrier and scrubs a little speed
    const bw = g.world.barriers && g.world.barriers.collide(nx, nz, 0.5, this.pos.y + 0.3, this.pos.x, this.pos.z);
    if (bw) {
      const vn = (nfx * this.speed) * bw.nx + (nfz * this.speed) * bw.nz;
      nx += bw.nx * (bw.depth + 0.03); nz += bw.nz * (bw.depth + 0.03);
      const k = Math.min(1, -vn / Math.max(6, Math.abs(this.speed)));   // how square the hit was: 0 grazing … 1 head-on
      if (vn < -22) return this.crash('wall');
      if (vn < -0.5) {
        if (k < 0.55) {   // a graze: turned along the barrier, some speed scrubbed off
          const s = (nfx * bw.tx + nfz * bw.tz) * Math.sign(this.speed || 1) >= 0 ? 1 : -1, want = Math.atan2(bw.tx * s, bw.tz * s) + (this.speed < 0 ? Math.PI : 0);
          let dy = want - this.yaw; dy -= Math.round(dy / (2 * Math.PI)) * 2 * Math.PI; this.yaw += dy * 0.7;
          this.speed *= 1 - 0.35 * k;
        } else { this.speed *= 0.15; nx += bw.nx * 0.25; nz += bw.nz * 0.25; }   // straight into it: stopped dead, bounced back a little
        if (-vn > 4) { g.audio.thud(Math.min(1, -vn / 22)); g.cam.shake = Math.max(g.cam.shake, 0.25 + k * 0.35); }
      }
    }
    // mission-site props: stands, trucks, hangars, fences, signs
    const sc = g.world.sites && g.world.sites.collide(nx, nz, 0.55, this.pos.y + 0.3);
    if (sc) {
      const vn = (nfx * this.speed) * sc.nx + (nfz * this.speed) * sc.nz;
      nx += sc.nx * (sc.depth + 0.02); nz += sc.nz * (sc.depth + 0.02);
      if (vn < -24) return this.crash('wall');
      if (vn < -3) { this.speed *= 0.55; g.audio.thud(Math.min(1, -vn / 20)); g.cam.shake = Math.max(g.cam.shake, 0.4); }
    }
    // tree trunks: ride into one at speed and you go down; brush one and it shoves you off it
    const tk = !this.air && g.world.veg && g.world.veg.trunkHit ? g.world.veg.trunkHit(nx, nz, 0.45) : null;
    if (tk) {
      let ux = nx - tk.x, uz = nz - tk.z; const d = Math.hypot(ux, uz) || 1; ux /= d; uz /= d;
      const vn = (nfx * ux + nfz * uz) * this.speed;   // along the way out of the trunk: negative is into it
      nx = tk.x + ux * (tk.r + 0.46); nz = tk.z + uz * (tk.r + 0.46);
      if (vn < -13) return this.crash('tree');
      if (vn < -2) { this.speed *= 0.5; g.audio.thud(Math.min(1, -vn / 15)); g.cam.shake = Math.max(g.cam.shake, 0.35); }
    }
    // traffic
    const car = g.traffic && g.traffic.hit(nx, nz, 1.3, this.pos.y);
    if (car) {
      const rvx = nfx * this.speed - car.vx, rvz = nfz * this.speed - car.vz, rel = Math.hypot(rvx, rvz);
      let ux = car.x - this.pos.x, uz = car.z - this.pos.z; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
      const closing = rvx * ux + rvz * uz;                       // speed straight into the car
      if (closing > 22 && closing > rel * 0.8) return this.crash('car', car);
      // glancing blow: shoved aside, scrub speed, wobble
      const side = (nfx * uz - nfz * ux) > 0 ? 1 : -1;
      nx = this.pos.x - ux * 0.5 + nfz * side * 0.35; nz = this.pos.z - uz * 0.5 - nfx * side * 0.35;
      if (closing > 4) { this.speed *= closing > 12 ? 0.7 : 0.88; this.yaw += side * Math.min(0.22, closing * 0.012); g.audio.thud(Math.min(0.8, closing / 20)); g.cam.shake = Math.max(g.cam.shake, Math.min(0.7, closing / 25)); g.onBump && g.onBump(closing * 0.6); }
      car.honk = 1.5;
    }
    this.sDir.x = nfx; this.sDir.z = nfz; this.sDir.e = this.gInfo.s ? this.gInfo.s.e : -1;
    let gy = g.groundAt(nx, nz, this.pos.y, this.gInfo, this.sDir);
    // too steep to climb
    if (!this.air && gy - this.pos.y > Math.max(0.6, Math.abs(this.speed) * dt * 1.15) && this.speed !== 0) {
      this.speed *= 0.4; nx = this.pos.x; nz = this.pos.z; gy = g.groundAt(nx, nz, this.pos.y, this.gInfo, this.sDir);
    }
    this.inTunnel = this.gInfo.type === 2;
    const si = this.gInfo.s;
    if (si && !si.cap && (si.type === 2 || (Math.abs(this.pos.y - si.h) < 1.5 && (si.show || si.h - H.h(nx, nz) > 2)))) {   // walls; parapets wherever one is drawn (Waimea's low south end let you ride through it into the river), else only where a fall would hurt
      const lim = si.hw - (si.type === 2 ? 0.9 : 0.45);
      if (si.lat > lim) {
        const ux = (nx - si.px) / (si.lat || 1), uz = (nz - si.pz) / (si.lat || 1);
        nx = si.px + ux * lim; nz = si.pz + uz * lim;
        const into = (nfx * ux + nfz * uz) * this.speed;
        if (into > 2) { this.speed *= 0.97; if (Math.random() < 0.5) g.fx.emit('spark', nx, gy + 0.5, nz, -ux * 2, 2, -uz * 2, 2, 0.4); if (into > 14) g.cam.shake = Math.max(g.cam.shake, 0.3); }
      }
    }
    if (!this.air) {
      const sv = (gy - this.pos.y) / Math.max(dt, 1e-3);
      if (sv - this.vy < -GRAV * dt * 1.25 && sp > 11) { this.air = true; this.airT = 0; this.pos.y += this.vy * dt; }
      else { this.vy = clamp(sv, -40, Math.min(40, Math.max(this.vy, 0) + 3)); this.pos.y = gy; } // steps (kerbs, deck ends) don't inherit a launch velocity
    } else {
      this.vy -= GRAV * dt; this.pos.y += this.vy * dt; this.airT += dt;
      if (this.pos.y <= gy) {
        const imp = -this.vy; this.pos.y = gy; this.air = false; this.vy = 0;
        if (this.airT > 0.35) { g.onAir(this.airT, imp); }
        if (imp > 26) return this.crash('landing');
        if (imp > 7) { this.speed *= 0.9; g.audio.thud(Math.min(1, imp / 25)); g.cam.shake = Math.max(g.cam.shake, imp / 30); g.fx.emit('dust', nx, gy + 0.3, nz, 0, 1, 0, 8, 1.5); }
      }
    }
    this.pos.x = nx; this.pos.z = nz;
    // water
    if (H.isWater(nx, nz) && gy < -0.4 && this.pos.y < 0.3) return this.crash('water');
    // lakes, reservoirs and rivers: a few metres in and you're swimming (not on a bridge, a dam road or a causeway); streams just splash
    const lk = !this.onRoad && !this.air && !(si && si.type) && g.world.inlandWet ? g.world.inlandWet(nx, nz) : null;
    // (and only under the water: a lake's or river's outline also takes in bits of bank above its surface)
    if (lk && lk.poly && this.pos.y < waterLevel(lk, nx, nz) - 0.1 && [[3.5, 0], [-3.5, 0], [0, 3.5], [0, -3.5]].every(([a, b]) => { const w = g.world.inlandWet(nx + a, nz + b); return w && w.poly; })) return this.crash('water', lk);
    if (lk && !lk.poly && sp > 4 && Math.random() < dt * 14) g.fx.emit('splash', nx - nfx * 0.6, this.pos.y + 0.15, nz - nfz * 0.6, -nfx * 1.5, 2.2, -nfz * 1.5, 3, 0.8);
    if (this.onRoad && !this.air && sp > 4) { this.safe.t += dt; if (this.safe.t > 0.8) { this.safe.t = 0; this.setSafe(); this.safe.off = false; } }
    // off the road on dry ground (a beach, a pasture, a shortcut across the island): keep a fallback too, or a crash after
    // a long ride cross-country put you back at the last tarmac you touched — 8 km back at the start of Molokaʻi's ride
    else if (!this.onRoad && !this.air && sp > 4 && !lk) { this.safe.u = (this.safe.u || 0) + dt; if (this.safe.u > 1.5) { this.safe.u = 0; if (H.h(this.pos.x, this.pos.z) > 0.6 && H.land(this.pos.x, this.pos.z) === 1) { this.setSafe(); this.safe.off = true; } } }
    // fx
    if (!this.onRoad && !this.air && sp > 6 && Math.random() < dt * 25) g.fx.emit('dust', this.pos.x - nfx * 1.2, this.pos.y + 0.3, this.pos.z - nfz * 1.2, -nfx * 2, 1, -nfz * 2, 1, 0.8);
    // gears / rpm
    const G = [0, 13, 24, 35, 47, 60, 999], v = Math.max(0, this.speed);
    let gi = 1; while (gi < 6 && v > G[gi]) gi++;
    if (gi !== this.gear) { this.gear = gi; g.audio.shift && g.audio.shift(); }
    this.rpm = damp(this.rpm, 0.22 + 0.78 * clamp((v - G[gi - 1]) / (G[gi] - G[gi - 1]), 0, 1) * (0.55 + 0.45 * I.throttle) + (this.air ? 0.2 : 0), 10, dt);
    // visuals
    const lt = I.steer * Math.min(1, sp / 16) * 0.72 * (this.air ? 0.35 : 1);
    this.lean = damp(this.lean, lt, 7, dt);
    const hf = g.groundAt(this.pos.x + nfx * 0.8, this.pos.z + nfz * 0.8, this.pos.y, null, this.sDir), hb = g.groundAt(this.pos.x - nfx * 0.8, this.pos.z - nfz * 0.8, this.pos.y, null, this.sDir);
    const pg = Math.atan2(hf - hb, 1.6);
    this.pitch = this.air ? damp(this.pitch, Math.atan2(this.vy, Math.max(6, sp)) * 0.7, 2.5, dt) : damp(this.pitch, pg, 18, dt);
    this.wheelie = damp(this.wheelie, this.boosting && this.speed < 22 && !this.air ? 0.38 : 0, 5, dt);
    this.sync(dt);
  }
  sync(dt) {
    const o = this.obj; o.position.copy(this.pos); o.rotation.set(0, this.yaw, 0);
    const L = o.userData.lean; L.rotation.set(-this.pitch - this.wheelie, 0, this.lean, 'YXZ');
    for (const w of o.userData.wheels) w.rotation.x += this.speed * dt / 0.33;
  }
  crash(reason, what) {
    if (this.crashT > 0) return;
    this.crashT = 2.2; this.crashV = new THREE.Vector3(this.fx * this.speed, Math.max(4, Math.abs(this.speed) * 0.2), this.fz * this.speed);
    this.tumble.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 12);
    const g = this.g;
    g.audio.crash(); g.cam.shake = 1.2;
    if (reason === 'water') { g.fx.emit('splash', this.pos.x, (what && what.poly ? this.pos.y : 0) + 0.2, this.pos.z, 0, 6, 0, 30, 2.5); g.audio.splash(); }
    else { g.fx.emit('spark', this.pos.x, this.pos.y + 0.6, this.pos.z, this.crashV.x * 0.3, 3, this.crashV.z * 0.3, 25, 1.2); g.fx.emit('dust', this.pos.x, this.pos.y + 0.5, this.pos.z, 0, 2, 0, 14, 2); }
    g.onCrash(reason, what && what.poly ? what : null);
  }
  crashUpdate(dt) {
    const H = this.g.world.heights;
    this.crashT -= dt;
    this.crashV.multiplyScalar(Math.exp(-1.6 * dt)); this.crashV.y -= GRAV * dt;
    this.pos.addScaledVector(this.crashV, dt);
    const gy = this.g.groundAt(this.pos.x, this.pos.z, this.pos.y);
    const floor = Math.max(gy, H.isWater(this.pos.x, this.pos.z) && gy < 0 ? -1.2 : -1e9);
    if (this.pos.y < floor) { this.pos.y = floor; this.crashV.y = Math.abs(this.crashV.y) * 0.25; this.tumble.multiplyScalar(0.8); }
    const o = this.obj; o.position.copy(this.pos);
    o.rotation.x += this.tumble.x * dt; o.rotation.z += this.tumble.z * dt; o.rotation.y += this.tumble.y * dt * 0.3;
    if (this.crashT <= 0) { this.g.respawn(this); }
  }
  hspeed() { return this.speed; }
}

// a lake / reservoir under (x, z) (with its surface level), or null
const lakeAt = (g, x, z) => { const w = g.world.inlandWet && g.world.inlandWet(x, z); return w && w.poly && w.k === 'l' && w.level != null ? w : null; };
export class Heli extends Vehicle {
  constructor(game, paint, stripe, ride) {
    super(game); this.kind = 'heli'; this.ride = ride ? { ...NO_RIDE, ...ride.stats } : null; this.rideId = ride ? ride.id : 'tour'; this.obj = shadowize(makeHeli(paint, stripe, this.rideId));
    this.vy = 0; this.rotor = 1; this.yawVel = 0; this.landed = true; this.bodyPitch = 0; this.bodyRoll = 0;
    this.bucket = { on: false, fill: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0, dropping: 0 }; this.winch = { on: false, len: 0, target: 0 };
  }
  place(x, z, yaw, air = 0) {
    const g = this.g, H = g.world.heights;
    const pad = g.world.sites && g.world.sites.padNear(x, z, 9), gy = Math.max(H.h(x, z), g.world.buildings.roofAt(x, z), pad ? pad.top : -1e9, 0.4);
    this.pos.set(x, gy + air, z); this.vel.set(0, 0, 0); this.vy = 0; this.yaw = yaw; this.crashT = 0; this.landed = air < 0.5; this.cruise = 0;
    this.autoLand = false; this.liftOffT = 0; this.padPull = null; this.padIn = false; this.tFloor = null;   // (a crash mid-landing used to come back still landing)
    this.obj.rotation.set(0, yaw, 0); this.setSafe(); this.bucket.x = x; this.bucket.y = this.pos.y - 14; this.bucket.z = z; this.sync(0);
  }
  hspeed() { return Math.hypot(this.vel.x, this.vel.z); }
  // automatic height for one-stick flying: hold ~45 m over the highest ground or roof along the next ~8 s of flight,
  // higher when fast (so open-ocean cruise can kick in); land when asked or when slowed down inside a landing ring
  autoLift(dt, I) {
    const g = this.g, H = g.world.heights, B = g.world.buildings, sp = this.hspeed(), LT = this.landTarget; this.landTarget = null;
    this.climbNeed = 0;
    if (LT && !this.landed && sp < 9 && Math.hypot(LT.x - this.pos.x, LT.z - this.pos.z) < LT.r) this.autoLand = true;
    if (this.landed || this.autoLand) this.tFloor = null;   // (from the ground up, or after a landing called off: no old height to come down from)
    if (this.landed && !this.autoLand) { if (I.pitch > 0.3 || this.takeOff) { this.takeOff = false; this.liftOffT = 1.4; } else return 0; }
    if (this.liftOffT > 0) { this.liftOffT -= dt; return 1; }
    this.padPull = null;
    if (this.autoLand) {
      if (I.pitch > 0.6 && !LT) this.autoLand = false;     // pushing on hard means "never mind"
      else {
        // a pad on a roof (Queen's, Hilo Medical): the landing ring is wider than the roof, and coming straight down
        // beside the tower caught its edge at full descent speed. So: hold above the roof, slide over the deck, then down
        if (LT && LT.top !== undefined) {
          const dh = Math.hypot(LT.x - this.pos.x, LT.z - this.pos.z);
          this.padIn = dh < (this.padIn ? 6 : 3.5);
          if (this.pos.y > LT.top + 4) this.padPull = LT;
          if (!this.padIn) return clamp((LT.top + 10 - this.pos.y) * 0.25 - this.vy * 0.3, -0.5, 1);
        }
        return this.alt > 40 ? -0.8 : this.alt > 10 ? -0.5 : -0.3;
      }
    }
    // Over mountains (v78): look further ahead (12 s, was 8), and a little to each side for a ridge crossed at an angle,
    // and come down slowly once it's behind you. Each peak used to drop out of the 8 s window as soon as it was passed and
    // the next one come into it: down into every valley and up the next ridge — 13 ups and downs a minute along the
    // Koʻolau crest, 23 boosting (playtest: "a little crazy with all the ups and downs").
    const ahead = Math.max(sp, 30 * Math.max(0, I.pitch)), fx = this.fx, fz = this.fz;
    let top = Math.max(0, H.h(this.pos.x, this.pos.z));
    for (const t of [0.5, 1, 1.75, 2.5, 3.25, 4, 5, 6, 7, 8, 10, 12]) {
      const cx = this.pos.x + fx * ahead * t, cz = this.pos.z + fz * ahead * t, lat = Math.min(70, 12 + ahead * t * 0.06);
      for (const s of [0, -1, 1]) {
        const x = cx + fz * lat * s, z = cz - fx * lat * s;
        let h = Math.max(0, H.h(x, z));
        if (!s) {
          const c = B && B.collide(x, z, 12); if (c && c.top > h) h = c.top;
          const wt = g.world.windfarms ? g.world.windfarms.topNear(x, z, 40) : -1e9; if (wt > h) h = wt;   // a wind farm's rotors
          this.climbNeed = Math.max(this.climbNeed, (h + 35 - this.pos.y) / t);
        }
        if (h > top) top = h;
      }
    }
    let target = top + 45 + Math.min(120, Math.max(0, sp - 15) * 1.6);
    // a long leg with the stick held right forward: climb to cruising height. The cruise and its time-lapse want clear air
    // 220 m over the hills for 2.4 km ahead, and the usual 130 m never gave it — a phone flight from Hilo to Waipiʻo ran
    // 16 minutes at full stick with no cruise at all. (Not near the stop: the last 4 km are flown at the usual height.)
    const OB = g.objective, far = OB ? Math.hypot(OB.x - this.pos.x, OB.z - this.pos.z) : 0;
    if (I.pitch > 0.8 && sp > 45 && far > 4000) {
      let hi = top; for (let d = 600; d <= 2400; d += 600) hi = Math.max(hi, H.h(this.pos.x + fx * d, this.pos.z + fz * d));
      target = Math.max(target, hi + 250);
    }
    // up at once (the controller sets the pace), down gently: a few seconds' lag, no faster than 10 m/s
    const fl = this.tFloor;
    this.tFloor = fl == null || target >= fl ? target : fl - Math.min(10, Math.max(1.5, (fl - target) / 6)) * dt;
    target = this.tFloor;
    // a job that needs you low (bucket in the sea, winching a hiker): hover that high over the ground below instead
    const HV = this.hover; this.hover = null;
    if (HV && (!HV.r || Math.hypot(HV.x - this.pos.x, HV.z - this.pos.z) < HV.r) && (!HV.water || H.isWater(this.pos.x, this.pos.z) || lakeAt(g, this.pos.x, this.pos.z))) {
      const lkH = HV.water ? lakeAt(g, this.pos.x, this.pos.z) : null;   // over a reservoir: its surface, not its bed
      const below = lkH ? lkH.level : Math.max(0, H.h(this.pos.x, this.pos.z)), near = Math.max(below, H.h(this.pos.x + fx * sp * 1.5, this.pos.z + fz * sp * 1.5));
      target = Math.max(below + HV.agl, near + Math.min(HV.agl, 10)); this.tFloor = null;   // (a job's hover height is exact)
    }
    return clamp((target - this.pos.y) * 0.07 - this.vy * 0.1, -0.7, 1);
  }
  update(dt, I) {
    const g = this.g, H = g.world.heights;
    if (this.crashT > 0) return this.crashUpdate(dt);
    const eng = 1 + this.up('engine') * 0.08, hand = 1 + this.up('handling') * 0.1;
    this.boostTick(dt, I.boost && I.pitch > 0.2);
    // simple (touch) flying: the stick steers and sets the speed; height above the ground and landings are automatic
    let lift = I.lift, pin = I.pitch;
    if (I.auto) { lift = this.autoLift(dt, I); if (this.climbNeed > 15 && pin > 0) pin *= Math.max(-0.35, 1 - (this.climbNeed - 15) / 10); }
    else {
      this.autoLand = false; this.liftOffT = 0;
      // keyboard flying keeps its own height, but not into a hillside: with rising ground a few seconds ahead at speed,
      // the helicopter climbs over it (a new player flew level into four hills; on a phone the automatic height did this)
      const hs = this.hspeed();
      const M = this.g.missions && this.g.missions.active;
      if (!this.landed && hs > 15 && !(M && M.type === 'race')) {   // (races: the rings set the height; skimming the sea for a bucket is fine — only ground rising above you counts)
        const H2 = this.g.world.heights, ux = this.vel.x / hs, uz = this.vel.z / hs, g0 = Math.max(0, H2.h(this.pos.x, this.pos.z)); let need = 0;
        for (const t of [1, 2, 3.5]) { const d = hs * t, gh = Math.max(0, H2.h(this.pos.x + ux * d, this.pos.z + uz * d)); if (gh > g0 + 6) need = Math.max(need, (gh + 28 - (this.pos.y + this.vy * t)) / (8 * t)); }
        if (need > 0) { lift = Math.max(lift, Math.min(1, need)); if (need > 0.4 && !this.g.save.terrainHint) { this.g.save.terrainHint = true; this.g.ui.toast('Ground rising ahead — climbing over it (Space climbs, X comes down)'); } }
      }
    }
    const fx = this.fx, fz = this.fz;
    let vf = this.vel.x * fx + this.vel.z * fz, vs = this.vel.x * fz - this.vel.z * fx;
    const open = (this.checkOpen(dt) && this.pos.y > (this.cruise > 0.05 ? 45 : 70)) || this.checkHigh(dt);
    if (open && pin > 0.3) this.cruise = Math.min(1, this.cruise + dt * 0.35); else this.cruise = Math.max(0, this.cruise - dt * (open ? 0.6 : 1.8));
    const R = this.R, maxF = (this.boosting ? 125 : 70) * eng * R.speed + this.cruise * 44;   // (boost: 157 → 280 mph; was 213)
    const acc = (this.boosting ? 40 : 18) * eng * R.accel + this.cruise * 10;
    const canMove = !this.landed || lift > 0;
    if (canMove) vf += pin * acc * dt;
    vf -= vf * (acc / maxF) * dt;
    if (Math.abs(pin) < 0.1) vf *= Math.exp(-(I.auto ? 1.4 : 0.55) * dt);   // one-stick: let go and it slows to a hover
    vs *= Math.exp(-2.6 * dt);
    if (this.landed) { vf *= Math.exp(-5 * dt); vs *= Math.exp(-5 * dt); }
    this.vel.x = fx * vf + fz * vs; this.vel.z = fz * vf - fx * vs;
    if (this.padPull) { const P = this.padPull, dx = P.x - this.pos.x, dz = P.z - this.pos.z, dh = Math.hypot(dx, dz) || 1, w = Math.min(7, dh * 0.9); this.vel.x = damp(this.vel.x, dx / dh * w, 2.5, dt); this.vel.z = damp(this.vel.z, dz / dh * w, 2.5, dt); }
    this.vy += lift * (this.boosting || I.boost ? 50 : 33) * dt;
    this.vy *= Math.exp(-1.65 * dt);
    // ground effect: the air cushion under the rotor softens the last few metres of a descent
    if (this.alt < 10 && this.vy < -3.5 && !this.landed) this.vy = damp(this.vy, -3.5, 0.5 + 2.5 * (1 - Math.max(0, this.alt) / 10), dt);
    if (this.pos.y > 5400 && this.vy > 0) this.vy *= 0.9;
    const yr = -I.steer * (1.85 - Math.min(0.95, Math.abs(vf) / 150)) * hand * R.handle * (this.landed && lift <= 0 ? 0.4 : 1);
    this.yawVel = damp(this.yawVel, yr, 5, dt); this.yaw += this.yawVel * dt;
    if (this.thudT > 0) this.thudT -= dt;
    // the trade wind pushes a hovering helicopter around (most noticeable when you're slow and close to landing)
    const Wd = this.g.weather, drift = Wd && !this.landed ? Wd.drift * R.steady * Math.min(1, Math.max(0, this.alt - 8) / 20) : 0;   // none in the last few metres, so landings stay fair (the rescue bird: half)
    if (Wd && drift && Wd.speed > 10) { this.yawVel += (Math.random() - 0.5) * (Wd.speed - 10) * 0.08 * dt * 60 * 0.02; this.g.cam.shake = Math.max(this.g.cam.shake || 0, Math.min(0.25, (Wd.speed - 10) * 0.02)); }
    let nx = this.pos.x + (this.vel.x + (Wd ? Wd.wx * drift : 0)) * dt, nz = this.pos.z + (this.vel.z + (Wd ? Wd.wz * drift : 0)) * dt;
    let ny = this.pos.y + this.vy * dt;
    // building side impact / roofs
    // mission-set props too (the hangar, trucks, the plantation house): bump off their sides, settle on their roofs
    // (asked at skid height: sitting on a roof counts as on it — asked at ny + 1, the roof let go of a landed helicopter
    // every other frame, and "landed" flickered on Queen's pad and every other deck)
    const cb = g.world.buildings.collide(nx, nz, 4.5, ny - 0.4), cs = g.world.sites && g.world.sites.collide(nx, nz, 2.2, ny - 0.4);
    const col = cb && cs ? (cs.top > cb.top ? cs : cb) : (cb || cs);   // (a pad's deck stands on its roof: the higher one is what you land on)
    let roof = -1e9;
    if (col) {
      // the 4.5 m circle is the rotor: over the roof itself that's a landing; hanging over its edge it's only a brush
      // with the corner, so ease away from it and keep coming down beside it (auto-landing next to a tower used to
      // "land" on its corner at full descent speed — a crash)
      if (ny > col.top - 2.2) {
        if (col !== cb || g.world.buildings.roofAt(nx, nz) >= col.top - 0.3) roof = col.top;
        else { this.vel.x += col.nx * 9 * dt; this.vel.z += col.nz * 9 * dt; }
      } else {
        const sp = this.hspeed();
        if (sp > 16) return this.crash('building');
        // a bump: cancel the speed into the wall, leave a gentle 2 m/s away from it, and ease out of it. (It used to
        // add 6 m/s on every frame of contact, so a brush at walking pace stacked up to 18 m/s in three frames and
        // "crashed" — the auto-landing at Kokeʻe crashed six times running against the lodge.)
        const vn = this.vel.x * col.nx + this.vel.z * col.nz;
        if (vn < 2) { this.vel.x += col.nx * (2 - vn); this.vel.z += col.nz * (2 - vn); }
        const out = Math.min(col.depth || 0, 0.6); nx += col.nx * out; nz += col.nz * out;
        if (!(this.thudT > 0)) { g.audio.thud(0.6); this.thudT = 0.5; }
      }
    }
    const gy = H.h(nx, nz), sea = gy < 0.2 && H.isWater(nx, nz), lake = !sea && roof < -1e8 ? lakeAt(g, nx, nz) : null, water = sea || !!lake;
    const ground = Math.max(gy, roof);
    // a roof below (Queen's pad, a parking deck): height counts from it, so the auto-landing slows down in time and the
    // cushion of air under the rotor works up there too (over a roof the street is the wrong floor)
    let floor = ground;
    if (roof < -1e8 && !sea) { const rt = g.world.buildings.roofAt(nx, nz); if (rt > gy + 1 && rt <= ny + 0.5) floor = rt; }
    this.pos.x = nx; this.pos.z = nz;
    const wsurf = sea ? g.world.water.height(nx, nz) : lake ? lake.level : -1e9;   // lakes and reservoirs float you too
    // floating: ride the swell instead of popping off each crest (until the pilot lifts off)
    if (water && (ny < wsurf + 0.8 || (this.onWater && lift <= 0.05 && ny < wsurf + 3))) {
      const hs = this.hspeed();
      if (-this.vy > (R.floats ? 16 : 11) || hs > (R.floats ? 26 : 18)) return this.crash('water');   // (floats take a firmer touchdown)
      const wy = wsurf + 0.8;
      if (!this.onWater) { g.fx.emit('splash', nx, wsurf + 0.3, nz, 0, 3, 0, 18, 2); g.audio.splash(0.4); this.onWater = true; if (g.onLand) g.onLand(this); }
      ny = wy; if (this.vy < 0) this.vy = 0; this.landed = lift <= 0.05; if (this.landed) this.autoLand = false;
      this.vel.x *= Math.exp(-2 * dt); this.vel.z *= Math.exp(-2 * dt);
      this.pos.y = ny; this.alt = 0.8; return;
    }
    this.onWater = false;
    if (ny <= ground) {
      const imp = -this.vy, hs = this.hspeed();
      if (!this.landed && (imp > 11 || hs > 32)) { this.pos.y = ground; return this.crash('ground'); }
      ny = ground; if (this.vy < 0) this.vy = 0;
      if (!this.landed && imp > 0.5) { g.audio.thud(Math.min(1, imp / 10)); g.onLand(this); }
      this.landed = lift <= 0.05; if (this.landed) this.autoLand = false;
    } else if (ny > ground + 0.3) this.landed = false;
    this.pos.y = ny;
    this.alt = ny - (sea ? Math.max(gy, 0) : lake ? Math.max(gy, wsurf) : floor);
    if (!this.landed && this.alt > 2 && this.hspeed() > 8) { this.safe.t += dt; if (this.safe.t > 1) { this.safe.t = 0; this.setSafe(); this.safe.y = this.pos.y; } }
    // rotor wash
    if (this.alt < 22 && Math.random() < dt * 30) {
      const a = Math.random() * Math.PI * 2, r = 4 + Math.random() * 6, px = this.pos.x + Math.cos(a) * r, pz = this.pos.z + Math.sin(a) * r;
      if (water) g.fx.emit('rotor', px, 0.3, pz, Math.cos(a) * 9, 0.5, Math.sin(a) * 9, 1, 1);
      else if (this.alt < 12) g.fx.emit('dust', px, (floor > gy + 1 ? floor : H.h(px, pz)) + 0.4, pz, Math.cos(a) * 7, 0.8, Math.sin(a) * 7, 1, 1);
    }
    this.updateBucket(dt, I);
    // visuals
    this.bodyPitch = damp(this.bodyPitch, (this.landed ? 0 : pin * 0.3 + clamp(vf / 400, -0.1, 0.25)), 4, dt);
    this.bodyRoll = damp(this.bodyRoll, this.landed ? 0 : clamp(-this.yawVel * 0.32 * Math.min(1, Math.abs(vf) / 25) + vs * 0.01, -0.6, 0.6), 4, dt);
    this.sync(dt);
  }
  updateBucket(dt, I) {
    const b = this.bucket, g = this.g, ud = this.obj.userData;
    ud.bucket.visible = b.on;
    if (!b.on) return;
    const L = 15;
    // pendulum-ish lag
    const tx = this.pos.x, tz = this.pos.z;
    b.vx = damp(b.vx, (tx - b.x) * 3, 3, dt); b.vz = damp(b.vz, (tz - b.z) * 3, 3, dt);
    b.x += b.vx * dt; b.z += b.vz * dt;
    const dx = b.x - tx, dz = b.z - tz, d = Math.hypot(dx, dz);
    if (d > L * 0.8) { b.x = tx + dx / d * L * 0.8; b.z = tz + dz / d * L * 0.8; }
    b.y = this.pos.y - Math.sqrt(Math.max(1, L * L - d * d));
    const H = g.world.heights;
    const lkB = H.isWater(b.x, b.z) && H.h(b.x, b.z) < -0.5 ? null : lakeAt(g, b.x, b.z), wl = lkB ? lkB.level : 0;   // fire crews dip in reservoirs too
    const overWater = !!lkB || (H.isWater(b.x, b.z) && H.h(b.x, b.z) < -0.5);
    if (overWater && b.y < wl + 0.6 && b.fill < 1 && !b.dropping) {
      b.fill = Math.min(1, b.fill + dt * 0.45); if (Math.random() < dt * 20) g.fx.emit('splash', b.x, wl + 0.2, b.z, 0, 3, 0, 2, 1.2); g.onBucket && g.onBucket(b.fill);
    }
    if (b.dropping > 0) {
      b.dropping -= dt; b.fill = Math.max(0, b.fill - dt * 0.5);
      if (b.fill > 0) for (let i = 0; i < 3; i++) g.fx.emit('water', b.x, b.y - 0.8, b.z, this.vel.x * 0.6, -6, this.vel.z * 0.6, 1, 1.5);
      if (b.fill <= 0) b.dropping = 0;
    }
    // place bucket in heli-local (yaw-only) space
    const inv = new THREE.Matrix4().copy(this.obj.matrixWorld).invert();
    const lp = new THREE.Vector3(b.x, b.y, b.z).applyMatrix4(inv);
    ud.bucket.position.copy(lp); ud.bucket.rotation.set(0, 0, 0);
    const top = new THREE.Vector3(0, 0.6, 0), attach = new THREE.Vector3(0, 0.4, 0).sub(lp);
    const dir = attach.clone().sub(top); const len = dir.length();
    ud.bucketLine.position.copy(top).addScaledVector(dir, 0.5);
    ud.bucketLine.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    ud.bucketLine.scale.set(1, len, 1);
    ud.bucketWater.visible = b.fill > 0.05; ud.bucketWater.position.y = -0.6 + b.fill * 1.1;
  }
  drop() { if (this.bucket.on && this.bucket.fill > 0.1 && !this.bucket.dropping) { this.bucket.dropping = 2.5; this.g.audio.whoosh(); return true; } return false; }
  sync(dt) {
    const o = this.obj, u = o.userData;
    o.position.copy(this.pos); o.rotation.set(0, this.yaw, 0); o.updateMatrixWorld();
    u.body.rotation.set(this.bodyPitch, 0, this.bodyRoll, 'YXZ');
    u.rotor.rotation.y += dt * 28 * this.rotor; u.tail.rotation.x += dt * 50 * this.rotor;
    u.disc.material.opacity = 0.18 * this.rotor;
    const w = u.winch; w.visible = this.winch.on;
    if (this.winch.on) { const L = this.winch.len; w.position.set(0, 1.0 - L / 2, 0); u.winchLine.scale.y = Math.max(0.1, L); u.winchLine.position.y = 0; u.basket.position.y = -L / 2; }
  }
  crash(reason) {
    if (this.crashT > 0) return;
    const g = this.g; this.crashT = 2.6;
    this.crashV = new THREE.Vector3(this.vel.x * 0.5, Math.min(this.vy, 0), this.vel.z * 0.5); this.spin = (Math.random() < 0.5 ? -1 : 1) * 4;
    g.audio.crash(true); g.cam.shake = 1.5;
    if (reason === 'water') { g.fx.emit('splash', this.pos.x, 0.3, this.pos.z, 0, 9, 0, 50, 4); g.audio.splash(); }
    else { g.fx.emit('smoke', this.pos.x, this.pos.y + 2, this.pos.z, 0, 3, 0, 18, 3); g.fx.emit('fire', this.pos.x, this.pos.y + 1.5, this.pos.z, 0, 2, 0, 20, 2.5); g.fx.emit('spark', this.pos.x, this.pos.y + 2, this.pos.z, 0, 5, 0, 30, 2); }
    g.onCrash(reason);
  }
  crashUpdate(dt) {
    const H = this.g.world.heights; this.crashT -= dt;
    this.crashV.y -= GRAV * 0.6 * dt; this.pos.addScaledVector(this.crashV, dt);
    const floor = Math.max(H.h(this.pos.x, this.pos.z), -2);
    if (this.pos.y < floor) { this.pos.y = floor; this.crashV.multiplyScalar(0.3); }
    this.obj.rotation.y += this.spin * dt; this.obj.position.copy(this.pos); this.obj.userData.rotor.rotation.y += dt * 8;
    if (Math.random() < dt * 12) this.g.fx.emit('smoke', this.pos.x, this.pos.y + 2, this.pos.z, 0, 2, 0, 1, 1.5);
    if (this.crashT <= 0) this.g.respawn(this);
  }
}

export class Boat extends Vehicle {
  constructor(game, paint, hull, ride) {
    super(game); this.kind = 'boat'; this.ride = ride ? { ...NO_RIDE, ...ride.stats } : null; this.rideId = ride ? ride.id : 'sport'; this.obj = shadowize(makeBoat(paint, hull, { captain: true, ride: this.rideId }), true, true, 0.45);
    this.vy = 0; this.y = 0; this.pitch = 0; this.roll = 0; this.wakeT = 0; this.air = false; this.beachedT = 0; this.passengers = null;
  }
  place(x, z, yaw) {
    this.pos.set(x, 0, z); this.yaw = yaw; this.speed = 0; this.vel.set(0, 0, 0); this.vy = 0; this.crashT = 0; this.cruise = 0; this.coastal = false; this.lane = false; this.laneT = 0;
    this.y = 0; this.air = false; this.beachedT = 0; this.pitch = 0; this.roll = 0;   // (a respawn mid-jump used to come back still airborne)
    this.placedAt = { x, z };   // (game.respawn: aground within a few boat-lengths of where it was put in means the spot itself is boxed in)
    this.obj.rotation.set(0, yaw, 0); this.setSafe(); this.sync();
  }
  hspeed() { return this.speed; }
  // a clear lane of deep water straight ahead also lets the boat cruise (and time-lapse, gentler). The open-ocean test
  // wants deep water 1.6 km out on every side, which a run down a coast never has: Kona Express and Hanalei Taro each
  // spent ~4.7 minutes at full throttle along the coast with no cruise at all.
  checkLane(dt) {
    this.laneT = (this.laneT || 0) - dt;
    if (this.laneT > 0) return this.lane;
    this.laneT = 0.3;
    const H = this.g.world.heights, x = this.pos.x, z = this.pos.z, fx = this.fx, fz = this.fz, L = Math.max(900, Math.abs(this.speed) * 18);
    let ok = H.h(x, z, false) < -3;
    for (let d = 100, i = 1; ok && d <= L; d += 100, i++) {
      const px = x + fx * d, pz = z + fz * d;
      if (this.blocked(px, pz) || H.h(px, pz, false) > -2) ok = false;
      else if (i % 3 === 0) { const w = Math.min(120, 40 + d * 0.06); if (H.h(px + fz * w, pz - fx * w, false) > -1 || H.h(px - fz * w, pz + fx * w, false) > -1) ok = false; }   // reefs and cliffs alongside
    }
    this.lane = ok; return ok;
  }
  blocked(x, z) { const H = this.g.world.heights; const l = H.land(x, z); if (l === 1) return true; if (H.h(x, z, false) > -0.35) return true; const n = this.g.netAt(x, z); return !!(n && ((n.piers && n.piers.hits(x, z)) || (n.bw && n.bw.hits(x, z)))); }
  update(dt, I) {
    const g = this.g, W = g.world.water;
    const eng = 1 + this.up('engine') * 0.08, hand = 1 + this.up('handling') * 0.1;
    this.boostTick(dt, I.boost && I.throttle > 0.1);
    const open = this.checkOpen(dt), lane = !open && this.checkLane(dt);
    this.coastal = lane;   // cruising a clear lane along a coast: a gentler time-lapse (game.js)
    if ((open || lane) && I.throttle > 0.5 && this.speed > 25) this.cruise = Math.min(1, this.cruise + dt * 0.3); else this.cruise = Math.max(0, this.cruise - dt * (open || lane ? 0.6 : 2));
    // boost: 30 → 70 m/s (67 → 157 mph; was 52) and a hard shove — it used to add only 8 m/s and felt like nothing happened
    const R = this.R, top = (this.boosting ? 70 : 30) * eng * R.speed + this.cruise * 14;
    let a = 0; const sp = Math.abs(this.speed);
    if (I.throttle > 0) a += ((this.boosting ? 38 : 11) * eng * R.accel + this.cruise * 4) * I.throttle * Math.max(0, 1 - Math.max(0, this.speed) / top);
    if (I.brake > 0) a -= this.speed > 0.5 ? 13 * I.brake : (this.speed > -7 ? 5 * I.brake : 0);
    if (I.hold) a -= Math.sign(this.speed) * Math.min(6, Math.abs(this.speed) * 1.6);   // one-stick: let go and the boat backs off to a stop
    if (I.tight > 0 && this.speed > 8) a -= I.tight * Math.min(4, (this.speed - 8) * 0.8);   // hard over: come off the plane and come round
    a -= this.speed * 0.03 + Math.sign(this.speed) * 0.25;
    if (this.speed > top) a -= (this.speed - top) * (this.coastT > 0 ? 0.35 : 0.9);   // (after a boost: coast down off the plane)
    if (this.air) a = 0;
    this.speed += a * dt;
    const turn = I.steer * 1.6 * hand * R.handle * Math.min(1, sp / 5) / (1 + sp / 32);
    this.yaw -= turn * dt * (this.speed < 0 ? -1 : 1) * (this.air ? 0.3 : 1);
    const fx = this.fx, fz = this.fz;
    const grip = this.air ? 0.2 : 2.6;
    this.vel.x = damp(this.vel.x, fx * this.speed, grip, dt); this.vel.z = damp(this.vel.z, fz * this.speed, grip, dt);
    let nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    // collisions: bow, sides
    const pts = [[3.6, 0], [2.4, 1.1], [2.4, -1.1], [-3, 0]];
    let hit = false, hs = 0;
    // (a point that's already in something — a stern put down against a pier — doesn't stop the boat moving it out: the bow
    // backing off, the stern going forward. Without that, every move was refused and the boat sat there for good)
    const mv = (nx - this.pos.x) * fx + (nz - this.pos.z) * fz;
    for (const [f, s] of pts) {
      const px = nx + fx * f + fz * s, pz = nz + fz * f - fx * s; if (!this.blocked(px, pz)) continue;
      if ((f > 0 ? mv < 0 : mv > 0) && this.blocked(this.pos.x + fx * f + fz * s, this.pos.z + fz * f - fx * s)) continue;
      hit = true; hs = s; break;
    }
    let bld = !hit && (g.world.buildings.collide(nx, nz, 2.5, 1) || (g.world.sites && g.world.sites.collide(nx, nz, 2.5, 0.5)));
    // already in it (put in the water beside a harbour set's moored boat, as at Kaunakakai): a move that gets you out is
    // allowed — every move used to be refused, so the boat sat there for good
    if (bld) { const cur = g.world.buildings.collide(this.pos.x, this.pos.z, 2.5, 1) || (g.world.sites && g.world.sites.collide(this.pos.x, this.pos.z, 2.5, 0.5)); if (cur && (bld.depth || 0) <= (cur.depth || 0) + 0.01) bld = null; }
    if (hit || bld) {
      const imp = sp;
      this.speed *= -0.25; this.vel.multiplyScalar(-0.3); nx = this.pos.x; nz = this.pos.z;
      // glance off reefs and sandbars: turn the bow away from whichever side touched, so you slide off instead of sticking
      if (hit) { const side = hs !== 0 ? Math.sign(hs) : (this.blocked(nx + fx * 3 + fz * 2.5, nz + fz * 3 - fx * 2.5) ? 1 : -1); this.yaw -= side * Math.min(0.3, 0.06 + imp * 0.012); }
      if (imp > 6) { g.audio.thud(Math.min(1, imp / 25)); g.cam.shake = Math.min(1, imp / 30); g.fx.emit('splash', nx + fx * 4, 0.5, nz + fz * 4, 0, 3, 0, 10, 1.5); g.onBump && g.onBump(imp); }
      if (this.blocked(nx, nz)) { this.beachedT += dt; if (this.beachedT > 1.5) { this.beachedT = 0; g.respawn(this); return; } }
    } else this.beachedT = 0;
    // traffic boats
    const Wd = g.weather;
    if (Wd && Wd.storm > 0.05) { nx += Wd.wx * 0.04 * Wd.storm * dt; nz += Wd.wz * 0.04 * Wd.storm * dt; }   // a storm sets you downwind
    this.pos.x = nx; this.pos.z = nz;
    // buoyancy
    const wy = W.height(nx, nz), wb = W.height(nx + fx * 3, nz + fz * 3), ws = W.height(nx - fx * 3, nz - fz * 3);
    const wb2 = W.height(nx + fx * 6, nz + fz * 6), ws2 = W.height(nx - fx * 6, nz - fz * 6);
    const wl = W.height(nx + fz * 1.2, nz - fx * 1.2), wr = W.height(nx - fz * 1.2, nz + fx * 1.2);
    const plane = Math.min(0.45, Math.max(0, this.speed) * 0.01);
    // in time-lapse the trip runs several steps a frame and the boat meets the swell that many times faster: it rides it
    // smaller (×1/√ of the speed-up) and doesn't leave the water (v85: at ×5 it shook, hopping off every other wave)
    const calm = (g.timelapse || 1) > 1 ? 1 / Math.sqrt(g.timelapse) : 1;
    const span = Math.min(1, sp / 25), target = ((wy + wb + ws) / 3 * (1 - span * 0.5) + (wy + wb + ws + wb2 + ws2) / 5 * (span * 0.5)) * calm + plane;
    // less air (v85): it takes a sharper crest to leave the water, it leaves with half the climb (a metre or so at most),
    // comes down sooner, and at speed it follows the chop more smoothly. Flat out on a lively sea it was out of the water
    // 74% of the time, 28 hops a minute and one 18 m up; now about 7%, and a hop of over a metre every 13 s or so
    if (!this.air) {
      const sv = (target - this.y) / Math.max(dt, 1e-3);
      if (calm === 1 && sv - this.vy < -GRAV * dt * 2.4 && this.vy > 4.5 / R.swell && sp > 24) { this.air = true; this.vy = Math.min(this.vy * 0.5, 5); this.y += this.vy * dt; }   // (a hop: about a metre at most)
      else { this.vy = damp(this.vy, sv, 12 - 4 * span, dt); this.y = damp(this.y, target, 14 - 5 * span, dt); }
    } else {
      this.vy -= GRAV * 1.3 * dt; this.y += this.vy * dt;
      if (this.y - target < 0.35 && this.vy < 1.2 && this.vy > -2.5) { this.air = false; this.vy = damp(this.vy, 0, 10, dt); }   // skimming hops just stick to the chop
      else if (this.y <= target) { const imp = -this.vy; this.air = false; this.vy = 0; this.y = target; this.splashCD = this.splashCD || 0; if (imp > 4.5 && performance.now() > this.splashCD) { this.splashCD = performance.now() + 650; g.fx.emit('splash', nx, 0.3, nz, 0, 4, 0, 14, 2.5); g.audio.splash(Math.min(1, imp / 10)); if (imp > 5.5 && g.onBump) g.onBump(imp); } }
    }
    this.pos.y = this.y;
    const pt = Math.atan2(wb - ws, 6) * 0.8 * Math.min(1.2, R.swell * 0.4 + 0.6) * calm + (this.air ? -0.05 : 0.04 + 0.06 * I.throttle * Math.min(1, sp / 15) - 0.02 * Math.min(1, sp / 40) + (this.boosting ? 0.035 : 0));   // boost: the bow comes up
    this.pitch = damp(this.pitch, -pt, 6, dt);
    this.roll = damp(this.roll, Math.atan2(wr - wl, 2.4) * 0.8 * Math.min(1.2, R.swell * 0.4 + 0.6) * calm + I.steer * Math.min(1, sp / 20) * 0.22, 5, dt);
    if (Wd && Wd.storm > 0.3 && sp > 8 && !this.air && wb - wy > 0.25 && Math.random() < dt * 9)   // burying the bow in a big sea: green water and spray
      g.fx.emit('spray', nx + fx * 3.2, this.y + 0.8, nz + fz * 3.2, fx * sp * 0.35 + Wd.wx * 0.4, 4 + Math.random() * 3, fz * sp * 0.35 + Wd.wz * 0.4, 6, 1.3);
    // fx
    this.wakeT -= dt;
    if (sp > 3 && this.wakeT <= 0 && !this.air) {
      this.wakeT = 0.05;
      g.fx.emit('wake', nx - fx * 3.4, 0.08, nz - fz * 3.4, -fx * 2, 0, -fz * 2, 1, 0.6);
      if (sp > 10) for (const s of [-1, 1]) g.fx.emit('spray', nx + fx * 2.6 + fz * s * 1.2, 0.5, nz + fz * 2.6 - fx * s * 1.2, fz * s * 5 + fx * sp * 0.3, 2 + sp * 0.06, -fx * s * 5 + fz * sp * 0.3, 1, 0.5);
    }
    // boosting on the plane: a rooster tail of spray off the stern between the engines
    if (this.boosting && sp > 14 && !this.air && Math.random() < dt * 40) {
      const k = Math.min(1, (sp - 14) / 26);
      g.fx.emit('spray', nx - fx * 3.9, 0.4, nz - fz * 3.9, -fx * (4 + sp * 0.22) + (Math.random() - 0.5) * 1.5, 4 + k * 6 + Math.random() * 2, -fz * (4 + sp * 0.22) + (Math.random() - 0.5) * 1.5, 2, 0.9 + k * 0.8);
    }
    const P = this.obj.userData.props; if (P) for (const p of P) p.rotation.z += dt * (I.throttle > 0.05 ? 18 + sp * 2.2 : 4) * (this.speed < -0.5 ? -1 : 1);
    if (sp > 6) { this.safe.t += dt; if (this.safe.t > 1) { this.safe.t = 0; this.setSafe(); } }
    this.rpm = clamp(0.2 + Math.max(0, this.speed) / top * 0.8 * (0.5 + 0.5 * I.throttle), 0.15, 1.1);
    this.sync();
  }
  sync() { const o = this.obj; o.position.copy(this.pos); o.rotation.set(0, this.yaw, 0); o.userData.body.rotation.set(this.pitch, 0, this.roll, 'YXZ'); }
}
export { tmp, angDiff };
