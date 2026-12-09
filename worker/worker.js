// Holoholo's multiplayer server: one Cloudflare Durable Object that passes presence around — where each player is,
// what they ride, their colour and nickname — between the players in the same room. Rooms are 6 km areas of the
// islands ("fr.<x>.<z>", open to everyone nearby) and parties ("co.<code>", 4 players at most, invite only). Nothing is
// stored: a player's state lives only while their connection does. No chat. Nicknames are checked here again
// (names.js), every presence is cut down to plain short fields, and each connection is held to 15 messages a second.
// Parties are invite only, and this server holds the door: the code is 8 characters (shared by an invite link), the
// first one in hosts, and everyone after waits outside until the host lets them in. While you wait you see only the
// host's nickname, and the host sees only yours: nobody's whereabouts either way. The host's presence lists who's in
// ("ok": the members' device keys) and who was turned away ("no"); when the host leaves, the next member in hosts.
// The game's files are served by the same Worker (wrangler.jsonc "assets"). Only /ws and the front page reach this
// code: the front page gets the site's own address added to its link-preview tags, so a shared link shows the picture
// whatever the address turns out to be.
import { DurableObject } from 'cloudflare:workers';
import { cleanName } from './names.js';

const MAX_SOCKETS = 400, MAX_ROOMS = 8, PARTY_MAX = 4, WAIT_MAX = 4, ROOM_MAX = 150, PRES_MAX = 700;
const ROOM_RE = /^(fr\.m?[0-9]{1,4}\.m?[0-9]{1,4}|co\.[a-z0-9]{8})$/, KEY_RE = /^[a-z0-9]{8}$/;
const keys = (v) => (typeof v === 'string' ? v.split(',').filter((k) => KEY_RE.test(k)) : []);
// across a party's door only names pass, nothing about where anyone is: the host as seen from outside, and someone
// waiting as the host sees them (with the device key the host lets in)
const pick = (d, ks) => { const o = {}; for (const k of ks) if (d[k] !== undefined) o[k] = d[k]; return o; };
const outside = (d) => pick(d, ['j', 'n', 'c', 'hs', 'no']), knock = (d) => pick(d, ['j', 'n', 'c', 'dk']);

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/ws') {
      if ((req.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') return new Response('expected a websocket', { status: 426 });
      if (!okOrigin(req.headers.get('Origin'), url)) return new Response('forbidden', { status: 403 });
      return env.RELAY.get(env.RELAY.idFromName('holoholo')).fetch(req);
    }
    const res = await env.ASSETS.fetch(req);
    if (url.pathname !== '/' && url.pathname !== '/index.html') return res;
    return withPreview(res, url.origin);
  },
};
// link previews (iMessage, WhatsApp, Discord…) need the picture's full address
function withPreview(res, site) {
  if (res.status !== 200 || !(res.headers.get('Content-Type') || '').includes('text/html')) return res;
  if (!/^https?:\/\/[a-z0-9.-]+(:[0-9]{1,5})?$/i.test(site)) return res;
  let has = false;
  const tags = `<meta property="og:url" content="${site}/"><meta property="og:image" content="${site}/thumb.png">` +
    '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' +
    '<meta name="twitter:card" content="summary_large_image">';
  return new HTMLRewriter()
    .on('meta[property="og:image"]', { element() { has = true; } })
    .on('head', { element(e) { e.onEndTag(end => { if (!has) end.before(tags, { html: true }); }); } })
    .transform(res);
}
// only the game's own pages (and a copy on this computer, for testing) may connect
function okOrigin(o, url) {
  try { const u = new URL(o); return u.host === url.host || u.hostname === 'localhost' || u.hostname === '127.0.0.1'; } catch (e) { return false; }
}
// presence: short lowercase keys, numbers, short strings, flags; the nickname checked
function clean(d) {
  const o = {};
  for (const k of Object.keys(d).slice(0, 24)) {
    if (!/^[a-z]{1,3}$/.test(k)) continue;
    const v = d[k];
    if (typeof v === 'number' && isFinite(v)) o[k] = Math.round(v * 100) / 100;
    else if (typeof v === 'string') o[k] = k === 'n' ? (cleanName(v) || 'Player') : v.slice(0, 40);
    else if (typeof v === 'boolean') o[k] = v;
  }
  return o;
}

