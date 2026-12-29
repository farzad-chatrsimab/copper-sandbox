import { describe, expect, it } from 'vitest';
import {
  bandName,
  bandsValue,
  E12,
  eValues,
  formatSI,
  legName,
  midSentence,
  nearestE,
  parseSI,
  resistorBands,
} from '../../../src/engine/units';

describe('formatSI', () => {
  it('uses prefixes and significant figures', () => {
    expect(formatSI(4700, 'Ω')).toBe('4.7 kΩ');
    expect(formatSI(0.0214, 'A')).toBe('21.4 mA');
    expect(formatSI(100e-9, 'F')).toBe('100 nF');
    expect(formatSI(2.2e-6, 'F')).toBe('2.2 µF');
    expect(formatSI(9, 'V')).toBe('9 V');
    expect(formatSI(-1.5, 'V')).toBe('−1.5 V');
    expect(formatSI(1e6, 'Ω')).toBe('1 MΩ');
  });

  it('carries rounding into the next prefix', () => {
    expect(formatSI(999.96, 'V')).toBe('1 kV');
    expect(formatSI(0.99999, 'A')).toBe('1 A');
  });

  it('shows zero, infinity and nonsense plainly', () => {
    expect(formatSI(0, 'V')).toBe('0 V');
    expect(formatSI(1e-18, 'A')).toBe('0 A');
    expect(formatSI(Infinity, 'Ω')).toBe('∞ Ω');
    expect(formatSI(NaN, 'V')).toBe('—');
  });
});

describe('parseSI', () => {
  it('reads the ways people write values', () => {
    expect(parseSI('4.7k')).toBe(4700);
    expect(parseSI('4k7')).toBe(4700);
    expect(parseSI('4K7Ω')).toBe(4700);
    expect(parseSI('330R')).toBe(330);
    expect(parseSI('4R7')).toBeCloseTo(4.7);
    expect(parseSI('100n')).toBeCloseTo(100e-9, 20);
    expect(parseSI('2.2uF')).toBeCloseTo(2.2e-6, 18);
    expect(parseSI('0.1 µF')).toBeCloseTo(1e-7, 18);
    expect(parseSI('1meg')).toBe(1e6);
    expect(parseSI('1M')).toBe(1e6);
    expect(parseSI('10mA')).toBeCloseTo(0.01);
    expect(parseSI('5V')).toBe(5);
    expect(parseSI('10F')).toBe(10);
    expect(parseSI('1e-6')).toBe(1e-6);
    expect(parseSI(' 220 ')).toBe(220);
  });

  it('rejects things that are not values', () => {
    expect(parseSI('')).toBeNull();
    expect(parseSI('abc')).toBeNull();
    expect(parseSI('4kx')).toBeNull();
    expect(parseSI('1.2.3')).toBeNull();
  });
});

describe('E series', () => {
  it('finds the nearest standard value', () => {
    expect(nearestE(4600)).toBe(4700);
    expect(nearestE(1)).toBe(1);
    expect(nearestE(9.5)).toBe(10);
    expect(nearestE(0.00012)).toBeCloseTo(0.00012, 12);
  });

  it('lists a decade', () => {
    const v = eValues(1000, 10000);
    expect(v[0]).toBe(1000);
    expect(v.at(-1)).toBe(10000);
    expect(v).toHaveLength(E12.length + 1);
  });
});

describe('resistor colour code', () => {
  const names = (ohms: number, tol = 5) => resistorBands(ohms, tol).map(bandName).join(' ');

  it('makes four bands for 5 % parts', () => {
    expect(names(4700)).toBe('yellow violet red gold');
    expect(names(220)).toBe('red red brown gold');
    expect(names(10)).toBe('brown black black gold');
    expect(names(4.7)).toBe('yellow violet gold gold');
    expect(names(1e6)).toBe('brown black green gold');
  });

  it('makes five bands for 1 % parts', () => {
    expect(names(4700, 1)).toBe('yellow violet black brown brown');
  });

  it('reads back the value it encodes', () => {
    for (const v of [1, 4.7, 47, 220, 330, 1000, 4700, 10000, 2.2e6]) {
      expect(bandsValue(resistorBands(v))).toBeCloseTo(v, 6);
    }
  });
});

describe('names in the middle of a sentence', () => {
  it('lose their capital, unless it stands for something', () => {
    expect(midSentence('Red lead (VΩmA)')).toBe('red lead (VΩmA)');
    expect(midSentence('10 A jack')).toBe('10 A jack');
    expect(midSentence('NC')).toBe('NC');
  });

  it('go without the explanation behind them', () => {
    expect(legName('Cathode (−, short leg, flat side)')).toBe('cathode');
    expect(legName('Leg 1')).toBe('leg 1');
  });
});
