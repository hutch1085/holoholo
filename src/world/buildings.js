// 3D buildings from Overture footprints (heights from data or estimated), built per z14 cell around the player.
import { RoadSegGrid, clipFootprint } from './roadclip.js';
import * as THREE from 'three';
import { tileBounds } from '../core.js';
import { LANDMARK_SPOTS } from './landmarks.js';
import { RW } from './roads.js';

// island houses: whites and creams, plantation greens and yellows, faded pastels; towers in concrete, glass and sand
const WALLS = ['#f4efe2', '#efe3c4', '#c9e4cc', '#f3da94', '#b9d8e8', '#f2c4b2', '#d3e6b6', '#e6cfe4', '#b2d8c6', '#f6e0a8', '#c9d8a8', '#f0ccd6', '#c2d0ea', '#e8dcc6', '#a6cfb2', '#f5f1e8'].map(c => new THREE.Color(c));
const TALLW = ['#e4e2dc', '#c7ccd0', '#9fb4c4', '#d9d2c2', '#f0ead8', '#b8c4cc', '#dcd3bf', '#8fa7b8'].map(c => new THREE.Color(c));
// residential roofs: corrugated green, rust red, slate, terracotta, white, charcoal (mixed with the colour seen from the air)
const ROOFS = ['#3f6b4a', '#8a3b2e', '#5b6b78', '#a0522d', '#e2e2dc', '#3a3d40', '#6f7f5c', '#7a2f2a'].map(c => new THREE.Color(c));
// rooftop plant (lift cores, a/c units) and shop awnings
const PLANT = ['#d8d8d2', '#b9bcbe', '#e9e7e0', '#9da3a8', '#c8c2b4'].map(c => new THREE.Color(c));
const SOFFIT = new THREE.Color('#cfcbc2'), POST = new THREE.Color('#e9e6de');
const AWN = ['#b3261e', '#1f6f4a', '#1d3557', '#d29a12', '#7a2e5a', '#2a7a7a', '#e05a2b', '#3d5a80'].map(c => new THREE.Color(c));
const DOOR = new THREE.Color('#b8bcbe'), SEAM = new THREE.Color('#7b8083');   // hangar doors
const hash2 = (x, z) => { const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return h - Math.floor(h); };
// landmark colours: [lon, lat, radius m, max height m, wall colour]
const PAINT = [[-157.82915, 21.27732, 70, 30, '#f2a7bd'],   // Royal Hawaiian, the Pink Palace
  [-157.85877, 21.30682, 30, 25, '#cdc6b8'],                  // ʻIolani Palace stone
  [-157.8269, 21.27663, 45, 25, '#f7f4ec']];                  // the Moana (white colonial, 1901)
const CS = 2289.6;
function rgb565(v, out) { out.setRGB(((v >> 11) & 31) / 31, ((v >> 5) & 63) / 63, (v & 31) / 31, THREE.SRGBColorSpace); return out; }

