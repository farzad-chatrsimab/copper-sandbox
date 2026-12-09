/**
 * The simulation runner: owns the {@link Simulator}, keeps it in step with the circuit being
 * edited (carrying charges and speeds across edits), advances simulated time against the
 * real clock, records a rewind timeline and sends frames to the UI.
 *
 * Pure TypeScript with no DOM or timers of its own: a host calls {@link tick} with how much
 * real time passed. That keeps it deterministic and testable.
 */
import { cloneCircuit } from '../circuit';
import { compileNetlist } from '../netlist';
import { Simulator, type SimSnapshot } from '../sim/simulator';
import type { Circuit, Diagnostic } from '../types';
import {
  SPEEDS,
  type RunnerCommand,
  type RunnerEvent,
  type RunnerStatus,
  type TimelineInfo,
} from './protocol';

export interface RunnerOptions {
  /** Take a rewind snapshot this often while running (real milliseconds). */
  snapshotEveryMs?: number;
  /** Most snapshots kept (older ones are dropped). */
  maxSnapshots?: number;
  /** Most real milliseconds spent simulating per tick (keeps the host responsive). */
  sliceMs?: number;
  /** Send a frame at most this often while running (real milliseconds). */
  frameEveryMs?: number;
  /** A clock for measuring real time (performance.now in hosts, fake in tests). */
  now?: () => number;
}

interface Snap {
  time: number;
  snap: SimSnapshot;
}

export class Runner {
  sim: Simulator | null = null;
  private circuit: Circuit | null = null;
  private version = 0;
  private running = false;
  private speed = 1;
  private actualSpeed = 0;
  private stepsPerSecond = 0;
  /** Where simulated time is heading (seconds). */
  private goal = 0;
  private timeline: Snap[] = [];
  /** Index of the snapshot we rewound to (-1 = live). */
  private cursor = -1;
  private sinceSnapshot = 0;
  private sinceFrame = 0;
  /** Buttons held down, so a rebuilt simulator has them held too. */
  private inputs = new Map<string, number>();
  private diagKey = '';
  private readonly opts: Required<RunnerOptions>;

