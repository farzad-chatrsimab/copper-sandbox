/**
 * The live simulation, as reactive state. Switching the bench on sends the circuit to the
 * simulation worker; after that every edit goes along too, and the runner applies it
 * without a restart (property changes live, rewiring by rebuilding and carrying charges
 * and speeds across). About 30 frames a second come back: the voltage of every net, the
 * current in every leg, the heat in every part and readings such as a motor's speed. The
 * canvas, the inspector and the run bar show them.
 */
import { untrack } from 'svelte';
import { sfx, type SfxName } from '../../audio/sfx';
import {
  compileNetlist,
  type DeviceEvent,
  type Diagnostic,
  type Netlist,
  type PartInstance,
  type Props,
  type RunnerCommand,
  type RunnerEvent,
  type TimelineInfo,
} from '../../engine';
import { SyncHost, WorkerHost, type SimHost } from '../../engine/session/host';
import { benchSound } from '../../audio/bench';
import { liveFrame, type LiveFrame } from '../bench/live';
import { doc } from './doc.svelte';
import { settings } from './settings.svelte';
import { toast } from './toast.svelte';

export type { LiveFrame };

export const NO_TIMELINE: TimelineInfo = { count: 0, index: -1, start: 0, end: 0 };

/** Things that happen while running and are worth a sound (at most this often each, ms). */
const SOUND_GAP = 70;

class SimSession {
  /** The bench is switched on. */
  powered = $state(false);
  /** Time is passing (powered and not paused). */
  running = $state(false);
  /** Requested speed: simulated seconds per real second. */
  speed = $state(1);
  /** Measured speed (lower than asked when the solver can't keep up). */
  actualSpeed = $state(0);
  /** Simulated time since power on (seconds). */
  time = $state(0);
  timeline = $state.raw<TimelineInfo>(NO_TIMELINE);
  /** The latest frame (null while switched off). */
  live = $state.raw<LiveFrame | null>(null);
  /** Problems the solver ran into while running. */
  runtime = $state.raw<Diagnostic[]>([]);
  /** What broke since power on (a fuse blew), newest last. */
  damage = $state.raw<Diagnostic[]>([]);
  /** Push buttons held down right now. */
  held = $state.raw<ReadonlySet<string>>(new Set());

  host: SimHost | null = null;
  private stopEffects: (() => void) | null = null;
  /** Netlists of the versions sent to the runner, until a frame of a newer one arrives. */
  private netlists = new Map<number, Netlist>();
  private loads = -1;
  private sendTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSound = new Map<string, number>();

  /** Follow the document (call once the workbench is on screen). Safe to call twice. */
  start(): void {
    if (this.stopEffects) return;
    this.loads = doc.loads;
    this.stopEffects = $effect.root(() => {
      $effect(() => {
        void doc.version;
        const loads = doc.loads;
        untrack(() => this.follow(loads));
      });
    });
  }

  /** Switch off and let go of the worker (leaving the workbench). */
  stop(): void {
    this.powerOff(false);
    this.stopEffects?.();
    this.stopEffects = null;
    this.host?.close();
    this.host = null;
  }

  // ------------------------------------------------------------ power and time

  powerOn(): void {
    if (this.powered) return;
    if (!this.ensureHost()) return;
    this.powered = true;
    this.damage = [];
    this.runtime = [];
    this.sendCircuit(true);
    this.send({ type: 'speed', speed: this.speed });
    this.send({ type: 'run' });
    sfx.unlock();
    sfx.play('powerOn');
  }

  powerOff(sound = true): void {
    if (this.sendTimer) clearTimeout(this.sendTimer);
    this.sendTimer = null;
    if (!this.powered) return;
    this.powered = false;
    this.send({ type: 'pause' });
    for (const id of this.held) this.send({ type: 'input', id, value: 0 });
    this.held = new Set();
    this.running = false;
    this.live = null;
    this.time = 0;
    this.actualSpeed = 0;
    this.timeline = NO_TIMELINE;
    this.runtime = [];
    this.netlists.clear();
    benchSound.update(0);
    if (sound) sfx.play('powerOff');
  }

