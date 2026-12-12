// The coach: step-by-step lessons for the bike, the boat, the helicopter, getting around and the extras.
// A card near the top of the screen says what to do next — worded for whatever you're playing with (touch, keyboard
// or gamepad) — and ticks each step off once you've actually done it. A new player gets each lesson the first time it's
// needed (the opening chapter hands out the bike, the boat and the helicopter in turn); anyone can replay them from
// MENU › How to play, and MENU › Settings › Lessons & tips turns the automatic ones off.

import { appEnv, installApp } from './app.js';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------- pictures for the card: the stick, keys, gamepad buttons, on-screen buttons, little icons ----------
const SV = (body) => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const KNOB = { up: [24, 14], down: [24, 34], mid: [24, 24], lr: [24, 24] };
function stick(dir) {
  const [x, y] = KNOB[dir];
  let extra = '';
  if (dir === 'up') extra = '<path d="M19 7l5-4 5 4"/>';
  else if (dir === 'down') extra = '<path d="M19 41l5 4 5-4"/>';
  else if (dir === 'lr') extra = '<path d="M7 19l-4 5 4 5M41 19l4 5-4 5"/>';
  else extra = '<circle cx="24" cy="24" r="12" stroke-dasharray="3 4" opacity=".6"/>';   // let go: the knob springs back to the middle
  return SV(`<circle cx="24" cy="24" r="17" opacity=".7" stroke-width="3"/>${extra}<circle cx="${x}" cy="${y}" r="7.5" fill="currentColor" stroke="none"/>`);
}
const keys = (...k) => `<span class="ckeys">${k.map((x) => `<kbd>${esc(x)}</kbd>`).join('')}</span>`;
const pad = (b) => `<span class="cpad">${esc(b)}</span>`;
const btn = (t) => `<span class="cbtn">${esc(t)}</span>`;
const ICON = {
  act: '<span class="cact"><i></i></span>',
  drag: SV('<circle cx="24" cy="27" r="6" fill="currentColor" stroke="none"/><path d="M6 27h9M33 27h9M6 27l4-4M6 27l4 4M42 27l-4-4M42 27l-4 4M24 9v8M24 9l-4 4M24 9l4 4"/>'),
  mouse: SV('<rect x="15" y="7" width="18" height="30" rx="9"/><path d="M24 7v10M7 41h8M33 41h8M7 41l3-3M7 41l3 3M41 41l-3-3M41 41l-3 3"/>'),
  pin: SV('<path d="M24 43s13-12.5 13-22a13 13 0 0 0-26 0c0 9.5 13 22 13 22z" fill="#ff4fa3" stroke="none"/><circle cx="24" cy="21" r="5" fill="#fff4e2" stroke="none"/>'),
  ring: SV('<ellipse cx="24" cy="34" rx="18" ry="7" stroke="#ffe14a"/><path d="M24 5v19M18 18l6 6 6-6" stroke="#ffe14a"/>'),
  flag: SV('<path d="M13 43V5M13 7h22l-5 7 5 7H13"/>'),
  mini: SV('<circle cx="24" cy="24" r="17"/><path d="M15 30l7-6 5 4 7-9" opacity=".7"/><path d="M24 15l5 12-5-3-5 3z" fill="currentColor" stroke="none"/>'),
  x: SV('<path d="M14 14l20 20M34 14 14 34"/>'),
  heli: SV('<path d="M6 11h30M21 11v6"/><path d="M14 17h15a7 7 0 0 1 0 14H17a6 6 0 0 1-6-6v-3a6 6 0 0 1 3-5z"/><path d="M36 23h7l1-4M15 37h18M19 31v6M28 31v6"/>'),
  wave: SV('<path d="M4 18c4 0 4-3 8-3s4 3 8 3 4-3 8-3 4 3 8 3 4-3 8-3M4 28c4 0 4-3 8-3s4 3 8 3 4-3 8-3 4 3 8 3 4-3 8-3M4 38c4 0 4-3 8-3s4 3 8 3 4-3 8-3 4 3 8 3 4-3 8-3"/>'),
  beam: SV('<path d="M19 4h10l-2 30h-6z" fill="#ff4fa3" opacity=".55" stroke="none"/><path d="M7 10h7l-1 24H9zM34 10h7l-2 24h-4z" fill="#3dd6ff" opacity=".4" stroke="none"/><ellipse cx="24" cy="38" rx="17" ry="5"/>'),
  road: SV('<path d="M16 43 21 5M32 43 27 5M24 10v5M24 21v5M24 32v6"/>'),
  island: SV('<path d="M3 37c5-3 9-3 14 0s10 3 14 0 9-3 14 0"/><path d="M10 32c2-8 8-14 14-14s11 6 13 14"/><path d="M27 18c0-5 3-9 8-10M27 18c-1-5-5-8-10-8"/>'),
  plane: SV('<path d="M43 9 26 22l-15-4-4 4 12 7-6 7-6-1-3 3 7 4 4 7 3-3-1-6 6-6 7 12 4-4-4-15L41 11a1.4 1.4 0 0 0 2-2z"/>'),
  camera: SV('<rect x="5" y="13" width="38" height="25" rx="4"/><circle cx="24" cy="25.5" r="7"/><path d="M17 13l3-5h8l3 5"/>'),
  honu: SV('<ellipse cx="24" cy="27" rx="11" ry="9" fill="#ffcf3a" stroke="none"/><circle cx="24" cy="13" r="4" fill="#ffcf3a" stroke="none"/><path d="M14 22 8 18M34 22l6-4M15 34l-5 5M33 34l5 5" stroke="#ffcf3a"/>'),
  diamond: SV('<path d="M24 5 41 24 24 43 7 24z"/><path d="M24 14l8 10-8 10-8-10z" fill="currentColor" opacity=".3" stroke="none"/>'),
  wrench: SV('<path d="M30 6a9 9 0 0 0-8 12L7 33a3.6 3.6 0 0 0 5 5l15-15a9 9 0 0 0 12-8l-6 3-4-4z"/>'),
  gear: SV('<circle cx="24" cy="24" r="6"/><circle cx="24" cy="24" r="13"/><path d="M24 4v7M24 37v7M4 24h7M37 24h7M10 10l5 5M33 33l5 5M10 38l5-5M33 15l5-5"/>'),
  check: SV('<path d="M12 25l8 8 16-17" stroke-width="4"/>'),
  app: SV('<rect x="13" y="4" width="22" height="40" rx="4"/><rect x="18" y="12" width="5" height="5" rx="1.4" fill="currentColor" stroke="none"/><rect x="25" y="12" width="5" height="5" rx="1.4" fill="#ff7a3d" stroke="none"/><rect x="18" y="19" width="5" height="5" rx="1.4" fill="currentColor" stroke="none" opacity=".5"/><path d="M21 38h6"/>'),
};
// iOS's Share button (a box with an arrow up), drawn small inside the text that tells you to tap it
const SHARE = '<svg class="shi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-label="Share"><path d="M8 9H6.5A1.5 1.5 0 0 0 5 10.5v9A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 17.5 9H16M12 3v11M8.5 6.5 12 3l3.5 3.5"/></svg>';
// how to put the game on this device's Home Screen, in a line (the welcome card) — '' where it doesn't apply
function appLine(E) {
  if (E.standalone || E.framed) return '';
  if (E.ios) return `tap Share ${SHARE} in Safari, then <b>Add to Home Screen</b>, and play from the new icon — Safari can clear a website’s save after 7 days away; the app keeps it.`;
  if (E.canPrompt) return 'add it to your Home Screen — it opens full screen, with its own icon.';
  if (E.android) return 'tap your browser’s menu <b>⋮</b>, then <b>Add to Home screen</b> (or <b>Install app</b>) — full screen, with its own icon.';
  return '';
}

