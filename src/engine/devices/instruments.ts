/**
 * Instruments: the function generator, the multimeter and the oscilloscope. They are part of
 * the circuit like everything else, so they get in its way a little, and a multimeter with its
 * dial in the wrong place does what it does in real life.
 */
import { COLUMNS, ohmsBetween, waveAt, type Trace } from '../instruments';
import { GENERATOR, METER, OHM_RANGES, SCOPE } from '../parts/models';
import type { Props } from '../types';
import {
  Device,
  numProp,
  type Alloc,
  type DeviceContext,
  type Facts,
  type Readouts,
  type Stamp,
  type StepInfo,
  type Strain,
} from './device';
import { Cycle } from './wear';

// ------------------------------------------------------------------ function generator

/** Where in its round a wave jumps or bends: a step has to end exactly there. */
const corners = (wave: string, duty: number): number[] => {
  if (wave === 'square') return [duty, 1];
  if (wave === 'triangle') return [0.25, 0.75, 1.25];
  return wave === 'ramp' ? [1] : [];
};

/** A changing voltage behind 50 Ω. */
export class Generator extends Device {
  private k = -1;
  private wave = 'sine';
  private hz = 1;
  private high = 0;
  private middle = 0;
  private duty = 0.5;
  private ends: number[] = [];
  /** How far round it is (0 to 1), and which of its corners comes next. */
  private phase = 0;
  private next = 0;
  /** The voltage at the end of the step being solved. */
  private e = 0;
  /** Held at its highest or lowest point, to see what that would do (see ../diagnose). */
  private hold = 0;
  /** The most its 50 Ω eats lately, as a part of the highest voltage it makes. */
  private readonly lost = this.gauge(0.05, 1);

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.apply(ctx.props);
  }

  protected override apply(props: Props): boolean {
    this.wave = String(props.wave ?? 'sine');
    this.hz = Math.max(1e-3, numProp(props, 'hz', 1));
    this.high = numProp(props, 'vpp', 6) / 2;
    this.middle = numProp(props, 'offset', 0);
    this.duty = Math.min(0.99, Math.max(0.01, numProp(props, 'duty', 0.5)));
    this.hold = numProp(props, 'hold', 0);
    this.ends = corners(this.wave, this.duty);
    this.next = this.ends.findIndex((end) => this.phase < end);
    return true;
  }

  override setup(alloc: Alloc): void {
    this.k = alloc.branch();
  }

  /** The phase at the end of a step. A corner still belongs to what came before it. */
  private after(h: number): number {
    return Math.min(this.phase + this.hz * h, this.ends[this.next] ?? Infinity);
  }

  private volts(phase: number): number {
    const x = this.hold || waveAt(this.wave, this.wave === 'triangle' ? phase % 1 : phase, this.duty);
    return Math.max(-GENERATOR.peak, Math.min(GENERATOR.peak, this.middle + this.high * x));
  }

  override begin(info: StepInfo): void {
    const at = this.after(info.h);
    // (Low from its first corner on: right at that corner, rounding could go either way.)
    this.e = this.volts(this.wave === 'square' ? (this.next === 0 ? 0 : 1) : at);
  }

  stamp(s: Stamp): void {
    s.branch(this.k, this.nodes[0]!, this.nodes[1]!, GENERATOR.ohms, this.e * s.srcScale);
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    if (info.h <= 0) return false;
    const most = Math.min(GENERATOR.peak, Math.abs(this.middle) + this.high);
    this.lost.step((Math.abs(x[this.k]!) * GENERATOR.ohms) / Math.max(0.5, most), info.h);
    this.phase = this.after(info.h);
    const end = this.ends[this.next];
    if (end === undefined) {
      this.phase %= 1;
      return false;
    }
    if (this.phase < end - 1e-9) return false;
    this.phase = end;
    this.next++;
    if (this.next === this.ends.length) {
      this.phase -= 1;
      this.next = this.ends.findIndex((q) => this.phase < q - 1e-9);
    }
    return true;
  }

  override maxStep(): number {
    // Fine enough to see (and measure) a curve: a square only has its corners.
    return this.wave === 'square' ? Infinity : 1 / (this.hz * 60);
  }

  override nextBreak(t: number): number {
    const end = this.ends[this.next];
    return end === undefined || this.hold ? Infinity : t + (end - this.phase) / this.hz;
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    out[o] = x[this.k]!;
    out[o + 1] = -x[this.k]!;
  }

  protected override facts(x: Float64Array): Facts {
    return {
      amps: Math.abs(x[this.k]!),
      volts: Math.abs(this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!)),
      lost: this.lost.value,
    };
  }

  override strains(x: Float64Array): Strain[] {
    return [
      {
        code: 'generator-loaded',
        ratio: this.lost.value / 0.5,
        now: Math.abs(x[this.k]!) * GENERATOR.ohms > Math.abs(this.e) / 2,
        facts: this.facts(x),
      },
    ];
  }

  protected override save(): number[] {
    return [this.phase];
  }

  protected override load(d: number[]): void {
    this.phase = d[0] ?? 0;
    this.next = this.ends.findIndex((q) => this.phase < q - 1e-9);
  }

  protected override readouts(x: Float64Array): Readouts {
    return { phase: this.phase % 1, amps: -x[this.k]! };
  }
}

