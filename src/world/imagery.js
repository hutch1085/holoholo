// Ground imagery tiles packed per region & zoom, in two styles with identical tile layouts:
// 'satellite' = Sentinel-2 cloudless (EOX, CC BY-NC-SA 4.0); 'painted' = painted from ESA WorldCover 2021 + terrain (CC BY 4.0).
import { fetchPNG } from '../core.js';

const key = (z, x, y) => z * 268435456 + x * 16384 + y;
// evicted bitmaps are closed a little later: a terrain compose may still be about to draw one
const retire = (b) => { if (b && b.close) setTimeout(() => b.close(), 4000); };
export class Imagery {
  constructor(meta, style = 'satellite') {
    this.meta = meta; this.maxCache = 140; this.gen = 0;
    this.setStyle(style, true);
  }
  setStyle(style, first = false) {
    const want = style === 'painted' && this.meta.pimg ? 'painted' : 'satellite';
    if (!first && want === this.style) return false;
    this.style = want; this.src = want === 'painted' ? this.meta.pimg : this.meta.img;
    if (this.cache) for (const b of this.cache.values()) retire(b);
    this.index = new Map(); this.packs = new Map(); this.cache = new Map(); this.pending = new Map(); this.gen++;
    for (const name in this.src) for (const [z, x, y, o, l] of this.src[name].tiles) this.index.set(key(z, x, y), { name, o, l });
    return true;
  }
  async loadPack(name) {
    if (this.packs.has(name) || !this.src[name]) return;
    const src = this.src; this.packs.set(name, null);
    const buf = await fetchPNG('data/' + src[name].file, src[name].bytes);
    if (src !== this.src) return;   // style switched while loading
    this.packs.set(name, buf); this.gen++;
    if (this.onPack) this.onPack(name);
  }
  has(z, x, y) { const e = this.index.get(key(z, x, y)); return !!(e && this.packs.get(e.name)); }
  bitmap(z, x, y) {
    const k = key(z, x, y);
    const c = this.cache.get(k);
    if (c) { this.cache.delete(k); this.cache.set(k, c); return Promise.resolve(c); }
    if (this.pending.has(k)) return this.pending.get(k);
    const e = this.index.get(k); const buf = e && this.packs.get(e.name);
    if (!buf) return Promise.resolve(null);
    const cache = this.cache, pending = this.pending;     // a style switch swaps these: late decodes must not leak into the new style
    const p = createImageBitmap(new Blob([buf.subarray(e.o, e.o + e.l)], { type: 'image/jpeg' })).then(bmp => {
      pending.delete(k); cache.set(k, bmp);
      while (cache.size > this.maxCache) { const first = cache.keys().next().value; const b = cache.get(first); cache.delete(first); retire(b); }
      return bmp;
    }).catch(() => { pending.delete(k); return null; });
    pending.set(k, p); return p;
  }
  // best available source zoom covering node (z,x,y), not above maxZ
  bestZoom(z, x, y, maxZ) {
    for (const sz of [14, 13, 11]) {
      if (sz > maxZ) continue;
      let tx, ty;
      if (sz >= z) { const f = 2 ** (sz - z); tx = x * f + (f >> 1); ty = y * f + (f >> 1); }
      else { const f = 2 ** (z - sz); tx = Math.floor(x / f); ty = Math.floor(y / f); }
      if (this.has(sz, tx, ty)) return sz;
    }
    return 11;
  }
}
