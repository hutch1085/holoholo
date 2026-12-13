// Holoholo's multiplayer server: one Cloudflare Durable Object that passes presence around — where each player is,
// what they ride, their colour and nickname — between the players in the same room. Rooms are 6 km areas of the
// islands ("fr.<x>.<z>", open to everyone nearby) and parties ("co.<code>", 4 players at most, invite only). Nothing is
// stored: a player's state lives only while their connection does. No chat. Nicknames are checked here again
// (names.js), every presence is cut down to plain short fields, and each connection is held to 15 messages a second.
// Parties are invite only, and this server holds the door: the code is 8 characters (shared by an invite link), the
// first one in hosts, and everyone after waits outside until the host lets them in. While you wait you see only the
// host's nickname, and the host sees only yours: nobody's whereabouts either way. The host's presence lists who's in
// ("ok": the members' device keys) and who was turned away ("no"); when the host leaves, the next member in hosts.
// The game's files are served by the same Worker (wrangler.jsonc "assets"). Only /ws, the front page, the visitor
// counts (/__hit, /stats/…) and missing files reach this code: the front page gets the site's own address added to
// its link-preview tags, so a shared link shows the picture whatever the address turns out to be.
// Visitor counts (the Stats object below): the game sends a tiny note when the page opens, when it has loaded (with how
// many seconds that took) and at each Play, and when someone leaves before it has loaded (after how many seconds). No cookies and no ID: a browser counts once a day by a code made from its address and browser with that
// day's secret, and the codes and the secret are thrown away when the day turns (midnight, Hawaiʻi time). Only daily
// totals are kept. The page of totals is at /stats/<STATS_KEY>, a key set in wrangler.jsonc on the computer that
// deploys (not in the published code); without one there is no page.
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
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === '/__hit') return hit(req, env, ctx, url);
    if (url.pathname.startsWith('/stats/')) return stats(env, url);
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
// a visitor note from the game: from this site's own pages, from a browser (not a link-preview fetcher, crawler or
// script), a few bytes of JSON. Counted after the reply goes out; the reply is always the same empty one
const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|telegram|discord|slack|skype|vkshare|curl|wget|python|java\/|go-http|okhttp|headless|lighthouse|pingdom|uptime|monitor|phantom/i;
async function hit(req, env, ctx, url) {
  const done = new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  if (req.method !== 'POST' || !env.STATS) return done;
  const ua = req.headers.get('User-Agent') || '';
  if (!ua || BOT_RE.test(ua) || !okOrigin(req.headers.get('Origin') || req.headers.get('Referer'), url)) return done;
  let d = null;
  try { const t = await req.text(); if (t.length <= 200) d = JSON.parse(t); } catch (e) { d = null; }
  if (!d || typeof d !== 'object' || !['open', 'ready', 'play', 'quit'].includes(d.e)) return done;
  const sec = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v), 3600) : -1);   // (whole seconds, or −1: none)
  const note = { e: d.e, u: d.u === 1 ? 1 : 0, n: d.n === 1 ? 1 : 0, m: typeof d.m === 'string' ? d.m.slice(0, 8) : '', mob: /Mobi|Android|iPhone|iPad|iPod/i.test(ua) ? 1 : 0,
    s: sec(d.s), dl: sec(d.dl), bk: d.bk === 1 ? 1 : 0, p: d.p === 1 ? 1 : 0, pm: sec(d.pm), pt: sec(d.pt), ph: sec(d.ph) };   // (pm, pt, ph: tenths of a second, v86)
  ctx.waitUntil(env.STATS.get(env.STATS.idFromName('holoholo')).hit(note, req.headers.get('CF-Connecting-IP') || '', ua).catch(() => {}));
  return done;
}
// the totals page: only with the right key (compared in full, whatever the length), never cached, never indexed
async function stats(env, url) {
  const nf = new Response('Not found', { status: 404 });
  if (!env.STATS || typeof env.STATS_KEY !== 'string' || env.STATS_KEY.length < 12) return nf;
  const want = new TextEncoder().encode(env.STATS_KEY), json = url.pathname.endsWith('.json');
  const got = new TextEncoder().encode(url.pathname.slice(7).replace(/\.json$/, ''));
  let diff = got.length ^ want.length;
  for (let i = 0; i < want.length; i++) diff |= want[i] ^ (got[i] || 0);
  if (diff) return nf;
  const r = await env.STATS.get(env.STATS.idFromName('holoholo')).report();
  const h = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
  if (json) return new Response(JSON.stringify(r), { headers: { ...h, 'Content-Type': 'application/json' } });
  return new Response(statsPage(r), { headers: { ...h, 'Content-Type': 'text/html; charset=utf-8' } });
}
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

