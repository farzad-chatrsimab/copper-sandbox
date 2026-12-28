/**
 * Integrated circuits, modelled from the outside: what goes in and comes out at their legs, with
 * the limits and the ways to fail of the real ones. Every bit of current comes from somewhere: an
 * output takes it from the + supply leg or sinks it into the − one.
 */
import {
  chipModel,
  DROPOUT,
  OPAMP,
  REGULATORS,
  SHUTDOWN,
  TIMER,
  TMP36,
  type ChipModel,
  type RegulatorModel,
} from '../parts/models';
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
import { Limiter, Output, SeriesDiode } from './elements';
import { G_OPEN } from './passive';

/** With less than this between its supply legs, a chip isn't awake (V). */
const ASLEEP = 1.5;
/** Datasheets leave some room: chips break down for real this far above their limit. */
const BREAKDOWN = 1.15;
/** Its outputs give this much more than their limit into a short circuit. */
const FIRM = 0.02;

/** The names of the legs a chip gets its power from: + and −. */
export const POWER_LEGS: Record<string, [string, string]> = {
  regulator: ['in', 'gnd'],
  opamp: ['v+', 'v-'],
  timer: ['vcc', 'gnd'],
  tmp36: ['v+', 'gnd'],
};

/** An output with these limits (A), on a supply of about `volts`. */
const output = (ro: number, most: number, least: number, volts = 10): Output =>
  new Output(new Limiter(ro, most, least, volts / (FIRM * most), volts / (FIRM * least)));

/**
 * What all chips have in common. Between their supply legs sits everything they are made of, and
 * to the outside that looks like one big diode pointing the wrong way: put the chip in backwards
 * and it conducts, give it far too many volts and it breaks down. Either way it cooks.
 */
abstract class Chip extends Device {
  override nonlinear = true;
  protected chip: ChipModel;
  private readonly names: string[];
  private readonly body: SeriesDiode;
  protected readonly hi: number;
  protected readonly lo: number;
  /** Supply voltage as a fraction of the most it takes. */
  private readonly over = this.gauge(0.05, 0.5);
  private readonly reversed = this.gauge(0.05, 0.1);
  /** Climbs past 1 when it has had some power for a while, but not enough. */
  private readonly weak = this.gauge(0.3, 0.05);

  constructor(ctx: DeviceContext, names: string[]) {
    super(ctx);
    this.chip = chipModel(ctx.type, ctx.props.model)!;
    this.names = names;
    const [plus, minus] = POWER_LEGS[ctx.type]!;
    this.hi = this.at(plus);
    this.lo = this.at(minus);
    this.body = new SeriesDiode({
      is: 1e-11,
      n: 1.2,
      rs: 1,
      bv: BREAKDOWN * this.chip.vmax,
      ibv: 1e-3,
      nbv: 2,
    });
  }

  /** The node of a leg. */
  protected at(name: string): number {
    return this.nodes[this.names.indexOf(name)]!;
  }

  override setup(alloc: Alloc): void {
    this.body.setup(alloc);
  }

  /** What it draws for itself, as a conductance that gives the datasheet's figure at about 5 V. */
  private get idle(): number {
    return this.chip.iq / 5;
  }

  protected awake(volts: number): boolean {
    return !this.damage && volts > ASLEEP;
  }

  stamp(s: Stamp): void {
    const { hi, lo } = this;
    this.body.stamp(s, lo, hi, !!this.damage);
    if (this.damage) {
      for (const n of this.nodes) s.g(n, lo, G_OPEN);
    } else s.g(hi, lo, this.idle);
    this.stampInside(s);
  }

  protected abstract stampInside(s: Stamp): void;

  /** Add an output's current (positive: out of the chip) to the legs it flows through. */
  protected flow(put: (leg: string, amps: number) => void, name: string, amps: number): void {
    const [plus, minus] = POWER_LEGS[this.type]!;
    put(name, -amps);
    put(amps >= 0 ? plus : minus, amps);
  }

