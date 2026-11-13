// All sound is Web Audio synthesis (§9): a soft kalimba loop, a wooden tock that walks the
// loop's pentatonic scale, a falling-sine boing, splash bubbles, a berry plink, a two-partial
// train bell and a low wooden rattle for nearby traffic. Nothing is loaded. The context is
// created on the first gesture (browsers block autoplay) and everything is mixed soft.

// C major pentatonic across two octaves; the music and the tocks share it.
const SCALE = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];

// A two-bar kalimba pattern, in scale steps (-1 = rest), at 92 bpm in eighths.
const MELODY = [0, 2, 4, 2, 5, -1, 4, 2, 3, 1, 4, -1, 2, 4, 3, -1];
const BASS = [0, -1, -1, -1, 3, -1, -1, -1, 4, -1, -1, -1, 3, -1, -1, -1];
const EIGHTH = 60 / 92 / 2;

export class Sound {
  #ctx: AudioContext | null = null;
  #master: GainNode | null = null;
  #sfx: GainNode | null = null;
  #music: GainNode | null = null;
  #rattleGain: GainNode | null = null;
  #rattlePan: StereoPannerNode | null = null;
  #noise: AudioBuffer | null = null;
  #muted = false;
  #musicOn = true;
  #musicPlaying = false;
  #nextNote = 0;
  #step = 0;
  #timer: ReturnType<typeof setInterval> | null = null;

  get started(): boolean {
    return this.#ctx !== null;
  }