// ---------- the lessons ----------
// A step's words and picture can be one thing for everyone, a {touch, key, pad} set, or a function of the moment.
// done(C) is checked every frame; skip(C) once, when the step comes up; only: [devices] leaves a step out elsewhere;
// practice: a step only the replay from How to play has (a first ride is just go, steer, find the story and talk).
// info steps are things to know rather than do: they wait for Next (or move on by themselves after autoNext seconds).
const DO_IT = { touch: 'the yellow button', key: 'E', pad: 'A' };
// who the pink beam leads to right now ("Cousin Sophia" at the start)
const storyWho = (C) => { const sp = C.M.storySpot, ch = sp && C.M.chars[sp.giver]; return ch ? ch.name : ''; };
const LESSONS = {
  ride: {
    name: 'Riding', kind: 'bike', blurb: 'Go, steer, stop, reverse, boost, look around', icon: 'bike',
    end: 'Shoots — you can ride!',
    // (a first ride had eight steps — brake, reverse, boost and look around before the first person to talk to, who was
    // standing 30 m away: "it wasn't clear how to play". Now it's four, all on the way to the story; the stop lesson below
    // teaches boost and braking on the first real ride, and the rest are in the welcome card and How to play)
    steps: [
      { id: 'go', pic: { touch: stick('up'), key: keys('W'), pad: pad('RT') },
        say: { touch: 'Push the stick up to ride', key: 'Hold W (or ↑) to ride', pad: 'Hold RT to ride' },
        sub: { touch: 'Put your left thumb anywhere on the left side of the screen — the stick goes where your thumb goes.', key: 'Let go and you roll to a stop.', pad: 'The left stick steers.' },
        done: (C) => C.hold('go', C.v.speed > 4) > 0.6 },
      { id: 'steer', pic: { touch: stick('lr'), key: keys('A', 'D'), pad: pad('L stick') },
        say: { touch: 'Lean the stick left or right to steer', key: 'Steer with A and D (or ← →)', pad: 'Steer with the left stick' },
        sub: { touch: 'Keep it pushed up as you lean and you keep going. Hard over makes a tight U-turn.', key: 'Space slides the back wheel round for sharp corners.', pad: 'Push gently — the bike leans into the turn.' },
        done: (C) => C.turned > (C.mode === 'practice' ? 1.4 : 0.9) },
      { id: 'stop', practice: true, pic: { touch: stick('mid'), key: keys('S'), pad: pad('LT') },
        say: { touch: 'Let go of the stick to stop', key: 'Press S (or ↓) to brake', pad: 'Pull LT to brake' },
        sub: (C) => C.vmax <= 6 ? 'Get moving first, then stop.' : { touch: 'Pull it back to brake harder.', key: 'Or just let go of W and roll to a stop.', pad: 'Or let go of RT and roll to a stop.' }[C.dev],
        done: (C) => C.vmax > 6 && Math.abs(C.v.speed) < 0.6 },
      { id: 'rev', practice: true, pic: { touch: stick('down'), key: keys('S'), pad: pad('LT') },
        say: { touch: 'Pull the stick back and hold it to reverse', key: 'Hold S to reverse', pad: 'Hold LT to reverse' },
        sub: 'Handy for backing out of a tight spot.',
        done: (C) => C.hold('rev', C.v.speed < -1.2) > 0.3 },
      { id: 'boost', practice: true, pic: { touch: btn('BOOST'), key: keys('Shift'), pad: pad('B') },
        say: { touch: 'Ride and hold BOOST for a burst of speed', key: 'Ride and hold Shift to boost', pad: 'Ride and hold B (or LB) to boost' },
        sub: 'The bar under your speed shows how much boost is left. It fills back up by itself.',
        done: (C) => C.hold('boost', C.v.boosting) > 1 },
      { id: 'look', practice: true, pic: { touch: ICON.drag, key: ICON.mouse, pad: pad('R stick') },
        say: { touch: 'Drag the open screen to look around', key: 'Drag the mouse to look around', pad: 'Use the right stick to look around' },
        sub: { touch: 'Pinch to zoom. Double-tap to snap the camera back behind you.', key: 'The mouse wheel zooms. C changes the camera view.', pad: 'RB changes the camera view.' },
        done: (C) => { const c = C.g.cam, c0 = C.cam0; return Math.abs(c.yo) > 0.8 || Math.abs(c.po - 0.12) > 0.35 || c.mode !== c0.mode || Math.abs(c.zoom - c0.zoom) > 0.2 || Math.abs((C.I.zoomMul || 1) - c0.zm) > 0.2; } },
      { id: 'follow', pic: ICON.pin, skip: (C) => { const sp = C.M.storySpot; return !!C.M.active || !sp || !C.g.storyOn || !C.g.reachable(sp.pos[0], sp.pos[1]) || (C.mode === 'practice' && Math.hypot(sp.pos[0] - C.v.pos.x, sp.pos[1] - C.v.pos.z) > 1500); },
        say: (C) => { const who = storyWho(C); return who ? `Ride to the pink beam — ${who} is there` : 'Follow the pink pin to the story'; },
        sub: 'The pink pin on the screen and the pink line on your minimap show the way.',
        done: (C) => !!C.M.nearSpot || !!C.M.active },
      { id: 'talk', pic: { touch: ICON.act, key: keys('E'), pad: pad('A') }, skip: (C) => !!C.M.active || !C.M.nearSpot,
        say: (C) => { const sp = C.M.nearSpot, ch = sp && C.M.chars[sp.giver], who = ch ? ch.name : 'them'; return { touch: `Stop next to ${who} and tap the yellow TALK button`, key: `Stop next to ${who} and press E`, pad: `Stop next to ${who} and press A` }[C.dev]; },
        sub: { touch: 'Let go of the stick to stop. The yellow button lights up whenever there’s something to do: talk, take a helicopter or boat, land.', key: 'Let go of W to roll to a stop (S brakes). E does things: talk, take a helicopter or boat, land.', pad: 'Let go of RT to stop. A does things: talk, take a helicopter or boat, land.' },
        done: (C) => !!$('#dialog.on') || !!C.M.active },
    ],
  },
  // the opening chapter's first leg: what the mission panel says, boost, and how a stop works (only ever runs by itself)
  stop: {
    name: 'First stop', kind: 'bike', hidden: true, end: 'First stop — done!',
    steps: [
      { id: 'goal', pic: ICON.flag, info: true, autoNext: 10,
        say: 'Your goal is in the panel up top',
        sub: (C) => `${C.L && C.L.name ? C.g.ui.goalText(C.L) : 'Your next stop'} — follow the yellow pin and the line on your minimap.` + (C.M && C.M.st && C.M.st.limit ? ' The clock up top is the time you have left.' : ''),
        done: (C) => C.progress > 150 },
      { id: 'boost', pic: { touch: btn('BOOST'), key: keys('Shift'), pad: pad('B') },
        say: { touch: 'Long way? Hold BOOST for a burst of speed', key: 'Long way? Hold Shift to boost', pad: 'Long way? Hold B to boost' },
        sub: 'The bar under your speed shows how much boost is left. It fills back up by itself.',
        done: (C) => C.hold('boost', C.v.boosting) > 1 || C.stopDone },
      { id: 'ring', pic: ICON.ring, say: 'Ride into the glowing ring and slow down',
        sub: { touch: 'Let go of the stick inside it (pull back to brake) — that’s the stop done.', key: 'Let go of W inside it (S brakes) — that’s the stop done.', pad: 'Let go of RT inside it (LT brakes) — that’s the stop done.' },
        done: (C) => C.stopDone },
    ],
  },
  boat: {
    name: 'Boat', kind: 'boat', blurb: 'Go, steer, slow down, deep water, going ashore', icon: 'boat',
    end: 'Nice sailing!',
    steps: [
      { id: 'go', pic: { touch: stick('up'), key: keys('W'), pad: pad('RT') },
        say: { touch: 'Push the stick up to go', key: 'Hold W to go', pad: 'Hold RT to go' }, sub: 'Same controls as the bike.',
        done: (C) => C.hold('go', C.v.speed > 5) > 0.6 },
      { id: 'steer', pic: { touch: stick('lr'), key: keys('A', 'D'), pad: pad('L stick') },
        say: { touch: 'Steer with the stick — boats swing wide', key: 'Steer with A and D — boats swing wide', pad: 'Steer with the left stick — boats swing wide' },
        sub: 'Start your turns early.', done: (C) => C.turned > 1.0 },
      { id: 'slow', pic: { touch: stick('down'), key: keys('S'), pad: pad('LT') },
        say: { touch: 'Pull back to slow down', key: 'Press S to slow down', pad: 'Pull LT to slow down' },
        sub: (C) => C.vmax <= 6 ? 'Get some speed up first, then slow down.' : 'Hold it to back up.',
        done: (C) => C.vmax > 6 && C.v.speed < 2 },
      { id: 'boost', pic: { touch: btn('BOOST'), key: keys('Shift'), pad: pad('B') },
        say: { touch: 'Hold BOOST for top speed', key: 'Hold Shift for top speed', pad: 'Hold B for top speed' },
        sub: 'The boost bar fills back up by itself.', done: (C) => C.hold('boost', C.v.boosting) > 1 },
      { id: 'deep', pic: ICON.wave, info: true, autoNext: 13,
        say: 'Keep to the deep blue water',
        sub: (C) => (C.g.objective ? 'The line on the minimap steers you clear of reefs and rocks. ' : 'Reefs and rocks stop a boat dead. ') + 'Out on the open ocean, hold full speed: CRUISE builds and long trips speed up.' },
      { id: 'end', info: (C) => !C.mis,
        pic: (C) => C.mis ? ICON.ring : { touch: ICON.act, key: keys('E'), pad: pad('A') }[C.dev],
        say: (C) => C.mis ? (C.L && C.L.pass ? 'Cruise on through the ring ahead' : 'Slow down inside the ring to stop')
          : { touch: 'To get off, stop by a harbor or beach and tap the yellow button', key: 'To get off, stop by a harbor or beach and press E', pad: 'To get off, stop by a harbor or beach and press A' }[C.dev],
        sub: (C) => C.mis ? (C.L && C.L.pass ? 'No need to stop — just pass through.' : 'Ease off as you reach it.') : 'You’re back on the bike, ready to ride.',
        done: (C) => C.mis ? C.stopDone : C.v.kind !== 'boat' },
    ],
  },
  heli: {
    name: 'Helicopter', kind: 'heli', blurb: 'Take off, fly, turn, hover, land', icon: 'heli',
    end: 'Chee — you can fly!',
    steps: [
      { id: 'up', pic: { touch: stick('up'), key: keys('Space'), pad: pad('RT') },
        say: { touch: 'Push the stick up to take off', key: 'Hold Space to take off and climb', pad: 'Hold RT to take off and climb' },
        sub: { touch: 'Height is automatic — the helicopter keeps clear of hills and buildings by itself.', key: 'X (or Z) brings you back down.', pad: 'LT brings you back down.' },
        done: (C) => C.dev === 'touch' ? C.hold('up', !C.v.landed && C.v.alt > 6 && C.v.hspeed() > 6) > 0.5 : (!C.v.landed && C.v.alt > 15) },
      { id: 'fwd', only: ['key', 'pad'], pic: { key: keys('W', 'S'), pad: pad('L stick') },
        say: { key: 'W flies forward, S slows you down', pad: 'Push the left stick forward to fly' },
        sub: { key: 'Let go of both and you drift to a hover.', pad: 'Pull it back to slow down.' },
        done: (C) => !C.v.landed && C.v.hspeed() > 15 },
      { id: 'turn', pic: { touch: stick('lr'), key: keys('A', 'D'), pad: pad('L stick') },
        say: { touch: 'Lean the stick left or right to turn', key: 'A and D turn', pad: 'Left stick left or right turns' },
        sub: { touch: 'Keep it pushed up and you keep flying forward.', key: 'Turn as you fly forward for a wide sweep.', pad: 'Turn as you fly forward for a wide sweep.' },
        done: (C) => C.turned > 1.2 },
      { id: 'hover', only: ['touch'], pic: stick('mid'), say: 'Let go to slow down and hover',
        sub: (C) => C.vmax <= 14 ? 'Fly forward a little first, then let go.' : 'Pull back to stop faster or to back up.',
        done: (C) => C.vmax > 14 && !C.v.landed && C.v.hspeed() < 5 },
      { id: 'down', only: ['key', 'pad'], pic: { key: keys('X'), pad: pad('LT') },
        say: { key: 'Hold X (or Z) to come down', pad: 'Hold LT to come down' }, sub: { key: 'Space climbs again.', pad: 'RT climbs again.' },
        done: (C) => C.hold('down', C.s.lift < -0.4 && C.v.vy < -1) > 0.6 },
      { id: 'boost', pic: { touch: btn('BOOST'), key: keys('Shift'), pad: pad('B') },
        say: { touch: 'Hold BOOST to fly faster', key: 'Hold Shift to fly faster', pad: 'Hold B to fly faster' },
        sub: 'Long trip? Fly high or out over the ocean and keep going forward: CRUISE builds and the trip speeds up.',
        done: (C) => C.hold('boost', C.v.boosting) > 1 },
      { id: 'land', pic: (C) => C.passing ? ICON.ring : C.dev === 'touch' ? (C.ringLand ? ICON.ring : ICON.act) : { key: keys('X'), pad: pad('LT') }[C.dev],
        say: (C) => C.passing ? 'Fly on through the ring ahead'
          : { touch: C.ringLand ? 'To land, slow right down inside the ring' : 'To land, slow right down', key: 'To land, slow right down, then ease down with X', pad: 'To land, slow right down, then ease down with LT' }[C.dev],
        sub: (C) => C.passing ? 'No landing there — your next stop has a landing ring.'
          : C.dev === 'touch' ? (C.ringLand ? 'It sets itself down.' : 'Then tap the yellow LAND button.') : (C.ringLand ? 'Set down inside the ring — gently: a hard landing is a crash.' : 'Come down gently — a hard landing is a crash.'),
        done: (C) => C.v.landed && C.wasAir },
    ],
  },
  travel: {
    name: 'Getting around', blurb: 'The map, waypoints, fast travel, finding a helicopter or boat', icon: 'map',
    end: 'Now you know your way around!',
    steps: [
      { id: 'map', mapOk: true, pic: { touch: ICON.mini, key: keys('M'), pad: pad('View') },
        say: { touch: 'Tap the minimap to open the map', key: 'Press M to open the map', pad: 'Press View (Back) to open the map' },
        sub: { touch: 'The map button at the top works too.', key: 'The map button at the top works too.', pad: 'The map button at the top works too.' },
        done: (C) => C.g.ui.map.open },
      { id: 'pan', map: true, info: true, autoNext: 14, pic: { touch: ICON.drag, key: ICON.mouse, pad: ICON.mouse },
        say: { touch: 'Drag to move around the map — pinch to zoom', key: 'Drag to move around — scroll to zoom', pad: 'Drag to move around — scroll to zoom' },
        sub: 'All shows every island. Me brings you back to where you are.', done: (C) => C.mapMoved },
      { id: 'wp', map: true, pic: ICON.pin,
        say: { touch: 'Tap any spot, then Set waypoint', key: 'Click any spot, then Set waypoint', pad: 'Click any spot, then Set waypoint' },
        sub: 'A line on the minimap leads you there. Tap the spot again to clear it.', done: (C) => !!C.g.waypoint && C.g.waypoint !== C.wp0 },
      { id: 'fast', map: true, info: true, autoNext: 13, pic: ICON.plane,
        say: 'Fast travel to places you’ve been', sub: 'Tap an airport, harbor or job you’ve unlocked, then Fast travel.' },
      { id: 'close', mapOk: true, pic: { touch: ICON.x, key: keys('M'), pad: pad('View') },
        say: { touch: 'Tap Close to get back on the road', key: 'Press M (or Esc) to close the map', pad: 'Press View to close the map' },
        done: (C) => !C.g.ui.map.open },
      { id: 'pickup', info: true, autoNext: 15, pic: ICON.heli,
        say: 'Helicopters wait at airports and helipads, boats at harbors',
        sub: (C) => `Stop there on the bike and ${{ touch: 'tap the yellow button', key: 'press E', pad: 'press A' }[C.dev]}. Land, or come ashore, the same way to get back on the bike.` },
      { id: 'jobs', info: true, autoNext: 15, pic: ICON.beam,
        say: 'Beams are jobs',
        sub: 'Pink ★ is Tutu’s story. Orange beams are bike jobs, blue are helicopter, green are boat. Stop in one and talk to start — MENU › Missions lists them all.' },
      { id: 'stuck', info: true, autoNext: 12, pic: { touch: ICON.road, key: keys('R'), pad: ICON.road },
        say: 'Stuck or lost? MENU › Back on the road', sub: { touch: 'After a crash you’re put back automatically.', key: 'Or press R. After a crash you’re put back automatically.', pad: 'After a crash you’re put back automatically.' } },
      { id: 'isl', info: true, autoNext: 14, pic: ICON.island,
        say: 'Other islands open up once you get there',
        sub: 'Fly or sail across yourself once — then fast travel and that island’s jobs open up.' },
    ],
  },
  extras: {
    name: 'Extras', blurb: 'Radio, camera views, golden honu, sights, Garage, Settings', icon: 'star',
    end: 'That’s everything — go holoholo!',
    steps: [
      { id: 'radio', pic: { touch: btn('RADIO'), key: keys('N'), pad: keys('N') },
        say: { touch: 'Tap RADIO to change the station', key: 'Press N to change the radio station', pad: 'Press N to change the radio station' },
        sub: 'Pick a favorite in MENU › Settings.', done: (C) => C.g.radio !== C.radio0 },
      { id: 'cam', pic: { touch: ICON.camera, key: keys('C'), pad: pad('RB') },
        say: { touch: 'The camera button changes the view', key: 'C changes the camera view', pad: 'RB changes the camera view' },
        sub: 'Close, normal or far — try them all.', done: (C) => C.g.cam.mode !== C.cam0.mode },
      { id: 'honu', info: true, autoNext: 13, pic: ICON.honu, say: 'Golden honu hide on every island',
        sub: 'When one is close a ping says Warmer… Hot! Get right up to it to collect it — each one pays $250.' },
      { id: 'sights', info: true, autoNext: 13, pic: ICON.diamond, say: 'Landmarks and wonders count as Sights',
        sub: 'Get close and look at one to tick it off. MENU › Missions shows the ones you’ve seen.' },
      { id: 'garage', info: true, autoNext: 13, pic: ICON.wrench, say: 'Jobs pay cash — spend it in the Garage',
        sub: 'MENU › Garage: three of each ride (a trail bike, a rescue helicopter, a race boat…), faster engines, sharper handling, bigger boost and new paint. Jobs hand you the ride that suits them.' },
      { id: 'set', info: true, autoNext: 13, pic: ICON.gear, say: 'Make it yours in MENU › Settings',
        sub: 'Your name, bigger touch buttons, miles or km, music, radio, the story guide — and these lessons.' },
    ],
  },
};
export const LESSON_ORDER = ['ride', 'boat', 'heli', 'travel', 'extras'];
export { LESSONS };
const VNAME = { bike: 'motorcycle', boat: 'boat', heli: 'helicopter' };
const pick = (x, C) => { if (x == null) return ''; if (typeof x === 'function') x = x(C); if (x == null) return ''; if (typeof x === 'string') return x; return x[C.dev] ?? x.key ?? ''; };

