/**
 * Semiconductors: diodes (and their relatives: Zeners, LEDs, the active buzzer's driver),
 * bipolar transistors (Ebers-Moll) and MOSFETs (square law with a smooth turn-on).
 */
import {
  BJTS,
  DIODES,
  LED_MAX_CURRENT,
  LEDS,
  MOSFETS,
  VT,
  ledDiode,
  zenerModel,
  type DiodeModel,
} from '../parts/models';
import type { Props } from '../types';
import {
  Device,
  expLim,
  fetlim,
  limvds,
  numProp,
  pnjlim,
  type Alloc,
  type DeviceContext,
  type Facts,
  type Readouts,
  type Stamp,
  type StepInfo,
  type Strain,
} from './device';
import { CapElement, Junction, SAVED, SeriesDiode } from './elements';
import { G_OPEN, R_MELTED } from './passive';
import { Blinks, type Gauge } from './wear';

/** The electrical model of a two-leg junction part. */
export function diodeModelFor(type: string, props: Props): DiodeModel {
  switch (type) {
    case 'zener':
      return zenerModel(numProp(props, 'volts', 5.1));
    case 'led':
      return ledDiode(LEDS[String(props.color)] ?? LEDS.red!);
    case 'buzzer':
      // An active buzzer: an oscillator and a piezo disc behind a protection diode. About
      // 30 mA at 5 V, silent below about 2 V and when connected backwards.
      return {
        name: 'buzzer',
        is: 1e-12,
        n: 2,
        rs: 140,
        bv: 30,
        ibv: 1e-3,
        nbv: 1,
        imax: 0.06,
        pmax: 0.6,
        tjmax: 85,
      };
    default:
      return DIODES[String(props.model)] ?? DIODES['1N4148']!;
  }
}

/** Backwards by more than this (V), an LED or a buzzer that never worked is in the wrong way round. */
export const BACKWARDS = 2.5;
/**
 * Carrying current the right way for this long (s) proves that a part isn't in backwards. The
 * wobble as the power comes on is over sooner, and proves nothing.
 */
export const PROOF = 1e-5;

