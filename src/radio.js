// Car-radio stations: the name says the genre. Every song is a real, full-length recording that is free to use:
// public-domain (CC0) songs from FreePD (Kevin MacLeod, Alexander Nakarada, Frank Nora, Monplaisir, Brian Boyko, Bryan Teoh,
// statusq…), fetched from the Internet Archive's copy of FreePD (archive.org/details/freepd) since the site closed in 2025. Each station plays a music
// programme (index into the audio CLIPS/SONGS). (The 1913–1922 78-rpm station is gone: surface noise on a car radio.)
export const STATIONS = [
  { title: 'Aloha 102.3', call: 'ALOHA', genre: 'Hawaiian ʻukulele', prog: 7 },
  { title: 'Irie 96.7', call: 'IRIE', genre: 'Reggae, dub & dancehall', prog: 9 },
  { title: 'Lo-Fi 88.5', call: 'MAHINA', genre: 'Chill beats', prog: 5 },
  { title: 'Beats 93.9', call: 'BOOM', genre: 'Hip hop instrumentals', prog: 10 },
  { title: 'Paniolo 99.1', call: 'PANIOLO', genre: 'Country & bluegrass', prog: 11 },
  { title: 'Jazz 91.1', call: 'MOONLIGHT', genre: 'Jazz & funk', prog: 8 },
  { title: 'Dance 101.9', call: 'PULSE', genre: 'Electronic', prog: 6 },
  { title: 'Kalikimaka 105.5', call: 'MELE', genre: 'Christmas & winter', prog: 12 },
  // LIVE: the real Honolulu stations, as they're on the air right now. Each plays straight from the station's own stream
  // server, untouched and with its own ads; nothing passes through Holoholo's server, no logos. (prog = the stream address.)
  { title: 'HI93', call: 'KQMQ 93.1', genre: 'Hawaii\u2019s local hits', live: true, prog: 'https://pacificmedia.cdnstream1.com/2780_64.aac', site: 'https://hi93oahu.com/' },
  { title: '975 KHCM', call: 'KHCM 97.5', genre: 'New country', live: true, prog: 'https://ais-sa1.streamon.fm/11292_96k.aac', site: 'https://www.975khcm.com/' },
  { title: 'Island 98.5', call: 'KDNN 98.5', genre: 'Hawaiian & reggae', live: true, prog: 'https://stream.revma.ihrhls.com/zc821', site: 'https://island985.iheart.com/' },
  { title: '102.7 Da Bomb', call: 'KDDB 102.7', genre: 'All the hits', live: true, prog: 'https://pacificmedia.cdnstream1.com/2782_64.aac', site: 'https://1027dabomb.net/' },
  { title: 'Power 104.3', call: 'KPHW 104.3', genre: 'Hip hop & hits', live: true, prog: 'https://summitmedia.streamguys1.com/kphw-fm-icy', site: 'https://www.power1043.com/' },
];
export const RADIO_OFF = STATIONS.length;
// The website's dial is the five real Honolulu stations. The game's own stations stay for where outside audio can't play:
// the claude.ai copy (its pages block other sites' media) and local test pages. The website is the build that knows its
// multiplayer server (window.HOLO_RELAY); ?live=1 / ?live=0 overrides, for testing.
export const LIVE_FIRST = STATIONS.findIndex(s => s.live);
export function liveDial() {
  try { const q = new URLSearchParams(location.search).get('live'); if (q === '1') return true; if (q === '0') return false; } catch (e) { }
  return typeof window !== 'undefined' && typeof window.HOLO_RELAY === 'string';
}
// the station a save should be on for this dial: a game station on the website becomes the first live one (and back)
export function fitDial(i, live) {
  if (i >= RADIO_OFF) return RADIO_OFF;
  if (live && !STATIONS[i].live) return LIVE_FIRST;
  if (!live && STATIONS[i].live) return 0;
  return i;
}
// saves from before the five-station radio stored 0-3 (Kona Breeze, Island Riddim, Trade Wind Rush, Mahina Night) and 4 = off
// v3 → v4: the 78-rpm Hawaiian station (0) is gone and everything moved up one; whoever had it now gets the island station
export function migrateRadio(save) {
  if (![3, 4, 5, 6].includes(save.radioV)) { const r = save.radio || 0; save.radio = r >= 4 ? 5 : [0, 1, 4, 2][r]; save.radioV = 3; }
  if (save.radioV === 3) { const r = save.radio || 0; save.radio = r >= 5 ? 4 : Math.max(0, r - 1); save.radioV = 4; }
  // v4 → v5: eight stations (Hawaiian and reggae split; hip hop, country and Christmas added): the old four keep their music
  if (save.radioV === 4) { const r = save.radio || 0; save.radio = [0, 2, 5, 6][r] ?? RADIO_OFF; save.radioV = 5; }
  // v5 → v6: the five live Honolulu stations come after the eight, so off moved from 8 to the end
  if (save.radioV === 5) { if ((save.radio ?? 0) >= 8) save.radio = RADIO_OFF; save.radioV = 6; }
  return save.radio;
}
