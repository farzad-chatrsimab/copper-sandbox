import { describe, expect, it } from 'vitest';
import { CircuitBuilder } from '../../../src/engine/builder';
import { compileNetlist } from '../../../src/engine/netlist';
import { MOTOR } from '../../../src/engine/parts/models';
import { inductorDcr } from '../../../src/engine/devices/passive';
import { Simulator } from '../../../src/engine/sim/simulator';
import { ideal, series, simulate } from './helpers';

describe('transient analysis', () => {
  it('charges a capacitor through a resistor with time constant RC', () => {
    const { b, ids } = series(ideal(), [
      ['resistor', { ohms: 1000 }, 'a', 'b'],
      ['capacitor', { farads: 1e-6 }, 'a', 'b'],
    ]);
    const sim = simulate(b);
    const cap = ids[1]!;
    expect(sim.legVoltage(cap, 'a')).toBe(0);
    for (const target of [0.5e-3, 1e-3, 2e-3, 5e-3]) {
      sim.run(target - sim.t);
      const expected = 9 * (1 - Math.exp(-sim.t / 1e-3));
      expect(Math.abs(sim.legVoltage(cap, 'a') - expected)).toBeLessThan(0.01 * 9);
    }
    // About twenty steps per time constant, not thousands.
    expect(sim.stats.steps).toBeLessThan(400);
  });

  it('grows the current in an inductor with time constant L/R', () => {
    const l = 0.1;
    const r = 100 + inductorDcr(l);
    const { b, ids } = series(ideal(), [
      ['resistor', { ohms: 100 }, 'a', 'b'],
      ['inductor', { henries: l }, 'a', 'b'],
    ]);
    const sim = simulate(b);
    const tau = l / r;
    for (const k of [0.5, 1, 3]) {
      sim.run(k * tau - sim.t);
      const expected = (9 / r) * (1 - Math.exp(-sim.t / tau));
      expect(sim.legCurrent(ids[1]!, 'a')).toBeCloseTo(expected, 3);
    }
  });

  it('rings an LC circuit at 1/(2π√LC)', () => {
    // Charge the capacitor from the battery, then flip it over to the inductor.
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, ideal());
    const sw = b.part('slide', 10, 0, { right: false });
    const c = b.part('capacitor', 20, 0, { farads: 1e-6 });
    const l = b.part('inductor', 20, 10, { henries: 0.01 });
    b.connect(bat, '+', sw, 'a').connect(sw, 'c', c, 'a').connect(c, 'b', bat, '-');
    b.connect(sw, 'b', l, 'a').connect(l, 'b', bat, '-');
    const sim = simulate(b);
    sim.run(5e-3);
    expect(sim.legVoltage(c, 'a')).toBeCloseTo(9, 2);
    sim.setProps(sw, { right: true });
    const t0 = sim.t;
    const crossings: number[] = [];
    let last = sim.legVoltage(c, 'a');
    let lastT = sim.t;
    while (sim.t < t0 + 5e-3) {
      sim.step();
      const v = sim.legVoltage(c, 'a');
      if (last > 0 && v <= 0) crossings.push(lastT + ((sim.t - lastT) * last) / (last - v));
      last = v;
      lastT = sim.t;
    }
    const period = (crossings.at(-1)! - crossings[0]!) / (crossings.length - 1);
    const f0 = 1 / (2 * Math.PI * Math.sqrt(0.01 * 1e-6));
    expect(Math.abs(1 / period - f0) / f0).toBeLessThan(0.01);
  });

  it('gives the same answer however the time is chopped up', () => {
    const make = () => {
      const { b } = series({ kind: '9v' }, [
        ['resistor', { ohms: 470 }, 'a', 'b'],
        ['led', { color: 'green' }, 'a', 'k'],
        ['electrolytic', { farads: 100e-6 }, '+', '-'],
      ]);
      return simulate(b);
    };
    const one = make();
    one.run(0.05);
    const many = make();
    for (let i = 0; i < 50; i++) many.run(0.001);
    expect(many.t).toBe(one.t);
    expect(Array.from(many.x)).toEqual(Array.from(one.x));
  });

  it('rewinds to a snapshot and replays the same future', () => {
    const { b } = series(ideal(), [
      ['resistor', { ohms: 1000 }, 'a', 'b'],
      ['capacitor', { farads: 1e-6 }, 'a', 'b'],
    ]);
    const sim = simulate(b);
    sim.run(1e-3);
    const snap = sim.snapshot();
    sim.run(1e-3);
    const after = Array.from(sim.x);
    const t = sim.t;
    sim.restore(snap);
    sim.run(1e-3);
    expect(sim.t).toBe(t);
    expect(Array.from(sim.x)).toEqual(after);
  });

  it('keeps a capacitor charged when the circuit is rebuilt', () => {
    const { b, ids } = series(ideal(), [
      ['resistor', { ohms: 1000 }, 'a', 'b'],
      ['capacitor', { farads: 1e-6 }, 'a', 'b'],
    ]);
    const sim = simulate(b);
    sim.run(2e-3);
    const v = sim.legVoltage(ids[1]!, 'a');
    // Add an unrelated part: a new netlist, a new simulator, the same charge.
    b.part('resistor', 80, 80);
    const next = new Simulator(compileNetlist(b.circuit), { carry: sim.carry() });
    expect(next.t).toBe(sim.t);
    next.step();
    expect(next.legVoltage(ids[1]!, 'a')).toBeCloseTo(v, 3);
  });

  it('takes big steps once nothing is changing', () => {
    const { b } = series({ kind: '9v' }, [
      ['resistor', { ohms: 470 }, 'a', 'b'],
      ['led', { color: 'red' }, 'a', 'k'],
    ]);
    const sim = simulate(b);
    sim.run(1);
    expect(sim.stats.steps).toBeLessThan(300);
  });

  it('spins a motor up to its no-load speed', () => {
    const { b, ids } = series(ideal('aa2'), [['motor', {}, 'a', 'b']]);
    const sim = simulate(b);
    sim.run(0.02);
    const early = sim.readouts(ids[0]!).rpm!;
    sim.run(1);
    const omega = (3 * MOTOR.k) / (MOTOR.r * MOTOR.b + MOTOR.k * MOTOR.k);
    expect(sim.readouts(ids[0]!).rpm!).toBeCloseTo((omega * 60) / (2 * Math.PI), -1);
    expect(early).toBeLessThan(sim.readouts(ids[0]!).rpm!);
    // Spinning freely it draws little current; held still it draws a lot.
    const free = sim.legCurrent(ids[0]!, 'a');
    sim.setProps(ids[0]!, { load: 1 });
    sim.run(1);
    expect(sim.legCurrent(ids[0]!, 'a')).toBeGreaterThan(10 * free);
  });

  it('lets the current of a capacitor straight across a battery die away', () => {
    // The jump at power-on must not echo back and forth in the trapezoidal rule.
    for (const rint of [0, 0.2, 1.7]) {
      const { b, ids } = series({ kind: '9v', rint }, [['capacitor', { farads: 1e-7 }, 'a', 'b']]);
      const sim = simulate(b);
      sim.run(0.01);
      expect(sim.legVoltage(ids[0]!, 'a') - sim.legVoltage(ids[0]!, 'b')).toBeCloseTo(9, 9);
      expect(Math.abs(sim.legCurrent(ids[0]!, 'a'))).toBeLessThan(1e-9);
    }
  });

  it('lets the voltage of a small coil behind a big resistor die away', () => {
    const henries = 1e-5;
    const { b, ids } = series(ideal(), [
      ['resistor', { ohms: 10_000 }, 'a', 'b'],
      ['inductor', { henries }, 'a', 'b'],
    ]);
    const sim = simulate(b);
    sim.run(0.01);
    // L/R is a billionth of a second. What stays is 0.9 mA through the winding.
    const volts = sim.legVoltage(ids[1]!, 'a') - sim.legVoltage(ids[1]!, 'b');
    expect(volts).toBeCloseTo(0.9e-3 * inductorDcr(henries), 7);
  });

  it('fills an electrolytic no quicker than its own resistance allows', () => {
    // 100 µF and 0.7 Ω: 12.9 A at first, and 70 µs later 1/e of that.
    const { b, ids } = series(ideal(), [['electrolytic', { farads: 1e-4, volts: 16 }, '+', '-']]);
    const sim = simulate(b);
    sim.step();
    expect(sim.legCurrent(ids[0]!, '+')).toBeCloseTo(9 / 0.7, 1);
    sim.run(70e-6 - sim.t);
    expect(sim.legCurrent(ids[0]!, '+')).toBeCloseTo((9 / 0.7) * Math.exp(-sim.t / 70e-6), 1);
  });

  /** Let a second go by, in no more than a few hundred steps. (Stuck, it would take for ever.) */
  const second = (sim: Simulator) => {
    const end = sim.t + 1;
    for (let i = 0; i < 400 && sim.t < end; i++) sim.step();
    expect(sim.t).toBeGreaterThanOrEqual(end);
  };

  describe('with something that is not connected yet', () => {
    const easy = (b: CircuitBuilder) => {
      const sim = simulate(b);
      second(sim);
      expect(sim.stats.struggles).toBe(0);
      return sim;
    };

    it('settles a MOSFET without a drain', () => {
      const b = new CircuitBuilder();
      const bat = b.part('battery', 0, 0, { kind: 'coin' });
      const r = b.part('resistor', 20, 0, { ohms: 1280 });
      const q = b.part('nmos', 40, 0, { model: '2N7000' });
      b.connect(bat, '+', q, 'G').connect(q, 'S', r, 'a').connect(r, 'b', bat, '-');
      // No current, so its source stays at 0 V.
      expect(easy(b).legVoltage(q, 'S')).toBeCloseTo(0, 6);
    });

    it('settles an electrolytic that hangs by one leg', () => {
      const b = new CircuitBuilder();
      const bat = b.part('battery', 0, 0, { kind: '9v' });
      const led = b.part('led', 20, 0, { color: 'green' });
      const pot = b.part('pot', 40, 0, { ohms: 1e6, turn: 0.777 });
      const c = b.part('electrolytic', 60, 0, { farads: 1e-4, volts: 16 });
      b.connect(bat, '+', led, 'a').connect(led, 'k', pot, 'a').connect(led, 'k', pot, 'b');
      b.connect(pot, 'w', c, '+');
      const sim = easy(b);
      expect(sim.legVoltage(c, '+') - sim.legVoltage(c, '-')).toBeCloseTo(0, 6);
    });

    it('settles the base of a transistor next to a heavy current', () => {
      const b = new CircuitBuilder();
      const bat = b.part('battery', 0, 0, { kind: 'aa4' });
      const q = b.part('npn', 20, 0, { model: '2N2222' });
      const d = b.part('diode', 40, 0, { model: '1N4001' });
      const r = b.part('resistor', 60, 0, { ohms: 220 });
      b.connect(bat, '+', q, 'E').connect(q, 'C', bat, '-');
      b.connect(bat, '+', d, 'a').connect(d, 'k', bat, '-').connect(bat, '+', r, 'a');
      easy(b);
    });
  });

  it('moves on when the solver cannot find an answer', () => {
    const { b, ids } = series(ideal(), [
      ['resistor', { ohms: 1000 }, 'a', 'b'],
      ['led', { color: 'red' }, 'a', 'k'],
    ]);
    const sim = simulate(b);
    sim.run(0.01);
    const amps = sim.legCurrent(ids[1]!, 'a');
    // An LED that is never happy with any answer.
    const led = sim.device(ids[1]!)!;
    const stamp = led.stamp.bind(led);
    led.stamp = (s) => {
      stamp(s);
      s.limited = true;
    };
    second(sim);
    expect(sim.stats.struggles).toBeGreaterThan(0);
    expect(sim.solverDiagnostics.map((d) => d.code)).toEqual(['solver-struggling']);
    expect(sim.legCurrent(ids[1]!, 'a')).toBeCloseTo(amps, 6);
    // Once there is an answer again, it finds it.
    led.stamp = stamp;
    const { struggles } = sim.stats;
    sim.run(0.1);
    expect(sim.stats.struggles).toBe(struggles);
  });

  it('gives a cold bulb an inrush of current', () => {
    const { b, ids } = series(ideal('aa4'), [['bulb', { kind: '6v' }, 'a', 'b']]);
    const sim = simulate(b);
    sim.run(1e-4);
    const inrush = sim.legCurrent(ids[0]!, 'a');
    sim.run(1);
    const steady = sim.legCurrent(ids[0]!, 'a');
    expect(steady).toBeCloseTo(0.15, 2);
    expect(inrush).toBeGreaterThan(5 * steady);
    expect(sim.readouts(ids[0]!).kelvin).toBeCloseTo(2700, -2);
  });

  it('burns out a bulb on far too many volts', () => {
    const { b, ids } = series(ideal(), [['bulb', { kind: '2.5v' }, 'a', 'b']]);
    const sim = simulate(b);
    sim.run(0.5);
    const events = sim.takeEvents();
    expect(events.some((e) => e.kind === 'damage' && e.part === ids[0])).toBe(true);
    expect(Math.abs(sim.legCurrent(ids[0]!, 'a'))).toBeLessThan(1e-6);
  });

  it('blows a fuse on an overload but not at its rating', () => {
    const blown = series({ kind: '9v' }, [
      ['fuse', { amps: 0.5 }, 'a', 'b'],
      ['resistor', { ohms: 2 }, 'a', 'b'],
    ]);
    const sim = simulate(blown.b);
    sim.run(0.2);
    const damage = sim.takeEvents().find((e) => e.kind === 'damage');
    expect(damage?.kind === 'damage' && damage.props).toEqual({ blown: true });
    expect(Math.abs(sim.legCurrent(blown.ids[0]!, 'a'))).toBeLessThan(1e-6);

    const fine = series({ kind: '9v' }, [
      ['fuse', { amps: 0.5 }, 'a', 'b'],
      // 380 mA makes 3.2 W here: more than the drawer's biggest resistor likes, but not for 3 s.
      ['resistor', { ohms: 22, watts: 2 }, 'a', 'b'],
    ]);
    const ok = simulate(fine.b);
    ok.run(3);
    expect(ok.takeEvents()).toEqual([]);
  });

  it.each(['5v', '9v', '12v'])('pulls in a %s relay straight across a battery', (volts) => {
    // Coils of 0.1 to 0.5 H: during the first tiny steps their share of the matrix is some
    // 10¹⁸ times the leak across the open contacts, which must not count as "no answer".
    const v = parseFloat(volts);
    const b = new CircuitBuilder();
    const cells = Array.from({ length: Math.ceil(v / 6) }, (_, i) =>
      b.part('battery', i * 10, 0, ideal('aa4')),
    );
    cells.slice(1).forEach((c, i) => b.connect(cells[i]!, '+', c, '-'));
    const k = b.part('relay', 60, 0, { volts });
    b.connect(cells.at(-1)!, '+', k, 'c1').connect(k, 'c2', cells[0]!, '-');
    const sim = simulate(b);
    sim.run(0.05);
    expect(sim.stats.struggles).toBe(0);
    expect(sim.stats.steps).toBeLessThan(500);
    expect(sim.readouts(k).energized).toBe(1);
  });

  it('pulls in a relay and clicks', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, { kind: 'aa4' });
    const k = b.part('relay', 20, 0, { volts: '5v' });
    const r = b.part('resistor', 40, 0, { ohms: 100 });
    b.connect(bat, '+', k, 'c1').connect(k, 'c2', bat, '-');
    b.connect(bat, '+', k, 'com').connect(k, 'no', r, 'a').connect(r, 'b', bat, '-');
    const sim = simulate(b);
    sim.run(2e-3);
    expect(sim.readouts(k).energized).toBe(0);
    sim.run(0.05);
    expect(sim.readouts(k).energized).toBe(1);
    expect(sim.takeEvents().some((e) => e.kind === 'sound' && e.name === 'relay')).toBe(true);
    expect(sim.legCurrent(r, 'a')).toBeGreaterThan(0.05);
  });

  it('runs a battery down as it is used', () => {
    const { b, bat } = series({ kind: 'coin' }, [['resistor', { ohms: 100 }, 'a', 'b']]);
    const sim = simulate(b);
    sim.run(2);
    const soc = sim.readouts(bat).soc!;
    expect(soc).toBeLessThan(1);
    expect(soc).toBeCloseTo(1 - (0.0261 * 2) / (220 * 3.6), 5);
  });

  it('keeps a MOSFET on after its gate is left floating', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, ideal());
    const sw = b.part('switch', 10, 20, { on: true });
    const r = b.part('resistor', 10, 0, { ohms: 100 });
    const q = b.part('nmos', 30, 0);
    b.connect(bat, '+', r, 'a').connect(r, 'b', q, 'D').connect(q, 'S', bat, '-');
    b.connect(bat, '+', sw, 'a').connect(sw, 'b', q, 'G');
    const sim = simulate(b);
    sim.run(0.01);
    expect(sim.legCurrent(q, 'D')).toBeGreaterThan(0.08);
    sim.setProps(sw, { on: false, span: 2 });
    sim.run(0.5);
    expect(sim.legCurrent(q, 'D')).toBeGreaterThan(0.08);
  });

  it('kicks back when an inductor current is cut, unless a diode catches it', () => {
    const peak = (diode: boolean) => {
      const b = new CircuitBuilder();
      const bat = b.part('battery', 0, 0, ideal());
      const sw = b.part('switch', 10, 0, { on: true });
      const l = b.part('inductor', 20, 0, { henries: 0.1 });
      const r = b.part('resistor', 30, 0, { ohms: 100 });
      b.connect(bat, '+', sw, 'a').connect(sw, 'b', l, 'a').connect(l, 'b', r, 'a').connect(r, 'b', bat, '-');
      if (diode) {
        const d = b.part('diode', 20, 10, { model: '1N4001' });
        b.connect(d, 'k', l, 'a').connect(d, 'a', l, 'b');
      }
      const sim = simulate(b);
      sim.run(0.02);
      sim.setProps(sw, { on: false, span: 2 });
      let worst = 0;
      const end = sim.t + 2e-3;
      while (sim.t < end) {
        sim.step();
        worst = Math.max(worst, Math.abs(sim.legVoltage(l, 'a') - sim.legVoltage(l, 'b')));
      }
      return worst;
    };
    expect(peak(false)).toBeGreaterThan(100);
    expect(peak(true)).toBeLessThan(1.5);
  });

  it('starts from zero and settles an LED circuit with a real battery', () => {
    const { b, ids } = series({ kind: '9v' }, [
      ['resistor', { ohms: 330 }, 'a', 'b'],
      ['led', { color: 'red' }, 'a', 'k'],
    ]);
    const sim = simulate(b);
    sim.run(0.01);
    const i = sim.legCurrent(ids[1]!, 'a');
    expect(i).toBeGreaterThan(0.019);
    expect(i).toBeLessThan(0.022);
    const f = sim.frame();
    expect(f.i[sim.netlist.parts[2]!.legBase]).toBeCloseTo(i, 4);
    expect(f.p[2]).toBeCloseTo(i * 1.9, 2);
  });

  it('reports how low and how high every voltage got since the last frame', () => {
    const { b, ids } = series(ideal(), [
      ['resistor', { ohms: 1000 }, 'a', 'b'],
      ['capacitor', { farads: 1e-6 }, 'a', 'b'],
    ]);
    const sim = simulate(b);
    const net = sim.netlist.parts.find((q) => q.id === ids[1])!.legs[0]!.net;
    // From empty, for about one time constant (1 ms): from 0 V to 63 % of 9 V.
    const charged = () => 9 * (1 - Math.exp(-sim.t / 1e-3));
    sim.run(1e-3);
    const first = sim.frame();
    expect(first.vLow[net]).toBeLessThan(0.05);
    expect(first.vHigh[net]).toBeCloseTo(charged(), 1);
    // The next millisecond starts where that one stopped.
    sim.run(1e-3);
    const next = sim.frame();
    expect(next.vLow[net]).toBeGreaterThan(first.vHigh[net]!);
    expect(next.vHigh[net]).toBeCloseTo(charged(), 1);
    // Nothing happened since: just what it is now.
    const still = sim.frame();
    expect(still.vLow[net]).toBe(still.v[net]);
    expect(still.vHigh[net]).toBe(still.v[net]);
  });

  // Its last voltage may lie so far up the new curve that no current would be big enough.
  it.each([
    ['zener', 'volts', [2.7, 3.3, 5.1, 9.1, 12, 15], 'k', 'a', 470],
    ['led', 'color', ['red', 'yellow', 'green', 'blue', 'white'], 'a', 'k', 330],
    ['diode', 'model', ['1N4148', '1N4001', '1N5819'], 'a', 'k', 10],
  ] as [string, string, (string | number)[], string, string, number][])(
    'swaps the %s for any other while current flows',
    (type, prop, kinds, from, to, ohms) => {
      for (const was of kinds) {
        for (const is of kinds) {
          const chain = (kind: string | number) =>
            series({ kind: 'custom', volts: 20, rint: 0 }, [
              ['resistor', { ohms, watts: 2 }, 'a', 'b'],
              [type, { [prop]: kind }, from, to],
            ]);
          const { b, ids } = chain(was);
          const sim = simulate(b);
          sim.run(0.01);
          expect(sim.setProps(ids[1]!, { [prop]: is })).toBe(true);
          sim.run(0.01);
          const fresh = chain(is);
          const right = simulate(fresh.b);
          right.run(0.01);
          expect(sim.solverDiagnostics, `${was} → ${is}`).toEqual([]);
          expect(sim.legVoltage(ids[1]!, from), `${was} → ${is}`).toBeCloseTo(
            right.legVoltage(fresh.ids[1]!, from),
            3,
          );
        }
      }
    },
  );
});
