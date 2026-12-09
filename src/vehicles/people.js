// People, sculpted in code: one parametric body (lofted torso, tapered limbs, slippers, a face that reads at
// a distance, hair styles and hats) used three ways — the instanced crowd (one geometry, colours and sleeve/pant
// lengths per instance), the mission characters (baked colours, waving arms) and the player's rider.
import * as THREE from 'three';
import { V, tube, loft, ell, Body, bodyMaterial } from './sculpt.js';

const hex = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
const DET = [
  { torso: 8, limb: 6, step: 0.17, capR: 1, head: [8, 7], hair: [8, 4], long: [6, 4], eye: 0, foot: [6, 4], sole: [6, 2], hand: [5, 4], nose: 0, thumb: 0, ears: 0, neck: 5 },
  { torso: 12, limb: 8, step: 0.075, capR: 2, head: [12, 9], hair: [12, 6], long: [8, 5], eye: [6, 4], foot: [8, 5], sole: [8, 3], hand: [8, 5], nose: 1, thumb: 1, ears: 0, neck: 8 },
  { torso: 16, limb: 10, step: 0.035, capR: 3, head: [16, 13], hair: [16, 8], long: [10, 7], eye: [6, 4], foot: [10, 6], sole: [10, 4], hand: [8, 6], nose: 1, thumb: 1, ears: 1, neck: 8 },
];
const det = (o) => DET[o.det ?? 2];
// regions (for the crowd shader): 0 shirt, 1 pants, 2 skin, 3 hair, 4 sole, 5 eyes, 6 long hair, 7 arm (sleeve by length), 8 leg (pants by length), 9 white
export const REG = { shirt: 0, pants: 1, skin: 2, hair: 3, sole: 4, eye: 5, hairLong: 6, arm: 7, leg: 8, white: 9 };

// standing skeleton, metres, facing +z, feet on y = 0
function skeleton(o) {
  const s = o.h || 1, w = 1 + (o.build || 0) * 0.16, f = o.sex === 'f', m = o.sex === 'm';
  const sh = (m ? 0.2 : f ? 0.175 : 0.19) * w;
  const J = {
    s, w, f, m,
    hip: 0.885 * s, knee: 0.48 * s, ankle: 0.085 * s, shoulderY: 1.44 * s, shoulderX: sh, hipX: (f ? 0.098 : 0.092) * w,
    head: V(0, 1.632 * s, 0.012 * s), headR: [0.093 * s, 0.113 * s, 0.103 * s],
  };
  return J;
}

