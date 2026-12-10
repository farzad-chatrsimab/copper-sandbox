/**
 * Sounds the circuit itself makes: an active buzzer's whine while it is powered. Uses the
 * shared audio context of the sound effects, so the volume setting applies.
 */
import { sfx } from './sfx';

class BenchSound {
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private level = 0;

  /** How loud the buzzers are (0 = silent, 1 = a buzzer at full current). */
  update(level: number): void {
    const target = Math.max(0, Math.min(1, level));
    if (Math.abs(target - this.level) < 0.02 && target > 0 === !!this.osc) return;
    this.level = target;
    if (target <= 0) {
      this.silence();
      return;
    }
    const ctx = sfx.context();
    const out = sfx.output();
    if (!ctx || !out || ctx.state !== 'running') return;
    if (!this.osc) {
      this.gain = ctx.createGain();
      this.gain.gain.value = 0;
      this.gain.connect(out);
      this.osc = ctx.createOscillator();
      // Real active buzzers sing at a couple of kilohertz; a square wave sounds the part.
      this.osc.type = 'square';
      this.osc.frequency.value = 2300;
      this.osc.connect(this.gain);
      this.osc.start();
    }
    this.gain!.gain.setTargetAtTime(0.05 * target, ctx.currentTime, 0.015);
  }

  private silence(): void {
    const ctx = sfx.context();
    if (this.gain && ctx) this.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
    const osc = this.osc;
    const gain = this.gain;
    this.osc = null;
    this.gain = null;
    if (osc && ctx) {
      osc.stop(ctx.currentTime + 0.08);
      osc.onended = () => {
        osc.disconnect();
        gain?.disconnect();
      };
    }
  }
}

export const benchSound = new BenchSound();
