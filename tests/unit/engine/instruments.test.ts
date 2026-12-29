import { describe, expect, it } from 'vitest';
import { CircuitBuilder } from '../../../src/engine/builder';
import { applyChange, explainDamage, Monitor } from '../../../src/engine/diagnose';
import { autoset, COLUMNS, meterDisplay, signalOf, type Trace } from '../../../src/engine/instruments';
import { compileNetlist } from '../../../src/engine/netlist';
import { METER } from '../../../src/engine/parts/models';
import { Simulator } from '../../../src/engine/sim/simulator';
import type { Circuit, Diagnostic, Props } from '../../../src/engine/types';
import { ideal, simulate } from './helpers';

/** What the multimeter shows, as one text. */
const lcd = (sim: Simulator, id: string): string => {
  const { text, unit } = meterDisplay(String(sim.device(id)!.props.dial), sim.readouts(id));
  return `${text} ${unit}`;
};

/** A multimeter on whatever `wire` connects its leads to. */
function measure(dial: string, build: (b: CircuitBuilder, meter: string) => void, seconds = 1) {
  const b = new CircuitBuilder();
  const meter = b.part('meter', 50, 0, { dial });
  build(b, meter);
  const sim = simulate(b);
  sim.run(seconds);
  return { b, sim, meter, shows: lcd(sim, meter) };
}

/** A part on its own between the leads. */
const alone =
  (type: string, props: Props, a: string, k: string) =>
  (b: CircuitBuilder, meter: string): void => {
    const p = b.part(type, 0, 0, props);
    b.connect(meter, 'v', p, a);
    b.connect(meter, 'com', p, k);
  };

/** A function generator with a load of so many ohms. */
function wave(props: Props, ohms = 1e6) {
  const b = new CircuitBuilder();
  const fg = b.part('generator', 0, 0, props);
  const r = b.part('resistor', 10, 0, { ohms, watts: 2 });
  b.connect(fg, '+', r, 'a');
  b.connect(fg, '-', r, 'b');
  return { b, fg, r };
}

const codes = (b: CircuitBuilder): string[] => compileNetlist(b.circuit).diagnostics.map((d) => d.code);

