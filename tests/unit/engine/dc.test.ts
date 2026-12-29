import { describe, expect, it } from 'vitest';
import { CircuitBuilder } from '../../../src/engine/builder';
import { DIODES, LEDS, MOTOR, VT, ledDiode } from '../../../src/engine/parts/models';
import type { Props } from '../../../src/engine/types';
import { ideal, series, simulate } from './helpers';

/** Solve V = I·R + Vd(I) for a diode in series with a resistor (bisection on I). */
function diodeCurrent(v: number, r: number, is: number, n: number, rs: number): number {
  let lo = 0;
  let hi = v / r;
  for (let k = 0; k < 200; k++) {
    const i = (lo + hi) / 2;
    const vd = n * VT * Math.log1p(i / is) + i * rs;
    if (i * r + vd > v) hi = i;
    else lo = i;
  }
  return (lo + hi) / 2;
}

describe('DC operating point', () => {
  it('divides a voltage between two resistors', () => {
    const { b, ids } = series(ideal(), [
      ['resistor', { ohms: 1000 }, 'a', 'b'],
      ['resistor', { ohms: 2000 }, 'a', 'b'],
    ]);
    const sim = simulate(b);
    expect(sim.dcOp()).toBe(true);
    expect(sim.legVoltage(ids[1]!, 'a')).toBeCloseTo(6, 6);
    expect(sim.legCurrent(ids[0]!, 'a')).toBeCloseTo(0.003, 9);
  });

  it('loses volts inside a real battery', () => {
    const { b, bat } = series({ kind: '9v' }, [['resistor', { ohms: 100 }, 'a', 'b']]);
    const sim = simulate(b);
    sim.dcOp();
    // 1.7 Ω inside: 9 V × 100 / 101.7 across the resistor.
    expect(sim.legVoltage(bat, '+')).toBeCloseTo((9 * 100) / 101.7, 4);
  });

  it('matches the diode equation', () => {
    const m = DIODES['1N4148']!;
    const { b, ids } = series(ideal(), [
      ['resistor', { ohms: 1000 }, 'a', 'b'],
      ['diode', { model: '1N4148' }, 'a', 'k'],
    ]);
    const sim = simulate(b);
    expect(sim.dcOp()).toBe(true);
    const expected = diodeCurrent(9, 1000, m.is, m.n, m.rs);
    expect(sim.legCurrent(ids[1]!, 'a')).toBeCloseTo(expected, 8);
    expect(sim.legVoltage(ids[1]!, 'a')).toBeGreaterThan(0.6);
    expect(sim.legVoltage(ids[1]!, 'a')).toBeLessThan(0.8);
  });

  it('blocks current when a diode is backwards', () => {
    const { b, ids } = series(ideal(), [
      ['resistor', { ohms: 1000 }, 'a', 'b'],
      ['diode', { model: '1N4001' }, 'k', 'a'],
    ]);
    const sim = simulate(b);
    sim.dcOp();
    expect(Math.abs(sim.legCurrent(ids[0]!, 'a'))).toBeLessThan(1e-6);
  });

  it('puts the rated forward voltage across an LED at 20 mA', () => {
    for (const color of Object.keys(LEDS)) {
      const vf = LEDS[color]!.vf;
      const { b, ids } = series(ideal(), [
        ['resistor', { ohms: (9 - vf) / 0.02 }, 'a', 'b'],
        ['led', { color }, 'a', 'k'],
      ]);
      const sim = simulate(b);
      expect(sim.dcOp()).toBe(true);
      expect(sim.legCurrent(ids[1]!, 'a')).toBeCloseTo(0.02, 5);
      expect(sim.legVoltage(ids[1]!, 'a')).toBeCloseTo(vf, 3);
    }
    // The fitted model really does give vf at 20 mA.
    const red = ledDiode(LEDS.red!);
    expect(red.n * VT * Math.log1p(0.02 / red.is) + 0.02 * red.rs).toBeCloseTo(1.9, 9);
  });

  it('holds a Zener at its voltage', () => {
    const { b, ids } = series(ideal(), [
      ['resistor', { ohms: 1000 }, 'a', 'b'],
      ['zener', { volts: 5.1 }, 'k', 'a'],
    ]);
    const sim = simulate(b);
    expect(sim.dcOp()).toBe(true);
    const v = sim.legVoltage(ids[1]!, 'k');
    expect(v).toBeGreaterThan(5.0);
    expect(v).toBeLessThan(5.2);
  });

  it('switches an NPN transistor fully on with base current', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, ideal());
    const rb = b.part('resistor', 10, 0, { ohms: 10_000 });
    const rc = b.part('resistor', 10, 10, { ohms: 1000 });
    const q = b.part('npn', 30, 0);
    b.connect(bat, '+', rb, 'a').connect(rb, 'b', q, 'B');
    b.connect(bat, '+', rc, 'a').connect(rc, 'b', q, 'C');
    b.connect(q, 'E', bat, '-');
    const sim = simulate(b);
    expect(sim.dcOp()).toBe(true);
    expect(sim.legVoltage(q, 'C')).toBeLessThan(0.2);
    expect(sim.legCurrent(q, 'C')).toBeGreaterThan(0.0088);
    // Everything that goes in comes out of the emitter.
    const sum = sim.legCurrent(q, 'C') + sim.legCurrent(q, 'B') + sim.legCurrent(q, 'E');
    expect(Math.abs(sum)).toBeLessThan(1e-12);
  });

  it('amplifies base current by its gain in the active region', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, ideal());
    const rb = b.part('resistor', 10, 0, { ohms: 1e6 });
    const rc = b.part('resistor', 10, 10, { ohms: 100 });
    const q = b.part('npn', 30, 0, { model: '2N3904' });
    b.connect(bat, '+', rb, 'a').connect(rb, 'b', q, 'B');
    b.connect(bat, '+', rc, 'a').connect(rc, 'b', q, 'C');
    b.connect(q, 'E', bat, '-');
    const sim = simulate(b);
    sim.dcOp();
    expect(sim.legCurrent(q, 'C') / sim.legCurrent(q, 'B')).toBeCloseTo(150, 0);
  });

  it('works the same, mirrored, for a PNP', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, ideal());
    const rb = b.part('resistor', 10, 0, { ohms: 10_000 });
    const rc = b.part('resistor', 10, 10, { ohms: 1000 });
    const q = b.part('pnp', 30, 0);
    b.connect(bat, '+', q, 'E');
    b.connect(q, 'B', rb, 'a').connect(rb, 'b', bat, '-');
    b.connect(q, 'C', rc, 'a').connect(rc, 'b', bat, '-');
    const sim = simulate(b);
    expect(sim.dcOp()).toBe(true);
    expect(sim.legVoltage(q, 'C')).toBeGreaterThan(8.8);
    expect(sim.legCurrent(q, 'C')).toBeLessThan(-0.0088);
  });

  it('lets nothing through a transistor that is in backwards', () => {
    for (const type of ['npn', 'pnp']) {
      const b = new CircuitBuilder();
      const bat = b.part('battery', 0, 0, ideal('aa2'));
      const q = b.part(type, 20, 0);
      // The base hangs loose. The other way round there is no path either: it is no diode.
      const [plus, minus] = type === 'npn' ? ['E', 'C'] : ['C', 'E'];
      b.connect(bat, '+', q, plus!).connect(q, minus!, bat, '-');
      const sim = simulate(b);
      expect(sim.dcOp()).toBe(true);
      expect(Math.abs(sim.legCurrent(q, 'C'))).toBeLessThan(1e-9);
    }
  });

  it('follows the square law of a MOSFET', () => {
    // A 2N7000 (2.1 V, 0.07 A/V², 2 % per volt) with 6 V on its gate: 3.9 V past the threshold.
    const amps = (kind: string) => {
      const b = new CircuitBuilder();
      const gate = b.part('battery', 0, 0, ideal('aa4'));
      const drain = b.part('battery', 20, 0, ideal(kind));
      const q = b.part('nmos', 40, 0, { model: '2N7000' });
      b.connect(gate, '+', q, 'G').connect(gate, '-', q, 'S');
      b.connect(drain, '+', q, 'D').connect(drain, '-', q, 'S');
      const sim = simulate(b);
      expect(sim.dcOp()).toBe(true);
      return sim.legCurrent(q, 'D');
    };
    // 1.5 V across it: k·(vov·vds − vds²/2). 9 V, where the channel is pinched off: k/2·vov².
    expect(amps('aa')).toBeCloseTo(0.07 * (3.9 * 1.5 - 1.5 ** 2 / 2) * 1.03, 6);
    expect(amps('9v')).toBeCloseTo((0.07 / 2) * 3.9 ** 2 * 1.18, 6);
  });

  it('turns a MOSFET on and off with its gate voltage', () => {
    for (const on of [true, false]) {
      const b = new CircuitBuilder();
      const bat = b.part('battery', 0, 0, ideal());
      const r = b.part('resistor', 10, 0, { ohms: 100 });
      const q = b.part('nmos', 30, 0, { model: '2N7000' });
      b.connect(bat, '+', r, 'a').connect(r, 'b', q, 'D').connect(q, 'S', bat, '-');
      b.connect(q, 'G', bat, on ? '+' : '-');
      const sim = simulate(b);
      expect(sim.dcOp()).toBe(true);
      const id = sim.legCurrent(q, 'D');
      if (on) {
        expect(id).toBeGreaterThan(0.085);
        expect(sim.legVoltage(q, 'D')).toBeLessThan(0.3);
      } else {
        expect(Math.abs(id)).toBeLessThan(1e-6);
      }
    }
  });

  it('turns a P-channel MOSFET on by pulling its gate low', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, ideal());
    const r = b.part('resistor', 10, 0, { ohms: 1000 });
    const q = b.part('pmos', 30, 0, { model: 'BS250' });
    b.connect(bat, '+', q, 'S').connect(q, 'D', r, 'a').connect(r, 'b', bat, '-');
    b.connect(q, 'G', bat, '-');
    const sim = simulate(b);
    expect(sim.dcOp()).toBe(true);
    expect(sim.legVoltage(q, 'D')).toBeGreaterThan(8.5);
  });

  it('divides with a potentiometer', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, ideal());
    const pot = b.part('pot', 10, 0, { ohms: 10_000, turn: 0.25 });
    b.connect(bat, '+', pot, 'a').connect(pot, 'b', bat, '-');
    const sim = simulate(b);
    sim.dcOp();
    expect(sim.legVoltage(pot, 'w')).toBeCloseTo(6.75, 3);
    expect(sim.setProps(pot, { ...b.get(pot).props, turn: 0.5 })).toBe(true);
    sim.dcOp();
    expect(sim.legVoltage(pot, 'w')).toBeCloseTo(4.5, 3);
  });

  it('reads light and temperature with sensors', () => {
    const { b, ids } = series(ideal(), [['ldr', { lux: 10 }, 'a', 'b']]);
    const sim = simulate(b);
    sim.dcOp();
    expect(9 / sim.legCurrent(ids[0]!, 'a')).toBeCloseTo(10_000, -1);
    sim.setProps(ids[0]!, { lux: 1000 });
    sim.dcOp();
    expect(9 / sim.legCurrent(ids[0]!, 'a')).toBeLessThan(1000);

    const t = series(ideal(), [['ntc', { celsius: 25 }, 'a', 'b']]);
    const tsim = simulate(t.b);
    tsim.dcOp();
    expect(9 / tsim.legCurrent(t.ids[0]!, 'a')).toBeCloseTo(10_000, 0);
  });

  it('opens and closes a switch', () => {
    const { b, ids } = series(ideal(), [
      ['switch', { on: false }, 'a', 'b'],
      ['resistor', { ohms: 90 }, 'a', 'b'],
    ]);
    const sim = simulate(b);
    sim.dcOp();
    expect(Math.abs(sim.legCurrent(ids[1]!, 'a'))).toBeLessThan(1e-7);
    sim.setProps(ids[0]!, { on: true, span: 2 });
    sim.dcOp();
    expect(sim.legCurrent(ids[1]!, 'a')).toBeCloseTo(9 / 90.02, 6);
  });

  it('presses a push button', () => {
    const { b, ids } = series(ideal(), [
      ['button', {}, 'a1', 'b1'],
      ['resistor', { ohms: 100 }, 'a', 'b'],
    ]);
    const sim = simulate(b);
    sim.dcOp();
    expect(Math.abs(sim.legCurrent(ids[1]!, 'a'))).toBeLessThan(1e-7);
    sim.input(ids[0]!, 1);
    sim.dcOp();
    expect(sim.legCurrent(ids[1]!, 'a')).toBeCloseTo(0.09, 4);
  });

  it('floats a part that is not connected to anything without failing', () => {
    const b = new CircuitBuilder();
    b.part('resistor', 0, 0);
    b.part('led', 10, 0);
    const sim = simulate(b);
    expect(sim.dcOp()).toBe(true);
  });
});