/** A diode with series resistance: anode → Rs → junction → cathode. */
export class Diode extends Device {
  override nonlinear = true;
  model: DiodeModel;
  private readonly j: Junction;
  private m = -1;
  /** Forward current as a fraction of the most an LED is made for. */
  private readonly bright = this.gauge(0.05, 2);
  private readonly backwards = this.gauge(0.3, 0.1);
  /** How often an LED lights up (its current in A). */
  private readonly blinks = new Blinks(5e-4, 1e-4);
  /** How long it has conducted since it was wired up like this (s), see {@link PROOF}. */
  private worked = 0;

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.model = diodeModelFor(ctx.type, ctx.props);
    this.j = new Junction(this.model);
  }

  override setup(alloc: Alloc): void {
    this.m = alloc.node();
  }

  /** Conductances of a broken one: anode to the middle, and the middle to the cathode. */
  private wreck(): [number, number] {
    // Diodes melt into a short; the hair-thin wire in an LED (or a buzzer's coil) burns through.
    return this.damage === 'short' ? [2 / R_MELTED, 2 / R_MELTED] : [1 / this.model.rs, G_OPEN];
  }

  stamp(s: Stamp): void {
    const [a, k] = this.nodes as [number, number];
    if (this.damage) {
      const [g1, g2] = this.wreck();
      s.g(a, this.m, g1);
      s.g(this.m, k, g2);
      return;
    }
    s.g(a, this.m, 1 / this.model.rs);
    this.j.stamp(s, this.m, k);
  }

  /** Current from anode to cathode. */
  current(x: Float64Array): number {
    const g = this.damage ? this.wreck()[0] : 1 / this.model.rs;
    return (this.v(x, this.nodes[0]!) - x[this.m]!) * g;
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const i = this.current(x);
    out[o] = i;
    out[o + 1] = -i;
  }

  private vak(x: Float64Array): number {
    return this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!);
  }

  override heat(x: Float64Array): number {
    return this.current(x) * this.vak(x);
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    if (info.h > 0 && !this.damage) {
      const i = this.current(x);
      if (this.type === 'led') {
        this.bright.step(Math.max(0, i) / LED_MAX_CURRENT, info.h);
        this.blinks.step(i, info.h);
      }
      if (i > 1e-4) this.worked = Math.min(PROOF, this.worked + info.h);
      const against = this.worked < PROOF ? Math.max(0, -this.vak(x)) : 0;
      this.backwards.step(against / BACKWARDS, info.h);
    }
    return this.warm(x, info);
  }

  protected override overheated(x: Float64Array, t: number): void {
    const open = this.type === 'led' || this.type === 'buzzer';
    this.fail(open ? 'burnt' : 'short', `${this.type}-burnt`, this.facts(x), t);
  }

  protected override facts(x: Float64Array): Facts {
    return { ...super.facts(x), reverse: this.current(x) < 0 ? 1 : 0 };
  }

  override strains(x: Float64Array): Strain[] {
    if (this.damage) return [];
    const facts = this.facts(x);
    const out: Strain[] = [];
    if (this.type === 'led') {
      const forward = facts.reverse ? 0 : facts.amps!;
      out.push(overCurrent('led-overdriven', this.bright, { ...facts, amps: forward }, LED_MAX_CURRENT));
    } else out.push(...super.strains(x));
    if (this.type === 'led' || this.type === 'buzzer')
      out.push({ code: 'backwards', ratio: this.backwards.value, now: true, facts });
    return out;
  }

  protected override apply(props: Props): boolean {
    this.model = diodeModelFor(this.type, props);
    this.j.set(this.model);
    return true;
  }

  protected override renew(): void {
    this.j.vd = 0;
    this.worked = 0;
  }

  protected override rewired(): void {
    this.worked = 0;
  }

  protected override save(): number[] {
    return [this.j.vd, this.worked, ...this.blinks.save()];
  }

  protected override load(d: number[]): void {
    this.j.vd = d[0] ?? 0;
    this.worked = d[1] ?? 0;
    this.blinks.load(d.slice(2));
  }

  protected override readouts(x: Float64Array): Readouts {
    const all = { amps: this.current(x), volts: this.vak(x) };
    return this.type === 'led' ? { ...all, blinks: this.damage ? 0 : this.blinks.hz } : all;
  }
}

/**
 * Too much current. The gauge says whether it lasts (a flash is fine). Once it does, the
 * figure to quote is the current itself, or the peak of it if it comes and goes.
 */
export function overCurrent(code: string, lasting: Gauge, facts: Facts, limit: number): Strain {
  const amps = Math.max(facts.amps!, lasting.value * limit);
  return {
    code,
    ratio: lasting.value < 1 ? lasting.value : amps / limit,
    now: facts.amps! > limit,
    facts: { ...facts, amps },
  };
}

// ------------------------------------------------------------------ bridge rectifier

/** Four 1 A diodes that turn either polarity (or an alternating one) into + and −. */
export class Bridge extends Device {
  override nonlinear = true;
  private readonly diodes = [0, 1, 2, 3].map(() => new SeriesDiode(DIODES['1N4001']!));

  override setup(alloc: Alloc): void {
    for (const d of this.diodes) d.setup(alloc);
  }

  /** Anode and cathode of each diode. Legs: +, −, ~1, ~2. */
  private ends(): [number, number][] {
    const [plus, minus, a, b] = this.nodes as [number, number, number, number];
    return [
      [a, plus],
      [b, plus],
      [minus, a],
      [minus, b],
    ];
  }

  private currents(x: Float64Array): number[] {
    return this.ends().map(([a, k], n) =>
      this.damage ? (this.v(x, a) - this.v(x, k)) / (2 * R_MELTED) : this.diodes[n]!.current(x, a),
    );
  }

