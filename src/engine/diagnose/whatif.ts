/**
 * "What if?": try a change on a copy of the circuit, exactly as it was at some moment, and
 * see what would have happened. This is how fixes are worked out (and checked) instead of
 * guessed.
 */
import { damageIn, type Facts } from '../devices/device';
import { Bulb } from '../devices/passive';
import type { CompiledPart, Net, Netlist } from '../netlist';
import { damageProps } from '../parts/damage';
import { PART_DEFS, resolveProps } from '../parts/defs';
import { Simulator, type Moment } from '../sim/simulator';
import type { Props } from '../types';

export type Change =
  | { part: string; props: Props }
  /** Swap the two ends of a part. */
  | { part: string; flip: true }
  /** Put a resistor of this many ohms between one of its legs and whatever that leg was on. */
  | { part: string; leg: number; series: number };

/** The id of the resistor a `series` change adds (the last one, when there are several). */
export const EXTRA = 'what-if';

/** Steps a trial may take when it lets time run. */
const MAX_STEPS = 4000;
/** How far a trial looks ahead for something that breaks (s). */
const LOOK_AHEAD = 3;

/** A part that comes to harm in a trial, and the circuit as it is just then. */
export interface Harm {
  sim: Simulator;
  moment: Moment;
  part: string;
  /** What goes wrong, as the part itself would report it. */
  code: string;
  facts: Facts;
}

/** The circuit at one moment, with one part (the one in trouble) in working order. */
export class Scene {
  readonly netlist: Netlist;
  /** Buttons that are being held down. */
  private readonly held: string[];

  constructor(
    sim: Simulator,
    readonly moment: Moment,
    subject: string,
  ) {
    const parts = sim.netlist.parts.map((p) => {
      const props = { ...(sim.device(p.id)?.props ?? p.props) };
      const saved = moment.parts.get(p.id);
      // Whatever else was broken by then stays broken; what broke later still works.
      const damage = saved && p.id !== subject ? damageIn(saved.data) : '';
      return { ...p, props: { ...props, ...damageProps(p.type, damage) } };
    });
    this.netlist = { ...sim.netlist, parts };
    this.held = parts.filter((p) => sim.readouts(p.id).pressed).map((p) => p.id);
  }

  part(id: string): CompiledPart {
    return this.netlist.parts[this.netlist.partIndex.get(id)!]!;
  }

  /** Carry on from this moment with some changes made (`cold`: or switch it all off and on). */
  try(changes: Change[], cold = false): Trial {
    const nl = this.netlist;
    const parts: CompiledPart[] = nl.parts.map((p) => ({ ...p, legs: p.legs.map((l) => ({ ...l })) }));
    const nets: Net[] = [...nl.nets];
    let { nodeCount, legCount } = nl;
    for (const c of changes) {
      const p = parts[nl.partIndex.get(c.part)!]!;
      if ('props' in c) {
        p.props = { ...p.props, ...c.props };
      } else if ('flip' in c) {
        const [a, b] = p.legs as [CompiledPart['legs'][number], CompiledPart['legs'][number]];
        [a.net, b.net] = [b.net, a.net];
      } else {
        const def = PART_DEFS.resistor!;
        const leg = p.legs[c.leg]!;
        const extra = (name: string, net: number) => ({ ...leg, name, net });
        const net = nets.length;
        nets.push({
          index: net,
          points: [],
          edges: [],
          legs: [],
          wires: [],
          strips: [],
          label: '',
          node: nodeCount++,
        });
        parts.push({
          index: parts.length,
          id: EXTRA,
          type: 'resistor',
          label: '',
          def,
          props: resolveProps(def, { ohms: c.series, watts: 2 }),
          legs: [extra('a', leg.net), extra('b', net)],
          legBase: legCount,
        });
        legCount += 2;
        leg.net = net;
      }
    }
    return new Trial(
      { ...nl, parts, nets, nodeCount, legCount, partIndex: new Map(parts.map((p) => [p.id, p.index])) },
      cold ? null : this.moment,
      this.held,
    );
  }
}

export class Trial {
  private readonly sim: Simulator;
  private readonly start: number;

  constructor(netlist: Netlist, moment: Moment | null, held: string[]) {
    this.sim = new Simulator(netlist, moment ? { carry: moment } : {});
    this.start = this.sim.t;
    // (A moment remembers for itself which buttons are held down.)
    if (!moment) for (const id of held) this.sim.input(id, 1);
  }

  /** Change a part's properties and carry on from the same moment. */
  set(part: string, props: Props): void {
    const d = this.sim.device(part);
    if (d) d.setProps({ ...d.props, ...props });
  }

  /** Assume a bulb has been burning normally for a while (cold, it lets far more through). */
  preheat(part: string): void {
    const d = this.sim.device(part);
    if (d instanceof Bulb) d.preheat();
  }

  /** Solve for that very moment: charges and coil currents are what they were. */
  now(): boolean {
    return this.sim.instant();
  }

  /** Solve for how things end up: capacitors charged, currents steady. */
  settle(): boolean {
    return this.sim.dcOp();
  }

  /** Let time run on (for motors, which need a moment to get up to speed). */
  run(seconds: number): boolean {
    const end = this.sim.t + seconds;
    for (let i = 0; this.sim.t < end; i++) {
      if (i === MAX_STEPS) return false;
      this.sim.step();
    }
    return true;
  }

  /**
   * Let a few seconds pass and see which part breaks first, or is getting so hot that it will.
   * Null when they all cope. Parts in `but` don't count; asked again, it carries on from there.
   */
  harm(but: ReadonlySet<string> = new Set()): Harm | null {
    const { sim } = this;
    for (let i = 0; sim.t < this.start + LOOK_AHEAD && i < MAX_STEPS; i++) {
      sim.step();
      for (const e of sim.takeEvents())
        if (e.kind === 'damage' && !but.has(e.part))
          return { sim, moment: e.moment ?? sim.moment(), part: e.part, code: e.code, facts: e.facts };
    }
    // Some take their time: a motor that is held still lasts for half a minute.
    for (const { device, strain } of sim.strains()) {
      if (strain.code !== 'overheating' || !strain.now || but.has(device.id)) continue;
      if (strain.facts.settles! > device.thermal!.spec.fail)
        return { sim, moment: sim.moment(), part: device.id, code: strain.code, facts: strain.facts };
    }
    return null;
  }

  /** Current into a leg (A). */
  amps(part: string, leg: string): number {
    return this.sim.legCurrent(part, leg);
  }

  /** Voltage from one leg to another (V). */
  volts(part: string, from: string, to: string): number {
    return this.sim.legVoltage(part, from) - this.sim.legVoltage(part, to);
  }

  /** What a battery loses inside it because of everything but one resistor. */
  dragged(battery: string, but: string): { volts: number; share: number } {
    const { emf = 0, amps = 0, ohms = 0 } = this.sim.readouts(battery);
    const volts = (Math.abs(amps) - Math.abs(this.amps(but, 'a'))) * ohms;
    return { volts, share: emf ? volts / emf : 0 };
  }

  /** Heat made in a part (W). */
  heat(part: string): number {
    return this.sim.device(part)?.heat(this.sim.x) ?? 0;
  }

  /** The same against what the part can get rid of for good (1 = only just coping). */
  heatLoad(part: string): number {
    return this.sim.device(part)?.heatLoad(this.sim.x) ?? 0;
  }
}
