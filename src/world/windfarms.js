// Wind farms: every turbine standing in the islands, where the map data (OpenStreetMap via Overture) has it, checked
// against the 2021-22 USDA NAIP aerials (each pad and rotor is there). The machines: Kawailoa Wind above Haleʻiwa (30
// Siemens SWT-2.3-101 on 95 m towers, 2012 — you see them coming down into the North Shore), Kahuku Wind (12 Clipper
// Liberty 2.5 MW, 2011) and Nā Pua Makani beside it (8 Siemens Gamesa, the tallest in the state), Kaheawa Pastures
// above Māʻalaea (34 GE 1.5 MW), Auwahi on Haleakalā's south flank (8 Siemens 2.7 MW), Pakini Nui by South Point
// (14 GE 1.5 MW), Hāwī at Upolu Point (16 Vestas V47) and Lalamilo by Puakō (5 Vestas). Rotors face into the wind the
// game's weather blows, turn at their own speed, and the tops blink red at night like the real obstruction lights.
// One draw call per part for all of them; solid to the helicopter (tower and rotor) and anything that rides into a base.
import * as THREE from 'three';

const FARMS = [
  { name: 'Kawailoa Wind', hub: 95, rotor: 101, rpm: 14, pts: [[-158.037252,21.590505],[-158.038234,21.5921],[-158.048631,21.592263],[-158.050523,21.594366],[-158.050431,21.597082],[-158.023143,21.598167],[-158.051427,21.598678],[-158.023771,21.599872],[-158.05237,21.600262],[-158.029339,21.60165],[-158.051087,21.604719],[-158.052085,21.606296],[-158.024699,21.60652],[-158.053082,21.607872],[-158.025488,21.608181],[-158.026265,21.609876],[-158.054906,21.610056],[-158.040983,21.610487],[-158.027118,21.611507],[-158.028932,21.613068],[-158.055206,21.614345],[-158.056177,21.615926],[-158.030798,21.616729],[-158.057165,21.617522],[-158.033041,21.618504],[-158.058404,21.619497],[-158.037134,21.620983],[-158.043721,21.623815],[-158.045787,21.62575],[-158.050218,21.627695]] },
  { name: 'Kahuku Wind', hub: 80, rotor: 93, rpm: 15, pts: [[-157.971921,21.674957],[-157.973517,21.676191],[-157.974161,21.677861],[-157.981162,21.679025],[-157.970347,21.679324],[-157.982343,21.680417],[-157.970065,21.681016],[-157.98397,21.682046],[-157.969148,21.682788],[-157.972195,21.684481],[-157.973864,21.686063],[-157.97373,21.68755]] },
  { name: 'Na Pua Makani', hub: 107, rotor: 132, rpm: 11, pts: [[-157.951116,21.661817],[-157.949747,21.664659],[-157.968763,21.665067],[-157.949959,21.667019],[-157.970289,21.667175],[-157.950042,21.669218],[-157.969813,21.669568],[-157.969741,21.672027]] },
  { name: 'Kaheawa Wind', hub: 55, rotor: 70, rpm: 19, pts: [[-156.54593,20.805651],[-156.5452,20.804719],[-156.544466,20.803812],[-156.539565,20.802709],[-156.539359,20.801446],[-156.539395,20.800151],[-156.53933,20.798897],[-156.5383,20.796992],[-156.529749,20.7866],[-156.531083,20.788204],[-156.532118,20.7894],[-156.533226,20.791074],[-156.534159,20.792057],[-156.535103,20.793039],[-156.535822,20.794173],[-156.53668,20.795226],[-156.53786,20.795788],[-156.54668,20.806544],[-156.547636,20.80871],[-156.547104,20.80768],[-156.548161,20.809942],[-156.548762,20.811057],[-156.549331,20.81221],[-156.550468,20.814166],[-156.551095,20.814972],[-156.551906,20.815861],[-156.552606,20.816875],[-156.552592,20.818388],[-156.553236,20.819461],[-156.553843,20.820525],[-156.554457,20.821518],[-156.555184,20.822475],[-156.555628,20.82361],[-156.55614,20.824809]] },
  { name: 'Auwahi Wind', hub: 80, rotor: 108, rpm: 13, pts: [[-156.318482,20.597307],[-156.318551,20.599169],[-156.318462,20.601094],[-156.318421,20.59546],[-156.318332,20.593609],[-156.318068,20.591687],[-156.317777,20.589794],[-156.318646,20.603161]] },
  { name: 'Pakini Nui', hub: 65, rotor: 77, rpm: 17, pts: [[-155.688443,18.978034],[-155.688737,18.976965],[-155.689624,18.972013],[-155.690045,18.969775],[-155.689917,18.970928],[-155.690089,18.96683],[-155.690128,18.968869],[-155.690128,18.968004],[-155.6901,18.965635],[-155.690111,18.964687],[-155.68957,18.972878],[-155.689618,18.973669],[-155.689003,18.975838],[-155.689286,18.97479]] },
  { name: 'Hawi', hub: 50, rotor: 47, rpm: 26, pts: [[-155.848492,20.252813],[-155.851134,20.252952],[-155.850924,20.25156],[-155.8485,20.260328],[-155.852004,20.260306],[-155.855057,20.260175],[-155.850909,20.258856],[-155.854079,20.258666],[-155.847382,20.258171],[-155.846488,20.253265],[-155.852711,20.25406],[-155.849207,20.254738],[-155.847047,20.255102],[-155.85348,20.255503],[-155.850373,20.257289],[-155.853526,20.257061]] },
  { name: 'Lalamilo', hub: 45, rotor: 47, rpm: 26, pts: [[-155.767211,19.986549],[-155.765206,19.986002],[-155.765298,19.989266],[-155.768021,19.988411],[-155.763194,19.986958]] },
];
const NEAR = 42000;   // drawn when you're this close to a farm (they stand out from the next island over), dropped 8 km further out
const TRADES = [-0.86, -0.5];   // the way the trades blow (towards the WSW) until the weather says otherwise

