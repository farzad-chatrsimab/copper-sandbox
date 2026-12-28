import { describe, expect, it } from 'vitest';
import { CircuitBuilder } from '../../../src/engine/builder';
import { damageOf } from '../../../src/engine/parts/damage';
import { SOLAR, VT } from '../../../src/engine/parts/models';
import type { Simulator } from '../../../src/engine/sim/simulator';
import type { Props } from '../../../src/engine/types';
import { ideal, series, simulate } from './helpers';

/** A bench supply (`PS`) to build around: its limit is out of the way unless a test sets it. */
function powered(volts: number, limit = 3) {
  const b = new CircuitBuilder();
  const ps = b.part('supply', 0, 0, { volts, limit });
  let n = 0;
  const part = (type: string, props: Props = {}) => b.part(type, 20 + 10 * n++, 20, props);
  const r = (ohms: number) => part('resistor', { ohms, watts: 2 });
  return { b, ps, part, r };
}

const damages = (sim: Simulator) => sim.takeEvents().flatMap((e) => (e.kind === 'damage' ? [e] : []));
const codes = (sim: Simulator) =>
  sim
    .strains()
    .filter((s) => s.strain.ratio > 1.05)
    .map((s) => s.strain.code);

/** The sum of the currents into a part's legs: nothing is lost, and nothing comes from nowhere. */
function balance(sim: Simulator, id: string): number {
  const p = sim.netlist.parts[sim.netlist.partIndex.get(id)!]!;
  return p.legs.reduce((s, l) => s + sim.legCurrent(id, l.name), 0);
}

describe('bench supply', () => {
  const circuit = (ohms: number, limit: number) => {
    const { b, ps, r } = powered(10, limit);
    const load = r(ohms);
    b.connect(ps, '+', load, 'a').connect(load, 'b', ps, '-');
    const sim = simulate(b);
    sim.run(0.5);
    return { sim, volts: sim.legVoltage(load, 'a'), amps: sim.legCurrent(load, 'a') };
  };

  it('holds its voltage while the current is under the limit', () => {
    const { sim, volts, amps } = circuit(100, 0.5);
    expect(volts).toBeCloseTo(10, 1);
    expect(amps).toBeCloseTo(0.1, 3);
    expect(codes(sim)).toEqual([]);
  });

  it('holds the current at the limit, and lets the voltage drop', () => {
    // 10 V over 10 Ω would be 1 A: at 0.2 A there are 2 V left.
    const { sim, volts, amps } = circuit(10, 0.2);
    expect(amps).toBeGreaterThan(0.2);
    expect(amps).toBeLessThan(0.2 * 1.011);
    expect(volts).toBeCloseTo(2, 1);
    expect(codes(sim)).toEqual(['supply-limiting']);
  });

  it("doesn't let a stronger battery push current into it", () => {
    const { b, ps } = powered(5);
    const bat = b.part('battery', 40, 0, { kind: '9v' });
    b.connect(ps, '+', bat, '+').connect(ps, '-', bat, '-');
    const sim = simulate(b);
    sim.run(0.1);
    // (9 − 5) V across about 1 kΩ.
    expect(Math.abs(sim.legCurrent(ps, '+'))).toBeCloseTo(4e-3, 4);
  });

  it('keeps an LED without a resistor alive when the limit is set low', () => {
    const { b, ps, part } = powered(9, 0.015);
    const led = part('led');
    b.connect(ps, '+', led, 'a').connect(led, 'k', ps, '-');
    const sim = simulate(b);
    sim.run(5);
    expect(damages(sim)).toEqual([]);
    expect(sim.legCurrent(led, 'a')).toBeCloseTo(0.015, 3);
  });
});