  stamp(s: Stamp): void {
    this.ends().forEach(([a, k], n) => {
      // (The junction behind it still has to be somewhere.)
      this.diodes[n]!.stamp(s, a, k, !!this.damage);
      if (this.damage) s.g(a, k, 1 / (2 * R_MELTED));
    });
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const [ap, bp, ma, mb] = this.currents(x) as [number, number, number, number];
    out[o] = -ap - bp;
    out[o + 1] = ma + mb;
    out[o + 2] = ap - ma;
    out[o + 3] = bp - mb;
  }

  override heat(x: Float64Array): number {
    const i = this.currents(x);
    return this.ends().reduce((p, [a, k], n) => p + i[n]! * (this.v(x, a) - this.v(x, k)), 0);
  }

  protected override overheated(x: Float64Array, t: number): void {
    this.fail('short', 'bridge-burnt', this.facts(x), t);
  }

  /** What goes in at one input and out at the other, or round through its output. */
  protected override facts(x: Float64Array): Facts {
    const amps = Math.max(...this.currents(x).map(Math.abs));
    return { ...super.facts(x), amps };
  }

  protected override apply(): boolean {
    return true;
  }

  protected override renew(): void {
    this.load([]);
  }

  protected override save(): number[] {
    return this.diodes.map((d) => d.j.vd);
  }

  protected override load(d: number[]): void {
    this.diodes.forEach((q, i) => (q.j.vd = d[i] ?? 0));
  }
}

// ------------------------------------------------------------------ voltage spikes

/** What a small transistor can swallow in spikes before it gives up (J, all together). */
const SPIKE_BUDGET = 2e-3;

/**
 * A coil's current has to go somewhere when a transistor cuts it off: it forces its way
 * through, at whatever voltage that takes. Small transistors aren't built for that and every
 * spike wears them out a little; big MOSFETs are, up to the avalanche energy in their datasheet.
 */
class Spikes {
  /** Energy taken so far (J), for parts that wear. */
  private worn = 0;
  /** Energy of the spike going on (J). */
  private pulse = 0;
  /** Seconds since current last forced its way through. */
  private quiet = 1;
  /** Heat being made at the last accepted point (W). */
  private watts = 0;
  /** Highest voltage of the latest spike (V). */
  volts = 0;

  constructor(
    /** The most energy one spike may carry, for parts rated for it. */
    private readonly rated: number | undefined,
    private readonly recent: Gauge,
  ) {}

  /**
   * Let `amps` be forced through at `volts` for `h` seconds. Says whether a new spike began,
   * and whether it was one too many.
   */
  step(amps: number, volts: number, h: number): { began: boolean; tooMuch: boolean } {
    const on = amps > 1e-3;
    const began = on && this.quiet > 1e-3;
    this.recent.step(on ? 1e3 : 0, on ? 1 : h);
    if (began) {
      this.pulse = 0;
      this.volts = 0;
    }
    this.quiet = on ? 0 : this.quiet + h;
    if (on) this.volts = Math.max(this.volts, volts);
    // The current falls all the while: what counts is the middle of the step, not its end.
    const watts = on ? amps * volts : 0;
    const joules = ((this.watts + watts) / 2) * h;
    this.watts = watts;
    this.pulse += joules;
    if (this.rated !== undefined) return { began, tooMuch: this.pulse > this.rated };
    this.worn += joules;
    return { began, tooMuch: this.worn > SPIKE_BUDGET };
  }

  /** The strain to report: on while there have been spikes in the last few seconds. */
  strain(facts: Facts): Strain {
    return {
      code: 'spikes',
      ratio: this.recent.value > 1 ? 2 : 0,
      now: true,
      facts: { ...facts, volts: this.volts, joules: this.pulse, wears: this.rated === undefined ? 1 : 0 },
    };
  }

  renew(): void {
    this.load([]);
  }

  save(): number[] {
    return [this.worn, this.pulse, this.quiet, this.volts, this.watts];
  }

  load(d: number[]): void {
    this.worn = d[0] ?? 0;
    this.pulse = d[1] ?? 0;
    this.quiet = d[2] ?? 1;
    this.volts = d[3] ?? 0;
    this.watts = d[4] ?? 0;
  }
}

