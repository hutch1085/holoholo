// Hand-built landmarks the footprint data can't capture: Aloha Tower, the Diamond Head and Makapuʻu lighthouses,
// the USS Arizona Memorial, the Battleship Missouri, Honolulu's civic centre, the Kona coast's royal and sacred sites,
// Haleakalā's solar telescope and the Mauna Kea observatories. Built when you get near, dropped when you leave.
import * as THREE from 'three';
import { lonLatToWorld, disposeDeep } from '../core.js';
import { addNavLights, updateNavLights } from '../vehicles/models.js';
import { shadowize } from './shadows.js';
import { loadVat } from '../vehicles/vat.js';
import { ENV } from './env.js';
import { LeiBuilder, bodySurface, neckLeiPath, armLeiPath, maileStrand, drape } from './lei.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const L = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const S = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.5, ...o });
function mesh(geo, mat, x = 0, y = 0, z = 0, ry = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; return m; }
// Painted walls for the civic landmarks: seen up close, a plain box read as a placeholder ("a grey slab with a clock
// on it"). One bay of wall with its windows is drawn once on a canvas and repeated along each side of a box. The
// materials are made once and kept (marked shared): the landmarks come and go as you travel; their walls needn't.
const FAC = {};
function facade(key, px, py, draw) {
  if (FAC[key]) return FAC[key];
  const cv = document.createElement('canvas'); cv.width = px; cv.height = py; draw(cv.getContext('2d'), px, py);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
  const m = new THREE.MeshLambertMaterial({ map: t }); m.userData.shared = true; return (FAC[key] = m);
}
// a box whose four sides repeat a facade every bw metres (a whole number of bays per side); top and bottom plain
function bayBox(w, h, d, mat, bw, cap, x = 0, y = 0, z = 0) {
  const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv, fw = [d, d, w, w, w, w];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setX(i, uv.getX(i) * Math.max(1, Math.round(fw[f] / bw))); }
  const m = new THREE.Mesh(geo, [mat, mat, cap, cap, mat, mat]); m.position.set(x, y, z); return m;
}
// canvas helpers: y measured up from the bottom of the bay in metres (sy px per metre)
function arch(c, cx, y0, y1, w, sy, H) { const r = w / 2, top = H - (y1 - r) * sy; c.beginPath(); c.moveTo(cx - r * sy, H - y0 * sy); c.lineTo(cx - r * sy, top); c.arc(cx, top, r * sy, Math.PI, 0); c.lineTo(cx + r * sy, H - y0 * sy); c.closePath(); c.fill(); }
function band(c, y0, y1, sy, H, W) { c.fillRect(0, H - y1 * sy, W, (y1 - y0) * sy); }

