import { describe, expect, it } from 'vitest';
import { CircuitBuilder } from '../../../src/engine/builder';
import { cloneCircuit } from '../../../src/engine/circuit';
import { Monitor, turnedRound } from '../../../src/engine/diagnose';
import { SyncHost } from '../../../src/engine/session/host';
import type { BenchEvent, RunnerEvent } from '../../../src/engine/session/protocol';
import type { Diagnostic, Props } from '../../../src/engine/types';
import { series, simulate } from './helpers';

const LED: [string, Props, string, string] = ['led', { color: 'red' }, 'a', 'k'];
const R = (ohms: number, watts = 0.25): [string, Props, string, string] => [
  'resistor',
  { ohms, watts },
  'a',
  'b',
];

/** A runner driven by hand, with what it sent neatly sorted. */
function bench(b: CircuitBuilder) {
  const sent: RunnerEvent[] = [];
  let clock = 0;
  const host = new SyncHost((e) => sent.push(e), { autoTick: false, now: () => clock });
  let circuit = cloneCircuit(b.circuit);
  let version = 1;
  const broke = () =>
    sent
      .flatMap((e) => (e.type === 'events' ? e.events : []))
      .filter((e): e is Extract<BenchEvent, { kind: 'damage' }> => e.kind === 'damage');
  const problems = (): Diagnostic[] => {
    const e = sent.filter((q) => q.type === 'diagnostics').at(-1);
    return e?.type === 'diagnostics' ? e.diagnostics : [];
  };
  const last = () => {
    const f = sent.filter((e) => e.type === 'frame').at(-1);
    if (f?.type !== 'frame') throw new Error('no frame');
    return f;
  };
  host.send({ type: 'circuit', circuit, version, fresh: true });
  return {
    host,
    sent,
    broke,
    problems,
    last,
    codes: () => problems().map((d) => d.code),
    run: (seconds: number) => {
      host.send({ type: 'run' });
      for (let i = 0; i < Math.round(seconds / 0.02); i++) {
        clock += 1;
        host.tick(20);
      }
    },
    pause: () => host.send({ type: 'pause' }),
    /** Edit parts the way the bench does (`seen`: the last breakage it knew of). */
    edit: (changes: Record<string, Props>, seen?: number) => {
      circuit = cloneCircuit(circuit);
      for (const p of circuit.parts) p.props = { ...p.props, ...changes[p.id] };
      host.send({ type: 'circuit', circuit, version: ++version, seen });
    },
    /** Turn a part round where it stands. */
    turn: (id: string) => {
      circuit = cloneCircuit(circuit);
      circuit.parts = circuit.parts.map((p) => (p.id === id ? turnedRound(p) : p));
      host.send({ type: 'circuit', circuit, version: ++version });
    },
  };
}