// ------------------------------------------------------------------ bipolar transistors

/**
 * A bipolar transistor, Ebers-Moll transport model. Base-emitter and base-collector are
 * junctions; current through the base lets βF times as much flow from collector to emitter.
 * Driven far beyond its voltage rating, the collector avalanches into the emitter.
 */
export class Bjt extends Device {
  override nonlinear = true;
  private p: 1 | -1;
  private is: number;
  private bf: number;
  private br: number;
  private vcrit: number;
  private vbe = 0;
  private vbc = 0;
  private readonly avalanche: Junction;
  /** What is left of a melted one: its base-emitter junction. */
  private readonly base: Junction;
  private readonly icmax: number;
  /** Collector current as a fraction of its rating. */
  private readonly load_ = this.gauge(0.1, 1);
  private readonly spikes = new Spikes(undefined, this.gauge(1e-9, 1.5));
  /** Leg positions of C, B, E (legs follow the package pinout). */
  private readonly ic: number;
  private readonly ib: number;
  private readonly ie: number;

  constructor(ctx: DeviceContext, legNames: string[]) {
    super(ctx);
    const m = BJTS[String(ctx.props.model)] ?? BJTS[ctx.type === 'pnp' ? '2N3906' : '2N3904']!;
    this.p = m.polarity === 'pnp' ? -1 : 1;
    this.icmax = m.icmax;
    this.base = new Junction({ is: m.is / m.bf, n: 1 });
    this.is = m.is;
    this.bf = m.bf;
    this.br = m.br;
    this.vcrit = VT * Math.log(VT / (Math.SQRT2 * m.is));
    // Nothing gets through the other way: a transistor put in backwards is no diode.
    this.avalanche = new Junction({ is: 0, n: 1, bv: 1.5 * m.vceo, ibv: 1e-3, nbv: 1 });
    this.ic = legNames.indexOf('C');
    this.ib = legNames.indexOf('B');
    this.ie = legNames.indexOf('E');
  }

  private get c() {
    return this.nodes[this.ic]!;
  }
  private get b() {
    return this.nodes[this.ib]!;
  }
  private get e() {
    return this.nodes[this.ie]!;
  }

  /** Collector and base currents (normalised to NPN) and their slopes at vbe, vbc. */
  private eval(vbe: number, vbc: number, gmin: number) {
    const [ebe, debe] = expLim(vbe / VT);
    const [ebc, debc] = expLim(vbc / VT);
    const iF = this.is * (ebe - 1);
    const iR = this.is * (ebc - 1);
    const gF = (this.is * debe) / VT;
    const gR = (this.is * debc) / VT;
    return {
      icc: iF - iR - iR / this.br - gmin * vbc,
      ibb: iF / this.bf + iR / this.br + gmin * (vbe + vbc),
      gcbe: gF,
      gcbc: -gR - gR / this.br - gmin,
      gbbe: gF / this.bf + gmin,
      gbbc: gR / this.br + gmin,
    };
  }

  /** Conductance from collector to emitter of a broken one. */
  private wreck(): number {
    return this.damage === 'short' ? 1 / R_MELTED : G_OPEN;
  }