export class Coach {
  constructor(game) {
    this.g = game; this.lesson = null; this.id = null; this.i = -1; this.C = null; this.okT = 0; this.endT = 0; this.waitT = 0; this.html = ''; this.placeT = 0;
    this.el = document.getElementById('coach');
    if (!this.el) { this.el = document.createElement('div'); this.el.id = 'coach'; this.el.className = 'glass'; (document.getElementById('app') || document.body).appendChild(this.el); }
    this.el.setAttribute('aria-live', 'polite');
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      e.stopPropagation(); this.g.audio.click();
      if (b.classList.contains('cskip')) this.stop('skipped');
      else if (b.classList.contains('cnext')) this.advance(false);
    });
    this.el.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) e.stopPropagation(); });
  }
  get save() { const s = this.g.save; return (s.lessons ||= { auto: false }); }
  // touch, keyboard or gamepad: whatever you used last
  dev() {
    const I = this.g.input, now = performance.now();
    if (I.padT && now - I.padT < 15000 && (!I.keyT || I.padT > I.keyT)) return 'pad';
    return document.body.classList.contains('touchdev') ? 'touch' : 'key';
  }
  running(id) { return !!this.lesson && (!id || this.id === id); }
  // hold Tutu's first call until you can ride and steer (or long enough has passed): it then comes in as the card turns
  // to "Ride to the pink beam", and says the same thing in her own words
  holdCall() { return this.id === 'ride' && this.mode === 'auto' && this.i < 2 && this.lessonT < 45; }
  // a first session's opening — the welcome card, then the first ride to the story — keeps the screen to itself: no
  // landmark cards on top of it (the playtest's first seconds had a Punahou School history card, the lesson card, the
  // place name and Tutu's call all at once)
  opening() {
    const g = this.g, s = this.save;
    if (g.introFly || document.querySelector('#welcome.on') || (this.id === 'ride' && this.mode === 'auto')) return true;
    // (and the moments between: the sweep's end, the welcome closing, the first card coming up)
    return !!g.newcomer && !!s.auto && g.save.settings.coach !== false && s.ride !== 'done' && s.ride !== 'skipped' && !(g.missions && g.missions.active);
  }
  // the steps this lesson has here: practice-only steps drop out of a first ride, device-only steps elsewhere
  seq(C) { const L = this.lesson; return L ? L.steps.map((s, k) => k).filter((k) => { const s = L.steps[k]; return !(s.practice && this.mode !== 'practice') && !(s.only && !s.only.includes(C.dev)); }) : []; }

  start(id, mode = 'auto') {
    const L = LESSONS[id]; if (!L) return;
    if (this.lesson) this.finish(false);
    this.lesson = L; this.id = id; this.mode = mode; this.i = -1; this.lessonT = 0; this.waitT = 0; this.endT = 0; this.okT = 0;
    if (this.save[id] !== 'done') this.save[id] = 'started';
    this.next();
  }
  // from MENU › How to play: hand over the right vehicle first (the card waits while it's brought round)
  practice(id) {
    const g = this.g, L = LESSONS[id]; if (!L) return;
    if (L.kind && g.missions.active) { g.ui.toast(g.touch ? 'Finish or quit the job first (MENU › Missions)' : 'Finish or quit the job first (Esc › Missions)'); return; }
    if (L.kind && g.player.kind !== L.kind) {
      if (L.kind === 'boat' && !g.findWater(g.player.pos.x, g.player.pos.z)) { g.ui.toast('No water nearby — head for the coast and try again'); return; }
      if (L.kind === 'bike' && !g.findRoad(g.player.pos.x, g.player.pos.z)) { g.ui.toast('No road nearby — get closer to one and try again'); return; }
      g.requestVehicle(L.kind);
    }
    this.start(id, 'practice');
  }
  stop(how = 'skipped') {
    if (!this.lesson) return;
    if (how === 'skipped' && this.save[this.id] !== 'done') this.save[this.id] = 'skipped';
    this.g.persist();
    if (how === 'skipped' && this.mode === 'auto') this.g.ui.toast('Lesson skipped — replay it any time from MENU › How to play');
    this.lesson = null; this.id = null; this.C = null; this.hidden = false; this.el.classList.remove('on', 'ok', 'end', 'inmap'); this.html = ''; document.body.classList.remove('coachOn');
  }
  finish(ok) {
    if (!this.lesson) return;
    if (ok) { this.save[this.id] = 'done'; this.g.persist(); }
    this.lesson = null; this.id = null; this.C = null; this.hidden = false; this.el.classList.remove('on', 'ok', 'end', 'inmap'); this.html = ''; document.body.classList.remove('coachOn');
  }
  // the welcome card (below): a first session gets it once, after the opening sweep; How to play › Quick start any time
  welcome() { if (!document.querySelector('#welcome.on')) showWelcome(this.g); }
  // move to the next step that applies here (or wrap the lesson up)
  next() {
    const L = this.lesson; if (!L) return;
    for (;;) {
      this.i++;
      if (this.i >= L.steps.length) { this.done(); return; }
      const st = L.steps[this.i], C = this.ctx(true);
      if (st.practice && this.mode !== 'practice') continue;
      if (st.only && !st.only.includes(C.dev)) continue;
      if (st.skip && st.skip(C)) continue;
      this.C = C; this.html = ''; return;
    }
  }
  advance(tick) {
    if (!this.lesson || this.okT > 0 || this.endT > 0) return;
    if (tick) {
      this.okT = this.hidden ? 0.05 : 0.7; this.el.classList.add('ok');
      const A = this.g.audio; if (A && A.tone && !this.hidden) { A.tone('sine', 988, 988, 0.08, 0.05); setTimeout(() => A.tone('sine', 1319, 1319, 0.14, 0.05), 90); }
      if (this.g.input.touchMode && this.g.input.vibrate && navigator.vibrate) try { navigator.vibrate(12); } catch (e) { }
    } else this.next();
  }
  done() {
    const L = this.lesson; this.save[this.id] = 'done'; if (this.id === 'travel') this.save.travelAt = Date.now(); this.g.persist();
    this.endT = 2.8; this.html = ''; this.el.classList.remove('ok', 'inmap'); this.el.classList.add('end');
    this.el.innerHTML = `<div class="cp">${ICON.check}</div><div class="cx"><div class="cl">${esc(L.name)} · lesson done</div><div class="cs">${esc(L.end)}</div>${this.mode === 'practice' ? '' : `<div class="cu">Replay any lesson from MENU › How to play.</div>`}</div>`;
    this.place();
  }
  // the moment as the steps see it; fresh = a new step (its counters start again)
  ctx(fresh) {
    const g = this.g, v = g.player, M = g.missions, C = fresh || !this.C ? { acc: {} } : this.C;
    C.g = g; C.v = v; C.M = M; C.I = g.input; C.s = g.input.s; C.dev = this.dev(); C.mode = this.mode;
    const st = M.active && M.st, L = st && M.active.legs ? M.active.legs[st.leg] : null;
    C.mis = !!M.active; C.L = L;
    C.ringLand = !!(L && L.veh === 'heli' && !L.pass) || (!!M.active && !M.active.legs && M.active.vehicle === 'heli');
    C.passing = !!(L && L.veh === 'heli' && L.pass);
    if (fresh || !this.C) {
      C.t = 0; C.turned = 0; C.vmax = 0; C.yaw = v.yaw; C.wasAir = v.kind === 'heli' && !v.landed;
      C.cam0 = { mode: g.cam.mode, zoom: g.cam.zoom, zm: g.input.zoomMul || 1 }; C.radio0 = g.radio; C.wp0 = g.waypoint;
      C.leg0 = st ? st.leg : -1; C.mis0 = M.active; C.stopDone = false; C.progress = 0; C.d0 = null;
      const mv = g.ui.map.view; C.map0 = { cx: mv.cx, cz: mv.cz, s: mv.scale }; C.mapMoved = false;
      C.hold = (k, cond) => (C.acc[k] = (C.acc[k] || 0) + (cond ? C.dt : 0));
      C.dt = 0;
    }
    return C;
  }
  // what's in the way of the card right now (menus, story talk, the call from Tutu, a fade)
  blocked(step) {
    const g = this.g;
    if (g.titleOn || g.introFly) return 'title';
    if ($('#fade.on')) return 'fade';
    if ($('#dialog.on') || $('#results.on') || $('#pause.on') || $('#welcome.on')) return 'modal';
    if (g.ui.map.open) return step && (step.map || step.mapOk) && !g.ui.map.brief ? '' : 'map';   // (the map lesson shows over the map)
    if ($('#sight.on.call')) return 'call';
    if (g.menu > 0) return 'menu';
    return '';
  }
  update(dt) {
    if (this.endT > 0) {
      this.endT -= dt; const b = this.blocked(null);
      this.el.classList.toggle('on', !b && this.endT > 0.25);
      if (this.endT <= 0) this.finish(true);
      return;
    }
    if (!this.lesson) { this.autoCheck(dt); return; }
    const g = this.g, v = g.player, L = this.lesson, step = L.steps[this.i];
    if (!step || !v) return;
    // a first ride ends once the story has started: the job's own lesson (the panel, boost, the ring) takes over (it
    // used to carry on — "Hold S to reverse" — all the way down to the harbor, and the first-stop lesson never came)
    if (this.mode === 'auto' && this.id === 'ride' && g.missions.active) { this.finish(true); return; }
    const C = this.ctx(false); C.dt = dt;
    this.track(C);   // stops reached and legs changed count even while a story talk or a fade has the screen
    const b = this.blocked(step);
    if (b && b !== 'call') { this.el.classList.remove('on'); document.body.classList.remove('coachOn'); return; }
    // while a phone call has the top of the screen the card steps aside, but what you do still counts (riding up to
    // Sophia during Tutu's call used to leave the card asking you to, 13 s later)
    this.hidden = b === 'call';
    if (this.hidden) { this.el.classList.remove('on'); document.body.classList.remove('coachOn'); }
    this.lessonT += dt;
    // the right vehicle for this lesson? (practice: it's on its way; otherwise the story has moved you on)
    if (L.kind && v.kind !== L.kind && !(step.id === 'end' && this.id === 'boat')) {
      if (this.mode === 'auto') {   // most of the lesson done (or this step just done) counts; otherwise it comes back next time
        if ((step.done && step.done(C)) || this.i >= Math.ceil(L.steps.length * 0.6)) this.done(); else this.finish(false);
        return;
      }
      this.waitT += dt;   // practice: the vehicle is being brought round (a short fade)
      if (this.waitT > 8) { this.stop('failed'); return; }
      this.render({ pic: ICON[L.kind === 'bike' ? 'road' : L.kind === 'boat' ? 'wave' : 'heli'], say: `Getting your ${VNAME[L.kind]} ready…`, sub: '' }, true);
      return;
    }
    this.waitT = 0;
    if (this.okT > 0) {   // the tick on the step you just did, then the next one
      this.okT -= dt; this.el.classList.toggle('on', !this.hidden);
      if (this.okT <= 0) { this.el.classList.remove('ok'); this.next(); }
      return;
    }
    if (!this.hidden) C.t += dt;
    // what the steps measure: how far you've turned, your top speed, being in the air
    const sp = v.kind === 'heli' ? v.hspeed() : Math.abs(v.speed);
    let dy = v.yaw - C.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    if (sp > (v.kind === 'heli' ? 3 : 1.5) && (v.kind !== 'heli' || !v.landed)) C.turned += Math.abs(dy);
    C.yaw = v.yaw; C.vmax = Math.max(C.vmax, sp);
    if (v.kind === 'heli' && !v.landed && v.alt > 4) C.wasAir = true;
    if (g.ui.map.open) { const mv = g.ui.map.view, m0 = C.map0; if (Math.abs(Math.log(mv.scale / m0.s)) > 0.25 || Math.hypot(mv.cx - m0.cx, mv.cz - m0.cz) * mv.scale > 90) C.mapMoved = true; }
    // a map step with the map shut: open it again first
    if (step.map && !g.ui.map.open) { this.render({ pic: LESSONS.travel.steps[0].pic, say: LESSONS.travel.steps[0].say, sub: 'Open the map again to carry on.' }, false); return; }
    this.render(step, false, C);
    const isInfo = typeof step.info === 'function' ? step.info(C) : step.info;
    if (step.done && step.done(C)) { this.advance(true); return; }
    if (isInfo && step.autoNext && C.t > step.autoNext) this.advance(false);
  }
  // the job's progress: a stop reached (the leg after a non-pass leg began, or the job ended) and the distance closed
  track(C) {
    const g = this.g, v = g.player, M = g.missions, st = M.active && M.st;
    if (C.mis0 && (!M.active || M.active !== C.mis0)) C.stopDone = true;
    else if (st && st.leg !== C.leg0) {
      const prev = M.active.legs && M.active.legs[C.leg0];
      if (C.leg0 >= 0 && prev && !prev.pass) C.stopDone = true;
      C.leg0 = st.leg;
    } else if (st && st.phase === 'talk' && M.active.legs && M.active.legs[st.leg] && !M.active.legs[st.leg].pass) C.stopDone = true;   // arrived: the family's talking
    if (st && st.dest && st.phase === 'go') { const d = Math.hypot(st.dest.x - v.pos.x, st.dest.z - v.pos.z); if (C.d0 === null) C.d0 = d; C.progress = C.d0 - d; }
  }
  render(step, waiting, C = this.C || this.ctx(true)) {
    // "1 of 4", counting only the steps this lesson has here (a first ride used to say "1 of 8" and then jump)
    const L = this.lesson, sq = this.seq(C), pos = Math.max(0, sq.indexOf(this.i)), n = Math.max(1, sq.length), at = Math.min(n, pos + 1);
    const isInfo = !waiting && (typeof step.info === 'function' ? step.info(C) : step.info);
    const say = pick(step.say, C), sub = pick(step.sub, C), pic = pick(step.pic, C);
    const html = `<div class="cp">${pic}</div><div class="cx"><div class="cl">${esc(L.name)} · ${at} of ${n}</div><div class="cs">${esc(say)}</div>${sub ? `<div class="cu">${esc(sub)}</div>` : ''}</div>`
      + `<div class="cbs">${isInfo ? '<button class="cnext">Next ›</button>' : ''}<button class="cskip" aria-label="Skip this lesson">Skip</button></div><div class="cbar"><i style="width:${Math.round(100 * (pos + (this.okT > 0 ? 1 : 0)) / n)}%"></i></div>`;
    if (html !== this.html) { this.html = html; this.el.innerHTML = html; }
    if (this.hidden) return;
    this.el.classList.add('on'); this.el.classList.toggle('inmap', !!this.g.ui.map.open);
    // a phone held upright: after a few seconds the card shrinks to its one line (the lesson, the step, the buttons), so
    // it stops covering the road ahead while you do what it says
    const key = (this.id || '') + ':' + this.i; if (key !== this.stepKey) { this.stepKey = key; this.shownT = 0; }
    this.shownT = (this.shownT || 0) + (C && C.dt ? C.dt : 0.016);
    this.el.classList.toggle('mini', this.shownT > 5 && document.body.classList.contains('touchdev') && innerHeight > innerWidth);
    this.placeT -= C && C.dt ? C.dt : 0.016;
    if (this.placeT <= 0) { this.placeT = 0.4; this.place(); }
  }
  // keep the card clear of the HUD: below whatever sits above it in the same columns (mission panel, minimap, speed…)
  place() {
    if (!this.rz) { this.rz = true; addEventListener('resize', () => { this.placeT = 0; }); }   // (a phone turned round: place the card again at once, not from where it sat the other way up)
    const el = this.el; if (this.g.ui.map.open) { el.style.top = ''; return; }
    const r = el.getBoundingClientRect(); if (!r.width) return;
    const touch = document.body.classList.contains('touchdev'), W = innerWidth, H = innerHeight;
    let top = touch ? 10 : 128;
    for (const sel of ['#speedo', '#top', '#mini', '#mpanel.on', '#gps.on']) {
      const e = $(sel); if (!e) continue; const q = e.getBoundingClientRect();
      if (!q.width || q.top > H * 0.5 || getComputedStyle(e).display === 'none' || +getComputedStyle(e).opacity < 0.05) continue;
      if (q.right > r.left - 4 && q.left < r.right + 4) top = Math.max(top, q.bottom + 8);
    }
    top = Math.min(top, Math.max(10, H - r.height - 170));   // never down among the thumb controls
    el.style.top = Math.round(top) + 'px';
    // the big centre-top messages (the place you've reached, "Hit a parked car!", "Ride to …") move down below the card
    // while it's up — they were drawn underneath it, and a new player saw slivers of them
    document.body.style.setProperty('--coach-b', Math.round(top + r.height + 10) + 'px'); document.body.classList.add('coachOn');
  }
  // the lessons a new player meets on their own, as each thing first comes up
  autoCheck(dt) {
    const g = this.g, s = this.save, M = g.missions, v = g.player;
    if (!s.auto || g.save.settings.coach === false || g.titleOn || g.introFly || !v || g.menu > 0 || this.blocked(null)) { this.freeT = 0; return; }
    const todo = (id) => s[id] !== 'done' && s[id] !== 'skipped';
    this.freeT = M.active ? 0 : (this.freeT || 0) + dt;
    if (todo('ride') && v.kind === 'bike' && !M.active && (g.playT || 0) > 1.5) return this.start('ride');
    if (todo('stop') && v.kind === 'bike' && M.active && M.active.id === 'st_p' && M.st && M.st.leg === 0 && M.st.phase === 'go') return this.start('stop');
    if (todo('boat') && v.kind === 'boat' && v.crashT <= 0) return this.start('boat');
    if (todo('heli') && v.kind === 'heli' && v.crashT <= 0) return this.start('heli');
    // (12 s of free time never came for a player who went straight on to the next chapter each time: the map lesson and
    // the extras both waited until the story was over, two and a half hours in)
    if (todo('travel') && g.save.missions.st_p && !M.active && this.freeT > 3) return this.start('travel');
    if (todo('extras') && s.travel === 'done' && !M.active && this.freeT > 4 && (Date.now() - (s.travelAt || 0) > 240000 || (g.save.missions.st_1 && Date.now() - (s.travelAt || 0) > 45000))) return this.start('extras');
  }
}

