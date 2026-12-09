// Story hazards: what the family warns about on the radio now actually happens in the game.
//   wind  — the ʻAlenuihaha (chapter 6): gusts shove the helicopter sideways, swing its nose and knock it down; worst up high
//   storm — the Kona storm (chapter 8): the same gusts all leg long, much gentler in the last couple hundred feet over the
//           water ("keep her low over da water")
//   grade — Waipiʻo Valley Road (chapter 7): too fast downhill, or grabbing the brakes in a turn, and the bike slides out
//   reef  — the landing at Niʻihau (chapter 10): coral heads either side of a buoyed channel; come in fast and you hit it
// The playtest found every one of these was only words on the radio ("the ʻAlenuihaha… biggest wind": nothing happened;
// "25% grade, low gear": rode straight down; "da reef no forgive": 61 MPH through the ring).
import * as THREE from 'three';
import { VB, PROP_MAT, buoy } from './world/props.js';

const TRADE = (() => { const a = 240 * Math.PI / 180; return [Math.sin(a), -Math.cos(a)]; })();   // where the trades blow toward (WSW)

export class Hazards {
  constructor(game) { this.g = game; this.s = null; }

  // a leg begins: its hazard's state, and anything it puts in the world (handed back for the leg's own cleanup)
  begin(L, st) {
    const H = L && L.hazard;
    this.s = H ? { H, t: 0, gustT: 2 + Math.random() * 2, gust: 0, gA: 0, gV: 0, gdir: 1, gusts: 0, skid: 0, hist: [], warnT: 0, scrape: 0, hitT: 0, heads: [], inside: false } : null;
    if (st) st.speedCap = 0;
    if (!H) return [];
    if (H.k === 'reef') return this.buildReef(H);
    return [];
  }
  end(st) { this.s = null; if (st) st.speedCap = 0; }

  update(dt, L, st) {
    const S = this.s, g = this.g, v = g.player; if (!S || !v || v.crashT > 0) return;
    S.t += dt; S.warnT -= dt; S.hitT -= dt;
    const k = S.H.k;
    if ((k === 'wind' || k === 'storm') && v.kind === 'heli') this.gusts(dt, S, v, st);
    else if (k === 'grade' && v.kind === 'bike') this.grade(dt, S, v, st);
    else if (k === 'reef' && v.kind === 'boat') this.reef(dt, S, v, st);
  }

  // ---------- wind: gusts every few seconds, worse the higher you are ----------
  gusts(dt, S, v, st) {
    const g = this.g, H = S.H, W = g.world, x = v.pos.x, z = v.pos.z;
    let on = true;
    if (H.zone) on = Math.hypot(x - H.zone[0], z - H.zone[1]) < H.zone[2];
    if (on !== S.inside) {
      S.inside = on;
      if (on && H.k === 'wind') g.ui.flash('The ʻAlenuihaha — strong crosswind ahead');
    }
    if (!on || v.landed || v.onWater) { S.gust = 0; return; }
    g.hazardT = 0.6;   // no time-lapse through it: you're meant to feel this stretch
    const agl = v.pos.y - Math.max(0, W.heights.h(x, z));
    const storm = g.weather ? g.weather.storm || 0 : 0;
    const kAlt = H.k === 'storm'
      ? (agl < 70 ? 0.3 : 0.3 + 0.9 * Math.min(1, (agl - 70) / 230)) * Math.min(1.25, Math.max(0.5, storm * 1.6))
      : 0.45 + 0.65 * Math.min(1, Math.max(0, agl - 40) / 260);
    S.gustT -= dt;
    if (S.gustT <= 0 && S.gust <= 0) {
      S.gust = 1.4; S.gA = 6 + Math.random() * 8; S.gV = 2.5 + Math.random() * 3.5; S.gdir = Math.random() < 0.5 ? -1 : 1; S.gusts++;
      S.gustT = H.k === 'storm' ? 2.5 + Math.random() * 3.5 : 3.5 + Math.random() * 4;
      if (g.audio.whoosh) g.audio.whoosh();
      if (S.gusts === 1) g.ui.flash(H.k === 'storm' ? 'Gusts! Stay low over the water — it’s calmer down there' : 'Gust! Fly lower — the wind is calmer by the water');
    }
    if (S.gust > 0) {
      S.gust -= dt; const a = (S.gA / 1.4) * kAlt;
      v.vel.x += TRADE[0] * a * dt; v.vel.z += TRADE[1] * a * dt;   // shoved downwind, sideways to most crossings
      v.vy -= (S.gV / 1.4) * kAlt * dt;                               // and knocked down a little
      v.yawVel += S.gdir * 0.3 * kAlt * dt;                           // the nose swings (0.75 turned you ~12° a gust: 950 m off line in 25 s hands-off)
      g.cam.shake = Math.max(g.cam.shake || 0, 0.38 * kAlt);
    }
    if (agl > 160) g.ui.prompt(H.k === 'storm' ? 'Gusting hard up here — get down low over the water' : 'Big gusts up here — lower is calmer');
  }

