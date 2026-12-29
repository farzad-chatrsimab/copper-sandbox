/**
 * The simulation runner: owns the {@link Simulator}, keeps it in step with the circuit being
 * edited (carrying charges and speeds across edits), advances simulated time against the
 * real clock, records a rewind timeline and sends frames to the UI.
 *
 * Pure TypeScript with no DOM or timers of its own: a host calls {@link tick} with how much
 * real time passed. That keeps it deterministic and testable.
 */
import { cloneCircuit } from '../circuit';
import { explainDamage, Monitor } from '../diagnose';
import { compileNetlist, type Netlist } from '../netlist';
import { PART_DEFS } from '../parts/defs';
import { Simulator, type Carry, type SimSnapshot } from '../sim/simulator';
import type { Circuit, Props } from '../types';
import {
  SPEEDS,
  type BenchEvent,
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

/** How far to look ahead (s) to see what a change does while paused. */
const PEEK = 1e-4;

/** Frames a second at most: how much simulated time one stands for depends on the speed. */
const FRAMES = 30;

interface Snap {
  time: number;
  snap: SimSnapshot;
}

/** A part's properties without those that only change how a reading is shown. */
function electrical(type: string, props: Props): string {
  const views = PART_DEFS[type]?.props.filter((p) => p.view).map((p) => p.key) ?? [];
  return JSON.stringify(props, (key, value: unknown) => (views.includes(key) ? undefined : value));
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
  /** The last picture sent of every oscilloscope. */
  private pictures = new Map<string, number>();
  /** Buttons held down, so a rebuilt simulator has them held too. */
  private inputs = new Map<string, number>();
  /** Warns about parts being pushed too hard. */
  private readonly monitor = new Monitor();
  /** The solver's complaints and the number of problems that were last sent. */
  private solverKey = '';
  private reported = 0;
  /** Counts what broke (or was undone by rewinding); see `seen` in the protocol. */
  private seq = 0;
  /** Changes of that kind the UI may not have heard of yet. */
  private unseen: { seq: number; part: string; props: Props }[] = [];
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
        this.load(cmd.circuit, cmd.version, !!cmd.fresh, cmd.seen ?? Infinity);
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
        this.sim = this.build(compileNetlist(this.circuit));
        this.forgetProblems();
        this.resetTimeline();
        this.frame(true);
        return;
      case 'speed':
        this.speed = Math.min(SPEEDS.at(-1)!, Math.max(SPEEDS[0]!, cmd.speed));
        this.sim?.pace(this.speed / FRAMES);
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

  private build(netlist: Netlist, carry?: Carry): Simulator {
    return new Simulator(netlist, { pace: this.speed / FRAMES, ...(carry ? { carry } : {}) });
  }

  /**
   * Take a new version of the circuit. Moving things around changes nothing electrical;
   * property tweaks are applied live; anything else rebuilds the simulator and carries the
   * running state across, so editing never forces a restart.
   */
  private load(circuit: Circuit, version: number, fresh: boolean, seen: number): void {
    const before = this.circuit;
    this.version = version;
    this.circuit = cloneCircuit(circuit);
    // What broke while this circuit was on its way here is still broken.
    this.unseen = fresh ? [] : this.unseen.filter((u) => u.seq > seen);
    for (const u of this.unseen) this.mark(u.part, u.props);
    const netlist = compileNetlist(this.circuit);
    if (!this.sim || fresh || !before) {
      this.inputs.clear();
      this.sim = this.build(netlist);
      this.forgetProblems();
      this.resetTimeline();
      if (fresh) this.running = false;
      return;
    }
    if (netlist.signature === this.sim.netlist.signature) {
      const old = new Map(before.parts.map((p) => [p.id, p]));
      let tweaked = false;
      let ok = true;
      for (const part of this.circuit.parts) {
        const prev = old.get(part.id);
        if (!prev || electrical(part.type, prev.props) === electrical(part.type, part.props)) continue;
        tweaked = true;
        const props = netlist.parts[netlist.partIndex.get(part.id) ?? -1]?.props ?? part.props;
        if (!this.sim.setProps(part.id, props)) ok = false;
      }
      if (ok) {
        // Nothing electrical changed: the history (and the future, when rewound) still holds.
        if (!tweaked) return;
        this.leaveRewind();
        this.recheck(netlist);
        return;
      }
    }
    this.sim = this.build(netlist, this.sim.carry());
    for (const [id, v] of this.inputs) this.sim.input(id, v);
    this.goal = this.sim.t;
    // Snapshots belong to the old circuit: the history starts again from here.
    this.resetTimeline();
    this.recheck(netlist);
  }

  /** The circuit works differently now: see which warnings still hold. */
  private recheck(netlist: Netlist): void {
    const sim = this.sim!;
    sim.recheck();
    this.monitor.refresh();
    if (this.running) return;
    // Paused, nothing would show itself: let a copy run on for an instant and look at that.
    const copy = this.build(netlist, sim.carry());
    for (const [id, v] of this.inputs) copy.input(id, v);
    copy.recheck();
    copy.run(PEEK);
    this.report(copy, true);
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

  /** Pass on sounds, what broke (and why), and how the rest is coping. */
  private afterRun(): void {
    const sim = this.sim;
    if (!sim) return;
    const events = sim.takeEvents().map((e): BenchEvent => {
      if (e.kind === 'sound') return e;
      // Keep our circuit copy in step, so the UI writing the damage back is not a change.
      this.mark(e.part, e.props);
      this.unseen.push({ seq: ++this.seq, part: e.part, props: e.props });
      const diagnostic = explainDamage(sim, e);
      return { kind: 'damage', part: e.part, props: e.props, diagnostic, seq: this.seq };
    });
    if (events.length) this.emit({ type: 'events', events });
    this.report();
  }

  /** Write a part's condition into our copy of the circuit. */
  private mark(id: string, props: Props): void {
    const part = this.circuit?.parts.find((p) => p.id === id);
    if (part) part.props = { ...part.props, ...props };
  }

  /**
   * Send the problems right now, if they are not what was sent last. `final`: time stands
   * still, so there is no waiting to see how things develop.
   */
  private report(sim = this.sim, final = false): void {
    if (!sim) return;
    const changed = this.monitor.look(sim, final);
    const key = sim.solverDiagnostics.map((d) => d.code).join(',');
    if (!changed && key === this.solverKey) return;
    this.solverKey = key;
    const diagnostics = [...sim.solverDiagnostics, ...this.monitor.list].map((d) => ({ ...d }));
    this.reported = diagnostics.length;
    this.emit({ type: 'diagnostics', diagnostics });
  }

  /** Starting over: whatever was wrong is history. */
  private forgetProblems(): void {
    this.monitor.clear();
    this.solverKey = '';
    if (this.reported) this.emit({ type: 'diagnostics', diagnostics: [] });
    this.reported = 0;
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
    this.matchParts();
    this.monitor.refresh();
    this.report(sim, true);
    this.frame(true);
  }

  /** After jumping in time: what was still whole then is whole again (and the other way round). */
  private matchParts(): void {
    const parts: { id: string; props: Props }[] = [];
    for (const part of this.circuit?.parts ?? []) {
      const d = this.sim?.device(part.id);
      if (!d) continue;
      const props = d.wreckage();
      // (A mark that isn't there means the same as an empty one.)
      if (Object.entries(props).every(([k, v]) => (part.props[k] || 0) === (v || 0))) continue;
      parts.push({ id: part.id, props });
    }
    if (!parts.length) return;
    const seq = ++this.seq;
    for (const p of parts) {
      this.mark(p.id, p.props);
      this.unseen.push({ seq, part: p.id, props: p.props });
    }
    this.emit({ type: 'parts', parts, seq });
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
    const frame = sim.frame();
    // A picture that was sent already is still on the screen.
    for (const [id, { seq }] of Object.entries(frame.traces)) {
      if (!full && this.pictures.get(id) === seq) delete frame.traces[id];
      this.pictures.set(id, seq);
    }
    this.emit({ type: 'frame', frame, status: this.status(), full });
  }
}