  stamp(s: Stamp): void {
    const { b, c, e, p } = this;
    if (this.damage) {
      s.g(c, e, this.wreck());
      if (p > 0) this.base.stamp(s, b, e);
      else this.base.stamp(s, e, b);
      return;
    }
    const VBE = s.v(b) - s.v(e);
    const VBC = s.v(b) - s.v(c);
    const vbe = pnjlim(p * VBE, this.vbe, VT, this.vcrit);
    const vbc = pnjlim(p * VBC, this.vbc, VT, this.vcrit);
    if (vbe !== p * VBE || vbc !== p * VBC) s.limited = true;
    this.vbe = vbe;
    this.vbc = vbc;
    const q = this.eval(vbe, vbc, s.gmin);
    const VBE0 = p * vbe;
    const VBC0 = p * vbc;
    const icEq = p * q.icc - q.gcbe * VBE0 - q.gcbc * VBC0;
    const ibEq = p * q.ibb - q.gbbe * VBE0 - q.gbbc * VBC0;
    // Collector row: I_C = gcbe·(vb − ve) + gcbc·(vb − vc) + icEq.
    s.add(c, b, q.gcbe + q.gcbc);
    s.add(c, e, -q.gcbe);
    s.add(c, c, -q.gcbc);
    s.rhs(c, -icEq);
    // Base row.
    s.add(b, b, q.gbbe + q.gbbc);
    s.add(b, e, -q.gbbe);
    s.add(b, c, -q.gbbc);
    s.rhs(b, -ibEq);
    // Emitter row: everything that went in comes out.
    s.add(e, b, -(q.gcbe + q.gcbc + q.gbbe + q.gbbc));
    s.add(e, e, q.gcbe + q.gbbe);
    s.add(e, c, q.gcbc + q.gbbc);
    s.rhs(e, icEq + ibEq);
    if (p > 0) this.avalanche.stamp(s, e, c);
    else this.avalanche.stamp(s, c, e);
  }

  /** Currents into C, B, E. */
  currents(x: Float64Array): [number, number, number] {
    const { b, c, e, p } = this;
    const vb = this.v(x, b);
    const vc = this.v(x, c);
    const ve = this.v(x, e);
    if (this.damage) {
      const ic = (vc - ve) * this.wreck();
      const ib = p * this.base.current(p * (vb - ve));
      return [ic, ib, -ic - ib];
    }
    const q = this.eval(p * (vb - ve), p * (vb - vc), 0);
    // Avalanche current flows from E to C (NPN) inside the part: out of the C leg's node.
    const ic = p * q.icc - p * this.forced(x);
    const ib = p * q.ibb;
    return [ic, ib, -ic - ib];
  }

  /** Current through the avalanche junction (negative when the collector is broken down). */
  private forced(x: Float64Array): number {
    return this.avalanche.current(this.p * (this.v(x, this.e) - this.v(x, this.c)));
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    if (info.h > 0 && !this.damage) {
      const vce = this.p * (this.v(x, this.c) - this.v(x, this.e));
      this.load_.step(Math.abs(this.currents(x)[0]) / this.icmax, info.h);
      const { began, tooMuch } = this.spikes.step(-this.forced(x), vce, info.h);
      if (tooMuch) {
        this.fail(
          'short',
          'transistor-spiked',
          { ...this.facts(x), volts: this.spikes.volts },
          info.t,
          'zap',
        );
        return true;
      }
      if (began) this.sound('zap');
    }
    return this.warm(x, info);
  }

  protected override overheated(x: Float64Array, t: number): void {
    this.fail('short', 'transistor-burnt', this.facts(x), t);
  }

  protected override facts(x: Float64Array): Facts {
    const [ic, ib] = this.currents(x);
    return {
      volts: Math.abs(this.v(x, this.c) - this.v(x, this.e)),
      amps: Math.abs(ic),
      base: Math.abs(ib),
      watts: Math.max(0, this.heat(x)),
      rated: this.icmax,
    };
  }

  override strains(x: Float64Array): Strain[] {
    if (this.damage) return [];
    const facts = this.facts(x);
    return [
      ...super.strains(x),
      overCurrent('transistor-overloaded', this.load_, facts, this.icmax),
      this.spikes.strain(facts),
    ];
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const [ic, ib, ie] = this.currents(x);
    out[o + this.ic] = ic;
    out[o + this.ib] = ib;
    out[o + this.ie] = ie;
  }

  override heat(x: Float64Array): number {
    const [ic, ib] = this.currents(x);
    const ve = this.v(x, this.e);
    return ic * (this.v(x, this.c) - ve) + ib * (this.v(x, this.b) - ve);
  }

