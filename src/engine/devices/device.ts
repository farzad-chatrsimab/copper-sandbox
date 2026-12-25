/**
 * What every device model has in common, and the stamping context they use to write
 * themselves into the circuit equations (modified nodal analysis).
 *
 * Unknowns: one voltage per net (except 0 V), plus extra rows for branch currents
 * (batteries, inductors) and internal nodes (a diode's junction behind its series
 * resistance). Each device adds its share of Kirchhoff's current law to the matrix.
 * Nonlinear devices are linearised around the latest guess; Newton-Raphson repeats until
 * the guesses stop moving.
 */
import { damageOf, damageProps, type Damage } from '../parts/damage';
import { heatLimit, heatSpec, ROOM } from '../parts/heat';
import type { Moment } from '../sim/simulator';
import type { Trace } from '../instruments';
import type { Props } from '../types';
import { Gauge, Thermal } from './wear';

export type Method = 'be' | 'tr';

export interface StepInfo {
  /** Step size in seconds (0 for a DC operating point). */
  h: number;
  /** Backward Euler right after a jump; trapezoidal otherwise. */
  method: Method;
  /** Time at the end of the step. */
  t: number;
  /** Solving for a steady state: capacitors open, inductors shorted. */
  dc: boolean;
}

/** Index of 0 V: stamps against it are dropped. */
export const GROUND = -1;

export class Stamp {
  readonly n: number;
  readonly A: Float64Array;
  readonly b: Float64Array;
  /** The latest guess of every unknown. */
  x: Float64Array;
  info: StepInfo = { h: 0, method: 'be', t: 0, dc: true };
  /** Set by devices that clamped a junction voltage: not converged yet. */
  limited = false;
  /** Source stepping: independent sources are scaled by this. */
  srcScale = 1;
  /** Conductance across every junction, as SPICE does, so nothing is ever perfectly open. */
  gmin = 1e-12;

  constructor(n: number) {
    this.n = n;
    this.A = new Float64Array(n * n);
    this.b = new Float64Array(n);
    this.x = new Float64Array(n);
  }

  reset(x: Float64Array, info: StepInfo): void {
    this.A.fill(0);
    this.b.fill(0);
    this.x = x;
    this.info = info;
    this.limited = false;
  }

  /** Voltage of a node in the current guess (0 for ground). */
  v(node: number): number {
    return node >= 0 ? this.x[node]! : 0;
  }

  add(row: number, col: number, value: number): void {
    if (row >= 0 && col >= 0) this.A[row * this.n + col]! += value;
  }

  rhs(row: number, value: number): void {
    if (row >= 0) this.b[row]! += value;
  }

  /** A conductance between two nodes. */
  g(a: number, b: number, G: number): void {
    const n = this.n;
    const A = this.A;
    if (a >= 0) {
      A[a * n + a]! += G;
      if (b >= 0) A[a * n + b]! -= G;
    }
    if (b >= 0) {
      A[b * n + b]! += G;
      if (a >= 0) A[b * n + a]! -= G;
    }
  }

  /** A current I flowing from node a, through the device, into node b. */
  i(a: number, b: number, I: number): void {
    if (a >= 0) this.b[a]! -= I;
    if (b >= 0) this.b[b]! += I;
  }

  /**
   * A branch whose current (unknown `k`) flows into node a, through the device and out of
   * node b, obeying v(a) − v(b) − R·i = E.
   */
  branch(k: number, a: number, b: number, R: number, E: number): void {
    this.add(a, k, 1);
    this.add(b, k, -1);
    this.add(k, a, 1);
    this.add(k, b, -1);
    this.add(k, k, -R);
    this.rhs(k, E);
  }
}

/** Hands out extra unknowns and error-controlled states while devices are set up. */
export interface Alloc {
  /** A voltage unknown inside a device. */
  node(): number;
  /** A current unknown (a branch). */
  branch(): number;
  /** A state whose accuracy controls the time step: a capacitor voltage or inductor current. */
  state(kind: 'v' | 'i'): number;
}

/** Sounds a part can make. */
export type PartSound = 'pop' | 'sizzle' | 'zap' | 'relay' | 'click';

/** The numbers behind something that happened: volts, amps, watts… */
export type Facts = Record<string, number>;

