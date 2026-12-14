// Mission system + 3D markers (beams, rings, buoys, fires, victims, collectibles).
import * as THREE from 'three';
import { fmtTime, disposeDeep } from './core.js';
import { computePar } from './tuning.js';
import { makeBike, makeHeli, makeBoat } from './vehicles/models.js';
import { makeTurtle } from './vehicles/critters.js';
import { bikeProfile } from './tuning.js';
import { WaterRouter } from './world/waterpath.js';
import { shadowize } from './world/shadows.js';
import { makeGiverCharacter } from './vehicles/cast.js';
import { VB, PROP_MAT, outriggerCanoe, paddle, canopy, cooler } from './world/props.js';
import { garageSave, bestRide, RIDES, rideOf } from './garage.js';
import { Hazards } from './hazards.js';

const VCOL = { bike: '#ff8a3d', heli: '#3dd6ff', boat: '#5cff9d', photo: '#d58cff', gold: '#ffd23d', drop: '#ffe14a', fire: '#ff4d2e' };
export const VNAME = { bike: 'Motorcycle', heli: 'Helicopter', boat: 'Speedboat' };
export const TNAME = { race: 'Race', delivery: 'Delivery', ferry: 'Ferry run', rescue: 'Rescue', photo: 'Photo tour', fire: 'Firefight', spot: 'Wildlife', multi: 'Relay', story: 'Story' };
// the eight island lei of Tutu's story (official island lei/colours)
export const LEI = [
  { id: 'ilima', name: 'ʻIlima', isl: 'Oʻahu', c: '#ffb52e' }, { id: 'kukui', name: 'Kukui', isl: 'Molokaʻi', c: '#a8d672' },
  { id: 'kaunaoa', name: 'Kaunaʻoa', isl: 'Lanaʻi', c: '#ff8a2a' }, { id: 'lokelani', name: 'Lokelani', isl: 'Maui', c: '#ff6fa8' },
  { id: 'hinahina', name: 'Hinahina', isl: 'Kahoʻolawe', c: '#cdd6de' }, { id: 'lehua', name: 'Lehua', isl: 'Hawaiʻi', c: '#e3262f' },
  { id: 'mokihana', name: 'Mokihana', isl: 'Kauaʻi', c: '#7fa83a' }, { id: 'pupu', name: 'Pupu', isl: 'Niʻihau', c: '#f4ede0' },
];
export const REGION_NAME = { oahu: 'Oʻahu', maui: 'Maui Nui', hawaii: 'Hawaiʻi Island', kauai: 'Kauaʻi & Niʻihau' };
export const REGION_SUB = { oahu: '', maui: 'Maui · Molokaʻi · Lanaʻi', hawaii: '', kauai: 'Kauaʻi · Niʻihau' };
// the region's islands in a sentence: "Maui, Molokaʻi and Lanaʻi", or with 'or' (v84: messages said "Maui Nui", a name
// for the region, where a player thinks of the island)
export const REGION_ISLES = { oahu: ['Oʻahu'], maui: ['Maui', 'Molokaʻi', 'Lanaʻi'], hawaii: ['Hawaiʻi Island'], kauai: ['Kauaʻi', 'Niʻihau'] };
export function islesOf(k, conj = 'and') { const L = REGION_ISLES[k] || [REGION_NAME[k] || '']; return L.length < 2 ? L[0] : L.slice(0, -1).join(', ') + ' ' + conj + ' ' + L[L.length - 1]; }
const STORY_COL = '#ff4fa3';
// legs: a vehicle's word for "go there"
const LEGVERB = { bike: 'Ride to', heli: 'Fly to', boat: 'Take the boat to' };
const PAR = { bike: 34, heli: 80, boat: 40 };

