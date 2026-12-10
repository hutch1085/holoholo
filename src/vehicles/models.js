// Procedural low-poly models: vehicles, NPCs, wildlife.
import * as THREE from 'three';
import { CARVED, carvedMaterial } from './carved.js';
import { ENV } from '../world/env.js';
import { toCreasedNormals, mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { makeRiderBody, makeCharacter } from './people.js';
import { swapIn } from './cast.js';
import { mulberry } from '../core.js';

const L = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const S = (c, o = {}) => ENV.use(new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.3, ...o }), 0.9);
function mesh(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); return m; }
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const _up = new THREE.Vector3(0, 1, 0);
function rod(a, b, r, mat, seg = 10) { const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), mat); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(_up, d.normalize()); return m; }
const cyl = (r1, r2, h, s = 12) => new THREE.CylinderGeometry(r1, r2, h, s);
// bodies carved from the blueprint sheets (art/veh/*.bin); procedural fallback when a file is missing
const REF = { bike: '#cf2b29', heli: '#cf3b3b', boat: '#26385e' }, FIN = { bike: {}, heli: {}, boat: { roughness: 0.35 } };
function carved(name, paint) { const C = CARVED[name]; if (!C) return null; const m = new THREE.Mesh(C.geo, carvedMaterial(paint, REF[name], FIN[name])); m.userData.carved = true; return m; }

