// Visitor counts for the website: a tiny note to the site's server (worker.js /__hit) when the page opens, when it has
// loaded and at each Play. No cookies and no ID. A note says only what happened, whether this browser has been here
// before (a yes/no kept in its storage, the same for everyone) or ever played (a save), and the mode picked at Play;
// the server counts each browser once a day by a code it forgets at midnight. Only on the website (window.HOLO_RELAY):
// the claude.ai copy and the copies used for testing send nothing.
const ON = typeof window !== 'undefined' && typeof window.HOLO_RELAY === 'string';
const SEEN = 'holoholo_seen', SAVE = 'holoholo_save_v1';
export function hit(e, extra) {
  if (!ON) return;
  try {
    const body = JSON.stringify({ e, ...extra });
    if (navigator.sendBeacon && navigator.sendBeacon('/__hit', body)) return;
    fetch('/__hit', { method: 'POST', body, keepalive: true }).catch(() => {});
  } catch (err) { /* counts are never worth an error */ }
}
// the page opened: first visit to this site from this browser (since the counting began), and brand new (never played)
export function opened() {
  if (!ON) return;
  let u = 1, n = 1;
  try { u = localStorage.getItem(SEEN) ? 0 : 1; n = u && !localStorage.getItem(SAVE) ? 1 : 0; if (u) localStorage.setItem(SEEN, '1'); } catch (err) { }
  hit('open', { u, n });
}
// How long loading took (v83), timed only when the page stayed on screen the whole time (a tab opened in the
// background, or a phone put away halfway, doesn't give a fair time). "ready": seconds until Play lit up (s) and until
// the last file the start needed had arrived (dl). "quit": the page was closed or put away before Play lit up, after s
// seconds, while still downloading (p 0) or while unpacking and warming up (p 1). "ready" with bk: it came back and finished.
let builtAt = 0, readyAt = 0, wasHidden = typeof document !== 'undefined' && document.hidden, quit = false;
export function loadBuilt() { builtAt = performance.now(); }
function away() {
  if (readyAt || quit) return;
  if (!wasHidden) { quit = true; hit('quit', { s: Math.round(performance.now() / 1000), p: builtAt ? 1 : 0 }); }
  wasHidden = true;
}
if (ON) { document.addEventListener('visibilitychange', () => { if (document.hidden) away(); }); addEventListener('pagehide', away); }
// And since v86 where the rest went, in tenths of a second: the start's map, downloaded and put together (pm), the
// warm-up behind the poster (pt) and the shaders (ph) — ph: phase times from main.js.
export function loaded(ph) {
  if (!ON) return;
  readyAt = performance.now();
  if (wasHidden) { hit('ready', quit ? { bk: 1 } : {}); return; }
  let dl = 0;
  try { for (const e of performance.getEntriesByType('resource')) if (e.startTime <= builtAt && e.responseEnd > dl) dl = e.responseEnd; } catch (err) { }
  const note = { s: Math.round(readyAt / 1000) }; if (dl > 0) note.dl = Math.round(dl / 1000);
  if (ph) for (const k of ['pm', 'pt', 'ph']) if (ph[k] >= 0) note[k] = Math.round(ph[k] * 10);
  hit('ready', note);
}
