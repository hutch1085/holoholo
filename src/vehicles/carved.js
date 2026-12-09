// Vehicle bodies carved from Gemini blueprint sheets (side/front/top views -> visual hull -> coloured mesh).
// Loaded once at start-up; models.js uses them when present and falls back to the hand-built bodies otherwise.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fetchPNG } from '../core.js';
import { ENV } from '../world/env.js';

export const CARVED = {};

export async function loadCarved(names = ['heli']) {      // boat is modelled in code; bike bodywork comes from bike_prof.json
  const prof = fetch('art/veh/bike_prof.json').then(r => r.ok ? r.json() : null).then(P => { if (P) CARVED.bikeProf = profileGeometry(P); }).catch(e => console.warn('bike profile', e));
  await Promise.all([prof, ...names.map(async (n) => {
    try {
      const buf = (await fetchPNG('art/veh/' + n + '.png', 0)).slice().buffer, dv = new DataView(buf);   // model bytes packed in a PNG container
      const hl = dv.getUint32(0, true), hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
      let o = 4 + hl;
      const pos = new Float32Array(buf.slice(o, o + hdr.nv * 12)); o += hdr.nv * 12;
      const col = new Uint8Array(buf.slice(o, o + hdr.nv * 3)); o += hdr.nv * 3;
      const paint = new Uint8Array(buf.slice(o, o + hdr.nv)); o += hdr.nv;
      const idx = hdr.i32 ? new Uint32Array(buf.slice(o, o + hdr.nf * 12)) : new Uint16Array(buf.slice(o, o + hdr.nf * 6));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
      g.setAttribute('paint', new THREE.BufferAttribute(paint, 1, true));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
      CARVED[n] = { geo: g, hdr };
    } catch (e) { console.warn('carved model failed', n, e); }
  })]);
}

// zone material: the model's 'paint' byte marks clean material zones (1 paint, .63 glass, .38 metal, .19 dark, 0 white trim).
// Paint takes the garage colour; glass and paint are glossy and reflect the sky (see world/env.js).
export function carvedMaterial(paintHex, refHex, finish = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.04, ...finish });
  const u = { uPaint: { value: new THREE.Color(paintHex) } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float paint; varying float vPaint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint = paint;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uPaint; varying float vPaint;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float zP = step(0.8, vPaint), zG = step(0.5, vPaint) - zP, zM = step(0.3, vPaint) - step(0.5, vPaint), zD = step(0.12, vPaint) - step(0.3, vPaint);
        diffuseColor.rgb = mix(diffuseColor.rgb, uPaint, zP);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(mix(mix(roughnessFactor, 0.24, zP), 0.04, zG), 0.3, zM), 0.6, zD);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(mix(mix(metalnessFactor, 0.05, zP), 0.0, zG), 0.75, zM);`);
  };
  m.customProgramCacheKey = () => 'carved-v2';
  m.userData.setPaint = (hex) => u.uPaint.value.set(hex);
  return ENV.use(m, 1.0);
}

// Motorcycle bodywork: the side-drawing outline (with its frame gaps) extruded with rounded edges, pinched to the
// top drawing's width profile, coloured from the drawing's clean material-zone map. Crisp panels, no lumps.
const ZC = { p: ['#cf2b29', 1.0], g: ['#121a22', 0.627], m: ['#8e939a', 0.376], d: ['#1c1d20', 0.188], w: ['#ebeced', 0.0] };
function profileGeometry(P) {
  const V2 = (p) => new THREE.Vector2(p[0], p[1]);
  const shape = new THREE.Shape(P.outer.map(V2));
  for (const h of P.holes) shape.holes.push(new THREE.Path(h.map(V2)));
  const w0 = 0.12, bt = 0.045;
  let g = new THREE.ExtrudeGeometry(shape, { depth: 2 * w0, bevelEnabled: true, bevelThickness: bt, bevelSize: 0.022, bevelSegments: 3, curveSegments: 1, steps: 1 });
  const pos = g.attributes.position, n = pos.count, W = P.wprof;
  const hwAt = (z) => { if (z <= W[0][0]) return W[0][1]; for (let i = 1; i < W.length; i++) if (z <= W[i][0]) { const t = (z - W[i - 1][0]) / (W[i][0] - W[i - 1][0]); return W[i - 1][1] + (W[i][1] - W[i - 1][1]) * t; } return W[W.length - 1][1]; };
  for (let i = 0; i < n; i++) {
    const u = pos.getX(i), v = pos.getY(i), e = pos.getZ(i);
    pos.setXYZ(i, -(e - w0) / (w0 + bt) * Math.max(0.06, hwAt(u)), v, u);     // proper rotation (keeps winding): x=-e, z=u
  }
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = toCreasedNormals(g, Math.PI / 4);
  const Z = P.zmap, rows = Z.rows, H = rows.length, Wd = rows[0].length;
  const zoneAt = (z, y) => {
    const c0 = Math.round((z - Z.z0) / Z.dz), r0 = Math.round((Z.y0 - y) / Z.dy);
    for (let rad = 0; rad <= 3; rad++) for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) {
      const r = r0 + dr, c = c0 + dc; if (r < 0 || c < 0 || r >= H || c >= Wd) continue; const ch = rows[r][c]; if (ch !== '.') return ch;
    }
    return 'p';
  };
  const p2 = g.attributes.position, m = p2.count, col = new Float32Array(m * 3), pt = new Float32Array(m), C = new THREE.Color();
  for (let i = 0; i < m; i++) { const zc = ZC[zoneAt(p2.getZ(i), p2.getY(i))]; C.set(zc[0]); col.set([C.r, C.g, C.b], i * 3); pt[i] = zc[1]; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('paint', new THREE.BufferAttribute(pt, 1));
  g.computeBoundingSphere();
  return { geo: g, P };
}
