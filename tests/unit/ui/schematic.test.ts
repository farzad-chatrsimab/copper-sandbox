import { describe, expect, it } from 'vitest';
import { firstCircuit } from '../../../src/circuits/starters';
import {
  CircuitBuilder,
  compileNetlist,
  PART_DEFS,
  PART_TYPES,
  partLegs,
  resolveProps,
  Simulator,
  type Circuit,
} from '../../../src/engine';
import { liveFrame } from '../../../src/ui/bench/live';
import { sheetSegments } from '../../../src/ui/schematic/draw';
import { layoutSheet, sheetKey, type Placed, type Sheet } from '../../../src/ui/schematic/layout';
import { unitsOf } from '../../../src/ui/schematic/units';
import { faults } from './sheet-check';

/** Draws up a circuit and checks that the drawing says the same as the netlist. */
function draw(circuit: Circuit) {
  const nl = compileNetlist(circuit);
  const sheet = layoutSheet(nl);
  expect(faults(nl, sheet)).toEqual([]);
  return { nl, sheet, at: (id: string, sub = '') => find(sheet, id, sub) };
}
const find = (sheet: Sheet, id: string, sub = ''): Placed =>
  sheet.units.find((u) => u.unit.id === id && u.unit.sub === sub)!;
const level = (u: Placed, pin: number) => u.pins[pin]!.y;

const legsOf = (type: string) => partLegs(PART_DEFS[type]!, resolveProps(PART_DEFS[type]!, {}));
/** Everything with legs. */
const TYPES = PART_TYPES.filter((t) => legsOf(t).length > 0);

describe('drawing up a schematic', () => {
  it('draws the first circuit the way a book would', () => {
    const { nl, sheet } = draw(firstCircuit());
    const by = (type: string) => sheet.units.find((u) => nl.parts[u.unit.part]!.type === type)!;
    const [battery, resistor, led] = [by('battery'), by('resistor'), by('led')];
    // Battery on the left with + on top, the resistor above the LED in the next column.
    expect(battery.x).toBeLessThan(resistor.x);
    expect(battery.flip).toBe(false);
    expect(led.x).toBe(resistor.x);
    expect(resistor.y + resistor.h).toBeLessThan(led.y);
    expect(led.flip).toBe(false);
    expect(sheet.lines).toHaveLength(3);
    expect(sheet.crossings).toEqual([]);
  });

  it('puts a transistor between its collector and its emitter, with the base at its side', () => {
    const b = new CircuitBuilder('switch');
    const v = b.part('battery', 0, 0);
    const rb = b.part('resistor', 10, 0, { ohms: 10_000 });
    const q = b.part('npn', 20, 0);
    const rl = b.part('resistor', 30, 0);
    b.connect(v, '+', rb, 'a');
    b.connect(rb, 'b', q, 'B');
    b.connect(v, '+', rl, 'a');
    b.connect(rl, 'b', q, 'C');
    b.connect(q, 'E', v, '-');
    const { at } = draw(b.circuit);
    const [c, e, base] = [0, 1, 2].map((k) => level(at(q), k)) as [number, number, number];
    expect(c).toBeLessThan(base);
    expect(base).toBeLessThan(e);
    expect(at(rl).y + at(rl).h).toBeLessThanOrEqual(at(q).y);
  });

  it('turns a diode over when its cathode is the higher end', () => {
    const b = new CircuitBuilder('flyback');
    const v = b.part('battery', 0, 0);
    const k = b.part('relay', 10, 0);
    const d = b.part('diode', 20, 0);
    b.connect(v, '+', k, 'c1');
    b.connect(v, '-', k, 'c2');
    b.connect(d, 'k', k, 'c1');
    b.connect(d, 'a', k, 'c2');
    const { at } = draw(b.circuit);
    expect(at(d).flip).toBe(true);
    expect(level(at(d), 1)).toBeLessThan(level(at(d), 0));
  });

  it('draws the coil and the contacts of a relay as two symbols, and only the op-amp in use', () => {
    const b = new CircuitBuilder('units');
    const v = b.part('battery', 0, 0);
    const k = b.part('relay', 10, 0);
    const u = b.part('opamp', 20, 0);
    b.connect(v, '+', k, 'c1');
    b.connect(v, '-', k, 'c2');
    b.connect(v, '+', u, 'v+');
    b.connect(v, '-', u, 'v-');
    b.connect(v, '+', u, 'in2+');
    b.connect(u, 'in2-', u, 'out2');
    b.connect(u, 'out2', k, 'com');
    const { sheet, at } = draw(b.circuit);
    expect(sheet.units.filter((q) => q.unit.id === k).map((q) => q.unit.sub)).toEqual(['coil', 'contacts']);
    expect(sheet.units.filter((q) => q.unit.id === u).map((q) => q.unit.sub)).toEqual(['B']);
    // The one that is drawn has the power pins.
    expect(at(u, 'B').pins).toHaveLength(5);
  });

  it('leaves the ends of loose parts open, next to the circuit', () => {
    const b = new CircuitBuilder('loose');
    b.part('resistor', 0, 0);
    b.part('timer', 10, 0);
    const { sheet } = draw(b.circuit);
    expect(sheet.lines).toEqual([]);
    expect(sheet.units.flatMap((u) => u.pins.map((p) => p.net))).toEqual(Array(10).fill(-1));
  });

  it('copes with both ends of a part on one net', () => {
    const b = new CircuitBuilder('shorted');
    const v = b.part('battery', 0, 0);
    const r = b.part('resistor', 10, 0);
    b.connect(v, '+', r, 'a');
    b.connect(v, '+', r, 'b');
    b.connect(v, '-', b.part('resistor', 20, 0), 'a');
    draw(b.circuit);
  });

  it('gives the same drawing for the same circuit, wherever its parts are on the bench', () => {
    const make = (dx: number) => {
      const b = new CircuitBuilder('twice');
      const v = b.part('battery', dx, 0, {}, { id: 'v' });
      const r = b.part('resistor', 3 * dx + 10, 4, {}, { id: 'r' });
      const c = b.part('capacitor', 20, dx, {}, { id: 'c' });
      b.connect(v, '+', r, 'a');
      b.connect(r, 'b', c, 'a');
      b.connect(c, 'b', v, '-');
      return compileNetlist(b.circuit);
    };
    const [p, q] = [make(0), make(7)];
    expect(layoutSheet(q)).toEqual(layoutSheet(p));
    expect(sheetKey(p, () => 3)).toBe(sheetKey(p, () => 3));
    // A longer name needs more room, so that is another drawing.
    expect(sheetKey(p, () => 3)).not.toBe(sheetKey(p, () => 4));
  });

  it('has a pin for every leg of every part', () => {
    for (const type of TYPES) {
      const b = new CircuitBuilder(type);
      const id = b.part(type, 0, 0, {}, { id: 'it' });
      // Something of its own on each leg, so that all of them count as used.
      const legs = legsOf(type).map((l) => l.name);
      legs.forEach((leg, i) => b.connect(id, leg, b.part('resistor', 0, 20 + 4 * i), 'a'));
      const { nl, sheet } = draw(b.circuit);
      const seen = sheet.units
        .filter((u) => u.unit.id === 'it')
        .flatMap((u) => u.unit.pins.flatMap((p) => p.legs));
      // (The three lights of an RGB LED share a leg.)
      expect(
        [...new Set(seen)].sort((p, q) => p - q),
        type,
      ).toEqual(legs.map((_, i) => i));
      expect(unitsOf(nl).length).toBe(sheet.units.length);
    }
  });

  it('says the same as the netlist for circuits nobody would build', () => {
    // A few hundred random ones, always the same.
    let seed = 1;
    const next = (n: number): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return Math.floor((seed / 0x80000000) * n);
    };
    for (let k = 0; k < 300; k++) {
      const b = new CircuitBuilder('random');
      const legs: [string, string][] = [];
      const size = 1 + next(10);
      for (let i = 0; i < size; i++) {
        const type = TYPES[next(TYPES.length)]!;
        const id = b.part(type, i * 40, 0);
        for (const l of legsOf(type)) legs.push([id, l.name]);
      }
      const homes: [string, string][] = [];
      for (const leg of legs) {
        if (next(12) === 0) continue;
        const home = next(2 + size);
        if (homes[home]) b.connect(...homes[home]!, ...leg);
        else homes[home] = leg;
      }
      draw(b.circuit);
    }
  });

  it('puts the voltages where they cover nothing', () => {
    const { sheet } = draw(firstCircuit());
    for (const l of sheet.lines) {
      const [x, y] = l.tag;
      for (const u of sheet.units) {
        const apart = x >= u.x + u.unit.hw || x + 3.5 <= u.x - u.unit.hw || y <= u.y || y - 1 >= u.y + u.h;
        expect(apart).toBe(true);
      }
    }
  });
});

