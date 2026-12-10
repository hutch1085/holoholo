// Unified input: keyboard, mouse-drag camera, gamepad, on-screen touch controls.
import { clamp } from './core.js';

export class Input {
  constructor(el) {
    this.keys = new Set(); this.edges = new Set(); this.look = { x: 0, y: 0, active: false, t: 0 }; this.wheel = 0;
    this.touch = { jx: 0, jy: 0, gas: 0, brake: 0, boost: 0, up: 0, down: 0 }; this.touchMode = false;
    this.s = { throttle: 0, brake: 0, steer: 0, pitch: 0, lift: 0, boost: false, handbrake: false, lookX: 0, lookY: 0 };
    this.enabled = true; this.padPrev = [];
    addEventListener('keydown', e => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
      if (!this.keys.has(e.code)) this.edges.add(e.code);
      this.keyT = performance.now();   // (the lessons word their steps for whatever you used last)
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.resetTouch && this.resetTouch(); });
    let drag = null;
    el.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') return; drag = { x: e.clientX, y: e.clientY }; this.look.active = true; });
    addEventListener('pointermove', e => { if (!drag || e.pointerType === 'touch') return; this.look.x += (e.clientX - drag.x) * 0.006; this.look.y += (e.clientY - drag.y) * 0.004; drag = { x: e.clientX, y: e.clientY }; this.look.t = 0; });
    addEventListener('pointerup', e => { if (e.pointerType === 'touch') return; drag = null; this.look.active = false; });
    el.addEventListener('wheel', e => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  }
  press(code) { this.edges.add(code); }
  just(...codes) { for (const c of codes) if (this.edges.has(c)) return true; return false; }
  k(...codes) { for (const c of codes) if (this.keys.has(c)) return 1; return 0; }
  update(dt) {
    const k = this.k.bind(this), T = this.touch;
    // keys are all or nothing: ease the keyboard's steering in (full lock in 0.2 s) and back out a little faster, so a tap
    // is a nudge, not a swerve (a playtester called laptop steering twitchy). Sticks and the touch stick are analog already
    const kt = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), ks = this.kSteer || 0, kr = (kt === 0 || kt * ks < 0 ? 9 : 5) * Math.min(dt || 0, 0.1);
    this.kSteer = ks + Math.max(-kr, Math.min(kr, kt - ks));
    let steer = this.kSteer;
    let throttle = k('KeyW', 'ArrowUp'), brake = k('KeyS', 'ArrowDown');
    let pitch = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
    let lift = k('Space') - k('KeyX', 'ControlLeft', 'ControlRight', 'KeyZ');
    let boost = !!k('ShiftLeft', 'ShiftRight'), handbrake = !!k('Space');
    let lx = 0, ly = 0;
    // gamepad
    let pads = [];
    if (!this.noPad) { try { pads = navigator.getGamepads ? navigator.getGamepads() || [] : []; } catch (e) { this.noPad = true; pads = []; } }
    for (const gp of pads) {
      if (!gp) continue;
      const ax = (i) => { const v = gp.axes[i] || 0; return Math.abs(v) < 0.15 ? 0 : v; };
      const bt = (i) => gp.buttons[i] ? gp.buttons[i].value || (gp.buttons[i].pressed ? 1 : 0) : 0;
      steer += ax(0); pitch += -ax(1);
      throttle = Math.max(throttle, bt(7)); brake = Math.max(brake, bt(6));
      lift += bt(7) - bt(6) + bt(5) * 0; boost = boost || bt(1) > 0.5 || bt(4) > 0.5;
      lx += ax(2) * 2.2 * dt; ly += ax(3) * 1.6 * dt;
      const map = { 0: 'PadA', 2: 'PadX', 3: 'PadY', 9: 'PadStart', 8: 'PadBack', 5: 'PadRB', 12: 'PadUp', 13: 'PadDown', 14: 'PadLeft', 15: 'PadRight' };
      for (const i in map) { const on = bt(+i) > 0.5; if (on && !this.padPrev[i]) this.edges.add(map[i]); this.padPrev[i] = on; }
      if (Math.abs(ax(2)) + Math.abs(ax(3)) > 0) { this.look.t = 0; }
      if ([0, 1, 2, 3].some((i) => Math.abs(ax(i)) > 0.3) || gp.buttons.some((b) => b && (b.pressed || b.value > 0.5))) this.padT = performance.now();
      break;
    }
    // touch
    let auto = false, hold = false, tight = 0;
    if (this.touchMode) {
      // one stick does it all: push to go (sideways too: steering keeps the throttle on), pull back to brake / reverse
      // stick forward (or sideways) = go, stick back = reverse (brakes first if you're rolling forward), stick released = brake to a stop
      const jx = T.jx, jy = T.jy, m = Math.min(1, Math.hypot(jx, jy)), ang = Math.abs(Math.atan2(jx, -jy));   // 0 = straight up, PI = straight down
      steer += jx; pitch += -jy;
      // the further the stick leans sideways, the more it means "turn" rather than "go": hard left/right eases off to U-turn pace
      if (m > 0.15 && ang < 1.9) {
        const w = ang < 0.8 ? 1 : Math.max(0.3, 1 - (ang - 0.8) / 0.77 * 0.7);
        throttle = Math.max(throttle, Math.min(1, (m - 0.15) / 0.6) * w);
        tight = clamp((ang - 1.05) / 0.4, 0, 1) * Math.min(1, (m - 0.15) / 0.45);
      }
      else if (m > 0.15) brake = Math.max(brake, Math.min(1, (m - 0.15) / 0.55));
      throttle = Math.max(throttle, T.gas); brake = Math.max(brake, T.brake);
      hold = m <= 0.15 && !throttle && !brake;
      lift += T.up - T.down; boost = boost || T.boost > 0;
      auto = this.vmode === 'heli' && !this.k('Space', 'KeyX', 'KeyZ');   // helicopter: height above ground and landings are automatic
    }
    this.look.x += lx; this.look.y += ly;
    this.look.t += dt;
    const S = this.s;
    S.steer = clamp(steer, -1, 1); S.throttle = clamp(throttle, 0, 1); S.brake = clamp(brake, 0, 1);
    S.pitch = clamp(pitch, -1, 1); S.lift = clamp(lift, -1, 1); S.boost = boost; S.handbrake = handbrake;
    S.auto = auto; S.hold = hold && this.enabled; S.tight = this.enabled ? tight : 0;
    if (!this.enabled) { S.steer = S.throttle = S.brake = S.pitch = S.lift = 0; S.boost = S.handbrake = false; }
    return S;
  }
  endFrame() { this.edges.clear(); this.wheel = 0; }
}

