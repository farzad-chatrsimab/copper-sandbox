/**
 * The analog simulator: modified nodal analysis, Newton-Raphson for the nonlinear parts,
 * and adaptive time stepping (trapezoidal rule, with two steps of backward Euler right after
 * anything jumps). Deterministic: the same circuit and the same inputs give the same numbers,
 * however the steps are grouped into frames.
 *
 * Power-on is like real life: capacitors start empty, coils carry no current, and the
 * circuit takes it from there.
 */
import { createDevice, type Device, type DeviceEvent, type Strain } from '../devices';
import { Stamp, type Alloc, type Readouts, type StepInfo } from '../devices/device';
import type { Trace } from '../instruments';
import type { Netlist } from '../netlist';
import type { Diagnostic, Props } from '../types';
import { LU } from './matrix';

export interface SimOptions {
  /** Largest time step (s). */
  hmax?: number;
  /** Smallest time step before the solver gives up on accuracy for a step (s). */
  hmin?: number;
  /** Relative accuracy of each step (local truncation error). */
  lteRel?: number;
  /** Simulated time between two frames on the display (s). */
  pace?: number;
  /** State carried over from the simulator of an earlier version of the circuit. */
  carry?: Carry;
}

/** Per-part state carried across a rebuild (after the wiring changes while running). */
export interface Carry {
  t: number;
  parts: Map<string, { type: string; data: number[] }>;
}

/** One moment frozen, to look into later: every part's state and the current in every leg. */
export interface Moment extends Carry {
  /** Current into every leg (netlist leg order). */
  amps: Float64Array;
}

export interface SimSnapshot {
  t: number;
  goal: number;
  x: Float64Array;
  h: number;
  sinceJump: number;
  stuck: number;
  histT: Float64Array;
  histS: Float64Array;
  histCount: number;
  devices: number[][];
}

export interface SimStats {
  steps: number;
  rejected: number;
  iterations: number;
  /** Steps no answer was found for, so that the one before was kept. */
  struggles: number;
  /** The last step size (s). */
  h: number;
}

/** What the bench needs to draw a moment of the simulation. */
export interface SimFrame {
  /** Simulation time (s). */
  t: number;
  /** Voltage of every net (NaN for nets with nothing to measure). */
  v: Float64Array;
  /** Average voltage of every net since the last frame, and the lowest and the highest. */
  vAvg: Float64Array;
  vLow: Float64Array;
  vHigh: Float64Array;
  /** Average current into every leg since the last frame (netlist leg order). */
  i: Float64Array;
  /** Average heat in every part since the last frame (W). */
  p: Float64Array;
  /** Readings by part id (temperatures, speeds, charge…). */
  readouts: Record<string, Readouts>;
  /** What is on the screens of oscilloscopes, by part id. */
  traces: Record<string, Trace>;
}

const H_RESTART = 1e-8;
/**
 * Steps of backward Euler after a jump. The first one turns the jump into a spike of current
 * through every capacitor, and the trapezoidal rule would keep that ringing for ever; the
 * second one, with nothing jumping any more, brings it back to rest.
 */
const EULER_STEPS = 2;
/** So short that nothing stored can change much, long enough for stray capacitance to settle. */
const H_INSTANT = 1e-6;
const NEWTON_TRAN = 40;
const NEWTON_DC = 150;
/** Currents that balance to within this are as good as solved (A). */
const BALANCED = 1e-12;
/** Steps in a row the solver may fail to settle before time simply moves on without it. */
const PATIENCE = 3;

export class Simulator {
  readonly netlist: Netlist;
  readonly devices: (Device | null)[];
  /** Number of unknowns. */
  readonly size: number;
  t = 0;
  /** Where `run` is heading. */
  private goal = 0;
  x: Float64Array;
  readonly stats: SimStats = { steps: 0, rejected: 0, iterations: 0, struggles: 0, h: 0 };
  /** Things that happened since they were last taken (sounds, damage). */
  events: DeviceEvent[] = [];
  /** Problems the solver ran into (singular matrices…). */
  readonly solverDiagnostics: Diagnostic[] = [];

