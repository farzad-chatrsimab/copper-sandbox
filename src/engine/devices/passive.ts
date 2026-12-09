/**
 * Resistive and reactive parts: resistors (and the things that are resistors at heart:
 * pots, light and temperature sensors, speakers), switches, fuses, light bulbs,
 * capacitors and inductors.
 */
import { FUSES } from '../parts/models';
import type { Props } from '../types';
import {
  Device,
  numProp,
  type Alloc,
  type DeviceContext,
  type Readouts,
  type Stamp,
  type StepInfo,
} from './device';
import { CapElement, IndElement } from './elements';

/** A closed switch contact: about 20 mΩ. */
export const R_CONTACT = 0.02;
/** An open switch or a broken part still leaks a little: 1 GΩ. */
export const G_OPEN = 1e-9;

// ------------------------------------------------------------------ resistors

/** Anything that behaves as a plain resistance between two legs. */
export class Resistor extends Device {
  r = 1;

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.r = this.resistance(ctx.props);
  }

  protected resistance(props: Props): number {
    if (this.type === 'speaker') return 8;
    return Math.max(1e-3, numProp(props, 'ohms', 220));
  }

  stamp(s: Stamp): void {
    s.g(this.nodes[0]!, this.nodes[1]!, 1 / this.r);
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const i = (this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!)) / this.r;
    out[o] = i;
    out[o + 1] = -i;
  }

  override heat(x: Float64Array): number {
    const v = this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!);
    return (v * v) / this.r;
  }

  override setProps(props: Props): boolean {
    this.props = props;
    this.r = this.resistance(props);
    return true;
  }

  override readouts(): Readouts {
    return { ohms: this.r };
  }
}

/** A light-dependent resistor (cadmium sulphide cell, like the GL5528). */
export class Ldr extends Resistor {
  protected override resistance(props: Props): number {
    const lux = Math.max(0.01, numProp(props, 'lux', 300));
    return Math.min(1e6, Math.max(80, 10_000 * (lux / 10) ** -0.7));
  }
}

/** An NTC thermistor, 10 kΩ at 25 °C, B = 3950 K. */
export class Ntc extends Resistor {
  protected override resistance(props: Props): number {
    const t = numProp(props, 'celsius', 25) + 273.15;
    return 10_000 * Math.exp(3950 * (1 / t - 1 / 298.15));
  }
}

/** A potentiometer: two resistors that always add up to the total, split by the wiper. */
export class Pot extends Device {
  private ra = 1;
  private rb = 1;

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.apply(ctx.props);
  }

  private apply(props: Props): void {
    const total = numProp(props, 'ohms', 10_000);
    const turn = Math.min(1, Math.max(0, numProp(props, 'turn', 0.5)));
    const f = props.taper === 'log' ? (100 ** turn - 1) / 99 : turn;
    this.ra = Math.max(0.5, total * f);
    this.rb = Math.max(0.5, total * (1 - f));
  }

  stamp(s: Stamp): void {
    const [a, w, b] = this.nodes as [number, number, number];
    s.g(a, w, 1 / this.ra);
    s.g(w, b, 1 / this.rb);
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const [a, w, b] = this.nodes as [number, number, number];
    const vw = this.v(x, w);
    const ia = (this.v(x, a) - vw) / this.ra;
    const ib = (this.v(x, b) - vw) / this.rb;
    out[o] = ia;
    out[o + 1] = -ia - ib;
    out[o + 2] = ib;
  }

  override heat(x: Float64Array): number {
    const [a, w, b] = this.nodes as [number, number, number];
    const va = this.v(x, a) - this.v(x, w);
    const vb = this.v(x, b) - this.v(x, w);
    return (va * va) / this.ra + (vb * vb) / this.rb;
  }

  override setProps(props: Props): boolean {
    this.props = props;
    this.apply(props);
    return true;
  }
}

// ------------------------------------------------------------------ switches

