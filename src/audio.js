// Fully procedural audio: engine synths, SFX, ambience and a generative island-music band.
import { mulberry, clamp } from './core.js';

const mtof = (m) => 440 * Math.pow(2, ((Number.isFinite(m) ? m : 67) - 69) / 12);
// Each Garage ride's own engine voice, over the same CC0 recordings (v91: "make sure each different type of
// transportation has a different sound"). Bo's three keep the plain recordings. pitch: the engine's note (and, on a
// helicopter, its blade beat); bright: the filter's opening; drive: grit; eq: tone; trem: an engine beat (a twin's
// lope, a diesel's chug); layers: what the recording hasn't got — a sub rumble, a turbine or tail-rotor whine, a
// racing outboard's scream. Layer and beat functions get s: { f: the firing note now (Hz), r: revs 0-1, thr, work }.
// level: matched by ear-ish to Bo's (equal loudness, a dB more for the deep ones, a dB less for the bright ones).
const VOICE = {
  trail: { pitch: 1.45, bright: 1.2, drive: 1.8, level: 0.42, eq: [['highpass', 140], ['peaking', 1900, 5, 1.2]],          // a single-cylinder dirt bike: high, buzzy, raspy
    layers: [{ type: 'square', bp: [1400, 2], at: (s) => [s.f, 0.05 * (0.4 + 0.6 * s.thr)] }] },
  tourer: { pitch: 0.72, bright: 0.65, level: 0.94, eq: [['lowshelf', 160, 5], ['highshelf', 3000, -4]],                       // a big touring twin: low, smooth, loping
    trem: { depth: 0.22, rate: (s) => s.f * 0.5 }, layers: [{ type: 'sine', at: (s) => [s.f * 0.5, 0.12] }] },
  skycam: { pitch: 1.3, bright: 1.2, level: 0.83, eq: [['highpass', 180], ['peaking', 3200, 3, 1]],                                      // light and quick: a faster, thinner beat and a tail-rotor whine
    layers: [{ type: 'sine', at: (s) => [2300 + 500 * s.work, 0.022] }] },
  rescue: { pitch: 0.8, bright: 0.8, level: 0.95, eq: [['lowshelf', 120, 6]],                                               // big twin-turbine: a slower, heavier thump under two turbines' whine
    layers: [{ type: 'sine', at: (s) => [4200 + 600 * s.work, 0.026] }, { type: 'sine', at: (s) => [4206 + 600 * s.work, 0.018] }] },
  work: { pitch: 0.66, bright: 0.6, level: 0.9, eq: [['lowshelf', 140, 7], ['peaking', 600, 3, 0.8]],                       // an inboard diesel: low, boxy, chugging
    trem: { depth: 0.3, rate: (s) => 7 + 9 * s.r }, layers: [{ type: 'sine', at: (s) => [30 + 50 * s.r, 0.1] }] },
  racer: { pitch: 1.42, bright: 1.4, drive: 1.6, level: 0.54, eq: [['highpass', 120], ['peaking', 2600, 5, 1.4]],            // a racing outboard: high, bright, screaming
    layers: [{ type: 'sawtooth', bp: [1800, 1.6], at: (s) => [80 + 260 * s.r, 0.05 * (0.3 + 0.7 * s.thr)] }] },
};
const driveCurves = {};
const driveCurve = (k) => driveCurves[k] || (driveCurves[k] = (() => { const c = new Float32Array(1024), n = Math.tanh(k); for (let i = 0; i < 1024; i++) c[i] = Math.tanh(k * (i / 511.5 - 1)) / n; return c; })());
export class Audio {
  constructor() { this.ctx = null; this.on = false; this.vol = { music: 0.55, sfx: 0.8 }; this.listener = { x: 0, z: 0 }; this.kind = null; this.music = null; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }
    const ctx = this.ctx = new AC();
    this.comp = ctx.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 4; this.comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(this.comp);
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.vol.sfx; this.sfx.connect(this.master);
    this.mus = ctx.createGain(); this.mus.gain.value = this.vol.music; this.mus.connect(this.master);
    this.duck = ctx.createGain(); this.duck.connect(this.mus);
    // reverb for music
    this.verb = ctx.createConvolver(); this.verb.buffer = this.impulse(2.2); const vg = ctx.createGain(); vg.gain.value = 0.22; this.verb.connect(vg); vg.connect(this.mus);
    const n = ctx.sampleRate * 2, nb = ctx.createBuffer(1, n, ctx.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    // ambience: wind + surf
    this.ambs = []; this.bank = {};
    this.wind = this.ambLoop('wind', 'bandpass', 700, 0.6, 1.7); this.surf = this.ambLoop('surf', 'lowpass', 520, 0.8, 2.1); this.birds = this.ambLoop('birds', 'lowpass', 18000, 0.5, 1, true);
    this.on = true; this.loadBank();
    this.music = new Music(this);
  }
  // ---------- recorded sound bank: CC0 and public-domain field recordings (Freesound, NOAA; see credits) ----------
  loadBank() {
    if (this.bankP || !this.ctx) return this.bankP; const ctx = this.ctx;
    const load = (man, keys) => Promise.all(keys.map((k) => fetch('audio/sfx/' + k + '.mp3').then((r) => (r.ok ? r.arrayBuffer() : null)).then((ab) => ab && new Promise((res) => {
      try { ctx.decodeAudioData(ab, (b) => { this.bank[k] = { b, m: man[k] }; res(); }, () => res()); } catch (e) { res(); }
    })).catch(() => null)));
    // engines first (~170 KB): the vehicle you are sitting on should sound right within a second; ambience and effects follow
    const ENG = ['bike_idle', 'bike_rev', 'heli', 'boat_idle', 'boat_run'];
    this.bankP = fetch('audio/sfx/sfx.json').then((r) => (r.ok ? r.json() : null)).then((man) => {
      if (!man) return null;
      const keys = Object.keys(man);
      return load(man, keys.filter((k) => ENG.includes(k))).then(() => this.onEngines()).then(() => load(man, keys.filter((k) => !ENG.includes(k))));
    }).then(() => this.onBank()).catch(() => this.onEngines());
    return this.bankP;
  }
  has(k) { return !!(this.bank && this.bank[k]); }
  onEngines() {                 // rebuild the engine on its recordings (or, if they failed, let the synth take over)
    this.bankDone = true; if (this.waitT) { clearTimeout(this.waitT); this.waitT = 0; }
    if (this.kind && !(this.eng && this.eng.rec)) { const k = this.kind, r = this.ride; this.kind = null; this.setVehicle(k, r); }
  }
  onBank() {                    // swap the hiss stand-ins for the recordings
    this.onEngines();
    for (const a of this.ambs) this.attach(a);
  }
  // a looping recording [loopStart, loopEnd) (the file carries pre- and post-roll so any decoder delay stays seamless)
  sampleLoop(k, dest, rate = 1) {
    const { b, m } = this.bank[k], ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = m.loopStart; s.loopEnd = m.loopEnd; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = 0; s.connect(g); g.connect(dest); s.start(0, m.loopStart + Math.random() * (m.loopEnd - m.loopStart)); return { s, g };
  }
  // an ambience bed: hiss through a filter until its recording arrives (k: level of the recording relative to the hiss)
  ambLoop(name, type, freq, q, k = 1, silentUntilRec = false) {
    const ctx = this.ctx, f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0; const kg = ctx.createGain(); kg.gain.value = silentUntilRec ? 0 : 1; f.connect(kg); kg.connect(g); g.connect(this.sfx);
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.connect(f); s.start();
    const a = { name, s, f, g, kg, k, rec: false }; this.ambs.push(a); if (this.has(name)) this.attach(a); return a;
  }
  attach(a) {
    if (a.rec || !this.has(a.name)) return;
    const { b, m } = this.bank[a.name], ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = m.loopStart; s.loopEnd = m.loopEnd;
    a.f.type = 'lowpass'; a.f.Q.value = 0.5; a.f.frequency.setValueAtTime(16000, ctx.currentTime); a.kg.gain.setValueAtTime(a.k, ctx.currentTime);
    s.connect(a.f); s.start(0, m.loopStart + Math.random() * (m.loopEnd - m.loopStart));
    try { a.s.stop(); } catch (e) { } a.s.disconnect(); a.s = s; a.rec = true;
  }
  // tone control for an ambience: the hiss is shaped by a band filter, a recording only by a gentle top cut
  ambTone(a, hissF, recF, tau) { a.f.frequency.setTargetAtTime(a.rec ? recF : hissF, this.ctx.currentTime, tau); }
  // a recorded one-shot; false if the bank hasn't got it (the caller then synthesises)
  play(k, vol = 1, rate = 1, o = {}) {
    if (!this.on || !this.has(k) || vol <= 0.001) return false;
    const ctx = this.ctx, { b } = this.bank[k], s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate;
    const g = ctx.createGain(), t = ctx.currentTime + (o.when || 0); g.gain.value = vol; let n = s;
    if (o.lp > 0) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; s.connect(f); n = f; }
    n.connect(g); g.connect(o.dest || this.sfx);
    if (o.fadeIn) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + o.fadeIn); }
    if (o.fade) { g.gain.setValueAtTime(vol, t + o.fade[0]); g.gain.linearRampToValueAtTime(0.0001, t + o.fade[0] + o.fade[1]); }
    s.start(t, o.offset || 0); if (o.dur) s.stop(t + o.dur);
    return true;
  }
  impulse(sec) { const ctx = this.ctx, len = ctx.sampleRate * sec, b = ctx.createBuffer(2, len, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); } return b; }
  noiseLoop(type, freq, q) { const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.sfx); s.start(); return { s, f, g }; }
  setVol(music, sfx) { this.vol.music = music; this.vol.sfx = sfx; if (!this.ctx) return; this.mus.gain.setTargetAtTime(music, this.ctx.currentTime, 0.1); this.sfx.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.1); }
  suspend(v) { if (!this.ctx) return; if (v) this.ctx.suspend(); else this.ctx.resume(); }
  // ---------- engines ----------
  setVehicle(kind, ride = null) {
    if (!this.on || (this.kind === kind && this.ride === (ride || null))) return;
    const ctx = this.ctx, t = ctx.currentTime;
    if (this.eng) { const e = this.eng; e.out.gain.setTargetAtTime(0, t, 0.08); setTimeout(() => e.nodes.forEach(n => { try { n.stop(); } catch (er) { } }), 500); }
    this.kind = kind; this.ride = ride || null;
    const out = ctx.createGain(); out.gain.value = 0; out.connect(this.sfx);
    const V = VOICE[this.ride] || null;
    const nodes = []; const e = { out, nodes, kind, V };
    const recs = kind === 'bike' ? ['bike_idle', 'bike_rev'] : kind === 'heli' ? ['heli'] : ['boat_idle', 'boat_run'];
    // while the recordings are still decoding (the first second or two after Play), stay quiet rather than start the synth and swap
    if (this.bankP && !this.bankDone && !recs.every((k) => this.has(k))) {
      e.wait = true; this.eng = e;
      if (!this.waitT) this.waitT = setTimeout(() => { this.waitT = 0; if (!this.bankDone && this.kind) { const k = this.kind, r = this.ride; this.kind = null; this.bankDone = true; this.setVehicle(k, r); } }, 4000);
      return;
    }
    if (recs.every((k) => this.has(k))) {           // recorded engines: loops pitched with the revs, crossfaded across the range
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6; lp.frequency.value = 4000;
      // the ride's voice between the loops and the filter: grit, then tone; its engine beat after the filter
      const pre = [];
      if (V && V.drive) { const sh = ctx.createWaveShaper(); sh.curve = driveCurve(V.drive); sh.oversample = '2x'; pre.push(sh); }
      for (const [type, f, gain, q] of (V && V.eq) || []) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (gain !== undefined) b.gain.value = gain; if (q) b.Q.value = q; pre.push(b); }
      pre.forEach((n, i) => n.connect(pre[i + 1] || lp));
      if (V && V.trem) {
        const tg = ctx.createGain(); tg.gain.value = 1 - V.trem.depth; const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 10;
        const lg = ctx.createGain(); lg.gain.value = V.trem.depth; lfo.connect(lg); lg.connect(tg.gain); lp.connect(tg); tg.connect(out); lfo.start(); nodes.push(lfo); e.tlfo = lfo;
      } else lp.connect(out);
      const L = recs.map((k) => { const l = this.sampleLoop(k, pre[0] || lp); nodes.push(l.s); return l; });
      e.lay = ((V && V.layers) || []).map((Y) => {
        const o = ctx.createOscillator(); o.type = Y.type || 'sine'; const g = ctx.createGain(); g.gain.value = 0; let n = o;
        if (Y.bp) { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = Y.bp[0]; b.Q.value = Y.bp[1]; o.connect(b); n = b; }
        n.connect(g); g.connect(out); o.start(); nodes.push(o); return { o, g, Y };
      });
      Object.assign(e, { rec: true, lp, L, f0: recs.map((k) => this.bank[k].m.f0 || 1) });
      out.gain.setTargetAtTime(0.4 * ((V && V.level) || 1), t + 0.05, 0.2); this.eng = e; return;
    }
    if (kind === 'bike') {
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; const o2 = ctx.createOscillator(); o2.type = 'square';
      const sh = ctx.createWaveShaper(); const curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 2.6); } sh.curve = curve;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2.2;
      const am = ctx.createGain(); const lfo = ctx.createOscillator(); lfo.type = 'sine'; const lg = ctx.createGain(); lg.gain.value = 0.35; lfo.connect(lg); lg.connect(am.gain); am.gain.value = 0.7;
      const g1 = ctx.createGain(); g1.gain.value = 0.5; const g2 = ctx.createGain(); g2.gain.value = 0.35;
      o1.connect(g1); o2.connect(g2); g1.connect(sh); g2.connect(sh); sh.connect(lp); lp.connect(am); am.connect(out);
      o1.start(); o2.start(); lfo.start(); nodes.push(o1, o2, lfo); Object.assign(e, { o1, o2, lp, lfo });
    } else if (kind === 'heli') {
      const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340; lp.Q.value = 1.4;
      const am = ctx.createGain(); am.gain.value = 0.45;
      const lfo = ctx.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = 11; const lg = ctx.createGain(); lg.gain.value = 0.55; lfo.connect(lg); lg.connect(am.gain);
      s.connect(lp); lp.connect(am); am.connect(out);
      const w1 = ctx.createOscillator(); w1.type = 'sine'; w1.frequency.value = 1650; const wg = ctx.createGain(); wg.gain.value = 0.018; w1.connect(wg); wg.connect(out);
      const hum = ctx.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 52; const hl = ctx.createBiquadFilter(); hl.type = 'lowpass'; hl.frequency.value = 180; const hg = ctx.createGain(); hg.gain.value = 0.12; hum.connect(hl); hl.connect(hg); hg.connect(out);
      s.start(); lfo.start(); w1.start(); hum.start(); nodes.push(s, lfo, w1, hum); Object.assign(e, { lfo, w1, lp, hum });
    } else {
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 3;
      const g1 = ctx.createGain(); g1.gain.value = 0.55; o1.connect(lp); lp.connect(g1); g1.connect(out);
      const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.7; const wg = ctx.createGain(); wg.gain.value = 0; s.connect(bp); bp.connect(wg); wg.connect(out);
      o1.start(); s.start(); nodes.push(o1, s); Object.assign(e, { o1, lp, wg, bp });
    }
    out.gain.setTargetAtTime(kind === 'heli' ? 0.5 : 0.32, t + 0.05, 0.2);
    this.eng = e;
  }
  engine(v, I, dt, nearCoast, inMenu) {
    if (!this.on || !this.eng || this.eng.wait) return;
    // another ride of the same kind (the Garage, a job's pick, a borrowed story ride): its own voice
    if ((v.rideId || null) !== this.ride && v.kind === this.kind) { this.setVehicle(v.kind, v.rideId); if (!this.eng || this.eng.wait) return; }
    const e = this.eng, t = this.ctx.currentTime, k = 0.06, V = e.V, P = V ? V.pitch : 1, B = V ? V.bright : 1, lv = V ? V.level || 1 : 1;
    const s = { f: 0, r: 0, thr: I.throttle || 0, work: 0 };   // for the ride's engine beat and layers
    // with the radio on, the engine sits under the music (it used to drown the songs out)
    const rk = this.music && this.music.playing && !this.music.band ? 0.55 : 1;
    const sp = v.kmh();
    const sm = (x, a, b) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
    if (e.rec && e.kind === 'bike') {
      const r = v.crashT > 0 ? 0.15 : v.rpm, thr = I.throttle, f0 = 38 + Math.max(0, r - 0.22) * 130, f = f0 * P, w = sm(f0, 44, 60);          // f: the firing note we want (Hz)
      e.L[0].s.playbackRate.setTargetAtTime(clamp(f / e.f0[0], 0.5 * P, 2.4 * P), t, k); e.L[1].s.playbackRate.setTargetAtTime(clamp(f / e.f0[1], 0.4 * P, 2.8 * P), t, k);
      e.L[0].g.gain.setTargetAtTime(Math.cos(w * Math.PI / 2), t, k); e.L[1].g.gain.setTargetAtTime(Math.sin(w * Math.PI / 2) * (0.7 + 0.3 * thr), t, k);
      e.lp.frequency.setTargetAtTime(Math.min(16000, (800 + 7200 * (0.25 + 0.75 * thr) * (0.35 + 0.65 * r) + (v.boosting ? 2500 : 0)) * B), t, k);
      e.out.gain.setTargetAtTime(inMenu ? 0 : (0.5 + 0.24 * thr) * rk * lv, t, 0.1);
      s.f = f; s.r = r;
    } else if (e.rec && e.kind === 'heli') {
      const rot = v.rotor || 1, work = Math.min(1, Math.abs(I.lift) * 0.6 + Math.abs(I.pitch) * 0.3 + (v.cruise || 0) * 0.6);
      e.L[0].s.playbackRate.setTargetAtTime((0.9 + 0.06 * rot + 0.08 * work + (v.boosting ? 0.05 : 0)) * P, t, k); e.L[0].g.gain.setTargetAtTime(1, t, k);
      e.lp.frequency.setTargetAtTime(Math.min(16000, (2200 + 5000 * work) * B), t, 0.15);
      e.out.gain.setTargetAtTime(inMenu ? 0 : (0.36 + 0.12 * work + (v.boosting ? 0.06 : 0)) * rk * lv, t, 0.1);
      s.work = work; s.r = work;
    } else if (e.rec) {
      const r = v.rpm || 0.2, thr = I.throttle, w = sm(sp, 6, 45);
      e.L[0].s.playbackRate.setTargetAtTime((0.85 + 0.5 * r) * P, t, k); e.L[1].s.playbackRate.setTargetAtTime((0.8 + 0.3 * Math.min(1, sp / 90) + 0.1 * thr + (v.boosting ? 0.08 : 0)) * P, t, k);
      e.L[0].g.gain.setTargetAtTime(Math.cos(w * Math.PI / 2), t, k); e.L[1].g.gain.setTargetAtTime(Math.sin(w * Math.PI / 2), t, k);
      e.lp.frequency.setTargetAtTime(Math.min(16000, (1200 + 6000 * (0.3 + 0.7 * thr)) * B), t, k);
      e.out.gain.setTargetAtTime(inMenu ? 0 : (0.34 + 0.2 * thr) * rk * lv, t, 0.1);
      s.f = (34 + r * 118) * P; s.r = r;
    } else if (e.kind === 'bike') {
      const r = v.crashT > 0 ? 0.15 : v.rpm;
      const f = (42 + r * 205) * P;
      e.o1.frequency.setTargetAtTime(f, t, k); e.o2.frequency.setTargetAtTime(f * 0.5, t, k); e.lfo.frequency.setTargetAtTime(f * 0.25, t, k);
      e.lp.frequency.setTargetAtTime((500 + 2600 * (0.3 + 0.7 * I.throttle) * r + (v.boosting ? 900 : 0)) * B, t, k);
      e.out.gain.setTargetAtTime(inMenu ? 0 : (0.2 + 0.18 * I.throttle) * rk * lv, t, 0.1);
    } else if (e.kind === 'heli') {
      const rot = v.rotor || 1;
      e.lfo.frequency.setTargetAtTime((10 + Math.abs(I.lift) * 1.5 + Math.abs(I.pitch) * 1 + (v.boosting ? 1.5 : 0) + (v.cruise || 0) * 3) * P, t, k);
      e.w1.frequency.setTargetAtTime((1500 + rot * 300 + (v.boosting ? 250 : 0) + (v.cruise || 0) * 600) * P, t, k);
      e.lp.frequency.setTargetAtTime((300 + Math.abs(I.lift) * 120 + (v.cruise || 0) * 300) * B, t, k);
      e.out.gain.setTargetAtTime(inMenu ? 0 : (0.42 + (v.boosting ? 0.1 : 0)) * rk * lv, t, 0.1);
    } else {
      const r = v.rpm || 0.2; const f = (34 + r * 118) * P;
      e.o1.frequency.setTargetAtTime(f, t, k); e.lp.frequency.setTargetAtTime((260 + r * 900 + (v.boosting ? 400 : 0)) * B, t, k);
      e.wg.gain.setTargetAtTime(Math.min(0.5, sp / 140), t, 0.1); e.bp.frequency.setTargetAtTime(600 + sp * 6, t, 0.1);
      e.out.gain.setTargetAtTime(inMenu ? 0 : (0.22 + 0.16 * I.throttle) * rk * lv, t, 0.1);
    }
    // the ride's engine beat and its layers (recorded engines only: the stand-in synths just take its pitch and tone)
    if (e.tlfo) e.tlfo.frequency.setTargetAtTime(Math.max(0.5, V.trem.rate(s)), t, k);
    if (e.lay) for (const { o, g, Y } of e.lay) { const [f, gn] = Y.at(s); o.frequency.setTargetAtTime(Math.max(10, f), t, k); g.gain.setTargetAtTime(gn, t, 0.1); }
    const ws = Math.min(1, (sp / 260) ** 1.6) * (inMenu ? 0 : 1);
    this.wind.g.gain.setTargetAtTime(ws * 0.35, t, 0.2); this.ambTone(this.wind, 400 + sp * 4, 500 + sp * 22, 0.2);
    // the recorded surf brings its own sets of waves; the hiss needed a slow swell painted on
    const sw = inMenu ? 0 : nearCoast * (this.surf.rec ? 1 : 0.55 + 0.45 * Math.sin(t * 0.7) * Math.sin(t * 0.23));
    this.surf.g.gain.setTargetAtTime(Math.max(0, sw) * 0.16, t, 0.3);
    // birdsong (mynas and sparrows) around you on land by day, below cruising speed; a rooster now and then
    const land = e.kind === 'bike' || (e.kind === 'heli' && v.landed), day = 1 - (this.night || 0), bw = inMenu || !land ? 0 : day * (1 - sm(sp, 25, 70)) * 0.2;
    this.birds.g.gain.setTargetAtTime(bw, t, 0.8);
    this.roosterT = (this.roosterT ?? 40) - dt;
    if (this.roosterT < 0) { this.roosterT = 70 + Math.random() * 110; if (bw > 0.1 && Math.random() < 0.45) this.play('rooster', 0.16 + Math.random() * 0.12, 0.95 + Math.random() * 0.1, { lp: 3000 + Math.random() * 3000 }); }
  }
  // a cat at the Lānaʻi Cat Sanctuary: a short "mi-aow", the voice rising then falling through two formants
  meow(vol = 0.3, pitch = 1) {
    if (!this.on || !this.ctx) return; const ctx = this.ctx, t = ctx.currentTime + 0.01, d = 0.42 + Math.random() * 0.35, f0 = 480 * pitch;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * 0.85, t); o.frequency.linearRampToValueAtTime(f0 * 1.45, t + d * 0.35); o.frequency.linearRampToValueAtTime(f0 * 0.9, t + d);
    const b1 = ctx.createBiquadFilter(); b1.type = 'bandpass'; b1.Q.value = 4; b1.frequency.setValueAtTime(700, t); b1.frequency.linearRampToValueAtTime(1400, t + d * 0.4); b1.frequency.linearRampToValueAtTime(800, t + d);
    const b2 = ctx.createBiquadFilter(); b2.type = 'bandpass'; b2.Q.value = 6; b2.frequency.value = 2600 * pitch;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.06); g.gain.setValueAtTime(vol, t + d * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    o.connect(b1); o.connect(b2); b2.connect(g2); b1.connect(g); g2.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + d + 0.05);
  }
  // ---------- sfx helpers ----------
  env(node, t, a, peak, dec) { node.gain.setValueAtTime(0.0001, t); node.gain.linearRampToValueAtTime(peak, t + a); node.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
  tone(type, f0, f1, dur, vol, when = 0, dest = null) {
    if (!this.on) return; const ctx = this.ctx, t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain(); this.env(g, t, 0.005, vol, dur); o.connect(g); g.connect(dest || this.sfx); o.start(t); o.stop(t + dur + 0.05);
  }
  noise(type, f0, f1, q, dur, vol, when = 0, dest = null) {
    if (!this.on) return; const ctx = this.ctx, t = ctx.currentTime + when;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain(); this.env(g, t, 0.004, vol, dur); s.connect(f); f.connect(g); g.connect(dest || this.sfx); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  dist(x, z) { const d = Math.hypot(x - this.listener.x, z - this.listener.z); return clamp(1 - d / 600, 0, 1); }
  thud(i = 0.5) { if (this.play('thud', 0.95 * i, 0.9 + Math.random() * 0.2)) return; this.tone('sine', 110, 40, 0.25, 0.5 * i); this.noise('lowpass', 900, 120, 1, 0.18, 0.4 * i); }
  crash(big) { if (this.play('crash', big ? 1.1 : 1, big ? 0.92 : 1.05)) { if (!big) this.play('clank', 0.45); return; } this.noise('lowpass', 3000, 90, 0.8, big ? 1.4 : 0.9, 0.9); this.tone('sine', 90, 30, 0.6, 0.8); this.tone('square', 230, 140, 0.35, 0.12, 0.05); if (big) this.noise('bandpass', 400, 60, 0.6, 2.2, 0.5, 0.1); }
  splash(i = 0.8) { if (this.play('splash', 0.7 * i, 0.85 + Math.random() * 0.3)) return; this.noise('bandpass', 1400, 180, 0.9, 1.1, 0.55 * i); this.noise('highpass', 3000, 1500, 0.5, 0.5, 0.2 * i, 0.05); }
  whoosh() { if (this.play('whoosh', 0.5, 0.9 + Math.random() * 0.2)) return; this.noise('bandpass', 300, 2400, 1.5, 0.6, 0.35); }
  // a tour helicopter going over: filtered noise chopped by the blades (~15 per second), swelling and falling away
  heliPass(v = 1) {
    if (!this.on) return; const ctx = this.ctx, t = ctx.currentTime, dur = 5.5;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.8; f.frequency.setValueAtTime(760, t); f.frequency.exponentialRampToValueAtTime(330, t + dur);
    const am = ctx.createGain(); am.gain.value = 0.55;
    const lfo = ctx.createOscillator(); lfo.type = 'triangle'; lfo.frequency.setValueAtTime(17, t); lfo.frequency.linearRampToValueAtTime(14, t + dur);
    const depth = ctx.createGain(); depth.gain.value = 0.45; lfo.connect(depth); depth.connect(am.gain);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.3 * v, t + dur * 0.45); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(am); am.connect(g); g.connect(this.sfx);
    s.start(t, Math.random()); lfo.start(t); s.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  }
  jetPass(jet) { if (this.play(jet ? 'jet' : 'plane', jet ? 0.25 : 0.32)) return; this.noise('lowpass', jet ? 380 : 260, jet ? 1600 : 700, 0.7, jet ? 4.5 : 3.2, jet ? 0.32 : 0.18); this.noise('bandpass', jet ? 2600 : 900, jet ? 1200 : 500, 3, jet ? 3.5 : 2.5, 0.06); }
  shift() { this.noise('highpass', 2000, 1500, 0.7, 0.04, 0.12); }
  horn(x, z, v = 1) { const d = x === undefined ? 1 : this.dist(x, z); if (d <= 0) return; if (this.play('horn', 0.31 * v * d * (x === undefined ? 1.2 : 1), 0.94 + Math.random() * 0.12, { lp: x === undefined ? 0 : 2500 + 9000 * d })) return; this.tone('square', 415, 415, 0.45, 0.07 * v * d); this.tone('square', 523, 523, 0.45, 0.06 * v * d); }
  blow(x, z) { const d = Math.max(0.15, this.dist(x, z)); this.noise('lowpass', 1800, 300, 0.7, 1.4, 0.3 * d); if (Math.random() < 0.5) this.whaleSong(); }
  whaleSong() { if (!this.on) return; if (this.play('whale', 0.17, 1, { offset: Math.random() * 10, dur: 8.5, lp: 2600, fadeIn: 0.3, fade: [6.5, 2] })) return; const ctx = this.ctx, t = ctx.currentTime; const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(320, t); o.frequency.exponentialRampToValueAtTime(170, t + 1.6); o.frequency.exponentialRampToValueAtTime(260, t + 2.6); const v = ctx.createOscillator(); v.frequency.value = 5; const vg = ctx.createGain(); vg.gain.value = 8; v.connect(vg); vg.connect(o.frequency); const g = ctx.createGain(); this.env(g, t, 0.4, 0.07, 2.6); o.connect(g); g.connect(this.verb); g.connect(this.sfx); o.start(t); v.start(t); o.stop(t + 3.2); v.stop(t + 3.2); }
  click() { this.tone('triangle', 1200, 900, 0.05, 0.12); }
  shutter() { if (this.play('shutter', 0.57)) return; this.noise('highpass', 4000, 3000, 0.5, 0.03, 0.5); this.noise('bandpass', 2200, 1800, 2, 0.05, 0.3, 0.07); }
  beep(hi) { this.tone('sine', hi ? 1046 : 659, hi ? 1046 : 659, hi ? 0.5 : 0.18, 0.25); }
  // thunder: a crack if it was close, then the long roll
  thunder(v = 0.6, near = false) {
    if (!this.on) return; v = Math.min(1, v);
    if (this.play('thunder', v * (near ? 0.55 : 0.32), near ? 1 : 0.8, near ? { offset: 6.6, dur: 7, fadeIn: 0.03, fade: [5.5, 1.5] } : { offset: 8, dur: 6.5, lp: 700, fadeIn: 0.4, fade: [4.5, 2] })) return;      // near: the crack; far: only the low roll
    if (near) this.noise('bandpass', 2600, 700, 0.8, 0.35, 0.5 * v);
    this.noise('lowpass', 420, 60, 0.7, 2.6 + Math.random() * 1.5, 0.75 * v, near ? 0.05 : 0.15);
    this.noise('lowpass', 160, 40, 0.6, 3.5, 0.5 * v, 0.6);
  }
  discover() { this.tone('sine', 784, 784, 0.18, 0.12); this.tone('sine', 1175, 1175, 0.32, 0.11, 0.11); this.tone('sine', 1568, 1568, 0.45, 0.08, 0.22); this.music && this.music.pluckNow(74, 0.2, 0.1); }
  checkpoint() { this.tone('sine', 880, 880, 0.12, 0.22); this.tone('sine', 1318, 1318, 0.25, 0.2, 0.08); this.music && this.music.pluckNow(79, 0.25); }
  cash() { this.tone('sine', 2093, 2093, 0.35, 0.12); this.tone('sine', 2637, 2637, 0.45, 0.1, 0.06); this.noise('highpass', 6000, 5000, 1, 0.08, 0.15); }
  pickup() { if (!this.music) return; [67, 71, 74, 79, 83].forEach((m, i) => this.music.pluckNow(m, 0.3, i * 0.06)); this.tone('sine', 1568, 3136, 0.4, 0.06, 0.3); }
  success() { if (!this.music) return; [55, 59, 62, 67, 71, 74, 79].forEach((m, i) => this.music.pluckNow(m, 0.33, i * 0.07)); this.music.steelSlide(67, 79, 1.6, 0.5); this.cash(); }
  fail() { if (!this.music) return; this.music.steelSlide(62, 50, 1.4, 0); this.tone('sine', 98, 55, 0.6, 0.3, 0.6); }
  boostOn() { this.noise('bandpass', 500, 3000, 2, 0.45, 0.22); }
}