  private readonly opts: Required<Omit<SimOptions, 'carry' | 'pace'>>;
  private readonly kinds: Uint8Array;
  private readonly stamp: Stamp;
  private readonly lu: LU;
  private readonly xNew: Float64Array;
  private readonly scratch: Float64Array;
  private readonly nonlinear: boolean;
  private readonly live: Device[];
  // Time stepping.
  private h = H_RESTART;
  private sinceJump = 0;
  /** Steps in a row that wouldn't settle, however small. */
  private stuck = 0;
  private readonly stateKinds: ('v' | 'i')[] = [];
  private readonly states: Float64Array;
  private readonly histT = new Float64Array(3);
  private histS: Float64Array;
  private histCount = 0;
  private gshunt = 0;
  // Frame accumulators.
  private readonly legI: Float64Array;
  private readonly accI: Float64Array;
  private readonly accP: Float64Array;
  private readonly accV: Float64Array;
  private readonly accLow: Float64Array;
  private readonly accHigh: Float64Array;
  private accT = 0;

  constructor(netlist: Netlist, options: SimOptions = {}) {
    this.netlist = netlist;
    this.opts = {
      hmax: options.hmax ?? 5e-3,
      hmin: options.hmin ?? 1e-11,
      lteRel: options.lteRel ?? 5e-4,
    };
    let size = netlist.nodeCount;
    const kinds: number[] = new Array<number>(size).fill(0);
    const alloc: Alloc = {
      node: () => {
        kinds.push(0);
        return size++;
      },
      branch: () => {
        kinds.push(1);
        return size++;
      },
      state: (kind) => {
        this.stateKinds.push(kind);
        return this.stateKinds.length - 1;
      },
    };
    const emit = (e: DeviceEvent) => this.events.push(e);
    this.devices = netlist.parts.map((part) => {
      const nodes = part.legs.map((l) => netlist.nets[l.net]!.node);
      const d = createDevice(part, nodes, emit);
      d?.setup(alloc);
      return d;
    });
    this.live = this.devices.filter((d): d is Device => !!d);
    this.nonlinear = this.live.some((d) => d.nonlinear);
    this.size = size;
    this.kinds = Uint8Array.from(kinds);
    this.x = new Float64Array(size);
    this.xNew = new Float64Array(size);
    this.scratch = new Float64Array(size);
    this.stamp = new Stamp(size);
    this.lu = new LU(size);
    this.states = new Float64Array(this.stateKinds.length);
    this.histS = new Float64Array(3 * this.stateKinds.length);
    this.legI = new Float64Array(netlist.legCount);
    this.accI = new Float64Array(netlist.legCount);
    this.accP = new Float64Array(netlist.parts.length);
    this.accV = new Float64Array(netlist.nets.length);
    this.accLow = new Float64Array(netlist.nets.length).fill(Infinity);
    this.accHigh = new Float64Array(netlist.nets.length).fill(-Infinity);
    if (options.pace) this.pace(options.pace);
    if (options.carry) this.adopt(options.carry);
  }

  // ---------------------------------------------------------------- solving

  /**
   * Newton-Raphson at one point in time, starting from the guess in `xNew` and leaving the
   * answer there. Returns false when it doesn't settle (or the matrix is singular).
   */
  private newton(info: StepInfo, maxIter: number): boolean {
    const { stamp, size } = this;
    const nodeCount = this.netlist.nodeCount;
    let x = this.xNew;
    let y = this.scratch;
    for (let it = 0; it < maxIter; it++) {
      this.stats.iterations++;
      stamp.reset(x, info);
      for (const d of this.live) d.stamp(stamp);
      // Every node leaks a tiny bit to 0 V, so floating nets still have an answer.
      for (let k = 0; k < nodeCount; k++) stamp.A[k * size + k]! += stamp.gmin + this.gshunt;
      if (!this.lu.factor(stamp.A)) {
        this.singular();
        return false;
      }
      this.lu.solve(stamp.b, y);
      let ok = !stamp.limited && (it > 0 || !this.nonlinear);
      for (let k = 0; k < size; k++) {
        const a = y[k]!;
        if (!Number.isFinite(a)) return false;
        if (!ok) continue;
        const b = x[k]!;
        const tol = 1e-4 * Math.max(Math.abs(a), Math.abs(b)) + (this.kinds[k] ? 1e-9 : 1e-6);
        if (Math.abs(a - b) > tol) ok = this.kinds[k] === 0 && this.balanced(k, x, y);
      }
      [x, y] = [y, x];
      if (ok || !this.nonlinear) {
        if (x !== this.xNew) this.xNew.set(x);
        return true;
      }
    }
    if (x !== this.xNew) this.xNew.set(x);
    return false;
  }