/** On/off toggle switch (2 legs) and slide switch (3 legs, common in the middle). */
export class Switch extends Device {
  stamp(s: Stamp): void {
    const n = this.nodes;
    if (this.type === 'slide') {
      const right = this.props.right === true;
      s.g(n[1]!, n[0]!, right ? G_OPEN : 1 / R_CONTACT);
      s.g(n[1]!, n[2]!, right ? 1 / R_CONTACT : G_OPEN);
    } else {
      s.g(n[0]!, n[1]!, this.props.on === true ? 1 / R_CONTACT : G_OPEN);
    }
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const n = this.nodes;
    if (this.type === 'slide') {
      const right = this.props.right === true;
      const vc = this.v(x, n[1]!);
      const ia = (this.v(x, n[0]!) - vc) * (right ? G_OPEN : 1 / R_CONTACT);
      const ib = (this.v(x, n[2]!) - vc) * (right ? 1 / R_CONTACT : G_OPEN);
      out[o] = ia;
      out[o + 1] = -ia - ib;
      out[o + 2] = ib;
    } else {
      const i = (this.v(x, n[0]!) - this.v(x, n[1]!)) * (this.props.on === true ? 1 / R_CONTACT : G_OPEN);
      out[o] = i;
      out[o + 1] = -i;
    }
  }

  override setProps(props: Props): boolean {
    this.props = props;
    return true;
  }
}

/** A tactile push button: legs a1–a2 and b1–b2 are joined inside; pressing joins a to b. */
export class Button extends Device {
  pressed = false;

  stamp(s: Stamp): void {
    s.g(this.nodes[0]!, this.nodes[1]!, this.pressed ? 1 / R_CONTACT : G_OPEN);
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const i =
      (this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!)) * (this.pressed ? 1 / R_CONTACT : G_OPEN);
    out[o] = i;
    out[o + 1] = -i;
    out[o + 2] = 0;
    out[o + 3] = 0;
  }

  override input(value: number): void {
    this.pressed = value > 0;
  }

  override setProps(props: Props): boolean {
    this.props = props;
    return true;
  }

  override save(): number[] {
    return [this.pressed ? 1 : 0];
  }

  override load(d: number[]): void {
    this.pressed = d[0] === 1;
  }

  override readouts(): Readouts {
    return { pressed: this.pressed ? 1 : 0 };
  }
}

/**
 * A fast-blow fuse. Its element heats with the square of the current: `heat` settles at
 * (I / rating)², and the element melts when it passes 2 (about 1.4 × the rating for good;
 * 2 × the rating blows it in about a third of a second, 10 × in a hundredth).
 */
export class Fuse extends Device {
  private r = 0.3;
  private rating = 0.5;
  private theta = 0;
  private blown = false;
  private static readonly TAU = 0.5;

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.apply(ctx.props);
  }

  private apply(props: Props): void {
    this.rating = numProp(props, 'amps', 0.5);
    this.r = FUSES.find((f) => f.amps === this.rating)?.ohms ?? 0.3;
    this.blown = props.blown === true;
  }

  private g(): number {
    return this.blown ? G_OPEN : 1 / this.r;
  }

  stamp(s: Stamp): void {
    s.g(this.nodes[0]!, this.nodes[1]!, this.g());
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const i = (this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!)) * this.g();
    out[o] = i;
    out[o + 1] = -i;
  }

  override heat(x: Float64Array): number {
    const v = this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!);
    return v * v * this.g();
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    if (this.blown || info.h <= 0) return false;
    const i = (this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!)) * this.g();
    const target = (i / this.rating) ** 2;
    this.theta = target + (this.theta - target) * Math.exp(-info.h / Fuse.TAU);
    if (this.theta <= 2) return false;
    this.blown = true;
    this.emit({ kind: 'sound', part: this.id, name: 'pop' });
    this.emit({
      kind: 'damage',
      part: this.id,
      props: { blown: true },
      diagnostic: {
        code: 'fuse-blown',
        severity: 'warning',
        title: `${this.label} blew`,
        detail: `${Math.abs(i).toFixed(2)} A flowed through a ${this.rating} A fuse until its wire melted. That's its job: it broke the circuit before anything else got hurt.`,
        fix: 'Find out why so much current flowed (a short circuit?), fix that, then replace the fuse.',
        parts: [this.id],
        time: info.t,
      },
    });
    return true;
  }

  override maxStep(): number {
    return this.blown ? Infinity : Fuse.TAU / 10;
  }

  override setProps(props: Props): boolean {
    this.props = props;
    const was = this.blown;
    this.apply(props);
    if (was && !this.blown) this.theta = 0;
    return true;
  }

  override save(): number[] {
    return [this.theta, this.blown ? 1 : 0];
  }

  override load(d: number[]): void {
    this.theta = d[0] ?? 0;
    this.blown = d[1] === 1 || this.props.blown === true;
  }

  override readouts(): Readouts {
    return { heat: this.theta / 2, blown: this.blown ? 1 : 0 };
  }
}

