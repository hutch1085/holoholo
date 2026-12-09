// Grass tufts around the camera at street level. Lawns come from satellite imagery, so up close they are flat;
// this scatters small blade clumps on a grid that scrolls with the camera, only where the terrain texture under
// that spot reads as lawn, tinted with that lawn's own colour so the tufts blend into the ground.
import * as THREE from 'three';

function clumpGeo() {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const P = [], N = [], B = [];
  for (let i = 0; i < 12; i++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.26, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = 0.14 + rnd() * 0.18, w = 0.018 + rnd() * 0.014, rot = rnd() * 6.283, lean = (rnd() - 0.3) * 0.16;
    const dx = Math.cos(rot) * w, dz = Math.sin(rot) * w, tx = x + Math.cos(a) * lean, tz = z + Math.sin(a) * lean;
    P.push(x - dx, 0, z - dz, x + dx, 0, z + dz, tx, h, tz); B.push(0, 0, 1);
    for (let k = 0; k < 3; k++) N.push(0, 1, 0);           // lit like the ground they stand on
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('bh', new THREE.Float32BufferAttribute(B, 1));
  g.computeBoundingSphere(); return g;
}

export class Grass {
  constructor(world) {
    this.w = world; this.cell = 0.85; this.N = 64; this.on = true;
    this.u = { uTime: { value: 0 }, uR: { value: 26 } };
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float bh; varying float vBh; uniform float uTime; uniform float uR;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vBh = bh;
          vec4 w0 = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float fade = 1.0 - smoothstep(uR * 0.6, uR, distance(w0.xz, cameraPosition.xz));
          transformed *= fade;
          transformed.x += sin(uTime * 2.1 + w0.x * 0.7 + w0.z * 0.4) * 0.05 * bh * bh * fade;
          transformed.z += cos(uTime * 1.7 + w0.x * 0.3 - w0.z * 0.6) * 0.035 * bh * bh * fade;`);
      // a double-sided material flips the normal on back faces: a blade seen from behind then had a straight-down normal, got
      // no sun at all and came out as a black spike (half the tufts on every lawn). Both faces keep the ground's up normal.
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBh;')
        .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.62, 1.3, vBh); diffuseColor.rgb *= mix(vec3(1.0), vec3(1.04, 1.12, 0.78), vBh * 0.6);');
    };
    m.customProgramCacheKey = () => 'grass-v3';
    this.geo = clumpGeo(); this.mat = m; this.mesh = null; this.ox = null; this.oz = null;
    this.cls = new Map(); this.col = new THREE.Color(); this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.sc = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
  }
  setQuality(q) {
    const N = [44, 56, 64, 76][q]; this.on = true;
    if (N !== this.N || !this.mesh) { this.N = N; this.build(); }
    this.u.uR.value = N * this.cell * 0.5 - 1;
  }
  build() {
    if (this.mesh) { this.w.scene.remove(this.mesh); this.mesh.dispose(); }
    const c = this.N * this.N;
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, c); this.mesh.frustumCulled = false; this.mesh.name = 'grass'; this.mesh.receiveShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < c; i++) { this.mesh.setMatrixAt(i, z); this.mesh.setColorAt(i, this.col.setRGB(0.2, 0.3, 0.1)); }
    this.w.scene.add(this.mesh); this.ox = null;
  }
  // lawn classification of the leaf terrain texture under (x, z): [r, g, b, isLawn] on a coarse grid, cached per node
  sample(x, z) {
    const T = this.w.terrain, P = this.w.meta.proj, mx = x / P.K + P.MX0, my = z / P.K + P.MY0;
    for (let zz = T.maxZ; zz >= 15; zz--) {
      const n2 = 2 ** zz, tx = Math.floor(mx * n2), ty = Math.floor(my * n2), n = T.nodes.get(zz * 1e9 + tx * 1e5 + ty);
      if (!n || !n.ready || !n.mesh || !n.mesh.material.map || !n.mesh.material.map.image) continue;
      const cv = n.mesh.material.map.image;
      let c = this.cls.get(n.k);
      if (!c || c.cv !== cv || c.w !== cv.width) c = this.classify(n, cv);
      if (!c) return null;
      const u = (mx * n2 - tx) * c.g, v = (my * n2 - ty) * c.g, i = (Math.min(c.g - 1, Math.floor(v)) * c.g + Math.min(c.g - 1, Math.floor(u))) * 4;
      return c.d.subarray(i, i + 4);
    }
    return null;
  }
  classify(n, cv) {
    let px;
    try { px = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height).data; } catch (e) { return null; }
    const G = 96, s = cv.width / G, d = new Uint8Array(G * G * 4);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      let r = 0, g = 0, b = 0, k = 0, road = 0;
      for (let y = Math.floor(j * s); y < Math.floor((j + 1) * s); y += 2) for (let x = Math.floor(i * s); x < Math.floor((i + 1) * s); x += 2) { const o = (y * cv.width + x) * 4; r += px[o]; g += px[o + 1]; b += px[o + 2]; if (px[o + 3] < 253) road++; k++; }
      r /= k; g /= k; b /= k;
      // roads.js tags paved road in the alpha channel: a cell that is partly road is not lawn (no tufts on the asphalt)
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b, lawn = g > r * 1.04 && g > b * 1.08 && lum > 28 && lum < 165 && road < k * 0.04 ? 1 : 0;
      d.set([r, g, b, lawn], (j * G + i) * 4);
    }
    const c = { cv, w: cv.width, g: G, d };
    this.cls.set(n.k, c);
    if (this.cls.size > 24) this.cls.delete(this.cls.keys().next().value);
    return c;
  }
  slot(ix, iz) {
    const N = this.N, cell = this.cell, k = ((iz % N + N) % N) * N + ((ix % N + N) % N);
    const h1 = Math.abs(Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453) % 1, h2 = Math.abs(Math.sin(ix * 269.5 + iz * 183.3) * 43758.5453) % 1;
    const x = (ix + 0.15 + h1 * 0.7) * cell, z = (iz + 0.15 + h2 * 0.7) * cell, s = this.sample(x, z);
    if (!s || !s[3]) { this.mesh.setMatrixAt(k, this.m4.makeScale(0, 0, 0)); return; }
    const H = this.w.heights, y0 = H.h(x, z, false), y = H.h(x, z);   // (the mesh near the camera is bicubic: stand on that, not the bilinear ground under it)
    if (y < 0.3 || (this.w.inlandWet && this.w.inlandWet(x, z, 0.4)) || (this.w.noGrow && this.w.noGrow.some((f) => f(x, z)))) { this.mesh.setMatrixAt(k, this.m4.makeScale(0, 0, 0)); return; }   // sea, lakes, stream beds, the caldera
    // upright tufts on a bank steeper than ~25° stuck out of it as black spikes (road cuts, pali): grass there lies flat in the photo
    const gx = H.h(x + 1, z, false) - y0, gz = H.h(x, z + 1, false) - y0;
    if (gx * gx + gz * gz > 0.22) { this.mesh.setMatrixAt(k, this.m4.makeScale(0, 0, 0)); return; }
    const sc = 0.75 + h1 * 0.6;
    this.q.setFromAxisAngle(this.up, h2 * 6.283); this.m4.compose(this.v.set(x, y - 0.02, z), this.q, this.sc.set(sc, sc * (0.8 + h2 * 0.5), sc));
    this.mesh.setMatrixAt(k, this.m4);
    const f = 1.05 + h2 * 0.3;
    const c = this.col.setRGB(s[0] / 255 * f, s[1] / 255 * f * 1.04, s[2] / 255 * f * 0.9, THREE.SRGBColorSpace);
    // same floor the terrain shader lifts dark lawns to (baked satellite shadow), so tufts don't read as black stubble
    c.setRGB(Math.max(c.r, 0.085), Math.max(c.g, 0.11), Math.max(c.b, 0.042));
    this.mesh.setColorAt(k, c);
  }
  update(dt, cam) {
    if (!this.mesh) return;
    this.u.uTime.value += dt;
    const agl = cam.y - Math.max(0, this.w.heights.h(cam.x, cam.z, false));
    this.mesh.visible = this.on && agl < 60;
    if (!this.mesh.visible) { this.ox = null; return; }
    const N = this.N, ox = Math.floor(cam.x / this.cell) - (N >> 1), oz = Math.floor(cam.z / this.cell) - (N >> 1);
    let dirty = false, budget = 900;
    if (this.ox === null || Math.abs(ox - this.ox) >= N || Math.abs(oz - this.oz) >= N) {
      for (let iz = oz; iz < oz + N; iz++) for (let ix = ox; ix < ox + N; ix++) this.slot(ix, iz);
      dirty = true; this.ox = ox; this.oz = oz;
    } else {
      // scroll: refill only the rows/columns that came into the window (bounded work per frame)
      while ((ox !== this.ox || oz !== this.oz) && budget > 0) {
        if (ox > this.ox) { const ix = this.ox + N; for (let iz = this.oz; iz < this.oz + N; iz++) this.slot(ix, iz); this.ox++; }
        else if (ox < this.ox) { const ix = this.ox - 1; for (let iz = this.oz; iz < this.oz + N; iz++) this.slot(ix, iz); this.ox--; }
        if (oz > this.oz) { const iz = this.oz + N; for (let ix = this.ox; ix < this.ox + N; ix++) this.slot(ix, iz); this.oz++; }
        else if (oz < this.oz) { const iz = this.oz - 1; for (let ix = this.ox; ix < this.ox + N; ix++) this.slot(ix, iz); this.oz--; }
        budget -= N * 2; dirty = true;
      }
    }
    // tiles that finished loading since a slot was filled: refresh a few rows per frame so lawns fill in
    this.refT = (this.refT || 0) - dt;
    if (this.refT <= 0) { this.refT = 0.05; const r = this.refRow = ((this.refRow || 0) + 1) % N; for (let ix = this.ox; ix < this.ox + N; ix++) this.slot(ix, this.oz + r); dirty = true; }
    if (dirty) { this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
  }
}
