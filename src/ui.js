// DOM UI: HUD, minimap, objective pointer, dialogs, results, world map, pause/garage/settings.
const MINI_C = ['#7a9a5e', '#5c8448', '#4c6e3c', '#7c6a52', '#a59c90', '#1f7a95', '#0e4a6e'].map(h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)));   // lowland → summit, reef, deep
import { autoName, cleanName } from './mp/names.js';
import * as THREE from 'three';
import { fmtTime, fmtMoney, esc, worldToLonLat } from './core.js';
import { VNAME, TNAME, LEI, REGION_NAME, REGION_SUB, islesOf } from './missions.js';
import { SIGHTS, ISLES } from './sights.js';
import { STATIONS } from './radio.js';
import { RW } from './world/roads.js';
import { renderHowTo } from './coach.js';
import { appEnv, packSave, unpackSave } from './app.js';
import { RIDES, rideOf, garageSave, bestRide } from './garage.js';
// the neighbourhood names people actually say, labelled first on the map
const VC = { bike: '#ff8a3d', heli: '#3dd6ff', boat: '#5cff9d' };
// A -> B for each leg of a mission: [{ veh, from, to, name, pts (polyline), len }]
function routeOf(g, m) {
  const out = [], P = (p) => (p && p.pos ? p.pos : p);
  const add = (veh, from, to, name, path) => {
    from = P(from); to = P(to); if (!from || !to) return;
    let pts = path || null;
    if (!pts && veh === 'bike') { const net = g.netAt(from[0], from[1]); if (net && net === g.netAt(to[0], to[1])) pts = net.route(from[0], from[1], to[0], to[1]); }
    if (!pts) pts = new Float32Array([from[0], from[1], to[0], to[1]]);
    let len = 0; for (let k = 2; k < pts.length; k += 2) len += Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1]);
    out.push({ veh, from, to, name, pts, len });
  };
  const far = (a, b) => a && b && Math.hypot(P(a)[0] - P(b)[0], P(a)[1] - P(b)[1]) > 60;
  if (m.legs) { let prev = m.at; for (const L of m.legs) { add(L.veh, L.from || prev, L.to, L.name); prev = L.to; } return out; }
  const v = m.vehicle, flat = m.path ? Float32Array.from(m.path.flatMap(p => [p[0], p[1]])) : null;
  if (m.type === 'delivery' || m.type === 'ferry') { const s0 = m.spawn || m.at; if (far(s0, m.pickup)) add(v, s0, m.pickup, m.pickup.name); add(v, m.pickup, m.dropoff, m.dropoff.name, flat); }
  else if (m.type === 'race') { const cps = m.checkpoints || []; add(v, m.start || m.at, cps.length ? cps[cps.length - 1] : m.at, 'Finish line', flat); }
  else if (m.type === 'rescue') { let prev = m.at; (m.victims || []).forEach((p, i) => { add(v, prev, p, m.kind === 'sea' ? 'Paddler' : m.kind === 'swimmer' ? 'Swimmer' : 'Stranded hiker'); prev = p; }); if (m.dropoff) add(v, prev, m.dropoff, m.dropoff.name); }
  else if (m.type === 'photo') { let prev = m.at; for (const t of m.targets || []) { add(v, prev, t, t.name); prev = t; } }
  else if (m.type === 'fire') { let prev = m.at; (m.fires || []).forEach((f, i) => { add(v, prev, f, 'Hot spot ' + (i + 1)); prev = f; }); }
  else if (m.type === 'spot' && m.area) add(v, m.spawn || m.at, [m.area[0], m.area[1]], 'Search area');
  return out;
}
const hoodRank = (h) => { const i = HOOD_TOP.indexOf(h.name); return i >= 0 ? i : h.mac ? 1000 : 2000; };
const HOOD_TOP = ['Waikiki', 'Manoa', 'Kaimuki', 'Kaka‘ako', 'Makiki', 'Kalihi', 'Nuʻuanu', 'Kahala', 'Hawaiʻi Kai', 'Ala Moana', 'Chinatown', 'Downtown Honolulu', 'Palolo', 'McCully', 'Kapahulu', 'Moʻiliʻili', 'Salt Lake', 'Moanalua Valley', 'Liliha', '‘Aina Haina', 'Lanikai', 'Enchanted Lake', 'Pupukea', 'Sunset Beach', 'Laie', 'Portlock', 'Niu Valley', 'Kuliʻouʻou', 'Keauhou', 'Downtown Hilo', 'Waiakea', 'Kapoho', 'Leilani Estates', 'Kalapana', 'Hickam', 'Iwilei', 'Kapalama'];
const VCHAIN = (m) => m.legs ? m.legs.map(L => VNAME[L.veh]).filter((v, i, a) => v !== a[i - 1]).join(' → ') : VNAME[m.vehicle];
const leiChips = (ids, cls = '') => `<div class="leis ${cls}">${LEI.filter(l => !ids || ids.includes(l.id)).map(l => `<div class="lei" style="--c:${l.c}"><i></i><b>${l.name}</b><em>${l.isl}</em></div>`).join('')}</div>`;