  // ---------- grade: a speed limit on the steep, and no hard braking in the turns ----------
  grade(dt, S, v, st) {
    const g = this.g, H = S.H, I = g.input.s || {};
    const cap = H.max || 32, kmh = v.kmh(), mph = this.g.ui.unit === 'mph', lim = mph ? Math.round(cap * 0.6214) + ' mph' : cap + ' km/h';
    st.speedCap = cap;   // (the leg's limit, for the readouts: the steep stretches are where it's enforced)
    // said at the top, before the road tips over — v64's first cut only warned once you were already on the steep at
    // 60 km/h, and the skid had you down in a third of a second: the warning and the crash arrived together
    if (!S.pre) { S.pre = true; S.warnT = 25; g.ui.flash(`Steep road down ahead — keep it under ${lim}`); }
    S.hist.push([v.pos.x, v.pos.y, v.pos.z]); if (S.hist.length > 20) S.hist.shift();
    const a = S.hist[0], dx = v.pos.x - a[0], dz = v.pos.z - a[2], run = Math.hypot(dx, dz);
    const slope = run > 3 ? (v.pos.y - a[1]) / run : 0, steep = slope < -0.12 && v.onRoad !== false;
    if (steep && !S.wasSteep) S.graceT = 2.5;   // onto the steep: a couple of seconds to get on the brakes first
    S.wasSteep = steep; if (S.graceT > 0) S.graceT -= dt;
    if (steep) {
      if (S.warnT <= 0) g.ui.flash(`Steep grade — keep it under ${lim}`);
      S.warnT = 25;   // (said once on the way in, again only after a long flat stretch)
      g.ui.prompt(`Steep — under ${lim}, ease the brakes in the turns`);
      let add = 0;
      if (kmh > cap && !(S.graceT > 0)) add += 0.35 + (kmh - cap) / 25;
      if ((I.brake || 0) > 0.5 && Math.abs(I.steer || 0) > 0.55 && kmh > 20) add += 1.0;   // "no grab da brakes in da turns"
      S.skid += add * dt;
      if (add > 0 || (S.graceT > 0 && kmh > cap)) { v.yaw += (Math.random() - 0.5) * 0.04 * Math.max(0.3, Math.min(1, S.skid)); if (Math.random() < dt * 12) g.fx.emit('dust', v.pos.x, v.pos.y + 0.2, v.pos.z, 0, 1, 0, 2, 0.6); }
      if (add <= 0) S.skid = Math.max(0, S.skid - dt * 0.7);
      if (S.skid >= 1) { S.skid = 0; S.wasSteep = false; v.crash('grade'); }   // (and the grace again after the reset)
    } else S.skid = Math.max(0, S.skid - dt * 1.2);
  }