describe('solar panel', () => {
  const panel = (lux: number, ohms: number) => {
    const b = new CircuitBuilder();
    const pv = b.part('solar', 0, 0, { lux });
    const r = b.part('resistor', 20, 0, { ohms, watts: 2 });
    b.connect(pv, '+', r, 'a').connect(r, 'b', pv, '-');
    const sim = simulate(b);
    sim.run(0.01);
    return { volts: sim.legVoltage(pv, '+'), amps: sim.legCurrent(r, 'a') };
  };

  it('gives what its datasheet says in full sun', () => {
    expect(panel(1e5, 1e6).volts).toBeCloseTo(6.9, 1);
    expect(panel(1e5, 1).amps).toBeCloseTo(0.18, 3);
    // Its best point: 6 V at 170 mA, so into 35 Ω.
    const best = panel(1e5, 6 / 0.17);
    expect(best.volts).toBeGreaterThan(5.85);
    expect(best.volts).toBeLessThan(6.1);
  });

  it('gives a hundredth of the current in a hundredth of the light, but not much less voltage', () => {
    expect(panel(1000, 1).amps).toBeCloseTo(0.0018, 4);
    // 12 cells · VT · ln(100) less.
    expect(panel(1000, 1e6).volts).toBeCloseTo(6.9 - SOLAR.cells * VT * Math.log(100), 1);
  });

  it('lets a battery run down through it in the dark', () => {
    const b = new CircuitBuilder();
    const pv = b.part('solar', 0, 0, { lux: 0 });
    const bat = b.part('battery', 20, 0, { kind: '9v' });
    b.connect(pv, '+', bat, '+').connect(pv, '-', bat, '-');
    const sim = simulate(b);
    sim.run(2);
    expect(sim.legCurrent(pv, '+')).toBeGreaterThan(0.1);
    expect(codes(sim)).toContain('solar-backwards');
  });
});

describe('switches something else works', () => {
  it.each([
    ['tilt', { tilted: false }, true],
    ['tilt', { tilted: true }, false],
    ['reed', { magnet: false }, false],
    ['reed', { magnet: true }, true],
  ])('%s %o', (type, props, on) => {
    const { b, ids } = series(ideal(), [
      [type, props, 'a', 'b'],
      ['resistor', { ohms: 900 }, 'a', 'b'],
    ]);
    const sim = simulate(b);
    sim.run(0.01);
    if (on) expect(sim.legCurrent(ids[1]!, 'a')).toBeCloseTo(0.01, 4);
    else expect(Math.abs(sim.legCurrent(ids[1]!, 'a'))).toBeLessThan(1e-7);
  });

  it('a reed switch welds shut when it carries far too much', () => {
    const { b, ps, part, r } = powered(9);
    const reed = part('reed', { magnet: true });
    const load = r(3.6);
    b.connect(ps, '+', reed, 'a').connect(reed, 'b', load, 'a').connect(load, 'b', ps, '-');
    const sim = simulate(b);
    sim.run(3);
    expect(damages(sim).map((e) => e.code)).toContain('reed-welded');
    sim.setProps(reed, { ...sim.device(reed)!.props, dead: 'short', magnet: false });
    sim.run(0.01);
    expect(sim.legCurrent(reed, 'a')).toBeGreaterThan(1);
  });
});

