/**
 * Things that move: a DC motor (electrical and mechanical at once), a relay (a coil, a spring
 * and a switch) and a speaker (a coil that shakes a cone).
 */
import { MOTOR, RELAYS, type RelayModel } from '../parts/models';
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
import { CapElement, IndElement, SAVED } from './elements';
import { G_OPEN, R_CONTACT, Resistor } from './passive';
import { Blinks, Cycle } from './wear';

/**
 * A permanent-magnet DC motor. Electrically: winding resistance in series with a
 * back-EMF of K·ω. Mechanically: torque K·i spins up the rotor against friction and
 * whatever load you put on the shaft. The speed is solved together with the circuit each
 * step (implicitly), so stiff starts and stalls stay stable.
 */
export class Motor extends Device {
  override nonlinear = true;
  private k = -1;
  omega = 0;
  angle = 0;
  private alpha = 0;
  private beta = 0;
  private req: number = MOTOR.r;
  private eeq = 0;

  override setup(alloc: Alloc): void {
    this.k = alloc.branch();
  }

  /** The most the load on the shaft can hold back (N·m). */
  private brake(): number {
    const stall = (MOTOR.k * MOTOR.volts) / MOTOR.r;
    return Math.min(1, Math.max(0, numProp(this.props, 'load', 0))) * stall;
  }

  override begin(info: StepInfo): void {
    const { k, j, b } = MOTOR;
    const d = 1 + (info.h * b) / j;
    this.alpha = info.dc ? 0 : (this.omega - (info.h * this.brake() * Math.tanh(this.omega)) / j) / d;
    this.beta = (info.h * k) / j / d;
    this.drive();
  }

  /**
   * The speed is alpha + beta·i, and the motor pushes back against the current accordingly.
   * (Unless its windings are burnt: no current, no torque, and the rotor coasts to a stop.)
   */
  private drive(): void {
    if (this.damage) this.beta = 0;
    this.req = this.damage ? 1 / G_OPEN : MOTOR.r + MOTOR.k * this.beta;
    this.eeq = this.damage ? 0 : MOTOR.k * this.alpha;
  }

  /**
   * Steady state around a guess at the current: the speed at which friction and the load take
   * up all of the torque, b·ω + load·tanh(ω) = K·i. A load only ever holds the shaft back, so
   * with too little current for it the motor stands (as good as) still.
   */
  private settle(i: number): void {
    const { k, b } = MOTOR;
    const brake = this.brake();
    const torque = Math.abs(k * i);
    let w = Math.max(0, (torque - brake) / b);
    let slope = b + brake;
    // Newton's method: the curve bends down, so from below this never overshoots.
    for (let n = 0, more = 1; n < 60 && more > 1e-9 * (1 + w); n++) {
      const t = Math.tanh(w);
      slope = b + brake * (1 - t * t);
      more = (torque - b * w - brake * t) / slope;
      w += more;
    }
    this.beta = k / slope;
    this.alpha = Math.sign(i) * w - this.beta * i;
    this.drive();
  }

  stamp(s: Stamp): void {
    if (s.info.dc && !this.damage) this.settle(s.x[this.k]!);
    s.branch(this.k, this.nodes[0]!, this.nodes[1]!, this.req, this.eeq);
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    this.omega = this.alpha + this.beta * x[this.k]!;
    if (info.h > 0) this.angle = (this.angle + this.omega * info.h) % (2 * Math.PI);
    return this.warm(x, info);
  }

  protected override facts(x: Float64Array): Facts {
    return { ...super.facts(x), load: numProp(this.props, 'load', 0), rated: MOTOR.volts };
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    out[o] = x[this.k]!;
    out[o + 1] = -x[this.k]!;
  }

  override heat(x: Float64Array): number {
    const i = x[this.k]!;
    return i * i * MOTOR.r;
  }

  override maxStep(): number {
    return 2e-3;
  }

  protected override apply(): boolean {
    return true;
  }

  protected override renew(): void {
    this.load([]);
  }

  protected override save(): number[] {
    return [this.omega, this.angle];
  }

  protected override load(d: number[]): void {
    this.omega = d[0] ?? 0;
    this.angle = d[1] ?? 0;
  }

  protected override readouts(x: Float64Array): Readouts {
    return { rpm: (this.omega * 60) / (2 * Math.PI), angle: this.angle, amps: x[this.k] ?? 0 };
  }
}

/** Relays pull in at 75 % of their rated coil current and let go below 15 %. */
const PULL_IN = 0.75;
const DROP_OUT = 0.15;
const OPERATE_TIME = 5e-3;
const RELEASE_TIME = 3e-3;
const C_COIL = 20e-12;
const R_COIL_LOSS = 100e3;

/**
 * A small signal relay: a coil (inductance and resistance), an armature that takes a few
 * milliseconds to move, and a changeover contact: common connects to normally-closed at
 * rest and to normally-open when the coil is energised.
 */
