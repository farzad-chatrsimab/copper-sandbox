import { describe, expect, it } from 'vitest';
import { CircuitBuilder } from '../../../src/engine/builder';
import { compileNetlist } from '../../../src/engine/netlist';
import { damageOf, damageProps, type Damage } from '../../../src/engine/parts/damage';
import { PART_DEFS } from '../../../src/engine/parts/defs';
import { RELAYS } from '../../../src/engine/parts/models';
import { Simulator } from '../../../src/engine/sim/simulator';
import type { Props } from '../../../src/engine/types';
import { ideal, series, simulate } from './helpers';

const damages = (sim: Simulator) => sim.takeEvents().flatMap((e) => (e.kind === 'damage' ? [e] : []));

/** A transistor switching a relay's coil, with a button on its base or gate. */
function coilDriver(type: 'npn' | 'nmos', model: string, diode: boolean) {
  const b = new CircuitBuilder();
  const [out, drive, common] = type === 'npn' ? ['C', 'B', 'E'] : ['D', 'G', 'S'];
  const bat = b.part('battery', 0, 0, { kind: 'aa4' });
  const k = b.part('relay', 10, 0, { volts: '5v' });
  const q = b.part(type, 30, 0, { model });
  const btn = b.part('button', 40, 0);
  const r = b.part('resistor', 50, 0, { ohms: 1000 });
  const off = b.part('resistor', 60, 0, { ohms: 10_000 });
  b.connect(bat, '+', k, 'c1').connect(k, 'c2', q, out!).connect(q, common!, bat, '-');
  b.connect(bat, '+', btn, 'a1').connect(btn, 'b1', r, 'a').connect(r, 'b', q, drive!);
  b.connect(q, drive!, off, 'a').connect(off, 'b', bat, '-');
  if (diode) {
    const d = b.part('diode', 70, 0, { model: '1N4001' });
    b.connect(d, 'k', k, 'c1').connect(d, 'a', k, 'c2');
  }
  const sim = simulate(b);
  /** Press and let go; returns what broke. */
  const click = () => {
    sim.input(btn, 1);
    sim.run(0.1);
    sim.input(btn, 0);
    sim.run(0.1);
    return damages(sim);
  };
  return { sim, q, click };
}