// ---------------- Generative music ----------------
const CH = { // chord tones (MIDI pitch classes as semitone offsets from root) & root midi
  G: [55, [0, 4, 7]], C: [48, [0, 4, 7]], D7: [50, [0, 4, 7, 10]], D: [50, [0, 4, 7]], A: [45, [0, 4, 7]], Bm: [47, [0, 3, 7]], Em: [52, [0, 3, 7]],
  Am7: [45, [0, 3, 7, 10]], Fmaj7: [41, [0, 4, 7, 11]], Em7: [52, [0, 3, 7, 10]], Cmaj7: [48, [0, 4, 7, 11]], E: [52, [0, 4, 7]], B7: [47, [0, 4, 7, 10]], Dmaj7: [50, [0, 4, 7, 11]], G6: [55, [0, 4, 7, 9]], F: [41, [0, 4, 7]],
};
const SONGS = [
  { name: 'Kona Breeze (slack key)', bpm: 84, scale: [0, 2, 4, 7, 9], key: 55, prog: ['G', 'G', 'C', 'G', 'D7', 'D7', 'G', 'G', 'C', 'C', 'G', 'G6', 'D7', 'C', 'G', 'G'], style: 'slack' },
  { name: 'Island Riddim (Jawaiian)', bpm: 76, scale: [0, 2, 4, 7, 9], key: 50, prog: ['D', 'D', 'A', 'A', 'Bm', 'Bm', 'G', 'A'], style: 'riddim' },
  { name: 'Trade Wind Rush', bpm: 132, scale: [0, 3, 5, 7, 10], key: 52, prog: ['Em', 'Em', 'C', 'D', 'Em', 'Em', 'C', 'B7'], style: 'rush' },
  { name: 'Mahina Night', bpm: 68, scale: [0, 2, 4, 7, 9], key: 48, prog: ['Cmaj7', 'Fmaj7', 'Am7', 'G6', 'Cmaj7', 'Fmaj7', 'Em7', 'G6'], style: 'night' },
  // the radio's newer stations borrow a synth-band style as their fallback
  { name: 'Surf Rock 94.3', bpm: 132, scale: [0, 3, 5, 7, 10], key: 52, prog: ['Em', 'Em', 'C', 'D', 'Em', 'Em', 'C', 'B7'], style: 'rush' },
  { name: 'Lo-Fi 88.5', bpm: 68, scale: [0, 2, 4, 7, 9], key: 48, prog: ['Cmaj7', 'Fmaj7', 'Am7', 'G6', 'Cmaj7', 'Fmaj7', 'Em7', 'G6'], style: 'night' },
  { name: 'Dance 101.9', bpm: 120, scale: [0, 2, 4, 7, 9], key: 50, prog: ['D', 'D', 'A', 'A', 'Bm', 'Bm', 'G', 'A'], style: 'rush' },
  { name: 'Island 102.3', bpm: 84, scale: [0, 2, 4, 7, 9], key: 55, prog: ['G', 'G', 'C', 'G', 'D7', 'D7', 'G', 'G'], style: 'slack' },
  { name: 'Jazz 91.1', bpm: 68, scale: [0, 2, 4, 7, 9], key: 48, prog: ['Cmaj7', 'Fmaj7', 'Am7', 'G6', 'Cmaj7', 'Fmaj7', 'Em7', 'G6'], style: 'night' },
  { name: 'Irie 96.7', bpm: 76, scale: [0, 2, 4, 7, 9], key: 50, prog: ['D', 'D', 'A', 'A', 'Bm', 'Bm', 'G', 'A'], style: 'riddim' },
  { name: 'Beats 93.9', bpm: 84, scale: [0, 3, 5, 7, 10], key: 48, prog: ['Am7', 'Am7', 'Fmaj7', 'Em7', 'Am7', 'Am7', 'Fmaj7', 'G6'], style: 'night' },
  { name: 'Paniolo 99.1', bpm: 84, scale: [0, 2, 4, 7, 9], key: 55, prog: ['G', 'G', 'C', 'G', 'D7', 'D7', 'G', 'G'], style: 'slack' },
  { name: 'Kalikimaka 105.5', bpm: 84, scale: [0, 2, 4, 7, 9], key: 55, prog: ['G', 'G', 'C', 'G', 'D7', 'D7', 'G', 'G'], style: 'slack' },
];
// recorded soundtrack (MusicGen) per station; the synth band plays until a station's clips are decoded, or if they fail
// track lists per music programme (radio stations are in radio.js). 'radio/…' are full-length songs, streamed;
// the others are the original 30-second MusicGen clips (no longer on the radio, kept as the fallback programmes)
const R = (...n) => n.map(x => 'radio/' + x);
const CLIPS = [
  R('fp_ukulele_song', 'fp_happy_whistling_ukulele', 'fp_modern_island_jam', 'fp_palm_and_soul', 'fp_pina_colada', 'fp_natural_vibes', 'fp_sunday_dub'),   // (was the 78-rpm records)
  ['riddim_1', 'riddim_2'], ['rush_1', 'rush_2'], ['night_1', 'night_2'], ['rush_2'],
  R('fp_study_and_relax', 'fp_adding_the_sun', 'fp_wisdom_in_the_sun', 'fp_downtown_boogie', 'fp_be_chillin', 'fp_energizing', 'fp_three_am_west_end'),
  R('fp_arpent', 'fp_beat_one', 'fp_hear_what_they_say', 'fp_circuit', 'fp_beat_thee', 'fp_blippy_trance'),
  // 7 Aloha: Hawaiian ʻukulele (Monplaisir's Relaxing Ukulele, Kevin MacLeod)
  R('fp_ukulele_song', 'fp_red_hair_blue_sky', 'fp_happy_whistling_ukulele', 'fp_sincere_love', 'fp_time_gap', 'fp_the_lagoon', 'fp_first', 'fp_stay_quiet', 'fp_on_the_road_looking_at_your_feet', 'fp_floating_temple', 'fp_hop'),
  R('fp_groovin', 'fp_martini_sunset', 'fp_funkeriffic', 'fp_flutey_jazz', 'fp_fake_it_til_you_fake_it', 'fp_swing_maching', 'fp_stompin_at_midnight', 'fp_bass_meant_jazz'),
  // 9 Irie: reggae, dub and dancehall riddims
  R('fp_sunday_dub', 'fp_reggae_remix_a', 'fp_natural_vibes', 'fp_sunny_rasta', 'fp_ragga_c_jump_beat', 'fp_modern_island_jam', 'fp_reggae_sketch', 'fp_ragga_h_funky', 'fp_palm_and_soul', 'fp_ragga_q_party_chill', 'fp_ragga_p_space_palm', 'fp_ragga_l_cool_island', 'fp_pina_colada'),
  // 10 Beats: hip hop instrumentals (Frank Nora's Midnight Casette System, Kevin MacLeod)
  R('fp_hip_hop_a_outside', 'fp_rap_chill', 'fp_hippety_hop', 'fp_hip_hop_b_thick_beat', 'fp_urban_soft_groove', 'fp_hip_hop_lost_in_thought', 'fp_rap_funk', 'fp_hip_hop_c_wind_up', 'fp_wonder_flow', 'fp_rap_deep_groove', 'fp_hip_hop_driver', 'fp_chill_beat', 'fp_hip_hop_corp', 'fp_rap_light_and_heavy', 'fp_hip_hop_dark_shot'),
  // 11 Paniolo: country and bluegrass (Brian Boyko, Kevin MacLeod, Rafael Krux, *imp*)
  R('fp_born_barnstomers', 'fp_hillbilly_swing', 'fp_folk_song', 'fp_barnville', 'fp_long_trail', 'fp_acoustic_shifter'),
  // 12 Kalikimaka: Christmas and winter
  R('fp_deck_the_halls', 'fp_chill_bells', 'fp_we_wish_you_a_merry_christmas', 'fp_krampus_s_workshop', 'fp_morning_snowflake', 'fp_holiday_weasel', 'fp_snowdrop', 'fp_winter'),
];
// the song a station opens with is picked (and fetched into the browser cache) while the title screen is up, so the
// radio starts playing as soon as you tap Play instead of after a few seconds of download
const FIRST = {};
export function prefetchRadio(i) { const L = CLIPS[i]; if (!L) return; if (FIRST[i] === undefined) FIRST[i] = Math.floor(Math.random() * L.length); const n = L[FIRST[i]]; if (/^radio\//.test(n)) fetch('audio/' + n + '.mp3').catch(() => {}); }
export class Music {
  constructor(a) {
    this.a = a; this.ctx = a.ctx; this.cache = new Map(); this.song = 0; this.step = 0; this.next = 0; this.playing = false; this.rnd = mulberry(1); this.target = 0; this.fadeG = this.ctx.createGain(); this.fadeG.connect(a.duck); this.fadeG.connect(a.verb); this.dryG = this.ctx.createGain(); this.dryG.connect(a.duck); this.studio = true; this.band = true; this.bufs = new Map(); this.loads = new Map(); this.nextK = {}; this.clip = null; this.clipVol = 0.9; this.liveVol = 0.62; this.trackTok = 0; this.deck = null;
    this.timer = setInterval(() => this.tick(), 40);
  }
  get name() { return typeof this.song === 'string' ? 'Live radio' : SONGS[this.song].name; }
  fadeAll(fn) { fn(this.fadeG.gain); fn(this.dryG.gain); }
  start(i) {
    if (this.held) { this.song = i; this.playing = true; this.heldStart = true; this.stopClip(0.05); return; }   // (a mission card is up: it starts when the card closes)
    if (this._decks) for (const d of this._decks) d.heldPause = false;
    this.song = i; this.step = 0; this.next = this.ctx.currentTime + 0.1; this.playing = true; this.rnd = mulberry(7 + (typeof i === 'number' ? i : 0) * 13);
    const t = this.ctx.currentTime; this.fadeAll(g => { g.cancelScheduledValues(t); g.setValueAtTime(0.0001, t); g.linearRampToValueAtTime(1, t + 0.6); });
    this.stopClip(0.05);
    if (typeof i === 'string') { this.band = false; this.playLive(i); return; }   // a live station: i is its stream address
    if (this.studio && CLIPS[i]) { if (this.nextK[i] === undefined) this.nextK[i] = FIRST[i] ?? Math.floor(Math.random() * CLIPS[i].length); this.playTrack(i, this.nextK[i], true); return; }
    this.band = true;
  }
  // The radio streams songs through two <audio> elements that crossfade. Full-length songs run minutes: decoding them
  // into memory like the old 30-second clips would cost ~30 MB of PCM each, so they play straight from the file.
  decks() {
    if (this._decks) return this._decks;
    this._decks = [0, 1].map(() => {
      const el = document.createElement('audio'); el.preload = 'auto'; el.crossOrigin = 'anonymous';   // (not `new Audio()`: this module's own Audio class shadows it)
      const g = this.ctx.createGain(); g.gain.value = 0.0001; g.connect(this.dryG);
      try { this.ctx.createMediaElementSource(el).connect(g); } catch (e) { console.warn('radio deck', e); }
      return { el, g };
    });
    return this._decks;
  }
  // phones only let an <audio> element play after a tap: start both decks on silence inside the Play tap
  unlock() {
    for (const d of this.decks()) {
      if (d.ok) continue; const el = d.el;
      if (!el.src) el.src = 'audio/radio/silence.mp3';
      const p = el.play(); if (p && p.then) p.then(() => { d.ok = true; if (this.deck !== d) el.pause(); }).catch(() => {});
    }
  }
  playTrack(i, k, fromBand) {
    const list = CLIPS[i]; if (!list || !list.length) { this.band = true; return; }
    k = ((k % list.length) + list.length) % list.length;
    const D = this.decks(), cur = this.deck, nd = cur === D[0] ? D[1] : D[0], el = nd.el, tok = ++this.trackTok, name = list[k];
    const t = this.ctx.currentTime, X = 2.5;
    this.deck = nd; this.band = false; this.clip = { name }; this.nextK[i] = (k + 1) % list.length;
    el.onended = el.ontimeupdate = el.onerror = el.onplaying = null;
    if (el.dataset.trk !== name) { el.src = 'audio/' + name + '.mp3'; el.dataset.trk = name; } else { try { el.currentTime = 0; } catch (e) { } }
    nd.g.gain.cancelScheduledValues(t); nd.g.gain.setValueAtTime(fromBand ? 0.05 : 0.0001, t); nd.g.gain.linearRampToValueAtTime(this.clipVol, t + (fromBand ? 0.8 : X));
    if (cur) { cur.g.gain.cancelScheduledValues(t); cur.g.gain.setTargetAtTime(0.0001, t, X / 3); const ce = cur.el; setTimeout(() => { if (this.deck !== cur) { ce.pause(); this.hangUp(cur); this.preload(cur, list[this.nextK[i]]); } }, (X + 1.5) * 1000); }
    else { const other = D[0] === nd ? D[1] : D[0]; setTimeout(() => { if (this.deck === nd && tok === this.trackTok) this.preload(other, list[this.nextK[i]]); }, 4000); }
    const next = () => { if (tok === this.trackTok && this.playing && this.song === i) this.playTrack(i, this.nextK[i], false); };
    el.ontimeupdate = () => { if (el.duration && el.duration - el.currentTime < X + 0.5) { el.ontimeupdate = null; next(); } };   // crossfade into the next song
    el.onended = next;
    el.onplaying = () => { this.fails = 0; };
    el.onerror = () => { if (tok !== this.trackTok) return; this.fails = (this.fails || 0) + 1; if (this.fails > list.length) { this.fails = 0; this.band = true; this.next = this.ctx.currentTime + 0.1; return; } setTimeout(next, 300); };
    const p = el.play(); if (p && p.catch) p.catch(() => { if (tok === this.trackTok) setTimeout(() => { if (tok === this.trackTok && el.paused) el.onerror(); }, 1500); });
  }
  // a live station: the stream comes straight from the station's own server into the idle deck, fades in once it's
  // actually playing, and reconnects if it drops; after a few failures the game says so instead of sitting silent
  playLive(url) {
    const D = this.decks(), cur = this.deck, nd = cur === D[0] ? D[1] : D[0], el = nd.el, tok = ++this.trackTok, X = 1.4;
    this.deck = nd; this.band = false; this.clip = { name: 'live' }; this.liveFails = 0;
    el.onended = el.ontimeupdate = el.onerror = el.onplaying = el.onwaiting = null; clearTimeout(this.liveWD);
    const t = this.ctx.currentTime; nd.g.gain.cancelScheduledValues(t); nd.g.gain.setValueAtTime(0.0001, t);
    if (cur) { cur.g.gain.cancelScheduledValues(t); cur.g.gain.setTargetAtTime(0.0001, t, 0.4); const ce = cur.el; setTimeout(() => { if (this.deck !== cur) { ce.pause(); this.hangUp(cur); } }, 2200); }
    const tune = () => { up = false; el.src = url; el.dataset.trk = 'live'; el.preload = 'auto'; const p = el.play(); if (p && p.catch) p.catch(() => { if (tok === this.trackTok) setTimeout(() => { if (tok === this.trackTok && el.paused) retry(); }, 1500); }); };
    const retry = () => {
      if (tok !== this.trackTok) return; clearTimeout(this.liveWD);
      if (++this.liveFails > 3) { el.pause(); this.hangUp(nd); this.onLive && this.onLive('fail', url); return; }
      setTimeout(() => { if (tok === this.trackTok) tune(); }, 1200 * this.liveFails);
    };
    let up = false;
    const fadeUp = () => {
      if (up || this.deck !== nd || el.dataset.trk !== 'live' || this.song !== url) return; up = true; clearTimeout(this.liveWD); this.liveFails = 0;
      const t2 = this.ctx.currentTime; nd.g.gain.cancelScheduledValues(t2); nd.g.gain.setValueAtTime(Math.max(0.0001, nd.g.gain.value), t2); nd.g.gain.linearRampToValueAtTime(this.liveVol, t2 + X);
      this.onLive && this.onLive('on', url);
    };
    el.onplaying = fadeUp;
    el.ontimeupdate = () => { if (!up && el.currentTime > 1.5) fadeUp(); };   // (belt and braces: sound is coming in, so bring it up)
    el.onerror = el.onended = retry;
    el.onwaiting = () => { clearTimeout(this.liveWD); this.liveWD = setTimeout(() => { if (tok === this.trackTok && el.readyState < 3) retry(); }, 15000); };   // stalled: call back in
    this.liveWD = setTimeout(() => { if (tok === this.trackTok && el.readyState < 3) retry(); }, 15000);
    tune();
  }
  hangUp(d) { if (!d || d.el.dataset.trk !== 'live') return; d.el.removeAttribute('src'); delete d.el.dataset.trk; try { d.el.load(); } catch (e) { } }
  // the tab went into the background: a live stream would keep downloading into a muted graph, so hang up; call back on return
  pauseLive() { const d = this.deck; if (d && d.el.dataset.trk === 'live') { this.trackTok++; clearTimeout(this.liveWD); d.el.pause(); this.hangUp(d); this.liveParked = this.song; } }
  resumeLive() { if (this.held) return; const s = this.liveParked; this.liveParked = null; if (s && this.playing && this.song === s) this.playLive(s); }   // (not while a mission card holds the radio: it calls back when the card closes)
  // a mission card is up (a job's offer, a story line, how it went): the radio pauses — a song stops where it is, a live
  // station hangs up, the band stops — and picks up again once the last card closes. The pick-up waits a moment, so
  // cards that follow one another (a story line, then the chapter's results) don't let a blip of music through
  hold(on) {
    this.holds = Math.max(0, (this.holds || 0) + (on ? 1 : -1));
    if (this.holds > 0) {
      clearTimeout(this.relT); if (this.held) return; this.held = true;
      const t = this.ctx.currentTime; this.fadeAll(g => { g.cancelScheduledValues(t); g.setTargetAtTime(0.0001, t, 0.06); });
      clearTimeout(this.pauseT); this.pauseT = setTimeout(() => { if (!this.held) return; const d = this.deck; if (d && d.el.dataset.trk === 'live') this.pauseLive(); else if (d && this.clip && !d.el.paused) { d.el.pause(); d.heldPause = true; } }, 260);   // (once it's faded)
      return;
    }
    if (this.held) { clearTimeout(this.relT); this.relT = setTimeout(() => this.release(), 350); }
  }
  release() {
    if (this.holds > 0 || !this.held) return; this.held = false;
    if (!this.playing) return;
    if (this.heldStart) { this.heldStart = false; this.start(this.song); return; }   // a station picked meanwhile
    const t = this.ctx.currentTime; this.fadeAll(g => { g.cancelScheduledValues(t); g.setValueAtTime(0.0001, t); g.linearRampToValueAtTime(1, t + 0.6); });
    const d = this.deck;
    if (this.liveParked) this.resumeLive();
    else if (d && d.heldPause) { d.heldPause = false; const p = d.el.play(); if (p && p.catch) p.catch(() => {}); }
    if (this.band) this.next = this.ctx.currentTime + 0.1;   // (the band starts on the beat it's at, not a burst of the notes it missed)
  }
  // buffer the next song on the idle deck while this one plays
  preload(d, name) { if (!d || !name || d.el.dataset.trk === name || !d.ok) return; d.el.src = 'audio/' + name + '.mp3'; d.el.dataset.trk = name; d.el.preload = 'auto'; try { d.el.load(); } catch (e) { } }
  loadClip(n) {
    if (this.bufs.has(n)) return Promise.resolve(this.bufs.get(n));
    if (this.loads.has(n)) return this.loads.get(n);
    const p = fetch('audio/' + n + '.mp3').then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error('HTTP ' + r.status)))
      .then(ab => new Promise((res, rej) => this.ctx.decodeAudioData(ab, res, rej)))
      .then(b => { this.bufs.set(n, b); return b; }).catch(e => { console.warn('music clip', n, e); this.bufs.set(n, null); return null; })
      .finally(() => this.loads.delete(n));
    this.loads.set(n, p); return p;
  }
  async loadStation(i) {
    const keep = new Set(CLIPS[i]);    // decoded PCM is big: hold only this station's clips
    for (const k of [...this.bufs.keys()]) if (!keep.has(k) && this.bufs.get(k) && !(this.clip && this.clip.name === k)) this.bufs.delete(k);
    const r = await Promise.all(CLIPS[i].map(n => this.loadClip(n))); return r.some(Boolean);    // play what loaded; a missing clip is skipped
  }
  playClip(i, k, fromBand, when) {
    // clips are chained in AudioContext time (sample-accurate, and still right after a pause suspends the context)
    const names = CLIPS[i]; let name = null, buf = null;
    for (let n = 0; n < names.length && !buf; n++) { const kk = (k + n) % names.length; if (this.bufs.get(names[kk])) { k = kk; name = names[kk]; buf = this.bufs.get(name); } }
    if (!buf) return;
    const ctx = this.ctx, t = Math.max(when || 0, ctx.currentTime + 0.05), X = 2.5;
    const src = ctx.createBufferSource(); src.buffer = buf; const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(this.clipVol, t + (fromBand ? 2 : X));
    src.connect(g); g.connect(this.dryG); src.start(t);
    const prev = this.clip; if (prev) { prev.g.gain.setTargetAtTime(0.0001, t, X / 3); try { prev.src.stop(t + X + 0.5); } catch (e) { } }
    this.band = false; this.clip = { src, g, name }; this.nextK[i] = (k + 1) % names.length;
    const tNext = t + buf.duration - X;
    clearTimeout(this.clipT);
    this.clipT = setTimeout(() => { if (this.playing && this.song === i && this.clip && this.clip.src === src) this.playClip(i, this.nextK[i], false, tNext); }, Math.max(200, (tNext - ctx.currentTime - 1.5) * 1000));
  }
  stopClip(fade = 0.3) { clearTimeout(this.clipT); clearTimeout(this.liveWD); this.trackTok++; this.clip = null; const d = this.deck; if (!d) return; const t = this.ctx.currentTime; d.g.gain.cancelScheduledValues(t); d.g.gain.setTargetAtTime(0.0001, t, fade); setTimeout(() => { if (!this.clip || this.deck !== d) { d.el.pause(); this.hangUp(d); } }, fade * 5000 + 60); }
  setStudio(on) { if (this.studio === on) return; this.studio = on; if (this.playing) { if (on) this.start(this.song); else { this.stopClip(0.4); this.band = true; this.next = this.ctx.currentTime + 0.1; } } }
  switchTo(i) { if (this.playing && this.song === i) return; if (!this.playing) return this.start(i); const t = this.ctx.currentTime; this.fadeAll(g => g.setTargetAtTime(0.0001, t, 0.15)); clearTimeout(this.sw); this.sw = setTimeout(() => this.start(i), 450); }
  stop() { this.playing = false; this.heldStart = false; if (this._decks) for (const d of this._decks) d.heldPause = false; const t = this.ctx.currentTime; this.fadeAll(g => g.setTargetAtTime(0.0001, t, 0.3)); this.stopClip(0.3); }
  duck(v) { this.a.duck.gain.setTargetAtTime(v ? 0.35 : 1, this.ctx.currentTime, 0.25); }
  ks(midi, bright, dur) {
    const key = midi + ':' + bright; if (this.cache.has(key)) return this.cache.get(key);
    const sr = this.ctx.sampleRate, f = mtof(midi), N = Math.max(2, Math.round(sr / f)), len = Math.floor(sr * dur);
    const buf = this.ctx.createBuffer(1, len, sr), d = buf.getChannelData(0), ring = new Float32Array(N);
    let prev = 0; for (let i = 0; i < N; i++) { const w = Math.random() * 2 - 1; prev = prev * (1 - bright) + w * bright; ring[i] = prev; }
    let idx = 0; const decay = 0.996 - (midi - 40) * 0.00012;
    for (let i = 0; i < len; i++) { const a = ring[idx], b = ring[(idx + 1) % N]; ring[idx] = (a + b) * 0.5 * decay; d[i] = a; idx = (idx + 1) % N; }
    for (let i = 0; i < 300; i++) d[len - 1 - i] *= i / 300;
    this.cache.set(key, buf); return buf;
  }
  pluck(midi, t, vol, bright = 0.6, dur = 2.2, pan = 0) {
    const s = this.ctx.createBufferSource(); s.buffer = this.ks(midi, bright, dur);
    const g = this.ctx.createGain(); g.gain.value = vol; s.connect(g);
    if (this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(this.fadeG); } else g.connect(this.fadeG);
    s.start(t);
  }
  pluckNow(midi, vol, when = 0) { const t = this.ctx.currentTime + when; const s = this.ctx.createBufferSource(); s.buffer = this.ks(midi, 0.7, 1.6); const g = this.ctx.createGain(); g.gain.value = vol; s.connect(g); g.connect(this.a.sfx); s.start(t); }
  bass(midi, t, dur, vol) {
    const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(midi);
    const o2 = this.ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = mtof(midi - 12);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); o2.connect(g); g.connect(this.a.duck); o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  steel(m0, m1, t, dur, vol) {
    const ctx = this.ctx, o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(mtof(m0), t); o.frequency.setTargetAtTime(mtof(m1), t + 0.05, dur * 0.18);
    const vib = ctx.createOscillator(); vib.frequency.value = 5.2; const vg = ctx.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(mtof(m1) * 0.008, t + dur * 0.6); vib.connect(vg); vg.connect(o.frequency);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1700; lp.Q.value = 1.2;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.09); g.gain.setTargetAtTime(0.0001, t + dur * 0.7, dur * 0.25);
    o.connect(lp); lp.connect(g); g.connect(this.fadeG); o.start(t); vib.start(t); o.stop(t + dur + 0.4); vib.stop(t + dur + 0.4);
  }
  steelSlide(m0, m1, dur, when) { const t = this.ctx.currentTime + (when || 0); const ctx = this.ctx, o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(mtof(m0), t); o.frequency.exponentialRampToValueAtTime(mtof(m1), t + dur * 0.5); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600; const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + 0.08); g.gain.setTargetAtTime(0.0001, t + dur * 0.6, dur * 0.2); o.connect(lp); lp.connect(g); g.connect(this.a.sfx); o.start(t); o.stop(t + dur + 0.5); }
  drum(type, t, vol) {
    const ctx = this.ctx;
    if (type === 'kick') { const o = ctx.createOscillator(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); o.connect(g); g.connect(this.a.duck); o.start(t); o.stop(t + 0.35); return; }
    const s = ctx.createBufferSource(); s.buffer = this.a.noiseBuf; const f = ctx.createBiquadFilter(); const g = ctx.createGain();
    const P = { shaker: ['highpass', 6500, 0.04], hat: ['highpass', 8000, 0.03], rim: ['bandpass', 2200, 0.06], snare: ['bandpass', 1500, 0.16], ipu: ['lowpass', 260, 0.18], tom: ['lowpass', 420, 0.22] }[type];
    f.type = P[0]; f.frequency.value = P[1]; f.Q.value = type === 'rim' ? 6 : 0.8;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + P[2]);
    s.connect(f); f.connect(g); g.connect(this.a.duck); s.start(t, Math.random()); s.stop(t + P[2] + 0.05);
    if (type === 'ipu' || type === 'tom') { const o = ctx.createOscillator(); o.frequency.setValueAtTime(type === 'ipu' ? 110 : 150, t); o.frequency.exponentialRampToValueAtTime(type === 'ipu' ? 70 : 90, t + 0.2); const g2 = ctx.createGain(); g2.gain.setValueAtTime(vol * 0.9, t); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.25); o.connect(g2); g2.connect(this.a.duck); o.start(t); o.stop(t + 0.3); }
  }
  voicing(ch, lo, hi) { const [root, iv] = CH[ch]; const out = []; for (let m = lo; m <= hi; m++) if (iv.includes(((m - root) % 12 + 12) % 12)) out.push(m); return out; }
  melodyNote(ch, prev) {
    const S = SONGS[this.song], [root, iv] = CH[ch];
    const cand = []; for (let m = 64; m <= 83; m++) { const pc = ((m - S.key) % 12 + 12) % 12; if (S.scale.includes(pc)) cand.push(m); }
    const near = cand.filter(m => Math.abs(m - (prev || 67)) <= 4); const pick = near.length ? near : cand;
    const chordy = pick.filter(m => iv.includes(((m - root) % 12 + 12) % 12));
    const arr = (this.rnd() < 0.6 && chordy.length) ? chordy : pick;
    const n = arr[Math.floor(this.rnd() * arr.length)];
    return Number.isFinite(n) ? n : 67;
  }
  tick() {
    if (!this.playing || !this.a.on || !this.band || this.held) return;
    const ctx = this.ctx, S = SONGS[this.song], sixteenth = 60 / S.bpm / 4;
    while (this.next < ctx.currentTime + 0.25) { this.play(this.step, this.next, S); this.step++; this.next += sixteenth * (this.step % 2 === 1 && (S.style === 'slack' || S.style === 'night') ? 1.08 : (this.step % 2 === 1 ? 1 : 0.92)); }
  }
  play(step, t, S) {
    const bar = Math.floor(step / 16) % S.prog.length, s = step % 16, ch = S.prog[bar], [root] = CH[ch];
    const r = this.rnd;
    if (!this.mel) this.mel = 67;
    if (S.style === 'slack') {
      if (s % 4 === 0) { const bassN = root - 12 + (s === 4 || s === 12 ? 7 : 0); this.pluck(bassN, t, 0.42, 0.45, 2.4, -0.2); }
      const v = this.voicing(ch, 59, 74);
      if ([2, 6, 10, 14].includes(s) || (s === 7 && r() < 0.5)) { const n = v[Math.floor(r() * v.length)]; this.pluck(n, t, 0.2, 0.6, 1.8, 0.15); }
      if ((s % 4 === 1 || s === 8 || s === 11) && r() < 0.55) { this.mel = this.melodyNote(ch, this.mel); this.pluck(this.mel, t, 0.24, 0.7, 1.6, 0.25); }
      if (s % 2 === 0) this.drum('shaker', t, s % 4 === 2 ? 0.05 : 0.03);
      if (bar % 4 === 3 && s === 8 && r() < 0.7) this.steel(this.mel - 2, this.mel, t, 2.2, 0.05);
    } else if (S.style === 'riddim') {
      if (s === 8) { this.drum('kick', t, 0.6); this.drum('rim', t, 0.25); }
      if (s % 4 === 2) { const v = this.voicing(ch, 62, 74); for (const n of v.slice(0, 4)) this.pluck(n, t + r() * 0.01, 0.11, 0.8, 0.5, 0.2); }
      if (s % 2 === 0) this.drum('hat', t, 0.04);
      const bl = [0, null, null, 7, 0, null, 12, null, 10, null, 7, null, 5, null, 3, null];
      if (bl[s] !== null && (s !== 12 || r() < 0.6)) this.bass(root - 12 + (bl[s] > 7 ? 0 : bl[s]), t, 0.32, 0.38);
      if (bar % 2 === 1 && s === 0) { this.mel = this.melodyNote(ch, this.mel); this.steel(this.mel - 1, this.mel, t, 1.8, 0.045); }
      if (bar % 2 === 0 && (s === 4 || s === 10) && r() < 0.6) { this.mel = this.melodyNote(ch, this.mel); this.pluck(this.mel, t, 0.18, 0.7, 1.4, -0.2); }
    } else if (S.style === 'rush') {
      if (s % 4 === 0) this.drum('kick', t, 0.6);
      if (s % 8 === 4) this.drum('snare', t, 0.3);
      this.drum('hat', t, s % 2 ? 0.025 : 0.05);
      if (s % 2 === 0) this.bass(root - 12 + (s % 4 === 2 ? 12 : 0), t, 0.18, 0.32);
      const v = this.voicing(ch, 60, 72);
      if ([0, 3, 6, 8, 10, 13, 14].includes(s)) for (const n of v.slice(0, 3)) this.pluck(n, t + r() * 0.008, 0.08, 0.85, 0.35, 0.1);
      if (bar % 2 === 0 && s % 4 === 0 && r() < 0.8) { this.mel = this.melodyNote(ch, this.mel); this.steel(this.mel, this.mel, t, 0.5, 0.04); }
      if (bar === S.prog.length - 1 && s >= 12) this.drum('tom', t, 0.35);
    } else {
      if (s % 4 === 0) this.pluck(root - 12, t, 0.3, 0.35, 2.8, -0.15);
      const v = this.voicing(ch, 60, 76);
      if (s % 2 === 0) this.pluck(v[(s / 2) % v.length], t, 0.14, 0.4, 2.2, 0.2);
      if (s === 6 || s === 14) { if (r() < 0.5) { this.mel = this.melodyNote(ch, this.mel); this.pluck(this.mel, t, 0.16, 0.5, 2.4, -0.25); } }
      if (bar % 4 === 0 && s === 0) this.steel(this.mel - 3, this.mel, t, 3.5, 0.035);
    }
  }
}
export { SONGS };