describe('the function generator', () => {
  it('makes a sine wave of the right height, speed and middle', () => {
    const { b, fg } = wave({ wave: 'sine', hz: 1000, vpp: 10, offset: 2 });
    const sim = simulate(b);
    let worst = 0;
    while (sim.t < 5e-3) {
      sim.step();
      const ideal = 2 + 5 * Math.sin(2 * Math.PI * 1000 * sim.t);
      worst = Math.max(worst, Math.abs(sim.legVoltage(fg, '+') - ideal));
    }
    // (50 Ω against 1 MΩ takes away 0.005 %.)
    expect(worst).toBeLessThan(1e-3);
  });

  it('halves its voltage into 50 Ω, as the 50 Ω inside it takes the other half', () => {
    const { b, fg } = wave({ wave: 'square', hz: 0.01, vpp: 10, offset: 0 }, 50);
    const sim = simulate(b);
    sim.run(0.01);
    expect(sim.legVoltage(fg, '+')).toBeCloseTo(2.5, 6);
    expect(sim.legCurrent(fg, '+')).toBeCloseTo(-0.05, 6);
  });

  it('keeps a square wave high for as long as its duty cycle says', () => {
    const { b, fg } = wave({ wave: 'square', hz: 100, vpp: 10, duty: 0.2 });
    const sim = simulate(b);
    sim.run(0.1);
    const net = sim.netlist.parts[sim.netlist.partIndex.get(fg)!]!.legs[0]!.net;
    // 5 V for a fifth of the time and −5 V for the rest: −3 V on average.
    expect(sim.frame().vAvg[net]).toBeCloseTo(-3, 2);
  });

  it.each(['triangle', 'ramp'])('makes a straight-edged %s, half its height in RMS over √3', (shape) => {
    const b = new CircuitBuilder();
    const fg = b.part('generator', 0, 0, { wave: shape, hz: 50, vpp: 12 });
    const osc = b.part('scope', 20, 0);
    b.connect(fg, '+', osc, '1');
    b.connect(fg, '-', osc, 'gnd');
    const sim = simulate(b);
    sim.run(0.2);
    const s = signalOf(sim.readouts(osc), 1)!;
    expect(s.rms).toBeCloseTo(6 / Math.sqrt(3), 2);
    expect(s.mean).toBeCloseTo(0, 2);
    expect(s.hz).toBeCloseTo(50, 1);
  });

  it('never goes past 10 V either way', () => {
    const { b, fg } = wave({ wave: 'square', hz: 1, vpp: 20, offset: 6 });
    const sim = simulate(b);
    sim.run(0.1);
    expect(sim.legVoltage(fg, '+')).toBeCloseTo(10, 2);
  });

  it('goes on from where it is when it is sped up', () => {
    const { b, fg } = wave({ wave: 'sine', hz: 10, vpp: 10 });
    const sim = simulate(b);
    sim.run(0.012);
    const before = sim.legVoltage(fg, '+');
    sim.setProps(fg, { ...sim.device(fg)!.props, hz: 1000 });
    sim.step();
    expect(sim.legVoltage(fg, '+')).toBeCloseTo(before, 2);
  });

  it('gives the same answers however time is cut up', () => {
    const { b, fg } = wave({ wave: 'square', hz: 440, vpp: 5 });
    const [one, many] = [simulate(b), simulate(b)];
    one.run(1 / 16);
    for (let i = 0; i < 64; i++) many.run(1 / 1024);
    expect(many.stats.steps).toBe(one.stats.steps);
    expect(many.legVoltage(fg, '+')).toBe(one.legVoltage(fg, '+'));
  });

  it('drives a filter: at its corner frequency 71 % of the voltage is left', () => {
    const b = new CircuitBuilder();
    // 950 Ω and the generator's own 50 Ω with 1 µF: 1 / (2π · 1000 · 1e-6) = 159.15 Hz.
    const fg = b.part('generator', 0, 0, { hz: 159.155, vpp: 10 });
    const r = b.part('resistor', 10, 0, { ohms: 950 });
    const c = b.part('capacitor', 20, 0, { farads: 1e-6 });
    const osc = b.part('scope', 40, 0, { time: 2e-3 });
    b.connect(fg, '+', r, 'a');
    b.connect(r, 'b', c, 'a');
    b.connect(c, 'b', fg, '-');
    b.connect(osc, '1', c, 'a');
    b.connect(osc, 'gnd', fg, '-');
    const sim = simulate(b);
    sim.run(0.1);
    const s = signalOf(sim.readouts(osc), 1)!;
    expect(s.rms).toBeCloseTo(5 / Math.SQRT2 / Math.SQRT2, 1);
    expect((s.hi - s.lo) / 10).toBeCloseTo(Math.SQRT1_2, 2);
  });
});

