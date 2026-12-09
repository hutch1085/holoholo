// Natural landmarks the elevation data can't show on its own: waterfalls pouring off real cliffs and blowholes that spout.
// Positions come from the map data; each waterfall finds its own cliff (the steepest ground nearby), then traces up to
// the lip and down to the pool, so the water sits on the terrain instead of floating beside it.
import * as THREE from 'three';
import { lonLatToWorld } from './core.js';

export const FALLS = [   // name, lon, lat, width at the lip (m)
  ['ʻAkaka Falls', -155.1528, 19.8537, 9],
  ['Rainbow Falls', -155.10859, 19.7188, 15],
  ['Hiʻilawe Falls', -155.59916, 20.09778, 8],
  ['Wailua Falls', -159.37899, 22.03419, 12, 'twin'],
  ['ʻOpaekaʻa Falls', -159.362, 22.04815, 10],
  ['Manawaiopuna Falls', -159.52811, 21.98916, 8],
  ['Waimoku Falls', -156.05663, 20.67878, 7],
];
export const BLOWHOLES = [   // name, lon, lat, spout height (m)
  ['Halona Blowhole', -157.6768, 21.2822, 12],
  ['Spouting Horn', -159.4926, 21.8843, 11],
  ['Nakalele Blowhole', -156.58856, 21.02714, 16],
];

