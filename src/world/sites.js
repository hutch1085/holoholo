// Mission sites: the places jobs and the story send you (givers, pickups, drop-offs, race starts, story stops) get
// dressed for what they are — a harbour a pier, boats and people fishing; a shave ice stand its shack, a line and a
// menu; a helicopter base the pad your helicopter waits on, a hangar and a windsock; Tutu's house a whole yard.
// Sets are built when you come near and dropped when you leave, like the landmarks. Every prop is fitted around the
// buildings, roads (and runways), water and slopes already there, and keeps clear of the spot itself — the beam,
// the giver, and the room a helicopter or boat needs when the job hands you one there.
import * as THREE from 'three';
import { disposeDeep } from '../core.js';
import { shadowize } from './shadows.js';
import * as P from './props.js';
import { VB, PROP_MAT, decalMaterial, signTexture, rng } from './props.js';
import { RW } from './roads.js';
import { makeFishingBoat, makeSailboat, makeCatamaran } from '../vehicles/craft.js';
import { makeHeli, makeBoat } from '../vehicles/models.js';
import { makeTurboprop } from '../vehicles/aircraft.js';
import { CARVED } from '../vehicles/carved.js';
import { makeTurtle } from '../vehicles/critters.js';
import { loadVat, vatInstanceAttrs, vatMaterials, clipVec } from '../vehicles/vat.js';
import { LeiBuilder } from './lei.js';
import { ENV } from './env.js';

const BUILD_R = 560, DROP_R = 740, NEAR_R = 260;   // people, signs and lei only drawn within NEAR_R

// ---------- which set each place gets: its own name first, then the job / role of the person there ----------
const RULES = [
  ['observator', null], ['shipwreck', 'shipwreck'], ["tutu's house", 'lz'], ['tutu kiliwehi', 'tutu'],
  ['poke shop', 'poke'], ['shave ice', 'shaveice'], ['malasada', 'bakery'], ['baker', 'bakery'], ['fish market', 'fishmarket'],
  ['carnival', 'carnival'], ['shell lei', 'shelllei'], ['lei maker', 'leistand'],
  ['coffee', 'coffee'], ['rose farm', 'roses'], ['taro', 'taro'],
  ['helipad', 'helipad'], ['hospital', 'clinic'], ['pharmacist', 'clinic'],
  ['ranch landing', 'ranchstrip'], ['airport', 'airfield'], ['airstrip', 'airfield'],
  ['helicopter', 'helibase'], ['heli ', 'helibase'], ['pilot', 'helibase'], ['air rescue', 'helibase'], ['air unit', 'helibase'], ['flight doctor', 'helibase'],
  ['kualoa', 'ranch'],
  ['sandbar', 'anchorage'], ['molokini', 'anchorage'], ['manta', 'anchorage'], ['off ', 'anchorage'],
  ['catamaran', 'catbeach'],
  ['lifeguard', 'beach'], ['surf coach', 'beach'], ['pipeline', 'beach'], ['beach', 'beach'],
  ['canoe', 'canoeclub'], ['boat ramp', 'ramp'],
  ['harbor', 'harbor'], ['harbour', 'harbor'], ['wharf', 'harbor'], ['pier', 'harbor'], ['boat captain', 'harbor'], ['snorkel boat', 'harbor'],
  ['ferry', 'harbor'], ['dive boat', 'harbor'], ['dolphin', 'harbor'], ['whale', 'harbor'], ['fishing', 'harbor'], ["'s boat", 'harbor'], [' bay', 'harbor'],
  ['ball park', 'field'], ['athletic field', 'field'], ['alexander field', 'field'],
  ['schools', 'school'], ['teacher', 'school'],
  ['visitor center', 'overlook'], ['overlook', 'overlook'], ['park ranger', 'overlook'],
  ['hula', 'halau'], ['hiking', 'trailhead'], ['astronomer', 'astro'],
  ['makawao', 'paniolo'], ['dole park', 'town'], [' town', 'town'],
  ['racer', 'moto'], ['moto', 'moto'], ['trail rider', 'moto'],
];
function kitFor(p) {
  if (p.kind === 'race-start') return p.vehicle === 'bike' ? 'racestart' : null;
  for (const s of [p.name, p.role || '']) { const t = s.toLowerCase(); for (const [w, k] of RULES) if (t.includes(w)) return k; }
  return 'generic';
}
// how much room the spot itself needs: a helicopter handed to you (or landing) needs its rotor's width, a boat its length
function anchorR(q) {
  if (q.vehicle === 'heli' && q.kind !== 'race-start') return 9;
  if (q.vehicle === 'boat' && q.kind !== 'giver' && q.kind !== 'race-start') return 10;
  return 3;
}
const LOCATION = new Set(['harbor', 'ramp', 'beach', 'catbeach', 'airfield', 'field', 'town', 'paniolo', 'overlook', 'carnival', 'anchorage', 'shipwreck']);   // sets that are the place itself
const VISITORS = new Set(['roses', 'coffee', 'taro', 'halau', 'trailhead']);   // trades whose set is a farm or a hālau, not where they wait
const MERGE = { ramp: 320, harbor: 400, airfield: 420, helibase: 160, beach: 160, moto: 160, coffee: 160, anchorage: 200, catbeach: 200 };
// every mission place from the data, merged where several jobs use the same spot (or the same harbour, airport…)
export function missionPlaces(data, wet = null) {
  const C = data.chars || {}, raw = [];
  const add = (name, pos, kind, extra = {}) => { if (pos && isFinite(pos[0]) && isFinite(pos[1])) raw.push({ name: String(name || ''), x: pos[0], z: pos[1], kind, ...extra }); };
  for (const m of data.missions || []) {
    const ch = C[m.giver] || {};
    add(ch.name || m.giver, m.at, 'giver', { role: ch.role || '', vehicle: m.vehicle, spawn: m.vehicle === 'boat' ? m.spawn : null });
    if (m.pickup) add(m.pickup.name, m.pickup.pos, 'pickup', { vehicle: m.vehicle });
    if (m.dropoff) add(m.dropoff.name, m.dropoff.pos, 'dropoff', { vehicle: m.vehicle });
    if (m.type === 'race' && m.checkpoints && m.checkpoints.length) { const c = m.checkpoints[0]; add(m.title + ' start', c.pos || c, 'race-start', { vehicle: m.vehicle, title: m.title }); }
    for (const L of m.legs || []) add(L.name, L.to, 'leg', { vehicle: L.veh });
  }
  for (const s of data.story || []) {
    const ch = C[s.giver] || {};
    add(ch.name || s.giver, s.at, 'giver', { role: ch.role || '', story: true });
    // (a leg that starts somewhere else is handed over there: without its own label that spot used to get the destination's
    // name and set — a Kualapuʻu ball park, then a Waimea athletic field, built in Kāneʻohe by Tutu's house). A leg with
    // set: false lands somewhere built by hand (the ball field beside Hanalani): no generic set on top of it
    for (const L of s.legs || []) { if (L.set !== false) add(L.name, L.to, 'leg', { vehicle: L.veh }); if (L.from) add(L.fade || ({ heli: "Uncle Bo's helicopter", boat: 'Boat ramp' })[L.veh] || 'Start', L.from, 'from', { vehicle: L.veh }); }
  }
  const out = [];
  for (const q of raw) {
    q.kit = kitFor(q); if (q.kit === undefined) continue;
    const an = [{ x: q.x, z: q.z, r: anchorR(q), kind: q.kind, veh: q.vehicle, story: !!q.story }]; if (q.spawn && isFinite(q.spawn[0])) an.push({ x: q.spawn[0], z: q.spawn[1], r: 11, kind: 'spawn' });
    const o = q.kit === 'racestart' ? null : out.find((p) => p.kit !== 'racestart' && (Math.hypot(p.x - q.x, p.z - q.z) < 60 || (p.kit === q.kit && q.kit && Math.hypot(p.x - q.x, p.z - q.z) < (MERGE[q.kit] || 120))));
    if (!o) { out.push({ ...q, also: [], anchors: an }); continue; }
    o.also.push(q.name);
    if (q.role && !o.role) o.role = q.role;
    // the dressing goes to the most telling place: a named kit beats the generic one, dry land beats open water
    const better = (o.kit === 'generic' && q.kit && q.kit !== 'generic') || (o.kit === q.kit && wet && wet(o.x, o.z) && !wet(q.x, q.z));
    if (better && q.kit) { o.also.push(o.name); Object.assign(o, { name: q.name, x: q.x, z: q.z, kind: q.kind, vehicle: q.vehicle, kit: q.kit, title: q.title }); o.anchors.unshift(...an); }
    else o.anchors.push(...an);
  }
  // a farmer (or a kumu, a guide) waiting at a harbour, a ramp, a beach is visiting: no farm on the boat ramp
  for (let i = out.length - 1; i >= 0; i--) {
    const q = out[i]; if (q.kind !== 'giver' || !VISITORS.has(q.kit)) continue;
    const o = out.find((p) => p !== q && LOCATION.has(p.kit) && Math.hypot(p.x - q.x, p.z - q.z) < 250);
    if (o) { o.anchors.push(...q.anchors); o.also.push(q.name, ...q.also); if (q.role && !o.role) o.role = q.role; out.splice(i, 1); }
  }
  for (const p of out) p.seed = (Math.abs(Math.round(p.x * 7 + p.z * 13)) % 100000) + 1;
  return out.filter((p) => p.kit);
}

