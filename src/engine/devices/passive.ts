/**
 * Resistive and reactive parts: resistors (and the things that are resistors at heart:
 * pots, light and temperature sensors, speakers), switches, fuses, light bulbs,
 * capacitors and inductors.
 */
import { BULBS, FUSES } from '../parts/models';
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

/** A closed switch contact: about 20 mΩ. */
export const R_CONTACT = 0.02;
/** The thin contacts of a reed switch: about 100 mΩ. */
const R_REED = 0.1;
/** An open switch or a burnt-out part still leaks a little: 1 GΩ. */
export const G_OPEN = 1e-9;
/** A part that melted into a short: about half an ohm. */
export const R_MELTED = 0.5;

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

  private g(): number {
    return this.damage ? G_OPEN : 1 / this.r;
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

  protected override apply(props: Props): boolean {
    this.r = this.resistance(props);
    return true;
  }

  protected override readouts(): Readouts {
    return { ohms: this.damage ? Infinity : this.r };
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

/** However short, a stretch of a pot's track can shed at least this share of its rating. */
const POT_MIN_SHARE = 0.2;

/** A potentiometer: two resistors that always add up to the total, split by the wiper. */
export class Pot extends Device {
  private ra = 1;
  private rb = 1;

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.apply(ctx.props);
  }

  protected override apply(props: Props): boolean {
    const total = numProp(props, 'ohms', 10_000);
    const turn = Math.min(1, Math.max(0, numProp(props, 'turn', 0.5)));
    const f = props.taper === 'log' ? (100 ** turn - 1) / 99 : turn;
    this.ra = Math.max(0.5, total * f);
    this.rb = Math.max(0.5, total * (1 - f));
    return true;
  }

  /** Conductances from the wiper to end A and to end B. */
  private g(): [number, number] {
    return this.damage ? [G_OPEN, G_OPEN] : [1 / this.ra, 1 / this.rb];
  }

  /** Voltages from ends A and B to the wiper. */
  private volts(x: Float64Array): [number, number] {
    const [a, w, b] = this.nodes as [number, number, number];
    const vw = this.v(x, w);
    return [this.v(x, a) - vw, this.v(x, b) - vw];
  }

  stamp(s: Stamp): void {
    const [a, w, b] = this.nodes as [number, number, number];
    const [ga, gb] = this.g();
    s.g(a, w, ga);
    s.g(w, b, gb);
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const [va, vb] = this.volts(x);
    const [ga, gb] = this.g();
    out[o] = va * ga;
    out[o + 1] = -va * ga - vb * gb;
    out[o + 2] = vb * gb;
  }

  override heat(x: Float64Array): number {
    const [va, vb] = this.volts(x);
    const [ga, gb] = this.g();
    return va * va * ga + vb * vb * gb;
  }

  /** The share of the track between each end and the wiper that has to shed its heat. */
  private shares(): [number, number] {
    const total = this.ra + this.rb;
    return [Math.max(POT_MIN_SHARE, this.ra / total), Math.max(POT_MIN_SHARE, this.rb / total)];
  }

  /** The hottest stretch decides: turned down low, all the heat is made in a tiny bit of track. */
  protected override cooking(x: Float64Array): number {
    const [va, vb] = this.volts(x);
    const [ga, gb] = this.g();
    const [sa, sb] = this.shares();
    return Math.max((va * va * ga) / sa, (vb * vb * gb) / sb);
  }

  protected override facts(x: Float64Array): Facts {
    const [va, vb] = this.volts(x);
    const [ga, gb] = this.g();
    const [sa, sb] = this.shares();
    const pa = va * va * ga;
    const pb = vb * vb * gb;
    const first = pa / sa >= pb / sb;
    return {
      volts: Math.abs(first ? va : vb),
      amps: Math.abs(first ? va * ga : vb * gb),
      watts: first ? pa : pb,
      share: first ? sa : sb,
      ohms: first ? this.ra : this.rb,
    };
  }

  override strains(x: Float64Array): Strain[] {
    // The average heat is per whole track here, so say what the busy stretch is doing instead.
    return super.strains(x).map((s) => ({ ...s, facts: { ...s.facts, watts: this.facts(x).watts! } }));
  }
}

// ------------------------------------------------------------------ switches

/**
 * On/off toggle switch (2 legs), slide switch (3 legs, common in the middle), and switches that
 * something else works: a tilt switch (a ball that rolls off its contacts) and a reed switch
 * (two springy strips that a magnet pulls together).
 */
export class Switch extends Device {
  private closed(): boolean {
    switch (this.type) {
      case 'tilt':
        return this.props.tilted !== true;
      case 'reed':
        return this.props.magnet === true || this.damage === 'short';
      default:
        return this.props.on === true;
    }
  }

  /** Conductance of a two-legged one. */
  private g(): number {
    return this.closed() ? 1 / (this.type === 'reed' ? R_REED : R_CONTACT) : G_OPEN;
  }

  override heat(x: Float64Array): number {
    if (this.type !== 'reed') return 0;
    return (this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!)) ** 2 * this.g();
  }

  protected override overheated(x: Float64Array, t: number): void {
    this.fail('short', 'reed-welded', this.facts(x), t, 'zap');
  }

  stamp(s: Stamp): void {
    const n = this.nodes;
    if (this.type === 'slide') {
      const right = this.props.right === true;
      s.g(n[1]!, n[0]!, right ? G_OPEN : 1 / R_CONTACT);
      s.g(n[1]!, n[2]!, right ? 1 / R_CONTACT : G_OPEN);
    } else {
      s.g(n[0]!, n[1]!, this.g());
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
      const i = (this.v(x, n[0]!) - this.v(x, n[1]!)) * this.g();
      out[o] = i;
      out[o + 1] = -i;
    }
  }

  protected override apply(): boolean {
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

  protected override apply(): boolean {
    return true;
  }

  protected override save(): number[] {
    return [this.pressed ? 1 : 0];
  }

  protected override load(d: number[]): void {
    this.pressed = d[0] === 1;
  }

  protected override readouts(): Readouts {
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
  private static readonly TAU = 0.5;

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.apply(ctx.props);
  }

  protected override apply(props: Props): boolean {
    this.rating = numProp(props, 'amps', 0.5);
    this.r = (FUSES.findLast((f) => f.amps <= this.rating) ?? FUSES[0]!).ohms;
    return true;
  }

  private g(): number {
    return this.damage ? G_OPEN : 1 / this.r;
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
    if (this.damage || info.h <= 0) return false;
    const i = (this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!)) * this.g();
    const target = (i / this.rating) ** 2;
    this.theta = target + (this.theta - target) * Math.exp(-info.h / Fuse.TAU);
    if (this.theta <= 2) return false;
    this.fail('burnt', 'fuse-blown', this.facts(x), info.t);
    return true;
  }

  override maxStep(): number {
    return this.damage ? Infinity : Fuse.TAU / 10;
  }

  protected override renew(): void {
    this.theta = 0;
  }

  protected override save(): number[] {
    return [this.theta];
  }

  protected override load(d: number[]): void {
    this.theta = d[0] ?? 0;
  }

  protected override readouts(): Readouts {
    return { heat: this.theta / 2, blown: this.damage ? 1 : 0 };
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
  private rated = 6;
  private k = 0;
  private cth = 0;
  temp = T_ROOM;

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.apply(ctx.props);
  }

  protected override apply(props: Props): boolean {
    const { volts, amps } = BULBS[String(props.kind)] ?? BULBS['6v']!;
    this.rated = volts;
    this.rHot = volts / amps;
    this.pRated = volts * amps;
    this.k = this.pRated / (T_HOT ** 4 - T_ROOM ** 4);
    this.cth = 0.05 * 4 * this.k * T_HOT ** 3;
    return true;
  }

  /** Assume it has been burning normally for a while (to work out what would happen if…). */
  preheat(): void {
    if (!this.damage) this.temp = T_HOT;
  }

  private r(): number {
    return this.rHot * (this.temp / T_HOT) ** 1.2;
  }

  private g(): number {
    return this.damage ? G_OPEN : 1 / this.r();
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
      const pin = this.damage ? 0 : (v * v) / this.r();
      const pout = this.k * (this.temp ** 4 - T_ROOM ** 4);
      this.temp = Math.max(T_ROOM, this.temp + ((pin - pout) * dt) / this.cth);
    }
    if (this.damage || this.temp <= T_BURN) return false;
    this.fail('burnt', 'bulb-burnt', this.facts(x), info.t);
    return true;
  }

  override maxStep(): number {
    return 2.5e-3;
  }

  protected override facts(x: Float64Array): Facts {
    return { ...super.facts(x), rated: this.rated };
  }

  /** Too hot, for a filament, is too many volts. */
  override heatLoad(x: Float64Array): number {
    return this.facts(x).volts! / this.rated;
  }

  override strains(x: Float64Array): Strain[] {
    if (this.damage) return [];
    // With heat going out as T⁴ and resistance rising as T^1.2, the filament's temperature
    // goes as V^0.385: this turns it back into a voltage. Past about 1.2 times its rated
    // voltage a bulb is very bright and doesn't last. (A 2.5 V bulb on two AA cells is fine.)
    const ratio = (this.temp / T_HOT) ** 2.6 / 1.2;
    return [{ code: 'bulb-overdriven', ratio, now: true, facts: this.facts(x) }];
  }

  protected override renew(): void {
    this.temp = T_ROOM;
  }

  protected override save(): number[] {
    return [this.temp];
  }

  protected override load(d: number[]): void {
    this.temp = d[0] ?? T_ROOM;
  }

  protected override readouts(): Readouts {
    // Visible glow starts around 900 K (dull red) and is full at the rated temperature.
    const glow = this.damage ? 0 : Math.max(0, (this.temp - 900) / (T_HOT - 900));
    return { kelvin: this.temp, glow, ohms: this.damage ? Infinity : this.r() };
  }
}

