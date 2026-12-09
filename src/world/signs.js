// Storefront signs (data/signs_<region>.json, built offline from Overture places): the real shop names where those
// shops are, and invented local shops on the rest of the commercial street walls. Built the way storefronts are signed:
// channel letters standing off the fascia (with their returns), lightbox cabinets, lettered awning valances, blade signs
// hung over the sidewalk, neon over the bars; lit after dark. Every emblem is an original drawing for the kind of
// business (a plate lunch, a shave ice, a curling wave), never a business's own logo. Built within ~420 m of the player.
import * as THREE from 'three';
import { VB, PROP_MAT, S } from './props.js';

const NEAR = 420, FAR = 640, PER_FRAME = 6;
const PAL = {
  eat: [['#b3261e', '#fff6e0', '#ffd166'], ['#fff6e0', '#b3261e', '#2a9d8f'], ['#1d3557', '#ffd166', '#e63946'], ['#2a9d8f', '#ffffff', '#ffd166'], ['#f4a261', '#3d2c1e', '#ffffff']],
  cafe: [['#4e342e', '#f5e6c8', '#c8a165'], ['#f5e6c8', '#4e342e', '#2e7d32'], ['#1b4332', '#f1faee', '#d4a373']],
  sweet: [['#ff8fab', '#ffffff', '#8ecae6'], ['#8ecae6', '#ffffff', '#ffb703'], ['#fff1e6', '#e76f51', '#2a9d8f'], ['#ffd6e0', '#7b2cbf', '#ffb703']],
  bar: [['#111018', '#ff4fd8', '#38e1ff'], ['#0b132b', '#ffd166', '#ef476f'], ['#140d1f', '#7cf7d4', '#ff5d8f']],
  shop: [['#ffffff', '#264653', '#e76f51'], ['#264653', '#f4f1de', '#e9c46a'], ['#f4f1de', '#9d0208', '#2a9d8f'], ['#000000', '#ffffff', '#d4af37'], ['#e0f2e9', '#1b4332', '#f28482']],
  surf: [['#023e8a', '#ffffff', '#48cae4'], ['#ffffff', '#0077b6', '#f77f00'], ['#00b4d8', '#03045e', '#ffffff']],
  mart: [['#ffffff', '#d62828', '#003049'], ['#003049', '#ffffff', '#fcbf49'], ['#fcbf49', '#003049', '#d62828'], ['#2d6a4f', '#ffffff', '#ffd166']],
  beauty: [['#fde2e4', '#9d4edd', '#ff70a6'], ['#3c096c', '#ffd6ff', '#ff70a6'], ['#ffffff', '#c9184a', '#ffb3c1']],
  bank: [['#0b2545', '#ffffff', '#c9a227'], ['#ffffff', '#0b2545', '#c9a227']],
  tech: [['#212529', '#f8f9fa', '#06d6a0'], ['#f8f9fa', '#212529', '#118ab2']],
  fit: [['#111111', '#ffbe0b', '#fb5607'], ['#fb5607', '#ffffff', '#111111']],
};
const FONT = {
  eat: ['900 S "Arial Black", Impact, sans-serif', 'bold S "Marker Felt", "Comic Sans MS", cursive', 'bold S Georgia, serif', 'bold S "Rockwell", "Courier New", serif'],
  cafe: ['bold italic S Georgia, serif', 'bold S "American Typewriter", "Courier New", monospace', '600 S "Trebuchet MS", sans-serif'],
  sweet: ['bold S "Marker Felt", "Chalkboard", "Comic Sans MS", cursive', '900 S "Arial Rounded MT Bold", "Trebuchet MS", sans-serif'],
  bar: ['bold italic S "Snell Roundhand", "Brush Script MT", cursive', 'bold S "Futura", "Trebuchet MS", sans-serif'],
  shop: ['500 S "Didot", "Bodoni 72", Georgia, serif', 'bold S "Futura", "Avenir", sans-serif', 'italic S "Snell Roundhand", "Brush Script MT", cursive'],
  surf: ['900 italic S Impact, "Arial Black", sans-serif', 'bold S "Futura", "Trebuchet MS", sans-serif'],
  mart: ['900 S "Arial Black", Impact, sans-serif', 'bold S Helvetica, Arial, sans-serif'],
  beauty: ['italic S "Snell Roundhand", "Brush Script MT", cursive', '300 S "Didot", Georgia, serif'],
  bank: ['600 S "Optima", "Palatino", Georgia, serif'], tech: ['bold S "Avenir Next", "Helvetica Neue", Arial, sans-serif'], fit: ['900 italic S Impact, "Arial Black", sans-serif'],
};
const FAMILY = { plate: 'eat', bowl: 'eat', fish: 'eat', burger: 'eat', pizza: 'eat', taco: 'eat', cup: 'cafe', shave: 'sweet', donut: 'sweet', boba: 'sweet', cone: 'sweet', glass: 'bar', uke: 'shop',
  flower: 'shop', wave: 'surf', wheel: 'surf', palm: 'mart', pineapple: 'mart', scissors: 'beauty', columns: 'bank', bolt: 'tech', dumbbell: 'fit', sun: 'shop' };