function alohaTower() {
  const g = new THREE.Group(), w = L('#f1ece0'), trim = L('#d9cfb8'), roof = L('#7f8c7a');
  // ten storeys: a column of three windows a floor between corner piers, ALOHA in tall letters under each clock, an
  // arched loggia below the balcony and the arched door at the foot
  const shaft = facade('aloha', 256, 896, (c, W, H) => {
    const sy = H / 44, g2 = c.createLinearGradient(0, 0, W, 0); g2.addColorStop(0, '#e6dfcf'); g2.addColorStop(0.5, '#f4efe3'); g2.addColorStop(1, '#e6dfcf');
    c.fillStyle = g2; c.fillRect(0, 0, W, H);
    c.fillStyle = '#e0d7c3'; c.fillRect(0, 0, 18, H); c.fillRect(W - 18, 0, 18, H);                       // corner piers
    c.fillStyle = '#d6ccb5'; for (const y of [5, 30.6, 38.4]) band(c, y, y + 0.45, sy, H, W);              // string courses
    c.fillStyle = '#33414c';
    for (let f = 0; f < 8; f++) for (const dx of [-62, 0, 62]) c.fillRect(W / 2 + dx - 13, H - (6.4 + f * 3.0 + 2.0) * sy, 26, 2.0 * sy);
    for (const dx of [-62, 0, 62]) arch(c, W / 2 + dx, 39.2, 42.6, 1.8, sy, H);                                // loggia under the cap
    arch(c, W / 2, 0, 4.4, 3.4, sy, H);                                                                     // the door
    c.fillStyle = '#2b2622'; c.font = `bold ${Math.round(1.9 * sy)}px Georgia, 'Times New Roman', serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('A L O H A', W / 2, H - 31.6 * sy);
  });
  g.add(bayBox(12.6, 44, 12.6, shaft, 12.6, w, 0, 22, 0));
  g.add(mesh(new THREE.BoxGeometry(14.2, 1.2, 14.2), trim, 0, 40.5, 0));                 // observation balcony
  for (let k = 0; k < 4; k++) {                                                           // clock faces
    const a = k * Math.PI / 2, f = new THREE.Group();
    f.add(mesh(new THREE.CircleGeometry(2.6, 24), L('#fbf8ef'), 0, 0, 0));
    f.add(mesh(new THREE.BoxGeometry(0.25, 1.9, 0.05), L('#222'), 0, 0.8, 0.02)); const hh = mesh(new THREE.BoxGeometry(0.3, 1.4, 0.05), L('#222'), 0.5, 0.25, 0.02); hh.rotation.z = -1.1; f.add(hh);
    f.position.set(Math.sin(a) * 6.36, 35, Math.cos(a) * 6.36); f.rotation.y = a; g.add(f);
  }
  const cap = new THREE.ConeGeometry(9.2, 8, 4); cap.rotateY(Math.PI / 4); g.add(mesh(cap, roof, 0, 48, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 6), L('#ddd'), 0, 55, 0));
  return g;
}
function lighthouse(h, round, cap) {
  const g = new THREE.Group(), w = L('#f7f6f0');
  g.add(mesh(round ? new THREE.CylinderGeometry(1.9, 2.5, h, 16) : new THREE.BoxGeometry(3.8, h, 3.8), w, 0, h / 2, 0));
  g.add(mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.4, 16), L('#333'), 0, h + 0.2, 0));
  g.add(mesh(new THREE.CylinderGeometry(1.4, 1.4, 2.3, 12), S('#2a3d4a', { emissive: '#ffe9a8', emissiveIntensity: 0.25 }), 0, h + 1.55, 0));
  g.add(mesh(round ? new THREE.SphereGeometry(1.6, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2) : new THREE.ConeGeometry(1.8, 1.6, 12), L(cap), 0, h + 2.7, 0));
  return addNavLights(g, [[0, h + 1.55, 0, '#fff2c8', 9, 5]]);   // the lantern flashes after dark
}
function arizona() {
  // 56 m long, sagging in the middle and strong at the ends, straddling the sunken hull
  const g = new THREE.Group(), w = L('#f4f4f0'), len = 56, wid = 11, seg = 28;
  const geo = new THREE.BoxGeometry(len, 7, wid, seg, 1, 1), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / (len / 2), y = p.getY(i); const sag = 1.8 * (1 - x * x); p.setY(i, y > 0 ? y - sag : y + sag * 0.9); }
  geo.computeVertexNormals(); g.add(mesh(geo, w, 0, 6, 0));
  for (const x of [-22, -8, 8, 22]) g.add(mesh(new THREE.BoxGeometry(1.2, 2.2, wid + 0.1), L('#d8d8d2'), x, 6.4 - 1.8 * (1 - (x / 28) ** 2) * 0.5, 0));
  for (const x of [-24, 24]) g.add(mesh(new THREE.CylinderGeometry(0.9, 1.1, 3.5, 10), L('#9aa0a6'), x, 1.2, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 14, 6), L('#cfcfcf'), -20, 13, 0));
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.8), new THREE.MeshLambertMaterial({ color: '#b22234', side: THREE.DoubleSide })); flag.position.set(-18.3, 18.8, 0); g.add(flag);
  // the hull's outline just under the water
  g.add(mesh(new THREE.BoxGeometry(9, 1, 150), L('#3d4a45', { transparent: true, opacity: 0.55 }), 0, -1.4, 0));
  return g;
}
function missouri() {
  // BB-63 at Ford Island's Pier F-5: 270 m Iowa-class battleship, haze grey over a teak deck, bow toward the Arizona
  const g = new THREE.Group(), grey = L('#7d838b'), dark = L('#5d636b'), teak = L('#a48d6c'), black = L('#1d1f22');
  const sh = new THREE.Shape();
  sh.moveTo(0, -135);                                                       // stem (bow at model +z)
  sh.bezierCurveTo(9, -112, 16.2, -70, 16.5, -30); sh.lineTo(16.5, 70);
  sh.bezierCurveTo(16.4, 105, 11, 128, 0, 134); sh.bezierCurveTo(-11, 128, -16.4, 105, -16.5, 70);
  sh.lineTo(-16.5, -30); sh.bezierCurveTo(-16.2, -70, -9, -112, 0, -135);
  const hull = new THREE.ExtrudeGeometry(sh, { depth: 13, bevelEnabled: false, curveSegments: 14 });
  hull.rotateX(-Math.PI / 2); hull.translate(0, -4, 0);
  const deckY = (z) => 9 + 3.2 * Math.max(0, (z - 30) / 105) ** 2;      // sheer: the bow rides higher
  const p = hull.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, deckY(p.getZ(i)));
  hull.computeVertexNormals();
  g.add(new THREE.Mesh(hull, [teak, grey]));
  const boot = new THREE.ExtrudeGeometry(sh, { depth: 1.1, bevelEnabled: false, curveSegments: 14 });
  boot.rotateX(-Math.PI / 2); boot.scale(1.012, 1, 1.004); boot.translate(0, -0.25, 0); g.add(new THREE.Mesh(boot, black));   // boot-topping at the waterline
  const turret = (z, y, aft) => {
    const t = new THREE.Group();
    t.add(mesh(new THREE.CylinderGeometry(7.4, 7.4, 3, 18), dark, 0, 1.5, 0));                 // barbette ring
    const hood = new THREE.BoxGeometry(14, 4.4, 17); const hp = hood.attributes.position;
    for (let i = 0; i < hp.count; i++) if (hp.getZ(i) > 0 && hp.getY(i) > 0) hp.setZ(i, hp.getZ(i) - 3.2);   // sloped face
    hood.computeVertexNormals(); t.add(mesh(hood, grey, 0, 5.2, -1));
    for (const x of [-3.6, 0, 3.6]) { const gun = mesh(new THREE.CylinderGeometry(0.42, 0.62, 20, 8), dark, x, 5.4, 15); gun.rotation.x = Math.PI / 2 - 0.035; t.add(gun); }
    t.position.set(0, y, z); if (aft) t.rotation.y = Math.PI; g.add(t);
  };
  turret(68, deckY(68) - 0.3, false); turret(44, deckY(44) + 3.2, false); turret(-70, deckY(-70) - 0.3, true);
  const d = 9;
  g.add(mesh(new THREE.BoxGeometry(22, 5.5, 64), grey, 0, d + 2.75, -4));                    // 01 level
  g.add(mesh(new THREE.BoxGeometry(17, 5, 42), grey, 0, d + 8, 0));                          // 02–03 levels
  const ct = mesh(new THREE.CylinderGeometry(5, 5.4, 7, 16), dark, 0, d + 9, 21); ct.scale.x = 1.25; g.add(ct);   // armoured conning tower
  g.add(mesh(new THREE.BoxGeometry(9, 15, 11), grey, 0, d + 17, 12));                        // forward fire-control tower
  g.add(mesh(new THREE.BoxGeometry(6.5, 3.4, 5.5), dark, 0, d + 26.2, 13));                   // main battery director
  g.add(mesh(new THREE.CylinderGeometry(0.55, 0.8, 22, 8), grey, 0, d + 35, 6));              // foremast
  g.add(mesh(new THREE.BoxGeometry(14, 0.4, 0.4), grey, 0, d + 40, 6));                       // yardarm
  for (const z of [-3, -23]) { const f = mesh(new THREE.CylinderGeometry(3.7, 4.3, 11, 14), grey, 0, d + 15.5, z); f.scale.z = 1.25; g.add(f); g.add(mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.6, 14), black, 0, d + 21.2, z)); }
  g.add(mesh(new THREE.BoxGeometry(15, 7, 20), grey, 0, d + 3.5, -44));                       // after superstructure
  g.add(mesh(new THREE.BoxGeometry(6, 3, 5), dark, 0, d + 8.5, -46));                         // after director
  g.add(mesh(new THREE.CylinderGeometry(0.5, 0.7, 20, 8), grey, 0, d + 17, -33));             // mainmast
  for (const sx of [-1, 1]) for (const z of [-26, -14, -2, 10, 20]) {                         // twin 5-inch mounts down each side
    const m = new THREE.Group(); m.add(mesh(new THREE.BoxGeometry(3.8, 2.6, 4.6), grey, 0, 1.3, 0));
    for (const x of [-0.8, 0.8]) { const b = mesh(new THREE.CylinderGeometry(0.15, 0.18, 6, 6), dark, x, 1.6, 4.4); b.rotation.x = Math.PI / 2; m.add(b); }
    m.position.set(sx * 9.8, d + 5.5, z); m.rotation.y = sx * 0.5; g.add(m);
  }
  g.add(mesh(new THREE.CylinderGeometry(0.12, 0.12, 7, 6), L('#cfcfcf'), 0, deckY(-130) + 3.5, -130));   // ensign staff
  const ensign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2), new THREE.MeshLambertMaterial({ color: '#b22234', side: THREE.DoubleSide }));
  ensign.position.set(0, deckY(-130) + 6, -131.9); ensign.rotation.y = Math.PI / 2; g.add(ensign);
  return g;
}
// ---------- Honolulu's civic centre ----------
function iolaniPalace() {
  // 140 x 120 ft, two storeys on a raised basement, verandas all round, four corner towers and taller centre towers front and back.
  // Local +z is the King Street front; local x runs along it.
  const g = new THREE.Group(), wall = L('#cfc8b8'), trim = L('#f3efe6'), roof = L('#55585d'), dark = L('#2a2e34');
  const W = 42.5, D = 32.3;
  g.add(mesh(new THREE.BoxGeometry(W - 2, 2.6, D - 2), trim, 0, 1.3, 0));                    // raised basement
  g.add(mesh(new THREE.BoxGeometry(W - 9, 12.6, D - 9), wall, 0, 2.6 + 6.3, 0));             // the house behind the verandas
  for (const y of [2.6, 8.8, 15.0]) g.add(mesh(new THREE.BoxGeometry(W - 0.4, 0.55, D - 0.4), trim, 0, y, 0));   // veranda floors and cornice
  const col = new THREE.CylinderGeometry(0.26, 0.3, 5.7, 8);
  for (const fl of [0, 1]) {
    const y = 2.9 + fl * 6.2 + 2.85;
    for (let i = -7; i <= 7; i++) for (const sz of [-1, 1]) g.add(mesh(col, trim, i * (W - 1.4) / 14, y, sz * (D / 2 - 0.5)));
    for (let i = -5; i <= 5; i++) for (const sx of [-1, 1]) g.add(mesh(col, trim, sx * (W / 2 - 0.5), y, i * (D - 1.4) / 10));
  }
  for (const fl of [0, 1]) for (let i = -5; i <= 5; i++) for (const sz of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(1.4, 3.6, 0.1), dark, i * 3.1, 4.7 + fl * 6.2, sz * ((D - 9) / 2 + 0.06)));   // tall windows
  const hip = new THREE.ConeGeometry(0.7071, 1, 4); hip.rotateY(Math.PI / 4);
  const rf = new THREE.Mesh(hip, roof); rf.scale.set(W - 1, 3.2, D - 1); rf.position.y = 15.3 + 1.6; g.add(rf);
  const tower = (x, z, w, h, capH) => {
    g.add(mesh(new THREE.BoxGeometry(w, h, w), wall, x, h / 2 + 2.6, z));
    g.add(mesh(new THREE.BoxGeometry(w + 0.6, 0.6, w + 0.6), trim, x, h + 2.6, z));
    const c = new THREE.Mesh(hip, roof); c.scale.set(w * 1.05, capH, w * 1.05); c.position.set(x, h + 2.9 + capH / 2, z); g.add(c);
    for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) g.add(mesh(new THREE.BoxGeometry(dx ? 0.1 : 1.1, 2.4, dz ? 0.1 : 1.1), dark, x + dx * (w / 2 + 0.05), h - 1.2, z + dz * (w / 2 + 0.05)));
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) tower(sx * (W / 2 - 3.2), sz * (D / 2 - 3.2), 6.4, 15.4, 3.4);
  for (const sz of [-1, 1]) tower(0, sz * (D / 2 - 3.6), 8.2, 18.8, 4.6);
  g.add(mesh(new THREE.CylinderGeometry(0.1, 0.12, 8, 6), L('#e8e8e8'), 0, 2.6 + 18.8 + 4.6 + 4, D / 2 - 3.6));
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.9), new THREE.MeshLambertMaterial({ map: hawaiiFlag(), side: THREE.DoubleSide })); flag.position.set(1.9, 2.6 + 18.8 + 4.6 + 6.8, D / 2 - 3.6); g.add(flag);
  g.add(mesh(new THREE.BoxGeometry(9, 0.9, 7), trim, 0, 0.45, D / 2 + 3.4));                  // front steps
  return g;
}
// Hawaiʻi's flag: eight stripes for the eight islands, Union Jack in the canton
let _hiFlag = null;
function hawaiiFlag() {
  if (_hiFlag) return _hiFlag;
  const cv = document.createElement('canvas'); cv.width = 96; cv.height = 48; const x = cv.getContext('2d');
  const st = ['#ffffff', '#c8102e', '#012169']; for (let i = 0; i < 8; i++) { x.fillStyle = st[i % 3]; x.fillRect(0, i * 6, 96, 6); }
  x.fillStyle = '#012169'; x.fillRect(0, 0, 44, 24);
  x.strokeStyle = '#ffffff'; x.lineWidth = 5; x.beginPath(); x.moveTo(0, 0); x.lineTo(44, 24); x.moveTo(44, 0); x.lineTo(0, 24); x.stroke();
  x.strokeStyle = '#c8102e'; x.lineWidth = 2; x.stroke();
  x.fillStyle = '#ffffff'; x.fillRect(18, 0, 8, 24); x.fillRect(0, 8, 44, 8); x.fillStyle = '#c8102e'; x.fillRect(20, 0, 4, 24); x.fillRect(0, 10, 44, 4);
  _hiFlag = new THREE.CanvasTexture(cv); _hiFlag.colorSpace = THREE.SRGBColorSpace; return _hiFlag;
}
// ---- statues: a posed CC0 body (Quaternius, baked into art/people/statues.png) cast in bronze and dressed in code around its joints ----
const STATUES = 'art/people/statues.png';
// statue metals are shared (made once, never disposed) and reflect the sky like the vehicles' paint; without it, gold reads black
const SMAT = {};
function festival() { const t = (typeof window !== 'undefined' && window.__leiDay) || new Date(), m = t.getMonth() + 1, d = t.getDate(); return { kamehameha: m === 6 && d >= 11 && d <= 18, duke: m === 8 && d >= 20 }; }   // Kamehameha Day lei stay up a week; Duke's birthday is 24 August
const statueMat = (k, c, o) => SMAT[k] || (SMAT[k] = (() => { const m = ENV.use(S(c, o), 1); m.userData.shared = true; return m; })());
// one mesh per material: pick(region, r, g, b) -> index into mats, or -1 to leave that part off
// (regions: 0 shirt, 1 trousers, 2 skin, 3 hair, 4 fixed colour, 5 / 6 shades)
function castBody(m, mats, pick) {
  const P = new THREE.BufferAttribute(new Float32Array(m.geo.attributes.position.array), 3), c = m.geo.attributes.aCol.array, idx = m.geo.index.array;
  const lists = mats.map(() => []);
  for (let t = 0; t < idx.length; t += 3) { const v = idx[t] * 4, i = pick(c[v + 3], c[v], c[v + 1], c[v + 2]); if (i >= 0) lists[i].push(idx[t], idx[t + 1], idx[t + 2]); }
  return mats.map((mt, i) => { let g = new THREE.BufferGeometry(); g.setAttribute('position', P); g.setIndex(lists[i]); g = mergeVertices(g, 1e-4); g.computeVertexNormals(); return new THREE.Mesh(g, mt); });   // welded so the model's part seams don't show as creases
}
// the figure arrives a moment after its plinth; height = top of the head
function statueFigure(name, height, mats, pick, dress, fallback) {
  const f = new THREE.Group();
  loadVat(STATUES).then((models) => {
    const m = models[name]; if (!m || !m.joints || !m.headBox) throw new Error('no statue ' + name);
    const b = new THREE.Group(); b.scale.setScalar(height / m.headBox.all.max[1]);
    for (const me of castBody(m, mats, pick)) b.add(me);
    dress(b, m.joints, m.headBox, m.geo.attributes.position.array);
    f.add(shadowize(b));
  }).catch((e) => { console.warn('statue', name, e); f.add(shadowize(fallback())); });
  return f;
}
function kamehamehaStatue(gilt = true, height = 2.45) {
  // Gould's king (1880): feather cloak and crested helmet, right arm out in welcome, spear in the left hand; faces local +z.
  // Honolulu: 8½ ft of bronze and gold leaf on a 10 ft base. Kapaʻau: the original cast, painted. Hilo (1997): 14 ft.
  const g = new THREE.Group(), stone = L('#a29d94'), plinth = L('#7d786f');   // a grey concrete base, lighter cap and step
  const gold = gilt ? statueMat('gilt', '#d9ab3c', { metalness: 0.85, roughness: 0.32 }) : statueMat('paint', '#e2b13c', { metalness: 0.2, roughness: 0.55 });
  const cloak = gilt ? statueMat('gilt2', '#d9ab3c', { metalness: 0.85, roughness: 0.32, side: THREE.DoubleSide }) : statueMat('paint2', '#e2b13c', { metalness: 0.2, roughness: 0.55, side: THREE.DoubleSide });
  const skin = gilt ? statueMat('dark', '#3b2f24', { metalness: 0.55, roughness: 0.45 }) : statueMat('brown', '#6b4a2e', { metalness: 0.1, roughness: 0.6 });
  g.add(mesh(new THREE.BoxGeometry(5.0, 0.6, 5.0), stone, 0, 0.3, 0));
  g.add(mesh(new THREE.BoxGeometry(2.6, 2.0, 2.6), plinth, 0, 1.6, 0));
  g.add(mesh(new THREE.BoxGeometry(3.0, 0.4, 3.0), stone, 0, 2.8, 0));
  // the base's four bronze and gold-leaf plaques of scenes from his life: a gilt frame round a dark relief
  const frame = gold, relief = skin;
  for (let k = 0; k < 4; k++) {
    const p = new THREE.Group(); p.rotation.y = k * Math.PI / 2; g.add(p);
    p.add(mesh(new THREE.BoxGeometry(1.5, 1.0, 0.04), relief, 0, 1.62, 1.32));
    for (const [w, h, x, y] of [[1.62, 0.07, 0, 2.15], [1.62, 0.07, 0, 1.09], [0.07, 1.13, -0.78, 1.62], [0.07, 1.13, 0.78, 1.62]]) p.add(mesh(new THREE.BoxGeometry(w, h, 0.07), frame, x, y, 1.33));
    for (let i = 0; i < 5; i++) {                                     // a low relief of figures standing on a ground line
      const x = -0.52 + i * 0.26 + ((k + i) % 3 - 1) * 0.03, h = 0.34 + ((k * 3 + i) % 3) * 0.05, body = new THREE.CylinderGeometry(0.035, 0.07, h, 6); body.scale(1, 1, 0.35);
      p.add(mesh(body, relief, x, 1.3 + h / 2, 1.345)); const hd = new THREE.SphereGeometry(0.045, 8, 6); hd.scale(1, 1.1, 0.4); p.add(mesh(hd, relief, x, 1.3 + h + 0.05, 1.345));
    }
    p.add(mesh(new THREE.BoxGeometry(1.36, 0.035, 0.03), relief, 0, 1.29, 1.345));
  }
  // bare chest in dark bronze (the shirt goes to skin), the shorts and their trim gilded as the malo, hair left off under the helmet
  const f = statueFigure('kam', height, [skin, gold], (r, R, G, B) => r === 3 ? -1 : r === 1 || (r === 4 && R + G + B > 300) ? 1 : 0, (b, J, HB, pos) => {
    const sh = (J.UpperArmL[1] + J.UpperArmR[1]) / 2 + 0.035, low = 0.42, cz = J.Chest[2] - 0.06;
    // ʻahu ʻula: the feather cloak hanging from the shoulders to the calves, open at the front, and its fall over the shoulders
    b.add(mesh(new THREE.CylinderGeometry(0.19, 0.29, sh - low, 20, 1, true, Math.PI * 0.37, Math.PI * 1.26), cloak, 0, (sh + low) / 2, cz));
    b.add(mesh(new THREE.CylinderGeometry(0.085, 0.19, 0.085, 20, 1, true, Math.PI * 0.33, Math.PI * 1.34), cloak, 0, sh + 0.042, cz));
    // mahiole: the crested helmet, over the skull
    const hb = HB.skin || HB.all, hx = (hb.min[0] + hb.max[0]) / 2, hz = (hb.min[2] + hb.max[2]) / 2;
    const hr = Math.max(hb.max[0] - hb.min[0], (hb.max[2] - hb.min[2]) * 0.9) * 0.58, hy = hb.max[1] - hr * 0.72;
    const dome = new THREE.SphereGeometry(hr, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.56); dome.scale(1, 1, 1.1);
    b.add(mesh(dome, gold, hx, hy, hz));
    const crest = new THREE.TorusGeometry(hr * 0.97, 0.034, 6, 18, Math.PI); crest.rotateY(Math.PI / 2); crest.scale(0.55, 1.25, 1.12);   // the ridge running front to back
    b.add(mesh(crest, gold, hx, hy, hz));
    // kāʻei: the sash round his waist
    b.add(mesh(new THREE.CylinderGeometry(0.168, 0.178, 0.075, 20, 1, true), gold, J.Hips[0], J.Hips[1] + 0.13, J.Hips[2]));
    // the spear, planted beside him, through his left fist
    const k = J.WristL[0] > 0 ? 'L' : 'R', sx = (J['Wrist' + k][0] + J['Middle1' + k][0]) / 2, sz = (J['Wrist' + k][2] + J['Middle1' + k][2]) / 2;
    b.add(mesh(new THREE.CylinderGeometry(0.015, 0.018, 2.4, 6), skin, sx, 1.2, sz));
    b.add(mesh(new THREE.ConeGeometry(0.034, 0.17, 6), gold, sx, 2.48, sz));
    b.add(mesh(new THREE.CylinderGeometry(0.26, 0.27, 0.05, 20), skin, J.Hips[0], 0.025, J.Hips[2] + 0.02));   // the round cast base he stands on
    // Kamehameha Day (11 June): long lei hang from his neck to his feet and from his outstretched arm
    if (festival().kamehameha) {
      const surf = bodySurface(pos), chin = (HB.skin || HB.all).min[1] - 0.01, lb = new LeiBuilder(), on = (r) => drape(surf, J, r, chin), arm = J.WristR[0] < 0 ? 'R' : 'L';
      const LONG = [['#ffd23d', '#ffe680'], ['#c1121f', '#e5383b'], ['#ff9f1c', '#ffbe3d'], ['#fbf6ea', '#f1e4c3']];
      LONG.forEach((cols, i) => lb.add(neckLeiPath(J, 0.3 + i * 0.12, 0.1 + i * 0.01, 0.004 * i), { r: 0.022, gap: 0.025, cols, seed: 50 + i, settle: on(0.022) }));
      for (const sx of [-1, 1]) lb.add(maileStrand(J, sx, 0.25), { closed: false, r: 0.022, gap: 0.016, cols: ['#2d6a4f', '#40916c'], kind: 'leaf', seed: 60 + sx, settle: on(0.016) });
      [[0.3, 0.55, ['#ffd23d', '#ffe680']], [0.55, 0.75, ['#c1121f', '#e5383b']], [0.75, 0.9, ['#fbf6ea', '#ff9f1c']]].forEach(([a, drop, cols], i) => lb.add(armLeiPath(J, arm, a, drop), { r: 0.021, gap: 0.025, cols, seed: 70 + i, settle: (p) => surf.settle(p, 0.021) }));
      // and the long ones: from his outstretched hand down onto the cap, over its edge and down the base to the step below
      const W = J['Wrist' + arm], k = b.scale.x, capY = 0.005, edge = 1.5 / k + 0.025, step = (0.6 - 3.0) / k + 0.02;
      [['#ffd23d', '#ffe680'], ['#c1121f', '#e5383b'], ['#2d6a4f', '#40916c'], ['#fbf6ea', '#f1e4c3'], ['#ff9f1c', '#ffbe3d'], ['#9b5de5', '#f3e8ff']].forEach((cols, i) => {
        const x = W[0] + (i - 2.5) * 0.045, z0 = W[2] + 0.02, leaf = i === 2;
        const P = [new THREE.Vector3(x, W[1] - 0.05, z0), new THREE.Vector3(x, (W[1] + capY) / 2, z0 + 0.03), new THREE.Vector3(x, capY + 0.02, z0 + 0.08),
          new THREE.Vector3(x, capY + 0.02, (z0 + edge) / 2), new THREE.Vector3(x, capY, edge - 0.02), new THREE.Vector3(x, capY - 0.12, edge + 0.02),
          new THREE.Vector3(x, (capY + step) / 2, edge + 0.035), new THREE.Vector3(x, step + 0.06, edge + 0.04), new THREE.Vector3(x + 0.05, step, edge + 0.14), new THREE.Vector3(x + 0.08, step, edge + 0.26)];
        lb.add(P, { closed: false, r: leaf ? 0.02 : 0.022, gap: leaf ? 0.017 : 0.026, cols, kind: leaf ? 'leaf' : 'flower', seed: 90 + i });
      });
      b.add(lb.mesh());
    }
  }, () => { const o = kamehamehaFigureOld(gold, skin); o.scale.setScalar(height / 5.3); return o; });
  f.position.y = 3.0; g.add(f);
  return g;
}
function kamehamehaFigureOld(gold, skin) {
  // the old primitive figure, kept only as a stand-in if the cast body can't load
  const f = new THREE.Group();
  for (const sx of [-1, 1]) f.add(mesh(new THREE.CylinderGeometry(0.3, 0.36, 2.6, 8), skin, sx * 0.36, 1.3, sx * 0.1));
  f.add(mesh(new THREE.BoxGeometry(1.05, 0.75, 0.62), gold, 0, 2.6, 0));                          // malo
  f.add(mesh(new THREE.CylinderGeometry(0.6, 0.45, 1.7, 10), skin, 0, 3.75, 0));                  // torso
  f.add(mesh(new THREE.CylinderGeometry(0.85, 1.3, 2.9, 16, 1, true, Math.PI * 0.32, Math.PI * 1.36), gold, 0, 3.1, -0.05));   // ʻahu ʻula, the feather cloak, open at the front
  const sash = mesh(new THREE.BoxGeometry(0.22, 1.9, 0.08), gold, 0.05, 3.85, 0.5); sash.rotation.z = 0.62; f.add(sash);   // kāʻei across the chest
  f.add(mesh(new THREE.SphereGeometry(0.34, 12, 10), skin, 0, 4.9, 0.02));
  f.add(mesh(new THREE.BoxGeometry(0.16, 0.42, 0.8), gold, 0, 5.18, -0.02));                       // mahiole crest
  f.add(mesh(new THREE.SphereGeometry(0.36, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), gold, 0, 4.98, 0));
  const arm = mesh(new THREE.CylinderGeometry(0.17, 0.2, 1.8, 8), skin, 0.75, 4.05, 0.55); arm.rotation.set(1.15, 0, -0.35); f.add(arm);
  f.add(mesh(new THREE.CylinderGeometry(0.17, 0.2, 1.5, 8), skin, -0.78, 3.55, 0.1));
  f.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 6.4, 6), skin, -0.95, 3.1, 0.15)); f.add(mesh(new THREE.ConeGeometry(0.14, 0.5, 6), gold, -0.95, 6.5, 0.15));
  return f;
}
function kawaiahaoChurch() {
  // 1836-42 coral-block church: 144 x 78 ft, square clock tower at the front (local +z, the Punchbowl Street end)
  const g = new THREE.Group(), coral = L('#a8a197'), white = L('#f1eee6'), roof = L('#5b5650'), dark = L('#2d2b29');
  const Lg = 44.5, W = 24.8;
  // 14,000 coral blocks cut from the reef: grey-brown coursed stone, tall round-headed windows down both sides
  const blocks = (c, Wd, H, sy) => {
    c.fillStyle = '#a59d92'; c.fillRect(0, 0, Wd, H);
    let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const bh = 0.45 * sy, bw = 1.1 * sy;
    for (let r = 0, y = H; y > 0; r++, y -= bh) for (let x = -((r % 2) * bw) / 2; x < Wd; x += bw) {
      const v = 150 + rnd() * 30 | 0; c.fillStyle = `rgb(${v + 14},${v + 7},${v - 4})`; c.fillRect(x + 1, y - bh + 1, bw - 2, bh - 2);
    }
  };
  const nave = facade('kawaiahao', 96, 256, (c, Wd, H) => { const sy = H / 11; blocks(c, Wd, H, sy); c.fillStyle = '#2d2b29'; arch(c, Wd / 2, 3.2, 8.6, 1.6, sy, H); c.fillStyle = '#e9e5dc'; c.fillRect(Wd / 2 - 1, H - 8.6 * sy, 2, 5.4 * sy); });
  const tbase = facade('kawaiahao-tower', 128, 272, (c, Wd, H) => { const sy = H / 17; blocks(c, Wd, H, sy); c.fillStyle = '#2d2b29'; arch(c, Wd / 2, 8.5, 11.5, 1.2, sy, H); });
  g.add(bayBox(W - 1, 11, Lg - 7, nave, 4.2, coral, 0, 5.5, -3));
  const gable = new THREE.Shape(); gable.moveTo(-W / 2, 0); gable.lineTo(W / 2, 0); gable.lineTo(0, 6); gable.lineTo(-W / 2, 0);
  const rg = new THREE.ExtrudeGeometry(gable, { depth: Lg - 6.6, bevelEnabled: false }); rg.translate(0, 11, -(Lg - 6.6) / 2 - 3); g.add(new THREE.Mesh(rg, roof));
  g.add(bayBox(8, 17, 8, tbase, 8, coral, 0, 8.5, Lg / 2 - 4.2));                               // tower base
  g.add(mesh(new THREE.BoxGeometry(7.2, 6, 7.2), white, 0, 20, Lg / 2 - 4.2));                   // white belfry
  for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) g.add(mesh(new THREE.CircleGeometry(1.5, 20), white, dx * 4.02, 14.5, Lg / 2 - 4.2 + dz * 4.02, Math.atan2(dx, dz)));   // clock faces
  g.add(mesh(new THREE.BoxGeometry(7.8, 0.6, 7.8), white, 0, 23.3, Lg / 2 - 4.2));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(mesh(new THREE.ConeGeometry(0.45, 2.4, 6), white, sx * 3.3, 24.8, Lg / 2 - 4.2 + sz * 3.3));   // corner finials
  g.add(mesh(new THREE.BoxGeometry(2.4, 4.2, 0.1), dark, 0, 2.1, Lg / 2 - 0.15));                // door
  return g;
}
function stateCapitol() {
  // 1969 open-air capitol: a ring of offices lifted on columns like royal palms, cone chambers like volcanoes, a pool for the sea
  const g = new THREE.Group(), con = L('#d9d4c8'), col = L('#cfc9bc'), pool = new THREE.MeshStandardMaterial({ color: '#2b6f8c', roughness: 0.15, metalness: 0.2 }), cone = L('#c8c1b2'), glass = L('#3b4d5c');
  const W = 104, D = 77, ring = 15;
  g.add(mesh(new THREE.BoxGeometry(W + 18, 0.6, D + 18), pool, 0, 0.3, 0));                     // reflecting pool
  for (const [w, d, x, z] of [[W, ring, 0, D / 2 - ring / 2], [W, ring, 0, -D / 2 + ring / 2], [ring, D - 2 * ring, W / 2 - ring / 2, 0], [ring, D - 2 * ring, -W / 2 + ring / 2, 0]]) {
    g.add(mesh(new THREE.BoxGeometry(w, 14, d), con, x, 14 + 7, z));                              // the floating office ring
    const lv = new THREE.MeshLambertMaterial({ map: louvres(Math.max(w, d) / 2.2) });
    g.add(mesh(new THREE.BoxGeometry(w + 0.2, 9, d + 0.2), lv, x, 21, z));
    g.add(mesh(new THREE.BoxGeometry(w + 1.6, 1.2, d + 1.6), con, x, 28.6, z));                    // crown, open over the atrium
  }
  const c = new THREE.CylinderGeometry(0.55, 1.3, 14, 10);
  for (let i = 0; i < 10; i++) for (const sz of [-1, 1]) g.add(mesh(c, col, -W / 2 + 4 + i * (W - 8) / 9, 7, sz * (D / 2 + 3)));
  for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) g.add(mesh(c, col, sx * (W / 2 + 3), 7, -D / 2 + 8 + i * (D - 16) / 5));
  for (const sx of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(9, 15, 12, 24, 1, true), cone, sx * 21, 6.6, 0));   // House and Senate chambers
  g.add(mesh(new THREE.BoxGeometry(14, 0.3, 30), L('#7a6a58'), 0, 0.75, 0));                       // the open atrium floor
  return g;
}
// the capitol's concrete sun-louvres in front of dark glass
function louvres(rep) {
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 32; const x = cv.getContext('2d');
  x.fillStyle = '#34414c'; x.fillRect(0, 0, 32, 32); x.fillStyle = '#d6d1c5'; x.fillRect(0, 0, 9, 32); x.fillRect(0, 0, 32, 4); x.fillRect(0, 17, 32, 3);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, 2); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function fordIslandTower() {
  // the red-and-white checkered Ford Island control tower (Pacific Aviation Museum)
  const g = new THREE.Group(), red = L('#c9372c'), white = L('#f2f0ea'), grey = L('#7d838b'), glass = L('#2e4050');
  g.add(mesh(new THREE.BoxGeometry(5.4, 32, 5.4), grey, 0, 16, 0));
  for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const odd = (i + j) % 2;
    g.add(mesh(new THREE.BoxGeometry(dx ? 0.12 : 2.75, 2.2, dz ? 0.12 : 2.75), odd ? red : white, dx * 2.76 + (dz ? (j - 0.5) * 2.75 : 0), 33.1 + i * 2.2, dz * 2.76 + (dx ? (j - 0.5) * 2.75 : 0)));
  }
  g.add(mesh(new THREE.BoxGeometry(5.4, 17.6, 5.4), grey, 0, 41.8, 0));
  g.add(mesh(new THREE.BoxGeometry(7.4, 3.4, 7.4), glass, 0, 52.3, 0));
  g.add(mesh(new THREE.BoxGeometry(8, 0.6, 8), white, 0, 54.3, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.08, 0.08, 6, 5), grey, 1.5, 57.6, 1.5));
  g.scale.setScalar(0.87);   // 158 ft to the top of the cab
  return g;
}
// Hilton Hawaiian Village's Rainbow Tower: a 31-storey slab with Millard Sheets' 1968 rainbow mosaics, 286 ft by 26 ft, on both ends
function rainbowMural() {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 512; const x = cv.getContext('2d');
  x.fillStyle = '#f1efe9'; x.fillRect(0, 0, 64, 512);
  const C = ['#d7263d', '#f46036', '#ffd23f', '#3bb273', '#2e86de', '#4b3f9e', '#8e44ad'], cx = 32, top = 34;
  for (let i = 0; i < 7; i++) {   // each band runs up one side, arches over the top and comes down the other: red outside, violet inside
    const r = 13 - i * 1.9; x.strokeStyle = C[i]; x.lineWidth = 2.2;
    x.beginPath(); x.moveTo(cx - r, 512); x.lineTo(cx - r, top); x.arc(cx, top, r, Math.PI, 0); x.lineTo(cx + r, 512); x.stroke();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function lanaiBands(rows, cols) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512; const x = cv.getContext('2d');
  x.fillStyle = '#e9e6df'; x.fillRect(0, 0, 256, 512);
  for (let r = 0; r < rows; r++) { const y = r * 512 / rows; x.fillStyle = '#3c4b57'; x.fillRect(0, y + 512 / rows * 0.32, 256, 512 / rows * 0.5); x.fillStyle = '#ffffff'; x.fillRect(0, y + 512 / rows * 0.78, 256, 512 / rows * 0.12); }   // glass, then the lanai rail
  for (let c = 0; c <= cols; c++) { x.fillStyle = '#d9d5cc'; x.fillRect(c * 256 / cols - 1, 0, 2, 512); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function rainbowTower() {
  const g = new THREE.Group(), Lg = 90, D = 18, H = 88;
  const ends = new THREE.MeshLambertMaterial({ map: rainbowMural() }), side = new THREE.MeshLambertMaterial({ map: lanaiBands(31, 24) }), roof = L('#d8d4cc');
  g.add(mesh(new THREE.BoxGeometry(Lg, H, D), [ends, ends, roof, roof, side, side], 0, H / 2, 0));   // local x is the long axis; the mosaics are on the ±x ends
  g.add(mesh(new THREE.BoxGeometry(Lg * 0.3, 3, D * 0.8), roof, 0, H + 1.5, 0));
  // the lobby floor round its foot: shopfront glass between piers under a deep fascia (a plain 6 m box here stood on
  // Duke's beach as a long grey wall)
  const shop = facade('rainbow-podium', 64, 64, (c, W, Hh) => {
    const sy = Hh / 4.4; c.fillStyle = '#e4ded2'; c.fillRect(0, 0, W, Hh);
    c.fillStyle = '#2e3a44'; c.fillRect(4, Hh - 3.2 * sy, W - 8, 2.6 * sy);                        // glass
    c.fillStyle = '#d8d1c3'; c.fillRect(W / 2 - 1, Hh - 3.2 * sy, 2, 2.6 * sy);                      // mullion
    c.fillStyle = '#c9c1b1'; c.fillRect(0, 0, W, 0.5 * sy);                                         // fascia line
  });
  g.add(bayBox(Lg + 4, 4.4, D + 10, shop, 6, L('#cfc9bd'), 0, 2.2, 0));
  return g;
}
// Aliʻiōlani Hale (1874): two storeys of arched loggias either side of a four-storey clock tower, the 1942 annex behind
function aliiolaniHale() {
  const g = new THREE.Group(), stone = L('#d8d1c2'), trim = L('#f1ece2'), dark = L('#2f3338'), roof = L('#7d7a74');
  const W = 53, Dt = 75.7, front = Dt / 2 - 11;
  // Italianate: two storeys of round-arched windows between pilasters, a cornice between them (all four sides; it was
  // a blank box from anywhere but King Street)
  const hist = facade('aliiolani', 64, 256, (c, Wd, H) => {
    const sy = H / 12.5; c.fillStyle = '#d9d2c3'; c.fillRect(0, 0, Wd, H);
    c.fillStyle = '#e8e2d5'; c.fillRect(0, 0, 6, H); c.fillRect(Wd - 6, 0, 6, H);
    c.fillStyle = '#c9c1b0'; band(c, 5.5, 6.0, sy, H, Wd); band(c, 11.6, 12.5, sy, H, Wd); band(c, 0, 0.6, sy, H, Wd);
    c.fillStyle = '#2f3338'; arch(c, Wd / 2, 1.2, 4.6, 1.5, sy, H); arch(c, Wd / 2, 6.8, 10.2, 1.5, sy, H);
    c.fillStyle = '#f1ece2'; c.fillRect(Wd / 2 - 1, H - 4.6 * sy, 2, 3.4 * sy); c.fillRect(Wd / 2 - 1, H - 10.2 * sy, 2, 3.4 * sy);   // mullions
  });
  const annex = facade('aliiolani-annex', 64, 256, (c, Wd, H) => {
    const sy = H / 10; c.fillStyle = '#ccc6b9'; c.fillRect(0, 0, Wd, H);
    c.fillStyle = '#bdb6a7'; band(c, 4.8, 5.2, sy, H, Wd); band(c, 9.3, 10, sy, H, Wd);
    c.fillStyle = '#353a40'; c.fillRect(Wd / 2 - 12, H - 3.8 * sy, 24, 2.4 * sy); c.fillRect(Wd / 2 - 12, H - 8.6 * sy, 24, 2.4 * sy);
  });
  g.add(bayBox(W, 12.5, 22, hist, 2.9, stone, 0, 6.25, front));                                        // the historic block on King Street
  g.add(bayBox(W - 4, 10, Dt - 22, annex, 3.2, L('#cbc5b8'), 0, 5, front - 11 - (Dt - 22) / 2));         // the 1942 makai annex
  g.add(mesh(new THREE.BoxGeometry(W + 0.6, 1.1, 22.6), trim, 0, 13, front));                       // balustraded parapet
  for (let fl = 0; fl < 2; fl++) for (let i = -8; i <= 8; i++) {
    if (Math.abs(i) < 2) continue;
    g.add(mesh(new THREE.BoxGeometry(1.7, 3.2, 0.12), dark, i * 2.9, 2.6 + fl * 5.6, front + 11.05));                           // arched openings
    g.add(mesh(new THREE.CircleGeometry(0.85, 12, 0, Math.PI), dark, i * 2.9, 4.2 + fl * 5.6, front + 11.12));   // round-arched heads
  }
  const T = 9.5, th = 25;
  const tw = facade('aliiolani-tower', 128, 336, (c, Wd, H) => {
    const sy = H / 25; c.fillStyle = '#d9d2c3'; c.fillRect(0, 0, Wd, H); c.fillStyle = '#e8e2d5'; c.fillRect(0, 0, 10, H); c.fillRect(Wd - 10, 0, 10, H);
    c.fillStyle = '#c9c1b0'; for (const y of [6, 12, 17.5]) band(c, y, y + 0.5, sy, H, Wd);
    c.fillStyle = '#2f3338'; for (const [y0, y1] of [[7, 10.6], [13, 16.2]]) for (const dx of [-26, 26]) arch(c, Wd / 2 + dx, y0, y1, 1.4, sy, H);
  });
  g.add(bayBox(T, th, T, tw, T, stone, 0, th / 2, front + 7.5));                                       // clock tower, four storeys
  g.add(mesh(new THREE.BoxGeometry(T + 0.8, 0.8, T + 0.8), trim, 0, th, front + 7.5));
  for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) g.add(mesh(new THREE.CircleGeometry(1.8, 24), trim, dx * (T / 2 + 0.05), th - 3.4, front + 7.5 + dz * (T / 2 + 0.05), Math.atan2(dx, dz)));   // four six-foot dials
  const cap = new THREE.ConeGeometry(T * 0.62, 5.5, 4); cap.rotateY(Math.PI / 4); g.add(mesh(cap, roof, 0, th + 3.2, front + 7.5));
  g.add(mesh(new THREE.BoxGeometry(5, 5.4, 0.15), dark, 0, 2.7, front + 12.3));                        // the arched entrance
  return g;
}
// ---------- Kona coast ----------
function huliheePalace() {
  // 1838 lava-rock summer palace, 62 x 32 ft: Kalākaua had the rock stuccoed over in 1884–85 (the NRHP nomination: "the
  // lava rock walls ... are no longer visible"), so pale walls with tall shuttered windows, a lateral gable roof, and the
  // two-storey lanai on the Kailua Bay side (local +z). (It was built as bare dark rock: from the pier it read as a black box.)
  const g = new THREE.Group(), stucco = L('#e6dfd0'), white = L('#f3f1ea'), roof = L('#6e3a2f');
  const W = 19, D = 9.8, Hh = 8.6;
  const wall = facade('hulihee', 64, 192, (c, Wd, H) => {
    const sy = H / Hh; c.fillStyle = '#e6dfd0'; c.fillRect(0, 0, Wd, H); c.fillStyle = '#d8d0bf'; band(c, 0, 0.9, sy, H, Wd); band(c, 4.2, 4.45, sy, H, Wd);
    for (const [y0, y1] of [[1.3, 3.7], [5.1, 7.6]]) {
      c.fillStyle = '#41503f'; c.fillRect(Wd / 2 - 15, H - y1 * sy, 6, (y1 - y0) * sy); c.fillRect(Wd / 2 + 9, H - y1 * sy, 6, (y1 - y0) * sy);   // shutters
      c.fillStyle = '#2b3238'; c.fillRect(Wd / 2 - 9, H - y1 * sy, 18, (y1 - y0) * sy); c.fillStyle = '#f3f1ea'; c.fillRect(Wd / 2 - 1, H - y1 * sy, 2, (y1 - y0) * sy);
    }
  });
  g.add(bayBox(W, Hh, D, wall, 3.2, stucco, 0, Hh / 2, -1.5));
  for (const y of [0.4, 4.5]) g.add(mesh(new THREE.BoxGeometry(W + 0.6, 0.3, 4.4), white, 0, y, D / 2 - 1.5 + 2.1));   // lanai floors
  for (let i = -6; i <= 6; i++) for (const y of [2.45, 6.55]) g.add(mesh(new THREE.BoxGeometry(0.2, 3.8, 0.2), white, i * (W / 12.4), y, D / 2 + 2.6));
  for (const y of [1.4, 5.5]) g.add(mesh(new THREE.BoxGeometry(W + 0.4, 0.12, 0.1), white, 0, y, D / 2 + 2.65));         // rails
  g.add(mesh(new THREE.BoxGeometry(W + 0.6, 0.25, 4.6), white, 0, Hh + 0.05, D / 2 + 0.6));                                   // lanai roof
  const gs = new THREE.Shape(); gs.moveTo(-(D + 1) / 2, 0); gs.lineTo((D + 1) / 2, 0); gs.lineTo(0, 3.6); gs.lineTo(-(D + 1) / 2, 0);
  const rg = new THREE.ExtrudeGeometry(gs, { depth: W + 1, bevelEnabled: false }); rg.rotateY(Math.PI / 2); rg.translate(-(W + 1) / 2, Hh, -1.5);
  g.add(new THREE.Mesh(rg, roof));
  return g;
}
function mokuaikaua() {
  // 1837 lava-rock church, 120 x 48 ft, with the 112-ft white steeple over the entrance end (local +z, the north end)
  const g = new THREE.Group(), rock = L('#67615b'), white = L('#f3f1ea'), roof = L('#5d5853'), dark = L('#25262a');
  const Lg = 36.6, W = 14.6, eave = 8.6;
  // walls of mortared lava rock: dark stones in pale coral-lime mortar (flat grey, in shade it was a black box)
  const masonry = facade('mokuaikaua', 96, 216, (c, Wd, H) => {
    c.fillStyle = '#b9b2a6'; c.fillRect(0, 0, Wd, H);
    let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), sy = H / eave;
    for (let y = H; y > -10; y -= 0.42 * sy) for (let x = -rnd() * 12; x < Wd; ) {
      const w = (0.35 + rnd() * 0.5) * sy, v = 70 + rnd() * 40 | 0; c.fillStyle = `rgb(${v},${v - 3},${v - 6})`;
      c.beginPath(); c.ellipse(x + w / 2, y - 0.21 * sy, w / 2 - 1, 0.19 * sy, 0, 0, 7); c.fill(); x += w;
    }
  });
  g.add(bayBox(W, eave, Lg, masonry, 3.8, rock, 0, eave / 2, 0));
  g.add(mesh(new THREE.BoxGeometry(W + 0.4, 0.45, Lg + 0.4), white, 0, eave, 0));
  const gable = new THREE.Shape(); gable.moveTo(-W / 2 - 0.5, 0); gable.lineTo(W / 2 + 0.5, 0); gable.lineTo(0, 5.2); gable.lineTo(-W / 2 - 0.5, 0);
  const rg = new THREE.ExtrudeGeometry(gable, { depth: Lg + 0.8, bevelEnabled: false }); rg.translate(0, eave + 0.2, -(Lg + 0.8) / 2); g.add(new THREE.Mesh(rg, roof));
  for (let i = -4; i <= 4; i++) for (const sx of [-1, 1]) for (const y of [2.6, 6.2]) {       // two rows of tall windows with white frames
    g.add(mesh(new THREE.BoxGeometry(0.1, 2.3, 1.3), white, sx * (W / 2 + 0.03), y, i * 3.8));
    g.add(mesh(new THREE.BoxGeometry(0.12, 1.9, 0.95), dark, sx * (W / 2 + 0.06), y, i * 3.8));
  }
  for (const sx of [-1, 1]) { g.add(mesh(new THREE.BoxGeometry(1.8, 3.2, 0.15), dark, sx * 2.6, 1.6, Lg / 2 + 0.05)); g.add(mesh(new THREE.BoxGeometry(2.4, 0.4, 0.3), white, sx * 2.6, 3.4, Lg / 2 + 0.1)); }   // twin doors under pediments
  g.add(mesh(new THREE.BoxGeometry(1.4, 2.2, 0.15), dark, 0, 6.4, Lg / 2 + 0.05));
  // the steeple: square base on the ridge, two white octagonal stages with louvred arches, then the spire
  const z0 = Lg / 2 - 3.2;
  g.add(mesh(new THREE.BoxGeometry(5.4, 7, 5.4), white, 0, eave + 3.5, z0));
  for (const [y, r, h] of [[eave + 7, 2.5, 4.4], [eave + 11.4, 2.0, 3.6]]) {
    g.add(mesh(new THREE.CylinderGeometry(r, r, h, 8), white, 0, y + h / 2, z0));
    for (let k = 0; k < 8; k += 2) { const a = k / 8 * Math.PI * 2 + Math.PI / 8; g.add(mesh(new THREE.BoxGeometry(0.9, h * 0.55, 0.12), dark, Math.sin(a) * r * 0.93, y + h / 2, z0 + Math.cos(a) * r * 0.93, a)); }
    g.add(mesh(new THREE.CylinderGeometry(r + 0.3, r + 0.3, 0.35, 8), white, 0, y + h, z0));
  }
  g.add(mesh(new THREE.ConeGeometry(1.7, 34 - (eave + 15.35), 8), white, 0, eave + 15.35 + (34 - eave - 15.35) / 2, z0));
  return g;
}
function cookMonument() {
  // 1874 obelisk at Kaʻawaloa, Kealakekua Bay
  const g = new THREE.Group(), w = L('#f4f3ef');
  g.add(mesh(new THREE.BoxGeometry(3.4, 0.8, 3.4), L('#8c8780'), 0, 0.4, 0));
  const ob = new THREE.CylinderGeometry(0.62, 1.05, 8.2, 4); ob.rotateY(Math.PI / 4); g.add(mesh(ob, w, 0, 4.9, 0));
  const tip = new THREE.ConeGeometry(0.88, 1.0, 4); tip.rotateY(Math.PI / 4); g.add(mesh(tip, w, 0, 9.5, 0));
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.add(mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 5), L('#2d2d2d'), Math.sin(a) * 2.6, 0.55, Math.cos(a) * 2.6)); }   // chain posts
  return g;
}
function haleOKeawe() {
  // Puʻuhonua o Hōnaunau: the thatched Hale o Keawe on its platform, carved kiʻi standing guard (facing local +z, the bay)
  const g = new THREE.Group(), rock = L('#3d3a37'), thatch = L('#a88a58'), wood = L('#6b4f33');
  g.add(mesh(new THREE.BoxGeometry(12, 1.6, 10), rock, 0, 0.8, 0));
  g.add(mesh(new THREE.BoxGeometry(5.6, 2.4, 7.2), thatch, 0, 2.8, -0.6));
  const r = new THREE.Shape(); r.moveTo(-3.3, 0); r.lineTo(3.3, 0); r.lineTo(0, 3.6); r.lineTo(-3.3, 0);
  const rg = new THREE.ExtrudeGeometry(r, { depth: 7.8, bevelEnabled: false }); rg.translate(0, 4, -4.5); g.add(new THREE.Mesh(rg, thatch));
  for (let i = 0; i < 9; i++) {
    const x = -5 + i * 1.25, h = 3.4 + (i % 3) * 0.9;
    g.add(mesh(new THREE.CylinderGeometry(0.28, 0.34, h, 7), wood, x, 1.6 + h / 2, 4.3));
    g.add(mesh(new THREE.BoxGeometry(0.75, 0.9, 0.5), wood, x, 1.6 + h + 0.2, 4.3));             // carved heads
  }
  for (let i = 0; i < 14; i++) g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 4), wood, -6 + i * 0.92, 2.4, 5.1));   // fence
  return g;
}
// ---------- Maui and windward Oʻahu ----------
function inouyeTelescope() {
  // Daniel K. Inouye Solar Telescope on Haleakalā: white support building and the tall domed enclosure
  const g = new THREE.Group(), w = S('#eef1f4', { roughness: 0.3, metalness: 0.55 });
  g.add(mesh(new THREE.BoxGeometry(46, 9, 26), L('#e4e6e8'), 0, 4.5, 0));
  g.add(mesh(new THREE.CylinderGeometry(11.5, 12.5, 20, 28), w, -12, 10, 0));
  g.add(mesh(new THREE.SphereGeometry(12.2, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), w, -12, 20, 0));
  g.add(mesh(new THREE.BoxGeometry(4.5, 10, 24.6), L('#30363c'), -12, 27, 0));
  return g;
}
function byodoIn() {
  // 1968 replica of Uji's Byōdō-in: vermilion Phoenix Hall with wings, at the foot of the Koʻolau (front: local +z)
  const g = new THREE.Group(), red = L('#b8342a'), white = L('#ece6da'), roof = L('#3e3b38'), gold = S('#d7b04a', { metalness: 0.8, roughness: 0.35 });
  const hall = (x, z, w, d, h, rH) => {
    g.add(mesh(new THREE.BoxGeometry(w, h, d), white, x, h / 2 + 1.2, z));
    for (let i = 0; i <= Math.round(w / 3); i++) for (const sz of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.35, h, 0.35), red, x - w / 2 + i * w / Math.round(w / 3), h / 2 + 1.2, z + sz * (d / 2 + 0.2)));
    const hip = new THREE.ConeGeometry(0.7071, 1, 4); hip.rotateY(Math.PI / 4); const r = new THREE.Mesh(hip, roof); r.scale.set(w * 1.35, rH, d * 1.5); r.position.set(x, h + 1.2 + rH / 2, z); g.add(r);
  };
  g.add(mesh(new THREE.BoxGeometry(50, 1.2, 14), L('#9b968d'), 0, 0.6, 0));
  g.add(mesh(new THREE.BoxGeometry(56, 0.5, 20), new THREE.MeshStandardMaterial({ color: '#2f5f52', roughness: 0.12, metalness: 0.25 }), 0, 0.25, 19));   // koi pond
  g.add(mesh(new THREE.BoxGeometry(3, 0.6, 12), L('#b8342a'), 0, 0.6, 15));                       // bridge to the hall
  hall(0, 0, 14, 11, 7, 4.2); hall(0, 0, 10, 7, 11.2, 3);
  for (const sx of [-1, 1]) { hall(sx * 15, 1.5, 15, 4, 5, 2.4); hall(sx * 23.5, 4.5, 4, 4, 7, 3); }
  for (const sx of [-1, 1]) g.add(mesh(new THREE.ConeGeometry(0.4, 1.6, 6), gold, sx * 2.6, 17.4, 0));   // phoenixes
  return g;
}
function dukeStatue() {
  // Duke Kahanamoku (Jan Gordon Fisher, 1990): 9 ft of bronze, arms open, his longboard behind him, never without lei;
  // Kūhiō Beach, facing local +z (Kalākaua Avenue)
  const g = new THREE.Group(), bronze = statueMat('bronze', '#7a5634', { metalness: 0.6, roughness: 0.42 }), stone = L('#9c958b');
  g.add(mesh(new THREE.BoxGeometry(3, 1.1, 3), stone, 0, 0.55, 0));
  const board = new THREE.Group(); board.position.set(0, 1.1, -0.5); board.rotation.x = -0.06; g.add(board);
  board.add(mesh(new THREE.BoxGeometry(0.62, 3.05, 0.1), bronze, 0, 1.525, 0));
  const nose = new THREE.CylinderGeometry(0.31, 0.31, 0.1, 18, 1, false, -Math.PI / 2, Math.PI); nose.rotateX(Math.PI / 2); nose.scale(1, 1.5, 1);
  board.add(mesh(nose, bronze, 0, 3.05, 0));
  // a dedication plaque on the base, a surfboard-shaped marker of his achievements, honorary spears all round
  g.add(mesh(new THREE.BoxGeometry(0.7, 0.48, 0.05), bronze, 0, 0.6, 1.52));
  const marker = new THREE.Group(); marker.position.set(2.3, 0, 1.4); marker.rotation.y = -0.5; g.add(marker);
  marker.add(mesh(new THREE.BoxGeometry(0.5, 1.15, 0.08), bronze, 0, 0.62, 0));
  const mn = new THREE.CylinderGeometry(0.25, 0.25, 0.08, 14, 1, false, -Math.PI / 2, Math.PI); mn.rotateX(Math.PI / 2); mn.scale(1, 1.4, 1); marker.add(mesh(mn, bronze, 0, 1.2, 0));
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (0.62 + i * 0.127), sp = new THREE.Group(); sp.position.set(Math.sin(a) * 2.35, 0, Math.cos(a) * 2.35); g.add(sp);
    sp.add(mesh(new THREE.CylinderGeometry(0.025, 0.03, 3.2, 6), bronze, 0, 1.6, 0));
    const tip = new THREE.ConeGeometry(0.06, 0.38, 4); tip.scale(1, 1, 0.35); sp.add(mesh(tip, bronze, 0, 3.39, 0));
  }
  const f = statueFigure('duke', 2.65, [bronze], (r) => r === 3 ? -1 : 0, (b, J, HB, pos) => {
    // his short hair, combed back (the model's own is spiky)
    const hb = HB.skin || HB.all, hr = Math.max(hb.max[0] - hb.min[0], (hb.max[2] - hb.min[2]) * 0.9) * 0.54;
    const cap = new THREE.SphereGeometry(hr, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.6); cap.scale(1.02, 0.78, 1.12); cap.rotateX(-0.3);
    b.add(mesh(cap, bronze, (hb.min[0] + hb.max[0]) / 2, hb.max[1] - hr * 0.62, (hb.min[2] + hb.max[2]) / 2 - 0.012));
    // never without lei: strung blossoms round his neck and over his open arms, and a long open maile
    const surf = bodySurface(pos), N = new THREE.Vector3(...J.Neck), UP = new THREE.Vector3(0, 1, 0), lb = new LeiBuilder();
    const chin = (HB.skin || HB.all).min[1] - 0.01, onChest = (r) => drape(surf, J, r, chin);
    const NECK = [[0.075, 0.085, ['#ffe27a', '#fff3cf'], 0.021], [0.12, 0.095, ['#fbf6ea', '#f1e4c3'], 0.02], [0.165, 0.105, ['#8e44ad', '#b57edc', '#f3e8ff'], 0.019],
      [0.21, 0.112, ['#c1121f', '#e63946'], 0.018], [0.26, 0.12, ['#ff9f1c', '#ffbe3d'], 0.02]];
    if (festival().duke) NECK.push([0.31, 0.125, ['#ff7eb6', '#ffc2d1'], 0.02], [0.36, 0.13, ['#fbf6ea', '#ffe27a'], 0.021]);   // more for his birthday
    NECK.forEach(([drop, w, cols, r], i) => lb.add(neckLeiPath(J, drop, w, 0.004 * i), { r, gap: r * 1.12, cols, seed: 11 + i, settle: onChest(r) }));
    for (const sx of [-1, 1]) lb.add(maileStrand(J, sx, J.Hips[1] + 0.06), { closed: false, r: 0.02, gap: 0.016, cols: ['#2d6a4f', '#40916c'], kind: 'leaf', seed: 7 + sx, settle: onChest(0.016) });
    const ARM = [[0.22, 0.13, ['#ff7eb6', '#ffc2d1']], [0.55, 0.19, ['#ffe27a', '#fbf6ea']], [0.38, 0.16, ['#9b5de5', '#f3e8ff']]];
    for (const k of ['L', 'R']) ARM.forEach(([a, drop, cols], i) => { if (k === 'R' && i === 2) return; lb.add(armLeiPath(J, k, a, drop), { r: 0.019, gap: 0.024, cols, seed: 31 + i + (k === 'L' ? 9 : 0), settle: (p) => surf.settle(p, 0.019) }); });
    b.add(lb.mesh());
  }, () => dukeFigureOld(bronze));
  f.position.y = 1.1; g.add(f);
  return g;
}
function dukeFigureOld(bronze) {
  const f = new THREE.Group();
  for (const sx of [-1, 1]) f.add(mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.5, 8), bronze, sx * 0.22, 0.75, 0));
  f.add(mesh(new THREE.CylinderGeometry(0.4, 0.3, 1.2, 10), bronze, 0, 2.1, 0));
  f.add(mesh(new THREE.SphereGeometry(0.24, 10, 8), bronze, 0, 2.95, 0));
  for (const sx of [-1, 1]) { const a = mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.4, 6), bronze, sx * 0.85, 2.45, 0.15); a.rotation.z = sx * 1.2; f.add(a); }
  return f;
}
function dome(r, h, col = '#eef1f4', slit = true) {
  const g = new THREE.Group(), m = S(col, { roughness: 0.42, metalness: 0.18 });   // white and silver in the sun (as polished metal with little sky to reflect they came out gunmetal grey)
  g.add(mesh(new THREE.CylinderGeometry(r, r, h, 24), m, 0, h / 2, 0));
  g.add(mesh(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), m, 0, h, 0));
  if (slit) g.add(mesh(new THREE.BoxGeometry(r * 0.45, r * 0.9, r * 2.02), L('#30363c'), 0, h + r * 0.55, 0));
  return g;
}
function dish() {   // a Submillimeter Array antenna
  const g = new THREE.Group(), w = L('#eef0f2');
  g.add(mesh(new THREE.CylinderGeometry(0.6, 0.9, 4, 10), w, 0, 2, 0));
  const d = new THREE.Mesh(new THREE.SphereGeometry(3.2, 18, 8, 0, Math.PI * 2, 0, 0.75), new THREE.MeshLambertMaterial({ color: '#f4f5f6', side: THREE.DoubleSide })); d.rotation.x = -0.9; d.position.set(0, 6.2, -0.8); d.scale.y = 0.45; g.add(d);
  return g;
}
// positions from the building footprints in the map data

// ---------- built on their own footprints: Waikīkī's two grand old hotels, the Hawaiʻi Theatre, Bishop Museum ----------
// (outlines from the map data, metres from the centroid; walls carry a painted bay repeated along each side)
const FP = {"rh":{"at":[-157.829152,21.277315],"ring":[35.3,25.5,39.5,29.3,44.0,56.3,60.1,53.6,51.3,1.5,23.6,6.1,22.6,0.5,29.1,-0.6,22.8,-38.4,17.3,-37.5,18.0,-42.6,38.4,-45.1,40.8,-49.6,35.3,-86.0,21.3,-83.8,24.4,-63.1,20.8,-57.9,6.6,-56.1,3.3,-49.7,-0.8,-49.2,-2.7,-50.7,-11.0,-49.5,-11.2,-48.3,-13.7,-48.2,-18.4,-41.9,-19.7,-51.5,-29.9,-50.2,-34.4,-54.6,-37.5,-76.2,-52.4,-74.1,-46.2,-31.2,-18.3,-35.3,-17.5,-29.6,-13.3,-30.2,-11.7,-19.5,-13.9,-19.2,-11.0,1.4,-9.0,1.2,-7.9,8.6,-4.7,8.2,-2.9,21.1,-10.7,22.3,-11.2,19.3,-44.0,24.1,-58.0,16.8,-63.4,27.4,-48.1,35.4,-44.5,60.1,-37.7,59.1,-35.9,71.3,-6.3,67.0,-7.0,61.9,0.6,51.5,-1.4,40.5,18.2,36.9,21.2,27.7],"front":28},"moana":{"at":[-157.826902,21.276631],"ring":[-12.7,-56.2,-71.8,6.3,-69.0,7.9,-60.1,16.4,-48.5,20.2,-49.0,17.6,-44.1,12.9,-23.7,11.6,-16.5,4.5,-10.0,11.2,-2.7,4.0,3.8,4.2,6.7,1.3,31.0,25.7,29.4,29.1,30.5,32.3,12.8,50.5,16.1,53.5,15.0,54.6,25.5,64.8,71.0,18.0,61.3,8.6,52.7,17.4,37.9,0.4,45.0,-6.9,37.2,-14.2,29.7,-7.0,17.4,-17.5,25.0,-25.3,16.7,-33.5,6.8,-23.3,-1.6,-31.5,5.4,-38.7],"front":0},"theatre":{"at":[-157.861267,21.311017],"ring":[-13.1,15.0,-5.4,28.5,26.8,8.4,3.5,-28.0,-26.9,-9.0,-21.6,-0.4,-20.2,-1.2,-11.4,14.0],"front":1},"hall":{"at":[-157.870939,21.333222],"ring":[27.0,9.7,17.6,-21.5,-28.0,-7.6,-24.2,4.6,-20.6,3.4,-18.3,11.0,-22.2,12.3,-19.2,21.9,0.0,16.1,-1.0,12.6,7.9,9.9,9.4,15.1],"front":null}};
FP.pb = {"at":[-157.84784,21.31391],"ring":[-12.6,26.3,-9.6,22.3,-13.5,19.1,-15.3,2.5,-11.8,-2.1,-10.0,-0.7,-3.8,-8.6,-5.5,-9.9,-3.3,-12.6,14.5,-14.0,17.7,-11.4,20.8,-15.2,16.3,-18.8,16.0,-23.1,7.6,-22.5,7.2,-18.3,-6.3,-16.6,-9.2,-12.8,-8.0,-11.8,-13.9,-4.5,-16.0,-4.1,-20.3,0.6,-19.3,15.4,-24.7,15.8,-24.1,23.6,-16.7,23.1],"courts":[[49.3,68.6,43.3,76.4,46.6,78.9,52.6,71.2],[80.9,28.7,74.9,36.3,78.6,39.3,84.6,31.7],[68.9,22.1,62.9,29.9,69.0,34.6,75.0,26.8],[56.3,15.3,50.3,23.1,56.4,27.8,62.4,20.0],[25.2,-12.9,21.9,-8.4,25.1,-6.1,28.3,-10.6],[45.1,8.0,39.1,15.8,45.2,20.5,51.2,12.7],[34.1,-0.8,28.2,7.0,34.3,11.7,40.3,3.9],[-4.8,25.3,-8.1,29.8,-4.9,32.1,-1.7,27.6],[11.3,26.7,5.3,34.5,11.4,39.2,17.4,31.4],[30.6,46.9,24.7,54.7,30.8,59.3,36.8,51.6],[40.1,57.4,34.1,65.2,40.2,69.9,46.2,62.1],[21.9,37.0,15.9,44.8,22.0,49.5,28.0,41.7]]};   // Punchbowl: the memorial's chapel and its Courts of the Missing (footprints, game metres from 'at')
function fpGroup(key, h, wall, bw, roof, opt = {}) { return ringGroup(FP[key].ring, h, wall, bw, roof, opt); }
function ringGroup(r, h, wall, bw, roof, opt = {}) {
  const n = r.length / 2, P = [], U = [], Nn = [], g = new THREE.Group();
  const inside = (x, z) => { let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { const zi = r[i * 2 + 1], zj = r[j * 2 + 1]; if ((zi > z) !== (zj > z) && x < r[j * 2] + (r[i * 2] - r[j * 2]) * (z - zj) / (zi - zj)) c = !c; } return c; };
  for (let i = 0; i < n; i++) {
    const ax = r[i * 2], az = r[i * 2 + 1], bx = r[((i + 1) % n) * 2], bz = r[((i + 1) % n) * 2 + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.3) continue;
    let nx = (bz - az) / L, nz = -(bx - ax) / L; if (inside((ax + bx) / 2 + nx * 0.4, (az + bz) / 2 + nz * 0.4)) { nx = -nx; nz = -nz; }
    const u1 = Math.max(1, Math.round(L / bw)), y0 = opt.y0 || 0;
    // two triangles facing out (nx, nz)
    const A = [ax, y0, az], B = [bx, y0, bz], C = [bx, h, bz], Dd = [ax, h, az], ua = [0, 0], ub = [u1, 0], uc = [u1, 1], ud = [0, 1];
    const out = -(bz - az) * nx + (bx - ax) * nz;   // (B−A)×(C−A) runs along (−dz, dx) on the ground plan
    const tri = out > 0 ? [[A, ua], [B, ub], [C, uc], [A, ua], [C, uc], [Dd, ud]] : [[A, ua], [C, uc], [B, ub], [A, ua], [Dd, ud], [C, uc]];
    for (const [p, u] of tri) { P.push(...p); U.push(...u); Nn.push(nx, 0, nz); }
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); wg.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
  g.add(new THREE.Mesh(wg, wall));
  const cont = []; for (let i = 0; i < n; i++) cont.push(new THREE.Vector2(r[i * 2], r[i * 2 + 1]));
  const faces = THREE.ShapeUtils.triangulateShape(cont, []), RP = [], RI = [];
  for (const v of cont) RP.push(v.x, h, v.y);
  for (const f of faces) RI.push(f[0], f[2], f[1]);
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(RP, 3)); rg.setIndex(RI); rg.computeVertexNormals();
  const nr = rg.attributes.normal; for (let i = 0; i < nr.count; i++) if (nr.getY(i) < 0) { rg.setIndex(RI.map((v, k) => RI[k - (k % 3) + [0, 2, 1][k % 3]])); rg.computeVertexNormals(); break; }
  g.add(new THREE.Mesh(rg, roof));
  if (opt.cap) for (let i = 0; i < n; i++) {   // a parapet cap round the roof edge
    const ax = r[i * 2], az = r[i * 2 + 1], bx = r[((i + 1) % n) * 2], bz = r[((i + 1) % n) * 2 + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.3) continue;
    g.add(mesh(new THREE.BoxGeometry(L + 0.5, opt.capH || 0.7, 0.5), opt.cap, (ax + bx) / 2, h + (opt.capH || 0.7) / 2 - 0.1, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax)));
  }
  return g;
}
// the front edge's midpoint, direction along it and outward normal
function fpEdge(key, i) {
  const r = FP[key].ring, n = r.length / 2, ax = r[i * 2], az = r[i * 2 + 1], bx = r[((i + 1) % n) * 2], bz = r[((i + 1) % n) * 2 + 1], L = Math.hypot(bx - ax, bz - az);
  let nx = (bz - az) / L, nz = -(bx - ax) / L; if (nx * (ax + bx) / 2 + nz * (az + bz) / 2 < 0) { nx = -nx; nz = -nz; }
  return { x: (ax + bx) / 2, z: (az + bz) / 2, ux: (bx - ax) / L, uz: (bz - az) / L, nx, nz, L, ry: Math.atan2(nx, nz) };
}
function royalHawaiian() {
  // the Pink Palace of the Pacific (1927): Spanish-Moorish, coral-pink stucco, arcades at the foot, small iron
  // balconies above, a cornice of tile; a domed tower over the middle of the main wing
  const pink = facade('rh', 96, 384, (c, W, H) => {
    const sy = H / 19.5; c.fillStyle = '#ef9fae'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#e48c9c'; band(c, 4.4, 4.9, sy, H, W); band(c, 18.6, 19.5, sy, H, W);
    c.fillStyle = '#5a3d3f'; arch(c, W / 2, 0.4, 3.9, 2.4, sy, H);                                   // the arcade
    for (let f = 0; f < 4; f++) { const y = 5.6 + f * 3.15; c.fillStyle = '#3d4b55'; c.fillRect(W / 2 - 10, H - (y + 2.0) * sy, 20, 2.0 * sy); c.fillStyle = '#f7e6e8'; c.fillRect(W / 2 - 13, H - y * sy, 26, 0.18 * sy); }
    c.fillStyle = '#3d4b55'; arch(c, W / 2, 17.7 - 2.2, 18.1, 1.2, sy, H);
  });
  const g = fpGroup('rh', 19.5, pink, 3.6, L('#d98f86'), { cap: L('#c46e5c'), capH: 0.6 });
  // the tower and its dome, over the centre of the main wing
  const tw = facade('rh-tower', 128, 256, (c, W, H) => { const sy = H / 9; c.fillStyle = '#f2a8b6'; c.fillRect(0, 0, W, H); c.fillStyle = '#5a3d3f'; for (const dx of [-30, 0, 30]) arch(c, W / 2 + dx, 2.5, 7.2, 1.3, sy, H); c.fillStyle = '#c46e5c'; band(c, 8.3, 9, sy, H, W); });
  g.add(bayBox(11, 9, 11, tw, 11, L('#d98f86'), 0, 19.5 + 4.5, 0));
  const drum = new THREE.CylinderGeometry(4.6, 4.6, 2.2, 8); g.add(mesh(drum, L('#f2a8b6'), 0, 19.5 + 9 + 1.1, 0));
  const dome = new THREE.SphereGeometry(4.8, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2); g.add(mesh(dome, L('#c9745f'), 0, 19.5 + 10.2, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.5, 0.9, 2.2, 8), L('#f2a8b6'), 0, 19.5 + 10.2 + 4.8 + 1.0, 0));   // the lantern
  return g;
}
function moanaSurfrider() {
  // the Moana (1901), Waikīkī's first hotel: white Colonial Revival, tall sash windows, lanai rails on every floor
  // on the ocean side; the porte-cochère's columns on Kalākaua
  const white = facade('moana', 96, 384, (c, W, H) => {
    const sy = H / 18; c.fillStyle = '#f4f1e8'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#e3ddd0'; band(c, 0, 0.8, sy, H, W); band(c, 17.2, 18, sy, H, W);
    for (let f = 0; f < 5; f++) { const y = 1.4 + f * 3.2; c.fillStyle = '#4a5560'; c.fillRect(W / 2 - 11, H - (y + 2.3) * sy, 22, 2.3 * sy); c.fillStyle = '#ffffff'; c.fillRect(W / 2 - 1, H - (y + 2.3) * sy, 2, 2.3 * sy);
      if (f) { c.fillStyle = '#d8d2c4'; c.fillRect(0, H - (y + 0.05) * sy, W, 0.12 * sy); for (let k = 0; k < W; k += 6) c.fillRect(k, H - (y + 0.95) * sy, 1.5, 0.95 * sy); c.fillRect(0, H - (y + 1.0) * sy, W, 0.1 * sy); } }
  });
  const g = fpGroup('moana', 18, white, 3.4, L('#9aa3a6'), { cap: L('#eae6dc'), capH: 0.9 });
  // the porte-cochère: a pedimented portico on four columns over the drive (on the side facing the street, north-east)
  const r = FP.moana.ring, n = r.length / 2; let best = null;
  for (let i = 0; i < n; i++) { const e = fpEdge('moana', i); if (e.L < 12) continue; const s = e.nx * 0.707 - e.nz * 0.707; if (!best || s > best.s) best = { ...e, s }; }
  if (best) {
    const e = best, px = e.x + e.nx * 5, pz = e.z + e.nz * 5;
    for (const k of [-1.5, -0.5, 0.5, 1.5]) g.add(mesh(new THREE.CylinderGeometry(0.42, 0.48, 7.2, 12), L('#fbfaf5'), px + e.ux * k * 3.4, 3.6, pz + e.uz * k * 3.4));
    g.add(mesh(new THREE.BoxGeometry(15, 1.0, 10.5), L('#f4f1e8'), px - e.nx * 0.2, 7.7, pz - e.nz * 0.2, e.ry + Math.PI / 2));
    const ped = new THREE.CylinderGeometry(0.01, 7.8, 2.4, 3, 1); ped.rotateZ(Math.PI / 2); ped.rotateY(Math.PI / 2); ped.scale(1, 1, 0.12);
    g.add(mesh(ped, L('#f7f4ec'), px + e.nx * 5.0, 9.3, pz + e.nz * 5.0, e.ry));
  }
  return g;
}
function hawaiiTheatre() {
  // the Hawaiʻi Theatre (1922): neoclassical, Corinthian columns over the marquee, the tall blade sign at the corner
  const cream = facade('theatre', 128, 384, (c, W, H) => {
    const sy = H / 20; c.fillStyle = '#e8dcc3'; c.fillRect(0, 0, W, H); c.fillStyle = '#d6c7a8'; band(c, 0, 4, sy, H, W); band(c, 18.6, 20, sy, H, W);
    c.fillStyle = '#efe6d3'; for (const dx of [-40, -14, 14, 40]) c.fillRect(W / 2 + dx - 4, H - 17.5 * sy, 8, 11.5 * sy);   // columns
    c.fillStyle = '#4a4440'; for (const dx of [-27, 0, 27]) c.fillRect(W / 2 + dx - 7, H - 15 * sy, 14, 7 * sy);
  });
  const g = fpGroup('theatre', 20, cream, 12, L('#8d8880'), { cap: L('#d6c7a8') });
  const e = fpEdge('theatre', FP.theatre.front);
  const mq = mesh(new THREE.BoxGeometry(e.L * 0.55, 1.1, 3.2), L('#3a2f2a'), e.x + e.nx * 1.8, 4.6, e.z + e.nz * 1.8, e.ry + Math.PI / 2); g.add(mq);   // the marquee
  const sign = facade('theatre-sign', 64, 512, (c, W, H) => {
    c.fillStyle = '#a3192b'; c.fillRect(0, 0, W, H); c.fillStyle = '#f6c945'; c.font = 'bold 50px sans-serif'; c.textAlign = 'center';
    'HAWAII'.split('').forEach((ch, i) => c.fillText(ch, W / 2, 70 + i * 74));
    c.strokeStyle = '#f6c945'; c.lineWidth = 5; c.strokeRect(4, 4, W - 8, H - 8);
  });
  const sx = e.x + e.ux * e.L * 0.38 + e.nx * 1.4, sz = e.z + e.uz * e.L * 0.38 + e.nz * 1.4;
  g.add(mesh(new THREE.BoxGeometry(0.5, 12, 1.6), [sign, sign, L('#a3192b'), L('#a3192b'), sign, sign], sx, 12.5, sz, e.ry));
  return g;
}
function hawaiianHall() {
  // Bishop Museum's Hawaiian Hall (1903): Richardsonian Romanesque in dark blue basalt quarried on site, arched
  // windows in three storeys, a red tile roof
  const rock = facade('bishop', 64, 256, (c, W, H) => {
    const sy = H / 15; c.fillStyle = '#3e4247'; c.fillRect(0, 0, W, H);
    let s = 3; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; c.fillStyle = '#4a4e54'; for (let k = 0; k < 60; k++) c.fillRect(rnd() * W, rnd() * H, 6 + rnd() * 8, 4 + rnd() * 4);
    c.fillStyle = '#7b6f62'; band(c, 4.6, 5.0, sy, H, W); band(c, 9.4, 9.8, sy, H, W);
    c.fillStyle = '#1c1f22'; arch(c, W / 2, 1.2, 4.0, 1.6, sy, H); arch(c, W / 2, 5.8, 8.8, 1.4, sy, H); arch(c, W / 2, 10.6, 13.6, 1.4, sy, H);
  });
  const g = fpGroup('hall', 14.5, rock, 3.2, L('#9b4b3b'), { cap: L('#7b6f62'), capH: 0.6 });
  // the hip roof, over the hall's long rectangle (red clay tile)
  const r = FP.hall.ring; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); }
  const hip = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1); hip.rotateY(Math.PI / 4); hip.scale(x1 - x0 + 2, 7, z1 - z0 + 2);
  g.add(mesh(hip, L('#9b4b3b'), (x0 + x1) / 2, 14.5 + 3.5, (z0 + z1) / 2));
  return g;
}
function punchbowl(ctx) {
  // The Honolulu Memorial (1966) at the head of Punchbowl's central mall: a grand stair climbs between the Courts of the
  // Missing, white marble walls of names, to Columbia — 30 ft of stone on a ship's prow — with the chapel and its map
  // galleries behind her. (The stair follows the crater floor: ctx.h gives the ground under any point.)
  const gh = ctx && ctx.h ? ctx.h : () => 0, g = new THREE.Group(), pb = FP.pb, ax = 0.765, az = 0.645, bx = -az, bz = ax;
  const at = (t, b) => [ax * t + bx * b, az * t + bz * b];
  const stone = L('#e4e1da'), stoneD = L('#cdc9c0'), statue = L('#d9d4ca');
  const wall = facade('pb-chapel', 64, 256, (c, W, H) => { const sy = H / 12; c.fillStyle = '#e8e5de'; c.fillRect(0, 0, W, H); c.fillStyle = '#d3cfc6'; band(c, 0, 0.6, sy, H, W); band(c, 11.2, 12, sy, H, W); for (let y = 1.8; y < 11; y += 1.2) c.fillRect(0, H - y * sy, W, 1); c.fillRect(W / 2 - 1, 0, 2, H); });
  g.add(ringGroup(pb.ring, 12, wall, 6, stoneD, { cap: stone, capH: 0.8, y0: -4 }));
  let tf = -1e9; for (let i = 0; i < pb.ring.length; i += 2) tf = Math.max(tf, pb.ring[i] * ax + pb.ring[i + 1] * az);
  // the chapel's tall front, behind Columbia, its face carved with lines of inscription
  const front = facade('pb-front', 128, 256, (c, W, H) => { c.fillStyle = '#efece6'; c.fillRect(0, 0, W, H); c.fillStyle = '#d8d4cb'; c.fillRect(0, 0, W, 10); c.fillStyle = '#a9a49a'; for (let k = 0; k < 4; k++) c.fillRect(18, 150 + k * 12, W - 36, 3); c.fillStyle = '#c9c4ba'; c.fillRect(W / 2 - 16, 26, 32, 104); });
  { const [x, z] = at(tf - 1.2, 0), f = mesh(new THREE.BoxGeometry(17, 21, 2.4), [stone, stone, stone, stone, front, front], x, 8.5, z, Math.atan2(ax, az)); g.add(f); }
  // the Courts of the Missing
  const court = facade('pb-court', 64, 128, (c, W, H) => { c.fillStyle = '#eeece7'; c.fillRect(0, 0, W, H); c.fillStyle = '#d2cec6'; for (let y = 22; y < H - 12; y += 3) c.fillRect(7, y, W - 14, 0.8); c.fillStyle = '#e2dfd8'; for (let x = 7; x < W - 7; x += 14) c.fillRect(x, 20, 1, H - 32); c.fillStyle = '#dad6cf'; c.fillRect(0, 0, W, 9); });
  for (const r of pb.courts) {
    let cx = 0, cz = 0; const n = r.length / 2; for (let i = 0; i < r.length; i += 2) { cx += r[i] / n; cz += r[i + 1] / n; }
    let ar = 0; for (let i = 0, j = n - 1; i < n; j = i++) ar += r[j * 2] * r[i * 2 + 1] - r[i * 2] * r[j * 2 + 1];
    const y = gh(cx, cz), hh = Math.abs(ar) / 2 > 40 ? 4.2 : 3.0, cg = ringGroup(r.map((v, i) => v - (i & 1 ? cz : cx)), hh + 2, court, 2.5, stone, { cap: stoneD, capH: 0.35, y0: 0 });
    cg.position.set(cx, y - 2, cz); g.add(cg);
  }
  // the grand stair, two-metre flights down the slope between the courts
  const steps = [], T0 = tf + 7, T1 = 90;
  for (let t = T0; t < T1; t += 2) { let top = -1e9; for (const b of [-10, 0, 10]) { const [x, z] = at(t + 1, b); top = Math.max(top, gh(x, z)); } steps.push([t + 1, top + 0.14]); }
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), stone, steps.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(ax, az)), S = new THREE.Vector3(), V = new THREE.Vector3();
  steps.forEach(([t, top], i) => { const [x, z] = at(t, 0); M.compose(V.set(x, top - 1.6, z), Q, S.set(22, 3.2, 2.06)); im.setMatrixAt(i, M); });
  im.receiveShadow = true; g.add(im);
  // Columbia on her prow, at the head of the stair, looking down the mall
  const sg = new THREE.Group(), [px, pz] = at(tf + 3.6, 0); sg.position.set(px, gh(px, pz) - 0.3, pz); sg.rotation.y = Math.atan2(ax, az); g.add(sg);
  const sh = new THREE.Shape([new THREE.Vector2(-2.3, -3), new THREE.Vector2(2.3, -3), new THREE.Vector2(2.3, 1.2), new THREE.Vector2(0, 4.6), new THREE.Vector2(-2.3, 1.2)]);
  const prow = new THREE.ExtrudeGeometry(sh, { depth: 4.6, bevelEnabled: false }); prow.rotateX(Math.PI / 2); prow.translate(0, 4.6, 0); sg.add(new THREE.Mesh(prow, stoneD));
  const d = 4.6, prof = [[1.5, 0], [1.42, 0.8], [1.2, 2.6], [0.98, 4.2], [0.8, 5.3], [0.84, 6.0], [0.9, 6.6], [0.82, 7.1], [0.5, 7.35], [0.26, 7.5], [0.24, 7.7]].map(([r, y]) => new THREE.Vector2(r, y));
  sg.add(mesh(new THREE.LatheGeometry(prof, 18), statue, 0, d, 0));                                                // robed, from the deck to the neck
  sg.add(mesh(new THREE.SphereGeometry(0.5, 14, 10), statue, 0, d + 8.05, 0.05));                                // head
  { const arm = mesh(new THREE.CylinderGeometry(0.2, 0.24, 2.6, 8), statue, 0.95, d + 6.1, 0.35); arm.rotation.set(0.35, 0, 0.18); sg.add(arm); }   // her right arm, the laurel in hand
  { const br = mesh(new THREE.ConeGeometry(0.45, 2.4, 8), statue, 1.1, d + 4.6, 1.1); br.rotation.set(1.1, 0, 0); sg.add(br); }
  return g;
}
// ground under a landmark that nothing grows through: its 'bare' strips [x0, z0, x1, z1, half width] from 'at'
let BARE = null;
export function landmarkBare(x, z) {
  if (!BARE) { BARE = []; for (const l of LIST) if (l.bare) { const [cx, cz] = lonLatToWorld(...l.at); for (const s of l.bare) { const a = [cx + s[0], cz + s[1], cx + s[2], cz + s[3], s[4]]; a.push(Math.min(a[0], a[2]) - a[4], Math.max(a[0], a[2]) + a[4], Math.min(a[1], a[3]) - a[4], Math.max(a[1], a[3]) + a[4]); BARE.push(a); } } }
  for (const b of BARE) {
    if (x < b[5] || x > b[6] || z < b[7] || z > b[8]) continue;
    const dx = b[2] - b[0], dz = b[3] - b[1], t = Math.max(0, Math.min(1, ((x - b[0]) * dx + (z - b[1]) * dz) / (dx * dx + dz * dz)));
    if (Math.hypot(x - b[0] - dx * t, z - b[1] - dz * t) < b[4]) return true;
  }
  return false;
}
// Haleʻiwa's "Rainbow Bridge": the 1921 Anahulu Stream Bridge on the old road into town, two concrete rainbow arches
// (Marsh arches) on each side of the deck, rising over it with hangers down to the rails, a pier in the river between the
// two spans, all of it painted white (the 2022 NAIP aerial shows both arch ribs and the pier). Built on the bridge deck the
// road data already has, along its line (local z).
function rainbowBridge(ctx) {
  const g = new THREE.Group(), W = L('#f2f0ea'), C = L('#cfcabd'), hw = ctx.hw || 4.2, span = 24, rise = 4.3, rib = 0.55;
  for (const sz of [-1, 1]) {                                // two spans, either side of the pier
    const c0 = sz * span / 2;
    for (const sx of [-1, 1]) {                              // an arch over each edge of the deck
      const x = sx * (hw + 0.3), N = 16;
      for (let i = 0; i < N; i++) {
        const t0 = i / N, t1 = (i + 1) / N, z0 = c0 - span / 2 + t0 * span, z1 = c0 - span / 2 + t1 * span, y0 = rise * Math.sin(Math.PI * t0), y1 = rise * Math.sin(Math.PI * t1);
        const len = Math.hypot(z1 - z0, y1 - y0), m = mesh(new THREE.BoxGeometry(rib, rib * 1.25, len + 0.05), W, x, (y0 + y1) / 2 + 0.6, (z0 + z1) / 2);
        m.rotation.x = -Math.atan2(y1 - y0, z1 - z0); g.add(m);
      }
      for (let k = 1; k < 10; k++) { const t = k / 10, z = c0 - span / 2 + t * span, y = rise * Math.sin(Math.PI * t); g.add(mesh(new THREE.BoxGeometry(0.16, y, 0.16), W, x, 0.6 + y / 2, z)); }   // hangers
      g.add(mesh(new THREE.BoxGeometry(0.3, 0.9, span), C, x, 0.45, c0));     // the rail along the deck edge
    }
  }
  g.add(mesh(new THREE.BoxGeometry(hw * 2 + 1.6, 6, 1.6), C, 0, -3, 0));    // the pier mid-river
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.8, 1.6, 0.8), W, sx * (hw + 0.3), 0.8, sz * span));   // end posts
  return g;
}
export const LANDMARK_SPOTS = [];
const LIST = [
  { name: 'Aloha Tower', at: [-157.86601, 21.30706], make: alohaTower, r: 9000, clear: 12 },
  { name: 'Rainbow Bridge (Haleʻiwa)', at: [-158.1033865, 21.5936], make: rainbowBridge, r: 2500, ry: 167, deck: true, clear: 0 },
  { name: 'Diamond Head Lighthouse', at: [-157.8095, 21.25571], make: () => lighthouse(14, false, '#9e2b25'), r: 6000, clear: 8 },
  { name: 'Makapuʻu Point Lighthouse', at: [-157.64976, 21.3099], make: () => lighthouse(11, true, '#b03a2e'), r: 6000, clear: 8 },
  { name: 'Kilauea Point Lighthouse', at: [-159.402, 22.2317], make: () => lighthouse(13, true, '#b03a2e'), r: 6000, clear: 8 },
  { name: 'Molokaʻi Light', at: [-156.9697, 21.2095], make: () => { const o = lighthouse(40, true, '#b03a2e'); o.scale.set(1.6, 1, 1.6); return o; }, r: 9000, clear: 8 },   // 138 ft, Hawaiʻi's tallest
  { name: 'USS Arizona Memorial', at: [-157.95001, 21.36488], make: arizona, r: 8000, water: true, ry: -45, clear: 40 },
  { name: 'Battleship Missouri', at: [-157.953409, 21.362106], make: missouri, r: 9000, water: true, ry: 128, clear: 40 },
  { name: 'Ford Island Control Tower', at: [-157.961479, 21.360591], make: fordIslandTower, r: 9000, clear: 8 },
  // Honolulu civic centre (positions and headings from the building footprints; the statue faces the palace across King Street)
  { name: 'ʻIolani Palace', at: [-157.858765, 21.306815], make: iolaniPalace, r: 5000, ry: -49.3, clear: 18 },
  { name: 'King Kamehameha Statue', at: [-157.85961, 21.305962], make: () => kamehamehaStatue(true), r: 3000, ry: 137.4, clear: 4 },
  { name: 'Kawaiahaʻo Church', at: [-157.857816, 21.304346], make: kawaiahaoChurch, r: 5000, ry: -131.8, clear: 16 },
  { name: 'Hawaiʻi State Capitol', at: [-157.857301, 21.307343], make: stateCapitol, r: 6000, ry: -51.7, clear: 40 },
  { name: 'Duke Kahanamoku Statue', at: [-157.825304, 21.275537], make: dukeStatue, r: 2500, face: 'road', clear: 3 },
  { name: 'Aliʻiolani Hale', at: [-157.860148, 21.305413], make: aliiolaniHale, r: 5000, ry: 124.5, clear: 20 },
  { name: 'Rainbow Tower', at: [-157.838285, 21.282142], make: rainbowTower, r: 12000, ry: 27.3, clear: 30 },
  { name: 'Byodo-In Temple', at: [-157.832258, 21.430702], make: byodoIn, r: 6000, ry: 141.7, clear: 22 },
  { name: 'Royal Hawaiian Hotel', at: FP.rh.at, make: royalHawaiian, r: 7000, clear: 14 },
  { name: 'Moana Surfrider', at: FP.moana.at, make: moanaSurfrider, r: 7000, clear: 14 },
  { name: 'Hawaiʻi Theatre', at: FP.theatre.at, make: hawaiiTheatre, r: 3500, clear: 10 },
  { name: 'Bishop Museum', at: FP.hall.at, make: hawaiianHall, r: 4500, clear: 10 },
  { name: 'Honolulu Memorial (Punchbowl)', at: FP.pb.at, make: punchbowl, r: 5000, clear: 95, bare: [[-19, -16, 69, 58, 24]] },
  // Hawaiʻi Island
  { name: 'Huliheʻe Palace', at: [-155.994378, 19.639344], make: huliheePalace, r: 5000, ry: -61, clear: 12 },
  { name: 'Mokuʻaikaua Church', at: [-155.993713, 19.639615], make: mokuaikaua, r: 6000, ry: -147.4, clear: 14 },
  { name: 'Captain Cook Monument', at: [-155.933241, 19.481279], make: cookMonument, r: 6000, clear: 4 },
  { name: 'Hale o Keawe', at: [-155.912091, 19.421626], make: haleOKeawe, r: 5000, ry: -165.9, clear: 6 },
  { name: 'Kamehameha Statue (Kapaʻau)', at: [-155.798374, 20.230081], make: () => kamehamehaStatue(false), r: 3000, face: 'road', clear: 4 },
  { name: 'Kamehameha Statue (Hilo)', at: [-155.07688, 19.72081], make: () => kamehamehaStatue(true, 4.0), r: 3000, face: 'road', clear: 4 },
  // Haleakalā
  { name: 'Inouye Solar Telescope', at: [-156.256251, 20.706774], make: inouyeTelescope, r: 30000, ry: 2.6, clear: 16 },
  { name: 'Keck I', at: [-155.47471, 19.82603], make: () => dome(15.5, 14), r: 30000, clear: 20 }, { name: 'Keck II', at: [-155.47421, 19.82664], make: () => dome(15.5, 14), r: 30000, clear: 20 },
  { name: 'Subaru', at: [-155.47598, 19.82564], make: () => dome(14, 30, '#d9dde2', false), r: 30000, clear: 22 },
  { name: 'IRTF', at: [-155.47196, 19.8263], make: () => dome(9, 9), r: 30000, clear: 16 }, { name: 'CFHT', at: [-155.46883, 19.82533], make: () => dome(14, 13), r: 30000, clear: 18 },
  { name: 'Gemini North', at: [-155.46900, 19.82390], make: () => dome(18, 15, '#c9ced4'), r: 30000, clear: 22 }, { name: 'UH 2.2 m', at: [-155.46941, 19.82307], make: () => dome(8, 9), r: 30000, clear: 14 },
  { name: 'UKIRT', at: [-155.47028, 19.82254], make: () => dome(9, 10), r: 30000, clear: 14 }, { name: 'JCMT', at: [-155.47698, 19.82289], make: () => dome(10, 18, '#e6e2d8', false), r: 30000, clear: 18 },
  ...[[-155.47883, 19.82329], [-155.47928, 19.82429], [-155.47817, 19.82406], [-155.47809, 19.82389], [-155.47773, 19.82408], [-155.47753, 19.82423], [-155.4778, 19.82419], [-155.47775, 19.8244]].map((at, i) => ({ name: 'SMA ' + (i + 1), at, make: dish, r: 20000, clear: 6, ry: 30 + i * 11 })),
];
export const LANDMARK_LIST = LIST;   // (also read by the model viewer)
for (const l of LIST) LANDMARK_SPOTS.push({ at: l.at, r: l.clear || 10 });   // buildings.js leaves these footprints to the landmark models

export class Landmarks {
  constructor(world) { this.w = world; this.group = new THREE.Group(); this.group.name = 'landmarks'; this.t = 0; this.items = null; }
  update(dt, focus) {
    this.lt = (this.lt || 0) + dt;
    if (this.items) { const W = this.w, n = W.sky.night || 0; for (const it of this.items) if (it.o && it.o.userData.navLights) updateNavLights(it.o, n, this.lt, W.camera.position); }
    this.t -= dt; if (this.t > 0) return; this.t = 2;
    const W = this.w, H = W.heights;
    if (!this.items) this.items = LIST.map(l => { const [x, z] = lonLatToWorld(...l.at); return { ...l, x, z, o: null }; });
    for (const it of this.items) {
      const d = Math.hypot(it.x - focus.x, it.z - focus.z), k = W.regionAt(it.x, it.z, 3000);
      if (!it.o && d < it.r && k && W.regions[k]) {
        let y = it.water ? 0 : Math.max(0, H.h(it.x, it.z)), hw = null;
        if (it.deck) { const net = W.nets[k], b = net && net.structs ? net.structs.at(it.x, it.z, null, null) : null; if (!b) continue; y = b.h; hw = b.hw; }   // on the road's own bridge deck (waits for it)
        it.o = shadowize(it.make({ h: (dx, dz) => Math.max(0, H.h(it.x + dx, it.z + dz)) - y, hw }));
        it.o.position.set(it.x, y, it.z); if (it.ry) it.o.rotation.y = it.ry * Math.PI / 180;
        if (it.face === 'road') { const net = W.nets[k], q = {}; if (net && net.nearest(it.x, it.z, 120, 6, q, true) >= 0) it.o.rotation.y = Math.atan2(q.x - it.x, q.z - it.z); }   // statues look at the street
        this.group.add(it.o);
      } else if (it.o && d > it.r * 1.2) { this.group.remove(it.o); disposeDeep(it.o); it.o = null; }
    }
  }
}
