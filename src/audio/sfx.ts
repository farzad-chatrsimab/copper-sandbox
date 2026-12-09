/**
 * Chiptune sound effects, synthesised live with the Web Audio API.
 * No audio files: every sound is a few square/triangle/noise oscillators with
 * tiny pitch and volume envelopes, the way 8-bit sound chips made them.
 */

export type SfxName =
  | 'click'
  | 'hover'
  | 'select'
  | 'place'
  | 'remove'
  | 'connect'
  | 'disconnect'
  | 'tick'
  | 'step'
  | 'error'
  | 'crackle'
  | 'jingle'
  | 'boot'
  | 'discovery'
  | 'powerOn'
  | 'powerOff'
  | 'undo'
  | 'glitch'
  | 'snip'
  | 'pop'
  | 'sizzle'
  | 'zap'
  | 'relay'
  | 'beep';

type Wave = OscillatorType;

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private volume = 0.6;
  private lastPlayed = new Map<SfxName, number>();

  setEnabled(on: boolean): void {
    this.enabled = on;
  }

  setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v));
    if (this.master && this.ctx) this.master.gain.setValueAtTime(this.volume * 0.5, this.ctx.currentTime);
  }

  /** Browsers only allow audio after a user gesture; call this from one. */
  unlock(): void {
    const ctx = this.context();
    if (ctx && ctx.state === 'suspended') void ctx.resume();
  }

  /** The shared AudioContext (also used for buzzers and speakers on the bench), created lazily. */
  context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined' || typeof window.AudioContext === 'undefined') return null;
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume * 0.5;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  output(): GainNode | null {
    this.context();
    return this.master;
  }

  play(name: SfxName): void {
    if (!this.enabled) return;
    const ctx = this.context();
    if (!ctx || ctx.state !== 'running' || !this.master) return;
    // Rate-limit identical sounds so fast actions don't turn into noise.
    const now = performance.now();
    const minGap = name === 'tick' ? 45 : 25;
    if (now - (this.lastPlayed.get(name) ?? 0) < minGap) return;
    this.lastPlayed.set(name, now);

    const t = ctx.currentTime + 0.005;
    switch (name) {
      case 'click':
        this.tone(t, 1200, 0.025, 'square', 0.25);
        break;
      case 'hover':
        this.tone(t, 1800, 0.012, 'square', 0.08);
        break;
      case 'select':
        this.tone(t, 660, 0.04, 'square', 0.25);
        this.tone(t + 0.04, 990, 0.05, 'square', 0.25);
        break;
      case 'place':
        this.tone(t, 220, 0.06, 'square', 0.35, 440);
        this.noise(t, 0.03, 0.15, 3000);
        break;
      case 'remove':
        this.tone(t, 440, 0.09, 'square', 0.3, 110);
        break;
      case 'connect':
        this.tone(t, 523, 0.05, 'triangle', 0.4);
        this.tone(t + 0.05, 784, 0.07, 'triangle', 0.4);
        break;
      case 'disconnect':
        this.tone(t, 784, 0.05, 'triangle', 0.35);
        this.tone(t + 0.05, 392, 0.08, 'triangle', 0.35);
        break;
      case 'tick':
        this.tone(t, 2000, 0.01, 'square', 0.12);
        break;
      case 'step':
        this.tone(t, 880, 0.03, 'triangle', 0.3);
        break;
      case 'error':
        this.tone(t, 180, 0.12, 'square', 0.35);
        this.tone(t + 0.13, 120, 0.18, 'square', 0.35);
        break;
      case 'crackle':
        for (let i = 0; i < 6; i++) {
          this.noise(t + i * 0.035 + Math.random() * 0.02, 0.025, 0.45, 1500 + Math.random() * 4000);
        }
        this.tone(t, 60, 0.25, 'sawtooth', 0.25, 30);
        break;
      case 'jingle':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(t + i * 0.08, f, 0.09, 'square', 0.3));
        this.tone(t + 0.32, 1319, 0.22, 'triangle', 0.35);
        break;
      case 'discovery':
        [784, 988, 1175, 1568].forEach((f, i) => this.tone(t + i * 0.06, f, 0.07, 'triangle', 0.35));
        break;
      case 'boot':
        this.tone(t, 988, 0.12, 'square', 0.3);
        this.tone(t + 0.13, 1976, 0.2, 'square', 0.25);
        break;
      case 'powerOn':
        this.tone(t, 110, 0.25, 'triangle', 0.4, 440);
        break;
      case 'powerOff':
        this.tone(t, 440, 0.3, 'triangle', 0.4, 55);
        break;
      case 'undo':
        this.tone(t, 700, 0.04, 'triangle', 0.25, 500);
        break;
      case 'glitch':
        // A bit flipping: a warbly zap.
        this.tone(t, 1800, 0.05, 'square', 0.25, 300);
        this.tone(t + 0.05, 2400, 0.04, 'square', 0.2, 900);
        this.noise(t + 0.02, 0.06, 0.25, 6000);
        break;
      case 'snip':
        // Scissors: two quick clicks.
        this.noise(t, 0.02, 0.4, 7000);
        this.noise(t + 0.06, 0.025, 0.45, 5000);
        this.tone(t + 0.06, 1200, 0.03, 'square', 0.15, 600);
        break;
      case 'pop':
        // A capacitor venting: a sharp crack and a falling thud.
        this.noise(t, 0.05, 0.7, 9000);
        this.tone(t, 300, 0.12, 'square', 0.4, 60);
        this.noise(t + 0.05, 0.18, 0.25, 1200);
        break;
      case 'sizzle':
        // Something cooking: soft hissing crackles.
        for (let i = 0; i < 8; i++) {
          this.noise(t + i * 0.04 + Math.random() * 0.02, 0.03, 0.2, 4000 + Math.random() * 4000);
        }
        break;
      case 'zap':
        // A spark: a bright snap with a buzzy tail.
        this.noise(t, 0.03, 0.6, 12000);
        this.tone(t, 2400, 0.08, 'sawtooth', 0.25, 200);
        break;
      case 'relay':
        // The armature slapping over: click-clack.
        this.noise(t, 0.012, 0.5, 6000);
        this.tone(t, 900, 0.015, 'square', 0.2);
        this.noise(t + 0.03, 0.01, 0.3, 4000);
        break;
      case 'beep':
        // A multimeter's continuity beep.
        this.tone(t, 2700, 0.14, 'square', 0.22);
        break;
    }
  }

  private tone(t: number, freq: number, dur: number, type: Wave, vol: number, slideTo?: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.setValueAtTime(vol, t + dur * 0.7);
    gain.gain.linearRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.master!);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(t: number, dur: number, vol: number, cutoff: number): void {
    const ctx = this.ctx!;
    if (!this.noiseBuffer) {
      const len = ctx.sampleRate;
      this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      // 1-bit noise, like an LFSR noise channel.
      for (let i = 0; i < len; i++) data[i] = Math.random() < 0.5 ? -1 : 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.linearRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(this.master!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }
}

export const sfx = new Sfx();
