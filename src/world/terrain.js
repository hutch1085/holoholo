// Quadtree LOD terrain over Web-Mercator tiles. Each node: 33x33 grid mesh + skirts, and a canvas
// texture composited from satellite imagery + vector roads/runways/helipads/building footprints.
import * as THREE from 'three';
import { tileBounds } from '../core.js';

const N = 32, V = N + 1, NV = V * V + 4 * V;
const FAR = 125000;   // (m) past this the haze hides the ground (v86: its tiles wait their turn)
let INDEX = null, UV = null;
function shared() {
  if (INDEX) return;
  const idx = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * V + i, b = a + 1, c = a + V, d = c + 1; idx.push(a, c, b, b, c, d); }
  const S0 = V * V, S1 = S0 + V, S2 = S1 + V, S3 = S2 + V;
  for (let i = 0; i < N; i++) {
    let t0 = i, t1 = i + 1; idx.push(t0, t1, S0 + i, S0 + i, t1, S0 + i + 1);                 // north
    t0 = N * V + i; t1 = t0 + 1; idx.push(t0, S1 + i, t1, S1 + i, S1 + i + 1, t1);            // south
    t0 = i * V; t1 = (i + 1) * V; idx.push(t0, S2 + i, t1, S2 + i, S2 + i + 1, t1);           // west
    t0 = i * V + N; t1 = (i + 1) * V + N; idx.push(t0, t1, S3 + i, S3 + i, t1, S3 + i + 1);  // east
  }
  INDEX = new THREE.Uint16BufferAttribute(idx, 1);
  const uv = new Float32Array(NV * 2);
  for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) { uv[(j * V + i) * 2] = i / N; uv[(j * V + i) * 2 + 1] = 1 - j / N; }
  for (let i = 0; i < V; i++) {
    uv.set([i / N, 1], (V * V + i) * 2); uv.set([i / N, 0], (V * V + V + i) * 2);
    uv.set([0, 1 - i / N], (V * V + 2 * V + i) * 2); uv.set([1, 1 - i / N], (V * V + 3 * V + i) * 2);
  }
  UV = new THREE.BufferAttribute(uv, 2);
}