  /** Call from a user gesture. Safe to call repeatedly. */
  unlock(): void {
    if (this.#ctx) {
      if (this.#ctx.state === 'suspended') void this.#ctx.resume().catch(() => {});
      return;
    }
    try {
      const Ctor =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      this.#ctx = ctx;
      this.#master = ctx.createGain();
      this.#master.gain.value = this.#muted ? 0 : 0.8;
      this.#master.connect(ctx.destination);
      this.#sfx = ctx.createGain();
      this.#sfx.gain.value = 0.7;
      this.#sfx.connect(this.#master);
      this.#music = ctx.createGain();
      this.#music.gain.value = 0;
      this.#music.connect(this.#master);
      const len = Math.floor(ctx.sampleRate * 1.5);
      this.#noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.#noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.#buildRattle(ctx);
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    } catch {
      this.#ctx = null;
    }
  }

  setMuted(m: boolean): void {
    this.#muted = m;
    if (this.#master && this.#ctx) this.#master.gain.setTargetAtTime(m ? 0 : 0.8, this.#ctx.currentTime, 0.03);
  }

  setMusic(on: boolean): void {
    this.#musicOn = on;
    if (on) this.startMusic();
    else this.stopMusic();
  }

  /** Pause everything with the game (tab hidden, pause menu). */
  suspend(): void {
    if (this.#ctx && this.#ctx.state === 'running') void this.#ctx.suspend().catch(() => {});
  }

  resume(): void {
    if (this.#ctx && this.#ctx.state === 'suspended') void this.#ctx.resume().catch(() => {});
  }

  startMusic(): void {
    const ctx = this.#ctx;
    if (!ctx || !this.#music || !this.#musicOn || this.#musicPlaying) return;
    this.#musicPlaying = true;
    this.#music.gain.setTargetAtTime(0.22, ctx.currentTime, 0.8); // §3: music fades in
    this.#nextNote = ctx.currentTime + 0.1;
    this.#timer = setInterval(() => this.#schedule(), 60);
  }

  stopMusic(): void {
    this.#musicPlaying = false;
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = null;
    if (this.#ctx && this.#music) this.#music.gain.setTargetAtTime(0, this.#ctx.currentTime, 0.2);
  }

  #schedule(): void {
    const ctx = this.#ctx;
    if (!ctx || !this.#music) return;
    while (this.#nextNote < ctx.currentTime + 0.25) {
      const i = this.#step % MELODY.length;
      const m = MELODY[i]!;
      const b = BASS[i]!;
      if (m >= 0) this.#pluck(SCALE[m + 3]!, this.#nextNote, 0.16, this.#music, 0.9);
      if (b >= 0) this.#pluck(SCALE[b]! / 2, this.#nextNote, 0.14, this.#music, 1.4);
      this.#nextNote += EIGHTH;
      this.#step++;
    }
  }

  /** A kalimba-ish pluck: a sine with a quick, quieter overtone. */
  #pluck(freq: number, when: number, vol: number, out: AudioNode, decay = 0.7): void {
    const ctx = this.#ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
    g.connect(out);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    o.connect(g);
    o.start(when);
    o.stop(when + decay + 0.05);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(vol * 0.25, when);
    g2.gain.exponentialRampToValueAtTime(0.0001, when + decay * 0.2);
    g2.connect(out);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 5.4;
    o2.connect(g2);
    o2.start(when);
    o2.stop(when + decay * 0.25);
  }

  #tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0): void {
    const ctx = this.#ctx;
    if (!ctx || !this.#sfx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.#sfx);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  #noiseBurst(dur: number, freq: number, q: number, vol: number, delay = 0): void {
    const ctx = this.#ctx;
    if (!ctx || !this.#sfx || !this.#noise) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.#noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.#sfx);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  /** §4: each forward tock is one step higher on the scale. */
  tock(step: number): void {
    const f = SCALE[Math.min(step, SCALE.length - 1)]! * 2;
    this.#tone('triangle', f, f * 0.92, 0.09, 0.32);
    this.#noiseBurst(0.025, 2400, 3, 0.12);
  }

  /** A blocked hop: a soft bwomp. Costs nothing. */
  bwomp(): void {
    this.#tone('sine', 180, 110, 0.16, 0.3);
  }

  boing(): void {
    this.#tone('sine', 720, 160, 0.55, 0.32);
    this.#tone('triangle', 360, 90, 0.5, 0.12, 0.02);
  }

  splash(): void {
    this.#noiseBurst(0.35, 900, 0.8, 0.35);
    for (let i = 0; i < 5; i++) this.#tone('sine', 300 + i * 90, 700 + i * 140, 0.08, 0.12, 0.12 + i * 0.07);
  }

  plink(): void {
    this.#tone('sine', 1568, 1568, 0.22, 0.22);
    this.#tone('sine', 2349, 2349, 0.15, 0.1, 0.05);
  }

  refill(): void {
    [0, 2, 4, 7].forEach((s, i) => this.#tone('sine', SCALE[Math.min(s, 9)]! * 2, SCALE[Math.min(s, 9)]! * 2, 0.25, 0.18, i * 0.07));
  }

  /** A two-partial bell, for the crossing. */
  bell(): void {
    this.#tone('sine', 1244, 1240, 0.35, 0.16);
    this.#tone('sine', 1866, 1860, 0.22, 0.08);
  }

  windmill(): void {
    this.#tone('triangle', 500, 900, 0.18, 0.12);
    this.#tone('triangle', 500, 900, 0.18, 0.12, 0.2);
  }

  ruffle(): void {
    this.#noiseBurst(0.12, 5000, 1.2, 0.06);
  }

  newBest(): void {
    [4, 5, 7, 9].forEach((s, i) => this.#tone('sine', SCALE[s]! * 2, SCALE[s]! * 2, 0.4, 0.14, i * 0.1));
  }

  #buildRattle(ctx: AudioContext): void {
    if (!this.#noise || !this.#sfx) return;
    const src = ctx.createBufferSource();
    src.buffer = this.#noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 320;
    f.Q.value = 2;
    // A wooden rattle: the noise chopped by a fast LFO.
    const chop = ctx.createGain();
    chop.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 13;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.5;
    lfo.connect(lfoGain);
    lfoGain.connect(chop.gain);
    this.#rattleGain = ctx.createGain();
    this.#rattleGain.gain.value = 0;
    this.#rattlePan = ctx.createStereoPanner();
    src.connect(f);
    f.connect(chop);
    chop.connect(this.#rattleGain);
    this.#rattleGain.connect(this.#rattlePan);
    this.#rattlePan.connect(this.#sfx);
    src.start();
    lfo.start();
  }

  /** Nearby traffic: level 0..1, pan -1..1. */
  rattle(level: number, pan: number): void {
    const ctx = this.#ctx;
    if (!ctx || !this.#rattleGain || !this.#rattlePan) return;
    this.#rattleGain.gain.setTargetAtTime(level * 0.12, ctx.currentTime, 0.08);
    this.#rattlePan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime, 0.08);
  }
}