describe('the multimeter', () => {
  it('reads volts', () => {
    expect(measure('vdc', alone('battery', ideal(), '+', '-')).shows).toBe('9.00 V');
    expect(measure('vdc', alone('battery', ideal(), '-', '+')).shows).toBe('-9.00 V');
    expect(measure('vdc', alone('battery', ideal('coin'), '+', '-')).shows).toBe('3.000 V');
  });

  it('gets in the way of big resistors: half of 9 V reads as 3 V behind 10 MΩ', () => {
    const { shows } = measure('vdc', (b, meter) => {
      const bat = b.part('battery', 0, 0, ideal());
      const [r1, r2] = [0, 10].map((y) => b.part('resistor', 10, y, { ohms: 10e6 })) as [string, string];
      b.connect(bat, '+', r1, 'a');
      b.connect(r1, 'b', r2, 'a');
      b.connect(r2, 'b', bat, '-');
      b.connect(meter, 'v', r2, 'a');
      b.connect(meter, 'com', bat, '-');
    });
    expect(shows).toBe('3.000 V');
  });

  it('reads the current through it, in line with a part', () => {
    const { shows } = measure('ma', (b, meter) => {
      const bat = b.part('battery', 0, 0, ideal());
      const r = b.part('resistor', 10, 0, { ohms: 1000 });
      b.connect(bat, '+', meter, 'v');
      b.connect(meter, 'com', r, 'a');
      b.connect(r, 'b', bat, '-');
    });
    // 9 V over 1000 Ω and the 1.8 Ω of the meter itself.
    expect(shows).toBe('8.98 mA');
  });

  it('reads big currents at its 10 A jack', () => {
    const { shows } = measure('a', (b, meter) => {
      const bat = b.part('battery', 0, 0, ideal('aa4'));
      const r = b.part('resistor', 10, 0, { ohms: 100, watts: 2 });
      b.connect(bat, '+', meter, 'a');
      b.connect(meter, 'com', r, 'a');
      b.connect(r, 'b', bat, '-');
    });
    expect(shows).toBe('0.060 A');
  });

  it('reads true RMS, and only the part that alternates', () => {
    const on = (dial: string, offset: number) =>
      measure(
        dial,
        (b, meter) => {
          const fg = b.part('generator', 0, 0, { hz: 50, vpp: 10, offset });
          b.connect(meter, 'v', fg, '+');
          b.connect(meter, 'com', fg, '-');
        },
        8,
      ).shows;
    // 5 V over √2.
    expect(parseFloat(on('vac', 0))).toBeCloseTo(3.536, 2);
    expect(parseFloat(on('vac', 3))).toBeCloseTo(3.536, 2);
    expect(parseFloat(on('vdc', 3))).toBeCloseTo(3, 1);
  });

  it.each([
    [330, '330.0 Ω'],
    [4700, '4.700 kΩ'],
    [100e3, '100.0 kΩ'],
    [1e6, '1.000 MΩ'],
    [10e6, '10.00 MΩ'],
  ])('finds the range for a resistor of %d Ω', (ohms, shows) => {
    expect(measure('ohm', alone('resistor', { ohms }, 'a', 'b')).shows).toBe(shows);
  });

  it('shows OL with nothing between its leads, and 0 Ω with them together', () => {
    expect(measure('ohm', (b, m) => void b.connect(m, 'com', b.part('ground', 0, 0), 'g')).shows).toBe(
      'OL MΩ',
    );
    const together = measure('beep', (b, m) => void b.connect(m, 'v', m, 'com'));
    expect(together.shows).toBe('0.0 Ω');
    expect(together.sim.readouts(together.meter).beep).toBe(1);
  });

  it('beeps below 20 Ω and not above', () => {
    const beeps = (ohms: number) => {
      const { sim, meter } = measure('beep', alone('resistor', { ohms }, 'a', 'b'), 0.01);
      return sim.readouts(meter).beep;
    };
    expect([beeps(10), beeps(100)]).toEqual([1, 0]);
  });

  it('tests diodes: about 0.6 V one way, OL the other, and too few volts for a blue LED', () => {
    const volts = (type: string, props: Props, a = 'a', k = 'k') =>
      parseFloat(measure('diode', alone(type, props, a, k)).shows);
    expect(volts('diode', {})).toBeGreaterThan(0.55);
    expect(volts('diode', {})).toBeLessThan(0.7);
    expect(volts('led', { color: 'red' })).toBeGreaterThan(1.5);
    expect(volts('diode', {}, 'k', 'a')).toBeNaN();
    expect(volts('led', { color: 'blue' })).toBeNaN();
  });

  it('blows its fuse across a battery on mA, and still measures volts after that', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, { kind: '9v' });
    const meter = b.part('meter', 30, 0, { dial: 'ma' });
    b.connect(meter, 'v', bat, '+');
    b.connect(meter, 'com', bat, '-');
    const sim = simulate(b);
    sim.run(0.5);
    const broke = sim.takeEvents().find((e) => e.kind === 'damage')!;
    expect(broke).toMatchObject({ part: meter, code: 'meter-fuse', props: { blown: true } });
    // (I / 0.44 A)² with a time constant of half a second passes 2 after a few dozen ms.
    const amps = 9 / (1.5 + METER.milli);
    expect(broke.time).toBeCloseTo(-0.5 * Math.log(1 - 2 / (amps / METER.fuse) ** 2), 2);
    expect(lcd(sim, meter)).toBe('0.000 mA');
    const d = explainDamage(sim, broke);
    expect(d.title).toBe('The fuse in DMM1 blew');
    expect(d.detail).toContain('straight across B1');
    expect(d.actions![0]).toMatchObject({ changes: [{ part: meter, props: { dial: 'vdc' } }] });
    sim.setProps(meter, { ...sim.device(meter)!.props, dial: 'vdc' });
    sim.run(1);
    expect(lcd(sim, meter)).toMatch(/^[89]\.\d\d V$/);
  });

  const running = (dial: string, jack = 'v') => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, ideal());
    const r = b.part('resistor', 10, 0, { ohms: 1000 });
    const meter = b.part('meter', 30, 0, { dial });
    b.connect(bat, '+', r, 'a');
    b.connect(r, 'b', bat, '-');
    b.connect(meter, jack, r, 'a');
    b.connect(meter, 'com', r, 'b');
    return { b, meter };
  };

  it('says so when the dial, the leads and the circuit disagree', () => {
    expect(codes(running('vdc').b)).toEqual([]);
    expect(codes(running('ma').b)).toEqual(['meter-across']);
    expect(codes(running('a').b)).toEqual(['meter-jack']);
    expect(codes(running('vdc', 'a').b)).toEqual(['meter-jack']);
    expect(codes(running('a', 'a').b)).toEqual(['meter-across']);

    const line = new CircuitBuilder();
    const bat = line.part('battery', 0, 0, ideal());
    const r = line.part('resistor', 10, 0, { ohms: 1000 });
    const meter = line.part('meter', 30, 0, { dial: 'vdc' });
    line.connect(bat, '+', meter, 'v');
    line.connect(meter, 'com', r, 'a');
    line.connect(r, 'b', bat, '-');
    expect(codes(line)).toEqual(['meter-in-line']);
    line.circuit.parts.find((p) => p.id === meter)!.props.dial = 'ma';
    expect(codes(line)).toEqual([]);
  });

  it('warns that ohms mean nothing with the power on', () => {
    const look = (b: CircuitBuilder): Diagnostic[] => {
      const sim = simulate(b);
      sim.run(0.05);
      const m = new Monitor();
      m.look(sim, true);
      return m.list;
    };
    const { b } = running('ohm');
    expect(look(b).map((d) => d.code)).toEqual(['meter-live']);
    expect(look(b)[0]!.detail).toContain('There are 9 V between its leads');
    const quiet = new CircuitBuilder();
    alone('resistor', { ohms: 1000 }, 'a', 'b')(quiet, quiet.part('meter', 30, 0, { dial: 'ohm' }));
    expect(look(quiet)).toEqual([]);
    expect(codes(quiet)).toEqual([]);
  });
});