function makeDetailTexture() {
  const S = 256, d = new Uint8Array(S * S * 4);
  const rnd = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const noise = (x, y, per, s) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const g = (a, b) => rnd(((a % per) + per) % per, ((b % per) + per) % per, s);
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    return (g(x0, y0) * (1 - ux) + g(x0 + 1, y0) * ux) * (1 - uy) + (g(x0, y0 + 1) * (1 - ux) + g(x0 + 1, y0 + 1) * ux) * uy;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    for (let c = 0; c < 3; c++) {
      let v = 0, a = 0.5, f = 8 * (c + 1);
      for (let o = 0; o < 4; o++) { v += noise(x / S * f, y / S * f, f, c * 10 + o) * a; a *= 0.5; f *= 2; }
      d[(y * S + x) * 4 + c] = Math.min(255, v * 270);
    }
    d[(y * S + x) * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export class Terrain {
  constructor(world) {
    shared();
    this.w = world; this.heights = world.heights; this.imagery = world.imagery;
    this.group = new THREE.Group(); this.group.name = 'terrain';
    this.nodes = new Map(); this.roots = [];
    this.frame = 0; this.queue = []; this.busy = 0; this.busyNear = 0; this.maxBusy = 5;
    this.split = 2.1; this.maxZ = 17; this.texBig = 512;
    this.detail = makeDetailTexture();
    this.uniforms = { uDetail: { value: this.detail }, uNight: { value: 0 }, uCutA: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) }, uCutB: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) }, uClarity: { value: 0.6 }, uWet: { value: 0 }, uBakedLift: { value: 1 } };
    // generated ground detail (texture array) + each layer's mean linear luminance (detail = texel / mean)
    const GA = Array.from({ length: 8 }, () => 0.2);
    if (world.art) world.art.man.ground.forEach((g, i) => { GA[i] = g.avg; });
    this.uniforms.uGround = { value: world.art ? world.art.ground : null }; this.uniforms.uGAvg = { value: GA };
    this.uniforms.uGOn = { value: world.art ? 1 : 0 };
    this.uniforms.uTO1 = { value: new THREE.Vector4() }; this.uniforms.uTO2 = { value: new THREE.Vector4() }; this.uniforms.uTO3 = { value: new THREE.Vector2() }; this.uniforms.uTO4 = { value: new THREE.Vector4() };
    this.canvasPool = [];
    this.uniforms.uFillDir = { value: new THREE.Vector3(0, 1, 0) }; this.uniforms.uFillC = { value: new THREE.Color(0, 0, 0) };
    this.reliefCache = new Map(); this.reliefCv = null; this.bankCache = new Map(); this.bankCv = null;
    this.aniso = Math.min(8, world.renderer.capabilities.getMaxAnisotropy());
    this.drawn = 0; this.built = 0;
    const onBC = (sh) => {
      sh.uniforms.uGround = this.uniforms.uGround; sh.uniforms.uGAvg = this.uniforms.uGAvg; sh.uniforms.uGOn = this.uniforms.uGOn; sh.uniforms.uTO1 = this.uniforms.uTO1; sh.uniforms.uTO2 = this.uniforms.uTO2; sh.uniforms.uTO3 = this.uniforms.uTO3; sh.uniforms.uTO4 = this.uniforms.uTO4;
      sh.uniforms.uDetail = this.uniforms.uDetail; sh.uniforms.uNight = this.uniforms.uNight; sh.uniforms.uCutA = this.uniforms.uCutA; sh.uniforms.uCutB = this.uniforms.uCutB; sh.uniforms.uClarity = this.uniforms.uClarity; sh.uniforms.uWet = this.uniforms.uWet; sh.uniforms.uBakedLift = this.uniforms.uBakedLift; sh.uniforms.uFillDir = this.uniforms.uFillDir; sh.uniforms.uFillC = this.uniforms.uFillC;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vRel;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vRel = mat3(modelMatrix) * transformed + (modelMatrix[3].xyz - cameraPosition);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vRel;\nuniform vec3 uFillDir;\nuniform vec3 uFillC;\nuniform vec4 uTO1;\nuniform vec4 uTO2;\nuniform vec2 uTO3;\nuniform vec4 uTO4;\nuniform highp sampler2DArray uGround;\nuniform float uGAvg[8];\nuniform float uGOn;\nuniform sampler2D uDetail;\nuniform float uNight;\nuniform vec4 uCutA[16];\nuniform vec4 uCutB[16];\nuniform float uClarity;\nuniform float uWet;\nuniform float uBakedLift;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          for (int i = 0; i < 16; i++) {
            vec4 A = uCutA[i], B = uCutB[i];
            if (B.z <= 0.0) continue;
            vec2 rr = vWPos.xz - A.xy;
            float al = dot(rr, B.xy);
            if (al < -0.6 || al > B.z + 0.6) continue;
            float ac = abs(rr.x * B.y - rr.y * B.x);
            if (ac > A.w + 0.3) continue;
            float q = min(1.0, ac / A.w);
            float yy = vWPos.y - mix(A.z, B.w, clamp(al / B.z, 0.0, 1.0));
            if (yy > 0.15 && yy < 4.2 + 3.0 * sqrt(1.0 - q * q) + 0.35) discard;
          }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          float dd = length(vRel);
          float fade = 1.0 - smoothstep(80.0, 1400.0, dd);
          #ifdef USE_MAP
          // clarity: unsharp-mask the 10 m satellite imagery at a ~7 m radius so close ground reads crisp, not smeared
          // derivatives in uniform control flow; the blur is a single trilinear fetch from a coarser mip (no ghosting)
          float nearF = (1.0 - smoothstep(40.0, 520.0, dd)) * min(uClarity, 1.0);
          vec2 duv = fwidth(vMapUv), dxz = max(fwidth(vRel.xz), vec2(1e-3));
          float uvPerM = length(duv) / length(dxz);   // robust to uv axes swapped/flipped vs world x/z
          if (nearF > 0.001) {
            float lodB = log2(max(1.0, 7.0 * uvPerM * float(textureSize(map, 0).x)));
            vec3 bl = textureLod(map, vMapUv, lodB).rgb * diffuse;
            const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
            // (brightening capped at 1.12: next to dark asphalt the blur is dark, and pale concrete came out x1.5 — then x1.42
            // below — so every street wore a glowing white halo and every junction a white fan)
            float k = clamp(dot(diffuseColor.rgb, LW) / max(dot(bl, LW), 1e-4), 0.65, 1.12);   // luminance only: no colour halos
            diffuseColor.rgb *= mix(1.0, k, nearF);
          }
          #endif
          // shadows baked into the satellite photo read as black holes at street level, and they never move with
          // the sun. Near the camera, a near-black patch far darker than the ground ~20 m around it is lifted to
          // the darkness of a real sun shadow on that ground (keeping its own fine texture); drawn roads (mid grey)
          // and greenery are left alone. Far off they fade back to the photo, where they read as shade from above.
          #ifdef USE_MAP
          if (uBakedLift > 0.0 && vWPos.y > 0.3 && dd < 480.0) {
            vec2 duv2 = fwidth(vMapUv), dxz2 = max(fwidth(vRel.xz), vec2(1e-3));
            float tpm = length(duv2) / length(dxz2) * float(textureSize(map, 0).x);
            vec3 c0 = diffuseColor.rgb, avg = textureLod(map, vMapUv, log2(max(1.0, 22.0 * tpm))).rgb * diffuse, mid = textureLod(map, vMapUv, log2(max(1.0, 3.0 * tpm))).rgb * diffuse;
            const vec3 LW3 = vec3(0.2126, 0.7152, 0.0722);
            float lb = dot(c0, LW3), la = dot(avg, LW3), lm = dot(mid, LW3);
            float dark = smoothstep(0.045, 0.016, lb) * smoothstep(0.5, 0.22, lm / max(la, 1e-3));
            float gr = clamp((c0.g - max(c0.r, c0.b)) / max(lb, 0.02) * 1.6, 0.0, 1.0);
            float sh = dark * (1.0 - gr) * (1.0 - smoothstep(220.0, 480.0, dd)) * uBakedLift;
            vec3 lifted = avg * 0.66 * clamp(0.85 + 0.5 * (lb / max(lm, 1e-3) - 1.0), 0.6, 1.15);
            diffuseColor.rgb = mix(c0, max(c0, lifted), sh * 0.95);
          }
          #endif
          // tiling coordinates: camera-relative position + the camera's offset within each period (worked out in double precision
          // on the CPU). Plain world x/z (up to 2.8e5 m on Hawaiʻi Island) only resolve ~3 cm in float32, which turned fine detail and
          // every derivative here into per-pixel noise on Maui, Kauaʻi and the Big Island.
          vec2 q = vRel.xz;
          vec3 n1 = texture2D(uDetail, (q + uTO1.xy) / 9.0).rgb;
          vec3 n2 = texture2D(uDetail, (q + uTO1.zw) / 53.0).rgb;
          vec3 n3 = texture2D(uDetail, (q + uTO2.xy) / 2.3).rgb;
          vec3 base = diffuseColor.rgb;
          float lum = dot(base, vec3(0.299, 0.587, 0.114));
          float green = clamp((base.g - max(base.r, base.b)) / max(lum, 0.025) * 1.6, 0.0, 1.0);   // relative: dark greens count too
          float sand = clamp((base.r - base.b) * 5.0, 0.0, 1.0) * smoothstep(0.18, 0.32, lum) * (1.0 - green);
          float close = 1.0 - smoothstep(20.0, 160.0, dd);
          float canopy = (n3.b - 0.5) * 0.5 + (n3.r - 0.5) * 0.25;                // 1–3 m clumps and gaps under trees/shrubs
          float ridged = (0.5 - abs(n3.g - 0.5)) * 0.6 - 0.15;                     // cracked rock / lava
          float micro = mix(mix(ridged * 0.55, canopy, green), (n3.b - 0.5) * 0.08, sand);
          float det = (n1.r - 0.5) * 0.42 + (n2.g - 0.5) * 0.3 + micro * close;
          diffuseColor.rgb = base * (1.0 + det * fade) + vec3(-0.012, 0.01, -0.012) * green * (n1.g - 0.5) * fade;
          // lava country (Hawaiʻi Island: the Saddle, Kaʻū, the Kona slopes). The photo's flows are near-black and darkness
          // takes no shading, so from the air and the road alike they read as a smear. Roads, the sea and anything green
          // stay the photo.
          float lavaW = 0.0;
          {
            float bigI = smoothstep(108000.0, 116000.0, vWPos.z) * smoothstep(185000.0, 192000.0, vWPos.x);
            // what is lava is judged on the photo blurred to ~60 m: the sharp pixel's colour steps at the JPEG's 8x8 (and
            // 16x16 colour) blocks, and a mask on it switched the lava look on and off block by block — a grey
            // patchwork of squares from the air over Mauna Loa and Kaʻū
            vec3 baseB = base;
            #ifdef USE_MAP
            if (bigI > 0.002) baseB = textureLod(map, vMapUv, log2(max(60.0 * uvPerM * float(textureSize(map, 0).x), 1.0))).rgb * diffuse;
            #endif
            float lumB = dot(baseB, vec3(0.299, 0.587, 0.114));
            float mxL = max(baseB.r, max(baseB.g, baseB.b)), satL = (mxL - min(baseB.r, min(baseB.g, baseB.b))) / max(mxL, 0.06);   // (colour noise in near-black imagery isn't real saturation)
            float greenB = clamp((baseB.g - max(baseB.r, baseB.b)) / max(lumB, 0.025) * 1.6, 0.0, 1.0);
            float sandB = clamp((baseB.r - baseB.b) * 5.0, 0.0, 1.0) * smoothstep(0.18, 0.32, lumB) * (1.0 - greenB);
            float roadL = 1.0 - smoothstep(0.984, 0.996, diffuseColor.a);
            lavaW = bigI * (1.0 - smoothstep(0.25, 0.6, max(green * smoothstep(0.03, 0.06, lum), greenB))) * (1.0 - sandB) * (1.0 - smoothstep(0.035, 0.11, lumB)) * (1.0 - smoothstep(0.14, 0.32, satL)) * step(0.6, vWPos.y) * (1.0 - roadL);
            vec3 n4 = vec3(0.5), n5 = vec3(0.5);
            if (bigI > 0.002) { n4 = texture2D(uDetail, (q + uTO4.xy) / 197.0).rgb; n5 = texture2D(uDetail, (q + uTO4.zw) / 431.0).rgb; }
            // the grass and scrub of the high slopes and ranches: patches a few hundred metres across (other grasses,
            // shrubs, burnt and grazed ground) so the 10 m photo doesn't read as one smooth smear from the air
            if (bigI > 0.002 && lavaW < 0.98) {
              float patchG = (n5.g - 0.5) * 0.3 + (n4.b - 0.5) * 0.22 + (n1.b - 0.5) * 0.12;
              diffuseColor.rgb *= 1.0 + patchG * bigI * (1.0 - lavaW) * (1.0 - roadL) * step(0.6, vWPos.y) * (1.0 - smoothstep(4000.0, 9000.0, dd));
            }
            if (lavaW > 0.002) {
              // stretch the photo's dark end — the flows are in it, crushed into black — and give the rock a rough grain;
              // browner ʻaʻā and greyer pāhoehoe drift across it in lobes a couple of hundred metres long
              vec3 lifted = max(pow(max(base, vec3(0.0005)), vec3(0.82)) * 1.15, vec3(0.034, 0.031, 0.029));
              lifted = mix(vec3(dot(lifted, vec3(0.3, 0.59, 0.11))), lifted, 0.4);   // basalt is near-neutral; the coarse phone imagery skews it blue   // (basalt is never darker than this: the coarser phone imagery crushed it to pure black)
              float grain = 0.8 + 0.4 * n1.r * (0.65 + 0.7 * n3.g);
              vec3 tint = mix(vec3(1.06, 0.98, 0.91), vec3(0.96, 0.99, 1.05), smoothstep(0.45, 0.62, n5.r * 0.6 + n4.g * 0.4));
              diffuseColor.rgb = mix(diffuseColor.rgb, lifted * grain * tint, lavaW * (1.0 - smoothstep(3000.0, 7000.0, dd)));
            }
          }
          // close up: real ground texture by what the satellite pixel is (grass, forest floor, sand, lava, red dirt,
          // dry grass, asphalt), the two strongest blended, as luminance detail so the imagery's colour is kept
          {
            float gClose = (1.0 - smoothstep(30.0, 300.0, dd)) * step(0.0, vWPos.y + 0.5);
            vec2 gq = (q + uTO2.zw) / 6.5, gdx = dFdx(gq), gdy = dFdy(gq), gq2 = (q + uTO3) / 7.8313253;
            // asphalt is tagged in the texture's alpha by roads.js (alpha 0.976): dark road paint must not read as lava
            float roadM = 1.0 - smoothstep(0.984, 0.996, diffuseColor.a);
            diffuseColor.a = 1.0;
            if (gClose > 0.003 && uGOn > 0.5) {
              float mxG = max(base.r, max(base.g, base.b)), satG = (mxG - min(base.r, min(base.g, base.b))) / max(mxG, 1e-3);
              float wF = green * (1.0 - smoothstep(0.1, 0.24, lum));
              float wGr = green * (1.0 - wF);
              float wL = (1.0 - smoothstep(0.05, 0.16, satG)) * (1.0 - smoothstep(0.06, 0.14, lum)) * (1.0 - green);
              float wA = (1.0 - smoothstep(0.05, 0.15, satG)) * smoothstep(0.1, 0.16, lum) * (1.0 - smoothstep(0.45, 0.6, lum)) * (1.0 - green);
              float wR = clamp((base.r - base.g) / max(lum, 0.02) * 2.2 - 0.35, 0.0, 1.0) * (1.0 - sand) * (1.0 - green);
              float wD = (1.0 - green) * (1.0 - sand) * (1.0 - wR) * (1.0 - wL) * (1.0 - wA) * 0.85;
              float nR = 1.0 - roadM;
              float W[7] = float[7](wGr * nR, wF * nR, sand * nR, wL * nR, wR * nR, wD * nR, max(wA * nR, roadM));
              const float GS[7] = float[7](0.8, 0.5, 0.75, 0.5, 0.75, 0.75, 0.7);   // per-layer strength: forest and lava tiles are very contrasty
              int i1 = 0; for (int i = 1; i < 7; i++) if (W[i] > W[i1]) i1 = i;
              int i2 = i1 == 0 ? 1 : 0; for (int i = 0; i < 7; i++) if (i != i1 && W[i] > W[i2]) i2 = i;
              vec3 t1 = pow(textureGrad(uGround, vec3(gq, float(i1)), gdx, gdy).rgb, vec3(2.2));
              vec3 t2 = pow(textureGrad(uGround, vec3(gq2 + 0.37, float(i2)), gdx * 0.83, gdy * 0.83).rgb, vec3(2.2));
              const vec3 LW2 = vec3(0.2126, 0.7152, 0.0722);
              float d1 = dot(t1, LW2) / max(uGAvg[i1], 0.01), d2 = dot(t2, LW2) / max(uGAvg[i2], 0.01);
              float k1 = W[i1] / max(W[i1] + W[i2], 1e-3);
              float dg = clamp(mix(d2, d1, k1), 0.35, 1.9);
              // dark-green imagery is tree canopy seen from above; at ground level show lit forest floor / grass instead of black
              diffuseColor.rgb = mix(diffuseColor.rgb, max(diffuseColor.rgb, vec3(0.088, 0.108, 0.044)), wF * gClose * 0.8);
              // satellite photos bake in building shadows: at street level these read as black holes in the pavement
              float dk = 1.0 - smoothstep(0.012, 0.05, lum);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.056, 0.058), dk * gClose * 0.85 * (1.0 - wF) * (1.0 - lavaW));   // (not on lava: that's rock, not a baked shadow)
              diffuseColor.rgb *= mix(1.0, dg, mix(GS[i2], GS[i1], k1) * gClose * clamp(W[i1] + W[i2], 0.0, 1.0));
            }
          }
          // sea cliffs, quay walls and harbour banks: the satellite pixel under a steep face is the water, reef or surf at
          // its foot, which smears blue, turquoise or white up the wall. Above the waterline, give those faces rock instead.
          // steepness from the mesh's smooth vertex normal, not the triangle's own face: per face, each effect below switched
          // on and off triangle by triangle and steep ground showed its mesh as grey fans (Molokini's back wall, Haʻena's pali)
          float upF = abs(dot(normalize(vNormal), normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz))), low = 1.0 - smoothstep(10.0, 22.0, vWPos.y);
          float wetI = max(clamp((base.b - max(base.r, base.g)) / max(lum, 0.02) * 2.2, 0.0, 1.0),
                           clamp((min(base.g, base.b) - base.r) / max(lum, 0.02) * 1.5, 0.0, 1.0) * smoothstep(0.12, 0.25, lum))
                     * mix(smoothstep(0.07, 0.14, lum), 1.0, low);   // (deep shade on an inland pali photographs dark blue: that isn't surf — Kalalau's walls went flat grey; but down by the water, navy is the sea smeared up the rock: Makapuʻu's foot came out black)
          float foamI = smoothstep(0.3, 0.55, lum) * (1.0 - clamp((base.r - base.b) * 8.0, 0.0, 1.0));
          float mxC = max(base.r, max(base.g, base.b)), satC = (mxC - min(base.r, min(base.g, base.b))) / max(mxC, 1e-3);
          float beachI = smoothstep(0.24, 0.4, lum) * (1.0 - smoothstep(0.55, 0.78, satC)) * step(base.b, base.r);
          float stpW = 1.0 - smoothstep(0.78, 0.94, upF);                                                  // water colour on any real slope
          float stpF = mix(1.0 - smoothstep(0.55, 0.75, upF), 1.0 - smoothstep(0.7, 0.88, upF), low);      // surf white on steep ground
          float stpB = (1.0 - smoothstep(0.38, 0.55, upF)) * smoothstep(4.0, 12.0, vWPos.y);               // beach sand up a cliff
          float cliffA = max(max(stpW * wetI, stpF * foamI), stpB * beachI) * smoothstep(0.4, 1.8, vWPos.y);
          vec3 rockC = mix(vec3(0.15, 0.14, 0.128), vec3(0.23, 0.222, 0.21), low) * (0.82 + 0.36 * n1.r + 0.3 * (n3.g - 0.5));   // basalt cliffs; weathered rock and concrete at the waterline
          diffuseColor.rgb = mix(diffuseColor.rgb, rockC, cliffA * 0.92);
          // a steep face the satellite saw in deep shade (the north-facing pali, Makapuʻu's cliffs) photographs near black,
          // often hazy blue; lit again here it went black twice over. Lift it to the olive-grey of shaded rock and scrub
          // (at 0.105 Makapuʻu Head still came out navy-black from the beach: the game's own shade darkens it once more)
          float shadeI = (1.0 - smoothstep(0.05, 0.11, lum)) * (1.0 - smoothstep(0.45, 0.72, upF)) * smoothstep(1.0, 4.0, vWPos.y);
          // (forest in shade photographs near black too, but it is still forest: dark green, not the grey of bare rock — the
          // wooded slopes above Haʻena and Waipiʻo's walls went grey)
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.152, 0.150, 0.118), vec3(0.092, 0.142, 0.066), green) * (0.85 + 0.3 * n3.g), shadeI * 0.9);
          // and blue on a slope above the shore is never the ground: shade in the photo, or the sea smeared up the face
          // (the navy blotches across Makapuʻu Head's north face). Take the cast out, keep the brightness
          float blueI = clamp((base.b - max(base.r, base.g)) / max(lum, 0.02) * 1.6, 0.0, 1.0) * smoothstep(2.0, 6.0, vWPos.y) * (1.0 - smoothstep(0.85, 0.97, upF));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(max(lum, 0.09)) * vec3(1.06, 1.04, 0.86) * 1.1, blueI * 0.8);
          // bare rock walls (crater walls, the pali where nothing grows): the photo from above smears straight down them, so
          // lay the stacked lava flows of a Hawaiian cliff over it — wavy layers a few metres thick, thin dark seams between
          float stR = (1.0 - smoothstep(0.42, 0.68, upF)) * (1.0 - green) * (1.0 - 0.6 * low);   // (sea cliffs too, above the splash zone: flat grey, Waipiʻo's read as a concrete dam)
          if (stR > 0.001) {   // flows 2–15 m thick that pinch and swell, each a shade lighter or darker, the odd oxidised red
            // one, rubbly seams between. It shades the photo's own colour (a pali stays green, Waimea Canyon red, Halemaʻumaʻu
            // grey) — painted over it, Waipiʻo's walls came out as grey corduroy; only a pale smear is taken down toward rock
            float ly = vWPos.y + (n1.g - 0.5) * 6.0 + (n3.r - 0.5) * 1.2;
            float lw = ly * 0.25 + 0.45 * sin(ly * 0.19) + 0.2 * sin(ly * 0.53 + 1.7), li = floor(lw), lf = lw - li;
            float hs = fract(sin(li * 91.7 + 3.1) * 43758.55);
            float seam = 1.0 - smoothstep(0.0, 0.07, lf) * (1.0 - smoothstep(0.93, 1.0, lf));
            float lm = mix(0.76, 1.12, hs) * (0.88 + 0.24 * n3.g) * (1.0 - 0.36 * seam);
            vec3 tint = mix(vec3(1.0), vec3(1.14, 0.9, 0.78), step(0.82, hs) * 0.7);
            // (a bright smear on a wall is cloud or haze in the photo — the north shore pali is rarely clear — not rock: darkened
            // in place, Molokaʻi's sea cliffs came out as rows of white striped teeth. It goes to dark olive basalt and scrub)
            vec3 rk = mix(diffuseColor.rgb, vec3(0.185, 0.182, 0.142) * (0.8 + 0.4 * n3.g), smoothstep(0.26, 0.5, lum) * 0.85);
            diffuseColor.rgb = mix(diffuseColor.rgb, rk * lm * tint, stR * 0.85);
          }
          diffuseColor.rgb *= mix(1.0, 0.82, smoothstep(0.0, -25.0, vWPos.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum), -0.08) * 1.42;
          // rain: wet ground darkens, and grey asphalt goes darkest of all
          float asph = (1.0 - smoothstep(0.08, 0.2, satC)) * smoothstep(0.1, 0.18, lum) * (1.0 - smoothstep(0.5, 0.7, lum));
          diffuseColor.rgb *= 1.0 - uWet * (0.12 + 0.25 * asph);
        `)
        // skylight from the side of the sky away from the sun: slopes in shade still show which way they face
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          reflectedLight.indirectDiffuse += uFillC * BRDF_Lambert(diffuseColor.rgb) * max(dot(geometryNormal, normalize((viewMatrix * vec4(uFillDir, 0.0)).xyz)), 0.0);
        `);
    };
    this.matProto = { onBeforeCompile: onBC, key: () => 'terrain-v24' };
    this.ocean = new THREE.Color('#163d57');
  }
  // the art atlases load after the terrain is created: hand the ground layers over once they exist.
  // (Until this was wired up the shader sampled an empty texture and darkened the ground near the camera by up to half.)
  setGround(art) {
    if (!art || !art.ground) return;
    this.uniforms.uGround.value = art.ground;
    art.man.ground.forEach((g, i) => { if (i < 8) this.uniforms.uGAvg.value[i] = g.avg; });
    this.uniforms.uGOn.value = 1;
  }
  setCuts(list) {
    const A = this.uniforms.uCutA.value, B = this.uniforms.uCutB.value;
    for (let i = 0; i < 16; i++) { const c = list[i]; if (c) { A[i].set(c.ax, c.az, c.ya, c.W); B[i].set(c.dx, c.dz, c.L, c.yb); } else B[i].z = 0; }
  }
  setQuality(q) {
    // ground texel size at the leaves: phones 0.74 m (was 2.2 m), others 0.56 m, Ultra 0.28 m; anisotropic filtering keeps roads sharp
    this.q = q; this.split = [1.25, 1.6, 1.95, 2.3][q]; this.maxZ = q === 3 ? 18 : 17; this.texBig = q === 0 ? 384 : 512;
    this.aniso = Math.min(q >= 2 ? 16 : 8, this.w.renderer.capabilities.getMaxAnisotropy());
  }
  setRoots(regionBounds) {
    const set = new Set();
    const P = this.w.P;
    for (const b of regionBounds) {
      const mx0 = b[0] / P.K + P.MX0, mx1 = b[2] / P.K + P.MX0, my0 = b[1] / P.K + P.MY0, my1 = b[3] / P.K + P.MY0;
      for (let x = Math.floor(mx0 * 512); x <= Math.floor(mx1 * 512); x++) for (let y = Math.floor(my0 * 512); y <= Math.floor(my1 * 512); y++) set.add(x + ',' + y);
    }
    this.roots = [...set].map(s => { const [x, y] = s.split(',').map(Number); return this.node(9, x, y, null); });
  }
  node(z, x, y, parent) {
    const k = z * 1e9 + x * 1e5 + y; // z<=17 -> x,y < 131072 ... safe in double
    let n = this.nodes.get(k);
    if (!n) {
      const b = tileBounds(z, x, y);
      // (usedT from the start: a child made when its parent split, then left behind before it was ever drawn, had none,
      // so eviction never aged it out — 7,500 of them after a 290 km flight, every one walked on each eviction pass)
      n = { k, z, x, y, b, size: b[2] - b[0], minH: parent ? parent.minH : -200, maxH: parent ? parent.maxH : 4300, mesh: null, ready: false, building: false, children: null, parent, used: 0, usedT: this.now || performance.now(), gen: -1, tgen: -1, stale: false };
      this.nodes.set(k, n);
    }
    return n;
  }
  dist(n, cam) {
    const b = n.b; const px = cam.x, py = cam.y, pz = cam.z;
    const dx = px < b[0] ? b[0] - px : px > b[2] ? px - b[2] : 0;
    const dz = pz < b[1] ? b[1] - pz : pz > b[3] ? pz - b[3] : 0;
    const dy = py < n.minH ? n.minH - py : py > n.maxH ? py - n.maxH : 0;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  update(cam) {
    // per-period offsets of the camera (as the GPU sees it: float32), for exact tiling in camera-relative coordinates
    { const fx = Math.fround(cam.x), fz = Math.fround(cam.z), m = (a, p) => ((a % p) + p) % p, U = this.uniforms;
      U.uTO1.value.set(m(fx, 9), m(fz, 9), m(fx, 53), m(fz, 53)); U.uTO2.value.set(m(fx, 2.3), m(fz, 2.3), m(fx, 6.5), m(fz, 6.5)); U.uTO3.value.set(m(fx, 7.8313253), m(fz, 7.8313253)); U.uTO4.value.set(m(fx, 197), m(fz, 197), m(fx, 431), m(fz, 431)); }
    this.frame++; this.now = performance.now();
    for (const m of this.group.children) m.visible = false;
    this.req = [];
    this.drawn = 0;
    for (const r of this.roots) this.visit(r, cam);
    // schedule builds: nearest first
    this.req.sort((a, b) => a.p - b.p);
    let t0 = performance.now(), sync = 0;
    for (const r of this.req) {
      const n = r.n;
      if (n.building) continue;
      if (this.busy >= this.maxBusy && n.ready) continue;
      if (performance.now() - t0 > 8 && sync > 0) break;
      if (this.busy >= this.maxBusy) break;
      this.build(n, r.far || r.seen === false); sync++;   // (aside: not what the title waits for)
    }
    if ((this.frame & 15) === 0) this.evict();
  }
  wantGen(n) { return this.heights.gen; }
  visit(n, cam) {
    n.used = this.frame; n.usedT = this.now;
    if (n.ready && n.maxH < -24 && !n.stale) return; // fully under opaque deep water
    const d = this.dist(n, cam);
    const cx = (n.b[0] + n.b[2]) / 2, cz = (n.b[1] + n.b[3]) / 2;
    let maxZ = this.heights.hasFine(cx, cz) ? this.maxZ : 13;
    if (maxZ === 17 && n.z === 17 && d < n.size * 1.3 && this.heights.benchNode(n.x, n.y)) maxZ = 18;   // a road bed near you: the 4.5 m mesh holds its flat top and banks (8.9 m smeared them)
    if (n.stale && n.ready && !n.building) this.req.push({ n, p: d / n.size + 0.3 });
    const C = this.heights.crater, boost = C && n.z >= 14 && n.b[2] > C.x0 && n.b[0] < C.x1 && n.b[3] > C.z0 && n.b[1] < C.z1 ? 1.8 : 1;   // Halemaʻumaʻu's cliffs need the finer mesh further out (coarse, they alias into stair-steps)
    if (n.z < maxZ && d < n.size * this.split * boost) {
      if (!n.children) n.children = [0, 1, 2, 3].map(i => this.node(n.z + 1, n.x * 2 + (i & 1), n.y * 2 + (i >> 1), n));
      let ok = true;
      for (const c of n.children) { c.usedT = this.now; if (!c.ready) { ok = false; if (!c.building) { const seen = this.inCone(c); this.req.push({ n: c, p: this.dist(c, cam) / c.size + (seen ? 0 : 50), seen }); } } }   // (all four still wanted while the parent waits: none ages out)
      if (ok) { for (const c of n.children) this.visit(c, cam); return; }
    }
    if (n.ready) { n.mesh.visible = true; this.drawn++; }
    // (a tile that isn't in yet comes before any finer one, so there's never a hole — but one past 125 km, out where the
    // haze hides it (FogExp2 at 1.5e-5: 97 % fog), comes after the ground you can see. v86: a load at Punahou built the
    // Big Island's and Kauaʻi's tiles first, and the title waited for them)
    else if (!n.building) { const far = d > FAR, seen = this.inCone(n); this.req.push({ n, p: d / n.size + (far ? 100 : -10) + (seen ? 0 : 50), far, seen }); }
  }
  invalidate(b, minZ = 0) {
    for (const n of this.nodes.values()) {
      if (n.z < minZ || n.b[2] < b[0] || n.b[0] > b[2] || n.b[3] < b[1] || n.b[1] > b[3]) continue;
      if (n.building) n.restale = true; else n.stale = true;
    }
  }
  build(n, aside = false) {
    n.building = true; this.busy++; n.aside = aside; if (!aside) this.busyNear++;
    const gen = this.heights.gen, tgen = this.imagery.gen;
    const geo = this.buildGeometry(n);
    this.composeTexture(n).catch(e => { console.warn('terrain compose failed', e); return null; }).then(tex => {
      if (!tex) { this.unbusy(n); n.stale = true; geo.dispose(); return; }
      this.unbusy(n);
      if (!this.nodes.has(n.k)) { geo.dispose(); tex.dispose(); return; }
      let mesh = n.mesh;
      if (!mesh) {
        const mat = new THREE.MeshLambertMaterial({ map: tex });
        mat.onBeforeCompile = this.matProto.onBeforeCompile; mat.customProgramCacheKey = this.matProto.key;
        mesh = new THREE.Mesh(geo, mat); mesh.matrixAutoUpdate = false; mesh.receiveShadow = true;
        mesh.position.set(n.b[0], 0, n.b[1]); mesh.updateMatrix();
        mesh.visible = false;
        this.group.add(mesh); n.mesh = mesh;
      } else {
        mesh.geometry.dispose(); mesh.geometry = geo;
        const old = mesh.material.map; mesh.material.map = tex; mesh.material.needsUpdate = false; this.recycle(old);
      }
      n.ready = true; n.gen = gen; n.tgen = tgen; this.built++;
      if (n.restale) { n.restale = false; n.stale = true; } else n.stale = false;
    }).catch(e => { if (n.building) this.unbusy(n); console.warn('node build failed', e); });
  }
  unbusy(n) { this.busy--; if (!n.aside) this.busyNear--; n.building = false; }
  buildGeometry(n) {
    const H = this.heights, b = n.b, step = n.size / N, cubic = n.z >= 14;
    const g = new Float32Array((V + 2) * (V + 2));
    let mn = 1e9, mx = -1e9;
    for (let j = -1; j <= V; j++) for (let i = -1; i <= V; i++) {
      const h = H.h(b[0] + i * step, b[1] + j * step, cubic);
      g[(j + 1) * (V + 2) + (i + 1)] = h;
    }
    // coast spikes: the 36 m DEM is high right up to the 9 m coastline mask, so a land sample with water samples
    // around it becomes a needle (Nā Pali, Kalaupapa…). Cap land samples by how much water surrounds them.
    const W2 = V + 2, cap = new Float32Array(W2 * W2).fill(1e9);
    for (let j = 1; j < W2 - 1; j++) for (let i = 1; i < W2 - 1; i++) {
      const k = j * W2 + i; if (g[k] < 0.45) continue;
      let wet = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if ((di || dj) && g[k + dj * W2 + di] < -0.2) wet++;   // (the shore now shelves: any sample under water counts)
      if (wet) cap[k] = wet >= 5 ? 0.45 + 0.5 * step : 0.45 + 2.2 * step;
    }
    for (let k = 0; k < cap.length; k++) if (g[k] > cap[k]) g[k] = cap[k];
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) { const h = g[(j + 1) * W2 + (i + 1)]; if (h < mn) mn = h; if (h > mx) mx = h; }
    const pos = new Float32Array(NV * 3), nor = new Float32Array(NV * 3);
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const o = (j * V + i) * 3, G = (jj, ii) => g[(jj + 1) * (V + 2) + (ii + 1)];
      pos[o] = i * step; pos[o + 1] = G(j, i); pos[o + 2] = j * step;
      const nx = G(j, i - 1) - G(j, i + 1), nz = G(j - 1, i) - G(j + 1, i), ny = 2 * step, l = Math.hypot(nx, ny, nz);
      nor[o] = nx / l; nor[o + 1] = ny / l; nor[o + 2] = nz / l;
    }
    const skirt = Math.max(3, n.size * 0.015);
    const edge = (s, vi, k) => { const o = (V * V + s * V + k) * 3, src = vi * 3; pos[o] = pos[src]; pos[o + 1] = pos[src + 1] - skirt; pos[o + 2] = pos[src + 2]; nor[o] = nor[src]; nor[o + 1] = nor[src + 1]; nor[o + 2] = nor[src + 2]; };
    for (let k = 0; k < V; k++) { edge(0, k, k); edge(1, N * V + k, k); edge(2, k * V, k); edge(3, k * V + N, k); }
    if (mx < -24 && n.z <= 12) mx = Math.max(mx, H.coarseMax(b[0], b[1], b[2], b[3]));   // an islet between the vertices keeps the tile splitting (Kaʻula)
    n.minH = mn; n.maxH = mx;
    const geo = new THREE.BufferGeometry();
    geo.setIndex(INDEX); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('uv', UV);
    const half = n.size / 2;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(half, (mn + mx) / 2, half), Math.hypot(half, half, (mx - mn) / 2 + skirt));
    return geo;
  }
  getCanvas(px) {
    const i = this.canvasPool.findIndex(c => c.width === px);
    if (i >= 0) return this.canvasPool.splice(i, 1)[0];
    // CPU-backed: vegetation samples these with getImageData, which would stall the GPU on an accelerated canvas
    const c = document.createElement('canvas'); c.width = c.height = px; c.getContext('2d', { willReadFrequently: true }); return c;
  }
  recycle(tex) { if (!tex) return; const c = tex.image; tex.dispose(); if (c && c.getContext && this.canvasPool.length < 40) this.canvasPool.push(c); }
  async composeTexture(n) {
    let px = n.z >= (this.q === 0 ? 17 : 16) ? this.texBig : 256;    // phones: only the street-level leaves get the big texture (memory)
    if (n.z > this.maxZ) px = 256;   // (road-bed leaves are half the size of a normal leaf: 256 px keeps its 0.56 m texels at a quarter of the memory)
    const cv = this.getCanvas(px), ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#1d4a63'; ctx.fillRect(0, 0, px, px);
    const I = this.imagery;
    const sz = I.bestZoom(n.z, n.x, n.y, 14);
    const src = Math.min(sz, Math.max(11, n.z + (px >= 512 ? 2 : 1)));
    if (src >= n.z) {
      const f = 2 ** (src - n.z), cell = px / f, jobs = [];
      for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) jobs.push(I.bitmap(src, n.x * f + i, n.y * f + j).then(bmp => [bmp, i, j]));
      for (const [bmp, i, j] of await Promise.all(jobs)) if (bmp) try { ctx.drawImage(bmp, i * cell, j * cell, cell + 0.5, cell + 0.5); } catch (e) { n.restale = true; }
    } else {
      const f = 2 ** (n.z - src), tx = Math.floor(n.x / f), ty = Math.floor(n.y / f);
      const bmp = await I.bitmap(src, tx, ty);
      if (bmp) { const s = 256 / f; try { ctx.drawImage(bmp, (n.x - tx * f) * s, (n.y - ty * f) * s, s, s, 0, 0, px, px); } catch (e) { n.restale = true; } }
    }
    if (n.z >= 12 && this.w.drawReefs) this.w.drawReefs(ctx, n.b[0], n.b[1], n.size, px);   // snorkel-spot reefs at 0.6 m over the sea
    // relief shading goes on the imagery first: drawn after the roads, its soft-light blend made every pixel opaque again and
    // wiped the asphalt tag out of the alpha — hillside streets came out in the cracked-lava texture, trees grew in them
    this.relief(ctx, n, px);
    if (n.z >= 15 && this.heights.bench) this.bankPaint(ctx, n, px);
    const b = n.b;
    if (n.z >= 15) this.w.drawFootprints && this.w.drawFootprints(ctx, b[0], b[1], n.size, px);
    n.urban = n.z >= 14 && this.w.buildings ? this.w.buildings.density(b[0], b[1], n.size) : (n.parent && n.parent.urban) || 0;
    // in town nothing in the photo is brighter than light concrete: the shader's x1.42 turned the photo's sidewalks,
    // driveways and corner aprons (soft blobs, upscaled from ~10 m pixels) pure white — glaring fans at every junction,
    // white outlines round every block and snowfields between the houses from the air. ('darken' keeps whatever is
    // darker; beaches are painted after.) At #b0ada6 the x1.42 still took it to white in the sun: Kailua's and Lanikai's
    // white roofs, blurred into the yards from 10 m pixels, lay between the houses as snowdrifts from the air.
    if (n.z >= 14 && n.urban >= 1) { ctx.save(); ctx.globalCompositeOperation = 'darken'; ctx.fillStyle = '#928f88'; ctx.fillRect(0, 0, px, px); ctx.restore(); }
    if (n.z >= 15) this.drawMarkers(ctx, b, n.size, px);
    if (n.z >= 13) this.drawBeaches(ctx, b, n.size, px, n.z);
    for (const rn of this.w.roadNets()) rn.draw(ctx, b[0], b[1], n.size, px, n.z, n.urban >= 2.5);
    if (n.z >= 15 && this.w.pois) this.drawHelipads(ctx, b, n.size, px);
    if (this.w.onCompose) this.w.onCompose(n, ctx, px);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.aniso;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
    return tex;
  }
  // road cuts and fills (heights.benchRoads): the photo from above smeared the hillside's green down a 54° cut. Where a
  // road bed moved the ground more than ~0.3 m, paint the bank as Hawaiian road cut — red-brown earth and grey rock where it
  // was dug out, browner soil where it was piled up — fading in with the depth of the cut. Roads are painted over it after.
  bankPaint(ctx, n, px) {
    const H = this.heights, b = n.b, size = n.size, key = n.k + ':' + H.gen;
    let R = this.bankCache.get(key);
    if (R === undefined) {
      R = null;
      const z17 = Math.max(0, 17 - n.z), f = 2 ** z17;   // any z17 tile under this node with a road bed in reach?
      let any = false; const tx0 = n.z >= 17 ? n.x >> (n.z - 17) : n.x * f, ty0 = n.z >= 17 ? n.y >> (n.z - 17) : n.y * f, m = n.z >= 17 ? 1 : f;
      for (let j = 0; j < m && !any; j++) for (let i = 0; i < m && !any; i++) any = H.benchNode(tx0 + i, ty0 + j);
      if (any) {
        const G = Math.max(16, Math.min(64, Math.round(size / 3))), st = size / G, a = new Uint8ClampedArray(G * G * 4); let hit = 0;
        // what grows around the bank decides what the cut looks like: in the wet country (Hāna, the Koʻolau roads) the
        // banks are grown over within a season, so a cut there keeps the local green and only shows the odd rock face;
        // bare red dirt and grey rock are for the dry side. The photo is averaged to the paint grid, then over ~5 cells.
        let im = null;
        try {
          if (!this.bankRd || this.bankRd.width !== G) { this.bankRd = document.createElement('canvas'); this.bankRd.width = this.bankRd.height = G; }
          const rc = this.bankRd.getContext('2d', { willReadFrequently: true }); rc.imageSmoothingEnabled = true; rc.clearRect(0, 0, G, G);
          rc.drawImage(ctx.canvas, 0, 0, px, px, 0, 0, G, G); im = rc.getImageData(0, 0, G, G).data;
        } catch (e) { im = null; }
        const mean = (i, j) => {
          let r = 0, g = 0, bl = 0, c = 0;
          if (im) for (let v = Math.max(0, j - 2); v <= Math.min(G - 1, j + 2); v++) for (let u = Math.max(0, i - 2); u <= Math.min(G - 1, i + 2); u++) { const o = (v * G + u) * 4; r += im[o]; g += im[o + 1]; bl += im[o + 2]; c++; }
          return c ? [r / c, g / c, bl / c] : [110, 100, 80];
        };
        for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
          const x = b[0] + (i + 0.5) * st, z = b[1] + (j + 0.5) * st; if (!H.benchAt(x, z)) continue;   // (v86: no bed reaches here — the two heights are the same)
          const dh = H.benchDelta(x, z), ad = Math.abs(dh);
          if (ad < 0.3) continue;
          const hs = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1, o = (j * G + i) * 4;
          const k = Math.min(1, (ad - 0.3) / 1.7), m = mean(i, j), gv = m[1] - Math.max(m[0], m[2]), v = gv <= 2 ? 0 : gv >= 22 ? 1 : (gv - 2) / 20;
          let r, g, bb, al;
          if (dh < 0) {   // cut: dry — red dirt with grey rock; wet — the local green, darker and patchy, with a rock face here and there
            const rk = hs < 0.35 ? 0.6 : 0, f = 0.78 + hs * 0.3, wr = hs < 0.1;
            r = (1 - v) * (106 - rk * 6 + hs * 14) + v * (wr ? 92 : m[0] * f); g = (1 - v) * (84 + rk * 24 + hs * 10) + v * (wr ? 90 : m[1] * f); bb = (1 - v) * (70 + rk * 30 + hs * 8) + v * (wr ? 82 : m[2] * f); al = 215 * k;   // (dry cuts a shade browner: Makapuʻu's highway cut read rust-red)
          } else {        // fill: soil half grown over; in the wet country simply grown over
            const f = 0.9 + hs * 0.2;
            r = (1 - v) * (104 + hs * 12) + v * m[0] * f; g = (1 - v) * (90 + hs * 10) + v * m[1] * f; bb = (1 - v) * (70 + hs * 8) + v * m[2] * f; al = 140 * k * (1 - 0.5 * v);
          }
          a[o] = r; a[o + 1] = g; a[o + 2] = bb; a[o + 3] = al;
          hit++;
        }
        if (hit) R = { G, a };
      }
      if (this.bankCache.size > 400) this.bankCache.delete(this.bankCache.keys().next().value);
      this.bankCache.set(key, R);
    }
    if (!R) return;
    if (!this.bankCv || this.bankCv.width !== R.G) { this.bankCv = document.createElement('canvas'); this.bankCv.width = this.bankCv.height = R.G; }
    const bc = this.bankCv.getContext('2d'); bc.putImageData(new ImageData(R.a, R.G, R.G), 0, 0);
    ctx.save(); ctx.imageSmoothingEnabled = true; ctx.drawImage(this.bankCv, 0, 0, px, px); ctx.restore();
  }
  // relief: ridges and spurs a little lighter, gullies and the flutes between them a little darker, so the shape of the
  // mountains reads even on the side away from the sun and from far off. A local-relief model (height minus its
  // neighbourhood mean at ~40 m and ~160 m, normalised like a slope) on a grid no finer than 9 m, laid over the photo.
  relief(ctx, n, px) {
    const H = this.heights, b = n.b, size = n.size, key = n.k + ':' + H.gen;
    let R = this.reliefCache.get(key);
    if (R === undefined && !(n.maxH > 18)) R = null;   // flat ground (towns, beaches, the sea): nothing to shade
    if (R === undefined) {
      const t0 = performance.now();
      const C = Math.max(8, Math.min(64, Math.round(size / 9))), s = size / C;
      const r1 = Math.max(1, Math.round(Math.max(40, 1.5 * s) / s)), r2 = Math.max(r1 + 1, Math.round(Math.max(160, 4 * s) / s));
      const M = r2 + 1, W = C + 2 * M, W1 = W + 1, g = new Float32Array(W * W);
      let hi = 0;
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const h = H.h(b[0] + (i - M + 0.5) * s, b[1] + (j - M + 0.5) * s, false, false); g[j * W + i] = h > 0 ? h : 0; if (h > hi) hi = h; }
      R = null;
      if (hi > 25) {
        const S = new Float64Array(W1 * W1);
        for (let j = 0; j < W; j++) { let row = 0; for (let i = 0; i < W; i++) { row += g[j * W + i]; S[(j + 1) * W1 + i + 1] = S[j * W1 + i + 1] + row; } }
        const box = (i, j, r) => (S[(j + r + 1) * W1 + i + r + 1] - S[(j - r) * W1 + i + r + 1] - S[(j + r + 1) * W1 + i - r] + S[(j - r) * W1 + i - r]) / ((2 * r + 1) * (2 * r + 1));
        const a = new Uint8ClampedArray(C * C); let mx = 0;
        for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
          const gi = i + M, gj = j + M, h = g[gj * W + gi];
          const v = Math.tanh(2.7 * (0.5 * (h - box(gi, gj, r1)) / (r1 * s) + 0.5 * (h - box(gi, gj, r2)) / (r2 * s)));
          a[j * C + i] = 128 + v * 104; if (Math.abs(v) > mx) mx = Math.abs(v);
        }
        if (mx > 0.03) R = { C, a };
      }
      if (this.reliefCache.size > 600) this.reliefCache.delete(this.reliefCache.keys().next().value);
      this.reliefCache.set(key, R); this.reliefMs = (this.reliefMs || 0) + performance.now() - t0; this.reliefN = (this.reliefN || 0) + 1;
    }
    if (!R) return;
    const C = R.C;
    if (!this.reliefCv || this.reliefCv.width !== C) { this.reliefCv = document.createElement('canvas'); this.reliefCv.width = this.reliefCv.height = C; }
    const rc = this.reliefCv.getContext('2d'), im = rc.createImageData(C, C), d = im.data;
    for (let k = 0; k < C * C; k++) { const v = R.a[k]; d[k * 4] = d[k * 4 + 1] = d[k * 4 + 2] = v; d[k * 4 + 3] = 255; }
    rc.putImageData(im, 0, 0);
    ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.imageSmoothingEnabled = true; ctx.drawImage(this.reliefCv, 0, 0, C, C, 0, 0, px, px); ctx.restore();
  }
  // beaches and sand (OSM, plus the Waikīkī stretches OSM leaves out): painted sand-coloured before the roads, so the ground
  // shader, the grass tufts and the tree scatter (which all read this texture) see a beach, whatever the 10 m satellite
  // pixel says (a hotel lawn, the trees behind it, the shallows); the satellite still shows through a little
  // cemeteries: rows of flat white markers in the lawn — Punchbowl from the air is speckled with them
  drawMarkers(ctx, b, size, px) {
    const pl = this.w.places; if (!pl || !pl.ready || !pl.inBox) return;
    const areas = pl.inBox(b[0], b[1], b[0] + size, b[1] + size, (a) => a.c === 'cemetery'); if (!areas.length) return;
    if (!this.markTile) {   // one marker per 1.5 m along a row, rows 2.4 m apart (drawn at 8 px a metre, scaled down in the pattern)
      const t = document.createElement('canvas'); t.width = 12; t.height = 19; const c = t.getContext('2d');
      c.fillStyle = 'rgba(226,224,216,0.8)'; c.fillRect(3, 7, 5, 3); this.markTile = t;
    }
    const sc = px / size;
    for (const a of areas) {
      let ang = 0, best = 0; for (let i = 0; i + 3 < a.xy.length; i += 2) { const dx = a.xy[i + 2] - a.xy[i], dz = a.xy[i + 3] - a.xy[i + 1], L = dx * dx + dz * dz; if (L > best) { best = L; ang = Math.atan2(dz, dx); } }
      const pat = ctx.createPattern(this.markTile, 'repeat'); if (!pat) continue;
      if (pat.setTransform) pat.setTransform(new DOMMatrix().translate((a.xy[0] - b[0]) * sc, (a.xy[1] - b[1]) * sc).rotate(ang * 180 / Math.PI).scale(sc / 8));
      ctx.save(); ctx.beginPath();
      for (let i = 0; i < a.xy.length; i += 2) { const X = (a.xy[i] - b[0]) * sc, Y = (a.xy[i + 1] - b[1]) * sc; if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }
      ctx.closePath(); ctx.fillStyle = pat; ctx.fill(); ctx.restore();
    }
  }
  drawBeaches(ctx, b, size, px, z) {
    const B = this.w.beaches; if (!B) return;
    if (!this.beachBox) {   // each ring once: world coordinates and a bounding box
      this.beachBox = [];
      for (const k in B) (Array.isArray(B[k]) ? B[k] : []).forEach((p, idx) => { const tint = B.tint && B.tint[k] && B.tint[k][idx]; const r = new Float32Array(p.length); let x0 = 1e18, z0 = 1e18, x1 = -1e18, z1 = -1e18; for (let i = 0; i < p.length; i += 2) { const x = p[i] / 10, z = p[i + 1] / 10; r[i] = x; r[i + 1] = z; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } this.beachBox.push([x0, z0, x1, z1, r, tint || null]); });
    }
    // golden sand, and the black (Punaluʻu, Pololū, Waipiʻo, Richardson's, Pohoiki, Waiʻānapanapa), green (Papakōlea) and
    // red (Kaihalulu) sand beaches in their own colours: one path per colour
    const sc = px / size; let s = null; const groups = new Map();
    for (const [x0, z0, x1, z1, r, tint] of this.beachBox) {
      if (x1 < b[0] || x0 > b[0] + size || z1 < b[1] || z0 > b[1] + size) continue;
      if (!s) {   // painted on a scratch canvas first, so it can be kept to the land
        const S = this.beachCv && this.beachCv.width === px ? this.beachCv : (this.beachCv = Object.assign(document.createElement('canvas'), { width: px, height: px }));
        s = S.getContext('2d', { willReadFrequently: true }); s.clearRect(0, 0, px, px);
      }
      const c = tint || '#dfcea2'; if (!groups.has(c)) groups.set(c, []); groups.get(c).push(r);
    }
    if (!s) return;
    for (const [c, rings] of groups) {
      s.beginPath();
      for (const r of rings) { s.moveTo((r[0] - b[0]) * sc, (r[1] - b[1]) * sc); for (let i = 2; i < r.length; i += 2) s.lineTo((r[i] - b[0]) * sc, (r[i + 1] - b[1]) * sc); s.closePath(); }
      s.globalAlpha = 0.8; s.fillStyle = c; s.fill();
      s.globalAlpha = 0.3; s.lineJoin = 'round'; s.strokeStyle = c; s.lineWidth = Math.max(1, 5 * sc); s.stroke();   // a softer edge
    }
    s.globalAlpha = 1;
    {   // only on the land (and the first few metres past it): painted under the shallows, the 9 m coastline's steps
        // showed through the water as pale notches. And only low down: a headland or rock inside a beach's outline
        // (Mauna Lahilahi at Mākaha, the rock at Waimea Bay) came out as a pyramid of sand
      const im = s.getImageData(0, 0, px, px), d = im.data, H = this.heights, inv = size / px, st = z >= 15 ? 1 : 2;
      for (let j = 0; j < px; j += st) {
        const wz = b[1] + (j + 0.5 * st) * inv;
        for (let i = 0; i < px; i += st) {
          const o = (j * px + i) * 4 + 3; if (!d[o]) continue;
          const wx = b[0] + (i + 0.5 * st) * inv;
          let k = 1;
          if (z >= 15) { const sv = H.landS(wx, wz); if (sv >= 0 && sv < 0.3) k = 0; }   // (0.3: a couple of metres past the waterline, under the swash)
          if (k) { const hh = H.h(wx, wz, false); if (hh > 3.5) k = Math.max(0, 1 - (hh - 3.5) / 3); }
          if (k < 1) for (let jj = j; jj < Math.min(px, j + st); jj++) for (let ii = i; ii < Math.min(px, i + st); ii++) d[(jj * px + ii) * 4 + 3] *= k;
        }
      }
      s.putImageData(im, 0, 0);
    }
    ctx.drawImage(s.canvas, 0, 0);
  }
  drawHelipads(ctx, b, size, px) {
    const sc = px / size;
    const S = this.w.sites;
    for (const h of this.w.pois.helipads) {
      const x = (h.pos[0] - b[0]) * sc, y = (h.pos[1] - b[1]) * sc;
      if (x < -30 || y < -30 || x > px + 30 || y > px + 30) continue;
      // a helicopter base or helipad set builds its own raised pad here: painting one on the ground as well put two
      // pads on top of each other, turned different ways (Diamond Head)
      if (S && S.items && S.items.some((it) => (it.kit === 'helibase' || it.kit === 'helipad') && Math.hypot(it.x - h.pos[0], it.z - h.pos[1]) < 90)) continue;
      const r = 9 * sc;
      ctx.fillStyle = '#4a4c50'; ctx.beginPath(); ctx.arc(x, y, r * 1.25, 0, 7); ctx.fill();
      ctx.strokeStyle = '#f4f1e8'; ctx.lineWidth = Math.max(1, 0.8 * sc); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
      ctx.lineWidth = Math.max(1, 1.2 * sc); ctx.beginPath();
      ctx.moveTo(x - r * 0.4, y - r * 0.55); ctx.lineTo(x - r * 0.4, y + r * 0.55); ctx.moveTo(x + r * 0.4, y - r * 0.55); ctx.lineTo(x + r * 0.4, y + r * 0.55);
      ctx.moveTo(x - r * 0.4, y); ctx.lineTo(x + r * 0.4, y); ctx.stroke();
    }
  }
  // tiles out of view for a few seconds give their mesh, texture and canvas back. By the clock, not by frames: at 240
  // frames a phone running 20 fps kept every tile of the last 12 s of travel (and a slow test browser a minute's worth).
  // Phones also hold at most CAP of them, oldest out first — what a crossing of the whole south shore of Oʻahu builds up
  // otherwise was more than an iPhone lets a page keep (Safari closes it).
  evict() {
    const now = this.now || performance.now(), ttl = this.q === 0 ? 3000 : 7000, cap = this.q === 0 ? 260 : 900;
    const drop = (k, n) => {
      if (n.mesh) { this.group.remove(n.mesh); n.mesh.geometry.dispose(); this.recycle(n.mesh.material.map); n.mesh.material.dispose(); n.mesh = null; }
      n.ready = false; this.nodes.delete(k);
      if (n.parent && n.parent.children) { n.parent.children = null; }
    };
    let built = 0;
    for (const [k, n] of this.nodes) {
      if (n.z <= 9 || n.building) { if (n.mesh) built++; continue; }
      if (now - (n.usedT || now) > ttl) drop(k, n); else if (n.mesh) built++;
    }
    if (built > cap) {
      const old = [...this.nodes].filter(([, n]) => n.z > 9 && !n.building && n.mesh && now - (n.usedT || now) > 400).sort((a, b) => a[1].usedT - b[1].usedT);
      for (const [k, n] of old.slice(0, built - cap)) drop(k, n);
    }
  }
  // all children of evicted parents get dropped lazily; ensure orphan cleanup
  pending() { return this.busy + (this.req ? this.req.filter(r => !r.n.ready).length : 0); }
  // what the title waits for (v86): not ground lost in the haze, nor (while the title's cone is set) ground behind the view
  pendingNear() { return this.busyNear + (this.req ? this.req.filter(r => !r.n.ready && !r.far && r.seen !== false).length : 0); }
  // (v86, the title only) a tile in the first view: within 300 m of the camera, or inside the cone of directions it looks
  // (and, on a first visit, turns) through — from the corners' bearings off straight ahead
  inCone(n) {
    const C = this.cone; if (!C || n.z <= 9) return true;   // (a top tile always counts: no direction is ever left with nothing drawn)
    const b = n.b, x0 = b[0] - C.x, x1 = b[2] - C.x, z0 = b[1] - C.z, z1 = b[3] - C.z;
    const ex = x0 > 0 ? x0 : x1 < 0 ? -x1 : 0, ez = z0 > 0 ? z0 : z1 < 0 ? -z1 : 0;
    if (ex * ex + ez * ez < C.r2) return true;
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 4; k++) { const x = k & 1 ? x1 : x0, z = k & 2 ? z1 : z0, a = Math.atan2(C.fx * z - C.fz * x, x * C.fx + z * C.fz); if (a < lo) lo = a; if (a > hi) hi = a; }
    return hi - lo > Math.PI ? (hi <= C.hi || lo >= C.lo) : (lo <= C.hi && hi >= C.lo);   // (spanning straight behind: the bearings wrap)
  }
}