describe('lights with several LEDs', () => {
  it('each colour of an RGB LED has its own voltage', () => {
    const { b, ps, part, r } = powered(5);
    const led = part('rgb');
    // (5 − 1.9) V, (5 − 3.0) V and (5 − 3.1) V, for 20 mA each.
    const rs = [155, 100, 95].map((ohms) => r(ohms));
    ['r', 'g', 'b'].forEach((leg, i) => b.connect(ps, '+', rs[i]!, 'a').connect(rs[i]!, 'b', led, leg));
    b.connect(led, 'com', ps, '-');
    const sim = simulate(b);
    sim.run(0.5);
    for (const leg of ['r', 'g', 'b']) expect(sim.legCurrent(led, leg)).toBeCloseTo(0.02, 3);
    expect(sim.legCurrent(led, 'com')).toBeCloseTo(-0.06, 3);
    expect(codes(sim)).toEqual([]);
  });

  it('burns out one light at a time', () => {
    const { b, ps, part, r } = powered(9);
    const led = part('rgb');
    const [r1, r2] = [r(20), r(470)];
    b.connect(ps, '+', r1, 'a').connect(r1, 'b', led, 'r');
    b.connect(ps, '+', r2, 'a').connect(r2, 'b', led, 'b');
    b.connect(led, 'com', ps, '-');
    const sim = simulate(b);
    const before = sim.snapshot();
    sim.run(5);
    const [e, ...more] = damages(sim);
    expect(more).toEqual([]);
    expect(e).toMatchObject({ code: 'lights-burnt', props: { dead: 'burnt', lost: 1 } });
    expect(Math.abs(sim.legCurrent(led, 'r'))).toBeLessThan(1e-7);
    expect(sim.legCurrent(led, 'b')).toBeCloseTo((9 - 3.0) / 470, 3);
    // Going back in time makes it whole again.
    sim.restore(before);
    expect(sim.device(led)!.wreckage()).toEqual({ dead: '', lost: 0 });
    // So does a new one.
    sim.run(5);
    expect(damageOf('rgb', sim.device(led)!.props)).toBe('burnt');
    sim.setProps(led, { ...sim.device(led)!.props, dead: '', lost: 0 });
    sim.run(0.01);
    expect(sim.legCurrent(led, 'r')).toBeGreaterThan(0.1);
  });

  it('a display joins its two common legs', () => {
    const { b, ps, part, r } = powered(5);
    const ds = part('display');
    const ra = r(150);
    b.connect(ps, '+', ra, 'a').connect(ra, 'b', ds, 'a').connect(ds, 'com2', ps, '-');
    const sim = simulate(b);
    sim.run(0.01);
    expect(sim.legCurrent(ds, 'a')).toBeGreaterThan(0.018);
    expect(sim.legCurrent(ds, 'b')).toBeCloseTo(0, 6);
  });

  it('notices a common leg on the wrong side', () => {
    const { b, ps, part, r } = powered(5);
    const led = part('rgb');
    const ra = r(150);
    b.connect(ps, '+', led, 'com').connect(led, 'r', ra, 'a').connect(ra, 'b', ps, '-');
    const sim = simulate(b);
    sim.run(2);
    expect(codes(sim)).toEqual(['lights-backwards']);
  });
});

describe('bridge rectifier', () => {
  it.each(['~1', '~2'])('gives + at + with the supply on %s', (leg) => {
    const { b, ps, part, r } = powered(9);
    const br = part('bridge');
    const load = r(100);
    const other = leg === '~1' ? '~2' : '~1';
    b.connect(ps, '+', br, leg).connect(ps, '-', br, other);
    b.connect(br, '+', load, 'a').connect(load, 'b', br, '-');
    const sim = simulate(b);
    sim.run(0.01);
    // Two diodes on the way, about 0.75 V each at 75 mA.
    const volts = sim.legVoltage(load, 'a') - sim.legVoltage(load, 'b');
    expect(volts).toBeGreaterThan(7.4);
    expect(volts).toBeLessThan(7.7);
    expect(balance(sim, br)).toBeCloseTo(0, 9);
  });
});

describe('voltage regulator', () => {
  const circuit = (vin: number, ohms: number, seconds = 1) => {
    const { b, ps, part, r } = powered(vin);
    const u = part('regulator');
    const load = r(ohms);
    b.connect(ps, '+', u, 'in').connect(ps, '-', u, 'gnd');
    b.connect(u, 'out', load, 'a').connect(load, 'b', ps, '-');
    const sim = simulate(b);
    sim.run(seconds);
    return { sim, u, volts: sim.legVoltage(u, 'out') };
  };

  it('makes 5 V, whatever goes in', () => {
    for (const vin of [7.5, 9, 20]) {
      const { sim, u, volts } = circuit(vin, 100);
      expect(volts).toBeCloseTo(5, 2);
      // What goes in comes out: 50 mA, and about 5 to 20 mA for itself.
      expect(sim.legCurrent(u, 'out')).toBeCloseTo(-0.05, 3);
      expect(balance(sim, u)).toBeCloseTo(0, 9);
      expect(codes(sim)).toEqual([]);
    }
  });

  it('turns the rest into heat', () => {
    const { sim, u } = circuit(12, 50);
    // (12 − 5) V · 0.1 A, and 12 V · (12 V · 4.3 mA / 5 V) for itself.
    expect(sim.device(u)!.heat(sim.x)).toBeCloseTo(0.7 + 0.124, 2);
  });

  it("can't make 5 V out of 5 V", () => {
    const { sim, volts } = circuit(5, 100);
    expect(volts).toBeLessThan(3.95);
    expect(volts).toBeGreaterThan(3.7);
    expect(codes(sim)).toEqual(['regulator-starved']);
  });

  it('switches itself off when it gets too hot, and on again', () => {
    // 10 V · 1 A · 50 °C/W would be 525 °C.
    const { sim, u } = circuit(15, 5, 10);
    expect(damages(sim)).toEqual([]);
    expect(codes(sim)).toEqual(['regulator-hot']);
    let on = 0;
    let off = 0;
    for (let i = 0; i < 40; i++) {
      sim.run(0.1);
      if (sim.readouts(u).tripped) off++;
      else on++;
      expect(sim.readouts(u).celsius).toBeLessThan(160);
    }
    expect(on).toBeGreaterThan(0);
    expect(off).toBeGreaterThan(0);
  });
});