  protected abstract currentsInside(x: Float64Array, put: (leg: string, amps: number) => void): void;

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    out.fill(0, o, o + this.nodes.length);
    const put = (leg: string, amps: number) => {
      out[o + this.names.indexOf(leg)]! += amps;
    };
    const [plus, minus] = POWER_LEGS[this.type]!;
    const wrong = this.body.current(x, this.lo);
    put(minus, wrong);
    put(plus, -wrong);
    if (this.damage) return;
    const i = this.supply(x) * this.idle;
    put(plus, i);
    put(minus, -i);
    this.currentsInside(x, put);
  }

  /** The volts between its supply legs. */
  protected supply(x: Float64Array): number {
    return this.v(x, this.hi) - this.v(x, this.lo);
  }

  /** Whatever goes in at some legs and doesn't come out at others stays inside as heat. */
  override heat(x: Float64Array): number {
    const legs = new Float64Array(this.nodes.length);
    this.legCurrents(x, legs, 0);
    return legs.reduce((p, i, n) => p + i * this.v(x, this.nodes[n]!), 0);
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    if (info.h > 0 && !this.damage) {
      const volts = this.supply(x);
      this.over.step(Math.max(0, volts / this.chip.vmax), info.h);
      this.reversed.step(volts < -0.4 ? 2 : 0, info.h);
      this.weak.step(volts > 0.5 && volts < 0.95 * this.chip.vmin ? 2 : 0, info.h);
    }
    return this.warm(x, info);
  }

  protected override overheated(x: Float64Array, t: number): void {
    this.fail('burnt', 'chip-burnt', this.facts(x), t);
  }

  /** The supply, and the busiest of the other legs (`leg`, with `out` amps through it). */
  protected override facts(x: Float64Array): Facts {
    const legs = new Float64Array(this.nodes.length);
    this.legCurrents(x, legs, 0);
    const power = POWER_LEGS[this.type]!;
    let leg = -1;
    this.names.forEach((name, n) => {
      if (!power.includes(name) && Math.abs(legs[n]!) > Math.abs(legs[leg] ?? 0)) leg = n;
    });
    const volts = this.supply(x);
    return {
      volts: Math.abs(volts),
      amps: Math.abs(legs[this.names.indexOf(power[0])]!),
      watts: Math.max(0, this.heat(x)),
      reverse: volts < -0.4 ? 1 : 0,
      leg,
      out: Math.abs(legs[leg] ?? 0),
    };
  }

  override strains(x: Float64Array): Strain[] {
    if (this.damage) return [];
    const facts = this.facts(x);
    const backwards = facts.reverse === 1;
    return [
      // Backwards and too many volts have messages of their own.
      ...(backwards || this.over.value > 1 ? [] : super.strains(x)).map((s) => ({
        ...s,
        facts: { ...facts, ...s.facts },
      })),
      { code: 'chip-backwards', ratio: this.reversed.value, now: backwards, facts },
      { code: 'chip-over', ratio: this.over.value, now: facts.volts! > this.chip.vmax && !backwards, facts },
      { code: 'chip-weak', ratio: this.weak.value, now: true, facts },
    ];
  }

  protected override save(): number[] {
    return [this.body.j.vd];
  }

  protected override load(d: number[]): void {
    this.body.j.vd = d[0] ?? 0;
  }

  protected override renew(): void {
    this.load([]);
  }

  protected override apply(props: Props): boolean {
    this.chip = chipModel(this.type, props.model)!;
    return true;
  }
}

// ------------------------------------------------------------------ voltage regulator

/** A regulator holds its voltage to within this much per amp (Ω). */
const R_OUT = 0.01;
/** It can't take current in: whatever pushes back into its output meets about this much (Ω). */
const R_BACK = 5000;

/**
 * A 78xx: it takes whatever comes in and burns off everything above its own voltage. It looks
 * after itself: too much current and it holds back, too hot and it switches off until it has
 * cooled down.
 */
export class Regulator extends Chip {
  private readonly out = new Output(new Limiter(0, 1.5, 0, 1000, R_BACK));
  private hot = false;
  /** Climbs past 1 when it hasn't had enough to work with for a while. */
  private readonly starved = this.gauge(0.3, 0.05);
  /** Goes up at once when it switches itself off, and stays up while that keeps happening. */
  private readonly tripped = this.gauge(1e-9, 30);

  private get model(): RegulatorModel {
    return this.chip as RegulatorModel;
  }

  override setup(alloc: Alloc): void {
    super.setup(alloc);
    this.out.setup(alloc);
  }

  /** Whether it has too little to work with: then its output follows its input down. */
  private short(vin: number, i: number): boolean {
    return vin - DROPOUT.volts - DROPOUT.ohms * i < this.model.volts - R_OUT * i;
  }

  protected stampInside(s: Stamp): void {
    const { hi, lo, out } = this;
    const pin = this.at('out');
    if (this.damage || this.hot) return out.open(s, pin, lo);
    const i = out.current(s.x);
    if (this.short(s.v(hi) - s.v(lo), i)) out.stamp(s, pin, hi, lo, [[hi, 1]], -DROPOUT.volts, DROPOUT.ohms);
    else out.stamp(s, pin, hi, lo, [[lo, 1]], this.model.volts, R_OUT);
  }