// buildings the footprint data gets wrong, traced off the 2022 USDA NAIP aerial (public domain). Queen's Medical Center is
// one 15 m slab in the data; its Queen Emma Tower (nine floors and more — the Queen's heliport is on its roof, beside the
// Pauahi elevator shaft the FAA has lit) rises out of it in three wings round a courtyard. h: metres above the ground.
const EXTRA = [
  { name: "Queen Emma Tower (north, the pad)", h: 44, wall: 6, col: 0xE6F9, ll: [[-157.853832, 21.3080158], [-157.8538315, 21.308079], [-157.8537966, 21.3082278], [-157.8536854, 21.3082722], [-157.8535796, 21.3082444], [-157.8535022, 21.3082845], [-157.8534637, 21.3082662], [-157.853445, 21.3082028], [-157.8534754, 21.3080043], [-157.8537164, 21.3080059]] },
  { name: 'Queen Emma Tower (Ewa wing)', h: 44, wall: 6, col: 0xE6F9, ll: [[-157.853832, 21.3080158], [-157.8537164, 21.3080059], [-157.8535354, 21.3077337], [-157.8535558, 21.3075893], [-157.8536056, 21.3073728], [-157.8536924, 21.3073734], [-157.8537486, 21.3075906]] },
  { name: 'Queen Emma Tower (Diamond Head wing)', h: 44, wall: 6, col: 0xE6F9, ll: [[-157.8534754, 21.3080043], [-157.853445, 21.3082028], [-157.853197, 21.3078579], [-157.853198, 21.3077224], [-157.8532759, 21.3076235], [-157.8533248, 21.3075425], [-157.8534214, 21.3075161], [-157.8535171, 21.307598], [-157.8535354, 21.3077337]] },
];
export class Buildings {
  constructor(world) {
    this.w = world; this.group = new THREE.Group(); this.group.name = 'buildings';
    this.regions = []; this.cells = new Map();
    this.R = 3200; this.Rfar = 14000; this.t = 0; this.queue = [];
    this.u = { uNight: { value: 0 }, uSkyRef: { value: new THREE.Color(0.4, 0.55, 0.7) } };
    // AI-generated facade/roof tiles (texture array). Each wall run is snapped to whole bays and floors so
    // windows meet the corners cleanly; houses/shops tint their painted wall area with the building colour.
    const A = world.art, NL = 24;
    const facP = [], facQ = [];
    for (let i = 0; i < NL; i++) { facP.push(new THREE.Vector4(1, 1, 0, 0.5)); facQ.push(new THREE.Vector4(0, 0, 0, 0)); }
    if (A) A.man.facades.forEach((f, i) => {
      if (f.kind === 'roof') facP[i].set(f.tw, f.th, f.tint, f.wl); else facP[i].set(f.bx, f.fy, f.tint, f.wl);
      facQ[i].set(f.lit || 0, 0, 0, 0);
    });
    this.u.uFac = { value: A ? A.fac : null }; this.u.uFacP = { value: facP }; this.u.uFacQ = { value: facQ };
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 wuv; attribute vec3 fl; varying vec3 vW; flat varying vec3 vFl; varying vec3 vWP; varying vec3 vWN; varying vec3 vLP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = wuv; vFl = fl; vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = mat3(modelMatrix) * objectNormal; vLP = transformed;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vW; flat varying vec3 vFl; varying vec3 vWP; varying vec3 vWN; varying vec3 vLP;
          uniform float uNight; uniform vec3 uSkyRef; uniform highp sampler2DArray uFac; uniform vec4 uFacP[${NL}]; uniform vec4 uFacQ[${NL}];
          // exact integer hash: the old sin() hash amplified the tiny interpolation error of the per-building value ~10^5 times, so a
          // window could flip on/off from one pixel to the next (the white speckle on night facades)
          float ih(ivec3 p){ uvec3 v = uvec3(p); uint h = (v.x * 0x8da6b343u) ^ (v.y * 0xd8163841u) ^ (v.z * 0xcb1ab31fu);
            h ^= h >> 15; h *= 0x2c1b3c6du; h ^= h >> 12; h *= 0x297a2d39u; h ^= h >> 15; return float(h >> 8) * (1.0 / 16777216.0); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float winLit = 0.0, glassF = 0.0; vec3 winCol = vec3(1.0, 0.78, 0.46);
          if (vFl.z < 0.5) {
            // facade: u = bays along this wall run, v = floors above the ground; shop fronts swap the ground floor
            float L = (vFl.y > -0.5 && vW.y < 1.0) ? vFl.y : vFl.x;
            int li = int(L + 0.5); vec4 P = uFacP[li];
            vec4 tx = texture(uFac, vec3(vW.x / P.x, vW.y / P.y, L));
            vec3 c = pow(tx.rgb, vec3(2.2));   // tiles are stored sRGB-encoded; decode here (array textures skip hardware sRGB on some GPUs)
            float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
            float mx = max(c.r, max(c.g, c.b)), sat = (mx - min(c.r, min(c.g, c.b))) / max(mx, 1e-3);
            // painted wall = the tile's wall luminance band, unsaturated, not glass; trim (brighter) stays white
            float band = smoothstep(P.w * 0.45, P.w * 0.8, lum) * (1.0 - smoothstep(P.w * 1.22, P.w * 1.5, lum));
            float tm = P.z * band * (1.0 - smoothstep(0.1, 0.3, sat)) * (1.0 - tx.a);
            vec3 tintC = vColor.rgb / max(P.w, 0.05);
            vec3 soft = c * mix(vec3(1.0), vColor.rgb / max(dot(vColor.rgb, vec3(0.3333)), 0.05), 0.14);
            diffuseColor.rgb = mix(soft, c * tintC, tm);
            // night windows: each bay is on or off, brighter or dimmer, mostly warm, some cool (TV / LED).
            // Detail that has shrunk under a pixel can only alias (lit glass is ~100x brighter than the wall), so it is averaged away in steps:
            // the mullions inside a bay first (the tile's mean glass), then single bays (lit patches of ~4x3 apartments), then the patches.
            vec2 fwb = fwidth(vW.xy); float m = max(fwb.x, fwb.y);
            float gA = mix(tx.a, textureLod(uFac, vec3(vW.x / P.x, vW.y / P.y, L), 12.0).a, smoothstep(0.16, 0.45, m));
            float f1 = smoothstep(0.28, 0.75, m), f2 = smoothstep(1.1, 3.0, m);
            int bid = int(floor(vW.z * 4096.0 + 0.5));
            ivec3 cell = ivec3(ivec2(floor(vW.xy)), bid), blk = ivec3(ivec2(floor(vW.xy / vec2(4.0, 3.0))), bid + 7919);
            float q = uFacQ[li].x, h2 = ih(cell + ivec3(0, 0, 13331)), hb = ih(blk);
            float on = mix(mix(step(1.0 - q, ih(cell)), clamp(q * (0.5 + hb), 0.0, 1.0), f1), q, f2);
            float bright = mix(mix(0.5 + 0.75 * h2, 0.8 + 0.3 * ih(blk + ivec3(0, 0, 3301)), f1), 0.72, f2);
            winCol = mix(winCol, vec3(0.74, 0.86, 1.0), step(0.87, h2) * (1.0 - f1));
            winLit = gA * on * bright;
            // depth: glass just under a lintel/frame sits in the reveal's shadow; the sill below a window catches light
            vec2 tuv = vec2(vW.x / P.x, vW.y / P.y);
            float aUp = texture(uFac, vec3(tuv + vec2(-0.007, 0.016), L)).a;
            float recess = tx.a * (1.0 - aUp), sill = (1.0 - tx.a) * aUp;
            diffuseColor.rgb *= (1.0 - 0.5 * recess) * (1.0 + 0.2 * sill);
            // walls meet the ground in shade; tall buildings a touch darker low down
            diffuseColor.rgb *= mix(0.6, 1.0, smoothstep(0.0, 0.85, vW.y)) * mix(0.94, 1.03, smoothstep(1.0, 14.0, vW.y));
            // glass reflects the sky, more at grazing angles (Fresnel)
            float fr = 1.0 - abs(dot(normalize(vWN), normalize(cameraPosition - vWP)));
            glassF = gA * (0.06 + 0.42 * fr * fr * fr);
            diffuseColor.rgb *= 1.0 - glassF * 0.5;
          } else if (vFl.z < 2.5) {
            // roofs tile in world metres; corrugation runs down the slope
            float L = vFl.x; int li = int(L + 0.5); vec4 P = uFacP[li];
            vec3 n = normalize(vWN); vec2 d = n.xz; float dl = length(d);
            // cell-local metres (the world x/z out on Hawaiʻi Island only resolve ~3 cm in float32: blocky corrugation)
            vec2 uv = dl > 0.08 ? vec2(dot(vLP.xz, vec2(-d.y, d.x) / dl), dot(vLP.xz, d / dl) / max(n.y, 0.35)) : vLP.xz;
            vec4 tx = texture(uFac, vec3(uv / P.xy, L)); tx.rgb = pow(tx.rgb, vec3(2.2));
            diffuseColor.rgb = mix(tx.rgb * mix(vec3(1.0), vColor.rgb / max(dot(vColor.rgb, vec3(0.3333)), 0.05), 0.3), tx.rgb * vColor.rgb / max(P.w, 0.05), P.z);
          } else if (vFl.z < 3.5) {
            // gable ends: painted lap siding
            diffuseColor.rgb *= 0.9 + 0.1 * smoothstep(0.08, 0.22, fract(vWP.y / 0.21));
          }`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += winLit * winCol * uNight * 1.5 + glassF * uSkyRef * (1.0 - uNight);');
    };
    mat.customProgramCacheKey = () => 'bld-v11';
    this.mat = mat;
  }
  setQuality(q) { this.R = [1500, 2300, 3200, 4200][q]; this.Rfar = [6000, 9000, 14000, 18000][q]; }
  addRegion(k, { hdr, a }) {
    const reg = { k, unit: hdr.unit, off: hdr.off, a };
    const np = a.pn.length; reg.pvs = new Uint32Array(np + 1);
    for (let i = 0; i < np; i++) reg.pvs[i + 1] = reg.pvs[i] + a.pn[i];
    const nc = a.cbs.length;
    for (let ci = 0; ci < nc; ci++) {
      const cx = a.cells[ci * 2], cy = a.cells[ci * 2 + 1];
      const b = tileBounds(14, cx, cy);
      this.cells.set(cx * 65536 + cy, { reg, ci, cx, cy, b, mesh: null, tall: null, col: null, state: 0 });
    }
    this.regions.push(reg);
  }
  // iterate buildings of a cell: cb(type, data)
  decode(cell) {
    if (cell.dec) return cell.dec;
    const { reg, ci, b } = cell, a = reg.a, U = reg.unit, O = reg.off;
    const out = [], gone = this.w && this.w.gone, fate = this.w && this.w.fate;   // (houses under fresh lava: the footprints predate the flow; Lahaina's lots: lahaina.js)
    const bs = a.cbs[ci], bn = a.cbn[ci];
    for (let i = bs; i < bs + bn; i++) {
      const cx = b[0] + a.bx[i] * U - O, cz = b[1] + a.bz[i] * U - O, w = a.bw[i] * U, d = a.bd[i] * U, ang = a.ba[i] / 255 * Math.PI;
      const ux = Math.cos(ang), uz = Math.sin(ang), vx = -uz, vz = ux, hw = w / 2, hd = d / 2;
      const pts = [cx - ux * hw - vx * hd, cz - uz * hw - vz * hd, cx + ux * hw - vx * hd, cz + uz * hw - vz * hd, cx + ux * hw + vx * hd, cz + uz * hw + vz * hd, cx - ux * hw + vx * hd, cz - uz * hw + vz * hd];
      if (gone && gone(cx, cz)) continue;
      let fresh = 0; if (fate) { const f = fate(cx, cz, w * d, { cx, cz, w, d, ux, uz }); if (f === 1 || f === 2) continue; fresh = f === 3 ? 1 : 0; }
      out.push({ box: true, cx, cz, w, d, ux, uz, h: a.bh[i] * U, roof: a.broof[i], wall: a.bwall[i], col: a.bcol[i], pts, r: Math.hypot(hw, hd), fresh });
    }
    const ps = a.cps[ci], pn = a.cpn[ci];
    for (let i = ps; i < ps + pn; i++) {
      const n = a.pn[i], s = reg.pvs[i], pts = new Float32Array(n * 2);
      let mx = 0, mz = 0;
      for (let k = 0; k < n; k++) { pts[k * 2] = b[0] + a.pv[(s + k) * 2] * U - O; pts[k * 2 + 1] = b[1] + a.pv[(s + k) * 2 + 1] * U - O; mx += pts[k * 2]; mz += pts[k * 2 + 1]; }
      mx /= n; mz /= n; let r = 0;
      for (let k = 0; k < n; k++) r = Math.max(r, Math.hypot(pts[k * 2] - mx, pts[k * 2 + 1] - mz));
      if (gone && gone(mx, mz)) continue;
      if (fate && fate(mx, mz, 1e9, null)) continue;
      out.push({ box: false, cx: mx, cz: mz, h: a.ph[i] * U, minh: a.pmin[i] * U, wall: a.pwall[i], col: a.pcol[i], pts, r, kind: a.pkind ? a.pkind[i] : 0 });   // kind 1 hangar, 2 storage tank
    }
    if (this.w && this.w.ll) {   // the hand-traced ones whose middle falls in this cell
      if (!this.extra) this.extra = EXTRA.map((e) => {
        const p = e.ll.map(([lo, la]) => this.w.ll(lo, la)); let A = 0; for (let k = 0; k < p.length; k++) { const [x0, z0] = p[k], [x1, z1] = p[(k + 1) % p.length]; A += x0 * z1 - x1 * z0; }
        if (A > 0) p.reverse();   // clockwise in x/z, like the packed ones
        const pts = new Float32Array(p.flat()); let mx = 0, mz = 0; for (const [x, z] of p) { mx += x; mz += z; } mx /= p.length; mz /= p.length;
        let r = 0; for (const [x, z] of p) r = Math.max(r, Math.hypot(x - mx, z - mz));
        return { box: false, cx: mx, cz: mz, h: e.h, minh: 0, wall: e.wall, col: e.col, pts, r, kind: 0, name: e.name };
      });
      for (const e of this.extra) if (this.cellsIn(e.cx, e.cz, e.cx, e.cz)[0] === cell) out.push({ ...e });
    }
    // footprints traced a few metres into a road's drawn width (a wall in the lane) are pulled back to its edge
    const net = this.w && this.w.nets && this.w.nets[reg.k];
    if (net && net.query && out.length) {
      const RG = new RoadSegGrid(net, b[0] - 60, b[1] - 60, b[2] + 60, b[3] + 60);
      for (let i = out.length - 1; i >= 0; i--) {
        const o = out[i]; if (o.name) continue;
        const segs = RG.near(o.cx, o.cz, o.r);
        if (segs.length && !clipFootprint(o, segs)) { (cell.cut ||= []).push([Math.round(o.cx), Math.round(o.cz), Math.round(o.r), Math.round(o.h)]); out.splice(i, 1); }   // (kept for checking what went)
      }
    }
    for (const o of out) { // ground level
      const H = this.w.heights; let g = 1e9, gs = 0, k = 0;
      for (let j = 0; j < o.pts.length; j += 2) { const hh = H.h(o.pts[j], o.pts[j + 1], false); g = Math.min(g, hh); gs += hh; k++; }
      const hc = H.h(o.cx, o.cz, false); o.base = Math.min(g, hc) - 0.4; o.ground = (gs / k + hc) / 2; o.top = o.ground + o.h;
      if (o.top < 0.3) o.top = 0.3 + o.h;
    }
    cell.dec = out; return out;
  }
  // facade layer for a building, by place (Waikīkī lanai towers, downtown glass, Kakaʻako condos, old main streets),
  // height and footprint size. Returns { f, g (ground-floor shop layer or null), roof }.
  pick(o, area, hv, tall) {
    const A = this.w.art; if (!A) return null;
    const F = A.F, r2 = (hv * 7919.13) % 1, r3 = (hv * 104729.7) % 1;
    if (!this.zones) {
      const z = (lo, la, r, mix) => { const [x, y] = this.w.ll(lo, la); return { x, z: y, r, mix }; };
      this.zones = [z(-157.8290, 21.2785, 1500, [['lanai', 5], ['hotel', 3], ['concrete', 2], ['modern', 2]]),   // Waikīkī
        z(-157.8615, 21.3085, 800, [['glass', 6], ['concrete', 2], ['modern', 2]]),                    // downtown
        z(-157.8555, 21.2960, 1000, [['modern', 6], ['glass', 2], ['concrete', 2]]),                   // Kakaʻako
        z(-157.8430, 21.2925, 900, [['concrete', 4], ['modern', 3], ['lanai', 3]])];                   // Ala Moana
      const MAIN = [[-157.8625, 21.3122, 380], [-158.1037, 21.5930, 500], [-156.6790, 20.8740, 500], [-155.0870, 19.7240, 600], [-159.3190, 22.0760, 500],
        [-159.5900, 21.9080, 300], [-156.3810, 20.9158, 320], [-156.3150, 20.8570, 250], [-155.9960, 19.6390, 500], [-157.0230, 21.0900, 300],
        [-156.9210, 20.8270, 400], [-159.6680, 21.9570, 300], [-159.4990, 22.2040, 300], [-155.4660, 20.0800, 300], [-155.6680, 20.0230, 300],
        [-155.8340, 20.2412, 260], [-155.9488, 19.6168, 260]];   // Hāwī, Holualoa
      this.main = MAIN.map(([lo, la, r]) => { const [x, y] = this.w.ll(lo, la); return { x, z: y, r }; });
      // the old plantation towns: wooden false fronts and a tin lanai roof on posts over the sidewalk
      // (Haleʻiwa, Pāʻia, Makawao, Hāwī, Hanapēpē, Honokaʻa, Kaunakakai)
      this.plantTowns = [[-158.1037, 21.5930, 520], [-156.3810, 20.9158, 340], [-155.9488, 19.6168, 260], [-156.3135, 20.8566, 260], [-155.8340, 20.2412, 260], [-159.5900, 21.9080, 320], [-155.4660, 20.0800, 320], [-157.0230, 21.0900, 320]]
        .map(([lo, la, r]) => { const [x, y] = this.w.ll(lo, la); return { x, z: y, r }; });
    }
    // weighted choice among the layers this build actually has (older art packs lack some)
    const choose = (mix, t) => { mix = mix.filter(m => F[m[0]]); let tot = 0; for (const m of mix) tot += m[1]; let acc = 0; for (const m of mix) { acc += m[1] / tot; if (t < acc) return F[m[0]]; } return F[mix[mix.length - 1][0]]; };
    const r4 = (hv * 31337.9) % 1;
    const roof = o.box && o.roof >= 1 && !tall
      ? choose([['roof_tin', 40], ['roof_tingreen', 15], ['roof_shingle', 27], ['roof_solar', 18]], r3)
      : choose([['roof_flat', 85], ['roof_solar', 15]], r3);
    if (tall) {
      let mix = [['concrete', 4], ['lanai', 3], ['modern', 2], ['glass', 1], ['hotel', 1]];
      for (const zn of this.zones) if (Math.hypot(o.cx - zn.x, o.cz - zn.z) < zn.r) { mix = zn.mix; break; }
      // big boxy mid-height blocks are often parking structures
      if (o.h < 26 && area > 2500 && r4 < 0.3 && F.garage) return { f: F.garage, g: null, roof: F.roof_flat };
      return { f: choose(mix, r2), g: null, roof };
    }
    if (o.fresh) return { f: choose([['pastel', 3], ['board', 2], ['plantation', 1]], r2), g: null, roof: choose([['roof_tin', 3], ['roof_tingreen', 1]], r3) };   // a rebuilt Lahaina house
    const mainSt = this.main.some(m => Math.hypot(o.cx - m.x, o.cz - m.z) < m.r);
    const pt = mainSt && o.h <= 9 && this.plantTowns.some(m => Math.hypot(o.cx - m.x, o.cz - m.z) < m.r);
    if (o.h > 8) {
      if (mainSt && area < 2500) return { f: F.chinatown, g: choose([['storefront', 1], ['shops', 1]], r4), roof };
      if (area > 2000) return { f: choose([['cmu', 4], ['warehouse', 2], ['pastel', 2], ['garage', 2]], r2), g: null, roof };
      return { f: choose([['walkup', 45], ['pastel', 30], ['concrete', 25]], r2), g: null, roof };
    }
    if (area < 260) { const shop = mainSt && r2 < 0.5; return { f: shop ? choose([['storefront', 1], ['shops', 1]], r4) : choose([['plantation', 40], ['board', 20], ['cmuhouse', 28], ['pastel', 12]], r2), g: null, roof, pt: shop && pt && area > 40 }; }
    if (mainSt && area < 1500) return { f: o.h > 5.5 ? F.plantation : choose([['storefront', 1], ['shops', 1]], r4), g: o.h > 5.5 ? choose([['storefront', 1], ['shops', 1]], r4) : null, roof, pt };
    if (area > 1800) {
      // (in Waikīkī a big low building is a hotel wing, a shopping arcade or a parking podium, not a corrugated warehouse)
      const wk = this.zones[0]; if (Math.hypot(o.cx - wk.x, o.cz - wk.z) < wk.r) return { f: choose([['concrete', 3], ['hotel', 2], ['modern', 2]], r2), g: choose([['storefront', 1], ['shops', 1]], r4), roof: F.roof_flat || roof };
      return { f: r2 < 0.55 ? F.warehouse : F.cmu, g: null, roof };
    }
    return { f: choose([['cmu', 40], ['shops', 25], ['storefront', 10], ['plantation', 10], ['pastel', 15]], r2), g: null, roof };
  }
  // a street (not a lane, a parking aisle or a highway) within d metres of the kerb
  streetNear(x, z, d) {
    for (const rn of this.w.roadNets()) for (const f of rn.query(x - 25, z - 25, x + 25, z + 25)) {
      const c = rn.ec[f]; if (c < 2 || c > 5 || rn.ea[f] < 0 || (rn.ef[f] & 3)) continue;
      const w = (rn.ew ? rn.ew[f] : RW[c]) / 2 + d, s = rn.es[f], np = rn.np[f], xy = rn.xy;
      for (let i = 0; i < np - 1; i++) {
        const ax = xy[(s + i) * 2], az = xy[(s + i) * 2 + 1], dx = xy[(s + i + 1) * 2] - ax, dz = xy[(s + i + 1) * 2 + 1] - az, l2 = dx * dx + dz * dz || 1e-9;
        let t = ((x - ax) * dx + (z - az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        if (Math.hypot(x - ax - dx * t, z - az - dz * t) < w) return true;
      }
    }
    return false;
  }
  build(cell, tallOnly) {
    const list = this.decode(cell);
    const P = [], N = [], Cc = [], W = [], FL = [], I = [];
    const ox = cell.b[0], oz = cell.b[1];
    const col = new THREE.Color(), roofC = new THREE.Color();
    if (!this.paint) this.paint = PAINT.map(([lo, la, r, hmax, c]) => { const [x, z] = this.w.ll(lo, la); return { x, z, r, hmax, c: new THREE.Color(c) }; });
    this.spots();
    // fl = (layer, ground-floor layer or -1, kind: 0 facade, 1 sloped roof, 2 flat roof, 3 gable)
    let L0 = -1, L1 = -1, KD = 0;
    const vert = (x, y, z, nx, ny, nz, c, u, v, hh) => { P.push(x - ox, y, z - oz); N.push(nx, ny, nz); Cc.push(c.r, c.g, c.b); W.push(u, v, hh); FL.push(L0, L1, KD); return P.length / 3 - 1; };
    const quad = (a, b, c, d) => I.push(a, b, c, a, c, d);
    // a quad wound to face the given normal (its corners are already in P)
    const quadN = (a, b, c, d, nx, ny, nz) => {
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      const e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az, e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
      if ((e1y * e2z - e1z * e2y) * nx + (e1z * e2x - e1x * e2z) * ny + (e1x * e2y - e1y * e2x) * nz >= 0) I.push(a, b, c, a, c, d); else I.push(a, c, b, a, d, c);
    };
    const triN = (p, nx, ny, nz, c) => {
      const [a, b, d] = p.map((q) => vert(q[0], q[1], q[2], nx, ny, nz, c, 0, 0, 0));
      const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]], e2 = [P[d * 3] - P[a * 3], P[d * 3 + 1] - P[a * 3 + 1], P[d * 3 + 2] - P[a * 3 + 2]];
      if ((e1[1] * e2[2] - e1[2] * e2[1]) * nx + (e1[2] * e2[0] - e1[0] * e2[2]) * ny + (e1[0] * e2[1] - e1[1] * e2[0]) * nz >= 0) I.push(a, b, d); else I.push(a, d, b);
    };
    const flatQuad = (p, nx, ny, nz, c) => { const ids = p.map((q) => vert(q[0], q[1], q[2], nx, ny, nz, c, 0, 0, 0)); quadN(ids[0], ids[1], ids[2], ids[3], nx, ny, nz); };
    // a lidded box for rooftop plant: centre, axis (ax, az), half sizes, y range
    const box = (cx, cz, ax, az, hw, hd, y0, y1, c) => {
      const bx = -az, bz = ax, k = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => [cx + ax * hw * s + bx * hd * t, cz + az * hw * s + bz * hd * t]);
      for (let q = 0; q < 4; q++) {
        const p0 = k[q], p1 = k[(q + 1) % 4], ex = p1[0] - p0[0], ez = p1[1] - p0[1], L = Math.hypot(ex, ez) || 1;
        let nx = ez / L, nz = -ex / L; if (((p0[0] + p1[0]) / 2 - cx) * nx + ((p0[1] + p1[1]) / 2 - cz) * nz < 0) { nx = -nx; nz = -nz; }
        flatQuad([[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]]], nx, 0, nz, c.clone().multiplyScalar(0.86 + 0.1 * nx));
      }
      flatQuad(k.map((p) => [p[0], y1, p[1]]), 0, 1, 0, c);
    };
    const ex = [], ez = [], el = [];
    // an upper part with nothing left under it (its podium went for a landmark, or was never mapped) would hang in the
    // air beside the Rainbow Tower: it stands on the ground instead
    if (!cell.grounded) {
      cell.grounded = true;
      const skipped = (o) => this.skip.some(k => spotHit(k, o.cx, o.cz));
      const inside = (q, x, z) => { const P2 = q.pts, n = P2.length / 2; let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { const zi = P2[i * 2 + 1], zj = P2[j * 2 + 1]; if ((zi > z) !== (zj > z) && x < P2[j * 2] + (P2[i * 2] - P2[j * 2]) * (z - zj) / (zi - zj)) c = !c; } return c; };
      for (const o of list) if (o.minh > 0.5 && !skipped(o)) {
        let held = false;
        for (const q of list) if (q !== o && q.h >= o.minh - 1.5 && (q.minh || 0) < o.minh && !skipped(q) && inside(q, o.cx, o.cz)) { held = true; break; }
        if (!held && o.minh > 3 && o.h - o.minh > 8) o.minh = 0;   // (canopies and walkways stay up: they are thin)
      }
    }
    for (const o of list) {
      if (tallOnly && o.h < 16 && o.r < 45) continue;
      if (this.skip.some(k => spotHit(k, o.cx, o.cz))) continue;   // a hand-built landmark stands here
      const tall = o.h > 14;
      const hv = hash2(Math.round(o.hx ?? o.cx), Math.round(o.hz ?? o.cz)), k16 = Math.floor(hv * 16);   // (hx/hz: where a footprint trimmed off the road first stood)
      col.copy(tall ? TALLW[(o.wall + k16) & 7] : WALLS[(o.wall + k16) & 15]);
      rgb565(o.col, roofC);
      if (!tall && o.h < 10) roofC.lerp(ROOFS[Math.floor(hv * 97) & 7], 0.38);   // houses: a bit more of the islands' tin-roof colours
      const pts = o.pts, n = pts.length / 2;
      let area = 0; for (let k = 0; k < n; k++) { const k2 = (k + 1) % n; area += pts[k * 2] * pts[k2 * 2 + 1] - pts[k2 * 2] * pts[k * 2 + 1]; }
      const sgn = area > 0 ? 1 : -1; area = Math.abs(area) / 2;
      let pk = this.pick(o, o.a0 || area, hv, tall);
      for (const pt of this.paint) if (o.h <= pt.hmax && Math.hypot(o.cx - pt.x, o.cz - pt.z) < pt.r) { col.copy(pt.c); if (pk) pk = { f: this.w.art.F.pastel, g: null, roof: pk.roof }; break; }
      if (o.ground > 2700 && pk) { const F = this.w.art.F; col.setRGB(0.9, 0.91, 0.92); pk = { f: F.cmu || F.concrete || pk.f, g: null, roof: F.roof_flat || pk.roof }; }   // the summits' observatory buildings: white metal-clad sheds, not brick walk-ups
      // a storage tank (the tank farms at Barbers Point, Kahului, Hilo): a squat cylinder with a shallow cone, not a box
      if (o.kind === 2 || (o.box && o.roof === 4)) {
        if (tallOnly) continue;
        L0 = -1; L1 = -1; KD = 4;
        let rr = 0; for (let k = 0; k < n; k++) rr += Math.hypot(pts[k * 2] - o.cx, pts[k * 2 + 1] - o.cz) / n;
        if (o.box) rr = Math.min(o.w, o.d) / 2;
        const N = 22, y0 = o.base, y1 = o.top, tc = new THREE.Color(hv < 0.7 ? '#e6e7e3' : '#d8d2c2'), rim = tc.clone().multiplyScalar(0.8);
        for (let k = 0; k < N; k++) {
          const a0 = k / N * Math.PI * 2, a1 = (k + 1) / N * Math.PI * 2, am = (a0 + a1) / 2, nx = Math.cos(am), nz = Math.sin(am), sh = 0.86 + 0.1 * nx;
          const x0 = o.cx + Math.cos(a0) * rr, z0 = o.cz + Math.sin(a0) * rr, x1 = o.cx + Math.cos(a1) * rr, z1 = o.cz + Math.sin(a1) * rr;
          flatQuad([[x0, y0, z0], [x1, y0, z1], [x1, y1 - 0.5, z1], [x0, y1 - 0.5, z0]], nx, 0, nz, tc.clone().multiplyScalar(sh));
          flatQuad([[x0, y1 - 0.5, z0], [x1, y1 - 0.5, z1], [x1, y1, z1], [x0, y1, z0]], nx, 0, nz, rim.clone().multiplyScalar(sh));
          triN([[x0, y1, z0], [x1, y1, z1], [o.cx, y1 + rr * 0.12, o.cz]], nx * 0.12, 1, nz * 0.12, tc);
        }
        continue;
      }
      const barrel = o.box && o.roof === 3 && !tall;   // a hangar: walls of corrugated metal under an arched roof
      if (barrel && pk && this.w.art.F.warehouse) pk = { f: this.w.art.F.warehouse, g: null, roof: this.w.art.F.roof_tin || pk.roof };
      const fA = pk ? pk.f : null;
      const hip = o.box && o.roof >= 1 && o.roof <= 2 && !tall;
      const eave = barrel ? o.ground + Math.max(4, o.h * 0.6) : hip ? o.ground + Math.max(2.6, o.h * 0.7) : o.top;
      const bottom = o.box ? o.base : Math.max(o.base, o.ground + (o.minh || 0));
      // wall runs: split the outline at corners sharper than ~35°, give each run a whole number of bays
      ex.length = ez.length = el.length = 0;
      for (let k = 0; k < n; k++) { const k2 = (k + 1) % n, dx = pts[k2 * 2] - pts[k * 2], dz = pts[k2 * 2 + 1] - pts[k * 2 + 1], L = Math.hypot(dx, dz) || 1e-6; ex.push(dx / L); ez.push(dz / L); el.push(L); }
      let s0 = 0; for (let k = 0; k < n; k++) { const p = (k - 1 + n) % n; if (ex[p] * ex[k] + ez[p] * ez[k] < 0.82) { s0 = k; break; } }
      const bw = fA ? fA.bw : 3, fh = fA ? fA.fh : 3;
      const hs = eave - o.ground, nF = Math.max(1, Math.round(hs / fh)), vS = nF / Math.max(hs, 0.5);
      L0 = fA ? fA.i : -1; L1 = pk && pk.g && nF >= 1 ? pk.g.i : -1; KD = fA ? 0 : 3;
      let runStart = 0, runLen = 0;
      const runs = [];
      for (let i = 0; i < n; i++) {
        const kk = (s0 + i) % n, p = (kk - 1 + n) % n;
        if (i > 0 && ex[p] * ex[kk] + ez[p] * ez[kk] < 0.82) { runs.push([runStart, i, runLen]); runStart = i; runLen = 0; }
        runLen += el[kk];
      }
      runs.push([runStart, n, runLen]);
      for (const [i0, i1, Lr] of runs) {
        const sc = Math.max(1, Math.round(Lr / bw)) / Lr;
        let pos = 0;
        for (let i = i0; i < i1; i++) {
          const kk = (s0 + i) % n, k2 = (kk + 1) % n;
          const x0 = pts[kk * 2], z0 = pts[kk * 2 + 1], x1 = pts[k2 * 2], z1 = pts[k2 * 2 + 1];
          const dx = x1 - x0, dz = z1 - z0, L = el[kk];
          const nx = sgn * dz / L, nz = -sgn * dx / L;
          const cc = col.clone().multiplyScalar(0.92 + 0.08 * nx);
          const u0 = pos * sc, u1 = (pos + L) * sc; pos += L;
          const vb = (bottom - o.ground) * vS, vt = hs * vS;
          const a = vert(x0, bottom, z0, nx, 0, nz, cc, u0, vb, hv), b = vert(x1, bottom, z1, nx, 0, nz, cc, u1, vb, hv);
          const c = vert(x1, eave, z1, nx, 0, nz, cc, u1, vt, hv), d = vert(x0, eave, z0, nx, 0, nz, cc, u0, vt, hv);
          const ok = Math.sign((-dz * (eave - bottom)) * nx + (dx * (eave - bottom)) * nz) > 0;
          if (ok) quad(a, b, c, d); else quad(a, d, c, b);
        }
      }
      const F = this.w.art && this.w.art.F;
      if (!tallOnly && pk && F && (pk.g || pk.f === F.storefront || pk.f === F.shops)) {
        L0 = -1; L1 = -1; KD = 4;
        const ay = o.ground + Math.min(3.1, Math.max(2.6, fh * 0.95)), dep = 1.25, drop = 0.35, mg = 0.3;
        let kl = 0; for (let k = 1; k < n; k++) if (el[k] > el[kl]) kl = k;   // one awning, over the longest (street) front
        // plantation-town main street: the front that faces the street (not just the longest) gets a tin lanai roof on
        // posts over the sidewalk, and a small shop a false front standing up past its roof
        let kf = -1;
        if (pk.pt) for (let k = 0, bl = 0; k < n; k++) {
          if (el[k] < 5 || el[k] <= bl) continue;
          const k2 = (k + 1) % n, mx = (pts[k * 2] + pts[k2 * 2]) / 2 + sgn * ez[k] * 4, mz = (pts[k * 2 + 1] + pts[k2 * 2 + 1]) / 2 - sgn * ex[k] * 4;
          if (this.streetNear(mx, mz, 7)) { kf = k; bl = el[k]; }
        }
        if (kf >= 0) {
          const k = kf, k2 = (k + 1) % n, nx = sgn * ez[k], nz = -sgn * ex[k], L = el[k], g0 = o.ground;
          const cx = (pts[k * 2] + pts[k2 * 2]) / 2, cz = (pts[k * 2 + 1] + pts[k2 * 2 + 1]) / 2;
          const TIN = ['#7f8784', '#62785a', '#8c4a3a', '#7f8784'], POST = ['#efe9dc', '#e6dcc4', '#f2efe6'], SIGN = ['#f1ead6', '#3d6b4f', '#9b3a2f', '#efe3b8', '#3f5a78'];
          const tin = new THREE.Color(TIN[Math.floor(hv * 53) % 4]), post = new THREE.Color(POST[Math.floor(hv * 37) % 3]), sign = new THREE.Color(SIGN[Math.floor(hv * 71) % 5]);
          if (L <= 20) {   // (a long block — a strip of shops under one roof — keeps its roofline)
            const top = Math.max(eave + 1.5, o.top + 0.35) + (hv * 977 % 1) * 0.5;   // the false front, boarded, with corner boards and a cornice
            box(cx + nx * 0.12, cz + nz * 0.12, ex[k], ez[k], L / 2 + 0.05, 0.12, eave - 0.3, top, col.clone().multiplyScalar(1.04));
            box(cx + nx * 0.3, cz + nz * 0.3, ex[k], ez[k], Math.min(L / 2 - 0.7, L * 0.34), 0.06, top - 1.1, top - 0.3, sign);   // the sign board
            box(cx + nx * 0.12, cz + nz * 0.12, ex[k], ez[k], L / 2 + 0.18, 0.22, top, top + 0.18, post);                        // cornice
            box(cx + nx * 0.14, cz + nz * 0.14, ex[k], ez[k], L / 2 + 0.1, 0.18, eave - 0.3, eave - 0.1, post);                  // belt board
            for (const sd of [-1, 1]) box(cx + ex[k] * sd * (L / 2 - 0.12) + nx * 0.14, cz + ez[k] * sd * (L / 2 - 0.12) + nz * 0.14, ex[k], ez[k], 0.16, 0.16, eave - 0.3, top, post);   // corner boards
          }
          const ay2 = g0 + 3.3, dep = 2.6, drop = 0.3;
          const x0 = pts[k * 2], z0 = pts[k * 2 + 1], x1 = pts[k2 * 2], z1 = pts[k2 * 2 + 1];
          const q = [[x0, ay2, z0], [x1, ay2, z1], [x1 + nx * dep, ay2 - drop, z1 + nz * dep], [x0 + nx * dep, ay2 - drop, z0 + nz * dep]], l = Math.hypot(drop, dep);
          flatQuad(q, nx * drop / l, dep / l, nz * drop / l, tin);
          flatQuad(q, -nx * drop / l, -dep / l, -nz * drop / l, post.clone().multiplyScalar(0.7));
          flatQuad([q[3], q[2], [q[2][0], ay2 - drop - 0.25, q[2][2]], [q[3][0], ay2 - drop - 0.25, q[3][2]]], nx, 0, nz, post);   // fascia
          const np = Math.max(2, Math.round(L / 3.2) + 1);
          for (let i = 0; i < np; i++) { const t = 0.15 + (L - 0.3) * i / (np - 1), px = x0 + ex[k] * t + nx * (dep - 0.15), pz = z0 + ez[k] * t + nz * (dep - 0.15); box(px, pz, ex[k], ez[k], 0.08, 0.08, g0 - 0.2, ay2 - drop, post); }
        } else
        for (let k = kl; k === kl && el[k] >= 4; k++) {
          const k2 = (k + 1) % n, nx = sgn * ez[k], nz = -sgn * ex[k], c = AWN[(Math.floor(hv * 61) + k) % AWN.length];
          const x0 = pts[k * 2] + ex[k] * mg, z0 = pts[k * 2 + 1] + ez[k] * mg, x1 = pts[k2 * 2] - ex[k] * mg, z1 = pts[k2 * 2 + 1] - ez[k] * mg;
          const q = [[x0, ay, z0], [x1, ay, z1], [x1 + nx * dep, ay - drop, z1 + nz * dep], [x0 + nx * dep, ay - drop, z0 + nz * dep]];
          const l = Math.hypot(drop, dep);
          flatQuad(q, nx * drop / l, dep / l, nz * drop / l, c);
          flatQuad(q, -nx * drop / l, -dep / l, -nz * drop / l, c.clone().multiplyScalar(0.55));
          flatQuad([q[3], q[2], [q[2][0], ay - drop - 0.28, q[2][2]], [q[3][0], ay - drop - 0.28, q[3][2]]], nx, 0, nz, c.clone().multiplyScalar(0.9));
        }
      }
      if (barrel) {
        // an arched roof over the long axis, arched end walls, and a big sliding door in each end
        const LW = o.w >= o.d, hl = (LW ? o.w : o.d) / 2 + 0.3, hsp = (LW ? o.d : o.w) / 2, he = hl - 0.3;
        const ax = LW ? o.ux : -o.uz, az = LW ? o.uz : o.ux, px = -az, pz = ax, rise = Math.max(1.5, o.top - eave), N = 10;
        const prof = []; for (let k = 0; k <= N; k++) { const t = Math.PI * k / N; prof.push([-Math.cos(t) * hsp, eave + Math.sin(t) * rise, t]); }
        L0 = pk ? pk.roof.i : -1; L1 = -1; KD = pk ? 2 : 3;
        const cc = roofC.clone().multiplyScalar(0.95);
        for (let k = 0; k < N; k++) {
          const [s0, y0] = prof[k], [s1, y1] = prof[k + 1], tm = (prof[k][2] + prof[k + 1][2]) / 2;
          let nh = -Math.cos(tm) / hsp, nv = Math.sin(tm) / rise; const nl = Math.hypot(nh, nv) || 1; nh /= nl; nv /= nl;
          flatQuad([[o.cx - ax * hl + px * s0, y0, o.cz - az * hl + pz * s0], [o.cx + ax * hl + px * s0, y0, o.cz + az * hl + pz * s0], [o.cx + ax * hl + px * s1, y1, o.cz + az * hl + pz * s1], [o.cx - ax * hl + px * s1, y1, o.cz - az * hl + pz * s1]], px * nh, nv, pz * nh, cc);
        }
        L0 = -1; L1 = -1; KD = 3;
        for (const sd of [-1, 1]) {
          const ex0 = o.cx + ax * he * sd, ez0 = o.cz + az * he * sd;
          for (let k = 0; k < N; k++) triN([[ex0 + px * prof[k][0], prof[k][1], ez0 + pz * prof[k][0]], [ex0 + px * prof[k + 1][0], prof[k + 1][1], ez0 + pz * prof[k + 1][0]], [ex0, eave, ez0]], ax * sd, 0, az * sd, col);
          if (tallOnly) continue;
          const dw = hsp * 0.8, dh = (eave - o.ground) * 0.9, dx0 = ex0 + ax * sd * 0.08, dz0 = ez0 + az * sd * 0.08;
          KD = 4;
          flatQuad([[dx0 - px * dw, o.ground, dz0 - pz * dw], [dx0 + px * dw, o.ground, dz0 + pz * dw], [dx0 + px * dw, o.ground + dh, dz0 + pz * dw], [dx0 - px * dw, o.ground + dh, dz0 - pz * dw]], ax * sd, 0, az * sd, DOOR);
          for (let m = 1; m < 6; m++) { const t = -dw + 2 * dw * m / 6, sx = dx0 + ax * sd * 0.03 + px * t, sz = dz0 + az * sd * 0.03 + pz * t; flatQuad([[sx - px * 0.09, o.ground, sz - pz * 0.09], [sx + px * 0.09, o.ground, sz + pz * 0.09], [sx + px * 0.09, o.ground + dh, sz + pz * 0.09], [sx - px * 0.09, o.ground + dh, sz - pz * 0.09]], ax * sd, 0, az * sd, SEAM); }
          KD = 3;
        }
      } else if (hip) {
        const rise = Math.min(3.2, Math.max(1.2, o.h * 0.3));
        const L = o.w >= o.d, hl = (L ? o.w : o.d) / 2, hs2 = (L ? o.d : o.w) / 2;
        const ax = L ? o.ux : -o.uz, az = L ? o.uz : o.ux; // ridge axis
        const rl = o.roof === 2 ? hl : Math.max(0, hl - hs2);
        const top = eave + rise;
        const r0 = [o.cx - ax * rl, top, o.cz - az * rl], r1 = [o.cx + ax * rl, top, o.cz + az * rl];
        const cs = []; for (let q = 0; q < 4; q++) cs.push([pts[q * 2], eave, pts[q * 2 + 1]]);
        // overhang: corners pushed out (hips all round, gables only off the eave sides) and dropped a little
        const ov = tallOnly ? 0 : 0.55, dr = tallOnly ? 0 : 0.18, px = -az, pz = ax;
        const cs2 = cs.map((c) => {
          const dx = c[0] - o.cx, dz = c[2] - o.cz, sa = Math.sign(dx * ax + dz * az), sp = Math.sign(dx * px + dz * pz);
          const ea = o.roof === 2 ? 0 : sa * ov;
          return [c[0] + ax * ea + px * sp * ov, eave - dr, c[2] + az * ea + pz * sp * ov];
        });
        const soff = col.clone().multiplyScalar(0.62);
        for (let q = 0; q < 4; q++) {
          const p0 = cs[q], p1 = cs[(q + 1) % 4], p0e = cs2[q], p1e = cs2[(q + 1) % 4];
          const mx = (p0[0] + p1[0]) / 2 - o.cx, mz = (p0[2] + p1[2]) / 2 - o.cz;
          const along = Math.abs(mx * ax + mz * az) > Math.abs(-mx * az + mz * ax) * (rl > 0 ? 1.0001 : 1);
          let tri;
          const gableEnd = o.roof === 2 && along;
          if (along) { const r = (mx * ax + mz * az) > 0 ? r1 : r0; tri = gableEnd ? [p0, p1, r] : [p0e, p1e, r]; }
          else { const rA = ((p1[0] - o.cx) * ax + (p1[2] - o.cz) * az) > 0 ? r1 : r0; const rB = rA === r1 ? r0 : r1; tri = [p0e, p1e, rA, rB]; }
          const e1 = [tri[1][0] - tri[0][0], tri[1][1] - tri[0][1], tri[1][2] - tri[0][2]], e2 = [tri[2][0] - tri[0][0], tri[2][1] - tri[0][1], tri[2][2] - tri[0][2]];
          let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
          const flip = ny < 0; if (flip) { nx = -nx; ny = -ny; nz = -nz; }
          const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
          if (o.roof === 2 && along) { // gable end: wall-coloured vertical triangle, painted siding
            L0 = -1; L1 = -1; KD = 3;
            const cc = col.clone();
            const ia = vert(tri[0][0], tri[0][1], tri[0][2], nx, ny, nz, cc, 0, 0, hv), ib = vert(tri[1][0], tri[1][1], tri[1][2], nx, ny, nz, cc, 0, 0, hv), ic = vert(tri[2][0], tri[2][1], tri[2][2], nx, ny, nz, cc, 0, 0, hv);
            if (flip) I.push(ia, ic, ib); else I.push(ia, ib, ic);
            // the overhanging roof's end, seen edge-on in the gable plane
            if (ov > 0) { KD = 4; triN([p0, p0e, tri[2]], nx, ny, nz, soff); triN([p1, p1e, tri[2]], nx, ny, nz, soff); }
            continue;
          }
          L0 = pk ? pk.roof.i : -1; L1 = -1; KD = pk ? 1 : 3;
          const cc = roofC.clone().multiplyScalar(0.85 + 0.25 * Math.max(0, ny * 0.6 + nx * 0.3));
          const ids = tri.map(p => vert(p[0], p[1], p[2], nx, ny, nz, cc, 0, 0, hv));
          if (ids.length === 3) { if (flip) I.push(ids[0], ids[2], ids[1]); else I.push(ids[0], ids[1], ids[2]); }
          else { if (flip) I.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]); else I.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]); }
        }
      } else {
        const v2 = []; for (let q = 0; q < n; q++) v2.push(new THREE.Vector2(pts[q * 2], pts[q * 2 + 1]));
        let tris; try { tris = THREE.ShapeUtils.triangulateShape(v2, []); } catch (e) { tris = []; }
        L0 = pk ? pk.roof.i : -1; L1 = -1; KD = pk ? 2 : 3;
        const cc = roofC.clone().multiplyScalar(0.95);
        const base = P.length / 3;
        for (let q = 0; q < n; q++) vert(pts[q * 2], eave, pts[q * 2 + 1], 0, 1, 0, cc, 0, 0, hv);
        for (const t of tris) {
          const ax = pts[t[0] * 2], az = pts[t[0] * 2 + 1], bx = pts[t[1] * 2], bz = pts[t[1] * 2 + 1], cx = pts[t[2] * 2], cz = pts[t[2] * 2 + 1];
          const y = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
          if (y > 0) I.push(base + t[0], base + t[1], base + t[2]); else I.push(base + t[0], base + t[2], base + t[1]);
        }
        // a roof held up off the ground (a drive-through or gas-station canopy, a porte-cochère, a covered walk): its ceiling,
        // and, on the small low ones, square posts at the corners
        if (!tallOnly && bottom > o.ground + 2.5) {
          L0 = -1; L1 = -1; KD = 4;
          const b2 = P.length / 3;
          for (let q = 0; q < n; q++) vert(pts[q * 2], bottom, pts[q * 2 + 1], 0, -1, 0, SOFFIT, 0, 0, hv);
          for (const t of tris) {
            const ax = pts[t[0] * 2], az = pts[t[0] * 2 + 1], bx = pts[t[1] * 2], bz = pts[t[1] * 2 + 1], cx = pts[t[2] * 2], cz = pts[t[2] * 2 + 1];
            const y = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
            if (y > 0) I.push(b2 + t[0], b2 + t[2], b2 + t[1]); else I.push(b2 + t[0], b2 + t[1], b2 + t[2]);
          }
          if (area < 900 && o.h < 12) {
            const face = (x0, z0, x1, z1, nx, nz) => {
              const a = vert(x0, o.ground - 0.3, z0, nx, 0, nz, POST, 0, 0, hv), b = vert(x1, o.ground - 0.3, z1, nx, 0, nz, POST, 0, 0, hv);
              const c = vert(x1, bottom, z1, nx, 0, nz, POST, 0, 0, hv), d = vert(x0, bottom, z0, nx, 0, nz, POST, 0, 0, hv);
              if (-(z1 - z0) * nx + (x1 - x0) * nz > 0) quad(a, b, c, d); else quad(a, d, c, b);
            };
            const at = []; for (let k = 0; k < n; k++) { const p = (k - 1 + n) % n; if (ex[p] * ex[k] + ez[p] * ez[k] < 0.82) at.push(k); }
            if (at.length < 3) { at.length = 0; for (let k = 0; k < 4; k++) at.push(Math.floor(k * n / 4)); }
            const s = 0.17;
            for (const k of at.slice(0, 8)) {
              let px = pts[k * 2], pz = pts[k * 2 + 1]; const dx = o.cx - px, dz = o.cz - pz, dl = Math.hypot(dx, dz) || 1; px += dx / dl * 0.5; pz += dz / dl * 0.5;
              face(px + s, pz - s, px + s, pz + s, 1, 0); face(px - s, pz + s, px - s, pz - s, -1, 0); face(px + s, pz + s, px - s, pz + s, 0, 1); face(px - s, pz - s, px + s, pz - s, 0, -1);
            }
          }
        }
        // parapet: a capped rim around the roof edge, a plain band above the facade
        if (!tallOnly && n <= 24 && (tall || (o.h > 7 && area > 600))) {
          const ph = tall ? 1.1 : 0.8, t = 0.3, top = eave + ph, pc = col.clone().multiplyScalar(0.97), inner = [];
          L0 = -1; L1 = -1; KD = 4;
          for (let k = 0; k < n; k++) {
            const p = (k - 1 + n) % n, n0x = sgn * ez[p], n0z = -sgn * ex[p], n1x = sgn * ez[k], n1z = -sgn * ex[k];
            const den = Math.max(0.35, 1 + n0x * n1x + n0z * n1z);
            inner.push([pts[k * 2] - t * (n0x + n1x) / den, pts[k * 2 + 1] - t * (n0z + n1z) / den]);
          }
          for (let k = 0; k < n; k++) {
            const k2 = (k + 1) % n, nx = sgn * ez[k], nz = -sgn * ex[k], i0 = inner[k], i1 = inner[k2];
            const x0 = pts[k * 2], z0 = pts[k * 2 + 1], x1 = pts[k2 * 2], z1 = pts[k2 * 2 + 1];
            flatQuad([[x0, eave, z0], [x1, eave, z1], [x1, top, z1], [x0, top, z0]], nx, 0, nz, pc.clone().multiplyScalar(0.92 + 0.08 * nx));
            flatQuad([[x0, top, z0], [x1, top, z1], [i1[0], top, i1[1]], [i0[0], top, i0[1]]], 0, 1, 0, pc.clone().multiplyScalar(1.04));
          }
        }
        // rooftop plant on towers: a lift/stair core and a few a/c units, along the footprint's long axis
        if (!tallOnly && tall && area > 400) {
          L0 = -1; L1 = -1; KD = 4;
          let li = 0; for (let k = 1; k < n; k++) if (el[k] > el[li]) li = k;
          const ax = ex[li], az = ez[li], bx = -az, bz = ax;
          let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
          for (let k = 0; k < n; k++) { const dx = pts[k * 2] - o.cx, dz = pts[k * 2 + 1] - o.cz, a = dx * ax + dz * az, b = dx * bx + dz * bz; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
          const ac = (a0 + a1) / 2, bc = (b0 + b1) / 2, Ah = (a1 - a0) / 2, Bh = (b1 - b0) / 2;
          const at = (fa, fb) => [o.cx + ax * (ac + fa * Ah) + bx * (bc + fb * Bh), o.cz + az * (ac + fa * Ah) + bz * (bc + fb * Bh)];
          const [hx, hz] = at((hv - 0.5) * 0.4, ((hv * 7) % 1 - 0.5) * 0.3);
          if (pip(hx, hz, pts)) box(hx, hz, ax, az, Math.min(5, Ah * 0.28), Math.min(3.5, Bh * 0.3), eave, eave + 3.2, PLANT[Math.floor(hv * 13) % PLANT.length]);
          for (let j = 0; j < 3; j++) {
            const r = (hv * (17 + j * 31)) % 1, [ux, uz] = at(r * 1.3 - 0.65, ((r * 9.7) % 1) * 1.3 - 0.65);
            if (pip(ux, uz, pts)) box(ux, uz, ax, az, 0.9, 0.6, eave, eave + 1.2, PLANT[(j + 1) % PLANT.length]);
          }
        }
      }
    }
    if (!P.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
    geo.setAttribute('wuv', new THREE.Float32BufferAttribute(W, 3));
    geo.setAttribute('fl', new THREE.Float32BufferAttribute(FL, 3));
    geo.setIndex(P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(I, 1) : new THREE.Uint16BufferAttribute(I, 1));
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, this.mat); m.castShadow = m.receiveShadow = true; m.position.set(ox, 0, oz); m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  }
  update(dt, cam, focus) {
    this.u.uNight.value = this.w.sky.night;
    const S = this.w.sky; this.u.uSkyRef.value.copy(S.horizon).lerp(S.zenith, 0.45).multiplyScalar(0.9);
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.4;
      const want = [];
      for (const c of this.cells.values()) {
        const mx = (c.b[0] + c.b[2]) / 2, mz = (c.b[1] + c.b[3]) / 2;
        const d = Math.hypot(mx - cam.x, mz - cam.z) - CS * 0.7;
        const near = d < this.R, far = d < this.Rfar;
        c.wantNear = near; c.wantFar = far && !near; c.d = d;
        if ((near && !c.mesh) || (c.wantFar && !c.tall)) want.push(c);
        if (!near && c.mesh && d > this.R + 1500) { this.group.remove(c.mesh); if (c.mesh.geometry) c.mesh.geometry.dispose(); c.mesh = null; }
        if (!far && c.tall && d > this.Rfar + 2000) { this.group.remove(c.tall); if (c.tall.geometry) c.tall.geometry.dispose(); c.tall = null; }
        if (!near && !far && c.dec && d > this.R + 4000) c.dec = null;
      }
      want.sort((a, b) => a.d - b.d); this.queue = want;
    }
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < 6) {
      const c = this.queue.shift();
      if (c.wantNear && !c.mesh) { c.mesh = this.build(c, false) || new THREE.Group(); this.group.add(c.mesh); }
      else if (c.wantFar && !c.tall) { c.tall = this.build(c, true) || new THREE.Group(); this.group.add(c.tall); }
    }
    for (const c of this.cells.values()) {
      if (c.mesh) c.mesh.visible = !!c.wantNear;
      if (c.tall) c.tall.visible = !!c.wantFar || (!!c.wantNear && !c.mesh);
    }
  }
  cellsIn(x0, z0, x1, z1) {
    const P = this.w.P, n = 16384, out = [];
    const cx0 = Math.floor((x0 / P.K + P.MX0) * n), cx1 = Math.floor((x1 / P.K + P.MX0) * n), cy0 = Math.floor((z0 / P.K + P.MY0) * n), cy1 = Math.floor((z1 / P.K + P.MY0) * n);
    for (let x = cx0; x <= cx1; x++) for (let y = cy0; y <= cy1; y++) { const c = this.cells.get(x * 65536 + y); if (c) out.push(c); }
    return out;
  }
  // buildings per hectare inside a square (towns get sidewalks, street lights, avenue palms)
  density(x0, z0, size) {
    let n = 0;
    for (const c of this.cellsIn(x0, z0, x0 + size, z0 + size)) for (const o of this.decode(c)) if (o.cx >= x0 && o.cx < x0 + size && o.cz >= z0 && o.cz < z0 + size) n++;
    return n / (size * size / 1e4);
  }
  // footprints into terrain textures (crisp roofs from the air, keeps trees off buildings)
  drawFootprints(ctx, x0, z0, size, px) {
    const sc = px / size;
    for (const c of this.cellsIn(x0 - 50, z0 - 50, x0 + size + 50, z0 + size + 50)) {
      const list = this.decode(c);
      const col = new THREE.Color();
      for (const o of list) {
        if (o.cx + o.r < x0 || o.cx - o.r > x0 + size || o.cz + o.r < z0 || o.cz - o.r > z0 + size) continue;
        rgb565(o.col, col);
        ctx.fillStyle = 'rgb(' + (col.r * 235 | 0) + ',' + (col.g * 235 | 0) + ',' + (col.b * 235 | 0) + ')';
        ctx.beginPath();
        for (let k = 0; k < o.pts.length; k += 2) { const X = (o.pts[k] - x0) * sc, Y = (o.pts[k + 1] - z0) * sc; if (k) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }
        ctx.closePath(); ctx.fill();
      }
    }
  }
  // footprints overlapping a box, for placing many small things at once (test each against this short list with inFootprint)
  footprintsIn(x0, z0, x1, z1) {
    const out = [];
    for (const c of this.cellsIn(x0 - 60, z0 - 60, x1 + 60, z1 + 60)) for (const o of this.decode(c)) if (o.cx + o.r >= x0 && o.cx - o.r <= x1 && o.cz + o.r >= z0 && o.cz - o.r <= z1) out.push(o);
    return out;
  }
  // the footprints the hand-built landmarks stand in for (a box round a point, or a lon/lat outline: poly). walk: an open
  // place (a ballpark, a field, an amphitheatre) — its footprint neither blocks you nor holds a roof up (v92: the Les
  // Murakami Stadium outline would have stood an invisible 160 m block over the ballfield)
  spots() {
    if (!this.skip) { this.skip = LANDMARK_SPOTS.map(l => { if (l.poly) { const P = l.poly.map(p => this.w.ll(...p)), xs = P.map(p => p[0]), zs = P.map(p => p[1]); return { P, b: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], walk: !!l.walk }; } const [x, z] = this.w.ll(...l.at); return { x, z, r: l.r, walk: !!l.walk }; }); this.open = this.skip.filter(k => k.walk); }
    return this.skip;
  }
  // circle-vs-building collision; returns {nx,nz,depth,top} or null
  // force: decode cells that haven't been built yet (for placing things far from the camera)
  collide(x, z, r, y, force = false) {
    this.spots(); let best = null;
    for (const c of this.cellsIn(x - r - 60, z - r - 60, x + r + 60, z + r + 60)) {
      if (!force && !c.dec && !c.mesh) continue;
      for (const o of this.decode(c)) {
        if (Math.abs(o.cx - x) > o.r + r || Math.abs(o.cz - z) > o.r + r) continue;
        if (this.open.length && this.open.some(k => spotHit(k, o.cx, o.cz))) continue;
        if (y !== undefined && (y > o.top + 0.3 || y < o.base - 3 || (o.minh > 3 && y + 2.4 < o.ground + o.minh))) continue;   // under a raised canopy (drive-throughs, porte-cochères)
        const res = circlePoly(x, z, r, o.pts);
        if (res && (!best || res.depth > best.depth)) { res.top = o.top; res.o = o; best = res; }
      }
    }
    return best;
  }
  // the highest roof straight over (x, z), -1e9 if none (force: decode cells not built yet — a far helipad's roof)
  roofAt(x, z, force = false) {
    this.spots(); let top = -1e9;
    for (const c of this.cellsIn(x - 1, z - 1, x + 1, z + 1)) {
      if (!force && !c.dec && !c.mesh) continue;
      for (const o of this.decode(c)) { if (Math.abs(o.cx - x) > o.r || Math.abs(o.cz - z) > o.r) continue; if (this.open.length && this.open.some(k => spotHit(k, o.cx, o.cz))) continue; if (pip(x, z, o.pts) && o.top > top) top = o.top; }
    }
    return top;
  }
}
// is (x, z) in a landmark spot: inside its outline, or within its box
function spotHit(k, x, z) {
  if (!k.P) return Math.abs(x - k.x) < k.r && Math.abs(z - k.z) < k.r;
  if (x < k.b[0] || x > k.b[2] || z < k.b[1] || z > k.b[3]) return false;
  let c = false; const P = k.P; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; }
  return c;
}
function pip(x, z, p) {
  let inside = false; const n = p.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) { const xi = p[i * 2], zi = p[i * 2 + 1], xj = p[j * 2], zj = p[j * 2 + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside; }
  return inside;
}
// a quick tester over the footprints of one square (x0, z0, size): (x, z, pad) => footprint or null, binned on a grid so
// each test only looks at the few buildings near it (a downtown tile has hundreds)
export function footprintTester(list, x0, z0, size, maxPad = 1.2, G = 16) {
  if (!list.length) return () => null;
  const gs = size / G, bins = Array.from({ length: G * G }, () => []), cl = (v) => Math.max(0, Math.min(G - 1, Math.floor(v)));
  for (const o of list) {
    const i0 = cl((o.cx - o.r - maxPad - x0) / gs), i1 = cl((o.cx + o.r + maxPad - x0) / gs), j0 = cl((o.cz - o.r - maxPad - z0) / gs), j1 = cl((o.cz + o.r + maxPad - z0) / gs);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) bins[j * G + i].push(o);
  }
  return (x, z, pad = 0) => { const L = bins[cl((z - z0) / gs) * G + cl((x - x0) / gs)]; return L.length ? inFootprint(L, x, z, pad) : null; };
}
// is (x, z) inside one of these footprints, or within pad of its walls? (trees, lamps and benches were landing inside
// buildings: the satellite pixel under a beige roof reads as sand, a kerb runs right along a downtown wall)
export function inFootprint(list, x, z, pad = 0) {
  for (const o of list) {
    if (Math.abs(o.cx - x) > o.r + pad || Math.abs(o.cz - z) > o.r + pad) continue;
    if (pad > 0 ? circlePoly(x, z, pad, o.pts) : pip(x, z, o.pts)) return o;
  }
  return null;
}
function circlePoly(x, z, r, p) {
  const n = p.length / 2; let bd = 1e9, bx = 0, bz = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], dx = p[j * 2] - ax, dz = p[j * 2 + 1] - az, L2 = dx * dx + dz * dz || 1e-9;
    let t = ((x - ax) * dx + (z - az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + dx * t, qz = az + dz * t, d = Math.hypot(x - qx, z - qz);
    if (d < bd) { bd = d; bx = qx; bz = qz; }
  }
  const inside = pip(x, z, p);
  if (!inside && bd >= r) return null;
  let nx = x - bx, nz = z - bz; const l = Math.hypot(nx, nz) || 1e-6; nx /= l; nz /= l;
  if (inside) { nx = -nx; nz = -nz; return { nx, nz, depth: r + bd }; }
  return { nx, nz, depth: r - bd };
}
