// Player nicknames for multiplayer: up to 14 letters, digits (no more than 3), spaces, ʻokina, apostrophes and hyphens —
// so no links, @handles or phone numbers — and nothing on the blocklist, also when it's spelled with numbers for
// letters (sh1t), spread out (f u c k) or stretched (fuuuck). The game checks a name before sending it and the
// multiplayer server checks it again (worker.js imports this file), so a changed copy of the game can't slip one by.
// The word lists are ROT13 so the source doesn't read as a list of slurs; over-blocking is the safe side here.
const rot = (s) => s.replace(/[a-z]/g, (c) => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97));
// anywhere in the name, once spaces and symbols are gone
const ANY = ('shpx shxx shxva shxre spx cuhpx fuvg fulg ovgpu ogpu phag chffl cravf intvan ihyin qvyqb wvmm jnax gjng obyybpx onfgneq ' +
  'juber fyhg encvfg cbea anmv uvgyre xxx zbyrfg crqb cnrqb vaprfg ubeal obare ahqr anxrq betnfz grfgvpyr fpebghz avccyr nffubyr nefrubyr ' +
  'nffjvcr qhzonff wnpxnff sngnff qvpxurnq pbpxfhpx zbgures avtt avte snttbg sntbg ergneq puvax xvxr jrgonpx genaal enturnq ornare cbcbyb ' +
  'xvyylbhefrys xlfabj fhvpvqr frysunez pbpnvar urebva frk kkk obbo gvggl gvgvrf gvggvrf frzra fcrez fxnax ubbxre cvzc tbbx qlxr jrrq').split(' ').map(rot);
// only as a word of its own (so Pass, Grape, Spicy and Cocoon are fine)
const WHOLE = 'nff nany nahf phz snt sntf gvg gvgf ubr ubrf xlf jgs fgsh ubzb yrfob cnxv wnc avt qvpx pbpx encr encrq fcvp pbba rerpg zrgu shx'.split(' ').map(rot);
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b' };
export function badName(s) {
  const low = String(s).toLowerCase();
  if (/69|420|1488/.test(low.replace(/\s+/g, ''))) return true;
  const base = low.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[ʻ']/g, '');
  const leet = base.replace(/[0134578]/g, (c) => LEET[c]);
  const words = leet.split(/[^a-z]+/).filter(Boolean), squash = leet.replace(/[^a-z]/g, ''), squash1 = squash.replace(/(.)\1+/g, '$1');
  for (const w of ANY) if (squash.includes(w) || squash1.includes(w)) return true;
  for (const w of words) { const w1 = w.replace(/(.)\1+/g, '$1'); if (WHOLE.includes(w) || WHOLE.includes(w1)) return true; }
  return WHOLE.includes(squash) || WHOLE.includes(squash1);   // "a s s"
}
// a name as typed → the name to use, or '' when it can't be used
export function cleanName(raw) {
  let s = String(raw == null ? '' : raw).normalize('NFC').replace(/[‘’`]/g, "'").replace(/\s+/g, ' ');
  s = s.replace(/[^\p{L}\p{M}0-9 '\-ʻ]/gu, '').trim().slice(0, 14).trim();
  if (!s || !/\p{L}/u.test(s)) return '';
  if ((s.match(/[0-9]/g) || []).length > 3) return '';
  return badName(s) ? '' : s;
}
// a name for someone who hasn't picked one: an island word and a number
const WORDS = ['Honu', 'Pueo', 'Nene', 'Mano', 'Moʻo', 'Ulu', 'Kukui', 'Kalo', 'Mahi', 'Ono', 'Aku', 'Opihi', 'Limu', 'Lilikoʻi', 'Mango', 'Malasada', 'Musubi', 'Poke', 'Shaka', 'Kona', 'Puka', 'Wana', 'Koa', 'Lehua', 'Ilima', 'Hala', 'Papio', 'Moana'];
export function autoName() {
  let n; do n = 10 + Math.floor(Math.random() * 90); while (n === 69 || n === 42);
  return WORDS[Math.floor(Math.random() * WORDS.length)] + ' ' + n;
}