  /**
   * Whether the currents at a node balanced already, before the guess moved from `x` to `y`.
   * A node that hangs on next to nothing (a loose leg, a base that isn't connected) can't be
   * pinned down to the last millivolt: rounding in the big currents around it moves it about.
   */
  private balanced(node: number, x: Float64Array, y: Float64Array): boolean {
    const { A } = this.stamp;
    let amps = 0;
    for (let k = 0, i = node * this.size; k < this.size; k++, i++) amps += A[i]! * (y[k]! - x[k]!);
    return Math.abs(amps) < BALANCED;
  }

  private singular(): void {
    if (this.solverDiagnostics.some((d) => d.code === 'singular')) return;
    this.solverDiagnostics.push({
      code: 'singular',
      severity: 'error',
      title: 'The circuit has no single answer',
      detail:
        'Two perfect voltage sources are fighting, or a loop has no resistance at all, so the voltages could be anything.',
      fix: 'Look for batteries wired straight into each other.',
      time: this.t,
    });
  }

  /**
   * The steady state (DC operating point): what the circuit settles to with capacitors
   * charged and currents steady. Falls back on gmin stepping and source stepping when plain
   * Newton-Raphson can't find it.
   */
  dcOp(): boolean {
    const info: StepInfo = { h: 0, method: 'be', t: this.t, dc: true };
    for (const d of this.live) d.begin(info);
    this.xNew.set(this.x);
    let ok = this.newton(info, NEWTON_DC);
    if (!ok) ok = this.gminStepping(info);
    if (!ok) ok = this.sourceStepping(info);
    if (ok) {
      this.x.set(this.xNew);
      for (const d of this.live) d.accept(this.x, info);
      this.jump();
    }
    return ok;
  }

  /** Solve with a big leak from every node to 0 V, then shrink the leak away. */
  private gminStepping(info: StepInfo): boolean {
    this.xNew.set(this.x);
    let ok = false;
    for (let g = 1e-2; g >= 1e-13; g /= 10) {
      this.gshunt = g;
      ok = this.newton(info, NEWTON_DC);
      if (!ok) break;
    }
    this.gshunt = 0;
    return ok && this.newton(info, NEWTON_DC);
  }

  /** Solve with every source turned down, then turn them up a little at a time. */
  private sourceStepping(info: StepInfo): boolean {
    this.xNew.fill(0);
    let scale = 0;
    let step = 0.1;
    const keep = new Float64Array(this.size);
    while (scale < 1) {
      const next = Math.min(1, scale + step);
      this.stamp.srcScale = next;
      keep.set(this.xNew);
      if (this.newton(info, NEWTON_DC)) {
        scale = next;
        step = Math.min(0.5, step * 1.5);
      } else {
        this.xNew.set(keep);
        step /= 4;
        if (step < 1e-4) break;
      }
    }
    this.stamp.srcScale = 1;
    return scale >= 1;
  }

  // ---------------------------------------------------------------- time

  /** Forget history: restart with small steps, the first few of them backward Euler. */
  jump(): void {
    this.sinceJump = 0;
    this.histCount = 0;
    this.h = H_RESTART;
  }

  /** Take one time step (its size is the simulator's own choice). */
  step(): void {
    this.advance();
    this.goal = Math.max(this.goal, this.t);
  }

  /**
   * Run until `dt` more seconds have passed. Steps are never cut short to land on the
   * goal: any overshoot is taken off the next call, so the steps (and the answers) are the
   * same however the time is chopped up.
   */
  run(dt: number): void {
    this.goal += dt;
    while (this.t < this.goal) this.advance();
  }

