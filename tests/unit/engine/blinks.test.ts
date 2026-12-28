import { describe, expect, it } from 'vitest';
import { Blinks } from '../../../src/engine/devices/wear';
import { CircuitBuilder } from '../../../src/engine/builder';
import type { Simulator } from '../../../src/engine/sim/simulator';
import { series, simulate } from './helpers';

/** On for a while and off for a while, again and again, seen in steps of `h`. */
function flash(b: Blinks, hz: number, seconds: number, h = 1e-3, on = 0.5): void {
  for (let t = 0; t < seconds; t += h) b.step((t * hz) % 1 < on ? 1 : 0, h);
}

/** A square wave from a generator, through 470 Ω and an LED. */
function flashing(hz: number): Simulator {
  const b = new CircuitBuilder();
  b.part('generator', 0, 0, { wave: 'square', hz, vpp: 9, offset: 4.5 }, { id: 'g' });
  b.part('resistor', 10, 0, { ohms: 470 }, { id: 'r' });
  b.part('led', 20, 0, {}, { id: 'd' });
  b.connect('g', '+', 'r', 'a');
  b.connect('r', 'b', 'd', 'a');
  b.connect('d', 'k', 'g', '-');
  return simulate(b);
}

describe('counting how often something goes on and off', () => {
  it.each([0.3, 1, 7.3, 60, 200])('at %d times a second', (hz) => {
    const b = new Blinks(0.6, 0.4);
    flash(b, hz, Math.max(1, 6 / hz));
    expect(b.hz / hz).toBeCloseTo(1, 1);
  });

  it('takes no notice of short breaks, but of the end', () => {
    const b = new Blinks(0.6, 0.4);
    flash(b, 10, 1);
    b.step(0, 0.1);
    expect(b.hz).toBeCloseTo(10, 0);
    b.step(0, 0.1);
    expect(b.hz).toBe(0);
  });

  it("isn't fooled by what stays on, or by what wobbles in between", () => {
    const b = new Blinks(0.6, 0.4);
    for (let k = 0; k < 1000; k++) b.step(1, 1e-3);
    expect(b.hz).toBe(0);
    for (let k = 0; k < 1000; k++) b.step(k % 2 ? 0.58 : 0.42, 1e-3);
    expect(b.hz).toBe(0);
  });

  it('begins to count again after a long rest', () => {
    const b = new Blinks(0.6, 0.4);
    b.step(1, 0.1);
    b.step(0, 30);
    b.step(1, 0.1);
    expect(b.hz).toBe(0);
    b.step(0, 1);
    b.step(1, 1);
    expect(b.hz).toBeCloseTo(0.5, 5);
  });

  it('remembers all of it', () => {
    const [a, b] = [new Blinks(0.6, 0.4), new Blinks(0.6, 0.4)];
    flash(a, 3, 1.4);
    b.load(a.save());
    expect(b.save()).toEqual(a.save());
    for (const x of [a, b]) flash(x, 5, 2);
    expect(b.hz).toBe(a.hz);
  });
});

describe('parts that count for themselves', () => {
  it.each([2, 50, 1000])('an LED that blinks %d times a second', (hz) => {
    const sim = flashing(hz);
    sim.run(6 / hz);
    expect(sim.readouts('d').blinks! / hz).toBeCloseTo(1, 1);
  });

  it('an LED that shines all the time', () => {
    const { b, ids } = series({ kind: '9v' }, [
      ['resistor', { ohms: 470 }, 'a', 'b'],
      ['led', {}, 'a', 'k'],
    ]);
    const sim = simulate(b);
    sim.run(2);
    expect(sim.readouts(ids[1]!).blinks).toBe(0);
  });

  it('a relay that switches itself off', () => {
    const b = new CircuitBuilder();
    b.part('battery', 0, 0, { kind: '9v' }, { id: 'b' });
    b.part('relay', 10, 0, { volts: 9 }, { id: 'k' });
    b.connect('b', '+', 'k', 'com');
    b.connect('k', 'nc', 'k', 'c1');
    b.connect('k', 'c2', 'b', '-');
    const sim = simulate(b);
    sim.run(0.5);
    const { blinks } = sim.readouts('k');
    let clicks = 0;
    for (let was = 0, end = sim.t + 1; sim.t < end;) {
      sim.step();
      const now = sim.readouts('k').energized!;
      if (now && !was) clicks++;
      was = now;
    }
    expect(clicks).toBeGreaterThan(20);
    expect(Math.abs(blinks! / clicks - 1)).toBeLessThan(0.1);
  });

  it('goes on counting after a step back in time', () => {
    const sim = flashing(20);
    sim.run(0.33);
    const snap = sim.snapshot();
    sim.run(0.4);
    const later = sim.readouts('d').blinks;
    sim.restore(snap);
    sim.run(0.4);
    expect(sim.readouts('d').blinks).toBe(later);
  });
});
