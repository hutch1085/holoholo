// Landmarks you can discover: the hand-built buildings and monuments, and the natural wonders the terrain already shows.
// Coordinates are from the map data (building footprints, Overture places, or the mission targets that already sit on them).
// Discovery needs you close and looking at it; the first time you get a card with a line of real history.
import * as THREE from 'three';
import { lonLatToWorld } from './core.js';

export const ISLES = { oahu: 'Oʻahu', kauai: 'Kauaʻi', molokai: 'Molokaʻi', lanai: 'Lanaʻi', maui: 'Maui', hawaii: 'Hawaiʻi Island' };

// id, name, island, kind (b = built, n = natural), lon, lat, radius (m), one line
export const SIGHTS = [
  ['iolani', 'ʻIolani Palace', 'oahu', 'b', -157.858765, 21.306815, 220, 'Kalakaua’s palace, finished in 1882, had electric lights before the White House. In 1895 the new government locked Queen Liliʻuokalani in an upstairs room here.'],
  ['kam_hnl', 'King Kamehameha Statue', 'oahu', 'b', -157.85961, 21.305962, 150, 'Unveiled in 1883 facing the palace. Every June 11, Kamehameha Day, it’s draped in long strands of lei.'],
  ['kawaiahao', 'Kawaiahaʻo Church', 'oahu', 'b', -157.857816, 21.304346, 200, 'Built 1836–42 from about 14,000 coral blocks cut from the reef. Hawaiian royalty worshipped here.'],
  ['aliiolani', 'Aliʻiolani Hale', 'oahu', 'b', -157.860148, 21.305413, 220, 'Built 1871–74 as the kingdom’s government house, now home to Hawaiʻi’s Supreme Court — and to the TV show Five-0.'],
  ['rainbow_tower', 'Rainbow Tower', 'oahu', 'b', -157.838285, 21.282142, 600, 'Its 1968 rainbow mosaics, 286 feet tall and 26 feet wide on each end, were once called the tallest in the world.'],
  ['punahou', 'Punahou School', 'oahu', 'b', -157.82992, 21.30246, 300, 'Founded in 1841 for missionaries’ children and named for Ka Punahou, the “new spring.” Barack Obama graduated in 1979.'],
  ['capitol', 'Hawaiʻi State Capitol', 'oahu', 'b', -157.857301, 21.307343, 260, 'Opened in 1969: the cone chambers are volcanoes, the columns royal palms, the pool the sea.'],
  ['aloha_tower', 'Aloha Tower', 'oahu', 'b', -157.86601, 21.30706, 300, 'Opened in 1926 to greet the steamships. At 184 feet it was Hawaiʻi’s tallest building for decades.'],
  ['arizona', 'USS Arizona Memorial', 'oahu', 'b', -157.95001, 21.36488, 500, 'It spans the sunken battleship, where 1,177 of her crew died on December 7, 1941.'],
  ['missouri', 'Battleship Missouri', 'oahu', 'b', -157.953409, 21.362106, 500, 'Japan signed the surrender that ended World War II on her deck, September 2, 1945.'],
  ['ford_tower', 'Ford Island Control Tower', 'oahu', 'b', -157.961479, 21.360591, 400, 'The 158-foot red-and-white tower was still being built when Pearl Harbor was attacked.'],
  ['dh_light', 'Diamond Head Lighthouse', 'oahu', 'b', -157.8095, 21.25571, 350, 'A light has marked this point since 1899; the present tower went up in 1917.'],
  ['makapuu', 'Makapuʻu Point Lighthouse', 'oahu', 'b', -157.64976, 21.3099, 650, 'Lit in 1909. Its lens is the largest of any lighthouse in the United States.'],
  ['duke', 'Duke Kahanamoku Statue', 'oahu', 'b', -157.825304, 21.275537, 130, 'Duke won three Olympic swimming golds and carried surfing to the world. Lei always hang from his arms.'],
  ['byodo', 'Byodo-In Temple', 'oahu', 'b', -157.832258, 21.430702, 380, 'Built in 1968 for the centennial of Japanese immigration, modeled on a temple in Uji nearly 1,000 years old.'],
  ['punchbowl', 'Puowaina (Punchbowl)', 'oahu', 'n', -157.84609, 21.31275, 700, 'An ancient crater, now the National Memorial Cemetery of the Pacific.'],
  ['leahi', 'Leʻahi (Diamond Head)', 'oahu', 'n', -157.8055, 21.2615, 1500, 'Leʻahi means “brow of the tuna.” Sailors in the 1800s took the calcite crystals on its slopes for diamonds.'],
  ['hanauma', 'Hanauma Bay', 'oahu', 'n', -157.6938, 21.269, 800, 'A volcanic crater breached by the sea, protected as a marine preserve since 1967.'],
  ['halona', 'Halona Blowhole', 'oahu', 'n', -157.67676, 21.28227, 450, 'Ocean surges force water up an old lava tube and out through the rock shelf.'],
  ['mokolii', 'Mokoliʻi', 'oahu', 'n', -157.8313, 21.5076, 900, 'In legend, the tail of a giant moʻo slain by the goddess Hiʻiaka.'],
  ['pali', 'Nuʻuanu Pali', 'oahu', 'n', -157.793, 21.367, 700, 'In 1795 Kamehameha’s army drove Oʻahu’s defenders up this valley and over the cliffs.'],
  ['waimea_bay', 'Waimea Bay', 'oahu', 'n', -158.066, 21.6418, 700, 'Glassy in summer, giant in winter. Big-wave surfers first paddled out here in 1957.'],
  ['pipeline', 'Banzai Pipeline', 'oahu', 'n', -158.053, 21.665, 500, 'Hollow winter waves break over a shallow lava reef: one of surfing’s most famous breaks.'],
  ['laniakea', 'Laniakea', 'oahu', 'n', -158.0855, 21.6195, 450, 'Green sea turtles, honu, haul out to rest on this beach.'],
  ['kaena', 'Kaʻena Point', 'oahu', 'n', -158.2797, 21.5754, 1200, 'Oʻahu’s westernmost tip. In tradition, a leina, where souls leapt into the next world.'],
  ['waimea_canyon', 'Waimea Canyon', 'kauai', 'n', -159.6617, 22.0716, 3000, 'The “Grand Canyon of the Pacific”: some 14 miles long and over 3,600 feet deep.'],
  ['kalalau', 'Kalalau Valley', 'kauai', 'n', -159.645, 22.155, 2500, 'The biggest valley on the Na Pali Coast, reached only by an 11-mile trail or from the sea.'],
  ['wailua_falls', 'Wailua Falls', 'kauai', 'n', -159.37899, 22.03419, 900, 'The twin falls from the opening of the TV show Fantasy Island.'],
  ['opaekaa', 'ʻOpaekaʻa Falls', 'kauai', 'n', -159.362, 22.04815, 900, 'ʻOpaekaʻa means “rolling shrimp”; they once tumbled in the pools below.'],
  ['manawaiopuna', 'Manawaiopuna Falls', 'kauai', 'n', -159.52811, 21.98916, 1200, '“Jurassic Falls,” from Jurassic Park. It’s on private land and best seen from the air.'],
  ['spouting_horn', 'Spouting Horn', 'kauai', 'n', -159.4926, 21.8843, 450, 'Legend says the hiss and groan is a giant moʻo trapped in the lava tube.'],
  ['fort_elizabeth', 'Paʻulaʻula (Russian Fort)', 'kauai', 'b', -159.66417, 21.95167, 450, 'In 1817 a Russian company had Hawaiians build this fort and raised the Russian flag. By October it flew Hawaiʻi’s. Add Russia to the list.'],
  ['hanalei_pier', 'Hanalei Pier', 'kauai', 'b', -159.49694, 22.21222, 500, 'Built to ship Hanalei’s rice to Honolulu; idle since 1933, now the north shore’s favorite place to jump, fish and watch the sunset.'],
  ['kilauea_light', 'Kilauea Point Lighthouse', 'kauai', 'b', -159.402, 22.2317, 650, 'Lit in 1913 for ships from Asia, it housed the world’s largest clamshell lens.'],
  ['iao', 'ʻIao Needle', 'maui', 'n', -156.5464, 20.8807, 1500, 'Kukaemoku rises 1,200 feet over the valley where the Battle of Kepaniwai was fought in 1790.'],
  ['dkist', 'Inouye Solar Telescope', 'maui', 'b', -156.256251, 20.706774, 1200, 'At 10,000 feet on Haleakala: the largest solar telescope in the world.'],
  ['nakalele', 'Nakalele Blowhole', 'maui', 'n', -156.58856, 21.02714, 500, 'The spout can blast dozens of feet up. Keep well back; waves here have swept people away.'],
  ['kahakuloa', 'Kahakuloa Head', 'maui', 'n', -156.556, 21.013, 1200, 'Kahakuloa, “the tall lord”: a towering headland beside a tiny old village.'],
  ['honolua', 'Honolua Bay', 'maui', 'n', -156.638, 21.014, 900, 'A marine conservation district, and one of the world’s great right-hand point breaks.'],
  ['molokini', 'Molokini', 'maui', 'n', -156.4963, 20.6331, 1500, 'A crescent of crater rim half sunk in the sea; a marine preserve famed for clear water.'],
  ['black_rock', 'Puʻu Kekaʻa (Black Rock)', 'maui', 'n', -156.69861, 20.93056, 500, 'At sunset a diver lights the torches and leaps, honoring Chief Kahekili’s famous jump.'],
  ['waimoku', 'Waimoku Falls', 'maui', 'n', -156.05663, 20.67878, 900, 'A 400-foot ribbon of water at the head of the Pipiwai Trail, past a bamboo forest.'],
  ['molokai_light', 'Molokaʻi Light', 'molokai', 'b', -156.9697, 21.2095, 700, 'Lit in 1909, the tallest lighthouse in Hawaiʻi at 138 feet, guiding ships through the Kaiwi Channel.'],
  ['kapuaiwa', 'Kapuaiwa Coconut Grove', 'molokai', 'n', -157.03971, 21.09637, 700, 'Planted in the 1860s for Kamehameha V: a thousand coconut palms, said to be one for each of his warriors.'],
  ['kalaupapa', 'Kalaupapa', 'molokai', 'n', -156.98, 21.19, 3500, 'A former settlement for people with Hansen’s disease, where Saint Damien served from 1873.'],
  ['shipwreck', 'Shipwreck Beach', 'lanai', 'n', -156.875, 20.9237, 1200, 'A rusting ship has sat on the reef off this windswept shore for decades.'],
  ['puupehe', 'Puʻu Pehe', 'lanai', 'n', -156.89, 20.734, 700, 'Sweetheart Rock. Legend tells of a young man who leapt from this sea stack after losing his love.'],
  ['keahiakawelo', 'Keahiakawelo', 'lanai', 'n', -156.957, 20.877, 1200, '“The fire of Kawelo”: a moonscape of red earth and wind-scattered boulders.'],
  ['hulihee', 'Huliheʻe Palace', 'hawaii', 'b', -155.994378, 19.639344, 250, 'Built of lava rock in 1838 as a royal retreat; now a museum run by the Daughters of Hawaiʻi.'],
  ['mokuaikaua', 'Mokuʻaikaua Church', 'hawaii', 'b', -155.993713, 19.639615, 250, 'Hawaiʻi’s oldest church (1837), built of lava rock and coral. Its 112-foot steeple tops Kailua-Kona.'],
  ['cook', 'Captain Cook Monument', 'hawaii', 'b', -155.933241, 19.481279, 600, 'Raised in 1874 near where Captain Cook was killed in 1779, on the visit he came back once too often. The bay is a marine life conservation district.'],
  ['puuhonua', 'Puʻuhonua o Honaunau', 'hawaii', 'b', -155.9121, 19.4216, 500, 'A place of refuge: a kapu-breaker who reached these walls was spared.'],
  ['kam_kapaau', 'Kamehameha Statue (Kapaʻau)', 'hawaii', 'b', -155.798374, 20.230081, 150, 'The original 1880 casting: lost in a shipwreck off the Falklands, recovered, and raised near Kamehameha’s birthplace.'],
  ['kam_hilo', 'Kamehameha Statue (Hilo)', 'hawaii', 'b', -155.07688, 19.72081, 150, 'Kamehameha stands over Hilo’s bayfront in Wailoa River State Park.'],
  ['rainbow', 'Rainbow Falls', 'hawaii', 'n', -155.10859, 19.7188, 600, 'Waianuenue: morning sun turns its mist to rainbows. In legend, the goddess Hina lives in the cave behind.'],
  ['akaka', 'ʻAkaka Falls', 'hawaii', 'n', -155.1528, 19.8537, 900, 'A 442-foot plunge into a gorge thick with rainforest.'],
  ['hiilawe', 'Hiʻilawe Falls', 'hawaii', 'n', -155.59916, 20.09778, 1500, 'One of Hawaiʻi’s tallest waterfalls, pouring down the back of Waipiʻo Valley.'],
  ['waipio', 'Waipiʻo Valley', 'hawaii', 'n', -155.595, 20.115, 2000, 'The Valley of the Kings: a royal seat of old, walled by cliffs nearly 2,000 feet high.'],
  ['maunakea', 'Maunakea summit', 'hawaii', 'n', -155.4681, 19.8207, 2500, 'At 13,803 feet: home to telescopes including Keck, Subaru and Gemini.'],
  ['halemaumau', 'Halemaʻumaʻu', 'hawaii', 'n', -155.282, 19.408, 1800, 'Pele’s home: the crater within Kilauea’s summit caldera.'],
  ['kilauea_iki', 'Kilauea Iki', 'hawaii', 'n', -155.2427, 19.4157, 1000, 'In 1959 its lava fountain shot about 1,900 feet high.'],
  ['puuoo', 'Puʻu ʻOʻo', 'hawaii', 'n', -155.106, 19.388, 1500, 'This vent erupted almost nonstop from 1983 to 2018.'],
  ['holei', 'Holei Sea Arch', 'hawaii', 'n', -155.0957, 19.2958, 600, 'Waves carved this arch from young lava cliffs on Kilauea’s south flank.'],
  ['maunaloa', 'Mokuʻaweoweo (Mauna Loa)', 'hawaii', 'n', -155.608, 19.475, 4000, 'Summit caldera of Mauna Loa, Earth’s largest active volcano. It last erupted in 2022.'],
  ['coconut', 'Mokuola (Coconut Island)', 'hawaii', 'n', -155.06832, 19.72916, 400, 'Mokuola, “island of life”: once a place of healing and refuge in Hilo Bay.'],
  ['kalae', 'Ka Lae (South Point)', 'hawaii', 'n', -155.6813, 18.9107, 800, 'The southernmost point of the 50 United States.'],
].map(([id, name, isle, kind, lon, lat, r, blurb]) => ({ id, name, isle, kind, lon, lat, x: 0, z: 0, r, blurb }));
// placed once the map's projection is known (World.init sets it, after this file has loaded). Worked out here at load
// time, every landmark sat on one spot in central Oʻahu: flying over Pearl City "discovered" Mauna Loa and Waimea
// Canyon, and nothing counted at the real places
let placed = false;
export function placeSights() {
  if (placed) return; placed = true;
  for (const s of SIGHTS) { const [x, z] = lonLatToWorld(s.lon, s.lat); s.x = x; s.z = z; }
}
export const SIGHT_BY_ID = new Map(SIGHTS.map(s => [s.id, s]));

