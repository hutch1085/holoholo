// Chase camera with mouse/touch/stick orbit, zoom, speed FOV, terrain clearance and shake.
import * as THREE from 'three';
import { damp, angDiff, clamp } from './core.js';

const CFG = {
  bike: [{ d: 6.2, h: 2.1, la: 1.1 }, { d: 10.5, h: 3.4, la: 1.2 }, { d: 3.2, h: 1.35, la: 1.2 }],
  heli: [{ d: 19, h: 5.5, la: 2 }, { d: 34, h: 10, la: 2 }, { d: 9, h: 3.2, la: 2.2 }],
  boat: [{ d: 12, h: 3.8, la: 1.6 }, { d: 20, h: 6.5, la: 1.6 }, { d: 6.5, h: 2.6, la: 1.6 }],
};
export class ChaseCam {
  constructor(camera, world) {
    this.cam = camera; this.w = world; this.yaw = 0; this.yo = 0; this.po = 0.12; this.zoom = 1; this.mode = 0;
    this.pos = new THREE.Vector3(); this.target = new THREE.Vector3(); this.shake = 0; this.fov = 62; this.first = true; this.extraFov = 0;
  }
  snap() { this.first = true; }
  update(dt, v, input) {
    const c = CFG[v.kind][this.mode];
    this.yo += input.look.x; this.po = clamp(this.po + input.look.y, -0.35, 1.25); input.look.x = input.look.y = 0;
    if (input.look.t > 1.6 && !input.look.active) { this.yo = damp(this.yo, 0, 2.2, dt); this.po = damp(this.po, 0.12, 2, dt); }
    if (input.wheel) this.zoom = clamp(this.zoom * (input.wheel > 0 ? 1.12 : 0.89), 0.5, 3.2);
    if (input.zoomMul && input.zoomMul !== 1) { this.zoom = clamp(this.zoom * input.zoomMul, 0.5, 3.2); input.zoomMul = 1; }   // pinch
    let heading = v.yaw;
    if (v.kind === 'bike' && v.speed < -1) heading = v.yaw;
    if (v.kind === 'heli') { const sp = v.hspeed(); if (sp > 25) { const vy = Math.atan2(v.vel.x, v.vel.z); heading = v.yaw + clamp(angDiff(v.yaw, vy), -0.6, 0.6) * 0.5; } }
    const k = this.first ? 1 : 1 - Math.exp(-(v.kind === 'heli' ? 3.2 : 5.5) * dt);
    this.yaw += angDiff(this.yaw, heading + this.yo) * k;
    const portrait = this.cam.aspect < 1; const d = c.d * this.zoom * (portrait ? 1.3 : 1), ph = this.po + (v.kind === 'heli' ? 0.1 : 0);
    const tgt = this.target.set(v.pos.x, v.pos.y + c.la, v.pos.z);
    if (v.crashT > 0 && v.kind === 'bike') tgt.y += 0.5;
    if (v.kind === 'bike' && v.inTunnel && v.gInfo && v.gInfo.s && v.crashT <= 0) {
      const si = v.gInfo.s; let dx = si.dx, dz = si.dz;
      if (dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw) < 0) { dx = -dx; dz = -dz; }
      const want = new THREE.Vector3(v.pos.x - dx * 5.6, si.h + 2.5, v.pos.z - dz * 5.6);
      if (this.first) { this.pos.copy(want); this.first = false; } else this.pos.lerp(want, 1 - Math.exp(-14 * dt));
      this.yaw = Math.atan2(dx, dz); this.yo = 0;
      this.cam.position.copy(this.pos);
      this.cam.lookAt(v.pos.x + dx * 6, si.h + 1.1, v.pos.z + dz * 6);
      this.fov = 64; if (Math.abs(this.cam.fov - this.fov) > 0.05) { this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); }
      return;
    }
    const back = Math.cos(ph) * d, up = Math.sin(ph) * d + c.h;
    const want = new THREE.Vector3(tgt.x - Math.sin(this.yaw) * back, tgt.y + up - c.la, tgt.z - Math.cos(this.yaw) * back);
    // terrain / water clearance
    const H = this.w.heights; let gy = v.kind === 'bike' && this.ground ? this.ground(want.x, want.z, v.pos.y + 1) : H.h(want.x, want.z, false);
    if (gy < 0.6) gy = Math.max(gy, this.w.water.height(want.x, want.z) + 0.6);
    if (want.y < gy + 1.4) want.y = gy + 1.4;
    // walls, carnival booths and set pieces between you and the camera: it comes in in front of them, instead of
    // showing the inside of a booth's back wall (the Carnival's opening seconds) or a building's
    let blocked = false;
    if (v.kind !== 'heli' || (v.alt || 0) < 40) {
      const W = this.w, B = W.buildings, PU = W.punahou, S = W.sites, dx = want.x - tgt.x, dy = want.y - tgt.y, dz = want.z - tgt.z, L = Math.hypot(dx, dz);
      const n = Math.min(14, Math.ceil(L / 0.8)); let f = 1;
      for (let i = 2; i <= n; i++) {
        const t = i / n, px = tgt.x + dx * t, py = tgt.y + dy * t, pz = tgt.z + dz * t;
        if ((B && B.collide(px, pz, 0.35, py)) || (PU && PU.collide && PU.collide(px, pz, 0.35, py)) || (S && S.collide(px, pz, 0.35, py))) { f = (i - 1) / n; break; }
      }
      if (f < 1) { f = Math.max(f, 1.8 / Math.max(L, 1.8)); want.set(tgt.x + dx * f, tgt.y + dy * f, tgt.z + dz * f); blocked = true; }
    }
    if (blocked && !this.first && this.pos.distanceToSquared(tgt) > want.distanceToSquared(tgt)) this.pos.copy(want);   // (in at once — easing in passes through the wall)
    if (this.first) { this.pos.copy(want); this.first = false; }
    else { const kk = 1 - Math.exp(-(v.kind === 'heli' ? 9 : 16) * dt); this.pos.lerp(want, kk); if (this.pos.y < gy + 1.2) this.pos.y = gy + 1.2; }
    this.cam.position.copy(this.pos);
    if (this.shake > 0) { const s = this.shake * 0.35; this.cam.position.x += (Math.random() - 0.5) * s; this.cam.position.y += (Math.random() - 0.5) * s; this.cam.position.z += (Math.random() - 0.5) * s; this.shake = Math.max(0, this.shake - dt * 2.2); }
    const look = tgt.clone(); if (v.kind !== 'heli') { look.x += Math.sin(v.yaw) * 2; look.z += Math.cos(v.yaw) * 2; }
    this.cam.lookAt(look);
    const sp = v.kmh ? v.kmh() : 0;
    const fov = (this.cam.aspect < 1 ? 74 : 60) + Math.min(16, sp / 14) + (v.cruise || 0) * 14 + (v.boosting ? 4 : 0) + this.extraFov;
    this.fov = damp(this.fov, fov, 3, dt);
    if (Math.abs(this.cam.fov - this.fov) > 0.05) { this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); }
    // a phone held upright: the vehicle sits lower on the screen, so a card in the middle (a lesson, Tutu's call) covers
    // the road far ahead instead of the bike and the road right in front of it
    // the view's own size (world.resize keeps it): setViewOffset sets the aspect, and on an iPhone Home Screen app the canvas can be taller than innerHeight
    const U = this.cam.userData, low = portrait && document.body.classList.contains('touchdev') ? 0.13 : 0, W = U.vw || innerWidth, Hh = U.vh || innerHeight;
    if (low !== this.vLow || W !== this.vW || Hh !== this.vH) {
      this.vLow = low; this.vW = W; this.vH = Hh;
      if (low) this.cam.setViewOffset(W, Hh, 0, -Math.round(Hh * low), W, Hh); else if (this.cam.view) this.cam.clearViewOffset();
    }
  }
  cycle() { this.mode = (this.mode + 1) % 3; }
}
