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
  type Readouts,
  type Stamp,
  type StepInfo,
} from './device';

export class Battery extends Device {
  private k = -1;
  private model: BatteryModel;
  /** State of charge: 1 fresh, 0 flat. */
  soc = 1;
  /** The charge the EMF and resistance were last worked out for (they only move in 0.1 % steps). */
  private socUsed = 1;
  private emf = 9;
  private r = 1;

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.model = BATTERIES[String(ctx.props.kind)] ?? BATTERIES['9v']!;
    this.soc = this.socUsed = Math.min(1, Math.max(0, numProp(ctx.props, 'charge', 1)));
    this.update();
  }

  private update(): void {
    this.socUsed = this.soc;
    this.emf = this.model.volts * batteryCurve(this.soc);
    const fixed = numProp(this.props, 'rint', -1);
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
    this.soc = Math.min(1, Math.max(0, this.soc - (this.output(x) * info.h) / (this.model.mah * 3.6)));
    if (Math.abs(this.soc - this.socUsed) > 1e-3) this.update();
    return false;
  }

  override setProps(props: Props): boolean {
    const charge = numProp(props, 'charge', 1);
    const kindChanged = props.kind !== this.props.kind;
    if (kindChanged || charge !== numProp(this.props, 'charge', 1))
      this.soc = Math.min(1, Math.max(0, charge));
    this.props = props;
    this.model = BATTERIES[String(props.kind)] ?? BATTERIES['9v']!;
    this.update();
    return true;
  }

  override save(): number[] {
    return [this.soc, this.socUsed];
  }

  override load(d: number[]): void {
    this.soc = d[1] ?? d[0] ?? this.soc;
    this.update();
    this.soc = d[0] ?? this.soc;
  }

  override readouts(x: Float64Array): Readouts {
    return { soc: this.soc, emf: this.emf, ohms: this.r, amps: this.output(x) };
  }
}