// ---------- what the signs say (no real business names: the place, or the job's own person) ----------
const PLACE_RE = /harbou?r|pier|wharf|\bbay\b|beach|park|airport|field|ramp|farm|town|center|overlook|sandbar|landing|helipad|hospital|school|crater|carnival/i;
function placeOf(p) {
  const pl = [p.name, ...(p.also || [])].find((s) => PLACE_RE.test(s) && !/'s (boat|helicopter)/.test(s));
  if (pl) return pl.replace(/\s*\(.*\)/, '').replace(/ start$/, '').replace(/ lifeguard tower$/i, ' Beach Park').replace(/Beach Beach Park$/, 'Beach Park');
  const m = (p.role || '').match(/[·,]\s*([^·,]+)$/); return m ? m[1].trim() : '';
}
const who = (p) => { const q = (p.name || '').match(/"([^"]+)"/); if (q) return q[1]; return (p.name || '').replace(/^(Pilot|Dr\.|Professor|Ranger|Kumu|Mrs\.|Mr\.)\s+/, ''); };
const given = (p) => { const q = (p.name || '').match(/"([^"]+)"/); return q ? q[1] : (p.name || '').split(' ').pop(); };
// the place named in a role ("Kāneʻohe Bay boat captain", "Coffee farmer · Hōlualoa")
const ROLE_PLACES = ['Kaneʻohe Bay', 'Kamehameha Schools', 'Kapiʻolani Park', 'Road to Hana', 'Hawaiʻi Island', 'North Shore', 'Lanaʻi City', 'Mauna Kea', 'Waiʻanae', 'Waikiki', 'Maʻalaea', 'Lahaina', 'Kona', 'Kauaʻi', 'Maui', 'Hilo', 'Waimea', 'Molokaʻi', 'Hanalei', 'Haleʻiwa', 'Kapahulu', 'Kaunakakai', 'Holualoa', 'Kula', 'Honolulu', 'Kaneʻohe', 'Niʻihau', 'Poʻipu', 'Lanaʻi', 'Kaʻu', 'Westside'];
const rolePlace = (p) => ROLE_PLACES.find((w) => (p.role || '').includes(w)) || '';
const poss = (s) => (/s$/.test(s) ? s + "'" : s + "'s");
function signFor(p) {
  const r = (p.role || '').toLowerCase(), pl = placeOf(p), w = who(p), gv = !!p.role, rp = rolePlace(p) || pl;
  switch (p.kit) {
    case 'shaveice': return ['SHAVE ICE', pl];
    case 'bakery': return /kaunakakai|hot bread/i.test(p.role + pl) ? ['HOT BREAD', pl] : ['MALASADAS', pl];
    case 'poke': return ['POKE · PLATE LUNCH', pl];
    case 'fishmarket': return ['FISH MARKET', pl];
    case 'harbor': {
      if (!gv) return [pl || p.name];
      const noun = /dolphin/.test(r) ? 'Dolphin Tours' : /snorkel/.test(r) ? 'Snorkel Sails' : /ferry/.test(r) ? 'Ferry' : /dive/.test(r) ? 'Night Dives' : /whale/.test(r) ? 'Whale Research' : /fishing/.test(r) ? 'Sportfishing' : 'Charters';
      return [poss(w) + ' ' + noun, rp];
    }
    case 'catbeach': return ['CATAMARAN SAILS', rp];
    case 'beach': return gv ? (/surf/.test(r) ? [poss(w) + ' Surf School'] : [pl || rp]) : [pl || p.name];
    case 'helibase': {
      if (!gv) return null;
      if (/fire/.test(r)) return ['FIRE RESCUE', 'AIR UNIT'];
      if (/doctor/.test(r)) return ['AIR AMBULANCE', rp];
      if (/supply/.test(r)) return ['WESTSIDE AIR', 'cargo · supply'];
      return [poss(w) + ' Heli Tours', rp !== w ? rp : ''];
    }
    case 'helipad': return ['EMERGENCY', 'HELIPAD'];
    case 'airfield': return [pl || p.name];
    case 'coffee': return [poss(w) + ' Coffee', rp];
    case 'roses': return ['KULA ROSES', 'cut flowers'];
    case 'taro': return ['KALO · POI', rp];
    case 'clinic': return /pharmac/.test(r) ? ['PHARMACY'] : [pl || p.name];
    case 'field': case 'overlook': case 'school': case 'town': return /ranger/.test(r) ? ['PARK RANGER', 'information'] : [pl || p.name];
    case 'carnival': return ['PUNAHOU CARNIVAL'];
    case 'astro': return ['STARGAZING', 'tonight · free'];
    case 'ranch': return ['KUALOA'];
    case 'moto': return [given(p).toUpperCase() + ' RACING'];
    case 'canoeclub': case 'ramp': return [pl || p.name];
    default: return PLACE_RE.test(p.name) ? [p.name] : null;
  }
}

// ---------- placement: a builder that fits props around what is already there ----------
function pip(x, z, p) { let inside = false; for (let i = 0, n = p.length / 2, j = n - 1; i < n; j = i++) { const xi = p[i * 2], zi = p[i * 2 + 1], xj = p[j * 2], zj = p[j * 2 + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside; } return inside; }
let SHARED = null;
function protect(obj) {                // carved vehicle bodies share one geometry with the player's own: never dispose it
  if (!SHARED) { SHARED = new Set(); for (const v of Object.values(CARVED)) { if (!v) continue; if (v.isBufferGeometry) SHARED.add(v); else if (v.geo && v.geo.isBufferGeometry) SHARED.add(v.geo); } }
  obj.traverse((m) => { if (m.geometry && SHARED.has(m.geometry)) m.geometry.userData.shared = true; });
}
class Site {
  constructor(W, p, others = [], ground = null) {
    this.W = W; this.p = p; this.ax = p.x; this.az = p.z; this.ox = p.x; this.oz = p.z; this.ry = 0;
    this.r = rng(p.seed); this.vb = new VB(); this.blobs = []; this.cards = []; this.objs = []; this.people = []; this.leis = []; this.solids = [];
    this.k = W ? W.regionAt(p.x, p.z, 3000) : null; this.net = W && this.k ? W.nets[this.k] : null; this.ground = ground;
    this.anchors = p.anchors && p.anchors.length ? p.anchors : [{ x: p.x, z: p.z, r: 3 }];
    this.used = [...others, ...this.anchors.map((a) => ({ x: a.x + 3, z: a.z + 3, r: 1.1, giver: true }))];   // the givers stand at +3, +3
    this.nOthers = others.length; this.miss = 0; this.fails = [];
  }
  h(x, z) { return this.ground ? this.ground(x - this.ax, z - this.az) : this.W.heights.h(x, z, false); }
  // a tree from the world's own painted atlas, so a set's plumeria or ʻōhiʻa match the forest around it (they sway in the
  // same wind and throw the same shadows); without the atlas (the bench with no art) the hand-built stand-in is drawn
  card(s, kind, h, fallback, tint = 1) {
    const veg = this.W ? this.W.veg : BENCH.veg, sp = veg && veg.sp && veg.sp[kind];
    if (!sp) { if (fallback) fallback(this.vb); return; }
    const u = Math.abs(Math.sin(s.x * 12.9898 + s.z * 78.233) * 43758.5453) % 1;          // a yaw from the spot, not the set's dice
    this.cards.push(sp, s.x - this.ax, s.y - 0.12, s.z - this.az, h, u * 6.283, (0.96 + u * 0.12) * tint);
  }
  wet(x = this.ax, z = this.az) { return this.h(x, z) < -0.35; }
  // distance from (x, z) to the nearest road's edge (negative: on it) — every kind: streets, runways, taxiways, piers
  roadEdge(x, z, r = 30) {
    if (this.ground) return this.ground.road ? this.ground.road(x - this.ax, z - this.az) : 1e9;
    const net = this.net; if (!net) return 1e9;
    let best = 1e9; const xy = net.xy;
    for (const e of net.query(x - r - 24, z - r - 24, x + r + 24, z + r + 24)) {
      if (net.ea[e] < 0) continue;
      const hw = (net.ew ? net.ew[e] : RW[net.ec[e]] || 6) / 2, s = net.es[e], n = net.np[e];
      for (let k = 0; k < n - 1; k++) {
        const ax = xy[(s + k) * 2], az = xy[(s + k) * 2 + 1], dx = xy[(s + k + 1) * 2] - ax, dz = xy[(s + k + 1) * 2 + 1] - az, L2 = dx * dx + dz * dz || 1e-9;
        let t = ((x - ax) * dx + (z - az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(ax + dx * t - x, az + dz * t - z) - hw; if (d < best) best = d;
      }
    }
    return best;
  }
  pierNear(R) { const net = this.net; if (!net) return false; for (const e of net.query(this.ax - R, this.az - R, this.ax + R, this.az + R)) if (net.ea[e] >= 0 && net.ec[e] === 10) return true; return false; }
  bldNear(R) { if (!this.W) return false; return !!this.W.buildings.collide(this.ax, this.az, R, undefined, true); }
  inBld(x, z, r) { return this.W ? !!this.W.buildings.collide(x, z, r, undefined, true) : false; }
  // the wall of a real building that faces the spot (within R): {x, z on the wall, nx, nz out of it, len, d, base, top}
  wallNear(R = 16) {
    if (!this.W) return null;
    const res = this.W.buildings.collide(this.ax, this.az, R, undefined, true); if (!res || !res.o || !res.o.pts) return null;
    const o = res.o, p = o.pts, n = p.length / 2; let best = null;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], dx = p[j * 2] - ax, dz = p[j * 2 + 1] - az, L = Math.hypot(dx, dz); if (L < 3.6) continue;
      let t = ((this.ax - ax) * dx + (this.az - az) * dz) / (L * L); t = Math.max(1.8 / L, Math.min(1 - 1.8 / L, t));
      const qx = ax + dx * t, qz = az + dz * t, d = Math.hypot(this.ax - qx, this.az - qz);
      let nx = dz / L, nz = -dx / L; if (pip(qx + nx * 0.4, qz + nz * 0.4, p)) { nx = -nx; nz = -nz; }     // out of the building
      if (d > R || this.inBld(qx + nx * 2.4, qz + nz * 2.4, 0.8) || this.roadEdge(qx + nx * 1.6, qz + nz * 1.6, 6) < 0) continue;   // opens onto free ground
      if (!best || d < best.d) best = { x: qx, z: qz, nx, nz, len: L, d, base: o.base, top: o.top };
    }
    return best;
  }
  toW(dx, dz) { const c = Math.cos(this.ry), s = Math.sin(this.ry); return [this.ox + dx * c + dz * s, this.oz - dx * s + dz * c]; }
  // is a circle of radius r at (x, z) free?  o.water: floats (o.wade: shallow is enough); o.shore: sand at the waterline is fine;
  // o.road: may stand on a road (arches, pads); o.onAnchor: may cover the spot itself (the pad the job's helicopter sits on)
  free(x, z, r, o = {}) { return !this.blocked(x, z, r, o); }
  blocked(x, z, r, o = {}) {     // why a circle can't go here ('' when it can)
    if (!o.onAnchor) for (const a of this.anchors) if (Math.hypot(a.x - x, a.z - z) < (o.person ? Math.min(a.r, 1.3) : a.r) + r) return 'spot';
    for (const u of this.used) if (!(o.onAnchor && u.giver) && Math.hypot(u.x - x, u.z - z) < u.r + r) return 'taken';
    const y = this.h(x, z);
    if (o.water) {
      const lim = o.wade ? -0.12 : -0.6; if (y > lim) return 'dry';
      for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (this.h(x + dx, z + dz) > lim * 0.5) return 'shallow';
      return '';
    }
    if (!o.shore && y < 0.35) return 'wet';
    if (!o.road && this.roadEdge(x, z, r + 8) < r + (o.person ? 0.8 : (o.roadGap ?? 2.2))) return 'road';
    if (this.inBld(x, z, r + (o.person ? 0.2 : 0.5))) return 'building';
    if (!o.shore) {
      let lo = y, hi = y;
      for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r], [r * 0.7, r * 0.7], [-r * 0.7, -r * 0.7]]) { const v = this.h(x + dx, z + dz); if (v < 0.3) return 'edge-wet'; lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if (hi - lo > Math.max(0.5, r * (o.slope ?? 0.3))) return 'slope';
    }
    return '';
  }
  // find room near local (dx, dz) — or at a given world point (o.at) — trying the spot itself, then rings around it
  spot(dx, dz, r, o = {}) {
    const [x0, z0] = o.at || this.toW(dx, dz), search = o.search ?? 4;
    // something long (a truck, a truck and trailer) checks a row of circles down its length, not one circle its ends stick out of
    const L = o.len && o.axis != null ? Math.max(0, o.len - r) : 0, n = L > 0 ? Math.ceil(L / r) : 0, ux = Math.cos(o.axis || 0), uz = -Math.sin(o.axis || 0);
    const along = []; for (let k = -n; k <= n; k++) along.push(n ? k / n * L : 0);
    const tries = [[0, 0]]; for (let rad = 1.0; rad <= search + 0.01; rad += 1.0) for (let k = 0; k < 8; k++) tries.push([Math.cos(k * 0.785 + rad) * rad, Math.sin(k * 0.785 + rad) * rad]);
    for (const [ox, oz] of tries) {
      const x = x0 + ox, z = z0 + oz;
      if (along.every((t) => this.free(x + ux * t, z + uz * t, r, o))) {
        for (const t of along) this.used.push({ x: x + ux * t, z: z + uz * t, r: o.keep ?? (o.person ? 0.3 : r) });
        return { x, z, y: o.water ? 0 : Math.max(0, this.h(x, z)) };
      }
    }
    if (!o.person) this.fails.push(this.blocked(x0, z0, r, o) + '@' + Math.round(r * 10) / 10);
    return null;
  }
  // box collider (half-width, half-depth, height) in the frame of a placed prop, so bikes and boats bump into it
  solid(s, ry, hw, hd, top) { this.solids.push({ x: s.x, z: s.z, c: Math.cos(ry), s: Math.sin(ry), hw, hd, y0: s.y, top: s.y + top }); }
  put(dx, dz, r, ry, draw, o = {}) {
    const [x0, z0] = o.at || this.toW(dx, dz);
    const o2 = o.len ? { ...o, axis: this.ry + ry } : o;
    let s = this.spot(dx, dz, r, o2);
    // crowded towns: a small thing that doesn't fit where it was drawn looks a few metres further out before giving up
    if (!s && r <= 2 && !o.onAnchor && !o.strict) { const nf = this.fails.length; s = this.spot(dx, dz, r, { ...o2, search: (o.search ?? 4) + 3 }); this.fails.length = s ? nf - 1 : nf; }
    if (!s) { if (o.soft) this.fails.pop(); else this.miss++; return null; }      // soft: a smaller fallback follows, so not a miss yet
    if (o.lead) { this.ox += s.x - x0; this.oz += s.z - z0; }       // the rest of the set follows the main piece
    s.ry = this.ry + ry; s.y += o.dy || 0;
    this.vb.push(s.x - this.ax, s.y, s.z - this.az, s.ry); draw(this.vb, s); this.vb.pop();
    if (o.solid) this.solid(s, s.ry, ...o.solid);
    // a soft contact shadow on the ground under it: its footprint if it has one, else a small round one for small things
    if (!o.water && !o.person && o.blob !== false) {
      const b = o.blob || (o.solid ? [o.solid[0], o.solid[1], 0.45] : r <= 1.45 ? [r * 0.5, r * 0.5, 0.3] : null);
      if (b) this.blobs.push({ x: s.x, z: s.z, ry: s.ry, hw: b[0], hd: b[1], k: b[2] ?? 0.45 });
    }
    return s;
  }
  add(obj, dx, dz, r, ry, o = {}) {
    protect(obj);
    const s = this.spot(dx, dz, r, o); if (!s) { this.miss++; disposeDeep(obj); return null; }
    s.ry = this.ry + ry; obj.position.set(s.x - this.ax, s.y + (o.dy || 0), s.z - this.az); obj.rotation.y = s.ry; obj.userData.near = !!o.near; obj.userData.onWater = !!o.water; this.objs.push(obj);
    if (o.solid) this.solid(s, s.ry, ...o.solid);
    return s;
  }
  // stick something to a placed prop, offset in that prop's own frame
  attach(obj, s, lx, ly, lz, ry = 0) { const c = Math.cos(s.ry), sn = Math.sin(s.ry); obj.position.set(s.x - this.ax + lx * c + lz * sn, s.y + ly, s.z - this.az - lx * sn + lz * c); obj.rotation.y = s.ry + ry; obj.userData.near = true; this.objs.push(obj); return obj; }
  sign(lines, dx, dz, ry = 0, o = {}) {
    if (!lines || !lines.filter(Boolean).length) return null;
    const w = o.w || 2.4, h = o.h || 0.8, post = o.post ?? 1.4, s = this.spot(dx, dz, w / 2 + 0.1, o); if (!s) { this.miss++; return null; }
    s.ry = this.ry + ry;
    this.vb.push(s.x - this.ax, s.y, s.z - this.az, s.ry); for (const sx of [-1, 1]) this.vb.box(0.09, post + h * 0.7, 0.09, sx * (w / 2 - 0.15), (post + h * 0.7) / 2, -0.06, o.postCol || '#5b4636'); this.vb.pop();
    this.board(lines.filter(Boolean), s, 0, post + h / 2, 0, 0, o);
    this.solid(s, s.ry, w / 2, 0.12, post + h); return s;
  }
  // a sign board in a placed piece's frame: its body in the merged mesh, its face one textured quad (no shadow, one draw)
  board(lines, s, lx, ly, lz, ry = 0, o = {}) {
    lines = (lines || []).filter(Boolean); if (!lines.length) return null;
    const w = o.w || 2.4, h = o.h || 0.8, opts = o.opts || {}, c = Math.cos(s.ry), sn = Math.sin(s.ry), x = s.x - this.ax + lx * c + lz * sn, z = s.z - this.az - lx * sn + lz * c, y = s.y + ly, r = s.ry + ry;
    this.vb.push(x, y, z, r, 1, false); this.vb.box(w + 0.05, h + 0.05, 0.06, 0, 0, 0, opts.border || '#f1faee'); this.vb.pop();   // up in the air: no ground shading
    const tex = signTexture(lines, { w: 512, h: Math.round(512 * h / w), ...opts }), face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex }));
    face.position.set(x + Math.sin(r) * 0.032, y, z + Math.cos(r) * 0.032); face.rotation.y = r; face.userData.disposeTex = tex; face.userData.near = true; face.userData.noShadow = true; this.objs.push(face);
    return face;
  }
  person(dx, dz, ry, o = {}) {
    const s = this.spot(dx, dz, 0.32, { search: 1.5, ...o, person: true }); if (!s) return null;
    const y = o.water ? Math.max(this.h(s.x, s.z), o.float ?? -1.3) : s.y;
    this.people.push({ x: s.x - this.ax, y: y + (o.dy || 0), z: s.z - this.az, ry: this.ry + ry, clip: o.clip || 'idle', model: o.model }); return s;
  }
  // a railing along local x from x0 to x1 at local z: every post on its own ground, the rails following it; gaps where
  // a post would land on a road, in a building or out over the drop
  railLine(x0, x1, zz, step = 2) {
    let prev = null; const base = this.h(...this.toW(0, zz - 1.5));
    for (let x = x0; x <= x1 + 0.01; x += step) {
      const [wx, wz] = this.toW(x, zz), y = this.h(wx, wz), ok = y > 0.3 && Math.abs(y - base) < 2.5 && this.roadEdge(wx, wz, 4) > 0.3 && !this.inBld(wx, wz, 0.3) && !this.anchors.some((a) => Math.hypot(a.x - wx, a.z - wz) < a.r);
      if (!ok) { prev = null; continue; }
      const px = wx - this.ax, pz = wz - this.az;
      this.vb.box(0.08, 1.12, 0.08, px, y + 0.56, pz, '#5b4636', this.ry);
      if (prev) { for (const hh of [1.05, 0.55]) this.vb.rod([prev[0], prev[1] + hh, prev[2]], [px, y + hh, pz], 0.03, '#6f5843', 5); this.solid({ x: (prev[3] + wx) / 2, z: (prev[4] + wz) / 2, y: Math.min(prev[1], y) }, this.ry, step / 2, 0.1, 1.2); }
      prev = [px, y, pz, wx, wz];
    }
  }
  // a block of things on a grid (rows of coffee, roses, loʻi): all or nothing — no lone shrubs on somebody's lawn
  rows(x0, z0, nx, nz, sx, sz, r, draw, o = {}) {
    const pts = []; for (let i = 0; i < nz; i++) for (let j = 0; j < nx; j++) { const [x, z] = this.toW(x0 + j * sx, z0 - i * sz); pts.push([x, z, i, j]); }
    const ok = pts.filter(([x, z]) => this.free(x, z, r, o)); if (ok.length < pts.length * (o.need ?? 0.8)) return 0;
    for (const [x, z, i, j] of ok) { const y = Math.max(0, this.h(x, z)); this.used.push({ x, z, r }); this.vb.push(x - this.ax, y, z - this.az, this.ry); draw(this.vb, i, j, { x, y, z }); this.vb.pop(); }
    return ok.length;
  }
  // aim the layout: local +z toward the nearest road; a spot on the road itself moves the layout to the roadside with more room
  // a heliport up on a roof (Queen's in Honolulu is on top of the Queen Emma Tower): the pad goes on the roof as near the
  // job's spot as a flat stretch of that roof allows, with the lift shaft and its red obstruction light beside it, a lit
  // windsock and the flight crew waiting — nothing is left down on the street. False when the spot isn't on a roof.
  roofPad() {
    if (!this.W) return false;
    const B = this.W.buildings, top = B.roofAt(this.ax, this.az, true), gy = this.h(this.ax, this.az);
    if (!(top > gy + 2.5)) return false;
    const flat = (x, z) => Math.abs(B.roofAt(x, z, true) - top) < 0.4;
    const ring = (cx, cz, r, n = 12) => { if (!flat(cx, cz)) return false; for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; if (!flat(cx + Math.cos(a) * r, cz + Math.sin(a) * r)) return false; } return true; };
    let best = null;
    for (const D of [18.6, 15, 12]) {
      for (let rad = 0; rad <= 14 && !best; rad += 2) for (let k = 0; k < (rad ? 12 : 1) && !best; k++) {
        const a = k / 12 * Math.PI * 2, cx = this.ax + Math.cos(a) * rad, cz = this.az + Math.sin(a) * rad;
        if (ring(cx, cz, D / 2 + 1.2) && ring(cx, cz, D / 4, 8)) best = { cx, cz, D };
      }
      if (best) break;
    }
    if (!best) return false;
    const { cx, cz, D } = best, deck = top + 0.15;
    this.vb.push(cx - this.ax, top, cz - this.az, 0); P.roofHeliport(this.vb, D); this.vb.pop();
    this.solids.push({ x: cx, z: cz, c: 1, s: 0, hw: D * 0.35, hd: D * 0.35, y0: top, top: deck });
    this.padTop = { x: cx, z: cz, r: D / 2, top: deck };
    // the lift shaft (lit for pilots), the windsock and the crew: wherever the roof has room just off the pad
    const free = (x, z, r) => ring(x, z, r, 8);
    const R0 = D / 2 + 4.5;
    const around = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => { const a = k / 8 * Math.PI * 2 + 0.4; return [cx + Math.cos(a) * R0, cz + Math.sin(a) * R0, a]; });
    const sh = around.find(([x, z]) => free(x, z, 3));
    if (sh) {
      const [x, z, a] = sh; this.vb.push(x - this.ax, top, z - this.az, -a); P.roofShaft(this.vb); this.vb.pop();
      this.solids.push({ x, z, c: Math.cos(-a), s: Math.sin(-a), hw: 2.1, hd: 1.8, y0: top, top: top + 5.6 });
      const px = x + (cx - x) * 0.45, pz = z + (cz - z) * 0.45, face = Math.atan2(cx - px, cz - pz);
      this.people.push({ x: px - this.ax, y: top, z: pz - this.az, ry: face, clip: 'idle' }, { x: px + 1.1 - this.ax, y: top, z: pz + 0.6 - this.az, ry: face + 0.3, clip: 'idle' });
    }
    const ws = around.slice().reverse().find(([x, z]) => free(x, z, 1) && (!sh || Math.hypot(x - sh[0], z - sh[1]) > 6));
    if (ws) { this.vb.push(ws[0] - this.ax, top, ws[1] - this.az, 0); P.windsock(this.vb, 4.5); this.vb.pop(); }
    return true;
  }
  orient() {
    if (this.ground) { this.ry = 0; return this; }
    const q = {}; if (!this.net || this.net.nearest(this.ax, this.az, 90, 7, q) < 0) return this;
    const hw = (this.net.ew ? this.net.ew[q.e] : RW[this.net.ec[q.e]] || 6) / 2; let nx = this.ax - q.x, nz = this.az - q.z; const d = Math.hypot(nx, nz);
    if (d < hw + 3) {
      const px = q.dz, pz = -q.dx, side = this.roomOn(q, px, pz, hw) >= this.roomOn(q, -px, -pz, hw) ? 1 : -1;
      nx = px * side; nz = pz * side; this.ox = q.x + nx * (hw + 4); this.oz = q.z + nz * (hw + 4);
    } else { nx /= d; nz /= d; }
    this.ry = Math.atan2(-nx, -nz); return this;
  }
  roomOn(q, px, pz, hw) { let n = 0; for (const t of [6, 11, 16]) for (const s of [-8, 0, 8]) { const x = q.x + px * (hw + t) + q.dx * s, z = q.z + pz * (hw + t) + q.dz * s; if (this.h(x, z) > 0.4 && !this.inBld(x, z, 1.5) && this.roadEdge(x, z, 6) > 1.5) n++; } return n; }
  // aim +z at the nearest water (for shore sets); returns {a, d} or null
  faceWater(maxD = 220, from = [this.ax, this.az]) {
    let best = null;
    for (let k = 0; k < 36; k++) { const a = k / 36 * Math.PI * 2, sx = Math.sin(a), sz = Math.cos(a); for (let d = 3; d <= maxD; d += 3) if (this.h(from[0] + sx * d, from[1] + sz * d) < -0.4) { if (!best || d < best.d) best = { a, d }; break; } }
    if (best) { this.ry = best.a; this.ox = from[0]; this.oz = from[1]; } return best;
  }
  faceLand(maxD = 400) { let best = null; for (let k = 0; k < 36; k++) { const a = k / 36 * Math.PI * 2, sx = Math.sin(a), sz = Math.cos(a); for (let d = 4; d <= maxD; d += d < 200 ? 4 : 10) if (this.h(this.ax + sx * d, this.az + sz * d) > 0.3) { if (!best || d < best.d) best = { a, d }; break; } } return best; }
  faceLow(R = 60) { let lo = 1e9, a0 = 0; for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, v = this.h(this.ax + Math.sin(a) * R, this.az + Math.cos(a) * R); if (v < lo) { lo = v; a0 = a; } } this.ry = a0; return a0; }
  finish() {
    const g = new THREE.Group(), near = new THREE.Group(); g.name = 'site:' + this.p.name; near.name = 'near'; g.add(near);
    if (!this.vb.empty) g.add(new THREE.Mesh(this.vb.build(), PROP_MAT));
    if (this.vb.D.length) { const dm = new THREE.Mesh(this.vb.buildDecals(), decalMaterial()); dm.name = 'decals'; dm.userData.noShadow = true; g.add(dm); }   // lettering
    if (this.cards.length) { const veg = this.W ? this.W.veg : BENCH.veg, im = veg && veg.mesh(this.cards); if (im) { im.name = 'set-trees'; g.add(im); } }
    if (this.blobs.length) { const bm = blobMesh(this.blobs, this.ax, this.az, (x, z) => this.h(x, z)); bm.userData.noShadow = true; bm.renderOrder = 1; g.add(bm); }
    for (const o of this.objs) (o.userData.near ? near : g).add(o);
    if (this.leis.length) { const lb = new LeiBuilder(); for (const L of this.leis) lb.add(L.pts, L.o); const lm = lb.mesh(); lm.userData.noShadow = true; near.add(lm); }
    shadowize(g);
    g.traverse((m) => { if (m.userData.noShadow || m.userData.onWater) m.traverse((k) => { k.castShadow = false; }); });
    const st = g.getObjectByName('set-trees'); if (st) st.receiveShadow = false;          // like the forest's own cards
    if (this.people.length) addPeople(near, this.people, this.p.seed);
    g.userData.near = near; g.userData.solids = this.solids; g.userData.padTop = this.padTop || null; g.userData.view = { ry: this.ry, ox: this.ox, oz: this.oz }; g.userData.miss = this.miss; g.userData.fails = this.fails; g.userData.used = this.used.slice(this.nOthers + this.anchors.length);
    return g;
  }
}