  protected override apply(props: Props): boolean {
    // A different model can mean a different pinout: rebuild.
    return props.model === this.props.model;
  }

  protected override renew(): void {
    this.load([]);
  }

  protected override save(): number[] {
    return [this.vbe, this.vbc, this.avalanche.vd, this.base.vd, ...this.spikes.save()];
  }

  protected override load(d: number[]): void {
    this.vbe = d[0] ?? 0;
    this.vbc = d[1] ?? 0;
    this.avalanche.vd = d[2] ?? 0;
    this.base.vd = d[3] ?? 0;
    this.spikes.load(d.slice(4));
  }

  protected override readouts(x: Float64Array): Readouts {
    const [ic, ib] = this.currents(x);
    return {
      ic,
      ib,
      vce: this.v(x, this.c) - this.v(x, this.e),
      vbe: this.v(x, this.b) - this.v(x, this.e),
    };
  }
}

// ------------------------------------------------------------------ MOSFETs

/** Width of the smooth turn-on around the threshold (volts). */
const SUBTHRESHOLD = 0.08;
/** The oxide under the gate is some 50 % better than its rating; past that a spark goes through. */
const GATE_PUNCTURE = 1.5;
/** A punctured gate leaks into the source (Ω). */
const R_GATE_LEAK = 50;

/**
 * An enhancement MOSFET, square-law (SPICE level 1) with a smooth turn-on so it switches
 * without kinks. The gate is a capacitor to the source: no current flows into it once it
 * is charged, and a floating gate keeps its charge. A body diode runs from source to drain
 * (N-channel) and breaks down (avalanches) above the drain voltage rating.
 */
export class Mosfet extends Device {
  override nonlinear = true;
  private p: 1 | -1;
  private vth: number;
  private k: number;
  private lambda: number;
  private vgs = 0;
  private vds = 0;
  private readonly body: Junction;
  readonly gate: CapElement;
  private readonly idmax: number;
  private readonly vgsmax: number;
  /** Drain current as a fraction of its rating. */
  private readonly load_ = this.gauge(0.1, 1);
  /** Climbs past 1 when current keeps coming in at the wrong end. */
  private readonly backwards = this.gauge(0.3, 0.1);
  /** How long it has carried current the right way since it was wired up like this (s). */
  private worked = 0;
  private readonly spikes: Spikes;
  private sv = -1;
  private readonly id_: number;
  private readonly ig: number;
  private readonly is_: number;

  constructor(ctx: DeviceContext, legNames: string[]) {
    super(ctx);
    const m = MOSFETS[String(ctx.props.model)] ?? MOSFETS[ctx.type === 'pmos' ? 'BS250' : '2N7000']!;
    this.p = m.polarity === 'p' ? -1 : 1;
    this.vth = m.vth;
    this.k = m.k;
    this.lambda = m.lambda;
    this.body = new Junction({ is: 1e-11, n: 1.2, bv: 1.1 * m.vdsmax, ibv: 1e-3, nbv: 1 });
    this.gate = new CapElement(m.cg);
    this.idmax = m.idmax;
    this.vgsmax = m.vgsmax;
    this.spikes = new Spikes(m.eas, this.gauge(1e-9, 1.5));
    this.id_ = legNames.indexOf('D');
    this.ig = legNames.indexOf('G');
    this.is_ = legNames.indexOf('S');
  }

  private get d() {
    return this.nodes[this.id_]!;
  }
  private get g() {
    return this.nodes[this.ig]!;
  }
  private get s() {
    return this.nodes[this.is_]!;
  }

  override setup(alloc: Alloc): void {
    this.sv = alloc.state('v');
  }

  override begin(info: StepInfo): void {
    this.gate.begin(info);
  }

  /** How far a voltage is past the threshold, with a smooth start from 0. Returns [value, slope]. */
  private past(v: number): [number, number] {
    const u = (v - this.vth) / SUBTHRESHOLD;
    return u > 40 ? [v - this.vth, 1] : [SUBTHRESHOLD * Math.log1p(Math.exp(u)), 1 / (1 + Math.exp(-u))];
  }