// ------------------------------------------------------------------ multimeter

/** How long a reading looks back (s): alternating voltages need to come round a few times. */
const LOOK_BACK = { dc: 0.1, ac: 1 };
/** The least time between turning the resistance range down (s). */
const SETTLE = 0.01;

/**
 * A digital multimeter. On volts it is a big resistance; on amps next to none, behind a fuse;
 * on ohms it pushes a small current of its own through whatever is there. The 10 A jack is a
 * piece of wire to COM, whatever the dial says.
 */
export class Meter extends Device {
  private dial = 'vdc';
  /** How hot the wire in its fuse is (see Fuse in ./passive). */
  private theta = 0;
  private range = 0;
  /** Averages so far: of the voltage or current, and of its square; and since when (s). */
  private mean = 0;
  private square = 0;
  private age = 0;
  private last = 0;
  /** The average smoothed once more, so that mains hum and the like don't make it flicker. */
  private calm = 0;
  private sinceRange = 0;
  private beeping = false;
  /** What is on the display, and how long it has been there (s). */
  private shown = NaN;
  private stood = 0;

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.apply(ctx.props);
  }

  protected override apply(props: Props): boolean {
    const dial = String(props.dial ?? 'vdc');
    if (dial !== this.dial) this.restart();
    this.dial = dial;
    return true;
  }

  /** A new reading, that has nothing to do with the last one. */
  private restart(): void {
    this.age = 0;
    this.beeping = false;
  }

  private get testing(): boolean {
    return this.dial === 'ohm' || this.dial === 'diode' || this.dial === 'beep';
  }

  private get inside(): number {
    return OHM_RANGES[this.dial === 'ohm' ? this.range : 0]!.inside;
  }

  /** What is between the red lead and COM. */
  private g(): number {
    if (this.testing) return 1 / this.inside;
    if (this.dial === 'ma') return this.damage ? 1 / METER.volts : 1 / METER.milli;
    return 1 / METER.volts;
  }

  stamp(s: Stamp): void {
    const [red, com, big] = this.nodes as [number, number, number];
    s.g(red, com, this.g());
    if (this.testing) s.i(com, red, (METER.test / this.inside) * s.srcScale);
    s.g(big, com, 1 / METER.amps);
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const com = this.v(x, this.nodes[1]!);
    const red = (this.v(x, this.nodes[0]!) - com) * this.g() - (this.testing ? METER.test / this.inside : 0);
    const big = (this.v(x, this.nodes[2]!) - com) / METER.amps;
    out[o] = red;
    out[o + 1] = -red - big;
    out[o + 2] = big;
  }

  /** What it is looking at: the voltage between the leads, or the current through it. */
  private sample(x: Float64Array): number {
    const com = this.v(x, this.nodes[1]!);
    const volts = this.v(x, this.nodes[0]!) - com;
    if (this.dial === 'ma') return this.damage ? 0 : volts / METER.milli;
    if (this.dial === 'a') return (this.v(x, this.nodes[2]!) - com) / METER.amps;
    return volts;
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    const { h } = info;
    if (h <= 0) return false;
    const now = this.sample(x);
    if (!this.age) this.last = now;
    this.age += h;
    // An average of everything so far, until it is as long as it should look back.
    const keep = this.dial === 'vac' ? LOOK_BACK.ac : LOOK_BACK.dc;
    const w = Math.max(h / this.age, 1 - Math.exp(-h / keep));
    this.mean += ((now + this.last) / 2 - this.mean) * w;
    this.calm += (this.mean - this.calm) * w;
    // (Squares of the points themselves: exact for a sine, however few of them there are.)
    this.square += ((now * now + this.last * this.last) / 2 - this.square) * w;
    this.last = now;
    if (this.dial === 'ma' && !this.damage && this.melt(now, x, info)) return true;
    if (this.dial === 'beep')
      this.beeping = Math.abs(ohmsBetween(now, this.inside)) < METER.beep[this.beeping ? 1 : 0]!;
    // (In a new range everything starts again: the old average means nothing there.)
    if (this.dial === 'ohm' && this.autorange(now, h)) return true;
    // Numbers that change all the time can't be read: new ones come about four times a second.
    this.stood += h;
    if (this.age > h && this.stood < this.pace * 8) return false;
    this.stood = 0;
    this.shown = this.reading();
    return false;
  }

  private reading(): number {
    if (this.dial === 'vac') return Math.sqrt(Math.max(0, this.square - this.mean ** 2));
    return this.dial === 'ohm' || this.dial === 'beep' ? ohmsBetween(this.calm, this.inside) : this.calm;
  }

  /** Its fuse warms up with the current through it, and may blow. */
  private melt(amps: number, x: Float64Array, info: StepInfo): boolean {
    const target = (amps / METER.fuse) ** 2;
    this.theta = target + (this.theta - target) * Math.exp(-info.h / 0.5);
    if (this.theta <= 2) return false;
    this.fail('burnt', 'meter-fuse', this.facts(x), info.t);
    this.restart();
    return true;
  }

  /** Go to a range the resistance fits in. */
  private autorange(volts: number, h: number): boolean {
    this.sinceRange += h;
    const ohms = Math.abs(ohmsBetween(volts, this.inside));
    let to = this.range;
    if (ohms > OHM_RANGES[to]!.max && to < OHM_RANGES.length - 1) to++;
    else if (to > 0 && ohms < OHM_RANGES[to - 1]!.max * 0.9 && this.sinceRange > SETTLE) to--;
    if (to === this.range) return false;
    this.range = to;
    this.sinceRange = 0;
    this.age = 0;
    return true;
  }

  override maxStep(): number {
    return this.dial === 'ma' && !this.damage ? 0.05 : Infinity;
  }

  protected override facts(x: Float64Array): Facts {
    const legs = new Float64Array(3);
    this.legCurrents(x, legs, 0);
    return {
      volts: Math.abs(this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!)),
      amps: Math.abs(legs[0]!),
    };
  }

  override strains(x: Float64Array): Strain[] {
    // Whether there is anything to it is for the investigation to say (see ../diagnose).
    return this.testing ? [{ code: 'meter-live', ratio: 2, now: true, facts: this.facts(x) }] : [];
  }

  protected override renew(): void {
    this.theta = 0;
  }

  protected override rewired(): void {
    this.restart();
  }

  protected override save(): number[] {
    const { theta, range, mean, square, age, last, calm, sinceRange, beeping, shown, stood } = this;
    return [theta, range, mean, square, age, last, calm, sinceRange, beeping ? 1 : 0, shown, stood];
  }

  protected override load(d: number[]): void {
    this.theta = d[0] ?? 0;
    this.range = d[1] ?? 0;
    this.mean = d[2] ?? 0;
    this.square = d[3] ?? 0;
    this.age = d[4] ?? 0;
    this.last = d[5] ?? 0;
    this.calm = d[6] ?? 0;
    this.sinceRange = d[7] ?? 0;
    this.beeping = d[8] === 1;
    this.shown = d[9] ?? NaN;
    this.stood = d[10] ?? 0;
  }

  protected override readouts(): Readouts {
    if (this.dial === 'off' || !this.age) return {};
    return { reading: this.shown, beep: this.beeping ? 1 : 0 };
  }
}