/**
 * Something wrong with a part, in numbers. Devices only say what happened; the words (and a
 * way out) come from ../diagnose.
 */
export interface Fault {
  /** What went wrong: `led-burnt`, `fuse-blown`… */
  code: string;
  facts: Facts;
}

/** A part being pushed too hard (or used the wrong way) right now. */
export interface Strain extends Fault {
  /** 1 = right at what it can take. */
  ratio: number;
  /** Whether it is happening at this very moment (a blinking LED is off half the time). */
  now: boolean;
}

export type DeviceEvent =
  | { kind: 'sound'; part: string; name: PartSound }
  /** The part broke. */
  | ({
      kind: 'damage';
      part: string;
      damage: Damage;
      /** Write these properties back to the circuit: the part is broken for good. */
      props: Props;
      /** Simulation time (s). */
      time: number;
      /** The whole circuit at that moment, to work out what would have helped. */
      moment?: Moment;
    } & Fault);

export interface DeviceContext {
  id: string;
  label: string;
  type: string;
  props: Props;
  /** Node of each leg. */
  nodes: number[];
  emit: (e: DeviceEvent) => void;
}

/** Readings shown on the part and in the inspector: temperature, speed, charge… */
export type Readouts = Record<string, number>;

/** How broken parts are written down in saved state. */
const DAMAGE_CODES: (Damage | '')[] = ['', 'burnt', 'short', 'popped', 'gate'];

/** How a part was broken ('' if it wasn't) when this snapshot of it was taken. */
export const damageIn = (snapshot: number[]): Damage | '' => DAMAGE_CODES[snapshot[0] ?? 0] ?? '';

export abstract class Device {
  readonly id: string;
  readonly label: string;
  readonly type: string;
  readonly nodes: number[];
  props: Props;
  protected emit: (e: DeviceEvent) => void;
  /** Linearised each iteration: needs Newton-Raphson. */
  nonlinear = false;
  /** Simulated time between two frames on the display (s), for instruments that are looked at. */
  pace = 1 / 30;
  /** How it is broken ('' while it works). */
  damage: Damage | '';
  /** How warm it is (null for parts that don't mind, or keep their own temperature). */
  readonly thermal: Thermal | null;
  private readonly gauges: Gauge[] = [];

  constructor(ctx: DeviceContext) {
    this.id = ctx.id;
    this.label = ctx.label;
    this.type = ctx.type;
    this.nodes = ctx.nodes;
    this.props = ctx.props;
    this.emit = ctx.emit;
    this.damage = damageOf(ctx.type, ctx.props);
    const spec = heatSpec(ctx.type, ctx.props);
    this.thermal = spec && new Thermal(spec);
  }

  /** Ask for branch rows, internal nodes and error-controlled states. */
  setup(_alloc: Alloc): void {}

  /** Before each attempt at a step: work out companion models for this step size. */
  begin(_info: StepInfo): void {}

  /** Add this device to the equations, linearised around `s.x`. */
  abstract stamp(s: Stamp): void;

  /** Write error-controlled state values for the solution `x`. */
  readStates(_x: Float64Array, _out: Float64Array): void {}

  /** The step was accepted: commit state. Return true when the device jumped (a fuse blew). */
  accept(x: Float64Array, info: StepInfo): boolean {
    return this.warm(x, info);
  }

  /** Current flowing into each leg (amps), written at `out[o + leg]`. */
  abstract legCurrents(x: Float64Array, out: Float64Array, o: number): void;

  /** Power turned into heat inside the part (watts). */
  heat(_x: Float64Array): number {
    return 0;
  }

  /** The largest step this device can tolerate right now. */
  maxStep(): number {
    return Infinity;
  }

  /** The next time the device jumps on its own (a square wave edge). */
  nextBreak(_t: number): number {
    return Infinity;
  }

  /** Take on new properties while running. Return false when the circuit must be rebuilt. */
  protected apply(_props: Props): boolean {
    return false;
  }

  /** Apply new properties while running. False when the circuit must be rebuilt instead. */
  setProps(props: Props): boolean {
    if (!this.apply(props)) return false;
    this.props = props;
    const damage = damageOf(this.type, props);
    const replaced = this.damage !== '' && damage === '';
    this.damage = damage;
    if (this.thermal) this.thermal.spec = heatSpec(this.type, props) ?? this.thermal.spec;
    if (replaced) this.fresh();
    return true;
  }

