// Multiplayer: everyone playing Holoholo at the same moment. On the game's own website that's its multiplayer server
// (relay.js ↔ holoserver/worker.js); on claude.ai it would be the artifact's live room (the platform's `room`
// capability, for signed-in people the game is shared with). Presence only either way — each player shares where they
// are, what they ride and their nickname a few times a second, and nothing is stored. There is no chat.
// Free roam: the islands are cut into 6 km cells, each its own room. You send in the cell you're in and listen to it
// and the three around your corner of it, so a crowd elsewhere costs nothing here. The nearest 24 players are drawn as
// their vehicles with a name tag; everyone you can hear is a dot on the minimap and the map.
// Co-op: parties of up to 4 in a room of their own ("co.<code>"). The first one in hosts: when the host starts a
// mission, the others start it beside them, and everyone sees how the others did. Party members are on the maps at
// any distance, and the party keeps the host's time of day.
// Without a server to talk to, the game is single-player, unchanged.
// Modes (picked on the title screen, changed in Settings): "story" and "free" are solo — no connection at all, nobody
// sees you and you see nobody; "coop" is your party only (no strangers); "open" is free roam with everyone nearby, and
// a party too if you start one.
// Local testing: ?mpmock=1 (mock.js) makes every tab of this browser a player; ?relay=ws://localhost:8787/ws a local server.
import * as THREE from 'three';
import { makeBike, makeHeli, makeBoat } from '../vehicles/models.js';
import { disposeDeep } from '../core.js';
import { mockRoom } from './mock.js';
import { relayRoom } from './relay.js';
import { cleanName, autoName } from './names.js';