// ------------------------------------------------------------------ oscilloscope

/** Numbers per column: lowest and highest of both channels. */
const WIDTH = 4;

/** Add a straight piece of both channels, from t0 to t1, to columns `dt` wide. */
function pour(
  into: Float32Array,
  /** Number of the first column in `into` (columns are counted from t = 0). */
  first: number,
  /** Where column number k goes. */
  place: (k: number) => number,
  dt: number,
  [t0, a0, b0]: readonly [number, number, number],
  [t1, a1, b1]: readonly [number, number, number],
): void {
  const from = Math.max(first, Math.floor(t0 / dt));
  const to = Math.min(first + COLUMNS - 1, Math.floor(t1 / dt));
  const span = t1 - t0;
  for (let k = from; k <= to; k++) {
    const o = place(k) * WIDTH;
    // The part of it that is in this column.
    const p = span > 0 ? Math.max(0, (k * dt - t0) / span) : 0;
    const q = span > 0 ? Math.min(1, ((k + 1) * dt - t0) / span) : 1;
    for (let c = 0; c < 2; c++) {
      const v0 = c ? b0 : a0;
      const v1 = c ? b1 : a1;
      const u = v0 + (v1 - v0) * p;
      const w = v0 + (v1 - v0) * q;
      const i = o + c * 2;
      // (Comparing with NaN is never true: an empty column takes what it gets.)
      if (!(into[i]! <= Math.min(u, w))) into[i] = Math.min(u, w);
      if (!(into[i + 1]! >= Math.max(u, w))) into[i + 1] = Math.max(u, w);
    }
  }
}