  protected currentsInside(x: Float64Array, put: (leg: string, amps: number) => void): void {
    if (!this.hot) return this.flow(put, 'out', this.out.current(x));
    const leak = (this.v(x, this.at('out')) - this.v(x, this.lo)) * G_OPEN;
    put('out', leak);
    put('gnd', -leak);
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    if (super.accept(x, info)) return true;
    if (info.h <= 0 || this.damage) return false;
    const vin = this.supply(x);
    const i = this.out.current(x);
    // (Holding back at its limit, it isn't its input that is to blame.)
    const starved = vin > ASLEEP && !this.hot && i < this.model.ilim && this.short(vin, i);
    this.starved.step(starved ? 2 : 0, info.h);
    this.tripped.step(this.hot ? 2 : 0, this.hot ? 1 : info.h);
    const { celsius } = this.thermal!;
    const hot = this.hot ? celsius > SHUTDOWN.on : celsius > SHUTDOWN.off;
    const switched = hot !== this.hot;
    this.hot = hot;
    return switched;
  }

  protected override facts(x: Float64Array): Facts {
    return {
      ...super.facts(x),
      gives: this.v(x, this.at('out')) - this.v(x, this.lo),
      celsius: this.thermal!.celsius,
    };
  }

  override strains(x: Float64Array): Strain[] {
    if (this.damage) return [];
    const facts = this.facts(x);
    return [
      // Too few volts means the same as starving here, and it sees to its own temperature.
      ...super.strains(x).filter((s) => s.code !== 'chip-weak' && s.code !== 'overheating'),
      { code: 'regulator-starved', ratio: this.starved.value, now: true, facts },
      { code: 'regulator-hot', ratio: this.tripped.value, now: true, facts },
    ];
  }

  protected override apply(props: Props): boolean {
    super.apply(props);
    this.chip = REGULATORS[String(props.model)] ?? REGULATORS['7805']!;
    return true;
  }

  protected override save(): number[] {
    return [this.hot ? 1 : 0, ...super.save()];
  }

  protected override load(d: number[]): void {
    this.hot = d[0] === 1;
    super.load(d.slice(1));
  }

  protected override readouts(x: Float64Array): Readouts {
    return { regulated: this.v(x, this.at('out')) - this.v(x, this.lo), tripped: this.hot ? 1 : 0 };
  }
}

// ------------------------------------------------------------------ op-amps

/** How far down its output gets (V). */
const V_LOW = 0.005;
const R_OPAMP = 30;
/** Its inputs let about 45 nA out, whatever they are connected to. */
const G_BIAS = 5e-9;

/** One op-amp: an output and two inputs. */
class Amplifier {
  readonly out = output(R_OPAMP, OPAMP.ilim, OPAMP.isink);
  /** Where its output wants to be (V above the − supply). */
  z = 0;
  state = -1;

  constructor(
    readonly pin: number,
    readonly plus: number,
    readonly minus: number,
  ) {}

  /**
   * Where the output wants to be at the end of this step: value, and what it changes by for every
   * volt between the inputs. An op-amp is an integrator that leaks a little: the difference
   * between its inputs sets how fast its output moves, up to its slew rate.
   */
  private aim(vd: number, info: StepInfo): [number, number] {
    const { gain, gbw, slew } = OPAMP;
    if (info.dc || info.h <= 0) return [gain * vd, gain];
    const speed = 2 * Math.PI * gbw;
    if (Math.abs(vd) * speed > slew) return [this.z + Math.sign(vd) * slew * info.h, 0];
    const leak = 1 + (info.h * speed) / gain;
    return [(this.z + info.h * speed * vd) / leak, (info.h * speed) / leak];
  }

  /** The same, within what the supply allows. `top`: it is as high as it gets. */
  private want(vd: number, supply: number, info: StepInfo): { z: number; slope: number; top: boolean } {
    const [z, slope] = this.aim(vd, info);
    const most = supply - OPAMP.headroom;
    if (z <= V_LOW || most <= V_LOW) return { z: V_LOW, slope: 0, top: false };
    if (z >= most) return { z: most, slope: 0, top: true };
    return { z, slope, top: false };
  }