// ------------------------------------------------------------------ light bulb

const T_ROOM = 300;
const T_HOT = 2700;
/** The filament burns through when it runs much hotter than designed. */
const T_BURN = 3300;

/**
 * An incandescent bulb. The tungsten filament's resistance grows with temperature (about
 * T^1.2), so a cold bulb draws a big inrush current. Heat in = V²/R, heat out by radiation
 * (∝ T⁴), with a thermal time constant of about 50 ms when hot.
 */
export class Bulb extends Device {
  private rHot = 40;
  private pRated = 0.9;
  private k = 0;
  private cth = 0;
  temp = T_ROOM;
  private dead = false;

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.apply(ctx.props);
  }

  private apply(props: Props): void {
    const kind = String(props.kind ?? '6v');
    const ratings: Record<string, [number, number]> = {
      '2.5v': [2.5, 0.3],
      '6v': [6, 0.15],
      '12v': [12, 0.1],
    };
    const [v, i] = ratings[kind] ?? [6, 0.15];
    this.rHot = v / i;
    this.pRated = v * i;
    this.k = this.pRated / (T_HOT ** 4 - T_ROOM ** 4);
    this.cth = 0.05 * 4 * this.k * T_HOT ** 3;
    this.dead = typeof props.dead === 'string' && props.dead !== '';
  }

  private r(): number {
    return this.rHot * (this.temp / T_HOT) ** 1.2;
  }

  private g(): number {
    return this.dead ? G_OPEN : 1 / this.r();
  }

  stamp(s: Stamp): void {
    s.g(this.nodes[0]!, this.nodes[1]!, this.g());
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const i = (this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!)) * this.g();
    out[o] = i;
    out[o + 1] = -i;
  }

  override heat(x: Float64Array): number {
    const v = this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!);
    return v * v * this.g();
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    if (info.h <= 0) return false;
    const v = this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!);
    // Integrate the filament's heat balance in small slices with the voltage held.
    const slices = Math.max(1, Math.ceil(info.h / 2e-4));
    const dt = info.h / slices;
    for (let i = 0; i < slices; i++) {
      const pin = this.dead ? 0 : (v * v) / this.r();
      const pout = this.k * (this.temp ** 4 - T_ROOM ** 4);
      this.temp = Math.max(T_ROOM, this.temp + ((pin - pout) * dt) / this.cth);
    }
    if (!this.dead && this.temp > T_BURN) {
      this.dead = true;
      this.emit({ kind: 'sound', part: this.id, name: 'pop' });
      this.emit({
        kind: 'damage',
        part: this.id,
        props: { dead: 'burnt' },
        diagnostic: {
          code: 'bulb-burnt',
          severity: 'error',
          title: `${this.label} burned out`,
          detail: `${this.label} was fed ${Math.abs(v).toFixed(1)} V. Its filament ran far hotter than it was built for and snapped.`,
          fix: `Use a bulb rated for your supply voltage, or add a resistor in series to drop the extra volts.`,
          parts: [this.id],
          time: info.t,
        },
      });
      return true;
    }
    return false;
  }

  override maxStep(): number {
    return 2.5e-3;
  }

  override setProps(props: Props): boolean {
    this.props = props;
    this.apply(props);
    return true;
  }

  override save(): number[] {
    return [this.temp, this.dead ? 1 : 0];
  }

  override load(d: number[]): void {
    this.temp = d[0] ?? T_ROOM;
    this.dead = d[1] === 1 || (typeof this.props.dead === 'string' && this.props.dead !== '');
  }

  override readouts(): Readouts {
    // Visible glow starts around 900 K (dull red) and is full at the rated temperature.
    const glow = Math.max(0, (this.temp - 900) / (T_HOT - 900));
    return { kelvin: this.temp, glow, ohms: this.r() };
  }
}