function streakTexture() {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256; const x = cv.getContext('2d');
  const edge = x.createLinearGradient(0, 0, 64, 0);   // thinner at the edges of the sheet
  edge.addColorStop(0, 'rgba(235,243,248,0.08)'); edge.addColorStop(0.18, 'rgba(235,243,248,0.5)'); edge.addColorStop(0.82, 'rgba(235,243,248,0.5)'); edge.addColorStop(1, 'rgba(235,243,248,0.08)');
  x.fillStyle = edge; x.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 140; i++) {
    const px = 3 + Math.random() * 58, w = 1 + Math.random() * 3, y0 = Math.random() * 256, h = 80 + Math.random() * 170, a = 0.3 + Math.random() * 0.55;
    const gr = x.createLinearGradient(0, y0, 0, y0 + h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(px, y0, w, h); x.fillRect(px, y0 - 256, w, h);
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

function softTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export class Features {
  constructor(game) {
    this.g = game; this.group = new THREE.Group(); this.group.name = 'features'; this.t = 0;
    this.tex = streakTexture();
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, color: '#eef5f8', transparent: true, opacity: 0.92, depthWrite: false, side: THREE.DoubleSide });   // unlit, so the curved sheet shows no banding; dimmed at night below
    this.mistM = new THREE.SpriteMaterial({ color: '#ffffff', transparent: true, opacity: 0.3, depthWrite: false, map: softTexture() });
    this.falls = FALLS.map(([name, lon, lat, w, twin]) => { const [x, z] = lonLatToWorld(lon, lat); return { name, x, z, w, twin: !!twin, o: null, tried: false }; });
    this.holes = BLOWHOLES.map(([name, lon, lat, h]) => { const [x, z] = lonLatToWorld(lon, lat); return { name, x, z, h, t: 2 + Math.random() * 6, spot: null }; });
  }
  ready(x, z) { const W = this.g.world, k = W.regionAt(x, z, 3000); return k && W.regions[k]; }
  // the cliff, its lip and its pool, from the elevation data
  tracePath(x0, z0) {
    const H = this.g.world.heights, slope = (x, z, d) => { const gx = H.h(x + d, z) - H.h(x - d, z), gz = H.h(x, z + d) - H.h(x, z - d); return [gx / (2 * d), gz / (2 * d)]; };
    let best = null;
    for (let r = 0; r <= 140; r += 10) { const n = Math.max(1, Math.round(r / 5)); for (let k = 0; k < n; k++) { const a = k / n * 6.283, x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r, [gx, gz] = slope(x, z, 5), s = Math.hypot(gx, gz); if (!best || s > best.s) best = { x, z, s }; } }
    if (!best || best.s < 0.55) return null;                                           // nothing steeper than ~29°: leave it be
    const walk = (dir) => {
      const pts = []; let x = best.x, z = best.z;
      for (let i = 0; i < 80; i++) {
        const [gx, gz] = slope(x, z, 3), s = Math.hypot(gx, gz) || 1e-6; pts.push([x, z]);
        if (i > 1 && s < (dir > 0 ? 0.32 : 0.22)) break;
        x += dir * gx / s * 3; z += dir * gz / s * 3;
      }
      return pts;
    };
    const path = walk(1).reverse().concat(walk(-1).slice(1));
    return path.length >= 4 ? path : null;
  }
  buildFall(f) {
    const H = this.g.world.heights, path = this.tracePath(f.x, f.z); if (!path) return null;
    const n = path.length, [tx, tz] = path[0], [px, pz] = path[n - 1], ty = H.h(tx, tz), py = H.h(px, pz), drop = ty - py;
    let dx = px - tx, dz = pz - tz; const run = Math.hypot(dx, dz) || 1; dx /= run; dz /= run;
    const o = new THREE.Group(), N = Math.max(12, Math.min(48, Math.round(drop / 6)));
    // water leaves the lip almost level and falls ever steeper (y = top - drop·t²), so the sheet bows out from the rock
    const sheet = (side) => {
      const P = [], UV = [], I = []; let len = 0, last = null;
      for (let i = 0; i <= N; i++) {
        const t = i / N; let x = tx + dx * run * t + (-dz) * side, z = tz + dz * run * t + dx * side, y = ty + 1.2 - drop * t * t;
        y = Math.max(y, H.h(x, z) + 1.2);
        if (last) len += Math.hypot(x - last[0], y - last[1], z - last[2]); last = [x, y, z];
        const w = f.w * (0.8 + 0.5 * t) / 2;
        P.push(x + dz * w, y, z - dx * w, x - dz * w, y, z + dx * w); UV.push(0, len / 40, 1, len / 40);
        if (i) { const b = (i - 1) * 2; I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); geo.setIndex(I); geo.computeVertexNormals();
      o.add(new THREE.Mesh(geo, this.mat));
    };
    if (f.twin) { sheet(-f.w * 0.75); sheet(f.w * 0.75); } else sheet(0);
    for (let k = 0; k < 3; k++) { const m = new THREE.Sprite(this.mistM); m.position.set(px + (k - 1) * f.w * 0.4, py + 3 + k, pz); m.scale.setScalar(f.w * 2 + k * 3); o.add(m); }
    f.base = [px, py, pz]; f.top = [tx, tz]; f.drop = drop;
    return o;
  }
  // a rock shelf at the water's edge for the spout
  findSpout(b) {
    const H = this.g.world.heights; let best = null;
    for (let r = 0; r <= 70; r += 5) { const n = Math.max(1, Math.round(r / 4)); for (let k = 0; k < n; k++) {
      const a = k / n * 6.283, x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r, h = H.h(x, z); if (h < 0.8 || h > 9) continue;
      let wet = false; for (let j = 0; j < 8 && !wet; j++) { const c = j / 8 * 6.283; if (H.h(x + Math.cos(c) * 14, z + Math.sin(c) * 14, false) < -0.5) wet = true; }
      if (wet && (!best || r < best.r)) best = { x, z, y: h, r };
    } if (best) break; }
    return best;
  }
  update(dt, focus) {
    if (!dt) return;
    const g = this.g;
    this.tex.offset.y += dt * 0.9;                                              // water pouring down the ribbon
    const nt = g.world.sky.night || 0; this.mat.color.setRGB(0.93 - nt * 0.72, 0.96 - nt * 0.72, 0.97 - nt * 0.68);
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 1.5;
      for (const f of this.falls) {
        const d = Math.hypot(f.x - focus.x, f.z - focus.z);
        if (!f.o && !f.tried && d < 9000 && this.ready(f.x, f.z)) { f.tried = true; f.o = this.buildFall(f); if (f.o) this.group.add(f.o); }
        else if (f.o && d > 12000) { this.group.remove(f.o); f.o.traverse(m => { if (m.geometry) m.geometry.dispose(); }); f.o = null; f.tried = false; }
      }
    }
    // mist rising at the pools you're close to
    for (const f of this.falls) if (f.o && f.base && Math.random() < dt * 2) { const d = Math.hypot(f.x - focus.x, f.z - focus.z); if (d < 1500) g.fx.emit('mist', f.base[0], f.base[1] + 2, f.base[2], 0, 1.5, 0, 1, f.w * 0.5); }
    for (const b of this.holes) {
      const d = Math.hypot(b.x - focus.x, b.z - focus.z); if (d > 3500) continue;
      if (!b.spot && this.ready(b.x, b.z)) b.spot = this.findSpout(b) || { x: b.x, z: b.z, y: Math.max(1, g.world.heights.h(b.x, b.z)) };
      if (!b.spot) continue;
      b.t -= dt;
      if (b.t <= 0) {
        b.t = 5 + Math.random() * 8;   // the sets come through every few seconds
        const s = b.spot, v = Math.sqrt(2 * 9.8 * b.h) * (0.75 + Math.random() * 0.4);
        g.fx.emit('splash', s.x, s.y + 0.6, s.z, 0, v, 0, 46, 1.6);
        g.fx.emit('steam', s.x, s.y + b.h * 0.6, s.z, 0, 2, 0, 6, 3);
        if (d < 600 && g.audio && g.audio.splash) g.audio.splash(Math.min(1, (600 - d) / 450));
      }
    }
  }
}