  /** A momentary input: 1 = pressed, 0 = released. */
  input(_value: number): void {}

  // ------------------------------------------------------------ heat and damage

  /** The heat that decides how hot the part gets (W): usually all of it. */
  protected cooking(x: Float64Array): number {
    return this.heat(x);
  }

  /** Heat right now against what the part can get rid of for good (1 = only just coping). */
  heatLoad(x: Float64Array): number {
    return this.thermal ? this.cooking(x) / heatLimit(this.thermal.spec) : 0;
  }

  /** Let the part warm up or cool down over an accepted step. True when that broke it. */
  protected warm(x: Float64Array, info: StepInfo): boolean {
    const th = this.thermal;
    if (!th || info.h <= 0) return false;
    const clear = th.smoke === 0;
    const gone = th.step(this.cooking(x), info.h, this.damage !== '');
    if (gone) {
      this.overheated(x, info.t);
      return true;
    }
    if (clear && th.smoke > 0) this.sound('sizzle');
    return false;
  }

  /** It got hotter than it can take: by default it burns through. */
  protected overheated(x: Float64Array, t: number): void {
    this.fail('burnt', `${this.type}-burnt`, this.facts(x), t);
  }

  /** The numbers most explanations start from: volts across it, amps through it, heat. */
  protected facts(x: Float64Array): Facts {
    const legs = new Float64Array(this.nodes.length);
    this.legCurrents(x, legs, 0);
    return {
      volts: Math.abs(this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!)),
      amps: Math.abs(legs[0]!),
      watts: Math.max(0, this.heat(x)),
    };
  }

  /** Break the part, now and for good (until somebody replaces it). */
  protected fail(damage: Damage, code: string, facts: Facts, t: number, sound: PartSound = 'pop'): void {
    this.damage = damage;
    if (this.thermal) this.thermal.puff = 1;
    this.sound(sound);
    const props = this.wreckage();
    this.emit({ kind: 'damage', part: this.id, damage, props, code, facts, time: t });
  }

  /** The properties that write down how it is broken. */
  wreckage(): Props {
    return damageProps(this.type, this.damage);
  }

  protected sound(name: PartSound): void {
    this.emit({ kind: 'sound', part: this.id, name });
  }

  /** A slow-moving reading, saved and rewound with the part. */
  protected gauge(rise: number, fall: number): Gauge {
    const g = new Gauge(rise, fall);
    this.gauges.push(g);
    return g;
  }

  /**
   * The circuit was changed: how hard it was being pushed before may not mean anything now.
   * (Readings for warnings only. What it has been through stays with it.)
   */
  recheck(): void {
    this.thermal?.recheck();
    for (const g of this.gauges) g.recheck();
  }

  /** The ways it is being pushed too hard, near its limits or not (see {@link Strain.ratio}). */
  strains(x: Float64Array): Strain[] {
    const th = this.thermal;
    if (!th || this.damage) return [];
    return [
      {
        code: 'overheating',
        ratio: th.ratio,
        // Still hot is not enough: it may well be cooling down.
        now: th.watts > heatLimit(th.spec),
        facts: {
          ...this.facts(x),
          watts: th.watts,
          celsius: th.celsius,
          // Where it is heading if this goes on.
          settles: ROOM + th.spec.rth * th.watts,
        },
      },
    ];
  }

  // ------------------------------------------------------------ state

  /** This model's own state, for rewinding and carrying across a rebuild. */
  protected save(): number[] {
    return [];
  }

  protected load(_data: number[]): void {}

  /** Back to how it comes out of the box (after being replaced). */
  protected renew(): void {}

  private fresh(): void {
    this.thermal?.renew();
    for (const g of this.gauges) g.value = 0;
    this.renew();
  }

  /** Everything about the part that running changed: damage, warmth, and its own state. */
  snapshot(): number[] {
    return [
      DAMAGE_CODES.indexOf(this.damage),
      ...(this.thermal ?? NO_HEAT).save(),
      ...this.gauges.map((g) => g.value),
      ...this.save(),
    ];
  }

  /**
   * Go back to a snapshot. `rewind`: the same circuit at another moment, so a part that
   * broke since then is whole again. Otherwise the state is being carried into a new
   * version of the circuit, whose word counts: a part that was broken and now isn't has
   * been replaced, and starts out fresh.
   */
  restore(data: number[], rewind: boolean): void {
    const damage = damageIn(data);
    if (rewind) this.damage = damage;
    else if (damage && !this.damage) return this.fresh();
    const g0 = 1 + NO_HEAT.save().length;
    this.thermal?.load(data.slice(1, g0));
    this.gauges.forEach((g, i) => (g.value = data[g0 + i] ?? 0));
    this.load(data.slice(g0 + this.gauges.length));
    if (!rewind) this.rewired();
  }

  /** It may be connected differently now: forget what followed from how it was wired. */
  protected rewired(): void {}

  /** This model's own readings. */
  protected readouts(_x: Float64Array): Readouts {
    return {};
  }

  /** The picture on its screen, if it has one. */
  trace(): Trace | null {
    return null;
  }

  /** Every reading: the model's own, its temperature and its smoke. */
  read(x: Float64Array): Readouts {
    const out = this.readouts(x);
    const th = this.thermal;
    if (!th) return out;
    out.celsius = th.celsius;
    if (th.smoke > 0) out.smoke = th.smoke;
    return out;
  }

  /** Voltage of a node in a solution. */
  protected v(x: Float64Array, node: number): number {
    return node >= 0 ? x[node]! : 0;
  }
}