describe('a motor that has settled', () => {
  const motor = (load: number, ohms = 0) => {
    const { b, ids } = series(ideal(ohms ? '9v' : 'aa2'), [
      ['motor', { load }, 'a', 'b'],
      ...(ohms ? [['resistor', { ohms }, 'a', 'b'] as [string, Props, string, string]] : []),
    ]);
    const sim = simulate(b);
    return { sim, amps: () => sim.legCurrent(ids[0]!, 'a'), speed: () => sim.readouts(ids[0]!).rpm! };
  };

  it('turns at the speed where friction and its load take up all its torque', () => {
    // K·i = b·ω + load and V = r·i + K·ω, so i = (V + K·load/b) ÷ (r + K²/b).
    const { r, k, b, volts } = MOTOR;
    for (const share of [0, 0.2, 0.5, 0.8]) {
      const load = (share * k * volts) / r;
      const amps = (volts + (k * load) / b) / (r + k ** 2 / b);
      const rpm = (((volts - r * amps) / k) * 60) / (2 * Math.PI);
      const still = motor(share);
      expect(still.sim.dcOp()).toBe(true);
      expect(still.amps()).toBeCloseTo(amps, 4);
      expect(still.speed()).toBeCloseTo(rpm, 0);
      // The same as when it is left to run up to speed.
      const run = motor(share);
      run.sim.run(3);
      expect(run.amps()).toBeCloseTo(amps, 3);
      // Solving again from where it ended up makes no difference either.
      expect(run.sim.dcOp()).toBe(true);
      expect(run.amps()).toBeCloseTo(amps, 4);
    }
  });

  it('stands still when the load is too much for it, and is never driven backwards by it', () => {
    // 9 V over 330 Ω and the winding: far too little to move this load.
    const m = motor(0.9, 330);
    for (let again = 0; again < 3; again++) {
      expect(m.sim.dcOp()).toBe(true);
      expect(m.amps()).toBeCloseTo(9 / (330 + MOTOR.r), 5);
      expect(m.speed()).toBeGreaterThan(0);
      expect(m.speed()).toBeLessThan(1);
    }
  });
});
