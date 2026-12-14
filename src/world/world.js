// World: owns renderer/scene, streams regions (terrain, coast, imagery, roads, buildings) by proximity.
import * as THREE from 'three';
import { EnvLight } from './env.js';
import { Grass } from './grass.js';
import { SunShadows } from './shadows.js';
import { P, initProj, fetchPNG, fetchBuf, loadBundle, lonLatToWorld, yieldTask } from '../core.js';
import { Heights } from './heights.js';
import { Imagery } from './imagery.js';
import { RoadNet, RW } from './roads.js';
import { Terrain } from './terrain.js';
import { Water } from './water.js';
import { Sky } from './sky.js';
import { Buildings } from './buildings.js';
import { Vegetation } from './vegetation.js';
import { Structures } from './structures.js';
import { Landmarks, landmarkBare } from './landmarks.js';
import { Piers } from './piers.js';
import { Breakwaters } from './breakwaters.js';
import { Inland } from './inland.js';
import { Punahou } from './punahou.js';
import { Waikiki } from './waikiki.js';
import { Signs } from './signs.js';
import { Tutu } from './tutu.js';
import { Hanalani } from './hanalani.js';
import { Cats } from './cats.js';
import { UH } from './uh.js';
import { Barriers } from './barriers.js';
import { approachRails } from './rails.js';
import { Sites } from './sites.js';
import { loadArt } from './art.js';
import { Streets } from './streets.js';
import { RoadMarks } from './roadmarks.js';
import { Places } from './places.js';
import { Skyline } from './skyline.js';
import { WindFarms } from './windfarms.js';
import { Lahaina } from './lahaina.js';
// Harbour fills the OSM coastline leaves as open water (their roads, car parks and buildings sat on the sea floor).
// Outline [lat, lon] traced from the fill's own parking aisles, plus the stalls either side.
const LAND_FILLS = [
  // Heʻeia Kea small boat harbor car park, Kāneʻohe Bay — the prologue's first stop
  [[21.442926, -157.81148], [21.443747, -157.810329], [21.44381, -157.809983], [21.442792, -157.810137], [21.442524, -157.810511], [21.442238, -157.810953]],
];