/** Stands in for the temperature of parts that have none, so every snapshot looks alike. */
const NO_HEAT = new Thermal({ rth: 0, tau: 1, max: 1, smoke: 1, fail: 2 });

// ------------------------------------------------------------------ numerical helpers

/** e^x that grows linearly beyond x = 80 instead of overflowing. Returns [value, slope]. */
export function expLim(x: number): [number, number] {
  if (x > 80) {
    const e = Math.exp(80);
    return [e * (1 + x - 80), e];
  }
  const e = Math.exp(x);
  return [e, e];
}

/**
 * SPICE's junction voltage limiting: a Newton step that would send a diode's voltage (and
 * so its exponential current) through the roof is pulled back onto the curve.
 */
export function pnjlim(vnew: number, vold: number, vt: number, vcrit: number): number {
  if (vnew > vcrit && Math.abs(vnew - vold) > 2 * vt) {
    if (vold > 0) {
      const arg = 1 + (vnew - vold) / vt;
      return arg > 0 ? vold + vt * Math.log(arg) : vcrit;
    }
    return vt * Math.log(vnew / vt);
  }
  return vnew;
}

/** SPICE's MOSFET gate-source voltage limiting. */
export function fetlim(vnew: number, vold: number, vto: number): number {
  const vtsthi = Math.abs(2 * (vold - vto)) + 2;
  const vtstlo = vtsthi / 2 + 2;
  const vtox = vto + 3.5;
  const delv = vnew - vold;
  if (vold >= vto) {
    if (vold >= vtox) {
      if (delv <= 0) {
        if (vnew >= vtox) {
          if (-delv > vtstlo) return vold - vtstlo;
        } else {
          return Math.max(vnew, vto + 2);
        }
      } else if (delv >= vtsthi) {
        return vold + vtsthi;
      }
    } else if (delv <= 0) {
      return Math.max(vnew, vto - 0.5);
    } else {
      return Math.min(vnew, vto + 4);
    }
  } else if (delv <= 0) {
    if (-delv > vtsthi) return vold - vtsthi;
  } else {
    const vtemp = vto + 0.5;
    if (vnew <= vtemp) {
      if (delv > vtstlo) return vold + vtstlo;
    } else {
      return vtemp;
    }
  }
  return vnew;
}

/** SPICE's MOSFET drain-source voltage limiting. */
export function limvds(vnew: number, vold: number): number {
  if (vold >= 3.5) {
    if (vnew > vold) return Math.min(vnew, 3 * vold + 2);
    if (vnew < 3.5) return Math.max(vnew, 2);
    return vnew;
  }
  if (vnew > vold) return Math.min(vnew, 4);
  return Math.max(vnew, -0.5);
}

export const numProp = (props: Props, key: string, d: number): number => {
  const v = props[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
};