  togglePower(): void {
    if (this.powered) this.powerOff();
    else this.powerOn();
  }

  /** Pause or carry on (switching on first if needed). */
  toggleRun(): void {
    if (!this.powered) this.powerOn();
    else if (this.running) this.pause();
    else this.resume();
  }

  pause(): void {
    if (!this.powered) return;
    this.send({ type: 'pause' });
    sfx.play('click');
  }

  resume(): void {
    if (!this.powered) return;
    this.send({ type: 'run' });
    sfx.play('click');
  }

  /** Let a little time pass while paused: a frame's worth at the chosen speed. */
  step(): void {
    if (!this.powered) {
      this.powerOn();
      this.send({ type: 'pause' });
      return;
    }
    this.send({ type: 'step', seconds: Math.max(1e-6, this.speed / 30) });
    sfx.play('step');
  }

  stepBack(): void {
    if (!this.powered) return;
    this.send({ type: 'stepBack' });
    sfx.play('undo');
  }

  seek(index: number): void {
    if (!this.powered) return;
    this.send({ type: 'seek', index });
  }

  /** Back to the newest moment (after rewinding). */
  backToNow(): void {
    this.seek(this.timeline.count - 1);
  }

  /** Switch off and on again: capacitors empty, motors still, time back to zero. */
  restart(): void {
    if (!this.powered) {
      this.powerOn();
      return;
    }
    this.damage = [];
    this.send({ type: 'reset' });
    this.send({ type: 'run' });
    sfx.play('powerOff');
    setTimeout(() => sfx.play('powerOn'), 300);
  }

  setSpeed(speed: number): void {
    this.speed = speed;
    if (this.powered) this.send({ type: 'speed', speed });
  }

  // ------------------------------------------------------------ touching the circuit

  /** Hold a push button down, or let go. */
  press(id: string, down: boolean): void {
    if (!this.powered) return;
    if (down === this.held.has(id)) return;
    const next = new Set(this.held);
    if (down) next.add(id);
    else next.delete(id);
    this.held = next;
    this.send({ type: 'input', id, value: down ? 1 : 0 });
    sfx.play(down ? 'click' : 'tick');
  }

  /**
   * Change a part by hand while it runs (flip a switch, turn a knob, shine a light): kept
   * with the circuit, but not an undo step, just like the real thing.
   */
  setLive(id: string, props: Props): void {
    const part = doc.circuit.parts.find((p) => p.id === id);
    if (!part) return;
    part.props = { ...part.props, ...props };
    doc.touchLive();
  }

  part(id: string): PartInstance | undefined {
    return doc.circuit.parts.find((p) => p.id === id);
  }

  // ------------------------------------------------------------ readings

  /** Average current into a leg over the last frame (amps), or null when not running. */
  legCurrent(partId: string, leg: number): number | null {
    const live = this.live;
    if (!live) return null;
    const i = live.netlist.partIndex.get(partId);
    if (i === undefined) return null;
    const p = live.netlist.parts[i]!;
    if (leg >= p.legs.length) return null;
    return live.frame.i[p.legBase + leg] ?? null;
  }

  /** Voltage at a leg (volts against the circuit's 0 V), or null. */
  legVoltage(partId: string, leg: number): number | null {
    const live = this.live;
    if (!live) return null;
    const i = live.netlist.partIndex.get(partId);
    const net = i === undefined ? undefined : live.netlist.parts[i]!.legs[leg]?.net;
    if (net === undefined || net < 0) return null;
    const v = live.frame.vAvg[net];
    return v === undefined || Number.isNaN(v) ? null : v;
  }

  /** Heat in a part over the last frame (watts), or null. */
  power(partId: string): number | null {
    const live = this.live;
    if (!live) return null;
    const i = live.netlist.partIndex.get(partId);
    return i === undefined ? null : (live.frame.p[i] ?? null);
  }

  readouts(partId: string): Record<string, number> | null {
    return this.live?.frame.readouts[partId] ?? null;
  }