describe('op-amp', () => {
  /** Volts at the output, for a gain set by two resistors. */
  const amplifier = (vin: number, supply = 9) => {
    const { b, ps, part, r } = powered(supply);
    const u = part('opamp');
    const src = part('supply', { volts: vin });
    const [rf, rg, load] = [r(9000), r(1000), r(10_000)];
    b.connect(ps, '+', u, 'v+').connect(ps, '-', u, 'v-').connect(src, '-', ps, '-');
    b.connect(src, '+', u, 'in1+').connect(u, 'out1', rf, 'a').connect(rf, 'b', u, 'in1-');
    b.connect(u, 'in1-', rg, 'a').connect(rg, 'b', ps, '-');
    b.connect(u, 'out1', load, 'a').connect(load, 'b', ps, '-');
    const sim = simulate(b);
    sim.run(0.01);
    return { sim, u, volts: sim.legVoltage(u, 'out1') };
  };

  it('amplifies by 1 + 9 kΩ / 1 kΩ', () => {
    const { sim, u, volts } = amplifier(0.3);
    expect(volts).toBeCloseTo(3, 2);
    expect(balance(sim, u)).toBeCloseTo(0, 9);
    expect(sim.dcOp()).toBe(true);
    expect(sim.legVoltage(u, 'out1')).toBeCloseTo(3, 2);
  });

  it('stops 1.5 V below its supply', () => {
    // (30 Ω · 1.5 mA of its own resistance on top of that.)
    expect(amplifier(2).volts).toBeCloseTo(7.5 - 0.045, 1);
  });

  it('follows a wave without hurrying the simulator', () => {
    const { b, ps, part } = powered(9);
    const u = part('opamp');
    const src = part('generator', { wave: 'sine', hz: 100, vpp: 1, offset: 2 });
    b.connect(ps, '+', u, 'v+').connect(ps, '-', u, 'v-').connect(src, '-', ps, '-');
    b.connect(src, '+', u, 'in1+').connect(u, 'out1', u, 'in1-');
    const sim = simulate(b);
    sim.run(0.02);
    const { steps, rejected } = sim.stats;
    sim.run(0.1);
    expect(sim.legVoltage(u, 'out1')).toBeCloseTo(sim.legVoltage(src, '+'), 3);
    // Ten waves, each of which the generator wants to see in 60 steps.
    expect(sim.stats.steps - steps).toBeLessThan(700);
    expect(sim.stats.rejected - rejected).toBeLessThan(20);
  });

  it('moves no faster than 0.3 V/µs', () => {
    const { b, ps, part, r } = powered(12);
    const u = part('opamp');
    const src = part('supply', { volts: 0 });
    const load = r(10_000);
    b.connect(ps, '+', u, 'v+').connect(ps, '-', u, 'v-').connect(src, '-', ps, '-');
    b.connect(src, '+', u, 'in1+').connect(u, 'out1', u, 'in1-');
    b.connect(u, 'out1', load, 'a').connect(load, 'b', ps, '-');
    const sim = simulate(b);
    sim.run(1e-3);
    const t0 = sim.t;
    sim.setProps(src, { volts: 6, limit: 0.5 });
    while (sim.legVoltage(u, 'out1') < 3) sim.step();
    expect((sim.t - t0) * 1e6).toBeGreaterThan(9.9);
    expect((sim.t - t0) * 1e6).toBeLessThan(11.5);
    sim.run(1e-3);
    expect(sim.legVoltage(u, 'out1')).toBeCloseTo(6, 2);
  });

  it('gives no more than about 40 mA', () => {
    const { b, ps, part, r } = powered(9);
    const u = part('opamp');
    const load = r(1);
    b.connect(ps, '+', u, 'v+').connect(ps, '-', u, 'v-');
    b.connect(ps, '+', u, 'in2+').connect(ps, '-', u, 'in2-');
    b.connect(u, 'out2', load, 'a').connect(load, 'b', ps, '-');
    const sim = simulate(b);
    sim.run(0.01);
    expect(sim.legCurrent(load, 'a')).toBeCloseTo(0.0405, 3);
  });

  it('oscillates as a square wave generator, at the right speed', () => {
    // Thresholds at a third and two thirds of what it puts out, on a cap charged through 10 kΩ.
    const { b, ps, part, r } = powered(12);
    const u = part('opamp');
    const [ra, rb, rc, rf] = [r(100e3), r(100e3), r(100e3), r(10e3)];
    const c = part('capacitor', { farads: 100e-9 });
    b.connect(ps, '+', u, 'v+').connect(ps, '-', u, 'v-');
    b.connect(ps, '+', ra, 'a').connect(ra, 'b', u, 'in1+');
    b.connect(ps, '-', rb, 'a').connect(rb, 'b', u, 'in1+');
    b.connect(u, 'out1', rc, 'a').connect(rc, 'b', u, 'in1+');
    b.connect(u, 'out1', rf, 'a').connect(rf, 'b', u, 'in1-');
    b.connect(u, 'in1-', c, 'a').connect(c, 'b', ps, '-');
    const sim = simulate(b);
    const flips: number[] = [];
    let was = false;
    sim.run(5e-3);
    while (sim.t < 0.03) {
      sim.step();
      const high = sim.legVoltage(u, 'out1') > 5;
      if (high && !was) flips.push(sim.t);
      was = high;
    }
    // Between 4 V and (12 + 10.5) / 3 = 7.5 V: up from 0 towards 10.5 V, down towards 0.
    const period = 1e-3 * (Math.log((10.5 - 4) / (10.5 - 7.5)) + Math.log(7.5 / 4));
    expect(flips.length).toBeGreaterThan(5);
    const mean = (flips.at(-1)! - flips[0]!) / (flips.length - 1);
    expect(mean / period).toBeGreaterThan(0.97);
    expect(mean / period).toBeLessThan(1.08);
    expect(sim.stats.struggles).toBe(0);
  });
});

