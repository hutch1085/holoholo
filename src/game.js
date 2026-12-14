// Game controller: loop, vehicles, missions, discovery, fast travel, saves.
import { MP } from './mp/mp.js';
import { ContactShadow } from './vehicles/shadow.js';
import { WaterRouter } from './world/waterpath.js';
import * as THREE from 'three';
import { Bike, Heli, Boat } from './vehicles/vehicles.js';
import { ChaseCam } from './camera.js';
import { Traffic, People, Wildlife } from './npc.js';
import { Ambient } from './ambient.js';
import { Birds } from './birds.js';
import { Weather } from './weather.js';
import { Features } from './features.js';
import { Sights } from './sights.js';
import { Volcano } from './volcano.js';
import { Missions, REGION_NAME, REGION_ISLES, islesOf } from './missions.js';
import { UI, PAINTS } from './ui.js';
import { FX } from './fx.js';
import { lonLatToWorld, fmtMoney } from './core.js';
import { plain } from './text.js';
import { Coach } from './coach.js';
import { garageSave, rideOf, giftFor } from './garage.js';
import { STATIONS, RADIO_OFF, migrateRadio, liveDial, fitDial } from './radio.js';

const SAVE_KEY = 'holoholo_save_v1';
const RIDER_SHIRTS = ['#ff7f11', '#2ec4b6', '#ff4fa3', '#ffd60a'];
export function defaultSave(q) {
  return { v: 1, lessons: { auto: true }, cash: 500, missions: {}, honu: [], hubs: [], towns: [], sights: [], sightsV2: 1, islands: ['oahu'], lei: [], _isl: 1, upgrades: { bike: { engine: 0, handling: 0, boost: 0 }, heli: { engine: 0, handling: 0, boost: 0 }, boat: { engine: 0, handling: 0, boost: 0 } }, paint: { bike: PAINTS.bike[0], heli: PAINTS.heli[0], boat: PAINTS.boat[0] }, settings: { quality: q, units: 'mph', music: 0.75, mixV: 2, sfx: 0.85, timeFlow: 1, fps: false, vibrate: true, bigControls: false, timelapse: true }, last: null, radio: 0 };
}
export class Game {
  constructor(world, audio, input) {
    this.world = world; this.audio = audio; this.input = input; this.menu = 0; this.paused = false;
    const q = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && innerWidth < 1100) ? 0 : 2;
    this.save = this.load(q); this.upgrades = this.save.upgrades; this.radio = migrateRadio(this.save); this.liveMode = liveDial(); this.radio = this.save.radio = fitDial(this.radio, this.liveMode);
    this.objective = null; this.gps = null; this.waypoint = null; this.discT = 0; this.perf = { t: 0, n: 0, acc: 0 };
  }
  load(q) {
    let s = null; try { s = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { s = null; }
    const d = defaultSave(q);
    if (!s || s.v !== 1) return d;
    if (!s.lessons) s.lessons = { auto: false, news: true };   // a save from before the lessons: they're there to replay, not pushed on you
    const sightsOld = !s.sightsV2;   // (read before the defaults fill it in)
    for (const k in d) if (s[k] === undefined) s[k] = d[k];
    // places found before the names lost their kahakō ("Kāneʻohe" is now "Kaneʻohe"): keep them found, no second reward
    s.hubs = [...new Set(s.hubs.map(plain))]; s.towns = [...new Set(s.towns.map(plain))];
    for (const k in d.upgrades) s.upgrades[k] = Object.assign(d.upgrades[k], s.upgrades[k] || {});
    const mixV = s.settings && s.settings.mixV;   // read before the merge (the defaults carry the current mixV)
    s.settings = Object.assign(d.settings, s.settings || {});
    if (mixV !== 2) { if (s.settings.music === 0.55) s.settings.music = 0.75; s.settings.mixV = 2; }   // the old default radio level sat under the engine
    s.paint = Object.assign(d.paint, s.paint || {});
    // the story grew (12 chapters): Pupu on Niʻihau is its own chapter now — played already if you have the shells
    if (s.missions && s.missions.st_5 && !s.missions.st_n && (s.lei || []).includes('pupu')) s.missions.st_n = { ...s.missions.st_5 };
    garageSave(s);   // the Garage's rides (and the ones the story has given you already)
    // landmarks "found" before v63 were all credited at one spot in central Oʻahu (sights.js placed them before the map
    // was loaded): none was really seen, so the list starts over. (The $100s stay yours.)
    if (sightsOld) { s.sights = []; s.sightsV2 = 1; }
    if (!s._isl) {   // saves from before island progression: open every island this player has already been to
      const w = this.world, isl = new Set(s.islands || ['oahu']), reg = (x, z) => w.regionAt(x, z, 3000);
      for (const m of w.missionData.missions) if (s.missions[m.id]) isl.add(m.island);
      for (const h of w.pois.hubs) if (s.hubs.includes(h.name)) isl.add(reg(h.pos[0], h.pos[1]));
      for (const t of w.pois.towns) if (s.towns.includes(t.name)) isl.add(reg(t.pos[0], t.pos[1]));
      if (s.last) isl.add(reg(s.last.x, s.last.z));
      isl.delete(null); s.islands = [...isl]; s._isl = 1;
    }
    return s;
  }
  persist() { if (this.saveOff) return; try { const v = this.player; if (v && v.crashT <= 0) this.save.last = { x: v.pos.x, z: v.pos.z, y: v.pos.y, kind: v.kind, yaw: v.yaw }; this.save.radio = this.radio; if (!this.titleOn && this.world.sky) this.save.hour = Math.round(this.world.sky.hour * 100) / 100; localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); this.savedAt = Date.now(); this.saveErr = false; } catch (e) { this.saveErr = true; } }
  // Settings › Your game › Start over: a fresh game at the Carnival — the welcome card, the first ride, Chapter 1 —
  // keeping this device's graphics, sound and control settings and the multiplayer nickname. (The old "Reset save…" at
  // the foot of Settings wiped the save but left you where you were, mid-game.) The page reloads into it.
  startOver() {
    const s = this.save.settings, fresh = defaultSave(s.quality);
    for (const k of ['quality', 'shadows', 'fps', 'bigControls', 'vibrate', 'ground', 'units', 'music', 'sfx', 'mixV', 'musicStyle', 'nick', 'autoNick', 'mpNames']) if (s[k] !== undefined) fresh.settings[k] = s[k];
    fresh.radio = this.save.radio;
    return this.replaceSave(fresh);
  }
  // Settings › Your game › Restore: a backed-up game in place of this one (this device keeps its own graphics and controls)
  restoreSave(sv) {
    const cur = this.save.settings; sv.settings = sv.settings || {};
    for (const k of ['quality', 'shadows', 'fps', 'bigControls', 'vibrate']) if (cur[k] !== undefined) sv.settings[k] = cur[k];
    return this.replaceSave(sv);
  }
  replaceSave(sv) {
    this.saveOff = true;   // from here nothing writes this game back (the save when the page goes away would undo it)
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(sv)); } catch (e) { this.saveOff = false; return false; }
    setTimeout(() => location.reload(), 250); return true;
  }
  init() {
    const w = this.world, s = w.scene;
    this.fx = new FX(); s.add(this.fx.mesh);
    this.cam = new ChaseCam(w.camera, w);
    this.cam.ground = (x, z, y) => this.groundAt(x, z, y);
    this.traffic = new Traffic(this); s.add(this.traffic.group);
    this.people = new People(this); s.add(this.people.group);
    this.wildlife = new Wildlife(this); s.add(this.wildlife.group);
    this.ambient2 = new Ambient(this); s.add(this.ambient2.group);
    this.birds = new Birds(this); s.add(this.birds.group);
    this.features = new Features(this); s.add(this.features.group);
    this.sights = new Sights(this);
    this.volcano = new Volcano(this); s.add(this.volcano.group);
    this.weather = new Weather(this); s.add(this.weather.group); this.world.wind = this.weather;   // (the wind farms turn into its wind)
    this.missions = new Missions(this, w.missionData); s.add(this.missions.mk.group);
    // mission sets stand where the game really puts each stop (story legs snap to road / flat ground / water)
    w.sites.snap = (veh, x, z) => this.missions.snapFor(veh, x, z);
    // a harbour set that goes up after a job's boat was put down (its region's buildings still loading: a "Go there"
    // straight into Humpback Season on a busy machine): draw the sea route again round it, and if it went up on top of
    // the boat, out to open water
    w.sites.onStale = () => { this.boatRoute = null; const v = this.player; if (v && v.kind === 'boat' && this.world.boatSolidNear(v.pos.x, v.pos.z, 1.0)) this.respawn(v, true); };
    w.sites.roadSnap = (x, z) => { const r = this.findRoad(x, z); return r && Math.hypot(r.x - x, r.z - z) < 900 ? [r.x, r.z] : null; };
    this.missions.initWorld();
    this.ui = new UI(this);
    this.coach = new Coach(this);   // the step-by-step lessons (MENU › How to play)
    this.vehicles = {}; for (const k of ['bike', 'heli', 'boat']) this.vehicles[k] = this.makeRide(k, garageSave(this.save).ride[k]);
    this.headlight = new THREE.SpotLight(0xfff1d0, 0, 170, 0.44, 0.55, 1.0); this.headlight.position.set(0, 1.05, 0.9); this.headTarget = new THREE.Object3D(); this.headTarget.position.set(0, -0.6, 45);   // a beam that reaches down the road, not a puddle at the front wheel
    this.applySettings();
    // start position
    const L = this.save.last;
    if (L && w.regionAt(L.x, L.z)) {   // a helicopter is restored hovering (never parked on the sea); a bike keeps its level (bridge deck / tunnel)
      if (L.kind === 'heli') this.setVehicle('heli', L.x, L.z, L.yaw, true, Math.max(L.y || 0, Math.max(0, w.heights.h(L.x, L.z)) + 40));
      else this.setVehicle(L.kind, L.x, L.z, L.yaw, false, L.y || 0);
    }
    else { const [x, z] = lonLatToWorld(-157.8319391, 21.3028898); this.setVehicle('bike', x, z, 2.144); this.newcomer = true; }   // a first session starts at the Punahou Carnival, on Chamberlain Drive just inside the gate
    this.cam.snap();
    this.mp = new MP(this);   // multiplayer, when there's a server to talk to (mp/mp.js); single-player otherwise
  }
  // how you're playing — the title screen's choice, Settings › Game mode: Story or Free roam (both solo: no connection,
  // nobody else in the world), a Co-op party (your party only), or Ride with others (everyone online nearby). One save
  // for all four. Free roam is the story without Tutu calling or her pink pin; the story is still in MENU › Missions.
  get mode() { const m = this.save.settings.mode; return m === 'free' || m === 'coop' || m === 'open' ? m : 'story'; }
  get storyOn() { return this.mode !== 'free'; }
  setMode(m, party) {
    const got = this.mp ? this.mp.setMode(m, party) : (m === 'free' ? 'free' : 'story');   // (no server here: the solo modes only)
    this.save.settings.mode = got; this.persist(); this.guide = null;
    return got;
  }
  applySettings() {
    const s = this.save.settings;
    this.world.setQuality(s.quality); if (this.world.shadows) this.world.shadows.setEnabled(s.shadows !== false); this.traffic.setQuality(s.quality); this.people.setQuality(s.quality); this.ambient2 && this.ambient2.setQuality(s.quality); this.birds && this.birds.setQuality(s.quality);
    this.ui.unit = s.units; this.audio.setVol(s.music, s.sfx);
    document.getElementById('fps').style.display = s.fps ? '' : 'none';
    this.input.vibrate = s.vibrate !== false;
    if (this.touch) this.touch.el.classList.toggle('lg', !!s.bigControls);
  }
  // the radio: five stations named for their genre, then off. Changing station works mid-job too (your pick beats the job's score).
  // live stations: when the stream starts, the card loses its "tuning in"; if a station can't be reached, say so
  liveHook() {
    if (!this.audio.music) return;
    if (!this.cspHooked) {   // a page that blocks outside media (claude.ai's copy) can't play live stations: say so once, move on
      this.cspHooked = true;
      document.addEventListener('securitypolicyviolation', (e) => {
        const u = String(e.blockedURI || ''); if (!/^https?:/.test(u) || !STATIONS.some(s => s.live && s.prog.startsWith(u.split('?')[0].slice(0, 28)))) return;
        if (!this.liveBlocked) { this.liveBlocked = true; this.ui.toast('Live stations only play on the Holoholo website \u2014 here it\u2019s the game\u2019s own radio'); }
        if (this.radio < RADIO_OFF && STATIONS[this.radio].live) this.setRadio(0);
      });
    }
    this.audio.music.onLive = (s, url) => {
      const st = STATIONS.find(x => x.prog === url); if (!st || this.radio >= RADIO_OFF || STATIONS[this.radio] !== st) return;
      if (s === 'on') { const sg = document.querySelector('#station .sg'); if (sg) sg.textContent = `${st.call} · ${st.genre}`; }
      else if (s === 'fail') this.ui.toast(`Can\u2019t reach ${st.title} right now \u2014 its stream may be down. Try another station.`);
    };
  }
  // the next position on the dial; where the page isn't allowed to play outside streams (the claude.ai copy), skip the live band
  nextStation(i) {
    const live = this.liveMode && !this.liveBlocked;
    for (let k = 1; k <= STATIONS.length + 1; k++) { const j = (i + k) % (STATIONS.length + 1); if (j >= RADIO_OFF || !!STATIONS[j].live === live) return j; }
    return RADIO_OFF;
  }
  setRadio(i) {
    this.radio = i; this.persist(); if (!this.audio.music) return; this.liveHook();
    if (i >= RADIO_OFF) this.audio.music.stop(); else this.audio.music.switchTo(STATIONS[i].prog); this.ui.station(i >= RADIO_OFF ? null : STATIONS[i]); }
  resumeRadio() { if (!this.audio.music) return; if (this.radio >= RADIO_OFF) this.audio.music.stop(); else this.audio.music.switchTo(STATIONS[this.radio].prog); }
  setMenu(on) { this.menu = Math.max(0, this.menu + (on ? 1 : -1)); this.input.enabled = this.menu === 0 && !(this.missions && this.missions.st && (this.missions.st.phase === 'countdown' || this.missions.st.phase === 'look')); }
  pause(on) {
    if (on === this.paused) return; this.paused = on;
    const pv = document.getElementById('pause'); pv.classList.toggle('on', on); this.setMenu(on); if (on) pv._openT = performance.now();   // (a click outside the menu resumes: ui.closeOut)
    if (on) this.ui.tab('missions'); this.audio.music && this.audio.music.duck(on);
    // the menu's unstick button says what it will do for the vehicle you're on
    const u = document.getElementById('btnUnstick'), k = this.player && this.player.kind;
    if (on && u) u.textContent = k === 'heli' ? 'Back in the air' : k === 'boat' ? 'Back to open water' : 'Back on the road';
  }
  // ---------- vehicles ----------
  setVehicle(kind, x, z, yaw = 0, air = false, y = 0) {
    // which ride: a job's pick (missions.rideFor), or your own back after a job
    const want = (this.missions && this.missions.rideFor && this.missions.rideFor(kind)) || (this.rideBack && this.rideBack[kind]);
    if (this.rideBack) delete this.rideBack[kind];
    if (want && this.vehicles[kind] && this.vehicles[kind].rideId !== want && this.vehicles[kind] !== this.player) this.vehicles[kind] = this.makeRide(kind, want);
    else if (want && this.vehicles[kind] === this.player && this.player.rideId !== want) { const nv = this.makeRide(kind, want); if (this.player.obj.parent) this.world.scene.remove(this.player.obj); this.vehicles[kind] = nv; this.player = null; }
    const old = this.player;
    if (old && old.obj.parent) this.world.scene.remove(old.obj);
    const v = this.vehicles[kind];
    if (kind === 'heli') v.place(x, z, yaw, air ? Math.max(0, y - Math.max(0, this.world.heights.h(x, z))) : 0);
    else v.place(x, z, yaw, kind === 'bike' && y ? y : null);
    this.world.scene.add(v.obj); this.player = v; v.boost = Math.max(v.boost, 0.6);
    if (kind === 'bike') { v.obj.add(this.headlight); v.obj.add(this.headTarget); this.headlight.target = this.headTarget; }
    this.audio.setVehicle(kind); this.cam.snap(); this.touch && this.touch.setMode(kind);
    document.body.dataset.veh = kind;
  }
  // one of the Garage's rides (garage.js), in your paint
  makeRide(kind, id) {
    const c = this.save.paint[kind], r = rideOf(kind, id);
    return kind === 'bike' ? new Bike(this, c, RIDER_SHIRTS[0], r) : kind === 'heli' ? new Heli(this, c, '#f4f1de', r) : new Boat(this, c, '#f4f4f0', r);
  }
  repaint(kind, id) {
    const v = this.vehicles[kind], fresh = this.makeRide(kind, id || (v && v.rideId) || garageSave(this.save).ride[kind]);
    if (this.player === v) { this.vehicles[kind] = fresh; this.setVehicle(kind, v.pos.x, v.pos.z, v.yaw, kind === 'heli' && !v.landed, v.pos.y); }
    else this.vehicles[kind] = fresh;
  }
  // ride this one (free roam: your choice, kept; a job's pick: for the job only — see missions.js)
  useRide(kind, id, keep = true) {
    const G = garageSave(this.save); if (!G.own[kind].includes(id)) return false;
    if (keep) { G.ride[kind] = id; this.persist(); }
    if ((this.vehicles[kind] && this.vehicles[kind].rideId) !== id) this.repaint(kind, id);
    return true;
  }
  // the story hands you a ride (Kawika's trail bike, Noe's Sky Cam…): into the Garage, and say so. The one you finish the
  // chapter sitting on stays your ride (v89: Noe's rescue kit flown home to Tutu's, Aunty Keala's "keep my boat for
  // now"), so landing doesn't swap it back for Bo's
  storyGift(missionId) {
    const got = giftFor(this.save, missionId), G = garageSave(this.save);
    for (const [k, r] of got) {
      const on = !!this.player && this.player.kind === k && this.player.rideId === r.id;
      if (on) G.ride[k] = r.id;
      setTimeout(() => this.ui.toast(`New in your Garage: ${r.name}` + (on ? ' — it’s your ride now' : '')), 1800);
    }
    if (got.length) this.persist();
    return got;
  }
  netAt(x, z) { const r = this.world.regionAt(x, z, 2000); return r ? this.world.nets[r] : null; }
  nearestRoad(x, z, r, out, skipTunnel) { const n = this.netAt(x, z); if (!n) return -1; out.net = n; return n.nearest(x, z, r, 7, out, skipTunnel); }
  // ground under a vehicle: terrain, or a bridge deck / tunnel floor when the vehicle is on one
  groundAt(x, z, y, out, dir) {
    let t = this.world.heights.h(x, z);
    const net = this.netAt(x, z); const st = net && net.structs;
    if (out) { out.type = 0; out.s = null; }
    const pd = net && net.piers ? net.piers.at(x, z) : null;   // harbour pier decks: ride out onto them (not from under them)
    if (pd !== null && pd > t && (y == null || y > pd - 1.6)) t = pd;
    const bw = net && net.bw ? net.bw.at(x, z) : null;   // and along the top of a breakwater
    if (bw !== null && bw > t && (y == null || y > bw - 1.6)) t = bw;
    if (!st) return t;
    const s = st.at(x, z, y, dir);
    if (!s) return t;
    if (out) { out.type = s.type; out.s = s; }
    return s.type === 2 ? s.h : Math.max(t, s.h);
  }
  roadClass(res) { return res.net.ec[res.e]; }
  roadName(res) { const n = res.net.names[res.net.en[res.e]]; return n || ''; }
  findRoad(x, z, maxCls = 5) {
    const net = this.netAt(x, z); if (!net) return null; const r = {}, H = this.world.heights;
    const dry = (q) => H.h(q.x, q.z) > 0.4 && H.land(q.x, q.z) !== 0, out = (q) => ({ x: q.x, z: q.z, yaw: Math.atan2(q.dx, q.dz) });
    // streets first: the freeways are walled, so nobody gets dropped onto one when a street is anywhere near
    for (const R of [60, 250, 900, 3000, 9000]) if (net.nearest(x, z, R, maxCls, r, true, 1) >= 0 || (R >= 250 && net.nearest(x, z, R, maxCls, r, true) >= 0)) {
      if (dry(r)) return out(r);
      // the nearest road is a mole or causeway the terrain model has under water: widen out to the nearest dry stretch
      for (let rr = 15; rr <= 1500; rr += 15) {
        let best = null, bd = 1e18; const n = Math.max(8, Math.min(64, Math.round(rr / 10)));
        for (let k = 0; k < n; k++) { const a = k / n * 6.283, q = {}; if (net.nearest(x + Math.cos(a) * rr, z + Math.sin(a) * rr, 12, maxCls, q, true, 1) >= 0 && dry(q)) { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = q; } } }
        if (best) return out(best);
      }
      return out(r);
    }
    return null;
  }
  findWater(x, z) {
    const H = this.world.heights;
    const dock = (px, pz) => { const n = this.netAt(px, pz); return !!(n && n.piers && n.piers.at(px, pz, 8) !== null); };
    // (harbour basins carved from the map sit at about -1.4 m: deep enough for the boat, so a harbour hands it over inside, clear of the docks)
    const ok = (px, pz) => { if (H.land(px, pz) === 1 || H.h(px, pz, false) > -1.3 || this.world.buildings.collide(px, pz, 8, 1, true) || dock(px, pz) || this.world.boatSolidNear(px, pz, 7)) return false; for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; if (H.land(px + Math.cos(a) * 28, pz + Math.sin(a) * 28) === 1 || H.h(px + Math.cos(a) * 28, pz + Math.sin(a) * 28, false) > -0.8) return false; } return true; };
    if (ok(x, z)) return [x, z];
    for (let r = 40; r < 9000; r *= 1.25) for (let k = 0; k < 24; k++) { const a = k / 24 * 6.283; const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (ok(px, pz)) return [px, pz]; }
    return null;
  }
  // nearest water a boat can float in (looser than findWater, so small harbours count), searched in widening rings
  findWaterNear(x, z, maxR = 3000) {
    const H = this.world.heights, B = this.world.buildings;   // not inside a pier shed or a harbour building
    const ok = (px, pz) => { const pn = this.netAt(px, pz); if (H.land(px, pz) === 1 || H.h(px, pz, false) > -1.3 || B.collide(px, pz, 13, 1, true) || (pn && pn.piers && pn.piers.boatAt(px, pz, 9)) || (this.world.sites && this.world.sites.collide(px, pz, 9, 0.5)) || this.world.boatSolidNear(px, pz, 7)) return false; for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, qx = px + Math.cos(a) * 12, qz = pz + Math.sin(a) * 12; if (H.land(qx, qz) === 1 || H.h(qx, qz, false) > -0.5) return false; } return true; };   // (boatSolidNear: nor on a breakwater — Kihei's boat landed on one of the ramp's jetties and couldn't move)
    if (ok(x, z)) return [x, z];
    for (let r = 12; r <= maxR; r += Math.max(12, r * 0.08)) { const n = Math.min(96, Math.max(8, Math.round(6.283 * r / Math.max(12, r * 0.08)))); for (let k = 0; k < n; k++) { const a = k / n * 6.283, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (ok(px, pz)) return [px, pz]; } }
    return null;
  }
  // the way to open sea from (x, z): the longest clear run of water among 16 headings, a mile or so out along it
  openSea(x, z) {
    const H = this.world.heights, W = this.world; let best = null, bl = 0;
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a); let d = 30;
      for (; d < 3000; d += 40) { const px = x + dx * d, pz = z + dz * d; if (H.land(px, pz) === 1 || H.h(px, pz, false) > -0.6 || W.boatSolid(px, pz)) break; }
      if (d > bl) { bl = d; best = [x + dx * Math.min(d - 40, 1600), z + dz * Math.min(d - 40, 1600)]; }
    }
    return bl > 200 ? best : null;
  }
  // nearest flat, open ground for a helicopter to sit on
  findFlat(x, z, maxR = 400) {
    const H = this.world.heights, B = this.world.buildings;
    const ok = (px, pz) => { const h = H.h(px, pz); if (h < 1 || H.land(px, pz) === 0) return false; let lo = h, hi = h; for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, q = H.h(px + Math.cos(a) * 8, pz + Math.sin(a) * 8); lo = Math.min(lo, q); hi = Math.max(hi, q); } return hi - lo < 2.4 && lo > 0.5 && !B.collide(px, pz, 8, h + 1, true); };   // a skid-sized patch: narrow beaches and lawns count
    if (ok(x, z)) return [x, z];
    for (let r = 10; r <= maxR; r += Math.max(10, r * 0.1)) { const n = Math.min(72, Math.max(8, Math.round(6.283 * r / Math.max(10, r * 0.1)))); for (let k = 0; k < n; k++) { const a = k / n * 6.283, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (ok(px, pz)) return [px, pz]; } }
    return null;
  }
  // has the player actually arrived on this island (not just flown high over it or crossed its patch of ocean)?
  arrivedOn(v) {
    const H = this.world.heights, x = v.pos.x, z = v.pos.z;
    if (v.kind === 'boat') { for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; if (H.land(x + Math.cos(a) * 350, z + Math.sin(a) * 350) === 1) return true; } return false; }
    if (!(H.h(x, z) > 0.5 && H.land(x, z) !== 0)) return false;
    return v.kind === 'bike' || v.pos.y - H.h(x, z) < 300;
  }
  reachable(x, z) { const k = this.world.regionAt(x, z, 3000); return !k || this.save.islands.includes(k); }
  spawnBikeNear(x, z, yaw) { const r = this.findRoad(x, z); if (r) this.setVehicle('bike', r.x, r.z, yaw !== undefined && Math.cos(yaw - r.yaw) < 0 ? r.yaw + Math.PI : r.yaw); else this.setVehicle('bike', x, z, yaw || 0); }
  // the nearest places to get a helicopter (airport or named heliport) and a boat (harbor), for the minimap and the GPS line
  nearestPickups(v) {
    const P = this.world.pois, x = v.pos.x, z = v.pos.z, best = (list) => { let b = null, bd = 1e18; for (const h of list) { const d = (h.pos[0] - x) ** 2 + (h.pos[1] - z) ** 2; if (d < bd) { bd = d; b = h; } } return b ? { x: b.pos[0], z: b.pos[1], name: b.name, d: Math.sqrt(bd) } : null; };
    this.heliSpots ||= [...P.hubs.filter(h => h.type === 'airport'), ...P.helipads.filter(h => h.name)];
    this.harborSpots ||= P.hubs.filter(h => h.type === 'harbor');
    return { heli: best(this.heliSpots), boat: best(this.harborSpots) };
  }
  vehicleOffer(v) {
    const P = this.world.pois, H = this.world.heights, x = v.pos.x, z = v.pos.z;
    const near = (list, r, f) => list.find(h => (!f || f(h)) && Math.hypot(h.pos[0] - x, h.pos[1] - z) < r);
    if (v.kind === 'bike') {
      if (v.kmh() > 25) return null;
      if (near(P.hubs, 450, h => h.type === 'airport') || near(P.helipads, 90, h => !!h.name)) return { kind: 'heli', label: 'Take the helicopter' };
      if (near(P.hubs, 380, h => h.type === 'harbor') && this.findWater(x, z)) return { kind: 'boat', label: 'Take the boat' };
      return null;
    }
    if (v.kind === 'heli') return v.landed && !v.onWater && v.hspeed() < 3 ? { kind: 'bike', label: 'Ride the motorcycle' } : null;
    if (v.kind === 'boat') {
      if (v.kmh() > 12) return null;
      const harbor = near(P.hubs, 450, h => h.type === 'harbor');
      let shore = false; if (!harbor) for (let a = 0; a < 6.28 && !shore; a += 0.785) shore = H.h(x + Math.sin(a) * 45, z + Math.cos(a) * 45) > 0.6;
      return harbor || shore ? { kind: 'bike', label: 'Go ashore' } : null;
    }
    return null;
  }
  requestVehicle(kind) {
    if (this.missions.active) { this.ui.toast(this.touch ? 'Finish or quit the mission first (MENU › Missions)' : 'Finish or quit the mission first (Esc › Missions)'); return; }
    const v = this.player; if (!v || v.kind === kind && v.crashT <= 0) return;
    const x = v.pos.x, z = v.pos.z, H = this.world.heights;
    this.fade(() => {
      if (kind === 'bike') { const r = this.findRoad(x, z); if (!r) { this.ui.toast('No road nearby — fly closer to land'); return; } this.setVehicle('bike', r.x, r.z, Math.cos(v.yaw - r.yaw) < 0 ? r.yaw + Math.PI : r.yaw); }
      else if (kind === 'boat') {
        this.world.harbourReady(x, z);   // (the harbour's sets and moored hulls first: they're solid)
        const w = this.findWater(x, z); if (!w) { this.ui.toast('No water nearby'); return; }
        // point the bow down the longest clear run of water (in a marina: along the fairway, not at the next row of docks)
        const run = (a) => { let d = 0; for (; d < 200; d += 8) { const px = w[0] + Math.sin(a) * d, pz = w[1] + Math.cos(a) * d, n = this.netAt(px, pz); if (H.land(px, pz) === 1 || H.h(px, pz, false) > -0.6 || (n && n.piers && n.piers.at(px, pz, 3) !== null) || this.world.boatSolid(px, pz)) break; } return d; };
        const away = Math.atan2(w[0] - x, w[1] - z); let yaw = away, best = run(away) + 4;
        for (let k = 1; k < 16; k++) { const a = away + k / 16 * Math.PI * 2, d = run(a); if (d > best) { best = d; yaw = a; } }
        this.setVehicle('boat', w[0], w[1], yaw);
      }
      else { const over = H.isWater(x, z) && H.h(x, z) < 0; this.setVehicle('heli', x, z, v.yaw, over || v.kind === 'boat', over ? 35 : Math.max(H.h(x, z), 0)); }
      this.ui.toast({ bike: 'Motorcycle', heli: 'Helicopter', boat: 'Speedboat' }[kind] + ' ready');
    });
  }
  respawn(v, manual) {
    if (this.missions.active && !manual) { /* keep mission going */ }
    const H = this.world.heights;
    if (v.kind === 'bike') {
      // (service roads count: off the end of Kaunakakai Wharf you came back 500 m up the causeway, at the first "real" street)
      // (from an off-road safe point: the nearest road if there's one close by, else right where you last rode dry ground)
      const s = v.safe, q = this.findRoad(s.x, s.z, 6), r = q && (!s.off || Math.hypot(q.x - s.x, q.z - s.z) < 250) ? q : { x: s.x, z: s.z, yaw: s.yaw };
      // which way along the road: toward where you're going (the GPS line, else the objective), not just the way you
      // were facing when you went down — the Ala Wai reset used to point a new player back the way they came
      let want = s.yaw; const o = this.objective, t = o && (o.to || o);
      try { if (this.gps && this.gps.length >= 4) { const [ax, az] = WaterRouter.ahead(this.gps, r.x, r.z, 40); if (Math.hypot(ax - r.x, az - r.z) > 5) want = Math.atan2(ax - r.x, az - r.z); } else if (t && Math.hypot(t.x - r.x, t.z - r.z) > 30) want = Math.atan2(t.x - r.x, t.z - r.z); } catch (e) { /* keep the old heading */ }
      v.place(r.x, r.z, Math.cos(want - r.yaw) < 0 ? r.yaw + Math.PI : r.yaw);
    }
    else if (v.kind === 'boat') {
      let w = this.findWater(v.safe.x, v.safe.z) || this.findWater(v.pos.x, v.pos.z);
      // "Back to open water" (the button): out along the sea route to where you're going — or just to the open sea — and
      // pointing along it. It used to put a boat stuck inside Lahaina's harbour wall back in the same spot, facing the wall.
      // aground right where it was put in (a job's boat on a pier deck at Lahaina, behind Kihei's breakwater with the way
      // out unseen by the sea router): not back to the same pocket — out along the way you're going, like the button does
      const boxed = !manual && v.placedAt && Math.hypot(v.pos.x - v.placedAt.x, v.pos.z - v.placedAt.z) < 80;
      if (manual || boxed) {
        const here = this.findWaterNear(v.pos.x, v.pos.z, 600) || w, E = (this.missions.st && this.missions.st.dest) || this.waypoint || this.objective;
        const to = here && (E ? [E.x, E.z] : this.openSea(here[0], here[1]));
        if (here && to) { try { const [bx, bz, yaw] = this.missions.boatStart(here, to, 170); v.place(bx, bz, yaw); w = null; } catch (e) { /* the plain way below */ } }
      }
      if (w) v.place(w[0], w[1], v.safe.yaw);
    }
    else { const s = v.safe; v.place(s.x, s.z, s.yaw, Math.max(40, (s.y || 0) - Math.max(0, H.h(s.x, s.z)))); }
    v.obj.rotation.set(0, v.yaw, 0); this.cam.snap();
    if (manual) this.ui.toast('Back on track');
  }
  fade(fn, label) {
    const f = document.getElementById('fade'); if (label) f.querySelector('span').textContent = label; else f.querySelector('span').textContent = '';
    f.classList.add('on'); this.setMenu(true);
    setTimeout(async () => { try { await fn(); } catch (e) { console.error(e); } setTimeout(() => { f.classList.remove('on'); this.setMenu(false); }, 250); }, 380);
  }
  async ensureRegion(x, z) {
    const k = this.world.regionAt(x, z, 3000); if (!k) return;
    if (!this.world.regions[k]) await this.world.loadRegion(k);
  }
  // after a teleport: let the terrain around the (already placed) player build before the fade lifts
  async settle(ms = 7000) {
    const t0 = performance.now(), cam = this.world.camera;
    this.cam.snap();
    while (performance.now() - t0 < ms) {
      this.cam.update(1 / 60, this.player, this.input); this.world.terrain.update(cam.position);
      if (performance.now() - t0 > 250 && this.world.terrain.pending() < 2) break;
      await new Promise(r => setTimeout(r, 40));
    }
  }
  travelTo(x, z, kind, mission) {
    if (this.missions.active) { this.ui.toast('Not during a mission'); return; }
    if (!this.reachable(x, z)) { const k = this.world.regionAt(x, z, 3000); this.ui.toast(`Get to ${islesOf(k, 'or')} yourself first — fly or boat across once, then fast travel opens`); return; }
    this.fade(async () => {
      await this.ensureRegion(x, z);
      if (kind === 'boat') { const sp = mission && mission.spawn ? mission.spawn : this.findWater(x, z); if (sp) this.setVehicle('boat', sp[0], sp[1], 0); }
      else if (kind === 'heli') this.setVehicle('heli', x + 8, z + 8, 0);
      else { this.spawnBikeNear(x, z, 0); if (mission) this.bikeCloser(x, z); }
      this.world.water.invalidate();
      await this.settle();
    }, 'Holoholo…');
  }
  // a job's giver standing 50–60 m off the nearest road (Keola at Port Allen, Nohea at Honokohau): set the bike down on
  // the grass a few steps from them instead, so "Talk" comes up straight away
  bikeCloser(x, z) {
    const v = this.player, H = this.world.heights, B = this.world.buildings, S = this.world.sites; if (!v) return;
    const d = Math.hypot(v.pos.x - x, v.pos.z - z); if (d < 18) return;
    const ax = (v.pos.x - x) / d, az = (v.pos.z - z) / d;
    for (const r of [9, 12, 15, 18]) for (const da of [0, 0.5, -0.5, 1, -1]) {
      const c = Math.cos(da), sn = Math.sin(da), px = x + (ax * c - az * sn) * r, pz = z + (az * c + ax * sn) * r;
      if (H.land(px, pz) !== 1 || H.h(px, pz) < 0.3 || B.collide(px, pz, 2, 1, true) || (S && S.collide(px, pz, 1.6, 0.5))) continue;
      if (Math.abs(H.h(px + 2, pz) - H.h(px - 2, pz)) + Math.abs(H.h(px, pz + 2) - H.h(px, pz - 2)) > 2.4) continue;
      this.setVehicle('bike', px, pz, Math.atan2(x - px, z - pz)); return;
    }
  }
  // replay a finished story chapter: go to where it starts and hear the storyteller again (lei aren't given twice)
  replayChapter(c) {
    if (!c) return; if (this.missions.active) { this.ui.toast('Not during a mission'); return; }
    const L0 = c.legs[0], kind = L0.veh === 'boat' ? 'bike' : L0.veh;
    this.fade(async () => {
      await this.ensureRegion(c.at[0], c.at[1]);
      if (kind === 'heli') this.setVehicle('heli', c.at[0] + 8, c.at[1] + 8, 0); else this.spawnBikeNear(c.at[0], c.at[1], 0);
      this.world.water.invalidate(); await this.settle();
      setTimeout(() => this.ui.dialog({ giver: c.giver, pos: c.at.slice(), missions: [c], island: c.island, story: true }, (mm) => this.ui.briefing(mm, () => this.missions.start(mm))), 450);
    }, 'Holoholo…');
  }
  travelHub(h) {
    if (!this.save.hubs.includes(h.name)) { this.ui.toast('Visit ' + h.name + ' once to unlock fast travel there'); return; }
    this.fade(async () => {
      await this.ensureRegion(h.pos[0], h.pos[1]);
      if (h.type === 'airport') this.setVehicle('heli', h.pos[0], h.pos[1], 0);
      else if (h.water) this.setVehicle('boat', h.water[0], h.water[1], Math.atan2(h.water[0] - h.pos[0], h.water[1] - h.pos[1]));
      this.world.water.invalidate(); await this.settle(); this.ui.location(h.name, h.island);
    }, 'Traveling to ' + h.name + '…');
  }
  setWaypoint(x, z) {
    if (x === null) { this.waypoint = null; this.gps = null; return; }
    this.waypoint = { x, z };
    const v = this.player, net = this.netAt(v.pos.x, v.pos.z);
    this.waypointRoute = null;
    if (v.kind === 'bike' && net && net === this.netAt(x, z)) { const r = net.route(v.pos.x, v.pos.z, x, z); if (r) this.waypointRoute = r; }
    this.ui.toast('Waypoint set');
  }
  addCash(n, reason, silent) { this.save.cash += n; if (!silent) { this.audio.cash(); this.ui.toast(`+${fmtMoney(n)}${reason ? ' · ' + reason : ''}`); } this.persist(); }
  onCrash(reason, lake) { if (lake) return this.ui.flash('Splash! Into ' + (lake.n || (lake.k === 'l' ? 'the lake' : 'the river'))), this.missions.active && this.missions.onBump(60); const t = { water: 'Splash! Into the ocean', wall: 'Wipeout!', car: 'Crashed into traffic!', parked: 'Hit a parked car!', landing: 'Hard landing!', building: 'Hit a building!', ground: 'Crash landing!', aircraft: 'Mid-air collision!', grade: 'Too fast for the grade! Slow, low gear, easy on the brakes', tree: 'Hit a tree! The trunks are solid — steer round them' }[reason] || 'Wipeout!'; this.ui.flash(t); if (this.missions.active) this.missions.onBump(60); }
  onAir(t, imp) { if (t > 1.1) { const bonus = Math.round(t * 60); this.addCash(bonus, `Big air ${t.toFixed(1)}s`); } }
  onLand(v) { const pads = this.world.pois.helipads; for (const p of pads) if (Math.hypot(p.pos[0] - v.pos.x, p.pos[1] - v.pos.z) < 18) { if (!this._padT || performance.now() - this._padT > 60000) { this._padT = performance.now(); this.addCash(40, 'Helipad landing'); } break; } }
  onBump(imp) { this.missions.onBump(imp); }
  // ---------- per frame ----------
  frame(dt) {
    const w = this.world, I = this.input;
    const inMenu = this.menu > 0;
    const s = I.update(dt);
    // global keys
    if (!this.titleOn) {
      if (I.just('Escape', 'KeyP', 'PadStart')) { if (this.ui.map.open) this.ui.map.toggle(false); else if (!document.querySelector('#dialog.on,#results.on')) this.pause(!this.paused); }
      if (!inMenu || this.ui.map.open) { if (I.just('KeyM', 'PadBack')) this.ui.map.toggle(); }
      if (!inMenu) {
        // no switching vehicles at will any more: the game hands them out (see vehicleOffer)
        if (I.just('Digit1', 'Digit2', 'Digit3') && !this.offer) this.ui.toast('Helicopters wait at airports and helipads, boats at harbors — missions hand you the right one');
        if (I.just('KeyC', 'PadRB')) this.cam.cycle();
        if (I.just('KeyR')) this.respawn(this.player, true);
        if (I.just('KeyN')) this.setRadio(this.nextStation(this.radio));
        if (this.player.kind === 'heli' && this.player.bucket.on && !this.missions.active) { }
      }
    }
    const v = this.player, simDt = inMenu ? 0 : dt;
    if (!this.titleOn) { this.saveT = (this.saveT || 0) + dt; if (this.saveT > 30) { this.saveT = 0; this.persist(); } }   // keeps the clock (and where you are) saved
    if (!this.titleOn) this.playT = (this.playT || 0) + simDt;
    // time-lapse: once a heli or boat is in full open-ocean cruise, the crossing runs 5x faster (sim time, so mission clocks stay honest)
    let tl = 1;
    if (simDt > 0 && !this.titleOn && (v.cruise || 0) > 0.97 && (v.kind === 'heli' || v.kind === 'boat') && this.save.settings.timelapse !== false) {
      this.tlT = (this.tlT || 0) + dt;
      // the longer the crossing still ahead, the faster the clock runs (a 250 km flight home shouldn't take ten minutes)
      // (measured to where you're actually going: on a routed boat trip the objective is only the guide point 320 m
      // up the channel, so "far" never passed 25 km and boats never got the ×8)
      const o = this.objective, M = this.missions.active, D = M && this.missions.st && this.missions.st.dest, E = D || this.waypoint || o;
      const far = E ? Math.hypot(E.x - v.pos.x, E.z - v.pos.z) : 0;
      if (this.tlT > 2.5) {
        // a boat cruising a clear lane along a coast: ×3, and not on the run-in to the stop or in a race
        if (v.coastal) tl = 3;
        else {
          // ×5, ×8 past 40 km (a boat: 25 km), and for the longest trips (v87) ×12 past 70 km and ×20 past 110 km — a boat
          // ×12 past 45 km and ×16 past 70 km. Kahului to Kilauea is 205 km: 2½ minutes at ×8 for the open middle alone
          const fl = v.kind === 'heli' ? [110000, 20, 70000, 12, 40000, 8] : [70000, 16, 45000, 12, 25000, 8];
          tl = far > fl[0] ? fl[1] : far > fl[2] ? fl[3] : far > fl[4] ? fl[5] : 5;
          if (tl > 8) {
            // the island at the end of a long trip loads now, not 32 km out (at ×20 that's 15 seconds away), and nothing
            // goes past ×8 while an island's map is still coming in: you'd be over it before it was ready
            const W = this.world, rk = E && W.regionAt(E.x, E.z);
            if (rk && !W.regions[rk] && !W.loading.has(rk)) W.loadRegion(rk);
            if (W.loading.size) tl = 8;
          }
        }
        // never on the run-in to where you're going (the finale's last 2 miles went by at ×5 and you shot 4 miles past
        // the beach), and never in a race
        const sp = v.kind === 'heli' ? v.hspeed() : Math.abs(v.speed);
        if ((E && far < Math.max(v.kind === 'heli' ? 6000 : 3000, sp * 30)) || (M && M.type === 'race') || this.hazardT > 0) tl = 1;   // (and not through a story hazard: the ʻAlenuihaha's wind went by at ×5)
      }
    } else this.tlT = 0;
    if (tl > 1 && !this.save.tlHint) { this.save.tlHint = true; this.persist(); this.ui.toast(`Long crossing — time-lapse ×${tl}. Ease off the throttle to slow down.`); }
    this.timelapse = tl; if (this.hazardT > 0) this.hazardT -= dt;
    if (simDt > 0) for (let k = 0; k < tl; k++) v.update(simDt, s);
    // interactions
    if (!inMenu && !this.titleOn) {
      const sp = this.missions.nearSpot;
      if (!this.missions.active && sp && v.kmh() < 30 && v.crashT <= 0) {
        const ch = this.missions.chars[sp.giver];
        this.ui.prompt(`<b>E</b> Talk to ${ch.name}`, true);
        if (I.just('KeyE', 'PadA', 'Enter')) { this.audio.click(); this.ui.dialog(sp, (m) => this.ui.briefing(m, () => this.missions.start(m))); }
      } else if (!this.missions.active && v.crashT <= 0) {
        // vehicles come from the game: the helicopter at airports and helipads, the boat at harbors,
        // back on the motorcycle once you've landed or come ashore. Missions hand you the right one for each leg.
        this.offerT = (this.offerT || 0) - dt;
        if (this.offerT <= 0) { this.offerT = 0.25; this.offer = this.vehicleOffer(v); if (!this.pickT || performance.now() - this.pickT > 1000) { this.pickT = performance.now(); this.pickups = this.nearestPickups(v); } }
        const off = this.offer;
        if (off) { this.ui.prompt(`<b>E</b> ${off.label}`, true); if (I.just('KeyE', 'PadA', 'Enter', 'KeyV', 'PadY')) { this.audio.click(); this.offer = null; this.requestVehicle(off.kind); } }
        else if (v.kind === 'heli' && s.auto && !v.landed && !v.autoLand && v.hspeed() < 12 && v.alt < 300) { this.ui.prompt('<b>E</b> Land here', true); if (I.just('KeyE', 'PadA', 'Enter')) { this.audio.click(); v.autoLand = true; } }
      }
    }
    this.cam.update(dt, v, I);
    if (this.introFly) this.introSweep(dt, v);
    (this.cshadow ||= new ContactShadow(this.world.scene)).update(v, this.world);
    const focus = v.pos;
    // until chapter 1 is done the sun all but waits: the first ride (Carnival → Waikīkī by boat → over the Pali) should end around sunset, not in the dark
    // the day clock: a story chapter runs it at a quarter speed (a 15-minute chapter used to span nine hours, and four
    // chapters in a row reached their island in the dark), and the time-lapse fast-forwards the trip, not the sky
    let flow = this.titleOn ? 0.15 : this.save.settings.timeFlow * (this.save.missions && this.save.missions.st_p ? 1 : 0.15);
    if (this.missions.active && this.missions.active.story) flow *= 0.25;
    if (this.partyHold > 0) { this.partyHold -= dt; flow = 0; }   // (the finale's sunset on the beach stays a few minutes)
    const wl = Math.min(tl, 8);   // (v87: the world's own timers — the water, the sky's light, the build queues — and the sea life keep to ×8 at most; past that only the trip itself runs faster)
    w.update((simDt || dt * 0.25) * wl, focus, flow / wl);
    // behind a pause (the Menu, the map, a job's card, a talk) the sea life, the birds and the rain carry on at the sea's
    // own quarter speed (v85: they stopped dead while the water kept moving, so a whale caught mid-breach hung in the air
    // over a moving sea, and the rain stood still)
    const amb = simDt || dt * 0.25, go = simDt > 0;
    if (go) {
      this.traffic.update(simDt, focus, v.kind === 'bike' ? v : null);   // drivers stop for a downed rider too
      this.people.update(simDt, focus);
    }
    this.wildlife.update(amb * wl, focus);
    if (go) this.ambient2.update(simDt * Math.min(tl, 2), focus);
    this.birds.update(amb * Math.min(tl, 2), focus);
    if (go) {
      this.features.update(simDt * Math.min(tl, 2), focus);
      this.volcano.update(simDt * Math.min(tl, 2), focus);
    }
    this.weather.update(amb * Math.min(tl, 3), focus, w.camera.position);
    if (go) {
      for (let k = 0; k < tl; k++) this.missions.update(simDt);
      this.discover(simDt);
      this.sights.update(simDt);
    }
    if (this.mp) this.mp.update(dt);   // other players: where they are, the party, the host's missions
    // after a job lent you its pick of ride: yours again once you've stopped (landed, or sitting still)
    if (this.rideBack && this.rideBack[v.kind] && !this.missions.active && this.menu === 0 && (v.kind === 'heli' ? v.landed : Math.abs(v.speed) < 1.5) && v.crashT <= 0) { const id = this.rideBack[v.kind]; delete this.rideBack[v.kind]; this.repaint(v.kind, id); }
    // waypoint guidance in free roam
    if (!this.missions.active) {
      const gd = !this.waypoint && this.guide;
      this.objective = this.waypoint ? { x: this.waypoint.x, y: Math.max(0, w.heights.h(this.waypoint.x, this.waypoint.z)), z: this.waypoint.z, label: 'Waypoint' } : gd || null;
      this.gps = this.waypoint ? (this.waypointRoute && v.kind === 'bike' ? this.waypointRoute : null) : gd ? this.guideGps(v) : null;
      if (this.waypoint && Math.hypot(this.waypoint.x - v.pos.x, this.waypoint.z - v.pos.z) < 40) { this.ui.toast('Waypoint reached'); this.setWaypoint(null); }
    }
    this.guideBoat();
    this.ambient(simDt);
    this.weather.sound(inMenu || this.titleOn);
    this.fx.update(dt, w.sky.hemi.color);
    // night headlight
    this.headlight.intensity = v.kind === 'bike' ? w.sky.night * 260 : 0;
    // audio
    const H = w.heights; this.audio.listener.x = focus.x; this.audio.listener.z = focus.z;
    this.coastT = (this.coastT || 0) - dt; if (this.coastT <= 0) { this.coastT = 0.5; let n = 0; for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; if (H.isWater(focus.x + Math.cos(a) * 120, focus.z + Math.sin(a) * 120)) n++; } this.nearCoast = n > 0 && n < 8 && focus.y < 60 ? 1 : 0; }
    this.audio.night = w.sky ? w.sky.night || 0 : 0;      // birdsong by day
    this.audio.engine(v, s, dt, this.nearCoast || 0, inMenu && !this.ui.map.open && this.paused);
    this.ui.hud(dt);
    if (this.coach) this.coach.update(dt);
    w.render();
    I.endFrame();
    this.adapt(dt);
  }
  // boats: route the GPS line and the objective arrow round headlands and out of harbours
  guideBoat() {
    const v = this.player, o = this.objective;
    if (this.gps && this.gps === this.boatGps) this.gps = null;   // a sea route only lives as long as the objective it was drawn for
    this.boatGps = null;
    if (v.kind !== 'boat' || !o) { this.boatRoute = null; return; }
    const R = this.world.waterRouter || (this.world.waterRouter = new WaterRouter(this.world.heights, (x, z) => this.world.boatSolid(x, z)));
    const key = Math.round(o.x / 60) + ':' + Math.round(o.z / 60), now = performance.now();
    let rt = this.boatRoute;
    const off = rt && rt.f ? WaterRouter.ahead(rt.f, v.pos.x, v.pos.z, 0)[2] : 0;
    if (!rt || rt.key !== key || (off > 500 && now - rt.t > 4000)) {
      const f = R.route(v.pos.x, v.pos.z, o.x, o.z);
      rt = this.boatRoute = { key, t: now, f };
    }
    if (!rt.f || rt.f.length <= 4) return;               // open water straight ahead: nothing to add
    this.gps = this.boatGps = rt.f;
    const [ax, az] = WaterRouter.ahead(rt.f, v.pos.x, v.pos.z, 320);
    if (Math.hypot(o.x - v.pos.x, o.z - v.pos.z) > 400) this.objective = { x: ax, y: 0, z: az, label: o.label, guide: o.guide, to: o.to || { x: o.x, z: o.z } };   // (to: where it really is, for the distance readouts)
  }
  ambient(dt) {
    if (!dt) return;
    if (!this.vents) this.vents = [[-155.1060, 19.3880, 'steam'], [-155.2427, 19.4157, 'steam']].map(([lo, la, k]) => { const [x, z] = this.world.ll(lo, la); return { x, z, k, y: this.world.heights.raw(x, z, false) }; });
    const p = this.player.pos;
    for (const v of this.vents) {
      const d = Math.hypot(v.x - p.x, v.z - p.z); if (d > 12000) continue;
      if (Math.random() < dt * 6) this.fx.emit('steam', v.x + (Math.random() - 0.5) * 150, v.y + 20, v.z + (Math.random() - 0.5) * 150, 2, 7, 1, 1, 40);
      if (v.k === 'lava' && Math.random() < dt * (4 + this.world.sky.night * 14)) this.fx.emit('glow', v.x + (Math.random() - 0.5) * 220, v.y - 60 + Math.random() * 20, v.z + (Math.random() - 0.5) * 220, 0, 3, 0, 1, 30, [1.0, 0.35, 0.08]);
    }
  }
  flatPath(m) { if (!m._flat) { const f = new Float32Array(m.path.length * 2); m.path.forEach((p, i) => { f[i * 2] = p[0]; f[i * 2 + 1] = p[1]; }); m._flat = f; } return m._flat; }
  discover(dt) {
    this.discT -= dt; if (this.discT > 0) return; this.discT = 1;
    const v = this.player, P = this.world.pois;
    for (const t of P.towns) {
      if (t.cls === 'hamlet') continue;
      const d = Math.hypot(t.pos[0] - v.pos.x, t.pos[1] - v.pos.z);
      if (d < (t.cls === 'city' ? 1800 : 900)) {
        if (this.lastTown !== t.name) { this.lastTown = t.name; this.ui.location(t.name, t.island); }
        if (!this.save.towns.includes(t.name)) { this.save.towns.push(t.name); if (this.save.towns.length > 1) this.addCash(50, 'Discovered ' + t.name); }
        break;
      }
    }
    for (const h of P.hubs) if (!this.save.hubs.includes(h.name) && Math.hypot(h.pos[0] - v.pos.x, h.pos[1] - v.pos.z) < 900) { this.save.hubs.push(h.name); this.ui.toast('Fast travel unlocked: ' + h.name); this.persist(); }
    // islands open up when you actually get there
    const k = this.world.regionAt(v.pos.x, v.pos.z);
    if (k && !this.save.islands.includes(k) && this.arrivedOn(v)) {
      this.save.islands.push(k); this.persist();
      const n = this.missions.list.filter(m => m.island === k).length;
      this.ui.banner('Welcome to ' + (this.world.islandAt(v.pos.x, v.pos.z) || REGION_NAME[k]), (REGION_ISLES[k] || []).length > 1 ? `${n} new jobs on ${islesOf(k)}` : `${n} new jobs unlocked`, 'gold'); this.audio.success();
    }
    // free roam: a soft pink pin (and on the bike a GPS line) to wherever the story continues; Settings → Story guide hides it
    const M = this.missions, sp = M.storySpot; this.guide = null;
    if (sp && !M.active && this.storyOn && this.save.settings.guide !== false && this.reachable(sp.pos[0], sp.pos[1]) && Math.hypot(sp.pos[0] - v.pos.x, sp.pos[1] - v.pos.z) > 26) {   // (to where "Talk" comes up: it used to go at 60 m, leaving a new player at the Carnival with no distance and no line)
      const ch = M.chars[sp.giver]; this.guide = { x: sp.pos[0], y: sp.y || 0, z: sp.pos[1], label: 'Story · ' + (ch ? ch.name : 'next chapter'), guide: true };
    }
    // a brand-new player hears from Tutu a few seconds after landing, so the first ride has somewhere to go
    if (!this.save.intro && this.storyOn && sp && !M.active && this.menu === 0 && (this.playT || 0) > 4 && !this.introFly && !this.helpPending && !document.querySelector('#help.on') && !(this.coach && this.coach.holdCall())) {   // (after the opening sweep and the first riding steps, not on top of them)
      this.save.intro = true; this.persist();
      const ch = M.chars.s_tutu || M.chars[sp.giver];
      if (ch && !Object.keys(this.save.missions || {}).length && sp.missions[0] && sp.missions[0].chapter === 0)
        this.ui.call(ch, "Eh, {name|my baby}! Dis your Tutu. You at da Punahou Carnival? Good — eat one malasada fo' me. Your cousin Sophia stay working da malasada booth. Go find her — I get one big favor for ask you two.", this.save.settings.guide !== false ? 'Sophia is by the pink beam at the malasada booth, just up Chamberlain Drive' : '');
    }
    if (Math.random() < 0.2) this.persist();
  }
  // a first session's opening: the camera starts up over the Carnival, swings past the Ferris wheel and settles in
  // behind you (it ends early if you ride off)
  introSweep(dt, v) {
    const F = this.introFly, P = this.world.punahou, L = P && P.L, cam = this.world.camera;
    const now = performance.now(); F.t0 ||= now; F.t = (now - F.t0) / 1000; if (!F.p0) F.p0 = v.pos.clone();   // real time: a slow phone still gets a 7.5 s sweep
    // (then the welcome card: what the game is, what to do first, the controls — before the first lesson card)
    if (!L || F.t >= F.dur || v.pos.distanceTo(F.p0) > 12) { this.introFly = null; if (this.newcomer && !this.save.welcomed && this.coach) this.coach.welcome(); return; }
    const fr = L.rides.find(r => r.k === 'ferris') || { x: L.center[0], z: L.center[1] }, H = this.world.heights, gy = Math.max(0, H.h(fr.x, fr.z));
    if (!F.s) { const o = this.introPose(v); F.s = o.s; F.l = o.l; F.a = o.a; }
    const u = Math.min(1, F.t / F.dur), e = u * u * (3 - 2 * u), endP = cam.position.clone(), endL = new THREE.Vector3(v.pos.x, v.pos.y + 1.1, v.pos.z);
    // round the wheel first, then down to the bike
    const a = F.a - 1.4 * Math.min(1, u * 1.6), R = 78 - 30 * Math.min(1, u * 1.6), orbit = new THREE.Vector3(fr.x + Math.sin(a) * R, gy + 42 - 20 * Math.min(1, u * 1.6), fr.z + Math.cos(a) * R);
    const k = Math.max(0, (u - 0.45) / 0.55), ek = k * k * (3 - 2 * k);
    cam.position.copy(orbit.lerp(endP, ek)); cam.lookAt(F.l.clone().lerp(endL, ek));
  }
  // where the opening sweep starts: out from the Ferris wheel, 42 m up, looking at it (null until the fair's plan is in).
  // The title screen holds its camera here while the islands load (main.js, v86), so the sweep opens on ground that's in.
  introPose(v = this.player) {
    const P = this.world.punahou, L = P && P.L; if (!L || !v) return null;
    const fr = L.rides.find(r => r.k === 'ferris') || { x: L.center[0], z: L.center[1] }, gy = Math.max(0, this.world.heights.h(fr.x, fr.z));
    const a = Math.atan2(fr.x - v.pos.x, fr.z - v.pos.z) + 1.9;
    return { a, s: new THREE.Vector3(fr.x + Math.sin(a) * 78, gy + 42, fr.z + Math.cos(a) * 78), l: new THREE.Vector3(fr.x, gy + 11, fr.z) };
  }
  // bike GPS line for the story guide: routed once, re-routed only when you stray well off it
  guideGps(v) {
    const o = this.guide; if (!o || v.kind !== 'bike') return null;
    const now = performance.now(), key = Math.round(o.x) + ':' + Math.round(o.z);
    let r = this._gr, off = 0;
    if (r && r.f) { let b = 1e18; const f = r.f; for (let k = 0; k < f.length; k += 8) { const d = (f[k] - v.pos.x) ** 2 + (f[k + 1] - v.pos.z) ** 2; if (d < b) b = d; } off = Math.sqrt(b); }
    if (!r || r.key !== key || (now - r.t > 6000 && (!r.f || off > 220))) {
      const net = this.netAt(v.pos.x, v.pos.z); let f = null;
      if (net && net === this.netAt(o.x, o.z)) f = net.route(v.pos.x, v.pos.z, o.x, o.z) || null;
      r = this._gr = { key, t: now, f };
    }
    return r.f;
  }
  // the Settings ▸ Show performance readout: frame rate, the worst frames, resolution, what's drawn, memory and the GPU,
  // one screenshot's worth for a bug report from a phone
  perfText(avg) {
    const W = this.world, R = W.renderer, info = R.info, p = this.perf;
    const ft = (p.ft || []).slice().sort((a, b) => b - a), worst = ft.length ? ft[Math.floor(ft.length * 0.01)] : avg;
    if (!this._gpu) { try { const gl = R.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'); this._gpu = (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || '?'; } catch (e) { this._gpu = '?'; } this._gpu = String(this._gpu).replace(/^ANGLE \((.*)\)$/, '$1').slice(0, 60); }
    const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB JS' : '';
    const q = ['Low', 'Medium', 'High', 'Ultra'][this.save.settings.quality] || '?', c = R.domElement;
    const esc = (t) => String(t).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
    return `<b>${Math.round(1 / avg)} fps</b> · worst ${Math.round(worst * 1000)} ms · ${q} · ${c.width}×${c.height} (×${(W.dpr || 1).toFixed(2)})<br>`
      + `${Math.round(info.render.calls)} draws · ${(info.render.triangles / 1e6).toFixed(2)}M tris · ${info.memory.geometries} geo · ${info.memory.textures} tex${mem ? ' · ' + mem : ''}${this.autoDowned ? ' · auto-lowered ' + this.autoDowned + '×' : ''}<br>${esc(this._gpu)}`;
  }
  adapt(dt) {
    const p = this.perf; p.acc += dt; p.n++;
    (p.ft ||= []).push(dt); if (p.ft.length > 300) p.ft.shift();   // the last ~5 s of frame times, for the readout's worst frames
    if (p.acc > 2.5) {
      const avg = p.acc / p.n; p.acc = 0; p.n = 0;
      const el = document.getElementById('fps'); if (el.style.display !== 'none') el.innerHTML = this.perfText(avg);
      if (this.titleOn || this.menu !== 0 || window.__noAdapt) return;
      const W = this.world;
      // dynamic resolution first (sharp when the device can afford it), dropping the whole quality tier only as a last resort
      if (avg > 0.034 && W.dpr > W.dprMin) W.setDPR(W.dpr - 0.15);
      else if (avg < 0.021 && W.dpr < W.dprMax) W.setDPR(W.dpr + 0.1);
      p.slow = avg > 0.048 && W.dpr <= W.dprMin + 1e-3 ? (p.slow || 0) + 1 : 0;
      // already on the lowest tier: shadows are the next thing to give up
      if (p.slow >= 3 && this.save.settings.quality === 0 && this.save.settings.shadows !== false && !this.autoShadow) { p.slow = 0; this.autoShadow = true; this.save.settings.shadows = false; this.applySettings(); this.persist(); this.ui.toast('Shadows off for smoother play (Settings to change)'); }
      if (p.slow >= 3 && this.save.settings.quality > 0 && (this.autoDowned || 0) < 2) { p.slow = 0; this.save.settings.quality--; this.autoDowned = (this.autoDowned || 0) + 1; this.applySettings(); this.ui.toast('Graphics lowered for smoother play (Settings to change)'); }
    }
  }
}
