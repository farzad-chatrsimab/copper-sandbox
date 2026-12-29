/**
 * What running does to a part over time: how warm it is ({@link Thermal}), and slow-moving
 * readings of how hard it is being pushed ({@link Gauge}).
 */
import type { Signal } from '../instruments';
import { ROOM, type HeatSpec } from '../parts/heat';

/** How long the average power looks back (s). */
const TAU_WATTS = 0.25;
/** How long the smoke of a part that just burned out hangs around (s). */
const TAU_PUFF = 1.5;

/** The temperature of one part: a single lump of heat (see ../parts/heat). */
export class Thermal {
  celsius = ROOM;
  /** Average heat lately (W). */
  watts = 0;
  /** Smoke left over from burning out: 1 at that moment, then fading. */
  puff = 0;
  private doubt = false;

  constructor(public spec: HeatSpec) {}

  /**
   * Let `h` seconds pass with this many watts of heat going in. Exact for constant power,
   * whatever the step size. True when the part just got hotter than it can take.
   */
  step(watts: number, h: number, broken: boolean): boolean {
    const { rth, tau, fail } = this.spec;
    let target = ROOM + rth * Math.max(0, watts);
    // What is left of a broken part (a melted short, say) goes on cooking but not past its end.
    if (broken) target = Math.min(target, fail);
    this.celsius = target + (this.celsius - target) * Math.exp(-h / tau);
    if (this.doubt) this.watts = Math.min(this.watts, watts);
    this.doubt = false;
    this.watts = watts + (this.watts - watts) * Math.exp(-h / TAU_WATTS);
    if (this.puff > 0) this.puff = this.puff < 1e-3 ? 0 : this.puff * Math.exp(-h / TAU_PUFF);
    return !broken && this.celsius > fail;
  }

  /** How much it is smoking: 0 not at all, 1 about to go (or just gone). */
  get smoke(): number {
    const { smoke, fail } = this.spec;
    return Math.max(this.puff, Math.min(1, Math.max(0, (this.celsius - smoke) / (fail - smoke))));
  }

  /** The circuit was changed: if less heat goes in now, forget the average so far. */
  recheck(): void {
    this.doubt = true;
  }

  /** How far it is above the room, as a fraction of what it is built for. */
  get ratio(): number {
    return (this.celsius - ROOM) / (this.spec.max - ROOM);
  }

  /** A brand-new part, at room temperature. */
  renew(): void {
    this.celsius = ROOM;
    this.watts = 0;
    this.puff = 0;
  }

  save(): number[] {
    return [this.celsius, this.watts, this.puff];
  }

  load(d: number[]): void {
    this.celsius = d[0] ?? ROOM;
    this.watts = d[1] ?? 0;
    this.puff = d[2] ?? 0;
  }
}

/**
 * A needle that rises quickly and falls back slowly, like a peak-reading meter: short blips
 * don't move it much, and something that keeps happening (a blinking LED) holds it up.
 */
export class Gauge {
  value = 0;
  private doubt = false;

  constructor(
    /** Time constants going up and coming down (s). */
    private readonly rise: number,
    private readonly fall: number,
  ) {}

  /** The circuit was changed: if things look better at the next step, believe it at once. */
  recheck(): void {
    this.doubt = true;
  }

  step(x: number, h: number): void {
    if (this.doubt) this.value = Math.min(this.value, x);
    this.doubt = false;
    this.value = x + (this.value - x) * Math.exp(-h / (x > this.value ? this.rise : this.fall));
  }
}

/** How long something gets to come round again before it counts as steady (s). */
const FORGET = 5;

/**
 * Counts how often something goes on and off, such as a light or a relay. Above one limit it is
 * on, below another it is off again, and what lies between changes nothing.
 */
export class Blinks {
  /** How often it goes on in a second; 0 before it did so twice, and once it has stopped. */
  hz = 0;
  private lit = false;
  /** Time since it last went on (s). */
  private age = Infinity;

  constructor(
    private readonly on: number,
    private readonly off: number,
  ) {}

  step(x: number, h: number): void {
    this.age += h;
    if (!this.lit && x > this.on) {
      const hz = this.age < 2 * FORGET ? 1 / this.age : 0;
      // One time round is a little off, because of the steps time is taken in.
      this.hz = Math.abs(hz - this.hz) < 0.05 * this.hz ? this.hz + (hz - this.hz) * 0.2 : hz;
      this.lit = true;
      this.age = 0;
    } else if (this.lit && x < this.off) this.lit = false;
    if (this.hz && this.age > 2.5 / this.hz) this.hz = 0;
  }