  private advance(): void {
    const { hmin, hmax } = this.opts;
    let limit = hmax;
    let tBreak = Infinity;
    for (const d of this.live) {
      limit = Math.min(limit, d.maxStep());
      tBreak = Math.min(tBreak, d.nextBreak(this.t));
    }
    let h = Math.max(hmin, Math.min(this.h, limit));
    let atBreak = false;
    if (tBreak - this.t <= h * (1 + 1e-9)) {
      h = Math.max(hmin, tBreak - this.t);
      atBreak = true;
    }
    let ratio: number;
    let info: StepInfo;
    for (;;) {
      info = { h, method: this.sinceJump < EULER_STEPS ? 'be' : 'tr', t: this.t + h, dc: false };
      for (const d of this.live) d.begin(info);
      this.xNew.set(this.x);
      if (this.newton(info, NEWTON_TRAN)) this.stuck = 0;
      else {
        if (h > hmin * 1.5 && this.stuck < PATIENCE) {
          h = Math.max(hmin, h / 8);
          atBreak = false;
          // Backward Euler is sturdier, but its error goes unchecked: just the one step.
          this.sinceJump = Math.min(this.sinceJump, EULER_STEPS - 1);
          this.stats.rejected++;
          continue;
        }
        // Even the smallest step won't settle: try harder, else hold the last answer. When that
        // keeps happening, the steps grow again: time must never stand still.
        this.stuck++;
        if (!this.gminStepping(info)) {
          this.xNew.set(this.x);
          this.stats.struggles++;
          this.struggling();
        }
      }
      ratio = info.method === 'tr' ? this.lteRatio(h) : 0;
      if (ratio > 1 && h > hmin * 1.5) {
        h = Math.max(hmin, h * Math.max(0.2, 0.9 * ratio ** (-1 / 3)));
        atBreak = false;
        this.stats.rejected++;
        continue;
      }
      break;
    }
    this.commit(h);
    let jumped = atBreak;
    const before = this.events.length;
    for (const d of this.live) if (d.accept(this.x, info)) jumped = true;
    this.remember(before);
    this.stats.steps++;
    this.stats.h = h;
    if (jumped) {
      this.jump();
      return;
    }
    this.sinceJump++;
    this.pushHistory();
    const grow = ratio > 0 ? Math.min(2, 0.9 * ratio ** (-1 / 3)) : 2;
    this.h = Math.min(hmax, h * Math.max(0.3, grow));
  }

  /** Keep the moment with anything that just broke, to explain it later. */
  private remember(from: number): void {
    let moment: Moment | undefined;
    for (let i = from; i < this.events.length; i++) {
      const e = this.events[i]!;
      // The leg currents are still those of the step that did it, from just before it broke.
      if (e.kind === 'damage') e.moment = moment ??= { ...this.carry(), amps: this.legI.slice() };
    }
  }

  /** This moment, frozen. */
  moment(): Moment {
    this.netlist.parts.forEach((p, i) => this.devices[i]?.legCurrents(this.x, this.legI, p.legBase));
    return { ...this.carry(), amps: this.legI.slice() };
  }

  /**
   * Solve for this very instant: every capacitor keeps its charge and every coil its
   * current, and nothing moves on. Leaves the answer in `x`. False when there is none.
   */
  instant(): boolean {
    const info: StepInfo = { h: H_INSTANT, method: 'be', t: this.t, dc: false };
    for (const d of this.live) d.begin(info);
    this.xNew.set(this.x);
    if (!this.newton(info, NEWTON_DC) && !this.gminStepping(info)) return false;
    this.x.set(this.xNew);
    return true;
  }

  private struggling(): void {
    if (this.solverDiagnostics.some((d) => d.code === 'solver-struggling')) return;
    this.solverDiagnostics.push({
      code: 'solver-struggling',
      severity: 'warning',
      title: 'The simulator is struggling',
      detail:
        'Part of this circuit changes so violently that the solver cannot pin it down, so the numbers may be rough for a moment.',
      fix: 'Look for parts driven far beyond their ratings, or loops with no resistance.',
      time: this.t,
    });
  }