  // ---------- reef: coral heads, a buoyed way in, and a speed limit near the landing ----------
  buildReef(H) {
    const W = this.g.world, Hh = W.heights, [cx, cz, R] = H.zone, ax = H.dir[0], az = H.dir[1];   // dir: from the landing out to sea
    const px = -az, pz = ax, vb = new VB(), heads = this.s.heads;
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // buoys either side of the way in, every 90 m: red right returning (dir points out to sea, so +p is on your
    // LEFT on the way in — v64's first cut had them the wrong way round)
    const r0 = H.min || 60;   // (the heads and buoys start outside the landing's own ring)
    for (let d = Math.max(90, r0); d < R - 20; d += 90) for (const sd of [-1, 1]) {
      const bx = cx + ax * d + px * sd * 42, bz = cz + az * d + pz * sd * 42;
      vb.push(bx - cx, 0, bz - cz, 0, 2.4); buoy(vb, sd < 0 ? '#d62828' : '#2a9d4b'); vb.pop();
    }
    const foam = [];
    // coral heads: in the shallows round the landing, never in the way in
    for (let i = 0, tries = 0; i < 34 && tries < 400; tries++) {
      const r = r0 + rnd() * (R - r0 - 10), a = rnd() * Math.PI * 2, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const along = (x - cx) * ax + (z - cz) * az, lat = (x - cx) * px + (z - cz) * pz;
      if (along > -20 && Math.abs(lat) < 70) continue;
      const h = Hh.h(x, z, false); if (h > -0.4 || Hh.land(x, z) === 1) continue;
      const s = 1.4 + rnd() * 1.8; heads.push([x, z, s * 1.3]); i++;
      vb.ball(s, x - cx, 0.05, z - cz, i % 3 ? '#7d6b55' : '#8f7a5e', 1.3, 0.45, 1, 8, 5);
      vb.ball(s * 0.6, x - cx + s * 0.7, 0.1, z - cz - s * 0.4, '#6e5d4a', 1, 0.5, 1.2, 7, 4);
      foam.push([x - cx, z - cz, s]);   // and white water round it (built below, soft-edged)
    }
    const m = new THREE.Mesh(vb.build(), PROP_MAT); m.position.set(cx, 0, cz);
    this.g.missions.mk.group.add(m);
    // the white water round each head: a ragged ring, solid at the rock and fading out over a few metres (the first cut
    // was a flat white 14-sided disc — it read as paper on the water)
    const P = [], C = [], I = [], SEG = 20;
    for (const [hx, hz, hs] of foam) {
      const b0 = P.length / 3, jit = []; for (let k = 0; k < SEG; k++) jit.push(0.8 + rnd() * 0.55);
      for (let k = 0; k < SEG; k++) {
        const a2 = k / SEG * Math.PI * 2, ca = Math.cos(a2), sa = Math.sin(a2);
        for (const [rf, al] of [[1.05, 0.0], [1.3, 0.85], [1.75 * jit[k], 0.5], [2.6 * jit[k], 0.0]]) { P.push(hx + ca * hs * rf, 0.14, hz + sa * hs * rf); C.push(0.95, 0.98, 0.97, al); }
      }
      for (let k = 0; k < SEG; k++) { const k2 = (k + 1) % SEG; for (let r = 0; r < 3; r++) { const a0 = b0 + k * 4 + r, a1 = b0 + k2 * 4 + r; I.push(a0, a1, a0 + 1, a0 + 1, a1, a1 + 1); } }
    }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); fg.setIndex(I);
    const fm = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    fm.position.set(cx, 0, cz); fm.renderOrder = 3; this.g.missions.mk.group.add(fm);
    return [m, fm];
  }
  reef(dt, S, v, st) {
    const g = this.g, H = S.H, [cx, cz, R] = H.zone, x = v.pos.x, z = v.pos.z;
    const on = Math.hypot(x - cx, z - cz) < R;
    if (on !== S.inside) { S.inside = on; if (on) g.ui.flash('Reef ahead — slow, and stay between the buoys'); }
    if (!on) { st.speedCap = 0; S.scrape = 0; return; }
    g.hazardT = 0.6; const cap = H.max || 22; st.speedCap = cap;
    const kmh = Math.abs(v.kmh());
    g.ui.prompt(`Reef — under ${Math.round(cap * 0.54)} knots, between the buoys`);
    if (S.hitT > 0) return;
    for (const [hx, hz, hr] of S.heads) if (Math.hypot(x - hx, z - hz) < hr + 2.6 && kmh > 5) return this.strike(v, 'Hit a coral head! Ease in between the buoys');
    if (kmh > cap) { S.scrape += dt * (0.4 + (kmh - cap) / 12); if (Math.random() < dt * 10) g.fx.emit('spray', x, 0.3, z, 0, 2, 0, 4, 0.8); }
    else S.scrape = Math.max(0, S.scrape - dt * 0.6);
    if (S.scrape >= 1) this.strike(v, `Scraped the reef! Under ${Math.round(cap * 0.54)} knots near the landing`);
  }
  strike(v, msg) {
    const g = this.g, S = this.s; S.scrape = 0; S.hitT = 2.5;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    v.speed = 0; if (v.vel) v.vel.set(0, 0, 0); if (v.cruise) v.cruise = 0;
    v.pos.x -= fx * 7; v.pos.z -= fz * 7;   // bounced back off it
    g.audio.crash(); g.cam.shake = 0.9; g.fx.emit('splash', v.pos.x + fx * 6, 0.4, v.pos.z + fz * 6, 0, 4, 0, 24, 2);
    g.ui.flash(msg); if (g.missions.active) g.missions.onBump(60);
  }
}