  save(): number[] {
    return [this.hz, this.lit ? 1 : 0, this.age];
  }

  load(d: number[]): void {
    this.hz = d[0] ?? 0;
    this.lit = d[1] === 1;
    this.age = d[2] ?? Infinity;
  }
}

/**
 * Follows a voltage that goes up and down: the lowest and the highest it gets, its average, and
 * how often it comes round (from one time it passes its middle on the way up to the next).
 */
export class Cycle {
  /** Numbers in a saved one. */
  static readonly SIZE = 14;
  /** The last time round (or the last while, when it doesn't come round). */
  private done: Signal | null = null;
  // This time round, so far.
  private lo = Infinity;
  private hi = -Infinity;
  private sum = 0;
  private squares = 0;
  private age = 0;
  private last = NaN;
  /** It has been well below its middle; and how long ago it passed that going up (s). */
  private low = false;
  private passed = 0;
  /** This time round began at the middle, so the end of it makes a whole one. */
  private whole = false;

  step(v: number, h: number): void {
    const last = Number.isNaN(this.last) ? v : this.last;
    this.last = v;
    this.age += h;
    this.sum += ((last + v) / 2) * h;
    this.squares += ((last * last + v * v) / 2) * h;
    this.lo = Math.min(this.lo, v);
    this.hi = Math.max(this.hi, v);
    const lo = Math.min(this.lo, this.done?.lo ?? Infinity);
    const hi = Math.max(this.hi, this.done?.hi ?? -Infinity);
    const middle = (lo + hi) / 2;
    // A little either way of the middle, so that a wobble there doesn't count.
    const margin = (hi - lo) * 0.1;
    this.passed = last < middle && v >= middle ? (h * (v - middle)) / (v - last) : this.passed + h;
    if (hi - lo > 1e-3) {
      if (v < middle - margin) this.low = true;
      else if (this.low && v > middle + margin) {
        this.low = false;
        const late = Math.min(this.passed, this.age);
        this.finish(this.whole && this.age > late ? 1 / (this.age - late) : 0, late);
        this.whole = true;
        return;
      }
    }
    const hz = this.done?.hz ?? 0;
    if (this.age > (hz ? Math.min(FORGET, 3 / hz) : FORGET)) {
      this.finish(0, 0);
      this.whole = false;
    }
  }

  private finish(hz: number, late: number): void {
    const { lo, hi, last } = this;
    const before = this.done?.hz ?? 0;
    // One time round is a little off, because of the steps time is taken in.
    const smooth = hz && Math.abs(hz - before) < before * 0.05 ? before + (hz - before) * 0.2 : hz;
    const age = this.age - late || this.age;
    const mean = (this.sum - last * late) / age;
    const rms = Math.sqrt(Math.max(0, this.squares - last * last * late) / age);
    this.done = { lo, hi, mean, rms, hz: smooth };
    this.lo = this.hi = last;
    this.sum = last * late;
    this.squares = last * last * late;
    this.age = late;
  }

  /** What there is to know about it by now (null before anything happened). */
  signal(): Signal | null {
    if (this.done?.hz) return this.done;
    if (!this.age) return this.done;
    const { lo, hi, sum, squares, age } = this;
    return { lo, hi, mean: sum / age, rms: Math.sqrt(squares / age), hz: 0 };
  }

  save(): number[] {
    const d = this.done;
    return [
      ...(d ? [d.lo, d.hi, d.mean, d.rms, d.hz] : [NaN, NaN, NaN, NaN, NaN]),
      this.lo,
      this.hi,
      this.sum,
      this.squares,
      this.age,
      this.last,
      this.low ? 1 : 0,
      this.passed,
      this.whole ? 1 : 0,
    ];
  }

  load(d: number[]): void {
    const [lo, hi, mean, rms, hz] = d as [number, number, number, number, number];
    this.done = Number.isNaN(lo) ? null : { lo, hi, mean, rms, hz };
    this.lo = d[5] ?? Infinity;
    this.hi = d[6] ?? -Infinity;
    this.sum = d[7] ?? 0;
    this.squares = d[8] ?? 0;
    this.age = d[9] ?? 0;
    this.last = d[10] ?? NaN;
    this.low = d[11] === 1;
    this.passed = d[12] ?? 0;
    this.whole = d[13] === 1;
  }
}