export class Relay extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rooms = new Map();   // room → Map(id → socket state)
    this.socks = new Map();   // id → { ws, id, rooms, pres, tok, last }
    // back from hibernation: rebuild the rooms from what each connection carries
    this.parties = new Map();   // "co.…" → { host: socket id, adm: Set(device keys let in) }
    const socks = [];
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment(); if (!a || !a.id) continue;
      const s = { ws, id: a.id, rooms: new Set(a.rooms || []), pres: a.pres || {}, key: a.key || {}, jt: a.jt || {}, hosts: new Set(a.hosts || []), tok: 30, last: Date.now() };
      this.socks.set(s.id, s); socks.push(s);
    }
    // back in join order, and each party's host and members from the host's own presence
    socks.sort((x, y) => Math.min(...Object.values(x.jt), Infinity) - Math.min(...Object.values(y.jt), Infinity));
    for (const s of socks) for (const r of s.rooms) this.room(r).set(s.id, s);
    for (const s of socks) for (const r of s.hosts) if (s.rooms.has(r)) { const P = this.party(r); P.host = s.id; P.adm = new Set([s.key[r], ...keys((s.pres[r] || {}).ok)].filter(Boolean)); }
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  room(r) { let m = this.rooms.get(r); if (!m) { m = new Map(); this.rooms.set(r, m); } return m; }
  party(r) { let P = this.parties.get(r); if (!P) { P = { host: null, adm: new Set() }; this.parties.set(r, P); } return P; }
  inside(r, s) { const P = this.parties.get(r); return !!P && (P.host === s.id || (!!s.key[r] && P.adm.has(s.key[r]))); }
  save(s) { try { s.ws.serializeAttachment({ id: s.id, rooms: [...s.rooms], pres: s.pres, key: s.key, jt: s.jt, hosts: [...s.hosts] }); } catch (e) { /* over 2 KB: kept in memory only */ } }
  send(ws, m) { try { ws.send(m); } catch (e) { /* closing */ } }
  async fetch(req) {
    if (this.socks.size >= MAX_SOCKETS) return new Response('busy', { status: 503 });
    const pair = new WebSocketPair(), [client, server] = Object.values(pair), id = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    this.ctx.acceptWebSocket(server);
    const s = { ws: server, id, rooms: new Set(), pres: {}, key: {}, jt: {}, hosts: new Set(), tok: 30, last: Date.now() };
    this.socks.set(id, s); this.save(s);
    server.send(JSON.stringify({ t: 'hi', id }));
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, msg) {
    const a = ws.deserializeAttachment(), s = a && this.socks.get(a.id);
    if (!s) { try { ws.close(1011, 'unknown'); } catch (e) {} return; }
    const now = Date.now(); s.tok = Math.min(30, s.tok + (now - s.last) * 0.015); s.last = now;
    if (s.tok < 1) return; s.tok -= 1;
    if (typeof msg !== 'string' || msg.length > 2000) return;
    let m; try { m = JSON.parse(msg); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    const r = typeof m.r === 'string' ? m.r : '';
    if (m.t === 'join') {
      if (!ROOM_RE.test(r)) { this.send(ws, JSON.stringify({ t: 'err', r, code: 'invalid_argument' })); return; }
      const co = r.startsWith('co.'), R = this.room(r);
      if (co && !KEY_RE.test(m.k || '')) { this.send(ws, JSON.stringify({ t: 'err', r, code: 'invalid_argument' })); if (!R.size) this.rooms.delete(r); return; }
      if (!s.rooms.has(r)) {
        if (s.rooms.size >= MAX_ROOMS) { this.send(ws, JSON.stringify({ t: 'err', r, code: 'limit_reached' })); if (!R.size) this.rooms.delete(r); return; }
        if (co) {
          const P = this.party(r), back = R.size > 0 && P.adm.has(m.k);   // a member coming back (a reload) walks straight in
          const hp = P.host && R.get(P.host); if (hp && keys((hp.pres[r] || {}).no).includes(m.k)) { this.send(ws, JSON.stringify({ t: 'err', r, code: 'not_invited' })); return; }
          let inn = 0, out = 0; for (const o of R.values()) { if (this.inside(r, o)) inn++; else out++; }
          if (R.size && (back ? inn >= PARTY_MAX : (inn >= PARTY_MAX || out >= WAIT_MAX))) { this.send(ws, JSON.stringify({ t: 'full', r })); return; }
          if (!R.size) { P.host = s.id; P.adm = new Set([m.k]); s.hosts.add(r); }
          s.key[r] = m.k;
        } else if (R.size >= ROOM_MAX) { this.send(ws, JSON.stringify({ t: 'full', r })); if (!R.size) this.rooms.delete(r); return; }
        s.jt[r] = Date.now(); R.set(s.id, s); s.rooms.add(r); this.save(s);
      }
      this.send(ws, JSON.stringify({ t: 'room', r, list: this.listFor(r, s), j: r.startsWith('co.') ? s.jt[r] : undefined }));
    } else if (m.t === 'leave') {
      this.leave(s, r); this.save(s);
    } else if (m.t === 'p') {
      if (!s.rooms.has(r) || !m.d || typeof m.d !== 'object' || Array.isArray(m.d)) return;
      const d = clean(m.d);
      if (r.startsWith('co.')) return this.partyPresence(r, s, d);
      const out = JSON.stringify({ t: 'p', r, id: s.id, d });
      if (out.length > PRES_MAX + 60) return;
      s.pres[r] = d; this.save(s);
      for (const [id, o] of this.room(r)) if (id !== s.id) this.send(o.ws, out);
    }
  }
  // who's in the room, as this socket may see it: everyone (free roam, and party members); the host only, and only
  // their name, for someone still waiting to be let in; and the waiting, by name only, for the host
  listFor(r, s) {
    const R = this.rooms.get(r), list = []; if (!R) return list;
    const co = r.startsWith('co.'), P = co && this.parties.get(r), me = co && this.inside(r, s);
    for (const [id, o] of R) {
      if (id === s.id || !o.pres[r]) continue;
      if (!co) list.push({ id, d: o.pres[r] });
      else if (me && this.inside(r, o)) list.push({ id, d: o.pres[r] });
      else if (me && P.host === s.id) list.push({ id, d: knock(o.pres[r]) });   // someone at the door
      else if (!me && P.host === id) list.push({ id, d: outside(o.pres[r]) });   // the host, from outside
    }
    return list;
  }
  partyPresence(r, s, d) {
    // the host speaks for the door only once their game knows it hosts (hs): a member who has just inherited the party
    // and hasn't noticed yet would otherwise send an empty list and turn everyone out
    const P = this.party(r), R = this.room(r), host = P.host === s.id && d.hs === true;
    d.j = s.jt[r] || 0;   // the order you came in, by this server's clock: everyone agrees who hosts next
    d.dk = s.key[r];      // your device key, as you gave it at the door
    if (host) { d.hs = true; d.ok = keys(d.ok).filter((k) => k !== s.key[r]).slice(0, PARTY_MAX - 1).join(','); d.no = keys(d.no).slice(-4).join(','); }
    else { delete d.hs; delete d.ok; delete d.no; }
    const full = JSON.stringify({ t: 'p', r, id: s.id, d }); if (full.length > PRES_MAX + 60) return;
    s.pres[r] = d; this.save(s);
    if (host) {
      // the host's list is the door: who just came in, who was just sent out
      const adm = new Set([s.key[r], ...keys(d.ok)]), came = [], went = [];
      for (const o of R.values()) {
        if (o === s) continue;
        const was = P.adm.has(o.key[r]), now = adm.has(o.key[r]);
        if (!was && now) came.push(o); else if (was && !now) went.push(o);
      }
      P.adm = adm;
      for (const o of went) for (const q of R.values()) if (q !== o && q !== s && this.inside(r, q)) { this.send(q.ws, JSON.stringify({ t: 'bye', r, id: o.id })); this.send(o.ws, JSON.stringify({ t: 'bye', r, id: q.id })); }
      for (const o of R.values()) if (o !== s) this.send(o.ws, this.inside(r, o) ? full : JSON.stringify({ t: 'p', r, id: s.id, d: outside(d) }));
      for (const o of came) {   // in: they get the whole room (the host's list included, so they know), everyone gets them
        this.send(o.ws, JSON.stringify({ t: 'room', r, list: this.listFor(r, o), j: o.jt[r] }));
        if (o.pres[r]) { const them = JSON.stringify({ t: 'p', r, id: o.id, d: o.pres[r] }); for (const q of R.values()) if (q !== o && this.inside(r, q)) this.send(q.ws, them); }
      }
    } else if (this.inside(r, s)) {
      for (const o of R.values()) if (o !== s && this.inside(r, o)) this.send(o.ws, full);
    } else {
      const h = P.host && R.get(P.host); if (h) this.send(h.ws, JSON.stringify({ t: 'p', r, id: s.id, d: knock(d) }));   // knocking
    }
  }
  leave(s, r) {
    const R = this.rooms.get(r); if (!R || !R.has(s.id)) return;
    const co = r.startsWith('co.'), P = co && this.parties.get(r), wasIn = co && this.inside(r, s), wasHost = co && P && P.host === s.id;
    R.delete(s.id); s.rooms.delete(r); delete s.pres[r]; delete s.key[r]; delete s.jt[r]; s.hosts.delete(r);
    const out = JSON.stringify({ t: 'bye', r, id: s.id });
    if (!co) { for (const o of R.values()) this.send(o.ws, out); }
    else {
      for (const o of R.values()) if (wasIn ? (this.inside(r, o) || wasHost || P.host === o.id) : P.host === o.id) this.send(o.ws, out);
      if (wasHost) {
        // the next member in (by when they came) hosts; nobody left inside, and the people at the door go home
        let next = null; for (const o of R.values()) if (P.adm.has(o.key[r])) { next = o; break; }
        if (next) { P.host = next.id; next.hosts.add(r); this.save(next); }
        else { for (const o of [...R.values()]) { this.send(o.ws, JSON.stringify({ t: 'err', r, code: 'party_closed' })); R.delete(o.id); o.rooms.delete(r); delete o.pres[r]; delete o.key[r]; delete o.jt[r]; this.save(o); } }
      }
    }
    if (!R.size) { this.rooms.delete(r); if (co) this.parties.delete(r); }
  }
  gone(ws) {
    const a = ws.deserializeAttachment(), s = a && this.socks.get(a.id); if (!s) return;
    for (const r of [...s.rooms]) this.leave(s, r);
    this.socks.delete(s.id);
  }
  async webSocketClose(ws, code, reason) { this.gone(ws); try { ws.close(code, reason); } catch (e) {} }
  async webSocketError(ws) { this.gone(ws); }
}
