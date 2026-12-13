// Core helpers: projection, binary bundles, fetch with progress, math utils.
import { unzlibSync } from 'fflate';
import { plainDeep } from './text.js';

export const P = { K: 1, MX0: 0, MY0: 0, C: 40075016.686, LAT0: 20.6 };
export function initProj(p) { Object.assign(P, p); }
export function tileBounds(z, x, y) {
  const n = 2 ** z;
  return [(x / n - P.MX0) * P.K, (y / n - P.MY0) * P.K, ((x + 1) / n - P.MX0) * P.K, ((y + 1) / n - P.MY0) * P.K];
}
export function lonLatToWorld(lon, lat) {
  const mx = (lon + 180) / 360;
  const my = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2;
  return [(mx - P.MX0) * P.K, (my - P.MY0) * P.K];
}
export function worldToLonLat(x, z) {
  const mx = x / P.K + P.MX0, my = z / P.K + P.MY0;
  return [mx * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * my))) * 180 / Math.PI];
}

const progress = { total: 0, loaded: 0, listeners: [] };
export function onProgress(fn) { progress.listeners.push(fn); }
function emit() { for (const f of progress.listeners) f(progress.loaded, progress.total); }

export async function fetchBuf(url, expected = 0) {
  progress.total += expected; emit();
  const res = await fetch(url);
  if (!res.ok) throw new Error('fetch ' + url + ' ' + res.status);
  if (!res.body || !res.body.getReader) {
    const b = await res.arrayBuffer(); progress.loaded += expected; emit(); return b;
  }
  const reader = res.body.getReader();
  const chunks = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length;
    if (got <= expected) { progress.loaded += value.length; emit(); }
  }
  if (got < expected) { progress.loaded += expected - got; emit(); }
  const out = new Uint8Array(got); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out.buffer;
}

export async function inflate(buf) {
  try {
    if (typeof DecompressionStream !== 'undefined') {
      const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    }
  } catch (e) { /* fall back */ }
  return unzlibSync(new Uint8Array(buf));
}

const DT = { '<i4': Int32Array, '<u4': Uint32Array, '<u2': Uint16Array, '<i2': Int16Array, '|u1': Uint8Array, '|i1': Int8Array, '<f4': Float32Array, '<f8': Float64Array };
export function parseBundle(u8) {
  if (u8.byteOffset % 8) u8 = u8.slice();
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const hl = dv.getUint32(0, true);
  const hdr = plainDeep(JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + hl))));   // (the road names come packed in here)
  const base = u8.byteOffset + 4 + hl;
  const a = {};
  for (const k in hdr.arrays) {
    const [dt, off, n] = hdr.arrays[k];
    a[k] = new DT[dt](u8.buffer, base + off, n);
  }
  return { hdr, a };
}
export async function loadBundle(url, expected) { return parseBundle(await fetchPNG(url, expected)); }
// Data packs are shipped as genuine 8-bit greyscale PNGs whose pixels hold the bytes (length-prefixed).
// Decoded here directly (inflate + unfilter) so no canvas readback / colour management can alter them.
export async function fetchPNG(url, expected) {
  const buf = new Uint8Array(await fetchBuf(url, expected));
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let p = 8, w = 0, h = 0, ct = 0, depth = 8, pal = null; const idat = []; let tot = 0;
  while (p + 8 <= buf.length) {
    const len = dv.getUint32(p), t = String.fromCharCode(buf[p + 4], buf[p + 5], buf[p + 6], buf[p + 7]);
    if (t === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); depth = buf[p + 16]; ct = buf[p + 17]; }
    else if (t === 'PLTE') pal = buf.subarray(p + 8, p + 8 + len);
    else if (t === 'IDAT') { idat.push(buf.subarray(p + 8, p + 8 + len)); tot += len; }
    else if (t === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8) throw new Error('unsupported PNG bit depth ' + depth + ' in ' + url);
  const bpp = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct] || 1;
  let z = idat[0];
  if (idat.length > 1) { z = new Uint8Array(tot); let o = 0; for (const c of idat) { z.set(c, o); o += c.length; } }
  const raw = await inflate(z.slice().buffer);
  const stride = w * bpp, S1 = stride + 1, img = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * S1], r = y * S1 + 1, o = y * stride, q = o - stride;
    if (f === 0) { img.set(raw.subarray(r, r + stride), o); continue; }
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? img[o + x - bpp] : 0, b = y ? img[q + x] : 0, c = x >= bpp && y ? img[q + x - bpp] : 0, v = raw[r + x];
      let pr;
      if (f === 1) pr = a; else if (f === 2) pr = b; else if (f === 3) pr = (a + b) >> 1;
      else { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      img[o + x] = (v + pr) & 255;
    }
  }
  let out = img;
  if (bpp !== 1 || ct === 3) { out = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) { const v = img[i * bpp]; out[i] = ct === 3 && pal ? pal[v * 3] : v; } }
  const n = (out[0] | out[1] << 8 | out[2] << 16 | out[3] << 24) >>> 0;
  return out.subarray(4, 4 + n);
}

// Hand the page back to the browser between slices of long work (input, the title screen), then carry on at once:
// a chained setTimeout(0) waits at least 4 ms each time (v86: on a phone the start's map fixes yield a few hundred times)
const yq = []; let ych = null;
export function yieldTask() {
  if (typeof MessageChannel !== 'function') return new Promise((r) => setTimeout(r, 0));
  if (!ych) { ych = new MessageChannel(); ych.port1.onmessage = () => { const r = yq.shift(); if (r) r(); }; }
  return new Promise((r) => { yq.push(r); ych.port2.postMessage(0); });
}
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export function damp(a, b, lambda, dt) { return lerp(a, b, 1 - Math.exp(-lambda * dt)); }
export function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
export function hash2(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function fmtTime(s) { s = Math.max(0, s); const m = Math.floor(s / 60); const r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1); }
export function fmtMoney(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
export function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// free GPU buffers of a removed object tree (geometries/materials flagged userData.shared are kept)
export function disposeDeep(o) {
  if (!o) return;
  o.traverse(m => {
    if (m.geometry && !m.geometry.userData.shared) m.geometry.dispose();
    const mt = m.material; if (mt) for (const x of Array.isArray(mt) ? mt : [mt]) if (!x.userData.shared) x.dispose();
  });
}