/** The classic blinker. */
function astable(vcc: number, r1: number, r2: number, farads: number, load = 1000) {
  const { b, ps, part, r } = powered(vcc);
  const u = part('timer');
  const [ra, rb, rl] = [r(r1), r(r2), r(load)];
  const c = part('capacitor', { farads });
  b.connect(ps, '+', u, 'vcc').connect(ps, '-', u, 'gnd').connect(ps, '+', u, 'reset');
  b.connect(ps, '+', ra, 'a').connect(ra, 'b', u, 'dis').connect(u, 'dis', rb, 'a');
  b.connect(rb, 'b', u, 'thr').connect(u, 'thr', u, 'trig').connect(u, 'trig', c, 'a');
  b.connect(c, 'b', ps, '-').connect(u, 'out', rl, 'a').connect(rl, 'b', ps, '-');
  return { b, u, c, sim: simulate(b) };
}

describe('555 timer', () => {
  /** When its output went up and down. */
  const edges = (sim: Simulator, u: string, seconds: number) => {
    const up: number[] = [];
    const down: number[] = [];
    let was = !!sim.readouts(u).high;
    while (sim.t < seconds) {
      sim.step();
      const high = !!sim.readouts(u).high;
      if (high !== was) (high ? up : down).push(sim.t);
      was = high;
    }
    return { up, down };
  };

  it.each([
    [10_000, 68_000, 10e-9],
    [1000, 10_000, 1e-6],
    [100_000, 100_000, 100e-9],
  ])('blinks on time with %d Ω, %d Ω and %d F', (r1, r2, c) => {
    const { sim, u } = astable(9, r1, r2, c);
    const high = Math.LN2 * (r1 + r2) * c;
    const low = Math.LN2 * r2 * c;
    const { up, down } = edges(sim, u, 8 * (high + low));
    // (A little over: its discharge transistor doesn't quite get down to 0 V.)
    expect((up[3]! - up[2]!) / (high + low)).toBeGreaterThan(0.998);
    expect((up[3]! - up[2]!) / (high + low)).toBeLessThan(1.015);
    expect((down[2]! - up[2]!) / high).toBeCloseTo(1, 2);
    expect(balance(sim, u)).toBeCloseTo(0, 9);
  });

  it("doesn't mind what the supply is", () => {
    const period = [5, 15].map((v) => {
      const { sim, u } = astable(v, 1000, 10_000, 1e-6);
      const { up } = edges(sim, u, 0.08);
      return up[3]! - up[2]!;
    });
    expect(period[0]! / period[1]!).toBeCloseTo(1, 2);
  });

  it('gives the same answer however time is cut up', () => {
    const [one, many] = [astable(9, 1000, 10_000, 1e-6), astable(9, 1000, 10_000, 1e-6)];
    one.sim.run(0.05);
    for (let i = 0; i < 50; i++) many.sim.run(0.001);
    expect(many.sim.t).toBe(one.sim.t);
    expect([...many.sim.x]).toEqual([...one.sim.x]);
  });

  it('comes back exactly from a snapshot', () => {
    const { sim } = astable(9, 1000, 10_000, 1e-6);
    sim.run(0.02);
    const snap = sim.snapshot();
    sim.run(0.03);
    const [t, x] = [sim.t, [...sim.x]];
    sim.restore(snap);
    sim.run(0.03);
    expect(sim.t).toBe(t);
    expect([...sim.x]).toEqual(x);
  });

  it('its output stays 1.3 V below the supply, and near 0 V', () => {
    const { sim, u } = astable(9, 1000, 10_000, 1e-6, 100);
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      sim.run(1e-3);
      seen.add(sim.legVoltage(u, 'out').toFixed(1));
    }
    // (7.7 V over 106 Ω, 100 Ω of it outside.)
    expect([...seen].sort()).toEqual(['0.0', '7.3']);
  });

  it('gives one pulse of 1.1 · R · C when triggered', () => {
    const { b, ps, part, r } = powered(9);
    const u = part('timer');
    const [rt, pull] = [r(100_000), r(10_000)];
    const c = part('capacitor', { farads: 1e-6 });
    const btn = part('button');
    b.connect(ps, '+', u, 'vcc').connect(ps, '-', u, 'gnd').connect(ps, '+', u, 'reset');
    b.connect(ps, '+', rt, 'a').connect(rt, 'b', u, 'thr').connect(u, 'thr', u, 'dis');
    b.connect(u, 'thr', c, 'a').connect(c, 'b', ps, '-');
    b.connect(ps, '+', pull, 'a').connect(pull, 'b', u, 'trig');
    b.connect(u, 'trig', btn, 'a1').connect(btn, 'b1', ps, '-');
    const sim = simulate(b);
    sim.run(0.2);
    expect(sim.readouts(u).high).toBe(0);
    sim.input(btn, 1);
    sim.run(0.01);
    sim.input(btn, 0);
    const t0 = sim.t - 0.01;
    while (sim.readouts(u).high) sim.step();
    expect(sim.t - t0).toBeCloseTo(Math.log(3) * 0.1, 3);
  });

  it('burns out when its discharge leg goes straight to +', () => {
    const { b, ps, part } = powered(9);
    const u = part('timer');
    b.connect(ps, '+', u, 'vcc').connect(ps, '-', u, 'gnd').connect(ps, '+', u, 'dis');
    b.connect(ps, '+', u, 'thr').connect(ps, '+', u, 'trig');
    const sim = simulate(b);
    sim.run(5);
    expect(damages(sim).map((e) => e.code)).toEqual(['chip-burnt']);
  });
});