// ---------- the welcome card: how to play, on one card, after a first session's opening sweep ----------
// (the playtest: "the initial tutorial needs work, it wasn't clear how to play" — the game opened on a card about the W key,
// with no word of what the game is or what to do first, and Tutu's call only came after three riding steps.) What
// Holoholo is, the first thing to do, how the story, the jobs and the pins work, and the controls for what you're
// playing with. MENU › How to play › Quick start brings it back.
const WKEYS = {
  key: [[['W'], ['↑'], 'Go'], [['A', 'D'], ['←', '→'], 'Steer'], [['S'], ['↓'], 'Brake · reverse'], [['Shift'], null, 'Boost'],
    [['E'], null, 'Talk · get on · land'], [['M'], null, 'Map'], [['Mouse'], null, 'Drag to look around'], [['Esc'], null, 'Menu · pause']],
  pad: [[['RT'], null, 'Go'], [['L stick'], null, 'Steer'], [['LT'], null, 'Brake · reverse'], [['B'], null, 'Boost'],
    [['A'], null, 'Talk · get on · land'], [['R stick'], null, 'Look around'], [['View'], null, 'Map'], [['Start'], null, 'Menu · pause']],
  touch: [[['Left thumb'], null, 'The stick: push up to go, lean to steer, let go to stop'], [['Yellow button'], null, 'Talk · get on · land — it lights up when there’s something to do'],
    [['BOOST'], null, 'A burst of speed'], [['Drag'], null, 'Look around'], [['Minimap'], null, 'Tap it for the big map'], [['MENU'], null, 'Pause · missions · how to play']],
};
export function showWelcome(g, onClose) {
  const dev = g.coach ? g.coach.dev() : 'key';
  let ov = document.getElementById('welcome');
  if (!ov) {
    ov = document.createElement('div'); ov.id = 'welcome'; ov.className = 'ov';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'wTitle');
    ov.innerHTML = '<div class="card glass"></div>'; (document.getElementById('app') || document.body).appendChild(ov);
  }
  const card = ov.querySelector('.card'), M = g.missions, nm = (g.save.settings && g.save.settings.name) || '';
  const sp = M.storySpot, ch = sp && M.chars[sp.giver], first = !!ch && !Object.keys(g.save.missions || {}).length;
  const near = !!sp && Math.hypot(sp.pos[0] - g.player.pos.x, sp.pos[1] - g.player.pos.z) < 400;
  const talk = { touch: 'tap the yellow TALK button', key: 'press E', pad: 'press A' }[dev], short = ch ? ch.name.split(' ').pop() : '';
  // the one thing to do now: the job you're on, or whoever the pink beam leads to
  const A = M.active, ast = A && M.st, AL = ast && A.legs ? A.legs[Math.max(0, ast.leg)] : null;
  const goal = A ? `<div class="wfirst"><i>${ICON.flag}</i><div><b>Now: ${esc(A.title)}</b><span>${AL ? esc(g.ui.goalText(AL)) + ' — f' : 'F'}ollow the pin on the screen and the line on your minimap.</span></div></div>`
    // free roam: nothing to chase — go anywhere; the story is there when you want it
    : !g.storyOn ? `<div class="wfirst"><i>${ICON.pin}</i><div><b>Free roam: go anywhere</b><span>Ride, take a helicopter or a boat, and stop in any beam for a job. Tutu’s story waits in MENU › Missions.</span></div></div>`
    : !ch ? '' : `<div class="wfirst"><i>${ICON.pin}</i><div><b>${first ? `First: find ${esc(ch.name)} at the pink beam` : `Next in the story: ${esc(ch.name)}`}</b>`
    + `<span>${first && near ? 'Right here at the Carnival. ' : 'Follow the pink pin. '}Stop next to ${esc(short)} and ${talk}${first ? ' — Tutu needs a favor.' : '.'}</span></div></div>`;
  const chip = (k) => `<kbd${k === 'Yellow button' ? ' class="y"' : ''}>${esc(k)}</kbd>`;
  card.innerHTML = `<div class="wh"><div class="wt" id="wTitle">E komo mai${nm ? ', ' + esc(nm) : ''}!</div><div class="ws">Ride, sail and fly around the real Hawaiian Islands.</div></div>${goal}
    <div class="wrows">
      <div><i class="wi pk">★</i><span><b>Tutu’s story</b> — the pink beam. Each chapter takes you somewhere new.</span></div>
      <div><i class="wi bm"><u></u><u></u><u></u></i><span><b>Side jobs</b> — orange, blue and green beams. They pay cash for new rides.</span></div>
      <div><i class="wi yl"></i><span><b>Where to go</b> — the pin on the screen and the line on your minimap.</span></div>
    </div>
    <div class="wk ${dev}">${(WKEYS[dev] || WKEYS.key).map(([a, b, t]) => `<div><span class="wkk">${a.map(chip).join('')}${b ? `<em>or</em>${b.map(chip).join('')}` : ''}</span><span class="wkt">${esc(t)}</span></div>`).join('')}</div>
    ${(() => { const E = appEnv(), t = appLine(E); return t ? `<div class="wapp"><i>${ICON.app}</i><span><b>Play it like an app:</b> ${t}</span>${E.canPrompt ? '<button class="btn wins">Install</button>' : ''}</div>` : ''; })()}
    <div class="wfoot"><span>${g.coach && g.coach.save.ride !== 'done' && g.coach.save.ride !== 'skipped' ? 'A card at the top walks you through your first ride. ' : ''}Every control is in MENU › How to play.</span><button class="btn pri wgo">Let’s go!</button></div>`;
  ov.classList.add('on'); g.setMenu(true);
  g.save.welcomed = true; g.persist();
  let shut = false;
  const close = () => { if (shut) return false; shut = true; ov.classList.remove('on'); g.setMenu(false); removeEventListener('keydown', key); g.input && g.input.edges.clear(); if (onClose) onClose(); return true; };
  const key = (e) => { if (e.code === 'Enter' || e.code === 'Escape' || e.code === 'KeyE') { e.preventDefault(); if (close()) g.audio.click(); } };
  setTimeout(() => addEventListener('keydown', key), 400);
  card.querySelector('.wgo').onclick = () => { if (close()) g.audio.click(); };
  { const ib = card.querySelector('.wins'); if (ib) ib.onclick = async () => { g.audio.click(); const ok = await installApp(); ib.closest('.wapp').remove(); if (ok) g.ui.toast('Installing — open Holoholo from its icon next time'); }; }
  g.ui.closeOut(ov, close);
}

