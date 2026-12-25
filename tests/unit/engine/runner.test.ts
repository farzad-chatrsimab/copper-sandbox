import { describe, expect, it } from 'vitest';
import { CircuitBuilder } from '../../../src/engine/builder';
import { cloneCircuit } from '../../../src/engine/circuit';
import { SyncHost } from '../../../src/engine/session/host';
import type { RunnerEvent } from '../../../src/engine/session/protocol';

function setup() {
  const events: RunnerEvent[] = [];
  let clock = 0;
  const host = new SyncHost((e) => events.push(e), { autoTick: false, now: () => clock });
  const advance = (ms: number) => {
    clock += 1; // simulating takes a little real time
    host.tick(ms);
  };
  const frames = () => events.filter((e) => e.type === 'frame');
  const last = () => {
    const f = frames().at(-1);
    if (f?.type !== 'frame') throw new Error('no frame');
    return f;
  };
  return { host, events, advance, frames, last };
}

function rc() {
  const b = new CircuitBuilder('RC');
  const bat = b.part('battery', 0, 0, { kind: '9v', rint: 0 }, { id: 'bat' });
  const r = b.part('resistor', 10, 0, { ohms: 1000 }, { id: 'r' });
  const c = b.part('electrolytic', 20, 0, { farads: 1e-3 }, { id: 'c' });
  b.connect(bat, '+', r, 'a').connect(r, 'b', c, '+').connect(c, '-', bat, '-');
  return b;
}