describe('the display of a multimeter', () => {
  const show = (dial: string, reading: number) => {
    const { text, unit } = meterDisplay(dial, { reading });
    return `${text} ${unit}`;
  };

  it('fits as many digits as a display of 6000 can hold', () => {
    expect(show('vdc', 5.9994)).toBe('5.999 V');
    expect(show('vdc', 12.345)).toBe('12.35 V');
    expect(show('vdc', 0.0123)).toBe('12.3 mV');
    expect(show('vdc', -0.00001)).toBe('0.0 mV');
    expect(show('ma', 0.0214)).toBe('21.40 mA');
    expect(show('ohm', 47)).toBe('47.0 Ω');
    expect(show('ohm', Infinity)).toBe('OL MΩ');
    expect(show('a', 25)).toBe('OL A');
  });
});

describe('the oscilloscope', () => {
  const watch = (props: Props, scope: Props, seconds: number) => {
    const b = new CircuitBuilder();
    const fg = b.part('generator', 0, 0, props);
    const osc = b.part('scope', 20, 0, scope);
    b.connect(fg, '+', osc, '1');
    b.connect(fg, '-', osc, 'gnd');
    const sim = simulate(b);
    sim.run(seconds);
    return { sim, fg, osc, trace: sim.frame().traces[osc] ?? null };
  };
  /** The voltage on channel 1 some time after the trigger. */
  const at = (t: Trace, seconds: number): number => {
    const k = Math.floor((seconds - t.from) / t.dt);
    return (t.data[k * 4]! + t.data[k * 4 + 1]!) / 2;
  };

  it('holds a repeating signal still: it starts where it passes the trigger level', () => {
    const { trace } = watch({ hz: 1000, vpp: 6 }, { time: 2e-4, level: 1.5 }, 0.05);
    expect(trace).toMatchObject({ kind: 'trigger' });
    expect(trace!.data).toHaveLength(COLUMNS * 4);
    const level = Math.asin(0.5) / (2 * Math.PI * 1000);
    for (const t of [-3e-4, 0, 2.5e-4, 9e-4, 1.9e-3])
      expect(at(trace!, t)).toBeCloseTo(3 * Math.sin(2 * Math.PI * 1000 * (t + level)), 0);
    expect(at(trace!, 0)).toBeCloseTo(1.5, 1);
    expect(at(trace!, 1e-3)).toBeCloseTo(1.5, 1);
    // Every column has something in it.
    expect(trace!.data.every((v, i) => i % 4 > 1 || Number.isFinite(v))).toBe(true);
  });

  it('starts on the way down when told to', () => {
    const { trace } = watch({ hz: 1000, vpp: 6 }, { time: 2e-4, level: 0, slope: 'down' }, 0.05);
    expect(at(trace!, 2.5e-4)).toBeCloseTo(-3, 1);
  });

  it('measures what comes in', () => {
    const { sim, osc } = watch({ hz: 1000, vpp: 6, offset: 1 }, { time: 1e-3 }, 0.05);
    const s = signalOf(sim.readouts(osc), 1)!;
    expect(s.hz).toBeCloseTo(1000, -1);
    expect(s.lo).toBeCloseTo(-2, 1);
    expect(s.hi).toBeCloseTo(4, 1);
    expect(s.mean).toBeCloseTo(1, 1);
    expect(s.rms).toBeCloseTo(Math.sqrt(1 + 4.5), 1);
  });

  it('draws a steady voltage anyway, unless it has to wait for a trigger', () => {
    const steady = { vpp: 0, offset: 5 };
    expect(watch(steady, { time: 1e-3 }, 0.2).trace).toMatchObject({ kind: 'auto' });
    expect(watch(steady, { time: 1e-3, mode: 'normal' }, 0.2).trace).toBeNull();
  });

  it('lets a slow signal roll by, with now at the right', () => {
    const { sim, fg, trace } = watch({ wave: 'ramp', hz: 0.5, vpp: 10 }, { time: 0.1 }, 1.5);
    expect(trace).toMatchObject({ kind: 'roll' });
    const last = trace!.data.slice(-4);
    expect(last[1]).toBeCloseTo(sim.legVoltage(fg, '+'), 1);
    expect(at(trace!, -0.6)).toBeCloseTo(-5 + 10 * ((sim.t - 0.6) / 2), 1);
  });

  it('shows the past again after going back to it', () => {
    const { sim, fg, osc, trace } = watch({ hz: 50, vpp: 6 }, { time: 5e-3, level: 0 }, 0.3);
    const snap = sim.snapshot();
    sim.setProps(fg, { ...sim.device(fg)!.props, hz: 200 });
    sim.run(0.3);
    expect([...sim.frame().traces[osc]!.data]).not.toEqual([...trace!.data]);
    sim.restore(snap);
    expect([...sim.frame().traces[osc]!.data]).toEqual([...trace!.data]);
  });

  it('sets itself up for what comes in', () => {
    const { sim, osc } = watch({ hz: 440, vpp: 9, offset: 4.5 }, { time: 0.1 }, 0.1);
    const set = autoset(signalOf(sim.readouts(osc), 1), null);
    // 2.5 times round in 12 squares is 0.47 ms each; 9 V in 6 squares is 1.5 V each.
    expect(set).toMatchObject({ time: 5e-4, volts1: 2, source: '1', level: 4.5 });
    expect(set.zero1).toBe(-2);
  });

  it('picks a trigger level that can be read, not −970 nV', () => {
    const signal = (lo: number, hi: number) => ({ lo, hi, mean: (lo + hi) / 2, rms: 1, hz: 50 });
    expect(autoset(signal(-3.0000019, 3), null).level).toBe(0);
    expect(autoset(signal(0.017, 4.98), null).level).toBe(2.5);
    expect(autoset(signal(-0.0412, 0.0598), null).level).toBe(0.01);
    expect(autoset(null, signal(1, 3)).level).toBe(2);
  });
});