// On-screen controls: a floating stick for the left thumb, slide-between buttons for the right thumb,
// and gestures on the open screen (drag = look, pinch = zoom, double-tap = recentre camera).
const DZ = 0.1;                                   // stick dead zone
const shape = (v) => { const a = Math.abs(v); return a < DZ ? 0 : Math.sign(v) * Math.pow(Math.min(1, (a - DZ) / (1 - DZ)), 1.3); };
export function haptic(input, pattern) { if (input.touchMode && input.vibrate && navigator.vibrate) try { navigator.vibrate(pattern); } catch (e) { } }
export function buildTouchUI(input, root, actions = {}) {
  input.touchMode = true; input.vibrate = true; input.zoomMul = 1;
  root.classList.add('touch');
  const wrap = document.createElement('div'); wrap.className = 'tc';
  wrap.innerHTML = `
    <div class="tzone" id="tZone"></div>
    <div class="stick" id="tStick"><div class="knob" id="tKnob"></div></div>
    <div class="tbtns" id="tBtns">
      <button class="tb big" data-k="gas" id="tGas">GAS</button>
      <button class="tb" data-k="brake" id="tBrake">BRAKE</button>
      <button class="tb" data-k="boost" id="tBoost">BOOST</button>
      <button class="tb" data-k="up" id="tUp">▲ UP</button>
      <button class="tb" data-k="down" id="tDown">▼ DOWN</button>
      <button class="tb act" data-a="KeyE" id="tAct" aria-label="Action"><svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="5" fill="currentColor"/><circle cx="16" cy="16" r="10.5" fill="none" stroke="currentColor" stroke-width="2.2" opacity=".55"/></svg><small id="tActL"></small></button>
      <button class="tb radio" data-a="KeyN" id="tRadio" aria-label="Radio station"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"><rect x="4" y="11" width="24" height="16" rx="3"/><path d="M9 11 22 4"/><circle cx="20" cy="19" r="4"/><path d="M8 16h5M8 20h5M8 24h5"/></svg><small>RADIO</small></button>
    </div>`;
  root.appendChild(wrap);
  const zone = wrap.querySelector('#tZone'), stick = wrap.querySelector('#tStick'), knob = wrap.querySelector('#tKnob'), box = wrap.querySelector('#tBtns');
  const actL = wrap.querySelector('#tActL'), act = wrap.querySelector('#tAct');
  // ---- floating stick: lands wherever the left thumb touches inside the zone ----
  let sid = null, sc = null, R = 56;
  const stickDown = (e) => {
    if (sid !== null || e.pointerType === 'mouse') return;
    e.preventDefault(); sid = e.pointerId; try { zone.setPointerCapture(sid); } catch (err) { }
    const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, rad = r.width / 2;
    R = rad * 0.75;
    // a touch on (or near) the resting stick uses it as is; anywhere else in the zone moves the stick under the thumb
    let bx = cx, by = cy;
    if (Math.hypot(e.clientX - cx, e.clientY - cy) > rad + 24) {
      const ap = document.getElementById('app'), vw = (ap && ap.clientWidth) || innerWidth, vh = (ap && ap.clientHeight) || innerHeight;   // (the game's own box: on an iPhone Home Screen app it can reach below innerHeight)
      bx = clamp(e.clientX, rad + 6, vw - rad - 6); by = clamp(e.clientY, rad + 6, vh - rad - 6);
    }
    sc = { x: bx, y: by };
    stick.style.transform = `translate(${bx - cx}px,${by - cy}px)`; stick.classList.add('live');
    stickMove(e);
  };
  const stickMove = (e) => {
    if (e.pointerId !== sid) return;
    let dx = e.clientX - sc.x, dy = e.clientY - sc.y; const l = Math.hypot(dx, dy); if (l > R) { dx *= R / l; dy *= R / l; }
    knob.style.transform = `translate(${dx}px,${dy}px)`; input.touch.jx = shape(dx / R); input.touch.jy = shape(dy / R);
  };
  const stickEnd = (e) => {
    if (e && e.pointerId !== sid) return;
    sid = null; knob.style.transform = ''; stick.style.transform = ''; stick.classList.remove('live'); input.touch.jx = input.touch.jy = 0;
  };
  zone.addEventListener('pointerdown', stickDown);
  zone.addEventListener('pointermove', stickMove);
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(ev, stickEnd);
  // ---- buttons: hold ones (gas/brake/boost/up/down) can be slid between; E and the radio fire on touch ----
  const btns = [...box.querySelectorAll('.tb')], held = new Map();
  const pick = (x, y) => {      // the button under the finger, or the nearest one within a forgiving 18 px
    let best = null, bd = 18;
    for (const b of btns) {
      if (!b.offsetParent) continue;
      const r = b.getBoundingClientRect(), d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  };
  const sync = () => {
    for (const k of ['gas', 'brake', 'boost', 'up', 'down']) input.touch[k] = 0;
    for (const b of btns) b.classList.remove('on');
    for (const b of held.values()) { b.classList.add('on'); if (b.dataset.k) input.touch[b.dataset.k] = 1; }
  };
  box.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const b = pick(e.clientX, e.clientY); if (!b) return;
    try { box.setPointerCapture(e.pointerId); } catch (err) { }
    if (b.dataset.a) { input.press(b.dataset.a); b.classList.add('on'); setTimeout(() => sync(), 140); haptic(input, 8); return; }
    held.set(e.pointerId, b); sync();
  });
  box.addEventListener('pointermove', e => {
    const cur = held.get(e.pointerId); if (!cur) return;
    const b = pick(e.clientX, e.clientY);
    if (b && b !== cur && b.dataset.k) { held.set(e.pointerId, b); sync(); haptic(input, 4); }   // slid onto another hold button
  });
  const btnEnd = (e) => { if (held.delete(e.pointerId)) sync(); };
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) box.addEventListener(ev, btnEnd);
  // ---- open screen: one finger looks around, two fingers pinch-zoom, double-tap recentres ----
  const cv = root.querySelector('canvas'), looks = new Map(); let pinchD = 0, lastTap = { t: 0, x: 0, y: 0 };
  cv.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    looks.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), x0: e.clientX, y0: e.clientY });
    input.look.active = true;
    if (looks.size === 2) { const [a, b] = [...looks.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  cv.addEventListener('pointermove', e => {
    const p = looks.get(e.pointerId); if (!p) return;
    if (looks.size >= 2) {
      p.x = e.clientX; p.y = e.clientY;
      const [a, b] = [...looks.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchD > 10 && d > 10) input.zoomMul *= pinchD / d;     // fingers apart = closer camera
      pinchD = d; return;
    }
    input.look.x += (e.clientX - p.x) * 0.0085; input.look.y += (e.clientY - p.y) * 0.0055; input.look.t = 0;
    p.x = e.clientX; p.y = e.clientY;
  });
  const lookEnd = (e) => {
    const p = looks.get(e.pointerId); if (!p) return;
    looks.delete(e.pointerId); if (looks.size < 2) pinchD = 0;
    if (!looks.size) input.look.active = false;
    const now = performance.now();
    if (e.type === 'pointerup' && now - p.t < 250 && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 12) {   // a tap
      if (now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) { input.look.t = 99; lastTap.t = 0; haptic(input, 6); }
      else lastTap = { t: now, x: e.clientX, y: e.clientY };
    }
  };
  for (const ev of ['pointerup', 'pointercancel']) cv.addEventListener(ev, lookEnd);
  // ---- never leave a control stuck down: app switch, notification shade, lost focus ----
  const reset = () => { held.clear(); sync(); stickEnd(); looks.clear(); pinchD = 0; input.look.active = false; };
  input.resetTouch = reset;
  addEventListener('blur', reset); addEventListener('pagehide', reset);
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
  // stop the browser's own long-press menu and page pinch-zoom (iOS) from fighting the game
  root.addEventListener('contextmenu', e => e.preventDefault());
  for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, e => e.preventDefault());
  let mode = 'bike', canAct = '';
  return {
    el: wrap,
    setMode(kind) {
      mode = kind; wrap.dataset.mode = kind; input.vmode = kind;
      wrap.querySelector('#tGas').textContent = kind === 'heli' ? 'FWD' : 'GAS';
      wrap.querySelector('#tBrake').textContent = kind === 'boat' ? 'REV' : 'BRAKE';
    },
    // the E button lights up and says what it will do whenever an action is available
    action(label) { if (label === canAct) return; canAct = label; act.classList.toggle('can', !!label); actL.textContent = label || ''; if (label) haptic(input, 10); },
    show(v) { wrap.style.display = v ? '' : 'none'; if (!v) reset(); },
  };
}