// ---------- MENU › How to play: the lessons to replay, then every control for touch, keyboard or gamepad ----------
const T = (rows) => `<div class="keys">${rows.map(([a, b]) => `<div><span>${a}</span><kbd>${b}</kbd></div>`).join('')}</div>`;
const GUIDE = {
  bike: {
    title: 'Motorcycle',
    touch: [['Go', 'Push the stick up'], ['Steer', 'Lean the stick left / right'], ['Stop', 'Let go of the stick'], ['Brake harder · reverse', 'Pull the stick back · hold it'], ['Tight U-turn', 'Stick hard to one side'], ['Boost', 'BOOST']],
    key: [['Go', 'W / ↑'], ['Steer', 'A D / ← →'], ['Brake · reverse', 'S / ↓ (hold to reverse)'], ['Slide round a corner', 'Space'], ['Boost', 'Shift']],
    pad: [['Go', 'RT'], ['Steer', 'Left stick'], ['Brake · reverse', 'LT (hold to reverse)'], ['Boost', 'B / LB']],
    tip: 'You’re fastest on the road: off-road (it says OFF-ROAD under your speed) you’re a lot slower. Hit a car or a wall too hard and you come off — you’re back on the bike in a moment.',
  },
  boat: {
    title: 'Speedboat',
    touch: [['Go', 'Push the stick up'], ['Steer', 'Lean the stick left / right'], ['Slow down · back up', 'Pull the stick back · hold it'], ['Boost', 'BOOST'], ['Get off at a harbor or beach', 'Stop, then the yellow button']],
    key: [['Go', 'W / ↑'], ['Steer', 'A D / ← →'], ['Slow down · back up', 'S / ↓ (hold to back up)'], ['Boost', 'Shift'], ['Get off at a harbor or beach', 'Stop, then E']],
    pad: [['Go', 'RT'], ['Steer', 'Left stick'], ['Slow down · back up', 'LT'], ['Boost', 'B / LB'], ['Get off at a harbor or beach', 'Stop, then A']],
    tip: 'Boats swing wide, so start turns early. Keep to the deep blue: the minimap’s line steers you clear of reefs and rocks. Out on the open ocean, hold full speed — CRUISE builds, and long crossings speed up (time-lapse). Ease off to slow down.',
  },
  heli: {
    title: 'Helicopter',
    touch: [['Take off · fly forward', 'Push the stick up'], ['Turn', 'Lean the stick left / right'], ['Slow down · hover', 'Let go of the stick'], ['Stop faster · back up', 'Pull the stick back'], ['Height', 'Automatic'], ['Boost', 'BOOST'], ['Land', 'Slow right down: over a ring it lands itself, anywhere else tap the yellow LAND button']],
    key: [['Climb · take off', 'Space'], ['Come down', 'X / Z / Ctrl'], ['Fly forward · slow down', 'W / S'], ['Turn', 'A D / ← →'], ['Boost', 'Shift'], ['Land', 'Slow right down, then ease down with X']],
    pad: [['Climb · take off', 'RT'], ['Come down', 'LT'], ['Fly forward · slow down', 'Left stick up / down'], ['Turn', 'Left stick left / right'], ['Boost', 'B / LB'], ['Land', 'Slow right down, then ease down with LT']],
    tip: 'Come down gently — a hard landing (or hitting a building fast) is a crash. Long flights: get high over the mountains or out over the ocean and keep going forward: CRUISE builds and the trip speeds up. Fire jobs: skim low over the sea to fill the bucket, then press the do-it button over the flames. Sea rescues: set down on the water next to the swimmer.',
  },
  around: {
    title: 'Getting around',
    touch: [['Big map', 'Tap the minimap (or the map button)'], ['Move · zoom the map', 'Drag · pinch'], ['Waypoint', 'Tap a spot › Set waypoint'], ['Fast travel', 'Tap a place you’ve been › Fast travel'], ['Helicopter', 'Airports and helipads: stop, yellow button'], ['Boat', 'Harbors: stop, yellow button'], ['Back on the bike', 'Land or come ashore, yellow button'], ['Look around · zoom', 'Drag the screen · pinch'], ['Camera back behind you', 'Double-tap'], ['Camera view', 'Camera button'], ['Stuck or lost', 'MENU › Back on the road'], ['Pause · menu', 'MENU, top right']],
    key: [['Big map', 'M'], ['Move · zoom the map', 'Drag · mouse wheel'], ['Waypoint', 'Click a spot › Set waypoint'], ['Fast travel', 'Click a place you’ve been › Fast travel'], ['Helicopter', 'Airports and helipads: stop, E'], ['Boat', 'Harbors: stop, E'], ['Back on the bike', 'Land or come ashore, E'], ['Look around · zoom', 'Drag the mouse · wheel'], ['Camera view', 'C'], ['Stuck or lost', 'R'], ['Pause · menu', 'Esc / P']],
    pad: [['Big map', 'View / Back'], ['Helicopter', 'Airports and helipads: stop, A'], ['Boat', 'Harbors: stop, A'], ['Back on the bike', 'Land or come ashore, A'], ['Look around', 'Right stick'], ['Camera view', 'RB'], ['Pause · menu', 'Menu / Start'], ['Stuck or lost', 'MENU › Back on the road']],
    tip: 'Other islands open up once you get there yourself — fly or sail across once, then fast travel and that island’s jobs open up. MENU › Missions lists every job: tap one to go straight there.',
  },
  jobs: {
    title: 'Jobs and the story',
    rows: [['Tutu’s story', 'Pink beam ★ — chapter by chapter'], ['Side jobs', 'Orange: bike · blue: helicopter · green: boat'], ['Start one', 'Stop in the beam and talk'], ['Your goal and the clock', 'The panel at the top'], ['Stops', 'Glowing rings — slow down inside them'], ['Medals', 'Finish fast for gold, silver or bronze'], ['Quit a job', 'MENU › Missions › Quit mission']],
    tip: 'Jobs pay cash. Spend it in MENU › Garage on new rides (three of each — jobs hand you the one that suits them), faster engines, sharper handling, bigger boost and new paint.',
  },
  extras: {
    title: 'Everything else',
    touch: [['Radio station', 'RADIO'], ['Golden honu', 'Follow the ping: Warmer… Hot!'], ['Sights', 'Get close and look at a landmark'], ['Settings', 'MENU › Settings']],
    key: [['Radio station', 'N'], ['Golden honu', 'Follow the ping: Warmer… Hot!'], ['Sights', 'Get close and look at a landmark'], ['Settings', 'Esc › Settings']],
    pad: [['Golden honu', 'Follow the ping: Warmer… Hot!'], ['Sights', 'Get close and look at a landmark'], ['Settings', 'Menu › Settings']],
    tip: 'Settings has your name, bigger touch buttons, miles or km, music, the radio, the story guide and these lessons.',
  },
};
const LICON = { bike: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="21" r="5"/><circle cx="25" cy="21" r="5"/><path d="M7 21l6-8h7l5 8M13 13l-2-4h-3M20 13l2-5h3"/></svg>',
  boat: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18h26l-4 6H8z"/><path d="M10 18l3-6h7l2 6"/><path d="M3 28c3 0 3-1.5 6.5-1.5S13 28 16 28s3-1.5 6.5-1.5S26 28 29 28"/></svg>',
  heli: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h20M14 7v4"/><path d="M9 11h10a5 5 0 0 1 0 10H11a4 4 0 0 1-4-4v-2a4 4 0 0 1 2-4z"/><path d="M24 15h5l1-3M10 25h12M13 21v4M19 21v4"/></svg>',
  map: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"><path d="M4 8l7-3 10 3 7-3v19l-7 3-10-3-7 3z"/><path d="M11 5v19M21 8v19"/></svg>',
  star: '<svg viewBox="0 0 32 32" fill="currentColor"><path d="M16 3l3.9 8 8.8 1.2-6.4 6.1 1.6 8.7L16 22.8 8.1 27l1.6-8.7-6.4-6.1 8.8-1.2z"/></svg>' };