// unit parts: a tower 1 high (base radius 0.022 of its height, top 0.012), a nacelle and a rotor 1 across
function towerGeo() { const g = new THREE.CylinderGeometry(0.012, 0.022, 1, 10, 1, true); g.translate(0, 0.5, 0); return g; }
function nacelleGeo() {
  const box = new THREE.BoxGeometry(0.035, 0.034, 0.105), nose = new THREE.SphereGeometry(0.019, 10, 6);
  box.translate(0, 0, -0.03); nose.scale(1, 1, 1.35); nose.translate(0, 0, 0.03);
  return merge([box, nose]);
}
function rotorGeo() {
  // three tapered blades (a flat aerofoil with a little twist) in the x-y plane, the axis along +z, and the spinner
  const parts = [];
  for (let b = 0; b < 3; b++) {
    const pos = [], idx = [], N = 6;
    for (let i = 0; i <= N; i++) {
      const t = i / N, r = 0.02 + t * 0.48, c = 0.034 * (1 - t) + 0.008 * t, tw = 0.35 * (1 - t), cx = Math.cos(tw) * c / 2, cz = Math.sin(tw) * c / 2;
      pos.push(-cx, r, -cz, cx, r, cz);
    }
    for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    g.rotateZ(b * Math.PI * 2 / 3); parts.push(g);
  }
  const spinner = new THREE.SphereGeometry(0.022, 10, 6); spinner.scale(1, 1, 1.4); spinner.translate(0, 0, 0.012); parts.push(spinner);
  return merge(parts);
}
function merge(list) {
  const pos = [], nor = [], idx = []; let off = 0;
  for (const g of list) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(n[i]); }
    if (g.index) for (const i of g.index.array) idx.push(i + off); else for (let i = 0; i < p.length / 3; i++) idx.push(i + off);
    off += p.length / 3; g.dispose();
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}

