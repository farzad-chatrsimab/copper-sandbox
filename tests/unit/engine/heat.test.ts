import { describe, expect, it } from 'vitest';
import type { Simulator } from '../../../src/engine/sim/simulator';
import { ideal, series, simulate } from './helpers';

const R = (ohms: number, watts = 0.25): [string, Record<string, number>, string, string] => [
  'resistor',
  { ohms, watts },
  'a',
  'b',
];
const LED = (color = 'red'): [string, Record<string, string>, string, string] => ['led', { color }, 'a', 'k'];

/** Run until something breaks; what and when (or null if nothing does in time). */
function firstDamage(sim: Simulator, seconds: number) {
  while (sim.t < seconds) {
    sim.step();
    for (const e of sim.takeEvents()) if (e.kind === 'damage') return e;
  }
  return null;
}

describe('heat', () => {
  it('settles a quarter-watt resistor at 110 °C when it makes a quarter watt', () => {
    // 9 V across 324 Ω: 81 / 324 = 0.25 W. Rated for 85 °C above the room: 25 + 85 = 110 °C.
    const { b, ids } = series(ideal(), [R(324)]);
    const sim = simulate(b);
    sim.run(6);
    // One time constant in: 25 + 85·(1 − 1/e) = 78.7 °C.
    expect(sim.readouts(ids[0]!).celsius).toBeCloseTo(78.7, 0);
    sim.run(60);
    expect(sim.readouts(ids[0]!).celsius).toBeCloseTo(110, 0);
    expect(sim.readouts(ids[0]!).smoke).toBeUndefined();
  });

  it('burns up a small resistor after the time worked out by hand', () => {
    // 47 Ω on a real 9 V battery: 185 mA, 1.6 W, heading for 25 + 340·1.605 = 571 °C.
    // It gives out at 350 °C: 6·ln(546 / 221) = 5.4 s.
    const { b, ids } = series({ kind: '9v' }, [R(47)]);
    const e = firstDamage(simulate(b), 20);
    expect(e?.part).toBe(ids[0]);
    expect(e?.code).toBe('resistor-burnt');
    expect(e!.time).toBeGreaterThan(5.3);
    expect(e!.time).toBeLessThan(5.6);
    expect(e!.facts.watts).toBeCloseTo(1.6, 1);
  });

  it('lets a mild overload smoke without breaking it', () => {
    // 100 Ω: 88.5 mA, 0.78 W, heading for 291 °C: over the 250 °C where it smokes, under 350.
    const { b, ids } = series({ kind: '9v' }, [R(100)]);
    const sim = simulate(b);
    expect(firstDamage(sim, 60)).toBeNull();
    const { celsius, smoke } = sim.readouts(ids[0]!);
    expect(celsius).toBeGreaterThan(280);
    expect(celsius).toBeLessThan(295);
    expect(smoke).toBeCloseTo((celsius! - 250) / 100, 2);
  });

  it("passes the makers' overload test: 2.5 times the voltage for 5 seconds", () => {
    // 6.25 × 0.25 W = 1.5625 W, so 81 / 1.5625 = 51.84 Ω on an ideal 9 V.
    const { b, ids } = series(ideal(), [R(51.84)]);
    const sim = simulate(b);
    expect(firstDamage(sim, 5)).toBeNull();
    // 25 + 340·1.5625·(1 − e^(−5/6)) = 325 °C.
    expect(sim.readouts(ids[0]!).celsius).toBeCloseTo(325, -1);
  });

  it('gives bigger resistors more time and more room', () => {
    // The same 1.6 W in a 2 W part: 25 + 42.5·1.6 = 93 °C.
    const { b, ids } = series({ kind: '9v' }, [R(47, 2)]);
    const sim = simulate(b);
    expect(firstDamage(sim, 120)).toBeNull();
    expect(sim.readouts(ids[0]!).celsius).toBeCloseTo(93, -1);
  });

  it('burns out an LED with no resistor at once, and spares one that has one', () => {
    // On 9 V about 1.2 A: gone in a few hundredths of a second.
    const bare = firstDamage(simulate(series({ kind: '9v' }, [LED()]).b), 5);
    expect(bare?.code).toBe('led-burnt');
    expect(bare!.time).toBeLessThan(0.06);
    // On two AA cells 0.24 A at 2.9 V, 0.72 W: ln(250 / 145) = 0.55 s.
    const weak = firstDamage(simulate(series({ kind: 'aa2' }, [LED()]).b), 5);
    expect(weak!.time).toBeCloseTo(0.55, 1);
    // With 470 Ω: 15 mA at 1.9 V is 28 mW, ten degrees above the room.
    const { b, ids } = series({ kind: '9v' }, [LED(), R(470)]);
    const sim = simulate(b);
    expect(firstDamage(sim, 30)).toBeNull();
    expect(sim.readouts(ids[0]!).celsius).toBeCloseTo(35, 0);
  });

  it('breaks things at the same moment however time is chopped up', () => {
    const { b } = series({ kind: '9v' }, [LED(), R(47)]);
    const whole = simulate(b);
    whole.run(5);
    const chopped = simulate(b);
    for (let i = 0; i < 5000; i++) chopped.run(1e-3);
    const times = (s: Simulator) => s.takeEvents().flatMap((e) => (e.kind === 'damage' ? [e.time] : []));
    const at = times(whole);
    expect(at).toHaveLength(1);
    expect(times(chopped)).toEqual(at);
  });

  it('cools down again when the current stops', () => {
    const { b, ids } = series({ kind: '9v' }, [['switch', { on: true }, 'a', 'b'], R(100)]);
    const sim = simulate(b);
    sim.run(30);
    const hot = sim.readouts(ids[1]!).celsius!;
    sim.setProps(ids[0]!, { on: false, span: 2 });
    // One time constant: 1/e of the way left to go.
    sim.run(6);
    expect(sim.readouts(ids[1]!).celsius! - 25).toBeCloseTo((hot - 25) / Math.E, 0);
  });

  it('overheats a potentiometer turned nearly all the way', () => {
    // 1 kΩ at 5 %: 50 Ω of track has to shed what the whole track could just about manage.
    const pot = (turn: number) => series({ kind: '9v' }, [['pot', { ohms: 1000, turn }, 'a', 'w'], LED()]).b;
    expect(firstDamage(simulate(pot(0.05)), 20)?.code).toBe('pot-burnt');
    expect(firstDamage(simulate(pot(0.5)), 20)).toBeNull();
  });

  it('stalls a motor until its windings char, but lets it spin freely for ever', () => {
    const motor = (load: number) => series({ kind: '9v' }, [['motor', { load }, 'a', 'b']]).b;
    expect(firstDamage(simulate(motor(1)), 60)?.code).toBe('motor-burnt');
    expect(firstDamage(simulate(motor(0)), 60)).toBeNull();
  });
});