  /** Estimated local error of the step just solved, as a fraction of what's allowed. */
  private lteRatio(h: number): number {
    const n = this.stateKinds.length;
    if (!n || this.histCount < 3) return 0;
    for (const d of this.live) d.readStates(this.xNew, this.states);
    const t0 = this.histT[0]!;
    const t1 = this.histT[1]!;
    const t2 = this.histT[2]!;
    const t = t0 + h;
    // Quadratic extrapolation through the last three accepted points.
    const l0 = ((t - t1) * (t - t2)) / ((t0 - t1) * (t0 - t2));
    const l1 = ((t - t0) * (t - t2)) / ((t1 - t0) * (t1 - t2));
    const l2 = ((t - t0) * (t - t1)) / ((t2 - t0) * (t2 - t1));
    const denom = (h * (t - t1) * (t - t2)) / 6;
    const scale = (h * h * h) / 12 / denom;
    let worst = 0;
    for (let k = 0; k < n; k++) {
      const s0 = this.histS[k]!;
      const pred = l0 * s0 + l1 * this.histS[n + k]! + l2 * this.histS[2 * n + k]!;
      const val = this.states[k]!;
      const lte = Math.abs(val - pred) * scale;
      const tol =
        this.opts.lteRel * Math.max(Math.abs(val), Math.abs(s0)) + (this.stateKinds[k] === 'v' ? 1e-5 : 1e-8);
      worst = Math.max(worst, lte / tol);
    }
    return worst;
  }

  private pushHistory(): void {
    const n = this.stateKinds.length;
    if (!n) return;
    for (const d of this.live) d.readStates(this.x, this.states);
    // Newest first: shift the older two back.
    this.histS.copyWithin(2 * n, n, 2 * n);
    this.histS.copyWithin(n, 0, n);
    this.histS.set(this.states, 0);
    this.histT[2] = this.histT[1]!;
    this.histT[1] = this.histT[0]!;
    this.histT[0] = this.t;
    this.histCount = Math.min(3, this.histCount + 1);
  }

  /** Accept the solved step: advance time and add it to the frame averages. */
  private commit(h: number): void {
    this.x.set(this.xNew);
    this.t += h;
    const nl = this.netlist;
    this.devices.forEach((d, i) => {
      if (!d) return;
      const part = nl.parts[i]!;
      d.legCurrents(this.x, this.legI, part.legBase);
      this.accP[i]! += d.heat(this.x) * h;
    });
    for (let k = 0; k < this.legI.length; k++) this.accI[k]! += this.legI[k]! * h;
    nl.nets.forEach((net, k) => {
      if (net.node < 0) return;
      const u = this.x[net.node]!;
      this.accV[k]! += u * h;
      if (u < this.accLow[k]!) this.accLow[k] = u;
      if (u > this.accHigh[k]!) this.accHigh[k] = u;
    });
    this.accT += h;
  }

  // ---------------------------------------------------------------- inputs

  /** New properties for a part while running. False when the circuit must be rebuilt. */
  setProps(id: string, props: Props): boolean {
    const i = this.netlist.partIndex.get(id);
    const d = i === undefined ? null : this.devices[i];
    if (!d) return i !== undefined;
    const ok = d.setProps(props);
    if (ok) this.jump();
    return ok;
  }

  /** How much simulated time goes by between two frames on the display. */
  pace(seconds: number): void {
    for (const d of this.live) d.pace = seconds;
  }

  /** A momentary input (pressing a button). */
  input(id: string, value: number): void {
    const i = this.netlist.partIndex.get(id);
    const d = i === undefined ? null : this.devices[i];
    if (!d) return;
    d.input(value);
    this.jump();
  }

  // ---------------------------------------------------------------- reading

  /** Voltage of a net right now (NaN when nothing in it is connected to a part). */
  netVoltage(net: number): number {
    const n = this.netlist.nets[net];
    if (!n || n.node === -2) return NaN;
    return n.node >= 0 ? this.x[n.node]! : 0;
  }

  /** Voltage at a part's leg. */
  legVoltage(partId: string, leg: string): number {
    const part = this.netlist.parts[this.netlist.partIndex.get(partId) ?? -1];
    const l = part?.legs.find((q) => q.name === leg);
    return l ? this.netVoltage(l.net) : NaN;
  }

  /** Current flowing into a part through one of its legs, right now. */
  legCurrent(partId: string, leg: string): number {
    const i = this.netlist.partIndex.get(partId);
    if (i === undefined) return NaN;
    const part = this.netlist.parts[i]!;
    const li = part.legs.findIndex((q) => q.name === leg);
    const d = this.devices[i];
    if (li < 0 || !d) return 0;
    const out = new Float64Array(part.legs.length);
    d.legCurrents(this.x, out, 0);
    return out[li]!;
  }

