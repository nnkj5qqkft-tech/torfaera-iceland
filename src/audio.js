// Synthesised audio: two V8 voices, tyres on gravel, wind, water, impacts and UI beeps

// Two distinct engine voices (synthesised approximations — no recordings are bundled).
export const ENGINE_SOUNDS = {
  // Chevrolet 350 small-block: lumpy race-cam idle, bright and raspy, revs high, crackles on lift-off
  sbc350: { saw: 0.42, square: 0.22, sub: 0.32, drive: 3.4, cutBase: 380, cutRpm: 0.17, lope: 0.6, lopeFade: 2800, rasp: 1900, raspGain: 0.11, howl: 0, pops: 1, starterHz: 11, roar: 1 },
  // Ford 7.3 Godzilla: deep big-cube thump, heavy sub, smoother idle, induction howl, fewer pops
  godzilla: { saw: 0.28, square: 0.3, sub: 0.75, drive: 2.3, cutBase: 230, cutRpm: 0.105, lope: 0.18, lopeFade: 1800, rasp: 900, raspGain: 0.075, howl: 0.05, pops: 0.35, starterHz: 8, roar: 1.3 },
};
export class GameAudio {
  constructor() { this.ctx = null; this.volume = 0.8; }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(ctx.destination);

    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.6 + b * 2.5; }
    this.noiseBuf = buf;
    const noise = () => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };

    // ---- engine: one synth graph, voiced per car by setProfile() ----
    this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth';   // firing pulses
    this.o2 = ctx.createOscillator(); this.o2.type = 'square';     // half-order (crossplane burble)
    this.o3 = ctx.createOscillator(); this.o3.type = 'sine';       // sub / displacement
    this.o4 = ctx.createOscillator(); this.o4.type = 'triangle';   // induction howl
    this.shaper = ctx.createWaveShaper();
    this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.Q.value = 3;
    this.engAM = ctx.createGain(); this.engAM.gain.value = 1;         // cam lope (amplitude modulation)
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    this.g1 = ctx.createGain(); this.g2 = ctx.createGain(); this.g3 = ctx.createGain(); this.g4 = ctx.createGain(); this.g4.gain.value = 0;
    this.o1.connect(this.g1); this.o2.connect(this.g2); this.o3.connect(this.g3);
    this.g1.connect(this.shaper); this.g2.connect(this.shaper); this.g3.connect(this.shaper);
    this.shaper.connect(this.engFilter); this.engFilter.connect(this.engAM); this.engAM.connect(this.engGain); this.engGain.connect(this.master);
    this.o4.connect(this.g4); this.g4.connect(this.master);
    this.lfo = ctx.createOscillator(); this.lfo.type = 'sine'; this.lfoGain = ctx.createGain(); this.lfoGain.gain.value = 0;
    this.lfo.connect(this.lfoGain); this.lfoGain.connect(this.engAM.gain);
    // intake roar
    this.roarFilter = ctx.createBiquadFilter(); this.roarFilter.type = 'bandpass'; this.roarFilter.Q.value = 1.2;
    this.roarGain = ctx.createGain(); this.roarGain.gain.value = 0;
    noise().connect(this.roarFilter); this.roarFilter.connect(this.roarGain); this.roarGain.connect(this.master);
    // exhaust rasp (louder outside the car and with freer-flowing headers)
    this.raspFilter = ctx.createBiquadFilter(); this.raspFilter.type = 'bandpass'; this.raspFilter.Q.value = 2.2;
    this.raspGain = ctx.createGain(); this.raspGain.gain.value = 0;
    noise().connect(this.raspFilter); this.raspFilter.connect(this.raspGain); this.raspGain.connect(this.master);
    [this.o1, this.o2, this.o3, this.o4, this.lfo].forEach((o) => o.start());
    this.setProfile(this.profileId || 'sbc350', this.exhaustLevel || 0);
    // tyres on gravel
    this.tireFilter = ctx.createBiquadFilter(); this.tireFilter.type = 'bandpass'; this.tireFilter.frequency.value = 900; this.tireFilter.Q.value = 0.7;
    this.tireGain = ctx.createGain(); this.tireGain.gain.value = 0;
    // surface texture: an amplitude flutter gives gravel its crunch and mud its squelch
    this.tireAM = ctx.createGain(); this.tireAM.gain.value = 1;
    this.tireLfo = ctx.createOscillator(); this.tireLfo.type = 'square'; this.tireLfoGain = ctx.createGain(); this.tireLfoGain.gain.value = 0;
    this.tireLfo.connect(this.tireLfoGain); this.tireLfoGain.connect(this.tireAM.gain); this.tireLfo.start();
    noise().connect(this.tireFilter); this.tireFilter.connect(this.tireAM); this.tireAM.connect(this.tireGain); this.tireGain.connect(this.master);
    // wheelspin: roost hiss on loose ground, rubber squeal on rock and hard dirt
    this.spinFilter = ctx.createBiquadFilter(); this.spinFilter.type = 'bandpass'; this.spinFilter.Q.value = 1.4;
    this.spinGain = ctx.createGain(); this.spinGain.gain.value = 0;
    noise().connect(this.spinFilter); this.spinFilter.connect(this.spinGain); this.spinGain.connect(this.master);
    this.sq = ctx.createOscillator(); this.sq.type = 'triangle'; this.sqFilter = ctx.createBiquadFilter(); this.sqFilter.type = 'bandpass'; this.sqFilter.Q.value = 6;
    this.sqGain = ctx.createGain(); this.sqGain.gain.value = 0;
    this.sq.connect(this.sqFilter); this.sqFilter.connect(this.sqGain); this.sqGain.connect(this.master); this.sq.start();
    // chassis scraping over rock and ground: gritty band of noise with a rough flutter
    this.scrapeFilter = ctx.createBiquadFilter(); this.scrapeFilter.type = 'bandpass'; this.scrapeFilter.Q.value = 3;
    this.scrapeAM = ctx.createGain(); this.scrapeAM.gain.value = 0.6;
    this.scrapeLfo = ctx.createOscillator(); this.scrapeLfo.type = 'sawtooth'; this.scrapeLfoGain = ctx.createGain(); this.scrapeLfoGain.gain.value = 0.4;
    this.scrapeLfo.connect(this.scrapeLfoGain); this.scrapeLfoGain.connect(this.scrapeAM.gain); this.scrapeLfo.start();
    this.scrapeGain = ctx.createGain(); this.scrapeGain.gain.value = 0;
    noise().connect(this.scrapeFilter); this.scrapeFilter.connect(this.scrapeAM); this.scrapeAM.connect(this.scrapeGain); this.scrapeGain.connect(this.master);
    // wind
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'lowpass'; this.windFilter.frequency.value = 500;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.02;
    noise().connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.master);
    // water
    this.waterFilter = ctx.createBiquadFilter(); this.waterFilter.type = 'bandpass'; this.waterFilter.frequency.value = 1400; this.waterFilter.Q.value = 0.5;
    this.waterGain = ctx.createGain(); this.waterGain.gain.value = 0;
    noise().connect(this.waterFilter); this.waterFilter.connect(this.waterGain); this.waterGain.connect(this.master);
    // rain hiss (louder on the roof and windshield when sitting inside)
    this.rainFilter = ctx.createBiquadFilter(); this.rainFilter.type = 'highpass'; this.rainFilter.frequency.value = 2200;
    this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
    noise().connect(this.rainFilter); this.rainFilter.connect(this.rainGain); this.rainGain.connect(this.master);
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  // switch the engine voice (engine id) and exhaust upgrade level (0..2)
  setProfile(id, exhaustLevel = 0) {
    this.profileId = id; this.exhaustLevel = exhaustLevel;
    const P = (this.P = ENGINE_SOUNDS[id] || ENGINE_SOUNDS.sbc350);
    if (!this.ctx) return;
    this.g1.gain.value = P.saw; this.g2.gain.value = P.square; this.g3.gain.value = P.sub;
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * P.drive); }
    this.shaper.curve = curve;
  }

  // starter motor cranking, then the engine catches
  starter(onCaught) {
    if (!this.ctx) { onCaught && onCaught(); return; }
    const ctx = this.ctx, t = ctx.currentTime, P = this.P;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 260; f.Q.value = 1.5;
    const g = ctx.createGain(); g.gain.value = 0;
    const chug = ctx.createOscillator(); chug.frequency.value = P.starterHz; const cg = ctx.createGain(); cg.gain.value = 0.25;
    chug.connect(cg); cg.connect(g.gain);
    const whine = ctx.createOscillator(); whine.type = 'sawtooth'; whine.frequency.setValueAtTime(140, t); whine.frequency.linearRampToValueAtTime(190, t + 0.9);
    const wg = ctx.createGain(); wg.gain.setValueAtTime(0.05, t); wg.gain.linearRampToValueAtTime(0, t + 1.0);
    src.connect(f); f.connect(g); g.connect(this.master); whine.connect(wg); wg.connect(this.master);
    g.gain.setValueAtTime(0.3, t); g.gain.setValueAtTime(0.3, t + 0.85); g.gain.linearRampToValueAtTime(0, t + 1.0);
    [src, chug, whine].forEach((n) => { n.start(t); n.stop(t + 1.05); });
    setTimeout(() => { this.catchFlare = 1; onCaught && onCaught(); }, 900);
  }

  // automatic gearbox: a short torque dip and a mechanical clunk
  shift(up) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this.engGain.gain.cancelScheduledValues(t);
    this.engGain.gain.setValueAtTime(this.engGain.gain.value, t);
    this.engGain.gain.linearRampToValueAtTime(this.engGain.gain.value * 0.4, t + 0.05);
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = up ? 2200 : 1600; f.Q.value = 3;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t, Math.random()); src.stop(t + 0.1);
  }

  // exhaust crackles when lifting off at high revs (more from the carbureted small-block)
  pops(intensity) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime, P = this.P;
    const n = Math.round((3 + Math.random() * 5) * P.pops * (1 + this.exhaustLevel * 0.4) * intensity);
    for (let i = 0; i < n; i++) {
      const t = t0 + 0.05 + Math.random() * 0.7;
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 600 + Math.random() * 900;
      const g = ctx.createGain(); const v = (0.12 + Math.random() * 0.25) * (this.outside ? 1 : 0.6);
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04 + Math.random() * 0.05);
      src.connect(f); f.connect(g); g.connect(this.master); src.start(t, Math.random() * 1.5); src.stop(t + 0.12);
    }
  }

  update(s) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = 0.06;
    const inside = s.interior ? 1 : 0;
    const P = this.P, ex = this.exhaustLevel || 0;
    this.outside = !inside;
    const rpm = Math.max(0, s.rpm), on = s.active && rpm > 200;
    const f = (rpm / 60) * 4; // V8 firing frequency
    this.o1.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    this.o2.frequency.setTargetAtTime(f * 0.25, t, 0.03);
    this.o3.frequency.setTargetAtTime(f * 0.25 * 1.01, t, 0.03);
    this.o4.frequency.setTargetAtTime(f * 1.5, t, 0.05);
    // cam lope: strongest at idle, fades as revs rise
    const lope = P.lope * Math.max(0, 1 - rpm / P.lopeFade);
    this.lfo.frequency.setTargetAtTime(Math.max(0.5, rpm / 60 / 2), t, 0.05);
    this.lfoGain.gain.setTargetAtTime(on ? lope * 0.5 : 0, t, 0.1);
    this.engFilter.frequency.setTargetAtTime((P.cutBase + s.throttle * 1400 + rpm * P.cutRpm) * (inside ? 0.75 : 1) * (1 + ex * 0.12), t, k);
    const flare = this.catchFlare || 0; this.catchFlare = Math.max(0, flare - 0.03);
    this.engGain.gain.setTargetAtTime(on ? (0.17 + s.throttle * 0.22 + flare * 0.2) * (inside ? 1.35 : 1) * (1 + ex * 0.15) : 0, t, k);
    this.g4.gain.setTargetAtTime(on ? P.howl * s.throttle * (rpm / 6000) * (inside ? 1.6 : 1) : 0, t, k);
    this.roarFilter.frequency.setTargetAtTime(f * 1.5 + 200, t, k);
    this.roarGain.gain.setTargetAtTime(on ? (0.03 + s.throttle * 0.12 * (rpm / 7000) + (s.boost ? 0.08 : 0)) * P.roar * (inside ? 1.6 : 1) : 0, t, k);
    this.raspFilter.frequency.setTargetAtTime(P.rasp + rpm * 0.2, t, k);
    this.raspGain.gain.setTargetAtTime(on ? P.raspGain * (0.25 + s.throttle) * (rpm / 6000) * (1 + ex * 0.6) * (inside ? 0.45 : 1) : 0, t, k);
    // lift-off crackles
    if (this.prevThr > 0.6 && s.throttle < 0.1 && rpm > 3800 && on) this.pops(Math.min(1, rpm / 6500));
    this.prevThr = s.throttle;
    this.tireGain.gain.setTargetAtTime(s.active ? Math.min(0.42, (s.slip * 0.25 + s.ground * s.speed * 0.004 + (s.rough || 0) * 0.01) * (inside ? 1.35 : 1)) : 0, t, k);
    // per-surface tyre voice (SAND, MOSS, ROCK, MUD, GRAVEL, WATER, DIRT): rolling filter, flutter depth, flutter rate per m/s
    const V = [[650, 0.15, 0.6], [480, 0.1, 0.4], [1300, 0.05, 0], [300, 0.6, 0.5], [1900, 0.75, 3.2], [900, 0, 0], [750, 0.25, 1]][s.surf] || [900, 0, 0];
    this.tireFilter.frequency.setTargetAtTime(s.mud && s.surf < 0 ? 350 : V[0], t, 0.1);
    this.tireFilter.Q.setTargetAtTime(s.surf === 4 ? 2.2 : 0.7, t, 0.1);
    this.tireLfo.frequency.setTargetAtTime(Math.max(2, (s.wheelSpeed || 0) * V[2] + 3), t, 0.1);
    this.tireLfoGain.gain.setTargetAtTime(s.active ? V[1] * 0.5 : 0, t, 0.1);
    const sl = s.slipSpeed || 0, hard = s.surf === 2 || s.surf === 6 || s.surf === 1;
    // loose ground: hiss rises with slip speed; paddles roar
    this.spinFilter.frequency.setTargetAtTime(Math.min(4000, (s.surf === 3 ? 260 : 700) + sl * (s.surf === 3 ? 40 : 110)), t, 0.08);
    this.spinGain.gain.setTargetAtTime(s.active && !hard && s.surf >= 0 ? Math.min(0.32, Math.max(0, sl - 1) * (s.paddle ? 0.03 : 0.02)) * (inside ? 1.2 : 1) : 0, t, 0.06);
    // hard ground: squeal pitch wanders with slip
    this.sq.frequency.setTargetAtTime(820 + Math.min(600, sl * 35) + Math.sin(t * 13) * 40, t, 0.05);
    this.sqFilter.frequency.setTargetAtTime(900 + Math.min(700, sl * 40), t, 0.05);
    this.sqGain.gain.setTargetAtTime(s.active && hard && sl > 2 ? Math.min(0.09, (sl - 2) * 0.008) * (s.surf === 1 ? 0.4 : 1) : 0, t, 0.05);
    const sc = s.active ? s.scrape || 0 : 0;
    this.scrapeFilter.frequency.setTargetAtTime(s.scrapeRock ? 2600 : 900, t, 0.05);
    this.scrapeLfo.frequency.setTargetAtTime(8 + (s.speed || 0) * 3, t, 0.05);
    this.scrapeGain.gain.setTargetAtTime(Math.min(0.3, sc * 0.3) * (inside ? 1.4 : 1), t, 0.04);
    this.windGain.gain.setTargetAtTime(0.025 + Math.min(0.2, s.speed * s.speed * 0.00015), t, 0.2);
    this.windFilter.frequency.setTargetAtTime(300 + s.speed * 25, t, 0.2);
    this.waterGain.gain.setTargetAtTime(s.active ? Math.min(0.5, s.water * 0.03) : 0, t, 0.05);
    this.rainGain.gain.setTargetAtTime((s.rain || 0) * (inside ? 0.16 : 0.07), t, 0.3);
  }

  impact(strength) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = 400 + strength * 60;
    const g = ctx.createGain();
    const v = Math.min(1, strength / 12) * 0.9;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    src.connect(flt); flt.connect(g); g.connect(this.master);
    src.start(t, Math.random()); src.stop(t + 0.4);
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.25);
    const og = ctx.createGain(); og.gain.setValueAtTime(v, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(og); og.connect(this.master); o.start(t); o.stop(t + 0.3);
  }

  splash(strength) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const flt = ctx.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = 1000; flt.Q.value = 0.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.8, strength * 0.06), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    src.connect(flt); flt.connect(g); g.connect(this.master); src.start(t, Math.random()); src.stop(t + 0.9);
  }

  // suspension clunk / chassis knock
  clunk(strength, inside) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const v = Math.min(0.45, strength * 0.05) * (inside ? 1.5 : 0.6);
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(120 + Math.random() * 40, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const g = ctx.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.18);
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 2;
    const g2 = ctx.createGain(); g2.gain.setValueAtTime(v * 0.4, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    src.connect(f); f.connect(g2); g2.connect(this.master); src.start(t, Math.random()); src.stop(t + 0.08);
  }

  beep(freq = 880, dur = 0.15, vol = 0.25) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = freq;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur);
  }

  chime() { this.beep(1320, 0.12, 0.15); setTimeout(() => this.beep(1760, 0.18, 0.15), 90); }
}
