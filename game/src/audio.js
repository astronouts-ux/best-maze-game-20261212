// Embermap's sounds are synthesized with WebAudio — no audio files, so the
// game stays a handful of static files that play offline. A soft step, a
// shard chime, a key clink, a barred door grinding open, a tide-ring sweep,
// a wisp sting and a small win arpeggio. The context is created on the first
// user gesture, as browsers require, and everything is wrapped so a browser
// without audio simply plays silently.

export class SoundBank {
  constructor() {
    this.context = null;
    this.enabled = true;
    this.stepFlip = false;
  }

  /** Create or resume the context; call from any click or key press. */
  wake() {
    if (!this.enabled) return;
    try {
      if (!this.context) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return;
        this.context = new Ctor();
        this.master = this.context.createGain();
        this.master.gain.value = 0.5;
        this.master.connect(this.context.destination);
      }
      if (this.context.state === "suspended") void this.context.resume();
    } catch {
      this.context = null;
    }
  }

  setEnabled(on) {
    this.enabled = on;
    if (on) this.wake();
  }

  tone({ freq = 440, end = null, type = "sine", seconds = 0.15, gain = 0.16, delay = 0 }) {
    if (!this.enabled || !this.context) return;
    try {
      const ctx = this.context;
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (end !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(30, end), start + seconds);
      amp.gain.setValueAtTime(0, start);
      amp.gain.linearRampToValueAtTime(gain, start + 0.012);
      amp.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
      osc.connect(amp).connect(this.master);
      osc.start(start);
      osc.stop(start + seconds + 0.05);
    } catch {
      /* silent */
    }
  }

  noise({ seconds = 0.2, gain = 0.12, delay = 0, lowpass = 900 }) {
    if (!this.enabled || !this.context) return;
    try {
      const ctx = this.context;
      const start = ctx.currentTime + delay;
      const frames = Math.max(1, Math.floor(ctx.sampleRate * seconds));
      const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = lowpass;
      const amp = ctx.createGain();
      amp.gain.value = gain;
      source.connect(filter).connect(amp).connect(this.master);
      source.start(start);
    } catch {
      /* silent */
    }
  }

  step() {
    this.stepFlip = !this.stepFlip;
    this.tone({ freq: this.stepFlip ? 196 : 174, end: 120, type: "triangle", seconds: 0.07, gain: 0.05 });
  }

  bump() {
    this.tone({ freq: 110, end: 70, type: "square", seconds: 0.08, gain: 0.045 });
  }

  shard() {
    this.tone({ freq: 1318, type: "sine", seconds: 0.22, gain: 0.14 });
    this.tone({ freq: 1975, type: "sine", seconds: 0.3, gain: 0.1, delay: 0.07 });
  }

  key() {
    this.tone({ freq: 880, type: "triangle", seconds: 0.12, gain: 0.14 });
    this.tone({ freq: 1174, type: "triangle", seconds: 0.18, gain: 0.12, delay: 0.08 });
    this.noise({ seconds: 0.08, gain: 0.05, lowpass: 4000 });
  }

  door() {
    this.noise({ seconds: 0.45, gain: 0.14, lowpass: 420 });
    this.tone({ freq: 98, end: 65, type: "sawtooth", seconds: 0.45, gain: 0.07 });
    this.tone({ freq: 1567, type: "sine", seconds: 0.2, gain: 0.08, delay: 0.4 });
  }

  portal() {
    this.tone({ freq: 392, end: 1568, type: "sine", seconds: 0.38, gain: 0.13 });
    this.tone({ freq: 587, end: 2093, type: "sine", seconds: 0.38, gain: 0.07, delay: 0.05 });
  }

  crack() {
    this.noise({ seconds: 0.3, gain: 0.2, lowpass: 1600 });
    this.noise({ seconds: 0.5, gain: 0.1, lowpass: 500, delay: 0.08 });
    this.tone({ freq: 82, end: 48, type: "triangle", seconds: 0.4, gain: 0.16 });
  }

  wisp() {
    this.tone({ freq: 1046, end: 523, type: "sawtooth", seconds: 0.32, gain: 0.09 });
    this.tone({ freq: 1108, end: 554, type: "sawtooth", seconds: 0.32, gain: 0.06, delay: 0.03 });
  }

  hint() {
    this.tone({ freq: 784, type: "sine", seconds: 0.25, gain: 0.1 });
    this.tone({ freq: 1046, type: "sine", seconds: 0.35, gain: 0.09, delay: 0.1 });
  }

  win() {
    [523, 659, 784, 1046, 1318].forEach((freq, i) => {
      this.tone({ freq, type: "triangle", seconds: 0.42, gain: 0.14, delay: i * 0.11 });
    });
    this.noise({ seconds: 0.6, gain: 0.04, lowpass: 6000, delay: 0.2 });
  }
}