  device(partId: string): Device | null {
    const i = this.netlist.partIndex.get(partId);
    return i === undefined ? null : (this.devices[i] ?? null);
  }

  readouts(partId: string): Readouts {
    return this.device(partId)?.read(this.x) ?? {};
  }

  /**
   * The circuit was changed: whatever was wrong has to show itself again. Every part looks
   * anew at how hard it is being pushed, and the solver forgets its complaints.
   */
  recheck(): void {
    this.solverDiagnostics.length = 0;
    for (const d of this.live) d.recheck();
  }

  /** How hard every part is being pushed right now. */
  strains(): { device: Device; strain: Strain }[] {
    return this.live.flatMap((device) => device.strains(this.x).map((strain) => ({ device, strain })));
  }

  /** Everything the bench draws, averaged since the last frame; then start averaging anew. */
  frame(): SimFrame {
    const nl = this.netlist;
    const v = new Float64Array(nl.nets.length);
    const vAvg = new Float64Array(nl.nets.length);
    const vLow = new Float64Array(nl.nets.length);
    const vHigh = new Float64Array(nl.nets.length);
    nl.nets.forEach(({ node }, k) => {
      v[k] = this.netVoltage(k);
      const some = this.accT > 0 && node >= 0;
      vAvg[k] = some ? this.accV[k]! / this.accT : v[k]!;
      vLow[k] = some ? this.accLow[k]! : v[k]!;
      vHigh[k] = some ? this.accHigh[k]! : v[k]!;
    });
    let i: Float64Array;
    const p = new Float64Array(nl.parts.length);
    if (this.accT > 0) {
      i = this.accI.map((a) => a / this.accT);
      for (let k = 0; k < p.length; k++) p[k] = this.accP[k]! / this.accT;
    } else {
      i = new Float64Array(nl.legCount);
      this.devices.forEach((d, k) => {
        if (!d) return;
        d.legCurrents(this.x, i, nl.parts[k]!.legBase);
        p[k] = d.heat(this.x);
      });
    }
    const readouts: Record<string, Readouts> = {};
    const traces: Record<string, Trace> = {};
    for (const d of this.live) {
      const r = d.read(this.x);
      if (Object.keys(r).length) readouts[d.id] = r;
      const trace = d.trace();
      if (trace) traces[d.id] = trace;
    }
    this.forgetFrame();
    return { t: this.t, v, vAvg, vLow, vHigh, i, p, readouts, traces };
  }

  /** Start averaging anew. */
  private forgetFrame(): void {
    this.accI.fill(0);
    this.accP.fill(0);
    this.accV.fill(0);
    this.accLow.fill(Infinity);
    this.accHigh.fill(-Infinity);
    this.accT = 0;
  }

  /** Take (and clear) what happened since last time. */
  takeEvents(): DeviceEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  // ---------------------------------------------------------------- state

  snapshot(): SimSnapshot {
    return {
      t: this.t,
      goal: this.goal,
      x: this.x.slice(),
      h: this.h,
      sinceJump: this.sinceJump,
      stuck: this.stuck,
      histT: this.histT.slice(),
      histS: this.histS.slice(),
      histCount: this.histCount,
      devices: this.devices.map((d) => d?.snapshot() ?? []),
    };
  }

  restore(s: SimSnapshot): void {
    this.t = s.t;
    this.goal = s.goal;
    this.x.set(s.x);
    this.h = s.h;
    this.sinceJump = s.sinceJump;
    this.stuck = s.stuck;
    this.histT.set(s.histT);
    this.histS.set(s.histS);
    this.histCount = s.histCount;
    this.devices.forEach((d, i) => d?.restore(s.devices[i]!, true));
    this.forgetFrame();
    this.events = [];
  }

  /** State worth keeping when the circuit is rebuilt (charges, speeds, battery levels). */
  carry(): Carry {
    const parts = new Map<string, { type: string; data: number[] }>();
    this.devices.forEach((d, i) => {
      if (d) parts.set(d.id, { type: this.netlist.parts[i]!.type, data: d.snapshot() });
    });
    return { t: this.t, parts };
  }

  private adopt(c: Carry): void {
    this.t = this.goal = c.t;
    for (const d of this.live) {
      const saved = c.parts.get(d.id);
      if (saved && saved.type === d.type) d.restore(saved.data, false);
    }
    this.jump();
  }
}
