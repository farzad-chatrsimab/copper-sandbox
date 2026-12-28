import { beforeEach, describe, expect, it } from 'vitest';
import { GUIDE } from '../../../src/content/guide';
import type { Knob } from '../../../src/content/guide';
import { dialText, nearest, stops, type Dial } from '../../../src/ui/guide/dials';
import { linkOf } from '../../../src/ui/links';
import { reader } from '../../../src/ui/state/reader.svelte';

const dial = (from: number, to: number, unit: string, more: Partial<Dial> = {}): Dial => ({
  kind: 'dial',
  label: 'x',
  from,
  to,
  at: from,
  unit,
  set: () => ({}),
  ...more,
});

describe('the dials below the moving pictures', () => {
  it('stop at standard values for resistors', () => {
    const all = stops(dial(470, 10_000, 'Ω', { log: true }));
    expect(all[0]).toBe(470);
    expect(all.at(-1)).toBe(10_000);
    expect(all).toContain(4700);
    expect(all).not.toContain(5000);
  });

  it('multiply step by step where there are many sizes', () => {
    const all = stops(dial(1, 10_000, 'lx', { log: true }));
    expect(all[0]).toBe(1);
    expect(all.at(-1)).toBe(10_000);
    const ratios = all.slice(1).map((x, k) => x / all[k]!);
    expect(Math.max(...ratios)).toBeLessThan(1.3);
    expect(Math.min(...ratios)).toBeGreaterThan(1);
  });

  it('go in even steps otherwise, and land on round numbers', () => {
    expect(stops(dial(0, 1, '%'))).toHaveLength(101);
    expect(stops(dial(-9, 9, 'V'))).toContain(0);
    expect(stops(dial(0, 9, '', { step: 1 }))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    for (const x of stops(dial(0, 12, 'V'))) expect(String(x).length).toBeLessThan(6);
  });

  it('can stand where every picture wants them at first', () => {
    const dials = GUIDE.flatMap((e) =>
      e.figure && typeof e.figure !== 'string'
        ? e.figure.knobs.filter((k: Knob): k is Dial => k.kind === 'dial').map((k) => [e.id, k] as const)
        : [],
    );
    expect(dials.length).toBeGreaterThan(30);
    for (const [id, d] of dials) {
      const all = stops(d);
      expect(all.length, id).toBeGreaterThan(5);
      expect(all[nearest(all, d.at)], `${id}: ${d.label}`).toBeCloseTo(d.at, 6);
      for (const x of [all[0]!, d.at, all.at(-1)!])
        expect(dialText(x, d.unit)).not.toMatch(/NaN|undefined|-/);
    }
  });

  it('are written the way people write them', () => {
    expect(dialText(0.35, '%')).toBe('35 %');
    expect(dialText(100_000, 'lx')).toBe('100,000 lx');
    expect(dialText(-20, '°C')).toBe('−20 °C');
    expect(dialText(4700, 'Ω')).toBe('4.7 kΩ');
    expect(dialText(3, '')).toBe('3');
  });
});

describe('links in the texts', () => {
  it('lead to a page, a circuit or out of here', () => {
    expect(linkOf('led')).toEqual({ href: '#/guide/led', guide: 'led' });
    expect(linkOf('scenario:blinks')!.href).toBe('#/sandbox?scenario=blinks');
    expect(linkOf('scenario:blinks')!.guide).toBeUndefined();
    expect(linkOf('challenge:or')).toEqual({ href: '#/sandbox?challenge=or' });
    expect(linkOf('https://example.com/')).toEqual({ href: 'https://example.com/', outside: true });
    // What leads nowhere is only words.
    for (const lost of ['nonsense', 'scenario:nonsense', 'challenge:nonsense', 'other:led'])
      expect(linkOf(lost)).toBeNull();
  });
});

describe('the reader over the bench', () => {
  beforeEach(() => reader.close());

  it('remembers the way back', () => {
    expect(reader.id).toBeUndefined();
    reader.show('led');
    reader.show('resistor');
    // (The page that is open already.)
    reader.show('resistor');
    expect(reader.trail).toEqual(['led', 'resistor']);
    reader.back();
    expect(reader.id).toBe('led');
    reader.show('diode');
    reader.close();
    expect(reader.id).toBeUndefined();
  });
});