export class Relay extends Device {
  private readonly coil: IndElement;
  private readonly cp = new CapElement(C_COIL);
  private model: RelayModel;
  energized = false;
  /** Climbs past 1 when the coil has had some current for a while but not enough to pull in. */
  private readonly weak = this.gauge(0.2, 0.05);
  private readonly blinks = new Blinks(0.5, 0.5);
  private timer = 0;
  private si = -1;
  private sv = -1;

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.model = RELAYS[String(ctx.props.volts)] ?? RELAYS['5v']!;
    this.coil = new IndElement(this.model.henries, this.model.ohms);
  }

  override setup(alloc: Alloc): void {
    this.coil.k = alloc.branch();
    this.si = alloc.state('i');
    this.sv = alloc.state('v');
  }

  override begin(info: StepInfo): void {
    this.coil.begin(info);
    this.cp.begin(info);
  }

  /** Legs: c1, com, nc, c2, no. */
  stamp(s: Stamp): void {
    const [c1, com, nc, c2, no] = this.nodes as [number, number, number, number, number];
    this.cp.stamp(s, c1, c2);
    if (this.damage) {
      s.branch(this.coil.k, c1, c2, 1 / G_OPEN, 0);
    } else {
      this.coil.stamp(s, c1, c2);
      s.g(c1, c2, 1 / R_COIL_LOSS);
    }
    s.g(com, nc, this.energized ? G_OPEN : 1 / R_CONTACT);
    s.g(com, no, this.energized ? 1 / R_CONTACT : G_OPEN);
  }

  private vcoil(x: Float64Array): number {
    return this.v(x, this.nodes[0]!) - this.v(x, this.nodes[3]!);
  }

  override readStates(x: Float64Array, out: Float64Array): void {
    out[this.si] = x[this.coil.k]!;
    out[this.sv] = this.vcoil(x);
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    const v = this.vcoil(x);
    this.coil.accept(x, v);
    this.cp.accept(v);
    if (info.h <= 0) return false;
    if (this.warm(x, info)) return true;
    const rated = this.model.volts / this.model.ohms;
    const i = Math.abs(x[this.coil.k]!);
    const wants = this.energized ? i > DROP_OUT * rated : i >= PULL_IN * rated;
    this.weak.step(!this.energized && i > DROP_OUT * rated ? 2 : 0, info.h);
    this.blinks.step(this.energized ? 1 : 0, info.h);
    if (wants === this.energized) {
      this.timer = 0;
      return false;
    }
    this.timer += info.h;
    if (this.timer < (this.energized ? RELEASE_TIME : OPERATE_TIME)) return false;
    this.energized = wants;
    this.timer = 0;
    this.sound('relay');
    return true;
  }

  /** The coil: volts across it, amps through it, and the voltage it is made for. */
  protected override facts(x: Float64Array): Facts {
    return {
      volts: Math.abs(this.vcoil(x)),
      amps: Math.abs(x[this.coil.k]!),
      watts: this.heat(x),
      rated: this.model.volts,
    };
  }

  override strains(x: Float64Array): Strain[] {
    if (this.damage) return [];
    return [
      ...super.strains(x),
      { code: 'relay-weak', ratio: this.weak.value, now: !this.energized, facts: this.facts(x) },
    ];
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const [, com, nc, , no] = this.nodes as [number, number, number, number, number];
    const v = this.vcoil(x);
    const icoil = x[this.coil.k]! + this.cp.current(v) + (this.damage ? 0 : v / R_COIL_LOSS);
    const vcom = this.v(x, com);
    const inc = (vcom - this.v(x, nc)) * (this.energized ? G_OPEN : 1 / R_CONTACT);
    const ino = (vcom - this.v(x, no)) * (this.energized ? 1 / R_CONTACT : G_OPEN);
    out[o] = icoil;
    out[o + 1] = inc + ino;
    out[o + 2] = -inc;
    out[o + 3] = -icoil;
    out[o + 4] = -ino;
  }

  override heat(x: Float64Array): number {
    const i = x[this.coil.k]!;
    return i * i * this.model.ohms;
  }

  override maxStep(): number {
    return this.timer > 0 ? 1e-3 : Infinity;
  }

  protected override apply(props: Props): boolean {
    this.model = RELAYS[String(props.volts)] ?? RELAYS['5v']!;
    this.coil.l = this.model.henries;
    this.coil.r = this.model.ohms;
    return true;
  }

  protected override renew(): void {
    this.load([]);
  }

  protected override save(): number[] {
    return [
      this.energized ? 1 : 0,
      this.timer,
      ...this.coil.save(),
      ...this.cp.save(),
      ...this.blinks.save(),
    ];
  }

  protected override load(d: number[]): void {
    this.energized = d[0] === 1;
    this.timer = d[1] ?? 0;
    this.coil.load(d.slice(2, 2 + SAVED));
    this.cp.load(d.slice(2 + SAVED, 2 + 2 * SAVED));
    this.blinks.load(d.slice(2 + 2 * SAVED));
  }

  protected override readouts(x: Float64Array): Readouts {
    return { energized: this.energized ? 1 : 0, amps: x[this.coil.k] ?? 0, blinks: this.blinks.hz };
  }
}

/** The most a small speaker is made for (W): as loud as it gets. */
const LOUD = 0.5;

/**
 * A speaker: to the circuit it is just its 8 Ω coil. It listens to itself, so that the bench
 * can sound the same note.
 */
export class Speaker extends Resistor {
  private readonly cone = new Cycle();

  override accept(x: Float64Array, info: StepInfo): boolean {
    if (info.h > 0) this.cone.step(this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!), info.h);
    return super.accept(x, info);
  }

  protected override save(): number[] {
    return this.cone.save();
  }

  protected override load(d: number[]): void {
    if (d.length) this.cone.load(d);
  }

  /**
   * The note it plays, how loud (1 = as loud as it gets), and how square its wave is (1: quite;
   * a sine is 0.71, a triangle 0.58). A steady voltage makes no sound.
   */
  protected override readouts(): Readouts {
    const s = this.damage ? null : this.cone.signal();
    if (!s?.hz) return { ...super.readouts(), hz: 0, loud: 0, square: 0 };
    const moving = Math.sqrt(Math.max(0, s.rms ** 2 - s.mean ** 2));
    return {
      ...super.readouts(),
      hz: s.hz,
      loud: Math.min(1, moving / Math.sqrt(this.r * LOUD)),
      square: (2 * moving) / (s.hi - s.lo),
    };
  }
}
