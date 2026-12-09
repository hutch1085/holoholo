// The Garage: three rides of each kind — Bo's own, plus two more with a different feel and look. Each suits some kinds
// of job: the job hands you its pick when you own it (and gives you back your own ride after), and in free roam you
// ride whichever you like. Rides are bought with cash, and a few are given to you in the story. Upgrades and paint are
// per kind and carry across that kind's rides.
//   stats (1 = Bo's ride): speed (top speed), accel (pick-up), grip / handle (turning), and the specials —
//   off (motorcycle: how much speed it keeps off the road), smooth (how hard bumps hit a fragile load, lower = gentler),
//   steady (helicopter: how much the wind pushes it, lower = steadier), winch (how fast the rescue line works),
//   floats (helicopter: can set down harder on the water), photo (how far out a photo counts), swell (boat: how much
//   the sea throws it about, lower = steadier), comfort (boat: passengers and cargo ride easier).
export const RIDES = {
  bike: [
    { id: 'street', name: 'Street bike', price: 0, blurb: "Bo's all-rounder: quick off the line, nimble in town.", good: 'Everyday riding and races',
      stats: { speed: 1, accel: 1, grip: 1, off: 0.58, smooth: 1 } },
    { id: 'trail', name: 'Trail bike', price: 1800, gift: 'st_1', blurb: 'Long legs and knobby tires: slower on the highway, sure-footed on dirt, grass and steep country roads.', good: 'Country roads and trails',
      stats: { speed: 0.86, accel: 1.06, grip: 1.1, off: 0.9, smooth: 0.85 } },
    { id: 'tourer', name: 'Tourer', price: 2600, blurb: 'Tall screen and saddlebags: the fastest on the highway, and gentle with anything fragile, hot or cold.', good: 'Long deliveries, warm and cold loads',
      stats: { speed: 1.12, accel: 0.92, grip: 0.94, off: 0.5, smooth: 0.55 } },
  ],
  heli: [
    { id: 'tour', name: 'Tour helicopter', price: 0, blurb: "Bo's bird: easy to fly, good at everything.", good: 'Everything',
      stats: { speed: 1, accel: 1, handle: 1, steady: 1, winch: 1, floats: 0, photo: 1 } },
    { id: 'rescue', name: 'Rescue helicopter', price: 5200, gift: 'st_k', blurb: 'Bigger and steadier in the wind, with a quick winch and floats for landing on the water.', good: 'Rescues, sea landings, storms',
      stats: { speed: 0.93, accel: 0.95, handle: 0.95, steady: 0.45, winch: 1.7, floats: 1, photo: 1 } },
    { id: 'skycam', name: 'Sky Cam', price: 3900, gift: 'st_h', blurb: 'Light and quick, with a camera under the nose: photos count from further out.', good: 'Photo tours, races, sightseeing',
      stats: { speed: 1.1, accel: 1.14, handle: 1.15, steady: 1.15, winch: 1, floats: 0, photo: 1.5 } },
  ],
  boat: [
    { id: 'sport', name: 'Kuʻu Lei', price: 0, blurb: "Bo's sport-fisher: fast, and fun in a chop.", good: 'Everything',
      stats: { speed: 1, accel: 1, handle: 1, swell: 1, comfort: 1 } },
    { id: 'work', name: 'Workboat', price: 2400, gift: 'st_n', blurb: 'A cabin and high sides: slower, but it shrugs off big swells and keeps passengers and cargo dry.', good: 'Ferry runs, cargo, rough channels',
      stats: { speed: 0.86, accel: 0.9, handle: 0.92, swell: 0.5, comfort: 1.6 } },
    { id: 'racer', name: 'Race boat', price: 4200, blurb: 'Long, low and loud: the fastest thing on the water — and you feel every wave.', good: 'Races and long crossings',
      stats: { speed: 1.18, accel: 1.15, handle: 1.04, swell: 1.3, comfort: 0.8 } },
  ],
};
export const KIND_NAME = { bike: 'Motorcycle', heli: 'Helicopter', boat: 'Boat' };
export const rideOf = (kind, id) => RIDES[kind].find((r) => r.id === id) || RIDES[kind][0];
const BASE = { bike: 'street', heli: 'tour', boat: 'sport' };

// the save's garage, filled in (older saves, and gifts for chapters already played)
export function garageSave(save) {
  const G = save.garage && typeof save.garage === 'object' ? save.garage : (save.garage = {});
  G.own = G.own && typeof G.own === 'object' ? G.own : {};
  G.ride = G.ride && typeof G.ride === 'object' ? G.ride : {};
  for (const k of Object.keys(RIDES)) {
    G.own[k] = Array.isArray(G.own[k]) ? G.own[k].filter((id) => RIDES[k].some((r) => r.id === id)) : [];
    if (!G.own[k].includes(BASE[k])) G.own[k].unshift(BASE[k]);
    for (const r of RIDES[k]) if (r.gift && save.missions && save.missions[r.gift] && !G.own[k].includes(r.id)) G.own[k].push(r.id);
    if (!G.own[k].includes(G.ride[k])) G.ride[k] = BASE[k];
  }
  if (G.auto === undefined) G.auto = true;
  return G;
}
// the story hands over a ride: true if it's new
export function giftFor(save, missionId) {
  const G = garageSave(save), out = [];
  for (const k of Object.keys(RIDES)) for (const r of RIDES[k]) if (r.gift === missionId && !G.own[k].includes(r.id)) { G.own[k].push(r.id); out.push([k, r]); }
  return out;
}
// which ride a job wants, for one kind of vehicle (null: any)
export function bestRide(m, kind) {
  if (!m) return null;
  const t = m.type, sp = m.special;
  if (kind === 'heli') {
    if (t === 'rescue' || t === 'fire' || m.storm) return 'rescue';
    if (t === 'photo' || t === 'spot' || t === 'race') return 'skycam';
    return 'tour';
  }
  if (kind === 'boat') {
    if (t === 'race') return 'racer';
    if (t === 'ferry' || sp === 'smooth' || sp === 'fragile' || m.storm) return 'work';
    return 'sport';
  }
  if (kind === 'bike') {
    if (m.trail) return 'trail';   // (dirt, red dirt, steep country roads: Garden of the Gods, Waimea Canyon, Ka Lae…)
    if (t === 'race') return 'street';
    if (sp === 'melt' || sp === 'warm' || sp === 'cold' || sp === 'fragile' || sp === 'smooth') return 'tourer';
    return 'street';
  }
  return null;
}