// each region's islands: name, then west/south/east/north in degrees with about 3 km to spare (World.isleDist, islandAt)
const ISLES = {
  kauai: [['Kauaʻi', -159.82, 21.84, -159.26, 22.27], ['Niʻihau', -160.28, 21.74, -160.02, 22.05], ['Kaʻula', -160.58, 21.62, -160.50, 21.69]],   // (Niʻihau with Lehua)
  oahu: [['Oʻahu', -158.32, 21.22, -157.61, 21.75]],
  maui: [['Molokaʻi', -157.35, 21.02, -156.67, 21.25], ['Lanaʻi', -157.10, 20.69, -156.77, 20.96], ['Maui', -156.73, 20.54, -155.94, 21.07], ['Kahoʻolawe', -156.73, 20.47, -156.50, 20.64]],   // (Maui with Molokini)
  hawaii: [['Hawaiʻi Island', -156.10, 18.87, -154.77, 20.31]],
};
export class World {
  constructor(canvas) {
    this.P = P;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    // 'postcard' grade, folded into every material's tone-mapping step (no extra full-screen pass on phones):
    // ACES shoulder, a touch more saturation, warm highlights and teal shadows, a gentle S-curve
    const TM = THREE.ShaderChunk.tonemapping_pars_fragment, CUSTOM = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
    if (TM.includes(CUSTOM)) {
      THREE.ShaderChunk.tonemapping_pars_fragment = TM.replace(CUSTOM, `vec3 CustomToneMapping( vec3 color ) {
        vec3 c = ACESFilmicToneMapping( color );
        float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
        c = mix( vec3( l ), c, mix( 1.03, 1.14, smoothstep( 0.06, 0.35, l ) ) );   // less push in the darks: dark greens stay green
        // split-tone proportional to the colour (an absolute offset turned dark grass and asphalt teal-black)
        c *= 1.0 + vec3( 0.045, 0.014, -0.035 ) * smoothstep( 0.3, 1.0, l ) + vec3( -0.035, 0.008, 0.05 ) * ( 1.0 - smoothstep( 0.0, 0.3, l ) );
        c = clamp( c, 0.0, 1.0 );
        return mix( c, c * c * ( 3.0 - 2.0 * c ), 0.1 );
      }`);
      renderer.toneMapping = THREE.CustomToneMapping;
    } else renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.3, 300000);
    this.heights = new Heights();
    this.regions = {}; this.nets = {}; this.loading = new Set(); this.bldReady = new Set();
    // footprints the map data still has that aren't there (or are drawn another way): houses under the 2018 lava, the
    // Skyline's stations (drawn up on the guideway), Lahaina's burned blocks
    this.goneFns = []; this.gone = (x, z) => { for (const f of this.goneFns) if (f(x, z)) return true; return false; };
    // open-air ballparks the map outlines whole, field and all, as one roofless "building": drawn, it was a 10 m drum
    // over the diamond (Les Murakami Stadium at UH Mānoa). The grandstand is its own footprint and stays.
    // (places are worked out on first use: the map projection isn't known until init() has read meta.json)
    // (and no trees on the diamond: the photo's green outfield had them planted on it once the drum was gone)
    // (and, from the NAIP check of the large footprints the 2025 photo shows no roof on: three more football fields the map
    // has as buildings — one in Kailua, two side by side in Kāneʻohe — and a long-gone building near Kahuku; noGrow keeps the fields clear)
    // (and three roofless historic sites the map has as 11–13 m buildings: Puʻu o Mahuka Heiau above Waimea — a stone
    // enclosure, grass inside — and the overgrown, earth-covered Batteries Hasebrouck and Jackson at Fort Kamehameha;
    // and beside the gone one near Kahuku, three more of the same demolished site — bare dirt, rubble rows, an overgrown
    // pad in the 2022 aerials — that stood as 10–15 m boxes)
    for (const [lo, la, r] of [[-157.8159, 21.2931, 75], [-157.71372, 21.33795, 55], [-157.78986, 21.38776, 55], [-157.79187, 21.38970, 55], [-157.96081, 21.69596, 0],
      [-158.05908, 21.64144, 30], [-157.96122, 21.32508, 0], [-157.95615, 21.31864, 0], [-157.96178, 21.69613, 0], [-157.96271, 21.69654, 0], [-157.96057, 21.69700, 0]]) {
      let s = null; const at = () => (s ||= lonLatToWorld(lo, la));
      this.goneFns.push((x, z) => { const c = at(); return Math.abs(x - c[0]) < 12 && Math.abs(z - c[1]) < 12; });
      if (r) (this.noGrow ||= []).push((x, z) => { const c = at(); return Math.abs(x - c[0]) < r && Math.abs(z - c[1]) < r && Math.hypot(x - c[0], z - c[1]) < r; });
    }
    // bare ground nothing tall grows on: Molokini, a sunken tuff crater with grass and ʻilima on its rim and no trees
    { let m = null; (this.noGrow ||= []).push((x, z) => { m ||= lonLatToWorld(-156.4963, 20.6331); return Math.abs(x - m[0]) < 650 && Math.abs(z - m[1]) < 650 && Math.hypot(x - m[0], z - m[1]) < 650; }); }   // (worked out on first use, once the projection is known: computed here it was never anywhere near Molokini)
    this.noGrow.push(landmarkBare);   // (Punchbowl's stair and courts)
    this.quality = 2;
  }
  async init(onStage) {
    onStage && onStage('Reading the map of Hawaiʻi…');
    const [meta, mis, pois, story] = await Promise.all(['meta.json', 'missions.json', 'pois.json', 'story.json'].map(f => fetch('data/' + f).then(r => { if (!r.ok) throw new Error(f); return r.json(); })));
    // the story campaign and the relay jobs live in their own file; relay jobs join the side-job list
    Object.assign(mis.chars, story.chars); mis.story = story.story; mis.missions = mis.missions.concat(story.multi);
    this.meta = meta; this.missionData = mis; this.pois = pois; this.places = new Places();   // named parks, beaches, campuses… for the GPS (loads in the background)
    initProj(meta.proj);
    for (const f of LAND_FILLS) this.heights.landPatch(f.map(([lat, lon]) => lonLatToWorld(lon, lat)));
    // sea-level basins the coastline data missed (Ala Wai and Hawaiʻi Kai marinas, Maʻalaea, Honokōhau…), built offline from the map's water
    this.fillsP = fetch('data/water_fills.json').then(r => r.ok ? r.json() : []).then(F => { for (const f of F) this.heights.waterPatch(f.p, f.h || []); }).catch(() => {});
    let ground = 'satellite'; try { ground = (JSON.parse(localStorage.getItem('holoholo_save_v1')) || {}).settings.ground || ground; } catch (e) { /* first run */ }
    this.imagery = new Imagery(meta, ground);
    onStage && onStage('Raising the islands…');
    const coarse = await fetchPNG('data/' + meta.coarse_file, meta.sizes[meta.coarse_file]);
    this.heights.addCoarse(meta, coarse);
    await this.imagery.loadPack('img11');
    this.terrain = new Terrain(this);
    this.img14 = new Map((this.meta.img14 || []).map(p => [p.name, p])); this.imgT = 0;
    this.imagery.onPack = (name) => {   // sharper imagery arrived: recompose the terrain it covers
      const p = this.img14.get(name); if (p) { this.terrain.invalidate(p.b); return; }
      const k = name.split('_')[1]; if (k && this.meta.regions[k]) this.terrain.invalidate(this.meta.regions[k].bounds);
    };
    this.terrain.setRoots(Object.values(meta.regions).map(r => r.bounds));
    onStage && onStage('Painting the towns…');
    try { this.art = await loadArt(this.quality, this.renderer.capabilities.getMaxAnisotropy()); } catch (e) { console.warn('art failed', e); this.art = null; }
    this.terrain.setGround(this.art);
    this.water = new Water(this);
    // snorkel spots: the reef photographed from the air at 0.6 m (USDA NAIP 2021–22, public domain), sea only, colour-matched
    // to the Sentinel imagery around it. Hanauma's reef was one flat blue at 10 m. Loaded near the player, dropped when far
    this.reefs = (meta.reefs || []).map(r => ({ ...r, bmp: null, busy: false })); this.reefT = 0;
    try { this.bwData = meta.sizes['breakwaters.json'] ? JSON.parse(new TextDecoder().decode(await fetchBuf('data/breakwaters.json', meta.sizes['breakwaters.json']))) : null; } catch (e) { console.warn('breakwaters', e); this.bwData = null; }
    this.sky = new Sky(this); this.env = new EnvLight(this.renderer, this.sky);
    this.buildings = new Buildings(this); this.landmarks = new Landmarks(this); this.sites = new Sites(this, mis);
    this.pierGroup = this.pierGroup || new THREE.Group(); this.pierGroup.name = 'piers';
    this.inland ||= {}; this.inlandGroup ||= new THREE.Group(); this.inlandGroup.name = 'inland-water';
    this.punahou ||= new Punahou(this);   // Punahou School during Carnival: where the story starts
    this.waikiki ||= new Waikiki(this);   // Waikīkī beach dressing: towers, canoes, umbrellas, torches
    this.signs ||= new Signs(this);       // storefront signs: real shop names, invented local shops
    this.tutu ||= new Tutu(this);         // Tutu's house in Kāneʻohe, where chapter 1 lands
    this.hanalani ||= new Hanalani(this); // Hanalani Schools in Mililani, where chapter 2 picks up Cousin Hiʻilei
    this.cats ||= new Cats(this);         // the Lānaʻi Cat Sanctuary, and its cats
    this.uh ||= new UH(this);             // the University of Hawaiʻi at Manoa
    this.barriers ||= new Barriers(this); // freeway barriers: on and off at the ramps
    this.windfarms ||= new WindFarms(this);   // every wind turbine in the islands, turning into the trades
    this.structGroup = new THREE.Group(); this.structGroup.name = 'structures'; this.structT = 0;
    this.skyline = new Skyline(this); await this.skyline.load(); this.goneFns.push((x, z) => this.skyline.dist(x, z) < 12);   // Honolulu's rail
    this.lahaina = new Lahaina(this); if (await this.lahaina.load()) this.fate = (x, z, a, b) => this.lahaina.fate(x, z, a, b);   // Lahaina, three years on
    this.veg = new Vegetation(this); this.streets = new Streets(this); this.grass = new Grass(this); this.roadMarks = new RoadMarks(this);
    // town streets and trees are planted as each close terrain tile is painted
    this.onCompose = (n, ctx, px) => { if (n.z !== 16) return; if (this.art) this.veg.plant(n, ctx, px); this.streets.plant(n); };
    const s = this.scene;
    s.add(this.sky.dome, this.sky.sun, this.sky.hemi, this.terrain.group, this.structGroup, this.water.mesh, this.sky.clouds, this.buildings.group, this.veg.group, this.streets.group, this.landmarks.group, this.sites.group, this.pierGroup, this.inlandGroup, this.punahou.group, this.waikiki.group, this.signs.group, this.tutu.group, this.hanalani.group, this.cats.group, this.uh.group, this.barriers.group, this.skyline.group, this.lahaina.group, this.windfarms.group);
    s.fog = this.sky.fog;
    this.shadows = new SunShadows(this);
    this.sky.seedClouds(this.heights, Object.entries(meta.regions).map(([k, r]) => ({ k, b: r.bounds })), this.quality ?? 2);
  }
  // switch the ground imagery style live: drop the old packs, fetch the new ones for what's loaded, repaint the terrain
  async setGround(style) {
    if (!this.imagery.setStyle(style)) return;
    await this.imagery.loadPack('img11');
    for (const k in this.regions) this.imagery.loadPack('img13_' + k);
    for (const k in this.meta.regions) this.terrain.invalidate(this.meta.regions[k].bounds);
  }
  roadNets() { return Object.values(this.nets); }
  inTunnelCut(x, z, y) { for (const net of this.roadNets()) if (net.structs && net.structs.inCut(x, z, y)) return true; return false; }
  // what a boat's hull can't pass besides land and shallows: pier decks and the boats tied up at them, and breakwaters
  // (for the sea router; the boat itself tests the same in Boat.blocked)
  // anything a hull can't pass within r metres of (x, z): a boat put down there would be stuck
  // before a boat is put in the water: the harbour's mission sets and its moored hulls built now, not one 1 km cell a
  // frame over the next second or two (on a busy machine Lahaina's whale-watch boat was placed on a hull that wasn't
  // there yet, and couldn't move)
  harbourReady(x, z) {
    if (this.sites && this.sites.buildNear) this.sites.buildNear(x, z, 450);
    const r = this.regionAt(x, z, 2000), n = r ? this.nets[r] : null, P = n && n.piers;
    if (P && P.update) for (let i = 0; i < 20; i++) P.update({ x, z });
  }
  boatSolidNear(x, z, r) {
    if (this.boatSolid(x, z)) return true;
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.2832; if (this.boatSolid(x + Math.cos(a) * r, z + Math.sin(a) * r)) return true; }
    return false;
  }
  boatSolid(x, z) {
    const r = this.regionAt(x, z, 2000), n = r ? this.nets[r] : null;
    if (n && ((n.piers && n.piers.hits(x, z, 0.6)) || (n.bw && n.bw.hits(x, z)))) return true;
    // a mission set's props out on the water (a harbour set's moored boats): Kaunakakai's GPS line ran straight through
    // one, and the boat that followed it was stuck against it at the start of Chapter 1's crossing
    return !!(this.sites && this.sites.collide(x, z, 1.2, 0.5));
  }
  regionAt(x, z, margin = 0) {
    for (const k in this.meta.regions) { const b = this.meta.regions[k].bounds; if (x > b[0] - margin && x < b[2] + margin && z > b[1] - margin && z < b[3] + margin) return k; }
    return null;
  }
  // how far (m) to the nearest island of region k (0 when on one): the pre-load in streamRegions measures to these and not
  // to the region's one rectangle (v83: Maui Nui's, round Molokaʻi to Maui and the channels between, reaches to about
  // 16 km from Punahou, so every Honolulu start downloaded all of Maui, 7 MB, while the title screen was up)
  isleBox() {
    return (this.isleBoxes ||= Object.fromEntries(Object.entries(ISLES).map(([r, bs]) => [r, bs.map(([name, w, s, e, n]) => {
      const p = [lonLatToWorld(w, s), lonLatToWorld(e, s), lonLatToWorld(w, n), lonLatToWorld(e, n)];
      const b = [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
      return { name, b, cx: (b[0] + b[2]) / 2, cz: (b[1] + b[3]) / 2 };
    })])));
  }
  isleDist(k, x, z) {
    const B = this.isleBox()[k];
    if (!B) return this.regionDist(k, x, z);
    let d = Infinity;
    for (const { b } of B) d = Math.min(d, Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3])));
    return d;
  }
  // the island at (x, z) by name, or null out at sea (v84: arriving on Molokaʻi said "Welcome to Maui Nui", the region)
  islandAt(x, z) {
    let best = null, bd = Infinity;
    for (const k in this.isleBox()) for (const I of this.isleBox()[k]) {
      const b = I.b; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
      const d = Math.hypot(x - I.cx, z - I.cz); if (d < bd) { bd = d; best = I.name; }   // (where two boxes overlap, the nearer middle)
    }
    return best;
  }
  regionDist(k, x, z) { const b = this.meta.regions[k].bounds; const dx = Math.max(b[0] - x, 0, x - b[2]), dz = Math.max(b[1] - z, 0, z - b[3]); return Math.hypot(dx, dz); }
  async loadRegion(k, onStage) {
    if (this.regions[k] || this.loading.has(k)) return;
    this.loading.add(k);
    const m = this.meta, r = m.regions[k], sz = m.sizes;
    try {
      onStage && onStage('Streaming ' + ({ oahu: 'Oʻahu', kauai: 'Kauaʻi & Niʻihau', maui: 'Maui Nui', hawaii: 'Hawaiʻi Island' }[k]) + '…');
      // buildings stream in behind the terrain, roads and imagery the game needs to start
      const bldP = loadBundle('data/bld_' + k + '.png', sz['bld_' + k + '.png']);
      const [terr, coast, roads, , inl, det] = await Promise.all([
        fetchPNG('data/' + r.terr.file, r.terr.bytes),
        loadBundle('data/coast_' + k + '.png', sz['coast_' + k + '.png']),
        loadBundle('data/roads_' + k + '.png', sz['roads_' + k + '.png']),
        this.imagery.loadPack('img13_' + k),
        fetch('data/inland_' + k + '.json').then(r => r.ok ? r.json() : null).catch(() => null),
        sz['detail_' + k + '.png'] ? fetchPNG('data/detail_' + k + '.png', sz['detail_' + k + '.png']).catch(() => null) : null,
        this.beachesP ||= fetch('data/beaches.json').then(r => r.ok ? r.json() : null).catch(() => null),
        this.roadsOffP ||= fetch('data/roads_off.json').then(r => r.ok ? r.json() : null).catch(() => null),
        k === 'hawaii' ? (this.craterP ||= fetch('data/crater_kilauea.json').then(r => r.ok ? r.json() : null).catch(() => null)) : null,
      ]);
      if (k === 'hawaii') { const c = await this.craterP; if (c) this.heights.addCrater(c); }   // (before anything is built on the ground)
      if (k === 'hawaii' && !this.lava18) {   // the 2018 flow over Leilani Estates and Kapoho: the footprint data still had the houses it buried
        const L = await (this.lavaP ||= fetch('data/lava2018.json').then(r => r.ok ? r.json() : null).catch(() => null));
        if (L) {
          const m = new Uint8Array(L.nx * L.nz); L.rows.forEach((runs, j) => { for (let q = 0; q < runs.length; q += 2) m.fill(1, j * L.nx + runs[q], j * L.nx + runs[q] + runs[q + 1]); });
          this.lava18 = L; const lava = (x, z) => { const i = Math.floor((x - L.x0) / L.cx), j = Math.floor((z - L.z0) / L.cz); return i >= 0 && j >= 0 && i < L.nx && j < L.nz && m[j * L.nx + i] === 1; };
          this.goneFns.push(lava); (this.noGrow ||= []).push(lava);   // (and nothing has grown back on it yet but the odd fern)
        }
      }
      if (!this.beaches) this.beaches = await this.beachesP;   // beaches and sand: painted as sand in the terrain (terrain.js)
      this.heights.addFine(k, r, terr);
      this.heights.addCoast(coast); await this.heights.seaClampAsync();
      await this.fillsP;   // (docks over a basin need the basin to be water first)
      const off = await this.roadsOffP;
      const net = new RoadNet(k, roads, off && off[k]);   // (less the drives that run inside parking garages)
      if (k === 'hawaii' && this.lava18) for (const e of this.lava18.roadsOff) if (e < net.ea.length) { net.ea[e] = -1; net.eb[e] = -1; net.ef[e] |= 8; }   // (and the roads under the 2018 flow)
      if (det) this.heights.addDetail(det, net, RW);   // ≈9 m ground for the showpieces (before anything is set on it)
      if (this.heights.crater && k === 'hawaii') {     // the stretches of Crater Rim Drive and the trails that fell into Halemaʻumaʻu in 2018
        const H = this.heights, C = H.crater;
        for (const e of net.query(C.x0, C.z0, C.x1, C.z1)) {
          const s = net.es[e], np = net.np[e]; let gone = false;
          for (let i = 0; i < np && !gone; i++) gone = H.craterDelta(net.xy[(s + i) * 2], net.xy[(s + i) * 2 + 1]) < -4;
          if (gone) { net.ea[e] = -1; net.eb[e] = -1; net.ef[e] |= 8; }
        }
      }
      this.heights.fillRoadGaps(net, RW);              // roads never have a hole of sea in them (the coastline mask's slivers)
      this.heights.quays(net, (x, z) => this.onBeach(x, z));   // harbour moles and causeways stand up out of the water
      // lakes, reservoirs, rivers and streams: levels and beds first (bridges and docks are built over the beds)
      if (inl) { const w = new Inland(inl, this.heights); await w.prepare(net); this.inland[k] = w; (this.inlandGroup ||= new THREE.Group()).add(w.group); }
      await this.heights.shoreSpikesAsync();
      await this.heights.benchRoads(net, RW, yieldTask);   // road beds cut into the hillsides (before bridges, buildings and trees are set on the ground)
      net.structs = new Structures(net, this.heights, P, (x, z) => this.inlandWet(x, z));   // (bridges clear the rivers and lakes they cross)
      net.piers = new Piers(net, this.heights); (this.pierGroup ||= new THREE.Group()).add(net.piers.group);   // harbour docks: decks on pilings, not stripes on the seabed
      if (this.bwData) { net.bw = new Breakwaters(this.bwData.filter(b => b.reg === k), this.heights); this.heights.addBreakwaters(net.bw); this.pierGroup.add(net.bw.group); }   // rubble breakwaters and moles
      if (this.barriers) this.barriers.add(approachRails(net, this.heights, (x, z) => this.inlandWet(x, z)), 1);   // W-beam rail where a bridge's approach runs along water or a drop
      net.marksZ = () => this.terrain.maxZ;   // the finest leaves leave lane markings to RoadMarks (crisp geometry near the camera)
      this.nets[k] = net; if (this.roadMarks) this.roadMarks.cx = 1e9;
      bldP.then(bld => { this.buildings.addRegion(k, bld); this.terrain.invalidate(r.bounds, 15); }).catch(e => console.error('buildings failed', k, e)).finally(() => this.bldReady.add(k));
      this.regions[k] = true;
      this.water.invalidate();
      this.terrain.invalidate(r.bounds);
    } catch (e) { console.error('region load failed', k, e); }
    this.loading.delete(k);
  }
  // where a reef photo is drawn (its alpha), at most 256 px a side, for the water's clear-water term: by the photo's whole
  // rectangle, the clear water also bared the base imagery's navy in the deep pockets the photo leaves out (a dark band off
  // Kahaluʻu's drop-off, the bay behind Tunnels' reef)
  reefMask(bmp) {
    try {
      const k = Math.min(1, 256 / Math.max(bmp.width, bmp.height)), w = Math.max(2, Math.round(bmp.width * k)), h = Math.max(2, Math.round(bmp.height * k));
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(bmp, 0, 0, w, h);
      const px = c.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) a[i] = px[i * 4 + 3];
      const t = new THREE.DataTexture(a, w, h, THREE.RedFormat, THREE.UnsignedByteType);
      t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true;   // (one byte a texel: rows aren't 4-byte aligned)
      return t;
    } catch (e) { return null; }
  }
  streamRegions(x, z, dt = 0) {
    this.reefT -= dt;
    if (this.reefT <= 0 && this.reefs && this.reefs.length) {
      this.reefT = 1;
      for (const r of this.reefs) {
        const b = r.b, d = Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3]));
        if (d < 4000 && !r.bmp && !r.busy) {
          r.busy = true;
          const half = this.quality === 0 && r.w * r.h > 1.2e6;   // (phones: decoded at half size, a quarter of the memory)
          fetchBuf('data/' + r.file, r.bytes).then(buf => createImageBitmap(new Blob([buf], { type: 'image/webp' }), half ? { resizeWidth: Math.round(r.w / 2), resizeHeight: Math.round(r.h / 2), resizeQuality: 'medium' } : {}))
            .then(bmp => { r.bmp = bmp; r.busy = false; r.mask = r.mask || this.reefMask(bmp); this.terrain.invalidate(r.b); }).catch(e => { console.warn('reef', r.name, e); r.busy = false; r.failed = true; });
        } else if (d > 9000 && r.bmp) { const bm = r.bmp; r.bmp = null; setTimeout(() => bm.close && bm.close(), 4000); }
      }
    }
    for (const k in this.meta.regions) if (!this.regions[k] && !this.loading.has(k) && this.isleDist(k, x, z) < 32000) this.loadRegion(k);
    // 9 m/px imagery packs (one per z10 cell) follow the player
    this.imgT -= dt;
    if (this.imgT <= 0 && this.quality >= 1) {
      this.imgT = 1;
      for (const p of this.img14.values()) {
        if (this.imagery.packs.has(p.name)) continue;
        const b = p.b, dx = Math.max(b[0] - x, 0, x - b[2]), dz = Math.max(b[1] - z, 0, z - b[3]);
        if (Math.hypot(dx, dz) < 6000) this.imagery.loadPack(p.name);
      }
    }
  }
  drawReefs(ctx, b0, b1, size, px) {   // into a terrain tile's texture, before relief, roads and buildings
    if (!this.reefs) return;
    const s = px / size;
    for (const r of this.reefs) {
      const B = r.b; if (!r.bmp || B[2] <= b0 || B[0] >= b0 + size || B[3] <= b1 || B[1] >= b1 + size) continue;
      const x0 = Math.max(B[0], b0), z0 = Math.max(B[1], b1), x1 = Math.min(B[2], b0 + size), z1 = Math.min(B[3], b1 + size);
      const kx = r.bmp.width / (B[2] - B[0]), kz = r.bmp.height / (B[3] - B[1]);
      try { ctx.drawImage(r.bmp, (x0 - B[0]) * kx, (z0 - B[1]) * kz, (x1 - x0) * kx, (z1 - z0) * kz, (x0 - b0) * s, (z0 - b1) * s, (x1 - x0) * s, (z1 - z0) * s); } catch (e) { /* closed meanwhile */ }
    }
  }
  // inland water under (x, z) — a lake / reservoir / river polygon, or a stream within pad metres; null when dry
  // on the pavement of a drivable road (not a bridge overhead or a tunnel underfoot)? for props and people set out on foot
  onPavement(x, z, pad = 0, twPad = 0) {   // (twPad: more clearance beside a divided road's carriageway — a highway's clear zone)
    for (const rn of this.roadNets()) for (const f of rn.query(x - 15 - twPad, z - 15 - twPad, x + 15 + twPad, z + 15 + twPad)) {
      if (rn.ea[f] < 0 || rn.ec[f] > 6 || (rn.ef[f] & 3)) continue;
      const w = (rn.ew ? rn.ew[f] : RW[rn.ec[f]]) / 2 + pad + (twPad && rn.tw && rn.tw[f] ? twPad : 0), s = rn.es[f], np = rn.np[f], xy = rn.xy;
      for (let i = 0; i < np - 1; i++) {
        const ax = xy[(s + i) * 2], az = xy[(s + i) * 2 + 1], dx = xy[(s + i + 1) * 2] - ax, dz = xy[(s + i + 1) * 2 + 1] - az, l2 = dx * dx + dz * dz || 1e-9;
        let t = ((x - ax) * dx + (z - az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = ax + dx * t - x, ez = az + dz * t - z; if (ex * ex + ez * ez < w * w) return true;
      }
    }
    return false;
  }
  // how far (m) from (x, z) to the nearest edge of a drivable road at ground level, looking out to max metres (Infinity
  // when none is that close): the same roads onPavement means (v85: trees size their crowns to the verge by it)
  roadEdgeDist(x, z, max = 10) {
    let best = Infinity;
    for (const rn of this.roadNets()) for (const f of rn.query(x - max - 1, z - max - 1, x + max + 1, z + max + 1)) {
      if (rn.ea[f] < 0 || rn.ec[f] > 6 || (rn.ef[f] & 3)) continue;
      const w = (rn.ew ? rn.ew[f] : RW[rn.ec[f]]) / 2, s = rn.es[f], np = rn.np[f], xy = rn.xy;
      for (let i = 0; i < np - 1; i++) {
        const ax = xy[(s + i) * 2], az = xy[(s + i) * 2 + 1], dx = xy[(s + i + 1) * 2] - ax, dz = xy[(s + i + 1) * 2 + 1] - az, l2 = dx * dx + dz * dz || 1e-9;
        let t = ((x - ax) * dx + (z - az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(ax + dx * t - x, az + dz * t - z) - w; if (d < best) best = d;
      }
    }
    return best;
  }
  inlandWet(x, z, pad = 0) { for (const k in this.inland) { const w = this.inland[k].wet(x, z, pad); if (w) return w; } return null; }
  resize(w, h) { this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.userData.vw = w; this.camera.userData.vh = h; this.camera.updateProjectionMatrix(); }   // (vw/vh: the view's size for per-frame code, without reading the DOM every frame)
  setQuality(q) {
    this.quality = q; if (this.sky && this.sky.setCloudQuality) this.sky.setCloudQuality(q); this.terrain.setQuality(q); this.buildings.setQuality(q); this.veg.setQuality(q); this.streets.setQuality(q); this.grass.setQuality(q); if (this.shadows) this.shadows.setQuality(q);
    // render resolution: starts sharp, then Game.adapt() trades pixels for frame rate between these bounds
    const dev = window.devicePixelRatio || 1;
    this.dprMin = Math.min(dev, [0.8, 0.9, 1.0, 1.1][q]); this.dprMax = Math.min(dev, [1.6, 1.8, 2.0, 2.4][q]);
    this.dpr = 0; this.setDPR(Math.min(this.dprMax, [1.25, 1.4, 1.6, 1.9][q]));
  }
  setDPR(d) { d = Math.max(this.dprMin, Math.min(this.dprMax, Math.round(d * 20) / 20)); if (d === this.dpr) return false; this.dpr = d; this.renderer.setPixelRatio(d); return true; }
  update(dt, focus, timeFlow) {
    const cam = this.camera.position;
    this.streamRegions(focus.x, focus.z, dt);
    this.sky.update(dt, cam, timeFlow); this.env.update(dt); this.shadows.update(dt, focus);
    this.terrain.update(cam); this.grass.update(dt, cam);
    this.water.update(dt, cam);
    this.water.u.uSunDir.value.copy(this.sky.sunDir); this.water.u.uSunColor.value.copy(this.sky.sun.color).multiplyScalar(Math.min(1.2, this.sky.sun.intensity / 2.5));
    { // terrain skylight from opposite the sun (see terrain.js): bluish, gone at night
      const S = this.sky.sunDir, tu = this.terrain.uniforms, l = Math.hypot(S.x, S.z) || 1, day = THREE.MathUtils.clamp((S.y + 0.02) / 0.2, 0, 1) * (1 - this.sky.night);
      tu.uFillDir.value.set(-S.x / l * 0.8, 0.6, -S.z / l * 0.8);
      tu.uFillC.value.copy(this.sky.hemi.color).multiplyScalar(this.sky.hemi.intensity * 0.55 * day);
    }
    this.water.u.uSkyZ.value.copy(this.sky.zenith); this.water.u.uSkyH.value.copy(this.sky.horizon); this.water.u.uNight.value = this.sky.night;
    this.water.u.uMoon.value.copy(this.sky.u.uMoon.value); this.water.u.uMoonVis.value = this.sky.u.uMoonVis.value * (0.35 + 0.65 * Math.sin(Math.PI * this.sky.moonAge));   // brighter path near full moon
    this.buildings.update(dt, cam, focus); this.landmarks.update(dt, focus); this.sites.update(dt, focus);
    for (const k in this.nets) { const n = this.nets[k]; if (n && n.piers) { n.piers.boatR = [420, 650, 900][this.quality] ?? 900; n.piers.update(focus); } if (n && n.bw) n.bw.update(focus); }
    for (const k in this.inland) this.inland[k].update(dt, focus);
    this.punahou.update(dt, focus);
    this.waikiki.update(dt, focus);
    this.signs.update(dt, focus);
    this.tutu.update(dt, focus);
    this.hanalani.update(dt, focus);
    this.cats.update(dt, focus);
    this.uh.update(dt, focus);
    this.barriers.update(dt, focus);
    this.skyline.update(dt, focus); this.lahaina.update(dt, focus); this.windfarms.update(dt, focus);
    // structures: build meshes nearest-first within a frame budget; refresh terrain cut-outs at 4 Hz
    const R = 2290 * this.terrain.split + 2500;
    for (const net of this.roadNets()) if (net.structs) net.structs.update(cam, this.structGroup, R, 4);
    this.structT -= dt;
    if (this.structT <= 0) {
      this.structT = 0.25;
      const cuts = [];
      for (const net of this.roadNets()) if (net.structs) net.structs.nearCuts(cam.x, cam.z, cuts);
      cuts.sort((a, b) => a[0] - b[0]);
      this.terrain.setCuts(cuts.slice(0, 16).map(a => a[1]));
    }
    this.veg.update(dt, cam); this.streets.update(dt, cam); this.roadMarks.update(focus);
  }
  render() { this.renderer.render(this.scene, this.camera); }
  ll(lon, lat) { return lonLatToWorld(lon, lat); }
  // on a mapped beach (beaches.json: rings in decimetres)?
  onBeach(x, z) {
    const B = this.beaches; if (!B) return false;
    if (!this._bb) { this._bb = []; for (const k in B) if (Array.isArray(B[k])) for (const p of B[k]) { let x0 = 1e18, z0 = 1e18, x1 = -1e18, z1 = -1e18; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } this._bb.push([x0 / 10, z0 / 10, x1 / 10, z1 / 10, p]); } }
    const X = x * 10, Z = z * 10;
    for (const [x0, z0, x1, z1, p] of this._bb) {
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      let c = false; for (let a = 0, b = p.length - 2; a < p.length; b = a, a += 2) { const za = p[a + 1], zb = p[b + 1]; if ((za > Z) !== (zb > Z) && X < (p[b] - p[a]) * (Z - za) / (zb - za) + p[a]) c = !c; }
      if (c) return true;
    }
    return false;
  }
}