// the body without arms (crowd: with arms too, tagged as parts for the walk cycle)
function torsoAndLegs(B, o, J, C) {
  const s = J.s, w = J.w, f = J.f, belly = (o.build || 0) * 0.035;
  // torso: hips -> waist -> chest -> shoulders, a slightly boxy superellipse
  const T = [
    { y: 0.86 * s, rx: (f ? 0.162 : 0.152) * w, rz: 0.1 * w, e: 2.4 },
    { y: 0.95 * s, rx: (f ? 0.172 : 0.16) * w, rz: 0.108 * w, e: 2.4 },
    ...((o.det ?? 2) > 0 ? [{ y: 1.008 * s, rx: (f ? 0.152 : 0.152) * w, rz: (0.103 + belly * 0.6) * w, z: belly * 0.4, e: 2.35 }, { y: 1.022 * s, rx: (f ? 0.148 : 0.15) * w, rz: (0.103 + belly * 0.7) * w, z: belly * 0.45, e: 2.35 }] : []),
    { y: 1.06 * s, rx: (f ? 0.138 : 0.146) * w, rz: (0.1 + belly) * w, z: belly * 0.6, e: 2.3 },
    { y: 1.17 * s, rx: (f ? 0.148 : 0.158) * w, rz: (0.108 + belly * 0.7) * w, z: belly * 0.4 + (f ? 0.01 : 0), e: 2.4 },
    { y: 1.29 * s, rx: (f ? 0.158 : 0.172) * w, rz: (f ? 0.118 : 0.112) * w, z: f ? 0.012 : 0, e: 2.5 },
    { y: 1.38 * s, rx: J.shoulderX * 0.97, rz: 0.098 * w, e: 2.6 },
    { y: 1.445 * s, rx: J.shoulderX * 0.72, rz: 0.08 * w, e: 2.4 },
  ];
  const D = det(o);
  B.add(loft(T, { seg: D.torso, domeA: 0.5, domeB: 0.45, domeRings: D.capR }), {
    part: 0, colFn: (x, y) => (y > 1.015 * s ? { col: C.shirt, reg: REG.shirt } : { col: C.pants, reg: REG.pants }),
  });
  // neck and head
  B.add(tube([V(0, 1.43 * s, -0.008), V(0, 1.565 * s, 0.006)], [0.047 * s, 0.043 * s], { seg: D.neck, step: 0.12, capA: 0, capB: 0.3, capRings: 1 }), { part: 0, col: C.skin, reg: REG.skin });
  const hd = J.head, R = J.headR;
  // head: an egg, narrowing to the jaw and chin, cheeks forward of the ears
  const head = ell(hd, R, { ws: D.head[0], hs: D.head[1] }), hp = head.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    const t = Math.max(0, (hd.y - hp.getY(i)) / R[1]), k = 1 - 0.3 * t * t;
    hp.setX(i, hp.getX(i) * k); hp.setZ(i, hd.z + (hp.getZ(i) - hd.z) * (1 - 0.12 * t * t) + 0.01 * s * t);
  }
  B.add(head, { part: 5, col: C.skin, reg: REG.skin });
  if (D.nose) B.add(ell(V(0, hd.y - 0.018 * s, hd.z + 0.1 * s), [0.016 * s, 0.022 * s, 0.02 * s], { ws: 6, hs: 4 }), { part: 5, col: C.skin, reg: REG.skin });      // nose
  for (const x of [-1, 1]) {
    if (D.eye) B.add(ell(V(x * 0.033 * s, hd.y + 0.014 * s, hd.z + 0.094 * s), [0.0095 * s, 0.0125 * s, 0.006 * s], { ws: D.eye[0], hs: D.eye[1] }), { part: 5, col: [0.03, 0.025, 0.02], reg: REG.eye, rm: [0.2, 0] });
    if (D.ears) B.add(ell(V(x * 0.093 * s, hd.y - 0.005 * s, hd.z - 0.005 * s), [0.014 * s, 0.03 * s, 0.022 * s], { ws: 6, hs: 4 }), { part: 5, col: C.skin, reg: REG.skin });   // ears
  }
  hair(B, o, J, C);
  // legs: thigh -> knee -> calf -> ankle, then a foot in a slipper
  for (const x of [-1, 1]) {
    const lx = x * J.hipX;
    const P = [V(lx, 0.93 * s, 0), V(lx * 1.02, 0.7 * s, 0.006), V(lx * 1.0, J.knee, 0.012), V(lx * 0.98, 0.3 * s, -0.008), V(lx * 0.95, J.ankle, -0.002)];
    const r = [0.088 * w, 0.074 * w, 0.054 * w, 0.051 * w, 0.034 * w];
    B.add(tube(P, r, { seg: D.limb, step: D.step, capRings: D.capR, capA: 0.6, capB: 0.4, cuts: o.crowd ? [] : [C.pantLen] }), {
      part: x < 0 ? 1 : 2, colFn: (px, py, pz, lim) => (o.crowd ? { reg: REG.leg } : lim < C.pantLen ? { col: C.pants, reg: REG.pants } : { col: C.skin, reg: REG.skin }),
    });
    const fx = lx * 0.95;
    B.add(ell(V(fx, 0.05 * s, 0.055 * s), [0.042 * w, 0.034 * s, 0.112 * s], { ws: D.foot[0], hs: D.foot[1] }), { part: x < 0 ? 1 : 2, col: C.skin, reg: REG.skin });
    B.add(ell(V(fx, 0.012, 0.05 * s), [0.05 * w, 0.013, 0.13 * s], { ws: D.sole[0], hs: D.sole[1] }), { part: x < 0 ? 1 : 2, col: C.sole, reg: REG.sole });
  }
}