  constructor(
    private readonly emit: (e: RunnerEvent) => void,
    options: RunnerOptions = {},
  ) {
    this.opts = {
      snapshotEveryMs: options.snapshotEveryMs ?? 250,
      maxSnapshots: options.maxSnapshots ?? 240,
      sliceMs: options.sliceMs ?? 12,
      frameEveryMs: options.frameEveryMs ?? 33,
      now: options.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now())),
    };
  }

  get isRunning(): boolean {
    return this.running;
  }

  // ---------------------------------------------------------------- commands

  handle(cmd: RunnerCommand): void {
    try {
      this.dispatch(cmd);
    } catch (e) {
      this.running = false;
      this.emit({ type: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }

  private dispatch(cmd: RunnerCommand): void {
    switch (cmd.type) {
      case 'circuit':
        this.load(cmd.circuit, cmd.version, !!cmd.fresh);
        this.frame(true);
        return;
      case 'run':
        if (!this.sim) return;
        this.leaveRewind();
        this.running = true;
        this.goal = this.sim.t;
        this.frame(false);
        return;
      case 'pause':
        this.running = false;
        this.snapshot(false);
        this.frame(true);
        return;
      case 'step':
        if (!this.sim) return;
        this.running = false;
        this.leaveRewind();
        this.sim.run(Math.max(0, Math.min(10, cmd.seconds)));
        this.afterRun();
        this.snapshot(false);
        this.frame(true);
        return;
      case 'stepBack':
        this.stepBack();
        return;
      case 'seek':
        this.seek(cmd.index);
        return;
      case 'reset':
        if (!this.circuit) return;
        this.inputs.clear();
        this.sim = new Simulator(compileNetlist(this.circuit));
        this.resetTimeline();
        this.frame(true);
        return;
      case 'speed':
        this.speed = Math.min(SPEEDS.at(-1)!, Math.max(SPEEDS[0]!, cmd.speed));
        this.frame(false);
        return;
      case 'input':
        if (cmd.value) this.inputs.set(cmd.id, cmd.value);
        else this.inputs.delete(cmd.id);
        this.leaveRewind();
        this.sim?.input(cmd.id, cmd.value);
        this.frame(false);
        return;
      case 'refresh':
        this.frame(true);
        return;
    }
  }

  // ---------------------------------------------------------------- circuit changes

  /**
   * Take a new version of the circuit. Moving things around changes nothing electrical;
   * property tweaks are applied live; anything else rebuilds the simulator and carries the
   * running state across, so editing never forces a restart.
   */
  private load(circuit: Circuit, version: number, fresh: boolean): void {
    const before = this.circuit;
    this.version = version;
    this.circuit = cloneCircuit(circuit);
    const netlist = compileNetlist(this.circuit);
    if (!this.sim || fresh || !before) {
      this.inputs.clear();
      this.sim = new Simulator(netlist);
      this.resetTimeline();
      if (fresh) this.running = false;
      return;
    }
    if (netlist.signature === this.sim.netlist.signature) {
      const old = new Map(before.parts.map((p) => [p.id, p]));
      let ok = true;
      for (const part of this.circuit.parts) {
        const prev = old.get(part.id);
        if (prev && JSON.stringify(prev.props) !== JSON.stringify(part.props)) {
          if (
            !this.sim.setProps(
              part.id,
              netlist.parts[netlist.partIndex.get(part.id) ?? -1]?.props ?? part.props,
            )
          )
            ok = false;
        }
      }
      if (ok) {
        this.leaveRewind();
        return;
      }
    }
    const carry = this.sim.carry();
    this.sim = new Simulator(netlist, { carry });
    for (const [id, v] of this.inputs) this.sim.input(id, v);
    this.goal = this.sim.t;
    // Snapshots belong to the old circuit: the history starts again from here.
    this.resetTimeline();
  }

  // ---------------------------------------------------------------- time

  /** Let `wallMs` of real time pass. */
  tick(wallMs: number): void {
    const sim = this.sim;
    if (!sim || !this.running) return;
    try {
      const start = this.opts.now();
      const t0 = sim.t;
      const steps0 = sim.stats.steps;
      this.goal += (wallMs / 1000) * this.speed;
      while (sim.t < this.goal) {
        sim.step();
        if (this.opts.now() - start >= this.opts.sliceMs) {
          // Can't keep up: run as fast as we can without building a backlog.
          this.goal = sim.t;
          break;
        }
      }
      this.afterRun();
      const secs = wallMs / 1000;
      if (secs > 0) {
        const instant = (sim.t - t0) / secs;
        this.actualSpeed = this.actualSpeed ? this.actualSpeed * 0.8 + instant * 0.2 : instant;
        const sps = (sim.stats.steps - steps0) / secs;
        this.stepsPerSecond = this.stepsPerSecond ? this.stepsPerSecond * 0.8 + sps * 0.2 : sps;
      }
      this.sinceSnapshot += wallMs;
      if (this.sinceSnapshot >= this.opts.snapshotEveryMs) this.snapshot(false);
      this.sinceFrame += wallMs;
      if (this.sinceFrame >= this.opts.frameEveryMs) this.frame(false);
    } catch (e) {
      this.running = false;
      this.emit({ type: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }

  /** Pass on sounds, damage and solver trouble. */
  private afterRun(): void {
    const sim = this.sim;
    if (!sim) return;
    const events = sim.takeEvents();
    if (events.length) {
      // Keep our circuit copy in step, so the UI writing the damage back is not a change.
      for (const e of events) {
        if (e.kind !== 'damage') continue;
        const part = this.circuit?.parts.find((p) => p.id === e.part);
        if (part) part.props = { ...part.props, ...e.props };
      }
      this.emit({ type: 'events', events });
    }
    this.diagnostics(sim.solverDiagnostics);
  }

  private diagnostics(list: Diagnostic[]): void {
    const key = list.map((d) => d.code).join(',');
    if (key === this.diagKey) return;
    this.diagKey = key;
    this.emit({ type: 'diagnostics', diagnostics: list.map((d) => ({ ...d })) });
  }

  // ---------------------------------------------------------------- timeline

  private resetTimeline(): void {
    this.timeline = [];
    this.cursor = -1;
    this.sinceSnapshot = 0;
    this.goal = this.sim?.t ?? 0;
    this.snapshot(true);
  }

  /** Record the current state (unless it was just recorded). */
  private snapshot(force: boolean): void {
    const sim = this.sim;
    if (!sim) return;
    this.sinceSnapshot = 0;
    const last = this.timeline[this.timeline.length - 1];
    if (last && last.time === sim.t) {
      if (force) last.snap = sim.snapshot();
      return;
    }
    this.timeline.push({ time: sim.t, snap: sim.snapshot() });
    if (this.timeline.length > this.opts.maxSnapshots) this.timeline.shift();
  }

  /** Continuing from a rewound point forgets the old future. */
  private leaveRewind(): void {
    if (this.cursor < 0) return;
    this.timeline.length = this.cursor + 1;
    this.cursor = -1;
  }

  private seek(index: number): void {
    const sim = this.sim;
    if (!sim || !this.timeline.length) return;
    const i = Math.max(0, Math.min(this.timeline.length - 1, Math.round(index)));
    this.running = false;
    sim.restore(this.timeline[i]!.snap);
    for (const [id, v] of this.inputs) sim.input(id, v);
    this.cursor = i === this.timeline.length - 1 ? -1 : i;
    this.goal = sim.t;
    this.frame(true);
  }

  private stepBack(): void {
    const sim = this.sim;
    if (!sim || !this.timeline.length) return;
    this.running = false;
    const at = this.cursor >= 0 ? this.cursor : this.timeline.length - 1;
    // The newest snapshot may be exactly where we are: then go one further back.
    const target = this.timeline[at]!.time < sim.t ? at : at - 1;
    if (target < 0) return;
    this.seek(target);
  }

  private timelineInfo(): TimelineInfo {
    return {
      count: this.timeline.length,
      index: this.cursor,
      start: this.timeline[0]?.time ?? 0,
      end: this.timeline[this.timeline.length - 1]?.time ?? 0,
    };
  }

  // ---------------------------------------------------------------- output

  status(): RunnerStatus {
    return {
      running: this.running,
      speed: this.speed,
      actualSpeed: this.running ? this.actualSpeed : 0,
      version: this.version,
      time: this.sim?.t ?? 0,
      timeline: this.timelineInfo(),
      stepsPerSecond: this.running ? this.stepsPerSecond : 0,
    };
  }

  private frame(full: boolean): void {
    const sim = this.sim;
    if (!sim) return;
    this.sinceFrame = 0;
    this.emit({ type: 'frame', frame: sim.frame(), status: this.status(), full });
  }
}