describe('light and temperature', () => {
  it('a phototransistor lets through 2.8 µA per lux', () => {
    const { b, ps, part, r } = powered(9);
    const q = part('phototransistor', { lux: 500 });
    const load = r(1000);
    b.connect(ps, '+', q, 'C').connect(q, 'E', load, 'a').connect(load, 'b', ps, '-');
    const sim = simulate(b);
    sim.run(0.01);
    expect(sim.legCurrent(q, 'C') / 1.4e-3).toBeGreaterThan(1);
    expect(sim.legCurrent(q, 'C') / 1.4e-3).toBeLessThan(1.2);
    // In bright light the resistor is what limits it, and a little stays across it.
    sim.setProps(q, { lux: 10_000 });
    sim.run(0.01);
    expect(sim.legVoltage(load, 'a')).toBeCloseTo(9 - 0.05, 1);
  });

  it.each([
    [-40, 0.1],
    [0, 0.5],
    [25, 0.75],
    [100, 1.5],
  ])('a TMP36 at %d °C gives %d V', (celsius, volts) => {
    const { b, ps, part, r } = powered(5);
    const u = part('tmp36', { celsius });
    const load = r(1e6);
    b.connect(ps, '+', u, 'v+')
      .connect(ps, '-', u, 'gnd')
      .connect(u, 'out', load, 'a')
      .connect(load, 'b', ps, '-');
    const sim = simulate(b);
    sim.run(0.01);
    expect(sim.legVoltage(u, 'out')).toBeCloseTo(volts, 3);
    expect(codes(sim)).toEqual([]);
  });

  it('a TMP36 can only give a quarter of a milliamp', () => {
    const { b, ps, part, r } = powered(5);
    const u = part('tmp36');
    const load = r(100);
    b.connect(ps, '+', u, 'v+')
      .connect(ps, '-', u, 'gnd')
      .connect(u, 'out', load, 'a')
      .connect(load, 'b', ps, '-');
    const sim = simulate(b);
    sim.run(0.01);
    expect(sim.legCurrent(load, 'a')).toBeCloseTo(0.00025, 5);
  });
});

