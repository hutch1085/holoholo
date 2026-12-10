// Baked-animation characters (CC0 models by Quaternius, sampled offline into vertex-animation frames).
// A pack is a PNG data container holding 'VAT1' + JSON header + per-model sections:
// index / lod index (u16), colour + region (rgba u8), positions (i16 at 1/1024 m, frame-delta coded, low/high byte planes).
// Each model becomes an RGBA16I texture (one texel per vertex per frame) read in the vertex shader by gl_VertexID.
import * as THREE from 'three';
import { fetchPNG } from '../core.js';

export const VAT_TIME = { value: 0 };           // shared clock, advanced by the crowd each frame
const packs = new Map();
const TW = 2048;

export function loadVat(url) {
  if (!packs.has(url)) packs.set(url, fetchPNG(url, 0).then(parseVat));
  return packs.get(url);
}

function parseVat(u8) {
  u8 = u8.slice();                                // own, aligned buffer
  const buf = u8.buffer, dv = new DataView(buf);
  if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'VAT1') throw new Error('not a VAT pack');
  const hl = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hl))), base = 8 + hl;
  const out = {};
  for (const m of head.models) {
    const sec = (k, T) => { const [o, n] = m.sec[k]; return new T(buf.slice(base + o, base + o + n)); };
    const index = sec('index', Uint16Array), lod = sec('lod', Uint16Array), col = sec('col', Uint8Array), lo = sec('lo', Uint8Array), hi = sec('hi', Uint8Array);
    const N = m.F * m.V * 3, pos = new Int16Array(N);
    for (let i = 0; i < N; i++) pos[i] = lo[i] | (hi[i] << 8);
    const fv = m.V * 3;
    for (let f = 1; f < m.F; f++) { const o = f * fv; for (let i = 0; i < fv; i++) pos[o + i] += pos[o - fv + i]; }
    out[m.name] = build(m, index, lod, col, pos);
  }
  return out;
}

function build(m, index, lod, col, pos) {
  const V = m.V, F = m.F, H = Math.ceil(F * V / TW), data = new Int16Array(TW * H * 4);
  for (let i = 0; i < F * V; i++) { data[i * 4] = pos[i * 3]; data[i * 4 + 1] = pos[i * 3 + 1]; data[i * 4 + 2] = pos[i * 3 + 2]; }
  const tex = new THREE.DataTexture(data, TW, H, THREE.RGBAIntegerFormat, THREE.ShortType);
  tex.internalFormat = 'RGBA16I'; tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.flipY = false; tex.needsUpdate = true;
  const clips = {}; for (const c of m.clips) clips[c.name] = c;
  const rest = clips.idle || m.clips[0], p0 = new Float32Array(V * 3), k = 1 / m.q;
  for (let i = 0; i < V * 3; i++) p0[i] = pos[rest.start * V * 3 + i] * k;
  const pAttr = new THREE.BufferAttribute(p0, 3), cAttr = new THREE.BufferAttribute(col, 4, true);
  const mk = (ix) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', pAttr); g.setAttribute('aCol', cAttr); g.setIndex(new THREE.BufferAttribute(ix, 1));
    g.computeBoundingSphere(); g.boundingSphere.radius += 0.6; return g;
  };
  return { name: m.name, V, F, q: m.q, tex, clips, bbox: m.bbox, geo: mk(index), lodGeo: mk(lod), tris: m.T, trisLod: m.TL, head: m.head ? new Float32Array(m.head) : null, headBox: m.headBox || null, joints: m.joints || null, chest: m.chest ? new Float32Array(m.chest) : null };
}

// per-instance attributes every VAT mesh carries
export function vatInstanceAttrs(geo, cap) {
  const ia = (n) => new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n);
  const A = { aClip: ia(4), aShirt: ia(3), aPants: ia(3), aSkin: ia(3), aHair: ia(3), aPrint: ia(4), aFade: ia(1) };   // aPrint: flower colour + pattern size (0 = plain)
  A.aFade.array.fill(1);   // aFade: how much of the figure is there (1 = all; a person coming into the crowd dissolves in)
  for (const k in A) { A[k].setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, A[k]); }
  return A;
}

const HEAD = `
  uniform highp isampler2D uVat; uniform int uVatV; uniform float uVatQ; uniform float uTime;
  attribute vec4 aClip;                       // start frame, frame count, time offset (s), rate (frames / s)
  vec3 vatFetch(float f) { int i = int(f) * uVatV + gl_VertexID; return vec3(texelFetch(uVat, ivec2(i % ${TW}, i / ${TW}), 0).xyz) * uVatQ; }
  vec3 vatPos() {
    float n = max(aClip.y, 1.0), f = mod(max(uTime + aClip.z, 0.0) * aClip.w, n), f0 = floor(f);
    return mix(vatFetch(aClip.x + f0), vatFetch(aClip.x + mod(f0 + 1.0, n)), f - f0);
  }`;