// ---------- extras: a few people from the crowd models, two looks per site (they share the crowd's animation clock) ----------
const CROWD = 'art/people/crowd.png', MODELS = ['m_casual', 'm_shirt', 'm_long', 'f_casual', 'f_dress', 'f_tank', 'f_alt'];
const SKIN = ['#8d5a3b', '#a0673f', '#c68642', '#e0ac69', '#6b4226', '#f1c27d'], HAIRC = ['#1b120c', '#2b1d14', '#3b2a1a', '#6b4e2e', '#9a9a9a'];
const SHIRTS = ['#e63946', '#2a9d8f', '#f4a261', '#3a86ff', '#ffffff', '#ffd166', '#8338ec', '#06d6a0', '#ef476f', '#264653'], PANTS = ['#2f3542', '#1d3557', '#6c757d', '#3d405b', '#5e503f'];
const PRINTC = ['#fff6e5', '#ffe28a', '#ff9ecb', '#ffffff'];
const MATS = new Map();   // one compiled material pair per model, shared by every site
const matsFor = (m) => { if (!MATS.has(m.name)) { const p = vatMaterials(m); p.mat.userData.shared = p.depth.userData.shared = true; MATS.set(m.name, p); } return MATS.get(m.name); };
function addPeople(g, list, seed) {
  const R = rng(seed + 77), pick = [MODELS[Math.floor(R() * MODELS.length)], MODELS[Math.floor(R() * MODELS.length)]];
  loadVat(CROWD).then((models) => {
    if (g.userData.dead) return;                   // the site was dropped while the models loaded
    const by = {};
    for (const q of list) { const name = q.model || pick[Math.floor(R() * 2)]; (by[name] ||= []).push(q); }
    for (const name in by) {
      const m = models[name]; if (!m) continue;
      const L = by[name], geo = m.geo.clone(), A = vatInstanceAttrs(geo, L.length), { mat, depth } = matsFor(m), im = new THREE.InstancedMesh(geo, mat, L.length), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), c = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0), S1 = new THREE.Vector3(1, 1, 1);
      L.forEach((q, i) => {
        M4.compose(new THREE.Vector3(q.x, q.y, q.z), Q.setFromAxisAngle(Y, q.ry), S1); im.setMatrixAt(i, M4);
        const v = clipVec(m, q.clip, R() * 5); A.aClip.setXYZW(i, v[0], v[1], v[2], v[3]);
        for (const [a, pal] of [['aShirt', SHIRTS], ['aPants', PANTS], ['aSkin', SKIN], ['aHair', HAIRC]]) { c.set(pal[Math.floor(R() * pal.length)]); A[a].setXYZ(i, c.r, c.g, c.b); }
        if (R() < 0.3) { c.set(PRINTC[Math.floor(R() * PRINTC.length)]); A.aPrint.setXYZW(i, c.r, c.g, c.b, 0.09); }
      });
      im.computeBoundingSphere(); if (im.boundingSphere) im.boundingSphere.radius += 2;
      im.customDepthMaterial = depth; im.castShadow = true; im.userData.sitePeople = true; g.add(im);
    }
  }).catch((e) => console.warn('site people', e));
}

// ---------- kits ----------
// boats, helicopters and planes are built once per look and cloned: the geometry and materials are shared and kept
const PROTO = new Map();
function proto(key, make) {
  if (!PROTO.has(key)) { const o = make(); o.traverse((m) => { if (m.geometry) m.geometry.userData.shared = true; for (const x of [].concat(m.material || [])) x.userData.shared = true; }); PROTO.set(key, o); }
  return PROTO.get(key).clone();
}
const fishingBoat = (c) => proto('fb' + c, () => makeFishingBoat(c)), sailboat = (c) => proto('sb' + c, () => makeSailboat(c)), catamaran = () => proto('cat', () => makeCatamaran());
const boat = (a, b) => proto('b' + a + b, () => makeBoat(a, b, { name: false })), heli = (a, b) => proto('h' + a + b, () => makeHeli(a, b)), turboprop = (c) => proto('tp' + c, () => makeTurboprop(c));
const BOATC = ['#f4f4f0', '#e9ecef', '#dfe7ec', '#f6efe0'], TRUCKS = ['#f1f3f5', '#2b2d42', '#9d0208', '#b0b7bf', '#c9b79c', '#1d3557', '#6c757d'];
const LEIS = [['#ff9f1c', '#ffb703'], ['#fff6e0', '#ffe28a'], ['#c1121f', '#e63946'], ['#9b5de5', '#f3e8ff'], ['#ff7eb6', '#ffc2d1'], ['#2d6a4f', '#40916c']];
const TRADES = 2.36;   // boats at anchor swing to face the trade wind (from the east-northeast)
const lower = (S) => [S.p.name, S.p.role || '', ...(S.p.also || [])].join(' ').toLowerCase();
const pickOf = (S, a) => a[Math.floor(S.r() * a.length)];
// lei hanging from a rail in a placed prop's frame
function leiRail(S, s, x0, x1, zz, y, sets) {
  const c = Math.cos(s.ry), sn = Math.sin(s.ry), W = (lx, lz) => [s.x - S.ax + lx * c + lz * sn, s.z - S.az - lx * sn + lz * c], step = (x1 - x0) / sets.length;
  sets.forEach((L, i) => {
    const a = x0 + i * step + step * 0.12, b = a + step * 0.76, cols = L.c || L, rr = L.r || 0.028, P2 = [];
    for (let k = 0; k <= 8; k++) { const t = k / 8, [wx, wz] = W(a + (b - a) * t, zz); P2.push(new THREE.Vector3(wx, s.y + y - Math.sin(t * Math.PI) * 0.42, wz)); }
    for (let k = 7; k >= 1; k--) { const t = k / 8, [wx, wz] = W(a + (b - a) * t, zz + 0.05); P2.push(new THREE.Vector3(wx, s.y + y - Math.sin(t * Math.PI) * 0.36, wz)); }
    S.leis.push({ pts: P2, o: { r: rr, gap: rr * 1.15, cols, kind: L.kind || 'flower', seed: 5 + i } });
  });
}
function signLook(kit) {
  switch (kit) {
    case 'harbor': case 'ramp': case 'canoeclub': case 'catbeach': return { bg: '#0b3954', border: '#ffd166' };
    case 'beach': return { bg: '#1d3557', border: '#ffd166' };
    case 'helibase': case 'airfield': return { bg: '#023047', border: '#ffffff' };
    case 'coffee': return { bg: '#5e3023', border: '#f2e8cf' };
    case 'taro': return { bg: '#344e41', border: '#dad7cd' };
    case 'overlook': return { bg: '#3d2b1f', border: '#e9d8a6' };
    case 'clinic': return { bg: '#ffffff', fg: '#c1121f', border: '#c1121f' };
    default: return { bg: '#1d3557', border: '#f1faee' };
  }
}
const mainSign = (S, dx, dz, o = {}) => S.sign(signFor(S.p), dx, dz, o.ry || 0, { w: 3.2, h: 0.9, opts: signLook(S.p.kit), ...o });

