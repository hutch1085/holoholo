// A stand-in for the artifact's live room, for trying multiplayer out locally (?mpmock=1): every tab of the game in
// this browser is a player, talking over a BroadcastChannel. It offers the calls mp.js uses from the platform's room —
// presence, peers, onPeers, join, leave, connected, onConnection — with the same shapes (frozen peer snapshots,
// isMe/sameTab, a change at most once a frame). Nothing else, and never unless the URL asks for it.
export function mockRoom() {
  const ch = new BroadcastChannel('holoholo-mp'), me = Math.random().toString(36).slice(2, 10), rooms = new Map();
  const now = () => Date.now();
  function make(name) {
    const R = { name, mine: {}, mineAt: now(), others: new Map(), hs: new Set(), prev: new Map(), snap: Object.freeze([]), queued: false, sendT: null, gone: false };
    const peerOf = (id, pres, at, isMe) => Object.freeze({ peer: id, by: null, isMe, sameTab: isMe, kind: 'viewer', guest: false, presence: pres, updatedAt: at });
    R.rebuild = () => {
      const list = [peerOf(me, R.mine, R.mineAt, true)];
      for (const [id, o] of R.others) list.push(o.obj);
      R.snap = Object.freeze(list);
    };
    R.notify = () => {
      if (R.queued || R.gone) return; R.queued = true;
      requestAnimationFrame(() => {
        R.queued = false; R.rebuild();
        const cur = new Map(R.snap.map((p) => [p.peer, p])), joined = [], left = [], updated = [];
        for (const [id, p] of cur) { const q = R.prev.get(id); if (!q) joined.push(p); else if (q !== p) updated.push(p); }
        for (const [id, q] of R.prev) if (!cur.has(id)) left.push(q);
        R.prev = cur;
        const change = Object.freeze({ peers: R.snap, joined: Object.freeze(joined), left: Object.freeze(left), updated: Object.freeze(updated) });
        for (const h of R.hs) { try { h(change); } catch (e) { console.warn(e); } }
      });
    };
    R.send = (bye) => ch.postMessage({ r: name, p: me, pres: R.mine, bye: !!bye });
    const api = {
      name,
      presence(patch) {
        if (R.gone) return Promise.reject({ code: 'invalid_argument', message: 'left' });
        const m = { ...R.mine }; for (const k in patch) { if (patch[k] === null) delete m[k]; else m[k] = patch[k]; }
        if (JSON.stringify(m).length > 4096) return Promise.reject({ code: 'invalid_argument', message: 'presence over 4 KiB' });
        R.mine = Object.freeze(m); R.mineAt = now(); R.notify();
        if (!R.sendT) R.sendT = setTimeout(() => { R.sendT = null; if (!R.gone) R.send(); }, 33);
        return Promise.resolve();
      },
      peers() { return R.snap; },
      onPeers(h) { R.hs.add(h); queueMicrotask(() => { R.prev = new Map(); R.notify(); }); return () => R.hs.delete(h); },
      connected() { return !R.gone; },
      onConnection(h) { setTimeout(() => h(!R.gone), 0); return () => {}; },
      emit() { return Promise.reject({ code: 'not_permitted', message: 'presence only here' }); },
      on() { return () => {}; },
      leave() { if (!R.gone) { R.send(true); R.gone = true; rooms.delete(name); } return Promise.resolve(); },
    };
    R.api = api; R.rebuild(); rooms.set(name, R);
    return R;
  }
  ch.onmessage = (e) => {
    const d = e.data || {}, R = rooms.get(d.r); if (!R || d.p === me) return;
    if (d.bye) { if (R.others.delete(d.p)) R.notify(); return; }
    const o = R.others.get(d.p), same = o && JSON.stringify(o.pres) === JSON.stringify(d.pres);
    if (same) { o.seen = now(); return; }
    const pres = Object.freeze({ ...(d.pres || {}) });
    R.others.set(d.p, { pres, seen: now(), obj: Object.freeze({ peer: d.p, by: null, isMe: false, sameTab: false, kind: 'viewer', guest: false, presence: pres, updatedAt: now() }) });
    R.notify();
  };
  // keepalive, and peers that stopped answering drop out
  setInterval(() => {
    const t = now();
    for (const R of rooms.values()) { R.send(); let ch2 = false; for (const [id, o] of R.others) if (t - o.seen > 3500) { R.others.delete(id); ch2 = true; } if (ch2) R.notify(); }
  }, 1000);
  addEventListener('pagehide', () => { for (const R of rooms.values()) R.send(true); });
  const lobby = make('');
  return {
    ...lobby.api,
    join(name) { if (!/^[a-z0-9][a-z0-9_.-]{0,47}$/.test(name)) return Promise.reject({ code: 'invalid_argument', message: 'room name' }); const R = rooms.get(name) || make(name); return Promise.resolve(R.api); },
  };
}