export class WindFarms {
  constructor(world) {
    this.w = world; this.group = new THREE.Group(); this.group.name = 'wind-farms'; this.list = []; this.t = 0; this.yaw = null; this.on = new Set(); this.tower = null;
    for (const f of FARMS) for (const [lo, la] of f.pts) { const [x, z] = world.ll(lo, la); this.list.push({ f, x, z, y: null, a: Math.random() * 6.283 }); }
    for (const f of FARMS) { const mine = this.list.filter((t) => t.f === f); let sx = 0, sz = 0; for (const t of mine) { sx += t.x; sz += t.z; } f.cx = sx / mine.length; f.cz = sz / mine.length; f.turbines = mine; }
    this.grid = new Map();
    for (const t of this.list) { const k = Math.floor(t.x / 256) * 100003 + Math.floor(t.z / 256); if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(t); }
  }
  build() {
    const n = this.list.length, white = new THREE.MeshLambertMaterial({ color: 0xf1f2f0 }), blade = new THREE.MeshLambertMaterial({ color: 0xf6f6f3, side: THREE.DoubleSide });
    this.tower = new THREE.InstancedMesh(towerGeo(), white, n); this.nacelle = new THREE.InstancedMesh(nacelleGeo(), white, n); this.rotor = new THREE.InstancedMesh(rotorGeo(), blade, n);
    for (const m of [this.tower, this.nacelle, this.rotor]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; this.group.add(m); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.lights = new THREE.Points(lg, new THREE.PointsMaterial({ color: 0xff2a1a, size: 4, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.lights.frustumCulled = false; this.group.add(this.lights);
  }
  update(dt, focus) {
    this.t += dt;
    // whole farms come and go together, by distance; their footing is read off the ground as the island's detail streams in
    const near = []; for (const f of FARMS) if (Math.hypot(f.cx - focus.x, f.cz - focus.z) < NEAR + (this.on.has(f) ? 8000 : 0)) near.push(f);
    this.on = new Set(near);
    if (!near.length) { if (this.tower) { this.tower.count = this.nacelle.count = this.rotor.count = 0; this.lights.visible = false; } return; }
    if (!this.tower) this.build();
    const H = this.w.heights, W0 = this.w.wind, wx = W0 ? W0.wx : TRADES[0], wz = W0 ? W0.wz : TRADES[1], wl = Math.hypot(wx, wz) || 1;
    const face = Math.atan2(-wx / wl, -wz / wl);   // the rotor looks up into the wind
    this.yaw = this.yaw === null ? face : this.yaw + Math.atan2(Math.sin(face - this.yaw), Math.cos(face - this.yaw)) * Math.min(1, dt * 0.05);   // nacelles swing round slowly
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), ax = new THREE.Vector3(0, 0, 1);
    const lp = this.lights.geometry.attributes.position.array; let k = 0;
    qy.setFromAxisAngle(up, this.yaw);
    const spin = Math.min(1.3, Math.sqrt(wl / 7));   // light trades turn them slower, a blow faster
    for (const f of near) for (const t of f.turbines) {
      t.yT = (t.yT || 0) - dt;
      if (t.y === null || t.yT < 0) { t.y = H.h(t.x, t.z, false) - 1.5; t.yT = 6; }
      t.a += dt * f.rpm / 60 * Math.PI * 2 * spin;
      p.set(t.x, t.y, t.z); s.setScalar(f.hub); m4.compose(p, q.identity(), s); this.tower.setMatrixAt(k, m4);
      s.setScalar(f.rotor); p.set(t.x, t.y + f.hub, t.z); m4.compose(p, qy, s); this.nacelle.setMatrixAt(k, m4);
      const hx = t.x + Math.sin(this.yaw) * f.rotor * 0.06, hz = t.z + Math.cos(this.yaw) * f.rotor * 0.06;
      q.setFromAxisAngle(ax, t.a).premultiply(qy); p.set(hx, t.y + f.hub, hz); m4.compose(p, q, s); this.rotor.setMatrixAt(k, m4);
      lp[k * 3] = t.x; lp[k * 3 + 1] = t.y + f.hub + f.rotor * 0.022; lp[k * 3 + 2] = t.z;
      t.hx = hx; t.hz = hz; k++;
    }
    this.tower.count = this.nacelle.count = this.rotor.count = k;
    for (const m of [this.tower, this.nacelle, this.rotor]) m.instanceMatrix.needsUpdate = true;
    this.lights.geometry.attributes.position.needsUpdate = true; this.lights.geometry.setDrawRange(0, k);
    const night = this.w.sky ? this.w.sky.night : 0, blink = (this.t % 2) < 0.9 ? 1 : 0;   // the obstruction lights flash together, about 30 a minute
    this.lights.visible = night > 0.05; this.lights.material.opacity = night * blink;
  }
  // a tower or a turning rotor in the way of something at (x, z), radius r, height y: {nx, nz, depth, top} or null
  collide(x, z, r, y) {
    let best = null;
    for (let gx = Math.floor((x - 80) / 256); gx <= Math.floor((x + 80) / 256); gx++) for (let gz = Math.floor((z - 80) / 256); gz <= Math.floor((z + 80) / 256); gz++) {
      const L = this.grid.get(gx * 100003 + gz); if (!L) continue;
      for (const t of L) {
        if (t.y === null || !this.on.has(t.f)) continue;
        const f = t.f, top = t.y + f.hub;
        // the tower: a post up to the hub, a little wider than the steel so nothing grazes through it
        const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz), tr = f.hub * 0.022 + 0.3;
        if (d < tr + r && (y === undefined || y < top)) { const depth = tr + r - d; if (!best || depth > best.depth) best = { nx: dx / (d || 1), nz: dz / (d || 1), depth, top: y === undefined ? top : top + 1e3 }; }
        // the rotor: a disc round the hub, facing the wind (only something flying meets it)
        if (y !== undefined && t.hx !== undefined) {
          const ux = Math.sin(this.yaw), uz = Math.cos(this.yaw), ex = x - t.hx, ez = z - t.hz, ey = y - top;
          const along = ex * ux + ez * uz, lat = Math.hypot(ex - ux * along, ez - uz * along), rad = Math.hypot(lat, ey);
          if (Math.abs(along) < 2.5 + r && rad < f.rotor / 2) { const depth = 2.5 + r - Math.abs(along); if (!best || depth > best.depth) best = { nx: along < 0 ? -ux : ux, nz: along < 0 ? -uz : uz, depth, top: 1e5, rotor: true }; }
        }
      }
    }
    return best;
  }
  // the highest point a turbine puts in the air near (x, z) (for the helicopter's automatic height), -1e9 if none
  topNear(x, z, R = 70) {
    let top = -1e9;
    for (const f of this.on) for (const t of f.turbines) if (t.y !== null && Math.abs(t.x - x) < R + f.rotor / 2 && Math.abs(t.z - z) < R + f.rotor / 2) top = Math.max(top, t.y + f.hub + f.rotor / 2);
    return top;
  }
}
