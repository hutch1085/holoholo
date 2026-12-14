// Entry: boot world, title flyover, start game loop.
import { loadCarved } from './vehicles/carved.js';
import { World } from './world/world.js';
import { Game } from './game.js';
import { Audio, prefetchRadio } from './audio.js';
import { Input, buildTouchUI, haptic } from './input.js';
import { onProgress } from './core.js';
import { cleanName } from './mp/names.js';
import { STATIONS, RADIO_OFF } from './radio.js';
import { Scene, WebGLRenderTarget, Vector3 } from 'three';
import { inlandWarm } from './world/inland.js';
import { APP, appEnv } from './app.js';
import { skylineWarm } from './world/skyline.js';
import { opened, hit, loadBuilt, loaded } from './stats.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#c');
const world = new World(canvas);
const audio = new Audio();
const input = new Input(canvas);
let game = null, last = performance.now(), ready = false;
// phones & tablets start with touch controls; touchscreen laptops switch to them on the first touch and back on a key press
const coarse = matchMedia('(pointer: coarse)').matches;
const canTouch = coarse || navigator.maxTouchPoints > 0;
let touchActive = coarse;
function setTouchActive(v) {
  if (touchActive === v) return; touchActive = v;
  document.body.classList.toggle('touchdev', v);
  if (game && game.touch) game.touch.show(v && !game.titleOn);
}
const TOUCH_HELP = `<div><span>Ride · sail · fly</span><kbd>Left stick: push to go, pull back to brake</kbd></div><div><span>Helicopter height</span><kbd>Automatic · slow down over a ring to land</kbd></div>
  <div><span>Boost · radio</span><kbd>Right-hand buttons</kbd></div><div><span>Talk · photo · water · vehicles</span><kbd>Yellow button lights up</kbd></div>
  <div><span>Look around</span><kbd>Drag the view</kbd></div><div><span>Zoom · recentre</span><kbd>Pinch · double-tap</kbd></div>
  <div><span>Map · fast travel</span><kbd>Tap the minimap</kbd></div><div><span>Helicopter · boat</span><kbd>At airports, helipads, harbors</kbd></div>
  <div><span>Stuck?</span><kbd>MENU › Back on the road</kbd></div><div><span>Menu · pause</span><kbd>MENU, top right</kbd></div>`;
