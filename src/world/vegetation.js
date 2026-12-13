// Vegetation placed from the satellite imagery colour (forest = dark green), elevation and coast. Every tree is an
// instance of one card mesh (a side card that turns to face you + a top-view card for the helicopter) textured from the
// generated tree atlas: coconut palm, monkeypod, banyan, ironwood, kiawe, ʻōhiʻa, kukui, Cook pine, hala, shrub, plumeria.
import * as THREE from 'three';
import { mulberry } from '../core.js';
import { footprintTester } from './buildings.js';

// unit card: two vertical quads (x∈[-.5,.5], y∈[0,1]) crossing at the trunk, one horizontal quad (kind 1)
function cardGeo() {
  const P = [], UV = [], K = [], I = [];
  const quad = (pts, uvs, k) => { const b = P.length / 3; for (let i = 0; i < 4; i++) { P.push(...pts[i]); UV.push(...uvs[i]); K.push(k); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  const su = [[0, 0], [1, 0], [1, 1], [0, 1]];
  quad([[-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0]], su, 0);
  quad([[0, 0, 0.5], [0, 0, -0.5], [0, 1, -0.5], [0, 1, 0.5]], su, 0);
  quad([[-0.5, 0, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5]], [[0, 1], [0, 0], [1, 0], [1, 1]], 1);   // wound to face up
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((v, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setAttribute('kind', new THREE.Float32BufferAttribute(K, 1));
  g.setIndex(I); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 1.2);
  return g;
}
// species: height range (m), top-view sprite, tint jitter
const SPEC = {
  palm: { h: [9, 15], top: 'palm' }, palmlean: { h: [8, 13], top: 'palm' }, monkeypod: { h: [9, 14], top: 'monkeypod' }, banyan: { h: [10, 15], top: 'monkeypod' },
  ironwood: { h: [12, 19], top: 'ironwood' }, kiawe: { h: [4, 7], top: 'monkeypod' }, ohia: { h: [7, 12], top: 'ohia' },
  kukui: { h: [9, 14], top: 'kukui' }, cookpine: { h: [18, 30], top: 'ironwood' }, hala: { h: [4, 7], top: 'palm' },
  shrub: { h: [1.4, 2.6], top: null }, plumeria: { h: [4, 6], top: 'kukui' }, koa: { h: [13, 22], top: 'monkeypod' },
  mango: { h: [10, 15], top: 'ohia' }, naupaka: { h: [0.8, 1.5], top: null },
};
// trunk radius (m) of a ~12 m tree, for the bike to hit: shrubs, naupaka and the like you ride through
const TRUNK = { palm: 0.22, palmlean: 0.22, monkeypod: 0.55, banyan: 0.9, ironwood: 0.3, kiawe: 0.2, ohia: 0.3, kukui: 0.35, cookpine: 0.35, hala: 0.25, plumeria: 0.2, koa: 0.5, mango: 0.45 };
const pickW = (r, mix) => { let t = 0; for (const k in mix) t += mix[k]; let acc = 0; for (const k in mix) { acc += mix[k] / t; if (r < acc) return k; } return k0(mix); };
const k0 = (m) => Object.keys(m)[0];

// shared by the card material and its shadow-depth twin, so tree shadows sway and dissolve exactly like the trees
const VEG_PARS = `
          attribute float kind; attribute vec4 iSide; attribute vec4 iTop; attribute vec4 iDim;
          uniform float uTime; uniform float uWind; uniform vec2 uWDir; uniform vec4 uClear; varying float vTop; varying float vFace; varying float vAbove;
          uniform vec4 uBurn[6]; uniform float uBurnHot[6]; uniform int uBurnN; varying float vBurn; varying float vHot; varying float vH;
          // the level way to the camera in the tree's own frame. The side card turns to face it (a cylindrical
          // billboard): two fixed crossed cards read as a flat 'X' from half the angles you ride past them at
          vec2 vegToCam() {
            #ifdef USE_INSTANCING
            mat4 M = modelMatrix * instanceMatrix;
            #else
            mat4 M = modelMatrix;
            #endif
            vec3 lc = transpose(mat3(M)) * (cameraPosition - M[3].xyz);
            float l = length(lc.xz);
            return l > 1e-4 ? lc.xz / l : vec2(0.0, 1.0);
          }`;
const VEG_UV = `
          #ifdef USE_MAP
          #ifdef USE_INSTANCING
          float vflip = step(0.0, instanceMatrix[0][2]);
          #else
          float vflip = 0.0;
          #endif
          vMapUv = kind < 0.5 ? mix(iSide.xy, iSide.zw, vec2(mix(uv.x, 1.0 - uv.x, vflip), uv.y)) : mix(iTop.xy, iTop.zw, uv);
          #endif`;
const VEG_BEGIN = `
          // iDim = (card width m, height m, crown centre height fraction, crown radius fraction of height)
          vec3 transformed;
          float sway;
          vec2 tc = vegToCam(); vec3 bR = vec3(tc.y, 0.0, -tc.x);   // the card's right, so its face (+z as drawn) looks at the camera
          if (kind < 0.5) {
            // the first side card turns to the camera; the second (the other arm of the old 'X') folds away to nothing
            float keep = step(abs(position.z), 1e-4);
            transformed = (bR * (position.x * iDim.x) + vec3(0.0, position.y * iDim.y, 0.0)) * keep; sway = position.y; vTop = 0.0;
          }
          else {
            float r = iDim.w * iDim.y * 1.9 * step(0.001, iTop.z - iTop.x);   // no top sprite: collapse the quad
            transformed = vec3(position.x * r, iDim.y * 1.01, position.z * r); sway = 1.0; vTop = 1.0;
          }
          #ifdef USE_INSTANCING
          vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
          vec3 wl = transpose(mat3(instanceMatrix)) * vec3(uWDir.x, 0.0, uWDir.y);
          vec2 wd = normalize(wl.xz + 1e-5);
          #else
          vec2 ip = vec2(0.0); vec2 wd = uWDir;
          #endif
          // trees lean downwind and thrash harder as the wind picks up (storms bend the palms right over)
          float ph = uTime * (1.1 + 0.35 * uWind) + (ip.x + ip.y) * 0.07;
          float s2 = sway * sway * min(iDim.y, 14.0) / 9.0, lean = 0.15 * uWind * sqrt(uWind), osc = 0.22 * uWind;
          vec2 side = vec2(-wd.y, wd.x);
          transformed.xz += (wd * (lean + sin(ph) * osc) + side * cos(ph * 0.83) * 0.16 * uWind) * s2;
          // a clearing (uClear: x, z, radius, on): the trees round a stranded hiker step aside, so the rescue can be seen
          #ifdef USE_INSTANCING
          vec4 cb0 = modelMatrix * vec4(instanceMatrix[3].xyz, 1.0);
          #else
          vec4 cb0 = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          #endif
          if (uClear.w > 0.5 && distance(cb0.xz, uClear.xy) < uClear.z) transformed = vec3(0.0);
          // brush fires (uBurn: x, z, radius, how burnt; uBurnHot: how fierce): the crowns round a hot spot burn away to
          // charred snags so the flames show from the air, the ring round them scorches brown, and while it burns the
          // trunks nearest the fire glow at the foot
          float burn = 0.0, hot = 0.0;
          for (int i = 0; i < 6; i++) {
            if (i >= uBurnN) break;
            vec4 B = uBurn[i]; float d = distance(cb0.xz, B.xy);
            burn = max(burn, B.w * (1.0 - smoothstep(B.z * 0.45, B.z, d)));
            hot = max(hot, uBurnHot[i] * (1.0 - smoothstep(B.z * 0.2, B.z * 0.6, d)));
          }
          float core = smoothstep(0.55, 0.95, burn);
          if (core > 0.0) {
            if (kind > 0.5) transformed *= 1.0 - core;   // the crown seen from above goes first
            else { transformed.xz *= mix(1.0, 0.42, core); transformed.y *= mix(1.0, 0.8, core); }   // a thinner, shorter snag
          }
          vBurn = burn; vHot = hot; vH = kind < 0.5 ? position.y : 1.0;
          // cards seen edge-on dissolve: side cards from above, the top card from the side (no slivers, no 'X')
          #ifdef USE_INSTANCING
          mat3 im3 = mat3(modelMatrix) * mat3(instanceMatrix); vec4 wp4 = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          #else
          mat3 im3 = mat3(modelMatrix); vec4 wp4 = modelMatrix * vec4(transformed, 1.0);
          #endif
          vec3 cn = kind > 0.5 ? vec3(0.0, 1.0, 0.0) : vec3(tc.x, 0.0, tc.y);
          vFace = abs(dot(normalize(im3 * cn), normalize(cameraPosition - wp4.xyz)));
          // the top-view card only from above: seen from under the crown it hung over every palm like a flat disc
          vAbove = kind > 0.5 ? clamp((cameraPosition.y - wp4.y) * 0.5 + 0.5, 0.0, 1.0) : 1.0;`;

export class Vegetation {
  constructor(world) {
    this.w = world; this.group = new THREE.Group(); this.group.name = 'vegetation';
    const A = world.art;
    this.geo = cardGeo();
    this.sp = {};
    const tex = A ? A.trees : null, man = A ? A.man.trees : null;
    if (man) for (const sd of man.side) {
      const [x0, y0, x1, y1] = sd.uv, S = SPEC[sd.id] || SPEC.shrub;
      const t = S.top && man.top[S.top];
      this.sp[sd.id] = { id: sd.id, side: [x0, 1 - y1, x1, 1 - y0], top: t ? [t[0], 1 - t[3], t[2], 1 - t[1]] : [0, 0, 0, 0], aspect: sd.aspect, cy: sd.crownY, cr: sd.crownR, h: S.h };
    }
    this.u = { uTime: { value: 0 }, uWind: { value: 1 }, uWDir: { value: new THREE.Vector2(-0.87, 0.5) }, uClear: { value: new THREE.Vector4(0, 0, 0, 0) },
      uBurn: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uBurnHot: { value: [0, 0, 0, 0, 0, 0] }, uBurnN: { value: 0 } };
    const mat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide, alphaTest: 0.42 });
    mat.alphaToCoverage = true;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.u.uTime; sh.uniforms.uWind = this.u.uWind; sh.uniforms.uWDir = this.u.uWDir; sh.uniforms.uClear = this.u.uClear;
      sh.uniforms.uBurn = this.u.uBurn; sh.uniforms.uBurnHot = this.u.uBurnHot; sh.uniforms.uBurnN = this.u.uBurnN;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VEG_PARS)
        .replace('#include <uv_vertex>', '#include <uv_vertex>' + VEG_UV)
        .replace('#include <beginnormal_vertex>', `vec2 tcN = vegToCam();
          vec3 objectNormal = kind < 0.5 ? normalize(vec3(tcN.y, 0.0, -tcN.x) * (position.x * 1.5) + vec3(0.0, 0.3 + 0.6 * position.y, 0.0) + vec3(tcN.x, 0.0, tcN.y) * 0.75)
            : normalize(vec3(position.x * 1.3, 1.0, position.z * 1.3));
          #ifdef USE_TANGENT
          vec3 objectTangent = vec3(1.0, 0.0, 0.0);
          #endif`)
        .replace('#include <begin_vertex>', VEG_BEGIN);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTop; varying float vFace; varying float vAbove; varying float vBurn; varying float vHot; varying float vH; uniform float uTime;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n          totalEmissiveRadiance += vec3(1.0, 0.36, 0.07) * vHot * (1.0 - vH) * (1.05 + 0.35 * sin(uTime * 11.0 + vH * 9.0));')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;')
        .replace('#include <alphatest_fragment>', `
          // keep distant foliage from thinning out as alpha averages down the mip chain
          #ifdef USE_MAP
          { vec2 ts = vec2(textureSize(map, 0)); float lod = 0.5 * log2(max(dot(dFdx(vMapUv * ts), dFdx(vMapUv * ts)), dot(dFdy(vMapUv * ts), dFdy(vMapUv * ts))));
            diffuseColor.a *= 1.0 + max(lod, 0.0) * 0.3; }
          #endif
          diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(0.42, 0.95, diffuseColor.a));   // soft dark rim instead of a pale halo
          diffuseColor.a *= vTop > 0.5 ? smoothstep(0.25, 0.6, vFace) * vAbove : smoothstep(0.1, 0.24, vFace);   // (a card that faces you needs no early fade: less of the half-dissolved look from above)
          if (vBurn > 0.01) {   // scorched brown at the edge of a fire, charcoal in it, the leaves thinned to a few
            float lumB = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.27, 0.12) * (0.55 + 0.9 * lumB), smoothstep(0.05, 0.45, vBurn));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.062, 0.052) * (0.7 + 0.8 * lumB), smoothstep(0.45, 0.9, vBurn));
            diffuseColor.a *= mix(1.0, 0.72, smoothstep(0.5, 0.95, vBurn));
          }
          #include <alphatest_fragment>`);
    };
    // shadow caster: same cards, same sway; facing is judged from the sun (the shadow camera), so the top-view card
    // throws the crown's shadow when the sun is high and the side cards take over as it gets low
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.42, side: THREE.DoubleSide });
    dm.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.u.uTime; sh.uniforms.uWind = this.u.uWind; sh.uniforms.uWDir = this.u.uWDir; sh.uniforms.uClear = this.u.uClear;
      sh.uniforms.uBurn = this.u.uBurn; sh.uniforms.uBurnHot = this.u.uBurnHot; sh.uniforms.uBurnN = this.u.uBurnN;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VEG_PARS)
        .replace('#include <uv_vertex>', '#include <uv_vertex>' + VEG_UV).replace('#include <begin_vertex>', VEG_BEGIN);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTop; varying float vFace; varying float vAbove; varying float vBurn;')
        .replace('#include <alphatest_fragment>', 'diffuseColor.a *= vTop > 0.5 ? smoothstep(0.25, 0.6, vFace) * vAbove : smoothstep(0.1, 0.24, vFace);\ndiffuseColor.a *= mix(1.0, 0.72, smoothstep(0.5, 0.95, vBurn));\n#include <alphatest_fragment>');
    };
    dm.customProgramCacheKey = () => 'veg-depth-v4';
    this.depthMat = dm;
    mat.customProgramCacheKey = () => 'veg-v8';
    mat.userData.shared = true; dm.userData.shared = true;           // mission sets borrow these too: never freed with a set
    this.mat = mat; this.nodes = new Map(); this.density = 1;
    if (!this.lanai) { const [x, z] = world.ll(-156.9205, 20.8275); this.lanai = { x, z }; }
  }
  setQuality(q) { this.density = [0.3, 0.55, 0.85, 1.15][q]; this.R = [1000, 1500, 2200, 2800][q]; }
  species(h, sandy, dry, rnd, x, z) {
    const r = rnd();
    let k;
    if (Math.hypot(x - this.lanai.x, z - this.lanai.z) < 1800 && h > 300) k = r < 0.65 ? 'cookpine' : r < 0.85 ? 'ironwood' : 'shrub';   // Lānaʻi City's Cook pines
    else if (h < 25) {
      if (sandy) k = pickW(r, { palm: 62, naupaka: 16, hala: 10, shrub: 6, ironwood: 6 });
      else if (dry) k = pickW(r, { kiawe: 52, shrub: 22, palm: 14, naupaka: 7, hala: 5 });
      else k = pickW(r, { palm: 34, monkeypod: 13, shrub: 12, mango: 8, hala: 7, ironwood: 6, plumeria: 7, kukui: 6, banyan: 3, kiawe: 2, naupaka: 2 });
    } else if (h < 300) k = dry ? pickW(r, { kiawe: 48, shrub: 26, monkeypod: 12, ironwood: 9, mango: 5 })
      : pickW(r, { kukui: 22, monkeypod: 17, mango: 12, shrub: 16, ironwood: 8, palm: 7, hala: 5, ohia: 5, plumeria: 3, banyan: 5 });
    else if (h < 900) k = dry ? pickW(r, { kiawe: 26, shrub: 30, ironwood: 20, monkeypod: 8, cookpine: 8, koa: 8 })
      : pickW(r, { kukui: 28, ohia: 26, koa: 14, shrub: 13, ironwood: 10, cookpine: 4, mango: 5 });
    else if (h < 1800) k = dry ? pickW(r, { shrub: 45, ohia: 25, koa: 15, ironwood: 15 }) : pickW(r, { ohia: 48, koa: 26, shrub: 18, ironwood: 5, cookpine: 3 });
    else if (h < 2400) k = pickW(r, { shrub: 62, ohia: 28, koa: 10 });
    else k = 'shrub';   // above the tree line (Haleakalā's summit, the high slopes of the big mountains): pūkiawe, ʻōhelo — no trees
    if (k === 'palm' && rnd() < 0.35 && this.sp.palmlean) k = 'palmlean';
    return this.sp[k] ? k : (this.sp.shrub ? 'shrub' : k);
  }
  plant(n, ctx, px) {
    const old = this.nodes.get(n.k); if (old) this.drop(n.k);
    if (this.density <= 0) return;
    let img; try { img = ctx.getImageData(0, 0, px, px).data; } catch (e) { return; }
    const H = this.w.heights, rnd = mulberry(n.x * 7919 + n.y * 104729), cc = H.crater && H.crater.info.centre;
    const fp = footprintTester(this.w.buildings ? this.w.buildings.footprintsIn(n.b[0] - 2, n.b[1] - 2, n.b[0] + n.size + 2, n.b[1] + n.size + 2) : [], n.b[0], n.b[1], n.size);
    const step = 11 / Math.sqrt(this.density), cnt = Math.floor(n.size / step);
    // airfields: nothing grows in the runway and taxiway strips (HNL's infield had trees between the taxiways)
    const air = [];
    if (this.w.roadNets) for (const rn of this.w.roadNets()) for (const e of rn.query(n.b[0] - 120, n.b[1] - 120, n.b[0] + n.size + 120, n.b[1] + n.size + 120)) if (rn.ec[e] >= 8 && rn.ec[e] <= 9 && rn.ea[e] >= 0) { air.push(rn); break; }
    const strip = (x, z) => air.some((rn) => rn.nearest(x, z, 110, 8, null, false, 8) >= 0 || rn.nearest(x, z, 48, 9, null, false, 9) >= 0);
    // cemeteries are mown lawn and flat markers under the odd shade tree: from above Punchbowl's crater reads dark green, and stood in forest
    const pl = this.w.places, lawn = pl && pl.ready && pl.inBox ? pl.inBox(n.b[0], n.b[1], n.b[0] + n.size, n.b[1] + n.size, (a) => a.c === 'cemetery') : [];
    const L = [];
    for (let j = 0; j < cnt; j++) for (let i = 0; i < cnt; i++) {
      const u = (i + rnd()) / cnt, v = (j + rnd()) / cnt;
      const ix = Math.min(px - 1, u * px | 0), iy = Math.min(px - 1, v * px | 0), o = (iy * px + ix) * 4;
      const r = img[o] / 255, g = img[o + 1] / 255, b = img[o + 2] / 255;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const green = g - Math.max(r, b);
      const x = n.b[0] + u * n.size, z = n.b[1] + v * n.size;
      const p = Math.min(1, Math.max(0, green * 9)) * Math.min(1, Math.max(0, (0.5 - lum) * 3.2));
      if (Math.abs(r - g) < 0.04 && Math.abs(g - b) < 0.05 && lum > 0.25) continue; // asphalt / roofs
      if (img[o + 3] < 253) continue;   // paved road (tagged in the alpha by roads.js): the darkest highway grey slipped past the test above
      const h = H.h(x, z);
      if (h < 0.7 || h > 2650) continue;
      // the tree line: thinning out above 2,100 m and gone by 2,650 (Haleakalā was green and wooded right up to the
      // crater rim; up there it's scrub, cinder and silversword)
      if (h > 2100 && rnd() > (2650 - h) / 550 * 0.5) continue;
      const sandy = r > 0.42 && g > 0.38 && b > 0.28 && r > b * 1.12 && lum > 0.42;
      const dry = !sandy && r > g * 0.97 && lum > 0.2;
      if (h < 25) {
        if (sandy) { if (rnd() > 0.06) continue; }
        else if (rnd() > p * 0.9 + 0.035 * (green > 0 ? 1 : 0)) continue;
      } else {
        // bare brown ground gets the odd tree: kiawe on a dry lowland flat. Not in the alpine cinder desert (Haleakalā,
        // the high slopes of Mauna Loa and Mauna Kea) or round Kīlauea's caldera and the Kaʻū Desert: there only green grows
        const desert = h > 1500 || (cc && Math.abs(x - cc[0]) < 6000 && Math.abs(z - cc[1]) < 6000 && Math.hypot(x - cc[0], z - cc[1]) < 6000);
        if (rnd() > p + (dry && !desert ? 0.012 : 0)) continue;
      }
      if (this.w.inTunnelCut(x, z, h) || (this.w.sites && this.w.sites.blocks(x, z))) continue;   // tunnels; mission sets keep their ground
      if (this.w.inlandWet && this.w.inlandWet(x, z, 1)) continue;   // lakes, reservoirs, rivers and stream beds
      if (this.w.tutu && this.w.tutu.clear(x, z)) continue;   // Tutu's lawn and yard
      if (this.w.noGrow && this.w.noGrow.some((f) => f(x, z))) continue;   // e.g. inside Halemaʻumaʻu
      if (fp(x, z, 0.9)) continue;   // never out of a roof (a beige roof reads as sand, a green one as lawn)
      if (this.w.onPavement && this.w.onPavement(x, z, 1.5, 3)) continue;   // nor in a lane: where the painted road missed its tag (the freeways), a tree stood on the H-1 (and 3 m more beside a divided road's carriageway: drawn at its own width, its verge grew trees over the lanes)
      if (air.length && strip(x, z)) continue;
      if (lawn.length && lawn.some((a) => pl.inside(a, x, z)) && rnd() > 0.1) continue;
      const sp = this.sp[this.species(h, sandy, dry, rnd, x, z)];
      if (!sp) continue;
      let th = sp.h[0] + rnd() * (sp.h[1] - sp.h[0]);
      // beside a road the crown fits the verge: it may reach 0.75 m over the edge and no more, unless it's all up out of the
      // way, as a palm's is (v85: wide crowns 7-9 m across stood 3-7 m off the edge and spread over the lanes, 2.6% of the
      // trees near roads). A tree that would have to shrink below a tree's size isn't planted there at all
      if ((sp.cy - sp.cr) * th < 4.5 && this.w.roadEdgeDist) {
        const re = this.w.roadEdgeDist(x, z, sp.cr * th);
        if (re < sp.cr * th - 0.75) { th = (re + 0.75) / sp.cr; if (th < Math.max(3.5, sp.h[0] * 0.5)) continue; }
      }
      L.push(sp, x - n.b[0], h - 0.25, z - n.b[1], th, rnd() * 6.283, 0.95 + rnd() * 0.25);
    }
    this.instance(n, L, true);
  }
  // avenue palms from the street planter: [x, z, ...] in world metres
  avenue(n, pts) {
    if (!this.sp.palm) return;
    const H = this.w.heights, L = [];
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i], z = pts[i + 1], h = H.h(x, z); if (h < 0.5 || (this.w.sites && this.w.sites.blocks(x, z))) continue;
      const r = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
      const sp = r < 0.3 && this.sp.palmlean ? this.sp.palmlean : this.sp.palm;
      L.push(sp, x - n.b[0], h - 0.2, z - n.b[1], 10 + r * 5, r * 6.283, 0.98 + r * 0.15);
    }
    if (L.length) this.instance(n, L, false);
  }
  // landscaping beside town sidewalks: low shrubs, naupaka hedges, the odd plumeria
  shrubs(n, pts) {
    if (!this.sp.shrub) return;
    const H = this.w.heights, L = [];
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i], z = pts[i + 1], h = H.h(x, z); if (h < 0.5 || (this.w.sites && this.w.sites.blocks(x, z))) continue;
      const r = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
      const sp = r < 0.12 && this.sp.plumeria ? this.sp.plumeria : r < 0.5 && this.sp.naupaka ? this.sp.naupaka : this.sp.shrub;
      const ht = sp === this.sp.plumeria ? 3.6 + r * 2 : sp === this.sp.naupaka ? 1.0 + r * 0.6 : 1.3 + r * 0.9;
      L.push(sp, x - n.b[0], h - 0.1, z - n.b[1], ht, r * 6.283, 1.05 + r * 0.3);
    }
    if (L.length) this.instance(n, L, false, false);
  }
  // one instanced mesh for a list of trees, 7 numbers each: species, x, y, z (local to whoever adds it), height, yaw, tint
  mesh(L) {
    const c = L.length / 7; if (!c) return null;
    const im = new THREE.InstancedMesh(this.geo, this.mat, c);
    const side = new Float32Array(c * 4), top = new Float32Array(c * 4), dim = new Float32Array(c * 4);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p3 = new THREE.Vector3(), col = new THREE.Color();
    let maxH = 0;
    for (let i = 0; i < c; i++) {
      const k = i * 7, sp = L[k], th = L[k + 4];
      e.set(0, L[k + 5], 0); q.setFromEuler(e); p3.set(L[k + 1], L[k + 2], L[k + 3]);
      m4.compose(p3, q, one); im.setMatrixAt(i, m4);
      const t = L[k + 6]; col.setRGB(t, t * (0.96 + (i % 7) * 0.012), t * 0.93); im.setColorAt(i, col);
      side.set(sp.side, i * 4); top.set(sp.top, i * 4); dim.set([th * sp.aspect, th, sp.cy, sp.cr], i * 4);
      maxH = Math.max(maxH, th);
    }
    im.geometry = this.geo.clone();
    im.geometry.setAttribute('iSide', new THREE.InstancedBufferAttribute(side, 4));
    im.geometry.setAttribute('iTop', new THREE.InstancedBufferAttribute(top, 4));
    im.geometry.setAttribute('iDim', new THREE.InstancedBufferAttribute(dim, 4));
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere(); if (im.boundingSphere) im.boundingSphere.radius += maxH;
    im.frustumCulled = true; im.castShadow = true; im.customDepthMaterial = this.depthMat;
    return im;
  }
  instance(n, L, fresh, solid = true) {
    const im = this.mesh(L); if (!im) return;
    let grp = fresh ? null : this.nodes.get(n.k);
    if (!grp) { grp = new THREE.Group(); grp.position.set(n.b[0], 0, n.b[1]); grp.userData.node = n; this.group.add(grp); this.nodes.set(n.k, grp); }
    grp.add(im);
    if (!solid) return;
    // the trunks, for the bike: you used to ride straight through every tree on the island
    const T = grp.userData.trunks || (grp.userData.trunks = new Map());
    for (let i = 0; i < L.length; i += 7) {
      const r = TRUNK[L[i].id]; if (!r) continue;
      const x = L[i + 1], z = L[i + 3], ck = Math.floor(x / 8) * 1e5 + Math.floor(z / 8);
      let c = T.get(ck); if (!c) T.set(ck, c = []);
      c.push(x, z, r * Math.min(1.4, Math.max(0.6, L[i + 4] / 12)));
    }
  }
  // the trunk (world x, z, radius) within r of (x, z), in the trees being drawn, or null
  trunkHit(x, z, r) {
    for (const g of this.nodes.values()) {
      const T = g.userData.trunks; if (!T || !g.visible) continue;
      const n = g.userData.node, lx = x - n.b[0], lz = z - n.b[1];
      if (lx < -8 || lz < -8 || lx > n.size + 8 || lz > n.size + 8) continue;
      const cx = Math.floor(lx / 8), cz = Math.floor(lz / 8);
      for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
        const c = T.get(i * 1e5 + j); if (!c) continue;
        for (let q = 0; q < c.length; q += 3) { const dx = lx - c[q], dz = lz - c[q + 1], rr = r + c[q + 2]; if (dx * dx + dz * dz < rr * rr) return { x: c[q] + n.b[0], z: c[q + 1] + n.b[1], r: c[q + 2] }; }
      }
    }
    return null;
  }
  setClear(x, z, r) { this.u.uClear.value.set(x || 0, z || 0, r || 0, r ? 1 : 0); }
  // burnt ground round brush fires: [{ x, z, r, burn 0..1, hot 0..1 }] (at most 6); none clears them
  setBurn(list) {
    const B = this.u.uBurn.value, Hh = this.u.uBurnHot.value, n = Math.min(6, list ? list.length : 0);
    for (let i = 0; i < n; i++) { const b = list[i]; B[i].set(b.x, b.z, b.r, b.burn); Hh[i] = b.hot; }
    this.u.uBurnN.value = n;
  }
  drop(k) { const g = this.nodes.get(k); if (!g) return; this.group.remove(g); for (const c of g.children) { c.geometry.dispose(); c.dispose(); } this.nodes.delete(k); }
  update(dt, cam) {
    this.u.uTime.value += dt;
    const fr = this.w.terrain.frame;
    for (const [k, g] of this.nodes) {
      const n = g.userData.node;
      const live = this.w.terrain.nodes.get(k) === n;
      if (!live) { this.drop(k); continue; }
      const cx = n.b[0] + n.size / 2 - cam.x, cz = n.b[1] + n.size / 2 - cam.z;
      g.visible = n.used >= fr - 1 && (n.ready || n.children) && cx * cx + cz * cz < (this.R || 2200) ** 2;
    }
  }
}