describe('Monitor', () => {
  it('has nothing to say about a healthy circuit', () => {
    const { b } = series({ kind: '9v' }, [LED, R(470)]);
    const sim = simulate(b);
    const m = new Monitor();
    for (let i = 0; i < 100; i++) {
      sim.run(0.02);
      expect(m.look(sim)).toBe(false);
    }
    expect(m.list).toEqual([]);
  });

  it('warns once, and stays quiet until things get worse', () => {
    const { b, ids } = series({ kind: '9v' }, [LED, R(100, 2)]);
    const sim = simulate(b);
    const m = new Monitor();
    let changes = 0;
    for (let i = 0; i < 100; i++) {
      sim.run(0.02);
      if (m.look(sim)) changes++;
    }
    expect(changes).toBe(1);
    expect(m.list).toMatchObject([{ code: 'led-overdriven', severity: 'warning', parts: [ids[0]] }]);
    // (9 − 0.1·1.7 − 1.9 − …) over 100 Ω: some 67 mA.
    expect(m.list[0]!.detail).toContain('67 mA');
  });

  it("isn't fooled by a wobble", () => {
    // F1 shorts out the LED at first. When it blows, the coil makes the voltage swing, and for
    // some billionths of a second current goes through the LED the right way.
    const b = new CircuitBuilder();
    b.part('battery', 0, 0, { kind: '9v' }, { id: 'B' });
    b.part('inductor', 20, 0, { henries: 7.5e-6 }, { id: 'L' });
    b.part('fuse', 40, 0, { amps: 0.1 }, { id: 'F' });
    b.part('led', 60, 0, {}, { id: 'D' });
    b.connect('B', '+', 'L', 'a').connect('L', 'b', 'F', 'a').connect('F', 'b', 'B', '-');
    b.connect('L', 'b', 'D', 'k').connect('D', 'a', 'B', '-');
    const sim = simulate(b);
    let most = 0;
    while (sim.t < 0.05) {
      sim.step();
      most = Math.max(most, sim.legCurrent('D', 'a'));
    }
    expect(sim.takeEvents()).toContainEqual(expect.objectContaining({ kind: 'damage', part: 'F' }));
    expect(most).toBeGreaterThan(1e-3);
    const m = new Monitor();
    for (let i = 0; i < 10; i++) {
      sim.run(0.1);
      m.look(sim);
    }
    expect(m.list.map((d) => d.title)).toEqual(['LED1 is in backwards']);
  });

  it('has no warning for a flash that is over before it looks', () => {
    // Charging the capacitor takes some 300 mA, but only for a few hundredths of a second.
    const { b } = series({ kind: '9v' }, [LED, R(22), ['electrolytic', { farads: 1e-3 }, '+', '-']]);
    const sim = simulate(b);
    const m = new Monitor();
    sim.run(0.2);
    // The needle is still way up, and takes its time to come down…
    expect(sim.strains().find((s) => s.strain.code === 'led-overdriven')!.strain.ratio).toBeGreaterThan(1.5);
    for (let i = 0; i < 100; i++) {
      sim.run(0.02);
      // …but there is nothing left to warn about.
      m.look(sim);
      expect(m.list).toEqual([]);
    }
  });

  it('has one warning for LEDs in a row', () => {
    const { b, ids } = series({ kind: '9v' }, [LED, LED, LED]);
    const sim = simulate(b);
    const m = new Monitor();
    sim.run(0.02);
    m.look(sim);
    expect(m.list).toMatchObject([{ title: 'LED1, LED2 and LED3 are getting too much current', parts: ids }]);
  });

  it("doesn't flicker with a blinking LED", () => {
    const { b, ids } = series({ kind: '9v' }, [['switch', { on: true }, 'a', 'b'], LED, R(100, 2)]);
    const sim = simulate(b);
    const m = new Monitor();
    let changes = 0;
    for (let i = 0; i < 300; i++) {
      if (i % 10 === 0) sim.setProps(ids[0]!, { on: i % 20 === 0, span: 2 });
      sim.run(0.02);
      if (m.look(sim)) changes++;
    }
    expect(changes).toBe(1);
    expect(m.list).toHaveLength(1);
  });
});

