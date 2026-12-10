// Town street furniture, planted per z16 terrain node where buildings are dense: lamp posts along the curb
// (warm heads and a soft halo after dark) and coconut palms along the coastal boulevards.
import * as THREE from 'three';
import { RW } from './roads.js';
import { footprintTester } from './buildings.js';
import { CAR_COLORS } from '../vehicles/models.js';
import { carGeo, carMaterial } from '../vehicles/cars.js';
import { ENV } from './env.js';
import { V, tube, ell } from '../vehicles/sculpt.js';

// sidewalk bench: slatted wood seat and back on cast-iron ends with armrests, seat facing local +z;
// a green litter drum with a rim and lid beside it
export function benchGeo() {
  const wood = [0.27, 0.16, 0.085], wood2 = [0.22, 0.13, 0.07], iron = [0.045, 0.05, 0.055], bin = [0.07, 0.17, 0.11], rim = [0.04, 0.09, 0.06], parts = [];
  const box = (w, h, d, x, y, z, c, rx = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); g.translate(x, y, z); parts.push([g, c]); };
  for (let k = 0; k < 4; k++) box(1.8, 0.035, 0.095, 0, 0.45, -0.165 + k * 0.115, k & 1 ? wood2 : wood);          // seat slats, gaps between
  for (let k = 0; k < 3; k++) box(1.8, 0.085, 0.03, 0, 0.6 + k * 0.105, -0.215 - k * 0.018, k & 1 ? wood2 : wood, -0.17);   // back slats, leaning back
  for (const x of [-0.8, 0, 0.8]) {
    const end = x !== 0;
    box(0.05, 0.43, 0.05, x, 0.215, 0.17, iron); box(0.05, 0.43, 0.05, x, 0.215, -0.2, iron);                    // front and back legs
    box(0.05, 0.04, 0.42, x, 0.42, -0.01, iron);                                                                    // seat rail
    box(0.05, 0.42, 0.04, x, 0.66, -0.24, iron, -0.17);                                                             // back upright
    if (end) { box(0.06, 0.035, 0.42, x, 0.66, 0.0, iron); box(0.045, 0.2, 0.045, x, 0.55, 0.17, iron); }          // armrest on its post
  }
  const can = new THREE.CylinderGeometry(0.26, 0.23, 0.86, 12, 1, true); can.translate(1.45, 0.43, -0.02); parts.push([can, bin]);
  const ring = new THREE.CylinderGeometry(0.275, 0.275, 0.06, 12); ring.translate(1.45, 0.87, -0.02); parts.push([ring, rim]);
  const lid = new THREE.CylinderGeometry(0.16, 0.25, 0.09, 12); lid.translate(1.45, 0.94, -0.02); parts.push([lid, rim]);
  const foot = new THREE.CylinderGeometry(0.24, 0.24, 0.04, 12); foot.translate(1.45, 0.02, -0.02); parts.push([foot, rim]);
  const P = [], N = [], C = [];
  for (const [g0, c] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) C.push(...c);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  out.computeBoundingSphere(); return out;
}

function poleGeo() {
  // tapered octagonal mast, a mast arm that rises and curves out over the street, and a cobra-head luminaire
  // whose lens (flagged 'head') glows after dark
  const parts = [];
  const pole = new THREE.CylinderGeometry(0.07, 0.125, 8.0, 6, 1, true); pole.translate(0, 4.0, 0); parts.push([pole, 0]);
  const base = new THREE.CylinderGeometry(0.19, 0.24, 0.55, 6, 1, true); base.translate(0, 0.27, 0); parts.push([base, 0]);
  const cap = new THREE.SphereGeometry(0.075, 6, 2, 0, Math.PI * 2, 0, Math.PI / 2); cap.translate(0, 8.0, 0); parts.push([cap, 0]);
  const arm = tube([V(0, 7.45, 0), V(0.12, 7.85, 0), V(0.55, 8.07, 0), V(1.15, 8.08, 0), V(1.55, 8.02, 0)], [0.055, 0.05, 0.046, 0.042, 0.04], { seg: 5, step: 0.45, capA: 0, capB: 0 });
  parts.push([arm, 0]);
  parts.push([ell(V(1.82, 7.98, 0), [0.42, 0.1, 0.19], { ws: 8, hs: 3, th0: 0, th1: Math.PI / 2 }), 0]);
  parts.push([ell(V(1.82, 7.975, 0), [0.36, 0.05, 0.155], { ws: 8, hs: 2, th0: Math.PI / 2, th1: Math.PI }), 1]);
  const flat = parts.map(([g, h]) => { g.deleteAttribute('uv'); g.deleteAttribute('lim'); if (!g.attributes.normal) g.computeVertexNormals(); return [g.index ? g.toNonIndexed() : g, h]; });
  let n = 0; for (const [g] of flat) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), HD = new Float32Array(n); let o = 0;
  for (const [g, h] of flat) { const c = g.attributes.position.count; P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); if (h) HD.fill(1, o, o + c); o += c; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('head', new THREE.BufferAttribute(HD, 1));
  out.computeBoundingSphere(); return out;
}

