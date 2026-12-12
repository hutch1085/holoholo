// Mission characters from the CC0 character packs, with baked idle / wave animation.
// The procedural character (people.js) stands in until the model has loaded, and stays if loading fails.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { loadVat, vatMaterials, vatInstanceAttrs, clipVec, VAT_TIME } from './vat.js';
import { makeCharacter } from './people.js';
import { LeiBuilder, bodySurface, neckLeiPath, drape } from '../world/lei.js';

const SK = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524'];
const mats = new Map();
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

// The story's people, matched to their portraits: outfit, build and the hat / shades / flower they wear there.
// m = model, s = scale (elders a touch shorter, the teens smaller), p = trousers, hc = hat colour, r = animation pace,
// sh = outfit colour where the portrait's differs from the data colour (which still tints their map beam),
// pr = the flower colour of an aloha print where the portrait shows one, lei = the lei they wear there, haku = a flower crown.
const SHELLS = [0.07, 0.1, 0.13, 0.16].map((drop, i) => ({ drop, w: 0.072 + i * 0.006, r: 0.0095, gap: 0.011, kind: 'shell', cols: ['#f6f1e4', '#e9dcc3', '#fffaf2', '#d9c7a8'] }));   // Niʻihau shells, several strands
// The kūpuna use stooped bakes of their outfit: '_old' a gentle stoop, '_cane' Tutu's (ninety this Saturday) deeper one with her cane.
const CAST = {
  lei: { m: 'w_formal', sh: '#e8649f', pr: '#fbe3ef' }, keoni: { m: 'casual', hc: '#1f8a7a' }, fern: { m: 'w_casual', p: '#3d3d46' }, kainoa: { m: 'beach' },
  kalani: { m: 'fire' }, kimo: { m: 'casual', s: 0.97, sh: '#2fa3ad', pr: '#d2f4f5' }, lopaka: { m: 'adventurer', hc: '#2f6b3a', sh: '#3fb488', pr: '#c6ecd0' }, pua: { m: 'w_formal', sh: '#3f7f73', pr: '#f0dcbc' },
  malia: { m: 'w_casual', p: '#1d3557', hc: '#f4f4f2' }, mahina: { m: 'w_casual', p: '#26547c', hc: '#3a7d44' }, makana: { m: 'casual' }, iolani: { m: 'w_adventurer' },
  keola: { m: 'casual', hc: '#2a7a3a' }, kekoa: { m: 'beach', s: 0.9 }, sonny: { m: 'adventurer', s: 0.97, hc: '#4a6a8a' }, nalani: { m: 'w_casual', p: '#e9ecef', sh: '#55bcc4', pr: '#e2f8f6' },
  kalei: { m: 'w_adventurer', hc: '#e07020' }, noe: { m: 'w_suit' }, ikaika: { m: 'casual', hc: '#d62828' }, mele: { m: 'w_formal_old', s: 0.9, r: 0.9, sh: '#eeeae2' },
  gilbert: { m: 'farmer_old', s: 0.95, r: 0.9 }, haunani: { m: 'w_adventurer' }, akoni: { m: 'adventurer', hc: '#5a6b3a' }, kalena: { m: 'w_adventurer', hc: '#c8a060' },
  kahale: { m: 'casual', p: '#48cae4' }, nohea: { m: 'w_adventurer', hc: '#1f5fa8' }, tanaka: { m: 'hoodie', s: 0.95, hc: '#cfcfcf' }, bully: { m: 'casual', s: 1.05, hc: '#2a3138' },
  hoku: { m: 'fire' }, lani: { m: 'w_formal', sh: '#4a8a76', pr: '#f4b6cd', lei: [{ drop: 0.15, w: 0.08, r: 0.017, cols: ['#fff6e0', '#ffe28a', '#ffffff'] }], haku: ['#ffe28a', '#ffffff', '#ffb3c6'] }, kealoha: { m: 'w_suit' },
  // (s_kekoa is Cousin Sophia and s_pono Cousin Sarina, the first chapter's teen cousins, since v81: the ids stayed)
  s_tutu: { m: 'w_formal_cane', s: 0.87, r: 0.8, sh: '#449ec4', pr: '#f6b3cd' }, s_pono: { m: 'w_casual', s: 0.93, sh: '#5aaedc', p: '#3a3f4a', hc: '#2aa198' }, s_kawika: { m: 'beach' }, s_nani: { m: 'w_formal', sh: '#2a816c', pr: '#f2f0dc', lei: [{ drop: 0.17, w: 0.085, r: 0.019, cols: ['#ff9f1c', '#ffb703', '#ff8800'] }], haku: ['#ff9ecb', '#ffffff', '#ff7aa2'] }, s_kala: { m: 'farmer_old', s: 0.95, r: 0.9 },
  s_leilani: { m: 'w_formal', sh: '#22aeb4', haku: ['#d62839', '#ff4d6d', '#c1121f'] }, s_kaimana: { m: 'w_adventurer' }, s_keala: { m: 'w_casual_old', s: 0.91, p: '#8a7f73', r: 0.9, lei: SHELLS }, s_lono: { m: 'casual', s: 0.98, sh: '#e8603f', pr: '#f7d9ad' }, s_kehau: { m: 'w_casual', p: '#5b4636' },
  s_hiilei: { m: 'w_casual', s: 0.93, sh: '#5b2a86', p: '#3a3f4a' }, s_kanoa: { m: 'farmer' }, s_joy: { m: 'w_casual', p: '#3d5a80', hc: '#ffd000' }, s_kekoa: { m: 'w_casual', s: 0.94, sh: '#22335e', p: '#3a3f4a' }, s_ana: { m: 'w_casual', s: 0.94, p: '#bfc5cc' }, s_noelani: { m: 'w_casual', p: '#48cae4' },
};
const NO_HAT = new Set(['farmer', 'fire', 'worker', 'w_worker']);   // these outfits come with their own hat
const outfit = (n) => n.replace(/_(old|cane)$/, '');

