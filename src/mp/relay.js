// The game's own multiplayer server (holoserver/worker.js, a Cloudflare Durable Object) as a room: the same calls mp.js
// uses on the platform's room — join a named room, set your presence, read and watch who's there, leave — over one
// WebSocket that reconnects by itself (and re-joins its rooms and re-sends where you are when it does). Everything
// heard is untrusted: mp.js reads it as numbers and short strings and checks names again.
export function relayRoom(url) {
  let ws = null, me = null, up = false, wait = 1000, timer = null;
  const rooms = new Map(), conns = new Set(), stats = { open: 0, msgs: 0, p: 0, room: 0, bye: 0, sent: 0 };
  const tx = (o) => { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); stats.sent++; } };
  function open() {
    try { ws = new WebSocket(url); } catch (e) { timer = setTimeout(open, wait = Math.min(20000, wait * 1.8)); return; }
    ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      let m; try { m = JSON.parse(e.data); } catch (err) { return; }
      if (!m || typeof m !== 'object') return;
      stats.msgs++; if (stats[m.t] !== undefined) stats[m.t]++;
      if (m.t === 'hi') {
        me = String(m.id || ''); up = true; wait = 1000; stats.open++;
        for (const h of conns) h(true);
        for (const R of rooms.values()) { R.ready = false; tx({ t: 'join', r: R.name, k: R.k }); }
        return;
      }
      const R = rooms.get(m.r); if (!R) return;
      if (m.t === 'room') {
        if (typeof m.j === 'number') R.myJ = m.j;   // (a party: when the server let you in the door, by its clock)
        R.others.clear(); for (const q of Array.isArray(m.list) ? m.list : []) R.put(q.id, q.d);
        R.ready = true; if (R.ok) { R.ok(R.api); R.ok = R.no = null; }
        if (Object.keys(R.mine).length) R.flush();
        R.notify();
      } else if (m.t === 'p') { R.put(m.id, m.d); R.notify(); }
      else if (m.t === 'bye') { if (R.others.delete(String(m.id))) R.notify(); }
      else if (m.t === 'full' || m.t === 'err') {
        const code = m.t === 'full' ? 'limit_reached' : String(m.code || 'upstream_error');
        if (R.no) { R.no({ code, message: m.t === 'full' ? 'room is full' : 'refused' }); R.ok = R.no = null; }
        else for (const f of R.errs) f({ code, message: 'room ended' });
        rooms.delete(R.name);
      }
    };
    ws.onclose = () => {
      up = false; me = null;
      for (const R of rooms.values()) { R.others.clear(); R.ready = false; R.notify(); }
      for (const h of conns) h(false);
      timer = setTimeout(open, wait = Math.min(20000, wait * 1.8));
    };
  }
  setInterval(() => { if (ws && ws.readyState === 1) ws.send('ping'); }, 30000);
  open();
  function make(name) {
    const R = { name, k: undefined, myJ: undefined, mine: {}, mineAt: Date.now(), others: new Map(), hs: new Set(), errs: new Set(), prev: new Map(), snap: Object.freeze([]), queued: false, sendT: null, ready: false, ok: null, no: null };
    const mk = (id, pres, at, mine) => Object.freeze({ peer: id, by: null, isMe: mine, sameTab: mine, kind: 'viewer', guest: false, presence: pres, updatedAt: at });
    R.put = (id, d) => { id = String(id || ''); if (!id || id === me) return; const pres = Object.freeze(d && typeof d === 'object' && !Array.isArray(d) ? { ...d } : {}); R.others.set(id, mk(id, pres, Date.now(), false)); };
    R.flush = () => { if (R.sendT) return; R.sendT = setTimeout(() => { R.sendT = null; if (R.ready) tx({ t: 'p', r: name, d: R.mine }); }, 100); };
    R.notify = () => {
      if (R.queued) return; R.queued = true;
      requestAnimationFrame(() => {
        R.queued = false;
        R.snap = Object.freeze([mk(me || 'me', R.myJ !== undefined ? Object.freeze({ ...R.mine, j: R.myJ }) : R.mine, R.mineAt, true), ...R.others.values()]);
        const cur = new Map(R.snap.map((p) => [p.peer, p])), joined = [], left = [], updated = [];
        for (const [id, p] of cur) { const q = R.prev.get(id); if (!q) joined.push(p); else if (q.presence !== p.presence) updated.push(p); }
        for (const [id, q] of R.prev) if (!cur.has(id)) left.push(q);
        R.prev = cur;
        const change = Object.freeze({ peers: R.snap, joined: Object.freeze(joined), left: Object.freeze(left), updated: Object.freeze(updated) });
        for (const h of R.hs) { try { h(change); } catch (e) { console.warn(e); } }
      });
    };
    R.api = {
      name,
      presence(patch) {
        const m = { ...R.mine }; for (const k in patch) { if (patch[k] === null) delete m[k]; else m[k] = patch[k]; }
        if (JSON.stringify(m).length > 700) return Promise.reject({ code: 'invalid_argument', message: 'presence too big' });
        R.mine = Object.freeze(m); R.mineAt = Date.now(); R.flush(); R.notify(); return Promise.resolve();
      },
      peers() { return R.snap; },
      onPeers(h, onErr) { R.hs.add(h); if (onErr) R.errs.add(onErr); queueMicrotask(() => { R.prev = new Map(); R.notify(); }); return () => { R.hs.delete(h); if (onErr) R.errs.delete(onErr); }; },
      connected() { return up && R.ready; },
      onConnection(h) { const f = (v) => h(v && R.ready); conns.add(f); setTimeout(() => f(up), 0); return () => conns.delete(f); },
      emit() { return Promise.reject({ code: 'not_permitted', message: 'presence only' }); },
      on() { return () => {}; },
      leave() { tx({ t: 'leave', r: name }); rooms.delete(name); R.hs.clear(); return Promise.resolve(); },
    };
    rooms.set(name, R); R.notify();
    return R;
  }
  return {
    stats, me: () => me,
    peers: () => Object.freeze([]), onPeers: () => () => {}, presence: () => Promise.resolve(), connected: () => up, onConnection(h) { conns.add(h); setTimeout(() => h(up), 0); return () => conns.delete(h); },
    // opts.k: a party's door wants your device key (the host lets keys in; a reload comes back with the same one)
    join(name, opts) {
      if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9_.-]{0,47}$/.test(name)) return Promise.reject({ code: 'invalid_argument', message: 'room name' });
      const old = rooms.get(name); if (old && old.ready) return Promise.resolve(old.api);
      const R = old || make(name); if (opts && typeof opts.k === 'string') R.k = opts.k;
      return new Promise((ok, no) => {
        R.ok = ok; R.no = no; if (up) tx({ t: 'join', r: name, k: R.k });
        setTimeout(() => { if (R.no) { R.no({ code: 'upstream_error', message: 'no answer' }); R.ok = R.no = null; rooms.delete(name); } }, up ? 10000 : 30000);
      });
    },
  };
}
