/**
 * All sound is synthesised with Web Audio: mallet-like chimes for matches,
 * soft noise for impacts and a slow generative pad as music. Nothing is
 * downloaded, so the game stays self-contained.
 */

const PENTATONIC = [0, 2, 4, 7, 9];
/** Chord roots of the music loop, in semitones from the key. */
const CHORDS = [
  [0, 7, 16, 19],
  [-3, 4, 12, 16],
  [5, 12, 16, 21],
  [-5, 2, 11, 14],
];
const CHORD_SECONDS = 9;

function hz(semitones: number, base = 261.63): number {
  return base * Math.pow(2, semitones / 12);
}

/** Pentatonic scale step `index` (may exceed one octave) as a frequency. */
function scale(index: number, base: number): number {
  const octave = Math.floor(index / PENTATONIC.length);
  const step = PENTATONIC[((index % 5) + 5) % 5];
  return hz(step + octave * 12, base);
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private wet!: GainNode;
  private noise!: AudioBuffer;
  private soundOn = true;
  private musicOn = true;
  private timer: number | null = null;
  private nextChord = 0;
  private chordIndex = 0;
  private key = 0;

  /** Creates the audio graph; must run inside a user gesture. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 6;
    limiter.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(limiter);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = this.soundOn ? 1 : 0;
    this.sfx.connect(this.master);
    this.music = ctx.createGain();
    this.music.gain.value = this.musicOn ? 1 : 0;
    this.music.connect(this.master);

    const reverb = ctx.createConvolver();
    reverb.buffer = this.impulse(2.6);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.9;
    this.wet.connect(reverb);
    reverb.connect(this.master);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.startMusic();
  }

  private impulse(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3.2);
      }
    }
    return buffer;
  }

  setSound(on: boolean): void {
    this.soundOn = on;
    if (this.ctx) this.sfx.gain.setTargetAtTime(on ? 1 : 0, this.now(), 0.03);
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    if (this.ctx) this.music.gain.setTargetAtTime(on ? 1 : 0, this.now(), 0.4);
  }

  /** Stops output while the game is hidden or paused by the dashboard. */
  suspend(): void {
    if (this.ctx?.state === "running") void this.ctx.suspend();
  }

  resume(): void {
    if (this.ctx?.state === "suspended") void this.ctx.resume();
  }

  destroy(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    void this.ctx?.close();
    this.ctx = null;
  }

  /** Each level plays the music in its own key. */
  setKey(level: number): void {
    this.key = [0, 2, -3, 5, -2, 3, -5, 0, 2, -1][level % 10];
  }

  private now(): number {
    return this.ctx!.currentTime;
  }

  /** A decaying tone; `wet` sends part of it to the reverb. */
  private tone(
    out: AudioNode,
    type: OscillatorType,
    from: number,
    to: number,
    at: number,
    seconds: number,
    volume: number,
    wet = 0,
    attack = 0.004,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    if (to !== from) {
      osc.frequency.exponentialRampToValueAtTime(to, at + seconds);
    }
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    osc.connect(gain);
    gain.connect(out);
    if (wet > 0) {
      const send = ctx.createGain();
      send.gain.value = wet;
      gain.connect(send);
      send.connect(this.wet);
    }
    osc.start(at);
    osc.stop(at + seconds + 0.05);
  }

  /** A burst of filtered noise sweeping from `from` to `to` hertz. */
  private puff(
    type: BiquadFilterType,
    from: number,
    to: number,
    at: number,
    seconds: number,
    volume: number,
    wet = 0,
  ): void {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + seconds);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfx);
    if (wet > 0) {
      const send = ctx.createGain();
      send.gain.value = wet;
      gain.connect(send);
      send.connect(this.wet);
    }
    source.start(at, Math.random() * 0.5);
    source.stop(at + seconds + 0.05);
  }

  /** A mallet note: a sine with a short bright partial, like a marimba. */
  private mallet(freq: number, at: number, volume: number, long = 0.5): void {
    this.tone(this.sfx, "sine", freq, freq, at, long, volume, 0.35);
    this.tone(this.sfx, "sine", freq * 4, freq * 4, at, 0.09, volume * 0.28);
    this.tone(this.sfx, "triangle", freq * 2, freq * 2, at, 0.2, volume * 0.12);
  }

  private get ready(): boolean {
    return this.ctx !== null && this.ctx.state === "running";
  }

  shoot(): void {
    if (!this.ready) return;
    const at = this.now();
    this.tone(this.sfx, "triangle", 720, 300, at, 0.11, 0.16);
    this.puff("bandpass", 2600, 700, at, 0.12, 0.1);
  }

  /** A shot ball knocking into the chain. */
  knock(): void {
    if (!this.ready) return;
    const at = this.now();
    this.tone(this.sfx, "sine", 250, 130, at, 0.09, 0.4);
    this.puff("lowpass", 1800, 300, at, 0.05, 0.16);
  }

  /** A pulled group clacking into the balls behind it. */
  clack(): void {
    if (!this.ready) return;
    const at = this.now();
    this.tone(this.sfx, "sine", 330, 190, at, 0.07, 0.3);
    this.puff("highpass", 2400, 1500, at, 0.03, 0.07);
  }

  /** A match: one rising note per ball, higher for every combo step. */
  match(count: number, combo: number): void {
    if (!this.ready) return;
    const at = this.now();
    const notes = Math.min(count, 6);
    for (let i = 0; i < notes; i++) {
      this.mallet(
        scale(combo * 2 + i, hz(this.key, 523.25)),
        at + i * 0.055,
        0.2,
        0.55,
      );
    }
    if (combo > 0) {
      const top = scale(combo * 2 + notes + 2, hz(this.key, 523.25));
      this.tone(this.sfx, "sine", top, top, at + 0.1, 0.9, 0.09, 0.8);
      this.tone(
        this.sfx,
        "sine",
        top * 1.5,
        top * 1.5,
        at + 0.16,
        0.9,
        0.06,
        0.8,
      );
    }
  }

  swap(): void {
    if (!this.ready) return;
    const at = this.now();
    this.tone(this.sfx, "sine", 520, 780, at, 0.07, 0.14);
    this.tone(this.sfx, "sine", 780, 620, at + 0.06, 0.08, 0.1);
  }

  click(): void {
    if (!this.ready) return;
    this.tone(this.sfx, "sine", 660, 880, this.now(), 0.06, 0.14, 0.1);
  }

  /** A power-up appearing on a ball. */
  sparkle(): void {
    if (!this.ready) return;
    const at = this.now();
    for (let i = 0; i < 3; i++) {
      const f = scale(7 + i * 2, hz(this.key, 523.25));
      this.tone(this.sfx, "sine", f, f, at + i * 0.07, 0.5, 0.05, 0.9);
    }
  }

  bomb(): void {
    if (!this.ready) return;
    const at = this.now();
    this.puff("lowpass", 1400, 70, at, 0.7, 0.75, 0.4);
    this.tone(this.sfx, "sine", 110, 38, at, 0.6, 0.7);
  }

  slow(): void {
    if (!this.ready) return;
    const at = this.now();
    for (let i = 0; i < 4; i++) {
      const f = scale(9 - i * 2, hz(this.key, 392));
      this.tone(this.sfx, "sine", f, f * 0.94, at + i * 0.13, 0.7, 0.12, 0.8);
    }
  }

  reverse(): void {
    if (!this.ready) return;
    const at = this.now();
    this.tone(this.sfx, "triangle", 180, 720, at, 0.5, 0.16, 0.5, 0.2);
    this.puff("bandpass", 400, 2400, at, 0.5, 0.12, 0.3);
  }

  storm(): void {
    if (!this.ready) return;
    const at = this.now();
    for (let i = 0; i < 8; i++) {
      this.mallet(scale(i * 2, hz(this.key, 523.25)), at + i * 0.04, 0.13, 0.5);
    }
    this.puff("highpass", 3000, 7000, at, 0.6, 0.07, 0.6);
  }

  /** The chain rolling onto the track at the start of a level. */
  rollIn(): void {
    if (!this.ready) return;
    this.puff("bandpass", 300, 1500, this.now(), 1.2, 0.16, 0.4);
  }

  /** A low pulse while the chain is close to the end. */
  heartbeat(): void {
    if (!this.ready) return;
    const at = this.now();
    this.tone(this.sfx, "sine", 82, 52, at, 0.16, 0.5);
    this.tone(this.sfx, "sine", 74, 48, at + 0.17, 0.2, 0.36);
  }

  /** One ball falling into the hole after a loss; `n` raises the pitch. */
  swallow(n: number): void {
    if (!this.ready) return;
    const f = 520 * Math.pow(0.97, n);
    this.tone(this.sfx, "sine", f, f * 0.6, this.now(), 0.12, 0.13, 0.3);
  }

  win(): void {
    if (!this.ready) return;
    const at = this.now();
    const base = hz(this.key, 523.25);
    [0, 4, 7, 12, 16, 19, 24].forEach((step, i) => {
      this.mallet(hz(step, base), at + i * 0.09, 0.2, 1.2);
    });
    [0, 7, 16].forEach((step) => {
      const f = hz(step, base / 2);
      this.tone(this.sfx, "triangle", f, f, at + 0.63, 2.2, 0.08, 0.9, 0.08);
    });
  }

  lose(): void {
    if (!this.ready) return;
    const at = this.now();
    const base = hz(this.key, 261.63);
    [7, 3, 0, -5].forEach((step, i) => {
      const f = hz(step, base);
      this.tone(
        this.sfx,
        "triangle",
        f,
        f * 0.97,
        at + i * 0.22,
        0.9,
        0.16,
        0.8,
      );
    });
  }

  /** Counting up the level bonus. */
  tick(step: number): void {
    if (!this.ready) return;
    const f = scale(step, hz(this.key, 659.25));
    this.tone(this.sfx, "sine", f, f, this.now(), 0.12, 0.09, 0.4);
  }

  private startMusic(): void {
    if (this.timer !== null) return;
    this.nextChord = this.now() + 0.3;
    this.timer = window.setInterval(() => this.schedule(), 500);
    this.schedule();
  }

  /** Queues pad chords and sparse plucks a little ahead of the clock. */
  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    // After a suspension the queue is in the past: start again from now.
    if (this.nextChord < ctx.currentTime - 1) this.nextChord = ctx.currentTime;
    while (this.nextChord < ctx.currentTime + 1.5) {
      this.chord(this.nextChord, CHORDS[this.chordIndex % CHORDS.length]);
      this.chordIndex++;
      this.nextChord += CHORD_SECONDS;
    }
  }

  private chord(at: number, steps: number[]): void {
    const ctx = this.ctx!;
    const base = hz(this.key, 130.81);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(500, at);
    filter.frequency.linearRampToValueAtTime(1100, at + CHORD_SECONDS / 2);
    filter.frequency.linearRampToValueAtTime(500, at + CHORD_SECONDS + 2);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(0.05, at + 3);
    gain.gain.setValueAtTime(0.05, at + CHORD_SECONDS - 1);
    gain.gain.linearRampToValueAtTime(0.0001, at + CHORD_SECONDS + 2.5);
    filter.connect(gain);
    gain.connect(this.music);
    const send = ctx.createGain();
    send.gain.value = 0.7;
    gain.connect(send);
    send.connect(this.wet);
    for (const step of steps) {
      for (const detune of [-6, 7]) {
        const osc = ctx.createOscillator();
        osc.type = step === steps[0] ? "sine" : "triangle";
        osc.frequency.value = hz(step, base);
        osc.detune.value = detune;
        osc.connect(filter);
        osc.start(at);
        osc.stop(at + CHORD_SECONDS + 2.6);
      }
    }
    // Sparse bell notes from the chord, so the pad never feels static.
    const plucks = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < plucks; i++) {
      const when = at + 0.6 + Math.random() * (CHORD_SECONDS - 1.2);
      const step = steps[1 + Math.floor(Math.random() * (steps.length - 1))];
      const f = hz(step + 12 * (1 + Math.floor(Math.random() * 2)), base);
      this.tone(this.music, "sine", f, f, when, 2.4, 0.035, 1);
    }
  }
}