describe('flags and clamps', () => {
  it('leave the circuit alone', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, ideal());
    const r = b.part('resistor', 10, 0, { ohms: 1000 });
    b.connect(bat, '+', r, 'a');
    const flag = b.part('flag', 20, 5);
    b.part('clamp', 5, 5);
    b.connect(flag, 'p', r, 'b');
    // The flag doesn't make up for the wire that is missing.
    expect(codes(b)).toEqual(['floating-leg', 'floating-leg']);
    b.connect(r, 'b', bat, '-');
    expect(codes(b)).toEqual([]);
    const sim = simulate(b);
    sim.run(0.01);
    expect(sim.legCurrent(r, 'a')).toBeCloseTo(9e-3, 9);
    expect(sim.legVoltage(flag, 'p')).toBe(0);
  });
});

describe('a speaker', () => {
  it('knows its note, and is silent with a steady voltage', () => {
    const note = (props: Props) => {
      const b = new CircuitBuilder();
      const fg = b.part('generator', 0, 0, props);
      const ls = b.part('speaker', 20, 0);
      b.connect(fg, '+', ls, 'a');
      b.connect(fg, '-', ls, 'b');
      const sim = simulate(b);
      sim.run(0.1);
      return sim.readouts(ls);
    };
    const a = note({ hz: 440, vpp: 10 });
    expect(a.hz).toBeCloseTo(440, 0);
    // 5 V × 8 / 58 = 0.69 V at the top: 30 mW in 8 Ω, a quarter as loud as 0.5 W.
    expect(a.loud).toBeCloseTo(Math.sqrt(0.69 ** 2 / 2 / 8 / 0.5), 2);
    expect(note({ vpp: 0, offset: 5 })).toMatchObject({ hz: 0, loud: 0 });
  });
});