// which outfit a character wears: the cast list first, then their hat, then title, then a stable pick by name
export function pickCast(ch = {}) {
  const c = CAST[ch.img || ch.id]; if (c) return c.m;
  const name = ch.name || '', h = hashStr(name + (ch.shirt || ''));
  const sex = ch.sex || (/^(Aunty|Auntie|Tutu|Tutu|Kumu Leilani|Nurse|Ms\.|Mrs\.)/.test(name) ? 'f' : /^(Uncle|Mr\.|Captain|Coach|Braddah)/.test(name) ? 'm' : (h & 1 ? 'f' : 'm'));
  const f = sex === 'f', hat = ch.hat || '';
  if (hat === 'helmet') return f ? 'w_worker' : 'worker';
  if (hat === 'straw' || hat === 'ranger' || hat === 'bucket') return f ? 'w_adventurer' : (hat === 'bucket' ? 'adventurer' : 'farmer');
  if (/^(Captain|Coach)/.test(name)) return f ? 'w_casual' : (name.startsWith('Coach') ? 'hoodie' : 'casual');
  if (/^(Nurse|Ms\.|Mrs\.)/.test(name)) return 'w_suit';
  if (/^Kumu/.test(name) || ch.flower || hat === 'flower') return f ? 'w_formal' : 'casual';
  const pool = f ? ['w_casual', 'w_formal', 'w_adventurer', 'w_punk', 'w_casual'] : ['beach', 'casual', 'hoodie', 'beach', 'casual', 'adventurer'];
  return pool[h % pool.length];
}

function materialsFor(m) {
  if (!mats.has(m.name)) { const p = vatMaterials(m); p.mat.userData.shared = p.depth.userData.shared = true; mats.set(m.name, p); }
  return mats.get(m.name);
}
// a geometry that shares the model's buffers but carries its own per-instance attributes
function wrap(geo) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geo.attributes.position); g.setAttribute('aCol', geo.attributes.aCol); g.setIndex(geo.index);
  g.boundingSphere = geo.boundingSphere; g.userData.shared = true;
  return g;
}