// ---------- scenery: places along the mission routes dressed for what they are, though no job starts there ----------
// (positions from the map data's places, Overture; the North Shore drive from Haleʻiwa to Kahuku first)
const SCENERY = [
  { name: 'Laniakea honu', at: [-158.0863, 21.6178], kit: 'honuwatch' },                       // "Turtle Beach": the honu haul out to rest
  { name: 'Haleʻiwa Aliʻi Beach lifeguard tower', at: [-158.108835, 21.592373], kit: 'beach' },
  { name: 'Waimea Bay lifeguard tower', at: [-158.063589, 21.640138], kit: 'beach' },
  { name: 'Sunset Beach lifeguard tower', at: [-158.040212, 21.674177], kit: 'beach' },
  { name: 'Haleʻiwa shrimp trucks', at: [-158.10495, 21.58045], kit: 'shrimptrucks' },           // the food truck lot on the way into town
  { name: 'Kahuku shrimp trucks', at: [-157.9502, 21.6777], kit: 'shrimptrucks' },
];
export function sceneryPlaces(ll) {
  return SCENERY.map((q, i) => { const [x, z] = ll(q.at[0], q.at[1]); return { name: q.name, role: '', kind: 'scenery', x, z, kit: q.kit, also: [], anchors: [{ x, z, r: 1, kind: 'scenery' }], seed: 900 + i * 37 }; });
}
const KITS = {
  // ---- food stands: the shack facing the road, a menu on its wall, tables under umbrellas, a line at the window
  shaveice(S) { food(S, { wall: '#fdf0d5', trim: '#e63946', roof: '#219ebc', awning: '#ffb703' }, '#ffb703', ['Li hing mui · Lilikoʻi', 'Guava · Lychee · Haupia', '+ azuki · ice cream'], (s) => { S.vb.push(s.x - S.ax, s.y, s.z - S.az, s.ry); for (let k = 0; k < 5; k++) S.vb.box(0.5, 0.09, 0.02, -1.4 + k * 0.6, 2.32, 1.42, ['#e63946', '#ffb703', '#06d6a0', '#3a86ff', '#ff7eb6'][k]); S.vb.pop(); }); },
  bakery(S) { food(S, { wall: '#fbe3ec', trim: '#e75480', roof: '#8e8e8e', awning: '#f7a1c4' }, '#e75480', /kaunakakai|hot bread/i.test(lower(S)) ? ['Hot bread · open late', 'cream cheese · cinnamon', 'strawberry · butter'] : ['Malasadas · hot', 'Custard · Haupia', 'Dobash · Li hing'], () => S.put(7.5, -6, 1.0, 0, (v) => { v.box(1, 0.06, 0.6, 0, 0.75, 0, '#7a5c3e'); for (const sx of [-1, 1]) v.box(0.06, 0.75, 0.5, sx * 0.45, 0.37, 0, '#7a5c3e'); for (let k = 0; k < 4; k++) v.box(0.42, 0.12, 0.42, (k % 2) * 0.46 - 0.23, 0.84 + Math.floor(k / 2) * 0.13, 0, k % 2 ? '#ffffff' : '#f7d6e3'); })); },
  poke(S) { food(S, { wall: '#e9f5db', trim: '#386641', roof: '#6c584c', awning: '#a7c957' }, '#386641', ['Ahi · Shoyu · Limu', 'Spicy ahi · Tako', 'Plate lunch · Musubi'], () => S.put(5.8, -7.5, 0.6, 0, (v) => P.fishBoxes(v))); },
  fishmarket(S) { food(S, { wall: '#e0fbfc', trim: '#0077b6', roof: '#5c677d', awning: '#90e0ef' }, '#0077b6', ['Fresh ʻahi · aku', 'Mahimahi · ono', 'Poke by the pound'], () => { for (const x of [-5.5, 5.5]) S.put(x, -7.5, 0.6, 0, (v) => P.fishBoxes(v)); }); },
  // ---- harbour: a pier out from the shore (unless the map already has one), boats alongside, people fishing off the end
  harbor(S) {
    if (S.wet()) return KITS.anchorage(S, true);
    const w = S.faceWater(240); if (!w) return KITS.generic(S);
    const d0 = Math.max(0, w.d - 5), len = 32, own = !S.pierNear(70), role = (S.p.role || '').toLowerCase();
    if (own) {
      // the pier runs out toward the water; swing it if that would cross the water a job's boat is handed over on
      let sp = null;
      for (const da of [0, 0.4, -0.4, 0.8, -0.8]) {
        S.ry = w.a + da; const [x0, z0] = S.toW(0, d0);
        if (!S.free(x0, z0, 1.6, { shore: true, road: true })) continue;
        const pts = []; for (let z = 0; z <= len; z += 2.5) pts.push(S.toW(0, d0 + z));
        if (pts.some(([x, z]) => S.anchors.some((an) => Math.hypot(an.x - x, an.z - z) < an.r + 2.5)) || S.h(...pts[pts.length - 1]) > -0.8) continue;
        sp = { x: x0, z: z0, y: 0 }; S.used.push({ x: x0, z: z0, r: 1.6 }); break;
      }
      if (!sp) S.ry = w.a;
      if (sp) {
        S.vb.push(sp.x - S.ax, 0, sp.z - S.az, S.ry); P.pier(S.vb, len, 2.8, 1.35); S.vb.pop();
        const along = (z, x = 0) => { const c = Math.cos(S.ry), s = Math.sin(S.ry); return [sp.x + x * c + z * s, sp.z - x * s + z * c]; };
        for (let z = 0; z <= len; z += 2.5) { const [x, zz] = along(z); S.used.push({ x, z: zz, r: 1.7 }); }
        const mine = /captain|skipper|tours|research|dive|snorkel|fishing/.test(role) ? captainBoat(role) : boat(pickOf(S, ['#1d6fb8', '#2a9d8f', '#e9c46a']), '#f4f4f0');
        [[4.4, 9, mine], [-4.4, 17, fishingBoat(pickOf(S, BOATC))], [4.6, 26, sailboat('#ffffff')]].forEach(([x, z, b]) => { const [wx, wz] = along(z, x); S.add(b, 0, 0, 2.5, x > 0 ? 0 : Math.PI, { water: true, at: [wx, wz], search: 3, solid: [1.6, 5, 3] }); });
        for (const z of [len - 1.5, len - 7]) { const [x, zz] = along(z, 0.95); S.people.push({ x: x - S.ax, y: 1.42, z: zz - S.az, ry: S.ry, clip: 'idle' }); S.vb.push(x - S.ax, 1.42, zz - S.az, S.ry); P.fishingPole(S.vb, 0.25); S.vb.pop(); }
        const [cx, cz] = along(len - 4, -0.8); S.vb.push(cx - S.ax, 1.42, cz - S.az, S.ry); P.cooler(S.vb, '#1d6fb8'); P.crate(S.vb, 0.7); S.vb.pop();
        for (const [x, z] of [[-9, 22], [10, 14]]) { const [bx, bz] = along(z, x); S.put(0, 0, 0.6, 0, (v) => P.buoy(v, '#f4f4f4'), { water: true, at: [bx, bz], search: 2 }); }
      }
    } else for (const [x, z] of [[-10, 16], [10, 24]]) S.add(fishingBoat(pickOf(S, BOATC)), x, d0 + z, 2.6, TRADES - S.ry, { water: true, search: 6, solid: [1.6, 5, 3] });
    // ashore: the sign, a truck and trailer, coolers, a bench, people talking story — by the spot when the quay is a walk away
    S.put(6, d0 - 4, 0.6, 0, (v) => { P.cooler(v, '#e63946'); v.push(0.7, 0, 0.1, 0.3); P.crate(v, 0.8); v.pop(); }, { shore: true });
    S.put(-3, d0 - 4, 1.0, Math.PI, (v) => P.bench(v), { solid: [0.9, 0.35, 0.9] });
    S.person(2, d0 - 3, Math.PI);
    if (w.d > 40) { S.orient(); mainSign(S, 3.5, -2.5); }
    const b0 = w.d > 40 ? -1 : d0 - 7;
    if (w.d <= 40) mainSign(S, 3.5, b0);
    S.put(-6.5, b0 - 4, 1.3, Math.PI / 2, (v) => rig(v, pickOf(S, TRUCKS)), { search: 8, len: 6.0, solid: [6.0, 1.1, 1.9] });
    S.put(0, b0 - 6, 0.4, 0, (v) => P.trashBin(v), { search: 3 });
    S.person(-1.4, b0 + 1, 0.5); S.person(-2.6, b0 + 1.5, -2.2);
  },
  // ---- Waikīkī / Kāʻanapali: a catamaran pulled up on the sand, its booking stand and a line of passengers
  catbeach(S) {
    if (S.wet()) return KITS.anchorage(S, true);
    const w = S.faceWater(160); if (!w) return KITS.generic(S);
    S.add(catamaran(), 0, Math.max(2, w.d - 3), 4.5, Math.PI, { shore: true, search: 8, dy: 0.15, solid: [3.5, 7, 4] });
    S.put(6.5, Math.max(2, w.d - 13), 1.4, 0, (v) => { P.umbrella(v, '#ff9f1c'); v.push(0.8, 0, 0.5, 0.4); P.beachChair(v, '#2a9d8f'); v.pop(); }, { shore: true, search: 4 });
    const far = w.d > 45; if (far) S.orient();
    const d = far ? -5 : Math.max(2, w.d - 16), o = far ? { search: 8, lead: true } : { shore: true, search: 4 };
    S.put(-6, d, 1.8, 0, (v) => P.canopy(v, 3, 3, '#1d6fb8'), o);
    mainSign(S, -2.4, d + 2.2, { shore: !far });
    for (let k = 0; k < 5; k++) S.person(-6.6 + k * 0.85, d + 2.8 + (k % 2) * 0.4, far ? Math.PI : 0, { shore: !far });
  },
  // ---- beaches: what each beach is known for, on the upper sand facing the water
  // Laniākea ("Turtle Beach"): green sea turtles hauled out on the sand above the waterline to rest, the rope line the
  // volunteers keep people behind (stay 10 ft from a honu), and the crowd along it with their phones up
  honuwatch(S) {
    const w = S.faceWater(170); if (!w) return;
    const dw = w.d;                                        // the waterline, straight ahead (+z) of the spot
    for (let k = 0; k < 5; k++) {
      const t = makeTurtle(); t.scale.setScalar(0.9 + S.r() * 0.2);
      S.add(t, -18 + k * 9 + (S.r() - 0.5) * 3, dw - 3 - S.r() * 4, 1.0, (S.r() - 0.5) * 2.4 + (k & 1 ? Math.PI : 0), { shore: true, search: 3, near: true, dy: -0.05 });
    }
    const posts = [];
    for (let k = 0; k <= 16; k++) { const s = S.put(-24 + k * 3, dw - 13.5 + Math.sin(k / 16 * Math.PI) * 1.5, 0.12, 0, (v) => { v.box(0.07, 0.95, 0.07, 0, 0.47, 0, P.S('wood', '#7a5c3e')); }, { shore: true, search: 1, roadGap: 0.4, blob: false }); if (s) posts.push(s); }
    for (let k = 1; k < posts.length; k++) { const a = posts[k - 1], b = posts[k]; if (Math.hypot(a.x - b.x, a.z - b.z) > 4.5) continue; S.vb.rod([a.x - S.ax, a.y + 0.82, a.z - S.az], [b.x - S.ax, b.y + 0.82, b.z - S.az], 0.012, '#f2e6c8', 4); }
    S.sign(['HONU RESTING', 'PLEASE STAY 10 FT AWAY'], 0, dw - 15.5, 0, { w: 2.2, h: 0.75, shore: true, opts: { bg: '#2f5d3a', fg: '#ffffff' } });
    for (let k = 0; k < 11; k++) S.person(-20 + k * 4 + (S.r() - 0.5) * 1.5, dw - 15 - S.r() * 2.5, (S.r() - 0.5) * 0.6, { shore: true, search: 1.5 });
  },
  // shrimp trucks: a row of food trucks off the highway with tents and picnic tables, plate lunch menus, people eating
  shrimptrucks(S) {
    S.orient();
    const cols = [['#f4f1e8', '#d62828'], ['#ffd166', '#264653'], ['#e63946', '#f4f1e8'], ['#2a9d8f', '#ffd166']];
    for (let k = 0; k < 4; k++) {
      const [c, t] = cols[k], tr = S.put(-13 + k * 8.5, 3, 3.2, 0, (v) => P.foodTruck(v, c, t), { search: 6, len: 6, solid: [3, 1.2, 3] });
      if (tr) S.board([k % 2 ? 'GARLIC SHRIMP' : 'SHRIMP PLATES', k % 2 ? 'HOT & SPICY · LEMON BUTTER' : 'SCAMPI · BBQ · RICE'], tr, -0.7, 3.35, 1.12, 0, { w: 2.4, h: 0.6, opts: { bg: t, fg: c } });
    }
    for (let k = 0; k < 4; k++) { S.put(-12 + k * 8, 9.5, 2.2, 0, (v) => { P.canopy(v, 3.4, 3.4, ['#ffffff', '#e63946', '#3a86ff', '#ffd60a'][k]); P.picnicTable(v); }, { search: 5 }); }
    for (let k = 0; k < 9; k++) S.person(-14 + k * 3.4 + (S.r() - 0.5), 6.2 + S.r() * 4.5, Math.PI + (S.r() - 0.5) * 1.2, { search: 2 });
  },
  beach(S) {
    if (S.wet()) return KITS.anchorage(S, true);
    const w = S.faceWater(200); if (!w) return KITS.generic(S);   // (ʻEhukai's sand is 150 m from the car park: it used to get the generic tent)
    const n = lower(S), d = Math.min(Math.max(3, w.d - 12), 190), cols = ['#ff9f1c', '#3a86ff', '#ffffff', '#e63946', '#06d6a0', '#ffd60a'];
    const guard = /lifeguard|pipeline|ʻehukai|sandy|hanalei|kailua/.test(n), surfSchool = /surf coach/.test(n), pipe = /pipeline|ʻehukai/.test(n), sandy = /sandy/.test(n), kailua = /kailua beach/.test(n), resort = /kaʻanapali/.test(n);
    if (guard) S.put(0, d, 2.0, 0, (v) => P.lifeguardTower(v), { shore: true, search: 8, solid: [1.5, 1.5, 4] });
    if (surfSchool) { for (let k = 0; k < 8; k++) S.put(-7 + k * 1.05, d + 2, 0.45, 0, (v) => P.surfboard(v, ['#3a86ff', '#ffd60a', '#ffffff', '#ef476f'][k % 4], true, 2.8), { shore: true, search: 1.5, roadGap: 0.8 }); for (let k = 0; k < 6; k++) S.person(-6 + k * 1.3, d + 4.6, 0, { shore: true, clip: k ? 'idle' : 'cheer' }); }
    else if (pipe) { for (let k = 0; k < 4; k++) { S.put(-5 + k * 2.4, d - 1, 0.5, 0, (v) => P.tripodCam(v), { shore: true, search: 1.5, roadGap: 0.8 }); S.person(-5 + k * 2.4, d - 1.9, 0, { shore: true }); } S.put(-9, d - 4, 1.2, 0, (v) => P.boardRack(v, cols.slice(0, 4)), { shore: true }); }
    else if (sandy) { for (let k = 0; k < 5; k++) S.put(-8 + k * 1.3, d + 1.5, 0.5, 0.3 * (k - 2), (v) => P.bodyboard(v, cols[k]), { shore: true, search: 1.5, roadGap: 0.8 }); }
    else if (kailua) { for (let k = 0; k < 5; k++) S.put(-11 + k * 1.2, d + 1, 0.6, 0, (v) => P.kayak(v, ['#ffd60a', '#e63946', '#06d6a0', '#3a86ff', '#ff9f1c'][k]), { shore: true, search: 1.5, roadGap: 0.8 }); }
    else S.put(-6, d - 3, 1.2, 0, (v) => P.boardRack(v, cols.slice(0, 4)), { shore: true });
    if (resort) S.add(catamaran(), 12, Math.max(2, w.d - 3), 4.5, Math.PI, { shore: true, search: 6, dy: 0.15, solid: [3.5, 7, 4] });
    const umbrellas = resort ? 5 : kailua ? 3 : pipe || sandy ? 1 : 2;
    for (let k = 0; k < umbrellas; k++) S.put(5 + k * 3.2, d + 1 + (k % 2), 1.4, S.r() * 6, (v) => { P.umbrella(v, cols[k % 6], '#ffffff'); v.push(0.8, 0, 0.5, 0.4); P.beachChair(v, cols[(k + 2) % 6]); v.pop(); }, { shore: true });
    if (pipe || sandy) S.sign(pipe ? ['WARNING', 'Dangerous shorebreak', 'Strong current'] : ['WARNING', 'Dangerous shorebreak', 'Neck & back injuries'], 3.5, d - 5, 0, { w: 1.6, h: 1.25, post: 1.5, shore: true, opts: { bg: '#ffd60a', fg: '#111111', border: '#111111', font: 'bold 54px system-ui, sans-serif' } });
    S.put(-10, d - 9, 0.8, 0, (v) => P.shower(v), { shore: true }); S.put(3, d - 9, 0.4, 0, (v) => P.trashBin(v), { shore: true });
    if (w.d > 45) {        // the beach is a walk from the spot (a car park, the road): dress the car-park end too
      S.orient(); mainSign(S, 3.5, -2.5);
      S.put(-4, -3.5, 0.8, 0, (v) => P.shower(v), { search: 4 }); S.put(-1.5, -3, 0.4, 0, (v) => P.trashBin(v), { search: 2 });
      S.put(-9, -5.5, 1.25, 0.3, (v) => { P.pickup(v, pickOf(S, TRUCKS)); for (let k = 0; k < 2; k++) { v.push(P.BED.x + 0.3, P.BED.y + 0.02 + k * 0.07, -0.35 + k * 0.7, Math.PI / 2); P.surfboard(v, cols[(k + 3) % 6], true, 2.4); v.pop(); } }, { search: 8, len: 2.7, solid: [2.65, 1.0, 1.9] });
      if (surfSchool) { const c = S.put(6, -5, 1.8, 0, (v) => P.canopy(v, 3, 3, '#3a86ff'), { search: 6 }); if (c) S.board([poss(who(S.p)) + ' Surf School'], c, 0, 2.48, 1.52, 0, { w: 2.6, h: 0.45, opts: { bg: '#1d3557', border: '#ffd60a', font: 'bold 56px system-ui, sans-serif' } }); for (let k = 0; k < 4; k++) S.put(10 + k * 1.0, -4.5, 0.45, 0, (v) => P.surfboard(v, ['#3a86ff', '#ffd60a', '#ffffff', '#ef476f'][k], true, 2.8), { search: 2, roadGap: 0.8 }); }
      S.person(1, -4.5, 0.3); S.person(-2.5, -5.5, -0.5);
    } else mainSign(S, -2, d - 10, { shore: true });
    S.person(1.5, d + 2.5, 0.3, { shore: true }); S.person(-3.5, d + 1, Math.PI * 0.8, { shore: true }); S.person(8, d + 3.5, 2.6, { shore: true });
  },
  // ---- Shipwreck Beach, Lānaʻi: the grounded concrete fuel barge on the reef offshore, driftwood, a lone fisherman, a 4x4
  shipwreck(S) {
    let w = null, base = [S.ax, S.az];
    if (S.wet()) { const L = S.faceLand(1500); if (L) { base = [S.ax + Math.sin(L.a) * (L.d + 8), S.az + Math.cos(L.a) * (L.d + 8)]; w = S.faceWater(200, base); } }
    else w = S.faceWater(200);
    if (!w) return;
    const off = Math.max(w.d + 170, 80), ry = S.ry + Math.PI / 2 + (S.r() - 0.5) * 0.7;
    const [wx, wz] = S.toW(18, off), s = { x: wx, z: wz, y: 0 };
    S.vb.push(wx - S.ax, 0, wz - S.az, ry); P.wreck(S.vb); S.vb.pop(); S.solid(s, ry, 8.7, 57, 6.5);
    const d = Math.max(3, w.d - 12);
    for (const [x, z] of [[-6, d + 2], [5, d], [12, d + 4]]) S.put(x, z, 1.6, S.r() * 3, (v, q) => P.driftwood(v, rng(Math.round(q.x * 3))), { shore: true, search: 3 });
    S.put(-12, d - 8, 1.25, 0.6, (v) => P.pickup(v, '#c9b79c'), { shore: true, search: 8, len: 2.7, solid: [2.65, 1.0, 1.9] });
    const f = S.person(2, Math.max(2, w.d - 4), 0, { shore: true });
    if (f) { S.vb.push(f.x - S.ax, f.y, f.z - S.az, S.ry); P.fishingPole(S.vb, 0.1); S.vb.pop(); S.put(3.2, Math.max(2, w.d - 6), 0.5, 0, (v) => P.cooler(v, '#f4f4f0'), { shore: true }); }
  },
  // ---- water spots: boats at anchor all swung into the trades, people in the water around them
  anchorage(S, quiet = false) {
    const n = lower(S); S.ry = 0; S.ox = S.ax; S.oz = S.az;
    const moor = (b, x, z, r = 3, sol = [1.6, 5, 3]) => S.add(b, x, z, r, TRADES + (S.r() - 0.5) * 0.35, { water: true, search: 8, solid: sol });
    if (/sandbar/.test(n)) {
      [[-22, 10], [16, 18], [26, -12], [-14, -24], [4, 30]].forEach(([x, z], i) => moor(i % 3 ? boat(pickOf(S, ['#1d6fb8', '#2a9d8f', '#e9c46a', '#e63946']), '#f4f4f0') : fishingBoat(pickOf(S, BOATC)), x, z));
      for (let k = 0; k < 12; k++) { const a = S.r() * 6.28, rr = 8 + S.r() * 20; S.person(Math.sin(a) * rr, Math.cos(a) * rr, S.r() * 6.28, { water: true, wade: true, float: -1.15, search: 3, clip: k % 4 ? 'idle' : 'cheer' }); }
    } else if (/molokini/.test(n)) {
      // the tour boats tie up inside the crescent, on the moorings in the old crater: the water the rim closes in most
      const H = S.W && S.W.heights;
      if (H) {
        let best = null, bs = -1;
        for (let r = 0; r <= 420; r += 20) for (let a = 0; a < (r ? 24 : 1); a++) {
          const x = S.ax + Math.sin(a / 24 * 6.2832) * r, z = S.az + Math.cos(a / 24 * 6.2832) * r; if (H.land(x, z) !== 0) continue;
          let hits = 0, near = Infinity;
          for (let k = 0; k < 16; k++) { const b = k / 16 * 6.2832; for (let d = 10; d <= 300; d += 10) if (H.land(x + Math.sin(b) * d, z + Math.cos(b) * d) === 1) { hits++; near = Math.min(near, d); break; } }
          if (near >= 35 && hits > bs) { bs = hits; best = [x, z]; }
        }
        if (best && bs >= 6) { S.ox = best[0]; S.oz = best[1]; }
      }
      moor(catamaran(), -14, 8, 5, [3.5, 7, 4]); moor(boat('#0077b6', '#f4f4f0'), 16, -4, 3);
      for (const [x, z] of [[-20, 30], [24, 14], [2, -26]]) S.put(x, z, 0.6, 0, (v) => P.buoy(v, '#f4f4f4'), { water: true, search: 4 });
      for (let k = 0; k < 9; k++) S.person(-14 + (S.r() - 0.5) * 22, 20 + (S.r() - 0.5) * 16, S.r() * 6.28, { water: true, float: -1.32, search: 3 });
    } else if (/manta/.test(n)) {
      moor(boat('#1d3557', '#f4f4f0'), -18, 14, 3); moor(fishingBoat('#f4f4f0'), 20, 16, 3);
      const lb = S.put(2, 18, 1.4, S.r(), (v) => P.lightBoard(v), { water: true, search: 6 });
      if (lb) for (let k = 0; k < 6; k++) { const a = k / 6 * 6.28; S.people.push({ x: lb.x - S.ax + Math.sin(a) * 1.7, y: -1.3, z: lb.z - S.az + Math.cos(a) * 1.0, ry: a + Math.PI, clip: 'idle' }); }
    } else {
      // The one boat on a mooring rides on the shore side of the spot, well outside the 24 m drop-off ring. It used to sit
      // 20 m off to the south-west, inside the ring: at Maunalua Bay the sea route from Waikīkī comes in from exactly
      // there, so a boat following the line ran into it 27 m short and couldn't finish the sunset cruise. Nothing comes
      // in from the land side; with the shore too close for that, there's no moored boat at all
      const H = S.W && S.W.heights; let sh = null;
      if (H) for (let k = 0; k < 24; k++) { const b = k / 24 * 6.2832; for (let d = 20; d <= 600; d += 20) if (H.land(S.ox + Math.sin(b) * d, S.oz + Math.cos(b) * d) === 1) { if (!sh || d < sh.d) sh = { b, d }; break; } }
      const rr = sh ? Math.min(42, sh.d - 22) : 42, bb = sh ? sh.b : -0.93;
      if (rr >= 36) moor(fishingBoat(pickOf(S, BOATC)), Math.sin(bb) * rr, Math.cos(bb) * rr);
      if (!quiet) S.put(14, -10, 0.6, 0, (v) => P.buoy(v, '#ff6b1a'), { water: true, search: 4 });
    }
  },
  ramp(S) {
    if (S.wet()) return KITS.anchorage(S, true);
    const w = S.faceWater(200); if (!w) return KITS.generic(S);
    const d0 = Math.max(0, w.d - 8), s = S.spot(0, d0, 3.5, { shore: true, search: 6, road: true });
    if (s) { S.vb.push(s.x - S.ax, s.y, s.z - S.az, S.ry); P.boatRamp(S.vb, 20, 7); S.vb.pop(); for (let z = 0; z < 20; z += 3) { const [x, zz] = S.toW(0, d0 + z); S.used.push({ x, z: zz, r: 3.8 }); } }
    S.put(-7, d0 - 8, 1.3, Math.PI / 2, (v) => rig(v, '#2b2d42'), { search: 8, len: 6.0, solid: [6.0, 1.1, 1.9] });
    S.add(boat('#2a9d8f', '#f4f4f0'), 0, d0 + 14, 2.5, 0, { water: true, search: 5, solid: [1.4, 4, 2.5] });
    mainSign(S, 6.5, d0 - 6);
    S.put(5, d0 - 2, 0.5, 0, (v) => P.cooler(v, '#f4a261'), { shore: true }); S.person(3, d0 - 1, Math.PI, { shore: true }); S.person(-3, d0 - 2, 0.3, { shore: true });
  },
  canoeclub(S) { if (S.wet()) return KITS.anchorage(S, true); const w = S.faceWater(160); if (!w) return KITS.generic(S); const d = Math.max(2, w.d - 12); for (let k = 0; k < 3; k++) S.put(-6 + k * 6, d, 3.5, Math.PI / 2, (v) => P.canoeRack(v, ['#2d2d2d', '#c1121f', '#1d3557'][k]), { shore: true, search: 4 }); mainSign(S, 0, d - 7); S.person(2, d - 3, 0.2); S.person(-2, d - 3, -0.3); },
  // ---- helicopter bases: the pad your helicopter waits on (the spot itself), a second pad with one parked, a hangar,
  // a windsock, a fuel truck, and for the tour companies a few passengers in the waiting area
  helibase(S) {
    S.orient();
    const r = (S.p.role || '').toLowerCase(), fire = /fire/.test(r), med = /doctor/.test(r), tours = /tour/.test(r), priv = !S.p.role;
    const pad = S.put(0, 0, 8.4, 0, (v) => P.helipad(v, 16), { at: [S.ax, S.az], onAnchor: true, search: 3, dy: -0.12, slope: 0.12, soft: true }) || S.put(0, 0, 6.3, 0, (v) => P.helipad(v, 12), { at: [S.ax, S.az], onAnchor: true, search: 2, dy: -0.12, slope: 0.15, roadGap: 0.5 });
    if (!priv) {
      const p2 = S.put(-20, -6, 6.6, 0, (v) => P.helipad(v, 12), { search: 8, dy: -0.1, slope: 0.12, soft: true }) || S.put(-18, -6, 5.2, 0, (v) => P.helipad(v, 9.5), { search: 10, dy: -0.1, slope: 0.15 });
      if (p2) { const h = heli(fire ? '#c1121f' : med ? '#f4f4f2' : pickOf(S, ['#1f6fb2', '#2a9d8f', '#ffb703', '#e63946', '#3d405b']), fire ? '#f4f4f2' : med ? '#c1121f' : '#ffffff'); protect(h); h.position.set(p2.x - S.ax, p2.y + 0.2, p2.z - S.az); h.rotation.y = S.ry + 0.5; S.objs.push(h); S.solid(p2, S.ry + 0.5, 1.3, 4.6, 3.6); }
      S.put(2, -24, 9, 0, (v) => P.hangar(v, 16, 14, 6, fire ? '#d8d2cc' : '#c9cdd2', fire ? '#9d0208' : '#7b848c'), { search: 12, solid: [8, 7, 6], soft: true }) ||
        S.put(2, -22, 6.4, 0, (v) => P.hangar(v, 11, 9, 5, fire ? '#d8d2cc' : '#c9cdd2', fire ? '#9d0208' : '#7b848c'), { search: 14, solid: [5.5, 4.5, 5] });   // the small one
      S.put(14, -12, 1.4, 0, (v) => P.fuelTruck(v), { search: 8, len: 3.3, solid: [3.3, 1.15, 3.0] });
    }
    S.put(pad ? 11 : 8, pad ? 6 : -6, 0.5, 0, (v) => P.windsock(v, 6), { search: 6 });
    if (fire) S.put(-12, 8, 1.5, Math.PI / 2, (v) => P.emergencyTruck(v, 'fire'), { search: 10, len: 4.75, solid: [4.75, 1.3, 3.1] });
    else if (med) S.put(-12, 8, 1.4, Math.PI / 2, (v) => P.emergencyTruck(v, 'ambulance'), { search: 10, len: 3.55, solid: [3.55, 1.25, 3.05] });
    else S.put(-11, 9, 1.25, Math.PI / 2, (v) => P.pickup(v, priv ? '#c9b79c' : '#f1f3f5'), { search: 10, len: 2.7, solid: [2.65, 1.0, 1.9] });
    mainSign(S, 9, -3);
    for (let k = 0; k < 3; k++) S.put(-6 + k * 0.9, 10.5, 0.35, 0, (v) => P.cone(v), { search: 1, road: true });
    if (tours) { S.put(-4, -14, 1.8, 0, (v) => { P.canopy(v, 3, 3, '#f1faee'); P.bench(v); }, { search: 6 }); for (let k = 0; k < 4; k++) S.person(-5.5 + k * 1.1, -12, Math.PI * 0.1, { search: 2 }); }
    S.person(9.5, 1, -1.2); if (priv) S.person(-8, 11, 0.6, { clip: 'cheer' });
  },
  helipad(S) {
    S.orient();
    if (S.roofPad()) return;          // up on the hospital roof (Queen's)
    S.put(0, 0, 8.4, 0, (v) => P.helipad(v, 16), { at: [S.ax, S.az], onAnchor: true, search: 3, dy: -0.12, slope: 0.12 }) || S.put(0, 0, 6.3, 0, (v) => P.helipad(v, 12), { at: [S.ax, S.az], onAnchor: true, search: 2, dy: -0.12, slope: 0.15, roadGap: 0.5 });
    S.put(11, 5, 0.5, 0, (v) => P.windsock(v, 5.5), { search: 6 });
    S.put(-12, 4, 1.4, Math.PI / 2, (v) => P.emergencyTruck(v, 'ambulance'), { search: 10, len: 3.55, solid: [3.55, 1.25, 3.05] });
    S.sign(['EMERGENCY', 'HELIPAD'], 8, -6, 0, { w: 2.4, h: 0.9, opts: { bg: '#ffffff', fg: '#c1121f', border: '#c1121f' } });
    S.person(-10, 7.5, 0.9); S.person(-9, 8.4, 1.4);
  },
  // ---- airfields: a small commuter plane on the apron, windsock, fuel tank, a baggage cart, passengers with bags
  airfield(S) {
    S.orient();
    const real = S.bldNear(70);                      // the terminal is already in the map: don't build another
    if (!real) S.put(0, -12, 7.2, 0, (v) => P.smallBuilding(v, { w: 12, d: 8, wall: '#efe8d8', roof: '#5c677d' }), { search: 12, solid: [6, 4, 4] });
    const pl = turboprop(pickOf(S, ['#0e8c7a', '#1b5fa8', '#e63946'])); pl.scale.setScalar(0.6);
    S.add(pl, 6, -30, 8.5, Math.PI / 2, { search: 18, slope: 0.12, solid: [5, 4, 3] });
    S.put(16, -18, 0.5, 0, (v) => P.windsock(v, 6), { search: 8 });
    S.put(-15, -18, 2.4, 0, (v) => { v.cyl(1.3, 1.3, 4.2, 0, 1.6, 0, '#f1f3f5', 12, 0, Math.PI / 2); for (const x of [-1.5, 1.5]) v.box(0.3, 0.6, 2.2, x, 0.3, 0, '#8d969e'); }, { search: 8, solid: [2.2, 1.4, 3] });
    S.put(6, -8, 1.3, 0.3, (v) => P.baggageCart(v), { search: 4, solid: [0.7, 1.1, 1.4] });
    mainSign(S, 7, -2.5);
    for (let k = 0; k < 3; k++) { const s = S.person(-3 + k * 1.2, -5, Math.PI * (0.9 + k * 0.1)); if (s) { S.vb.push(s.x - S.ax + 0.35, s.y, s.z - S.az, 0); S.vb.box(0.42, 0.55, 0.25, 0, 0.28, 0, ['#1d3557', '#9d0208', '#3d405b'][k]); S.vb.pop(); } }
  },
  ranchstrip(S) { S.orient(); S.put(0, -8, 0.6, 0, (v) => P.windsock(v, 5)); for (let k = 0; k < 4; k++) S.put(-15 + k * 10, -2, 5.2, 0, (v) => P.fence(v, 10, 'ranch'), { search: 2, solid: [5, 0.15, 1.3] }); S.put(8, -10, 1.25, 0.5, (v) => P.pickup(v, '#c9b79c'), { search: 8, len: 2.7, solid: [2.65, 1.0, 1.9] }); S.put(-8, -10, 1.2, 0, (v) => P.waterTrough(v)); S.put(-4, -14, 1.3, 0, (v) => P.hayBales(v, 3)); S.person(5, -6, 0.5, { model: 'm_long' }); },
  // ---- farms: a roadside stand always; the rows behind it only where there is real open ground for them
  coffee(S) {
    S.orient();
    S.put(-3, -3.5, 1.2, 0, (v) => { P.picnicTable(v); v.push(0, 0.78, 0, 0); P.burlapBags(v, 2); v.pop(); }, { search: 10, lead: true, roadGap: 1.2, solid: [1.0, 0.9, 0.9] });
    S.put(1.5, -4, 0.7, 0, (v) => P.burlapBags(v, 4));
    mainSign(S, 3.5, -1.8);
    S.put(-8, -5, 1.25, 0.3, (v) => { P.pickup(v, '#7f5539'); v.push(P.BED.x, P.BED.y, 0, 0); P.burlapBags(v, 3); v.pop(); }, { search: 6, len: 2.7, solid: [2.65, 1.0, 1.9] });
    const n = S.rows(-9, -10, 7, 4, 2.2, 2.4, 0.8, (v, i, j, s) => S.card(s, 'shrub', 1.5 + ((i * 7 + j * 3) % 5) * 0.09, (vb) => P.coffeeShrub(vb, rng(S.p.seed + i * 9 + j)), 0.84), { slope: 0.6 });
    if (n) S.put(11, -12, 5, 0, (v) => P.hoshidana(v), { blob: false, search: 8, slope: 0.25, solid: [4, 2.5, 3] });
    S.person(-1.5, -2.2, Math.PI * 0.9); S.person(n ? 2 : 5, n ? -11 : -5, 0.4, { model: 'm_long' });
  },
  roses(S) {
    S.orient();
    S.put(-2.5, -3.5, 1.2, 0, (v) => { P.picnicTable(v, '#7a5c3e'); for (let k = 0; k < 3; k++) { v.push(-0.6 + k * 0.6, 0.78, 0, 0); P.flowerBucket(v, ['#e0407a', '#c9184a', '#ffffff'][k], rng(S.p.seed + k)); v.pop(); } }, { search: 10, lead: true, roadGap: 1.2, solid: [1.0, 0.9, 0.9] });
    for (let k = 0; k < 3; k++) S.put(1 + k * 0.5, -4.2, 0.25, 0, (v) => P.flowerBucket(v, ['#ff8fab', '#e0407a', '#ffb703'][k], rng(S.p.seed + 9 + k)), { search: 1 });
    mainSign(S, 4, -1.8, { opts: { bg: '#7b2d48', border: '#ffd1dc' } });
    const n = S.rows(-9, -8, 8, 5, 1.6, 1.7, 0.55, (v, i, j) => P.roseBush(v, rng(S.p.seed + i * 13 + j), ['#e0407a', '#c9184a', '#ff8fab', '#ffffff'][(i + j) % 4]), { slope: 0.6 });
    if (n) S.put(10, -12, 6, 0, (v) => P.shadeHouse(v, 10, 6), { blob: false, search: 8, slope: 0.3, solid: [5, 3, 2.6] });
    S.put(9, -4, 1.25, 0.5, (v) => P.pickup(v, '#6c757d'), { search: 6, len: 2.7, solid: [2.65, 1.0, 1.9] });
    S.person(-1, -2.2, Math.PI);
  },
  taro(S) {
    S.orient();
    const patch = (v) => { v.box(8.2, 0.08, 8.2, 0, 0.05, 0, '#5d7c6b'); for (const s of [-1, 1]) { v.box(8.6, 0.35, 0.5, 0, 0.15, s * 4.2, '#6b5a43'); v.box(0.5, 0.35, 8.6, s * 4.2, 0.15, 0, '#6b5a43'); } for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { v.push(-2.9 + a * 1.93, 0.05, -2.9 + b * 1.93, 0); P.taroPlant(v, rng(S.p.seed + a * 7 + b)); v.pop(); } };
    const n = S.rows(-9, -11, 3, 2, 9, 9, 4.4, patch, { slope: 0.12, need: 0.66 });
    S.put(n ? 13 : -3, n ? -4 : -3.5, 1.2, 0, (v) => { P.picnicTable(v); for (let k = 0; k < 2; k++) { v.push(-0.4 + k * 0.8, 0.78, 0, 0); P.kaloCrate(v, rng(S.p.seed + k)); v.pop(); } }, { solid: [1.0, 0.9, 0.9] });
    S.put(n ? 16 : 6, -8, 1.25, 0.3, (v) => P.pickup(v, '#8d99ae'), { search: 6, len: 2.7, solid: [2.65, 1.0, 1.9] });
    mainSign(S, 3.5, -1.8);
    S.person(n ? -6 : 0, n ? -8 : -2.2, n ? 0.2 : Math.PI, { model: 'm_long' });
  },
  // ---- lei: a roadside stand with lei hanging from its rail; shell lei kept in a glass case
  leistand(S) {
    S.orient();
    const s = S.put(2, -3.2, 2.0, 0, (v) => P.leiStand(v, '#f2e8cf'), { search: 10, lead: true, roadGap: 1.2, solid: [1.5, 1.2, 2.3] });
    if (s) leiRail(S, s, -1.3, 1.3, -0.6, 1.92, LEIS.slice(0, 5));
    S.sign(['LEI', 'fresh daily'], -2.5, -1.5, 0, { w: 1.6, h: 0.8, post: 0.9, opts: { bg: '#ff9f1c', border: '#ffffff', fg: '#3d1f00' } });
    S.put(-5.5, -6, 1.3, 0, (v, s) => S.card(s, 'plumeria', 4.62, (vb) => P.plumeria(vb, 1.1, rng(S.p.seed))), { search: 4 });
    S.put(6.5, -5, 1.1, 0, (v) => P.picnicTable(v), { solid: [1.0, 0.9, 0.9] });
    S.person(2.4, -1.4, Math.PI);
  },
  shelllei(S) {
    S.orient();
    const s = S.put(0, -3.5, 1.9, 0, (v) => { P.canopy(v, 3, 3, '#e9e2d0'); P.displayCase(v); }, { search: 10, lead: true, roadGap: 1.2, solid: [1.0, 0.9, 1.1] });
    if (s) leiRail(S, s, -1.2, 1.2, 1.45, 2.05, [0, 1, 2].map(() => ({ c: ['#f6f1e4', '#e9dcc3', '#fffaf2', '#d9c7a8'], kind: 'shell', r: 0.012 })));
    S.sign(['NIʻIHAU SHELL LEI'], -3.2, -1.5, 0, { w: 2.4, h: 0.7, post: 1.0, opts: { bg: '#f6f1e4', fg: '#3d2b1f', border: '#3d2b1f' } });
    S.put(-6, -6, 1.2, 0, (v) => P.bananaClump(v, 1, rng(S.p.seed)), { search: 4 });
    S.put(6, -5, 1.25, 0.4, (v) => P.pickup(v, '#c9b79c'), { search: 6, len: 2.7, solid: [2.65, 1.0, 1.9] });
    S.person(0.6, -1.6, Math.PI);
  },
  // ---- Tutu's place in Kāneʻohe: a plantation-era house up on posts, lanai, carport and truck, a yard of plumeria and ti
  tutu(S) {
    S.orient();
    const hs = S.put(0, -12, 7, 0, (v) => P.plantationHouse(v, { w: 10, d: 8, wall: '#d7e3c8', roof: '#6d2e2e' }), { search: 12, lead: true, keep: 5.2, slope: 0.25, solid: [5.2, 4.2, 5] });
    S.put(8.5, -9, 3.3, 0, (v) => { P.carport(v, 3.6, 6, '#6d2e2e'); v.push(0, 0, 0, Math.PI / 2); P.pickup(v, '#c9c3b5'); v.pop(); }, { search: 6, solid: [1.3, 3.0, 2.4] });
    if (hs) { S.vb.push(hs.x - S.ax, hs.y + 0.72, hs.z - S.az, hs.ry); S.vb.push(-0.4, -0.75, 6.1, 0); P.slippers(S.vb, 4, rng(S.p.seed)); S.vb.pop(); S.vb.pop(); }
    S.put(-6.5, -3, 1.4, 0, (v, s) => S.card(s, 'plumeria', 5.25, (vb) => P.plumeria(vb, 1.25, rng(S.p.seed + 1))), { search: 3 });
    S.put(6.5, -2.6, 1.4, 0, (v, s) => S.card(s, 'plumeria', 4.2, (vb) => P.plumeria(vb, 1.0, rng(S.p.seed + 2))), { search: 3 });
    for (let k = 0; k < 5; k++) S.put(-4.5 + k * 2.2, -6.4, 0.4, 0, (v) => P.tiPlant(v, 1, rng(S.p.seed + 10 + k), k % 2 ? '#2f8a3b' : '#7a2e4a'), { search: 1 });
    S.put(-9, -16, 1.6, 0, (v) => P.bananaClump(v, 1.1, rng(S.p.seed + 3)), { search: 4 });
    for (const x of [-7.5, -3, 3, 7.5]) S.put(x, -2.8, 2.2, 0, (v) => P.fence(v, 4.4, 'picket'), { search: 1, roadGap: 1, keep: 0.6, solid: [2.2, 0.1, 1] });
    S.put(5.4, -2.2, 0.3, 0, (v) => P.mailbox(v, '#2a6f4e'), { search: 1.5, roadGap: 0.6 });
    S.put(-8.5, -9, 1.2, 0.4, (v) => P.bush(v, 1, '#2f6b2a', '#e63946', rng(S.p.seed + 4)));
    S.put(9, -17, 0.8, 0, (v) => P.bush(v, 1.1, '#356b2e', '#ffb703', rng(S.p.seed + 5)));
  },
  // ---- the family field where the helicopter sets down by Tutu's: cones, a canopy and cooler, the family waiting
  lz(S) {
    S.orient();
    for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + 0.785; S.put(0, 0, 0.3, 0, (v) => P.cone(v), { at: [S.ax + Math.sin(a) * 10, S.az + Math.cos(a) * 10], onAnchor: true, search: 1.5 }); }
    S.put(-16, -4, 1.8, 0, (v) => { P.canopy(v, 3, 3, '#e76f51'); P.picnicTable(v); }, { search: 6, solid: [1.0, 0.9, 0.9] });
    S.put(-13, -6.5, 0.5, 0, (v) => P.cooler(v, '#1d6fb8'), { search: 2 });
    S.put(17, -6, 1.25, 0.4, (v) => P.pickup(v, '#c9c3b5'), { search: 8, len: 2.7, solid: [2.65, 1.0, 1.9] });
    for (let k = 0; k < 5; k++) S.person(-15 + k * 1.1, 1 + (k % 2) * 0.7, Math.PI / 2 + 0.3, { clip: k % 2 ? 'cheer' : 'idle', search: 3 });
    S.put(-20, -9, 1.4, 0, (v, s) => S.card(s, 'plumeria', 4.62, (vb) => P.plumeria(vb, 1.1, rng(S.p.seed))), { search: 5 });
  },
  // ---- fields, the carnival, the school, a hālau, a trailhead, the volcano overlooks
  field(S) {
    S.orient();
    const ball = /ball park/i.test(S.p.name);
    S.put(0, -30, 5.5, Math.PI, (v) => (ball ? P.backstop(v, 10, 5) : P.goalPosts(v, 'soccer')), { search: 12 });
    for (const x of [-14, 14]) S.put(x, -4, 4.8, 0, (v) => P.bleachers(v, 8, 4), { search: 6, solid: [4.4, 2, 2.6] });
    S.put(0, -52, 2.8, 0, (v) => P.scoreboard(v, '#1d3557'), { blob: false, search: 12, solid: [2.5, 0.4, 6] });
    mainSign(S, 6, -2);
    for (let k = 0; k < 4; k++) S.person(-15 + k * 1.2, -6.5, Math.PI, { clip: 'cheer' });
  },
  carnival(S) {
    const pc = S.W && S.W.punahou && S.W.punahou.center;   // at Punahou the whole Carnival is built (punahou.js): nothing to add
    if (pc && Math.hypot(pc[0] - S.ax, pc[1] - S.az) < 450) return;
    S.orient();
    S.put(0, -28, 9.5, 0, (v) => P.ferrisWheel(v, 9, rng(S.p.seed)), { blob: false, search: 14, slope: 0.15, solid: [3.5, 2.5, 20] });
    const tc = [['#e63946', '#ffffff'], ['#3a86ff', '#ffffff'], ['#ffb703', '#ffffff'], ['#2a9d8f', '#ffffff']];
    for (let k = 0; k < 4; k++) S.put(-15 + k * 10, -10, 3.2, 0, (v) => P.striped(v, 4, 4, 4.5, tc[k][0], tc[k][1]), { blob: false, search: 5, solid: [2, 2, 4.5] });
    const mb = S.put(-9, -18, 1.8, 0, (v) => P.canopy(v, 3, 3, '#f7a1c4'), { search: 4 });
    if (mb) S.board(['MALASADAS'], mb, 0, 2.75, 1.52, 0, { w: 2.4, h: 0.6, opts: { bg: '#e75480', border: '#ffffff' } });
    for (let k = 1; k < 3; k++) S.put(-9 + k * 8, -18, 1.6, 0, (v) => P.canopy(v, 3, 3, ['#90e0ef', '#ffd166'][k - 1]), { search: 4 });
    mainSign(S, 0, -2.5, { w: 3.6 });
    for (let k = 0; k < 12; k++) S.person(-13 + k * 2.4, -13.5 + (k % 3) * 2, S.r() * 6, { clip: k % 3 ? 'idle' : 'cheer', search: 3 });
  },
  school(S) {
    S.orient();
    S.put(-5, -5, 1.0, 0, (v) => P.bench(v), { search: 8, solid: [0.9, 0.35, 0.9] });
    S.put(5, -6, 1.3, 0, (v, s) => S.card(s, 'plumeria', 4.62, (vb) => P.plumeria(vb, 1.1, rng(S.p.seed))), { search: 6 });
    for (let k = 0; k < 7; k++) { const a = -0.9 + k * 0.3; S.person(Math.sin(a) * 4.2, -4.2 + Math.cos(a) * 0.9, Math.PI + a * 0.6, { search: 1.2, model: k % 2 ? 'f_casual' : 'm_shirt' }); }   // the class, gathered round
  },
  // the ʻōhiʻa flank and back the pā (the canopy) so it stays in view from the road
  halau(S) { S.orient(); S.put(0, -8, 2.0, 0, (v) => P.canopy(v, 4, 4, '#f2e8cf', 2.6)); [[-7, -6], [7, -6], [-9.5, -11], [9.5, -11], [0, -14]].forEach(([x, z], k) => S.put(x, z, 1.2, 0, (v, s) => S.card(s, 'ohia', 4.4 + Math.abs(s.x * 7 % 1.2), (vb) => P.ohia(vb, 1, rng(S.p.seed + k))), { search: 3 })); S.sign(['Halau Hula'], 0, -2, 0, { w: 2.6, h: 0.8, opts: { bg: '#7b2d26', border: '#f2e8cf' } }); S.person(-1, -8, 0.3, { model: 'f_dress' }); S.person(1, -8, -0.3, { model: 'f_casual' }); },
  trailhead(S) { S.orient(); S.sign(['TRAILHEAD', 'Stay on the trail'], 0, -3, 0, { w: 2.2, h: 1.0, post: 1.1, opts: { bg: '#3a5a40', border: '#dad7cd' } }); S.put(5, -6, 1.25, 0.4, (v) => P.pickup(v, '#386641'), { search: 6, len: 2.7, solid: [2.65, 1.0, 1.9] }); S.put(-4, -5, 1.0, 0, (v) => P.bench(v)); for (let k = 0; k < 3; k++) S.put(-8 + k * 3, -9, 1.2, 0, (v, s) => S.card(s, 'ohia', 4.68 + (s.x * 7 % 1.5), (vb) => P.ohia(vb, 0.9, rng(S.p.seed + k)))); },
  overlook(S) {
    const vc = /visitor center/i.test(S.p.name), ranger = /ranger/i.test(S.p.role || '');
    if (vc || ranger) S.orient(); else S.faceLow(80);
    let rim = 6;
    if (!vc && !ranger) {
      const c = Math.cos(S.ry), sn = Math.sin(S.ry), at = (d) => S.h(S.ox + sn * d, S.oz + c * d);
      let found = false;                 // the rim can be a short walk out (Kīlauea Iki's is ~35 m from the lot): look 60 m
      for (let d = 1; d < 60; d++) if (at(d) - at(d + 3) > 1.6) { rim = Math.max(2.5, d - 0.5); found = true; break; }
      if (found) S.railLine(-9, 9, rim);     // no drop, no railing
    }
    S.sign(signFor(S.p), 3, vc || ranger ? -3 : rim - 2.5, 0, { w: 2.4, h: 1.0, post: 0.8, opts: signLook('overlook') });
    S.put(-3, vc || ranger ? -3 : rim - 2, 1.0, 0, (v) => { P.interpretiveSignBase(v); v.box(1.4, 0.9, 0.08, 0, 1.15, 0, '#3d2b1f', 0, -0.5); v.box(1.3, 0.8, 0.02, 0, 1.17, 0.05, '#d9c7a0', 0, -0.5); }, { search: 3 });
    for (let k = 0; k < 4; k++) S.put(-10 + k * 6.5, -7, 1.3, 0, (v, s) => S.card(s, 'ohia', 5.2 + Math.abs(s.x * 7 % 1.5), (vb) => P.ohia(vb, 1, rng(S.p.seed + k))), { search: 4 });
    S.put(-7, vc || ranger ? -4 : -2, 1.25, 0.4, (v) => P.pickup(v, '#2d6a4f'), { search: 6, len: 2.7, solid: [2.65, 1.0, 1.9] });
    S.person(1, vc || ranger ? -1.5 : 4, 0.1, { model: ranger ? 'm_shirt' : undefined }); S.person(-2, vc || ranger ? -1.2 : 3, -0.2);
  },
  clinic(S) {
    S.orient();
    const pharm = /pharmac/i.test(S.p.role || '');
    if (!pharm) { S.put(-7, -6, 1.4, Math.PI / 2, (v) => P.emergencyTruck(v, 'ambulance'), { search: 8, len: 3.55, solid: [3.55, 1.25, 3.05] }); S.sign(['EMERGENCY'], -3, -2, 0, { w: 2.2, h: 0.6, post: 1.6, opts: { bg: '#c1121f', fg: '#ffffff', border: '#ffffff' } }); }
    S.put(5, -5, 1.0, 0, (v) => P.bench(v), { solid: [0.9, 0.35, 0.9] }); S.put(8.5, -6, 1.3, 0, (v, s) => S.card(s, 'plumeria', 4.2, (vb) => P.plumeria(vb, 1, rng(S.p.seed))));
    mainSign(S, 2, -2); S.person(4.4, -3.6, 0.4); if (!pharm) S.person(-5.2, -4.5, 1.2);
  },
  town(S) { S.orient(); for (let k = 0; k < 4; k++) S.put(-12 + k * 8, -10, 1.8, 0, (v, s) => { const h = 18 + S.r() * 8; S.card(s, 'cookpine', h, (vb) => P.cookPine(vb, h, rng(S.p.seed + k))); }, { search: 4 }); for (const x of [-4, 4]) S.put(x, -4, 1.0, 0, (v) => P.bench(v), { solid: [0.9, 0.35, 0.9] }); S.put(0, -4, 0.4, 0, (v) => P.trashBin(v)); mainSign(S, 0, -2, { opts: { bg: '#3d405b', border: '#f4f1de' } }); for (let k = 0; k < 4; k++) S.person(-6 + k * 3, -7, S.r() * 6); },
  // ---- Makawao: a paniolo town — hitching rails along the street, a trough, ranch trucks
  paniolo(S) {
    S.orient();
    for (const x of [-6, 2]) S.put(x, -2.5, 2.0, 0, (v) => P.hitchRail(v, 3.2), { search: 3, roadGap: 0.6, solid: [1.75, 0.15, 1.1] });
    S.put(6.5, -3, 1.2, 0, (v) => P.waterTrough(v), { search: 3, roadGap: 0.6, solid: [1.1, 0.4, 0.6] });
    S.put(-12, -5, 1.25, 0.2, (v) => P.pickup(v, '#9c6644'), { search: 6, len: 2.7, solid: [2.65, 1.0, 1.9] });
    S.put(0, -6, 1.0, 0, (v) => P.bench(v), { solid: [0.9, 0.35, 0.9] });
    S.person(-1.2, -5, 0.4, { model: 'm_long' }); S.person(1.4, -5.3, -0.6);
  },
  ranch(S) {
    if (S.wet()) return KITS.anchorage(S, true);
    S.orient();
    for (let k = 0; k < 5; k++) S.put(-20 + k * 10, -6, 5.2, 0, (v) => P.fence(v, 10, 'ranch'), { search: 2, solid: [5, 0.15, 1.3] });
    S.put(-12, -18, 6.5, 0, (v) => P.hangar(v, 12, 10, 5, '#a44a3f', '#5e3023'), { search: 10, solid: [6, 5, 5] });
    S.put(12, -12, 1.2, 0, (v) => P.waterTrough(v)); S.put(14, -16, 1.3, 0, (v) => P.hayBales(v, 4));
    S.put(-10, -9, 1.25, 0.4, (v) => P.pickup(v, '#9c6644'), { search: 6, len: 2.7, solid: [2.65, 1.0, 1.9] });
    mainSign(S, 4, -2, { w: 2.4, h: 0.8, opts: { bg: '#6b4226', border: '#f1faee' } });
    S.person(6, -9, 0.6, { model: 'm_long' });
  },
  moto(S) {
    S.orient();
    const col = pickOf(S, ['#e63946', '#ffb703', '#3a86ff', '#06d6a0', '#ff7f11']);
    const c = S.put(0, -6, 1.9, 0, (v) => P.canopy(v, 3, 3, col), { search: 10, lead: true });
    if (c) S.board(signFor(S.p), c, 0, 2.48, 1.52, 0, { w: 2.6, h: 0.45, opts: { bg: '#111111', border: col, font: 'bold 70px system-ui, sans-serif' } });
    S.put(4.5, -4, 0.9, 0.4, (v) => P.motorbike(v, '#1d1d1d'), { search: 3, solid: [0.4, 1.1, 1.1] });
    S.put(-4.5, -5, 0.9, -0.3, (v) => P.motorbike(v, col), { search: 3, solid: [0.4, 1.1, 1.1] });
    S.put(1.4, -5.5, 0.5, 0, (v) => P.cooler(v, '#2a9d8f'), { search: 1 });
    S.put(-1.4, -6.6, 0.6, 0, (v) => { v.box(1.0, 0.9, 0.5, 0, 0.45, 0, '#c1121f'); for (let k = 0; k < 4; k++) v.box(0.96, 0.02, 0.02, 0, 0.2 + k * 0.2, 0.26, '#8d0801'); }, { search: 1 });
    for (let k = 0; k < 3; k++) S.put(-6 + k * 1.2, -1.5, 0.35, 0, (v) => P.cone(v), { search: 1, road: true });
    S.person(2.2, -3, 0.5); S.person(-2.2, -3.4, -0.4);
  },
  // ---- race starts: an arch over the road at the first gate, a banner both ways, cones, a crowd; the drag strip gets its lights
  racestart(S) {
    const q = {}; if (!S.net || S.net.nearest(S.ax, S.az, 30, 7, q) < 0) return;
    const hw = (S.net.ew ? S.net.ew[q.e] : RW[S.net.ec[q.e]] || 7) / 2, span = Math.min(30, hw * 2 + 4);
    S.ry = Math.atan2(q.dx, q.dz); S.ox = q.x; S.oz = q.z;      // local +z runs along the road, the arch spans it
    for (const sx of [-1, 1]) { const [x, z] = S.toW(sx * span / 2, 0); if (S.inBld(x, z, 0.9) || S.h(x, z) < 0.2) return; }
    const s = { x: q.x, z: q.z, y: Math.max(0, S.h(q.x, q.z)), ry: S.ry }, col = pickOf(S, ['#e63946', '#3a86ff', '#ffb703']);
    S.vb.push(s.x - S.ax, s.y, s.z - S.az, S.ry); P.startArch(S.vb, span, col); S.vb.pop();
    for (const sx of [-1, 1]) { const [x, z] = S.toW(sx * span / 2, 0); S.solid({ x, z, y: s.y }, S.ry, 0.75, 0.75, 4.8); }
    for (const f of [0, Math.PI]) S.board(['START', S.p.title || ''], s, 0, 4.85, f ? -0.62 : 0.62, f, { w: Math.min(span - 2, 9), h: 1.1, opts: { bg: '#111111', border: '#ffffff' } });
    for (const sx of [-1, 1]) for (let k = 1; k <= 3; k++) { const [x, z] = S.toW(sx * (hw + 0.4), k * 3.2); S.vb.push(x - S.ax, Math.max(0, S.h(x, z)), z - S.az, 0); P.cone(S.vb); S.vb.pop(); }
    if (/drag/i.test(S.p.title || '')) { const [x, z] = S.toW(span / 2 + 1.6, -3); if (S.h(x, z) > 0.3 && !S.inBld(x, z, 0.8)) { S.vb.push(x - S.ax, Math.max(0, S.h(x, z)), z - S.az, S.ry + Math.PI); P.dragTree(S.vb); S.vb.pop(); S.solid({ x, z, y: Math.max(0, S.h(x, z)) }, S.ry, 0.6, 0.35, 3.3); } }   // the starting lights, at the kerb
    for (let k = 0; k < 8; k++) { const sx = k % 2 ? 1 : -1, [x, z] = S.toW(sx * (span / 2 + 1.6 + (k % 3) * 0.9), -4 + k * 1.3); if (S.h(x, z) > 0.3 && !S.inBld(x, z, 0.4) && S.roadEdge(x, z, 6) > 0.6) S.people.push({ x: x - S.ax, y: Math.max(0, S.h(x, z)), z: z - S.az, ry: S.ry - sx * Math.PI / 2 + (S.r() - 0.5) * 0.6, clip: 'cheer' }); }
  },
  astro(S) {
    S.orient();
    for (let k = 0; k < 3; k++) S.put(-5 + k * 4, -12, 0.7, 0.4 * k, (v) => P.telescope(v), { search: 3 });
    S.put(7, -8, 1.25, 0.3, (v) => P.pickup(v, '#f1f3f5'), { search: 6, len: 2.7, solid: [2.65, 1.0, 1.9] });
    S.sign(signFor(S.p), -2, -2, 0, { w: 2.6, h: 0.8, opts: { bg: '#14213d', border: '#fca311' } });
    for (let k = 0; k < 4; k++) S.person(-5.5 + k * 3.6, -10.8, Math.PI * 1.1);
  },
  generic(S) {
    if (S.wet()) return KITS.anchorage(S);
    S.orient();
    S.put(0, -5, 1.7, 0, (v) => P.canopy(v, 3, 3, pickOf(S, ['#2a9d8f', '#e76f51', '#457b9d'])), { search: 10, lead: true });
    S.put(-4, -4, 1.1, 0, (v) => P.picnicTable(v), { solid: [1.0, 0.9, 0.9] }); S.put(3.5, -3, 0.5, 0, (v) => P.cooler(v, '#e63946'));
    S.put(-6.5, -8, 1.3, 0, (v, s) => S.card(s, 'plumeria', 4.2, (vb) => P.plumeria(vb, 1, rng(S.p.seed))));
    mainSign(S, 4, -1.8); S.person(1, -4, 0.3);
  },
};
// contact shadows: one soft dark pad per prop, laid on the ground (following it) under a single mesh per set. The shader
// fades each pad out from a rounded rectangle (the prop's footprint), so a truck gets a long pad and a cooler a round one
const BLOB_MAT = (() => {
  const m = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 bq; attribute float bk; varying vec4 vBQ; varying float vBK;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBQ = bq; vBK = bk;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vBQ; varying float vBK;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec2 bq = abs(vBQ.xy) - vBQ.zw; float bsd = length(max(bq, 0.0)) + min(max(bq.x, bq.y), 0.0);\nvec4 diffuseColor = vec4( diffuse, opacity * vBK * (1.0 - smoothstep(-0.35, 0.7, bsd)) );');
  };
  m.customProgramCacheKey = () => 'site-blob-v1'; m.userData.shared = true; return m;
})();
function blobMesh(blobs, ax, az, h) {
  const P = [], Q = [], K = [], I = [], M = 0.7;
  for (const b of blobs) {
    const ex = b.hw + M, ez = b.hd + M, nx = Math.max(1, Math.ceil(2 * ex / 2)), nz = Math.max(1, Math.ceil(2 * ez / 2)), c = Math.cos(b.ry), sn = Math.sin(b.ry), i0 = P.length / 3;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const lx = -ex + 2 * ex * i / nx, lz = -ez + 2 * ez * j / nz, x = b.x + lx * c + lz * sn, z = b.z - lx * sn + lz * c, y = h(x, z);
      P.push(x - ax, Math.max(y, 0) + 0.05, z - az); Q.push(lx, lz, b.hw, b.hd); K.push(b.k * Math.min(1, Math.max(0, (y - 0.02) / 0.25)));   // none on the water
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = i0 + j * (nx + 1) + i, d = a + nx + 1; I.push(a, d, a + 1, a + 1, d, d + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('bq', new THREE.Float32BufferAttribute(Q, 4)); g.setAttribute('bk', new THREE.Float32BufferAttribute(K, 1)); g.setIndex(I);
  g.computeBoundingSphere(); const o = new THREE.Mesh(g, BLOB_MAT); o.name = 'contact-shadows'; return o;
}
// a pickup towing an empty boat trailer, the pair centred on its spot (the pickup faces +x)
const rig = (v, col) => { v.push(2.75, 0, 0, 0); P.pickup(v, col); v.pop(); v.push(-3.4, 0, 0, 0); P.trailer(v); v.pop(); };
function captainBoat(role = '') { if (/catamaran/.test(role)) return catamaran(); if (/ferry/.test(role)) return fishingBoat('#ffffff'); if (/snorkel|dolphin|dive/.test(role)) return boat('#0077b6', '#f4f4f0'); if (/whale/.test(role)) return boat('#2a9d8f', '#f4f4f0'); return fishingBoat('#f6efe0'); }
function food(S, look, umb, menu, extra) {
  const wall = S.wallNear(18);
  if (wall) return storefront(S, wall, look, umb, menu);
  S.orient();
  const st = S.put(0, -6.5, 2.5, 0, (v) => P.shack(v, look), { search: 12, lead: true, roadGap: 1.2, solid: [1.9, 1.4, 3.2] });
  if (st) { S.board(menu, st, 1.0, 1.55, 1.33, 0, { w: 1.6, h: 0.78, opts: { bg: '#1b1b1b', fg: '#ffffff', border: look.trim, font: 'bold 40px system-ui, sans-serif' } }); if (extra) extra(st); }
  mainSign(S, -3.8, -2.4, { w: 2.8, post: 1.3, opts: { bg: look.trim, border: '#ffffff' } });
  for (const x of [-6.5, 6.5]) S.put(x, -4.5, 1.4, 0, (v) => { P.picnicTable(v); P.umbrella(v, umb, '#ffffff'); }, { search: 3, solid: [1.0, 0.9, 0.9] });
  S.put(4.4, -2.6, 0.4, 0, (v) => P.trashBin(v));
  for (let k = 0; k < 4; k++) S.person(-0.6 + k * 0.08, -4.6 + k * 0.85, Math.PI + (S.r() - 0.5) * 0.4, { search: 1 });
  S.person(-6.5, -2.9, Math.PI * 0.9); S.person(6.2, -6.2, 0.2);
}

// a stand that is a real building's ground floor: awning and sign on its street wall, the menu by the window,
// tables out front where the sidewalk allows, the line along the wall
function storefront(S, wall, look, umb, menu) {
  S.ry = Math.atan2(wall.nx, wall.nz); S.ox = wall.x; S.oz = wall.z;           // local +z straight out of the wall
  const base = Math.max(0, S.h(wall.x + wall.nx * 1.5, wall.z + wall.nz * 1.5)), tall = Math.max(3.2, (wall.top ?? base + 4) - base);
  const w = Math.min(wall.len - 1.4, 5.2), ah = Math.min(2.75, tall - 0.5), s = { x: wall.x + wall.nx * 0.06, z: wall.z + wall.nz * 0.06, y: base, ry: S.ry };
  S.vb.push(s.x - S.ax, s.y, s.z - S.az, S.ry);
  S.vb.slab([0, ah, 0], [0, ah - 0.5, 1.45], w, 0.06, look.awning);
  const nS = Math.max(3, Math.round(w / 0.6)); for (let k = 0; k < nS; k++) if (k & 1) S.vb.slab([-w / 2 + (k + 0.5) * w / nS, ah + 0.015, 0], [-w / 2 + (k + 0.5) * w / nS, ah - 0.485, 1.45], w / nS, 0.02, '#ffffff');
  S.vb.box(w, 0.3, 0.04, 0, ah - 0.62, 1.45, look.awning);                       // valance
  S.vb.box(Math.min(w, 2.6), 0.95, 0.1, -w / 2 + Math.min(w, 2.6) / 2 + 0.3, 0.48, 0.05, look.wall);   // counter under the window
  S.vb.box(Math.min(w, 2.6) + 0.1, 0.06, 0.4, -w / 2 + Math.min(w, 2.6) / 2 + 0.3, 0.98, 0.2, look.trim);
  S.vb.pop();
  S.board(signFor(S.p), s, 0, Math.min(tall - 0.55, ah + 0.7), 0.08, 0, { w: Math.min(w, 3.6), h: 0.85, opts: { bg: look.trim, border: '#ffffff' } });
  S.board(menu, s, w / 2 - 0.9, 1.55, 0.08, 0, { w: 1.5, h: 0.74, opts: { bg: '#1b1b1b', fg: '#ffffff', border: look.trim, font: 'bold 40px system-ui, sans-serif' } });
  S.used.push({ x: wall.x + wall.nx * 0.8, z: wall.z + wall.nz * 0.8, r: Math.min(w, 4) / 2 });
  for (const x of [-4.8, 4.8]) S.put(x, 4.2, 1.35, 0, (v) => { P.picnicTable(v); P.umbrella(v, umb, '#ffffff'); }, { search: 2.5, solid: [1.0, 0.9, 0.9] });
  S.put(w / 2 + 0.8, 0.9, 0.4, 0, (v) => P.trashBin(v), { search: 1.5 });
  for (let k = 0; k < 4; k++) S.person(-w / 2 + 1.1, 1.0 + k * 0.85, Math.PI + (S.r() - 0.5) * 0.4, { search: 0.8 });
  S.person(-4.6, 2.6, Math.PI * 0.9); S.person(4.3, 5.8, 0.3);
}

// ---------- the system ----------
const CLEAR = { honuwatch: 0, shrimptrucks: 22, helibase: 34, helipad: 16, airfield: 44, ranchstrip: 24, ranch: 30, carnival: 38, field: 56, coffee: 24, roses: 22, taro: 26, tutu: 22, lz: 24, overlook: 18, town: 22, harbor: 18, beach: 20, catbeach: 18, shipwreck: 16, racestart: 12, anchorage: 0 };
const WETKITS = new Set(['harbor', 'beach', 'catbeach', 'ramp', 'canoeclub', 'shipwreck']);
export class Sites {
  constructor(world, data) {
    this.w = world; this.group = new THREE.Group(); this.group.name = 'mission-sites'; this.t = 0; this.Site = Site;   // (the builder, for tests)
    const wet = (x, z) => world.heights.h(x, z, false) < -0.35;
    this.items = missionPlaces(data, wet).concat(sceneryPlaces((lo, la) => world.ll(lo, la))).map((p) => ({ ...p, o: null }));
    this.snap = null; this.roadSnap = null; this.regrid();
  }
  ready(it) { const W = this.w, k = W.regionAt(it.x, it.z, 3000); return !!(k && W.regions[k] && W.nets[k] && W.bldReady.has(k)); }   // terrain, roads, building footprints
  // put each spot where the game will really put it: a story leg's stop snapped to its road / flat ground / water,
  // a storyteller on the nearest road (the game's own rules, handed in as this.snap / this.roadSnap)
  snapItem(it) {
    if (this.snap) for (const a of it.anchors) {
      let p = null;
      if (a.kind === 'leg' || a.kind === 'from') p = this.snap(a.veh, a.x, a.z);
      else if (a.kind === 'giver' && a.story && this.roadSnap) p = this.roadSnap(a.x, a.z);
      if (p && Math.hypot(p[0] - a.x, p[1] - a.z) < 900) { a.x = p[0]; a.z = p[1]; }
    }
    if (it.anchors.length) { it.x = it.anchors[0].x; it.z = it.anchors[0].z; }
    it.snapped = true; it.cl = null; this.regrid();
  }
  regrid() {
    this.grid = new Map();
    for (const it of this.items) { const R = (CLEAR[it.kit] ?? 18) + (WETKITS.has(it.kit) ? 200 : 0); for (let gx = Math.floor((it.x - R) / 400); gx <= Math.floor((it.x + R) / 400); gx++) for (let gz = Math.floor((it.z - R) / 400); gz <= Math.floor((it.z + R) / 400); gz++) { const k = gx * 100003 + gz; if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(it); } }
  }
  // the spots trees and street furniture leave to the sets: a circle at the place, and for shore sets one at the water's edge
  clearOf(it) {
    if (it.cl) return it.cl;
    const R = CLEAR[it.kit] ?? 18, cl = R ? [[it.x, it.z, R]] : [];
    if (WETKITS.has(it.kit)) { const S = new Site(this.w, it); if (!S.wet()) { const w = S.faceWater(200); if (w) { const d = Math.max(0, w.d - 10); cl.push([it.x + Math.sin(w.a) * d, it.z + Math.cos(w.a) * d, 22]); } } }
    return (it.cl = cl);
  }
  blocks(x, z) {
    if (this.w.punahou && this.w.punahou.blocks(x, z)) return true;
    if (this.w.hanalani && this.w.hanalani.blocks(x, z)) return true;   // Hanalani's campus and the ball field next door
    if (this.w.cats && this.w.cats.blocks(x, z)) return true;   // the Lānaʻi Cat Sanctuary
    if (this.w.uh && this.w.uh.blocks(x, z)) return true;       // UH Manoa's fields, stands, amphitheatre, fountain and mall
    const L = this.grid.get(Math.floor(x / 400) * 100003 + Math.floor(z / 400)); if (!L) return false;
    for (const it of L) for (const [cx, cz, r] of this.clearOf(it)) if (Math.abs(cx - x) < r && Math.abs(cz - z) < r && (cx - x) ** 2 + (cz - z) ** 2 < r * r) return true;
    return false;
  }
  build(it) {
    const others = []; for (const o of this.items) if (o.o && o !== it && Math.hypot(o.x - it.x, o.z - it.z) < 220) for (const u of o.o.userData.used) others.push({ x: u.x, z: u.z, r: u.r });
    const S = new Site(this.w, it, others);
    try { (KITS[it.kit] || KITS.generic)(S); } catch (e) { console.warn('site', it.name, e); }
    const g = S.finish(); g.position.set(it.x, 0, it.z);
    const bb = new THREE.Box3().setFromObject(g), c = bb.isEmpty() ? null : bb.getCenter(new THREE.Vector3()); it.cx = c ? c.x : it.x; it.cz = c ? c.z : it.z;
    return g;
  }
  drop(it) { const g = it.o; g.userData.dead = true; g.userData.near.userData.dead = true; this.group.remove(g); g.traverse((c) => { if (c.userData.disposeTex) c.userData.disposeTex.dispose(); if (c.material) for (const m of [].concat(c.material)) if (!m.userData.shared) ENV.mats.delete(m); }); disposeDeep(g); it.o = null; }
  update(dt, focus) {
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.8; let built = 0, snaps = 0;
      for (const it of this.items) {
        const d = Math.hypot(it.x - focus.x, it.z - focus.z);
        if (!it.snapped && this.snap && d < 3500 && snaps < 4 && this.ready(it)) { this.snapItem(it); snaps++; }   // (waits for the game's snapping rules)
        if (!it.o && d < BUILD_R && built < 1 && it.snapped) { it.o = this.build(it); this.group.add(it.o); built++; this.routesStale(); }
        else if (it.o && d > DROP_R && Math.hypot(it.cx - focus.x, it.cz - focus.z) > DROP_R) this.drop(it);
      }
    }
    for (const it of this.items) if (it.o) it.o.userData.near.visible = Math.hypot(it.x - focus.x, it.z - focus.z) < NEAR_R;
  }
  // build the sets round (x, z) right now (they normally go up one every 0.8 s as you come near): a job's boat is put
  // down by what's solid in the water, and a harbour set that went up a second later left Humpback Season's boat
  // inside it, stuck
  buildNear(x, z, R = 450) {
    let n = 0;
    for (const it of this.items) {
      if (it.o || Math.hypot(it.x - x, it.z - z) > R) continue;
      if (!it.snapped && this.snap && this.ready(it)) this.snapItem(it);
      if (it.snapped) { it.o = this.build(it); this.group.add(it.o); n++; }
    }
    if (n) this.routesStale();
    return n;
  }
  // sea routes remembered round a harbour were worked out without the set that just went up
  routesStale() { const R = this.w.waterRouter; if (R && R.memo) R.memo.clear(); if (this.onStale) this.onStale(); }
  // the deck height of a rooftop heliport built at (x, z) (-1e9 if none): where a job's helicopter sets down up there
  padTop(x, z) {
    for (const it of this.items) { const p = it.o && it.o.userData.padTop; if (p && Math.hypot(p.x - x, p.z - z) < p.r + 40) return p.top; }
    return -1e9;
  }
  padNear(x, z, R) { for (const it of this.items) { const p = it.o && it.o.userData.padTop; if (p && Math.hypot(p.x - x, p.z - z) < R) return p; } return null; }
  // box colliders of the props near (x, z): {nx, nz, depth} pushing out, or null
  collide(x, z, r, y) {
    let best = null;
    for (const it of this.items) {
      if (!it.o || Math.abs(it.x - x) > 260 || Math.abs(it.z - z) > 260) continue;
      for (const b of it.o.userData.solids) {
        const dx = x - b.x, dz = z - b.z; if (Math.abs(dx) > b.hw + b.hd + r || Math.abs(dz) > b.hw + b.hd + r) continue;
        if (y !== undefined && (y > b.top + 0.25 || y < b.y0 - 2.5)) continue;
        const u = dx * b.c - dz * b.s, v = dx * b.s + dz * b.c, eu = u - Math.max(-b.hw, Math.min(b.hw, u)), ev = v - Math.max(-b.hd, Math.min(b.hd, v)), e2 = eu * eu + ev * ev;
        let nu, nv, depth;
        if (e2 > 1e-8) { const e = Math.sqrt(e2); if (e >= r) continue; depth = r - e; nu = eu / e; nv = ev / e; }
        else { const pu = b.hw - Math.abs(u), pv = b.hd - Math.abs(v); if (pu < pv) { nu = u < 0 ? -1 : 1; nv = 0; depth = pu + r; } else { nu = 0; nv = v < 0 ? -1 : 1; depth = pv + r; } }
        if (!best || depth > best.depth) best = { nx: nu * b.c + nv * b.s, nz: -nu * b.s + nv * b.c, depth, top: b.top };
      }
    }
    const pc = this.w.punahou && this.w.punahou.collide(x, z, r, y);   // the Punahou Carnival's rides, booths and the campus wall
    if (pc && (!best || pc.depth > best.depth)) best = pc;
    const wk = this.w.waikiki && this.w.waikiki.collide(x, z, r);   // Waikīkī's lifeguard towers, board racks, beached catamarans
    if (wk && (!best || wk.depth > best.depth)) best = wk;
    const tt = this.w.tutu && this.w.tutu.collide(x, z, r);   // Tutu's house and carport
    const hn = this.w.hanalani && this.w.hanalani.collide(x, z, r, y);   // Hanalani's buses, sign, pavilion, playgrounds
    if (hn && (!best || hn.depth > best.depth)) best = hn;
    const ct = this.w.cats && this.w.cats.collide(x, z, r, y);   // the cat sanctuary's fences, huts and the bus
    if (ct && (!best || ct.depth > best.depth)) best = ct;
    const uh = this.w.uh && this.w.uh.collide(x, z, r, y);   // UH's stands, outfield wall, light towers, the fountain, the sign
    if (uh && (!best || uh.depth > best.depth)) best = uh;
    if (tt && (!best || tt.depth > best.depth)) best = tt;
    const sk = this.w.skyline && this.w.skyline.collide(x, z, r, y);   // the Skyline's columns, station frames and stair towers
    if (sk && (!best || sk.depth > best.depth)) best = sk;
    const wf = this.w.windfarms && this.w.windfarms.collide(x, z, r, y);   // wind turbine towers and rotors
    if (wf && (!best || wf.depth > best.depth)) best = wf;
    return best;
  }
}
// a builder that works without the world, for the model viewer: ground(x, z) gives the height (water below 0), ground.road(x, z) the road edge distance
// the test bench has no world: it can lend the sets a Vegetation built from the same atlas
export const BENCH = { veg: null };
export function buildSiteStandalone(kit, place, ground) { const p = { name: 'Test place', role: '', seed: 7, x: 0, z: 0, kind: 'giver', also: [], kit, ...place }; p.anchors = [{ x: 0, z: 0, r: place.anchorR || 3 }]; const S = new Site(null, p, [], ground); (KITS[kit] || KITS.generic)(S); return S.finish(); }