describe('advice for circuits with a function generator', () => {
  it('finds a resistor that is enough at the top of the wave', () => {
    const b = new CircuitBuilder();
    const fg = b.part('generator', 0, 0, { hz: 2, vpp: 20 });
    const led = b.part('led', 20, 0, { color: 'red' });
    b.connect(fg, '+', led, 'a');
    b.connect(fg, '-', led, 'k');
    const sim = simulate(b);
    const m = new Monitor();
    for (let i = 0; i < 90 && !m.list.length; i++) {
      sim.run(1 / 30);
      m.look(sim);
    }
    const events = sim.takeEvents().filter((e) => e.kind === 'damage');
    const d = m.list.find((q) => q.parts?.includes(led)) ?? explainDamage(sim, events[0]!);
    const fix = d.actions!.find((a) => a.kind === 'place')!;
    expect(fix).toMatchObject({ type: 'resistor' });
    const ohms = Number(fix.kind === 'place' && fix.props.ohms);
    // 10 V at the top, about 1.9 V for the LED and 50 Ω inside: (10 − 1.9) / 20 mA − 50 Ω.
    expect(ohms).toBeGreaterThanOrEqual(330);
    expect(ohms).toBeLessThanOrEqual(430);
  });

  /** What it says about a part on a generator within so many seconds, breakages and all. */
  const told = (type: string, props: Props, waves: Props, legs: [string, string], seconds = 3) => {
    const b = new CircuitBuilder();
    b.part('generator', 0, 0, waves, { id: 'fg' });
    b.part(type, 20, 0, props, { id: 'x' });
    b.connect('fg', '+', 'x', legs[0]).connect('fg', '-', 'x', legs[1]);
    const watch = (circuit: Circuit): Diagnostic[] => {
      const sim = new Simulator(compileNetlist(circuit));
      const m = new Monitor();
      const said = new Map<string, Diagnostic>();
      while (sim.t < seconds) {
        sim.run(1 / 30);
        for (const e of sim.takeEvents()) if (e.kind === 'damage') said.set(e.code, explainDamage(sim, e));
        m.look(sim);
        for (const d of m.list) if (d.parts?.includes('x')) said.set(d.code, d);
      }
      return [...said.values()];
    };
    return { circuit: b.circuit, watch, said: watch(b.circuit) };
  };

  it.each([
    [{ hz: 50, vpp: 20 }, 16, ['+', '-'], 'Let FG1 go from 0 to 10 V'],
    [{ hz: 0.5, vpp: 20 }, 6.3, ['+', '-'], 'Let FG1 go from 0 to 10 V'],
    [{ hz: 2, vpp: 6 }, 16, ['-', '+'], 'Let FG1 go from −6 V to 0'],
  ] as const)('an electrolytic on waves %j can be turned round for ever', (waves, volts, legs, label) => {
    const { circuit, watch, said } = told(
      'electrolytic',
      { farads: 1e-5, volts },
      waves,
      legs as unknown as [string, string],
    );
    const d = said.find((q) => q.code === 'cap-backwards')!;
    expect(d.title).toBe('C1 is in backwards half of the time');
    expect(d.fix).toMatch(/^Turning it round won't help\. .* bridge rectifier/);
    expect(d.actions!.map((a) => a.label)).toEqual(['Get a bridge rectifier', label]);
    // The change that it offers really cures it, a rating that is too low included.
    const [, change] = d.actions!;
    if (change?.kind !== 'change') throw new Error('no change');
    for (const c of change.changes) {
      const at = circuit.parts.findIndex((p) => p.id === c.part);
      circuit.parts[at] = applyChange(circuit.parts[at]!, c);
    }
    expect(watch(circuit).map((q) => q.title)).toEqual([]);
  });

  it('a steady voltage the wrong way round is another matter', () => {
    const { said } = told('electrolytic', { farads: 1e-5 }, { vpp: 1, offset: -6 }, ['+', '-']);
    expect(said[0]).toMatchObject({ code: 'cap-backwards', title: 'C1 is in backwards' });
    expect(said[0]!.actions).toMatchObject([{ kind: 'change', changes: [{ part: 'x', flip: true }] }]);
  });

  it("a chip can't live on waves", () => {
    const legs: [string, string] = ['v+', 'v-'];
    const { said } = told('opamp', {}, { hz: 1, vpp: 20 }, legs);
    const d = said.find((q) => q.code === 'chip-backwards')!;
    expect(d.title).toBe('U1 gets its power backwards half of the time');
    expect(d.fix).toBe(
      'A chip needs steady volts. Power it from a battery, and let FG1 only make the signal.',
    );
    const steady = told('opamp', {}, { vpp: 0, offset: -5 }, legs).said;
    expect(steady.find((q) => q.code === 'chip-backwards')).toMatchObject({
      title: 'U1 gets its power backwards',
      fix: 'Swap its supply: "Plus supply (+) (pin 8)" belongs at + and "Minus supply (−) (pin 4)" at −.',
    });
  });

  it("a light on slow waves isn't in backwards: its turn comes", () => {
    const waves = { hz: 0.1, vpp: 6 };
    const steady = { vpp: 0, offset: 3 };
    for (const [type, legs] of [
      ['led', ['k', 'a']],
      ['buzzer', ['-', '+']],
      ['rgb', ['com', 'r']],
    ] as [string, [string, string]][]) {
      const codes = (props: Props) => told(type, {}, props, legs, 2).said.map((d) => d.code);
      expect(codes(waves), type).toEqual([]);
      expect(codes(steady), type).toEqual([type === 'rgb' ? 'lights-backwards' : 'backwards']);
    }
  });

  it('says when it is asked to power something', () => {
    const { b } = wave({ hz: 5, vpp: 10 }, 10);
    const sim = simulate(b);
    const m = new Monitor();
    for (let i = 0; i < 30; i++) {
      sim.run(1 / 30);
      m.look(sim);
    }
    expect(m.list.map((d) => d.code)).toContain('generator-loaded');
    expect(m.list.every((d) => d.severity === 'info')).toBe(true);
  });
});