  /**
   * Drain current (N-sense, for vds ≥ 0) and its slopes: what the source end of the channel
   * lets in less what the drain end lets back. That is the square law, k·(vov·vds − vds²/2)
   * and then k/2·vov², with a bend instead of a corner where the one becomes the other. The
   * bend is what lets a drain that isn't connected yet settle somewhere.
   */
  private ids(vgs: number, vds: number): [number, number, number] {
    const [s, ds] = this.past(vgs);
    const [d, dd] = this.past(vgs - vds);
    const cl = 1 + this.lambda * vds;
    const f = (this.k / 2) * (s - d) * (s + d);
    return [f * cl, this.k * (s * ds - d * dd) * cl, this.k * d * dd * cl + f * this.lambda];
  }

  /** Conductance from drain to source of a broken one. */
  private wreck(): number {
    return this.damage === 'short' ? 1 / R_MELTED : G_OPEN;
  }

  stamp(st: Stamp): void {
    const { d, g, s, p } = this;
    if (this.damage) {
      st.g(d, s, this.wreck());
      this.gate.stamp(st, g, s);
      if (this.damage === 'gate') st.g(g, s, 1 / R_GATE_LEAK);
      return;
    }
    const VGS = st.v(g) - st.v(s);
    const VDS = st.v(d) - st.v(s);
    let vgs = p * VGS;
    let vds = p * VDS;
    if (this.vds >= 0) {
      vgs = fetlim(vgs, this.vgs, this.vth);
      vds = limvds(vds, this.vds);
    } else {
      const vgd = fetlim(vgs - vds, this.vgs - this.vds, this.vth);
      vds = -limvds(-vds, -this.vds);
      vgs = vgd + vds;
    }
    if (Math.abs(vgs - p * VGS) > 1e-12 || Math.abs(vds - p * VDS) > 1e-12) st.limited = true;
    this.vgs = vgs;
    this.vds = vds;
    // Reverse mode: the terminals swap roles.
    const reverse = vds < 0;
    const vgsE = reverse ? vgs - vds : vgs;
    const vdsE = reverse ? -vds : vds;
    const dE = reverse ? s : d;
    const sE = reverse ? d : s;
    const [id, gm, gds] = this.ids(vgsE, vdsE);
    const ieq = p * id - gm * p * vgsE - gds * p * vdsE;
    st.add(dE, g, gm);
    st.add(dE, sE, -gm - gds);
    st.add(dE, dE, gds);
    st.rhs(dE, -ieq);
    st.add(sE, g, -gm);
    st.add(sE, sE, gm + gds);
    st.add(sE, dE, -gds);
    st.rhs(sE, ieq);
    if (p > 0) this.body.stamp(st, s, d);
    else this.body.stamp(st, d, s);
    this.gate.stamp(st, g, s);
  }

  /** Currents into D, G, S. */
  currents(x: Float64Array): [number, number, number] {
    const { d, g, s, p } = this;
    const VGS = this.v(x, g) - this.v(x, s);
    const VDS = this.v(x, d) - this.v(x, s);
    let ig = this.gate.current(VGS);
    if (this.damage) {
      const id = VDS * this.wreck();
      if (this.damage === 'gate') ig += VGS / R_GATE_LEAK;
      return [id, ig, -id - ig];
    }
    const vgs = p * VGS;
    const vds = p * VDS;
    const channel = vds >= 0 ? p * this.ids(vgs, vds)[0] : -p * this.ids(vgs - vds, -vds)[0];
    // The body diode points from source to drain (N-channel), or the other way (P-channel).
    const idrain = channel - p * this.body.current(-vds);
    return [idrain, ig, -idrain - ig];
  }

