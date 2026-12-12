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