// rider: rounded capsule limbs posed between joints (sport tuck), full-face helmet with a glossy visor
export function makeRider(shirt = '#e85d3a', helmet = '#f2f2f2', skin = '#c68a5a') {
  const g = new THREE.Group();
  const shirtM = S(shirt, { roughness: 0.75, metalness: 0 }), pants = S('#2a3240', { roughness: 0.8, metalness: 0 }), boot = S('#151618', { roughness: 0.6, metalness: 0.1 });
  const glove = S('#1b1c1f', { roughness: 0.7, metalness: 0 }), helm = S(helmet, { roughness: 0.18, metalness: 0.05 }), visor = S('#0e1620', { roughness: 0.05, metalness: 0.2 });
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const limb = (a, b, r, m) => { const d = b.clone().sub(a), L = d.length(); const c = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.01, L - 2 * r * 0.3), 4, 10), m); c.position.copy(a).add(b).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(_up, d.normalize()); return c; };
  // torso: pelvis -> chest, wider than deep
  const torso = limb(V(0, 0.98, -0.16), V(0, 1.33, 0.14), 0.16, shirtM); torso.scale.set(1.18, 1, 0.92); g.add(torso);
  g.add(limb(V(0, 1.38, 0.17), V(0, 1.45, 0.21), 0.06, shirtM));                                     // neck
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 20, 16), helm); head.position.set(0, 1.55, 0.25); head.scale.set(1, 0.97, 1.1); g.add(head);
  const vis = new THREE.Mesh(new THREE.SphereGeometry(0.159, 20, 12, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.36, Math.PI * 0.22), visor);   // faces +z
  vis.position.copy(head.position); vis.scale.copy(head.scale); g.add(vis);
  for (const s of [-1, 1]) {
    const sh = V(s * 0.2, 1.3, 0.12), el = V(s * 0.25, 1.1, 0.3), ha = V(s * 0.29, 0.9, 0.41);
    g.add(limb(sh, el, 0.058, shirtM), limb(el, ha, 0.05, shirtM));
    const gl = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), glove); gl.position.copy(ha); g.add(gl);
    const hip = V(s * 0.12, 0.95, -0.14), kn = V(s * 0.2, 0.83, 0.25), an = V(s * 0.17, 0.42, 0.06);
    g.add(limb(hip, kn, 0.085, pants), limb(kn, an, 0.065, pants));
    g.add(limb(an, V(s * 0.17, 0.4, 0.2), 0.055, boot));
  }
  return g;
}
// ride: the Garage's kit on Bo's street bike — 'trail' (long legs, knobby tyres, high fenders, number board, hand
// guards) or 'tourer' (tall screen, saddlebags, top case, crash bars)
export function makeBike(paint = '#d62828', shirt = '#ff7f11', ride = 'street') {
  const root = new THREE.Group(), lean = new THREE.Group(); root.add(lean);
  const body = S(paint, { roughness: 0.3, metalness: 0.4 }), black = L('#1b1c1e'), chrome = S('#cfd3d6', { roughness: 0.2, metalness: 0.9 }), tire = L('#121212');
  const BP = CARVED.bikeProf;
  const CB = BP ? null : carved('bike', paint), HB = CB && CARVED.bike.hdr;
  const wr = BP ? BP.P.wheelR : HB ? HB.wheelR : 0.33, wsc = (BP || HB ? wr / 0.345 : 1) * (ride === 'trail' ? 1.1 : 1);
  for (const z of [0.72, -0.72]) {
    const w = new THREE.Group(); w.position.set(0, wr, z); w.scale.setScalar(wsc);
    w.add(mesh(new THREE.TorusGeometry(0.27, 0.075, 8, 18), tire, 0, 0, 0, 0, Math.PI / 2));
    w.add(mesh(cyl(0.2, 0.2, 0.06, 12), chrome, 0, 0, 0, 0, 0, Math.PI / 2));
    if (ride === 'trail') {   // knobs round the tread
      const kg = []; for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2, g = new THREE.BoxGeometry(0.15, 0.05, 0.06); g.rotateX(a); g.translate(0, Math.sin(a) * 0.335, Math.cos(a) * 0.335); kg.push(g); }
      w.add(new THREE.Mesh(mergeGeometries(kg), tire));
    }
    lean.add(w); (root.userData.wheels ||= []).push(w);
  }
  if (BP) {
    const shell = new THREE.Mesh(BP.geo, carvedMaterial(paint, REF.bike)); shell.userData.carved = true; lean.add(shell);
    const metal = S('#b9bec4', { roughness: 0.25, metalness: 0.85 }), dark = S('#202226', { roughness: 0.5, metalness: 0.4 });
    for (const s of [-1, 1]) {
      lean.add(rod(new THREE.Vector3(s * 0.075, BP.P.wheelR, 0.72), new THREE.Vector3(s * 0.075, 0.9, 0.47), 0.03, metal));     // forks
      lean.add(rod(new THREE.Vector3(s * 0.07, BP.P.wheelR, -0.72), new THREE.Vector3(s * 0.08, 0.34, -0.12), 0.035, dark));    // swingarm
      lean.add(rod(new THREE.Vector3(s * 0.08, 0.88, 0.45), new THREE.Vector3(s * 0.3, 0.86, 0.39), 0.018, dark));             // clip-on bars
      lean.add(mesh(new THREE.SphereGeometry(0.035, 10, 8), dark, s * 0.31, 0.86, 0.39));                                       // grips
    }
    lean.add(rod(new THREE.Vector3(0.14, 0.2, 0.1), new THREE.Vector3(0.17, 0.5, -0.62), 0.055, metal));                     // exhaust
  } else if (CB) lean.add(CB);
  else {
    lean.add(mesh(box(0.28, 0.28, 0.75), body, 0, 0.78, 0.12));          // tank
    lean.add(mesh(box(0.3, 0.12, 0.62), black, 0, 0.83, -0.38));         // seat
    lean.add(mesh(box(0.26, 0.34, 0.9), black, 0, 0.55, -0.05));         // engine block
    lean.add(mesh(new THREE.ConeGeometry(0.24, 0.55, 4), body, 0, 0.92, 0.62, Math.PI / 2 + 0.25, Math.PI / 4, 0)); // fairing
    lean.add(mesh(box(0.34, 0.12, 0.52), body, 0, 0.66, -0.65, 0.12));  // tail
    lean.add(mesh(cyl(0.035, 0.035, 0.6, 6), chrome, 0, 0.82, 0.6, 0, 0, Math.PI / 2)); // bars
    lean.add(mesh(cyl(0.04, 0.04, 0.75, 6), chrome, 0, 0.6, 0.68, 0.45, 0, 0)); // forks
    lean.add(mesh(cyl(0.06, 0.08, 0.7, 8), chrome, 0.2, 0.42, -0.5, Math.PI / 2 - 0.15, 0, 0)); // exhaust
  }
  let A = HB ? { head: HB.head, tail: HB.tail, seatY: HB.seatY } : null;
  if (BP) {
    const o = BP.P.outer, front = o.filter(p => p[1] > 0.55 && p[1] < 0.95).reduce((a, p) => p[0] > a[0] ? p : a, [-9, 0]), back = o.reduce((a, p) => p[0] < a[0] ? p : a, [9, 0]);
    A = { head: [0, front[1], front[0] - 0.02], tail: [0, back[1], back[0]], seatY: o.filter(p => p[0] > -0.55 && p[0] < -0.2).reduce((a, p) => Math.max(a, p[1]), 0) };
  }
  const hl = mesh(new THREE.CircleGeometry(0.09, 12), new THREE.MeshBasicMaterial({ color: '#fff7d6' }), 0, A ? A.head[1] : 0.93, A ? A.head[2] + 0.03 : 0.92); lean.add(hl);
  const tl = mesh(box(0.16, 0.05, 0.03), new THREE.MeshBasicMaterial({ color: '#ff2a2a' }), 0, A ? A.tail[1] + 0.04 : 0.74, A ? A.tail[2] - 0.01 : -0.92); lean.add(tl);
  if (ride === 'trail') {
    lean.position.y = wr * 0.1;   // (the bigger wheels lift the whole bike)
    const fend = S(paint, { roughness: 0.45, metalness: 0.1 }), white = L('#f4f4f0'), dk = L('#202226');
    lean.add(mesh(box(0.15, 0.035, 0.62), fend, 0, wr * 2.2 + 0.08, 0.78, 0.12));          // high front fender
    lean.add(mesh(box(0.16, 0.035, 0.6), fend, 0, (A ? A.tail[1] : 0.75) + 0.02, -0.95, -0.28));   // rear fender, kicked up
    lean.add(mesh(box(0.26, 0.2, 0.025), white, 0, A ? A.head[1] + 0.02 : 0.95, (A ? A.head[2] : 0.9) + 0.04, -0.25));   // number board
    for (const sx of [-1, 1]) lean.add(mesh(box(0.06, 0.07, 0.18), fend, sx * 0.33, 0.9, 0.42));   // hand guards
    lean.add(mesh(box(0.05, 0.05, 0.5), dk, 0.17, 0.62, -0.45, -0.35));                     // high pipe
  } else if (ride === 'tourer') {
    const bag = S(paint, { roughness: 0.4, metalness: 0.3 }), glassS = S('#b8d4e6', { roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.45 }), metal = S('#b9bec4', { roughness: 0.25, metalness: 0.85 });
    const ty = A ? A.tail[1] : 0.74, tz = A ? A.tail[2] : -0.9;
    for (const sx of [-1, 1]) lean.add(mesh(new RoundedBoxGeometry(0.2, 0.34, 0.52, 3, 0.06), bag, sx * 0.27, ty - 0.22, tz + 0.32));   // saddlebags
    lean.add(mesh(new RoundedBoxGeometry(0.42, 0.28, 0.36, 3, 0.06), bag, 0, ty + 0.2, tz + 0.12));   // top case
    lean.add(mesh(box(0.42, 0.4, 0.015), glassS, 0, (A ? A.head[1] : 0.93) + 0.3, (A ? A.head[2] : 0.9) - 0.12, -0.42));   // tall screen
    for (const sx of [-1, 1]) lean.add(rod(new THREE.Vector3(sx * 0.12, 0.35, 0.45), new THREE.Vector3(sx * 0.3, 0.45, 0.35), 0.018, metal));   // crash bars
  }
  const rider = makeRiderBody(shirt, undefined, { pack: false }); if (A) rider.position.y = A.seatY - 0.89; lean.add(rider); root.userData.rider = rider;
  // the rider: the jet-ski riders' figure (the same seated pose), short hair, no beard, a tank top in the rider's colour.
  // (It was the hiker, with long hair, a full beard and a hiking pack and bedroll: from the chase camera the pack stood
  // out past his shoulders like shoulder pads, and the ask was for a generic local rider — playtest, v72.)
  swapIn(rider, 'art/people/riders.png', 'ski', { shirt, pants: '#4b4236', skin: '#d9a07a', hair: '#3a2617' });
  root.userData.lean = lean; root.userData.light = hl;
  return root;
}
// ride: the Garage's kit on Bo's bird — 'rescue' (floats on the skids, a winch arm, a searchlight; a bit bigger) or
// 'skycam' (a camera ball under the nose; a bit smaller and lighter)
export function makeHeli(paint = '#d62828', stripe = '#f4f1de', ride = 'tour') {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const p = S(paint, { roughness: 0.35, metalness: 0.35 }), w = S(stripe, { roughness: 0.4 }), glass = S('#20313f', { roughness: 0.05, metalness: 0.8, transparent: true, opacity: 0.85 }), dark = L('#222428'), metal = S('#9aa0a6', { metalness: 0.7, roughness: 0.3 });
  const CH = carved('heli', paint), HH = CH && CARVED.heli.hdr;
  if (CH) body.add(CH);
  else {
    const cab = new THREE.SphereGeometry(1, 20, 14); cab.scale(1.15, 1.05, 1.9);
    body.add(mesh(cab, p, 0, 1.75, 0.4));
    const gl = new THREE.SphereGeometry(1.02, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.42); gl.scale(1.1, 1.0, 1.6); gl.rotateX(-Math.PI / 2 + 0.35);
    body.add(mesh(gl, glass, 0, 1.95, 1.05));
    body.add(mesh(box(2.0, 0.18, 2.4), w, 0, 1.2, 0.2));
    const boom = cyl(0.22, 0.42, 5.2, 10); boom.rotateX(Math.PI / 2); body.add(mesh(boom, p, 0, 2.1, -3.3));
    body.add(mesh(box(0.12, 1.4, 0.8), p, 0, 2.7, -5.6, 0.25));
    body.add(mesh(box(1.8, 0.08, 0.45), w, 0, 2.15, -5.2));
    body.add(mesh(cyl(0.18, 0.25, 0.55, 10), dark, 0, 2.9, 0.1));        // mast
    for (const s of [-1, 1]) {
      body.add(mesh(cyl(0.06, 0.06, 3.6, 6), metal, s * 1.05, 0.12, 0.3, Math.PI / 2));
      for (const z of [-0.5, 1.1]) body.add(mesh(cyl(0.045, 0.045, 1.0, 6), metal, s * 0.85, 0.6, z, 0, 0, s * 0.35));
    }
  }
  const rotor = new THREE.Group(); rotor.position.set(0, 3.2, 0.1);
  const bladeM = L('#2b2d31');
  for (let i = 0; i < 4; i++) { const b = mesh(box(0.32, 0.05, 5.4), bladeM, 0, 0, 2.7); const arm = new THREE.Group(); arm.rotation.y = i * Math.PI / 2; arm.add(b); rotor.add(arm); }
  rotor.add(mesh(cyl(0.25, 0.25, 0.25, 10), metal));
  const disc = mesh(new THREE.CircleGeometry(5.5, 32), new THREE.MeshBasicMaterial({ color: '#30343a', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), 0, 0.02, 0, -Math.PI / 2);
  rotor.add(disc);
  body.add(rotor);
  const tr = new THREE.Group(); if (HH) tr.position.set(0.3, HH.tailY, HH.tailZ + 0.5); else tr.position.set(0.18, 2.6, -5.75);
  for (let i = 0; i < 2; i++) tr.add(mesh(box(0.05, 1.3, 0.14), bladeM, 0, 0, 0, i * Math.PI / 2, 0, 0));
  body.add(tr);
  const nav1 = mesh(new THREE.SphereGeometry(0.08, 6, 6), new THREE.MeshBasicMaterial({ color: '#ff3030' }), -1.1, 1.5, 0.4), nav2 = mesh(new THREE.SphereGeometry(0.08, 6, 6), new THREE.MeshBasicMaterial({ color: '#30ff60' }), 1.1, 1.5, 0.4);
  if (HH) { nav1.position.x = -HH.navX - 0.03; nav2.position.x = HH.navX + 0.03; }
  if (HH && HH.skid) {      // clean procedural landing skids (tubes carve badly from drawings)
    const k = HH.skid, sx = Math.min(1.06, k.x), sk = S('#2b2e33', { roughness: 0.4, metalness: 0.6 }), V = (x, y, z) => new THREE.Vector3(x, y, z);
    for (const s of [-1, 1]) {
      body.add(rod(V(s * sx, 0.055, k.z0), V(s * sx, 0.055, k.z1), 0.045, sk), rod(V(s * sx, 0.055, k.z1), V(s * sx, 0.24, k.z1 + 0.3), 0.045, sk));
      for (const t of [0.2, 0.72]) { const z = k.z0 + (k.z1 - k.z0) * t; body.add(rod(V(s * sx, 0.055, z), V(s * 0.5, k.belly + 0.06, z + 0.04), 0.04, sk)); }
    }
  }
  body.add(nav1, nav2);
  if (ride === 'rescue') {
    const k = HH && HH.skid ? HH.skid : { x: 1.05, z0: -1.2, z1: 1.7 }, sx = Math.min(1.06, k.x), fl = S('#f4f1ec', { roughness: 0.5, metalness: 0.05 }), band = S('#e03a2f', { roughness: 0.5 }), metal2 = S('#9aa0a6', { metalness: 0.7, roughness: 0.3 });
    for (const s of [-1, 1]) {   // pop-out floats along the skids, red-banded
      const len = (k.z1 - k.z0) + 0.5, f = new THREE.CapsuleGeometry(0.2, len, 4, 12); f.rotateX(Math.PI / 2); body.add(mesh(f, fl, s * (sx + 0.05), 0.2, (k.z0 + k.z1) / 2));
      body.add(mesh(cyl(0.205, 0.205, 0.22, 12), band, s * (sx + 0.05), 0.2, (k.z0 + k.z1) / 2, Math.PI / 2));
    }
    body.add(rod(new THREE.Vector3(0.95, 2.35, 0.75), new THREE.Vector3(1.55, 2.5, 0.75), 0.05, metal2), mesh(box(0.22, 0.2, 0.28), metal2, 1.6, 2.42, 0.75));   // winch arm
    body.add(mesh(cyl(0.12, 0.15, 0.22, 12), metal2, 0, 0.55, 1.75, Math.PI / 2 + 0.5), mesh(new THREE.CircleGeometry(0.11, 12), new THREE.MeshBasicMaterial({ color: '#fffbe6' }), 0, 0.5, 1.87, 0.5 - Math.PI / 2 + Math.PI));   // searchlight
    root.scale.setScalar(1.08);
  } else if (ride === 'skycam') {
    const dk = S('#1c1f24', { roughness: 0.3, metalness: 0.6 }), lens = S('#0c2a44', { roughness: 0.02, metalness: 0.9 });
    body.add(mesh(new THREE.SphereGeometry(0.26, 16, 12), dk, 0, 0.62, 1.95), mesh(new THREE.CircleGeometry(0.12, 16), lens, 0, 0.6, 2.21));   // gimbal ball and lens
    body.add(mesh(cyl(0.05, 0.05, 0.3, 8), dk, 0, 0.82, 1.92));
    root.scale.setScalar(0.92);
  }
  // fire bucket (hidden unless needed)
  const bucket = new THREE.Group();
  const line = mesh(cyl(0.025, 0.025, 1, 4), dark, 0, 0, 0); bucket.add(line);
  const bk = mesh(cyl(0.75, 0.5, 1.2, 12), L('#ff7a1a'), 0, 0, 0); bucket.add(bk);
  const water = mesh(cyl(0.7, 0.7, 0.05, 12), L('#3aa0d8'), 0, 0, 0); bucket.add(water);
  bucket.visible = false; root.add(bucket);
  // winch line + basket
  const winch = new THREE.Group(); const wl = mesh(cyl(0.02, 0.02, 1, 4), L('#dddddd')); winch.add(wl);
  const basket = mesh(box(0.9, 0.35, 1.8), L('#ffcc00')); winch.add(basket); winch.visible = false; root.add(winch);
  root.userData = { body, rotor, tail: tr, disc, bucket, bucketLine: line, bucketBody: bk, bucketWater: water, winch, winchLine: wl, basket };
  return root;
}
// centre-console sport-fisher (Uncle Bo's "Kuʻu Lei"): lofted planing hull (V bottom, chines, sweeping sheer, open deck
// well) in the garage colour with a white swoosh and gold pinstripe, rub rail, twin outboards with turning props, a
// console with wheel, throttle and a glowing screen, T-top with rocket launcher (four rods), antennas and an LED bar,
// bolsters, cooler seat, cleats, nav lights. Static parts are merged per material: a handful of draw calls, not fifty.
function buildBoat(paint, opts = {}) {
  const N = 34, z0 = -3.2, z1 = 4.3, C = new THREE.Color();
  const WHITE = '#f3f4f2', BOOT = '#f3f4f2', BOTTOM = '#1f2b39', DECK = '#cfd3d6', GOLD = '#e8b43a';
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const ring = (t) => {
    const z = z0 + (z1 - z0) * t, bowT = Math.max(0, (z - 0.9) / (z1 - 0.9));
    const b = 1.27 * Math.sqrt(Math.max(1e-4, 1 - Math.pow(bowT, 1.9))) * (1 - 0.05 * (1 - t));
    const yg = 0.86 + 0.3 * Math.pow(t, 2.2), yk = -0.48 + 1.48 * Math.pow(Math.max(0, (z - 1.5) / (z1 - 1.5)), 2.1);
    const yc = Math.min(yk + 0.36 * b, yg - 0.05), yd = Math.min(Math.max(0.3, yk + 0.3), yg - 0.16), tw = Math.min(0.085, b * 0.45);
    const side = (y) => { const f = Math.min(1, Math.max(0, (y - yc) / Math.max(1e-3, yg - yc))); return [0.82 * b + (b - 0.82 * b) * f, yc + (yg - yc) * f]; };
    const sT = side(0.32), sB = side(0.17), wl = side(0.03);
    const R = [[b, yg], sT, sB, wl, [0.82 * b, yc], [0, yk]];
    const L = R.slice(0, 5).reverse().map(p => [-p[0], p[1]]);
    return { z, b, yg, pts: [...R, ...L, [-(b - tw), yg], [-(b - tw - 0.02), yd], [b - tw - 0.02, yd], [b - tw, yg]] };
  };
  // painted topsides above a white boot stripe; across them a white swoosh rising to the bow with a gold pinstripe on top
  const seg = [['P', 1], ['P', 1], [BOOT, 0], [BOTTOM, 0.188], [BOTTOM, 0.188], [BOTTOM, 0.188], [BOTTOM, 0.188], [BOOT, 0], ['P', 1], ['P', 1], [WHITE, 0], [WHITE, 0], [DECK, 0], [WHITE, 0], [WHITE, 0]];
  const swoosh = (y, z) => {   // 0 paint, 1 white band, 2 gold pin
    if (z < -2.9 || z > 3.75) return 0;
    const c = 0.5 + 0.42 * sm(-3.2, 3.9, z), w = 0.075 * (1 - 0.65 * sm(2.4, 3.75, z)) * sm(-2.9, -2.2, z);
    if (Math.abs(y - c) < w) return 1;
    if (y > c + w && y < c + w + 0.026 * sm(-2.9, -2.2, z) * (1 - sm(3.2, 3.75, z))) return 2;
    return 0;
  };
  const pos = [], col = [], zon = [];
  const put = (p, c, zc) => { pos.push(...p); if (c === 'P') C.set(paint); else C.set(c); col.push(C.r, C.g, C.b); zon.push(zc); };
  const rings = []; for (let i = 0; i <= N; i++) rings.push(ring(i / N));
  for (let i = 0; i < N; i++) {
    const A = rings[i], B = rings[i + 1], n = A.pts.length;
    for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n; let [c, zc] = seg[k];
      const a = [A.pts[k][0], A.pts[k][1], A.z], b = [A.pts[k2][0], A.pts[k2][1], A.z], c2 = [B.pts[k2][0], B.pts[k2][1], B.z], d = [B.pts[k][0], B.pts[k][1], B.z];
      if (c === 'P') { const sw = swoosh((a[1] + b[1] + c2[1] + d[1]) / 4, (A.z + B.z) / 2); if (sw === 1) { c = WHITE; zc = 0; } else if (sw === 2) { c = GOLD; zc = 0; } }
      put(a, c, zc); put(d, c, zc); put(c2, c, zc); put(a, c, zc); put(c2, c, zc); put(b, c, zc);
    }
  }
  // transom
  const T = rings[0], tri = THREE.ShapeUtils.triangulateShape(T.pts.map(p => new THREE.Vector2(p[0], p[1])), []);
  const yb = T.pts[2][1] + 0.02;   // transom: bottom paint, the white boot band, then hull colour like the sides
  for (const [a, b, c] of tri) for (const k of [a, c, b]) { const p = T.pts[k]; put([p[0], p[1], T.z], p[1] < 0.03 ? BOTTOM : p[1] < yb ? WHITE : 'P', p[1] < 0.03 ? 0.188 : p[1] < yb ? 0 : 1); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g = toCreasedNormals(g, Math.PI / 5);
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('paint', new THREE.Float32BufferAttribute(zon, 1));
  const grp = new THREE.Group(), hull = new THREE.Mesh(g, carvedMaterial(paint, '#26385e', { roughness: 0.3 })); hull.userData.carved = true; grp.add(hull);
  // ---- fittings, merged per material ----
  const white = S(WHITE, { roughness: 0.3, metalness: 0 }), glass = S('#0f1822', { roughness: 0.05, metalness: 0.1 }), steel = S('#c7ccd1', { roughness: 0.22, metalness: 0.9 });
  const cushion = S('#2b3138', { roughness: 0.7, metalness: 0 }), black = S('#17191c', { roughness: 0.35, metalness: 0.2 }), rub = S('#3b4148', { roughness: 0.5, metalness: 0.1 });
  const canvas = S(paint, { roughness: 0.85, metalness: 0 }), deckM = S('#b9c0c4', { roughness: 0.9, metalness: 0 }), goldM = S(GOLD, { roughness: 0.4, metalness: 0.2 });
  const parts = new Map(), put2 = (m, ...geos) => { if (!parts.has(m)) parts.set(m, []); parts.get(m).push(...geos); };
  const RB = (w, h, d, r, seg2 = 3) => new RoundedBoxGeometry(w, h, d, seg2, Math.min(r, w / 2 - 0.005, h / 2 - 0.005, d / 2 - 0.005));
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const rodG = (a, b, r, s2 = 8) => { const d = b.clone().sub(a), g2 = new THREE.CylinderGeometry(r, r, d.length(), s2, 1); g2.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, d.clone().normalize())); g2.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return g2; };
  const tube = (pts, r, s2 = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(8, pts.length * 3), r, s2, false);
  const yd = 0.3, cz = 0.35;
  // rub rail along the sheer, both sides, and across the top of the transom
  for (const sx of [-1, 1]) { const pts = []; for (let i = 0; i <= 24; i++) { const R = ring(i / 24 * 0.985); pts.push(V3(sx * (R.b + 0.012), R.yg - 0.025, R.z)); } put2(rub, tube(pts, 0.034, 6)); }
  put2(rub, rodG(V3(-rings[0].b, rings[0].yg - 0.025, z0 - 0.01), V3(rings[0].b, rings[0].yg - 0.025, z0 - 0.01), 0.034, 6));
  // non-skid deck panels on the deck well, a shade darker than the white deck
  for (const [zA, zB] of [[-2.6, -0.5], [1.15, 2.2]]) { const R = ring((((zA + zB) / 2) - z0) / (z1 - z0)); put2(deckM, tg(new THREE.BoxGeometry(Math.max(0.4, (R.b - 0.32) * 2), 0.012, zB - zA), 0, yd + 0.006, (zA + zB) / 2)); }
  // padded bolsters along the inside of the gunwales
  for (const sx of [-1, 1]) { const pts = []; for (let i = 0; i <= 10; i++) { const t = 0.08 + i / 10 * 0.6, R = ring(t); pts.push(V3(sx * (R.b - 0.12), R.yg - 0.12, R.z)); } put2(cushion, tube(pts, 0.06, 6)); }
  // console: body, windscreen in a frame, dash with a screen, wheel, throttle, compass, grab rail
  put2(white, tg(RB(0.95, 1.0, 0.85, 0.08), 0, yd + 0.5, cz));
  put2(glass, tg(RB(0.9, 0.36, 0.04, 0.02), 0, yd + 1.14, cz + 0.36, -0.45));
  put2(steel, tube([V3(-0.47, yd + 1.0, cz + 0.42), V3(-0.47, yd + 1.3, cz + 0.28), V3(0, yd + 1.34, cz + 0.24), V3(0.47, yd + 1.3, cz + 0.28), V3(0.47, yd + 1.0, cz + 0.42)], 0.014, 6));
  put2(black, tg(RB(0.62, 0.08, 0.36, 0.02), 0, yd + 1.03, cz - 0.08, -0.35));
  const wheel = new THREE.TorusGeometry(0.17, 0.02, 8, 22); tg(wheel, -0.12, yd + 1.12, cz - 0.27, -0.55); put2(black, wheel);
  put2(steel, rodG(V3(-0.12, yd + 1.12, cz - 0.27), V3(-0.12, yd + 1.05, cz - 0.15), 0.022, 8));
  put2(black, tg(RB(0.12, 0.08, 0.16, 0.02), 0.24, yd + 1.07, cz - 0.17));
  put2(steel, rodG(V3(0.22, yd + 1.1, cz - 0.17), V3(0.22, yd + 1.26, cz - 0.24), 0.012, 6), rodG(V3(0.27, yd + 1.1, cz - 0.17), V3(0.27, yd + 1.26, cz - 0.24), 0.012, 6));
  put2(black, tg(new THREE.SphereGeometry(0.055, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, yd + 1.08, cz + 0.1));
  // leaning post with a backrest and rod holders, cooler seat in front of the console, bow seat
  put2(white, tg(RB(0.72, 0.62, 0.4, 0.05), 0, yd + 0.31, cz - 0.75)); put2(cushion, tg(RB(0.8, 0.14, 0.46, 0.05), 0, yd + 0.69, cz - 0.75), tg(RB(0.8, 0.34, 0.09, 0.04), 0, yd + 0.92, cz - 0.97, -0.12));
  for (const x of [-0.3, -0.1, 0.1, 0.3]) put2(steel, rodG(V3(x, yd + 0.62, cz - 0.95), V3(x * 1.1, yd + 0.84, cz - 1.0), 0.022, 8));
  put2(white, tg(RB(0.86, 0.42, 0.48, 0.05), 0, yd + 0.21, cz + 0.72)); put2(cushion, tg(RB(0.9, 0.08, 0.52, 0.04), 0, yd + 0.46, cz + 0.72));
  put2(cushion, tg(RB(1.9, 0.12, 0.5, 0.04), 0, yd + 0.33, 2.55));
  const kit = opts.ride || 'sport';
  if (kit === 'work') {
    // wheelhouse: white box over the console with a band of tinted windows, a roof in the boat's colour, a radar dome
    const wz = cz - 0.2, wy = yd + 1.25;
    put2(white, tg(RB(1.8, 1.5, 2.0, 0.08), 0, yd + 0.75, wz));
    put2(glass, tg(RB(1.84, 0.42, 1.7, 0.04), 0, wy, wz + 0.05), tg(RB(1.5, 0.42, 0.06, 0.02), 0, wy, wz + 1.0));
    put2(canvas, tg(RB(2.0, 0.1, 2.2, 0.04), 0, yd + 1.55, wz));
    put2(white, tg(new THREE.SphereGeometry(0.26, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, yd + 1.6, wz - 0.3), rodG(V3(0.5, yd + 1.6, wz - 0.6), V3(0.5, yd + 2.4, wz - 0.6), 0.02, 6));
    put2(steel, rodG(V3(0, yd, -2.75), V3(0, yd + 0.5, -2.75), 0.06, 10));   // towing post
    for (const sx of [-1, 1]) for (const t of [0.25, 0.5]) { const R = ring(t); put2(cushion, tg(new THREE.CylinderGeometry(0.1, 0.1, 0.5, 10), sx * (R.b + 0.08), R.yg - 0.35, R.z)); }   // fenders
  } else if (kit === 'racer') {
    put2(glass, tg(RB(1.6, 0.28, 0.5, 0.06), 0, yd + 1.05, cz + 0.45, -0.6));   // low wraparound screen
    for (const sx of [-1, 1]) { const pts = []; for (let i = 0; i <= 20; i++) { const R = ring(0.05 + i / 20 * 0.85); pts.push(V3(sx * (R.b + 0.02), R.yg - 0.16, R.z)); } put2(white, tube(pts, 0.045, 6)); }   // racing stripe
  }
  // T-top: four legs from the console, canvas in the hull colour with white piping, LED bar, rocket launcher with rods, antennas
  if (kit === 'sport') {   // (the workboat's wheelhouse and the racer have none)
  const tz = cz, tY = 2.34;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put2(steel, rodG(V3(sx * 0.42, yd + 1.0, cz + sz * 0.36), V3(sx * 0.66, tY - 0.04, tz + sz * 0.66), 0.03, 10));
  for (const sx of [-1, 1]) put2(steel, rodG(V3(sx * 0.66, tY - 0.05, tz - 0.7), V3(sx * 0.66, tY - 0.05, tz + 0.7), 0.024, 8));
  put2(canvas, tg(RB(1.5, 0.08, 1.7, 0.035), 0, tY, tz));
  put2(white, tube([V3(-0.75, tY - 0.01, tz - 0.86), V3(0.75, tY - 0.01, tz - 0.86)], 0.022, 6), tube([V3(-0.75, tY - 0.01, tz + 0.86), V3(0.75, tY - 0.01, tz + 0.86)], 0.022, 6));
  put2(black, tg(RB(1.0, 0.05, 0.06, 0.02), 0, tY - 0.07, tz + 0.82));
  put2(steel, rodG(V3(-0.6, tY + 0.05, tz - 0.78), V3(0.6, tY + 0.05, tz - 0.78), 0.02, 8));
  for (const [i, x] of [-0.48, -0.16, 0.16, 0.48].entries()) {
    // rocket-launcher holders angle the rods back over the cockpit, the way they ride when you're running
    const lean = (i - 1.5) * 0.12, hold = V3(x + lean * 0.12, tY + 0.3, tz - 0.98), top = V3(x + lean * 0.7, tY + 1.42, tz - 2.02), base = V3(x, tY + 0.02, tz - 0.78);
    put2(steel, rodG(base, hold, 0.028, 8));
    put2(black, rodG(hold, top, 0.011, 5));
    const rl = hold.clone().lerp(top, 0.2);
    put2(goldM, tg(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 10), rl.x, rl.y - 0.06, rl.z - 0.02, 0, 0, Math.PI / 2));
  }
  for (const sx of [-1, 1]) put2(white, rodG(V3(sx * 0.7, tY + 0.02, tz - 0.6), V3(sx * 0.78, tY + 1.55, tz - 0.95), 0.012, 5));
  }
  // bow rail on stanchions, cleats fore and aft
  const railPts = []; for (let i = 0; i <= 10; i++) { const t = 0.55 + 0.42 * i / 10, R = ring(t); railPts.push(V3(R.pts[0][0] - 0.06, R.pts[0][1] + 0.32, R.z)); }
  for (const sx of [-1, 1]) {
    put2(steel, tube(railPts.map(p => V3(sx * p.x, p.y, p.z)), 0.018, 6));
    for (let i = 0; i < railPts.length; i += 3) put2(steel, rodG(V3(sx * railPts[i].x, railPts[i].y, railPts[i].z), V3(sx * railPts[i].x, railPts[i].y - 0.32, railPts[i].z), 0.016, 6));
    for (const t of [0.06, 0.93]) { const R = ring(t); put2(steel, tg(RB(0.06, 0.04, 0.22, 0.015), sx * (R.b - 0.18), R.yg + 0.02, R.z)); }
  }
  // twin outboards on a bracket: white cowl, black wrap band, a stripe in the hull colour, midsection, gearcase, plate
  const props = [];
  for (const sx of [-0.44, 0.44]) {
    const ez = -3.52;
    put2(black, tg(RB(0.34, 0.5, 0.3, 0.04), sx, 0.86, -3.3));
    put2(white, tg(RB(0.5, 0.48, 0.68, 0.16), sx, 1.4, ez));
    put2(black, tg(RB(0.52, 0.2, 0.7, 0.08), sx, 1.12, ez));
    put2(canvas, tg(RB(0.512, 0.05, 0.69, 0.02), sx, 1.25, ez));
    put2(black, tg(RB(0.2, 0.72, 0.3, 0.05), sx, 0.66, ez + 0.02));
    put2(black, tg(RB(0.36, 0.03, 0.56, 0.012), sx, 0.24, ez - 0.02));
    const gc = new THREE.CapsuleGeometry(0.09, 0.34, 4, 10); tg(gc, sx, -0.05, ez - 0.04, Math.PI / 2); put2(black, gc);
    put2(black, tg(RB(0.05, 0.42, 0.18, 0.02), sx, 0.1, ez + 0.02), tg(RB(0.04, 0.2, 0.12, 0.015), sx, -0.22, ez - 0.02));
    // three-blade prop on its own group, turned by the boat
    const pg = new THREE.Group(); pg.position.set(sx, -0.05, ez - 0.27);
    const bladeGeo = []; for (let k = 0; k < 3; k++) { const bl = new THREE.BoxGeometry(0.06, 0.2, 0.015); bl.translate(0, 0.11, 0); bl.rotateY(0.45); bl.rotateZ(k * Math.PI * 2 / 3); bladeGeo.push(bl); }
    bladeGeo.push(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 8).rotateX(Math.PI / 2));
    pg.add(new THREE.Mesh(mergeSimple(bladeGeo), steel)); grp.add(pg); props.push(pg);
  }
  const fit = baked([...parts]); grp.add(fit);
  // name on both quarters: "KUʻU LEI · HONOLULU" in white with a dark edge (it reads on any garage colour)
  if (opts.name !== false) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const x = cv.getContext('2d');
    x.font = '900 64px "M PLUS Rounded 1c", "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    x.lineWidth = 9; x.strokeStyle = 'rgba(8,18,30,.85)'; x.strokeText('KUʻU LEI', 256, 54); x.fillStyle = '#ffffff'; x.fillText('KUʻU LEI', 256, 54);
    x.font = '800 22px "M PLUS Rounded 1c", Nunito, Arial, sans-serif'; x.lineWidth = 5; x.strokeText('HONOLULU, HI', 256, 104); x.fillStyle = '#ffe9b0'; x.fillText('HONOLULU, HI', 256, 104);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const dm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const R = ring(0.17);
    for (const sx of [-1, 1]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.29), dm); q.position.set(sx * (R.b + 0.016), 0.66, R.z); q.rotation.y = sx * Math.PI / 2; q.userData.noShadow = true; grp.add(q); }
  }
  grp.userData.props = props;
  return grp;
}
// the player's speedboat (and friends' boats in multiplayer, and mission rivals): someone at the wheel. Parked boats in
// harbours (sites.js) come without.
// opts.ride: the Garage's boats — 'work' (an enclosed wheelhouse instead of the T-top and fishing gear, a radar dome,
// towing post, fenders) or 'racer' (no T-top: a low wraparound screen, racing stripes, a longer, lower hull)
export function makeBoat(paint = '#1d6fb8', hullC = '#f4f4f0', opts = {}) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const CO = buildBoat(paint, opts); body.add(CO);
  if (opts.ride === 'racer') body.scale.set(0.92, 0.9, 1.12);
  else if (opts.ride === 'work') body.scale.set(1.06, 1.08, 1.04);
  if (opts.captain) {
    const cap = makeCharacter({ name: 'Captain', sex: 'm', shirt: opts.shirt || '#ff7f11', pants: '#33414f', skin: 2, hat: 'cap', hatc: '#1d2a3a', hairStyle: 'short', hairc: '#1d1510' });
    cap.position.set(0.02, 0.3, -0.27); cap.scale.setScalar(0.97);
    const A = cap.userData.arms; if (A) { A[0].rotation.x = -0.95; A[0].rotation.z = -0.12; A[1].rotation.x = -0.85; A[1].rotation.z = 0.2; }   // hands on the wheel and the throttle
    cap.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    body.add(cap);
  }
  root.userData = { body, props: CO.userData.props || [] };
  return root;
}
const CARC = ['#f2f2f2', '#c0c4c8', '#1d1f22', '#9a1b1f', '#2c4f7c', '#e8e2d0', '#556b3a', '#d06a2a', '#3b3e43', '#b8b8b0', '#f4c430', '#4a7fa8'];
export function makeCarGeo(kind) {
  // returns {body:BufferGeometry, detail:BufferGeometry} for instancing
  const parts = [];
  const add = (g, x, y, z) => { g.translate(x, y, z); parts.push(g); };
  // rounded body + a cabin whose top pulls in (raked windscreen and rear glass), instead of two plain boxes
  const rbx = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 1, Math.min(r, h / 2 - 0.01, w / 2 - 0.01));   // chamfered: ~110 tris a box (cars are many)
  const taper = (g, kx, kz, dz = 0) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * kx); p.setZ(i, p.getZ(i) * kz + dz); } g.computeVertexNormals(); return g; };
  if (kind === 0) { add(rbx(1.8, 0.62, 4.4, 0.2), 0, 0.62, 0); add(taper(rbx(1.6, 0.55, 2.3, 0.18), 0.86, 0.74, -0.1), 0, 1.2, -0.2); }
  else if (kind === 1) { add(rbx(1.95, 0.75, 5.2, 0.2), 0, 0.72, 0); add(taper(rbx(1.85, 0.75, 2.2, 0.16), 0.92, 0.86), 0, 1.45, 0.7); add(rbx(1.95, 0.25, 2.4, 0.08), 0, 1.15, -1.4); }
  else if (kind === 2) { add(rbx(1.9, 0.8, 4.4, 0.22), 0, 0.75, 0); add(taper(rbx(1.8, 0.75, 3.1, 0.18), 0.92, 0.9, -0.05), 0, 1.5, -0.4); }
  else { add(rbx(1.85, 0.7, 3.8, 0.24), 0, 0.7, 0); add(taper(rbx(1.75, 0.8, 1.9, 0.22), 0.88, 0.78, -0.08), 0, 1.4, -0.4); }
  const body = mergeSimple(parts);
  const det = [];
  for (const [x, z] of [[-0.88, 1.4], [0.88, 1.4], [-0.88, -1.4], [0.88, -1.4]]) { const w = cyl(0.36, 0.36, 0.26, 10); w.rotateZ(Math.PI / 2); w.translate(x, 0.36, kind === 1 ? z * 1.15 : z); det.push(w); }
  const gh = [0.42, 0.55, 0.55, 0.58][kind], gy = [1.25, 1.5, 1.55, 1.45][kind], gz = [-0.2, 0.7, -0.4, -0.4][kind], gd = [2.1, 2.0, 2.9, 1.75][kind], gw = [1.62, 1.87, 1.82, 1.77][kind];
  const kx = [0.86, 0.92, 0.92, 0.88][kind], kz = [0.74, 0.86, 0.9, 0.78][kind];
  const glass = taper(rbx(gw, gh, gd, 0.12), kx + 0.02, kz + 0.02); glass.translate(0, gy, gz); det.push(glass);
  // head and tail lamps (lit at night): warm white in front, red behind
  const half = [2.2, 2.6, 2.2, 1.9][kind], ly = [0.72, 0.86, 0.88, 0.8][kind], lamps = [], cols = [];
  for (const sx of [-0.62, 0.62]) for (const [z, c] of [[half + 0.02, [1, 0.93, 0.76]], [-half - 0.02, [1, 0.08, 0.04]]]) {
    const q = new THREE.PlaneGeometry(0.36, 0.16).toNonIndexed(); if (z < 0) q.rotateY(Math.PI); q.translate(sx, ly, z); const n = q.attributes.position.count;
    lamps.push(q); for (let k = 0; k < n; k++) cols.push(...c);
  }
  const lights = mergeSimple(lamps); lights.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  // soft glow cards over each pair of lamps, so cars read at night from a block away
  const fl = [], fc = [], fuv = [];
  for (const [z, c] of [[half + 0.06, [1, 0.88, 0.62]], [-half - 0.06, [0.9, 0.06, 0.03]]]) {
    const q = new THREE.PlaneGeometry(2.3, 0.9).toNonIndexed(); if (z < 0) q.rotateY(Math.PI); q.translate(0, ly, z);
    fl.push(q); for (let k = 0; k < q.attributes.position.count; k++) fc.push(...c); fuv.push(...q.attributes.uv.array);
  }
  const flares = mergeSimple(fl); flares.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3)); flares.setAttribute('uv', new THREE.Float32BufferAttribute(fuv, 2));
  return { body, detail: mergeSimple(det), lights, flares };
}
// two soft blobs side by side (left and right lamp) for the night glow cards
export function lampGlowTexture() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 48; const x = cv.getContext('2d');
  for (const cx of [34, 94]) { const gr = x.createRadialGradient(cx, 24, 0, cx, 24, 26); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 48); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function mergeSimple(geos) {
  const ps = [], ns = [];
  for (let g of geos) { g = g.index ? g.toNonIndexed() : g; ps.push(...g.attributes.position.array); ns.push(...g.attributes.normal.array); }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(ns, 3));
  out.computeBoundingSphere(); return out;
}
export const CAR_COLORS = CARC;
export function makePersonGeo() {
  // parts tagged with attribute 'part': 0 body,1 legL,2 legR,3 armL,4 armR,5 head ; pivot heights in shader
  const parts = []; const tags = [];
  const add = (g, t, x, y, z) => { g.translate(x, y, z); g = g.toNonIndexed(); parts.push(g); tags.push(t); };
  add(box(0.42, 0.62, 0.24), 0, 0, 1.2, 0);
  add(box(0.17, 0.82, 0.18), 1, -0.11, 0.45, 0); add(box(0.17, 0.82, 0.18), 2, 0.11, 0.45, 0);
  add(box(0.12, 0.6, 0.12), 3, -0.29, 1.18, 0); add(box(0.12, 0.6, 0.12), 4, 0.29, 1.18, 0);
  add(new THREE.SphereGeometry(0.15, 8, 6), 5, 0, 1.68, 0);
  const ps = [], ns = [], tg = [];
  parts.forEach((g, i) => { ps.push(...g.attributes.position.array); ns.push(...g.attributes.normal.array); for (let k = 0; k < g.attributes.position.count; k++) tg.push(tags[i]); });
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(ns, 3)); out.setAttribute('part', new THREE.Float32BufferAttribute(tg, 1));
  out.computeBoundingSphere(); return out;
}
export function makeWhale() {
  const g = new THREE.Group();
  const dark = L('#2a3038'), light = L('#cfd6da');
  const b = new THREE.SphereGeometry(1, 18, 12); b.scale(2.0, 1.6, 7.0); g.add(mesh(b, dark, 0, 0, 0));
  const belly = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45); belly.scale(1.9, 1.5, 6.6); g.add(mesh(belly, light, 0, -0.05, 0.2));
  for (const s of [-1, 1]) { const f = box(4.2, 0.18, 1.0); f.translate(s * 2.1, 0, 0); const fm = mesh(f, light, s * 1.5, -0.6, 2.4, 0, s * 0.5, s * -0.35); g.add(fm); }
  const tailG = new THREE.Group(); tailG.position.set(0, 0, -6.6);
  const fl = new THREE.Shape(); fl.moveTo(0, 0); fl.quadraticCurveTo(2.6, -0.6, 3.4, -1.9); fl.quadraticCurveTo(1.6, -1.4, 0, -0.9); fl.quadraticCurveTo(-1.6, -1.4, -3.4, -1.9); fl.quadraticCurveTo(-2.6, -0.6, 0, 0);
  const fg = new THREE.ShapeGeometry(fl); fg.rotateX(-Math.PI / 2); tailG.add(mesh(fg, new THREE.MeshLambertMaterial({ color: '#2a3038', side: THREE.DoubleSide })));
  g.add(tailG); g.userData.tail = tailG;
  return g;
}
export function makeDolphin() {
  const g = new THREE.Group(); const m = L('#5d6b78');
  const b = new THREE.SphereGeometry(1, 12, 8); b.scale(0.35, 0.35, 1.25); g.add(mesh(b, m));
  g.add(mesh(new THREE.ConeGeometry(0.12, 0.45, 4), m, 0, 0.35, -0.1, -0.5));
  g.add(mesh(new THREE.ConeGeometry(0.08, 0.4, 5), m, 0, 0.02, 1.35, Math.PI / 2));
  const t = box(0.7, 0.04, 0.25); g.add(mesh(t, m, 0, 0, -1.25));
  return g;
}
export function makeTurtle() {
  const g = new THREE.Group();
  const sh = new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2); sh.scale(1, 0.55, 1.25);
  g.add(mesh(sh, L('#5a5a32'), 0, 0.05, 0));
  g.add(mesh(new THREE.SphereGeometry(0.14, 8, 6), L('#7a7a50'), 0, 0.12, 0.72));
  for (const [x, z] of [[-0.5, 0.35], [0.5, 0.35], [-0.35, -0.5], [0.35, -0.5]]) g.add(mesh(box(0.35, 0.05, 0.16), L('#7a7a50'), x, 0.05, z, 0, x > 0 ? -0.4 : 0.4, 0));
  return g;
}
export function makeSailboat(c = '#ffffff') {
  const g = new THREE.Group();
  const h = box(1.8, 0.8, 7); h.translate(0, 0.3, 0); g.add(mesh(h, L(c)));
  g.add(mesh(cyl(0.07, 0.07, 9, 6), L('#ddd'), 0, 5, 0.5));
  const sail = new THREE.Shape(); sail.moveTo(0, 0); sail.lineTo(0, 8); sail.lineTo(-3.2, 0.2); sail.lineTo(0, 0);
  const sg = new THREE.ShapeGeometry(sail); sg.rotateY(Math.PI / 2); g.add(mesh(sg, new THREE.MeshLambertMaterial({ color: '#f8f6ef', side: THREE.DoubleSide }), 0.02, 1, 0.5));
  return g;
}
export function makeCatamaran() {
  const g = new THREE.Group(); const w = L('#f5f5f0');
  for (const x of [-2.2, 2.2]) { const h = box(1.0, 0.9, 13); h.translate(x, 0.2, 0); g.add(mesh(h, w)); }
  g.add(mesh(box(5.4, 0.3, 8), L('#c9b48a'), 0, 0.8, -0.5));
  g.add(mesh(cyl(0.1, 0.1, 13, 6), L('#ddd'), 0, 7, 0.5));
  const sail = new THREE.Shape(); sail.moveTo(0, 0); sail.lineTo(0, 11.5); sail.lineTo(-4.5, 0.4); sail.lineTo(0, 0);
  const sg = new THREE.ShapeGeometry(sail); sg.rotateY(Math.PI / 2); g.add(mesh(sg, new THREE.MeshLambertMaterial({ color: '#fdfaf0', side: THREE.DoubleSide }), 0.03, 1.2, 0.5));
  return g;
}
export function makeTourHeli(c = '#1f6fb2') { const h = makeHeli(c, '#ffffff'); h.scale.setScalar(1); return h; }