// ------------------------------------------------------------------ capacitors

/** Makers test ceramic capacitors at 2.5 times their rating or so; well past that they spark through. */
const PUNCTURE = 3;
/** The oxide on an electrolytic's foils holds about a volt the wrong way round… */
const V_REVERSE = 1;
/** …and some 25 % more than its rating the right way (surge ratings are 10 to 15 % over). */
const OVER = 1.25;
/** How gently it starts to leak (V). */
const KNEE = 0.5;
/** Resistance in series with every capacitor: its legs, foils and plates (Ω)… */
const R_PLATES = 0.05;
/** …and the liquid inside an electrolytic of 100 µF, going by a typical ESR meter's table (Ω). */
const R_LIQUID = 0.7;

/** Zero up to 0, then a smooth bend into a straight line. Returns [value, slope]. */
function ramp(v: number): [number, number] {
  if (v <= 0) return [0, 0];
  if (v < KNEE) return [(v * v) / (2 * KNEE), v / KNEE];
  return [v - KNEE / 2, 1];
}

/**
 * A capacitor. An electrolytic is one with a grudge: its insulator is a layer of oxide grown
 * by the plus voltage, so connected backwards (or with far too many volts) it breaks down and
 * lets current through. That boils the electrolyte, and the vent on top goes.
 */
