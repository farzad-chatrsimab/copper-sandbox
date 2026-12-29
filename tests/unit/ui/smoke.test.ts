import { describe, expect, it } from 'vitest';
import type { Pt } from '../../../src/engine';
import { heatSpec } from '../../../src/engine/parts/heat';
import { heartOf, liveFrame, overheat } from '../../../src/ui/bench/live';
import { Scene } from '../../../src/ui/bench/scene';
import { FLASH, pace, Smoke, smoking, type Source } from '../../../src/ui/bench/smoke';
import { ideal, series, simulate } from '../engine/helpers';

const at: Pt = [10, 10];
const source = (amount: number, id = 'p1'): Source => ({ id, at, width: 1, amount });

/** Let time go by the way the screen does, sixty times a second. */
function burn(smoke: Smoke, sources: Source[], seconds: number) {
  for (let i = 0; i < Math.round(seconds * 60); i++) smoke.advance(sources, 1 / 60);
}

describe('a part that gets too hot', () => {
  it('glows from the hottest it is made for, all the way to where it breaks', () => {
    const { b, ids } = series(ideal(), [['resistor', { ohms: 10 }, 'a', 'b']]);
    const r = b.circuit.parts.find((p) => p.id === ids[0])!;
    const spec = heatSpec('resistor', r.props)!;
    expect(overheat(r, undefined)).toBe(0);
    expect(overheat(r, 25)).toBe(0);
    expect(overheat(r, spec.max)).toBe(0);
    expect(overheat(r, (spec.max + spec.fail) / 2)).toBeCloseTo(0.5, 9);
    expect(overheat(r, spec.fail)).toBe(1);
    expect(overheat(r, 2000)).toBe(1);
  });

  it('smokes in the middle of its body, and only once it is hot enough', () => {
    // 9 V across 10 Ω is 8.1 W: on its way from 25 °C to 25 + 8.1 × 340 = 2779 °C with a time
    // constant of 6 s, a ¼ W resistor passes 250 °C after 6 × ln(2754 / 2529) = 0.51 s.
    const { b, ids } = series(ideal(), [['resistor', { ohms: 10, span: 4 }, 'a', 'b']]);
    const sim = simulate(b);
    const scene = new Scene(b.circuit);
    const now = () => smoking(scene, liveFrame(sim.frame(), sim.netlist));
    sim.run(0.48);
    expect(now()).toEqual([]);
    sim.run(0.12);
    const [s, ...others] = now();
    expect(others).toEqual([]);
    expect(s!.id).toBe(ids[0]);
    // 2779 − 2754 × e^(−0.6 / 6) = 287 °C: 37 of the 100 degrees between smoking and breaking.
    expect(s!.amount).toBeCloseTo(0.37, 1);
    const r = b.circuit.parts.find((p) => p.id === ids[0])!;
    expect(s!.at).toEqual(heartOf(r));
    expect(s!.at[0]).toBe(r.x + 2);
  });
});

describe('smoke', () => {
  it('rises from the part, thickens with its heat and is gone soon after it cools', () => {
    const faint = new Smoke();
    const thick = new Smoke();
    burn(faint, [source(0.1)], 1);
    burn(thick, [source(1)], 1);
    expect(faint.puffs.length).toBeGreaterThan(0);
    expect(thick.puffs.length).toBeGreaterThan(2 * faint.puffs.length);
    // The oldest puff has gone up, and stays roughly above the part.
    expect(thick.puffs[0]!.y).toBeLessThan(at[1] - 1.5);
    for (const p of thick.puffs) expect(Math.abs(p.x - at[0])).toBeLessThan(1.5);
    burn(thick, [], 3);
    expect(thick.puffs).toEqual([]);
  });

  it('looks the same every time', () => {
    const [a, b] = [new Smoke(), new Smoke()];
    for (const s of [a, b]) burn(s, [source(0.7)], 2);
    expect(a.puffs).toEqual(b.puffs);
  });

  it('stands still while the circuit is paused, and goes when it is rewound', () => {
    const smoke = new Smoke();
    burn(smoke, [source(1), source(1, 'p2')], 1);
    const before = structuredClone(smoke.puffs);
    smoke.still([source(1), source(1, 'p2')], true);
    expect(smoke.puffs).toEqual(before);
    // Back to when only p2 was smoking, then to before any of it.
    smoke.still([source(1, 'p2')], true);
    expect(new Set(smoke.puffs.map((p) => p.id))).toEqual(new Set(['p2']));
    smoke.still([], true);
    expect(smoke.puffs).toEqual([]);
  });

  it('is one still plume for people who prefer less motion', () => {
    const smoke = new Smoke();
    smoke.pop('p1');
    smoke.still([source(1)], false);
    const plume = structuredClone(smoke.puffs);
    expect(plume.length).toBeGreaterThan(0);
    expect(smoke.flashes.size).toBe(0);
    smoke.still([source(1)], false);
    expect(smoke.puffs).toEqual(plume);
    // Also for smoke that was already in the air when they switched motion off.
    const moving = new Smoke();
    burn(moving, [source(1)], 1);
    moving.still([source(1)], false);
    expect(moving.puffs).toEqual(plume);
  });

  it('starts with a flash when something pops', () => {
    const smoke = new Smoke();
    smoke.pop('p1');
    smoke.advance([source(1)], 1 / 60);
    expect(smoke.flashes.has('p1')).toBe(true);
    // The burst that goes with it.
    expect(smoke.puffs.length).toBeGreaterThanOrEqual(5);
    burn(smoke, [source(1)], FLASH);
    expect(smoke.flashes.size).toBe(0);

    // A part that fails without smoke (a fuse, a punctured gate) leaves nothing in the air.
    const quiet = new Smoke();
    quiet.pop('p1');
    burn(quiet, [], 1);
    expect(quiet.puffs).toEqual([]);
  });

  it('is slower in slow motion, but never seems frozen', () => {
    expect(pace(1)).toBe(1);
    expect(pace(0.5)).toBe(0.5);
    expect(pace(0.0001)).toBe(0.2);
    expect(pace(10)).toBe(2);
  });
});