function beamMat(color) {
  return new THREE.ShaderMaterial({
    uniforms: { uC: { value: new THREE.Color(color) }, uT: { value: 0 }, uA: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `#include <common>
      #include <logdepthbuf_pars_vertex>
      varying float vY; varying float vH; varying vec3 vWP; void main(){ vY = uv.y; vH = position.y * length(modelMatrix[1].xyz); vWP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `#include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec3 uC; uniform float uT; uniform float uA; varying float vY; varying float vH; varying vec3 vWP; void main(){
      #include <logdepthbuf_fragment>
      // fade out up close: standing in a beam (arriving at a storyteller) used to tint the whole screen pink
      // and the bottom 10 m fades in: a stop's beam on the road ahead was a wall of yellow over the road, cars and kerb (playtest)
      float a = (1.0 - vY) * (0.55 + 0.25 * sin(uT * 3.0 - vY * 20.0)) * uA * smoothstep(9.0, 36.0, distance(vWP, cameraPosition)) * smoothstep(0.5, 10.0, vH); gl_FragColor = vec4(uC * a, a); }`,
  });
}
export class Markers {
  constructor(game) {
    this.g = game; this.group = new THREE.Group(); this.t = 0;
    this.beamGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true); this.beamGeo.translate(0, 0.5, 0); this.beamGeo.userData.shared = true;
    this.ringGeo = new THREE.TorusGeometry(1, 0.07, 10, 40); this.ringGeo.userData.shared = true;
    this.mats = {}; this.items = [];
  }
  mat(c) { if (!this.mats[c]) { this.mats[c] = beamMat(c); this.mats[c].userData.shared = true; } return this.mats[c]; }
  // slim: the beam narrows as you come in (to 30% inside 90 m): marking a stop from across town, not filling the road in front
  beam(color, r = 3, h = 500, slim = false) { const m = new THREE.Mesh(this.beamGeo, this.mat(color)); m.scale.set(r, h, r); m.frustumCulled = false; m.renderOrder = 6; if (slim) m.userData.slim = r; this.group.add(m); return m; }
  // flat: a ring lying on the ground round a stop: a thin band (0.35 m) whatever its size. Scaled from the shared torus its tube
  // grew with the ring: 3 m of solid yellow across the road for a 22 m stop
  ring(color, R, flat = false) {
    const m = new THREE.Mesh(flat ? new THREE.TorusGeometry(R, 0.35, 6, 72) : this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: flat ? 0.75 : 0.85, depthWrite: false }));
    if (!flat) m.scale.setScalar(R); m.renderOrder = 6; this.group.add(m); return m; }
  remove(o) { if (o) { this.group.remove(o); disposeDeep(o); } }
  update(dt) {
    this.t += dt; for (const k in this.mats) this.mats[k].uniforms.uT.value = this.t;
    const v = this.g.player; if (!v) return;
    for (const m of this.group.children) { const r0 = m.userData.slim; if (!r0) continue; const d = Math.hypot(m.position.x - v.pos.x, m.position.z - v.pos.z), k = 0.3 + 0.7 * Math.min(1, Math.max(0, (d - 90) / 360)); m.scale.x = m.scale.z = r0 * k; }
  }
}

const lakeName = (n) => !n ? 'the pond' : /reservoir|lake|pond|loko|fishpond|pool/i.test(n) ? n.replace(/^(the )?/i, '') : n + ' (pond)';

export class Missions {
  constructor(game, data) {
    this.g = game; this.list = data.missions; this.chars = data.chars; this.byId = new Map(this.list.map(m => [m.id, m]));
    this.hz = new Hazards(game);
    this.story = (data.story || []).slice().sort((a, b) => a.chapter - b.chapter); for (const m of this.story) this.byId.set(m.id, m);
    if (this.story.length) this.story[this.story.length - 1].finale = true;   // (its card says "Finale", not "Chapter 12")
    this.storySpot = null;
    this.mk = new Markers(game); this.active = null; this.st = null;
    // giver spots: group co-located missions
    this.spots = [];
    for (const m of this.list) {
      let s = this.spots.find(s => s.giver === m.giver && Math.hypot(s.pos[0] - m.at[0], s.pos[1] - m.at[1]) < 160);
      if (!s) { s = { giver: m.giver, pos: m.at, missions: [], island: m.island }; this.spots.push(s); }
      s.missions.push(m);
    }
    this.honu = []; this.honuMat = new THREE.MeshStandardMaterial({ color: '#ffcc33', metalness: 0.9, roughness: 0.25, emissive: '#6a4a00', emissiveIntensity: 0.6 });
    this.honuT = 0;
  }
  // ---------- giver NPCs & beams ----------
  initWorld() {
    const g = this.g, H = g.world.heights;
    for (const s of this.spots) {
      const y = H.h(s.pos[0], s.pos[1]);
      const ch = this.chars[s.giver];
      const npc = this.makeGiver(ch); npc.position.set(s.pos[0] + 3, y, s.pos[1] + 3); this.mk.group.add(npc); s.npc = npc;
      const v = s.missions[0].vehicle;
      s.beam = this.mk.beam(VCOL[v], 2.6, 380, true); s.beam.position.set(s.pos[0], y, s.pos[1]);
      s.y = y;
    }
    this.refreshStory();
  }
  // ---------- progression ----------
  unlocked(island) { return !island || this.g.save.islands.includes(island); }
  regionOf(x, z) { return this.g.world.regionAt(x, z, 3000); }
  // where a helicopter sets down: up on the roof when the pad is up there (Queen's), else on the ground
  // where one-stick flying sets down: the ring, plus the deck height when the pad is up on a roof
  landAt(D) { const gy = Math.max(0, this.g.world.heights.h(D.x, D.z)); return { x: D.x, z: D.z, r: D.r, top: D.y > gy + 2.5 ? D.y : undefined }; }
  padY(x, z) { const W = this.g.world, gy = Math.max(0, W.heights.h(x, z)), rt = W.buildings.roofAt(x, z, true), sp = W.sites && W.sites.padTop ? W.sites.padTop(x, z) : -1e9; return Math.max(rt > gy + 2.5 ? rt : gy, sp); }
  // once the pad's own roof has loaded in (the job may have started an island away), lift its beam and ring onto it
  padCheck(D, px, pz) {
    if (!D || !D.pad || D.padOk || Math.hypot(D.x - px, D.z - pz) > 2500 || !this.regionReady(D.x, D.z)) return;
    D.padOk = true; const y = this.padY(D.x, D.z);
    if (Math.abs(y - D.y) > 0.5) { D.y = y; for (const [o, dy] of D.marks || []) o.position.y = y + dy; }
  }
  // A bike race's line on the map: the course from the last checkpoint through the next two, not the whole loop.
  // Out-and-back courses (Poʻipū runs out to Spouting Horn and back past its own start) drew both directions on top of
  // each other, and anything following the line could take the way home too early. Each checkpoint's place along the
  // course is found in order, so the out leg and the back leg never get mixed up
  raceLine(m, cp) {
    const P = m.path, C = m.checkpoints;
    if (!m._cpI) {
      const I = []; let from = 0;
      for (const c of C) {
        let best = from, bd = Infinity;
        for (let i = from; i < P.length; i++) { const d = (P[i][0] - c[0]) ** 2 + (P[i][1] - c[1]) ** 2; if (d < bd) { bd = d; best = i; } if (bd < 400 && d > bd * 9 + 3600) break; }
        I.push(best); from = best;
      }
      m._cpI = I; m._lines = [];
    }
    if (!m._lines[cp]) {
      const a = cp > 0 ? m._cpI[cp - 1] : 0, b = m._cpI[Math.min(cp + 1, C.length - 1)], n = Math.max(2, b - a + 1), f = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { const q = P[Math.min(P.length - 1, a + i)]; f[i * 2] = q[0]; f[i * 2 + 1] = q[1]; }
      m._lines[cp] = f;
    }
    return m._lines[cp];
  }
  // a boat's drop-off out where a boat can float (Mānele's was on the quay, Maunalua Bay's on the reef flat, the sandbar's
  // on the sand): once its water has loaded in, move it to the nearest spot a boat reaches (0.8 m of water, clear of piers
  // and sheds), beam and ring with it
  waterCheck(D, px, pz) {
    if (!D || !D.boat || D.waterOk || Math.hypot(D.x - px, D.z - pz) > 3000 || !this.regionReady(D.x, D.z)) return;
    D.waterOk = true;
    const g = this.g, H = g.world.heights, B = g.world.buildings;
    const pt = (x, z, d) => H.land(x, z) !== 1 && H.h(x, z, false) < d && !g.world.boatSolid(x, z);
    // deep enough under it, clear water a boat-length round it, and most of the ring itself open (Maunalua Bay's was a
    // deep spot in the reef flat: the boat touched bottom 39 m short of it, all the way round)
    const ok = (x, z) => {
      if (!pt(x, z, -0.8) || B.collide(x, z, 6, 1, true)) return false;
      let open = 0;
      for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); if (!pt(x + c * 10, z + s * 10, -0.5)) return false; if (pt(x + c * 22, z + s * 22, -0.4)) open++; }
      return open >= 6;
    };
    if (ok(D.x, D.z)) return;
    for (let r = 6; r <= 400; r += 6) for (let k = 0, n = Math.max(8, Math.round(r / 3)); k < n; k++) {
      const a = k / n * Math.PI * 2, x = D.x + Math.cos(a) * r, z = D.z + Math.sin(a) * r;
      if (!ok(x, z)) continue;
      D.x = x; D.z = z; for (const [o] of D.marks || []) { o.position.x = x; o.position.z = z; } return;
    }
  }
  regionReady(x, z) { const W = this.g.world, k = W.regionAt(x, z, 3000); return !k || !!(W.regions[k] && W.nets[k] && W.bldReady.has(k)); }   // terrain, roads and building footprints all in
  nextChapter() { return this.story.find(m => !this.g.save.missions[m.id]) || null; }
  // the next chapter's storyteller stands at a pink beam; only one chapter is offered at a time
  refreshStory() {
    const g = this.g, H = g.world.heights, next = this.nextChapter(), s = this.storySpot;
    if (s && s.missions[0] === next) return;
    if (s) { this.mk.group.remove(s.npc); disposeDeep(s.npc); this.mk.remove(s.beam); }
    this.storySpot = null;
    if (!next) return;
    const npc = this.makeGiver(this.chars[next.giver]); this.mk.group.add(npc);
    const beam = this.mk.beam(STORY_COL, 4, 1100, true);
    this.storySpot = { giver: next.giver, pos: next.at.slice(), missions: [next], island: next.island, story: true, npc, beam, y: 0, snapped: false };
    this.placeSpot(this.storySpot);
  }
  // stand the storyteller on the nearest road once that island's roads are loaded (bikes can always reach them)
  placeSpot(s) {
    const g = this.g, H = g.world.heights, m = s.missions[0];
    if (!s.snapped && this.regionReady(m.at[0], m.at[1])) { const r = m.nosnap ? null : g.findRoad(m.at[0], m.at[1]); if (r && Math.hypot(r.x - m.at[0], r.z - m.at[1]) < 900) s.pos = [r.x, r.z]; s.snapped = true; }
    s.y = Math.max(0, H.h(s.pos[0], s.pos[1]));
    // a chapter can stand its storyteller somewhere particular (Sophia at the malasada booth), facing the beam
    const np = m.npcAt; s.npc.position.set(np ? np[0] : s.pos[0] + 2.5, np ? Math.max(0, H.h(np[0], np[1])) : s.y, np ? np[1] : s.pos[1] + 2.5);
    if (np) s.npc.rotation.y = Math.atan2(s.pos[0] - np[0], s.pos[1] - np[1]);
    s.beam.position.set(s.pos[0], s.y, s.pos[1]);
  }
  // mission characters: sculpted people (see vehicles/people.js), arms on shoulder pivots so they can wave
  makeGiver(ch) { return makeGiverCharacter({ ...ch, hairStyle: ch.hairStyle || (ch.hair === 'short' ? 'short' : undefined) }); }
  medalOf(m) { return this.g.save.missions[m.id] || null; }
  // par = a strong but human run, worked out from the route and the vehicle's limits (see tuning.js)
  par(m) { if (m._par) return m._par; const p = computePar(m, this.g.world); if (!m._rough) m._par = p; m._rough = false; return p; }
  timeLimit(m) {
    const p = this.par(m);
    if (m.type === 'race') return p * 1.75;
    if (m.type === 'delivery' || m.type === 'ferry' || m.type === 'multi') return p * (m.special === 'melt' || m.special === 'warm' || m.special === 'cold' ? 1.7 : 2);
    if (m.type === 'rescue') return Math.max(p * 2.2, 240);
    if (m.type === 'fire') return Math.max(p * 2.2, 360);
    if (m.type === 'spot') return Math.max(p * 2.5, 480);
    return 0;
  }
  medalFor(m, t) {
    const f = t / this.par(m);
    if (f <= 1) return 'gold';
    if (m.type === 'race') return f <= 1.18 ? 'silver' : f <= 1.4 ? 'bronze' : null;
    return f <= 1.3 ? 'silver' : 'bronze';
  }

  // ---------- per frame ----------
  update(dt) {
    const g = this.g, v = g.player; this.mk.update(dt);
    // the finale's family stays on the beach a while after the story ends (until you leave, or ten minutes)
    if (this.party) { const P = this.party; P.t -= dt; if (P.t <= 0 || Math.hypot(P.x - v.pos.x, P.z - v.pos.z) > 700) { for (const o of P.objs) this.mk.remove(o); this.party = null; } }
    if (this.extras) { const X = this.extras; X.t -= dt; if (X.list) this.animMantas(dt, X); if (X.t <= 0 || Math.hypot(X.x - v.pos.x, X.z - v.pos.z) > 1500) { for (const o of X.objs) this.mk.remove(o); this.extras = null; } }
    // giver beams & prompts
    let near = null;
    this.yT = (this.yT || 0) - dt;
    const fixY = this.yT <= 0; if (fixY) this.yT = 1.5;
    const ss = this.storySpot;
    if (ss && fixY && (!ss.snapped || !ss.yOk)) { this.placeSpot(ss); ss.yOk = ss.snapped && this.regionReady(ss.pos[0], ss.pos[1]); }
    for (const s of ss ? this.spots.concat(ss) : this.spots) {
      const d = Math.hypot(s.pos[0] - v.pos.x, s.pos[1] - v.pos.z);
      const vis = !this.active && (s.story || this.unlocked(s.island));
      // (the storyteller also gives side jobs nearby — Noe at Kapalua: one of her, the one with the story, not two)
      const twin = !s.story && ss && ss.giver === s.giver && Math.hypot(ss.pos[0] - s.pos[0], ss.pos[1] - s.pos[1]) < 400;
      s.beam.visible = vis; s.npc.visible = vis && d < 2500 && !twin;
      // an NPC placed before its island's terrain detail loaded: settle it on the real ground once it's near
      if (fixY && !s.story && !s.yOk && d < 3000 && this.regionReady(s.pos[0], s.pos[1])) { s.y = Math.max(0, this.g.world.heights.h(s.pos[0], s.pos[1])); s.npc.position.y = s.y; s.beam.position.y = s.y; s.yOk = true; }
      if (vis) { s.beam.material.uniforms.uA.value = Math.min(1, Math.max(s.story ? 0.4 : 0.15, 1 - d / (s.story ? 60000 : 30000))); s.npc.rotation.y = Math.atan2(v.pos.x - s.npc.position.x, v.pos.z - s.npc.position.z); s.npc.userData.setWave(d < 60 ? 1 : 0); }
      if (vis && d < (s.story ? 30 : 24) && Math.abs(v.pos.y - s.y) < 30) near = s;
    }
    this.nearSpot = near;
    if (!this.active) { this.updateHonu(dt); return; }
    this.updateActive(dt);
    this.updateHonu(dt);
  }
  updateHonu(dt) {
    const g = this.g, v = g.player, H = g.world.heights;
    this.honuT -= dt;
    if (this.honuT <= 0) {
      this.honuT = 1;
      this.honuNear = 1e9;
      for (const c of g.world.pois.collectibles) {
        if (g.save.honu.includes(c.id)) continue;
        const d = Math.hypot(c.pos[0] - v.pos.x, c.pos[1] - v.pos.z);
        if (d < this.honuNear) { this.honuNear = d; this.honuNearC = c; }
        let h = this.honu.find(o => o.c === c);
        if (d < 1200 && !h && !c.nudged && g.world.landmarks && g.world.landmarks.items) {   // a honu on a landmark's spot hung inside it (Kīlauea Lighthouse's was half in the tower): beside it instead
          c.nudged = true; for (const it of (g.world.landmarks && g.world.landmarks.items) || []) { const dx = c.pos[0] - it.x, dz = c.pos[1] - it.z, dd = Math.hypot(dx, dz), R = (it.clear || 6) + 7;
            if (dd < R) { const ux = dd > 0.5 ? dx / dd : 0.6, uz = dd > 0.5 ? dz / dd : 0.8; c.pos = [it.x + ux * R, it.z + uz * R]; } }
        }
        if (d < 1200 && !h) { const o = makeTurtle(); o.traverse(m => { if (m.isMesh) m.material = this.honuMat; }); o.scale.setScalar(3); const y = Math.max(H.h(c.pos[0], c.pos[1]), 0) + 3.5; o.position.set(c.pos[0], y, c.pos[1]); const b = this.mk.beam('#ffd34d', 1.6, 70); b.position.set(c.pos[0], y - 3, c.pos[1]); b.visible = false; this.mk.group.add(o); this.honu.push({ c, o, b, y }); }   // (b: a thin gold glow over it once you're close — trees and roofs hid the turtle)
        else if (d > 1500 && h) { this.mk.group.remove(h.o); disposeDeep(h.o); this.mk.remove(h.b); this.honu.splice(this.honu.indexOf(h), 1); }
      }
    }
    // warmer / colder: a soft ping that quickens as you close in on an unfound Golden Honu
    this.pingT = (this.pingT || 0) - dt;
    const hn = this.honuNear || 1e9;
    if (hn < 900 && this.pingT <= 0 && !g.menu) { this.pingT = 0.35 + 2.4 * hn / 900; g.audio.tone('sine', 1568, 1568, 0.07, 0.035 + 0.07 * (1 - hn / 900)); }
    for (const h of this.honu) if (h.b) h.b.visible = Math.hypot(h.c.pos[0] - v.pos.x, h.c.pos[1] - v.pos.z) < 260;
    // the first time one is near: say what the chip is (a new player saw "Warmer… Hot!" for two hours and never knew)
    if (hn < 900 && !g.save.honuHint && !g.menu && !this.active) { g.save.honuHint = true; g.persist(); g.ui.toast('A Golden Honu is hiding nearby! Follow Warmer… Hot! and look for the gold glow — $250 each, 43 to find'); }
    g.ui.honuPing(hn, this.honuNearC);
    for (let i = this.honu.length - 1; i >= 0; i--) {
      const h = this.honu[i]; h.o.rotation.y += dt * 1.6; h.o.position.y = h.y + Math.sin(this.mk.t * 2 + i) * 0.5;
      const d = Math.hypot(h.c.pos[0] - v.pos.x, h.c.pos[1] - v.pos.z, (h.y - v.pos.y) * 0.6);
      if (d < (v.kind === 'heli' ? 26 : 14)) {
        g.save.honu.push(h.c.id); g.persist(); g.fx.emit('confetti', h.o.position.x, h.o.position.y, h.o.position.z, 0, 6, 0, 60, 3); g.fx.emit('glow', h.o.position.x, h.o.position.y, h.o.position.z, 0, 1, 0, 8, 1.5);
        g.audio.pickup(); g.addCash(250, 'Golden Honu'); g.ui.banner('Golden Honu found!', `${h.c.name} · ${g.save.honu.length}/${g.world.pois.collectibles.length}`, 'gold');
        this.mk.group.remove(h.o); disposeDeep(h.o); this.mk.remove(h.b); this.honu.splice(i, 1);
      }
    }
  }
  // ---------- start / stop ----------
  start(m) {
    const g = this.g;
    this.cleanup();
    // a story chapter starts in daylight: late in the afternoon or at night, it's the next morning (the islands are
    // what you came for, and a chapter takes a couple of hours of the game's day)
    if (m.story && !m.finale && g.save.settings.timeFlow) {
      const S = g.world.sky, h = S.hour;
      // (except a first Chapter 1 in the afternoon light it opens in: a new player's Carnival is set at 1¼ hours before
      // sunset and that chapter's clock all but stops — main.js, game.js — but Sophia's "Shoots, let's go" jumped them
      // to "Next morning…" at 7:49 AM, a minute into the game)
      const opening = m.id === 'st_p' && !g.save.missions.st_p && h > S.sunrise + 0.2 && h < S.sunset - 0.5;
      if (!opening && (h < S.sunrise + 0.2 || h > S.sunset - 3)) { S.hour = S.at('morning'); g.ui.toast('Next morning…'); }
    }
    if (g.mp) g.mp.missionStart(m);
    if (m.legs) { const c = this.checkpointFor(m); return this.startLegs(m, c ? c.leg : 0, c ? c.t : 0); }
    const st = this.st = { m, t: 0, phase: 'go', cp: 0, objs: [], limit: this.timeLimit(m), meter: 1, photos: [], victims: 0, carrying: false, fires: [], spotted: 0, winch: 0, countdown: m.type === 'race' ? 3.5 : 0, bumpT: 0 };
    this.active = m;
    if (m.time) g.world.sky.hour = g.world.sky.at(m.time === 'sunset' ? 'golden' : m.time);   // relative to today's real sunset
    // vehicle placement
    if (m.type === 'race') {
      if (m.vehicle === 'heli') { g.setVehicle('heli', m.start[0], m.start[1], m.startDir !== undefined ? Math.atan2(Math.cos(m.startDir), Math.sin(m.startDir)) : g.player.yaw, true, (m.startAgl || 120) + Math.max(0, g.world.heights.h(m.start[0], m.start[1]))); }
      else if (m.vehicle === 'bike') { g.setVehicle('bike', m.start[0], m.start[1], Math.atan2(Math.cos(m.startDir), Math.sin(m.startDir))); }
      else { const [bx, bz, yaw] = this.boatStart(m.spawn, m.checkpoints[0]); g.setVehicle('boat', bx, bz, yaw); }
      g.input.enabled = false;
    } else if (g.player.kind !== m.vehicle || Math.hypot(g.player.pos.x - m.at[0], g.player.pos.z - m.at[1]) > 300) {
      const pad = m.vehicle === 'heli' && g.world.sites && g.world.sites.padNear(m.at[0], m.at[1], 120);   // Queen's: the helicopter waits up on the roof pad
      if (m.vehicle === 'boat') { const t = m.type === 'rescue' ? m.victims[0] : m.type === 'spot' ? m.area : m.type === 'photo' ? m.targets[0].pos : m.dropoff ? m.dropoff.pos : null; const [bx, bz, yaw] = this.boatStart(m.spawn, t); g.setVehicle('boat', bx, bz, yaw); }
      else if (pad) g.setVehicle('heli', pad.x, pad.z, g.player.yaw);
      else g.setVehicle(m.vehicle, m.at[0], m.at[1], g.player.yaw);
    }
    // already in the right kind of vehicle at the giver: still swap in the job's pick of ride (when it's yours)
    { const v = g.player, want = this.rideFor(v.kind); if (want && v.rideId !== want && m.type !== 'race') g.setVehicle(v.kind, v.pos.x, v.pos.z, v.yaw, v.kind === 'heli' && !v.landed, v.pos.y); }
    if (m.special === 'lava' && g.volcano) g.volcano.begin(m);   // the fissure opens and places the people it cut off
    // per type setup
    const H = g.world.heights;
    if (m.type === 'race') {
      st.ringObjs = m.checkpoints.map((c, i) => {
        const gy = m.vehicle === 'heli' ? Math.max(0, H.h(c[0], c[1])) + c[2] : (m.vehicle === 'boat' ? 0 : H.h(c[0], c[1]));
        const R = m.vehicle === 'heli' ? 18 : m.vehicle === 'boat' ? 11 : 7.5;
        const r = this.mk.ring(i === m.checkpoints.length - 1 ? '#ffd23d' : VCOL[m.vehicle], R);
        const nx = m.checkpoints[i + 1] || null, pv = i ? m.checkpoints[i - 1] : (m.vehicle === 'boat' ? m.spawn : m.start);
        const dir = nx ? Math.atan2(nx[0] - pv[0], nx[1] - pv[1]) : Math.atan2(c[0] - pv[0], c[1] - pv[1]);
        r.position.set(c[0], gy + (m.vehicle === 'bike' ? R * 0.85 : m.vehicle === 'boat' ? R * 0.35 : 0), c[1]); r.rotation.y = dir;
        const b = this.mk.beam(i === m.checkpoints.length - 1 ? '#ffd23d' : VCOL[m.vehicle], m.vehicle === 'heli' ? 3 : 2, m.vehicle === 'heli' ? 60 : 240); b.position.set(c[0], m.vehicle === 'heli' ? gy + R : gy, c[1]);
        st.objs.push(r, b); return { r, b, x: c[0], y: gy + (m.vehicle === 'bike' ? 2 : 0), z: c[1], R, dx: Math.sin(dir), dz: Math.cos(dir) };
      });
      // checkpoints near a landmark carry its name ("CP 4/9 · Aloha Tower"), each landmark once
      const used = new Set();
      for (const r of st.ringObjs) { const s = g.sights && g.sights.near(r.x, r.z, m.vehicle === 'heli' ? 700 : 350); if (s && !used.has(s.id)) { used.add(s.id); r.sight = s; } }
      st.phase = 'countdown';
      this.makeRival(m);
    }
    if (m.type === 'delivery' || m.type === 'ferry') {
      st.phase = 'deliver';
      const d = m.dropoff.pos, gy = m.vehicle === 'heli' ? this.padY(d[0], d[1]) : Math.max(0, H.h(d[0], d[1]));
      st.dest = { x: d[0], y: gy, z: d[1], name: m.dropoff.name, r: m.vehicle === 'heli' ? 30 : 24, pad: m.vehicle === 'heli', boat: m.vehicle === 'boat' };
      const b = this.mk.beam(VCOL.drop, 6, 600, true); b.position.set(d[0], gy, d[1]); st.objs.push(b);
      const ring = this.mk.ring(VCOL.drop, st.dest.r, true); ring.rotation.x = Math.PI / 2; ring.position.set(d[0], gy + 0.6, d[1]); st.objs.push(ring);
      st.dest.marks = [[b, 0], [ring, 0.6]];
      if (m.vehicle === 'boat') { st.pass = this.passengerGroup(); g.player.obj.add(st.pass); }
      // passengers notice how you drive: hard turns at speed and boosting cost comfort, a calm stretch wins it back,
      // and a smooth trip earns a tip (the night dive's divers didn't react to anything)
      if (m.type === 'ferry' && m.vehicle === 'boat' && !m.special) { st.comfortOn = true; st.meter = 1; st.cWarn = 0; st.lastYaw = g.player.yaw; }
    }
    if (m.type === 'rescue') {
      const wet = m.kind === 'swimmer' || m.kind === 'sea';
      st.phase = 'goto'; st.vlist = m.victims.map(v => ({ x: v[0], z: v[1], y: wet ? 0 : H.h(v[0], v[1]), done: false }));
      for (const vv of st.vlist) {
        const o = this.makeGiver({ skin: 2, shirt: '#ff3b30', hair: 'short', hairc: '#222' }); o.position.set(vv.x, vv.y - (wet ? 1.3 : 0), vv.z); this.mk.group.add(o); vv.o = o; st.objs.push(o); const b = this.mk.beam('#ff5b3d', 2.5, 400); b.position.set(vv.x, vv.y, vv.z); vv.b = b; st.objs.push(b);
        if (m.kind === 'sea') {   // the paddler's OC1 rolled over (huli), the paddle drifting off (was a plain box)
          const vb = new VB(); outriggerCanoe(vb); const hull = new THREE.Mesh(vb.build(), PROP_MAT); hull.position.y = -0.17;   // roll about the hull's own axis
          const c = new THREE.Group(); c.add(hull); c.position.set(vv.x + 3, 0.12, vv.z + 1); c.rotation.set(0, 0.6, 2.45);
          const pb = new VB(); paddle(pb); const pd = new THREE.Mesh(pb.build(), PROP_MAT); pd.position.set(vv.x - 2.2, 0.03, vv.z + 3.4); pd.rotation.y = 1.1;
          this.mk.group.add(c, pd); st.objs.push(c, pd); vv.canoe = c;
        }
      }
      const d = m.dropoff.pos; st.dest = { x: d[0], y: m.vehicle === 'heli' ? this.padY(d[0], d[1]) : Math.max(0, H.h(d[0], d[1])), z: d[1], name: m.dropoff.name, r: m.vehicle === 'heli' ? 28 : 26, marks: [], pad: m.vehicle === 'heli', boat: m.vehicle === 'boat' };
      if (m.vehicle === 'heli') g.player.winch.on = false;
    }
    if (m.type === 'photo') {
      st.tlist = m.targets.map(t => { const gy = Math.max(0, H.h(t.pos[0], t.pos[1])); const b = this.mk.beam(VCOL.photo, 4, 500); b.position.set(t.pos[0], gy, t.pos[1]); st.objs.push(b); return { name: t.name, x: t.pos[0], y: gy, z: t.pos[1], done: false, b }; });
      st.phase = 'shoot';
    }
    if (m.type === 'fire') {
      st.flist = m.fires.map(f => ({ x: f[0], z: f[1], y: H.h(f[0], f[1]), hp: 1 }));
      // each fire: a scorched patch and a bed of embers that follow the ground, flames, a smoke plume you can see from miles
      // off, and a slimmer beam to find it by (it was the beam alone — a plain orange column — with a few sparks)
      for (const f of st.flist) {
        const b = this.mk.beam(VCOL.fire, 3, 300); b.position.set(f.x, f.y, f.z); f.b = b; st.objs.push(b);
        f.scar = this.fireDisc(f.x, f.z, 34, '#1a1410', false); f.glow = this.fireDisc(f.x, f.z, 16, '#ff6a1f', true); st.objs.push(f.scar, f.glow);
      }
      g.player.bucket.on = true; g.player.bucket.fill = 0; st.phase = 'fight';
    }
    if (m.type === 'spot') { st.phase = 'spot'; g.wildlife.forceArea(m.area[0], m.area[1], m.area[2], m.animal); const b = this.mk.beam('#7fe3ff', 30, 200); b.position.set(m.area[0], 0, m.area[1]); st.objs.push(b); st.areaBeam = b; }
    g.ui.missionStart(m, this);
    if (m.type === 'race') g.ui.countdown(3);
  }
  // a round patch laid on the ground (it follows the slope): a fire's scorch (dark) or its bed of embers (glowing)
  // where an empty bucket should go: the nearest water it can dip in — the sea, or a reservoir or pond (fire crews dip
  // in those too, and the bucket always could, but the pin only knew the sea: at Mākaha it sent you 1.7 mi to the ocean
  // with a golf-course pond beside the fire, a couple of minutes a refill). Judged by the whole trip, here → water → the
  // nearest fire still burning
  fillPoint(px, pz, fires) {
    const g = this.g, W = g.world, live = fires.filter(f => f.hp > 0);
    const toFire = (x, z) => { let d = live.length ? 1e9 : 0; for (const f of live) d = Math.min(d, Math.hypot(f.x - x, f.z - z)); return d; };
    const c = [];
    for (const [qx, qz] of [[px, pz]].concat(live.length ? [[live[0].x, live[0].z]] : [])) { const s = g.findWaterNear(qx, qz, 8000); if (s) c.push({ x: s[0], z: s[1], y: 0, name: null }); }
    const lk = this.nearestLake(px, pz, live, 7000); if (lk) c.push(lk);
    let best = null, bc = 1e12;
    for (const w of c) { const cost = Math.hypot(w.x - px, w.z - pz) + toFire(w.x, w.z) * 1.6; if (cost < bc) { bc = cost; best = w; } }   // (the water-to-fire leg is flown every refill: it counts for more)
    return best;
  }
  // a reservoir or pond big enough to hover over and dip a bucket in, near you or the fires: a point well inside it
  nearestLake(px, pz, fires, maxR) {
    const W = this.g.world, I = W.inland; if (!I) return null;
    const anchors = [[px, pz]].concat(fires.map(f => [f.x, f.z]));
    let best = null, bd = maxR;
    for (const k in I) for (const it of (I[k] && I[k].items) || []) {
      if (!it.poly || it.k !== 'l' || it.level == null) continue;
      const b = it.b; if (b[2] - b[0] < 30 || b[3] - b[1] < 30) continue;
      let ad = 1e9; for (const [ax, az] of anchors) ad = Math.min(ad, Math.hypot(Math.max(b[0] - ax, 0, ax - b[2]), Math.max(b[1] - az, 0, az - b[3])));
      if (ad > bd) continue;
      // a dip point with open water all round it (12 m), as near the anchors as the lake allows
      let pt = null, pd = 1e9;
      const ok = (x, z) => W.inlandWet(x, z) === it && W.inlandWet(x + 12, z) === it && W.inlandWet(x - 12, z) === it && W.inlandWet(x, z + 12) === it && W.inlandWet(x, z - 12) === it;
      for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) {
        const x = b[0] + (b[2] - b[0]) * i / 8, z = b[1] + (b[3] - b[1]) * j / 8; if (!ok(x, z)) continue;
        let d = 1e9; for (const [ax, az] of anchors) d = Math.min(d, Math.hypot(x - ax, z - az));
        if (d < pd) { pd = d; pt = [x, z]; }
      }
      if (pt && pd < bd) { bd = pd; best = { x: pt[0], z: pt[1], y: it.level, name: lakeName(it.n) }; }
    }
    return best;
  }
  fireDisc(x, z, R, color, glow) {
    const H = this.g.world.heights, N = 14, P = [], C = [], I = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const u = i / N * 2 - 1, v = j / N * 2 - 1, px = x + u * R, pz = z + v * R, r = Math.min(1, Math.hypot(u, v));
      P.push(px - x, Math.max(0, H.h(px, pz)) + (glow ? 0.45 : 0.3), pz - z); const a = Math.pow(1 - r, glow ? 1.6 : 0.8); C.push(a, a, a);
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * (N + 1) + i; I.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); geo.setIndex(I);
    const mat = glow ? new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })
      : new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    if (!glow) { mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.a *= vColor.r; diffuseColor.rgb = vec3(0.07, 0.055, 0.045);'); }; mat.customProgramCacheKey = () => 'scar-v1'; mat.vertexColors = true; }
    const m = new THREE.Mesh(geo, mat); m.position.set(x, 0, z); m.renderOrder = glow ? 5 : 4; this.mk.group.add(m);
    return m;
  }
  // ---------- rival racers: the mission giver races you, on a pace just short of gold ----------
  makeRival(m) {
    const g = this.g, st = this.st, H = g.world.heights, ch = this.chars[m.giver], col = ch.shirt || '#ff3b30';
    let pts;
    if (m.vehicle === 'bike') pts = m.path.map(p => [p[0], p[1]]);
    else if (m.vehicle === 'boat') {   // a boat rival takes the water route between buoys, not a line across the reef
      const WR = g.world.waterRouter || (g.world.waterRouter = new WaterRouter(H, (x, z) => g.world.boatSolid(x, z))); pts = [m.spawn.slice()]; let prev = m.spawn;
      for (const c of m.checkpoints) { const f = WR.route(prev[0], prev[1], c[0], c[1]); if (f) for (let k = 2; k < f.length; k += 2) pts.push([f[k], f[k + 1]]); else pts.push([c[0], c[1]]); prev = c; }
    }
    else pts = [m.start, ...m.checkpoints.map(c => [c[0], c[1]])];
    const target = this.par(m) * 1.03;
    let prof;
    if (m.vehicle === 'bike') prof = bikeProfile(pts, m.offroad);
    else { const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const v = cum.map(() => 1); prof = { pts, cum, v, T: cum[cum.length - 1] }; }
    const T0 = prof.T, scale = T0 / target;   // velocities scaled so the whole lap takes `target` seconds
    const o = shadowize(m.vehicle === 'bike' ? makeBike('#1b1c1e', col) : m.vehicle === 'heli' ? makeHeli('#1b1c1e', col) : makeBoat('#1b1c1e', col, { captain: true, shirt: col, name: false }), true, true, m.vehicle === 'boat' ? 0.45 : 0.1);
    const u = o.userData; for (const k of ['bucket', 'bucketLine', 'winch', 'winchLine', 'basket']) if (u[k]) u[k].visible = false;
    if (u.light) u.light.visible = false;
    this.mk.group.add(o); st.objs.push(o);
    // offset the rival a little to the side at the start line
    st.rival = { o, name: ch.name.replace(/^(Braddah|Uncle|Auntie|Captain|Pilot|Coach|Dr\.|Professor|Ranger|Tutu)\s+/, ''), prof, scale, d: 0, t: null, y: 0, kind: m.vehicle, side: 2.5, ys: m.vehicle === 'heli' ? m.checkpoints.map(c => c[2]) : null };
    // (each checkpoint's distance along the rival's own line: bike profiles are resampled every 5 m, and looking the
    // checkpoint up in the original path's points gave a far too short distance — "Brett 5.2 mi ahead" on a 7.8-mile course)
    const PP = prof.pts;
    let from = 0;   // (in course order, so a loop that passes the same corner twice doesn't match the wrong pass)
    st.rival.cpCum = m.checkpoints.map(c => { let bi = from, bd = 1e18; for (let i = from; i < PP.length; i++) { const dd = (PP[i][0] - c[0]) ** 2 + (PP[i][1] - c[1]) ** 2; if (dd < bd) { bd = dd; bi = i; } } from = bi; return prof.cum[bi]; });
    this.placeRival(0);
  }
  rivalAt(d) {
    const R = this.st.rival, P = R.prof, n = P.pts.length; d = Math.max(0, Math.min(P.cum[n - 1], d));
    let lo = 1, hi = n - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (P.cum[mid] < d) lo = mid + 1; else hi = mid; }
    const i = lo, t = (d - P.cum[i - 1]) / Math.max(1e-6, P.cum[i] - P.cum[i - 1]);
    return { i, t, x: P.pts[i - 1][0] + (P.pts[i][0] - P.pts[i - 1][0]) * t, z: P.pts[i - 1][1] + (P.pts[i][1] - P.pts[i - 1][1]) * t, v: P.v[i - 1] + (P.v[i] - P.v[i - 1]) * t, yaw: Math.atan2(P.pts[i][0] - P.pts[i - 1][0], P.pts[i][1] - P.pts[i - 1][1]) };
  }
  placeRival(dt) {
    const g = this.g, R = this.st.rival, H = g.world.heights, p = this.rivalAt(R.d);
    const sx = Math.cos(p.yaw) * R.side, sz = -Math.sin(p.yaw) * R.side;
    let y;
    if (R.kind === 'bike') { y = g.groundAt(p.x + sx, p.z + sz, R.y + 2); R.o.userData.lean && (R.o.userData.lean.rotation.z = Math.max(-0.5, Math.min(0.5, (p.yaw - (R.yaw || p.yaw)) * -8))); for (const w of R.o.userData.wheels || []) w.rotation.x += p.v * R.scale * dt / 0.34; }
    else if (R.kind === 'boat') y = g.world.water.height(p.x, p.z) + 0.2;
    else { const ys = R.ys, i = Math.min(ys.length - 1, Math.max(0, p.i - 1)), agl = (ys[Math.max(0, p.i - 2)] ?? ys[0]) * (1 - p.t) + ys[i] * p.t; y = Math.max(H.h(p.x, p.z), 0) + Math.max(25, agl); R.y = R.y ? R.y + (y - R.y) * Math.min(1, dt * 1.5) : y; y = Math.max(R.y, Math.max(H.h(p.x + sx, p.z + sz), 0) + 12); const u = R.o.userData; if (u.rotor) u.rotor.rotation.y += dt * 30; }
    R.yaw = R.yaw === undefined ? p.yaw : R.yaw + (((p.yaw - R.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 6);
    R.y = y; R.o.position.set(p.x + sx, y, p.z + sz); R.o.rotation.set(R.kind === 'heli' ? 0.12 : 0, R.yaw, 0);
    return p;
  }
  updateRival(dt) {
    const g = this.g, st = this.st, R = st.rival, P = R.prof, end = P.cum[P.cum.length - 1];
    if (st.phase === 'countdown') return;
    if (R.t === null) {
      const p = this.rivalAt(R.d);
      R.d += Math.max(4, (R.kind === 'bike' ? p.v : 1) * R.scale) * dt;
      if (R.d >= end) { R.d = end; R.t = st.t; g.ui.flash(R.name + ' finished!'); }
    }
    R.side = R.kind === 'bike' ? 2.2 : R.kind === 'boat' ? 9 : 14;
    this.placeRival(dt);
    // gap: compare how far along the course each of you is
    const cp = Math.min(st.cp, R.cpCum.length - 1), c = st.ringObjs[cp], prev = cp ? R.cpCum[cp - 1] : 0;
    const me = R.cpCum[cp] - Math.min(R.cpCum[cp] - prev, Math.hypot(c.x - g.player.pos.x, c.z - g.player.pos.z));
    R.gap = R.d - me;
  }
  // ---------- multi-vehicle legs (story chapters and relay jobs) ----------
  startLegs(m, from = 0, t0 = 0) {
    const g = this.g;
    this.st = { m, t: t0, phase: 'xfer', objs: [], legObjs: [], limit: m.story ? 0 : this.timeLimit(m), meter: 1, leg: -1, radio: 0 };
    this.active = m;
    g.ui.missionStart(m, this);
    if (from > 0) g.ui.toast(`Picking up where you left off — ${g.ui.goalText(m.legs[from])}`);
    this.beginLeg(from, from > 0);
  }
  // story chapters keep a checkpoint at every stop reached: a phone that closes the page (or a crash, or a reload) costs
  // the stretch you were on, not the whole chapter. Cleared when the chapter is done.
  checkpoint(m, leg) {
    if (!m.story || !m.legs) return;
    const g = this.g; g.save.ckpt = { id: m.id, leg, n: m.legs.length, name: m.legs[leg].name, t: Math.round(this.st ? this.st.t : 0), at: Date.now() }; g.persist();
  }
  checkpointFor(m) {
    const c = this.g.save.ckpt;
    if (!c || !m.story || !m.legs || c.id !== m.id || this.g.save.missions[m.id]) return null;
    if (c.n !== m.legs.length || !(c.leg > 0 && c.leg < m.legs.length) || m.legs[c.leg].name !== c.name) return null;   // the chapter changed in an update
    return c;
  }
  // where a vehicle can actually be: bikes on a road, boats in water deep enough to float, helicopters on flat ground
  // where a job's boat waits: clear of the pier and the boats tied up beside it (Lahaina's spawn was 2 m off a moored hull),
  // bow pointing the way out along the sea route to the first stop, not wherever you happened to be facing on the quay
  boatStart(sp, to, maxD = 70) {   // (maxD: how far along the way out it may go — "Back to open water" goes further, out past the wall)
    const g = this.g, W = g.world, H = W.heights, R = W.waterRouter || (W.waterRouter = new WaterRouter(H, (x, z) => W.boatSolid(x, z)));
    W.harbourReady(sp[0], sp[1]);   // (the harbour's sets and moored hulls up first: they're solid)
    // the way out: along the sea route from where it was meant to wait
    let want = g.player.yaw, f = null;
    if (to) {
      want = Math.atan2(to[0] - sp[0], to[1] - sp[1]);
      try { f = R.route(sp[0], sp[1], to[0], to[1]); if (f && f.length >= 4) { const [ax, az] = WaterRouter.ahead(f, sp[0], sp[1], 30); if (Math.hypot(ax - sp[0], az - sp[1]) > 3) want = Math.atan2(ax - sp[0], az - sp[1]); } } catch (e) { f = null; /* aim straight at it */ }
    }
    // the hull's own test at its bow, shoulders and stern (and a little beyond), with sheds and set pieces round it: a
    // boat that appears with its stern in a pier can't move at all (Mokoliʻi's did)
    const wet = (x, z) => H.land(x, z) !== 1 && H.h(x, z, false) < -0.45 && !W.boatSolid(x, z);
    const hull = (x, z, yaw) => { const fx = Math.sin(yaw), fz = Math.cos(yaw); for (const [f, s] of [[5, 0], [3.6, 0], [2.4, 1.3], [2.4, -1.3], [-1, 1.3], [-1, -1.3], [-3.2, 0], [-4.5, 0]]) if (!wet(x + fx * f + fz * s, z + fz * f - fx * s)) return false; return true; };
    const room = (x, z) => !W.buildings.collide(x, z, 2.8, 1) && !(W.sites && W.sites.collide(x, z, 2.8, 0.5));
    // best: on the route itself a few boat-lengths out, pointing along it (Heʻeia Kea's spot sat between finger piers:
    // a clear patch of water, but one with no way out of it)
    if (f && f.length >= 4) {
      for (let i = 0, far = maxD > 70; i <= (maxD - 8) / 3; i++) {
        const d = far ? maxD - i * 3 : 8 + i * 3;   // (out past the wall first when asked to go far)
        const [x, z] = WaterRouter.ahead(f, f[0], f[1], d), [x2, z2] = WaterRouter.ahead(f, f[0], f[1], d + 12), yaw = Math.atan2(x2 - x, z2 - z);
        if (Math.hypot(x2 - x, z2 - z) > 1 && wet(x, z) && room(x, z) && hull(x, z, yaw)) return [x, z, yaw];
      }
    }
    for (let r = 0; r <= 60; r += 3) for (let k = 0, n = r ? 16 : 1; k < n; k++) {
      const a = k / n * Math.PI * 2, x = sp[0] + Math.cos(a) * r, z = sp[1] + Math.sin(a) * r;
      if (!wet(x, z) || !room(x, z)) continue;
      for (const dy of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.2, -2.2, 3.14]) if (hull(x, z, want + dy)) return [x, z, want + dy];
    }
    return [sp[0], sp[1], want];
  }
  snapFor(kind, x, z) {
    const g = this.g;
    if (kind === 'bike') { const r = g.findRoad(x, z, 6); return r ? [r.x, r.z] : [x, z]; }   // service roads count: the last stretch to a pier or an overlook
    if (kind === 'boat') return g.findWaterNear(x, z, 4000) || [x, z];
    return g.findFlat(x, z, 450) || [x, z];
  }
  // spot: a party member starting beside the host — their own patch of ground, not the helipad the host is sitting on
  placeFor(kind, x, z, to, spot = false) {
    const g = this.g, aim = (px, pz) => to ? Math.atan2(to[0] - px, to[1] - pz) : g.player.yaw;
    if (kind === 'bike') { const r = g.findRoad(x, z, 6); if (r) { const want = aim(r.x, r.z); g.setVehicle('bike', r.x, r.z, Math.cos(want - r.yaw) < 0 ? r.yaw + Math.PI : r.yaw); } else g.setVehicle('bike', x, z, aim(x, z)); }
    else if (kind === 'boat') {
      // pointed the way out (the first stretch of the sea route), not straight at the far end: at Kaunakakai the boat
      // was put in the water facing the wharf it had to go round, and the way out was behind you
      g.world.harbourReady(x, z);   // (the harbour's sets and moored hulls first: they're solid)
      const w = g.findWaterNear(x, z, 4000) || g.findWater(x, z) || [x, z];
      let yaw = aim(w[0], w[1]);
      if (to) {
        const R = g.world.waterRouter || (g.world.waterRouter = new WaterRouter(g.world.heights, (px, pz) => g.world.boatSolid(px, pz)));
        const f = R.route(w[0], w[1], to[0], to[1]);
        if (f && f.length >= 4 && Math.hypot(f[2] - w[0], f[3] - w[1]) > 30) yaw = Math.atan2(f[2] - w[0], f[3] - w[1]);
      }
      g.setVehicle('boat', w[0], w[1], yaw);
    }
    else { const pad = !spot && g.world.sites && g.world.sites.padNear(x, z, 120), f = pad ? [pad.x, pad.z] : g.findFlat(x, z, spot ? 120 : 450) || [x, z]; g.setVehicle('heli', f[0], f[1], aim(f[0], f[1]), false, 0); }
    g.world.water.invalidate();
  }
  beginLeg(i, resume = false) {
    const g = this.g, st = this.st, m = st.m, L = m.legs[i], v = g.player;
    st.leg = i; st.phase = 'xfer'; st.radio = 0; st.legT = 0;
    for (const o of st.legObjs) { this.mk.remove(o); const k = st.objs.indexOf(o); if (k >= 0) st.objs.splice(k, 1); }
    st.legObjs = [];
    // switching vehicles happens at a transfer point (a harbour, a helipad, a cousin's driveway) behind a short fade
    const hold = L.time === undefined ? undefined : g.world.sky.at(L.time);
    st.hold = hold;
    let spawn = null;
    if (L.from) spawn = L.from;
    else if (resume) spawn = m.legs[i - 1].to;   // back at the stop you'd reached
    // (a chapter's first leg also re-places you when you turn up on another ride than the story's: in the Sky Cam at
    // Kapalua, Lehua still crosses the ʻAlenuihaha in Bo's bird, behind its fade — v90)
    else if (i === 0 && (v.kind !== L.veh || (m.story && v.rideId !== this.rideFor(L.veh)) || Math.hypot(v.pos.x - m.at[0], v.pos.z - m.at[1]) > 400)) spawn = (this.storySpot && this.storySpot.missions[0] === m ? this.storySpot.pos : m.at);
    else if (v.kind !== L.veh) spawn = [v.pos.x, v.pos.z];
    const go = () => {
      if (this.st !== st) return;
      if (spawn) this.placeFor(L.veh, spawn[0], spawn[1], L.to);
      if (hold !== undefined) g.world.sky.hour = hold;
      if (L.wild && g.wildlife && g.wildlife.forceArea) g.wildlife.forceArea(L.wild[0], L.wild[1], L.wild[2], L.wild[3]);   // Bo's Hangar: the whales, for the Sky Cam (cleared when the chapter ends)
      this.legTarget(L);
      st.d0 = Math.max(300, Math.hypot(st.dest.x - g.player.pos.x, st.dest.z - g.player.pos.z));
      st.phase = 'go';
      g.ui.flash(m.story ? g.ui.goalText(L) : (m.legs.length > 1 ? `Leg ${i + 1}/${m.legs.length}: ` : '') + VNAME[L.veh]);
    };
    // (the caption names a borrowed ride's model when the line doesn't: "Cousin Kawika's bike · Trail bike")
    const rn = L.ride && rideOf(L.veh, L.ride).name, cap = L.fade && rn && !L.fade.toLowerCase().includes(rn.toLowerCase().split(' ')[0]) ? `${L.fade} · ${rn}` : L.fade;
    if (spawn) g.fade(async () => { await g.ensureRegion(spawn[0], spawn[1]); go(); await g.settle(4000); }, cap || (VNAME[L.veh] + ' ready'));
    else go();
  }
  legTarget(L) {
    const g = this.g, st = this.st, H = g.world.heights;
    for (const o of st.legObjs) { this.mk.remove(o); const k = st.objs.indexOf(o); if (k >= 0) st.objs.splice(k, 1); }
    const [x, z] = this.snapFor(L.veh, L.to[0], L.to[1]);
    const y = L.veh === 'boat' ? 0 : L.veh === 'heli' && !L.pass ? this.padY(x, z) : Math.max(0, H.h(x, z));
    const r = L.r || { bike: 22, heli: 34, boat: 70 }[L.veh];
    st.dest = { x, y, z, name: L.name, r, snapped: this.regionReady(x, z), pad: L.veh === 'heli' && !L.pass };
    const b = this.mk.beam(VCOL.drop, 6, 700, true); b.position.set(x, y, z);
    const ring = this.mk.ring(VCOL.drop, Math.min(r, 40), true); ring.rotation.x = Math.PI / 2; ring.position.set(x, y + 0.6, z);
    st.legObjs = [b, ring]; st.objs.push(b, ring); st.route = null; st.routeT = 0; st.dest.marks = [[b, 0], [ring, 0.6]];
    // someone waiting at the stop (Cousin Hiʻilei by the field next to Hanalani): at the ring's edge, waving you in
    const ch = L.npc && this.chars[L.npc];
    if (ch) {
      const at = L.npcAt && Math.hypot(L.npcAt[0] - x, L.npcAt[1] - z) < r + 30 ? L.npcAt : [x + r + 4, z];
      const o = this.makeGiver(ch); o.position.set(at[0], Math.max(0, H.h(at[0], at[1])), at[1]);
      o.rotation.y = Math.atan2(x - at[0], z - at[1]); if (o.userData.setWave) o.userData.setWave(2);
      this.mk.group.add(o); st.legObjs.push(o); st.objs.push(o);
    }
    // the finale: everyone you met, in an arc on the sand on the far side of the landing (Tutu in the middle), waving
    // you in — "the whole family is on the beach" used to be words in a box over an empty lawn
    if (L.crowd) {
      const ids = L.crowd.filter((id) => this.chars[id]), n = ids.length, R0 = Math.min(r, 40) + 8, fr = L.from || [x - 1, z];
      const base = Math.atan2(x - fr[0], z - fr[1]), spread = Math.min(2.2, n * 0.16);
      st.crowd = [];
      ids.forEach((id, i) => {
        const a = base + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0);
        let px = x + Math.sin(a) * R0, pz = z + Math.cos(a) * R0;
        for (let k = 0; k < 8 && (H.land(px, pz) !== 1 || H.h(px, pz) < 0.4); k++) { px -= Math.sin(a) * 4; pz -= Math.cos(a) * 4; }   // (on the sand, not in the sea)
        const o = this.makeGiver(this.chars[id]); o.position.set(px, Math.max(0, H.h(px, pz)), pz); o.userData.cid = id;
        o.rotation.y = Math.atan2(x - px, z - pz); if (o.userData.setWave) o.userData.setWave(1 + (i % 3));
        this.mk.group.add(o); st.legObjs.push(o); st.objs.push(o); st.crowd.push(o);
      });
    }
    // what the radio warns about, for real (hazards.js): the reef's coral and buoys go up with the leg
    for (const o of this.hz.begin(L, st)) { st.legObjs.push(o); st.objs.push(o); }
    // the Kona storm's paddlers: in the water beside their flipped canoe, waving — you set down beside each in turn
    // (it was a plain ring landing on empty sea, with "two paddlers in the water" only in the words)
    st.resc = null;
    if (L.rescue) {
      st.resc = { list: [], t: 0, n: 0 };
      for (let i = 0; i < L.rescue; i++) {
        const a = i * 2.4 + 0.4, px = x + Math.sin(a) * 4, pz = z + Math.cos(a) * 4;   // (close together: one set-down reaches both)
        const o = this.makeGiver({ skin: 1 + (i % 3), shirt: ['#ffd23d', '#ff5b3d', '#39c0ff'][i % 3], hair: 'short', hairc: '#1c120b' }); o.position.set(px, -1.25, pz);
        this.mk.group.add(o); st.legObjs.push(o); st.objs.push(o); st.resc.list.push({ x: px, z: pz, o, done: false });
      }
      const vb = new VB(); outriggerCanoe(vb); const hull = new THREE.Mesh(vb.build(), PROP_MAT); hull.position.y = -0.17;
      const c = new THREE.Group(); c.add(hull); c.position.set(x + 4, 0.12, z - 3); c.rotation.set(0, 0.9, 2.45);
      this.mk.group.add(c); st.legObjs.push(c); st.objs.push(c); st.resc.canoe = c;
    }
  }
  // the finale, behind the last card: the family gathers where you actually set down — right in front of you, two rows
  // deep with Tutu in the middle, the cake on a table under a tent behind them and tiki torches lit. They used to stay
  // where the ring was, a thin arc 40–90 m off, and a player who landed off-centre saw an empty lawn.
  stageParty(crowd) {
    const g = this.g, H = g.world.heights, v = g.player, cx = v.pos.x, cz = v.pos.z;
    const land = (x, z) => H.land(x, z) === 1 && H.h(x, z) > 0.35;
    const cy = g.cam ? g.cam.yaw : v.yaw; let dir = cy;
    for (const da of [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2, -2, Math.PI]) {   // facing the camera, unless that's the sea
      const a = cy + da; let ok = 0;
      for (const [r, sa] of [[11, 0], [11, 0.55], [11, -0.55], [15, 0], [19, 0]]) if (land(cx + Math.sin(a + sa) * r, cz + Math.cos(a + sa) * r)) ok++;
      if (ok >= 4) { dir = a; break; }
    }
    const spot = (r, a) => { let px = cx + Math.sin(dir + a) * r, pz = cz + Math.cos(dir + a) * r; for (let k = 0; k < 6 && !land(px, pz); k++) { px -= Math.sin(dir + a) * 1.5; pz -= Math.cos(dir + a) * 1.5; } return [px, pz]; };
    const tutu = crowd.find((o) => o.userData.cid === 's_tutu'), rest = crowd.filter((o) => o !== tutu);
    const front = rest.slice(0, 7), back = rest.slice(7); if (tutu) front.splice(Math.floor(front.length / 2), 0, tutu);
    const row = (list, r, spread) => list.forEach((o, i) => {
      const a = list.length > 1 ? (i / (list.length - 1) - 0.5) * spread : 0, [px, pz] = spot(r + (o === tutu ? -1.2 : 0), a);
      o.position.set(px, Math.max(0, H.h(px, pz)), pz); o.rotation.y = Math.atan2(cx - px, cz - pz);
    });
    row(front, 11, 1.1); row(back, 14.5, 0.92);
    // the set: a tent over a long table (cloth, cake, pupu, a pineapple), a cooler, and four tiki torches
    const out = [], vb = new VB();
    canopy(vb, 4.2, 3.2, '#fff4e2', 2.5);
    vb.box(3.4, 0.05, 1.0, 0, 0.8, 0, '#ffffff'); vb.box(3.4, 0.55, 0.02, 0, 0.53, 0.5, '#ffffff'); vb.box(3.4, 0.55, 0.02, 0, 0.53, -0.5, '#ffffff');
    for (const sx of [-1.55, 1.55]) for (const sz of [-0.4, 0.4]) vb.box(0.06, 0.78, 0.06, sx, 0.39, sz, '#8a6a4a');
    vb.cyl(0.32, 0.32, 0.24, 0, 0.95, 0, '#fff7fb', 16); vb.cyl(0.24, 0.24, 0.18, 0, 1.16, 0, '#ffc2d6', 16); vb.cyl(0.02, 0.02, 0.12, 0, 1.31, 0, '#ffe08a', 5);
    for (const [x, c] of [[-1.2, '#e76f51'], [-0.7, '#2a9d8f'], [0.75, '#f4a261'], [1.2, '#8ab17d']]) vb.cyl(0.2, 0.17, 0.06, x, 0.86, 0.12, c, 10);
    vb.ball(0.13, -0.35, 0.96, -0.22, '#e9b949', 1, 1.3, 1, 8, 6); vb.cone(0.09, 0.22, -0.35, 1.18, -0.22, '#3f7d3a', 6);
    vb.push(2.4, 0, 0.6, 0.4); cooler(vb, '#e63946'); vb.pop();
    const [tx, tz] = spot(19, 0), set = new THREE.Mesh(vb.build(), PROP_MAT);
    set.position.set(tx, Math.max(0, H.h(tx, tz)), tz); set.rotation.y = Math.atan2(cx - tx, cz - tz); this.mk.group.add(set); out.push(set);
    const fl = new THREE.MeshBasicMaterial({ color: '#ffb347' });
    for (const [r, a] of [[12.5, 0.75], [12.5, -0.75], [17.5, 0.55], [17.5, -0.55]]) {
      const [px, pz] = spot(r, a), t = new THREE.Group(), pv = new VB();
      pv.cyl(0.05, 0.07, 2.1, 0, 1.05, 0, '#6b4423', 6); pv.cyl(0.09, 0.06, 0.2, 0, 2.18, 0, '#3b2a1a', 8);
      t.add(new THREE.Mesh(pv.build(), PROP_MAT)); const f = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.38, 7), fl); f.position.y = 2.46; t.add(f);
      t.position.set(px, Math.max(0, H.h(px, pz)), pz); this.mk.group.add(t); out.push(t);
    }
    return out;
  }
  arrive(L) {
    const g = this.g, st = this.st, m = st.m, v = g.player;
    st.phase = 'talk';
    if (st.leg + 1 < m.legs.length) this.checkpoint(m, st.leg + 1);
    g.audio.checkpoint(); g.fx.emit('confetti', v.pos.x, v.pos.y + 3, v.pos.z, 0, 5, 0, 40, 4);
    const next = () => { if (this.st !== st) return; if (st.leg + 1 >= m.legs.length) return this.complete(); this.beginLeg(st.leg + 1); };
    const talk = () => { if (this.st !== st) return; if (L.say) g.ui.storyTalk(this.chars[L.say[0]], L.say[1], next); else { if (st.leg + 1 < m.legs.length) g.ui.flash('Made it — ' + L.name); next(); } };
    // a lookout: the camera turns to the view first, then they talk about it ("And look: Kalalau Valley" was said over
    // a shot of the car park)
    if (L.look && g.cam && g.input && g.input.look) {
      const a = Math.atan2(L.look[0] - v.pos.x, L.look[1] - v.pos.z); g.cam.yo = Math.atan2(Math.sin(a - v.yaw), Math.cos(a - v.yaw)); g.cam.po = 0.04; g.input.look.t = -6;
      st.phase = 'look'; st.lookT = 2.6; st.lookThen = talk; g.input.enabled = false;   // (counted in game time, held still: see updateLegs)
    } else talk();
  }
  updateLegs(dt) {
    const g = this.g, st = this.st, m = st.m, v = g.player, L = m.legs[st.leg];
    if (st.phase === 'look') {   // a lookout: the bike rolls to a stop while the camera turns to the view, then they talk
      if (v.speed) v.speed *= Math.exp(-5 * dt); g.input.enabled = false;
      st.lookT -= dt; if (st.lookT <= 0) { st.phase = 'talk'; g.input.enabled = g.menu === 0; const f = st.lookThen; st.lookThen = null; if (f) f(); }
      g.ui.missionHud(this); return;
    }
    if (st.phase !== 'go') { g.ui.missionHud(this); return; }
    st.t += dt; st.legT += dt;
    if (st.hold !== undefined) g.world.sky.hour = st.hold;          // story beats keep their time of day (sunrise offering, sunset homecoming)
    if (st.limit && st.t > st.limit) return this.abort('Out of time! ' + m.fail);
    if (m.special === 'warm' || m.special === 'cold') { st.meter = Math.max(0, 1 - st.t / st.limit); }
    if (v.kind !== L.veh) return this.abort('You left the ' + VNAME[L.veh].toLowerCase() + '!');
    const D = st.dest, px = v.pos.x, pz = v.pos.z, d = Math.hypot(D.x - px, D.z - pz);
    this.padCheck(D, px, pz);
    // the destination was placed before its island's detail had loaded: place it again properly on approach
    if (!D.snapped && d < 8000 && this.regionReady(D.x, D.z)) { this.legTarget(L); return; }
    g.objective = { x: D.x, y: D.y, z: D.z, label: D.name };
    if (L.veh === 'bike') {
      st.routeT -= dt;
      if (st.routeT <= 0) {
        st.routeT = 2.5; const net = g.netAt(px, pz);
        const off = st.route ? WaterRouter.ahead(st.route, px, pz, 0)[2] : 1e9;
        if (off > 60 && net && net === g.netAt(D.x, D.z)) st.route = net.route(px, pz, D.x, D.z);
      }
      g.gps = st.route || null;
    } else g.gps = null;   // boats get their sea route from guideBoat after this; helicopters fly straight
    // radio chatter from the family, paced by how much of the leg is behind you
    if (L.radio && st.radio < L.radio.length) {
      const pct = 100 * (1 - d / st.d0), [p, who, text] = L.radio[st.radio], now = performance.now();
      if (pct >= p && now - (this.radioAt || 0) > 6500) { st.radio++; this.radioAt = now; g.ui.radio(this.chars[who], text); }
    }
    this.hz.update(dt, L, st);
    if (st.resc && !st.resc.done && this.updateRescue(dt, st, v, px, pz)) return this.arrive(L);
    if (st.resc && !st.resc.done) { g.ui.missionHud(this); return; }
    const sp = v.kmh();
    if (L.veh === 'heli' && v.kind === 'heli' && !L.pass) v.landTarget = this.landAt(D);   // one-stick flying lands itself in here
    if (d < D.r * 2.5) {
      if (L.pass) g.ui.prompt(L.veh === 'boat' ? 'Cruise on through — follow the beam' : 'Fly through — follow the beam');   // a waypoint in the air (the Pali notch): no landing
      else if (L.veh === 'heli' && !v.landed) g.ui.prompt(g.input.s.auto ? 'Slow down inside the ring to land' : 'Land the helicopter in the ring');
      else if (L.veh !== 'heli' && sp > 45) g.ui.prompt('Slow down to stop');
    }
    const arrived = d < D.r && (L.pass || (L.veh === 'heli' ? v.landed && sp < 25 : sp < (L.veh === 'boat' ? 55 : 45)));
    if (arrived) return this.arrive(L);
    g.ui.missionHud(this);
  }
  // set down on the water beside each paddler and hold still while they climb in (true when everyone's aboard)
  updateRescue(dt, st, v, px, pz) {
    const g = this.g, R = st.resc, tgt = R.list.find((p) => !p.done); if (!tgt) { R.done = true; return true; }
    const W = g.world, wy = W.water.height(tgt.x, tgt.z), dh = Math.hypot(tgt.x - px, tgt.z - pz);
    for (const p of R.list) if (!p.done) { p.o.position.y = W.water.height(p.x, p.z) - 1.25; p.o.rotation.y = Math.atan2(px - p.x, pz - p.z); p.o.userData.setWave && p.o.userData.setWave(2); }
    if (R.canoe) R.canoe.position.y = wy + 0.12;
    if (Math.random() < dt * 3) g.fx.emit('spray', tgt.x, 0.3, tgt.z, 0, 1, 0, 2, 0.6);
    g.objective = { x: tgt.x, y: 0, z: tgt.z, label: `Paddler ${R.n + 1} of ${R.list.length}` };
    st.dest.x = tgt.x; st.dest.z = tgt.z;   // (the beam and ring stay put; the stop is whoever's next)
    if (v.kind === 'heli') v.landTarget = { x: tgt.x, z: tgt.z, r: 26 };
    const ok = v.kind === 'heli' && dh < 30 && v.onWater && v.hspeed() < 5;
    if (ok) { R.t += dt; g.ui.prompt(`Paddler climbing aboard… ${Math.min(100, Math.round(R.t / 3 * 100))}%`); }
    else { R.t = Math.max(0, R.t - dt * 2); if (dh < 220) g.ui.prompt(v.onWater ? 'Taxi closer to the paddler — slow' : 'Set down on the water right beside them'); }
    if (R.t >= 3) {
      tgt.done = true; R.t = 0; R.n++; this.mk.group.remove(tgt.o); disposeDeep(tgt.o); g.audio.checkpoint();
      if (R.n < R.list.length) g.ui.flash(`${R.n} of ${R.list.length} aboard — now the other one`);
      else { R.done = true; return true; }
    }
    return false;
  }
  quit() {
    if (this.g.mp && this.active) this.g.mp.missionEnd(this.active, false, this.st ? this.st.t : 0);
    if (!this.active) return; const g = this.g;
    this.cleanup(); g.ui.toast('Mission abandoned — come back any time'); g.resumeRadio();
  }
  passengerGroup() {
    const grp = new THREE.Group(); const cols = ['#ff70a6', '#70d6ff', '#ffd670', '#e9ff70'];
    cols.forEach((c, i) => { const p = this.makeGiver({ skin: i % 4, shirt: c, hair: 'short', hairc: '#2a1a10' }); p.scale.setScalar(0.8); p.position.set(i % 2 ? 0.5 : -0.5, 0.6, -1.2 - Math.floor(i / 2) * 0.9); grp.add(p); });
    return grp;
  }
  // the Garage ride a job wants for this kind of vehicle: for this job only (game.setVehicle asks whenever a vehicle is
  // put down). A story leg on somebody's ride names it, and that's the ride, yours or not — Kawika's trail bike, his
  // uncle's race boat (v88: the story said "Cousin Kawika's bike" and handed you Bo's street bike). Otherwise the ride
  // that suits the job, if you own it and haven't turned job picks off.
  rideFor(kind) {
    const m = this.active; if (!m) return null;
    const G = garageSave(this.g.save), L = m.legs && this.st && m.legs[this.st.leg];
    let want = L && L.veh === kind && L.ride && RIDES[kind].some((r) => r.id === L.ride) ? L.ride : null;
    // a story leg that names no ride is on Bo's (v90: the story says whose ride you're on — Bo's bird, Kawika's bike,
    // Noe's Sky Cam — whatever you've picked in the Garage, and whether or not job picks are on)
    if (!want && m.story) want = RIDES[kind][0].id;
    if (!want) { if (!G.auto) return null; want = bestRide(m, kind); if (!want || !G.own[kind].includes(want)) return null; }
    if (want !== G.ride[kind]) this.picked = true;
    return want;
  }
  // after a job: your own rides back (the one you're sitting on waits until you next swap vehicles)
  ridesBack() {
    const g = this.g; if (!this.picked) return; this.picked = false;
    const G = garageSave(g.save), story = !!(this.active && this.active.story);
    for (const k of ['bike', 'heli', 'boat']) if (g.vehicles[k].rideId !== G.ride[k]) {
      if (!(g.player && g.player.kind === k)) g.repaint(k, G.ride[k]);
      // the one you're on comes back as soon as you're stopped (game.frame) — or, after a story chapter, the next time
      // you change vehicles: you land at Tutu's in the Rescue helicopter Noe built and keep flying it, rather than it
      // turning into Bo's bird in front of you (v90)
      else if (story) g.rideLater = { ...(g.rideLater || {}), [k]: G.ride[k] };
      else g.rideBack = { ...(g.rideBack || {}), [k]: G.ride[k] };
    }
  }
  cleanup() {
    const g = this.g;
    this.ridesBack();
    if (this.st) { for (const o of this.st.objs) { this.mk.group.remove(o); disposeDeep(o); } if (this.st.pass && this.st.pass.parent) { this.st.pass.parent.remove(this.st.pass); disposeDeep(this.st.pass); } }
    if (g.player && g.player.kind === 'heli') { g.player.bucket.on = false; g.player.winch.on = false; }
    g.wildlife && g.wildlife.clearForced();
    this.hz.end(this.st); if (g.world.veg && g.world.veg.setClear) g.world.veg.setClear(0); if (g.world.veg && g.world.veg.setBurn) g.world.veg.setBurn(null); this.st = null; this.active = null; g.input.enabled = g.menu === 0; g.gps = null;   // (the results card is up after a pass/fail: no riding behind it)
  }
  abort(reason) { if (!this.active) return; const m = this.active; if (this.g.mp) this.g.mp.missionEnd(m, false, this.st ? this.st.t : 0); this.g.audio.fail(); this.g.ui.results(m, false, reason || m.fail, 0, null, this.st ? this.st.t : 0); this.cleanup(); this.g.resumeRadio(); }
  complete() {
    const g = this.g, m = this.active, st = this.st, t = st.t;
    if (m.story) return this.completeStory();
    const medal = this.medalFor(m, t); let mult = { gold: 1.5, silver: 1.2, bronze: 1.0 }[medal] || 0.6;
    if (m.special === 'fragile' || m.special === 'smooth') mult *= 0.7 + 0.3 * st.meter;
    const prev = g.save.missions[m.id]; const first = !prev;
    const rank = { gold: 3, silver: 2, bronze: 1 };
    const best = !prev ? { medal, time: t } : { medal: (rank[medal] || 0) > (rank[prev.medal] || 0) ? medal : prev.medal, time: Math.min(prev.time || 1e9, t) };
    g.save.missions[m.id] = best;
    const R = st.rival, beat = R && (R.t === null || t < R.t);
    if (beat) mult *= 1.25;
    const tip = st.comfortOn ? Math.round(m.reward * 0.25 * Math.max(0, Math.min(1, (st.meter - 0.5) / 0.4))) : 0;
    const cash = Math.round(m.reward * mult + (first ? m.reward * 0.5 : 0)) + tip;
    g.addCash(cash, null, true); g.persist();
    g.audio.success(); g.fx.emit('confetti', g.player.pos.x, g.player.pos.y + 3, g.player.pos.z, 0, 8, 0, 120, 4);
    const rv = R ? (beat ? ` You beat ${R.name}${R.t ? ` by ${(R.t - t).toFixed(1)} s` : ''} (+25%).` : ` ${R.name} beat you by ${(t - R.t).toFixed(1)} s.`) : '';
    if (g.mp) g.mp.missionEnd(m, true, t, medal);
    const cv = st.comfortOn ? (tip > 0 ? ` Smooth ride — the passengers tipped ${'$' + tip.toLocaleString('en-US')}.` : st.meter < 0.5 ? ' A rough ride — no tip this time.' : '') : '';
    if (st.mantas) { if (this.extras) for (const o of this.extras.objs) this.mk.remove(o); this.extras = { objs: st.mantas.objs, list: st.mantas.list, x: st.dest.x, z: st.dest.z, t: 120 }; st.objs = st.objs.filter((o) => !st.mantas.objs.includes(o)); }
    g.ui.results(m, true, m.win + rv + cv, cash, medal, t, first);
    this.cleanup(); g.resumeRadio();
  }
  comfort(dt, st, v) {
    const g = this.g; let dy = v.yaw - st.lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); st.lastYaw = v.yaw;
    const lat = Math.abs(dy / dt * v.speed), R = v.R, gentle = R && R.comfort ? 1 / R.comfort : 1;
    let loss = 0;
    if (lat > 3.2) loss += (lat - 3.2) * 0.022;
    if (v.boosting) loss += 0.035;
    if (loss > 0) { st.meter = Math.max(0, st.meter - loss * gentle * dt); st.cWhy = lat > 3.2 ? 'turns' : 'fast'; } else if (Math.abs(v.speed) < 25) st.meter = Math.min(1, st.meter + 0.012 * dt);
    const say = [[0.75, st.cWhy === 'fast' ? '“Ho — slow down, captain! My hat going fly off!”' : '“Ho — easy on da turns, captain!”'], [0.5, '“Uncle stay turning green… slow down!”'], [0.25, '“We like arrive ALIVE, ʻae?”']];
    for (let i = st.cWarn; i < say.length; i++) if (st.meter < say[i][0]) { st.cWarn = i + 1; g.ui.toast('Passengers: ' + say[i][1]); }
  }
  // the night dive at Keauhou: the boat lights draw the plankton, the plankton draw the mantas — they glide and loop
  // just under the surface in the glow (the job said "doing backflips" over empty water)
  spawnMantas(x, z) {
    // the "campfire": dive lights on the bottom shining up, a bright turquoise pool in the dark water, with the mantas
    // looping through it as dark shapes and flashing white bellies. Drawn after the sea (which writes no depth and,
    // ~80% opaque out here, used to bury a glow drawn under it into a dull grey disc), so it reads at night.
    const objs = [], list = [];
    if (!this._glowTex) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'), gr = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(215,253,255,1)'); gr.addColorStop(0.3, 'rgba(120,232,255,0.8)'); gr.addColorStop(0.65, 'rgba(40,160,220,0.32)'); gr.addColorStop(1, 'rgba(0,70,130,0)');
      c.fillStyle = gr; c.fillRect(0, 0, 128, 128); this._glowTex = new THREE.CanvasTexture(cv); this._glowTex.colorSpace = THREE.SRGBColorSpace;
    }
    const glow = new THREE.Mesh(new THREE.CircleGeometry(19, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this._glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    glow.position.set(x, 0.05, z); glow.renderOrder = 3; this.mk.group.add(glow); objs.push(glow);
    // dark backs, white bellies: each wing is two back-to-back triangles, one material each way up
    const top = new THREE.MeshLambertMaterial({ color: '#202a33', transparent: true, opacity: 0.94 }), belly = new THREE.MeshLambertMaterial({ color: '#e4ecef', transparent: true, opacity: 0.94 });
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 1.1, 2.3, 0, -0.35, 0, 0, -0.9, 0, 0, 1.1, 0, 0, -0.9, 2.3, 0, -0.35], 3));
    wingGeo.addGroup(0, 3, 0); wingGeo.addGroup(3, 3, 1); wingGeo.computeVertexNormals();
    const body = new THREE.SphereGeometry(0.55, 10, 6).scale(1, 0.32, 1.9), bp = body.attributes.position, bc = [];
    for (let i = 0; i < bp.count; i++) { const w = bp.getY(i) < -0.03; bc.push(w ? 0.9 : 0.13, w ? 0.93 : 0.17, w ? 0.94 : 0.2); }
    body.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
    const bodyMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.94 });
    for (let i = 0; i < 5; i++) {
      const o = new THREE.Group(), b = new THREE.Mesh(body, bodyMat), L = new THREE.Mesh(wingGeo, [top, belly]), Rw = new THREE.Mesh(wingGeo, [top, belly]);
      Rw.scale.x = -1; o.add(b, L, Rw); o.scale.setScalar(0.85 + (i % 3) * 0.2);   // 3.9–5.7 m across: reef mantas
      for (const m of [b, L, Rw]) m.renderOrder = 4;   // (after the glow: dark shapes in the light, not washed out by it)
      this.mk.group.add(o); objs.push(o);
      list.push({ o, L, Rw, r: 4 + i * 2.6, a: i * 1.3, w: (0.32 + (i % 2) * 0.14) * (i % 2 ? 1 : -1), roll: 0, rollT: 2 + i * 2.2, x, z });
    }
    return { objs, list };
  }
  animMantas(dt, X) {
    const g = this.g, now = performance.now() / 1000, Wt = g.world.water;
    for (const M of X.list) {
      M.a += M.w * dt; const s = Math.sign(M.w), px = M.x + Math.sin(M.a) * M.r, pz = M.z + Math.cos(M.a) * M.r;
      M.o.position.set(px, Math.min(0.25, Wt.height(px, pz)) - 0.12, pz); M.o.rotation.set(0, M.a + s * Math.PI / 2, 0);   // just under the surface, riding the swell
      const f = Math.sin(now * 2.2 + M.r) * 0.34; M.L.rotation.z = f; M.Rw.rotation.z = -f;
      // a barrel roll at the surface: a wingtip slices up out of the water, then the white belly flashes in the lights
      M.rollT -= dt; if (M.rollT <= 0 && M.roll <= 0) { M.roll = Math.PI * 2; M.rollT = 5 + Math.random() * 6; }
      if (M.roll > 0) { M.roll -= Math.min(M.roll, dt * 4.2); M.o.rotateZ((Math.PI * 2 - M.roll) * s); if (Math.random() < dt * 6) g.fx.emit('spray', px, 0.2, pz, 0, 1.2, 0, 3, 0.45); }
    }
  }
  completeStory() {
    if (this.g.mp && this.active) this.g.mp.missionEnd(this.active, true, this.st ? this.st.t : 0, '');
    const g = this.g, m = this.active, st = this.st, t = st.t, prev = g.save.missions[m.id], first = !prev;
    // a ride for the Garage (Kawika's trail bike, Noe's Sky Cam…), handed over before the chapter counts as done: once it
    // does, garageSave quietly files the gift away itself and there's nothing new to say (v89: "New in your Garage" never
    // showed, and the Rescue helicopter you flew home in went back to Bo's bird the moment you landed)
    g.storyGift && g.storyGift(m.id);
    g.save.missions[m.id] = { medal: null, time: Math.min(t, prev && prev.time || 1e9) };
    if (g.save.ckpt && g.save.ckpt.id === m.id) delete g.save.ckpt;
    for (const id of m.lei || []) if (!g.save.lei.includes(id)) g.save.lei.push(id);
    const finale = !this.nextChapter() && m === this.story[this.story.length - 1];   // replaying an early chapter later isn't the finale
    if (finale) for (const k of Object.keys(REGION_NAME)) if (!g.save.islands.includes(k)) g.save.islands.push(k);
    const cash = first ? m.reward : Math.round(m.reward * 0.25);
    g.addCash(cash, null, true); g.persist();
    g.audio.success(); g.fx.emit('confetti', g.player.pos.x, g.player.pos.y + 3, g.player.pos.z, 0, 8, 0, finale ? 400 : 160, 5);
    if (st.crowd && st.crowd.length) {   // the family stays (cleanup would take them away with the ring), and so does the sunset for a few minutes
      st.objs = st.objs.filter((o) => !st.crowd.includes(o)); st.legObjs = st.legObjs.filter((o) => !st.crowd.includes(o));
      if (this.party) for (const o of this.party.objs) this.mk.remove(o);
      let props = []; try { props = this.stageParty(st.crowd); } catch (e) { console.warn('party', e); }
      this.party = { objs: st.crowd.concat(props), x: g.player.pos.x, z: g.player.pos.z, t: 600 }; g.partyHold = 240;
    }
    this.cleanup(); g.resumeRadio();
    this.refreshStory();
    const next = this.nextChapter(), v = g.player;
    // the next storyteller is right here (Shipwreck Beach, Kula, Kīhei, Niʻihau): roll straight into the next chapter
    const here = next && this.storySpot && Math.hypot(this.storySpot.pos[0] - v.pos.x, this.storySpot.pos[1] - v.pos.z) < 3500;
    g.ui.results(m, true, m.win, cash, null, t, first, { lei: m.lei, next, here, finale, onClose: here ? () => g.ui.dialog(this.storySpot, (mm) => g.ui.briefing(mm, () => this.start(mm))) : null });   // (with the route map, like talking to them yourself — chapter 3 went straight in without one)
  }
  // ---------- active mission logic ----------
  updateActive(dt) {
    const g = this.g, m = this.active, st = this.st, v = g.player, I = g.input;
    if (m.legs) return this.updateLegs(dt);
    if (st.phase === 'countdown') {
      st.countdown -= dt;
      if (st.countdown <= 0.5) { st.phase = 'go'; g.input.enabled = g.menu === 0; st.t = 0; }
      g.ui.missionHud(this); return;
    }
    if (v.crashT > 0 && m.special === 'fragile') { st.meter = 0; }
    st.t += dt;
    if (st.limit && st.t > st.limit) return this.abort('Out of time! ' + m.fail);
    if (m.special === 'fragile' && st.meter <= 0) return this.abort(m.fail);
    if (m.special === 'smooth' && st.meter <= 0) return this.abort(m.fail);
    if (m.vehicle !== v.kind) return this.abort('You left the ' + VNAME[m.vehicle].toLowerCase() + '!');
    const px = v.pos.x, py = v.pos.y, pz = v.pos.z;
    this.padCheck(st.dest, px, pz); this.waterCheck(st.dest, px, pz);
    if (m.type === 'race') {
      const c = st.ringObjs[st.cp];
      const d = m.vehicle === 'heli' ? Math.hypot(c.x - px, c.y - py, c.z - pz) : Math.hypot(c.x - px, c.z - pz);
      st.ringObjs.forEach((r, i) => { r.r.visible = r.b.visible = i >= st.cp && i <= st.cp + 2; r.r.material.opacity = i === st.cp ? 0.95 : 0.35; r.r.scale.setScalar(r.R * (i === st.cp ? 1 + Math.sin(this.mk.t * 5) * 0.05 : 1)); });
      g.objective = { x: c.x, y: c.y, z: c.z, label: `CP ${st.cp + 1}/${st.ringObjs.length}${c.sight ? ' · ' + c.sight.name : ''}` };
      // a bike also makes the checkpoint by riding across its gate line within the road's reach of the ring (cutting the
      // inside of a hairpin used to miss a 10 m ring and leave you hunting back for it)
      let gate = false;
      if (m.vehicle === 'bike' && st.lastP && c.dx !== undefined) {
        const s0 = (st.lastP[0] - c.x) * c.dx + (st.lastP[1] - c.z) * c.dz, s1 = (px - c.x) * c.dx + (pz - c.z) * c.dz;
        if (s0 < 0 && s1 >= 0) { const t = s0 / (s0 - s1), qx = st.lastP[0] + (px - st.lastP[0]) * t - c.x, qz = st.lastP[1] + (pz - st.lastP[1]) * t - c.z; gate = Math.hypot(qx, qz) < 18; }
      }
      st.lastP = [px, pz];
      if (gate || d < c.R * (m.vehicle === 'heli' ? 1.15 : 1.4)) {
        st.cp++; g.audio.checkpoint(); g.fx.emit('confetti', c.x, c.y + 3, c.z, 0, 4, 0, 25, 4);
        if (st.cp >= st.ringObjs.length) return this.complete();
        g.ui.flash(`Checkpoint ${st.cp}/${st.ringObjs.length}`);
        if (c.sight && g.sights) g.sights.seenRun.add(c.sight.id);   // the checkpoint already named it
      }
      if (m.vehicle === 'bike' && m.path) g.gps = this.raceLine(m, st.cp);
      if (st.rival) this.updateRival(dt);
    }
    if (m.type === 'delivery' || m.type === 'ferry') {
      const D = st.dest; const d = Math.hypot(D.x - px, D.z - pz);
      if (st.comfortOn && dt > 0) this.comfort(dt, st, v);
      if (m.id === 'manta_night' && d < 320 && !st.mantas) { st.mantas = this.spawnMantas(D.x, D.z); st.objs.push(...st.mantas.objs); }
      if (st.mantas) this.animMantas(dt, st.mantas);
      g.objective = { x: D.x, y: D.y, z: D.z, label: D.name };
      if (m.vehicle === 'bike' && m.path) g.gps = g.flatPath(m);
      if (m.special === 'melt') st.meter = Math.max(0, 1 - st.t / st.limit);
      const sp = v.kmh();
      const okLand = m.vehicle !== 'heli' || (v.landed && sp < 25);
      if (m.vehicle === 'heli' && v.kind === 'heli') v.landTarget = this.landAt(D);
      if (d < D.r && okLand && sp < (m.vehicle === 'heli' ? 25 : 45)) return this.complete();
    }
    if (m.type === 'rescue') {
      if (st.phase === 'goto') {
        const tgt = st.vlist.find(x => !x.done);
        g.objective = { x: tgt.x, y: tgt.y, z: tgt.z, label: m.kind === 'swimmer' ? 'Swimmer' : m.kind === 'sea' ? 'Paddler' : 'Stranded hiker' };
        const dh = Math.hypot(tgt.x - px, tgt.z - pz);
        tgt.o.rotation.y = Math.atan2(px - tgt.x, pz - tgt.z);
        tgt.o.userData.setWave(2);
        if (m.kind === 'swimmer' || m.kind === 'sea') { const wy = g.world.water.height(tgt.x, tgt.z); tgt.o.position.y = wy - 1.25; if (tgt.canoe) tgt.canoe.position.y = wy + 0.12; if (Math.random() < dt * 3) g.fx.emit('spray', tgt.x, 0.3, tgt.z, 0, 1, 0, 2, 0.6); }
        else { if (Math.random() < dt * 6) g.fx.emit('smoke', tgt.x + 2, tgt.y + 1, tgt.z, 0, 2, 0, 1, 0.5, [1, 0.45, 0.15]); if (g.world.veg && g.world.veg.setClear) g.world.veg.setClear(tgt.x, tgt.z, 15); }   // (the canopy hid the hikers and the winch line)
        let ok = false;
        if (m.vehicle === 'heli' && v.kind === 'heli') { if (m.kind === 'sea') v.landTarget = { x: tgt.x, z: tgt.z, r: 30 }; else v.hover = { x: tgt.x, z: tgt.z, r: 80, agl: 18 }; }
        if (m.vehicle === 'heli' && m.kind === 'sea') {   // open ocean: set down on the water beside them
          ok = dh < 30 && v.onWater && v.hspeed() < 5; v.winch.on = false;
          if (!ok && dh < 160) g.ui.prompt(v.onWater ? 'Taxi closer to the paddler' : 'Set down on the water beside the paddler');
        }
        else if (m.vehicle === 'heli') { const agl = py - tgt.y; ok = dh < 22 && agl > 3 && agl < 40 && v.hspeed() < 9; v.winch.on = dh < 40 && agl < 60; v.winch.len = Math.max(1, agl - 1.5) * (ok ? 1 - st.winch / 3.2 * 0.85 : 1); }
        else ok = dh < 14 && v.kmh() < 14;
        if (ok) { st.winch += dt * (v.R ? v.R.winch : 1); g.ui.prompt((m.vehicle === 'heli' ? (m.kind === 'sea' ? 'Paddler climbing aboard' : 'Winching') : 'Pulling aboard') + '… ' + Math.round(st.winch / 3 * 100) + '%'); }
        else st.winch = Math.max(0, st.winch - dt * 2);
        if (st.winch >= 3) {
          tgt.done = true; st.winch = 0; this.mk.group.remove(tgt.o); disposeDeep(tgt.o); this.mk.remove(tgt.b); if (tgt.canoe) { this.mk.group.remove(tgt.canoe); } st.victims++; g.audio.checkpoint();
          if (m.vehicle === 'heli') v.winch.on = false;
          if (st.vlist.every(x => x.done)) { st.phase = 'deliver'; g.ui.flash('Patient aboard — head to ' + st.dest.name); const b = this.mk.beam(VCOL.drop, 6, 600, true); b.position.set(st.dest.x, st.dest.y, st.dest.z); st.objs.push(b); st.dest.marks.push([b, 0]); }
          else g.ui.flash(`Rescued ${st.victims}/${st.vlist.length}`);
        }
      } else {
        const D = st.dest; g.objective = { x: D.x, y: D.y, z: D.z, label: D.name };
        const d = Math.hypot(D.x - px, D.z - pz);
        if (m.vehicle === 'heli' && v.kind === 'heli') v.landTarget = this.landAt(D);
        if (d < D.r && (m.vehicle !== 'heli' || v.landed) && v.kmh() < 30) return this.complete();
      }
    }
    if (m.type === 'photo') {
      const left = st.tlist.filter(t => !t.done);
      const best = left[0] || null;   // in the briefing's order (the nearest one first sent you somewhere the briefing's leg 1 wasn't)
      g.objective = best ? { x: best.x, y: best.y, z: best.z, label: 'Photo: ' + best.name } : null;
      const cam = g.world.camera, Hh = g.world.heights;
      // in frame, and nothing in the way: a ridge between you and the falls hides them however well you aim (a shot of
      // a hillside used to count)
      const inView = (t) => {
        const p = new THREE.Vector3(t.x, t.y + 20, t.z).project(cam); if (!(p.z < 1 && Math.abs(p.x) < 0.8 && Math.abs(p.y) < 0.85)) return false;
        const c = cam.position; for (let i = 1; i < 12; i++) { const f = i / 15, x = c.x + (t.x - c.x) * f, z = c.z + (t.z - c.z) * f, y = c.y + (t.y + 20 - c.y) * f; if (Hh.h(x, z) > y + 8) return false; }   // (not the last stretch: a fall's own gorge walls don't count)
        return true;
      };
      const can = left.find(t => Math.hypot(t.x - px, t.z - pz) < m.radius * (v.R ? v.R.photo : 1) && inView(t));   // (the Sky Cam reaches further)
      if (can) g.ui.prompt(`<b>E</b> Snap photo of ${can.name}`, true);
      if (can && I.just('KeyE', 'PadA', 'Enter')) {
        can.done = true; this.mk.remove(can.b); g.audio.shutter(); g.ui.photo(can.name); g.addCash(80);
        if (st.tlist.every(t => t.done)) return this.complete();
      }
    }
    if (m.type === 'fire') {
      const b = v.bucket;
      if (b.dropping > 0 && !st.dropOn) { st.dropOn = true; st.dropHit = false; }   // (a new drop: did it hit anything? see below)
      let alive = 0;
      for (const f of st.flist) {
        if (f.hp <= 0) continue; alive++;
        if (Math.random() < dt * 30 * f.hp) g.fx.emit('fire', f.x + (Math.random() - 0.5) * 30, f.y + 1, f.z + (Math.random() - 0.5) * 30, 0, 3, 0, 1, 4);
        if (Math.random() < dt * 24 * f.hp) { const fx2 = f.x + (Math.random() - 0.5) * 24, fz2 = f.z + (Math.random() - 0.5) * 24; g.fx.emit('flame', fx2, Math.max(0, g.world.heights.h(fx2, fz2)) + 1.5 + Math.random() * 7, fz2, 0, 3, 0, 1, 3); }
        if (Math.random() < dt * 7 * f.hp) { const fx2 = f.x + (Math.random() - 0.5) * 10, fz2 = f.z + (Math.random() - 0.5) * 10; g.fx.emit('blaze', fx2, Math.max(0, g.world.heights.h(fx2, fz2)) + 2 + Math.random() * 3, fz2, 0, 4, 0, 1, 2); }
        if (f.b) { const dP = Math.hypot(v.pos.x - f.x, v.pos.z - f.z), k = 0.2 + 0.8 * Math.min(1, Math.max(0, (dP - 160) / 380)); f.b.scale.x = f.b.scale.z = 3 * k; }   // (up close the fire marks itself: a thin line, not an orange pillar over it)
        if (Math.random() < dt * 8 * f.hp) g.fx.emit('smoke', f.x + (Math.random() - 0.5) * 20, f.y + 6, f.z + (Math.random() - 0.5) * 20, 1.5, 6, 0.5, 1, 6);
        if (Math.random() < dt * 7 * f.hp) { const Wd = g.weather; g.fx.emit('plume', f.x + (Math.random() - 0.5) * 16, f.y + 16, f.z + (Math.random() - 0.5) * 16, (Wd ? Wd.wx : -4) * 0.55, 7, (Wd ? Wd.wz : 2) * 0.55, 1, 5); }
        if (Math.random() < dt * 5 * f.hp) g.fx.emit('spark', f.x + (Math.random() - 0.5) * 18, f.y + 3, f.z + (Math.random() - 0.5) * 18, 0, 8, 0, 1, 3);
        if (f.glow) f.glow.material.opacity = (0.45 + 0.3 * Math.sin(this.mk.t * 9 + f.x) * Math.sin(this.mk.t * 5.3 + f.z)) * f.hp + 0.15 * f.hp;
        if (b.dropping > 0 && b.fill > 0 && Math.hypot(b.x - f.x, b.z - f.z) < 45 && b.y - f.y < 140) {
          st.dropHit = true;
          f.hp -= dt * 0.55; if (Math.random() < dt * 20) g.fx.emit('steam', f.x, f.y + 3, f.z, 0, 4, 0, 1, 10);
          if (f.hp <= 0) { this.mk.remove(f.b); if (f.glow) { this.mk.remove(f.glow); f.glow = null; } g.audio.checkpoint(); g.ui.flash('Hot spot out!'); for (let k = 0; k < 12; k++) g.fx.emit('steam', f.x + (Math.random() - 0.5) * 20, f.y + 2, f.z + (Math.random() - 0.5) * 20, 0, 5, 0, 1, 8); }
        }
      }
      if (g.world.veg && g.world.veg.setBurn) g.world.veg.setBurn(st.flist.map(f => ({ x: f.x, z: f.z, r: 60, burn: 1, hot: Math.max(0, f.hp) })));
      // a drop that hit nothing says so, and why (a full bucket emptied 270 ft up and 60 yards off used to just vanish)
      if (!(b.dropping > 0) && st.dropOn) {
        st.dropOn = false;
        if (!st.dropHit) {
          let nf = null, nd = 1e9; for (const f of st.flist) { if (f.hp <= 0) continue; const d = Math.hypot(b.x - f.x, b.z - f.z); if (d < nd) { nd = d; nf = f; } }
          if (nf) g.ui.flash(nd > 45 ? (nd < 400 ? `Missed by ${g.ui.dist(nd - 40)} — get right over the flames` : 'Missed — drop right over the flames') : 'Too high — come down lower before you drop');
        }
      }
      const tgt = b.fill > 0.5 ? st.flist.filter(f => f.hp > 0).sort((a, c) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(c.x - px, c.z - pz))[0] : null;
      if (tgt) { st.sea = null; g.objective = { x: tgt.x, y: tgt.y, z: tgt.z, label: 'Drop on the fire' }; if (Math.hypot(tgt.x - px, tgt.z - pz) < 70) g.ui.prompt('<b>E</b> Drop water', true); }
      else if (b.fill <= 0.5) {
        // an empty bucket: the pin and the line go to the nearest water it can dip in, not nowhere
        if (!st.sea || Math.hypot(st.sea.qx - px, st.sea.qz - pz) > 1500) { const w = this.fillPoint(px, pz, st.flist); st.sea = w ? { x: w.x, z: w.z, y: w.y, name: w.name, qx: px, qz: pz } : { x: px, z: pz, qx: px, qz: pz, none: true }; }
        g.objective = st.sea.none ? null : { x: st.sea.x, y: st.sea.y || 0, z: st.sea.z, label: st.sea.name ? 'Fill the bucket at ' + st.sea.name : 'Fill the bucket at sea' };
        g.ui.prompt('Fly low over the ' + (st.sea.name ? 'water' : 'ocean') + ' to fill the bucket (' + Math.round(b.fill * 100) + '%)');
      }
      if (b.fill < 0.98 && !b.dropping) v.hover = { agl: 12.5, water: true };   // one-stick flying dips the bucket for you over the sea
      if (I.just('KeyE', 'PadA', 'Enter')) v.drop();
      if (!alive) return this.complete();
    }
    if (m.type === 'spot') {
      const W = g.wildlife; let tgt = null, bd = 1e9;
      const cands = m.animal === 'whale' ? W.whales.filter(w => !w.spotted && w.st !== 'dive') : W.pods.filter(p => !p.spotted);
      for (const c of cands) { const d = Math.hypot(c.x - px, c.z - pz); if (d < bd) { bd = d; tgt = c; } }
      if (tgt && bd < 2500) g.objective = { x: tgt.x, y: 0, z: tgt.z, label: m.animal === 'whale' ? 'Humpback' : 'Dolphin pod' };
      else g.objective = { x: m.area[0], y: 0, z: m.area[1], label: 'Search area' };
      if (tgt && bd < (m.animal === 'whale' ? 220 : 150)) {
        g.ui.prompt(`<b>E</b> Photograph the ${m.animal === 'whale' ? 'whale' : 'pod'}`, true);
        if (I.just('KeyE', 'PadA', 'Enter')) { tgt.spotted = true; st.spotted++; g.audio.shutter(); g.ui.photo(m.animal === 'whale' ? 'Kohola (humpback)' : 'Naiʻa (spinner dolphins)'); if (st.spotted >= m.count) return this.complete(); }
      }
    }
    g.ui.missionHud(this);
  }
  // a landmark coming up during a story leg or relay: the family on the radio points it out
  callout(s, side) {
    const st = this.st, m = this.active; if (!st || !m || !m.legs) return false;
    const L = m.legs[st.leg] || {}, now = performance.now();
    if (now - (this.radioAt || 0) < 6500) return true;   // the radio is busy: let it pass quietly
    const who = (L.radio && L.radio[0] && L.radio[0][1]) || m.giver, ch = this.chars[who]; if (!ch) return false;
    const lead = ['Eh, look —', 'Ho, check \'em out —', 'Cuz,', 'Look, look —', 'Shoots, dere —'][Math.floor(Math.random() * 5)];
    this.radioAt = now; this.g.ui.radio(ch, `${lead} ${s.name}, ${side}! ${s.blurb}`);
    return true;
  }
  onBump(imp) { const st = this.st; if (!st || !this.active) return; if (this.active.special === 'fragile' || this.active.special === 'smooth') { const R = this.g.player && this.g.player.R, gentle = R ? (this.g.player.kind === 'boat' ? 1 / R.comfort : R.smooth) : 1; st.meter = Math.max(0, st.meter - imp * gentle / (this.active.special === 'smooth' ? 60 : 45)); this.g.ui.flash(this.active.special === 'smooth' ? 'Bumpy! Passengers spill drinks' : 'Careful with the cargo!'); } }
  statusText() { const st = this.st; if (!st) return ''; return (st.limit ? fmtTime(Math.max(0, st.limit - st.t)) : fmtTime(st.t)); }
}