const _v = new THREE.Vector3();
export class Sights {
  constructor(game) { placeSights(); this.g = game; this.t = 0; this.passT = 0; this.seenRun = new Set(); this.runId = null; }
  // the sight nearest (x, z) within maxD of it, for naming race checkpoints
  near(x, z, maxD = 400) {
    let best = null, bd = maxD;
    for (const s of SIGHTS) { const d = Math.hypot(s.x - x, s.z - z) - (s.kind === 'n' ? Math.min(s.r, 900) * 0.5 : 0); if (d < bd) { bd = d; best = s; } }
    return best;
  }
  inView(s, y) {
    const cam = this.g.world.camera; _v.set(s.x, y, s.z).project(cam);
    return _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05;
  }
  // close enough, and actually on screen
  sees(s, p) {
    const H = this.g.world.heights, gy = Math.max(0, H.h(s.x, s.z, false)), d = Math.hypot(s.x - p.x, s.z - p.z);
    if (d > s.r) return false;
    if (s.kind === 'b' && Math.hypot(d, Math.max(0, p.y - gy - 30)) > s.r) return false;   // buildings: not from way up high
    return this.inView(s, gy + (s.kind === 'b' ? 10 : 25)) || d < s.r * 0.3;
  }
  update(dt) {
    const g = this.g; if (!dt || !g.player || g.titleOn) return;
    if (g.coach && g.coach.opening()) return;   // not over a first session's welcome and first ride (Punahou School's card came up in the first second)
    this.t -= dt; if (this.t > 0) return; this.t = 0.5;
    const p = g.player.pos, M = g.missions, act = M && M.active, saved = g.save.sights;
    if (act !== this.runId) {
      this.runId = act; this.seenRun.clear();
      if (act && M.st && M.st.ringObjs) for (const r of M.st.ringObjs) if (r.sight) this.seenRun.add(r.sight.id);   // races name these on the checkpoints
    }
    this.passT -= 0.5;
    for (const s of SIGHTS) {
      if (Math.abs(s.x - p.x) > s.r || Math.abs(s.z - p.z) > s.r) continue;
      if (!this.sees(s, p)) continue;
      if (!saved.includes(s.id)) {
        saved.push(s.id); g.persist();
        if (act) { g.addCash(100, 'Landmark: ' + s.name); this.seenRun.add(s.id); this.passT = 8; }
        else { g.addCash(100, null, true); g.ui.sight(s, saved.length, SIGHTS.length); g.audio.discover && g.audio.discover(); }   // the card shows the +$100
        return;
      }
      if (act && !this.seenRun.has(s.id) && this.passT <= 0) { this.seenRun.add(s.id); this.passT = 8; this.callout(s, p); return; }
    }
  }
  // during a job: a word from the radio (story) or a quick note (everything else)
  callout(s, p) {
    const g = this.g, M = g.missions;
    if (M.callout && M.callout(s, this.side(s, p))) return;
    g.ui.toast(`Passing ${s.name}`);
  }
  side(s, p) {
    const v = this.g.player, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz) || 1;
    const ahead = (dx * fx + dz * fz) / d, right = (dx * -fz + dz * fx) / d;
    return ahead > 0.85 ? 'dead ahead' : right > 0 ? 'on your right' : 'on your left';
  }
}