export class Capacitor extends Device {
  readonly cap: CapElement;
  private readonly wet: boolean;
  private rated = 16;
  /** Resistance once the oxide gives way: backwards, and over its voltage (Ω). */
  private rReverse = 20;
  private rOver = 2;
  private sv = -1;
  private readonly backwards = this.gauge(0.1, 0.5);
  private readonly over = this.gauge(0.1, 0.5);

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.cap = new CapElement(numProp(ctx.props, 'farads', 1e-7));
    this.wet = ctx.type === 'electrolytic';
    this.nonlinear = this.wet;
    this.apply(ctx.props);
  }

  protected override apply(props: Props): boolean {
    // The charge stays where it was: a smaller capacitor with the same charge has more volts,
    // but swapping a part on a breadboard is easier to think about with the voltage kept.
    this.cap.c = numProp(props, 'farads', this.cap.c);
    this.rated = numProp(props, 'volts', this.wet ? 16 : 50);
    // More capacitance is more foil, so more current gets through.
    const size = Math.min(50, Math.max(0.25, Math.sqrt(100e-6 / this.cap.c)));
    this.rReverse = 20 * size;
    this.rOver = 2 * size;
    this.cap.r = this.wet ? R_LIQUID * size : R_PLATES;
    return true;
  }

  override setup(alloc: Alloc): void {
    this.sv = alloc.state('v');
  }

  override begin(info: StepInfo): void {
    this.cap.begin(info);
  }

  /** What the broken-down oxide lets through at a voltage, and its slope. */
  private leak(v: number): [number, number] {
    if (!this.wet) return [0, 0];
    const [r, dr] = ramp(-v - V_REVERSE);
    const [o, d] = ramp(v - OVER * this.rated);
    return [o / this.rOver - r / this.rReverse, d / this.rOver + dr / this.rReverse];
  }

  /** What a broken one does: a punctured ceramic is a short, a burst electrolytic is open. */
  private wreck(): number {
    return this.damage === 'short' ? 1 / R_MELTED : G_OPEN;
  }

  stamp(s: Stamp): void {
    const [a, b] = this.nodes as [number, number];
    if (this.damage) {
      s.g(a, b, this.wreck());
      return;
    }
    this.cap.stamp(s, a, b);
    if (!this.wet) return;
    const v = s.v(a) - s.v(b);
    const [i, g] = this.leak(v);
    if (g === 0) return;
    s.g(a, b, g);
    s.i(a, b, i - g * v);
  }

  private vab(x: Float64Array): number {
    return this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!);
  }

  override readStates(x: Float64Array, out: Float64Array): void {
    out[this.sv] = this.damage ? 0 : this.cap.inner(this.vab(x));
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    const v = this.vab(x);
    if (this.damage) {
      this.cap.load([]);
      return this.warm(x, info);
    }
    this.cap.accept(v);
    if (info.h <= 0) return false;
    if (!this.wet) {
      if (Math.abs(v) <= PUNCTURE * this.rated) return false;
      this.fail('short', 'cap-punctured', { ...this.facts(x), rated: this.rated }, info.t, 'zap');
      return true;
    }
    this.backwards.step(-v / (V_REVERSE / 2), info.h);
    this.over.step(v / this.rated, info.h);
    return this.warm(x, info);
  }

  protected override overheated(x: Float64Array, t: number): void {
    const v = this.vab(x);
    this.fail('popped', v < 0 ? 'cap-backwards-popped' : 'cap-over-popped', this.facts(x), t);
  }

  protected override facts(x: Float64Array): Facts {
    return { ...super.facts(x), rated: this.rated, wrong: this.vab(x) < 0 ? 1 : 0 };
  }

  override strains(x: Float64Array): Strain[] {
    if (this.damage) return [];
    const facts = this.facts(x);
    const v = this.vab(x);
    if (!this.wet) return [{ code: 'cap-over', ratio: Math.abs(v) / this.rated / 1.05, now: true, facts }];
    return [
      { code: 'cap-backwards', ratio: this.backwards.value, now: v < -V_REVERSE / 2, facts },
      { code: 'cap-over', ratio: this.over.value, now: v > this.rated, facts },
    ];
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const v = this.vab(x);
    const i = this.damage ? v * this.wreck() : this.cap.current(v) + this.leak(v)[0];
    out[o] = i;
    out[o + 1] = -i;
  }

  override heat(x: Float64Array): number {
    const v = this.vab(x);
    return this.damage ? v * v * this.wreck() : v * this.leak(v)[0] + this.cap.r * this.cap.current(v) ** 2;
  }

  /** Charging and emptying it warms it a little; what cooks it is current through broken-down oxide. */
  protected override cooking(x: Float64Array): number {
    const v = this.vab(x);
    return this.damage ? this.heat(x) : v * this.leak(v)[0];
  }

  protected override renew(): void {
    this.cap.load([]);
  }

  protected override save(): number[] {
    return this.cap.save();
  }

  protected override load(d: number[]): void {
    this.cap.load(d);
  }

  protected override readouts(): Readouts {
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
    this.cp.stamp(s, a, b);
    if (this.damage) {
      // Burnt through: what is left of the winding hardly conducts.
      s.branch(this.coil.k, a, b, 1 / G_OPEN, 0);
      return;
    }
    this.coil.stamp(s, a, b);
    s.g(a, b, 1 / R_PARASITIC);
  }

  private vab(x: Float64Array): number {
    return this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!);
  }

  override readStates(x: Float64Array, out: Float64Array): void {
    out[this.si] = x[this.coil.k]!;
    out[this.sv] = this.vab(x);
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    const v = this.vab(x);
    this.coil.accept(x, v);
    this.cp.accept(v);
    return this.warm(x, info);
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const v = this.vab(x);
    const i = x[this.coil.k]! + this.cp.current(v) + (this.damage ? 0 : v / R_PARASITIC);
    out[o] = i;
    out[o + 1] = -i;
  }

  override heat(x: Float64Array): number {
    const i = x[this.coil.k]!;
    return i * i * this.coil.r;
  }

  protected override apply(props: Props): boolean {
    const l = numProp(props, 'henries', this.coil.l);
    this.coil.l = l;
    this.coil.r = inductorDcr(l);
    return true;
  }

  protected override renew(): void {
    this.load([]);
  }

  protected override save(): number[] {
    return [...this.coil.save(), ...this.cp.save()];
  }

  protected override load(d: number[]): void {
    this.coil.load(d.slice(0, SAVED));
    this.cp.load(d.slice(SAVED));
  }

  protected override readouts(x: Float64Array): Readouts {
    const i = x[this.coil.k] ?? 0;
    return { amps: i, joules: 0.5 * this.coil.l * i * i };
  }
}