// ---- accessories in the model's own space, sized from the baked head box ----
const accMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); accMat.userData.shared = true;
function paint(g, hex) { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; }
function accessory(ch, m) {
  const hb = m.headBox; if (!hb || !hb.skin) return null;
  const sk = hb.skin, all = hb.all, cx = (sk.min[0] + sk.max[0]) / 2, cz = (sk.min[2] + sk.max[2]) / 2 - 0.01;
  const R = Math.max(sk.max[0] - sk.min[0], (sk.max[2] - sk.min[2]) * 0.9) * 0.56, top = Math.max(sk.max[1], all.max[1] - 0.03);
  const eyeY = hb.eye ? hb.eye.c[1] : sk.min[1] + (sk.max[1] - sk.min[1]) * 0.67, eyeZ = hb.eye ? hb.eye.c[2] : sk.max[2] - 0.035;
  const parts = [], c = CAST[ch.img || ch.id] || {}, hat = ch.hat, hc = c.hc || '#2a3138';
  const at = (g, x, y, z) => { g.translate(x, y, z); return g; };
  const brim = (r, w, y, fwd, col) => { const g = new THREE.CylinderGeometry(r, r, 0.014, 18, 1, false, -w / 2, w); g.scale(1, 1, 1.15); return paint(at(g, cx, y, cz + fwd), col); };
  const base = top - 0.085;                                  // where a hat's band sits
  if (!NO_HAT.has(outfit(m.name)) && hat && hat !== 'shades' && hat !== 'flower' && hat !== 'helmet') {
    if (hat === 'cap' || hat === 'visor') {
      if (hat === 'cap') { const d = new THREE.SphereGeometry(R * 1.13, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2); d.scale(1, 0.82, 1.08); parts.push(paint(at(d, cx, base, cz), hc)); }
      else parts.push(paint(at(new THREE.CylinderGeometry(R * 1.05, R * 1.05, 0.04, 18, 1, true), cx, base + 0.01, cz), hc));
      parts.push(brim(R * 0.95, Math.PI * 0.85, base + 0.004, R * 0.62, hc));
    } else if (hat === 'bucket') {
      parts.push(paint(at(new THREE.CylinderGeometry(R * 1.02, R * 1.14, 0.13, 18), cx, base + 0.055, cz), hc));
      parts.push(paint(at(new THREE.CylinderGeometry(R * 1.14, R * 1.6, 0.045, 20, 1, true), cx, base - 0.03, cz), hc));
    } else if (hat === 'captain') {
      parts.push(paint(at(new THREE.CylinderGeometry(R * 1.2, R * 1.0, 0.11, 18), cx, base + 0.05, cz), hc));
      parts.push(paint(at(new THREE.CylinderGeometry(R * 1.01, R * 1.01, 0.03, 18), cx, base + 0.012, cz), '#1b1b1f'));
      parts.push(brim(R * 0.85, Math.PI * 0.7, base, R * 0.55, '#111114'));
    } else if (hat === 'beanie') {
      const d = new THREE.SphereGeometry(R * 1.07, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.55); d.scale(1, 0.95, 1.05); parts.push(paint(at(d, cx, base - 0.01, cz), hc));
      parts.push(paint(at(new THREE.CylinderGeometry(R * 1.1, R * 1.1, 0.045, 18), cx, base - 0.02, cz), hc));
    } else if (hat === 'straw' || hat === 'ranger') {
      parts.push(paint(at(new THREE.CylinderGeometry(R * 0.98, R * 1.1, 0.14, 18), cx, base + 0.06, cz), hc));
      parts.push(paint(at(new THREE.CylinderGeometry(R * 2.0, R * 2.05, 0.014, 22), cx, base - 0.005, cz), hc));
      parts.push(paint(at(new THREE.CylinderGeometry(R * 1.11, R * 1.11, 0.025, 18), cx, base + 0.005, cz), '#3a2a1a'));
    }
  }
  if (hat === 'shades') {
    // two dark lenses, a bridge and the arms back to the ears
    const z = eyeZ + 0.016, y = eyeY + 0.002;
    for (const sx of [-1, 1]) {
      const l = new THREE.SphereGeometry(1, 10, 6); l.scale(0.03, 0.022, 0.008); parts.push(paint(at(l, cx + sx * 0.036, y, z), '#0b0c0f'));
      const t = new THREE.BoxGeometry(0.006, 0.008, 0.11); parts.push(paint(at(t, cx + sx * (R * 0.98), y + 0.006, z - 0.06), '#16171a'));
    }
    parts.push(paint(at(new THREE.BoxGeometry(0.02, 0.006, 0.006), cx, y + 0.008, z + 0.002), '#16171a'));
  }
  if (ch.flower || hat === 'flower') {
    // a hibiscus over the ear
    const fc = ['#ff3d6e', '#ff7aa2', '#e01e37', '#fff3f0'][(ch.name || '').length % 4], fx = cx + R * 0.98, fy = eyeY + 0.035, fz = cz - 0.01;
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2, p = new THREE.SphereGeometry(0.03, 8, 6); p.scale(0.35, 1, 0.7); p.rotateX(a); parts.push(paint(at(p, fx + 0.01, fy + Math.cos(a) * 0.028, fz + Math.sin(a) * 0.028), fc)); }
    parts.push(paint(at(new THREE.SphereGeometry(0.012, 6, 4), fx + 0.02, fy, fz), '#ffd166'));
  }
  if (!parts.length) return null;
  const mesh = new THREE.Mesh(mergeGeometries(parts), accMat); mesh.castShadow = true; mesh.matrixAutoUpdate = false; mesh.frustumCulled = false;
  return mesh;
}
// follow the baked head: interpolate its pose for the frame the vertex shader is drawing
const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _one = new THREE.Vector3(1, 1, 1);
function followHead(acc, m, clipRef, track = m.head) {
  acc.onBeforeRender = () => {
    const v = clipRef(), H = track; if (!H) return;
    const n = Math.max(v[1], 1), f = ((Math.max(VAT_TIME.value + v[2], 0) * v[3]) % n + n) % n, f0 = Math.floor(f), f1 = (f0 + 1) % n, a = f - f0;
    const i0 = (v[0] + f0) * 7, i1 = (v[0] + f1) * 7;
    _p0.set(H[i0], H[i0 + 1], H[i0 + 2]).lerp(_p1.set(H[i1], H[i1 + 1], H[i1 + 2]), a);
    _q0.set(H[i0 + 3], H[i0 + 4], H[i0 + 5], H[i0 + 6]).slerp(_q1.set(H[i1 + 3], H[i1 + 4], H[i1 + 5], H[i1 + 6]), a);
    acc.matrix.compose(_p0, _q0, _one); acc.matrixWorld.multiplyMatrices(acc.parent.matrixWorld, acc.matrix);
  };
}