// ---------- emblems: little original drawings, centred at (0, 0) in a box of radius r
function emblem(x, k, r, a, b) {
  x.save(); x.lineJoin = 'round'; x.lineCap = 'round'; x.lineWidth = r * 0.12;
  const P = (pts, fill, stroke) => { x.beginPath(); pts.forEach(([u, v], i) => i ? x.lineTo(u * r, v * r) : x.moveTo(u * r, v * r)); x.closePath(); if (fill) { x.fillStyle = fill; x.fill(); } if (stroke) { x.strokeStyle = stroke; x.stroke(); } };
  const C = (u, v, rr, fill, stroke) => { x.beginPath(); x.arc(u * r, v * r, rr * r, 0, 6.283); if (fill) { x.fillStyle = fill; x.fill(); } if (stroke) { x.strokeStyle = stroke; x.stroke(); } };
  const E = (u, v, rx, ry, rot, fill) => { x.beginPath(); x.ellipse(u * r, v * r, rx * r, ry * r, rot, 0, 6.283); x.fillStyle = fill; x.fill(); };
  switch (k) {
    case 'plate': C(0, 0.05, 0.9, '#ffffff', a); C(-0.3, -0.05, 0.3, '#fbfbf6'); C(0.2, -0.12, 0.3, '#fbfbf6'); E(0.18, 0.38, 0.42, 0.2, -0.2, '#8a4b1e'); E(-0.42, 0.35, 0.18, 0.12, 0.4, '#7cb342'); break;
    case 'bowl': x.beginPath(); x.arc(0, -0.05 * r, 0.85 * r, 0, Math.PI); x.closePath(); x.fillStyle = a; x.fill(); x.strokeStyle = '#ffe8a3'; for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(i * 0.22 * r, -0.05 * r); x.quadraticCurveTo((i * 0.22 + 0.1) * r, -0.45 * r, i * 0.22 * r, -0.75 * r); x.stroke(); } x.strokeStyle = b; x.beginPath(); x.moveTo(0.2 * r, -0.95 * r); x.lineTo(0.9 * r, -0.2 * r); x.moveTo(0.35 * r, -1.0 * r); x.lineTo(1.0 * r, -0.35 * r); x.stroke(); break;
    case 'fish': E(-0.1, 0, 0.7, 0.38, 0, a); P([[0.5, 0], [0.95, -0.4], [0.95, 0.4]], a); C(-0.48, -0.08, 0.08, b); break;
    case 'burger': E(0, -0.35, 0.8, 0.38, 0, '#e9a23b'); x.fillStyle = '#5c3317'; x.fillRect(-0.8 * r, -0.12 * r, 1.6 * r, 0.24 * r); x.fillStyle = '#7cb342'; x.fillRect(-0.85 * r, 0.12 * r, 1.7 * r, 0.1 * r); E(0, 0.38, 0.8, 0.2, 0, '#e9a23b'); break;
    case 'pizza': P([[0, 0.95], [-0.75, -0.6], [0.75, -0.6]], '#f4c542'); x.fillStyle = '#c0392b'; for (const [u, v] of [[0, 0.1], [-0.25, -0.3], [0.28, -0.32]]) C(u, v, 0.13, '#c0392b'); x.fillStyle = '#d68910'; x.fillRect(-0.8 * r, -0.78 * r, 1.6 * r, 0.22 * r); break;
    case 'taco': x.beginPath(); x.arc(0, 0.25 * r, 0.85 * r, Math.PI, 0); x.closePath(); x.fillStyle = '#e9b949'; x.fill(); C(-0.35, -0.2, 0.18, '#7cb342'); C(0.05, -0.32, 0.18, '#c0392b'); C(0.4, -0.2, 0.16, '#7cb342'); break;
    case 'cup': P([[-0.55, -0.35], [0.45, -0.35], [0.35, 0.65], [-0.45, 0.65]], a); x.strokeStyle = a; x.beginPath(); x.arc(0.55 * r, 0.05 * r, 0.22 * r, -1.4, 1.4); x.stroke(); x.strokeStyle = b; for (const u of [-0.25, 0.1]) { x.beginPath(); x.moveTo(u * r, -0.5 * r); x.quadraticCurveTo((u + 0.2) * r, -0.75 * r, u * r, -0.95 * r); x.stroke(); } break;
    case 'shave': P([[-0.45, 0.1], [0.45, 0.1], [0.25, 0.95], [-0.25, 0.95]], '#ffffff', a); x.save(); x.beginPath(); x.arc(0, 0.1 * r, 0.62 * r, Math.PI, 0); x.clip(); x.fillStyle = '#e63946'; x.fillRect(-0.7 * r, -0.6 * r, 0.47 * r, 0.8 * r); x.fillStyle = '#ffd166'; x.fillRect(-0.23 * r, -0.6 * r, 0.46 * r, 0.8 * r); x.fillStyle = '#118ab2'; x.fillRect(0.23 * r, -0.6 * r, 0.47 * r, 0.8 * r); x.restore(); break;
    case 'donut': C(0, 0, 0.8, '#e0a458'); C(0, 0, 0.8, null, '#f6e6c8'); for (let i = 0; i < 14; i++) { const t = i * 2.4; C(Math.cos(t) * 0.5, Math.sin(t) * 0.5, 0.05, '#ffffff'); } break;
    case 'boba': P([[-0.45, -0.6], [0.45, -0.6], [0.35, 0.9], [-0.35, 0.9]], '#f1d7b5', a); for (const [u, v] of [[-0.15, 0.7], [0.12, 0.72], [0, 0.5], [-0.2, 0.45], [0.2, 0.47]]) C(u, v, 0.09, '#3d2817'); x.strokeStyle = b; x.beginPath(); x.moveTo(0.1 * r, -0.6 * r); x.lineTo(0.35 * r, -1.0 * r); x.stroke(); break;
    case 'cone': P([[-0.4, 0], [0.4, 0], [0, 0.95]], '#d9a066'); C(0, -0.2, 0.45, a); C(0, -0.62, 0.3, b); break;
    case 'glass': P([[-0.7, -0.6], [0.7, -0.6], [0, 0.15]], null, a); x.strokeStyle = a; x.beginPath(); x.moveTo(0, 0.15 * r); x.lineTo(0, 0.8 * r); x.moveTo(-0.35 * r, 0.8 * r); x.lineTo(0.35 * r, 0.8 * r); x.stroke(); x.strokeStyle = b; x.beginPath(); x.moveTo(0.2 * r, -0.4 * r); x.lineTo(0.6 * r, -1.0 * r); x.stroke(); P([[0.6, -1.0], [0.95, -0.85], [0.45, -0.75]], b); break;
    case 'wave': x.strokeStyle = a; x.lineWidth = r * 0.2; x.beginPath(); x.arc(0.05 * r, 0.05 * r, 0.6 * r, Math.PI * 0.95, Math.PI * 2.3); x.stroke(); x.beginPath(); x.arc(0.2 * r, -0.05 * r, 0.22 * r, Math.PI * 1.1, Math.PI * 2.4); x.stroke(); x.lineWidth = r * 0.12; x.beginPath(); x.moveTo(-0.95 * r, 0.7 * r); x.quadraticCurveTo(0, 0.45 * r, 0.95 * r, 0.7 * r); x.stroke(); break;
    case 'wheel': C(0, 0, 0.8, null, a); for (let i = 0; i < 8; i++) { const t = i * 0.785; x.strokeStyle = a; x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(t) * 0.8 * r, Math.sin(t) * 0.8 * r); x.stroke(); } C(0, 0, 0.12, b); break;
    case 'uke': E(0, 0.35, 0.42, 0.5, 0, a); E(0, -0.1, 0.32, 0.36, 0, a); x.fillStyle = b; x.fillRect(-0.08 * r, -1.0 * r, 0.16 * r, 0.9 * r); C(0, 0.25, 0.12, '#2b1d0e'); break;
    case 'flower': for (let i = 0; i < 5; i++) { const t = i * 1.2566 - 1.57; E(Math.cos(t) * 0.42, Math.sin(t) * 0.42, 0.42, 0.3, t, a); } C(0, 0, 0.18, b); x.strokeStyle = '#ffd166'; x.beginPath(); x.moveTo(0, 0); x.lineTo(0.35 * r, -0.55 * r); x.stroke(); break;
    case 'scissors': C(-0.45, 0.55, 0.25, null, a); C(0.45, 0.55, 0.25, null, a); x.strokeStyle = a; x.beginPath(); x.moveTo(-0.3 * r, 0.35 * r); x.lineTo(0.55 * r, -0.95 * r); x.moveTo(0.3 * r, 0.35 * r); x.lineTo(-0.55 * r, -0.95 * r); x.stroke(); break;
    case 'columns': P([[-0.9, -0.35], [0, -0.95], [0.9, -0.35]], a); x.fillStyle = a; for (const u of [-0.6, 0, 0.6]) x.fillRect((u - 0.12) * r, -0.25 * r, 0.24 * r, 0.95 * r); x.fillRect(-0.95 * r, 0.75 * r, 1.9 * r, 0.18 * r); break;
    case 'bolt': P([[0.15, -1.0], [-0.55, 0.15], [-0.05, 0.15], [-0.2, 1.0], [0.55, -0.2], [0.05, -0.2]], a); break;
    case 'dumbbell': x.fillStyle = a; x.fillRect(-0.6 * r, -0.08 * r, 1.2 * r, 0.16 * r); for (const u of [-0.75, 0.75]) x.fillRect((u - 0.13) * r, -0.45 * r, 0.26 * r, 0.9 * r); for (const u of [-0.95, 0.95]) x.fillRect((u - 0.07) * r, -0.3 * r, 0.14 * r, 0.6 * r); break;
    case 'sun': C(0, 0, 0.45, a); x.strokeStyle = a; for (let i = 0; i < 12; i++) { const t = i * 0.5236; x.beginPath(); x.moveTo(Math.cos(t) * 0.6 * r, Math.sin(t) * 0.6 * r); x.lineTo(Math.cos(t) * 0.92 * r, Math.sin(t) * 0.92 * r); x.stroke(); } break;
    case 'pineapple': E(0, 0.3, 0.45, 0.62, 0, '#e9b949'); x.strokeStyle = '#b5651d'; x.lineWidth = r * 0.05; for (let i = -3; i <= 3; i++) { x.beginPath(); x.moveTo((i * 0.2 - 0.5) * r, -0.2 * r); x.lineTo((i * 0.2 + 0.5) * r, 0.85 * r); x.moveTo((i * 0.2 + 0.5) * r, -0.2 * r); x.lineTo((i * 0.2 - 0.5) * r, 0.85 * r); x.stroke(); } for (const t of [-0.5, 0, 0.5]) P([[0, -0.25], [t * 0.9 - 0.12, -1.0], [t * 0.9 + 0.12, -0.95]], '#2d6a4f'); break;
    default: { x.strokeStyle = b; x.lineWidth = r * 0.12; x.beginPath(); x.moveTo(0.1 * r, 0.95 * r); x.quadraticCurveTo(0.2 * r, 0, -0.1 * r, -0.55 * r); x.stroke(); for (const t of [-2.6, -1.9, -1.2, -0.5, 0.2]) { x.save(); x.translate(-0.1 * r, -0.55 * r); x.rotate(t); E(0.45, 0, 0.5, 0.12, 0, a); x.restore(); } }   // palm
  }
  x.restore();
}
// the text, shrunk to fit a width
function fitText(x, txt, font, size, maxW) { let s = size; x.font = font.replace('S', s + 'px'); while (s > 10 && x.measureText(txt).width > maxW) { s -= 2; x.font = font.replace('S', s + 'px'); } return s; }
function rrect(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }

// one sign face into the atlas at (ox, oy), W × H px
function face(x, ox, oy, W, H, s) {
  const [, , , , style, emb, name, sub, pal] = s, fam = FAMILY[emb] || 'shop', P = PAL[fam][pal % PAL[fam].length], font = FONT[fam][(pal >> 2) % FONT[fam].length];
  const [bg, fg, ac] = P; x.save(); x.translate(ox, oy);
  const open = style === 'letters' || style === 'neon';
  if (!open) { rrect(x, 3, 3, W - 6, H - 6, style === 'blade' ? H * 0.22 : 10); x.fillStyle = bg; x.fill(); x.lineWidth = 6; x.strokeStyle = ac; x.stroke(); }
  const er = (style === 'blade' ? H * 0.26 : H * 0.36), ex = style === 'blade' ? W / 2 : er + 14, ey = style === 'blade' ? H * 0.3 : H / 2;
  if (open) { x.beginPath(); x.arc(ex, ey, er * 1.08, 0, 6.283); x.fillStyle = bg; x.fill(); x.lineWidth = 5; x.strokeStyle = ac; x.stroke(); }
  x.save(); x.translate(ex, ey); emblem(x, emb, er * 0.78, open ? fg : ac, open ? ac : fg); x.restore();
  x.textBaseline = 'middle'; x.textAlign = style === 'blade' ? 'center' : 'left';
  const tx = style === 'blade' ? W / 2 : ex + er + 14, tw = style === 'blade' ? W - 20 : W - tx - 12;
  const main = style === 'blade' ? H * 0.2 : sub ? H * 0.5 : H * 0.62, size = fitText(x, name, font, Math.round(main), tw);
  const ty = style === 'blade' ? H * 0.72 : sub ? H * 0.4 : H * 0.53;
  if (style === 'neon') { x.shadowColor = fg; x.shadowBlur = 14; }
  if (open && style !== 'neon') { x.lineWidth = Math.max(3, size * 0.12); x.strokeStyle = 'rgba(0,0,0,0.55)'; x.strokeText(name, tx, ty); }
  x.fillStyle = open ? (style === 'neon' ? fg : fg) : fg; x.fillText(name, tx, ty);
  if (style === 'neon') { x.shadowBlur = 0; x.fillStyle = '#ffffff'; x.globalAlpha = 0.55; x.fillText(name, tx, ty); x.globalAlpha = 1; }
  if (sub && style !== 'blade') { fitText(x, sub, FONT.tech[0], Math.round(H * 0.2), tw); x.fillStyle = open ? ac : ac; x.fillText(sub, tx, H * 0.8); }
  x.restore();
}