describe('Runner and breaking things', () => {
  it('says what broke, why, and what to do about it', () => {
    const { b, ids } = series({ kind: '9v' }, [LED]);
    const t = bench(b);
    t.run(0.2);
    expect(t.broke()).toHaveLength(1);
    const [e] = t.broke();
    expect(e).toMatchObject({ part: ids[0], props: { dead: 'burnt' }, seq: 1 });
    expect(e!.diagnostic).toMatchObject({ code: 'led-burnt', severity: 'error', title: 'LED1 burned out' });
    expect(e!.diagnostic.fix).toContain('390 Ω');
    // Everything sent has to survive the trip out of the worker.
    expect(() => structuredClone(t.sent)).not.toThrow();
  });

  it('warns while a part suffers, and stops once it is broken', () => {
    const { b } = series({ kind: 'aa2' }, [LED]);
    const t = bench(b);
    t.run(0.3);
    expect(t.codes()).toEqual(['led-overdriven']);
    t.run(0.5);
    expect(t.broke()).toHaveLength(1);
    expect(t.codes()).toEqual([]);
  });

  it('drops a warning soon after the cause is fixed, however hot the part still is', () => {
    const { b, ids } = series({ kind: '9v' }, [LED, R(100)]);
    const t = bench(b);
    t.run(12);
    expect(t.codes().sort()).toEqual(['led-overdriven', 'overheating']);
    const before = t.sent.length;
    t.edit({ [ids[1]!]: { ohms: 390 } });
    t.run(0.8);
    expect(t.codes()).toEqual([]);
    expect(t.last().frame.readouts[ids[1]!]!.celsius).toBeGreaterThan(120);
    // On the way there it never claimed anything that was no longer true.
    const said = t.sent.slice(before).flatMap((e) => (e.type === 'diagnostics' ? e.diagnostics : []));
    for (const d of said) expect(d.detail).toMatch(/67 mA/);
  });

  it('keeps a warning when the edit had nothing to do with it', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, { kind: '9v' }, { id: 'bat' });
    const led = b.part('led', 10, 0, {}, { id: 'led' });
    const r1 = b.part('resistor', 20, 0, { ohms: 100, watts: 2 }, { id: 'r1' });
    const r2 = b.part('resistor', 30, 0, { ohms: 10_000 }, { id: 'r2' });
    b.connect(bat, '+', led, 'a').connect(led, 'k', r1, 'a').connect(r1, 'b', bat, '-');
    b.connect(bat, '+', r2, 'a').connect(r2, 'b', bat, '-');
    const t = bench(b);
    t.run(1);
    expect(t.codes()).toEqual(['led-overdriven']);
    const before = t.sent.length;
    t.edit({ r2: { ohms: 4700 } });
    t.run(1);
    expect(t.sent.slice(before).some((e) => e.type === 'diagnostics')).toBe(false);
    expect(t.codes()).toEqual(['led-overdriven']);
  });

  it('shows which warnings are left when things are fixed one by one while paused', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, { kind: '9v' }, { id: 'bat' });
    for (const n of [1, 2]) {
      const led = b.part('led', 10 * n, 0, {}, { id: `led${n}` });
      const r = b.part('resistor', 10 * n, 10, { ohms: 100, watts: 2 }, { id: `r${n}` });
      b.connect(bat, '+', led, 'a').connect(led, 'k', r, 'a').connect(r, 'b', bat, '-');
    }
    const t = bench(b);
    t.run(1);
    t.pause();
    const who = () => t.problems().map((d) => d.parts![0]);
    expect(who()).toEqual(['led1', 'led2']);
    t.edit({ r1: { ohms: 390 } });
    expect(who()).toEqual(['led2']);
    t.edit({ r2: { ohms: 390 } });
    expect(who()).toEqual([]);
    expect(t.last().status.running).toBe(false);
  });

  it('notices when a part that worked is turned the wrong way round', () => {
    const { b, ids } = series({ kind: '9v' }, [LED, R(470)]);
    const t = bench(b);
    t.run(1);
    expect(t.codes()).toEqual([]);
    t.turn(ids[0]!);
    t.run(1);
    expect(t.problems().map((d) => d.title)).toEqual(['LED1 is in backwards']);
    t.turn(ids[0]!);
    t.run(1);
    expect(t.codes()).toEqual([]);
  });

  it('un-breaks a part when time is wound back, and breaks it again on the way forward', () => {
    const { b, ids } = series({ kind: 'aa2' }, [LED]);
    const t = bench(b);
    t.run(1.5);
    t.pause();
    const [e] = t.broke();
    expect(e!.part).toBe(ids[0]);
    const { count } = t.last().status.timeline;
    const back = () => t.sent.filter((q) => q.type === 'parts');
    t.host.send({ type: 'seek', index: 1 });
    expect(back()).toMatchObject([{ parts: [{ id: ids[0], props: { dead: '' } }], seq: 2 }]);
    // The bench writes that down and sends it back: nothing to do, and the future stays.
    t.edit({ [ids[0]!]: { dead: '' } }, 2);
    expect(t.last().status.timeline).toMatchObject({ count, index: 1 });
    t.host.send({ type: 'seek', index: count - 1 });
    expect(back().at(-1)).toMatchObject({ parts: [{ id: ids[0], props: { dead: 'burnt' } }], seq: 3 });
    // Running on from before it broke breaks it the same way.
    t.host.send({ type: 'seek', index: 1 });
    t.run(1.5);
    expect(t.broke()).toHaveLength(2);
    expect(t.broke()[1]!.diagnostic).toEqual(e!.diagnostic);
  });

  it("doesn't let an edit that was already on its way repair what just broke", () => {
    const { b, ids } = series({ kind: '9v' }, [LED, R(0.1)]);
    const t = bench(b);
    t.run(0.2);
    expect(t.broke()).toHaveLength(1);
    const amps = () => Math.abs(t.last().frame.i[2]!);
    // Sent before the bench heard about it: the LED looks fine in there.
    t.edit({ [ids[1]!]: { ohms: 1000 } }, 0);
    t.run(0.2);
    expect(amps()).toBeLessThan(1e-6);
    // Sent knowing it is broken, and with a new one: that is a repair.
    t.edit({ [ids[0]!]: { dead: '' } }, 1);
    t.run(0.2);
    expect(amps()).toBeGreaterThan(5e-3);
    expect(t.broke()).toHaveLength(1);
  });

  it('starts with a clean slate when switched off and on', () => {
    const { b } = series({ kind: '9v' }, [LED, R(100, 2)]);
    const t = bench(b);
    t.run(1);
    expect(t.codes()).toEqual(['led-overdriven']);
    t.host.send({ type: 'reset' });
    expect(t.codes()).toEqual([]);
    t.run(1);
    expect(t.codes()).toEqual(['led-overdriven']);
  });
});
