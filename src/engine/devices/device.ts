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
import type { Diagnostic, Props } from '../types';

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

export type DeviceEvent =
  | { kind: 'sound'; part: string; name: 'pop' | 'sizzle' | 'zap' | 'relay' | 'click' }
  /** The part changed for good (a fuse blew): write these props back to the circuit. */
  | { kind: 'damage'; part: string; props: Props; diagnostic: Diagnostic };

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

export abstract class Device {
  readonly id: string;
  readonly label: string;
  readonly type: string;
  readonly nodes: number[];
  props: Props;
  protected emit: (e: DeviceEvent) => void;
  /** Linearised each iteration: needs Newton-Raphson. */
  nonlinear = false;

  constructor(ctx: DeviceContext) {
    this.id = ctx.id;
    this.label = ctx.label;
    this.type = ctx.type;
    this.nodes = ctx.nodes;
    this.props = ctx.props;
    this.emit = ctx.emit;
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
  accept(_x: Float64Array, _info: StepInfo): boolean {
    return false;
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

  /** Apply new properties while running. Return false when the circuit must be rebuilt. */
  setProps(_props: Props): boolean {
    return false;
  }

  /** A momentary input: 1 = pressed, 0 = released. */
  input(_value: number): void {}

  /** Everything needed to rewind or carry this device across a rebuild. */
  save(): number[] {
    return [];
  }

  load(_data: number[]): void {}

  readouts(_x: Float64Array): Readouts {
    return {};
  }

  /** Voltage of a node in a solution. */
  protected v(x: Float64Array, node: number): number {
    return node >= 0 ? x[node]! : 0;
  }
}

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