function arm(B, o, J, C, x, partId, pose) {
  const s = J.s, w = J.w;
  const sx = x * (J.shoulderX - 0.012), P = pose || [V(sx, J.shoulderY - 0.005, -0.005), V(x * (J.shoulderX + 0.035), 1.16 * s, -0.02), V(x * (J.shoulderX + 0.055), 0.915 * s, 0.025)];
  const D = det(o);
  const g = tube(P, [0.055 * w, 0.042 * w, 0.031 * w], { seg: D.limb, step: D.step, capRings: D.capR, capA: 0.55, capB: 0.3, cuts: o.crowd ? [] : [C.sleeve] });
  B.add(g, { part: partId, colFn: (px, py, pz, lim) => (o.crowd ? { reg: REG.arm } : lim < C.sleeve ? { col: C.shirt, reg: REG.shirt } : { col: C.skin, reg: REG.skin }) });
  // hand: a soft mitten with a thumb, hanging along the forearm
  const wr = P[P.length - 1], d = wr.clone().sub(P[P.length - 2]).normalize(), hc = wr.clone().addScaledVector(d, 0.062 * s);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), d), e = new THREE.Euler().setFromQuaternion(q);
  B.add(ell(hc, [0.026 * s, 0.06 * s, 0.044 * s], { ws: D.hand[0], hs: D.hand[1], rot: [e.x, e.y, e.z] }), { part: partId, col: C.glove || C.skin, reg: C.glove ? REG.sole : REG.skin });
  if (D.thumb) B.add(ell(hc.clone().add(V(-x * 0.012, 0.018, 0.035).multiplyScalar(s)), [0.014 * s, 0.03 * s, 0.014 * s], { ws: 6, hs: 4, rot: [0.5, 0, 0] }), { part: partId, col: C.glove || C.skin, reg: C.glove ? REG.sole : REG.skin });
}