/**
 * An oscilloscope. It keeps the last screenful of both channels all the time. When the voltage
 * passes the trigger level it takes a picture: a little from before that moment, and the rest
 * from after it. One picture for every frame on the display is plenty, so in between it lets
 * the circuit get on with it. A picture that takes long to draw rolls by instead.
 */
export class Scope extends Device {
  private div = 0.1;
  private second = false;
  private level = 1;
  private falling = false;
  private auto = true;
  /** The last screenful, in a ring (column k at k modulo its length), and its newest column. */
  private readonly ring = new Float32Array(COLUMNS * WIDTH).fill(NaN);
  /** The picture being taken, and its first column (null: none is). */
  private readonly film = new Float32Array(COLUMNS * WIDTH).fill(NaN);
  private filming: number | null = null;
  /** The trigger it was for, or null when none came. */
  private struck: number | null = null;
  private struckAt = 0;
  /** The last finished picture. */
  private shown: Trace | null = null;
  private seq = 0;
  /** Time, channel 1 and channel 2 at the end of the last step. */
  private last: [number, number, number] | null = null;
  /** When it looks out for the next trigger. */
  private armed = 0;
  private readonly cycles = [new Cycle(), new Cycle()] as const;

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.apply(ctx.props);
  }

  protected override apply(props: Props): boolean {
    const div = numProp(props, 'time', 0.1);
    if (div !== this.div) this.clear();
    this.div = div;
    this.second = props.source === '2';
    this.level = numProp(props, 'level', 1);
    this.falling = props.slope === 'down';
    this.auto = props.mode !== 'normal';
    this.filming = null;
    this.armed = this.last?.[0] ?? 0;
    return true;
  }

  /** Other columns from now on. (The last picture stays until there is a new one.) */
  private clear(): void {
    this.ring.fill(NaN);
  }

  private get dt(): number {
    return this.div / SCOPE.columns;
  }

  /** It takes more than a second to draw: let it roll by. */
  private get rolling(): boolean {
    return this.auto && this.div * SCOPE.across > this.pace * 36;
  }

  stamp(s: Stamp): void {
    s.g(this.nodes[0]!, this.nodes[2]!, 1 / SCOPE.ohms);
    s.g(this.nodes[1]!, this.nodes[2]!, 1 / SCOPE.ohms);
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const gnd = this.v(x, this.nodes[2]!);
    out[o] = (this.v(x, this.nodes[0]!) - gnd) / SCOPE.ohms;
    out[o + 1] = (this.v(x, this.nodes[1]!) - gnd) / SCOPE.ohms;
    out[o + 2] = -out[o]! - out[o + 1]!;
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    if (info.h <= 0) return false;
    const gnd = this.v(x, this.nodes[2]!);
    const now: [number, number, number] = [
      info.t,
      this.v(x, this.nodes[0]!) - gnd,
      this.v(x, this.nodes[1]!) - gnd,
    ];
    const last = this.last ?? [info.t - info.h, now[1], now[2]];
    this.cycles[0].step(now[1], info.h);
    this.cycles[1].step(now[2], info.h);
    if (this.rolling) this.filming = null;
    else if (this.filming === null && now[0] >= this.armed) this.watch(last, now);
    if (this.filming !== null) this.expose(this.filming, last, now);
    // Skip the columns nothing was drawn in since they last came round.
    const { dt, ring } = this;
    const from = Math.floor(last[0] / dt);
    const to = Math.floor(now[0] / dt);
    for (let k = Math.max(from + 1, to - COLUMNS + 1); k <= to; k++) {
      const o = (k % COLUMNS) * WIDTH;
      ring.fill(NaN, o, o + WIDTH);
    }
    pour(ring, to - COLUMNS + 1, (k) => k % COLUMNS, dt, last, now);
    this.last = now;
    return false;
  }

  /** Start a picture if the voltage just passed the trigger level, or if that takes too long. */
  private watch(last: readonly [number, number, number], now: readonly [number, number, number]): void {
    const c = this.second ? 2 : 1;
    const sign = this.falling ? -1 : 1;
    const before = (last[c] - this.level) * sign;
    const after = (now[c] - this.level) * sign;
    let at: number | null = null;
    if (before < 0 && after >= 0) at = last[0] + ((now[0] - last[0]) * before) / (before - after);
    const patience = Math.max(this.div * SCOPE.across, this.pace * 2);
    if (at === null && !(this.auto && now[0] > this.armed + patience)) return;
    this.struck = at;
    this.struckAt = at ?? now[0];
    const { dt } = this;
    const first = Math.floor((this.struckAt - SCOPE.before * this.div) / dt + 1e-6);
    this.filming = first;
    // What came before is still in the ring.
    this.film.fill(NaN);
    const newest = Math.floor(last[0] / dt);
    for (let k = Math.max(0, first, newest - COLUMNS + 1); k <= newest; k++) {
      const o = (k % COLUMNS) * WIDTH;
      this.film.set(this.ring.subarray(o, o + WIDTH), (k - first) * WIDTH);
    }
  }

  /** Go on with the picture; put it on the screen when it is finished. */
  private expose(
    first: number,
    last: readonly [number, number, number],
    now: readonly [number, number, number],
  ): void {
    const { dt } = this;
    pour(this.film, first, (k) => k - first, dt, last, now);
    if (Math.floor(now[0] / dt) < first + COLUMNS) return;
    this.shown = this.picture(first);
    this.filming = null;
    this.armed = Math.max(now[0], this.struckAt + this.pace);
  }

  private picture(first: number): Trace {
    return {
      dt: this.dt,
      from: first * this.dt - this.struckAt,
      kind: this.struck === null ? 'auto' : 'trigger',
      seq: ++this.seq,
      data: this.film.slice(),
    };
  }

  /** What is on the screen. */
  override trace(): Trace | null {
    const { last, dt, ring } = this;
    if (!last) return this.shown;
    if (this.rolling) {
      const first = Math.floor(last[0] / dt) - COLUMNS + 1;
      const data = new Float32Array(ring.length).fill(NaN);
      const cut = (((first % COLUMNS) + COLUMNS) % COLUMNS) * WIDTH;
      data.set(ring.subarray(cut));
      data.set(ring.subarray(0, cut), ring.length - cut);
      return { dt, from: first * dt - last[0], kind: 'roll', seq: ++this.seq, data };
    }
    // A slow one is worth watching while it is being drawn.
    if (this.filming !== null && this.div * SCOPE.across > this.pace * 6) return this.picture(this.filming);
    return this.shown;
  }

  override maxStep(): number {
    const fine = this.div / 10;
    if (this.filming !== null || this.rolling) return fine;
    const wait = this.armed - (this.last?.[0] ?? 0);
    return Math.max(fine, this.pace / 300, wait);
  }

  protected override readouts(): Readouts {
    const out: Readouts = {};
    this.cycles.forEach((c, i) => {
      if (this.nodes[i] === this.nodes[2]) return;
      const s = c.signal();
      if (!s) return;
      for (const [key, value] of Object.entries(s)) out[`${key}${i + 1}`] = value;
    });
    return out;
  }

  protected override save(): number[] {
    const { shown, last } = this;
    return [
      this.div,
      this.armed,
      ...(last ?? [NaN, 0, 0]),
      ...this.cycles[0].save(),
      ...this.cycles[1].save(),
      ...this.ring,
      ...(shown ? [shown.dt, shown.from, shown.kind === 'auto' ? 0 : 1, ...shown.data] : []),
    ];
  }

  protected override load(d: number[]): void {
    let at = 0;
    const take = (n: number): number[] => d.slice(at, (at += n));
    const [div, armed] = take(2);
    const last = take(3) as [number, number, number];
    this.last = Number.isFinite(last[0]) ? last : null;
    for (const c of this.cycles) c.load(take(Cycle.SIZE));
    const ring = take(this.ring.length);
    this.filming = null;
    this.armed = armed ?? 0;
    if (div === this.div && ring.length === this.ring.length) this.ring.set(ring);
    else this.ring.fill(NaN);
    const [dt, from, struck] = take(3);
    const data = take(this.film.length);
    if (data.length < this.film.length) this.shown = null;
    else
      this.shown = {
        dt: dt!,
        from: from!,
        kind: struck ? 'trigger' : 'auto',
        seq: ++this.seq,
        data: Float32Array.from(data),
      };
  }
}