export class Signs {
  constructor(world) {
    this.w = world; this.group = new THREE.Group(); this.group.name = 'signs'; this.data = {}; this.cells = new Map(); this.loading = new Set(); this.t = 0; this.queue = [];
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true, alphaTest: 0.45, emissive: '#ffffff', emissiveIntensity: 0 });
    this.mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor.r;'); };   // the returns behind the letters stay dark
    this.mat.customProgramCacheKey = () => 'signs-v1';
  }
  load(reg) {
    if (this.data[reg] || this.loading.has(reg)) return; this.loading.add(reg);
    fetch('data/signs_' + reg + '.json').then(r => r.ok ? r.json() : null).then(d => { if (d) this.data[reg] = d; }).catch(() => {}).finally(() => this.loading.delete(reg));
  }
  update(dt, focus) {
    if (this.w.regions.oahu) this.load('oahu');
    const D = this.data.oahu; if (!D) return;
    this.t -= dt;
    const C = D.chunk, cx = Math.floor(focus.x / C), cz = Math.floor(focus.z / C), R = Math.ceil(NEAR / C);
    if (this.t <= 0) {
      this.t = 0.5;
      for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
        const k = (cx + i) + ',' + (cz + j); if (this.cells.has(k) || !D.cells[k]) continue;
        const ox = (cx + i + 0.5) * C, oz = (cz + j + 0.5) * C; if (Math.hypot(ox - focus.x, oz - focus.z) > NEAR + C * 0.71) continue;
        const cell = { k, list: D.cells[k], i: 0, ox, oz, obj: null }; this.cells.set(k, cell); this.queue.push(cell);
      }
      for (const [k, c] of this.cells) if (Math.hypot(c.ox - focus.x, c.oz - focus.z) > FAR + C * 0.71) this.drop(k, c);
      this.queue.sort((a, b) => Math.hypot(a.ox - focus.x, a.oz - focus.z) - Math.hypot(b.ox - focus.x, b.oz - focus.z));
    }
    // draw a few faces a frame into the nearest pending cell
    const c = this.queue[0];
    if (c) { if (!this.cells.has(c.k)) this.queue.shift(); else if (this.step(c)) this.queue.shift(); }
    const nn = this.w.buildings && this.w.buildings.u ? this.w.buildings.u.uNight.value : 0;
    for (const cc of this.cells.values()) if (cc.mat) cc.mat.emissiveIntensity = 0.9 * nn;
  }
  drop(k, c) { if (c.obj) { this.group.remove(c.obj); c.obj.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== this.mat && o.material !== PROP_MAT) o.material.dispose(); }); if (c.tex) c.tex.dispose(); } this.cells.delete(k); }
  // lay out the atlas, then draw PER_FRAME faces a call; build the meshes when all are drawn
  step(c) {
    if (!c.cv) {
      const W = 2048; let x = 0, y = 0, rowH = 0; c.lay = [];
      for (const s of c.list) {
        const blade = s[4] === 'blade', hm = s[4] === 'awning' ? 0.46 : Math.min(1.3, Math.max(0.85, 0.7 + s[3] * 0.07));   // the sign's height in metres
        const w = blade ? 256 : 512, h = blade ? 192 : Math.max(64, Math.min(230, Math.round(512 * hm / (s[3] + (s[4] === 'awning' ? 0.3 : 0)))));
        if (x + w > W) { x = 0; y += rowH; rowH = 0; } c.lay.push([x, y, w, h]); x += w + 2; rowH = Math.max(rowH, h + 2);
      }
      c.H = THREE.MathUtils.ceilPowerOfTwo(Math.max(64, y + rowH)); c.cv = document.createElement('canvas'); c.cv.width = 2048; c.cv.height = c.H; c.ctx = c.cv.getContext('2d');
    }
    const end = Math.min(c.list.length, c.i + PER_FRAME);
    for (; c.i < end; c.i++) { const [x, y, w, h] = c.lay[c.i]; face(c.ctx, x, y, w, h, c.list[c.i]); }
    if (c.i < c.list.length) return false;
    this.finish(c); return true;
  }
  finish(c) {
    const H = this.w.heights, Wd = 2048, Ht = c.H, P = [], N = [], U = [], Cc = [], vb = new VB(), g = new THREE.Group();
    const quad = (ax, ay, az, ux, uz, w, h, nx, nz, u0, v0, u1, v1, shade) => {   // a vertical quad centred at a, across (ux, uz)
      const b = P.length / 3;
      for (const [s, t, u, v] of [[-0.5, -0.5, u0, v1], [0.5, -0.5, u1, v1], [0.5, 0.5, u1, v0], [-0.5, 0.5, u0, v0]]) { P.push(ax + ux * w * s, ay + h * t, az + uz * w * s); N.push(nx, 0, nz); U.push(u, 1 - v); Cc.push(shade, shade, shade); }
      return b;
    };
    const I = [];
    c.list.forEach((s, n) => {
      const [x, z, ry, w, style, , , , , bh] = s, [px, py, pw, ph] = c.lay[n], u0 = px / Wd, v0 = py / Ht, u1 = (px + pw) / Wd, v1 = (py + ph) / Ht;
      const nx = Math.sin(ry), nz = Math.cos(ry), ux = nz, uz = -nx;   // across the wall: so the text reads left to right from the street
      const gy = H.h(x, z), low = bh < 5.2, cy = gy + (low ? Math.max(2.5, bh - 1.0) : 3.9);
      if (style === 'blade') {
        const bw = 1.3, bhh = bw * ph / pw, ox = x + nx * (0.35 + bw / 2), oz = z + nz * (0.35 + bw / 2);
        let b = quad(ox, cy, oz, -nx, -nz, bw, bhh, ux, uz, u0, v0, u1, v1, 1); I.push(b, b + 1, b + 2, b, b + 2, b + 3);                   // one face to each side, both reading left to right
        b = quad(ox, cy, oz, nx, nz, bw, bhh, -ux, -uz, u0, v0, u1, v1, 1); I.push(b, b + 1, b + 2, b, b + 2, b + 3);
        vb.push(x, cy + bhh / 2 + 0.08, z, ry, 1, false); vb.rod([0, 0, 0], [0, 0, bw + 0.4], 0.03, S('metal', '#2b2b2b'), 4); vb.box(0.2, 0.3, 0.06, 0, -0.05, 0.03, S('metal', '#2b2b2b')); vb.pop();
        return;
      }
      const sh = w * ph / pw, fy = style === 'awning' ? cy - 0.2 : cy;
      if (style === 'awning') {   // a canopy out over the door, the name on its valance
        const out = 1.1, top = fy + 0.95;
        vb.push(x, 0, z, ry, 1, false); vb.slab([0, top, 0.05], [0, top - 0.75, out], w + 0.3, 0.05, S('canvas', PAL[FAMILY[s[5]] || 'shop'][s[8] % PAL[FAMILY[s[5]] || 'shop'].length][0])); vb.pop();
        const ax = x + nx * (out + 0.06), az = z + nz * (out + 0.06);
        const b = quad(ax, top - 0.75 - sh / 2 + 0.02, az, ux, uz, w + 0.3, sh, nx, nz, u0, v0, u1, v1, 1); I.push(b, b + 1, b + 2, b, b + 2, b + 3);
        return;
      }
      if (style === 'lightbox') { vb.push(x, fy, z, ry, 1, false); vb.box(w + 0.12, sh + 0.12, 0.3, 0, 0, 0.15, S('metal', '#262626')); vb.pop(); }
      const off = style === 'lightbox' ? 0.31 : 0.12, fx = x + nx * off, fz = z + nz * off;
      let b = quad(fx, fy, fz, ux, uz, w, sh, nx, nz, u0, v0, u1, v1, 1); I.push(b, b + 1, b + 2, b, b + 2, b + 3);
      if (style === 'letters') { b = quad(fx - nx * 0.07 + ux * 0.025, fy - 0.025, fz - nz * 0.07 + uz * 0.025, ux, uz, w, sh, nx, nz, u0, v0, u1, v1, 0.16); I.push(b, b + 1, b + 2, b, b + 2, b + 3); }   // the letters' returns
    });
    // phones: the atlas goes up at half size (a busy street's 2048×4096 was 43 MB on the GPU and 32 MB more in the canvas;
    // a phone screen never shows a shop sign big enough to tell). The faces were laid out in fractions, so nothing else changes.
    if (this.w.quality === 0 && c.cv.width > 1024) { const h = document.createElement('canvas'); h.width = c.cv.width / 2; h.height = Math.max(32, c.cv.height / 2); const x = h.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c.cv, 0, 0, h.width, h.height); c.cv.width = c.cv.height = 1; c.cv = h; c.ctx = null; }
    const tex = new THREE.CanvasTexture(c.cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.generateMipmaps = true;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); geo.setIndex(I); geo.computeBoundingSphere();
    const mat = this.mat.clone(); mat.map = tex; mat.emissiveMap = tex; mat.onBeforeCompile = this.mat.onBeforeCompile; mat.customProgramCacheKey = this.mat.customProgramCacheKey;
    const m = new THREE.Mesh(geo, mat); m.userData.noShadow = true; g.add(m); c.mat = mat;
    if (vb.P.length) { const mm = new THREE.Mesh(vb.build(), PROP_MAT); g.add(mm); }
    c.obj = g; c.tex = tex; c.cv = null; c.ctx = null; this.group.add(g);
  }
}