describe('current in a schematic', () => {
  it('goes round in a loop, and stops at the plates of a capacitor', () => {
    const b = new CircuitBuilder('loop');
    const v = b.part('battery', 0, 0);
    const r = b.part('resistor', 10, 0, { ohms: 1000 });
    const c = b.part('electrolytic', 20, 0, { farads: 1e-3 });
    b.connect(v, '+', r, 'a');
    b.connect(r, 'b', c, '+');
    b.connect(c, '-', v, '-');
    const { nl, sheet } = draw(b.circuit);
    const sim = new Simulator(nl);
    sim.run(0.01);
    const live = liveFrame(sim.frame(), nl);
    const segs = sheetSegments(sheet, live);
    const amps = live.frame.i[nl.parts[nl.partIndex.get(r)!]!.legBase]!;
    expect(amps).toBeGreaterThan(0.005);
    for (const s of segs) expect(Math.abs(s.amps)).toBeCloseTo(amps, 9);
    // Two short pieces for the capacitor, with a gap between them.
    const k = sheet.units.findIndex((u) => u.unit.id === c);
    const plates = segs.filter((s) => s.key.startsWith(`u${k}`));
    expect(plates).toHaveLength(2);
    expect(plates[0]!.pts[1]![1]).toBeLessThan(plates[1]!.pts[0]![1]);
  });

  it('divides where lines meet', () => {
    const b = new CircuitBuilder('parallel');
    const v = b.part('battery', 0, 0);
    const [p, q] = [b.part('resistor', 10, 0, { ohms: 100 }), b.part('resistor', 20, 0, { ohms: 300 })];
    for (const r of [p, q]) {
      b.connect(v, '+', r, 'a');
      b.connect(v, '-', r, 'b');
    }
    const { nl, sheet } = draw(b.circuit);
    const sim = new Simulator(nl);
    sim.run(0.001);
    const segs = sheetSegments(sheet, liveFrame(sim.frame(), nl));
    const through = (id: string) =>
      segs.find((s) => s.key === `u${sheet.units.findIndex((u) => u.unit.id === id)}`)!.amps;
    expect(through(p)).toBeCloseTo(3 * through(q), 6);
    // Three amounts of current are about: the whole, and what each branch takes.
    const seen = new Set(segs.map((s) => Math.abs(s.amps).toPrecision(4)));
    expect(seen).toEqual(
      new Set([through(p), through(q), through(p) + through(q)].map((a) => a.toPrecision(4))),
    );
  });
});