// a lei as worn in the portrait, strung round the model's own neck and chest in its reference pose; it then rides the chest
function wornLei(m, spec) {
  if (!m.chest || !m.joints || !m.joints.Neck) return null;
  const hb = m.headBox && (m.headBox.skin || m.headBox.all), J = m.joints, chin = hb ? hb.min[1] - 0.01 : J.Neck[1] + 0.08;
  const surf = bodySurface(m.geo.attributes.position.array), lb = new LeiBuilder();
  spec.forEach((L, i) => lb.add(neckLeiPath(J, L.drop, L.w, 0.002 * i), { r: L.r, gap: L.gap || L.r * 1.15, cols: L.cols, kind: L.kind || 'flower', seed: 3 + i, settle: drape(surf, J, L.r, chin) }));
  const mesh = lb.mesh(); mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; return mesh;
}

// a haku lei: a crown of small blossoms round the head, a little lower at the front; rides the head
function hakuLei(m, cols) {
  const hb = m.headBox && m.headBox.all; if (!hb || !m.head) return null;
  const sk = m.headBox.skin || hb, cx = (hb.min[0] + hb.max[0]) / 2, cz = (hb.min[2] + hb.max[2]) / 2, rx = (hb.max[0] - hb.min[0]) / 2 * 0.93, rz = (hb.max[2] - hb.min[2]) / 2 * 0.93, y = sk.max[1] - 0.028, P = [];   // round the crown, nestled in the hair
  for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2; P.push(new THREE.Vector3(cx + Math.sin(a) * rx, y - 0.022 * Math.cos(a), cz + Math.cos(a) * rz)); }
  const mesh = new LeiBuilder().add(P, { r: 0.0135, gap: 0.014, cols, seed: 5 }).mesh(); mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; return mesh;
}