function hair(B, o, J, C) {
  const hd = J.head, R = J.headR, s = J.s, st = o.hair || 'short';
  if (st === 'bald' || o.hat === 'helmetFull') return;
  // a cap of hair hugging the skull, tipped back so the forehead shows and the nape is covered
  const D = det(o);
  B.add(ell(V(hd.x, hd.y + 0.016 * s, hd.z - 0.014 * s), [R[0] * 1.09, R[1] * 1.05, R[2] * 1.09], { ws: D.hair[0], hs: D.hair[1], th0: 0, th1: Math.PI * 0.55, rot: [-0.38, 0, 0] }), { part: 5, col: C.hair, reg: REG.hair });
  if (st === 'long' || o.crowd) {
    B.add(ell(V(0, hd.y - 0.07 * s, hd.z - 0.07 * s), [0.088 * s, 0.135 * s, 0.05 * s], { ws: D.long[0], hs: D.long[1] }), { part: 5, col: C.hair, reg: o.crowd ? REG.hairLong : REG.hair });
  }
  if (st === 'bun') B.add(ell(V(0, hd.y + 0.085 * s, hd.z - 0.075 * s), [0.045 * s, 0.042 * s, 0.045 * s], { ws: 8, hs: 6 }), { part: 5, col: C.hair, reg: REG.hair });
  if (st === 'curly') for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; B.add(ell(V(Math.cos(a) * 0.07 * s, hd.y + 0.07 * s, hd.z - 0.01 + Math.sin(a) * 0.065 * s), [0.04 * s, 0.035 * s, 0.04 * s], { ws: 6, hs: 4 }), { part: 5, col: C.hair, reg: REG.hair }); }
}
function hat(B, o, J, C) {
  const hd = J.head, R = J.headR, s = J.s, top = hd.y + R[1] * 0.78;
  const add = (g, col) => B.add(g, { part: 5, col: hex(col), reg: REG.white });
  switch (o.hat) {
    case 'cap': add(ell(V(0, top - 0.02 * s, hd.z - 0.005), [R[0] * 1.1, R[1] * 0.62, R[2] * 1.1], { ws: 14, hs: 6, th0: 0, th1: Math.PI / 2 }), o.hatc || '#d62828');
      add(ell(V(0, top - 0.025 * s, hd.z + 0.11 * s), [0.075 * s, 0.008, 0.07 * s], { ws: 12, hs: 3 }), o.hatc || '#d62828'); break;
    case 'straw': case 'ranger': { const c = o.hat === 'straw' ? '#e9d8a6' : '#7f5539';
      add(ell(V(0, top - 0.035 * s, hd.z), [0.22 * s, 0.012, 0.22 * s], { ws: 18, hs: 3 }), c);
      add(ell(V(0, top - 0.01 * s, hd.z), [R[0] * 1.08, 0.075 * s, R[2] * 1.08], { ws: 14, hs: 6, th0: 0, th1: Math.PI / 2 }), c);
      add(tube([V(0, top - 0.03 * s, hd.z - 0.001), V(0, top - 0.012 * s, hd.z)], [R[0] * 1.09, R[0] * 1.09], { seg: 14, capA: 0, capB: 0 }), o.hat === 'straw' ? '#b5403a' : '#3b2a1a'); break; }
    case 'captain': add(tube([V(0, top - 0.04 * s, hd.z), V(0, top + 0.05 * s, hd.z)], [R[0] * 1.08, R[0] * 1.18], { seg: 14, capA: 0, capB: 0.2 }), '#ffffff');
      add(ell(V(0, top - 0.035 * s, hd.z + 0.1 * s), [0.07 * s, 0.008, 0.05 * s], { ws: 10, hs: 3 }), '#15171a'); break;
    case 'helmet': add(ell(V(0, top - 0.04 * s, hd.z), [R[0] * 1.2, R[1] * 0.75, R[2] * 1.25], { ws: 14, hs: 6, th0: 0, th1: Math.PI / 2 }), '#ffd60a');
      add(ell(V(0, top - 0.045 * s, hd.z), [R[0] * 1.45, 0.01, R[2] * 1.5], { ws: 16, hs: 3 }), '#ffd60a'); break;
    case 'bucket': case 'beanie': case 'visor': {
      const c = o.hat === 'beanie' ? '#3a86ff' : '#f4f1de';
      if (o.hat === 'visor') { add(tube([V(0, top - 0.04 * s, hd.z), V(0, top - 0.015 * s, hd.z)], [R[0] * 1.1, R[0] * 1.1], { seg: 14, capA: 0, capB: 0 }), c); add(ell(V(0, top - 0.04 * s, hd.z + 0.1 * s), [0.08 * s, 0.007, 0.07 * s], { ws: 12, hs: 3 }), c); }
      else { add(ell(V(0, top - 0.02 * s, hd.z), [R[0] * 1.13, R[1] * 0.68, R[2] * 1.13], { ws: 14, hs: 6, th0: 0, th1: Math.PI / 2 }), c); if (o.hat === 'bucket') add(ell(V(0, top - 0.045 * s, hd.z), [0.15 * s, 0.01, 0.15 * s], { ws: 16, hs: 3 }), c); }
      break; }
    default: break;
  }
  if (o.hat === 'shades' || o.shades) {   // wraparound sunglasses
    const fz = (x) => hd.z + 0.106 * s * Math.sqrt(Math.max(0, 1 - (x / (0.094 * s)) ** 2));
    const xs = [-0.088, -0.05, 0, 0.05, 0.088].map((k) => k * s);
    B.add(tube(xs.map((x) => V(x, hd.y + 0.015 * s, fz(x) + 0.004)), xs.map((x) => [0.016 * s, Math.abs(x) > 0.07 * s ? 0.005 * s : 0.007 * s]), { seg: 6, capA: 0.3, capB: 0.3, up: V(0, 1, 0) }), { part: 5, col: [0.03, 0.03, 0.035], reg: REG.eye, rm: [0.15, 0.2] });
  }
  if (o.flower) B.add(ell(V(0.085 * s, hd.y + 0.05 * s, hd.z + 0.015 * s), [0.03 * s, 0.03 * s, 0.022 * s], { ws: 8, hs: 5 }), { part: 5, col: hex(o.flowerc || '#ff4fa3'), reg: REG.white });
}