  stamp(s: Stamp, hi: number, lo: number): void {
    const vd = s.v(this.plus) - s.v(this.minus);
    const { z, slope, top } = this.want(vd, s.v(hi) - s.v(lo), s.info);
    if (top) this.out.stamp(s, this.pin, hi, lo, [[hi, 1]], -OPAMP.headroom);
    else
      this.out.stamp(
        s,
        this.pin,
        hi,
        lo,
        [
          [lo, 1],
          [this.plus, slope],
          [this.minus, -slope],
        ],
        z - slope * vd,
      );
  }

  /** Where that leaves it in a solution. */
  settled(volts: (node: number) => number, supply: number, info: StepInfo): number {
    return this.want(volts(this.plus) - volts(this.minus), supply, info).z;
  }
}

/** An LM358: two op-amps that share a supply. */
export class OpAmp extends Chip {
  private readonly amps: Amplifier[];
  private info: StepInfo = { h: 0, method: 'be', t: 0, dc: true };
  /** This step was accepted, and `z` is already where it led. */
  private done = false;

  constructor(ctx: DeviceContext, names: string[]) {
    super(ctx, names);
    this.amps = ['1', '2'].map(
      (n) => new Amplifier(this.at(`out${n}`), this.at(`in${n}+`), this.at(`in${n}-`)),
    );
  }

  override setup(alloc: Alloc): void {
    super.setup(alloc);
    for (const a of this.amps) {
      a.out.setup(alloc);
      a.state = alloc.state('v');
    }
  }

  override begin(info: StepInfo): void {
    this.info = info;
    this.done = false;
  }

  protected stampInside(s: Stamp): void {
    const { hi, lo } = this;
    for (const a of this.amps) {
      if (this.damage) {
        a.out.open(s, a.pin, lo);
        continue;
      }
      a.stamp(s, hi, lo);
      s.g(hi, a.plus, G_BIAS);
      s.g(hi, a.minus, G_BIAS);
    }
  }

  protected currentsInside(x: Float64Array, put: (leg: string, amps: number) => void): void {
    this.amps.forEach((a, n) => {
      this.flow(put, `out${n + 1}`, a.out.current(x));
      for (const [leg, node] of [
        [`in${n + 1}+`, a.plus],
        [`in${n + 1}-`, a.minus],
      ] as const) {
        const i = (this.v(x, this.hi) - this.v(x, node)) * G_BIAS;
        put('v+', i);
        put(leg, -i);
      }
    });
  }

  override readStates(x: Float64Array, out: Float64Array): void {
    // (Going on from where the step ended would be a step too far.)
    for (const a of this.amps) out[a.state] = this.damage ? 0 : this.done ? a.z : this.settle(a, x);
  }

  private settle(a: Amplifier, x: Float64Array): number {
    return a.settled((n) => this.v(x, n), this.supply(x), this.info);
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    if (!this.damage) for (const a of this.amps) a.z = this.settle(a, x);
    this.done = true;
    return super.accept(x, info);
  }

  protected override save(): number[] {
    return [...this.amps.map((a) => a.z), ...super.save()];
  }

  protected override load(d: number[]): void {
    this.amps.forEach((a, n) => (a.z = d[n] ?? 0));
    super.load(d.slice(this.amps.length));
  }
}

// ------------------------------------------------------------------ 555 timer

/** Below this at its reset pin it stays off (V). */
const V_RESET = 0.7;
/** Each of the three resistors inside that divide the supply in thirds (Ω). */
const R_THIRD = 5000;
/** What keeps the reset pin up when nothing is connected to it (Ω). */
const R_PULL = 100e3;
/** How close to the exact moment it has to switch, as a share of the time since the last. */
const PUNCTUAL = 1e-4;

/**
 * A 555: two comparators that watch a voltage climb past two thirds of the supply and fall
 * below one third, a memory of which came last, an output that follows it, and a transistor
 * that empties a capacitor while the output is low.
 */
export class Timer extends Chip {
  private readonly out = output(0, TIMER.ilim, TIMER.ilim);
  /** What it remembers: output high. */
  high = false;
  /** How far the pin it is watching is from switching it (V), and how fast that shrinks (V/s). */
  private gap = 0;
  private closing = 0;
  /** Seconds since it last switched. */
  private age = 0;

  override setup(alloc: Alloc): void {
    super.setup(alloc);
    this.out.setup(alloc);
  }

  private get pins() {
    return {
      trig: this.at('trig'),
      thr: this.at('thr'),
      ctrl: this.at('ctrl'),
      dis: this.at('dis'),
      reset: this.at('reset'),
      out: this.at('out'),
    };
  }