const stage = (s) => { $('#stage').textContent = s; };
// the game's face (M PLUS Rounded 1c: unlike Lilita One it has the ʻokina and the kahakō vowels, and unlike Nunito its
// ʻokina sits tight in the word) fetched now, so the first banner,
// the map labels and the boat's name aren't drawn in a stand-in
// (Google serves each face in pieces by alphabet: naming the Hawaiian letters here pulls in the piece that has them.
// Without it the first ō on screen could be drawn as o plus a loose macron until that piece arrived)
if (document.fonts && document.fonts.load) for (const f of ['500 16px "M PLUS Rounded 1c"', '700 16px "M PLUS Rounded 1c"', '800 16px "M PLUS Rounded 1c"', '900 16px "M PLUS Rounded 1c"']) document.fonts.load(f, 'Aa ʻĀāĒēĪīŌōŪū').catch(() => {});
onProgress((l, t) => { if (ready) return; const p = t ? Math.min(1, l / t) : 0; $('#bar i').style.width = Math.round(p * 100) + '%'; });   // later background streaming doesn't move the bar
// the 3D view is sized by the canvas's own box (the page's), not the window's: on an iPhone Home Screen app the two differ
function resize() { const c = canvas, w = c.clientWidth || innerWidth, h = c.clientHeight || innerHeight; world.resize(w, h); }
addEventListener('resize', resize);
// iPhone Home Screen app (iOS 26): with the see-through status bar the page is laid out one status bar shorter than the
// screen, and a blank band sat at the bottom "where the browser bar would go" (the playtest). index.html asks iOS for
// the full height; where a band is still left, #app is stretched down over it. Nothing changes anywhere else.
function fitStandalone() {
  const E = appEnv(), app = $('#app'); if (!E.ios || !E.standalone || !app || !/iPhone|iPod/.test(navigator.userAgent)) return;   // (iPhone only: an iPad app can sit in a Stage Manager window smaller than its screen)
  app.style.setProperty('--app-gap', '0px');
  const portrait = innerHeight >= innerWidth, full = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height), across = portrait ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
  const gap = Math.round(full - app.getBoundingClientRect().bottom);
  if (Math.abs(innerWidth - across) <= 2 && gap > 2 && gap <= 100) app.style.setProperty('--app-gap', gap + 'px');   // (a status bar's height: 47–62 px on today's iPhones)
  resize();
}
for (const ev of ['resize', 'orientationchange', 'pageshow']) addEventListener(ev, () => { fitStandalone(); setTimeout(fitStandalone, 350); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(fitStandalone, 150); });   // (back from the app switcher)
if (typeof ResizeObserver === 'function') new ResizeObserver(() => resize()).observe(canvas);
fitStandalone(); setTimeout(fitStandalone, 600);
// How you want to play (v75), on the title screen: Story and Free roam (just you), Co-op party and Ride with others (only
// where there's a server: the game's own website). The last pick is lit, so carrying on is one tap on Play; an invite
// link picks Co-op party with its code filled in. One save for all four (game.setMode).
let pick = 'story', pickSet = false;
const mpLikely = typeof window.HOLO_RELAY === 'string' || /[?&](mpmock=1|relay=)/.test(location.search);   // (the website says so before anything loads: no tiles popping in)
const showCode = (c) => String(c || '').toUpperCase().replace(/^(.{4})(.{4})$/, '$1-$2');
const codeOf = () => $('#coopIn').value.toLowerCase().replace(/[^a-z0-9]/g, '');
function multiOK() { return !!(game && game.mp && game.mp.avail) || (!ready && mpLikely); }
function showModes() {
  const multi = multiOK();
  if ((pick === 'coop' || pick === 'open') && !multi) pick = 'story';
  for (const b of document.querySelectorAll('#modes [data-mode]')) {
    const m = b.dataset.mode, on = m === pick; if (m === 'coop' || m === 'open') b.hidden = !multi;
    b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1;
  }
  $('#modes').classList.toggle('coop', pick === 'coop');
  playLabel();
}
function playLabel() {
  if (!ready || !game) return;
  $('#play').textContent = pick === 'coop' ? (codeOf() ? 'Join party' : 'Start a party') : game.save.last ? 'Continue' : 'Play';
}
function setPick(m) { pick = m; pickSet = true; showModes(); }
// the party code: from an invite link, or the party you were in before a reload
function fillParty() {
  const mp = game && game.mp; if (!mp) return;
  const inp = $('#coopIn'), msg = $('#coopMsg');
  if (mp.invite && !fillParty.inv) { fillParty.inv = true; pick = 'coop'; inp.value = showCode(mp.invite); msg.textContent = 'From your invite link — press Join and the host lets you in.'; }
  else if (!inp.value && mp.recent && pick === 'coop') { inp.value = showCode(mp.recent); msg.textContent = 'Your party from before. Clear the code to start a new one.'; }
}
for (const b of document.querySelectorAll('#modes [data-mode]')) b.addEventListener('click', () => { setPick(b.dataset.mode); fillParty(); if (b.dataset.mode === 'coop' && !touchActive) $('#coopIn').focus(); });
// arrow keys move round the four (a radio group)
$('#modes .mg').addEventListener('keydown', (e) => {
  const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return;
  const L = [...document.querySelectorAll('#modes [data-mode]')].filter((b) => !b.hidden), i = L.findIndex((b) => b.dataset.mode === pick), n = L[(i + d + L.length) % L.length];
  e.preventDefault(); setPick(n.dataset.mode); fillParty(); n.focus();
});
$('#coopIn').addEventListener('input', () => { $('#coopMsg').textContent = codeOf() ? 'Press Join — the host lets you in.' : 'Got an invite? Type its code. Leave it empty to start your own party.'; playLabel(); });
let titleAcc = 0, titlePose = null;
// The title's camera (v86). The poster covers the 3D view for the whole title screen, so the camera no longer circles
// 330 m up (over Diamond Head, or the Carnival on a first visit): it holds the first view Play will open on — the
// opening sweep's start by the Ferris wheel on a first visit, the chase camera behind your ride otherwise. What loads
// behind the poster is then what Play shows, and a camera that stays put stops asking for new ground once it's in.
function titleCam() {
  const cam = world.camera;
  if (!titlePose) {
    if (game.newcomer) { const o = game.introPose(); if (!o) return; titlePose = { p: o.s, l: o.l }; }   // (until the fair's plan is in: where init left the camera)
    else { game.cam.update(1 / 60, game.player, game.input); titlePose = { p: cam.position.clone(), q: cam.quaternion.clone() }; game.cam.snap(); }   // (behind your ride: the chase camera run once)
    // the ground in view (and what the opening sweep turns to) loads first, and is what Play waits for; the rest of the
    // circle comes in after (terrain.js inCone)
    const f = new Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize();
    // (bearings off straight ahead: half the view's width and a margin either side; the opening sweep turns its view
    // 1.4 rad to the positive side as it circles the wheel, so a first visit's cone reaches that much further that way)
    const half = Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect), m = game.newcomer ? 0.35 : 0.5;
    world.terrain.cone = { x: cam.position.x, z: cam.position.z, fx: f.x, fz: f.z, lo: -Math.min(Math.PI, half + m), hi: Math.min(Math.PI, half + m + (game.newcomer ? 1.4 : 0)), r2: 300 * 300 };
  }
  cam.position.copy(titlePose.p);
  if (titlePose.l) cam.lookAt(titlePose.l); else cam.quaternion.copy(titlePose.q);
}
// Behind the poster the 3D view is drawn at a quarter of the page's size (v86): nobody sees it — the draws are there to
// send the ground, buildings and trees to the graphics chip and to build its shaders — and a phone spent much of each
// loading frame filling pixels for it. Play brings the real resolution back (startGame).
const TITLE_DPR = 0.25;
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
  try {
    if (game) {
      if (game.titleOn) {
        // the poster covers the view: once loaded, tick it four times a second instead of every frame (phones stay cool on the title)
        titleAcc += dt;
        if (!ready || titleAcc >= 0.25) { const d = Math.min(0.25, titleAcc); titleAcc = 0; titleCam(); world.update(d, world.camera.position, 0.12); game.fx.update(d); game.missions.mk.update(d); if (ready) world.render(); else titleDraw(); }
      }
      else game.frame(dt);
    }
  } catch (e) { console.error(e); window.__err = String(e && e.stack || e); }
  requestAnimationFrame(loop);
}
// Loading's draws (v86). Where the browser builds shaders alongside the page (KHR_parallel_shader_compile: Chrome),
// every 40th frame the scene's new ones are handed over (compileAsync) and the title doesn't draw until they're built:
// a draw then never stops to build one, and the islands keep loading meanwhile. Elsewhere a draw builds them, as before.
let compiling = null, compN = 0, compT = 0, compMs = 0;
function titleDraw() {
  if (compiling && performance.now() - compT < 4000) return;   // (never more than 4 s without a draw)
  if (compN-- <= 0 && world.renderer.extensions.has('KHR_parallel_shader_compile')) {
    compN = 40; const t = compT = performance.now();
    const p = compiling = world.renderer.compileAsync(world.scene, world.camera).catch(() => {}).finally(() => { if (compiling === p) compiling = null; compMs += performance.now() - t; });
    return;
  }
  compiling = null; world.render();
}
async function boot() {
  const LT = window.__load = {}, mark = (k) => { LT[k] = Math.round(performance.now()); };   // (v86: where loading's time goes, for tests and the stats note)
  opened();   // (visitor counts: the website only)
  try {
    // the graphics tier before anything loads, decided the way the game decides it (game.js): phones then load the
    // phone-sized art (it used to load the desktop atlases first, and the phone setting only applied afterwards)
    try { const sv = JSON.parse(localStorage.getItem('holoholo_save_v1') || 'null'), q = sv && sv.settings && typeof sv.settings.quality === 'number' ? sv.settings.quality : (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && innerWidth < 1100) ? 0 : 2); world.quality = q; } catch (e) { }
    // no name yet (a first visit, or a save from before names): the name box comes up now, to fill in while the islands
    // load (v83: it waited for the end of loading; a wait with something to do feels shorter)
    try { const sv = JSON.parse(localStorage.getItem('holoholo_save_v1') || 'null'); if (!(sv && sv.settings && sv.settings.name)) { $('#who').classList.add('on'); $('#title').classList.add('ask'); if (!touchActive) $('#whoIn').focus(); } } catch (e) { }
    await Promise.all([world.init(stage), loadCarved()]);
    mark('world');
    resize();
    game = new Game(world, audio, input);
    window.__game = game;
    { const m = game.save.settings.mode; if (!pickSet && (m === 'free' || m === 'coop' || m === 'open')) pick = m; }
    game.onMpAvail = () => { fillParty(); showModes(); };
    showModes();
    world.setQuality(game.save.settings.quality);
    const L = game.save.last;
    const startReg = (L && world.regionAt(L.x, L.z)) || 'oahu';
    await world.loadRegion(startReg, stage);
    mark('region');
    loadBuilt();   // (visitor counts: the start's map is in)
    stage('Planting palm trees…');
    game.init();
    mark('game');
    if (canTouch) {
      game.touch = buildTouchUI(input, $('#app'), {}); game.touch.setMode(game.player.kind); game.touch.show(false);
      input.vibrate = game.save.settings.vibrate !== false; game.touch.el.classList.toggle('lg', !!game.save.settings.bigControls);
      // feel the big moments on phones that can vibrate
      const buzz = (name, pat) => { const f = audio[name]; if (typeof f !== 'function') return; audio[name] = function (...a) { haptic(input, typeof pat === 'function' ? pat(...a) : pat); return f.apply(this, a); }; };
      buzz('crash', (big) => big ? 140 : 70); buzz('checkpoint', 18); buzz('success', [40, 60, 40, 60, 90]); buzz('fail', 90); buzz('pickup', [20, 40, 20]);
      const fsOK = document.fullscreenEnabled || document.webkitFullscreenEnabled, root = document.documentElement;
      if (fsOK) {
        const b = $('#btnFull'); b.hidden = false;
        b.onclick = () => {
          const on = document.fullscreenElement || document.webkitFullscreenElement;
          try { if (on) (document.exitFullscreen || document.webkitExitFullscreen).call(document); else (root.requestFullscreen || root.webkitRequestFullscreen).call(root, { navigationUI: 'hide' }); } catch (e) { }
        };
      }
      addEventListener('pointerdown', e => { if (e.pointerType === 'touch') setTouchActive(true); }, true);
      addEventListener('keydown', e => { if (!e.target || !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) setTouchActive(false); }, true);
      addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !coarse && e.movementX ** 2 + e.movementY ** 2 > 4) setTouchActive(false); }, true);
    }
    // a first session opens at the Carnival: warm the ground, the buildings and the fair there while the poster is up, so nothing pops in during the opening sweep
    if (game.newcomer) world.punahou.pin = true;
    world.renderer.setPixelRatio(TITLE_DPR);
    game.titleOn = true;
    requestAnimationFrame(loop);
    // warm up terrain
    const t0 = performance.now();
    let calm = 0;
    // (v86: ground out in the haze, past 125 km — Hawaiʻi Island's from Honolulu — no longer holds Play up; it comes in
    // after the ground you can see. And 0.6 s of calm, not 1.05 s)
    await new Promise(res => { const chk = () => { calm = world.terrain.pendingNear() < 3 && world.terrain.frame > 30 ? calm + 1 : 0; if (calm > 3 || performance.now() - t0 > 25000) res(); else setTimeout(chk, 150); }; chk(); });
    mark('terrain'); LT.frames = world.terrain.frame; LT.nodes = world.terrain.built; LT.comp = Math.round(compMs);
    await warmShaders();
    mark('shaders');
    ready = true; $('#bar i').style.width = '100%';
    { const n = $('#loadnote'); if (n) n.hidden = true; }   // (v82: the title's "may take up to a minute" is for the wait only)
    const nm = game.save.settings.name;
    stage(nm ? `E komo mai, ${nm}! Ready to holoholo.` : game.save.last ? 'Welcome back! Ready to holoholo.' : 'Ready. E komo mai!');
    $('#bar').classList.add('done');
    const play = $('#play'); play.disabled = false; fillParty(); showModes();   // (Play's words follow the mode: playLabel)
    loaded({ pm: (LT.region - LT.world) / 1000, pt: (LT.terrain - LT.game) / 1000, ph: (LT.shaders - LT.terrain) / 1000 });   // (visitor counts, the website only: since v83 how long this load took, since v86 where it went)
    // the radio's first song, fetched now that the islands are in (v83: it came down alongside them, 1.5 MB more before
    // Play; the moments spent on the title screen are enough to have it ready for the first tap)
    if (game.radio < RADIO_OFF && game.save.settings.musicStyle !== 'band') prefetchRadio(STATIONS[game.radio].prog);
    // iPhone and iPad, in Safari: add the game to the Home Screen before playing. The app keeps its own save, apart from
    // Safari's (and Safari clears a site's save after 7 days away), so the best time is before there's any progress to move
    { const E = appEnv(), tip = $('#apptip');
      if (tip && E.ios && !E.standalone && !E.framed) {
        const SH = '<svg class="shi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-label="Share"><path d="M8 9H6.5A1.5 1.5 0 0 0 5 10.5v9A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 17.5 9H16M12 3v11M8.5 6.5 12 3l3.5 3.5"/></svg>';
        tip.innerHTML = game.save.last
          ? `<b>Play it as an app:</b> tap Share ${SH}, then <b>Add to Home Screen</b>. To bring this game along: MENU › Settings › <b>Back up</b> here, then <b>Restore</b> in the app.`
          : `<b>Best as an app:</b> before you play, tap Share ${SH}, then <b>Add to Home Screen</b> — and play from the new icon. Your progress stays safe there.`;
        tip.hidden = false;
      } }
    // no name yet (a first visit, or a save from before names): ask what Tutu should call you — optional, Play works either way
    if (!nm) { $('#who').classList.add('on'); $('#title').classList.add('ask'); if (document.activeElement !== $('#whoIn')) { if (!touchActive) $('#whoIn').focus(); else play.focus(); } }   // (not away from a name being typed)
    else play.focus();
  } catch (e) {
    console.error(e); window.__err = String(e && e.stack || e);
    { const n = $('#loadnote'); if (n) n.hidden = true; }
    stage('Could not load the islands: ' + (e.message || e) + '. Try reloading the page.');
  }
}
// Compile the shaders the first minutes will need while the poster is still up: the boat and the helicopter (the story
// hands you both early on — their first appearance used to hitch for a beat), stream and pond water, the Skyline, and
// whatever in the world is built but not shown yet. Parallel compile where the browser has it; never more than 8 s.
async function warmShaders() {
  const R = world.renderer; if (!R.compileAsync) return;
  const s = new Scene(), held = [];
  try {
    for (const k of ['bike', 'heli', 'boat']) { const v = game.vehicles[k]; if (v && v.obj && !v.obj.parent) { s.add(v.obj); held.push(v.obj); } }
    for (const m of [...inlandWarm(), ...skylineWarm()]) s.add(m);
    await Promise.race([Promise.all([R.compileAsync(s, world.camera, world.scene), R.compileAsync(world.scene, world.camera)]), new Promise(r => setTimeout(r, 8000))]);
    // and one small off-screen frame of them in front of the camera: their meshes and textures go up to the GPU now too
    const cam = world.camera, f = new Vector3(0, 0, -1).applyQuaternion(cam.quaternion), rt = new WebGLRenderTarget(96, 64), prev = R.getRenderTarget();
    s.children.forEach((o, i) => { o.position.copy(cam.position).addScaledVector(f, 14 + i * 2); o.updateMatrixWorld(true); });
    for (const l of world.scene.children) if (l.isLight) s.add(l.clone());
    R.setRenderTarget(rt); R.render(s, cam); R.setRenderTarget(prev); rt.dispose();
  } catch (e) { console.warn('shader warm-up', e); }
  for (const o of held) if (o.parent === s) s.remove(o);
}
function startGame() {
  if (!ready || !game.titleOn) return;
  // the name typed on the title screen (kept on this device only; cleanName: letters, up to 14, nothing rude)
  if ($('#who').classList.contains('on')) {
    const raw = $('#whoIn').value, n = cleanName(raw);
    if (raw.trim() && !n) { $('#whoMsg').textContent = 'That name can’t be used — try another.'; $('#whoIn').focus(); return; }
    if (n) { game.save.settings.name = n; game.persist(); }
  }
  // the mode: Co-op takes a whole code (knock on that party) or none (start one); Ride with others goes back into the
  // party you were in before a reload, if that's how you were playing
  let party = null; const mp = game.mp;
  if (pick === 'coop') {
    const c = codeOf();
    if (c && c.length !== 8) { $('#coopMsg').textContent = 'Party codes are 8 letters and numbers, like ABCD-1234.'; $('#coopIn').focus(); return; }
    party = c ? { code: c } : { code: mp.newCode(), mine: true };
  } else if (pick === 'open' && mp && mp.recent && mp.lastMode === 'open') party = { code: mp.recent, silent: true };
  game.setMode(pick, party);
  hit('play', { m: pick });
  audio.init();
  // ask the browser to keep the save for good, not just until it needs the space (Chrome and Safari decide quietly;
  // Firefox would ask with a pop-up of its own, so not there — it doesn't clear saves by itself anyway)
  try { const S = navigator.storage; if (S && S.persist && S.persisted && !/Firefox\//.test(navigator.userAgent)) S.persisted().then((p) => { if (!p) S.persist().catch(() => {}); }).catch(() => {}); } catch (e) { }
  game.titleOn = false; game.cam.snap(); world.punahou.pin = false;
  world.renderer.setPixelRatio(world.dpr); resize(); world.terrain.cone = null;   // (the title drew small behind the poster, and loaded the view first)
  if (typeof game.save.hour === 'number') world.sky.hour = game.save.hour;   // the clock carries on from your last session
  else if (game.newcomer) world.sky.hour = world.sky.sunset - 1.25;   // a first session: late afternoon at the Carnival; chapter 1 runs a slow clock (game.js) so the Pali and Tutu's come in golden light
  game.weather.rollDay();
  $('#title').classList.add('gone'); document.body.classList.add('playing');
  { const k = $('#keyart'); k && k.classList.add('gone'); }   // the poster stays up for the whole title screen; Play fades it into the game
  if (game.touch) game.touch.show(touchActive);
  if (touchActive) {
    $('#help .keys').innerHTML = TOUCH_HELP;
    if (matchMedia('(orientation: portrait)').matches && !game.save.rotTip) { game.save.rotTip = true; game.persist(); setTimeout(() => game.ui.toast('Tip: turn your phone sideways for a wider view'), 32000); }
  }
  audio.setVehicle(game.player.kind, game.player.rideId);
  if (audio.music) audio.music.studio = game.save.settings.musicStyle !== 'band';
  if (audio.music) audio.music.unlock();   // inside the Play tap: lets the radio's <audio> decks play later on phones
  game.liveHook();
  if (game.radio < RADIO_OFF) audio.music.start(STATIONS[game.radio].prog);
  audio.setVol(game.save.settings.music, game.save.settings.sfx);
  // a first session opens on a sweep over the Carnival before the how-to card
  if (game.newcomer) game.introFly = { t: 0, dur: 7.5 };
  // the old how-to card is now the coach's step-by-step lessons (game.coach): a first session gets them as each thing
  // comes up; a save from before them hears once where they are
  game.save.seenHelp = true;
  if (game.save.lessons && game.save.lessons.news) { delete game.save.lessons.news; game.persist(); setTimeout(() => game.ui.toast(touchActive ? 'New: step-by-step lessons — MENU › How to play' : 'New: step-by-step lessons — Esc › How to play'), 9000); }
  if (game.newcomer) { game.ui.location('Punahou Carnival', 'oahu', 'Punahou School', true); game.ui.placeSeen = new Map([['Punahou Carnival', performance.now()]]); game.ui.lastBanner = performance.now(); }
  else game.ui.location(game.player.kind === 'bike' ? 'Waikiki' : 'Aloha!', 'oahu');
  // point new players at the story
  const ch0 = game.missions.nextChapter();
  // (a first session hears this from Tutu's call instead)
  // a story chapter cut short last time (the page closed on a phone, a crash, a reload): offer to carry on from the last stop
  { const C = game.save.ckpt, cm = C && game.storyOn && game.missions.byId.get(C.id);   // (not in free roam)
    if (cm && game.missions.checkpointFor(cm)) setTimeout(() => { if (game.missions.active || game.menu > 0 || game.titleOn) return; game.ui.resumeOffer(cm, cm.legs[C.leg], C.leg, () => game.missions.start(cm)); }, game.newcomer ? 9000 : 2500); }
  if (ch0 && ch0.chapter === 0 && game.save.intro && !game.save.storyHint && game.storyOn) { game.save.storyHint = true; game.persist(); setTimeout(() => game.ui.toast('Cousin Sophia is at the Punahou Carnival malasada booth — follow the pink beam ★ to start the story'), 6000); }
}
$('#play').addEventListener('click', startGame);
addEventListener('keydown', e => {
  if (e.target && (e.target.id === 'whoIn' || e.target.id === 'coopIn') && e.code !== 'Enter') return;
  // on a mode: Space picks it (the button's own click), Enter picks it and plays
  const mb = e.target && e.target.closest && e.target.closest('#modes [data-mode]');
  if (mb) { if (e.code !== 'Enter') return; e.preventDefault(); setPick(mb.dataset.mode); fillParty(); }
  if (game && game.titleOn && (e.code === 'Enter' || e.code === 'Space')) startGame();
});
$('#help').addEventListener('click', () => $('#help').classList.remove('on'));
// closing the tab or the browser: save on the way out too (on some phones the page is gone before "hidden" arrives)
addEventListener('pagehide', () => { if (game && !game.titleOn) game.persist(); });
// Chrome's offer to install the game as an app: kept for the welcome card and How to play (its own banner would sit on
// top of the touch controls)
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); APP.prompt = e; });
addEventListener('appinstalled', () => { APP.prompt = null; if (game && !game.titleOn) game.ui.toast('Holoholo is on your Home Screen — open it from the icon next time'); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game && !game.titleOn) game.persist();
  if (document.hidden && game && !game.titleOn && !game.paused) game.pause(true);
  const ctx = audio.ctx;   // a hidden tab stops the frame loop, so engine/wind voices would drone on — silence the whole graph
  if (ctx) { if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {}); }
  if (audio.music && !game.titleOn) { if (document.hidden) audio.music.pauseLive(); else audio.music.resumeLive(); }   // a live station hangs up in the background (data), calls back on return
});
document.body.classList.toggle('touchdev', touchActive);
boot();
