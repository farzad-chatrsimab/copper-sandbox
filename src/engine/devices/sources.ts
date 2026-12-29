/**
 * Power sources. A battery is an ideal voltage (its chemistry's push, the EMF) behind a
 * small internal resistance; both get worse as it runs down.
 */
import { BATTERIES, batteryCurve, batteryResistance, type BatteryModel } from '../parts/models';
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
import { Limiter } from './elements';

export class Battery extends Device {
  private k = -1;
  private model: BatteryModel;
  /** State of charge: 1 fresh, 0 flat. */
  soc = 1;
  /** The charge the EMF and resistance were last worked out for (they only move in 0.1 % steps). */
  private socUsed = 1;
  private emf = 9;
  private r = 1;
  /** Fraction of the push lost inside the battery. */
  private readonly lost = this.gauge(0.3, 1);
  /** Current being forced in backwards (A). */
  private readonly charging = this.gauge(0.3, 0.3);

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.model = BATTERIES[String(ctx.props.kind)] ?? BATTERIES['9v']!;
    this.soc = this.socUsed = Math.min(1, Math.max(0, numProp(ctx.props, 'charge', 1)));
    this.update();
  }

  private update(props: Props = this.props): void {
    this.socUsed = this.soc;
    this.emf = this.model.volts * batteryCurve(this.soc);
    const fixed = numProp(props, 'rint', -1);
    this.r = fixed >= 0 ? fixed : batteryResistance(this.model.rint, this.soc);
  }

  override setup(alloc: Alloc): void {
    this.k = alloc.branch();
  }

  stamp(s: Stamp): void {
    s.branch(this.k, this.nodes[0]!, this.nodes[1]!, this.r, this.emf * s.srcScale);
  }

  /** Current flowing out of + into the circuit. */
  output(x: Float64Array): number {
    return -x[this.k]!;
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    out[o] = x[this.k]!;
    out[o + 1] = -x[this.k]!;
  }

  override heat(x: Float64Array): number {
    const i = x[this.k]!;
    return i * i * this.r;
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    if (info.h <= 0) return false;
    const out = this.output(x);
    this.soc = Math.min(1, Math.max(0, this.soc - (out * info.h) / (this.model.mah * 3.6)));
    if (Math.abs(this.soc - this.socUsed) > 1e-3) this.update();
    this.lost.step(Math.max(0, out * this.r) / this.emf, info.h);
    this.charging.step(Math.max(0, -out), info.h);
    return false;
  }

  /** What it delivers, and how long it would last like this (minutes). */
  protected override facts(x: Float64Array): Facts {
    const amps = this.output(x);
    const left = this.soc * this.model.mah * 3.6;
    return {
      volts: this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!),
      amps: Math.abs(amps),
      emf: this.emf,
      ohms: this.r,
      minutes: amps > 1e-6 ? left / amps / 60 : Infinity,
      soc: this.soc,
    };
  }

  override strains(x: Float64Array): Strain[] {
    const facts = this.facts(x);
    return [
      // Half its volts are lost inside once the circuit offers less resistance than the battery.
      {
        code: 'battery-overloaded',
        ratio: this.lost.value * 2,
        now: facts.amps! * this.r > this.emf / 2,
        facts,
      },
      { code: 'battery-flat', ratio: Math.min(2, 0.05 / Math.max(1e-3, this.soc)), now: true, facts },
      {
        code: 'battery-charging',
        ratio: this.charging.value / 5e-3,
        now: this.output(x) < 0,
        facts: { ...facts, amps: this.charging.value },
      },
    ];
  }

  protected override apply(props: Props): boolean {
    const charge = numProp(props, 'charge', 1);
    const kindChanged = props.kind !== this.props.kind;
    if (kindChanged || charge !== numProp(this.props, 'charge', 1))
      this.soc = Math.min(1, Math.max(0, charge));
    this.model = BATTERIES[String(props.kind)] ?? BATTERIES['9v']!;
    this.update(props);
    return true;
  }

  protected override save(): number[] {
    return [this.soc, this.socUsed];
  }

  protected override load(d: number[]): void {
    this.soc = d[1] ?? d[0] ?? this.soc;
    this.update();
    this.soc = d[0] ?? this.soc;
  }

  protected override readouts(x: Float64Array): Readouts {
    return { soc: this.soc, emf: this.emf, ohms: this.r, amps: this.output(x) };
  }
}

/** A bench supply can't take current in: whatever pushes back meets about this much (Ω). */
const R_BACK = 1000;

/**
 * A bench power supply with two knobs. It holds its voltage for as long as the circuit takes
 * less than the current limit; past that it holds the current instead, and lets the voltage
 * drop as far as that takes. Which is why it survives a short circuit, and often saves the
 * parts as well.
 */
export class Supply extends Device {
  // Which side of its limit it is on depends on the answer.
  override nonlinear = true;
  private k = -1;
  private volts = 5;
  private readonly out = new Limiter(0.02, 0.5, 0, 1, R_BACK);
  /** Climbs past 1 while it is holding the current back. */
  private readonly limiting = this.gauge(0.2, 0.2);

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.apply(ctx.props);
  }

  protected override apply(props: Props): boolean {
    this.volts = Math.max(0, numProp(props, 'volts', 5));
    this.out.most = Math.max(1e-3, numProp(props, 'limit', 0.5));
    // Into a short circuit it gives 1 % more than its limit.
    this.out.steep = Math.max(1, this.volts) / (0.01 * this.out.most);
    return true;
  }

  override setup(alloc: Alloc): void {
    this.k = alloc.branch();
  }

  /** The unknown is the current out of its + side. */
  stamp(s: Stamp): void {
    const [plus, minus] = this.nodes as [number, number];
    const { k } = this;
    const { r, e } = this.out.piece(s.x[k]!);
    s.add(plus, k, -1);
    s.add(minus, k, 1);
    s.add(k, plus, 1);
    s.add(k, minus, -1);
    s.add(k, k, r);
    s.rhs(k, this.volts * s.srcScale - e);
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    out[o] = -x[this.k]!;
    out[o + 1] = x[this.k]!;
  }

  private atLimit(x: Float64Array): boolean {
    return x[this.k]! > this.out.most;
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    if (info.h > 0) this.limiting.step(this.atLimit(x) ? 2 : 0, info.h);
    return false;
  }

  protected override facts(x: Float64Array): Facts {
    return {
      volts: this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!),
      amps: x[this.k]!,
      set: this.volts,
      limit: this.out.most,
    };
  }

  override strains(x: Float64Array): Strain[] {
    return [
      { code: 'supply-limiting', ratio: this.limiting.value, now: this.atLimit(x), facts: this.facts(x) },
    ];
  }

  protected override readouts(x: Float64Array): Readouts {
    return { limiting: this.atLimit(x) ? 1 : 0 };
  }
}