const CELL = 6000, PARTY_HZ = 2, MAX_GHOSTS = 24, GHOST_R = 3000, PARTY_MAX = 4, STALE = 8000;
const PALETTE = ['#ff4fa3', '#3dd6ff', '#ffd23d', '#7dff6a', '#ff8a3d', '#b48cff', '#ff5c5c', '#4de0b0'];
const CODE = 'abcdefghjkmnpqrstuvwxyz23456789';
const showCode = (c) => String(c || '').toUpperCase().replace(/^(.{4})(.{4})$/, '$1-$2');   // party codes read in two halves: K7MX-Q2RD
const KIND = { bike: 'b', heli: 'h', boat: 'w' };
const cellName = (cx, cz) => 'fr.' + (cx < 0 ? 'm' + -cx : cx) + '.' + (cz < 0 ? 'm' + -cz : cz);
const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const colour = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff');
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export class MP {
  constructor(g) {
    this.g = g; this.on = false; this.lobby = null; this.user = null; this.myId = null;
    this.avail = false; this.factory = null; this.mode = 'story'; this.invite = null; this.recent = null;   // (on: connected, in a multiplayer mode)
    this.cells = new Map();     // room name → { room, offs, want }
    this.own = null;            // the cell room we send in
    this.peers = new Map();     // peer label → what we know of them
    this.ghosts = new Map();    // peer label → the vehicle drawn for them
    this.names = new Map();     // user id → display name
    this.party = null;          // { code, room, j, host, iHost, inside, adm, no, members, waiting, … } (scanParty)
    this.group = new THREE.Group(); this.group.name = 'mp'; g.world.scene.add(this.group);
    this.sendT = 0; this.cellT = 0; this.partyT = 0; this.dirty = true; this.last = ''; this.hz = 5;
    const st = g.save.settings; this.nick = cleanName(st.nick) || st.autoNick || (st.autoNick = autoName());
    this.color = PALETTE[Math.floor(Math.random() * PALETTE.length)];
    this.start();
  }
  // whether there's anywhere to play with others; nothing connects until a multiplayer mode is picked (connect)
  async start() {
    let make = null;
    try {
      const q = new URLSearchParams(location.search), local = (u) => { try { const h = new URL(u).hostname; return h === 'localhost' || h === '127.0.0.1'; } catch (e) { return false; } };
      const relay = (q.get('relay') && local(q.get('relay')) ? q.get('relay') : null) || (typeof window.HOLO_RELAY === 'string' ? window.HOLO_RELAY : null);
      if (q.get('mpmock') === '1') make = () => mockRoom();
      else if (relay) make = () => relayRoom(relay);   // (the WebSocket opens only then)
      else if (window.claude && typeof window.claude.use === 'function') { const room = await window.claude.use('room'); if (room) { make = () => room; this.hz = 8; } }
    } catch (e) { make = null; }
    if (!make) return;   // single-player: nothing else in the game changes
    this.factory = make; this.avail = true;
    // a phone locked or the tab put away: stop showing where you were (others would see you frozen on the road)
    addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { if (this.own) this.own.presence({ x: null, y: null, z: null, r: null, k: null, s: null, c: null, n: null, m: null }).catch(() => {}); this.last = ''; }
      else this.sendT = 0;
    });
    // the title screen offers the multiplayer modes once this is known (and the menu gets its Friends tab)
    this.g.ui.mpReady && this.g.ui.mpReady(this);
    try { this.g.onMpAvail && this.g.onMpAvail(); } catch (e) { }
    try { this.user = this.hz === 8 && window.claude && typeof window.claude.use === 'function' ? await window.claude.use('user') : null; } catch (e) { this.user = null; }
    if (this.user) { try { const me = await this.user.me(); if (me) { this.myId = me.id || null; if (colour(me.color) !== '#ffffff') this.color = me.color; } } catch (e) { /* names are optional */ } }
    // an invite link (…?party=K7MXQ2RD): knock on that party's door (and take the code out of the address bar, so a
    // reload or a shared screenshot doesn't carry it on)
    let inv = null;
    try { const u = new URL(location.href), c = (u.searchParams.get('party') || '').toLowerCase().replace(/[^a-z0-9]/g, ''); if (u.searchParams.has('party')) { u.searchParams.delete('party'); history.replaceState(null, '', u.pathname + (u.search || '') + u.hash); } if (c.length === 8) inv = c; } catch (e) { inv = null; }
    // (the title screen picks Co-op party with the code filled in; the knock waits for the game to be under way:
    // knocking from the title screen, mid-load, timed out on slow phones)
    this.invite = inv;
    // the party you were in before a reload (a new version of the game reloads everyone): the title offers it again
    const P = this.g.save.mpParty; this.recent = P && P.code && Date.now() - (P.at || 0) < 30 * 60e3 ? P.code : null;
    this.lastMode = this.g.save.settings.mode || 'story';   // (Ride with others goes back into that party only if that's how you were playing)
    try { this.g.onMpAvail && this.g.onMpAvail(); } catch (e) { }
  }
  connect() {
    if (!this.avail) return false;
    if (!this.lobby) { try { this.lobby = this.factory(); } catch (e) { this.lobby = null; } }
    this.on = !!this.lobby; return this.on;
  }
  // a mode picked (party: { code, mine } to start or knock on once under way)
  setMode(m, party) {
    const multi = m === 'coop' || m === 'open';
    this.mode = multi && !this.avail ? 'story' : m;
    if (multi && !this.connect()) this.mode = 'story';
    if (this.mode !== 'open') this.leaveCells();
    if (this.mode === 'story' || this.mode === 'free') {
      this.pending = null;
      if (this.party) this.leaveParty(true);
      this.on = false; this.peers.clear(); this.render(0);   // (the ghosts go out of sight, then away)
    }
    if (this.on && party && party.code) this.pending = { code: party.code, silent: !!party.silent, mine: !!party.mine };
    this.partyT = 0; this.sendT = 0;
    this.g.ui.mpRefresh && this.g.ui.mpRefresh();
    return this.mode;
  }
  // out of the free-roam rooms (solo, or co-op: strangers stop seeing you and you them)
  leaveCells() {
    for (const c of this.cells.values()) { for (const f of c.offs) f(); if (c.room) c.room.leave().catch(() => {}); }
    this.cells.clear(); this.own = null; this.ownName = null; this.last = '';
    const party = new Set((this.party && this.party.members || []).map((q) => q.peer));
    for (const id of [...this.peers.keys()]) if (!party.has(id)) this.peers.delete(id);
  }
  // ---------------- free roam ----------------
  // the cell you're in and the three nearest your corner of it: anyone within ~3 km is in one of them
  pickCells(x, z) {
    const fx = x / CELL, fz = z / CELL, cx = Math.floor(fx), cz = Math.floor(fz), dx = fx - cx < 0.5 ? -1 : 1, dz = fz - cz < 0.5 ? -1 : 1;
    const want = [cellName(cx, cz), cellName(cx + dx, cz), cellName(cx, cz + dz), cellName(cx + dx, cz + dz)], t = performance.now();
    for (const n of want) {
      let c = this.cells.get(n);
      if (!c) { c = { room: null, offs: [], want: t, joining: true }; this.cells.set(n, c); this.joinCell(n, c); }
      c.want = t;
    }
    // rooms we've been out of for a while: leave (a little slack so a border crossing doesn't thrash)
    for (const [n, c] of this.cells) if (t - c.want > 12000 && c.room) { for (const f of c.offs) f(); c.room.leave().catch(() => {}); this.cells.delete(n); this.dirty = true; }
    this.ownName = want[0];
    const own = this.cells.get(want[0]);
    if (own && own.room && this.own !== own.room) {
      if (this.own) this.own.presence({ x: null, y: null, z: null, r: null, k: null, s: null, c: null, n: null, m: null }).catch(() => {});   // not here any more
      this.own = own.room; this.last = ''; this.sendT = 0;
    }
  }
  async joinCell(n, c) {
    try {
      const room = await this.lobby.join(n);
      if (!this.cells.has(n)) { room.leave().catch(() => {}); return; }
      c.room = room; c.joining = false;
      if (n === this.ownName && this.own !== room) { if (this.own) this.own.presence({ x: null, y: null, z: null, r: null, k: null, s: null, c: null, n: null, m: null }).catch(() => {}); this.own = room; this.last = ''; this.sendT = 0; }
      c.offs.push(room.onPeers(() => { this.dirty = true; }, () => { this.cells.delete(n); this.dirty = true; }));
    } catch (e) { this.cells.delete(n); }   // full, or rooms not offered here: try again on the next pass
  }
  // what everyone else should see of you
  state() {
    const v = this.g.player, M = this.g.missions;
    return { x: r1(v.pos.x), y: r1(v.pos.y), z: r1(v.pos.z), r: r2(v.yaw), k: KIND[v.kind] || 'b', s: r1(Math.max(0, v.kmh() / 3.6)), c: this.color, n: this.nick, m: M.active ? M.active.id : '' };
  }
  // ---------------- co-op parties (invite only) ----------------
  // A party is a room only an invite gets you to (an 8-character code, sent as a link), and even then the host lets
  // each person in: until then you wait at the door, seeing the host's nickname and nothing else (and they yours).
  // The host's presence carries the door: "ok", the device keys of the members let in, and "no", the keys turned away.
  // On the game's own website the server (holoserver/worker.js) keeps the same door, so nobody listens in from outside;
  // on a platform room (only people the game is shared with) the game keeps to it by itself.
  newCode() { let s = ''; for (let i = 0; i < 8; i++) s += CODE[Math.floor(Math.random() * CODE.length)]; return s; }
  key() {
    let k = this.g.save.mpKey;
    if (typeof k !== 'string' || !/^[a-z0-9]{8}$/.test(k)) { k = ''; for (let i = 0; i < 8; i++) k += 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]; this.g.save.mpKey = k; this.g.persist(); }
    return k;
  }
  inviteLink(code) { return location.origin + location.pathname + '?party=' + showCode(code).replace('-', ''); }
  async joinParty(code, silent = false, mine = false) {
    code = String(code || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
    if (!this.on || code.length !== 8) return false;
    if (this.party) await this.leaveParty(true);
    let room;
    try { room = await this.lobby.join('co.' + code, { k: this.key() }); }
    catch (e) { console.warn('party join failed', e && (e.code || e.message || e)); if (!silent) this.g.ui.toast(e && e.code === 'limit_reached' ? 'That party’s full — 4 players max' : e && e.code === 'not_invited' ? 'That party’s host said no' : 'Couldn’t reach that party — check the code'); return false; }
    const j = Date.now();
    const P = this.party = { code, room, j, mine, adm: new Set(mine ? [this.key()] : []), no: new Set(), letIn: new Set(), asked: new Set(), host: null, iHost: false, inside: false, everIn: false, members: [], waiting: [], ms: 0, seen: new Map(), offs: [], t0: performance.now(), told: 0 };
    P.offs.push(room.onPeers(() => { this.partyDirty = true; }, (e) => { if (this.party === P) this.dropParty(e && e.code === 'party_closed' ? 'The party ended — the host left' : 'Lost the party'); }));
    room.presence({ j, ...this.partyState() }).catch(() => {});
    this.g.save.mpParty = { code, at: Date.now() }; this.g.persist();
    if (!silent) this.g.ui.toast(mine ? 'Party started — send the invite from MENU › Friends' : 'Knocking… the host has to let you in');
    this.partyDirty = true; this.g.ui.mpRefresh && this.g.ui.mpRefresh();
    return true;
  }
  async leaveParty(quiet = false) {
    const P = this.party; if (!P) return;
    this.party = null; for (const f of P.offs) f(); P.room.leave().catch(() => {});
    delete this.g.save.mpParty; this.g.persist();
    this.g.ui.knock && this.g.ui.knock(null);
    if (!quiet) this.g.ui.toast('Left the party');
    this.g.ui.mpRefresh && this.g.ui.mpRefresh();
  }
  dropParty(msg) { this.leaveParty(true); if (msg) this.g.ui.toast(msg); }
  partyState() {
    const v = this.g.player, M = this.g.missions, me = this.mission || {}, P = this.party, s = { dk: this.key(), c: this.color, n: this.nick };
    // waiting at the door: only your name goes out (the website's server strips the rest too)
    if (P && !P.inside && !P.iHost) return { ...s, x: null, y: null, z: null, r: null, s: null, k: null, h: null, m: null, ms: null, ph: null, t: null, md: null, inm: null, hs: null, ok: null, no: null };
    Object.assign(s, { x: r1(v.pos.x), y: r1(v.pos.y), z: r1(v.pos.z), r: r2(v.yaw), s: r1(Math.max(0, v.kmh() / 3.6)), k: KIND[v.kind] || 'b', h: r2(this.g.world.sky.hour), m: me.id || '', ms: me.ms || 0, ph: me.ph || '', t: me.t || 0, md: me.md || '', inm: M.active ? 1 : 0 });
    if (P && P.iHost) {
      // the door: members here now first, then the ones just let in, then any who dropped out (a reload brings them
      // straight back) — three at most besides the host
      const here = P.members.filter((q) => !q.me).map((q) => q.dk), gone = [...P.adm].filter((k) => k !== s.dk && !here.includes(k));
      const ok = [...new Set([...here, ...P.letIn, ...gone])].filter((k) => /^[a-z0-9]{8}$/.test(k) && !P.no.has(k)).slice(0, PARTY_MAX - 1);
      Object.assign(s, { hs: true, ok: ok.join(','), no: [...P.no].slice(-4).join(',') });
    } else Object.assign(s, { hs: null, ok: null, no: null });
    return s;
  }
  // who's who in the party, from what the room shows: the host, the members let in, and (for the host) who's knocking
  scanParty() {
    const P = this.party; if (!P) return;
    const myKey = this.key(), all = [];
    for (const p of P.room.peers()) {
      if (p.kind !== 'viewer') continue;
      const s = p.presence || {}, me = p.isMe && p.sameTab;
      all.push({ peer: p.peer, by: p.by, me, other: p.isMe && !p.sameTab, j: num(s.j, me ? P.j : Infinity), dk: me ? myKey : str(s.dk, 8), hs: s.hs === true, ok: str(s.ok, 40), no: str(s.no, 40), full: typeof s.x === 'number', x: num(s.x), z: num(s.z), k: str(s.k, 1), c: colour(s.c), n: cleanName(s.n), h: num(s.h, -1), m: str(s.m, 40), ms: num(s.ms), ph: str(s.ph, 8), t: num(s.t), md: str(s.md, 8), inm: num(s.inm) });
    }
    all.sort((a, b) => a.j - b.j || (a.peer < b.peer ? -1 : 1));
    // the host: whoever says so; else the next member in (by the last host's list), else — a new party — the first in
    let host = all.find((q) => q.hs) || all.find((q) => q.dk && P.adm.has(q.dk)) || (all.length === 1 && all[0].me && (P.mine || performance.now() - P.t0 > 2500) ? all[0] : null);   // (alone in the room: yours)
    if (host && host.hs && host.dk && (host.full || host.me)) { P.adm = new Set([host.dk, ...host.ok.split(',').filter(Boolean)]); }
    if (host && host.hs && !host.me) P.no = new Set(host.no.split(',').filter(Boolean));
    const wasIn = P.inside;
    P.host = host || null; P.iHost = !!(host && host.me);
    P.inside = P.iHost || P.adm.has(myKey);
    if (P.inside) P.everIn = true;
    P.members = P.inside ? all.filter((q) => q === host || (q.dk && P.adm.has(q.dk))).slice(0, PARTY_MAX) : [];
    if (P.members[0] !== host && host && P.inside) { P.members = [host, ...P.members.filter((q) => q !== host)].slice(0, PARTY_MAX); }
    P.waiting = P.iHost ? all.filter((q) => !q.me && q !== host && q.dk && !P.adm.has(q.dk) && !P.no.has(q.dk)) : [];
    for (const k of [...P.letIn]) if (P.members.some((q) => q.dk === k)) P.letIn.delete(k);
    // turned away at the door, or taken out of the party
    if (!P.iHost && P.no.has(myKey)) { this.dropParty(wasIn ? 'You were taken out of the party' : `${host ? this.nameOf(host) : 'The host'} can’t let you in right now`); return; }
    if (wasIn && !P.inside && host && host.hs && host.full) { this.dropParty('You were taken out of the party'); return; }
    if (!wasIn && P.inside && !P.iHost) { this.g.ui.toast(`You’re in ${host ? this.nameOf(host) + '’s' : 'the'} party`); this.partyT = 0; }
    if (wasIn !== P.inside || P.iHost !== !!P.wasHost) { P.wasHost = P.iHost; this.partyT = 0; this.g.ui.mpRefresh && this.g.ui.mpRefresh(); }
  }
  // the host's door
  letIn(dk) {
    const P = this.party; if (!P || !P.iHost) return;
    if (P.members.length + P.letIn.size >= PARTY_MAX) { this.g.ui.toast('The party’s full — 4 players max'); return; }
    P.no.delete(dk); P.letIn.add(dk); this.partyT = 0; this.partyDirty = true;
  }
  turnAway(dk) {
    const P = this.party; if (!P || !P.iHost) return;
    P.letIn.delete(dk); P.adm.delete(dk); P.no.delete(dk); P.no.add(dk); while (P.no.size > 4) P.no.delete(P.no.values().next().value);
    this.partyT = 0; this.partyDirty = true;
  }
  partyMembers() { return this.party ? this.party.members : []; }
  isHost() { return !!(this.party && this.party.iHost); }
  // the game tells us about its missions (missions.js)
  missionStart(m) { this.mission = { id: m.id, ms: Date.now(), ph: 'go', t: 0, md: '' }; this.partyT = 0; }
  missionEnd(m, ok, t, medal) {
    if (!this.mission || this.mission.id !== m.id) return;
    this.mission.ph = ok ? 'won' : 'lost'; this.mission.t = Math.round(num(t) * 10) / 10; this.mission.md = medal || ''; this.partyT = 0;
  }
  updateParty(dt) {
    const P = this.party; if (!P) return;
    const now = performance.now();
    if (this.partyDirty) { this.partyDirty = false; this.scanParty(); if (this.party !== P) return; this.g.ui.mpRefresh && this.g.ui.mpRefresh(); }
    if (now >= this.partyT) { this.partyT = now + 1000 / (this.mode === 'coop' && P.inside ? this.hz : PARTY_HZ); P.room.presence(this.partyState()).catch(() => {}); }   // (in co-op the party room is how you see each other: as often as the open rooms)
    // at the door too long: nobody answered
    if (!P.inside && !P.iHost && now - P.t0 > 90e3) { this.dropParty('No answer from the host — try the invite again later'); return; }
    // someone knocking: ask the host, once each
    if (P.iHost) for (const q of P.waiting) if (!P.asked.has(q.dk)) { P.asked.add(q.dk); this.g.ui.knock && this.g.ui.knock(q); this.g.audio.click && this.g.audio.click(); }
    if (!P.inside) return;
    const L = P.members, host = P.host;
    if (!host) return;
    // others finishing: say so once
    for (const q of L) {
      if (q.me || !q.m || (q.ph !== 'won' && q.ph !== 'lost')) continue;
      const key = q.peer + q.ms; if (P.seen.has(key)) continue; P.seen.set(key, 1);
      const M = this.g.missions.byId.get(q.m), name = this.nameOf(q);
      if (M) this.g.ui.toast(q.ph === 'won' ? `${name} finished ${M.title} in ${fmt(q.t)}${q.md ? ' · ' + q.md : ''}` : `${name} didn’t make it on ${M.title}`);
    }
    if (host.me || !host.full) return;
    // the host's time of day
    if (host.h >= 0) { const sky = this.g.world.sky, d = ((host.h - sky.hour + 36) % 24) - 12; if (Math.abs(d) > 0.4) sky.hour = host.h; }
    // the host started a mission: start it too, beside them
    if (host.m && host.ph === 'go' && host.ms > P.ms && Date.now() - host.ms < 120e3) {
      const M = this.g.missions, m = M.byId.get(host.m);
      if (!m) { P.ms = host.ms; return; }
      if (M.active && M.active.id === m.id) { P.ms = host.ms; return; }
      if (M.active || this.g.menu > 0) { if (!P.told || P.told !== host.ms) { P.told = host.ms; this.g.ui.toast(`${this.nameOf(host)} started ${m.title} — finish yours to join`); } return; }
      P.ms = host.ms;
      const i = Math.max(1, L.findIndex((q) => q.me)), veh = m.legs ? m.legs[0].veh : m.vehicle, [ox, oz] = this.besideHost(host, veh, i);
      this.g.fade(async () => {
        await this.g.ensureRegion(ox, oz);
        M.placeFor(veh, ox, oz, null, true);
        M.start(m);
      }, `Joining ${this.nameOf(host)}: ${m.title}`);
    }
  }
  // where a member starts a mission the host started: a few lengths off to one side (bikes and boats), or on open
  // ground away from the host's helicopter — each member their own spot, so nobody starts inside anyone else
  besideHost(host, veh, i) {
    const g = this.g, others = this.partyMembers().filter((q) => !q.me && q !== host).map((q) => [q.x, q.z]);
    const near = veh === 'heli' ? 16 : veh === 'boat' ? 10 : 5, clear = (x, z) => Math.hypot(x - host.x, z - host.z) >= near && others.every(([ox, oz]) => Math.hypot(x - ox, z - oz) >= near * 0.8);
    for (const r of veh === 'heli' ? [26, 40, 60, 90] : veh === 'boat' ? [18, 30, 50] : [9, 16, 28]) {
      for (let k = 0; k < 9; k++) {
        const a = i * 2.1 + 0.6 + k * 0.7, x = host.x + Math.sin(a) * r, z = host.z + Math.cos(a) * r;
        const p = veh === 'heli' ? g.findFlat(x, z, 24) : veh === 'boat' ? g.findWaterNear(x, z, 200) : (() => { const q = g.findRoad(x, z, 12); return q ? [q.x, q.z] : null; })();
        if (p && clear(p[0], p[1])) return p;
      }
    }
    const a = i * 2.1 + 0.6, r = veh === 'heli' ? 26 : veh === 'boat' ? 18 : 9;
    return [host.x + Math.sin(a) * r, host.z + Math.cos(a) * r];
  }
  // ---------------- people and names ----------------
  nameOf(q) {
    if (q.other) return 'You (other device)';
    if (q.me) return 'You';
    if (q.n) return q.n;
    if (q.by && this.user) {
      const n = this.names.get(q.by);
      if (n === undefined) { this.names.set(q.by, ''); this.user.profiles([q.by]).then((ps) => { const p = ps && ps[q.by]; this.names.set(q.by, (p && p.name) || ''); for (const G of this.ghosts.values()) if (G.by === q.by) G.tagFor = null; this.g.ui.mpRefresh && this.g.ui.mpRefresh(); }).catch(() => {}); }
      if (n) return n;
    }
    return 'Player ' + String(q.peer || '').slice(0, 3).toUpperCase();
  }
  // everyone we can hear in the cell rooms, freshest presence per player
  collect() {
    const seen = new Map(), t = performance.now(), P = this.party;
    const rooms = [...this.cells.values()].map((c) => c.room);
    // the party room: members let in, with a full position (y), drawn like everyone else (in co-op, the only ones)
    const mem = P && P.inside ? new Set(P.members.filter((q) => !q.me).map((q) => q.peer)) : null;
    if (mem && mem.size) rooms.push(P.room);
    for (const room of rooms) {
      if (!room) continue;
      const party = room === (P && P.room);
      for (const p of room.peers()) {
        if (party && (!mem.has(p.peer) || !p.presence || typeof p.presence.y !== 'number')) continue;
        if (p.kind !== 'viewer' || (p.isMe && p.sameTab)) continue;
        const s = p.presence; if (!s || typeof s.x !== 'number') continue;
        const o = seen.get(p.peer); if (o && o.updatedAt >= p.updatedAt) continue;
        seen.set(p.peer, p);
      }
    }
    for (const [id, p] of seen) {
      let q = this.peers.get(id);
      if (!q) { q = { peer: id, by: p.by, other: p.isMe && !p.sameTab, pres: null }; this.peers.set(id, q); }
      if (q.pres !== p.presence) {
        const s = p.presence, nx = num(s.x), ny = num(s.y), nz = num(s.z);
        if (q.pres && q.at) { const dts = (t - q.at) / 1000; if (dts > 0.03 && dts < 1.5) { q.vx = (nx - q.x) / dts; q.vy = (ny - q.y) / dts; q.vz = (nz - q.z) / dts; } }
        else { q.vx = Math.sin(num(s.r)) * num(s.s); q.vy = 0; q.vz = Math.cos(num(s.r)) * num(s.s); }
        Object.assign(q, { pres: s, at: t, x: nx, y: ny, z: nz, r: num(s.r), k: str(s.k, 1) || 'b', s: num(s.s), c: colour(s.c), m: str(s.m, 40), n: cleanName(s.n) });
      }
      q.live = t;
    }
    for (const [id, q] of this.peers) if (!seen.has(id) && t - (q.live || 0) > STALE) this.peers.delete(id);
  }
  // ---------------- drawing ----------------
  tag(G, name, c) {
    if (G.tag) { G.root.remove(G.tag); G.tag.material.map.dispose(); G.tag.material.dispose(); }
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const x = cv.getContext('2d');
    x.font = '900 30px "M PLUS Rounded 1c", Nunito, system-ui, sans-serif'; const w = Math.min(244, x.measureText(name).width + 34);
    x.fillStyle = 'rgba(6,30,44,.82)'; x.beginPath(); if (x.roundRect) x.roundRect((256 - w) / 2, 8, w, 48, 24); else x.rect((256 - w) / 2, 8, w, 48); x.fill();
    x.fillStyle = c; x.beginPath(); x.arc((256 - w) / 2 + 20, 32, 8, 0, 7); x.fill();
    x.fillStyle = '#fff8ec'; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(name, (256 - w) / 2 + 34, 33, w - 40);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    G.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, sizeAttenuation: false })); G.tag.renderOrder = 5; G.tag.scale.set(0.16, 0.04, 1); G.root.add(G.tag); G.tagFor = name;
  }
  ghost(q) {
    let G = this.ghosts.get(q.peer);
    if (!G) { G = { root: new THREE.Group(), k: null, c: null, model: null, tag: null, tagFor: null, by: q.by, used: 0 }; G.root.name = 'mp-ghost'; this.group.add(G.root); this.ghosts.set(q.peer, G); G.root.position.set(q.x, q.y, q.z); G.root.rotation.y = q.r; }
    if (G.k !== q.k || G.c !== q.c) {
      if (G.model) { G.root.remove(G.model); disposeDeep(G.model); }
      G.model = q.k === 'h' ? makeHeli(q.c, '#f4f1de') : q.k === 'w' ? makeBoat(q.c, '#f4f4f0', { captain: true, shirt: q.c }) : makeBike(q.c, q.c);
      G.model.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      G.root.add(G.model); G.k = q.k; G.c = q.c;
    }
    const name = this.nameOf(q); if (G.tagFor !== name) this.tag(G, name, q.c);
    return G;
  }
  render(dt) {
    const v = this.g.player, t = performance.now(), cam = this.g.world.camera.position, party = new Set((this.party && this.party.members || []).map((q) => q.peer));
    const list = [];
    for (const q of this.peers.values()) { q.d = Math.hypot(q.x - v.pos.x, q.z - v.pos.z); if (q.d < GHOST_R || party.has(q.peer)) list.push(q); }
    list.sort((a, b) => (party.has(b.peer) - party.has(a.peer)) || a.d - b.d);
    const keep = new Set();
    for (const q of list.slice(0, MAX_GHOSTS)) {
      if (q.d > GHOST_R) continue;
      const G = this.ghost(q); keep.add(q.peer); G.used = t;
      // where they are now: their last report, carried forward along how they were moving (up to half a second)
      const a = Math.min(0.5, (t - q.at) / 1000), tx = q.x + (q.vx || 0) * a, ty = q.y + (q.vy || 0) * a, tz = q.z + (q.vz || 0) * a, P = G.root.position;
      if (P.distanceTo(new THREE.Vector3(tx, ty, tz)) > 150) P.set(tx, ty, tz);
      else { const f = 1 - Math.exp(-dt * 10); P.x += (tx - P.x) * f; P.y += (ty - P.y) * f; P.z += (tz - P.z) * f; }
      let dr = q.r - G.root.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); G.root.rotation.y += dr * (1 - Math.exp(-dt * 10));
      const u = G.model.userData;
      if (u.rotor) { const fly = q.s > 0.5 || q.y - Math.max(0, this.g.world.heights.h(P.x, P.z)) > 1.5; u.rotor.rotation.y += dt * (fly ? 38 : 6); if (u.disc) u.disc.visible = fly; }
      if (u.wheels) for (const w of u.wheels) w.rotation.x += dt * q.s / 0.33;
      if (G.tag) G.tag.visible = this.g.save.settings.mpNames !== false;
      if (G.tag && G.tag.visible) { G.tag.position.set(0, q.k === 'h' ? 5.2 : q.k === 'w' ? 4.0 : 2.9, 0); G.tag.visible = cam.distanceTo(P) < 1400; }
      G.root.visible = true;
    }
    for (const [id, G] of this.ghosts) {
      if (keep.has(id)) continue;
      G.root.visible = false;
      if (t - G.used > 10000) { this.group.remove(G.root); disposeDeep(G.root); if (G.tag) G.tag.material.map.dispose(); this.ghosts.delete(id); }
    }
  }
  // the minimap (ui.minimap): everyone near as a dot in their colour, party members ringed and pinned to the rim
  drawMini(ctx, tx, dot, S, range) {
    if (!this.on) return;
    const v = this.g.player, party = this.party ? this.party.members : [];
    for (const q of this.peers.values()) {
      if (Math.abs(q.x - v.pos.x) > range * 1.05 || Math.abs(q.z - v.pos.z) > range * 1.05 || party.some((p) => p.peer === q.peer)) continue;
      const [a, b] = tx(q.x, q.z); ctx.beginPath(); ctx.arc(a, b, 3.6, 0, 7); ctx.fillStyle = q.c; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#05202e'; ctx.stroke();
    }
    for (const p of party) if (!p.me) { const q = this.peers.get(p.peer); dot(q ? q.x : p.x, q ? q.z : p.z, p.c, 5, true); }
    const n = this.peers.size; if (!n || this.mode !== 'open') return;   // (co-op: only your party, shown on the rim)
    ctx.font = '900 11px "M PLUS Rounded 1c", Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const label = `${n} online`; const w = ctx.measureText(label).width + 12;
    ctx.fillStyle = 'rgba(6,30,44,.8)'; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(S / 2 - w / 2, S - 26, w, 16, 8); else ctx.rect(S / 2 - w / 2, S - 26, w, 16); ctx.fill(); ctx.fillStyle = '#bff5c9'; ctx.fillText(label, S / 2, S - 18);
  }
  // the big map (ui.map): everyone you can hear; party members bigger, with their names
  drawMap(ctx, toScreen, W, H) {
    if (!this.on) return;
    const party = this.party ? this.party.members : [], pset = new Set(party.map((p) => p.peer));
    for (const q of this.peers.values()) {
      if (pset.has(q.peer)) continue;
      const [x, y] = toScreen(q.x, q.z); if (x < -10 || y < -10 || x > W + 10 || y > H + 10) continue;
      ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fillStyle = q.c; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    }
    ctx.font = '900 13px "M PLUS Rounded 1c", Nunito, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (const p of party) {
      if (p.me) continue;
      const q = this.peers.get(p.peer), [x, y] = toScreen(q ? q.x : p.x, q ? q.z : p.z);
      ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fillStyle = p.c; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
      if (this.g.save.settings.mpNames === false) continue;
      const n = this.nameOf(p); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(5,25,40,.85)'; ctx.strokeText(n, x + 12, y); ctx.fillStyle = '#fff8ec'; ctx.fillText(n, x + 12, y);
    }
  }
  setNick(raw) {
    const n = cleanName(raw); if (!n) return false;
    this.nick = n; this.g.save.settings.nick = n; this.g.persist(); this.last = ''; this.partyT = 0; return true;
  }
  // ---------------- every frame ----------------
  update(dt) {
    if (!this.on || this.g.titleOn) return;
    const v = this.g.player; if (!v) return;
    if (this.pending && this.g.menu <= 0) { const q = this.pending; this.pending = null; this.joinParty(q.code, q.silent, q.mine); }
    const now = performance.now();
    if (now >= this.cellT && this.mode === 'open') { this.cellT = now + 1500; this.pickCells(v.pos.x, v.pos.z); }
    if (now >= this.sendT && this.own) {
      this.sendT = now + 1000 / this.hz;
      const s = this.state(), key = JSON.stringify(s);
      if (key !== this.last) { this.last = key; this.own.presence(s).catch(() => {}); }
    }
    this.collect();
    this.updateParty(dt);
    this.render(dt);
    if (now >= (this.uiT || 0)) { this.uiT = now + 2000; const c = document.getElementById('mpCount'); if (c) c.textContent = this.peers.size ? this.peers.size + ' online nearby' : 'nobody nearby yet'; }
  }
}
