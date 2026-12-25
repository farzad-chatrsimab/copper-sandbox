/**
 * The live simulation, as reactive state. Switching the bench on sends the circuit to the
 * simulation worker; after that every edit goes along too, and the runner applies it
 * without a restart (property changes live, rewiring by rebuilding and carrying charges
 * and speeds across). About 30 frames a second come back: the voltage of every net, the
 * current in every leg, the heat in every part and readings such as a motor's speed. The
 * canvas, the inspector and the run bar show them.
 *
 * What breaks while running is written back to the circuit straight away, so a burnt LED is
 * still burnt after switching off, saving or sharing. Going back in time makes it whole again.
 */
import { untrack } from 'svelte';
import { sfx, type SfxName } from '../../audio/sfx';
import {
  autoset,
  compileNetlist,
  signalOf,
  type BenchEvent,
  type Diagnostic,
  type Netlist,
  type PartInstance,
  type Props,
  type RunnerCommand,
  type RunnerEvent,
  type TimelineInfo,
} from '../../engine';
import { SyncHost, WorkerHost, type SimHost } from '../../engine/session/host';
import { benchSound, type Voice } from '../../audio/bench';
import { joined, liveFrame, type LiveFrame } from '../bench/live';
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
  /** What is wrong at this moment: parts pushed too hard, and trouble the solver ran into. */
  runtime = $state.raw<Diagnostic[]>([]);
  /**
   * Why parts broke, by part: the latest explanation for each, in the order they went. Kept
   * after switching off, and after replacing the part (which can be undone).
   */
  broken = $state.raw<ReadonlyMap<string, Diagnostic>>(new Map());
  /** Push buttons held down right now. */
  held = $state.raw<ReadonlySet<string>>(new Set());

  /** Told when a part breaks, and why (to show a message, a flash). */
  readonly onbreak = new Set<(part: string, why: Diagnostic) => void>();

  host: SimHost | null = null;
  private stopEffects: (() => void) | null = null;
  /** Netlists of the circuits sent to the runner, until a frame of a newer one arrives. */
  private netlists = new Map<number, Netlist>();
  /** Counts the circuits sent to the runner. */
  private sent = 0;
  /** The circuit this run started with: anything older the runner still says is about the last run. */
  private first = 0;
  /** The runner has started on this run. */
  private started = false;
  /** The last breakage (or repair by rewinding) that is in the circuit here: see the protocol. */
  private seen = 0;
  private loads = -1;
  private sendTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSound = new Map<string, number>();

  /** Follow the document (call once the workbench is on screen). Safe to call twice. */
  start(): void {
    if (this.stopEffects) return;
    if (this.loads !== doc.loads) this.broken = new Map();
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
    this.started = false;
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
    benchSound.update([]);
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

  /** Something is connected to a leg of a part. */
  joined(id: string, leg: number): boolean {
    const nl = this.live?.netlist;
    const part = nl?.parts[nl.partIndex.get(id) ?? -1];
    return !!nl && !!part && joined(nl, part, leg);
  }

  /** The settings an oscilloscope needs to show what comes in, or null when nothing does. */
  autoset(id: string): Props | null {
    const r = this.readouts(id);
    const props = autoset(
      this.joined(id, 0) ? signalOf(r, 1) : null,
      this.joined(id, 1) ? signalOf(r, 2) : null,
    );
    return Object.keys(props).length ? props : null;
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
    this.seen = 0;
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
      this.broken = new Map();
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
    const checked = doc.netlistVersion === doc.version ? doc.netlist : null;
    const version = ++this.sent;
    this.netlists.set(version, checked ?? compileNetlist(doc.circuit));
    if (fresh) this.first = version;
    this.send({ type: 'circuit', circuit: doc.circuit, version, fresh, seen: this.seen });
  }

  private receive(e: RunnerEvent): void {
    if (e.type === 'error') {
      this.running = false;
      toast(`The simulation stopped: ${e.message}`, 'error', 6000);
      return;
    }
    // Switched off, or still catching up with what it was sent: this is about the last run.
    if (!this.powered) return;
    if (e.type === 'frame' && e.status.version >= this.first) this.started = true;
    if (!this.started) return;
    switch (e.type) {
      case 'frame': {
        const s = e.status;
        this.running = s.running;
        this.actualSpeed = s.actualSpeed;
        this.time = s.time;
        this.timeline = s.timeline;
        const netlist = this.netlists.get(s.version);
        if (!netlist) return;
        for (const v of this.netlists.keys()) if (v < s.version) this.netlists.delete(v);
        // An oscilloscope only sends a picture when it has a new one.
        if (!e.full) e.frame.traces = { ...this.live?.frame.traces, ...e.frame.traces };
        this.live = liveFrame(e.frame, netlist);
        this.listen();
        return;
      }
      case 'events':
        this.events(e.events);
        return;
      case 'parts':
        // Rewound past a breakage (or forward over it again).
        this.seen = e.seq;
        for (const p of e.parts) this.write(p.id, p.props);
        return;
      case 'diagnostics':
        this.runtime = e.diagnostics;
        return;
    }
  }

  /** Let the circuit be heard: buzzers, speakers and the beep of a multimeter. */
  private listen(): void {
    const { live } = this;
    const voices: Voice[] = [];
    if (live && this.running && settings.data.sound) {
      let buzz = 0;
      for (const p of live.netlist.parts) {
        const r = live.frame.readouts[p.id];
        // A buzzer starts at a few milliamps and is fully loud at about 25 mA.
        if (p.type === 'buzzer') buzz = Math.max(buzz, ((live.frame.i[p.legBase] ?? 0) - 0.003) / 0.022);
        else if (p.type === 'meter' && r?.beep)
          voices.push({ id: p.id, hz: 2700, level: 0.7, wave: 'square' });
        else if (p.type === 'speaker' && r?.hz) {
          // In slow motion a note is lower, and soon too low to hear.
          const square = r.square ?? 0;
          const wave = square > 0.85 ? 'square' : square > 0.64 ? 'sine' : 'triangle';
          // (Half the power sounds a good deal more than half as loud.)
          voices.push({ id: p.id, hz: r.hz * this.speed, level: Math.sqrt(r.loud ?? 0), wave });
        }
      }
      // Real active buzzers sing at a couple of kilohertz; a square wave sounds the part.
      voices.push({ id: 'buzzers', hz: 2300, level: Math.min(1, buzz), wave: 'square' });
    }
    benchSound.update(voices);
  }

  /** The running circuit changed a part for good. Keep that with the circuit. */
  private write(id: string, props: Props): boolean {
    const part = this.part(id);
    if (!part) return false;
    part.props = { ...part.props, ...props };
    doc.touchLive();
    return true;
  }

  private events(events: BenchEvent[]): void {
    const now = performance.now();
    for (const e of events) {
      if (e.kind === 'sound') {
        const key = `${e.part}:${e.name}`;
        if (now - (this.lastSound.get(key) ?? -Infinity) < SOUND_GAP) continue;
        this.lastSound.set(key, now);
        sfx.play(e.name as SfxName);
        continue;
      }
      this.seen = e.seq;
      // It may have been taken off the bench while the news was on its way.
      if (!this.write(e.part, e.props)) continue;
      const broken = new Map(this.broken);
      broken.delete(e.part);
      this.broken = broken.set(e.part, e.diagnostic);
      for (const tell of this.onbreak) tell(e.part, e.diagnostic);
    }
  }

  private crashed(message: string): void {
    this.host = null;
    this.powerOff(false);
    toast(`The simulation crashed: ${message}. Switch on again to restart it.`, 'error', 7000);
  }
}

export const sim = new SimSession();
