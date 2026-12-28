/**
 * A circuit on a bench of its own, to run it, turn its knobs and take readings with nobody
 * watching. Challenges judge a circuit this way, and the tests check what the texts claim.
 *
 * Places to measure are written as part and leg: 'chip.out'.
 */
import {
  cloneCircuit,
  compileNetlist,
  legNet,
  Simulator,
  type Circuit,
  type Damage,
  type Netlist,
  type PartInstance,
  type Props,
  type SimFrame,
} from '../engine';
import type { Diagnostic } from '../engine';
import { explainDamage, Monitor } from '../engine/diagnose';
import type { Readouts } from '../engine/devices/device';
import { ledBrightness } from '../engine/parts/models';

export interface Broken {
  part: string;
  damage: Damage;
  /** When (s). */
  time: number;
  /** What happened, and why. */
  why: Diagnostic;
}

/** Longer than this (s) nothing runs without a look at the clock. */
const SLICE = 1e-3;

/** Some circuits change so quickly that a second of theirs would take minutes here. */
export class OutOfPatience extends Error {}

export class Lab {
  /** Our own copy: the one on the bench is never touched. */
  readonly circuit: Circuit;
  /** What broke so far. */
  readonly broken: Broken[] = [];
  private readonly monitor = new Monitor();
  private sim: Simulator;
  private nl: Netlist;
  /** What happened during the last run, on average. */
  private last: SimFrame;
  private readonly deadline: number;

  /** `patience`: how long everything may take, in real time (ms). After that, `run` gives up. */
  constructor(circuit: Circuit, patience = Infinity) {
    this.deadline = performance.now() + patience;
    this.circuit = cloneCircuit(circuit);
    this.nl = this.compile();
    this.sim = new Simulator(this.nl);
    this.last = this.sim.frame();
  }

  /** Simulated time so far (s). */
  get time(): number {
    return this.sim.t;
  }

  /** Everything measured during the last run, for drawing it. */
  get frame(): SimFrame {
    return this.last;
  }

  get netlist(): Netlist {
    return this.nl;
  }

  /** Let time go by. Readings are about this stretch of time, until the next one. */
  run(seconds: number): this {
    this.pass(seconds);
    for (const e of this.sim.takeEvents()) {
      if (e.kind !== 'damage') continue;
      this.broken.push({ part: e.part, damage: e.damage, time: e.time, why: explainDamage(this.sim, e) });
      Object.assign(this.part(e.part).props, e.props);
    }
    this.monitor.look(this.sim);
    this.last = this.sim.frame();
    return this;
  }

  /** Let time go by until something is so, or for so many seconds at most. */
  until(so: (lab: this) => boolean, most = 5, step = 0.02): this {
    const end = this.time + most;
    do this.run(step);
    while (!so(this) && this.time < end);
    return this;
  }

  /** Let time go by in small steps, and take a reading after each. */
  record<T>(seconds: number, step: number, read: (lab: this) => T): T[] {
    return Array.from({ length: Math.round(seconds / step) }, () => read(this.run(step)));
  }

  /** Turn a knob, flip a switch, change the light… */
  set(id: string, props: Props): this {
    const part = this.part(id);
    Object.assign(part.props, props);
    if (!this.sim.setProps(id, part.props)) this.rebuild();
    this.monitor.refresh();
    return this;
  }

  /** Hold a button down, or let it go. */
  press(id: string, down = true): this {
    this.sim.input(id, down ? 1 : 0);
    return this;
  }

  /** The average voltage at a leg, measured from 0 V or from another leg. */
  volts(at: string, from?: string): number {
    return this.average(at) - (from ? this.average(from) : 0);
  }

  /** The lowest and the highest voltage at a leg. */
  swing(at: string): [low: number, high: number] {
    const net = this.net(at);
    return [this.last.vLow[net]!, this.last.vHigh[net]!];
  }

  /** The average current into a leg (A). */
  amps(at: string): number {
    const [id, leg] = split(at);
    const p = this.nl.parts[this.nl.partIndex.get(id) ?? -1];
    const k = p?.legs.findIndex((l) => l.name === leg) ?? -1;
    if (!p || k < 0) throw new Error(`There is no ${at}`);
    return this.last.i[p.legBase + k]!;
  }

  /** How bright an LED or a bulb looks, from 0 to 1. */
  light(id: string): number {
    if (this.part(id).type === 'bulb') return this.read(id).glow ?? 0;
    return ledBrightness(this.amps(`${id}.a`));
  }

  /** What a part tells about itself: temperature, charge, speed… */
  read(id: string): Readouts {
    return this.last.readouts[id] ?? {};
  }

  /** What is pushed too hard right now. */
  get warnings(): Diagnostic[] {
    return [...this.sim.solverDiagnostics, ...this.monitor.list];
  }

  part(id: string): PartInstance {
    const part = this.circuit.parts.find((p) => p.id === id);
    if (!part) throw new Error(`There is no part ${id}`);
    return part;
  }

  /** The net a leg is in, by number. */
  net(at: string): number {
    const net = legNet(this.nl, ...split(at));
    if (net === undefined || net < 0) throw new Error(`There is no ${at}`);
    return net;
  }

  private average(at: string): number {
    return this.last.vAvg[this.net(at)]!;
  }

  private pass(seconds: number): void {
    if (this.deadline === Infinity) return this.sim.run(seconds);
    for (let left = seconds; left > 0; left -= SLICE) {
      this.sim.run(Math.min(left, SLICE));
      if (performance.now() > this.deadline) throw new OutOfPatience();
    }
  }

  private compile(): Netlist {
    const nl = compileNetlist(this.circuit);
    // Resistors may be tougher here than any you can buy: what stands around the part that
    // somebody wants to look at must not burn itself.
    for (const p of nl.parts) {
      const { watts } = this.part(p.id).props;
      if (typeof watts === 'number') p.props.watts = watts;
    }
    return nl;
  }

  private rebuild(): void {
    this.nl = this.compile();
    this.sim = new Simulator(this.nl, { carry: this.sim.carry() });
  }
}

function split(at: string): [id: string, leg: string] {
  const dot = at.indexOf('.');
  return [at.slice(0, dot), at.slice(dot + 1)];
}