const COLV = `
  attribute vec4 aCol; attribute vec3 aShirt; attribute vec3 aPants; attribute vec3 aSkin; attribute vec3 aHair; attribute vec4 aPrint; attribute float aFade;
  varying vec3 vPCol; varying vec4 vPrint; varying vec3 vRest; varying float vShirt; varying float vFade;`;
// an aloha print: five-petalled flowers scattered over the shirt, wrapped round the body and pinned to the cloth
// (pattern space is the model's rest pose, so it doesn't swim as the body moves)
const PRINT = `
  varying vec4 vPrint; varying vec3 vRest; varying float vShirt;
  float alohaHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  // x = flower, y = leaf coverage at this point of the cloth
  vec2 alohaPrint(vec3 q, float cellSize) {
    vec2 uv = vec2(atan(q.x, q.z) * 0.16, q.y) / cellSize, cell = floor(uv), f = fract(uv);
    float w = min(length(fwidth(uv)) * 0.75, 0.08), fl = 0.0, lf = 0.0;      // edge softness from the pattern's own scale (no seams at cell edges)
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 c = cell + vec2(float(i), float(j)); float h = alohaHash(c), h2 = alohaHash(c + 11.3);
      vec2 o = vec2(float(i), float(j)) + 0.5 + (vec2(alohaHash(c + 7.1), alohaHash(c + 3.7)) - 0.5) * 0.55 - f;
      float rr = length(o), th = atan(o.y, o.x) + h * 6.2832, s = 0.62 + 0.5 * h;
      float petal = 1.0 - smoothstep(-w, w, rr - (0.2 + 0.09 * cos(5.0 * th)) * s), heart = 1.0 - smoothstep(-w, w, rr - 0.045 * s);
      fl = max(fl, petal * (1.0 - 0.55 * heart));
      // a leaf tucked behind most flowers
      vec2 lo = o + vec2(cos(h2 * 6.2832), sin(h2 * 6.2832)) * 0.24 * s; float a = h2 * 6.2832 + 0.6;
      vec2 lr = vec2(cos(a) * lo.x + sin(a) * lo.y, -sin(a) * lo.x + cos(a) * lo.y) / vec2(0.26 * s, 0.1 * s);
      lf = max(lf, (h2 < 0.75 ? 1.0 : 0.0) * (1.0 - smoothstep(1.0 - w * 6.0, 1.0 + w * 6.0, length(lr))));
    }
    return vec2(fl, lf * (1.0 - fl));
  }`;

function patch(sh, model) {
  sh.uniforms.uVat = { value: model.tex }; sh.uniforms.uVatV = { value: model.V }; sh.uniforms.uVatQ = { value: 1 / model.q }; sh.uniforms.uTime = VAT_TIME;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <begin_vertex>', 'vec3 transformed = vatPos();\n// VAT_AFTER');
}

// one material pair per model (texture and vertex count differ); the shader program is shared
export function vatMaterials(model) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  mat.onBeforeCompile = (sh) => {
    patch(sh, model);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + COLV).replace('// VAT_AFTER', `
      {
        int r = int(aCol.a * 255.0 + 0.5); vec3 c = aCol.rgb;
        if (r == 0) c = aShirt; else if (r == 1) c = aPants; else if (r == 2) c = aSkin; else if (r == 3) c = aHair; else if (r == 5) c = aShirt * 0.68; else if (r == 6) c = aSkin * 0.8;
        vPCol = c; vPrint = aPrint; vRest = position; vShirt = (r == 0 || r == 5) ? 1.0 : 0.0; vFade = aFade;
      }`);
    // a dissolve, not a fade: dropping pixels in a fine noise pattern keeps the figure opaque (no sorting against the crowd)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPCol; varying float vFade;' + PRINT).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (vFade < 0.995 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= vFade) discard;`).replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= vPCol;
      if (vPrint.a > 0.0 && vShirt > 0.5) { vec2 ap = alohaPrint(vRest, vPrint.a); diffuseColor.rgb = mix(mix(diffuseColor.rgb, diffuseColor.rgb * 0.66, ap.y), vPrint.rgb, ap.x); }`);
  };
  mat.customProgramCacheKey = () => 'vat-lambert-4';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => patch(sh, model);
  depth.customProgramCacheKey = () => 'vat-depth-1';
  return { mat, depth };
}

// clip -> aClip values; rate scales the clip's own speed (walk cadence follows walking speed)
export function clipVec(model, name, offset = 0, rate = 1) {
  const c = model.clips[name] || model.clips.idle;
  return [c.start, c.count, offset, c.count > 1 ? (c.count / c.dur) * rate : 0];
}