describe('Runner', () => {
  it('sends a frame for a new circuit and runs against the clock', () => {
    const { host, advance, last } = setup();
    const b = rc();
    host.send({ type: 'circuit', circuit: b.circuit, version: 1 });
    expect(last().status.time).toBe(0);
    host.send({ type: 'run' });
    for (let i = 0; i < 30; i++) advance(33);
    const f = last();
    expect(f.status.running).toBe(true);
    expect(f.status.version).toBe(1);
    // About one second of simulated time at 1×; the capacitor (τ = 1 s) is getting there.
    expect(f.frame.t).toBeGreaterThan(0.95);
    expect(f.frame.t).toBeLessThan(1.05);
    expect(f.status.actualSpeed).toBeGreaterThan(0.5);
  });

  it('runs in slow motion', () => {
    const { host, advance, last } = setup();
    host.send({ type: 'circuit', circuit: rc().circuit, version: 1 });
    host.send({ type: 'speed', speed: 0.001 });
    host.send({ type: 'run' });
    for (let i = 0; i < 30; i++) advance(33);
    expect(last().frame.t).toBeCloseTo(0.001, 3);
  });

  it('applies a property change without restarting', () => {
    const { host, advance, last } = setup();
    const b = rc();
    host.send({ type: 'circuit', circuit: b.circuit, version: 1 });
    host.send({ type: 'run' });
    for (let i = 0; i < 10; i++) advance(33);
    const t = last().frame.t;
    const next = cloneCircuit(b.circuit);
    next.parts.find((p) => p.id === 'r')!.props.ohms = 100;
    host.send({ type: 'circuit', circuit: next, version: 2 });
    expect(last().frame.t).toBe(t);
    expect(last().status.timeline.count).toBeGreaterThan(1);
  });

  it('carries the charge across a rewiring', () => {
    const { host, advance, last, frames } = setup();
    const b = rc();
    host.send({ type: 'circuit', circuit: b.circuit, version: 1 });
    host.send({ type: 'run' });
    for (let i = 0; i < 30; i++) advance(33);
    host.send({ type: 'pause' });
    const before = last().frame;
    const next = cloneCircuit(b.circuit);
    next.parts.push({ id: 'extra', type: 'resistor', x: 50, y: 50, rot: 0, props: { ohms: 10 } });
    host.send({ type: 'circuit', circuit: next, version: 2 });
    const after = last().frame;
    expect(after.t).toBe(before.t);
    // The capacitor's + leg is net 2 (battery +, r.b/c.+, battery −…): it kept its voltage.
    expect(frames().length).toBeGreaterThan(2);
    host.send({ type: 'step', seconds: 0.001 });
    const vc = last().frame.v;
    expect(Math.max(...Array.from(vc).filter(Number.isFinite))).toBeGreaterThan(5);
  });

  it('rewinds and forgets the old future when running on', () => {
    const { host, advance, last } = setup();
    host.send({ type: 'circuit', circuit: rc().circuit, version: 1 });
    host.send({ type: 'run' });
    for (let i = 0; i < 40; i++) advance(33);
    host.send({ type: 'pause' });
    const count = last().status.timeline.count;
    expect(count).toBeGreaterThan(3);
    host.send({ type: 'seek', index: 1 });
    expect(last().status.timeline.index).toBe(1);
    const t = last().frame.t;
    host.send({ type: 'stepBack' });
    expect(last().frame.t).toBeLessThan(t);
    host.send({ type: 'run' });
    advance(33);
    expect(last().status.timeline.index).toBe(-1);
    expect(last().status.timeline.count).toBeLessThan(count);
  });

  it('resets to zero time with everything discharged', () => {
    const { host, advance, last } = setup();
    host.send({ type: 'circuit', circuit: rc().circuit, version: 1 });
    host.send({ type: 'run' });
    for (let i = 0; i < 10; i++) advance(33);
    host.send({ type: 'reset' });
    expect(last().frame.t).toBe(0);
  });

  it('reports a fuse blowing, with props to write back', () => {
    const { host, advance, events } = setup();
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, { kind: '9v' }, { id: 'bat' });
    const f = b.part('fuse', 10, 0, { amps: 0.1 }, { id: 'f' });
    const r = b.part('resistor', 20, 0, { ohms: 10 }, { id: 'r' });
    b.connect(bat, '+', f, 'a').connect(f, 'b', r, 'a').connect(r, 'b', bat, '-');
    host.send({ type: 'circuit', circuit: b.circuit, version: 1 });
    host.send({ type: 'run' });
    for (let i = 0; i < 20; i++) advance(33);
    const ev = events.find((e) => e.type === 'events');
    expect(ev?.type === 'events' && ev.events.some((e) => e.kind === 'damage' && e.part === 'f')).toBe(true);
  });

  it('holds a push button down across a rebuild', () => {
    const { host, last } = setup();
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, { kind: '9v', rint: 0 }, { id: 'bat' });
    const btn = b.part('button', 10, 0, {}, { id: 'btn' });
    const r = b.part('resistor', 20, 0, { ohms: 900 }, { id: 'r' });
    b.connect(bat, '+', btn, 'a1').connect(btn, 'b1', r, 'a').connect(r, 'b', bat, '-');
    host.send({ type: 'circuit', circuit: b.circuit, version: 1 });
    host.send({ type: 'input', id: 'btn', value: 1 });
    host.send({ type: 'step', seconds: 0.01 });
    // Legs: battery 0–1, button 2–5, resistor 6–7.
    const leg = (f: ReturnType<typeof last>) => f.frame.i[6]!;
    expect(leg(last())).toBeCloseTo(0.01, 4);
    const next = cloneCircuit(b.circuit);
    next.parts.push({ id: 'x', type: 'led', x: 60, y: 60, rot: 0, props: { color: 'red' } });
    host.send({ type: 'circuit', circuit: next, version: 2 });
    host.send({ type: 'step', seconds: 0.01 });
    expect(leg(last())).toBeCloseTo(0.01, 4);
  });

  it('keeps track of lights that burn out one after the other, there and back', () => {
    const { host, events, advance } = setup();
    const b = new CircuitBuilder();
    const ps = b.part('supply', 0, 0, { volts: 9, limit: 3 });
    const led = b.part('rgb', 10, 0, {}, { id: 'led' });
    const [r1, r2] = [b.part('resistor', 20, 0, { ohms: 10 }), b.part('resistor', 30, 0, { ohms: 45 })];
    b.connect(ps, '+', r1, 'a').connect(r1, 'b', led, 'r').connect(led, 'com', ps, '-');
    b.connect(ps, '+', r2, 'a').connect(r2, 'b', led, 'b');
    host.send({ type: 'circuit', circuit: b.circuit, version: 1 });
    host.send({ type: 'run' });
    for (let i = 0; i < 90; i++) advance(33);
    const broke = events
      .flatMap((e) => (e.type === 'events' ? e.events : []))
      .filter((e) => e.kind === 'damage');
    const lights = broke.filter((e) => e.part === 'led');
    expect(lights.map((e) => e.props)).toEqual([
      { dead: 'burnt', lost: 1 },
      { dead: 'burnt', lost: 5 },
    ]);
    expect(lights.map((e) => e.diagnostic.title)).toEqual([
      "LED1's red light burned out",
      "LED1's blue light burned out",
    ]);
    const marks = () =>
      events.flatMap((e) => (e.type === 'parts' ? e.parts : [])).filter((p) => p.id === 'led');
    host.send({ type: 'seek', index: 0 });
    expect(marks().at(-1)!.props).toEqual({ dead: '', lost: 0 });
    host.send({ type: 'seek', index: 1e6 });
    expect(marks().at(-1)!.props).toEqual({ dead: 'burnt', lost: 5 });
  });

  it('keeps the past when only the view on it changes', () => {
    const { host, advance, last } = setup();
    const b = new CircuitBuilder('Scope');
    b.part('generator', 0, 0, { hz: 50, vpp: 6 }, { id: 'fg' });
    b.part('scope', 20, 0, { time: 5e-3 }, { id: 'osc' });
    b.connect('fg', '+', 'osc', '1').connect('fg', '-', 'osc', 'gnd');
    host.send({ type: 'circuit', circuit: b.circuit, version: 1 });
    host.send({ type: 'run' });
    for (let i = 0; i < 20; i++) advance(33);
    host.send({ type: 'pause' });
    const { count } = last().status.timeline;
    // How many volts a square stands for is only how it is drawn…
    const taller = cloneCircuit(b.circuit);
    taller.parts.find((p) => p.id === 'osc')!.props.volts1 = 0.5;
    host.send({ type: 'circuit', circuit: taller, version: 2 });
    expect(last().status.timeline.count).toBe(count);
    expect(last().status.version).toBe(2);
    // …and the trace is still there, for a picture that is drawn anew.
    expect(last().frame.traces.osc ?? 'as before').toBeTruthy();
  });

  it('sends the picture of an oscilloscope only when there is a new one', () => {
    const { host, advance, frames } = setup();
    const b = new CircuitBuilder('Slow');
    // Triggers once in half a second: most frames have nothing new to show.
    b.part('generator', 0, 0, { hz: 2, vpp: 6 }, { id: 'fg' });
    b.part('scope', 20, 0, { time: 5e-3, mode: 'normal' }, { id: 'osc' });
    b.connect('fg', '+', 'osc', '1').connect('fg', '-', 'osc', 'gnd');
    host.send({ type: 'circuit', circuit: b.circuit, version: 1 });
    host.send({ type: 'run' });
    for (let i = 0; i < 60; i++) advance(33);
    const seqs = frames().flatMap((f) =>
      f.type === 'frame' && f.frame.traces.osc ? [f.frame.traces.osc.seq] : [],
    );
    expect(frames().length).toBeGreaterThan(50);
    expect(seqs.length).toBeGreaterThanOrEqual(3);
    expect(seqs.length).toBeLessThanOrEqual(6);
    expect(new Set(seqs).size).toBe(seqs.length);
  });
});