describe('chips and their supply', () => {
  const chip = (type: string, [plus, minus]: [string, string], battery: string) => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, { kind: battery });
    const u = b.part(type, 20, 0);
    b.connect(bat, '+', u, plus).connect(bat, '-', u, minus);
    const sim = simulate(b);
    return { sim, u };
  };

  it.each([
    ['timer', 'gnd', 'vcc'],
    ['opamp', 'v-', 'v+'],
    ['tmp36', 'gnd', 'v+'],
    ['regulator', 'gnd', 'in'],
  ])('a %s in backwards burns out', (type, plus, minus) => {
    const { sim } = chip(type, [plus, minus], '9v');
    sim.run(0.2);
    expect(damages(sim).length || codes(sim).includes('chip-backwards')).toBeTruthy();
    sim.run(10);
    expect(sim.device(sim.netlist.parts[1]!.id)!.damage).toBe('burnt');
    expect(sim.stats.struggles).toBe(0);
  });

  it('9 V is too much for a TMP36, and fine for the others', () => {
    const { sim } = chip('tmp36', ['v+', 'gnd'], '9v');
    sim.run(10);
    expect(damages(sim).map((e) => e.code)).toEqual(['chip-burnt']);
    for (const [type, a, z] of [
      ['timer', 'vcc', 'gnd'],
      ['opamp', 'v+', 'v-'],
      ['regulator', 'in', 'gnd'],
    ] as const) {
      const ok = chip(type, [a, z], '9v').sim;
      ok.run(10);
      expect(damages(ok)).toEqual([]);
      expect(codes(ok)).toEqual([]);
    }
  });

  it('3 V is too little for a 555', () => {
    const { sim } = chip('timer', ['vcc', 'gnd'], 'aa2');
    sim.run(1);
    expect(codes(sim)).toEqual(['chip-weak']);
  });
});