function colours(o) {
  return {
    skin: hex(o.skin || '#c68642'), shirt: hex(o.shirt || '#e85d3a'), pants: hex(o.pants || '#2f3e46'), hair: hex(o.hairc || '#1d1510'),
    sole: [0.05, 0.05, 0.055], sleeve: o.sleeve ?? 0.38, pantLen: o.pantLen ?? 0.42, glove: o.glove ? hex(o.glove) : null,
  };
}

// the crowd: one geometry, everything decided per instance in the shader
export function crowdGeometry(detail = 1) {
  const o = { crowd: true, det: detail, sex: 'n', build: 0.25, hair: 'short' }, J = skeleton(o), C = colours(o), B = new Body();
  torsoAndLegs(B, o, J, C);
  arm(B, o, J, C, -1, 3); arm(B, o, J, C, 1, 4);
  return B.build();
}


// the crowd's material: walk cycle (with a knee fold), per-person colours, sleeve and hem lengths, hair length
export function crowdMaterial(u) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = u.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
          attribute vec3 pr; attribute vec3 aSkin; attribute vec3 aPants; attribute vec4 aHair; attribute vec4 aAnim; uniform float uTime;
          varying vec3 vSkin; varying vec3 vPants; varying vec3 vHair; varying vec3 vPR; varying vec2 vCut;
          vec2 rotYZ(vec2 p, vec2 piv, float a) { vec2 d = p - piv; float c = cos(a), s = sin(a); return piv + vec2(d.x * c - d.y * s, d.x * s + d.y * c); }`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float part = pr.x;
          float sw = sin(uTime * 7.0 * aAnim.y + aAnim.x) * aAnim.y;
          if (part == 1.0 || part == 2.0) {
            // walk: the trailing leg's knee folds, then the whole leg swings from the hip
            float a = (part == 1.0 ? sw : -sw) * 0.5;
            if (transformed.y < 0.49) { vec2 q = rotYZ(vec2(transformed.y, transformed.z), vec2(0.48, 0.01), max(0.0, -a) * 1.5); transformed.y = q.x; transformed.z = q.y; }
            vec2 q = rotYZ(vec2(transformed.y, transformed.z), vec2(0.88, 0.0), -a); transformed.y = q.x; transformed.z = q.y;
          }
          if (part == 3.0 || part == 4.0) {
            float a = (part == 3.0 ? -sw : sw) * 0.45;
            if (part == 4.0 && aAnim.y < -0.5) a = 2.6 + sin(uTime * 9.0 + aAnim.x) * 0.4;
            vec2 q = rotYZ(vec2(transformed.y, transformed.z), vec2(1.43, 0.0), -a); transformed.y = q.x; transformed.z = q.y;
          }
          if (pr.y == 6.0 && aHair.w < 0.5) transformed = vec3(0.0, 1.62, -0.01);   // short-haired: fold the long hair away
          vSkin = aSkin; vPants = aPants; vHair = aHair.rgb; vPR = pr; vCut = aAnim.zw;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSkin; varying vec3 vPants; varying vec3 vHair; varying vec3 vPR; varying vec2 vCut;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            float reg = floor(vPR.y + 0.5), lim = vPR.z; vec3 c = diffuseColor.rgb;
            if (reg == 1.0) c = vPants; else if (reg == 2.0) c = vSkin; else if (reg == 3.0 || reg == 6.0) c = vHair;
            else if (reg == 4.0) c = vec3(0.05); else if (reg == 5.0) c = vec3(0.02);
            else if (reg == 7.0) c = lim < vCut.x ? diffuseColor.rgb : vSkin;    // sleeve length per person
            else if (reg == 8.0) c = lim < vCut.y ? vPants : vSkin;              // shorts or long pants
            diffuseColor.rgb = c;
          }`);
    };
  mat.customProgramCacheKey = () => 'people-v2';
  return mat;
}