// ---------- ambient traffic: aircraft and working boats (generic liveries, no real branding) ----------
// geometry is baked per material (one mesh per colour) to keep draw calls low
// ---------- night lights: additive glow sprites (navigation lights, beacons, strobes, lanterns) ----------
let _glowTex = null;
function glowTex() {
  if (_glowTex) return _glowTex;
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.16, 'rgba(255,255,255,0.8)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64); _glowTex = new THREE.CanvasTexture(cv); _glowTex.colorSpace = THREE.SRGBColorSpace; return _glowTex;
}
// list of [x, y, z, colour, size m, kind]; kind 0 steady, 1 red beacon, 2 white strobe, 4 landing light, 5 lighthouse flash
export function addNavLights(g, list) {
  g.userData.navLights = list.map(([x, y, z, c, size, kind]) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    sp.position.set(x, y, z); sp.scale.setScalar(size); sp.visible = false; sp.renderOrder = 3; sp.userData = { kind: kind || 0, base: size, ph: Math.random() }; g.add(sp); return sp;
  });
  return g;
}
const _lp = new THREE.Vector3();
// show, blink and size the lights: never smaller than about half a degree, so a jet's beacon reads from miles out
export function updateNavLights(g, night, t, cam, landing = false) {
  const L = g.userData.navLights; if (!L) return;
  const on = night > 0.15;
  for (const sp of L) {
    const u = sp.userData; let k = on ? 1 : 0;
    if (k && u.kind === 1) k = (t * 1.05 + u.ph) % 1 < 0.16 ? 1 : 0;
    else if (k && u.kind === 2) { const f = (t * 0.8 + u.ph) % 1; k = f < 0.04 || (f > 0.1 && f < 0.14) ? 1 : 0; }
    else if (k && u.kind === 4) k = landing ? 1 : 0;
    else if (k && u.kind === 5) { const f = (t / 10 + u.ph) % 1; k = f < 0.06 ? 1 : 0.06; }
    sp.visible = k > 0;
    if (sp.visible) { sp.getWorldPosition(_lp); sp.scale.setScalar(Math.max(u.base, _lp.distanceTo(cam) * (u.kind === 4 || u.kind === 5 ? 0.022 : 0.015)) * (u.kind === 5 ? (0.35 + 0.65 * k) : 1)); sp.material.opacity = Math.min(1, night * 1.5) * (u.kind === 5 ? Math.max(0.35, k) : 1); }
  }
}
function tg(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { if (rx) geo.rotateX(rx); if (ry) geo.rotateY(ry); if (rz) geo.rotateZ(rz); geo.translate(x, y, z); return geo; }
function baked(parts) {
  const g = new THREE.Group();
  for (const [mat, geos] of parts) if (geos.length) { const m = new THREE.Mesh(mergeSimple(geos), mat); g.add(m); }
  return g;
}
export function makeAirliner(tail = '#1b5fa8') {
  const white = [], col = [], grey = [], dark = [];
  const fus = cyl(1.95, 1.95, 30, 16); white.push(tg(fus, 0, 0, 0, Math.PI / 2));
  const nose = new THREE.SphereGeometry(1.95, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2); nose.scale(1, 1, 2.0); white.push(tg(nose, 0, 0, 15, Math.PI / 2));
  const tailc = cyl(1.95, 0.35, 8, 16); white.push(tg(tailc, 0, 0.55, -19, -Math.PI / 2));
  dark.push(tg(box(0.05, 0.42, 25), -1.94, 0.45, 0.5), tg(box(0.05, 0.42, 25), 1.94, 0.45, 0.5));          // window bands
  dark.push(tg(box(2.6, 0.5, 1.2), 0, 0.95, 16.1, -0.5));                                                      // cockpit windows
  col.push(tg(box(0.05, 0.5, 27), -1.95, -0.55, 0), tg(box(0.05, 0.5, 27), 1.95, -0.55, 0));                  // cheat line
  for (const s of [-1, 1]) {
    const wing = box(15.5, 0.32, 4.2); wing.translate(s * 7.75, 0, 0); wing.rotateY(-s * 0.42); white.push(tg(wing, s * 1.4, -1.0, 1.2));
    const stab = box(5.8, 0.22, 2.4); stab.translate(s * 2.9, 0, 0); stab.rotateY(-s * 0.5); white.push(tg(stab, 0, 1.0, -20.2));
    grey.push(tg(cyl(1.05, 0.95, 4.2, 12), s * 5.6, -1.75, 3.9, Math.PI / 2)); dark.push(tg(cyl(0.85, 0.85, 0.1, 12), s * 5.6, -1.75, 6.02, Math.PI / 2));
    col.push(tg(box(0.25, 1.2, 0.8), s * 15.3, -0.1, -4.2));                                                    // winglets
  }
  const fin = box(0.32, 7.2, 4.6); fin.translate(0, 3.6, 0); fin.rotateX(-0.45); col.push(tg(fin, 0, 1.6, -18.8));
  const g = baked([[S('#f4f6f8', { roughness: 0.4, metalness: 0.15 }), white], [S(tail, { roughness: 0.4 }), col], [S('#9aa3ab', { roughness: 0.3, metalness: 0.6 }), grey], [L('#1a2330'), dark]]);
  // landing gear (shown on approach and departure)
  const gear = new THREE.Group(), gm = L('#2a2a2a');
  for (const [x, z] of [[0, 12.5], [-2.6, 0], [2.6, 0]]) { gear.add(mesh(cyl(0.12, 0.12, 2.2, 6), gm, x, -2.6, z)); gear.add(mesh(cyl(0.55, 0.55, 0.5, 10), gm, x, -3.6, z, 0, 0, Math.PI / 2)); }
  g.add(gear); g.userData.gear = gear; g.userData.gearH = 4.1;
  return addNavLights(g, [[15.4, -0.1, -4.1, '#ff2a1a', 1.2], [-15.4, -0.1, -4.1, '#22ff5a', 1.2], [15.5, -0.1, -4.4, '#ffffff', 1.6, 2], [-15.5, -0.1, -4.4, '#ffffff', 1.6, 2],
    [0, 0.6, -23.3, '#ffffff', 1.1], [0, 2.1, 1, '#ff1a0a', 1.4, 1], [0, -2.1, 3, '#ff1a0a', 1.4, 1], [2.2, -1.2, 3.6, '#fff4dc', 3.2, 4], [-2.2, -1.2, 3.6, '#fff4dc', 3.2, 4]]);
}
export function makeTurboprop(c = '#0e8c7a') {
  const white = [], col = [], dark = [];
  white.push(tg(cyl(1.35, 1.35, 16, 14), 0, 0, 0, Math.PI / 2));
  const nose = new THREE.SphereGeometry(1.35, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2); nose.scale(1, 1, 1.6); white.push(tg(nose, 0, 0, 8, Math.PI / 2));
  white.push(tg(cyl(1.35, 0.3, 5.5, 14), 0, 0.45, -10.7, -Math.PI / 2));
  white.push(tg(box(26, 0.35, 2.6), 0, 1.45, 1.5));                                                            // high wing
  dark.push(tg(box(0.04, 0.35, 12), -1.34, 0.35, 0.5), tg(box(0.04, 0.35, 12), 1.34, 0.35, 0.5));
  for (const s of [-1, 1]) { white.push(tg(cyl(0.55, 0.45, 3.6, 10), s * 4.2, 1.0, 2.4, Math.PI / 2)); col.push(tg(box(0.05, 0.4, 14), s * 1.36, -0.35, 0)); }
  const fin = box(0.25, 4.6, 2.8); fin.translate(0, 2.3, 0); fin.rotateX(-0.35); col.push(tg(fin, 0, 0.9, -11.2));
  col.push(tg(box(8.5, 0.2, 1.8), 0, 4.9, -12.6));                                                             // T-tail
  const g = baked([[S('#f4f6f8', { roughness: 0.45 }), white], [S(c, { roughness: 0.4 }), col], [L('#1a2330'), dark]]);
  g.userData.props = [-1, 1].map(s => { const p = new THREE.Mesh(box(0.25, 3.6, 0.08), L('#222')); p.position.set(s * 4.2, 1.0, 4.25); g.add(p); return p; });
  const gear = new THREE.Group(), gm = L('#2a2a2a');
  for (const [x, z] of [[0, 6.5], [-1.6, 0], [1.6, 0]]) { gear.add(mesh(cyl(0.1, 0.1, 1.4, 6), gm, x, -1.9, z)); gear.add(mesh(cyl(0.4, 0.4, 0.35, 10), gm, x, -2.6, z, 0, 0, Math.PI / 2)); }
  g.add(gear); g.userData.gear = gear; g.userData.gearH = 3.0;
  return addNavLights(g, [[13, 1.45, 1.5, '#ff2a1a', 1], [-13, 1.45, 1.5, '#22ff5a', 1], [13.1, 1.45, 1.2, '#ffffff', 1.3, 2], [-13.1, 1.45, 1.2, '#ffffff', 1.3, 2],
    [0, 5.1, -13.3, '#ffffff', 0.9], [0, 1.5, -2, '#ff1a0a', 1.1, 1], [0, -0.5, 8.6, '#fff4dc', 2.6, 4]]);
}
const CONT = ['#c0392b', '#2471a3', '#1e8449', '#d4ac0d', '#7d3c98', '#a04000', '#5d6d7e', '#f0f3f4'];
export function makeContainerShip(hullC = '#1c2833') {
  const hull = [], red = [], white = [], cont = CONT.map(() => []);
  const len = 180, bm = 28;
  const sh = new THREE.Shape(); sh.moveTo(-bm / 2, -len / 2); sh.lineTo(bm / 2, -len / 2); sh.lineTo(bm / 2, len / 2 - 22); sh.quadraticCurveTo(bm / 2, len / 2, 0, len / 2 + 4); sh.quadraticCurveTo(-bm / 2, len / 2, -bm / 2, len / 2 - 22); sh.lineTo(-bm / 2, -len / 2);
  const hg = new THREE.ExtrudeGeometry(sh, { depth: 13, bevelEnabled: false }); hg.rotateX(Math.PI / 2); hg.translate(0, 9, 0); hull.push(hg);
  const bt = new THREE.ExtrudeGeometry(sh, { depth: 4, bevelEnabled: false }); bt.rotateX(Math.PI / 2); bt.translate(0, -3, 0); bt.scale(0.98, 1, 0.98); red.push(bt);
  white.push(tg(box(bm - 2, 16, 12), 0, 17, -len / 2 + 14), tg(box(bm + 6, 1.2, 6), 0, 25, -len / 2 + 17));  // superstructure & bridge wings
  white.push(tg(cyl(2.2, 2.6, 9, 10), 0, 26, -len / 2 + 6));
  const glass = [], rnd = mulberry(Math.round(bm * 97 + (hullC.charCodeAt(2) || 7)));
  // window rows on the accommodation block, one per deck, and the bridge front
  for (let d = 0; d < 5; d++) { const y = 11.4 + d * 2.9; glass.push(tg(box(bm - 4, 0.9, 0.12), 0, y, -len / 2 + 20.05), tg(box(0.12, 0.9, 8), bm / 2 - 0.95, y, -len / 2 + 14), tg(box(0.12, 0.9, 8), -bm / 2 + 0.95, y, -len / 2 + 14)); }
  glass.push(tg(box(bm + 5, 1.1, 0.12), 0, 24.1, -len / 2 + 20.1));
  // containers stacked one by one (2.59 m tall, small gaps), each its own colour, rows of 40-footers per bay
  for (let z = -len / 2 + 28; z < len / 2 - 26; z += 13.5) {
    const fwd = (z - (-len / 2 + 28)) / (len - 54), hBay = 2 + Math.floor(rnd() * 3) + (fwd > 0.85 ? -1 : 0);
    for (let x = -bm / 2 + 2.6; x < bm / 2 - 2; x += 2.55) {
      const tiers = Math.max(1, hBay + (rnd() < 0.3 ? -1 : 0));
      for (let t = 0; t < tiers; t++) cont[Math.floor(rnd() * CONT.length)].push(tg(box(2.42, 2.52, 12.1), x, 9 + 1.3 + t * 2.6, z));
    }
  }
  // white boot-top line just above the waterline
  white.push(tg(box(bm + 0.08, 0.5, len - 30), 0, 0.6, -6));
  const g = baked([[L(hullC), hull], [L('#8e2a22'), red], [L('#f2f2ee'), white], [L('#1a2330'), glass], ...cont.map((gs, i) => [L(CONT[i]), gs]).filter(([, gs]) => gs.length)]);
  g.userData.len = len + 8; g.userData.beam = bm; g.userData.deck = 9;
  return addNavLights(g, [[17, 25.6, -73, '#ff2a1a', 2.2], [-17, 25.6, -73, '#22ff5a', 2.2], [0, 31.5, -80, '#ffffff', 2.4], [0, 17, 82, '#ffffff', 2.2], [0, 11, -90.6, '#ffffff', 2]]);
}
export function makeTugBarge() {
  const g = new THREE.Group();
  const tug = baked([[L('#b03a2e'), [tg(box(9, 3.5, 30), 0, 0.5, 0)]], [L('#f2f2ee'), [tg(box(7, 4.5, 9), 0, 4.5, 4), tg(box(5, 3, 5), 0, 8.2, 5)]], [L('#222'), [tg(cyl(0.8, 0.8, 4, 8), 0, 9, -2)]]]);
  g.add(tug);
  const barge = baked([[L('#5d6d7e'), [tg(box(26, 5, 92), 0, 0.8, 0)]], ...[0, 1, 2, 3].map(i => [L(CONT[i * 2 % CONT.length]), [tg(box(22, 2.6 * (2 + i % 2), 12), 0, 3.3 + 1.3 * (2 + i % 2), -30 + i * 20)]])]);
  barge.position.z = -140; g.add(barge);
  const line = new THREE.Mesh(cyl(0.12, 0.12, 94, 4), L('#333')); line.rotation.x = Math.PI / 2; line.position.set(0, 1.5, -62); g.add(line);
  g.userData.len = 36; g.userData.beam = 10; g.userData.barge = barge;
  return addNavLights(g, [[0, 10.6, 5, '#ffffff', 1.6], [0, 11.8, 5, '#ffffff', 1.6], [3.6, 7, 7, '#ff2a1a', 1.4], [-3.6, 7, 7, '#22ff5a', 1.4], [0, 3, -15.2, '#ffc23a', 1.4], [0, 4.5, -186.5, '#ffffff', 1.6]]);
}
export function makeFishingBoat(c = '#f4f4f0') {
  const g = baked([[L(c), [tg(box(3.4, 1.6, 11), 0, 0.4, 0)]], [L('#2e86c1'), [tg(box(3.45, 0.35, 11.05), 0, 0.15, 0)]], [L('#f8f9f9'), [tg(box(2.6, 2.2, 3.4), 0, 2.2, 1.8)]], [L('#1a2330'), [tg(box(2.62, 0.7, 1.2), 0, 2.7, 3.5)]], [L('#cfcfcf'), [tg(cyl(0.05, 0.05, 9, 4), -1.6, 4.2, 0.5, 0, 0, 0.75), tg(cyl(0.05, 0.05, 9, 4), 1.6, 4.2, 0.5, 0, 0, -0.75)]]]);
  g.userData.len = 12; g.userData.beam = 3.5;
  return addNavLights(g, [[0, 4.6, 1.8, '#ffffff', 1], [1.75, 2.4, 3.2, '#ff2a1a', 0.8], [-1.75, 2.4, 3.2, '#22ff5a', 0.8]]);
}
export function makeJetSki(c = '#ffd60a') {
  const g = baked([[S(c, { roughness: 0.3 }), [tg(box(1.1, 0.6, 3.1), 0, 0.3, 0)]], [L('#222'), [tg(box(0.55, 0.3, 1.2), 0, 0.75, -0.3)]], [L('#ff7a3d'), [tg(box(0.45, 0.7, 0.3), 0, 1.25, -0.4)]], [L('#c68642'), [tg(new THREE.SphereGeometry(0.16, 8, 6), 0, 1.75, -0.35)]]]);
  g.userData.len = 3.2; g.userData.beam = 1.2;
  return g;
}
// six-person outrigger canoe (waʻa), ama on the left
export function makeOutrigger(c = '#c0392b') {
  const g = baked([[L(c), [tg(box(0.62, 0.55, 13.5), 0, 0.2, 0)]], [L('#f4ede0'), [tg(box(0.25, 0.3, 6.5), -2.4, 0.05, 0.4)]], [L('#8a6a45'), [tg(box(2.6, 0.08, 0.1), -1.25, 0.5, 2.6), tg(box(2.6, 0.08, 0.1), -1.25, 0.5, -1.8)]]]);
  const paddlers = []; const skins = ['#8d5524', '#c68642', '#e0ac69'], shirts = ['#f4f1de', '#1d3557', '#e63946', '#2a9d8f', '#ffd60a', '#ff70a6'];
  for (let i = 0; i < 6; i++) { const p = new THREE.Group(); p.add(mesh(box(0.42, 0.62, 0.26), L(shirts[i]), 0, 0.85, 0)); p.add(mesh(new THREE.SphereGeometry(0.15, 8, 6), L(skins[i % 3]), 0, 1.33, 0)); const pad = mesh(box(0.06, 1.5, 0.18), L('#5a3d1e'), i % 2 ? 0.35 : -0.35, 0.55, 0.25); p.add(pad); p.position.set(0, 0, 5.2 - i * 2.05); g.add(p); paddlers.push(pad); }
  g.userData.paddles = paddlers; g.userData.len = 13.5; g.userData.beam = 3;
  return g;
}
// double-hulled voyaging canoe (waʻa kaulua) with crab-claw sails
export function makeVoyagingCanoe() {
  const hulls = [], deck = [], rig = [];
  for (const x of [-3.2, 3.2]) { hulls.push(tg(box(1.4, 1.6, 19), x, 0.3, 0)); const bow = box(1.2, 2.2, 1.2); hulls.push(tg(bow, x, 1.0, 9.6)); hulls.push(tg(box(1.2, 2.0, 1.2), x, 0.9, -9.6)); }
  deck.push(tg(box(8, 0.3, 11), 0, 1.35, 0)); for (const z of [-4, 0, 4]) deck.push(tg(box(8.6, 0.25, 0.35), 0, 1.2, z));
  deck.push(tg(box(2.6, 1.4, 3.4), 0, 2.15, -1.5));
  for (const [x, z, hgt] of [[-1.6, 2.6, 10], [1.6, -2.6, 9]]) rig.push(tg(cyl(0.12, 0.12, hgt, 6), x, 1.4 + hgt / 2, z));
  const g = baked([[L('#2b1d16'), hulls], [L('#8a6a45'), deck], [L('#5a3d1e'), rig]]);
  const sailM = new THREE.MeshLambertMaterial({ color: '#efe4cc', side: THREE.DoubleSide });
  for (const [x, z, hgt] of [[-1.6, 2.6, 10], [1.6, -2.6, 9]]) {
    const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(-3.6, hgt * 0.55, -2.4, hgt * 1.05); s.quadraticCurveTo(-1.0, hgt * 0.7, -0.2, hgt * 0.95); s.quadraticCurveTo(0.6, hgt * 0.5, 0, 0);
    const sg = new THREE.ShapeGeometry(s, 10); sg.rotateY(Math.PI / 2); const m = new THREE.Mesh(sg, sailM); m.position.set(x, 1.6, z); g.add(m);
  }
  g.userData.len = 21; g.userData.beam = 8.5;
  return g;
}
export function makeFerry() {
  const g = baked([[L('#f4f6f8'), [tg(box(2.6, 2.2, 34), -4.2, 0.6, 0), tg(box(2.6, 2.2, 34), 4.2, 0.6, 0), tg(box(10.5, 3.2, 26), 0, 3.4, -1), tg(box(8, 2.4, 14), 0, 6.2, -2)]], [L('#1f6fb2'), [tg(box(10.6, 0.6, 26.1), 0, 2.2, -1), tg(box(2.65, 0.4, 34.05), -4.2, 0.2, 0), tg(box(2.65, 0.4, 34.05), 4.2, 0.2, 0)]], [L('#1a2330'), [tg(box(10.55, 1.0, 22), 0, 3.9, -1), tg(box(8.05, 0.9, 10), 0, 6.4, -1)]]]);
  g.userData.len = 34; g.userData.beam = 11;
  return addNavLights(g, [[0, 8.9, 4, '#ffffff', 1.5], [5.4, 4.8, 4, '#ff2a1a', 1.3], [-5.4, 4.8, 4, '#22ff5a', 1.3], [0, 3.4, -17.2, '#ffffff', 1.3]]);
}
