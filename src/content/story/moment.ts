/**
 * One moment of a running circuit, with the questions that somebody who watches it would ask:
 * how much goes through this, how much stands across that?
 */
import type { CompiledPart, Netlist, SimFrame } from '../../engine';

export class Moment {
  constructor(
    readonly frame: SimFrame,
    readonly netlist: Netlist,
    /** Simulated seconds that go by in a real one. */
    readonly speed = 1,
  ) {}

  /** The circuit's own time (s). */
  get t(): number {
    return this.frame.t;
  }

  get parts(): readonly CompiledPart[] {
    return this.netlist.parts;
  }

  part(id: string): CompiledPart | undefined {
    return this.netlist.parts[this.netlist.partIndex.get(id) ?? -1];
  }

  /** Current into a leg (A), on average since the last frame. */
  amps(p: CompiledPart, leg = 0): number {
    return this.frame.i[p.legBase + leg] ?? 0;
  }

  /** Current into the leg of that name (A). */
  into(p: CompiledPart, name: string): number {
    return this.amps(
      p,
      p.legs.findIndex((l) => l.name === name),
    );
  }

  /** Voltage at a leg (V), on average since the last frame; 0 when it isn't connected to anything. */
  volts(p: CompiledPart, leg: number): number {
    const v = this.frame.vAvg[p.legs[leg]?.net ?? -1];
    return v === undefined || Number.isNaN(v) ? 0 : v;
  }

  /** Voltage from one leg to another (V). */
  across(p: CompiledPart, a = 0, b = 1): number {
    return this.volts(p, a) - this.volts(p, b);
  }

  /** How far the voltage at a leg went up and down since the last frame (V). */
  swing(p: CompiledPart, leg: number): number {
    const net = p.legs[leg]?.net ?? -1;
    const d = (this.frame.vHigh[net] ?? NaN) - (this.frame.vLow[net] ?? NaN);
    return Number.isNaN(d) ? 0 : d;
  }

  /** The lowest and the highest that the voltage from one leg to another can have been (V). */
  range(p: CompiledPart, a = 0, b = 1): [low: number, high: number] {
    const { vLow, vHigh } = this.frame;
    const [x, y] = [p.legs[a]?.net ?? -1, p.legs[b]?.net ?? -1];
    const [low, high] = [vLow[x]! - vHigh[y]!, vHigh[x]! - vLow[y]!];
    return Number.isNaN(low) || Number.isNaN(high) ? [0, 0] : [low, high];
  }

  /** A reading of a part, such as a motor's `rpm`; 0 when it has none of that name. */
  read(p: CompiledPart, key: string): number {
    const x = this.frame.readouts[p.id]?.[key];
    return x === undefined || Number.isNaN(x) ? 0 : x;
  }

  /** Heat in a part (W). */
  watts(p: CompiledPart): number {
    return this.frame.p[p.index] ?? 0;
  }
}