// short verb for the touch E button from an action prompt ("<b>E</b> Talk to Auntie Lei" -> TALK)
function actLabel(html) {
  const t = html.replace(/<[^>]+>/g, ' ').replace(/^\s*E\s+/, '').trim().toLowerCase();
  if (/^talk/.test(t)) return 'TALK';
  if (/photo|snap|shutter/.test(t)) return 'PHOTO';
  if (/drop/.test(t)) return 'DROP';
  if (/helicopter/.test(t)) return 'HELI';
  if (/the boat/.test(t)) return 'BOAT';
  if (/motorcycle/.test(t)) return 'BIKE';
  if (/ashore/.test(t)) return 'ASHORE';
  if (/^land/.test(t)) return 'LAND';
  if (/pick|board|load/.test(t)) return 'PICK UP';
  return (t.split(/\s+/)[0] || '').slice(0, 7).toUpperCase();
}
const $ = (s) => document.querySelector(s);
const POPX = '<button class="px" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>';   // the map's place card: its ✕
const ISL = { oahu: 'Oʻahu', kauai: 'Kauaʻi', niihau: 'Niʻihau', maui: 'Maui', molokai: 'Molokaʻi', lanai: 'Lanaʻi', kahoolawe: 'Kahoʻolawe', hawaii: 'Hawaiʻi Island' };
const MEDAL = { gold: '#ffcf3a', silver: '#d7dde3', bronze: '#d08a4c' };
export const UPGRADES = [['engine', 'Engine', 'Top speed & acceleration'], ['handling', 'Handling', 'Sharper turning'], ['boost', 'Turbo tank', 'Longer boost']];
export const PAINTS = { bike: ['#d62828', '#1d6fb8', '#2a9d8f', '#f4a261', '#111111', '#ffd60a', '#8338ec', '#f1f1f1'], heli: ['#d62828', '#1f6fb2', '#f2b705', '#2b2d42', '#ffffff', '#06d6a0', '#ff70a6', '#ff7a1a'], boat: ['#1d6fb8', '#d62828', '#2a9d8f', '#f4a261', '#111111', '#ffd60a', '#8338ec', '#ff70a6'] };
// story chapters open (and close) with their own vintage-poster card
const CH_ART = new Set(['st_p', 'st_1', 'st_2', 'st_3', 'st_h', 'st_4', 'st_w', 'st_k', 'st_5', 'st_n', 'st_b', 'st_f']);
function chapterArt(root, m) {
  const b = root.querySelector('.banner'); if (!b) return;
  const on = !!(m && m.story && CH_ART.has(m.id));
  b.classList.toggle('on', on);
  if (on) b.style.backgroundImage = `url(art/ch/${m.id}.webp)`;
}
export function portrait(ch, size = 96) {
  if (ch.img) return `<img class="pimg" src="art/p/${ch.img}.webp" alt="" width="${size}" height="${size}" decoding="async">`;
  const skins = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524'], sk = skins[ch.skin] || skins[2], hc = ch.hairc || '#222', sh = ch.shirt;
  const hair = {
    bun: `<circle cx="48" cy="22" r="11" fill="${hc}"/><path d="M26 44 Q28 18 48 18 Q68 18 70 44 Q64 30 48 30 Q32 30 26 44Z" fill="${hc}"/>`,
    short: `<path d="M27 42 Q27 18 48 18 Q69 18 69 42 Q63 28 48 28 Q33 28 27 42Z" fill="${hc}"/>`,
    curly: `<g fill="${hc}">${[30, 38, 46, 54, 62, 68, 26].map((x, i) => `<circle cx="${x}" cy="${24 + (i % 2) * 4}" r="8"/>`).join('')}</g>`,
    mohawk: `<path d="M42 30 L48 6 L54 30Z" fill="${hc}"/>`,
    grey: `<path d="M27 42 Q27 20 48 20 Q69 20 69 42 Q60 31 48 31 Q36 31 27 42Z" fill="${hc}"/>`,
    long: `<path d="M24 70 Q22 20 48 18 Q74 20 72 70 L66 70 Q66 34 48 30 Q30 34 30 70Z" fill="${hc}"/>`,
    ponytail: `<path d="M27 42 Q27 18 48 18 Q69 18 69 42 Q62 29 48 29 Q34 29 27 42Z" fill="${hc}"/><path d="M68 30 Q82 40 74 62 Q70 48 66 38Z" fill="${hc}"/>`,
    spiky: `<path d="M27 40 L30 20 L36 28 L40 14 L46 26 L52 12 L56 26 L62 16 L64 28 L70 22 L69 40 Q60 30 48 30 Q36 30 27 40Z" fill="${hc}"/>`,
    braid: `<path d="M27 42 Q27 18 48 18 Q69 18 69 42 Q62 29 48 29 Q34 29 27 42Z" fill="${hc}"/><path d="M28 40 Q22 60 30 78" stroke="${hc}" stroke-width="7" fill="none"/>`,
  }[ch.hair] || '';
  const hat = {
    cap: `<path d="M27 32 Q30 14 48 14 Q66 14 69 32Z" fill="#d62828"/><rect x="48" y="28" width="30" height="5" rx="2" fill="#a4161a"/>`,
    straw: `<ellipse cx="48" cy="26" rx="34" ry="7" fill="#e9d8a6"/><path d="M32 26 Q34 8 48 8 Q62 8 64 26Z" fill="#e9d8a6"/><rect x="33" y="20" width="30" height="4" fill="#bc6c25"/>`,
    ranger: `<ellipse cx="48" cy="26" rx="32" ry="6" fill="#7f5539"/><path d="M33 26 Q35 8 48 8 Q61 8 63 26Z" fill="#7f5539"/>`,
    captain: `<path d="M28 30 Q30 12 48 12 Q66 12 68 30Z" fill="#fff"/><rect x="28" y="27" width="40" height="5" fill="#1b263b"/><circle cx="48" cy="20" r="3" fill="#ffd60a"/>`,
    helmet: `<path d="M24 36 Q24 8 48 8 Q72 8 72 36Z" fill="#ffd60a"/><rect x="24" y="33" width="48" height="4" fill="#e0a800"/>`,
    bucket: `<path d="M26 30 L32 10 L64 10 L70 30Z" fill="#f4f1de"/>`, beanie: `<path d="M27 32 Q27 8 48 8 Q69 8 69 32Z" fill="#3a86ff"/><circle cx="48" cy="7" r="5" fill="#ffbe0b"/>`,
    visor: `<rect x="26" y="22" width="44" height="7" rx="3" fill="#f4f1de"/><rect x="48" y="24" width="28" height="5" rx="2" fill="#e9c46a"/>`,
    shades: `<g fill="#111"><rect x="31" y="40" width="14" height="8" rx="3"/><rect x="51" y="40" width="14" height="8" rx="3"/><rect x="44" y="42" width="8" height="2"/></g>`,
  }[ch.hat] || '';
  const flower = ch.flower ? `<g transform="translate(66 32)">${[0, 72, 144, 216, 288].map(a => `<ellipse rx="4" ry="7" fill="#ff4fa3" transform="rotate(${a}) translate(0 -5)"/>`).join('')}<circle r="3" fill="#ffd60a"/></g>` : '';
  const pattern = `<g fill="rgba(255,255,255,.55)">${[[30, 86], [44, 92], [58, 84], [70, 94], [38, 100], [62, 100]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.2"/>`).join('')}</g>`;
  return `<svg viewBox="0 0 96 104" width="${size}" height="${size * 104 / 96}" aria-hidden="true">
    <path d="M14 104 Q14 74 48 72 Q82 74 82 104Z" fill="${sh}"/>${pattern}
    <rect x="42" y="60" width="12" height="14" fill="${sk}"/>
    <ellipse cx="48" cy="44" rx="21" ry="24" fill="${sk}"/>
    ${hair}<circle cx="40" cy="45" r="2.6" fill="#1a1a1a"/><circle cx="56" cy="45" r="2.6" fill="#1a1a1a"/>
    <path d="M39 56 Q48 63 57 56" stroke="#5a2a1a" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    ${hat}${flower}</svg>`;
}

// story chapters by name, no "of 7": the opening is Chapter 1, the last one is the Finale
const chapterName = (m) => m.finale ? 'Finale' : `Chapter ${m.chapter + 1}`;
// a leg's goal as a sentence: "Ride to Ala Wai Harbor", "Sail past Waikīkī", "Fly through the Nuʻuanu Pali", "Land at …"
const legGoal = (L, landing) => {
  const n = L.name || '', verb = ({ bike: 'Ride', heli: 'Fly', boat: 'Sail' })[L.veh] || 'Go';
  if (landing) return 'Land at ' + n;
  const low = n.charAt(0).toLowerCase() + n.slice(1);
  if (/^(Past|Through|Over|Around|Along|Across|Back|Up|Down|Under|Into|Out to|Out past)\b/.test(n)) return verb + ' ' + low;   // ("Back up to the lookout": "Ride back up to the lookout", not "Ride to Back up…")
  if (/^Off\b/.test(n)) return verb + ' to the waters ' + low;
  return verb + ' to ' + n;
};
export class UI {
  constructor(game) {
    this.g = game; this.toastT = 0; this.flashT = 0; this.promptT = 0; this.bannerT = 0; this.mini = $('#mini'); this.mctx = this.mini.getContext('2d'); this.miniT = 0;
    this.objEl = $('#obj'); this.speedEl = $('#spd'); this.unit = 'mph'; this.mapOpen = false; this.locT = 0; this.lastLoc = '';
    this.map = new WorldMap(game, this);
    $('#btnResume').onclick = () => game.pause(false);
    for (const b of document.querySelectorAll('[data-veh]')) b.onclick = () => { game.audio.click(); game.requestVehicle(b.dataset.veh); };
    $('#btnMap').onclick = () => this.map.toggle();
    // touch: tap the action prompt to do it, tap the minimap for the full map
    $('#prompt').addEventListener('pointerdown', e => { if (!$('#prompt').classList.contains('key')) return; e.preventDefault(); game.input.press('KeyE'); });
    this.mini.addEventListener('click', () => { if (!game.menu && !game.titleOn) { game.audio.click(); this.map.toggle(true); } });
    $('#btnPause').onclick = () => game.pause(true);
    $('#btnCam').onclick = () => game.cam.cycle();
    // stuck or lost: from the menu, back on the road (on the water, in the air) — R does the same on a keyboard
    $('#btnUnstick').onclick = () => { game.audio.click(); game.pause(false); setTimeout(() => game.respawn(game.player, true), 80); };
    for (const t of document.querySelectorAll('.tabs button')) t.onclick = () => this.tab(t.dataset.tab);
    // the menu: its ✕, or a click outside it, resumes too
    this.closeOut($('#pause'), () => game.pause(false), '.ph');
    // a landmark card or a phone call: tap or click it to put it away (they used to stay up 9–13 s with no way to close them)
    $('#sight').addEventListener('click', () => this.hideSight());
  }
  hideSight() { const el = $('#sight'); if (!el.classList.contains('on')) return; this.sightT = 0; el.classList.remove('on'); document.body.classList.remove('sightOn'); }
  // every pop-up card also closes from the ✕ in its corner, a click or tap outside it, and Esc (the playtest: "needs to be
  // a way to click out of pop up screens"). fn is what closing means for that card: "later" for a job offer, Continue for
  // a story line or a result, Resume for the menu. into: a row in the card to put the ✕ at the end of (the menu's header)
  closeOut(ov, fn, into) {
    const card = ov && ov.querySelector('.card'); if (!card) return;
    ov._close = fn; ov._openT = performance.now();
    const host = (into && card.querySelector(into)) || card;
    let x = host.querySelector(':scope > .xbtn');
    if (!x) {
      x = document.createElement('button'); x.type = 'button'; x.className = 'xbtn'; x.setAttribute('aria-label', 'Close'); x.title = 'Close (Esc)';
      x.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
      if (host === card) card.prepend(x); else host.appendChild(x);
    }
    x.onclick = (e) => { e.stopPropagation(); const f = ov._close; if (f && ov.classList.contains('on')) { this.g.audio.click(); f(); } };
    if (ov._outBound) return; ov._outBound = true;
    let downAt = 0;
    ov.addEventListener('pointerdown', (e) => { downAt = e.target === ov ? performance.now() : 0; });
    ov.addEventListener('click', (e) => {
      // only a press that started out on the backdrop after the card was up: a thumb still on the stick when a talk opened,
      // or the tap that opened the card, doesn't close it
      if (e.target !== ov || !downAt || downAt - (ov._openT || 0) < 350 || !ov.classList.contains('on')) return;
      downAt = 0; const f = ov._close; if (f) { this.g.audio.click(); f(); }
    });
  }
  // ---------- HUD ----------
  hud(dt) {
    const g = this.g, v = g.player; if (!v) return;
    const sp = v.crashT > 0 ? 0 : v.kmh(), shown = this.unit === 'mph' ? sp * 0.6214 : sp;   // (a bike lying in the road read 66–71)
    this.speedEl.textContent = Math.round(shown);
    this.stackTop();
    $('#unit').textContent = this.unit === 'mph' ? 'MPH' : 'KM/H';
    const Wd = g.weather, wind = Wd && innerWidth > 900 ? ` · WIND ${Math.round(this.unit === 'mph' ? Wd.speed * 2.237 : Wd.speed * 3.6)}` : '';   // phones: no room
    const sub = v.kind === 'heli' ? `ALT ${Math.round(this.unit === 'mph' ? v.pos.y * 3.281 : v.pos.y)}${this.unit === 'mph' ? ' ft' : ' m'}${wind}` : v.kind === 'bike' ? (v.onRoad ? 'GEAR ' + v.gear : 'OFF-ROAD') : (v.cruise > 0.05 ? 'OPEN OCEAN' : 'KNOTS ' + Math.round(sp * 0.54)) + (v.kind === 'boat' ? wind : '');
    $('#sub').textContent = sub;
    $('#boostBar').style.width = Math.round(v.boost * 100) + '%';
    $('#boostBar').classList.toggle('on', v.boosting);
    const cr = $('#cruise'), crOn = (v.cruise || 0) > 0.05; cr.classList.toggle('on', crOn); if (cr.previousElementSibling) cr.previousElementSibling.style.display = crOn ? 'none' : ''; cr.textContent = (v.cruise || 0) > 0.05 ? (g.timelapse > 1 ? `CRUISE ⏩×${g.timelapse}` : `CRUISE ${Math.round((v.cruise || 0) * 100)}%`) : '';
    $('#cash').textContent = fmtMoney(g.save.cash);
    $('#honu').textContent = `${g.save.honu.length}/${g.world.pois.collectibles.length}`;
    $('#clock').textContent = this.clock(g.world.sky.hour);
    if (g.touch) { const vc = $('#vclock'); if (vc) { vc.textContent = $('#clock').textContent; $('#vcash').textContent = $('#cash').textContent; $('#vhonu').textContent = 'honu ' + $('#honu').textContent; } }   // (phones hide the chips: the clock, cash and honu count go in the gap beside MENU)
    // GPS: the street you're on (bike) and the neighbourhood or town around you
    // where you are, always: the street (on the bike), the park / beach / campus / mall you're in, the neighbourhood or town
    this.gpsT = (this.gpsT || 0) - dt;
    if (this.gpsT <= 0) {
      this.gpsT = 0.5; this.area = this.areaAt(v.pos.x, v.pos.z, v.kind);
      const PL = g.world.places, pl = PL && PL.at(v.pos.x, v.pos.z), ft = !pl && PL ? PL.feature(v.pos.x, v.pos.z, false) : null;
      const carn = g.world.punahou && g.world.punahou.isAt(v.pos.x, v.pos.z);   // on the Carnival's field or midway
      const name = carn ? 'Punahou Carnival' : pl ? pl.n : ft ? ft.n : '';   // an outline you're in (or right at the edge of), else a ridge / pass / beach marker you're on
      if (name !== this.placeName) {
        this.placeName = name;
        // left the place whose banner is up (or waiting behind another banner): drop it rather than show a stale name
        if (this.locPlace && this.locPlace !== name && (this.locT > 0 || this.locResume)) { this.locT = 0; this.locResume = 0; this.locPlace = null; $('#loc').classList.remove('on'); }
        // entering somewhere with a name: say so (a park, a beach, a campus…), at most once a minute per place
        const now = performance.now(); this.placeSeen ||= new Map();
        const low = v.kind !== 'heli' || v.pos.y - g.world.heights.h(v.pos.x, v.pos.z) < 60;   // flying over the city: no banner per park
        if (name && (carn || (pl && pl.a > 6000)) && low && now - (this.lastBanner || -1e9) > 12000 && now - (this.placeSeen.get(name) || -1e9) > 60000 && !(g.missions && g.missions.active && (g.touch || innerWidth < 1000))) { this.placeSeen.set(name, now); this.lastBanner = now; this.location(name, g.world.regionAt(v.pos.x, v.pos.z, 3000) || 'oahu', carn ? 'Punahou School' : this.area, true); }
      }
    }
    const road = v.kind === 'bike' && v.roadName ? v.roadName : '', place = this.placeName || '';
    const top = road || place || this.area || '', below = road ? (place || this.area || '') : place ? (this.area || '') : '';
    // free roam: where the story guide or your waypoint is (the floating pin is gone)
    const o = g.objective, mis = g.missions && g.missions.active;
    const ot = o && (o.to || o), next = !mis && o ? `${(o.label || 'Waypoint').replace(/^Story · /, '★ ')} · ${this.dist(Math.hypot(ot.x - v.pos.x, ot.z - v.pos.z))}` : '';   // (a boat's sea route steers at a point up the channel: the distance is to the real place)
    const gpsKey = top + '|' + below + '|' + next;
    if (gpsKey !== this.gpsKey) {
      this.gpsKey = gpsKey; const el = $('#gps');
      el.querySelector('b').textContent = top; el.querySelector('span').textContent = below; el.querySelector('em').textContent = next;
      el.classList.toggle('on', !!top);
    }
    for (const b of document.querySelectorAll('[data-veh]')) b.classList.toggle('on', b.dataset.veh === v.kind);
    // timers
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) $('#flash').classList.remove('on'); }
    if (this.promptT > 0) { this.promptT -= dt; if (this.promptT <= 0) { $('#prompt').classList.remove('on'); if (this.g.touch) this.g.touch.action(''); } }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) { $('#banner').classList.remove('on'); if (this.locResume) { $('#loc').classList.add('on'); this.locT = this.locResume; this.locResume = 0; } } }
    if (this.locT > 0) { this.locT -= dt; if (this.locT <= 0) $('#loc').classList.remove('on'); }
    if (this.sightT > 0) { this.sightT -= dt; if (this.sightT <= 0) { $('#sight').classList.remove('on'); document.body.classList.remove('sightOn'); } }
    // a call or landmark card over the action prompt (on a phone held upright, "Talk to Cousin Sophia" sat on top of Tutu's
    // call): on touch the prompt steps aside while the card is up — the yellow button still says TALK — and with a keyboard,
    // where the prompt shows the key, the card goes
    this.ovlT = (this.ovlT || 0) - dt;
    if (this.ovlT <= 0) {
      this.ovlT = 0.2; const pr = $('#prompt'), sg = $('#sight'), touch = !!this.g.touch && document.body.classList.contains('touchdev'); let hid = false, drop = 0;
      if (this.promptT > 0 && pr.classList.contains('on')) {
        const sh = -(parseFloat(pr.style.marginBottom) || 0), b0 = pr.getBoundingClientRect(), b = { left: b0.left, right: b0.right, top: b0.top - sh, bottom: b0.bottom - sh, width: b0.width };   // (where the pill sits before any drop)
        const over = (a, m) => a.width && b.width && a.bottom > b.top - m && a.top < b.bottom + m && a.right > b.left && a.left < b.right;
        if (this.sightT > 0 && sg.classList.contains('on') && over(sg.getBoundingClientRect(), 8)) { if (touch) hid = true; else this.hideSight(); }
        // phones: the lesson card, a banner or a flash over the pill (held sideways the lesson card covered it). With the
        // yellow button lit the pill steps aside; a pill with something to read ("Slow down to stop") moves down below them
        if (touch && !hid) {
          let low = 0;
          for (const id of ['#coach', '#banner', '#flash']) { const e = $(id), c = e && getComputedStyle(e); if (!c || c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) continue; const a = e.getBoundingClientRect(); if (over(a, 6)) low = Math.max(low, a.bottom); }
          if (low) {
            const want = Math.round(low + 8 - b.top), app = $('#app'); let fl = (app ? app.clientHeight : innerHeight) - 14;
            for (const id of ['#tStick', '#tAct', '#tBoost', '#tRadio']) { const e = $(id), r = e && e.offsetParent !== null ? e.getBoundingClientRect() : null; if (r && r.width && r.right > b.left && r.left < b.right) fl = Math.min(fl, r.top - 6); }
            if (pr.classList.contains('key') || b.bottom + want > fl) hid = true; else drop = want;
          }
        }
      }
      pr.classList.toggle('hid', hid);
      const mb = drop ? -drop + 'px' : ''; if (pr.style.marginBottom !== mb) pr.style.marginBottom = mb;
    }
    this.objective();
    this.miniT -= dt; if (this.miniT <= 0) { this.miniT = 0.08; this.minimap(); }
    if (!g.missions.active) $('#mpanel').classList.remove('on');
  }
  clock(h) { const hh = Math.floor(h), mm = Math.floor((h - hh) * 60); const ap = hh >= 12 ? 'PM' : 'AM'; return `${((hh + 11) % 12) + 1}:${mm < 10 ? '0' : ''}${mm} ${ap}`; }
  honuPing(d, c) {
    const el = this.hpEl || (this.hpEl = $('#honuPing')); if (!el) return;
    const on = d < 900 && !this.g.menu; el.classList.toggle('on', on); if (!on) return;
    // close in: which way it is, from where the camera looks (an arrow: "Hot!" alone left a 200 m circle to search)
    let arrow = '';
    if (d < 500 && c) { const cam = this.g.world.camera, f = cam.getWorldDirection(this._hv || (this._hv = new THREE.Vector3())), p = this.g.player.pos; const a = Math.atan2(c.pos[0] - p.x, c.pos[1] - p.z) - Math.atan2(f.x, f.z), k = Math.round(((a / (Math.PI / 4)) % 8 + 8) % 8); arrow = ' ' + ['↑', '↖', '←', '↙', '↓', '↘', '→', '↗'][k]; }
    const t = (d < 200 ? 'Hot!' : d < 500 ? 'Warmer' : document.body.classList.contains('touchdev') ? 'Honu near' : 'Golden Honu nearby') + arrow;   // (phones: it sits under the speed readout, in a narrow column)
    if (el.dataset.t !== t) { el.dataset.t = t; el.querySelector('span').textContent = t; }
    el.style.setProperty('--p', (0.35 + 1.6 * d / 900).toFixed(2) + 's');
  }
  prompt(html, key) {
    const p = $('#prompt'); if (p.innerHTML !== html) p.innerHTML = html; p.classList.add('on'); p.classList.toggle('key', !!key); this.promptT = 0.25;
    if (this.g.touch) this.g.touch.action(key ? actLabel(html) : '');
  }
  // mission briefing: the whole route on the map, A to B for every leg, with the vehicle each leg uses. Go starts it.
  briefing(m, go) {
    const segs = routeOf(this.g, m); if (!segs.length) return go();
    const map = this.map, el = $('#brief');
    map.brief = { m, segs };
    const total = segs.reduce((a, sg) => a + sg.len, 0);
    const rows = segs.map((sg, i) => `<div class="br"><i style="background:${VC[sg.veh]}"></i><span><b>${segs.length > 1 ? `Leg ${i + 1} · ` : ''}${VNAME[sg.veh]}</b> → ${esc(sg.name)}</span><em>${this.dist(sg.len)}</em></div>`).join('');
    el.innerHTML = `<div class="bt">${esc(m.title)}</div><div class="bs">${segs.length > 1 ? segs.length + ' legs · ' : ''}${this.dist(total)} in all</div><div class="bl">${rows}</div><div class="bb"><button class="back">Back</button><button class="go">Go!</button></div>`;
    map.el.classList.add('brief'); map.toggle(true); map.fitBrief(); map.draw();
    const done = (start) => { map.el.classList.remove('brief'); map.brief = null; map.toggle(false); if (start) go(); };
    el.querySelector('.go').onclick = () => { this.g.audio.click(); done(true); };
    el.querySelector('.back').onclick = () => { this.g.audio.click(); done(false); };
  }
  // now-playing card when you change station (or turn the radio off)
  station(st) {
    const el = $('#station'); if (!el) return;
    el.innerHTML = st ? `<div class="sn">${esc(st.title)}${st.live ? ' <span class="lv">LIVE</span>' : ''}</div><div class="sg">${esc(st.call)} · ${esc(st.genre)}${st.live ? ' · tuning in…' : ''}</div>` : `<div class="sn">Radio off</div>`;
    el.classList.add('on'); clearTimeout(this.stationTO); this.stationTO = setTimeout(() => el.classList.remove('on'), 2600);
  }
  // the top of the screen: the lesson card, the place name, a call or sight card, a flash, the radio station and a
  // banner each have their own spot, and when several were up at once they landed on top of each other (the finale's
  // banner, a sight card and a lesson card all in one place). Each one showing now drops just below anything it overlaps.
  stackTop() {
    const now = performance.now(); if (now - (this.stackAt || 0) < 90) return; this.stackAt = now;
    const placed = [], touch = document.body.classList.contains('touchdev');
    // phones: the Golden Honu ping and the toasts stack too, and those two also keep off the fixed HUD (the speed readout,
    // the buttons bar, the minimap and its street name, the mission panel). They sat on top of all of these: the ping on
    // the clock and cash, a toast under the lesson card or across a banner. Neither goes lower than the stick and the
    // buttons: with no room left it waits.
    const fixed = [], box = (e) => { if (!e || e.offsetParent === null) return null; const c = getComputedStyle(e); if (c.visibility === 'hidden' || +c.opacity < 0.05) return null; const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 ? r : null; };
    const ctrl = [];
    if (touch) {
      for (const id of ['#speedo', '#vbar', '#mini', '#mpanel', '#gps']) { const r = box($(id)); if (r) fixed.push(r); }
      for (const id of ['#tStick', '#tAct', '#tBoost', '#tRadio']) { const r = box($(id)); if (r) ctrl.push(r); }
    }
    const app = $('#app'), AH = app ? app.clientHeight : innerHeight;
    const floorFor = (r) => { let f = AH - 12; for (const c of ctrl) if (r.left < c.right && r.right > c.left) f = Math.min(f, c.top - 8); return f; };   // (the stick and the buttons only count where they are under it)
    const lowToasts = touch && matchMedia('(orientation:landscape) and (max-height:430px)').matches;   // (short landscape: the toasts are at the bottom, between the stick and the buttons)
    // (off: with no room it waits; top: with no room it goes back to its own spot, on top — a toast or the station name is
    // three seconds of news: better read over a card than not shown)
    const AVOID = { '#honuPing': 1, '#toasts': 1, '#flash': 1 },   // (the flash too, since v72: in the Home Screen app the HUD sits 30 px lower and the job panel reached it)
           FLOOR = { '#honuPing': 'off', '#toasts': 'top', '#station': 'top', '#flash': 'top', '#loc': 'top' };
    for (const id of ['#coach', '#loc', '#sight', '#flash', '#station', '#banner', '#honuPing', '#toasts']) {
      const e = $(id); if (!e) continue;
      const added = id === '#honuPing' || id === '#toasts', extra = touch && !!FLOOR[id];
      if (added && (!touch || (id === '#toasts' && lowToasts))) { if (e.style.marginTop) e.style.marginTop = ''; e.classList.remove('stk-off', 'stk-top'); continue; }
      const cs = getComputedStyle(e), sh = parseFloat(e.style.marginTop) || 0, me = id === '#coach', off = e.classList.contains('stk-off');
      if (cs.display === 'none' || (!off && (cs.visibility === 'hidden' || +cs.opacity < 0.05)) || (id === '#honuPing' && !e.classList.contains('on'))) { if (sh && !me) e.style.marginTop = ''; e.classList.remove('stk-off', 'stk-top'); continue; }
      const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4) { e.classList.remove('stk-off', 'stk-top'); continue; }
      const top = r.top - sh; let y = top;
      const all = touch && AVOID[id] ? placed.concat(fixed) : placed;
      for (let pass = 0, moved = true; moved && pass < 8; pass++) { moved = false; for (const p of all) if (r.left < p.right - 4 && r.right > p.left + 4 && y < p.bottom + 8 && y + r.height > p.top - 8) { y = p.bottom + 8; moved = true; } }
      const ns = me ? 0 : Math.max(0, Math.round(y - top));
      if (extra) {   // no room above the stick and the buttons
        const no = ns > 0 && top + ns + r.height > floorFor(r), tp = FLOOR[id] === 'top';
        e.classList.toggle('stk-off', no && !tp); e.classList.toggle('stk-top', no && tp);
        if (no) { if (sh) e.style.marginTop = ''; continue; }
      } else e.classList.remove('stk-off', 'stk-top');
      if (!me && Math.abs(ns - sh) > 1) e.style.marginTop = ns ? ns + 'px' : '';
      placed.push({ left: r.left, right: r.right, top: top + ns, bottom: top + ns + r.height });
    }
  }
  flash(text) { const f = $('#flash'); f.textContent = text; f.classList.add('on'); this.flashT = 1.8; if (this.locT > 0) { this.locT = 0; $('#loc').classList.remove('on'); } }   // a flash outranks the place name (they share the top of the screen)
  banner(title, sub, kind = '') { if (this.locT > 0) { this.locResume = Math.max(2.5, this.locT); this.locT = 0; $('#loc').classList.remove('on'); } const b = $('#banner'); b.className = 'on ' + kind; b.innerHTML = `<div class="bt">${esc(title)}</div>${sub ? `<div class="bs">${esc(sub)}</div>` : ''}`; this.bannerT = 3.2; }
  location(name, island, sub, place = false) { if ((this.g.touch || innerWidth < 1000) && this.g.missions && this.g.missions.active) return;   // phones / narrow windows: the mission panel owns the top of the screen
    const l = $('#loc'); this.locPlace = place ? name : null; l.innerHTML = `<div class="ln">${esc(name)}</div><div class="li">${esc(sub || ISL[island] || '')}</div>`;
    if (this.bannerT > 0) { this.locResume = 3.5; return; }
    l.classList.add('on'); this.locT = 3.5; }
  // a landmark found for the first time: what it is and a line of history
  sight(s, n, total) {
    const el = $('#sight'); el.classList.remove('call'); if (this.locT > 0) { this.locT = 0; $('#loc').classList.remove('on'); }
    el.innerHTML = `<div class="si ${s.kind}">${s.kind === 'b' ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 9l9-5 9 5M5 9v9M9.5 9v9M14.5 9v9M19 9v9M3 20h18"/></svg>' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M2 20l7-11 4 6 3-4 6 9z"/></svg>'}</div>`
      + `<div class="sx"><div class="sk">${s.kind === 'b' ? 'Landmark' : 'Natural wonder'} · ${esc(ISLES[s.isle] || '')}</div><div class="sn">${esc(s.name)}</div><div class="sb">${esc(s.blurb)}</div><div class="sc">${n} of ${total} sights · +$100</div></div><span class="sxb" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></span>`;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); this.sightT = 9; document.body.classList.add('sightOn');   // phones: toasts step below the card
  }
  // a phone call: the landmark card with a face instead of an icon (non-blocking — you keep riding)
  // the player's name wherever the story writes {name|what they'd call you otherwise} — set on the title screen or in
  // Settings, and kept on this device only (never sent to other players: multiplayer has its own nickname)
  // the end of the story: a little while after the last card (time to see the family on the sand), the trip in numbers,
  // who was in it, and the credits, rolling up over the party (the playtest: "no credits and no recap — it just stops")
  endRollWait() {
    clearTimeout(this.endRollTO);
    this.endRollTO = setTimeout(() => { if (performance.now() < this.endRollAt) return this.endRollWait(); if (this.g.missions.active) return; if (this.g.menu > 0) { this.endRollAt = performance.now() + 3000; return this.endRollWait(); } this.endRoll(); }, 1000);   // (gone if you've already started something new)
  }
  endRoll() {
    const g = this.g, M = g.missions, sv = g.save, old = document.getElementById('endroll'); if (old) old.remove();
    const story = M.story, done = story.filter((c) => sv.missions[c.id]).length, mins = Math.round(story.reduce((a, c) => a + ((sv.missions[c.id] && sv.missions[c.id].time) || 0), 0) / 60);
    const jobs = M.list.filter((m) => sv.missions[m.id]).length, isl = (sv.islands || []).length;
    const fam = ['s_tutu', 's_kekoa', 's_pono', 's_hiilei', 's_kawika', 's_nani', 's_kala', 'noe', 's_leilani', 'kahale', 's_kaimana', 's_kanoa', 's_keala', 's_lono'].map((id) => M.chars[id]).filter(Boolean);
    const name = (sv.settings && sv.settings.name) || '';
    const credits = document.getElementById('tab-credits'), body = credits ? credits.innerHTML : '';
    const el = document.createElement('div'); el.id = 'endroll';
    el.innerHTML = `<div class="er"><div class="ert">Tutu's Lei</div><div class="ers">The whole ʻohana is home</div>
      <h4>Your trip</h4><div class="erg"><div><b>${sv.lei.length} of 8</b><span>lei for Tutu</span></div><div><b>${done} of ${story.length}</b><span>chapters</span></div><div><b>${mins < 1 ? 'under 1 min' : mins >= 90 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min'}</b><span>on the story</span></div><div><b>${isl} of 8</b><span>islands</span></div><div><b>${jobs} of ${M.list.length}</b><span>side jobs</span></div><div><b>${sv.honu.length} of ${g.world.pois.collectibles.length}</b><span>Golden Honu</span></div><div><b>${sv.sights.length}</b><span>${sv.sights.length === 1 ? 'sight' : 'sights'} seen</span></div><div><b>${fmtMoney(sv.cash)}</b><span>in the bank</span></div></div>
      <h4>Starring</h4><p class="erc"><b>${esc(name || 'You')}</b></p>
      <h4>With</h4><p class="erc">${fam.map((c) => `${esc(c.name)} <i>${esc(String(c.role || '').split('·')[0].trim())}</i>`).join('<br>')}</p>
      <h4>Made with</h4><div class="erb">${body}</div>
      <div class="ert small">Mahalo for playing</div><div class="ers">Every island is open. Go holoholo.</div></div>
      <button class="btn erskip">Skip</button>`;
    document.getElementById('hud') ? document.getElementById('hud').appendChild(el) : document.body.appendChild(el);
    g.setMenu(true);
    let shut = false; const close = () => { if (shut) return; shut = true; el.classList.add('out'); g.setMenu(false); setTimeout(() => el.remove(), 600); };
    el.querySelector('.erskip').onclick = () => { g.audio.click(); close(); };
    el.querySelector('.er').addEventListener('animationend', close);
    addEventListener('keydown', function k(e) { if (e.code === 'Escape' || e.code === 'Enter') { removeEventListener('keydown', k); close(); } });
  }
  you(text) { const n = (this.g.save && this.g.save.settings && this.g.save.settings.name) || ''; return String(text == null ? '' : text).replace(/\{name(?:\|([^}]*))?\}/g, (_, fb) => n || fb || ''); }
  call(ch, text, foot) {
    text = this.you(text);
    const el = $('#sight'); if (this.locT > 0) { this.locT = 0; $('#loc').classList.remove('on'); }
    el.innerHTML = `<div class="si p">${portrait(ch, 42)}</div><div class="sx"><div class="sk">Phone call</div><div class="sn">${esc(ch.name)}</div><div class="sb">${esc(text)}</div>${foot ? `<div class="sc">${esc(foot)}</div>` : ''}</div><span class="sxb" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></span>`;
    el.classList.add('call'); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); this.sightT = 13; document.body.classList.add('sightOn');
    const A = this.g.audio; A.tone('sine', 880, 880, 0.12, 0.07); setTimeout(() => A.tone('sine', 1175, 1175, 0.18, 0.07), 170);
  }
  toast(text) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = text; $('#toasts').appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3200);
  }
  // the polaroid shows the shot you actually took: render a frame and crop it into the print
  photo(name) {
    const p = $('#photo'), im = p.querySelector('.im'); p.querySelector('.cap').textContent = name;
    try {
      const W = this.g.world, src = W.renderer.domElement; W.render();
      const c = this.snapCv || (this.snapCv = document.createElement('canvas')); c.width = 300; c.height = 212;
      const sw = src.width, sh = src.height, ar = 300 / 212; let cw = sw * 0.8, ch = cw / ar; if (ch > sh * 0.8) { ch = sh * 0.8; cw = ch * ar; }
      c.getContext('2d').drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, 300, 212);
      im.style.backgroundImage = `url(${c.toDataURL('image/jpeg', 0.82)})`;
    } catch (e) { im.style.backgroundImage = ''; }
    p.classList.remove('on'); void p.offsetWidth; p.classList.add('on'); $('#shutter').classList.remove('on'); void $('#shutter').offsetWidth; $('#shutter').classList.add('on');
  }
  countdown(n) {
    const g = this.g; let k = n;
    const step = () => {
      if (k > 0) { this.banner(String(k), '', 'count'); g.audio.beep(false); k--; setTimeout(step, 900); }
      else { this.banner('GO!', '', 'count go'); g.audio.beep(true); }
    };
    step();
  }
  objective() {
    const g = this.g, o = g.objective, el = this.objEl;
    // the floating pin is on unless you switch it off (a new player found it the single most useful thing, hidden in
    // Settings). Not over a card, and not once you're there (it sat on the helicopter over the landing ring)
    const ot0 = o && (o.to || o);
    // and not while a card is up (a call, a landmark, a lesson, a chapter banner): moved aside, it still landed on the card
    // or its buttons on a phone (playtest, v71: on the boat leg the marker covered the call). It comes back when the card goes.
    const cardUp = ['#sight.on', '#coach.on', '#banner.on', '#dialog.on', '#results.on'].some(q => { const e = document.querySelector(q); return e && e.offsetParent !== null; });
    if (!o || g.save.settings.objPin === false || g.menu > 0 || cardUp || Math.hypot(ot0.x - g.player.pos.x, ot0.z - g.player.pos.z) < 40) { el.style.display = 'none'; return; }
    // The marker stands on a stem above the stop, 44 px up on the screen (less near the top), so that straight ahead — where
    // the stop sits on the road's vanishing point — the road stays clear: a raise of 28 m in the world was a few pixels at
    // a mile, and the disc and label covered the road (playtest, v73). Near the stop it fades back: the beam and ring take over.
    const dd = Math.hypot(ot0.x - g.player.pos.x, ot0.z - g.player.pos.z);
    const cam = g.world.camera, p = new THREE.Vector3(o.x, (o.y || 0) + 2, o.z).project(cam);
    const U = cam.userData, W = U.vw || innerWidth, H = U.vh || innerHeight;   // (the view's size, kept by world.resize)
    let x = (p.x * 0.5 + 0.5) * W, y = (-p.y * 0.5 + 0.5) * H; const behind = p.z > 1;
    if (behind) { x = W - x; y = H - y; }
    // on touch screens the bottom ~230 px are thumb controls: keep an edge marker above them
    const m = 60, mb = Math.min(230, H * 0.3), off = behind || x < m || x > W - m || y < m || y > H - mb;   // (the bottom band: thumb controls on a phone, the minimap and speed on a computer)
    const y0 = y; if (!off) y = Math.max(Math.min(y, m), y - 44);   // (the stop on the screen; the marker held up above it)
    if (off) { const cx = W / 2, cy = (H - mb + m) / 2; let dx = x - cx, dy = y - cy; if (behind && Math.abs(dy) < 1) dy = 1; const s = Math.min((W / 2 - m) / Math.abs(dx || 1e-6), ((H - mb - m) / 2) / Math.abs(dy || 1e-6)); x = cx + dx * s; y = cy + dy * s; el.style.setProperty('--a', Math.atan2(dy, dx) + 'rad'); }
    // nor on the HUD: the minimap, the speed readout, the job panel and the buttons (the pin and its label sat on the
    // minimap and the speedometer whenever the target was low in the corners). Their boxes re-read twice a second.
    const now = performance.now();
    if (!this.pinBoxT || now - this.pinBoxT > 500) {
      this.pinBoxT = now; this.pinBoxes = [];
      for (const sel of ['#mini', '#speedo', '#mpanel', '#top', '#gps', '#tStick', '#tAct', '#tBoost', '#tRadio', '#coach.on']) { const e2 = document.querySelector(sel); if (!e2 || e2.offsetParent === null) continue; const r = e2.getBoundingClientRect(); if (r.width > 4 && r.height > 4) this.pinBoxes.push(r); }   // (the stick and the buttons: held sideways, the pin sat on RADIO; and the lesson card: the label ran under it)
    }
    // the label counts too (it runs ~150 px to the right of the pin, to the left near the right edge): it lay across the mission panel
    const fl0 = x > W - 150, lx0 = fl0 ? 130 : 12, lx1 = fl0 ? 12 : 130;
    let pushed = false;
    for (let pass = 0; pass < 3; pass++) for (const r of this.pinBoxes || []) if (x > r.left - lx1 && x < r.right + lx0 && y > r.top - 18 && y < r.bottom + 18) { y = r.top > H / 2 ? r.top - 20 : r.bottom + 20; pushed = true; }   // (more than once: stepping off the minimap can land on the place name above it)
    // never under the call / sight card: on a phone Tutu's first call sat right on top of the pink marker it asks you to follow
    const sg = this.sightEl || (this.sightEl = document.getElementById('sight'));
    if (sg && sg.classList.contains('on')) {
      const r = sg.getBoundingClientRect();
      if (r.height && x > r.left - 40 && x < r.right + 40 && y > r.top - 26 && y < r.bottom + 26) { y = r.bottom + 34 < H - m ? r.bottom + 34 : Math.max(m, r.top - 34); pushed = true; }
    }
    const stem = !off && !pushed && y0 - y > 12 ? y0 - y - 7 : 0; el.style.setProperty('--stem', stem + 'px'); el.classList.toggle('nostem', !stem);   // (moved off the stop to clear the HUD or a card: no stem across it)
    el.classList.toggle('off', off); el.classList.toggle('guide', !!o.guide); el.classList.toggle('flip', x > W - 150);   // near the right edge the label goes on the left, or it is cut off
    el.style.opacity = !off && dd < 220 ? (0.5 + 0.5 * Math.max(0, (dd - 60) / 160)).toFixed(2) : '';
    const ot = o.to || o, d = Math.hypot(ot.x - g.player.pos.x, ot.z - g.player.pos.z);
    el.querySelector('.d').textContent = this.dist(d);
    el.querySelector('.l').textContent = o.label || '';
    el.style.display = 'block'; el.style.transform = `translate(${x}px,${y}px)`;
  }
  // neighbourhood (within ~1.5 km of its centre) > town (by size) > island; out at sea: "off <place>"
  areaAt(x, z, kind) {
    const P = this.g.world.pois; if (!P) return '';
    let best = '', bd = 1e9;
    for (const h of P.hoods || []) { const d = Math.hypot(h.pos[0] - x, h.pos[1] - z); const r = h.mac ? 1500 : 900; if (d < r && d / r < bd) { bd = d / r; best = h.name; } }
    if (!best) for (const t of P.towns) { const r = t.cls === 'city' ? 7000 : t.cls === 'town' ? 4000 : 2500, d = Math.hypot(t.pos[0] - x, t.pos[1] - z); if (d < r && d / r < bd) { bd = d / r; best = t.name; } }
    const H = this.g.world.heights, sea = H.h(x, z) < 0.2 && H.isWater(x, z);
    if (sea) {
      if (best) return 'Off ' + best;
      let nb = '', nd = 9000; for (const t of P.towns) { const d = Math.hypot(t.pos[0] - x, t.pos[1] - z); if (d < nd) { nd = d; nb = t.name; } }
      return nb ? 'Off ' + nb : 'Open ocean';
    }
    if (best) return best;
    const f = this.g.world.places && this.g.world.places.feature(x, z, true); if (f) return 'Near ' + f.n;   // out in the hills: the nearest named peak
    { let nb = '', nd = 15000; for (const t of P.towns) { const d = Math.hypot(t.pos[0] - x, t.pos[1] - z); if (d < nd) { nd = d; nb = t.name; } } if (nb) return 'Outside ' + nb; }
    const k = this.g.world.regionAt(x, z, 3000); return (k && (this.g.world.islandAt(x, z) || REGION_NAME[k])) || '';
  }
  dist(m) { if (this.unit === 'mph') { const ft = m * 3.281; return ft < 1000 ? Math.round(ft) + ' ft' : (m / 1609).toFixed(1) + ' mi'; } return m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km'; }
  minimap() {
    const g = this.g, v = g.player, cv = this.mini, ctx = this.mctx, dpr = Math.min(2, devicePixelRatio || 1);
    const S = cv.clientWidth; if (!S) return; if (cv.width !== S * dpr) { cv.width = cv.height = S * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const H = g.world.heights;
    const range = v.kind === 'heli' ? Math.min(9000, 900 + v.pos.y * 2 + v.hspeed() * 12) : v.kind === 'boat' ? 1400 + v.speed * 25 : 500 + Math.max(0, v.speed) * 10;
    const sc = S / (range * 2), cy = Math.cos(g.cam.yaw), sy = Math.sin(g.cam.yaw);
    // world->screen: rotate so camera forward is up
    const tx = (x, z) => { const dx = x - v.pos.x, dz = z - v.pos.z; const rx = -(dx * cy - dz * sy), rz = -(dx * sy + dz * cy); return [S / 2 + rx * sc, S / 2 + rz * sc]; };
    ctx.clearRect(0, 0, S, S);
    ctx.save(); ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2 - 1, 0, 7); ctx.clip();
    // land and reef shading: sampled into a small bitmap and drawn smoothed, so coastlines read as curves, not stair steps
    const N = 54, cs = S / N;
    if (!this.mpx) { this.mpx = document.createElement('canvas'); this.mpx.width = this.mpx.height = N; this.mpc = this.mpx.getContext('2d'); this.mimg = this.mpc.createImageData(N, N); }
    const px = this.mimg.data;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const sxp = (i + 0.5) * cs - S / 2, syp = (j + 0.5) * cs - S / 2;
      const rx = -sxp / sc, rz = -syp / sc;
      const x = v.pos.x + rx * cy + rz * sy, z = v.pos.z - rx * sy + rz * cy;
      const h = H.raw(x, z, false), l = H.land(x, z);
      const c = (l === 1 || (l < 0 && h > 0.3)) ? (h < 30 ? MINI_C[0] : h < 400 ? MINI_C[1] : h < 1500 ? MINI_C[2] : h < 2800 ? MINI_C[3] : MINI_C[4]) : h > -8 ? MINI_C[5] : MINI_C[6];
      const o = (j * N + i) * 4; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255;
    }
    this.mpc.putImageData(this.mimg, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(this.mpx, 0, 0, S, S);
    const net = g.netAt(v.pos.x, v.pos.z);
    if (net) {
      const es = net.query(v.pos.x - range, v.pos.z - range, v.pos.x + range, v.pos.z + range, range > 2500);
      const maxC = range > 4000 ? 2 : range > 1800 ? 4 : 6;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const pass of [0, 1]) {
        ctx.beginPath();
        for (const e of es) {
          const c = net.ec[e]; if (c > maxC || (net.ef[e] & 2) || net.ea[e] < 0) continue; if ((c <= 2) !== (pass === 1)) continue;
          const s = net.es[e], n = net.np[e]; let [a, b] = tx(net.xy[s * 2], net.xy[s * 2 + 1]); ctx.moveTo(a, b);
          for (let k = 1; k < n; k++) { [a, b] = tx(net.xy[(s + k) * 2], net.xy[(s + k) * 2 + 1]); ctx.lineTo(a, b); }
        }
        ctx.strokeStyle = pass ? '#ffe3a3' : 'rgba(255,255,255,0.72)'; ctx.lineWidth = pass ? 2.4 : 1.3; ctx.stroke();
      }
    }
    // free roam, on the way to the story: the line and the dot are the story's pink (the lesson says "the pink line"; it was orange)
    const storyGuide = !g.missions.active && !!g.objective && /^Story · /.test(g.objective.label || '');
    if (g.gps) { ctx.beginPath(); const p = g.gps; for (let k = 0; k < p.length; k += 2) { const [a, b] = tx(p[k], p[k + 1]); if (k) ctx.lineTo(a, b); else ctx.moveTo(a, b); } ctx.strokeStyle = storyGuide ? '#ff4fa3' : '#ff7a3d'; ctx.lineWidth = 3.2; ctx.stroke(); }
    // markers
    const dot = (x, z, col, r = 4, ring) => { let [a, b] = tx(x, z); const dd = Math.hypot(a - S / 2, b - S / 2); const lim = S / 2 - 8; if (dd > lim) { a = S / 2 + (a - S / 2) / dd * lim; b = S / 2 + (b - S / 2) / dd * lim; } ctx.fillStyle = col; ctx.beginPath(); ctx.arc(a, b, r, 0, 7); ctx.fill(); if (ring) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); } };
    if (!g.missions.active) { for (const s of g.missions.spots) { if (!g.missions.unlocked(s.island)) continue; const d = Math.hypot(s.pos[0] - v.pos.x, s.pos[1] - v.pos.z); if (d < range * 2.2) dot(s.pos[0], s.pos[1], { bike: '#ff8a3d', heli: '#3dd6ff', boat: '#5cff9d' }[s.missions[0].vehicle], 4.5, true); } const ss = g.missions.storySpot; if (ss) dot(ss.pos[0], ss.pos[1], '#ff4fa3', 6, true); }
    if (g.waypoint && !g.missions.active) dot(g.waypoint.x, g.waypoint.z, '#ff4fa3', 5, true);
    // free roam: where to get a helicopter and a boat, always on the minimap (pinned to the rim when far)
    if (!g.missions.active && g.pickups) {
      const badge = (p, col, draw) => { if (!p) return; let [a, b] = tx(p.x, p.z); const dd = Math.hypot(a - S / 2, b - S / 2), lim = S / 2 - 10; if (dd > lim) { a = S / 2 + (a - S / 2) / dd * lim; b = S / 2 + (b - S / 2) / dd * lim; }
        ctx.beginPath(); ctx.arc(a, b, 8, 0, 7); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#05202e'; ctx.stroke(); ctx.strokeStyle = '#05202e'; ctx.fillStyle = '#05202e'; draw(a, b); };
      if (v.kind !== 'heli') badge(g.pickups.heli, '#3dd6ff', (a, b) => { ctx.font = '900 10px "M PLUS Rounded 1c", Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('H', a, b + 0.5); });
      if (v.kind !== 'boat') badge(g.pickups.boat, '#5cff9d', (a, b) => { ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(a, b - 3.2, 1.6, 0, 7); ctx.moveTo(a, b - 1.6); ctx.lineTo(a, b + 4); ctx.moveTo(a - 3, b - 0.5); ctx.lineTo(a + 3, b - 0.5); ctx.moveTo(a - 4, b + 1.5); ctx.quadraticCurveTo(a - 3.2, b + 4.6, a, b + 4.3); ctx.quadraticCurveTo(a + 3.2, b + 4.6, a + 4, b + 1.5); ctx.stroke(); });
    }
    if (g.objective) dot(g.objective.x, g.objective.z, storyGuide ? '#ff4fa3' : '#ffe14a', 5.5, true);
    const R = g.missions.st && g.missions.st.rival; if (R) dot(R.o.position.x, R.o.position.z, '#ff3b30', 4.5, true);
    if (g.mp) g.mp.drawMini(ctx, tx, dot, S, range);   // other players
    ctx.restore();
    // player arrow
    ctx.save(); ctx.translate(S / 2, S / 2); ctx.rotate(-(v.yaw - g.cam.yaw));
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0b2a3a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    // north
    const [nx, ny] = (() => { const a = -g.cam.yaw; return [S / 2 + Math.sin(a + Math.PI) * (S / 2 - 10), S / 2 + Math.cos(a + Math.PI) * (S / 2 - 10)]; })();
    // (a bigger badge: an 11 px orange N on the rim went unnoticed — "there is no compass")
    ctx.fillStyle = 'rgba(6,28,44,.92)'; ctx.beginPath(); ctx.arc(nx, ny, 8.5, 0, 7); ctx.fill(); ctx.strokeStyle = '#ff7a3d'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = '900 11px "M PLUS Rounded 1c", Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', nx, ny + 0.5);
  }
  // ---------- missions ----------
  goalText(L) { return legGoal(L, false); }
  missionStart(m, M) {
    if (this.locT > 0 || this.locResume) { this.locT = 0; this.locResume = 0; $('#loc').classList.remove('on'); }
    const sg = $('#sight'); if (sg.classList.contains('call') && this.sightT > 0) { this.sightT = 0; sg.classList.remove('on'); document.body.classList.remove('sightOn'); }
    const p = $('#mpanel'); p.classList.add('on'); p.classList.toggle('story', !!m.story);
    p.querySelector('.mt').textContent = m.title; p.querySelector('.mv').textContent = (m.story ? chapterName(m) : TNAME[m.type]) + ' · ' + VCHAIN(m);
    const r = p.querySelector('.mradio'); if (r) r.classList.remove('on');
  }
  // a line of family chatter over the radio, shown in the mission panel
  // every word of a card must show: drop the picture, then go smaller, then let the whole card scroll with its buttons
  // kept in reach — before anything is cut off (at 1280×720 Sophia's first lines stopped mid-sentence, with where to go in
  // the hidden half; the chapter card hid its "Next" line; on a phone the cut came even sooner)
  fitCard(ov) {
    const c = ov && ov.querySelector('.card'); if (!c) return;
    const run = () => {
      c.classList.remove('fit1', 'fit2', 'fit3');
      const over = () => [...c.querySelectorAll('.say, .stats, .opts')].some(e => e.offsetParent && e.scrollHeight > e.clientHeight + 2);
      for (const k of ['fit1', 'fit2', 'fit3']) { if (!over()) break; c.classList.add(k); }
    };
    run(); requestAnimationFrame(run); clearTimeout(this.fitTO); this.fitTO = setTimeout(run, 300);   // (again once the fonts are in)
  }
  radio(ch, text) {
    const p = $('#mpanel'), r = p.querySelector('.mradio'); if (!r || !ch) return;
    text = this.you(text);
    r.innerHTML = `<div class="rp">${portrait(ch, 34)}</div><div><b>${esc(ch.name)}</b><span>${esc(text)}</span></div>`;
    r.classList.remove('on'); void r.offsetWidth; r.classList.add('on');
    clearTimeout(this.radioTO); this.radioTO = setTimeout(() => r.classList.remove('on'), 9000);
    this.g.audio.tone('square', 1320, 1320, 0.04, 0.03); setTimeout(() => this.g.audio.tone('square', 1760, 1760, 0.05, 0.03), 70);
  }
  // a story beat: who is talking, what they say, then carry on
  storyTalk(ch, text, done) {
    const g = this.g, d = $('#dialog');
    d.querySelector('.por').innerHTML = portrait(ch, 110);
    d.querySelector('.nm').textContent = ch.name; d.querySelector('.rl').textContent = ch.role;
    d.querySelector('.say').textContent = this.you(text); d.querySelector('.opts').innerHTML = '';
    d.classList.add('on', 'talk'); g.setMenu(true); g.audio.music && g.audio.music.hold(true); this.fitCard(d);
    const go = d.querySelector('.go'), no = d.querySelector('.no'), label = go.textContent;
    go.textContent = 'Continue'; no.style.display = 'none';
    let shut = false;
    const close = () => { if (shut) return; shut = true; d.classList.remove('on', 'talk'); go.textContent = label; no.style.display = ''; g.setMenu(false); g.audio.music && g.audio.music.hold(false); removeEventListener('keydown', key); g.input && g.input.edges.clear(); done && done(); };
    const key = (e) => { if (e.code === 'Enter' || e.code === 'KeyE' || e.code === 'Space' || e.code === 'Escape') { e.preventDefault(); g.audio.click(); close(); } };
    setTimeout(() => addEventListener('keydown', key), 350);
    go.onclick = () => { g.audio.click(); close(); };
    this.closeOut(d, close);   // (a story line has only Continue: the ✕ or a click outside carries on too)
  }
  missionHud(M) {
    const st = M.st, m = M.active; if (!st) return;
    const p = $('#mpanel'); let obj = '';
    if (m.type === 'race') { obj = st.phase === 'countdown' ? 'Get ready…' : `Checkpoint ${Math.min(st.cp + 1, st.ringObjs.length)} of ${st.ringObjs.length}`; const R = st.rival; if (R && st.phase !== 'countdown') obj += R.t !== null ? ` · ${R.name} finished` : ` · ${R.name} ${Math.abs(R.gap || 0) < 15 ? 'alongside' : R.gap > 0 ? this.dist(R.gap) + ' ahead' : this.dist(-R.gap) + ' behind'}`; }
    if (m.type === 'delivery' || m.type === 'ferry') obj = 'Deliver to ' + st.dest.name;
    if (m.type === 'rescue') obj = st.phase === 'goto' ? (m.vehicle === 'heli' ? (m.kind === 'sea' ? 'Land on the water beside the paddler' : 'Hover low & slow over the victim') : 'Pull up slowly beside the swimmer') : 'Land at ' + st.dest.name;
    if (m.type === 'photo') obj = `Photos ${st.tlist.filter(t => t.done).length}/${st.tlist.length} — get the landmark in frame`;
    if (m.type === 'fire') obj = `Hot spots left: ${st.flist.filter(f => f.hp > 0).length} · Bucket ${Math.round(this.g.player.bucket.fill * 100)}%`;
    if (m.type === 'spot') obj = `Spotted ${st.spotted}/${m.count}`;
    if (m.legs) {
      const L = m.legs[Math.max(0, st.leg)];
      obj = st.phase === 'xfer' ? 'Switching vehicles…' : (m.legs.length > 1 && !m.story ? `Leg ${st.leg + 1}/${m.legs.length} · ` : '') + legGoal(L, L.veh === 'heli' && !L.pass && st.dest && Math.hypot(st.dest.x - this.g.player.pos.x, st.dest.z - this.g.player.pos.z) < 400);
      if (m.story) { const v = p.querySelector('.mv'), t = `${chapterName(m)} · ${VNAME[L.veh]}`; if (v.textContent !== t) v.textContent = t; }
    }
    const O0 = this.g.objective, O = O0 && (O0.to || O0); if (O && !['race', 'photo', 'fire', 'spot'].includes(m.type) && st.phase !== 'xfer') obj += ' · ' + this.dist(Math.hypot(O.x - this.g.player.pos.x, O.z - this.g.player.pos.z));
    p.querySelector('.mo').textContent = obj;
    p.querySelector('.mtime').textContent = st.phase === 'countdown' || m.story ? '' : (st.limit ? fmtTime(Math.max(0, st.limit - st.t)) : fmtTime(st.t));
    p.querySelector('.mtime').classList.toggle('low', st.limit && st.limit - st.t < 20);
    const meter = p.querySelector('.meter');
    if (m.special || st.comfortOn) { meter.style.display = ''; meter.querySelector('i').style.width = Math.round(st.meter * 100) + '%'; meter.querySelector('span').textContent = { melt: 'Shave ice', fragile: 'Cargo', smooth: 'Comfort', warm: 'Hot bread', cold: 'Cooler' }[m.special] || 'Comfort'; }
    else meter.style.display = 'none';
    if (st.phase !== 'countdown' && !m.story) { const par = M.par(m); p.querySelector('.mpar').textContent = (st.t <= par ? 'Gold ' : 'Silver ') + fmtTime(st.t <= par ? par : par * (m.type === 'race' ? 1.18 : 1.3)); } else p.querySelector('.mpar').textContent = '';
  }
  // under a job's offer: the Garage ride it suits — yours (you'll take it), or where to get it
  ridePick(d, m) {
    let el = d.querySelector('.ridepick'); if (!el) { el = document.createElement('div'); el.className = 'ridepick'; const say = d.querySelector('.say'); say.parentNode.insertBefore(el, say.nextSibling); }
    const G = garageSave(this.g.save), kinds = m.legs ? [...new Set(m.legs.map((L) => L.veh))] : [m.vehicle], out = [];
    for (const k of kinds) {
      const id = bestRide(m, k); if (!id || id === RIDES[k][0].id) continue;
      const r = rideOf(k, id), own = G.own[k].includes(id);
      // not yours yet: the story never sells you a ride mid-chapter (it lends what it needs, and Chapter 8 used to tell
      // you to buy the $5,200 rescue helicopter it hands you free ten minutes later); a side job mentions the price, and
      // that a chapter still to come gives it away
      if (!own && m.story) continue;
      const gift = !own && r.gift && !this.g.save.missions[r.gift] && this.g.missions.byId.get(r.gift);
      out.push(own ? (G.auto ? `<b>${esc(r.name)}</b> — yours, you’ll take it` : `<b>${esc(r.name)}</b> suits this (yours — switch on job picks in the Garage)`)
        : `<b>${esc(r.name)}</b> suits this — in the Garage, ${fmtMoney(r.price)}` + (gift ? ` (or free with ${esc(chapterName(gift))})` : ''));
    }
    el.innerHTML = out.length ? `<span>Best ride:</span> ${out.join(' · ')}` : '';
    el.style.display = out.length ? '' : 'none';
  }
  dialog(spot, onPick) {
    const g = this.g, ch = g.missions.chars[spot.giver], d = $('#dialog');
    const list = spot.missions;
    d.querySelector('.por').innerHTML = portrait(ch, 110);
    d.querySelector('.nm').textContent = ch.name; d.querySelector('.rl').textContent = ch.role;
    let sel = list.find(m => !g.save.missions[m.id]) || list[0];
    const render = () => {
      chapterArt(d, sel);
      d.querySelector('.say').textContent = this.you(sel.intro);
      this.ridePick(d, sel);
      d.querySelector('.opts').innerHTML = list.map(m => { const s = g.save.missions[m.id]; const kind = m.story ? chapterName(m) : TNAME[m.type]; return `<button class="opt ${m === sel ? 'sel' : ''} ${m.story ? 'st' : ''}" data-id="${m.id}"><b>${esc(m.title)}</b><span>${kind} · ${VCHAIN(m)} · ${fmtMoney(m.reward)}</span>${m.story ? `<em class="new">story</em>` : s ? `<em style="--m:${MEDAL[s.medal] || '#888'}">${s.medal || 'done'}</em>` : '<em class="new">new</em>'}</button>`; }).join('');
      for (const b of d.querySelectorAll('.opt')) b.onclick = () => { sel = g.missions.byId.get(b.dataset.id); g.audio.click(); render(); };
      // two or three jobs from one person: the button says which one you're starting (the first was picked for you, and
      // a player who didn't notice the list started the wrong one)
      d.querySelector('.go').textContent = list.length > 1 ? `Start: ${sel.title}` : "Shoots, let's go!";
      this.fitCard(d);
    };
    render();
    d.classList.add('on'); g.setMenu(true); g.audio.music && g.audio.music.hold(true);
    let shut = false;   // a double tap must not close twice (the menu count would drop under another open screen) or start twice
    const close = () => { if (shut) return false; shut = true; d.classList.remove('on'); g.setMenu(false); g.audio.music && g.audio.music.hold(false); removeEventListener('keydown', key); g.input && g.input.edges.clear(); return true; };   // the closing key must not also pause / re-talk
    const key = (e) => { if (e.code === 'Enter' || e.code === 'KeyE') { e.preventDefault(); if (close()) onPick(sel); } if (e.code === 'Escape') close(); };
    setTimeout(() => addEventListener('keydown', key), 150);
    d.querySelector('.go').onclick = () => { if (close()) onPick(sel); };
    d.querySelector('.no').onclick = () => { if (close()) g.audio.click(); };
    this.closeOut(d, close);   // ✕ / outside = "Bumbye (later)"
  }
  // back after the page closed (a phone out of memory, a crash, a reload) in the middle of a story chapter: carry on
  // from the last stop reached, or later from the storyteller (start() picks the checkpoint up either way)
  resumeOffer(m, L, done, onGo) {
    const g = this.g, ch = g.missions.chars[m.giver], d = $('#dialog'); if (!ch || !L) return;
    d.querySelector('.por').innerHTML = portrait(ch, 110);
    d.querySelector('.nm').textContent = ch.name; d.querySelector('.rl').textContent = ch.role;
    chapterArt(d, m);
    d.querySelector('.say').textContent = `Eh, you came back! ${m.title} stay waiting — you already made ${done === 1 ? 'one stop' : done + ' stops'}, those stay saved. Next: ${legGoal(L, false)}. We go?`;
    d.querySelector('.opts').innerHTML = '';
    d.classList.add('on'); g.setMenu(true); g.audio.music && g.audio.music.hold(true); this.fitCard(d);
    let shut = false;
    const close = () => { if (shut) return false; shut = true; d.classList.remove('on'); g.setMenu(false); g.audio.music && g.audio.music.hold(false); removeEventListener('keydown', key); g.input && g.input.edges.clear(); return true; };
    const key = (e) => { if (e.code === 'Enter' || e.code === 'KeyE') { e.preventDefault(); if (close()) onGo(); } if (e.code === 'Escape') close(); };
    setTimeout(() => addEventListener('keydown', key), 150);
    d.querySelector('.go').onclick = () => { if (close()) { g.audio.click(); onGo(); } };
    const later = () => { if (close()) this.toast(`${m.title} will pick up from there when you start it again`); };
    d.querySelector('.no').onclick = () => { g.audio.click(); later(); };
    this.closeOut(d, later);
  }
  results(m, ok, text, cash, medal, t, first, extra) {
    const g = this.g, r = $('#results'), X = extra || {}, ch = (m.finale && ok && g.missions.chars.s_tutu) || g.missions.chars[m.giver];   // (the story's last card is Tutu's)
    r.querySelector('.por').innerHTML = portrait(ch, 90);
    r.querySelector('.rt').textContent = ok ? (m.story ? (X.finale ? 'Story complete!' : 'Chapter complete!') : 'Mission passed!') : 'Mission failed';
    r.querySelector('.rt').className = 'rt ' + (ok ? 'ok' : 'bad');
    r.querySelector('.rm').textContent = m.story ? `${chapterName(m)} · ${m.title}` : m.title;
    chapterArt(r, ok ? m : null);
    r.querySelector('.say').textContent = this.you(text);
    r.querySelector('.medal').innerHTML = ok && medal ? `<div class="md" style="--m:${MEDAL[medal]}">${medal.toUpperCase()}</div>` : ok && m.story && (X.lei || []).length ? leiChips(X.lei, 'won') : '';
    const par = m.story ? 0 : g.missions.par(m);
    const nextTxt = X.next ? `<div class="wide"><span>Next</span><b>${esc(X.next.title)} — ${esc(g.missions.chars[X.next.giver].name)}${X.here ? ', right here' : ''}</b></div>` : '';
    r.querySelector('.stats').innerHTML = ok ? (m.story ? `<div><span>Lei</span><b>${g.save.lei.length} of 8</b></div><div><span>Earned</span><b>${fmtMoney(cash)}</b></div>${nextTxt}` : `<div><span>Time</span><b>${fmtTime(t)}</b></div>${par && medal !== 'gold' ? `<div><span>Gold</span><b>${fmtTime(par)}</b></div>` : ''}<div><span>Earned</span><b>${fmtMoney(cash)}</b></div>${first ? '<div><span>Bonus</span><b>First clear</b></div>' : ''}`) : `<div><span>Time</span><b>${fmtTime(t)}</b></div>`;
    r.querySelector('button.ok').textContent = X.onClose ? 'Next chapter' : 'Continue';
    r.classList.add('on'); g.setMenu(true); g.audio.music && g.audio.music.hold(true); this.fitCard(r);   // (the radio pauses while a mission card is up: Music.hold)
    let shut = false;
    const close = () => { if (shut) return false; shut = true; r.classList.remove('on'); g.setMenu(false); g.audio.music && g.audio.music.hold(false); removeEventListener('keydown', key); g.input && g.input.edges.clear(); if (X.onClose) setTimeout(X.onClose, 60); else if (X.finale) { setTimeout(() => this.banner('Lei of the Eight Islands', 'Every island is open — go play', 'gold'), 300); this.endRollAt = performance.now() + 16000; this.endRollWait(); } return true; };
    const key = (e) => { if (e.code === 'Enter' || e.code === 'KeyE' || e.code === 'Escape') { e.preventDefault(); close(); } };
    setTimeout(() => addEventListener('keydown', key), 400);
    r.querySelector('button.ok').onclick = () => { if (close()) g.audio.click(); };
    r.querySelector('button.retry').style.display = ok ? 'none' : '';
    r.querySelector('button.retry').onclick = () => { if (!close()) return; g.audio.click(); g.missions.start(m); };
    this.closeOut(r, close);   // ✕ / outside = Continue (or Next chapter)
  }
  // ---------- pause menu ----------
  tab(name) {
    for (const t of document.querySelectorAll('.tabs button')) t.classList.toggle('on', t.dataset.tab === name);
    for (const p of document.querySelectorAll('.tabp')) p.classList.toggle('on', p.id === 'tab-' + name);
    if (name === 'missions') this.renderMissions();
    if (name === 'garage') this.renderGarage();
    if (name === 'settings') this.renderSettings();
    if (name === 'friends') this.renderFriends();
    if (name === 'controls') renderHowTo(this.g, $('#tab-controls'));
  }
  modeLine(m) {
    return { story: 'Just you: Tutu’s story, with her calls and the pink pin. Nobody else sees you, and you don’t see them.',
      free: 'Just you, with no story calls or pink pin — ride anywhere. Tutu’s story waits in Missions whenever you want it.',
      coop: 'Only your party: up to 4 friends you invite and let in. Nobody else sees you.',
      open: 'Everyone playing nearby sees you on the road, in the air and on their maps — and you see them.' }[m] || '';
  }
  // ---------- multiplayer: the Friends tab (only when there's a server to play on) ----------
  mpReady() {
    if (document.querySelector('.tabs button[data-tab="friends"]')) return;
    const tabs = document.querySelector('.tabs'), first = document.querySelector('.tabp'); if (!tabs || !first) return;
    const b = document.createElement('button'); b.dataset.tab = 'friends'; b.textContent = 'Friends'; b.onclick = () => this.tab('friends');
    tabs.insertBefore(b, tabs.children[1] || null);
    const p = document.createElement('div'); p.id = 'tab-friends'; p.className = 'tabp'; first.parentNode.insertBefore(p, first.nextSibling);
  }
  mpRefresh() { const p = document.getElementById('tab-friends'); if (p && p.classList.contains('on')) this.renderFriendsLive(); }
  renderFriends() {
    const g = this.g, mp = g.mp, el = document.getElementById('tab-friends'); if (!el || !mp) return;
    const st = g.save.settings, inp = 'min-width:0;width:9.5em;padding:9px 12px;border-radius:12px;border:0;font:inherit;font-weight:900;background:rgba(255,255,255,.12);color:inherit';
    el.innerHTML = `
      <h3>You <small>what other players see</small></h3>
      <div class="set"><span>Nickname</span><div class="seg"><input id="mpNick" maxlength="14" value="${esc(mp.nick)}" autocomplete="off" spellcheck="false" style="${inp}"><button id="mpNickSave">Save</button><button id="mpNickRand">Random</button></div></div>
      <p class="sum" id="mpNickMsg">Up to 14 letters or numbers. No links, @names or phone numbers, and some words aren’t allowed.</p>
      <label class="set"><span>Other players’ names</span><input id="mpNames" type="checkbox" ${st.mpNames !== false ? 'checked' : ''}></label>
      <p class="sum">The nickname tags over other riders. Turned off, you still see them, just without names.</p>
      <div id="mpLive"></div>`;
    const nick = el.querySelector('#mpNick'), msg = el.querySelector('#mpNickMsg');
    el.querySelector('#mpNickSave').onclick = () => { g.audio.click(); const ok = mp.setNick(nick.value); if (ok) { nick.value = mp.nick; msg.textContent = `Saved — you’re “${mp.nick}” to everyone else.`; } else msg.textContent = 'That name can’t be used — try another.'; };
    el.querySelector('#mpNickRand').onclick = () => { g.audio.click(); nick.value = autoName(); msg.textContent = 'Press Save to use it.'; };
    el.querySelector('#mpNames').onchange = (e) => { st.mpNames = e.target.checked; g.persist(); };
    this.renderFriendsLive();
  }
  // the parts that change while the tab is open (redrawn without touching what you're typing)
  renderFriendsLive() {
    const g = this.g, mp = g.mp, el = document.getElementById('mpLive'); if (!el || !mp) return;
    // playing solo (Story, Free roam): nobody connected — the way into the two multiplayer modes
    if (g.mode === 'story' || g.mode === 'free') {
      el.innerHTML = `
      <h3>Playing solo <small>${g.mode === 'free' ? 'free roam' : 'story'}</small></h3>
      <p class="sum">Nobody else sees you, and you don’t see them. To play with others:</p>
      <div class="set"><span>Friends you invite · up to 4</span><button class="btn pri" id="mpToCoop">Co-op party</button></div>
      <div class="set"><span>Everyone online nearby</span><button class="btn" id="mpToOpen">Ride with others</button></div>
      <p class="sum">Your story, cash and rides come with you either way. Change back any time in Settings › Game mode.</p>`;
      el.querySelector('#mpToCoop').onclick = () => { g.audio.click(); g.setMode('coop'); this.renderFriendsLive(); };
      el.querySelector('#mpToOpen').onclick = () => { g.audio.click(); g.setMode('open'); this.toast('Riding with everyone online nearby'); this.renderFriendsLive(); };
      return;
    }
    const P = mp.party, L = P ? mp.partyMembers() : [], n = mp.peers.size;
    const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, title = (id) => { const m = g.missions.byId.get(id); return m ? m.title : ''; };
    const status = (q) => q.m ? `${esc(title(q.m))}${q.ph === 'won' ? ' · done in ' + fmt(q.t) : q.ph === 'lost' ? ' · didn’t make it' : ' · on it'}` : 'exploring';
    const inp = 'min-width:0;width:8.5em;padding:9px 12px;border-radius:12px;border:0;font:inherit;font-weight:900;background:rgba(255,255,255,.12);color:inherit;text-transform:uppercase;letter-spacing:1px';
    const keep = el.querySelector('#mpCode'), typed = keep ? keep.value : '';
    const code = P ? P.code.toUpperCase().replace(/^(.{4})(.{4})$/, '$1-$2') : '';
    let party;
    if (P && P.iHost) party = `
        <p class="sum">Invite only: friends need your invite, and you let each one in. Party code <b class="pcode">${esc(code)}</b></p>
        <div class="set"><span>Invite friends</span><button class="btn pri" id="mpInvite">Send invite</button></div>
        ${P.waiting.map((q) => `<div class="set knockrow"><span><b style="color:${q.c}">●</b> ${esc(mp.nameOf(q))} <small>wants to join</small></span><span class="seg"><button class="pri" data-in="${esc(q.dk)}">Let in</button><button data-no="${esc(q.dk)}">No</button></span></div>`).join('')}
        ${L.map((q, i) => `<div class="set"><span>${i === 0 ? '★ ' : ''}<b style="color:${q.c}">●</b> ${esc(mp.nameOf(q))}</span><span>${status(q)}${!q.me ? ` <button class="btn mini" data-out="${esc(q.dk)}">Remove</button>` : ''}</span></div>`).join('')}
        <p class="sum">You’re the host (★): start any mission and your party starts it with you.</p>
        <button class="btn" id="mpLeave">End party</button>`;
    else if (P && P.inside) party = `
        <p class="sum">Party <b class="pcode">${esc(code)}</b> — only people the host lets in.</p>
        ${L.map((q, i) => `<div class="set"><span>${i === 0 ? '★ ' : ''}<b style="color:${q.c}">●</b> ${esc(mp.nameOf(q))}</span><span>${status(q)}</span></div>`).join('')}
        <p class="sum">The host (★) picks the mission — you’ll start right beside them.</p>
        <button class="btn" id="mpLeave">Leave party</button>`;
    else if (P) party = `
        <p class="sum">Waiting for ${P.host ? '<b>' + esc(mp.nameOf(P.host)) + '</b>' : 'the host'} to let you in… (party <b class="pcode">${esc(code)}</b>)</p>
        <button class="btn" id="mpLeave">Stop waiting</button>`;
    else party = `
        <p class="sum">Parties are invite only. Start one and send the invite to friends you know — you let each one in. Got an invite? Open its link, or type the code.</p>
        <div class="set"><span>New party</span><button class="btn pri" id="mpNew">Start a party</button></div>
        <div class="set"><span>Join with a code</span><div class="seg"><input id="mpCode" maxlength="9" placeholder="ABCD-1234" autocomplete="off" spellcheck="false" style="${inp}"><button id="mpJoin">Join</button></div></div>`;
    el.innerHTML = `
      ${g.mode === 'coop' ? `<h3>Co-op <small>your party only</small></h3>
      <p class="sum">Only your party sees you, and you see only them — nobody else online. To ride with everyone nearby, pick Ride with others in Settings › Game mode.</p>` : `<h3>Around you <small id="mpCount">${n ? n + ' online nearby' : 'nobody nearby yet'}</small></h3>
      <p class="sum">Riding with others: everyone playing within a few miles shows up on the road, in the air and on your maps. There’s no chat — just ride together. Other players only get your nickname, your color and where you are in the game, and nothing is saved.</p>`}
      <h3>Party <small>invite only · up to 4</small></h3>${party}`;
    const codeEl = el.querySelector('#mpCode'); if (codeEl) codeEl.value = typed;
    const on = (id, f) => { const b = el.querySelector(id); if (b) b.onclick = f; };
    on('#mpNew', () => { g.audio.click(); mp.joinParty(mp.newCode(), false, true); });
    on('#mpJoin', () => { g.audio.click(); const c = codeEl.value.replace(/[^a-z0-9]/gi, ''); if (!/^[a-z0-9]{8}$/i.test(c)) { this.toast('Party codes are 8 letters and numbers'); return; } mp.joinParty(c); });
    on('#mpLeave', () => { g.audio.click(); mp.leaveParty(); });
    on('#mpInvite', () => { g.audio.click(); this.sendInvite(); });
    for (const b of el.querySelectorAll('[data-in]')) b.onclick = () => { g.audio.click(); mp.letIn(b.dataset.in); this.knock(null, b.dataset.in); };
    for (const b of el.querySelectorAll('[data-no]')) b.onclick = () => { g.audio.click(); mp.turnAway(b.dataset.no); this.knock(null, b.dataset.no); };
    for (const b of el.querySelectorAll('[data-out]')) b.onclick = () => { g.audio.click(); mp.turnAway(b.dataset.out); };
  }
  // the invite: the phone's share sheet where there is one (Messages, WhatsApp…), else the link copied
  async sendInvite() {
    const mp = this.g.mp, P = mp && mp.party; if (!P) return;
    const url = mp.inviteLink(P.code), code = P.code.toUpperCase().replace(/^(.{4})(.{4})$/, '$1-$2');
    const text = `Ride with me in Holoholo! Party code ${code}`;
    try { if (navigator.share) { await navigator.share({ title: 'Holoholo party', text, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(`${text} — ${url}`); this.toast('Invite link copied — paste it to your friends'); }
    catch (e) { this.toast(`Party code ${code} — friends type it in Friends`); }
  }
  // someone at the party's door: a small card for the host (one at a time; the rest wait their turn)
  knock(q, done) {
    const el = document.getElementById('knock'); if (!el) return;
    this.knocks = this.knocks || [];
    if (q) { if (!this.knocks.some((k) => k.dk === q.dk)) this.knocks.push(q); }
    else if (done) this.knocks = this.knocks.filter((k) => k.dk !== done);
    else this.knocks = [];
    const mp = this.g.mp, P = mp && mp.party;
    if (P) this.knocks = this.knocks.filter((k) => P.waiting.some((w) => w.dk === k.dk) || k === q);
    const k = this.knocks[0];
    if (!k || !P || !P.iHost) { el.classList.remove('on'); return; }
    el.innerHTML = `<div class="kt"><b style="color:${k.c}">●</b> <b>${esc(mp.nameOf(k))}</b> wants to join your party</div><div class="kb"><button class="btn pri" data-k="in">Let in</button><button class="btn" data-k="no">No</button></div>`;
    el.querySelector('[data-k=in]').onclick = () => { this.g.audio.click(); mp.letIn(k.dk); this.knock(null, k.dk); this.mpRefresh(); };
    el.querySelector('[data-k=no]').onclick = () => { this.g.audio.click(); mp.turnAway(k.dk); this.knock(null, k.dk); this.mpRefresh(); };
    el.classList.add('on');
  }
  renderMissions() {
    const g = this.g, M = g.missions, byIsl = {};
    for (const m of M.list) (byIsl[m.island] ||= []).push(m);
    const done = M.list.filter(m => g.save.missions[m.id]).length;
    const next = M.nextChapter(), act = M.active;
    // the story card: eight lei to gather, where to go next
    let story = `<div class="storyc"><div class="sh"><b>Tutu's Lei</b><span>${next ? (next.finale ? 'Finale' : `Next: ${chapterName(next)}`) : 'Complete'} · ${g.save.lei.length} of 8 lei</span></div>`;
    story += `<div class="leis all">${LEI.map(l => `<div class="lei ${g.save.lei.includes(l.id) ? 'got' : ''}" style="--c:${l.c}"><i></i><b>${l.name}</b><em>${l.isl}</em></div>`).join('')}</div>`;
    if (next) {
      const ch = M.chars[next.giver], sp = M.storySpot, can = !act && sp && g.reachable(sp.pos[0], sp.pos[1]);
      story += `<div class="sn"><span><b>${esc(next.title)}</b> — talk to ${esc(ch.name)} (${esc(ch.role.split('·').pop().trim())}). Follow the pink beam.</span>${can ? '<button class="btn sgo">Go there</button>' : ''}</div>`;
    } else story += `<div class="sn"><span>Every island is open. Mahalo for playing the story!</span></div>`;
    const doneCh = M.story.filter(c => g.save.missions[c.id] && g.reachable(c.at[0], c.at[1]));
    if (doneCh.length && !act) story += `<div class="srp"><span>Play again</span>${doneCh.map(c => `<button class="srb" data-id="${c.id}">${c.chapter + 1}. ${esc(c.title)}</button>`).join('')}</div>`;
    story += '</div>';
    const actCard = act ? `<div class="actc"><span>On a mission: <b>${esc(act.title)}</b></span><button class="btn danger mquit">Quit mission</button></div>` : '';
    const order = ['oahu', 'maui', 'hawaii', 'kauai'];
    const secs = order.filter(k => byIsl[k]).map(k => {
      const open = M.unlocked(k), ms = byIsl[k];
      const rows = ms.map(m => { const s = g.save.missions[m.id]; return `<button class="mrow" data-id="${m.id}" ${open && !act ? '' : 'disabled'}><i class="vdot ${m.vehicle}"></i><b>${esc(m.title)}</b><span>${m.legs ? 'Relay · ' + VCHAIN(m) : TNAME[m.type]}</span>${s ? `<em style="--m:${MEDAL[s.medal] || '#888'}">${s.medal || 'done'}</em>` : `<em class="new">${open ? 'open' : '🔒'}</em>`}</button>`; }).join('');
      return `<h3>${REGION_NAME[k]} <small>${[REGION_SUB[k], open ? '' : 'locked'].filter(Boolean).join(' · ')}</small></h3>${open ? '' : `<p class="lock">🔒 Get to ${islesOf(k, 'or')} by helicopter or boat to open these ${ms.length} jobs — fast travel there opens after your first visit.</p>`}<div class="mlist">${rows}</div>`;
    }).join('');
    const seen = new Set(g.save.sights), byI = {};
    for (const s of SIGHTS) (byI[s.isle] ||= []).push(s);
    const sights = `<h3>Sights <small>${seen.size} of ${SIGHTS.length} seen · get close and look to discover</small></h3><div class="sights">` + Object.keys(ISLES).filter(k => byI[k]).map(k => `<div class="sgi"><b>${ISLES[k]}</b>${byI[k].map(s => seen.has(s.id) ? `<div class="sg got"><i class="${s.kind}"></i><span><b>${esc(s.name)}</b><em>${esc(s.blurb)}</em></span></div>` : `<div class="sg"><i class="${s.kind}"></i><span><b>${esc(s.name)}</b><em>Not visited yet</em></span></div>`).join('')}</div>`).join('') + '</div>';
    $('#tab-missions').innerHTML = story + actCard + `<p class="sum">${g.touch ? 'Tap' : 'Click'} a job to go straight to the person who gives it. ${done} of ${M.list.length} side jobs complete · ${g.save.honu.length} of ${g.world.pois.collectibles.length} Golden Honu found · ${seen.size} of ${SIGHTS.length} sights seen</p>` + secs + sights;
    for (const b of document.querySelectorAll('#tab-missions .mrow')) b.onclick = () => { const m = M.byId.get(b.dataset.id); g.audio.click(); g.pause(false); const k = m.legs ? m.legs[0].veh : m.vehicle; g.travelTo(m.at[0], m.at[1], k === 'boat' ? 'bike' : k, m); };   // (boat jobs: you meet the giver on land; the job hands you the boat)
    for (const b of document.querySelectorAll('#tab-missions .srb')) b.onclick = () => { const c = M.byId.get(b.dataset.id); g.audio.click(); g.pause(false); g.replayChapter(c); };
    const sg = $('#tab-missions .sgo'); if (sg) sg.onclick = () => { const sp = M.storySpot, L0 = sp.missions[0].legs[0]; g.audio.click(); g.pause(false); g.travelTo(sp.pos[0], sp.pos[1], L0.veh === 'boat' ? 'bike' : L0.veh); };
    const q = $('#tab-missions .mquit'); if (q) { let armed = false; q.onclick = () => { if (!armed) { armed = true; q.textContent = 'Tap again to quit'; return; } M.quit(); g.pause(false); }; }
  }
  // the Garage: each kind's three rides (ride one, buy one, or see which chapter gives it), then that kind's upgrades
  // and paint, which carry across its rides
  renderGarage() {
    const g = this.g, U = g.save.upgrades, G = garageSave(g.save), el = $('#tab-garage');
    const bars = (v) => { const n = Math.max(1, Math.min(5, Math.round((v - 0.8) / 0.1) + 1)); return `<span class="bars">${[0, 1, 2, 3, 4].map((i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`; };
    const STAT = { bike: [['Speed', (s) => s.speed], ['Pick-up', (s) => s.accel], ['Grip', (s) => s.grip]], heli: [['Speed', (s) => s.speed], ['Agility', (s) => s.handle], ['Steadiness', (s) => 2 - s.steady]], boat: [['Speed', (s) => s.speed], ['Pick-up', (s) => s.accel], ['Rough water', (s) => 2 - s.swell]] };
    const chName = (id) => { const m = g.missions.byId.get(id); return m ? chapterName(m) : 'the story'; };
    const ride = (k, r) => {
      const own = G.own[k].includes(r.id), on = G.ride[k] === r.id, cost = r.price;
      const btn = on ? `<button class="rb on" disabled>In use</button>` : own ? `<button class="rb" data-ride="${k}:${r.id}">${{ bike: 'Ride it', heli: 'Fly it', boat: 'Take it' }[k] || 'Use it'}</button>` : `<button class="rb buy" data-buy="${k}:${r.id}" ${g.save.cash < cost ? 'disabled' : ''}>${fmtMoney(cost)}${g.save.cash < cost ? `<small>need ${fmtMoney(cost - g.save.cash)} more</small>` : ''}</button>`;
      return `<div class="ride ${on ? 'on' : ''}"><div class="rh"><b>${esc(r.name)}</b>${btn}</div><p>${esc(r.blurb)}</p>
        <div class="rs">${STAT[k].map(([n, f]) => `<span>${n}${bars(f(r.stats))}</span>`).join('')}</div>
        <div class="rg">Best for: ${esc(r.good)}${!own && r.gift ? ` · <em>free with ${esc(chName(r.gift))}</em>` : ''}</div></div>`;
    };
    el.innerHTML = `<p class="sum">Cash ${fmtMoney(g.save.cash)} — earn more from jobs and Golden Honu.</p>
      <label class="set"><span>Jobs hand you their best ride (if it’s yours)</span><input id="gAuto" type="checkbox" ${G.auto ? 'checked' : ''}></label>` +
      ['bike', 'heli', 'boat'].map(k => `<div class="gcard"><h3>${VNAME[k]}</h3>${RIDES[k].map((r) => ride(k, r)).join('')}
        <h4>Upgrades <small>for every ${VNAME[k].toLowerCase()}</small></h4>${UPGRADES.map(([u, n, d]) => { const lv = U[k][u]; const cost = 600 * (lv + 1) * (k === 'heli' ? 1.5 : 1); return `<div class="up"><div><b>${n}</b><span>${d}</span></div><div class="pips">${[0, 1, 2].map(i => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div><button data-k="${k}" data-u="${u}" ${lv >= 3 || g.save.cash < cost ? 'disabled' : ''}>${lv >= 3 ? 'Maxed' : fmtMoney(cost)}</button></div>`; }).join('')}
        <div class="paints">${PAINTS[k].map(c => `<button class="sw ${g.save.paint[k] === c ? 'on' : ''}" style="background:${c}" data-k="${k}" data-c="${c}" aria-label="paint ${c}"></button>`).join('')}</div></div>`).join('');
    // spending takes two taps: the first one asks (one click used to spend $2,600 with no way back)
    const arm = (b, text) => {
      if (b.dataset.armed && Date.now() - +b.dataset.armed < 4000) return true;
      b.dataset.armed = Date.now(); if (!b.dataset.label) b.dataset.label = b.textContent; b.textContent = text; b.classList.add('arm'); g.audio.click();
      setTimeout(() => { if (b.isConnected && b.classList.contains('arm')) { b.textContent = b.dataset.label; b.classList.remove('arm'); delete b.dataset.armed; } }, 4000);
      return false;
    };
    for (const b of el.querySelectorAll('.up button')) b.onclick = () => { const k = b.dataset.k, u = b.dataset.u, lv = U[k][u], cost = 600 * (lv + 1) * (k === 'heli' ? 1.5 : 1); if (g.save.cash >= cost && lv < 3) { if (!arm(b, `Buy? ${fmtMoney(cost)}`)) return; g.save.cash -= cost; U[k][u]++; g.persist(); g.audio.cash(); const nm = (UPGRADES.find(x => x[0] === u) || [u, u])[1]; this.toast(`${nm} upgraded — level ${U[k][u]} of 3`); this.renderGarage(); } };
    for (const b of el.querySelectorAll('.sw')) b.onclick = () => { g.save.paint[b.dataset.k] = b.dataset.c; g.persist(); g.audio.click(); g.repaint(b.dataset.k); this.renderGarage(); };
    for (const b of el.querySelectorAll('[data-ride]')) b.onclick = () => { const [k, id] = b.dataset.ride.split(':'); g.audio.click(); g.useRide(k, id, true); this.toast(`${rideOf(k, id).name} — ready`); this.renderGarage(); };
    for (const b of el.querySelectorAll('[data-buy]')) b.onclick = () => {
      const [k, id] = b.dataset.buy.split(':'), r = rideOf(k, id);
      if (G.own[k].includes(id) || g.save.cash < r.price) return;
      const gift = r.gift && !g.save.missions[r.gift] && g.missions.byId.get(r.gift);
      if (!arm(b, gift ? `Free with ${chName(r.gift)} — buy now?` : `Buy for ${fmtMoney(r.price)}?`)) return;
      g.save.cash -= r.price; G.own[k].push(id); g.audio.cash(); g.useRide(k, id, true); g.persist(); this.toast(`${r.name} is yours`); this.renderGarage();
    };
    const au = el.querySelector('#gAuto'); if (au) au.onchange = (e) => { G.auto = e.target.checked; g.persist(); };
  }
  // ---------- your game: how it's saved, a backup code, restoring one, starting over (Settings, at the top) ----------
  ago(t) { const s = Math.round((Date.now() - t) / 1000); return s < 20 ? 'just now' : s < 90 ? 'a minute ago' : s < 3600 ? Math.round(s / 60) + ' minutes ago' : 'over an hour ago'; }
  yourGame() {
    const g = this.g, E = appEnv(), sv = g.save, jobs = Object.keys(sv.missions || {}).length;
    const where = E.standalone ? 'in the Holoholo app on this device' : 'in this browser on this device';
    const last = g.saveErr ? '<b class="warn">This browser isn’t letting the game save</b> (a private tab?) — play in a normal tab, and keep a backup code.' : `Last saved ${g.savedAt ? this.ago(g.savedAt) : 'when you started'}.`;
    const ios = E.ios && !E.standalone && !E.framed ? ' On iPhone and iPad, Safari clears a site’s save after 7 days away — add Holoholo to your Home Screen (How to play › Play it like an app) and it stays.' : '';
    return `<h3 class="ch">Your game</h3>
      <p class="sum">${sv.lei.length} of 8 lei · ${jobs} ${jobs === 1 ? 'job' : 'jobs'} · ${fmtMoney(sv.cash)}. Saved automatically ${where} — every 30 seconds, after every job and when you leave. ${last}${ios}</p>
      <div class="set"><span>Backup code</span><div class="seg"><button id="sBack">Back up</button><button id="sRest">Restore</button></div></div>
      <p class="sum">A code that holds this whole game. Keep it to play on another phone or computer, to move into the Home Screen app, or before you start over.</p>
      <div class="set"><span>Start again from the beginning</span><button id="sReset" class="danger">Start over…</button></div>
      <h3 class="ch">Settings</h3>`;
  }
  // a small pop-up card of its own (backup, restore, start over): it closes from its ✕, a click outside, Esc or its buttons
  modal(id, html) {
    const g = this.g; let ov = document.getElementById(id);
    if (!ov) { ov = document.createElement('div'); ov.id = id; ov.className = 'ov mini'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.innerHTML = '<div class="card glass mcard"></div>'; ($('#app') || document.body).appendChild(ov); }
    const card = ov.querySelector('.card'); card.innerHTML = html; card.querySelector('.xbtn') && card.querySelector('.xbtn').remove();
    ov.classList.add('on'); g.setMenu(true);
    let shut = false;
    const close = () => { if (shut) return false; shut = true; ov.classList.remove('on'); g.setMenu(false); removeEventListener('keydown', key); g.input && g.input.edges.clear(); return true; };
    const key = (e) => { if (e.code === 'Escape') { e.preventDefault(); close(); } };
    setTimeout(() => addEventListener('keydown', key), 200);
    this.closeOut(ov, close);
    return { ov, card, close };
  }
  async backup() {
    const g = this.g, E = appEnv(); g.persist();
    let code; try { code = await packSave(g.save); } catch (e) { this.toast('Couldn’t make a backup code here — try again'); return; }
    const nm = (g.save.settings && g.save.settings.name) || '';
    const { card, close } = this.modal('mBackup', `<div class="mt">Back up your game</div>
      <p>This code is your whole game${nm ? ` — ${esc(nm)}’s` : ''}: ${g.save.lei.length} of 8 lei and ${fmtMoney(g.save.cash)}. Keep it somewhere safe, like a note or a message to yourself. To play it on another phone or computer, or in the Home Screen app: <b>Settings › Restore</b>, and paste it in.</p>
      <textarea class="mcode" readonly rows="4" spellcheck="false" aria-label="Save code">${code}</textarea>
      <div class="row"><button class="btn pri mCopy">Copy code</button>${navigator.share ? '<button class="btn mShare">Share…</button>' : ''}${E.ios ? '' : '<button class="btn mFile">Save as file</button>'}<button class="btn mDone">Done</button></div>
      <p class="sum mMsg" aria-live="polite"></p>`);
    const ta = card.querySelector('textarea'), msg = card.querySelector('.mMsg');
    ta.addEventListener('focus', () => ta.select());
    card.querySelector('.mDone').onclick = () => { if (close()) g.audio.click(); };
    card.querySelector('.mCopy').onclick = async () => {
      g.audio.click(); let ok = false;
      try { await navigator.clipboard.writeText(code); ok = true; } catch (e) { try { ta.focus(); ta.select(); ok = document.execCommand('copy'); } catch (e2) { } }
      msg.textContent = ok ? 'Copied — paste it into a note or a message to yourself.' : 'Select the code and copy it.';
    };
    const sh = card.querySelector('.mShare'); if (sh) sh.onclick = async () => { g.audio.click(); try { await navigator.share({ title: 'Holoholo save', text: code }); msg.textContent = 'Shared.'; } catch (e) { } };
    const fl = card.querySelector('.mFile'); if (fl) fl.onclick = () => {
      g.audio.click();
      const a = document.createElement('a'), d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      a.href = URL.createObjectURL(new Blob([code + '\n'], { type: 'text/plain' })); a.download = `holoholo-save-${day}.txt`;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      msg.textContent = `Saved as holoholo-save-${day}.txt in your downloads.`;
    };
  }
  restore() {
    const g = this.g;
    const { card, close } = this.modal('mRestore', `<div class="mt">Restore a game</div>
      <p>Paste a code from <b>Back up</b>, or open a backup file. It takes the place of the game on this device.</p>
      <textarea class="mcode" rows="4" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="HOLO1-…" aria-label="Save code"></textarea>
      <input type="file" accept=".txt,text/plain" hidden>
      <div class="row"><button class="btn mFile">Open a file…</button><button class="btn mNo">Cancel</button><button class="btn pri mGo">Restore</button></div>
      <p class="sum mMsg" aria-live="polite"></p>`);
    const ta = card.querySelector('textarea'), msg = card.querySelector('.mMsg'), fi = card.querySelector('input[type=file]'), go = card.querySelector('.mGo');
    card.querySelector('.mNo').onclick = () => { if (close()) g.audio.click(); };
    card.querySelector('.mFile').onclick = () => { g.audio.click(); fi.click(); };
    fi.onchange = async () => { const f = fi.files && fi.files[0]; if (!f) return; try { ta.value = (await f.text()).trim(); armed = ''; go.textContent = 'Restore'; msg.textContent = 'Code loaded — press Restore.'; } catch (e) { msg.textContent = 'Couldn’t read that file.'; } };
    let armed = '';
    ta.addEventListener('input', () => { armed = ''; go.textContent = 'Restore'; msg.textContent = ''; });
    go.onclick = async () => {
      g.audio.click();
      let s;
      try { s = await unpackSave(ta.value); }
      catch (e) { msg.textContent = e.message === 'old' ? 'This browser is too old to read that code — update it, or restore on another browser.' : e.message === 'save' ? 'That isn’t a Holoholo save.' : 'That code isn’t complete — copy the whole thing, from HOLO to the end.'; return; }
      const v = ta.value.replace(/\s+/g, '');
      if (armed !== v) {
        armed = v; const n = Object.keys(s.missions || {}).length, who = s.settings && s.settings.name ? esc(cleanName(s.settings.name) || '') : '';
        msg.innerHTML = `Found ${who ? `<b>${who}</b>’s game` : 'a game'}: ${s.lei.length} of 8 lei, ${n} ${n === 1 ? 'job' : 'jobs'}, ${fmtMoney(s.cash)}. It replaces the game here — press <b>Restore</b> again to load it.`;
        go.textContent = 'Restore — load it'; return;
      }
      // (names pass the same check as typed ones: a pasted code is the one way in that skips the title screen's box)
      if (s.settings) { s.settings.name = cleanName(s.settings.name || '') || ''; if (s.settings.nick) s.settings.nick = cleanName(s.settings.nick) || ''; }
      close(); this.toast('Loading your game…'); if (!g.restoreSave(s)) this.toast('Couldn’t save on this device — is it a private tab?');
    };
  }
  startOver() {
    const g = this.g, sv = g.save, n = Object.keys(sv.missions || {}).length;
    const { card, close } = this.modal('mStart', `<div class="mt">Start over?</div>
      <p>This erases the game on this device — <b>${sv.lei.length} of 8 lei</b>, <b>${n} ${n === 1 ? 'job' : 'jobs'}</b>, <b>${fmtMoney(sv.cash)}</b>, your rides, honu and sights — and starts again at the Punahou Carnival, with the tutorial.</p>
      <p class="sum">Graphics, sound and control settings stay. Want this game back one day? <button class="lnk mBack">Back it up first</button></p>
      <div class="row"><button class="btn mNo">Keep playing</button><button class="btn danger mYes">Start over</button></div>`);
    card.querySelector('.mNo').onclick = () => { if (close()) g.audio.click(); };
    card.querySelector('.mBack').onclick = () => { g.audio.click(); close(); this.backup(); };
    card.querySelector('.mYes').onclick = () => { g.audio.click(); close(); this.toast('Starting over — aloha, new beginnings!'); if (!g.startOver()) this.toast('Couldn’t save on this device — is it a private tab?'); };
  }
  renderSettings() {
    const g = this.g, s = g.save.settings;
    // how you're playing (v75): the title screen's four, changed here without restarting (the multiplayer two only where
    // there's a server)
    const multi = !!(g.mp && g.mp.avail), MODE = [['story', 'Story'], ['free', 'Free roam'], ...(multi ? [['coop', 'Co-op party'], ['open', 'Ride with others']] : [])];
    $('#tab-settings').innerHTML = this.yourGame() + `
      <label class="set"><span>Game mode</span><select id="sMode">${MODE.map(([v, n]) => `<option value="${v}" ${g.mode === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <p class="sum" id="sModeMsg">${this.modeLine(g.mode)}</p>
      <div class="set"><span>Your name</span><div class="seg"><input id="sName" maxlength="14" value="${esc(s.name || '')}" placeholder="What Tutu calls you" autocomplete="off" autocapitalize="words" spellcheck="false" style="min-width:0;width:10em;padding:9px 12px;border-radius:12px;border:0;font:inherit;font-weight:900;font-size:16px;background:rgba(255,255,255,.12);color:inherit"><button id="sNameSave">Save</button></div></div>
      <p class="sum" id="sNameMsg">The family calls you by it in the story. It stays on this device — other players only ever see your multiplayer nickname.</p>
      <label class="set"><span>Graphics</span><select id="sQ">${['Low (phones)', 'Medium', 'High', 'Ultra'].map((n, i) => `<option value="${i}" ${s.quality === i ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="set"><span>Shadows</span><input id="sSh" type="checkbox" ${s.shadows !== false ? 'checked' : ''}></label>
      <label class="set"><span>Units</span><select id="sU"><option value="mph" ${s.units === 'mph' ? 'selected' : ''}>Miles (mph, ft)</option><option value="kmh" ${s.units === 'kmh' ? 'selected' : ''}>Metric (km/h, m)</option></select></label>
      <label class="set"><span>Music</span><input id="sM" type="range" min="0" max="1" step="0.05" value="${s.music}"></label>
      <label class="set"><span>Sound effects</span><input id="sS" type="range" min="0" max="1" step="0.05" value="${s.sfx}"></label>
      <label class="set"><span>Time of day</span><select id="sT"><option value="1" ${s.timeFlow === 1 ? 'selected' : ''}>Flowing (40-min day)</option><option value="0" ${s.timeFlow === 0 ? 'selected' : ''}>Frozen</option><option value="4" ${s.timeFlow === 4 ? 'selected' : ''}>Fast (10-min day)</option></select></label>
      <p class="sum">Story chapters run the clock slower and start in daylight. Frozen keeps the sky where it is.</p>
      <div class="set"><span>Jump to</span><div class="seg">${[['Sunrise', 'sunrise'], ['Morning', 9], ['Noon', 'noon'], ['Sunset', 'sunset'], ['Night', 'night']].map(([n, h]) => `<button data-h="${h}">${n}</button>`).join('')}</div></div>
      <label class="set"><span>Music</span><select id="sMS"><option value="studio" ${s.musicStyle !== 'band' ? 'selected' : ''}>Recorded tracks</option><option value="band" ${s.musicStyle === 'band' ? 'selected' : ''}>Live synth band</option></select></label>
      <label class="set"><span>Radio</span><select id="sR">${[...STATIONS.map((st, i) => [i, `${st.title}${st.live ? ' (live)' : ''} — ${st.genre}`, st.live]).filter(([, , lv]) => !!lv === (g.liveMode && !g.liveBlocked)), [STATIONS.length, 'Off']].map(([i, n]) => `<option value="${i}" ${g.radio === i ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <label class="set"><span>Story guide</span><input id="sGd" type="checkbox" ${s.guide !== false ? 'checked' : ''}></label>
      <p class="sum">Between chapters: a pink pin and line to whoever has the next part of the story.</p>
      <label class="set"><span>Lessons &amp; tips</span><input id="sCo" type="checkbox" ${s.coach !== false ? 'checked' : ''}></label>
      <p class="sum">The step-by-step cards for each vehicle, the map and the extras. Replay any of them from How to play.</p>
      <label class="set"><span>Floating destination pin</span><input id="sPin" type="checkbox" ${s.objPin !== false ? 'checked' : ''}></label>
      <p class="sum">A marker floating over where you're headed, with the distance.</p>
      <label class="set"><span>Time-lapse crossings</span><input id="sTL" type="checkbox" ${s.timelapse !== false ? 'checked' : ''}></label>
      <p class="sum">Long boat and helicopter trips speed up when you cruise in open water or sky.</p>
      <label class="set"><span>Weather</span><select id="sW">${[['calm', 'Clear skies'], ['showers', 'Island weather (changes daily)'], ['storms', 'Stormy (rain, lightning, big seas)']].map(([v, n]) => `<option value="${v}" ${g.weather.mode() === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      ${g.world.meta.pimg ? `<label class="set"><span>Ground</span><select id="sG"><option value="satellite" ${g.world.imagery.style !== 'painted' ? 'selected' : ''}>Satellite photo (Sentinel-2)</option><option value="painted" ${g.world.imagery.style === 'painted' ? 'selected' : ''}>Painted map (land cover)</option></select></label>` : ''}
      <label class="set"><span>Performance readout</span><input id="sF" type="checkbox" ${s.fps ? 'checked' : ''}></label>
      ${g.touch ? `<label class="set"><span>Touch controls</span><select id="sC"><option value="0" ${!s.bigControls ? 'selected' : ''}>Standard size</option><option value="1" ${s.bigControls ? 'selected' : ''}>Large</option></select></label>` : ''}
      ${g.touch && navigator.vibrate ? `<label class="set"><span>Vibration</span><input id="sV" type="checkbox" ${s.vibrate !== false ? 'checked' : ''}></label>` : ''}`;
    const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
    const saveName = () => { const raw = $('#sName').value, n = cleanName(raw); if (raw.trim() && !n) { $('#sNameMsg').textContent = 'That name can’t be used — try another.'; return; } s.name = n; g.persist(); $('#sName').value = n; $('#sNameMsg').textContent = n ? `Saved — Tutu will call you ${n}.` : 'Cleared — the family will call you keiki.'; g.audio.click(); };
    on('#sNameSave', 'click', saveName); on('#sName', 'keydown', e => { e.stopPropagation(); if (e.key === 'Enter') saveName(); });
    on('#sQ', 'change', e => { s.quality = +e.target.value; g.applySettings(); g.persist(); });
    on('#sSh', 'change', e => { s.shadows = e.target.checked; g.applySettings(); g.persist(); });
    on('#sU', 'change', e => { s.units = e.target.value; g.applySettings(); g.persist(); });
    on('#sM', 'input', e => { s.music = +e.target.value; g.applySettings(); g.persist(); });
    on('#sS', 'input', e => { s.sfx = +e.target.value; g.applySettings(); g.persist(); });
    on('#sT', 'change', e => { s.timeFlow = +e.target.value; g.persist(); });
    on('#sR', 'change', e => { g.setRadio(+e.target.value); });
    on('#sF', 'change', e => { s.fps = e.target.checked; g.applySettings(); g.persist(); });
    on('#sTL', 'change', e => { s.timelapse = e.target.checked; g.persist(); });
    on('#sGd', 'change', e => { s.guide = e.target.checked; g.guide = null; g.persist(); });
    on('#sMode', 'change', e => {
      const was = g.mode, got = g.setMode(e.target.value); e.target.value = got; $('#sModeMsg').textContent = this.modeLine(got);
      if (got === was) return;
      this.toast({ story: 'Story — just you', free: 'Free roam — just you, no story calls', coop: 'Co-op party — start one or join with a code', open: 'Riding with everyone online nearby' }[got]);
      if (got === 'coop' && g.mp && !g.mp.party) this.tab('friends');   // (co-op needs a party: start one or knock on one there)
    });
    on('#sCo', 'change', e => { s.coach = e.target.checked; if (!s.coach && g.coach && g.coach.mode === 'auto') g.coach.stop('off'); g.persist(); });
    on('#sPin', 'change', e => { s.objPin = e.target.checked; g.persist(); });
    on('#sW', 'change', e => { s.weather = e.target.value; g.persist(); });
    on('#sMS', 'change', e => { s.musicStyle = e.target.value; g.persist(); g.audio.music && g.audio.music.setStudio(s.musicStyle !== 'band'); });
    if ($('#sG')) on('#sG', 'change', e => { s.ground = e.target.value; g.persist(); g.world.setGround(s.ground); g.ui.toast(s.ground === 'painted' ? 'Painted map — repainting the islands…' : 'Satellite photo — reloading imagery…'); });
    if ($('#sC')) on('#sC', 'change', e => { s.bigControls = e.target.value === '1'; g.applySettings(); g.persist(); });
    if ($('#sV')) on('#sV', 'change', e => { s.vibrate = e.target.checked; g.applySettings(); g.persist(); });
    for (const b of document.querySelectorAll('#tab-settings [data-h]')) b.onclick = () => { g.world.sky.hour = g.world.sky.at(b.dataset.h); g.audio.click(); this.toast(`Jumped to ${b.textContent.toLowerCase()} — ${this.clock(g.world.sky.hour)}`); };
    on('#sBack', 'click', () => { g.audio.click(); this.backup(); });
    on('#sRest', 'click', () => { g.audio.click(); this.restore(); });
    on('#sReset', 'click', () => { g.audio.click(); this.startOver(); });
  }
}

class WorldMap {
  constructor(game, ui) {
    this.g = game; this.ui = ui; this.el = $('#map'); this.cv = $('#mapc'); this.ctx = this.cv.getContext('2d'); this.img = null;
    this.view = { cx: 0, cz: 0, scale: 0.002 }; this.pop = $('#mappop'); this.sel = null;
    const meta = game.world.meta.map; this.mb = meta.bounds;
    const im = new Image(); im.onload = () => { this.img = im; if (this.open) this.draw(); }; im.src = 'data/' + meta.file;
    let drag = null, pinch = null, moved = false;
    const pts = new Map();
    this.cv.addEventListener('pointerdown', e => { this.cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); drag = { x: e.clientX, y: e.clientY }; moved = false; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: this.view.scale }; } });
    this.cv.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()]; this.view.scale = Math.min(0.35, Math.max(0.0004, pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d)); moved = true; this.draw(); return; }
      if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 4) moved = true;
      this.view.cx -= dx / this.view.scale; this.view.cz -= dy / this.view.scale; drag = { x: e.clientX, y: e.clientY }; this.draw();
    });
    this.cv.addEventListener('pointerup', e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!moved && pts.size === 0) this.click(e); drag = pts.size ? drag : null; });
    this.cv.addEventListener('wheel', e => { e.preventDefault(); const f = e.deltaY > 0 ? 0.85 : 1.18; this.zoomAt(e.offsetX, e.offsetY, f); }, { passive: false });
    $('#mapClose').onclick = () => this.toggle(false);
    $('#mapZin').onclick = () => this.zoomAt(this.cv.clientWidth / 2, this.cv.clientHeight / 2, 1.4);
    $('#mapZout').onclick = () => this.zoomAt(this.cv.clientWidth / 2, this.cv.clientHeight / 2, 0.7);
    $('#mapMe').onclick = () => { this.view.cx = this.g.player.pos.x; this.view.cz = this.g.player.pos.z; this.draw(); };
    $('#mapAll').onclick = () => { this.fitAll(); this.draw(); };
    addEventListener('resize', () => this.open && this.draw());
  }
  // "All islands": Niʻihau to Kumukahi and Kauaʻi's north shore to Ka Lae, fitted in the band between the title bar and
  // the legend (it zoomed 25% past the map's bounds and slid east: Kauaʻi's north shore and Ka Lae were off a laptop
  // screen, Niʻihau off a phone held upright)
  fitAll() {
    const ll = (lon, lat) => this.g.world.ll(lon, lat);
    const x0 = ll(-160.27, 21.9)[0], z0 = ll(-159.4, 22.25)[1], x1 = ll(-154.79, 19.5)[0], z1 = ll(-155.68, 18.9)[1];
    const W = this.cv.clientWidth || 800, Hh = this.cv.clientHeight || 600, cr = this.cv.getBoundingClientRect();
    const bar = document.querySelector('#map .mapbar'), leg = document.querySelector('#map .legend');
    const top = bar ? Math.max(0, bar.getBoundingClientRect().bottom - cr.top) + 8 : 60;
    const bot = leg && leg.offsetParent !== null ? Math.max(0, cr.bottom - leg.getBoundingClientRect().top) + 8 : 40;
    const aw = Math.max(80, W - 24), ah = Math.max(80, Hh - top - bot);
    const sc = Math.min(aw / (x1 - x0), ah / (z1 - z0)) * 0.94;
    this.view.scale = sc; this.view.cx = (x0 + x1) / 2; this.view.cz = (z0 + z1) / 2 - (top + ah / 2 - Hh / 2) / sc;
  }
  zoomAt(sx, sy, f) { const [wx, wz] = this.toWorld(sx, sy); this.view.scale = Math.min(0.35, Math.max(0.0004, this.view.scale * f)); const [nx, nz] = this.toWorld(sx, sy); this.view.cx += wx - nx; this.view.cz += wz - nz; this.draw(); }
  toWorld(sx, sy) { return [this.view.cx + (sx - this.cv.clientWidth / 2) / this.view.scale, this.view.cz + (sy - this.cv.clientHeight / 2) / this.view.scale]; }
  toScreen(x, z) { return [(x - this.view.cx) * this.view.scale + this.cv.clientWidth / 2, (z - this.view.cz) * this.view.scale + this.cv.clientHeight / 2]; }
  toggle(v) {
    const g = this.g, want = v === undefined ? !this.open : !!v;
    if (want === this.open) { if (want) this.draw(); return; }   // already open/closed: don't count the menu twice (input would stay locked)
    this.open = want;
    if (!want && this.tileCache) this.tileCache.clear();          // satellite tiles only live while the map is up (phone memory)
    if (!this.open && this.brief) { this.brief = null; this.el.classList.remove('brief'); }   // closing the map backs out of a briefing
    this.el.classList.toggle('on', this.open); g.setMenu(this.open); this.pop.classList.remove('on');
    if (this.open) { const w = this.cv.clientWidth || 800; this.view.cx = g.player.pos.x; this.view.cz = g.player.pos.z; this.view.scale = Math.min(0.3, Math.max(0.05, w / (w < 700 ? 2400 : 4500))); this.fitGoal(); this.draw(); }   // opens on your neighbourhood (pinch or − for the whole island), widened to take in where you're going
  }
  // with somewhere to go, the map opens wide enough to show you, the goal and the line between (up to a whole island)
  fitGoal() {
    const g = this.g, o = g.objective, O = o && (o.to || o), v = g.player; if (!O || !v || this.brief) return;
    const W = this.cv.clientWidth || 800, H = this.cv.clientHeight || 600, aw = Math.max(120, W - 160), ah = Math.max(120, H - 240);
    const need = Math.min(aw / Math.max(1, Math.abs(O.x - v.pos.x)), ah / Math.max(1, Math.abs(O.z - v.pos.z)));
    if (need >= this.view.scale) return;   // already on screen
    this.view.scale = Math.max(0.0012, need); this.view.cx = (O.x + v.pos.x) / 2; this.view.cz = (O.z + v.pos.z) / 2;
  }
  icons() {
    const g = this.g, out = [];
    for (const h of g.world.pois.hubs) out.push({ kind: h.type, x: h.pos[0], z: h.pos[1], name: h.name, hub: h, found: g.save.hubs.includes(h.name) });
    for (const h of g.world.pois.helipads) if (h.name) out.push({ kind: 'heliport', x: h.pos[0], z: h.pos[1], name: h.name, found: false });
    for (const s of g.missions.spots) out.push({ kind: 'mission', x: s.pos[0], z: s.pos[1], name: g.missions.chars[s.giver].name, spot: s, found: g.missions.unlocked(s.island) });
    const ss = g.missions.storySpot; if (ss) out.push({ kind: 'story', x: ss.pos[0], z: ss.pos[1], name: g.missions.chars[ss.giver].name + ' · Story', spot: ss, found: g.reachable(ss.pos[0], ss.pos[1]) });
    if (this.view.scale > 0.0025) for (const s of SIGHTS) out.push({ kind: 'sight', x: s.x, z: s.z, name: s.name, sight: s, found: g.save.sights.includes(s.id) });   // landmarks once you zoom in
    return out;
  }
  draw() { this.drawBase(); if (this.brief) this.drawBrief(); }
  drawTiles(ctx, W, H) {
    const g = this.g, I = g.world.imagery, P = g.world.meta.proj; if (!I) return;
    const sc = this.view.scale, z = sc > 0.045 ? 14 : 13, n = 2 ** z;
    const [ax, az] = this.toWorld(0, 0), [bx, bz] = this.toWorld(W, H);
    const tx0 = Math.floor((ax / P.K + P.MX0) * n), tx1 = Math.floor((bx / P.K + P.MX0) * n), ty0 = Math.floor((az / P.K + P.MY0) * n), ty1 = Math.floor((bz / P.K + P.MY0) * n);
    if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) > 300) return;
    const C = this.tileCache ||= new Map(), Q = this.tileReq ||= new Set();
    const draw = (zz, x, y, sub) => {
      const k = zz + '/' + x + '/' + y, bmp = C.get(k);
      if (!bmp || !bmp.width) {
        if (!Q.has(k) && I.has(zz, x, y)) { Q.add(k); I.bitmap(zz, x, y).then(b => { Q.delete(k); if (!b) return; C.delete(k); C.set(k, b); while (C.size > 64) C.delete(C.keys().next().value); clearTimeout(this.rdT); this.rdT = setTimeout(() => this.open && this.draw(), 90); }); }
        return false;
      }
      const t = sub || [x, y, zz], m = 2 ** t[2], x0 = (t[0] / m - P.MX0) * P.K, z0 = (t[1] / m - P.MY0) * P.K, size = P.K / m, [sx, sy] = this.toScreen(x0, z0), s = size * sc;
      if (sub) { const f = 2 ** (t[2] - zz), w = bmp.width / f, ox = (t[0] - x * f) * w, oy = (t[1] - y * f) * w; ctx.drawImage(bmp, ox, oy, w, w, sx, sy, s + 0.6, s + 0.6); }
      else ctx.drawImage(bmp, sx, sy, s + 0.6, s + 0.6);
      return true;
    };
    // where there's no satellite tile (open ocean) the overview's lighter sea would show as a pale block next to the tiles' deep
    // navy: paint those slots deep-water navy instead (unless the slot holds land, then the overview is the better fallback)
    const Hm = g.world.heights, LT = this.landT ||= new Map();
    const hasLand = (zz, x, y) => {
      const k = zz + '/' + x + '/' + y; let v = LT.get(k); if (v !== undefined) return v;
      const m = 2 ** zz, x0 = (x / m - P.MX0) * P.K, z0 = (y / m - P.MY0) * P.K, s = P.K / m, N = zz === 13 ? 9 : 5; v = false;
      for (let i = 0; i < N && !v; i++) for (let j = 0; j < N && !v; j++) { const wx = x0 + s * (i + 0.5) / N, wz = z0 + s * (j + 0.5) / N; if (Hm.h(wx, wz) > 0.3 && !Hm.isWater(wx, wz)) v = true; }
      LT.set(k, v); return v;
    };
    ctx.imageSmoothingQuality = 'high';
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      if (!(z === 14 && I.has(14, tx, ty)) && !I.has(13, tx >> (z - 13), ty >> (z - 13))) {
        if (!hasLand(z, tx, ty)) { const m = 2 ** z, [sx, sy] = this.toScreen((tx / m - P.MX0) * P.K, (ty / m - P.MY0) * P.K), s = P.K / m * sc; ctx.fillStyle = '#06142a'; ctx.fillRect(sx, sy, s + 0.6, s + 0.6); }
        continue;
      }
      if (z === 14 && I.has(14, tx, ty) && draw(14, tx, ty)) continue;
      if (I.has(13, tx >> (z - 13), ty >> (z - 13))) draw(13, tx >> (z - 13), ty >> (z - 13), z === 14 ? [tx, ty, 14] : null);
    }
  }
  fitBrief() {
    const b = this.brief; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const sg of b.segs) for (let k = 0; k < sg.pts.length; k += 2) { x0 = Math.min(x0, sg.pts[k]); x1 = Math.max(x1, sg.pts[k]); z0 = Math.min(z0, sg.pts[k + 1]); z1 = Math.max(z1, sg.pts[k + 1]); }
    const W = this.cv.clientWidth, H = this.cv.clientHeight, card = Math.min(H * 0.45, 70 + 30 * b.segs.length + 60), top = 70;
    const w = Math.max(400, x1 - x0), h = Math.max(400, z1 - z0);
    this.view.scale = Math.min(0.05, Math.max(0.0004, Math.min((W - 60) / w, (H - card - top - 50) / h) * 0.92));
    this.view.cx = (x0 + x1) / 2; this.view.cz = (z0 + z1) / 2 + (card - top) / 2 / this.view.scale;   // route sits above the card
  }
  drawBrief() {
    const ctx = this.ctx, b = this.brief;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const line = (sg, w, col) => { ctx.beginPath(); for (let k = 0; k < sg.pts.length; k += 2) { const [x, y] = this.toScreen(sg.pts[k], sg.pts[k + 1]); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.lineWidth = w; ctx.strokeStyle = col; ctx.stroke(); };
    for (const sg of b.segs) { ctx.setLineDash([]); line(sg, 8, 'rgba(4,20,32,.85)'); ctx.setLineDash(sg.veh === 'heli' ? [14, 9] : sg.veh === 'boat' ? [5, 7] : []); line(sg, 4.5, VC[sg.veh]); }
    ctx.setLineDash([]);
    // vehicle tag at the middle of each leg
    ctx.font = '900 12px "M PLUS Rounded 1c", Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const sg of b.segs) {
      let half = sg.len / 2, k = 2, mx = sg.pts[0], mz = sg.pts[1];
      for (; k < sg.pts.length; k += 2) { const d = Math.hypot(sg.pts[k] - sg.pts[k - 2], sg.pts[k + 1] - sg.pts[k - 1]); if (half <= d) { const t = half / (d || 1); mx = sg.pts[k - 2] + (sg.pts[k] - sg.pts[k - 2]) * t; mz = sg.pts[k - 1] + (sg.pts[k + 1] - sg.pts[k - 1]) * t; break; } half -= d; }
      const [x, y] = this.toScreen(mx, mz), t = VNAME[sg.veh], w = ctx.measureText(t).width + 16;
      ctx.fillStyle = VC[sg.veh]; ctx.strokeStyle = 'rgba(4,20,32,.9)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2, y - 11, w, 22, 11) : ctx.rect(x - w / 2, y - 11, w, 22); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#05202e'; ctx.fillText(t, x, y + 0.5);
    }
    // A, B, C… with the place names
    const stops = [[b.segs[0].from, 'Start']]; for (const sg of b.segs) stops.push([sg.to, sg.name]);
    stops.forEach(([p, name], i) => {
      const [x, y] = this.toScreen(p[0], p[1]), L = String.fromCharCode(65 + i), last = i === stops.length - 1;
      ctx.beginPath(); ctx.arc(x, y, 13, 0, 7); ctx.fillStyle = i === 0 ? '#ffffff' : last ? '#ffe14a' : '#ffd8a8'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#05202e'; ctx.stroke();
      ctx.fillStyle = '#05202e'; ctx.font = '900 14px "M PLUS Rounded 1c", Nunito, sans-serif'; ctx.fillText(L, x, y + 1);
      ctx.font = '800 12px "M PLUS Rounded 1c", Nunito, sans-serif'; ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(4,20,32,.9)'; ctx.textAlign = 'left';
      ctx.strokeText(name, x + 18, y); ctx.fillStyle = '#fff'; ctx.fillText(name, x + 18, y); ctx.textAlign = 'center';
    });
    ctx.restore();
  }
  drawBase() {
    const cv = this.cv, ctx = this.ctx, dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0a2c4a'; ctx.fillRect(0, 0, W, H);
    if (this.img) { const b = this.mb, [x0, y0] = this.toScreen(b[0], b[1]), [x1, y1] = this.toScreen(b[2], b[3]); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(this.img, x0, y0, x1 - x0, y1 - y0); }
    if (this.view.scale > 0.012) this.drawTiles(ctx, W, H);   // zoomed in: the game's own satellite tiles instead of the blurry overview
    const g = this.g, sc = this.view.scale;
    // roads when zoomed in
    if (sc > 0.006) {
      for (const net of g.world.roadNets()) {
        const [ax, az] = this.toWorld(0, 0), [bx, bz] = this.toWorld(W, H);
        const es = net.query(ax, az, bx, bz, sc < 0.02);
        const maxC = sc < 0.012 ? 2 : sc < 0.03 ? 4 : 6;
        // zoomed in on a neighbourhood: each class of road at its own width (freeways and highways brighter)
        const wide = sc > 0.09, P = wide ? Array.from({ length: 7 }, () => new Path2D()) : null;
        ctx.beginPath();
        for (const e of es) { const c = net.ec[e]; if (c > maxC || net.ea[e] < 0 || (net.ef[e] & 2)) continue; const T = wide ? P[c] : ctx, s = net.es[e], n = net.np[e]; let [x, y] = this.toScreen(net.xy[s * 2], net.xy[s * 2 + 1]); T.moveTo(x, y); for (let k = 1; k < n; k++) { [x, y] = this.toScreen(net.xy[(s + k) * 2], net.xy[(s + k) * 2 + 1]); T.lineTo(x, y); } }
        if (wide) { ctx.lineCap = 'round'; ctx.lineJoin = 'round'; for (let c = 6; c >= 0; c--) { ctx.strokeStyle = c <= 1 ? 'rgba(255,205,120,0.92)' : c <= 3 ? 'rgba(255,236,190,0.88)' : 'rgba(255,244,222,0.72)'; ctx.lineWidth = Math.max(1.2, RW[c] * sc * 0.62); ctx.stroke(P[c]); } ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; }
        else { ctx.strokeStyle = 'rgba(255,236,190,0.75)'; ctx.lineWidth = 1.2; ctx.stroke(); }
      }
    }
    // towns
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // biggest places first; a name is drawn once, and only where it doesn't sit on top of one already drawn
    const towns = this.townOrder || (this.townOrder = g.world.pois.towns.slice().sort((a, b) => ((b.cls === 'city') - (a.cls === 'city')) || ((b.pop || 0) - (a.pop || 0))));
    const placed = [], seen = new Set();
    for (const t of towns) {
      const big = t.cls === 'city' || t.pop > 20000; if (!big && sc < 0.01) continue; if (t.cls === 'hamlet' && sc < 0.03) continue;
      const key = t.key || (t.key = t.name.normalize('NFD').replace(/[\u0300-\u036f\u02bb\u02bc\u2018\u2019'`]/g, '').toLowerCase());   // Kāneʻohe = Kaneohe
      if (seen.has(key)) continue;
      const [x, y] = this.toScreen(t.pos[0], t.pos[1]); if (x < -50 || y < -20 || x > W + 50 || y > H + 20) continue;
      ctx.font = `${big ? 700 : 600} ${big ? 13 : 11}px "M PLUS Rounded 1c", Nunito, sans-serif`;
      const hw = ctx.measureText(t.name).width / 2 + 3, hh = big ? 8 : 7;
      if (placed.some(q => x - hw < q[2] && x + hw > q[0] && y - hh < q[3] && y + hh > q[1])) continue;
      placed.push([x - hw, y - hh, x + hw, y + hh]); seen.add(key);
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(5,25,40,.8)'; ctx.strokeText(t.name, x, y); ctx.fillStyle = '#fff8ec'; ctx.fillText(t.name, x, y);
    }
    // neighbourhoods (Waikīkī, Mānoa, Lanikai…): the best-known first, the rest as you zoom in; never on top of a town name
    if (sc > 0.008 && g.world.pois.hoods) {
      const hoods = this.hoodOrder || (this.hoodOrder = g.world.pois.hoods.slice().sort((a, b) => hoodRank(a) - hoodRank(b)));
      ctx.font = 'italic 700 11px "M PLUS Rounded 1c", Nunito, sans-serif';
      for (const h of hoods) {
        const top = HOOD_TOP.includes(h.name); if (!top && sc < 0.02) continue; if (!h.mac && !top && sc < 0.04) continue;
        const [x, y] = this.toScreen(h.pos[0], h.pos[1]); if (x < -50 || y < -20 || x > W + 50 || y > H + 20) continue;
        const hw = ctx.measureText(h.name).width / 2 + 3, hh = 7;
        if (placed.some(q => x - hw < q[2] && x + hw > q[0] && y - hh < q[3] && y + hh > q[1])) continue;
        placed.push([x - hw, y - hh, x + hw, y + hh]);
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(5,25,40,.75)'; ctx.strokeText(h.name, x, y); ctx.fillStyle = '#bfe6ff'; ctx.fillText(h.name, x, y);
      }
    }
    if (sc < 0.004) {
      ctx.font = '800 15px "M PLUS Rounded 1c", Nunito, sans-serif';
      for (const [n, la, lo] of [['NIʻIHAU', 21.9, -160.15], ['KAUAʻI', 22.05, -159.52], ['OʻAHU', 21.47, -157.98], ['MOLOKAʻI', 21.13, -157.02], ['LANAʻI', 20.83, -156.93], ['MAUI', 20.8, -156.33], ['KAHOʻOLAWE', 20.55, -156.61], ['HAWAIʻI', 19.6, -155.5]]) { const [wx, wz] = g.world.ll(lo, la); const [x, y] = this.toScreen(wx, wz); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(5,25,40,.7)'; ctx.strokeText(n, x, y - 28); ctx.fillStyle = '#ffe3a3'; ctx.fillText(n, x, y - 28); }
    }
    // where to go: the minimap's line (orange; pink on the way to the story) stays on the big map too — the playtest:
    // "the orange line that tells you where to go should still be there when you open the map"
    if (!this.brief) this.drawRoute(ctx);
    // icons
    for (const ic of this.icons()) {
      const [x, y] = this.toScreen(ic.x, ic.z); if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
      if (ic.kind === 'story') { ctx.save(); ctx.translate(x, y); ctx.fillStyle = '#ff4fa3'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283 - Math.PI / 2, R = k % 2 ? 4.5 : 11; ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
      else if (ic.kind === 'sight') { ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.fillStyle = ic.found ? '#ffd23d' : 'rgba(255,255,255,.18)'; ctx.strokeStyle = ic.found ? '#5a3a00' : 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.5; ctx.fillRect(-4, -4, 8, 8); ctx.strokeRect(-4, -4, 8, 8); ctx.restore(); }
      else if (ic.kind === 'mission') { const s = ic.spot, all = s.missions.every(m => g.save.missions[m.id]); ctx.globalAlpha = ic.found ? 1 : 0.45; ctx.fillStyle = ic.found ? { bike: '#ff8a3d', heli: '#3dd6ff', boat: '#5cff9d' }[s.missions[0].vehicle] : '#9aa7b0'; ctx.beginPath(); ctx.arc(x, y, 7.5, 0, 7); ctx.fill(); ctx.strokeStyle = all ? '#ffd23d' : '#fff'; ctx.lineWidth = 2.2; ctx.stroke(); ctx.fillStyle = '#062033'; ctx.font = '800 9px Nunito'; ctx.fillText(ic.found ? (s.missions.length > 1 ? s.missions.length : '!') : '?', x, y + 0.5); ctx.globalAlpha = 1; }
      else if (ic.kind === 'heliport' && sc < 0.006) continue;   // the small pads only once you zoom in
      else {   // where to get a vehicle: cyan H = helicopter (airports, heliports), green anchor = boat (harbors)
        const heli = ic.kind !== 'harbor', r = ic.kind === 'heliport' ? 6.5 : 8.5;
        ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = heli ? '#3dd6ff' : '#5cff9d'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#05202e'; ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle = '#05202e';
        if (heli) { ctx.font = `900 ${r > 7 ? 11 : 9}px "M PLUS Rounded 1c", Nunito, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('H', x, y + 0.5); }
        else { ctx.lineWidth = 1.7; ctx.beginPath(); ctx.arc(x, y - 3.4, 1.7, 0, 7); ctx.moveTo(x, y - 1.7); ctx.lineTo(x, y + 4.4); ctx.moveTo(x - 3.2, y - 0.5); ctx.lineTo(x + 3.2, y - 0.5); ctx.moveTo(x - 4.3, y + 1.6); ctx.quadraticCurveTo(x - 3.4, y + 5, x, y + 4.7); ctx.quadraticCurveTo(x + 3.4, y + 5, x + 4.3, y + 1.6); ctx.stroke(); }
      }
    }
    for (const c of g.world.pois.collectibles) { const got = g.save.honu.includes(c.id); if (!got) continue; /* only honu you've found are on the map */ const [x, y] = this.toScreen(c.pos[0], c.pos[1]); if (x < -10 || y < -10 || x > W + 10 || y > H + 10) continue; ctx.beginPath(); ctx.arc(x, y, got ? 3.5 : 5, 0, 7); if (got) { ctx.fillStyle = '#ffcf3a'; ctx.fill(); } else { ctx.strokeStyle = 'rgba(255,207,58,.85)'; ctx.lineWidth = 2; ctx.stroke(); } }
    if (g.waypoint) { const [x, y] = this.toScreen(g.waypoint.x, g.waypoint.z); ctx.strokeStyle = '#ff4fa3'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.stroke(); }
    if (!this.brief) this.drawGoal(ctx);
    if (g.mp) g.mp.drawMap(ctx, (x, z) => this.toScreen(x, z), W, H);   // other players, party members named
    const v = g.player; const [px, py] = this.toScreen(v.pos.x, v.pos.z);
    ctx.save(); ctx.translate(px, py); ctx.rotate(Math.PI - v.yaw); ctx.fillStyle = '#ff4fa3'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    const [lo, la] = worldToLonLat(this.view.cx, this.view.cz);
    $('#mapCoord').textContent = `${Math.abs(la).toFixed(3)}°${la >= 0 ? 'N' : 'S'} ${Math.abs(lo).toFixed(3)}°${lo >= 0 ? 'E' : 'W'}`;
  }
  // the route to the goal: the same polyline as the minimap's (a road route, a race line, a sea lane); with none (a
  // helicopter flies straight) a dashed line from you to it
  drawRoute(ctx) {
    const g = this.g, o = g.objective, O = o && (o.to || o), v = g.player, p = g.gps; if (!v || (!O && !p)) return;
    const story = !g.missions.active && !!o && /^Story · /.test(o.label || ''), col = story ? '#ff4fa3' : '#ff7a3d';
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (p && p.length >= 4) {
      ctx.beginPath(); for (let k = 0; k < p.length; k += 2) { const [x, y] = this.toScreen(p[k], p[k + 1]); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.strokeStyle = 'rgba(5,25,40,.72)'; ctx.lineWidth = 7.5; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.stroke();
    } else if (O) {
      const [ax, ay] = this.toScreen(v.pos.x, v.pos.z), [bx, by] = this.toScreen(O.x, O.z);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.setLineDash([11, 9]);
      ctx.strokeStyle = 'rgba(5,25,40,.72)'; ctx.lineWidth = 6.5; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  }
  // the job's goal as a pin with its name (the story's star and a waypoint's ring already mark theirs)
  drawGoal(ctx) {
    const g = this.g, o = g.objective, O = o && (o.to || o); if (!O || !g.missions.active) return;
    const [x, y] = this.toScreen(O.x, O.z), label = String(o.label || '');
    ctx.save(); ctx.fillStyle = '#ffe14a'; ctx.strokeStyle = '#05202e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y - 15, 9, Math.PI * 0.8, Math.PI * 2.2); ctx.lineTo(x, y); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#05202e'; ctx.beginPath(); ctx.arc(x, y - 15, 3.3, 0, 7); ctx.fill();
    if (label) { ctx.font = '800 12.5px "M PLUS Rounded 1c", Nunito, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(5,25,40,.88)'; ctx.strokeText(label, x + 13, y - 15); ctx.fillStyle = '#fff8ec'; ctx.fillText(label, x + 13, y - 15); }
    ctx.restore();
  }
  click(e) {
    if (this.brief) return;
    const r = this.cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, g = this.g;
    let best = null, bd = 16;
    for (const ic of this.icons()) { const [x, y] = this.toScreen(ic.x, ic.z); const d = Math.hypot(x - sx, y - sy); if (d < bd) { bd = d; best = ic; } }
    const pop = this.pop;
    // a click off an open place card just closes it (it used to open a "Waypoint" card there instead, so the card could
    // never be clicked away); the next click marks a waypoint as before
    if (!best && pop.classList.contains('on')) { pop.classList.remove('on'); return; }
    if (best) {
      let html = `<b>${esc(best.name)}</b>`;
      const rk = g.world.regionAt(best.x, best.z, 3000), reg = rk ? islesOf(rk, 'or') : 'this island';
      if (best.kind === 'mission') html += `<span>${best.found ? best.spot.missions.map(m => esc(m.title)).join(' · ') : `Locked — get to ${reg} yourself to open these jobs`}</span>`;
      else if (best.kind === 'story') html += `<span>${esc(best.spot.missions[0].title)} — next chapter of Tutu's Lei</span>`;
      else if (best.kind === 'sight') html += `<span>${best.found ? esc(best.sight.blurb) : (best.sight.kind === 'b' ? 'Landmark' : 'Natural wonder') + ' — not visited yet. Go see it.'}</span>`;
      else if (best.kind === 'heliport') html += `<span>Heliport — stop here on the bike to take the helicopter</span>`;
      else html += `<span>${best.kind === 'airport' ? 'Airport — stop here to take the helicopter' : 'Harbor — stop here to take the boat'}${best.found ? '' : ' · visit once to unlock fast travel'}</span>`;
      const canTravel = !g.missions.active && best.found && best.kind !== 'sight' && best.kind !== 'heliport';
      html += `<div class="pb">${canTravel ? `<button class="ft">Fast travel</button>` : ''}<button class="wp">Set waypoint</button></div>`;
      pop.innerHTML = html + POPX; pop.classList.add('on'); pop.style.left = Math.min(sx, r.width - 230) + 'px'; pop.style.top = Math.min(sy + 14, r.height - 120) + 'px';
      pop.querySelector('.px').onclick = () => pop.classList.remove('on');
      const ft = pop.querySelector('.ft');
      if (ft) ft.onclick = () => { this.toggle(false); if (best.kind === 'mission' || best.kind === 'story') { const m0 = best.spot.missions[0], k = m0.legs ? m0.legs[0].veh : m0.vehicle; g.travelTo(best.x, best.z, k === 'boat' ? 'bike' : k, best.kind === 'story' ? null : m0); } else g.travelHub(best.hub); };
      pop.querySelector('.wp').onclick = () => { g.setWaypoint(best.x, best.z); pop.classList.remove('on'); this.draw(); };
    } else {
      const [wx, wz] = this.toWorld(sx, sy);
      pop.innerHTML = `<b>Waypoint</b><span>Mark this spot on your minimap</span><div class="pb"><button class="wp">Set waypoint</button>${g.waypoint ? '<button class="cl">Clear</button>' : ''}</div>` + POPX;
      pop.classList.add('on'); pop.style.left = Math.min(sx, r.width - 230) + 'px'; pop.style.top = Math.min(sy + 14, r.height - 120) + 'px';
      pop.querySelector('.px').onclick = () => pop.classList.remove('on');
      pop.querySelector('.wp').onclick = () => { g.setWaypoint(wx, wz); pop.classList.remove('on'); this.draw(); };
      const cl = pop.querySelector('.cl'); if (cl) cl.onclick = () => { g.setWaypoint(null); pop.classList.remove('on'); this.draw(); };
    }
  }
}