  /** Voltage of the net a bench point belongs to, or null. */
  pointVoltage(x: number, y: number): number | null {
    const live = this.live;
    if (!live) return null;
    const net = live.netlist.pointNet.get(`${x},${y}`);
    if (net === undefined) return null;
    const v = live.frame.vAvg[net];
    return v === undefined || Number.isNaN(v) ? null : v;
  }

  // ------------------------------------------------------------ plumbing

  private ensureHost(): boolean {
    if (this.host) return true;
    const onEvent = (e: RunnerEvent) => this.receive(e);
    try {
      this.host =
        typeof Worker !== 'undefined'
          ? new WorkerHost(onEvent, (msg) => this.crashed(msg))
          : new SyncHost(onEvent);
    } catch {
      try {
        this.host = new SyncHost(onEvent);
      } catch (e) {
        toast(`The simulation could not start: ${e instanceof Error ? e.message : String(e)}`, 'error', 6000);
        return false;
      }
    }
    return true;
  }

  private send(cmd: RunnerCommand): void {
    this.host?.send(cmd);
  }

  private follow(loads: number): void {
    if (loads !== this.loads) {
      // A different circuit is on the bench: switch off, as if it were a new bench.
      this.loads = loads;
      this.powerOff(false);
      return;
    }
    if (!this.powered || this.sendTimer) return;
    // Edits come in bursts (a drag sends one per pointer move): send at most one per frame.
    this.sendTimer = setTimeout(() => {
      this.sendTimer = null;
      if (this.powered) this.sendCircuit(false);
    }, 16);
  }

  private sendCircuit(fresh: boolean): void {
    const version = doc.version;
    const netlist = doc.netlist && doc.netlistVersion === version ? doc.netlist : compileNetlist(doc.circuit);
    this.netlists.set(version, netlist);
    this.send({ type: 'circuit', circuit: doc.circuit, version, fresh });
  }

  private receive(e: RunnerEvent): void {
    switch (e.type) {
      case 'frame': {
        const s = e.status;
        if (!this.powered) return;
        this.running = s.running;
        this.actualSpeed = s.actualSpeed;
        this.time = s.time;
        this.timeline = s.timeline;
        const netlist = this.netlists.get(s.version);
        if (!netlist) return;
        for (const v of this.netlists.keys()) if (v < s.version) this.netlists.delete(v);
        this.live = liveFrame(e.frame, netlist);
        this.listen();
        return;
      }
      case 'events':
        this.events(e.events);
        return;
      case 'diagnostics':
        this.runtime = e.diagnostics;
        return;
      case 'error':
        this.running = false;
        toast(`The simulation stopped: ${e.message}`, 'error', 6000);
        return;
    }
  }

  /** Buzzers sound while they are powered. */
  private listen(): void {
    const live = this.live;
    if (!live || !settings.data.sound) {
      benchSound.update(0);
      return;
    }
    let level = 0;
    for (const p of live.netlist.parts) {
      if (p.type !== 'buzzer') continue;
      const amps = live.frame.i[p.legBase] ?? 0;
      // A buzzer starts at a few milliamps and is fully loud at about 25 mA.
      level = Math.max(level, Math.min(1, Math.max(0, (amps - 0.003) / 0.022)));
    }
    benchSound.update(this.running ? level : 0);
  }

  private events(events: DeviceEvent[]): void {
    const now = performance.now();
    for (const e of events) {
      if (e.kind === 'sound') {
        const key = `${e.part}:${e.name}`;
        if (now - (this.lastSound.get(key) ?? -Infinity) < SOUND_GAP) continue;
        this.lastSound.set(key, now);
        sfx.play(e.name as SfxName);
        continue;
      }
      // Damage: the part changed for good (a fuse blew). Keep it with the circuit.
      const part = doc.circuit.parts.find((p) => p.id === e.part);
      if (part) {
        part.props = { ...part.props, ...e.props };
        doc.touchLive();
      }
      this.damage = [...this.damage, e.diagnostic];
      toast(e.diagnostic.title, 'warn', 5000);
    }
  }

  private crashed(message: string): void {
    this.host = null;
    this.powerOff(false);
    toast(`The simulation crashed: ${message}. Switch on again to restart it.`, 'error', 7000);
  }
}

export const sim = new SimSession();