// mission characters: baked colours, arms on shoulder pivots for waving (userData.arms)
export function makeCharacter(ch = {}) {
  const SK = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524'];
  const name = ch.name || '';
  const sex = ch.sex || (/^(Aunty|Tutu|Tutu|Kumu Leilani|Nurse|Auntie|Ms\.|Mrs\.)/.test(name) ? 'f' : /^(Uncle|Mr\.|Captain|Coach|Braddah)/.test(name) ? 'm' : 'n');
  const old = /^(Tutu|Tutu)/.test(name) || /#(9|a|b|c|d)[0-9a-f]{5}/i.test(ch.hairc || '') && /^(Uncle|Aunty|Tutu)/.test(name);
  const o = {
    sex, build: ch.build ?? (sex === 'm' ? 0.45 : 0.25), h: ch.h || (sex === 'f' ? 0.96 : 1.0) * (old ? 0.97 : 1),
    skin: SK[ch.skin] || SK[2], shirt: ch.shirt || '#e85d3a', pants: ch.pants || (sex === 'f' ? '#3d5a80' : '#2f3e46'), hairc: ch.hairc || '#222',
    hair: ch.hairStyle || (sex === 'f' ? (old ? 'bun' : 'long') : 'short'), hat: ch.hat, flower: ch.flower, sleeve: 0.4, pantLen: sex === 'f' ? 0.62 : 0.5,
  };
  const J = skeleton(o), C = colours(o);
  const body = new Body(); torsoAndLegs(body, o, J, C); hat(body, o, J, C);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const g = new THREE.Group(); const bm = new THREE.Mesh(body.build(), mat); bm.castShadow = bm.receiveShadow = true; g.add(bm);
  const arms = [-1, 1].map((x) => {
    const b = new Body(); arm(b, o, J, C, x, 0); const geo = b.build();
    const piv = new THREE.Group(); piv.position.set(x * J.shoulderX, J.shoulderY - 0.01, -0.005);
    geo.translate(-piv.position.x, -piv.position.y, -piv.position.z);
    const am = new THREE.Mesh(geo, mat); am.castShadow = am.receiveShadow = true; piv.add(am); g.add(piv); return piv;
  });
  g.userData.arms = arms;
  return g;
}

