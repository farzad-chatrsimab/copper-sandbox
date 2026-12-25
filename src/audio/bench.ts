/**
 * Sounds the circuit itself makes: buzzers, the note a speaker plays, the beep of a
 * multimeter. Uses the shared audio context of the sound effects, so the volume setting
 * applies.
 */
import { sfx } from './sfx';

export interface Voice {
  /** Whose voice it is: it goes on without a click as long as it is asked for. */
  id: string;
  hz: number;
  /** From 0 (silent) to 1. */
  level: number;
  wave: 'sine' | 'square' | 'triangle';
}

/** What people can hear (Hz), and how many voices at once. */
const LOWEST = 20;
const HIGHEST = 16000;
const MOST = 8;

/** How loud a voice at full level is, so that all shapes sound about as loud. */
const GAIN: Record<Voice['wave'], number> = { sine: 0.14, square: 0.05, triangle: 0.14 };

interface Playing extends Voice {
  osc: OscillatorNode;
  gain: GainNode;
}

class BenchSound {
  private playing = new Map<string, Playing>();

  /** Everything that should be heard from now on. */
  update(voices: readonly Voice[]): void {
    const wanted = voices.filter((v) => v.level > 0.01 && v.hz >= LOWEST && v.hz <= HIGHEST).slice(0, MOST);
    for (const id of [...this.playing.keys()]) if (!wanted.some((v) => v.id === id)) this.stop(id);
    const ctx = sfx.context();
    const out = sfx.output();
    if (!ctx || !out || ctx.state !== 'running') return;
    for (const v of wanted) {
      let p = this.playing.get(v.id);
      if (!p) {
        const gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(out);
        const osc = ctx.createOscillator();
        osc.type = v.wave;
        osc.frequency.value = v.hz;
        osc.connect(gain);
        osc.start();
        p = { ...v, level: 0, osc, gain };
        this.playing.set(v.id, p);
      }
      if (p.wave !== v.wave) p.osc.type = v.wave;
      if (Math.abs(v.hz - p.hz) > p.hz * 0.003) p.osc.frequency.setTargetAtTime(v.hz, ctx.currentTime, 0.01);
      else v.hz = p.hz;
      if (Math.abs(v.level - p.level) > 0.02)
        p.gain.gain.setTargetAtTime(GAIN[v.wave] * Math.min(1, v.level), ctx.currentTime, 0.015);
      else v.level = p.level;
      Object.assign(p, v);
    }
  }

  private stop(id: string): void {
    const p = this.playing.get(id);
    const ctx = sfx.context();
    this.playing.delete(id);
    if (!p || !ctx) return;
    p.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
    p.osc.stop(ctx.currentTime + 0.08);
    p.osc.onended = () => {
      p.osc.disconnect();
      p.gain.disconnect();
    };
  }
}

export const benchSound = new BenchSound();