// How to play's last two parts: how the game is saved (and starting over), and putting it on the Home Screen as an app
function saveHelp(g) {
  const E = appEnv(), row = (a, b) => `<div><b>${a}</b><span>${b}</span></div>`;
  return `<h3 class="ch">Saving and starting over</h3><div class="hl">
      ${row('Saving', 'Automatic — every 30 seconds, after every job, and when you leave.')}
      ${row('Closed the browser?', 'Open Holoholo again on the same device and browser and you carry on where you were. A chapter you stopped halfway picks up from its last stop.')}
      ${row('Another phone or computer', 'MENU › Settings › <b>Back up</b> gives you a code. Paste it in Settings › <b>Restore</b> there.')}
      ${row('Start again from the beginning', 'MENU › Settings › <b>Start over</b>.')}
    </div><p class="sum">Private or incognito tabs forget everything when they close — play in a normal tab.</p>
    <h3 class="ch">Play it like an app</h3>${E.canPrompt ? '<div class="hq"><button class="btn pri hins">Install Holoholo</button><span>Put it on this device as an app, with its own icon.</span></div>' : ''}<div class="hl">
      ${row('iPhone, iPad', `In Safari, tap Share ${SHARE}, then <b>Add to Home Screen</b>. Play from the new icon.`)}
      ${row('Android', 'Tap the browser menu <b>⋮</b>, then <b>Add to Home screen</b> or <b>Install app</b>.')}
      ${row('Computer', 'Chrome or Edge: the install button at the right of the address bar, or the menu › Install.')}
    </div><p class="sum">It opens full screen, with its own icon. On iPhone and iPad the app keeps its own save, apart from Safari’s — best to add it before you start. Already playing in Safari? <b>Back up</b> there, then <b>Restore</b> in the app. (Safari can clear a website’s save after 7 days away; the app keeps it.) On Android and computers the app and the browser share one save.</p>`;
}
export function renderHowTo(g, el, devSel) {
  const coach = g.coach, s = coach ? coach.save : {}, dev = devSel || (coach ? coach.dev() : 'key');
  const sec = (k) => { const G = GUIDE[k], rows = G.rows || G[dev] || G.key; return `<h3 class="ch">${G.title}</h3>${T(rows)}${G.tip ? `<p class="sum">${G.tip}</p>` : ''}`; };
  el.innerHTML = `<div class="hq"><button class="btn pri hqs">Quick start</button><span>What the game is, what to do first and the basic controls — on one card.</span></div>
    <div class="htop"><h3 class="ch">Lessons</h3><div class="seg hdev" role="group" aria-label="Show controls for">${[['touch', 'Touch'], ['key', 'Keyboard'], ['pad', 'Gamepad']].map(([d, n]) => `<button data-d="${d}" class="${d === dev ? 'on' : ''}">${n}</button>`).join('')}</div></div>
    <p class="sum">Step-by-step: a lesson card tells you what to try and ticks it off when you’ve done it.</p>
    <div class="lessons">${LESSON_ORDER.map((id) => { const L = LESSONS[id], st = s[id]; return `<button class="lesson" data-l="${id}"><i>${LICON[L.icon]}</i><b>${L.name}</b><small>${L.blurb}</small><em class="${st === 'done' ? 'ok' : ''}">${st === 'done' ? '✓ Done' : st === 'skipped' ? 'Skipped' : 'Start'}</em></button>`; }).join('')}</div>
    ${['bike', 'boat', 'heli', 'around', 'jobs', 'extras'].map(sec).join('')}${saveHelp(g)}`;
  { const q = el.querySelector('.hqs'); if (q) q.onclick = () => { g.audio.click(); showWelcome(g); }; }
  { const ib = el.querySelector('.hins'); if (ib) ib.onclick = async () => { g.audio.click(); const ok = await installApp(); ib.closest('.hq').remove(); if (ok) g.ui.toast('Installing — open Holoholo from its icon next time'); }; }
  for (const b of el.querySelectorAll('.hdev button')) b.onclick = () => { g.audio.click(); renderHowTo(g, el, b.dataset.d); };
  for (const b of el.querySelectorAll('.lesson')) b.onclick = () => { g.audio.click(); g.pause(false); setTimeout(() => coach && coach.practice(b.dataset.l), 60); };
}