// ------------------------------------------------------------------ capacitors

export class Capacitor extends Device {
  readonly cap: CapElement;
  private sv = -1;

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.cap = new CapElement(numProp(ctx.props, 'farads', 1e-7));
  }

  override setup(alloc: Alloc): void {
    this.sv = alloc.state('v');
  }

  override begin(info: StepInfo): void {
    this.cap.begin(info);
  }

  stamp(s: Stamp): void {
    this.cap.stamp(s, this.nodes[0]!, this.nodes[1]!);
  }

  private vab(x: Float64Array): number {
    return this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!);
  }

  override readStates(x: Float64Array, out: Float64Array): void {
    out[this.sv] = this.vab(x);
  }

  override accept(x: Float64Array): boolean {
    this.cap.accept(this.vab(x));
    return false;
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const i = this.cap.current(this.vab(x));
    out[o] = i;
    out[o + 1] = -i;
  }

  override setProps(props: Props): boolean {
    this.props = props;
    // The charge stays where it was: a smaller capacitor with the same charge has more volts,
    // but swapping a part on a breadboard is easier to think about with the voltage kept.
    this.cap.c = numProp(props, 'farads', this.cap.c);
    return true;
  }

  override save(): number[] {
    return [this.cap.v, this.cap.i];
  }

  override load(d: number[]): void {
    this.cap.v = d[0] ?? 0;
    this.cap.i = d[1] ?? 0;
  }

  override readouts(): Readouts {
    return { volts: this.cap.v, joules: 0.5 * this.cap.c * this.cap.v * this.cap.v };
  }
}

// ------------------------------------------------------------------ inductors

/** Winding resistance of a small axial inductor, roughly. */
export function inductorDcr(l: number): number {
  return 0.05 + 20 * Math.sqrt(l);
}

/** Every coil has a little capacitance between its turns (and some loss): it limits the
 * voltage spike when its current is cut off suddenly. */
const C_PARASITIC = 20e-12;
const R_PARASITIC = 100e3;

export class Inductor extends Device {
  readonly coil: IndElement;
  private readonly cp = new CapElement(C_PARASITIC);
  private si = -1;
  private sv = -1;

  constructor(ctx: DeviceContext) {
    super(ctx);
    const l = numProp(ctx.props, 'henries', 1e-3);
    this.coil = new IndElement(l, inductorDcr(l));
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

  stamp(s: Stamp): void {
    const [a, b] = this.nodes as [number, number];
    this.coil.stamp(s, a, b);
    this.cp.stamp(s, a, b);
    s.g(a, b, 1 / R_PARASITIC);
  }

  private vab(x: Float64Array): number {
    return this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!);
  }

  override readStates(x: Float64Array, out: Float64Array): void {
    out[this.si] = x[this.coil.k]!;
    out[this.sv] = this.vab(x);
  }

  override accept(x: Float64Array): boolean {
    const v = this.vab(x);
    this.coil.accept(x, v);
    this.cp.accept(v);
    return false;
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const v = this.vab(x);
    const i = x[this.coil.k]! + this.cp.current(v) + v / R_PARASITIC;
    out[o] = i;
    out[o + 1] = -i;
  }

  override heat(x: Float64Array): number {
    const i = x[this.coil.k]!;
    return i * i * this.coil.r;
  }

  override setProps(props: Props): boolean {
    this.props = props;
    const l = numProp(props, 'henries', this.coil.l);
    this.coil.l = l;
    this.coil.r = inductorDcr(l);
    return true;
  }

  override save(): number[] {
    return [this.coil.i, this.coil.v, this.cp.v, this.cp.i];
  }

  override load(d: number[]): void {
    this.coil.i = d[0] ?? 0;
    this.coil.v = d[1] ?? 0;
    this.cp.v = d[2] ?? 0;
    this.cp.i = d[3] ?? 0;
  }

  override readouts(x: Float64Array): Readouts {
    const i = x[this.coil.k] ?? 0;
    return { amps: i, joules: 0.5 * this.coil.l * i * i };
  }
}