// the player's rider: riding gear on the same body, posed onto the bike's seat, bars and pegs
export function makeRiderBody(shirt = '#ff7f11', helmet = '#f2f2f2', opts = {}) {
  helmet = helmet || '#f2f2f2';
  const lo = !!opts.lo, q = (n) => (lo ? Math.max(5, Math.round(n * 0.55)) : n);
  const B = new Body(), s = 1;
  const jacket = hex(shirt), dark = [0.07, 0.075, 0.085], pants = hex('#262c38'), helm = hex(helmet), visor = [0.03, 0.04, 0.06], boot = [0.04, 0.04, 0.045];
  const glove = [0.05, 0.05, 0.055], white = [0.92, 0.92, 0.9];
  const cloth = [0.85, 0], leather = [0.45, 0.05], gloss = [0.16, 0.05], glass = [0.05, 0.3];
  // hips on the seat, spine pitched forward over the tank
  const pel = V(0, 0.985, -0.17), pitch = 0.62;
  const torso = loft([
    { y: 0, rx: 0.155, rz: 0.105, e: 2.4 }, { y: 0.1, rx: 0.152, rz: 0.104, e: 2.4 }, { y: 0.2, rx: 0.15, rz: 0.104, e: 2.3 },
    { y: 0.31, rx: 0.168, rz: 0.112, e: 2.5 }, { y: 0.41, rx: 0.188, rz: 0.104, e: 2.7 }, { y: 0.475, rx: 0.13, rz: 0.08, e: 2.4 },
  ], { seg: q(18), domeA: 0.55, domeB: 0.4 });
  torso.rotateX(pitch); torso.translate(pel.x, pel.y, pel.z);
  // jacket in the shirt colour with dark side panels and a white stripe down the back
  B.add(torso, { rm: cloth, colFn: (x, y, z, lim, nx, ny, nz) => (lim < 0.12 ? { col: pants, rm: leather } : Math.abs(nx) > 0.82 ? { col: dark } : Math.abs(x) < 0.03 && nz < -0.3 ? { col: white } : { col: jacket }) });
  if (opts.pack !== false) {
    // delivery backpack: rounded box in teal with a reflective band, straps over the shoulders
    const teal = hex(opts.packc || '#139a9a'), tealD = hex('#0d6e70');
    const pack = loft([{ y: 0.12, rx: 0.14, rz: 0.07, z: -0.172, e: 4 }, { y: 0.21, rx: 0.15, rz: 0.075, z: -0.176, e: 4 }, { y: 0.228, rx: 0.151, rz: 0.076, z: -0.176, e: 4 }, { y: 0.262, rx: 0.151, rz: 0.076, z: -0.176, e: 4 }, { y: 0.28, rx: 0.15, rz: 0.075, z: -0.176, e: 4 }, { y: 0.42, rx: 0.14, rz: 0.07, z: -0.172, e: 4 }], { seg: q(16), domeA: 0.25, domeB: 0.45, domeRings: 2 });
    pack.rotateX(pitch); pack.translate(pel.x, pel.y, pel.z);
    B.add(pack, { rm: [0.55, 0.05], colFn: (x, y, z, lim) => ({ col: lim > 0.33 && lim < 0.5 ? white : lim > 0.92 ? tealD : teal }) });
    for (const x of [-1, 1]) { const a = V(x * 0.1, 0.46, -0.13).applyAxisAngle(V(1, 0, 0), pitch).add(pel), b = V(x * 0.12, 0.47, 0.06).applyAxisAngle(V(1, 0, 0), pitch).add(pel), c = V(x * 0.11, 0.3, 0.1).applyAxisAngle(V(1, 0, 0), pitch).add(pel);
      B.add(tube([a, b, c], [[0.025, 0.008], [0.025, 0.008], [0.025, 0.008]], { seg: 6, capA: 0.3, capB: 0.3 }), { col: tealD, rm: [0.6, 0] }); }
  }
  const up = new THREE.Vector3(0, 1, 0).applyAxisAngle(V(1, 0, 0), pitch);
  const at = (d) => pel.clone().addScaledVector(up, d);
  const neck = at(0.5), head = at(0.5).add(V(0, 0.115, 0.075));
  B.add(tube([at(0.44), neck.clone().add(V(0, 0.06, 0.03))], [0.052, 0.048], { seg: q(10), capA: 0, capB: 0 }), { col: dark, rm: cloth });   // collar
  if (opts.helmet !== false) {
  // full-face helmet: shell, chin bar, dark visor, a stripe over the crown
  const hR = [0.138, 0.15, 0.168], hc = head.clone().add(V(0, -0.006, 0.004));
  B.add(ell(hc, hR, { ws: q(24), hs: q(18) }), { col: helm, rm: gloss });
  // crown stripe as its own thin band (pole turned sideways, so the band runs front to back at constant width)
  B.add(ell(hc, [hR[1] * 1.012, hR[0] * 1.012, hR[2] * 1.012], { ws: 14, hs: 2, rot: [0, 0, Math.PI / 2], th0: Math.PI / 2 - 0.16, th1: Math.PI / 2 + 0.16, ph0: 2.3, ph1: 5.0 }), { col: hex(shirt), rm: gloss });
  // visor: a slightly proud window across the front, eye level, tinted
  B.add(ell(hc, [hR[0] * 1.035, hR[1] * 1.035, hR[2] * 1.035], { ws: q(18), hs: q(6), ph0: Math.PI * 0.5 - 1.05, ph1: Math.PI * 0.5 + 1.05, th0: Math.PI * 0.36, th1: Math.PI * 0.56 }), { col: visor, rm: glass });
  // vent and chin-bar trim lines in dark
  B.add(ell(hc.clone().add(V(0, -0.118, 0.085)), [0.075, 0.006, 0.06], { ws: q(12), hs: q(3) }), { col: dark, rm: leather });
  } else {
    // bare head (jet ski): face, hair, wraparound shades
    const sk = hex(opts.skin || '#c68642'), hc = head.clone().add(V(0, -0.02, 0));
    B.add(ell(hc, [0.092, 0.112, 0.102], { ws: q(14), hs: q(11) }), { col: sk, rm: [0.7, 0] });
    B.add(ell(hc.clone().add(V(0, 0.016, -0.014)), [0.1, 0.118, 0.111], { ws: q(14), hs: q(7), th0: 0, th1: Math.PI * 0.55, rot: [-0.38, 0, 0] }), { col: hex(opts.hair || '#1d1510'), rm: [0.8, 0] });
    B.add(tube([-0.085, -0.045, 0, 0.045, 0.085].map((x) => V(x, hc.y + 0.015, hc.z + 0.106 * Math.sqrt(Math.max(0, 1 - (x / 0.094) ** 2)) + 0.004)), [[0.016, 0.006], [0.016, 0.007], [0.016, 0.007], [0.016, 0.007], [0.016, 0.006]], { seg: q(6), up: V(0, 1, 0), capA: 0.3, capB: 0.3 }), { col: [0.03, 0.03, 0.035], rm: [0.15, 0.2] });
  }
  // arms reaching forward to the grips (the bike's grips sit at (±0.31, 0.86, 0.39))
  for (const x of [-1, 1]) {
    const shP = pel.clone().addScaledVector(up, 0.43).add(V(x * 0.175, -0.015, 0)), el = V(x * 0.255, 1.1, 0.27), wr = V(x * 0.3, 0.9, 0.38);
    B.add(tube([shP, shP.clone().lerp(el, 0.45), el, el.clone().lerp(wr, 0.4), wr], [0.066, 0.06, 0.047, 0.05, 0.037], { seg: q(12), capA: 0.6, capB: 0.4 }), { rm: cloth, colFn: (px, py, pz, lim, nx, ny, nz) => (nx * x > 0.75 && lim < 0.9 ? { col: white } : lim > 0.88 ? { col: dark } : { col: jacket }) });
    B.add(ell(shP.clone().add(V(x * 0.02, 0.02, 0.01)), [0.07, 0.06, 0.075], { ws: q(10), hs: q(7) }), { col: dark, rm: leather });
    B.add(ell(el.clone(), [0.052, 0.05, 0.055], { ws: q(8), hs: q(6) }), { col: dark, rm: leather });
    // gloved fist wrapped round the grip
    B.add(ell(V(x * 0.31, 0.875, 0.395), [0.045, 0.042, 0.055], { ws: q(10), hs: q(8) }), { col: glove, rm: leather });
    B.add(ell(V(x * 0.29, 0.893, 0.44), [0.02, 0.018, 0.03], { ws: q(6), hs: q(4) }), { col: glove, rm: leather });
    // legs: hip on the seat, knee tucked against the tank, shin down to the peg, boot on the peg
    const hip = pel.clone().add(V(x * 0.095, -0.02, 0.02)), kn = V(x * 0.2, 0.86, 0.26), an = V(x * 0.175, 0.44, 0.07);
    B.add(tube([hip, V(x * 0.155, 0.92, 0.12), kn, V(x * 0.19, 0.64, 0.17), an], [0.092, 0.08, 0.062, 0.056, 0.045], { seg: q(12), capA: 0.6, capB: 0.3 }), { col: pants, rm: leather, colFn: (px, py, pz, lim) => (lim > 0.86 ? { col: boot } : null) });
    B.add(ell(V(x * 0.175, 0.4, 0.15), [0.05, 0.05, 0.13], { ws: q(10), hs: q(6), rot: [-0.25, 0, 0] }), { col: boot, rm: leather });
    B.add(ell(V(x * 0.175, 0.36, 0.15), [0.054, 0.014, 0.14], { ws: q(10), hs: q(3), rot: [-0.25, 0, 0] }), { col: dark, rm: leather });
    // knee slider and shoulder armour hints in the jacket colour
    B.add(ell(kn.clone().add(V(x * 0.055, 0, 0.02)), [0.02, 0.045, 0.05], { ws: q(8), hs: q(5) }), { col: dark, rm: gloss });
  }
  const g = new THREE.Mesh(B.build(), bodyMaterial());
  return g;
}