export class Streets {
  constructor(world) {
    this.w = world; this.group = new THREE.Group(); this.group.name = 'streets';
    this.nodes = new Map(); this.R = 1300; this.Rc = 600; this.on = true; this.carsOn = true;
    this.pole = poleGeo();
    this.u = { uNight: { value: 0 } };
    this.poleMat = new THREE.MeshLambertMaterial({ color: '#5f6366' });
    this.poleMat.onBeforeCompile = (sh) => {
      sh.uniforms.uNight = this.u.uNight;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float head; varying float vHead;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHead = head;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHead; uniform float uNight;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vHead * vec3(2.2, 1.7, 1.05) * uNight;');
    };
    this.poleMat.customProgramCacheKey = () => 'pole-v1';
    this.glowMat = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `#include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec2 vUv; varying float vD;
        void main() {
          vUv = uv;
          vec4 c = modelViewMatrix * instanceMatrix * vec4(1.75, 7.7, 0.0, 1.0);
          vD = -c.z;
          c.xy += position.xy * 9.0;
          gl_Position = projectionMatrix * c;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <logdepthbuf_pars_fragment>
        uniform float uNight; varying vec2 vUv; varying float vD;
        void main() {
          #include <logdepthbuf_fragment>
          float d = length(vUv - 0.5) * 2.0;
          float a = (exp(-d * d * 7.0) * 0.55 + exp(-d * d * 60.0) * 0.9) * uNight * smoothstep(4.0, 22.0, vD) * (1.0 - smoothstep(900.0, 1500.0, vD));
          gl_FragColor = vec4(vec3(1.0, 0.78, 0.48) * a, 1.0);
        }`,
    });
    this.glowGeo = new THREE.PlaneGeometry(1, 1);
  }
  setQuality(q) { this.on = true; this.R = [600, 1000, 1300, 1700][q]; this.Rc = [300, 420, 560, 720][q]; this.carsOn = true; }
  plant(n) {
    const old = this.nodes.get(n.k); if (old) this.drop(n.k);
    if (!this.on || !(n.urban >= 2.5)) return;
    const H = this.w.heights, b = n.b, lamps = [], palms = [], cars = [], shrubs = [], benches = [];
    const fp = footprintTester(this.w.buildings ? this.w.buildings.footprintsIn(b[0] - 2, b[1] - 2, b[2] + 2, b[3] + 2) : [], b[0], b[1], b[2] - b[0]);
    const inside = (x, z) => x >= b[0] && x < b[2] && z >= b[1] && z < b[3];
    const wet = (x, z) => this.w.inlandWet && this.w.inlandWet(x, z, 0.6);   // stream beds and canals under a bridge
    const walled = (x, z, pad) => fp(x, z, pad) || wet(x, z);   // downtown walls come right to the kerb
    // is a spot on the pavement of some road (other than self)? Hedges, benches, lamps and palms are set out from one
    // street's kerb, and where another street (or the freeway) runs close alongside they used to land in its lanes
    const onRoad = (x, z, self = -1, pad = 0.4) => {
      for (const rn of this.w.roadNets()) for (const f of rn.query(x - 14, z - 14, x + 14, z + 14)) {
        if (f === self || rn.ea[f] < 0 || rn.ec[f] > 7 || (rn.ef[f] & 3)) continue;
        const w = (rn.ew ? rn.ew[f] : RW[rn.ec[f]]) / 2 + pad, s = rn.es[f], np = rn.np[f], xy = rn.xy;
        for (let i = 0; i < np - 1; i++) {
          const ax = xy[(s + i) * 2], az = xy[(s + i) * 2 + 1], dx = xy[(s + i + 1) * 2] - ax, dz = xy[(s + i + 1) * 2 + 1] - az, l2 = dx * dx + dz * dz || 1e-9;
          let t = ((x - ax) * dx + (z - az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const ex = ax + dx * t - x, ez = az + dz * t - z; if (ex * ex + ez * ez < w * w) return true;
        }
      }
      return false;
    };
    for (const rn of this.w.roadNets()) {
      for (const e of rn.query(b[0], b[1], b[2], b[3])) {
        const c = rn.ec[e];
        if (c < 1 || c > 5 || (rn.ef[e] & 26) || (rn.structs && rn.structs.elev && rn.structs.elev[e])) continue;   // (8: under the 2018 lava or fallen into Halemaʻumaʻu)
        const s = rn.es[e], np = rn.np[e], xy = rn.xy;
        const spacing = c <= 2 ? 32 : 40, RWe = rn.ew ? rn.ew[e] : RW[c], off = RWe / 2 + 1.25;
        const ph = (e * 7.13) % 1;   // stagger so neighbouring streets don't line up
        let acc = 0, next = spacing * (0.3 + ph * 0.7), k = 0;
        for (let i = 0; i < np - 1; i++) {
          const x0 = xy[(s + i) * 2], z0 = xy[(s + i) * 2 + 1], x1 = xy[(s + i + 1) * 2], z1 = xy[(s + i + 1) * 2 + 1];
          const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.01) continue;
          const dx = (x1 - x0) / L, dz = (z1 - z0) / L;
          while (next <= acc + L) {
            const t = next - acc, cx = x0 + dx * t, cz = z0 + dz * t;
            const sd = (c <= 2 || k % 2 === 0) ? 1 : -1;      // arterials: both sides; streets: alternate
            for (const side of (rn.tw && rn.tw[e] ? [-rn.tw[e]] : c <= 2 ? [1, -1] : [sd])) {   // (one carriageway of a divided road: lamps on its outer side, not down the median)
              const nx = -dz * side, nz = dx * side, px = cx + nx * off, pz = cz + nz * off;
              if (!inside(px, pz) || onRoad(px, pz, -1, 0.2) || walled(px, pz, 0.35)) continue;
              const y = H.h(px, pz); if (y < 0.4) continue;
              // arm (local +x) reaches back over the road
              lamps.push(px - b[0], y - 0.05, pz - b[1], Math.atan2(nx, nz) + Math.PI / 2);
              // coastal boulevards: a palm halfway between lamps on the same side
              if (c <= 3 && y < 40) {
                const qx = px + dx * spacing * 0.5, qz = pz + dz * spacing * 0.5;
                if (inside(qx, qz) && !(this.w.sites && this.w.sites.blocks(qx, qz)) && !onRoad(qx, qz) && !walled(qx, qz, 0.8)) palms.push(qx, qz);
              }
            }
            k++; next += spacing;
          }
          acc += L;
        }
        // kerbside parking (avenues and town streets, clear of the traffic lanes) and planting strips beyond the sidewalk
        if (c >= 2 && c <= 4 && !(rn.tw && rn.tw[e])) {   // (none along a divided road's carriageways)
          const len = rn.len ? rn.len[e] : 0, poff = RWe / 2 - 0.95, soff = RWe / 2 + 3.3, boff = RWe / 2 + 2.25, occ = c === 4 ? 0.55 : 0.4;
          let a2 = 0;
          for (let i = 0; i < np - 1; i++) {
            const x0 = xy[(s + i) * 2], z0 = xy[(s + i) * 2 + 1], x1 = xy[(s + i + 1) * 2], z1 = xy[(s + i + 1) * 2 + 1];
            const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.01) continue;
            const dx = (x1 - x0) / L, dz = (z1 - z0) / L;
            for (let t = (6.4 - (a2 % 6.4)) % 6.4; t < L; t += 6.4) {
              const along = a2 + t; if (along < 14 || (len && along > len - 14)) continue;      // keep junctions clear
              for (const side of [1, -1]) {
                const hsh = Math.abs(Math.sin((e * 131 + Math.round(along / 6.4) * 7 + side * 3) * 12.9898) * 43758.5453) % 1;
                const cx = x0 + dx * t, cz = z0 + dz * t, nx = -dz * side, nz = dx * side;
                if (hsh < occ) {
                  const px = cx + nx * poff, pz = cz + nz * poff;
                  if (inside(px, pz) && !onRoad(px, pz, e, -0.6) && !walled(px, pz, 1.0)) { const y = H.h(px, pz); if (y > 0.4) (rn.park ||= new Uint8Array(rn.ec.length))[e] = 1, cars.push(hsh < occ * 0.62 ? 0 : 1, px - b[0], y, pz - b[1], Math.atan2(dx * side, dz * side), Math.floor(hsh * 997) % CAR_COLORS.length); }
                }
                if (hsh > 0.72) { const qx = cx + nx * soff, qz = cz + nz * soff; if (inside(qx, qz) && !(this.w.sites && this.w.sites.blocks(qx, qz)) && !onRoad(qx, qz, -1, 0.9) && !walled(qx, qz, 0.7)) shrubs.push(qx, qz); }
                else {   // back edge of the sidewalk, facing the street (never in front of a hedge)
                  const hb = Math.abs(Math.sin((e * 57 + Math.round(along / 6.4) * 13 + side * 5) * 78.233) * 43758.5453) % 1;
                  if (hb < 0.075) { const bx = cx + nx * boff, bz = cz + nz * boff; if (inside(bx, bz) && !(this.w.sites && this.w.sites.blocks(bx, bz)) && !onRoad(bx, bz, -1, 0.5) && !walled(bx, bz, 0.9)) { const y = H.h(bx, bz); if (y > 0.4) benches.push(bx - b[0], y - 0.02, bz - b[1], Math.atan2(-nx, -nz)); } }
                }
              }
            }
            a2 += L;
          }
        }
      }
    }
    if (shrubs.length && this.w.veg && this.w.veg.shrubs) this.w.veg.shrubs(n, shrubs);
    if (!lamps.length && !cars.length && !benches.length) return;
    const c = lamps.length / 4, grp = new THREE.Group(); grp.position.set(b[0], 0, b[1]);
    const poles = new THREE.InstancedMesh(this.pole, this.poleMat, c), glows = new THREE.InstancedMesh(this.glowGeo, this.glowMat, c);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p3 = new THREE.Vector3();
    for (let i = 0; i < c; i++) {
      q.setFromAxisAngle(up, lamps[i * 4 + 3]); p3.set(lamps[i * 4], lamps[i * 4 + 1], lamps[i * 4 + 2]);
      m4.compose(p3, q, one); poles.setMatrixAt(i, m4); glows.setMatrixAt(i, m4);
    }
    for (const m of [poles, glows]) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); grp.add(m); }
    poles.castShadow = true;
    glows.frustumCulled = false; glows.renderOrder = 2;
    const parked = [];
    if (cars.length && this.carsOn) {
      this.carGeo ||= [[carGeo(0, 1), carGeo(0, 0)], [carGeo(2, 1), carGeo(2, 0)]];
      this.carMat ||= ENV.use(carMaterial(), 0.8);
      const col = new THREE.Color();
      for (const kind of [0, 1]) {
        const L = []; for (let i = 0; i < cars.length; i += 6) if (cars[i] === kind) L.push(i);
        if (!L.length) continue;
        // one detailed and one simple mesh per kind; update() deals each car to one of them by its own distance
        // (it used to be all-or-nothing per 600 m tile, so every car in your tile was drawn at full detail)
        const pair = [];
        for (const lod of [0, 1]) {
        const im = new THREE.InstancedMesh(this.carGeo[kind][lod], this.carMat, L.length); im.userData.lod = lod;
        L.forEach((i, j) => { q.setFromAxisAngle(up, cars[i + 4]); p3.set(cars[i + 1], cars[i + 2], cars[i + 3]); m4.compose(p3, q, one); im.setMatrixAt(j, m4); im.setColorAt(j, col.set(CAR_COLORS[cars[i + 5]])); });
        im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = im.receiveShadow = true; grp.add(im); parked.push(im); pair.push(im);
        }
        const [hi, lo] = pair;
        hi.userData.split = { lo, M: hi.instanceMatrix.array.slice(), C: hi.instanceColor.array.slice(), xz: Float32Array.from(L.flatMap(i => [cars[i + 1], cars[i + 3]])), at: null };
        lo.userData.paired = true;
      }
    }
    if (benches.length) {
      this.benchGeo ||= benchGeo(); this.benchMat ||= new THREE.MeshLambertMaterial({ vertexColors: true });
      const im = new THREE.InstancedMesh(this.benchGeo, this.benchMat, benches.length / 4);
      for (let i = 0; i < benches.length; i += 4) { q.setFromAxisAngle(up, benches[i + 3]); p3.set(benches[i], benches[i + 1], benches[i + 2]); m4.compose(p3, q, one); im.setMatrixAt(i / 4, m4); }
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = im.receiveShadow = true; grp.add(im); parked.push(im);
    }
    if (cars.length && this.carsOn) {
      const nC = cars.length / 6, d = new Float32Array(nC * 5), grid = new Map();
      for (let i = 0; i < nC; i++) {
        const k = i * 6, x = cars[k + 1] + b[0], z = cars[k + 3] + b[1], a = cars[k + 4], sn = Math.sin(a), cs = Math.cos(a);
        d.set([x, z, sn, cs, cars[k + 2]], i * 5);
        const keys = new Set();
        for (const [u, v] of [[2.2, 0.95], [2.2, -0.95], [-2.2, 0.95], [-2.2, -0.95]]) {
          const cx = x + sn * u + cs * v, cz = z + cs * u - sn * v;
          keys.add((Math.floor((cx - b[0]) / 8) + 1) * 4096 + Math.floor((cz - b[1]) / 8) + 1);
        }
        for (const key of keys) { let l = grid.get(key); if (!l) grid.set(key, l = []); l.push(i); }
      }
      grp.userData.coll = { d, grid };
    }
    grp.userData.node = n; grp.userData.glows = glows; grp.userData.parked = parked;
    this.group.add(grp); this.nodes.set(n.k, grp);
    if (palms.length && this.w.veg) this.w.veg.avenue(n, palms);
  }
  collide(x, z, r, y) {
    let best = null;
    for (const g of this.nodes.values()) {
      const C = g.userData.coll; if (!C || !g.visible || !g.userData.carsOn) continue;   // (only cars that are drawn: see update)
      const b = g.userData.node.b; if (x < b[0] - 3 || x > b[2] + 3 || z < b[1] - 3 || z > b[3] + 3) continue;
      const L = C.grid.get((Math.floor((x - b[0]) / 8) + 1) * 4096 + Math.floor((z - b[1]) / 8) + 1); if (!L) continue;
      for (const i of L) {
        const D = C.d, k = i * 5, sn = D[k + 2], cs = D[k + 3], cy = D[k + 4];
        if (y > cy + 1.7 || y < cy - 2.5) continue;          // jumping over it, or on a deck above / below
        const dx = x - D[k], dz = z - D[k + 1], u = dx * sn + dz * cs, v = dx * cs - dz * sn;
        const eu = u - Math.max(-2.2, Math.min(2.2, u)), ev = v - Math.max(-0.95, Math.min(0.95, v)), e2 = eu * eu + ev * ev;
        let nu, nv, depth;
        if (e2 > 1e-8) { const e = Math.sqrt(e2); if (e >= r) continue; depth = r - e; nu = eu / e; nv = ev / e; }
        else { const pu = 2.2 - Math.abs(u), pv = 0.95 - Math.abs(v); if (pu < pv) { nu = u < 0 ? -1 : 1; nv = 0; depth = pu + r; } else { nu = 0; nv = v < 0 ? -1 : 1; depth = pv + r; } }
        if (!best || depth > best.depth) best = { nx: sn * nu + cs * nv, nz: cs * nu - sn * nv, depth };
      }
    }
    return best;
  }
  drop(k) { const g = this.nodes.get(k); if (!g) return; this.group.remove(g); for (const m of g.children) m.dispose(); this.nodes.delete(k); }
  update(dt, cam) {
    const night = this.w.sky.night;
    this.u.uNight.value = night;
    const fr = this.w.terrain.frame;
    for (const [k, g] of this.nodes) {
      const n = g.userData.node;
      if (this.w.terrain.nodes.get(k) !== n) { this.drop(k); continue; }
      const cx = n.b[0] + n.size / 2 - cam.x, cz = n.b[1] + n.size / 2 - cam.z;
      g.visible = n.used >= fr - 1 && (n.ready || n.children) && cx * cx + cz * cz < this.R ** 2;
      g.userData.glows.visible = night > 0.05;
      const bx = Math.max(n.b[0] - cam.x, 0, cam.x - n.b[2]), bz = Math.max(n.b[1] - cam.z, 0, cam.z - n.b[3]);
      // parked cars are drawn out to Rc from the camera, car by car (the nearest part of the tile decides whether to look at
      // all). It used to go by the tile's centre: on a phone (Rc 300 m) a 570 m tile whose centre was over 300 m away hid
      // its cars even right beside you — and they still stopped the bike (the playtest's "invisible parked car"; 12 within
      // 40 m on Kapahulu Ave). collide() now only counts the cars that are drawn.
      const pv = bx * bx + bz * bz < this.Rc ** 2, near = bx * bx + bz * bz < 90 * 90;   // streets within ~90 m get the detailed cars
      g.userData.carsOn = pv;
      for (const m of g.userData.parked) {
        const sp = m.userData.split;
        if (sp) { m.visible = pv && near; sp.lo.visible = pv; if (pv) this.splitCars(m, sp, n.b, cam, near); else sp.at = null; }
        else if (!m.userData.paired) m.visible = pv && (m.userData.lod === undefined || (m.userData.lod === 0) === near);
      }
    }
  }
  // deal parked cars to the detailed mesh (within 90 m), the simple one (out to Rc) or neither, by each car's own distance
  // (re-done every ~12 m of movement near you, every ~30 m for a tile further off)
  splitCars(hi, sp, b, cam, near) {
    const lo = sp.lo, n = sp.xz.length / 2;
    if (sp.at && sp.near === near && sp.rc === this.Rc && Math.hypot(cam.x - sp.at[0], cam.z - sp.at[1]) < (near ? 12 : 30)) return;
    sp.at = [cam.x, cam.z]; sp.near = near; sp.rc = this.Rc;
    const HM = hi.instanceMatrix.array, HC = hi.instanceColor.array, LM = lo.instanceMatrix.array, LC = lo.instanceColor.array, R2 = 90 * 90, F2 = this.Rc * this.Rc;   // same 90 m as the per-tile rule above
    let a = 0, c = 0;
    for (let j = 0; j < n; j++) {
      const dx = sp.xz[j * 2] + b[0] - cam.x, dz = sp.xz[j * 2 + 1] + b[1] - cam.z, d2 = dx * dx + dz * dz;
      if (d2 < R2) { HM.set(sp.M.subarray(j * 16, j * 16 + 16), a * 16); HC.set(sp.C.subarray(j * 3, j * 3 + 3), a * 3); a++; }
      else if (d2 < F2) { LM.set(sp.M.subarray(j * 16, j * 16 + 16), c * 16); LC.set(sp.C.subarray(j * 3, j * 3 + 3), c * 3); c++; }
    }
    hi.count = a; lo.count = c;
    hi.instanceMatrix.needsUpdate = hi.instanceColor.needsUpdate = lo.instanceMatrix.needsUpdate = lo.instanceColor.needsUpdate = true;
  }
}