  /**
   * Current comes in at the wrong end and gets past a gate that is off: that way round there is
   * always the body diode. (With the gate on, a MOSFET conducts either way.)
   */
  private reversed(x: Float64Array): boolean {
    const vds = this.p * (this.v(x, this.d) - this.v(x, this.s));
    const vgd = this.p * (this.v(x, this.g) - this.v(x, this.d));
    return vds < 0 && vgd < this.vth && Math.abs(this.currents(x)[0]) > 1e-3;
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const [id, ig, is] = this.currents(x);
    out[o + this.id_] = id;
    out[o + this.ig] = ig;
    out[o + this.is_] = is;
  }

  override readStates(x: Float64Array, out: Float64Array): void {
    out[this.sv] = this.v(x, this.g) - this.v(x, this.s);
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    const vgs = this.v(x, this.g) - this.v(x, this.s);
    this.gate.accept(vgs);
    if (info.h > 0 && !this.damage) {
      if (Math.abs(vgs) > GATE_PUNCTURE * this.vgsmax) {
        const facts = { ...this.facts(x), volts: Math.abs(vgs), rated: this.vgsmax };
        this.fail('gate', 'gate-punctured', facts, info.t, 'zap');
        return true;
      }
      const vds = this.p * (this.v(x, this.d) - this.v(x, this.s));
      const id = this.p * this.currents(x)[0];
      this.load_.step(Math.abs(id) / this.idmax, info.h);
      if (id > 1e-3) this.worked = Math.min(PROOF, this.worked + info.h);
      this.backwards.step(this.worked < PROOF && this.reversed(x) ? 2 : 0, info.h);
      const { began, tooMuch } = this.spikes.step(-this.body.current(-vds), vds, info.h);
      if (tooMuch) {
        this.fail(
          'short',
          'transistor-spiked',
          { ...this.facts(x), volts: this.spikes.volts },
          info.t,
          'zap',
        );
        return true;
      }
      if (began) this.sound('zap');
    }
    return this.warm(x, info);
  }

  protected override overheated(x: Float64Array, t: number): void {
    this.fail('short', 'transistor-burnt', this.facts(x), t);
  }

  protected override facts(x: Float64Array): Facts {
    return {
      volts: Math.abs(this.v(x, this.d) - this.v(x, this.s)),
      amps: Math.abs(this.currents(x)[0]),
      gate: Math.abs(this.v(x, this.g) - this.v(x, this.s)),
      watts: Math.max(0, this.heat(x)),
      rated: this.idmax,
      reverse: this.reversed(x) ? 1 : 0,
    };
  }

  override strains(x: Float64Array): Strain[] {
    if (this.damage) return [];
    const facts = this.facts(x);
    return [
      ...super.strains(x),
      overCurrent('transistor-overloaded', this.load_, facts, this.idmax),
      { code: 'backwards', ratio: this.backwards.value, now: facts.reverse === 1, facts },
      {
        code: 'gate-over',
        ratio: facts.gate! / this.vgsmax,
        now: true,
        facts: { ...facts, volts: facts.gate!, rated: this.vgsmax },
      },
      this.spikes.strain(facts),
    ];
  }

  override heat(x: Float64Array): number {
    const [id] = this.currents(x);
    return id * (this.v(x, this.d) - this.v(x, this.s));
  }

  protected override apply(props: Props): boolean {
    return props.model === this.props.model;
  }

  protected override renew(): void {
    this.load([]);
  }

  protected override rewired(): void {
    this.worked = 0;
  }

  protected override save(): number[] {
    return [this.vgs, this.vds, this.body.vd, this.worked, ...this.gate.save(), ...this.spikes.save()];
  }

  protected override load(d: number[]): void {
    this.vgs = d[0] ?? 0;
    this.vds = d[1] ?? 0;
    this.body.vd = d[2] ?? 0;
    this.worked = d[3] ?? 0;
    this.gate.load(d.slice(4, 4 + SAVED));
    this.spikes.load(d.slice(4 + SAVED));
  }

  protected override readouts(x: Float64Array): Readouts {
    const [id] = this.currents(x);
    return {
      id,
      vgs: this.v(x, this.g) - this.v(x, this.s),
      vds: this.v(x, this.d) - this.v(x, this.s),
    };
  }
}