  /** The discharge transistor: on while the output is low. */
  private drain(volts: number): number {
    return this.awake(volts) && !this.high ? 1 / TIMER.rDischarge : G_OPEN;
  }

  protected stampInside(s: Stamp): void {
    const { hi, lo } = this;
    const p = this.pins;
    if (this.damage) return this.out.open(s, p.out, lo);
    const volts = s.v(hi) - s.v(lo);
    s.g(hi, p.ctrl, 1 / R_THIRD);
    s.g(p.ctrl, lo, 1 / (2 * R_THIRD));
    s.g(hi, p.reset, 1 / R_PULL);
    s.g(p.dis, lo, this.drain(volts));
    if (this.high && volts > TIMER.headroom)
      this.out.stamp(s, p.out, hi, lo, [[hi, 1]], -TIMER.headroom, TIMER.rHigh);
    else this.out.stamp(s, p.out, hi, lo, [[lo, 1]], 0, TIMER.rLow);
  }

  protected currentsInside(x: Float64Array, put: (leg: string, amps: number) => void): void {
    const { hi, lo } = this;
    const p = this.pins;
    const v = (n: number) => this.v(x, n);
    const through = (from: string, to: string, amps: number) => {
      put(from, amps);
      put(to, -amps);
    };
    through('vcc', 'ctrl', (v(hi) - v(p.ctrl)) / R_THIRD);
    through('ctrl', 'gnd', (v(p.ctrl) - v(lo)) / (2 * R_THIRD));
    through('vcc', 'reset', (v(hi) - v(p.reset)) / R_PULL);
    through('dis', 'gnd', (v(p.dis) - v(lo)) * this.drain(this.supply(x)));
    this.flow(put, 'out', this.out.current(x));
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    if (super.accept(x, info)) return true;
    if (this.damage || info.h <= 0) return false;
    const p = this.pins;
    const v = (n: number) => this.v(x, n) - this.v(x, this.lo);
    const limit = v(p.ctrl);
    const up = v(p.trig) < limit / 2;
    const down = v(p.thr) > limit;
    const off = !this.awake(this.supply(x)) || v(p.reset) < V_RESET;
    const next = !off && (up || (this.high && !down));
    this.age += info.h;
    if (next === this.high) {
      const gap = this.high ? limit - v(p.thr) : v(p.trig) - limit / 2;
      this.closing = (this.gap - gap) / info.h;
      this.gap = gap;
      return false;
    }
    this.high = next;
    this.gap = this.closing = this.age = 0;
    return true;
  }

  /** Slow down on the way to the voltage that switches it, to be there on time. */
  override maxStep(): number {
    if (this.damage || this.closing <= 0 || this.gap <= 0) return Infinity;
    return this.gap / this.closing + Math.max(1e-9, PUNCTUAL * this.age);
  }

  protected override save(): number[] {
    return [this.high ? 1 : 0, this.gap, this.closing, this.age, ...super.save()];
  }

  protected override load(d: number[]): void {
    this.high = d[0] === 1;
    this.gap = d[1] ?? 0;
    this.closing = d[2] ?? 0;
    this.age = d[3] ?? 0;
    super.load(d.slice(4));
  }

  protected override readouts(): Readouts {
    return { high: this.high ? 1 : 0 };
  }
}

// ------------------------------------------------------------------ temperature sensor

/** A TMP36: the voltage at its middle leg tells the temperature. */
export class TempSensor extends Chip {
  private readonly out = output(1, TMP36.ilim, TMP36.ilim, 5);

  override setup(alloc: Alloc): void {
    super.setup(alloc);
    this.out.setup(alloc);
  }

  protected stampInside(s: Stamp): void {
    const { hi, lo } = this;
    const pin = this.at('out');
    if (this.damage) return this.out.open(s, pin, lo);
    const volts = TMP36.offset + TMP36.slope * numProp(this.props, 'celsius', 25);
    const supply = s.v(hi) - s.v(lo);
    if (supply < 0.1) this.out.stamp(s, pin, hi, lo, [[lo, 1]], 0);
    else if (supply - 0.1 < volts) this.out.stamp(s, pin, hi, lo, [[hi, 1]], -0.1);
    else this.out.stamp(s, pin, hi, lo, [[lo, 1]], volts);
  }

  protected currentsInside(x: Float64Array, put: (leg: string, amps: number) => void): void {
    this.flow(put, 'out', this.out.current(x));
  }

  protected override readouts(x: Float64Array): Readouts {
    return this.damage ? {} : { signal: this.v(x, this.at('out')) - this.v(x, this.lo) };
  }
}