export function makeGiverCharacter(ch = {}) {
  const name = pickCast(ch), cast = CAST[ch.img || ch.id] || {};
  const g = new THREE.Group(), fb = makeCharacter(cast.sh ? { ...ch, shirt: cast.sh } : ch);
  g.add(fb); g.userData.arms = fb.userData.arms;
  const cols = {
    shirt: new THREE.Color(cast.sh || ch.shirt || '#e85d3a'), pants: new THREE.Color(ch.pants || cast.p || '#2f3e46'),
    skin: new THREE.Color(SK[ch.skin] || SK[2]), hair: new THREE.Color(ch.hairc || '#2a1a10'),
  };
  let wave = 0, live = null;
  const apply = () => {
    if (!live) { const a = fb.userData.arms; if (a) { a[1].rotation.z = wave ? 2.6 + Math.sin(performance.now() / 110) * 0.4 : 0; if (wave > 1) a[0].rotation.z = -a[1].rotation.z; } return; }
    const v = clipVec(live.m, wave ? 'wave' : 'idle', live.off, cast.r || 1);
    for (const A of live.attrs) { A.aClip.setXYZW(0, v[0], v[1], v[2], v[3]); A.aClip.needsUpdate = true; }
  };
  // 0 idle, 1 wave, 2 wave with both arms (the baked wave is one-armed; the stand-in can do both)
  g.userData.setWave = (w) => { w = w === true ? 1 : w || 0; if (w !== wave || !live) { wave = w; apply(); } };
  loadVat(`art/people/g_${name}.png`).then((models) => {
    const m = models[name]; if (!m) return;
    const { mat, depth } = materialsFor(m), lod = new THREE.LOD(), attrs = [];
    for (const [geo, dist] of [[m.geo, 0], [m.lodGeo, 30]]) {
      const gg = wrap(geo), A = vatInstanceAttrs(gg, 1);
      A.aShirt.setXYZ(0, cols.shirt.r, cols.shirt.g, cols.shirt.b); A.aPants.setXYZ(0, cols.pants.r, cols.pants.g, cols.pants.b);
      A.aSkin.setXYZ(0, cols.skin.r, cols.skin.g, cols.skin.b); A.aHair.setXYZ(0, cols.hair.r, cols.hair.g, cols.hair.b);
      if (cast.pr) { const pc = new THREE.Color(cast.pr); A.aPrint.setXYZW(0, pc.r, pc.g, pc.b, cast.ps || 0.1); }
      const mesh = new THREE.InstancedMesh(gg, mat, 1); mesh.setMatrixAt(0, new THREE.Matrix4());
      mesh.customDepthMaterial = depth; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      lod.addLevel(mesh, dist); attrs.push(A);
    }
    live = { m, attrs, off: (hashStr(ch.name || name) % 997) / 97 };
    const sc = cast.s || 1; lod.scale.setScalar(sc);
    const acc = accessory(ch, m); if (acc) { lod.add(acc); followHead(acc, m, () => clipVec(m, wave ? 'wave' : 'idle', live.off, cast.r || 1)); }
    const lei = cast.lei && wornLei(m, cast.lei); if (lei) { lod.add(lei); followHead(lei, m, () => clipVec(m, wave ? 'wave' : 'idle', live.off, cast.r || 1), m.chest); }
    const haku = cast.haku && hakuLei(m, cast.haku); if (haku) { lod.add(haku); followHead(haku, m, () => clipVec(m, wave ? 'wave' : 'idle', live.off, cast.r || 1)); }
    g.remove(fb); g.add(lod); apply();
  }).catch((e) => console.warn('character model', name, e));
  return g;
}

// a single static (posed) character from a pack, e.g. the bike rider; resolves to a mesh ready to drop in
export function vatPart(pack, name, c = {}) {
  return loadVat(pack).then((models) => {
    const m = models[name]; if (!m) throw new Error('no model ' + name);
    const { mat, depth } = materialsFor(m), gg = wrap(c.lod ? m.lodGeo : m.geo), A = vatInstanceAttrs(gg, 1);
    const col = (k, d) => new THREE.Color(c[k] || d);
    for (const [k, a, d] of [['shirt', 'aShirt', '#ff7f11'], ['pants', 'aPants', '#2f3542'], ['skin', 'aSkin', '#c68642'], ['hair', 'aHair', '#3b2a1a']]) { const v = col(k, d); A[a].setXYZ(0, v.r, v.g, v.b); }
    const v = clipVec(m, 'pose'); A.aClip.setXYZW(0, v[0], v[1], v[2], v[3]);
    const mesh = new THREE.InstancedMesh(gg, mat, 1); mesh.setMatrixAt(0, new THREE.Matrix4());
    mesh.customDepthMaterial = depth; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    return mesh;
  });
}
// swap a procedural stand-in for the pack model once it has loaded (keeps the stand-in's placement)
export function swapIn(standIn, pack, name, c) {
  vatPart(pack, name, c).then((mesh) => {
    const p = standIn.parent; if (!p) return;
    mesh.position.copy(standIn.position); mesh.rotation.copy(standIn.rotation); mesh.scale.copy(standIn.scale);
    p.add(mesh); p.remove(standIn); standIn.geometry && standIn.geometry.dispose();
  }).catch((e) => console.warn('rider model', name, e));
}
