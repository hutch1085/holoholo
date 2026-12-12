// Generated art (AI-made facades, roofs, tree sprites, ground detail) packed into a few atlases at build time.
// Facade/roof/ground layers arrive as tall strips of square tiles (RGB) plus a grey mask strip (window glass);
// they become WebGL2 texture arrays so each layer tiles with REPEAT wrapping and clean mipmaps.
import * as THREE from 'three';

async function bitmap(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url);
  return createImageBitmap(await r.blob());
}
function pixels(img, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, w, h); return x.getImageData(0, 0, w, h).data;
}
// strip of n square tiles (opaque RGB) + optional mask strip -> RGBA DataArrayTexture, downscaled to `size`
async function strip(url, maskUrl, n, size, srgb = true) {
  const [img, msk] = await Promise.all([bitmap(url), maskUrl ? bitmap(maskUrl) : null]);
  const px = pixels(img, size, size * n), mk = msk ? pixels(msk, size, size * n) : null;
  const data = new Uint8Array(size * size * n * 4);
  for (let i = 0, N = size * size * n; i < N; i++) {
    data[i * 4] = px[i * 4]; data[i * 4 + 1] = px[i * 4 + 1]; data[i * 4 + 2] = px[i * 4 + 2];
    data[i * 4 + 3] = mk ? mk[i * 4] : 255;
  }
  img.close && img.close(); msk && msk.close && msk.close();
  const t = new THREE.DataArrayTexture(data, size, size, n);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;   // decoded in the shaders (pow 2.2), identical on every GPU
  t.anisotropy = ANISO;                 // walls and ground are mostly seen at grazing angles: keep them sharp
  t.needsUpdate = true;
  return t;
}
let ANISO = 1;
export async function loadArt(quality, maxAniso = 1) {
  ANISO = Math.min(8, maxAniso);
  const man = await fetch('art/manifest.json').then(r => { if (!r.ok) throw new Error('art manifest'); return r.json(); });
  const S = quality <= 0 ? 384 : 512;
  const nF = man.facades.length, nG = man.ground.length;
  const [fac, ground, trees] = await Promise.all([
    strip('art/' + man.files.facades, 'art/' + man.files.facadeMask, nF, S),
    strip('art/' + man.files.ground, null, nG, Math.min(S, 512)),
    // phones: the tree sprites at half size (2560×2048 was 27 MB on the GPU and another 20 MB decoded; a phone screen
    // never shows a tree big enough to need it). Since v83 the half-size file is made beforehand (0.44 MB to download
    // instead of the full 1.12 MB, halved on the phone)
    quality <= 0 ? bitmap('art/' + (man.files.treesHalf || man.files.trees)).then((im) => {
      const k = man.files.treesHalf ? 1 : 0.5, w = Math.round(im.width * k), h = Math.round(im.height * k), c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, w, h); im.close && im.close();
      return new THREE.CanvasTexture(c);
    }) : new Promise((res, rej) => new THREE.TextureLoader().load('art/' + man.files.trees, res, undefined, rej)),
  ]);
  trees.colorSpace = THREE.SRGBColorSpace; trees.generateMipmaps = true;
  trees.minFilter = THREE.LinearMipmapLinearFilter; trees.magFilter = THREE.LinearFilter; trees.anisotropy = 4;
  const byId = {}; man.facades.forEach((f, i) => { f.i = i; byId[f.id] = f; });
  const gById = {}; man.ground.forEach((g, i) => { g.i = i; gById[g.id] = g; });
  return { man, fac, ground, trees, F: byId, G: gById };
}