// ---- visitor counts ----
// One object for the whole site. Tables: meta (today's date and secret), seen (today's codes, each with what that
// browser did today: 1 opened, 2 loaded, 4 played, 8 first visit, 16 brand new; and how many notes it sent), days
// (the totals, one row a day). A browser sends at most 40 notes a day that count.
const MODES = { story: 'm_story', free: 'm_free', coop: 'm_coop', open: 'm_open' };
// Load times (v83) are counted in ranges of seconds, one column per range: <what><device><range>. What: r = until Play
// lit up, d = until the last file the start needed had arrived, w = the unpacking and warm-up after that (r − d), q = left
// before Play (the page closed or put away) after that long. Device: p = phone or tablet, c = computer. Plus how many
// left while still downloading (q_dl) or while unpacking and warming up (q_wu), and how many came back and finished (backs).
const EDGES = [5, 10, 15, 20, 30, 45, 60, 90], RANGES = ['under 5 s', '5–10 s', '10–15 s', '15–20 s', '20–30 s', '30–45 s', '45–60 s', '60–90 s', 'over 90 s'];
const bucket = (s) => { let i = 0; while (i < EDGES.length && s >= EDGES[i]) i++; return i; };
const HIST_COLS = ['rp', 'rc', 'dp', 'dc', 'wp', 'wc', 'qp', 'qc'].flatMap((k) => RANGES.map((_, i) => k + i));
// Where the time went (v86), in finer ranges: m = the start's map, downloaded and put together; t = the warm-up behind the
// poster; h = the shaders; device as above (mp3: a phone's map took 3–5 s). Kept in a table of their own, a row per day
// and range (ph): the days table is at 88 columns, and a sum over all of them is one row — the storage's SQL stops at 100.
const EDGES_P = [1, 2, 3, 5, 8, 12, 20, 30], RANGES_P = ['under 1 s', '1–2 s', '2–3 s', '3–5 s', '5–8 s', '8–12 s', '12–20 s', '20–30 s', 'over 30 s'];
const bucketP = (tenths) => { let i = 0; while (i < EDGES_P.length && tenths >= EDGES_P[i] * 10) i++; return i; };
const DAY_COLS = ['opens', 'visitors', 'firsts', 'news', 'phones', 'loaded', 'players', 'plays', 'm_story', 'm_free', 'm_coop', 'm_open', 'backs', 'q_dl', 'q_wu', ...HIST_COLS];
const hstDay = (t = Date.now()) => new Date(t - 10 * 3600e3).toISOString().slice(0, 10);   // Hawaiʻi: UTC−10, no daylight saving
const hex = (a) => [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
export class Stats extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const q = ctx.storage.sql;
    q.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    q.exec('CREATE TABLE IF NOT EXISTS seen (h TEXT PRIMARY KEY, st INTEGER NOT NULL DEFAULT 0, n INTEGER NOT NULL DEFAULT 0)');
    q.exec('CREATE TABLE IF NOT EXISTS ph (d TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (d, k))');   // (v86: where the load's time went)
    q.exec(`CREATE TABLE IF NOT EXISTS days (d TEXT PRIMARY KEY, ${DAY_COLS.map((c) => c + ' INTEGER NOT NULL DEFAULT 0').join(', ')})`);
    // columns added since the table was made (v83: the load times), once: meta 'cols' then says how many there are
    if (this.meta('cols') !== String(DAY_COLS.length)) {
      let have = null; try { have = new Set(q.exec('PRAGMA table_info(days)').toArray().map((r) => r.name)); } catch (e) { have = null; }
      for (const c of DAY_COLS) if (!have || !have.has(c)) { try { q.exec(`ALTER TABLE days ADD COLUMN ${c} INTEGER NOT NULL DEFAULT 0`); } catch (e) { /* there already */ } }
      q.exec('INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)', 'cols', String(DAY_COLS.length));
    }
  }
  meta(k) { const r = this.ctx.storage.sql.exec('SELECT v FROM meta WHERE k = ?', k).toArray()[0]; return r ? r.v : null; }
  // the day's secret: a new day forgets yesterday's codes and secret before anything else happens
  today() {
    const q = this.ctx.storage.sql, d = hstDay();
    if (this.meta('day') !== d) {
      q.exec('DELETE FROM seen');
      q.exec('INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)', 'day', d);
      q.exec('INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)', 'salt', hex(crypto.getRandomValues(new Uint8Array(16))));
      // and forget them at midnight even if nobody comes after
      const t = Date.now(), midnight = Math.floor((t - 10 * 3600e3) / 86400e3) * 86400e3 + 10 * 3600e3 + 86400e3 + 5000;
      const p = this.ctx.storage.setAlarm(midnight); if (p && p.catch) p.catch(() => {});
    }
    return { d, salt: this.meta('salt') };
  }
  async alarm() {
    if (this.meta('day') === hstDay()) return;
    this.ctx.storage.sql.exec('DELETE FROM seen');
    this.ctx.storage.sql.exec("DELETE FROM meta WHERE k IN ('day', 'salt')");
  }
  async hit(note, ip, ua) {
    const { salt } = this.today();
    const h = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + ip + '|' + ua)))).slice(0, 16);
    const q = this.ctx.storage.sql, { d, salt: s2 } = this.today();
    if (s2 !== salt) return;   // (the day turned while the code was being made: skip this one note)
    q.exec('INSERT OR IGNORE INTO days (d) VALUES (?)', d);
    const row = q.exec('SELECT st, n FROM seen WHERE h = ?', h).toArray()[0];
    if (row && row.n >= 40) return;
    let st = row ? row.st : 0; const inc = [], phs = [];
    if (!row) { inc.push('visitors'); if (note.mob) inc.push('phones'); }
    if (note.e === 'open') {
      inc.push('opens'); st |= 1;
      if (note.u && !(st & 8)) { inc.push('firsts'); st |= 8; }
      if (note.n && !(st & 16)) { inc.push('news'); st |= 16; }
    } else if (note.e === 'ready') {
      if (!(st & 2)) { inc.push('loaded'); st |= 2; }
      if (note.bk) inc.push('backs');
      if (note.s >= 0) {   // (every load is timed, not just a browser's first of the day)
        const k = note.mob ? 'p' : 'c'; inc.push('r' + k + bucket(note.s));
        if (note.dl >= 0 && note.dl <= note.s) inc.push('d' + k + bucket(note.dl), 'w' + k + bucket(note.s - note.dl));
        for (const [f, c] of [['pm', 'm'], ['pt', 't'], ['ph', 'h']]) if (note[f] >= 0 && note[f] <= note.s * 10 + 10) phs.push(c + k + bucketP(note[f]));   // (v86)
      }
    } else if (note.e === 'quit') {
      if (note.s >= 0) inc.push(note.p ? 'q_wu' : 'q_dl', 'q' + (note.mob ? 'p' : 'c') + bucket(note.s));
    } else if (note.e === 'play') {
      inc.push('plays'); if (MODES[note.m]) inc.push(MODES[note.m]);
      if (!(st & 4)) { inc.push('players'); st |= 4; }
    }
    if (row) q.exec('UPDATE seen SET st = ?, n = n + 1 WHERE h = ?', st, h);
    else q.exec('INSERT INTO seen (h, st, n) VALUES (?, ?, 1)', h, st);
    if (inc.length) q.exec(`UPDATE days SET ${inc.map((c) => `${c} = ${c} + 1`).join(', ')} WHERE d = ?`, d);
    for (const k of phs) q.exec('INSERT INTO ph (d, k, n) VALUES (?, ?, 1) ON CONFLICT (d, k) DO UPDATE SET n = n + 1', d, k);
  }
  async report() {
    const q = this.ctx.storage.sql;
    const days = q.exec('SELECT * FROM days ORDER BY d DESC LIMIT 400').toArray();
    const sum = (from) => { const o = {}; for (const c of DAY_COLS) o[c] = 0; for (const r of days) if (!from || r.d >= from) for (const c of DAY_COLS) o[c] += r[c]; return o; };
    const today = hstDay(), back = (n) => hstDay(Date.now() - n * 86400e3);
    const all = q.exec(`SELECT ${DAY_COLS.map((c) => `COALESCE(SUM(${c}), 0) AS ${c}`).join(', ')}, MIN(d) AS since FROM days`).toArray()[0];
    const periods = { today: sum(today), week: sum(back(6)), month: sum(back(29)), all };
    for (const r of q.exec('SELECT d, k, n FROM ph').toArray()) for (const [p, from] of [['today', today], ['week', back(6)], ['month', back(29)], ['all', '']]) if (r.d >= from) periods[p][r.k] = (periods[p][r.k] || 0) + r.n;   // (v86)
    return { today, since: all.since || today, periods, days: days.slice(0, 30) };
  }
}
function statsPage(r) {
  const P = r.periods, f = (n) => Number(n || 0).toLocaleString('en-US'), pc = (a, b) => (b ? Math.round(a * 100 / b) + '%' : '—');
  const col = (k, t) => `<th>${t}</th>` + ['today', 'week', 'month', 'all'].map((p) => `<td>${f(P[p][k])}</td>`).join('');
  const modes = (p) => `story ${f(P[p].m_story)} · free ${f(P[p].m_free)} · co-op ${f(P[p].m_coop)} · ride ${f(P[p].m_open)}`;
  // load times: typical (half the timed loads were quicker) and slow (1 in 10 took longer), read off the ranges
  const hist = (p, k) => RANGES.map((_, i) => Number(P[p][k + i] || 0)), tot = (h) => h.reduce((a, b) => a + b, 0);
  const at = (h, frac, R = RANGES) => { const n = tot(h); if (!n) return '—'; let c = 0; for (let i = 0; i < h.length; i++) { c += h[i]; if (c >= frac * n) return R[i]; } return R[R.length - 1]; };
  const dev = (d, name) => {
    const tr = (t, fn) => `<tr><th>${t}</th>${['week', 'all'].map((p) => `<td>${fn(p)}</td>`).join('')}</tr>`;
    return `<table class="d"><thead><tr><th>${name}</th><th>7 days</th><th>All</th></tr></thead><tbody>`
      + tr('Loads timed', (p) => f(tot(hist(p, 'r' + d)))) + tr('Play ready, typical', (p) => at(hist(p, 'r' + d), 0.5))
      + tr('Play ready, slowest 1 in 10', (p) => at(hist(p, 'r' + d), 0.9)) + tr('Downloads done, typical', (p) => at(hist(p, 'd' + d), 0.5))
      + tr('Unpacking + warm-up, typical', (p) => at(hist(p, 'w' + d), 0.5))
      + tr('…the start’s map, typical', (p) => at(hist(p, 'm' + d), 0.5, RANGES_P)) + tr('…warm-up behind the poster', (p) => at(hist(p, 't' + d), 0.5, RANGES_P)) + tr('…shaders', (p) => at(hist(p, 'h' + d), 0.5, RANGES_P))
      + tr('Left before Play', (p) => f(tot(hist(p, 'q' + d))))
      + tr('…typically after', (p) => at(hist(p, 'q' + d), 0.5)) + '</tbody></table>';
  };
  const spread = RANGES.map((t, i) => `<tr><td>${t}</td>${['rp', 'qp', 'rc', 'qc'].map((k) => `<td>${f(P.all[k + i])}</td>`).join('')}</tr>`).join('');
  const rows = r.days.map((d) => `<tr><td>${d.d.slice(5)}</td><td>${f(d.visitors)}</td><td>${f(d.firsts)}</td><td>${f(d.loaded)}</td><td>${f(d.players)}</td><td>${f(d.plays)}</td><td>${pc(d.phones, d.visitors)}</td></tr>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Holoholo visitors</title><style>body{font:15px/1.4 system-ui,-apple-system,sans-serif;margin:0;padding:16px;background:#062a3d;color:#fff4e2}
h1{font-size:20px;margin:0 0 4px}p{margin:4px 0 12px;color:#cfe3ea}table{border-collapse:collapse;width:100%;margin:8px 0 18px}
th,td{padding:6px 6px;text-align:right;border-bottom:1px solid #1d4a60;white-space:nowrap}th:first-child,td:first-child{text-align:left}
thead th{color:#ff7a3d;font-weight:700}tbody th{font-weight:600;color:#fff4e2}.n{font-size:13px;color:#9fc0cc}h2{font-size:17px;margin:22px 0 2px}.w thead th{white-space:normal;vertical-align:bottom}.d tbody th{white-space:normal}@media (max-width:430px){body{padding:12px}table{font-size:14px}th,td{padding:6px 3px}}</style></head><body>
<h1>Holoholo visitors</h1><p>Counting since ${r.since} · days are Hawaiʻi time · today is ${r.today}</p>
<table><thead><tr><th></th><th>Today</th><th>7 days</th><th>30 days</th><th>All</th></tr></thead><tbody>
<tr>${col('visitors', 'Visitors')}</tr><tr>${col('firsts', 'First visits')}</tr><tr>${col('news', 'Brand new')}</tr>
<tr>${col('loaded', 'Finished loading')}</tr><tr>${col('players', 'Pressed Play')}</tr><tr>${col('plays', 'Plays')}</tr><tr>${col('opens', 'Page opens')}</tr>
</tbody></table>
<p class="n">Plays by mode — today: ${modes('today')}<br>All: ${modes('all')}<br>On phones and tablets: ${pc(P.all.phones, P.all.visitors)} of visitors</p>
<h2>Loading</h2>
${dev('p', 'Phones and tablets')}${dev('c', 'Computers')}
<p class="n">Left before Play while still downloading: today ${f(P.today.q_dl)} · all ${f(P.all.q_dl)}. While unpacking and warming up: today ${f(P.today.q_wu)} · all ${f(P.all.q_wu)}. Came back and it finished: all ${f(P.all.backs)}.</p>
<table class="w"><thead><tr><th>Seconds (all)</th><th>Phone ready</th><th>Phone left</th><th>Computer ready</th><th>Computer left</th></tr></thead><tbody>${spread}</tbody></table>
<h2>By day</h2>
<table><thead><tr><th>Day</th><th>Visitors</th><th>First</th><th>Loaded</th><th>Played</th><th>Plays</th><th>Phone</th></tr></thead><tbody>${rows}</tbody></table>
<p class="n"><b>Visitors</b>: different browsers each day; someone who comes back on another day counts again, so the 7- and 30-day columns add up days.
<b>First visits</b>: browsers here for the first time since counting began, each counted once ever — the closest thing to unique visitors (a cleared browser or a new device counts again).
<b>Brand new</b>: first visits from browsers that had never played (no save). <b>Finished loading</b> and <b>Pressed Play</b>: visitors who got that far that day.
<b>Play ready</b>: seconds from opening the page until Play lit up. <b>Downloads done</b>: until the last file the start needed had arrived; <b>unpacking + warm-up</b> is the rest. Only loads that stayed on screen the whole time are timed.
<b>The start’s map</b>: from the base map being read until the island you start on was downloaded and put together; <b>warm-up behind the poster</b>: building the first view; <b>shaders</b>: the graphics chip’s programs, last — counted from the v86 update on.
<b>Left before Play</b>: the page was closed or put away (switching apps counts) before Play lit up, after that many seconds; <b>came back</b>: it then finished after all. Load times are counted from the v83 update on.
No cookies, no IDs, no addresses kept: each day's codes and secret are deleted at midnight.</p></body></html>`;
}