describe('damage', () => {
  it('is written down in the props of a part', () => {
    expect(damageOf('fuse', damageProps('fuse', 'burnt'))).toBe('burnt');
    expect(damageOf('fuse', damageProps('fuse', ''))).toBe('');
    expect(damageOf('led', damageProps('led', 'burnt'))).toBe('burnt');
    expect(damageOf('led', { dead: 'nonsense' })).toBe('');
    expect(damageOf('resistor', {})).toBe('');
  });

  it('leaves every kind of wreck solvable', () => {
    for (const def of Object.values(PART_DEFS)) {
      const spec = def.props.find((p) => p.key === 'dead');
      for (const c of spec?.choices ?? []) {
        const b = new CircuitBuilder();
        const bat = b.part('battery', 0, 0, { kind: '9v' });
        const part = b.part(def.type, 20, 0, { dead: c.value });
        const legs = compileNetlist(b.circuit).parts[1]!.legs;
        legs.forEach((l, i) => {
          const r = b.part('resistor', 40 + i * 10, 0, { ohms: 1000 });
          b.connect(part, l.name, r, 'a').connect(r, 'b', bat, i % 2 ? '-' : '+');
        });
        const sim = simulate(b);
        sim.run(0.05);
        expect(sim.stats.struggles, `${def.type} ${c.value}`).toBe(0);
        expect(sim.solverDiagnostics, `${def.type} ${c.value}`).toEqual([]);
        expect([...sim.x].every(Number.isFinite), `${def.type} ${c.value}`).toBe(true);
      }
    }
  });

  it.each<[string, Props, string, string]>([
    ['resistor', { ohms: 10 }, 'a', 'b'],
    ['led', {}, 'a', 'k'],
    ['bulb', {}, 'a', 'b'],
    ['inductor', {}, 'a', 'b'],
    ['motor', {}, 'a', 'b'],
    ['relay', {}, 'c1', 'c2'],
    ['speaker', {}, 'a', 'b'],
    ['buzzer', {}, '+', '-'],
    ['ldr', { lux: 1e4 }, 'a', 'b'],
  ])('a burnt %s lets nothing through', (type, props, a, z) => {
    const { b, ids } = series(ideal(), [[type, { ...props, dead: 'burnt' }, a, z]]);
    const sim = simulate(b);
    sim.run(0.05);
    expect(Math.abs(sim.legCurrent(ids[0]!, a))).toBeLessThan(1e-7);
  });

  it('a melted diode lets current through both ways', () => {
    for (const [a, z] of [
      ['a', 'k'],
      ['k', 'a'],
    ] as const) {
      const { b, ids } = series(ideal(), [
        ['diode', { dead: 'short' }, a, z],
        ['resistor', { ohms: 100, watts: 2 }, 'a', 'b'],
      ]);
      const sim = simulate(b);
      sim.run(0.01);
      // 9 V over 100 Ω and the half ohm that is left of the diode.
      expect(sim.legCurrent(ids[1]!, 'a')).toBeCloseTo(9 / 100.5, 4);
    }
  });

  it('a melted diode goes on smoking, but no hotter than what killed it', () => {
    const { b, ids } = series({ kind: '9v' }, [['diode', {}, 'a', 'k']]);
    const sim = simulate(b);
    sim.run(20);
    expect(damages(sim)).toHaveLength(1);
    const { celsius, smoke } = sim.readouts(ids[0]!);
    expect(celsius).toBeLessThanOrEqual(225.1);
    expect(smoke).toBeCloseTo(1, 1);
  });

  it('works again once it is replaced', () => {
    const { b, ids } = series({ kind: '9v' }, [
      ['led', {}, 'a', 'k'],
      ['resistor', { ohms: 47, watts: 2 }, 'a', 'b'],
    ]);
    const [led, r] = ids as [string, string];
    const sim = simulate(b);
    sim.run(5);
    expect(damages(sim).map((e) => e.part)).toEqual([led]);
    expect(sim.device(led)!.damage).toBe('burnt');
    sim.setProps(r, { ohms: 390, watts: 2 });
    sim.setProps(led, { color: 'red', dead: '' });
    expect(sim.readouts(led).celsius).toBe(25);
    sim.run(5);
    expect(damages(sim)).toEqual([]);
    expect(sim.legCurrent(led, 'a')).toBeCloseTo(0.018, 3);
  });

  it('un-breaks when time is wound back, and breaks again the same way', () => {
    const { b, ids } = series({ kind: 'aa2' }, [['led', {}, 'a', 'k']]);
    const sim = simulate(b);
    sim.run(0.3);
    const before = sim.snapshot();
    sim.run(1);
    const [first] = damages(sim);
    const after = sim.snapshot();
    sim.restore(before);
    expect(sim.device(ids[0]!)!.damage).toBe('');
    sim.run(1);
    expect(damages(sim)[0]!.time).toBe(first!.time);
    sim.restore(before);
    sim.restore(after);
    expect(sim.device(ids[0]!)!.damage).toBe('burnt');
  });

  it('stays broken across a rebuild, unless the new circuit has a new part', () => {
    const { b, ids } = series({ kind: 'aa2' }, [['led', {}, 'a', 'k']]);
    const sim = simulate(b);
    sim.run(1);
    expect(damages(sim)).toHaveLength(1);
    const carry = sim.carry();
    b.get(ids[0]!).props.dead = 'burnt';
    const same = new Simulator(compileNetlist(b.circuit), { carry });
    expect(same.device(ids[0]!)!.damage).toBe('burnt');
    b.get(ids[0]!).props.dead = '';
    const fresh = new Simulator(compileNetlist(b.circuit), { carry });
    expect(fresh.device(ids[0]!)!.damage).toBe('');
    expect(fresh.readouts(ids[0]!).celsius).toBe(25);
  });

  describe('electrolytics', () => {
    it('let nothing through within their rating, and hold barely a volt backwards', () => {
      // 6 V through 10 kΩ, on one made for 6.3 V.
      const run = (a: string, z: string) => {
        const { b, ids } = series(ideal('aa4'), [
          ['electrolytic', { volts: 6.3, farads: 1e-6 }, a, z],
          ['resistor', { ohms: 10_000 }, 'a', 'b'],
        ]);
        const sim = simulate(b);
        sim.run(1);
        return {
          amps: sim.legCurrent(ids[0]!, a),
          volts: sim.legVoltage(ids[0]!, a) - sim.legVoltage(ids[0]!, z),
        };
      };
      const right = run('+', '-');
      expect(right.volts).toBeCloseTo(6, 6);
      expect(Math.abs(right.amps)).toBeLessThan(1e-9);
      // Backwards the oxide gives way at about a volt, and the resistor gets the other five.
      const wrong = run('-', '+');
      expect(wrong.volts).toBeGreaterThan(1);
      expect(wrong.volts).toBeLessThan(1.5);
      expect(wrong.amps).toBeCloseTo((6 - wrong.volts) / 10_000, 9);
    });

    it('pop when they are in backwards', () => {
      const { b, ids } = series({ kind: '9v' }, [['electrolytic', {}, '-', '+']]);
      const sim = simulate(b);
      sim.run(10);
      const [e] = damages(sim);
      expect(e).toMatchObject({ part: ids[0], damage: 'popped', code: 'cap-backwards-popped' });
      expect(e!.time).toBeGreaterThan(1);
      expect(e!.time).toBeLessThan(5);
      expect(Math.abs(sim.legCurrent(ids[0]!, '+'))).toBeLessThan(1e-7);
    });

    it('pop on far too many volts, and take the right voltage for ever', () => {
      const run = (volts: number) => {
        const sim = simulate(series({ kind: '9v' }, [['electrolytic', { volts }, '+', '-']]).b);
        sim.run(30);
        return damages(sim).map((e) => e.code);
      };
      expect(run(6.3)).toEqual(['cap-over-popped']);
      expect(run(16)).toEqual([]);
    });
  });

  it('a spark goes through a ceramic capacitor at three times its rating', () => {
    const run = (volts: number) => {
      const { b, ids } = series(ideal(), [
        ['resistor', { ohms: 1000 }, 'a', 'b'],
        ['capacitor', { volts }, 'a', 'b'],
      ]);
      const sim = simulate(b);
      sim.run(0.01);
      return { codes: damages(sim).map((e) => e.code), amps: sim.legCurrent(ids[1]!, 'a') };
    };
    expect(run(5).codes).toEqual([]);
    const { codes, amps } = run(2);
    expect(codes).toEqual(['cap-punctured']);
    // Shorted: all 9 V are across the resistor.
    expect(amps).toBeCloseTo(0.009, 4);
  });

  describe('transistors', () => {
    it('are worn out by the spikes of a coil, unless a diode catches them', () => {
      const bare = coilDriver('npn', '2N3904', false);
      let clicks = 0;
      let broke: ReturnType<typeof damages> = [];
      while (!broke.length && clicks < 30) {
        broke = bare.click();
        clicks++;
      }
      expect(broke[0]).toMatchObject({ part: bare.q, damage: 'short', code: 'transistor-spiked' });
      // The coil holds ½·0.1 H·(85 mA)² = 0.36 mJ each time, and 2 mJ is the end.
      expect(clicks).toBe(6);

      const safe = coilDriver('npn', '2N3904', true);
      for (let i = 0; i < 20; i++) expect(safe.click()).toEqual([]);
    });

    it('built for it take the spikes', () => {
      const big = coilDriver('nmos', 'IRLZ44N', false);
      for (let i = 0; i < 20; i++) expect(big.click()).toEqual([]);
      // What the coil held, a little more from the battery, a little less in the winding: with
      // the current falling from I to 0 against 60.5 V, L·di/dt = 6 V − 60.5 V − R·i.
      const { ohms, henries } = RELAYS['5v']!;
      const [amps, volts] = [6 / (ohms + 0.6), 60.5];
      const k = (volts - 6) / ohms;
      const charge = (henries / ohms) * (amps - k * Math.log(1 + amps / k));
      const spike = big.sim.strains().find((s) => s.strain.code === 'spikes')!.strain.facts;
      expect(spike.volts).toBeCloseTo(volts, 0);
      expect(spike.joules! / (volts * charge)).toBeCloseTo(1, 1);
    });

    it('get a hole in their gate from half as much again as their rating', () => {
      const gate = (cells: number) => {
        const b = new CircuitBuilder();
        const bats = Array.from({ length: cells }, (_, i) => b.part('battery', i * 10, 0, ideal('9v')));
        bats.slice(1).forEach((c, i) => b.connect(bats[i]!, '+', c, '-'));
        const q = b.part('nmos', 60, 0, { model: 'IRLZ44N' });
        const r = b.part('resistor', 80, 0, { ohms: 1000 });
        b.connect(bats.at(-1)!, '+', r, 'a').connect(r, 'b', q, 'G').connect(q, 'S', bats[0]!, '-');
        const sim = simulate(b);
        sim.run(0.01);
        return damages(sim).map((e) => e.damage);
      };
      // Rated for 16 V: 18 V is asking for it, 27 V is over 24 V and that's that.
      expect(gate(2)).toEqual([]);
      expect(gate(3)).toEqual(['gate' satisfies Damage]);
    });
  });
});
