// Synthesised sound: a puttering propeller engine whose pitch follows the
// throttle, wind that rises with airspeed, a chime for each ring threaded,
// a soft thump for the touchdown and a little fanfare for the delivery.
// No audio files; everything is WebAudio oscillators and filtered noise.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
    this.wind = null;
  }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, amplitude-chopped by an LFO
    // at propeller rate so it putters instead of droning.
    const engGain = ctx.createGain(); engGain.gain.value = 0.0;
    const chop = ctx.createGain(); chop.gain.value = 0.65;
    const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 26;
    const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 0.35;
    lfo.connect(lfoAmt); lfoAmt.connect(chop.gain); lfo.start();
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 640; filt.Q.value = 2;
    const oscA = ctx.createOscillator(); oscA.type = 'sawtooth'; oscA.frequency.value = 74;
    const oscB = ctx.createOscillator(); oscB.type = 'square'; oscB.frequency.value = 37;
    const gainB = ctx.createGain(); gainB.gain.value = 0.6;
    oscA.connect(filt); oscB.connect(gainB); gainB.connect(filt);
    filt.connect(chop); chop.connect(engGain); engGain.connect(this.master);
    oscA.start(); oscB.start();
    this.engine = { oscA, oscB, lfo, gain: engGain, filt };

    // Wind: looping noise through a bandpass that opens with speed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 480; bp.Q.value = 0.7;
    const windGain = ctx.createGain(); windGain.gain.value = 0.0;
    noise.connect(bp); bp.connect(windGain); windGain.connect(this.master);
    noise.start();
    this.wind = { bp, gain: windGain };
  }

  update(throttle, speed, flying) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 0.35 + throttle * 0.65 : 0;
    this.engine.oscA.frequency.setTargetAtTime(58 + rpm * 66, t, 0.08);
    this.engine.oscB.frequency.setTargetAtTime(29 + rpm * 33, t, 0.08);
    this.engine.lfo.frequency.setTargetAtTime(16 + rpm * 30, t, 0.08);
    this.engine.filt.frequency.setTargetAtTime(420 + rpm * 720, t, 0.1);
    this.engine.gain.gain.setTargetAtTime(flying ? 0.16 + throttle * 0.10 : 0, t, 0.12);
    this.wind.gain.gain.setTargetAtTime(flying ? Math.min(0.16, speed / 520) : 0, t, 0.2);
    this.wind.bp.frequency.setTargetAtTime(320 + speed * 9, t, 0.2);
  }

  tone(freq, dur, type = 'sine', vol = 0.22, when = 0, glideTo = null) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  ring(perfect) {
    this.tone(perfect ? 1318 : 1046, 0.5, 'sine', 0.24);
    this.tone(perfect ? 1975 : 1568, 0.65, 'sine', 0.18, 0.07);
    if (perfect) this.tone(2637, 0.8, 'triangle', 0.14, 0.14);
  }

  warn() { this.tone(880, 0.16, 'square', 0.07); this.tone(880, 0.16, 'square', 0.07, 0.2); }
  thump() { this.tone(72, 0.28, 'sine', 0.4, 0, 38); }
  crash() {
    this.tone(120, 0.7, 'sawtooth', 0.3, 0, 34);
    this.tone(58, 0.9, 'sine', 0.42, 0, 26);
  }
  fanfare() {
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) =>
      this.tone(f, 0.42, 'triangle', 0.22, i * 0.13));
  }
  click() { this.tone(660, 0.07, 'triangle', 0.12); }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
