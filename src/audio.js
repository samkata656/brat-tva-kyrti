// Everything you hear is synthesised: wind, wingbeats, roost chatter and a slow drone.
export class Sound {
  constructor() { this.on = false; this.ctx = null; this.chat = 0; }

  build() {
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    const out = (this.out = ctx.createGain());
    out.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    out.connect(comp).connect(ctx.destination);

    const len = ctx.sampleRate * 4, white = ctx.createBuffer(2, len, ctx.sampleRate), brown = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const w = white.getChannelData(ch), b = brown.getChannelData(ch);
      let l = 0;
      for (let i = 0; i < len; i++) { w[i] = Math.random() * 2 - 1; l = (l + 0.02 * w[i]) / 1.02; b[i] = l * 3.2; }
      for (let i = 0; i < 4000; i++) { const k = i / 4000; b[i] = b[i] * k + b[len - 4000 + i] * (1 - k); }
    }
    const loop = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
    const filt = (type, f, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    const gain = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const lfo = (f, amt, param) => { const o = ctx.createOscillator(), g = gain(amt); o.frequency.value = f; o.connect(g).connect(param); o.start(); };

    this.wind = gain(0.10);
    const wf = filt('lowpass', 420);
    lfo(0.07, 190, wf.frequency);
    loop(brown).connect(wf).connect(this.wind).connect(out);

    // wings: a wide rush of air, fluttered by three detuned wingbeats
    this.wings = gain(0);
    this.wingTone = filt('bandpass', 900, 0.45);
    const flutter = gain(0.55);
    [11.3, 13.9, 17.2].forEach((f) => lfo(f, 0.16, flutter.gain));
    loop(white, 0.7).connect(this.wingTone).connect(flutter).connect(this.wings).connect(out);

    this.drone = gain(0.045);
    const df = (this.droneTone = filt('lowpass', 520, 0.4));
    this.voices = [98, 146.83, 196, 246.94].map((f, i) => {
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = gain(i ? 0.22 : 0.4);
      o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = f; o2.frequency.value = f * 1.004;
      lfo(0.05 + i * 0.017, 0.12, g.gain);
      o.connect(g); o2.connect(g); g.connect(df); o.start(); o2.start();
      return [o, o2];
    });
    const delay = ctx.createDelay(1); delay.delayTime.value = 0.47;
    const fb = gain(0.45);
    df.connect(this.drone).connect(out);
    this.drone.connect(delay); delay.connect(fb).connect(delay); fb.connect(out);

    this.chatter = gain(0.5);
    this.chatter.connect(out); this.chatter.connect(delay);
  }

  toggle() {
    if (!this.ctx) this.build();
    this.on = !this.on;
    this.ctx.resume();
    this.out.gain.cancelScheduledValues(this.ctx.currentTime);
    this.out.gain.setTargetAtTime(this.on ? 0.9 : 0, this.ctx.currentTime, this.on ? 0.8 : 0.25);
    return this.on;
  }

  chirp() {
    const c = this.ctx, t = c.currentTime + Math.random() * 0.05, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner();
    const f = 1900 + Math.random() * 3200, n = 1 + Math.floor(Math.random() * 4), d = 0.035 + Math.random() * 0.09;
    p.pan.value = Math.random() * 1.8 - 0.9;
    g.gain.setValueAtTime(0, t);
    for (let i = 0; i < n; i++) {
      const s = t + i * d * 1.25, lv = 0.012 + Math.random() * 0.02;
      o.frequency.setValueAtTime(f * (0.8 + Math.random() * 0.4), s);
      o.frequency.exponentialRampToValueAtTime(f * (0.6 + Math.random() * 0.9), s + d);
      g.gain.linearRampToValueAtTime(lv, s + d * 0.2);
      g.gain.linearRampToValueAtTime(0, s + d);
    }
    o.connect(g).connect(p).connect(this.chatter);
    o.start(t); o.stop(t + n * d * 1.3 + 0.05);
    o.onended = () => { g.disconnect(); p.disconnect(); };
  }

  strike(amp = 1) {
    if (!this.on) return;
    const t = this.ctx.currentTime, g = this.wings.gain;
    this.hit = t;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(0.42 * amp, t, 0.05);
    this.wingTone.frequency.setTargetAtTime(1900, t, 0.06);
    this.wingTone.frequency.setTargetAtTime(900, t + 0.35, 0.5);
  }

  // p = chapter position 0..7
  update(p, dt, busy) {
    if (!this.on) return;
    const t = this.ctx.currentTime, key = [0.05, 0.09, 0.30, 0.16, 0.10, 0.22, 0.004, 0.13], i = Math.min(6, Math.floor(p)), f = p - i;
    const wing = key[i] + (key[i + 1] - key[i]) * f + busy * 0.14;
    if (!this.hit || t - this.hit > 0.4) this.wings.gain.setTargetAtTime(wing, t, 0.4);
    this.wind.gain.setTargetAtTime(p > 5.6 && p < 6.6 ? 0.05 : 0.11, t, 1.2);
    const chords = [[98, 146.83, 196, 246.94], [98, 146.83, 220, 293.66], [82.41, 164.81, 246.94, 329.63], [73.42, 146.83, 174.61, 220], [87.31, 174.61, 220, 329.63], [73.42, 110, 174.61, 261.63], [65.41, 98, 196, 311.13], [98, 196, 293.66, 369.99]];
    const ch = chords[Math.round(p)] || chords[0];
    if (ch !== this.ch) { this.ch = ch; this.voices.forEach((v, n) => v.forEach((o, k) => o.frequency.setTargetAtTime(ch[n] * (k ? 1.004 : 1), t, 1.6))); }
    const rate = [2, 6, 3, 2, 3, 26, 1.2, 16], r = rate[i] + (rate[i + 1] - rate[i]) * f;
    this.chat += dt * r;
    while (this.chat > 1) { this.chat -= 1; if (Math.random() < 0.8) this.chirp(); }
  }
}
