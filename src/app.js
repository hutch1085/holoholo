// Holoholo as an app, and its save: which kind of device this is, whether the game is already running as an app from
// the Home Screen, Chrome's install prompt when the browser offers one (main.js keeps it for the welcome card and How to
// play), and the save code that carries a game to another device or into the Home Screen app.

export const APP = { prompt: null };

export function appEnv() {
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  let framed = false; try { framed = window.top !== window.self; } catch (e) { framed = true; }   // (the claude.ai copy runs in a frame: there's no adding that to a Home Screen)
  let standalone = navigator.standalone === true;
  try { standalone = standalone || ['standalone', 'fullscreen', 'minimal-ui'].some((m) => matchMedia(`(display-mode: ${m})`).matches); } catch (e) { }
  return { ios, android, phone: ios || android, framed, standalone, canPrompt: !!APP.prompt };
}

export async function installApp() {
  const p = APP.prompt; if (!p) return false;
  APP.prompt = null;   // (a prompt can only be shown once)
  try { await p.prompt(); const r = await p.userChoice; return !!r && r.outcome === 'accepted'; } catch (e) { return false; }
}

// ---------- the save code: the whole save, squeezed and written in letters and digits ----------
// "HOLO1-…" is deflate-compressed (a few hundred characters for a long game); "HOLO0-…" is the plain save, for browsers
// without CompressionStream. Either can be pasted back in Settings › Your game › Restore, or kept in a .txt file.
const b64u = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (t) => { t = t.replace(/-/g, '+').replace(/_/g, '/'); while (t.length % 4) t += '='; const s = atob(t), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

export async function packSave(save) {
  const json = JSON.stringify(save);
  try {
    if (typeof CompressionStream === 'function') {
      const st = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      return 'HOLO1-' + b64u(new Uint8Array(await new Response(st).arrayBuffer()));
    }
  } catch (e) { }
  return 'HOLO0-' + b64u(new TextEncoder().encode(json));
}

// throws 'code' (not a save code), 'old' (this browser can't unpack it) or 'save' (not a Holoholo save)
export async function unpackSave(code) {
  const t = String(code || '').replace(/\s+/g, ''), m = /^HOLO([01])-([A-Za-z0-9_-]{8,})$/.exec(t);
  if (!m) throw new Error('code');
  let bytes;
  try { bytes = unb64u(m[2]); } catch (e) { throw new Error('code'); }
  if (m[1] === '1') {
    if (typeof DecompressionStream !== 'function') throw new Error('old');
    try { const st = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')); bytes = new Uint8Array(await new Response(st).arrayBuffer()); } catch (e) { throw new Error('code'); }
  }
  let s; try { s = JSON.parse(new TextDecoder().decode(bytes)); } catch (e) { throw new Error('code'); }
  if (!s || typeof s !== 'object' || s.v !== 1 || !s.missions || typeof s.missions !== 'object' || typeof s.cash !== 'number' || !Array.isArray(s.lei)) throw new Error('save');
  return s;
}
